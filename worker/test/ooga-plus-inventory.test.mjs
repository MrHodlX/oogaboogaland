// Reconcile the private report with the actual Studio and My Room reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { memoryD1 } from "./cloudflare-host.mjs";
import { getSessionFromRequest } from "../src/http.js";
import { handleCharacterRepos } from "../src/character-repos.js";
import { handleBedroom } from "../src/bedroom-access.js";
import { creationInventory, creationCounts } from "../src/ooga-plus-inventory.js";
import { appearances } from "../src/appearance-revisions.js";
import { editLayout, publication, provision } from "../src/bedroom-layouts.js";
import { changeRoom, publishRoom } from "../src/main-room.js";
import { createSession } from "../src/db.js";
import { sha256Hex } from "../src/crypto.js";

const fixture = async (t, id = 501, handles = ["Studio"]) => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url)), sql = DB.raw;
  t.after(() => sql.close());
  const env = { DB, SITE_ORIGIN: "http://localhost:8787", ENVIRONMENT: "local", CHARACTER_REPOS: "1",
    OPEN_JOINING: "1", OOGATRON: { fetch: async () => new Response(null, { status: 503 }) },
    BEDROOM_EDITOR: "1", BEDROOM_PRIVACY: "1", BEDROOM_ACCESS: "1", BEDROOM_INTERIORS: "1", PERSONAL_ROOM_ART: "1" };
  const cast = handles.map(handle => ({ handle, github_login: "Studio", joined_at: "2026-01-01", last_commit_at: "2026-01-02" }));
  sql.prepare("INSERT INTO players(id, login, created_at, last_login_at) VALUES (?, 'Studio', 1, 1)").run(id);
  sql.prepare(`INSERT INTO character_repos(player_id, repo_id, checked_at, sync_id) VALUES (?, 101, 1, 'sync')
    ON CONFLICT(player_id) DO UPDATE SET repo_id = 101, sync_id = 'sync'`).run(id);
  const cookie = "obl_session=" + await createSession(DB, id, "fixture");
  const request = path => new Request(env.SITE_ORIGIN + "/api/characters/repo" + path, { headers: { cookie } });
  const get = async (path = "") => {
    const req = request(path), response = await handleCharacterRepos(req, env, new URL(req.url));
    assert.equal(response.status, 200);
    return response.json();
  };
  const session = await getSessionFromRequest(request(""), env);
  assert.equal(session.player.id, id);
  const saved = async () => {
    const response = await handleBedroom(new Request(env.SITE_ORIGIN + "/api/bedroom", { method: "POST",
      headers: { cookie, origin: env.SITE_ORIGIN }, body: JSON.stringify({ action: "profile", account: id }) }), env);
    assert.equal(response.status, 200);
    return (await response.json()).saved;
  };
  const read = async () => {
    sql.exec("PRAGMA query_only = ON");
    try { return await creationInventory(env, session, cast); }
    finally { sql.exec("PRAGMA query_only = OFF"); }
  };
  return { DB, sql, env, id, session, cast, read, get, saved };
};

test("contract: Studio keeps every owned body, separate pet choices and all twelve presets without equipping one", async t => {
  const { DB, sql, read, get, env, session, cast } = await fixture(t, 501, ["Companion", "Studio"]);
  const first = await read();
  assert.equal(first.bodies.find(b => b.id === first.current.body).source, "default");
  assert.deepEqual(creationCounts(first), { oogas: 0, pets: 0, unresolved: 0, rooms: 0, outfits: 0 });
  const sizes = { original: 110, crocodile: 90 }, book = { format: 1, active: "crocodile", sizes };
  const model = JSON.parse(readFileSync(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url), "utf8"));
  for (const { handle } of cast) {
    model.character = { ...model.character, handle, github: "Studio" };
    const text = JSON.stringify(model);
    sql.prepare(`INSERT INTO character_published(handle, player_id, digest, body, commit_sha, data, published_at, pets)
      VALUES (?, 501, ?, ?, 'head', ?, 1, ?)`).run(handle, await sha256Hex(text), model.body, gzipSync(text),
        handle === "Studio" ? JSON.stringify(book) : null);
  }
  const outfits = Array.from({ length: 12 }, (_, i) => ({ name: "Look " + i, selection: null, size: 100, wardrobe: null }));
  const save = () => sql.prepare("UPDATE character_repos SET outfits = ? WHERE player_id = 501").run(JSON.stringify(outfits));
  save();
  const pet = { item: "custom", version: null, size: 85, species: "bearded-dragon" };
  sql.prepare("INSERT INTO player_equipment(player_id, revision, updated_at, wardrobe) VALUES (501,1,1,?)").run(JSON.stringify({ pet }));
  const studio = await get(), report = await read();
  assert.deepEqual(report.bodies.map(b => b.digest), studio.characters.map(b => b.digest));
  assert.equal(report.bodies[0].activePet, "shared/bearded-dragon");
  assert.equal(report.bodies[1].activePet, "shared/" + studio.characters[1].pets.active);
  assert.equal(report.bodies[1].pets.find(p => p.source === "embedded").size, 110);
  assert.deepEqual(report.outfits.map(o => o.name), studio.outfits.map(o => o.name));
  assert.equal(new Set(report.outfits.map(o => o.id)).size, 12);
  assert.equal(report.current.wardrobe.pet.species, pet.species);
  assert.deepEqual(creationCounts(report), { oogas: 2, pets: 2, unresolved: 0, rooms: 0, outfits: 12 });
  outfits[0].name = "Renamed";
  save();
  sql.prepare("UPDATE character_published SET pets = ? WHERE handle = 'Studio'").run(JSON.stringify({ ...book, active: null }));
  const hidden = await read();
  assert.equal(hidden.outfits[0].id, report.outfits[0].id);
  assert.equal(hidden.bodies[1].activePet, null);
  assert.equal(creationCounts(hidden).pets, 2);
  const { data } = sql.prepare("SELECT data FROM character_published WHERE handle = 'Studio'").get();
  sql.exec("UPDATE character_published SET data = x'1f8b' WHERE handle = 'Studio'");
  assert.equal(creationCounts(await read()).unresolved, 1, "a truncated bake leaves other choices intact");
  sql.exec("UPDATE character_published SET data = x'' WHERE handle = 'Studio'");
  assert.equal(creationCounts(await read()).unresolved, 1, "a missing original is not evidence of no pet");
  env.CHARACTERS = { get: async key => {
    assert.equal(key, "published/" + studio.characters[1].digest + ".json.gz");
    return { body: new Blob([data]).stream() };
  } };
  assert.deepEqual(creationCounts(await read()), creationCounts(hidden));
  const [{ revision }] = await appearances(DB, "character", "Studio");
  sql.prepare("INSERT INTO appearance_quarantine(revision,player_id,kind,subject,created_at) VALUES (?,501,'character','Studio',1)").run(revision);
  assert.equal((await read()).bodies[1].source, "default");
  const [other] = await appearances(DB, "character", "Companion");
  sql.prepare("INSERT INTO appearance_quarantine(revision,player_id,kind,subject,created_at) VALUES (?,501,'character','Companion',1)").run(other.revision);
  const held = await read();
  assert.equal(creationCounts(held).oogas, 0);
  assert.deepEqual(held.outfits.map(o => o.name), (await get()).outfits.map(o => o.name));
  assert.equal(await creationInventory(env, null, cast), null);
  sql.exec("UPDATE players SET login = 'Other' WHERE id = 501");
  assert.equal(await creationInventory(env, session, cast), null);
});

test("contract: My Room keeps Home separate from a private copy across a rename and move", async t => {
  const { DB, id, get, read, saved } = await fixture(t);
  const base = { format: 1, room: "HQ-22", palette: "lagoon", lighting: "amber", furniture: "console",
    art: "orchard", rug: "diamond", shelf: ["books", "apple", "plant"], welcome: "Home" };
  await DB.batch([...publishRoom(DB, id, 101, base, null, "sync"), ...provision(DB, id, 101, base, [], "sync")]);
  const library = async () => (await get("/room?art=1")).library;
  const edit = async (action, index, name) => {
    const { room, version } = await library();
    assert.ok(await editLayout(DB, id, { room, version, action, index, name }));
  };
  assert.equal(creationCounts(await read()).rooms, 0);
  await edit("duplicate", 0, "Study");
  await edit("select", 1);
  const before = await read();
  assert.equal(creationCounts(before).rooms, 1);
  await edit("rename", 1, "Reading");
  assert.ok(await changeRoom({ DB }, id, { action: "move", source: base.room, room: "B1-10" }));
  const after = await read(), my = await library();
  assert.deepEqual(after.rooms.map(r => r.name), my.slots.map(s => s.name));
  assert.deepEqual(await saved(), { names: after.rooms.map(r => r.name), active: my.active });
  assert.equal(after.rooms[my.active].source, "private");
  assert.equal(after.rooms[my.active].id, before.current.room);
  assert.equal(after.current.room, before.current.room);
  const preset = { name: "Library", repository: "Library", base: { ...base, room: null, palette: "midnight" }, placements: {} };
  await DB.batch(await publication(DB, id, 101, my.room, { ...base, room: my.room }, "sync", [preset]));
  await edit("rename", 2, "Evening");
  const updated = await read();
  assert.equal(updated.current.room, before.current.room);
  assert.deepEqual(updated.rooms[2], { id: "preset/Library", source: "preset", name: "Evening" });
  assert.equal(creationCounts(updated).rooms, 2);
});

test("rule: both room files keep their identities and a displaced protected original stays outside the count", async t => {
  const { DB, id, read, get, saved } = await fixture(t, 289396684);
  const room = "0,-7,23.25", pair = ["Cabin", "Living"].map((name, i) => ({ name, repository: name,
    file: i ? "room-data-2.json" : "room-data.json", base: { format: 1, room: null, interior: String(i).repeat(64) },
    placements: {}, art: name }));
  const publish = async slots => DB.batch(await publication(DB, id, 101, room, { format: 1, room }, "sync", slots));
  const initial = await read();
  assert.equal(initial.current.room, "protected/bedroom");
  assert.ok(initial.retained && (await saved()).active === -1);
  const { library } = await get("/room?art=1");
  assert.ok(await editLayout(DB, id, { action: "select", index: 0, room, version: library.version }));
  await publish([pair[0]]);
  const single = await read();
  assert.equal(creationCounts(single).rooms, 1);
  await publish(pair);
  const both = await read(), current = (await get("/room?art=1")).library;
  assert.deepEqual(both.rooms.filter(r => !r.unavailable).map(r => r.name), current.slots.map(s => s.name));
  assert.equal(both.rooms[(await saved()).active].id, both.current.room);
  assert.deepEqual(both.rooms.filter(r => r.source === "art").map(r => r.id).sort(), ["art/room-data-2.json", "art/room-data.json"]);
  assert.ok(both.rooms.some(r => r.id === initial.current.room && r.unavailable));
  assert.equal(creationCounts(both).rooms, 2);
});
