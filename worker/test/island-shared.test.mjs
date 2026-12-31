// One chalkboard, one Tess queue, one player a cabinet, whatever numbered home a player is on (island-shared.js). The
// real Rooms, `island` and its homes, with every call between them copied as the platform copies it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as protocol from "../src/protocol.js";
import { sha256Hex } from "../src/crypto.js";
import { getPlayer } from "../src/db.js";
import { sfuClient } from "../src/sfu.js";
import * as studio from "../src/studio-policy.js";
import { MOST, homeSeats } from "../src/partition-policy.js";
import { splitIsland, venueName } from "../src/socket-home.js";

const { CHALK, CABINETS } = protocol;
const SEAT = CABINETS.outdoorSeat(CABINETS.entries[0].id);

function world(t) {
  t.mock.timers.enable({ apis: ["Date"], now: 1766430000000 });
  const rooms = new Map(), stores = new Map(), work = [], calls = [], down = new Set(), occupied = new Set(), mute = new Set(), timers = new Map();
  // The chalkboard's own timers run, for the Rooms still open. No other does.
  const tick = ms => {
    t.mock.timers.tick(ms);
    for (const room of rooms.values()) for (const id of [room.chalkLate, room.chalkTimer]) if (timers.get(id)?.at <= Date.now()) {
      const { fn } = timers.get(id);
      timers.delete(id);
      fn();
    }
  };
  let timer = 0;
  const socket = () => ({ sent: [], closed: null, store: null,
    send(text) { if (this.closed) throw new Error("closed"); this.sent.push(JSON.parse(text)); },
    close(code, reason) { this.closed = { code, reason }; },
    serializeAttachment(v) { this.store = JSON.parse(JSON.stringify(v)); }, deserializeAttachment() { return this.store; } });
  const source = readFileSync(new URL("../src/room.js", import.meta.url), "utf8").replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "")
    .replace("export class Room", "class Room") + "\nglobalThis.Room = Room;";
  const context = { ...protocol, ...studio, sfuClient, sha256Hex, getPlayer, CAST_ROWS: [], splitIsland, venueName, MOST, homeSeats,
    socketHome: () => null, hubRelay: () => null, islandMotion: () => ({ changed() {}, ready() {}, tick() {}, deadline: () => Infinity }),
    multiplayerRuntime: () => true, fenced: () => false,
    occupiedRooms: async () => {
      if (down.has("seats")) throw new Error("down");
      return ["island", ...[...rooms].filter(([n, r]) => !n.startsWith("island:") ? n !== "island" : r.players.size || occupied.has(n)).map(([n]) => n)];
    },
    DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
    WebSocketPair: class { constructor() { this[0] = socket(); this[1] = socket(); } },
    Response: class { constructor(body, init = {}) { this.status = init.status; this.webSocket = init.webSocket; } },
    WebSocketRequestResponsePair: class {}, URL, crypto, Date, Map, Set, console, structuredClone,
    setTimeout: (fn, ms) => { timers.set(++timer, { fn, at: Date.now() + ms }); return timer; }, clearTimeout: id => timers.delete(id) };
  runInNewContext(source, context);
  const env = { ENVIRONMENT: "staging", MOVEMENT_HOST: "partitioned", MOVEMENT_CONTROL: {}, MOTION_CONTROL: {}, OOGA_CHAT_FEATURES: "chats",
    DESTINATION_ADMISSION: "1", DESTINATION_ARCADE: "1",
    ROOM: { getByName: name => new Proxy({}, { get: (_, op) => op === "then" ? undefined : async (...args) => {
      calls.push([name, op]);
      if (down.has(name)) throw new Error("down");
      const room = rooms.get(name) || await open(name);
      if (typeof room[op] !== "function") return undefined;
      // The reply as it stood when the method returned, as a call between Rooms sends it.
      const out = room[op](...structuredClone(args)), reply = structuredClone(typeof out?.then === "function" ? await out : out);
      // Done, but the answer never came back.
      if (mute.has(name)) throw new Error("timed out");
      return reply;
    } }) } };
  async function open(name, sockets = []) {
    if (!stores.has(name)) stores.set(name, new Map());
    const saved = stores.get(name), accepted = [...sockets];
    let restoring;
    const room = new context.Room({ id: { name }, setWebSocketAutoResponse() {}, blockConcurrencyWhile: fn => (restoring = fn()),
      acceptWebSocket: ws => accepted.push(ws), getWebSockets: () => accepted.filter(ws => !ws.closed), getWebSocketAutoResponseTimestamp: () => null,
      waitUntil: p => work.push(Promise.resolve(p).catch(() => {})),
      storage: { get: async k => Array.isArray(k) ? new Map() : structuredClone(saved.get(k)), put: async (k, v) => { saved.set(k, structuredClone(v)); },
        delete: async k => saved.delete(k), list: async () => new Map(), getAlarm: async () => 0, setAlarm: async () => {}, deleteAlarm: async () => {} } }, env);
    room.accepted = accepted;
    await restoring;
    rooms.set(name, room);
    return room;
  }
  const settle = async () => {
    for (let idle = 0; idle < 3; idle++) {
      while (work.length) { await work.shift(); idle = 0; }
      await new Promise(r => setImmediate(r));
    }
  };
  async function join(id, home, zone = "outside", headers = new Headers()) {
    const room = rooms.get(home) || await open(home), at = room.accepted.length;
    // Past the seat directory and the crossing, which have checks of their own.
    await room.openPlayer({ url: "https://island.invalid/room", headers }, { id, login: "ooga" + id, display: "Ooga " + id, contributor: true });
    const ws = room.accepted[at], p = room.players.get(id);
    Object.assign(p, { body: "fixture-" + id, zone, inHub: true });
    // The Room and record as they are now: a home that woke is a new object.
    const here = () => rooms.get(home);
    const a = { id, ws, room: here, get p() { return here().players.get(id); },
      say: async m => { tick(1100); here().handleMessage(ws, JSON.stringify(m)); await settle(); },
      now: m => here().handleMessage(ws, JSON.stringify(m)),
      heard: type => ws.sent.filter(m => m.t === type),
      board: async () => { Object.assign(a.p, { body: "fixture-" + id, x: CHALK.AT.x + CHALK.AT.frontX, y: CHALK.AT.y, z: CHALK.AT.z + CHALK.AT.frontZ }); },
      go: async () => { const r = here(), p = a.p; r.webSocketClose(ws, 1000, "", true); if (r.players.get(id) === p) r.drop(p, "left"); await settle(); } };
    await settle();
    return a;
  }
  return { rooms, stores, env, calls, down, mute, occupied, open, join, settle,
    // Slept and woken: a new object, with the sockets still open.
    wake: async name => { const r = await open(name, rooms.get(name).accepted); await settle(); return r; }, tick };
}
// The board as a page has it from what it was sent, as net.js keeps it.
const drawn = x => {
  let board, session;
  for (const m of x.ws.sent) {
    if (m.t === "chalk-board") { board = CHALK.board(CHALK.restore(m.marks)); session = CHALK.session(board, m.from, m.open); }
    else if (m.t === "chalk-lock") session = CHALK.session(board, m.from);
    else if (m.t === "chalk") CHALK.apply(board, CHALK.parse({ v: CHALK.VERSION, ...m }), session);
  }
  return board.marks;
};
const chalk = (k, more = {}) => ({ t: "chalk", v: CHALK.VERSION, k, ...more });
const line = n => chalk("line", { m: "c", p: [n, n, n + 50, n + 50] });
const sit = (q, slot = 0) => ({ t: "cabinet", op: "take", id: SEAT, q, slot });

test("regression: two homes never seat two players at one cabinet by the Arcade's mouth (#1993)", async t => {
  const w = world(t), a = await w.join(1, "island:1"), b = await w.join(2, "island:2");
  // Both ask before either is answered.
  w.tick(1100);
  a.now(sit(1)); b.now(sit(1));
  await w.settle();
  const won = [a, b].filter(x => x.heard("cabinet").at(-1)?.ok), lost = won[0] === a ? b : a;
  assert.equal(won.length, 1, "one seat, one player");
  assert.equal(lost.heard("cabinet").at(-1).reason, "This cabinet is occupied");
  assert.deepEqual(lost.heard("cabinets").at(-1).seats, [{ id: SEAT, player: won[0].id, name: "Ooga " + won[0].id }], "and the other home's page is told who sits there");
  await won[0].say({ t: "cabinet", op: "leave", id: SEAT, q: 1, slot: 0 });
  assert.deepEqual(lost.heard("cabinets").at(-1).seats, []);
  await lost.say(sit(2));
  assert.equal(lost.heard("cabinet").at(-1).ok, true, "a seat given back is free on every home");
  // Its player's connection drops.
  await lost.go();
  assert.deepEqual(won[0].heard("cabinets").at(-1).seats, []);
  assert.equal(w.rooms.get("island").farSeats.size, 0);
});

test("rule: a cabinet asked for and left at once is free, and one nobody can vouch for is refused politely", async t => {
  const w = world(t), a = await w.join(1, "island:1"), b = await w.join(2, "island:2");
  w.tick(1100);
  a.now(sit(1)); a.now({ t: "cabinet", op: "leave", id: SEAT, q: 1, slot: 0 });
  await w.settle();
  assert.ok(!a.p.cabinet);
  assert.equal(w.rooms.get("island").farSeats.size, 0, "the late yes was handed back");
  w.down.add("island");
  await b.say(sit(1));
  assert.match(b.heard("cabinet").at(-1).reason, /did not answer/);
  w.down.delete("island");
  await b.say(sit(2));
  assert.equal(b.heard("cabinet").at(-1).ok, true);
  // The home that holds the seat can't be asked: not known to be free. A new home there has nobody sitting.
  w.down.add("island:2");
  await a.say(sit(3));
  assert.equal(a.heard("cabinet").at(-1).reason, "This cabinet is occupied");
  w.down.delete("island:2");
  await w.open("island:2");
  await a.say(sit(4));
  assert.equal(a.heard("cabinet").at(-1).ok, true, "a home that lost its players holds no seat");
});

test("rule: who sat at a cabinet is forgotten when they leave, and when their home dies with nobody left to say so", async t => {
  const w = world(t), a = await w.join(1, "island:1"), stored = () => w.stores.get("island").get("farSeats");
  await a.say(sit(1));
  assert.deepEqual(stored(), [{ id: SEAT, player: 1, name: "Ooga 1", home: "island:1" }]);
  await a.say({ t: "cabinet", op: "leave", id: SEAT, q: 1, slot: 0 });
  assert.deepEqual(stored(), []);
  await a.say(sit(2));
  assert.equal(stored().length, 1);
  // Everyone is gone, and `island` slept meanwhile.
  await w.open("island:1");
  const island = await w.open("island");
  assert.ok(Number.isFinite(island.nextAlarm()), "nobody has to come back for it");
  await island.alarm();
  await w.settle();
  assert.deepEqual(stored(), []);
  assert.equal(island.shared.deadline(), Infinity, "and nothing more to wake for");
  // Another of that home's players is in a venue, so the seat directory still counts the home.
  const b = await w.join(2, "island:1");
  await b.say(sit(1));
  w.occupied.add("island:1");
  w.down.add("island");
  await b.go();
  w.down.delete("island");
  assert.equal(stored().length, 1);
  w.tick(61000);
  await island.alarm();
  await w.settle();
  assert.deepEqual(stored(), []);
});

test("regression: one chalkboard for every home, with the drawing `island` always kept (#1993)", async t => {
  const w = world(t), old = [...CHALK.initial(), { t: "c", s: 2, p: [.1, .1, .2, .2] }];
  w.stores.set("island", new Map([["chalk", { marks: old, v: CHALK.VERSION }]]));
  w.stores.set("island:1", new Map([["chalk", { marks: [], v: CHALK.VERSION }]]));
  const a = await w.join(1, "island:1"), b = await w.join(2, "island:2");
  for (const x of [a, b]) {
    await x.board();
    assert.deepEqual(x.heard("chalk-board").at(-1).marks, old, "the drawing from before the homes, not a home's own");
  }
  await a.say(chalk("take"));
  assert.deepEqual(a.heard("chalk-lock").at(-1), { t: "chalk-lock", id: 1 });
  assert.deepEqual(b.heard("chalk-lock").at(-1), { t: "chalk-lock", id: 1 });
  await b.say(chalk("take"));
  assert.deepEqual(b.heard("chalk-refused").at(-1), { t: "chalk-refused", why: "busy", name: "Ooga 1" });
  await a.say(line(100));
  await a.say(chalk("more", { p: [300, 300] }));
  assert.deepEqual(b.heard("chalk").map(m => [m.k, m.id]), [["line", 1], ["more", 1]]);
  assert.equal(a.heard("chalk").length, 0, "the writer's own page already drew them");
  const c = await w.join(3, "island:3"), marks = w.rooms.get("island").chalk.marks;
  assert.equal(marks.length, old.length + 1);
  assert.deepEqual([c.heard("chalk-board").at(-1).marks, c.heard("chalk-board").at(-1).editor], [structuredClone(marks), 1], "a home that opens mid-drawing");
  // The whole board ends the open line for everyone: the writer's page is given the board and starts another.
  const boards = a.heard("chalk-board").length;
  await a.say(chalk("more", { p: [400, 400] }));
  assert.equal(a.heard("chalk-board").length, boards + 1);
  await a.say(line(400));
  await a.say(chalk("more", { p: [500, 500] }));
  assert.deepEqual(c.heard("chalk").map(m => m.k), ["line", "more"], "and follows from there");
  assert.deepEqual(drawn(c), structuredClone(marks), "a page there has every stroke");
  assert.deepEqual(drawn(b), structuredClone(marks));
  for (const x of [a, b, c]) assert.deepEqual(structuredClone(x.room().chalk.marks), structuredClone(marks));
  // The writer goes without letting go.
  await a.go();
  assert.deepEqual(b.heard("chalk-lock").at(-1), { t: "chalk-lock", id: 0 });
  await b.say(chalk("take"));
  assert.equal(b.heard("chalk-lock").at(-1).id, 2);
  await b.say(chalk("wipe", { to: "clean" }));
  assert.deepEqual(w.stores.get("island").get("chalk"), { marks: [], v: CHALK.VERSION }, "stored in one place");
  assert.equal(w.stores.get("island:2").has("chalk"), false);
});

test("rule: a home that missed a stroke, and one whose `island` restarted, get the board as it is", async t => {
  const w = world(t), a = await w.join(1, "island:1"), b = await w.join(2, "island:2");
  await a.board();
  await a.say(chalk("take"));
  w.down.add("island:2");
  await a.say(line(100));
  w.down.delete("island:2");
  await a.say(line(200));
  const marks = () => structuredClone(w.rooms.get("island").chalk.marks);
  assert.deepEqual(structuredClone(b.room().chalk.marks), marks());
  assert.deepEqual(b.heard("chalk-board").at(-1).marks, marks(), "the page is given the whole board");
  // The stroke before the grant is missed: the page that asked still hears the chalk is its own.
  await a.say(chalk("more", { p: [260, 260] }));
  assert.deepEqual(drawn(b), marks(), "nothing of the stroke that went on is lost to a page there");
  await b.board();
  w.down.add("island:2");
  await a.say(line(250));
  await a.say(chalk("drop"));
  w.down.delete("island:2");
  await b.say(chalk("take"));
  assert.equal(b.ws.sent.filter(m => m.t.startsWith("chalk-")).at(-1).t, "chalk-lock");
  assert.equal(b.heard("chalk-lock").at(-1).id, 2);
  // Let go, and taken again, with only the grant's number to show that something was missed.
  w.down.add("island:2");
  w.tick(1100);
  const locks = b.heard("chalk-lock").length;
  b.now(chalk("drop")); b.now(chalk("take"));
  await w.settle();
  w.down.delete("island:2");
  w.tick(6000);
  b.room().shared.sweep();
  await w.settle();
  assert.ok(b.heard("chalk-lock").length > locks);
  assert.equal(b.heard("chalk-lock").at(-1).id, 2, "their page is told the chalk is theirs");
  await b.say(chalk("drop"));
  await a.say(chalk("take"));
  // A deploy of `island` alone: it saved the last stroke, and forgot who held the chalk.
  w.rooms.get("island").chalkSave();
  await w.settle();
  w.tick(1000);
  await w.open("island");
  await a.say(line(300));
  assert.equal(marks().length, CHALK.initial().length + 4, "the writer keeps the chalk");
  assert.deepEqual(structuredClone(b.room().chalk.marks), marks());
  assert.equal(b.room().chalkEditor.id, 1);
  // Their letting go is lost on the way. The next minute's check finds nobody at the board.
  w.down.add("island");
  await a.say(chalk("drop"));
  a.p.x += 50;
  w.down.delete("island");
  w.tick(6000);
  a.room().shared.sweep();
  await w.settle();
  assert.equal(w.rooms.get("island").chalkEditor, null);
  assert.equal(b.heard("chalk-lock").at(-1).id, 0);
  // Let go, unheard here, and `island` restarts: the chalk is not given back to who left it.
  await b.say(chalk("take"));
  w.down.add("island:2");
  await b.say(chalk("drop"));
  w.down.delete("island:2");
  w.rooms.get("island").chalkSave();
  await w.settle();
  w.tick(1000);
  await w.open("island");
  w.tick(6000);
  b.room().shared.sweep();
  await w.settle();
  assert.equal(w.rooms.get("island").chalkEditor, null);
  // Reset while a home sleeps with a page open: it wakes with the original too, and its page must hear of it.
  await a.board();
  await a.say(chalk("take"));
  assert.ok(drawn(b).length > CHALK.initial().length);
  w.down.add("island:2");
  await a.say(chalk("wipe", { to: "original" }));
  await a.say(chalk("drop"));
  w.down.delete("island:2");
  await w.wake("island:2");
  assert.deepEqual(drawn(b), CHALK.initial());
  // More waiting for `island` than a home holds: a take is answered, so the page can ask again.
  const d = await w.join(4, "island:2");
  await d.board();
  await b.board();
  w.tick(1100);
  for (let i = 0; i < 70; i++) {
    b.p.chalkBucket = null;
    b.p.seenAt = Date.now();
    b.room().chalkMessage(b.p, chalk("take"));
  }
  d.now(chalk("take"));
  assert.deepEqual(d.heard("chalk-refused").at(-1), { t: "chalk-refused", why: "wait" });
  await w.settle();
  b.room().chalkMessage(b.p, chalk("drop"));
  await w.settle();
  await d.go();
  // Gone before the answer to their take, and nobody else on that home to hand it back.
  w.tick(1100);
  b.now(chalk("take"));
  await b.go();
  assert.equal(w.rooms.get("island").chalkEditor, null);
});

test("rule: Backspace still takes back what was typed before a home opened or `island` restarted", async t => {
  const w = world(t), a = await w.join(1, "island:1");
  await a.board();
  await a.say(chalk("take"));
  await a.say(chalk("type", { c: [["h", 500, 500], ["i", 520, 500], ["!", 540, 500]] }));
  const b = await w.join(2, "island:2"), boards = a.heard("chalk-board").length;
  await a.say(chalk("back"));
  assert.equal(a.heard("chalk-board").length, boards, "the writer's page is not put back");
  assert.equal(drawn(b).length, CHALK.initial().length + 2, "and a page on the new home takes it back too");
  w.rooms.get("island").chalkSave();
  await w.settle();
  w.tick(1000);
  await w.open("island");
  w.tick(6000);
  a.room().shared.sweep();
  await w.settle();
  await a.say(chalk("back"));
  for (const marks of [w.rooms.get("island").chalk.marks, drawn(b)]) assert.equal(marks.length, CHALK.initial().length + 1);
  await a.say(chalk("back"));
  await a.say(chalk("back"));
  assert.deepEqual(structuredClone(w.rooms.get("island").chalk.marks), CHALK.initial(), "and no further than they began");
});

// A page at the board, as net.js keeps it: its own edits drawn at once, everyone else's as they come. `read` is how much
// of what it was sent has arrived, and `seen` every letter it has shown.
const letters = marks => marks.filter(m => m.t === "t").map(m => m.ch + m.p);
const page = x => {
  let board, session, editor = 0, n, read = 0;
  const seen = new Set(), look = () => { for (const l of letters(board.marks)) seen.add(l); };
  const hear = (count = Infinity) => {
    for (; read < x.ws.sent.length && count-- > 0; read++) {
      const m = x.ws.sent[read];
      if (m.t === "chalk-board") { board = CHALK.board(CHALK.restore(m.marks)); session = CHALK.session(board, m.from, m.open); editor = m.editor; n = m.n; }
      else if (m.t === "chalk-lock") { editor = m.id; session = CHALK.session(board, m.from); }
      else if (m.t === "chalk" && m.id === editor && m.id !== x.id) CHALK.apply(board, CHALK.parse(m), session);
      if (board) look();
    }
  };
  return { hear, seen, holds: () => editor === x.id, marks: () => { hear(); return board.marks; },
    edit(op) { if (!CHALK.apply(board, op, session)) look(), x.now({ t: "chalk", v: CHALK.VERSION, b: n, ...op }); },
    drop() { if (editor === x.id) { editor = 0; session = CHALK.session(board); } x.now(chalk("drop")); } };
};

test("rule: a page never wipes a drawing it was not shown, and one given the board part way through another's line gets the rest", async t => {
  const w = world(t), a = await w.join(1, "island:1"), b = await w.join(2, "island:2"), pa = page(a), pb = page(b);
  await a.board();
  await b.board();
  await a.say(chalk("take"));
  pa.hear();
  // `island` restarts, and the writer's home misses all of another's turn before the wipe reaches it.
  w.rooms.get("island").chalkSave();
  await w.settle();
  w.tick(1000);
  await w.open("island");
  w.down.add("island:1");
  await b.say(chalk("take"));
  pb.hear();
  pb.edit({ k: "type", c: [["b", 500, 500]] });
  await w.settle();
  pb.drop();
  await w.settle();
  w.down.clear();
  const before = structuredClone(w.rooms.get("island").chalk.marks);
  assert.equal(before.at(-1).ch, "b");
  pa.edit({ k: "wipe", to: "clean" });
  await w.settle();
  assert.deepEqual(structuredClone(w.rooms.get("island").chalk.marks), before, "the wipe was made on an older board");
  assert.deepEqual(pa.marks(), before);
  // Idle, so another takes the chalk, and the idle one's home hears none of that turn. `island` never restarts.
  pa.drop();
  await w.settle();
  await a.say(chalk("take"));
  pa.hear();
  w.tick(61000);
  w.down.add("island:1");
  await b.say(chalk("take"));
  pb.hear();
  pb.edit({ k: "type", c: [["c", 520, 500]] });
  await w.settle();
  pb.drop();
  await w.settle();
  w.down.clear();
  const after = structuredClone(w.rooms.get("island").chalk.marks);
  assert.equal(after.at(-1).ch, "c");
  pa.hear();
  assert.ok(pa.holds());
  pa.edit({ k: "wipe", to: "clean" });
  await w.settle();
  assert.deepEqual(structuredClone(w.rooms.get("island").chalk.marks), after, "nor one from a writer whose turn has passed");
  assert.deepEqual(pa.marks(), after);
  assert.equal(pa.holds(), false);
  // Granted, but the word is lost: asking again brings the board along with the chalk.
  await b.say(chalk("take"));
  pb.hear();
  w.down.add("island:1");
  pb.edit({ k: "type", c: [["d", 540, 500]] });
  await w.settle();
  pb.drop();
  await w.settle();
  await a.say(chalk("take"));
  w.down.clear();
  await a.say(chalk("take"));
  assert.equal(pa.marks().at(-1).ch, "d");
  assert.ok(pa.holds());
  // Their dropped edits are made good while the next writer draws a line.
  pa.drop();
  await w.settle();
  await a.say(chalk("take"));
  pa.hear();
  a.p.chalkToldAt = Date.now();
  a.p.chalkBehind = true;
  pa.drop();
  await w.settle();
  await b.say(chalk("take"));
  pb.hear();
  pb.edit({ k: "line", m: "c", p: [100, 100, 200, 200] });
  await w.settle();
  const boards = a.heard("chalk-board").length;
  w.tick(2500);
  await w.settle();
  pb.edit({ k: "more", p: [300, 300] });
  await w.settle();
  assert.equal(a.heard("chalk-board").length, boards + 1);
  assert.deepEqual(pa.marks(), structuredClone(w.rooms.get("island").chalk.marks), "the whole line");
  const late = await w.join(3, "island:1");
  pb.edit({ k: "more", p: [350, 300] });
  await w.settle();
  assert.deepEqual(page(late).marks(), structuredClone(w.rooms.get("island").chalk.marks), "and to one who joins during it");
});

test("rule: whatever calls are lost, every page's board ends as `island`'s, the writer's too", async t => {
  const first = Number(process.env.CHALK_FIRST) || 1, runs = Number(process.env.CHALK_SEEDS) || 6;
  for (let seed = first; seed < first + runs; seed++) {
    let r = seed * 7919;
    const roll = n => (r = Math.imul(r ^ r >>> 15, 2246822507) + 0x9e3779b9 | 0, (r >>> 8) % n);
    t.mock.timers.reset();
    const w = world(t), pages = [];
    for (const [id, home] of [[1, "island:1"], [2, "island:2"], [3, "island:2"]]) {
      const x = await w.join(id, home);
      await x.board();
      pages.push({ x, ...page(x) });
    }
    // Nobody wipes a letter their page never showed.
    const watch = () => {
      const island = w.rooms.get("island"), message = island.chalkMessage;
      island.chalkMessage = function (p, m) {
        const before = letters(this.chalk.marks), who = pages.find(q => q.x.id === p.id);
        message.call(this, p, m);
        if (m.k === "wipe" && !this.chalk.marks.length) for (const l of before) if (!who.seen.has(l)) unseen.push([p.id, l]);
      };
    }, unseen = [];
    watch();
    for (let i = 0; i < 120; i++) {
      const p = pages[roll(3)], fault = roll(28), any = () => ["island", "island:1", "island:2"][roll(3)], at = () => roll(900) + 20;
      if (fault === 0) w.down.add(any());
      else if (fault === 1) w.mute.add(any());
      else if (fault < 5) { w.down.clear(); w.mute.clear(); }
      else if (fault === 5) { w.rooms.get("island").chalkSave(); await w.open("island"); watch(); }
      else if (fault === 6) for (const home of ["island:1", "island:2"]) w.rooms.get(home).shared.sweep();
      else if (fault === 7) {
        // A home sleeps only once it is idle, and keeps its pages.
        const home = `island:${roll(2) + 1}`;
        await w.settle();
        await w.wake(home);
        for (const { x } of pages) if (x.room() === w.rooms.get(home)) await x.board();
      }
      // Now and then long enough for the chalk to be taken from an idle writer.
      w.tick(!roll(25) ? 61000 : roll(3) ? 60 : 2500);
      p.hear(roll(4) ? Infinity : roll(4));
      if (!p.holds()) { if (!roll(3)) p.x.now(chalk("take")); }
      else if (!roll(12)) p.drop();
      else for (let n = roll(4) + 1; n; n--) p.edit([() => ({ k: "type", c: [["abc"[roll(3)], at(), at()]] }), () => ({ k: "back" }),
        () => ({ k: "line", m: "c", p: [at(), at(), at(), at()] }), () => ({ k: "more", p: [at(), at()] }), () => ({ k: "wipe", to: "clean" })][[0, 0, 1, 1, 2, 3, roll(9) ? 0 : 4][roll(7)]]());
      if (roll(2)) await w.settle(); else await null;
    }
    // Calls work again, and the minute's check comes round.
    w.down.clear();
    w.mute.clear();
    await w.settle();
    for (let i = 0; i < 2; i++) {
      w.tick(60000);
      for (const home of ["island:1", "island:2"]) w.rooms.get(home).shared.sweep();
      await w.settle();
    }
    assert.deepEqual(unseen, [], `seed ${seed}: wiped unseen`);
    const marks = structuredClone(w.rooms.get("island").chalk.marks);
    for (const p of pages) assert.deepEqual(p.marks(), marks, `seed ${seed}: the page of ${p.x.id}`);
  }
});

test("regression: Tess keeps one queue for every home (#1993)", async t => {
  const w = world(t), a = await w.join(1, "island:1"), b = await w.join(2, "island:2"), c = await w.join(3, "island:2");
  const told = x => x.heard("tess-guide").filter(m => m.op === "state").at(-1), tess = (op, more) => ({ t: "tess-guide", op, ...more });
  await a.say(tess("join"));
  await b.say(tess("join"));
  assert.deepEqual([told(a).phase, told(a).position, told(b).phase, told(b).position, told(c).count], ["ready", 1, "wait", 2, 2]);
  assert.equal(told(c).token, "", "nobody is sent another's place");
  await a.say(tess("accept", { token: told(a).token }));
  assert.equal(told(b).busy, true);
  const pose = [1, 2, 3, 1, 0, 0, 0, 0, 0, 0, 1, 0];
  await a.say(tess("pose", { token: told(a).token, a: pose }));
  assert.deepEqual(b.heard("tess-guide").at(-1), { t: "tess-guide", op: "pose", a: pose });
  assert.notEqual(a.heard("tess-guide").at(-1).op, "pose");
  // The visitor drops out: the place is held a while, then the next is called.
  await a.go();
  assert.equal(told(b).phase, "wait");
  w.tick(16000);
  await w.rooms.get("island").alarm();
  await w.settle();
  assert.deepEqual([told(b).phase, told(b).count], ["ready", 1]);
  // Back on another home, their place there is the same place.
  const again = await w.join(2, "island:1");
  await b.go();
  assert.equal(told(again).phase, "ready");
  assert.equal(w.rooms.get("island").tessQueue.entries[0].home, "island:1");
  assert.equal(w.rooms.get("island").tessQueue.entries[0].away, 0, "the home they left cannot give it up");
});

test("regression: the aquarium follows stream invitations without numbered homes", async t => {
  const w = world(t), chat = "a".repeat(16);
  w.env.MOVEMENT_HOST = "off";
  let island = await w.open("island");
  assert.ok(!island.partitionedIsland && !island.shared?.owner);
  const host = await w.join(1, "island");
  const pause = async (player, on) => {
    player.p.linksPaused = player.p.manualPause = on;
    player.room().bedroomVoiceChanged();
    await w.settle();
  };
  island.links.set(1, new Set([2]));
  island.links.set(2, new Set([1]));
  await island.writeLinks();
  const publish = linked => island.chatMembers(chat, "Fireside", 1, 0, [], [], "gh:1",
    { host: "gh:1", key: "live", linked, paused: [], startedAt: Date.now() });
  publish(true);
  await w.settle();
  const q = await w.join(2, "emberden-aquarium", "emberden-aquarium");
  await q.room().refreshLinks();
  const invitation = () => q.heard("links").at(-1).invites?.[0]?.id;
  assert.equal(invitation(), chat, "a late arrival hears about an existing stream");
  await pause(host, true);
  assert.equal(invitation(), undefined, "a personal pause on the island reaches the aquarium");
  await pause(host, false);
  assert.equal(invitation(), chat);
  const reverse = "b".repeat(16);
  const other = () => host.heard("links").at(-1).invites?.[0]?.id;
  await pause(q, true);
  island.chatMembers(reverse, "Other", 1, 0, [], [], "gh:2",
    { host: "gh:2", key: "other", linked: true, paused: [], startedAt: Date.now() });
  await w.settle();
  assert.equal(other(), undefined, "a paused host in the aquarium never invites the island");
  await pause(q, false);
  assert.equal(other(), reverse);
  assert.equal(invitation(), chat);
  w.down.add("island");
  await pause(q, true);
  assert.equal(other(), reverse, "the island socket slept through the host's pause");
  w.down.delete("island");
  island = await w.wake("island");
  assert.equal(other(), undefined, "a restored island socket hears the missing withdrawal");
  island.chatMembers(reverse, "", 0, 0, []);
  await pause(q, false);
  assert.equal(invitation(), chat);
  w.down.add("emberden-aquarium");
  publish(false);
  await w.settle();
  assert.equal(invitation(), chat, "the sleeping page still has the old invitation");
  w.down.delete("emberden-aquarium");
  await w.wake("emberden-aquarium");
  assert.equal(invitation(), undefined, "wake clears a previously visible card");
  assert.equal(protocol.voiceLinked(q.room().audibleLinks, 2, 1), false, "the pause survives a wake");
  publish(true);
  await w.settle();
  assert.equal(invitation(), chat);
  island.chatMembers(chat, "", 0, 0, []);
  await w.settle();
  assert.equal(invitation(), undefined, "the end clears the invitation");
  assert.deepEqual(q.room().linkViewOf(2).linked, [1]);
  assert.ok(!w.stores.get("emberden-aquarium").has("chatMembers"));
});

test("regression: every home and venue shows the hosted chats, and only those reach a venue (#1993)", async t => {
  const w = world(t), chat = "a".repeat(16), a = await w.join(1, "island:1"), v = await w.join(9, "arcade", "arcade.hall"), q = await w.join(8, "emberden-aquarium", "emberden-aquarium");
  const island = await w.open("island");
  const say = (...args) => island.chatMembers(chat, ...args);
  say("Fireside", 1, 4, ["gh:1", "x:7"], [], "gh:1");
  await w.settle();
  for (const x of [a, v, q]) assert.ok(x.heard("welcome")[0].features.includes("chat-summary-v1"), "a page reads them only where the welcome says so");
  for (const x of [a, v, q]) assert.deepEqual(x.heard("chat-summary").at(-1), { t: "chat-summary", chat, title: "Fireside", speakers: 1, listeners: 4 });
  assert.equal(a.room().chatRosters.get(chat).publisher, "gh:1", "so their camera is let through there");
  const b = await w.join(2, "island:2");
  assert.equal(b.room().chatRosters.size, 1, "a home that opens later has them too");
  // A host changes only their temporary link policy. The home must still hear the change.
  island.links.set(1, new Set([2]));
  island.links.set(2, new Set([1]));
  await b.room().refreshLinks();
  const publish = (linked, removed = []) => say("Fireside", 1, 4, ["gh:1", "x:7"], [], "gh:1",
    { host: "gh:1", key: "show", linked, paused: [], removed, startedAt: Date.now() });
  publish(true);
  await w.settle();
  assert.equal(b.heard("links").at(-1).invites, undefined, "a remote host needs a verified pause flag");
  const home = b.room();
  Object.assign(w.env, { SITE_VOICE: "0", SITE_ROSTER_ENABLED: "1", ROSTER: { getByName: () => ({ changed: async () => {} }) } });
  home.roster = protocol.roomRoster(home);
  const flags = paused => home.roster.apply({ full: true, revision: 1, changes: [{ id: 1 }, { id: 2 }], paused });
  flags([1]);
  assert.equal(b.heard("links").at(-1).invites, undefined, "a pause crosses homes without an audio route");
  flags([]);
  assert.equal(b.heard("links").at(-1).invites[0].id, chat);
  home.roster.apply({ revision: 2, changes: [{ id: 1, left: true }] });
  assert.equal(b.heard("links").at(-1).invites, undefined, "a membership-only departure withdraws the card");
  home.roster.apply({ revision: 3, changes: [{ id: 1 }] });
  assert.equal(b.heard("links").at(-1).invites[0].id, chat, "a membership-only return restores it");
  assert.ok(!v.heard("links").some(m => m.invites));
  // A new socket can bring a pause while a home still has an invitation from before it arrived.
  island.links.get(1).add(7);
  island.links.set(7, new Set([1]));
  await b.room().refreshLinks();
  assert.ok(b.room().liveInvites.has(7));
  const paused = await w.join(7, "island:2", "outside", new Headers({ "sec-websocket-protocol": "ooga-links-v1-1" }));
  assert.ok(paused.p.linksPaused);
  assert.ok(!paused.heard("links").some(m => m.invites));
  assert.ok(!paused.room().liveInvites.has(7), "admission refreshed the cached invitation before welcome");
  await paused.go();
  publish(true, ["gh:2"]);
  await w.settle();
  assert.equal(b.heard("links").at(-1).invites, undefined, "no invitation after removal");
  assert.ok(!JSON.stringify(b.heard("links")).includes("removed"));
  assert.deepEqual(island.linkViewOf(2).linked, [1]);
  publish(true);
  await w.settle();
  assert.equal(b.heard("links").at(-1).invites[0].id, chat, "allowing them back restores invitations");
  publish(false);
  await w.settle();
  assert.equal(b.heard("links").at(-1).invites, undefined);
  assert.deepEqual(island.linkViewOf(2).linked, [1], "the saved link remains");
  assert.deepEqual(island.linkViewOf(2, true).linked, [], "cross-room audio respects the pause");
  assert.equal(protocol.voiceLinked(b.room().audibleLinks, 2, 1), false);
  const before = w.calls.filter(([n, op]) => n === "arcade" && op === "sharedCast").length;
  await a.board();
  await a.say(chalk("take"));
  await a.say(line(100));
  assert.equal(w.calls.filter(([n, op]) => n === "arcade" && op === "sharedCast").length, before, "no chalk for a venue");
  say("", 0, 0, []);
  await w.settle();
  for (const x of [a, b, v]) {
    assert.equal(x.room().chatRosters.size, 0);
    assert.equal(x.heard("chat-summary").at(-1).listeners, 0);
  }
  assert.equal(protocol.voiceLinked(b.room().audibleLinks, 2, 1), true, "ending the stream restores link audio");
  // Names stay in memory there, so an empty Room never keeps them past the chat.
  for (const name of ["island:1", "island:2", "arcade", "emberden-aquarium"]) assert.equal(w.stores.get(name).has("chatMembers"), false);
  // A home sleeps with a page connected, and the chat ends meanwhile.
  say("Late", 1, 1, ["x:7"], [{ id: "x:7", login: "guest", display: "Guest", speaking: false }]);
  await w.settle();
  assert.equal(b.heard("chat-people").at(-1).people.length, 1);
  assert.deepEqual([...w.stores.get("island:2").get("chatIds")], [chat], "it stores which chats, never who is in them");
  w.down.add("island:2");
  say("", 0, 0, []);
  await w.settle();
  w.down.delete("island:2");
  await w.wake("island:2");
  assert.equal(b.heard("chat-summary").at(-1).listeners, 0);
  assert.equal(b.heard("chat-online").at(-1).n, 0);
  assert.deepEqual(b.heard("chat-people").at(-1).people, []);
  // Two chats at once: a page is given everyone's names together, never one chat's and then the other's.
  const other = "b".repeat(16), who = (id, login) => [{ id, login, display: login, speaking: false }];
  say("One", 1, 1, ["x:7"], who("x:7", "guest"));
  island.chatMembers(other, "Two", 1, 1, ["x:8"], who("x:8", "visitor"));
  await w.settle();
  const names = x => x.heard("chat-people").map(m => m.people.map(p => p.login).join());
  const fresh = await w.join(4, "island:4"), told = names(b).length;
  assert.deepEqual(names(fresh), ["guest,visitor"]);
  await w.wake("island:2");
  assert.deepEqual(names(b).slice(told), ["guest,visitor"]);
  // Empty, then someone new after both have ended.
  await fresh.go();
  say("", 0, 0, []); island.chatMembers(other, "", 0, 0, []);
  await w.settle();
  const next = await w.join(5, "island:4");
  assert.equal(next.heard("welcome")[0].chatPeople, undefined, "a welcome names nobody from a chat that is over");
  // Nobody left in the venue: told once, then left asleep.
  await v.go();
  say("Again", 1, 0, []); await w.settle();
  const asleep = w.calls.filter(([n]) => n === "arcade").length;
  say("Again", 1, 1, []); await w.settle();
  assert.equal(w.calls.filter(([n]) => n === "arcade").length, asleep);
  const back = await w.join(9, "arcade", "arcade.hall");
  assert.equal(back.room().chatRosters.get(chat).listeners, 1);
  // During a roster outage a local host can still be verified, until they drop.
  const nearby = await w.join(7, "island:1");
  await a.room().refreshLinks();
  publish(true);
  await w.settle();
  assert.equal(nearby.heard("links").at(-1).invites[0].id, chat);
  await a.go();
  assert.equal(nearby.heard("links").at(-1).invites, undefined, "a departing local host needs fresh verification");
});

test("regression: DSB Land's free wallets are seen from every home (#1993)", async t => {
  const w = world(t), zone = "dsb-outside", a = await w.join(1, "island:1", zone), b = await w.join(2, "island:2", zone), c = await w.join(3, "island:2");
  await a.say({ t: "wallet", k: "take", u: 1, l: 2, f: 30 });
  assert.equal(b.heard("wallet").at(-1).w[0], 1);
  assert.equal(c.heard("wallet").length, 0, "only in the zone it is in");
  await a.say({ t: "wallet", k: "down", u: 1, f: 30, x: 1, y: 0, z: 2 });
  await c.say({ t: "zone", name: zone });
  assert.deepEqual(c.heard("wallets").at(-1).list.map(v => [v[0], v[1], v[4], v[6]]), [[1, 1, 1, 2]], "someone who walks in later sees it lying there");
  const late = await w.join(5, "island:3");
  await late.say({ t: "zone", name: zone });
  assert.equal(late.heard("wallets").at(-1)?.list[0][1], 1, "from a home that opened after it landed too");
  await a.say({ t: "wallet", k: "blast", u: [1] });
  assert.deepEqual(b.heard("wallet").at(-1), { t: "wallet", k: "blast", id: 1, u: [1] });
  const d = await w.join(4, "island:2");
  await d.say({ t: "zone", name: zone });
  assert.equal(d.heard("wallets").length, 0);
});
