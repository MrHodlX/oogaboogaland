// Private, per-action decisions over the real coverage, chat rules and legacy grants.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryD1 } from "./cloudflare-host.mjs";
import { membershipFixture } from "./ooga-plus-fixture.mjs";
import { createSession, deleteSession, getSession, upsertPlayerFromGitHub } from "../src/db.js";
import { bindTerm, recordTermEvent } from "../src/ooga-plus.js";
import { routeFixture } from "./routes.mjs";

const { createOogaPlusAccess } = await import("../src/ooga-plus-access.js");
const { ROSTER_MAX_AGE_MS } = await import("../src/chat-host-roster.js");
const limits = { "library.oogas": 3, "library.rooms": 3, "library.pets": 3, "library.outfits": 5 };
const enabled = [...Object.keys(limits), "chat.host", "stream.host", "suite.host", "screen.host"];
const context = ownerId => ({ ownerId, roomKey: "room", eligible: true, capacity: true });
const setup = t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  const env = { DB, SITE_ORIGIN: "https://island.invalid" };
  const roster = (at, ids) => DB.raw.prepare("INSERT OR REPLACE INTO chat_host_roster (singleton, checked_at, github_ids) VALUES (1, ?, ?)")
    .run(at, JSON.stringify(ids));
  return { DB, env, roster };
};

test("contract: membership examples give each action its own decision without exposing the grant", async t => {
  const { DB, env, roster } = setup(t), { accounts, clock } = membershipFixture();
  const decide = createOogaPlusAccess({ version: 1, enabled, clock, team: async id => accounts.some(a => a.id === id && a.team) });
  for (const a of accounts) {
    const { id, login, name, expected } = a;
    if (!a.deleted) await upsertPlayerFromGitHub(DB, { id, login });
    if (a.suspended) DB.raw.prepare("UPDATE players SET banned_at = 1 WHERE id = ?").run(id);
    if (a.chatDecision !== undefined) DB.raw.prepare("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (?, ?, 'fixture')")
      .run(id, a.chatDecision);
    for (const [i, grant] of a.grants.entries()) {
      const term = await bindTerm(DB, { playerId: id, origin: name + "-" + i, source: grant.source, offer: grant.offer || "monthly-v1" });
      await recordTermEvent(DB, term, "grant", grant.start);
    }
    roster(a.unavailable ? clock() - ROSTER_MAX_AGE_MS : clock(), []);
    const check = action => decide(env, id, action, context(id));
    for (const action of ["chat.host", "stream.host"]) assert.deepEqual(await check(action), { state: expected.chat }, name);
    // The unavailable fixture has only a stale chat roster. Its independent library checks still succeed.
    const library = a.unavailable ? "free" : expected.library;
    for (const [action, limit] of Object.entries(limits)) {
      const result = library ? { state: "allow", limit: library === "plus" ? limit : 1 } : { state: "deny" };
      assert.deepEqual(await check(action), result, name);
    }
    for (const action of ["suite.host", "screen.host"])
      assert.deepEqual(await check(action), { state: library === "plus" ? "allow" : "deny" }, name);
  }
});

test("rule: an enabled benefit never bypasses the operation's own checks or enables another action", async t => {
  const { DB, env } = setup(t), id = 817, ctx = context(id);
  await upsertPlayerFromGitHub(DB, { id, login: "zz-plus-owner" });
  const options = { version: 1, enabled: ["screen.host"], team: async () => true };
  for (const config of [undefined, { ...options, version: 2 }, { ...options, enabled: [] }])
    assert.deepEqual(await createOogaPlusAccess(config)({}, id, "screen.host", ctx), { state: "existing" });
  const decide = createOogaPlusAccess(options);
  assert.equal((await decide(env, id, "screen.host", ctx)).state, "allow");
  assert.equal((await decide(env, id, "stream.host", ctx)).state, "existing");
  assert.equal((await decide(env, id, "moderator", ctx)).state, "deny");
  for (const bad of [{ ownerId: id + 1 }, { roomKey: "" }, { capacity: false }, { eligible: false }])
    assert.equal((await decide(env, id, "screen.host", { ...ctx, ...bad })).state, "deny");
  for (const other of [String(id), "zz-plus-owner", "x:" + id, null, id + 1])
    assert.equal((await decide(env, other, "screen.host", context(other))).state, "deny");
});

test("rule: pilot and poker grants stay narrow, stale evidence retries, and a missing denial check blocks even paid starts", async t => {
  const { DB, env, roster } = setup(t), id = 95375789, { clock } = membershipFixture();
  await upsertPlayerFromGitHub(DB, { id, login: "zz-plus-pilot" });
  Object.assign(env, { ENVIRONMENT: "production", PERSONAL_BEDROOMS: "1", CHARACTER_REPOS: "1", BEDROOM_HQ2_MEDIA: "1" });
  const decide = createOogaPlusAccess({ version: 1, enabled, clock });
  const check = async (action, ctx = context(id)) => (await decide(env, id, action, ctx)).state;
  roster(clock(), [id, 819]);
  assert.equal((await decide(env, 819, "chat.host", context(819))).state, "deny", "the island account is missing");
  assert.equal((await decide(env, 819, "chat.host", { ...context(819), bridge: true })).state, "allow");
  assert.equal(await check("chat.host"), "allow");
  assert.equal(await check("suite.host"), "deny");
  assert.equal(await check("screen.host"), "deny");
  assert.equal(await check("screen.host", { ...context(id), roomKey: "10.915214,-7,20.528532" }), "allow");
  env.TEAM_IDS = String(id);
  assert.equal(await check("suite.host"), "allow");
  const grants = ["chat.host", "stream.host", "suite.host", "screen.host"];
  const study = { ...context(id), roomKey: "10.915214,-7,20.528532" };
  const blocked = async () => {
    for (const action of grants) assert.equal(await check(action, study), "deny", action);
  };
  for (const action of grants) assert.equal(await check(action, { ...study, capacity: false }), "deny", action);
  DB.raw.prepare("UPDATE players SET banned_at = 1 WHERE id = ?").run(id);
  await blocked();
  DB.raw.prepare("UPDATE players SET banned_at = NULL WHERE id = ?").run(id);
  const manual = DB.raw.prepare("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (?, 1, 'fixture')").run(id);
  assert.equal(await check("chat.host", { ...study, capacity: false }), "deny");
  DB.raw.prepare("UPDATE players SET banned_at = 1 WHERE id = ?").run(id);
  await blocked();
  DB.raw.prepare("UPDATE players SET banned_at = NULL WHERE id = ?").run(id);
  DB.raw.prepare("DELETE FROM chat_host_access WHERE decision = ?").run(manual.lastInsertRowid);
  assert.equal((await decide(env, id, "library.oogas", context(id))).limit, 1);
  roster(clock(), []);
  assert.equal(await check("chat.host"), "deny", "the historical public seed and poker list grant no chat rights");
  roster(clock() - ROSTER_MAX_AGE_MS, [id]);
  assert.equal(await check("chat.host"), "retry");
  const term = await bindTerm(DB, { playerId: id, origin: "chat", source: "payment", offer: "monthly-v1" });
  await recordTermEvent(DB, term, "grant", clock());
  assert.equal(await check("chat.host"), "allow", "a stale roster is unnecessary once a denial has been ruled out");
  DB.raw.exec("DROP TABLE chat_host_access");
  assert.equal(await check("chat.host"), "retry");
  assert.equal(await check("stream.host"), "retry");
  DB.raw.exec("DROP TABLE ooga_plus_terms");
  assert.deepEqual(await decide(env, id, "library.rooms", context(id)), { state: "retry" });
  assert.equal(await check("suite.host"), "allow");
});

test("contract: two island sessions follow account renames, revocation and expiry without granting moderation", async t => {
  const { DB, env } = setup(t), id = 818, { clock } = membershipFixture();
  const login = "zz-plus-sessions";
  const lookup = Object.assign(async name => ({ handle: name }), { fresh: () => true });
  const { handleApi } = routeFixture({ lookup });
  await upsertPlayerFromGitHub(DB, { id, login });
  const a = await createSession(DB, id, "tab-a"), b = await createSession(DB, id, "tab-b");
  let now = clock();
  const term = await bindTerm(DB, { playerId: id, origin: "tabs", source: "gift", offer: "monthly-v1" });
  await recordTermEvent(DB, term, "grant", now);
  const decide = createOogaPlusAccess({ version: 1, enabled, clock: () => now });
  const read = async token => {
    const req = new Request(env.SITE_ORIGIN + "/api/me", { headers: { cookie: "__Host-obl_session=" + token } });
    const result = await handleApi(req, env, new URL(req.url));
    assert.equal(result.status, 200);
    const me = await result.json();
    assert.equal(me.moderator, undefined);
    assert.equal(me.memberSince, undefined);
    const session = await getSession(DB, token);
    assert.equal(me.player?.id, session?.player.id);
    return (await decide(env, session?.player.id, "suite.host", context(id))).state;
  };
  assert.equal(await read(a), "allow");
  await upsertPlayerFromGitHub(DB, { id, login: "zz-plus-renamed" });
  await deleteSession(DB, a);
  assert.equal(await read(a), "deny");
  assert.equal(await read(b), "allow");
  now = Date.UTC(2027, 4, 1);
  assert.equal(await read(b), "deny");
  const unavailable = createOogaPlusAccess({ version: 1, enabled, clock: () => now, team: async () => { throw new Error(); } });
  assert.deepEqual(await unavailable(env, id, "suite.host", context(id)), { state: "retry" });
  assert.deepEqual(await unavailable(env, id, "library.rooms", context(id)), { state: "retry" });
});
