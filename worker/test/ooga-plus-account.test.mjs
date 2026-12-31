// Drive the island Worker boundary with disposable players. The expected ID only detects stale pages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryD1 } from "./cloudflare-host.mjs";
import { routeFixture } from "./routes.mjs";
import { createSession, deleteSession, upsertPlayerFromGitHub } from "../src/db.js";
import { bindTerm, recordTermEvent } from "../src/ooga-plus.js";

const { handleProfiles, profileOps } = await import("../src/profiles.js");
const { castRows } = await import("../src/chat-public.js");
const { createHostingMeter } = await import("../src/ooga-plus-hosting.js");

test("contract: only the current island account can read its coverage, never through a stale tab or public surface", async t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url)), SITE_ORIGIN = "https://island.invalid";
  t.after(() => DB.raw.close());
  const env = { DB, SITE_ORIGIN, OPEN_JOINING: "1", OOGATRON: { fetch: async () => new Response("", { status: 503 }) } };
  const lookup = Object.assign(async name => ({ handle: name }), { fresh: () => true });
  const { worker } = routeFixture({ lookup });
  const id = 851, other = 852;
  for (const player of [id, other]) await upsertPlayerFromGitHub(DB, { id: player, login: "zz-plus-" + player });
  const a = await createSession(DB, id, "first"), b = await createSession(DB, id, "second");
  const c = await createSession(DB, other, "changed account");
  const path = "/api/me/ooga-plus";
  const read = (token, expected = id, url = path, options = {}) => worker.fetch(new Request(SITE_ORIGIN + url, {
    method: options.method, body: options.body, headers: { "sec-fetch-site": "same-origin", cookie: "__Host-obl_session=" + token,
      "x-obl-player": String(expected), ...options.headers },
  }), env);
  const me = async () => (await read(a, id, "/api/me")).json();
  assert.equal((await read(a)).status, 404);
  assert.equal((await me()).oogaPlus, undefined);
  env.OOGA_PLUS_ACCOUNT = "1";
  assert.equal((await read("")).status, 401);
  assert.equal((await read(a, id, path, { method: "POST" })).status, 405);
  assert.equal((await read(a, id, path, { headers: { origin: "https://chat.invalid" } })).status, 403);
  assert.equal((await read(a, id, path, { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  assert.equal((await read(a, id, path + "?id=" + other)).status, 403);
  const noId = await worker.fetch(new Request(SITE_ORIGIN + path, {
    headers: { origin: SITE_ORIGIN, cookie: "__Host-obl_session=" + a },
  }), env);
  assert.equal(noId.status, 409);
  assert.equal((await read(a, other)).status, 409);
  assert.equal((await read(c)).status, 409);
  const handle = "zz-plus-" + id, url = new URL("/api/profile/" + handle, SITE_ORIGIN);
  const publicProfile = async () => (await handleProfiles(new Request(url), env, url)).json();
  const before = await publicProfile();
  assert.equal(before.profile.handle, handle);
  const since = Date.now() - 60000;
  const term = await bindTerm(DB, { playerId: id, origin: "private-order", offer: "monthly-v1", source: "payment" });
  await recordTermEvent(DB, term, "grant", since);
  const info = await me();
  assert.equal(info.oogaPlus, true);
  for (const field of ["since", "paidThrough", "active", "memberSince", "moderator"]) assert.ok(!Object.hasOwn(info, field));
  assert.deepEqual(await publicProfile(), before);
  const bridge = profileOps({ contributorForEnv: () => lookup });
  assert.deepEqual(await bridge.profile.run(env, { payload: { handle } }), before);
  for (const session of [a, b]) {
    const reply = await read(session);
    assert.equal(reply.status, 200);
    assert.equal(reply.headers.get("cache-control"), "private, no-store");
    assert.equal(reply.headers.get("cross-origin-resource-policy"), "same-origin");
    const body = await reply.json();
    assert.deepEqual(castRows([{ handle, ...body }]), castRows([{ handle }]));
    assert.ok(body.checkedAt >= since && body.paidThrough > body.checkedAt);
    assert.deepEqual(body, { version: 1, id, checkedAt: body.checkedAt, active: true, since, paidThrough: body.paidThrough });
  }
  const free = await (await read(c, other)).json();
  assert.deepEqual(free, { version: 1, id: other, checkedAt: free.checkedAt, active: false, since: null, paidThrough: null });
  const meter = createHostingMeter({ version: 1, limits: {
    "chat.host": { slots: 1, ms: 60000, bytes: 100, windowBytes: 100, viewers: 2 },
  }, clock: () => Date.now() - 1000 });
  const ctx = { eligible: true, capacity: true, viewers: 1 };
  const quote = await meter.preview(env, { id, action: "chat.host", session: "only-the-service-knows" }, ctx);
  const reservation = await meter.reserve(env, quote, ctx);
  assert.equal(reservation.state, "reserved");
  assert.ok(!Object.hasOwn(await (await read(a)).json(), "hosting"));
  env.OOGA_PLUS_USAGE = "1";
  const personal = await (await read(b)).json();
  assert.deepEqual(personal.hosting, [{ action: "chat.host", ms: 60000, bytes: 100, resetAt: quote.resetAt,
    stopAt: reservation.stopAt, low: false }]);
  assert.deepEqual((await (await read(c, other)).json()).hosting, []);
  assert.equal((await read(c, id)).status, 409);
  assert.deepEqual(await publicProfile(), before);
  assert.deepEqual(await bridge.profile.run(env, { payload: { handle } }), before);
  assert.ok(!Object.hasOwn(await me(), "hosting"));
  assert.deepEqual(castRows([{ handle, ...personal }]), castRows([{ handle }]));
  DB.raw.exec("DROP TABLE ooga_plus_hosting");
  const missing = await (await read(b)).json();
  assert.equal(missing.hosting, null);
  assert.equal(missing.active, true);
  const put = (token, expected, value, headers) => read(token, expected, path,
    { method: "PUT", headers, body: JSON.stringify(value) });
  const share = { visible: true, revision: 0 };
  assert.equal((await put(a, id, share)).status, 405);
  env.OOGA_PLUS_PROFILE = "1";
  const visibility = async () => (await (await read(b)).json()).visibility;
  assert.deepEqual(await visibility(), { visible: false, revision: 0 });
  assert.equal((await put("", id, share)).status, 401);
  assert.equal((await put(c, id, share)).status, 409);
  assert.equal((await put(c, other, share)).status, 403);
  assert.equal((await put(a, id, share, { origin: "https://chat.invalid" })).status, 403);
  for (const invalid of [null, { ...share, visible: 1 }, { ...share, revision: -1 }, { ...share, memberSince: "2000-01" }])
    assert.equal((await put(a, id, invalid)).status, 400);
  assert.equal((await put(a, id, { ...share, id: "x".repeat(1200) })).status, 413);
  const writes = await Promise.all([a, b].map(token => put(token, id, share)));
  assert.deepEqual(writes.map(reply => reply.status).sort(), [200, 412]);
  assert.deepEqual(await visibility(), { visible: true, revision: 1 });
  assert.equal((await publicProfile()).profile.memberSince, new Date(since).toISOString().slice(0, 7));
  assert.equal((await put(b, id, { visible: false, revision: 1 })).status, 200);
  assert.equal((await put(a, id, share)).status, 412);
  assert.deepEqual(await visibility(), { visible: false, revision: 2 });
  assert.deepEqual((await publicProfile()).profile, before.profile);
  assert.equal((await put(b, id, { visible: true, revision: 2 })).status, 200);
  await deleteSession(DB, a);
  assert.equal((await read(a)).status, 401);
  assert.equal((await put(a, id, { visible: false, revision: 3 })).status, 401);
  await recordTermEvent(DB, term, "reverse", since + 1);
  assert.equal((await (await read(b)).json()).active, false);
  assert.deepEqual((await publicProfile()).profile, before.profile);
  assert.equal((await put(b, id, { visible: false, revision: 3 })).status, 200);
  DB.raw.prepare("UPDATE players SET banned_at = 1 WHERE id = ?").run(other);
  assert.equal((await read(c, other)).status, 401);
  DB.raw.exec("DROP TABLE ooga_plus_terms");
  const failed = await read(b);
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { error: "unavailable" });
});
