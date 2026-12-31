// One skater, one goalie, one puck on the Aquarium Lounge ice. Rules and motion only: the scene draws what this says.
// Metres. The goal line is z = 0 and the skater comes in from +z. +x is the skater's right, the goalie's glove side.
(() => {
  "use strict";
  const BL = globalThis.BL ||= {};
  const STEP = 1 / 120, PUCK = 0.05, START = 21, CLOCK = 14, BACK = 22.4, LINE = 0.07;
  const NET = Object.freeze({ half: 1.2, high: 1.55, deep: 1.1, post: 0.05 });
  // He skates on edges: `push` is how hard he strides, `edge` how hard a blade can turn him (so he carves tighter when
  // he is slower), `brake` a hockey stop, `glide` the speed he loses standing still on his skates and `back` his best
  // speed backwards. Close to the net he stops striding and glides in at `close`, unless he sprints. `coast` is how fast he loses speed once the puck has left him, `girth` how close the two bodies come
  // side by side and `front` face to face: a deke may squeeze past him, and `room` parts them once the puck is gone.
  const SKATE = Object.freeze({ top: 6.8, burst: 8.6, push: 13, edge: 25, spin: 9, brake: 17, back: 3, close: 4.4, glide: 0.28, coast: 1.5, girth: 0.72, front: 0.55, room: 0.24 });
  // The boards, as ice-shootout-rink.js builds them: straight sides, then a corner round a point. `body` is his half width.
  const BOARDS = Object.freeze({ side: 6.4, x: 1.355, z: 2.392, corner: 5.045, body: 0.55 });
  // His hands: how fast they carry the puck across, how hard they start and stop it, how wide and how far ahead he plays
  // it, how much further `out` he can push it, how much a drag pulls it in, the easy dribble he keeps up by himself and the forehand side he carries it on. `charge` is a
  // full wind-up, in seconds.
  const HANDS = Object.freeze({ quick: 15, push: 420, wide: 1.2, ahead: 0.95, out: 0.3, drag: 0.72, dribble: 0.1, beat: 1.7, rest: 0.4, charge: 0.6, tap: 0.12 });
  // The four shots. `sweep` is how long the blade carries the puck forward before it leaves; then speed, and how far a
  // shot may stray from its aim, both from no wind-up to a full one. `hide` is how much longer the goalie takes to read it.
  const SHOTS = Object.freeze({
    wrist: { sweep: 0.13, slow: 16, fast: 30, loose: 0.05, wild: 0.1 }, snap: { sweep: 0.07, slow: 21, fast: 21, loose: 0.07, wild: 0 },
    backhand: { sweep: 0.12, slow: 14, fast: 23, loose: 0.08, wild: 0.08, hide: 0.045 }, slap: { sweep: 0.11, slow: 24, fast: 38, loose: 0.13, wild: 0.2 } });
  // How fast the goalie sees, slides, drops and reaches. `level` runs 0 to 1 and rises with a scoring streak.
  // `luck` (0 to 1, drawn once a round) keeps any one move from always working or always failing.
  const goalieAt = (level, luck) => { const k = level + 1.1 * (luck - 0.5); return { sees: 0.19 - 0.045 * k, slides: 3.7 + 0.8 * k, push: 17 + 5 * k,
    drops: 0.25 - 0.05 * k, hands: 6 + 1.8 * k, reach: 0.8 + 0.07 * k, reads: 0.22 - 0.08 * k, bites: 0.34 - 0.13 * k, buys: 0.85 - 0.25 * k, pokes: 1.9 + 2.1 * k }; };
  // A deke: the puck taken this far across, this quickly, this close in, sends the goalie on the way it was going. Pulling
  // it in on the way across (a toe drag) is worth `drag` times as much again, and close to the net (`low`) he goes down for it.
  const DEKE = Object.freeze({ far: 1.45, quick: 0.34, from: 6.5, again: 0.45, drag: 1.1, low: 3.8 });
  // His poke check: he sees the puck within `from` of him, draws for `wind` and lunges `reach` out at where it was. The blade
  // lies there for `stuck`, taking any puck that comes within `blade` of it, and he hardly moves until he has it `back`.
  const POKE = Object.freeze({ from: 2.1, near: 0.5, wide: 0.95, wind: 0.17, out: 0.07, stuck: 0.26, back: 0.3, reach: 0.95, blade: 0.27, again: 0.9 });
  // A spin with the puck tucked away: how long, and how far across it takes him.
  const SPIN = Object.freeze({ time: 0.56, across: 1.15, again: 0.7 });
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), toward = (v, to, d) => v + clamp(to - v, -d, d);
  const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const TURN = 2 * Math.PI, wrap = a => a - TURN * Math.round(a / TURN);
  const CENTRE = Object.freeze({ x: 0, y: 0.6 }), OUT = { x: 0, z: 0 };
  // Brings a point back inside the boards, `pad` metres off them. True when it was outside; OUT is then the way it left.
  const keepIn = (o, pad) => {
    const s = Math.sign(o.x), x = Math.abs(o.x);
    if (o.z >= BOARDS.z) {
      if (x <= BOARDS.side - pad) return false;
      OUT.x = s; OUT.z = 0; o.x = s * (BOARDS.side - pad); return true;
    }
    const dx = x - BOARDS.x, dz = o.z - BOARDS.z, d = Math.hypot(dx, dz), room = BOARDS.corner - pad;
    if (dx <= 0 || d <= room) return false;
    OUT.x = s * dx / d; OUT.z = dz / d; o.x = s * (BOARDS.x + dx / d * room); o.z = BOARDS.z + dz / d * room; return true;
  };

  // `random` returns 0 to 1, so a test or a replay can repeat a round exactly.
  const create = (random = Math.random) => {
    // `hand` is 1 for a right shot and -1 for a left; `side` and `fwd` are where the puck is from his feet, across and
    // ahead of him. `face` is the way he faces, 0 at the net and positive to his right. For whoever draws him: `carve` is how
    // hard he leans into a turn (m/s2), `drive` how hard he strides, `brake` a hockey stop, `bump` a hit on the boards and `spin` how
    // far through a spin he is.
    const still = { face: 0, turn: 0, carve: 0, drive: 0, brake: 0, bump: 0, spin: 0 };
    const me = { ...still, x: 0, z: START, vx: 0, vz: 0, hand: 1, side: 0, sideV: 0, fwd: HANDS.ahead, charge: 0, load: 0, kind: "wrist", strike: 0, power: 0 };
    const puck = { x: 0, y: PUCK, z: START - HANDS.ahead, vx: 0, vy: 0, vz: 0, held: true };
    // `bite` is the goalie going the wrong way, negative to his blocker side, `poke` his stick coming out towards `pokeX`,
    // and `open` the seconds he will still be out of it: the moment to finish.
    const calm = { bite: 0, poke: 0, pokeX: 0, open: 0 };
    const keeper = { ...calm, x: 0, z: 1.2, vx: 0, down: 0, glove: { x: 0.62, y: 0.95 }, blocker: { x: -0.62, y: 0.95 }, hand: 0, move: "set" };
    const seen = [], hands = [[keeper.glove, 1], [keeper.blocker, -1]];
    let phase = "ready", result = null, clock = 0, spare = 0, skill = goalieAt(0, 0.5), shot = null, beat = 0, fromSide = 0, fromFwd = 0, parted = 0, backing = false;
    let turned = 0, turnedAt = 0, going = 0, fooled = 0, fooledTo = 0, dekes = 0, turnedFwd = 0, move = "", lunge = 0, ready = 0, spinWay = 1, spinFrom = 0, spinNext = 0;
    const reset = (level = 0) => {
      Object.assign(me, still, { x: 0, z: START, vx: 0, vz: 0, side: 0, sideV: 0, fwd: HANDS.ahead, charge: 0, load: 0, kind: "wrist", strike: 0, power: 0 });
      Object.assign(puck, { x: 0, y: PUCK, z: START - HANDS.ahead, vx: 0, vy: 0, vz: 0, held: true });
      Object.assign(keeper, calm, { x: 0, z: 1.2, vx: 0, down: 0, hand: 0, move: "set" });
      keeper.glove.x = 0.62; keeper.blocker.x = -0.62; keeper.glove.y = keeper.blocker.y = 0.95;
      seen.length = 0; phase = "ready"; result = null; clock = spare = beat = parted = 0; turned = turnedAt = going = fooled = dekes = turnedFwd = lunge = ready = spinNext = 0; move = ""; backing = false; shot = null; skill = goalieAt(clamp(level, 0, 1), random());
    };
    const finish = what => { if (phase !== "over") { phase = "over"; result = what; } };
    const release = aim => {
      const how = SHOTS[me.kind], power = me.power, speed = how.slow + (how.fast - how.slow) * power;
      const loose = how.loose + how.wild * power * power + 0.018 * Math.abs(me.vx);
      const tx = aim.x + (random() + random() - 1) * loose, ty = Math.max(PUCK, aim.y + (random() + random() - 1) * loose);
      const dx = tx - puck.x, dy = ty - puck.y, dz = -puck.z, time = Math.max(0.05, Math.hypot(dx, dz) / speed);
      // A flick that reaches the aim point at the goal line, with gravity taken out of the lift.
      Object.assign(puck, { held: false, vx: dx / time, vy: dy / time + 4.9 * time, vz: dz / time });
      shot = { at: clock + (how.hide || 0), power, blur: (random() + random() - 1) * skill.reads, lift: (random() + random() - 1) * skill.reads };
      phase = "shot";
    };
    const skate = input => {
      const ax = clamp(input.x || 0, -1, 1), az = clamp(input.z || 0, -1, 1), want = Math.min(1, Math.hypot(ax, az));
      const legs = puck.held ? 1 : 0.25, pressed = want > 0.05, wish = pressed ? Math.atan2(ax, -az) : 0;
      let v = Math.hypot(me.vx, me.vz), way = v > 0.4 ? Math.atan2(me.vx, -me.vz) : wish, off = 0, bend = 0, dig = 0, easy = 0;
      if (input.spin && !me.spin && puck.held && !me.charge && !me.strike && v > 1 && clock >= spinNext) {
        me.spin = STEP; spinFrom = me.face; spinWay = Math.sign(input.side || 0) || Math.sign(ax) || -me.hand;
      }
      if (pressed) {
        off = wrap(wish - way);
        if (Math.abs(off) > 2) {
          // Back the way he came: both blades across, and he stops before he goes.
          dig = 1; v = Math.max(0, v - SKATE.brake * legs * STEP);
        } else {
          const near = input.burst || Math.abs(wish) > 1.3 ? 1 : clamp((me.z - 1.5) / 5, 0, 1);
          const most = Math.min(want * (input.burst ? SKATE.burst : SKATE.close + (SKATE.top - SKATE.close) * near), Math.abs(wish) > 2.2 ? SKATE.back : 99);
          easy = near < 1 && v > most - 0.4 ? 1 : 0;
          const edge = Math.min(SKATE.spin, SKATE.edge / Math.max(0.4, v)) * legs * STEP;
          bend = clamp(off, -edge, edge); way += bend;
          // A hard carve costs a little speed, and the last of his speed comes slowest.
          v += v < most ? SKATE.push * legs * Math.max(0.3, Math.cos(off)) * (1 - v / (1.15 * most)) * STEP : (most - v) * (easy ? 3 : 1.6) * STEP;
          v *= 1 - 0.16 * Math.abs(bend);
        }
      }
      if (!pressed || !puck.held) v *= Math.exp(-(puck.held ? SKATE.glide : SKATE.coast) * STEP);
      me.vx = v * Math.sin(way); me.vz = -v * Math.cos(way);
      me.x += me.vx * STEP; me.z += me.vz * STEP;
      me.carve += (bend / STEP * v - me.carve) * (1 - Math.exp(-12 * STEP));
      me.drive = toward(me.drive, pressed && !dig ? want * (input.burst ? 1 : easy ? 0.22 : 0.78) : 0, 5 * STEP);
      me.brake = toward(me.brake, dig * Math.min(1, v / 2), 9 * STEP);
      // He faces where he goes and a little into the turn. Backing up, winding up or with the puck gone, he faces the net.
      const net = Math.atan2(-me.x, Math.max(1, me.z)), busy = !puck.held || me.charge > 0 || me.strike > 0;
      backing = v > 0.5 && !dig && Math.abs(way) > (backing ? 1.9 : 2.2);
      const to = busy || backing || dig ? 0.8 * net : v > 0.5 ? clamp(way + 0.3 * clamp(off, -1, 1), -1.75, 1.75) : pressed && Math.abs(wish) < 2 ? wish : 0.8 * net;
      me.turn = toward(me.turn, clamp((to - me.face) * 12, -7.5, 7.5), 75 * STEP); me.face += me.turn * STEP;
      if (me.spin) {
        me.spin = Math.min(1, me.spin + STEP / SPIN.time);
        const slip = SPIN.across / SPIN.time * 6 * me.spin * (1 - me.spin) * STEP; me.x += spinWay * slip; me.turn = 0;
        me.face = wrap(spinFrom + (0.8 * net - spinFrom) * me.spin + spinWay * TURN * ease(me.spin));
        if (me.spin >= 1) { me.spin = 0; spinNext = clock + SPIN.again; }
      }
      // Off the goalie he slides round, and the net and the end boards stop him.
      parted = puck.held ? 0 : Math.min(1, parted + 3 * STEP);
      const girth = SKATE.girth + SKATE.room * parted, front = SKATE.front + SKATE.room * parted;
      const dx = (me.x - keeper.x) / girth, dz = (me.z - keeper.z) / front, d = Math.hypot(dx, dz);
      if (d < 1 && d > 0) {
        me.x = keeper.x + dx / d * girth; me.z = keeper.z + dz / d * front;
        const nx = dx / girth, nz = dz / front, n = Math.hypot(nx, nz), into = (me.vx * nx + me.vz * nz) / n;
        if (into < 0) { me.vx -= into * nx / n; me.vz -= into * nz / n; }
      }
      // The goal line, the gate he came in by and the boards all hold him: he slides along them and loses what he hit with.
      if (me.z < 0.4) { me.z = 0.4; me.vz = Math.max(0, me.vz); }
      if (me.z > BACK) { me.z = BACK; me.vz = Math.min(0, me.vz); }
      me.bump = 0;
      const wall = keepIn(me, BOARDS.body);
      if (wall) { const hit = me.vx * OUT.x + me.vz * OUT.z; if (hit > 0) { me.bump = hit; me.vx -= 1.12 * hit * OUT.x; me.vz -= 1.12 * hit * OUT.z; } }
    };
    // The puck goes where his hands take it: across and back, dragged in, drawn back for a shot and swept through it.
    const handle = input => {
      if (!puck.held) { me.load = toward(me.load, 0, 5 * STEP); return; }
      const hand = me.hand, wind = input.shoot || input.slap;
      if (me.strike > 0) {
        me.strike = Math.min(1, me.strike + STEP / SHOTS[me.kind].sweep);
        const t = me.strike * me.strike, to = me.kind === "backhand" ? -0.32 : 0.24, was = me.side;
        me.side = fromSide + (to * hand - fromSide) * t; me.fwd = fromFwd + (1.08 - fromFwd) * t; me.sideV = (me.side - was) / STEP;
      } else {
        let side = clamp(input.side || 0, -1, 1), fwd = HANDS.ahead - 0.3 * side * side, quick = HANDS.quick;
        if (wind && !me.charge) me.kind = input.slap ? "slap" : me.side * hand < -0.3 ? "backhand" : "wrist";
        if (wind) {
          me.charge += STEP; me.load = clamp(me.charge / HANDS.charge, 0, 1); quick = 4.5;
          if (me.kind === "slap") { side = 0.4 * hand; fwd = 0.88; }
          else if (me.kind === "backhand") { side = -0.62 * hand; fwd = 0.9 - 0.75 * me.load; }
          else { side = 0.6 * hand; fwd = 0.9 - 0.95 * me.load; }
        } else if (input.fake) { me.charge = 0;
        } else if (me.charge > 0) {
          // Let go: a touch is a snap shot, a held one sweeps from where it was drawn back to.
          if (me.kind === "wrist" && me.charge < HANDS.tap) me.kind = "snap";
          me.power = me.kind === "snap" ? 0.4 : me.load; me.strike = STEP / SHOTS[me.kind].sweep; fromSide = me.side; fromFwd = me.fwd;
        } else {
          beat += STEP * HANDS.beat * 2 * Math.PI;
          const pull = clamp(input.pull || 0, 0, 1), out = clamp(-(input.pull || 0), 0, 1), calm = 1 - Math.min(1, 3 * Math.abs(side) + pull + out);
          side = side * (HANDS.wide - 0.4 * pull) + HANDS.rest * hand * (1 - Math.abs(side)) + HANDS.dribble * calm * Math.sin(beat);
          fwd += HANDS.out * out * (1 - 0.5 * Math.abs(input.side || 0)) - HANDS.drag * pull; fwd = Math.max(0.22, fwd);
          // Turning his back, he keeps the puck in close on the far side of him.
          if (me.spin) { side = -0.4 * spinWay; fwd = 0.62; }
          me.load = toward(me.load, 0, 5 * STEP);
        }
        me.sideV = toward(me.sideV, clamp((side - me.side) * 32, -quick, quick), HANDS.push * STEP);
        me.side = clamp(me.side + me.sideV * STEP, -1.25, 1.25); me.fwd += (fwd - me.fwd) * (1 - Math.exp(-(wind ? 13 : 19) * STEP));
      }
      const s = Math.sin(me.face), c = Math.cos(me.face);
      puck.x = me.x + me.side * c + me.fwd * s; puck.z = me.z + me.side * s - me.fwd * c; puck.y = PUCK;
      // Round the goalie and past the post he holds it on the line, to tuck back in behind him.
      if (puck.z < LINE && Math.abs(puck.x) > NET.half - 0.08) puck.z = LINE;
      if (puck.z > 0) keepIn(puck, 0.12);
      if (me.strike >= 1 && puck.z > 0) { release(input.aim || CENTRE); me.strike = 0; me.charge = 0; }
    };
    // Watches his hands for a deke. Each one in a rush fools the goalie for less time, so waving the stick wins nothing.
    const fake = () => {
      const way = Math.abs(me.sideV) > 2 ? Math.sign(me.sideV) : 0;
      if (way && way !== going) { going = way; turned = me.side; turnedAt = clock; turnedFwd = me.fwd; }
      const drag = clamp(turnedFwd - me.fwd, 0, 0.7);
      if (!going || !puck.held || me.charge || me.spin || puck.z > DEKE.from || (me.side - turned) * going < DEKE.far - DEKE.drag * drag) return;
      if (clock - turnedAt < DEKE.quick + 0.3 * drag) buy(-going, 1, drag > 0.3 ? "toe drag" : "deke");
      turned = going * 9;
    };
    // He falls for a move, or does not, and goes `way`.
    const buy = (way, how, name) => {
      fooled = random() < skill.buys ? how * skill.bites * (0.6 + 0.7 * random()) * DEKE.again ** dekes : 0; fooledTo = way; dekes++;
      if (fooled <= 0.08) return;
      move = name;
      // Only a clean move near him earns the moment, not a stick that never stops.
      if (dekes < 3 && puck.z < 5) keeper.open = Math.max(keeper.open, fooled + 0.16);
    };
    // His stick comes out at the puck. True when it gets it.
    const jab = (px, pz) => {
      const off = px - keeper.x, gap = pz - keeper.z;
      if (!lunge) {
        if (puck.held && !me.strike && clock >= ready && gap > POKE.near && gap < POKE.from && Math.abs(off) < POKE.wide && random() < skill.pokes * STEP) { lunge = STEP; keeper.pokeX = off; }
        return false;
      }
      lunge += STEP;
      const t = lunge - POKE.wind, held = POKE.out + POKE.stuck;
      keeper.poke = t < 0 ? 0.16 * ease(lunge / POKE.wind) : t < POKE.out ? 0.16 + 0.84 * t / POKE.out : t < held ? 1 : 1 - ease((t - held) / POKE.back);
      if (t > held + POKE.back) { lunge = 0; keeper.poke = 0; ready = clock + POKE.again; return false; }
      if (t < 0 || t > held || !puck.held) return false;
      const x = keeper.x + keeper.pokeX * keeper.poke, z = keeper.z + POKE.reach * keeper.poke;
      if (Math.abs(puck.x - x) < POKE.blade && puck.z < z + 0.14 && puck.z > keeper.z && !me.spin) return true;
      // Reaching for a puck that has gone, he is there for the taking.
      if (t >= POKE.out && t < POKE.out + STEP && Math.abs(puck.x - x) > POKE.blade + 0.1) { if (dekes < 4) keeper.open = Math.max(keeper.open, 0.42); if (!move) move = "deke"; }
      return false;
    };
    const tend = () => {
      fake(); keeper.open = Math.max(0, keeper.open - STEP);
      // Behind a turned back he loses the puck, and watches where it was.
      if (me.spin && seen.length) { seen.push(seen[seen.length - 2], puck.z); if (me.spin > 0.55 && move !== "spin") { move = "spin"; buy(-spinWay, 0.6, "spin"); } }
      else seen.push(puck.x, puck.z);
      const lag = 2 * Math.round(skill.sees / STEP), at = Math.max(0, seen.length - 2 - lag), px = seen[at], pz = Math.max(0.6, seen[at + 1]);
      if (seen.length > 2 * lag + 240) seen.splice(0, 240);
      // Out to cut the angle down while the skater is far, back towards the crease as he closes in.
      const depth = pz > 12 ? 1.5 : clamp(0.5 + (pz - 2.5) * 0.19, 0.5, 2.3), beside = clamp((1.5 - pz) / 0.9, 0, 1);
      // With the puck brought down beside him he gets back to the line and across to that post, if there is time.
      keeper.z = toward(keeper.z, depth - 0.24 * beside, 2.6 * STEP);
      if (jab(px, pz)) { puck.held = false; puck.vx = 4 * Math.sign(puck.x - keeper.x || 1); puck.vz = 3; return finish({ goal: false, how: "poke" }); }
      const reading = shot && clock - shot.at > skill.sees, time = puck.vz < 0 ? Math.max(0, (keeper.z - puck.z) / puck.vz) : 1;
      const cross = reading ? puck.x + puck.vx * time + shot.blur : 0, high = reading ? puck.y + puck.vy * time - 4.9 * time * time + shot.lift : 0;
      const spot = reading ? clamp(cross, keeper.x - 0.5, keeper.x + 0.5) : clamp(px * (keeper.z / pz * (1 - beside) + 0.8 * beside), -NET.half, NET.half);
      const gap = spot - keeper.x, want = !reading && fooled > 0 ? 0.8 * fooledTo * skill.slides : clamp(gap * 9, -skill.slides, skill.slides) * (1 - 0.3 * keeper.down) * (1 - 0.75 * keeper.poke);
      fooled -= STEP; keeper.bite = toward(keeper.bite, fooled > 0 && !reading ? fooledTo : 0, 9 * STEP);
      keeper.vx = toward(keeper.vx, want, skill.push * STEP); keeper.x += keeper.vx * STEP;
      // He drops for a low shot, and for a puck brought in tight.
      const drop = reading ? high < 0.62 : !shot && (pz < 2.1 || fooled > 0.05 && pz < DEKE.low);
      if (drop || keeper.down > 0 && phase !== "ready") keeper.down = Math.min(1, keeper.down + (drop ? STEP / skill.drops : 0));
      for (const [hand, sign] of hands) {
        const mine = reading && (cross - keeper.x) * sign > 0.12, rest = 0.95 - 0.3 * keeper.down;
        let tx = 0.62 * sign, ty = rest;
        if (mine) { const dx = cross - keeper.x - 0.35 * sign, dy = high - (1.15 - 0.35 * keeper.down), d = Math.hypot(dx, dy) || 1, r = Math.min(d, skill.reach) / d; tx = 0.35 * sign + dx * r; ty = 1.15 - 0.35 * keeper.down + dy * r; }
        const dx = tx - hand.x, dy = ty - hand.y, d = Math.hypot(dx, dy), k = d ? Math.min(1, skill.hands * STEP / d) : 0;
        hand.x += dx * k; hand.y = Math.max(0.15, hand.y + dy * k);
      }
      keeper.move = keeper.down > 0.5 ? "butterfly" : reading ? "reach" : Math.abs(keeper.vx) > 0.8 ? "slide" : "set";
    };
    // Which part of the goalie a puck at x, y meets, or null. The gap between his pads opens as he slides and shuts as he drops.
    const block = (x, y) => {
      const u = x - keeper.x, side = Math.abs(u), d = keeper.down, hole = (0.1 + 0.1 * Math.min(1, Math.abs(keeper.vx) / 3.4)) * (1 - 0.9 * d);
      if (Math.hypot(u - keeper.glove.x, y - keeper.glove.y) < 0.27 + PUCK) return "glove";
      if (Math.hypot(u - keeper.blocker.x, y - keeper.blocker.y) < 0.24 + PUCK) return "blocker";
      if (y < 0.72 - 0.26 * d && side > hole && side < 0.42 + 0.56 * d) return "pads";
      if (y < 0.1 && side <= hole && Math.abs(keeper.vx) < 1.1) return "stick";
      if (y >= 0.4 - 0.15 * d && y < 1.78 - 0.45 * d && side < 0.43) return "body";
      return null;
    };
    const fly = () => {
      const z = puck.z;
      puck.x += puck.vx * STEP; puck.z += puck.vz * STEP; puck.vy -= 9.8 * STEP; puck.y += puck.vy * STEP;
      if (puck.y < PUCK) { puck.y = PUCK; puck.vy = Math.abs(puck.vy) > 1 ? -0.35 * puck.vy : 0; }
      if (phase !== "shot") { puck.vx *= 0.985; puck.vz *= 0.985; return; }
      if (z > keeper.z && puck.z <= keeper.z) {
        const part = block(puck.x, puck.y);
        if (part) {
          const kept = part === "glove" || part === "body";
          puck.vz = kept ? 0 : -0.22 * puck.vz; puck.vx = kept ? 0 : 0.4 * puck.vx + 3 * Math.sign(puck.x - keeper.x); puck.vy = kept ? 0 : 1.2;
          return finish({ goal: false, how: part });
        }
      }
      if (z > 0 && puck.z <= 0) {
        const side = Math.abs(puck.x), rim = NET.post + PUCK;
        if (puck.y < NET.high + rim && Math.abs(side - NET.half) < rim || side < NET.half && Math.abs(puck.y - NET.high) < rim) {
          const inside = side < NET.half - 0.02 && puck.y < NET.high - 0.02;
          if (!inside) { puck.vz *= -0.45; puck.vx *= 0.5; }
          return finish({ goal: inside, how: "post" });
        }
        return finish({ goal: side < NET.half && puck.y < NET.high, how: side < NET.half && puck.y < NET.high ? shot.power < 0.15 ? "tuck" : "shot" : "wide" });
      }
    };
    const tick = input => {
      if (phase === "ready" && (input.x || input.z || input.shoot || input.slap)) phase = "skate";
      if (phase === "ready") return handle(input);
      clock += STEP; skate(input); handle(input); tend();
      if (!puck.held) fly();
      if (phase === "shot" && clock - shot.at > 2) finish({ goal: false, how: "wide" });
      if (phase === "skate") {
        // Carried into the goalie's stick or past the goal line, the attempt is done.
        if (puck.z < keeper.z + 0.12 && puck.z > keeper.z - 0.35 && Math.abs(puck.x - keeper.x) < 0.46 + 0.52 * keeper.down) { puck.held = false; puck.vx = 4 * Math.sign(puck.x - keeper.x || 1); puck.vz = 3; finish({ goal: false, how: "poke" }); }
        else if (puck.z <= 0 || me.z <= 0.4 && Math.abs(me.x) > NET.half + 1.5) { puck.held = false; const inside = puck.z <= 0 && Math.abs(puck.x) < NET.half; finish({ goal: inside, how: inside ? "tuck" : "wide" }); }
        else if (clock > CLOCK) finish({ goal: false, how: "time" });
      }
    };
    // Whole steps only, so every frame rate plays the same.
    const advance = (dt, input) => { spare = Math.min(0.1, spare + dt); while (spare >= STEP) { spare -= STEP; tick(input); } };
    return { advance, reset, me, puck, keeper, get phase() { return phase; }, get move() { return move; }, get result() { return result; }, get clock() { return clock; } };
  };

  // The player's running score, kept by the caller's store and read back with every number checked.
  const count = v => Number.isSafeInteger(v) && v >= 0 ? v : 0;
  const tally = saved => {
    const goals = count(saved?.goals), shots = Math.max(goals, count(saved?.shots)), streak = Math.min(goals, count(saved?.streak));
    return { shots, goals, streak, best: Math.min(goals, Math.max(streak, count(saved?.best))) };
  };
  const scored = (t, goal) => { const streak = goal ? t.streak + 1 : 0; return { shots: t.shots + 1, goals: t.goals + (goal ? 1 : 0), streak, best: Math.max(t.best, streak) }; };
  const levelFor = t => Math.min(1, t.streak / 6);
  BL.iceShootout = Object.freeze({ NET, START, STEP, HANDS, SHOTS, create, tally, scored, levelFor });
})();
