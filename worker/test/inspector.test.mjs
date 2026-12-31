// The Durable Object inspector: the allowlist, the reporter, the Inspector's rules and object, the room's lines and the
// two routes, with the Cloudflare host mocked as the other room tests do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { DatabaseSync } from "node:sqlite";
import * as protocol from "../src/protocol.js";
import * as studioPolicy from "../src/studio-policy.js";
import { sha256Hex } from "../src/crypto.js";
import { getPlayer } from "../src/db.js";
import { listed, listedIds } from "../src/allowlist.js";
import { inspectorAllowed, inspectorOn, inspectReporter, INSPECT_FEATURE } from "../src/inspect-report.js";
import { roomMetrics, islandPressure } from "../src/inspect-room.js";
import { canInspectOwners, deliverUsage, inspectOwners } from "../src/inspect-owners.js";
import { absorb, cleanReport, KEEP_MS, LOG_KEEP, nextAlarm, expiredEvents, STALE_MS, sweep } from "../src/inspector-logic.js";
import { routeFixture } from "./routes.mjs";
import { readJsonc } from "./cloudflare-host.mjs";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// An INSPECTOR binding that keeps every report it is sent and answers as the Inspector would.
const binding = (watchUntil = 0) => {
  const reports = [];
  return { reports, getByName: () => ({ report: async (r) => {
    assert.equal(Object.getPrototypeOf(r.counters), Object.prototype, "RPC counters must have the ordinary object prototype");
    assert.equal(Object.getPrototypeOf(r.peaks), Object.prototype, "RPC peaks must have the ordinary object prototype");
    reports.push(structuredClone(r)); return { watchUntil }; } }) };
};

test("the allowlist names accounts by id, and one malformed value lets nobody in", () => {
  assert.deepEqual(listedIds("12, 34"), [12, 34]);
  assert.ok(listed("12,34", 34));
  for (const bad of ["", "  ", "12,x", "12,,34", "-1", "1.5", undefined]) assert.deepEqual(listedIds(bad), [], String(bad));
  assert.ok(!listed("12", 13) && !listed("12", 0));
  const INSPECTOR = binding();
  assert.ok(!inspectorOn({ INSPECTOR }), "unset is off");
  assert.ok(!inspectorOn({ INSPECTOR_IDS: "12" }), "off without the binding");
  assert.ok(inspectorOn({ INSPECTOR, INSPECTOR_IDS: "12" }));
  assert.ok(inspectorAllowed({ INSPECTOR, INSPECTOR_IDS: "12" }, 12) && !inspectorAllowed({ INSPECTOR, INSPECTOR_IDS: "12" }, 7));
  assert.ok(studioPolicy.studioHostAllowed({ STUDIO_HOST_IDS: "5" }, 5) && !studioPolicy.studioHostAllowed({ STUDIO_HOST_IDS: "5,x" }, 5), "the Studio reads the same rule");
});

test("a reporter switched off sends nothing and costs nothing", async () => {
  const INSPECTOR = binding(), waited = [];
  const r = inspectReporter({ waitUntil: (p) => waited.push(p) }, { INSPECTOR }, "Room", () => "island", () => { throw new Error("state read while off"); });
  assert.equal(r.on, false);
  assert.equal(r.meter, null);
  r.woke(3); r.event("join", { id: 1, login: "a" }); r.count("in"); r.peak("late", 9); r.tick(); r.watch(Date.now() + 1000);
  await flush();
  assert.equal(INSPECTOR.reports.length, 0);
  assert.equal(waited.length, 0);
});

test("a reporter batches events into one report, and sends its rows once someone watches", async () => {
  const INSPECTOR = binding(Date.now() + 60000), details = [];
  const ctx = { waitUntil: () => {} };
  const r = inspectReporter(ctx, { INSPECTOR, INSPECTOR_IDS: "1", CF_VERSION_METADATA: { id: "v-one" } }, "Room", () => "island", (detail) => { details.push(detail); return { status: "live", sockets: 2 }; });
  r.woke(2);
  r.event("join", { id: 7, login: "a" }, { replaced: false });
  r.event("zone", { id: 7, login: "a" }, { from: "outside", to: "factory" });
  r.count("in", 3);
  await flush(); await flush();
  assert.equal(INSPECTOR.reports.length, 2, "one report for the burst, then one more with the rows once it heard it is watched");
  const [first, second] = INSPECTOR.reports;
  assert.deepEqual(first.wake, { sockets: 2 });
  assert.equal(first.version, "v-one");
  assert.deepEqual(first.events.map((e) => e.kind), ["join", "zone"]);
  assert.deepEqual(first.counters, { in: 3 });
  assert.deepEqual(details, [false, true]);
  assert.equal(second.events.length, 0);
  assert.equal(second.wake, null);
  assert.ok(r.meter, "Room detail starts when the Inspector acknowledges a viewer");
});

test("a late Inspector RPC keeps the log but cannot replace or refresh a newer sample from the same Room", () => {
  const sample = (at, players) => cleanReport({ cls: "Room", name: "island", at, state: { status: "live", players },
    events: [{ kind: "join", at }] });
  const { row } = absorb(null, sample(110, 2), 130);
  const late = absorb(row, sample(100, 1), 140);
  assert.equal(late.row, row);
  assert.equal(late.events[0].at, 100);
  assert.equal(absorb(row, sample(110, 3), 150).row.state.players, 3, "a timestamp is not a unique report id");
});

test("watched detail bounds tick samples and message labels, counts bytes and never includes message bodies", () => {
  const meter = roomMetrics(1), text = "🔊 私 é \ud800";
  for (let i = 0; i < 300; i++) meter.incoming("untrusted" + i, text);
  meter.incoming("binary", new ArrayBuffer(16));
  const p = {};
  meter.pose(p, 900); meter.pose(p, 901); meter.pose({}, 910);
  for (let i = 0; i < 300; i++) meter.tick(1000 + i, 1000);
  const report = () => cleanReport({ cls: "Room", name: "test", state: { sample: meter.report() } }).state.sample;
  const s = report();
  assert.deepEqual(s.bytes, { other: 300 * Buffer.byteLength(text), binary: 16 });
  assert.deepEqual([s.highWater, s.pending, s.waited, s.coalesced], [2, 0, 100, 1]);
  assert.deepEqual([s.samples, s.ticks, s.p50, s.p95, s.p99], [256, 300, 171, 287, 297]);
  meter.tick(2000, 1999);
  assert.equal(report().ticks, 301);
  assert.equal(s.ticks, 300);
  assert.doesNotMatch(JSON.stringify(s), /untrusted|私/);
});

test("reports are bounded at the Inspector's door", () => {
  assert.equal(cleanReport({ cls: "Nope", name: "x" }), null);
  assert.equal(cleanReport({ cls: "Room", name: "bad name!" }), null);
  const r = cleanReport({ cls: "Room", name: "island", span: 1000, state: { status: "live", note: "x".repeat(500), deep: { a: { b: { c: { d: 1 } } } }, rows: Array(100).fill({ id: 1 }) },
    counters: { in: 5, bad: "x", nan: NaN }, events: [{ at: 1, kind: "leave", id: 3, login: "a".repeat(80), fields: { code: 1006, nested: { x: 1 } } }, { at: 1, kind: "invented" }] });
  assert.equal(r.state.note.length, 120);
  assert.equal(r.state.rows.length, 64);
  assert.deepEqual(r.state.deep, { a: {} }, "nothing deeper than three levels");
  assert.deepEqual(r.counters, { in: 5 });
  assert.equal(r.events.length, 1, "an unknown kind is dropped");
  assert.equal(r.events[0].login.length, 40);
  assert.deepEqual(r.events[0].fields, { code: 1006 });
});

test("a wake with fewer sockets than the room last reported is logged, a deploy named, and a plain nap only counted", () => {
  const report = (extra) => cleanReport({ cls: "Room", name: "island", span: 2000, version: "v1", state: { status: "live", sockets: 5 }, counters: { in: 10 }, ...extra });
  const { row: first } = absorb(undefined, report({}), 1000);
  assert.equal(first.rates.in, 5, "per second over the time since the last report");
  const nap = absorb(first, report({ wake: { sockets: 5 } }), 61000);
  assert.equal(nap.events.length, 0);
  assert.equal(nap.row.wakes, 1);
  assert.equal(nap.row.slept, 60000);
  const lost = absorb(nap.row, report({ wake: { sockets: 2 }, state: { status: "live", sockets: 2 } }), 70000);
  assert.deepEqual(lost.events.map((e) => [e.kind, e.fields.lost, e.fields.deployed]), [["wake-lost", 3, false]]);
  const deployed = absorb(nap.row, report({ wake: { sockets: 0 }, version: "v2", state: { status: "empty", sockets: 0 } }), 70000);
  assert.deepEqual(deployed.events.map((e) => [e.kind, e.fields.lost, e.fields.deployed]), [["wake-lost", 5, true]]);
  assert.equal(deployed.events[0].key, "Room:island");
});

test("busy rows go stale after five quiet minutes, the rest leave after a day, and the log keeps its last lines", () => {
  const live = { key: "Room:island", status: "live", lastSeen: 0 }, empty = { key: "GameHost:g", status: "idle", lastSeen: 0 };
  assert.deepEqual(sweep([live, empty], STALE_MS - 1), { stale: [], removed: [] });
  const { stale, removed } = sweep([live, empty], KEEP_MS);
  assert.deepEqual(stale.map((r) => [r.status, r.was]), [["stale", "live"]]);
  assert.deepEqual(removed, ["GameHost:g"]);
  assert.equal(nextAlarm([live], [], 10), STALE_MS);
  assert.equal(nextAlarm([], [], 10), null);
  const events = Array.from({ length: LOG_KEEP + 3 }, (_, i) => ({ at: i }));
  assert.equal(expiredEvents(events, 0).length, 3);
  assert.equal(expiredEvents([{ at: 0 }, { at: KEEP_MS }], KEEP_MS).length, 1, "a day old goes at its deadline");
  const delayed = [{ id: 1, at: KEEP_MS }, { id: 2, at: 0 }, { id: 3, at: KEEP_MS + 1 }];
  assert.deepEqual(expiredEvents(delayed, KEEP_MS).map(e => e.id), [2], "late reports expire without deleting newer ones");
  assert.equal(nextAlarm([], delayed, 1), KEEP_MS, "the earliest event can be behind a newer one");
});

// The real room, as doorway.test.mjs runs it, with the inspector on.
const roomHost = ({ name = "island", sfu = null, inspector = true, env = {} } = {}) => {
  let now = 100000;
  const accepted = [];
  const socket = () => ({
    sent: [], bytes: 0, closed: null, store: null,
    send(data) { this.bytes += typeof data === "string" ? data.length : data.byteLength; this.sent.push(typeof data === "string" ? JSON.parse(data) : data); },
    close(code, reason) { this.closed = { code, reason }; },
    serializeAttachment(value) { this.store = JSON.parse(JSON.stringify(value)); },
    deserializeAttachment() { return this.store; },
  });
  class WebSocketPair { constructor() { this[0] = socket(); this[1] = socket(); } }
  class Response {
    constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.webSocket = init.webSocket; }
    clone() { return this; }
    async json() { return JSON.parse(this.body); }
  }
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const source = readFileSync(new URL("../src/room.js", import.meta.url), "utf8")
    .replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "")
    .replace("export class Room", "class Room") + "\nglobalThis.Room = Room;";
  const context = {
    ...protocol, ...studioPolicy, sha256Hex, getPlayer, sfuClient: () => sfu,
    CAST_ROWS: [{ handle: "a", github_login: "a" }, { handle: "b", github_login: "b" }],
    DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
    WebSocketPair, Response, WebSocketRequestResponsePair: class {}, URL, crypto, Date: Clock, Map, Set, setTimeout, clearTimeout, console, ArrayBuffer, DataView,
  };
  runInNewContext(source, context);
  const stored = new Map(), INSPECTOR = binding();
  let ready;
  const ctx = {
    id: { name }, waitUntil: () => {},
    setWebSocketAutoResponse() {}, blockConcurrencyWhile: (fn) => ready = fn(), acceptWebSocket: (ws) => accepted.push(ws),
    getWebSockets: () => accepted.filter((ws) => !ws.closed), getWebSocketAutoResponseTimestamp: () => null,
    storage: {
      get: async (key) => Array.isArray(key) ? new Map(key.filter((k) => stored.has(k)).map((k) => [k, stored.get(k)])) : stored.get(key),
      put: async (key, value) => { stored.set(key, value); }, getAlarm: async () => null, setAlarm: async () => {},
    },
  };
  const room = new context.Room(ctx, { ...(inspector ? { INSPECTOR, INSPECTOR_IDS: "1" } : {}), ...env });
  const join = async (id, login) => {
    const before = accepted.length;
    await room.fetch({ url: "https://island.invalid/room", headers: new Headers({ upgrade: "websocket", "x-player-id": String(id), "x-player-login": login, "x-player-contributor": "0" }) });
    return accepted[before];
  };
  const events = () => INSPECTOR.reports.flatMap((r) => r.events);
  const counters = () => INSPECTOR.reports.reduce((sum, r) => { for (const [k, n] of Object.entries(r.counters)) sum[k] = (sum[k] || 0) + n; return sum; }, {});
  return { room, ready, join, events, counters, accepted, INSPECTOR, advance: (ms) => { now += ms; } };
};

const pressureEnv = { ENVIRONMENT: "staging", MOVEMENT_HOST: "partitioned",
  ISLAND_PRESSURE_LIMITS: JSON.stringify({ cpuMsPerSecond: 100, tickLateMs: 10, incomingBytesPerSecond: 1000,
    outgoingBytesPerSecond: 1000, pendingPoses: 2, snapshotAgeMs: 200 }) };

test("contract: physical home pressure spans renewals without a viewer or detail retention", async () => {
  const { room, join, advance, INSPECTOR } = roomHost({ inspector: false, name: "island:12", env: pressureEnv });
  const ws = await join(8, "a");
  const message = JSON.stringify({ t: "visible", on: true });
  room.webSocketMessage(ws, message);
  assert.equal(room.motionPressure(12), undefined);
  advance(3000);
  assert.equal(room.motionPressure(1), undefined);
  const first = room.motionPressure(12);
  assert.equal(first.cpu, null);
  assert.equal(first.partial, true);
  assert.equal(first.incoming, message.length / 3 / 1000);
  assert.ok(first.outgoing > 0);
  const old = room.motion;
  room.motion = { stats: () => ({ inputBatches: 3, frameWrites: 3, player: 42 }) };
  const ops = room.islandOperations();
  room.motion = old;
  assert.equal(ops.inputBatches, 3);
  assert.equal(ops.frameWrites, 3);
  assert.equal(ops.connected, 1);
  assert.equal(ops.home, 12);
  assert.doesNotMatch(JSON.stringify(ops), /login|session|body|message|player/);
  assert.equal(room.inspectState(false).pressure, first);
  assert.equal(room.inspectState(false).sample, undefined);
  assert.equal(INSPECTOR.reports.length, 0);
  const cpu = { owner: 12, at: 103000, cpuMsPerSecond: 95 };
  for (const change of [{ owner: 1 }, { at: 103001 }, { at: 97000 }, { cpuMsPerSecond: -1 }])
    assert.equal(room.reportIslandCpu({ ...cpu, ...change }), false);
  assert.equal(room.reportIslandCpu(cpu), true);
  assert.equal(room.reportIslandCpu(cpu), false);
  advance(3000);
  const full = room.motionPressure(12);
  assert.equal(full.cpu, .95);
  assert.equal(full.partial, false);
  assert.equal(full.incoming, 0);
  advance(3000);
  assert.equal(room.motionPressure(12).cpu, null);
  advance(6000);
  assert.equal(room.islandOperations().pressure, undefined);
  assert.equal(room.motionPressure(12), undefined);
});

test("rule: valid named staging homes alone can sample pose backlog and late flushes", () => {
  for (const name of ["island", "island:00", "island:33", "chat:9", "emberden-aquarium"])
    assert.equal(islandPressure(pressureEnv, name, 0), null);
  for (const change of [{ ENVIRONMENT: "production" }, { MOVEMENT_HOST: "drain" },
    { ISLAND_PRESSURE_LIMITS: "{}" }, { ISLAND_PRESSURE_LIMITS: "{" }])
    assert.equal(islandPressure({ ...pressureEnv, ...change }, "island:1", 0), null);
  const meter = islandPressure(pressureEnv, "island:32", 0), p = {};
  meter.pose(p, 120);
  meter.pose(p, 140);
  meter.tick(270, 250);
  meter.pose(p, 800);
  meter.pose({}, 810);
  const first = meter.sample(32, 1000);
  assert.equal(first.backlog, 1);
  assert.equal(first.snapshotAge, 1);
  assert.equal(first.tickLate, 2);
  assert.equal(meter.sample(32, 2000).snapshotAge, 6);
  meter.cancel();
  assert.equal(meter.sample(32, 3000).snapshotAge, 0);
});

test("the room tells the inspector who joined, moved and dropped, with what the close said", async () => {
  const { room, join, events, advance } = roomHost();
  const a = await join(1, "a"), b = await join(2, "b");
  assert.ok(a.sent[0].features.includes(INSPECT_FEATURE), "pages hear the inspector is on");
  room.webSocketMessage(a, JSON.stringify({ t: "zone", name: "factory" }));
  room.webSocketMessage(b, JSON.stringify({ t: "visible", on: false }));
  advance(65000);
  room.webSocketClose(a, 1006, "", false);
  room.webSocketClose(b, 1000, "paused", true);
  await flush();
  const lines = events();
  assert.deepEqual(lines.filter((e) => e.kind === "join").map((e) => e.login), ["a", "b"]);
  assert.deepEqual(lines.find((e) => e.kind === "zone").fields, { from: "outside", to: "factory" });
  assert.deepEqual(lines.find((e) => e.kind === "visible").fields, { visible: false });
  // A socket lost without a close frame is held for its page (room.js `hold`); a clean close is a leave at once.
  const held = lines.find((e) => e.kind === "hold");
  assert.deepEqual([held.login, held.fields.code, held.fields.clean, held.fields.zone, held.fields.on], ["a", 1006, false, "factory", 65000]);
  const [left] = lines.filter((e) => e.kind === "leave");
  assert.deepEqual([left.login, left.fields.code, left.fields.said, left.fields.clean], ["b", 1000, "paused", true]);
});

test("watching counts the Room's real state fan-out, held seats and pending arrivals without changing seats", async () => {
  const { room, join, INSPECTOR } = roomHost();
  const a = await join(1, "a"), b = await join(2, "b");
  await flush();
  assert.equal(room.inspect.meter, null);
  room.inspectWatch(Date.now() + 60000);
  const msg = JSON.stringify({ t: "visible", on: false });
  room.webSocketMessage(a, msg);
  room.dirty = true;
  room.snapshot();
  const frames = [a, b].map((ws) => ws.sent.find((m) => m.t === "state"));
  b.closed = { code: 1006 };
  room.webSocketClose(b, 1006, "", false);
  room.arrivals = new Set([2, 3]);
  await flush();
  const { sample, seats, rows } = cleanReport(INSPECTOR.reports.at(-1)).state;
  assert.equal(sample.bytes.visible, Buffer.byteLength(msg));
  assert.equal(sample.holds, 1);
  assert.equal(sample.snapshots, 2);
  assert.equal(sample.snapshotBytes, frames.reduce((n, frame) => n + Buffer.byteLength(JSON.stringify(frame)), 0));
  assert.deepEqual([seats.connected, seats.held, seats.reserved, seats.expired, seats.occupied], [1, 1, 0, 0, 3]);
  assert.equal(rows.find((r) => r.id === 2).held, true);
  assert.deepEqual([...room.arrivals], [2, 3], "viewing must not release or persist any seat");
  assert.equal(room.inspect.meter, null, "the next answer ended the watch");
  assert.equal(room.inspectState(false).sample, undefined);
});

test("contract: private recovery totals count only new reservations and expose no keys or roster contents", async () => {
  const { room, join } = roomHost({ env: { ENVIRONMENT: "staging" } });
  await join(1, "a");
  room.arrivals = new Set([1, 2, 3, 4]);
  room.departures = new Map([[5, "private-departure"]]);
  room.crossings = { attempts: 6, recovered: 2, reconciled: 1, conflicts: 1, failed: 0, key: "private-arrival" };
  room.roster = { changed() {}, view() { assert.fail("a report must not ask the browser to resync"); },
    summary: () => ({ revision: 11, ready: true, checks: 2, repairs: 1, outages: 0, epoch: "private-epoch" }) };
  const state = cleanReport({ cls: "Room", name: "island", state: room.inspectState(false) }).state;
  assert.equal(state.seats.occupied, 4);
  assert.deepEqual(state.crossing, { attempts: 6, recovered: 2, reconciled: 1, conflicts: 1, failed: 0,
    pending: 3, upgrading: 4, releasing: 1 });
  assert.deepEqual(state.relay, { revision: 11, ready: true, checks: 2, repairs: 1, outages: 0 });
  assert.deepEqual([...room.arrivals], [1, 2, 3, 4]);
  assert.doesNotMatch(JSON.stringify(state), /private|ticket|session|resumeKey/);
  room.env.ENVIRONMENT = "production";
  assert.equal(room.inspectState(false).crossing, undefined);
  assert.equal(room.inspectState(false).relay, undefined);
});

test("the room counts every message it sends, NPC frames on counters of their own", async () => {
  const { room, join, counters, accepted } = roomHost();
  const a = await join(1, "a"), b = await join(2, "b");
  const send = (ws, msg) => room.webSocketMessage(ws, JSON.stringify(msg));
  send(a, { t: "body", name: "a" }); send(b, { t: "body", name: "b" });
  send(a, { t: "hub", on: true, crew: true }); send(b, { t: "hub", on: true, crew: true });
  const host = room.hostId === 1 ? a : b, follower = host === a ? b : a;
  // An NPC frame relayed, a reaction and a shot to the zone, a hockey table told to the hall, and a chat line.
  room.webSocketMessage(host, new ArrayBuffer(1000));
  send(a, { t: "react", e: "👍" });
  send(a, { t: "shot", a: [0, 0, 0, 1, 0, 0] });
  send(a, { t: "zone", name: "arcade.hall" }); send(b, { t: "zone", name: "arcade.hall" });
  room.broadcastZone("arcade.hall", { t: "hockey", k: "busy", i: 0 });
  await send(b, { t: "chat", text: "hello", clientId: "c1" });
  // An event so the last counts go out in a report.
  send(b, { t: "visible", on: false });
  await flush(); await flush();
  const c = counters();
  assert.ok(follower.sent.some((m) => m instanceof ArrayBuffer), "the follower got the frame");
  assert.equal(c.out, accepted.reduce((n, ws) => n + ws.sent.length, 0), "every send is counted");
  assert.equal(c.outBytes, accepted.reduce((n, ws) => n + ws.bytes, 0), "and every byte");
  assert.deepEqual([c.npc, c.npcOut, c.npcBytes], [1, 1, 1000], "one frame in, relayed once, its bytes apart");
});

test("what the room relays to an Ooga Chat member's socket is counted too", async () => {
  const { room, join, counters, accepted } = roomHost();
  const member = { sent: [], bytes: 0, closed: null, store: { community: true, connId: "m1", id: 3 },
    send(data) { this.bytes += data.length; this.sent.push(JSON.parse(data)); }, close(code, reason) { this.closed = { code, reason }; },
    serializeAttachment(v) { this.store = v; }, deserializeAttachment() { return this.store; } };
  room.community = new Map([["m1", { community: true, connId: "m1", ws: member, id: 3, login: "c", display: "c" }]]);
  accepted.push(member);
  const a = await join(1, "a");
  room.webSocketMessage(a, JSON.stringify({ t: "body", name: "a" }));
  await room.webSocketMessage(a, JSON.stringify({ t: "chat", text: "hello", clientId: "c1" }));
  room.webSocketMessage(a, JSON.stringify({ t: "visible", on: false }));
  await flush(); await flush();
  const c = counters();
  assert.ok(member.sent.length >= 2, "the member heard the join and the line");
  assert.equal(c.out, accepted.reduce((n, ws) => n + ws.sent.length, 0));
  assert.equal(c.outBytes, accepted.reduce((n, ws) => n + ws.bytes, 0));
});

test("nothing in the room's code writes to a socket but Room.send, so no send goes uncounted", () => {
  // Other objects' sockets (the Audience, a game host, the Inspector, the World Map's WorldWatch), the kick
  // a closed venue answers with and the inspector's own browser pages are not the room's.
  const others = new Set(["audience.js", "audience-media.js", "game-host.js", "closed-game.js", "inspector.js", "inspect-page.js", "inspect-shell.js", "world-watch.js"]);
  const dir = new URL("../src/", import.meta.url), raw = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".js") || others.has(name)) continue;
    readFileSync(new URL(name, dir), "utf8").split("\n").forEach((line, i) => {
      if (/\.send\(/.test(line) && !/\broom\.send\(/.test(line) && !(name === "room.js" && /\bthis\.send\(/.test(line))) raw.push(name + ":" + (i + 1) + ": " + line.trim());
    });
  }
  assert.equal(raw.length, 1, "only Room.send itself: " + raw.join(" | "));
  assert.match(raw[0], /^room\.js:\d+: ws\.send\(data\);$/);
});

test("a page back from a drop says why, once a connection; a stale eviction names its kick", async () => {
  const { room, join, events, advance } = roomHost();
  const a = await join(1, "a");
  const back = { t: "back", why: "heartbeat", code: 1006, clean: false, down: 4200 };
  room.webSocketMessage(a, JSON.stringify(back));
  room.webSocketMessage(a, JSON.stringify(back));
  assert.equal(protocol.parseClientMessage(JSON.stringify({ ...back, why: "made-up" })), null);
  assert.equal(protocol.parseClientMessage(JSON.stringify({ ...back, down: -1 })), null);
  advance(protocol.STALE_MS + protocol.SWEEP_MS + 1);
  await room.alarm();
  await flush();
  const lines = events();
  assert.deepEqual(lines.filter((e) => e.kind === "back").map((e) => e.fields), [{ why: "heartbeat", code: 1006, clean: false, down: 4200 }]);
  const leave = lines.find((e) => e.kind === "leave");
  assert.deepEqual([leave.fields.reason, leave.fields.code], ["stale", protocol.CLOSE_KICK]);
});

test("a failed SFU call is logged with its status and code, never its session", async () => {
  const failure = Object.assign(new Error("SFU request failed: 410 session_error"), { status: 410, code: "session_error" });
  const sfu = { newSession: async () => { throw failure; } };
  const { room, join, events } = roomHost({ sfu });
  const a = await join(1, "a");
  const token = a.sent[0].connectionToken;
  const res = await room.voiceRequest("session", { headers: new Headers({ "x-player-id": "1", "x-room-token": token }), json: async () => ({ kind: "sub" }) });
  assert.equal(res.status, 502);
  await flush();
  const line = events().find((e) => e.kind === "voice-fail");
  assert.deepEqual([line.fields.op, line.fields.status, line.fields.code], ["session", 410, "session_error"]);
  assert.ok(!JSON.stringify(events()).includes(token), "no connection token in the log");
});

test("with the inspector off the room reports nothing and keeps its welcome as before", async () => {
  const { join, INSPECTOR } = roomHost({ inspector: false });
  const a = await join(1, "a");
  await flush();
  assert.ok(!a.sent[0].features.includes(INSPECT_FEATURE));
  assert.equal(INSPECTOR.reports.length, 0);
});

// The Inspector object over node:sqlite, as the runtime's ctx.storage.sql answers it.
const inspectorHost = (db = new DatabaseSync(":memory:"), env = {}) => {
  const sql = { exec: (query, ...binds) => {
    const stmt = db.prepare(query);
    const rows = /^\s*select/i.test(query) ? stmt.all(...binds) : (stmt.run(...binds), []);
    return Object.assign(rows[Symbol.iterator](), { one: () => rows[0] });
  } };
  const sockets = [];
  let alarm = null;
  const ctx = { waitUntil: () => {}, setWebSocketAutoResponse() {}, blockConcurrencyWhile: (fn) => fn(), acceptWebSocket: (ws) => sockets.push(ws), getWebSockets: () => sockets.filter((ws) => !ws.closed),
    storage: { sql, getAlarm: async () => alarm, setAlarm: async (at) => { alarm = at; } } };
  const socket = () => ({ sent: [], closed: null, store: null, send(t) { this.sent.push(JSON.parse(t)); }, close(code, reason) { this.closed = { code, reason }; },
    serializeAttachment(v) { this.store = v; }, deserializeAttachment() { return this.store; } });
  class WebSocketPair { constructor() { this[0] = socket(); this[1] = socket(); } }
  class Response {
    constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.webSocket = init.webSocket; }
    clone() { return this; }
    async json() { return JSON.parse(this.body); }
  }
  const source = readFileSync(new URL("../src/inspector.js", import.meta.url), "utf8")
    .replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "").replace("export class Inspector", "class Inspector") + "\nglobalThis.Inspector = Inspector;";
  const context = { inspectorAllowed, canInspectOwners, deliverUsage, inspectOwners, LIMITS: {}, RECENT_MS: 120000, WATCH_MS: 90000, absorb, cleanReport, nextAlarm, expiredEvents, sweep,
    DurableObject: class { constructor(c, e) { this.ctx = c; this.env = e; } }, WebSocketPair, WebSocketRequestResponsePair: class {}, Response, JSON, Date, Map, Set, Number, setTimeout, clearTimeout };
  runInNewContext(source, context);
  const envFull = { INSPECTOR: {}, INSPECTOR_IDS: "1", ...env };
  return { db, sockets, object: new context.Inspector(ctx, envFull), env: envFull, alarm: () => alarm };
};

test("staging owner reads coalesce, project only aggregate counts and recheck viewer permission after the RPC", async () => {
  const gate = Promise.withResolvers();
  let calls = 0;
  const env = { ENVIRONMENT: "staging", SITE_ROSTER_ENABLED: "1",
    ROSTER: { getByName: () => ({ inspectorSummary: () => { calls++; return gate.promise; } }) },
    MOVEMENT_CONTROL: { command: async q => ({ ok: q.op === "counts", owners: [
      { owner: 1, active: 1, held: 2, returning: 3, pending: 4, seats: 10, session: "private" }] }) } };
  const h = inspectorHost(undefined, env);
  for (let i = 0; i < 2; i++) await h.object.fetch({ headers: new Headers({ upgrade: "websocket", "x-viewer-id": "1" }) });
  const [a, b] = h.sockets;
  assert.equal(calls, 0);
  const reads = [a, b].map(ws => h.object.webSocketMessage(ws, "owner-counts"));
  b.store.id = 9;
  gate.resolve({ revision: 11, at: 400, accounts: 3, chatOnline: 8, status: "ready", owners: [
    { name: "island", sampled: 123, connected: 2, held: 1, pending: 0, players: ["private"] }] });
  await Promise.all(reads);
  await h.object.webSocketMessage(a, "owner-counts");
  assert.equal(calls, 1);
  assert.equal(b.closed.code, 4000);
  assert.equal(b.sent.length, 1);
  assert.equal(a.sent.at(-1).counts.movement.owners[0].seats, 10);
  assert.equal(a.sent.at(-1).counts.roster.revision, 11);
  assert.doesNotMatch(JSON.stringify(a.sent), /private/);
  const bad = await inspectOwners({ ...env, ROSTER: { getByName() { throw new Error("reset"); } },
    MOVEMENT_CONTROL: { command: () => ({ ok: true, owners: [{ owner: 1, active: 1, held: 0, returning: 0, pending: 1, seats: 1 }] }) } });
  assert.equal(bad.roster.status, "unavailable");
  assert.equal(bad.movement.status, "inconsistent");
  assert.equal(canInspectOwners({ ...env, ENVIRONMENT: "production" }), false);
});

test("contract: balancing is aggregate only and invalid pressure samples cannot hide the movement seats", async () => {
  const owner = { owner: 1, active: 2, held: 0, returning: 0, pending: 1, seats: 3 };
  const sample = { owner: 1, at: Date.now(), peak: 1.2, decision: "split", id: 321, session: "private" };
  const read = async owners => (await inspectOwners({ ENVIRONMENT: "staging", MOVEMENT_CONTROL: { command: () => ({
    ok: true, owners: [owner], balancing: { enabled: true, limit: 32, moves: 3, repairs: 1, overflows: 0, owners, debug: "private" }
  }) } })).movement;
  const good = await read([sample]);
  assert.equal(good.balancing.owners[0].decision, "split");
  assert.equal(good.balancing.repairs, 1);
  assert.doesNotMatch(JSON.stringify(good), /private|"id"/);
  assert.equal((await read([])).balancing.status, "ready");
  const pool = Array.from({ length: 64 }, (_, i) => ({ ...owner, owner: i + 1 }));
  const expanded = async target => (await inspectOwners({ ENVIRONMENT: "staging", MOVEMENT_CONTROL: { command: () => ({
    ok: true, owners: pool, balancing: { enabled: true, limit: 64, target, moves: 1, repairs: 0, overflows: 0,
      owners: [{ ...sample, owner: 64 }] }
  }) } })).movement;
  assert.equal((await expanded(48)).balancing.target, 48);
  assert.equal((await expanded(65)).balancing.status, "unavailable");
  pool.push({ ...owner, owner: 65 });
  assert.equal((await expanded(48)).status, "unavailable");
  for (const rows of [[sample, sample], [{ ...sample, peak: Infinity }], [{ ...sample, owner: 2 }], [{ ...sample, decision: "secret" }]]) {
    const result = await read(rows);
    assert.equal(result.balancing.status, "unavailable");
    assert.deepEqual(result.owners, [owner]);
  }
});

test("contract: private provider windows feed measured CPU per socket home without leaking provider fields", async () => {
  const at = Date.now(), sent = [];
  const env = { ...pressureEnv, ROOM: { getByName: name => ({
    reportIslandCpu(sample) { sent.push({ name, sample }); return sample.owner !== 32; }
  }) } };
  const first = { owner: 1, requests: 9, cpuMs: 400, wallMs: 500, durationGBs: 0.3, errors: 0,
    rowsRead: 8, rowsWritten: 2, privateField: "secret" };
  const data = { startMs: at - 2000, endMs: at, owners: [first, { ...first, owner: 32 }] };
  for (const invalid of [{ endMs: at + 5000 }, { endMs: at - 6000 }, { owners: [first, first] },
    { owners: [first, { ...first, owner: 33 }] }, { owners: [{ ...first, cpuMs: undefined }] }])
    assert.equal((await deliverUsage(env, { ...data, ...invalid })).status, "unavailable");
  assert.equal((await deliverUsage({ ...env, ENVIRONMENT: "production" }, data)).status, "disabled");
  assert.equal(sent.length, 0);
  const inspector = inspectorHost(undefined, env).object;
  assert.deepEqual(await inspector.reportIslandUsage(data), { status: "partial", accepted: 1, expected: 2 });
  assert.equal(sent[0].name, "island:1");
  assert.equal(sent[0].sample.cpuMsPerSecond, 200);
  assert.doesNotMatch(JSON.stringify(sent), /secret/);
  const meter = islandPressure(env, "island:1", data.startMs);
  assert.ok(meter.ingest(sent[0].sample, at));
  assert.equal(meter.ingest({ ...sent[0].sample, at: at + 1 }, at + 1), false, "overlapping intervals");
  assert.equal(meter.sample(1, at).cpu, 2);
});

test("contract: an unwatched high-capacity venue counts every serialized roster or voice send and only its bytes", async () => {
  const env = { ENVIRONMENT: "staging", DESTINATION_ADMISSION: "1", DESTINATION_CAPACITY: "200",
    MOVEMENT_HOST: "partitioned", DESTINATION_ARCADE: "1" };
  const { room, ready } = roomHost({ name: "arcade", env, inspector: false });
  await ready;
  const baseline = room.islandOperations();
  assert.equal(baseline.wire.sends, 0);
  assert.deepEqual({ ...baseline.venueMotion }, { ticks: 0, receivers: 0, rows: 0, deferred: 0, bytes: 0, failures: 0 });
  assert.ok(!room.venueMotion, "observation cannot start venue movement");
  const sent = [], ws = { send(data) { sent.push(data); } };
  for (const t of ["welcome", "join", "body", "zone", "leave", "voice", "site-roster"])
    assert.ok(room.send(ws, { t, message: "🐒" }));
  const shared = '{"t":"voice-shared","privateSession":"redacted"}';
  room.send(ws, shared);
  room.send(ws, shared);
  room.send(ws, '{"t":"venue-roster","full":true}');
  room.send(ws, new ArrayBuffer(10));
  room.send(ws, { t: "voices" });
  assert.equal(room.send({ send() { throw new Error(); } }, shared), false);
  const { wire } = room.islandOperations();
  assert.equal(wire.sentBytes, sent.reduce((n, data) => n + (typeof data === "string" ? Buffer.byteLength(data) : data.byteLength), 0));
  assert.equal(wire.sends, sent.length);
  assert.deepEqual([wire.welcome, wire.legacy, wire.roster, wire.site, wire.voice, wire.failed], [1, 4, 1, 1, 3, 1]);
  assert.equal(wire.voiceBytes, 2 * Buffer.byteLength(shared) + Buffer.byteLength(sent[5]));
  assert.doesNotMatch(JSON.stringify(wire), /redacted|privateSession/);
  wire.voice = 0;
  assert.equal(room.inspectState(false).seats.wire.voice, 3);
  for (const name of ["island:1", "dsb-studio"]) assert.equal(room.inspect.venueWire(env, name), null);
  for (const change of [{ DESTINATION_CAPACITY: "32" }, { ENVIRONMENT: "production" }, { DESTINATION_ARCADE: "0" }])
    assert.equal(room.inspect.venueWire({ ...env, ...change }, "arcade"), null);
});

test("rule: public venue drain reads are limited to enabled destinations", async () => {
  for (const [name, flag] of [["emberden-casino", "CASINO"], ["timechain-sphere", "SPHERE"],
    ["dsb-studio", "STUDIO"], ["arcade", "ARCADE"]]) {
    const { room, ready } = roomHost({ name, env: { ENVIRONMENT: "staging", MOVEMENT_HOST: "drain",
      DESTINATION_ADMISSION: "1", ["DESTINATION_" + flag]: "1" } });
    // Finish the real wake before substituting capacity and voice counters.
    await ready;
    room.capacity = 200;
    room.occupiedSeats = () => 7;
    room.venueMotion = { stats: () => ({ ticks: 2, rows: 20, receivers: 4, deferred: 3,
      bytes: 1200, failures: 0, player: "private" }) };
    const sample = room.islandOperations();
    assert.equal(sample.venue, name);
    assert.equal(sample.capacity, 200);
    assert.equal(sample.occupied, 7);
    assert.equal(sample.venueMotion.rows, 20);
    assert.equal(sample.venueMotion.player, undefined);
    assert.equal(room.inspectState(false).seats.occupied, 7);
    assert.equal(room.inspectState(false).pullCap, 64);
    room.wideReceiver = () => true;
    room.cleanupCapacity = () => 1200;
    const audio = room.inspectState(false);
    assert.equal(audio.pullCap, 1200);
    assert.equal(audio.cleanupCap, 1200);
    assert.equal(room.inspectState(false).draining, true);
    room.env.MOVEMENT_HOST = "partitioned";
    assert.equal(room.islandOperations().draining, false);
    room.env.DESTINATION_DRAIN = "other, " + name;
    assert.equal(room.islandOperations().draining, true);
    delete room.env["DESTINATION_" + flag];
    assert.equal(room.islandOperations().ok, false);
  }
});

test("contract: all 38 roster sources coexist with an independent socket home seat book", async () => {
  const homes = Array.from({ length: 32 }, (_, i) => ({ home: i + 1, seats: i, key: "private" }));
  const names = ["island", "emberden-casino", "emberden-aquarium", "timechain-sphere", "dsb-studio", "arcade", ...homes.map(h => "island:" + h.home)];
  const owners = names.map(name => ({ name, sampled: 123, connected: 1, held: 0, pending: 0 }));
  let reads = 0;
  const env = { ENVIRONMENT: "staging", MOVEMENT_HOST: "drain", SITE_ROSTER_ENABLED: "1",
    ROSTER: { getByName: () => ({ inspectorSummary: () => ({
      status: "ready", accounts: 38, owners, revision: 2, at: 320, chatOnline: 0 }) }) },
    MOVEMENT_CONTROL: { command({ op }) {
      if (op !== "socketCounts") return { ok: false, code: "disabled" };
      reads++;
      return { ok: true, total: 496, homes };
    } } };
  const result = await inspectOwners(env);
  assert.equal(result.roster.owners.length, 38);
  assert.equal(result.sockets.total, 496);
  assert.equal(result.sockets.draining, true);
  assert.doesNotMatch(JSON.stringify(result), /private/);
  homes[0].seats++;
  assert.equal((await inspectOwners(env)).sockets.status, "inconsistent");
  homes[0].home = 2;
  owners[3].name = "chat:3";
  const bad = await inspectOwners(env);
  assert.equal(bad.roster.status, "unavailable");
  assert.equal(bad.sockets.status, "unavailable");
  assert.equal((await inspectOwners({ ...env, MOVEMENT_HOST: "shadow" })).sockets.status, "disabled");
  assert.equal(reads, 3);
});

test("contract: a hung service cannot block its peer or overwrite the read after timeout", async () => {
  const pending = Promise.withResolvers();
  const env = { ENVIRONMENT: "staging", SITE_ROSTER_ENABLED: "1", ROSTER: { getByName: () => ({ inspectorSummary: () => pending.promise }) },
    MOVEMENT_CONTROL: { command: () => ({ ok: true, owners: [{ owner: 1, active: 0, held: 0, returning: 0, pending: 1, seats: 1 }] }) } };
  const counts = await inspectOwners(env, 20);
  assert.equal(counts.roster.status, "timed out");
  assert.equal(counts.movement.status, "ready");
  pending.resolve({ status: "warming" });
  assert.equal((await inspectOwners(env)).roster.status, "warming");
  assert.equal(counts.roster.status, "timed out");
});

test("the Inspector keeps rows and the log across a restart, and tells objects when someone watches", async () => {
  const room = { cls: "Room", name: "island", span: 1000, state: { status: "live", sockets: 1 }, events: [{ at: Date.now(), kind: "join", id: 1, login: "a" }] };
  const first = inspectorHost();
  assert.equal((await first.object.report(room)).watchUntil, 0, "nobody watching");
  assert.ok(first.alarm() !== null, "an alarm to mark it stale");
  const asked = [];
  const again = inspectorHost(first.db, { ROOM: { getByName: (name) => ({ inspectWatch: async (until) => { asked.push([name, until > Date.now()]); } }) } });
  assert.equal(again.object.rows.get("Room:island").status, "live");
  assert.deepEqual([...again.object.events.map((e) => e.kind)], ["join"]);

  const now = Date.now();
  await again.object.report({ ...room, events: [{ at: now, kind: "join", id: 1, login: "fresh" }, { at: now - KEEP_MS, kind: "leave", id: 2, login: "expired" }] });
  assert.ok(!again.object.events.some(e => e.login === "expired"), "delayed old lines are removed even behind fresh lines");
  assert.ok(!again.object.added.some(e => e.login === "expired"), "expired lines cannot escape in a pending update");
  const restored = inspectorHost(first.db);
  assert.ok(!restored.object.events.some(e => e.login === "expired"), "expired lines are removed from SQLite too");
  assert.ok(restored.object.events.some(e => e.login === "fresh"), "newer lines survive");

  for (const { object } of [again, restored]) assert.deepEqual(JSON.parse(JSON.stringify(object.events.map(e => [e.login, e.player, e.id]))), [["a", 1, 1], ["fresh", 1, 2]], "a line keeps its account beside its own number");

  const viewer = (id) => again.object.fetch({ headers: new Headers({ upgrade: "websocket", "x-viewer-id": String(id), "x-viewer-login": "admin" }) });
  assert.equal((await viewer(9)).status, 404, "only an allowlisted account");
  assert.equal((await viewer(1)).status, 101);
  const [ws] = again.sockets;
  assert.deepEqual(asked, [["island", true]], "the room heard from lately is asked for its detail at once");
  assert.equal(ws.sent[0].t, "snapshot");
  assert.deepEqual([...ws.sent[0].objects.map((r) => r.key)], ["Room:island"]);
  assert.ok((await again.object.report(room)).watchUntil > Date.now(), "watched now");
  again.env.INSPECTOR_IDS = "2";
  again.object.flush();
  assert.equal(ws.closed.code, 4000, "taken off the allowlist, the page is closed");
});

test("the room tells the World Map's WorldWatch who joined, and stops once nobody watches", async () => {
  const reports = [];
  let watching = false;
  const WORLD = { getByName: () => ({ report: async (view) => { reports.push(view); return { watching }; } }) };
  const { room, join } = roomHost({ inspector: false, env: { WORLD } });
  await join(1, "a");
  await flush();
  assert.equal(reports.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(reports[0].zones)), { [protocol.OUTSIDE]: [{ display: "a", login: "a" }] });
  await join(2, "b");
  await flush();
  assert.equal(reports.length, 1, "nobody watching: the second join is not reported");
  watching = true;
  assert.equal(room.worldWatch().players, 2, "a viewer connecting is handed the room as it stands");
});

test("the World Map tells a connection the room has let go of, still held while its close is unfinished, from a player's", async () => {
  const { room, join, accepted } = roomHost({ inspector: false });
  const first = await join(1, "a");
  const second = await join(2, "b");
  await join(1, "a");
  assert.equal(first.closed.reason, "replaced", "the account's newer tab replaced it");
  first.closed = null;
  const view = room.worldView();
  assert.equal(accepted.length, 3);
  assert.deepEqual([view.sockets, view.players, view.commons, view.closing], [3, 2, 0, 1], "three held, two players, one closing");
  second.closed = { code: 1006 };
  room.webSocketClose(second, 1006, "", false);
  const away = room.worldView();
  assert.deepEqual([away.sockets, away.players, away.held, away.closing], [2, 2, 1, 1], "a player held over a lost socket is still a player, with no socket");
});

test("the World Map reads who stands where from the room's memory alone, and the Inspector's objects without their rows", async () => {
  const { room, join } = roomHost({ inspector: false });
  const a = await join(1, "a");
  await join(2, "b");
  room.webSocketMessage(a, JSON.stringify({ t: "zone", name: "factory" }));
  room.webSocketMessage(a, JSON.stringify({ t: "visible", on: true }));
  await flush();
  const storage = room.ctx.storage;
  room.ctx.storage = new Proxy({}, { get: () => { throw new Error("the World Map read storage"); } });
  const view = JSON.parse(JSON.stringify(room.worldView()));
  room.ctx.storage = storage;
  assert.deepEqual({ ...view, zones: undefined, load: undefined }, { name: "island", sockets: 2, players: 2, held: 0, maxPlayers: protocol.MAX_PLAYERS, commons: 0, closing: 0, zones: undefined, load: undefined });
  assert.ok(view.load.zones.factory.in >= 1, "a message counted in the zone its sender stood in");
  assert.ok(Object.values(view.load.zones).some((z) => z.out > 0), "the welcomes and broadcasts counted where they went");
  assert.ok(view.load.seconds > 0);
  assert.deepEqual(view.zones.factory, [{ display: "a", login: "a" }]);
  assert.equal(Object.values(view.zones).flat().length, 2, "everyone, in one zone each");
  assert.ok(!JSON.stringify(view).includes('"x"'), "no positions");

  const host = inspectorHost();
  await host.object.report({ cls: "Room", name: "island", span: 1000, state: { status: "live", sockets: 3, maxPlayers: 32, rows: [{ login: "a" }] }, counters: { in: 12, out: 40 }, peaks: {}, events: [] });
  await host.object.report({ cls: "GameHost", name: "ghost-hunt:arena:v1", span: 1000, state: { status: "running", sockets: 4, maxSockets: 32 }, counters: { in: 5 }, peaks: {}, events: [] });
  const objects = JSON.parse(JSON.stringify(host.object.objects()));
  assert.deepEqual(objects.map(({ lastSeen, ...o }) => o), [
    { cls: "Room", name: "island", status: "live", sockets: 3, maxSockets: 32, rates: { in: 12, out: 40 } },
    { cls: "GameHost", name: "ghost-hunt:arena:v1", status: "running", sockets: 4, maxSockets: 32, rates: { in: 5, out: 0 } }]);
  assert.ok(objects.every((o) => Number.isFinite(o.lastSeen)));
  assert.ok(!JSON.stringify(objects).includes("login"), "never a socket's row");
});

test("the page and its feed are a 404 to everyone the allowlist does not name", async () => {
  const SITE = "https://site.test", FAR = 4102444800;
  const database = (login, id) => {
    const player = { id, login, banned_at: null, created_at: 1, token_hash: "h", expires_at: FAR, last_used_at: FAR };
    return { prepare: () => ({ bind: () => ({ first: async () => player, run: async () => ({}) }) }), batch: async () => [] };
  };
  const request = (path, headers = {}) => new Request(SITE + path, { headers: { origin: SITE, cookie: "__Host-obl_session=held", ...headers } });
  let forwarded = null;
  const INSPECTOR = { getByName: () => ({ fetch: async (r) => { forwarded = r; return new Response("feed"); } }) };
  const { worker } = routeFixture();
  const env = { SITE_ORIGIN: SITE, DB: database("ooga-dev", 7), INSPECTOR, INSPECTOR_IDS: "7" };
  const ws = { upgrade: "websocket" };
  assert.equal((await worker.fetch(request("/inspect"), { ...env, INSPECTOR_IDS: "8" })).status, 404, "another account");
  assert.equal((await worker.fetch(request("/inspect"), { ...env, INSPECTOR_IDS: "" })).status, 404, "switched off");
  assert.equal((await worker.fetch(new Request(SITE + "/inspect"), env)).status, 404, "signed out");
  const page = await worker.fetch(request("/inspect"), env);
  assert.equal(page.status, 200);
  const html = await page.text(), nonce = /script-src 'nonce-([^']+)'/.exec(page.headers.get("content-security-policy"))[1];
  assert.ok(html.includes(`<script nonce="${nonce}">`) && !html.includes("__NONCE__"));
  assert.equal(page.headers.get("cache-control"), "no-store");
  // The second page, by the same rules and policy.
  for (const refused of [{ ...env, INSPECTOR_IDS: "8" }, { ...env, INSPECTOR_IDS: "" }]) assert.equal((await worker.fetch(request("/topology"), refused)).status, 404);
  assert.equal((await worker.fetch(new Request(SITE + "/topology"), env)).status, 404, "signed out");
  const topology = await worker.fetch(request("/topology"), env), shown = await topology.text();
  assert.equal(topology.status, 200);
  assert.ok(shown.includes("<title>Topology</title>") && !shown.includes("__NONCE__"));
  assert.match(topology.headers.get("content-security-policy"), /default-src 'none'; script-src 'nonce-[^']+'; style-src 'nonce-/);
  for (const name of ["staging", "production"]) {
    const { assets } = readJsonc(new URL(`../../wrangler.${name}.jsonc`, import.meta.url));
    assert.ok(["/inspect", "/topology"].every(path => assets.run_worker_first.includes(path)), name);
  }
  assert.equal((await worker.fetch(request("/api/inspect/ws", ws), { ...env, INSPECTOR_IDS: "8" })).status, 404);
  assert.equal((await worker.fetch(request("/api/inspect/ws", { ...ws, origin: "https://evil.test" }), env)).status, 403);
  assert.equal((await worker.fetch(request("/api/inspect/ws"), env)).status, 426);
  assert.equal((await worker.fetch(request("/api/inspect/ws", ws), { ...env, ROOM_LIMITER: { limit: async () => ({ success: false }) } })).status, 429);
  assert.equal(forwarded, null);
  assert.equal((await worker.fetch(request("/api/inspect/ws", { ...ws, "x-viewer-id": "1" }), env)).status, 200);
  assert.equal(forwarded.headers.get("x-viewer-id"), "7", "the viewer is who the session says");
});

test("contract: an upgrade no home server could seat is one line from the Worker itself", async () => {
  const SITE = "https://site.test", FAR = 4102444800;
  const player = { id: 7, login: "ooga-dev", banned_at: null, created_at: 1, token_hash: "h", expires_at: FAR, last_used_at: FAR };
  const DB = { prepare: () => ({ bind: () => ({ first: async () => player, run: async () => ({}) }) }), batch: async () => [] };
  const { worker } = routeFixture(), INSPECTOR = binding();
  const env = { SITE_ORIGIN: SITE, DB, INSPECTOR, INSPECTOR_IDS: "7", ENVIRONMENT: "staging", MOVEMENT_HOST: "partitioned", MOTION_CONTROL: {},
    MOVEMENT_CONTROL: { command: async () => ({ ok: false, code: "full" }) } };
  const reply = await worker.fetch(new Request(SITE + "/room", { headers: { origin: SITE, upgrade: "websocket", cookie: "__Host-obl_session=held" } }), env, { waitUntil() {} });
  assert.equal(await reply.text(), "Island full");
  await flush();
  const [r] = INSPECTOR.reports;
  assert.equal(r.name, "edge");
  assert.deepEqual(cleanReport(r).events.map(({ kind, id, login, fields }) => ({ kind, id, login, fields })),
    [{ kind: "move", id: 7, login: "ooga-dev", fields: { from: "unknown", to: "admission", result: "full" } }]);
});
