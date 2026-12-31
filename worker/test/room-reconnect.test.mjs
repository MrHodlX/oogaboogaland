// Room admission, hibernation and reconnects with the cast bundled in the Worker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as protocol from "../src/protocol.js";
import * as studio from "../src/studio-policy.js";
import { publicCommons } from "../src/public-commons.js";
import { memoryD1 } from "./cloudflare-host.mjs";
import { BedroomPrivacy } from "../src/bedroom-privacy.js";
import { splitIsland } from "../src/socket-home.js";

const START = 1800000000000, KEY = "characterCatalogV1";
const plain = (value) => JSON.parse(JSON.stringify(value));
const host = async ({ rows = [{ handle: "New-Ooga", github_login: "owner" }], name = "island" } = {}) => {
  const state = { now: START };
  const stored = new Map(), writes = [], sockets = [], timers = new Map();
  let ready, nextTimer = 0;
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [state.now])); } static now() { return state.now; } }
  const socket = () => ({ readyState: 1, sent: [], attachment: null, closed: null,
    send(text) { this.sent.push(typeof text === "string" ? JSON.parse(text) : text); }, close(code, reason) { this.closed = { code, reason }; this.readyState = 3; },
    serializeAttachment(value) { this.attachment = structuredClone(value); }, deserializeAttachment() { return this.attachment; } });
  class Response { constructor(body, options = {}) { this.body = body; this.status = options.status || 200; this.webSocket = options.webSocket; } async json() { return JSON.parse(this.body); } }
  const env = {};
  const context = { protocol, BedroomPrivacy, ...protocol, ...studio, publicCommons, splitIsland, CAST_ROWS: rows, Date: Clock, Map, Set, ArrayBuffer, DataView, URL, Headers, Response, crypto, console,
    DurableObject: class { constructor(ctx, e) { this.ctx = ctx; this.env = e; } }, WebSocketRequestResponsePair: class {},
    WebSocketPair: class { constructor() { this[0] = socket(); this[1] = socket(); } }, sfuClient: () => null,
    getPlayer: async () => ({ banned_at: null }), deliverHighscores: async () => {}, sha256Hex: async () => "hash",
    setTimeout: (fn) => { timers.set(++nextTimer, fn); return nextTimer; }, clearTimeout: (id) => timers.delete(id),
  };
  const source = readFileSync(new URL("../src/room.js", import.meta.url), "utf8")
    .replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "").replace("export class Room", "class Room") + "\nglobalThis.Room = Room;";
  runInNewContext(source, context);
  const ctx = { id: { name }, setWebSocketAutoResponse() {}, blockConcurrencyWhile: (fn) => { ready = fn(); },
    acceptWebSocket: (ws) => sockets.push(ws), getWebSockets: () => sockets.filter((ws) => ws.readyState === 1),
    getWebSocketAutoResponseTimestamp: () => new Date(state.now), waitUntil() {},
    storage: { get: async (key) => structuredClone(stored.get(key)), put: async (key, value) => { writes.push(key); stored.set(key, structuredClone(value)); },
      delete: async (key) => stored.delete(key), getAlarm: async () => null, setAlarm: async () => {} },
  };
  const h = { state, stored, writes, sockets, ctx, env, socket, timers };
  h.wake = async () => { h.room = new context.Room(ctx, env); await ready; return h.room; };
  h.join = async (id = 1, login = "owner", resume = null) => {
    const count = sockets.length;
    const entry = env.ROOM ? env.ROOM.getByName("island") : h.room;
    const response = await entry.fetch({ url: `https://island.invalid/room?zone=${name}${resume ? "&resume=" + resume : ""}`, headers: new Headers({ upgrade: "websocket",
      "x-player-id": String(id), "x-player-login": login, "x-player-contributor": "0" }) });
    return { response, ws: sockets[count] };
  };
  h.send = (ws, msg) => h.room.webSocketMessage(ws, JSON.stringify(msg));
  await h.wake();
  return h;
};

test("rule: metered gameplay follows the admitted host and only a live shot can continue hidden or in transit", async () => {
  const h = await host();
  const { ws } = await h.join();
  const p = h.room.players.get(1), allowed = (live = false) => h.room.broadcastReady(1, live);
  assert.equal(h.room.broadcastReady(2), null);
  assert.equal(allowed(), false, "the account has not taken a body yet");
  for (const zone of ["factory.hall", "factory.hangar", "lab.cleanroom", "bifrost.chamber", "dsb-outside", "emberden-aquarium"]) {
    p.zone = zone;
    assert.equal(allowed(), false);
    assert.equal(allowed(true), null, "a live shot waits for the destination avatar");
  }
  h.send(ws, { t: "body", name: "New-Ooga" });
  for (const zone of ["outside", "repos", "dsb-outside"]) {
    p.zone = zone;
    assert.equal(allowed(), true);
    p.visible = false;
    assert.equal(allowed(), false);
    assert.equal(allowed(true), true);
    p.visible = true;
  }
  p.zone = "emberden";
  p.pokerVoice = 0;
  assert.equal(allowed(), true);
  p.pokerVoice = null;
  p.held = { detail: { said: "travel" } };
  assert.equal(allowed(), false);
  assert.equal(allowed(true), true);
  p.held = { detail: { said: "" } };
  assert.equal(allowed(true), false);
  p.held = false;
  p.visible = false;
  assert.equal(allowed(true), false);
  p.visible = true;
  p.zone = "hq";
  p.bedroomPending = true;
  assert.equal(allowed(), false);
  assert.equal(allowed(true), true);
  p.bedroomPending = false;
  p.bedroom = { zone: "hq" };
  assert.equal(allowed(), true);
  p.bedroom = null;
  p.zone = "sphere-0";
  p.roomLock = { room: 0 };
  assert.equal(allowed(), true);
  p.roomLock = null;
  p.zone = "arcade.hall";
  p.cabinet = { id: "snake" };
  assert.equal(allowed(), true);
  p.cabinet = null;
  p.zone = "emberden-aquarium";
  p.suiteEntry = { index: 0 };
  assert.equal(allowed(), false);
  assert.equal(allowed(true), true);
  p.suiteEntry = null;
  p.suite = { index: 0, generation: 2 };
  h.room.suiteViews[0] = { generation: 2, members: [1], locked: false };
  assert.equal(allowed(), true);
  const body = p.body;
  p.body = null;
  assert.equal(allowed(true), false, "a suite still requires its admitted body");
  p.body = body;
  h.room.suiteViews[0].locked = true;
  assert.equal(allowed(), true);
  h.room.suiteViews[0].members = [];
  assert.equal(allowed(true), false);
  h.room.suiteViews[0].members = [1];
  p.suite.generation++;
  assert.equal(allowed(), false);
});

test("regression: the original island still checks bedroom doors, voices and seating when its sockets wake during a drain", async t => {
  const names = ["owner", "guest", "visitor"];
  const h = await host({ rows: names.map(handle => ({ handle })) });
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  DB.raw.exec(`
    INSERT INTO players(id,login,created_at,last_login_at) VALUES (1,'owner',0,1),(2,'guest',0,1),(3,'visitor',0,1);
    INSERT INTO character_repos(player_id) VALUES(1);
    INSERT INTO main_room_claims(room_key,player_id) VALUES('HQ-34',1);
    INSERT INTO bedroom_guests(owner,guest) VALUES(1,2);
    INSERT INTO bedroom_privacy(player_id,locked) VALUES(1,1);`);
  Object.assign(h.env, { DB, ENVIRONMENT: "staging", PERSONAL_BEDROOMS: "1", CHARACTER_REPOS: "1" });
  await h.wake();
  const pose = z => ({ t: "pose", x: 0, y: -7, z, yaw: 0 });
  for (const [i, name] of names.entries()) {
    const { ws } = await h.join(i + 1, name);
    h.send(ws, { t: "body", name });
    h.send(ws, { t: "zone", name: "hq" });
    h.send(ws, { t: "hub", on: true });
    h.send(ws, pose(i === 2 ? 22 : 37));
    const p = h.room.players.get(i + 1);
    if (i < 2) p.interior = { key: "HQ-34", revision: "r1", slot: 0, i: 17 + i, x: p.x, z: p.z, until: START + 20000 };
    h.room.saveAttachment(p);
  }
  assert.equal(h.room.players.get(2).bedroom.key, "HQ-34");
  h.env.MOVEMENT_HOST = "drain";
  const room = await h.wake();
  const visitor = room.players.get(3);
  h.send(visitor.ws, pose(37));
  assert.ok(visitor.z < 25);
  assert.ok(visitor.ws.sent.some(m => m.t === "bedroom-return" && m.key === "HQ-34"));
  assert.equal(room.players.get(1).bedroom.key, "HQ-34");
  assert.equal(room.players.get(2).bedroom.key, "HQ-34");
  for (const p of room.players.values()) p.voice = { sub: "sub", pub: "pub", track: "mic", gen: 1, mids: {} };
  const plan = room.voicePlan();
  assert.deepEqual([...plan.get(1)], [2]);
  assert.deepEqual([...plan.get(3)], []);
  // When the owner stands, only occupants should learn who is still seated.
  const owner = room.players.get(1);
  protocol.interiors.leave(room, owner);
  assert.deepEqual(owner.ws.sent.findLast(m => m.t === "interior")?.taken, [[18, 2]]);
  assert.equal(visitor.ws.sent.some(m => m.t === "interior"), false);
});

test("contract: an older tab can claim its alias, follow the crew and reconnect without catalog storage", async () => {
  const h = await host({ rows: [{ handle: "New-Ooga", github_login: "owner" }, { handle: "Second", github_login: "two" }] });
  h.stored.set(KEY, { historical: true });
  const first = (await h.join()).ws, second = (await h.join(2, "two")).ws;
  const welcome = first.sent.find(msg => msg.t === "welcome");
  assert.equal(welcome.catalog, undefined);
  assert.ok(!welcome.features.includes("character-catalog-v1"));
  h.send(first, { t: "body", name: "New-Ooga" });
  assert.equal(h.room.players.get(1).body, "New-Ooga");
  assert.equal((await h.join(3, "New-Ooga")).response.status, 403, "a login cannot take another owner's alias");
  const hub = { t: "hub", on: true, props: true, crew: true };
  h.send(first, hub);
  h.send(second, { ...hub, roster: "a".repeat(64) });
  assert.equal(h.room.hostId, 1);
  const frame = new Uint32Array([3, 10, 0, 0]).buffer;
  h.room.webSocketMessage(first, frame);
  assert.equal(second.sent.at(-1), frame);
  await h.wake();
  assert.equal(h.room.players.get(1).body, "New-Ooga");
  const resumed = (await h.join(2, "two", h.room.players.get(2).resumeKey)).ws;
  assert.equal(resumed.sent.find(msg => msg.t === "welcome").resumed, true);
  h.send(resumed, hub);
  assert.equal(h.room.followers, 1);
  assert.deepEqual(h.stored.get(KEY), { historical: true });
  assert.ok(!h.writes.includes(KEY));
});

test("rule: Commons members stay until their authentication deadlines expire", async () => {
  const h = await host();
  const ws = h.socket();
  protocol.commonsRoom.restore(h.room, ws, { community: true, connId: "member", id: 1, login: "owner", display: "owner",
    principal: "gh:1", authUntil: START + 3600000 }, START);
  h.state.now += 60000;
  h.room.sweepAt = 0;
  await h.room.alarm();
  assert.equal(ws.closed, null);
  h.state.now = START + 3600000; h.room.sweepAt = 0;
  await h.room.alarm();
  assert.equal(ws.closed.reason, "auth_required");
});

test("regression: the island retires the old suite members once on upgrade", async () => {
  const island = await host({ rows: [] }), ended = [];
  island.stored.set("suiteViews", [{ index: 0, generation: 7, members: [3, 4] }]);
  island.env.GAMES = { idFromName: name => name, get: () => ({ changeSuite: async (...args) => ended.push(args) }) };
  await island.wake();
  assert.equal(island.stored.has("suiteViews"), false);
  await island.wake();
  assert.deepEqual(ended, [3, 4].map(id => ["poker:suite-p1:v1", id, 7, "disconnect"]));
});

test("contract: crossing rooms replaces the old voice but carries Commons history and account links", async () => {
  const rows = [{ handle: "owner" }, { handle: "guest" }];
  const island = await host({ rows });
  const aquarium = await host({ rows, name: "emberden-aquarium" });
  island.env.ROOM = aquarium.env.ROOM = { getByName: name => name === "island" ? island.room : aquarium.room };
  const { ws: old } = await island.join(), { ws: guest } = await island.join(2, "guest");
  const player = island.room.players.get(1);
  player.voice.pub = "live";
  await island.send(old, { t: "link", to: 2, on: true });
  await island.send(guest, { t: "link", to: 1, on: true });
  const { ws: diver } = await aquarium.join();
  assert.equal(old.closed.reason, "replaced");
  assert.equal(player.voice.pub, null);
  assert.deepEqual(diver.sent.find(m => m.t === "links").linked, [2]);
  const chat = { t: "chat", text: "from below", clientId: "d1" };
  await aquarium.send(diver, chat);
  assert.ok(diver.sent.some(m => m.t === "chat-ack" && m.clientId === "d1"));
  await island.send(guest, { t: "chat", text: "from above", clientId: "g1" });
  for (const ws of [guest, diver]) assert.deepEqual(ws.sent.filter(m => m.t === "chat").map(m => m.text), ["from below", "from above"]);
  await aquarium.send(diver, { t: "link-all" });
  assert.deepEqual(guest.sent.filter(m => m.t === "links").at(-1).linked, []);
  const { ws: back } = await island.join();
  assert.equal(diver.closed.reason, "replaced");
  assert.deepEqual(back.sent.find(m => m.t === "links").wants, []);
  await island.send(back, chat);
  assert.equal(guest.sent.filter(m => m.t === "chat").length, 2, "retry after crossing");
  const { ws: again } = await aquarium.join();
  assert.deepEqual(again.sent.find(m => m.t === "chat-history").messages.map(m => m.text), ["from below", "from above"]);
  assert.equal(aquarium.room.denOccupied(), true);
  await Promise.all([island.join(), aquarium.join()]);
  assert.equal(island.room.players.has(1), false);
  assert.equal(aquarium.room.players.has(1), true);
  assert.equal(island.room.joins.size, 0);
});

test("regression: a public line that finds a home asleep is shown there once, without the lines before it", async t => {
  const rows = [{ handle: "owner" }, { handle: "guest" }];
  const island = await host({ rows }), home = await host({ rows, name: "island:1" });
  let asleep = false;
  const wake = async () => { if (asleep) { asleep = false; await home.wake(); } return home.room; };
  const names = { island: { publicHistory: () => island.room.publicHistory() },
    "island:1": { commonsLines: async (...args) => (await wake()).commonsLines(...args) } };
  for (const h of [island, home]) {
    Object.assign(h.env, { ENVIRONMENT: "staging", MOVEMENT_HOST: "partitioned", SITE_COMMONS: "1",
      ROOM: { getByName: name => names[name] || { commonsLines() {}, replacePlayer() {} } },
      MOVEMENT_CONTROL: { command: () => ({ ok: true, homes: [{ home: 1, seats: 1 }] }) } });
    await h.wake();
  }
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settle = async () => { for (const ms of [0, 80]) { t.mock.timers.tick(ms); await new Promise(resolve => setImmediate(resolve)); } };
  let speaker = 10;
  const say = text => island.room.aquariumLine({ id: speaker++, login: "far", display: "Far" }, text);
  const join = async (id, login) => {
    const room = await wake(), count = home.sockets.length;
    await room.fetch({ url: "https://island.invalid/room", headers: new Headers({ upgrade: "websocket",
      "x-player-id": String(id), "x-player-login": login, "x-player-contributor": "0" }) });
    return home.sockets[count];
  };
  const heard = ws => ws.sent.filter(m => m.t === "chat").map(m => m.text);
  const history = ws => ws.sent.find(m => m.t === "chat-history").messages.map(m => m.text);
  const owner = await join(1, "owner");
  say("one");
  await settle();
  asleep = true;
  say("two");
  await settle();
  assert.deepEqual(heard(owner), ["one", "two"]);
  // The wake's own read of the ring fails.
  const { publicHistory } = names.island;
  names.island.publicHistory = () => { names.island.publicHistory = publicHistory; throw new Error("simulated outage"); };
  asleep = true;
  say("three");
  await settle();
  assert.deepEqual(heard(owner), ["one", "two", "three"]);
  // A guest's arrival wakes the home while a line is still on its way there, and the wake's read is slow.
  names.island.publicHistory = async () => { await new Promise(resolve => setImmediate(resolve)); return publicHistory(); };
  asleep = true;
  say("four");
  const guest = await join(2, "guest");
  assert.deepEqual(history(guest), ["one", "two", "three", "four"]);
  await settle();
  say("five");
  await settle();
  assert.deepEqual(heard(owner), ["one", "two", "three", "four", "five"]);
  assert.deepEqual(heard(guest), ["five"]);
  // A line misses the home that has woken and filled its ring. The next one brings it along, and nothing older.
  names.island.publicHistory = publicHistory;
  await home.wake();
  await settle();
  const { commonsLines } = names["island:1"];
  names["island:1"].commonsLines = () => { throw new Error("simulated outage"); };
  say("six");
  await settle();
  names["island:1"].commonsLines = commonsLines;
  say("seven");
  await settle();
  assert.deepEqual(heard(guest), ["five", "six", "seven"]);
  // The writer restarts after such a wake. Its first line names no line before it.
  await home.wake();
  await settle();
  island.state.now += 1000;
  await island.wake();
  say("eight");
  await settle();
  assert.deepEqual(heard(guest), ["five", "six", "seven", "eight"]);
  // The home is empty, and whoever comes back cannot be given the history.
  owner.close(1000);
  guest.close(1000);
  await home.wake();
  await settle();
  names.island.publicHistory = () => { names.island.publicHistory = publicHistory; throw new Error("simulated outage"); };
  const back = await join(1, "owner");
  assert.deepEqual(history(back), []);
  say("nine");
  await settle();
  assert.deepEqual(heard(back), ["nine"]);
});

test("contract: two riders and both Ember Den rooms follow the same lifts across simultaneous calls and sleep", async () => {
  const rows = [{ handle: "owner" }, { handle: "guest" }, { handle: "diver" }];
  const island = await host({ rows });
  const aquarium = await host({ rows, name: "emberden-aquarium" });
  island.env.ROOM = aquarium.env.ROOM = { getByName: name => name === "island" ? island.room : aquarium.room };
  const board = async (h, id, x, y, z) => {
    const login = rows[id-1].handle, { ws } = await h.join(id, login);
    if (h === island) h.send(ws, { t: "zone", name: "emberden" });
    h.send(ws, { t: "body", name: login });
    h.send(ws, { t: "pose", x, y, z, yaw: 0 });
    await h.send(ws, { t: "gallery-lift" });
    return ws;
  };
  const trips = ws => ws.sent.filter(m => m.t === "gallery-lifts").at(-1).trips;
  const a = await board(island, 1, 33, .04, -43), b = await board(island, 2, 35, .04, -42);
  const c = await board(aquarium, 3, 41.65, -7.8, -37);
  assert.deepEqual(trips(a), [null, null]);
  const order = { t: "gallery-lift", car: 0, to: 2, start: 0 };
  await Promise.all([island.send(a, order), island.send(b, { ...order, to: 1 })]);
  assert.equal(trips(a)[0].to, 2);
  assert.deepEqual(trips(a), trips(b));
  assert.deepEqual(trips(a), trips(c));
  assert.deepEqual(Object.keys(trips(c)[0]).sort(), ["from", "start", "to", "travel"]);
  const first = trips(c)[0];
  await aquarium.send(c, { ...order, car: 1, to: 1 });
  assert.equal(trips(a)[1].to, 1);
  assert.deepEqual(trips(b)[0], first);
  assert.equal(aquarium.writes.filter(k => k === "galleryTrips").length, 2);
  aquarium.state.now += 1800;
  // The real Room cannot hibernate until its deferred pose timer fires.
  // Preserve the diver at the outer door across the simulated wake.
  aquarium.room.savePoses();
  await aquarium.wake();
  assert.equal(aquarium.room.galleryFree(), 1, "the diver still occupies the outer landing after sleep");
  const joining = await board(aquarium, 1, 34.15, -27.6, -37);
  assert.deepEqual(trips(joining), trips(a));
  assert.equal(a.closed.reason, "replaced");
  assert.equal(island.room.players.has(1), false);
  await aquarium.send(joining, { ...order, start: first.start });
  assert.deepEqual(trips(joining)[0], first);
  aquarium.state.now += 6000;
  await island.send(b, { ...order, to: 0, start: first.start });
  assert.deepEqual(trips(b)[0], first, "an upstairs landing cannot select a floor inside the parked B2 car");
  await island.send(b, { t: "pose", x: 34, y: .04, z: -37, yaw: 0 });
  await island.send(b, { ...order, to: 0, start: first.start });
  assert.equal(trips(joining)[0].from, 2);
  assert.equal(trips(joining)[0].to, 0);
  assert.deepEqual(trips(joining), trips(b));

  const schedule = protocol.pokerService, hint = { t: "gallery-lift", service: true };
  aquarium.state.now = (Math.ceil(aquarium.state.now / schedule.period) + 1) * schedule.period;
  const before = trips(joining);
  await aquarium.send(joining, hint);
  assert.deepEqual(trips(joining), before, "with both approaches busy the waiter leaves both cars for riders");
  await island.send(b, { t: "pose", x: 32, y: .04, z: -30, yaw: 0 });
  await aquarium.send(joining, { t: "pose", x: 32, y: -27.6, z: -30, yaw: 0 });
  aquarium.state.now += schedule.period;
  await Promise.all([island.send(b, hint), aquarium.send(joining, hint)]);
  assert.equal(trips(joining)[0].waiter, aquarium.state.now, "the inner car takes the waiter while the outer door is busy");
  assert.equal(trips(joining)[0].to, 2);
  assert.deepEqual(trips(joining)[1], before[1]);
  assert.deepEqual(trips(joining), trips(b));
  aquarium.state.now += schedule.up;
  await aquarium.send(joining, hint);
  assert.equal(trips(b)[0].to, 0, "the same car can collect him on B2");
  assert.deepEqual(trips(joining), trips(b));
});

test("lost and reclaimed sockets keep private suite poses and voice until a real drop or revocation", async()=>{
  const h=await host({rows:[{handle:"owner"}],name:"emberden-aquarium"});
  const {ws}=await h.join();
  const room=h.room,p=room.players.get(1);
  assert.equal(p.zone,"emberden-aquarium");
  assert.match(p.connectionToken,/^aquarium:/);
  h.send(ws,{t:"zone",name:"emberden"});
  assert.equal(p.zone,"emberden-aquarium");
  Object.assign(p,{body:"owner",x:-20,y:-7.8,z:0,suite:{index:0,generation:3}});
  const view={index:0,generation:3,revision:5,host:1,members:[1],available:false,opened:0};
  await room.suiteChanged(view);
  room.webSocketClose(ws,1006,"",false);
  assert.ok(p.held);
  assert.equal(room.suitePresent(1,0,3),false);
  for(let i=0;i<2;i++){
    const resumed=(await h.join(1,"owner",p.resumeKey)).ws;
    assert.equal(room.suitePresent(1,0,3),true);
    assert.equal(resumed.sent.find(m=>m.t==="suite").admitted,true);
    assert.deepEqual(plain(resumed.attachment.suite),{index:0,generation:3});
    assert.ok(room.suitePose(p,{x:-22,y:-7.8,z:0}));
    const mic={track:"mic",sub:"sub"};
    const voices=protocol.voicePeers([{...p,voice:mic},{id:2,zone:"emberden-aquarium",body:"visitor",voice:mic}]);
    assert.deepEqual(voices.get(1),[]);
  }
  // Walking out while offline may put the first pose far beyond the threshold.
  assert.equal(room.suitePose(p,{x:0,y:-7.8,z:0}),false);
  room.hold(p,{code:1006});
  const outside=(await h.join(1,"owner",p.resumeKey)).ws;
  await h.send(outside,{t:"pose",x:0,y:-7.8,z:0,yaw:0});
  assert.equal(p.suite,null);
  assert.equal(p.x,0);

  Object.assign(p,{x:-20,suite:{index:0,generation:3}});
  const line={t:"chat",text:"Private",clientId:"one",suite:p.suite};
  assert.equal(protocol.parseClientMessage(JSON.stringify({...line,suite:{index:6,generation:3}})),null);
  await h.send(outside,{...line,suite:{index:0,generation:2}});
  assert.equal(outside.sent.at(-1).t,"chat-rejected");
  room.hold(p,{code:1006});
  await room.suiteChanged({...view,revision:6,host:0,available:true,members:[]});
  const back=(await h.join(1,"owner",p.resumeKey)).ws;
  assert.equal(back.sent.find(m=>m.t==="suite").admitted,false);
  assert.equal(room.suitePresent(1,0,3),false);
  await h.send(back,line);
  assert.equal(back.sent.at(-1).t,"chat-rejected");
  assert.ok(!back.sent.some(m=>m.t==="chat"));
});

test("walking into an unlocked suite and out again never reaches its table, and keeps a voice link with someone outside", async () => {
  const h = await host({ rows: [{ handle: "owner" }, { handle: "friend" }], name: "emberden-aquarium" });
  h.env.GAMES = { idFromName: (name) => name, get: () => { throw new Error("a table was woken"); } };
  const a = (await h.join()).ws, b = (await h.join(2, "friend")).ws, room = h.room, p = room.players.get(1), q = room.players.get(2);
  // Outside P3's door, west: its threshold is at x -18.
  for (const [who, body, x] of [[p, "owner", -17.5], [q, "friend", -10]]) Object.assign(who, { body, x, y: -7.8, z: 0, voice: { pub: "p", sub: "s", track: "mic", gen: 1, mids: {}, pubMid: null } });
  room.sfu = {};
  room.links = new Map([[1, new Set([2])], [2, new Set([1])]]);
  await h.send(a, { t: "suite", op: "enter", index: 2, generation: 0 });
  assert.equal(a.sent.findLast((m) => m.t === "suite").admitted, true);
  await h.send(a, { t: "pose", x: -18.6, y: -7.8, z: 0, yaw: 0 });
  assert.deepEqual(plain(p.suite), { index: 2, generation: 1 });
  const heard = () => [1, 2].map((id) => plain(room.voicePlan().get(id)));
  assert.deepEqual(heard(), [[2], [1]], "linked, they hear each other through the door");
  room.links = new Map();
  assert.deepEqual(heard(), [[], []], "unlinked, the room is its own place");
  h.state.now += 1000;
  await h.send(a, { t: "pose", x: -17.5, y: -7.8, z: 0, yaw: 0 });
  assert.equal(p.suite, null);
  await h.send(a, { t: "suite", op: "enter", index: 2, generation: 1 });
  assert.ok(!a.sent.some((m) => m.t === "suite" && m.error));
  assert.ok(h.stored.get("suiteViews")[2].members.includes(1));
});

test("contract: B2 starts one floor clock for live players, skips taken stools and stops on departure", async () => {
  const rows = [{ handle: "owner" }, { handle: "guest" }];
  const h = await host({ rows, name: "emberden-aquarium" });
  const F = protocol.pokerSlotFloor, calls = [];
  h.env.GAMES = { idFromName: name => name, get: name => ({ guestPull: async beat => calls.push([name, beat]) }) };
  let beat = Math.floor(START / F.beatMs) + 1;
  while (F.pull(beat) < 0 || F.pull(beat + 1) < 0 || F.pull(beat + 2) < 0 || F.pull(beat + 3) < 0) beat++;
  h.state.now = beat * F.beatMs - 100;
  const a = (await h.join()).ws, b = (await h.join(2, "guest")).ws;
  const pose = (ws, y, { x, z } = { x: 0, z: 0 }) => h.send(ws, { t: "pose", x, y, z, yaw: 0 });
  const fire = () => {
    h.state.now = beat++ * F.beatMs;
    h.timers.get(h.room.slotTimer)();
  };
  await h.send(a, { t: "body", name: "owner" });
  await pose(a, -14.4);
  assert.ok(!h.room.slotTimer, "B1 alone");
  await pose(a, -27.6);
  const timer = h.room.slotTimer;
  await h.send(b, { t: "body", name: "guest" });
  await pose(b, -27.6);
  assert.ok(timer && h.room.slotTimer === timer);
  fire();
  assert.deepEqual(calls, [[F.host, beat - 1]]);
  await pose(a, -27.6, F.seats[F.pull(beat)].chair);
  fire();
  assert.equal(calls.length, 1, "the player took this stool");
  await pose(a, -14.4);
  fire();
  assert.equal(calls.length, 2, "one remaining visitor");
  await h.room.webSocketClose(b, 1006, "", false);
  fire();
  assert.equal(calls.length, 2, "a disconnected body cannot keep the clock running");
  assert.ok(!h.room.slotTimer);
});
