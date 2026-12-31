// The page at /topology (inspect.js serves it, as it does /inspect, to the accounts INSPECTOR_IDS names): how the
// Durable Objects hold the players between them. A map of the home servers, venues and game servers with who is on
// each, and moves drawn as they happen; whether everyone in a place is being sent everyone else there; one player's
// journey; and what looks wrong. It reads the Inspector's own feed and asks for nothing more, so all it knows is what
// each object last said of itself. The rows' `place` is the Room's word for who is seen together (`sightOf`,
// protocol.js), so the rule is not repeated here.
import { SCRIPT, STYLE, THEME, THEME_BOOT } from "./inspect-shell.js";

export const TOPOLOGY_PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Topology</title>
<script nonce="__NONCE__">
${THEME_BOOT}</script>
<style nonce="__NONCE__">
${STYLE}
h2 + .sample { margin-top: 0; }
.map { position: relative; display: grid; gap: 44px; }
.map svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
#wires path { fill: none; stroke: var(--accent); opacity: .45; }
#movers { z-index: 2; }
#movers circle { fill: var(--accent); }
#movers text { fill: var(--ink); stroke: var(--bg); stroke-width: 4px; paint-order: stroke; font: 600 12px var(--mono); }
.tier { position: relative; display: flex; flex-wrap: wrap; gap: 14px; justify-content: center; align-items: flex-start; }
.tier h3 { flex-basis: 100%; margin: 0; font-size: 13px; color: var(--soft); text-align: center; font-weight: 600; }
.node { background-color: var(--card); background-image: var(--card-img); box-shadow: var(--shadow-card); border-radius: 14px; padding: 10px 14px; min-width: 150px; max-width: min(100%, 380px); }
.node.stale { box-shadow: 0 0 0 1.5px var(--warn); }
.node.idle { min-width: 0; padding: 5px 12px; color: var(--soft); }
.node h4 { margin: 0; font-size: 14px; overflow-wrap: anywhere; }
.node.idle h4 { font-weight: 500; font-size: 13px; }
.node .meta { color: var(--soft); font-size: 12px; }
.node .in { margin-top: 8px; font-size: 12px; color: var(--soft); }
.chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 3px; }
.chip { font: 600 12px var(--mono); padding: 4px 9px; border: 0; border-radius: 999px; background: var(--accent-soft); color: var(--ink); cursor: pointer; overflow-wrap: anywhere; }
.chip:hover { box-shadow: 0 0 0 1.5px var(--accent); }
.chip.held { background: var(--warnbg); color: var(--warn); }
.chip[aria-pressed="true"] { background: var(--accent-text); color: var(--on-ink); }
.link { border-radius: 999px; padding: 7px 18px; background: var(--accent-soft); color: var(--accent-text); font-weight: 600; font-size: 13px; text-align: center; }
.list { background-color: var(--card); background-image: var(--card-img); box-shadow: var(--shadow-card); border-radius: 16px; overflow: hidden; }
.item { padding: 10px 16px; border-bottom: 1px solid var(--line); display: grid; grid-template-columns: minmax(130px, 200px) 1fr auto; gap: 4px 14px; align-items: start; }
.item:last-child { border-bottom: 0; }
.item b { overflow-wrap: anywhere; } .item .meta { color: var(--soft); font-size: 13px; overflow-wrap: anywhere; }
select { font: inherit; padding: 7px 14px; border-radius: 999px; border: 0; box-shadow: var(--shadow-pill); background: var(--field); color: var(--ink); max-width: 100%; }
@media (max-width: 560px) { .item { grid-template-columns: 1fr auto; } .item .meta { grid-column: 1 / -1; grid-row: 2; } }
</style>
</head>
<body>
<main>
  <header><div class="head"><h1>Topology · Ooga Booga Land</h1><span id="feed" class="pill mute">Connecting</span></div>
    <div class="head"><a href="/inspect">Object Inspector</a>${THEME}</div></header>
  <section class="tiles" id="tiles"></section>
  <h2>Servers and players</h2>
  <p class="sample">Every signed-in player is seated by one home server. Venues are one server each, and the lines to them show who seated their players. The movement link joins the home servers, so players on different ones see each other. Choose a player to follow them.</p>
  <section class="map" id="map"><svg id="wires" aria-hidden="true"></svg><div id="nodes" class="map"></div><svg id="movers" aria-hidden="true"></svg></section>
  <h2>Who is missing someone</h2>
  <p class="sample">For each place, whether every player on the movement link is being sent every other linked player there from the other home servers. A change is judged once each server has reported again after it.</p>
  <section class="list" id="places"></section>
  <h2>One player's journey</h2>
  <div class="controls"><label>Player <select id="player"></select></label></div>
  <section class="log" id="journey"></section>
  <h2>Needs a look</h2>
  <section class="list" id="health"></section>
  <p class="note">This is what each object last said of itself, not Cloudflare's view. Objects report every second while this page is open and players are active, and less often when nothing happens. The map shows how many are connected to a game server, not who; a journey shows who joined and left one. The movement link's own objects do not report here. The log behind journeys and moves holds the last 500 lines for at most 24 hours, so a busy hour can push older ones out. A place shows only whether players are sent to each other, not whether their pages drew them.</p>
</main>
<script nonce="__NONCE__">
"use strict";
${SCRIPT}
var SETTLE_MS = 5000, SLOW_MS = 3000, HOUR = 3600000, MOVE_MS = 1400;
var chosen = 0, crowds = new Map(), listed = [];
var placeOf = function (s) { return s.place || s.zone; };
// One each for every home: neither a home nor a place.
var isShared = function (name) { return name === "island-props" || name === "island" && islandShared(); };
var isHome = function (name) { return /^island(:\d+)?$/.test(name) && !isShared(name); };
var item = function (title, text, end) { return '<div class="item"><b>' + esc(title) + '</b><span class="meta">' + text + "</span>" + end + "</div>"; };

// Every account once, on the Room it reached last: two Rooms can both list a player as they cross.
function gather(t) {
  var rooms = [], games = [], people = new Map(), partial = [];
  Array.from(S.objects.values()).sort(function (a, b) { return a.key.localeCompare(b.key, "en", { numeric: true }); }).forEach(function (row) {
    if (row.cls === "GameHost") games.push(row);
    if (row.cls !== "Room") return;
    rooms.push(row);
    var st = row.state;
    if (stale(row, t) || !st || !st.players) return;
    if (!st.rows || st.rows.length !== st.players) partial.push(row);
    (st.rows || []).forEach(function (s) {
      var had = people.get(s.id);
      if (!had || had.s.since < s.since) people.set(s.id, { s: s, room: row });
    });
  });
  return { rooms: rooms, games: games, people: people, partial: partial };
}

function chip(p) {
  var s = p.s;
  return '<button type="button" class="chip' + (s.held ? " held" : "") + '" data-player="' + s.id + '" data-focus="chip:' + s.id + '" aria-pressed="' + (s.id === chosen) + '">'
    + esc(s.login) + (s.held ? " (held)" : "") + "</button>";
}
function node(row, t, on) {
  var st = row.state || {}, old = stale(row, t), places = new Map(), html = "";
  on.forEach(function (p) { var k = placeOf(p.s); if (!places.has(k)) places.set(k, []); places.get(k).push(p); });
  var count = st.players || 0;
  if (!count && !old) return '<article class="node idle" data-node="' + esc(row.key) + '"><h4>' + esc(serverName(row.name)) + "</h4></article>";
  Array.from(places.keys()).sort().forEach(function (k) {
    var list = places.get(k).sort(function (a, b) { return a.s.login < b.s.login ? -1 : 1; });
    html += '<div class="in">' + esc(named(PLACES, k)) + " · " + list.length + '<div class="chips">' + list.map(chip).join("") + "</div></div>";
  });
  return '<article class="node' + (old ? " stale" : "") + '" data-node="' + esc(row.key) + '"><h4>' + esc(serverName(row.name)) + "</h4>"
    + '<div class="meta">' + count + " of " + num(st.maxPlayers) + " seats" + (st.draining ? " · draining" : "") + (old ? " · stale" : "") + "</div>" + html + "</article>";
}
function gameNode(row, t) {
  var st = row.state || {}, idle = !st.sockets && !stale(row, t);
  return '<article class="node' + (idle ? " idle" : "") + (stale(row, t) ? " stale" : "") + '" data-node="' + esc(row.key) + '"><h4>' + esc(row.name) + "</h4>"
    + (idle ? "" : '<div class="meta">' + many(st.sockets || 0, "connection") + " of " + num(st.maxSockets) + (st.running ? " · running" : "") + "</div>") + "</article>";
}
function tier(title, html) { return html ? '<section class="tier"><h3>' + title + "</h3>" + html + "</section>" : ""; }

// The lines of the map, as pairs of nodes and how many players each stands for.
function wiresOf(g) {
  var seats = new Map(), linked = new Map();
  g.people.forEach(function (p) {
    var at = p.room.key;
    if (p.s.linked && !p.s.held) linked.set(at, (linked.get(at) || 0) + 1);
    if (!isHome(p.room.name) && p.s.home) { var k = "Room:" + p.s.home + " " + at; seats.set(k, (seats.get(k) || 0) + 1); }
  });
  var out = [];
  seats.forEach(function (n, k) { var ends = k.split(" "); out.push([ends[0], ends[1], n]); });
  linked.forEach(function (n, k) { out.push([k, "link", n]); });
  return { list: out, linked: linked };
}
function renderMap(g, t) {
  var on = new Map(), venues = "", homes = "", shared = "", games = "", total = 0;
  g.people.forEach(function (p) { if (!on.has(p.room.key)) on.set(p.room.key, []); on.get(p.room.key).push(p); });
  g.rooms.forEach(function (row) {
    var html = node(row, t, on.get(row.key) || []);
    if (isHome(row.name)) homes += html; else if (isShared(row.name)) shared += html; else venues += html;
  });
  g.games.forEach(function (row) { games += gameNode(row, t); });
  var w = wiresOf(g);
  w.linked.forEach(function (n) { total += n; });
  var link = w.linked.size ? '<section class="tier"><div class="link" data-node="link">Movement link · ' + many(total, "player") + " on " + many(w.linked.size, "home server") + "</div></section>" : "";
  if (put("nodes", tier("Venues", venues) + tier("Home servers", homes) + link + tier("Shared servers", shared) + tier("Game servers", games)
    || '<div class="empty">No server has reported yet.</div>')) S.wires = null;
  var sign = JSON.stringify(w.list);
  if (S.wires !== sign) { S.wires = sign; S.pairs = w.list; drawWires(); }
}
// Where a node stands in the map, or null for one that is not on it.
function spot(key) {
  var el = $("nodes").querySelector('[data-node="' + key + '"]');
  if (!el) return null;
  var a = el.getBoundingClientRect(), b = $("map").getBoundingClientRect();
  return { x: a.left - b.left + a.width / 2, top: a.top - b.top, bottom: a.bottom - b.top, y: a.top - b.top + a.height / 2 };
}
function drawWires() {
  var html = "";
  (S.pairs || []).forEach(function (w) {
    var a = spot(w[0]), b = spot(w[1]);
    if (!a || !b) return;
    var down = b.y > a.y, y1 = down ? a.bottom : a.top, y2 = down ? b.top : b.bottom, mid = (y1 + y2) / 2;
    html += '<path stroke-width="' + Math.min(10, 1.5 + w[2] / 2) + '" d="M' + a.x + " " + y1 + "C" + a.x + " " + mid + " " + b.x + " " + mid + " " + b.x + " " + y2 + '"/>';
  });
  $("wires").innerHTML = html;
}
// A player who has just crossed, drawn from the old server to the new one. Left out for whoever asked for less motion.
function drawMove(e) {
  var f = e.fields || {}, a = spot("Room:" + f.from), b = spot("Room:" + f.to);
  if (!a || !b || f.result !== "arrived" || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var g = document.createElementNS("http://www.w3.org/2000/svg", "g"), start = performance.now();
  g.innerHTML = '<circle r="6"/><text x="10" y="4">' + esc(e.login) + "</text>";
  $("movers").appendChild(g);
  requestAnimationFrame(function step(at) {
    var k = Math.min(1, Math.max(0, (at - start) / MOVE_MS)), s = k * k * (3 - 2 * k);
    g.setAttribute("transform", "translate(" + (a.x + (b.x - a.x) * s) + " " + (a.y + (b.y - a.y) * s) + ")");
    if (k < 1) requestAnimationFrame(step); else g.remove();
  });
}

// Whether each place's players are sent to each other. Only the link's own count can be short: what one Room shows its
// own players is worked out from the same rule, not measured. A report from before the crowd last changed says nothing
// about it, and the link needs a moment, so a player is judged from a report SETTLE_MS newer than that change.
function checkPlaces(g, t) {
  var places = new Map(), out = [];
  g.people.forEach(function (p) {
    var k = placeOf(p.s);
    if (!p.s.body || p.s.held || k === "none" || k === "scene-transition") return;
    if (!places.has(k)) places.set(k, []);
    places.get(k).push(p);
  });
  crowds.forEach(function (v, k) { if (!places.has(k)) crowds.delete(k); });
  places.forEach(function (list, k) {
    var sign = list.map(function (p) { return p.s.id + "@" + p.room.name + (p.s.linked ? "+" : ""); }).sort().join(), was = crowds.get(k);
    if (!was || was.sign !== sign) crowds.set(k, was = { sign: sign, at: t });
    var linked = list.filter(function (p) { return p.s.linked; }), servers = new Map(), short = [], waiting = 0;
    list.forEach(function (p) { servers.set(p.room.name, (servers.get(p.room.name) || 0) + 1); });
    linked.forEach(function (p) {
      var due = linked.filter(function (q) { return q.room !== p.room; }).length;
      if (!due) return;
      // Freshness first: a report from before one player replaced another can hold the right count of the wrong people.
      if ((p.room.sampled || p.room.lastSeen) < was.at + SETTLE_MS) waiting++;
      else if (p.s.across < due) short.push({ p: p, due: due });
    });
    out.push({ place: k, list: list, servers: servers, short: short, waiting: waiting,
      apart: servers.size > 1 ? list.filter(function (p) { return !p.s.linked; }) : [] });
  });
  return out.sort(function (a, b) { return b.short.length - a.short.length || b.list.length - a.list.length || (a.place < b.place ? -1 : 1); });
}
function renderPlaces(checks, partial) {
  put("places", checks.map(function (c) {
    var text = many(c.list.length, "player") + " on " + Array.from(c.servers).map(function (s) { return serverName(s[0]) + " (" + s[1] + ")"; }).join(", ");
    text = esc(text);
    c.short.forEach(function (x) { text += "<br>" + esc(x.p.s.login + " on " + serverName(x.p.room.name) + " is sent " + x.p.s.across + " of " + x.due + " from other home servers"); });
    if (c.apart.length) text += "<br>" + esc("Not on the link: " + c.apart.map(function (p) { return p.s.login + " (" + serverName(p.room.name) + ")"; }).join(", "));
    var end = c.short.length ? pill("bad", c.short.length + " missing someone") : c.waiting ? pill("mute", "Checking") : c.apart.length ? pill("warn", "Not all linked")
      : pill("ok", c.servers.size > 1 ? "All linked" : "One server");
    return item(named(PLACES, c.place), text, end);
  }).join("") || '<div class="empty">' + (partial ? "Waiting for the servers to name their players." : "Nobody is driving an Ooga anywhere right now.") + "</div>");
}

function renderPlayers(g) {
  var known = new Map();
  S.events.forEach(function (e) { if (e.player && e.login) known.set(e.player, e.login); });
  g.people.forEach(function (p) { known.set(p.s.id, p.s.login); });
  // An open list stays as it is until it is closed, unless someone on it has left the log.
  if (document.activeElement === $("player") && listed.every(function (id) { return known.has(id); })) return;
  listed = Array.from(known.keys());
  put("player", '<option value="0">Choose a player</option>' + Array.from(known).sort(function (a, b) { return a[1].toLowerCase() < b[1].toLowerCase() ? -1 : 1; })
    .map(function (k) { return '<option value="' + k[0] + '">' + esc(k[1]) + (g.people.has(k[0]) ? "" : " (gone)") + "</option>"; }).join(""));
  $("player").value = String(chosen);
}
var STEPS = { join: 1, move: 1, zone: 1, hold: 1, resume: 1, back: 1, leave: 1, full: 1, kick: 1, error: 1 };
function renderJourney(g) {
  if (!chosen) { put("journey", '<div class="empty">Choose a player here or on the map.</div>'); return; }
  var here = g.people.get(chosen), last = 0, html = "";
  S.events.filter(function (e) { return e.player === chosen && STEPS[e.kind]; }).sort(function (a, b) { return a.at - b.at || a.id - b.id; }).forEach(function (e) {
    // The page's title already names them, so the line is told without the login.
    var d = describe(Object.assign({}, e, { login: "" })), name = e.key.slice(e.key.indexOf(":") + 1), room = e.key.indexOf("Room:") === 0;
    html += '<div class="line ' + d[0] + '"><span class="when">' + clock(e.at) + '</span><span class="k">' + esc(d[1]) + '</span><span class="text">'
      + esc((room ? serverName(name) : name) + (d[2] ? " · " + d[2].replace(/^ · /, "") : "") + (last ? " · " + dur(e.at - last) + " later" : "")) + "</span></div>";
    last = e.at;
  });
  if (here) html += '<div class="line back"><span class="when">now</span><span class="k">here</span><span class="text">' + esc(serverName(here.room.name) + " · " + named(PLACES, placeOf(here.s))
    + (here.s.zone === placeOf(here.s) ? "" : " (" + here.s.zone + ")") + (here.s.home && here.s.home !== here.room.name ? " · seated by " + serverName(here.s.home) : "") + (here.s.held ? " · held for their page" : "")) + "</span></div>";
  put("journey", html || '<div class="empty">No lines kept for this player.</div>');
}

function renderHealth(g, t, moves) {
  var list = [];
  moves.forEach(function (e) {
    var f = e.fields || {}, bad = f.result !== "arrived" && f.result !== "replaced";
    if (!bad && !(f.ms >= SLOW_MS)) return;
    list.push(item(bad ? "Move " + f.result : "Slow move", esc(e.login + " · " + serverName(String(f.from)) + " → " + serverName(String(f.to)) + (f.why ? " · " + f.why : "") + (f.ms >= 0 ? " · " + f.ms + " ms" : "") + " · " + clock(e.at)), pill(bad ? "bad" : "warn", f.result)));
  });
  // The newest dozen: the log at /inspect has the rest.
  var hidden = list.length - 12;
  list = list.reverse().slice(0, 12);
  if (hidden > 0) list.push(item("More moves", hidden + " older in the last hour", ""));
  g.people.forEach(function (p) {
    if (p.s.held) list.push(item("Held seat", esc(p.s.login + " on " + serverName(p.room.name) + " · last heard " + dur(t - p.s.heard) + " ago"), pill("warn", "held")));
  });
  g.rooms.concat(g.games).forEach(function (row) {
    var name = row.cls === "Room" ? serverName(row.name) : row.name;
    problemsOf(row, t).forEach(function (p) { list.push(item(p.title, esc(name + (/^(last|\d)/.test(p.text) ? " · " : " ") + p.text), pill(p.cls, p.word))); });
  });
  put("health", list.join("") || '<div class="empty">Nothing in the last hour.</div>');
}

function render() {
  expire();
  var t = now(), g = gather(t), checks = checkPlaces(g, t);
  var moves = S.events.filter(function (e) { return e.kind === "move" && e.at > t - HOUR; });
  var busy = g.rooms.filter(function (r) { return !stale(r, t) && r.state && r.state.players; }).length, missing = 0, waiting = 0;
  checks.forEach(function (c) { missing += c.short.length; waiting += c.waiting; });
  var unknown = !g.rooms.length || g.partial.length;
  put("tiles", [["players", unknown ? "—" : g.people.size], ["servers with players", g.rooms.length ? busy : "—"], ["missing someone", unknown ? "—" : missing || (waiting ? "…" : 0)],
    ["moves, last hour", moves.length], ["failed moves, last hour", moves.filter(function (e) { var r = (e.fields || {}).result; return r !== "arrived" && r !== "replaced"; }).length]]
    .map(function (x) { return '<div class="tile"><b>' + esc(x[1]) + "</b><span>" + esc(x[0]) + "</span></div>"; }).join(""));
  renderMap(g, t); renderPlaces(checks, g.partial.length); renderPlayers(g); renderJourney(g); renderHealth(g, t, moves);
}
function apply(msg) {
  S.offset = msg.now - Date.now();
  if (msg.t !== "snapshot" && msg.t !== "update") return;
  if (msg.t === "snapshot") crowds.clear();
  var lines = merge(msg);
  render();
  lines.forEach(function (e) { if (e.kind === "move") drawMove(e); });
}
function follow(id) { chosen = id; $("player").value = String(id); render(); }
$("map").addEventListener("click", function (ev) { var b = ev.target.closest("[data-player]"); if (b) follow(Number(b.getAttribute("data-player"))); });
$("player").addEventListener("change", function () { follow(Number($("player").value)); });
addEventListener("resize", drawWires);
setInterval(function () { if (!document.hidden) render(); }, 1000);
render();
connect();
</script>
</body>
</html>
`;
