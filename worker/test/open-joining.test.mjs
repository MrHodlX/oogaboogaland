// Joining without a pull request (open-joining.js), over the migrations' own SQL: who may sign in, whose name is whose,
// publishing from a newcomer's repository with its limits, the lists a page reads, reports, moderation and pauses.
import { memoryD1 } from "./cloudflare-host.mjs";
import { mayHost } from "../src/poker-hosting.js";
import { syncRevisionModerators } from "../src/revision-moderators.js";
import { routeFixture } from "./routes.mjs";
import { test } from "node:test";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const { deletePlayer } = await import("../src/db.js");
const { syncRepository, forgetFiles, handleCharacterRepos, checkCharacter, dropRenamed, PUBLISH_PER_DAY, CHECKS_PER_DAY } = await import("../src/character-repos.js");
const SITE = "https://site.test", MIGRATIONS = new URL("../migrations/", import.meta.url);
const CAST = [{ handle: "Cave-Name", github_login: "real-owner", display: "Grug", joined_at: "2026-09-01T00:00:00Z", last_commit_at: "2026-10-01T00:00:00Z" }];
globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };

const callback = () => new Request(`${SITE}/auth/callback?code=code&state=held`, { headers: { cookie: `__Host-obl_oauth=held.${btoa("%2F")}` } });
const github = (login, id) => async (url) => url.includes("access_token") ? Response.json({ access_token: "t" }) : Response.json({ id, login, type: "User" });
const signIn = async (env, login, id) => {
  const routes = routeFixture({ cast: CAST, fetcher: github(login, id) }), request = callback();
  const reply = await routes.handleAuth(request, env, new URL(request.url));
  const token = /__Host-obl_session=([A-Za-z0-9_-]{43})/.exec(reply.headers.get("set-cookie") || "")?.[1] || null;
  return { location: reply.headers.get("location"), token, status: reply.status, worker: routes.worker };
};
const call = async (who, env, path, method = "GET", body) => {
  const reply = await who.worker.fetch(new Request(SITE + path, { method, headers: { origin: SITE, cookie: `__Host-obl_session=${who.token}` },
    ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil: () => {} });
  return { status: reply.status, body: await reply.json() };
};
const environment = (extra = {}) => ({ SITE_ORIGIN: SITE, DB: memoryD1(MIGRATIONS), OPEN_JOINING: "1", ...extra });

test("rule: anyone with a GitHub account signs in and has an Ooga named by their login; a cast Ooga's name stays its own", async () => {
  const env = environment();
  const me = await signIn(env, "Brand-New", 501);
  assert.equal(me.location, "/");
  const answer = (await call(me, env, "/api/me")).body;
  assert.equal(answer.character.handle, "brand-new");
  assert.equal(answer.character.player, true, "a player, not a contributor");
  assert.ok(answer.character.lastCommit * 1000 < Date.now() - 3600000, "a visitor's slow clock still takes it");
  assert.equal(answer.openJoining, true);
  assert.equal((await signIn(env, "cave-name", 502)).location, "/?signin=name-taken");
  assert.equal((await signIn(environment({ OPEN_JOINING: "0" }), "Brand-New", 501)).location, "/?signin=contributor-required");
});

test("rule: pausing joining stops new accounts and nobody who has joined", async () => {
  const env = environment({ TEAM_IDS: "900" });
  const team = await signIn(env, "keeper", 900);
  await signIn(env, "early", 501);
  assert.equal((await call(team, env, "/api/characters/moderation", "POST", { action: "pause", what: "joining" })).status, 200);
  assert.equal((await signIn(env, "late", 502)).location, "/?signin=joining-paused");
  assert.equal((await signIn(env, "early", 501)).location, "/");
  await call(team, env, "/api/characters/moderation", "POST", { action: "resume", what: "joining" });
  assert.equal((await signIn(env, "late", 502)).location, "/");
});

const BAKED = JSON.parse(readFileSync(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url), "utf8"));
// Keep the original head's dimensions with a low-detail stand-in. A snack in place
// of the head would leave the joining fixture below the island's minimum stature.
// The newcomer budget is smaller than the one for the original cast file.
const small = BAKED.geometries[BAKED.nodes[BAKED.parts.snack].geometry];
BAKED.geometries[BAKED.nodes[BAKED.parts.dog].geometry] = small;
for (const id of [BAKED.build.headOpen, BAKED.build.headClosed]) {
  const head = Buffer.from(BAKED.geometries[id].verts, "base64"), mesh = Buffer.from(small.verts, "base64");
  const coords = buf => new Float32Array(buf.buffer, buf.byteOffset, buf.length / 4);
  const extents = (v, axis) => {
    let low = Infinity, high = -Infinity;
    for (let i = axis; i < v.length; i += 3) { low = Math.min(low, v[i]); high = Math.max(high, v[i]); }
    return [low, high - low];
  };
  const v = coords(mesh);
  for (let axis = 0; axis < 3; axis++) {
    const [start, length] = extents(v, axis), [at, span] = extents(coords(head), axis);
    for (let i = axis; i < v.length; i += 3) v[i] = at + (v[i] - start) * span / length;
  }
  BAKED.geometries[id] = { ...small, verts: mesh.toString("base64") };
}
const character = (handle, poke = "hi") => {
  const data = structuredClone(BAKED);
  data.character = { ...data.character, handle, voice: { ...data.character.voice, poke } };
  delete data.character.github; delete data.character.display;
  return JSON.stringify(data);
};
const repository = (t, { bucket = false } = {}) => {
  const DB = memoryD1(MIGRATIONS), told = [], files = new Map(), state = { head: 1, text: character("newcomer"), calls: 0 };
  DB.raw.prepare("INSERT INTO players (id, login, created_at, last_login_at) VALUES (501, 'Newcomer', 0, 1)").run();
  const sha = () => state.head.toString(16).padStart(40, "0"), saved = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    state.calls++;
    const path = new URL(url).pathname;
    if (path === "/user/501") return Response.json({ id: 501, login: "Newcomer", type: "User" });
    if (path.startsWith("/repos/")) state.discovery = path;
    if (path.endsWith("/commits/HEAD")) return init.headers["if-none-match"] === `"${sha()}"` ? new Response(null, { status: 304 }) : new Response(sha());
    if (path.endsWith("/ooga.json")) {
      state.onManifest?.();
      return Response.json({ standard: state.book ? 2 : 1, characters: state.names || ["newcomer"], pets: state.book && true });
    }
    if (path.endsWith("/pets/pets.json") && state.book) return Response.json(state.book);
    if (path.endsWith("/character.json")) return new Response(state.text);
    return Response.json({ id: 77, full_name: "Newcomer/ooga-characters", private: !!state.private, visibility: state.private ? "private" : "public",
      owner: { type: "User", id: state.ownerId ?? 501, login: "Newcomer" } });
  };
  t.after(() => { globalThis.fetch = saved; });
  const env = { DB, CHARACTER_REPOS: "1", OPEN_JOINING: "1", ROOM: { getByName: () => ({ charactersPublished: async (c) => told.push(...c) }) } };
  if (bucket) env.CHARACTERS = { put: async (k, v) => { files.set(k, v); }, get: async (k) => files.has(k) ? { arrayBuffer: async () => files.get(k).slice().buffer } : null,
    delete: async (keys) => { for (const k of [].concat(keys)) files.delete(k); } };
  const get = (path, headers) => handleCharacterRepos(new Request(SITE + path, { headers }), env, new URL(SITE + path));
  return { DB, env, state, told, files, get, me: { id: 501, login: "Newcomer" } };
};

test("playthrough: a newcomer's repository publishes their Ooga with no pull request, asked for by name and never in everyone's list", async (t) => {
  const { env, state, files, get, me } = repository(t, { bucket: true });
  assert.equal((await syncRepository(env, me)).error, null);
  const asked = await (await get("/api/characters/published?handles=newcomer,nobody")).json();
  assert.equal(asked.characters.length, 1);
  assert.deepEqual((await (await get("/api/characters/published")).json()).characters, []);
  const file = await get(`/api/characters/published/json/${asked.characters[0].digest}`);
  assert.equal(await file.text(), state.text);
  assert.equal(files.size, 1);
  state.head = 2; state.text = character("newcomer", "hello again");
  await syncRepository(env, me);
  assert.equal(files.size, 1, "the replaced file is gone");
  await dropRenamed(env, { id: 501, login: "renamed" });
  assert.equal(files.size, 0, "a login given up keeps nothing for whoever takes it");
  assert.equal((await get(`/api/characters/published?handles=${Array.from({ length: 41 }, (_, i) => "a" + i)}`)).status, 400);
});

test("rule: a newcomer publishes only under their own login, with no display name and within the joining budget", () => {
  const refused = (text, handle, login) => { try { checkCharacter(text, handle, login, true); return null; } catch (e) { return e.message; } };
  assert.equal(refused(character("newcomer"), "newcomer", "Newcomer"), null);
  assert.match(refused(character("newcomer"), "newcomer", "thief"), /belongs to/);
  assert.match(refused(character("Newcomer"), "Newcomer", "Newcomer"), /lower case/);
  const named = JSON.parse(character("newcomer")); named.character.display = "w-s-bitcoin";
  assert.match(refused(JSON.stringify(named), "newcomer", "newcomer"), /display/);
  const heavy = JSON.parse(character("newcomer")), g = heavy.geometries.reduce((a, b) => a.verts.length > b.verts.length ? a : b);
  while (heavy.geometries.length < 90) heavy.geometries.push(g);
  const verts = heavy.geometries.reduce((n, x) => n + Buffer.from(x.verts, "base64").length / 12, 0);
  assert.ok(verts > 40000);
  assert.match(refused(JSON.stringify(heavy), "newcomer", "newcomer"), /too detailed|larger/);
  assert.throws(() => checkCharacter(character("newcomer"), "newcomer", "newcomer"), /not in the island's cast/);
});

test("rule: an account publishes so many revisions a day, and its newest is read the day after", async (t) => {
  const { DB, env, state, me } = repository(t);
  for (let i = 1; i <= PUBLISH_PER_DAY; i++) { state.head = i; state.text = character("newcomer", `line ${i}`); assert.equal((await syncRepository(env, me)).error, null); }
  state.head++; state.text = character("newcomer", "one too many");
  assert.match((await syncRepository(env, me)).error, /the most a day/);
  DB.raw.prepare("UPDATE character_repos SET publish_day = publish_day - 1").run();
  const next = await syncRepository(env, me);
  assert.equal(next.error, null); assert.equal(next.changes.length, 1);
});

test("rule: once GitHub's limit is spent no read asks it again until it lifts", async (t) => {
  const { env, state, me } = repository(t), real = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = async () => { asked++; return new Response("", { status: 429, headers: { "retry-after": "1" } }); };
  await syncRepository(env, me); await syncRepository(env, me);
  assert.equal(asked, 1);
  globalThis.fetch = real;
  await new Promise((done) => setTimeout(done, 1050));
  assert.equal((await syncRepository(env, me)).error, null);
  assert.ok(state.calls > 0);
});

test("contract: a report follows the observed handle and extras through replacement, never an account's other body", async t => {
  const { DB, env: base, me, get } = repository(t);
  await syncRepository(base, me);
  const env = { ...base, SITE_ORIGIN: SITE, TEAM_IDS: "900" };
  const viewer = await signIn(env, "bystander", 502), team = await signIn(env, "keeper", 900);
  DB.raw.exec(`INSERT INTO character_published(handle, player_id, digest, body, commit_sha, data, published_at)
    SELECT 'second', player_id, digest, body, commit_sha, data, published_at FROM character_published`);
  const list = async () => (await (await get("/api/characters/published?handles=newcomer,second&movements=1&revisions=1")).json()).characters;
  const first = await list(), old = first.find(r => r.handle === "newcomer"), second = first.find(r => r.handle === "second");
  assert.equal(old.ownerKey, second.ownerKey);
  assert.match(old.revision, /^[a-f0-9]{64}$/);
  assert.notEqual(old.revision, second.revision);
  const report = revision => call(viewer, env, "/api/characters/report", "POST", { handle: old.handle, reason: "look", revision });
  DB.raw.prepare("UPDATE character_published SET movements = ? WHERE handle = 'newcomer'").run('{"format":1}');
  const moved = (await list()).find(r => r.handle === old.handle);
  assert.notEqual(moved.revision, old.revision);
  assert.equal(moved.digest, old.digest);
  assert.equal((await report(second.revision)).status, 409);
  assert.equal((await report(old.revision)).status, 200);
  const { reports } = (await call(team, env, "/api/characters/moderation")).body;
  assert.deepEqual(reports.map(r => [r.subject, r.revision]), [[old.handle, old.revision]]);
  assert.equal((await call(viewer, env, "/api/characters/report", "POST",
    { handle: second.handle, reason: "look", revision: second.revision })).status, 200);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM appearance_reports WHERE player_id = ?").get(me.id).n, 2);
  // Staging and production both migrate before replacing the Worker.
  const legacy = DB.raw.prepare(`INSERT INTO character_reports(player_id, reporter_id, reason, created_at)
    VALUES (?, 502, ?, unixepoch()) ON CONFLICT(player_id, reporter_id) DO UPDATE SET reason = excluded.reason`);
  legacy.run(me.id, "words");
  legacy.run(me.id, "other");
  const both = (await call(team, env, "/api/characters/moderation")).body.reports;
  assert.equal(both.length, 3);
  assert.ok(both.some(r => !r.subject && r.revision === null && r.reasons === "other"));
  DB.raw.prepare("UPDATE character_published SET pets = ? WHERE handle = 'newcomer'").run('{"format":1,"active":null}');
  assert.notEqual((await list()).find(r => r.handle === old.handle).revision, moved.revision);
  assert.equal((await report(old.revision)).status, 409);
  assert.equal((await report(moved.revision)).status, 200);
  const target = { handle: old.handle, revision: (await list()).find(r => r.handle === old.handle).revision };
  const act = action => call(team, env, "/api/characters/moderation", "POST", { ...target, action, previous: moved.revision });
  assert.equal((await act("quarantine")).status, 200);
  assert.deepEqual(await list(), [second]);
  assert.equal((await act("rollback")).status, 200);
  assert.deepEqual((await list()).find(r => r.handle === old.handle), moved);
  DB.raw.exec("UPDATE character_published SET pets = NULL WHERE handle = 'newcomer'");
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM appearance_previous").get().n, 0);
  await deletePlayer(DB, me.id);
  for (const table of ["appearance_previous", "appearance_owners", "appearance_reports", "character_reports"])
    assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM " + table).get().n, 0);
});

test("rule: quarantine and bounded rollback apply to the observed appearance, including a moderator, through cache hits and deletion", async t => {
  const { DB, env: base, state, get, me, told, files } = repository(t, { bucket: true });
  const env = { ...base, SITE_ORIGIN: SITE, TEAM_IDS: "501,900" }, saved = globalThis.fetch;
  const team = await signIn(env, "keeper", 900), player = await signIn(env, "bystander", 502);
  globalThis.fetch = saved;
  const moderate = (action, fields = {}, who = team) => call(who, env, "/api/characters/moderation", "POST", { handle: "newcomer", action, ...fields });
  const list = async () => (await get("/api/characters/published?handles=newcomer&movements=1&revisions=1")).json();
  await syncRepository(env, me);
  const before = (await list()).characters[0], text = state.text;
  state.head++; state.text = character("newcomer", "later");
  await syncRepository(env, me);
  const after = (await list()).characters[0], target = { revision: after.revision }, file = format => get("/api/characters/published/" + format + "/" + after.digest);
  assert.notEqual(before.digest, after.digest);
  const etag = '"' + after.digest + '"';
  const conditional = path => get("/api/characters/published/" + path + "/" + after.digest, { "if-none-match": etag });
  for (const path of ["pack", "json"]) {
    const reply = await file(path);
    assert.equal(reply.headers.get("etag"), etag);
    await reply.arrayBuffer();
    assert.equal((await conditional(path)).status, 304);
  }
  base.CHARACTER_READ_LIMITER = { limit: async () => ({ success: false }) };
  assert.equal((await get("/api/characters/published?revisions=1")).status, 429);
  assert.equal((await conditional("json")).status, 429);
  delete base.CHARACTER_READ_LIMITER;
  assert.equal((await moderate("quarantine", target, player)).status, 404);
  const older = { revision: before.revision };
  const decisions = async () => (await (await get("/api/characters/published?decisions=1")).json()).stamp;
  const start = await decisions();
  assert.match(start, /^[a-f0-9]{32}$/);
  assert.equal((await (await get("/api/characters/published?revisions=1")).json()).stamp, start);
  assert.equal((await moderate("quarantine", older)).status, 200);
  const held = await decisions();
  assert.notEqual(held, start);
  assert.deepEqual((await list()).characters, [{ ...after, guardFallback: true }]);
  assert.equal((await moderate("release", older)).status, 200);
  assert.notEqual(await decisions(), held);
  assert.deepEqual((await list()).characters, [after]);
  assert.equal((await moderate("quarantine", target)).status, 200);
  assert.deepEqual(told.at(-1), { handle: "newcomer", digest: null });
  const cached = caches.default.match;
  caches.default.match = async () => new Response("old cache hit");
  try {
    for (const path of ["pack", "json"]) {
      assert.equal((await file(path)).status, 404);
      assert.equal((await conditional(path)).status, 404);
    }
    assert.deepEqual((await list()).revoked, [{ handle: "newcomer", revision: after.revision }]);
  } finally { caches.default.match = cached; }
  await syncRepository(env, me, { force: true });
  assert.deepEqual((await list()).characters, []);
  const check = (await moderate("inspect")).body;
  assert.equal(check.current.revision, after.revision);
  assert.equal(check.previous.revision, before.revision);
  assert.equal((await moderate("rollback", { ...target, previous: after.revision })).status, 409);
  assert.equal((await moderate("rollback", { ...target, previous: before.revision })).status, 200);
  assert.deepEqual((await list()).characters, [before]);
  assert.equal(await (await get("/api/characters/published/json/" + before.digest)).text(), text);
  assert.equal((await file("json")).status, 404);
  DB.raw.exec("UPDATE appearance_previous SET expires = 0");
  assert.deepEqual((await list()).characters, []);
  assert.equal((await get("/api/characters/published/json/" + before.digest)).status, 404);
  assert.equal((await moderate("release", target)).status, 200);
  assert.deepEqual((await list()).characters, [after]);
  await moderate("quarantine", target);
  state.head++; state.text = character("newcomer", "corrected");
  await syncRepository(env, me);
  assert.equal((await list()).characters.length, 1);
  state.head++; state.text = character("newcomer", "later");
  await syncRepository(env, me);
  assert.deepEqual((await list()).characters, []);
  await forgetFiles(env, me.id);
  await deletePlayer(DB, me.id);
  assert.equal(files.size, 0);
  for (const table of ["appearance_previous", "appearance_quarantine", "appearance_owners"])
    assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM " + table).get().n, 0);
});

test("rule: reporting and rolling back a room leaves its door and character alone and cannot follow a new occupant", async t => {
  const { DB, env: base, get, me } = repository(t);
  await syncRepository(base, me);
  const env = { ...base, SITE_ORIGIN: SITE, TEAM_IDS: "900" };
  const team = await signIn(env, "keeper", 900), viewer = await signIn(env, "bystander", 502);
  const rooms = async () => (await (await get("/api/characters/published?rooms=1&revisions=1")).json()).rooms;
  DB.raw.prepare("INSERT INTO main_room_claims VALUES ('HQ-13',501,77,?)").run('{"format":1,"room":"HQ-13"}');
  const [old] = await rooms();
  const feed = await get("/api/characters/published?rooms=1", { "x-ooga-revisions": "1" });
  assert.deepEqual((await feed.json()).rooms, [old]);
  DB.raw.prepare("UPDATE main_room_claims SET layout = ?").run('{"format":1,"room":"HQ-13","welcome":"New"}');
  const [now] = await rooms(), target = { room: now.key, revision: now.revision };
  assert.notEqual(now.revision, old.revision);
  assert.equal((await call(viewer, env, "/api/characters/report", "POST", { ...target, handle: me.login, reason: "look" })).status, 200);
  const act = action => call(team, env, "/api/characters/moderation", "POST", { ...target, action, previous: old.revision });
  assert.equal((await act("quarantine")).status, 200);
  assert.equal((await rooms())[0].layout, null);
  assert.equal((await act("rollback")).status, 200);
  assert.deepEqual((await rooms())[0].layout, old.layout);
  assert.equal((await (await get("/api/characters/published?handles=newcomer")).json()).characters.length, 1);
  DB.raw.exec("INSERT INTO character_repos(player_id, repo_id) VALUES(502,99); UPDATE main_room_claims SET player_id=502,repo_id=99");
  assert.equal((await rooms())[0].revision === now.revision, false);
  assert.equal((await act("rollback")).status, 409);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM appearance_previous").get().n, 0);
});

test("contract: a maintainer can moderate revisions and bans, loses both on demotion and gets no team or poker powers", async t => {
  const { DB, env: base, me, state } = repository(t);
  await syncRepository(base, me);
  state.head++; state.text = character("newcomer", "replacement");
  await syncRepository(base, me);
  const env = { ...base, SITE_ORIGIN: SITE, TEAM_IDS: "900", REVISION_MODERATORS_TOKEN: "fixture" };
  const team = await signIn(env, "keeper", 900), reviewer = await signIn(env, "reader", 502), player = await signIn(env, "guest", 503);
  const path = "/api/characters/moderation";
  const request = (action, fields) => action ? call(reviewer, env, path, "POST", { action, handle: me.login, ...fields }) : call(reviewer, env, path);
  assert.equal((await request()).status, 404);
  const at = Date.now() - 10000;
  const refresh = (time, role) => syncRevisionModerators(env, time, async () =>
    Response.json([{ type: "User", id: 502, role_name: role, permissions: { admin: false } }]));
  await refresh(at, "maintain");
  const permissions = (await call(reviewer, env, "/api/me")).body;
  assert.equal(permissions.moderator, undefined);
  assert.equal(permissions.canBan, true);
  assert.equal((await call(team, env, "/api/me")).body.canBan, undefined);
  assert.equal(mayHost(env, 502), false);
  assert.equal(mayHost(env, 900), true);
  const { current, previous } = (await request("inspect")).body;
  const target = { revision: current.revision, previous: previous.revision };
  const report = (who, reason, revision) => call(who, env, "/api/characters/report", "POST", { handle: me.login, reason, revision });
  assert.equal((await report(player, "look", current.revision)).status, 200);
  assert.equal((await report(team, "behaviour", current.revision)).status, 200);
  assert.equal((await report(reviewer, "words")).status, 200);
  const overview = (await request()).body;
  assert.deepEqual(Object.keys(overview).sort(), ["quarantine", "reports"]);
  assert.equal(overview.reports.length, 1);
  const [row] = overview.reports;
  assert.deepEqual([row.revision, row.reasons, row.reporters, row.login], [target.revision, "look", 1, undefined]);
  for (const action of ["block", "unblock", "dismiss", "pause", "resume"])
    assert.equal((await request(action, { what: "publishing" })).status, 404, action);
  const account = (await request("account")).body;
  assert.deepEqual(account, me);
  assert.equal((await request("ban", { id: 900, login: "keeper" })).status, 403);
  assert.equal((await request("ban", { id: 502, login: "reader" })).status, 403);
  assert.equal((await request("ban", { ...account, login: "guest" })).status, 409);
  const full = (await call(team, env, path)).body;
  assert.ok(full.blocks && full.pauses && full.reports.some(r => r.revision === null));
  for (const action of ["quarantine", "rollback", "release"]) {
    const { status, body } = await request(action, target);
    assert.equal(status, 200);
    assert.deepEqual(Object.keys(body).sort(), ["quarantine", "reports"]);
    assert.deepEqual(body.reports, overview.reports);
    assert.equal(body.quarantine.length, action === "release" ? 0 : 1);
    if (action === "rollback") assert.equal(body.quarantine[0].replacement, previous.revision);
  }
  // The same session and even a request already reading its body must lose the grant.
  const limit = { limit: async () => { await refresh(at + 1000, "push"); return { success: true }; } };
  env.EQUIPMENT_LIMITER = limit;
  assert.equal((await request("quarantine", target)).status, 409);
  delete env.EQUIPMENT_LIMITER;
  assert.equal((await request()).status, 404);
  assert.equal((await request("inspect")).status, 404);
  assert.equal((await request("quarantine", target)).status, 404);
  assert.equal((await request("bans")).status, 404);
  assert.equal((await call(reviewer, env, "/api/me")).body.canBan, undefined);
  assert.equal((await call(team, env, path)).body.quarantine.length, 0);
  await refresh(at + 2000, "maintain");
  assert.equal((await request()).status, 200);
  env.EQUIPMENT_LIMITER = { limit: async () => { await refresh(at + 3000, "push"); return { success: true }; } };
  assert.equal((await request("ban", account)).status, 409);
  delete env.EQUIPMENT_LIMITER;
  assert.equal(DB.raw.prepare("SELECT banned_at FROM players WHERE id = 501").get().banned_at, null);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_blocks").get().n, 0);
  await refresh(at + 4000, "maintain");
  delete env.REVISION_MODERATORS_TOKEN;
  assert.equal((await request()).status, 404);
  assert.equal((await request("bans")).status, 404);
  assert.equal((await call(team, env, path)).status, 200);
});

test("rule: older pages can report and a team character block lasts until it is lifted", async (t) => {
  const { DB, env: base, told, me } = repository(t);
  await syncRepository(base, me);
  const env = { ...base, SITE_ORIGIN: SITE, TEAM_IDS: "900, 901" };
  const saved = globalThis.fetch;
  const team = await signIn(env, "keeper", 900), player = await signIn(env, "bystander", 502);
  DB.raw.prepare("INSERT INTO players (id, login, created_at, last_login_at) VALUES (901, 'other-keeper', 0, 1)").run();
  assert.equal((await call(player, env, "/api/characters/report", "POST", { handle: "newcomer", reason: "look" })).status, 200);
  assert.equal((await call(player, env, "/api/characters/report", "POST", { handle: "newcomer", reason: "words" })).status, 200);
  assert.equal((await call(player, env, "/api/characters/moderation")).status, 404);
  assert.equal((await call(player, env, "/api/characters/moderation", "POST", { action: "ban", handle: "newcomer" })).status, 404);
  assert.deepEqual((await call(team, env, "/api/characters/moderation")).body.reports.map((r) => [r.login, r.reporters, r.reasons]), [["Newcomer", 1, "words"]]);
  assert.equal((await call(team, env, "/api/characters/moderation", "POST", { action: "block", handle: "other-keeper" })).status, 403);
  await call(team, env, "/api/characters/moderation", "POST", { action: "block", handle: "newcomer", reason: "words" });
  assert.deepEqual(told.at(-1), { handle: "newcomer", digest: null });
  globalThis.fetch = saved;
  assert.match((await syncRepository(env, me)).error, /moderator/);
  await call(team, env, "/api/characters/moderation", "POST", { action: "unblock", handle: "newcomer" });
  assert.equal((await syncRepository(env, me)).changes.length, 1);
});

test("contract: only OBL admins and maintainers can ban, page through every ban and restore sign-in by account id", async t => {
  const { DB, env: base, told, me, state, get } = repository(t);
  const evicted = [];
  const env = { ...base, SITE_ORIGIN: SITE, TEAM_IDS: "900", REVISION_MODERATORS_TOKEN: "fixture",
    ROOM: { getByName: name => ({ ...base.ROOM.getByName(name), forgetEquipment: async id => evicted.push([name, id]) }) } };
  const team = await signIn(env, "team", 900), admin = await signIn(env, "admin", 901);
  const maintainer = await signIn(env, "maintainer", 902), player = await signIn(env, me.login, me.id);
  await syncRepository(env, me);
  const roles = [{ type: "User", id: 901, role_name: "admin", permissions: { admin: true } },
    { type: "User", id: 902, role_name: "maintain", permissions: { admin: false } }];
  await syncRevisionModerators(env, Date.now() - 1000, async url => url.includes("per_page=1&")
    ? Response.json(roles.slice(0, 1), { headers: { link: '<https://api.github.com/collaborators?page=2>; rel="last"' } })
    : Response.json(roles));
  const path = "/api/characters/moderation";
  const act = (who, action, fields) => call(who, env, path, "POST", { action, ...fields });
  for (const who of [team, player]) for (const action of ["account", "ban", "bans", "banPreview", "unban"])
    assert.equal((await act(who, action, { ...me, handle: me.login, bannedAt: 1 })).status, 404, action);
  assert.equal((await call(admin, env, "/api/me")).body.canBan, true);
  assert.equal((await act(admin, "account", { handle: me.login, id: 900 })).status, 409);
  const account = (await act(admin, "account", { handle: me.login, id: me.id })).body;
  assert.deepEqual(account, me);
  // A failed withdrawal must leave the account, session and publication intact.
  DB.raw.exec(`CREATE TRIGGER fail_withdrawal BEFORE DELETE ON character_published
    BEGIN SELECT RAISE(ABORT, 'withdrawal failed'); END`);
  await assert.rejects(act(admin, "ban", account), /withdrawal failed/);
  DB.raw.exec("DROP TRIGGER fail_withdrawal");
  assert.equal(DB.raw.prepare("SELECT banned_at FROM players WHERE id = 501").get().banned_at, null);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_blocks").get().n, 0);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_published WHERE player_id = 501").get().n, 1);
  // Retry while account erasure waits for Rescue. The ban wins without
  // leaving the account locked out of Rescue after reinstatement.
  let request;
  const GAMES = { idFromName: name => name, get: () => ({ forgetAccount: async () => {
    request ??= act(admin, "ban", account);
    await request;
    return true;
  } }) };
  assert.equal((await call(player, { ...env, GAMES }, "/api/me", "DELETE")).status, 403);
  assert.deepEqual((await request).body, { ok: true });
  assert.equal(DB.raw.prepare("SELECT rescue_deleting FROM players WHERE id = 501").get().rescue_deleting, 0);
  assert.deepEqual(evicted, [["island", me.id], ["emberden-aquarium", me.id]]);
  assert.deepEqual(told.at(-1), { handle: "newcomer", digest: null });
  assert.equal((await call(player, env, "/api/me")).body.player, null);
  assert.equal((await signIn(env, "renamed", me.id)).status, 403);
  await deletePlayer(DB, me.id);
  assert.equal((await signIn(env, "renamed", me.id)).status, 403);
  assert.deepEqual((await call(team, env, path)).body.blocks, []);
  // Include operator bans without a matching character block and a reused login.
  const add = DB.raw.prepare("INSERT INTO players(id, login, created_at, last_login_at, banned_at) VALUES(?, ?, 0, 1, 2)");
  for (let i = 0; i < 52; i++) add.run(1000 + i, i ? "other" + i : me.login);
  DB.raw.prepare("UPDATE players SET ban_reason = 'private operator note (by 901)' WHERE id = 1000").run();
  DB.raw.prepare("UPDATE players SET ban_reason = 'Account ban (by 999)' WHERE id = 1001").run();
  DB.raw.prepare("UPDATE players SET ban_reason = 'look (by 900)' WHERE id = 1002").run();
  const first = (await act(maintainer, "bans")).body;
  assert.ok(first.next);
  const last = (await act(maintainer, "bans", { after: first.next })).body;
  assert.equal(last.next, null);
  assert.deepEqual([...first.bans, ...last.bans].map(row => row.id), [me.id, ...Array.from({ length: 52 }, (_, i) => 1000 + i)]);
  assert.deepEqual((await act(maintainer, "bans", { search: "ThEr51" })).body.bans.map(row => row.id), [1051]);
  assert.deepEqual((await act(admin, "bans", { search: "1050" })).body.bans.map(row => row.id), [1050]);
  assert.deepEqual((await act(admin, "bans", { search: "maintainer" })).body.bans, []);
  assert.equal((await act(admin, "bans", { search: "%" })).status, 400);
  const [ban] = first.bans;
  assert.deepEqual(Object.keys(ban).sort(), ["bannedAt", "bannedBy", "id", "login"]);
  assert.equal(ban.login, "renamed");
  assert.deepEqual(ban.bannedBy, { id: 901, login: "admin" });
  assert.equal(ban.bannedAt, DB.raw.prepare("SELECT banned_at FROM players WHERE id = 501").get().banned_at);
  assert.equal(first.bans[1].bannedBy, null);
  assert.doesNotMatch(JSON.stringify(first), /operator note/);
  assert.deepEqual(first.bans[2].bannedBy, { id: 999, login: null });
  assert.deepEqual(first.bans[3].bannedBy, { id: 900, login: "team" });
  // The public copy is gone. Each explicit inspection reads today's file
  // from the linked repo, and a reused login never substitutes another owner.
  const inspect = () => act(maintainer, "banPreview", { id: ban.id, bannedAt: ban.bannedAt });
  assert.equal((await act(admin, "banPreview", { ...ban, bannedAt: 1 })).status, 409);
  assert.equal((await inspect()).body.repo, "Newcomer/ooga-characters");
  state.head++; state.text = character("newcomer", "changed after the ban");
  assert.equal((await inspect()).body.model.character.voice.poke, "changed after the ban");
  assert.deepEqual((await (await get("/api/characters/published?handles=newcomer")).json()).characters, []);
  state.ownerId = 1000;
  assert.equal((await inspect()).status, 422);
  state.ownerId = me.id; state.private = true;
  assert.equal((await inspect()).status, 422);
  state.private = false; state.text = "{}";
  assert.equal((await inspect()).status, 422);
  state.text = character("newcomer");
  DB.raw.prepare("UPDATE character_repos SET repo_id = NULL WHERE player_id = 501").run();
  state.discovery = null;
  assert.equal((await inspect()).body.repo, "Newcomer/ooga-characters");
  assert.equal(state.discovery, "/repos/Newcomer/ooga", "resolve the current owner by id before discovery");
  state.onManifest = () => DB.raw.prepare("UPDATE revision_moderators SET github_ids = '[901]'").run();
  assert.equal((await inspect()).status, 409);
  state.onManifest = null;
  DB.raw.prepare("UPDATE revision_moderators SET github_ids = '[901,902]'").run();
  assert.equal((await act(maintainer, "unban", { ...ban, bannedAt: 1 })).status, 409);
  assert.deepEqual((await act(maintainer, "unban", ban)).body, { ok: true });
  assert.equal((await inspect()).status, 409);
  assert.equal((await act(admin, "bans")).body.bans[0].id, 1000);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_blocks").get().n, 0);
  assert.equal((await call(player, env, "/api/me")).body.player, null);
  assert.ok((await signIn(env, "renamed", me.id)).token);
  // A verified App publisher can be banned before signing in. A chat record alone cannot.
  DB.raw.prepare("INSERT INTO players(id, login, created_at, last_login_at) VALUES(508, 'app-only', 0, 0)").run();
  const publisher = { id: 508, login: "app-only" };
  assert.equal((await act(admin, "account", { handle: publisher.login })).status, 409);
  assert.equal((await act(admin, "ban", publisher)).status, 409);
  DB.raw.prepare("INSERT INTO character_installations(installation_id, player_id, checked_at) VALUES(12, 508, 1)").run();
  assert.deepEqual((await act(admin, "account", { handle: publisher.login })).body, publisher);
  assert.deepEqual((await act(maintainer, "ban", publisher)).body, { ok: true });
  assert.equal((await signIn(env, publisher.login, publisher.id)).status, 403);
});

test("rule: what the page poses every frame is checked before a character is published", () => {
  const { validate } = globalThis.BL.characterBaked, broken = (change) => { const data = JSON.parse(character("newcomer")); change(data); return validate(data); };
  assert.equal(broken(() => {}), null);
  // A mesh reaching six units, of as many corners and faces as asked; its index in the file.
  const wide = (d, corners = 3, faces = 1) => {
    const v = new Float32Array(corners * 3); v.set([6, 0, 0, 0, 6, 0, 0, 0, 6]);
    const b64 = (a) => Buffer.from(a.buffer).toString("base64");
    d.geometries.push({ verts: b64(v), sizes: b64(new Uint8Array(faces).fill(3)), index: b64(Uint32Array.from({ length: faces * 3 }, (_, i) => i % 3)), colors: b64(new Uint8Array(faces * 3)) });
    return d.geometries.length - 1;
  };
  for (const [name, change] of Object.entries({
    "gunBananas as a node": (d) => { d.parts.gunBananas = 5; }, "a missing arm": (d) => { delete d.parts.forearmL; }, "a list for a node": (d) => { d.parts.club = [d.parts.club]; },
    "a head off the root": (d) => { d.parts.head = d.parts.snack; }, "an unknown part": (d) => { d.parts.wing = 1; }, "a bodiless torso": (d) => { delete d.nodes[d.parts.torso].geometry; },
    "a jetpack with no flame": (d) => { d.parts.jetpack = d.parts.gun; }, "a nunchaku with no chain": (d) => { d.character.look.nunchaku = true; },
    "no elbow": (d) => { delete d.build.elbow; }, "a short fist": (d) => { d.build.fist.tip.pop(); }, "no club rest": (d) => { d.build.clubRest = {}; }, "no club skin": (d) => { d.build.skins.club = {}; },
    "a height in words": (d) => { d.character.look.height = "tall"; }, "a colour in words": (d) => { d.character.look.skin = "url(x)"; }, "a gun with no rotation": (d) => { delete d.nodes[d.parts.gun].quaternion; }, "fingers with no rotation": (d) => { delete d.nodes[d.parts.fingersL].quaternion; },
    "one node for two parts": (d) => { d.parts.sigil = d.parts.head; }, "a node twice in a list": (d) => { d.parts.nativeHat = [d.parts.face, d.parts.face]; }, "the root as a part": (d) => { d.parts.sigil = 0; },
    "an arm trailing from itself": (d) => { d.nodes.push({ ...d.nodes[d.parts.snack], parent: d.parts.club }); d.parts.chuk = d.nodes.length - 1; d.parts.chukTrail = [d.parts.armR]; },
    "a trail off the hand": (d) => { d.nodes.push({ ...d.nodes[d.parts.snack], parent: d.parts.club }, { ...d.nodes[d.parts.snack], parent: 0 }); d.parts.chuk = d.nodes.length - 2; d.parts.chukTrail = [d.nodes.length - 1]; },
    "a pet shrunk to nothing": (d) => { d.nodes.push({ ...d.nodes[d.parts.snack], parent: 0, scale: [1e-9, 1e-9, 1e-9] }); d.parts.dog = d.nodes.length - 1; },
    "a part turned inside out": (d) => { d.nodes[d.parts.armR].scale[0] = -1; }, "a rotation that is none": (d) => { d.nodes[d.parts.gun].quaternion = [0, 0, 0, 0]; },
    "gear scaled out of sight": (d) => { d.nodes.push({ ...d.nodes[d.parts.snack], parent: d.parts.head, scale: [50, 50, 50] }, { ...d.nodes[d.parts.snack], parent: d.nodes.length, scale: [50, 50, 50] }); d.parts.nativeHeadgear = [d.nodes.length - 2]; },
    "one heavy mesh drawn many times": (d) => { const g = wide(d, 3, 9000); while (d.nodes.length < 90) d.nodes.push({ ...d.nodes[d.parts.snack], parent: 0, geometry: g }); },
    "a small circle the page opens wide": (d) => { const g = wide(d); d.nodes.push({ ...d.nodes[d.parts.snack], parent: 0, scale: [0.02, 0.02, 0.02] }, { ...d.nodes[d.parts.snack], parent: d.nodes.length, position: [0, 0, 0], scale: [50, 50, 50], geometry: g }); d.parts.sigil = d.nodes.length - 2; },
    "a weapon shrunk in the file": (d) => { const g = wide(d); d.nodes[d.parts.club].scale = [0.02, 0.02, 0.02]; d.nodes.push({ ...d.nodes[d.parts.snack], parent: d.parts.club, scale: [50, 50, 50], geometry: g }); },
    "a weapon too big for the other hand": (d) => { d.nodes[d.parts.armL].scale = [50, 50, 50]; },
    "one mesh of many corners drawn many times": (d) => { const g = wide(d, 9000); while (d.nodes.length < 90) d.nodes.push({ ...d.nodes[d.parts.snack], parent: d.parts.head, geometry: g }); },
    "a light mesh with a heavy twin": (d) => { const g = wide(d), twin = wide(d, 3, 9000); d.build.tint = [[g, twin]]; while (d.nodes.length < 90) d.nodes.push({ ...d.nodes[d.parts.snack], parent: 0, geometry: g }); },
    "a twin of a twin": (d) => { const g = wide(d), via = wide(d), twin = wide(d, 3, 9000); d.build.tint = [[g, via], [via, twin]]; while (d.nodes.length < 90) d.nodes.push({ ...d.nodes[d.parts.snack], parent: 0, geometry: g }); },
    "a rifle slung a mile behind": (d) => { d.build.back = 900; }, "a weapon held a mile off": (d) => { d.build.clubRest.z = -900; }, "a charm that drops a mile": (d) => { d.nodes[d.parts.snack].flatDrop = 9; },
    "a big pet's pack set far off": (d) => { d.nodes.push({ ...d.nodes[d.parts.snack], parent: 0, scale: [8, 8, 8], packAt: { y: 3, z: 3, scale: 3 } }); d.parts.dog = d.nodes.length - 1; },
    "a pet's pack turned inside out": (d) => { d.nodes.push({ ...d.nodes[d.parts.snack], parent: 0, scale: [8, 8, 8], packAt: { y: 0, z: 0, scale: -3 } }); d.parts.dog = d.nodes.length - 1; },
    "a pet the wardrobe enlarges past the reach": (d) => { const g = wide(d); d.nodes.push({ ...d.nodes[d.parts.snack], parent: 0, position: [0, 0, 0], scale: [1.8, 1.8, 1.8], geometry: g, packAt: { y: 0, z: 0, scale: 0.01 } }); d.parts.dog = d.nodes.length - 1; },
    "a stock rifle swapped onto a scaled node": (d) => { d.hooks = d.hooks.filter((h) => h !== "gear"); d.nodes[d.parts.gunBody].scale = [20, 20, 20]; d.nodes[d.parts.gunBody].position = [0, 0, 0]; d.geometries[d.nodes[d.parts.gunBody].geometry].verts = Buffer.from(new Float32Array([0.01, 0, 0, 0, 0.01, 0, 0, 0, 0.01]).buffer).toString("base64"); d.geometries[d.nodes[d.parts.gunBody].geometry].sizes = Buffer.from([3]).toString("base64"); d.geometries[d.nodes[d.parts.gunBody].geometry].index = Buffer.from(new Uint32Array([0, 1, 2]).buffer).toString("base64"); d.geometries[d.nodes[d.parts.gunBody].geometry].colors = Buffer.from([1, 1, 1]).toString("base64"); delete d.geometries[d.nodes[d.parts.gunBody].geometry].emissive; delete d.geometries[d.nodes[d.parts.gunBody].geometry].normals; },
    "half a bare head": (d) => { d.bare = { headOpen: d.build.headOpen }; },
  })) assert.ok(broken(change), name);
});

test("rule: a held-back account still withdraws what its manifest no longer names, and nothing new is published", async (t) => {
  const { DB, env, state, files, me } = repository(t, { bucket: true });
  await syncRepository(env, me);
  DB.raw.prepare("UPDATE character_repos SET publish_count = ?").run(PUBLISH_PER_DAY);
  state.head = 2; state.text = character("newcomer", "later");
  assert.match((await syncRepository(env, me)).error, /the most a day/);
  assert.equal(files.size, 1, "the last good one stays");
  state.head = 3; state.names = ["someone-else"];
  const gone = await syncRepository(env, me);
  assert.deepEqual(gone.changes, [{ handle: "newcomer", digest: null }]);
  assert.match(gone.error, /the most a day/);
  assert.equal(files.size, 0);
  state.names = null;
  DB.raw.prepare("UPDATE character_repos SET publish_day = publish_day - 1").run();
  assert.equal((await syncRepository(env, me)).changes.length, 1, "the same commit is read once it may be");
});

test("rule: taking the only character out of the manifest withdraws it, and naming it again brings it back", async (t) => {
  const { DB, env, state, files, me } = repository(t, { bucket: true });
  await syncRepository(env, me);
  state.head = 2; state.names = [];
  const gone = await syncRepository(env, me);
  assert.deepEqual([gone.changes, gone.error, files.size], [[{ handle: "newcomer", digest: null }], null, 0]);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_published").get().n, 0);
  state.head = 3; state.names = null;
  assert.equal((await syncRepository(env, me)).changes.length, 1);
});

test("rule: a block set while a repository is being read publishes nothing from it", async (t) => {
  const { DB, env, state, files, me } = repository(t, { bucket: true });
  state.onManifest = () => DB.raw.prepare("INSERT OR IGNORE INTO character_blocks (player_id, reason, blocked_by, blocked_at) VALUES (501, 'look', 900, 1)").run();
  const read = await syncRepository(env, me);
  assert.deepEqual([read.changes, files.size], [[], 0]);
  assert.match(read.error, /moderator/);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_published").get().n + DB.raw.prepare("SELECT count(*) AS n FROM character_update_notices").get().n, 0);
  state.onManifest = null;
  DB.raw.prepare("DELETE FROM character_blocks").run();
  assert.equal((await syncRepository(env, me)).changes.length, 1, "read again once the block is lifted");
});

test("rule: an account whose files cannot be deleted stays, to be deleted again", async (t) => {
  const { DB, env: base, files, me } = repository(t, { bucket: true }), env = { ...base, SITE_ORIGIN: SITE, ROOM: { getByName: () => ({ charactersPublished: async () => {}, forgetVoiceLinks: async () => {}, forgetEquipment: async () => {} }) } };
  await syncRepository(env, me);
  const saved = globalThis.fetch, who = await signIn(env, "Newcomer", 501), remove = env.CHARACTERS.delete;
  globalThis.fetch = saved;
  const ask = () => who.worker.fetch(new Request(`${SITE}/api/me`, { method: "DELETE", headers: { origin: SITE, cookie: `__Host-obl_session=${who.token}` } }), env, { waitUntil: () => {} });
  env.CHARACTERS.delete = async () => { throw new Error("away"); };
  assert.equal((await ask()).status, 503);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM players WHERE id = 501").get().n, 1);
  env.CHARACTERS.delete = remove;
  // After deletion commits, even a failed island refresh must leave the
  // browser signed out and let the remaining account cleanup run.
  const forgotten = [];
  let attempted = false;
  Object.assign(env, { ENVIRONMENT: "production", PERSONAL_BEDROOMS: "1" });
  env.ROOM.getByName = name => ({
    async refreshBedrooms() { attempted = true; throw new Error("island unavailable"); },
    async charactersPublished() {},
    async forgetVoiceLinks(id) { forgotten.push([name, id]); }
  });
  const result = await ask();
  assert.equal(attempted, true);
  assert.equal(result.status, 204);
  assert.match(result.headers.get("set-cookie"), /Max-Age=0/i);
  assert.deepEqual(forgotten, [["island", 501], ["emberden-aquarium", 501]]);
  assert.deepEqual([files.size, DB.raw.prepare("SELECT count(*) AS n FROM players WHERE id = 501").get().n], [0, 0]);
});

test("rule: a file published while its account is being deleted goes with the account, whichever is first", async (t) => {
  const { DB, env: base, state, files, me } = repository(t, { bucket: true }), env = { ...base, SITE_ORIGIN: SITE, ROOM: { getByName: () => ({ charactersPublished: async () => {}, forgetVoiceLinks: async () => {}, forgetEquipment: async () => {} }) } };
  await syncRepository(env, me);
  // The account goes while the new revision is being stored.
  const put = env.CHARACTERS.put.bind(env.CHARACTERS);
  env.CHARACTERS.put = async (...args) => { await put(...args); await forgetFiles(env, me.id); await deletePlayer(DB, me.id); };
  state.head = 2; state.text = character("newcomer", "later");
  await syncRepository(env, me).catch(() => {});
  assert.equal(files.size, 0, "stored after the account went");
});

test("rule: a revision published between an account's files and its rows being deleted goes too", async (t) => {
  const { DB, env: base, state, files, me } = repository(t, { bucket: true }), env = { ...base, SITE_ORIGIN: SITE, ROOM: { getByName: () => ({ charactersPublished: async () => {}, forgetVoiceLinks: async () => {}, forgetEquipment: async () => {} }) } };
  await syncRepository(env, me);
  const saved = globalThis.fetch, who = await signIn(env, "Newcomer", 501), remove = env.CHARACTERS.delete.bind(env.CHARACTERS);
  globalThis.fetch = saved;
  env.CHARACTERS.delete = async (keys) => {
    env.CHARACTERS.delete = remove;
    await remove(keys);
    state.head = 2; state.text = character("newcomer", "later");
    assert.equal((await syncRepository(env, me, { force: true })).changes.length, 1);
  };
  const reply = await who.worker.fetch(new Request(`${SITE}/api/me`, { method: "DELETE", headers: { origin: SITE, cookie: `__Host-obl_session=${who.token}` } }), env, { waitUntil: () => {} });
  assert.deepEqual([reply.status, files.size, DB.raw.prepare("SELECT count(*) AS n FROM character_published").get().n], [204, 0, 0]);
});

test("rule: only the cast's sayings are read, whatever case their login is kept in", async () => {
  const { readSayings } = await import("../src/profiles.js"), DB = memoryD1(MIGRATIONS);
  const [own] = (await import("../src/characters.gen.json", { with: { type: "json" } })).default, login = own.github_login || own.handle;
  for (const [id, name] of [[1, login.toUpperCase()], [2, "newcomer"]]) {
    DB.raw.prepare("INSERT INTO players (id, login, created_at, last_login_at) VALUES (?, ?, 1, 1)").run(id, name);
    DB.raw.prepare("INSERT INTO player_profiles (player_id, character, body, revision, updated_at) VALUES (?, ?, ?, 1, 1)").run(id, name, JSON.stringify({ sayings: ["hm"] }));
  }
  assert.deepEqual(await readSayings({ DB }), { [own.handle.toLowerCase()]: ["hm"] });
});

// A body load includes asynchronous Web Crypto work. Wait for that read and the
// registry microtasks it starts, except when the test deliberately holds a reply.
const turn = () => new Promise(done => setImmediate(done));
const settleReads = BL => {
  const read = BL.characterBaked.read;
  let last;
  BL.characterBaked = { ...BL.characterBaked, read: (...args) => (last = read(...args)) };
  return async () => {
    await turn();
    if (last) await Promise.allSettled([last]);
    await turn();
  };
};
const hash = text => createHash("sha256").update(text).digest("hex");
test("rule: the page shares, cancels and prioritizes personal reads, admitting only one expensive turn each frame", async () => {
  const frames = [], reads = [];
  const context = createContext({ AbortController, requestAnimationFrame: fn => frames.push(fn), navigator: { deviceMemory: 4 } });
  context.window = context;
  context.BL = { net: { ownCharacter: () => ({ handle: "self" }) }, characterBaked: {
    read: async (pack, json, expected, digest, job) => {
      reads.push(job);
      await context.BL.characterLoads.turn(job);
      return digest;
    }
  } };
  runInContext(readFileSync(new URL("../../src/js/character-loads.js", import.meta.url), "utf8"), context);
  const lane = context.BL.characterLoads;
  const request = (handle, d = handle) => lane.request("/pack", "/json", { handle }, d);
  const step = async () => { assert.equal(frames.length, 1); frames.shift()(); await turn(); };
  const old = request("old"), far = request("far"), near = request("near"), self = request("self");
  const gone = request("gone");
  assert.equal(request("near"), near);
  assert.equal(lane.stats().active, 1);
  assert.equal(lane.stats().waiting, 4);
  lane.view("far", true, { x: 20, z: 0 }, { x: 0, z: 0 });
  lane.view("near", true, { x: 1, z: 0 }, { x: 0, z: 0 });
  lane.forget("gone");
  const fresh = request("old", "updated");
  assert.ok(reads[0].signal.aborted);
  assert.equal(await gone, null);
  assert.equal(await old, null);
  await turn();
  for (const handle of ["self", "near", "far", "old"]) {
    assert.equal(reads.at(-1).handle, handle);
    await step();
    assert.equal(lane.stats().turns, 1);
    await step();
  }
  assert.deepEqual(await Promise.all([self, near, far, fresh]), ["self", "near", "far", "updated"]);
  assert.equal(reads.length, 5);
  assert.equal(lane.stats().active + lane.stats().waiting + frames.length, 0);
});

test("rule: personal model budgets protect the wearer and account for replacement and release", () => {
  const retired = [], frames = [];
  const context = createContext({ navigator: { deviceMemory: 4 }, requestAnimationFrame: fn => frames.push(fn) });
  context.window = context;
  context.BL = { net: { ownCharacter: () => ({ handle: "wearer" }) },
    characterLive: { retire(name) { retired.push(name); lane.release(name); } } };
  runInContext(readFileSync(new URL("../../src/js/character-loads.js", import.meta.url), "utf8"), context);
  const lane = context.BL.characterLoads, { limits } = lane.stats();
  for (const field of ["bytes", "faces", "verts"]) {
    const body = {}, other = {};
    lane.measure(body, { bytes: 1, faces: 1, verts: 1, [field]: limits[field] });
    lane.measure(other, { bytes: 1, faces: 1, verts: 1 });
    assert.ok(lane.admit("visitor", body));
    assert.ok(lane.admit("visitor", body), "the same slot is replaced");
    assert.equal(lane.admit("another", other), false);
    assert.equal(lane.admit("wearer", other, () => false), false, "a failed build cannot displace a good one");
    assert.equal(lane.stats()[field], limits[field]);
    assert.ok(lane.admit("wearer", other));
    assert.equal(lane.admit("visitor", body), false);
    lane.forget("wearer"); lane.forget("visitor"); lane.forget("another");
    assert.equal(lane.stats()[field], 0);
  }
  assert.deepEqual(retired, ["visitor", "visitor", "visitor"]);
  assert.ok(lane.rebuild());
  assert.equal(lane.rebuild(), false);
  frames.shift()();
  assert.ok(lane.rebuild());
});

test("contract: hosted bodies keep the last good revision and only live updates can use a confirmed former handle", async () => {
  let body = character("bitclank-bill");
  const context = createContext({ crypto, TextDecoder, TextEncoder, AbortController, AbortSignal, fetch: async () => new Response(body) });
  context.window = context;
  for (const name of ["math", "contributor-identities", "characters", "character-baked", "character-loads"])
    runInContext(readFileSync(new URL(`../../src/js/${name}.js`, import.meta.url), "utf8"), context);
  const { characters, characterBaked } = context.BL, handle = "bitclank-bill", first = hash(body);
  characters.add(JSON.parse(body).character);
  const current = characters.get(handle);
  const stage = (digest = hash(body)) => characterBaked.publishDeferred(handle, "/art/body.json", digest);
  await stage();
  assert.equal(current.digest, first);
  const before = current.baked;
  // Some browsers have a timeout signal but cannot combine signals natively.
  let deadline, transfer;
  context.AbortSignal = { timeout: () => (deadline = new AbortController()).signal };
  const respond = context.fetch;
  context.fetch = (url, { signal }) => new Promise((resolve, reject) => {
    transfer = signal;
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  const timed = stage();
  deadline.abort();
  assert.ok(transfer.aborted);
  await timed;
  const withdrawn = stage();
  context.BL.characterLoads.cancel(handle);
  assert.ok(transfer.aborted);
  await withdrawn;
  context.fetch = respond;
  assert.equal(current.baked, before);

  body = character(handle, "another");
  await stage("0".repeat(64));
  assert.equal(current.baked, before);
  body = character("Bitcoin-Bill");
  const live = () => characterBaked.read("/pack", "/json", current, hash(body));
  assert.equal((await live()).character.handle, "Bitcoin-Bill");
  await stage();
  assert.equal(current.baked, before);
  const renamed = JSON.parse(body);
  renamed.character.github = "unrelated";
  body = JSON.stringify(renamed);
  assert.equal(await live(), null);
  body = character(handle, "late");
  const pending = stage();
  context.BL.characterLive = { accepts: () => false };
  await pending;
  assert.equal(current.baked, before);
  assert.equal(current.digest, first);
  delete context.BL.characterLive;
  await stage();
  assert.equal(current.digest, hash(body));
});

test("rule: a newcomer's own character is asked for again when the room returns, and one that cannot be built is never shown", async () => {
  const asked = [], heard = [], subscribers = [];
  const legacy = JSON.parse(character("newcomer"));
  Object.assign(legacy.character.look, { eyeColor: "#abcdef", eyeGlow: 0.5, futureFlag: true, maintainer: true, jetTank: 3, wardrobeKey: "other" });
  let body = JSON.stringify(legacy), build = () => ({}), digest = hash(body), changes = null, movements = null, pets = null, delay = null;
  const me = { handle: "newcomer" }, net = { characterRepos: true, room: "connecting" };
  const context = createContext({ window: {}, crypto, TextDecoder, TextEncoder, URLSearchParams, AbortController, AbortSignal, setTimeout: (fn) => { queueMicrotask(fn); }, fetch: async (url) => {
    asked.push(url);
    if (delay && url.includes("/json/")) await delay;
    return new Response(url.includes("?handles=") ? JSON.stringify({ characters: [{ handle: "newcomer", digest, movements, pets }] }) : url.includes("/json/") ? body : '{"characters":[]}');
  } });
  context.window = context;
  context.BL = { models: { templateFor: () => build(), forgetBaked() {}, forgetCharacter() {} }, net: { remotes: new Map(), ownCharacter: () => context.BL.characters.get(me.handle),
    subscribe: (fn) => subscribers.push(fn), subscribeCharacters: (fn) => { changes = fn; } } };
  for (const name of ["math", "contributor-identities", "characters", "character-baked", "character-loads", "character-movements", "equipment-wardrobe", "character-live"])
    runInContext(readFileSync(new URL(`../../src/js/${name}.js`, import.meta.url), "utf8"), context);
  const { characters, characterLive } = context.BL, settle = settleReads(context.BL);
  characters.meet("newcomer");
  characterLive.subscribe((handle) => heard.push(handle));
  const tell = async (room) => { net.room = room; for (const fn of subscribers) fn(net); await settle(); };
  const times = () => asked.filter((url) => url.includes("?handles=")).length;
  await tell("live");
  assert.equal(characters.get("newcomer").digest, digest);
  const baked = characters.get("newcomer").baked;
  const priorTag = characterLive.owner(me.handle, baked);
  assert.equal(JSON.stringify(baked), body, "the original revision is retained");
  const traits = characters.traitsFor(me.handle);
  assert.equal(traits.eyeColor, "#abcdef");
  assert.equal(traits.eyeGlow, 0.5);
  for (const key of ["futureFlag", "maintainer", "jetTank", "wardrobeKey"]) {
    assert.ok(!Object.hasOwn(characters.get(me.handle).look, key));
    assert.ok(!Object.hasOwn(traits, key));
  }
  const budget = context.BL.characterLoads.stats();
  assert.equal(budget.bodies, 1);
  assert.equal(budget.bytes, Buffer.byteLength(body));
  assert.ok(budget.faces > 0 && budget.verts > 0);
  const loop = [[0,0,0,0], [2,3,1,4], [0,0,0,0], [-1,0,1,0]];
  pets = JSON.stringify({ format: 1, active: "crocodile", sizes: { crocodile: 110 } });
  movements = JSON.stringify({ format: 1, idleSeconds: 6, idle: loop, walk: loop, run: loop });
  changes([{ handle: "newcomer", digest }]);
  await settle();
  assert.equal(characterLive.movements(baked).idleSeconds, 6);
  assert.equal(characterLive.pet(baked).species, "crocodile");
  pets = JSON.stringify({ format: 1, active: null, sizes: { crocodile: 110 } });
  changes([{ handle: "newcomer", digest }]);
  await settle();
  assert.equal(characterLive.pet(baked).item, "none");
  assert.equal(characters.get("newcomer").baked, baked, "motion updates leave the rig alone");
  let release;
  delay = new Promise(resolve => { release = resolve; });
  digest = hash(body = character("newcomer", "hello"));
  changes([{ handle: "newcomer", digest }]);
  await turn();
  release();
  await settle();
  assert.equal(asked.filter(url => url.endsWith("/json/" + digest)).length, 1);
  assert.equal(characterLive.movements(characters.get("newcomer").baked).idleSeconds, 6);
  // A Studio save announces a body locally without a room notice.
  digest = hash(body = character("newcomer", "saved"));
  await characterLive.want(me.handle, digest);
  await settle();
  const saved = characters.get("newcomer").baked;
  assert.equal(characters.get("newcomer").digest, digest);
  assert.equal(characterLive.movements(saved).idleSeconds, 6);
  assert.equal(characterLive.pet(saved).item, "none");
  pets = movements = null;
  const first = times();
  await tell("connecting"); await tell("live");
  assert.equal(times(), first + 1);
  assert.equal(characterLive.movements(saved), undefined);
  assert.equal(characterLive.pet(saved), undefined);
  const shown = characters.get("newcomer"), before = heard.length;
  // A valid body for the right owner still has to match the announced revision.
  body = character("newcomer", "different");
  await characterLive.want(me.handle, hash(character("newcomer", "announced")));
  assert.equal(characters.get("newcomer"), shown);
  assert.equal(heard.length, before);
  let tried = false;
  build = () => { tried = true; throw new Error("no"); };
  digest = hash(body);
  changes([{ handle: "newcomer", digest }]);
  await settle();
  assert.ok(tried);
  assert.equal(characters.get("newcomer"), shown);
  assert.equal(heard.length, before);
  // A GPU record can outlive its body. Only the failing revision retires,
  // once and outside traversal. A later publication can still replace it.
  characterLive.failMesh(priorTag);
  await turn();
  assert.equal(characters.get(me.handle), shown);
  const currentTag = characterLive.owner(me.handle, shown.baked);
  characterLive.failMesh(currentTag);
  characterLive.failMesh(currentTag);
  assert.equal(characters.get(me.handle), shown);
  await turn();
  assert.equal(characters.get(me.handle).baked, undefined);
  assert.equal(heard.length, before + 1);
  assert.equal(context.BL.characterLoads.stats().bodies, 0);
  const count = asked.length;
  await characterLive.want(me.handle, shown.digest);
  assert.equal(asked.length, count);
  build = () => ({});
  digest = hash(body = character("newcomer", "recovered"));
  await characterLive.want(me.handle, digest);
  assert.equal(characters.get(me.handle).digest, digest);
  await settle();
});

test("rule: a private hide and a missed quarantine survive deferred loads and reconnect independently", async () => {
  const handle = "newcomer", body = character(handle), digest = hash(body), ownerKey = "1".repeat(32);
  const loop = [[0,0,0,0], [2,3,1,4], [0,0,0,0], [-1,0,1,0]];
  const movements = JSON.stringify({ format: 1, idleSeconds: 6, idle: loop, walk: loop, run: loop });
  const row = { handle, digest, ownerKey, revision: "a".repeat(64), pets: null, movements };
  let now = Date.now();
  let list = { characters: [row], revoked: [] };
  const page = async (storage = new Map(), remote = false, gates = null) => {
    const queries = [];
    let notice, connect, poll, reads = 0;
    const context = createContext({ crypto, TextDecoder, TextEncoder, AbortController, AbortSignal, Date: { now: () => now },
      localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
      setTimeout: (fn, ms, ...args) => queueMicrotask(() => fn(...args)), setInterval: fn => { poll = fn; },
      fetch: async url => {
        if (url.includes("?")) {
          queries.push(url);
          const reply = Response.json(list);
          if (gates && url.includes("?handles=")) await new Promise(resolve => gates.push(resolve));
          return reply;
        }
        reads++;
        return new Response(body);
      } });
    context.window = context;
    context.BL = { models: { templateFor() {}, forgetBaked() {}, forgetCharacter() {} },
      net: { remotes: new Map(), ownCharacter: () => ({ handle: "wearer" }), subscribe: fn => { connect = fn; }, subscribeCharacters: fn => { notice = fn; } } };
    const load = name => runInContext(readFileSync(new URL(`../../src/js/${name}.js`, import.meta.url), "utf8"), context);
    for (const name of ["math", "contributor-identities", "characters", "character-baked", "character-loads", "character-movements"]) load(name);
    const { characters, characterBaked } = context.BL;
    if (!remote) characters.add(JSON.parse(body).character);
    const deferred = () => characterBaked.publishDeferred(handle, "/art/body.json", digest);
    await deferred();
    load("character-live");
    const live = context.BL.characterLive, prefs = characters.visibility;
    const settle = settleReads(context.BL);
    const room = async state => { connect({ room: state, characterRepos: true }); await settle(); };
    await room("live");
    if (remote) { live.meet(handle); await settle(); }
    return { live, prefs, settle, room, deferred, queries, lane: context.BL.characterLoads, reads: () => reads, current: () => characters.get(handle),
      poll: () => poll(), signal: () => notice([{ handle, digest }]) };
  };
  // A reconnect request and a later moderation decision can arrive in
  // either order. Only the latest lookup can authorise the appearance.
  for (const newestFirst of [false, true]) {
    const gates = [];
    list = { stamp: "initial", characters: [row], revoked: [] };
    const visitor = await page(new Map(), false, gates);
    await visitor.room("connecting");
    await visitor.room("live");
    list = { stamp: "held", characters: [], revoked: [{ handle, revision: row.revision }] };
    await visitor.poll(); await visitor.settle();
    assert.equal(gates.length, 2);
    for (const i of newestFirst ? [1, 0] : [0, 1]) { gates[i](); await visitor.settle(); }
    assert.ok(visitor.current().filtered);
    assert.equal(visitor.live.observedRevision(handle), undefined);
  }
  list = { characters: [row], revoked: [] };
  const player = await page(new Map(), true), requests = player.queries.length;
  assert.equal(player.current().digest, digest);
  // The last publication lookup can be old even when undo follows hide immediately.
  const baked = player.current().baked, readsBefore = player.reads(), seen = [];
  const stop = player.live.subscribe(name => seen.push([name, !!player.current().filtered]));
  now += 120000;
  for (const hide of [true, false]) {
    player.live.setHidden(handle, hide);
    assert.equal(player.current().baked, hide ? undefined : baked);
    assert.equal(player.live.movements(baked)?.idleSeconds, hide ? undefined : 6);
    assert.equal(player.live.observedRevision(handle), hide ? undefined : row.revision);
    assert.equal(player.lane.stats().bodies, 1, "hidden downloads still count against the budget");
    await player.settle();
    player.live.meet(handle); // remote-players renews the body in place
    await player.settle();
    assert.equal(!!player.current().filtered, hide);
    assert.equal(player.queries.length, requests);
  }
  stop();
  assert.deepEqual(seen, [[handle, true], [handle, false]]);
  assert.equal(player.reads(), readsBefore);
  player.live.setHidden(handle, true);
  list.characters = [{ ...row, revision: "d".repeat(64), movements: null }];
  player.signal();
  await player.settle();
  player.live.setHidden(handle, false);
  assert.equal(player.current().baked, baked, "a movement-only change can reuse the body");
  assert.equal(player.live.movements(baked), undefined, "restore follows the latest approved actions");
  assert.equal(player.live.observedRevision(handle), list.characters[0].revision);
  list.characters = [row];
  const hidden = await page(new Map(), true);
  hidden.live.setHidden(handle, true);
  list = { characters: [], revoked: [{ handle, revision: row.revision }] };
  hidden.signal();
  hidden.live.setHidden(handle, false);
  assert.ok(hidden.current().filtered, "restore waits for a pending moderation decision");
  await hidden.settle();
  assert.ok(hidden.current().filtered);
  assert.equal(hidden.lane.stats().bodies, 0);
  list = { characters: [row], revoked: [] };
  // The response bytes for this replacement do not pass its digest check.
  // The older body remains until the server rules out earlier fallbacks.
  const replacement = { ...row, digest: hash("other"), revision: "c".repeat(64) };
  list.characters = [replacement];
  player.poll(); await player.settle();
  assert.equal(player.current().digest, digest);
  replacement.guardFallback = true;
  player.poll(); await player.settle();
  assert.ok(player.current().filtered);
  list.characters = [row];
  player.poll(); await player.settle();
  assert.equal(player.current().digest, digest);
  // A held fallback is stock while its replacement is parked. Repeated
  // unchanged shared decisions must leave that body parked until visible.
  list = { stamp: "same", characters: [{ ...row, guardFallback: true }], revoked: [] };
  const guarded = await page(new Map(), true);
  const saved = new Map();
  list = { characters: [row], revoked: [] };
  const a = await page(saved), b = await page();
  assert.equal(a.live.observedRevision(handle), row.revision);
  a.live.setHidden(handle, true);
  assert.ok(a.current().filtered);
  assert.equal(a.current().baked, undefined);
  assert.equal(b.current().digest, digest);
  const again = await page(saved);
  assert.equal(again.reads(), 0);
  assert.deepEqual(again.queries, b.queries, "startup never requests the visitor's hide list");
  const budget = b.lane.stats().limits, filler = {};
  const limited = await page(new Map(), true);
  limited.live.setHidden(handle, true);
  limited.lane.measure(filler, { bytes: budget.bytes, faces: 1, verts: 1 });
  assert.ok(limited.lane.admit("other", filler), "a hidden download yields even to an offscreen body");
  assert.ok(!limited.lane.isParked(handle));
  limited.lane.forget("other");
  limited.live.setHidden(handle, false);
  await limited.settle();
  assert.equal(limited.current().digest, digest);
  b.lane.measure(filler, { bytes: budget.bytes, faces: 1, verts: 1 });
  guarded.lane.measure(filler, { bytes: budget.bytes, faces: 1, verts: 1 });
  assert.ok(guarded.lane.admit("wearer", filler));
  assert.ok(guarded.current().filtered && guarded.lane.isParked(handle));
  const parkedReads = guarded.reads();
  list = { stamp: "same", characters: [{ ...row, guardFallback: true }], revoked: [] };
  for (let n = 0; n < 2; n++) { await guarded.poll(); await guarded.settle(); }
  assert.equal(guarded.reads(), parkedReads);
  guarded.lane.forget("wearer");
  guarded.lane.view(handle, true, { x: 1, z: 2 }, { x: 0, z: 0 });
  await guarded.settle();
  assert.equal(guarded.current().digest, digest);
  list = { characters: [row], revoked: [] };
  assert.ok(b.lane.admit("wearer", filler));
  assert.ok(b.lane.isParked(handle));
  const reads = b.reads();
  b.poll(); again.poll();
  await b.settle(); await again.settle();
  assert.deepEqual(again.queries, b.queries, "visibility choices do not change poll targets");
  assert.equal(b.reads(), reads, "a poll leaves unchanged bodies parked");
  b.lane.forget("wearer");
  b.lane.view(handle, true, { x: 1, z: 2 }, { x: 0, z: 0 });
  await b.settle();
  assert.equal(b.current().digest, digest);
  assert.ok(again.current().filtered);
  again.prefs.identify("renamed", ownerKey);
  assert.ok(again.prefs.hidden("renamed"));
  again.prefs.identify("renamed", "2".repeat(32));
  assert.ok(!again.prefs.hidden("renamed"));
  a.live.setHidden(handle, false);
  await a.settle();
  assert.equal(a.current().digest, digest);
  await a.room("connecting");
  list = { characters: [], revoked: [{ handle, revision: row.revision }] };
  await a.room("live");
  assert.ok(a.current().filtered);
  assert.equal(a.live.observedRevision(handle), undefined);
  const count = a.reads();
  a.signal();
  await a.deferred();
  await a.live.want(handle, digest);
  await a.settle();
  assert.equal(a.reads(), count);
  assert.equal((await page(saved)).reads(), 0);
  const prior = { ...row, revision: "b".repeat(64) };
  list.characters = [prior];
  a.poll();
  await a.settle();
  assert.equal(a.live.observedRevision(handle), prior.revision);
  const decision = list;
  list = null;
  a.poll();
  await a.settle();
  assert.ok(a.current().filtered);
  list = { characters: [{ handle, digest }] };
  a.poll();
  await a.settle();
  assert.ok(a.current().filtered);
  list = decision;
  a.poll();
  await a.settle();
  assert.equal(a.live.observedRevision(handle), prior.revision);
  list.characters = [];
  a.poll();
  await a.settle();
  assert.ok(a.current().filtered);
  list = { characters: [row], revoked: [] };
  a.signal();
  await a.settle();
  assert.equal(a.live.observedRevision(handle), row.revision);
});

test("a published character whose first read fails is read again, and one withdrawn meanwhile is not", async () => {
  const file = readFileSync(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url), "utf8"), digest = hash(JSON.stringify(JSON.parse(file))), asked = [], waits = [];
  let down = true;
  const net = { characterRepos: true }, subscribers = [];
  const context = createContext({ console, crypto, AbortController, AbortSignal: { timeout: ms => AbortSignal.timeout(ms) }, TextDecoder, TextEncoder, atob, btoa, setTimeout: (fn, ms, ...args) => waits.push({ ms, go: () => fn(...args) }),
    fetch: async (url) => {
      asked.push(url);
      if (down) return { ok: false, status: 429, text: async () => "" };
      return new Response(url.includes("/json/") ? file : JSON.stringify({ characters: [{ handle: "w-s-bitcoin", digest }] }));
    } });
  context.window = context;
  context.BL = { models: { templateFor: () => ({}), forgetBaked() {}, forgetCharacter() {} }, net: { remotes: new Map(), ownCharacter: () => null,
    subscribe: (fn) => subscribers.push(fn), subscribeCharacters() {} } };
  for (const name of ["math", "contributor-identities", "characters", "character-baked", "character-loads"])
    runInContext(readFileSync(new URL(`../../src/js/${name}.js`, import.meta.url), "utf8"), context);
  const { characters } = context.BL, settle = settleReads(context.BL);
  const own = JSON.parse(file).character;
  characters.add({ ...own, dress: {} });
  runInContext(readFileSync(new URL("../../src/js/character-live.js", import.meta.url), "utf8"), context);
  for (const fn of subscribers) fn(net);
  await settle();
  assert.equal(characters.get(own.handle).digest, undefined);
  assert.deepEqual(waits.map((w) => w.ms), [3000]);
  waits.shift().go(); await settle();
  assert.deepEqual(waits.map((w) => w.ms), [15000], "longer each time");
  // The list is back, and then the file is not.
  down = false; waits.shift().go(); await settle();
  assert.equal(characters.get(own.handle).digest, digest);
  down = true;
  context.BL.characterLive.want(own.handle, "b".repeat(64)); await settle();
  assert.equal(waits.length, 1);
  const before = asked.length;
  context.BL.characterLive.want(own.handle, null);
  waits.shift().go(); await settle();
  assert.equal(asked.length, before, "withdrawn: no longer wanted");
});

test("rule: only a signed-in custom Ooga can reserve an eligible room from the island", async () => {
  const env = environment(), who = await signIn(env, "Brand-New", 501);
  env.CHARACTER_REPOS = "1";
  const path = "/api/characters/repo/room";
  const reserve = room => call(who, env, path, "POST", { room, custom: true });
  assert.equal((await call(who, env, path)).body.custom, false);
  assert.equal((await reserve("HQ-13")).status, 409);
  env.DB.raw.exec("INSERT INTO character_published (handle,player_id,digest,body,commit_sha,data,published_at) VALUES ('brand-new',501,'digest','hero-1','head',X'00',1)");
  assert.equal((await call(who, env, path)).body.custom, true);
  for (const key of ["0,-7,23.25", "10.065472,-12.5,14.922676", "-3.434562,-12.5,17.669289"])
    assert.equal((await reserve(key)).status, 409, "pending owner reservation remains protected");
  for (const key of ["-3.434562,-12.5,14.922676", "HQ-99"])
    assert.equal((await reserve(key)).status, 400);
  assert.equal((await reserve("HQ-13")).status, 200);
  assert.equal((await reserve("HQ-14")).status, 409);
  const feed = (await call(who, env, "/api/characters/published?rooms=1")).body;
  assert.equal(feed.rooms[0].owner, "Brand-New");
  assert.ok(feed.rooms[0].expiresAt > feed.now);
  assert.equal(feed.rooms[0].player_id, undefined);
  // Advance the first hold into its hour. Only the owner may end that exact hold.
  env.DB.raw.exec("UPDATE main_room_holds SET expires_at = expires_at - 600");
  const expiresAt = feed.rooms[0].expiresAt - 600;
  const release = (user, room = "HQ-13") => call(user, env, path, "DELETE", { room, expiresAt });
  const visitor = await signIn(env, "Visitor-Other", 502);
  assert.equal((await release(visitor)).status, 409);
  assert.equal((await release(who, "HQ-14")).status, 409);
  assert.equal((await call(who, env, path, "DELETE", { room: "HQ-13" })).status, 400);
  assert.equal((await release(who)).body.released, true);
  assert.equal((await reserve("HQ-13")).status, 200);
  assert.equal((await release(who)).status, 409, "a stale card cannot give up the new hour");
  const fresh = (await call(who, env, "/api/characters/published?rooms=1")).body;
  assert.ok(fresh.rooms[0].expiresAt > expiresAt && Math.abs(fresh.rooms[0].expiresAt - fresh.now - 3600) < 3);
});

test("contract: bedroom owners exchange only a live private offer and share the move cooldown", async () => {
  const env = environment({ CHARACTER_REPOS: "1" }), db = env.DB.raw, path = "/api/characters/repo/room";
  const alice = await signIn(env, "Alice", 501), bob = await signIn(env, "Bob", 502), visitor = await signIn(env, "Visitor", 503);
  const state = async who => (await call(who, env, path)).body;
  const source = "HQ-13", room = "B1-10", vacant = "HQ-14";
  const act = async (who, action, extra = {}) => (await call(who, env, path, "PUT", { source, room, action, ...extra })).status;
  const send = () => act(alice, "offer", { other: "Bob" });
  const retry = () => db.exec("UPDATE main_room_limits SET offer_after = 0");
  const claim = id => db.prepare("SELECT * FROM main_room_claims WHERE player_id = ?").get(id);
  const { publishRoom } = await import("../src/main-room.js");
  const original = { format: 1, room: source, palette: "lagoon", lighting: "amber", furniture: "writing-desk",
    art: "orchard", rug: "diamond", shelf: ["books", "apple", "plant"], welcome: "Hello" };
  db.exec("INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES(501,77,unixepoch()),(502,88,unixepoch())");
  await env.DB.batch(publishRoom(env.DB, 501, 77, original));
  await env.DB.batch(publishRoom(env.DB, 502, 88, { format: 1, room }));
  assert.equal(await act(alice, "move"), 409, "an occupied room requires consent");
  assert.equal(await act(visitor, "offer", { other: "Bob" }), 409);
  assert.equal(await send(), 200);
  assert.deepEqual((await state(visitor)).offers, []);
  const [first] = (await state(bob)).offers;
  assert.equal(first.other, "Alice");
  assert.equal(first.token, (await state(alice)).offers[0].token);
  assert.equal(JSON.stringify((await call(visitor, env, "/api/characters/published?rooms=1")).body).includes(first.token), false);
  const respond = (who, action, token = first.token) => act(who, action, { token, other: "Alice" });
  assert.equal(await respond(alice, "accept"), 409);
  assert.equal(await respond(visitor, "decline"), 409);
  assert.equal(await respond(alice, "withdraw"), 200);
  assert.equal(await send(), 409, "cannot immediately repeat a request");
  retry();
  assert.equal(await send(), 200);
  assert.equal(await respond(bob, "accept"), 409, "a replacement offer needs fresh consent");
  const [second] = (await state(bob)).offers;
  assert.equal(await respond(bob, "decline", second.token), 200);
  retry();
  assert.equal(await send(), 200);
  const [expired] = (await state(bob)).offers;
  db.exec("UPDATE main_room_offers SET expires_at = unixepoch()");
  assert.equal(await respond(bob, "accept", expired.token), 409);
  assert.equal(claim(501).room_key, source);
  retry();
  assert.equal(await send(), 200);
  const [pending] = (await state(bob)).offers;
  // A moderation decision between the ownership read and the final write
  // must not let a held layout reappear under a new door's revision.
  const feed = await call(alice, env, "/api/characters/published?rooms=1&revisions=1");
  const revision = feed.body.rooms.find(row => row.key === source).revision, batch = env.DB.batch;
  env.DB.batch = statements => {
    if (statements.some(s => s.sql.includes("INSERT INTO main_room_transfers"))) {
      env.DB.batch = batch;
      db.prepare("INSERT INTO appearance_quarantine(revision,player_id,kind,subject,created_at) VALUES (?,501,'room',?,unixepoch())").run(revision, source);
    }
    return batch(statements);
  };
  assert.equal(await respond(bob, "accept", pending.token), 409);
  assert.equal(claim(501).room_key, source);
  db.prepare("DELETE FROM appearance_quarantine WHERE revision = ?").run(revision);
  assert.equal(await respond(bob, "accept", pending.token), 200);
  assert.equal(await respond(bob, "accept", pending.token), 409);
  assert.equal(claim(502).room_key, source);
  assert.equal(claim(501).repo_id, 77);
  assert.deepEqual(JSON.parse(claim(501).layout), { ...original, room });
  assert.deepEqual((await state(alice)).offers, []);
  assert.ok((await state(alice)).moveAfter > Date.now() / 1000 + 86390);
  assert.equal(await act(bob, "move", { room: vacant }), 409);
  assert.equal(await act(alice, "move", { source: room, room: vacant }), 409);
  await env.DB.batch(publishRoom(env.DB, 501, 77, original));
  assert.equal(claim(502).room_key, source, "syncing the old key cannot take back a room");
  db.exec("UPDATE main_room_limits SET move_after = 0");
  assert.equal(await act(bob, "offer", { other: "Alice" }), 200);
  db.prepare("INSERT INTO main_room_holds(room_key, player_id, expires_at) VALUES (?,503,unixepoch()+60)").run(vacant);
  assert.equal(await act(bob, "move", { room: vacant }), 409);
  assert.equal((await state(alice)).offers.length, 1);
  db.exec("DELETE FROM main_room_holds");
  assert.equal(await act(bob, "move", { room: vacant }), 200);
  assert.equal((await state(bob)).home, vacant);
  assert.deepEqual((await state(alice)).offers, []);
  assert.equal(await act(bob, "offer", { source: vacant, other: "Alice" }), 409);
  assert.equal(await act(alice, "move", { source: room, room: vacant }), 409);
  assert.equal(await act(alice, "move", { source: room, room: source }), 200, "the old door is immediately open");
});

test("rule: a delayed sweep cannot replace a newer Studio read or spend a receipt or quota", async t => {
  const { DB, env, state, files, told, me } = repository(t, { bucket: true });
  const store = env.CHARACTERS.put;
  let current;
  env.CHARACTERS.put = async (key, data) => {
    await store(key, data);
    env.CHARACTERS.put = store;
    state.head = 2;
    state.text = character("newcomer", "newer");
    current = await syncRepository(env, me, { force: true });
  };
  const older = await syncRepository(env, me);
  assert.deepEqual(older.changes, []);
  assert.equal(current.changes.length, 1);
  assert.deepEqual(told.map(row => row.digest), [current.changes[0].digest, current.changes[0].digest]);
  assert.equal(files.size, 1);
  const result = DB.raw.prepare(`SELECT r.head, r.publish_count, r.check_count, p.digest, n.commit_sha,
    (SELECT count(*) FROM character_update_notices) AS receipts FROM character_repos r
    JOIN character_published p USING(player_id) JOIN character_update_notices n USING(player_id)`).get();
  assert.deepEqual({ ...result }, { head: current.head, publish_count: 1, check_count: 2, digest: current.changes[0].digest,
    commit_sha: current.head, receipts: 1 });
});

test("rule: a pause during upload leaves no object or receipt and the same commit can retry", async t => {
  const { DB, env, files, me } = repository(t, { bucket: true });
  const store = env.CHARACTERS.put;
  env.CHARACTERS.put = async (key, data) => {
    await store(key, data);
    env.CHARACTERS.put = store;
    DB.raw.exec("INSERT INTO island_pauses VALUES ('publishing', 900, unixepoch())");
  };
  assert.match((await syncRepository(env, me)).error, /paused/);
  assert.equal(files.size, 0);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_update_notices").get().n, 0);
  DB.raw.exec("DELETE FROM island_pauses");
  assert.equal((await syncRepository(env, me)).changes.length, 1);
});

test("rule: rejected files spend validation allowance and exhaustion still permits withdrawal", async t => {
  const { DB, env, me, state } = repository(t);
  await syncRepository(env, me);
  DB.raw.prepare("UPDATE character_repos SET check_count = ?").run(CHECKS_PER_DAY - 1);
  state.head++;
  state.text = "broken";
  assert.match((await syncRepository(env, me)).error, /JSON/);
  state.head++;
  state.text = character("newcomer", "later");
  assert.match((await syncRepository(env, me)).error, /file check limit/);
  const quota = DB.raw.prepare("SELECT publish_count, check_count FROM character_repos").get();
  assert.deepEqual([quota.publish_count, quota.check_count], [1, CHECKS_PER_DAY]);
  state.names = [];
  state.head++;
  assert.equal((await syncRepository(env, me)).changes[0].digest, null);
});

test("regression: a superseded sweep still announces its committed body and receipt", async t => {
  const { DB, env, me, told, state, get } = repository(t);
  state.book = { format: 1, active: "original", sizes: { original: 100 } };
  const batch = DB.batch, notices = [];
  const supersede = async statements => {
    if (statements[0].sql.includes("UPDATE character_repos SET repo_id")) {
      DB.batch = batch;
      await syncRepository(env, me, { force: true });
    }
    return batch(statements);
  };
  DB.batch = supersede;
  const result = await syncRepository(env, me, { notify: (_env, _id, notice) => notices.push(notice) });
  assert.equal(result.changes.length, 1);
  assert.deepEqual(told.map(row => row.digest), [result.changes[0].digest, result.changes[0].digest]);
  assert.equal(notices.length, 1);

  // The newer read sees the same book and sends no second notice.
  Object.assign(env, { OOGA_PLUS_BODIES: "1", OOGA_PLUS_PETS: "1", OOGA_PLUS_LIBRARY: "1",
    DESIGN_LIBRARY: { version: 1, bytes: 2097152 } });
  const paired = JSON.parse(state.text);
  paired.nodes[paired.parts.dog].position[0] += 0.01;
  const text = JSON.stringify(paired), digest = createHash("sha256").update(text).digest("hex");
  DB.raw.prepare(`INSERT INTO ooga_body_worn(player_id,handle,digest,body,data,model_digest,pet_digest)
    VALUES(?, 'newcomer', ?, ?, ?, ?, ?)`).run(me.id, digest, paired.body, gzipSync(text), result.changes[0].digest, digest);
  state.head++;
  state.book.sizes.original = 95;
  told.length = 0;
  DB.batch = supersede;
  const update = await syncRepository(env, me);
  assert.match(update.error, /changed during publication/);
  assert.deepEqual(told.map(row => row.digest), [digest, digest]);
  assert.equal((await get("/api/characters/published/json/" + digest)).status, 200);
  const list = await (await get("/api/characters/published?handles=newcomer&movements=1")).json();
  assert.equal(JSON.parse(list.characters[0].pets).sizes.original, 95);
});

test("regression: shared uploads survive a losing sweep and a push cannot supersede the forced read", async t => {
  const { DB, env, me, files } = repository(t, { bucket: true });
  const stored = [Promise.withResolvers(), Promise.withResolvers()];
  const resume = [Promise.withResolvers(), Promise.withResolvers()];
  let count = 0;
  env.CHARACTERS.put = async (key, value) => {
    const i = count++;
    files.set(key, value);
    stored[i].resolve();
    await resume[i].promise;
  };
  const sweep = syncRepository(env, me);
  await stored[0].promise;
  const studio = syncRepository(env, me, { force: true });
  await stored[1].promise;
  await syncRepository(env, me);
  resume[0].resolve();
  await sweep;
  assert.equal(files.size, 1);
  resume[1].resolve();
  const saved = await studio;
  assert.equal(saved.error, null);
  assert.equal(saved.changes.length, 1);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_file_work").get().n, 0);
});
