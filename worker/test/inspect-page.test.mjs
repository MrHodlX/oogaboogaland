// Regression #1481. Drive the private page's own snapshot and update handlers with the Inspector's wire rows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { PAGE } from "../src/inspect-page.js";
import { roomMetrics } from "../src/inspect-room.js";
import { absorb, cleanReport, LIMITS, STALE_MS } from "../src/inspector-logic.js";

const at = 1000000;
const report = (name, state, seen = at, cls = "Room") => absorb(null, cleanReport({ cls, name, version: "build123", state }), seen).row;
const player = (id, login, zone) => ({ id, login, zone, since: at - 1000, heard: at, voice: "off" });
const room = (name, rows, seen) => report(name, { status: rows.length ? "live" : "empty", rows, players: rows.length,
  maxPlayers: 32, sockets: rows.length, speaking: 0, listening: 0 }, seen);

function page(objects, events = [], hash = "") {
  let socket;
  const elements = {};
  const document = {
    documentElement: { getAttribute: () => null, removeAttribute() {} },
    getElementById: (id) => elements[id] ||= { value: "", innerHTML: "", style: {}, listeners: {}, querySelectorAll: () => [], setAttribute() {}, scrollIntoView() {},
      addEventListener(kind, fn) { this.listeners[kind] = fn; } },
  };
  const script = [...PAGE.matchAll(/<script [^>]+>([\s\S]*?)<\/script>/g)].at(-1)[1];
  const location = { hash };
  runInNewContext(script, { document, location, matchMedia: () => ({ matches: false }), addEventListener() {}, history: { replaceState: (a, b, to) => { location.hash = to; } }, WebSocket: class { constructor() { socket = this; } }, setInterval() {} });
  const send = (msg) => socket.onmessage({ data: JSON.stringify({ now: at, events: [], ...msg }) });
  send({ t: "snapshot", objects, events, limits: LIMITS });
  const press = (id, attr, value) => elements[id].listeners.click({ target: { closest: (q) => q === "[" + attr + "]" ? { getAttribute: () => value } : null } });
  // One object's whole panel under one tab, as a viewer reads it.
  const panel = (key, tab = "players") => { press("live", "data-open", key); press("tabs", "data-tab", tab); return elements.head.innerHTML + elements.body.innerHTML; };
  return { elements, send, press, panel, location, update: (upsert, remove = [], now = at) => send({ t: "update", upsert, remove, now }) };
}

test("the private counts frame shows separate authorities without overwriting Room reports", () => {
  const { elements, send, panel } = page([room("island", [player(1, "one", "outside")])]);
  send({ t: "owner-counts", counts: { at, roster: { status: "ready", revision: 8, at, accounts: 3, chatOnline: 0,
    owners: [{ name: "island", sampled: at, connected: 1, held: 1, pending: 1 }] }, movement: { status: "disabled" } } });
  assert.match(elements.owners.innerHTML, /island.*1 connected · 1 held · 1 transferring.*disabled/);
  const seats = owner => ({ owner, active: 4, held: 1, returning: 0, pending: 0, seats: 5 });
  send({ t: "owner-counts", counts: { at, roster: { status: "timed out" },
    sockets: { status: "ready", draining: true, homes: [{ home: 2, seats: 3 }], total: 3 }, movement: { status: "ready", owners: [seats(2), seats(1)],
    balancing: { status: "ready", limit: 32, moves: 3, repairs: 2, overflows: 1, owners: [
      { owner: 1, at: at - 5000, peak: 1.25, decision: "divert" }] } } } });
  assert.match(elements.owners.innerHTML, /timed out.*5 seats.*Density balancing.*2 \/ 32.*moves.*repairs.*overflows/);
  assert.match(elements.owners.innerHTML, /Home servers.*3 seats · draining.*Home server 2.*3 \/ 32/);
  assert.match(elements.owners.innerHTML, /owner 2.*no sample.*owner 1.*divert · 1.25× peak pressure · 5s old at read/);
  assert.match(panel("Room:island"), />one</);
});

test("contract: the page distinguishes new seats, recovered arrivals and independent roster revisions", () => {
  const r = room("island", [player(1, "one", "outside")]);
  r.state.draining = true;
  r.state.pressure = { at, cpu: null, partial: true, tickLate: 1.2, incoming: .1, outgoing: .5, backlog: .25, snapshotAge: .7 };
  r.state.crossing = { attempts: 4, recovered: 2, reconciled: 1, conflicts: 0, failed: 0, pending: 3, upgrading: 4, releasing: 1 };
  r.state.relay = { ready: true, revision: 10, checks: 3, repairs: 1, outages: 0 };
  const { elements, send, panel } = page([r]);
  assert.match(panel("Room:island", "numbers"), /4 upgrading · 3 new seats · 1 releasing.*2 recovered.*3 checks · 1 repair requests/);
  assert.match(panel("Room:island", "numbers"), /draining · no new arrivals.*measured CPU.*unavailable.*socket bytes.*flush pressure/);
  for (const [revision, status] of [[11, "earlier"], [10, "same"], [9, "later"]]) {
    send({ t: "owner-counts", counts: { at, roster: { status: "ready", revision, at, accounts: 1, chatOnline: 0,
      owners: [{ name: "island", sampled: at, connected: 1, held: 0, pending: 0 }] }, movement: { status: "disabled" } } });
    assert.ok(elements.owners.innerHTML.includes(status + " revision · 10"));
  }
});

test("equal-time Room reports retain their own zones and count an account once across Rooms, games and voice", () => {
  const island = room("island", [player(1, "one", "casino"), player(2, "two", "factory")]);
  const aquarium = room("aquarium", [player(1, "one", "aquarium")]);
  aquarium.state.rows[0].voice = "speaking";
  aquarium.state.speaking = 1;
  const game = report("table", { status: "open", sockets: 1 }, at, "GameHost");
  const { elements: { tiles, counts, body, head }, update, panel } = page([island, game, aquarium, room("copy:9", [])]);
  assert.match(panel("Room:aquarium"), /Room:aquarium.*build123.*>aquarium<.*>one</);
  assert.match(panel("Room:copy:9"), /Room:copy:9.*No players/);
  assert.match(panel("Room:island"), /Room:island.*>casino<.*>one<.*Lightning Factory <small>factory<.*>two</);
  assert.match(counts.innerHTML, /<b>2<\/b><span>Room accounts.*<b>3<\/b><span>Room sockets/);
  assert.match(tiles.innerHTML, /<b>1<\/b><span>in voice.*<b>1<\/b><span>game connections/);
  update([room("island", [], at - 1)]);
  assert.match(body.innerHTML, />casino</);
  assert.doesNotMatch(body.innerHTML, /sock moved/);
  update([room("island", [player(2, "two", "casino")])], ["Room:copy:9"]);
  assert.match(body.innerHTML, /sock moved.*>two</);
  assert.match(panel("Room:aquarium"), />one</);
  panel("Room:copy:9");
  assert.match(head.innerHTML, /Room:copy:9.*not listed/);
  assert.equal(body.innerHTML, "");
});

test("missing detail prevents an account total and stale detail stays visible but leaves the totals", () => {
  const { elements: { tiles, counts }, update, panel } = page([room("island", [player(1, "one", "casino")]),
    report("aquarium", { status: "live", players: 1, sockets: 1 })]);
  assert.match(panel("Room:aquarium"), /Player detail unavailable/);
  assert.match(panel("Room:island"), />one</);
  assert.match(counts.innerHTML, /<b>—<\/b><span>Room accounts/);
  assert.match(tiles.innerHTML, /<b>—<\/b><span>people connected/);
  const later = at + STALE_MS;
  update([room("aquarium", [player(2, "two", "aquarium")], later)], [], later);
  assert.match(panel("Room:island"), /stale \(live\).*Room:island.*5m\d+s ago.*>one</);
  assert.match(counts.innerHTML, /<b>1<\/b><span>Room accounts.*<b>1<\/b><span>Room sockets/);
});

test("regression: one public venue preserves all 1000 bounded player rows while other report arrays stay capped", () => {
  const name = "timechain-sphere";
  const rows = Array.from({ length: 1000 }, (_, i) => ({ ...player(i + 1, "fixture" + i, "sphere:1"), home: "island:2", linked: true, here: 7, across: 3,
    unexpected: "private value" }));
  const state = { status: "live", maxPlayers: 1000, players: 1000, sockets: 1000, rows,
    seats: { venue: name, occupied: 1000, locks: 2,
      wire: { sends: 1000, sentBytes: 5000, failed: 0, roster: 500, rosterBytes: 3000, voice: 500, voiceBytes: 2000 },
      motion: { ticks: 4, receivers: 23, bytes: 5000, rows: 230, deferred: 3, failures: 1 } } };
  const sample = report(name, state);
  assert.equal(sample.state.rows.length, 1000);
  assert.doesNotMatch(JSON.stringify(sample), /private value/);
  const { elements: { counts }, panel } = page([sample]), key = "Room:" + name;
  assert.match(panel(key), />fixture999</);
  assert.match(panel(key), /seated by island:2 · sent 7 here \+ 3 from other homes/);
  assert.equal(sample.state.rows[999].home, "island:2");
  assert.match(counts.innerHTML, /<b>1000<\/b><span>Room accounts/);
  assert.match(panel(key, "numbers"), /one Room · 2 room locks.*230 sent · 3 deferred · 1 failures/);
  assert.match(panel(key, "load"), /1000 \/ 1000/);
  assert.match(panel(key, "numbers"), /venue roster.*500 sends · 3000 B.*voice control.*500 sends · 2000 B/);
  const reduced = page([report(name, { ...state, maxPlayers: 32 })]);
  assert.match(reduced.panel(key, "numbers"), /968 over capacity/);
  assert.match(reduced.panel(key), />fixture999</);
  assert.equal(report("island:1", state).state.rows.length, 64);
  assert.equal(report(name, { ...state, maxPlayers: 1001 }).state.rows, undefined);
  rows[999].id = 1;
  assert.equal(report(name, state).state.rows, undefined);
});

test("connected accounts exclude held rows and capacity includes unexpired traveller seats", () => {
  const r = room("island", [{ ...player(1, "one", "casino"), held: true }, { ...player(2, "two", "factory"), held: false }]);
  const meter = roomMetrics(at - 1000);
  meter.incoming("chat", "🐒");
  r.state.sample = meter.report();
  r.state.seats = { connected: 1, activeBodies: 0, held: 1, reserved: 1, expired: 0, commons: 0, otherSockets: 0, occupied: 3 };
  const { elements: { tiles, counts, live }, panel } = page([r]);
  assert.match(counts.innerHTML, /<b>2<\/b><span>Room accounts/);
  assert.match(tiles.innerHTML, /<b>1<\/b><span>people connected/);
  assert.match(live.innerHTML, /1 person.*3 of 32 seats/);
  assert.match(panel("Room:island", "numbers"), /chat 1 \(4 B\)/);
  assert.match(panel("Room:island", "load"), /admission.*3 \/ 32/);
  assert.match(panel("Room:island"), />one<.*>held</);
});

test("contract: the log names a move's two Rooms, its result and the time it took", () => {
  const fields = { from: "island:1", to: "arcade", home: "island:1", result: "refused", why: "Venue draining", ms: 40 };
  const { events } = cleanReport({ cls: "Room", name: "island:1", events: [{ at, kind: "move", id: 1, login: "one", fields }] });
  assert.deepEqual(events[0].fields, fields);
  const lines = page([], [{ seq: 1, cls: "Room", name: "island:1", key: "Room:island:1", ...events[0] }]).elements;
  assert.match(Object.values(lines).map(e => e.innerHTML || "").join(""), /island:1 → arcade · refused \(Venue draining\) · 40 ms · home island:1/);
});

const words = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const keys = (html) => [...html.matchAll(/data-open="([^"]+)"/g)].map((m) => m[1]);

test("contract: what is in use is listed apart from what is quiet, and a silent object is a problem rather than either", () => {
  const gone = room("island:3", [player(3, "three", "lab")], at - STALE_MS);
  const { elements, press, update } = page([room("island:10", [player(1, "one", "outside")]), room("island:2", [player(2, "two", "outside")]), room("island:4", []), gone,
    report("keep:keep:v1", { status: "running", sockets: 2, maxSockets: 128 }, at, "GameHost"), report("poker:table-1:v1", { status: "idle", sockets: 0, maxSockets: 40 }, at, "GameHost"),
    report("audience", { status: "serving", sockets: 1, connections: 1, limits: { connections: 500 } }, at, "Audience")]);
  assert.deepEqual(keys(elements.live.innerHTML), ["Room:island:2", "Room:island:10", "GameHost:keep:keep:v1", "Audience:audience"]);
  assert.match(words(elements.live.innerHTML), /^Servers · 2 Home server 2 island:2 1 person .*Games · 1 Valhodl keep:keep:v1 2 connected of 128 places .*Chat · 1 Ooga Chat audience 1 connected/);
  assert.match(elements.tiles.innerHTML, /<b>4 \/ 7<\/b><span>active objects/);
  assert.deepEqual(keys(elements.look.innerHTML), ["Room:island:3"]);
  assert.equal(elements.quiet.innerHTML, "");
  assert.match(elements.more.innerHTML, /Show quiet objects · 2/);
  press("more", "", "");
  assert.deepEqual(keys(elements.quiet.innerHTML), ["Room:island:4", "GameHost:poker:table-1:v1"]);
  update([room("island:2", [])]);
  assert.deepEqual(keys(elements.quiet.innerHTML), ["Room:island:2", "Room:island:4", "GameHost:poker:table-1:v1"]);
});

test("contract: each object with a problem has one line, worst first, and choosing it opens that object", () => {
  const full = room("arcade", [player(1, "one", "arcade.hall")]);
  Object.assign(full.state, { players: 32, rows: Array.from({ length: 32 }, (_, i) => player(i + 1, "p" + i, "arcade.hall")) });
  full.rates = { in: 1000, out: 0 };
  const drained = room("island:2", [player(40, "x", "outside")]);
  drained.state.draining = true;
  const { elements, press, location } = page([drained, full, room("island:1", [player(41, "y", "outside")]), report("edge", { status: "edge" }, at, "Worker")],
    [{ id: 1, key: "Worker:edge", kind: "limited", login: "", at: at - 1000, fields: { which: "voice" } }]);
  assert.deepEqual(keys(elements.look.innerHTML), ["Room:arcade", "Worker:edge", "Room:island:2"]);
  assert.match(words(elements.look.innerHTML), /^Ooga Arcade Seats: 32 of 32 seats taken · Load: estimated CPU at 167% .* full Worker edge .*1 refusal in the last hour refused Home server 2 Draining/);
  assert.match(elements.head.innerHTML, /Ooga Arcade/, "the worst opens by itself");
  press("look", "data-open", "Room:island:2");
  assert.match(elements.head.innerHTML, /Home server 2.*takes no new arrivals/);
  assert.equal(location.hash, "#Room:island:2");
  assert.equal(page([room("island:1", [player(41, "y", "outside")])]).elements.look.innerHTML, '<div class="empty">Nothing needs a look.</div>');
});

test("contract: a chosen object and tab stay through updates, a reload and the object's removal", () => {
  const one = (now) => room("island:1", [player(1, "one", "outside")], now), two = (now) => room("island:2", [player(2, "two", "outside")], now);
  const p = page([one(), two()], [{ id: 1, key: "Room:island:2", kind: "join", login: "two", at: at - 5, fields: {} }, { id: 2, key: "Room:island:1", kind: "join", login: "one", at: at - 4, fields: {} }]);
  assert.match(p.elements.head.innerHTML, /Room:island:1/);
  assert.match(p.panel("Room:island:2", "log"), /join.*two/);
  assert.doesNotMatch(p.elements.body.innerHTML, /one/);
  p.update([one(at + 1000), two(at + 1000)], [], at + 1000);
  assert.match(p.elements.head.innerHTML, /Room:island:2/);
  assert.match(p.elements.body.innerHTML, /class="log"/);
  p.update([], ["Room:island:2"], at + 2000);
  assert.match(p.elements.head.innerHTML, /Room:island:2.*not listed/);
  assert.match(page([one(), two()], [], "#Room:island:2").elements.head.innerHTML, /Room:island:2/);
  assert.match(page([one(), two()], [], '#"><img src=x>').elements.head.innerHTML, /Room:island:1/);
});

test("rule: names from players are text on the page", () => {
  const bad = '"><img src=x>', p = page([room("island:1", [{ ...player(1, bad, bad), voice: bad, home: bad }])], [{ id: 1, key: "Room:island:1", kind: "leave", login: bad, at, fields: { reason: bad } }]);
  for (const tab of ["players", "load", "numbers", "log"]) {
    p.panel("Room:island:1", tab);
    for (const { innerHTML } of Object.values(p.elements)) assert.doesNotMatch(innerHTML || "", /<img/);
  }
});
