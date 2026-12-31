// The Ooga Deep: the sea under the Timechain Sphere, where the Bitcoin Observatory looks down.
// Enter from the diving platform halfway across the Sphere bridge.
//
// The visitor swims their Ooga freely in three dimensions: W and S along the view (so a look down dives), A and D
// across it, Space up and X down, Shift faster; a drag or Q, E, R and F turn the view, the wheel draws it in and out.
// Each new block (the mempool.space socket's `block`, or `__ooga.deep.block()`) sends a beam of light down from the
// surface onto the rai stone at the end of the glowing trench; where it lands, the seal in the stone's hole melts away
// and the hole stays open for `OPEN_FOR` seconds. Through it the throat bends down to the Hall of Broken Money, an
// instrument that plays the answer to what money is (deep-instrument.js).
//
// Everything that moves is a fixed set of nodes or one instanced batch, written in place each frame.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { math, models, contributors, hud: hudMod, interact: interactMod, controls: controlsMod, deepModels: DM } = BL;
  const { clamp, lerp, damp, mulberry32 } = math;
  const { createNode, addChild, removeChild, createCamera, stepTweens, tweenCount, traverseVisible } = BL.scene;
  const DR = BL.deepRooms;
  const { LAYOUT, STONE, CHAMBER, THROAT, WELL, GROTTO, floorAt } = DM;
  const TAU = Math.PI * 2;
  const COARSE = window.matchMedia("(pointer: coarse)").matches;
  const CALM_WATER = window.matchMedia("(prefers-reduced-motion: reduce)");
  // Swimming: cruising and sprinting speeds, how fast the body takes up a new velocity, and the clearances kept from
  // the floor, the surface and the bowl's edge.
  const SWIM = { speed: 4.2, sprint: 8.5, response: 2.4, floor: 0.7, surface: 1.6, edge: LAYOUT.wall };
  const VIEW = { pitch: [-1.25, 1.3], dist: [2.8, 16], start: { yaw: 0, pitch: 0.28, dist: 7 }, turn: 1.9 };
  // The beam: falling, holding and fading, in seconds; the hole then stays open `OPEN_FOR` seconds after it lands.
  const BEAM = { fall: 2.4, hold: 7, fade: 3 }, OPEN_FOR = 180, OPEN_EASE = 1.6;
  const SPORES = 150, JELLIES = 14, MANTAS = 4, SEAHORSES = 12, FISH = 42;
  // The water's own light: luminous aqua out in the sea, and indoors (the way down and the grotto) the water
  // clears and darkens and the lamps take over; `dress` eases between the two as the swimmer goes in and out.
  const SEA = { fog: [0.095, 0.46, 0.52], sky: [0.48, 0.83, 0.85], ground: [0.10, 0.26, 0.29], ambient: 0.57, bloom: 0.5, near: 13, far: 119 };
  const DEEP_WATER = { fog: [0.035, 0.30, 0.39], sky: [0.27, 0.61, 0.68], ground: [0.075, 0.20, 0.25] };
  const ROOM = { fog: [0.02, 0.1, 0.14], sky: [0.42, 0.46, 0.46], ground: [0.17, 0.16, 0.16], ambient: 0.5, bloom: 0.5, near: 16, far: 90 };
  const TIDE = { fog: [0.52, 0.34, 0.1], sky: [1, 0.8, 0.46], ground: [0.4, 0.26, 0.1] };
  const RENDER_OPTS = {
    clear: [...SEA.fog], sky: [...SEA.sky], ground: [...SEA.ground], direct: [0.75, 1, 0.95], directStrength: 0.42, ambientFloor: SEA.ambient,
    light: { x: 0.15, y: 1, z: 0.25 }, shadowCenter: { x: 0, y: 6, z: -10 }, shadowExtent: 60,
    fog: [...SEA.fog], fogNear: SEA.near, fogFar: SEA.far,
    lights: new Float32Array(BL.glRenderer.POINT_LIGHT_CAPACITY * 8), lightCount: 0, bloomStrength: SEA.bloom
  };
  let indoors = 0;
  const dress = (k) => {
    const O = RENDER_OPTS, depth = clamp((47 - swimmer.position.y) / 52, 0, 1);
    for (let i = 0; i < 3; i++) {
      O.clear[i] = O.fog[i] = lerp(lerp(SEA.fog[i], DEEP_WATER.fog[i], depth), ROOM.fog[i], k);
      O.sky[i] = lerp(lerp(SEA.sky[i], DEEP_WATER.sky[i], depth), ROOM.sky[i], k);
      O.ground[i] = lerp(lerp(SEA.ground[i], DEEP_WATER.ground[i], depth), ROOM.ground[i], k);
    }
    O.ambientFloor = lerp(SEA.ambient - 0.075 * depth, ROOM.ambient, k);
    O.bloomStrength = lerp(SEA.bloom, ROOM.bloom, k);
    O.fogNear = lerp(SEA.near - 3 * depth, ROOM.near, k);
    O.fogFar = lerp(SEA.far - 20 * depth, ROOM.far, k);
    // The halving's tide, gold through the open water.
    const g = rooms.gold * (1 - k);
    if (g > 0.001) for (let i = 0; i < 3; i++) { O.clear[i] = O.fog[i] += (TIDE.fog[i] - O.fog[i]) * g; O.sky[i] += (TIDE.sky[i] - O.sky[i]) * g; O.ground[i] += (TIDE.ground[i] - O.ground[i]) * g; }
  };
  const TIPS = {
    sealed: "The Rai Gate · sealed. Swim closer, and the latest block's light will open it",
    open: "The Rai Gate · its hole is open · swim through",
    stone: "A rai stone: stone money of Yap, lost at sea long ago. No one has seen it in generations, yet everyone still knows who owns it."
  };

  // One visit's state: made in enter(), dropped in leave().
  let renderer, world, game, go, root, camera, hud, hooks, input, controls, signal;
  let helmetGlass = null, helmetTrim = null, helmetSize = 1, bubbles = null, bubbleNext = 0;
  let swimmer = null, cave = null, yawNode = null, leanNode = null, stoneNode = null, sealNode = null, rimNode = null, beamNode = null;
  let lavaPools = [], shafts = null, grove = null, concert = null, grottoToast = 0, instrument = null, webs = null, rooms = null, guide = null, leaving = false;
  // Where the swimmer is: the open sea, the way down (`shaft`: the throat and the shaft), the Hall of Broken Money (`grotto`), or the
  // rooms past it, the Plebs' Grotto, the Whale Passage and the last cave (`below`, deep-rooms.js).
  let region = "sea", lift = null, liftBeacon = null;
  let seaKelp = null, tallKelp = null, nextKelp = 0, kelpReduced = false, kelpInterval = 1 / 36;
  let kelpNodes = null, treeNodes = null, anemoneNodes = null, jellies = null, mantas = null, whales = null, seahorses = null, octopus = null, schools = null, sporeBatches = null;
  const picks = [];
  const pick = (node, owner, radius = 0) => { input.add(node, owner, { radius }); picks.push(node); };
  let unsubscribeBlocks = null, sceneTime = 0, firstBeam = 0, throughToast = 0;
  const view = { yaw: 0, pitch: 0, dist: 0 };
  const vel = { x: 0, y: 0, z: 0 };
  const swim = { heading: Math.PI, lean: 0.12, phase: 0, side: 1 };
  const beam = { t: -1, height: 0 };
  const stone = { open: 0, until: -1 };
  const wrapAngle = (a) => a - TAU * Math.floor((a + Math.PI) / TAU);

  // ---- The beam and the stone --------------------------------------------------------------------------------------
  // What the guide is told each frame, and where it leads: the gate, the moneys, the Printer and the door.
  const guideWord = { region: "sea", p: null, eye: null, look: null, open: false, gate: STONE, hall: { x: GROTTO.x, y: GROTTO.floor + 3, z: GROTTO.z }, moneys: BL.deepInstrument.SLOTS.slice(0, 7).map((s) => ({ id: s.id, x: s.x, y: GROTTO.floor + 2, z: s.z })), printer: { x: BL.deepInstrument.SLOTS[7].x, y: GROTTO.floor + 2, z: BL.deepInstrument.SLOTS[7].z }, door: { x: 0, y: GROTTO.floor + 2.3, z: BL.deepRooms.LINK.front } };
  const strike = (height = 0) => {
    beam.t = 0;
    beam.height = height;
    return true;
  };
  const updateBeam = (dt) => {
    const depth = LAYOUT.surface - (STONE.y + STONE.R * 0.6);
    if (beam.t < 0) { beamNode.visible = false; return 0; }
    beam.t += dt;
    const { fall, hold, fade } = BEAM, t = beam.t;
    if (t > fall + hold + fade) { beam.t = -1; beamNode.visible = false; return 0; }
    beamNode.visible = true;
    const down = Math.min(1, t / fall), thin = t > fall + hold ? 1 - (t - fall - hold) / fade : 1;
    beamNode.scale.y = depth * (1 - (1 - down) * (1 - down));
    beamNode.scale.x = beamNode.scale.z = 0.25 + 0.75 * thin;
    beamNode.glow = thin * (0.85 + 0.15 * Math.sin(sceneTime * 9));
    // Where it lands the stone opens, and stays open.
    if (t >= fall && stone.until < sceneTime + OPEN_FOR - 0.1) {
      if (stone.until < sceneTime) hud.toast(beam.height ? `Block ${beam.height} · the light reaches the rai stone` : "A block's light reaches the rai stone");
      stone.until = sceneTime + OPEN_FOR;
    }
    return thin * down;
  };
  const updateStone = (dt) => {
    const want = sceneTime < stone.until ? 1 : 0;
    stone.open = want > stone.open ? Math.min(1, stone.open + dt / OPEN_EASE) : Math.max(0, stone.open - dt / OPEN_EASE);
    const s = 1 - stone.open;
    sealNode.visible = s > 0.01;
    sealNode.scale.x = sealNode.scale.y = Math.max(0.01, s);
    sealNode.glow = 0.6 + 0.4 * Math.sin(sceneTime * 1.7);
    rimNode.glow = 0.35 + stone.open * (0.9 + 0.3 * Math.sin(sceneTime * 3));
  };

  // ---- The swimmer -------------------------------------------------------------------------------------------------
  // Whose Ooga swims: the one a page's address names (`character=`), else the one the visitor walked in with, else
  // their own (signed in, or the one this browser remembers), else the roster's first.
  const pickOoga = () => {
    const asked = new URLSearchParams(location.search).get("character")?.trim().toLowerCase();
    const named = asked && contributors.roster.find((c) => c.name.toLowerCase() === asked);
    const name = world.pilot || (named && named.name) || BL.net.preferredCharacter()?.handle;
    const listed = contributors.roster.find((c) => c.name === name) || contributors.activeRoster[0];
    return listed ? listed.name : null;
  };
  let diving = false, plunge = 0, looked = -9, leaned = false;
  const buildSwimmer = (name) => {
    cave = models.caveman(contributors.traitsFor(name));
    const h = cave.traits ? cave.traits.height : 1;
    swimmer = createNode({ position: { x: LAYOUT.start.x, y: LAYOUT.start.y, z: LAYOUT.start.z } });
    yawNode = createNode({ rotation: { x: 0, y: LAYOUT.start.heading, z: 0 } });
    leanNode = createNode();
    // The body turns about its middle, as Ooga Drop's diver does.
    cave.root.position.y -= 0.55 * h;
    // The upright rig puts its pivots outside the chest for walking/carry clearance. Anchor the
    // swim rig inside the shoulder silhouette so sweeping the upper arm never opens a seam.
    cave.parts.armL.position.x -= 0.105 * h;
    cave.parts.armR.position.x += 0.105 * h;
    addChild(leanNode, cave.root);
    addChild(yawNode, leanNode);
    addChild(swimmer, yawNode);
    addChild(root, swimmer);
    // A bubble of glowing glass round the head, carried by it, so the Ooga breathes and shines in the deep.
    const H = DM.helmet(), r = helmetSize = 0.4 * h, at = { x: 0, y: 0.16 * h, z: 0.03 * h }, size = { x: r, y: r, z: r };
    helmetGlass = createNode({ geometry: H.glass, position: { ...at }, scale: { ...size } });
    helmetTrim = createNode({ geometry: H.trim, position: { ...at }, scale: { ...size } });
    addChild(cave.parts.head, helmetGlass, helmetTrim);
    swim.heading = LAYOUT.start.heading;
    // By the dive, down from the light at the surface; or, opened by its own address, on the path with the Rai Gate ahead.
    Object.assign(swimmer.position, diving ? { x: 0, y: DR.DIVE.y - 1.45, z: 0 } : { x: 0, y: floorAt(0, 29) + 3.9, z: 20.5 });
    pick(cave.root, { kind: "ooga" });
  };
  const keepInWater = (p) => {
    const r = Math.hypot(p.x, p.z);
    if (r > SWIM.edge) { p.x *= SWIM.edge / r; p.z *= SWIM.edge / r; }
    p.y = clamp(p.y, floorAt(p.x, p.z) + SWIM.floor, LAYOUT.surface - SWIM.surface);
  };
  // The stone in its own frame: across its face (`rho`) and along its axis (`dz`). Its body is solid; its hole is
  // solid too while sealed. A body in the hole is held inside the bore until it comes out a face.
  const BODY = 0.55;
  let inHole = false, lastSide = 1;
  const stoneCollide = (p) => {
    const dx = p.x - STONE.x, dy = p.y - STONE.y, dz = p.z - STONE.z, rho = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const outer = DM.outerAt(a), hole = DM.holeAt(a), slab = DM.stoneHalf(Math.min(rho, outer), a) + BODY;
    const side = dz >= 0 ? 1 : -1;
    if (Math.abs(dz) >= slab || rho >= outer + BODY) { inHole = false; lastSide = side; return; }
    const passable = stone.open > 0.85 || inHole;
    if (passable && (inHole || rho < hole - BODY)) {
      inHole = true;
      const lim = hole - BODY;
      if (rho > lim && rho > 1e-4) { p.x = STONE.x + dx / rho * lim; p.y = STONE.y + dy / rho * lim; }
      if (side !== lastSide && sceneTime > throughToast) {
        throughToast = sceneTime + 6;
        hud.toast(side < 0 ? `Through the Rai Gate · follow the gold rings down to the ${DM.NAME}`
          : COARSE ? "Back in open water · hold ▲ to rise, or tap Ride Bubble to Bridge" : "Back in open water · Space rises, Esc calls the bubble lift");
      }
      lastSide = side;
      return;
    }
    // Pushed out of the face it is nearer, or round the rim when that is nearer still.
    if (outer + BODY - rho < slab - Math.abs(dz) && rho > 1e-4) {
      p.x = STONE.x + dx / rho * (outer + BODY);
      p.y = STONE.y + dy / rho * (outer + BODY);
    } else p.z = STONE.z + side * slab;
    lastSide = side;
  };
  // The mound is solid, and so is the back of the throat where it stands out of it; the way in is the stone's own hole.
  const moundCollide = (p) => {
    const dx = p.x - CHAMBER.x, dz = p.z - CHAMBER.z, d = Math.hypot(dx, p.y, dz), band = CHAMBER.R + CHAMBER.shell + BODY, rho = Math.hypot(p.x - STONE.x, p.y - STONE.y);
    if (p.z > CHAMBER.z && rho < STONE.hole) return;
    if (d < band && d > 1e-4) { const k = band / d; p.x = CHAMBER.x + dx * k; p.y = Math.max(p.y * k, floorAt(p.x, p.z) + SWIM.floor); p.z = CHAMBER.z + dz * k; }
    if (p.z < THROAT.z0 && p.z > THROAT.z0 - 7 && rho < STONE.hole + 2.1) { const k = (STONE.hole + 2.1) / rho; p.x = STONE.x + (p.x - STONE.x) * k; p.y = STONE.y + (p.y - STONE.y) * k; }
  };
  // The place along the throat's middle nearest a point, 0 at the stone to 1 at the shaft's head, left in `BORE` with how
  // far off it the point is.
  const BORE = { y: 0, z: 0, r: 0, t: 0, off: 0 };
  const alongThroat = (p) => {
    let best = 0, near = Infinity, step = 0.05;
    for (let k = 0; k <= 20; k++) { DM.throatAt(k / 20, BORE); const d = Math.hypot(p.x, p.y - BORE.y, p.z - BORE.z); if (d < near) { near = d; best = k / 20; } }
    for (let n = 0; n < 6; n++) { step /= 2; for (let s = -1; s <= 1; s += 2) { const t = clamp(best + s * step, 0, 1); DM.throatAt(t, BORE); const d = Math.hypot(p.x, p.y - BORE.y, p.z - BORE.z); if (d < near) { near = d; best = t; } } }
    DM.throatAt(best, BORE);
    BORE.t = best; BORE.off = near;
    return BORE;
  };
  // Down the way in: the throat round its bend, then the shaft, a column under its head, then the grotto, a sphere with a
  // flat floor, joined where the shaft meets its crown (`SHAFT_FOOT`). A body is kept inside the one it is in and passes
  // to the next at a join.
  const SHAFT_FOOT = GROTTO.y + GROTTO.R - 2.5;
  const constrain = (p) => {
    const wx = p.x - WELL.x, wz = p.z - WELL.z, wr = Math.hypot(wx, wz), lim = WELL.r - BODY;
    if (region === "sea") {
      if (p.z < THROAT.z0 && p.z > THROAT.z0 - 2 && Math.hypot(p.x - STONE.x, p.y - STONE.y) < STONE.hole) region = "shaft";
      else { keepInWater(p); return; }
    }
    if (region === "shaft") {
      if (p.y > 0) {
        const b = alongThroat(p), max = b.r - BODY;
        if (b.t === 0 && p.z > THROAT.z0) { region = "sea"; inHole = true; lastSide = -1; return; }
        if (b.off > max) { const k = max / b.off; p.x *= k; p.y = b.y + (p.y - b.y) * k; p.z = b.z + (p.z - b.z) * k; }
        // The stone never shuts on whoever is coming back out.
        if (b.t < 0.35) stone.until = Math.max(stone.until, sceneTime + 3);
        return;
      }
      if (p.y < SHAFT_FOOT - 0.5) region = "grotto";
      else {
        if (wr > lim) { p.x = WELL.x + wx / wr * lim; p.z = WELL.z + wz / wr * lim; }
        return;
      }
    }
    if (region === "below") {
      DR.constrain(p, BODY);
      if (p.z > DR.LINK.from - 0.4) region = "grotto"; else { welcome(p); return; }
    }
    if (rooms.ajar > 0.75 && DR.inArch(p, BODY)) { region = "below"; return; }
    if (wr < lim && p.y > SHAFT_FOOT) { region = "shaft"; return; }
    const gx = p.x - GROTTO.x, gy = p.y - GROTTO.y, gz = p.z - GROTTO.z, d = Math.hypot(gx, gy, gz), max = GROTTO.R - BODY - 1.4;
    if (d > max && !(wr < lim && p.y > GROTTO.y)) { p.x = GROTTO.x + gx / d * max; p.y = GROTTO.y + gy / d * max; p.z = GROTTO.z + gz / d * max; }
    p.y = Math.max(p.y, GROTTO.floor + SWIM.floor);
    if (resting !== ORGAN) instrument.organ.keepOff(p, BODY);
    if (sceneTime > grottoToast) { grottoToast = sceneTime + 60; hud.toast(`The ${DM.NAME} · ring a money, or tap the bubble beacon to return`); }
  };
  // What is drawn from where: past the arch the rooms below alone, out in the sea everything but them, and both from the
  // hall and the arch between. Told only when it changes, each node given back as it was.
  let shown = 0, seaNodes = null, lowNodes = null;
  const veil = (nodes, on) => { for (const e of nodes) if (on) e.node.visible = e.was; else { e.was = e.node.visible !== false; e.node.visible = false; } };
  const show = () => {
    const p = swimmer.position, want = region === "sea" ? 1 : region === "below" && (p.z < DR.LINK.back - 1.5 || p.x > DR.PASSAGE.front) ? 2 : 0;
    if (want === shown) return;
    if (shown === 1) veil(lowNodes, true); else if (shown === 2) veil(seaNodes, true);
    shown = want;
    if (want === 1) veil(lowNodes, false); else if (want === 2) veil(seaNodes, false);
  };
  // Each room past the hall names itself as the swimmer comes to it, and its window at the end leads out.
  // `resting` is the seat taken, -1 for none, `ORGAN` the great organ's bench.
  const ORGAN = 1000;
  let roomSaid = "", resting = -1;
  const welcome = (p) => {
    const room = p.x > DR.LANDING.x - 6 ? "landing" : p.x > DR.PASSAGE.front ? "passage" : p.z < DR.LINK.back ? "still" : roomSaid;
    if (room !== roomSaid) {
      roomSaid = room;
      if (room === "still") hud.toast(rooms.ritual ? "The Plebs’ Grotto · today is the genesis block’s day. The candles burn tall" : "The Plebs’ Grotto · grab a drink, pull up a couch, read the walls", "deep-room");
      if (room === "passage") hud.toast("Whale Passage · follow the whales to the Tribe’s Wall", "deep-room");
      if (room === "landing") hud.toast("The Tribe’s Wall · tap it to leave your mark", "deep-room");
    }
  };
  // The ways out, each taken once; a trip that is turned down (`stay`) leaves the swimmer a little way back from it.
  const exitTo = (id) => { if (!leaving && BL.scenes[id]) leaving = go(id, id === "hub" ? "timechain" : null); };
  const liftAction = (busy) => {
    const button = document.getElementById("deep-lift-action");
    button.disabled = busy;
    button.textContent = busy ? "Bubble rising…" : "Ride Bubble to Bridge";
  };
  const finishLift = () => {
    if (leaving) return;
    if (lift) for (const bubble of lift.bubbles) removeChild(root, bubble);
    lift = null;
    exitTo("hub");
    world.deepLift = leaving;
    if (!leaving) liftAction(false);
  };
  const startLift = () => {
    if (leaving) return;
    if (!lift) liftAction(true);
    if (CALM_WATER.matches || lift) { finishLift(); return; }
    const bubbles = [];
    for (let i = 0; i < 15; i++) {
      const n = createNode({ geometry: DM.bubble(), glow: 0.92 });
      bubbles.push(n); addChild(root, n);
    }
    lift = { t: 0, bubbles };
    resting = -1;
    vel.x = vel.y = vel.z = 0;
    controls.reset();
    hud.toast("Bubble lift · rising to the Sphere bridge");
  };
  const updateLift = (dt) => {
    const a = lift, p = swimmer.position, t = Math.min(1, (a.t += dt) / 0.56);
    // Only the bubbles gather here. The exterior shot starts at the waterline, with no fake ascent through a roof.
    leanNode.rotation.x = damp(leanNode.rotation.x, 0, 5, dt);
    const parts = cave.parts;
    parts.armL.rotation.x = parts.armR.rotation.x = -0.53;
    parts.armL.rotation.z = 0.21; parts.armR.rotation.z = -0.21;
    parts.armL.rotation.y = parts.armR.rotation.y = 0;
    parts.legL.rotation.x = parts.legR.rotation.x = -0.16;
    for (let i = 0; i < a.bubbles.length; i++) {
      const n = a.bubbles[i], f = (t + i / a.bubbles.length) % 1, theta = i * 2.399 + t * 4.6;
      const r = (0.38 + 0.54 * Math.sin(Math.PI * f)) * (0.25 + 0.75 * Math.min(1, t * 4));
      const size = (i % 5 === 0 ? 0.25 : 0.13) * Math.sin(Math.PI * f) * Math.min(1, t * 5);
      n.position.x = p.x + Math.cos(theta) * r; n.position.z = p.z + Math.sin(theta) * r;
      n.position.y = p.y - 0.55 + f * 2.6;
      n.scale.x = n.scale.y = n.scale.z = size;
    }
    if (t >= 1) finishLift();
  };
  const seaExits = (p) => {
    if (p.y > DR.DIVE.y && Math.hypot(p.x, p.z) < DR.DIVE.r) startLift();
  };
  const updateSwimmer = (dt, a) => {
    view.yaw = wrapAngle(view.yaw + a.yaw * VIEW.turn * dt);
    view.pitch = clamp(view.pitch + a.pitch * VIEW.turn * dt, VIEW.pitch[0], VIEW.pitch[1]);
    // Forward is along the view, down with it, and level where the view rests, looking a little down; right is level.
    const dip = view.pitch - VIEW.start.pitch, cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(dip), sp = Math.sin(dip);
    const speed = a.sprint ? SWIM.sprint : SWIM.speed;
    if (a.x || a.y || a.up) plunge = 0; // Taking the controls immediately ends the entry glide.
    const sink = plunge > 0 ? 8.2 * Math.min(1, plunge / 0.7) : 0;
    plunge = Math.max(0, plunge - dt);
    let wx = (-sy * cp * a.y + cy * a.x) * speed, wy = (-sp * a.y + a.up) * speed - sink, wz = (-cy * cp * a.y - sy * a.x) * speed - sink * 0.42;
    const here = swimmer.position;
    if (a.yaw || a.pitch) looked = sceneTime;
    // The way in and out carries whoever swims on through it, whichever way they are turned to go: round the bend and down,
    // or up and out. The view leans after them unless they are looking about themselves.
    if (region === "shaft" && Math.abs(a.y) > 0.2 && !a.up) {
      const down = (view.pitch > 0.6 ? 1 : view.pitch < -0.5 ? -1 : cy >= 0 ? 1 : -1) * a.y, b = here.y > 0 ? alongThroat(here) : null;
      let ty = -1, tz = 0, my = here.y, mz = WELL.z;
      if (b) { ty = -b.t * (THROAT.y0 - THROAT.y1); tz = (1 - b.t) * (THROAT.z1 - THROAT.z0); const l = Math.hypot(ty, tz); ty /= l; tz /= l; my = b.y; mz = b.z; }
      wx = -here.x * 2; wy = ty * down * speed + (my - here.y) * 2; wz = tz * down * speed + (mz - here.z) * 2;
      if (sceneTime - looked > 1.5) {
        leaned = true;
        view.pitch = damp(view.pitch, (b ? b.t : 1) * (cy >= 0 ? 1.05 : -0.75) + (b ? 1 - b.t : 0) * VIEW.start.pitch, 1.6, dt);
      }
    } else if (leaned && region !== "shaft") {
      // Out of it, the view comes level again.
      view.pitch = damp(view.pitch, VIEW.start.pitch, 2, dt);
      if (sceneTime - looked < 0.5 || Math.abs(view.pitch - VIEW.start.pitch) < 0.03) leaned = false;
    }
    // An open gate draws in whoever swims at it.
    if (region === "sea" && stone.open > 0.85 && !a.up && wz < -1 && here.z > STONE.z && here.z < STONE.z + 17 && Math.hypot(here.x - STONE.x, here.y - STONE.y) < 9) {
      const pull = 1.4 * clamp((STONE.z + 17 - here.z) / 8, 0, 1);
      wx += (STONE.x - here.x) * pull; wy += (STONE.y - here.y) * pull;
    }
    vel.x = damp(vel.x, wx, SWIM.response, dt);
    vel.y = damp(vel.y, wy, SWIM.response, dt);
    vel.z = damp(vel.z, wz, SWIM.response, dt);
    const p = swimmer.position;
    p.x += vel.x * dt; p.y += vel.y * dt; p.z += vel.z * dt;
    // The current carries a swimmer along in the open sea, gently, as fast as payments arrive.
    if (region === "sea") { p.x += rooms.current.x * 0.5 * dt; p.z += rooms.current.z * 0.5 * dt; }
    if (region === "sea") { stoneCollide(p); moundCollide(p); }
    constrain(p);
    if (region === "sea") seaExits(p);
    // At rest on a couch or a stool, facing the way its sitter does, until any swimming key.
    if (resting >= 0 && (region !== (resting === ORGAN ? "grotto" : "below") || a.x || a.y || a.up)) resting = -1;
    instrument.organ.seated = resting === ORGAN;
    if (resting >= 0) {
      const n = resting === ORGAN ? instrument.organ.bench : rooms.niches[resting], parts = cave.parts, k = Math.min(1, dt * 4);
      const h = cave.traits ? cave.traits.height : 1;
      let ahead = .1, y = GROTTO.floor + n.h + .36 * h;
      if (parts.shinR) {
        if (BL.crew.longLegs && BL.crew.stretches(cave)) BL.appleLegs.set(cave, true);
        if (parts.legR.niche !== n) {
          parts.legR.niche = n;
          const edge = resting === ORGAN ? .27 : n.stool ? .3 : .56;
          parts.legR.ahead = Math.max(.1, BL.bodyFrameV2.seatForward(cave, edge, .08 * h));
        }
        ahead = parts.legR.ahead;
        // The organ bench stands on the balcony, above the floor the other seats use.
        parts.legR.seatHeight = (n.top ?? n.h) + .08 * h;
        y = (n.floor ?? GROTTO.floor) + parts.legR.seatHeight - cave.root.position.y;
      }
      p.x += (n.x + Math.sin(n.face) * ahead - p.x) * k;
      p.z += (n.z + Math.cos(n.face) * ahead - p.z) * k;
      p.y += (y - p.y) * k;
      vel.x = vel.y = vel.z = 0;
      swim.heading += wrapAngle(n.face - swim.heading) * k; swim.lean = damp(swim.lean, 0, 5, dt);
      yawNode.rotation.y = swim.heading; leanNode.rotation.x = swim.lean;
      if (parts.shinR) BL.bodyFrameV2.poseSeatedLegs(parts, "seated");
      else parts.legR.rotation.x = parts.legL.rotation.x = -Math.PI / 2 + 0.06;
      parts.armR.rotation.x = parts.armL.rotation.x = -0.7;
      parts.armR.rotation.y = parts.armL.rotation.y = 0;
      parts.armR.rotation.z = -0.12; parts.armL.rotation.z = 0.12; parts.head.rotation.x = 0;
      if (resting === ORGAN) { const q = instrument.organ.hands; parts.armR.rotation.x = -1.12 - q[0] * 0.14; parts.armL.rotation.x = -1.12 - q[1] * 0.14; parts.head.rotation.x = 0.12; }
      else if (parts.loin?.studyWrap) {
        // Undo the swimmer's tucked shoulders while the hands rest on the lap.
        parts.armL.position.x = cave.template.parts.armL.position.x;
        parts.armR.position.x = cave.template.parts.armR.position.x;
        BL.oogaRig.supportArm(cave, 1);
        BL.oogaRig.supportArm(cave, -1);
      }
      return;
    }
    if (cave.parts.legR.niche) {
      if (cave.parts.loin?.studyWrap) {
        const tuck = .105 * cave.traits.height;
        cave.parts.armL.position.x = cave.template.parts.armL.position.x - tuck;
        cave.parts.armR.position.x = cave.template.parts.armR.position.x + tuck;
        BL.oogaRig.releaseSupport(cave);
      }
      cave.parts.legR.niche = null;
      if (cave.legForm) BL.appleLegs.set(cave, false);
      BL.bodyFrameV2.poseSeatedLegs(cave.parts, "stand");
    }
    // The body faces where it swims and lies along it, upright when treading water.
    const flat = Math.hypot(vel.x, vel.z), v = Math.hypot(flat, vel.y), k = clamp(v / 2.5, 0, 1);
    if (flat > 0.3) swim.heading += wrapAngle(Math.atan2(vel.x, vel.z) - swim.heading) * Math.min(1, dt * 5);
    const along = clamp(Math.PI / 2 - Math.atan2(vel.y, flat), 0.15, 2.95);
    swim.lean = damp(swim.lean, lerp(0.12, along, k), 4, dt);
    yawNode.rotation.y = swim.heading;
    leanNode.rotation.x = swim.lean;
    // Reach together, sweep back, then bring the arms close to the body for the recovery.
    // Broad arm movement comes from pitching and turning the shoulder, not hinging it wide off the chest.
    swim.phase += dt * (1.25 + v * 0.39);
    const parts = cave.parts, cycle = swim.phase * 2, pulse = 0.5 - 0.5 * Math.cos(cycle), sweep = pulse * pulse;
    const reach = lerp(-0.64 + 0.18 * Math.sin(cycle), -2.62 + 1.51 * sweep, k);
    const open = lerp(0.20 + 0.12 * Math.cos(cycle), 0.08 + 0.37 * sweep, k);
    parts.armL.rotation.x = parts.armR.rotation.x = reach;
    parts.armL.rotation.y = 0.48 * sweep * k; parts.armR.rotation.y = -parts.armL.rotation.y;
    parts.armL.rotation.z = open; parts.armR.rotation.z = -open;
    const kick = Math.sin(cycle * 1.43 - 0.8) * lerp(0.15, 0.36, k);
    parts.legR.rotation.x = kick;
    parts.legL.rotation.x = -kick;
    parts.head.rotation.x = -0.52 * k * clamp(swim.lean / 1.6, 0, 1);
    // A slow bob over it all.
    swimmer.position.y += Math.sin(sceneTime * 1.3) * 0.08 * dt;
  };
  // The camera stays in the swimmer's own water, drawing in rather than passing a wall; from the throat it may look in from
  // before the stone, while its line to the swimmer goes through the hole.
  const CAM = { x: 0, y: 0, z: 0 };
  const placeCamera = () => {
    // Over the Plebs' lake, looking down, the view leans out past the shoulder to what looks back.
    const g = rooms.gazing, p = swimmer.position, cp = Math.cos(view.pitch), across = Math.sin(view.yaw), along = Math.cos(view.yaw), tx = p.x + (along * 1.05 - across * 0.35) * g, ty = p.y + 0.5 - 0.5 * g, tz = p.z + (-across * 1.05 - along * 0.35) * g;
    let dist = view.dist;
    for (let k = 0; k < 24; k++) {
      CAM.x = tx + Math.sin(view.yaw) * cp * dist; CAM.y = ty + Math.sin(view.pitch) * dist; CAM.z = tz + Math.cos(view.yaw) * cp * dist;
      const d = Math.hypot(CAM.x - CHAMBER.x, CAM.y, CAM.z - CHAMBER.z), bored = CAM.y > 0 && CAM.z < THROAT.z0 && alongThroat(CAM).off < BORE.r - 0.35;
      if (region !== "sea") {
        const inShaft = CAM.y <= 0 && Math.hypot(CAM.x - WELL.x, CAM.z - WELL.z) < WELL.r - 0.3;
        const inGrotto = Math.hypot(CAM.x - GROTTO.x, CAM.y - GROTTO.y, CAM.z - GROTTO.z) < GROTTO.R - 2 && CAM.y > GROTTO.floor + 0.4;
        const q = (THROAT.z0 - tz) / (CAM.z - tz), through = region === "shaft" && CAM.z >= THROAT.z0 && Math.hypot(tx + (CAM.x - tx) * q - STONE.x, ty + (CAM.y - ty) * q - STONE.y) < STONE.hole - 0.6 && Math.hypot(CAM.x - STONE.x, CAM.y - STONE.y) < (CAM.z < STONE.z + STONE.half + 0.6 ? STONE.hole - 0.6 : 99);
        if (inShaft || inGrotto || bored || through || CAM.y < 0 && DR.holds(CAM)) break;
      } else if (bored || d > CHAMBER.R + CHAMBER.shell + 0.4) break;
      dist *= 0.88;
    }
    // In the hall the view stops short of the organ's balcony, wherever its line from the swimmer meets it.
    if (region === "grotto" && resting !== ORGAN) {
      const dx = CAM.x - tx, dy = CAM.y - ty, dz = CAM.z - tz, n = Math.ceil(dist / 0.25);
      for (let k = 1; k <= n; k++) if (instrument.organ.holds(tx + dx * k / n, ty + dy * k / n, tz + dz * k / n, 0.3)) { const q = (k - 1) / n; CAM.x = tx + dx * q; CAM.y = ty + dy * q; CAM.z = tz + dz * q; break; }
    }
    const cx = CAM.x, cz = CAM.z;
    let cy = CAM.y;
    if (region === "sea") cy = clamp(cy, floorAt(cx, cz) + 0.5, LAYOUT.surface - 0.4);
    camera.position.x = cx; camera.position.y = cy; camera.position.z = cz;
    camera.target.x = tx; camera.target.y = ty; camera.target.z = tz;
  };

  // ---- Life --------------------------------------------------------------------------------------------------------
  // Six poses per habitat: size variants and two loosely coherent beds. Meshes bend on a bounded cadence,
  // not once per plant per render frame. GL and Canvas both consume the same vertices.
  const kelpBeds = (sources, phase) => [0, 1].map((bed) => sources.map((source, v) => ({
    ...DM.createKelpPose(source), yaw: v * 1.16 + bed * 2.1 + phase,
    phase: bed * 0.96 + v * 0.38 + phase, x: 0, z: 0, count: 0, lag: 0
  })));
  const plantKelp = (beds, v, x, y, z, lag = 0, side = x < 0 ? 0 : 1) => {
    const pose = beds[side][v];
    pose.x += x; pose.z += z; pose.count++; pose.lag += lag;
    return createNode({ geometry: pose.geometry, position: { x, y, z }, rotation: { x: 0, y: pose.yaw, z: 0 } });
  };
  const buildLife = () => {
    const P = DM.placements(), trees = DM.lanternTree(), spires = DM.spire();
    seaKelp = kelpBeds(DM.kelp(), 0.4);
    tallKelp = kelpBeds(DM.giantKelp(), 1.7);
    nextKelp = 0; kelpReduced = CALM_WATER.matches;
    kelpNodes = P.kelp.map((s) => plantKelp(seaKelp, s.v, s.x, s.y, s.z));
    treeNodes = P.trees.map((s) => createNode({ geometry: trees[s.v], position: { x: s.x, y: s.y, z: s.z }, rotation: { x: 0, y: s.turn, z: 0 } }));
    anemoneNodes = P.anemones.map((s) => createNode({ geometry: DM.anemone(), position: { x: s.x, y: s.y + 0.2, z: s.z }, rotation: { x: 0, y: s.turn, z: 0 } }));
    const spireNodes = P.spires.map((s) => createNode({ geometry: spires[s.v], position: { x: s.x, y: s.y - 1, z: s.z }, rotation: { x: 0, y: s.turn, z: 0 } }));
    addChild(root, ...kelpNodes, ...treeNodes, ...anemoneNodes, ...spireNodes);
    for (const n of treeNodes) pick(n, { kind: "tree" });
    const rand = mulberry32(7), bells = DM.jelly(), tails = DM.tentacles();
    jellies = [];
    for (let i = 0; i < JELLIES; i++) {
      const a = rand() * TAU, r = 8 + rand() * 40, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const node = createNode({ position: { x, y: floorAt(x, z) + 12 + rand() * 50, z } });
      const bell = createNode({ geometry: bells[i % 3] }), tail = createNode({ geometry: tails[i % 3] });
      addChild(node, bell, tail);
      addChild(root, node);
      jellies.push({ node, bell, tail, phase: rand() * TAU, rise: 0.3 + rand() * 0.35, spin: (0.25 + rand() * 0.3) * (i % 2 ? 1 : -1), x, z });
      pick(bell, { kind: "jelly" });
    }
    // Manta rays glide wide loops at mid water, wings rising and falling in a slow wave from root to tip.
    mantas = [];
    const W = DM.mantaWing();
    for (let i = 0; i < MANTAS; i++) {
      const node = createNode({ scale: { x: 1.4, y: 1.4, z: 1.4 } }), body = createNode({ geometry: DM.mantaBody() }), eyes = createNode({ geometry: DM.mantaEyes() });
      const wings = [1, -1].map((side) => {
        const inner = createNode({ geometry: W.inner, scale: { x: side, y: 1, z: 1 } }), outer = createNode({ geometry: W.outer, position: { x: DM.MANTA_HINGE, y: 0, z: 0 } });
        addChild(inner, outer);
        return { inner, outer, side };
      });
      addChild(node, body, eyes, wings[0].inner, wings[1].inner);
      addChild(root, node);
      pick(body, { kind: "manta" });
      mantas.push({ node, eyes, wings, r: 22 + i * 8, y: 14 + i * 7, speed: (0.07 + i * 0.012) * (i % 2 ? -1 : 1), phase: i * 1.7, prev: { x: 0, y: 0, z: 0 } });
    }
    // Two whales, a mother and her calf, circling high in the open water.
    whales = [];
    for (let i = 0; i < 2; i++) {
      const s = i ? 0.55 : 1;
      const node = createNode({ scale: { x: s, y: s, z: s } }), body = createNode({ geometry: DM.whaleBody() });
      const flukes = createNode({ geometry: DM.whaleFlukes(), position: { x: 0, y: 0, z: -9.8 } });
      const flippers = [1, -1].map((side) => createNode({ geometry: DM.whaleFlipper(), position: { x: side * 2.3, y: -1.1, z: 3.6 }, scale: { x: side, y: 1, z: 1 } }));
      addChild(node, body, flukes, ...flippers);
      addChild(root, node);
      pick(body, { kind: "whale" });
      whales.push({ node, flukes, flippers, r: 50 + i * 6, y: 58 - i * 5, speed: 0.032, phase: -i * 0.22 });
    }
    // Seahorses hold on beside the kelp, bobbing.
    seahorses = [];
    const horses = DM.seahorse();
    for (let i = 0; i < SEAHORSES; i++) {
      const k = P.kelp[(i * 5) % P.kelp.length], a = rand() * TAU;
      const node = createNode({ geometry: horses[i % 3], position: { x: k.x + Math.cos(a) * 0.35, y: k.y + 1.2 + rand() * 3, z: k.z + Math.sin(a) * 0.35 }, scale: { x: 1.2, y: 1.2, z: 1.2 } });
      addChild(root, node);
      pick(node, { kind: "seahorse" });
      seahorses.push({ node, y: node.position.y, turn: a + Math.PI / 2, phase: rand() * TAU });
    }
    // The octopus, free in the open water: it swims mantle first on a long wandering loop round the Deep, its arms
    // trailing behind and pulling together with each push.
    const O = DM.OCTO, mantle = createNode({ geometry: DM.octoMantle() });
    const octoNode = createNode({ position: { x: 33, y: 28, z: -2 }, scale: { x: 1.3, y: 1.3, z: 1.3 } });
    const arms = [], segs = DM.octoArm();
    addChild(octoNode, mantle);
    for (let k = 0; k < 8; k++) {
      const a = (k + 0.5) / 8 * TAU, armRoot = createNode({ position: { x: Math.cos(a) * 0.65, y: 0.25, z: Math.sin(a) * 0.65 }, rotation: { x: 0, y: Math.atan2(Math.cos(a), Math.sin(a)), z: 0 } });
      let parent = armRoot;
      const joints = [];
      for (let j = 0; j < O.segs; j++) {
        const n = createNode({ geometry: segs[j], position: { x: 0, y: 0, z: j ? O.seg : 0 } });
        addChild(parent, n);
        joints.push(n);
        parent = n;
      }
      addChild(octoNode, armRoot);
      arms.push(joints);
    }
    addChild(root, octoNode);
    pick(mantle, { kind: "octopus" });
    octopus = { node: octoNode, mantle, arms, a: 0, heading: 0, pitch: 0 };
    // The reefs, and the fish that live in them: schools that swim out round their reef and back in, where they
    // vanish among the coral until they come out again.
    const reefGeos = DM.reef();
    for (const g of reefGeos) { const n = createNode({ geometry: g }); addChild(root, n); pick(n, { kind: "reef" }); }
    const fishGeos = DM.fish(), rf = mulberry32(13);
    schools = fishGeos.map((geometry, kind) => {
      const data = new Float32Array(FISH * 20), state = new Float32Array(FISH * 6);
      for (let i = 0; i < FISH; i++) {
        const o = i * 20, q = i * 6, school = Math.floor(i / 6), sr = mulberry32(kind * 31 + school * 7 + 1);
        data[o + 15] = 1; data[o + 16] = 1;
        state[q] = (school + kind) % 2;                         // its reef
        state[q + 1] = sr() * TAU + i * 0.18;                    // its angle round the reef
        state[q + 2] = 2 + sr() * 5 + rf() * 1.2;                // how far out it swims
        state[q + 3] = sr() * TAU;                               // the school's going-out phase
        state[q + 4] = (1.6 + sr() * 1.2) * (sr() < 0.5 ? -1 : 1); // its speed, metres a second, and way round
        state[q + 5] = 0.8 + sr() * 4 + rf() * 0.6;              // how high it swims
      }
      const node = createNode({ geometry, instanceData: data, instanceCount: FISH, instanceVersion: 0, fixedInstanceCapacity: true, glow: 1 });
      addChild(root, node);
      return { node, data, state };
    });
    // The kelp forest: giant kelp round a crescent of organ pipes, and the singing clam in the middle.
    const G = DM.GROVE, rg = mulberry32(21), kelp = [], pipes = [];
    for (let i = 0; i < 46; i++) {
      const a = rg() * TAU, r = 4 + Math.sqrt(rg()) * (G.r - 2), x = G.x + Math.cos(a) * r, z = G.z + Math.sin(a) * r;
      if (Math.hypot(x - G.x + 7, z - G.z) < 3.5) continue;
      // Keep the same seeded positions as the original grove.
      rg(); rg();
      kelp.push(plantKelp(tallKelp, i % 3, x, floorAt(x, z) - 0.2, z, r * 0.08, x < G.x ? 0 : 1));
    }
    for (let i = 0; i < BL.deepAudio.PIPES.length; i++) {
      const a = Math.PI + (i - (BL.deepAudio.PIPES.length - 1) / 2) * 0.16, x = G.x + Math.cos(a) * 7, z = G.z + Math.sin(a) * 7, h = 9 - i * 0.55;
      const node = createNode({ geometry: DM.organPipe(), position: { x, y: floorAt(x, z) - 0.1, z }, rotation: { x: 0, y: Math.atan2(G.x - x, G.z - z), z: 0 }, scale: { x: 1, y: h, z: 1 } });
      pipes.push(node);
      pick(node, { kind: "organ" });
    }
    const C = DM.clam(), clamNode = createNode({ position: { x: G.x, y: floorAt(G.x, G.z) + 0.1, z: G.z }, rotation: { x: 0, y: Math.PI * 0.5, z: 0 } });
    const lid = createNode({ geometry: C.upper, position: { x: 0, y: 0.36, z: -2.05 } }), pearl = createNode({ geometry: C.pearl });
    addChild(clamNode, createNode({ geometry: C.lower }), lid, pearl);
    addChild(root, ...kelp, ...pipes, clamNode);
    pick(clamNode, { kind: "clam" });
    grove = { kelp, pipes, lid, pearl };
    // Shafts of light slanting down from the surface, swaying slowly.
    shafts = [];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + 0.4, r = 14 + (i % 3) * 12;
      const node = createNode({ geometry: DM.lightShaft(), position: { x: Math.cos(a) * r, y: LAYOUT.surface, z: Math.sin(a) * r } });
      addChild(root, node);
      shafts.push({ node, phase: i * 1.3 });
    }
    const sporeGeos = DM.spore(), rs = mulberry32(31);
    sporeBatches = sporeGeos.map((geometry) => {
      const data = new Float32Array(SPORES * 20), base = new Float32Array(SPORES * 4);
      for (let i = 0; i < SPORES; i++) {
        const o = i * 20, s = 0.6 + rs() * 1.2;
        data[o] = data[o + 5] = data[o + 10] = s; data[o + 15] = 1; data[o + 16] = 1;
        base[i * 4] = rs() * 40; base[i * 4 + 1] = rs() * 40; base[i * 4 + 2] = rs() * 40; base[i * 4 + 3] = rs() * TAU;
      }
      const node = createNode({ geometry, instanceData: data, instanceCount: SPORES, instanceVersion: 0, fixedInstanceCapacity: true, glow: 1 });
      addChild(root, node);
      return { node, data, base };
    });
  };
  const SPAN = 40;
  const wrapNear = (v, c) => c - SPAN * 0.5 + ((v - c + SPAN * 0.5) % SPAN + SPAN) % SPAN;
  // Life answers the swimmer: kelp, anemones and the forest's kelp brighten as the Ooga passes.
  const nearGlow = (n, p, reach = 6) => { const d = Math.hypot(n.position.x - p.x, n.position.z - p.z, (n.position.y + 2) - p.y); return d < reach ? 1 - d / reach : 0; };
  const advanceKelp = (pose, time, x, z, beat) => {
    const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw), alongBed = (0.62 * pose.x + 0.78 * pose.z) / pose.count;
    // Send both the prevailing current and the coherent surface surge into the mesh's local axes.
    const turn = 0.8 + time * 0.013 + pose.yaw;
    pose.bend(time, c * x - s * z, s * x + c * z, pose.phase - alongBed * 0.055, turn, beat, 1);
  };
  const updateLife = (dt) => {
    const t = sceneTime, song = concert.update(dt, swimmer.position), sp = swimmer.position;
    for (const sh of shafts) {
      sh.node.rotation.z = 0.18 + Math.sin(t * 0.07 + sh.phase) * 0.05;
      sh.node.rotation.x = Math.cos(t * 0.05 + sh.phase) * 0.06;
      sh.node.glow = 0.7 + 0.3 * Math.sin(t * 0.3 + sh.phase);
    }
    for (let i = 0; i < kelpNodes.length; i++) kelpNodes[i].glow = 1 + 1.2 * nearGlow(kelpNodes[i], sp);
    for (const n of grove.kelp) n.glow = 0.7 + 0.48 * song.pulse + nearGlow(n, sp, 7);
    for (let i = 0; i < grove.pipes.length; i++) grove.pipes[i].glow = song.pipes[i];
    grove.lid.rotation.x = -(0.12 + 0.5 * song.sing);
    // Water light: two webs a floor, turning against each other indoors and breathing by turns over the sand.
    for (let k = 0; k < 2; k++) {
      webs.grotto[k].rotation.z = t * (k ? -0.035 : 0.027) + k * 2;
      webs.grotto[k].smokeOpacity = 0.15 + 0.05 * Math.sin(t * 0.9 + k * 2.6);
      const waterTime = CALM_WATER.matches ? 0 : t;
      webs.sea[k].position.x = Math.sin(waterTime * 0.21 + k * 3) * 0.21;
      webs.sea[k].position.z = Math.cos(waterTime * 0.17 + k * 3) * 0.21;
      webs.sea[k].smokeOpacity = 0.16 + 0.07 * Math.sin(waterTime * 0.7 + k * 2.35);
    }
    instrument.update(dt, sp, region === "grotto", region === "below");
    rooms.update(dt, sp, region, view);
    grove.pearl.glow = 0.5 + 0.5 * song.sing * (0.8 + 0.2 * Math.sin(t * 6));
    const reduced = CALM_WATER.matches;
    if (reduced !== kelpReduced) { kelpReduced = reduced; nextKelp = 0; }
    if (region === "sea" && t >= nextKelp && !reduced) {
      nextKelp = t + kelpInterval;
      const { x, z } = rooms.current;
      for (const bed of seaKelp) for (const pose of bed) if (pose.count) advanceKelp(pose, t, x, z, 0);
      for (const bed of tallKelp) for (const pose of bed) if (pose.count) {
        advanceKelp(pose, t, x, z, 0.052 * song.sing * Math.sin(song.pos * Math.PI - pose.lag / pose.count));
      }
    } else if (reduced && nextKelp !== Infinity) {
      nextKelp = Infinity;
      for (const bed of seaKelp) for (const pose of bed) if (pose.count) pose.bend(0, 0, 0, 0, 0, 0, 0);
      for (const bed of tallKelp) for (const pose of bed) if (pose.count) pose.bend(0, 0, 0, 0, 0, 0, 0);
    }
    for (let i = 0; i < anemoneNodes.length; i++) anemoneNodes[i].glow = 0.75 + 0.25 * Math.sin(t * 1.3 + i) + 1.2 * nearGlow(anemoneNodes[i], sp, 5);
    for (let i = 0; i < treeNodes.length; i++) treeNodes[i].glow = 0.85 + 0.15 * Math.sin(t * 0.5 + i * 2.3);
    for (const j of jellies) {
      const n = j.node, pulse = Math.sin(t * 1.8 + j.phase);
      n.position.y += (j.rise + Math.max(0, pulse) * 0.6) * dt;
      if (n.position.y > LAYOUT.surface - 4) n.position.y = floorAt(j.x, j.z) + 11;
      n.position.x = j.x + Math.sin(t * 0.2 + j.phase) * 1.5;
      n.position.z = j.z + Math.cos(t * 0.17 + j.phase) * 1.5;
      j.bell.scale.y = 1 + pulse * 0.16;
      j.bell.scale.x = j.bell.scale.z = 1 - pulse * 0.1;
      j.tail.rotation.y += j.spin * dt;
      j.tail.scale.y = 1 - pulse * 0.05;
    }
    for (const m of mantas) {
      const a = t * m.speed + m.phase, n = m.node, p = n.position;
      const x = Math.cos(a) * m.r + Math.sin(a * 2) * 6, z = Math.sin(a) * m.r * 0.85, y = m.y + Math.sin(a * 3 + m.phase) * 5;
      const dx = x - p.x, dy = y - p.y, dz = z - p.z, flat = Math.hypot(dx, dz);
      if (flat > 1e-4) { n.rotation.y = Math.atan2(dx, dz); n.rotation.x = clamp(-Math.atan2(dy, flat), -0.5, 0.5); }
      n.rotation.z = -Math.sign(m.speed) * 0.2;
      const flap = Math.sin(t * 1.05 + m.phase), lag = Math.sin(t * 1.05 + m.phase - 0.7);
      p.x = x; p.z = z; p.y = y - flap * 0.25;
      for (const w of m.wings) { w.inner.rotation.z = w.side * flap * 0.38; w.outer.rotation.z = lag * 0.42; }
      m.eyes.glow = 0.9 + 0.2 * Math.sin(t * 1.4 + m.phase);
    }
    for (const w of whales) {
      const a = t * w.speed + w.phase, n = w.node;
      n.position.x = Math.cos(a) * w.r;
      n.position.z = Math.sin(a) * w.r;
      n.position.y = w.y + Math.sin(t * 0.12 + w.phase) * 4;
      n.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
      n.rotation.x = -Math.cos(t * 0.12 + w.phase) * 0.08;
      n.rotation.z = 0.12;
      const beat = Math.sin(t * 0.7 + w.phase * 3);
      w.flukes.rotation.x = beat * 0.35;
      w.flippers[0].rotation.z = -0.15 + Math.sin(t * 0.35 + w.phase) * 0.12;
      w.flippers[1].rotation.z = 0.15 - Math.sin(t * 0.35 + w.phase) * 0.12;
    }
    for (const h of seahorses) {
      h.node.position.y = h.y + Math.sin(t * 1.1 + h.phase) * 0.25;
      h.node.rotation.y = h.turn + Math.sin(t * 0.3 + h.phase) * 0.6;
      h.node.rotation.x = Math.sin(t * 0.9 + h.phase) * 0.08;
    }
    {
      // A push every few seconds: the arms sweep together and it surges along its loop, then drifts as they open.
      const o = octopus, n = o.node, cycle = (t * 0.32) % 1, push = cycle < 0.25 ? Math.sin(cycle / 0.25 * Math.PI) : 0;
      o.a += dt * (0.018 + 0.05 * push);
      const a = o.a, x = 5 + Math.cos(a) * 28, z = -2 + Math.sin(a) * 21 + Math.sin(a * 3) * 4, y = 28 + Math.sin(a * 2) * 7;
      const dx = x - n.position.x, dy = y - n.position.y, dz = z - n.position.z, flat = Math.hypot(dx, dz);
      if (flat > 1e-5) {
        o.heading += wrapAngle(Math.atan2(dx, dz) - o.heading) * Math.min(1, dt * 2);
        o.pitch += (Math.atan2(dy, flat) - o.pitch) * Math.min(1, dt * 2);
      }
      n.position.x = x; n.position.y = y; n.position.z = z;
      n.rotation.y = o.heading;
      n.rotation.x = Math.PI / 2 - o.pitch;
      o.mantle.scale.x = o.mantle.scale.z = 1 - push * 0.12;
      o.mantle.scale.y = 1 + push * 0.08;
      o.mantle.glow = 0.8 + 0.2 * Math.sin(t * 1.7);
      for (let k = 0; k < 8; k++) {
        const joints = o.arms[k];
        for (let j = 0; j < joints.length; j++) {
          const m = joints[j];
          m.rotation.x = (j === 0 ? 1.05 + push * 0.4 : 0.06 - push * 0.04) + Math.sin(t * 1.6 - j * 0.8 + k * 1.3) * 0.12;
          m.rotation.y = Math.sin(t * 0.9 - j * 0.6 + k * 2.1) * 0.12;
        }
      }
    }
    for (let b = 0; b < schools.length; b++) {
      const { node, data, state } = schools[b];
      for (let i = 0; i < FISH; i++) {
        const o = i * 20, q = i * 6, R = DM.REEFS[state[q]];
        const out = Math.max(0, Math.sin(t * 0.09 + state[q + 3])), reach = 0.8 + (R.r * 0.6 + state[q + 2]) * Math.min(1, out * 1.6);
        const v = state[q + 4];
        state[q + 1] += v / reach * dt;
        const a = state[q + 1], x = R.x + Math.cos(a) * reach, z = R.z + Math.sin(a) * reach;
        const s = Math.min(1, out / 0.12), dir = Math.sign(v), h = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir) + Math.sin(t * 9 + i) * 0.12;
        const c = Math.cos(h) * s, sn = Math.sin(h) * s;
        data[o] = c; data[o + 2] = -sn; data[o + 5] = s; data[o + 8] = sn; data[o + 10] = c;
        data[o + 12] = x; data[o + 13] = floorAt(x, z) + 0.6 + state[q + 5] * out + Math.sin(t * 1.3 + i) * 0.15; data[o + 14] = z;
      }
      node.instanceVersion++;
    }
    const c = camera.target;
    for (let b = 0; b < sporeBatches.length; b++) {
      const { node, data, base } = sporeBatches[b];
      for (let i = 0; i < SPORES; i++) {
        const o = i * 20, q = i * 4, ph = base[q + 3];
        data[o + 12] = wrapNear(base[q] + rooms.current.driftX + Math.sin(t * 0.3 + ph) * 0.8, c.x);
        data[o + 13] = clamp(wrapNear(base[q + 1] + t * (0.25 + b * 0.1), c.y), 0, LAYOUT.surface);
        data[o + 14] = wrapNear(base[q + 2] + rooms.current.driftZ + Math.cos(t * 0.25 + ph) * 0.8, c.z);
        data[o + 16] = 0.6 + 0.4 * Math.sin(t * 2 + ph);
      }
      node.instanceVersion++;
    }
  };

  // The swimmer's breath: a fixed pool of bubbles from its mouth, one let go every so often (sooner while swimming hard),
  // wobbling as they climb and gone a few metres up.
  const BUBBLES = 24;
  const buildBubbles = () => {
    const data = new Float32Array(BUBBLES * 20), life = new Float32Array(BUBBLES).fill(-1), seed = new Float32Array(BUBBLES);
    for (let i = 0; i < BUBBLES; i++) { const o = i * 20; data[o + 15] = 1; data[o + 16] = 1; seed[i] = i * 2.39; }
    const node = createNode({ geometry: { ...DM.bubble() }, instanceData: data, instanceCount: BUBBLES, instanceVersion: 0, fixedInstanceCapacity: true, glow: 1 });
    addChild(root, node);
    bubbles = { node, data, life, seed, next: 0 };
  };
  const updateBubbles = (dt) => {
    const { data, life, seed } = bubbles, w = cave.parts.head.world;
    bubbleNext -= dt * (1 + Math.hypot(vel.x, vel.y, vel.z) * 0.3);
    for (let i = 0; i < BUBBLES; i++) {
      const o = i * 20;
      if (life[i] < 0) {
        if (bubbleNext > 0 || !w) { data[o] = data[o + 5] = data[o + 10] = 0; continue; }
        bubbleNext = 0.45;
        life[i] = 0;
        // Out of the mouth, at the front of the face.
        const m = cave.parts.head.world, f = helmetSize * 1.02, low = helmetSize * 0.15;
        data[o + 12] = m[12] + m[8] * f + m[4] * low; data[o + 13] = m[13] + m[9] * f + m[5] * low; data[o + 14] = m[14] + m[10] * f + m[6] * low;
      }
      life[i] += dt;
      const t = life[i], size = (0.025 + Math.min(t, 1.5) * 0.018) * (0.7 + (seed[i] % 1));
      data[o + 13] += (1.1 + t * 0.4) * dt;
      data[o + 12] += Math.sin(t * 6 + seed[i]) * 0.25 * dt;
      data[o + 14] += Math.cos(t * 5 + seed[i]) * 0.25 * dt;
      data[o] = data[o + 5] = data[o + 10] = size;
      if (t > 4 || data[o + 13] > LAYOUT.surface - 0.5) life[i] = -1;
    }
    bubbles.node.instanceVersion++;
    helmetGlass.glow = 0.85 + 0.15 * Math.sin(sceneTime * 1.6);
    // The aura faces the eye, turned against the head's own turn so it reads as a ring of light from any side.
    {
      const w = helmetGlass.world, cam = camera.position, dx = cam.x - w[12], dy = cam.y - w[13], dz = cam.z - w[14];
      const head = cave.parts.head.world, yaw = Math.atan2(dx, dz) - Math.atan2(head[8], head[10]);
      helmetGlass.rotation.y = yaw; helmetGlass.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz));
      const pulse = 1 + 0.04 * Math.sin(sceneTime * 1.6);
      helmetGlass.scale.x = helmetGlass.scale.y = helmetGlass.scale.z = helmetSize * 2.5 * pulse;
    }
  };

  // ---- Lights ------------------------------------------------------------------------------------------------------
  const light = (slot, x, y, z, radius, r, g, b) => {
    const L = RENDER_OPTS.lights, o = slot * 8;
    L[o] = x; L[o + 1] = y; L[o + 2] = z; L[o + 3] = radius; L[o + 4] = r; L[o + 5] = g; L[o + 6] = b; L[o + 7] = 0;
    return slot + 1;
  };
  const updateLights = (beamK) => {
    const p = swimmer.position;
    let n = 0;
    n = light(n, STONE.x, STONE.y + STONE.R + 2, STONE.z + 3, 26, 1.4 * beamK + 0.05, 1.1 * beamK + 0.04, 0.5 * beamK + 0.02);
    n = light(n, STONE.x, STONE.y, STONE.z + 2.5, 9, 0.9 * (0.25 + stone.open), 0.7 * (0.25 + stone.open), 0.3 * (0.25 + stone.open));
    n = light(n, p.x, p.y + 0.8, p.z, 11, 0.4, 0.6, 0.62);
    if (region === "shaft" || region === "sea" && Math.hypot(p.x - STONE.x, p.z - STONE.z) < 24) for (let k = 0; k < 3; k++) { DM.throatAt(0.2 + k * 0.36, BORE); n = light(n, 0, BORE.y, BORE.z, 9, 1.15, 0.82, 0.46); }
    if (region === "below") n = rooms.lightsOn(n, light);
    else if (region !== "sea") {
      n = light(n, GROTTO.x, GROTTO.floor + 3, GROTTO.z, 17, 1.5, 1.08, 0.62);
      n = light(n, GROTTO.x, GROTTO.y + 4, GROTTO.z, 30, 0.5, 0.95, 0.98);
      n = instrument.organ.lightsOn(n, light);
      n = instrument.lightsOn(n, light);
      // The melt at the wall's foot, uneasy.
      for (let k = 0; k < Math.min(4, lavaPools.length); k++) { const q = lavaPools[k * 2 % lavaPools.length], b = 0.85 + 0.15 * Math.sin(sceneTime * 2.1 + k * 2) + 0.06 * Math.sin(sceneTime * 7.3 + k); n = light(n, q.x * 0.94, GROTTO.floor + 1.5, GROTTO.z + (q.z - GROTTO.z) * 0.94, 9, 1.25 * b, 0.46 * b, 0.14 * b); }
    }
    for (let i = 0; i < treeNodes.length && n < RENDER_OPTS.lights.length / 8; i++) {
      const tp = treeNodes[i].position;
      n = light(n, tp.x, tp.y + 9, tp.z, 15, 0.95, 0.66, 0.42);
    }
    RENDER_OPTS.lightCount = n;
  };

  // ---- Scene contract ----------------------------------------------------------------------------------------------
  const update = (dt, elapsed) => {
    sceneTime = elapsed;
    if (firstBeam > 0 && elapsed >= firstBeam) { firstBeam = 0; strike(BL.mempool?.state?.height || 0); }
    guideWord.driven = false;
    if (lift) updateLift(dt);
    else if (!leaving) {
      const axes = controls.read();
      axes.up = clamp(axes.up + guide.lift, -1, 1);
      guideWord.driven = !!(axes.x || axes.y || axes.up);
      updateSwimmer(dt, axes);
    }
    // The latest block's light falls again for whoever comes up to a sealed gate, so nobody waits ten minutes for the next.
    if (region === "sea" && beam.t < 0 && stone.open < 0.01 && !firstBeam && Math.hypot(swimmer.position.x - STONE.x, swimmer.position.z - STONE.z) < 24) strike(BL.mempool?.state?.height || 0);
    const G = guideWord; G.region = region; G.p = swimmer.position; G.eye = camera.position; G.look = camera.target; G.open = stone.open > 0.5;
    guide.update(dt, G);
    const beamK = updateBeam(dt);
    updateStone(dt);
    updateLife(dt);
    liftBeacon.visible = region === "grotto";
    if (liftBeacon.visible && !CALM_WATER.matches) liftBeacon.children[1].position.y = 1.02 + Math.sin(elapsed * 1.8) * 0.16;
    updateBubbles(dt);
    updateLights(beamK);
    indoors = damp(indoors, region === "below" && swimmer.position.x > DR.PASSAGE.front && swimmer.position.x < DR.LANDING.x - 6 ? 0.55 : region !== "sea" ? 1 : 0, 2.2, dt);
    show();
    rooms.steady();
    dress(indoors);
    stepTweens(dt);
    placeCamera();
  };
  // Nothing is drawn over the Deep, but the layer is wiped each frame, or the fade that led in would stay on it.
  let layer = null;
  const overlay = () => { const g = layer.getContext("2d"); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, layer.width, layer.height); g.restore(); };
  // What of the grotto's answers a pointer, and from inside it alone.
  const IN_GROTTO = new Set(["voice", "printer", "era", "song", "great", "manual", "bench", "piranha"]);
  const tooltipFor = (hit) => {
    if (hit.owner.kind === "deep-lift") return region === "grotto" ? "Bubble lift · tap to return to the Sphere bridge" : "";
    if (region === "below") return rooms.kinds.has(hit.owner.kind) ? rooms.tip(hit.owner) : "";
    if (region !== "sea") return rooms.hall.has(hit.owner.kind) ? rooms.tip(hit.owner) : IN_GROTTO.has(hit.owner.kind) ? instrument.tip(hit.owner) : "";
    switch (hit.owner.kind) {
      case "stone": return stone.open > 0.85 ? TIPS.open : TIPS.sealed;
      case "ooga": return cave.traits ? cave.traits.display : "";
      case "tree": return "Lantern tree";
      case "jelly": return "Spiral jelly";
      case "manta": return "Manta ray · its eyes glow red";
      case "whale": return "Glow whale";
      case "seahorse": return "Seahorse";
      case "octopus": return "Octopus";
      case "reef": return "Coral reef · fish come and go";
      case "organ": return "The kelp pipes";
      case "clam": return "The giant clam sings";
      default: return rooms.tip(hit.owner);
    }
  };
  const onKey = (e) => {
    if (BL.controls.matches(e, "escape")) { if (!e.repeat) startLift(); return; }
    if (lift || leaving) return;
    if (region === "grotto" && !e.repeat && instrument.key(e)) return;
    if (BL.controls.matches(e, "resetView") && !e.repeat) Object.assign(view, VIEW.start, { yaw: wrapAngle(swim.heading + Math.PI) });
  };
  const enter = (ctx) => {
    ({ renderer, world, game, go, signal } = ctx);
    kelpInterval = renderer.kind === "canvas2d" ? 1 / 22 : 1 / 36;
    layer = ctx.overlay;
    camera = createCamera({ fov: 55, near: 0.2, far: 260 });
    root = createNode();
    hud = hudMod.create({ signal, roster: contributors.activeRoster });
    hud.setAreaLabel("THE OOGA DEEP");
    hooks = {};
    input = interactMod.create({ canvas: ctx.canvas, renderer, camera, hooks });
    controls = controlsMod.create({ move: document.getElementById("joy-move"), runs: true, look: document.getElementById("joy-look"), boost: hud.el.act, chord: ctx.canvas });
    addChild(root, createNode({ geometry: DM.seabed() }), createNode({ geometry: DM.pebbles() }),
      createNode({ geometry: DM.pole(), position: { x: STONE.x + 7.5, y: floorAt(STONE.x + 7.5, STONE.z + 4) + 0.05, z: STONE.z + 4 }, rotation: { x: 0, y: 0.5, z: 0 } }), createNode({ geometry: DM.surface(), position: { x: 0, y: LAYOUT.surface, z: 0 } }));
    stoneNode = createNode({ geometry: DM.raiStone(), position: { x: STONE.x, y: STONE.y, z: STONE.z } });
    sealNode = createNode({ geometry: DM.seal(), position: { x: STONE.x, y: STONE.y, z: STONE.z } });
    rimNode = createNode({ geometry: DM.rim(), position: { x: STONE.x, y: STONE.y, z: STONE.z } });
    beamNode = createNode({ geometry: DM.beam(), position: { x: STONE.x, y: LAYOUT.surface, z: STONE.z }, visible: false });
    addChild(root, stoneNode, sealNode, rimNode, beamNode);
    addChild(root, createNode({ geometry: DM.raiFoot(), position: { x: STONE.x, y: floorAt(STONE.x, STONE.z), z: STONE.z } }));
    pick(stoneNode, { kind: "stone" });
    // Over the hole, cut into the stone's face, where it leads.
    const sign = createNode({ geometry: DM.writing(), position: { x: STONE.x, y: STONE.y, z: STONE.z } });
    addChild(root, sign);
    pick(sign, { kind: "stone" });
    addChild(root, createNode({ geometry: DM.mound() }), createNode({ geometry: DM.throat() }));
    // The lamps along the path to the stone, and the water's light over every floor.
    for (let z = 20; z > STONE.z + 8; z -= 7) for (const side of [-1, 1]) {
      const x = STONE.x + Math.sin(z * 0.12) * 1.5 + side * 4.1;
      addChild(root, createNode({ geometry: DM.lampPost(), position: { x, y: floorAt(x, z) - 0.05, z } }));
    }
    {
      const CF = DM.causticFloors(), lay = (geometry, x, y, z, k) => { const n = createNode({ geometry, position: { x, y: y + k * 0.012, z }, rotation: { x: -Math.PI / 2, y: 0, z: k * 2 }, sightHidden: true }); addChild(root, n); return n; };
      webs = { grotto: [0, 1].map((k) => lay(CF.grotto, GROTTO.x, GROTTO.floor + 0.045, GROTTO.z, k)), sea: [0, 1].map((k) => { const n = lay(DM.causticSea(), 0, 0, 0, k); n.rotation.z = 0; return n; }) };
    }
    // The Hall of Broken Money: the shaft, the cavern, its pearls and the light down onto its middle.
    const GR = DM.grotto();
    lavaPools = GR.pools;
    for (const g of [GR.tube, GR.shell, GR.hung, GR.ground, GR.growth, GR.broken, GR.lava]) addChild(root, createNode({ geometry: g }));
    const shaft = createNode({ geometry: GR.light });
    addChild(root, shaft);
    liftBeacon = createNode({ position: { x: GROTTO.x - 8, y: GROTTO.floor + 0.13, z: GROTTO.z + 1 }, visible: false });
    const beaconBase = models.ring({ r: 0.91, thickness: 0.095, segments: 30, color: "#bb9865", emissive: 0.5 });
    const float = createNode({ geometry: DM.bubble(), position: { x: 0, y: 1.02, z: 0 },
      scale: { x: 0.62, y: 0.78, z: 0.62 }, glow: 1.3 });
    addChild(liftBeacon, createNode({ geometry: beaconBase }), float);
    addChild(root, liftBeacon);
    pick(float, { kind: "deep-lift" }, 0.92);
    // The step under the shaft's light, where the instrument stands its music box.
    const chair = createNode({ position: { x: GROTTO.x, y: GROTTO.floor, z: GROTTO.z } });
    const step = createNode({ geometry: DM.seat().step });
    addChild(chair, step); pick(step, { kind: "song" });
    // A polished floor where the gloss can be drawn.
    if (renderer.kind !== "canvas2d") addChild(root, createNode({ geometry: DM.glossFloors().grotto, position: { x: 0, y: GROTTO.floor + 0.03, z: 0 }, rotation: { x: -Math.PI / 2, y: 0, z: 0 }, sightHidden: true }));
    addChild(root, chair);
    guide = BL.deepGuide.create({ coarse: COARSE, signal });
    instrument = BL.deepInstrument.create({ renderer, root, pick, hud, camera, shaft, tell: guide.tell, onPrint: guide.print, onStrike: (id) => { guide.struck(id); if (id === "bitcoin" && rooms) rooms.knock(); } });
    const before = new Set(root.children);
    rooms = DR.create({ root, pick, hud, renderer, camera, bells: instrument.bells });
    const after = new Set(root.children);
    lowNodes = [...after].filter((n) => !before.has(n) && !rooms.seaside.has(n)).map((node) => ({ node, was: true }));
    leaving = false; lift = null; roomSaid = ""; resting = -1;
    liftAction(false);
    pick(sealNode, { kind: "stone" });
    concert = BL.deepAudio.create();
    region = "sea";
    indoors = 0;
    buildLife();
    const name = pickOoga();
    if (!name) throw new Error("The Deep needs an Ooga to swim");
    diving = ctx.place === "dive" || ctx.from === "hub";
    buildSwimmer(name);
    // Dressed as the visitor dresses it everywhere else: their worn outfit and hat on their own Ooga.
    if (name === BL.net.preferredCharacter()?.handle) BL.equipment?.applyLocal(cave);
    buildBubbles();
    // Kept in every water: the swimmer, its bubbles and the drifting spores.
    const own = new Set([...lowNodes.map((e) => e.node), swimmer, bubbles.node, ...sporeBatches.map((b) => b.node)]);
    seaNodes = root.children.filter((n) => !own.has(n)).map((node) => ({ node, was: true }));
    shown = 0;
    bubbleNext = 0;
    world.pilot = null;
    Object.assign(view, VIEW.start, { yaw: wrapAngle(swim.heading + Math.PI) });
    vel.x = vel.z = 0; vel.y = diving && !CALM_WATER.matches ? -3.2 : 0;
    plunge = diving && !CALM_WATER.matches ? 2.3 : 0;
    if (diving && !CALM_WATER.matches) view.pitch = 0.50;
    looked = -9; leaned = false; beam.t = -1; stone.open = 0; stone.until = -1; inHole = false; lastSide = 1; throughToast = 0;
    // The latest block's light falls soon after arriving, so a first visit sees the stone open.
    firstBeam = diving ? 4.8 : 1.5;
    unsubscribeBlocks = BL.mempool ? BL.mempool.subscribe((e) => { if (e.type === "block") { strike(e.height); rooms.block(e.height); } }) : null;
    Object.assign(hooks, {
      onHover: (hit, p) => { if (hit) hud.tooltip.show(tooltipFor(hit), p.x, p.y); else hud.tooltip.hide(); },
      onHoverMove: (hit, p) => hud.tooltip.show(tooltipFor(hit), p.x, p.y),
      onTap: (hit) => {
        if (!hit || leaving || lift) return;
        if (hit.owner.kind === "deep-lift") {
          if (region === "grotto") startLift();
          return;
        }
        if (region === "below") {
          if (hit.owner.kind === "idea") { const b = rooms.boardOf(hit.owner.index); b.go(0); hud.openBoard(b); }
          else if (hit.owner.kind === "menu") { const b = rooms.boardOf("menu"); b.go(0); hud.openBoard(b); }
          else if (hit.owner.kind === "bar") rooms.pour(cave);
          else if (hit.owner.kind === "pleb") rooms.talk(hit.owner.index);
          else if (hit.owner.kind === "niche") resting = hit.owner.index;
          else if (hit.owner.kind === "wall") rooms.mark(cave.traits ? cave.traits.display : "Ooga");
          else if (rooms.kinds.has(hit.owner.kind)) hud.toast(rooms.tip(hit.owner), "deep-room");
          return;
        }
        if (region !== "sea" && rooms.hall.has(hit.owner.kind)) { if (hit.owner.kind === "tablet") { const b = rooms.boardOf("t" + hit.owner.index); b.go(0); hud.openBoard(b); } else instrument.strike(0); return; }
        if (region !== "sea") { if (hit.owner.kind === "bench") { resting = ORGAN; view.yaw = Math.PI; view.pitch = 0.16; hud.toast("The great organ · 1 to 9 and 0 play its keys, or tap them. Swim to get up", "deep-voice"); } else if (IN_GROTTO.has(hit.owner.kind)) instrument.tap(hit.owner); return; }
        if (hit.owner.kind === "stone") hud.toast(TIPS.stone);
      },
      onOrbit: (dx, dy) => {
        looked = sceneTime;
        view.yaw = wrapAngle(view.yaw - dx * 5e-3);
        view.pitch = clamp(view.pitch + dy * 4e-3, VIEW.pitch[0], VIEW.pitch[1]);
      },
      onZoom: (factor) => { view.dist = clamp(view.dist / factor, VIEW.dist[0], VIEW.dist[1]); }
    });
    hud.onAction((action) => { if (action === "leave" || action === "deep-lift") startLift(); });
    hud.toast(diving ? "The Ooga Deep · descend toward the Rai Gate" : "The Ooga Deep · beneath the Timechain Sphere");
    Object.assign(deepScene, {
      root, camera, input,
      debug: { hud, deep: { block: strike, swimmer, stone, beam, view, layout: LAYOUT, instrument, rooms, guide, stoneAt: STONE, life: { mantas, whales, seahorses, octopus }, get region() { return region; }, dive() { region = "grotto"; Object.assign(swimmer.position, { x: GROTTO.x, y: GROTTO.floor + 4, z: GROTTO.z + 5 }); } } }
    });
    placeCamera();
  };
  // The director delivers tips in every scene. Keep the shared tally without interrupting a swim lesson.
  const onDonation = (donation, counted = null) => {
    game.recordDonation(donation, counted && counted.exact);
    hud.setStats(game.state);
  };
  const leave = () => {
    world.pilot = cave ? cave.traits?.name || null : null;
    if (unsubscribeBlocks) unsubscribeBlocks();
    unsubscribeBlocks = null;
    concert.dispose();
    instrument.dispose();
    rooms.dispose();
    concert = instrument = rooms = guide = null;
    controls.dispose();
    for (const node of picks) input.remove(node);
    picks.length = 0;
    for (const node of [...root.children]) removeChild(root, node);
    const targets = input.targetCount;
    input.dispose();
    hud.closeBoard();
    hud.dispose();
    helmetGlass = helmetTrim = bubbles = null;
    if (cave) BL.equipment?.clear(cave);
    swimmer = cave = yawNode = leanNode = stoneNode = sealNode = rimNode = beamNode = null;
    seaNodes = lowNodes = null;
    grove = shafts = webs = seaKelp = tallKelp = null;
    region = "sea"; lift = liftBeacon = null;
    kelpNodes = treeNodes = anemoneNodes = jellies = mantas = whales = seahorses = octopus = schools = sporeBatches = null;
    hud = hooks = input = controls = null;
    deepScene.input = deepScene.debug = null;
    return { targets };
  };
  const liveGeometry = (set) => { if (cave) set.add(cave.headOpen).add(cave.headClosed); if (rooms) rooms.live(set); };
  const stats = () => {
    let nodes = 0;
    traverseVisible(root, () => nodes++);
    const all = (n) => 1 + n.children.reduce((sum, c) => sum + all(c), 0);
    return { visibleNodes: nodes, allNodes: all(root), tweens: tweenCount(), targets: input.targetCount, open: stone.open };
  };
  const deepScene = BL.deferred.scene("deep", {
    id: "deep", renderOpts: RENDER_OPTS, root: null, camera: null, input: null, debug: null,
    enter, update, overlay, onDonation, onKey, leave, stay: () => {
      leaving = false; world.deepLift = false; liftAction(false);
      const p = swimmer.position;
      if (region === "below") p.x -= 3; else p.y -= 4;
    }, stats, liveGeometry,
    controlsHelp: (touch) => {
      const H = BL.controlsHelp;
      return { title: "The Ooga Deep · Controls", rows: [
        H.row(BL.controls.keysFor("forward", "back"), "Swim along the view"),
        H.row(BL.controls.keysFor("left", "right"), "Swim across"),
        H.row(touch ? [] : [" ", "x"], "Up and down", "Hold ▲ or ▼"),
        H.row(touch ? [] : ["Shift"], "Swim faster", touch ? "Left stick, past its ring" : ""),
        H.row([], "Look around", "Drag"),
        H.row(touch ? [] : ["1", "7"], `Ring a money, in the ${DM.NAME}`, "Swim into a pool, or tap it"),
        H.row(touch ? [] : ["8"], "Pull the Printer's lever", "Tap it"),
        H.row(touch ? [] : ["9"], "Play the 21 Million Song", "Tap the great ring"),
        H.row(touch ? [] : BL.controls.shortcutKeys("escape"), "Bubble lift back to the Sphere bridge")
      ] };
    },
    controlsHelpHold: () => controls && controls.reset(),
    get inMotion() { return true; }
  });
})();
