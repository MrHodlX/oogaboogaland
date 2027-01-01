// Drive the real Worker router with temporary sessions, publications and storage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { memoryD1 } from "./cloudflare-host.mjs";
import { routeFixture } from "./routes.mjs";
import { createSession, deletePlayer, upsertPlayerFromGitHub } from "../src/db.js";
import { sha256Hex } from "../src/crypto.js";
import { changeRoom, publishRoom } from "../src/main-room.js";
import { editLayout, ownerLayouts, parseDesigns, provision, publication } from "../src/bedroom-layouts.js";
import { commit } from "../src/bedroom-moves.js";
import { creationInventory } from "../src/ooga-plus-inventory.js";
import { withCompanion } from "../src/ooga-plus-pets.js";
import { getSessionFromRequest } from "../src/http.js";
import { appearances } from "../src/appearance-revisions.js";
import { landAppearance } from "../src/land-travel.js";
import { bindTerm, recordTermEvent } from "../src/ooga-plus.js";
import { handleApi } from "../src/api.js";
import { equipmentHats } from "../src/equipment-hats.js";
import { parseOutfits } from "../src/repository-outfits.js";

const owner = 851, guest = 852, path = "/api/me/designs", login = "testdesk";
const fixture = async t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url)), sql = DB.raw;
  t.after(() => sql.close());
  const env = { DB, SITE_ORIGIN: "http://localhost:8787", ENVIRONMENT: "local",
    OOGA_PLUS_LIBRARY: "1", DESIGN_LIBRARY: { version: 1, bytes: 16 * 1024 * 1024 },
    BEDROOM_EDITOR: "1", BEDROOM_PRIVACY: "1", BEDROOM_ACCESS: "1", BEDROOM_INTERIORS: "1", PERSONAL_ROOM_ART: "1",
    OPEN_JOINING: "1", CHARACTER_REPOS: "1", OOGATRON: { fetch: async () => new Response(null, { status: 503 }) } };
  const { worker } = routeFixture();
  const tokens = {};
  for (const id of [owner, guest]) {
    await upsertPlayerFromGitHub(DB, { id, login: id === owner ? login : "otherguest" });
    tokens[id] = await createSession(DB, id, "fixture");
  }
  const request = (data, id = owner, headers = {}, endpoint = path, method = data ? "POST" : "GET") => worker.fetch(new Request(env.SITE_ORIGIN + endpoint, {
    method, body: data ? JSON.stringify(data) : undefined,
    headers: { origin: env.SITE_ORIGIN, "x-obl-player": String(id), cookie: "obl_session=" + tokens[id], ...headers }
  }), env);
  const call = async (data, status = 200, id = owner) => {
    const response = await request(data, id);
    assert.equal(response.status, status, JSON.stringify(data));
    assert.equal(response.headers.get("cache-control"), "no-store");
    return response.json();
  };
  const outfits = Array.from({ length: 12 }, (_, i) => ({ name: "Look " + i, selection: null, size: 100, wardrobe: null }));
  sql.prepare("INSERT INTO character_repos(player_id, repo_id, outfits, sync_id) VALUES (?, 101, ?, 'sync')")
    .run(owner, JSON.stringify(outfits));
  sql.prepare("INSERT INTO character_published(handle, player_id, digest, body, commit_sha, data, published_at) VALUES (?, ?, ?, 'base', 'head', x'', 1)")
    .run(login, owner, "a".repeat(64));
  const save = (list, index = 0) => ({ action: "import", version: list.version, source: list.sources[index].key });
  return { env, DB, sql, request, call, save, token: tokens[owner] };
};

test("contract: the disabled Worker runs before migration and on rollback without reading the library", async t => {
  const { env, sql, token, call, save } = await fixture(t);
  const url = new URL(path, env.SITE_ORIGIN);
  const list = () => handleApi(new Request(url, { headers: { origin: env.SITE_ORIGIN,
    "x-obl-player": String(owner), cookie: "obl_session=" + token } }), env, url);
  sql.exec("DROP TABLE ooga_design_parts; DROP TABLE ooga_designs; DROP TABLE ooga_libraries");
  delete env.OOGA_PLUS_LIBRARY;
  assert.equal((await list()).status, 404);
  env.OOGA_PLUS_LIBRARY = "1";
  assert.equal((await list()).status, 503);
  sql.exec(readFileSync(new URL("../migrations/0062_ooga_designs.sql", import.meta.url), "utf8"));
  const before = await (await list()).json();
  assert.equal(before.items.length, 0);
  assert.equal(sql.prepare("SELECT count(*) n FROM ooga_libraries").get().n, 0);
  const imported = await call(save(before));
  delete env.OOGA_PLUS_LIBRARY;
  assert.equal((await list()).status, 404);
  env.OOGA_PLUS_LIBRARY = "1";
  assert.equal((await (await list()).json()).items[0].id, imported.id);
});

test("contract: a private primary never equips a preset, changes the repository or exposes the library to a visitor", async t => {
  const { env, sql, request, call, save } = await fixture(t);
  delete env.OOGA_PLUS_LIBRARY;
  await call(null, 404);
  env.OOGA_PLUS_LIBRARY = "1";
  await call(null, 401, 0);
  assert.equal((await request(null, guest, { "x-obl-player": String(owner) })).status, 409);
  assert.equal((await request(null, owner, { origin: "https://other.invalid" })).status, 403);
  const list = await call();
  assert.equal(list.sources.length, 12);
  assert.equal(list.version, null);
  await call({ ...save(list), owner: guest, data: "upload" }, 400);
  await call(save(list), 409, guest);
  const imported = await call(save(list)), op = { ...imported, action: "select" };
  const selected = await call(op);
  await call(op, 409);
  assert.equal((await call()).items[0].primary, true);
  assert.deepEqual((await call(null, 200, guest)).items, []);
  await call({ action: "export", id: selected.id, version: null }, 404, guest);
  const preview = await call({ ...selected, action: "preview" });
  assert.equal(preview.name, "Look 0");
  const file = await request({ ...selected, action: "export" });
  assert.match(file.headers.get("content-disposition"), /^attachment/);
  assert.deepEqual(await file.json(), preview);
  assert.equal(sql.prepare("SELECT count(*) n FROM player_equipment").get().n, 0);
  assert.equal(JSON.parse(sql.prepare("SELECT outfits FROM character_repos").get().outfits).length, 12);
  assert.equal((await request(null, guest, {}, "/api/me/designs/" + imported.id)).status, 404);
  assert.equal((await request({ action: "import", source: "x".repeat(2048), version: selected.version })).status, 413);
  env.CHARACTER_READ_LIMITER = { limit: async () => ({ success: false }) };
  await call(null, 429);
  delete env.OOGA_PLUS_LIBRARY;
  await call({ ...selected, action: "preview" }, 404);
});

test("regression: deleting or reordering identical looks keeps a named primary available and counted once", async t => {
  const { env, sql, call, save } = await fixture(t);
  env.DESIGN_LIBRARY.team = async () => true;
  const list = await call(), imported = await call(save(list, 1));
  let selected = await call({ ...imported, action: "select" });
  const looks = JSON.parse(sql.prepare("SELECT outfits FROM character_repos").get().outfits).slice(1);
  const update = sql.prepare("UPDATE character_repos SET outfits = ?");
  for (const outfits of [looks, [...looks].reverse()]) {
    update.run(JSON.stringify(outfits));
    const current = await call(), index = current.sources.findIndex(s => s.name === "Look 1");
    assert.equal(current.sources[index].key, list.sources[1].key);
    assert.deepEqual(current.items.map(i => [i.name, i.available, i.primary]), [["Look 1", true, true]]);
    assert.deepEqual(await call({ ...selected, action: "preview" }), looks[0]);
    await call(save(current, index), 409);
    selected = await call({ ...selected, action: "select" });
  }
  update.run(JSON.stringify([{ ...looks[0], size: 105 }, ...looks.slice(1)]));
  assert.equal((await call()).items[0].available, false);
  await call({ ...selected, action: "select" }, 409);
});

test("rule: concurrent imports share one version and both limits, including replacements and stale deletes", async t => {
  const { env, sql, call, save, request } = await fixture(t);
  const first = await call();
  const race = await Promise.all([request(save(first)), request(save(first, 1))]);
  assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
  const one = await call(), index = one.items[0].name === "Look 0" ? 1 : 0;
  assert.equal(one.items.length, 1);
  await call(save(one, index), 409);
  const selected = await call({ action: "select", id: one.items[0].id, version: one.version });
  env.DESIGN_LIBRARY.team = async id => id === owner;
  env.DESIGN_LIBRARY.bytes = one.items[0].bytes;
  await call(save(await call(), index), 409);
  const replacement = await call({ ...save(await call(), index), replace: selected.id });
  await call({ ...selected, action: "delete" }, 409);
  assert.equal((await call()).items[0].primary, true);
  assert.equal(sql.prepare("SELECT count(*) n FROM ooga_design_parts").get().n, 1);
  env.DESIGN_LIBRARY.bytes = 1024;
  for (let i = 2; i < 6; i++) await call(save(await call(), i));
  const full = await call();
  assert.equal(full.items.length, 5);
  await call(save(full, 6), 409);
  env.DESIGN_LIBRARY.team = async () => false;
  const next = full.items.find(item => item.id !== replacement.id);
  await call({ action: "select", id: next.id, version: full.version }, 409);
  await call({ action: "export", id: next.id, version: full.version });
  await call({ action: "delete", id: next.id, version: full.version });
  assert.equal((await call()).items.length, 4);
});

test("contract: saved outfits pin equipment and the owner's revisions, retain originals and respect a change of plan", async t => {
  const { env, sql, call, request, save } = await fixture(t);
  const head = "a".repeat(40), item = "johnstackton21m-helmet";
  const originals = JSON.parse(sql.prepare("SELECT outfits FROM character_repos").get().outfits);
  originals[0].selection = { item, version: equipmentHats.current(item) };
  const update = sql.prepare("UPDATE character_repos SET head = ?, outfits = ?");
  update.run(head, JSON.stringify(originals.slice(0, 1)));
  env.OOGA_PLUS_BODIES = env.OOGA_PLUS_PETS = "1";
  assert.equal((await call()).presets, undefined);
  env.OOGA_PLUS_OUTFITS = "1";
  const repo = async () => (await (await request(null, owner, {}, "/api/characters/repo")).json());
  assert.equal((await repo()).savedOutfits, true);
  const one = await call();
  assert.deepEqual(one.presets, { head, limit: 1 });
  const imported = await call(save(one));
  const tryOn = { ...imported, action: "tryOutfit", head, revision: 0 };
  assert.deepEqual(await call(tryOn), originals[0]);
  await call({ ...tryOn, revision: 1 }, 409);
  await call({ ...tryOn, head: "invalid" }, 400);
  await call({ ...tryOn, version: null }, 404, guest);
  update.run(head, JSON.stringify(originals));
  assert.equal((await call()).sources.length, 12);
  await call(save(await call(), 1), 409);
  env.DESIGN_LIBRARY.team = async id => id === owner;
  for (let i = 1; i < 5; i++) await call(save(await call(), i));
  await call(tryOn, 409);
  const list = await call();
  assert.equal(list.sources.filter(row => row.saved).length, 5);
  assert.equal(list.items.filter(row => row.selectable).length, 5);
  await call(save(list, 5), 409);
  const { version } = await call({ action: "select", id: imported.id, version: list.version });
  const current = { ...tryOn, version };
  for (const row of list.items)
    assert.deepEqual(await call({ ...current, id: row.id }), originals.find(o => o.name === row.name));
  assert.deepEqual((await repo()).outfits, originals);
  env.DESIGN_LIBRARY.team = async () => false;
  assert.deepEqual((await call()).items.filter(row => row.selectable).map(row => row.id), [current.id]);
  const spare = list.items.find(row => row.id !== current.id);
  await call({ ...current, id: spare.id }, 409);
  await call({ action: "preview", id: spare.id, version }, 409);
  assert.equal((await call({ action: "export", id: spare.id, version })).name, spare.name);
  env.DESIGN_LIBRARY.team = async () => null;
  await call(current, 503);
  assert.equal((await call()).presets.limit, 0);
  env.DESIGN_LIBRARY.team = async () => true;
  const next = "b".repeat(40);
  update.run(next, JSON.stringify(originals));
  await call(current, 409);
  const retired = structuredClone(originals);
  retired[0].selection.version = "0".repeat(64);
  assert.throws(() => parseOutfits(JSON.stringify({ format: 1, outfits: retired })), /hat/);
  update.run(next, JSON.stringify(retired));
  const remaining = await call();
  assert.equal(remaining.sources.length, 11);
  assert.equal(remaining.items.filter(row => row.selectable).length, 4);
  await call({ ...current, head: next }, 409);
  assert.deepEqual(await call({ action: "export", id: current.id, version }), originals[0]);
  assert.equal(sql.prepare("SELECT count(*) n FROM player_equipment").get().n, 0);
  delete env.OOGA_PLUS_OUTFITS;
  await call(current, 400);
  assert.equal((await repo()).savedOutfits, undefined);
});

test("rule: two paid requests cannot spend the same byte allowance or use a stale source receipt", async t => {
  const { env, sql, call, save, request } = await fixture(t);
  env.DESIGN_LIBRARY.team = async () => true;
  const first = await call();
  const old = save(first);
  sql.exec("UPDATE character_repos SET outfits = json_set(outfits, '$[0].name', 'Changed')");
  await call(old, 409);
  const list = await call(), bytes = JSON.parse(sql.prepare("SELECT outfits FROM character_repos").get().outfits);
  env.DESIGN_LIBRARY.bytes = Buffer.byteLength(JSON.stringify(bytes[1]));
  const attempts = await Promise.all([request(save(list, 1)), request(save(list, 2))]);
  assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409]);
  const one = await call();
  assert.equal(one.items.length, 1);
  assert.equal(one.items[0].bytes, env.DESIGN_LIBRARY.bytes);
  await call(save(one, 3), 409);
  const removed = await call({ action: "delete", id: one.items[0].id, version: one.version });
  assert.equal((await call()).version, removed.version);
  await call(save(list, 3), 409);
});

test("rule: a validated bucket bake has separate body and pet choices, and a hold prevents restoration", async t => {
  const { env, DB, sql, call, save } = await fixture(t);
  const bake = JSON.parse(readFileSync(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url), "utf8"));
  bake.character = { ...bake.character, handle: login };
  delete bake.character.github;
  delete bake.character.display;
  const text = JSON.stringify(bake), digest = await sha256Hex(text), data = gzipSync(text);
  sql.prepare("UPDATE character_published SET digest = ?").run(digest);
  env.CHARACTERS = { get: async key => {
    assert.equal(key, "published/" + digest + ".json.gz");
    return { body: new Blob([data]).stream() };
  } };
  const source = await call();
  assert.deepEqual(source.sources.slice(0, 2).map(c => c.kind), ["oogas", "pets"]);
  const body = await call(save(source));
  assert.equal(JSON.stringify(await call({ ...body, action: "preview" })), text);
  const pet = await call(save(await call(), 1));
  assert.equal((await call()).items.length, 2);
  const [{ revision }] = await appearances(DB, "character", login);
  bake.character.display = login;
  const newer = JSON.stringify(bake);
  sql.prepare("UPDATE character_published SET digest = ?, data = ?").run(await sha256Hex(newer), gzipSync(newer));
  env.DESIGN_LIBRARY.team = async id => id === owner;
  const added = await call(save(await call()));
  const back = await call({ action: "select", version: added.version, id: body.id });
  assert.equal(JSON.stringify(await call({ ...back, action: "preview" })), text);
  sql.prepare("INSERT INTO appearance_quarantine(revision, player_id, kind, subject, created_at) VALUES (?, ?, 'character', ?, 1)")
    .run(revision, owner, login);
  for (const action of ["preview", "select", "export"]) await call({ ...back, action, id: pet.id }, 409);
  assert.deepEqual((await call()).items.filter(item => item.available).map(item => item.id), [added.id]);
  await call({ ...back, action: "delete", id: pet.id });
  assert.equal(sql.prepare("SELECT count(*) n FROM ooga_design_parts WHERE design = ?").get(pet.id).n, 0);
  await deletePlayer(DB, owner);
  for (const table of ["ooga_libraries", "ooga_designs", "ooga_design_parts"])
    assert.equal(sql.prepare("SELECT count(*) n FROM " + table).get().n, 0);
});

test("rule: a source withdrawn or transferred during a save leaves no orphan and cannot retarget a primary", async t => {
  const { DB, env, sql, call, save } = await fixture(t);
  const base = { format: 1, room: "HQ-22", palette: "lagoon", lighting: "amber", furniture: "console",
    art: "orchard", rug: "diamond", shelf: ["books", "apple", "plant"], welcome: "Home" };
  const { primary, alternatives } = parseDesigns(JSON.stringify({ ...base, layouts: [{ name: "Library", palette: "cedar" }] }));
  await DB.batch([...publishRoom(DB, owner, 101, primary, null, "sync"), ...provision(DB, owner, 101, primary, alternatives, "sync")]);
  const list = await call(), rooms = list.sources.filter(row => row.kind === "rooms");
  assert.deepEqual(rooms.map(row => row.name), ["Library"]);
  const imported = await call({ action: "import", source: rooms[0].key, version: list.version });
  const selected = await call({ ...imported, action: "select" });
  assert.equal(JSON.parse(sql.prepare("SELECT layout FROM main_room_claims").get().layout).palette, "lagoon");
  await DB.batch(await publication(DB, owner, 101, base.room, base, "sync", [
    { ...alternatives[0], base: { ...alternatives[0].base, palette: "midnight" } }
  ]));
  await call({ ...selected, action: "select" }, 409);
  env.DESIGN_LIBRARY.team = async () => {
    sql.exec("UPDATE character_repos SET repo_id = NULL, outfits = NULL");
    return true;
  };
  await call(save(await call()), 409);
  assert.equal(sql.prepare("SELECT count(*) n FROM ooga_designs").get().n, 1);
  sql.prepare("INSERT INTO character_repos(player_id, repo_id) VALUES (?, 101)").run(guest);
  assert.deepEqual((await call(null, 200, guest)).items, []);
  assert.equal((await call()).items[0].available, false);
  await call({ ...selected, action: "preview" }, 409);
  assert.equal((await call({ ...selected, action: "export" })).palette, "cedar");
  await call({ ...selected, action: "delete" });
  assert.equal(sql.prepare("SELECT count(*) n FROM ooga_design_parts").get().n, 0);
});

const studio = async t => {
  const f = await fixture(t), { env, sql, call, save, request } = f;
  const cache = globalThis.caches;
  globalThis.caches = { default: { match: async () => null, put: async () => {}, delete: async () => true } };
  t.after(() => { globalThis.caches = cache; });
  const model = JSON.parse(readFileSync(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url), "utf8"));
  model.character.handle = login;
  delete model.character.github;
  delete model.character.display;
  const publish = async data => {
    const text = JSON.stringify(data), digest = await sha256Hex(text);
    sql.prepare("UPDATE character_published SET digest = ?, body = ?, data = ? WHERE player_id = ?").run(digest, data.body, gzipSync(text), owner);
    return digest;
  };
  const old = await publish(model);
  const before = await call();
  assert.equal(before.bodies, undefined);
  const named = { ...save(before), label: "Winter" };
  await call(named, 400);
  env.OOGA_PLUS_BODIES = "1";
  for (const label of ["", " ", "<img>", "ab\ncd", "x".repeat(33)]) await call({ ...named, label }, 400);
  const copy = await call(named);
  model.character.look.skin = "#224466";
  const current = await publish(model);
  const op = async (id = copy.id, action = "wearBody") => {
    const { version, bodies } = await call();
    return { version, action, id, receipt: bodies.receipt };
  };
  const feed = "/api/characters/published";
  const visitor = async suffix => request(null, guest, {}, feed + suffix);
  const visible = async digest => {
    const list = await (await visitor("?handles=testdesk&revisions=1&movements=1")).json();
    assert.equal(list.characters.length, 1);
    assert.equal(list.characters[0].digest, digest);
    assert.ok(!JSON.stringify(list).includes("Winter"));
    assert.ok(!JSON.stringify(list).includes(copy.id));
  };
  return { ...f, copy, old, current, op, visible, model, publish, visitor };
};

test("playthrough: Studio fits privately, publishes one selected body to visitors and restores the source after expiry", async t => {
  const { DB, sql, env, call, copy, old, current, op, visible, visitor, request, model, publish } = await studio(t);
  const status = async () => (await (await request(null, owner, {}, "/api/characters/repo")).json()).characters[0];
  const list = await call();
  assert.equal(list.bodies.list[1].label, "Winter");
  assert.equal(list.bodies.list[1].available, false);
  await call(await op(), 409);
  await visible(current);
  env.DESIGN_LIBRARY.team = async id => id === owner;
  const attempt = await op();
  await call(attempt, 409, guest);
  const preview = await call({ ...attempt, action: "tryBody" });
  assert.equal(await sha256Hex(JSON.stringify(preview.model)), old);
  assert.equal((await visitor("/json/" + old)).status, 404);
  await visible(current);
  await call(attempt);
  await call(attempt, 409);
  await visible(old);
  assert.equal((await visitor("/json/" + current)).status, 404);
  assert.equal(await sha256Hex(await (await visitor("/json/" + old)).text()), old);
  assert.equal((await visitor("/pack/" + old)).status, 200);
  // A full encounter batch must still resolve exactly one row for this
  // handle. No library lookup per spectator and no additional identities.
  const crowd = [login];
  for (let i = 1; i < 40; i++) {
    const handle = "other" + i, id = 1000 + i;
    crowd.push(handle);
    sql.prepare("INSERT INTO players(id,login,created_at,last_login_at) VALUES (?,?,1,1)").run(id, handle);
    sql.prepare("INSERT INTO character_published(handle,player_id,digest,body,commit_sha,data,published_at) VALUES (?,?,?,'hero-1','head',x'',1)")
      .run(handle, id, await sha256Hex(handle));
  }
  const full = await (await visitor("?handles=" + crowd.join(",") + "&revisions=1")).json();
  assert.equal(full.characters.length, crowd.length);
  assert.deepEqual(full.characters.filter(row => row.handle === login).map(row => row.digest), [old]);
  const again = await call();
  assert.equal((await status()).worn, old);
  assert.equal(again.bodies.list.find(row => row.active).id, copy.id);
  assert.equal(again.bodies.source, list.bodies.source);
  assert.equal(sql.prepare("SELECT digest FROM character_published WHERE player_id = ?").get(owner).digest, current);
  const [shown, prior] = await appearances(DB, "character", login, env);
  assert.equal(shown.digest, old);
  assert.equal(prior.digest, current);
  sql.prepare("INSERT INTO appearance_quarantine VALUES (?, ?, 'character', ?, ?, 1)").run(shown.revision, owner, login, prior.revision);
  await visible(current);
  assert.equal((await call()).bodies.list.find(row => row.active).available, false);
  assert.equal((await visitor("/json/" + old)).status, 404);
  sql.exec("DELETE FROM appearance_quarantine");
  await visible(old);
  env.DESIGN_LIBRARY.team = async () => false;
  await call(await op(null));
  await visible(current);
  assert.equal((await status()).returned, true);
  await call(await op(), 409);
  assert.equal((await visitor("/json/" + old)).status, 404);
  model.character.look.skin = "#774422";
  await publish(model);
  assert.equal((await status()).returned, undefined);
});

test("rule: a movement change or pet book withdrawal returns the linked body without announcing a new pet", async t => {
  const { sql, env, call, op, current, visible, request } = await studio(t);
  env.DESIGN_LIBRARY.team = async id => id === owner;
  const checkReturn = async () => {
    const status = await (await request(null, owner, {}, "/api/characters/repo")).json();
    assert.equal(status.characters[0].worn, undefined);
    assert.equal(status.characters[0].returned, true);
    await visible(current);
  };
  await call(await op());
  sql.exec(`UPDATE character_published SET movements = '{"format":1}'`);
  await checkReturn();
  sql.exec(`UPDATE character_published SET movements = NULL, pets = '{"format":1,"active":"original","sizes":{"original":85}}'`);
  await call(await op());
  sql.exec("UPDATE character_published SET pets = NULL");
  assert.equal(sql.prepare("SELECT count(*) AS n FROM appearance_previous WHERE kind = 'character'").get().n, 0);
  await checkReturn();
});

test("rule: uncached cast reads spend a request and only committed Studio switches spend a publication", async t => {
  const { sql, env, call, op, current, old, visitor, visible } = await studio(t);
  let reads = 0;
  env.CHARACTER_READ_LIMITER = { limit: async () => { reads++; return { success: false }; } };
  for (const suffix of ["", "?revisions=1", "?movements=1"]) assert.equal((await visitor(suffix)).status, 429);
  assert.equal(reads, 3);
  delete env.CHARACTER_READ_LIMITER;
  env.DESIGN_LIBRARY.team = async () => true;
  const wear = await op(), preview = { ...wear, action: "tryBody" };
  const count = () => sql.prepare("SELECT publish_count FROM character_repos WHERE player_id = ?").get(owner).publish_count;
  // A pause starting after the first read must win the transaction.
  env.DESIGN_LIBRARY.team = async () => {
    sql.exec("INSERT OR IGNORE INTO island_pauses VALUES ('publishing',1,1)");
    return true;
  };
  assert.equal((await call(wear, 409)).error, "paused");
  await call(preview);
  assert.equal(count(), 0);
  await visible(current);
  env.DESIGN_LIBRARY.team = async () => true;
  sql.exec("DELETE FROM island_pauses; UPDATE character_repos SET publish_day = unixepoch()/86400, publish_count = 19");
  await call(preview);
  await call(wear);
  await call(wear, 409);
  assert.equal(count(), 20);
  const back = await op(null);
  await call({ ...back, action: "tryBody" });
  assert.equal((await call(back, 409)).error, "daily limit");
  await visible(old);
  assert.equal(count(), 20);
  sql.exec("UPDATE character_repos SET publish_day = publish_day - 1");
  await call(back);
  assert.equal(count(), 1);
  await visible(current);
});

test("rule: stale fittings, changed ownership, damaged bytes and holds keep the last valid Ooga", async t => {
  const { sql, env, call, op, old, current, visible, copy, model, publish } = await studio(t);
  env.DESIGN_LIBRARY.team = async () => true;
  const fitting = await op();
  sql.prepare("INSERT INTO player_equipment(player_id, revision, updated_at, wardrobe) VALUES (?, 1, 1, ?)")
    .run(owner, JSON.stringify({ pet: { item: "custom", version: null, size: 90 } }));
  await call(fitting, 409);
  const parts = sql.prepare("SELECT part, data FROM ooga_design_parts WHERE design = ? ORDER BY part").all(copy.id);
  // Even internally consistent bytes must still pass today's model and
  // identity checks. Neither a changed profile nor an unsafe rig can win.
  for (const change of [data => { data.character.display = "Changed"; },
    data => { data.nodes[0].position[0] = 200; }, data => { delete data.parts.dog; }]) {
    const data = structuredClone(model);
    change(data);
    const text = JSON.stringify(data), bytes = Buffer.from(text);
    sql.prepare("UPDATE ooga_designs SET bytes = ?, digest = ? WHERE id = ?").run(bytes.length, await sha256Hex(text), copy.id);
    for (const { part } of parts) sql.prepare("UPDATE ooga_design_parts SET data = ? WHERE design = ? AND part = ?")
      .run(bytes.subarray(part * 262144, (part + 1) * 262144), copy.id, part);
    await call(await op(), 409);
  }
  sql.prepare("UPDATE ooga_designs SET bytes = ?, digest = ? WHERE id = ?")
    .run(parts.reduce((n, part) => n + part.data.length, 0), old, copy.id);
  sql.prepare("UPDATE ooga_design_parts SET data = x'01' WHERE design = ?").run(copy.id);
  await call(await op(), 409);
  for (const part of parts) sql.prepare("UPDATE ooga_design_parts SET data = ? WHERE design = ? AND part = ?").run(part.data, copy.id, part.part);
  sql.exec("INSERT INTO appearance_quarantine(revision,player_id,kind,subject,created_at) SELECT revision,player_id,'character',name,1 FROM ooga_designs");
  await call(await op(), 409);
  sql.exec("DELETE FROM appearance_quarantine");
  const ready = await op();
  env.DESIGN_LIBRARY.team = async () => { sql.exec("UPDATE player_equipment SET revision = revision + 1"); return true; };
  await call(ready, 409);
  await visible(current);
  env.DESIGN_LIBRARY.team = async () => true;
  await call(await op());
  await visible(old);
  model.character.look.skin = "#446688";
  const newest = await publish(model);
  await visible(newest);
  assert.equal(sql.prepare("SELECT digest FROM appearance_previous WHERE kind = 'character'").get().digest, old);
  const stale = await op();
  sql.exec("UPDATE character_repos SET repo_id = 202");
  await call(stale, 409);
  await visible(newest);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM ooga_body_worn").get().n, 0);
});

const petMesh = model => model.geometries[model.nodes[model.parts.dog].geometry];
test("regression: the fitted pet takes both colourways and leaves both replaced meshes behind", () => {
  const file = JSON.parse(readFileSync(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url)));
  const paint = (model, name) => {
    const pet = model.nodes[model.parts.dog].geometry, face = model.build.headOpen;
    model.geometries[pet].colors = name;
    const twin = model.geometries.push({ ...model.geometries[pet], colors: name + " alt" }) - 1;
    const other = model.geometries.push({ ...model.geometries[face], colors: name + " face" }) - 1;
    model.build.tint = [[face, other], [other, face], [pet, twin], [twin, pet]];
  };
  const donor = structuredClone(file);
  paint(file, "old");
  paint(donor, "new");
  const fit = withCompanion(file, donor);
  const pairs = new Map(fit.build.tint), pet = fit.nodes[fit.parts.dog].geometry;
  assert.equal(petMesh(fit).colors, "new");
  assert.equal(fit.geometries[pairs.get(pet)].colors, "new alt");
  assert.equal(pairs.get(pairs.get(pet)), pet);
  assert.equal(fit.geometries[pairs.get(fit.build.headOpen)].colors, "old face");
  assert.ok(!fit.geometries.some(g => ["old", "old alt", "new face"].includes(g.colors)));
});

const petStudio = async t => {
  const f = await studio(t), { env, model, sql, call, publish } = f;
  const before = await call();
  assert.equal(before.pets, undefined);
  await call({ action: "wearPet", id: null, version: before.version, receipt: before.bodies.receipt }, 400);
  env.OOGA_PLUS_PETS = "1";
  const savePet = async (label, status = 200) => {
    const { version, pets } = await call();
    return call({ version, action: "import", source: pets.source, label }, status);
  };
  const recolor = async () => {
    const mesh = petMesh(model), bytes = Buffer.from(mesh.colors, "base64");
    bytes[0]++;
    mesh.colors = bytes.toString("base64");
    return publish(model);
  };
  const pet = await savePet("Little friend");
  const original = petMesh(model).colors;
  const linked = await recolor();
  const select = async (id = pet.id, action = "wearPet") => {
    const { version, pets } = await call();
    return { id, action, version, receipt: pets.receipt };
  };
  const active = () => sql.prepare("SELECT digest, model_digest, pet_digest FROM ooga_body_worn WHERE player_id = ?").get(owner);
  return { ...f, pet, original, linked, savePet, recolor, select, active };
};

test("playthrough: Original follows its own slot across Studio body changes, a visitor read and a return after expiry", async t => {
  const { env, sql, model, call, visible, visitor, pet, op, old, current, linked, original, select, active } = await petStudio(t);
  const account = JSON.stringify({ pet: { item: "custom", version: null, size: 95 } });
  sql.prepare("INSERT INTO player_equipment(player_id,revision,updated_at,wardrobe) VALUES (?,1,1,?)").run(owner, account);
  await call(await select(), 409);
  await call(await op(), 409);
  env.DESIGN_LIBRARY.team = async id => id === owner;
  // A saved body cannot silently reintroduce its old embedded pet.
  const first = await op();
  const preview = await call({ ...first, action: "tryBody" });
  assert.equal(petMesh(preview.model).colors, petMesh(model).colors);
  await visible(linked);
  await call(first);
  await visible(preview.digest);
  assert.equal(active().model_digest, old);
  assert.equal(active().pet_digest, linked);
  const change = await select();
  await call(change, 409, guest);
  await call({ ...change, reset: true }, 400);
  await call({ ...change, id: first.id }, 409);
  const fitted = await call({ ...change, action: "tryPet" });
  assert.equal(petMesh(fitted.model).colors, original);
  assert.deepEqual(fitted.model.character, preview.model.character);
  assert.deepEqual(fitted.model.made, preview.model.made);
  await visible(preview.digest);
  await call(change);
  await call(change, 409);
  await visible(fitted.digest);
  assert.equal(active().pet_digest, current);
  const visitorModel = await (await visitor("/json/" + fitted.digest)).json();
  assert.deepEqual(visitorModel, fitted.model);
  assert.ok(!JSON.stringify(visitorModel).includes("Little friend"));
  assert.equal((await visitor("/json/" + current)).status, 404);
  assert.equal((await call()).pets.list.find(c => c.active).id, pet.id);
  await call(await op(null));
  assert.equal(active().model_digest, linked);
  assert.equal(active().pet_digest, current);
  assert.equal(sql.prepare("SELECT wardrobe FROM player_equipment WHERE player_id = ?").get(owner).wardrobe, account);
  env.DESIGN_LIBRARY.team = async () => false;
  await call(await select(null));
  assert.equal(active(), undefined);
  await visible(linked);
  await call(await select(), 409);
});

test("rule: pets have independent limits, immutable receipts, publication pauses and a safe return from a held combination", async t => {
  const { DB, env, sql, call, visible, op, select, active, savePet, recolor } = await petStudio(t);
  assert.equal((await savePet("Extra", 409)).error, "limit");
  env.DESIGN_LIBRARY.team = async id => id === owner;
  await savePet("Second");
  await recolor();
  await savePet("Third");
  const latest = await recolor();
  assert.equal((await savePet("Fourth", 409)).error, "limit");
  const list = await call();
  assert.equal(list.pets.list.filter(c => c.available).length, 3);
  const unavailable = list.pets.list.find(c => !c.available);
  await call(await select(unavailable.id), 409);
  const selected = list.pets.list.find(c => c.id && c.available);
  const wear = await select(selected.id);
  sql.exec("INSERT INTO island_pauses VALUES ('publishing',1,1)");
  assert.equal((await call(wear, 409)).error, "paused");
  sql.exec("DELETE FROM island_pauses");
  await call(wear);
  const [shown, prior] = await appearances(DB, "character", login, env);
  assert.equal(shown.digest, active().digest);
  sql.prepare("INSERT INTO appearance_quarantine VALUES (?, ?, 'character', ?, ?, 1)").run(shown.revision, owner, login, prior.revision);
  await visible(latest);
  await call(await op(), 409);
  const menu = await call();
  assert.ok(menu.bodies.list.find(c => c.reset)?.available);
  assert.ok(!menu.pets.list.some(c => c.available));
  await call({ ...await op(null), reset: true });
  await visible(latest);
  assert.equal(active(), undefined);
  await call(await select(selected.id), 409);
  sql.exec("DELETE FROM appearance_quarantine");
  await call(await select(selected.id));
  await call({ action: "delete", id: selected.id, version: (await call()).version });
  await call({ ...await op(null), reset: true });
  await visible(latest);
  assert.equal(active(), undefined);
});

test("rule: a companion cannot borrow a body joint, and a damaged pet cannot replace a working pair", async t => {
  const { sql, env, model, call, visible, publish, select, active, pet, savePet } = await petStudio(t);
  env.DESIGN_LIBRARY.team = async () => true;
  // A legacy tail reference can be a valid node in its own file but
  // cannot be carried across to a different body's head.
  model.nodes[model.parts.dog].tail = model.parts.head;
  await publish(model);
  const crossed = await savePet("Tangled");
  delete model.nodes[model.parts.dog].tail;
  await publish(model);
  await call(await select());
  const shown = active().digest;
  await call(await select(crossed.id, "tryPet"), 409);
  await call(await select(crossed.id), 409);
  await visible(shown);
  sql.prepare("UPDATE ooga_design_parts SET data = x'00' WHERE design = ?").run(pet.id);
  await call(await select(pet.id, "tryPet"), 409);
  await visible(shown);
  await call(await select(null));
  assert.equal(active(), undefined);
});

const roomsAtHome = async DB => {
  const encode = values => Buffer.from(values.buffer).toString("base64");
  const names = ["Studio", "Study"], room = "HQ-22";
  const layouts = names.map((name, i) => ({ name, interior: i ? "room-data-2.json" : "room-data.json" }));
  const { primary, alternatives } = parseDesigns(JSON.stringify({ format: 1, room, layouts }), true);
  for (const entry of alternatives) {
    const data = { format: "obl-interior-1", name: entry.name, frame: { width: 7.5, depth: 9, height: 4.25 },
      pictures: [{ width: 1, height: 1, channels: 3, pixels: "AAAA" }],
      geometries: [{ verts: encode(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])), index: encode(new Uint32Array([0, 1, 2])),
        sizes: "Aw==", colors: "AAAA", emissive: encode(new Float64Array([-1])), picture: { image: 0, rect: [0, 0, 1, 1] } }],
      nodes: [{ name: "panel", geometry: 0, place: "room", position: [3.1, 0, -1.5], rotation: [0, -Math.PI / 2, 0],
        scale: [1, 1, 1], day: 1, night: 0.3 }],
      interactions: [{ kind: "turn", id: "tv", node: "panel", at: [2, 1, -1], yaw: -.7, hint: "Turn " + entry.name }] };
    entry.art = JSON.stringify(data);
    entry.base.interior = await sha256Hex(entry.art);
  }
  await DB.batch([...publishRoom(DB, owner, 101, primary, null, "sync"), ...provision(DB, owner, 101, primary, alternatives, "sync")]);
  return { primary, alternatives, names, room };
};

test("contract: an owner can rehearse two rooms and twelve originals before any selector pilot, retry and roll back", async t => {
  const { DB, env, sql, request, call } = await studio(t);
  const { room, names, primary, alternatives } = await roomsAtHome(DB);
  delete env.OOGA_PLUS_BODIES;
  const read = async (body, status = 200, id = owner, headers = {}) => {
    const response = await request(body, id, { "x-obl-transition": "1", ...headers });
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return response.json();
  };
  const status = async () => (await (await request(null, owner, {}, "/api/characters/repo")).json());
  const original = (await status()).outfits;
  assert.equal(original.length, 12);
  assert.equal((await read()).transition, undefined);
  env.OOGA_PLUS_TRANSITIONS = "report";
  assert.equal((await status()).transitionReport, true);
  assert.equal((await call()).transition, undefined);
  const legacy = await ownerLayouts(DB, owner, true, env);
  assert.ok(!legacy.slots[2].locked);
  const before = await read(), { transition, version } = before;
  assert.equal(before.presets, undefined);
  assert.deepEqual(transition.categories.outfits, { limit: 1, total: 12, kept: ["Look 0"] });
  assert.deepEqual(transition.categories.rooms, { limit: 1, total: 2, kept: names.slice(0, 1) });
  const operation = data => ({ action: "acknowledge", version, receipt: data.transition.receipt });
  const receipt = () => sql.prepare("SELECT * FROM ooga_transition").get();
  assert.deepEqual((await read()).transition, transition);
  assert.equal(receipt(), undefined);
  await read({ ...operation(before), expanded: true }, 400);
  await read(operation(before), 409, guest);
  await read(operation(before), 409, owner, { "x-obl-player": String(guest) });
  await call(operation(before), 400);
  const exported = { action: "exportSource", source: before.sources.find(row => row.name === names[1]).key, version };
  assert.equal((await read(exported)).name, names[1]);
  await read({ ...exported, source: "f".repeat(64) }, 409);
  await read({ ...exported, version: null }, 409, guest);
  // A legacy client may still choose the second room. The new report
  // must follow it without turning on the proposed free limit.
  const selected = await editLayout(DB, owner, { action: "select", room, index: 2, version: legacy.version }, false, true, env);
  assert.equal(selected.active, 2);
  await read(operation(before), 409);
  const now = await read();
  assert.deepEqual(now.transition.categories.rooms.kept, names.slice(1));
  sql.exec("CREATE TRIGGER interrupted BEFORE INSERT ON ooga_transition BEGIN SELECT RAISE(ABORT, 'offline'); END");
  await read(operation(now), 503);
  assert.equal(receipt(), undefined);
  sql.exec("DROP TRIGGER interrupted");
  await read(operation(now));
  const first = receipt();
  assert.equal(first.receipt, now.transition.receipt);
  assert.deepEqual(await read(operation(now)), { reviewed: true });
  assert.deepEqual(receipt(), first);
  assert.equal((await read()).transition.reviewed, true);
  await DB.batch(await publication(DB, owner, 101, room, primary, "sync", alternatives));
  assert.notEqual((await ownerLayouts(DB, owner)).version, selected.version);
  const refreshed = await read();
  assert.equal(refreshed.transition.receipt, first.receipt);
  assert.equal(refreshed.transition.reviewed, true);
  assert.deepEqual((await status()).outfits, original);
  assert.equal((await call()).version, version);
  const updated = [...original].reverse();
  sql.prepare("UPDATE character_repos SET outfits=?, head=?").run(JSON.stringify(updated), "d".repeat(40));
  await read(operation(now), 409);
  assert.deepEqual((await read()).transition.categories.outfits.kept, ["Look 11"]);
  env.DESIGN_LIBRARY.team = async () => null;
  assert.equal((await read()).transition, null);
  await read(operation(now), 503);
  assert.equal((await read(exported)).name, names[1]);
  assert.deepEqual(receipt(), first);
  delete env.OOGA_PLUS_TRANSITIONS;
  assert.equal((await read()).transition, undefined);
  assert.equal((await status()).transitionReport, undefined);
  await read(operation(now), 400);
  await deletePlayer(DB, owner);
  assert.equal(receipt(), undefined);
});

test("regression: preview follows My Room through a conflicting push, a hold and a return to Home", async t => {
  const { env, DB, sql, request, call } = await studio(t);
  env.OOGA_PLUS_TRANSITIONS = "report";
  const headers = { "x-obl-transition": "1" };
  const read = async () => {
    const response = await request(null, owner, headers);
    assert.equal(response.status, 200);
    return response.json();
  };
  const room = "B1-10";
  const designs = furniture => parseDesigns(JSON.stringify({ format: 1, room, palette: "lagoon", lighting: "amber",
    furniture: "console", art: "orchard", rug: "diamond", shelf: ["books", "apple", "plant"], welcome: "Home",
    layouts: [{ name: "Study", furniture }, { name: "Library", palette: "cedar" }] }));
  const { primary, alternatives } = designs("console");
  await DB.batch([...publishRoom(DB, owner, 101, primary, null, "sync"), ...provision(DB, owner, 101, primary, alternatives, "sync")]);
  env.OOGA_PLUS_ROOMS = "1";
  const layouts = () => ownerLayouts(DB, owner, true, env);
  const edit = async (action, index, fields) => editLayout(DB, owner, {
    room, version: (await layouts()).version, action, index, ...fields }, false, true, env);
  await edit("select", 1);
  const furnished = await edit("place", 1, { item: "worktop", position: { x: -2, z: 1.5, yaw: 180 } });
  assert.ok(furnished.slots[1].placements.worktop);
  const incoming = designs("writing-desk").alternatives;
  await DB.batch(await publication(DB, owner, 101, room, primary, "sync", incoming));
  const waiting = await layouts();
  assert.equal(waiting.slots[1].pending.item, "worktop");
  assert.equal(waiting.slots[1].base.furniture, "console");
  assert.equal((await edit("select", 1)).active, 1);
  assert.deepEqual((await read()).transition.categories.rooms.kept, ["Study"]);
  const [current] = await appearances(DB, "room", room);
  sql.prepare("INSERT INTO appearance_quarantine(revision,player_id,kind,subject,created_at) VALUES (?,?,'room',?,1)")
    .run(current.revision, owner, room);
  await DB.batch(await publication(DB, owner, 101, room, { ...primary, palette: "midnight" }, "sync", incoming));
  assert.equal((await layouts()).active, 0);
  assert.equal(await edit("select", 1), null);
  assert.equal(await edit("select", 2), null);
  assert.deepEqual((await read()).transition.categories.rooms, { limit: 1, total: 2, kept: [] });
  env.DESIGN_LIBRARY.team = async () => true;
  assert.deepEqual((await read()).transition.categories.rooms.kept, ["Library"]);
  assert.equal((await edit("select", 2)).active, 2);
  delete env.DESIGN_LIBRARY.team;

  // The same model bytes can be approved under a new appearance revision.
  // Only the verified original remains downloadable while the old copy is held.
  const menu = await read();
  const linked = menu.sources.find(s => s.kind === "pets");
  const copy = await call({ action: "import", version: menu.version, source: linked.key });
  sql.prepare("INSERT INTO appearance_quarantine(revision,player_id,kind,subject,created_at) SELECT revision,player_id,'character',name,1 FROM ooga_designs WHERE id = ?").run(copy.id);
  sql.prepare("UPDATE character_published SET pets = ?").run(JSON.stringify({ format: 1, active: "original", sizes: { original: 90 } }));
  const updated = await read();
  const source = updated.sources.find(s => s.kind === "pets");
  assert.notEqual(source.key, linked.key);
  assert.ok(source.saved && source.exportOnly);
  assert.equal(updated.items.find(row => row.id === copy.id).exportable, false);
  await call({ ...copy, action: "export" }, 409);
  const response = await request({ action: "exportSource", version: copy.version, source: source.key }, owner, headers);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).character.handle, login);
});

test("playthrough: a private slot preview follows membership, lapse and renewal without rewriting a primary or publication", async t => {
  const { DB, env, sql, request, call, op, copy, pet, select, active, visitor } = await petStudio(t);
  await roomsAtHome(DB);
  env.OOGA_PLUS_TRANSITIONS = "report";
  env.OOGA_PLUS_ROOMS = env.OOGA_PLUS_OUTFITS = "1";
  sql.prepare("UPDATE character_repos SET head=?").run("a".repeat(40));
  const read = async body => {
    const response = await request(body, owner, { "x-obl-transition": "1" });
    assert.equal(response.status, 200);
    return response.json();
  };
  const mark = data => read({ action: "acknowledge", version: data.version, receipt: data.transition.receipt });
  const term = await bindTerm(DB, { playerId: owner, origin: "transition", source: "gift", offer: "monthly-v1" });
  const date = new Date(), start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1);
  const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  let now = end - 1;
  t.mock.method(Date, "now", () => now);
  await mark(await read());
  await recordTermEvent(DB, term, "grant", start);
  await call(await op(copy.id));
  await call(await select(pet.id));
  const published = active();
  let primary;
  for (const name of ["Look 1", "Look 3", "Look 7", "Look 8", "Look 11"]) {
    const menu = await call();
    primary = await call({ action: "import", version: menu.version, source: menu.sources.find(s => s.name === name).key });
  }
  await call({ ...primary, action: "select" });
  const plus = await read();
  assert.equal(plus.transition.categories.outfits.kept.length, 5);
  assert.equal(plus.transition.categories.rooms.kept.length, 2);
  assert.equal(plus.transition.categories.pets.kept[0], "Little friend");
  assert.equal(plus.transition.categories.oogas.kept[0], "Winter");
  await mark(plus);
  now = end;
  const free = await read();
  assert.deepEqual(free.transition.categories.outfits.kept, ["Look 11"]);
  assert.deepEqual(free.transition.categories.oogas.kept, ["Winter"]);
  assert.deepEqual(free.transition.categories.pets.kept, ["Little friend"]);
  assert.equal(free.transition.reviewed, false);
  await mark(free);
  for (const item of free.items.filter(i => i.kind === "outfits")) {
    const args = { id: item.id, version: free.version };
    assert.equal((await call({ ...args, action: "export" })).name, item.name);
    await call({ ...args, action: "tryOutfit", head: free.presets.head, revision: 0 }, item.primary ? 200 : 409);
  }
  const renewed = await bindTerm(DB, { playerId: owner, origin: "transition-renewed", source: "gift", offer: "monthly-v1" });
  await recordTermEvent(DB, renewed, "grant", ++now);
  const restored = await read();
  assert.equal(restored.transition.restored, true);
  assert.deepEqual(restored.transition.categories, plus.transition.categories);
  assert.equal(restored.items.filter(i => i.selectable).length, 5);
  assert.equal(restored.version, free.version);
  assert.deepEqual(active(), published);
  assert.doesNotMatch(await (await visitor("?handles=testdesk&revisions=1")).text(), /transition|Winter|Little friend/);
  await mark(restored);
  assert.equal((await read()).transition.restored, false);
});

test("contract: a resting pet keeps one trip while My Room changes and travel sees the same equipped appearance", async t => {
  const { DB, sql, env, request, call, select, active, visible } = await petStudio(t);
  const { room, alternatives } = await roomsAtHome(DB);
  env.DESIGN_LIBRARY.team = async id => id === owner;
  env.OOGA_PLUS_ROOMS = "1";
  const island = { env, players: new Map(), laptop: { close() {} } };
  env.ROOM = { getByName: () => ({ commitBedroom: (id, data) => commit(island, id, data), charactersPublished() {} }) };
  sql.prepare("INSERT INTO player_equipment(player_id,revision,updated_at,pet_trip) VALUES (?,3,1,3)").run(owner);
  await call(await select());
  const digest = active().digest, path = "/api/characters/repo/room";
  for (const index of [1, 2, 0]) {
    const { library } = await (await request(null, owner, {}, path + "?art=1")).json();
    const response = await request({ action: "layout", operation: "select", room, index, version: library.version }, owner, {}, path, "PUT");
    assert.equal(response.status, 200);
    const { rooms } = await (await request(null, guest, {}, "/api/characters/published?rooms=1&unified=1&revisions=1")).json();
    assert.equal(rooms.find(r => r.key === room).layout.interior, alternatives[index - 1]?.base.interior);
    assert.equal(sql.prepare("SELECT pet_trip FROM player_equipment WHERE player_id = ?").get(owner).pet_trip, 3);
    assert.equal((await landAppearance(env, { id: owner }, login, {})).digest, digest);
    await visible(digest);
  }
});

test("contract: both art files are private choices, only the active room reaches old and current visitor feeds", async t => {
  const { DB, sql, call, request } = await fixture(t);
  const term = await bindTerm(DB, { playerId: owner, origin: "design-fixture", source: "gift", offer: "monthly-v1" });
  await recordTermEvent(DB, term, "grant", Date.now() - 1000);
  const { primary, names, room } = await roomsAtHome(DB);
  const catalog = await call(), sources = catalog.sources.filter(row => row.kind === "rooms");
  assert.deepEqual(sources.map(s => s.name), names);
  for (const source of sources) {
    const item = await call({ action: "import", version: (await call()).version, source: source.key });
    assert.equal((await call({ ...item, action: "preview" })).name, source.name);
    await call({ ...item, action: "select" });
  }
  assert.deepEqual((await call()).items.filter(row => row.primary).map(row => row.name), ["Study"]);
  const prepare = DB.prepare;
  let privateReads = 0;
  DB.prepare = statement => {
    if (/ooga_(design|librar)/.test(statement)) privateReads++;
    return prepare(statement);
  };
  const feed = "/api/characters/published?rooms=1";
  for (const suffix of ["", "&unified=1&revisions=1"]) {
    const data = await (await request(null, guest, {}, feed + suffix)).json();
    assert.deepEqual(data.rooms.find(r => r.key === room).layout, primary);
    assert.ok(!JSON.stringify(data).includes("Study"));
  }
  const stored = sql.prepare("SELECT revision FROM ooga_designs WHERE chosen = 1").get();
  assert.equal((await request(null, guest, {}, feed + "&interior=" + stored.revision)).status, 404);
  assert.equal(privateReads, 0);
  DB.prepare = prepare;
  await DB.batch(await publication(DB, owner, 101, room, primary, "sync", []));
  const gone = await call();
  assert.ok(gone.items.every(item => !item.available && item.exportable));
  await call({ action: "select", id: gone.items[0].id, version: gone.version }, 409);
});

test("playthrough: My Room switches two files and a saved edition through the door authority, then restores Home", async t => {
  const { DB, env, sql, call, request, token } = await fixture(t);
  const { primary, room, alternatives } = await roomsAtHome(DB);
  const path = "/api/characters/repo/room", feed = "/api/characters/published?rooms=1";
  const read = async (endpoint, id = owner) => (await request(null, id, {}, endpoint)).json();
  const library = async () => (await read(path + "?art=1")).library;
  const initial = await library();
  const closes = [];
  const island = { env, players: new Map(), laptop: { close: key => closes.push(key) } };
  env.ROOM = { getByName: () => ({ commitBedroom: (id, data) => commit(island, id, data) }) };
  env.OOGA_PLUS_ROOMS = "1";
  env.DESIGN_LIBRARY.team = async id => id === owner;
  const select = async (state, index, status = 200, id = owner) => {
    const reply = await request({ action: "layout", operation: "select", index, version: state.version, room: state.room }, id, {}, path, "PUT");
    assert.equal(reply.status, status, "select " + index);
    return (await reply.json()).library;
  };
  const active = () => sql.prepare("SELECT layout FROM main_room_claims WHERE player_id = ?").get(owner).layout;
  const displayed = async expected => {
    const { rooms } = await read(feed + "&unified=1&revisions=1", guest);
    const site = rooms.find(r => r.key === room);
    assert.equal(JSON.stringify(rooms).includes("savedId"), false);
    if (!expected) return assert.deepEqual(site.layout, primary);
    assert.equal(site.layout.interior, await sha256Hex(expected));
    assert.equal((await read(feed + "&interior=" + site.revision, guest)).art, expected);
    return site.revision;
  };
  const first = await library(), original = first.slots[1].art;
  await select(initial, 1, 409);
  const copy = await call({ action: "import", version: first.stored, source: first.slots[1].receipt });
  await select(first, 1, 409);
  const publish = async (hint, entries = alternatives) => {
    const slot = alternatives[0];
    slot.art = JSON.stringify({ ...JSON.parse(original), name: hint });
    slot.base.interior = await sha256Hex(slot.art);
    await DB.batch(await publication(DB, owner, 101, room, primary, "sync", entries));
  };
  await publish("Current");
  const choices = await library();
  assert.equal(choices.slots[3].savedId, copy.id);
  assert.equal(choices.slots[3].art, original);
  assert.ok((await read(path)).library.slots.every(s => !s.art));
  assert.ok(!(await read(path, guest)).library);
  await select(choices, 3, 409, guest);
  await displayed();
  const firstLive = await select(choices, 1);
  const old = await displayed(alternatives[0].art);
  await select(choices, 3, 409);
  const second = await select(firstLive, 2);
  await displayed(alternatives[1].art);
  assert.equal((await request(null, guest, {}, feed + "&interior=" + old)).status, 404);
  const before = active();
  env.DESIGN_LIBRARY.team = async () => false;
  await select(second, 3, 409);
  env.DESIGN_LIBRARY.team = async () => { throw new Error("unavailable"); };
  await select(second, 1, 409);
  assert.equal(active(), before);
  assert.equal(closes.length, 2);
  env.DESIGN_LIBRARY.team = async () => true;
  sql.exec("INSERT INTO appearance_quarantine(revision, player_id, kind, subject, created_at) SELECT revision, player_id, 'room', 'HQ-22', 1 FROM ooga_designs");
  assert.equal((await library()).slots[3].art, undefined);
  await select(await library(), 3, 409);
  sql.exec("DELETE FROM appearance_quarantine");
  const saved = await select(await library(), 3);
  assert.equal(saved.active, 3);
  await displayed(original);
  await publish("Newest");
  await displayed(original);
  const account = await getSessionFromRequest(new Request(env.SITE_ORIGIN, { headers: { cookie: "obl_session=" + token } }), env, true);
  const inventory = await creationInventory(env, account);
  assert.equal(inventory.rooms.find(r => r.id === inventory.current.room).source, "saved");
  const latest = await library();
  assert.ok((await call()).sources.some(s => s.key === latest.slots[1].receipt));
  assert.ok(!JSON.stringify(await read(path)).includes("Newest"));
  delete env.OOGA_PLUS_ROOMS;
  assert.equal((await library()).slots[1].art, original);
  assert.ok(!JSON.stringify(await read(path)).includes("Newest"));
  await select(latest, 0, 409);
  env.OOGA_PLUS_ROOMS = "1";
  const home = await select(latest, 0);
  await displayed();
  assert.equal(home.slots[1].art, alternatives[0].art);
  await select(home, 3);
  await publish("Retired", alternatives.slice(1));
  await displayed();
  assert.ok(!(await library()).slots.some(s => s.savedId === copy.id));
  assert.equal(closes.length, 5);
});

test("rule: a saved room rechecks fit, privacy, source and the current door without disturbing a valid selection", async t => {
  const { DB, env, sql, call } = await fixture(t);
  const { primary, alternatives, room } = await roomsAtHome(DB);
  env.OOGA_PLUS_ROOMS = "1";
  const read = () => ownerLayouts(DB, owner, true, env);
  const select = (state, index) => editLayout(DB, owner, { action: "select", version: state.version, room: state.room, index }, false, true, env);
  const free = await read();
  assert.equal(await select(free, 2), null);
  const studio = await select(free, 1);
  const copy = await call({ action: "import", source: studio.slots[1].receipt, version: studio.stored });
  const slot = alternatives[0], text = slot.art;
  slot.art = JSON.stringify({ ...JSON.parse(text), name: "Replacement" });
  slot.base.interior = await sha256Hex(slot.art);
  await DB.batch(await publication(DB, owner, 101, room, primary, "sync", alternatives));
  env.DESIGN_LIBRARY.team = async () => true;
  const before = await read();
  assert.ok(await changeRoom({ DB }, owner, { action: "move", source: room, room: "B1-10" }));
  assert.equal(await select(before, 3), null);
  const moved = await read();
  const install = async art => {
    sql.prepare("UPDATE ooga_designs SET bytes = ?, digest = ? WHERE id = ?").run(Buffer.byteLength(art), await sha256Hex(art), copy.id);
    sql.prepare("UPDATE ooga_design_parts SET data = ? WHERE design = ?").run(Buffer.from(art), copy.id);
  };
  for (const at of [[0, 0, -4], [0, 0, 1]]) {
    await install(JSON.stringify({ ...JSON.parse(text), pet: { at, yaw: 0 } }));
    assert.equal((await read()).slots[3].art, undefined);
    assert.equal(await select(moved, 3), null);
    assert.equal((await read()).active, 1);
  }
  await install(text);
  const shown = await select(await read(), 3);
  assert.equal(shown.room, "B1-10");
  assert.equal(shown.active, 3);
  // A second tab removes the copy after preview validation, before the
  // authority can commit the switch. The room write must lose that race.
  let removed;
  env.DESIGN_LIBRARY.team = async () => {
    if (!removed) removed = await call({ ...copy, action: "delete" });
    return true;
  };
  assert.equal(await select(shown, 0), null);
  assert.ok(removed);
  assert.equal((await read()).slots[3].art, text);
  assert.equal((await select(await read(), 0)).slots.length, 3);
  assert.equal((await call()).version, removed.version);
});

test("rule: both linked files stay selectable alongside a saved primary within the three-room allowance", async t => {
  const { DB, env, call, sql } = await fixture(t);
  const { room, primary, alternatives } = await roomsAtHome(DB);
  env.OOGA_PLUS_ROOMS = "1";
  env.DESIGN_LIBRARY.team = async () => true;
  const read = () => ownerLayouts(DB, owner, true, env);
  const initial = await read();
  const first = await call({ action: "import", source: initial.slots[1].receipt, version: initial.stored });
  const other = await call({ action: "import", source: initial.slots[2].receipt, version: first.version });
  await call({ ...other, action: "select" });
  for (const slot of alternatives) {
    slot.art = JSON.stringify({ ...JSON.parse(slot.art), name: "Updated " + slot.name });
    slot.base.interior = await sha256Hex(slot.art);
  }
  await DB.batch(await publication(DB, owner, 101, room, primary, "sync", alternatives));
  const state = await read();
  assert.deepEqual(state.slots.filter(s => !s.locked).map(s => s.savedId || s.name), ["Home", "Studio", "Study", other.id]);
  const index = state.slots.findIndex(s => s.savedId === first.id);
  assert.equal(await editLayout(DB, owner, { action: "select", room, index, version: state.version }, false, true, env), null);
  assert.equal((await read()).active, 0);
  env.DESIGN_LIBRARY.team = async () => false;
  const select = async (menu, index) => editLayout(DB, owner, { action: "select", room, index, version: menu.version }, false, true, env);
  assert.equal(await select(await read(), 1), null);
  sql.prepare("INSERT INTO appearance_quarantine(revision, player_id, kind, subject, created_at) SELECT revision, player_id, 'room', ?, 1 FROM ooga_designs WHERE id = ?")
    .run(room, other.id);
  assert.ok(!(await ownerLayouts(DB, owner, false, env)).slots[1].locked);
  assert.equal((await select(await read(), 1)).active, 1);
  sql.exec("DELETE FROM appearance_quarantine");
  await select(await read(), 0);
  sql.prepare("UPDATE ooga_design_parts SET data = x'01' WHERE design = ?").run(other.id);
  assert.ok(!(await read()).slots[1].locked);
  assert.equal((await select(await read(), 1)).active, 1);
});

test("rule: a repository preset primary follows its source across a private rename", async t => {
  const { DB, env, call } = await fixture(t);
  const room = "HQ-22";
  const { primary, alternatives } = parseDesigns(JSON.stringify({ format: 1, room, layouts: [{ name: "First" }, { name: "Second" }] }));
  await DB.batch([...publishRoom(DB, owner, 101, primary, null, "sync"), ...provision(DB, owner, 101, primary, alternatives, "sync")]);
  env.OOGA_PLUS_ROOMS = "1";
  const list = await call();
  const copy = await call({ action: "import", version: list.version, source: list.sources.find(s => s.name === "Second").key });
  await call({ ...copy, action: "select" });
  const read = () => ownerLayouts(DB, owner, true, env);
  await editLayout(DB, owner, { action: "rename", room, index: 2, name: "New", version: (await read()).version }, false, true, env);
  const menu = await read();
  assert.equal(menu.slots[2].name, "New");
  assert.ok(menu.slots[1].locked);
  assert.equal((await editLayout(DB, owner, { action: "select", room, index: 2, version: menu.version }, false, true, env)).active, 2);
});

test("regression: a legacy room without Home can revert its pinned file after expiry", async t => {
  const { DB, env, call, sql } = await fixture(t);
  const { room, primary, alternatives } = await roomsAtHome(DB);
  env.OOGA_PLUS_ROOMS = "1";
  env.DESIGN_LIBRARY.team = async () => true;
  const read = () => ownerLayouts(DB, owner, true, env);
  const select = async index => editLayout(DB, owner, { action: "select", room, index, version: (await read()).version }, false, true, env);
  const initial = await read(), slot = alternatives[0];
  const copy = await call({ action: "import", source: initial.slots[1].receipt, version: initial.stored });
  slot.art = JSON.stringify({ ...JSON.parse(slot.art), name: "Updated" });
  slot.base.interior = await sha256Hex(slot.art);
  await DB.batch(await publication(DB, owner, 101, room, primary, "sync", alternatives));
  await select(3);
  sql.exec("UPDATE bedroom_layouts SET designs = json_set(json_remove(designs, '$.slots[0]'), '$.active', 0)");
  // The public edition can outlast its original private ID. A new copy
  // of the same source and digest is still a single choice.
  sql.prepare("UPDATE bedroom_layouts SET designs = json_set(designs, '$.slots[0].pinned.id', ?)").run("a".repeat(43));
  env.DESIGN_LIBRARY.team = async () => false;
  const menu = await read();
  assert.equal(menu.slots.length, 3);
  assert.equal(menu.active, 2);
  assert.equal(menu.slots[2].savedId, copy.id);
  assert.equal(await select(1), null);
  const restored = await select(0);
  assert.equal(restored.active, 0);
  assert.equal(restored.slots[0].art, slot.art);
  assert.ok(restored.slots[2].locked);
});

test("rule: a failed replacement rolls back the primary and every part, damaged bytes cannot be selected", async t => {
  const { sql, call, save } = await fixture(t);
  const item = await call(save(await call()));
  const chosen = await call({ ...item, action: "select" });
  sql.exec("CREATE TRIGGER fail_part BEFORE INSERT ON ooga_design_parts BEGIN SELECT RAISE(ABORT, 'fixture'); END");
  await call({ ...save(await call(), 1), replace: item.id }, 503);
  const list = await call();
  assert.equal(list.version, chosen.version);
  assert.ok(list.items[0].primary);
  assert.equal((await call({ ...chosen, action: "preview" })).name, "Look 0");
  sql.exec("UPDATE ooga_design_parts SET data = x'00'");
  await call({ ...chosen, action: "select" }, 503);
  await call({ ...chosen, action: "export" }, 503);
  sql.exec("INSERT INTO character_blocks VALUES (851, 'fixture', 1, 1)");
  await call(null, 403);
});
