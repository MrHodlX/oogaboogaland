// A player's signed note of their mainland or bridge spot (place-note.js): the real Room, movement authority, seat
// directory and page client, with a flat floor by default. A "deploy" is a new Room with none of the old sockets.
import { islets } from "../src/scenery-catalog.gen.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import "./cloudflare-host.mjs";
import * as protocol from "../src/protocol.js";
import { sha256Hex } from "../src/crypto.js";
import { getPlayer } from "../src/db.js";
import { sfuClient } from "../src/sfu.js";
import { deliverHighscores } from "../src/highscore-store.js";
import * as studio from "../src/studio-policy.js";
import { movementAuthority } from "../src/movement-authority.js";
import { ground, arrival } from "../src/prop-ground.js";
import { sweep, rockClear } from "../src/duel-sight.js";
import { MOST, homeSeats } from "../src/partition-policy.js";
import { placeNotes } from "../src/place-note.js";
import { fenced } from "../src/linked-zones.js";
import { homeName, routeUpgrade, socketHome, splitIsland, venueName } from "../src/socket-home.js";
const { DatabaseSync } = await import("node:sqlite");
const { MovementControl, MovementDirectory } = await import("../src/movement-directory.js");

const DAY = 86400000, SPOT = { x: 6, y: 0, z: 3.5 };

function world(t, island = {}) {
  t.mock.timers.enable({ apis: ["Date"], now: 1766430000000 });
  const db = new DatabaseSync(":memory:"), storage = {
    sql: { exec(text, ...args) {
      const rows = db.prepare(text).all(...args);
      return { [Symbol.iterator]: () => rows.values(), toArray: () => rows, one() { assert.equal(rows.length, 1); return rows[0]; } };
    } },
    transactionSync(fn) { db.exec("begin"); try { const a = fn(); db.exec("commit"); return a; } catch (e) { db.exec("rollback"); throw e; } },
    async getAlarm() { return null; }, async setAlarm() {}
  };
  const env = { ENVIRONMENT: "staging", MOVEMENT_PILOT: "1", MOVEMENT_HOST: "partitioned", MOVEMENT_AUTHORITY: "1", DENSITY_BALANCE: "1",
    MOTION_CONTROL: {}, MOVEMENT_OWNERS: {},
    MOVEMENT: { getByName: name => new MovementDirectory({ id: { name }, storage, blockConcurrencyWhile: fn => fn() }, env) } };
  const control = new MovementControl({}, env), asked = [];
  env.MOVEMENT_CONTROL = { command: q => { asked.push(q.op); return env.down ? Promise.reject(new Error("down")) : control.command(q); } };
  const surface = { sweep: () => true, ray: () => true, ground: () => 0, ...island };
  const socket = () => ({ sent: [], closed: null, store: null,
    send(text) { if (this.closed) throw new Error("closed"); this.sent.push(JSON.parse(text)); },
    close(code, reason) { this.closed = { code, reason }; },
    serializeAttachment(v) { this.store = JSON.parse(JSON.stringify(v)); }, deserializeAttachment() { return this.store; } });
  const source = readFileSync(new URL("../src/room.js", import.meta.url), "utf8").replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "")
    .replace("export class Room", "class Room") + "\nglobalThis.Room = Room;";
  const timers = new Map(), work = [];
  let timer = 0;
  const context = { ...protocol, ...studio, deliverHighscores, sfuClient, sha256Hex, getPlayer, CAST_ROWS: [], splitIsland, venueName, socketHome,
    movementAuthority, MOST, homeSeats, placeNotes, fenced, multiplayerRuntime: () => true, islandMotion: () => ({ changed() {}, tick() {}, deadline: () => Infinity }),
    DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
    WebSocketPair: class { constructor() { this[0] = socket(); this[1] = socket(); } },
    Response: class { constructor(body, init = {}) { this.status = init.status; this.webSocket = init.webSocket; } },
    WebSocketRequestResponsePair: class {}, URL, crypto, Date, Map, Set, console,
    setTimeout: (fn, ms) => { timers.set(++timer, { fn, ms }); return timer; }, clearTimeout: id => { timers.delete(id); } };
  runInNewContext(source, context);
  Object.defineProperty(context.Room, "propSurface", { value: surface });
  // One player's connection to the home the directory gives them. `room` keeps that home up, none is a deploy.
  async function join(id, { place = null, room = null } = {}) {
    const route = await routeUpgrade(env, { id, login: "player-" + id }), accepted = [];
    let restoring;
    const r = room ?? new context.Room({ id: { name: route.name }, setWebSocketAutoResponse() {}, blockConcurrencyWhile: fn => (restoring = fn()),
      acceptWebSocket(ws) { r.latest = ws; accepted.push(ws); }, getWebSockets: () => accepted.filter(ws => !ws.closed),
      getWebSocketAutoResponseTimestamp: () => null, waitUntil: p => work.push(p),
      storage: { get: async () => undefined, put: async () => {}, delete: async () => {}, getAlarm: async () => 0, setAlarm: async () => {} } }, env);
    await restoring;
    await r.fetch({ url: "https://island.invalid/room" + (place === null ? "" : "?place=" + encodeURIComponent(place)), headers: new Headers({
      upgrade: "websocket", "x-player-id": String(id), "x-player-login": "player-" + id, "x-player-display": "p", "x-player-contributor": "1", ...route.headers }) });
    const ws = r.latest, p = r.players.get(id);
    assert.equal(p.ws, ws);
    p.body = "fixture-" + id;
    return { id, room: r, ws, p, at: () => [p.x, p.y, p.z].map(n => +n.toFixed(2)), notes: () => ws.sent.filter(m => m.t === "place").map(m => m.note) };
  }
  const settle = async () => { while (work.length) await work.shift(); };
  return { env, join, asked, settle, storage,
    async second(r) {
      t.mock.timers.tick(1000);
      for (const [id, { fn, ms }] of [...timers]) if (ms === protocol.POSE_SAVE_MS) { timers.delete(id); fn(); }
      await settle();
    },
    // From wherever they are to `to`, at a walk, as the page reports it.
    async walk(a, to) {
      for (;;) {
        const dx = to.x - a.p.x, dz = to.z - a.p.z, far = Math.hypot(dx, dz), step = Math.min(1, .4 / (far || 1));
        t.mock.timers.tick(100);
        a.room.webSocketMessage(a.ws, JSON.stringify({ t: "pose", x: a.p.x + dx * step, y: to.y, z: a.p.z + dz * step, yaw: 1 }));
        await settle();
        if (far <= .4) return;
      }
    } };
}

test("regression: jetting off any bridge and back inland keeps the flight and its landing note (#1989)", async t => {
  const w = world(t, { ground, arrival, sweep, ray: rockClear });
  // Takeoff points from the hub, rounded as the page sends them.
  for (const [bridge, x, y, z] of [
    ["Sphere", -43.087, 2.59, 17.847], ["Rainforest", 43.087, 6.04, 17.847],
    ["Bifrost", 0, 5.04, -47.737], ["Merge Rock", 0, 2.5, 46.137]
  ]) {
    const a = await w.join(1), { room, p, ws } = a;
    const send = msg => room.handleMessage(ws, JSON.stringify(msg));
    const zone = name => send({ t: "zone", name });
    const pose = (x, y, z, j) => {
      t.mock.timers.tick(100);
      send({ t: "pose", x, y, z, yaw: 0, j });
    };
    zone("outside");
    room.authority.place(p, { x, y, z, yaw: 0 }, { fuel: .1, recovering: true });
    room.authority.restore(p);
    zone("between");
    await w.settle();
    t.mock.timers.tick(4000);
    pose(x, y, z, 5);
    assert.equal(p.outsideAnchor.fuel, 1, bridge + " deck recharge");
    await w.settle();
    const deck = a.notes().at(-1);
    const r = Math.hypot(x, z);
    for (let i = 1; i <= 10; i++) pose(x, y + i / 2, z, 5);
    for (let i = 1; i <= 10; i++) pose(x - x / r * i / 2, y + 5, z - z / r * i / 2, 3);
    await w.settle();
    assert.equal(a.notes().at(-1), deck, bridge + " flight keeps the deck note");
    assert.equal(room.authority.current(p), false);
    const end = [x - x / r * 5, y + 5, z - z / r * 5].map(n => +n.toFixed(2));
    assert.deepEqual(a.at(), end, bridge);
    zone("outside");
    pose(...end, 3);
    assert.deepEqual(a.at(), end, bridge);
    assert.ok(p.outsideAnchor.fuel < 1);
    assert.ok(!ws.sent.some(m => m.t === "outside-correction"), bridge);
    await w.second();
    assert.deepEqual((await w.join(1, { place: deck })).at(), [x, y, z].map(n => +n.toFixed(2)), bridge + " deploy on deck");
    assert.deepEqual((await w.join(1, { place: a.notes().at(-1) })).at(), end, bridge);
  }
});

test("regression: turning back after the hub's zone hold keeps both ends of the crossing in step (#1989)", async t => {
  const w = world(t, { ground, arrival, sweep, ray: rockClear });
  // Last outbound and first inbound bridge poses captured at a walk.
  // The page waits a quarter second on each side before changing zones.
  for (const [name, out, back, stay = 300] of [
    ["sphere", [-50.367, 2.59, 20.863], [-47.145, 2.59, 19.528]],
    ["rainforest", [55.379, 6.255, 22.939], [52.157, 5.969, 21.604]],
    ["repos", [-.003, 2.5, 62.542], [-.009, 2.5, 58.538]],
    ["repos", [10, 16, 65], [-.009, 2.5, 58.538], 2500], // arrive by air, leave on foot
    ["bifrost", [0, 5.79, -65.692], [0, 5.04, -61.558]]
  ]) {
    const { room, p, ws } = await w.join(1);
    const send = msg => room.handleMessage(ws, JSON.stringify(msg));
    const zone = name => send({ t: "zone", name });
    const pose = ([x, y, z]) => send({ t: "pose", x, y, z, yaw: 0 });
    const [x, y, z] = out;
    room.authority.place(p, { x, y, z, yaw: 0 }, {});
    zone("between");
    pose(out);
    zone(name);
    t.mock.timers.tick(250);
    pose(out);
    t.mock.timers.tick(stay);
    zone("between");
    pose(back);
    assert.deepEqual([p.x, p.y, p.z], back, name);
    // No extra distance remains for the next report or a return from another islet.
    t.mock.timers.tick(100);
    pose(out);
    assert.deepEqual([p.x, p.y, p.z], back, name);
    // Naming another islet, as menu travel does, starts from its own arrival and never from the page's place.
    const other = name === "repos" ? "sphere" : "repos";
    zone(other);
    t.mock.timers.tick(600);
    zone("between");
    pose(out);
    const { stop } = islets[other];
    assert.deepEqual([p.x, p.y, p.z], [stop.x, stop.y, stop.z], name);
  }
});

test("regression: walking back from an islet reached by menu goes on from that islet, not from where the menu was opened (#1993)", async t => {
  const w = world(t, { ground, arrival, sweep, ray: rockClear });
  for (const [from, name] of [["sphere", "sphere"], ["rainforest", "rainforest"], ["rainforest-under", "rainforest"], ["repos", "repos"], ["bifrost", "bifrost"]]) {
    for (const stay of [1500, 12000]) {
      const { room, p, ws } = await w.join(1);
      const send = msg => room.handleMessage(ws, JSON.stringify(msg));
      const { stop, x, z, radius } = islets[name];
      // The pile's side of the hub, up to 60 m from the islet.
      room.authority.place(p, { x: -.003, y: 0, z: -15, yaw: 0 }, {});
      room.authority.restore(p);
      send({ t: "zone", name: from });
      t.mock.timers.tick(stay);
      send({ t: "zone", name: "between" });
      assert.deepEqual([p.x, p.y, p.z], [stop.x, stop.y, stop.z], from);
      // The first steps off the islet, along its own way to the mainland.
      const r = Math.hypot(x, z), step = d => { const px = x - x / r * d, pz = z - z / r * d; return [px, ground(px, pz, stop.y + 1, .3), pz]; };
      for (let i = 0; i < 6; i++) {
        const at = step(radius + .6 + i * .45);
        send({ t: "pose", x: at[0], y: at[1], z: at[2], yaw: 0 });
        assert.ok(Math.hypot(p.x - at[0], p.y - at[1], p.z - at[2]) < .02, `${from} step ${i}: ${[p.x, p.y, p.z]} for ${at}`);
        t.mock.timers.tick(100);
      }
      assert.ok(!ws.sent.some(m => m.t === "outside-correction"), from);
    }
  }
});

test("regression: the separate Sphere's socket comes home to the Sphere after menu travel there (#1993)", async t => {
  const w = world(t, { ground, arrival, sweep, ray: rockClear });
  w.env.DESTINATION_SPHERE = "1";
  const { room, p } = await w.join(1);
  room.authority.place(p, { x: 0, y: 0, z: -15, yaw: 0 }, {});
  assert.ok(await room.authority.depart(p));
  const back = { id: p.id, seat: p.seat, zone: "outside", body: p.body, ws: p.ws };
  assert.ok(await room.socketHome.move(back, "timechain-sphere"));
  t.mock.timers.tick(5000);
  assert.ok(await room.socketHome.move(back, room.islandName));
  Object.assign(back, { x: -47.145, y: 2.59, z: 19.528, yaw: 0 });
  room.authority.pose(back, {});
  assert.equal(back.x, -47.145);
});

test("rule: coming off an islet grants its public arrival and nothing more", async t => {
  const w = world(t, { ground, arrival, sweep, ray: rockClear }), { stop } = islets.repos;
  w.env.DESTINATION_ARCADE = "1";
  const { room, p, ws, notes } = await w.join(1);
  const send = msg => room.handleMessage(ws, JSON.stringify(msg));
  const start = { x: 0, y: 0, z: -15, yaw: 0 };
  const visit = () => { send({ t: "zone", name: "repos" }); t.mock.timers.tick(2000); send({ t: "zone", name: "between" }); };
  room.authority.place(p, start, {});
  room.authority.restore(p);
  await w.settle();
  const before = notes();
  visit();
  send({ t: "pose", x: 20, y: 0, z: 20, yaw: 0 });
  assert.deepEqual([p.x, p.z], [stop.x, stop.z], "a far claim is refused");
  // Nobody fires from there, however the page names its zones or repeats the landing it knows.
  room.motion.assignment = () => ({});
  const fires = () => room.authority.weapon(p, { t: "shot", aim: [0, 0] });
  send({ t: "zone", name: "outside" });
  t.mock.timers.tick(1000);
  assert.equal(fires(), false);
  send({ t: "pose", ...stop, yaw: 0 });
  assert.equal(room.authority.current(p), false);
  assert.equal(fires(), false, "a pose on the landing itself is no step off it");
  // Neither a note, a new connection nor a trip to a venue makes the landing theirs.
  await w.settle();
  assert.deepEqual(notes(), before, "no note of the landing");
  assert.ok(await room.authority.depart(p));
  const back = { id: p.id, seat: p.seat, zone: "outside", body: p.body, ws: p.ws, fuel: 1 };
  assert.ok(await room.socketHome.move(back, "arcade"));
  assert.ok(await room.socketHome.move(back, room.islandName));
  room.authority.restore(back);
  assert.deepEqual([back.x, back.z], [p.x, p.z]);
  assert.equal(room.authority.current(back), false);
  assert.equal(room.authority.weapon(back, { t: "shot", aim: [0, 0] }), false, "nor after a venue");
  // Walking off gives their aim back.
  send({ t: "zone", name: "between" });
  for (let z = stop.z; z > 41; z -= .4) { t.mock.timers.tick(100); send({ t: "pose", x: 0, y: ground(0, z, 4, .3), z, yaw: 0 }); }
  send({ t: "zone", name: "outside" });
  t.mock.timers.tick(100);
  assert.equal(room.authority.current(p), true);
  assert.equal(fires(), true);
  // A fighter stays in the fight.
  room.authority.place(p, start, {});
  p.sharedFight = {};
  room.authority.restore(p, "repos");
  p.zone = "between";
  room.authority.restore(p, "repos");
  assert.deepEqual([p.x, p.z], [start.x, start.z]);
});

test("regression: flying through an HQ window continues from the last HQ pose across the socket change", async t => {
  const w = world(t, { ground, arrival, sweep, ray: rockClear });
  w.env.DESTINATION_HQ = "1";
  // Poses captured on the hub with W and Space held. The page keeps flying
  // while HQ releases the seat and sends its latest pose on welcome.
  for (const [zone, x, y, z, first, second] of [
    ["hq", 42.087, -9.666, .713, [45.287, -6.248, .767], [45.927, -5.564, .778]],
    ["hq-basement", 33.293, -20.552, 0, [36.6, -17.248, 0], [37.24, -16.564, 0]]
  ]) {
    const { room, p, ws } = await w.join(1);
    assert.ok(await room.authority.depart(p));
    assert.ok(await room.socketHome.move(p, "island-hq"));
    Object.assign(p, { zone, x, y, z, yaw: 1.57, va: Date.now() });
    t.mock.timers.tick(300);
    assert.ok(await room.socketHome.exitHq(p));
    t.mock.timers.tick(100);
    assert.ok(await room.socketHome.move(p, room.islandName));
    p.zone = "outside";
    room.authority.restore(p);
    assert.deepEqual([p.x, p.y, p.z], [x, y, z]);
    for (const point of [first, second]) {
      t.mock.timers.tick(100);
      const [x, y, z] = point;
      room.handleMessage(ws, JSON.stringify({ t: "pose", x, y, z, yaw: 1.57, j: 7 }));
      assert.deepEqual([p.x, p.y, p.z], point, zone);
    }
    assert.ok(p.outsideAnchor.fuel < 1);
    assert.ok(!ws.sent.some(m => m.t === "outside-correction" && !m.turnOnly));
    room.handleMessage(ws, JSON.stringify({ t: "pose", x: p.x + 4, y: p.y, z: p.z, yaw: 1.57, j: 7 }));
    assert.deepEqual([p.x, p.y, p.z], second, "the handoff allowance is spent once");
    assert.equal(ws.sent.at(-1).t, "outside-correction");
  }
});

test("regression: the first cached pose on return from a separate Sphere socket crosses the porch (#1989)", async t => {
  const w = world(t, { ground, arrival, sweep, ray: rockClear });
  w.env.DESTINATION_SPHERE = "1";
  for (const [ms, x, z, accepted, y = 2.59] of [
    [550, -47.145, 19.528, true], [1400, -43.087, 17.847, true], [1400, -43.087, 11, false],
    [2200, -37.837, 15.672, true, 2], [2200, -37.837, 9, false, 2]
  ]) {
    const { room, p } = await w.join(1);
    room.authority.place(p, { x: -50.367, y: 2.59, z: 20.863, yaw: 0 }, {});
    assert.ok(await room.authority.depart(p));
    const back = { id: p.id, seat: p.seat, zone: "outside", body: p.body, ws: p.ws };
    assert.ok(await room.socketHome.move(back, "timechain-sphere"));
    t.mock.timers.tick(ms);
    assert.ok(await room.socketHome.move(back, room.islandName));
    Object.assign(back, { x, y, z, yaw: 0 });
    room.authority.pose(back, {});
    assert.equal(back.x, accepted ? x : -50.367);
  }
});

test("regression: flying onto an islet, landing and jetting home clears stale steering and gravity (#1989)", async t => {
  const w = world(t, { ground, arrival, sweep, ray: rockClear });
  for (const [name, x, z, backX, backZ, y = 10, ms = 20000, fuel = .15, end = 14] of [
    ["repos", 0, 62.542, 3, 58], ["rainforest", 55.379, 22.939, 52.547, 21.766],
    ["rainforest", 55.379, 22.939, 52.547, 21.766, 0], // approach from below the vine deck
    ["repos", 0, 62.542, 0, 58.538, 3.4, 1980, .05, 8] // about one second on land
  ]) {
    const { room, p, ws } = await w.join(1);
    const send = msg => room.handleMessage(ws, JSON.stringify(msg));
    room.authority.place(p, { x, y, z, yaw: 0 }, { fuel });
    send({ t: "zone", name: "between" });
    send({ t: "pose", x, y, z, yaw: 0, j: 3 });
    send({ t: "zone", name });
    t.mock.timers.tick(ms);
    send({ t: "zone", name: "between" });
    send({ t: "pose", x: backX, y: end, z: backZ, yaw: 0, j: 1 });
    assert.equal(p.y, end, name);
    assert.ok(p.outsideAnchor.fuel > .2 && p.outsideAnchor.fuel < 1, name);
    t.mock.timers.tick(100);
    send({ t: "pose", x: backX, y: end + .4, z: backZ, yaw: 0, j: 1 });
    assert.equal(p.y, end + .4, name);
  }
});

test("rule: climbing from below onto the Sphere deck spends fuel before any recharge (#1989)", async t => {
  const w = world(t, { ground, arrival, sweep, ray: rockClear });
  for (const [fuel, ms] of [[.3, 850], [.01, 850], [.01, 20000]]) {
    const { room, p, ws } = await w.join(1);
    const send = msg => room.handleMessage(ws, JSON.stringify(msg));
    room.authority.place(p, { x: -50.367, y: -3, z: 20.863, yaw: 0 }, { fuel });
    send({ t: "zone", name: "between" });
    send({ t: "zone", name: "sphere" });
    t.mock.timers.tick(ms);
    send({ t: "zone", name: "between" });
    send({ t: "pose", x: -47.145, y: 2.59, z: 19.528, yaw: 0, j: 1 });
    if (fuel === .3) {
      assert.equal(p.y, 2.59);
      assert.ok(p.outsideAnchor.fuel < fuel);
    } else {
      assert.equal(p.x, -50.367);
      assert.ok(p.outsideAnchor.fuel <= fuel);
    }
  }
});

test("regression: leaving an islet by air checks elapsed climb, fall and fuel on the first pose (#1989)", async t => {
  const w = world(t, { ground, arrival, sweep, ray: rockClear });
  for (const [y, end, ms, fuel, accepted] of [
    [2.5, 12, 2000, 1, true], [20, 6, 1000, 1, true],
    [2.5, 12, 500, 1, false], [2.5, 12, 2000, .01, false],
    [7, 16.5, 2000, .01, false], [45, 6, 500, 1, false]
  ]) {
    const { room, p, ws } = await w.join(1);
    const send = msg => room.handleMessage(ws, JSON.stringify(msg));
    room.authority.place(p, { x: 0, y, z: 62.542, yaw: 0 }, { fuel });
    send({ t: "zone", name: "between" });
    send({ t: "zone", name: "repos" });
    t.mock.timers.tick(ms);
    send({ t: "zone", name: "between" });
    send({ t: "pose", x: 3, y: end, z: 58, yaw: 0, j: 3, f: 100 });
    assert.equal(p.y, accepted ? end : y);
    if (accepted && end > y) assert.ok(p.outsideAnchor.fuel < fuel);
    assert.ok(p.outsideAnchor.rise <= 2.4 && p.outsideAnchor.fall <= 9);
  }
});

test("regression: a page ignoring turn retries still finishes a stopped reversal on a bridge (#1989)", async t => {
  const w = world(t), { room, p, ws } = await w.join(1);
  room.motion.deliver = () => false;
  room.handleMessage(ws, JSON.stringify({ t: "zone", name: "between" }));
  const start = p.yaw;
  room.handleMessage(ws, JSON.stringify({ t: "pose", x: p.x, y: p.y, z: p.z, yaw: start + Math.PI }));
  assert.ok(Math.abs(Math.cos(p.yaw - start)) < .001);
  t.mock.timers.tick(70);
  room.snapshot();
  assert.ok(Math.cos(p.yaw - start) > -.99 && room.dirty);
  t.mock.timers.tick(70);
  room.snapshot();
  assert.ok(Math.cos(p.yaw - start) < -.999);
  assert.equal(room.dirty, false);
});

test("regression: a reload, a deploy and a return the same day start a player where the server last had them", async t => {
  const w = world(t), first = await w.join(1), start = first.at();
  // Model a return whose initial welcome could have been lost. The
  // directory keeps the departure until a later page note supersedes it.
  assert.ok(await first.room.authority.depart(first.p));
  await w.second();
  await w.walk(first, SPOT);
  await w.second();
  const note = first.notes().at(-1);
  assert.deepEqual(first.at(), [6, 0, 3.5]);
  assert.notDeepEqual(start, first.at());
  assert.ok(first.notes().length <= 6, first.notes().length + " notes for a walk of two seconds");
  // Every socket cut at once, no goodbye. Without the note the server puts them back at the spawn.
  const bare = await w.join(1);
  assert.deepEqual(bare.at(), start);
  assert.notDeepEqual(bare.at(), first.at());
  const back = await w.join(1, { place: note });
  assert.deepEqual(back.at(), first.at());
  assert.deepEqual(back.ws.sent.find(m => m.t === "welcome").you.x, 6);
  // The page stands there too. Its first pose is taken as it is.
  back.room.webSocketMessage(back.ws, JSON.stringify({ t: "pose", ...SPOT, yaw: 1 }));
  assert.equal(back.ws.sent.filter(m => m.t === "outside-correction").length, 0);
  t.mock.timers.tick(DAY - 60000);
  assert.deepEqual((await w.join(1, { place: note })).at(), first.at());
  t.mock.timers.tick(120000);
  assert.notDeepEqual((await w.join(1, { place: note })).at(), first.at());
});

test("rule: a note cannot be made up, edited, lent or used to undo a walk while the server still has the player", async t => {
  const w = world(t), a = await w.join(1);
  await w.walk(a, SPOT);
  await w.second();
  const note = a.notes().at(-1), [text, sign] = note.split("~"), parts = text.split("_");
  const at = async (id, place) => (await w.join(id, { place })).at();
  const start = await at(1, null);
  for (const bad of ["", "~", "x".repeat(300), text, text + "~" + "A".repeat(43), note + "A", note.slice(0, -1),
    [parts[0], "50", ...parts.slice(2)].join("_") + "~" + sign, [String(Date.now() + 1), ...parts.slice(1)].join("_") + "~" + sign])
    assert.deepEqual(await at(1, bad), start, bad.slice(0, 40));
  const other = await w.join(2, { place: note });
  assert.notDeepEqual(other.at(), [6, 0, 3.5]);
  // Fuel, its recharge lock and the travel cooldown come back with the place, so a reload refills nothing.
  const tired = await w.join(1, { place: note });
  Object.assign(tired.p.outsideAnchor, { fuel: .1, recovering: true, nextTravel: Date.now() + 1500 });
  await w.walk(tired, { x: 7, y: 0, z: 3.5 });
  await w.second();
  const kept = (await w.join(1, { place: tired.notes().at(-1) })).p.outsideAnchor;
  assert.ok(kept.fuel < 1);
  assert.equal(kept.nextTravel, tired.p.outsideAnchor.nextTravel);
  // A second tab, or a reload the server hears of first. The older note loses to the live record.
  const live = await w.join(1, { place: note });
  await w.walk(live, { x: 12, y: 0, z: 3.5 });
  assert.deepEqual((await w.join(1, { place: note, room: live.room })).at(), [12, 0, 3.5]);
});

test("rule: a note into a wall built since is dropped, and none is given for a venue, a repeat or without the directory", async t => {
  const w = world(t), a = await w.join(1);
  await w.walk(a, SPOT);
  await w.second();
  const note = a.notes().at(-1), count = a.notes().length;
  const stand = async q => {
    q.room.webSocketMessage(q.ws, JSON.stringify({ t: "pose", x: q.p.x, y: q.p.y, z: q.p.z, yaw: q.p.yaw }));
    await w.second();
  };
  await stand(a);
  await stand(a);
  assert.equal(a.notes().length, count);
  a.p.zone = "lab.hall";
  a.p.outsideAnchor.x = 9;
  await a.room.placeNotes.give(a.p);
  assert.equal(a.notes().length, count);
  a.p.zone = "outside";
  a.p.outsideAnchor.y = -18;
  await a.room.placeNotes.give(a.p);
  assert.equal(a.notes().length, count);
  a.p.outsideAnchor.y = 0;
  assert.equal(w.asked.filter(op => op === "socketPlaceKey").length, 1, "One question for the key, however many notes");
  const built = world.call(null, { mock: { timers: { enable() {}, tick: ms => t.mock.timers.tick(ms) } } }, { sweep: () => false });
  await built.join(2);
  built.storage.sql.exec("insert into place_key values (1,?)", w.storage.sql.exec("select value from place_key").one().value);
  assert.notDeepEqual((await built.join(1, { place: note })).at(), [6, 0, 3.5]);

  const c = await w.join(3);
  w.env.down = true;
  await w.walk(c, { x: 4, y: 0, z: 3.5 });
  await w.second();
  assert.deepEqual(c.notes(), []);
  // Still in the same spot once it answers, and once the pause after its last failure is over.
  w.env.down = false;
  for (let i = 0; i < 5; i++) await stand(c);
  assert.equal(c.notes().length, 1);
});

test("regression: a full home asks for the key once, and after a failure only a returning player asks for five seconds", async t => {
  const w = world(t), a = await w.join(1), sent = [], placed = [], players = new Map();
  await w.walk(a, SPOT);
  await w.second();
  const note = a.notes().at(-1), before = w.asked.length;
  const notes = placeNotes({ env: w.env, players, send: (ws, m) => sent.push(m), authority: { place: (who, at) => placed.push(at.x) } });
  for (let id = 1; id <= 28; id++) players.set(id, { id, zone: "outside", ws: {}, outsideAnchor: { x: id, y: 0, z: 0, yaw: 0 } });
  const everybody = () => Promise.all([...players.values()].map(p => notes.give(p))), asks = () => w.asked.length - before;
  w.env.down = true;
  await everybody();
  await everybody();
  assert.deepEqual([asks(), sent.length], [1, 0]);
  await notes.take({ id: 1 }, note);
  assert.deepEqual([asks(), placed], [2, []]);
  w.env.down = false;
  t.mock.timers.tick(4999);
  await everybody();
  assert.deepEqual([asks(), sent.length], [2, 0]);
  await notes.take({ id: 1 }, note);
  assert.deepEqual([asks(), placed], [3, [6]]);
  // Its answer serves the notes as well, before the pause is over.
  await everybody();
  assert.deepEqual([asks(), sent.length], [3, 28]);
});

test("contract: the page hands its note to the island alone, from this visit or the last, under its own account", async () => {
  const urls = [], store = new Map(), listeners = new Map();
  const page = id => {
    let socket;
    class Socket { static OPEN = 1; constructor(url) { this.readyState = 1; socket = this; urls.push(url); } send() {} close() {} }
    const BL = { voiceBlend: protocol.BLEND, chatPolicy: {}, audience: {}, arcadeCabinets: {}, voice: new Proxy({}, { get: () => () => {} }) };
    runInNewContext(readFileSync(new URL("../../src/js/net.js", import.meta.url), "utf8"), {
      window: { BL, addEventListener: (type, fn) => listeners.set(type, fn), setTimeout() {}, clearTimeout() {}, clearInterval() {},
        localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } },
      WebSocket: Socket, document: { hidden: false, addEventListener() {} }, navigator: {}, Date, URLSearchParams, performance, ArrayBuffer,
      location: { protocol: "https:", host: "island.invalid", search: "" }
    });
    BL.net.state.me = { id, login: "p" };
    BL.net.rejoin();
    return note => socket.onmessage({ data: JSON.stringify(note ? { t: "place", note } : { t: "kick", reason: "replaced" }) });
  };
  page(1)("1766430000000_6_0_3.5_1_1_0_0~sig");
  assert.equal(urls.at(-1), "wss://island.invalid/room");
  assert.equal(store.size, 0, "Written as the page hides, not with each note");
  listeners.get("pagehide")();
  assert.deepEqual([...store], [["oogaboogaland.place.1", "1766430000000_6_0_3.5_1_1_0_0~sig"]]);
  page(1);
  assert.equal(new URL(urls.at(-1)).searchParams.get("place"), "1766430000000_6_0_3.5_1_1_0_0~sig");
  page(2);
  assert.equal(urls.at(-1), "wss://island.invalid/room");
  const old = page(1), hideOld = listeners.get("pagehide");
  old("old");
  old();
  page(1)("new");
  listeners.get("pagehide")();
  hideOld();
  assert.equal(store.get("oogaboogaland.place.1"), "new", "a replaced tab cannot overwrite the active landing");
});
