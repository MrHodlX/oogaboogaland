// The Durable Object inspector's page (inspect.js serves it with a fresh nonce in place of __NONCE__). Plain HTML, one
// style and one script, no requests but its socket to /api/inspect/ws: a snapshot of every object and the kept log,
// then updates as objects report (inspector.js). What needs a look comes first, then what is active, with the chosen
// object's players, load, numbers and log beside the list; the quiet ones are folded away. Everything it shows arrived from the objects themselves, and its CPU
// figures are the estimate cpu-model.js makes of their rates. Light or dark in the Hum app's palette, as /map is.
import { CPU_MODEL } from "./cpu-model.js";
import { SCRIPT, STYLE, THEME, THEME_BOOT } from "./inspect-shell.js";

export const PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Object Inspector</title>
<script nonce="__NONCE__">
${THEME_BOOT}</script>
<style nonce="__NONCE__">
${STYLE}button { font: inherit; }
.look, .list { background-color: var(--card); background-image: var(--card-img); box-shadow: var(--shadow-card); border-radius: 16px; overflow: hidden; }
/* One height however many problems there are, so what is below never moves. */
#look { height: 204px; overflow: auto; }
.list + .list { margin-top: 14px; }
.list h3 { margin: 0; padding: 9px 14px; font-size: 12px; color: var(--soft); border-bottom: 1px solid var(--line); }
.row { width: 100%; padding: 9px 14px; border: 0; border-bottom: 1px solid var(--line); background: transparent; color: var(--ink); text-align: left; cursor: pointer; display: grid; align-items: center; gap: 4px 14px; }
.row:last-child { border-bottom: 0; }
.row:hover { background: var(--accent-halo); }
.row:focus-visible { outline-offset: -2px; }
.row[aria-pressed="true"] { background: var(--accent-soft); box-shadow: inset 4px 0 0 var(--accent); }
.row b { font-weight: 600; overflow-wrap: anywhere; }
.row small { display: block; color: var(--soft); font-size: 12px; overflow-wrap: anywhere; }
.row[aria-pressed="true"] small { color: var(--ink); }
.row.obj { grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr) 84px; }
.row.obj .pill { margin-left: 6px; }
.row.obj .track { margin-top: 5px; }
.row.issue { grid-template-columns: minmax(0, 1fr) auto; }
.row.issue .meta { grid-column: 1 / -1; grid-row: 2; color: var(--soft); font-size: 13px; }
.row.small { grid-template-columns: minmax(0, 1fr) auto; padding: 6px 14px; }
.row.small .meta { color: var(--soft); font-size: 12px; }
.track { height: 6px; background: var(--accent-soft); border-radius: 3px; overflow: hidden; }
.row[aria-pressed="true"] .track { background: var(--card); }
.fill { height: 100%; background: var(--accent); } .fill.warn { background: var(--warn); } .fill.bad { background: var(--bad); }
.board { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 16px; align-items: start; margin-top: 30px; }
.board h2 { margin-top: 0; } .board h2.next { margin-top: 24px; }
#lists { grid-column: 1; grid-row: 1; }
#quiet:not(:empty) { margin-top: 10px; }
.more { margin-top: 16px; padding: 8px 14px; border: 0; border-radius: 999px; background: var(--field); color: var(--ink); box-shadow: var(--shadow-pill); font-weight: 600; cursor: pointer; }
#panel { grid-column: 2; grid-row: 1; position: sticky; top: 16px; max-height: calc(100vh - 32px); overflow: auto; }
#head { padding: 14px 16px 4px; }
#head h3 { margin: 0; font-size: 18px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
#head p { margin: 4px 0; color: var(--soft); font-size: 12.5px; overflow-wrap: anywhere; }
#head .issues { margin: 8px 0 4px; padding: 0; list-style: none; font-size: 13px; }
#head .issues li { margin: 4px 0; }
.tabs { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px 14px 12px; border-bottom: 1px solid var(--line); }
.tabs button { padding: 5px 12px; border: 0; border-radius: 999px; background: transparent; color: var(--soft); font-size: 13px; font-weight: 600; cursor: pointer; }
.tabs button:hover { color: var(--ink); }
.tabs button[aria-pressed="true"] { background: var(--accent-soft); color: var(--accent-text); }
#body .log { box-shadow: none; border-radius: 0; background: none; }
#body .line { grid-template-columns: 64px 64px 1fr; }
@media (max-width: 560px) { .tiles { grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 8px; } .tile { padding: 8px 12px; } .tile b { font-size: 19px; } }
details { margin-top: 26px; }
summary { cursor: pointer; font-weight: 600; color: var(--accent-text); }
details .tiles { margin: 12px 0; }
.card h3 { margin: 0; padding: 12px 16px; font: 600 15px var(--mono); border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
.fields { padding: 10px 16px; font-family: var(--mono); font-size: 13px; display: grid; grid-template-columns: auto 1fr; gap: 2px 14px; }
.fields dt { color: var(--soft); } .fields dd { margin: 0; overflow-wrap: anywhere; }
.bars { padding: 12px 16px; display: grid; gap: 7px; }
.bar { font-size: 12px; } .bar .t { display: flex; justify-content: space-between; color: var(--soft); font-family: var(--mono); gap: 8px; }
.bar.cpu .t span:first-child { color: var(--accent-text); font-weight: 600; }
.sample { margin: 4px 0 10px; color: var(--soft); font-size: 13px; }
.zone h4 { margin: 0; padding: 9px 14px; font: 600 13px var(--mono); border-bottom: 1px solid var(--line); background: var(--field); display: flex; justify-content: space-between; }
.zone h4 small { color: var(--soft); font-weight: 400; }
.sock { padding: 7px 14px; border-bottom: 1px solid var(--line); font-size: 12.5px; }
.sock.you { background: var(--you); }
.sock.moved { animation: moved 3s ease-out; }
@keyframes moved { from { background: var(--accent-soft); } }
.sock .who { font-weight: 600; font-family: var(--mono); }
.sock .meta { color: var(--soft); }
/* One column: the wrappers step aside, so the panel can sit under the row it belongs to (place() numbers them). */
@media (max-width: 860px) {
  .board { display: flex; flex-direction: column; align-items: stretch; gap: 0; }
  #lists, #live, #quiet, .list { display: contents; }
  #lists .row, #lists .list h3 { background-color: var(--card); }
  #lists .row[aria-pressed="true"] { background-color: var(--accent-soft); }
  .more { margin: 14px 0; align-self: flex-start; }
  #panel { position: static; max-height: none; margin: 6px 0 14px; }
}
</style>
</head>
<body>
<main>
  <header><div class="head"><h1>Durable Objects · Ooga Booga Land</h1><span id="feed" class="pill mute">Connecting</span></div>
    <div class="head"><a href="/topology">Topology</a>${THEME}</div></header>
  <section class="tiles" id="tiles"></section>
  <div class="board" id="board">
    <div id="lists">
      <h2 id="look-title">Needs a look</h2>
      <section class="look" id="look" aria-labelledby="look-title"></section>
      <h2 id="live-title" class="next">Active now</h2>
      <div id="live"></div>
      <button type="button" class="more" id="more" aria-expanded="false" aria-controls="quiet"></button>
      <div id="quiet"></div>
    </div>
    <section class="look" id="panel" aria-label="Chosen object"><div id="head"></div><div class="tabs" id="tabs"></div><div id="body"></div></section>
  </div>
  <h2>Log</h2>
  <div class="controls">
    <input type="search" id="filter" placeholder="Filter by login, zone or kind" aria-label="Filter the log">
    <label><input type="checkbox" id="drops"> Drops and failures only</label>
  </div>
  <section class="log" id="log"></section>
  <details id="authorities" hidden>
    <summary>Staging membership and seats</summary>
    <div class="controls"><button id="read-owners" type="button" class="more">Read owner counts</button><span id="read-age" class="sample"></span></div>
    <div class="cards" id="owners"></div>
  </details>
  <details>
    <summary>About these numbers</summary>
    <section class="tiles" id="counts"></section>
    <p class="sample">Counts use each object’s latest report and exclude silent ones. Room accounts include held players. People connected exclude holds. Both count each ID once across Rooms. A dash means there’s too little detail to count. Admission includes holds and extra seats reserved for incoming players.</p>
  <p class="note">Each object reports what it is doing to the Inspector, so this is the app's view, not Cloudflare's. An object only appears once it has reported since this was turned on. Sleep is inferred: a wake is the object's constructor running, and one that wakes with fewer sockets than it reported closed them while it slept or was reset. Rates are averaged since the object's previous report (every second while this page is open, every four minutes otherwise). An object is active when it has reported in the last 5 minutes and has a connection or says it is at work. One that said it was busy and then went quiet for 5 minutes is silent, and is listed under Needs a look. The rest are quiet. The log keeps the last 500 lines for 24 hours. Estimated CPU is a model, not a measurement: each message in costed at 1/600 s and each send out at 1/1000 s of the object's one thread, from Cloudflare's published throughput for a Durable Object (the World Map at /map shows the same). Measured CPU, memory and billing: the Cloudflare dashboard's Durable Objects metrics.</p>
  </details>
</main>
<script nonce="__NONCE__">
"use strict";
${SCRIPT}S.previous = new Map(); S.open = ""; S.auto = true; S.tab = "players"; S.quiet = false;
var CPU = ${JSON.stringify(CPU_MODEL)};

// The estimated CPU of an object's messages in and sends out a second (cpu-model.js), against its one thread.
function cpuBar(r) {
  var ms = (r.in || 0) * CPU.inMs + (r.out || 0) * CPU.outMs;
  return bar("est. CPU", ms, CPU.budgetMs, "≈ " + num(ms, ms < 10 ? 1 : 0) + " ms/s of " + CPU.budgetMs + " · " + num(ms / CPU.budgetMs * 100, 1) + "% · estimate").replace('class="bar"', 'class="bar cpu"');
}

// A steady bar is meant to be full, so it takes no warning colour.
function bar(name, value, max, text, steady) {
  var pct = max > 0 && value >= 0 ? Math.min(100, value / max * 100) : 0;
  var cls = steady ? "" : pct >= 85 ? " bad" : pct >= 60 ? " warn" : "";
  return '<div class="bar"><div class="t"><span>' + esc(name) + '</span><span>' + esc(text) + '</span></div><div class="track"><div class="fill' + cls + '" data-w="' + pct.toFixed(1) + '"></div></div></div>';
}
function fields(list) {
  var out = "";
  for (var i = 0; i < list.length; i++) if (list[i][1] !== undefined) out += "<dt>" + esc(list[i][0]) + " =</dt><dd>" + esc(list[i][1]) + "</dd>";
  return '<dl class="fields">' + out + "</dl>";
}
function watchFields(m, at) {
  if (!m) return "";
  var types = Object.keys(m.messages).sort().map(function (k) { return k + " " + m.messages[k] + " (" + m.bytes[k] + " B)"; });
  return fields([["watched totals", clock(m.from) + " · " + dur(at - m.from)],
    ["inbound", types.join(", ") || "none"],
    ["outbound", m.sends + " sends · " + m.sentBytes + " B · " + m.failedSends + " failed"],
    ["state sends", m.snapshots + " · " + m.snapshotBytes + " B"],
    ["per state send", m.snapshots ? num(m.snapshotBytes / m.snapshots) + " B avg · " + m.largest + " B max" : "—"],
    ["pose updates", m.coalesced + " coalesced · " + m.refusedPoses + " refused"],
    ["changed records", m.pending + " since flush · " + m.highWater + " peak"],
    ["pose to flush", (m.pending ? num(at - m.oldest) + " ms waiting · " : "") + m.waited + " ms worst"],
    ["flushes", m.ticks + (m.lastTick ? " · last " + dur(at - m.lastTick) + " before sample" : "")],
    ["late p50/95/99", m.samples ? [num(m.p50, 1), num(m.p95, 1), num(m.p99, 1)].join(" / ") + " ms · last " + m.samples : "—"],
    ["churn", m.joins + " joined · " + m.holds + " held · " + m.resumes + " resumed · " + m.leaves + " left · " + m.full + " full"],
    ["player checks", m.accountReads + " D1 attempts · " + m.readFailures + " failed · " + m.sweeps + " sweeps"]]);
}
function roomCard(row) {
  var st = row.state || {}, r = row.rates || {}, pk = row.peaks || {}, L = S.limits;
  var seats = st.seats;
  var zones = st.zones ? Object.keys(st.zones).map(function (z) { return z + " " + st.zones[z]; }).join(", ") : "";
  var sfuAvg = r.sfu ? (r.sfuMs || 0) / r.sfu : 0;
  var body = fields([["sockets", st.sockets],
    ["connected", seats && seats.connected + " players · " + seats.activeBodies + " driving"],
    ["other sockets", seats && seats.commons + " Commons · " + seats.otherSockets + " closing or pending"],
    ["seats", seats && seats.held + " held · " + seats.occupied + " occupied"],
    ["routing joins", seats && seats.joiningAccounts], ["in hub", st.hub], ["hidden tabs", st.hidden], ["driving", st.driving],
    ["npc host", st.host ? st.host + " · " + st.followers + " following" : "none"], ["voice", (st.speaking || 0) + " speaking · " + (st.listening || 0) + " listening"],
    ["doors", st.doors], ["zones", zones || "—"], ["flush", st.flushPending ? "pending" : "idle"], ["next alarm", st.alarmAt ? "in " + dur(st.alarmAt - now()) : "none"],
    ["reports lost", row.failed || 0], ["cleanup running", st.cleanupBusy || 0],
    ["cleanup attempt", st.cleanupAttempt ? st.cleanupAttempt.operation + " · " + dur(now() - st.cleanupAttempt.at) + " ago · " + (st.cleanupAttempt.finished ? "finished" : "pending") + " · status " + st.cleanupAttempt.status : "none"],
    ["alarm started", st.alarmStarted ? dur(now() - st.alarmStarted) + " ago" : "none"],
    ["alarm finished", st.alarmFinished ? dur(now() - st.alarmFinished) + " ago" : "none"],
    ["alarm registered", st.alarmRegisteredAt ? (st.alarmRegisteredAt < now() ? "overdue " + dur(now() - st.alarmRegisteredAt) : "in " + dur(st.alarmRegisteredAt - now())) : "none"]]);
  if (seats && seats.venue) {
    var free = st.maxPlayers - seats.occupied;
    body += fields([["venue", "one Room · " + seats.locks + " room locks · " +
      (free < 0 ? (-free) + " over capacity" : free + " unoccupied seats")]]);
    var wire = seats.wire;
    if (wire) body += fields([["outbound since wake", wire.sends + " sends · " + wire.sentBytes + " B · " + wire.failed + " failures"],
      ["welcome", wire.welcome + " sends · " + wire.welcomeBytes + " B"],
      ["individual changes", wire.legacy + " sends · " + wire.legacyBytes + " B"],
      ["venue roster", wire.roster + " sends · " + wire.rosterBytes + " B"],
      ["site roster", wire.site + " sends · " + wire.siteBytes + " B"],
      ["voice control", wire.voice + " sends · " + wire.voiceBytes + " B"]]);
    var delivered = seats.motion;
    if (delivered) body += fields([["motion since wake", delivered.ticks + " ticks · " +
      delivered.receivers + " receiver updates · " + delivered.bytes + " B"],
      ["motion rows", delivered.rows + " sent · " + delivered.deferred + " deferred · " + delivered.failures + " failures"]]);
  }
  var c = st.crossing, relay = st.relay;
  if (c) body += fields([["crossing now", c.upgrading + " upgrading · " + c.pending + " new seats · " + c.releasing + " releasing"],
    ["since wake", c.attempts + " arrival attempts · " + c.recovered + " recovered"],
    ["admission", c.reconciled + " releases confirmed after failure · " + c.conflicts + " conflicts · " + c.failed + " errors"]]);
  if (relay) body += fields([["roster relay", (relay.ready ? "ready" : "local only") + " · revision " + relay.revision],
    ["since wake", relay.checks + " checks · " + relay.repairs + " repair requests · " + relay.outages + " outage notices"]]);
  if (st.draining !== undefined)
    body += fields([["placement", st.draining ? "draining · no new arrivals" : "accepting eligible arrivals"]]);
  var p = st.pressure;
  if (p) body += fields([["home server pressure", dur(now() - p.at) + " ago · " + (now() - p.at > 5000 ? "stale" : "budget ratios")],
    ["measured CPU", p.partial ? "unavailable" : num(p.cpu, 2) + "×"],
    ["socket bytes", num(p.incoming, 2) + "× in · " + num(p.outgoing, 2) + "× out"],
    ["flush pressure", num(p.tickLate, 2) + "× late · " + num(p.backlog, 2) + "× queued · " + num(p.snapshotAge, 2) + "× age"]]);
  body += watchFields(st.sample, row.sampled || row.lastSeen);
  var used = seats ? seats.occupied : st.players;
  var bars = cpuBar(r) + bar(seats ? "admission" : "player records", used, st.maxPlayers, num(used) + " / " + num(st.maxPlayers))
    + bar("messages in", r.in || 0, L.requestsPerSecond, num(r.in, 1) + "/s of ~" + L.requestsPerSecond)
    + bar("snapshots", r.snapshots || 0, st.tickHz, num(r.snapshots, 1) + " of " + st.tickHz + " Hz · worst " + num(pk.late) + " ms late", true)
    + bar("sent", r.out || 0, L.requestsPerSecond * 4, num(r.out, 1) + " msg/s · " + num((r.outBytes || 0) / 1024, 1) + " KB/s")
    + bar("npc frames in", r.npc || 0, 20, num(r.npc, 1) + "/s · relayed " + num(r.npcOut, 1) + "/s · " + num((r.npcBytes || 0) / 1024, 1) + " KB/s of the sent")
    + bar("pulled voices", st.maxPulled || 0, st.pullCap, (st.pulled || 0) + " total · max " + (st.maxPulled || 0) + " / " + st.pullCap)
    + bar("voice cleanup", st.cleanup || 0, st.cleanupCap, (st.cleanup || 0) + " / " + st.cleanupCap)
    + (st.attachMax !== undefined ? bar("attachment JSON", st.attachMax, L.attachmentBytes, num(st.attachMax / 1024, 1) + " / " + (L.attachmentBytes / 1024) + " KB") : "")
    + bar("sfu", sfuAvg, 5000, num(r.sfu, 2) + " calls/s · avg " + num(sfuAvg) + " ms · worst " + num(pk.sfuMax) + " ms · " + num(r.sfuFail, 2) + " failed/s")
    + bar("voice requests", r.voiceRefused || 0, Math.max(r.voiceOps || 0, 0.01), num(r.voiceOps, 2) + "/s · " + num(r.voiceRefused, 2) + " refused/s");
  return { fields: body, bars: bars };
}
function gameCard(row) {
  var st = row.state || {}, r = row.rates || {}, pk = row.peaks || {};
  return { fields: fields([["running", st.running ? "yes" : "no"], ["ticks", num(r.ticks, 1) + "/s · worst " + num(pk.late) + " ms late"],
    ["last save", st.savedAt ? dur(now() - st.savedAt) + " ago" : "—"], ["reports lost", row.failed || 0]]),
    bars: cpuBar(r) + bar("sockets", st.sockets, st.maxSockets, (st.sockets || 0) + " / " + st.maxSockets)
    + bar("messages in", r.in || 0, S.limits.requestsPerSecond, num(r.in, 1) + "/s") };
}
// Ooga Chat's audience (#669): one object for both zones, its counts and caps, and the media cleanup it owes.
function audienceCard(row) {
  var st = row.state || {}, r = row.rates || {}, pk = row.peaks || {}, z = st.zones || {}, lim = st.limits || {}, cl = st.cleanup || {}, md = st.media || {};
  var fl = st.flags || {}, on = Object.keys(fl).filter(function (k) { return fl[k]; }).join(", ");
  var sfuAvg = r.sfu ? (r.sfuMs || 0) / r.sfu : 0;
  var fails = (r.sfu429 || 0) + (r.sfu5xx || 0) + (r.sfu4xx || 0) + (r.sfuTimeout || 0);
  var body = fields([["connections", (st.connections || 0) + " / " + (lim.connections || 0)], ["switches", on || "none"],
    ["media", "sfu " + (md.sfu || "—") + " · cleanup " + (md.cleanup || "—")], ["island panels watching", st.panels || 0],
    ["admitted", num(r.admitGithub, 2) + "/s GitHub · " + num(r.admitX, 2) + "/s X"],
    ["refused", num(r.refuseFull, 2) + "/s full · " + num(r.refuseIdentity, 2) + "/s too many tabs · " + num(r.refusePrincipal, 2) + "/s bad principal"],
    ["closed", num(r.closeAuth, 2) + "/s auth · " + num(r.closeBad, 2) + "/s bad · " + num(r.closeProtocol, 2) + "/s protocol · " + num(r.closeOff, 2) + "/s switched off · " + num(r.gone, 2) + "/s by clients · " + num(r.silent, 2) + "/s silent"],
    ["speakers", num(r.speakerGranted, 2) + "/s granted · " + num(r.speakerRefused, 2) + "/s refused"],
    ["reactions", num(r.reactions, 2) + "/s · " + num(r.reactionsLimited, 2) + "/s over the limit"],
    ["resyncs", num(r.resync, 2) + "/s"], ["reports lost", row.failed || 0]]);
  var bars = "";
  ["main", "dsb"].forEach(function (k) {
    var q = z[k] || {};
    bars += bar(k + " listeners", q.listeners || 0, lim.listeners, (q.listeners || 0) + " / " + lim.listeners + " · rev " + (q.rev || 0))
      + bar(k + " speakers", q.chatSpeakers || 0, lim.chatSpeakers, (q.chatSpeakers || 0) + " / " + lim.chatSpeakers + " cloud · " + (q.worldSpeakers || 0) + " island");
  });
  bars += bar("sent", r.deltaFrames || 0, S.limits.requestsPerSecond * 4, num(r.deltaFrames, 1) + " deltas/s · " + num(r.snapshots, 2) + " snapshots/s · largest " + num((pk.snapshotBytesMax || 0) / 1024, 1) + " KB")
    + bar("sfu", sfuAvg, 5000, num(r.sfu, 2) + " calls/s · avg " + num(sfuAvg) + " ms · worst " + num(pk.sfuMsMax) + " ms · " + num(fails, 2) + " failed/s (" + num(r.sfu429, 2) + " 429)")
    + bar("media cleanup", cl.jobs || 0, 64, (cl.jobs || 0) + " / 64 · oldest " + dur(cl.oldestMs || 0) + " · " + num(r.cleanupExpired, 3) + " given up/s")
    + bar("media requests", r.mediaRefused || 0, Math.max((r.media || 0) + (r.mediaRefused || 0) + (r.mediaBusy || 0), 0.01), num(r.media, 2) + "/s · " + num(r.mediaBusy, 2) + " busy/s · " + num(r.mediaRefused, 2) + " refused/s");
  return { fields: body, bars: bars };
}
// An object's lines of the last hour, of one kind or of any.
function lately(row, kind) {
  var since = now() - 3600000;
  return S.events.filter(function (e) { return e.key === row.key && e.at >= since && (!kind || e.kind === kind); }).length;
}
function edgeCard(row) { return { fields: fields([["refusals, last hour", lately(row)]]), bars: "" }; }

var CPU_LOOK = 60, SEATS_LOOK = 85, RANK = { bad: 0, warn: 1, mute: 2 };
// The share of its one thread an object's messages should cost it, or null for one that does not count them.
function cpuShare(row) {
  var r = row.rates || {};
  return r.in === undefined && r.out === undefined ? null : ((r.in || 0) * CPU.inMs + (r.out || 0) * CPU.outMs) / CPU.budgetMs * 100;
}
// How full an object is: people or connections, the seats they take and how many there are.
function crowd(row) {
  var st = row.state || {}, seats = st.seats;
  if (row.cls === "Room") return { n: seats ? seats.connected : st.players, what: "people", used: seats ? seats.occupied : st.players, max: st.maxPlayers, of: "seats" };
  var n = row.cls === "Audience" ? st.connections : st.sockets;
  return { n: n, what: "connected", used: n, max: row.cls === "Audience" ? (st.limits || {}).connections : st.maxSockets, of: "places" };
}
// The shared checks, and the strain only this page weighs, worst first.
function look(row, t) {
  var list = problemsOf(row, t), c = crowd(row), cpu = cpuShare(row), r = row.rates || {}, n;
  if (stale(row, t)) return list;
  if (row.cls === "Worker") { n = lately(row); return n ? [{ cls: "warn", word: "refused", title: "Refused at the door", text: many(n, "refusal") + " in the last hour" }] : []; }
  if (c.max > 0 && c.used / c.max * 100 >= SEATS_LOOK) list.push({ cls: c.used >= c.max ? "bad" : "warn", word: c.used >= c.max ? "full" : "nearly full", title: "Seats", text: c.used + " of " + c.max + " " + c.of + " taken" });
  if (cpu >= CPU_LOOK) list.push({ cls: cpu >= 85 ? "bad" : "warn", word: "busy", title: "Load", text: "estimated CPU at " + num(cpu) + "% of its one thread" });
  n = row.cls === "Room" ? lately(row, "voice-fail") : 0;
  if (n) list.push({ cls: "warn", word: "voice", title: "Voice", text: many(n, "failed voice call") + " in the last hour" });
  n = (r.sfu429 || 0) + (r.sfu5xx || 0) + (r.sfu4xx || 0) + (r.sfuTimeout || 0);
  if (n) list.push({ cls: "warn", word: "voice", title: "Voice", text: "voice calls are failing, " + num(n, 2) + " a second" });
  return list.sort(function (a, b) { return RANK[a.cls] - RANK[b.cls]; });
}

function opens(row, kind, cls) {
  return '<button type="button" class="row ' + cls + '" data-open="' + esc(row.key) + '" data-focus="' + kind + ":" + esc(row.key) + '" aria-pressed="' + (row.key === S.open) + '">';
}
// The object's own name, where the plain one hides it.
function raw(row) { return titleOf(row) === row.name ? "" : "<small>" + esc(row.name) + "</small>"; }
function objectRow(row, issues) {
  var c = crowd(row), cpu = cpuShare(row), worst = issues[0];
  var level = cpu >= 85 ? " bad" : cpu >= CPU_LOOK ? " warn" : "";
  return opens(row, "row", "obj") + "<span><b>" + esc(titleOf(row)) + "</b>" + (worst ? pill(worst.cls, worst.word) : "") + raw(row) + "</span>"
    + "<span><b>" + esc(num(c.n) + " " + (c.what === "people" && c.n === 1 ? "person" : c.what)) + "</b><small>" + esc((c.what === "people" ? num(c.used) + " of " : "of ") + num(c.max) + " " + c.of) + "</small></span>"
    + (cpu === null ? "<span><small>no CPU estimate</small></span>" : "<span><small>CPU ≈ " + num(cpu, cpu < 10 ? 1 : 0) + '%</small><div class="track"><div class="fill' + level + '" data-w="' + Math.min(100, cpu).toFixed(1) + '"></div></div></span>')
    + "</button>";
}
// Widths through the style object: the content policy allows no style attributes.
function widths(id) {
  var fills = $(id).querySelectorAll("[data-w]");
  for (var i = 0; i < fills.length; i++) fills[i].style.width = fills[i].getAttribute("data-w") + "%";
}

var GROUPS = [["Servers", "Room"], ["Games", "GameHost"], ["Chat", "Audience"]];
function renderLists(rows, t) {
  var issues = [], live = [], quiet = [], html = "";
  rows.forEach(function (row) {
    var found = look(row, t);
    if (found.length) issues.push({ row: row, found: found });
    if (active(row, t)) live.push({ row: row, issues: found }); else if (!stale(row, t)) quiet.push(row);
  });
  issues.sort(function (a, b) { return RANK[a.found[0].cls] - RANK[b.found[0].cls]; });
  if (!S.open || (S.auto && !S.objects.has(S.open))) {
    // Something draining or still sending its detail is no reason to open it.
    var first = issues.filter(function (x) { return x.found[0].cls !== "mute"; })[0] || live[0];
    S.open = first ? first.row.key : ""; S.auto = true;
  }
  put("look-title", "Needs a look · " + issues.length);
  put("look", issues.map(function (x) {
    return opens(x.row, "look", "issue") + "<b>" + esc(titleOf(x.row)) + '</b><span class="meta">' + esc(x.found.map(function (p) { return p.title + ": " + p.text; }).join(" · ")) + "</span>" + pill(x.found[0].cls, x.found[0].word) + "</button>";
  }).join("") || '<div class="empty">' + (rows.length ? "Nothing needs a look." : "No object has reported yet.") + "</div>");
  GROUPS.forEach(function (g) {
    var mine = live.filter(function (x) { return x.row.cls === g[1]; });
    if (mine.length) html += '<div class="list"><h3>' + g[0] + " · " + mine.length + "</h3>" + mine.map(function (x) { return objectRow(x.row, x.issues); }).join("") + "</div>";
  });
  put("live-title", "Active now · " + live.length);
  if (put("live", html || '<div class="list"><div class="empty">Nothing is active.</div></div>')) widths("live");
  $("more").hidden = !quiet.length;
  put("more", (S.quiet ? "Hide" : "Show") + " quiet objects · " + quiet.length);
  $("more").setAttribute("aria-expanded", String(!!S.quiet));
  put("quiet", S.quiet && quiet.length ? '<div class="list">' + quiet.map(function (row) {
    return opens(row, "quiet", "small") + "<span><b>" + esc(titleOf(row)) + "</b>" + raw(row) + '</span><span class="meta">seen ' + dur(t - row.lastSeen) + " ago</span></button>";
  }).join("") + "</div>" : "");
  place();
}
// On a narrow page every row and heading is an item of one column (the media rule above): number them, and put the panel
// after the chosen row, or under Needs a look for an object the lists leave out (a silent one, or a folded quiet one).
function place() {
  var all = $("lists").querySelectorAll("h2, #look, #live h3, #live .row, #live .empty, .more, #quiet .row"), at = 3;
  for (var i = 0; i < all.length; i++) {
    all[i].style.order = 2 * i;
    if (all[i].getAttribute("data-open") === S.open) at = 2 * i + 1;
  }
  $("panel").style.order = at;
}

var TABS = [["players", "Players"], ["load", "Load"], ["numbers", "All numbers"], ["log", "Log"]];
function renderPanel(t) {
  var row = S.objects.get(S.open), current = new Map(), html = "", tab = S.tab;
  if (!row) {
    put("head", S.open ? "<h3>" + esc(S.open) + "</h3><p>This object is not listed. It has not reported in the last day, or not since the page opened.</p>" : "<p>Choose an object to see its players, load and numbers.</p>");
    put("tabs", ""); put("body", "");
    S.previous = current;
    return;
  }
  var parts = row.cls === "Worker" ? edgeCard(row) : !row.state ? null : row.cls === "Room" ? roomCard(row) : row.cls === "GameHost" ? gameCard(row) : audienceCard(row);
  var tabs = TABS.filter(function (x) { return x[0] === "players" ? row.cls === "Room" : x[0] === "load" ? row.cls !== "Worker" : true; });
  if (!tabs.some(function (x) { return x[0] === tab; })) tab = tabs[0][0];
  var at = row.sampled || row.lastSeen, issues = look(row, t);
  put("head", "<h3>" + esc(titleOf(row)) + " " + statusPill(row, t) + (active(row, t) || stale(row, t) ? "" : pill("mute", "quiet")) + "</h3><p>" + esc(row.key) + "</p>"
    + (issues.length ? '<ul class="issues">' + issues.map(function (p) { return "<li>" + pill(p.cls, p.word) + " " + esc(p.text) + "</li>"; }).join("") + "</ul>" : "")
    + "<p>" + (row.sampled ? "Sampled " : "Received ") + clock(at) + " · " + dur(Math.max(0, t - at)) + " ago · seen " + dur(t - row.lastSeen) + " ago · known for " + dur(t - row.firstSeen)
    + (row.wakes ? " · woke " + row.wakes + "×, last after " + dur(row.slept) + " asleep" : "") + " · build " + esc(row.version ? row.version.slice(0, 8) : "unavailable") + "</p>");
  put("tabs", tabs.map(function (x) { return '<button type="button" data-tab="' + x[0] + '" data-focus="tab:' + x[0] + '" aria-pressed="' + (x[0] === tab) + '">' + x[1] + "</button>"; }).join(""));
  if (tab === "log") html = '<div class="log">' + (S.events.filter(function (e) { return e.key === row.key; }).reverse().map(lineOf).join("") || '<div class="empty">No lines kept for this object.</div>') + "</div>";
  else if (!parts) html = '<div class="empty">State unavailable.</div>';
  else html = tab === "players" ? roomZones(row, t, current) : tab === "load" ? '<div class="bars">' + parts.bars + "</div>" : parts.fields;
  S.previous = current;
  if (put("body", html)) widths("body");
}

function roomZones(room, t, current) {
  var st = room.state, rows = st && st.rows;
  if (!st) return '<div class="empty">State unavailable.</div>';
  if (st.players === 0) return '<div class="empty">No players at last report.</div>';
  if (!rows || !rows.length) return '<div class="empty">Player detail unavailable · ' + num(st.players) + ' reported.</div>';
  var groups = Object.create(null);
  for (var i = 0; i < rows.length; i++) {
    var s = rows[i];
    (groups[s.zone] = groups[s.zone] || []).push(s);
  }
  var html = rows.length === st.players ? "" : '<div class="empty">Partial detail · ' + rows.length + ' of ' + num(st.players) + ' players.</div>';
  Object.keys(groups).sort().forEach(function (z) {
    var list = groups[z].sort(function (a, b) { return a.login === b.login ? a.id - b.id : a.login < b.login ? -1 : 1; });
    html += '<div class="zone"><h4><span>' + esc(named(PLACES, z)) + (named(PLACES, z) === z ? "" : " <small>" + esc(z) + "</small>") + "</span><span>" + list.length + "</span></h4>";
    for (var i = 0; i < list.length; i++) {
      var s = list[i], heard = t - s.heard, you = S.you && s.id === S.you.id;
      // Two reports can include the same account during travel. Only highlight moves within this Room.
      var key = room.key + ":" + s.id, prev = S.previous.get(key);
      var movedAt = prev && prev.zone !== z ? t : prev && prev.movedAt;
      current.set(key, { zone: z, movedAt: movedAt });
      var moved = t - movedAt < 3000;
      html += '<div class="sock' + (you ? " you" : "") + (moved ? " moved" : "") + '"><span class="who">' + esc(s.login) + "</span>"
        + (s.host ? ' <span class="pill ok">npc host</span>' : "") + (you ? ' <span class="pill mute">you</span>' : "")
        + (s.held ? ' <span class="pill warn">held</span>' : "") + (s.voice === "off" ? "" : " " + pill(s.voice === "speaking" ? "ok" : "mute", s.voice + (s.muted ? " (muted)" : "")))
        + '<div class="meta">' + esc((s.body || "no Ooga") + " · " + (s.hub ? "hub" : "away from hub") + (s.visible ? "" : " · tab hidden")
        + (s.voice === "off" ? " · voice off" : "") + (s.pulled ? " · hears " + s.pulled : "")
        + (s.home ? " · seated by " + s.home : "")
        + (s.here === undefined ? "" : " · sent " + s.here + " here" + (s.linked ? " + " + s.across + " from other homes" : ""))
        + " · on for " + dur(room.lastSeen - s.since) + " at report · heard " + dur(heard) + " ago") + "</div></div>";
    }
    html += "</div>";
  });
  return html;
}

function markMass() {
  var leaves = S.events.filter(function (e) { return e.kind === "leave"; });
  for (var i = 0; i < leaves.length; i++) {
    var n = 0;
    for (var j = 0; j < leaves.length; j++) if (leaves[j].key === leaves[i].key && Math.abs(leaves[j].at - leaves[i].at) <= 2000) n++;
    if (n >= 3) { leaves[i].fields = leaves[i].fields || {}; leaves[i].fields.mass = n; }
  }
}

function lineOf(e) {
  var d = describe(e);
  return '<div class="line ' + d[0] + '"><span class="when">' + clock(e.at) + '</span><span class="k">' + esc(d[1]) + '</span><span class="text">' + esc(d[2]) + "</span></div>";
}
function renderLog() {
  var q = $("filter").value.trim().toLowerCase(), drops = $("drops").checked, html = "", shown = 0;
  for (var i = S.events.length - 1; i >= 0 && shown < 500; i--) {
    var e = S.events[i], d = describe(e);
    if (drops && d[0] !== "drop" && d[0] !== "system" && d[0] !== "voice") continue;
    if (q && (e.kind + " " + d[2]).toLowerCase().indexOf(q) < 0) continue;
    html += lineOf(e);
    shown++;
  }
  put("log", html || '<div class="empty">No lines' + (q || drops ? " match." : " yet.") + "</div>");
}

function renderTiles(t) {
  var busy = 0, live = 0, rooms = 0, sockets = 0, games = 0, gameSockets = 0, voice = 0, drops = 0, hour = t - 3600000;
  var accounts = new Set(), connected = new Set(), complete = true, holdsKnown = true;
  S.objects.forEach(function (row) {
    if (stale(row, t)) return;
    if (BUSY[row.status]) busy++;
    if (active(row, t)) live++;
    var st = row.state || {};
    if (row.cls === "GameHost") { games++; gameSockets += st.sockets; }
    if (row.cls !== "Room") return;
    rooms++;
    sockets += st.sockets;
    voice += st.speaking + st.listening;
    if (st.players === 0) return;
    if (!st.rows || st.rows.length !== st.players) { complete = false; return; }
    st.rows.forEach(function (s) {
      accounts.add(s.id);
      if (s.held === undefined) holdsKnown = false;
      else if (!s.held) connected.add(s.id);
    });
  });
  for (var i = 0; i < S.events.length; i++) if (S.events[i].kind === "leave" && S.events[i].at >= hour) drops++;
  var tiles = function (list) { return list.map(function (x) { return '<div class="tile"><b>' + esc(x[1]) + "</b><span>" + esc(x[0]) + "</span></div>"; }).join(""); };
  put("tiles", tiles([["active objects", live + " / " + S.objects.size], ["people connected", rooms && complete && holdsKnown ? connected.size : "—"],
    ["in voice", rooms && Number.isFinite(voice) ? voice : "—"], ["game connections", games && Number.isFinite(gameSockets) ? gameSockets : "—"], ["drops, last hour", drops]]));
  put("counts", tiles([["busy objects", busy + " / " + S.objects.size], ["Room accounts", rooms && complete ? accounts.size : "—"],
    ["Room sockets", rooms && Number.isFinite(sockets) ? sockets : "—"], ["log lines", S.events.length]]));
}

function renderOwners(data) {
  var r = data.roster, m = data.movement;
  var membership = [["directory", r.status]], seats = [["movement", m.status]];
  if (r.owners) {
    membership.push(["revision", r.revision], ["completed", clock(r.at)], ["accounts", r.accounts], ["additional chat", r.chatOnline]);
    r.owners.forEach(function (o) {
      membership.push([o.name, o.connected + " connected · " + o.held + " held · " + o.pending + " transferring · " + clock(o.sampled)]);
      var room = S.objects.get("Room:" + o.name), relay = room && room.state && room.state.relay;
      if (relay) {
        var state = stale(room, now()) ? "stale sample" : !relay.ready ? "local only" :
          relay.revision === r.revision ? "same revision" : relay.revision < r.revision ? "earlier revision" : "later revision";
        membership.push(["relay at read", state + " · " + relay.revision + " · " + clock(room.sampled || room.lastSeen)]);
      }
    });
  }
  if (m.owners) m.owners.forEach(function (o) {
    seats.push(["owner " + o.owner, o.seats + " seats · " + o.active + " active · " + o.held + " held · " + o.returning + " returning · " + o.pending + " reserved"]);
  });
  var physical = data.sockets, homes = [];
  if (physical && physical.status !== "disabled") {
    homes.push(["socket directory", physical.status]);
    if (physical.homes) {
      homes.push(["allocated", physical.total + " seats · " + (physical.draining ? "draining" : "partitioned")]);
      physical.homes.forEach(function (o) {
        homes.push([serverName("island:" + o.home), o.seats + " / 32"]);
      });
    }
  }
  var b = m.balancing, balance = [["status", b && b.status]];
  if (b && b.owners) {
    var target = b.target || b.limit, occupied = 0, empty = 0, retiring = 0;
    m.owners.forEach(function (o) {
      if (o.seats) occupied++;
      if (o.owner <= target && !o.seats) empty++;
      if (o.owner > target) retiring += o.seats;
    });
    balance.push(["occupied owners", occupied + " / " + b.limit], ["placement limit", target],
      ["empty within limit", empty], ["seats draining above limit", retiring],
      ["moves", b.moves], ["repairs", b.repairs], ["overflows", b.overflows]);
    m.owners.forEach(function (seat) {
      var sample = b.owners.find(function (o) { return o.owner === seat.owner; });
      var detail = "no sample";
      if (sample) {
        var age = Math.max(0, data.at - sample.at);
        detail = sample.decision + " · " + num(sample.peak, 2) + "× peak pressure · " + dur(age) + " old at read";
      }
      balance.push(["owner " + seat.owner, detail]);
    });
  }
  $("owners").innerHTML = '<article class="card"><h3>Site roster</h3>' + fields(membership)
    + '</article><article class="card"><h3>Outside pilot</h3>' + fields(seats) + '</article>'
    + (homes.length ? '<article class="card"><h3>Home servers</h3>' + fields(homes) + '</article>' : "")
    + (b ? '<article class="card"><h3>Density balancing</h3>' + fields(balance) + '</article>' : "");
  S.readAt = data.at;
  readAge();
}
function readAge() {
  if (!S.readAt) return;
  var age = Math.max(0, now() - S.readAt);
  $("read-age").textContent = (age >= 60000 ? "Old sample · " : "") + "Read " + dur(age) + " ago · independent snapshots";
}
function render() {
  var t = now(), rows = Array.from(S.objects.values()).sort(function (a, b) { return titleOf(a).localeCompare(titleOf(b), "en", { numeric: true }) || (a.key < b.key ? -1 : 1); });
  expire();
  renderTiles(t); renderLists(rows, t); renderPanel(t); renderLog(); readAge();
}
// The object is kept in the address, so a reload or a shared link opens it again.
function openObject(key) {
  S.open = key; S.auto = false;
  history.replaceState(null, "", "#" + key);
  render();
  // Beside its row the panel is in view already.
  if (matchMedia("(max-width: 860px)").matches) $("panel").scrollIntoView({ block: "nearest" });
}
function fromAddress() {
  var key = (location.hash || "").slice(1);
  if (/^[A-Za-z]+:[A-Za-z0-9:._-]{1,64}$/.test(key)) { S.open = key; S.auto = false; }
}

function apply(msg) {
  S.offset = msg.now - Date.now();
  if (msg.t === "owner-counts") { renderOwners(msg.counts); return; }
  if (msg.t === "snapshot") {
    $("authorities").hidden = !msg.ownerCounts;
    S.readAt = 0;
    $("read-age").textContent = $("owners").innerHTML = "";
    S.previous.clear();
  }
  merge(msg);
  markMass();
  render();
}

onLost = function () { $("authorities").hidden = true; };
["look", "live", "quiet"].forEach(function (id) {
  $(id).addEventListener("click", function (ev) { var b = ev.target.closest("[data-open]"); if (b) openObject(b.getAttribute("data-open")); });
});
$("more").addEventListener("click", function () { S.quiet = !S.quiet; render(); });
$("tabs").addEventListener("click", function (ev) { var b = ev.target.closest("[data-tab]"); if (b) { S.tab = b.getAttribute("data-tab"); render(); $("panel").scrollTop = 0; } });
addEventListener("hashchange", function () { fromAddress(); render(); });
$("filter").addEventListener("input", renderLog);
$("drops").addEventListener("change", renderLog);
$("read-owners").addEventListener("click", function () {
  if (socket.readyState !== 1) return;
  socket.send("owner-counts");
});
setInterval(function () { if (!document.hidden) render(); }, 1000);
fromAddress();
render();
connect();
</script>
</body>
</html>
`;
