// What the Inspector's two pages share (inspect-page.js at /inspect, topology-page.js at /topology): the palette and the
// parts both draw, the appearance switch, the feed at /api/inspect/ws with its rows and log in `S`, an object's plain
// name, what counts as active or as a problem, and the wording of a log line. Text for a page's own nonced style and
// script. A page defines `apply(msg)`, may set `onLost`, and calls `connect()`.
import { STALE_MS } from "./inspector-logic.js";

export const THEME_BOOT = String.raw`// The appearance this browser chose (System, Light or Dark; localStorage ooga-theme, which the World Map at /map
// shares), on <html> before the page draws. No attribute follows the system.
try { var chosen = localStorage.getItem("ooga-theme"); if (chosen === "light" || chosen === "dark") document.documentElement.setAttribute("data-theme", chosen); } catch (e) {}
`;

export const THEME = String.raw`<div class="theme" id="theme" role="radiogroup" aria-label="Appearance"><button type="button" role="radio" data-choice="system">System</button><button type="button" role="radio" data-choice="light">Light</button><button type="button" role="radio" data-choice="dark">Dark</button></div>`;

export const STYLE = String.raw`/* The Hum app's palette, light and dark: sand and cream with navy ink and one blue, or neutral greys. */
:root { color-scheme: light; --card-img: none;
  --bg: light-dark(#ede5d8, #1f1f1f); --grid: light-dark(color-mix(in srgb, #ddd2c1 55%, transparent), rgba(255, 255, 255, 0.05));
  --card: light-dark(#faf6ef, #111111); --field: light-dark(#f1eadf, #2a2a2a); --ink: light-dark(#141b2d, #f2f2f0); --on-ink: light-dark(#ffffff, #111111);
  --soft: light-dark(#675f52, #a3a3a0); --line: light-dark(#e8dfd1, #2e2e2e); --stroke: light-dark(#e2d8c8, #262626);
  --accent: light-dark(#399fe3, #4fabe8); --accent-text: light-dark(#1a5f94, #8ccbf3); --accent-soft: light-dark(#d7e9f7, #15324a); --accent-halo: light-dark(#e8f2fa, #10243a);
  --ok: light-dark(#1f8a4c, #2ea062); --okbg: light-dark(#dcefe3, #173323); --warn: light-dark(#9a5b00, #e0b04f); --warnbg: light-dark(#f6ecd4, #3a2f17);
  --bad: light-dark(#b42318, #e0634f); --badbg: light-dark(#f6e0da, #3d221c); --mute: light-dark(#3d372d, #e2e2e0); --mutebg: light-dark(#e5dccd, #383838);
  --you: var(--accent-halo); --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --shadow-card: 0 0 0 1px var(--stroke), 0 1px 2px light-dark(rgba(20, 27, 45, 0.03), rgba(0, 0, 0, 0.3)), 0 10px 28px -18px light-dark(rgba(20, 27, 45, 0.14), rgba(0, 0, 0, 0.5));
  --shadow-pill: 0 0 0 1px var(--stroke), 0 1px 2px light-dark(rgba(20, 27, 45, 0.03), rgba(0, 0, 0, 0.3)); }
:root[data-theme="dark"] { color-scheme: dark; --card-img: linear-gradient(180deg, #181818 0%, #0a0a0a 100%); }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { color-scheme: dark; --card-img: linear-gradient(180deg, #181818 0%, #0a0a0a 100%); } }
* { box-sizing: border-box; }
body { margin: 0; background-color: var(--bg); color: var(--ink); font: 14px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased;
  background-image: linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px); background-size: 32px 32px; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
a { color: var(--accent-text); }
main { max-width: 1280px; margin: 0 auto; padding: 24px 16px 48px; }
header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; margin-bottom: 18px; }
.head { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
h1 { font-size: 20px; letter-spacing: -0.01em; margin: 0; color: var(--ink); }
h2 { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; margin: 30px 0 10px; color: var(--accent-text); }
.pill { display: inline-block; padding: 1px 9px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; }
.ok { background: var(--okbg); color: var(--ok); } .warn { background: var(--warnbg); color: var(--warn); } .bad { background: var(--badbg); color: var(--bad); } .mute { background: var(--mutebg); color: var(--mute); }
.theme { display: inline-grid; grid-auto-flow: column; gap: 2px; padding: 3px; border-radius: 999px; background: var(--field); }
.theme button { font: inherit; font-size: 13px; font-weight: 600; padding: 5px 12px; border: 0; border-radius: 999px; background: transparent; color: var(--soft); cursor: pointer; }
.theme button:hover { color: var(--ink); }
.theme button[aria-checked="true"] { background-color: var(--card); background-image: var(--card-img); color: var(--ink); box-shadow: var(--shadow-pill); }
.tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
.tile { background-color: var(--card); background-image: var(--card-img); box-shadow: var(--shadow-card); border-radius: 16px; padding: 12px 16px; }
.tile b { display: block; font-size: 24px; font-family: var(--mono); color: var(--ink); }
.tile span { color: var(--soft); font-size: 12px; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 16px; }
.card { background-color: var(--card); background-image: var(--card-img); box-shadow: var(--shadow-card); border-radius: 16px; overflow: hidden; }
.controls { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-bottom: 10px; }
input[type=search] { font: inherit; padding: 7px 14px; border-radius: 999px; border: 0; box-shadow: var(--shadow-pill); background: var(--field); color: var(--ink); min-width: 240px; }
input[type=checkbox] { accent-color: var(--accent); }
label { color: var(--soft); font-size: 13px; display: inline-flex; gap: 6px; align-items: center; }
.log { background-color: var(--card); background-image: var(--card-img); box-shadow: var(--shadow-card); border-radius: 16px; font: 12.5px/1.5 var(--mono); overflow: hidden; }
.line { padding: 4px 14px; border-bottom: 1px solid var(--line); display: grid; grid-template-columns: 72px 70px 1fr; gap: 10px; }
.line:last-child { border-bottom: 0; }
.line .k { font-weight: 600; } .line.drop .k, .line.system .k { color: var(--bad); } .line.back .k, .line.join .k { color: var(--ok); } .line.voice .k { color: var(--warn); } .line.zone .k { color: var(--accent-text); }
.line .when { color: var(--soft); }
.empty { padding: 14px; color: var(--soft); }
.note { color: var(--soft); font-size: 13px; max-width: 920px; margin-top: 28px; }
@media (max-width: 560px) { .line { grid-template-columns: 64px 1fr; } .line .k { grid-column: 2; } .line .text { grid-column: 1 / -1; } input[type=search] { min-width: 0; width: 100%; } }
`;

export const SCRIPT = String.raw`var S = { objects: new Map(), events: [], limits: {}, you: null, offset: 0 };
var $ = function (id) { return document.getElementById(id); };
var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
var now = function () { return Date.now() + S.offset; };
var dur = function (ms) {
  if (!(ms >= 0)) return "—";
  var s = Math.round(ms / 1000);
  if (s < 60) return s + "s";
  var m = Math.floor(s / 60);
  if (m < 60) return m + "m" + String(s % 60).padStart(2, "0") + "s";
  var h = Math.floor(m / 60);
  return h < 48 ? h + "h" + String(m % 60).padStart(2, "0") + "m" : Math.floor(h / 24) + "d";
};
var clock = function (t) { return new Date(t).toLocaleTimeString([], { hour12: false }); };
var num = function (n, d) { return n === undefined || n === null ? "—" : Number(n).toFixed(d || 0); };
var label = function (key) { var i = key.indexOf(":"); return key.slice(i + 1) + " : " + key.slice(0, i); };
var BUSY = { live: 1, running: 1, open: 1 };
var STALE_MS = ${STALE_MS};

var drawn = Object.create(null);
// Writes a section only when it changed, and gives the keyboard back the button it was on.
function put(id, html) {
  if (drawn[id] === html) return false;
  drawn[id] = html;
  var el = $(id), at = document.activeElement, held = at && el.contains && el.contains(at) && at.getAttribute("data-focus");
  el.innerHTML = html;
  if (held) { var again = el.querySelector('[data-focus="' + held + '"]'); if (again) again.focus(); }
  return true;
}

var NAMES = { island: "Shared island services", "island-props": "Loose objects server", admission: "Site admission", "island-hq": "HQ", arcade: "Ooga Arcade", "emberden-casino": "Ember Den casino", "emberden-aquarium": "Ember Den aquarium", "timechain-sphere": "Timechain Sphere", "dsb-studio": "DSB Studio" };
var PLACES = { outside: "The Island", "byzantine-keep": "Valhodl", none: "Between scenes", "scene-transition": "Between scenes", lab: "EntropyLab", factory: "Lightning Factory", "bifrost.chamber": "₿IFRÖST chamber", "dsb-outside": "DSB Land" };
var GAMES = { island: "Island world", keep: "Valhodl", poker: "Poker", blackjack: "Blackjack", "dsb-rescue": "DSB rescue", slots: "Slots", "ghost-hunt": "Ghost hunt" };
var named = function (table, key) { return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : key; };
// The original Room only keeps what the homes share once there are numbered homes and its last player has gone. Before
// that (a site on one Room, or one still draining) it is where the players are.
var islandShared = function () {
  var row = S.objects.get("Room:island");
  return !(row && row.state && row.state.players) && Array.from(S.objects.keys()).some(function (k) { return /^Room:island:\d+$/.test(k); });
};
var serverName = function (name) {
  if (name === "island" && !islandShared()) return "Home server";
  return /^island:\d+$/.test(name) ? "Home server " + name.slice(7) : named(NAMES, name);
};
var many = function (n, one, more) { return n + " " + (n === 1 ? one : more || one + "s"); };
var pill = function (cls, text) { return '<span class="pill ' + cls + '">' + esc(text) + "</span>"; };
// An object's name in plain words. The kinds with one table each go by the kind alone.
function titleOf(row) {
  if (row.cls === "Room") return serverName(row.name);
  if (row.cls === "Worker") return "Worker edge";
  var parts = row.name.split(":");
  if (row.cls === "Audience") return parts[0] === "chat" ? "Hosted chat " + parts[1] : "Ooga Chat";
  var kind = named(GAMES, parts[0]);
  return (parts[0] === "poker" || parts[0] === "blackjack") && parts[1] ? kind + " " + parts[1].replace(/^(blackjack|table)-/, "table ") : kind;
}

// The Inspector marks busy rows stale on an alarm. Age them here too if the viewer loses its feed.
function stale(row, t) {
  return row.status === "stale" || (BUSY[row.status] && t - row.lastSeen >= STALE_MS);
}
// In use now: heard from lately, and it has a connection or says it is at work. Wider than BUSY, which decides who may go
// stale: Ooga Chat with people in it is active, and a quiet one is not a fault.
function active(row, t) {
  return !stale(row, t) && t - row.lastSeen < STALE_MS && (!!BUSY[row.status] || !!(row.state && row.state.sockets));
}
// What is wrong with one object by its own last report, as both pages list it. A silent one's other numbers are old.
function problemsOf(row, t) {
  var st = row.state || {}, c = st.crossing, list = [];
  var add = function (cls, word, title, text) { list.push({ cls: cls, word: word, title: title, text: text }); };
  if (stale(row, t)) { add("warn", "silent", "No word", "last reported " + dur(t - row.lastSeen) + " ago while busy"); return list; }
  if (st.relay && !st.relay.ready) add("warn", "local only", "Site roster", "shows only its own players in Online Oogas");
  if (c && c.failed + c.conflicts) add("warn", "look", "Arrivals", many(c.failed, "error") + ", " + many(c.conflicts, "conflict") + " since it woke");
  if (row.failed) add("warn", "look", "Lost reports", many(row.failed, "report") + " never reached the Inspector");
  if (st.draining) add("mute", "draining", "Draining", "takes no new arrivals");
  if (st.players && (st.rows || []).length !== st.players) add("mute", "waiting", "No detail", "named " + (st.rows || []).length + " of its " + many(st.players, "player") + ", so what is shown of them is incomplete");
  return list;
}
function statusPill(row, t) {
  if (stale(row, t)) return '<span class="pill warn">stale (' + esc(row.was || row.status) + ')</span>';
  if (!row.state) return '<span class="pill mute">unavailable</span>';
  return '<span class="pill ' + (active(row, t) ? "ok" : "mute") + '">' + esc(row.status) + "</span>";
}

function describe(e) {
  var f = e.fields || {}, obj = label(e.key), who = (e.login || "") + (e.key.indexOf("Room:") === 0 || !e.login ? "" : " @ " + obj);
  switch (e.kind) {
    case "join": return ["join", "join", who + (f.replaced ? " · replaced their older tab" : "") + (f.zone ? " · in " + f.zone : "")];
    case "move": return [f.result === "arrived" ? "zone" : "drop", "move", who + " · " + f.from + " → " + f.to + " · " + f.result + (f.why ? " (" + f.why + ")" : "")
      + (f.ms !== undefined ? " · " + f.ms + " ms" : "") + (f.home ? " · home " + f.home : "")];
    case "full": return ["drop", "refused", who + " · room full"];
    case "leave": {
      var how = f.reason || "closed";
      if (f.code) how += " " + f.code + (f.clean === true ? ", clean" : f.clean === false ? ", not clean" : "");
      if (f.said) how += ' · page said "' + f.said + '"';
      if (f.error) how += " · " + f.error;
      return ["drop", "drop", who + " · " + how + (f.held ? " · not back while held" : "") + (f.zone ? " · in " + f.zone : "") + (f.on !== undefined ? " · on " + dur(f.on) : "")
        + (f.heard !== undefined ? " · last heard " + dur(f.heard) + " before" : "") + (f.voice ? " · in voice" : "") + (f.mass ? " · mass drop (" + f.mass + ")" : "")];
    }
    case "hold": {
      var lost = f.error ? "socket error · " + f.error : (f.code ? "closed " + f.code + (f.clean ? ", clean" : ", not clean") : f.said === "resumed" ? "came back on a new socket" : "closed");
      return ["drop", "held", who + " · " + lost + (f.said && f.said !== "resumed" ? ' · page said "' + f.said + '"' : "") + " · held for their page" + (f.zone ? " · in " + f.zone : "") + (f.voice ? " · in voice" : "")];
    }
    case "resume": return ["back", "resumed", who + " · back after " + dur(f.away) + ", nobody else saw them go"];
    case "back": return ["back", "back", who + " · down " + dur(f.down) + " · browser saw " + (f.code || "no close") + (f.clean ? ", clean" : f.code ? ", not clean" : "") + " · page says " + f.why];
    case "zone": return ["zone", "zone", who + " · " + f.from + " → " + f.to];
    case "visible": return ["zone", "tab", who + " · " + (f.visible ? "shown" : "hidden")];
    case "host": return ["zone", "host", (f.login || "none") + " · " + (f.followers || 0) + " following"];
    case "kick": return ["drop", "kick", who + " · " + f.reason + " · " + obj];
    case "voice-fail": return ["voice", "voice", who + " · " + f.op + " failed · SFU " + (f.status || "no answer") + (f.code ? " " + f.code : "") + (f.ms !== undefined ? " · " + f.ms + " ms" : "")];
    case "voice-refused": return ["voice", "voice", who + " · " + f.op + " refused " + f.status + (f.error ? " · " + f.error : "")];
    case "voice-restart": return ["voice", "voice", who + " · restarting voice: connection " + f.why];
    case "limited": return ["drop", "limited", who + " · " + f.which + " limiter refused"];
    case "wake-lost": return ["system", "system", f.deployed ? obj + " restarted for a new version · " + f.lost + " connections lost"
      : obj + " woke with " + f.lost + " fewer connections (closed while it slept, or it was reset) · " + f.kept + " kept"];
    case "dropped": return ["system", "system", obj + " · " + f.lines + " log lines dropped in a burst"];
    case "error": return ["drop", "error", f.where === "restore" ? obj + " · stored " + f.key + (f.dropped ? " dropped" : f.unread ? " unread, room reset" : " kept") + " · " + f.name
      : f.where === "drop" ? who + " · leaving: " + f.t + " threw " + f.name
      : who + " · " + f.t + " message threw " + f.name + " · socket closed"];
    default: return ["zone", e.kind, who];
  }
}

// The Inspector deletes a line a day after its event without telling open pages, so each page drops it too, as it draws.
function expire() { var from = now() - 86400000; S.events = S.events.filter(function (e) { return e.at > from; }); }

// The feed's snapshot or update into S, handing back an update's new lines. Each page's own apply() calls it, then draws.
// A page that connects while the Inspector holds a batch gets those lines twice: in the snapshot, then in the update.
function merge(msg) {
  if (msg.t === "snapshot") {
    S.objects = new Map(); S.events = msg.events.slice(); S.limits = msg.limits; S.you = msg.you;
    msg.objects.forEach(function (row) { S.objects.set(row.key, row); });
    return [];
  }
  msg.remove.forEach(function (key) { S.objects.delete(key); });
  msg.upsert.forEach(function (row) {
    var prev = S.objects.get(row.key);
    if (!prev || row.lastSeen >= prev.lastSeen) S.objects.set(row.key, row);
  });
  var held = new Set(S.events.map(function (e) { return e.id; })), lines = msg.events.filter(function (e) { return !held.has(e.id); });
  S.events = S.events.concat(lines);
  if (S.events.length > 500) S.events = S.events.slice(-500);
  return lines;
}

var socket = null, retry = 0, pinger = 0;
function setFeed(text, cls) { var el = $("feed"); el.textContent = text; el.className = "pill " + cls; }
// What a page does when its feed drops. Not called closed: that is the window's own, and read-only.
var onLost = null;
function connect() {
  setFeed(retry ? "Reconnecting" : "Connecting", "warn");
  socket = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/api/inspect/ws");
  socket.onopen = function () { retry = 0; setFeed("Live", "ok"); pinger = setInterval(function () { if (socket.readyState === 1) socket.send("ping"); }, 30000); };
  socket.onmessage = function (ev) { if (ev.data === "pong") return; apply(JSON.parse(ev.data)); };
  socket.onclose = function (ev) {
    if (onLost) onLost();
    clearInterval(pinger);
    if (ev.code === 4000) { setFeed("Not allowed", "bad"); return; }
    setFeed("Reconnecting", "warn");
    setTimeout(connect, Math.min(15000, 1000 * Math.pow(2, retry++)));
  };
}
// Appearance: System follows the system; Light and Dark are kept in this browser (localStorage ooga-theme, shared with /map).
function choose(choice) {
  try { if (choice === "system") localStorage.removeItem("ooga-theme"); else localStorage.setItem("ooga-theme", choice); } catch (e) {}
  if (choice === "system") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", choice);
  var shown = document.documentElement.getAttribute("data-theme") || "system", buttons = $("theme").querySelectorAll("button");
  for (var i = 0; i < buttons.length; i++) buttons[i].setAttribute("aria-checked", String(buttons[i].getAttribute("data-choice") === shown));
}
$("theme").addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (b) choose(b.getAttribute("data-choice")); });
choose(document.documentElement.getAttribute("data-theme") || "system");
`;
