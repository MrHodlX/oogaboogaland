// Characters read from a contributor's own repository (character-repos.js), against the migrations' own SQL in memory
// and a GitHub stood in for: finding <login>/ooga-characters by itself, publishing, the conditional read, keeping the
// last good revision, ownership, withdrawal.
import { appearances } from "../src/appearance-revisions.js";
import { createSession } from "../src/db.js";
import { memoryD1 } from "./cloudflare-host.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { verifyFallbacks } from "../../scripts/character-fallbacks.mjs";
import { gunzipSync, gzipSync } from "node:zlib";
import { runInNewContext } from "node:vm";
import "../../src/js/contributor-identities.js";

const { syncRepository, syncOnVisit, sweepRepositories, handleCharacterRepos } = await import("../src/character-repos.js");
const { CAP, createReviewsHandler, storeNotice } = await import("../src/review-notices.js");
const BAKED = readFileSync(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url), "utf8");
const CANONICAL = JSON.stringify(JSON.parse(BAKED)), DIGEST = createHash("sha256").update(CANONICAL).digest("hex");
const SHA = (n) => String(n).repeat(40).slice(0, 40);

globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };

const bothRooms = digest => ["island", "emberden-aquarium"].map(name => ({ name, changes: [{ handle: "w-s-bitcoin", digest }] }));
const setup = (t) => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url)), told = [];
  DB.raw.prepare("INSERT INTO players (id, login, created_at, last_login_at) VALUES (100, 'w-s-bitcoin', 0, 1), (200, 'someone', 0, 1)").run();
  const gh = { name: "ooga-characters", folder: "characters", exists: true, owner: 100, login: "w-s-bitcoin", head: SHA(1), manifest: '{"standard":1,"characters":["w-s-bitcoin"]}', files: { [SHA(1)]: CANONICAL }, calls: [] };
  const saved = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    gh.calls.push(String(url));
    const u = new URL(url), headers = init.headers || {};
    if (u.host === "api.github.com") {
      if ((u.pathname === "/repositories/555" || u.pathname === `/repos/w-s-bitcoin/${gh.name}`) && !gh.exists) return new Response("{}", { status: 404 });
      if (u.pathname === "/repositories/555" || u.pathname === `/repos/w-s-bitcoin/${gh.name}`)
        return Response.json({ id: 555, full_name: `w-s-bitcoin/${gh.name}`, private: !!gh.private, visibility: gh.private ? "private" : "public", default_branch: "main",
          owner: { type: "User", id: gh.owner, login: gh.login } });
      if (u.pathname === "/repositories/555/commits/HEAD") {
        if (!gh.exists) return new Response("{}", { status: 404 });
        if (!gh.head) return new Response("{}", { status: 409 });
        if (headers["if-none-match"] === `"${gh.head}"`) return new Response(null, { status: 304 });
        return new Response(gh.head);
      }
    }
    if (u.host === "raw.githubusercontent.com") {
      const [, , , sha, ...rest] = u.pathname.split("/"), path = rest.join("/");
      if (path === `${gh.folder}/w-s-bitcoin/src/w-s-bitcoin.js` && init.method === "HEAD" && init.redirect === "manual" && !init.headers)
        return new Response(null, { status: gh.source || 404 });
      if (gh.assets && path.startsWith(gh.folder + "/w-s-bitcoin/") && init.method === "HEAD" && init.redirect === "manual" && !init.headers)
        return new Response(null, { status: gh.assets[path.slice((gh.folder + "/w-s-bitcoin/").length)] || 404 });
      if (path === "pets/pets.json" && gh.pets) return new Response(gh.pets);
      if (path === "movements/w-s-bitcoin.json" && gh.moves) return new Response(gh.moves);
      if (path === "main-room/room-data.json" && gh.art) return new Response(gh.art);
      if (path === "main-room/room-data-2.json" && gh.second) return new Response(gh.second);
      if (path === "main-room/room.json" && gh.room) return new Response(gh.room);
      if (path === "wardrobe/outfits.json" && gh.outfits) return new Response(gh.outfits);
      if (path === "ooga.json" && gh.manifest) return new Response(gh.manifest);
      if (path === `${gh.folder}/w-s-bitcoin/character.json` && gh.files[sha]) return new Response(gh.files[sha]);
    }
    return new Response("missing", { status: 404 });
  };
  t.after(() => { globalThis.fetch = saved; });
  const env = { DB, CHARACTER_REPOS: "1", ROOM: { getByName: name => ({ charactersPublished: async changes => told.push({ name, changes }) }) } };
  return { DB, env, gh, told, me: { id: 100, login: "w-s-bitcoin" } };
};

test("rule: builds accept only the approved offline cast, without a personal checkout", t => {
  const root = mkdtempSync(join(tmpdir(), "ooga-fallback-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const paths = ["character-fallbacks.json", "characters-baked/sources.json", "js/character-fits.js"];
  const { characters, archives = {} } = JSON.parse(readFileSync(new URL("../../src/character-fallbacks.json", import.meta.url)));
  for (const handle of Object.keys(characters)) paths.push("characters/" + handle + ".js", "ooga-chat/art/" + handle.toLowerCase() + ".png");
  for (const handle of Object.keys(archives)) paths.push("characters/" + handle + ".js");
  // Only the named atlas pixels are pinned. Appending whitespace to the
  // sheet or index is not a change to a reviewed character's tile.
  for (const path of [...paths, "ooga-chat/ooga-chat-faces.js", "ooga-chat/art/ooga-faces.png"]) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    copyFileSync(new URL("../../src/" + path, import.meta.url), join(root, path));
  }
  assert.deepEqual(verifyFallbacks(root), verifyFallbacks());
  for (const path of paths.slice(2)) {
    const file = join(root, path), original = readFileSync(file);
    writeFileSync(file, Buffer.concat([original, Buffer.from(" ")]));
    assert.throws(() => verifyFallbacks(root), /needs review/, path);
    writeFileSync(file, original);
  }
  const policy = join(root, paths[0]), original = readFileSync(policy);
  const changed = JSON.parse(original);
  changed.legacy["2140data"].reviewedBody = true;
  writeFileSync(policy, JSON.stringify(changed));
  assert.throws(() => verifyFallbacks(root), /Stale legacy fittings/);
  changed.legacy["W-S-BITCOIN"] = {};
  writeFileSync(policy, JSON.stringify(changed));
  assert.throws(() => verifyFallbacks(root), /Duplicate offline fitting/);
  writeFileSync(policy, original);
  writeFileSync(join(root, paths[1]), "{}");
  assert.throws(() => verifyFallbacks(root), /Unreviewed owner/);
});

test("character repos: <login>/ooga-characters is found by itself and publishes its baked character by digest and tells the room", async (t) => {
  const { DB, env, gh, told, me } = setup(t);
  const result = await syncRepository(env, me, { force: true });
  assert.equal(result.error, null);
  assert.deepEqual(told, bothRooms(DIGEST));
  const row = DB.raw.prepare("SELECT digest, commit_sha, body, data FROM character_published WHERE handle = 'W-S-BITCOIN'").get();
  assert.equal(row.digest, DIGEST); assert.equal(row.commit_sha, SHA(1)); assert.equal(row.body, "hero-1");
  assert.equal(gunzipSync(row.data).toString(), CANONICAL);
  // The page's built copy carries the same digest (scripts/characters.mjs), so a page built from this file fetches nothing.
  const gen = readFileSync(new URL("../../src/js/characters.gen.js", import.meta.url), "utf8");
  assert.ok(gen.includes(`"${DIGEST}"`), "the build names the digest the Worker publishes");

  assert.equal(DB.raw.prepare("SELECT repo_id FROM character_repos").get().repo_id, 555);
  // Unchanged: one conditional request for its head commit by id, a 304, nothing else read or told.
  gh.calls.length = 0; told.length = 0;
  await syncRepository(env, me);
  assert.deepEqual(gh.calls, ["https://api.github.com/repositories/555/commits/HEAD"]);
  assert.deepEqual(told, []);
  // A page's look at /api/me just after asks GitHub nothing.
  await syncOnVisit(env, me);
  assert.equal(gh.calls.length, 1);

  const list = await (await handleCharacterRepos(new Request("https://site.test/api/characters/published"), env, new URL("https://site.test/api/characters/published"))).json();
  assert.deepEqual(list.characters, [{ handle: "w-s-bitcoin", digest: DIGEST, body: "hero-1" }]);
  const url = new URL(`https://site.test/api/characters/published/${DIGEST}`), file = await handleCharacterRepos(new Request(url), env, url);
  assert.equal(file.headers.get("content-encoding"), null);
  assert.match(file.headers.get("cache-control"), /immutable/);
  assert.equal(await file.text(), CANONICAL);
  const freshPath = new URL(`https://site.test/api/characters/published/json/${DIGEST}`);
  const fresh = await handleCharacterRepos(new Request(freshPath), env, freshPath);
  assert.equal(fresh.headers.get("content-encoding"), null);
  assert.equal(await fresh.text(), CANONICAL);
  const packPath = new URL(`https://site.test/api/characters/published/pack/${DIGEST}`);
  const packed = await handleCharacterRepos(new Request(packPath), env, packPath), bytes = new Uint8Array(await packed.arrayBuffer());
  assert.equal(packed.headers.get("content-encoding"), null);
  assert.match(packed.headers.get("cache-control"), /immutable/);
  assert.equal(JSON.stringify(globalThis.BL.characterBaked.unpack(gunzipSync(bytes))), CANONICAL, "the packed copy is the published file to the byte");
  // The browser checks the exact same revision through either wire representation.
  const { read } = globalThis.BL.characterBaked, expected = JSON.parse(CANONICAL).character;
  const fetcher = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(bytes, { headers: packed.headers });
    assert.equal(JSON.stringify(await read("pack", "json", expected, DIGEST)), CANONICAL);
    assert.equal(await read("pack", "json", expected, "0".repeat(64)), null);
    globalThis.fetch = async path => path === "pack" ? new Response(bytes.subarray(0, 8)) : Response.json(JSON.parse(CANONICAL));
    assert.equal(JSON.stringify(await read("pack", "json", expected, DIGEST)), CANONICAL);
    globalThis.fetch = async () => Response.json(JSON.parse(CANONICAL));
    assert.equal(await read("pack", "json", expected, "0".repeat(64)), null);
    assert.equal(await read("pack", "json", { ...expected, github: "someone" }, DIGEST), null);
    assert.equal(await read("pack", "json", { handle: "someone", github: expected.handle }, DIGEST), null);
  } finally { globalThis.fetch = fetcher; }
  const off = await handleCharacterRepos(new Request(url), { ...env, CHARACTER_REPOS: "0" }, url);
  assert.equal(off.status, 404);
});

test("character repos: only accepted changed revisions add a private bell receipt", async (t) => {
  const { DB, env, gh, me } = setup(t), notices = [];
  DB.raw.prepare("UPDATE players SET last_login_at = 1").run();
  const notify = (_env, player, notice) => notices.push([player, notice]);
  const sync = () => syncRepository(env, me, { force: true, notify });
  const site = "https://site.test";
  env.SITE_ORIGIN = site;
  let viewer = me.id;
  const handler = createReviewsHandler(async () => ({ player: { id: viewer } }));
  const call = (path = "/api/reviews", method = "GET", body) => {
    const url = new URL(path, site);
    return handler(new Request(url, { method, headers: { origin: site, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, url);
  };
  const list = async () => (await (await call()).json()).reviews;

  await sync();
  const first = notices[0][1];
  assert.equal(notices[0][0], me.id);
  assert.equal(first.state, "character");
  assert.ok(first.id < 0);
  assert.equal(first.title, "w-s-bitcoin");
  assert.equal(first.url, `https://github.com/w-s-bitcoin/ooga-characters/commit/${SHA(1)}`);
  assert.deepEqual(await list(), [first]);

  // A different commit can carry unchanged content; a broken file keeps the last good version.
  Object.assign(gh, { head: SHA(2) }); gh.files[SHA(2)] = CANONICAL;
  await sync();
  const bad = JSON.parse(CANONICAL); bad.geometries[0].verts = "!!!";
  Object.assign(gh, { head: SHA(3) }); gh.files[SHA(3)] = JSON.stringify(bad);
  assert.match((await sync()).error, /^w-s-bitcoin: character:/);
  assert.equal(notices.length, 1);
  assert.deepEqual(await list(), [first]);

  // A valid change relays a second receipt, not a replacement for the first.
  const changed = JSON.parse(CANONICAL); changed.character.lastCommit += 1;
  Object.assign(gh, { head: SHA(4) }); gh.files[SHA(4)] = JSON.stringify(changed);
  assert.equal((await sync()).error, null);
  await sync();
  assert.equal(notices.length, 2);
  const second = notices[1][1];
  assert.ok(second.id < first.id);
  assert.deepEqual((await list()).map((n) => n.id), [second.id, first.id]);

  viewer = 200;
  assert.deepEqual(await list(), []);
  assert.equal((await call("/api/reviews/seen", "POST", { ids: [first.id] })).status, 200);
  assert.equal((await call(`/api/reviews/${second.id}`, "DELETE")).status, 204);
  viewer = me.id;
  assert.ok((await list()).every((n) => !n.seen), "another account cannot read, mark or dismiss either update");
  assert.equal((await call("/api/reviews/seen", "POST", { ids: [first.id] })).status, 200);
  assert.equal((await list()).find((n) => n.id === first.id).seen, true);
  assert.equal((await call(`/api/reviews/${second.id}`, "DELETE")).status, 204);
  assert.deepEqual((await list()).map((n) => n.id), [first.id]);

  gh.manifest = '{"standard":1,"characters":[]}';
  await sync();
  assert.equal(notices.length, 2, "withdrawal does not ring");
  assert.equal((await call("/api/reviews", "DELETE")).status, 204);
  assert.deepEqual(await list(), []);
});

test("character repos: publications and reviews keep a shared 30, in the bell's exact order", async (t) => {
  const now = 1796820000;
  t.mock.method(Date, "now", () => now * 1000);
  const { DB, env, me } = setup(t), pushed = [];
  DB.raw.prepare("UPDATE players SET last_login_at = 1 WHERE id = ?").run(me.id);
  const review = (id) => ({
    id, player: me.id, repo: "oogaboogaland", number: id, title: "Review fixture",
    reviewer: "reviewer", reviewerId: 200, state: "approved", verdict: "", url: "https://github.com/o/repo"
  });
  const character = DB.raw.prepare(`INSERT INTO character_update_notices (id, player_id, created_at, handle, commit_sha, digest, url)
    VALUES (?, ?, ?, 'w-s-bitcoin', ?, ?, 'https://github.com/player/repo/commit/1')`);
  for (let id = 100; id < 100 + CAP; id++) await storeNotice(DB, review(id));
  // An actual publication inherits sequence ID 110, matching a review ID in the same second.
  character.run(109, me.id, now, SHA(6), "temporary");
  DB.raw.prepare("DELETE FROM character_update_notices WHERE id = 109").run();
  await syncRepository(env, me, { force: true, notify: (_env, _id, n) => pushed.push(n.id) });
  const stored = () => DB.raw.prepare(`SELECT id, seen FROM review_notices WHERE player_id = ?1
    UNION ALL SELECT -id, seen FROM character_update_notices WHERE player_id = ?1`).all({ 1: me.id });
  assert.deepEqual(pushed, [-110]);
  assert.equal(stored().length, CAP);
  assert.ok(!stored().some((n) => n.id === 100), "publication writer prunes the oldest review, not just a character row");

  const site = env.SITE_ORIGIN = "https://site.test";
  const handler = createReviewsHandler(async () => ({ player: me }));
  const call = async (path, method = "GET", body) => {
    const url = new URL(path, site);
    return handler(new Request(url, { method, headers: { origin: site, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, url);
  };
  const list = async () => (await (await call("/api/reviews")).json()).reviews;
  const all = await list(), ordered = all.map((n) => n.id);
  assert.equal(all.length, CAP);
  assert.equal(ordered[ordered.indexOf(110) + 1], -110, "equal timestamp and absolute ID have a deterministic tie-break");
  assert.deepEqual([...ordered].sort((a, b) => a - b), stored().map((n) => n.id).sort((a, b) => a - b));

  await call("/api/reviews/seen", "POST", { ids: ordered });
  await call("/api/reviews/129", "DELETE");
  const afterDismiss = await list();
  assert.equal(afterDismiss.length, CAP - 1);
  assert.ok(afterDismiss.every((n) => n.seen), "a dismissal must not reveal previously hidden, unseen rows");

  character.run(111, me.id, now - 1, SHA(7), "older");
  await storeNotice(DB, review(500));
  assert.equal(stored().length, CAP);
  assert.ok(stored().some((n) => n.id === -110));
  assert.ok(!stored().some((n) => n.id === -111), "review writer prunes the oldest character receipt");
});

test("character repos: a broken revision keeps the last good one and says why", async (t) => {
  const { DB, env, gh, told, me } = setup(t);
  await syncRepository(env, me, { force: true });
  told.length = 0;
  const broken = JSON.parse(CANONICAL); broken.geometries[0].verts = "!!!";
  Object.assign(gh, { head: SHA(2), etag: '"e2"' }); gh.files[SHA(2)] = JSON.stringify(broken);
  const result = await syncRepository(env, me);
  assert.match(result.error, /^w-s-bitcoin: character: /);
  assert.deepEqual(told, []);
  assert.equal(DB.raw.prepare("SELECT digest FROM character_published").get().digest, DIGEST);
  assert.equal(DB.raw.prepare("SELECT head FROM character_repos").get().head, SHA(2));
});

test("character repos: only the owner's own characters, from a repository that is still theirs", async (t) => {
  const { DB, env, gh, me } = setup(t);
  gh.owner = 999;
  assert.match((await syncRepository(env, me, { force: true })).error, /must be public and belong to your own account/);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM character_published").get().n, 0);
  // A repository whose owner is not the character's login.
  Object.assign(gh, { owner: 100, login: "someone-else" });
  assert.match((await syncRepository(env, me, { force: true })).error, /belongs to w-s-bitcoin, not someone-else/);
  // A handle another account has already published.
  gh.login = "w-s-bitcoin";
  DB.raw.prepare("INSERT INTO character_published (handle, player_id, digest, body, commit_sha, data, published_at) VALUES ('w-s-bitcoin', 200, ?, 'hero-1', ?, x'00', 0)").run("0".repeat(64), SHA(9));
  assert.match((await syncRepository(env, me, { force: true })).error, /published by another account/);
  // A manifest past the standard.
  DB.raw.prepare("DELETE FROM character_published").run();
  gh.manifest = '{"standard":1,"characters":["a","b","c","d","e"]}';
  assert.match((await syncRepository(env, me, { force: true })).error, /ooga\.json must be/);
});

test("character repos: an owner's repository that still names their Ooga's former handle publishes it under the new one", async (t) => {
  const s = setup(t), { DB, env, gh, told, me } = s, data = JSON.parse(BAKED);
  const text = JSON.stringify({ ...data, character: { ...data.character, handle: "Bitcoin-Bill", github: "Bitclank-Bill" } });
  let served = text;
  DB.raw.prepare("UPDATE players SET login = 'Bitclank-Bill' WHERE id = 100").run();
  me.login = gh.login = "Bitclank-Bill";
  gh.manifest = '{"standard":1,"characters":["Bitcoin-Bill"]}';
  const through = globalThis.fetch;
  globalThis.fetch = async (url, init) => String(url).endsWith("/characters/Bitcoin-Bill/character.json") ? new Response(served)
    : through(String(url).replace("/repos/Bitclank-Bill/", "/repos/w-s-bitcoin/"), init);
  assert.equal((await syncRepository(env, me, { force: true })).error, null);
  const cast = JSON.parse(readFileSync(new URL("../src/characters.gen.json", import.meta.url), "utf8")), bill = cast.find((c) => c.github_login === "Bitclank-Bill").handle;
  assert.equal(DB.raw.prepare("SELECT handle FROM character_published").get().handle, bill);
  assert.equal(told[0].changes[0].handle, bill);
  // A save would rename the manifest, so the new movement path must exist first.
  withApp(t, s);
  const prior = gh.manifest;
  gh.manifest = '{"standard":2,"characters":["Bitcoin-Bill"],"movements":true}';
  const next = JSON.parse(text);
  next.character.handle = bill;
  const base = DB.raw.prepare("SELECT digest FROM character_published").get().digest;
  const response = await saving(env, me, { handle: bill, base, character: next });
  assert.equal(response.status, 409);
  assert.ok((await response.json()).error.includes("movements/" + bill + ".json"));
  assert.equal(gh.writes.length, 0);
  gh.manifest = prior;
  // A file from before the owner's account was renamed, with no `github` line or the login they had then.
  for (const github of [undefined, "Bitcoin-Bill"]) {
    const { github: _, ...character } = JSON.parse(text).character;
    served = JSON.stringify({ ...data, character: { ...character, ...(github ? { github } : {}) } });
    assert.equal((await syncRepository(env, me, { force: true })).error, null);
    assert.equal(DB.raw.prepare("SELECT digest FROM character_published").get().digest, createHash("sha256").update(served).digest("hex"));
  }
  // Published under the name the cast does not have, either side of the file's own rename: moved with nothing pushed.
  const digest = DB.raw.prepare("SELECT digest FROM character_published").get().digest;
  for (const name of ["Bitcoin-Bill", "Bitclank-Bill"]) {
    DB.raw.prepare("UPDATE character_published SET handle = ?").run(name);
    told.length = 0;
    await syncRepository(env, me);
    assert.deepEqual(DB.raw.prepare("SELECT handle, digest FROM character_published").all().map((r) => [r.handle, r.digest]), [[bill, digest]]);
    assert.deepEqual(told, name === bill ? [] : ["island", "emberden-aquarium"].map((room) => ({ name: room, changes: [{ handle: bill, digest }] })));
  }
  served = text;
  // The former handle is that owner's alone: somebody else whose login it is has no claim on the Ooga.
  DB.raw.prepare("DELETE FROM character_published").run();
  gh.login = me.login = "bc1gui"; gh.manifest = '{"standard":1,"characters":["Bitcoin-Bill"]}';
  assert.match((await syncRepository(env, me, { force: true })).error, /belongs to Bitclank-Bill, not bc1gui/);
});

test("character repos: a character the manifest stops naming is withdrawn", async (t) => {
  const { DB, env, gh, told, me } = setup(t);
  await syncRepository(env, me, { force: true });
  told.length = 0;
  Object.assign(gh, { head: SHA(3), etag: '"e3"', manifest: '{"standard":1,"characters":["kortik-ii"]}' });
  const result = await syncRepository(env, me);
  assert.match(result.error, /kortik-ii/);
  assert.deepEqual(told, bothRooms(null));
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM character_published").get().n, 0);
  // Deleting the account deletes its link and anything it published.
  DB.raw.prepare("DELETE FROM players WHERE id = 100").run();
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM character_repos").get().n, 0);
});

test("character repos: an account without a repository checks both names once a day, and one that goes away withdraws what it published", async (t) => {
  const { DB, env, gh, told, me } = setup(t);
  gh.exists = false;
  await syncOnVisit(env, me);
  assert.deepEqual(gh.calls, ["https://api.github.com/repos/w-s-bitcoin/ooga", "https://api.github.com/repos/w-s-bitcoin/ooga-characters"]);
  assert.deepEqual({ ...DB.raw.prepare("SELECT repo_id, error FROM character_repos").get() }, { repo_id: null, error: null });
  await syncOnVisit(env, me);
  assert.equal(gh.calls.length, 2, "neither name looked for again until the next day");
  // Made since: found the next day.
  gh.exists = true;
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 86400").run();
  await syncOnVisit(env, me);
  assert.deepEqual(told, bothRooms(DIGEST));
  // Deleted (or turned private): everything it published is withdrawn and it is looked for again by name.
  told.length = 0; gh.exists = false;
  await syncRepository(env, me, { force: true });
  assert.deepEqual(told, bothRooms(null));
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM character_published").get().n, 0);
  assert.equal(DB.raw.prepare("SELECT repo_id FROM character_repos").get().repo_id, null);
});

// A new revision at a new commit: the same Ooga with another display name.
const revise = (gh, n) => {
  const data = JSON.parse(CANONICAL); data.character.display = `Wicked ${n}`;
  const text = JSON.stringify(data);
  gh.head = SHA(n); gh.files[SHA(n)] = text;
  return createHash("sha256").update(text).digest("hex");
};
const push = (env, headers, body = "{}") => {
  const waits = [], url = new URL("https://site.test/api/characters/push");
  const reply = handleCharacterRepos(new Request(url, { method: "POST", headers: { "x-github-event": "push", ...headers }, body }), env, url, { waitUntil: (p) => waits.push(p) });
  return Promise.resolve(reply).then(async (r) => { await Promise.all(waits); return r; });
};

test("character repos: a push's webhook nudge reads the repository at once, believing nothing it says", async (t) => {
  const { DB, env, gh, told, me } = setup(t);
  // Pushed before the Worker had found it: a nudge naming any player's ooga-characters asks GitHub nothing (finding a
  // repository costs the island's token; sign-in does it), so nobody can spend the token by naming accounts.
  const unknown = await push(env, {}, JSON.stringify({ repository: { id: 555, name: "ooga-characters", owner: { id: 100 } } }));
  assert.equal(unknown.status, 202);
  assert.deepEqual(gh.calls, []);
  assert.deepEqual(told, []);
  await syncRepository(env, me);
  assert.deepEqual(told, bothRooms(DIGEST));
  // A later push, named by GitHub's header: read again from GitHub, by its head commit.
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 11").run();
  told.length = 0;
  const digest = revise(gh, 4);
  await push(env, { "x-github-hook-installation-target-id": "555" });
  assert.deepEqual(told, bothRooms(digest));
  // Nudges closer together than NUDGE_GAP_S ask GitHub nothing; one for a repository nobody has asks nothing either.
  gh.calls.length = 0;
  await push(env, { "x-github-hook-installation-target-id": "555" });
  await push(env, { "x-github-hook-installation-target-id": "777" }, JSON.stringify({ repository: { name: "other", owner: { id: 100 } } }));
  assert.deepEqual(gh.calls, []);
  assert.equal((await push(env, { "x-github-event": "ping" })).status, 200);
  // The App's own delivery names the App in its header and the repository in its body, by id.
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 11").run();
  told.length = 0;
  const later = revise(gh, 6);
  await push(env, { "x-github-hook-installation-target-id": "6122782" }, JSON.stringify({ repository: { id: 555 } }));
  assert.deepEqual(told, bothRooms(later));
  const signed = { ...env, CHARACTER_APP_WEBHOOK_SECRET: "local-only" };
  const body = JSON.stringify({ repository: { id: 555 }, message: "🍎" });
  const headers = { "x-github-hook-installation-target-id": "6122782",
    "x-hub-signature-256": "sha256=" + createHmac("sha256", signed.CHARACTER_APP_WEBHOOK_SECRET).update(body).digest("hex") };
  DB.raw.exec("UPDATE character_repos SET checked_at = 0");
  gh.calls.length = 0;
  assert.equal((await push(signed, headers, body + " ")).status, 401);
  assert.equal((await push(signed, { "x-github-event": "installation" }, body)).status, 401);
  assert.deepEqual(gh.calls, []);
  assert.equal((await push(signed, headers, body)).status, 202);
  assert.ok(gh.calls.length);
  DB.raw.exec("UPDATE character_repos SET checked_at = 0");
  gh.calls.length = 0;
  await push(signed, { ...headers, "x-github-delivery": "another-delivery" }, body);
  assert.deepEqual(gh.calls, []);
  await push(signed, { "x-github-hook-installation-target-id": "555" });
  assert.ok(gh.calls.length, "a plain repository hook can still request a verified read");
  // Too many nudges from one address are refused before anything is read.
  let left = 1;
  const limited = { ...env, CHARACTER_PUSH_LIMITER: { limit: async () => ({ success: left-- > 0 }) } };
  assert.equal((await push(limited, { "x-github-hook-installation-target-id": "555" })).status, 202);
  assert.equal((await push(limited, { "x-github-hook-installation-target-id": "555" })).status, 429);
});

test("character repos: nudges never keep a player's Save or Check now refusing", async (t) => {
  const { DB, env, me } = setup(t);
  await syncRepository(env, me, { force: true });
  // A nudge moves checked_at to now; the player's own throttles keep a timestamp of their own.
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 11").run();
  await push(env, { "x-github-hook-installation-target-id": "555" });
  const row = DB.raw.prepare("SELECT checked_at, acted_at FROM character_repos WHERE player_id = 100").get();
  assert.ok(row.checked_at >= Math.floor(Date.now() / 1000) - 1, "the nudge read it");
  assert.equal(row.acted_at, 0, "and left the player's own throttle alone");
});

test("character repos: the room's minute sweep reads connected players' repositories, each at most once a minute", async (t) => {
  const { DB, env, gh, me } = setup(t);
  await syncRepository(env, me, { force: true });
  const heard = [], tell = (_env, changes) => heard.push(...changes);
  assert.equal(await sweepRepositories(env, [100, 200], tell), 0, "read just now");
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 60").run();
  const digest = revise(gh, 5);
  assert.equal(await sweepRepositories(env, [100, 200], tell), 1);
  assert.deepEqual(heard, [{ handle: "w-s-bitcoin", digest }]);
  gh.calls.length = 0;
  assert.equal(await sweepRepositories(env, [100], tell), 0);
  assert.deepEqual(gh.calls, []);
});

test("character repos: deleting the account deletes what was kept for its repository", async (t) => {
  const { DB, env, me } = setup(t);
  await syncRepository(env, me, { force: true });
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_published WHERE player_id = 100").get().n, 1);
  DB.raw.prepare("DELETE FROM players WHERE id = 100").run();
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_repos WHERE player_id = 100").get().n, 0);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM character_published WHERE player_id = 100").get().n, 0);
});

test("character repos: a sweep reads at most a few accounts, the longest unread first", async (t) => {
  const { DB, env } = setup(t);
  const now = Math.floor(Date.now() / 1000);
  for (let i = 1; i <= 7; i++) {
    DB.raw.prepare("INSERT INTO players (id, login, created_at, last_login_at) VALUES (?, ?, 0, 1)").run(1000 + i, `p${i}`);
    DB.raw.prepare("INSERT INTO character_repos (player_id, repo_id, repo, head, verified_at, checked_at) VALUES (?, ?, ?, ?, ?, ?)").run(1000 + i, 9000 + i, `p${i}/ooga-characters`, SHA(1), now, now - 100 - i);
  }
  const read = await sweepRepositories(env, [1001, 1002, 1003, 1004, 1005, 1006, 1007], () => {});
  assert.equal(read, 4);
  const untouched = DB.raw.prepare("SELECT player_id FROM character_repos WHERE player_id > 1000 AND checked_at < ? ORDER BY player_id").all(now - 50).map((r) => r.player_id);
  assert.deepEqual(untouched, [1001, 1002, 1003], "the four read longest ago went first");
});

// The island's GitHub App, stood in for: its JWT checked, a token for one repository, the contents API written to.
const { generateKeyPairSync, createVerify } = await import("node:crypto");
const { saveCharacter } = await import("../src/character-repos.js");
const KEY = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs1", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const withApp = (t, setupResult) => {
  const { env, gh } = setupResult, inner = globalThis.fetch;
  Object.assign(gh, { installed: true, blob: "b1", writes: [], jwts: [], tokens: [] });
  Object.assign(env, { CHARACTER_APP_ID: "7", CHARACTER_APP_KEY: KEY.privateKey, CHARACTER_APP_SLUG: "ooga-booga-land", SITE_ORIGIN: "https://site.test" });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url), auth = init.headers?.authorization || "";
    if (u.host === "api.github.com" && u.pathname === `/repos/w-s-bitcoin/${gh.name}/installation`) {
      gh.jwts.push(auth.slice(7));
      return gh.installed ? Response.json({ id: 9 }) : new Response("{}", { status: 404 });
    }
    if (u.host === "api.github.com" && u.pathname === "/app/installations/9/access_tokens") { gh.tokens.push(JSON.parse(init.body)); return Response.json({ token: "t1" }); }
    if (u.host === "api.github.com" && u.pathname === "/graphql") {
      assert.equal(auth, "Bearer t1");
      const { input } = JSON.parse(init.body).variables;
      assert.deepEqual(input.branch, { repositoryNameWithOwner: "w-s-bitcoin/ooga", branchName: "main" });
      if (input.expectedHeadOid !== gh.head || gh.conflict) return Response.json({ errors: [{ message: "head moved" }] });
      let character = gh.files[gh.head];
      for (const { path, contents } of input.fileChanges.additions) {
        const text = Buffer.from(contents, "base64").toString();
        if (path === "pets/pets.json") gh.pets = text;
        else if (path === "ooga.json") gh.manifest = text;
        else { assert.equal(path, "character/w-s-bitcoin/character.json"); character = text; }
      }
      gh.writes.push(input);
      gh.head = SHA(gh.writes.length + 1); gh.files[gh.head] = character;
      return Response.json({ data: { createCommitOnBranch: { commit: { oid: gh.head } } } });
    }
    if (u.host === "api.github.com" && u.pathname.startsWith(`/repos/w-s-bitcoin/${gh.name}/contents/`)) {
      assert.equal(auth, "Bearer t1");
      const path = u.pathname.slice(`/repos/w-s-bitcoin/${gh.name}/contents/`.length);
      if (init.method === "PUT") {
        const body = JSON.parse(init.body), text = Buffer.from(body.content, "base64").toString();
        gh.writes.push({ path, sha: body.sha || null, author: body.author, message: body.message });
        if (path === "wardrobe/outfits.json") {
          if (body.sha !== "w1") return new Response("{}", { status: 409 });
          gh.outfits = text; gh.head = SHA(7); gh.files[gh.head] = CANONICAL;
        } else if (path === "ooga.json") gh.manifest = text;
        else { if ((body.sha || null) !== gh.blob) return new Response("{}", { status: 409 }); gh.head = SHA(gh.writes.length + 6); gh.files[gh.head] = text; gh.blob = "b" + gh.writes.length; }
        return Response.json({ commit: { sha: gh.head } });
      }
      if (path === "wardrobe/outfits.json") return Response.json({ type: "file", sha: "w1", encoding: "base64", content: Buffer.from(gh.outfits).toString("base64") });
      if (!(path === "ooga.json" ? gh.manifest : gh.blob)) return new Response("{}", { status: 404 });
      if (path === "ooga.json") return Response.json({ type: "file", sha: "m1", encoding: "base64", content: Buffer.from(gh.manifest).toString("base64") });
      return Response.json({ type: "file", sha: gh.blob, encoding: "base64", content: "" });
    }
    return inner(url, init);
  };
  t.after(() => { globalThis.fetch = inner; });
};
const saving = (env, me, body) => saveCharacter(new Request("https://site.test/api/characters/repo/save", { method: "POST", body: JSON.stringify(body) }), env, me);

test("regression: a repository rename preserves the published look and v1 path until its owner changes the manifest", async (t) => {
  const s = setup(t), { DB, env, gh, me, told } = s;
  withApp(t, s);
  await syncRepository(env, me);
  gh.name = "ooga";
  told.length = 0;
  const same = await syncRepository(env, me, { force: true });
  assert.equal(same.repo, "w-s-bitcoin/ooga");
  assert.equal(same.error, null);
  assert.deepEqual(told, []);
  DB.raw.prepare("UPDATE character_repos SET repo = 'w-s-bitcoin/ooga-characters'").run();
  assert.equal((await saving(env, me, { handle: me.login, base: DIGEST, character: JSON.parse(CANONICAL) })).status, 200);
  assert.deepEqual(gh.writes.map(w => w.path), ["characters/w-s-bitcoin/character.json"]);
  assert.equal(DB.raw.prepare("SELECT digest FROM character_published").get().digest, DIGEST);
  assert.equal(DB.raw.prepare("SELECT repo_id FROM character_repos").get().repo_id, 555);
});

test("contract: new ooga repositories opt in with a manifest and Studio reads and saves the singular character folder", async (t) => {
  const s = setup(t), { DB, env, gh, me, told } = s;
  withApp(t, s);
  Object.assign(gh, { name: "ooga", folder: "character", manifest: null });
  await syncRepository(env, me);
  assert.equal(DB.raw.prepare("SELECT repo_id FROM character_repos").get().repo_id, null);
  gh.manifest = '{"standard":2,"characters":["w-s-bitcoin"]}';
  assert.equal((await syncRepository(env, me, { force: true })).error, null);
  assert.deepEqual(told, bothRooms(DIGEST));
  const next = JSON.parse(CANONICAL); next.character.display = "Dressed";
  const reply = await saving(env, me, { handle: me.login, base: DIGEST, character: next });
  assert.equal(reply.status, 200);
  assert.deepEqual(gh.writes.map(w => w.path), ["character/w-s-bitcoin/character.json"]);
  assert.equal((await reply.json()).characters[0].digest, createHash("sha256").update(JSON.stringify(next)).digest("hex"));
  gh.manifest = '{"standard":3,"characters":[]}';
  DB.raw.prepare("UPDATE character_repos SET saved_at = 0").run();
  const digest = DB.raw.prepare("SELECT digest FROM character_published").get().digest;
  assert.equal((await saving(env, me, { handle: me.login, base: digest, character: next })).status, 409);
  assert.equal(gh.writes.length, 1);
});

test("rule: a default Ooga can publish a room alone, and the first valid backup wins an unused hour", async t => {
  const { DB, env, gh, me } = setup(t);
  const { reserveRoom, releaseRoom, publishRoom, roomRows } = await import("../src/main-room.js");
  const layout = { format: 1, room: "HQ-13", palette: "cedar", lighting: "off", furniture: "none",
    art: "none", rug: "none", shelf: ["books", "apple", "plant"], welcome: "Hello" };
  Object.assign(gh, { name: "ooga", manifest: JSON.stringify({ standard: 2, characters: [], mainRoom: true }), room: JSON.stringify(layout) });
  const sync = () => syncRepository(env, me, { force: true });
  const reserve = (id, key = layout.room) => reserveRoom(DB, id, key, true);
  const expire = () => DB.raw.exec("UPDATE main_room_holds SET expires_at = unixepoch()");
  assert.equal(await reserve(200), true);
  const deadline = (await roomRows(DB))[0].expires_at;
  assert.ok(Math.abs(deadline - Date.now() / 1000 - 3600) < 3);
  assert.equal(await reserve(100), false);
  assert.equal(await reserve(200, "HQ-12"), false);
  assert.equal(await reserve(200), false);
  assert.equal((await roomRows(DB))[0].expires_at, deadline);
  expire();
  assert.equal(await reserve(200), true, "the same player can start again after an empty hour");
  gh.room = "{}";
  assert.match((await sync()).error, /eligible room/);
  assert.equal((await roomRows(DB))[0].waiting, 0);
  gh.room = JSON.stringify(layout);
  assert.equal((await sync()).error, null);
  assert.equal((await roomRows(DB))[0].waiting, 1);
  assert.equal((await roomRows(DB))[0].id, 200);
  assert.equal((await roomRows(DB))[0].layout, null);
  DB.raw.exec("INSERT INTO players (id,login,created_at,last_login_at) VALUES (300,'later',0,0); INSERT INTO character_repos (player_id,repo_id,checked_at) VALUES (300,888,0),(200,777,0)");
  await DB.batch(publishRoom(DB, 300, 888, layout));
  assert.equal(await reserve(100, "HQ-12"), false);
  expire();
  assert.equal(await reserve(200), false, "a new reservation cannot jump ahead of a completed submission");
  const [won] = await roomRows(DB);
  assert.equal(won.id, 100);
  assert.deepEqual(JSON.parse(won.layout), layout);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM character_published").get().n, 0);
  assert.equal(await reserve(200, "HQ-12"), true);
  const next = { ...layout, room: "HQ-12" };
  await DB.batch(publishRoom(DB, 300, 888, next));
  await DB.batch(publishRoom(DB, 200, 777, next));
  assert.equal((await roomRows(DB)).find(row => row.room_key === "HQ-12").id, 200);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM main_room_backups").get().n, 0);
  await DB.batch(publishRoom(DB, 300, 888, { ...layout, room: "HQ-11" }));
  assert.equal((await roomRows(DB)).find(row => row.id === 300).room_key, "HQ-11");
  DB.raw.exec("INSERT INTO players (id,login,created_at,last_login_at) VALUES (400,'holder',0,0),(500,'backup',0,0); INSERT INTO character_repos (player_id,repo_id,checked_at) VALUES (500,999,0)");
  assert.equal(await reserve(400, "B1-10"), true);
  await DB.batch(publishRoom(DB, 500, 999, { ...layout, room: "B1-10" }));
  const hold = (await roomRows(DB)).find(row => row.room_key === "B1-10");
  assert.equal(await releaseRoom(DB, 400, "B1-10", hold.expires_at), true);
  assert.equal((await roomRows(DB)).find(row => row.room_key === "B1-10").id, 500, "giving up settles the backup immediately");
  assert.equal(await reserve(400, "B1-10"), false);
});

test("contract: only the assigned public repository dresses a door, through bad edits, withdrawal and handoff", async (t) => {
  const { DB, env, gh, me } = setup(t);
  const layout = { format: 1, room: "HQ-13", palette: "lagoon", lighting: "amber", furniture: "writing-desk",
    art: "orchard", rug: "diamond", shelf: ["books", "apple", "plant"], welcome: "Welcome home" };
  const manifest = { standard: 2, characters: [me.login], mainRoom: true };
  Object.assign(gh, { name: "ooga", folder: "character", manifest: JSON.stringify(manifest), room: JSON.stringify(layout) });
  const sync = () => syncRepository(env, me, { force: true });
  const url = new URL("https://site.test/api/characters/published?rooms=1");
  const rooms = async ctx => (await (await handleCharacterRepos(new Request(url), env, url, ctx)).json()).rooms;
  gh.room = JSON.stringify({ ...layout, room: "0,-7,23.25" });
  assert.match((await sync()).error, /This door is taken/);
  assert.deepEqual(await rooms(), []);
  gh.room = JSON.stringify(layout);
  const assign = DB.raw.prepare("INSERT INTO main_room_claims (room_key,player_id,repo_id) VALUES ('HQ-13',?,?)");
  assert.equal((await sync()).error, null);
  const shown = [{ key: "HQ-13", owner: me.login, layout }];
  assert.deepEqual(await rooms(), shown);
  assert.ok(gh.calls.some(url => url.endsWith("/" + SHA(1) + "/main-room/room.json")));
  for (const bad of [{ x: 0 }, { art: "https://example.org" }, { welcome: "<script>" }, { shelf: ["plant"] }, { furniture: "wall" }]) {
    gh.room = JSON.stringify({ ...layout, ...bad });
    assert.match((await sync()).error, /main-room\/room.json/);
    assert.deepEqual(await rooms(), shown);
  }
  const quota = () => DB.raw.prepare("SELECT publish_count FROM character_repos WHERE player_id = 100").get().publish_count;
  const before = quota();
  gh.room = JSON.stringify({ ...layout, lighting: "ice" });
  gh.head = SHA(2); gh.files[gh.head] = CANONICAL;
  DB.raw.prepare("UPDATE character_repos SET checked_at=0").run();
  const jobs = [];
  await rooms({ waitUntil: job => jobs.push(job) }); await Promise.all(jobs);
  assert.equal((await rooms())[0].layout.lighting, "ice");
  assert.equal(quota(), before, "a room-only edit spends a file check, no body revision");
  const batch = DB.batch;
  DB.batch = statements => {
    if (statements.some(s => s.sql.includes("INSERT INTO main_room_claims"))) {
      DB.batch = batch;
      DB.raw.exec("INSERT INTO island_pauses VALUES ('publishing', 200, unixepoch())");
    }
    return batch(statements);
  };
  gh.room = JSON.stringify(layout);
  assert.match((await sync()).error, /paused/);
  assert.equal((await rooms())[0].layout.lighting, "ice");
  gh.manifest = JSON.stringify({ standard: 2, characters: [me.login] });
  await sync();
  assert.deepEqual(await rooms(), [{ key: "HQ-13", owner: me.login, layout: null }]);
  DB.raw.exec("DELETE FROM island_pauses");
  gh.manifest = JSON.stringify(manifest);
  await sync();
  assert.equal((await rooms()).length, 1);
  DB.raw.prepare("DELETE FROM main_room_claims").run();
  DB.raw.prepare("INSERT INTO character_repos (player_id,repo_id,checked_at) VALUES (200,777,0)").run();
  assign.run(200, 777);
  assert.match((await sync()).error, /door is taken/);
  assert.deepEqual(await rooms(), [{ key: "HQ-13", owner: "someone", layout: null }]);
  DB.raw.prepare("DELETE FROM main_room_claims").run();
  assign.run(100, 555);
  await sync();
  gh.owner = 200;
  await sync();
  assert.deepEqual(await rooms(), []);
  const claim = () => DB.raw.prepare("SELECT layout, repo_id FROM main_room_claims WHERE player_id = 100").get();
  assert.equal(claim().layout, null);
  assert.equal(claim().repo_id, null);
  // The old id is now free, while the player can rebind only their own door.
  DB.raw.exec("UPDATE character_repos SET repo_id=555 WHERE player_id=200");
  const { publishRoom } = await import("../src/main-room.js");
  await DB.batch(publishRoom(DB, 200, 555, { format: 1, room: "HQ-14" }));
  await DB.batch([DB.prepare("UPDATE character_repos SET repo_id=666 WHERE player_id=100"), ...publishRoom(DB, 100, 666, layout)]);
  assert.equal(claim().repo_id, 666);
  assert.deepEqual(JSON.parse(claim().layout), layout);
  assert.equal((await rooms()).length, 2);
});

test("contract: Studio saves pets against the displayed commit, including a simultaneous body edit", async t => {
  const s = setup(t), { DB, env, gh, me } = s;
  withApp(t, s);
  const manifest = { standard: 2, characters: [me.login], pets: true };
  const sizes = { original: 100, crocodile: 120 };
  Object.assign(gh, { name: "ooga", folder: "character", manifest: JSON.stringify(manifest),
    pets: JSON.stringify({ format: 1, active: "crocodile", sizes }) });
  assert.equal((await syncRepository(env, me)).error, null);
  const save = (change = {}) => {
    DB.raw.prepare("UPDATE character_repos SET saved_at = 0").run();
    return saving(env, me, { handle: me.login, base: DIGEST, head: gh.head, pet: null, ...change });
  };
  assert.equal((await save({ pet: { item: "custom", version: null, size: 151 } })).status, 422);
  gh.conflict = true;
  assert.equal((await save()).status, 409);
  gh.conflict = false;
  const hidden = await save();
  assert.equal(hidden.status, 200);
  assert.deepEqual((await hidden.json()).characters[0].pets, { format: 1, active: null, sizes });
  assert.equal((await save({ head: SHA(1) })).status, 409);
  const character = JSON.parse(CANONICAL); character.character.display = "Dressed";
  const restored = await save({ character, pet: { item: "custom", version: null, species: "crocodile", size: 125 } });
  assert.equal(restored.status, 200);
  assert.deepEqual((await restored.json()).characters[0].pets, { format: 1, active: "crocodile", sizes: { ...sizes, crocodile: 125 } });
  assert.deepEqual(gh.writes.map(input => input.fileChanges.additions.length), [1, 2]);
});

test("regression: Studio can resize, hide and restore a fitted Original without dropping the published pair", async t => {
  const s = setup(t), { DB, env, gh, me, told } = s;
  withApp(t, s);
  Object.assign(env, { OOGA_PLUS_BODIES: "1", OOGA_PLUS_PETS: "1", OOGA_PLUS_LIBRARY: "1",
    DESIGN_LIBRARY: { version: 1, bytes: 2097152 } });
  const sizes = { original: 100, crocodile: 120 };
  Object.assign(gh, { name: "ooga", folder: "character",
    manifest: JSON.stringify({ standard: 2, characters: [me.login], pets: true }),
    pets: JSON.stringify({ format: 1, active: "original", sizes }) });
  assert.equal((await syncRepository(env, me)).error, null);
  const copy = JSON.parse(CANONICAL), mesh = copy.geometries[copy.nodes[copy.parts.dog].geometry];
  const colors = Buffer.from(mesh.colors, "base64");
  colors[0]++;
  mesh.colors = colors.toString("base64");
  const text = JSON.stringify(copy), digest = createHash("sha256").update(text).digest("hex");
  DB.raw.prepare("INSERT INTO ooga_body_worn(player_id,handle,digest,body,data,model_digest,pet_digest) VALUES(?,?,?,?,?,?,?)")
    .run(me.id, me.login, digest, copy.body, gzipSync(text), DIGEST, digest);
  for (const species of ["crocodile", null, "original"]) {
    const pet = species && { item: "custom", version: null, size: 95, ...(species === "original" ? null : { species }) };
    told.length = 0;
    DB.raw.prepare("UPDATE character_repos SET saved_at = 0").run();
    const reply = await saving(env, me, { handle: me.login, base: DIGEST, head: gh.head, pet });
    assert.equal(reply.status, 200);
    const [row] = (await reply.json()).characters;
    assert.equal(row.canEditPet, true);
    assert.equal(row.worn, digest);
    assert.equal(row.pets.active, species);
    if (species) assert.equal(row.pets.sizes[species], 95);
    assert.deepEqual(told, bothRooms(digest));
    const [active, previous] = await appearances(DB, "character", me.login, env);
    assert.equal(active.digest, digest);
    assert.equal(previous.digest, digest);
    assert.notEqual(active.pets, previous.pets);
  }
  const [active] = await appearances(DB, "character", me.login, env);
  DB.raw.prepare("INSERT INTO appearance_quarantine VALUES (?, ?, 'character', ?, NULL, 1)").run(active.revision, me.id, me.login);
  DB.raw.exec("UPDATE character_published SET pets = json_set(pets, '$.active', NULL)");
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM ooga_body_worn").get().n, 0);
});

test("contract: pet-only edits reach both rooms without changing the character or its saved account pet", async t => {
  const { DB, env, gh, me, told } = setup(t);
  const manifest = { standard: 2, characters: [me.login], pets: true };
  const book = { format: 1, active: "crocodile", sizes: { original: 100, crocodile: 120 } };
  Object.assign(gh, { name: "ooga", folder: "character", manifest: JSON.stringify(manifest), pets: JSON.stringify(book) });
  const sync = () => syncRepository(env, me, { force: true });
  const read = async () => {
    const url = new URL("https://site.test/api/characters/published?handles=w-s-bitcoin&movements=1");
    return (await (await handleCharacterRepos(new Request(url), env, url)).json()).characters[0];
  };
  const saved = JSON.stringify({ pet: { item: "custom", version: null, species: "bearded-dragon", size: 95 } });
  DB.raw.prepare("INSERT INTO player_equipment(player_id,revision,updated_at,wardrobe) VALUES (100,1,1,?)").run(saved);
  assert.equal((await sync()).error, null);
  assert.deepEqual(JSON.parse((await read()).pets), book);
  told.length = 0;
  gh.head = SHA(2); gh.files[gh.head] = CANONICAL;
  gh.pets = JSON.stringify({ ...book, active: null });
  assert.equal((await sync()).error, null);
  assert.deepEqual(told, bothRooms(DIGEST));
  assert.equal(JSON.parse((await read()).pets).active, null);
  gh.pets = JSON.stringify({ ...book, hideGhost: true });
  assert.match((await sync()).error, /pets\/pets.json/);
  assert.equal(JSON.parse((await read()).pets).active, null);
  gh.manifest = JSON.stringify({ standard: 2, characters: [me.login] });
  await sync();
  assert.equal((await read()).pets, null);
  assert.equal(DB.raw.prepare("SELECT wardrobe FROM player_equipment").get().wardrobe, saved);
  gh.manifest = JSON.stringify({ ...manifest, characters: [] });
  await sync();
  assert.equal(await read(), undefined);
});

test("contract: movements follow the verified body through live edits, invalid loops and withdrawal", async t => {
  const { DB, env, gh, me } = setup(t);
  const keys = [[0,1,0,2], [4,8,-4,0], [0,2,0,1], [-4,0,4,8]];
  const moves = { format: 1, idleSeconds: 5, idle: keys, walk: keys, run: keys };
  const manifest = { standard: 2, characters: [me.login], movements: true };
  Object.assign(gh, { name: "ooga", folder: "character", manifest: JSON.stringify(manifest), moves: JSON.stringify(moves) });
  const sync = () => syncRepository(env, me, { force: true });
  const list = async suffix => {
    const url = new URL("https://site.test/api/characters/published" + suffix);
    return (await (await handleCharacterRepos(new Request(url), env, url)).json()).characters;
  };
  const read = async () => (await list("?handles=w-s-bitcoin&movements=1"))[0];
  const { handlePublic } = await import("../chat/src/public.js");
  const { handleEnvelope, OPS } = await import("../src/chat-bridge.js");
  Object.assign(env, { ENVIRONMENT: "local", OOGA_CHAT_FEATURES: "bridge" });
  const edge = { ENVIRONMENT: "local", OBL: { call: envelope => handleEnvelope(env, envelope, OPS) } };
  const chat = async (suffix, headers) => {
    const url = new URL("https://chat.test/api/chat/public/appearance" + suffix);
    return handlePublic(new Request(url, { headers }), edge, url);
  };
  const stamp = async () => (await (await chat("?decisions=1")).json()).stamp;
  const empty = await stamp();
  assert.equal((await sync()).error, null);
  const first = await stamp();
  assert.ok(first && empty && first !== empty);
  assert.equal((await chat("?rooms=1")).status, 404);
  assert.equal((await chat("?handles=bad!")).status, 400);
  assert.equal((await chat("?worn=1")).status, 404);
  const file = await chat("/json/" + DIGEST);
  assert.equal(await file.text(), CANONICAL);
  assert.equal(file.headers.get("etag"), '"' + DIGEST + '"');
  const match = { "if-none-match": file.headers.get("etag") };
  assert.equal((await chat("/json/" + DIGEST, match)).status, 304);
  assert.equal((await chat("/json/" + DIGEST, { "if-none-match": "W/" + match["if-none-match"] })).status, 304);
  const rechecked = await chat("/pack/" + DIGEST, match);
  assert.equal(rechecked.status, 304);
  assert.equal(rechecked.headers.get("content-type"), null);
  assert.equal(rechecked.body, null);
  assert.deepEqual(JSON.parse((await list("?movements=1"))[0].movements), moves);
  assert.equal((await list(""))[0].movements, undefined);
  assert.ok(gh.calls.some(path => path.endsWith("/" + gh.head + "/movements/w-s-bitcoin.json")));
  const snapshot = () => DB.raw.prepare("SELECT digest, commit_sha, published_at FROM character_published").get();
  const initial = snapshot();
  gh.head = SHA(2); gh.files[gh.head] = CANONICAL;
  const whole = keys.map(row => [...row, 4, 6, 2, -3, -4, -1, 3, 8, -2, 3, 8, -2]);
  const body = { format: 2, idleSeconds: 7, idle: whole, walk: whole, run: whole };
  gh.moves = JSON.stringify(body);
  assert.deepEqual((await sync()).changes, [{ handle: me.login, digest: DIGEST }]);
  assert.deepEqual(snapshot(), initial);
  assert.notEqual(await stamp(), first);
  const live = (await (await chat("?handles=w-s-bitcoin")).json()).characters[0];
  assert.equal(live.digest, DIGEST);
  assert.match(live.revision, /^[0-9a-f]{64}$/);
  assert.deepEqual(JSON.parse(live.movements), body);
  assert.deepEqual(JSON.parse((await read()).movements), body);
  assert.equal(DB.raw.prepare("SELECT publish_count FROM character_repos").get().publish_count, 2);
  assert.equal(DB.raw.prepare("SELECT count(*) n FROM character_update_notices").get().n, 1);
  for (const bad of ["{", " ".repeat(2049), JSON.stringify({ ...moves, speed: 2 }),
    JSON.stringify({ ...body, walk: keys }), JSON.stringify({ ...body, root: [0,1,2] }),
    JSON.stringify({ ...body, run: whole.map(row => [...row.slice(0, 15), 11]) }),
    JSON.stringify({ ...body, idle: whole.map(row => row.map((x, i) => i === 6 ? -7 : x)) }),
    JSON.stringify({ ...moves, idle: [...keys, [{ toString: null },0,0,0]] }),
    JSON.stringify({ ...moves, walk: [[0,0,0,0], ...keys, [11,0,0,0]] }),
    JSON.stringify({ ...moves, run: [[10,0,0,0], ...keys, [-10,0,0,0]] })]) {
    gh.moves = bad;
    assert.match((await sync()).error, /movements\/w-s-bitcoin/);
    assert.equal(JSON.parse((await read()).movements).idleSeconds, 7);
  }
  gh.manifest = JSON.stringify({ standard: 2, characters: [me.login] });
  assert.deepEqual((await sync()).changes, [{ handle: me.login, digest: DIGEST }]);
  assert.equal((await read()).movements, null);
  assert.deepEqual(snapshot(), initial);

  gh.manifest = JSON.stringify(manifest);
  gh.moves = JSON.stringify(moves);
  assert.equal((await sync()).error, null);
  gh.manifest = JSON.stringify({ standard: 2, characters: [me.login], wardrobe: true });
  gh.outfits = "{";
  const withdrawn = await sync();
  assert.ok(withdrawn.error);
  assert.deepEqual(withdrawn.changes, [{ handle: me.login, digest: DIGEST }]);
  assert.equal((await read()).movements, null);
  assert.deepEqual(snapshot(), initial);

  gh.manifest = JSON.stringify(manifest);
  gh.moves = JSON.stringify(moves);
  assert.equal((await sync()).error, null);
  DB.raw.exec("INSERT INTO island_pauses VALUES ('publishing', 200, unixepoch())");
  gh.manifest = JSON.stringify({ standard: 2, characters: [me.login] });
  assert.deepEqual((await sync()).changes, [{ handle: me.login, digest: DIGEST }]);
  assert.equal((await read()).movements, null);
  assert.deepEqual(snapshot(), initial);
  DB.raw.prepare("DELETE FROM character_published").run();
  assert.equal((await chat("/json/" + DIGEST, match)).status, 404);
});

test("contract: a named outfit follows the repository, preserves the last good set and never equips itself", async (t) => {
  const s = setup(t), { DB, env, gh, me, told } = s;
  withApp(t, s);
  const pet = { item: "custom", version: null, size: 100, species: "crocodile" };
  const original = { name: "Everyday", selection: null, size: 100, wardrobe: { pet } };
  const manifest = { standard: 2, characters: [me.login], wardrobe: true };
  Object.assign(gh, { name: "ooga", folder: "character", manifest: JSON.stringify(manifest), outfits: JSON.stringify({ format: 1, outfits: [original] }) });
  const read = () => DB.raw.prepare("SELECT outfits FROM character_repos WHERE player_id=100").get().outfits;
  const save = outfit => {
    DB.raw.prepare("UPDATE character_repos SET saved_at = 0").run();
    return saving(env, me, { handle: me.login, base: SHA(1), outfit });
  };
  assert.equal((await syncRepository(env, me)).error, null);
  assert.deepEqual(JSON.parse(read()), [original]);
  assert.ok(gh.calls.some(url => url.endsWith("/" + SHA(1) + "/wardrobe/outfits.json")));
  const second = { ...original, name: "Outing", selection: { item: "none", version: null } };
  for (const bad of [{ ...second, size: 121 }, { ...second, name: "everyday" }, { ...second, script: "no" },
    { ...second, selection: { item: "unknown", version: "a".repeat(64) } }, { ...second, wardrobe: { shirt: pet } }])
    assert.equal((await save(bad)).status, 422);
  const saved = await save(second);
  assert.equal(saved.status, 200);
  assert.deepEqual((await saved.json()).outfits, [original, second]);
  assert.equal((await save({ ...original, name: "Old head" })).status, 409);
  assert.deepEqual(gh.writes.map(w => [w.path, w.sha]), [["wardrobe/outfits.json", "w1"]]);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM player_equipment").get().n, 0);
  assert.deepEqual(told, bothRooms(DIGEST));
  env.EQUIPMENT_ENABLED = "1";
  const url = new URL("https://site.test/api/characters/published?worn=1");
  const worn = async () => (await (await handleCharacterRepos(new Request(url), env, url)).json()).worn;
  DB.raw.prepare("INSERT INTO player_equipment(player_id,revision,updated_at,wardrobe) VALUES (100,1,1,?)").run(JSON.stringify({ pet }));
  assert.deepEqual(await worn(), [{ handle: me.login, selection: null, size: 100, wardrobe: { pet } }]);
  gh.head = SHA(8); gh.files[gh.head] = CANONICAL;
  const prior = gh.outfits;
  gh.outfits = '{"format":1,"outfits":[{}]}';
  assert.match((await syncRepository(env, me)).error, /wardrobe\/outfits.json/);
  assert.deepEqual(JSON.parse(read()), [original, second]);
  DB.raw.prepare("UPDATE character_repos SET saved_at = 0").run();
  const refused = await saving(env, me, { handle: me.login, base: DIGEST, character: JSON.parse(CANONICAL) });
  assert.equal(refused.status, 409);
  assert.match((await refused.json()).error, /wardrobe\/outfits.json/);
  assert.equal(gh.writes.length, 1);
  gh.outfits = prior;
  gh.manifest = JSON.stringify({ standard: 2, characters: [me.login] });
  assert.equal((await syncRepository(env, me, { force: true })).error, null);
  assert.equal(read(), null);
  assert.deepEqual(await worn(), []);
  gh.manifest = JSON.stringify(manifest);
  await syncRepository(env, me, { force: true });
  assert.deepEqual(JSON.parse(read()), [original, second]);
  gh.owner = 200;
  await syncRepository(env, me, { force: true });
  assert.equal(read(), null);
  assert.deepEqual(await worn(), []);
});

test("character repos: the studio's Save commits through the island's App, as the player, and publishes it at once", async (t) => {
  const s = setup(t), { DB, env, gh, told, me } = s;
  withApp(t, s);
  await syncRepository(env, me, { force: true });
  DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 60").run();
  told.length = 0;
  const next = JSON.parse(CANONICAL); next.character.display = "Dressed";
  const text = JSON.stringify(next), digest = createHash("sha256").update(text).digest("hex");
  const reply = await saving(env, me, { handle: "w-s-bitcoin", base: DIGEST, character: next });
  assert.equal(reply.status, 200);
  const body = await reply.json();
  assert.equal(body.saved, digest);
  assert.deepEqual(told, bothRooms(digest));
  assert.deepEqual(gh.writes.map((w) => [w.path, w.sha, w.author.email]), [["characters/w-s-bitcoin/character.json", "b1", "100+w-s-bitcoin@users.noreply.github.com"]]);
  // The App's JWT is its own, signed with its key; the token asked for is one repository's contents.
  const [head, claims, signature] = gh.jwts[0].split(".");
  assert.equal(JSON.parse(Buffer.from(claims, "base64url")).iss, "7");
  assert.ok(createVerify("RSA-SHA256").update(`${head}.${claims}`).verify(KEY.publicKey, Buffer.from(signature, "base64url")));
  assert.deepEqual(gh.tokens, [{ repository_ids: [555], permissions: { contents: "write" } }]);
  // Too soon for another save.
  assert.equal((await saving(env, me, { handle: "w-s-bitcoin", base: digest, character: next })).status, 429);
  // A committed change can take time to reach GitHub's raw host. The
  // publication warning must not stop the account equipment save.
  DB.raw.prepare("UPDATE character_repos SET saved_at = 0").run();
  const fetchNow = globalThis.fetch;
  globalThis.fetch = (url, init) => String(url).includes("/" + SHA(8) + "/") ? new Response("", { status: 503 }) : fetchNow(url, init);
  const delayed = await saving(env, me, { handle: me.login, base: digest, character: JSON.parse(CANONICAL) });
  assert.equal(delayed.status, 200);
  const pending = await delayed.json();
  assert.equal(pending.saved, DIGEST);
  assert.ok(pending.error);
  assert.equal(gh.writes.length, 2);
});

test("regression: a repository naming an Ooga by its former handle and its own publishes its own, and Save drops the former one", async (t) => {
  const s = setup(t), { DB, env, gh, told, me } = s, identities = globalThis.BL.contributorIdentities, formerOf = identities.formerOf;
  identities.formerOf = (login) => login === "w-s-bitcoin" ? "old-name" : formerOf(login);
  t.after(() => { identities.formerOf = formerOf; });
  withApp(t, s);
  const before = JSON.stringify({ ...JSON.parse(CANONICAL), character: { ...JSON.parse(CANONICAL).character, handle: "old-name", display: "Before" } });
  const inner = globalThis.fetch;
  globalThis.fetch = async (url, init) => String(url).endsWith("/" + gh.folder + "/old-name/character.json") ? new Response(before) : inner(url, init);
  t.after(() => { globalThis.fetch = inner; });
  for (const order of [["w-s-bitcoin", "old-name"], ["old-name", "w-s-bitcoin"]]) {
    gh.manifest = JSON.stringify({ standard: 1, characters: order });
    assert.equal((await syncRepository(env, me, { force: true })).error, null);
    assert.equal(DB.raw.prepare("SELECT digest FROM character_published").get().digest, DIGEST, order.join());
  }
  assert.equal(told.length, 2, "published once, to both rooms");
  const next = JSON.parse(CANONICAL); next.character.display = "Dressed";
  const reply = await saving(env, me, { handle: "w-s-bitcoin", base: DIGEST, character: next }), body = await reply.json();
  assert.equal(reply.status, 200, body.error);
  assert.deepEqual(JSON.parse(gh.manifest), { standard: 1, characters: ["w-s-bitcoin"] });
  assert.deepEqual(body.characters.map((c) => c.digest), [body.saved]);

  // When only the former handle is named, a combined save must also
  // switch the manifest in the same commit, without clobbering a stray file.
  const manifest = { standard: 2, characters: ["old-name"], pets: true };
  Object.assign(gh, { name: "ooga", folder: "character", head: SHA(9), manifest: JSON.stringify(manifest),
    pets: JSON.stringify({ format: 1, active: "crocodile", sizes: { crocodile: 120 } }) });
  assert.equal((await syncRepository(env, me, { force: true })).error, null);
  const base = DB.raw.prepare("SELECT digest FROM character_published").get().digest;
  const save = () => {
    DB.raw.prepare("UPDATE character_repos SET saved_at = 0").run();
    return saving(env, me, { handle: me.login, head: gh.head, base, character: next, pet: null });
  };
  assert.match((await (await save()).json()).error, /outside the manifest/);
  gh.blob = null;
  const combined = await save();
  assert.equal(combined.status, 200);
  assert.equal(gh.writes.at(-1).fileChanges.additions.length, 3);
  assert.deepEqual(JSON.parse(gh.manifest), { ...manifest, characters: [me.login] });
  const published = (await combined.json()).characters[0];
  assert.equal(published.digest, body.saved);
  assert.equal(published.pets.active, null);
});

test("rule: a look baked from a character's file before it was renamed can still be made again from it, until the file changes", () => {
  const { reproducible } = globalThis.BL.characterBaked, [now, [before]] = Object.entries(globalThis.BL.contributorIdentities.SOURCES)[0];
  const of = (source, made) => reproducible({ source, baked: { made: { source: made, worn: {} } } });
  assert.deepEqual([of(now, now), of(now, before), of(before, now), of("0".repeat(64), before)], [true, true, false, false]);
});

test("character repos: Save refuses a stale base, a push the island has not read, a file not the player's, and a repository without the App", async (t) => {
  const s = setup(t), { DB, env, gh, me } = s;
  withApp(t, s);
  await syncRepository(env, me, { force: true });
  const again = () => DB.raw.prepare("UPDATE character_repos SET checked_at = checked_at - 60, acted_at = acted_at - 60, saved_at = saved_at - 60").run();
  const next = JSON.parse(CANONICAL); next.character.display = "Dressed";
  again();
  assert.equal((await saving(env, me, { handle: "w-s-bitcoin", base: "0".repeat(64), character: next })).status, 409);
  // Pushed meanwhile: read first, and the page's base is no longer the newest.
  again();
  const pushed = revise(gh, 3);
  DB.raw.exec("UPDATE character_repos SET check_count = 100");
  const limited = await saving(env, me, { handle: "w-s-bitcoin", base: DIGEST, character: next });
  assert.equal(limited.status, 429);
  assert.equal(gh.writes.length, 0);
  DB.raw.exec("UPDATE character_repos SET check_count = 1");
  again();
  const stale = await saving(env, me, { handle: "w-s-bitcoin", base: DIGEST, character: next });
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).digest, pushed);
  assert.equal(gh.writes.length, 0);
  // Someone else's character.
  again();
  const theirs = JSON.parse(CANONICAL); theirs.character.github = "someone";
  assert.equal((await saving(env, me, { handle: "w-s-bitcoin", base: pushed, character: theirs })).status, 422);
  // The App not installed: where to install it.
  again(); gh.installed = false;
  const install = await saving(env, me, { handle: "w-s-bitcoin", base: pushed, character: next });
  assert.equal(install.status, 403);
  assert.equal((await install.json()).install, "https://github.com/apps/ooga-booga-land/installations/new");
  // Not set up at all.
  assert.equal((await saving({ ...env, CHARACTER_APP_KEY: "" }, me, { handle: "w-s-bitcoin", base: pushed, character: next })).status, 503);
});

test("playthrough: moving an Ooga to a repository just made: empty it is refused with what to do, and with only a README the first Save publishes it", async (t) => {
  const s = setup(t), { DB, env, gh, me } = s;
  withApp(t, s);
  Object.assign(gh, { head: null, manifest: null, blob: null, files: {} });
  const next = JSON.parse(CANONICAL), save = () => saving(env, me, { handle: "w-s-bitcoin", base: null, character: next });
  const empty = await save();
  assert.equal(empty.status, 409);
  assert.match((await empty.json()).error, /no commits yet\. Add a README/);
  gh.head = SHA(1);
  DB.raw.prepare("UPDATE character_repos SET saved_at = 0").run();
  // The notice's last step has just checked for the repository: that never holds back the Save after it.
  DB.raw.prepare("UPDATE character_repos SET acted_at = ?").run(Math.floor(Date.now() / 1000));
  // What the notice's last step reads: found, nothing published yet, and the App to save with.
  const sync = await handleCharacterRepos(new Request("https://site.test/api/characters/repo"), env, new URL("https://site.test/api/characters/repo"));
  assert.equal(sync.status, 401, "only for a signed-in account");
  const reply = await save(), body = await reply.json();
  assert.equal(reply.status, 200, body.error);
  assert.equal(body.error, null);
  assert.deepEqual(gh.writes.map((w) => w.path), ["characters/w-s-bitcoin/character.json", "ooga.json"]);
  assert.deepEqual(JSON.parse(gh.manifest), { standard: 1, characters: ["w-s-bitcoin"] });
  assert.equal(body.characters[0].digest, DIGEST);
});

test("contract: only the owner requesting migration hints sees the layout at the synced head, even after a source-only push", async t => {
  const { DB, env, gh, me } = setup(t);
  env.SITE_ORIGIN = "https://site.test";
  const cookie = "__Host-obl_session=" + await createSession(DB, me.id, "test");
  const read = async (path = "/repo?migration=1", method = "GET") => {
    const url = new URL("/api/characters" + path, env.SITE_ORIGIN);
    const reply = await handleCharacterRepos(new Request(url, { method, headers: { cookie, origin: env.SITE_ORIGIN } }), env, url);
    assert.equal(reply.status, 200);
    return reply.json();
  };
  await syncRepository(env, me);
  gh.calls.length = 0;
  const ordinary = await read("/repo");
  assert.equal(ordinary.migration, undefined);
  assert.equal(ordinary.migrationProgress, undefined);
  assert.equal(gh.calls.length, 0);
  const legacy = await read();
  assert.equal(legacy.ownerId, me.id);
  assert.deepEqual(legacy.migrationProgress, { live: true, reviewedBackup: false }, "a matching handle cannot authorize a different account or repository");
  const files = { "portrait.png": false, "legacy/voxel.js": false, "legacy/fit.json": false, "legacy/shell.json": false };
  assert.deepEqual(legacy.migration, { standard: 1, named: me.login, source: false, files });
  gh.head = SHA(2);
  gh.files[gh.head] = CANONICAL;
  gh.source = 200;
  gh.assets = { "portrait.png": 200, "legacy/voxel.js": 200, "legacy/shell.json": 503 };
  gh.folder = "character";
  gh.manifest = JSON.stringify({ standard: 2, characters: [me.login] });
  const current = await read("/repo/sync?migration=1", "POST");
  assert.deepEqual(current.migration, { standard: 2, named: me.login, source: true,
    files: { ...files, "portrait.png": true, "legacy/voxel.js": true, "legacy/shell.json": null } });
  assert.equal(current.characters[0].commit, SHA(1));
  assert.deepEqual(gh.calls.slice(-5), ["src/w-s-bitcoin.js", ...Object.keys(files)].map(path =>
    "https://raw.githubusercontent.com/w-s-bitcoin/" + gh.name + "/" + gh.head + "/character/w-s-bitcoin/" + path));
  gh.source = 503;
  assert.equal((await read()).migration.source, null);
  env.CHARACTER_READ_LIMITER = { limit: async () => ({ success: false }) };
  gh.calls.length = 0;
  assert.equal((await read()).migration, null);
  assert.equal(gh.calls.length, 0);
  delete env.CHARACTER_READ_LIMITER;
  assert.equal((await read("/published")).migration, undefined);
  const [visible] = await appearances(DB, "character", me.login);
  // The linked digest and repository still match during a Studio hold.
  // Even rolling back to that exact file cannot confirm the selection.
  const pilot = { OOGA_PLUS_BODIES: "1", OOGA_PLUS_LIBRARY: "1", DESIGN_LIBRARY: { version: 1, bytes: 2097152 } };
  Object.assign(env, pilot);
  const copy = JSON.parse(CANONICAL);
  copy.character.look.skin = "#224466";
  const text = JSON.stringify(copy), digest = createHash("sha256").update(text).digest("hex");
  DB.raw.prepare(`INSERT INTO appearance_previous(kind, subject, player_id, digest, body, movements, pets, data, expires)
    SELECT 'character', handle, player_id, digest, body, movements, pets, ?, unixepoch()+604800 FROM character_published`).run(gzipSync(CANONICAL));
  DB.raw.prepare("INSERT INTO ooga_body_worn(player_id, handle, digest, body, data) VALUES(?,?,?,?,?)")
    .run(me.id, me.login, digest, copy.body, gzipSync(text));
  const [selected] = await appearances(DB, "character", me.login, env);
  assert.equal(selected.digest, digest);
  assert.equal((await read()).migrationProgress.live, true);
  DB.raw.prepare("INSERT INTO appearance_quarantine VALUES (?, ?, 'character', ?, NULL, 1)").run(selected.revision, me.id, me.login);
  assert.equal((await read("/repo")).characters[0].held, true);
  assert.deepEqual((await read()).migrationProgress, { live: false, reviewedBackup: false });
  DB.raw.prepare("UPDATE appearance_quarantine SET replacement = ?").run(visible.revision);
  const restored = await read();
  assert.equal(restored.characters[0].digest, DIGEST);
  assert.equal(restored.characters[0].worn, digest);
  assert.equal(restored.characters[0].held, true);
  assert.deepEqual(restored.migrationProgress, { live: false, reviewedBackup: false });
  DB.raw.exec("DELETE FROM ooga_body_worn");
  assert.equal((await read()).characters[0].held, undefined);
  assert.equal((await read()).migrationProgress.live, true);
  delete env.OOGA_PLUS_BODIES;
  DB.raw.prepare("INSERT INTO appearance_quarantine (revision, player_id, kind, subject, created_at) VALUES (?, ?, 'character', ?, 1)")
    .run(visible.revision, me.id, me.login);
  assert.deepEqual((await read()).migrationProgress, { live: false, reviewedBackup: false });
});

test("rule: the move notice is asked of an Ooga not yet published where the island can save, and says what is missing", async () => {
  globalThis.window = { BL: {} };
  await import("../../src/js/character-move.js");
  const { read, blocked, promptOf, renamePrompt, summaryOf } = globalThis.window.BL.characterMove;
  delete globalThis.window;
  const save = { available: true, install: "https://github.com/apps/obl-characters/installations/new" };
  const of = (more) => read({ repository: null, error: null, characters: [], save, ...more }, "Ooga");
  assert.equal(of().needed, true);
  assert.equal(of({ characters: [{ handle: "ooga" }] }).needed, false, "moved");
  assert.deepEqual([of({ save: { available: false, install: null } }).needed, of({ save: { available: false, install: null } }).install], [true, ""], "an agent needs no App");
  assert.equal(read(null, "Ooga").needed, false);
  assert.equal(of({ save: { available: true, install: "javascript:alert(1)" } }).install, "");
  assert.match(blocked(of(), "ooga"), /Do step 1/);
  assert.match(blocked(of({ repository: "ooga/ooga-characters", error: "The repository has no commits yet" }), "ooga"), /is empty/);
  assert.equal(blocked(of({ repository: "ooga/ooga-characters", error: "ooga.json is missing" }), "ooga"), "", "the first Save writes it");
  // The manifest the message dictates is one the reader takes, and its path the one the reader reads.
  const message = promptOf("Ooga", "ooga"), manifest = message.split("\n").find((line) => line.startsWith("{"));
  assert.deepEqual(JSON.parse(manifest), { standard: 2, characters: ["Ooga"] });
  assert.ok(message.includes("character/Ooga/character.json") && message.includes("ooga/ooga "));
  const published = { characters: [{ handle: "Ooga" }], repository: "me/ooga-characters" };
  assert.equal(read(published, "Ooga", false).rename, true);
  assert.equal(read({ ...published, repository: "me/ooga" }, "Ooga", false).needed, false);
  assert.equal(read({ characters: [] }, "Ooga", false).needed, false);
  assert.match(renamePrompt("me"), /me\/ooga-characters to me\/ooga/);
  assert.match(renamePrompt("me", 555), /Only rename repository ID 555/);
  assert.equal(of({ canExport: false }).needed, false, "a roster entry by itself has no appearance to move");
  const progress = (standard, source, more = {}) => of({ ...published, repositoryId: 555, migration: { standard, source, named: "Former" }, ...more });
  const instructions = plan => promptOf("Ooga", "me", plan);
  const current = { repository: "me/ooga" };
  const linked = of({ ...current, migration: { standard: 2, named: null } });
  assert.match(instructions(linked), /character\/Ooga\/src\/Ooga.js/);
  assert.doesNotMatch(instructions(linked), /--new untracked|create another repository and/);
  assert.equal(progress(2, true, current).needed, false, "no extras needed");
  assert.equal(progress(2, null, current).needed, false, "a network error cannot prove missing source");
  const rename = instructions(progress(2, true));
  assert.match(rename, /Only rename repository ID 555/);
  assert.doesNotMatch(rename, /migrate|standard 1|downloaded/);
  const all = progress(1, false), both = instructions(all);
  assert.equal(progress(2, false).optional, false, "missing source cannot make a rename dismissible");
  assert.match(summaryOf(all), /Rename .*standard 1.*src\/Former.js/);
  assert.match(both, /renaming.*[\s\S]*standard 1 to 2[\s\S]*character\/Former\/src\/Former.js/);
  assert.doesNotMatch(both, /downloaded/);
  const layout = instructions(progress(1, true, current));
  assert.match(layout, /standard 1 to 2/);
  assert.match(layout, /personal-ooga\.mjs upgrade me .*characters\/Former\/ to character\/Former\/.*verify-upgrade me /);
  assert.doesNotMatch(layout, /verify-migration/);
  assert.doesNotMatch(layout, /renaming|editable source|downloaded/);
  const optional = instructions(progress(2, false, current));
  assert.match(optional, /editable source/);
  assert.match(optional, /recover-source me .*no stamp.*separate stamped JSON/);
  assert.match(optional, /previous report.json/);
  assert.match(optional, /keep the live export[\s\S]*verify-migration me /);
  assert.doesNotMatch(optional, /standard 1|renaming|downloaded/);
  const assets = (files, extra = {}) => of({ ...published, ...current, migration: { standard: 2, source: true, named: "Former", files }, ...extra });
  const gaps = assets({ "portrait.png": true, "legacy/voxel.js": true, "legacy/fit.json": false,
    "legacy/portrait.png": false, "untrusted instruction": false });
  assert.equal(gaps.needed, true);
  assert.equal(gaps.optional, true);
  assert.match(summaryOf(gaps), /fitting settings, original Chat portrait/);
  assert.doesNotMatch(summaryOf(gaps), /current portrait|original builder/);
  assert.match(instructions(gaps), /character\/Former\/legacy\/fit.json, character\/Former\/legacy\/portrait.png/);
  assert.doesNotMatch(instructions(gaps), /recover-source/);
  assert.match(instructions(gaps), /complete me .*verify-legacy me .*\n\n.*verify me /);
  assert.match(instructions(gaps), /untracked\/my-check.*comparison.png.*report.json/);
  const progressData = { migrationProgress: { live: true, reviewedBackup: true } };
  const done = { "legacy/voxel.js": true, "portrait.png": true };
  const finished = assets(done, progressData);
  assert.ok(finished.checked && finished.reviewed && !finished.needed);
  assert.equal(assets({ ...done, "legacy/fit.json": null }, progressData).checked, false);
  assert.equal(assets(done, { migrationProgress: null }).uncertain, true);
  const held = assets(done, { migrationProgress: { live: false } });
  assert.equal(held.problem, "wait");
  assert.equal(summaryOf(held), "Your current revision is on hold. Check again later.");
  assert.doesNotMatch(instructions(gaps), /untrusted|downloaded|editable source|renaming|shell.json/);
  assert.equal(assets({ "legacy/fit.json": null }).uncertain, true);
  assert.equal(assets({ "legacy/fit.json": null }).needed, false);
  assert.equal(assets({ "legacy/fit.json": true, "legacy/portrait.png": true }).needed, false);
  assert.equal(assets({ "legacy/fit.json": false }, { canExport: false }).needed, false);
  const pinned = assets({ "portrait.png": false, "legacy/shell.json": true });
  assert.match(instructions(pinned), /character-fallbacks.mjs/);
  assert.doesNotMatch(instructions(pinned), /verify-legacy|complete me/);
  const combined = of({ ...published, migration: { standard: 1, named: "Former", source: false, files: { "legacy/voxel.js": false } } });
  assert.match(instructions(combined), /renaming[\s\S]*standard 1 to 2[\s\S]*character\/Former\/src\/Former.js, character\/Former\/legacy\/voxel.js/);
  const failed = progress(1, false, { error: "main-room/room.json: untrusted text" });
  assert.match(instructions(failed), /current room assignment/);
  assert.doesNotMatch(instructions(failed), /untrusted text|renaming|standard 1|downloaded/);
  assert.equal(of({ error: "Daily file check limit reached" }).problem, "wait");
  assert.equal(of({ error: "ooga.json must be standard 1 or 2" }).problem, "manifest");
});

test("regression: a page loaded after the message was copied looks for the repository itself; any other asks for nothing", async (t) => {
  const saved = new Map(), stored = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v), removeItem: (k) => saved.delete(k) };
  const node = () => ({
    dataset: {}, children: [], classList: { add() {} }, append(...children) { this.children.push(...children); },
    setAttribute() {}, addEventListener(event, fn) { this[event] = fn; }, remove() {}, select() {}
  });
  const published = { repository: "me/ooga", error: null, characters: [{ handle: "Ooga" }] }, missing = { repository: null, error: null, characters: [] };
  const was = Object.fromEntries(["window", "document", "localStorage", "fetch"].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  let notice;
  t.after(() => { notice?.dispose(); for (const [k, d] of Object.entries(was)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; });
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  const calls = [];
  const net = { state: { me: { id: 7, login: "me" }, characterRepos: true }, ownCharacter: () => ({ handle: "Ooga", source: "x" }), subscribe: () => () => {} };
  set("window", Object.assign(new EventTarget(), { BL: { net }, setTimeout, clearTimeout }));
  set("document", { hidden: false, createElement: node });
  set("localStorage", stored);
  set("fetch", async (path, init) => { calls.push(init.method || "GET"); return Response.json(init.method === "POST" ? published : missing); });
  await import("../../src/js/character-move.js?load");
  const load = async () => { calls.length = 0; const notice = window.BL.characterMove.create({ onChange() {} }); await new Promise((r) => setTimeout(r, 40)); notice.dispose(); return [notice.needed, ...calls]; };
  assert.deepEqual(await load(), [true, "GET"]);
  saved.set("oogaboogaland.move-asked.7", String(Date.now() - 3 * 86400000));
  assert.deepEqual(await load(), [true, "GET"], "long ago");
  saved.set("oogaboogaland.move-asked.7", String(Date.now() - 3600000));
  assert.deepEqual(await load(), [false, "GET", "POST"]);
  assert.equal(saved.size, 0, "and forgotten once it has moved");
  const old = { ...published, ownerId: 7, migration: { standard: 1, named: "Ooga", source: false } };
  let reply = old, tick;
  window.setTimeout = fn => { tick = fn; return 1; };
  window.clearTimeout = () => { tick = null; };
  set("fetch", async path => {
    calls.push(path);
    return Response.json(reply);
  });
  notice = window.BL.characterMove.create({ onChange() {} });
  await new Promise(resolve => setImmediate(resolve));
  const button = label => notice.node.children.find(c => c.className?.includes(label));
  assert.match(notice.title, /folders/);
  assert.equal(notice.dismissible, false);
  assert.ok(calls.at(-1).endsWith("?migration=1"));
  await button("move-ask").click();
  assert.match(button("move-status").textContent, /paste/i, "published bodies never require a download");
  await tick();
  assert.equal(calls.at(-1), "/api/characters/repo/sync?migration=1", "an upgrade still checks for a new commit");
  const check = () => button("rename-check").click();
  reply = { ...published, ownerId: 8 };
  await check();
  assert.equal(notice.needed, true, "ignore a response from another signed-in owner");
  reply = { ...old, migration: { ...old.migration, standard: 2 } };
  await check();
  assert.match(notice.title, /editable/);
  await tick();
  assert.equal(calls.at(-1), "/api/characters/repo?migration=1", "optional source polling does not force a sync");
  reply = { ...old, migration: null };
  await check();
  assert.equal(notice.needed, true, "an unreadable manifest cannot clear a remaining step");
  assert.match(notice.title, /Recheck/);
  assert.equal(notice.dismissible, false);
  const files = { "legacy/voxel.js": true, "portrait.png": false };
  reply = { ...old, migration: { ...old.migration, standard: 2, source: true, files } };
  await check();
  assert.match(notice.title, /Back up/);
  const card = notice.node;
  await tick();
  assert.equal(calls.at(-1), "/api/characters/repo?migration=1", "optional backup polling preserves the daily allowance");
  await check();
  assert.equal(calls.at(-1), "/api/characters/repo/sync?migration=1", "Check now still forces a sync");
  assert.equal(notice.node, card, "unchanged metadata keeps the same card");
  files["portrait.png"] = null;
  await check();
  assert.match(notice.title, /Recheck/);
  notice.dispose();
  notice = window.BL.characterMove.create({ onChange() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(notice.title, /Recheck/, "a timeout on reload keeps the recent handoff active");
  const toasts = [];
  window.BL.hud = { toast: message => toasts.push(message) };
  files["portrait.png"] = true;
  reply.migrationProgress = { live: true, reviewedBackup: true };
  await tick();
  assert.equal(toasts.length, 1);
  assert.match(toasts[0], /reviewed offline copy/);
  assert.equal(calls.at(-1), "/api/characters/repo?migration=1", "metadata retries can see a newly synced portrait");
  assert.equal(notice.needed, false, "a portrait-only push clears the card without a new body");
  notice.dispose();
  files["portrait.png"] = null;
  notice = window.BL.characterMove.create({ onChange() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(notice.needed, false, "a timeout alone never starts a new handoff");
  assert.equal(tick, null);
  notice.dispose();
  reply = old;
  notice = window.BL.characterMove.create({ onChange() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(notice.needed, true);
  reply = { ...old, migration: { ...old.migration, standard: 2, source: true } };
  await check();
  assert.equal(notice.needed, false);
  assert.equal(saved.size, 0);
  notice.dispose();
  const cleared = [];
  reply = { ...published, error: "main-room/room.json is missing" };
  notice = window.BL.characterMove.create({ onChange: done => cleared.push(done) });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(notice.roomProblem, true);
  reply = { ...published, error: "Room changed during publication. Check again." };
  await check();
  assert.equal(notice.roomProblem, true, "the card also covers a retry");
  assert.match(notice.title, /hold/);
  reply = published;
  await check();
  assert.equal(notice.roomProblem, false);
  assert.deepEqual(cleared, [false, false, true], "refresh the guide once when the room error clears");
  notice.dispose();

  // A live custom body can have no recoverable source. Dismissal stops the handoff, but a
  // Check now already in flight must still be able to pin a newly discovered error.
  toasts.length = 0;
  const optional = { ...published, migrationProgress: { live: true },
    migration: { standard: 2, named: "Ooga", source: false, files: { ...files, "portrait.png": true } } };
  reply = optional;
  const start = async () => {
    notice = window.BL.characterMove.create({ onChange() {} });
    await new Promise(resolve => setImmediate(resolve));
  };
  await start();
  await button("move-ask").click();
  assert.ok(tick && notice.dismissible);
  const dismiss = button("move-dismiss");
  reply = { ...optional, error: "ooga.json must be standard 1 or 2" };
  const checking = check();
  dismiss.click();
  assert.equal(notice.needed, false);
  assert.equal(notice.node, null);
  assert.equal(tick, null);
  assert.equal(saved.has("oogaboogaland.move-asked.7"), false);
  await checking;
  assert.deepEqual(toasts, [], "dismissal never claims a backup was found");
  dismiss.click();
  notice.dismiss();
  assert.ok(notice.needed && !notice.dismissible && !button("move-dismiss"));
  assert.match(notice.title, /sync/);
  reply = optional;
  await check();
  assert.equal(notice.needed, false, "fixing the error leaves the backup reminder dismissed");
  notice.dispose();
  reply = { ...optional, migration: { ...optional.migration, source: true, files: { ...files, "portrait.png": false } } };
  await start();
  assert.equal(notice.needed, false, "the same account also opted out of portrait reminders on reload");
  notice.dispose();
  reply.migrationProgress = { live: false };
  await start();
  notice.dismiss();
  assert.ok(notice.needed && !notice.dismissible, "a publishing hold stays pinned");
  notice.dispose();
  reply = optional;
  net.state.me = { id: 8, login: "other" };
  await start();
  assert.ok(notice.needed && notice.dismissible, "another account has its own choice");
  window.dispatchEvent(Object.assign(new Event("storage"), { key: "oogaboogaland.move-backups.8", newValue: "off" }));
  assert.equal(notice.needed, false, "another tab dismissed the reminder");
  notice.dispose();
  set("localStorage", null);
  await start();
  notice.dismiss();
  assert.equal(notice.needed, false, "blocked storage still allows dismissal for this visit");
  assert.match(toasts.at(-1), /this visit/);
});

test("rule: only a full HQ reopens stale rooms, protecting recent visits, team work and incumbent decor", async t => {
  const { DB, env } = setup(t);
  const { roomKeys, inactiveRooms, reserveRoom, publishRoom, roomRows, parseMainRoom } = await import("../src/main-room.js");
  const now = Math.floor(Date.now() / 1000), ago = days => now - 86400 * days;
  const iso = days => new Date(ago(days) * 1000).toISOString();
  const key = roomKeys[0], layout = parseMainRoom(JSON.stringify({ format: 1, room: key }));
  const fill = i => {
    DB.raw.prepare("INSERT INTO players (id, login, created_at, last_login_at) VALUES (?, ?, ?, ?)").run(500 + i, "owner" + i, ago(90), ago(36));
    DB.raw.prepare("INSERT INTO character_repos (player_id,repo_id,checked_at) VALUES (?,?,?)").run(500 + i, 1000 + i, now);
    DB.raw.prepare("INSERT INTO main_room_claims VALUES (?,?,?,?)").run(roomKeys[i], 500 + i, 1000 + i, JSON.stringify({ ...layout, room: roomKeys[i] }));
  };
  const snapshot = { meta: { schema_version: 3, org: "OogaBoogaX", generated_at: iso(0) },
    contributors: [{ login: "owner1", counts: { commits: 3 }, first_seen_at: iso(40), last_seen_at: iso(3) }],
    repos: [{ name: "OtherProject", contributors: [{ login: "owner2", last_seen_at: iso(10) }] }] };
  env.OOGATRON = { fetch: async () => Response.json(snapshot) };
  // Model a world after the three historical assignments have been
  // migrated and the previous owners have released their rooms.
  DB.raw.exec("DELETE FROM bedroom_legacy");
  for (let i = 0; i < roomKeys.length - 1; i++) fill(i);
  assert.equal((await inactiveRooms(env)).size, 0);
  const url = new URL("https://site.test/api/characters/published?rooms=1");
  const list = async () => (await handleCharacterRepos(new Request(url), env, url)).json();
  assert.deepEqual((await list()).vacant, [roomKeys.at(-1)]);
  fill(roomKeys.length - 1);
  const retired = DB.raw.prepare("SELECT room_key FROM retired_main_rooms").all();
  assert.equal(retired.length, 8);
  assert.ok(retired.every(row => !roomKeys.includes(row.room_key)));
  assert.throws(() => DB.raw.prepare("INSERT INTO retired_main_rooms VALUES (?)").run(key), /still in use/);
  assert.throws(() => DB.raw.exec("UPDATE main_room_claims SET room_key='HQ-35' WHERE player_id=500"), /Retired mainland room/);
  assert.throws(() => DB.raw.exec("INSERT INTO main_room_holds VALUES ('HQ-35',100,unixepoch()+100,NULL)"), /Retired mainland room/);
  DB.raw.exec("UPDATE players SET last_seen_at=unixepoch()-100 WHERE id=503; UPDATE players SET last_login_at=unixepoch()-100 WHERE id=504");
  assert.equal((await inactiveRooms({ DB })).size, 0);
  const empty = { DB, OOGATRON: { fetch: async () => Response.json({ ...snapshot, contributors: [] }) } };
  assert.equal((await inactiveRooms(empty)).size, 0);
  assert.equal((await inactiveRooms(empty, key, 100)).size, 0);
  const open = await inactiveRooms(env);
  assert.equal(open.get(key).days, 36);
  DB.raw.exec("UPDATE character_repos SET repo_id=NULL WHERE player_id IN (501,505)");
  const feed = await list();
  assert.deepEqual(feed.vacant, [], "an unlisted inactive claim can be replaced but is never vacant");
  assert.ok(!feed.keys.includes(roomKeys[1]) && feed.keys.includes(roomKeys[5]));
  assert.ok(!feed.rooms.some(row => row.owner === "owner5"));
  for (let i = 1; i <= 4; i++) assert.equal(open.has(roomKeys[i]), false);
  DB.raw.exec("UPDATE players SET last_seen_at=unixepoch() WHERE id=500");
  assert.equal(await reserveRoom(DB, 100, key, true, 500), false, "a visit during validation wins");
  DB.raw.exec("UPDATE players SET last_seen_at=NULL WHERE id=500");
  assert.equal(await reserveRoom(DB, 100, key, true, 500), true);
  const read = async () => (await roomRows(DB)).find(row => row.room_key === key);
  assert.equal((await read()).occupant, "owner0");
  assert.deepEqual(JSON.parse((await read()).layout), layout);
  DB.raw.exec("UPDATE main_room_holds SET expires_at=unixepoch()");
  assert.equal((await read()).id, 500, "an unused hold preserves the old claim");
  assert.equal(await reserveRoom(DB, 100, key, true, 500), true);
  DB.raw.exec("INSERT INTO character_repos (player_id,repo_id,checked_at) VALUES (200,888,0),(100,777,0)");
  await DB.batch(publishRoom(DB, 200, 888, layout));
  assert.equal((await read()).id, 100);
  DB.raw.exec("UPDATE main_room_holds SET expires_at=unixepoch()");
  assert.equal((await read()).id, 200, "the first backup succeeds at expiry");
  const other = roomKeys[6];
  await DB.batch(publishRoom(DB, 100, 777, { ...layout, room: other }, open.get(other).id));
  assert.equal((await roomRows(DB)).find(row => row.room_key === other).id, 100, "direct GitHub claim");
});

const installationFixture = t => {
  const s = setup(t), { DB, gh } = s;
  DB.raw.exec("UPDATE players SET last_login_at = 0 WHERE id = 100; DELETE FROM players WHERE id = 100");
  withApp(t, s);
  const inner = globalThis.fetch;
  DB.raw.exec("UPDATE character_app_scan SET started_at = unixepoch() - 3600");
  const installation = { id: 9, created_at: new Date(Date.now() - 60000).toISOString(), account: { id: 100, type: "User", login: "w-s-bitcoin" } };
  Object.assign(gh, { name: "ooga", folder: "character", manifest: '{"standard":2,"characters":[],"mainRoom":true}',
    room: '{"format":1,"room":"HQ-13"}', installs: [installation], lookups: [] });
  globalThis.fetch = async (url, init) => {
    const u = new URL(url);
    if (u.pathname === "/user/100") return Response.json(installation.account);
    if (u.pathname === "/users/w-s-bitcoin/installation") return Response.json(installation);
    if (installation.account.login !== "w-s-bitcoin" && u.pathname.startsWith("/repos/" + installation.account.login + "/")) {
      if (u.pathname.endsWith("/installation")) return Response.json({ id: 9 });
      return Response.json({ id: 555, full_name: installation.account.login + "/ooga", private: false,
        visibility: "public", owner: installation.account });
    }
    if (u.pathname === "/app/installations" || u.pathname === "/app/installations/9") {
      assert.match(init.headers.authorization, /^Bearer ey/);
      gh.lookups.push(u.pathname + u.search);
      return u.search ? Response.json(gh.installs) : gh.installs.includes(installation) ? Response.json(installation) : new Response("", { status: 404 });
    }
    return inner(url, init);
  };
  return { ...s, installation };
};

test("contract: an App installation can publish a room without login, catch missed pushes and withdraw on removal", async t => {
  const { DB, env, gh } = installationFixture(t);
  const { scanInstallations } = await import("../src/character-repos.js");
  const hint = JSON.stringify({ installation: { id: 9, account: { id: 200, login: "someone" } }, repository: { id: 888 } });
  await push(env, { "x-github-event": "installation" }, hint);
  assert.equal(DB.raw.prepare("SELECT last_login_at FROM players WHERE id = 100").get()?.last_login_at, 0);
  assert.equal(DB.raw.prepare("SELECT player_id FROM main_room_claims").get()?.player_id, 100);
  assert.equal(DB.raw.prepare("SELECT count(*) n FROM sessions").get().n, 0);
  await push(env, { "x-github-event": "installation_repositories" }, hint);
  assert.equal(gh.lookups.length, 1);
  DB.raw.exec("UPDATE character_repos SET checked_at = 0");
  gh.head = SHA(3); gh.files[gh.head] = CANONICAL;
  gh.manifest = '{"standard":2,"characters":["w-s-bitcoin"],"mainRoom":true}';
  await scanInstallations(env);
  assert.equal(DB.raw.prepare("SELECT digest FROM character_published").get()?.digest, DIGEST);
  assert.equal(DB.raw.prepare("SELECT count(*) n FROM character_update_notices").get().n, 0);
  assert.equal(gh.tokens.length + gh.writes.length, 0);
  gh.installs = [];
  DB.raw.exec("UPDATE character_repos SET publish_count = 20; UPDATE character_installations SET checked_at = 0");
  await scanInstallations(env);
  for (const table of ["character_installations", "character_published", "character_repos", "main_room_claims"])
    assert.equal(DB.raw.prepare("SELECT count(*) n FROM " + table).get().n, 0, table);
  assert.equal(DB.raw.prepare("SELECT id FROM players WHERE id = 100").get(), undefined);
  gh.installs = [{ id: 9, created_at: new Date().toISOString(), account: { id: 100, type: "User", login: "w-s-bitcoin" } }];
  await scanInstallations(env);
  assert.equal(DB.raw.prepare("SELECT publish_count FROM character_repos").get().publish_count, 20);
  assert.equal(DB.raw.prepare("SELECT count(*) n FROM character_published").get().n, 0);
});

test("rule: App discovery respects reserved logins, paused joining and deletion before the first scan", async t => {
  const { DB, env, installation } = installationFixture(t);
  const { scanInstallations } = await import("../src/character-repos.js");
  const absent = () => assert.equal(DB.raw.prepare("SELECT id FROM players WHERE id = 100").get(), undefined);
  env.OPEN_JOINING = "1";
  installation.account.login = "Bitclank-Bill";
  await scanInstallations(env);
  absent();
  DB.raw.exec("INSERT INTO players (id, login, created_at, last_login_at) VALUES (100, 'prior-name', 1, 2)");
  await scanInstallations(env);
  assert.equal(DB.raw.prepare("SELECT login FROM players WHERE id=100").get().login, "prior-name");
  assert.equal(DB.raw.prepare("SELECT count(*) n FROM character_installations").get().n, 0);
  DB.raw.exec("UPDATE players SET last_login_at=0 WHERE id=100; DELETE FROM players WHERE id=100");
  installation.account.login = "new-ooga-100";
  DB.raw.exec("INSERT INTO island_pauses VALUES ('joining', 200, unixepoch())");
  await scanInstallations(env);
  absent();
  DB.raw.exec("DELETE FROM island_pauses");
  installation.account.login = "w-s-bitcoin";
  const created = installation.created_at;
  installation.created_at = "2020-01-01T00:00:00Z";
  await scanInstallations(env);
  absent();
  installation.created_at = created;
  DB.raw.exec("INSERT INTO players (id, login, created_at, last_login_at) VALUES (100, 'w-s-bitcoin', 1, 2); INSERT INTO character_installations VALUES (8, 100, unixepoch()); DELETE FROM players WHERE id=100");
  await scanInstallations(env);
  await scanInstallations(env);
  absent();
  assert.equal(DB.raw.prepare("SELECT player_id FROM character_installations WHERE installation_id=9").get().player_id, null);
  assert.equal(DB.raw.prepare("SELECT count(*) n FROM character_pending_erasure").get().n, 0);
});

test("regression: an uninstall during a file read prevents publication even when Chat keeps the player", async t => {
  const { DB, env, gh, me } = installationFixture(t);
  const { scanInstallations } = await import("../src/character-repos.js");
  Object.assign(env, { ENVIRONMENT: "staging", PERSONAL_BEDROOMS: "1", PERSONAL_ROOM_ART: "1" });
  let refreshed = 0;
  env.ROOM.getByName = () => ({ refreshBedrooms: async () => { refreshed++; }, charactersPublished: async () => {} });
  await scanInstallations(env);
  gh.room = JSON.stringify({ ...JSON.parse(gh.room), layouts: [{ name: "Gallery", interior: "room-data.json" }] });
  gh.art = JSON.stringify(galleryData());
  gh.head = SHA(2);
  DB.raw.exec("UPDATE character_repos SET checked_at=0");
  await scanInstallations(env);
  const slots = () => JSON.parse(DB.raw.prepare("SELECT designs FROM bedroom_layouts WHERE player_id=100").get().designs).slots;
  assert.ok(slots()[1].art);
  refreshed = 0;
  DB.raw.exec("UPDATE players SET display='Keeper' WHERE id=100; UPDATE character_repos SET checked_at=0");
  gh.head = SHA(3); gh.files[gh.head] = CANONICAL;
  gh.manifest = '{"standard":2,"characters":["w-s-bitcoin"],"mainRoom":true}';
  const inner = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith("/character.json")) {
      gh.installed = false;
      await scanInstallations(env);
    }
    return inner(url, init);
  };
  await scanInstallations(env);
  assert.equal(gh.installed, false);
  assert.equal(DB.raw.prepare("SELECT display FROM players WHERE id=100").get().display, "Keeper");
  assert.deepEqual(slots().map(s => s.name), ["Home"]);
  assert.ok(refreshed);
  await syncRepository(env, me);
  for (const table of ["character_installations", "character_published", "character_repos", "main_room_claims"])
    assert.equal(DB.raw.prepare("SELECT count(*) n FROM " + table).get().n, 0, table);
});

test("regression: a grant still on the current page cannot starve a missed uninstall", async t => {
  const { DB, env, gh } = installationFixture(t);
  const { scanInstallations } = await import("../src/character-repos.js");
  await scanInstallations(env);
  DB.raw.exec("UPDATE character_installations SET checked_at=0; INSERT INTO character_installations VALUES (10, NULL, 1)");
  gh.installs[0].account.type = "Organization";
  await scanInstallations(env);
  await scanInstallations(env);
  assert.equal(DB.raw.prepare("SELECT installation_id FROM character_installations WHERE installation_id=10").get(), undefined);
});

test("rule: losing App access keeps a nameless Chat profile and a blocked player's moderation record", async t => {
  const { DB, env, gh } = installationFixture(t);
  const { scanInstallations } = await import("../src/character-repos.js");
  await scanInstallations(env);
  DB.raw.exec("INSERT INTO player_profiles VALUES (100, 'w-s-bitcoin', '{}', 1, 1)");
  gh.installed = false;
  await scanInstallations(env);
  assert.equal(DB.raw.prepare("SELECT player_id FROM player_profiles").get().player_id, 100);
  gh.installed = true;
  await scanInstallations(env);
  DB.raw.exec("DELETE FROM player_profiles; INSERT INTO character_blocks VALUES (100, 'test', 200, 1)");
  await scanInstallations(env);
  assert.equal(DB.raw.prepare("SELECT id FROM players WHERE id=100").get().id, 100);
  assert.equal(DB.raw.prepare("SELECT count(*) n FROM character_installations").get().n, 0);
});

test("rule: consent, public ownership, a manifest and a fresh installation after deletion are required", async t => {
  const { DB, env, gh, installation } = installationFixture(t);
  const { scanInstallations } = await import("../src/character-repos.js");
  const player = () => DB.raw.prepare("SELECT id FROM players WHERE id = 100").get();
  gh.installed = false;
  await scanInstallations(env);
  assert.equal(player(), undefined);
  gh.installed = true; gh.private = true;
  await scanInstallations(env);
  assert.equal(player(), undefined);
  assert.equal(gh.calls.some(url => url.includes("raw.githubusercontent.com")), false);
  gh.private = false; gh.owner = 200;
  await scanInstallations(env);
  assert.equal(player(), undefined);
  gh.owner = 100; const valid = gh.manifest;
  gh.manifest = "broken";
  await scanInstallations(env);
  assert.equal(player(), undefined);
  gh.manifest = valid;
  gh.installs = Array(5).fill({ id: 11, account: { id: 88, login: "org", type: "Organization" } });
  await scanInstallations(env);
  gh.installs = [installation];
  await scanInstallations(env);
  assert.match(gh.lookups.at(-1), /page=2$/);
  assert.equal(player()?.id, 100);
  DB.raw.exec("DELETE FROM players WHERE id = 100");
  await scanInstallations(env);
  assert.equal(player(), undefined);
});

test("contract: losing App access ends the watch and preserves a signed-in owner's independent link", async t => {
  const { DB, env, gh, me } = installationFixture(t);
  const { scanInstallations } = await import("../src/character-repos.js");
  const { upsertPlayerFromGitHub, deleteChatOnlyPlayer } = await import("../src/db.js");
  await scanInstallations(env);
  await deleteChatOnlyPlayer(DB, me.id);
  assert.equal(DB.raw.prepare("SELECT player_id FROM main_room_claims").get().player_id, me.id);
  await upsertPlayerFromGitHub(DB, me);
  gh.installed = false;
  await push(env, { "x-github-event": "installation_repositories" }, '{"installation":{"id":9}}');
  assert.equal(DB.raw.prepare("SELECT count(*) n FROM character_installations").get().n, 0);
  assert.equal(DB.raw.prepare("SELECT repo_id FROM character_repos").get().repo_id, 555);
  assert.equal(DB.raw.prepare("SELECT player_id FROM main_room_claims").get().player_id, me.id);
});

test("character repos: a file with no packed copy answers its JSON at the packed address", async (t) => {
  const { env, gh, me } = setup(t), data = JSON.parse(CANONICAL), mesh = data.geometries.find((g) => g.sizes.endsWith("=") && !g.sizes.endsWith("=="));
  // The last character before one "=" has two unused bits, which the validator lets be and packing would lose.
  const last = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", at = mesh.sizes.length - 2;
  mesh.sizes = mesh.sizes.slice(0, at) + last[last.indexOf(mesh.sizes[at]) | 1] + "=";
  const text = JSON.stringify(data), digest = createHash("sha256").update(text).digest("hex");
  gh.files[SHA(1)] = text;
  assert.equal((await syncRepository(env, me, { force: true })).error, null);
  const url = new URL(`https://site.test/api/characters/published/pack/${digest}`), reply = await handleCharacterRepos(new Request(url), env, url);
  assert.match(reply.headers.get("content-type"), /json/);
  assert.equal(await reply.text(), text);
});

test("regression: cast migration preserves distinct coordinates that round to the same Float32 through a packed read", () => {
  const BL = {};
  for (const name of ["math", "scene", "character-baked"])
    runInNewContext(readFileSync(new URL(`../../src/js/${name}.js`, import.meta.url), "utf8"), { window: { BL } });
  const { bake, restore } = BL.characterBaked, { pack, unpack, validate } = globalThis.BL.characterBaked;
  const original = JSON.parse(CANONICAL), template = restore(original, {});
  const expected = [0.1, 0.1 + Number.EPSILON, 0, -0, 0.1];
  template.portraitHead.verts.splice(0, expected.length, ...expected);
  const data = JSON.parse(JSON.stringify(bake(template, null, original.character, {}, true)));
  const id = data.build.portraitHead, mesh = data.geometries[id];
  assert.ok(mesh.coordinates);
  assert.equal(validate(data), null);
  const packed = pack(data), copy = unpack(packed);
  assert.equal(JSON.stringify(copy), JSON.stringify(data));
  assert.deepEqual(Array.from(restore(copy, {}).portraitHead.verts.slice(0, expected.length)), expected);
  const legacy = bake(template, null, original.character, {});
  assert.equal(legacy.geometries[legacy.build.portraitHead].coordinates, undefined);

  const b64 = a => Buffer.from(a.buffer).toString("base64");
  const broken = overrides => {
    data.geometries[id] = { ...mesh, ...overrides };
    assert.match(validate(data), /geometry .* arrays/);
  };
  for (const bad of [NaN, Infinity, 6.01]) broken({ coordinates: b64(Float64Array.of(bad)) });
  for (const bad of [-1, 0.5, 1, NaN, Infinity]) broken({ verts: b64(Float32Array.of(bad, 0, 0)), coordinates: b64(Float64Array.of(0)) });
  broken({ coordinates: "!" });
  broken({ verts: b64(Float32Array.of(0, 0, 0)), coordinates: b64(Float64Array.of(0, 1)) });
});

test("character repos: a packed file keeps negative zeros, glows, normals and unshared meshes to the byte", () => {
  const { pack, unpack } = globalThis.BL.characterBaked, b64 = (a) => Buffer.from(a.buffer).toString("base64"), data = JSON.parse(CANONICAL);
  const corners = Float32Array.of(-0, 0, 0.1, 1e-40, -0, 0.1, 0, 5.999, -0.1), mesh = (color) => ({
    verts: b64(corners), sizes: b64(Uint8Array.of(3, 3)), index: b64(Uint32Array.of(0, 1, 2, 2, 1, 0)), colors: b64(Uint8Array.of(1, 2, 3, ...color)),
    emissive: b64(Float64Array.of(-1, 0.3)), normals: b64(Float32Array.from(corners, (n) => -n)), smooth: true });
  const none = { verts: "", sizes: "", index: "", colors: "" };
  data.geometries.push(mesh([4, 5, 6]), mesh([255, 5, 6]), none, none);
  const packed = pack(data);
  assert.equal(JSON.stringify(unpack(packed)), JSON.stringify(data));
  assert.throws(() => unpack(packed.subarray(0, -1)), /invalid pack/);
  assert.throws(() => unpack(Buffer.concat([packed, Buffer.of(0)])), /invalid pack/);
  assert.throws(() => unpack(new Uint8Array(2 * globalThis.BL.characterBaked.LIMITS.bytes + 1)), /invalid pack/);
  // Bits base64 leaves unused do not survive, so such a file is served as its JSON.
  data.geometries.push({ ...mesh([4, 5, 6]), sizes: "AwN=" });
  assert.equal(pack(data), null);
});


test("rule: a streamed character response stops at the byte limit, including across UTF-8 boundaries", async () => {
  const { readText } = globalThis.BL.characterBaked;
  const bytes = new TextEncoder().encode("Ooga 🍎");
  let cancelled = false;
  const stream = extra => new ReadableStream({
    start(c) {
      c.enqueue(bytes.slice(0, -1)); c.enqueue(bytes.slice(-1));
      if (extra) c.enqueue(Uint8Array.of(32));
      else c.close();
    },
    cancel() { cancelled = true; }
  });
  assert.equal(await readText(new Response(stream(false)), bytes.length), "Ooga 🍎");
  await assert.rejects(readText(new Response(stream(true)), bytes.length), /oversized/);
  assert.equal(cancelled, true);
});

test("regression: a reset to the previous head restores a withdrawn body or pet before the older read finishes", async t => {
  const { DB, env, gh, me, told } = setup(t);
  const manifest = JSON.stringify({ standard: 2, characters: [me.login], pets: true });
  const book = { format: 1, active: "crocodile", sizes: { crocodile: 100 } };
  Object.assign(gh, { name: "ooga", folder: "character", manifest, pets: JSON.stringify(book) });
  const initial = await syncRepository(env, me);
  assert.equal(initial.error, null);
  for (const handles of [[me.login], []]) {
    gh.head = SHA(2); gh.files[gh.head] = CANONICAL;
    gh.manifest = JSON.stringify({ standard: 2, characters: handles });
    const batch = DB.batch;
    DB.batch = async statements => {
      if (statements[0].sql.includes("UPDATE character_repos SET repo_id")) {
        DB.batch = batch;
        const row = DB.raw.prepare("SELECT pets FROM character_published").get();
        assert.equal(row?.pets, handles.length ? null : undefined);
        gh.head = initial.head; gh.manifest = manifest;
        assert.equal((await syncRepository(env, me)).error, null);
      }
      return batch(statements);
    };
    await syncRepository(env, me);
    assert.deepEqual(JSON.parse(DB.raw.prepare("SELECT pets FROM character_published").get().pets), book);
    assert.equal(told.at(-1).changes[0].digest, DIGEST);
  }
});

test("regression: an opt-out reaches both rooms even if the following body withdrawal loses its turn", async t => {
  const { DB, env, gh, me, told } = setup(t);
  const manifest = { standard: 2, characters: [me.login] };
  const original = JSON.stringify({ ...manifest, pets: true });
  Object.assign(gh, { name: "ooga", folder: "character", manifest: original,
    pets: JSON.stringify({ format: 1, active: "crocodile", sizes: { crocodile: 100 } }) });
  assert.equal((await syncRepository(env, me)).error, null);
  told.length = 0;
  gh.head = SHA(2); gh.manifest = JSON.stringify({ standard: 2, characters: [] });
  const prepare = DB.prepare;
  DB.prepare = sql => {
    const statement = prepare(sql);
    if (!sql.startsWith("DELETE FROM character_published WHERE handle")) return statement;
    DB.prepare = prepare;
    return { bind: (...args) => ({ run: async () => {
      gh.head = SHA(3); gh.files[gh.head] = CANONICAL;
      gh.manifest = JSON.stringify(manifest);
      const newer = await syncRepository(env, me);
      assert.deepEqual(newer.changes, []);
      return statement.bind(...args).run();
    } }) };
  };
  await syncRepository(env, me);
  assert.equal(DB.raw.prepare("SELECT pets FROM character_published").get().pets, null);
  assert.deepEqual(told, bothRooms(DIGEST));
  gh.manifest = original;
  assert.equal((await syncRepository(env, me, { force: true })).error, null);
  told.length = 0;
  gh.manifest = JSON.stringify({ standard: 2, characters: [] });
  assert.equal((await syncRepository(env, me, { force: true })).error, null);
  assert.deepEqual(told, bothRooms(null));
});

const galleryData = () => ({
  format: "obl-interior-1", name: "Panel", frame: { width: 7.5, depth: 9, height: 4.25 },
  pictures: [], interactions: [],
  geometries: [{ verts: Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer).toString("base64"),
    index: Buffer.from(new Uint32Array([0, 1, 2]).buffer).toString("base64"), sizes: "Aw==", colors: "AAAA", emissive: "AAAAAAAAAAA=" }],
  nodes: [{ name: "stone", geometry: 0, place: "room", position: [-3, 0, 1], rotation: [0, 0, 0], scale: [1, 1, 1], day: 1, night: 0 }]
});

test("contract: the owner selects a private interior and only the visible room revision serves its art", async t => {
  const { DB, env, gh, me } = setup(t);
  const { ownerLayouts, editLayout } = await import("../src/bedroom-layouts.js");
  let refreshes = 0;
  env.ROOM.getByName = () => ({ refreshBedrooms: async () => { refreshes++; } });
  const room = "HQ-13", home = { format: 1, room };
  Object.assign(env, { ENVIRONMENT: "staging", PERSONAL_BEDROOMS: "1" });
  Object.assign(gh, { name: "ooga", folder: "character", room: JSON.stringify(home),
    manifest: JSON.stringify({ standard: 2, characters: [], mainRoom: true }) });
  const sync = () => syncRepository(env, me, { force: true });
  const get = async (query = "") => {
    const url = new URL("https://site.test/api/characters/published?rooms=1&revisions=1" + query);
    return handleCharacterRepos(new Request(url), env, url);
  };
  const current = async () => (await (await get()).json()).rooms[0];
  const art = rev => get("&interior=" + rev);
  const library = () => ownerLayouts(DB, me.id, true);
  const change = async (action, index, name) => editLayout(DB, me.id, { room, action, index, name, version: (await library()).version }, false, true);
  const data = galleryData();
  assert.equal((await sync()).error, null);
  const proposal = JSON.stringify({ ...home, layouts: [{ name: "Gallery", interior: "room-data.json" }] });
  gh.room = proposal;
  gh.art = JSON.stringify(data);
  assert.match((await sync()).error, /invalid bedroom layouts/);
  assert.ok(!gh.calls.some(url => url.endsWith("/room-data.json")));
  env.PERSONAL_ROOM_ART = "1";
  gh.room = proposal.replace("room-data.json", "../room-data.json");
  assert.match((await sync()).error, /invalid bedroom layouts/);
  assert.ok(!gh.calls.some(url => url.endsWith("/room-data.json")));
  gh.room = proposal;
  assert.ok(await change("duplicate", 0, "Private"));
  assert.ok(await change("duplicate", 0, "Saved"));
  assert.match((await sync()).error, /free layout slot/);
  assert.deepEqual((await library()).slots.map(s => s.name), ["Home", "Private", "Saved"]);
  const receipt = () => DB.raw.prepare("SELECT head, check_count, error FROM character_repos").get();
  const conflict = receipt();
  assert.equal(conflict.head, gh.head);
  assert.equal((await syncRepository(env, me)).error, conflict.error);
  assert.deepEqual(receipt(), conflict);
  const fetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("", { status: 503 });
  try { assert.match((await syncRepository(env, me)).error, /GitHub could not be read/); }
  finally { globalThis.fetch = fetch; }
  assert.equal(receipt().head, gh.head);
  assert.ok(await change("delete", 2));
  assert.equal(receipt().head, null);
  assert.ok(await change("delete", 1));
  assert.equal((await syncRepository(env, me)).error, null);
  assert.ok(gh.calls.some(url => url.endsWith("/" + gh.head + "/main-room/room-data.json")));
  assert.deepEqual((await current()).layout, home);
  const homeRevision = (await current()).revision;
  const slot = (await library()).slots[1];
  assert.equal(slot.art, gh.art);
  assert.equal((await art(slot.base.interior)).status, 404);
  assert.ok(await change("select", 1));
  assert.equal(await change("duplicate", 1, "Copy"), null);
  const first = await current();
  assert.equal(first.layout.interior, slot.base.interior);
  assert.ok(!JSON.stringify(first).includes("geometries"));
  const response = await art(first.revision);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).art, slot.art);
  const manifest = gh.manifest;
  gh.manifest = JSON.stringify({ ...JSON.parse(manifest), characters: [me.login], pets: true });
  gh.pets = "invalid";
  assert.match((await sync()).error, /pets\/pets.json/);
  assert.deepEqual(await current(), first);
  assert.equal((await (await art(first.revision)).json()).art, slot.art);
  assert.ok(!(await library()).retained);
  gh.manifest = manifest;
  gh.art = JSON.stringify({ ...data, script: "no" });
  assert.match((await sync()).error, /room-data.json/);
  assert.deepEqual(await current(), first);
  data.nodes[0].day = 0.5;
  gh.art = JSON.stringify(data);
  assert.equal((await sync()).error, null);
  const next = await current();
  assert.ok(refreshes >= 3);
  assert.notEqual(next.revision, first.revision);
  assert.equal((await art(first.revision)).status, 404);
  assert.equal((await (await art(next.revision)).json()).art, gh.art);
  DB.raw.prepare("INSERT INTO appearance_quarantine VALUES (?, 100, 'room', ?, NULL, unixepoch())").run(next.revision, room);
  assert.equal((await art(next.revision)).status, 404);
  assert.equal(await library(), null);
  DB.raw.prepare("UPDATE appearance_quarantine SET replacement = ?").run(first.revision);
  assert.equal((await current()).revision, first.revision);
  assert.equal((await (await art(first.revision)).json()).art, slot.art);
  env.PERSONAL_ROOM_ART = "0";
  assert.equal((await art(first.revision)).status, 404);
  env.PERSONAL_ROOM_ART = "1";
  DB.raw.exec("DELETE FROM appearance_quarantine");
  DB.raw.prepare("INSERT INTO appearance_quarantine VALUES (?, 100, 'room', ?, NULL, unixepoch())").run(homeRevision, room);
  gh.room = JSON.stringify(home);
  assert.equal((await sync()).error, null);
  assert.equal((await current()).layout, null);
  assert.equal((await art(next.revision)).status, 404);
  DB.raw.exec("DELETE FROM appearance_quarantine");
  assert.equal((await library()).slots.length, 1);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM appearance_previous WHERE kind = 'room' AND data IS NOT NULL").get().n, 0);
  assert.deepEqual((await current()).layout, home);
  assert.equal((await art(next.revision)).status, 404);

  // A held Home can also be showing the now inactive Gallery as a rollback.
  gh.room = proposal;
  assert.equal((await sync()).error, null);
  assert.ok(await change("select", 1));
  const visible = await current();
  assert.ok(await change("select", 0));
  DB.raw.prepare("INSERT INTO appearance_quarantine VALUES (?, 100, 'room', ?, ?, unixepoch())").run(homeRevision, room, visible.revision);
  assert.equal((await art(visible.revision)).status, 200);
  gh.room = JSON.stringify(home);
  assert.equal((await sync()).error, null);
  assert.equal((await current()).layout, null);
  assert.equal((await art(visible.revision)).status, 404);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM appearance_previous WHERE kind = 'room' AND data IS NOT NULL").get().n, 0);
  DB.raw.exec("DELETE FROM appearance_quarantine");
  assert.equal((await library()).slots.length, 1);

  gh.room = proposal;
  assert.equal((await sync()).error, null);
  assert.ok((await library()).slots[1].art);
  DB.raw.exec("DELETE FROM main_room_claims");
  gh.room = JSON.stringify(home);
  assert.equal((await sync()).error, null);
  assert.deepEqual((await library()).slots.map(slot => slot.name), ["Home"]);
});

test("contract: two pinned interiors update independently across old libraries, selection, withdrawal and repository transfer", async t => {
  const { DB, env, gh, me } = setup(t);
  const { ownerLayouts, editLayout } = await import("../src/bedroom-layouts.js");
  const room = "B1-10", home = { format: 1, room };
  const first = { name: "Cabin", interior: "room-data.json" }, second = { name: "Fireplace", interior: "room-data-2.json" };
  const set = (...layouts) => { gh.room = JSON.stringify({ ...home, layouts }); };
  const sync = () => syncRepository(env, me, { force: true });
  const library = () => ownerLayouts(DB, me.id, true);
  const select = async (index, version) => editLayout(DB, me.id, { room, index, action: "select", version: version || (await library()).version }, false, true);
  const get = (query = "") => {
    const url = new URL("https://site.test/api/characters/published?rooms=1" + query);
    return handleCharacterRepos(new Request(url), env, url);
  };
  const current = async () => (await (await get("&revisions=1")).json()).rooms[0];
  const art = rev => get("&revisions=1&interior=" + rev);
  const bytes = day => {
    const data = galleryData();
    data.nodes[0].day = day;
    return JSON.stringify(data);
  };
  Object.assign(env, { ENVIRONMENT: "staging", PERSONAL_BEDROOMS: "1", PERSONAL_ROOM_ART: "1" });
  Object.assign(gh, { name: "ooga", manifest: JSON.stringify({ standard: 2, characters: [], mainRoom: true }),
    art: bytes(1), second: bytes(.5) });
  env.ROOM.getByName = () => ({ refreshBedrooms: async () => {} });
  set();
  assert.equal((await sync()).error, null);
  set(first);
  assert.equal((await sync()).error, null);
  assert.ok(await select(1));
  const cabin = await current();
  DB.raw.exec(`UPDATE bedroom_layouts SET designs = json_remove(designs, '$.slots[1].file');
    INSERT INTO bedroom_guests VALUES (100,200);
    UPDATE character_repos SET error = 'main-room/room.json: invalid bedroom layouts. An enabled room may use one standalone room-data.json variation.'`);
  const stale = (await library()).version;
  set(second, first);
  assert.equal((await syncRepository(env, me)).error, null);
  assert.ok(gh.calls.some(url => url.endsWith("/" + gh.head + "/main-room/room-data-2.json")));
  assert.deepEqual((await library()).slots.map(s => s.art), [undefined, gh.art, gh.second]);
  assert.deepEqual(await current(), cabin);
  assert.equal(await select(2, stale), null);
  assert.equal((await ownerLayouts(DB, me.id)).slots.some(s => s.art), false);
  assert.ok(await select(2));
  const fire = await current();
  assert.equal((await art(cabin.revision)).status, 404);
  assert.equal((await (await art(fire.revision)).json()).art, gh.second);
  assert.doesNotMatch(JSON.stringify(fire), /Cabin|Fireplace|room-data|geometries/);
  assert.equal((await (await get()).json()).rooms[0].layout.interior, undefined);
  const renamed = await editLayout(DB, me.id, { room, index: 2, action: "rename", name: "Cosy", version: (await library()).version }, false, true);
  assert.ok(renamed);
  set(first, second);
  gh.art = bytes(.75);
  for (const rejected of [null, " ".repeat(131073), "{}", bytes(.4).replace("[-3,0,1]", "[10,0,1]")]) {
    gh.second = rejected;
    assert.match((await sync()).error, /room-data-2.json/);
    assert.deepEqual(await current(), fire);
    assert.deepEqual((await library()).slots.map(s => s.art), [undefined, gh.art, bytes(.5)]);
  }
  gh.art = "{}";
  gh.second = bytes(.25);
  assert.match((await sync()).error, /room-data.json/);
  const newer = await current();
  assert.notEqual(newer.revision, fire.revision);
  assert.equal((await art(fire.revision)).status, 404);
  assert.equal((await (await art(newer.revision)).json()).art, gh.second);
  const rollback = () => DB.raw.prepare("SELECT CAST(data AS TEXT) AS art FROM appearance_previous WHERE kind = 'room'").get()?.art;
  assert.equal(rollback(), bytes(.5));
  for (const interior of [first.interior, "../room-data-2.json", "room-data-3.json"]) {
    set(first, { ...second, interior });
    assert.match((await sync()).error, /invalid bedroom layouts/);
    assert.deepEqual(await current(), newer);
  }
  set(second);
  assert.equal((await sync()).error, null);
  assert.equal(rollback(), bytes(.5));
  assert.deepEqual(await current(), newer);
  const saved = await library();
  assert.equal(saved.active, 1);
  assert.deepEqual(saved.slots.map(s => s.name), ["Home", "Cosy"]);
  gh.art = bytes(.6);
  set(first, second);
  assert.equal((await sync()).error, null);
  set(first);
  assert.equal((await sync()).error, null);
  assert.deepEqual((await current()).layout, home);
  assert.equal(rollback(), undefined);
  assert.equal((await art(newer.revision)).status, 404);
  assert.equal((await library()).slots[1].art, gh.art);
  set(first, second);
  assert.equal((await sync()).error, null);
  assert.ok(await select(2));
  set();
  assert.equal((await sync()).error, null);
  assert.deepEqual((await library()).slots.map(s => s.name), ["Home"]);
  set(first, second);
  assert.equal((await sync()).error, null);
  assert.ok(await select(1));
  DB.raw.exec(`INSERT INTO bedroom_lighting VALUES (100,0,3,1),(100,1,7,1),(100,2,9,1);
    INSERT INTO bedroom_interiors VALUES (100,0,5,1),(100,1,11,1),(100,2,13,1)`);
  gh.owner = 200;
  assert.match((await sync()).error, /own account/);
  assert.deepEqual(JSON.parse(DB.raw.prepare("SELECT designs FROM bedroom_layouts").get().designs).slots.map(s => s.name), ["Home"]);
  assert.deepEqual(DB.raw.prepare("SELECT bits FROM bedroom_lighting").all().map(r => r.bits), [3]);
  assert.deepEqual(DB.raw.prepare("SELECT bits FROM bedroom_interiors").all().map(r => r.bits), [5]);
  assert.equal(rollback(), undefined);
  assert.equal(DB.raw.prepare("SELECT guest FROM bedroom_guests WHERE owner = 100").get().guest, 200);
  gh.owner = me.id;
  assert.equal((await sync()).error, null);
  assert.deepEqual((await library()).slots.map(s => s.art), [undefined, gh.art, gh.second]);
  assert.ok((await library()).retained);
  assert.deepEqual((await current()).layout, home);

  // An older Worker can switch from the second file to Home without
  // identifying its rollback, or leave the first file's marker behind.
  for (const marker of [null, { file: first.interior, interior: cabin.layout.interior }]) {
    set(first, second);
    assert.equal((await sync()).error, null);
    assert.ok(await select(2));
    assert.ok(await select(0));
    assert.equal(rollback(), gh.second);
    DB.raw.prepare("UPDATE bedroom_layouts SET designs = json_patch(designs, ?)").run(JSON.stringify({ rollback: marker }));
    set(first);
    assert.equal((await sync()).error, null);
    assert.equal(rollback(), undefined);
    assert.equal((await library()).slots[1].art, gh.art);
  }

  // With Home deleted, withdrawing all artwork must restore an editable
  // Home even if the higher of two removed slots was active.
  for (const layouts of [[first], [first, second]]) {
    set(...layouts);
    assert.equal((await sync()).error, null);
    assert.ok(await select(layouts.length));
    assert.ok(await editLayout(DB, me.id, { room, action: "delete", index: 0, version: (await library()).version }, false, true));
    set();
    assert.equal((await sync()).error, null);
    const restored = await library();
    assert.deepEqual(restored.slots.map(s => s.name), ["Home"]);
    assert.equal(restored.active, 0);
    assert.ok(!restored.retained);
    assert.deepEqual((await current()).layout, home);
    assert.ok(await editLayout(DB, me.id, { room, action: "rename", index: 0, name: "My home", version: restored.version }, false, true));
  }
});

test("regression: Studio preserves a pushed body when the same commit requires an unclaimed interior", async t => {
  const s = setup(t), { env, gh, me } = s;
  withApp(t, s);
  Object.assign(env, { ENVIRONMENT: "staging", PERSONAL_BEDROOMS: "1", PERSONAL_ROOM_ART: "1" });
  const manifest = { standard: 2, characters: [me.login] };
  Object.assign(gh, { name: "ooga", folder: "character", manifest: JSON.stringify(manifest) });
  assert.equal((await syncRepository(env, me, { force: true })).error, null);
  const newer = JSON.parse(CANONICAL);
  newer.character.display = "Newer";
  gh.head = SHA(2);
  gh.files[gh.head] = JSON.stringify(newer);
  gh.manifest = JSON.stringify({ ...manifest, mainRoom: true });
  gh.room = JSON.stringify({ format: 1, room: "HQ-13", layouts: [{ name: "Gallery", interior: "room-data.json" }] });
  const reply = await saving(env, me, { handle: me.login, base: DIGEST, character: JSON.parse(CANONICAL) });
  assert.equal(reply.status, 409);
  assert.match((await reply.json()).error, /claim your door/);
  assert.deepEqual(gh.writes, []);
  assert.ok(!gh.calls.some(url => url.endsWith("/room-data.json")));
});

test("regression: a permanent door follows the first body and Gallery in a replacement repository", async t => {
  const s = setup(t), { env, gh, me, DB } = s;
  withApp(t, s);
  Object.assign(env, { ENVIRONMENT: "staging", PERSONAL_BEDROOMS: "1", PERSONAL_ROOM_ART: "1" });
  env.ROOM.getByName = () => ({ refreshBedrooms: async () => {}, charactersPublished: async () => {} });
  const home = { format: 1, room: "HQ-13" };
  Object.assign(gh, { name: "ooga", folder: "character", room: JSON.stringify(home),
    manifest: JSON.stringify({ standard: 2, characters: [me.login], mainRoom: true }) });
  const sync = () => syncRepository(env, me, { force: true });
  assert.equal((await sync()).error, null);
  gh.art = JSON.stringify(galleryData());
  gh.room = JSON.stringify({ ...home, layouts: [{ name: "Old", interior: "room-data.json" }, { name: "Study" }] });
  assert.equal((await sync()).error, null);
  const slots = () => JSON.parse(DB.raw.prepare("SELECT designs FROM bedroom_layouts").get().designs).slots;
  assert.ok(slots()[1].art);
  DB.raw.exec("INSERT INTO bedroom_lighting VALUES (100, 2, 1, 1)");
  gh.exists = false;
  await sync();
  assert.equal(DB.raw.prepare("SELECT repo_id FROM main_room_claims").get().repo_id, null);
  assert.deepEqual(slots().map(s => s.name), ["Home", "Study"]);
  assert.equal(DB.raw.prepare("SELECT slot FROM bedroom_lighting").get().slot, 1);
  gh.exists = true;
  const newer = JSON.parse(CANONICAL);
  newer.character.display = "Newer";
  gh.head = SHA(2);
  gh.files[gh.head] = JSON.stringify(newer);
  gh.art = JSON.stringify(galleryData());
  gh.room = JSON.stringify({ ...home, layouts: [{ name: "Study", interior: "room-data.json" }] });
  assert.match((await sync()).error, /free layout slot/);
  assert.deepEqual(slots().map(s => s.name), ["Home", "Study"]);
  const receipt = () => DB.raw.prepare("SELECT head, check_count, error FROM character_repos").get();
  const conflict = receipt();
  assert.equal(conflict.head, gh.head);
  assert.equal((await syncRepository(env, me)).error, conflict.error);
  assert.deepEqual(receipt(), conflict);
  gh.room = JSON.stringify({ ...home, layouts: [{ name: "Gallery", interior: "room-data.json" }] });
  assert.equal((await sync()).error, null);
  assert.notEqual(DB.raw.prepare("SELECT digest FROM character_published").get().digest, DIGEST);
  assert.deepEqual(slots().map(s => s.name), ["Home", "Study", "Gallery"]);
  assert.equal(slots().filter(s => s.art).length, 1);
  gh.room = JSON.stringify(home);
  assert.equal((await sync()).error, null);
  assert.deepEqual(slots().map(s => s.name), ["Home", "Study"]);
  const reply = await saving(env, me, { handle: me.login, base: null, character: JSON.parse(CANONICAL) });
  assert.equal(reply.status, 409);
  assert.deepEqual(gh.writes, []);
});

test("regression: Studio rechecks the same refused head after the interior pilot opens", async t => {
  const s = setup(t), { env, gh, me, DB } = s;
  withApp(t, s);
  Object.assign(env, { ENVIRONMENT: "staging", PERSONAL_BEDROOMS: "1" });
  env.ROOM.getByName = () => ({ refreshBedrooms: async () => {}, charactersPublished: async () => {} });
  const home = { format: 1, room: "HQ-13" };
  Object.assign(gh, { name: "ooga", folder: "character", room: JSON.stringify(home),
    manifest: JSON.stringify({ standard: 2, characters: [me.login], mainRoom: true }) });
  assert.equal((await syncRepository(env, me, { force: true })).error, null);
  const newer = JSON.parse(CANONICAL);
  newer.character.display = "Newer";
  gh.head = SHA(2);
  gh.files[gh.head] = JSON.stringify(newer);
  gh.art = JSON.stringify(galleryData());
  gh.room = JSON.stringify({ ...home, layouts: [{ name: "Gallery", interior: "room-data.json" }] });
  assert.match((await syncRepository(env, me, { force: true })).error, /invalid bedroom layouts/);
  assert.equal(DB.raw.prepare("SELECT head FROM character_repos").get().head, gh.head);
  env.PERSONAL_ROOM_ART = "1";
  const inner = globalThis.fetch;
  let fail = true;
  globalThis.fetch = async (url, init) => {
    if (fail && String(url).startsWith("https://raw.githubusercontent.com/") && String(url).endsWith("/ooga.json")) {
      fail = false;
      return new Response("", { status: 503 });
    }
    return inner(url, init);
  };
  const interrupted = await saving(env, me, { handle: me.login, base: DIGEST, character: JSON.parse(CANONICAL) });
  assert.equal(fail, false);
  assert.equal(interrupted.status, 409);
  assert.deepEqual(gh.writes, []);
  DB.raw.exec("UPDATE character_repos SET saved_at = 0");
  const reply = await saving(env, me, { handle: me.login, base: DIGEST, character: JSON.parse(CANONICAL) });
  assert.equal(reply.status, 409);
  assert.notEqual(DB.raw.prepare("SELECT digest FROM character_published").get().digest, DIGEST);
  assert.deepEqual(gh.writes, []);
});

test("regression: a valid room still allows Studio to repair a malformed character file", async t => {
  const s = setup(t), { env, gh, me } = s;
  withApp(t, s);
  Object.assign(env, { ENVIRONMENT: "staging", PERSONAL_BEDROOMS: "1" });
  env.ROOM.getByName = () => ({ refreshBedrooms: async () => {}, charactersPublished: async () => {} });
  Object.assign(gh, { name: "ooga", folder: "character", room: JSON.stringify({ format: 1, room: "HQ-13" }),
    manifest: JSON.stringify({ standard: 2, characters: [me.login], mainRoom: true }) });
  gh.files[gh.head] = "invalid";
  assert.ok((await syncRepository(env, me, { force: true })).error);
  const reply = await saving(env, me, { handle: me.login, base: null, character: JSON.parse(CANONICAL) });
  assert.equal(reply.status, 200);
  assert.equal(gh.writes.length, 1);
});

test("full bedroom feed keeps old 39-door tabs readable and v2 shows all 42", async t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  const {roomKeys} = await import("../src/main-room.js");
  DB.raw.exec("DELETE FROM bedroom_legacy");
  for (const [i,key] of roomKeys.entries()) {
    DB.raw.prepare("INSERT INTO players(id,login,created_at,last_login_at) VALUES (?,?,1,1)").run(5000+i,"resident"+i);
    DB.raw.prepare("INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES (?,?,1)").run(5000+i,6000+i);
    DB.raw.prepare("INSERT INTO main_room_claims VALUES (?,?,?,?)").run(key,5000+i,6000+i,JSON.stringify({format:1,room:key}));
  }
  const env={DB,CHARACTER_REPOS:"1",BEDROOM_EDITOR:"1",SITE_ORIGIN:"https://site.test"};
  const feed=async suffix=>{const url=new URL("/api/characters/published?rooms=1"+suffix,env.SITE_ORIGIN);return (await handleCharacterRepos(new Request(url),env,url)).json();};
  assert.equal((await feed("")).rooms.length,39);
  assert.equal((await feed("&unified=1")).rooms.length,42);
});
