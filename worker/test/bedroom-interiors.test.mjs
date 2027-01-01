// Stage 1 supplies the ownership view and private guest relation. Recreate
// just those boundaries here so this draft can run independently on rock.
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import "../../src/js/math.js";
import { equipmentDatabase } from "./equipment-fixture.mjs";
import { revisionOf } from "../src/appearance-revisions.js";
import { bedroomFrame, parseMainRoom } from "../src/main-room.js";
import { parseClientMessage, interiors } from "../src/protocol.js";

const key = "HQ-12";
const fixture = async (t, placements, shelf = ["plant","books","apple"], study) => {
  const DB = equipmentDatabase(), { sql } = DB;
  t.after(() => sql.close());
  sql.exec(`CREATE TABLE main_room_claims(player_id INTEGER PRIMARY KEY, room_key TEXT, layout TEXT);
    CREATE VIEW bedroom_owners AS SELECT player_id, room_key FROM main_room_claims;
    CREATE TABLE appearance_owners(player_id INTEGER PRIMARY KEY, token TEXT);
    CREATE TABLE appearance_quarantine(revision TEXT);
    CREATE TABLE character_blocks(player_id INTEGER);
    CREATE TABLE bedroom_guests(owner INTEGER, guest INTEGER);
    CREATE TABLE bedroom_privacy(player_id INTEGER, dnd INTEGER, suspend INTEGER);
    CREATE TABLE bedroom_layouts(player_id INTEGER, designs TEXT);
    INSERT INTO players(id,login,created_at,last_login_at) VALUES (1,'home',1,1),(2,'guest',1,1),(3,'visitor',1,1);
    INSERT INTO appearance_owners VALUES (1,'token');
    INSERT INTO bedroom_guests VALUES (1,2);`);
  sql.exec(readFileSync(new URL("../migrations/0051_bedroom_interiors.sql", import.meta.url), "utf8"));
  const layout = JSON.stringify({ format: 1, room: key, palette: "lagoon", welcome: "Hello", art: "orchard",
    rug: "diamond", lighting: "amber", furniture: "writing-desk", shelf, placements, study });
  sql.prepare("INSERT INTO main_room_claims VALUES (1,?,?)").run(key, layout);
  const revision = await revisionOf({ kind: "room", subject: key, token: "token", layout });
  const room = { env: { DB, SITE_ORIGIN: "http://localhost:8787", BEDROOM_ACCESS: "1", BEDROOM_INTERIORS: "1" },
    players: new Map(), hostId: 1, scheduleFlush() {},
    saveAttachment(p) { p.saved = structuredClone(p.interior); }, send(ws, frame) { ws.frames.push(frame); } };
  const f = bedroomFrame(key);
  const move = (p, x, z, y = 0) => Object.assign(p, { x: -x * f.cos + (f.radius + z) * f.sin,
    z: -x * f.sin - (f.radius + z) * f.cos, y: f.floor + y });
  const [owner, guest, visitor] = [1,2,3].map(id => {
    const p = { id, ws: { readyState: 1, frames: [] }, inHub: true, visible: true, body: "ooga", bedroomPose: true, zone: f.zone };
    room.players.set(id, p);
    return move(p, 1.15, 2.625);
  });
  let serial = 0;
  const act = async (p, i, extra) => {
    const seq = ++serial;
    const msg = parseClientMessage(JSON.stringify({ t: "interior", key, revision, seq, slot: 0, version: 0, i, on: true, ...extra }));
    await interiors.command(room, p, msg);
    return p.ws.frames.find(frame => frame.seq === seq);
  };
  return { room, sql, move, act, owner, guest, visitor, revision };
};

test("rule: a visitor can sit but a revoked account or a stale layout cannot operate furnishings", async t => {
  const { room, sql, move, act, guest, visitor, owner, revision } = await fixture(t);
  move(visitor, -1.3, 1.5);
  assert.equal((await act(visitor, 5)).ok, false);
  assert.equal((await act(visitor, 16)).ok, true);
  assert.equal(interiors.occupied(room, key, "worktop"), true);
  assert.equal(await interiors.withLayoutEdit(room, key, "worktop", () => true), null);
  interiors.leave(room, visitor);
  assert.equal(interiors.occupied(room, key, "worktop"), false);
  await interiors.withLayoutEdit(room, key, "worktop", async () => {
    assert.equal(await act(visitor, 16), undefined);
  });
  assert.equal((await act(guest, 5)).ok, false);
  move(guest, -1.3, 1.5);
  const drawer = await act(guest, 5);
  assert.equal(drawer.version, 1);
  assert.ok(drawer.bits & 32);
  assert.equal(owner.ws.frames.at(-1).bits, drawer.bits);
  assert.equal(owner.ws.frames.at(-1).operate, undefined);
  assert.equal((await act(guest, 5, { on: false })).ok, false);
  sql.exec("DELETE FROM bedroom_guests");
  assert.equal((await act(guest, 5, { version: 1, on: false })).ok, false);
  assert.equal((await act(owner, -1)).bits, drawer.bits);
  room.env.BEDROOM_EDITOR = "1";
  sql.exec(`INSERT INTO bedroom_layouts VALUES (1,'{"active":1}')`);
  assert.equal((await act(owner, -1)).bits & 32, 0);
  const sent = [], BL = { net: { state: { interiors: true, selfId: visitor.id }, interior: msg => sent.push(msg) } };
  runInNewContext(readFileSync(new URL("../../src/js/bedroom-use.js", import.meta.url), "utf8"), { window: { BL }, document: { hidden: false } });
  let revoked = 0;
  const client = BL.bedroomUse.create({ key, revision }, () => {}, () => revoked++, () => {});
  const deliver = async () => {
    const { i, seq, slot } = sent.shift();
    const frame = await act(visitor, i, { slot });
    client.receive({ ...frame, seq });
    return frame;
  };
  client.step(0, true, true);
  await deliver();
  client.request(16, true, () => true);
  assert.equal((await deliver()).ok, true);
  assert.equal(client.held, 16);
  move(guest, 40, 40);
  const count = guest.ws.frames.length;
  sql.exec(`UPDATE bedroom_layouts SET designs='{"active":0}'; DELETE FROM bedroom_interiors`);
  client.step(5, true, true);
  assert.equal((await deliver()).taken[0][1], visitor.id);
  assert.equal(client.held, 16);
  assert.equal(revoked, 0);
  assert.deepEqual(sent, []);
  assert.equal(visitor.saved.slot, 0);
  interiors.refreshLayout(room, key, 0);
  assert.equal(visitor.saved.slot, 0);
  assert.equal((await act(visitor, -1)).taken[0][1], visitor.id);
  assert.equal(guest.ws.frames.length, count);
  const pending = act(owner, -1);
  interiors.refreshLayout(room, key);
  assert.equal(await pending, undefined);
  assert.equal(visitor.saved, null);
  assert.deepEqual(visitor.ws.frames.at(-1), { t: "interior", key, refresh: true });
  assert.equal((await act(owner, -1)).version, 0);
  sql.prepare("INSERT INTO appearance_quarantine VALUES (?)").run(revision);
  assert.equal((await act(owner, -1)).denied, true);

  const claim = JSON.stringify(parseMainRoom(JSON.stringify({ format: 1, room: key })));
  sql.prepare("UPDATE main_room_claims SET layout = ?").run(claim);
  const empty = await revisionOf({ kind: "room", subject: key, token: "token", layout: claim });
  move(visitor, -2.42, -3);
  assert.equal((await act(visitor, 17, { revision: empty })).denied, true);
  assert.equal((await act(owner, 20, { revision: empty })).denied, true);
  move(owner, 2.87, -1.05);
  assert.equal((await act(owner, 10, { revision: empty })).denied, true);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM bedroom_interiors").get().n, 0);
  assert.equal(await interiors.withLayoutEdit(room, key, null, () => true), true);
});

test("contract: only the selected personal chairs can be reserved and a room change cancels a claim", async t => {
  const { room, sql, act, move, guest, visitor } = await fixture(t);
  Object.assign(room.env, { ENVIRONMENT: "local", BEDROOM_EDITOR: "1", BEDROOM_PRIVACY: "1" });
  const door = { key, owner: 1, guests: new Set([guest.id]) };
  room.bedrooms = { rooms: new Map([[key, door]]) };
  const art = JSON.stringify({
    format: "obl-interior-1", name: "Chairs", frame: { width: 7.5, depth: 9, height: 4.25 },
    pictures: [], interactions: [1, .5, .35, .75, .6, .4].map((height, j) =>
      ({ id: "seat-" + j, kind: "seat", at: [-2, height, j - 3], yaw: 0 })),
    geometries: [{ verts: Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer).toString("base64"),
      index: Buffer.from(new Uint32Array([0, 1, 2]).buffer).toString("base64"), sizes: "Aw==", colors: "AAAA", emissive: "AAAAAAAAAAA=" }],
    nodes: [{ name: "stone", geometry: 0, place: "room", position: [-3, 0, 1], rotation: [0, 0, 0], scale: [1, 1, 1], day: 1, night: 0 }]
  });
  const { publication, digest, chairs } = globalThis.BL.roomData;
  assert.deepEqual(chairs(publication(art)).map(a => a.id), ["seat-1", "seat-2", "seat-3", "seat-4"]);
  const base = { format: 1, room: null, interior: await digest(art) };
  const layout = JSON.stringify({ ...base, room: key });
  const revision = await revisionOf({ kind: "room", subject: key, token: "token", layout });
  sql.prepare("UPDATE main_room_claims SET layout = ?").run(layout);
  const select = (active, text = art) => sql.prepare("UPDATE bedroom_layouts SET designs = ?")
    .run(JSON.stringify({ active, slots: [{}, { base, art: text }] }));
  sql.exec("INSERT INTO bedroom_layouts VALUES (1, '{}')");
  select(1);
  const request = (p, i) => act(p, i, { revision, slot: 1 });
  for (const p of [visitor, guest]) move(p, -1, -2);
  assert.equal((await request(visitor, -1)).denied, true);
  room.env.PERSONAL_ROOM_ART = "1";
  assert.equal((await request(visitor, 16)).ok, false);
  visitor.bedroom = guest.bedroom = door;
  assert.equal((await request(guest, 5)).denied, true);
  assert.equal((await request(guest, 20)).denied, true);
  assert.equal((await request(guest, 19)).ok, false);
  assert.equal((await act(guest, 16, { revision })).ok, false);
  select(0);
  assert.equal((await request(guest, 16)).denied, true);
  select(1, art + " ");
  assert.equal((await request(guest, 16)).ok, false);
  select(1);
  const players = [guest, visitor];
  const replies = await Promise.all(players.map(p => request(p, 16)));
  assert.equal(replies.filter(r => r.ok).length, 1);
  const winner = players[replies.findIndex(r => r.ok)];
  assert.equal(winner.saved.i, 16);
  assert.deepEqual((await request(winner, -1)).taken, [[16, winner.id]]);
  winner.bedroom = null;
  interiors.pose(room, winner);
  assert.equal(winner.saved, null);
  winner.bedroom = door;
  const pending = request(visitor, 16);
  interiors.refreshLayout(room, key);
  assert.equal(await pending, undefined);
  assert.equal(interiors.occupied(room, key), false);
  assert.equal((await request(visitor, 16)).ok, true);
  interiors.refreshLayout(room, key);
  assert.equal(visitor.saved, null);
  sql.prepare("INSERT INTO appearance_quarantine VALUES (?)").run(revision);
  assert.equal((await request(visitor, 16)).denied, true);
});

test("regression: retaining a saved design isolates its furnishings even during a pending write", async t => {
  const { room, sql, move, act, owner } = await fixture(t);
  room.env.BEDROOM_EDITOR = "1";
  sql.exec(`INSERT INTO bedroom_layouts VALUES (1,'{"active":1}')`);
  move(owner, -1.3, 1.5);
  const opened = await act(owner, 5, { slot: 1 });
  assert.equal(opened.version, 1);
  const { DB } = room.env, { prepare } = DB;
  DB.prepare = query => {
    if (query.startsWith("INSERT INTO bedroom_interiors"))
      sql.exec(`UPDATE bedroom_layouts SET designs='{"active":1,"retained":1}'`);
    return prepare(query);
  };
  const close = await act(owner, 5, { slot: 1, version: 1, on: false });
  assert.equal(close.ok, false);
  assert.equal((await act(owner, -1)).denied, true);
  sql.exec(`UPDATE bedroom_layouts SET designs='{"active":1}'`);
  const restored = await act(owner, -1);
  assert.equal(restored.bits, opened.bits);
  assert.equal(restored.version, 1);
});

test("regression: committed changes reach nearby players after the sender leaves unless the layout was replaced", async t => {
  const { room, sql, move, act, owner, guest } = await fixture(t);
  move(guest, 2.87, -1.05);
  const { DB } = room.env, { prepare } = DB;
  // Pause between SQLite committing the conditional write and D1 returning it.
  let after;
  DB.prepare = query => query.startsWith("INSERT INTO bedroom_interiors") ? {
    bind: (...args) => ({ first: async () => {
      const result = await prepare(query).bind(...args).first();
      after();
      return result;
    } })
  } : prepare(query);
  after = () => {
    guest.visible = false;
    interiors.leave(room, guest);
  };
  assert.equal(await act(guest, 10), undefined);
  assert.equal(owner.ws.frames.length, 1);
  const frame = owner.ws.frames[0];
  assert.equal(frame.version, 1);
  assert.equal(frame.cue, 10);
  assert.ok(frame.bits & (1 << 10));
  assert.equal(guest.ws.frames.length, 0);

  guest.visible = true;
  after = () => {
    sql.exec("DELETE FROM bedroom_interiors");
    interiors.refreshLayout(room, key);
  };
  assert.equal(await act(guest, 10, { version: 1, on: false }), undefined);
  assert.equal(owner.ws.frames.length, 2);
  assert.equal(owner.ws.frames[1].refresh, true);
  assert.equal((await act(owner, -1)).version, 0);
});

test("contract: concurrent lower bunk requests have one winner, the owner NPC only takes the lower", async t => {
  const { room, move, act, owner, guest, visitor } = await fixture(t);
  assert.equal((await act(visitor, 20)).ok, false);
  assert.equal((await act(owner, 21)).ok, false);
  const [a, b] = await Promise.all([act(owner, 20), act(guest, 20)]);
  assert.notEqual(a.ok, b.ok);
  const [bottom, top] = a.ok ? [owner,guest] : [guest,owner];
  assert.equal(bottom.saved.rest, 34);
  move(bottom, 2.375, 2.625, -.02);
  interiors.pose(room, bottom);
  assert.equal(bottom.interior.rest, 34);
  move(top, 2.375, 2.625, 1.745);
  assert.equal((await act(top, 21)).ok, true);
  await interiors.command(room, visitor, { npc: [34] });
  assert.equal(bottom.interior.rest, 34);
  await interiors.command(room, owner, { npc: [34] });
  assert.equal(bottom.saved, null);
  assert.ok(bottom.ws.frames.some(frame => frame.key === key && frame.home === true));
  move(bottom, 1.15, 2.625);
  assert.equal((await act(bottom, -1)).home, true);
  assert.equal((await act(bottom, 20)).ok, false);
  await interiors.command(room, owner, { npc: [] });
  assert.equal(bottom.ws.frames.at(-1).home, false);
  assert.equal((await act(bottom, 20)).ok, true);
  assert.equal(top.interior.rest, 35);
  interiors.leave(room, bottom);
  interiors.leave(room, top);
  assert.equal(interiors.occupied(room, key), false);
});

test("contract: moved assemblies grant use at the new handles and lock only their own occupied parts", async t => {
  const { room, move, guest, owner, act } = await fixture(t, {
    bed: { x: -2, z: -2, yaw: 90 }, sofa: { x: 2.5, z: 2, yaw: -90 },
    rocker: { x: -2, z: 2, yaw: 45 }, fireplace: { x: -3, z: 0, yaw: 180 },
    cabinet: { x: 3, z: -2, yaw: 180 }
  });
  assert.equal((await act(guest, 20)).ok, false);
  for (const [id, i, x, z, y] of [
    ["sofa", 17, 2.43, 1.51], ["sofa", 18, 2.43, 2.49], ["rocker", 19, -2, 2],
    ["cabinet", 14, 2.2, -2], ["bed", 20, -2, -.775], ["bed", 21, -2, -2, 1.745]
  ]) {
    move(guest, x, z, y);
    assert.equal((await act(guest, i)).ok, true);
    interiors.pose(room, guest);
    assert.equal(interiors.occupied(room, key, id), true);
    assert.equal(await interiors.withLayoutEdit(room, key, id, () => true), null);
    assert.equal(interiors.occupied(room, key, "worktop"), false);
    interiors.leave(room, guest);
    assert.equal(interiors.occupied(room, key, id), false);
  }
  await interiors.command(room, owner, { npc: [34] });
  assert.equal(interiors.occupied(room, key, "bed"), true);
  move(guest, 2.87, -1.05);
  assert.equal((await act(guest, 10)).ok, false);
  move(guest, -2, 0);
  assert.equal((await act(guest, 10)).ok, true);
  assert.equal((await act(guest, 11, { version: 1 })).ok, true);
  assert.equal((await act(guest, 12, { version: 2 })).ok, false);
});

test("regression: a furniture poll or light switch cannot displace a guest during a layout edit", () => {
  const user = { interiorBusy: { key, i: -1 } };
  for (const i of [-1, 0, 5, 6, 10]) {
    user.interiorBusy.i = i;
    assert.equal(interiors.usingMovedItem(user, key, ["worktop", "cabinet", "fireplace"]), false);
  }
  user.interiorBusy.i = 16;
  assert.ok(interiors.usingMovedItem(user, key, ["worktop"]));
  user.interiorBusy.i = 18;
  assert.ok(interiors.usingMovedItem(user, key, ["bed"]));
  user.interiorBusy = null;
  user.interior = { key, i: 17, until: Date.now() + 1000 };
  assert.ok(interiors.usingMovedItem(user, key, ["sofa"]));
  user.interior.until = Date.now() - 1;
  assert.equal(interiors.usingMovedItem(user, key, ["sofa"]), false);
});

test("regression: the study guest keeps the teal beanbag after sitting back from a distant approach", async t => {
  const { room, move, act, guest } = await fixture(t, { sofa: { x: -2, z: -2, yaw: 0 } }, ["none", "none", "none"]);
  Object.assign(room.env, { ENVIRONMENT: "local", BEDROOM_EDITOR: "1", BEDROOM_LAPTOP_OWNER: "1" });
  move(guest, -2, .3);
  assert.equal((await act(guest, 17)).ok, true);
  interiors.pose(room, guest);
  move(guest, -2, -2.19);
  interiors.pose(room, guest);
  assert.equal(interiors.occupied(room, key, "sofa"), true);
  assert.equal(interiors.occupied(room, key, "bed"), false);
  move(guest, 1, 1);
  interiors.pose(room, guest);
  assert.equal(interiors.occupied(room, key, "sofa"), false);
});

test("regression: hiding the tab keeps only confirmed study seats while the game stops renewing them", async t => {
  const { room, move, act, owner, guest, visitor } = await fixture(t, undefined, ["none", "none", "none"], true);
  move(guest, 2.65, -.4);
  move(visitor, 2.65, -.4);
  move(owner, 1.17, 2.13);
  assert.ok((await act(guest, 17)).ok);
  assert.ok((await act(owner, 18)).ok);
  const renewal = act(guest, -1);
  for (const p of [guest, owner]) {
    p.visible = false;
    interiors.presence(room, p);
    p.inHub = false;
    interiors.presence(room, p);
    assert.ok(p.interior && !interiors.expired(p.interior, Date.now() + 60000));
    assert.equal(await act(p, -1), undefined);
  }
  assert.equal(await renewal, undefined);
  // A dropped socket keeps this bag only on the held player record. The
  // hidden source tab may verify its old seat, never take another one.
  interiors.hold(room, owner);
  owner.held = {};
  assert.ok(interiors.expired(owner.interior, Date.now() + 12001));
  assert.equal(await act(owner, -1), undefined);
  move(visitor, 1.17, 2.13);
  assert.equal((await act(visitor, 18)).ok, false);
  move(visitor, 2.65, -.4);
  owner.held = null;
  interiors.pose(room, owner);
  assert.equal(await act(owner, 17), undefined);
  assert.deepEqual((await act(owner, -1)).taken, [[18, owner.id], [17, guest.id]]);
  assert.equal(owner.interior.until, null);
  assert.equal(await act(owner, -1), undefined);
  assert.equal((await act(visitor, 17)).ok, false);
  assert.equal(interiors.usingMovedItem(guest, key, ["sofa"]), true);
  assert.equal(interiors.usingMovedItem(owner, key, ["bed"]), true);
  guest.inHub = guest.visible = true;
  interiors.presence(room, guest);
  assert.ok(interiors.expired(guest.interior, Date.now() + 60000));
  assert.deepEqual((await act(guest, -1)).taken, [[18, owner.id], [17, guest.id]]);
  room.hostId = visitor.id;
  await interiors.command(room, visitor, { npc: [34] });
  assert.equal(owner.interior, null, "the returning sleeper still takes the rust bag");
  assert.equal(guest.interior.i, 17);
  await interiors.command(room, visitor, { npc: [] });
  assert.equal(interiors.occupied(room, key, "bed"), false);
  guest.inHub = false;
  interiors.presence(room, guest);
  assert.equal(interiors.occupied(room, key), false);
});

test("rule: an explicit study shares the rust seat with the owner's bed without a media pilot", async t => {
  const { room, move, act, owner, guest } = await fixture(t, undefined, ["none", "none", "none"], true);
  move(owner, 1.17, 2.13);
  move(guest, 1.17, 2.13);
  assert.equal((await act(guest, 20)).ok, false);
  assert.equal((await act(guest, 18)).ok, true);
  assert.equal(guest.interior.bagSeat, true);
  assert.equal((await act(owner, 20)).ok, false);
  room.hq = true;
  assert.equal((await act(guest, -1)).home, undefined, "a reporter handoff is not a returning sleeper");
  assert.equal(guest.interior.bagSeat, true);
  room.bedReporter = { homeBeds: [34], homeBedsAt: Date.now() - 16000 };
  assert.equal((await act(guest, -1)).home, undefined, "a stale report cannot interrupt a study session");
  interiors.leave(room, guest);
  assert.equal(interiors.occupied(room, key, "bed"), true);
  assert.equal((await act(guest, 18)).ok, false);
  assert.equal((await act(owner, 20)).ok, false);
  room.bedReporter = { homeBeds: [], homeBedsAt: Date.now() };
  assert.equal((await act(guest, -1)).home, false);
  assert.equal((await act(owner, 20)).ok, true);
  assert.equal((await act(guest, 18)).ok, false);
  interiors.leave(room, owner);
  move(guest, 2.65, -.4);
  assert.equal((await act(guest, 17)).ok, true);
});

test("rule: shared furniture honors the privacy controller and guest suspension", async t => {
  const { room, sql, act, owner, guest, move } = await fixture(t);
  Object.assign(room.env, { ENVIRONMENT: "local", BEDROOM_PRIVACY: "1" });
  await interiors.command(room, owner, { npc: [34] });
  assert.equal(guest.ws.frames.length, 0);
  assert.equal((await act(guest, -1)).home, false);
  await interiors.command(room, owner, { npc: [] });
  assert.equal((await act(guest, 20)).ok, false);
  guest.bedroom = { key, owner: 1, guests: new Set([guest.id]) };
  room.bedrooms = { rooms: new Map([[key, guest.bedroom]]) };
  // This guest hosts the laptop at a different door.
  Object.assign(room.env, { BEDROOM_EDITOR: "1", BEDROOM_LAPTOP_OWNER: String(guest.id) });
  guest.watchKey = "HQ-22";
  let stops = 0;
  room.laptop = { stop(host) { assert.equal(host, guest); stops++; } };
  assert.equal((await act(guest, 20)).ok, true);
  assert.equal(stops, 1);
  interiors.refreshAccess(room);
  assert.equal(guest.saved.rest, 34);
  sql.exec("INSERT INTO bedroom_privacy VALUES (1,1,1)");
  Object.assign(guest.bedroom, { dnd: true, suspend: true });
  interiors.refreshAccess(room);
  assert.equal(guest.saved, null);
  assert.equal((await act(guest, -1)).operate, false);
  sql.exec("DELETE FROM bedroom_privacy");
  guest.bedroom.dnd = false;
  move(guest, -2.7, -1.55);
  assert.equal((await act(guest, 14)).ok, true);
  sql.exec("DELETE FROM bedroom_guests");
  guest.bedroom.guests.clear();
  interiors.refreshAccess(room);
  assert.equal(guest.saved, null);
  assert.equal(interiors.occupied(room, key, "cabinet"), false);
  assert.deepEqual(guest.ws.frames.at(-1), { t: "interior", key, refresh: true });
  move(guest, -2.4, -3);
  assert.equal((await act(guest, 17)).ok, true);
  interiors.refreshAccess(room);
  assert.equal(guest.saved.i, 17);
  guest.visible = false;
  interiors.presence(room, guest);
  assert.equal(guest.saved, null, "an ordinary sofa uses the same index but releases on hide");
});
