// Drive the real Worker router with temporary sessions, publications and storage.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { memoryD1 } from "./cloudflare-host.mjs";
import { routeFixture } from "./routes.mjs";
import { createSession, deletePlayer, upsertPlayerFromGitHub } from "../src/db.js";
import { sha256Hex } from "../src/crypto.js";
import { publishRoom } from "../src/main-room.js";
import { parseDesigns, provision, publication } from "../src/bedroom-layouts.js";
import { appearances } from "../src/appearance-revisions.js";
import { bindTerm, recordTermEvent } from "../src/ooga-plus.js";
import { handleApi } from "../src/api.js";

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
  const request = (data, id = owner, headers = {}, endpoint = path) => worker.fetch(new Request(env.SITE_ORIGIN + endpoint, {
    method: data ? "POST" : "GET", body: data ? JSON.stringify(data) : undefined,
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

test("contract: both art files are private choices, only the active room reaches old and current visitor feeds", async t => {
  const { DB, sql, call, request } = await fixture(t);
  const term = await bindTerm(DB, { playerId: owner, origin: "design-fixture", source: "gift", offer: "monthly-v1" });
  await recordTermEvent(DB, term, "grant", Date.now() - 1000);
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
        scale: [1, 1, 1], day: 1, night: 0.3 }], interactions: [] };
    entry.art = JSON.stringify(data);
    entry.base.interior = await sha256Hex(entry.art);
  }
  await DB.batch([...publishRoom(DB, owner, 101, primary, null, "sync"), ...provision(DB, owner, 101, primary, alternatives, "sync")]);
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
