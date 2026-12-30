// Block Frenzy's live round, the page's side of worker/src/block.js. The room's registry says who is seated and who
// hosts; the host's page runs block-sim.js and sends the whole visible state as a binary frame ten times a second, the
// guests send their sticks and buttons at SEND_HZ, and a page on the watch deck only listens. Every page's
// sim keeps "my Ooga is actors[0]": a seat (blue's then red's) is turned into that page's own actor order by `seatMap`,
// so the scene's rules for "me" stand unchanged. Frames carry seats, never a page's own numbering. Encode and decode
// write in place; only the session's control messages allocate.
(() => {
  "use strict";
  const BL = window.BL, W = BL.blockWire, SIM = BL.blockSim;
  // Every event block-sim emits, by index on the wire. An unlisted one is dropped; the suite checks the list is whole.
  // `rifle` and `unrifle` are no longer raised (the sniper rifle is always in hand); they keep their places.
  const EVENT_TYPES = ["goldhook", "gunfire", "boing", "boo", "build", "burn", "cache", "callride", "capture", "chute", "chuteoff", "clean", "climbed", "cooled", "edgedrop", "enemycat", "ghostback", "ghostpop", "go", "gold", "goldsteal", "gorillahit", "gorillahooked", "grab", "homers", "hookbite", "hookbounce", "hookget", "hookhide", "hookrelease", "hooksteal", "hookthrow", "hookwarn", "hopoff", "hopon", "jump", "jump2", "land", "landed", "launch", "lift", "mined", "miss", "net", "netsteal", "newblock", "pass", "pickup", "power", "puddle", "refill", "reload", "reloaded", "rescue", "respawn", "return", "set", "slip", "smash", "splat", "steady", "struggle", "thrown", "touchdown", "trap", "unnet", "unzip", "waiting", "win", "winded", "windup", "yank", "zip", "fire", "throw", "bonk", "boom", "pop", "breakfree", "letgo", "netmiss", "rifle", "unrifle", "drop", "knock", "escape", "timeout", "hookmiss", "ziptrap", "decoy", "decoyfade", "glitch", "zap", "mirage"];
  const EVENT_INDEX = new Map(EVENT_TYPES.map((t, i) => [t, i]));
  // Events the rules only ever raise for a real Ooga; the suite checks the list against block-sim.js.
  const ACTOR_EVENTS = ["goldhook", "boing", "boo", "build", "burn", "cache", "callride", "capture", "chute", "chuteoff", "clean", "climbed", "cooled", "edgedrop", "enemycat", "gold", "gorillahooked", "grab", "homers", "hookbite", "hookbounce", "hookget", "hookrelease", "hookthrow", "hopoff", "hopon", "jump", "jump2", "land", "launch", "lift", "netsteal", "pass", "pickup", "power", "puddle", "refill", "reload", "reloaded", "rescue", "respawn", "slip", "steady", "struggle", "thrown", "touchdown", "trap", "unnet", "unzip", "waiting", "win", "winded", "windup", "yank", "zip", "ziptrap", "glitch", "zap", "mirage"];
  const NEEDS_ACTOR = EVENT_TYPES.map(t => ACTOR_EVENTS.includes(t));
  const SHOT_KINDS = ["paint", "grenade", "rocket", "net", "sniper", "ak", "gold", "crate", "homer"];
  const FLAG_STATES = ["home", "carried", "dropped", "flying"];
  const NUMBERS = [["x", 64, 2], ["z", 64, 2], ["y", 64, 2], ["heading", 1000, 2], ["vx", 6, 1], ["vz", 6, 1], ["vy", 6, 1], ["moving", 20, 0],
    ["splat", 10, 0], ["guard", 10, 0], ["trapped", 10, 0], ["netted", 10, 0], ["boots", 10, 0], ["monkeys", 10, 0], ["knock", 10, 0], ["spooked", 10, 0], ["slip", 10, 0], ["cooldown", 20, 0], ["stamina", 20, 0], ["fuel", 20, 0], ["akReload", 20, 0], ["grabFill", 8, 0],
    ["flight", 1, 0], ["jumps", 1, 0], ["hk", 1, 0], ["hookT", 100, 0], ["hookLen", 4, 0], ["hook", 1, 0], ["grabbed", 1, 0], ["burnt", 1, 0], ["akMag", 1, 0], ["grenade", 1, 0], ["rocket", 1, 0], ["net", 1, 0], ["sniper", 1, 0], ["crates", 1, 0],
    ["captures", 1, 0], ["splats", 1, 0], ["hits", 1, 0], ["longShot", 1, 0], ["rescues", 1, 0], ["grabs", 1, 0]];
  const SWITCHES = ["crouch", "grounded", "jetting", "sprinting", "riding", "climbing", "holding", "tired", "gold", "bonked", "flung", "waiting"];
  const TEAM_CODE = t => t === "blue" ? 1 : t === "red" ? 2 : 0, TEAM_NAME = [null, "blue", "red"];
  const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
  // Seat to this page's actor index and back, for `size` a side and this page's own seat (-1 on the deck): its own side
  // first, its own Ooga at actor 0, so the scene's "me is actors[0]" holds for host, guest and watcher alike.
  const seatMap = (size, me) => {
    const n = size * 2, toLocal = new Array(n), toSeat = new Array(n);
    const ownFirst = me < size ? 0 : size, slot = me < 0 ? 0 : me % size;
    for (let s = 0; s < n; s++) {
      let local = ownFirst ? (s + size) % n : s;
      if (me >= 0) { if (local === slot) local = 0; else if (local === 0) local = slot; }
      toLocal[s] = local; toSeat[local] = s;
    }
    return { toLocal, toSeat, team: me >= size ? "red" : "blue" };
  };
  let dv = null, at = 0;
  const u8 = v => dv.setUint8(at++, clamp(Math.round(v), 0, 255));
  const i8 = v => dv.setInt8(at++, clamp(Math.round(v), -128, 127));
  const i16 = v => { dv.setInt16(at, clamp(Math.round(v), -32768, 32767), true); at += 2; };
  const u32 = v => { dv.setUint32(at, v >>> 0, true); at += 4; };
  const r8 = () => dv.getUint8(at++), r8s = () => dv.getInt8(at++), r16 = () => { const v = dv.getInt16(at, true); at += 2; return v; }, r32 = () => { const v = dv.getUint32(at, true); at += 4; return v; };
  const pos = (o) => { i16(o.x * 64); i16(o.y * 64); i16(o.z * 64); };
  const readPos = (o) => { o.x = r16() / 64; o.y = r16() / 64; o.z = r16() / 64; };
  const dark = (list) => { for (let i = 0; i < list.length; i++) u8(list[i].dark * 4); };
  const readDark = (list) => { for (let i = 0; i < list.length; i++) list[i].dark = r8() / 4; };
  const seatRef = (v, map) => u8(v == null || v < 0 ? 255 : map.toSeat[v]);
  const localRef = (map) => { const v = r8(); return v === 255 ? -1 : map.toLocal[v]; };
  const BUDGET = W.FRAME_MAX - 64, MAX_SHOTS = 32, MAX_EVENTS = 24;
  // Each actor: its numbers, two bytes of switches, its ride and rider, the hook's tip and end, and one byte for what
  // is in hand (`HELD`).
  const ACTOR_BYTES = NUMBERS.reduce((n, f) => n + (f[2] === 2 ? 2 : 1), 0) + 2 + 2 + 12 + 1;
  const ACTOR_AT = {}; NUMBERS.reduce((n, f) => { ACTOR_AT[f[0]] = n; return n + (f[2] === 2 ? 2 : 1); }, 0);
  const SWITCH_AT = NUMBERS.reduce((n, f) => n + (f[2] === 2 ? 2 : 1), 0);
  // A frame is the host's word: every count, enum and seat is checked against this page's pools before anything is
  // written, so a corrupt or hostile frame is dropped whole and never touches the sim. Allocates nothing.
  const validFrame = (v, sim, map) => {
    const len = v.byteLength, seats = map.toLocal.length, seatOk = b => b === 255 || b < seats, teamOk = b => b <= 2;
    let o = W.FRAME_HEADER;
    if (o + 14 > len || !teamOk(v.getUint8(o + 8))) return false;
    o += 14;
    for (let i = 0; i < 2; i++) { if (o + 8 > len || v.getUint8(o) >= FLAG_STATES.length || !seatOk(v.getUint8(o + 7))) return false; o += 8; }
    for (let s = 0; s < seats; s++) {
      if (o + ACTOR_BYTES > len) return false;
      const grabbed = v.getUint8(o + ACTOR_AT.grabbed), hk = v.getUint8(o + ACTOR_AT.hk), flight = v.getUint8(o + ACTOR_AT.flight);
      const ride = v.getUint8(o + SWITCH_AT + 2), rider = v.getUint8(o + SWITCH_AT + 3), carried = v.getUint16(o + SWITCH_AT, true) >> 14;
      const held = v.getUint8(o + ACTOR_BYTES - 1);
      if (grabbed > sim.gorillas.length || hk > 5 || flight > 2 || ride > seats || rider > seats || carried > 2 || (held >> 4) > SIM.WIELD.length || (held & 15) >= SIM.WIELD.length) return false;
      o += ACTOR_BYTES;
    }
    if (o + 4 > len) return false;
    const mask = v.getUint32(o, true);
    o += 4;
    for (let i = 0; i < 32; i++) if (mask >>> i & 1) { if (i >= sim.crates.length || o + 7 > len || !teamOk(v.getUint8(o))) return false; o += 7; }
    if (o + 1 > len) return false;
    let n = v.getUint8(o++);
    if (n > sim.shots.length) return false;
    for (let i = 0; i < n; i++) { if (o + 15 > len || v.getUint8(o) >= SHOT_KINDS.length || !teamOk(v.getUint8(o + 1)) || !seatOk(v.getUint8(o + 2))) return false; o += 15; }
    if (o + sim.gorillas.length * 10 + sim.ghosts.length * 9 + sim.decoys.length * 8 + (sim.decoys.length ? 1 : 0) + sim.hooks.length * 8 > len) return false;
    for (let i = 0; i < sim.gorillas.length; i++) { if (!seatOk(v.getUint8(o + 9))) return false; o += 10; }
    o += sim.ghosts.length * 9;
    if (sim.decoys.length) { if (v.getUint8(o++) > SIM.CONFIG.HALLU_GAP[1] * 4) return false; }
    for (let i = 0; i < sim.decoys.length; i++) { if (!teamOk(v.getUint8(o)) || v.getUint8(o + 7) > SIM.CONFIG.DECOY_S * 10) return false; o += 8; }
    for (let i = 0; i < sim.hooks.length; i++) { if (!seatOk(v.getUint8(o + 7))) return false; o += 8; }
    o += sim.traps.length + sim.caches.length + sim.peels.length + sim.puddles.length;
    if (o + sim.powers.length * 2 + 1 > len) return false;
    for (let i = 0; i < sim.powers.length; i++) { if (v.getUint8(o + 1) >= SIM.POWERS.length) return false; o += 2; }
    n = v.getUint8(o++);
    if (n > MAX_EVENTS || o + n * 10 !== len) return false;
    for (let i = 0; i < n; i++) { if (v.getUint8(o) >= EVENT_TYPES.length || !teamOk(v.getUint8(o + 1)) || !seatOk(v.getUint8(o + 2)) || !seatOk(v.getUint8(o + 3)) || NEEDS_ACTOR[v.getUint8(o)] && v.getUint8(o + 2) === 255) return false; o += 10; }
    return true;
  };
  // The whole visible state of a sim, in seat order, into `buffer`. Returns the byte length. Allocates nothing.
  const encode = (sim, map, tag, epoch, q, buffer, events = sim.events, eventCount = sim.eventCount) => {
    dv = buffer; at = 0;
    u32(W.MAGIC); u32(tag); u32(epoch); u32(q);
    u8(sim.prep * 4); u32(Math.round(sim.time * 1000)); u8(sim.score.blue); u8(sim.score.red); u8(sim.over ? 1 : 0); u8(TEAM_CODE(sim.winner)); u8(sim.goldLeft);
    u8(sim.halving.blue * 4); u8(sim.halving.red * 4); u8(sim.cold.blue * 4); u8(sim.cold.red * 4);
    for (const t of SIM.TEAMS) { const f = sim.flags[t]; u8(FLAG_STATES.indexOf(f.state)); pos(f); seatRef(f.carrier, map); }
    for (let s = 0; s < map.toLocal.length; s++) {
      const a = sim.actors[map.toLocal[s]];
      for (let k = 0; k < NUMBERS.length; k++) { const f = NUMBERS[k], v = (a[f[0]] || 0) * f[1]; if (f[2] === 2) i16(v); else if (f[2] === 1) i8(v); else u8(v); }
      let bits = 0;
      for (let k = 0; k < SWITCHES.length; k++) if (a[SWITCHES[k]]) bits |= 1 << k;
      if (a.carrying) bits |= TEAM_CODE(a.carrying) << 14;
      dv.setUint16(at, bits, true); at += 2;
      u8(a.ride ? map.toSeat[a.ride - 1] + 1 : 0); u8(a.rider ? map.toSeat[a.rider - 1] + 1 : 0);
      pos(a.hookTip); pos(a.hookEnd);
      // What is in hand (`HELD`): the tool chosen, plus one (0 for none, a bot's), over the last one fired. Guests draw
      // it, and a page that takes over as host decides steals by it (`blockSim.heldOf`).
      u8((SIM.WIELD.indexOf(a.wield) + 1) << 4 | Math.max(0, SIM.WIELD.indexOf(a.lastKind)));
    }
    let mask = 0;
    for (let i = 0; i < sim.crates.length; i++) if (sim.crates[i].live) mask |= 1 << i;
    u32(mask);
    for (let i = 0; i < sim.crates.length; i++) { const c = sim.crates[i]; if (c.live) { u8(TEAM_CODE(c.team)); pos(c); } }
    let countAt = at, count = 0; at++;
    for (let i = 0; i < sim.shots.length && count < MAX_SHOTS && at < BUDGET; i++) {
      const s = sim.shots[i];
      if (!s.live) continue;
      u8(Math.max(0, SHOT_KINDS.indexOf(s.kind))); u8(TEAM_CODE(s.team)); seatRef(s.owner, map); pos(s); i16(s.vx * 16); i16(s.vy * 16); i16(s.vz * 16);
      count++;
    }
    dv.setUint8(countAt, count);
    for (let i = 0; i < sim.gorillas.length; i++) { const g = sim.gorillas[i]; pos(g); i16(g.heading * 1000); u8(g.state); seatRef(g.holding, map); }
    for (let i = 0; i < sim.ghosts.length; i++) { const g = sim.ghosts[i]; pos(g); i16(g.heading * 1000); u8(g.state); }
    // Keep the next wave and each decoy's remaining lifetime when a guest takes over hosting.
    if (sim.decoys.length) u8(sim.halluT * 4);
    for (let i = 0; i < sim.decoys.length; i++) { const d = sim.decoys[i]; u8(d.live ? TEAM_CODE(d.team) : 0); pos(d); u8(d.live ? d.t * 10 : 0); }
    for (let i = 0; i < sim.hooks.length; i++) { const h = sim.hooks[i]; u8(h.state); pos(h); seatRef(h.holder, map); }
    dark(sim.traps); dark(sim.caches); dark(sim.peels); dark(sim.puddles);
    for (let i = 0; i < sim.powers.length; i++) { u8(sim.powers[i].dark * 4); u8(sim.powers[i].kind); }
    countAt = at; count = 0; at++;
    for (let i = 0; i < eventCount && count < MAX_EVENTS && at < W.FRAME_MAX - 12; i++) {
      const e = events[i], type = EVENT_INDEX.get(e.type);
      if (type === undefined) continue;
      u8(type); u8(TEAM_CODE(e.team)); seatRef(e.actor, map); seatRef(e.by, map);
      // A mined block has no place, so its height rides there whole, in the last two numbers. The first stays 0: a page
      // from before this reads it as "no number".
      if (e.type === "mined") { i16(0); i16(e.x >> 15); i16(e.x & 32767); } else pos(e);
      count++;
    }
    dv.setUint8(countAt, count);
    return at;
  };
  // A frame's state into this page's sim: everything direct, actor positions into `next` for the interpolation.
  const decode = (buffer, sim, map, next) => {
    dv = buffer; at = W.FRAME_HEADER;
    sim.prep = r8() / 4; sim.time = r32() / 1000; sim.score.blue = r8(); sim.score.red = r8(); sim.over = r8() === 1; sim.winner = TEAM_NAME[r8()]; sim.goldLeft = r8();
    sim.halving.blue = r8() / 4; sim.halving.red = r8() / 4; sim.cold.blue = r8() / 4; sim.cold.red = r8() / 4;
    for (const t of SIM.TEAMS) { const f = sim.flags[t]; f.state = FLAG_STATES[r8()]; readPos(f); const c = localRef(map); f.carrier = c < 0 ? null : c; }
    for (let s = 0; s < map.toLocal.length; s++) {
      const local = map.toLocal[s], a = sim.actors[local];
      for (let k = 0; k < NUMBERS.length; k++) {
        const f = NUMBERS[k], v = (f[2] === 2 ? r16() : f[2] === 1 ? r8s() : r8()) / f[1], name = f[0];
        if (name === "x" || name === "z" || name === "y" || name === "heading") { const o = local * 4 + (name === "x" ? 0 : name === "z" ? 1 : name === "y" ? 2 : 3); next[o] = v; }
        else a[name] = v;
      }
      const bits = dv.getUint16(at, true); at += 2;
      for (let k = 0; k < SWITCHES.length; k++) a[SWITCHES[k]] = !!(bits >> k & 1);
      a.carrying = TEAM_NAME[bits >> 14 & 3];
      const ride = r8(), rider = r8();
      a.ride = ride ? map.toLocal[ride - 1] + 1 : 0; a.rider = rider ? map.toLocal[rider - 1] + 1 : 0;
      readPos(a.hookTip); readPos(a.hookEnd);
      const held = r8();
      a.wield = held >> 4 ? SIM.WIELD[(held >> 4) - 1] : ""; a.lastKind = SIM.WIELD[held & 15];
    }
    const mask = r32();
    for (let i = 0; i < sim.crates.length; i++) { const c = sim.crates[i]; c.live = !!(mask >>> i & 1); if (c.live) { c.team = TEAM_NAME[r8()]; readPos(c); } }
    for (let i = 0; i < sim.shots.length; i++) sim.shots[i].live = false;
    for (let i = 0, n = r8(); i < n; i++) { const s = sim.shots[i]; s.live = true; s.kind = SHOT_KINDS[r8()]; s.team = TEAM_NAME[r8()]; s.owner = localRef(map); readPos(s); s.vx = r16() / 16; s.vy = r16() / 16; s.vz = r16() / 16; }
    for (let i = 0; i < sim.gorillas.length; i++) { const g = sim.gorillas[i]; readPos(g); g.heading = r16() / 1000; g.state = r8(); g.holding = localRef(map); }
    for (let i = 0; i < sim.ghosts.length; i++) { const g = sim.ghosts[i]; readPos(g); g.heading = r16() / 1000; g.state = r8(); }
    if (sim.decoys.length) sim.halluT = r8() / 4;
    for (let i = 0; i < sim.decoys.length; i++) { const d = sim.decoys[i], c = r8(); d.live = c > 0; d.team = TEAM_NAME[c]; readPos(d); d.t = r8() / 10; }
    for (let i = 0; i < sim.hooks.length; i++) { const h = sim.hooks[i]; h.state = r8(); readPos(h); h.holder = localRef(map); }
    readDark(sim.traps); readDark(sim.caches); readDark(sim.peels); readDark(sim.puddles);
    for (let i = 0; i < sim.powers.length; i++) { sim.powers[i].dark = r8() / 4; sim.powers[i].kind = r8(); }
    for (let i = 0, n = r8(); i < n; i++) {
      if (sim.eventCount >= sim.events.length) { at += 10; continue; }
      const e = sim.events[sim.eventCount++];
      e.type = EVENT_TYPES[r8()]; e.team = TEAM_NAME[r8()]; e.actor = localRef(map); e.by = localRef(map); readPos(e);
      // 0 from a host whose page is older.
      if (e.type === "mined") { e.x = e.y * 64 * 32768 + e.z * 64; e.y = e.z = 0; }
    }
    dv = null;
  };
  // What a guest's action call does on the host: `yaw` and `pitch` are sent, `kind` only by a shot.
  const ACTION_CALLS = {
    fire: (s, id, y, p, k) => SIM.fire(s, id, y, p, W.KINDS[k]), grapple: (s, id, y, p) => SIM.grapple(s, id, y, p), build: (s, id, y) => SIM.build(s, id, y), grab: (s, id, y) => SIM.grab(s, id, y),
    pass: (s, id, y) => SIM.pass(s, id, y), launch: (s, id) => SIM.launch(s, id), zip: (s, id, y) => SIM.zip(s, id, y), hopOn: (s, id) => SIM.hopOn(s, id), callRide: (s, id) => SIM.callRide(s, id),
    drop: (s, id) => SIM.drop(s, id), wield: (s, id, y, p, k) => SIM.wield(s, id, k), escape: (s, id) => SIM.escape(s, id), cutChute: (s, id) => SIM.cutChute(s, id)
  };
  const blankInput = () => ({ x: 0, z: 0, sprint: 0, jump: 0, jet: 0, crouch: 0, face: 0 });
  const STALE_MS = 500;
  // A guest's shots reach its host in twos and threes, as messages do: one that comes while the gun is within `HOLD_S` of
  // ready waits for it (at most `HOLD_MS`) instead of being lost. The host's rules still say when each may go.
  const HOLD_S = 0.1, HOLD_MS = 250;
  // A guest's messages a second, enough under the room's limit (`INPUT_HZ`, and four more at once) that what a line held up
  // for 1.5 s sends in one go is all let in.
  const SEND_HZ = 16;
  // What a guest's own Ooga keeps of its own movement when a frame arrives (`predict`), and where it has been: a sample a
  // frame, [time, x, y, z], enough for the longest lag allowed for (`MAX_LAG`).
  const OWN = ["vx", "vz", "vy", "grounded", "jumps", "crouch", "sprinting", "jetting", "climbing", "moving"], TRACK = 160, MAX_LAG = 0.9;
  // Further from its host's place than this for `FAR_FRAMES` frames, with a wall between: easing can't get there (`besideWall`),
  // so it is put there, drawn sliding over in `SLIDE_S`.
  const FAR_M = 0.6, FAR_FRAMES = 2, SLIDE_S = 0.15, WALL_R = 0.3, WALL_UP = 0.3;
  // While the host alone throws or carries a guest's Ooga (a catapult, a gorilla, a hook, a friend's back) its page draws it
  // along the places the host's frames gave, by the host's own time (`follow`), `BACK_S` seconds back, so there is nearly
  // always a next one to go to however unevenly they come; the gorillas too. The last `PLACES` frames are kept. More than
  // `HOP_M` between two is a new place and no movement (back in the fort after a fall). Its first own steps after that are
  // drawn catching up over `CATCH_S`.
  const BACK_S = 0.15, CATCH_S = 0.3, PLACES = 8, HOP_M = 12;
  // `onMatch(match, lost)` hears the room's match; null is no match, `lost` when that is the connection gone and not the
  // room's own word.
  const create = ({ net = BL.net, onMatch, onStart, onHost, onChairsFull = () => {}, now = () => performance.now(), resolveBody = (a, r) => SIM.resolve(a, r) }) => {
    let match = null, sim = null, map = null, role = "none", seat = -1, startedTag = -1, epochSeen = 0, lastQ = -1, q = 0, inputQ = 0, sendWait = 0, beatWait = 0, goSent = false, lastAt = 0, jump = 0, frameAge = 0, frameGap = 1 / W.HZ, haveFrame = false;
    const buffer = new DataView(new ArrayBuffer(W.FRAME_MAX)), bytes = new Uint8Array(buffer.buffer), actions = [], remote = [], sendViews = [];
    // The events of every simulated frame since the last send, so none is lost to the 10 Hz cadence.
    const pending = Array.from({ length: MAX_EVENTS }, () => ({ type: "", team: null, actor: -1, by: -1, x: 0, y: 0, z: 0 }));
    let pendingCount = 0;
    const own = { on: false, known: false, t: 0, acc: 0, cool: 0, lag: 0.15, led: 0, jump: 0, n: 0, far: 0, slide: 0, sx: 0, sz: 0, x: 0, y: 0, z: 0, heard: SIM.AHEAD_EVENTS.map(() => 0), track: new Float32Array(TRACK * 4), was: {}, by: 0, ox: 0, oy: 0, oz: 0 }, AT = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0 };
    const RUN = { x: 0, z: 0, sprint: 0, jump: 0, jet: 0, crouch: 0, face: 0 };
    let prev = new Float32Array(0), next = new Float32Array(0), places = new Float32Array(0), told = 0, play = 0, inputs = [];
    const times = new Float64Array(PLACES);
    const self = () => net.state.selfId;
    const beginRound = () => {
      seat = W.seatOf(match, self());
      role = seat >= 0 ? (match.host === self() ? "host" : "guest") : "watch";
      map = seatMap(match.size, seat);
      startedTag = match.tag; epochSeen = match.epoch; lastQ = -1; q = 0; inputQ = 0; sendWait = 0; haveFrame = false; actions.length = 0; jump = 0;
      onStart(match, role, map);
    };
    // The scene has built the round's sim: size the buffers and mark who is an NPC.
    const bind = (s) => {
      sim = s;
      own.on = own.known = false; own.cool = own.led = own.jump = own.slide = own.by = 0; own.lag = 0.15; own.heard.fill(0);
      const n = s.actors.length;
      prev = new Float32Array(n * 4); next = new Float32Array(n * 4); places = new Float32Array((s.gorillas.length + 1) * PLACES * 4); told = 0;
      inputs = Array.from({ length: n }, () => null);
      remote.length = 0;
      for (let i = 0; i < n; i++) remote.push({ q: -1, at: 0, input: blankInput(), queue: [] });
      markBots();
      for (let i = 0; i < n; i++) { const a = s.actors[i]; next[i * 4] = prev[i * 4] = a.x; next[i * 4 + 1] = prev[i * 4 + 1] = a.z; next[i * 4 + 2] = prev[i * 4 + 2] = a.y; next[i * 4 + 3] = prev[i * 4 + 3] = a.heading; }
      s.inputs = role === "host" ? inputs : null;
    };
    const markBots = () => {
      if (!sim || !map) return;
      for (let s = 0; s < map.toLocal.length; s++) {
        const local = map.toLocal[s], human = !!match.seats[s], left = !human && !sim.actors[local].bot;
        sim.actors[local].bot = !human;
        if (left && role === "host") SIM.takeSeat(sim, local);
        if (inputs.length) inputs[local] = human && local !== 0 ? remote[local]?.input ?? null : null;
      }
    };
    const receiveMatch = (m) => {
      if (m.phase === "empty") { match = null; if (role !== "none") endRound(); onMatch(null); return; }
      const hostChanged = match && match.tag === m.tag && match.host !== m.host;
      match = m;
      if (m.phase === "play") {
        if (startedTag !== m.tag) beginRound();
        else {
          markBots();
          if (hostChanged && role === "guest" && m.host === self()) { role = "host"; if (sim) { sim.inputs = inputs; for (let i = own.on ? 1 : 0; i < sim.actors.length; i++) settle(i); settleApes(); if (own.on) arrive(sim.actors[0]); own.on = false; sim.acc = 0; SIM.settleHooks(sim); for (const a of sim.actors) if (a.bot) SIM.takeSeat(sim, a.id); } lastQ = -1; q = 0; pendingCount = 0; epochSeen = m.epoch; onHost(); }
          else if (hostChanged && role === "host" && m.host !== self()) { role = "guest"; if (sim) { sim.inputs = null; for (let i = 0; i < sim.actors.length; i++) hold(i); } epochSeen = m.epoch; lastQ = -1; haveFrame = false; sendWait = 0; }
          else if (hostChanged) { own.known = false; epochSeen = m.epoch; lastQ = -1; haveFrame = false; }
          if (m.host === self() && role === "host") epochSeen = m.epoch;
          if (role !== "watch" && role !== "none" && W.seatOf(m, self()) < 0) endRound();
        }
      } else if (role !== "none") endRound();
      if (m.phase === "countdown") goSent = false;
      onMatch(m);
    };
    const endRound = () => { role = "none"; seat = -1; map = null; startedTag = -1; if (sim) { sim.inputs = null; for (const a of sim.actors) a.bot = a.id > 0; } sim = null; };
    const hold = (i) => { const a = sim.actors[i], o = i * 4; next[o] = prev[o] = a.x; next[o + 1] = prev[o + 1] = a.z; next[o + 2] = prev[o + 2] = a.y; next[o + 3] = prev[o + 3] = a.heading; };
    // This page's own Ooga, on a zipline, keeps the place it is drawn at, and `SIM.settleHooks` finds the line from it: at the
    // cable's speed the last frame's place is a visible hop away.
    const settle = (i) => { const a = sim.actors[i]; if (i === 0 && a.riding) { a.heading = next[i * 4 + 3]; return; } a.x = next[i * 4]; a.z = next[i * 4 + 1]; a.y = next[i * 4 + 2]; a.heading = next[i * 4 + 3]; };
    const settleApes = () => { if (told) for (let i = 0; i < sim.gorillas.length; i++) apeAt(i, times[(told - 1) % PLACES]); told = 0; };
    const receiveFrame = (data) => {
      if (!sim || !map || role === "host" || !match) return;
      const view = new DataView(data), tag = view.getUint32(4, true), epoch = view.getUint32(8, true), frameQ = view.getUint32(12, true);
      if (tag !== match.tag || epoch !== epochSeen || frameQ <= lastQ) return;
      if (!validFrame(view, sim, map)) return;
      lastQ = frameQ;
      const t = now();
      if (haveFrame) { const gap = (t - lastAt) / 1000; frameGap = clamp(gap, 0.05, 0.3); }
      lastAt = t; frameAge = 0;
      for (let i = 0; i < prev.length; i++) prev[i] = next[i];
      const a = sim.actors[0], heardFrom = sim.eventCount, wasBit = a.hk === SIM.H_BIT, wasChute = a.flight === 2;
      if (role === "guest") for (let i = 0; i < OWN.length; i++) own.was[OWN[i]] = a[OWN[i]];
      decode(view, sim, map, next);
      // A block dropped at the edge goes home by itself. The frame says when it dropped, not how long is left, so each page
      // counts too, for the round to go on right if it is the next host.
      for (let i = heardFrom; i < sim.eventCount; i++) if (sim.events[i].type === "edgedrop" && sim.events[i].team) sim.flags[sim.events[i].team].homeT = SIM.CONFIG.EDGE_HOME_S;
      place();
      if (role === "guest") heardOwn(heardFrom, wasBit, wasChute);
      if (!haveFrame) { for (let i = 0; i < prev.length; i++) prev[i] = next[i]; haveFrame = true; }
    };
    // Where the frame just read has this page's own Ooga and the gorillas, kept for `follow` and `interpolate`, and the time
    // they are followed at (`play`) eased to `BACK_S` behind the frames as they come.
    const place = () => {
      // Another host may be a little behind the last one's time.
      if (told && (!haveFrame || sim.time < times[(told - 1) % PLACES])) told = own.by = 0;
      const back = sim.time - BACK_S, k = told % PLACES;
      if (!told || Math.abs(back - play) > 0.3) play = back; else play += (back - play) * 0.1;
      times[k] = sim.time; told++;
      places[k * 4] = next[0]; places[k * 4 + 1] = next[2]; places[k * 4 + 2] = next[1];
      for (let i = 0; i < sim.gorillas.length; i++) { const g = sim.gorillas[i], o = ((i + 1) * PLACES + k) * 4; places[o] = g.x; places[o + 1] = 0; places[o + 2] = g.z; places[o + 3] = g.heading; }
    };
    // The place of `who` (0 its own Ooga, then the gorillas) at that time, into AT.
    const placeAt = (who, t) => {
      const last = Math.max(0, told - PLACES);
      let i = told - 1;
      while (i > last && times[i % PLACES] > t) i--;
      const m = Math.min(told - 1, i + 1), p = (who * PLACES + i % PLACES) * 4, q = (who * PLACES + m % PLACES) * 4, gap = times[m % PLACES] - times[i % PLACES];
      const dx = places[q] - places[p], dy = places[q + 1] - places[p + 1], dz = places[q + 2] - places[p + 2];
      let k = gap > 0 ? clamp((t - times[i % PLACES]) / gap, 0, 1) : 0;
      if (dx * dx + dy * dy + dz * dz > HOP_M * HOP_M) k = Math.round(k);
      AT.x = places[p] + dx * k; AT.y = places[p + 1] + dy * k; AT.z = places[p + 2] + dz * k; AT.heading = turnTo(places[p + 3], places[q + 3], k);
    };
    const apeAt = (i, t) => { const g = sim.gorillas[i]; placeAt(i + 1, t); g.x = AT.x; g.z = AT.z; g.heading = AT.heading; };
    // The host throws or carries the guest's Ooga: along its places, from wherever this page had it, the difference let go
    // over a few frames. A friend carrying it is drawn under it.
    const follow = (a, dt) => {
      placeAt(0, play);
      if (!own.by) { own.by = 1; own.ox = a.x - AT.x; own.oy = a.y - AT.y; own.oz = a.z - AT.z; }
      if (a.ride) { const m = sim.actors[a.ride - 1], at = SIM.rideAt(m); m.x += AT.x - at.x; m.y += AT.y - at.y; m.z += AT.z - at.z; }
      const left = Math.max(0, 1 - dt * 8);
      own.ox *= left; own.oy *= left; own.oz *= left;
      a.x = AT.x + own.ox; a.y = AT.y + own.oy; a.z = AT.z + own.oz;
    };
    const carried = (a) => a.flight === 1 || a.grabbed > 0 || a.ride > 0 || a.hk === SIM.H_BIT || (a.knock > 0 && !a.grounded);
    // The guest's own Ooga, as the frame just read has it: its jumps already heard are dropped, and, while it runs ahead,
    // it keeps its own movement and learns how far it has strayed.
    const heardOwn = (from, wasBit, wasChute) => {
      const a = sim.actors[0];
      let kept = from, burnt = false;
      for (let i = from; i < sim.eventCount; i++) {
        const e = sim.events[i], k = e.actor === 0 ? SIM.AHEAD_EVENTS.indexOf(e.type) : -1;
        if (k >= 0 && own.heard[k] > own.t) { own.heard[k] = 0; continue; }
        if (e.type === "burn" && e.actor === 0) burnt = true;
        sim.events[i] = sim.events[kept]; sim.events[kept++] = e;
      }
      sim.eventCount = kept;
      a.cooldown = own.cool;
      // Let go of a hook in the air it keeps its speed a while, as the rules have it.
      if (wasBit && a.hk !== SIM.H_BIT) a.flingT = SIM.CONFIG.HOOK_FLING_S;
      if (!own.on) return;
      if (!SIM.mayRun(a)) { own.on = false; return; }
      const vx = a.vx, vz = a.vz, vy = a.vy;
      // Cutting the chute grants an air jump. Take the host's count once, so a later frame can't give a spent jump back.
      if (wasChute && !a.flight) own.was.jumps = a.jumps;
      for (let i = 0; i < OWN.length; i++) a[OWN[i]] = own.was[OWN[i]];
      // The hop a fire underfoot gives.
      if (burnt) { a.vy = vy; a.grounded = false; a.jumps = 0; }
      if (!own.n) return;
      // How long ago the host's place was ours, by the running speed then, on a straight run only: a corner would mislead
      // it. Quick to believe a shorter answer and slow to believe a longer one, so running into something the host saw
      // first shows as straying, not as a slower line; nor is a host's place off to the side believed.
      const then = own.t - own.lag;
      trackAt(then - 0.1); const wx = AT.vx, wz = AT.vz;
      trackAt(then + 0.1); const ux = AT.vx, uz = AT.vz;
      trackAt(then);
      const v2 = AT.vx * AT.vx + AT.vz * AT.vz, aside = Math.abs((next[0] - AT.x) * AT.vz - (next[1] - AT.z) * AT.vx);
      if (v2 > 4 && aside < 0.15 * Math.sqrt(v2) && Math.hypot(wx - AT.vx, wz - AT.vz) + Math.hypot(ux - AT.vx, uz - AT.vz) < 0.5) {
        const seen = clamp(own.lag - ((next[0] - AT.x) * AT.vx + (next[1] - AT.z) * AT.vz) / v2, 0, MAX_LAG);
        own.lag += (seen - own.lag) * (!own.known ? 1 : seen < own.lag ? 0.15 : 0.05);
        own.known = true;
        trackAt(own.t - own.lag);
      }
      own.x = next[0] - AT.x; own.z = next[1] - AT.z; own.y = next[2] - AT.y;
      // Somewhere else altogether, or thrown up or dropped by something only the host knew of: its word for a moment.
      if (Math.hypot(own.x, own.z) > (own.known ? 3 : 6) || Math.abs(own.y) > (own.known ? 0.9 : 2.6) + Math.abs(AT.vy) * 0.08) { a.vx = vx; a.vz = vz; a.vy = vy; own.on = false; own.led = 0.25; }
      else besideWall(a);
    };
    // The host's Ooga went one side of a wall and this page's the other. It is put where the host's word says it is by now,
    // as far that way as no wall stops the host's.
    const besideWall = (a) => {
      const ax = a.x + (own.slide > 0 ? own.sx : 0), az = a.z + (own.slide > 0 ? own.sz : 0);
      if (Math.hypot(own.x, own.z) < FAR_M || SIM.clearLine(ax, az, ax + own.x, az + own.z, WALL_R, WALL_UP, a.y)) { own.far = 0; return; }
      if (++own.far < FAR_FRAMES) return;
      const hx = next[0], hz = next[1], dx = ax + own.x - hx, dz = az + own.z - hz, T = own.track;
      let k = 1;
      while (k > 0 && !SIM.clearLine(hx, hz, hx + dx * k, hz + dz * k, WALL_R, WALL_UP, a.y)) k -= 0.25;
      const x = hx + dx * k, z = hz + dz * k;
      for (let i = 0; i < T.length; i += 4) { T[i + 1] += x - ax; T[i + 3] += z - az; }
      own.x = own.z = own.far = 0;
      slideTo(a, x, z);
    };
    // Its place is there from now on; it is drawn getting there over `over` seconds, through whatever is between.
    const slideTo = (a, x, z, over = SLIDE_S) => { own.sx = x - a.x; own.sz = z - a.z; own.slide = over; };
    // A page that takes over as host is there at once, not back on the near side of a wall.
    const arrive = (a) => { if (own.slide > 0) { a.x += own.sx; a.z += own.sz; own.slide = 0; } };
    // Where the guest's own Ooga was at time t, and how fast it was going, into AT.
    const trackAt = (t) => {
      const T = own.track, last = Math.max(0, own.n - TRACK);
      let i = own.n - 1;
      while (i > last && T[(i % TRACK) * 4] > t) i--;
      const p = (i % TRACK) * 4, q = (Math.min(own.n - 1, i + 1) % TRACK) * 4, gap = T[q] - T[p], k = gap > 0 ? clamp((t - T[p]) / gap, 0, 1) : 0;
      AT.x = T[p + 1] + (T[q + 1] - T[p + 1]) * k; AT.y = T[p + 2] + (T[q + 2] - T[p + 2]) * k; AT.z = T[p + 3] + (T[q + 3] - T[p + 3]) * k;
      AT.vx = gap > 0 ? (T[q + 1] - T[p + 1]) / gap : 0; AT.vy = gap > 0 ? (T[q + 2] - T[p + 2]) / gap : 0; AT.vz = gap > 0 ? (T[q + 3] - T[p + 3]) / gap : 0;
    };
    const receiveInput = (m) => {
      if (role !== "host" || !sim || !match || m.s !== match.s || !integerSeat(m.from)) return;
      const local = map.toLocal[m.from], r = remote[local];
      if (local === 0 || !r || m.q <= r.q || match.seats[m.from] === 0) return;
      r.q = m.q; r.at = now();
      r.input.x = m.x / 1000; r.input.z = m.z / 1000; r.input.face = m.f / 1000;
      r.input.crouch = m.b >> 1 & 1; r.input.sprint = m.b >> 2 & 1; r.input.jet = m.b >> 3 & 1;
      if (m.b & 1) r.input.jump = 1;
      if (m.a) for (let i = 0; i < m.a.length; i += 4) if (r.queue.length < 20) r.queue.push(m.a[i], m.a[i + 1] / 1000, m.a[i + 2] / 1000, m.a[i + 3], r.at);
    };
    const integerSeat = v => Number.isInteger(v) && v >= 0 && map && v < map.toLocal.length;
    const offs = [net.subscribeBf(m => m.k === "match" ? receiveMatch(m) : m.k === "input" ? receiveInput(m) : m.k === "chairs-full" ? onChairsFull() : m.k === "lost" ? (match = null, role !== "none" && endRound(), onMatch(null, true)) : undefined), net.subscribeBfFrame(receiveFrame)];
    const command = (k, extra) => net.sendBf(extra ? Object.assign({ k }, extra) : { k });
    // The guest's action, or the host's own: a guest asks its host, and its own page shows the outcome when the next
    // frame says so. Returns what the scene would branch on: what happened on a page that decides; on a guest, for a shot
    // or a crate, whether the rules allow it as its page last heard (the host still decides), and true for the rest.
    const act = (name, id, a = 0, b = 0, c) => {
      if (role !== "host" && role !== "guest") return false;
      // The kind slot (0 to `KINDS.length - 1`) carries a shot's kind, or for `wield` the tool's own index (`SIM.WIELD`,
      // as many), never the yaw slot, whose range a tool's index times 1000 would pass.
      const k = name === "wield" ? Math.round(a) : c === undefined ? 0 : Math.max(0, W.KINDS.indexOf(c));
      if (role !== "guest") return ACTION_CALLS[name](sim, id, a, b, k);
      const me = sim.actors[0];
      if (name === "fire") { const kind = W.KINDS[k]; if (!SIM.mayFire(sim, me, kind)) return false; me.cooldown = own.cool = SIM.TOOLS[kind].cool; }
      else if (name === "build") { if (!SIM.mayBuild(sim, me, a)) return false; me.crates--; }
      if (actions.length < 16) actions.push(W.ACTIONS.indexOf(name), name === "wield" ? 0 : Math.round(a * 1000), Math.round(b * 1000), k);
      return true;
    };
    const INPUT_MSG = { t: "bf", v: W.WIRE, k: "input", s: "", q: 0, x: 0, z: 0, f: 0, b: 0, a: undefined };
    // Before the host's step: each guest's queued actions, in order, and a silent guest stands still.
    const hostStep = () => {
      const t = now();
      for (let i = 1; i < remote.length; i++) {
        const r = remote[i];
        if (!inputs[i]) continue;
        if (t - r.at > STALE_MS) { r.input.x = r.input.z = r.input.sprint = r.input.crouch = r.input.jet = r.input.jump = 0; }
        const Q = r.queue, cool = sim.actors[i];
        let k = 0;
        for (; k < Q.length; k += 5) {
          const name = W.ACTIONS[Q[k]];
          if (name === "fire" && cool.cooldown > 0 && cool.cooldown <= HOLD_S && t - Q[k + 4] < HOLD_MS) break;
          ACTION_CALLS[name](sim, i, Q[k + 1], Q[k + 2], Q[k + 3]);
        }
        Q.copyWithin(0, k); Q.length -= k;
      }
    };
    // The next message is `every` after this one was due, not after it went, so frames that don't divide evenly still make
    // the full number a second; after a longer stop it starts afresh, never two at once.
    const sendAgain = (every) => { sendWait += every; if (sendWait <= 0) sendWait = every; };
    const hostSend = (dt) => {
      for (let i = 0; i < sim.eventCount && pendingCount < MAX_EVENTS; i++) Object.assign(pending[pendingCount++], sim.events[i]);
      sendWait -= dt;
      if (sendWait > 0 && !sim.over) return;
      sendAgain(1 / W.HZ);
      // Viewers take even frames: the last frame of a round is always one of them.
      if (sim.over && q % 2 === 0) q++;
      const n = encode(sim, map, match.tag, match.epoch, ++q, buffer, pending, pendingCount);
      pendingCount = 0;
      net.sendBfFrame(sendViews[n] ||= bytes.subarray(0, n));
      if (sim.over) net.sendBf({ k: "over", s: match.s, w: sim.winner === null ? -1 : sim.winner === "blue" ? 0 : 1 });
    };
    // Guest and watcher: others glide between frames, and shots fly on between them too.
    const turnTo = (from, to, k) => {
      let turn = to - from;
      if (turn > Math.PI) turn -= 2 * Math.PI; else if (turn < -Math.PI) turn += 2 * Math.PI;
      return from + turn * k;
    };
    const interpolate = (dt) => {
      frameAge += dt; play += dt;
      const k = haveFrame ? clamp(frameAge / frameGap, 0, 1.25) : 1;
      for (let i = 0; i < sim.actors.length; i++) {
        if (i === 0 && role === "guest") continue;
        const a = sim.actors[i], o = i * 4;
        a.x = prev[o] + (next[o] - prev[o]) * k; a.z = prev[o + 1] + (next[o + 1] - prev[o + 1]) * k; a.y = prev[o + 2] + (next[o + 2] - prev[o + 2]) * k;
        a.heading = turnTo(prev[o + 3], next[o + 3], Math.min(1, k));
      }
      // The gorillas by the host's time, as an Ooga one of them drags is (`follow`).
      if (told) for (let i = 0; i < sim.gorillas.length; i++) apeAt(i, play);
      for (let i = 0; i < sim.shots.length; i++) { const s = sim.shots[i]; if (s.live) { s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; } }
    };
    // The guest's own Ooga runs ahead on its own stick by the rules' own steps (`blockSim.ahead`), so it moves and jumps the
    // moment it is told to, while the host's word on it is about where it was one trip ago (`lag`). It is eased by how far
    // the two differ there and then, gently, never toward where it was. Whatever the host decides for it (a splat, a ride,
    // a throw) it follows instead.
    const predict = (dt, move, press) => {
      const a = sim.actors[0], C = SIM.CONFIG;
      own.t += dt; own.led -= dt;
      a.cooldown = own.cool = Math.max(0, own.cool - dt);
      if (a.flingT > 0) a.flingT = a.grounded ? 0 : a.flingT - dt;
      if (press) own.jump = 1;
      if (own.led > 0 || !SIM.mayRun(a)) {
        own.on = false; own.jump = 0;
        if (SIM.mayRun(a)) a.heading = move.face;
        // Once followed, until it runs again or takes a zipline: a splat in the middle of a throw is on the same way.
        if (!a.riding && told && (own.by || carried(a))) { follow(a, dt); return; }
        own.by = 0;
        // The cable carries a rider on, or easing alone would hang them metres behind the host's.
        if (a.riding) { a.x += a.vx * dt; a.z += a.vz * dt; }
        // The host's rider hangs on the cable past whatever it goes by, so nothing holds this one back either.
        else resolveBody(a, C.BODY_R);
        const dx = next[0] - a.x, dz = next[1] - a.z, far = Math.abs(dx) > 3 || Math.abs(dz) > 3, k = far ? 1 : Math.min(1, dt * 8);
        a.x += dx * k; a.z += dz * k;
        a.y += (next[2] - a.y) * Math.min(1, dt * 14);
        return;
      }
      if (!own.on) {
        const thrown = own.by; own.on = true; own.by = 0; own.acc = own.n = own.far = own.slide = 0; own.x = own.y = own.z = 0;
        // Following the host it can be held up by a wall as well.
        if (haveFrame && Math.hypot(next[0] - a.x, next[1] - a.z) > FAR_M) slideTo(a, next[0], next[1], thrown ? CATCH_S : SLIDE_S);
      }
      if (own.slide > 0) { a.x += own.sx; a.z += own.sz; }
      RUN.x = clamp(move.x, -1, 1); RUN.z = clamp(move.z, -1, 1); RUN.sprint = move.sprint; RUN.jet = move.jet; RUN.crouch = move.crouch; RUN.face = move.face || 0;
      const from = sim.eventCount;
      for (own.acc = Math.min(own.acc + dt, C.STEP * 6); own.acc >= C.STEP; own.acc -= C.STEP) { RUN.jump = own.jump; own.jump = 0; SIM.ahead(sim, a, C.STEP, RUN); }
      // Heard here, so not again from the host if it says so within a second.
      for (let i = from; i < sim.eventCount; i++) own.heard[SIM.AHEAD_EVENTS.indexOf(sim.events[i].type)] = own.t + 1;
      const off = Math.hypot(own.x, own.z), k = Math.min(1, dt * (1.5 + 6 * Math.max(0, off - 0.6))), ky = a.grounded || Math.abs(own.y) < 0.45 ? 0 : Math.min(1, dt * 3), T = own.track;
      const mx = own.x * k, my = own.y * ky, mz = own.z * k;
      a.x += mx; a.y += my; a.z += mz; own.x -= mx; own.y -= my; own.z -= mz;
      for (let i = 0; i < T.length; i += 4) { T[i + 1] += mx; T[i + 2] += my; T[i + 3] += mz; }
      const p = (own.n++ % TRACK) * 4;
      T[p] = own.t; T[p + 1] = a.x; T[p + 2] = a.y; T[p + 3] = a.z;
      if (own.slide > 0) {
        const left = Math.max(0, 1 - dt / own.slide);
        own.slide -= dt; own.sx *= left; own.sz *= left; a.x -= own.sx; a.z -= own.sz;
      }
    };
    const countHome = (dt) => {
      for (const t of SIM.TEAMS) { const f = sim.flags[t]; if (f.homeT > 0) f.homeT = f.state === "dropped" ? Math.max(0.01, f.homeT - dt) : 0; }
    };
    const guestSend = (dt, move) => {
      if (move.jump) { jump = 1; move.jump = 0; }
      sendWait -= dt;
      if (sendWait > 0) return;
      sendAgain(1 / SEND_HZ);
      INPUT_MSG.s = match.s; INPUT_MSG.q = inputQ++; INPUT_MSG.x = Math.round(clamp(move.x, -1, 1) * 1000); INPUT_MSG.z = Math.round(clamp(move.z, -1, 1) * 1000);
      INPUT_MSG.f = clamp(Math.round((move.face || 0) * 1000), -7000, 7000);
      INPUT_MSG.b = jump | (move.crouch ? 2 : 0) | (move.sprint ? 4 : 0) | (move.jet ? 8 : 0);
      INPUT_MSG.a = actions.length ? actions : undefined;
      if (net.sendBfInput(INPUT_MSG)) { jump = 0; actions.length = 0; }
    };
    const lobbyTick = (dt) => {
      if (!match) return;
      beatWait -= dt;
      if (beatWait <= 0 && (match.reg.includes(self()) || W.seatOf(match, self()) >= 0)) { beatWait = 2; command("beat"); }
      if (match.phase === "countdown" && !goSent && W.seatOf(match, self()) >= 0 && net.serverNow() + 200 >= match.start) { goSent = command("go", { s: match.s }); }
    };
    return {
      get hasFrame() { return haveFrame; }, get role() { return role; }, get match() { return match; }, get seat() { return seat; }, get map() { return map; },
      bind, act, lobbyTick, hostStep,
      // A frame's work on a live round, after the host stepped it (or in place of stepping, on a guest or the deck).
      after(dt, move) {
        if (role === "host") hostSend(dt);
        else if (sim && role === "guest") {
          const press = move.jump;
          guestSend(dt, move); interpolate(dt); predict(dt, move, press); countHome(dt);
          // A passenger goes with the carrier's final place, including a jump or a slide past a wall.
          const a = sim.actors[0];
          if (a.rider) {
            const rider = sim.actors[a.rider - 1], at = SIM.rideAt(a);
            rider.x = at.x; rider.y = at.y; rider.z = at.z;
          }
        }
        else if (sim && role === "watch") interpolate(dt);
      },
      watchNow() { if (match && match.phase === "play") { startedTag = -1; beginRound(); } },
      watchFeed: (on) => command("watch", { on: on ? 1 : 0 }),
      hello: () => command("hello"), register: (m) => command("reg", { m }), unregister: () => command("unreg"), setReady: (r) => command("ready", { r: r ? 1 : 0 }), startAlone: () => command("alone"),
      setOptions: (n, m, r) => command("opt", r === undefined ? { n, m } : { n, m, r }),
      dispose() { endRound(); offs.forEach(off => off()); }
    };
  };
  // The one way in for a visitor who only came to watch: pass a scene's `go` (the director's or the arcade's `open`).
  // Signed-in Oogas land on the watch deck, round or no round; signed out or on an older Worker, the ordinary menu.
  const openWatchDeck = (go) => go("block", W.WATCH_DECK_PLACE);
  BL.blockLive = { create, seatMap, encode, decode, validFrame, EVENT_TYPES, openWatchDeck, ACTOR_EVENTS };
})();
