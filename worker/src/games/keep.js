// The Byzantine Keep as the server holds it, hosted by game-host.js as kind "keep" at the venue "keep": one Durable
// Object of its own (`keep:keep:v1`), apart from the island's room, which nothing reaches until a page walks through
// the land's ₿IFRÖST window.
//
// A page sends `here` every few minutes while it stands in the land. The object ticks only while something in it is
// live (`running`: somebody at a helm or an oar, or the raiders not yet asleep after; a gun manned; an enemy near a
// player or fallen and due back; a ShipWars match, its lobby or anyone by its dock; a ship's row not yet saved).
// Otherwise it wakes for a message and sleeps again, and may hibernate with its sockets open, which clears its memory:
// the ships and the raiders come back from the record, the events' numbers count on from the clock so no page passes
// over one, and a page whose level the state lacks says its level and weapon again (scene-keep.js `keepLink`). A
// `here` saves the land while any ship lies in it and sends the state round again, which puts a page right after the
// object was restarted under it.
//
// It also tells the land each player's level (src/js/keep-progress.js, 1 to its `CAP`): a page sends `lv` as it
// joins and when it levels up, with how many land enemies it knows (`posts`, `posted` below), and the state carries `lv`, a row `[id, level, ups]` for each player here, `ups`
// counting the level-ups seen since they came, so the other pages play the beams under them. Kept only while they are
// here and never saved.
//
// And it hands on what each player does that the others must see (game-host.js's relay, to every other
// page that may be near enough to show it, `hears`): `ship`, the player's own ship or rowboat (`k` its kind: `small`, `large`, `galleon` or `row`) and where
// she is, `helm` while they steer or row her, `use` while they stand aboard her, `{ k, off: 1 }` once she is gone (sunk, left, or
// replaced by another taken from a stand); `gun`, the gun of someone's ship they man (`o` her owner, `k` her kind, `g`
// the gun, `{ off: 1 }` as they let go, one player a gun, the first to claim it keeping it); `mend`, a point of
// someone's ship's hull a crewmate mended (`o`, `k`, `n`), taken on her row here and by her owner's page; `shot`, a cannon ball fired
// from a ship, for the others to fly; `arm`, the weapon in their hand and its level; `atk`, an attack they made, for
// the others to play its effects. The latest `arm` of each player here is kept (never saved) and goes in the state.
//
// The ships are instances (docs: AGENTS.md, Valhodl): one ship and one rowboat a player at most, taken from a stand
// that stays where it is. A ship goes as her owner steps off her, or `GRACE` after their page is gone if it has not come
// back and told of her again (a dropped connection leaves her, and whoever is aboard, where they are); a rowboat outlasts
// its owner's page. Each is kept while it is used and for `TTL` after that, and saved with the record so a restart keeps
// them (the kind's `keepMs`); one past its time goes, checked as the land ticks and as someone joins, never on a timer. Each row names its owner's
// account and display name, as the island's presence does.
//
// And it runs the land's enemy ships (src/js/keep-sea-sim.js, imported unchanged: the raiders of no quest), so every
// player sees the same: while they are awake it ticks (`tickMs`) and sends the state, the raiders' rows and
// their latest events among it (`sea`: `rows`, `ev`), `stateEvery` ticks. Their marks are the ships and rowboats
// somebody steers or rows (`helm`). A page's hit on a raider comes as `hit { r, n, mine }` (`mine`: their own gun's),
// and a raider sunk names whose it was.
//
// And the land's enemies on Outpost Island and in Cold Storj's yard (src/js/keep-foes-sim.js, imported unchanged), their
// rows and latest events in the state as `land`. Their marks are the players on foot in the yard, each one's page
// saying where it stands (`pos { x, y, z }`, a few times a second near an enemy's post or the ShipWars dock, `{ off: 1 }` once it is no longer there); a page's
// blow on one comes as `fhit { f, n, push, dx, dz, hold, ash, mine }`, and the one that brings it down names whose it
// was.
//
// And ShipWars (src/js/keep-shipwars.js, imported unchanged): the faction sea battle run from the ShipWars dock. A
// page joins the next match or the one under way with `swjoin { f }` (0 or 1, or -1 for either side), wherever in the
// land it is, gives its place up with `swleave`, and sends `swready { on }` to start sooner; in a match `swhere` (its
// player is aboard, every few seconds), `swship { s, x, z, yaw, v }` (a captain's ship, while they have her helm), `swhit { s, n, f }` (a ball of theirs that met an enemy ship, `f` the ship it left from, checked
// and taken off her hull here; `{ i, n, f }` one that met the fort of island `i`), `swmend { s, n }` `swfit { s, h, g, v }` (a captain's ranks of hull, guns and sails, no higher than their saved progress has),
// `swact { s, a }` (one of the helm's five, if their saved progress has it), `swram { s, o }` (her bow against enemy ship `o`), `swpaid { n }` (this page has paid its player what match `n` owed them, `swdue` in their state till then) and `swgun { s, g }` / `{ off }`. The state carries the match as
// `sw` (to a page whose visitor is neither in it nor near its arena or its dock, only its phase, clock, score, islands and lobby:
// `brief`) and the leaderboard as `swb` (worker/src/shipwars.js: each faction's wins and losses and its top players),
// read from D1 as anybody first comes by the dock and after each match, whose result, if both factions had a player for
// half of it, is recorded there once. While a match runs
// the raiders keep out of its arena.
//
// And the enemies of the caves beneath Cold Storj (src/js/keep-beneath-foes.js, run by the same
// keep-foes-sim.js in that place): a page whose visitor is in them says where they stand (`cavepos { x, y, z }` in
// the halls' coordinates, a few times a second, `{ off: 1 }` once they are not) and what its blows do (`cavehit`, as
// `fhit`). Their rows and events go as `cave: { rows, ev, boss }` to those pages and no other, and they are stepped only while
// somebody is there or one has fallen and is due back. `boss` is the fight in the Frost Warden's arena at their end
// (src/js/keep-boss.js, `state`), `who` with each one's name; `cavepos`'s `own` says a player has an ice die already, and
// `cavedie` asks for the one a win there owes them.
import "../../../src/js/math.js";

import "../../../src/js/keep-progress.js";

import "../../../src/js/keep-layout.js";

import "../../../src/js/keep-sea-sim.js";

import "../../../src/js/keep-foes-sim.js";

import "../../../src/js/keep-shipwars.js";

import "../../../src/js/keep-beneath-layout.js";

import "../../../src/js/keep-halls-layout.js";

import "../../../src/js/keep-beneath-foes.js";

import "../../../src/js/keep-boss.js";
import { savedProgress } from "../keep-progress.js";
import { record as recordMatch, board as readBoard } from "../shipwars.js";

const PROG = globalThis.BL.keepProgress, CAP = PROG.CAP, SEA = globalThis.BL.keepSeaSim, SEA_LEVEL = globalThis.BL.keepLayout.SEA, LAND = globalThis.BL.keepFoesSim, SW = globalThis.BL.keepShipWars, { arena: ARENA, clear: ARENA_CLEAR } = globalThis.BL.keepLayout.SHIPWARS;
// ShipWars' arena and `clear` m round it, which the raiders keep out of while it is closed; and how long either way a
// player's ship may be, whatever its kind, as one left in it is moved out.
const SHUN = { x: ARENA.x, z: ARENA.z, r: ARENA.r + ARENA_CLEAR }, OWN_REACH = { row: 3, small: 6.5, large: 25, galleon: 37.5 }, CLEAR_AT = { x: 0, z: 0 };
// Somebody this near the ShipWars dock's board keeps its lobby running.
const DOCK = globalThis.BL.keepLayout.SHIPWARS.board, DOCK_NEAR = 100;
// And somebody within `WATCH` m of the arena's edge gets the whole match, as those in it do.
const WATCH = 420;
const RAIDERS = SEA.SHARED().length, FOES = LAND.posts().length;
// The caves beneath Cold Storj: their enemies and the bounds of a place in them.
const CAVES = globalThis.BL.keepBeneathFoes, CAVE_FOES = CAVES.posts().length, CAVE_BOX = CAVES.BOX, CAVES_UNDER = globalThis.BL.keepHallsLayout.BENEATH.under, BOSS = globalThis.BL.keepBoss;
// The Frost Warden's arena: which enemy he is and which waits in it before him, the hallway he comes out of, and the caves' own frame.
const { inArena, ARENA: { hall: HALLWAY } } = globalThis.BL.keepBeneathLayout, WARDEN = CAVES.posts().findIndex((q) => q.kind === "frostwarden"), GUARD = CAVES.posts().findIndex((q) => q.guard), { x: CAVE_X, z: CAVE_Z } = globalThis.BL.keepHallsLayout.BENEATH;
// How long a player's saved progress, once read, is gone by without another look, where it falls short of what they ask.
const SAVED_MS = 10000;
// A stand's word lasts this long without another (a page gone quiet is no mark).
const STAND_MS = 3000;
// What a relayed message may carry: the land's bounds (with room to spare), the kinds of ship, the most guns one
// carries, the weapons and their levels, and the moves an attack is.
const SPAN = 2000, HALLS_X = 3600, KINDS = ["small", "large", "galleon", "row"], GUNS = 32, WEAPONS = ["sword", "axe", "wand", "die", "cdie"], LEVEL_MAX = 3;
const MOVES = ["cut", "release", "cast", "charge", "blast", "cancel", "hold", "unhold", "portal", "portalshut"];
// A ship unused this long goes; at most this many in the land at once (one ship and one rowboat a player).
const PLAYERS = 128, TTL = 60 * 60000, SHIPS_MAX = 2 * PLAYERS;
// A page draws another's ship within 400 m (scene-keep.js `SHOW`): a blow or a ball this far from where a player last
// was is nothing they could see or hear, and a ship this far off can wait for the state's next `ROSTER_MS`.
const HEAR = 800;
// The state sent as the land ticks carries the ships, their guns, and everyone's weapon and level this often: a change
// of them is handed on as it is made to all but those too far off (`hears`).
const ROSTER_MS = 2000;
// The attacks one too far off to see is not told of: the ones that only begin something. What ends a held strike or a
// spell (`unhold`, `cancel`, `blast`) goes to all, or one heard near and ended far away would never end.
const BEGINS = ["cut", "cast", "charge", "hold"];
// Where somebody stands aboard goes to all this often, as every page counts each ship's crew by it (scene-keep.js
// `crewOf`, which forgets one unheard for 3 s).
const CREW_MS = 1000;
// A ship whose owner's page is gone waits this long for it, past game-net.js's longest wait between tries.
const GRACE = 30000;
const num = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v * 100) / 100)) : null;
// A heading, however many times round a page has counted it.
const turn = (v) => typeof v === "number" && Number.isFinite(v) ? num(Math.atan2(Math.sin(v), Math.cos(v)), -4, 4) : null;
// A ship's mending rings (`dm`), where she was struck and how much she lost there: [along, across, points] each, in her
// own frame, at most `RINGS` of them; anything else is no rings at all.
const RINGS = 8, REACH = 80;
const ringsOf = (dm) => {
  if (!Array.isArray(dm) || !dm.length || dm.length > RINGS * 3 || dm.length % 3) return null;
  const out = [];
  for (let i = 0; i < dm.length; i += 3) {
    const a = num(dm[i], -REACH, REACH), c = num(dm[i + 1], -REACH, REACH), n = dm[i + 2];
    if (a === null || c === null || !Number.isInteger(n) || n < 1 || n > 30) return null;
    out.push(a, c, n);
  }
  return out;
};
const shipOf = (m) => {
  if (!KINDS.includes(m.k)) return null;
  if (m.off) return { t: "ship", k: m.k, off: true };
  const x = num(m.x, -SPAN, SPAN), z = num(m.z, -SPAN, SPAN), yaw = turn(m.yaw), v = num(m.v, -40, 40), hp = Number.isInteger(m.hp) && m.hp >= 0 && m.hp <= 30 ? m.hp : null, sink = num(m.sink, -1, 30);
  return x === null || z === null || yaw === null || v === null || hp === null || sink === null ? null : { t: "ship", k: m.k, x, z, yaw, v, hp, sink, helm: m.helm === true || m.helm === 1, use: m.use === true || m.use === 1, ...((num(m.sm ?? 0, 0, 30) ?? 0) > 0 ? { sm: num(m.sm, 0, 30) } : {}), ...(ringsOf(m.dm) ? { dm: ringsOf(m.dm) } : {}), max: Number.isInteger(m.max) && m.max >= 1 && m.max <= 30 ? m.max : 30 };
};
const mendOf = (m) => Number.isSafeInteger(m.o) && m.o > 0 && KINDS.includes(m.k) && m.k !== "row" && Number.isInteger(m.n) && m.n >= 1 && m.n <= 3 ? { t: "mend", o: m.o, k: m.k, n: m.n, ...(Number.isInteger(m.i) && m.i >= 0 && m.i < RINGS ? { i: m.i } : {}) } : null;
const gunOf = (m) => {
  if (m.off) return { t: "gun", off: true };
  return Number.isSafeInteger(m.o) && m.o > 0 && KINDS.includes(m.k) && m.k !== "row" && Number.isInteger(m.g) && m.g >= 0 && m.g < GUNS ? { t: "gun", o: m.o, k: m.k, g: m.g } : null;
};
// Where a player stands on a ship's deck (`deck`): her owner and kind (`o`, `k`) or the ShipWars ship (`s`), and the
// player's place along, across and over her waterline and their heading off her bow, so every page carries them on her
// deck as it draws her.
const deckOf = (m) => {
  if (m.off) return { t: "deck", off: true };
  const a = num(m.a, -REACH, REACH), c = num(m.c, -REACH, REACH), y = num(m.y, -REACH, REACH), ry = turn(m.ry);
  if (a === null || c === null || y === null || ry === null) return null;
  if (Number.isInteger(m.s) && m.s >= 0 && m.s < 64) return { t: "deck", s: m.s, a, c, y, ry };
  return Number.isSafeInteger(m.o) && m.o > 0 && KINDS.includes(m.k) && m.k !== "row" ? { t: "deck", o: m.o, k: m.k, a, c, y, ry } : null;
};
const shotOf = (m) => {
  const x = num(m.x, -SPAN, SPAN), y = num(m.y, -200, 400), z = num(m.z, -SPAN, SPAN), vx = num(m.vx, -200, 200), vy = num(m.vy, -200, 200), vz = num(m.vz, -200, 200);
  return x === null || y === null || z === null || vx === null || vy === null || vz === null ? null : { t: "shot", x, y, z, vx, vy, vz, f: m.f === 2 || m.f === 3 ? m.f : m.f === true || m.f === 1, g: num(m.g ?? 20, 1, 40) };
};
const armOf = (m) => WEAPONS.includes(m.id) && Number.isInteger(m.level) && m.level >= 1 && m.level <= LEVEL_MAX ? { t: "arm", id: m.id, level: m.level } : m.id === null ? { t: "arm", id: null, level: 1 } : null;
const atkOf = (m) => {
  // A portal, open where it says and shut early, is the dice's alone (the ice die's and the Citadel Dice's).
  if (!MOVES.includes(m.k) || m.k.startsWith("portal") && m.w !== "die" && m.w !== "cdie") return null;
  // The halls' coordinates run out past the land's, to the caves beneath Cold Storj.
  const x = num(m.x, -SPAN, HALLS_X), y = num(m.y, -200, 400), z = num(m.z, -SPAN, SPAN), yaw = turn(m.yaw);
  if (x === null || y === null || z === null || yaw === null) return null;
  const out = { t: "atk", k: m.k, x, y, z, yaw, step: Number.isInteger(m.step) && m.step >= -1 && m.step <= 7 ? m.step : 0, charge: num(m.charge, 0, 1) ?? 0, held: num(m.held, 0, 30) ?? 0 };
  if (m.dx !== undefined) { const dx = num(m.dx, -1, 1), dy = num(m.dy, -1, 1), dz = num(m.dz, -1, 1); if (dx === null || dy === null || dz === null) return null; out.dx = dx; out.dy = dy; out.dz = dz; }
  if (WEAPONS.includes(m.w)) out.w = m.w;
  if (Number.isInteger(m.lv) && m.lv >= 1 && m.lv <= LEVEL_MAX) out.lv = m.lv;
  return out;
};

// A ShipWars match ship's index: at most a ship for every player a side.
const SW_ISLES = globalThis.BL.keepLayout.SHIPWARS.reef.filter((q) => q.ring).length;
const swShip = (s) => Number.isInteger(s) && s >= 0 && s < SW.MAX_SIDE * 2;
/** A page's message as the land reads it: false for one that is not a message at all, null for one to ignore. */
const parse = (m) => {
  if (!m || typeof m !== "object" || Array.isArray(m) || typeof m.t !== "string") return false;
  if (m.t === "here") return { t: "here" };
  if (m.t === "lv") return Number.isInteger(m.lv) && m.lv >= 1 && m.lv <= CAP ? { t: "lv", lv: m.lv, ...(Number.isInteger(m.posts) ? { posts: m.posts } : {}) } : null;
  if (m.t === "ship") return shipOf(m);
  if (m.t === "gun") return gunOf(m);
  if (m.t === "mend") return mendOf(m);
  if (m.t === "shot") return shotOf(m);
  if (m.t === "deck") return deckOf(m);
  if (m.t === "arm") return armOf(m);
  if (m.t === "atk") return atkOf(m);
  if (m.t === "pos") {
    if (m.off) return { t: "pos", off: true };
    const x = num(m.x, -SPAN, SPAN), y = num(m.y, -200, 400), z = num(m.z, -SPAN, SPAN);
    return x === null || y === null || z === null ? null : { t: "pos", x, y, z };
  }
  if (m.t === "cavepos") {
    if (m.off) return { t: "cavepos", off: true };
    const x = num(m.x, CAVE_BOX.x0, CAVE_BOX.x1), y = num(m.y, -200, 400), z = num(m.z, -CAVE_BOX.z, CAVE_BOX.z);
    return x === null || y === null || z === null ? null : { t: "cavepos", x, y, z, own: m.own === true || m.own === 1 };
  }
  if (m.t === "cavedie") return { t: "cavedie" };
  if (m.t === "fhit" || m.t === "cavehit") {
    if (!Number.isInteger(m.f) || m.f < 0 || m.f >= (m.t === "fhit" ? FOES : CAVE_FOES)) return null;
    const n = num(m.n ?? 0, 0, 64), push = num(m.push ?? 0, 0, 8), dx = num(m.dx ?? 0, -1, 1), dz = num(m.dz ?? 0, -1, 1), hold = num(m.hold ?? 0, 0, 2);
    return n === null || push === null || dx === null || dz === null || hold === null ? null : { t: m.t, f: m.f, n, push, dx, dz, hold, ash: m.ash === true, mine: m.mine === true };
  }
  if (m.t === "swjoin") return m.f === 0 || m.f === 1 || m.f === -1 ? { t: "swjoin", f: m.f } : null;
  if (m.t === "swleave" || m.t === "swhere") return { t: m.t };
  if (m.t === "swready") return { t: "swready", on: m.on === true || m.on === 1 };
  if (m.t === "swship") {
    const x = num(m.x, -SPAN, SPAN), z = num(m.z, -SPAN, SPAN), yaw = turn(m.yaw), v = num(m.v, -40, 40);
    return !swShip(m.s) || x === null || z === null || yaw === null || v === null ? null : { t: "swship", s: m.s, x, z, yaw, v };
  }
  if (m.t === "swhit" && m.i !== undefined) return Number.isInteger(m.i) && m.i >= 0 && m.i < SW_ISLES && m.n === 1 && (m.f === undefined || swShip(m.f)) ? { t: "swhit", i: m.i, n: 1, f: m.f } : null;
  if (m.t === "swhit") return swShip(m.s) && typeof m.n === "number" && m.n > 0 && m.n <= 2 && (m.f === undefined || swShip(m.f)) ? { t: "swhit", s: m.s, n: m.n, f: m.f } : null;
  if (m.t === "swmend") return swShip(m.s) && Number.isInteger(m.n) && m.n >= 1 && m.n <= 3 ? { t: "swmend", s: m.s, n: m.n } : null;
  if (m.t === "swfit") return swShip(m.s) && [m.h, m.g, m.v].every((n) => Number.isInteger(n) && n >= 0 && n <= 3) ? { t: "swfit", s: m.s, h: m.h, g: m.g, v: m.v } : null;
  if (m.t === "swact") return swShip(m.s) && SW.ACT_IDS.includes(m.a) ? { t: "swact", s: m.s, a: m.a } : null;
  if (m.t === "swpaid") return Number.isSafeInteger(m.n) && m.n > 0 ? { t: "swpaid", n: m.n } : null;
  if (m.t === "swram") return swShip(m.s) && swShip(m.o) ? { t: "swram", s: m.s, o: m.o } : null;
  if (m.t === "swgun") return m.off ? { t: "swgun", off: true } : swShip(m.s) && Number.isInteger(m.g) && m.g >= 0 && m.g < GUNS ? { t: "swgun", s: m.s, g: m.g } : null;
  if (m.t === "hit") return Number.isInteger(m.r) && m.r >= 0 && m.r < RAIDERS && typeof m.n === "number" && m.n > 0 && m.n <= 20 ? { t: "hit", r: m.r, n: m.n, mine: m.mine === true } : null;
  return null;
};

const create = (at, env) => {
  const levels = new Map(), arms = new Map(), here = new Set();
  // ShipWars (src/js/keep-shipwars.js): the match, each player's name for it, and the leaderboard as last read.
  const seq = Date.now(), sw = SW.create({ seed: ((seq * 13) & 0x7fffffff) || 1, seq }), names = new Map(), db = env && env.DB;
  const records = env?.VALHODL_RECORDS || (db && {
    board: () => readBoard(db), record: result => recordMatch(db, result), progress: id => savedProgress(db, id)
  });
  let swBoard = null, boardAsked = false;
  const loadBoard = () => { boardAsked = true; if (records) records.board().then((b) => { swBoard = b; }, () => { boardAsked = false; }); };
  // A match's result goes on the leaderboard once, and the board is read again.
  const settle = () => {
    const r = sw.takeResult();
    if (r && r.winner && records) records.record(r).then(loadBoard, () => {});
  };
  // Each player's progress as their account has it saved (D1 `keep_progress`), which their ship's upgrades and the helm's
  // abilities in a match are held to: `use(p)` at once with what was last read, if it is `enough` for what they ask or
  // was read just now, else once it is read again. Never, while it cannot be read; with no database, as one who has nothing.
  const saves = new Map();
  const withSaved = (id, now, enough, use) => {
    const k = saves.get(id);
    if (k && k.p && !k.load && (enough(k.p) || now - k.at < SAVED_MS)) { use(k.p); return; }
    const rec = k && k.load ? k : { at: now, p: null, load: null };
    if (!rec.load) {
      saves.set(id, rec);
      rec.load = (records ? records.progress(id) : Promise.resolve(PROG.fresh())).then((p) => { rec.p = p; rec.load = null; return p; }, () => { if (saves.get(id) === rec) saves.delete(id); return null; });
    }
    rec.load.then((p) => { if (p) { shared = null; use(p); } });
  };
  const RANKED = [["h", "hull"], ["g", "guns"], ["v", "sails"]];
  const mayAct = (p, a) => PROG.shipLevelOf(p.shipXp) >= PROG.ACT_LEVEL[a] && (!Object.hasOwn(PROG.GEAR, a) || p.gear.includes(a));
  // `owner:kind` → { owner, name, k, x, z, yaw, v, hp, sink, helm, at }; `owner:kind:gun` → the account manning it.
  const ships = new Map(), guns = new Map();
  // The raiders' seed is fixed, so one put somewhere at random lies in the same place after every restart.
  const sea = SEA.create({ seed: 1, seq }), land = LAND.create({ seed: ((seq * 7) & 0x7fffffff) || 1, seq }), stands = new Map();
  // The caves' enemies, and where each player down there stands.
  const cave = LAND.create({ seed: ((seq * 5) & 0x7fffffff) || 1, seq, posts: CAVES.posts(), world: CAVES.world }), caveStands = new Map();
  // And the fight in the Frost Warden's arena (src/js/keep-boss.js), over those of them that are in it.
  const boss = BOSS.create({ boss: cave.foes[WARDEN], guard: cave.foes[GUARD], summons: cave.foes.filter((k) => k.from === CAVES.WITH), x: CAVE_X, z: CAVE_Z, rand: Math.random, isUp: (k) => !k.off && k.dead < 0, free: (k) => k.off,
    stand: (k) => cave.stand(k.f), roar: (k) => cave.roar(k.f), drop: (k, x, z, yaw) => cave.drop(k.f, x, z, yaw), fell: (k) => { cave.hurt(k.f, 64, 0); }, clear: (k) => cave.clear(k.f) });
  const bossLook = () => { const s = boss.state(); s.who = s.who.map((id) => [id, names.get(id) || ""]); return s; };
  // Whose pages know the land's enemies by this list: `f` is an enemy's place in it and its only name, so a page left
  // open from before the list changed length, which names no `posts` or another count with its `lv`, is sent none and strikes none
  // (its own play on until it is loaded again).
  const posted = new Set();
  // `unsaved`: a ship's row changed since the land last ran down. `shared`, `sharedCave` and `sharedBrief`: what every
  // page gets (the third those in the caves, the last a battle's word to those far from it), built once for the pages of one broadcast (`sharedAt`) and dropped by whatever may change it.
  let last = 0, unsaved = false, shared = null, sharedCave = null, sharedBrief = null, sharedAt = -1, lean = false, rosterAt = 0;
  // When each player's place aboard last went to everyone, and the messages that do.
  const deckAt = new Map(), toAll = new WeakSet();
  // Every ship and rowboat somebody is out at sea on (at her helm or oars, or for a ship, `use`, on her deck or at one of
  // her guns), as the raiders hunt them: a ship's helm a little over the water, a rowboat's thwart lower.
  // One under a smoke screen its page laid (`sm` on its `ship`, seconds left) is hunted but not fired on.
  const targets = (now = Date.now()) => {
    const out = [];
    for (const s of ships.values()) if ((s.helm || s.use) && s.sink < 0) out.push({ id: s.owner, x: s.x, z: s.z, yaw: s.yaw, v: s.v, y: SEA_LEVEL + (s.k === "row" ? 0.4 : 1.2), r: s.k === "row" ? 2.5 : 4, smoke: (s.smoke || 0) > now });
    return out;
  };
  // Ships unused past their time go, or whose owner's page has been gone (`left`) past its own, and the guns of a ship gone
  // are let go.
  const expire = (now) => {
    let gone = false;
    for (const [key, s] of ships) if (now - s.at >= TTL || s.left && now - s.left >= GRACE) { ships.delete(key); gone = true; }
    if (gone) for (const key of guns.keys()) if (!ships.has(key.slice(0, key.lastIndexOf(":")))) guns.delete(key);
    return gone;
  };
  const freeGuns = (id) => { for (const [key, by] of guns) if (by === id) guns.delete(key); };
  const byDock = () => { for (const s of stands.values()) if (Math.hypot(s.x - DOCK.x, s.z - DOCK.z) < DOCK_NEAR) return true; return false; };
  // Players' ships and boats left lying in ShipWars' arena while a battle is on in it, nobody using them, are moved out;
  // one in use is her own page's to move (scene-keep.js `swClear`).
  const clearArena = () => {
    for (const s of ships.values()) if (!s.helm && !s.use && Math.hypot(s.x - ARENA.x, s.z - ARENA.z) < ARENA.r + OWN_REACH[s.k]) { SW.clearOf(s.x, s.z, OWN_REACH[s.k], CLEAR_AT); s.x = CLEAR_AT.x; s.z = CLEAR_AT.z; unsaved = true; }
  };
  // Whether anything in the land needs the tick.
  // Whether player `id` is in the match, waiting for the next, or where it can be seen: on foot by its dock or its arena, or their ship out there.
  const watches = (id) => {
    if (sw.factionOf(id) >= 0) return true;
    const s = stands.get(id), out = (q) => Math.hypot(q.x - ARENA.x, q.z - ARENA.z) < ARENA.r + WATCH;
    if (s && (out(s) || Math.hypot(s.x - DOCK.x, s.z - DOCK.z) < DOCK_NEAR)) return true;
    for (const q of ships.values()) if (q.owner === id && out(q)) return true;
    return false;
  };
  const waiting = () => { for (const s of ships.values()) if (s.left) return true; return false; };
  const live = (now) => !sea.asleep || waiting() || guns.size > 0 || sw.phase !== SW.PHASE.idle || byDock() || targets(now).length > 0 || land.busy([...stands.values()]) || boss.busy || cave.busy([...caveStands.values()]);
  // What a relayed message hands on: itself less its type.
  const relay = (m) => { const { t, ...rest } = m; return { relay: { t, ...rest } }; };
  // A player's level as their page says: a rise counts as a level-up for the others' beams.
  const level = (p, lv) => {
    const was = levels.get(p.id);
    if (was && was.lv === lv) return false;
    levels.set(p.id, { lv, ups: was ? was.ups + (lv > was.lv ? 1 : 0) : 0 });
    return true;
  };
  const ship = (p, m, now) => {
    const key = p.id + ":" + m.k;
    unsaved = true;
    if (m.off) {
      ships.delete(key);
      for (const g of guns.keys()) if (g.startsWith(key + ":")) guns.delete(g);
      return relay(m);
    }
    if (!ships.has(key) && ships.size >= SHIPS_MAX) return null;
    const was = ships.get(key);
    ships.set(key, { owner: p.id, name: p.display || p.login || "", k: m.k, x: m.x, z: m.z, yaw: m.yaw, v: m.v, hp: m.hp, max: m.max, sink: m.sink, helm: m.helm, use: m.use, smoke: m.sm > 0 ? now + m.sm * 1000 : 0, at: m.helm || m.use || !was ? now : was.at });
    return relay(m);
  };
  // A crewmate's mending of someone's ship: a point back on her hull here (her owner's page, if open, takes it too and
  // says her hull from then on), and handed on.
  const mend = (m) => {
    const s = ships.get(m.o + ":" + m.k);
    if (!s || s.sink >= 0) return null;
    s.hp = Math.min(s.max || 30, s.hp + m.n);
    unsaved = true;
    return relay(m);
  };
  const gun = (p, m) => {
    freeGuns(p.id);
    if (m.off) return relay(m);
    const key = m.o + ":" + m.k + ":" + m.g;
    if (!ships.has(m.o + ":" + m.k) || guns.has(key)) return null;
    guns.set(key, p.id);
    return relay(m);
  };
  // A row each, in the state: `[owner, kind, x, z, yaw, v, hp, sink, helm, name, max]`.
  const shipRows = () => [...ships.values()].map((s) => [s.owner, s.k, s.x, s.z, s.yaw, s.v, s.hp, s.sink, s.helm ? 1 : 0, s.name, s.max]);
  const roster = () => ({ lv: [...levels].map(([id, l]) => [id, l.lv, l.ups]),
    ships: shipRows(), guns: [...guns].map(([key, by]) => { const [o, k, g] = key.split(":"); return [by, +o, k, +g]; }),
    arms: [...arms].map(([id, a]) => [id, a.id, a.level]) });
  const state = (brief = false) => ({ ...(brief ? {} : roster()),
    sea: { rows: sea.rows(), ev: sea.events.slice(-16) }, land: { rows: land.rows(), ev: land.events.slice(-24) },
    sw: sw.state(), swb: swBoard });
  return {
    // True when somebody here has no level (an object that slept forgot them): the state goes to everyone, and each page
    // it lacks says its own again.
    join: (p, now = Date.now()) => { shared = null; lean = false; here.add(p.id); expire(now); for (const id of here) if (id !== p.id && !levels.has(id)) return true; return false; },
    leave: (p, now = Date.now()) => {
      shared = null; lean = false; rosterAt = 0; deckAt.delete(p.id);
      stands.delete(p.id); levels.delete(p.id); arms.delete(p.id); here.delete(p.id); freeGuns(p.id);
      caveStands.delete(p.id); saves.delete(p.id); posted.delete(p.id);
      sw.gone(p.id); sw.ungun(p.id);
      // Their ship lies still, her crew aboard, for their page to come back and tell of her (`ship`) within `GRACE`; their
      // rowboat stays where it lies.
      for (const s of ships.values()) if (s.owner === p.id) { s.helm = s.use = false; if (s.k !== "row") { s.v = 0; s.left = now; unsaved = true; } }
      return true;
    },
    /** A page's message, read by `parse`: true when the state should go out and be saved now, `{ relay }` for one
     *  handed on to the other pages alone. */
    message: (p, m, now = Date.now()) => {
      // Anyone heard from is in the land: an object woken from sleep has its sockets back but no `join` for them.
      here.add(p.id);
      shared = null; lean = false;
      names.set(p.id, p.display || p.login || "");
      sw.back(p.id);
      if (m.t === "swjoin") { withSaved(p.id, now, () => true, () => {}); sw.join(p.id, m.f, names.get(p.id)); return false; }
      if (m.t === "swleave") { sw.leave(p.id); return false; }
      if (m.t === "swhere") { sw.here(p.id); return false; }
      if (m.t === "swready") { sw.ready(p.id, m.on); return false; }
      if (m.t === "swship") { sw.move(p.id, m.s, m.x, m.z, m.yaw, m.v, now / 1000); return false; }
      if (m.t === "swhit") { sw.hit(p.id, m.s, m.n, m.f, m.i); settle(); return false; }
      if (m.t === "swmend") { sw.mend(p.id, m.s, m.n); return false; }
      if (m.t === "swfit") { withSaved(p.id, now, (q) => RANKED.every(([f, id]) => m[f] <= PROG.bestRank(q, id)), (q) => { const [h, g, v] = RANKED.map(([f, id]) => Math.min(m[f], PROG.bestRank(q, id))); sw.fit(p.id, m.s, h, g, v); }); return false; }
      if (m.t === "swact") { withSaved(p.id, now, (q) => mayAct(q, m.a), (q) => { if (mayAct(q, m.a)) sw.act(p.id, m.s, m.a); }); return false; }
      if (m.t === "swpaid") { sw.paid(p.id, m.n); return false; }
      if (m.t === "swram") { sw.ram(p.id, m.s, m.o); settle(); return false; }
      if (m.t === "swgun") { if (m.off) sw.ungun(p.id); else sw.gun(p.id, m.s, m.g); return false; }
      if (m.t === "ship") return ship(p, m, now);
      // The next state lists the guns: only it tells a page of its own (a relay skips whoever said it).
      if (m.t === "gun") { rosterAt = 0; return gun(p, m); }
      if (m.t === "mend") return mend(m);
      if (m.t === "shot") return relay(m);
      if (m.t === "deck") {
        const told = relay(m);
        if (now - (deckAt.get(p.id) || 0) >= CREW_MS) { deckAt.set(p.id, now); toAll.add(told.relay); }
        return told;
      }
      if (m.t === "arm") { arms.set(p.id, m); return relay(m); }
      if (m.t === "atk") return relay(m);
      if (m.t === "pos") { if (m.off) stands.delete(p.id); else stands.set(p.id, { id: p.id, x: m.x, y: m.y, z: m.z, at: Date.now() }); return false; }
      if (m.t === "cavepos") { if (m.off) caveStands.delete(p.id); else caveStands.set(p.id, { id: p.id, x: m.x, y: m.y, z: m.z, own: m.own, at: now }); return false; }
      // Only from somebody down there.
      if (m.t === "cavehit") { if (caveStands.has(p.id)) cave.hurt(m.f, m.n, m.mine ? p.id : 0, m.push, m.dx, m.dz, m.hold, m.ash); return false; }
      // The die the win owes them, from beside one; the state goes out at once to say so.
      if (m.t === "cavedie") {
        const s = caveStands.get(p.id);
        return !!s && now - s.at <= STAND_MS && boss.take(p.id, s.x - CAVE_X, s.z - CAVE_Z) >= 0;
      }
      if (m.t === "fhit") { if (posted.has(p.id)) land.hurt(m.f, m.n, m.mine ? p.id : 0, m.push, m.dx, m.dz, m.hold, m.ash); return false; }
      // A hit while the raiders sleep: no tick will send or save it, so the state goes out and is saved now (one that
      // sinks her wakes the ticks until she is gone).
      if (m.t === "hit") { const asleep = sea.asleep, hit = sea.hit(m.r, m.n, m.mine ? p.id : 0); if (hit && !asleep) unsaved = true; return hit && asleep; }
      expire(now);
      if (m.t === "lv" && m.posts === FOES) posted.add(p.id);
      return m.t === "lv" ? level(p, m.lv) : ships.size > 0;
    },
    /** The raiders run on to now; the state goes out `stateEvery` ticks. */
    step: (now) => {
      const dt = last ? Math.min(1, (now - last) / 1000) : 0; last = now;
      shared = null;
      let gone = expire(now);
      sea.step(dt, targets(now), SW.closed(sw.phase) ? SHUN : null);
      if (sw.phase === SW.PHASE.battle) clearArena();
      const on = [];
      for (const [id, s] of stands) if (now - s.at > STAND_MS) stands.delete(id); else { s.name = names.get(id) || ""; on.push(s); }
      land.step(dt, on);
      for (const [id, s] of caveStands) if (now - s.at > STAND_MS) caveStands.delete(id);
      const below = [...caveStands.values()];
      // The caves' shape is every room's in this isolate: this one's own hallway gate, before anything walks by it.
      HALLWAY.shut = boss.sealed;
      if (cave.busy(below)) cave.step(dt, below);
      boss.step(dt, below.filter((s) => s.y < CAVES_UNDER && inArena(s.x - CAVE_X, s.z - CAVE_Z)));
      sw.step(dt);
      settle();
      if (!boardAsked && byDock()) loadBoard();
      // The last tick before it goes quiet saves what changed.
      if (unsaved && !live(now)) { unsaved = false; gone = true; }
      lean = !gone && now - rosterAt < ROSTER_MS;
      return gone;
    },
    running: (now = Date.now()) => here.size > 0 && (unsaved || live(now)),
    /** The land as everyone gets it. */
    state: () => state(),
    /** Whether player `id` may be near enough to see or hear what another did: only the start of a blow
     *  (`BEGINS`), a ball, a ship's moving or somebody on her deck (but for one a second, `CREW_MS`) is ever too far, and
     *  only from one who has said where they are. A portal joins places far apart, and a ship gone or sinking is told
     *  to all. */
    hears: (id, m, now = Date.now()) => {
      const at = m.t === "deck" ? ships.get(m.o + ":" + m.k) : m;
      if (!at || toAll.has(m)) return true;
      if (m.t === "ship" ? m.off || m.sink >= 0 : m.t === "atk" ? !BEGINS.includes(m.k) : m.t !== "shot" && m.t !== "deck") return true;
      const s = stands.get(id);
      if (s && now - s.at <= STAND_MS) return Math.hypot(s.x - at.x, s.z - at.z) < HEAR;
      for (const k of KINDS) { const q = ships.get(id + ":" + k); if (q && (q.helm || q.use)) return Math.hypot(q.x - at.x, q.z - at.z) < HEAR; }
      return true;
    },
    /** The land as one page gets it: the same, without the land's enemies until it has named them (`posted`), and the caves'
     *  enemies while they are down there, and what the last match of ShipWars owes its player until that is paid. */
    stateFor: (p, now = Date.now()) => {
      if (!shared || now !== sharedAt) { shared = state(lean); if (!lean) rosterAt = now; sharedBrief = sw.brief(shared.sw); sharedCave = caveStands.size ? { rows: cave.rows(), ev: cave.events.slice(-24), boss: bossLook() } : null; sharedAt = now; }
      return { ...shared, ...(p && !posted.has(p.id) ? { land: undefined } : {}), ...(p && shared.sw.phase === SW.PHASE.battle && !watches(p.id) ? { sw: sharedBrief } : {}), ...(p && caveStands.has(p.id) ? { cave: sharedCave } : {}), ...(p && sw.due(p.id) ? { swdue: sw.due(p.id) } : {}) };
    },
    motion: () => false,
    /** What a restart picks up, or null while no ship lies anywhere and no raider has stirred. */
    save: () => !ships.size && !sea.save() ? null : JSON.stringify({ ships: [...ships.values()], sea: sea.save() }),
    /** A saved record: the ships for as long as their own time lasts, a player's own ship `GRACE` past her last use, since
     *  whoever is still aboard tells of her again. */
    restore: (data, now = Date.now()) => {
      let snap = null;
      try { snap = JSON.parse(data); } catch { return false; }
      if (!snap || typeof snap !== "object") return false;
      if (snap.sea) sea.load(snap.sea);
      if (Array.isArray(snap.ships)) for (const s of snap.ships.slice(0, SHIPS_MAX)) {
        const m = s && typeof s === "object" && Number.isSafeInteger(s.owner) && s.owner > 0 && typeof s.at === "number" ? shipOf(s) : null;
        if (!m || m.off) continue;
        const left = m.k === "row" ? 0 : s.left > 0 ? s.left : s.at;
        if (now - s.at >= TTL || left && now - left >= GRACE) continue;
        ships.set(s.owner + ":" + m.k, { owner: s.owner, name: typeof s.name === "string" ? s.name.slice(0, 64) : "", k: m.k, x: m.x, z: m.z, yaw: m.yaw, v: 0, hp: m.hp, max: m.max, sink: m.sink, helm: false, at: s.at, ...(left ? { left } : {}) });
      }
      return true;
    },
    debug: { sea, land, cave, boss, caveStands, ships, guns, sw }
  };
};

export const keep = {
  id: "keep", code: 2, version: 1, venues: ["keep"], tickMs: 100, stateEvery: 2,
  // A record outlasts its players this long, for the ships left lying about.
  keepMs: TTL,
  limits: { sockets: PLAYERS, chars: 320 },
  buckets: { here: { rate: 0.1, burst: 2 }, lv: { rate: 0.2, burst: 4 }, ship: { rate: 24, burst: 24 }, gun: { rate: 2, burst: 4 }, mend: { rate: 1, burst: 3 }, shot: { rate: 12, burst: 20 }, deck: { rate: 12, burst: 16 }, arm: { rate: 1, burst: 4 }, atk: { rate: 10, burst: 10 }, hit: { rate: 10, burst: 10 }, pos: { rate: 6, burst: 8 }, fhit: { rate: 20, burst: 30 }, cavepos: { rate: 6, burst: 8 }, cavehit: { rate: 20, burst: 30 }, cavedie: { rate: 2, burst: 4 }, swready: { rate: 2, burst: 6 }, swjoin: { rate: 1, burst: 4 }, swleave: { rate: 1, burst: 4 }, swhere: { rate: 0.5, burst: 3 }, swship: { rate: 24, burst: 24 }, swhit: { rate: 16, burst: 24 }, swmend: { rate: 1, burst: 3 }, swgun: { rate: 2, burst: 4 }, swfit: { rate: 1, burst: 3 }, swact: { rate: 2, burst: 5 }, swram: { rate: 2, burst: 4 }, swpaid: { rate: 2, burst: 4 } },
  bucketOf: (t) => t === "here" || t === "lv" || t === "ship" || t === "gun" || t === "mend" || t === "shot" || t === "deck" || t === "arm" || t === "atk" || t === "hit" || t === "pos" || t === "fhit" || t === "cavepos" || t === "cavehit" || t === "cavedie" || t === "swready" || t === "swjoin" || t === "swleave" || t === "swhere" || t === "swship" || t === "swhit" || t === "swmend" || t === "swgun" || t === "swfit" || t === "swact" || t === "swram" || t === "swpaid" ? t : "here",
  parse, create
};
