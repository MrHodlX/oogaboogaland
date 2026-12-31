// Two players on different numbered homes in the same land (#1993, finding 1). The real Rooms' message handling, homes'
// motion adapter, movement directory, owners, topology and motion nodes, over their own bindings in one process.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { setTimeout as wait } from "node:timers/promises";
import "./cloudflare-host.mjs";
import * as protocol from "../src/protocol.js";
import * as studio from "../src/studio-policy.js";
import { sha256Hex } from "../src/crypto.js";
import { sfuClient } from "../src/sfu.js";
import { receiveOutside, shareOutside } from "../src/outside-events.js";
import { actionBatch, interactionMessage, recoverInteractions } from "../src/interaction-recovery.js";
import { islandMotion } from "../src/island-motion.js";
import { movementAuthority } from "../src/movement-authority.js";
import { placeNotes } from "../src/place-note.js";
import { fenced, linkedZone, offsetOf } from "../src/linked-zones.js";
import { MOST, homeSeats } from "../src/partition-policy.js";
import { routeUpgrade, socketHome, splitIsland, venueName } from "../src/socket-home.js";
const { DatabaseSync } = await import("node:sqlite");
const { MovementControl, MovementDirectory, MovementOwner } = await import("../src/movement-directory.js");
const { MotionControl, MotionNode, MotionTopology } = await import("../motion/transport.js");

const code = readFileSync(new URL("../src/room.js", import.meta.url), "utf8").replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "")
  .replace("export class Room", "class Room") + "\nglobalThis.Room = Room;";

function disk() {
  const db = new DatabaseSync(":memory:"), saved = new Map();
  return {
    sql: { exec(text, ...args) {
      const rows = db.prepare(text).all(...args);
      return { [Symbol.iterator]: () => rows.values(), toArray: () => rows, one() { assert.equal(rows.length, 1); return rows[0]; } };
    } },
    transactionSync(fn) { db.exec("begin"); try { const a = fn(); db.exec("commit"); return a; } catch (e) { db.exec("rollback"); throw e; } },
    async get(k) { return saved.get(k); }, async delete(k) { saved.delete(k); },
    async put(k, v) { if (typeof k === "string") saved.set(k, v); else for (const n in k) saved.set(n, k[n]); },
    async getAlarm() { return saved.get("alarm") ?? null; }, async setAlarm(at) { saved.set("alarm", at); }
  };
}

function world(t, vars = {}) {
  const response = globalThis.Response, pair = globalThis.WebSocketPair;
  globalThis.Response = class extends response {
    constructor(body, options) {
      if (options?.status !== 101) return void super(body, options);
      super(null);
      Object.defineProperty(this, "status", { value: 101 });
      this.webSocket = options.webSocket;
    }
  };
  class Socket extends EventTarget {
    readyState = 1;
    accept() {}
    send(data) { queueMicrotask(() => this.peer.dispatchEvent(new MessageEvent("message", { data }))); }
    close() {
      if (this.readyState !== 1) return;
      this.readyState = this.peer.readyState = 3;
      this.dispatchEvent(new Event("close"));
      this.peer.dispatchEvent(new Event("close"));
    }
  }
  globalThis.WebSocketPair = class { constructor() { const a = new Socket(), b = new Socket(); a.peer = b; b.peer = a; return [a, b]; } };
  // One object per name, made on its first call and started before it answers.
  const namespace = Type => {
    const made = new Map(), disks = new Map();
    return { made, restart() { made.clear(); }, getByName(name) {
      if (!made.has(name)) {
        let ready = Promise.resolve();
        if (!disks.has(name)) disks.set(name, disk());
        const object = new Type({ id: { name }, storage: disks.get(name), waitUntil() {}, getWebSockets: () => [],
          blockConcurrencyWhile: fn => (ready = Promise.resolve(fn())) }, env);
        made.set(name, new Proxy(object, { get: (o, k) => typeof o[k] !== "function" ? undefined :
          async (...args) => { await ready; return o[k](...args); } }));
      }
      return made.get(name);
    } };
  };
  const env = { ENVIRONMENT: "staging", MOVEMENT_HOST: "partitioned", MOVEMENT_PILOT: "1", DENSITY_BALANCE: "1", MOTION_STREAMS: "1", ...vars };
  env.MOVEMENT = namespace(MovementDirectory);
  env.MOVEMENT_OWNERS = namespace(MovementOwner);
  env.MOTION = namespace(MotionNode);
  env.MOTION_TOPOLOGY = namespace(MotionTopology);
  env.MOVEMENT_CONTROL = new MovementControl({}, env);
  env.MOTION_CONTROL = new MotionControl({}, env);
  const homes = new Map(), rooms = [];
  const socket = () => ({ sent: [], store: null, send(text) { this.sent.push(JSON.parse(text)); }, close(...why) { this.closed = why; },
    serializeAttachment(v) { this.store = JSON.parse(JSON.stringify(v)); }, deserializeAttachment() { return this.store; } });
  const context = { ...protocol, ...studio, sfuClient, sha256Hex, CAST_ROWS: [], splitIsland, venueName, socketHome, islandMotion, movementAuthority, placeNotes, fenced, MOST, homeSeats,
    receiveOutside, shareOutside, actionBatch, interactionMessage, recoverInteractions,
    multiplayerRuntime: () => true, DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
    WebSocketPair: class { constructor() { this[0] = socket(); this[1] = socket(); } },
    Response: class { constructor(body, init = {}) { this.status = init.status; this.webSocket = init.webSocket; } },
    WebSocketRequestResponsePair: class {}, URL, crypto, Date, Map, Set, console,
    setTimeout: (fn, ms) => { const timer = setTimeout(fn, ms); timer.unref?.(); return timer; }, clearTimeout };
  runInNewContext(code, context);
  Object.defineProperty(context.Room, "propSurface", { value: { sweep: () => true, ray: () => true, ground: () => 0 } });
  async function join(id) {
    const route = await routeUpgrade(env, { id, login: "player-" + id });
    let ready, { room, sockets } = homes.get(route.name) || { sockets: [] };
    if (!room) homes.set(route.name, { sockets, room: room = new context.Room({ id: { name: route.name }, setWebSocketAutoResponse() {}, blockConcurrencyWhile: fn => (ready = fn()),
      acceptWebSocket(ws) { sockets.push(ws); }, getWebSockets: () => sockets, getWebSocketAutoResponseTimestamp: () => null,
      waitUntil() {}, storage: disk() }, env) });
    await ready;
    if (!rooms.includes(room)) rooms.push(room);
    const dial = (headers, query = "") => room.fetch({ url: "https://island.invalid/room" + query, headers: new Headers({ upgrade: "websocket",
      "x-player-id": String(id), "x-player-login": "player-" + id, "x-player-display": "Player " + id, "x-player-contributor": "1", ...headers }) });
    await dial(route.headers);
    const ws = sockets.at(-1), p = room.players.get(id), seen = new Map();
    let read = 0;
    // Past the claim, which the cast decides and other checks cover.
    p.body = "fixture-" + id;
    room.motion.changed(p);
    const me = { id, room, ws, p, home: route.name,
      say: msg => room.handleMessage(me.ws, JSON.stringify(msg)),
      // The same page back on a new socket, with the key its last welcome gave.
      async drop() {
        await dial((await routeUpgrade(env, { id, login: "player-" + id })).headers, "?resume=" + p.resumeKey);
        me.ws = sockets.at(-1);
        assert.equal(room.players.get(id), p, "The record is resumed");
        assert.equal(p.ws, me.ws);
      },
      zone(name) { me.say({ t: "zone", name }); },
      pose(x, y, z) { me.say({ t: "pose", x, y, z, yaw: 0 }); },
      // The other homes' players as this page has them: what net.js keeps of each `outside` part of a frame.
      others() {
        for (; read < ws.sent.length; read++) {
          const m = ws.sent[read];
          if (!m.outside) continue;
          if (m.outside.reset) seen.clear();
          for (const other of m.outside.remove) seen.delete(other);
          for (const a of m.outside.add) seen.set(a.id, { zone: a.zone, x: a.x, y: a.y, z: a.z });
          for (let i = 0; i < m.ps.length; i += 5) if (seen.has(m.ps[i])) Object.assign(seen.get(m.ps[i]), { x: m.ps[i + 1], y: m.ps[i + 2], z: m.ps[i + 3] });
        }
        return seen;
      } };
    return me;
  }
  t.after(async () => {
    for (const room of rooms) room.players.clear();
    await wait(200);
    for (const node of env.MOTION.made.values()) { const s = await node.stats(); if (s.ok) await node.abort(s.epoch); }
    globalThis.Response = response;
    if (pair) globalThis.WebSocketPair = pair; else delete globalThis.WebSocketPair;
  });
  // The motion adapter's own timers run it while poses flow. A probe finds what a resting home missed.
  async function until(check, what) {
    for (let i = 0; i < 150; i++) {
      if (check()) return;
      if (i % 10 === 9) for (const room of rooms) room.motion.tick();
      await wait(20);
    }
    assert.fail(what + "\n" + JSON.stringify(rooms.map(r => r.motion.stats())));
  }
  return { join, until, env, homes, Room: context.Room };
}
const spot = (a, x, y, z) => a && Math.hypot(a.x - x, a.y - y, a.z - z) < .01;

const LANDS = ["outside", "between", "rainforest", "rainforest-under", "bifrost", "repos", "disc", "mirror", "bifrost.chamber",
  "lab.hall", "lab.cleanroom", "factory.hall", "factory.hangar", "byzantine-keep", "byzantine-keep.y6r1", "byzantine-keep.halls",
  "byzantine-keep.hbeneath", "dsb-outside", "dsb-transit", "dsb-maxis", "dsb-farmer.shop", "dsb-farmer.ranch"];

test("regression: two homes show each other their players in every land, and nobody elsewhere (#1993)", async t => {
  const w = world(t), a = await w.join(1), b = await w.join(2), c = await w.join(3);
  assert.notEqual(a.home, b.home, "The first two arrivals have different homes");
  for (const p of [a, b, c]) { p.zone("outside"); p.pose(p.id, 0, 30); }
  await w.until(() => a.others().has(2) && b.others().has(1), "outside");
  let n = 0;
  for (const zone of LANDS) {
    if (zone === "outside") continue;
    n++;
    // The same numbers in every land: only the zone tells them apart.
    for (const p of [a, b]) { p.zone(zone); p.pose(10 * p.id, 0, 30 + n); }
    await w.until(() => spot(a.others().get(2), 20, 0, 30 + n) && spot(b.others().get(1), 10, 0, 30 + n), zone);
    assert.equal(a.others().get(2).zone, zone);
    // The one who stayed on the island sees them on the parts of it, and in no other land.
    const near = protocol.seenTogether(zone, "outside");
    await w.until(() => c.others().has(b.id) === (near && b.home !== c.home) && c.others().has(a.id) === (near && a.home !== c.home), zone + " from the island");
  }
});

test("regression: a page learns how far a player on another home is across a crossing, so their voice has its volume (#2015)", async t => {
  const w = world(t), a = await w.join(1), b = await w.join(2);
  for (const p of [a, b]) { p.zone("disc"); p.pose(p.id, 0, 40); }
  await w.until(() => a.others().get(2)?.zone === "disc", "together");
  const steps = () => a.ws.sent.filter(m => m.t === "blend" && m.id === 2).map(m => [m.to, m.k]);
  // Standing still: the step comes after the last pose.
  b.say({ t: "blend", to: "disc", k: 20 });
  await w.until(() => steps().length, "the last step");
  assert.deepEqual(steps(), [["disc", 20]]);
  // Another zone of the island keeps it, and the page takes each zone as a new row.
  const from = a.ws.sent.length;
  b.zone("outside"); b.pose(2, 0, 41);
  const row = () => a.ws.sent.slice(from).flatMap(m => m.outside?.add || []).find(p => p.id === 2);
  await w.until(row, "the next zone");
  assert.deepEqual([row().zone, row().blendTo, row().blendK], ["outside", "disc", 20]);
  // In a zone with a name, their look is then that name alone.
  b.zone("disc"); b.pose(2, 0, 42);
  await w.until(() => a.others().get(2)?.zone === "disc" && spot(a.others().get(2), 2, 0, 42), "on Disc again");
  b.say({ t: "blend", to: null, k: 0 });
  await w.until(() => steps().length > 1, "back up");
  assert.deepEqual(steps().at(-1), [null, 0]);
});

test("regression: a gorilla standing still since it arrived still says how far it is across a crossing (#2015)", async t => {
  const w = world(t), a = await w.join(1), b = await w.join(2);
  b.p.body = "gorilla:b"; b.room.motion.changed(b.p);
  a.zone("disc"); a.pose(1, 0, 40);
  b.pose(2, 0, 40); b.zone("disc"); b.say({ t: "blend", to: "disc", k: 20 });
  assert.equal(b.p.g, null);
  await w.until(() => a.ws.sent.some(m => m.outside?.add.some(p => p.id === 2 && p.blendK === 20) || m.t === "blend" && m.id === 2 && m.k === 20), "its crossing");
  assert.ok(a.others().has(2));
});

test("rule: a player who leaves a land is gone from it at once, and arrives only where they next stand", async t => {
  const w = world(t), a = await w.join(1), b = await w.join(2);
  for (const p of [a, b]) { p.zone("outside"); p.pose(p.id, 0, 30); p.zone("byzantine-keep"); p.pose(p.id, 0, 40); }
  await w.until(() => a.others().get(2)?.zone === "byzantine-keep", "together");
  // No pose yet in the new land.
  b.zone("lab.hall");
  await w.until(() => !a.others().has(2), "left");
  a.zone("lab.hall"); a.pose(1, 0, 5);
  await wait(400);
  assert.ok(!a.others().has(2), "Not shown at the place they left");
  b.pose(2, 0, 6);
  await w.until(() => spot(a.others().get(2), 2, 0, 6), "arrived");
  // The next area of one land keeps them in view, and moves zone and position together.
  for (const p of [a, b]) { p.zone("byzantine-keep"); p.pose(140, 0, p.id); }
  await w.until(() => a.others().get(2)?.zone === "byzantine-keep", "back");
  a.ws.sent.length = 0;
  const before = b.p.motionSession, clear = m => m.outside && (m.outside.reset || m.outside.remove.length);
  // others() reads on from where it was.
  const frames = a.ws.sent;
  b.zone("byzantine-keep.y6r1");
  await wait(250);
  b.pose(-150, 0, 2);
  await w.until(() => frames.some(m => m.outside?.add.some(p => p.zone === "byzantine-keep.y6r1")), "crossed");
  assert.ok(!frames.some(clear));
  assert.deepEqual(frames.flatMap(m => m.outside?.add || []).map(p => [p.zone, p.x]), [["byzantine-keep.y6r1", -150]]);
  assert.equal(b.p.motionSession, before);
});

test("rule: a returning page's own position counts, and a land can be left out of the link", async t => {
  const w = world(t, { UNLINKED_LANDS: "dsb" }), a = await w.join(1), b = await w.join(2);
  // A reconnecting page sends its position, then its zone, and nothing more while it stands still.
  for (const p of [a, b]) { p.pose(p.id, 0, 40); p.zone("factory.hall"); }
  await w.until(() => spot(a.others().get(2), 2, 0, 40) && spot(b.others().get(1), 1, 0, 40), "resting");
  for (const p of [a, b]) { p.zone("dsb-outside"); p.pose(p.id, 0, 40); }
  await w.until(() => !a.others().has(2) && !b.others().has(1), "unlinked");
  await wait(400);
  assert.ok(!a.others().has(2));
  assert.equal(a.p.motionSession, null);
});

test("regression: with the server's movement checks on, a returning page stands in its land where it was, never at the island's spot (#2014)", async t => {
  const w = world(t, { MOVEMENT_AUTHORITY: "1" }), a = await w.join(1), b = await w.join(2);
  a.zone("outside"); a.pose(1, 0, 30); a.zone("byzantine-keep"); a.pose(1, 0, 40);
  const start = [b.p.x, b.p.y, b.p.z];
  b.pose(140, 0, 90);
  assert.deepEqual([b.p.x, b.p.y, b.p.z].map(n => +n.toFixed(3)), start.map(n => +n.toFixed(3)), "Refused as a step on the island");
  b.zone("byzantine-keep");
  await w.until(() => a.others().has(2), "arrived");
  assert.ok(spot(a.others().get(2), 140, 0, 90), JSON.stringify(a.others().get(2)));
  // Only a first zone brings a position with it, and a page that starts on the island still answers to its checks.
  const c = await w.join(3), was = [c.p.x, c.p.y, c.p.z];
  c.pose(140, 0, 90); c.zone("outside");
  assert.deepEqual([c.p.x, c.p.y, c.p.z], was);
  c.zone("byzantine-keep");
  assert.notEqual(c.p.x, 140);
  // The connection remembers its first zone through a wake.
  const kept = {};
  b.room.attachmentSession(b.p, kept);
  assert.equal(kept.zoneTold, true);
});

test("regression: a page returning to rock that is HQ's in the island's numbers, or to another land than it left, stands where it is (#2014)", async t => {
  for (const vars of [{}, { MOVEMENT_AUTHORITY: "1" }]) {
    const w = world(t, vars), a = await w.join(1), b = await w.join(2);
    a.zone("outside"); a.pose(1, 0, 30); a.zone("byzantine-keep.hbeneath"); a.pose(1, -7, 5);
    // A fresh connection in the Volcano Cave, 7 m down.
    b.pose(4, -7, 6); b.zone("byzantine-keep.hbeneath");
    await w.until(() => a.others().has(2), "cave");
    assert.ok(spot(a.others().get(2), 4, -7, 6), JSON.stringify(a.others().get(2)));
    // The connection drops, the page crosses into the lab, and says so on its return without another step.
    await b.drop(); b.pose(3, 0, 8); b.zone("lab.hall");
    a.zone("lab.hall"); a.pose(1, 0, 5);
    await w.until(() => a.others().get(2)?.zone === "lab.hall", "resumed");
    assert.ok(spot(a.others().get(2), 3, 0, 8), JSON.stringify(a.others().get(2)));
  }
});

test("regression: a fighter who leaves the main island gives up the membership their fight was made under (#2014)", async t => {
  const w = world(t), a = await w.join(1), b = await w.join(2);
  for (const p of [a, b]) { p.zone("outside"); p.pose(p.id, 0, 30); }
  await w.until(() => a.others().has(2) && b.others().has(1), "outside");
  const before = b.p.motionSession;
  b.zone("between"); b.zone("outside");
  assert.equal(b.p.motionSession, before, "Out of a fight the membership stays");
  b.p.sharedFight = { id: 1, other: 1 };
  b.zone("between");
  assert.notEqual(b.p.motionSession, before);
  b.p.sharedFight = null;
  b.pose(2, 0, 31);
  await w.until(() => spot(a.others().get(2), 2, 0, 31), "linked again");
});

test("regression: a restarted owner never seeds a player whose land it no longer knows (#2014)", async t => {
  const w = world(t), a = await w.join(1), b = await w.join(2);
  for (const p of [a, b]) { p.zone("outside"); p.pose(p.id, 0, 30); p.zone("byzantine-keep"); p.pose(p.id, 0, 40); }
  await w.until(() => a.others().has(2) && b.others().has(1), "together");
  // Every owner object restarts on its own storage while the players stand still. A newcomer then has the graph seeded again.
  w.env.MOVEMENT_OWNERS.restart();
  const c = await w.join(3);
  c.zone("outside"); c.pose(3, 0, 30);
  const wrong = [];
  await w.until(() => {
    for (const p of [a, b, c]) for (const [id, at] of p.others()) if (id !== 3 && at.zone === "outside") wrong.push([p.id, id]);
    return c.room.motion.assignment(c.p) && c.ws.sent.some(m => m.t === "state" || m.outside);
  }, "seeded");
  await wait(600);
  assert.ok(!c.others().has(1) && !c.others().has(2), JSON.stringify([...c.others()]));
  assert.deepEqual(wrong, []);
  await w.until(() => a.others().get(2)?.zone === "byzantine-keep" && b.others().get(1)?.zone === "byzantine-keep", "still together");
});

test("rule: HQ's rock is private in the island scene, and open ground in lands with coordinates of their own", () => {
  for (const zone of ["outside", "between", "rainforest", "disc", "mirror", "lab", "factory", "hq", "sphere-3", "unknown", "constructor"])
    assert.ok(fenced(zone, 0, -7, 0), zone);
  for (const zone of ["byzantine-keep", "byzantine-keep.hbeneath", "dsb-outside", "lab.hall", "bifrost.chamber"])
    assert.equal(fenced(zone, 0, -7, 0), false, zone);
  for (const zone of ["none", "hq", "hq-basement", "sphere", "sphere-3", "arcade.hall", "ghost-arena", "emberden", "emberden-aquarium", "dsb-studio", "scene-orbit"])
    assert.equal(linkedZone(zone), false, zone);
  assert.deepEqual({ ...offsetOf("outside") }, { x: 0, z: 0 });
});

test("contract: two homes share actions, health, a raised hand and a hat in a land, and with nobody elsewhere (#1993)", async t => {
  const { join, until, env } = world(t, { INTERACTION_PILOT: "1" });
  const saved = { id: 3, item: null, version: null, size: 100, revision: 7, declined: null, wardrobe: null, pet_trip: null };
  let reads = 0;
  env.DB = { prepare: sql => ({ bind: ids => ({ all: async () => {
    assert.match(sql, /player_equipment/);
    reads++;
    return { results: JSON.parse(ids).filter(id => id === saved.id).map(() => ({ ...saved })) };
  } }) }) };
  const people = [];
  for (let id = 1; id <= 8; id++) people.push(await join(id));
  env.EQUIPMENT_ENABLED = "1";
  env.ROOM = { getByName: name => people.find(p => p.home === name).room };
  const actor = people[2], away = people.filter(p => p.home !== actor.home);
  const [friend, stranger] = away;
  assert.ok(friend && stranger, "three players on two homes");
  for (const p of people) { p.zone("byzantine-keep"); p.pose(1, 1, 1); }
  stranger.zone("lab.hall"); stranger.pose(1, 1, 1);
  await until(() => friend.others().has(actor.id) && !stranger.others().has(actor.id), "the actor is seen in Valhodl alone");
  const from = friend.ws.sent.length, before = stranger.ws.sent.length;
  const heard = (p, at, type) => p.ws.sent.slice(at).filter(m => m.t === type && (m.id === actor.id || m.login === actor.p.login));
  // Standing still throughout: none of it needs a step to be seen.
  actor.say({ t: "react", e: "🍌" });
  actor.say({ t: "swing" });
  actor.say({ t: "shot", a: [1, 2, 3, 4, 5, 6] });
  actor.say({ t: "hp", v: 40, ko: false });
  actor.say({ t: "hand", on: true, tone: 2 });
  await until(() => ["react", "swing", "shot", "hp", "hand"].every(type => heard(friend, from, type).length), "a linked player's actions");
  assert.deepEqual(heard(friend, from, "hp").at(-1), { t: "hp", id: actor.id, v: 40, ko: false });
  assert.deepEqual(heard(friend, from, "hand").at(-1), { t: "hand", id: actor.id, on: true, tone: 2, e: "" });
  Object.assign(actor.p, { equipmentReady: true, equipment: { revision: 7 } });
  await until(() => heard(friend, from, "outside-equipment").length, "a linked player's hat");
  assert.deepEqual(heard(friend, from, "outside-equipment").at(-1), { t: "outside-equipment", id: actor.id, revision: 7, selection: null, size: 100, wardrobe: null });
  assert.equal(reads, new Set(away.filter(p => p !== stranger).map(p => p.home)).size, "one read for each home that has them in view");
  const toggle = trip => {
    saved.revision = Math.abs(trip);
    saved.pet_trip = trip;
    actor.p.equipment = { revision: saved.revision, trip };
    actor.room.motion.tick();
  };
  const follower = (p, at) => heard(p, at, "outside-equipment").at(-1)?.trip;
  toggle(8);
  await until(() => follower(friend, from) === 8, "the stationary player's follower disappears");
  for (const type of ["react", "swing", "shot", "hp", "hand", "outside-equipment"]) assert.equal(heard(stranger, before, type).length, 0, type + " reached another land");
  // Someone who arrives later is told how they already are.
  const late = stranger.ws.sent.length;
  stranger.zone("byzantine-keep"); stranger.pose(2, 1, 1);
  const added = () => stranger.ws.sent.slice(late).flatMap(m => m.outside?.add || []).find(a => a.id === actor.id);
  await until(() => added() && heard(stranger, late, "outside-equipment").length, "a late arrival sees them");
  assert.equal(follower(stranger, late), 8);
  toggle(-9);
  await until(() => follower(friend, from) === -9 && follower(stranger, late) === -9, "both observers see the recall");
  assert.deepEqual([added().hp, added().ko, added().hand, added().handTone], [40, false, true, 2]);
  // Well again and with nothing on, their look is the land alone.
  actor.p.equipment = null;
  const well = friend.ws.sent.length;
  actor.say({ t: "hand", on: false, tone: 0 });
  actor.say({ t: "hp", v: 100, ko: false });
  await until(() => heard(friend, well, "hp").length && heard(friend, well, "hand").length, "well, with the hand down");
  assert.deepEqual([heard(friend, well, "hp").at(-1).v, heard(friend, well, "hand").at(-1).on], [100, false]);
});

test("contract: each home counts who it sends a player, its own and the other homes', by the land they stand in", async t => {
  const w = world(t), people = [];
  for (let id = 1; id <= 6; id++) people.push(await w.join(id));
  for (const p of people) { p.zone("byzantine-keep"); p.pose(p.id, 1, 1); }
  const rows = () => new Map([...w.homes.values()].flatMap(({ room }) => room.inspectState(true).rows).map(r => [r.id, r]));
  const others = (p, zone) => people.filter(q => q !== p && protocol.seenTogether(q.p.zone, zone));
  const right = () => {
    const now = rows();
    return people.every(p => {
      const near = others(p, p.p.zone), here = near.filter(q => q.home === p.home).length, r = now.get(p.id);
      return r.home === p.home && r.place === protocol.sightOf(p.p.zone) && r.linked && r.here === here && r.across === near.length - here;
    });
  };
  await w.until(right, "all six in Valhodl");
  assert.ok([...rows().values()].every(r => r.here + r.across === 5));
  // A page that dropped is sent nothing while its place is held.
  Object.assign(people[5].p, { held: true });
  assert.deepEqual([rows().get(6).here, rows().get(6).across], [0, 0]);
  Object.assign(people[5].p, { held: false });
  // One leaves for another land: gone from everyone's count, and sent nobody.
  people[0].zone("lab.hall"); people[0].pose(1, 1, 1);
  await w.until(right, "one in the lab");
  const alone = rows().get(1);
  assert.deepEqual([alone.here, alone.across], [0, 0]);
  assert.doesNotMatch(JSON.stringify(alone), new RegExp(people[0].p.seat.key));
});
