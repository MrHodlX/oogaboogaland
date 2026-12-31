// The page at /topology, driven through its own feed handlers with the Inspector's wire rows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { PAGE as INSPECT_PAGE } from "../src/inspect-page.js";
import { TOPOLOGY_PAGE } from "../src/topology-page.js";
import { absorb, cleanReport, LIMITS, STALE_MS } from "../src/inspector-logic.js";

const START = 1800000000000;
const player = (id, home, more = {}) => ({ id, login: "ooga" + id, zone: "byzantine-keep", place: "byzantine-keep", held: false, body: "body" + id,
  since: START - 60000, heard: START, voice: "off", home: "island:" + home, linked: true, here: 0, across: 0, ...more });
const report = (cls, name, state, at) => absorb(null, cleanReport({ cls, name, at, version: "build", state }), at).row;
const room = (name, rows, at = START, more = {}) => report("Room", name, { status: rows.length ? "live" : "empty", players: rows.length, maxPlayers: 32, sockets: rows.length, rows, ...more }, at);
const line = (id, kind, who, at, fields, key = "Room:island:1") => ({ id, kind, player: who, login: who ? "ooga" + who : "", at, fields, key });
const words = html => html.replace(/<br>/g, " | ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function page(objects, events = []) {
  let socket, clock = START;
  const elements = {};
  const element = () => ({ value: "", innerHTML: "", listeners: {}, querySelectorAll: () => [], querySelector: () => null, contains: () => false,
    addEventListener(k, fn) { this.listeners[k] = fn; } });
  const document = { activeElement: null, documentElement: { getAttribute: () => null, removeAttribute() {} }, getElementById: id => elements[id] ||= element() };
  const script = [...TOPOLOGY_PAGE.matchAll(/<script [^>]+>([\s\S]*?)<\/script>/g)].at(-1)[1];
  runInNewContext(script, { document, location: {}, WebSocket: class { constructor() { socket = this; } }, setInterval() {}, addEventListener() {},
    Date: class extends Date { static now() { return clock; } } });
  const send = msg => socket.onmessage({ data: JSON.stringify({ now: clock, events: [], ...msg }) });
  send({ t: "snapshot", objects, events, limits: LIMITS });
  return { elements, text: id => words(elements[id].innerHTML),
    focus(id) { document.activeElement = elements[id]; },
    choose(id) { elements.player.value = String(id); elements.player.listeners.change(); },
    update(at, upsert = [], lines = [], remove = []) { clock = at; send({ t: "update", upsert, remove, events: lines }); } };
}

test("contract: a player the link does not deliver is named, once every server has reported since the crowd changed", () => {
  const crowd = (at, across) => [room("island:1", [player(1, 1, { across: 2 }), player(2, 1, { across })], at),
    room("island:2", [player(3, 2, { across: 2 }), player(4, 2, { across: 2 })], at)];
  const p = page(crowd(START, 1));
  assert.match(p.text("places"), /Valhodl 4 players on Home server 1 \(2\), Home server 2 \(2\) Checking/);
  // Time alone proves nothing: this Room has not spoken since.
  p.update(START + 20000);
  assert.match(p.text("places"), /Checking/);
  p.update(START + 21000, crowd(START + 21000, 1));
  assert.match(p.text("places"), /ooga2 on Home server 1 is sent 1 of 2 from other home servers 1 missing someone/);
  assert.match(p.text("tiles"), /4 players 2 servers with players 1 missing someone/);
  p.update(START + 22000, crowd(START + 22000, 2));
  assert.match(p.text("places"), /All linked/);
  // Someone new starts the wait again.
  const [one, two] = crowd(START + 23000, 2);
  p.update(START + 23000, [one, two, room("island:3", [player(5, 3, { across: 4 })], START + 23000)]);
  assert.match(p.text("places"), /5 players.*Checking/);
  // So does one player in another's place, though the old report's count is the right number.
  const pair = (at, other) => [room("island:1", [player(1, 1, { across: 1 })], at), room("island:2", [player(other, 2, { across: 1 })], at)];
  const q = page(pair(START, 2));
  q.update(START + 6000, pair(START + 6000, 2));
  assert.match(q.text("places"), /All linked/);
  q.update(START + 7000, [pair(START + 7000, 3)[1]]);
  assert.match(q.text("places"), /Checking/);
  q.update(START + 13000, pair(START + 13000, 3));
  assert.match(q.text("places"), /All linked/);
  assert.match(page([room("island:1", [], START, { players: 1 })]).text("places"), /Waiting for the servers/);
});

test("regression: neither page's script names a global the browser's window keeps read-only", () => {
  // Assigning one throws in strict mode, which stopped both pages before they connected. Node has no window to throw.
  const kept = ["caches", "clientInformation", "closed", "cookieStore", "credentialless", "crossOriginIsolated", "crypto", "customElements", "document",
    "documentPictureInPicture", "fence", "history", "indexedDB", "isSecureContext", "launchQueue", "localStorage", "location", "navigation", "navigator",
    "originAgentCluster", "sessionStorage", "sharedStorage", "speechSynthesis", "styleMedia", "top", "trustedTypes", "window"];
  for (const html of [INSPECT_PAGE, TOPOLOGY_PAGE]) {
    const script = [...html.matchAll(/<script [^>]+>([\s\S]*?)<\/script>/g)].at(-1)[1];
    const names = [...script.matchAll(/^(?:var|let|const|function) .*$/gm)].flatMap(([l]) => [...l.matchAll(/(?:^(?:var|let|const|function)|,) ([\w$]+)(?= ?[=(,;])/g)].map(m => m[1]));
    assert.ok(names.includes("socket") && names.includes("pinger") && names.includes("onLost") && names.includes("render"));
    assert.deepEqual(names.filter(n => kept.includes(n)), []);
  }
});

test("rule: a line leaves an open page a day after its event, and one sent twice counts once", () => {
  const DAY = 86400000, move = line(2, "move", 1, START - 1000, { from: "island:1", to: "arcade", home: "island:1", result: "arrived", ms: 40 });
  const p = page([], [line(1, "join", 1, START - 2000, {}), move]);
  p.choose(1);
  p.update(START, [], [move]);
  assert.match(p.text("tiles"), /1 moves, last hour/);
  assert.match(p.elements.player.innerHTML, /ooga1/);
  // The list still has the keyboard: what has expired goes all the same.
  p.focus("player");
  p.update(START + DAY);
  assert.doesNotMatch(p.elements.player.innerHTML, /ooga1/);
  assert.match(p.text("journey"), /No lines kept/);
});

test("rule: the check leaves out whoever is held, elsewhere, off the link, without an Ooga or between scenes", () => {
  const at = START + 60000, rows = t => [
    room("island:1", [player(1, 1), player(2, 1, { zone: "none", place: "none" })], t),
    room("island:2", [player(3, 2, { held: true }), player(4, 2, { body: null }), player(5, 2, { zone: "lab", place: "lab" }), player(6, 2, { zone: "none", place: "none" })], t)];
  const p = page(rows(START));
  p.update(at, rows(at));
  assert.match(p.text("places"), /Valhodl 1 player on Home server 1 \(1\) One server EntropyLab 1 player on Home server 2 \(1\) One server/);
  assert.doesNotMatch(p.text("places"), /Between|missing/);
  // In one place on a server the link does not reach: said, and not counted as missing.
  p.update(at, [room("island-hq", [player(7, 1, { zone: "hq", place: "outside", linked: false })], at), room("island:2", [player(5, 2, { zone: "outside", place: "outside" })], at)]);
  assert.match(p.text("places"), /The Island 2 players.*Not on the link: ooga7 \(HQ\) Not all linked/);
  assert.match(p.text("tiles"), /0 missing someone/);
});

test("contract: the map puts an account once, on the server it reached last, under the place it stands in", () => {
  const p = page([room("island:1", [player(1, 1), player(2, 1, { held: true })]), room("island:10", []), room("island:2", []), room("island", []), room("island-props", []),
    room("arcade", [player(1, 1, { zone: "arcade.hall", place: "arcade.hall", linked: false, since: START - 10 })]),
    report("GameHost", "keep:keep:v1", { status: "running", sockets: 3, maxSockets: 128, running: true }, START)]);
  const map = p.text("nodes");
  assert.match(map, /^Venues Ooga Arcade 1 of 32 seats arcade\.hall · 1 ooga1 Home servers Home server 1 2 of 32 seats Valhodl · 1 ooga2 \(held\) Home server 2 Home server 10 Shared servers Shared island services Loose objects server Game servers keep:keep:v1 3 connections of 128 · running$/);
  assert.equal(map.match(/ooga1 /g).length, 1);
  // Back home, before the arcade has said they left.
  p.update(START + 1, [room("island:1", [player(1, 1, { since: START }), player(2, 1, { held: true })], START + 1)]);
  assert.match(p.text("nodes"), /Home server 1 2 of 32 seats Valhodl · 2 ooga1 ooga2 \(held\)/);
  p.update(START + 1, [], [], ["Room:arcade", "Room:island:10"]);
  assert.match(p.text("nodes"), /^Home servers Home server 1 .*ooga1/);
  assert.doesNotMatch(p.text("nodes"), /server 10/);
});

test("contract: a journey is one player's lines in order, told by account through a rename, ending where they are", () => {
  const move = { from: "island:1", to: "arcade", home: "island:1", result: "arrived", ms: 40 };
  const p = page([room("arcade", [player(1, 1, { login: "renamed", zone: "arcade.hall", place: "arcade.hall", linked: false })])], [
    line(1, "join", 1, START - 9000, { replaced: false }), line(2, "join", 2, START - 8000, {}),
    line(4, "move", 1, START - 3000, move, "Room:arcade"), line(3, "zone", 1, START - 6000, { from: "outside", to: "bifrost" }),
    line(5, "visible", 1, START - 2000, { visible: false }, "Room:arcade")]);
  assert.match(p.text("journey"), /Choose a player/);
  assert.match(p.elements.player.innerHTML, /<option value="2">ooga2 \(gone\)<\/option><option value="1">renamed<\/option>/);
  p.choose(1);
  const told = p.text("journey");
  assert.match(told, /join Home server 1 .*zone Home server 1 · outside → bifrost · 3s later .*move Ooga Arcade · island:1 → arcade · arrived · 40 ms · home island:1 · 3s later now here Ooga Arcade · arcade\.hall · seated by Home server 1$/);
  assert.doesNotMatch(told, /ooga2|tab/);
});

test("regression: the original Room is a home server while players are on it, and shared services once they have gone", () => {
  const alone = page([room("island", [player(1, 1, { home: null, linked: false })])], [
    line(1, "move", 2, START - 1000, { from: "unknown", to: "admission", result: "full" }, "Worker:edge")]);
  assert.match(alone.text("nodes"), /^Home servers Home server 1 of 32 seats Valhodl · 1 ooga1$/);
  assert.match(alone.text("health"), /ooga2 · unknown → Site admission/);
  // Draining: the numbered homes are up and one player is still on the original.
  const p = page([room("island", [player(1, 1, { home: null, linked: false })]), room("island:1", [player(2, 1)])]);
  assert.match(p.text("nodes"), /^Home servers Home server 1 of 32 seats .*Home server 1 1 of 32 seats/);
  assert.doesNotMatch(p.text("nodes"), /Shared/);
  p.update(START + 1, [room("island", [], START + 1)]);
  assert.match(p.text("nodes"), /Shared servers Shared island services$/);
});

test("contract: failed and slow moves, held seats, silent servers and missing detail are listed, and a sound site is not", () => {
  const ok = { from: "island:1", to: "arcade", home: "island:1", result: "arrived", ms: 40 };
  const sound = page([room("island:1", [player(1, 1)])], [line(1, "move", 1, START - 1000, ok)]);
  assert.equal(sound.text("health"), "Nothing in the last hour.");
  const p = page([room("island:1", [player(1, 1, { held: true, heard: START - 4000 })]), room("island:2", [player(2, 2)], START - STALE_MS),
    room("island:3", [player(3, 3)], START, { players: 2 }), room("arcade", [], START, { draining: true, relay: { ready: false }, crossing: { failed: 1, conflicts: 2 } })], [
    line(1, "move", 1, START - 1000, { ...ok, result: "failed", why: "TypeError" }), line(2, "move", 2, START - 1000, { ...ok, ms: 4500 }),
    line(3, "move", 3, START - 1000, ok), line(4, "move", 3, START - 3700000, { ...ok, result: "refused" })]);
  const said = p.text("health");
  for (const part of [/Move failed ooga1 · Home server 1 → Ooga Arcade · TypeError · 40 ms/, /Slow move ooga2 .* 4500 ms/, /Held seat ooga1 on Home server 1 · last heard 4s ago/,
    /No word Home server 2 · last reported 5m00s ago/, /No detail Home server 3 named 1 of its 2 players/, /Site roster Ooga Arcade/, /Arrivals Ooga Arcade · 1 error, 2 conflicts/, /Draining Ooga Arcade/])
    assert.match(said, part);
  assert.doesNotMatch(said, /ooga3/);
  assert.match(p.text("tiles"), /— players .*— missing someone 3 moves, last hour 1 failed moves/);
});

test("rule: names from players and servers are text on the page", () => {
  const bad = '"><img src=x>', p = page([room("island:1", [player(1, 1, { login: bad, zone: bad, place: bad })])], [line(1, "leave", 1, START, { reason: bad })]);
  p.choose(1);
  for (const { innerHTML } of Object.values(p.elements)) assert.doesNotMatch(innerHTML || "", /<img/);
});
