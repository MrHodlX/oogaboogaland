// Exercise the same D1 batches used by owner edits and repository updates.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { memoryD1 } from "./cloudflare-host.mjs";
import { editLayout, ownerLayouts, publication } from "../src/bedroom-layouts.js";
import { bedroomFrame, changeRoom, publishRoom } from "../src/main-room.js";

test("contract: a swap carries existing built-in rooms by account and never grants them to the next occupant", async () => {
  await import("../../src/js/contributor-identities.js");
  const { handleCharacterRepos } = await import("../src/character-repos.js");
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  const env = { DB, CHARACTER_REPOS: "1", BEDROOM_EDITOR: "1", SITE_ORIGIN: "http://localhost:8787" };
  const url = new URL("/api/characters/published?rooms=1", env.SITE_ORIGIN);
  const rooms = async () => (await (await handleCharacterRepos(new Request(url), env, url)).json()).rooms;
  const source = "HQ-21", room = "HQ-33", stone = 321615163;
  // Replay the migration against an island with two pre-existing claims.
  DB.raw.exec(`DROP TABLE bedroom_builds;
    INSERT INTO players(id,login,created_at,last_login_at) VALUES(1,'One',1,1),(321615163,'Two',1,1),(3,'Three',1,1);
    INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES(1,101,1),(321615163,202,1),(3,303,1)`);
  await DB.batch(publishRoom(DB, 1, 101, { format: 1, room: source }));
  await DB.batch(publishRoom(DB, stone, 202, { format: 1, room }));
  DB.raw.exec(readFileSync(new URL("../migrations/0053_bedroom_builds.sql", import.meta.url), "utf8"));
  assert.ok(await changeRoom(env, 1, { action: "offer", source, room, other: "Two" }));
  const { token } = DB.raw.prepare("SELECT token FROM main_room_offers").get();
  const { commit } = await import("../src/bedroom-moves.js");
  const events = [];
  const island = {
    env: { ...env, ENVIRONMENT: "local", BEDROOM_ACCESS: "1", BEDROOM_PRIVACY: "1",
      ROOM: { getByName() { assert.fail("a transfer inside the island must not call its own RPC"); } } },
    players: new Map(), refreshBedroomLighting: (key, replace) => events.push([key, replace]),
    bedrooms: { occupants: () => [], evacuate: key => events.push(key), refresh: () => events.push("access") }
  };
  assert.ok(await commit(island, stone, { action: "accept", source, room, other: "One", token }));
  assert.deepEqual(events, [source, room, "access", [source, true], [room, true]]);
  const swapped = await rooms();
  assert.equal(swapped.find(r => r.key === source).builtIn, "stone");
  assert.equal(swapped.find(r => r.key === room).builtIn, "hearth");
  assert.equal((await ownerLayouts(DB, 1)).builtIn, "hearth");
  assert.equal((await ownerLayouts(DB, stone)).builtIn, "stone");
  assert.ok(!JSON.stringify(swapped).includes(String(stone)));
  DB.raw.exec("DELETE FROM main_room_claims WHERE player_id = 1");
  await DB.batch(publishRoom(DB, 3, 303, { format: 1, room }));
  assert.equal((await rooms()).find(r => r.key === room).builtIn, undefined);
  assert.equal((await ownerLayouts(DB, 3)).builtIn, undefined);
  assert.equal(await ownerLayouts(DB, 1), null);
  assert.equal(DB.raw.prepare("SELECT kind FROM bedroom_builds WHERE player_id = 1").get().kind, "hearth");
  DB.raw.exec("DELETE FROM players WHERE id = 1");
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM bedroom_builds").get().n, 1);
  env.SITE_ORIGIN = "https://site.test";
  assert.ok((await rooms()).every(r => !r.portable && !r.builtIn));
});

test("contract: placements follow the account through moves and stale-key updates, and stay private after replacement", async () => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  DB.raw.exec(`INSERT INTO players(id,login,created_at,last_login_at) VALUES(1,'One',1,1),(2,'Two',1,1);
    INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES(1,101,1),(2,202,1)`);
  const base = { format: 1, room: "HQ-22", palette: "lagoon", lighting: "amber", furniture: "console",
    art: "orchard", rug: "diamond", shelf: ["books", "apple", "plant"], welcome: "Home" };
  await DB.batch(publishRoom(DB, 1, 101, base));
  const edit = (state, action, fields) => editLayout(DB, 1, { room: state.room, version: state.version, index: 0, action, ...fields });
  const initial = await ownerLayouts(DB, 1);
  const position = { x: -2, z: 3.25, yaw: 90 };
  const moved = await edit(initial, "place", { item: "worktop", position });
  assert.equal(await edit(initial, "restore"), null);
  assert.equal(await edit(moved, "place", { item: "worktop", position: { ...position, x: 0 } }), null);
  assert.equal(await editLayout(DB, 2, { ...moved, index: 0, action: "restore" }), null);
  const bed = { x: 2.01, z: 2.76, yaw: -90 };
  const turned = await edit(moved, "place", { item: "bed", position: bed });
  assert.deepEqual(turned.slots[0].placements.bed, bed);
  assert.equal(await edit(turned, "place", { item: "cabinet", position: bed }), null);
  assert.equal(await edit(turned, "place", { item: "unknown", position: bed }), null);
  const saved = await edit(turned, "duplicate", { name: "Study" });
  const full = await edit(saved, "duplicate", { name: "Evening" });
  assert.equal(await edit(full, "duplicate", { name: "Extra" }), null);
  assert.ok(await changeRoom({ DB }, 1, { action: "move", source: base.room, room: "B1-10" }));
  await DB.batch(publishRoom(DB, 2, 202, { format: 1, room: base.room }));
  await DB.batch(await publication(DB, 1, 101, "B1-10", { ...base, palette: "cedar" }, null));
  const read = id => JSON.parse(DB.raw.prepare("SELECT layout FROM main_room_claims WHERE player_id = ?").get(id).layout);
  assert.deepEqual(read(2), { format: 1, room: base.room });
  assert.deepEqual(read(1), { ...base, room: "B1-10", palette: "cedar", placements: { worktop: position, bed } });
  const active = await ownerLayouts(DB, 1);
  assert.equal(active.slots[1].base.palette, "lagoon");
  const conflict = { x: -2, z: 1.5, yaw: 180 };
  await edit(active, "place", { item: "worktop", position: conflict });
  await DB.batch(await publication(DB, 1, 101, "B1-10", { ...base, furniture: "writing-desk" }, null));
  const waiting = await ownerLayouts(DB, 1);
  assert.equal(waiting.conflict.item, "worktop");
  assert.equal(read(1).furniture, "console");
  await edit(waiting, "resolve", { item: "worktop", position });
  assert.equal(read(1).furniture, "writing-desk");
  DB.raw.exec("DELETE FROM main_room_claims WHERE player_id = 1");
  assert.equal(await ownerLayouts(DB, 1), null);
  await DB.batch(publishRoom(DB, 1, 101, { format: 1, room: "HQ-23" }));
  const retained = await ownerLayouts(DB, 1);
  assert.ok(retained.retained);
  assert.equal(retained.slots.length, 3);
  await edit(retained, "select", { index: 1 });
  assert.deepEqual(read(1).placements, { worktop: position, bed });
  DB.raw.exec("DELETE FROM players WHERE id = 1");
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM bedroom_layouts").get().n, 0);
});

test("contract: only compatible room designs can opt into study furniture and none can enable media", async () => {
  const { parseDesigns } = await import("../src/bedroom-layouts.js");
  const base = { format: 1, room: "HQ-22", palette: "cedar", lighting: "amber", furniture: "writing-desk",
    art: "none", rug: "diamond", shelf: ["none", "none", "none"], welcome: "Home" };
  const parse = settings => parseDesigns(JSON.stringify({ ...base, ...settings }));
  const { simpleStudy } = globalThis.BL.roomPlacement;
  assert.deepEqual(parse({}).primary, base);
  assert.equal(simpleStudy(base, false), false);
  assert.equal(simpleStudy(base, true), true);
  const { primary, alternatives } = parse({ study: true, layouts: [
    { name: "Ice", lighting: "ice" }, { name: "Library", study: false, shelf: ["books", "none", "none"] }
  ] });
  assert.equal(simpleStudy(primary, false), true);
  assert.equal(simpleStudy(alternatives[0].base, false), true);
  assert.equal(simpleStudy(alternatives[1].base, false), false);
  const lamp = { kind: "wall", at: "entry", switch: "window", color: "#ffdd88", brightness: 1 };
  const clear = { master: "entry", lights: [lamp] };
  assert.equal(simpleStudy(parse({ study: true, architecture: clear }).primary), true);
  for (const architecture of [{ ...clear, master: "near" }, { ...clear, master: "side" },
    ...["near", "side"].map(anchor => ({ ...clear, lights: [{ ...lamp, switch: anchor }] })),
    { ...clear, lights: [{ ...lamp, at: "side" }] }]) {
    const ordinary = parse({ architecture }).primary;
    assert.equal(simpleStudy({ ...ordinary, study: true }), false);
    assert.throws(() => parse({ architecture, layouts: [{ name: "Study", study: true }] }), { refusal: true });
  }
  for (const change of [{ study: "yes" }, { furniture: "console" }, { laptop: true },
    { layouts: [{ name: "Library", shelf: ["books", "none", "none"] }] },
    { architecture: { partition: { material: "stone" } } }])
    assert.throws(() => parse({ study: true, ...change }), { refusal: true });
  assert.throws(() => parseDesigns(JSON.stringify({ format: 1, room: base.room, study: true })), { refusal: true });
});

test("regression: converting to a study can repair a hidden cabinet without losing the ordinary rug position", async () => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  DB.raw.exec(`INSERT INTO players(id, login, created_at, last_login_at) VALUES (1, 'Studio', 1, 1);
    INSERT INTO character_repos(player_id, repo_id, checked_at) VALUES (1, 101, 1)`);
  const room = "HQ-22", base = { format: 1, room, palette: "cedar", lighting: "amber", furniture: "writing-desk",
    art: "none", rug: "diamond", shelf: ["books", "none", "none"], welcome: "Home" };
  await DB.batch(publishRoom(DB, 1, 101, base));
  const edit = (state, action, item, position, stored) => editLayout(DB, 1,
    { room, version: state.version, index: 0, action, item, position, stored }, true);
  const rug = { x: 0, z: 2, yaw: 0 }, bed = { x: 2, z: 2.5, yaw: 0 };
  const moved = await edit(await ownerLayouts(DB, 1), "place", "rug", rug);
  const furnished = await edit(moved, "place", "bed", bed);
  assert.ok(await edit(furnished, "place", "cabinet", { x: -3.5, z: -1.25, yaw: 0 }));
  const study = { ...base, shelf: ["none", "none", "none"], architecture: { master: "near",
    lights: [{ kind: "ceiling", at: "centre", switch: "window", color: "#ffdd88", brightness: 1 }] } };
  await DB.batch(await publication(DB, 1, 101, room, study, null));
  const waiting = await ownerLayouts(DB, 1);
  assert.equal(waiting.conflict.item, "cabinet");
  const { defaults, home, obstruction, studyPlacements } = globalThis.BL.roomPlacement;
  const repaired = await edit(waiting, "resolve", "cabinet", home.cabinet);
  assert.ok(!repaired.conflict);
  const slot = repaired.slots[0];
  assert.deepEqual(studyPlacements(slot.base, slot.placements, room), {});
  assert.deepEqual(slot.placements, { rug, bed });
  // Moving just the table would silently reinstate the saved bed under a sitter.
  assert.match(obstruction("worktop", home.worktop, slot.base, slot.placements, room, true), /beanbag/);
  assert.equal(await edit(repaired, "place", "worktop", home.worktop), null);
  const fit = { x: -2, z: 0, yaw: 0 };
  const updated = await edit(repaired, "place", "rug", fit);
  assert.deepEqual(studyPlacements(slot.base, updated.slots[0].placements, room), { rug: fit });
  // Undo previews the study fallback and restores the ordinary coordinates.
  const fallback = defaults(slot.base, room, true).rug;
  assert.equal(await edit(updated, "place", "rug", fallback, { ...rug, z: 9 }), null);
  assert.equal(await edit(updated, "place", "rug", fallback, fit), null);
  const undone = await edit(updated, "place", "rug", fallback, rug);
  assert.deepEqual(undone.slots[0].placements, { rug, bed });
  assert.deepEqual(studyPlacements(slot.base, undone.slots[0].placements, room), {});
});

test("rule: standard and partitioned rooms let the owner reset every furnishing without blocking its neighbours", async () => {
  const { defaults, obstruction } = globalThis.BL.roomPlacement;
  for (const room of ["HQ-22", "B1-10"]) for (const partition of [false, true]) {
    const DB = memoryD1(new URL("../migrations/", import.meta.url));
    DB.raw.exec(`INSERT INTO players(id, login, created_at, last_login_at) VALUES (1, 'Studio', 1, 1);
      INSERT INTO character_repos(player_id, repo_id, checked_at) VALUES (1, 101, 1)`);
    const layout = { format: 1, room, palette: "lagoon", furniture: "writing-desk", rug: "diamond" };
    layout.architecture = { master: "side", lights: [{ kind: "ceiling", at: "centre", switch: "window", color: "#ffdd88", brightness: 1 }] };
    if (partition) layout.architecture.partition = { material: "timber" };
    await DB.batch(publishRoom(DB, 1, 101, layout));
    let state = await ownerLayouts(DB, 1);
    const place = (item, position) => editLayout(DB, 1, { action: "place", room, index: 0, item, position, version: state.version });
    for (const [item, position] of Object.entries(defaults(layout, room))) {
      state = await place(item, position);
      assert.ok(state, room + " partition=" + partition + " " + item);
      assert.deepEqual(state.slots[0].placements, {});
    }
    assert.equal(await place("rocker", { x: 0, z: -3.6, yaw: 0 }), null);
    if (!partition) {
      // A study reset stores no override. A moved rug must also fit the
      // wider ordinary footprint when the owner reopens the saved slot.
      const rug = defaults(layout, room, true).rug;
      assert.equal(obstruction("rug", rug, layout, {}, room, true), "");
      assert.equal(obstruction("rug", { ...rug, x: -2.2 }, layout, {}, room, true), "Too close to the wall");
      assert.equal(obstruction("rug", { ...rug, x: -2 }, layout, {}, room, true), "");
      // The monitor can hide the side switch even though the desk fits.
      const position = { x: -3.01, z: 2.48, yaw: 0 };
      assert.equal(await place("worktop", position), null);
      assert.equal(obstruction("worktop", position, { ...layout, furniture: "console" }), "");
      const architecture = { ...layout.architecture, master: "near" };
      assert.equal(obstruction("worktop", position, { ...layout, architecture }), "");
      architecture.lights = [{ ...architecture.lights[0], switch: "side" }];
      for (const yaw of [-10, 10])
        assert.equal(obstruction("worktop", { x: -2.9, z: 2.48, yaw }, { ...layout, architecture }), "Keep the light switch clear");
      assert.ok(await place("worktop", { x: -2.45, z: 2.48, yaw: 0 }));
    }
    if (partition) assert.equal(await place("rocker", { x: 1.93, z: room === "B1-10" ? -1.58 : -3.6, yaw: 0 }), null);
    if (partition && room === "B1-10") {
      layout.architecture.master = "near";
      layout.architecture.lights = [{ kind: "ceiling", at: "centre", switch: "side", color: "#ffdd88", brightness: 1 }];
      await DB.batch(await publication(DB, 1, 101, room, layout, null));
      state = await ownerLayouts(DB, 1);
      assert.equal(await place("cabinet", { x: -1.875, z: -0.75, yaw: -90 }), null);
      assert.ok(await place("cabinet", { x: -2.8, z: 0.25, yaw: 0 }));
    }
  }
});

test("regression: a cabinet that only fits the short entrance can be repaired privately after a move or new claim", async () => {
  for (const retained of [false, true]) {
    const DB = memoryD1(new URL("../migrations/", import.meta.url));
    DB.raw.exec(`INSERT INTO players(id, login, created_at, last_login_at) VALUES (1, 'Studio', 1, 1);
      INSERT INTO character_repos(player_id, repo_id, checked_at) VALUES (1, 101, 1)`);
    const source = "B1-10", room = "HQ-22", item = "cabinet";
    const layout = { format: 1, room: source, palette: "lagoon", furniture: "writing-desk", rug: "diamond",
      architecture: { partition: { material: "timber" } } };
    await DB.batch(publishRoom(DB, 1, 101, layout));
    const edit = (state, action, index, fields) => editLayout(DB, 1, { room: state.room, version: state.version, action, index, ...fields });
    const copy = await edit(await ownerLayouts(DB, 1), "duplicate", 0, { name: "Study" });
    const placed = await edit(copy, "place", 0, { item, position: { x: -2.8, z: 0.25, yaw: 0 } });
    const move = () => changeRoom({ DB }, 1, { action: "move", source, room });
    assert.equal(await move(), false);
    assert.equal((await ownerLayouts(DB, 1)).version, placed.version);
    if (retained) {
      DB.raw.exec("DELETE FROM main_room_claims WHERE player_id = 1");
      await DB.batch(publishRoom(DB, 1, 101, { format: 1, room }));
    } else {
      assert.ok(await edit(placed, "select", 1));
      assert.ok(await move());
    }
    const read = () => DB.raw.prepare("SELECT layout FROM main_room_claims WHERE player_id = 1").get().layout;
    const visible = read(), waiting = await ownerLayouts(DB, 1);
    assert.equal(waiting.conflict.item, item);
    assert.equal(await edit(waiting, "select", 0), null);
    const repaired = await edit(waiting, "resolve", 0, { item, position: globalThis.BL.roomPlacement.defaults(layout, room).cabinet });
    assert.equal(repaired.conflict, undefined);
    assert.equal(!!repaired.retained, retained);
    assert.equal(repaired.active, waiting.active);
    assert.equal(read(), visible);
    assert.ok(await edit(repaired, "select", 0));
  }
});

test("rule: only confirmed changes refresh admitted occupants and only affected players leave", async () => {
  const { commit } = await import("../src/bedroom-moves.js");
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  DB.raw.exec(`INSERT INTO players(id, login, created_at, last_login_at) VALUES (1, 'Studio', 1, 1);
    INSERT INTO character_repos(player_id, repo_id, checked_at) VALUES (1, 101, 1)`);
  const room = "HQ-22", angle = 23.04 * Math.PI / 180;
  const frame = { owner: 1, sin: Math.sin(angle), cos: Math.cos(angle), radius: 36.75 };
  const player = (id, x, z) => [id, { id, ws: id, visible: true, inHub: true, body: "studio", zone: "hq", y: -7,
    x: frame.sin * (frame.radius + z) - x * frame.cos, z: -frame.cos * (frame.radius + z) - x * frame.sin }];
  const players = new Map([player(1, 0, 0), player(2, -2, 3.25), player(3, 0, -2)]);
  const sent = [], moved = [];
  let lightingRefreshes = 0;
  const island = { players, env: { DB, BEDROOM_EDITOR: "1", SITE_ORIGIN: "http://localhost:8787" },
    refreshBedroomLighting() { lightingRefreshes++; },
    send: (ws, packet) => sent.push([ws, packet]), bedrooms: {
      rooms: new Map([[room, frame]]), occupants: () => [1, 2], evacuate: (key, ids) => moved.push([key, ids]) } };
  await DB.batch(publishRoom(DB, 1, 101, { format: 1, room, palette: "lagoon", furniture: "writing-desk", rug: "diamond" }));
  const { version } = await ownerLayouts(DB, 1);
  const item = "worktop", position = { x: -2, z: 3.25, yaw: 90 };
  const edit = { action: "layout", operation: "place", index: 0, room, item, position, version };
  assert.equal(await commit(island, 2, edit), null);
  players.get(2).interiorBusy = { key: room, i: 16 };
  assert.equal(await commit(island, 1, edit), null);
  assert.equal(sent.length, 0);
  assert.equal(lightingRefreshes, 0);
  players.get(2).interiorBusy = null;
  assert.ok(await commit(island, 1, edit));
  assert.equal(await commit(island, 1, edit), null);
  assert.deepEqual(moved, [[room, [2]]]);
  assert.deepEqual(sent.map(([id]) => id), [1, 2]);
  assert.equal(lightingRefreshes, 1);
  assert.deepEqual(sent[0][1], { t: "bedroom-changed", key: room });

  // Swap the two wall pieces. Neither can move first. A blocked second
  // piece or occupied desk must leave both the public room and draft base alone.
  const saved = await ownerLayouts(DB, 1);
  const cabinet = { x: -3.5, z: 1.62, yaw: 0 }, desk = { x: -3.12, z: -1.09, yaw: 0 };
  const changes = { cabinet: { position: cabinet }, worktop: { position: desk } };
  const batch = { action: "layout", operation: "arrange", index: 0, room, version: saved.version, changes };
  const visible = () => JSON.parse(DB.raw.prepare("SELECT layout FROM main_room_claims WHERE player_id = 1").get().layout).placements;
  assert.equal(await commit(island, 1, { ...batch, changes: { worktop: changes.worktop } }), null);
  assert.equal(await commit(island, 1, { ...batch, changes: { ...changes, rug: { position: { x: 5, z: 0, yaw: 0 } } } }), null);
  assert.equal(await commit(island, 1, { ...batch, changes: { ...changes, unknown: changes.cabinet } }), null);
  players.get(2).interiorBusy = { key: room, i: 16 };
  assert.equal(await commit(island, 1, batch), null);
  players.get(2).interiorBusy = null;
  assert.deepEqual(visible(), { worktop: position });
  assert.equal((await ownerLayouts(DB, 1)).version, saved.version);
  assert.equal(sent.length, 2);
  assert.equal(moved.length, 1);
  players.set(...player(2, cabinet.x, cabinet.z));
  const arranged = await commit(island, 1, batch);
  assert.deepEqual(arranged.slots[0].placements, { cabinet, worktop: desk });
  assert.deepEqual(visible(), arranged.slots[0].placements);
  assert.equal(await commit(island, 1, batch), null);
  assert.equal(sent.length, 4);
  assert.equal(lightingRefreshes, 2);
  assert.deepEqual(moved, [[room, [2]], [room, [2]]]);
});

test("regression: moving the study rug releases a hidden guest's old beanbag reservation", async t => {
  const { commit } = await import("../src/bedroom-moves.js");
  const { interiors } = await import("../src/protocol.js");
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  DB.raw.exec(`INSERT INTO players(id,login,created_at,last_login_at) VALUES(1,'Owner',1,1),(2,'Guest',1,1);
    INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES(1,101,1)`);
  const key = "HQ-22", f = bedroomFrame(key);
  await DB.batch(publishRoom(DB, 1, 101, { format: 1, room: key, palette: "lagoon", rug: "diamond",
    furniture: "writing-desk", shelf: ["none", "none", "none"], study: true }));
  const { version } = await ownerLayouts(DB, 1);
  const player = (id, x) => ({ id, body: "ooga", inHub: true, visible: true, bedroomPose: true, ws: { readyState: 1 },
    zone: f.zone, y: f.floor, x: f.radius * f.sin - x * f.cos, z: -f.radius * f.cos - x * f.sin });
  const guest = player(2, 2.65);
  const island = { players: new Map([[1, player(1, 0)], [2, guest]]), send() {},
    saveAttachment(p) { p.saved = structuredClone(p.interior); },
    env: { DB, SITE_ORIGIN: "http://localhost:8787", BEDROOM_EDITOR: "1", BEDROOM_ACCESS: "1", BEDROOM_INTERIORS: "1" },
    bedrooms: { rooms: new Map([[key, { ...f, owner: 1 }]]), occupants: () => [1, 2] } };
  await interiors.command(island, guest, { key, revision: version, slot: 0, seq: 1, i: 17 });
  guest.visible = false;
  interiors.presence(island, guest);
  assert.equal(guest.interior.until, null);
  const edit = { action: "layout", operation: "place", room: key, version, index: 0, item: "rug", position: { x: -2, z: 0, yaw: 0 } };
  assert.equal(await commit(island, 1, { ...edit, version: "stale" }), null);
  assert.equal(interiors.occupied(island, key, "sofa"), true);
  assert.ok(await commit(island, 1, edit));
  assert.equal(guest.saved, null);
  assert.equal(interiors.occupied(island, key, "sofa"), false);
});

test("regression: settlement invalidates a cached head and relinks import variations without replacing private designs", async t => {
  await import("../../src/js/contributor-identities.js");
  const { syncRepository } = await import("../src/character-repos.js");
  const { parseDesigns, provision } = await import("../src/bedroom-layouts.js");
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  const sha = "a".repeat(40), me = { id: 1, login: "Studio" };
  const env = { DB, BEDROOM_EDITOR: "1", SITE_ORIGIN: "http://localhost:8787" };
  DB.raw.exec(`INSERT INTO players(id, login, created_at, last_login_at) VALUES (1, 'Studio', 1, 1), (2, 'Holder', 1, 1);
    INSERT INTO character_repos(player_id, repo_id, checked_at, sync_id, head, verified_at) VALUES (1, 101, 1, 'sync', '${sha}', unixepoch());
    INSERT INTO main_room_holds(room_key, player_id, expires_at) VALUES ('HQ-22', 2, unixepoch() + 300)`);
  const room = "HQ-22";
  let file = { format: 1, room, palette: "lagoon", lighting: "amber",
    furniture: "writing-desk", art: "orchard", rug: "diamond", shelf: ["books", "apple", "plant"], welcome: "Study",
    layouts: [{ name: "Library", palette: "midnight" }] };
  const { primary, alternatives } = parseDesigns(JSON.stringify(file));
  await DB.batch([...publishRoom(DB, 1, 101, primary, null, "sync"), ...provision(DB, 1, 101, primary, alternatives, "sync")]);
  assert.equal(await ownerLayouts(DB, 1), null);
  const head = () => DB.raw.prepare("SELECT head FROM character_repos WHERE player_id = 1").get().head;
  const info = { id: 101, visibility: "public", full_name: "Studio/ooga", owner: { ...me, type: "User" } };
  let moveDuringRead = false;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (url.endsWith("/commits/HEAD")) {
      if (!init.headers["if-none-match"]) return new Response(sha);
      DB.raw.exec("DELETE FROM main_room_holds WHERE player_id = 2");
      return new Response(null, { status: 304 });
    }
    if (url.endsWith("/ooga.json")) return Response.json({ standard: 2, characters: [], mainRoom: true });
    if (url.endsWith("/room.json")) {
      if (moveDuringRead) await changeRoom(env, me.id, { action: "move", source: room, room: "HQ-23" });
      return Response.json(file);
    }
    return Response.json(info);
  });
  assert.equal(head(), sha);
  const unchanged = await syncRepository(env, me);
  assert.equal(unchanged.error, null);
  assert.equal(unchanged.head, null);
  assert.equal(head(), null);
  assert.equal((await syncRepository(env, me)).error, null);
  assert.equal(head(), sha);
  const original = await ownerLayouts(DB, 1);
  assert.equal(original.slots[1].name, "Library");
  const replacement = { ...primary, palette: "cedar" };
  file = { ...replacement, room: "HQ-23", layouts: [{ name: "Library" }, { name: "Cabin", lighting: "ice" }] };
  info.id = 202;
  const selected = { body: info, sha };
  assert.equal((await syncRepository(env, me, { selected })).error, null);
  const retained = await ownerLayouts(DB, 1);
  assert.ok(retained.retained);
  assert.notEqual(retained.version, original.version);
  assert.deepEqual(retained.slots.slice(0, 2), original.slots);
  assert.equal(retained.slots[2].name, "Cabin");
  assert.equal(retained.slots[2].base.lighting, "ice");
  assert.equal(await editLayout(DB, 1, { room, version: retained.version, action: "rename", index: 0, name: "Old" }), null);
  assert.deepEqual(JSON.parse(DB.raw.prepare("SELECT layout FROM main_room_claims").get().layout), replacement);
  assert.equal((await syncRepository(env, me, { selected, force: true })).error, null);
  const again = await ownerLayouts(DB, 1);
  assert.deepEqual(again.slots, retained.slots);
  const chosen = await editLayout(DB, 1, { room, version: again.version, action: "select", index: 2 });
  assert.equal(chosen.active, 2);
  assert.ok(!chosen.retained);
  assert.equal(chosen.source.palette, "cedar");
  // A move during the fetch leaves no publication batch to refresh.
  moveDuringRead = true;
  const stale = await syncRepository(env, me, { selected: { body: info, sha: "b".repeat(40) }, force: true });
  assert.equal(stale.error, "Room changed during publication. Check again.");
  assert.equal(head(), null);
  const moved = await ownerLayouts(DB, 1);
  assert.equal(moved.room, "HQ-23");
  assert.deepEqual(moved.slots, chosen.slots);
});

test("regression: a backup winner can publish or withdraw in the sync that expires the hold", async t => {
  await import("../../src/js/contributor-identities.js");
  const { syncRepository } = await import("../src/character-repos.js");
  const me = { id: 1, login: "Studio" }, room = "HQ-22";
  const body = { id: 101, visibility: "public", full_name: "Studio/ooga", owner: { ...me, type: "User" } };
  const base = { format: 1, room, palette: "lagoon", lighting: "amber", furniture: "writing-desk",
    art: "orchard", rug: "diamond", shelf: ["books", "apple", "plant"], welcome: "Before" };
  const current = { ...base, welcome: "After" };
  let file;
  t.mock.method(globalThis, "fetch", async url => url.endsWith("/room.json") ? Response.json(file) : new Response(null, { status: 404 }));
  for (const editor of [false, true]) for (const withdraw of [false, true]) {
    const DB = memoryD1(new URL("../migrations/", import.meta.url));
    DB.raw.exec(`INSERT INTO players(id, login, created_at, last_login_at) VALUES (1, 'Studio', 1, 1), (2, 'Holder', 1, 1);
      INSERT INTO character_repos(player_id, repo_id, checked_at, head) VALUES (1, 101, 1, '${"a".repeat(40)}');
      INSERT INTO main_room_holds(room_key, player_id, expires_at) VALUES ('HQ-22', 2, unixepoch() + 300)`);
    await DB.batch(publishRoom(DB, 1, 101, base));
    DB.raw.exec("UPDATE main_room_holds SET expires_at = unixepoch() - 1");
    const env = { DB, ...(editor ? { BEDROOM_EDITOR: "1", SITE_ORIGIN: "http://localhost:8787" } : {}) };
    file = editor ? { ...current, layouts: [{ name: "Cabin", palette: "cedar" }] } : current;
    const manifest = { standard: 2, characters: [], ...(!withdraw && { mainRoom: true }) };
    const result = await syncRepository(env, me, { selected: { body, sha: "b".repeat(40), manifest } });
    assert.equal(result.error, null);
    const claim = DB.raw.prepare("SELECT room_key, layout FROM main_room_claims WHERE player_id = 1").get();
    assert.equal(claim.room_key, room);
    assert.deepEqual(JSON.parse(claim.layout), withdraw ? null : current);
    if (editor && !withdraw) assert.equal((await ownerLayouts(DB, 1)).slots[1].name, "Cabin");
  }
});

test("regression: a corrected publication replaces a quarantined room while edits and repeat publications stay blocked", async () => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  DB.raw.exec(`INSERT INTO players(id, login, created_at, last_login_at) VALUES (1, 'Studio', 1, 1);
    INSERT INTO character_repos(player_id, repo_id, checked_at) VALUES (1, 101, 1)`);
  const room = "HQ-22", base = { format: 1, room, palette: "lagoon", furniture: "writing-desk", rug: "diamond" };
  await DB.batch(publishRoom(DB, 1, 101, base));
  const { version } = await ownerLayouts(DB, 1);
  DB.raw.prepare("INSERT INTO appearance_quarantine(revision,player_id,kind,subject,created_at) VALUES (?,1,'room',?,unixepoch())")
    .run(version, room);
  assert.equal(await ownerLayouts(DB, 1), null);
  assert.equal(await editLayout(DB, 1, { room, version, index: 0, action: "place", item: "worktop",
    position: { x: -2, z: 3.25, yaw: 90 } }), null);
  const publish = async layout => (await DB.batch(await publication(DB, 1, 101, room, layout, null)))[0].meta.changes;
  assert.equal(await publish(base), 0);
  assert.equal(await publish({ ...base, palette: "cedar" }), 1);
  assert.equal((await ownerLayouts(DB, 1)).slots[0].base.palette, "cedar");
  const edit = async (action, index, fields) => editLayout(DB, 1, {
    room, version: (await ownerLayouts(DB, 1)).version, action, index, ...fields });
  const quarantineCurrent = async () => {
    const { appearances } = await import("../src/appearance-revisions.js");
    const [current] = await appearances(DB, "room", room);
    DB.raw.prepare("INSERT INTO appearance_quarantine(revision,player_id,kind,subject,created_at) VALUES (?,1,'room',?,unixepoch())")
      .run(current.revision, room);
    assert.equal(await ownerLayouts(DB, 1), null);
  };
  await edit("duplicate", 0, { name: "Study" });
  await edit("select", 1);
  await quarantineCurrent();
  assert.equal(await publish({ ...base, palette: "cedar" }), 0);
  assert.equal(await publish({ ...base, palette: "midnight" }), 1);
  const corrected = await ownerLayouts(DB, 1);
  assert.equal(corrected.active, 0);
  assert.equal(corrected.slots[1].base.palette, "cedar");
  assert.equal(await edit("select", 1), null);
  await edit("duplicate", 0, { name: "Night" });
  await edit("select", 2);
  await edit("delete", 0);
  await quarantineCurrent();
  assert.equal(await publish({ ...base, palette: "midnight", rug: "stripe" }), 1);
  const recovered = await ownerLayouts(DB, 1);
  assert.ok(recovered.retained);
  assert.deepEqual(recovered.slots.map(s => s.name), ["Study", "Night"]);
  assert.equal(await edit("select", 1), null);
  const extra = { name: "Cabin", repository: "Cabin", base: { ...recovered.source, lighting: "ice" }, placements: {} };
  await DB.batch(await publication(DB, 1, 101, room, { ...base, palette: "midnight", rug: "stripe" }, null, [extra]));
  assert.equal((await edit("select", 2)).slots[2].name, "Cabin");
});

test("contract: repository alternatives stay private and preserve per-slot settings through rename, deletion and duplication", async () => {
  const { parseDesigns, provision } = await import("../src/bedroom-layouts.js");
  const { commit } = await import("../src/bedroom-moves.js");
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  DB.raw.exec(`INSERT INTO players(id, login, created_at, last_login_at) VALUES (1, 'Studio', 1, 1);
    INSERT INTO character_repos(player_id, repo_id, checked_at, sync_id) VALUES (1, 101, 1, 'sync');
    CREATE TABLE IF NOT EXISTS bedroom_lighting(owner INTEGER, slot INTEGER, bits INTEGER, version INTEGER, PRIMARY KEY(owner,slot));
    CREATE TABLE IF NOT EXISTS bedroom_interiors(owner INTEGER, slot INTEGER, bits INTEGER, version INTEGER, PRIMARY KEY(owner,slot));
    INSERT INTO bedroom_interiors VALUES (1, 0, 31, 1), (1, 1, 23, 4), (1, 2, 17, 5);
    INSERT INTO bedroom_lighting VALUES (1, 0, 7, 1), (1, 1, 4, 3), (1, 2, 9, 2)`);
  const room = "HQ-22", base = { format: 1, room, palette: "lagoon", lighting: "amber", furniture: "writing-desk",
    art: "orchard", rug: "diamond", shelf: ["books", "apple", "plant"], welcome: "Window study" };
  const parse = layouts => parseDesigns(JSON.stringify({ ...base, layouts }));
  assert.throws(() => parse([{ name: "Guest", room: "HQ-23" }]));
  assert.throws(() => parse([{ name: "Guest", architecture: { guests: ["Someone"] } }]));
  const { primary, alternatives } = parse([{ name: "Library", palette: "midnight" }, { name: "Cabin", palette: "cedar" }]);
  await DB.batch([...publishRoom(DB, 1, 101, primary, null, "sync"), ...provision(DB, 1, 101, primary, alternatives, "sync")]);
  const active = () => JSON.parse(DB.raw.prepare("SELECT layout FROM main_room_claims WHERE player_id = 1").get().layout);
  assert.deepEqual(active(), base);
  const refreshes = [];
  const island = { players: new Map(), env: { DB, BEDROOM_EDITOR: "1", SITE_ORIGIN: "http://localhost:8787" },
    refreshBedroomLighting: (key, replace) => refreshes.push([key, replace]) };
  const edit = async (operation, index, name) => commit(island, 1, {
    room, version: (await ownerLayouts(DB, 1)).version, action: "layout", operation, index, name });
  await edit("rename", 2, "Reading nook");
  await edit("select", 2);
  await edit("delete", 1);
  const updated = parse([{ name: "Cabin", palette: "cedar", lighting: "ice" }]);
  await DB.batch(await publication(DB, 1, 101, room, updated.primary, "sync", updated.alternatives));
  assert.deepEqual(active(), { ...base, palette: "cedar", lighting: "ice" });
  const library = await edit("duplicate", 1, "Copy");
  assert.equal(library.slots[1].name, "Reading nook");
  assert.deepEqual(DB.raw.prepare("SELECT bits FROM bedroom_lighting ORDER BY slot").all().map(r => r.bits), [7, 9, 9]);
  const mechanisms = () => DB.raw.prepare("SELECT slot, bits, version FROM bedroom_interiors ORDER BY slot").all()
    .map(r => [r.slot, r.bits, r.version]);
  assert.deepEqual(mechanisms(), [[0, 31, 1], [1, 17, 6], [2, 17, 7]]);
  // Restoring an unchanged linked preset resets only its own switches and
  // mechanisms, even though the public room revision cannot signal a change.
  const before = active();
  assert.ok(await edit("restore", 1));
  assert.deepEqual(active(), before);
  assert.deepEqual(mechanisms(), [[0, 31, 1], [2, 17, 7]]);
  assert.deepEqual(DB.raw.prepare("SELECT bits FROM bedroom_lighting ORDER BY slot").all().map(r => r.bits), [7, 9]);
  assert.deepEqual(refreshes, [[room, false], [room, true], [room, false], [room, false], [room, true]]);
});

test("contract: The Den and a linked design share one door and only the owner sees the saved choices", async t => {
  await import("../../src/js/contributor-identities.js");
  const { handleCharacterRepos } = await import("../src/character-repos.js");
  const { routeFixture } = await import("./routes.mjs");
  const { handleApi } = routeFixture({ cast: [{ handle: "Bitclank-Bill",
    joined_at: "2026-01-01T00:00:00Z", last_commit_at: "2026-02-01T00:00:00Z" }] });
  const { createSession } = await import("../src/db.js");
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  const id = 185141343, origin = "http://localhost:8787";
  const env = { DB, OPEN_JOINING: "1", CHARACTER_REPOS: "1", BEDROOM_ACCESS: "1", BEDROOM_EDITOR: "1", SITE_ORIGIN: origin };
  const url = new URL("/api/characters/published?rooms=1", origin);
  const feed = async () => (await handleCharacterRepos(new Request(url), env, url)).json();
  // Model the existing ordinary claim taking precedence over B1 6 in 0048.
  DB.raw.exec(`DELETE FROM bedroom_legacy WHERE player_id = 185141343;
    INSERT INTO players(id,login,created_at,last_login_at) VALUES(185141343,'Studio',1,1),(2,'Visitor',1,1);
    INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES(185141343,101,1),(2,202,1)`);
  const base = { format: 1, room: "HQ-13", palette: "lagoon", lighting: "amber", furniture: "console",
    art: "orchard", rug: "diamond", shelf: ["books", "apple", "plant"], welcome: "Welcome" };
  await DB.batch(publishRoom(DB, id, 101, base));
  DB.raw.exec("INSERT INTO bedroom_guests VALUES(185141343,2)");
  const profile = async (account, extra) => {
    const headers = { origin, cookie: "obl_session=" + await createSession(DB, account, "fixture") };
    const endpoint = new URL("/api/bedroom", origin);
    const res = await handleApi(new Request(endpoint, {
      method: "POST", headers, body: JSON.stringify({ action: "profile", account, ...extra })
    }), env, endpoint);
    assert.equal(res.status, 200);
    return res.json();
  };
  const edit = (state, action, index, fields) => editLayout(DB, id, { action, index, room: state.room, version: state.version, ...fields });
  const home = await ownerLayouts(DB, id);
  assert.deepEqual((await profile(id)).saved, { names: ["Home", "The Den"], active: 0 });
  assert.equal((await profile(2)).saved, undefined);
  assert.equal((await profile(id, { login: "Visitor" })).saved, undefined);
  assert.equal((await feed()).denReserved, true);
  assert.deepEqual((await feed()).rooms[0].layout, base);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM bedroom_layouts").get().n, 0);
  const position = { x: -2, z: 3.25, yaw: 90 };
  const placed = await edit(home, "place", 0, { item: "worktop", position });
  assert.equal(await edit(home, "select", 1), null);
  assert.equal(await edit(placed, "delete", 1), null);
  assert.equal(await editLayout(DB, 2, { ...placed, index: 1, action: "select" }), null);
  const den = await edit(placed, "select", 1);
  assert.equal(await edit(den, "delete", 0), null);
  assert.equal(await edit(den, "restore", 1), null);
  const renamed = await edit(den, "rename", 1, { name: "Private retreat" });
  await DB.batch(await publication(DB, id, 101, base.room, { ...base, welcome: "Updated" }, null));
  assert.equal(await edit(renamed, "select", 0), null);
  assert.ok(await changeRoom(env, id, { action: "move", source: base.room, room: "HQ-22" }));
  const moved = await feed();
  assert.deepEqual(moved.rooms, [{ key: "HQ-22", owner: "Studio", portable: true,
    layout: { format: 1, room: "HQ-22" }, builtIn: "den" }]);
  assert.equal(moved.denReserved, true);
  assert.deepEqual((await profile(id)).saved, { names: ["Home", "Private retreat"], active: 1 });
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM bedroom_owners WHERE player_id = ?").get(id).n, 1);
  assert.equal(DB.raw.prepare("SELECT guest FROM bedroom_guests WHERE owner = ?").get(id).guest, 2);
  await edit(await ownerLayouts(DB, id), "select", 0);
  const [back] = (await feed()).rooms;
  assert.equal(back.builtIn, undefined);
  assert.deepEqual(back.placements.worktop, position);
  assert.equal(back.layout.welcome, "Updated");
  // A pre-existing full library takes precedence. Freeing a slot admits
  // the fixed design without overwriting a copy or changing the selection.
  const full = await ownerLayouts(DB, id);
  const saved = JSON.parse(DB.raw.prepare("SELECT designs FROM bedroom_layouts WHERE player_id = ?").get(id).designs);
  saved.slots.splice(1, 1, ...["The Den", "Study"].map(name => ({ name, base: saved.source, placements: {} })));
  saved.active = 2;
  DB.raw.prepare("UPDATE bedroom_layouts SET designs = ?, version = 'earlier' WHERE player_id = ?").run(JSON.stringify(saved), id);
  assert.deepEqual((await profile(id)).saved, { names: ["Home", "The Den", "Study"], active: 2 });
  assert.equal(await edit(full, "select", 1), null);
  const freed = await edit(await ownerLayouts(DB, id), "delete", 1);
  assert.equal(freed.slots[freed.active].name, "Study");
  assert.equal(freed.slots[2].base.builtIn, "den");
  env.BEDROOM_EDITOR = "0";
  assert.equal((await profile(id)).saved, undefined);
  assert.equal((await feed()).denReserved, undefined);
});

test("missing room file or repository relink retains an imported original", async t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  const id=289396684, room="0,-7,23.25";
  DB.raw.exec(`INSERT INTO players(id,login,created_at,last_login_at) VALUES(${id},'Cabin',1,1);
    UPDATE character_repos SET repo_id=101 WHERE player_id=${id}`);
  const initial = await ownerLayouts(DB,id);
  assert.equal(initial.slots[initial.active].base.builtIn,"bedroom");
  await DB.batch(publishRoom(DB,id,101,null));
  assert.equal(JSON.parse(DB.raw.prepare("SELECT layout FROM main_room_claims WHERE player_id=?").get(id).layout).builtIn,"bedroom");
  DB.raw.prepare("UPDATE character_repos SET repo_id=102 WHERE player_id=?").run(id);
  const after=await ownerLayouts(DB,id);
  assert.equal(after.slots[after.active].base.builtIn,"bedroom");
  assert.ok(await editLayout(DB,id,{action:"select",room,index:after.active,version:after.version}));
});

test("rule: HQ 4 keeps Home and its protected original through two designs, a relink and withdrawal", async t => {
  const { detachArt, provision } = await import("../src/bedroom-layouts.js");
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  const id = 289396684, room = "0,-7,23.25", home = { format: 1, room };
  DB.raw.exec(`INSERT INTO players(id,login,created_at,last_login_at) VALUES(${id},'Cabin',1,1),(2,'Guest',1,1);
    UPDATE character_repos SET repo_id=101 WHERE player_id=${id};
    INSERT INTO bedroom_guests VALUES(${id},2)`);
  const library = () => ownerLayouts(DB, id, true);
  const edit = async (action, index, name) => editLayout(DB, id, { action, index, room, version: (await library()).version, name }, false, true);
  const pair = ["Cabin", "Living"].map((name, i) => ({ name, repository: name, file: i ? "room-data-2.json" : "room-data.json",
    base: { format: 1, room: null, interior: String(i).repeat(64) }, placements: {}, art: name }));
  const publish = async (slots, repo = 101) => DB.batch(await publication(DB, id, repo, room, home, null, slots));
  assert.ok(await edit("select", 1));
  assert.ok(await edit("rename", 1, "Original"));
  await publish(pair);
  const active = await library();
  assert.equal(active.slots[active.active].base.builtIn, "bedroom");
  assert.ok(await edit("select", 2));
  await publish(pair);
  const full = await library();
  assert.deepEqual(full.slots.map(s => s.name), ["Home", "Living", "Cabin"]);
  assert.equal(full.active, 2);
  assert.equal(await edit("delete", 0), null);
  assert.equal(await edit("rename", 2, "Original"), null);
  await publish([pair[0]]);
  const back = await library();
  assert.equal(back.slots[back.active].name, "Cabin");
  assert.equal(back.slots[2].name, "Original");
  assert.equal(back.slots[2].base.builtIn, "bedroom");
  assert.equal(await edit("delete", 2), null);
  assert.ok(await edit("select", 2));
  await DB.batch([DB.prepare("UPDATE character_repos SET repo_id=102, sync_id='new' WHERE player_id=?").bind(id),
    ...publishRoom(DB, id, 102, home, undefined, "new"),
    ...detachArt(DB, "SELECT ?", id), ...provision(DB, id, 102, home, pair, "new")]);
  const linked = await library();
  assert.ok(linked.retained);
  assert.deepEqual(linked.slots.map(s => s.name), ["Home", "Living", "Cabin"]);
  assert.ok(await edit("select", 2));
  await publish([], 102);
  const restored = await library();
  assert.deepEqual(restored.slots.map(s => s.name), ["Home", "Original"]);
  assert.equal(restored.active, 0);
  assert.equal(DB.raw.prepare("SELECT guest FROM bedroom_guests WHERE owner = ?").get(id).guest, 2);
});

test("withdrawal deletes original owner's stored room rollback and retains ordinary source", async t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  const {withdrawAll}=await import("../src/character-repos.js");
  const id=289396684, room="0,-7,23.25";
  DB.raw.exec(`INSERT INTO players(id,login,created_at,last_login_at) VALUES(${id},'Cabin',1,1);
    UPDATE character_repos SET repo_id=101 WHERE player_id=${id}`);
  const insert=()=>DB.raw.prepare("INSERT INTO appearance_previous(kind,subject,player_id,layout,expires) VALUES('room',?,?,?,unixepoch()+604800)").run(room,id,JSON.stringify({format:1,room,interior:"a".repeat(64)}));
  const previous=()=>DB.raw.prepare("SELECT count(*) AS n FROM appearance_previous WHERE kind='room' AND subject=?").get(room).n;
  DB.raw.prepare("DELETE FROM appearance_previous WHERE kind='room' AND subject=?").run(room);
  insert();
  await DB.batch(publishRoom(DB,id,101,null));
  assert.equal(previous(),0);
  assert.equal(JSON.parse(DB.raw.prepare("SELECT layout FROM main_room_claims WHERE player_id=?").get(id).layout).builtIn,"bedroom");
  insert();
  await withdrawAll({DB},id);
  assert.equal(previous(),0);
  DB.raw.prepare("UPDATE character_repos SET repo_id=102 WHERE player_id=?").run(id);
  const act=async(action,index,extra={})=>{
    const state=await ownerLayouts(DB,id);
    return editLayout(DB,id,{action,index,room,version:state.version,...extra});
  };
  assert.ok(await act("select",0));
  assert.ok(await act("duplicate",0,{name:"Copy"}));
  assert.ok(await act("select",2));
  assert.ok(await act("restore",2));
  assert.equal((await ownerLayouts(DB,id)).slots[2].base.builtIn,undefined);
  assert.ok(await act("select",1));
  assert.ok(await act("delete",2));
});
