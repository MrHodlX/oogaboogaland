// Public reads from both apps against the same private, disposable account history.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryD1 } from "./cloudflare-host.mjs";
import { membershipFixture } from "./ooga-plus-fixture.mjs";
import { bindTerm, recordTermEvent, readVisibility, saveVisibility } from "../src/ooga-plus.js";
import { upsertPlayerFromGitHub, createSession, deletePlayer } from "../src/db.js";
import { getSessionFromRequest } from "../src/http.js";

const { handleProfiles, saveProfile } = await import("../src/profiles.js");
const { award } = await import("../src/achievements.js");
const { ChatBridge } = await import("../src/chat-bridge.js");
const { handleProfile } = await import("../chat/src/profile.js");
const { default: cast } = await import("../src/characters.gen.json", { with: { type: "json" } });

const setup = t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  const OOGATRON = { fetch: async () => Response.json({ contributors: [],
    meta: { schema_version: 3, org: "OogaBoogaX", generated_at: new Date(Date.now()).toISOString() } }) };
  const env = { DB, ENVIRONMENT: "staging", OOGA_CHAT_FEATURES: "bridge", OOGA_PLUS_ACCOUNT: "1", OOGA_PLUS_PROFILE: "1",
    SITE_ORIGIN: "https://island.invalid", OPEN_JOINING: "1", OOGATRON };
  const edge = { ENVIRONMENT: env.ENVIRONMENT, OBL: { call: envelope => new ChatBridge({}, env).call(envelope) } };
  const read = async handle => {
    const island = new URL("https://island.invalid/api/profile/" + handle);
    const chat = new URL("https://chat.invalid/api/chat/profile/" + handle);
    const direct = await handleProfiles(new Request(island), env, island);
    const via = await handleProfile(new Request(chat), edge, chat);
    assert.equal(via.status, direct.status, handle);
    if (direct.status === 404) return null;
    assert.equal(direct.status, 200);
    for (const reply of [direct, via]) assert.equal(reply.headers.get("cache-control"), "no-store");
    const answer = await direct.json();
    assert.deepEqual(await via.json(), answer, handle);
    return answer;
  };
  return { DB, env, read };
};

test("contract: both signed-out profile routes reveal only the opted-in covered month and the same earned awards", async t => {
  const { DB, env, read } = setup(t), { accounts, clock } = membershipFixture();
  t.mock.method(Date, "now", clock);
  env.TEAM_IDS = "702,704";
  for (const { id, login, name, grants, show, expected, suspended, deleted } of accounts) {
    if (!deleted) await upsertPlayerFromGitHub(DB, { id, login });
    if (suspended) DB.raw.prepare("UPDATE players SET banned_at = 1 WHERE id = ?").run(id);
    if (deleted || suspended) { assert.equal(await read(login), null); continue; }
    const before = await read(login);
    assert.equal(before.profileDates, true);
    assert.equal(before.profile.bio, undefined);
    assert.equal(Object.hasOwn(before.profile, "memberSince"), false);
    if (show) await saveVisibility(DB, id, true, 0);
    for (const [i, grant] of grants.entries()) {
      const term = await bindTerm(DB, { playerId: id, origin: name + "-" + i, source: grant.source, offer: grant.offer || "monthly-v1" });
      await recordTermEvent(DB, term, "grant", grant.start);
    }
    if (expected.memberSince) before.profile.memberSince = expected.memberSince;
    assert.deepEqual(await read(login), before, name);
  }
});

test("regression: losing the character needed to withdraw consent hides the date on both signed-out surfaces", async t => {
  const { DB, env, read } = setup(t);
  const id = 895, login = "zz-only-open-joining", now = Date.now();
  await upsertPlayerFromGitHub(DB, { id, login });
  const term = await bindTerm(DB, { playerId: id, origin: "open", source: "payment", offer: "annual-v1" });
  await recordTermEvent(DB, term, "grant", now);
  await saveVisibility(DB, id, true, 0);
  await award(DB, id, "lab-explorer", now);
  const token = await createSession(DB, id, "fixture");
  const request = new Request("https://island.invalid/api/me/ooga-plus", { headers: { cookie: "__Host-obl_session=" + token } });
  const session = () => getSessionFromRequest(request, env, true);
  assert.equal((await session()).player.id, id);
  const visible = await read(login);
  assert.ok(visible.profile.memberSince);
  env.OPEN_JOINING = "0";
  assert.equal(await session(), null);
  const hidden = await read(login);
  assert.ok(!Object.hasOwn(hidden.profile, "memberSince"));
  assert.deepEqual(hidden.profile.collection, visible.profile.collection);
  env.OPEN_JOINING = "1";
  assert.deepEqual(await read(login), visible);
  assert.equal(await saveVisibility(DB, id, false, 1), true);
  assert.deepEqual(await read(login), hidden);
});

test("rule: renewal, reversal, hiding, a real gap and profile conflicts leave earned badges public and progress private", async t => {
  const { DB, env, read } = setup(t);
  const id = 891, login = "zz-profile-before", character = "zz-historic", player = { id, login, character };
  cast.push({ handle: character, github_login: login });
  t.after(() => cast.pop());
  const start = Date.UTC(2027, 2, 1), boundary = Date.UTC(2027, 3, 1);
  let now = start;
  t.mock.method(Date, "now", () => now);
  await upsertPlayerFromGitHub(DB, { id, login });
  await award(DB, id, "lab-explorer", now);
  DB.raw.prepare("INSERT INTO achievement_steps VALUES (?, 'other', 'part', 1, ?)").run(id, now);
  const check = async month => {
    const { profile } = await read(character);
    assert.deepEqual(profile.collection, { badges: [{ id: "lab-explorer", at: start }] });
    assert.equal(profile.memberSince, month);
    assert.equal(Object.hasOwn(profile, "memberSince"), !!month);
    for (const key of ["id", "active", "since", "paidThrough", "visibility", "progress", "steps", "team"]) assert.ok(!Object.hasOwn(profile, key));
  };
  const grant = async (origin, at) => {
    const term = await bindTerm(DB, { playerId: id, origin, source: "payment", offer: "monthly-v1" });
    await recordTermEvent(DB, term, "grant", at);
    return term;
  };
  await check();
  await grant("initial", start);
  await check();
  await saveVisibility(DB, id, true, 0);
  await check("2027-03");
  const edit = { revision: 0, memberSince: "1999-01", visible: false, bio: "Hello" };
  for (const status of [200, 409]) {
    const answer = await saveProfile(env, player, edit);
    assert.equal(answer.status, status);
    assert.equal(answer.profile.memberSince, "2027-03");
    await check("2027-03");
  }
  now = boundary;
  await check();
  now += 5000;
  const late = await grant("delayed", boundary - 1);
  await check("2027-03");
  await recordTermEvent(DB, late, "reverse", now);
  await check();
  await grant("restart", now);
  await check("2027-04");
  await saveVisibility(DB, id, false, 1);
  await check();
  await saveVisibility(DB, id, true, 2);
  env.OOGA_PLUS_PROFILE = "0";
  await check();
  assert.ok(!Object.hasOwn(await read(character), "profileDates"));
  env.OOGA_PLUS_PROFILE = "1";
  await upsertPlayerFromGitHub(DB, { id, login: "zz-renamed" });
  await upsertPlayerFromGitHub(DB, { id: 892, login });
  assert.equal((await read(character)).profile.memberSince, undefined);
  assert.equal((await read("zz-renamed")).profile.memberSince, "2027-04");
  await deletePlayer(DB, id);
  assert.deepEqual(await readVisibility(DB, id), { visible: false, revision: 0 });
  assert.equal(await read("zz-renamed"), null);
  DB.raw.exec("DROP TABLE ooga_plus_visibility");
  assert.equal((await read(character)).profile.memberSince, undefined);
});
