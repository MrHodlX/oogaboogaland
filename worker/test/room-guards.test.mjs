// The island room's guards: a message whose handler throws ends that socket alone, and a stored value the
// constructor cannot restore is dropped and logged rather than thrown, through the real Room with a small host mock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as protocol from "../src/protocol.js";
import * as studioPolicy from "../src/studio-policy.js";
import { sha256Hex } from "../src/crypto.js";
import { getPlayer } from "../src/db.js";
import { islandMotion } from "../src/island-motion.js";
import { MOST, homeSeats } from "../src/partition-policy.js";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const host = ({ name = "island", stored: seed = {}, unreadable = [], failReads = {}, unwritable = [], env = {} } = {}) => {
  let now = 100000;
  const accepted = [], logged = [], reports = [];
  const socket = () => ({
    sent: [], closed: null, store: null,
    send(text) { if (this.closed) throw new Error("closed"); this.sent.push(typeof text === "string" ? JSON.parse(text) : text); },
    close(code, reason) { this.closed = { code, reason }; },
    serializeAttachment(value) { this.store = JSON.parse(JSON.stringify(value)); },
    deserializeAttachment() { return this.store; },
  });
  class WebSocketPair { constructor() { this[0] = socket(); this[1] = socket(); } }
  class Response {
    constructor(body, init = {}) { this.body = body; this.status = init.status; this.webSocket = init.webSocket; }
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
    ...protocol, ...studioPolicy, sha256Hex, getPlayer, islandMotion, MOST, homeSeats, sfuClient: () => null, readFeed: async (kind) => `{"${kind}":[]}`,
    // A numbered home's seat directory, which has a seat for everybody here.
    splitIsland: env => env.MOVEMENT_HOST === "partitioned", venueName: () => null,
    socketHome: () => ({ verify: async () => true, changed(p) { p.seat = { until: Infinity }; }, deadline: () => Infinity, tick: async () => {} }),
    CAST_ROWS: [{ handle: "a", github_login: "a" }, { handle: "b", github_login: "b" }],
    DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
    WebSocketPair, Response, WebSocketRequestResponsePair: class {}, URL, crypto, Date: Clock, Map, Set, ArrayBuffer, DataView, setTimeout, clearTimeout,
    console: { ...console, error: (...args) => logged.push(args.map(String).join(" ")) },
  };
  runInNewContext(source, context);
  const stored = new Map(Object.entries(seed)), deleted = [], reads = [];
  let blocked = null;
  const ctx = {
    id: { name }, waitUntil: () => {},
    setWebSocketAutoResponse() {}, blockConcurrencyWhile: (fn) => { blocked = fn(); return blocked; }, acceptWebSocket: (ws) => accepted.push(ws),
    getWebSockets: () => accepted.filter((ws) => !ws.closed), getWebSocketAutoResponseTimestamp: () => null,
    storage: {
      get: async (key) => {
        reads.push(key);
        if (failReads[key] > 0) { failReads[key]--; throw new Error("temporary read failure"); }
        if ([key].flat().some((k) => unreadable.includes(k))) throw new Error("storage unavailable");
        return Array.isArray(key) ? new Map(key.filter((k) => stored.has(k)).map((k) => [k, stored.get(k)])) : structuredClone(stored.get(key));
      },
      put: async (key, value) => { if (unwritable.includes(key)) throw new Error("write failed"); stored.set(key, structuredClone(value)); }, delete: async (key) => { deleted.push(key); stored.delete(key); },
      getAlarm: async () => null, setAlarm: async () => {}, deleteAlarm: async () => {}, deleteAll: async () => stored.clear(),
    },
  };
  const INSPECTOR = { getByName: () => ({ report: async (r) => { reports.push(structuredClone(r)); return { watchUntil: 0 }; } }) };
  const room = (overrides = env) => new context.Room(ctx, { INSPECTOR, INSPECTOR_IDS: "1", ...overrides });
  const join = async (r, id, login, resume = "") => {
    const before = accepted.length;
    await r.fetch({ url: "https://island.invalid/room" + (resume ? "?resume=" + resume : ""), headers: new Headers({ upgrade: "websocket", "x-player-id": String(id), "x-player-login": login, "x-player-contributor": "0" }) });
    return accepted[before];
  };
  const counters = () => reports.reduce((sum, r) => { for (const [k, n] of Object.entries(r.counters)) sum[k] = (sum[k] || 0) + n; return sum; }, {});
  const events = () => reports.flatMap((r) => r.events);
  return { room, join, stored, deleted, reads, logged, counters, events, restored: () => blocked, now: () => now, advance: (ms) => { now += ms; } };
};

test("only obsolete chat Rooms retire their whole store, while the island forgets only travel reservations", async () => {
  const stored = { away: [[1, {}]], keep: "shared" };
  const h = host({ stored }), island = h.room();
  await h.restored();
  assert.equal(island.copyEnd().ok, false);
  assert.equal(h.stored.has("away"), false);
  assert.equal(h.stored.get("keep"), "shared");
  const old = host({ name: "chat:fixtureChatOak01", stored: { copy: {}, looks: "old" } }), room = old.room();
  await old.restored();
  assert.equal(room.copyEnd().ok, true);
  assert.equal(old.stored.size, 0);
  assert.equal((await room.fetch({})).status, 410);
});

test("a page's own timer asking for a shared reading is answered, and is no sign of anyone there", async () => {
  const h = host({ env: { ROOM_FEEDS: "1" } }), r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a"), p = r.players.get(1), here = p.hereAt;
  assert.ok(a.sent.find((m) => m.t === "welcome").features.includes(protocol.roomFeeds.FEATURE));
  h.advance(60000);
  await r.webSocketMessage(a, JSON.stringify({ t: "feed", k: "worn" }));
  assert.deepEqual(a.sent.at(-1), { t: "feed", k: "worn", age: a.sent.at(-1).age, d: { worn: [] } });
  assert.equal(p.hereAt, here);
  assert.equal(p.seenAt, h.now());
  const off = host(), quiet = off.room();
  await off.restored();
  assert.ok(!(await off.join(quiet, 1, "a")).sent.find((m) => m.t === "welcome").features.includes(protocol.roomFeeds.FEATURE));
});

test("a handler that throws closes only the socket that sent it, counts it and logs it once", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a"), b = await h.join(r, 2, "b");
  r.voiceState = () => { throw new Error("mute broke"); };
  assert.doesNotThrow(() => r.webSocketMessage(a, JSON.stringify({ t: "mute", on: true })));
  assert.deepEqual(a.closed, { code: protocol.CLOSE_ERROR, reason: "server error" });
  assert.equal(b.closed, null, "the other player stays");
  assert.ok(!r.players.has(1) && r.players.has(2));
  assert.ok(b.sent.some((m) => m.t === "leave" && m.id === 1), "the others hear it left");
  // The same fault again from another socket is counted again but not logged again.
  const a2 = await h.join(r, 1, "a");
  r.webSocketMessage(a2, JSON.stringify({ t: "mute", on: true }));
  assert.equal(a2.closed.code, protocol.CLOSE_ERROR);
  await flush(); await flush();
  assert.equal(h.counters().errors, 2);
  assert.deepEqual(h.events().filter((e) => e.kind === "error").map((e) => [e.id, e.fields.where, e.fields.t, e.fields.name]),
    [[1, "message", "mute", "Error"], [1, "message", "mute", "Error"]]);
  assert.equal(h.logged.length, 1, "one log line for a repeated fault");
  assert.ok(!h.logged[0].includes("mute broke"), "the log carries where it failed, not what the message said");
  // The room still works for the one left.
  r.webSocketMessage(b, JSON.stringify({ t: "zone", name: "factory" }));
  assert.equal(r.players.get(2).zone, "factory");
});

test("a handler whose promise rejects closes only its socket", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a"), b = await h.join(r, 2, "b");
  r.say = async () => { throw new Error("chat broke"); };
  await r.webSocketMessage(a, JSON.stringify({ t: "chat", text: "hi", clientId: "c1" }));
  assert.equal(a.closed.code, protocol.CLOSE_ERROR);
  assert.equal(b.closed, null);
  assert.ok(!r.players.has(1) && r.players.has(2));
});

test("a binary frame whose handler throws closes only its socket", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a"), b = await h.join(r, 2, "b");
  r.npcFrame = () => { throw new RangeError("frame broke"); };
  assert.doesNotThrow(() => r.webSocketMessage(a, new ArrayBuffer(16)));
  assert.equal(a.closed.code, protocol.CLOSE_ERROR);
  assert.equal(b.closed, null);
  await flush(); await flush();
  assert.deepEqual(h.events().filter((e) => e.kind === "error").map((e) => [e.fields.t, e.fields.name]), [["binary", "RangeError"]]);
});

test("a community member's message that throws closes only that member", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const b = await h.join(r, 2, "b");
  const member = { sent: [], closed: null, store: { community: true, connId: "m1", id: 3 }, send() {}, close(code, reason) { this.closed = { code, reason }; },
    serializeAttachment(v) { this.store = v; }, deserializeAttachment() { return this.store; } };
  r.community = new Map([["m1", { ws: member, connId: "m1", id: 3 }]]);
  const message = protocol.commonsRoom.message;
  protocol.commonsRoom.message = async () => { throw new Error("member broke"); };
  try {
    await r.webSocketMessage(member, JSON.stringify({ t: "chat", text: "hi", clientId: "c1" }));
  } finally { protocol.commonsRoom.message = message; }
  assert.equal(member.closed.code, protocol.CLOSE_ERROR);
  assert.ok(!r.community.has("m1"));
  assert.equal(b.closed, null, "an island player is untouched");
});

test("a stored value the room cannot restore is dropped and logged, and players can still join", async () => {
  const h = host({ stored: { studio: "garbage", hockeyLimitsV1: "garbage", voiceCleanup: "garbage", loopEpoch: "garbage", sweepAt: { bad: true }, voiceLinks: [[5, [6]]] } });
  const r = h.room();
  await h.restored();
  assert.deepEqual(h.deleted.sort(), ["hockeyLimitsV1", "loopEpoch", "studio", "sweepAt", "voiceCleanup"], "each bad key deleted, the good ones kept");
  assert.equal(typeof r.studio, "object");
  assert.ok(r.hockeyLimits && Array.isArray(r.hockeyLimits.proofs), "hockey limits back to their defaults");
  assert.ok(Array.isArray(r.cleanupJobs) && !r.cleanupJobs.length, "no cleanup jobs from a value that is not a list");
  assert.ok(Number.isFinite(r.loopEpoch) && Number.isFinite(r.sweepAt), "a stored time that is not a number is replaced");
  assert.ok(r.links.get(5).has(6), "a good key restores as before");
  assert.equal(h.logged.length, 5);
  assert.equal(h.stored.get("loopEpoch"), r.loopEpoch, "a replaced time is stored again");
  assert.ok(h.logged.every((line) => !line.includes("garbage")), "the log names the key, not the value");
  const a = await h.join(r, 1, "a");
  assert.equal(a.sent[0].t, "welcome");
});

test("a stored key that cannot be read is logged and left in storage, and the object resets rather than run on a default", async () => {
  const h = host({ stored: { chalk: { v: 1, marks: [] } }, unreadable: ["chalk"] });
  h.room();
  await assert.rejects(h.restored(), /storage unavailable/);
  assert.deepEqual(h.deleted, [], "a failed read deletes nothing");
  assert.ok(h.stored.has("chalk"));
  assert.equal(h.logged.length, 1);
});

test("an unreadable key is never overwritten by the room's next save of it", async () => {
  const links = [[5, [6]], [7, [8]]];
  const h = host({ stored: { voiceLinks: links }, failReads: { voiceLinks: 1 } });
  h.room();
  await assert.rejects(h.restored(), /temporary read failure/);
  const r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a");
  await h.join(r, 2, "b");
  r.webSocketMessage(a, JSON.stringify({ t: "link", to: 2, on: true }));
  await flush();
  const kept = new Map(h.stored.get("voiceLinks").map(([id, wants]) => [id, wants]));
  assert.deepEqual([kept.get(5), kept.get(7), kept.get(1)], [[6], [8], [2]], "the other accounts' links survive the new one");
});


test("a transient restore read failure preserves the value for the next wake", async () => {
  const saved = studioPolicy.studioState();
  saved.position = 3;
  const h = host({ stored: { studio: saved }, failReads: { studio: 1 } });
  h.room();
  await assert.rejects(h.restored(), /temporary read failure/, "the object resets, as before");
  assert.deepEqual(h.deleted, [], "a later successful read is not proof of corrupt data");
  assert.deepEqual(h.stored.get("studio"), saved);
  assert.equal(h.reads.filter(key => key === "studio").length, 1, "no diagnostic reread");
  const recovered = h.room();
  await h.restored();
  assert.equal(recovered.studio.position, 3, "the next wake restores the retained value");
});

test("a failed restore write does not delete the previously stored studio", async () => {
  const saved = { ...studioPolicy.studioState(), source: "retired-source", position: 3 };
  const h = host({ stored: { studio: saved }, unwritable: ["studio"] });
  const r = h.room();
  await h.restored();
  assert.deepEqual(h.deleted, []);
  assert.deepEqual(h.stored.get("studio"), saved, "a rejected migration write keeps the original snapshot");
  assert.equal(r.studio.source, studioPolicy.studioState().source, "this wake uses the safe default");
});

test("an unexpected restore handler failure preserves readable data", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const saved = { revision: 7 };
  h.stored.set("example", saved);
  await r.restoring("example", () => { throw new TypeError("handler failed"); });
  assert.deepEqual(h.deleted, []);
  assert.deepEqual(h.stored.get("example"), saved);
});

test("a read that fails once and then succeeds deletes nothing, and the next wake restores the value", async () => {
  const links = [[5, [6]]];
  const h = host({ stored: { voiceLinks: links }, failReads: { voiceLinks: 1 }, unwritable: ["sweepAt"] });
  h.room();
  await assert.rejects(h.restored(), /temporary read failure/, "the failed read resets the object");
  assert.deepEqual(h.deleted, [], "neither the failed read nor the failed write deleted a key");
  assert.deepEqual(h.stored.get("voiceLinks"), links, "the stored value is untouched");
  const woken = h.room();
  await h.restored();
  assert.ok(woken.links.get(5).has(6), "the next wake reads it again");
  assert.ok(Number.isFinite(woken.sweepAt), "a write that failed still leaves a default");
  assert.equal(h.logged.length, 2);
});

test("stored values of the wrong shape that would not throw are dropped: hockey limits and cleanup jobs", async () => {
  const good = { session: "s1", at: 5, revision: 0, mids: ["0"], midVersions: { 0: 0 }, inspect: false, inspectUntil: 0 };
  const h = host({ stored: { hockeyLimitsV1: {}, voiceCleanup: [good, { session: 3 }] } });
  const r = h.room();
  await h.restored();
  assert.deepEqual(h.deleted.sort(), ["hockeyLimitsV1", "voiceCleanup"]);
  assert.ok(r.hockeyLimits && r.hockeyLimits.admission && Array.isArray(r.hockeyLimits.accounts), "the limits are back to their defaults");
  assert.equal(r.cleanupJobs.length, 0);
  const a = await h.join(r, 1, "a");
  r.webSocketMessage(a, JSON.stringify({ t: "body", name: "a" }));
  r.webSocketMessage(a, JSON.stringify({ t: "zone", name: "arcade.hall" }));
  r.webSocketMessage(a, JSON.stringify({ t: "hockey", k: "watch", i: 0, v: 4 }));
  assert.equal(a.closed, null, "watching a table no longer closes the player");
  const h2 = host({ stored: { voiceCleanup: [good] } }), r2 = h2.room();
  await h2.restored();
  assert.deepEqual(r2.cleanupJobs.map((j) => j.session), ["s1"], "a list of good jobs restores as before");
});

test("a helper that throws in both a handler and the departure still lets the others hear the leave and a new host", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a"), b = await h.join(r, 2, "b");
  r.webSocketMessage(a, JSON.stringify({ t: "hub", on: true }));
  r.webSocketMessage(b, JSON.stringify({ t: "hub", on: true }));
  assert.equal(r.hostId, 1);
  r.cancelDoor = () => { throw new Error("door broke"); };
  b.sent.length = 0;
  r.webSocketMessage(a, JSON.stringify({ t: "zone", name: "factory" }));
  assert.equal(a.closed.code, protocol.CLOSE_ERROR);
  assert.deepEqual([...r.players.keys()], [2]);
  assert.ok(b.sent.some((m) => m.t === "leave" && m.id === 1), "the others hear it left");
  assert.equal(r.hostId, 2, "a new NPC host is elected");
  assert.ok(b.sent.some((m) => m.t === "host" && m.id === 2), "and told");
  // A plain close through the same fault does not escape either.
  assert.doesNotThrow(() => r.webSocketClose(b, 1001, "", true));
  assert.equal(r.players.size, 0);
});

test("the loose props' frames go from the host alone to the pages that read them, and a follower's input to the host alone", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a"), b = await h.join(r, 2, "b");
  assert.ok(a.sent.find((m) => m.t === "welcome").features.includes(protocol.PROP_FEATURE), "the room says it relays them");
  const frame = (records = 1) => {
    const data = new ArrayBuffer(10 + 14 * records);
    new DataView(data).setUint32(0, protocol.PROP_MAGIC, true);
    return data;
  };
  const binary = (ws) => ws.sent.filter((m) => m instanceof ArrayBuffer);
  const inputs = (ws) => ws.sent.filter((m) => m && m.t === "prop");
  r.webSocketMessage(a, JSON.stringify({ t: "hub", on: true, props: true }));
  // A tab from before this build shows the island but never asked for prop frames.
  r.webSocketMessage(b, JSON.stringify({ t: "hub", on: true }));
  assert.equal(r.hostId, 1);
  assert.equal(a.store.props, true, "kept with the socket, so a woken room still knows");
  r.webSocketMessage(a, frame());
  assert.equal(binary(b).length, 0, "a page that never asked hears none, so it never takes one for a crew frame");
  r.webSocketMessage(b, JSON.stringify({ t: "prop", k: "s", a: [0, 0, 0, 1, 1, 1] }));
  assert.equal(inputs(a).length, 0, "nor is its input relayed");
  // The same page on this build.
  r.webSocketMessage(b, JSON.stringify({ t: "hub", on: false }));
  r.webSocketMessage(b, JSON.stringify({ t: "hub", on: true, props: true }));
  h.advance(1000);
  r.webSocketMessage(a, frame());
  assert.equal(binary(b).length, 1, "a follower that reads them hears the host's frame");
  assert.equal(binary(b)[0].byteLength, 24, "unchanged");
  assert.equal(binary(a).length, 0, "the host does not hear its own");
  assert.equal(r.lastNpc, null, "and it is not kept as the crew's frame");
  r.webSocketMessage(b, frame());
  assert.equal(binary(a).length, 0, "a follower's frame goes nowhere");
  r.webSocketMessage(a, frame(65));
  assert.equal(binary(b).length, 1, "a frame over the cap is dropped");
  for (let i = 0; i < 60; i++) r.webSocketMessage(a, frame());
  assert.ok(binary(b).length > 2 && binary(b).length <= 2 + protocol.PROP_HZ, "and the host's frames are held to their rate");
  // Inputs: only to the host, without the sender's name, bounded.
  r.webSocketMessage(b, JSON.stringify({ t: "prop", k: "k", a: [2, 1.5, -3, 40, 0, 0] }));
  assert.deepEqual(inputs(a), [{ t: "prop", k: "k", a: [2, 1.5, -3, 40, 0, 0] }]);
  assert.equal(inputs(b).length, 0);
  r.webSocketMessage(a, JSON.stringify({ t: "prop", k: "s", a: [0, 0, 0, 1, 1, 1] }));
  assert.equal(inputs(a).length + inputs(b).length, 1, "the host's own is not relayed");
  for (const bad of [{ k: "x", a: [0, 0, 0, 0, 0, 0] }, { k: "s", a: [0, 0, 0] }, { k: "s", a: [0, 0, 0, 0, 0, 1e9] }, { k: "s", a: [0, 0, 0, 0, 0, "1"] }, { k: "s" }])
    assert.equal(protocol.parseClientMessage(JSON.stringify({ t: "prop", ...bad })), null, JSON.stringify(bad));
  for (let i = 0; i < 60; i++) r.webSocketMessage(b, JSON.stringify({ t: "prop", k: "s", a: [0, 0, 0, 1, 1, 1] }));
  assert.ok(inputs(a).length <= 1 + protocol.SHOT_BURST, "a follower's inputs are held to a shot's rate");
  assert.equal(a.closed || b.closed, null, "nobody is closed for any of it");
  // The host leaves the island: its frames stop being taken at once.
  r.webSocketMessage(a, JSON.stringify({ t: "hub", on: false }));
  assert.equal(r.hostId, 2);
  h.advance(5000);
  const heard = binary(b).length;
  r.webSocketMessage(a, frame());
  assert.equal(binary(b).length, heard);
  assert.equal(r.players.get(1).props, false, "and it no longer reads them");
});

test("regression: a socket sending far more than any page is put out, its account waits, and the others stay", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a"), b = await h.join(r, 2, "b");
  // Ten seconds of a busy page, a pose and a prop frame's worth at a time, is nothing like a flood.
  for (let i = 0; i < 1000; i++) { h.advance(10); r.webSocketMessage(a, "{}"); }
  assert.equal(a.closed, null);
  for (let i = 0; i <= protocol.FLOOD_BURST; i++) if (!a.closed) r.webSocketMessage(a, "{}");
  assert.equal(a.closed.code, protocol.CLOSE_KICK);
  assert.deepEqual(a.sent.at(-1), { t: "kick", reason: "flood" });
  assert.ok(!r.players.has(1) && r.players.has(2));
  assert.equal(b.closed, null);
  assert.equal(await h.join(r, 1, "a"), undefined, "refused while it waits");
  h.advance(protocol.FLOOD_WAIT_MS);
  assert.ok(await h.join(r, 1, "a"), "and back after");
  // Long frames spend it faster.
  for (let i = 0; i < 70; i++) if (!b.closed) r.webSocketMessage(b, new ArrayBuffer(188416));
  assert.equal(b.closed?.code, protocol.CLOSE_KICK);
});

test("rule: an account put out for flooding is forgotten once its minute is up, whoever connects next", () => {
  const floods = protocol.floodList();
  floods.add(1, 0); floods.add(2, 1000);
  assert.ok(floods.has(1, protocol.FLOOD_WAIT_MS - 1) && floods.has(2, protocol.FLOOD_WAIT_MS));
  assert.equal(floods.size, 1, "the first went as the second was asked about");
  assert.ok(!floods.has(3, protocol.FLOOD_WAIT_MS + 1000) && floods.size === 0);
});

test("regression: pings alone never hold a place; `here` does, through a wake too", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a"), b = await h.join(r, 2, "b");
  r.heardAt = () => h.now();
  h.advance(protocol.IDLE_MS - 1000);
  r.webSocketMessage(b, '{"t":"here"}');
  h.advance(2000);
  assert.ok(h.now() - b.store.hereAt < 60000, "kept with the socket");
  await r.alarm();
  assert.deepEqual(a.sent.at(-1), { t: "kick", reason: "stale" });
  assert.ok(!r.players.has(1) && r.players.has(2));
});

test("rule: a host's crew frames reach only the pages that asked for its crew", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const pages = [await h.join(r, 1, "a"), await h.join(r, 2, "b")];
  const hub = (i, crew) => r.webSocketMessage(pages[i], JSON.stringify({ t: "hub", on: true, props: true, ...(crew ? { crew } : {}) }));
  const got = (i) => pages[i].sent.filter((m) => m instanceof ArrayBuffer).length;
  hub(0); hub(1);
  r.webSocketMessage(pages[0], new ArrayBuffer(1000));
  assert.deepEqual([r.hostId, r.followers, r.crewFollowers, got(1)], [1, 1, 0, 0]);
  assert.equal(r.lastNpc, null, "and none is kept for one who arrives");
  hub(1, true);
  r.webSocketMessage(pages[0], new ArrayBuffer(1000));
  assert.deepEqual([r.crewFollowers, got(1)], [1, 1]);
});

test("contract: accepted Room bodies drive private leases, wake, hold, resume, travel and retry after a lost release", async t => {
  const h = host(), leases = new Map(), poses = new Map();
  t.mock.method(Date, "now", h.now);
  let generation = 0, epoch = 0, lose = false;
  const env = { MOVEMENT_HOST: "live", ENVIRONMENT: "staging",
    MOVEMENT_CONTROL: { async command(q) {
      if (q.op === "renew") return { ok: true, accepted: q.members.map(p => p.id), expiresAt: h.now() + 45000 };
      const old = leases.get(q.id);
      if (q.op === "admit" && !old) leases.set(q.id, { ...q, owner: q.id, generation: ++generation,
        ok: true, state: "active", expiresAt: h.now() + 45000 });
      if (q.op === "release") {
        leases.delete(q.id);
        if (lose) { lose = false; throw new Error("reply lost"); }
        return { ok: true };
      }
      if (q.op === "hold") old.state = "held";
      if (q.op === "resume") { old.state = "active"; old.generation = ++generation; }
      return { ...(leases.get(q.id) || { ok: false, code: "stale" }) };
    } },
    MOTION_CONTROL: {
      sync() { return { ok: true, epoch: ++epoch, expiresAt: h.now() + 45000 }; },
      input(owner, plan, moves) {
        for (const p of moves) poses.set(p.id, p);
        return { ok: true, accepted: moves.length };
      },
      pickMany(ownerEpoch, listeners) {
        return { ok: true, views: listeners.map(({ key }) => ({ id: key.id,
          rows: [...poses.values()].filter(p => p.id !== key.id) })) };
      }
    }
  };
  assert.equal(h.room({ ...env, ENVIRONMENT: "production" }).motion, undefined);
  await h.restored();
  let room = h.room(env);
  await h.restored();
  const a = await h.join(room, 1, "a"), b = await h.join(room, 2, "b");
  assert.equal(leases.size, 0);
  for (const [ws, name] of [[a, "a"], [b, "b"]]) {
    await room.webSocketMessage(ws, JSON.stringify({ t: "body", name }));
    await room.motion.settled();
  }
  assert.equal(leases.size, 2);
  const session = a.store.motionSession, first = leases.get(1).generation;
  assert.equal(leases.get(1).session, session);
  assert.notEqual(session, a.store.connectionToken);
  assert.notEqual(session, a.store.resumeKey);
  room = h.room(env);
  await h.restored();
  await room.motion.settled();
  assert.equal(leases.get(1).generation, first);
  room.dirty = true;
  room.snapshot();
  await room.motion.settled();
  assert.ok(room.motion.stats().served > 0);
  assert.ok(!JSON.stringify(b.sent).includes(session));
  a.closed = true;
  room.webSocketClose(a, 1006, "", false);
  await room.motion.settled();
  assert.equal(leases.get(1).state, "held");
  const back = await h.join(room, 1, "a", a.sent.find(m => m.t === "welcome").resume);
  await room.motion.settled();
  assert.ok(leases.get(1).generation > first);
  assert.equal(leases.get(1).session, session);
  await room.webSocketMessage(back, '{"t":"zone","name":"emberden"}');
  await room.motion.settled();
  assert.equal(leases.has(1), false);
  lose = true;
  room.webSocketClose(b, 1000, "", true);
  await room.motion.settled();
  assert.equal(room.motion.stats().failures, 1);
  assert.equal(room.motion.stats().failureStage, "reconcile");
  assert.equal(room.motion.stats().firstStage, "reconcile");
  assert.notEqual(room.motion.stats().firstReason, "none");
  h.advance(501);
  await room.alarm();
  await room.motion.settled();
  assert.equal(room.motion.stats().tracked, 0);
  assert.equal(room.motion.deadline(), Infinity);
  assert.deepEqual(h.logged, []);
});

test("outlook chairs keep a single grip, heading and position across handoff, arrival and wake", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a"), b = await h.join(r, 2, "b");
  const say = (ws, msg) => r.webSocketMessage(ws, JSON.stringify(msg));
  const grab = { t: "outlook", i: 0, mode: "drag" };
  const s = a.sent.find(m => m.t === "welcome").outlook[0];
  const start = { t: "pose", x: s.x, y: -7, z: s.z + 1.2, yaw: 0 };
  for (const [ws, name] of [[a, "a"], [b, "b"]]) {
    say(ws, { t: "body", name });
    say(ws, { t: "hub", on: true });
    say(ws, grab);
    assert.equal(ws.sent.at(-1).refused, 0, "too far away");
    say(ws, start);
    say(ws, grab);
  }
  assert.equal(b.sent.at(-1).refused, 0, "the first player has the grip");
  say(b, { ...grab, mode: "drop" });
  const pivot = r.chairs[0], original = { ...pivot };
  h.advance(100);
  say(a, { ...start, x: original.x, z: original.z, yaw: Math.PI });
  const reversed = b.sent.at(-1).seat;
  assert.equal(reversed.owner, 1);
  assert.equal(reversed.grip, original.grip);
  assert.ok(Math.abs(reversed.z - start.z) < 0.001 && Math.cos(reversed.ry - original.ry) < -0.99);
  h.advance(100);
  say(a, start);
  assert.ok(Math.abs(pivot.z - original.z) < 0.001);
  say(a, { ...start, x: s.x + 0.75, z: s.z + 1.55 });
  const turned = b.sent.at(-1).seat;
  assert.equal(turned.owner, 1);
  assert.notEqual(turned.ry, s.ry);
  assert.notEqual(turned.x, s.x);
  assert.deepEqual(a.sent.at(-1).seat, turned);
  say(a, { ...grab, mode: "drop" });
  say(b, { ...grab, mode: "sit" });
  h.advance(300);
  say(a, grab);
  assert.equal(a.sent.at(-1).refused, 0, "the chair is occupied");
  r.drop(r.players.get(1), "closed");
  a.close(1000);
  r.savePoses();
  const awake = h.room();
  await h.restored();
  const again = await h.join(awake, 1, "a");
  const current = again.sent.find(m => m.t === "welcome").outlook[0];
  assert.deepEqual([current.x, current.z, current.ry, current.owner], [turned.x, turned.z, turned.ry, 2]);
  awake.drop(awake.players.get(2), "closed");
  assert.equal(again.sent.filter(m => m.t === "outlook").at(-1).seat.owner, 0);

  b.close(1000);
  const send = msg => awake.webSocketMessage(again, JSON.stringify(msg));
  // A jump and a blocked tow must not release the armrest. After an explicit
  // drop the room, including a fresh socket attachment after sleep, owns the timer.
  h.advance(500);
  send({ t: "body", name: "a" });
  send({ t: "hub", on: true });
  const approach = { ...start, x: current.x, z: current.z + 1.2 };
  send(approach);
  send(grab);
  assert.equal(awake.chairs[0].owner, 1);
  for (let n = 1; n <= 16; n++) {
    h.advance(100);
    send({ ...approach, y: n === 2 ? -5.9 : -7, z: approach.z + n * 0.75 });
    assert.equal(awake.chairs[0].owner, 1);
  }
  const moved = awake.chairs[0].z;
  assert.ok(moved > s.z + 2 && moved < approach.z + 10);
  send({ ...grab, mode: "drop" });
  assert.equal(awake.chairs[0].returnAt, h.now() + 60000);
  awake.savePoses();
  const resumed = h.room();
  await h.restored();
  h.advance(59999);
  await resumed.alarm();
  assert.equal(resumed.chairs[0].z, moved);
  assert.equal(resumed.nextAlarm(), h.now() + 1);
  h.advance(1);
  await resumed.alarm();
  const home = again.sent.filter(m => m.t === "outlook").at(-1).seat;
  assert.deepEqual([home.x, home.z, home.ry, home.owner], [s.x, s.z, s.ry, 0]);

  // An empty room can stay awake between two visits. No old layout should
  // survive without a socket to carry it or a deadline to bring it home.
  const move = msg => resumed.webSocketMessage(again, JSON.stringify(msg));
  move(start);
  move(grab);
  for (let n = 1; n <= 8; n++) {
    h.advance(100);
    move({ ...start, z: start.z + n * 0.75 });
  }
  assert.ok(resumed.chairs[0].z > s.z + 2);
  resumed.drop(resumed.players.get(1), "closed");
  again.close(1000);
  const returning = await h.join(resumed, 1, "a");
  const seat = returning.sent.find(m => m.t === "welcome").outlook[0];
  assert.deepEqual([seat.x, seat.z, seat.ry, seat.owner, seat.returnAt], [s.x, s.z, s.ry, 0, 0]);
});

test("only a live publisher's bounded camera rides poses and stale controls expire", async () => {
  const h = host(), r = h.room();
  await h.restored();
  const a = await h.join(r, 1, "a"), p = r.players.get(1);
  r.webSocketMessage(a, JSON.stringify({ t: "body", name: "a" }));
  const sample = [0,170,500,30,-10,0,0,-100,25,0,50,-70,100,-227,-119];
  const pose = bc => {
    h.advance(100);
    r.webSocketMessage(a, JSON.stringify({ t: "pose", x:0, y:0, z:0, yaw:0, bc }));
    return r.stateOf([p],"main").cameras?.[0][2];
  };
  r.chatRosters.set("fixtureStarted01", { publisher:"gh:2" });
  assert.equal(pose(sample), undefined);
  r.chatRosters.set("fixtureStarted01", { publisher:"gh:1", ids:[], people:[] });
  r.webSocketMessage(a, JSON.stringify({ t:"body", name:"gorilla:a" }));
  assert.equal(p.body,"gorilla:a");
  assert.equal(pose(sample),undefined);
  const follow = [0,170,500,30,-10,4,0];
  assert.deepEqual(Array.from(pose(follow)),follow);
  r.webSocketMessage(a, JSON.stringify({ t:"body", name:"a" }));
  assert.deepEqual(Array.from(pose(sample)), sample);
  const b = await h.join(r, 2, "b");
  const joined = b.sent.find(m => m.t === "welcome").players.find(player => player.id === 1);
  assert.deepEqual(Array.from(joined.bc), sample);
  const last = () => {
    r.snapshot();
    return b.sent.filter(m => m.t === "state").at(-1).cameras?.[0][2];
  };
  assert.deepEqual(Array.from(last()), sample);
  r.webSocketMessage(b, JSON.stringify({ t:"zone", name:"dsb-outside" }));
  pose(sample);
  assert.equal(last(), undefined);
  r.webSocketMessage(b, JSON.stringify({ t:"zone", name:"outside" }));
  pose(sample);
  assert.deepEqual(Array.from(last()), sample);
  pose([0,170,500,30,-10,1,170]);
  assert.equal(last().length,7);
  pose(undefined);
  assert.equal(last(),undefined);
  assert.equal(pose([...sample.slice(0,-1),121]), undefined);
  assert.equal(pose([...sample.slice(0,12),101,0,0]), undefined);
  const parked = [0,9000,0,0,0,0,0];
  assert.deepEqual(Array.from(pose(parked)), parked, "a parked drone can be more than 55 m from its host");
  r.webSocketMessage(a, JSON.stringify({ t:"zone", name:"repos" }));
  assert.deepEqual(Array.from(pose(parked)), parked, "Merge Rock shares the Mainland flight area");
  r.webSocketMessage(a, JSON.stringify({ t:"zone", name:"outside" }));
  assert.equal(pose([0,9000,0,0,0,1,170]), undefined, "legacy mounts keep their reach");
  assert.equal(pose([0,40001,0,0,0,0,0]), undefined, "the absolute pose bounds still apply");
  assert.deepEqual(Array.from(pose(sample)), sample);
  h.advance(810);
  assert.equal(r.stateOf([p],"main").cameras, undefined);
  assert.deepEqual(Array.from(pose(sample)), sample);
  r.chatRosters.clear();
  assert.equal(r.stateOf([p],"main").cameras, undefined);
  r.chatRosters.set("fixtureStarted01", { publisher:"gh:1", ids:[], people:[] });
  pose(sample);
  assert.deepEqual(Array.from(last()),sample);
  assert.equal(a.closed,null);
  r.webSocketClose(a,1006,"",false);
  assert(p.held);
  assert.equal(last(),undefined);
  clearTimeout(p.held.timer);
});

test("only a bounded broadcast suffix can accompany a full-size avatar pose", () => {
  const bc = [-40000,-40000,-40000,-315,-158,0,210,-100,-100,-100,-100,-100,-100,-315,-120];
  const base = {t:"pose",x:0,y:0,z:0,yaw:0,pad:""};
  base.pad = "x".repeat(protocol.MESSAGE_MAX - JSON.stringify(base).length);
  assert.deepEqual(protocol.parseClientMessage(JSON.stringify({...base,bc})).bc,bc);
  base.pad += "x";
  assert.equal(protocol.parseClientMessage(JSON.stringify({...base,bc})),false);
  assert.equal(protocol.parseClientMessage(JSON.stringify({...base,bc:[1,2,3,0,0,0,0]})),false);
});

test("rule: a numbered home takes the 64 players the directory may send it whatever HOME_SEATS says, and any other room 32", async () => {
  for (const [name, seats, most] of [["island:1", undefined, 64], ["island:1", "64", 64], ["island", "64", 32], ["emberden-aquarium", "64", 32]]) {
    const h = host({ name }), r = h.room({ MOVEMENT_HOST: "partitioned", MOVEMENT_CONTROL: {}, MOTION_CONTROL: {}, HOME_SEATS: seats });
    for (let id = 1; id <= most; id++) assert.equal((await h.join(r, id, "a")).closed, null);
    assert.equal(r.players.size, most);
    assert.equal(r.worldView().maxPlayers, most);
    // The Inspector shows the seats the directory fills.
    assert.equal(r.inspectState(false).maxPlayers, name === "island:1" && seats === "64" ? 64 : 32);
    assert.equal((await h.join(r, 999, "a")).closed.reason, "full", name + " " + seats);
    // Both voice sessions of everybody there can wait for a Realtime that stopped answering, and one more cannot.
    r.cleanupJobs = [...r.players.values()].flatMap(p => [p.voice.pub = "pub-" + p.id, p.voice.sub = "sub-" + p.id].map(session => ({ session, mids: ["0"] })));
    const last = r.cleanupJobs.pop();
    assert.ok(await r.shedCleanup());
    r.cleanupJobs.push(last);
    assert.equal(await r.shedCleanup(), false);
  }
});

test("rule: a home limit cannot open or enlarge an unconfigured arcade", async () => {
  const h = host({ name: "arcade" }), r = h.room({ MOVEMENT_HOST: "partitioned", HOME_SEATS: "64" });
  assert.equal(r.capacity, 32);
  assert.equal(await h.join(r, 1, "a"), undefined);
  assert.equal(r.players.size, 0);
});
