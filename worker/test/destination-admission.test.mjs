// Exercise both directions through the real Room upgrade queue. All sockets,
// the peer namespace and the Durable Object host stay inside this process.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as protocol from "../src/protocol.js";
import * as studio from "../src/studio-policy.js";
import { homeSeats } from "../src/partition-policy.js";
import { venueRoster } from "../src/venue-roster.js";

const { MAX_PLAYERS, CLOSE_KICK } = protocol;
const socket = () => ({
  sent: [], closed: null, send(text) { this.sent.push(JSON.parse(text)); },
  close(code, reason) { this.closed = { code, reason }; },
  serializeAttachment(value) { this.store = structuredClone(value); },
  deserializeAttachment() { return this.store; }
});
const source = readFileSync(new URL("../src/room.js", import.meta.url), "utf8")
  .replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "")
  .replace("export class Room", "class Room") + "\nglobalThis.Room = Room;";
const host = async (overrides = {}) => {
  const rooms = new Map(), timers = new Map();
  const fire = delay => {
    for (const [fn, ms] of [...timers]) if (ms === delay) { timers.delete(fn); fn(); }
  };
  const env = { ENVIRONMENT: "staging", DESTINATION_ADMISSION: "1", ...overrides, ROOM: { getByName: name => rooms.get(name) } };
  const context = {
    homeSeats,
    venueRoster: (room, name) => venueRoster(room, name, context.setTimeout, context.clearTimeout),
    ...protocol, ...studio, CAST_ROWS: [], sfuClient: () => null, URL, Request, Headers, crypto, Map, Set, Date, console,
    // The shared #1485 build also constructs the aquarium's edge lease adapter.
    splitIsland: () => true, venueName: name => name === "emberden-aquarium", socketHome: () => ({ deadline: () => Infinity,
      verify() { assert.fail("refused crossing reached the aquarium"); } }),
    DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
    WebSocketRequestResponsePair: class {},
    WebSocketPair: class { constructor() { this[1] = socket(); this[0] = { peer: this[1] }; } },
    Response: class { constructor(body, init) { Object.assign(this, init); this.body = body; } clone() { return this; } async text() { return this.body; } },
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; }, clearTimeout(fn) { timers.delete(fn); }
  };
  runInNewContext(source, context);
  const start = async (name, survivors = []) => {
    let ready;
    const ctx = {
      id: { name }, blockConcurrencyWhile: fn => (ready = fn()), getWebSockets: () => survivors,
      acceptWebSocket() {}, setWebSocketAutoResponse() {}, waitUntil() {},
      storage: { get: async () => undefined, put: async () => {}, delete: async () => {}, getAlarm: async () => 0, setAlarm: async () => {} }
    };
    const room = new context.Room(ctx, env);
    rooms.set(name, room);
    await ready;
    return room;
  };
  const island = await start("island"), aquarium = await start("emberden-aquarium");
  const dial = (id, url, offer) => island.fetch({
    url,
    headers: new Headers({ upgrade: "websocket", ...(offer ? { "sec-websocket-protocol": offer } : {}), "x-player-id": String(id), "x-player-login": "player-" + id, "x-player-contributor": "1" })
  });
  const join = (id, below = false, resume = "") => dial(id,
    "https://island.invalid/room?zone=" + (below ? "emberden-aquarium" : "outside") + "&resume=" + resume);
  return { island, aquarium, join, start, fire, dial };
};

// Drive net.js with real Room welcomes. The only simulated network behavior
// is which messages arrive, in what order and when a timer fires.
const browser = () => {
  const sockets = [], timers = new Map();
  class Socket {
    static OPEN = 1;
    constructor(url, offer) { this.url = url; this.offer = offer; this.readyState = 1; sockets.push(this); }
    send() {}
    close(code) { this.closed = code; this.readyState = 3; }
    receive(frame) { this.onmessage({ data: typeof frame === "string" ? frame : JSON.stringify(frame) }); }
  }
  const BL = { voiceBlend: protocol.BLEND, broadcastWire: protocol.broadcastWire, outlookChairs: globalThis.BL.outlookChairs, chatPolicy: {}, audience: {}, arcadeCabinets: {},
    reactionPolicy: globalThis.BL.reactionPolicy,
    voice: { restart() {}, resumed() {}, stop() {}, setPeers() {} } };
  const window = { BL, addEventListener() {}, removeEventListener() {}, setInterval() {}, clearInterval() {},
    setTimeout(fn, delay) { timers.set(fn, delay); return fn; }, clearTimeout(fn) { timers.delete(fn); } };
  runInNewContext(readFileSync(new URL("../../src/js/site-roster.js", import.meta.url), "utf8"), { BL });
  runInNewContext(readFileSync(new URL("../../src/js/net.js", import.meta.url), "utf8"), {
    window, document: { hidden: false, addEventListener() {}, removeEventListener() {} }, location: { protocol: "https:", host: "island.invalid" },
    navigator: {}, WebSocket: Socket, URLSearchParams, Date, performance, ArrayBuffer
  });
  window.dispatchEvent = () => {};
  runInNewContext(readFileSync(new URL("../../src/js/bedroom-session.js", import.meta.url), "utf8"), { window, Event });
  BL.net.state.me = { id: 6, login: "player-6" };
  BL.net.rejoin();
  const fire = match => {
    const next = [...timers].find(([, delay]) => match(delay));
    assert.ok(next, "expected a retry or welcome deadline");
    timers.delete(next[0]);
    next[0]();
  };
  return { sockets, net: BL.net, session: BL.bedroomSession, timers, fire };
};

test("regression: visible outside players keep their mic across independent movement and directory updates", async () => {
  const { dial } = await host(), { net, sockets: [s] } = browser();
  const ws = (await dial(6, s.url)).webSocket.peer;
  const welcome = ws.sent.find(m => m.t === "welcome");
  const row = { id: 2, generation: 7, display: "Other home", zone: "outside", audio: 3 };
  const local = { id: 3, login: "local", zone: "outside", voice: true };
  s.receive({ ...welcome, players: [local], features: ["site-roster-v1"],
    siteRoster: { full: true, revision: 1, changes: [row, { ...row, id: 3, audio: 1 }] } });
  const pose = { t: "state", ps: [], outside: { add: [{ id: 2, login: "other", body: "other", generation: 1 }], remove: [] } };
  s.receive(pose);
  const marks = () => {
    const p = net.remotes.get(2);
    return [p.voice, p.muted, p.call];
  };
  assert.deepEqual(marks(), [true, false, false]);
  s.receive({ t: "site-roster", revision: 2, changes: [{ ...row, audio: 7 }] });
  s.receive(pose);
  assert.deepEqual(marks(), [true, true, false]);
  s.receive({ t: "site-roster", revision: 3, changes: [{ ...row, zone: "emberden" }] });
  assert.deepEqual(marks(), [false, false, false]);
  s.receive({ t: "site-roster", full: true, revision: 4, changes: [{ ...row, audio: 9 }] });
  assert.deepEqual(marks(), [false, false, true]);
  s.receive({ t: "site-roster", revision: 6, changes: [row] });
  assert.deepEqual(marks(), [false, false, false]);
  assert.equal(net.remotes.get(3).voice, true, "the local Room still owns its microphone state");
});

test("rule: only configured physical destinations on partitioned staging can exceed the ordinary cap", async () => {
  const settings = { MOVEMENT_HOST: "partitioned", DESTINATION_CASINO: "1", DESTINATION_SPHERE: "1",
    DESTINATION_STUDIO: "1", DESTINATION_ARCADE: "1", DESTINATION_CAPACITY: "1000" };
  const { island, aquarium, start } = await host(settings);
  assert.equal(island.capacity, MAX_PLAYERS);
  assert.equal((await start("island:1")).capacity, MAX_PLAYERS);
  assert.equal((await start("chat:99")).capacity, MAX_PLAYERS);
  assert.equal(aquarium.capacity, 1000);
  for (const name of ["emberden-casino", "arcade", "dsb-studio", "timechain-sphere"]) {
    const r = await start(name);
    assert.equal(r.inspectState(false).maxPlayers, 1000);
    assert.equal(r.worldView().maxPlayers, 1000);
  }
  for (const override of [{ ENVIRONMENT: "production" }, { MOVEMENT_HOST: "" }, { DESTINATION_ADMISSION: "0" },
    { DESTINATION_CASINO: "0" }, ...[undefined, 72, "33.0", " 72", "072", "1001", "-1", "31"].map(DESTINATION_CAPACITY => ({ DESTINATION_CAPACITY }))]) {
    assert.equal((await host({ ...settings, ...override })).aquarium.capacity, MAX_PLAYERS);
  }
  const disabled = await host({ ...settings, DESTINATION_SPHERE: "0" });
  assert.equal((await disabled.start("timechain-sphere")).capacity, MAX_PLAYERS);
});

test("contract: a 72-person floor reserves the last seat once and preserves a held account across a smaller limit", async () => {
  const options = { MOVEMENT_HOST: "partitioned", DESTINATION_CASINO: "1", DESTINATION_CAPACITY: "72" };
  const { start } = await host(options);
  const casino = await start("emberden-casino"), pending = Promise.withResolvers(), release = Promise.withResolvers();
  const seat = { changed() {}, deadline: () => Infinity, canEnter: () => true,
    async move(who) {
      if (who.id === 72) { pending.resolve(); await release.promise; }
      return true;
    } };
  const admit = async (room, id, resume = "") => {
    room.socketHome = seat;
    const response = await room.acceptPlayer(new Request("https://island.invalid/room?resume=" + resume,
      { headers: { "x-transfer-revision": "2" } }), { id, login: "player-" + id, contributor: true,
      seat: { id, home: 1 + id % 3, source: "emberden-casino", revision: 2, until: Date.now() + 60000 } });
    return response.webSocket.peer;
  };
  for (let id = 1; id <= 32; id++) await admit(casino, id);
  let visits = 0;
  casino.arrivals[Symbol.iterator] = function* () {
    for (const id of this.values()) { visits++; yield id; }
  };
  await Promise.all(Array.from({ length: 39 }, (_, i) => admit(casino, 33 + i)));
  assert.equal(visits, 0, "concurrent admission never rescans pending accounts");
  assert.equal(casino.pendingSeats.size, 0);
  const held = casino.players.get(1);
  casino.webSocketClose(held.ws, 1006, "", false);
  assert.ok(held.held);
  const last = admit(casino, 72);
  await pending.promise;
  assert.equal(casino.occupiedSeats(), 72);
  assert.equal(casino.occupiedSeats(72), 71);
  assert.equal(casino.pendingSeats.size, 1);
  assert.equal((await admit(casino, 73)).closed.reason, "full");
  await admit(casino, 1, held.resumeKey);
  assert.equal(casino.players.get(1), held);
  assert.equal(casino.occupiedSeats(), 72);
  release.resolve();
  await last;
  assert.equal(casino.players.size, 72);
  assert.equal(casino.arrivals.size, 0);
  assert.equal(casino.pendingSeats.size, 0);
  const ws = casino.players.get(6).ws;
  assert.equal(ws.sent.find(m => m.t === "welcome").players.length, 0);
  assert.ok(!ws.sent.some(m => m.t === "join"));
  const { sockets, net } = browser();
  const welcome = ws.sent.find(m => m.t === "welcome");
  sockets[0].receive({ ...welcome, splitCasino: false });
  let reads = 0;
  const view = casino.view.bind(casino);
  casino.view = p => { reads++; return view(p); };
  casino.venueRoster.flush();
  assert.equal(reads, 72);
  const baseline = ws.sent.find(m => m.t === "venue-roster");
  assert.equal(baseline.full, true);
  assert.equal(baseline.players.length, 72);
  sockets[0].receive(baseline);
  assert.equal(net.remotes.size, 71);
  assert.equal(net.remotes.has(6), false);
  const actor = casino.players.get(3);
  await casino.handleMessage(actor.ws, JSON.stringify({ t: "body", name: actor.login }));
  casino.venueRoster.flush();
  const delta = ws.sent.filter(m => m.t === "venue-roster").at(-1);
  assert.equal(delta.full, false);
  assert.equal(delta.players.length, 1);
  sockets[0].receive(delta);
  assert.equal(net.remotes.get(3).body, actor.login);
  // Scope is evaluated at send time, including a private generation change
  // after queueing. Owner-only equipment never enters another socket's row.
  casino.env.EQUIPMENT_ENABLED = "1";
  actor.equipmentReady = true;
  actor.equipment = { revision: 1, selection: null, size: 100, declined: "private" };
  protocol.equipmentRoom.changed(casino, actor);
  casino.venueRoster.body(actor);
  actor.suite = { index: 0, generation: 7 };
  casino.players.get(6).suite = { index: 0, generation: 8 };
  casino.venueRoster.flush();
  assert.equal(ws.sent.findLast(m => m.t === "venue-roster").players[0].length, 4);
  assert.deepEqual(ws.sent.findLast(m => m.t === "equipment").rows, []);
  casino.players.get(6).suite = actor.suite;
  protocol.equipmentRoom.welcome(casino, casino.players.get(6));
  casino.venueRoster.flush();
  const looks = ws.sent.findLast(m => m.t === "equipment").rows;
  assert.equal(looks[0].id, 3);
  assert.equal(looks[0].declined, undefined);
  actor.suite = casino.players.get(6).suite = null;
  actor.zone = "arcade.hall";
  casino.players.get(6).zone = "ghost-arena.haunt";
  actor.equipment.trip = 1;
  protocol.equipmentRoom.changed(casino, actor);
  casino.venueRoster.flush();
  assert.equal(ws.sent.findLast(m => m.t === "equipment").rows[0].trip, 1);
  delete casino.env.EQUIPMENT_ENABLED;
  const drain = await host({ ...options, MOVEMENT_HOST: "drain", DESTINATION_CAPACITY: "33" });
  const smaller = await drain.start("emberden-casino", [...casino.players.values()].map(p => p.ws));
  assert.equal(smaller.capacity, 33);
  assert.equal(smaller.occupiedSeats(), 72);
  const back = await admit(smaller, 1, held.resumeKey);
  assert.equal(back.sent.find(m => m.t === "welcome").resumed, true);
  assert.equal((await admit(smaller, 73)).closed.reason, "full");
  assert.equal(smaller.players.size, 72);
});

test("contract: a crossing between Rooms leaves one line saying from where, to where and how it ended", async () => {
  const lines = [];
  const { start } = await host({ MOVEMENT_HOST: "partitioned", DESTINATION_CASINO: "1", DESTINATION_ARCADE: "1", DESTINATION_CAPACITY: "33",
    INSPECTOR_IDS: "1", INSPECTOR: { getByName: () => ({ async report(r) { lines.push(...structuredClone(r.events).map(e => ({ ...e, room: r.name }))); } }) } });
  const seats = new Map(), seat = {
    changed() {}, deadline: () => Infinity, canEnter: () => true,
    async verify(who) { who.seat = { ...seats.get(who.id) }; return true; },
    async move(who, destination) {
      const s = seats.get(who.id);
      s.source = destination; s.revision++;
      who.seat = { ...s };
      return true;
    }
  };
  const home = await start("island:1"), arcade = await start("arcade");
  home.islandName = "island:1";
  for (const r of [home, arcade]) r.socketHome = seat;
  const dial = (id, query = "") => {
    if (!seats.has(id)) seats.set(id, { id, home: 1, key: "private-key", connection: 5, revision: 1, source: "island:1", until: Date.now() + 60000 });
    return home.fetch(new Request("https://island.invalid/room" + query, { headers: { upgrade: "websocket",
      "x-player-id": String(id), "x-player-login": "player-" + id, "x-player-contributor": "1" } }));
  };
  const moves = async () => {
    await new Promise(resolve => setTimeout(resolve, 0));
    return lines.splice(0).filter(e => e.kind === "move").map(({ room, id, login, fields: { ms, ...fields } }) => {
      assert.ok(Number.isFinite(ms) && ms >= 0);
      assert.equal(login, "player-" + id);
      return { room, id, ...fields };
    });
  };
  const out = { from: "island:1", to: "arcade", home: "island:1" };
  await dial(6);
  await dial(6);
  assert.deepEqual(await moves(), [], "signing in and reconnecting at home are joins");
  await dial(6, "?room=arcade");
  assert.deepEqual(await moves(), [{ room: "arcade", id: 6, ...out, result: "arrived" }]);
  await dial(6);
  assert.deepEqual(await moves(), [{ room: "island:1", id: 6, from: "arcade", to: "island:1", home: "island:1", result: "arrived" }]);

  // An upgrade that waits behind another of its account starts from where that one ended.
  const back = { room: "island:1", id: 6, from: "arcade", to: "island:1", home: "island:1", result: "arrived" };
  await Promise.all([dial(6, "?room=arcade"), dial(6)]);
  assert.deepEqual(await moves(), [{ room: "arcade", id: 6, ...out, result: "arrived" }, back]);
  await dial(6, "?room=arcade");
  await moves();
  await Promise.all([dial(6), dial(6)]);
  assert.deepEqual(await moves(), [back], "the second is a reconnect");

  // One whose seat is gone by the time its turn comes: where they were is no longer known.
  const { verify } = seat;
  let asked = 0;
  seat.verify = async who => ++asked < 3 && verify(who);
  await Promise.all([dial(6), dial(6)]);
  assert.deepEqual(await moves(), [{ room: "island:1", id: 6, from: "unknown", to: "island:1", home: "island:1", result: "refused", why: "Admission expired" }]);
  seat.verify = verify;

  // A crossing whose key is not the one the player's present page was given: an older tab's.
  await dial(6, "?room=arcade&arrival=00000000-0000-4000-8000-000000000001");
  assert.deepEqual(await moves(), [{ room: "arcade", id: 6, ...out, result: "replaced" }]);

  await dial(6, "?room=arcade");
  await moves();
  arcade.capacity = 1;
  await dial(7, "?room=arcade");
  assert.deepEqual(await moves(), [{ room: "arcade", id: 7, ...out, result: "full" }]);
  arcade.capacity = 33;
  // A refusal or a fault never opens a socket at the destination, so the home says it, once.
  assert.equal((await dial(7, "?room=arcade&arrival=nonsense")).status, 400);
  assert.deepEqual(await moves(), [{ room: "island:1", id: 7, ...out, result: "refused", why: "Invalid crossing" }]);
  const move = seat.move;
  seat.move = async () => { throw new TypeError("private detail"); };
  await assert.rejects(dial(7, "?room=arcade"));
  assert.deepEqual(await moves(), [{ room: "island:1", id: 7, ...out, result: "failed", why: "TypeError" }]);
  seat.move = move;
  await dial(7, "?room=arcade");
  assert.deepEqual((await moves()).map(m => m.result), ["arrived"]);
});

test("contract: two authenticated island homes use one Sphere PIN, retain its pass and follow the same Studio and Arcade", async () => {
  const { start } = await host({ MOVEMENT_HOST: "partitioned", DESTINATION_CASINO: "1",
    DESTINATION_SPHERE: "1", DESTINATION_STUDIO: "1", DESTINATION_ARCADE: "1" });
  const homes = new Map(), seats = new Map(), offers = [];
  const verified = id => ({ id, login: "player-" + id, contributor: true, seat: { ...seats.get(id) } });
  const seat = {
    changed() {}, deadline: () => Infinity, canEnter: () => true,
    async move(who, destination) {
      const s = seats.get(who.id);
      if (s.revision !== who.seat.revision) return false;
      s.source = destination; s.revision++;
      who.seat = { ...s };
      return true;
    }
  };
  for (const name of ["island:1", "island:2", "timechain-sphere", "dsb-studio", "arcade"]) {
    const r = await start(name);
    r.socketHome = seat;
    homes.set(name, r);
    const offer = r.departureOffer.bind(r);
    r.departureOffer = (id, arrival) => { offers.push(name); return offer(id, arrival); };
    if (name.startsWith("island:")) r.islandName = name;
    // Replace only the edge identity lookup. The real coordinator forwards
    // requests to the destination's ordinary reserve and accept path.
    else r.fetch = request => r.acceptPlayer(request, verified(Number(request.headers.get("x-player-id"))));
  }
  const sphere = homes.get("timechain-sphere"), arcade = homes.get("arcade");
  const enter = async (id, address) => {
    const home = id === 6 ? 1 : 2;
    if (!seats.has(id)) seats.set(id, { id, home, revision: 1, source: "island:" + home, until: Date.now() + 60000 });
    const request = new Request(address, { headers: { "x-player-id": String(id), "x-transfer-revision": "forged" } });
    const res = await homes.get("island:" + home).joinRoom(request, verified(id));
    assert.equal(res.status, 101);
    return res.webSocket.peer;
  };
  const send = (room, ws, msg) => room.handleMessage(ws, JSON.stringify(msg));
  const { net, sockets } = browser();
  const travel = async (where, prefix) => {
    if (where) net.setZone(where);
    const s = sockets.at(-1), ws = await enter(6, s.url);
    const welcome = ws.sent.find(m => m.t === "welcome");
    assert.ok(welcome.connectionToken.startsWith(prefix));
    s.receive(welcome);
    return ws;
  };
  const first = await travel(null, "");
  assert.equal(net.state.requiresSphere, true);
  assert.equal(net.state.sphereAuthority, false);
  await send(homes.get("island:1"), first, { t: "zone", name: "sphere-0" });
  assert.equal(homes.get("island:1").players.get(6).zone, "outside");
  const a = await travel("sphere", "sphere:");
  assert.equal(net.state.sphereAuthority, true);
  assert.equal(net.state.privateDoorClosed, false);
  sphere.players.get(6).body = "player-6";
  await send(sphere, a, { t: "zone", name: "sphere-0" });
  await send(sphere, a, { t: "door", op: "lock", room: 0, pin: "2468" });
  const b = await enter(7, "https://island.invalid/room?room=timechain-sphere");
  assert.deepEqual(b.sent.find(m => m.t === "welcome").locks, [0]);
  sphere.players.get(7).body = "player-7";
  const room0 = { t: "zone", name: "sphere-0" };
  await send(sphere, b, room0);
  assert.equal(b.sent.at(-1).reason, "locked");
  await send(sphere, b, { t: "door", op: "try", room: 0, pin: "2468" });
  await send(sphere, b, { t: "door", op: "ask", room: 0, dir: "in" });
  const grant = b.sent.at(-1);
  assert.equal(grant.op, "grant");
  sphere.roomLocks.get(0).passes.delete(7);
  await send(sphere, b, { t: "door", op: "go", cycle: grant.cycle });
  assert.equal(b.sent.at(-1).reason, "locked");
  assert.equal(sphere.doorActive, null);
  await send(sphere, b, { t: "door", op: "try", room: 0, pin: "2468" });
  await send(sphere, b, room0);
  assert.equal(sphere.players.get(7).zone, "sphere-0");
  assert.equal(sphere.roomLocks.get(0).passes.has(7), false);
  for (const z of ["none", "sphere-0", "sphere"]) net.setZone(z);
  assert.equal(sockets.length, 2);
  const stale = new Request("https://island.invalid/room?room=arcade", { headers: { "x-transfer-revision": "1" } });
  assert.equal((await arcade.acceptPlayer(stale, verified(6))).status, 409);
  const studio = await travel("dsb-studio", "studio:");
  assert.equal(net.state.sphereAuthority, false);
  const live = homes.get("dsb-studio");
  await send(live, studio, { t: "zone", name: "dsb-studio" });
  await send(live, studio, { t: "zone", name: "sphere-0" });
  assert.equal(live.players.get(6).zone, "dsb-studio");
  assert.equal(live.players.get(6).studioSeat, undefined);
  const hall = await travel("arcade.hall", "arcade:");
  for (const name of ["arcade.hall", "ghost-arena", "block-frenzy"]) {
    net.setZone(name);
    await send(arcade, hall, { t: "zone", name });
    assert.equal(arcade.players.get(6).zone, name);
  }
  assert.equal(sockets.length, 4);
  await travel("outside", "");
  assert.equal(seats.get(6).source, "island:1");
  assert.deepEqual(offers, ["island:1", "island:2", "timechain-sphere", "dsb-studio", "arcade"]);
});

test("rule: a second island home cannot bypass the Conference Room lock or restore its private occupants", async () => {
  for (const MOVEMENT_HOST of ["partitioned", "drain"]) {
    const { island, join, start } = await host({ MOVEMENT_HOST, DESTINATION_ADMISSION: "0" });
    const ws = (await join(6)).webSocket.peer, p = island.players.get(6);
    const { net, sockets } = browser();
    sockets[0].receive(ws.sent.find(m => m.t === "welcome"));
    assert.equal(net.state.privateDoorClosed, true);
    assert.equal(net.state.lockedRooms[0], 1);
    p.body = "player-6";
    const send = msg => island.handleMessage(ws, JSON.stringify(msg));
    await send({ t: "zone", name: "sphere" });
    await send({ t: "door", op: "try", room: 0, pin: "1234" });
    assert.equal(ws.sent.at(-1).reason, "unavailable");
    island.roomLocks.set(0, { pin: "1234", passes: new Map([[6, Date.now() + 60000]]) });
    await send({ t: "door", op: "ask", room: 0, dir: "in" });
    assert.equal(ws.sent.at(-1).op, "denied");
    await send({ t: "zone", name: "sphere-0" });
    assert.equal(p.zone, "sphere");
    assert.equal(island.doorActive, null);
    await send({ t: "zone", name: "sphere-1" });
    assert.equal(p.zone, "sphere-1");
    const queued = socket();
    queued.store = { ...ws.store, id: 7, zone: "sphere", door: { phase: "queued", dir: "in", room: 0, exp: Date.now() + 60000 } };
    ws.store = { ...ws.store, zone: "sphere-0", roomLock: { room: 0, pin: "1234" } };
    const woke = await start("island", [ws, queued]);
    assert.equal(woke.players.has(6), false);
    assert.equal(ws.store, null);
    assert.equal(woke.players.get(7).door, null);
    assert.equal(woke.doorActive, null);
    assert.equal(woke.roomLocks.size, 0);
  }
});

test("contract: browser travels island, casino, aquarium, casino, island and the aquarium keeps both lifts", async () => {
  const { island, aquarium, dial, start } = await host({ DESTINATION_CASINO: "1" });
  const casino = await start("emberden-casino"), { net, sockets } = browser();
  const enter = async (room, tokenPrefix, zone) => {
    if (zone) net.setZone(zone);
    const socket = sockets.at(-1);
    const server = (await dial(6, socket.url)).webSocket.peer;
    const welcome = server.sent.find(m => m.t === "welcome");
    assert.ok(welcome.connectionToken.startsWith(tokenPrefix));
    assert.equal(welcome.splitCasino, true);
    assert.equal(room.players.get(6).ws, server);
    assert.equal(island.players.size + aquarium.players.size + casino.players.size, 1);
    socket.receive(welcome);
    return server;
  };
  const initial = await enter(island, "");
  island.handleMessage(initial, JSON.stringify({ t: "zone", name: "emberden" }));
  assert.equal(island.players.get(6).zone, "outside");
  const upper = await enter(casino, "casino:", "emberden");
  assert.equal(new URL(sockets[1].url).searchParams.get("room"), "emberden-casino");
  for (const name of ["outside", "emberden-p1", "emberden-aquarium"]) {
    casino.handleMessage(upper, JSON.stringify({ t: "zone", name }));
    assert.equal(casino.players.get(6).zone, "emberden");
  }
  for (const car of [0, 1]) {
    const result = await aquarium.galleryCars({ car, floor: 1, to: 1, start: 0 });
    assert.equal(result.trips[car].to, 1);
    assert.ok(upper.sent.some(m => m.t === "gallery-lifts" && m.trips[car]?.to === 1));
  }
  await enter(aquarium, "aquarium:", "emberden-aquarium");
  net.setZone("emberden-p1");
  assert.equal(sockets.length, 3);
  assert.equal(aquarium.players.get(6).suite, undefined);
  await enter(casino, "casino:", "emberden");
  await enter(island, "", "outside");
  assert.equal(sockets.length, 5);
});

test("rule: the verified home fences the island source through a drain and rejects a stale casino key", async () => {
  const { island, aquarium, start } = await host({ DESTINATION_CASINO: "1" });
  const shard = await start("island:9"), casino = await start("emberden-casino");
  shard.islandName = "island:9";
  // Simulate the verified account returned by the private edge lease check.
  const player = { id: 6, login: "player-6", contributor: true };
  const verified = { ...player, seat: { id: 6, home: 9, until: Date.now() + 60000 } };
  const visit = (room, who, key = "") => room.acceptPlayer({
    url: "https://island.invalid/room?home=1" + (key ? "&arrival=" + key : "")
  }, who);
  island.env.MOVEMENT_HOST = "partitioned";
  assert.equal((await visit(casino, player)).status, 503);
  assert.equal((await visit(island, verified)).status, 409);
  await visit(shard, verified);
  const key = shard.players.get(6).nextArrival;
  await visit(casino, verified, key);
  assert.equal(shard.players.size, 0);
  assert.ok(casino.players.has(6));
  await visit(aquarium, verified, casino.players.get(6).nextArrival);
  assert.equal(casino.players.size, 0);
  const returning = aquarium.players.get(6).nextArrival;
  assert.equal((await visit(shard, verified, key)).webSocket.peer.closed.reason, "replaced");
  assert.ok(aquarium.players.has(6));
  island.env.MOVEMENT_HOST = "drain";
  assert.equal((await visit(shard, verified, returning)).status, 101);
  assert.equal(aquarium.players.size, 0);
  assert.ok(shard.players.has(6));
});

test("rule: the casino pilot rejects conflicting routes and retains a full floor's refused source", async () => {
  const { dial, island, aquarium, start } = await host({ DESTINATION_CASINO: "1" });
  await start("emberden-casino");
  const address = "https://island.invalid/room?room=emberden-casino";
  assert.equal((await dial(6, address + "&zone=emberden-aquarium")).status, 400);
  await dial(6, "https://island.invalid/room?zone=emberden-aquarium");
  for (let i = 1; i <= MAX_PLAYERS; i++) await dial(6 + i, address);
  const key = aquarium.players.get(6).nextArrival;
  assert.equal((await dial(6, address + "&arrival=" + key)).webSocket.peer.closed.reason, "full");
  assert.ok(aquarium.players.has(6));
  assert.equal(island.players.size, 0);
});

test("regression: a page carries a link pause across new records and can change it from the aquarium", async () => {
  const { net, sockets, session, fire } = browser();
  let site = await host({ DESTINATION_ADMISSION: "0" });
  async function open() {
    const socket = sockets.at(-1);
    const response = await site.dial(6, socket.url, socket.offer);
    if (socket.offer) assert.equal(new Headers(response.headers).get("sec-websocket-protocol"), socket.offer);
    const server = response.webSocket.peer;
    socket.receive(server.sent.find(m => m.t === "welcome"));
    for (const m of server.sent) if (m.t === "bedrooms" || m.t === "link-pause") socket.receive(m);
    return server;
  }
  await open();
  // The original island confirmed both choices before the page changed rooms.
  sockets[0].receive({ t: "bedrooms", gates: [["HQ-34", 0, false, false, false]], manual: true, auto: true, quiet: true, paused: [] });
  net.setZone("emberden-aquarium");
  const down = site.aquarium, ws = await open();
  assert.equal(down.players.get(6).linksPaused, true);
  assert.equal(session.gates.get("HQ-34")?.enter, false, "arriving below must retain the locked door");
  assert.ok(!ws.sent.some(m => m.t === "bedrooms"), "older pages must not get an empty door list");
  assert.ok(session.manual && session.quiet && session.automatic);
  assert.equal(new URL(sockets[1].url).search, "?zone=emberden-aquarium");
  const awake = await site.start("emberden-aquarium", [ws]);
  assert.equal(awake.players.get(6).linksPaused, true);
  awake.webSocketMessage(ws, JSON.stringify({ t: "bedroom", op: "pause", on: false }));
  sockets[1].receive(ws.sent.findLast(m => m.t === "link-pause"));
  assert.ok(!session.manual && !session.quiet && session.automatic);
  sockets[1].receive({ t: "link-pause", manual: false, auto: true, quiet: false, paused: [7] });
  sockets[1].receive({ t: "links", wants: [7], linked: [], mutual: [7] });
  assert.equal(net.voiceLink(7), "linked", "a pause keeps the saved link on a current page");
  assert.ok(session.paused(7));
  sockets[1].receive({ t: "links", wants: [], linked: [] });
  assert.equal(net.voiceLink(7), "none");
  await awake.webSocketMessage(ws, JSON.stringify({ t: "bedroom", op: "pause", on: true }));
  assert.ok(awake.players.get(6).linksPaused, "a quick new pause is never lost");
  awake.players.get(6).nextPause = 0;
  await awake.webSocketMessage(ws, JSON.stringify({ t: "bedroom", op: "pause", on: false }));
  sockets[1].receive(ws.sent.findLast(m => m.t === "link-pause"));
  net.setZone("emberden");
  assert.equal(session.gates.get("HQ-34")?.enter, false, "the door stays shut until the island replies");
  await open();
  assert.ok(!session.manual && session.automatic);
  // Lose the connection before the page receives the next pause acknowledgment.
  net.bedroomCommand({ op: "pause", on: true });
  sockets.at(-1).onclose({ code: 1006 });
  fire(delay => delay < 1000);
  site = await host({ DESTINATION_ADMISSION: "0" });
  await open();
  assert.equal(site.island.players.get(6).linksPaused, true);
  assert.ok(session.manual && session.automatic);
  assert.equal(session.linkProtocol(6, "hq"), "ooga-links-v1-7", "the page asks to wait for the first HQ pose");
  session.disconnect(true);
  assert.equal(session.linkProtocol(6, "hq"), undefined, "sign-out clears this account's choices");
  session.requestPause({ op: "auto", on: true });
  assert.equal(session.linkProtocol(6, "hq-basement"), "ooga-links-v1-6");
  assert.equal(session.linkProtocol(7, "outside"), undefined);
  assert.equal(session.linkProtocol(6, "outside"), undefined);
});

test("contract: the browser recovers a lost aquarium welcome after a wake even when pongs keep arriving", async () => {
  const { island, dial, start } = await host();
  const { net, sockets, fire, timers } = browser();
  const first = (await dial(6, sockets[0].url)).webSocket.peer;
  const welcome = first.sent.find(m => m.t === "welcome");
  sockets[0].receive(welcome);
  net.setZone("emberden-aquarium");
  assert.equal(sockets[0].closed, protocol.CLOSE_RECONNECT);
  island.webSocketClose(first, sockets[0].closed, "travel", true);
  assert.ok(island.players.get(6).held);
  assert.ok(!sockets[1].url.includes(welcome.resume));
  assert.equal(new URL(sockets[1].url).searchParams.get("arrival"), welcome.nextArrival);
  const lost = (await dial(6, sockets[1].url)).webSocket.peer;
  assert.equal(island.players.size, 0);
  const awake = await start("emberden-aquarium", [lost]);
  const record = awake.players.get(6);
  sockets[1].onopen();
  sockets[1].receive("pong");
  fire(delay => delay === 12000);
  fire(delay => delay < 1000);
  assert.equal(sockets[2].url, sockets[1].url);
  const retry = (await dial(6, sockets[2].url)).webSocket.peer;
  assert.equal(awake.players.get(6), record);
  assert.equal(awake.crossings.recovered, 1);
  assert.equal(lost.closed.reason, "resumed");
  const recovered = retry.sent.find(m => m.t === "welcome");
  assert.ok(recovered.resumed);
  sockets[2].receive(recovered);
  assert.equal(net.state.room, "live");
  assert.equal([...timers.values()].includes(12000), false);
  net.setZone("emberden");
  assert.equal(new URL(sockets[3].url).searchParams.get("arrival"), recovered.nextArrival);
  assert.ok(!sockets[3].url.includes(welcome.nextArrival));
  net.dispose();
});

test("contract: a crash after source release retries from empty state, and a later tab fences the old arrival", async () => {
  const { island, aquarium, join, dial, start } = await host();
  const initial = (await join(8)).webSocket.peer.sent.find(m => m.t === "welcome");
  const url = "https://island.invalid/room?zone=emberden-aquarium&arrival=" + initial.nextArrival;
  const stale = await dial(8, url.replace(initial.nextArrival, crypto.randomUUID()));
  assert.equal(stale.webSocket.peer.closed.reason, "replaced");
  assert.equal(island.players.size, 1);
  aquarium.openPlayer = () => { throw new Error("destination reset"); };
  await assert.rejects(dial(8, url), /destination reset/);
  assert.equal(island.players.size, 0);
  const awake = await start("emberden-aquarium");
  const retry = (await dial(8, url)).webSocket.peer;
  assert.equal(awake.players.get(8).ws, retry);
  const other = (await join(8, true)).webSocket.peer;
  assert.equal((await dial(8, url)).webSocket.peer.closed.reason, "replaced");
  assert.equal(awake.players.get(8).ws, other);
  assert.equal(awake.crossings.conflicts, 1);
});

test("contract: a stalled final upgrade releases the island queue for a retry", async () => {
  const { island, aquarium, join, dial, fire } = await host();
  const initial = (await join(8)).webSocket.peer.sent.find(m => m.t === "welcome");
  const url = "https://island.invalid/room?zone=emberden-aquarium&arrival=" + initial.nextArrival;
  const accepted = Promise.withResolvers(), upgrade = aquarium.fetch.bind(aquarium);
  aquarium.fetch = async request => {
    await upgrade(request);
    accepted.resolve();
    return new Promise(() => {});
  };
  const lost = dial(8, url);
  await accepted.promise;
  aquarium.fetch = upgrade;
  const again = dial(8, url);
  fire(12000);
  await assert.rejects(lost, /Admission timed out/);
  assert.ok((await again).webSocket.peer.sent.find(m => m.t === "welcome").resumed);
  assert.equal(island.joins.size, 0);
  assert.equal(aquarium.players.size, 1);
});

test("contract: concurrent descents cannot both spend the last aquarium seat or evict a refused visitor", async () => {
  const { island, aquarium, join } = await host();
  for (let i = 1; i < MAX_PLAYERS; i++) await join(i, true);
  const first = MAX_PLAYERS, next = first + 1;
  await join(first);
  const waiting = (await join(next)).webSocket.peer;
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const replace = island.replacePlayer.bind(island);
  island.replacePlayer = async id => {
    if (id === first) { entered.resolve(); await release.promise; }
    return replace(id);
  };
  const descent = join(first, true);
  await entered.promise;
  assert.ok(aquarium.arrivals.has(first));
  const refused = (await join(next, true)).webSocket.peer;
  assert.deepEqual(refused.closed, { code: CLOSE_KICK, reason: "full" });
  assert.deepEqual(refused.sent[0], { t: "kick", reason: "full" });
  assert.equal(island.players.get(next).ws, waiting);
  assert.equal(waiting.closed, null);
  release.resolve();
  await descent;
  assert.equal(aquarium.arrivals.size, 0);
  assert.equal(aquarium.players.size, MAX_PLAYERS);
  assert.equal(island.players.has(first), false);
  await join(first);
  assert.ok(island.players.has(first));
  assert.equal(aquarium.players.has(first), false);
});

test("rule: a full island protects held seats and pending arrivals during re-entry", async () => {
  const { island, aquarium, join } = await host();
  for (let i = 1; i < MAX_PLAYERS; i++) await join(i);
  const p = island.players.get(1), key = p.resumeKey;
  island.webSocketClose(p.ws, 1006, "", false);
  assert.ok(p.held);
  const leave = island.leaveSource;
  let resume, reserved;
  const pending = new Promise(resolve => { reserved = resolve; });
  island.leaveSource = async function(id, ...args) {
    if (id === MAX_PLAYERS) await new Promise(resolve => { resume = resolve; reserved(); });
    return leave.call(this, id, ...args);
  };
  const incoming = join(MAX_PLAYERS);
  await pending;
  assert.equal(island.occupiedSeats(), MAX_PLAYERS);
  const visitor = MAX_PLAYERS + 1;
  await join(visitor, true);
  assert.equal((await join(visitor)).webSocket.peer.closed.reason, "full");
  assert.ok(aquarium.players.has(visitor));
  await join(1, false, key);
  assert.equal(island.players.get(1), p);
  assert.ok(!p.held);
  resume();
  await incoming;
  assert.equal(island.arrivals.size, 0);
  assert.equal(island.players.size, MAX_PLAYERS);
});

test("contract: failed release frees the reservation and lets the same account retry", async () => {
  const { island, aquarium, join } = await host();
  await join(9);
  const replace = island.replacePlayer;
  island.replacePlayer = async () => { throw new Error("peer unavailable"); };
  await assert.rejects(join(9, true), /peer unavailable/);
  assert.equal(aquarium.arrivals.size, 0);
  assert.equal(island.joins.size, 0);
  assert.ok(island.players.has(9));
  island.replacePlayer = replace;
  await join(9, true);
  assert.ok(aquarium.players.has(9));
  assert.equal(island.players.has(9), false);
});

test("contract: a lost release reply across a source restart commits exactly once in either direction", async () => {
  for (const below of [true, false]) {
    const { island, aquarium, join, start } = await host();
    const source = below ? island : aquarium, target = below ? aquarium : island;
    const old = (await join(6, !below)).webSocket.peer;
    const release = source.releaseDeparture.bind(source);
    let attempts = 0, replacement;
    source.releaseDeparture = async (id, ticket) => {
      attempts++;
      assert.equal(await release(id, ticket), true);
      replacement = await start(source.ctx.id.name, [old]);
      throw new Error("reply lost");
    };
    const visitor = (await join(6, below)).webSocket.peer;
    assert.equal(attempts, 1);
    assert.equal(replacement.players.size, 0);
    assert.equal(target.players.get(6).ws, visitor);
    assert.equal(target.arrivals.size, 0);
    assert.equal(visitor.sent.filter(m => m.t === "welcome").length, 1);
  }
});

test("rule: a late release cannot evict a resumed or restored connection", async () => {
  const { island, join, start } = await host();
  await join(7);
  const ticket = await island.departureOffer(7);
  const p = island.players.get(7);
  const current = (await join(7, false, p.resumeKey)).webSocket.peer;
  assert.equal(await island.releaseDeparture(7, ticket), false);
  assert.equal(island.players.get(7).ws, current);
  const second = await island.departureOffer(7);
  assert.ok(!JSON.stringify(current.store).includes(second));
  const awake = await start("island", [current]);
  assert.equal(await awake.releaseDeparture(7, second), false);
  assert.equal(awake.players.get(7).ws, current);
  assert.equal(current.closed, null);
});

test("contract: stage ownership is current before a fresh or resumed welcome", async () => {
  const { island } = await host();
  const seat = { home: 1 }, who = { id: 7, login: "player-7", contributor: true, seat };
  island.socketHome = { changed() {}, deadline: () => Infinity };
  island.env.SITE_VOICE = "1";
  const checked = [];
  island.refreshVoiceStage = async (p, renewed) => {
    assert.equal(island.players.get(7), p);
    checked.push(renewed || p.seat);
    island.onChatStage = () => true;
  };
  const open = async (resume = "") => (await island.openPlayer({ url: "https://island.invalid/room?resume=" + resume }, who))
    .webSocket.peer.sent.find(m => m.t === "welcome");
  const first = await open();
  assert.equal(first.voiceElsewhere, true);
  island.onChatStage = () => false;
  const second = await open(first.resume);
  assert.equal(second.voiceElsewhere, true);
  assert.equal(second.resumed, true);
  assert.deepEqual(checked, [seat, seat]);
});

test("rule: an anchor reply after cancellation cannot move voice or drop the newer connection", async () => {
  const { island, join } = await host();
  await join(7);
  const transfers = [];
  island.world = { ...island.world, on: true, depart: (p, zone) => transfers.push([p.login, zone]) };
  const old = island.players.get(7), pending = Promise.withResolvers(), reserved = [];
  island.authority = { depart: () => pending.promise };
  island.reserveVoiceTransfer = (...args) => reserved.push(args);
  const key = old.nextArrival, ticket = await island.departureOffer(7, key);
  const release = island.releaseDeparture(7, ticket, key, "arcade");
  assert.equal(await island.confirmDeparture(7, ticket), false);
  pending.resolve(true);
  assert.equal(await release, false);
  assert.equal(island.players.get(7), old);
  assert.equal(reserved.length, 0);
  assert.deepEqual(transfers, []);
  const next = await island.departureOffer(7, key);
  assert.equal(await island.releaseDeparture(7, next, key, "arcade"), true);
  assert.deepEqual(reserved, [[old, key, "arcade"]]);
  assert.deepEqual(transfers, [[old.login, old.zone]]);
});

test("rule: a timed-out release is canceled at source before another upgrade can use the seat", async () => {
  const { island, aquarium, join, fire } = await host();
  const old = (await join(8)).webSocket.peer;
  const sent = Promise.withResolvers();
  const release = island.releaseDeparture.bind(island);
  island.releaseDeparture = (id, ticket) => {
    sent.resolve(ticket);
    return new Promise(() => {});
  };
  const pending = join(8, true);
  const ticket = await sent.promise;
  fire(3000);
  await assert.rejects(pending, /Admission timed out/);
  assert.equal(aquarium.arrivals.size, 0);
  assert.equal(island.joins.size, 0);
  assert.equal(await release(8, ticket), false);
  assert.equal(island.players.get(8).ws, old);
  island.releaseDeparture = release;
  await join(8, true);
  assert.ok(aquarium.players.has(8));
});

test("rule: both staging peers must opt in, production cannot activate the pilot", async () => {
  for (const MOVEMENT_HOST of ["partitioned", "drain"]) {
    // Without the casino split, fail before asking a per-home Room to own a public venue.
    const h = await host({ MOVEMENT_HOST, DESTINATION_ADMISSION: "0" });
    assert.equal((await h.dial(6, "https://island.invalid/room?room=emberden-casino")).status, 503);
    assert.equal((await h.join(6, true)).status, 503);
  }
  const { island, aquarium, join } = await host();
  await join(5);
  aquarium.arrivals = null;
  assert.equal((await join(5, true)).status, 503);
  assert.ok(island.players.has(5));
  for (const off of [{ ENVIRONMENT: "production" }, { DESTINATION_ADMISSION: undefined }]) {
    const h = await host(off);
    assert.equal(h.island.arrivals, null);
    assert.equal(h.aquarium.destinationReady(), false);
    const hello = (await h.join(5)).webSocket.peer.sent.find(m => m.t === "welcome");
    assert.equal(hello.nextArrival, undefined);
    await h.join(5, true);
    assert.ok(h.aquarium.players.has(5));
    assert.equal(h.island.players.has(5), false);
  }
});
