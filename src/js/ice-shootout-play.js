// A one-on-one ice shootout in the frozen lounge: the visitor gears up, skates in alone and shoots on the gorilla
// waiter, who is in goal. This is its stages, camera, score bug and instant replay; ice-shootout-rules.js decides what is
// a goal and ice-shootout-controls.js reads the visitor's hands. The tally, whether they shoot left or right and whether
// they play through his eyes stay with the visitor in localStorage.
(() => {
  "use strict";

  const BL = window.BL, G = BL.iceShootout, R = BL.iceShootoutRink;
  const KEY = "oogaboogaland.ice-shootout", HAND_KEY = "oogaboogaland.ice-shootout-hand", VIEW_KEY = "oogaboogaland.ice-shootout-view";
  const SUIT = 3.6, BEAT = .85, CHEER = 2.3, REPLAY = 2, SIDE = 5.5, RATE = .45, SLOW = .5, CLEAR = .46, RAD = Math.PI / 180;
  const HZ = 120, FRAMES = 193, STRIDE = 36, MPH = 2.237;
  const KINDS = Object.keys(G.SHOTS), CALLED = { wrist: "WRIST SHOT", snap: "SNAP SHOT", backhand: "BACKHAND", slap: "SLAP SHOT" };
  const MOVES = ["set", "slide", "reach", "butterfly"];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const damp = (speed, dt) => 1 - Math.exp(-speed * dt);
  const load = () => { try { return G.tally(JSON.parse(localStorage.getItem(KEY))); } catch { return G.tally(null); } };
  const store = t => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* Keep the visit's score in memory. */ } };

  const loadHand = () => { try { const v = localStorage.getItem(HAND_KEY); return v === "left" ? -1 : v === "right" ? 1 : 0; } catch { return 0; } };
  const keepHand = v => { try { localStorage.setItem(HAND_KEY, v < 0 ? "left" : "right"); } catch { /* Keep the choice for this visit. */ } };

  const loadView = () => { try { return localStorage.getItem(VIEW_KEY) === "eyes"; } catch { return false; } };
  const keepView = eyes => { try { localStorage.setItem(VIEW_KEY, eyes ? "eyes" : "behind"); } catch { /* Keep the choice for this visit. */ } };

  // Fixed-rate history keeps the replay independent of display refresh.
  const recorder = game => {
    const data = new Float32Array(FRAMES * STRIDE), frame = new Float64Array(STRIDE);
    const me = { ...game.me }, puck = { ...game.puck };
    const keeper = { ...game.keeper, glove: { ...game.keeper.glove }, blocker: { ...game.keeper.blocker } };
    let head = 0, count = 0;

    const record = () => {
      const m = game.me, p = game.puck, k = game.keeper, i = head * STRIDE;
      data[i] = m.x; data[i + 1] = m.z; data[i + 2] = m.vx; data[i + 3] = m.vz;
      data[i + 4] = m.side; data[i + 5] = m.charge;
      data[i + 6] = p.x; data[i + 7] = p.y; data[i + 8] = p.z;
      data[i + 9] = p.vx; data[i + 10] = p.vy; data[i + 11] = p.vz; data[i + 12] = p.held ? 1 : 0;
      data[i + 13] = k.x; data[i + 14] = k.z; data[i + 15] = k.vx; data[i + 16] = k.down;
      data[i + 17] = k.glove.x; data[i + 18] = k.glove.y;
      data[i + 19] = k.blocker.x; data[i + 20] = k.blocker.y;
      data[i + 21] = k.hand;
      data[i + 22] = k.move === "butterfly" ? 3 : k.move === "reach" ? 2 : k.move === "slide" ? 1 : 0;
      data[i + 23] = m.sideV; data[i + 24] = m.fwd; data[i + 25] = m.load;
      data[i + 26] = m.strike; data[i + 27] = m.power; data[i + 28] = KINDS.indexOf(m.kind);
      data[i + 29] = m.face; data[i + 30] = m.carve; data[i + 31] = m.drive; data[i + 32] = m.brake;
      data[i + 33] = k.poke; data[i + 34] = k.pokeX; data[i + 35] = k.bite;
      head = (head + 1) % FRAMES;
      count = Math.min(FRAMES, count + 1);
    };

    const sample = age => {
      const n = clamp(age * HZ, 0, count - 1), whole = Math.floor(n), f = n - whole;
      const a = (head - 1 - whole + FRAMES) % FRAMES * STRIDE;
      const b = (a + (FRAMES - 1) * STRIDE) % (FRAMES * STRIDE);
      for (let j = 0; j < STRIDE; j++) frame[j] = mix(data[a + j], data[b + j], f);
      const discrete = f < .5 ? a : b, turn = data[b + 29] - data[a + 29];
      // A spin runs round the back of the circle.
      if (Math.abs(turn) > Math.PI) frame[29] = data[a + 29] + (turn - 2 * Math.PI * Math.sign(turn)) * f;
      me.x = frame[0]; me.z = frame[1]; me.vx = frame[2]; me.vz = frame[3];
      me.side = frame[4]; me.charge = frame[5];
      puck.x = frame[6]; puck.y = frame[7]; puck.z = frame[8];
      puck.vx = frame[9]; puck.vy = frame[10]; puck.vz = frame[11]; puck.held = !!data[discrete + 12];
      keeper.x = frame[13]; keeper.z = frame[14]; keeper.vx = frame[15]; keeper.down = frame[16];
      keeper.glove.x = frame[17]; keeper.glove.y = frame[18];
      keeper.blocker.x = frame[19]; keeper.blocker.y = frame[20];
      keeper.hand = frame[21]; keeper.move = MOVES[data[discrete + 22]];
      me.hand = game.me.hand; me.sideV = frame[23]; me.fwd = frame[24]; me.load = frame[25];
      me.strike = data[discrete + 26]; me.power = frame[27]; me.kind = KINDS[data[discrete + 28]];
      me.face = frame[29]; me.carve = frame[30]; me.drive = frame[31]; me.brake = frame[32];
      keeper.poke = frame[33]; keeper.pokeX = frame[34]; keeper.bite = frame[35];
    };

    const reset = () => { head = count = 0; record(); sample(0); };
    return { record, sample, reset, me, puck, keeper };
  };

  const create = ({ parent, floor, camera, pilot, avatar, renderer, random, onClose }) => {
    const rink = R.create(parent, floor), origin = R.PLACE;
    const audio = BL.iceShootoutAudio.create(), game = G.create(random), tape = recorder(game);
    const input = { x: 0, z: 0, side: 0, pull: 0, burst: false, shoot: false, slap: false, fake: false, aim: { x: 0, y: .95 } };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const idlePuck = { ...game.puck };
    const lite = renderer.kind !== "webgl2" || window.matchMedia("(pointer: coarse)").matches;
    let house = null, stage = "off", since = 0, spare = 0, saved = null, skater = null, goalie = null, wait = 1.5, disposed = false;
    let tally = load(), taught = tally.shots > 0, counted = false, hand = loadHand() || 1, chosen = loadHand() !== 0;
    let shotSpeed = 0, shotKind = "", replaySide = 1, highGoal = false, spectacular = false;
    let events = 0, frozenClock = 14;
    let shake = 0, shakeTime = 0, breathTime = 0, keeperBreath = 0, stickTime = 0, lastSide = 0;
    let markX = -1, markY = -1, markPower = -1;
    const sprayWait = new Float32Array(4);
    let roar = -1;

    // The two score rows share the same columns at every screen size.
    const el = (tag, cls, text) => {
      const node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const dialog = el("dialog", "ice-shootout");
    dialog.setAttribute("aria-label", "Ice shootout");
    const surface = el("div", "ice-surface");
    surface.tabIndex = -1;
    const bug = el("div", "ice-bug"), top = el("div", "ice-row ice-primary"), bottom = el("div", "ice-row ice-secondary");
    const team = el("div", "ice-team");
    team.append(el("b", "ice-number", "27"), el("span", "ice-name", "OOGA"));
    const cell = (row, label) => {
      const box = el("div", "ice-cell"), value = el("b", "ice-value", "0");
      box.append(el("span", "ice-label", label), value);
      row.append(box);
      return value;
    };
    top.append(team);
    const goals = cell(top, "GOALS"), clock = el("b", "ice-clock", "0:14");
    top.append(clock);
    const shots = cell(bottom, "SHOTS"), streak = cell(bottom, "STREAK"), best = cell(bottom, "BEST");
    bug.append(top, bottom);

    const call = el("output", "ice-call"), help = el("p", "ice-help");
    call.setAttribute("aria-live", "polite");
    call.setAttribute("aria-atomic", "true");
    const leave = el("button", "ice-leave");
    leave.type = "button";
    leave.setAttribute("aria-label", "Leave the ice");
    leave.append(el("span", "ice-exit-label", "Leave the ice"), el("span", "ice-exit-icon", "×"));

    const mark = el("div", "ice-aim");
    mark.setAttribute("aria-hidden", "true");
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 48 48");
    const circle = (radius, cls) => {
      const c = document.createElementNS(svgNS, "circle");
      c.setAttribute("cx", "24"); c.setAttribute("cy", "24"); c.setAttribute("r", radius);
      c.setAttribute("class", cls); svg.append(c); return c;
    };
    circle("13", "ice-ring-edge"); circle("13", "ice-ring");
    const ticks = document.createElementNS(svgNS, "path");
    ticks.setAttribute("class", "ice-ticks");
    ticks.setAttribute("d", "M24 3V9 M24 39V45 M3 24H9 M39 24H45");
    svg.append(ticks);
    const arc = circle("17", "ice-charge");
    arc.setAttribute("pathLength", "100");
    arc.setAttribute("stroke-dasharray", "100");
    arc.setAttribute("stroke-dashoffset", "100");
    arc.setAttribute("transform", "rotate(-90 24 24)");
    mark.append(svg); mark.hidden = true;

    // The two sticks to choose from while he gears up, and a small one to change hands later.
    const button = (cls, text) => { const b = el("button", cls, text); b.type = "button"; return b; };
    const card = el("div", "ice-card"), pick = el("div", "ice-pick");
    const lefty = button("ice-hand ice-hand-left"), righty = button("ice-hand ice-hand-right");
    lefty.append(el("b", "", "Lefty"), el("span", "", "Blade on the left"));
    righty.append(el("b", "", "Righty"), el("span", "", "Blade on the right"));
    const moves = el("dl", "ice-moves");
    pick.append(lefty, righty); card.append(el("p", "ice-ask", "Which way do you shoot?"), pick, moves);
    const turn = button("ice-turn");
    const peek = button("ice-turn ice-view");
    let eyes = loadView();
    const showView = () => {
      peek.textContent = eyes ? "First person" : "Third person";
      peek.setAttribute("aria-label", eyes ? "First person view. Change to third person" : "Third person view. Change to first person");
    };
    const showHand = () => {
      lefty.setAttribute("aria-pressed", hand < 0); righty.setAttribute("aria-pressed", hand > 0);
      turn.textContent = hand < 0 ? "Lefty" : "Righty";
      turn.setAttribute("aria-label", hand < 0 ? "Shooting left. Change to right" : "Shooting right. Change to left");
    };
    const MOVES_BY = {
      mouse: [["W A S D", "skate"], ["Shift", "sprint"], ["Mouse side to side", "deke"], ["Mouse back", "toe drag"], ["Q", "spin"], ["Left button", "wrist shot"], ["Right button", "slap shot"], ["H", "change hands"], ["V", "first person"]],
      pad: [["Left stick", "skate, aim"], ["Right stick across", "deke"], ["Right stick up", "snap shot"], ["Down, then up", "slap shot"], ["Hold RT", "wrist shot"], ["LB + down", "toe drag"], ["Press right stick", "spin"], ["X", "first person"]],
      touch: [["Left thumb", "skate"], ["Right thumb across", "deke"], ["Flick up", "snap shot"], ["Hold still", "wrist shot"], ["Pull down", "slap shot"], ["Lift", "shoot"]]
    };
    MOVES_BY.keys = [["W A S D", "skate, aim"], ["Shift", "sprint"], ["← →", "deke"], ["E", "toe drag"], ["Q", "spin"], ["↑", "snap shot"], ["Hold Space", "wrist shot"], ["Hold ↓", "slap shot"], ["V", "first person"]];
    const TIPS = {
      mouse: "Move the puck with the mouse · Hold and let go to shoot", keys: "Arrows deke · Hold Space, aim with WASD, let go",
      pad: "Right stick to deke · Up to snap, down then up to slap", touch: "Swipe right to deke · Flick up to shoot"
    };
    let taughtFor = "";
    const teachFor = what => {
      if (taughtFor === what) return;
      taughtFor = what; help.textContent = TIPS[what];
      moves.replaceChildren(...MOVES_BY[what].map(([how, does]) => { const row = el("div"); row.append(el("dt", "", how), el("dd", "", does)); return row; }));
    };
    showHand(); showView();
    dialog.append(surface, bug, call, mark, help, card, turn, peek, leave);
    document.body.append(dialog);

    // Precompute the strings used by the moving reticle.
    const positions = new Array(4097), powers = new Array(101), times = new Array(15);
    for (let i = 0; i <= 4096; i++) positions[i] = (i * 100 / 4096).toFixed(4) + "%";
    for (let i = 0; i <= 100; i++) powers[i] = String(100 - i);
    for (let i = 0; i <= 14; i++) times[i] = "0:" + String(i).padStart(2, "0");
    const board = { goals: -1, shots: -1, streak: -1, best: -1, clock: -1, say: "" };
    let announcement = "", urgent = false;
    const say = (text, kind = "") => {
      if (announcement === text && call.dataset.kind === kind) return;
      announcement = text;
      call.textContent = text;
      call.dataset.kind = kind;
    };
    const words = () => {
      const seconds = stage === "play" ? Math.max(0, 14 - game.clock) : frozenClock;
      const n = clamp(Math.ceil(seconds), 0, 14), hurry = seconds < 5;
      if (hurry !== urgent) { urgent = hurry; clock.classList.toggle("ice-urgent", hurry); }
      if (board.clock === n && board.shots === tally.shots && board.say === announcement) return;
      if (board.shots !== tally.shots) {
        goals.textContent = String(tally.goals).padStart(2, "0");
        shots.textContent = String(tally.shots).padStart(2, "0");
        streak.textContent = tally.streak; best.textContent = tally.best;
      }
      if (board.clock !== n) clock.textContent = times[n];
      board.goals = tally.goals; board.shots = tally.shots; board.streak = tally.streak;
      board.best = tally.best; board.clock = n; board.say = announcement;
      rink.board.show(board);
    };

    // Camera coordinates and the exact inverse used for aiming.
    const cam = { x: 0, y: 1.65, z: 24.3, yaw: 0, pitch: 0, fov: 43 * RAD };
    const basis = { rx: 1, rz: 0, cp: 1, sp: 0, tan: 1, wide: 1 };
    const projected = { x: 0, y: 0, depth: 0 };
    let aspect = 1, portrait = 0, followX = 0, followZ = G.START, shoulder = 0, zoom = 0, flank = 1, inner = 1, veer = 0;
    let seat = 0, gaze = 0, unseen = null, bench = null, pace = 1, bitten = false, told = 0;
    const peer = { x: 0, y: 0, z: 0 };
    let cameraReady = false;
    const lens = () => {
      basis.rx = Math.cos(cam.yaw); basis.rz = Math.sin(cam.yaw);
      basis.cp = Math.cos(cam.pitch); basis.sp = Math.sin(cam.pitch);
      basis.tan = Math.tan(cam.fov / 2); basis.wide = basis.tan * aspect;
    };
    const project = (x, y, z) => {
      const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
      const f = dx * basis.rz - dz * basis.rx;
      const d = f * basis.cp + dy * basis.sp;
      projected.depth = d;
      const s = .5 / Math.max(.001, d);
      projected.x = .5 + (dx * basis.rx + dz * basis.rz) * s / basis.wide;
      projected.y = .5 - (dy * basis.cp - f * basis.sp) * s / basis.tan;
    };
    const ray = { x: 0, y: 0 };
    const under = (sx, sy, z) => {
      const right = sx * basis.wide, above = sy * basis.tan;
      const forward = basis.cp - above * basis.sp;
      const dx = basis.rz * forward + basis.rx * right;
      const dy = basis.sp + basis.cp * above;
      const dz = -basis.rx * forward + basis.rz * right;
      const t = dz < -.0001 ? Math.max(0, (z - cam.z) / dz) : 0;
      ray.x = cam.x + dx * t; ray.y = cam.y + dy * t;
    };
    const look = (x, y, z) => {
      const dx = x - cam.x, dz = cam.z - z;
      cam.yaw = Math.atan2(dx, dz);
      cam.pitch = Math.atan2(y - cam.y, Math.hypot(dx, dz));
    };

    // How far the goalie stands clear of him in the picture, in screen widths, to the side he is seen on or above him.
    const clearance = (m, k) => {
      const way = flank < 0 ? -1 : 1;
      project(m.x, 1.16, m.z);
      const hx = projected.x, hy = projected.y;
      const hr = .52 / (2 * basis.wide * Math.max(.25, projected.depth - .18));
      project(k.x, 1.29 - .4 * k.down, k.z);
      const kr = .46 / (2 * basis.wide * Math.max(.25, projected.depth - .15));
      const dx = way * (projected.x - hx), dy = (projected.y - hy) / aspect;
      return Math.hypot(Math.max(0, dx), dy) - hr - kr;
    };

    // Close behind him and only a little to one side, and higher as he nears the goalie, who is then seen over him.
    const square = k => clamp(Math.atan2(followX - .3 * k.x, Math.max(3, followZ + 1.5)), -.8, .8);
    const frameApproach = (m, k, near, extra) => {
      const back = mix(4.2, 5, near) + .65 * portrait, side = 1 + .1 * portrait;
      const radius = Math.hypot(back, side) + .36 * extra;
      // Mostly square to the net, so the ice holds still under a cut and only a wide angle brings the lens round.
      // Inside the boards, and never round behind the net.
      const front = Math.acos(clamp((.6 - followZ) / radius, -1, 1));
      const angle = clamp(clamp(clamp(square(k) + flank * (Math.atan2(side, back) + .1 * extra) + veer, -.75, .75), -front, front),
        Math.asin(clamp((-SIDE - followX) / radius, -1, 1)), Math.asin(clamp((SIDE - followX) / radius, -1, 1)));
      cam.x = followX + Math.sin(angle) * radius;
      cam.z = followZ + Math.cos(angle) * radius;
      cam.y = mix(2.05, 3.1, near) + .7 * portrait + 2 * extra;
      cam.fov = (43 - 4 * near + 25 * portrait + 2 * extra - 1.65 * zoom) * RAD;
      const wide = Math.tan(cam.fov / 2) * aspect;
      const focusX = k.x * .74, focusZ = k.z * .72;
      cam.yaw = Math.atan2(focusX - cam.x, cam.z - focusZ) - flank * Math.atan(.12 * wide);
      // He stays in the picture too, near its edge at the widest.
      const him = Math.atan2(m.x - cam.x, cam.z - m.z), hold = .62 * Math.atan(wide);
      cam.yaw = clamp(cam.yaw, him - hold, him + hold);
      const rx = Math.cos(cam.yaw), rz = Math.sin(cam.yaw);
      const feet = Math.max(.3, (m.x - cam.x) * rz + (cam.z - m.z) * rx);
      const end = Math.max(.3, (focusX - cam.x) * rz + (cam.z - focusZ) * rx);
      const pitch = Math.atan2(.8 - cam.y, end) - .075;
      const bottomLimit = Math.atan2(-cam.y, feet) + .414 * cam.fov;
      const topLimit = Math.atan2(1.65 - cam.y, end) - .39 * cam.fov;
      cam.pitch = Math.max(topLimit, Math.min(pitch, bottomLimit));
      lens();
    };

    const approach = (dt, m, k, snap) => {
      const track = snap ? 1 : damp(15, dt);
      followX += (m.x + m.vx * .052 - followX) * track;
      followZ += (m.z + m.vz * .052 - followZ) * track;
      zoom += ((game.puck.held ? m.load : 0) - zoom) * (snap ? 1 : damp(8, dt));
      const near = 1 - ease((Math.hypot(m.x - k.x, m.z - k.z) - 2) / 13);
      // Over the shoulder his stick is on, or the one nearer the middle of the ice once he is out wide, so he never
      // stands between the lens and the goalie for long.
      if (snap) inner = flank = m.hand; else if (followX > 2.4) inner = -1; else if (followX < -2.4) inner = 1;
      flank += (inner - flank) * (snap ? 1 : damp(2.4, dt));
      // He must not stand between the lens and the puck: when he would, it eases to the clear side of him.
      let aside = 0;
      if (game.puck.held) {
        const line = Math.atan2(game.puck.x - m.x, m.z - game.puck.z) + square(k) + flank * .2;
        const turn = Math.atan2(Math.sin(line), Math.cos(line));
        if (Math.abs(turn) < CLEAR) aside = Math.min(1, near * 2) * ((turn < 0 ? -CLEAR : CLEAR) - turn);
      }
      veer += (clamp(aside, -.55, .55) - veer) * (snap ? 1 : damp(6, dt));
      frameApproach(m, k, near, 0);
      let wanted = 0;
      if (clearance(m, k) < .074) {
        let lo = 0, hi = 1;
        for (let j = 0; j < 7; j++) {
          const mid = (lo + hi) * .5;
          frameApproach(m, k, near, mid);
          if (clearance(m, k) < .074) lo = mid; else hi = mid;
        }
        wanted = hi;
      }
      shoulder += (wanted - shoulder) * (snap ? 1 : damp(wanted > shoulder ? 17 : 5, dt));
      frameApproach(m, k, near, shoulder);
      if (clearance(m, k) < .06 && wanted > shoulder) {
        shoulder = Math.min(wanted, shoulder + .05);
        frameApproach(m, k, near, shoulder);
      }
    };

    // Through his eyes: the net ahead, his gloves, stick and the puck below. The view turns part of the way he turns, so a
    // cut is felt without losing the goal. `seat` carries the lens between the two views.
    const throughEyes = (dt, m, snap) => {
      const fov = (80 + 8 * portrait - 5 * zoom) * RAD;
      const at = skater.mouth, k = snap ? 1 : damp(14, dt);
      // The lens leans into a turn with his head, but stays over his skates, so the puck is always at the foot of the view.
      const s = Math.sin(m.face), c = Math.cos(m.face), dx = at.x - origin.x - m.x, dz = at.z - origin.z - m.z;
      const lean = clamp(dx * c + dz * s, -.45, .45), back = .04 + .5 * portrait;
      peer.x += (lean * c - back * s - peer.x) * k; peer.z += (lean * s + back * c - peer.z) * k;
      peer.y += (clamp(at.y - floor + skater.eye + .2 * portrait, .95, 1.6) - peer.y) * k;
      const net = Math.atan2(-m.x, Math.max(1.5, m.z)), most = mix(.7, .35, portrait), to = m.spin ? net : m.face + clamp((net - m.face) * .65, -most, most);
      gaze += (to - gaze) * (snap ? 1 : damp(8, dt));
      cam.x = mix(cam.x, m.x + peer.x, seat); cam.z = mix(cam.z, m.z + peer.z, seat); cam.y = mix(cam.y, peer.y, seat);
      cam.yaw = mix(cam.yaw, gaze, seat); cam.fov = mix(cam.fov, fov, seat);
      cam.pitch = mix(cam.pitch, Math.atan2(-peer.y, .95 + back) + .36 * fov, seat);
    };
    // His own head and chest are out of the way while the lens is in them; his gloves and stick stay, so nothing covers the puck.
    const hideTrunk = on => {
      const trunk = on && skater ? skater.trunk : null;
      if (trunk === unseen) return;
      if (unseen) for (const n of unseen) BL.scene.hideFromCamera(n, hero, false);
      unseen = trunk;
      if (unseen) for (const n of unseen) BL.scene.hideFromCamera(n, hero, true);
    };
    // His pet sits at the end of the boards and watches, instead of trotting out after the puck.
    const seatPet = on => {
      const pet = avatar()?.pet;
      if (on && pet && !pet.hold && !pet.drive) pet.hold = bench = { x: origin.x - 5.7, y: floor, z: origin.z + 15.6, yaw: Math.PI - .5, sit: true };
      else if (!on) { if (pet && bench && pet.hold === bench) pet.hold = null; bench = null; }
    };

    const suitCamera = () => {
      if (reduced.matches) {
        cam.x = 1.45; cam.y = 1.65; cam.z = G.START + 3.3;
        cam.fov = (43 + 25 * portrait) * RAD; look(0, .78, G.START - 1.45);
        return;
      }
      const u = since / SUIT, rise = ease(u * 1.35), swing = ease((u - .37) / .63);
      const a = mix(2.78, Math.atan2(1.45, 3.3), swing);
      const radius = mix(2.5 + .5 * portrait, 3.9, ease(u * 1.7));
      cam.x = Math.sin(a) * radius; cam.z = G.START + Math.cos(a) * radius;
      cam.y = mix(.42, 1.5 + .65 * portrait, rise) + .15 * Math.sin(Math.PI * swing);
      cam.fov = (39 + 4 * ease(u) + portrait * 25) * RAD;
      look(0, mix(.5, 1.02, ease(u * 2.1)), G.START - 1.35 * ease((u - .78) / .22));
      if (u > .82) {
        const x = cam.x, y = cam.y, z = cam.z, yaw = cam.yaw, pitch = cam.pitch, fov = cam.fov;
        const blend = ease((u - .82) / .18);
        approach(0, game.me, game.keeper, true);
        cam.x = mix(x, cam.x, blend); cam.y = mix(y, cam.y, blend); cam.z = mix(z, cam.z, blend);
        cam.yaw = mix(yaw, cam.yaw, blend); cam.pitch = mix(pitch, cam.pitch, blend); cam.fov = mix(fov, cam.fov, blend);
      }
    };

    // After a goal he turns to the lens with his arms up, the net and the board behind him.
    const hero = { x: 0, z: 0, dx: 0, dz: 1 };
    const FAR = 3.4;
    const faceHero = m => {
      const dx = m.x, dz = m.z + 2.5, l = Math.hypot(dx, dz);
      hero.x = m.x; hero.z = m.z;
      hero.dx = (clamp(m.x + dx / l * FAR, -SIDE, SIDE) - m.x) / FAR;
      hero.dx = clamp(hero.dx, -.9, .9); hero.dz = Math.sqrt(1 - hero.dx * hero.dx);
    };
    const slides = () => .9 * (1 - Math.exp(-1.4 * since));
    // The lens rushes in low and swings round him, so the crowd on its feet behind him fills the picture.
    const heroCamera = () => {
      const t = reduced.matches ? .6 : 1 - (1 - clamp(since / CHEER, 0, 1)) ** 2.4, a = reduced.matches ? 0 : replaySide * mix(-.2, .16, ease(since / CHEER));
      // A wide screen is short, so the lens stands back for a tall Ooga and comes close for a small one.
      const fit = mix(clamp(skater.tall / 1.9, .9, 1.25), 1, portrait);
      const s = Math.sin(a), c = Math.cos(a), dx = hero.dx * c + hero.dz * s, dz = hero.dz * c - hero.dx * s;
      const px = hero.x + hero.dx * .55, pz = hero.z + hero.dz * .55, far = mix(4.1, mix(3.5, 2.75, portrait), t) * fit + .75 * portrait;
      cam.x = clamp(px + dx * far, -SIDE, SIDE); cam.z = pz + dz * far;
      cam.y = mix(.62, .84, t); cam.fov = (41 + 22 * portrait) * RAD;
      const him = Math.atan2(px - cam.x, cam.z - pz), net = Math.atan2(-cam.x, cam.z + 1);
      const wide = Math.atan(Math.tan(cam.fov / 2) * aspect);
      cam.yaw = him + clamp((net - him) * .5, -.34 * wide, .34 * wide);
      cam.pitch = Math.max(mix(.1, .075, t), Math.atan2(skater.tall + .3 - cam.y, far + .35 - slides()) - cam.fov / 2);
    };

    const replayCamera = (p, k) => {
      const behind = highGoal && since >= 1.28;
      const sway = reduced.matches ? 0 : .014;
      if (behind) {
        cam.x = -replaySide * 1.38 + sway * Math.sin(since * 7.1);
        cam.y = 1.93 + sway * Math.cos(since * 5.6);
        cam.z = -2.68;
        cam.fov = (44 + 24 * portrait) * RAD;
        look(.4 * p.x + .2 * k.x, 1.03, .32);
      } else {
        // From the side, holding the puck and the goalie together; the lens closes in as the shot does. A tall screen
        // is too narrow for that, so it watches him come in from beside the net.
        const tall = portrait > .5;
        cam.x = replaySide * (tall ? 2.35 : 5) + sway * Math.sin(since * 5.3);
        cam.y = (tall ? 1.95 : 1.25) + sway * Math.sin(since * 7.4);
        cam.z = (tall ? -2.5 : 2.2) + sway * Math.cos(since * 4.3);
        const a = Math.atan2(p.x - cam.x, cam.z - p.z), b = Math.atan2(k.x - cam.x, cam.z - k.z);
        const apart = Math.atan2(Math.sin(a - b), Math.cos(a - b)), half = Math.abs(apart) / 2 + .27;
        cam.fov = clamp(2 * Math.atan(Math.tan(Math.min(half, 1.1)) / aspect), 33 * RAD, (62 + 14 * portrait) * RAD);
        cam.yaw = b + apart / 2;
        cam.pitch = Math.atan2(.86 - cam.y, Math.hypot(cam.x - k.x, cam.z - k.z));
      }
    };

    const place = () => {
      if (stage === "off") return;
      const p = camera.position, t = camera.target;
      const j = reduced.matches ? 0 : shake;
      const sx = j * Math.sin(shakeTime * 137), sy = j * Math.sin(shakeTime * 173 + .7);
      p.x = origin.x + cam.x; p.y = floor + cam.y; p.z = origin.z + cam.z;
      t.x = p.x + basis.rz * basis.cp * 5 + sx * basis.rx;
      t.y = p.y + basis.sp * 5 + sy;
      t.z = p.z - basis.rx * basis.cp * 5 + sx * basis.rz;
      camera.up = null; camera.orthoMix = 0; camera.fov = cam.fov;
    };
    const updateCamera = (dt, m, p, k) => {
      aspect = Math.max(.25, renderer.size.width / Math.max(1, renderer.size.height));
      portrait = 1 - ease((aspect - .53) / .72);
      if (stage === "suit") suitCamera();
      else if (stage === "replay") replayCamera(p, k);
      else if (stage === "cheer") heroCamera();
      else {
        const snap = !cameraReady, inside = eyes ? 1 : 0;
        approach(dt, m, k, snap);
        seat = snap || reduced.matches ? inside : inside > seat ? Math.min(1, seat + 4.5 * dt) : Math.max(0, seat - 4.5 * dt);
        if (seat > 0) throughEyes(dt, m, snap);
      }
      hideTrunk(seat > .55 && (stage === "play" || stage === "moment"));
      cameraReady = true;
      lens(); place();
    };
    const reticle = () => {
      if (stage !== "play" || !game.puck.held || !controls.aiming) { mark.hidden = true; return; }
      project(input.aim.x, input.aim.y, 0);
      const x = Math.round(projected.x * 4096), y = Math.round(projected.y * 4096);
      if (projected.depth <= 0 || x < 0 || x > 4096 || y < 0 || y > 4096) { mark.hidden = true; return; }
      const power = Math.round(game.me.load * 100);
      if (x !== markX) { mark.style.left = positions[x]; markX = x; }
      if (y !== markY) { mark.style.top = positions[y]; markY = y; }
      if (power !== markPower) { arc.setAttribute("stroke-dashoffset", powers[power]); markPower = power; }
      mark.hidden = false;
    };

    // Off the clock he is the waiter again, so the net stands empty.
    const enter = name => { stage = name; since = 0; dialog.dataset.stage = name; if (goalie) goalie.agent.root.visible = name !== "off"; };
    const teach = () => {
      if (taught) return;
      taught = true;
      help.classList.add("ice-faded");
    };
    const commit = () => {
      if (counted || !game.result) return;
      counted = true; tally = G.scored(tally, game.result.goal); store(tally);
    };
    const prepare = () => {
      game.me.hand = hand; game.reset(G.levelFor(tally)); tape.reset();
      spare = 0; events = 0; counted = false;
      frozenClock = 14; shotSpeed = 0; shotKind = ""; spectacular = highGoal = false;
      followX = 0; followZ = G.START; shoulder = zoom = 0; cameraReady = false;
      shake = shakeTime = 0; stickTime = lastSide = 0;
      breathTime = .7; keeperBreath = 1.23; sprayWait.fill(0);
      rink.beacon(false); rink.puck.visible = true;
      say(""); controls.clearShot();
    };
    const startPlay = () => {
      enter("play"); cameraReady = false;
      audio.quiet(false); roar = -1; house.mood("rush", 0);
      controls.hold();
      help.hidden = taught;
      if (!taught) help.classList.remove("ice-faded");
      updateCamera(0, game.me, game.puck, game.keeper);
      words(); reticle();
    };
    const next = () => {
      rink.clear(); prepare(); startPlay();
    };
    // A key or button takes the hand that is lit. A stray tap only hurries the gear until a hand is picked.
    const skip = tapped => {
      if (stage === "suit") {
        if (tapped && !chosen) { since = SUIT; return true; }
        chosen = true; keepHand(hand); controls.clear(); audio.whistle(); startPlay(); return true;
      }
      if (stage === "replay" || stage === "cheer") {
        controls.clear(); next(); return true;
      }
      return false;
    };

    const swap = to => {
      chosen = true; keepHand(to);
      if (to === hand) return;
      hand = to; showHand();
      // Mid-rush the new stick waits for the next puck.
      if (stage === "suit" || game.phase === "ready") game.me.hand = hand;
    };
    const watch = to => {
      if (to === eyes) return;
      eyes = to; keepView(eyes); showView();
    };
    const controls = BL.iceShootoutControls.create({ dialog, surface, input, game, lens: { under, ray }, stage: () => stage,
      on: { skip, close: () => close(), wake: () => audio.wake(), swap: () => swap(-hand), pick: swap, view: (to = !eyes) => watch(to) } });
    lefty.addEventListener("click", () => swap(-1));
    righty.addEventListener("click", () => swap(1));
    turn.addEventListener("click", () => { swap(-hand); surface.focus(); });
    peek.addEventListener("click", () => { watch(!eyes); surface.focus(); });
    dialog.addEventListener("cancel", e => { e.preventDefault(); close(); });
    leave.addEventListener("click", () => close());

    // Pick the side with a clear line from the lens to the save.
    const replayClearance = side => {
      const m = tape.me, k = tape.keeper, p = tape.puck;
      const dx = k.x - side * 5, dz = k.z - 2.2;
      const mx = m.x - side * 5, mz = m.z - 2.2;
      const d2 = dx * dx + dz * dz;
      const u = clamp((mx * dx + mz * dz) / d2, 0, 1);
      const gap = Math.hypot(mx - u * dx, mz - u * dz);
      return Math.min(gap, 2.4) + side * clamp(p.x - k.x, -1, 1) * .45;
    };
    const impact = () => {
      const r = game.result, p = game.puck;
      frozenClock = Math.max(0, 14 - game.clock);
      spectacular = !r.goal && r.how !== "wide" && r.how !== "post" && r.how !== "time" &&
        r.how !== "poke" && ((r.how === "glove" && p.y > 1.1) || shotSpeed > 28);
      highGoal = r.goal && p.y > 1.1;
      tape.sample(.09);
      replaySide = replayClearance(1) >= replayClearance(-1) ? 1 : -1;
      tape.sample(0);
      enter("moment"); events = 0; pace = 1; told = 0; bitten = false; controls.clearShot(); mark.hidden = true;
      if (r.goal) {
        rink.goal(p.x, p.y, shotSpeed || Math.hypot(game.me.vx, game.me.vz));
        teach(); game.me.cheer = shotKind === "slap" ? 1 : Math.floor(Math.random() * 3);
        controls.rumble(.7, 1, 420);
      } else commit();
      if (r.how === "post") {
        rink.post(); audio.post(); shake = .085; shakeTime = 0; controls.rumble(1, .6, 160);
      } else if (!r.goal) {
        if (r.how === "wide") audio.wide();
        else if (r.how === "time") audio.whistle();
        else {
          audio.save(r.how); controls.rumble(.35, .3, 120);
          if (spectacular) { shake = .056; shakeTime = 0; }
        }
      }
    };
    // When the goalie falls for a move the crowd sees it, and time eases off for a moment so the finish can be picked.
    const chance = dt => {
      const open = game.keeper.open > 0 && game.puck.held;
      if (open && !bitten) { audio.gasp(); say(game.move.toUpperCase(), "move"); told = 1.1; controls.rumble(.2, .5, 90); }
      bitten = open;
      if (told > 0 && (told -= dt) <= 0) say("");
      const to = open && game.me.z < 7 ? SLOW : 1;
      pace += (to - pace) * damp(to < pace ? 18 : 6, dt);
      return dt * pace;
    };
    const simulate = dt => {
      controls.read(dt); teachFor(controls.device); dt = chance(dt);
      // Up is always at the net and across is always across it, wherever the lens has swung.
      const ahead = clamp(Math.atan2(-game.me.x, game.me.z + 3), -.5, .5), s = Math.sin(ahead), c = Math.cos(ahead);
      const across = input.x, along = input.z;
      input.x = across * c - along * s; input.z = across * s + along * c;
      spare = Math.min(.1, spare + dt);
      while (spare + 1e-10 >= G.STEP && stage === "play") {
        const held = game.puck.held;
        game.advance(G.STEP, input);
        spare -= G.STEP;
        if (game.me.bump > 1.2) { const hard = clamp(game.me.bump / 7, .2, 1); audio.boards(hard); shake = Math.max(shake, .05 * hard); shakeTime = 0; controls.rumble(.6 * hard, .3, 90); }
        if (held && game.phase === "shot") {
          const p = game.puck, power = game.me.power;
          shotSpeed = Math.hypot(p.vx, p.vy, p.vz); shotKind = game.me.kind;
          audio.shot(shotKind === "slap" ? .6 + .4 * power : power); controls.rumble(.25 + .6 * power, .4, 70 + 60 * power); teach();
        }
        tape.record();
        if (game.phase === "over") impact();
      }
    };
    const startReplay = () => {
      enter("replay"); say(shotKind ? "REPLAY · " + CALLED[shotKind] + " " + Math.round(shotSpeed * MPH) + " MPH" : "REPLAY", "replay");
      rink.clear(); rink.beacon(false); rink.puck.visible = true;
      shake = 0; audio.quiet(true); audio.crowd(.18); house.mood("replay", 0);
      tape.sample(REPLAY * RATE);
    };
    const moment = () => {
      const r = game.result;
      if (r.goal) {
        if (since >= .08 && !(events & 1)) { events |= 1; rink.beacon(true); }
        if (since >= .15 && !(events & 2)) { events |= 2; audio.goal(); audio.crowd(.62); house.mood("goal", game.puck.x); }
        if (since >= .35 && !(events & 4)) {
          events |= 4; commit(); say("GOAL", "goal");
        }
      } else {
        if (since >= .08 && !(events & 1)) {
          events |= 1;
          house.mood(r.how === "wide" || r.how === "time" || r.how === "post" ? "miss" : "save", game.puck.x);
          if (r.how !== "wide" && r.how !== "time" && r.how !== "post") {
            const k = game.keeper;
            rink.spray(k.x - .28, k.z, -1, .55, spectacular ? 1 : .65);
            rink.spray(k.x + .28, k.z, 1, .55, spectacular ? 1 : .65);
          }
        }
        if (since >= .4 && !(events & 2)) {
          events |= 2;
          say(r.how === "post" ? "POST" : r.how === "wide" ? "WIDE" : r.how === "time" ? "TIME" : "SAVE", "save");
        }
      }
      if (since >= BEAT) {
        if (r.goal) { afterContact(); faceHero(tape.me); enter("cheer"); }
        else if (spectacular) startReplay(); else next();
      }
    };

    // The rules stop at contact. Only the displayed bodies coast through the beat.
    const afterContact = () => {
      tape.sample(0);
      const m = tape.me, p = tape.puck, k = tape.keeper, r = game.result;
      const drag = Math.exp(-8.2 * since), glide = (1 - drag) / 8.2;
      m.x += m.vx * glide; m.z += m.vz * glide;
      m.vx *= drag; m.vz *= drag; m.charge = m.load = m.strike = m.drive = 0; m.carve *= drag; m.brake *= drag; m.cheer = game.me.cheer;
      k.x += k.vx * glide * .52; k.vx *= drag;
      if (r.goal) {
        const z = Math.max(-.85, p.z + Math.min(-2.5, p.vz) * since);
        const travel = (p.z - z) / Math.max(2.5, -p.vz);
        p.x = clamp(p.x + p.vx * travel, -1.16, 1.16);
        p.y = Math.max(.05, p.y + p.vy * travel - 4.9 * since * since);
        p.z = z + .09 * ease((since - .075) / .18);
      } else if (r.how === "glove" || r.how === "body") {
        const tuck = ease(since / .2);
        p.x = mix(p.x, k.x + (r.how === "glove" ? k.glove.x : 0), tuck);
        p.y = mix(p.y, r.how === "glove" ? k.glove.y : .78, tuck);
        p.z = mix(p.z, k.z + .22, tuck);
        rink.puck.visible = since < .2;
      } else if (r.how !== "time") {
        const t = r.how === "wide" ? since : (1 - Math.exp(-4 * since)) / 4;
        p.x += p.vx * t; p.z += p.vz * t;
        p.y = Math.max(.05, p.y + p.vy * since - 4.9 * since * since);
        if (r.how === "wide" && p.z < -2.1) rink.puck.visible = false;
      }
    };

    const tracks = (who, blades, vx, vz, dt, spray) => {
      let slip = 0;
      for (let i = 0; i < 2; i++) {
        const b = blades[i], j = who * 2 + i;
        const amount = clamp(Math.abs(b.slip), 0, 1);
        rink.mark(who, i, b.x, b.z, b.yaw, b.slip, b.down);
        sprayWait[j] -= dt;
        if (!b.down) continue;
        slip = Math.max(slip, amount);
        if (spray && amount > .52 && sprayWait[j] <= 0) {
          const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
          const side = Math.sign(vx * c - vz * s) || (i ? 1 : -1);
          rink.spray(b.x, b.z, side * c - .08 * vx, -side * s - .08 * vz, amount);
          sprayWait[j] = .16 + .1 * (1 - amount);
        }
      }
      return slip;
    };
    // Everything on the ice sits in its own soft shade: both bodies, their four skates, the blade, the puck and the net.
    const shades = (m, p, k) => {
      const feet = skater.blades, pads = goalie.blades, face = Math.atan2(m.vx, m.vz || -1);
      rink.shade(0, m.x, m.z, face, 1.25, 1.1, .5);
      rink.shade(1, k.x, k.z, 0, 1.35 + .95 * k.down, .95, .55);
      for (let i = 0; i < 2; i++) {
        rink.shade(2 + i, feet[i].x, feet[i].z, feet[i].yaw, .36, .72, feet[i].down ? .8 : .4);
        rink.shade(4 + i, pads[i].x, pads[i].z, pads[i].yaw, .5, .8, pads[i].down ? .75 : .45);
      }
      const high = clamp(p.y / 1.5, 0, 1), wide = mix(.27, .5, high);
      rink.shade(6, p.x, p.z, 0, wide, wide, rink.puck.visible ? mix(.85, .3, high) : 0);
      rink.shade(7, p.held ? p.x : m.x, p.held ? p.z + .06 : m.z, 0, .5, .3, p.held ? .5 : 0);
      rink.shade(8, 0, -.5, 0, 2.9, 1.5, .45);
      rink.shade(9, -1.2, 0, 0, .4, .4, .5); rink.shade(10, 1.2, 0, 0, .4, .4, .5);
      rink.settle();
    };
    const effects = (dt, m, k) => {
      if (stage === "replay") return;
      const live = stage === "play" || stage === "moment" || stage === "cheer";
      const speed = Math.hypot(m.vx, m.vz);
      let slip = 0;
      if (live) {
        slip = tracks(0, skater.blades, m.vx, m.vz, dt, true);
        tracks(1, goalie.blades, k.vx, 0, dt, true);
      }
      audio.skate(live ? speed : 0, slip);
      stickTime -= dt;
      if (stage === "play" && game.puck.held && Math.abs(m.side - lastSide) > .48 && stickTime <= 0) {
        audio.stick(); lastSide = m.side; stickTime = .18;
      }
      breathTime -= dt; keeperBreath -= dt;
      if (speed < 1.1 && breathTime <= 0) {
        const mouth = skater.mouth;
        rink.breath(mouth.x - origin.x, mouth.y - floor, mouth.z - origin.z, .09, -.8);
        breathTime = 2.7;
      }
      if (Math.abs(k.vx) < .65 && keeperBreath <= 0) {
        const mouth = goalie.mouth;
        rink.breath(mouth.x, mouth.y, mouth.z, -.08, .72);
        keeperBreath = 3.15;
      }
    };
    const dress = () => {
      if (since >= .84 && !(events & 1)) { events |= 1; audio.zip(); }
      if (since >= 2.79 && !(events & 2)) { events |= 2; audio.stick(); }
      if (since >= 3.05 && !(events & 4)) { events |= 4; audio.stick(); }
      controls.read(0); teachFor(controls.device);
      // The first time, he waits at the gate until the visitor has picked a stick.
      if (stage !== "suit" || since < SUIT) return;
      if (chosen) { events = 0; audio.whistle(); startPlay(); } else since = SUIT;
    };

    // His pads are cut a moment after the ice is laid and the stands go up after that, so the visitor never waits for
    // everything at once. The house is only there for whoever is playing.
    const padUp = () => { goalie = BL.iceShootoutGoalie.create(rink.root); goalie.agent.root.visible = false; };
    const raise = () => { house = BL.iceShootoutCrowd.create({ parent, floor, place: origin, lite, seed: 0x27 }); };
    const open = () => {
      if (disposed || stage !== "off") return;
      if (!goalie) padUp();
      if (!house) raise();
      const cave = avatar();
      saved = {
        position: { ...camera.position }, target: { ...camera.target },
        up: camera.up, fov: camera.fov, orthoMix: camera.orthoMix
      };
      skater = BL.iceShootoutSkater.create({ cave, renderer });
      pilot.setActive(false); seatPet(true); controls.clear(); rink.clear(); prepare();
      rink.glow(1); rink.shine(true); house.show(true); house.mood("settle", 0);
      audio.quiet(false); audio.crowd(.24);
      enter("suit");
      teachFor(controls.device); help.hidden = true;
      dialog.showModal(); surface.focus();
      updateCamera(0, game.me, game.puck, game.keeper); words();
    };
    const close = () => {
      if (stage === "off") return;
      if (game.result) commit();
      enter("off"); controls.clear(); controls.free(); hideTrunk(false); seatPet(false); say("");
      audio.skate(0, 0); audio.crowd(0); audio.quiet(true);
      rink.beacon(false); rink.glow(1); rink.shine(false); house.show(false); rink.clear(); rink.puck.visible = true;
      skater.restore(); skater.dispose(); skater = null;
      dialog.close(); pilot.setActive(true);
      Object.assign(camera.position, saved.position); Object.assign(camera.target, saved.target);
      camera.up = saved.up; camera.fov = saved.fov; camera.orthoMix = saved.orthoMix;
      saved = null; frozenClock = 14; words(); onClose?.();
    };
    const restore = () => skater?.restore();
    const movePuck = p => {
      const pos = rink.puck.position;
      pos.x = p.x; pos.y = p.y; pos.z = p.z;
    };
    const step = dt => {
      if (disposed) return;
      dt = clamp(dt, 0, .1);
      if (stage === "off") {
        movePuck(idlePuck); rink.step(dt, reduced.matches);
        if (!house && (wait -= dt) <= 0) { if (goalie) raise(); else { padUp(); wait = 1.5; } }
        return;
      }
      since += dt;
      if (stage === "suit") dress();
      else if (stage === "play") simulate(dt);
      else if (stage === "moment") moment();
      else if (stage === "cheer" && since >= CHEER) startReplay();
      else if (stage === "replay" && since >= REPLAY) next();

      let m = game.me, p = game.puck, k = game.keeper;
      let skaterMood = "play", goalieMood = "set", poseTime = since, poseDt = stage === "play" ? dt * pace : dt;
      if (stage === "suit") {
        skaterMood = "suit";
      } else if (stage === "moment") {
        afterContact(); m = tape.me; p = tape.puck; k = tape.keeper;
        const r = game.result;
        goalieMood = r.goal ? "beaten" : r.how === "wide" || r.how === "post" || r.how === "time" ? "watch" : r.how;
        if (r.goal && since >= .35) { skaterMood = "cheer"; poseTime = since - .35; }
        else if (!r.goal) skaterMood = "slump";
      } else if (stage === "cheer") {
        tape.sample(0); m = tape.me; p = tape.puck; k = tape.keeper;
        const glide = slides();
        m.x = hero.x + hero.dx * glide; m.z = hero.z + hero.dz * glide; m.vx = hero.dx * 1.3; m.vz = hero.dz * 1.3; m.charge = m.load = m.strike = 0; m.cheer = game.me.cheer;
        p.x = clamp(p.x, -1, 1); p.y = .05; p.z = -.72;
        skaterMood = "cheer"; poseTime = since + BEAT - .35; goalieMood = "beaten";
      } else if (stage === "replay") {
        tape.sample((REPLAY - since) * RATE);
        m = tape.me; p = tape.puck; k = tape.keeper; poseDt = dt * RATE; poseTime = since * RATE;
        if (since > REPLAY - .075) goalieMood = game.result.goal ? "beaten" : game.result.how;
      }
      skater.wear(stage === "suit" ? clamp(since / SUIT, 0, 1) : 1);
      skater.pose(poseDt, m, p, origin, floor, skaterMood, poseTime, stage === "play" || stage === "moment" ? seat : 0);
      goalie.pose(poseDt, k, p, goalieMood, stage === "replay" ? Math.max(0, (since - REPLAY + .075) * RATE) : stage === "cheer" ? since + BEAT : since);
      skater.paint(); movePuck(p);
      // The travelling lamp is behind him in play; while he dresses or cheers it lights his front.
      if (stage === "suit") rink.follow(m.x, m.z - 4.6 * (1 - ease((since / SUIT - .45) / .5)));
      else if (stage === "cheer") rink.follow(m.x + hero.dx * 1.8 - .95, m.z + hero.dz * 1.8 - 1.78);
      else rink.follow(m.x, m.z);
      effects(dt, m, k); shades(m, p, k);
      rink.step(poseDt, reduced.matches);
      if (stage === "play") {
        const heat = clamp(1 - (m.z - 2.5) / 13, 0, 1), loud = Math.round(heat * 12);
        house.heat(heat);
        if (loud !== roar) { roar = loud; audio.crowd(.24 + .34 * heat); }
      }
      house.step(dt, reduced.matches);
      shakeTime += dt; shake *= Math.exp(-19 * dt);
      updateCamera(dt, m, p, k); reticle(); words();
    };
    const light = (out, count) => stage === "off" ? count : rink.light(out, count);
    const dispose = () => {
      if (disposed) return;
      close(); disposed = true;
      controls.dispose(); dialog.remove(); audio.dispose(); goalie?.dispose(); house?.dispose(); rink.dispose();
    };
    // Whether someone at this point of the lounge stands on the rink or in the camera's way.
    const covers = p => Math.abs(p.x - origin.x) < 13.5 && p.z > origin.z - 10.5 && p.z < origin.z + G.START + 6;
    enter("off"); words();
    return {
      light, covers, open, close, step, restore, place: origin, game, input,
      get stage() { return stage; },
      get active() { return stage !== "off"; },
      get tally() { return tally; },
      dispose
    };
  };

  BL.iceShootoutPlay = { create };
})();
