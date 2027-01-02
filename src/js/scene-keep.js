// The Byzantine Keep: a land of its own behind ₿IFRÖST's west window, always under the same dark night. A traveller
// steps out of the arch on a small islet and walks down to its dock, where a rowboat waits with a lantern hung from its
// bow; sitting in it, they paddle themselves across the water, a quarter of a minute, to the quay under the castle
// island's sea cliff (where it waits for the way back), and climb the stair up to the court, where Frey
// stands before the castle, and cross the drawbridge and the gatehouse's passage into the yard as far as the keep's great
// door into its halls. The land is an island in a dark sea, and a jetpack flies over all of it. The way back is the
// same arch.
//
// None of this is on the page until someone walks through that window: the land's code is one deferred group
// (`keep-scene`) the window's crossing fetches, and its state lives in a Durable Object of its own (the Worker's kind
// "keep", worker/src/games/keep.js), which this scene joins only in `enter` and leaves in `leave`. Presence and voice
// ride the island's room as in every scene, under the zone `byzantine-keep`.
(() => {
  "use strict";
  const BL = window.BL;
  if (BL.scenes && BL.scenes.keep && typeof BL.scenes.keep.enter === "function") return;
  const { math } = BL, L = BL.keepLayout, KM = BL.keepModels;
  const { createNode, addChild, removeChild, createCamera, stepTweens, tweenCount, traverseVisible } = BL.scene;
  const { clamp } = math;
  const { CZ, CASTLE, KEEP, MOAT, GATE, YARD, TOWER_DOORS, LEAF, COURT, STAIRS, QUAY, DOCK, ISLET, FERRY, ARCH, ARRIVE, BOUNDS } = L, BOAT = KM.BOAT;

  const COARSE = window.matchMedia("(pointer: coarse)").matches;
  const PITCH = [-0.25, 1.3], DIST = [3.5, 30];
  const FOLLOW = { y: 0.9, min: 3, max: 7, pitch: [0.25, 0.8] };
  const view = (x, y, z, yaw, pitch, dist) => ({ yaw, pitch, dist, target: { x, y, z } });
  const VIEW_NAMES = { arrival: "The islet", ferry: "The ferry", stairs: "The sea stair", court: "The court", castle: "The Keep" };
  const PRESETS = {
    arrival: view(0, 2.4, ISLET.z + 4, 0, 0.14, 11),
    ferry: view(FERRY.islet.x, -4.5, FERRY.islet.z, 0.6, 0.25, 12),
    stairs: view(0, -2.5, 24, 0.5, 0.15, 18),
    court: view(0, 2.6, -2, 0, 0.2, 15),
    castle: view(0, 16, -58, 0, -0.08, 58)
  };
  // A dark night under heavy cloud. The moon stands low over the castle's left shoulder when the cloud lets it through,
  // so its towers are lit down one side, its front is in shade behind its own lamps, and the water between carries its
  // light back to whoever walks in.
  const MOON = [-0.52, 0.42, -0.74].map((v, i, a) => v / Math.hypot(...a));
  const RENDER_OPTS = {
    clear: [0.008, 0.011, 0.026], sky: [0.13, 0.165, 0.27], ground: [0.04, 0.045, 0.062],
    horizon: [0.075, 0.092, 0.155], zenith: [0.012, 0.016, 0.036], stars: 0.5, moon: { x: MOON[0], y: MOON[1], z: MOON[2] }, moonSun: { x: -MOON[0] + 0.25, y: -MOON[1], z: -MOON[2] },
    starMatrix: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),
    light: { x: MOON[0], y: MOON[1], z: MOON[2] }, sun: [0.06, 0.07, 0.11], direct: [0.42, 0.5, 0.74], directStrength: 0.5, ambientFloor: 0.27,
    // The same meshes stand on islands hundreds of metres apart. Cull rigid parts by their box
    // in the camera and keep only the instances in the light's reach when drawing the shadow map.
    tightStaticBounds: true, trimPassInstances: true,
    shadowCenter: { x: 0, y: 2, z: 60 }, shadowExtent: 52, clouds: 0.62,
    fog: [0.04, 0.05, 0.088], fogNear: 34, fogFar: 362, fogCull: true, fogRise: 0.06, sea: L.SEA, seaFog: true, hazeDrop: 0,
    lights: new Float32Array(BL.glRenderer.POINT_LIGHT_CAPACITY * 8), lightCount: 0, bloomStrength: 0.9
  };
  // The shadows' centre keeps to a grid this many metres square (`shadowCenter`, in `update`).
  const SHADOW_STEP = 8;
  // The land's scatter (the forests' pines, Cold Storj's ice shards, `s.scatter`) on
  // the lower quality tiers drawn no further from the view than this, looked at `SCATTER_EVERY` s apart; on high the
  // fog's end (the renderer's own) is the limit.
  const SCATTER = { high: Infinity, medium: 260, low: 180 }, SCATTER_EVERY = 0.25;
  let scatterWait = 0;
  // How far the haze has lifted for this visitor's ShipWars match, 0 to 1 (`hazeUpdate`), and what it lifts to: haze from
  // `near` to `far` and the view's end at `end` m, past the whole arena, in and out over about `over` s.
  const CLEAR_VIEW = { near: 1500, far: 2100, end: 2100, over: 1.5 }, VIEW_END = 520;
  let clearView = 0;
  const scatterUpdate = (s, dt) => {
    if ((scatterWait -= dt) > 0 || !s.scatter) return;
    scatterWait = SCATTER_EVERY;
    const far = Math.min(SCATTER[renderer.quality] ?? Infinity, clearView > 0 ? BASE_FOG.far : Infinity), cx = camera.position.x, cz = camera.position.z, f2 = far * far;
    // The scatter is fixed for this visit. On high, only a return from a lower tier can reveal more.
    if (s.scatterFar === far && (far === Infinity || s.scatterX === cx && s.scatterZ === cz)) return;
    s.scatterFar = far; s.scatterX = cx; s.scatterZ = cz;
    for (let i = 0; i < s.scatter.length; i++) {
      const e = s.scatter[i], dx = e.x - cx, dz = e.z - cz;
      e.node.visible = far === Infinity || dx * dx + dz * dz < f2;
    }
  };
  // A lantern's flame, the ₿IFRÖST field's blue and the light behind the keep's door: colour and reach.
  const FLAME = [1.35, 0.82, 0.36], FIELD = [0.3, 0.55, 1.1], HEARTH = [1.2, 0.74, 0.34], PALE = [1.75, 1.6, 1.4], ICE = [0.45, 0.75, 1.25];
  // The land is being built: a debug page plays this Ooga unless it names another, and `castle=1` on one lands it on
  // the castle island's quay instead of the islet.
  const TEST_PLAYER = "rules-without-rulers";
  const LANTERN_REACH = 9, WAKE = 10.5, WAKE_EASE = 1.6, UNLIT = 0.05, TORCH = 0.75, HANG = 0.55;
  // The drawbridge's chains: how many links each may have.
  const CHAIN_LINKS = 44;
  // How high the portcullis is drawn up into the gatehouse.
  const GATE_LIFT = GATE.spring + GATE.passage * 1.74 + 0.4;
  const CROWS = 26, CROW_POSES = [0, 1, 2, 1];
  const FIREFLIES = 34;
  // A visitor's first time in Valhodl (localStorage `ooga-keep-visited`, set as they first get into a boat): Portal
  // Island keeps no skeletons, the land's name stands across the view `NAME_AFTER` s after arriving, and a beam
  // stands on the rowboat at its dock until they get in.
  const VISITED_KEY = "ooga-keep-visited", NAME_AFTER = 0.6, GUIDE = { lift: 0.3, height: 3 };
  // `castle=islet` on a debug page makes every load a first one.
  const FIRST_TEST = (() => { const q = new URLSearchParams(location.search); return q.get("debug") === "1" && q.get("castle") === "islet"; })();
  // `castle=lanes` on one: every load has Clear the Lanes done and the two dice quests yet to be given, and is never a first one.
  const LANES_TEST = (() => { const q = new URLSearchParams(location.search); return q.get("debug") === "1" && q.get("castle") === "lanes"; })();
  const firstVisit = () => { if (FIRST_TEST) return true; if (LANES_TEST) return false; try { return localStorage.getItem(VISITED_KEY) !== "1"; } catch { return false; } };
  const markVisited = () => { try { localStorage.setItem(VISITED_KEY, "1"); } catch { /* A browser without storage asks again next visit. */ } };
  // How far off Outpost Island its stone is drawn at all; the haze has it well before.
  const OUTPOST_SEEN = 520;
  // How far out the rings on the ground under Cold Storj's mage and Frey go, m.
  const WARDEN_RING = 1.7;
  // The dice's dust (keep-beneath.js `risingDust`, `DICE_DUST`'s own terms) off those with a ring: out of the ring in a mage's staff,
  // and up from the ground all over the rings, the Skull Ogre's as much more as he is bigger.
  const RISING = { staff: { count: 80, lite: 16, up: 2.6, slow: 3.6, near: 70, big: 0.6 }, ring: { count: 90, lite: 20, up: 3.6, slow: 5, near: 80, big: 0.8 }, ogre: { count: 130, lite: 30, up: 6, slow: 5.5, near: 95, big: 1.15 } }, STAFF_RING = 0.16, EMBER = { x: 0, y: 0, z: 0 };
  // The stacked dice of Cold Storj's wall either side of its bridge (keep-layout.js `STORJ.bigDice`'s `gate`):
  // cold dust rising off them (keep-beneath.js `dieDust`: `count` crystals, `lite` on canvas, up to `up` m over them in
  // `slow` s) while the view is within `near` of them, in no colour but its own (`colors` and `bits` are the Spiked Skeletons'), and on
  // each one's top `beams` spectral blue curtains of
  // light (keep-models.js `auroraBeam(4)`), `tall` and `wide` metres, swaying and pulsing, each turned to the view.
  const DICE_DUST = { count: 300, lite: 60, up: 15, slow: 9, near: 150, big: 1.7, colors: ["#56c6f9", "#a6e4ff", "#ffffff", "#2f9cf0", "#e6f7ff"], bits: null };
  DICE_DUST.bits = DICE_DUST.colors.map((c) => BL.models.particleGeometry(c, 0.14, 1));
  const DICE_BEAMS = { beams: 5, tall: [16, 26], wide: [1.8, 3] };
  const NO_ACTORS = [];
  // How long a body stands in the water before the shore takes it back.
  const WET_FOR = 0.6;
  // The boat: a stroke of its oars at full pace (seconds), how near its seat a visitor must stand on the dock to sit in
  // it, how many boats carry other players over (drawn under them while they are out on the water), and what it says.
  const STROKE = 1.1, BOARD_REACH = 3, OTHER_BOATS = 6;
  // Where a paddler may step out: dry ground or a deck within this reach of the boat's middle, no higher over the sea
  // than `STEP_UP`.
  const LAND_REACH = [1.3, 2.0, 2.8, 3.6, 4.4], STEP_UP = 3.4;
  const LINES = {
    paddle: "W and S to paddle, A and D to steer. Space beside a dock or a shore to step out.",
    paddleTouch: "The stick paddles and steers. BOARD beside a dock or a shore to step out.",
    lane: "Keep between the candles to reach Citadel Island.",
    away: "Paddle up beside a dock or a shore to step out."
  };
  const JETPACK_HUD = { owned: false, equipped: false, fuel: 1, blocked: false };

  let renderer, canvas, game, world, go, root, camera, hud, hooks, input, pilot, fx, strike = null;
  let people = null, avatar = null, playerWorld = null, scene = null, leaving = false, unsubscribeAccount = null, remotes = null, footsteps = null, unRelay = null;
  let actPrompt = false, audio = null, clock = 0;
  const targets = [];

  const mayPossess = (cave) => BL.net.mayDrive(cave.traits.name);
  const leaveKeep = () => {
    if (leaving) return;
    world.pilot = pilot.player ? pilot.player.traits.name : null;
    leaving = go("bifrost");
  };
  const accountChanged = () => {
    if (!avatar) return;
    const released = BL.net.state.released;
    const denied = mayPossess(avatar) || (released && released.name === avatar.traits.name ? "That Ooga is no longer yours to drive" : null);
    BL.net.state.released = null;
    // Nobody walks the land without an Ooga: one no longer theirs goes back to the island, which hands them their own.
    if (denied && people.player === avatar) {
      pilot.release(true);
      hud.toast(denied);
      leaveKeep();
    }
  };

  // ---------- the land for a visit ----------
  const lamp = (list, x, y, z, reach, tint, wake = false, glass = null) => {
    const l = { x, y, z, reach, tint, level: wake ? UNLIT : 1, want: wake ? 0 : 1, wake, glass, phase: list.length * 1.7, key: 0, parent: null, lx: 0, ly: 0, lz: 0 };
    list.push(l);
    return l;
  };
  // Cold Storj's curtain of code rain (hub-models.js `codeRain`), made once for each renderer kind: dark to light blue
  // and white on near-black navy, its glyphs about a third of a metre across the door's arch. None where there is no
  // 2D canvas.
  const STORJ_RAIN = new Map();
  const storjRain = (gpu) => {
    if (typeof CanvasRenderingContext2D === "undefined") return null;
    if (!STORJ_RAIN.has(gpu)) {
      const D = L.STORJ.door, tall = D.spring + D.rise;
      STORJ_RAIN.set(gpu, BL.hubModels.codeRain(16, 128, 128, 6263, [-D.half, 0, 2 * D.half, tall], "#04101f", ["#0f3566", "#1d5fa8", "#3f95e0", "#a6dcff", "#ffffff"], gpu));
    }
    return STORJ_RAIN.get(gpu);
  };
  // Snow over Cold Storj (`s.snow`): `cap` flakes (`lite` on Canvas) in a box `range` either way about the camera and
  // `height` tall, drifting down `fall` a second with a gentle sway (`sway` either way), eased in and out over `ease` seconds while the player is within
  // `near` of its shore.
  const SNOW = { cap: 320, lite: 120, range: 17, height: 15, fall: 1.1, sway: 0.4, ease: 2, near: 20 };
  const snowUpdate = (s, dt, time) => {
    const w = s.snow;
    w.level = Math.max(0, Math.min(1, w.level + (w.near ? dt : -dt) / SNOW.ease));
    const count = Math.round(w.cap * w.level);
    w.node.visible = count > 0;
    if (!count) return;
    const data = w.node.instanceData, cx = camera.position.x, cy = camera.position.y - 5, cz = camera.position.z, fall = SNOW.fall * dt;
    for (let i = 0; i < count; i++) {
      w.y[i] -= fall * (0.8 + (i % 5) * 0.08);
      if (w.y[i] < 0) { w.y[i] += SNOW.height; w.x[i] = (Math.random() - 0.5) * 2 * SNOW.range; w.z[i] = (Math.random() - 0.5) * 2 * SNOW.range; }
      const o = i * 20, yaw = time * 0.5 + w.phase[i], c = Math.cos(yaw), sn = Math.sin(yaw);
      data[o] = c; data[o + 1] = 0; data[o + 2] = -sn; data[o + 3] = 0;
      data[o + 4] = 0; data[o + 5] = 1; data[o + 6] = 0; data[o + 7] = 0;
      data[o + 8] = sn; data[o + 9] = 0; data[o + 10] = c; data[o + 11] = 0;
      data[o + 12] = cx + w.x[i] + Math.sin(time * 0.7 + w.phase[i]) * SNOW.sway; data[o + 13] = cy + w.y[i]; data[o + 14] = cz + w.z[i]; data[o + 15] = 1;
      data[o + 16] = 1; data[o + 17] = 0; data[o + 18] = 0; data[o + 19] = 0;
    }
    w.node.instanceCount = count;
    w.node.instanceVersion++;
  };
  const build = () => {
    const s = { storjRain: null, snow: null, safe: null, wet: 0, archX: 0, archZ: 0, lamps: [], order: null, flies: [], crows: [], lane: false, diceDust: null, diceBeams: [], diceGates: [], area: null, hinted: -Infinity, offAt: -Infinity, offDeck: false, lastDock: world.keepLastDock || null, onShip: null, onShipAt: -Infinity, near: false, told: {} };
    const tall = renderer.kind !== "canvas2d";
    // The castle: the land, the curtain between its six towers, the gatehouse in the front wall and the keep across the
    // yard.
    s.crowns = []; s.drums = []; s.ladders = []; s.towers = []; s.shafts = []; s.bigBtcDrums = [];
    const outpostTowers = [];
    // Outpost Island's stone in a group of its own, hidden from a view far off it (`OUTPOST_SEEN`).
    s.outpost = createNode({});
    addChild(root, s.outpost);
    for (const p of KM.castleParts(tall)) {
      // The shipyard is stood by `buildShipyard`, part by part.
      if (p.tag === "shipyard") continue;
      const node = createNode({ geometry: p.geometry, position: { x: p.x, y: p.y, z: p.z }, rotation: { x: 0, y: p.ry, z: 0 }, scale: { x: p.scale, y: p.scale, z: p.scale }, sightHidden: p.hidden });
      // A turret's merlons, its drum and its ladder, in `L.TURRETS`' order: whoever mans its cannon looks out without
      // the merlons, and in their own eyes without the turret at all.
      if (p.tag === "turret-crown") s.crowns.push(node);
      else if (p.tag === "turret") s.drums.push(node);
      else if (p.tag === "turret-ladder") s.ladders.push(node);
      // A curtain tower, in `L.GALLERIES`' order, hidden from its gallery's gunner's own eyes.
      else if (p.tag === "castle-tower") s.towers.push(node);
      // Its marble shaft, hidden with it.
      else if (p.tag === "castle-shaft") s.shafts.push(node);
      // A turret of BIG BTC's wall, in `L.VOLCANO.wall.turrets`' order.
      else if (p.tag === "bigbtc-turret") s.bigBtcDrums.push(node);
      // Outpost Island's towers, set aside to follow the castle's own in `L.GALLERIES`' order (`castleParts` lays
      // them first).
      else if (p.tag === "outpost-tower") outpostTowers.push(node);
      addChild(p.tag === "outpost" || p.tag === "outpost-tower" ? s.outpost : root, node);
    }
    s.towers.push(...outpostTowers);
    // The flag on the tip of the keep's great spire.
    s.flags = [];
    flags.plant(root, 0, s.flags);
    // The portcullis, drawn up into the gatehouse.
    addChild(root, createNode({ geometry: KM.portcullis(), position: { x: 0, y: GATE_LIFT, z: GATE.portcullis } }));
    // The west and east gates', drawn up across their passages through the curtain.
    for (const x of [L.WEST.bars, -L.WEST.bars]) addChild(root, createNode({ geometry: KM.westPortcullis(), position: { x, y: L.WEST.lift, z: L.WEST.z }, rotation: { x: 0, y: Math.PI / 2, z: 0 } }));
    // The ghost arena's gargoyles, crouched out of the gatehouse over the gate and high on the keep.
    const beast = KM.gargoyle(), GS = 1.7;
    for (const sx of [-1, 1]) {
      const g = { x: sx * 4.6, y: 13.2, z: GATE.front + 0.1 };
      addChild(root, createNode({ geometry: beast, position: g, scale: { x: GS, y: GS, z: GS } }),
        createNode({ geometry: beast, position: { x: KEEP.x + Math.cos(Math.PI / 2 - sx * 0.62) * (L.BALCONY.outer + 0.1), y: KEEP.roof - L.BALCONY.deck - 2.2, z: KEEP.z + Math.sin(Math.PI / 2 - sx * 0.62) * (L.BALCONY.outer + 0.1) }, rotation: { x: 0, y: sx * 0.62, z: 0 }, scale: { x: 2.1, y: 2.1, z: 2.1 } }));
    }
    // Cold Storj: its slate and its mountain of ice a tile at a time (keep-storj-mountain.js), its ice shards (a tile
    // of them a node), its ice dice (one cube drawn as a batch), a cold light before its door and its curtain of code rain.
    for (const t of BL.keepStorjMountain.tiles(!tall)) { addChild(root, createNode({ geometry: t.slate })); if (t.ice) addChild(root, createNode({ geometry: t.ice })); }
    s.scatter = [];
    const scatter = (node, x = node.position.x, z = node.position.z) => { addChild(root, node); s.scatter.push({ node, x, z }); };
    if (tall) for (const t of KM.storjShards()) scatter(createNode({ geometry: t.geometry, sightHidden: true }), t.x, t.z);
    // The ice dice strewn round its rim, and its wall of them round the plateau (keep-layout.js `STORJ.bigDice`), all
    // one cube, every other one stacked two high; the stacked ones by the bridge crowned with spectral light.
    { const die = KM.iceDie(tall ? 0 : 1), pips = KM.iceDiePips(tall ? 0 : 1), B = L.STORJ.bigDice;
      const cast = (node) => { addChild(node, createNode({ geometry: pips, sightHidden: true })); return node; };
      for (const d of KM.storjDice()) scatter(cast(createNode({ geometry: die, position: { x: d.x, y: d.y, z: d.z }, rotation: { x: d.rx, y: d.ry, z: d.rz }, scale: { x: d.size, y: d.size, z: d.size }, sightHidden: true })));
      for (const at of B.list) {
        for (let k = 0; k < (at.stack ? 2 : 1); k++) addChild(root, cast(createNode({ geometry: die, position: { x: at.x, y: at.y + k * B.size, z: at.z }, rotation: { x: 0, y: at.yaw, z: 0 }, scale: { x: B.size, y: B.size, z: B.size } })));
        if (!at.gate) continue;
        s.diceGates.push(at);
        for (let i = 0; i < DICE_BEAMS.beams; i++) {
          const n = createNode({ geometry: KM.auroraBeam(4), sightHidden: true }), spread = B.size * 0.36;
          addChild(root, n);
          s.diceBeams.push({ n, x: at.x + (Math.random() - 0.5) * 2 * spread, z: at.z + (Math.random() - 0.5) * 2 * spread, top: at.top, tall: DICE_BEAMS.tall[0] + Math.random() * (DICE_BEAMS.tall[1] - DICE_BEAMS.tall[0]), wide: DICE_BEAMS.wide[0] + Math.random() * (DICE_BEAMS.wide[1] - DICE_BEAMS.wide[0]), phase: Math.random() * 10 });
        }
      } }
    s.diceDust = BL.keepBeneath.dieDust(root, !tall, s.diceGates.map((at) => ({ x: at.x, y: at.top, z: at.z, r: L.STORJ.bigDice.size / 2, on: true })), DICE_DUST);
    lamp(s.lamps, L.STORJ.door.x + 1.5, L.STORJ.mouth.y + 4, L.STORJ.mouth.z, 22, ICE);
    // The curtain of blue code rain across the arch of the door in its passage (keep-models.js `storjMouth`), scrolled
    // each frame.
    { const M = L.STORJ.mouth, rain = storjRain(tall);
      if (rain) {
        const node = createNode({ geometry: { ...KM.storjMouth().curtain, imageSurface: rain.surface }, position: { x: L.STORJ.door.x - 0.4, y: M.y, z: M.z }, rotation: { x: 0, y: Math.PI / 2, z: 0 }, sightHidden: true });
        node.glow = 1;
        addChild(root, node);
        s.storjRain = rain;
      } }
    // Cold Storj's snow: flakes falling through a box about the camera while the player is near the island.
    { const cap = tall ? SNOW.cap : SNOW.lite, node = createNode({ geometry: KM.snowFlake(), instanceData: new Float32Array(cap * 20), instanceCount: 0, instanceVersion: 0, fixedInstanceCapacity: true, sightHidden: true });
      node.visible = false;
      s.snow = { node, cap, level: 0, near: false, x: new Float32Array(cap), y: new Float32Array(cap), z: new Float32Array(cap), phase: new Float32Array(cap) };
      for (let i = 0; i < cap; i++) { s.snow.x[i] = (Math.random() - 0.5) * 2 * SNOW.range; s.snow.z[i] = (Math.random() - 0.5) * 2 * SNOW.range; s.snow.y[i] = Math.random() * SNOW.height; s.snow.phase[i] = Math.random() * Math.PI * 2; }
      addChild(root, node); }
    // The forest.
    if (tall) for (const [x, y, z, kind, turnBy, size] of KM.forest()) scatter(createNode({ geometry: L.playDist(x, z) < 16 ? KM.pine(kind) : KM.farPine(kind), position: { x, y, z }, rotation: { x: 0, y: turnBy, z: 0 }, scale: { x: size, y: size, z: size }, sightHidden: true }));

    // The ways home: ₿IFRÖST's own arch standing free, its field inside it, on the islet facing the castle and at the
    // head of the sea stair facing the court, that one named on a carved sign standing on the arch's crown.
    const BM = BL.bifrostModels, field = BM.entryField();
    const homeArch = (A, word) => {
      const arch = createNode({ position: { x: A.x, y: 0, z: A.z }, rotation: { x: 0, y: A.yaw, z: 0 } }), stone = createNode({ geometry: BM.archStone() });
      addChild(arch, stone, createNode({ geometry: BM.archGlow(), sightHidden: true }),
        createNode({ geometry: field.sheet, position: { x: 0, y: 0, z: 0.25 }, sightHidden: true }), createNode({ geometry: field.sparkles, position: { x: 0, y: 0, z: 0.3 }, sightHidden: true }));
      if (word) addChild(arch, createNode({ geometry: KM.wordSign(word, 0.8), position: { x: 0, y: 6.6, z: 0.5 } }));
      addChild(root, arch);
      input.add(stone, { kind: "keep-arch" }, { radius: 3 });
      targets.push(stone);
      lamp(s.lamps, A.x + Math.sin(A.yaw) * 1.4, 2.3, A.z + Math.cos(A.yaw) * 1.4, 9, FIELD);
      return stone;
    };
    s.archStone = homeArch(ARCH);
    s.citadelArch = homeArch(L.CITADEL_ARCH, "BIFROST");

    // The lanterns by the way: a post's wakes as the traveller first comes near, the rest burn from the start.
    const post = KM.lanternPost(), stand = KM.standLantern(), hang = KM.hangLantern();
    for (const [x, z, kind, turnBy, base] of L.LANTERNS) {
      const part = kind === "pier" ? stand : post, y = base + (kind === "pier" ? KM.PIER_H : 0);
      const node = createNode({ position: { x, y, z }, rotation: { x: 0, y: turnBy, z: 0 }, geometry: part.frame });
      const glass = createNode({ geometry: part.glass, sightHidden: true });
      addChild(node, glass);
      addChild(root, node);
      lamp(s.lamps, x + Math.sin(turnBy) * part.light.z, y + part.light.y, z + Math.cos(turnBy) * part.light.z, LANTERN_REACH, FLAME, kind === "post", glass);
    }
    // The gatehouse's own: one on a bracket either side of the arch, one hung in the passage, and the light that
    // spills from the keep's door across the yard.
    const hook = (x, y, z) => {
      const node = createNode({ position: { x, y, z }, geometry: hang.frame }), glass = createNode({ geometry: hang.glass, sightHidden: true });
      addChild(node, glass);
      addChild(root, node);
      return lamp(s.lamps, x, y + hang.light.y, z, LANTERN_REACH + 1, FLAME, false, glass);
    };
    for (const sx of [-1, 1]) {
      addChild(root, createNode({ geometry: KM.wallBracket(), position: { x: sx * 3.45, y: 4.1, z: GATE.front } }));
      hook(sx * 3.45, 4.1, GATE.front + KM.BRACKET);
    }
    hook(0, 6.4, GATE.front - 2.2);
    // The keep's door: a lantern on a bracket either side, and the light that spills from behind it across the yard.
    for (const sx of [-1, 1]) {
      // On the round of the keep's face, turned out from its middle.
      const a = Math.PI / 2 - sx * 0.24, bx = KEEP.x + Math.cos(a) * KEEP.r, bz = KEEP.z + Math.sin(a) * KEEP.r, turnBy = Math.atan2(Math.cos(a), Math.sin(a));
      addChild(root, createNode({ geometry: KM.wallBracket(), position: { x: bx, y: 3.9, z: bz }, rotation: { x: 0, y: turnBy, z: 0 } }));
      hook(bx + Math.cos(a) * KM.BRACKET, 3.9, bz + Math.sin(a) * KM.BRACKET);
    }
    lamp(s.lamps, KEEP.x, 3.2, KEEP.front + 2.4, 13, HEARTH);
    // The firepit's glow in the keep's open top level, seen through its arches.
    lamp(s.lamps, KEEP.x, KEEP.roof + 2, KEEP.z, 22, HEARTH);
    // The great door stands open, a leaf swung back against each side of its doorway.
    for (const sx of [-1, 1]) addChild(root, createNode({ geometry: KM.doorLeaf(), position: { x: KEEP.x + sx * 1.32, y: 0, z: KEEP.front - KEEP.wall + 0.15 } }));
    // A lantern hung on its chain from under each balcony's edge.
    s.swingers = [];
    lanterns.hang(root, s.swingers, (x, y, z, glass) => lamp(s.lamps, x, y, z, LANTERN_REACH * 1.6, FLAME, false, glass), false);
    // A torch burning on each pier round the keep's balconies.
    s.torches = [];
    const blaze = BL.blaze.smooth();
    // Outpost Island's keep's top level, open: the castle keep's rooftop firepit in its middle, burning.
    {
      const F = L.OUTPOST.fire, HM = BL.keepHallsModels;
      addChild(s.outpost, createNode({ geometry: HM.prop({ k: "firepit", x: 0, z: 0 }), position: { x: F.x, y: KEEP.roof, z: F.z } }));
      const node = createNode({ geometry: BL.blaze.smooth(), position: { x: F.x, y: KEEP.roof + 0.35, z: F.z }, scale: { x: 3, y: 3, z: 3 }, sightHidden: true });
      addChild(s.outpost, node);
      s.torches.push({ node, phase: 0.7, size: 3 / TORCH });
      lamp(s.lamps, F.x, KEEP.roof + 2, F.z, 20, HEARTH);
    }
    for (const [x, y, z] of [...L.TORCHES, ...L.OUTPOST.torches]) {
      const node = createNode({ geometry: blaze, position: { x, y: y + 0.08, z }, scale: { x: TORCH, y: TORCH, z: TORCH }, sightHidden: true });
      addChild(root, node);
      s.torches.push({ node, phase: s.torches.length * 1.3 });
      lamp(s.lamps, x, y + 0.7, z, LANTERN_REACH, FLAME);
    }
    // The islet's torches, standing round its plateau and down its path, their fires burning as the balconies' do.
    const standing = KM.groundTorch();
    for (const [x, z, base] of L.ISLET_TORCHES) {
      addChild(root, createNode({ geometry: standing, position: { x, y: base, z } }));
      const node = createNode({ geometry: blaze, position: { x, y: base + KM.TORCH_FLAME, z }, scale: { x: TORCH, y: TORCH, z: TORCH }, sightHidden: true });
      addChild(root, node);
      s.torches.push({ node, phase: s.torches.length * 1.3 });
      lamp(s.lamps, x, base + KM.TORCH_FLAME + 0.6, z, LANTERN_REACH, FLAME);
    }
    // A fire in the cresset on each of the west and east bridges' pillars (the east's the west's mirror).
    for (const sx of [1, -1]) for (const [cx, y, z] of L.WEST_BRIDGE.cressets) {
      const x = sx * cx;
      const node = createNode({ geometry: blaze, position: { x, y: y + 0.5, z }, scale: { x: TORCH, y: TORCH, z: TORCH }, sightHidden: true });
      addChild(root, node);
      s.torches.push({ node, phase: s.torches.length * 1.3 });
      lamp(s.lamps, x, y + 1.1, z, LANTERN_REACH * 1.5, FLAME);
    }
    // And on Cold Storj's bridge's (in its own frame: `x` across, `z` along, turned onto the land).
    { const B = L.STORJ.bridge;
      for (const [cx, y, cz] of B.cressets) {
        const x = B.at.x - cz, z = B.at.z - cx;
        const node = createNode({ geometry: blaze, position: { x, y: y + 0.5, z }, scale: { x: TORCH, y: TORCH, z: TORCH }, sightHidden: true });
        addChild(root, node);
        s.torches.push({ node, phase: s.torches.length * 1.3 });
        lamp(s.lamps, x, y + 1.1, z, LANTERN_REACH * 1.5, FLAME);
      } }
    // And on the pillars of BIG BTC's wall.
    for (const [x, y, z] of L.VOLCANO.wall.cressets) {
      const node = createNode({ geometry: blaze, position: { x, y: y + 0.5, z }, scale: { x: TORCH, y: TORCH, z: TORCH }, sightHidden: true });
      addChild(root, node);
      s.torches.push({ node, phase: s.torches.length * 1.3 });
      lamp(s.lamps, x, y + 1.1, z, LANTERN_REACH * 1.5, FLAME);
    }
    // A door in each curtain tower's face toward the yard, a lantern on a bracket on each of its pilasters.
    const porch = KM.porch(), PL = KM.PORCH.lamp;
    for (const d of TOWER_DOORS) {
      const turnBy = Math.atan2(d.dx, d.dz), R = CASTLE.tower, Y = d.y || 0;
      addChild(root, createNode({ geometry: porch, position: { x: d.cx + d.dx * R, y: Y, z: d.cz + d.dz * R }, rotation: { x: 0, y: turnBy, z: 0 } }));
      for (const side of [-1, 1]) {
        const ax = d.dz * side * PL.x, az = -d.dx * side * PL.x;
        addChild(root, createNode({ geometry: KM.wallBracket(), position: { x: d.cx + d.dx * (R + PL.z) + ax, y: Y + PL.y, z: d.cz + d.dz * (R + PL.z) + az }, rotation: { x: 0, y: turnBy, z: 0 } }));
        hook(d.cx + d.dx * (R + PL.z + KM.BRACKET) + ax, Y + PL.y, d.cz + d.dz * (R + PL.z + KM.BRACKET) + az);
      }
      // Its sign on the plain wall between the arch and the cornice.
      addChild(root, createNode({ geometry: KM.wordSign("TOWER", 0.5), position: { x: d.cx + d.dx * (R + 0.875), y: Y + KM.PORCH.sign, z: d.cz + d.dz * (R + 0.875) }, rotation: { x: 0, y: turnBy, z: 0 } }));
    }
    // The keep's sign over its great door, on the round of its face.
    addChild(root, createNode({ geometry: KM.wordSign("THE KEEP", 0.8), position: { x: KEEP.x, y: 6.6, z: KEEP.front + 0.12 } }));

    // Frey across the way from him, or on Portal Island for a visitor new to Valhodl (keep-frey.js).
    s.frey = BL.keepFrey.create(renderer.kind === "canvas2d"); s.freyLine = 0; s.freySaid = null;
    if (firstVisit()) s.frey.stand("islet");
    addChild(root, s.frey.node);
    // His blue brother on Cold Storj's dock, in a node of his own that turns him to the sea.
    { const W = L.STORJ.mage, stand = createNode({ position: { x: W.x, y: W.y, z: W.z }, rotation: { x: 0, y: W.yaw, z: 0 } });
      s.storjMage = BL.keepMage.create(renderer.kind === "canvas2d", "blue"); s.storjMage.place(0, 0, W.r);
      addChild(stand, s.storjMage.node); addChild(root, stand); s.storjStand = stand; s.storjMageRing = BL.keepRing.create(stand, WARDEN_RING); }
    // The rings of light on the ground under the three of them (keep-ring.js).
    s.freyRing = BL.keepRing.create(root, WARDEN_RING, true);
    // And the dust rising off each, and off the mage's staff.
    { const dust = (D, warm) => BL.keepBeneath.risingDust(root, !tall, D, warm); s.rising = { frey: dust(RISING.ring, true), storj: dust(RISING.ring), storjStaff: dust(RISING.staff) }; }

    // The drawbridge, down: its leaf on the hinge, a lantern on each of its four hooks, and the two chains up to the
    // gatehouse, as many links as reach it.
    const leaf = KM.leaf(), deck = createNode({ geometry: leaf.deck, position: { x: 0, y: 0, z: LEAF.hinge } });
    for (const h of leaf.hooks) {
      const node = createNode({ position: { x: h.x, y: h.y, z: h.z }, geometry: hang.frame }), glass = createNode({ geometry: hang.glass, sightHidden: true });
      addChild(node, glass);
      addChild(deck, node);
      lamp(s.lamps, h.x, h.y - 0.4, LEAF.hinge + h.z, LANTERN_REACH, FLAME, false, glass);
    }
    addChild(root, deck);
    {
      const by = leaf.chain.y, bz = LEAF.hinge + leaf.chain.z, dy = 7.15 - by, dz = GATE.front + 0.12 - bz, len = Math.hypot(dy, dz), pitch = Math.atan2(-dy, dz);
      for (const sx of [-1, 1]) for (let k = 0; k < CHAIN_LINKS && k * KM.CHAIN_LINK < len - 0.1; k++) {
        const d = k * KM.CHAIN_LINK;
        addChild(root, createNode({ geometry: KM.chainLink(), position: { x: sx * leaf.chain.x, y: by + dy / len * d, z: bz + dz / len * d }, rotation: { x: pitch, y: 0, z: k % 2 ? Math.PI / 4 : 0 }, sightHidden: true }));
      }
    }

    // Fireflies over the islet's hummocks and the slopes either side of the court.
    if (tall) for (let k = 0; k < FIREFLIES; k++) {
      const a = L.hash2(k, 3) * Math.PI * 2, d = k % 2 ? 10 + L.hash2(k, 5) * 10 : 13 + L.hash2(k, 5) * 12;
      const x = k % 2 ? ISLET.x + Math.cos(a) * d : (k % 4 ? 1 : -1) * d, z = k % 2 ? ISLET.z + Math.sin(a) * d : COURT.z - 6 + Math.sin(a) * 10;
      const node = createNode({ geometry: KM.firefly(), position: { x, y: 1, z }, sightHidden: true });
      addChild(root, node);
      s.flies.push({ node, x, z, phase: L.hash2(k, 17) * 40, lift: Math.max(0, L.heightAt(x, z)) });
    }
    // Crows wheeling round the keep's spires.
    if (tall) for (let k = 0; k < CROWS; k++) {
      const node = createNode({ geometry: KM.crow(1), sightHidden: true, scale: { x: 1.3, y: 1.3, z: 1.3 } });
      addChild(root, node);
      s.crows.push({ node, r: 24 + L.hash2(k, 3) * 22, y: KEEP.roof + 6 + L.hash2(k, 7) * 40, speed: (0.16 + L.hash2(k, 11) * 0.2) * (k % 3 ? 1 : -1), phase: L.hash2(k, 13) * 40, cx: KEEP.x + (L.hash2(k, 21) - 0.5) * 16, cz: KEEP.z + (L.hash2(k, 23) - 0.5) * 16 });
    }
    // The boat, moored where this page last left it: its hull, its oars and the lantern on its bow; and the boats that
    // carry other players over, put away until someone is out on the water.
    const boatRig = (light) => {
      const boat = createNode({ geometry: KM.boat() });
      const oars = [0, 1].map((side) => { const n = createNode({ geometry: KM.oar(side), position: { x: (side ? -1 : 1) * BOAT.oarlock.x, y: BOAT.oarlock.y, z: BOAT.oarlock.z } }); addChild(boat, n); return n; });
      const lantern = createNode({ geometry: hang.frame, position: { x: BOAT.hook.x, y: BOAT.hook.y, z: BOAT.hook.z } }), glass = createNode({ geometry: hang.glass, sightHidden: true });
      addChild(lantern, glass);
      addChild(boat, lantern);
      addChild(root, boat);
      // The fires a red tower's hits leave burning aboard, one for each of the first two.
      const fires = light ? HULL.fires.map(([x, y, z]) => { const n = createNode({ geometry: KM.arrowFlame(), position: { x, y, z }, visible: false, sightHidden: true }); addChild(boat, n); return n; }) : [];
      return { boat, oars, lantern, fires, lamp: light ? lamp(s.lamps, 0, 0, 0, LANTERN_REACH + 2, FLAME, false, glass) : null };
    };
    // A rowboat waiting at every dock but ShipWars' (`BOAT_HOMES`), each a stand that never leaves it: getting in puts out the
    // visitor's own rowboat from there (`s.myBoat`, the last of `s.ferries`, `state` "gone" while they have none), and
    // the stand stays for the next. Their own lies where this page last left it (`world.keepRow`), or where the land's
    // object kept it.
    const rowboat = (at, stand) => {
      const f = { ...boatRig(true), stand, state: "moored", t: 0, x: at.x, y: L.SEA, z: at.z, yaw: at.yaw, stroke: 0, v: 0, w: 0, swing: null, hits: 0, sink: 0, hidden: false,
        seat: { kind: "boat", forward: 0, seatFront: .15, x: 0, y: 0, z: 0, floor: 0, ry: 0, ground: false, sitter: null, walkAt: { x: 0, z: 0 }, lockMovement: false, keepEquipment: true, act: () => boatAct(f) } };
      placeSeat(f);
      return f;
    };
    s.ferries = BOAT_HOMES.map((home) => rowboat(home(), true));
    // Where to stand on the dock to choose a ship: the ships' white ring (`boardMark`) with a ship of light over it (`HOLO`).
    for (const f of s.ferries) {
      // The shipyard's stands at its stair's foot (keep-layout.js `FERRY.shipyard`'s `ring`), away from its rowboat.
      f.ring = f.x === FERRY.shipyard.x && f.z === FERRY.shipyard.z ? FERRY.shipyard.ring : null;
      const d = f.ring || boatSpot(f, HOLO.in), k = f.ring ? HOLO.k : Math.min(HOLO.k, (d.in - HOLO.clear) / BOARD_MARK.r);
      f.mark = { x: d.x, z: d.z, r: BOARD_MARK.r * k, node: boardMark(root, d.x, d.y + 0.06, d.z, k), holo: null };
      f.mark.holo = holoMark(root, d.x, d.y + 0.06, d.z, k / HOLO.k); holoSay(f.mark.holo, "Board");
    }
    s.myBoat = rowboat({ x: 0, z: L.PARKED + 1000, yaw: 0 }, false);
    s.myBoat.state = "gone"; s.myBoat.boat.visible = false;
    s.ferries.push(s.myBoat);
    s.ferry = s.ferries[0];
    restoreRow(s);
    // Who is talked to: Frey, and the shipyard's shipwright (keep-gunnar.js) and armorer: Aras-Son, a white
    // mage who keeps his place (keep-mage.js), in a node of his own that turns him to the quay. Each is clicked by
    // the chest, as a click needs a mesh, and no weapon aims at them.
    s.guards = []; s.gunnar = BL.keepGunnar.create(renderer.kind === "canvas2d");
    s.arasSon = BL.keepMage.create(renderer.kind === "canvas2d", "white", { still: true, size: ARMORER.size }); s.arasSon.place(0, 0, 0);
    s.guards.push({ node: s.frey.node, at: L.FREY, line: 0, marks: null });
    input.add(s.frey.joints.chest, { kind: "keep-guard", who: "frey", weaponType: "none" }, { radius: 3 });
    targets.push(s.frey.joints.chest);
    for (const at of L.GUARDS) {
      const node = at.kind === "shipwright" ? s.gunnar.node : createNode(), hit = at.kind === "shipwright" ? s.gunnar.joints.chest : s.arasSon.joints.torso.children.find((n) => n.geometry);
      if (at.kind === "armorer") addChild(node, s.arasSon.node);
      node.position.x = at.x; node.position.y = at.y || 0; node.position.z = at.z; node.rotation.y = at.yaw;
      addChild(root, node);
      input.add(hit, { kind: "keep-guard", who: at.kind, weaponType: "none" }, { radius: 1.2 });
      targets.push(hit);
      s.guards.push({ node, at, line: 0, marks: null });
    }
    // And the blue mage on Cold Storj's dock, who drifts: his own chest is what is clicked (a click needs a mesh, and
    // it goes with him; no weapon aims at it), and `at` follows him (`storjMageUpdate`).
    { const W = L.STORJ.mage, hit = s.storjMage.joints.torso.children.find((n) => n.geometry);
      input.add(hit, { kind: "keep-guard", who: "bluemage", weaponType: "none" }, { radius: 0.95 }); targets.push(hit);
      s.blueMage = { node: s.storjMage.node, at: { kind: "bluemage", name: "The Blue Mage", x: W.x, y: W.y, z: W.z, talk: 4.6 }, line: 0, marks: null };
      s.guards.push(s.blueMage); }
    buildMarks(s);
    // The sign by the keep's great door naming its levels (keep-halls-models.js `levelSign`).
    addChild(root, createNode({ geometry: BL.keepHallsModels.prop({ k: "levelSign" }), position: { x: L.LEVEL_SIGN.x, y: 0, z: L.LEVEL_SIGN.z }, rotation: { x: 0, y: L.LEVEL_SIGN.yaw, z: 0 } }));
    // Frey's crystal on the small island's far beach, shown while his quest waits on it.
    s.crystal = createNode({ geometry: KM.questCrystal(), position: { x: L.CRYSTAL.x, y: L.terrainTop(L.CRYSTAL.x, L.CRYSTAL.z), z: L.CRYSTAL.z }, visible: false });
    s.crystalY = s.crystal.position.y;
    s.crystal.scale.x = s.crystal.scale.y = s.crystal.scale.z = 1.6;
    addChild(root, s.crystal);
    input.add(s.crystal, { kind: "keep-crystal" }, { radius: 1.2 });
    targets.push(s.crystal);
    // The orange beam that lights up whoever takes it: a beam, an aura and a ring, hidden until then.
    const pickGlow = (geometry) => { const node = createNode({ geometry, visible: false, sightHidden: true }); addChild(root, node); return node; };
    s.pick = { at: -Infinity, beam: pickGlow(KM.glowBeam()), aura: pickGlow(KM.glowDisc()), ring: pickGlow(KM.glowRing()) };
    // And the same beam standing on the rowboat on a first visit, until the visitor gets in.
    s.guide = { beam: pickGlow(KM.glowBeam()), aura: pickGlow(KM.glowDisc()), ring: pickGlow(KM.glowRing()) };
    // And over each quest's next step (`questBeamUpdate`).
    s.questBeams = { slots: [], spots: [] };
    for (let i = 0; i < QUEST_BEAM.max; i++) {
      s.questBeams.slots.push({ beam: pickGlow(KM.glowBeam()), aura: pickGlow(KM.glowDisc()), ring: pickGlow(KM.glowRing()), key: "", at: 0, k: 0 });
      s.questBeams.spots.push({ x: 0, feet: 0, z: 0, key: "" });
    }
    // The fleet (keep-longship.js, keep-galleon.js), each ship at its size, waiting at home, its fires lit.
    const shipRig = (at, i) => {
      const cursed = at.kind === "cursed", side = sideOf(at), plan = cursed ? null : fleetOf(at), m = at.scale, node = cursed ? cursedShip(at) : fleetShip(at, plan, side);
      return { at, node, heel: 0, heelV: 0, boom: -1, boomN: 0, burn: at.hull ? shipFires(node, at, cursed ? CURSED.FIRES : plan.fires) : null, lights: cursed ? shipLights(s, m, CURSED.LIGHTS, CURSE) : shipLights(s, m, plan.lights), vx: 0, vz: 0, ttx: at.x, ttz: at.z, side: at.side || 0, spin: 0, spinT: 0, phase: i * 2.3 };
    };
    s.ships = L.SHIPS.map((at, i) => {
      // BIG BTC's rovers start somewhere at random on the open water.
      if (at.rove) roveSpot(at, null);
      at.x = at.home.x; at.z = at.home.z; at.yaw = at.home.yaw;
      return shipRig(at, i);
    });
    // The visitors' own ships (`launch`), a few of each of the stands' kinds built once and put away far out of
    // the land until one is wanted (`POOL`): this visitor's own, and the nearest of the other players' (`shipsSync`).
    s.stands = s.ships.filter((w) => w.at.stand);
    s.pool = [];
    L.INSTANCES.length = 0;
    for (const stand of s.stands) for (let n = 0; n < POOL[shipClass(stand)]; n++) {
      const at = L.makeInstance(stand.at), w = shipRig(at, s.ships.length);
      w.node.visible = false;
      w.inst = { on: false, own: false, owner: 0, key: "", name: "", stand, row: null, seen: 0 };
      L.INSTANCES.push(at); s.ships.push(w); s.pool.push(w);
    }
    // ShipWars' match ships (`swSync`): rigs of their own, the Fiat ship for one faction (keep-cursed.js) and the
    // galleon under Bitcoin's sail for the other, of a size (keep-layout.js `SHIPWARS.ships`), put away until a match.
    s.swRigs = [];
    for (let f = 0; f < 2; f++) for (let n = 0; n < BL.keepShipWars.FLEET_MAX; n++) {
      const stand = s.stands.find((q) => shipClass(q) === "large"), at = L.makeInstance(stand.at, L.SHIPWARS.ships[f]);
      at.sw = f;
      const w = shipRig(at, s.ships.length);
      w.node.visible = false;
      w.inst = { on: false, own: false, owner: 0, key: "", name: "", stand, row: null, seen: 0 };
      w.sw = { f, s: -1, fx: { shield: 0, fire: 0, sail: 0, reload: 0, ghost: 0, smoke: 0, ram: 0 }, fit: -1, asked: 0, guns: new Map(), crew: [] };
      L.INSTANCES.push(at); s.ships.push(w); s.swRigs.push(w);
    }
    s.mine = null;
    s.escorts = s.ships.filter((w) => w.at.role === "escort");
    buildFleet(s);
    buildShipWars(s);
    s.raiders = s.ships.filter((w) => w.at.role === "raider");
    // The raiders the Keep object runs for everyone (keep-sea-sim.js `SHARED`, the same order), each its index there.
    s.shared = s.raiders.filter((w) => !w.at.quest);
    s.shared.forEach((w, i) => { w.share = i; });
    // Red Sails' three, and which of them this page has sunk while the quest hunts them (`world.keepRedSunk`).
    s.redShips = s.raiders.filter((w) => w.at.quest === "sails");
    if (!Array.isArray(world.keepRedSunk) || quests.stage("sails") !== "hunt") world.keepRedSunk = [];
    s.cannonShips = s.raiders.filter((w) => w.at.quest === "cannon").sort((a, b) => a.at.wave - b.at.wave);
    s.cannon = null;
    s.siegeShips = s.raiders.filter((w) => w.at.quest === "outpost");
    s.siege = null;
    for (const w of s.raiders) w.raid = { C: w.at.kind === "galleon" ? RAID.galleon : w.at.scale < 0.2 ? RAID.small : RAID.large, v: 0, hp: w.at.hull, sink: -1, hunting: false, leg: 1, rip: -1, ripSide: 0, ripT: 0, from: { ship: true }, guns: w.at.guns.map(([a, c, y, size]) => ({ a, c, y, size, side: c > 0 ? 1 : -1, wait: 0 })) };
    s.repair = { w: null, t: 0, knock: 0, mallet: null };
    buildBreath(s); buildWind(s);
    s.dir = 1;
    buildShipyard(s, blaze);
    buildCandles(s);
    buildCannons(s);
    buildTowers(s);
    buildSiegeFires(s);
    buildThor(s);
    buildVolcano(s);
    buildSkyStrike(s);
    s.foes = foeWorld({
      root, input, targets, fx, renderer, camera, audio: () => audio, crew: () => people, leaving: () => leaving, step: L.STEP,
      impact: (x, y, z, size, quiet) => { BURST.x = x; BURST.y = y; BURST.z = z; ballBlast(BURST, size, quiet); },
      // On the volcano's cone, above the terrain's cap, they climb its metre blocks as they would a step.
      walk: (ax, az, bx, bz, feet, r) => (L.walkClear(ax, az, bx, bz, feet, r) || coneClimb(bx, bz, feet, r)) && !L.lavaAt(bx, bz, feet),
      ground: (x, z, feet) => L.supportAt(x, z, feet),
      air: (ax, az, bx, bz, y) => L.flyClear(ax, az, bx, bz, y, 0.1),
      chase: (k, p, feet) => {
        if (k.S.chase === "islet") return L.isletDist(p.x, p.z) > -1.5 || (Math.abs(p.x) < 4.5 && p.z > DOCK.z0 - 1 && p.z < DOCK.z1 + 2);
        // Outpost's courtyard's: whoever walks it within the post's `aggro`, until they leave it.
        if (k.S.chase === "outpost") return L.inCourtyard(p.x, p.z) && Math.abs(feet - k.y) < 4 && (k.hunting || Math.hypot(p.x - k.x, p.z - k.z) < k.S.post.aggro);
        // Outpost's outside its courtyard (`outsideCourtyard`): whoever walks there within the post's `aggro`, until
        // they are its `leash` from it or go into the courtyard or off the island.
        if (k.S.chase === "outward") { const W = k.S.post; return L.outsideCourtyard(p.x, p.z) && Math.abs(feet - k.y) < 4 && Math.hypot(p.x - W.x, p.z - W.z) < W.leash && (k.hunting || Math.hypot(p.x - k.x, p.z - k.z) < W.aggro); }
        // The Skull Ogre's and the Small Spiked Skeletons': whoever is on Cold Storj's bridge or inside its wall.
        if (k.S.chase === "storjbridge") { const W = k.S.post; return (L.inStorjWall(p.x, p.z) || L.onStorjBridge(p.x, p.z)) && Math.abs(feet - k.y) < 6 && Math.hypot(p.x - k.x, p.z - k.z) < W.aggro; }
        // One stood by the debug page's `spawn`: whoever comes within 30 m of it.
        if (k.S.chase === "near") return Math.hypot(p.x - k.x, p.z - k.z) < 30 && Math.abs(feet - k.y) < 6;
        // The wolves': whoever walks the castle island's ground outside its walls and off its bridges.
        if (k.S.chase === "wolf") {
          const W = k.S.prowl;
          if (L.coastDist(p.x, p.z) < 0.5 || L.inWard(p.x, p.z) || L.westAt(p.x, p.z, 1) || Math.abs(feet - k.y) > 4 || Math.hypot(p.x - k.S.post.x, p.z - k.S.post.z) > W.leash) return false;
          return k.hunting || Math.hypot(p.x - k.x, p.z - k.z) < W.aggro;
        }
        // The forest's: once the visitor comes near it follows until they are far from its post or behind the walls.
        // Never onto either bridge or out past its far end to the shipyard or the Armory.
        const S = k.S, open = Math.hypot(p.x - S.post.x, p.z - S.post.z) < FOREST.leash && !L.inWard(p.x, p.z) && !L.westAt(p.x, p.z, 1) && Math.abs(p.x) < -L.WEST_BRIDGE.x1 && feet < L.LOW && Math.abs(feet - k.y) < 4;
        return open && (k.hunting || Math.hypot(p.x - k.x, p.z - k.z) < FOREST.aggro);
      },
      // Down on the dock and the path up from it, and to or from them, along their middle, so none steps off the
      // dock's side onto the sand below it; and in Outpost's courtyard, round the keep in its middle.
      route: (k, tx, tz, out) => {
        if (k.S.chase === "outpost") { L.courtyardRoute(k.x, k.z, tx, tz, out); return; }
        if (k.S.chase !== "islet" || !(k.z < LANE_TOP || tz < LANE_TOP) || Math.abs(tz - k.z) <= 2) return;
        out.x = ISLET.x; out.z = k.z >= LANE_TOP ? LANE_TOP - 1 : k.z + Math.sign(tz - k.z) * 3.5;
      },
      // Struck down: back on the islet before the arch, whole; or on Cold Storj, on its dock.
      down: (cave, k) => {
        const p = cave.root.position;
        // Off whatever they sit in, a ship's helm included; a seat that will not let them stand where it meant is let
        // go of, since they are carried back to the islet anyway.
        if (scene && scene.sail && scene.sail.sail.seat.sitter === cave) helmDropped(scene.sail);
        if (cave.camp.seat) { const st = cave.camp.seat; st.lockMovement = false; if (!people.standPlayer(cave)) { st.sitter = null; cave.camp.seat = null; } }
        // Back where a traveller arrives: before the arch on the islet, or the Citadel's for one who has been before.
        const storj = p.x < L.STORJ.east + 60 && areaOf(p.x, p.z, null) !== "outpost", at = arrivalFor(storj ? "storj-dock" : "islet", 0);
        Object.assign(p, { x: at.x, y: cave.baseY + L.supportAt(at.x, at.z, 4), z: at.z });
        cave.root.rotation.y = at.yaw; cave.hop = 0; cave.hopV = 0;
        s.safe.x = p.x; s.safe.y = p.y - cave.baseY; s.safe.z = p.z; s.wet = 0; s.archX = p.x; s.archZ = p.z;
        health.fill();
        resetBoats(s);
        hud.toast(`${k.S.name} struck you down. You wake ${storj ? "on Cold Storj's dock" : "by the portal"}.`);
      }
    });
    // The dice thrown here (keep-die.js): through a portal, onto Cold Storj's dock or into the Citadel's court.
    s.die = BL.keepDie.create({
      root, fx, camera, renderer, audio: () => audio, crew: () => people, leaving: () => leaving, toast: (text) => hud.toast(text),
      ground: (x, z, feet) => L.supportAt(x, z, feet), air: (ax, az, bx, bz, y) => L.flyClear(ax, az, bx, bz, y, 0.1),
      stands: (x, z, y) => y > L.SEA + 0.1 && !L.lavaAt(x, z, y), deck: (x, z, y) => { const w = deckOf(s, x, z, y); return w ? w.at : null; }, dock: dieDock,
      through: (cave, kind) => {
        const at = dieDock(kind), p = cave.root.position;
        Object.assign(p, { x: at.x, y: cave.baseY + at.y, z: at.z });
        cave.root.rotation.y = at.yaw; cave.hop = 0; cave.hopV = 0;
        s.safe.x = p.x; s.safe.y = at.y; s.safe.z = p.z; s.wet = 0; s.archX = p.x; s.archZ = p.z;
        pilot.navigate({ position: { x: at.x, y: at.y, z: at.z }, yaw: at.yaw - Math.PI, pitch: 0.2, dist: 5.5 });
        s.die.arrive(at.x, at.y, at.z, at.yaw, kind);
      }
    });
    s.first = firstVisit();
    if (!s.first) SKEL_POSTS.forEach((post) => s.foes.add({ ...SKEL, post }));
    // Outpost Island's skeletons, its courtyard's wraiths and the four stronger ones outside it, and Cold Storj's Small
    // Spiked Skeletons and Skull Ogre: the enemies the Keep object runs for everyone (keep-foes-sim.js
    // `posts`, the same order), each its index there (`share`), standing where that says.
    FOES_SIM.posts().forEach((q, i) => s.foes.add({ ...SHARED_SPEC[q.kind], chase: q.chase, lazy: q.lazy, post: q.post, share: i }));
    // And one in the courtyard, at practice.
    // The castle island keeps no skeletons in its forest now (`FOREST.n`).
    s.ferries.forEach((f, i) => { input.add(f.boat, { kind: "keep-ferry", index: i }, { radius: 3 }); targets.push(f.boat); });
    s.others = [];
    if (tall) for (let i = 0; i < OTHER_BOATS; i++) { const o = boatRig(false); o.boat.visible = false; o.key = ""; o.x = 0; o.z = 0; o.yaw = 0; o.v = 0; o.stroke = 0; o.seen = 0; s.others.push(o); }
    buildWakes(s);
    s.order = new Int16Array(s.lamps.length);
    for (let i = 0; i < s.order.length; i++) s.order[i] = i;
    return s;
  };

  // The shipyard at the west bridge's far end (keep-layout.js `SHIPYARD`) and ShipWars at the east bridge's (`ARMORY`):
  // their quays and timber, their dressing, and Old Gunnar's hall and Aras-Son's.
  const buildShipyard = (s, blaze) => {
    const Y = L.SHIPYARD, yard = KM.shipyard(), forge = KM.armoryDock();
    addChild(root, createNode({ geometry: yard.stone }), createNode({ geometry: yard.timber }), createNode({ geometry: forge.stone }), createNode({ geometry: forge.timber }));
    const stand = (p) => {
      const geometry = KM.yardProp(p.k);
      const k = p.scale || 1;
      const node = createNode({ geometry, position: { x: p.x, y: Y.y + (p.up || 0), z: p.z }, rotation: { x: 0, y: p.ry, z: 0 }, scale: { x: k, y: k, z: k } });
      addChild(root, node);
      pieceTargets(p.k, p.x, Y.y + (p.up || 0), p.z, p.ry, k);
      return node;
    };
    const fire = (x, y, z, reach, tint) => {
      const node = createNode({ geometry: blaze, position: { x, y, z }, scale: { x: TORCH, y: TORCH, z: TORCH }, sightHidden: true });
      addChild(root, node);
      s.torches.push({ node, phase: s.torches.length * 1.3 });
      lamp(s.lamps, x, y + 0.6, z, reach, tint);
    };
    for (const p of Y.props) stand(p);
    for (const p of L.ARMORY.props) stand(p);
    s.stalls = [L.STALL, L.ARMS].map((S) => buildStall(s, fire, S));
    buildBanners(s);
  };
  // Old Gunnar's shipwright's hall over the water, or Aras-Son's Armory across the stair's foot (`S`: keep-layout.js `STALL`, `ARMS`; keep-stall.js), its fire bowls lit by `fire`: its walls and its canopy each a
  // node of their own, out of the way of a view backed out through them (`stallUpdate`), and as one plain geometry seen from
  // beyond `STALL_FAR` m. Over each of its `rings` what is sold there turns in light (`holoMark`), its name on a sign behind it, with no ring on the floor; a weapon there as the visitor's own stands at its level (`skinOf`), leaning `HOLO_LEAN` as it turns.
  const HOLO_ARM = { sword: "arm:sword", sword2: "arm:sword2", sword4: "arm:sword4", axe: "arm:axe", wand: "arm:wand", die: "arm:die" }, HOLO_LEAN = 0.7;
  const STALL_FAR = 170, STALL_TURN = -Math.PI / 2;
  const buildStall = (s, fire, S) => {
    const M = BL.keepStall, frame = { position: { x: S.x0, y: S.y, z: S.mz }, rotation: { x: 0, y: STALL_TURN, z: 0 } }, near = renderer.kind !== "canvas2d" ? createNode(frame) : null, far = createNode({ ...frame, geometry: M.far(S.id) }), on = {};
    if (near) {
      for (const name of ["canopy", "back", "left", "right"]) addChild(near, on[name] = createNode());
      for (const p of M.parts(S.id)) addChild(on[p.on] || near, M.part(p));
      addChild(root, near);
    }
    addChild(root, far);
    // A point of its frame, `u` across it and `out` before its front, in the land's.
    for (const [u, y, d, pale] of M.LAMPS) lamp(s.lamps, S.x0 + d, S.y + y, S.mz + u, LANTERN_REACH + 2, pale ? PALE : FLAME);
    for (const [u, y, d] of M.fires(S.id)) fire(S.x0 + d, S.y + y, S.mz + u, LANTERN_REACH, HEARTH);
    const k = S.r / BOARD_MARK.r, rings = S.rings.map((q) => {
      const y = S.y + 0.07, sign = createNode({ geometry: KM.wordSign(q.word, 0.4), position: { x: q.x + S.sign, y: S.y + 0.62, z: q.z }, rotation: { x: 0, y: STALL_TURN, z: 0 } });
      addChild(root, sign);
      input.add(sign, { kind: "keep-station", station: q.id }, { radius: 1.6 });
      targets.push(sign);
      return { at: q, skin: q.arm, holo: holoMark(root, q.x, y, q.z, k / HOLO.k, M.holo(q.id), 1) };
    });
    return { S, near, far, on, rings };
  };
  const stallUpdate = (T, who, feet, t) => {
    const S = T.S, p = camera.position, d = p.x - S.x0, u = p.z - S.mz, away = Math.hypot(d - S.deep / 2, u);
    if (T.near) {
      T.near.visible = away < STALL_FAR; T.far.visible = !T.near.visible;
      const inside = !!who && who.x > S.x0 && who.x < S.x1 && Math.abs(who.z - S.mz) < S.half && feet < S.y + S.eave;
      T.on.canopy.visible = !(inside && p.y > L.stallRoof(p.x, p.z) - 0.5);
      T.on.back.visible = !(inside && d > S.deep - S.wall - 0.3); T.on.left.visible = !(inside && u < S.wall + 0.3 - S.half); T.on.right.visible = !(inside && u > S.half - S.wall - 0.3);
    }
    for (let i = 0; i < T.rings.length; i++) {
      const R = T.rings[i], skin = R.at.arm && skinOf(R.at.arm);
      if (skin && skin !== R.skin) { R.skin = skin; R.holo.ship.geometry = BL.keepStall.holo(HOLO_ARM[skin]); }
      holoTurn(R.holo, away < BOARD_MARK.seen, R.at.x, R.at.z, 0, t + i * 2.3, R.at.arm ? HOLO_LEAN : 0);
    }
  };
  // The standing banners at the top of the islet's path (keep-layout.js `BANNERS`, keep-stall.js `standard`), each cloth a
  // chain of strips stirring in a soft wind: a slow lean out from its pole and a ripple running down it.
  const buildBanners = (s) => {
    const M = BL.keepStall.standard();
    s.banners = L.BANNERS.map((b) => {
      const node = createNode({ geometry: M.pole, position: { x: b.x, y: b.y, z: b.z } }), strips = [];
      let on = node;
      M.strips.forEach((geometry, k) => { const n = createNode({ geometry, position: k ? { x: 0, y: -M.strip, z: 0 } : { x: 0, y: M.top, z: M.out } }); addChild(on, n); strips.push(n); on = n; });
      addChild(root, node);
      return { strips, phase: b.phase };
    });
  };
  const stirBanners = (s, elapsed) => {
    for (let i = 0; i < s.banners.length; i++) {
      const b = s.banners[i], t = elapsed + b.phase, gust = 0.6 + 0.4 * Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1.1);
      for (let k = 0; k < b.strips.length; k++) {
        const n = b.strips[k];
        n.rotation.x = -(k ? 0.02 : 0.05) * gust + 0.04 * gust * Math.sin(t * 1.7 - k * 0.62);
        n.rotation.z = 0.01 * Math.sin(t * 1.1 - k * 0.5 + 0.8);
      }
    }
  };
  // A ship's guns under `gunsNode`, each the black cannon (keep-cannon.js `gun`): seen from off, all of them as one
  // (`gunsFar`, shared by every ship of the class `key`); near the view (`gunsNear` but on canvas 2D; `shipDetailUpdate`),
  // each gun a node of its own, so a gun fired kicks back where it can be seen; and what stays put about them (`base`).
  // `list` is where each stands, [x, y, z, side, size], its carriage's foot, in keep-layout.js `ship.guns`'s order.
  // `node.guns` holds each near node, its place across the hull at rest, its side and its size (none on canvas 2D), and
  // `node.gunKick` each one's kick as it fires (`kickGun`).
  const shipGunNodes = (node, list, key, base, near) => {
    node.gunsNode = createNode(); node.gunsFar = createNode({ geometry: BL.keepCannon.gunsFar(list, key) });
    addChild(node.gunsNode, node.gunsFar);
    if (base) addChild(node.gunsNode, createNode({ geometry: base }));
    node.guns = null;
    if (!near) return;
    node.gunsNear = createNode({ visible: false });
    addChild(node.gunsNode, node.gunsNear);
    node.guns = list.map(([x, y, z, side, size]) => {
      const n = createNode({ geometry: BL.keepCannon.gun(), position: { x, y, z }, rotation: { x: 0, y: side > 0 ? 0 : Math.PI, z: 0 }, scale: { x: size, y: size, z: size } });
      addChild(node.gunsNear, n);
      return { node: n, x, side, size };
    });
    node.gunKick = new Float32Array(list.length); node.gunHot = false;
  };
  // The fleet by class: how each is built (`parts`, or `flat` for canvas 2D, for a side of keep-longship.js `SIDES`), where
  // its lights and fires are, its bowls and guns, what stays by its guns, and where its dragon breathes from, in
  // its own frame, and how big a breath against a great longship's.
  const LONGSHIP = BL.keepLongship, GALLEON = BL.keepGalleon;
  const longshipPlan = (kind, breath) => { const P = LONGSHIP.PLANS[kind]; return { key: kind, parts: (side, near) => LONGSHIP.parts(kind, side, near), flat: (side) => LONGSHIP.flat(kind, side), lights: P.lights, fires: P.fires, bowls: () => LONGSHIP.bowls(kind), guns: () => LONGSHIP.gunsAt(kind), base: () => null, sails: () => LONGSHIP.sails(kind), mouth: LONGSHIP.MOUTH, breath }; };
  const FLEET = { great: longshipPlan("great", 1), small: longshipPlan("small", 0.36), galleon: { ...GALLEON.PLAN, key: "galleon", parts: GALLEON.parts, flat: GALLEON.flat, bowls: GALLEON.bowls, guns: GALLEON.gunsAt, base: GALLEON.lids, sails: GALLEON.sails, mouth: GALLEON.MOUTH, breath: 1.2 },
    // BITCOIN's in ShipWars: the galleon with four guns a side, her other ports shut.
    match: { ...GALLEON.PLAN, key: "match", parts: GALLEON.parts, flat: GALLEON.flat, bowls: GALLEON.bowls, guns: () => GALLEON.gunsAt(L.SHIPWARS.ships[1].ports), base: () => GALLEON.lids(L.SHIPWARS.ships[1].ports), sails: GALLEON.sails, mouth: GALLEON.MOUTH, breath: 1.2 },
    // The Cursed's (`cursedShip`), under a ShipWars faction's crew: no dragon, so no breath of her own.
    cursed: { key: "cursed", sails: () => BL.keepCursed.sails() } };
  const fleetOf = (at) => FLEET[at.kind === "galleon" ? at.sw >= 0 ? "match" : "galleon" : at.kind === "cursed" ? "cursed" : at.scale < 0.2 ? "small" : "great"];
  // Whether a ship handles as a galleon does: ShipWars' (`at.sw`) sail as a great longship whatever their kind, so that
  // neither side has the better ship.
  const heavy = (at) => at.kind === "galleon" && !(at.sw >= 0);
  // Whose colours a ship wears: BIG BTC's red, BITCOIN's orange (`at.sw`, a ShipWars match ship's faction; FIAT sails the
  // Cursed's ship, which has her own), a raider's black, the red sails of Old Gunnar's quest, or the Oogas' own.
  const sideOf = (at) => at.bigBtc ? "red" : at.sw === 1 ? "bitcoin" : at.role === "raider" ? at.quest ? "quest" : "raider" : "own";
  // One of them afloat at its place: as a view from off has her (`coarse`) and, but on canvas 2D, in full for a near one
  // (`fine`, a smaller ship's from nearer by `fineK`; `shipDetailUpdate`), her guns, and a flame in each of her fire bowls
  // (`bowls`, under `flames`; `breathUpdate`).
  const fleetShip = (at, plan, side) => {
    const near = renderer.kind !== "canvas2d", m = at.scale, node = createNode({ position: { x: at.x, y: L.SEA, z: at.z }, rotation: { x: 0, y: at.yaw, z: 0 }, scale: { x: m, y: m, z: m } });
    node.coarse = createNode(); for (const p of near ? plan.parts(side, false) : plan.flat(side)) addChild(node.coarse, LONGSHIP.part(p));
    addChild(node, node.coarse);
    if (near) { node.fine = createNode({ visible: false }); for (const p of plan.parts(side, true)) addChild(node.fine, LONGSHIP.part(p)); addChild(node, node.fine); }
    node.fineK = at.kind === "galleon" ? 1 : clamp(m * 2, 0.4, 1);
    shipGunNodes(node, plan.guns(), plan.key, plan.base(), near); addChild(node, node.gunsNode);
    node.flames = createNode({ visible: false }); addChild(node, node.flames);
    node.bowls = plan.bowls().map(([x, y, z, size]) => { const n = createNode({ geometry: BL.blaze.smooth(), position: { x, y, z }, scale: { x: size, y: size * 1.2, z: size }, sightHidden: true }); n.glow = 1; n.size = size; addChild(node.flames, n); return n; });
    addChild(root, node);
    return node;
  };
  // The Cursed's ship (keep-cursed.js), afloat at her place at her size: her hull, her papered sides and her sails, each at
  // the yaw it is modelled for, her rig and her guns, and her fine detail for a near view. Canvas 2D keeps the far view,
  // her pictures in flat colours.
  const CURSED = BL.keepCursed, CURSE = [0.62, 1.05, 0.5];
  const cursedShip = (at) => {
    const m = at.scale, parts = CURSED.ship(), near = renderer.kind !== "canvas2d", node = createNode({ geometry: parts.hull, position: { x: at.x, y: L.SEA, z: at.z }, rotation: { x: 0, y: at.yaw, z: 0 }, scale: { x: m, y: m, z: m } });
    shipGunNodes(node, parts.gunAt, "cursed", parts.gunLids, near);
    addChild(node, createNode({ geometry: parts.rig }), node.gunsNode);
    const { papers, sails } = near ? parts : CURSED.plain();
    for (const p of [...papers, ...sails]) addChild(node, createNode({ geometry: p.geometry, rotation: { x: 0, y: p.yaw, z: 0 } }));
    if (near) { node.fine = createNode({ geometry: parts.detail, visible: false }); addChild(node, node.fine); }
    addChild(root, node);
    return node;
  };
  // The dragons of friendly ships breathe fire, for show and no harm to anyone, and no enemy's does, so a jet is never an
  // attack: one `time` s long every `every` s, and whenever she fires her guns if it has drawn breath since (`rest`), on
  // every page that sees her fire. The jets are drawn from one pool of `n` glows shared by every ship, let go a `gap` apart
  // from between the jaws at `speed` m/s (all by her class's `breath`), and throw sparks; seen no further than `seen` m.
  // Every ship's bowls flicker within `bowls` m, and past it burn as they are built.
  const BREATH = { time: 1.7, every: [8, 14], rest: 3.5, n: 128, gap: 0.028, speed: 24, life: 1.15, seen: 220, bowls: 110 };
  const buildBreath = (s) => {
    s.breaths = s.ships.filter((w) => w.at.role !== "raider" && w.at.kind !== "cursed"); s.breath = [];
    for (const w of s.breaths) w.breath = { t: -1, next: between(BREATH.every), rest: 0, gap: 0, due: false };
    for (let i = 0; i < BREATH.n; i++) { const n = createNode({ geometry: KM.fireGlow(), visible: false, sightHidden: true }); addChild(root, n); s.breath.push({ n, t: -1, life: 1, size: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }); }
    s.breathAt = 0;
  };
  // The wind on a ship's sails while she is under full sail or at ramming speed (`SHIP_ACTS`), or has ShipWars' sail shard:
  // a few faint strands drifting out over both faces of every sail and off its edges. `rigs` ships at once, `n` wisps to each, all
  // made at the start; a wisp is `size` of its sail's half breadth long and lives `life` s. Another player's ship tells
  // no more than where she is, so hers is raised by her pace, `fast` times what her class sails at.
  const WIND = { rigs: 4, n: 18, size: 1.15, bright: 0.42, life: [1.7, 2.8], rise: 1.2, fall: 1.4, fast: 1.3, seen: 260, match: 480 }, WIND_A = [0, 0, 0], WIND_B = [0, 0, 0];
  const windSails = BL.models.scopedMap();
  const buildWind = (s) => {
    s.wind = Array.from({ length: WIND.rigs }, () => {
      const g = createNode({ visible: false }), puffs = Array.from({ length: WIND.n }, (_, i) => { const n = createNode({ geometry: KM.windWisp(i % 3), visible: false, sightHidden: true }); addChild(g, n); return { n, wait: 0, t: -1, life: 1, sail: 0, f: 0, v: 0, dir: 1, face: 1, size: 1, way: 0 }; });
      addChild(root, g);
      return { g, puffs, w: null, sails: null, level: 0, on: false };
    });
  };
  const windOn = (s, w, dt) => {
    const S = w.sail, g = w.at, dx = g.x - (w.windX ?? g.x), dz = g.z - (w.windZ ?? g.z);
    w.windX = g.x; w.windZ = g.z;
    if (w.inst && !w.inst.on || S.sink >= 0) { w.windV = 0; return false; }
    if (dt > 0) { w.windV = (w.windV || 0) + (Math.min(60, Math.hypot(dx, dz) / dt) - (w.windV || 0)) * Math.min(1, dt * 3); }
    return S.acts[0].on > 0 || S.acts[3].on > 0 || !!w.sw && (w.sw.fx.sail > 0 || w.sw.fx.ram > 0) || !!w.inst && !w.sw && w !== s.sail && w.windV > S.C.speed * WIND.fast;
  };
  const windUpdate = (s, dt) => {
    for (let i = 0; i < s.fleet.length; i++) {
      const w = s.fleet[i], on = windOn(s, w, dt);
      if (w.wind) { w.wind.on = on; continue; }
      if (!on || Math.hypot(w.at.x - camera.position.x, w.at.z - camera.position.z) > (w.sw ? WIND.match : WIND.seen)) continue;
      for (let k = 0; k < s.wind.length; k++) {
        const R = s.wind[k], F = fleetOf(w.at);
        if (R.w) continue;
        if (!windSails.has(F.key)) windSails.set(F.key, F.sails());
        R.w = w; w.wind = R; R.sails = windSails.get(F.key); R.level = 0; R.on = true;
        for (let q = 0; q < R.puffs.length; q++) { R.puffs[q].t = -1; R.puffs[q].wait = Math.random() * 0.9; }
        break;
      }
    }
    for (let k = 0; k < s.wind.length; k++) {
      const R = s.wind[k], w = R.w;
      if (!w) continue;
      R.level = clamp(R.level + (R.on ? WIND.rise : -WIND.fall) * dt, 0, 1);
      if (!R.on && R.level === 0) { R.w = w.wind = null; R.g.visible = false; continue; }
      const N = w.node, g = R.g;
      g.visible = N.visible;
      g.position.x = N.position.x; g.position.y = N.position.y; g.position.z = N.position.z;
      g.rotation.x = N.rotation.x; g.rotation.y = N.rotation.y; g.rotation.z = N.rotation.z;
      g.scale.x = N.scale.x; g.scale.y = N.scale.y; g.scale.z = N.scale.z;
      for (let i = 0; i < R.puffs.length; i++) {
        const p = R.puffs[i], n = p.n;
        if (p.t < 0) {
          if (!R.on || (p.wait -= dt) > 0) { n.visible = false; continue; }
          p.t = 0; p.life = between(WIND.life); p.sail = i % R.sails.length; p.dir = Math.random() < 0.5 ? -1 : 1; p.face = Math.random() < 0.6 ? -1 : 1;
          p.f = 0.5 + p.dir * Math.random() * 0.24; p.v = 0.08 + Math.random() * 0.8; p.size = 0.7 + Math.random() * 0.6; p.way = 0.3 + Math.random() * 0.25;
        }
        p.t += dt;
        const u = p.t / p.life;
        if (u >= 1) { p.t = -1; p.wait = Math.random() * 0.9; n.visible = false; continue; }
        const S = R.sails[p.sail], f = p.f + p.dir * p.way * u * (0.7 + 0.6 * u), v = p.v - 0.05 * u;
        S.at(f, v, WIND_A); S.at(f + 0.04 * p.dir, v, WIND_B);
        const dx = WIND_B[0] - WIND_A[0], dy = WIND_B[1] - WIND_A[1], dz = WIND_B[2] - WIND_A[2], x = WIND_A[0], z = WIND_A[2] + p.face * 0.045 * S.half, cs = Math.cos(S.yaw), sn = Math.sin(S.yaw), size = p.size * WIND.size * S.half / KM.WISP;
        n.visible = true;
        n.position.x = x * cs + z * sn; n.position.y = WIND_A[1]; n.position.z = S.z + z * cs - x * sn;
        n.rotation.y = S.yaw + Math.atan2(-dz, dx); n.rotation.z = Math.atan2(dy, Math.hypot(dx, dz)) + 0.1;
        n.scale.x = size * (0.75 + 0.5 * u); n.scale.y = size;
        n.smokeOpacity = R.level * WIND.bright * Math.sin(Math.PI * u);
      }
    }
  };
  const breathUpdate = (s, dt, elapsed) => {
    for (let i = 0; i < s.ships.length; i++) {
      const w = s.ships[i], node = w.node;
      if (!node.flames) continue;
      const dx = node.position.x - camera.position.x, dz = node.position.z - camera.position.z, lit = !(w.inst && !w.inst.on) && dx * dx + dz * dz < BREATH.bowls * BREATH.bowls;
      node.flames.visible = lit;
      if (lit) for (let k = 0; k < node.bowls.length; k++) { const n = node.bowls[k], q = n.size * (1 + BL.blaze.flare(elapsed, k * 1.9 + i)); n.scale.x = n.scale.z = q; n.scale.y = q * (1.2 + Math.sin(elapsed * 7 + k) * 0.1); }
    }
    for (let i = 0; i < s.breaths.length; i++) {
      const w = s.breaths[i], B = w.breath, g = w.at, node = w.node, F = fleetOf(g), size = F.breath;
      if (w.inst && !w.inst.on || w.sail && w.sail.sink >= 0) { B.t = -1; B.due = false; continue; }
      B.rest += dt;
      if (B.t < 0 && ((B.next -= dt) <= 0 || B.due && B.rest >= BREATH.rest)) { B.t = 0; B.rest = 0; B.next = between(BREATH.every); }
      B.due = false;
      const dx = node.position.x - camera.position.x, dz = node.position.z - camera.position.z, seen = dx * dx + dz * dz < BREATH.seen * BREATH.seen;
      const lamp = w.lights[0];
      lamp.level = lamp.want = B.t >= 0 ? 1.9 + Math.sin(elapsed * 31) * 0.3 : 0.75;
      if (B.t < 0) continue;
      B.t += dt;
      if (B.t >= BREATH.time) { B.t = -1; continue; }
      if (!seen) continue;
      const sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), m = g.scale, force = Math.min(1, B.t * 5) * Math.min(1, (BREATH.time - B.t) * 3);
      for (B.gap += dt; B.gap >= BREATH.gap; B.gap -= BREATH.gap) {
        const b = s.breath[s.breathAt]; s.breathAt = (s.breathAt + 1) % BREATH.n;
        const side = (Math.random() - 0.5) * 0.16, v = BREATH.speed * size * force * (0.85 + Math.random() * 0.3), at = F.mouth.z * m;
        b.t = 0; b.life = BREATH.life * (0.7 + Math.random() * 0.5); b.size = (0.7 + Math.random() * 0.5) * size;
        b.x = node.position.x + sn * at; b.y = node.position.y + F.mouth.y * m; b.z = node.position.z + cs * at;
        b.vx = (sn + cs * side) * v + w.vx; b.vy = v * (-0.13 + (Math.random() - 0.5) * 0.14); b.vz = (cs - sn * side) * v + w.vz;
        if (Math.random() < 0.5) fx.spawnParticle(FIRE_BITS[(Math.random() * FIRE_BITS.length) | 0], b.x, b.y, b.z, b.vx * 0.9 + (Math.random() - 0.5) * 2, b.vy + 1 + Math.random() * 2, b.vz * 0.9 + (Math.random() - 0.5) * 2, 0.8 + Math.random() * 0.8, 3, 6, -100);
      }
    }
    for (let i = 0; i < s.breath.length; i++) {
      const b = s.breath[i], n = b.n;
      if (b.t < 0) continue;
      b.t += dt;
      const k = b.t / b.life;
      if (k >= 1) { b.t = -1; n.visible = false; continue; }
      // It slows and rolls up as it spreads.
      const drag = 1 - 1.5 * dt; b.vx *= drag; b.vz *= drag; b.vy = b.vy * drag + 5.5 * k * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      n.visible = true; n.position.x = b.x; n.position.y = b.y; n.position.z = b.z; n.scale.x = n.scale.y = b.size * (1 + 3.6 * k); n.smokeOpacity = 0.95 * (1 - k) * (1 - k * k); faceView(n);
    }
  };
  // A ship's fine detail shows within `near` m of the view and goes again past `far` (less for a smaller ship, by
  // its `fineK`), looked at `every` s apart.
  const SHIP_DETAIL = { near: 100, far: 120, every: 0.25 };
  let detailWait = 0;
  const shipDetailUpdate = (s, dt) => {
    if ((detailWait -= dt) > 0) return;
    detailWait = SHIP_DETAIL.every;
    const cx = camera.position.x, cz = camera.position.z;
    for (let i = 0; i < s.ships.length; i++) {
      const n = s.ships[i].node, F = n.fine;
      if (!F) continue;
      const dx = n.position.x - cx, dz = n.position.z - cz, reach = (F.visible ? SHIP_DETAIL.far : SHIP_DETAIL.near) * (n.fineK || 1), on = dx * dx + dz * dz < reach * reach;
      if (on === F.visible) continue;
      F.visible = on; if (n.coarse) n.coarse.visible = !on;
      if (n.gunsNear) { n.gunsNear.visible = on; n.gunsFar.visible = !on; }
    }
  };
  // What burns on a ship that has taken hits (`shipFires`, `burnUpdate`): from `FIRE.hull` of its hull gone
  // its hull burns in several places; past `FIRE.sails` its sails burn too. Each fire is a flame of the
  // torches' own, in the ship's frame, `size` across on the galleon (less on a smaller ship).
  const FIRE = { hull: 0.3, sails: 0.6, size: 2.6, spread: [4, 6, 4, 5] };
  const SMOKE_BITS = ["#141416", "#1d1c1f", "#26252a"].map((c) => BL.models.particleGeometry(c, 0.55, 0));
  const shipFires = (node, at, base) => {
    const big = at.kind === "galleon", cursed = at.kind === "cursed", m = at.scale, G = cursed ? L.CURSED : L.GALLEON, deck = (big || cursed ? G.deck : L.LONGSHIP.deck) * at.scale, size = FIRE.size * (big || cursed ? 1.2 : clamp(at.scale * 2.2, 0.34, 0.8)), blaze = BL.blaze.smooth();
    const half = (a) => L.shipHalf(at, a), B = at.bow;
    // On the hull: about the deck fore, aft and amidships. On the sails: up each mast's canvas.
    const hull = [[0.3 * B, 0.35 * half(0.3 * B), deck], [-0.28 * B, -0.4 * half(-0.28 * B), deck], [0.58 * B, 0, big || cursed ? G.fore.top * m : deck], [-0.5 * B, 0.3 * half(-0.5 * B), big || cursed ? G.quarter.top * m : deck], [0.05 * B, -0.45 * half(0), deck]];
    // An enemy's sails burn three times over: each fire with two more spread across its canvas (`FIRE.spread`).
    const dc = big || cursed ? FIRE.spread[0] : FIRE.spread[1], dy = big || cursed ? FIRE.spread[2] : FIRE.spread[3];
    const spots = at.role === "raider" ? base.flatMap(([a, c, y]) => [[a, c, y], [a, c + dc, y - dy], [a, c - dc, y + dy]]) : base;
    const sails = spots.map(([a, c, y]) => [a * at.scale, c * at.scale, y * at.scale]);
    const light = (list, k) => list.map(([a, c, y], i) => { const n = createNode({ geometry: blaze, position: { x: c / m, y: y / m, z: a / m }, visible: false, sightHidden: true }); addChild(node, n); return { n, base: size * k / m, phase: i * 1.7 + a }; });
    return { hull: light(hull, 1), sails: light(sails, 1.5) };
  };
  // How much of a ship's hull is gone (0 whole to 1), for a ship that can be hurt.
  const hurtOf = (w) => w.sail ? 1 - w.sail.hp / w.at.hull : w.raid ? 1 - w.raid.hp / w.at.hull : 0;
  const burnUpdate = (s, elapsed) => {
    for (let i = 0; i < s.ships.length; i++) {
      const w = s.ships[i], F = w.burn;
      if (!F || w.inst && !w.inst.on) continue;
      const gone = w.raid && w.raid.sink >= 0 || w.sail && w.sail.sink >= 0, d = gone ? 0 : hurtOf(w), onHull = d >= FIRE.hull, onSails = d > FIRE.sails;
      for (let k = 0; k < F.hull.length; k++) { const f = F.hull[k]; f.n.visible = onHull; if (onHull) { const z = f.base * (1 + BL.blaze.flare(elapsed, f.phase)); f.n.scale.x = f.n.scale.z = z; f.n.scale.y = z * (1.05 + Math.sin(elapsed * 7 + f.phase) * 0.06); f.n.glow = 1; } }
      for (let k = 0; k < F.sails.length; k++) { const f = F.sails[k]; f.n.visible = onSails; if (onSails) { const z = f.base * (1 + BL.blaze.flare(elapsed, f.phase)); f.n.scale.x = f.n.scale.z = z; f.n.scale.y = z * (1.1 + Math.sin(elapsed * 6 + f.phase) * 0.08); f.n.glow = 1; } }
    }
  };
  // A ship going down blows up: great bursts along her hull one after another (`SINK_BOOM`: when each goes off after
  // she starts to sink, how far along her it is and how big, a galleon's; a smaller ship's are smaller), each the
  // cannons' own burst with more fire thrown up out of it.
  // Half again as big as they were, with two more late ones; each also throws up a column of water, splinters of her
  // timbers and a second roll of smoke, and shakes the view of whoever is near.
  const SINK_BOOM = [[0, 0, 4.2], [0.3, 0.45, 3], [0.7, -0.45, 3], [1.2, 0.12, 3.75], [1.8, -0.2, 2.7], [2.3, 0.3, 3.2], [2.8, -0.05, 4]];
  const BOOM_SIZE = { bow: 25, at: 0.68, grow: 1.5, least: 0.18, most: 1.4 };
  const sinkBooms = (w, dt) => {
    // How big her bursts are by her size: a great longship's as they were, a smaller ship's far less and the
    // galleon's more, growing faster than her length (`BOOM_SIZE`).
    const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), k = clamp(BOOM_SIZE.at * Math.pow(g.bow / BOOM_SIZE.bow, BOOM_SIZE.grow), BOOM_SIZE.least, BOOM_SIZE.most);
    w.boom += dt;
    while (w.boomN < SINK_BOOM.length && w.boom >= SINK_BOOM[w.boomN][0]) {
      const [, along, size] = SINK_BOOM[w.boomN++], a = along * g.bow, c = (Math.random() - 0.5) * g.beam;
      BOMB_AT.x = g.x + sn * a + cs * c; BOMB_AT.z = g.z + cs * a - sn * c; BOMB_AT.y = Math.max(L.SEA + 0.3, w.node.position.y + g.helm.y * 0.6);
      ballBlast(BOMB_AT, size * k);
      for (let i = 0, n = Math.round(22 * k); i < n; i++) { const d = Math.random() * Math.PI * 2, sp = (1 + Math.random() * 5) * k; fx.spawnParticle(WATER_BITS[i % WATER_BITS.length], BOMB_AT.x, L.SEA + 0.2, BOMB_AT.z, Math.cos(d) * sp, (10 + Math.random() * 14) * k, Math.sin(d) * sp, 1.2 + Math.random() * 0.8, 10, 4, -100); }
      for (let i = 0, n = Math.round(16 * k), R = KM.smash().rocks; i < n; i++) { const d = Math.random() * Math.PI * 2, sp = (4 + Math.random() * 10) * k; fx.spawnParticle(R[i % R.length], BOMB_AT.x, BOMB_AT.y + 0.6, BOMB_AT.z, Math.cos(d) * sp, (6 + Math.random() * 10) * k, Math.sin(d) * sp, 1.6 + Math.random() * 1.2, 9, 14, L.SEA - 0.5); }
      for (let i = 0; i < 6; i++) { const p = fx.spawnParticle(SMOKE_BITS[i % SMOKE_BITS.length], BOMB_AT.x + (Math.random() - 0.5) * 6 * k, BOMB_AT.y + 3, BOMB_AT.z + (Math.random() - 0.5) * 6 * k, (Math.random() - 0.5) * 2.5, 4 + Math.random() * 3, (Math.random() - 0.5) * 2.5, 3.2 + Math.random() * 1.6, 3.4, -0.6, -100); if (p) p.smoke = true; }
      if (scene && Math.hypot(camera.position.x - BOMB_AT.x, camera.position.z - BOMB_AT.z) < 140) scene.foes.rumble(0.5 * k);
      for (let i = 0, n = Math.round(39 * k); i < n; i++) { const d = Math.random() * Math.PI * 2, sp = (3 + Math.random() * 9) * k; fx.spawnParticle(FIRE_BITS[i % FIRE_BITS.length], BOMB_AT.x, BOMB_AT.y + 0.5, BOMB_AT.z, Math.cos(d) * sp, (9 + Math.random() * 12) * k, Math.sin(d) * sp, 0.9 + Math.random() * 0.8, 10, 10, -100); }
      for (let i = 0; i < 6; i++) { const p = fx.spawnParticle(SMOKE_BITS[i % SMOKE_BITS.length], BOMB_AT.x + (Math.random() - 0.5) * 3 * k, BOMB_AT.y + 1, BOMB_AT.z + (Math.random() - 0.5) * 3 * k, (Math.random() - 0.5) * 1.5, 2.5 + Math.random() * 2.5, (Math.random() - 0.5) * 1.5, 2.6 + Math.random() * 1.6, 2.4, -0.6, -100); if (p) p.smoke = true; }
    }
    if (w.boomN >= SINK_BOOM.length) { w.boom = -1; w.boomN = 0; }
  };
  // A ball bursting on a ship rolls it away from the blow, and it comes back upright (`w.heel`, `HEEL`: the kick, in
  // radians a second for the galleon and more for a lighter ship, and the spring and damping that right it).
  const HEEL = { kick: 0.9, spring: 26, damp: 5 };
  // A ship turning under way leans out of the turn (`w.lean`, radians): `most` at her class's full turn (`turn`, radians
  // a second) and full way (`way`, m/s), a lighter ship further; eased in over about 1 / `ease` s. Read off how her
  // drawn heading and place change, so another player's ship or a match's leans just as the one sailed here does.
  const LEAN = { galleon: { most: 0.06, turn: 0.3 }, large: { most: 0.08, turn: 0.45 }, small: { most: 0.1, turn: 0.72 }, way: 9, ease: 3 };
  // A ship's gun fired runs back inboard on its carriage and out again (`RECOIL`: how far, in the gun's own size, and
  // how long it takes to run out), every page that shows her: her own guns from where they fire (`kickGun`), another
  // ship's from where its ball leaves (`kickNear`, the gun whose muzzle lies within `reach` m of it).
  const RECOIL = { back: 0.8, time: 0.7, reach: 3 };
  const kickGun = (w, i) => { const n = w.node; if (!n.guns || i < 0 || i >= n.guns.length) return; n.gunKick[i] = 1; n.gunHot = true; if (w.breath) w.breath.due = true; };
  const kickNear = (s, x, z) => {
    let best = RECOIL.reach, bw = null, bi = -1;
    for (let k = 0; k < s.ships.length; k++) {
      const w = s.ships[k], g = w.at, guns = g.guns;
      if (!w.node.guns || !w.node.visible || Math.abs(x - g.x) > g.bow + 8 || Math.abs(z - g.z) > g.bow + 8) continue;
      const sn = Math.sin(g.yaw), cs = Math.cos(g.yaw);
      for (let i = 0; i < guns.length; i++) {
        const q = guns[i], c = q[1] + Math.sign(q[1]) * KM.CANNON.muzzle * q[3], d = Math.hypot(x - g.x - sn * q[0] - cs * c, z - g.z - cs * q[0] + sn * c);
        if (d < best) { best = d; bw = w; bi = i; }
      }
    }
    if (bw) kickGun(bw, bi);
  };
  const gunKickUpdate = (n, dt) => {
    let hot = false;
    for (let i = 0; i < n.guns.length; i++) {
      let k = n.gunKick[i];
      if (k <= 0) continue;
      n.gunKick[i] = k = Math.max(0, k - dt / RECOIL.time);
      const G = n.guns[i], x = G.x - G.side * RECOIL.back * G.size * k * k;
      G.node.position.x = x;
      if (k > 0) hot = true;
    }
    n.gunHot = hot;
  };
  // A cannon's smoke: a ring of white puffs blown out of its muzzle at (x, y, z), square to the ball's flight (vx, vy,
  // vz), spreading as it goes on ahead and thinning away; `size` the gun's, as `ship.guns` gives it.
  const GUN_SMOKE = ["#e4e0d8", "#cdc8bf", "#b5b0a7"].map((c) => BL.models.particleGeometry(c, 0.5, 0));
  const SMOKE_RING = { n: 8, r: 0.3, out: 2.4, ahead: 2.2, life: 1.4 };
  const smokeRing = (x, y, z, vx, vy, vz, size = 1) => {
    const l = Math.hypot(vx, vy, vz) || 1, dx = vx / l, dy = vy / l, dz = vz / l, ul = Math.hypot(dx, dz) || 1, ux = dz / ul, uz = -dx / ul;
    // Across the barrel, level (u), and square to it and the barrel both (v = d × u).
    const vx1 = dy * uz, vy1 = dz * ux - dx * uz, vz1 = -dy * ux, R = SMOKE_RING.r * size;
    for (let i = 0; i < SMOKE_RING.n; i++) {
      const a = (i + Math.random() * 0.3) / SMOKE_RING.n * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), ox = c * ux + sn * vx1, oy = sn * vy1, oz = c * uz + sn * vz1, sp = SMOKE_RING.out * (0.85 + Math.random() * 0.3);
      const p = fx.spawnParticle(GUN_SMOKE[i % GUN_SMOKE.length], x + ox * R, y + oy * R, z + oz * R, ox * sp + dx * SMOKE_RING.ahead, oy * sp * 0.5 + dy * SMOKE_RING.ahead, oz * sp + dz * SMOKE_RING.ahead, SMOKE_RING.life * (0.85 + Math.random() * 0.3), 1.5);
      if (p) p.smoke = true;
    }
  };
  const heelShip = (w, x, z) => {
    const g = w.at, across = (x - g.x) * Math.cos(g.yaw) - (z - g.z) * Math.sin(g.yaw);
    w.heelV += (across >= 0 ? 1 : -1) * HEEL.kick * (heavy(g) ? 1 : g.scale < 0.2 ? 2.2 : 1.5);
  };
  // The land's health: ten hit points a visitor, kept on `world.keepHealth` across the yard and the halls, shown as a
  // circle filled like a pie as far as they go, with the count in it, in the left column (`#keep-health`, written only
  // on a change) and sent to the room as the driven
  // Ooga's health, which other pages draw under its name. At none the yard stands the visitor back on the islet, whole.
  const HEALTH = 10, REGEN = 15, TIP_FLOOR = 128;
  // The land's bananas, its own and nothing to do with the island's: none to begin with, kept with what has been
  // bought of the merchant in localStorage `ooga-keep-shop` (checked on load), and shown under the health.
  // Each weapon also has a level, 1 to `LEVEL_MAX`, raised at the same stall (`upgrade`).
  const PURSE_KEY = "ooga-keep-shop", PURSE_MAX = 1e9, WARE_IDS = ["sword", "wand", "axe", "die", "cdie"], LEVELLED = ["sword", "axe", "wand"], LEVEL_MAX = 3;
  // The wares that are dice and no weapon, with a button of their own (`arms`).
  const DICE_IDS = ["die", "cdie"], isDie = (id) => DICE_IDS.includes(id);
  // Weapons the land no longer has (the staff): a saved purse lets go of them as it is read (`retire`), as
  // worker/src/keep-progress.js `purseOf` does.
  const RETIRED = ["staff"];
  const retire = (raw) => {
    if (!raw || typeof raw !== "object") return raw;
    const out = { ...raw }, kept = ([id]) => !RETIRED.includes(id);
    if (Array.isArray(raw.owned)) out.owned = raw.owned.filter((id) => !RETIRED.includes(id));
    if (RETIRED.includes(raw.active)) out.active = null;
    for (const field of ["levels", "use"]) if (raw[field] && typeof raw[field] === "object") out[field] = Object.fromEntries(Object.entries(raw[field]).filter(kept));
    return out;
  };
  // The purse's save version (`v`). A save before 2 held the dagger and four levels: it is read as one with the sword
  // in the dagger's place (Frey's Crystal's reward since) and its levels on the three (old 3 is gone, old 4 is the new 3).
  // worker/src/keep-progress.js `purseOf` reads the account's saved copy the same way.
  const PURSE_V = 2, OLD_LEVEL = [0, 1, 2, 2, 3];
  const purseNow = (saved) => {
    const raw = retire(saved);
    if (!raw || typeof raw !== "object" || raw.v === PURSE_V) return raw;
    const out = { ...raw, v: PURSE_V };
    if (Array.isArray(raw.owned)) {
      out.owned = raw.owned.map((id) => id === "dagger" ? "sword" : id).filter((id, i, a) => a.indexOf(id) === i);
      if (raw.active === "dagger") out.active = "sword";
    }
    for (const field of ["levels", "use"]) {
      const v = raw[field];
      if (!v || typeof v !== "object") continue;
      out[field] = {};
      for (const id of Object.keys(v)) out[field][id] = Number.isInteger(v[id]) && v[id] >= 1 && v[id] <= 4 ? OLD_LEVEL[v[id]] : v[id];
    }
    return out;
  };
  // For now every levelled weapon is at its highest level, whatever has been bought, and nothing a player level opens
  // is held back (`FREE_PLAY`): the levels kept, their prices, upgrades and moves all stand as they are, and experience,
  // mastery and ship levels are earned and shown all the same, so turning it off sends everyone back to build up from
  // level 1 under the level gates (keep-progress.js). `keepgates=1` on a debug page turns the gates on for a try.
  const FREE_PLAY = true;
  const GATES = !FREE_PLAY || (() => { const q = new URLSearchParams(location.search); return q.get("debug") === "1" && q.get("keepgates") === "1"; })();
  const ALL_LEVELS = !GATES;
  // A change to what an account keeps (the purse, the quests, the progress) is written to its saved copy (`sync`).
  let keepDirty = () => {};
  // `keeptest=1` on a debug page: the purse never holds fewer than `TEST_BANANAS`, and the merchant's menu offers to
  // take a weapon back down a level, for trying the upgrades over.
  const TEST = (() => { const q = new URLSearchParams(location.search); return q.get("debug") === "1" && q.get("keeptest") === "1"; })(), TEST_BANANAS = 10000;
  // On a debug page anything at the shipwright may be bought (`DEBUG_BUY`): its ship and player levels waived and no
  // bananas asked (`debugGate`, over keep-progress.js's answers), and every class's upgrades on offer, sailed or not.
  const DEBUG_BUY = new URLSearchParams(location.search).get("debug") === "1";
  // `weapons=1` on a debug page: every weapon owned and at its highest level for the page, its purse's saved copy (and
  // the account's) left as it was, so taking the flag off gives back what was really bought.
  const WEAPONS = DEBUG_BUY && new URLSearchParams(location.search).get("weapons") === "1";
  const debugGate = (g) => DEBUG_BUY && g ? { ...g, ok: true, price: 0 } : g;
  const purse = (() => {
    let save = null, count = null;
    const load = () => {
      const out = { v: PURSE_V, bananas: 0, owned: [], active: null, levels: {}, use: {} };
      try {
        const raw = purseNow(JSON.parse(localStorage.getItem(PURSE_KEY) || "null"));
        if (raw && Number.isInteger(raw.bananas) && raw.bananas >= 0 && raw.bananas <= PURSE_MAX) out.bananas = raw.bananas;
        if (raw && Array.isArray(raw.owned)) for (const id of WARE_IDS) if (raw.owned.includes(id)) out.owned.push(id);
        if (raw && out.owned.includes(raw.active)) out.active = raw.active;
        if (raw && raw.levels && typeof raw.levels === "object") for (const id of LEVELLED) { const n = raw.levels[id]; if (out.owned.includes(id) && Number.isInteger(n) && n > 1 && n <= LEVEL_MAX) out.levels[id] = n; }
        // The level each is used at, where a lower one than its top was chosen.
        if (raw && raw.use && typeof raw.use === "object") for (const id of LEVELLED) { const n = raw.use[id], top = ALL_LEVELS ? LEVEL_MAX : out.levels[id] || 1; if (out.owned.includes(id) && Number.isInteger(n) && n >= 1 && n < top) out.use[id] = n; }
      } catch { /* A browser without storage keeps them for the page. */ }
      if (TEST) out.bananas = Math.max(out.bananas, TEST_BANANAS);
      return out;
    };
    const state = () => save || (save = load());
    const store = () => { try { localStorage.setItem(PURSE_KEY, JSON.stringify(save)); } catch { /* as above */ } keepDirty(false); };
    const topOf = (id) => (ALL_LEVELS || WEAPONS) && LEVELLED.includes(id) ? LEVEL_MAX : state().levels[id] || 1;
    const levelOf = (id) => { const top = topOf(id), n = state().use[id]; return n && n < top ? n : top; };
    const draw = () => { if (count) { count.textContent = BL.game.formatLarge(state().bananas); document.getElementById("keep-bananas").setAttribute("aria-label", `${state().bananas} bananas`); } };
    return {
      show() { const box = document.getElementById("keep-bananas"); count = document.getElementById("keep-bananas-count"); draw(); },
      get bananas() { return state().bananas; },
      // Where the stash is on the screen, for a banana flying in; and a bump as one lands.
      target() { const box = count && count.parentNode.getBoundingClientRect(); return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : { x: innerWidth / 2, y: innerHeight - 30 }; },
      pulse() { const box = count && count.parentNode; if (box) { box.removeAttribute("data-pulse"); void box.offsetWidth; box.dataset.pulse = "1"; } },
      owns: (id) => WEAPONS ? WARE_IDS.includes(id) : state().owned.includes(id),
      get owned() { return WEAPONS ? WARE_IDS : state().owned; },
      get active() { return state().active || (WEAPONS ? WARE_IDS[0] : null); },
      setActive(id) { if (!(WEAPONS ? WARE_IDS : state().owned).includes(id)) return false; state().active = id; store(); return true; },
      add(n) { state().bananas = Math.min(PURSE_MAX, state().bananas + Math.max(0, Math.floor(n))); store(); draw(); },
      // Spends `n` bananas: true when there were enough.
      spend(n) { const st = state(); if (st.bananas < n) return false; st.bananas -= n; store(); draw(); return true; },
      // What it keeps, for the account's saved copy, and that copy taken in its place (checked on load as ever).
      snapshot: () => state(),
      replace(raw) { try { localStorage.setItem(PURSE_KEY, JSON.stringify(raw)); } catch { /* as above */ } save = null; draw(); },
      // Takes `id` back (a quest reset on a debug page): what is in hand falls to the last weapon owned, never a die, or none.
      forget(id) {
        const st = state(), i = st.owned.indexOf(id);
        if (i < 0) return false;
        st.owned.splice(i, 1); delete st.levels[id]; delete st.use[id];
        if (st.active === id) st.active = st.owned.filter((q) => !isDie(q)).pop() || null;
        store(); draw(); return true;
      },
      /** The highest level of `id` owned: 1 for one not raised or unowned. */
      top: topOf,
      /** The level `id` is used at: its top, or a lower one chosen at the merchant's (`setLevel`). */
      level: levelOf,
      // Uses owned `id` at level `n`, up to its top (at its top it follows any later upgrade): true when it changed.
      setLevel(id, n) {
        const st = state(), top = topOf(id);
        if (!LEVELLED.includes(id) || !purse.owns(id) || !Number.isInteger(n) || n < 1 || n > top || n === levelOf(id)) return false;
        if (n === top) delete st.use[id]; else st.use[id] = n;
        store(); return true;
      },
      // Raises owned `id` a level for `price`, from its top, and uses it at the new one: true when it did.
      upgrade(id, price) {
        const st = state(), at = st.levels[id] || 1;
        if (ALL_LEVELS || WEAPONS || !LEVELLED.includes(id) || !st.owned.includes(id) || at >= LEVEL_MAX || st.bananas < price) return false;
        st.bananas -= price; st.levels[id] = at + 1; delete st.use[id]; store(); draw(); return true;
      },
      // Takes owned `id` down a level (the test flag's Downgrade), its price not given back: true when it did.
      downgrade(id) {
        const st = state(), at = st.levels[id] || 1;
        if (ALL_LEVELS || WEAPONS || at <= 1) return false;
        if (at === 2) delete st.levels[id]; else st.levels[id] = at - 1;
        if (st.use[id] && st.use[id] >= at - 1) delete st.use[id];
        store(); return true;
      },
      // Every weapon back to level 1 (the quest log's reset, on a debug page): true when one was raised or used lower.
      resetLevels() { const st = state(), had = Object.keys(st.levels).length > 0 || Object.keys(st.use).length > 0; st.levels = {}; st.use = {}; store(); return had; },
      // `id` found, not bought: kept from now on, and in hand unless it is a die. True when it was not already owned.
      grant(id) { const st = state(); if (!WARE_IDS.includes(id) || st.owned.includes(id)) return false; st.owned.push(id); if (!isDie(id)) st.active = id; store(); return true; },
      // Buys `id` for `price`: true when it did.
      buy(id, price) { const st = state(); if (!WARE_IDS.includes(id) || st.owned.includes(id) || st.bananas < price) return false; st.bananas -= price; st.owned.push(id); st.active = id; store(); draw(); return true; }
    };
  })();
  BL.keepPurse = purse;
  // The visitor's progress (keep-progress.js): experience and level, ship experience and ship level, each weapon's
  // mastery, the ships bought and their upgrades, and the quests already paid for. Kept in localStorage
  // `ooga-keep-progress` (checked on load), and for a signed-in visitor in the account's saved copy too (`sync`).
  // Each award tells its subscribers what it gave (`{ xp, shipXp, from, to, shipFrom, shipTo }`, null for a change
  // that gave none), which the level card shows.
  const PROGRESS_KEY = "ooga-keep-progress", PROG = BL.keepProgress;
  const progress = (() => {
    let save = null;
    const subs = new Set();
    const load = () => { try { return PROG.load(JSON.parse(localStorage.getItem(PROGRESS_KEY) || "null")) || PROG.fresh(); } catch { return PROG.fresh(); } };
    const state = () => save || (save = load());
    const store = () => { try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(save)); } catch { /* A browser without storage keeps it for the page. */ } };
    const tell = (r) => { store(); keepDirty(!r || r.to > r.from || r.shipTo > r.shipFrom); for (const fn of subs) fn(r); };
    const award = (r) => { if (r.xp || r.shipXp) tell(r); return r; };
    return {
      get state() { return state(); },
      get level() { return PROG.levelOf(state().xp); },
      get shipLevel() { return PROG.shipLevelOf(state().shipXp); },
      kill: (foe) => award(PROG.kill(state(), foe)),
      practise: (id, foe, killed) => { if (PROG.practise(state(), id, foe, killed)) { store(); keepDirty(false); } },
      sink: (cls) => award(PROG.sink(state(), cls)),
      tower: () => award(PROG.tower(state())),
      shipwars: (pay) => award(PROG.shipwars(state(), pay)),
      quest: (id) => award(PROG.quest(state(), id)),
      /** Forgets that quest `id` paid, so done again it pays again (a quest reset on a debug page). */
      unpay(id) { const d = state().done, i = d.indexOf(id); if (i < 0) return; d.splice(i, 1); tell(null); },
      battle: (foe, cls) => award(PROG.battle(state(), foe, cls)),
      sailed: (n) => award(PROG.sailed(state(), n)),
      /** Whether the visitor may take class `cls`'s helm: the small longships are Cannon Basics' to give, the larger bought. */
      owns: (cls) => cls === "small" || state().ships.includes(cls),
      buyShip(cls) {
        const B = debugGate(PROG.canBuyShip(state(), cls));
        if (!B.ok || state().ships.includes(cls) || !purse.spend(B.price)) return false;
        state().ships.push(cls); tell(null); return true;
      },
      upgrade(cls, id) {
        const n = debugGate(PROG.nextUpgrade(state(), cls, id, sails(cls)));
        if (!n || !n.ok || !purse.spend(n.price)) return false;
        const U = state().upgrades;
        (U[cls] || (U[cls] = {}))[id] = n.rank; tell(null); return true;
      },
      /** Buys fireballs for `kind` (`ship`, a ship's guns; `cannon`, the cannons the visitor mans), at the shipwright. */
      buyShot(kind) {
        const F = debugGate(PROG.canFireShot(state(), kind));
        if (!F.ok || state().shot.includes(kind) || !purse.spend(F.price)) return false;
        state().shot.push(kind); tell(null); return true;
      },
      /** Whether `kind`'s guns fire fireballs for the visitor. */
      fires: (kind) => PROG.firesFire(state(), kind),
      /** Buys sailing weapon `id` (keep-progress.js `GEAR`: Thor's Light), at the shipwright. */
      buyGear(id) {
        const G = debugGate(PROG.canBuyGear(state(), id));
        if (!G.ok || state().gear.includes(id) || !purse.spend(G.price)) return false;
        state().gear.push(id); tell(null); return true;
      },
      /** Whether the visitor owns sailing weapon `id`. */
      hasGear: (id) => state().gear.includes(id),
      replace(p) { save = p; store(); for (const fn of subs) fn(null); },
      reset() { save = PROG.fresh(); tell(null); },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
    };
  })();
  // A signed-in visitor's progress, purse and quests on the server (worker/src/keep-progress.js, D1): read as they
  // come into the land, the saved copy taking the place of this browser's (or, with none saved yet, this browser's
  // brought in), and written back `SYNC.every` s after a change, sooner (`SYNC.soon`) after a level, a purchase or a
  // quest's step, and as they leave. The server bounds what a write may gain and answers what it kept, which is taken.
  const SYNC = { every: 10, soon: 1, retry: 15, url: "/api/keep/progress" };
  const sync = (() => {
    let revision = 0, account = null, loaded = false, busy = false, pending = false, wait = 0, adopting = false, saved = null, retry = 0, failed = false, base = null, before = null, lost = null;
    const signedIn = () => !!(BL.net && BL.net.state.backend && BL.net.state.me);
    const data = () => ({ p: progress.state, purse: purse.snapshot(), quests: quests.snapshot() });
    // `base`: the copy the account holds at `revision`, as this page last heard it, which a copy written meanwhile by
    // another tab is merged against (keep-progress.js `merge`), each side keeping what it added.
    const clone = (d) => d ? JSON.parse(JSON.stringify(d)) : null;
    const order = (id, step) => { const q = QUEST_BY_ID.get(id); return q ? q.steps.indexOf(step) : -1; };
    const merged = (from, stored) => PROG.merge(from, clone(data()), stored, order);
    // A copy whose progress does not load is never taken: this page keeps its own rather than an empty one.
    const adopt = (d) => {
      const p = PROG.load(d.p);
      if (!p) return false;
      adopting = true;
      const held = `${purse.owned}|${purse.active}`;
      try { progress.replace(p); purse.replace(d.purse); quests.replace(d.quests); } finally { adopting = false; }
      // A weapon or a die that came with it, on the menu and in hand at once.
      if (`${purse.owned}|${purse.active}` !== held) arms.rearm();
      return true;
    };
    // Each write carries an id (`w`, this page's token and its count of writes). One whose answer never came back
    // (`lost`: a throw, a reply that is not JSON, the limiter or a busy server) is sent again exactly as it was, under
    // the same id, until a 200 or a 409 answers it; if it was saved after all, the server says so (`again`, the record
    // as it stands, whatever was saved since), and what this page played after the copy it sent is merged onto that,
    // never the write itself a second time. A 409 to it merges it in once when the server can say it was never saved
    // (`unsaved`, nearly always). Unsure (what would show it saved has been dropped), the stored copy decides: lacking
    // anything the write bought, finished or raised (`holds`), it was never saved and is merged in once; holding it
    // all, it is taken as saved, so at worst that write's counts (experience earned, no spend) are lost and nothing is
    // counted twice.
    const PAGE = Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => (n % 36).toString(36)).join("");
    let writes = 0;
    const writeId = () => `${PAGE}.${++writes}`;
    const push = async (keepalive = false) => {
      if (!loaded || busy || account === null) return;
      busy = true; pending = false;
      const id = account, resend = !!lost && lost.revision === revision;
      const send = resend ? lost : { w: writeId(), revision, data: clone(data()) };
      lost = send;
      try {
        const r = await fetch(SYNC.url, { method: "PUT", credentials: "same-origin", keepalive, headers: { "content-type": "application/json" }, body: JSON.stringify({ revision: send.revision, data: send.data, w: send.w }) });
        const b = await r.json().catch(() => null);
        if (account !== id) return;
        if (!b) { pending = true; wait = SYNC.every; return; }
        if (b.summary !== undefined) saved = b.summary;
        if (r.ok) {
          lost = null; revision = b.revision;
          // Saved cut back, saved before (`again`), or sent again from an older copy: the saved record with what this
          // page played since the copy it sent; and what is new is written next.
          if (b.cut || b.again || resend) adopt(merged(send.data, b.data));
          base = clone(b.data);
          if (b.again || resend) { pending = true; wait = SYNC.soon; }
        }
        // Written elsewhere meanwhile (another tab): what each copy added since the one both grew from is kept, the
        // merge taken here and written back at once (a purchase or a spend on either side stands).
        else if (r.status === 409) {
          lost = null; revision = b.revision;
          const saved = resend && !b.unsaved && b.data && PROG.holds(b.data, send.data, base);
          if (b.data) { adopt(merged(saved ? send.data : base, b.data)); base = clone(b.data); }
          pending = true; wait = SYNC.soon;
        }
        // Refused for now (the limiter, the server busy): it is sent again later, under the same id.
        else { pending = true; wait = SYNC.retry; }
      } catch { pending = true; wait = SYNC.every; } finally { busy = false; }
    };
    const load = async () => {
      if (!signedIn()) { account = null; loaded = false; return; }
      const id = BL.net.state.me.id;
      if (account === id) return;
      account = id; loaded = false; revision = 0; saved = null; lost = null;
      // This page's copy as the first try found it, so a read that comes only after a failure merges what was played
      // meanwhile into the account's copy rather than either taking the other's place.
      if (!failed) before = clone(data());
      // A read that fails (the server busy, the limiter) is tried again `SYNC.retry` s later (`tick`), never given up on:
      // until it answers nothing is written, so this browser's copy is not lost to the account's.
      try {
        const r = await fetch(SYNC.url, { credentials: "same-origin" });
        if (account !== id) return;
        if (!r.ok) { account = null; retry = SYNC.retry; failed = true; return; }
        const b = await r.json();
        if (account !== id) return;
        revision = b.revision; loaded = true; saved = b.summary || null;
        // With nothing stored yet, this page's own copy stands for what both would grow from should another tab write first.
        base = clone(b.data) || clone(data());
        // Read only after a failed try, this page has played on signed in meanwhile: what it added since its first try
        // is merged into the account's copy and written (the server bounds it).
        if (b.data && failed) { adopt(merged(before, b.data)); push(); }
        else if (b.data) adopt(b.data);
        else push();
        failed = false; before = null;
      } catch { if (account === id) { account = null; retry = SYNC.retry; failed = true; } }
    };
    keepDirty = (soon) => { if (adopting || !loaded) return; if (!pending) wait = SYNC.every; pending = true; if (soon) wait = Math.min(wait, SYNC.soon); };
    return {
      load,
      tick(dt) {
        if (account === null && retry > 0 && (retry -= dt) <= 0) load();
        if (pending && !busy && (wait -= dt) <= 0) push();
      },
      flush() { if (pending) push(true); },
      get loaded() { return loaded; },
      /** The server's own word on the account's levels and ranks (keep-progress.js `summary`), as it last answered. */
      get saved() { return saved; }
    };
  })();
  // The level card in the left column, over the health: the level, its rank and how far through it the visitor is,
  // or at a helm the ship level; each award's experience rising off it a moment; and a level gained announced large
  // across the view with what it opens, the scene's beams under the visitor (`bind`'s `beams`) and the chime, and
  // the new level told to the land (`BL.keepLink`'s `level`) and to the health (a level adds to it).
  const levelCard = (() => {
    let el = null, rank = null, fill = null, gain = null, head = null, unsub = null, hooks = null, ship = false, shown = "", faced = null;
    // The player window (`#keep-player`), opened from the card: the visitor's face and name, where their progress is
    // kept (the account, with the server's own word on their levels and ranks, `sync.saved`, or this browser), then a
    // row each for the level and rank, the ship level and ship rank (keep-progress.js `SHIP_RANKS`), health, each
    // weapon's mastery, the ships they sail, the shot their guns fire and the quests done. Drawn as it opens and again
    // on any change while open.
    const MASTERY_NAMES = { sword: "Sword", axe: "Maul", wand: "Wand" };
    const nextRank = (ranks, L) => ranks.find(([at]) => at > L);
    const window_ = (() => {
      let dialog = null, list = null, nameEl = null, saved = null, faceEl = null, close = null;
      const row = (title, value, line, part) => {
        const li = document.createElement("li"), info = document.createElement("div"), t = document.createElement("span"), v = document.createElement("span");
        info.className = "keep-wright-info"; t.className = "keep-wright-name"; t.textContent = title; v.className = "keep-wright-price"; v.textContent = value;
        info.append(t);
        if (part !== undefined) { const bar = document.createElement("span"), fill = document.createElement("i"); bar.className = "keep-player-bar"; fill.style.setProperty("--part", String(part)); bar.append(fill); info.append(bar); }
        if (line) { const l = document.createElement("span"); l.className = "keep-wright-about"; l.textContent = line; info.append(l); }
        li.append(info, v); list.append(li);
      };
      const f = (n) => BL.game.formatLarge(n);
      const draw = () => {
        if (!dialog || !dialog.open) return;
        const P = progress.state, S = PROG.summary(P), cave = hooks && hooks.player && hooks.player();
        nameEl.textContent = cave ? cave.traits.display || cave.traits.name : "Your player";
        const me = BL.net && BL.net.state.backend && BL.net.state.me, server = sync.saved;
        saved.textContent = me && sync.loaded ? `Saved to your account${server ? ` · the server has you at level ${server.level}, ship level ${server.shipLevel}` : ""}` : me ? "Saving to your account…" : "Saved in this browser. Sign in to keep it on every device.";
        list.replaceChildren();
        const lvl = S.level < PROG.CAP ? `${f(PROG.TOTAL[S.level + 1] - P.xp)} XP to level ${S.level + 1}` : "Top level", up = nextRank(PROG.RANKS, S.level);
        row(`Level ${S.level} of ${PROG.CAP} · ${S.rank}`, `${f(P.xp)} XP`, `${lvl}${up ? ` · ${up[1]} at level ${up[0]}` : ""}`, PROG.part(P.xp));
        const sl = S.shipLevel < PROG.SHIP_CAP ? `${f(PROG.SHIP_TOTAL[S.shipLevel + 1] - P.shipXp)} ship XP to ship level ${S.shipLevel + 1}` : "Top ship level", sup = nextRank(PROG.SHIP_RANKS, S.shipLevel);
        row(`Ship level ${S.shipLevel} of ${PROG.SHIP_CAP} · ${S.shipRank}`, `${f(P.shipXp)} ship XP`, `${sl}${sup ? ` · ${sup[1]} at ship level ${sup[0]}` : ""}`, PROG.shipPart(P.shipXp));
        row("Health", `${PROG.healthAt(S.level)} hit points`, "One more every two levels.");
        row("Weapon mastery", "", PROG.WEAPONS.map((id) => { const m = P.mastery[id] || 0, next = PROG.MASTERY.find((n) => n > m); return `${MASTERY_NAMES[id] || id} ${m}${next ? ` / ${next}` : " (max)"}`; }).join(" · "));
        const fleet = ["Rowboat", ...(quests.stage("cannon") === "done" ? ["small longship"] : []), ...P.ships.map((c) => c === "large" ? "great longship" : c)];
        row("Ships", `${fleet.length}`, fleet.join(" · "));
        row("Cannon shot", "", PROG.SHOT_KINDS.map((k) => `${k === "ship" ? "Ship guns" : "Manned cannons"}: ${P.shot.includes(k) ? "fireballs" : "iron"}`).join(" · "));
        const done = QUESTS.filter((q) => quests.stage(q.id) === "done").length;
        row("Quests done", `${done} of ${QUESTS.length}`, QUESTS.filter((q) => quests.stage(q.id) === "done").map((q) => q.title).join(" · ") || "None yet.");
        if (cave && faceEl) { try { BL.hud.renderFaceIcon(faceEl, cave, null, 128); } catch { /* No face drawn: the card stands without it. */ } }
      };
      const shut = () => { if (dialog && dialog.open) dialog.close(); };
      const closed = () => { if (el) el.setAttribute("aria-expanded", "false"); if (hooks && hooks.menu) hooks.menu(false); };
      const outside = (e) => { if (e.target === dialog) shut(); };
      return {
        draw,
        open() {
          dialog = document.getElementById("keep-player"); list = document.getElementById("keep-player-list"); nameEl = document.getElementById("keep-player-name");
          saved = document.getElementById("keep-player-saved"); faceEl = document.getElementById("keep-player-face"); close = document.getElementById("keep-player-close");
          if (dialog.open) return;
          close.addEventListener("click", shut); dialog.addEventListener("close", closed); dialog.addEventListener("click", outside);
          if (hooks && hooks.menu) hooks.menu(true);
          if (el) { el.setAttribute("aria-expanded", "true"); el.blur(); }
          dialog.showModal(); BL.keepStall.menu.dress(dialog); draw();
        },
        dispose() {
          if (!dialog) return;
          shut();
          close.removeEventListener("click", shut); dialog.removeEventListener("close", closed); dialog.removeEventListener("click", outside);
          dialog = list = nameEl = saved = faceEl = close = null;
        }
      };
    })();
    const openWindow = () => window_.open();

    // The player's own face, drawn see-through over the card's stone disc, again whenever the Ooga driven changes.
    const face = () => {
      const cave = hooks && hooks.player && hooks.player();
      if (!head || !cave || cave.portraitHead === faced) return;
      faced = cave.portraitHead;
      window_.draw();
      try { BL.hud.renderFaceIcon(head, cave, null, 96); } catch { faced = null; }
    };
    const opens = (L) => {
      const out = [];
      for (const w of WARES) { const G = PROG.WEAPON_GATES[w.id]; if (!G) continue; G.forEach((at, i) => { if (at === L && (i || !w.quest)) out.push(i ? `${w.name} tier ${i + 1}` : `${w.name} for sale`); }); }
      if (L % 2 === 0) out.push("+1 health");
      return out;
    };
    const shipOpens = (L) => {
      const out = [];
      for (const [id, at] of Object.entries(PROG.ACT_LEVEL)) if (at === L) out.push({ sail: "Full sail", mend: "Quick repair", smoke: "Smoke screen", ram: "Ram" }[id]);
      for (const [cls, B] of Object.entries(PROG.SHIP_BUY)) if (B.ship === L) out.push(`${cls === "galleon" ? "The galleon" : "Great longships"} for sale at Old Gunnar's`);
      for (const [id, U] of Object.entries(PROG.UPGRADES)) U.ship.forEach((at, i) => { if (at === L) out.push(`${id[0].toUpperCase() + id.slice(1)} upgrade ${i + 1}`); });
      return out;
    };
    const announce = (kicker, text) => {
      const b = document.getElementById("keep-quest-banner"), over = document.getElementById("keep-quest-banner-kicker");
      besideBadges(b);
      b.dataset.land = "false"; over.textContent = kicker; over.hidden = false;
      document.getElementById("keep-quest-banner-name").textContent = text;
      b.removeAttribute("data-show"); b.hidden = false; void b.offsetWidth; b.dataset.show = "1";
      b.addEventListener("animationend", () => { b.hidden = true; b.removeAttribute("data-show"); }, { once: true });
    };
    const draw = () => {
      if (!el) return;
      face();
      const P = progress.state, L = ship ? PROG.shipLevelOf(P.shipXp) : PROG.levelOf(P.xp), part = ship ? PROG.shipPart(P.shipXp) : PROG.part(P.xp);
      const key = `${ship}:${L}:${Math.round(part * 100)}`;
      if (key === shown) return;
      shown = key;
      rank.textContent = ship ? PROG.shipRankOf(L) : PROG.rankOf(L);
      fill.style.setProperty("--part", String(part));
      el.dataset.ship = String(ship);
      el.setAttribute("aria-label", `${ship ? `Ship level ${L} of ${PROG.SHIP_CAP}, ${PROG.shipRankOf(L)}` : `Level ${L} of ${PROG.CAP}, ${PROG.rankOf(L)}`}: your player`);
    };
    const changed = (r) => {
      draw(); window_.draw();
      if (!r) return;
      if (r.xp || r.shipXp) { gain.textContent = r.xp ? `+${r.xp} XP` : `+${r.shipXp} ship XP`; gain.removeAttribute("data-show"); void gain.offsetWidth; gain.dataset.show = "1"; }
      if (r.to > r.from) {
        const list = opens(r.to);
        announce(`Level ${r.to}`, PROG.rankOf(r.to));
        if (list.length && hooks) hooks.toast(`Level ${r.to}: ${list.join(" · ")}`);
        if (hooks) { hooks.beams(); hooks.chime(); }
        BL.keepHealth.levelled();
        BL.keepLink.level(r.to);
      } else if (r.shipTo > r.shipFrom) {
        const list = shipOpens(r.shipTo);
        announce("Ship level", String(r.shipTo));
        if (list.length && hooks) hooks.toast(`Ship level ${r.shipTo}: ${list.join(" · ")}`);
        if (hooks) hooks.chime();
      }
    };
    return {
      show(h) {
        hooks = h; el = document.getElementById("keep-level-card"); rank = document.getElementById("keep-level-rank");
        fill = document.getElementById("keep-level-fill"); gain = document.getElementById("keep-level-gain"); head = document.getElementById("keep-level-head"); shown = ""; ship = false; faced = null;
        if (!unsub) unsub = progress.subscribe(changed);
        el.addEventListener("click", openWindow);
        draw();
      },
      hide() { window_.dispose(); if (el) el.removeEventListener("click", openWindow); if (unsub) unsub(); unsub = null; hooks = null; el = head = faced = null; },
      /** The face drawn again if the Ooga driven has changed (each scene asks once a second or so). */
      refresh() { face(); },
      /** The ship level in the card's place while at a helm. */
      set ship(on) { if (ship !== !!on) { ship = !!on; draw(); } }
    };
  })();
  BL.keepProgressStore = { progress, sync, card: levelCard };
  // The map of Valhodl (`#keep-map`, opened and shut by the menu's Map, `#keep-map-open`): the land seen from straight
  // above, north (+z) up and east (+x) right, its islands drawn once a page from the layout's own ground
  // (keep-layout.js `heightAt`, every `MAP.cell` m over its `BOUNDS`) into a picture, each island's name over it (the
  // sky's names, `SKY_NAMES`, and the shipyard's and the Armory's), and the visitor marked where they stand, an arrow
  // the way they face, from the scene that `bind`s it (`pose`). Dragged to pan, the wheel or a pinch zooming about
  // the pointer, + and − about the middle, ◎ back onto the visitor. Drawn each frame only while open.
  const MAP = { cell: 4, open: { x: 1040, z: -1095 }, min: 0.12, max: 6, step: 1.4, sea: [11, 20, 32], deep: [7, 13, 22], sand: [58, 54, 50], low: [44, 48, 44], high: [118, 112, 104], snow: [214, 220, 228], font: "400 15px 'Uncial Antiqua', Georgia, serif", small: "400 11px 'Uncial Antiqua', Georgia, serif" };
  const MAP_PLACES = () => [...SKY_NAMES.at.map((n) => ({ name: n.name, x: n.x, z: n.z, big: true })), { name: "SHIPYARD", x: -140, z: -50 }, { name: "SHIPWARS", x: 140, z: -50 }];
  BL.keepMap = (() => {
    let dialog = null, canvas = null, ctx = null, button = null, hooks = null, frame = 0, ground = null, places = null;
    const view = { x: 0, z: 0, scale: 0.4 }, drag = { id: -1, x: 0, y: 0 }, pins = new Map();
    let pinch = 0;
    // The islands as a picture, a pixel a cell (past `MAP.open` there is no land but ShipWars' islands): sea by depth, sand at the shore, the land by its height, snow high up.
    const bake = () => {
      const B = L.BOUNDS, w = Math.ceil((B.x - B.x0) / MAP.cell), h = Math.ceil((B.z1 - B.z0) / MAP.cell);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const g = c.getContext("2d"), img = g.createImageData(w, h), d = img.data, mix = (a, b, t, o) => { d[o] = a[0] + (b[0] - a[0]) * t; d[o + 1] = a[1] + (b[1] - a[1]) * t; d[o + 2] = a[2] + (b[2] - a[2]) * t; d[o + 3] = 255; };
      for (let j = 0; j < h; j++) {
        const z = B.z1 - (j + 0.5) * MAP.cell;
        for (let i = 0; i < w; i++) {
          const x = B.x0 + (i + 0.5) * MAP.cell, y = L.isleTop(x, z) || (x > MAP.open.x || z < MAP.open.z ? -9 : L.heightAt(x, z) - L.SEA), o = (j * w + i) * 4;
          // The sea one colour but for a lighter rim of shallows along every shore.
          if (y <= 0) mix(MAP.deep, MAP.sea, clamp(1 + y / 2.5, 0, 1), o);
          else if (y < 1.5) mix(MAP.sand, MAP.low, y / 1.5, o);
          else if (y < 40) mix(MAP.low, MAP.high, (y - 1.5) / 38.5, o);
          else mix(MAP.high, MAP.snow, clamp((y - 40) / 30, 0, 1), o);
        }
      }
      g.putImageData(img, 0, 0);
      return c;
    };
    const fit = () => {
      const B = L.BOUNDS, r = canvas.getBoundingClientRect();
      view.scale = Math.min(r.width / (B.x - B.x0), r.height / (B.z1 - B.z0));
      view.x = (B.x + B.x0) / 2; view.z = (B.z1 + B.z0) / 2;
    };
    const centre = () => { const p = hooks && hooks.pose(); if (p) { view.x = p.x; view.z = p.z; } };
    const zoomAt = (k, sx, sy) => {
      const r = canvas.getBoundingClientRect(), before = view.scale, next = clamp(before * k, MAP.min, MAP.max);
      const wx = view.x + (sx - r.width / 2) / before, wz = view.z - (sy - r.height / 2) / before;
      view.scale = next; view.x = wx - (sx - r.width / 2) / next; view.z = wz + (sy - r.height / 2) / next;
    };
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      const B = L.BOUNDS, k = view.scale * dpr, sx = (x) => (x - view.x) * k + W / 2, sy = (z) => (view.z - z) * k + H / 2;
      ctx.fillStyle = `rgb(${MAP.deep.join(",")})`; ctx.fillRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = view.scale < 1 / MAP.cell * 2;
      ctx.drawImage(ground, sx(B.x0), sy(B.z1), (B.x - B.x0) * k, (B.z1 - B.z0) * k);
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
      for (const n of places) {
        ctx.font = n.big ? MAP.font : MAP.small; ctx.lineWidth = 3 * dpr; ctx.strokeStyle = "rgba(4, 6, 12, 0.9)"; ctx.fillStyle = n.big ? "#f3efe4" : "#d9c9a0";
        ctx.save(); ctx.scale(dpr, dpr);
        const x = sx(n.x) / dpr, y = sy(n.z) / dpr;
        ctx.strokeText(n.name, x, y); ctx.fillText(n.name, x, y);
        ctx.restore();
      }
      const p = hooks && hooks.pose();
      if (p) {
        const x = sx(p.x), y = sy(p.z), a = Math.atan2(Math.sin(p.yaw), -Math.cos(p.yaw)), R = 9 * dpr;
        ctx.save(); ctx.translate(x, y);
        ctx.fillStyle = "rgba(255, 196, 70, 0.25)"; ctx.beginPath(); ctx.arc(0, 0, R * 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.rotate(a);
        ctx.beginPath(); ctx.moveTo(0, -R * 1.5); ctx.lineTo(R, R); ctx.lineTo(0, R * 0.45); ctx.lineTo(-R, R); ctx.closePath();
        ctx.fillStyle = "#ffd24a"; ctx.strokeStyle = "#1a1208"; ctx.lineWidth = 2 * dpr; ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    };
    const down = (e) => {
      canvas.setPointerCapture(e.pointerId); pins.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pins.size === 2) { const [a, b] = [...pins.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
      drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; canvas.dataset.drag = "true";
    };
    const move = (e) => {
      if (!pins.has(e.pointerId)) return;
      pins.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pins.size >= 2) {
        const [a, b] = [...pins.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = canvas.getBoundingClientRect();
        if (pinch > 0 && d > 0) zoomAt(d / pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
        pinch = d; return;
      }
      if (e.pointerId !== drag.id) return;
      view.x -= (e.clientX - drag.x) / view.scale; view.z += (e.clientY - drag.y) / view.scale;
      drag.x = e.clientX; drag.y = e.clientY;
    };
    const up = (e) => { pins.delete(e.pointerId); if (pins.size < 2) pinch = 0; if (e.pointerId === drag.id) { drag.id = -1; canvas.dataset.drag = "false"; } if (pins.size === 1) { const [q] = [...pins.entries()]; drag.id = q[0]; drag.x = q[1].x; drag.y = q[1].y; } };
    const wheel = (e) => { e.preventDefault(); const r = canvas.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); };
    const tool = (k) => () => { const r = canvas.getBoundingClientRect(); zoomAt(k, r.width / 2, r.height / 2); };
    const zin = tool(MAP.step), zout = tool(1 / MAP.step), me = () => centre();
    const outside = (e) => { if (e.target === dialog) shut(); };
    const shut = () => { if (dialog && dialog.open) dialog.close(); };
    const closed = () => { cancelAnimationFrame(frame); frame = 0; pins.clear(); drag.id = -1; if (button) button.setAttribute("aria-expanded", "false"); if (hooks && hooks.menu) hooks.menu(false); };
    const open = () => {
      if (!dialog || dialog.open) return;
      if (!ground) ground = bake();
      if (!places) places = MAP_PLACES();
      dialog.showModal(); BL.keepStall.menu.dress(dialog);
      button.setAttribute("aria-expanded", "true");
      if (hooks && hooks.menu) hooks.menu(true);
      fit();
      // Opened near the visitor at a scale the islands read at, a quarter of the way into the zoom.
      centre(); zoomAt(2.5, canvas.getBoundingClientRect().width / 2, canvas.getBoundingClientRect().height / 2);
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const toggle = () => { if (dialog && dialog.open) shut(); else open(); if (button) button.blur(); };
    const els = () => [[document.getElementById("keep-map-in"), "click", zin], [document.getElementById("keep-map-out"), "click", zout], [document.getElementById("keep-map-me"), "click", me], [document.getElementById("keep-map-close"), "click", shut]];
    return {
      // A scene's: where the visitor is and faces (`pose()`: `{ x, z, yaw }` in the land's frame, or null), and the
      // pilot's menu held while it is open (`menu(on)`).
      bind(h) {
        hooks = h;
        dialog = document.getElementById("keep-map"); canvas = document.getElementById("keep-map-canvas"); ctx = canvas.getContext("2d"); button = document.getElementById("keep-map-open");
        button.addEventListener("click", toggle);
        for (const [el, t, fn] of els()) el.addEventListener(t, fn);
        canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
        canvas.addEventListener("wheel", wheel, { passive: false });
        dialog.addEventListener("close", closed); dialog.addEventListener("click", outside);
      },
      unbind() {
        if (!dialog) return;
        shut();
        button.removeEventListener("click", toggle);
        for (const [el, t, fn] of els()) el.removeEventListener(t, fn);
        canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up);
        canvas.removeEventListener("wheel", wheel);
        dialog.removeEventListener("close", closed); dialog.removeEventListener("click", outside);
        dialog = canvas = ctx = button = hooks = null;
      },
      toggle,
      get open() { return !!dialog && dialog.open; },
      debug: { view, get baked() { return !!ground; } }
    };
  })();
  // The land's weapons: what each is, the damage a blow of it does and its price in bananas (the armory's merchant
  // sells them, scene-keep-halls.js `shop`), and the one in hand. A weapon bought is in hand at once, held and swung as
  // an Ooga's club is (crew.js `setClub` in the primary's place); the ones owned stand down the left of the screen
  // (`#keep-arms`), the one in hand lit, a press on another taking it in hand. Each scene `bind`s its driven Ooga and
  // `release`s it before it gives back what it parked.
  // The ice die is neither sold nor a weapon (`found`, where it is): it does no damage and has no levels, and thrown it
  // opens a portal to Cold Storj's dock (keep-die.js); nor is the Citadel Dice, to Citadel Island. Both stand on a button
  // of their own beside the weapons (`#keep-dice`), under one key.
  // The sword is not sold: Aras-Son gives it for Frey's crystal (its `quest`, at that quest's `reward` step); its
  // `price` is still what its upgrades are priced from.
  // `short` is its name on the weapon buttons, where all of it has no room. `about` is the line the new-weapon notice gives it; `upgrades` names levels 2 and 3.
  const WARES = [
    { id: "sword", name: "Sword", damage: 2, price: 50, quest: "crystal", levels: true, upgrades: [
      ["Honed edge", "Aras-Son reforges it a barbed blade of grey and black steel: every cut bites twice as deep and sweeps fire."],
      ["Rune-forged", "Thorvald's runes burn orange down the blade and it becomes the frost blade: eight times a new blade's damage, its cuts sweeping fire, and a fourth strike raises it to the sky and thrusts it forward to cast a path of fire along the ground."]], about: "A long orange blade, Aras-Son's gift for Frey's crystal, swung in three cuts: a slash, a backhand and a spin that strikes all round." },
    { id: "axe", name: "Maul", damage: 4, price: 100, levels: true, upgrades: [
      ["Iron-banded head", "The drum is bound in heavy iron: every blow lands twice as hard, and embers lift off its head."],
      ["Giant's maul", "Weighted with lead at its heart: eight times a new maul's damage, and a fourth strike, a leap and a slam into the ground whose shockwave throws back all around."]], about: "A great spiked drum on a long haft, the heaviest blow in the Keep, swung in three: a slash, a backhand and a spin." },
    { id: "wand", name: "Wand", damage: 3, price: 1000, levels: true, upgrades: [
      ["Recut gem", "Ylva recuts the gem to a finer point: its fire burns twice as hot and the gem glows brighter. Its second strike throws three fireballs in a V, and its third lobs one in an arc ten metres to burst where it lands, each with a great sweep of fire."],
      ["Star-fire", "Starlight caught in the gem: eight times the damage, and a fourth strike raised to the sky that lays a rune of light."]], about: "A slender black wand with a glowing orange gem: a ball of fire, then two cuts sweeping great arcs of fire. Held, it calls a rain of fire." },
    { id: "die", name: "Teleportation Dice", short: "Cold Storj", damage: 0, price: 0, found: "Take the Blue Mage's quest on Cold Storj's dock and beat the Frost Warden to win the Teleportation Dice", about: "A blue die of the ice of Cold Storj. Throw it at a wall or the ground and eight more ring it round: a portal to Cold Storj's dock, for ten seconds and for you alone." },
    { id: "cdie", name: "Citadel Dice", short: "Citadel", damage: 0, price: 0, found: "Take Frey's quest and brew the Twelve Words in the keep's Alchemy Room to earn the Citadel Dice", won: "Quest reward", about: "An orange die, brewed out of twelve words. Throw it at a wall or the ground and eight more ring it round: a portal to Citadel Island, for ten seconds and for you alone." }
  ];
  const HOLD = { rest: { x: 0.95, z: 0 }, carry: { x: 0.95, z: 0 }, swing: "back" };
  // A loadup (the wand's, the top maul's and sword's) fires as it is let go, at full power once held `LOAD_FULL` s from
  // the press (`drawInUpdate`); the top maul's is its slam then (crew.js `loadSlam`, counted from its going over to
  // the cast, crew.js `LOAD_CAST` s after the press).
  const LOAD_FULL = 1, MAUL_SLAM_AT = LOAD_FULL - 0.25;
  // How each is swung: the sword and the maul in their combo of cuts by turns (crew.js `COMBO`), the wand as a spell
  // (crew.js `SPELL`), the two dice thrown as a spell's cast is.
  const SWINGS = { sword: "combo", wand: "spell", axe: "combo", die: "cast", cdie: "cast" };
  // How many moves of its chain a weapon swings at each level (crew.js `steps`): three strikes at levels 1 and 2, and at
  // level 3 a fourth, its chain's last (the sword's and the wand's charge, the maul's slam).
  // Level 2 changes only its damage and its look (`bladeUpdate`). The wand's loadup, a held strike, is apart from the
  // chain and comes at every level.
  const MOVES = { sword: [3, 3, 4], axe: [3, 3, 4], wand: [3, 3, 4] };
  const stepsAt = (id, level) => MOVES[id] ? MOVES[id][Math.min(Math.max(level, 1), MOVES[id].length) - 1] : 0;
  // At level 1 the chain, once done, waits this many seconds before it can be swung again.
  const LEVEL1_PAUSE = 1;
  const movesOf = (id) => stepsAt(id, purse.level(id));
  // A damage as the land writes it: a half as ½.
  const damageText = (d) => d === 0.5 ? "½" : String(d);
  // A weapon's levels (`levels` on a ware, kept by the purse): each blow of it does `power` times its damage at each
  // level, and raising it from a level costs `cost` times its price. A level may also open the next move of its chain (`MOVES`).
  const LEVELS = { max: LEVEL_MAX, power: [1, 2, 8], cost: [1, 3] };
  // The model a weapon wears: the sword at its highest level is the frost blade (keep-models.js `keepWeapon("sword4")`),
  // in the hand, on the selector and in the merchant's menu, with flames off its edge and fire for its swoosh; at level
  // 2 it is the same blade in grey and black with no flames or embers of its own, its swoosh fire too (`keepWeapon("sword2")`).
  const skinAt = (id, level) => id !== "sword" ? id : level >= LEVELS.max ? "sword4" : level === 2 ? "sword2" : id;
  const skinOf = (id) => skinAt(id, purse.level(id));
  /** How weapon `id` is held and swung at level `level` by an Ooga `h` tall (crew.js `setClub`'s club): the visitor's own
   *  (`arm`) and another player's (`remoteArms`) alike. */
  const armSpec = (id, level, h) => {
    const skin = skinAt(id, level);
    return { geometry: KM.heldWeapon(skin, h), rest: HOLD.rest, carry: HOLD.carry, swing: skin === "sword4" ? "frost" : id === "wand" && level >= 2 ? "volley" : SWINGS[id] || HOLD.swing,
      steps: stepsAt(id, level), pause: MOVES[id] && level === 1 ? LEVEL1_PAUSE : 0, loadCast: (id === "axe" || id === "sword") && level >= LEVELS.max, loadSlam: id === "axe" && level >= LEVELS.max ? MAUL_SLAM_AT : 0, loadSky: id === "sword" && level >= LEVELS.max, skin };
  };
  /** The damage a blow of ware `w` does at the level it stands at. */
  const damageOf = (w) => w.damage * (w.levels ? LEVELS.power[purse.level(w.id) - 1] : 1);
  // A blow of the visitor's on enemy `k`: a share of the full health of an enemy of its level, so plain blows bring it
  // down in BLOWS_TO_KILL[1] while it matches or outlevels them and in BLOWS_TO_KILL[0] once they have outgrown it (an
  // enemy of level t standing for player level `WORTH * t`, as its XP does), whatever the weapon. A boss, `tough` times
  // the health, takes that many times the blows. `hard` is the cut's, charge's or spell's multiple of a plain blow. Rounded
  // up to hundredths, as the Worker keeps a blow, so three thirds of 10 hp are 10.02 and not 9.99 (the epsilon keeps a
  // share that is already whole hundredths from rounding up past them).
  const BLOWS_TO_KILL = [2, 3];
  // Those in the Frost Warden's arena (keep-boss.js) match whoever fights them: as many blows whatever the visitor's level.
  const blowOn = (k, hard) => Math.ceil(FOE_LEVELS[k.S.level].hp * hard / BLOWS_TO_KILL[progress.level >= PROG.WORTH * k.S.level && !(k.S.post && k.S.post.arena) ? 0 : 1] * 100 - 1e-6) / 100;
  // And what a blow of his takes: that share of the visitor's full health.
  // Health goes in whole points, so what is left over of one blow is added to his next.
  const BOSS_BLOW = 0.15;
  let bossOver = 0;
  const blowOf = (k) => {
    if (!k.S.roar) return k.S.blow || 1;
    const n = health.MAX * BOSS_BLOW + bossOver, whole = Math.max(1, Math.floor(n + 1e-6));
    bossOver = Math.max(0, n - whole);
    return whole;
  };
  /** What raising ware `w` a level costs, or 0 when it has none or is at its top. */
  const upgradePrice = (w) => { const at = purse.top(w.id); return w.levels && at < LEVELS.max ? w.price * LEVELS.cost[at - 1] : 0; };
  /** Level `n` of ware `w`: its name, what it cost (the ware itself at level 1, its upgrade after) and its damage. */
  const levelName = (w, n) => n > 1 ? w.upgrades[n - 2][0] : "Level 1";
  const levelPrice = (w, n) => n > 1 ? w.price * LEVELS.cost[n - 2] : w.quest ? 0 : w.price;
  const levelDamage = (w, n) => w.damage * LEVELS.power[n - 1];
  // A weapon's level as pips, filled to it (`.keep-level`, none for a weapon without levels): made once a holder and set by `data-level`.
  const levelPips = (holder, w) => {
    let el = holder.querySelector(".keep-level");
    if (!w.levels) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("span"); el.className = "keep-level"; el.setAttribute("aria-hidden", "true"); for (let i = 0; i < LEVELS.max; i++) el.append(document.createElement("i")); holder.append(el); }
    el.dataset.level = String(purse.level(w.id));
  };
  const harm = (w) => w.found ? " · opens a portal" : ` · damage ${damageText(damageOf(w))}`;
  const levelText = (w) => w.levels ? ` · level ${purse.level(w.id)}` : "";
  const PICTURES = BL.models?.scopedMap ? BL.models.scopedMap() : new Map();
  // A weapon's picture `px` across, drawn once a size and copied onto each canvas that shows it: laid across the
  // frame on its diagonal and turned a little to show its side, then fitted by its own outline as the view sees it so
  // it fills `PICTURE_FILL` of the frame whatever its shape, and centred.
  const PICTURE_PX = 128, PICTURE_FILL = 0.86, PICTURE_TURN = -Math.PI / 2 + 0.25, PICTURE_TILT = -0.75, PICTURE_DIST = 3, PICTURE_FOV = 32;
  // A weapon with art of its own (keep-icon-data.js) shows that, on its own round stone frame, at every level; the
  // rest are drawn from their models. The dice are as the game's own renderer draws them (keep-dice-pictures.js).
  const ICONS = BL.keepIcons || {}, FITS = BL.keepIconFits || {};
  // A picture laid in its box so its round frame fills as much of the box as the heart's does, its middle on the box's,
  // whatever reaches out past the frame (a hilt, a haft) standing out over the box's edge.
  const FRAME = FITS.health ? 2 * FITS.health[2] : 1;
  const fitIcon = (img, id) => {
    const f = FITS[id];
    if (!f) return img;
    const w = FRAME / (2 * f[2]), h = w * f[3];
    img.style.setProperty("position", "absolute"); img.style.setProperty("max-width", "none");
    img.style.setProperty("width", `${(w * 100).toFixed(2)}%`); img.style.setProperty("height", `${(h * 100).toFixed(2)}%`);
    img.style.setProperty("left", `${((0.5 - f[0] * w) * 100).toFixed(2)}%`); img.style.setProperty("top", `${((0.5 - f[1] * h) * 100).toFixed(2)}%`);
    return img;
  };
  const picture = (id, px) => {
    if (isDie(id)) {
      const box = document.createElement("span"), img = document.createElement("img");
      box.className = "keep-arm-picture keep-arm-die"; box.setAttribute("aria-hidden", "true");
      img.src = BL.keepDicePictures[id]; img.alt = ""; img.draggable = false;
      box.append(img);
      return box;
    }
    if (ICONS[id]) {
      const box = document.createElement("span"), img = document.createElement("img");
      box.className = "keep-arm-picture keep-arm-icon"; box.setAttribute("aria-hidden", "true");
      img.src = ICONS[id]; img.alt = ""; img.draggable = false;
      box.append(fitIcon(img, id));
      return box;
    }
    const model = skinOf(id), key = model + "|" + px;
    let source = PICTURES.get(key);
    if (!source) {
      source = document.createElement("canvas");
      const draw = BL.iconRenderer.createRenderer(source, { width: px, height: px, transparent: true }), geometry = KM.keepWeapon(model, 1), v = geometry.verts;
      // Its outline in the view: every vertex turned as the picture turns it, the extent across and up.
      const c1 = Math.cos(PICTURE_TURN), s1 = Math.sin(PICTURE_TURN), c2 = Math.cos(PICTURE_TILT), s2 = Math.sin(PICTURE_TILT);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < v.length; i += 3) {
        const xa = v[i] * c1 + v[i + 2] * s1, ya = v[i + 1], xb = xa * c2 - ya * s2, yb = xa * s2 + ya * c2;
        if (xb < x0) x0 = xb; if (xb > x1) x1 = xb; if (yb < y0) y0 = yb; if (yb > y1) y1 = yb;
      }
      const half = Math.tan(PICTURE_FOV * Math.PI / 360) * PICTURE_DIST, fit = PICTURE_FILL * 2 * half / Math.max(x1 - x0, y1 - y0, 0.05);
      const top = createNode({ position: { x: -(x0 + x1) / 2 * fit, y: -(y0 + y1) / 2 * fit, z: 0 } }), pivot = createNode(), face = createNode(), item = createNode({ geometry });
      face.scale.x = face.scale.y = face.scale.z = fit;
      face.rotation.y = PICTURE_TURN; pivot.rotation.z = PICTURE_TILT;
      addChild(top, pivot); addChild(pivot, face); addChild(face, item);
      const cam = createCamera({ fov: PICTURE_FOV, near: 0.1, far: 20 });
      cam.position.x = 0.35; cam.position.y = 0.3; cam.position.z = PICTURE_DIST; cam.target.x = cam.target.y = cam.target.z = 0;
      draw.render(top, cam); draw.dispose();
      PICTURES.set(key, source);
    }
    const out = document.createElement("canvas");
    // The renderer draws at the screen's pixel density: copied whole at the picture's own size.
    out.width = out.height = px; out.className = "keep-arm-picture"; out.setAttribute("aria-hidden", "true");
    out.getContext("2d").drawImage(source, 0, 0, px, px);
    return out;
  };
  // The weapon selector on the menu (`#keep-arms`): one button showing the weapon last in hand, which a
  // press opens into a row of the weapons owned (`#keep-arms-fan`), in the merchant's order;
  // a press on one takes it and closes the row, as does a press anywhere else. Each press clicks and the pointer
  // coming over a button ticks more softly (keep-audio.js `click`).
  // The dice's own beside it (`#keep-dice`) works the same with two or more owned; with one, a press takes it in hand, and
  // another puts the weapon back. Until it has first been used a pointer stands over it (`#keep-dice-cue`), kept as seen in
  // localStorage `ooga-keep-dice-seen`.
  // Each weapon's key, as a hotbar's (1 the sword to 3 the wand, in the merchant's order), in a badge on its button, and the dice's one.
  const DICE_KEY = 4, DICE_SEEN = "ooga-keep-dice-seen";
  const keyBadge = (n) => { const b = document.createElement("b"); b.className = "keep-arm-key"; b.textContent = String(n); b.setAttribute("aria-hidden", "true"); return b; };
  const arms = (() => {
    // The two selectors, `last` what each had in hand last and `shown` what its button is drawn as.
    const rack = (id, wares, what, name) => ({ id, wares, what, name, bar: null, opener: null, fan: null, last: null, shown: null });
    const guns = rack("keep-arms", WARES.filter((w) => !isDie(w.id)), "weapon", "Weapons"), dice = rack("keep-dice", WARES.filter((w) => isDie(w.id)), "die", "Teleport dice"), racks = [guns, dice];
    let crew = null, cave = null, refresh = null, sound = null, hudToast = null, cue = null, seen = null;
    const tick = (soft) => { const a = sound && sound(); if (a) a.click(soft); };
    const isOpen = (R) => !!R.fan && R.fan.dataset.open === "true";
    const ownedOf = (R) => R.wares.filter((w) => purse.owns(w.id));
    /** What `R`'s button shows: what is in hand of its own, else what last was, else the last one owned. */
    const facing = (R) => {
      const own = ownedOf(R), id = purse.active;
      return own.find((w) => w.id === id) || own.find((w) => w.id === R.last) || own[own.length - 1] || null;
    };
    const outside = (e) => { for (const R of racks) if (isOpen(R) && !R.bar.contains(e.target)) shut(R); };
    const unfold = (R) => {
      if (!R.fan || isOpen(R) || !R.fan.children.length) return;
      for (const other of racks) if (other !== R && isOpen(other)) shut(other);
      R.fan.inert = false; R.fan.dataset.open = "true"; R.opener.setAttribute("aria-expanded", "true");
      document.addEventListener("pointerdown", outside, true);
    };
    const fold = (R) => {
      if (!R.fan) return;
      delete R.fan.dataset.open; R.fan.inert = true; R.opener.setAttribute("aria-expanded", "false");
      if (!racks.some(isOpen)) document.removeEventListener("pointerdown", outside, true);
    };
    /** `R`'s arc folded away, the wheel's with it. */
    const shut = (R) => { if (R === wheelOn) wheelClose(); else fold(R); };
    const click = (e) => {
      const R = racks.find((q) => q.bar === e.currentTarget), b = e.target.closest("button");
      if (!b || !R.bar.contains(b)) return;
      tick(false);
      if (R === dice) told();
      if (b.dataset.arm) { choose(b.dataset.arm); shut(R); }
      else if (isOpen(R)) shut(R);
      else {
        // The only die, or the only weapon while a die is held, is taken with no arc; the only die in hand gives way to the weapon.
        const own = ownedOf(R), held = own.some((w) => w.id === purse.active), other = facing(guns);
        if (own.length > 1 || R === guns && held) unfold(R);
        else if (!held) choose(own[0].id);
        else if (other) choose(other.id);
      }
      b.blur();
    };
    const hover = (e) => {
      if (e.pointerType !== "mouse") return;
      const R = racks.find((q) => q.bar === e.currentTarget), b = e.target.closest("button");
      if (!b || !R.bar.contains(b) || (e.relatedTarget && b.contains(e.relatedTarget))) return;
      if (b === R.opener || isOpen(R)) tick(true);
    };
    // The pointer to the dice's button: gone for good once the button or its key is used, and not up under a die's card.
    const isSeen = () => { if (seen === null) { try { seen = localStorage.getItem(DICE_SEEN) === "1"; } catch { seen = false; } } return seen; };
    const told = () => { if (isSeen()) return; seen = true; try { localStorage.setItem(DICE_SEEN, "1"); } catch { /* A browser without storage keeps it for the page. */ } cueDraw(); };
    const cueDraw = () => {
      if (!cue) return;
      const on = !isSeen() && !dice.bar.hidden && !BL.keepDieTold.busy;
      cue.hidden = !on;
      if (on) dice.bar.dataset.cue = "true"; else delete dice.bar.dataset.cue;
    };
    // The wheel from the keyboard (`wheel`, Tab, pilot.js `tabKey`; the dice's by their key, `key`), the mouse left captured: the
    // row opens with the focus on the one in hand, and W A S D or the arrows move along it, each highlighted taken in
    // hand at once; the row closes `WHEEL_LINGER` seconds after the last of them, back to the fight, or at
    // once on Enter, Space, E, Tab again, a weapon's number or Escape. The dice's own key moves along theirs too, and
    // theirs folds away though nothing is moved, after `DICE_LINGER`. While it is open the selector (`wheelOn`) is a dialog, so
    // the movement keys reach it and not the Ooga (controls.js `uiKey`).
    const WHEEL_LINGER = 0.8, DICE_LINGER = 1.5;
    let wheelOn = null, wheelTimer = 0;
    const linger = (seconds) => { clearTimeout(wheelTimer); wheelTimer = setTimeout(wheelClose, seconds * 1000); };
    const wheelMove = (step) => {
      const list = Array.from(wheelOn.fan.children), at = Math.max(0, list.indexOf(document.activeElement)), b = list[(at + step + list.length) % list.length];
      b.focus({ preventScroll: true });
      tick(true);
      if (b.dataset.arm !== purse.active) choose(b.dataset.arm);
      linger(WHEEL_LINGER);
    };
    const wheelClose = () => {
      clearTimeout(wheelTimer); wheelTimer = 0;
      if (!wheelOn) return;
      const R = wheelOn, bar = R.bar;
      wheelOn = null;
      bar.removeAttribute("role"); bar.setAttribute("aria-label", R.name);
      bar.removeEventListener("keydown", wheelKey);
      if (bar.contains(document.activeElement)) document.activeElement.blur();
      fold(R);
    };
    const wheelTake = (b) => { if (b && b.dataset.arm) { tick(false); choose(b.dataset.arm); } wheelClose(); };
    const wheelKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.key === "Tab") return;
      const k = e.code, n = /^Digit[1-4]$/.test(k) ? +k.slice(5) : 0;
      // A key held down as the dice opened (running) moves nothing along them.
      if (e.repeat && wheelOn === dice) { e.preventDefault(); e.stopPropagation(); return; }
      if (k === "KeyW" || k === "KeyA" || k === "ArrowUp" || k === "ArrowLeft") wheelMove(-1);
      else if (k === "KeyS" || k === "KeyD" || k === "ArrowDown" || k === "ArrowRight" || n === DICE_KEY && wheelOn === dice) wheelMove(1);
      else if (k === "Enter" || k === "Space" || k === "KeyE") wheelTake(document.activeElement);
      else if (k === "Escape") wheelClose();
      else if (n) { wheelClose(); key(n); }
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    const wheelStart = (R) => {
      if (wheelOn) wheelClose();
      unfold(R);
      wheelOn = R;
      R.bar.setAttribute("role", "dialog"); R.bar.setAttribute("aria-label", `Choose a ${R.what}`);
      R.bar.addEventListener("keydown", wheelKey);
      Array.from(R.fan.children).find((b) => b.dataset.arm === facing(R).id).focus({ preventScroll: true });
    };
    const wheel = () => {
      if (!guns.bar || guns.bar.hidden) return false;
      if (wheelOn === guns) { wheelTake(document.activeElement); return true; }
      wheelStart(guns);
      tick(false);
      return true;
    };
    // A weapon's number (1 to 3): in hand at once if owned, else where to get it. The dice's (`DICE_KEY`): the die last used in
    // hand, and with more than one owned their arc open on it, the key moving along that while it is.
    const key = (n) => {
      if (!guns.bar) return false;
      if (n === DICE_KEY) {
        const w = facing(dice), was = isOpen(dice) && w && w.id === purse.active;
        if (!w) { if (hudToast) hudToast("Win a teleport die from the Frost Warden beneath Cold Storj, or by brewing the Twelve Words in the Alchemy Room"); return true; }
        told();
        if (w.id !== purse.active) { tick(false); choose(w.id); }
        if (ownedOf(dice).length > 1) { wheelStart(dice); if (was) wheelMove(1); else linger(DICE_LINGER); }
        return true;
      }
      const w = guns.wares[n - 1];
      if (!w) return false;
      if (purse.owns(w.id)) { if (purse.active !== w.id) { tick(false); choose(w.id); } }
      else if (hudToast) hudToast(w.quest ? `The ${w.name.toLowerCase()} is Aras-Son's reward for Frey's crystal` : `Buy the ${w.name.toLowerCase()} from Aras-Son in the Armory at the shipyard`);
      return true;
    };
    const drawRack = (R) => {
      const own = ownedOf(R), w = facing(R), active = purse.active, id = w && w.id;
      R.bar.hidden = !w;
      if (!w) shut(R);
      // The button: the one in hand, or the last that was.
      if (id !== R.shown) {
        R.shown = id;
        R.opener.replaceChildren();
        if (w) {
          const name = document.createElement("span"); name.textContent = R === dice ? "Dice" : w.short || w.name;
          R.opener.append(picture(id, PICTURE_PX), name, keyBadge(R === dice ? DICE_KEY : R.wares.indexOf(w) + 1));
        }
      }
      if (w) {
        const held = id === active, does = own.length > 1 || R === guns && held ? `choose a ${R.what}` : held ? "put it away" : "hold it";
        levelPips(R.opener, w);
        R.opener.title = `${w.name}${levelText(w)}${harm(w)} · ${does}`; R.opener.setAttribute("aria-label", `${w.name}${levelText(w)}${held ? ", in hand" : ""}: ${does}`);
        if (R === dice) { R.opener.dataset.active = String(held); R.opener.dataset.one = String(own.length < 2); }
      }
      // In the merchant's order, whatever order they were had in.
      let at = 0;
      for (const w of R.wares) {
        let b = R.fan.querySelector(`button[data-arm="${w.id}"]`);
        if (!own.includes(w)) { if (b) b.remove(); continue; }
        if (!b) {
          b = document.createElement("button"); b.type = "button"; b.className = "keep-arm keep-arm-choice"; b.dataset.arm = w.id;
          const name = document.createElement("span"); name.textContent = w.short || w.name;
          b.append(picture(w.id, PICTURE_PX), name);
          if (R === guns) b.append(keyBadge(R.wares.indexOf(w) + 1));
        }
        if (R.fan.children[at] !== b) R.fan.insertBefore(b, R.fan.children[at] || null);
        at++;
        const on = w.id === active;
        levelPips(b, w);
        b.dataset.active = String(on); b.setAttribute("aria-pressed", String(on)); b.title = `${w.name}${levelText(w)}${harm(w)}${on ? " · in hand" : ""}`;
        b.setAttribute("aria-label", `${w.name}${levelText(w)}`);
      }
    };
    const draw = () => {
      if (!guns.bar) return;
      // Kept as each is held, whatever took it in hand (a purchase, a reward, the saved purse).
      if (purse.active) (isDie(purse.active) ? dice : guns).last = purse.active;
      for (const R of racks) drawRack(R);
      cueDraw();
    };
    // The weapon in hand, in the primary's place, drawn; none puts the character's own club back and parks it.
    const arm = () => {
      if (!crew || !cave) return;
      const id = purse.active, w = cave.weapon;
      if (id) {
        crew.setClub(cave, armSpec(id, purse.level(id), cave.traits.height));
        w.primaryOwned = true;
        crew.selectWeapon(1, cave);
      }
      // And told to the land, for the other players to see it in this Ooga's hand.
      BL.keepLink.arm(id ? { id, level: purse.level(id) } : null);
      if (refresh) refresh();
    };
    const choose = (id) => { if (purse.setActive(id)) { arm(); draw(); } };
    // What is owned changed under the Ooga (a weapon taken back): the one in hand now, or the character's own club put
    // back and parked when none is left.
    const rearm = () => {
      if (crew && cave && !purse.active) { crew.selectWeapon(0, cave); crew.setClub(cave, null); cave.weapon.primaryOwned = false; BL.keepLink.arm(null); if (refresh) refresh(); }
      else arm();
      draw();
    };
    return {
      WARES, LEVELS, picture, skin: () => purse.active ? skinOf(purse.active) : null, choose, damageText, damageOf, upgradePrice, levelName, levelPrice, levelDamage, rearm, redraw: () => draw(), wheel, key,
      /** A die just won: the one the button shows and its key takes. */
      won(id) { dice.last = id; draw(); },
      /** Die `id` in hand from its card, the pointer to the button no longer needed. */
      take(id) { told(); tick(false); choose(id); },
      /** The pointer shown again, as at a first die (the Alchemy Room's test run). */
      unsee() { seen = false; try { localStorage.removeItem(DICE_SEEN); } catch { /* as above */ } },
      /** Whether more than one die is owned. */
      get many() { return ownedOf(dice).length > 1; },
      ware: (id) => WARES.find((w) => w.id === id) || null,
      get active() { return purse.active; },
      // `audio` gives the scene's sound for the clicks.
      bind(people, driven, onChange, audio = null, toast = null) {
        crew = people; cave = driven; refresh = onChange; sound = audio; hudToast = toast;
        cue = document.getElementById("keep-dice-cue");
        document.getElementById("keep-dice-cue-how").textContent = COARSE ? "Tap here" : `Press ${DICE_KEY}`;
        for (const R of racks) {
          R.bar = document.getElementById(R.id); R.opener = document.getElementById(`${R.id}-open`); R.fan = document.getElementById(`${R.id}-fan`);
          R.fan.inert = true; R.shown = undefined;
          R.bar.addEventListener("click", click); R.bar.addEventListener("pointerover", hover);
        }
        arm(); draw();
      },
      fold() { racks.forEach(shut); },
      spec: armSpec,
      // Back to the character's own club, unowned, before the scene gives back what it parked.
      release() {
        if (crew && cave) { crew.selectWeapon(0, cave); crew.setClub(cave, null); cave.weapon.primaryOwned = false; }
        wheelClose();
        for (const R of racks) {
          if (R.bar) { fold(R); R.bar.removeEventListener("click", click); R.bar.removeEventListener("pointerover", hover); R.bar.hidden = true; }
          R.bar = R.opener = R.fan = null;
        }
        if (cue) cue.hidden = true;
        crew = cave = refresh = sound = hudToast = cue = null;
      }
    };
  })();
  BL.keepArms = arms;
  // Other players' weapons as their Oogas hold and swing them here (both of the land's scenes, from the remote pool's
  // `posed`): the weapon their page last told the land (`BL.keepLink`'s `arm`) put in the hand as theirs is
  // (`armSpec`), and each attack they made (`strike`, from its `atk`) swung through with its own timings (crew.js
  // `strikeOf`), since the room's pose carries too short a swing for the Keep's cuts and casts.
  const remoteArms = BL.keepRemoteArms = (() => {
    const playing = new Map(), holds = new Map();
    // Back to the first move of its weapon's chain, as it stands between strikes.
    const settle = (cave) => { cave.weapon.loadCast = false; if (cave.placeClub) cave.clubSwing = cave.wandChain ? cave.chain[0] : cave.placeClub.swing; };
    const HOLD_MAX = 60;
    return {
      pose(cave, rec, dt, crew) {
        const a = BL.keepLink.armOf(rec.id), key = a && a.id ? `${a.id}:${a.level}` : "";
        // The crew's own Oogas carry the shoulder's turn the Keep's cuts read; another player's body is given one.
        if (!cave.shoulder) cave.shoulder = { yaw: 0 };
        if (cave.keepArm !== key && crew) { crew.setClub(cave, key ? armSpec(a.id, a.level, cave.traits.height) : null); cave.keepArm = key; cave.keepSkin = key ? skinAt(a.id, a.level) : null; cave.keepLevel = key ? a.level : 1; }
        BL.keepDie.hold(cave, a && !BL.keepDie.out(rec.id) ? a.id : null);
        // Their strike held drawn up, from its `hold` until it is let go.
        const h = holds.get(cave);
        if (h) {
          h.t += dt;
          const w = cave.weapon;
          if (!key || h.t > HOLD_MAX) { holds.delete(cave); settle(cave); return; }
          const s = BL.crew.strikeOf(cave, 0, "cast");
          cave.clubSwing = "cast"; w.primaryEquipped = true; w.loadCast = true; w.loadHeld = h.t;
          w.meleeHeld = true; w.meleeHeldTime = Math.min(1.24, h.t); w.meleeCharge = 0; w.meleeStrikeTime = s.strike; w.meleeTime = s.total;
          BL.crew.poseEquipment(cave, true, performance.now() / 1000);
          return;
        }
        const p = playing.get(cave);
        if (!p) return;
        p.t += dt;
        const w = cave.weapon;
        if (p.t >= p.total || !key) { playing.delete(cave); settle(cave); return; }
        w.primaryEquipped = true;
        cave.clubSwing = p.kind;
        if (p.kind === "combo") w.comboStep = Math.max(0, Math.min(3, p.step));
        w.meleeHeld = false; w.meleeHeldTime = 0; w.meleeCharge = p.charge; w.meleeStrikeTime = p.strike; w.meleeTime = Math.max(1e-4, p.total - p.t);
        BL.crew.poseEquipment(cave, true, performance.now() / 1000);
      },
      /** An attack another player made (`atk`), swung on their Ooga from now: a cut or a cast, the fourth step raised
       *  (`charge`) or cut short, and a strike held drawn up, let go as a cast unless it is the maul's, whose slam is
       *  told as the cut it is. */
      strike(cave, m) {
        if (!cave || !cave.keepArm || m.k === "portal" || m.k === "portalshut") return;
        if (m.k === "hold") { playing.delete(cave); holds.set(cave, { t: 0 }); return; }
        if (m.k === "blast") return;
        const p = playing.get(cave);
        // The ball a held strike throws is told as it leaves the hand, its throw already on its way since `unhold`.
        if (m.k === "cast" && p && p.loosed) { p.loosed = false; return; }
        holds.delete(cave); settle(cave);
        if (m.k === "cancel") { playing.delete(cave); return; }
        if (m.k === "unhold" && (m.w === "axe" || p)) return;
        // Thrown from where it was held (the top sword's, from over the head).
        cave.weapon.loadCast = m.k === "unhold";
        const s = BL.crew.strikeOf(cave, m.step, m.k === "cast" || m.k === "unhold" ? "cast" : undefined);
        playing.set(cave, { t: 0, kind: s.kind, strike: s.strike, total: s.total, step: m.step, charge: m.charge || 0, loosed: m.k === "unhold" });
      },
      clear() { playing.clear(); holds.clear(); }
    };
  })();
  // The weapon's attacks out of combat too (carry: the orbit, the shoulder or first person), with the mouse. A click that
  // is no drag strikes as combat's does, through the scene's tap (`tap`: on anything but what the tap is for, `TAPPED`); a press held still
  // for `hold` s is a held strike (the wand's and the maul's loadup, a charged blow), let go with the button. A drag
  // still turns the view, and a click on anything else is still that thing's. Touch keeps its own buttons.
  const CARRY_STRIKE = { hold: 0.22, still: 7 };
  // What a click in the yard is for rather than a strike: the things its tap answers.
  const TAPPED = new Set(["keep-arch", "keep-helm", "keep-cannon", "keep-ferry", "keep-guard", "keep-swboard", "keep-crystal", "keep-station"]);
  const carryStrike = (canvas, signal, pilot) => {
    const c = { down: false, x: 0, y: 0, t: 0, held: false, used: false };
    const cave = () => { const me = pilot.player; return me && me.weapon.primaryEquipped && !me.weapon.aiming && !me.camp.seat && !me.grabbedBy ? me : null; };
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.pointerType === "touch" || !cave()) return;
      c.down = true; c.x = e.clientX; c.y = e.clientY; c.t = 0; c.held = false; c.used = false;
    }, { signal });
    canvas.addEventListener("pointermove", (e) => {
      if (c.down && !c.held && Math.hypot(e.clientX - c.x, e.clientY - c.y) > CARRY_STRIKE.still) c.down = false;
    }, { signal });
    const up = (e) => {
      if (e.button !== 0 && e.type === "pointerup") return;
      if (c.held) { pilot.weaponAction(e.type === "pointercancel" ? "weapon-primary-cancel" : "weapon-primary-up"); c.used = true; }
      c.down = c.held = false;
    };
    canvas.addEventListener("pointerup", up, { signal });
    canvas.addEventListener("pointercancel", up, { signal });
    return {
      // Held still long enough, the press becomes a held strike.
      tick: (dt) => {
        if (!c.down || c.held) return;
        if (!cave()) { c.down = false; return; }
        if ((c.t += dt) >= CARRY_STRIKE.hold) { c.held = pilot.weaponAction("weapon-primary-down"); if (!c.held) c.down = false; }
      },
      // A click that is no drag: one strike. True when it struck.
      tap: () => {
        if (c.used || c.held) { c.used = false; return true; }
        if (!cave()) return false;
        return pilot.weaponAction("weapon-primary");
      },
    };
  };
  BL.keepCarryStrike = carryStrike;
  BL.keepCarryStrike.TAPPED = TAPPED;
  // A blow taken knocks the view (foeWorld's `shake`): `amp` m to one side and down, swinging back and forth `swings`
  // times as it settles over `time` s. Not for a visitor who asks for less motion.
  const KNOCK = { time: 0.32, amp: 0.16, swings: 2, t: 0, side: 1 };
  const LESS_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
  const health = (() => {
    let el = null, bar = null, side = null, flash = null, count = null, shown = -1, world = null, wardUntil = 0, top = HEALTH;
    // The most the visitor may have, which their level raises (keep-progress.js `healthAt`).
    const maxHp = () => PROG.healthAt(progress.level);
    const draw = () => {
      const hp = world.keepHealth;
      if (hp * 100 + top === shown) return;
      // A point gained: the meter's icon swells once, softly.
      if (shown >= 0 && hp > Math.floor(shown / 100)) { const face = count.parentNode; el.removeAttribute("data-hit"); face.removeAttribute("data-pulse"); void face.offsetWidth; face.dataset.pulse = "1"; }
      shown = hp * 100 + top;
      el.style.setProperty("--hp", String(hp / top)); el.dataset.low = String(hp <= 3); count.textContent = String(hp);
      el.setAttribute("aria-valuenow", String(hp)); el.setAttribute("aria-valuetext", `${hp} of ${top}`); el.setAttribute("aria-valuemax", String(top));
    };
    return {
      get MAX() { return maxHp(); },
      show(w) {
        world = w; top = maxHp();
        if (!Number.isInteger(world.keepHealth) || world.keepHealth < 1 || world.keepHealth > top) world.keepHealth = top;
        sync.load();
        bar = document.getElementById("keep-status"); side = document.getElementById("keep-side"); el = document.getElementById("keep-health"); count = document.getElementById("keep-health-count"); flash = document.getElementById("keep-hurt");
        // The column's icons, from the land's art (keep-icon-data.js), set once.
        for (const img of side.querySelectorAll("img[data-keep-icon]")) if (!img.src) { img.src = ICONS[img.dataset.keepIcon]; fitIcon(img, img.dataset.keepIcon); }
        flash.hidden = false; shown = -1; bar.hidden = side.hidden = false; draw(); purse.show();
        // Hover labels keep over the menu while it runs along the foot of the view (hud.js `tooltipFloor`).
        BL.hud.tooltipFloor = getComputedStyle(side).flexDirection === "row" ? TIP_FLOOR : 0;
      },
      hide() { sync.flush(); BL.hud.tooltipFloor = 0; if (el) { bar.hidden = side.hidden = flash.hidden = true; el.removeAttribute("data-hit"); flash.removeAttribute("data-hit"); count.parentNode.removeAttribute("data-pulse"); } KNOCK.t = 0; el = bar = side = flash = count = world = null; },
      get value() { return world ? world.keepHealth : top; },
      // `n` hit points off (one unless said); true when that was the last.
      // A while nothing can hurt the visitor (the wand's rune): `ward(s)`, and `warded` while it lasts.
      ward(seconds) { wardUntil = performance.now() + seconds * 1000; },
      get warded() { return performance.now() < wardUntil; },
      hit(n = 1) {
        if (performance.now() < wardUntil) return false;
        world.keepHealth = Math.max(0, world.keepHealth - n); draw();
        for (const n of [el, flash]) { n.removeAttribute("data-hit"); void n.offsetWidth; n.dataset.hit = "1"; }
        if (!LESS_MOTION.matches) { KNOCK.t = KNOCK.time; KNOCK.side = Math.random() < 0.5 ? -1 : 1; }
        return world.keepHealth === 0;
      },
      fill() { top = maxHp(); world.keepHealth = top; world.keepRegen = 0; draw(); },
      // A level gained: the health it adds, at once.
      levelled() { if (!world) return; const m = maxHp(); world.keepHealth = Math.min(m, world.keepHealth + Math.max(0, m - top)); top = m; draw(); },
      // A hit point back for every `REGEN` seconds spent short of full, in either of the land's scenes.
      tick(dt) {
        sync.tick(dt);
        // The level card's face, once the Ooga driven is there (it is made after the card is shown) and if it changes.
        levelCard.refresh();
        if (world && top !== maxHp()) { top = maxHp(); world.keepHealth = Math.min(world.keepHealth, top); draw(); }
        if (!world || world.keepHealth >= top) { if (world) world.keepRegen = 0; return; }
        world.keepRegen = (world.keepRegen || 0) + dt;
        if (world.keepRegen >= REGEN) { world.keepRegen -= REGEN; world.keepHealth += 1; draw(); }
      },
      report(down = false) { BL.net.setHealth(world.keepHealth * 100 / top, down); },
    };
  })();
  BL.keepHealth = health;
  // The land's quests, each the visitor's own: a line of steps taken in order, kept in localStorage `ooga-keep-quests`
  // (checked on load), as the land's bananas are. A quest not yet accepted has no step. The first, Frey's Crystal: Frey,
  // before the castle, asks for the orange crystal on the small island's far beach, and for it sends the
  // visitor to Aras-Son in the Armory at the shipyard, who gives them a sword (`WARES`, its `quest`).
  const QUEST_KEY = "ooga-keep-quests";
  const QUESTS = [{
    id: "crystal", title: "Frey's Crystal", giver: "Frey", steps: ["active", "carrying", "reward", "done"],
    text: {
      active: "Fetch the orange crystal from the back of the small island, behind the portal, and bring it to Frey, before the drawbridge on Citadel Island.",
      carrying: "You have the crystal. Bring it to Frey, before the drawbridge on Citadel Island.",
      reward: "Cross the drawbridge into the courtyard, go out over the west bridge and down the stairs to the shipyard. The Armory is the hall on your left. Tell Aras-Son Frey sent you.",
      done: "Aras-Son gave you a sword. Go to Old Gunnar, the shipwright, in his hall on the shipyard's quay to learn how to sail."
    }
  }, {
    // Cannon Basics: Old Gunnar's first, which Red Sails waits on. The visitor rows out to Outpost Island and climbs one of
    // its towers to the cannon at the top, and three raiders come for that tower one at a time (`TOWER_QUEST`); the
    // other towers hold their fire on them. Sink all three to finish; the tower brought down, it fails and Gunnar hauls
    // the visitor back to the shipyard to try again.
    id: "cannon", title: "Cannon Basics", giver: "Old Gunnar", steps: ["tower", "battle", "report", "done"],
    text: {
      tower: "Take the rowboat moored along the shipyard's quay and row to Outpost Island, north of Cold Storj, with Old Gunnar's longships as your escort. Climb one of its eight towers to the cannon at the top.",
      battle: COARSE ? "Raiders are coming for your tower, one at a time. Man the cannon (tap CANNON beside it), look to aim and tap FIRE. Sink all three before they bring the tower down."
        : "Raiders are coming for your tower, one at a time. Man the cannon (press Space Bar beside it), aim with the mouse and click to fire. Sink all three before they bring the tower down.",
      report: "All three raiders are sunk. Go back to Old Gunnar in his hall by the bridge and hand it in.",
      done: "Old Gunnar trusts you with a cannon, and any small longship is yours to sail."
    }
  }, {
    // Red Sails: Old Gunnar's second, once Cannon Basics is done. He teaches the small longship and sends the visitor out
    // to sea after three raiders under red sails. The great longships and the galleon are
    // bought from him.
    id: "sails", title: "Red Sails", giver: "Old Gunnar", steps: ["helm", "hunt", "report", "done"],
    text: {
      helm: COARSE ? "Take the small longship's wheel. She lies along the north side of the shipyard's pier, straight out from Old Gunnar's hall: walk out along the pier to the wheel on her deck and tap HELM."
        : "Take the small longship's wheel. She lies along the north side of the shipyard's pier, straight out from Old Gunnar's hall: walk out along the pier to the wheel on her deck and press Space (HELM).",
      hunt: COARSE ? "Sail west, out to sea, and find the three ships with red sails (RED SAILS stands in the sky over each). The left stick sails and steers. Tap the water beside her to fire that side's guns. Her four buttons are full sail, quick repair, smoke screen and ram. Sink all three."
        : "Sail west, out to sea, and find the three ships with red sails (RED SAILS stands in the sky over each). W and S sail, A and D steer. Point the mouse at the water beside her and click or press Space to fire that side's guns. 1 full sail, 2 quick repair, 3 smoke screen, 4 ram. Sink all three.",
      report: "All three red-sailed ships are sunk. Sail back to the shipyard and tell Old Gunnar in his hall by the bridge.",
      done: "Old Gunnar trusts you at a helm. The great longships and the galleon are his to sell. Aras-Son has blades to sell in the Armory, the hall across the stairs from his."
    }
  }, {
    // Old Gunnar's, at his hall in the shipyard, one after another (`GUNNAR`, keep-progress.js `QUEST_GATE`): each
    // is handed in at his counter for its experience and bananas. Clear the Lanes, The Red Galleon and Break the Wall ask
    // the visitor's own sinkings or towers (`haul`); Siege of Outpost is a battle (`SIEGE`).
    id: "lanes", title: "Clear the Lanes", giver: "Old Gunnar", steps: ["hunt", "report", "done"],
    text: {
      hunt: "Raiders are fouling the lanes. Sink five of them with your own guns: black sails, red sails or BIG BTC's all count. Then go back to Old Gunnar in his hall by the bridge.",
      report: "Five raiders sunk. Go back to Old Gunnar in his hall by the bridge and hand it in.",
      done: "The lanes are clearer. Old Gunnar paid you for it."
    }
  }, {
    // Siege of Outpost: BIG BTC's longships, small and great, come for Outpost Island's eight towers in two waves. Sink
    // them all to win; every tower down and it is lost, to try again.
    id: "outpost", title: "Siege of Outpost", giver: "Old Gunnar", steps: ["sail", "battle", "report", "done"],
    text: {
      sail: "BIG BTC's longships are coming for Outpost Island, north of Cold Storj. Sail there and sink every one of them before they bring down all eight of its towers.",
      battle: "BIG BTC is attacking Outpost Island! Sink their longships with your ship's guns or a tower's cannon. They turn their guns on you when you come within range. If all eight towers fall, Outpost is lost.",
      report: "Outpost Island held. Go back to Old Gunnar in his hall by the bridge and hand it in.",
      done: "Outpost Island still stands. Old Gunnar paid you for it."
    }
  }, {
    id: "wall", title: "Break the Wall", giver: "Old Gunnar", steps: ["hunt", "report", "done"],
    text: {
      hunt: "BIG BTC rings its island, far to the east, with a wall of cannon turrets. Bring down three of them with your own cannon balls, then report to Old Gunnar in his hall by the bridge.",
      report: "Three of BIG BTC's turrets are down. Go back to Old Gunnar in his hall by the bridge and hand it in.",
      done: "BIG BTC's wall has holes in it now. Old Gunnar paid you for it."
    }
  }, {
    id: "redgalleon", title: "The Red Galleon", giver: "Old Gunnar", steps: ["hunt", "report", "done"],
    text: {
      hunt: "Two of BIG BTC's great red galleons rove the waters round its island. Sink one with your own guns and bring word to Old Gunnar in his hall by the bridge.",
      report: "A red galleon is on the bottom. Go back to Old Gunnar in his hall by the bridge and hand it in.",
      done: "Old Gunnar has never seen a red galleon sunk before. He paid you well for it."
    }
  }, {
    id: "galleons", title: "Galleon Hunt", giver: "Old Gunnar", steps: ["hunt", "report", "done"],
    text: {
      hunt: "Sink three of BIG BTC's red galleons, which rove the waters round its island, and three of the raiders' black-sailed galleons, far out on the open sea, all with your own guns. Then go back to Old Gunnar in his hall by the bridge.",
      report: "Six galleons are on the bottom. Go back to Old Gunnar in his hall by the bridge and hand it in.",
      done: "Three red galleons and three black ones sunk. Old Gunnar paid you the best he has."
    }
  }, {
    // The two that open the dice (`ware`), each once Clear the Lanes is done (`diceOffer`) and finished as its dice is taken
    // (`diceWon`). Frey's opens the Alchemy Room's cauldron (keep-alchemy.js), the blue mage's the Frost Warden's arena
    // (scene-keep-halls.js `arenaLife`).
    id: "citadel", title: "The Citadel Dice", giver: "Frey", ware: "cdie", steps: ["active", "done"],
    text: {
      active: "Go to the great cauldron in the Alchemy Room, on the keep's third level, and begin the Twelve Words. Brew them right to win the Citadel Dice.",
      done: "The Citadel Dice is yours. Throw it anywhere in Valhodl to open a portal back to Citadel Island."
    }
  }, {
    id: "frost", title: "The Blue Dice", giver: "The Blue Mage", ware: "die", steps: ["active", "done"],
    text: {
      active: "Go into Cold Storj's great cave and down into the caves beneath it. Cross the bridge, pass the ice village and beat the Frost Warden in his arena to win the Teleportation Dice.",
      done: "The Teleportation Dice is yours. Throw it anywhere in Valhodl to open a portal to Cold Storj's dock."
    }
  }];
  // (`shards` is in old saves, a quest Aras-Son gave until its island went: no new quest takes that id.)
  const QUEST_BY_ID = new Map(QUESTS.map((q) => [q.id, q]));
  const quests = (() => {
    let save = null;
    const subs = new Set();
    const load = () => {
      const out = {};
      try {
        const raw = JSON.parse(localStorage.getItem(QUEST_KEY) || "null");
        if (raw && typeof raw === "object") for (const q of QUESTS) if (q.steps.includes(raw[q.id])) out[q.id] = raw[q.id];
      } catch { /* A browser without storage keeps them for the page. */ }
      return out;
    };
    const state = () => save || (save = load());
    const changed = () => {
      try { localStorage.setItem(QUEST_KEY, JSON.stringify(save)); } catch { /* as above */ }
      keepDirty(true);
      for (const fn of subs) fn();
    };
    return {
      QUESTS,
      /** The quest's step, or null before it is accepted. */
      stage: (id) => state()[id] || null,
      /** Takes quest `id` on at its first step; true when it did. */
      accept(id) { const q = QUEST_BY_ID.get(id); if (!q || state()[id]) return false; state()[id] = q.steps[0]; changed(); return true; },
      /** Moves quest `id` on to step `to`, only from the step before it; true when it did. */
      advance(id, to) {
        const q = QUEST_BY_ID.get(id), at = state()[id];
        if (!q || !at || q.steps.indexOf(to) !== q.steps.indexOf(at) + 1) return false;
        state()[id] = to; changed(); return true;
      },
      /** Puts quest `id` back to an earlier step (a failed or abandoned try); true when it did. */
      set(id, to) {
        const q = QUEST_BY_ID.get(id), at = state()[id];
        if (!q || !at || q.steps.indexOf(to) < 0 || q.steps.indexOf(to) >= q.steps.indexOf(at)) return false;
        state()[id] = to; changed(); return true;
      },
      /** Every quest back to not yet accepted (the quest log's reset, on a debug page). */
      reset() { save = {}; changed(); },
      /** Quest `id` alone back to not yet accepted (its own Reset in the quest log, on a debug page). */
      forget(id) { if (!state()[id]) return false; delete state()[id]; changed(); return true; },
      /** The steps kept, for the account's saved copy, and that copy taken in their place. */
      snapshot: () => state(),
      replace(raw) { try { localStorage.setItem(QUEST_KEY, JSON.stringify(raw)); } catch { /* as above */ } save = null; for (const fn of subs) fn(); },
      /** Whether any accepted quest is still under way. */
      get active() { return QUESTS.some((q) => { const at = state()[q.id]; return !!at && at !== q.steps[q.steps.length - 1]; }); },
      subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }
    };
  })();
  // The quests that open a dice (`QUESTS`' `ware`). `diceOffer`: "done" or "active" as the quest stands, "owned" for one who has
  // the dice without it, "locked" till Clear the Lanes is done (`lanes`) or, for Frey's, her crystal is hers, else "open".
  const ownsDice = (id) => purse.snapshot().owned.includes(QUEST_BY_ID.get(id).ware);
  quests.diceOffer = (id) => quests.stage(id) || (ownsDice(id) ? "owned" : quests.stage("lanes") !== "done" || id === "citadel" && quests.stage("crystal") !== "done" ? "locked" : "open");
  /** Whether what the quest opens is open to this visitor: it is taken, done, or its dice already theirs. */
  quests.diceOpen = (id) => !!quests.stage(id) || purse.owns(QUEST_BY_ID.get(id).ware);
  /** What a visitor shut out of it is told. */
  quests.diceTurned = (id) => {
    const lanes = quests.stage("lanes") !== "done";
    if (id === "frost") return lanes ? "Finish Clear the Lanes for Old Gunnar, then see the Blue Mage on Cold Storj's dock" : "See the Blue Mage on Cold Storj's dock first";
    return lanes ? "Finish Clear the Lanes for Old Gunnar, then see Frey before the drawbridge" : "See Frey before the drawbridge first";
  };
  /** Its dice taken: the quest done and its bananas paid (its experience by `payQuests`), once. Answers what `diceTell` says, or null. */
  quests.diceWon = (id) => {
    if (!quests.advance(id, "done")) return null;
    const pay = PROG.QUEST_BANANAS[id];
    purse.add(pay);
    return { title: QUEST_BY_ID.get(id).title, pay };
  };
  quests.diceTell = (won, sound, toast) => { banner("Quest complete", won.title); if (sound) sound.quest(); toast(`${won.pay} bananas for the quest.`); };
  // One under way whose dice was won on another device is done; after the account's copy has been taken in whole.
  quests.subscribe(() => queueMicrotask(() => { for (const q of QUESTS) if (q.ware && quests.stage(q.id) === "active" && ownsDice(q.id)) quests.diceWon(q.id); }));
  // Old Gunnar's quests in turn: first his two lessons (`lesson`: Cannon Basics, which gives the small longship, and Red
  // Sails, pitched in the talk window too, `LESSONS`, with a `hint` once taken; they pay no bananas), then each after the
  // one before (the first after Cannon Basics), each from its ship level (keep-progress.js `QUEST_GATE`), and how many of what it asks: raiders
  // sunk, a BIG BTC galleon sunk, BIG BTC's turrets down, red and black galleons sunk (`parts`, each counted apart; Siege of
  // Outpost counts nothing: `siege`). `offer` is what he says
  // of it before it is taken.
  const GUNNAR = [
    { id: "cannon", need: 0, lesson: true, offer: "Nobody takes a ship of mine who can't work a gun. Row to Outpost Island, climb a tower to its cannon and sink the three raiders that come. The small longship is yours for it.", hint: "Take a rowboat out to Outpost Island, north of Cold Storj, and climb a tower" },
    { id: "sails", after: "cannon", need: 0, lesson: true, offer: "Now let's see what you do with a deck under you. Take the small longship out west and sink three raiders under red sails.", hint: "Walk out along the pier to the small longship's wheel and take it" },
    { id: "lanes", after: "cannon", need: 5, offer: "Raiders are fouling the lanes round the shipyard. Sink five of them with your own guns and I'll make it worth your while." },
    { id: "outpost", after: "lanes", need: 0, siege: true, offer: "BIG BTC's longships are massing to strike Outpost Island. Get out there and sink every one before its towers fall." },
    { id: "redgalleon", after: "outpost", need: 1, offer: "BIG BTC sails two great red galleons round its island. Sink one, and you'll have done what no shipwright's seen." },
    { id: "wall", after: "redgalleon", need: 3, offer: "BIG BTC's island in the far east is ringed with cannon turrets. Bring down three of them with your own shot." },
    // Two counts kept apart (`parts`): BIG BTC's red galleons and the raiders' black ones, three of each.
    { id: "galleons", after: "wall", need: 6, parts: { red: 3, black: 3 }, offer: "Galleons are the sea's great guns. Sink three of BIG BTC's red ones and three of the raiders' black ones, and you're the best hand I've had." }
  ];
  /** Whether Gunnar gives quest `id` now: "open", "after" (the one before it is not done), "level" (the ship level is
   *  short), or its step once taken. */
  const gunnarOffer = (id) => {
    const at = quests.stage(id);
    if (at) return at;
    const G = GUNNAR.find((q) => q.id === id);
    if (G.after && quests.stage(G.after) !== "done") return "after";
    return PROG.canTakeQuest(progress.state, id).ok ? "open" : "level";
  };
  // How far along each of Gunnar's quests is (kept in localStorage `ooga-keep-wright`, checked on load), counting only
  // while that quest is at `hunt`; each met moves it on to `report`.
  const HAUL_KEY = "ooga-keep-wright";
  const haul = (() => {
    let save = null;
    const state = () => {
      if (save) return save;
      save = {};
      try {
        const raw = JSON.parse(localStorage.getItem(HAUL_KEY) || "null");
        for (const G of GUNNAR) {
          if (raw && Number.isInteger(raw[G.id]) && raw[G.id] >= 0) save[G.id] = Math.min(G.need, raw[G.id]);
          for (const k in G.parts || {}) { const key = G.id + "." + k; if (raw && Number.isInteger(raw[key]) && raw[key] >= 0) save[key] = Math.min(G.parts[k], raw[key]); }
        }
      } catch { /* A browser without storage keeps it for the page. */ }
      return save;
    };
    const store = () => { try { localStorage.setItem(HAUL_KEY, JSON.stringify(save)); } catch { /* as above */ } };
    // One more toward quest `id` (toward its part `part`, where it keeps them apart, a part already full counting nothing).
    const add = (id, what, part) => {
      if (quests.stage(id) !== "hunt") return;
      const G = GUNNAR.find((q) => q.id === id), T = state();
      let n, of = G.need;
      if (part) {
        const key = id + "." + part, had = T[key] || 0;
        of = G.parts[part];
        if (had >= of) return;
        n = T[key] = had + 1;
        T[id] = Object.keys(G.parts).reduce((sum, k) => sum + (T[id + "." + k] || 0), 0);
      } else n = T[id] = Math.min(G.need, (T[id] || 0) + 1);
      store();
      if (T[id] >= G.need && quests.advance(id, "report")) {
        banner("Quest updated", QUEST_BY_ID.get(id).title);
        if (audio) audio.quest();
        if (hud) hud.toast(`${QUEST_BY_ID.get(id).title}: done! Go back to Old Gunnar in his hall by the bridge.`);
      } else if (hud) hud.toast(`${QUEST_BY_ID.get(id).title}: ${n} of ${of} ${what}`);
    };
    return {
      count: (id) => state()[id] || 0,
      /** How far along part `part` of quest `id` is. */
      part: (id, part) => state()[id + "." + part] || 0,
      /** A raider sunk by the visitor's own guns, of class `cls`, BIG BTC's or not. */
      sunk(cls, bigBtc) {
        add("lanes", "raiders sunk");
        if (cls === "galleon" && bigBtc) add("redgalleon", "red galleon sunk");
        if (cls === "galleon") add("galleons", bigBtc ? "BIG BTC galleons sunk" : "raider galleons sunk", bigBtc ? "red" : "black");
      },
      /** One of BIG BTC's turrets brought down by the visitor's own shot. */
      tower() { add("wall", "turrets down"); },
      start(id) { const T = state(), G = GUNNAR.find((q) => q.id === id); T[id] = 0; for (const k in (G && G.parts) || {}) T[id + "." + k] = 0; store(); },
      reset() { save = {}; store(); }
    };
  })();
  /** Takes on Gunnar's quest `id` when he gives it. */
  const gunnarTake = (id) => {
    if (gunnarOffer(id) !== "open" || !quests.accept(id)) return false;
    haul.start(id);
    questStarted(id);
    const G = GUNNAR.find((q) => q.id === id);
    if (G.hint) hud.hint(G.hint, 7000);
    return true;
  };
  /** Hands in Gunnar's quest `id` once met: done, its experience paid (`payQuests`) and its bananas, where it has any. */
  const gunnarHandIn = (id) => {
    if (!quests.advance(id, "done")) return false;
    const pay = PROG.QUEST_BANANAS[id];
    if (pay) purse.add(pay);
    banner("Quest complete", QUEST_BY_ID.get(id).title);
    if (audio) audio.quest();
    if (hud && pay) hud.toast(`Old Gunnar pays you ${pay} bananas.`);
    return true;
  };
  // A conversation in a window (`#keep-talk`): the speaker's name on the awning over a line, a page at a time, Next between
  // them and on the last either Close or the choices it offers. A choice answers `pick(value)` once the window has
  // closed; ✕, Escape or a press outside it closes with no answer. `onClose` hears every close, to let the Ooga go.
  const talk = (() => {
    let dialog = null, who = null, lead = null, line = null, row = null, close = null, pages = null, at = 0, pick = null, onClose = null;
    const button = (label, value, main) => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = label; b.dataset.value = value;
      if (main) b.dataset.main = "1";
      return b;
    };
    const draw = () => {
      const p = pages[at], last = at === pages.length - 1;
      line.textContent = p.text;
      lead.hidden = !p.lead;
      if (p.lead) { lead.firstElementChild.textContent = p.lead.title; lead.lastElementChild.textContent = p.lead.about; }
      row.replaceChildren();
      if (last && p.choices) for (const c of p.choices) row.append(button(c.label, c.value, c.main));
      else row.append(button(last ? "Close" : "Next", last ? "close" : "next", true));
      row.firstChild.focus();
    };
    const click = (e) => {
      const b = e.target.closest("button[data-value]");
      if (!b) return;
      if (b.dataset.value === "next") { at++; draw(); return; }
      const fn = pick, value = b.dataset.value;
      pick = null; shut();
      if (fn && value !== "close") fn(value);
    };
    const shut = () => { if (dialog && dialog.open) dialog.close(); };
    const closed = () => {
      dialog.removeEventListener("close", closed); dialog.removeEventListener("click", outside); row.removeEventListener("click", click); close.removeEventListener("click", shut);
      pages = pick = null;
      const fn = onClose; onClose = null;
      if (fn) fn();
    };
    const outside = (e) => { if (e.target === dialog) shut(); };
    return {
      get open() { return !!(dialog && dialog.open); },
      /** Opens the window on `pages` ({ text, choices?, lead? }, `lead` { title, about } large over the text) spoken by `name`. */
      show(name, list, answer, after) {
        if (dialog && dialog.open) return false;
        dialog = document.getElementById("keep-talk"); who = document.getElementById("keep-talk-name"); lead = document.getElementById("keep-talk-lead"); line = document.getElementById("keep-talk-line"); row = document.getElementById("keep-talk-actions"); close = document.getElementById("keep-talk-close");
        pages = list; at = 0; pick = answer; onClose = after;
        who.textContent = name;
        row.addEventListener("click", click); close.addEventListener("click", shut); dialog.addEventListener("close", closed); dialog.addEventListener("click", outside);
        dialog.showModal(); BL.keepStall.menu.dress(dialog); draw();
        return true;
      },
      shut
    };
  })();
  BL.keepTalk = talk;
  // The quest log: the Quests button beside the health and bananas (`#keep-quests-open`, a dot on it while a quest is
  // under way) opens `#keep-quests`, each accepted quest with whether it is under way or done and what to do now.
  // Shown and hidden with the status by each of the land's scenes, which hand it `hold` to stop the Ooga while it is open.
  // On a debug page its Reset quests (`#keep-quests-reset`) starts every quest over while the land is built: none
  // accepted, the crystal back on its beach, and whatever a quest gave (the sword) taken back, and the ice die with it.
  const questBook = (() => {
    let opener = null, dialog = null, list = null, close = null, hold = null, unsubscribe = null, reset = null, note = null, land = null;
    const DEBUG = new URLSearchParams(location.search).get("debug") === "1";
    const resetAll = () => {
      if (scene) scene.cannon = scene.siege = null;
      land.keepRedSunk = [];
      BL.keepAlchemy.drop(land);
      quests.reset();
      haul.reset();
      if (scene) { scene.gunnarMet = false; scene.gunnarTold = null; }
      let took = false;
      for (const w of WARES) if ((w.quest || w.found) && purse.forget(w.id)) took = true;
      if (purse.resetLevels()) took = true;
      // And the levels: experience, mastery, ships and their upgrades.
      progress.reset();
      if (took) arms.rearm();
      note.textContent = "Quests reset. Speak with Frey to start again.";
      reset.blur();
    };
    // One quest back to not yet accepted, and what it gave or had under way with it: the sword for Frey's crystal, a
    // battle at Outpost, the red ships sunk, Old Gunnar's count; and its experience paid forgotten, so
    // done again it pays again.
    const resetOne = (id) => {
      // The Alchemy Room's, which is not kept with the rest.
      if (!QUEST_BY_ID.has(id)) { const Q = BL.keepAlchemy.QUESTS.find((q) => q.id === id); BL.keepAlchemy.drop(land); if (purse.forget(Q.ware)) arms.rearm(); changed(); note.textContent = `${Q.name} reset.`; return; }
      if (!quests.forget(id)) return;
      if (scene && id === "cannon") scene.cannon = null;
      if (scene && id === "outpost") scene.siege = null;
      if (id === "sails") world.keepRedSunk = [];
      if (GUNNAR.some((G) => G.id === id)) haul.start(id);
      if (scene && GUNNAR.some((G) => G.id === id)) { scene.gunnarMet = false; scene.gunnarTold = null; }
      let took = false;
      const Q = QUEST_BY_ID.get(id);
      if (id === "citadel") BL.keepAlchemy.drop(land);
      for (const w of WARES) if ((w.quest === id || w.id === Q.ware) && purse.forget(w.id)) took = true;
      if (took) arms.rearm();
      progress.unpay(id);
      note.textContent = `${QUEST_BY_ID.get(id).title} reset.`;
    };
    const pickReset = (e) => { const b = e.target.closest("button[data-reset]"); if (b) { resetOne(b.dataset.reset); b.blur(); } };
    const mark = () => { if (opener) { const Q = BL.keepAlchemy.book(land); opener.dataset.active = String(quests.active || !!Q && !Q.done); } };
    const draw = () => {
      if (!dialog || !dialog.open) return;
      list.replaceChildren();
      const put = (id, name, done, about) => {
        const item = document.createElement("li"), head = document.createElement("div"), title = document.createElement("span"), chip = document.createElement("span"), text = document.createElement("p");
        head.className = "keep-quest-head"; title.className = "keep-wright-name"; title.textContent = name;
        chip.className = "keep-quest-chip"; chip.dataset.done = String(done); chip.textContent = done ? "Complete" : "Active";
        text.className = "keep-wright-about"; text.textContent = about;
        head.append(title, chip);
        if (DEBUG) { const r = document.createElement("button"); r.type = "button"; r.className = "keep-wright-small"; r.dataset.reset = id; r.textContent = "Reset"; r.setAttribute("aria-label", `Reset ${name}`); head.append(r); }
        item.append(head, text); list.append(item);
      };
      // The Alchemy Room's (keep-alchemy.js), which lives with the page and is kept nowhere.
      // Frey's quest speaks for it while that is under way or done.
      const brew = BL.keepAlchemy.book(land), hers = quests.stage("citadel");
      if (brew && !brew.done && hers !== "active") put(brew.id, brew.title, false, brew.text);
      for (const q of QUESTS) { const at = quests.stage(q.id); if (at) put(q.id, q.title, at === q.steps[q.steps.length - 1], q.id === "citadel" && at === "active" && brew && !brew.done ? brew.text : q.text[at]); }
      if (brew && brew.done && !hers) put(brew.id, brew.title, true, brew.text);
      if (!list.children.length) {
        const item = document.createElement("li");
        item.textContent = "No quests yet. Speak with Frey, before the drawbridge on Citadel Island.";
        list.append(item);
      }
    };
    const shut = () => { if (dialog && dialog.open) dialog.close(); };
    const closed = () => { if (hold) hold(false); };
    const outside = (e) => { if (e.target === dialog) shut(); };
    const openBook = () => {
      opener.blur();
      if (dialog.open) return;
      note.textContent = "";
      if (hold) hold(true);
      dialog.showModal(); BL.keepStall.menu.dress(dialog); draw();
      close.focus();
    };
    const changed = () => { mark(); draw(); };
    return {
      /** Drawn again, for a quest kept outside `quests`. */
      refresh: () => { if (opener) changed(); },
      show(onHold, inWorld) {
        land = inWorld;
        opener = document.getElementById("keep-quests-open"); dialog = document.getElementById("keep-quests"); list = document.getElementById("keep-quests-list"); close = document.getElementById("keep-quests-close");
        hold = onHold;
        reset = document.getElementById("keep-quests-reset"); note = document.getElementById("keep-quests-note");
        reset.hidden = !DEBUG;
        if (DEBUG) { reset.addEventListener("click", resetAll); list.addEventListener("click", pickReset); }
        opener.addEventListener("click", openBook); close.addEventListener("click", shut); dialog.addEventListener("close", closed); dialog.addEventListener("click", outside);
        unsubscribe = quests.subscribe(changed);
        mark();
      },
      hide() {
        if (!opener) return;
        opener.removeEventListener("click", openBook); close.removeEventListener("click", shut); dialog.removeEventListener("click", outside); reset.removeEventListener("click", resetAll); list.removeEventListener("click", pickReset);
        shut();
        dialog.removeEventListener("close", closed);
        unsubscribe();
        opener = dialog = list = close = hold = unsubscribe = reset = note = land = null;
      }
    };
  })();
  quests.book = questBook;
  BL.keepQuests = quests;
  // Each quest done pays its experience once (keep-progress.js `quest`, which remembers the ones paid), whenever it is
  // done and for any done before the levels came.
  const payQuests = () => { for (const q of QUESTS) if (quests.stage(q.id) === q.steps[q.steps.length - 1]) progress.quest(q.id); };
  quests.subscribe(payQuests);
  payQuests();
  // `castle=lanes`: the quests set so, and the dice taken back.
  if (LANES_TEST) {
    const { citadel, frost, ...rest } = quests.snapshot();
    purse.forget("cdie"); purse.forget("die");
    progress.unpay("citadel"); progress.unpay("frost");
    quests.replace({ ...rest, crystal: "done", cannon: "done", sails: "done", lanes: "done" });
    purse.grant("sword");
  }
  // A weapon newly gained, announced once the armory's menu has closed (scene-keep-halls.js `shop`): "New weapon", its
  // name, its picture and its line (`WARES`' `about`) in the middle of the view, swelling in, holding and fading away,
  // with the quest's chime (keep-audio.js `quest`); several gained at once are shown one after another. `stop` in each
  // scene's `leave`.
  const REVEAL_MS = 4600;
  const weaponReveal = (() => {
    let queue = [], timer = 0, audio = null;
    const next = () => {
      const el = document.getElementById("keep-weapon-reveal");
      timer = 0;
      el.removeAttribute("data-show");
      const item = queue.shift();
      if (!item) { el.hidden = true; return; }
      // An id is a weapon gained; `{ id, level }` one raised to that level.
      const id = typeof item === "string" ? item : item.id, up = typeof item === "string" ? 0 : item.level, w = arms.ware(id);
      document.getElementById("keep-weapon-reveal-kicker").textContent = up ? "Weapon upgraded" : "New weapon";
      document.getElementById("keep-weapon-reveal-name").textContent = w.name;
      document.getElementById("keep-weapon-reveal-about").textContent = up ? `Every blow of it now does ${LEVELS.power[up - 1]} times its base damage.` : w.about;
      document.getElementById("keep-weapon-reveal-damage").textContent = up ? `Level ${up} · Damage ${damageText(w.damage * LEVELS.power[up - 1])}` : `Damage ${damageText(damageOf(w))}`;
      document.getElementById("keep-weapon-reveal-picture").replaceChildren(picture(id, 160));
      el.hidden = false; void el.offsetWidth; el.dataset.show = "1";
      if (audio) audio.quest();
      timer = setTimeout(next, REVEAL_MS);
    };
    return {
      /** Announces each of `ids` (a weapon's id gained, or `{ id, level }` raised) in turn, heard through the scene's `sound` (BL.keepAudio.create). */
      show(ids, sound) {
        if (!ids.length) return;
        audio = sound; queue.push(...ids);
        if (!timer) next();
      },
      stop() {
        clearTimeout(timer); timer = 0; queue = []; audio = null;
        const el = document.getElementById("keep-weapon-reveal");
        el.hidden = true; el.removeAttribute("data-show");
      }
    };
  })();
  BL.keepWeaponReveal = weaponReveal;
  // What one of the dice does and how it is used (`#keep-die-told`), over the view a moment after it is taken (`DIE_TOLD.after`
  // s, its beams seen first), until it is closed: its button, a click anywhere, Escape, Enter, Space or E, or the dice's key
  // (`DICE_KEY`), which takes the die in hand. Once it closes a first die's button is pointed out (`arms`' cue). `hold` stops the Ooga while it is open. `stop` in the scene's `leave`. It greets whoever took it by
  // name and says whom they beat the Frost Warden with, and one of `DIE_WORDS`, each die of a win its own; the
  // Citadel Dice's (`tell`) is greeted for the words remembered.
  const DIE_TOLD = { after: 1.1, least: 0.5 };
  const DIE_WORDS = ["His ice answers to you now.", "The cold remembers who stood its ground.", "You carry a piece of the mountain.", "Your blows rang loudest off his hide.", "He will know your face when he wakes.", "The dark under Storj has your name.", "You never took a step back.", "Even the ice bowed to you."];
  const DIE_WALK = "Walk into the portal within 10 seconds. Only you can use it";
  const DIE_ALONE = "You faced him alone, and he fell.";
  const dieGreeting = (name, others, i) => {
    const n = others.length, list = n > 1 ? `${others.slice(0, -1).join(", ")} and ${others[n - 1]}` : others[0];
    return { hail: name ? `Well fought, ${name}!` : "Well fought!", told: n ? `You brought down the Frost Warden with ${list}. ${DIE_WORDS[i % DIE_WORDS.length]}` : DIE_ALONE };
  };
  BL.keepDieTold = (() => {
    let dialog = null, hold = null, timer = 0, since = 0, words = null, id = "die";
    const shut = () => { if (dialog && dialog.open) dialog.close(); };
    // Not by a click or a key still going as it came up.
    const ready = () => performance.now() - since > DIE_TOLD.least * 1000;
    const click = (e) => { if (ready() || e.target.closest("button")) shut(); };
    const key = (e) => {
      if (e.repeat || !ready()) return;
      if (e.code === `Digit${DICE_KEY}`) arms.take(id); else if (e.code !== "KeyE" && e.code !== "Enter" && e.code !== "Space") return;
      e.preventDefault(); e.stopPropagation(); shut();
    };
    const closed = () => { dialog.removeEventListener("click", click); dialog.removeEventListener("keydown", key); dialog.removeEventListener("close", closed); const h = hold; dialog = hold = null; if (h) h(false); arms.redraw(); };
    const open = () => {
      timer = 0;
      dialog = document.getElementById("keep-die-told");
      dialog.dataset.die = id;
      document.getElementById("keep-die-told-name").textContent = `The ${arms.ware(id).name}`;
      document.getElementById("keep-die-told-about").textContent = words.about;
      document.getElementById("keep-die-told-walk").textContent = words.walk;
      document.getElementById("keep-die-told-picture").replaceChildren(picture(id, 160));
      document.getElementById("keep-die-told-hail").textContent = words.hail;
      document.getElementById("keep-die-told-won").textContent = words.told;
      document.getElementById("keep-die-told-hold").textContent = arms.many ? COARSE ? "Tap the dice button to choose between your dice." : `Press ${DICE_KEY} to open your dice, and again to switch.`
        : COARSE ? "Tap the dice button to hold it." : `Press ${DICE_KEY}, or click the dice button, to hold it.`;
      document.getElementById("keep-die-told-throw").textContent = COARSE ? "Tap attack to throw it at a wall or the ground." : "Attack to throw it at a wall or the ground.";
      dialog.addEventListener("click", click); dialog.addEventListener("keydown", key); dialog.addEventListener("close", closed);
      since = performance.now();
      if (hold) hold(true);
      dialog.showModal();
      document.getElementById("keep-die-told-close").focus();
    };
    return {
      /** `name` theirs, `others` the names of those they won with, `i` which of its dice they took. */
      show(onHold, name, others, i) { if (timer || dialog) return; id = "die"; words = { ...dieGreeting(name, others, i), about: "It opens a portal to Cold Storj's docks from anywhere in Valhodl.", walk: `${DIE_WALK}, and it's the way out of here.` }; hold = onHold; timer = setTimeout(open, DIE_TOLD.after * 1000); arms.won(id); },
      /** The Citadel Dice's, `name` theirs. */
      brewed(onHold, name) { if (timer || dialog) return; id = "cdie"; words = { hail: name ? `Well remembered, ${name}!` : "Well remembered!", told: "Twelve words, every one right and in its place.", about: "It opens a portal to Citadel Island from anywhere in Valhodl.", walk: `${DIE_WALK}.` }; hold = onHold; timer = setTimeout(open, DIE_TOLD.after * 1000); arms.won(id); },
      /** Whether a die's card is up, or about to be. */
      get busy() { return !!timer || !!dialog; },
      stop() { clearTimeout(timer); timer = 0; if (dialog) shut(); else hold = null; }
    };
  })();
  // The islet's enemies, each a jointed rig of parts hung on nodes joint from joint (keep-models.js `skeleton`)
  // under one set of rules, a spec apiece (`SKEL`): it comes after whoever this page drives while they are on
  // the islet or its dock, running when they are far with its arms pumping against its legs, and within reach pulls its
  // weapon back and strikes forward, each blow that lands taking a hit point (`health`); back to its post when they are
  // away, and it leaves someone just stood back on the islet alone for `grace` seconds. Each page has its own.
  // `hold`, `raised` and `struck` are the weapon arm's shoulder and elbow and the weapon's own angle from straight up
  // (toward its front positive), standing, drawn back and struck.
  // Enemy levels: every enemy has a `level`, and its level alone says how much it takes to bring down (`hp`), what a
  // blow of it takes off the visitor (`blow`) and what it leaves in bananas (`bounty`). `leveled(level, spec)` makes a
  // spec at a level, so a new enemy is a level and how it looks and moves, and a level's numbers are tuned here for
  // all of its enemies at once. An attack that is not one blow says its own damage (the wolf's grab, `grab.damage` a
  // bite). Level 1 the white skeleton; 2 the light blue skeleton; 3 the green skeleton and the wolf;
  // 4 the goblin sorcerer and the ember wraith; 5 none yet; 6 the frost skeleton; 7 none yet.
  const FOE_LEVELS = [null,
    { hp: 3, blow: 1, bounty: 3 },
    { hp: 6, blow: 1, bounty: 6 },
    { hp: 10, blow: 2, bounty: 10 },
    { hp: 16, blow: 3, bounty: 16 },
    { hp: 24, blow: 3, bounty: 24 },
    { hp: 32, blow: 4, bounty: 32 },
    { hp: 42, blow: 4, bounty: 42 }];
  const leveled = (level, spec) => ({ ...spec, level, ...FOE_LEVELS[level] });
  const SKEL = leveled(1, { kind: "keep-skeleton", name: "The skeleton", tip: "The islet's skeleton · keep clear of its sword", model: () => KM.skeleton(), dims: () => KM.SKELETON, hp: 3, bounty: 3, respawn: 20, bones: true, ready: true, sprint: true, chase: "islet",
    walk: 2.3, run: 5.6, near: 1.7, far: 6, accel: 9, turn: 6, r: 0.38, stride: 3.1, swing: 0.9, every: [0.7, 1.3], reach: 2.3, arc: 0.9, at: 0.5, grace: 5, tall: 2, pick: 1.1,
    hold: [-0.2, -1.35, -0.08], raised: [0.95, -1.7, -0.85], struck: [-1.15, -0.1, 1.85], post: { x: 3.6, z: ARRIVE.z - 2, yaw: Math.PI } });
  // The green skeleton: the skeleton half again as large, in green with a glowing green sword, twice as hard to kill.
  const G = KM.GREEN_SKELETON.hip / KM.SKELETON.hip;
  const GREEN_SKEL = leveled(3, { ...SKEL, kind: "keep-skeleton-green", name: "The green skeleton", tip: "A green skeleton · half again as large, its sword strikes hard", model: () => KM.skeleton(true), dims: () => KM.GREEN_SKELETON,
    near: SKEL.near * G, far: SKEL.far * G, r: SKEL.r * G, stride: SKEL.stride * 0.5, reach: SKEL.reach * G, tall: SKEL.tall * G, pick: SKEL.pick * G, run: SKEL.run * 1.1,
    // Its legs at half the white one's pace, and a small green pulse off the ground where its sword strikes it.
    pulse: { at: 0.56, ahead: 0.62, size: 6, life: 0.45 } });
  // The light blue skeleton: the white one in ice blue, twice as hard to bring down.
  const BLUE_SKEL = leveled(2, { ...SKEL, kind: "keep-skeleton-blue", name: "The blue skeleton", tip: "A light blue skeleton · twice as hard to bring down", model: () => KM.skeleton("blue") });
  // The frost skeleton: the green one's size and pace in frosted bone with a glowing ice blue sword, at level 6, and
  // no ring off its blade; a post's `patrol` walks it back and forth (`patrolStep`).
  const FROST_SKEL = leveled(6, { ...GREEN_SKEL, kind: "keep-skeleton-frost", name: "The frost skeleton", tip: "A frost skeleton · beware its ice blue sword", model: () => KM.skeleton("frost"), pulse: null, chase: "near" });
  // The skeletons' posts round the islet's top, four of them, all white.
  const SKEL_POSTS = [SKEL.post, { x: -3.5, z: ISLET.z - 1.5, yaw: Math.PI }];
  // Outpost Island's white ones outside its courtyard (keep-layout.js `OUTPOST.foes.skeletons`): the white skeleton standing
  // at its spot, heard struck as the other enemies are (`voiced`, keep-audio.js `struck`) rather than as bone.
  const OUTWARD_SKEL = { ...SKEL, chase: "outward", lazy: true, voiced: true, tip: "A skeleton of Outpost Island · keep clear of its sword" };
  // The white wolf (keep-models.js `wolf`), a rig on four legs (`quad`, posed by `quadPose`), (no island keeps one now: Cold Storj's
  // are gone, and Citadel Island's before them). Left alone it prowls (`prowl`): it walks to places within
  // `roam` of its post, stopping `pause` s at each to look about, sniff the ground or howl. It comes after the visitor
  // once they are within `aggro` of it on that ground, until they are `leash` from its post, at a run all the way
  // (`sprint`). Within `grab.reach` and square on to them it takes them in its jaws (`grabStart`, `grabStep`): held
  // `out` before it and `lift` off the ground for `time` s, stunned, shaken from side to side (`shake` rad/s, `swing`
  // rad either way) and bitten at each of `hits` (a hit point each), then dropped where they hang, and it
  // waits `every` s before it takes anyone again. It stands `scale` times its model's size (the rig's root scaled, its
  // dimensions for everything but its own pose scaled with it). It takes them once they have been in its reach and before it `grab.wait` s on end (its `next` is only the wait after a grab), with its growl (keep-audio.js `growl`).
  const WOLF = leveled(3, { kind: "keep-wolf", name: "The wolf", tip: "A white wolf · it seizes you in its jaws and shakes you", quad: true, model: () => KM.wolf(), dims: () => KM.WOLF, respawn: 45, chase: "wolf", scale: 2, sprint: true,
    walk: 2.2, run: 9.6, near: 2.6, far: 7, accel: 14, turn: 5, r: 1, stride: 1, swing: 0.6, every: [1.6, 2.6], reach: 3.9, arc: 0.75, at: 0.45, grace: 4, tall: 3, pick: 2,
    grab: { reach: 3.6, arc: 0.6, wait: 1, time: 2, hits: [0.35, 1, 1.65], damage: 1, shake: 20, swing: 0.5, lift: 1, out: 2.4 },
    prowl: { roam: 10, pause: [1.6, 4.6], aggro: 24, leash: 60, sleep: 110 }, post: null });
  // The goblin sorcerer (keep-models.js `goblin`): a spellcaster with a staff. He keeps his distance, coming on to
  // `near` and walking or, far off, running; with whoever he follows before him (`arc`) and in plain sight from his
  // staff's head he casts (`shot`, `green`): the staff raised high over his head (`raised`) and thrust out pointing
  // straight at them (`struck`), a ball of green fire leaving its head as it comes level (`at`), held pointing a
  // moment and brought back to his side; with no clear line he comes on to `close`. He cries as he falls (`cry`).
  const GOBLIN = leveled(4, { kind: "keep-goblin", name: "The goblin sorcerer", tip: "A goblin sorcerer · keep out of the line of his green fire", model: () => KM.goblin(), dims: () => KM.GOBLIN, respawn: 40, chase: "forest", silent: true,
    walk: 2.2, run: 5.2, near: 10, far: 16, accel: 8, turn: 4.2, r: 0.84, stride: 1.8, swing: 1.15, every: [1.4, 2.6], reach: 18, arc: 0.35, at: 0.5, grace: 4, tall: 3.2, pick: 2,
    hold: [-0.3, -1.5, 0.05], raised: [-2.7, -0.45, -0.35], struck: [-1.55, -0.08, 1.52], shot: { range: 50, hit: 0.3, close: 5, green: true }, fidget: true, post: null });
  // The ember wraith (keep-models.js `wraith`): a hooded figure in charred black with our own fourth-level sword and
  // a round shield. It runs at whoever it follows and strikes in a chain of three, as a level 3 sword's is (`combo`):
  // a cross slash, a backhand sweep back across (a wider arc), and a spin, a full turn with a little hop that strikes
  // all round (`all`). Each cut has its own length, the share of it at which it lands (`at`), the arm's poses and
  // the way the body turns into it (`twist`); each throws a white swoosh as our own sword's does below its fourth
  // level (`tilt`, `from`, the spin's `life`) and lands once. Its sword is our level 2 sword, so a cut takes a level 2
  // enemy's blow, not its own level's. Every wraith's post is `eager` (keep-layout.js `OUTPOST.foes`): it strikes the
  // moment it comes within reach. The chain runs through whether or not they step back, a blow on the wraith breaks
  // it, and after the last cut it waits `every`, a short pause.
  const WRAITH = { ...leveled(4, { kind: "keep-wraith", name: "The ember wraith", tip: "An ember wraith · three cuts in a row, the last one all round", model: () => KM.wraith(), dims: () => KM.WRAITH, respawn: 60, chase: "outpost", sprint: true,
    walk: 2.4, run: 5.8, near: 2, far: 7, accel: 10, turn: 6.5, r: 0.5, stride: 2.6, swing: 0.55, every: [0.5, 1], reach: 3.1, arc: 0.9, at: 0.5, grace: 4, tall: 2.4, pick: 1.4,
    hold: [-0.25, -1.3, 0.1], raised: [0.95, -1.7, -0.85], struck: [-1.15, -0.1, 1.85],
    combo: { cuts: [
      { swing: 0.6, at: 0.5, raised: [0.95, -1.7, -0.85], struck: [-1.15, -0.1, 1.85], twist: 1, tilt: -0.75, from: -1 },
      { swing: 0.5, at: 0.5, raised: [0.35, -2.1, -0.4], struck: [-1.3, -0.25, 1.6], twist: -1.3, arc: 1.5, tilt: 0.12, from: 1 },
      { swing: 0.9, at: 0.5, raised: [-1.1, -0.5, 1.2], struck: [-1.4, -0.12, 1.62], twist: 0.3, all: true, tilt: 0, spin: Math.PI * 2, hop: 0.4, life: 0.9, from: -1 }] }, post: null }), blow: FOE_LEVELS[2].blow };
  // The ice wraith: the ember wraith in light blue and white (keep-models.js `wraith("ice")`), a level 3 enemy with
  // our level 3 sword, its own level's blow.
  const ICE_WRAITH = leveled(3, { ...WRAITH, kind: "keep-wraith-ice", name: "The ice wraith", tip: "An ice wraith · three cuts in a row, the last one all round", model: () => KM.wraith("ice") });
  // The blue Ooga (`ooga`): the island's default Ooga (the sculpted regular build, ooga-rig.js) in blue skin with
  // white hair, the beard the hair's colour, built and posed as another player's Ooga is (`oogaPose`), with our own
  // level 2 sword (`armSpec`) swung through the crew's own cuts. Twenty patrol inside Cold Storj's wall of dice
  // (keep-layout.js `STORJ.foes`), the ember wraith's rules at level 3 with a level 2 enemy's blow, running as fast as
  // a player walks; its cuts are the Keep object's (keep-foes-sim.js `blueooga`), a level 2 sword's three, each with
  // the wraith's swoosh. Every copy looks alike: its look is hashed from one fixed name, and its stone from a fixed
  // identity that names no account. It carries no rifle.
  const BLUE_OOGA_LOOK = { skin: "#4a78c8", hair: "#f0f0ec" };
  const blueOogaBody = () => {
    const traits = { ...BL.characters.traitsFor("valhodl-blue-ooga", "Blue Ooga", true), ...BLUE_OOGA_LOOK, slim: false, stoneIdentity: "obl:keep/blue-ooga" };
    const cave = BL.models.caveman(traits);
    BL.crew.preparePresentation(cave);
    // Its elbows are its own: its free arm's bend follows its stride (`oogaPose`).
    cave.elbow = { ...cave.elbow };
    cave.weapon.secondaryOwned = false;
    for (const key of ["snack", "gun", "jetpack", "jetFlame"]) if (cave.parts[key]) cave.parts[key].visible = false;
    cave.root.sightHidden = true;
    return cave;
  };
  const BLUE_OOGA = { ...leveled(3, { ...WRAITH, kind: "keep-ooga-blue", name: "The blue Ooga", tip: "A blue Ooga · a level 2 sword, three cuts in a row, the last one all round", ooga: true, model: blueOogaBody, dims: null,
    walk: 2.6, run: BL.pilot.WALK.speed, near: 2.6, accel: 20, r: 0.45, tall: 2.2, pick: 1.2, chase: "outward",
    combo: { cuts: BL.keepFoesSim.AI.blueooga.combo.cuts.map((c, i) => ({ ...WRAITH.combo.cuts[i], ...c })) } }), blow: FOE_LEVELS[2].blow };
  // The Spiked Skeletons (keep-spiked.js, which builds and poses them: `spiked`, its palette): the blue Ooga's rules and
  // chain of three, their numbers the Keep object's. Their third cut is no spin but the axe heaved overhead and slammed
  // down (`smash`), which strikes all round as the Oogas' spin does. `big` is their size, the large one's 1; `dust` the
  // blue and white dust rising off them (`spikedDust`): motes a second and how far off it is still shed. The large one,
  // four times a blue Ooga's size with twice its hit points, waits in the Frost Warden's arena; the small ones, a third again a blue Ooga's size, keep the caves beneath Cold Storj
  // (keep-beneath-foes.js) and walk the inside of its wall of dice (`STORJ.foes.guards`).
  // Brought down, either falls apart at once, beams of light shooting up out of it (`fall`: its size to a small one's,
  // and how many times the white skeletons' speed and gravity its pieces fly at, so a great one's go as far for its size).
  const spikedSpec = (kind, spec) => {
    const A = BL.keepFoesSim.AI[kind], K = spec.rig || BL.keepSpiked, looks = [{ tilt: -0.75, from: -1 }, { tilt: 0.12, from: 1 }, { tilt: Math.PI / 2, from: -1, smash: true }];
    return { ...BLUE_OOGA, ooga: false, icy: true, model: null, rig: K, dims: () => K.DIMS, hp: A.hp, run: A.run, near: A.near, far: A.far, accel: A.accel, turn: A.turn, r: A.r, reach: A.reach, tall: A.tall, tireless: A.tireless, quake: A.quake, steady: A.steady, roar: A.roar, ...spec,
      smash: { at: A.combo.cuts[2].at, ...spec.smash }, combo: { cuts: A.combo.cuts.map((c, i) => ({ ...c, ...looks[i] })) } };
  };
  const SPIKED_LARGE = spikedSpec("spikedlarge", { kind: "keep-spiked-large", spiked: "large", big: 1, fall: { size: 3.1, speed: 3.9, gravity: 4.9 }, name: "The Large Spiked Skeleton", tip: "The Large Spiked Skeleton of Cold Storj · three cuts in a row, the last one all round", pick: 3.6, stride: BL.keepSpiked.STRIDE, bound: BL.keepSpiked.BOUND, dust: { rate: 20, near: 90 }, smash: { ahead: 6, rocks: 24, dust: 20 } });
  const SPIKED_SMALL = spikedSpec("spikedsmall", { kind: "keep-spiked-small", spiked: "small", big: 0.325, fall: { size: 1, speed: 1.6, gravity: 2.6 }, name: "The Small Spiked Skeleton", tip: "A Small Spiked Skeleton · three cuts in a row, the last one all round", pick: 1.55, stride: BL.keepSpiked.STRIDE / 0.325, bound: BL.keepSpiked.BOUND, chase: "beneath", dust: { rate: 6, near: 28 }, smash: { ahead: 1.95, rocks: 6, dust: 5 } });
  // The Draugr in the caves beneath Cold Storj (keep-draugr.js, his own body, axe and
  // shield), half the large one's size with its heavy tread (`tread`, the size its feet sound).
  const DRAUGR = spikedSpec("draugr", { rig: BL.keepDraugr, kind: "keep-draugr", spiked: "large", big: 0.5, fall: { size: 1.55, speed: 2.3, gravity: 3.2 }, name: "The Draugr", tip: "A Draugr of Cold Storj · three cuts in a row, the last one all round", pick: 1.9, stride: BL.keepDraugr.STRIDE / 0.5, bound: BL.keepDraugr.BOUND, tread: 1, gape: { near: 5, far: 6.5, open: 0.14, shut: 0.6 }, dust: { rate: 9, near: 45 }, smash: { ahead: 3, rocks: 10, dust: 9 } });
  // The Frost Warden in his arena at the far end of the caves beneath Cold Storj (keep-warden.js, his own body and mace), four fifths of the Large
  // Spiked Skeleton's size with all he has, and a slam from a way off that drives a fan of ice shards up out of the ground
  // (`quake`, `shardsOut`). Brought down he falls as the Skull Ogre does (`topple`), roaring and over onto his back whole, that
  // many metres of him lying under his heels' height at the large one's size.
  const FROST_WARDEN = spikedSpec("frostwarden", { rig: BL.keepWarden, kind: "keep-frost-warden", spiked: "large", big: 0.8, topple: 1.1, thrown: true, name: "The Frost Warden", tip: "The Frost Warden of Cold Storj · from afar his mace drives ice up through the ground, then he is on you · three blows in a row, the last one all round", pick: 3.2, stride: BL.keepWarden.STRIDE / 0.8, tread: 1, carry: 0.6, dust: { rate: 16, near: 90 }, smash: { ahead: 6.1, rocks: 24, dust: 20 } });
  // The Skull Ogre on Cold Storj's bridge (keep-ogre.js, his own body and axe): a
  // Draugr's walk, chain and tread at a third again his size. He is flesh and iron, not ice: his axe's sweeps are the
  // plain ones (`steel`), no dust comes off his body, only off his ring, and he topples onto his back whole (`topple`). Running he bounds from foot to
  // foot (`bound`), and each lands with a slam's thud, `stomp` as loud.
  const SKULL_OGRE = spikedSpec("skullogre", { rig: BL.keepOgre, kind: "keep-skull-ogre", spiked: "large", big: 0.65, topple: 0.85, bellow: true, steel: true, ring: true, name: "The Skull Ogre", tip: "The Skull Ogre of Cold Storj · three cuts in a row, the last one all round", pick: 2.6, stride: BL.keepOgre.STRIDE / 0.65, bound: BL.keepOgre.BOUND, stomp: 0.8, tread: 1, dust: null, smash: { ahead: 3.9, rocks: 14, dust: 14 } });
  const SPIKED_BITS = { large: DICE_DUST.bits, small: DICE_DUST.colors.map((c) => BL.models.particleGeometry(c, 0.055, 1)) };
  // Outpost Island's own (its skeletons and its courtyard's wraiths) have the Spiked Skeletons' effects and sounds
  // (`icy`): the blue sweep of a swing and its sound (a skeleton's one swing by `slash`), the feet, the dust, and the
  // fall, its burst smaller for its size (`blast`) and the beams under it red (`red`). `big` is their size as the sounds
  // have it, `thick` how far a fallen piece stands off the ground.
  const outposted = (S, thick) => ({ ...S, icy: true, bones: true, big: 0.27, slash: S.combo ? null : { tilt: -0.75, from: -1 }, dust: { rate: 4, near: 28 }, fall: { size: 0.8, speed: 1.6, gravity: 2.6, blast: 0.6, red: true, thick } });
  const OUTPOST_SKEL = outposted(OUTWARD_SKEL, 0.06), OUTPOST_WRAITH = outposted(WRAITH, 0.14), OUTPOST_ICE_WRAITH = outposted(ICE_WRAITH, 0.14);
  // Every kind of enemy by its `kind`, and what its tooltip says: its line and its level.
  const FOE_KINDS = new Map([SKEL, BLUE_SKEL, GREEN_SKEL, FROST_SKEL, WOLF, GOBLIN, WRAITH, ICE_WRAITH, BLUE_OOGA, SPIKED_LARGE, SPIKED_SMALL, DRAUGR, SKULL_OGRE, FROST_WARDEN].map((S) => [S.kind, S]));
  // The enemies the Keep object runs (keep-foes-sim.js), by the kind its `posts` names, and the rules each takes from
  // it: a page whose numbers differ from the server's would draw them moving and striking otherwise than they do.
  const FOES_SIM = BL.keepFoesSim;
  const SHARED_SPEC = { skeleton: SKEL, blue: BLUE_SKEL, green: GREEN_SKEL, frost: FROST_SKEL, wolf: WOLF, goblin: GOBLIN, wraith: OUTPOST_WRAITH, icewraith: OUTPOST_ICE_WRAITH, blueooga: BLUE_OOGA, outskeleton: OUTPOST_SKEL, spikedlarge: SPIKED_LARGE, spikedsmall: SPIKED_SMALL, draugr: DRAUGR, skullogre: SKULL_OGRE, frostwarden: FROST_WARDEN };
  {
    const same = (a, b) => typeof a === "number" ? typeof b === "number" && Math.abs(a - b) < 1e-9 : a === b;
    const KEYS = ["level", "hp", "respawn", "walk", "run", "near", "far", "accel", "turn", "r", "swing", "reach", "arc", "at", "grace", "tall"];
    const PARTS = { grab: ["reach", "arc", "wait", "time"], prowl: ["roam", "pause", "aggro", "sleep"], shot: ["range", "close"] };
    for (const [kind, S] of Object.entries(SHARED_SPEC)) {
      const A = FOES_SIM.AI[kind], fail = (what) => { throw new Error(`keep-foes-sim.js ${kind}.${what} differs from scene-keep.js`); };
      for (const key of KEYS) if (!same(S[key], A[key])) fail(key);
      if (!S.sprint !== !A.sprint || !S.ready !== !A.ready || String(S.every) !== String(A.every)) fail("sprint/ready/every");
      for (const [part, keys] of Object.entries(PARTS)) {
        if (!S[part] !== !A[part]) fail(part);
        if (S[part]) for (const key of keys) if (String(S[part][key]) !== String(A[part][key])) fail(part + "." + key);
      }
      if (!S.combo !== !A.combo) fail("combo");
      if (S.combo) S.combo.cuts.forEach((c, i) => { const a = A.combo.cuts[i]; if (!a || c.swing !== a.swing || c.at !== a.at || c.arc !== a.arc || !c.all !== !a.all) fail("combo." + i); });
    }
  }
  const FOE_TIPS = new Map([...FOE_KINDS].map(([kind, S]) => [kind, `${S.tip} · ${S.roar ? "Matches your level" : `Level ${S.level}`}`]));
  /** The tooltip of an enemy of `kind` (its line, or `line` in its place, and its level), or null for anything else. */
  const foeTip = (kind, line) => { const S = FOE_KINDS.get(kind); return !S ? null : line ? `${line} · Level ${S.level}` : FOE_TIPS.get(kind); };
  // How a skeleton of the castle island's forest chases (`chase: "forest"`): after the visitor once they come within
  // `aggro` of it, until they are `leash` from its post or go in at the castle's walls. The forest keeps none now.
  const FOREST = { n: 20, aggro: 14, leash: 42, gap: 9, respawn: 60 };
  // The land's enemies and what they leave (`foes`): one world of them a scene, made with what that scene answers
  // (`env`: its root, input targets, particles, sound, renderer, crew and `leaving`; `walk(ax, az, bx, bz, feet, r,
  // tall)` and `ground(x, z, feet)` over its own floor, `step`; `chase(k, p, feet)`, whether the enemy `k` comes after
  // the visitor standing at `p`; optional `route(k, tx, tz, out)`, the point it heads for on its way; and `down(cave,
  // k)`, the visitor struck down to no health). `add(spec)` stands one at its spec's `post`; `update`, `swung` (the
  // crew's `onSwing`) and `drawFlights` (the overlay) run it. The yard keeps the islet's and the forest's.
  const WAY = { x: 0, z: 0 }, LANE_TOP = L.ISLET_PATH.z1 + 1.5;
  // The level 3 wand's lightning (`strikeAt` in each foe world, below).
  // It goes on striking for `span` s, an enemy within `reach` picked at random every `every` s (the wand's rain's
  // pace), every enemy within reach held where it stands meanwhile (a foe's `held`, as the rain holds them).
  const LIGHTNING = { freeze: 1, count: 5, life: 0.6, hard: 2, wide: [0.6, 0.9], flicker: 0.05, burst: 0.55, sparks: 26, quake: 0.8, variants: 4 };
  // The sparks a bolt throws, the wand's, the blade's and Thor's Light's alike.
  const BOLT_BITS = [["#ff7a1a", 0.09], ["#ffb347", 0.07], ["#ffe9a0", 0.05], ["#d9480f", 0.08]].map(([color, w]) => BL.models.box({ w, h: w, d: w, color, emissive: 1 }));
  // The dust `R` (`RISING`) this frame, rising from `r` about (x, y, z) while `on`, for a view `near` enough to see it.
  const rises = (R, view, x, y, z, r, near, elapsed, on = true) => {
    const A = R.at; A.x = x; A.y = y; A.z = z; A.r = r; A.on = on;
    R.update(view, elapsed, near && !LESS_MOTION.matches);
  };
  const foeWorld = (env) => {
  // Where its shared enemies' rows come from and its blows on them go: the land's own (`BL.keepLink`'s), or the
  // scene's (`env.link`: `live`, `row(f)`, `age`, `hit(fields)`; the caves' beneath Cold Storj).
  const link = env.link || { get live() { return BL.keepLink.land; }, row: (f) => BL.keepLink.landRow(f), get age() { return BL.keepLink.landAge; }, hit: (fields) => BL.keepLink.fhit(fields) };
  const st = { gloom: 0, rumble: 0, foes: [], tame: [], hurt: 0, hurtOn: null, smoke: null, smokeGrey: null, smokeT: -1, pulses: null, beam: null, beamCave: null, beamT: 0, beamBurst: -1, beamFeet: 0, eyeX: 0, eyeY: 0, eyeZ: 0, swooshes: null, rings: null, quake: 0, quakeAmp: 1, blows: [{ t: 0, charge: 0, cave: null, cut: null, loaded: false }, { t: 0, charge: 0, cave: null, cut: null, loaded: false }, { t: 0, charge: 0, cave: null, cut: null, loaded: false }], flights: null, bolts: null, shots: null, pickT: 0, dark: 0, flash: 0, orb: null, beamWide: 7 };
  const BONES_LIE = 2.2, BONES_SINK = 1.6;
  const FLASH = 0.45;
  // A rig on four legs (a spec's `quad`, the wolf): the body over the root, the neck, head and jaw off it, a tail in two
  // lengths, and four legs of three lengths each hung from the root at the body's shoulders and haunches, which
  // `quadPose` places each frame.
  const addQuad = (k, P, D) => {
    const node = (geometry, x, y, z) => createNode({ geometry, position: { x, y, z } });
    k.body = node(P.body, 0, D.hip, 0);
    const neck = node(P.neck, 0, D.neckAt.y, D.neckAt.z), head = node(P.head, 0, D.headAt.y, D.headAt.z), jaw = node(P.jaw, 0, D.jawAt.y, D.jawAt.z);
    const tail = node(P.tail[0], 0, D.tailAt.y, D.tailAt.z), tip = node(P.tail[1], 0, -D.tail[0], 0);
    addChild(head, jaw); addChild(neck, head); addChild(tail, tip); addChild(k.body, neck, tail); addChild(k.root, k.body);
    k.head = head;
    const legs = [];
    // Left hind, left fore, right hind, right fore: a walk's order of footfalls.
    for (const [sx, fore] of [[1, false], [1, true], [-1, false], [-1, true]]) {
      const G = fore ? P.fore : P.hind, len = fore ? D.fore : D.hind, at = fore ? D.shoulder : D.haunch;
      const a = node(G[0], sx * at.x, D.hip, at.z), b = node(G[1], 0, -len[0], 0), c = node(G[2], 0, -len[1], 0);
      addChild(b, c); addChild(a, b); addChild(k.root, a);
      legs.push({ a, b, c, sx, fore, len, at });
    }
    k.grabT = -1; k.grabHits = 0; k.grabWait = 0; k.next = 0;
    k.quad = { neck, head, jaw, tail, tip, legs, gait: Math.random(), pause: 0.5 + Math.random() * 2, idle: 0, idleT: 0, goX: k.x, goZ: k.z, walkT: 0, neckX: 0, neckY: 0, headX: 0, jawX: 0, tailX: 0.8, low: 0 };
  };
  // An Ooga's measures as the enemies' code reads them, from its body as built.
  const oogaDims = (cave) => { const h = BL.crew.bodyHeightOf(cave); return { hip: h * 0.5, neck: h * 0.85, height: h }; };
  // An Ooga's run (`oogaPose`). Its stride turns `stride` radians a metre it covers (four footfalls a second at a
  // full run), and its body rises `bounce` of its height between footfalls. Its upper arms hang `back` and
  // swing `swing` either way against its legs, the one with the sword `sword` of that, and its free arm's elbow folds
  // to `fold`, `pump` more as the arm comes forward and less as it goes back, easing there at `ease` a second.
  const OOGA_RUN = { stride: 1.6, bounce: 0.045, back: 0.25, swing: 0.75, sword: 0.6, fold: 1.3, pump: 0.2, ease: 16 };
  const add = (S) => {
    const P = S.spiked ? null : S.model(), D = S.ooga ? oogaDims(P) : S.dims(), node = (geometry, x, y, z) => createNode({ geometry, position: { x, y, z } });
    const k = { frozen: 0, held: 0, S, D, root: createNode({ position: { x: S.post.x, y: 0, z: S.post.z } }), x: S.post.x, z: S.post.z, y: 0, yaw: S.post.yaw, v: 0, phase: 0, swing: -1, next: 1, struck: false, stuck: 0, grace: S.grace, hp: S.hp, dead: -1, flash: 0, stagger: 0, lift: 0, liftV: 0, shove: 0, shoveX: 0, shoveZ: 0, legs: [], knees: [], cape: null };
    k.y = env.ground(k.x, k.z, S.post.y === undefined ? 4 : S.post.y + 0.5); k.root.position.y = k.y; k.root.rotation.y = k.yaw;
    if (S.ooga) {
      // An Ooga's body under the root as built (its hip its own height over the feet), armed once the crew is there.
      // Its cuts' swooshes read the root, where it stands.
      k.cave = P; k.armed = false; k.body = P.parts.torso; k.cut = 0; k.hop = 0; k.baseY = P.root.position.y; k.bounce = D.height * OOGA_RUN.bounce; k.hang = k.fold = P.elbow.relaxed;
      k.fxCave = { root: k.root, traits: { height: D.hip * 4 }, comboSpin: 0, comboStroke: 0 };
      if (!P.shoulder) P.shoulder = { yaw: 0 };
      addChild(k.root, P.root);
      addChild(env.root, k.root);
      env.input.add(k.body, { kind: S.kind }, { radius: S.pick });
      env.targets.push(k.body);
      // Stood at its post as one coming back is, so it starts on its patrol and, `eager`, with no grace, as the Keep
      // object's do.
      foeHome(k);
      st.foes.push(k);
      return;
    }
    if (S.spiked) {
      // A Spiked Skeleton's body or a Draugr's, his own rig under the root (`S.rig`), stood `big` of the large one's size.
      S.rig.rig(k, S.spiked);
      // The Skull Ogre's ring of light on the ground and the dust off it, nodes of the land's own under him.
      if (S.ring) { k.ring = BL.keepRing.create(env.root); k.rising = BL.keepBeneath.risingDust(env.root, env.renderer.kind === "canvas2d", RISING.ogre); }
      k.gone = false; k.snapX = k.snapZ = k.snapVX = k.snapVZ = 0; k.scare = 0; k.scaring = false;
      k.root.scale.x = k.root.scale.y = k.root.scale.z = S.big; k.dust = 0;
      k.D = { hip: D.hip * S.big, neck: D.neck * S.big, height: D.height * S.big };
      k.cut = 0; k.hop = 0; k.fxCave = { root: k.root, traits: { height: k.D.hip * 4 }, comboSpin: 0, comboStroke: 0 };
      addChild(env.root, k.root);
      env.input.add(k.body, { kind: S.kind }, { radius: S.pick });
      env.targets.push(k.body);
      foeHome(k);
      if (S.off) foeGone(k);
      st.foes.push(k);
      return;
    }
    if (S.quad) {
      addQuad(k, P, D);
      // Stood `scale` times its model's size: the rig poses in its own metres under a scaled root, and what the rest
      // reads of its size (`k.D`) is scaled with it.
      const big = S.scale || 1;
      k.quad.D = D; k.quad.scale = big;
      k.root.scale.x = k.root.scale.y = k.root.scale.z = big;
      k.D = { ...D, hip: D.hip * big, neck: D.neck * big, height: D.height * big };
      addChild(env.root, k.root);
      env.input.add(k.body, { kind: S.kind }, { radius: S.pick });
      env.targets.push(k.body);
      st.foes.push(k);
      return;
    }
    k.body = node(P.torso, 0, D.hip, 0); k.head = node(P.head, 0, D.neck, 0);
    addChild(k.body, k.head);
    if (P.horns) addChild(k.head, node(P.horns, 0, 0, 0));
    // A goblin's ears, parts of their own on his head.
    if (P.earL) { k.earL = node(P.earL, D.ear.x, D.ear.y, D.ear.z); k.earR = node(P.earR, -D.ear.x, D.ear.y, D.ear.z); addChild(k.head, k.earL); addChild(k.head, k.earR); }
    if (S.fidget) k.fid = { sway: Math.random() * 6, ear: 1 + Math.random() * 3, earT: 0, earS: 1, look: 2 + Math.random() * 3, lookY: 0, lookX: 0, act: 4 + Math.random() * 5, actT: -1, kind: 0, hand: 0, nod: 0, tilt: 0, span: 0 };
    if (S.stroll) k.roam = { goX: k.x, goZ: k.z, wait: S.stroll.stand, fire: S.stroll.every, walking: false };
    if (P.cape) { k.cape = node(P.cape, 0, D.neck, D.capeZ === undefined ? -0.24 : D.capeZ); addChild(k.body, k.cape); }
    for (const sx of [-1, 1]) {
      const arm = node(P.upperArm, sx * D.shoulderX, D.shoulderY, 0), fore = node(P.forearm, 0, -D.elbow, 0), leg = node(P.thigh, sx * D.hipX, D.hip, 0), knee = node(P.shin, 0, -D.knee, 0);
      addChild(arm, fore); addChild(k.body, arm); addChild(leg, knee); addChild(k.root, leg);
      k.legs.push(leg); k.knees.push(knee);
      if (sx < 0) { k.armR = arm; k.foreR = fore; if (P.sword) { k.sword = createNode({ geometry: D.swordTurn ? null : P.sword, position: { x: 0, y: -D.grip, z: D.gripZ || 0.06 }, rotation: { x: 0, y: 0, z: 0 } }); if (D.swordTurn) addChild(k.sword, createNode({ geometry: P.sword, rotation: { x: 0, y: D.swordTurn, z: 0 } })); addChild(fore, k.sword); } }
      else { k.armL = arm; k.foreL = fore; if (P.shield) { k.shield = createNode({ geometry: P.shield, position: { x: D.shield.x, y: D.shield.y, z: D.shield.z }, rotation: { x: 0, y: D.shield.yaw, z: 0 } }); addChild(fore, k.shield); } }
    }
    // One that strikes in a chain (`combo`): which cut it is on, and what its swooshes read of it as a body's.
    if (S.combo) { k.cut = 0; k.hop = 0; }
    if (S.combo || S.slash) k.fxCave = { root: k.root, traits: { height: D.hip * 4 }, comboSpin: 0, comboStroke: 0 };
    if (S.icy) { k.dust = 0; k.foot = 0; }
    addChild(k.root, k.body);
    addChild(env.root, k.root);
    // A skeleton falls apart: a bone of its own for each part, hidden until then.
    if (S.bones) {
      k.parts = [k.head, k.body, k.armR, k.foreR, k.armL, k.foreL, k.legs[0], k.knees[0], k.legs[1], k.knees[1], k.sword.geometry ? k.sword : k.sword.children[0]];
      if (k.cape) k.parts.push(k.cape);
      if (k.shield) k.parts.push(k.shield);
      k.bones = k.parts.map((part) => {
        const n = createNode({ geometry: part.geometry, visible: false });
        addChild(env.root, n);
        return { n, vx: 0, vy: 0, vz: 0, sx: 0, sz: 0, rest: 0, ground: 0, down: false, thick: S.fall ? S.fall.thick : 0 };
      });
    }
    env.input.add(k.body, { kind: S.kind }, { radius: S.pick });
    env.targets.push(k.body);
    // A tame one (the courtyard's goblin) is nobody's target and stands apart from the enemies.
    if (S.tame) { st.tame.push(k); return; }
    // One on patrol or `eager` (Outpost's) stood at its post as one coming back is, so it starts
    // walking, or comes after whoever is near with no grace, as the Keep object's do.
    k.snapX = k.snapZ = k.snapVX = k.snapVZ = 0;
    if (S.post.patrol || S.post.eager) foeHome(k);
    st.foes.push(k);
  };
  const foeHome = (k) => {
    const S = k.S;
    k.x = S.post.x; k.z = S.post.z; k.y = env.ground(k.x, k.z, S.post.y === undefined ? 4 : S.post.y + 0.5); k.root.position.y = k.y; k.yaw = S.post.yaw; k.v = 0; k.swing = -1; k.struck = false; k.grace = S.grace; k.next = 1;
    k.hp = S.hp; k.dead = -1; k.stagger = 0; k.blind = false; k.quakeT = -1; k.quakeNext = S.quake ? S.quake.first : 0; k.roarT = -1; k.entry = -1; k.firm = 0; k.falling = false; k.snapX = k.snapZ = k.snapVX = k.snapVZ = 0; k.scare = 0; k.lift = 0; k.liftV = 0; k.whom = 0; k.grabMine = false; k.hpHeld = 0; k.holdSent = 0; k.root.visible = true; k.root.rotation.x = 0; k.root.rotation.z = 0;
    if (k.quad) { k.quad.pause = 1; k.quad.goX = k.x; k.quad.goZ = k.z; k.grabT = -1; k.next = 0; }
    // One whose post says `eager` takes after whoever comes near at once, with no grace.
    if (S.post && S.post.eager) k.grace = 0;
    const R = S.post && S.post.patrol;
    if (R) { k.pat = k.pat || {}; k.pat.i = R.length >> 1; k.pat.dir = 1; k.pat.goX = k.x; k.pat.goZ = k.z; }
    if (k.ash) { k.ash = false; char(k.root, 0); }
    if (k.bones) for (let i = 0; i < k.bones.length; i++) k.bones[i].n.visible = false;
  };
  // One that waits (`S.from`, keep-foes-sim.js `WAVE`): out of the land until it is called (`gone`).
  const foeGone = (k) => {
    k.gone = true; k.dead = Infinity; k.v = 0; k.hunting = false; k.whom = 0; k.root.visible = false;
    if (k.bones) for (let i = 0; i < k.bones.length; i++) k.bones[i].n.visible = false;
  };
  const foeRise = (k, x, z, y, yaw) => {
    // One of the Frost Warden's comes down out of his arena's roof.
    if (k.S.post.arena) { foeDrop(k, x, z, yaw); return; }
    // One that waited on a place walks out from its own post.
    foeHome(k); k.gone = false; k.x = x; k.z = z; k.y = y; k.yaw = yaw; k.root.position.x = x; k.root.position.y = y; k.root.position.z = z;
  };
  // Let fall from the arena's roof over (x, z), that place its post, burning blue all the while it is about (`burning`) but
  // for those that come before he does (`cold`):
  // it is down in about a second, heard and felt as it lands, and finds its feet as the object's does (keep-foes-sim.js `FALL`).
  const foeDrop = (k, x, z, yaw) => {
    k.S.post = { ...k.S.post, x, z, yaw };
    foeHome(k);
    k.gone = false; k.falling = true; k.stagger = FOES_SIM.FALL; k.lift = DROP.from; k.liftV = -DROP.push; k.cold = st.foes.some((q) => q.safe);
    k.root.position.x = x; k.root.position.z = z; k.root.position.y = k.y + k.lift; k.burn = 0;
    if (k.cold && !st.landings) { st.landings = []; for (let i = 0; i < DROP.bursts; i++) st.landings.push(impactMake(env.root)); }
  };
  // Down: the ground shakes all over the arena, and one that came before he does bursts it open as a cannon ball would.
  const foeLand = (k) => {
    k.falling = false; k.root.position.y = k.y;
    env.audio().ogreFall(k.x, k.y, k.z);
    if (k.cold) {
      const m = impactNext(st.landings);
      impactLay(m, k.x, k.y, k.z, DROP.blast); m.burn = DROP.burn;
      impactBits(env.fx, k.x, k.y, k.z, DROP.blast); env.audio().blast(k.x, k.y, k.z, DROP.blast);
    } else { env.audio().spikedSlam(k.x, k.y, k.z, DROP.heard); impactBits(env.fx, k.x, k.y, k.z, 0.5, ICE_FIRE_BITS); }
    const people = env.crew(), me = people && people.player, far = me ? Math.hypot(me.root.position.x - k.x, me.root.position.z - k.z) : 99;
    if (far < 60) { st.quakeAmp = Math.max(st.quake > 0 ? st.quakeAmp : 0, 0.2, 0.45 - far / 60); st.quake = SLAM.settle; }
  };
  // The Frost Warden's roar (`S.roar`), here and as the object has it: heard, and the arena shaking under it.
  const foeRoar = (k) => { k.roarT = 0; k.swing = -1; k.stagger = 0; k.v = 0; env.audio().wardenRoar(k.x, k.y + k.D.neck, k.z); st.quakeAmp = Math.max(st.quake > 0 ? st.quakeAmp : 0, 0.3); st.quake = SLAM.settle; };
  // With no Keep object, this page calls out those that wait on a place itself once the last that keeps it is down, as its `callUp` and `kept` do.
  const waving = (id) => { for (let i = 0; i < st.foes.length; i++) if (st.foes[i].S.from === id && !st.foes[i].gone) return true; return false; };
  const callUp = (id) => {
    for (let i = 0; i < st.foes.length; i++) if (st.foes[i].S.keeps === id && st.foes[i].dead < 0) return;
    if (!waving(id)) for (let i = 0; i < st.foes.length; i++) { const c = st.foes[i], W = c.S.post; if (c.S.from === id) foeRise(c, W.x, W.z, W.y, W.yaw); }
  };
  const kept = (k, p) => k.S.keeps !== undefined && (!!p && Math.hypot(p.x - k.S.post.x, p.z - k.S.post.z) < FOES_SIM.WAVE.held || waving(k.S.keeps));
  // A blow landed: a hit point off, the struck Ooga glowing red, and with none left the visitor stands back on the
  // islet, whole, every enemy back at its post.
  const redden = (node, v) => { node.ember = v; for (let i = 0; i < node.children.length; i++) redden(node.children[i], v); };
  // A blow that lands pushes the Ooga back from whoever dealt it (`push`, false for a wolf's jaws and the lava): a
  // little hop up and away, `HIT_PUSH.speed` m/s for a blow of 1, more for a harder one (`HIT_PUSH.more` a point, up to
  // `max`), the crew's own throw (`leap.thrown`), so it lands where the ground lets it.
  const HIT_PUSH = { speed: 4.2, more: 1.1, max: 7.5, up: 3.4 };
  const foeHit = (k, cave, damage = blowOf(k), push = true) => {
    // Warded (the wand's rune): no blow lands.
    if (health.warded) return;
    const p = cave.root.position;
    // Heard as one of the recorded strikes, at random (keep-audio.js `struck`).
    env.audio().struck(p.x, p.y, p.z);
    st.hurt = FLASH; st.hurtOn = cave;
    // `hit` answers true when the blow strikes them down.
    if (!health.hit(damage)) {
      if (push && !cave.camp.seat && !cave.grabbedBy) {
        const dx = p.x - k.x, dz = p.z - k.z, d = Math.hypot(dx, dz), ux = d > 0.05 ? dx / d : Math.sin(k.yaw), uz = d > 0.05 ? dz / d : Math.cos(k.yaw);
        const sp = Math.min(HIT_PUSH.max, HIT_PUSH.speed + (damage - 1) * HIT_PUSH.more);
        cave.leap.vx = ux * sp; cave.leap.vz = uz * sp; cave.leap.thrown = true; cave.leap.land = 0.25;
        cave.hopV = Math.max(cave.hopV, HIT_PUSH.up); cave.hop = Math.max(cave.hop, 0.05);
      }
      return;
    }
    for (let i = 0; i < st.foes.length; i++) if (st.foes[i].dead < 0) foeHome(st.foes[i]);
    fight.on = false; fight.dealt = false; fight.top = 0;
    env.down(cave, k);
  };
  // A great axe on the ground (`smash`): the smash heard, chunks of rock thrown up and out and dust rolling out to both
  // sides of the blow, low over the ground, from the scene's particles.
  // A green skeleton's sword meeting the ground: a small green ring shot out over it from where the blade struck
  // (`S.pulse`, its place ahead of the skeleton as a share of its reach). A fixed pool, the oldest reused.
  const PULSES = 6;
  const foePulse = (k) => {
    const M = k.S.pulse;
    if (!st.pulses) {
      st.pulses = [];
      for (let i = 0; i < PULSES; i++) { const n = createNode({ geometry: KM.greenRing(), visible: false, sightHidden: true, rotation: { x: -Math.PI / 2, y: 0, z: 0 } }); addChild(env.root, n); st.pulses.push({ n, t: 1, life: 1, size: 1 }); }
    }
    let w = st.pulses[0];
    for (let i = 0; i < st.pulses.length; i++) if (st.pulses[i].t / st.pulses[i].life > w.t / w.life) w = st.pulses[i];
    const x = k.x + Math.sin(k.yaw) * k.S.reach * M.ahead, z = k.z + Math.cos(k.yaw) * k.S.reach * M.ahead;
    w.n.position.x = x; w.n.position.y = env.ground(x, z, k.y + 1) + 0.07; w.n.position.z = z;
    w.t = 0; w.life = M.life; w.size = M.size;
  };
  const pulsesUpdate = (dt) => {
    if (!st.pulses) return;
    for (let i = 0; i < st.pulses.length; i++) {
      const w = st.pulses[i];
      if (w.t >= w.life) { w.n.visible = false; continue; }
      w.t += dt;
      const k = Math.min(1, w.t / w.life), s = 0.4 + w.size * (1 - (1 - k) * (1 - k));
      w.n.visible = k < 1; w.n.scale.x = w.n.scale.y = s; w.n.smokeOpacity = 0.85 * (1 - k);
    }
  };
  const foeSmash = (k) => {
    const M = k.S.smash, fx0 = Math.sin(k.yaw), fz0 = Math.cos(k.yaw), x = k.x + fx0 * M.ahead, z = k.z + fz0 * M.ahead, y = env.ground(x, z, k.y + 2), G = KM.smash();
    if (k.S.spiked) env.audio().spikedSlam(x, y, z, k.S.big); else env.audio().smash(x, y, z);
    for (let i = 0; i < M.rocks; i++) {
      const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 4.5;
      env.fx.spawnParticle(G.rocks[i % G.rocks.length], x + Math.cos(a) * 0.4, y + 0.15, z + Math.sin(a) * 0.4, Math.cos(a) * sp, 3 + Math.random() * 4.5, Math.sin(a) * sp, 0.9 + Math.random() * 0.6, 9, 14, y + 0.05);
    }
    for (let i = 0; i < M.dust; i++) {
      // Out to the left and the right of the blow, a few along it.
      const side = i % 2 ? 1 : -1, along = (Math.random() - 0.5) * 2.2, sp = (3 + Math.random() * 4) * side;
      const p = env.fx.spawnParticle(G.dust[i % G.dust.length], x + fx0 * along * 0.3, y + 0.25 + Math.random() * 0.3, z + fz0 * along * 0.3, fz0 * sp + fx0 * along, 0.5 + Math.random() * 0.9, -fx0 * sp + fz0 * along, 0.7 + Math.random() * 0.5, 1.2);
      if (p) p.smoke = true;
    }
  };
  // The visitor's own blows (crew.js `onSwing`): a moment after the swing starts, as its blade comes round, every
  // enemy before the driven Ooga within its weapon's reach takes the weapon's damage, more for a charged blow.
  // A sword's three cuts (crew.js `COMBO`, the step the crew names) each land their own way: the cross slash as any
  // blow, the backhand sweep wide to both sides, the overhead cut later, further out, twice as hard and knocking back.
  const HIT_AFTER = 0.16, HIT_ARC = 1.05;
  const CUTS = [
    { after: 0.15, arc: 1.05, reach: 0, hard: 1, push: 1, tilt: -0.75 },
    { after: 0.16, arc: 1.75, reach: 0, hard: 1, push: 1, tilt: 0.12 },
    { after: 0.4, arc: 4, reach: 0.2, hard: 2, push: 2.2, tilt: 0, spin: Math.PI * 2, life: 1, lead: 0.16 },
    { after: 0.88, arc: 0, reach: 0, hard: 2, push: 0, tilt: Math.PI / 2, slam: true },
  ];
  // The blue Ooga's cuts are a level 2 sword's (keep-foes-sim.js `blueooga`): each as long as the crew plays that
  // step, landing when ours lands, over our arc (the spin all round). A crew change that moves them throws here.
  const OOGA_RECOVER = (() => { const s = BL.crew.strikeOf(null, 0, "combo"); return s.total - s.strike; })();
  BLUE_OOGA.combo.cuts.forEach((c, i) => {
    const s = BL.crew.strikeOf(null, i, "combo"), u = CUTS[i];
    if (Math.abs(c.swing - s.total) > 1e-9 || Math.abs(c.at * c.swing - u.after) > 1e-9 || (c.all ? u.arc < Math.PI : c.arc !== u.arc)) throw new Error(`keep-foes-sim.js blueooga cut ${i} differs from a level 2 sword's`);
  });
  // The slam (the fourth cut) as the blade meets the ground: the view shaken, every enemy within SLAM.reach of the
  // Ooga struck and thrown SLAM.throw further out, rock and dust flung up and white rings rolling out over the ground
  // at once (as a ghost hunt's drop's do). Fixed pools.
  const SLAM = { reach: 2, throw: 4.5, speed: 26, fling: 7, quake: 0.7, settle: 0.6, rings: 3, every: 0.05, life: 0.55, size: 10, ring: 0.42, disc: 0.3, rocks: 30, dust: 0, smoke: 24, sparks: 40, spark: 7, from: 0.5, out: 4.5, rise: 0.35, start: 0.55, swell: 1.8, smokeLife: 0.55, fade: 0.6 };
  // The smoke's balls: the island's cartoon puff in pale greys, one geometry, a fixed pool.
  // A white orb of light that explodes outward from the Ooga as the slam lands (`slamDown`) and fades quickly, turned
  // to face the view (the eye `shake` is handed each frame). Nothing shows through the jump.
  const BEAM = { size: 1.6, burst: 0.28, wide: 7, flare: 1.7, chest: 0.55 };
  const beamOn = (cave) => {
    if (!st.beam) { st.beam = createNode({ geometry: KM.whiteOrb(), visible: false, sightHidden: true }); addChild(env.root, st.beam); }
    st.beam.geometry = fxOf().orb();
    st.beamCave = cave; st.beamT = 0; st.beamBurst = -1; st.beamWide = BEAM.wide;
  };
  const beamUpdate = (dt) => {
    const b = st.beam, cave = st.beamCave;
    if (!b || !cave) return;
    st.beamT += dt;
    if (st.beamBurst >= 0) st.beamBurst += dt;
    const k = st.beamBurst >= 0 ? st.beamBurst / BEAM.burst : 0;
    if (k >= 1 || st.beamT > 3) { b.visible = false; st.beamCave = null; return; }
    if (st.beamBurst < 0) { b.visible = false; return; }
    const p = cave.root.position, feet = st.beamBurst >= 0 ? st.beamFeet : p.y - cave.baseY, out = 1 - (1 - k) * (1 - k) * (1 - k);
    const y = feet + cave.traits.height * BEAM.chest, size = BEAM.size * (1 + (st.beamWide - 1) * out);
    b.visible = true;
    b.position.x = p.x; b.position.y = y; b.position.z = p.z;
    const dx = st.eyeX - p.x, dy = st.eyeY - y, dz = st.eyeZ - p.z;
    b.rotation.y = Math.atan2(dx, dz); b.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz));
    b.scale.x = b.scale.y = size; b.scale.z = 1;
    // Brightest the instant it lands, then fading fast as it spreads.
    b.smokeOpacity = BEAM.flare * (1 - k) * (1 - k);
  };
  // The slam's smoke, pale grey.
  const puffOf = (tones, glow) => {
    const g = { verts: [], faces: [], lines: [], castShadow: false };
    BL.hubModels.puff(g, 0, 0, 0, 0.56, 0.48, 0.56, tones.map(BL.math.hexToRgb), BL.math.mulberry32(11));
    // Lit a little from within, so it reads as smoke and not stone under the night sky.
    for (let i = 0; i < g.faces.length; i++) g.faces[i].emissive = Math.max(g.faces[i].emissive || 0, glow);
    return g;
  };
  // Every weapon's effects alike: white swooshes, the slam's white ground rings, glow and orb, and pale grey smoke.
  const FX = { swoosh: KM.swoosh, orb: KM.whiteOrb, ring: KM.whiteRing, disc: KM.whiteDisc, smoke: "smokeGrey" };
  // A Spiked Skeleton's ice axe sweeps blue.
  const ICE_FX = { ...FX, swoosh: () => KM.swooshTint(6) };
  // The frost blade's cuts sweep fire: its swoosh a sheet of flame, with flames lit along its arc as it goes.
  const FIRE_FX = { ...FX, swoosh: KM.fireSwoosh, fire: true };
  // The frost blade's and the maul's swooshes are fire.
  // Whose weapon an effect is worked out for: another player's while their attack plays here (`echoAttack`), else
  // this visitor's own.
  let wield = null;
  // Fire for the sword from level 2 (`sword2`, `sword4`) and the maul, white for every other weapon.
  const fiery = (skin, id) => skin === "sword4" || skin === "sword2" || id === "axe";
  // The sword's cuts sweep a slash across their arc (keep-models.js `slash`), as a trail is in the maintainer's
  // reference, white, orange and black at every level, the burning blades still lighting flames along the arc.
  const SWORD_FX = { ...FX, slash: 0 }, SWORD_FIRE_FX = { ...FIRE_FX, slash: 0 };
  // The frost blade's cuts sweep the maul's fire (`FIRE_FX`).
  const lookOf = (skin, id) => skin === "sword4" ? FIRE_FX : id === "sword" ? (fiery(skin, id) ? SWORD_FIRE_FX : SWORD_FX) : fiery(skin, id) ? FIRE_FX : FX;
  const fxOf = () => wield ? lookOf(wield.skin, wield.id) : lookOf(arms.skin(), arms.active);
  const activeId = () => wield ? wield.id : arms.active;
  const buildSmoke = () => {
    st.smokeGrey = puffOf(["#9d9891", "#b8b3ab", "#d2cdc5", "#e8e4de"], 0.18);
    const g = st.smokeGrey;
    st.smoke = [];
    for (let i = 0; i < SLAM.smoke; i++) { const n = createNode({ geometry: g, visible: false, sightHidden: true }); addChild(env.root, n); st.smoke.push({ n, cx: 0, cz: 0, y: 0, ux: 0, uz: 0, out: 0, size: 1, spin: 0 }); }
  };
  const buildRings = () => {
    st.rings = [];
    for (let i = 0; i < SLAM.rings + 1; i++) {
      const n = createNode({ geometry: i < SLAM.rings ? KM.whiteRing() : KM.whiteDisc(), visible: false, sightHidden: true, rotation: { x: -Math.PI / 2, y: 0, z: 0 } });
      addChild(env.root, n); st.rings.push({ n, t: -1 });
    }
  };
  // The slam's debris: small cubes of the ground's rock, smaller than a great axe's smash throws up.
  const SLAM_ROCKS = [["#2f2c2a", 0.12], ["#45413d", 0.09], ["#1f1d1c", 0.07], ["#5a554f", 0.1], ["#3a3633", 0.06]].map(([color, w]) => BL.models.box({ w, h: w, d: w, color }));
  const slamDown = (cave, b) => {
    const people = env.crew(), w = arms.ware(arms.active), p = cave.root.position, yaw = cave.root.rotation.y;
    const x = p.x + Math.sin(yaw) * 0.6, z = p.z + Math.cos(yaw) * 0.6, y = env.ground(x, z, p.y - cave.baseY + 1);
    env.audio().slam(x, y, z);
    // The maul's slam lets its pulse go from where it lands (`pulseStart`), red for its loadup's.
    if (activeId() === "axe") { const C = b.echo ? casterFor(cave, wield.id, wield.lv) : own; if (C) pulseStart(C, cave, !!b.loaded); }
    // The orb explodes outward from where the Ooga landed.
    if (st.beamCave === cave) { st.beamBurst = 0; st.beamFeet = y; }
    // A ring of thick smoke pushed out over the ground from where the Ooga landed.
    if (!st.smoke) buildSmoke();
    st.smokeT = 0;
    const tone = st[fxOf().smoke];
    for (let i = 0; i < st.smoke.length; i++) {
      const m = st.smoke[i], a = (i + (Math.random() - 0.5) * 0.6) / st.smoke.length * Math.PI * 2;
      m.cx = p.x; m.cz = p.z; m.y = y + 0.25 + Math.random() * 0.15; m.ux = Math.cos(a); m.uz = Math.sin(a);
      m.out = SLAM.out * (0.85 + Math.random() * 0.3); m.size = SLAM.start * (0.8 + Math.random() * 0.4); m.spin = (Math.random() - 0.5) * 2.4;
      m.n.rotation.x = Math.random() * 6; m.n.rotation.y = Math.random() * 6; m.n.visible = true; m.n.geometry = tone;
    }
    // The sword's swing heard as it lands; the maul's whoosh was heard as it set out (`swung`).
    if (activeId() !== "axe") env.audio().sword(x, y + 1, z);
    // Sword and maul alike shake the view hard as they slam (another player's, a little and only near).
    if (!b.echo) { st.quake = SLAM.settle; st.quakeAmp = 1; }
    else { const me = people && people.player, near = me ? Math.hypot(me.root.position.x - p.x, me.root.position.z - p.z) : 99; if (near < 14) { st.quake = Math.max(st.quake, SLAM.settle * 0.5); st.quakeAmp = Math.max(0.2, 0.5 - near / 30); } }
    // Every slam throws fire out every way.
    for (let i = 0; i < SLAM.sparks; i++) {
      const a = i / SLAM.sparks * Math.PI * 2 + Math.random() * 0.2, sp = SLAM.spark * (0.7 + Math.random() * 0.6);
      env.fx.spawnParticle(BOLT_BITS[i % BOLT_BITS.length], p.x, y + 0.9 + Math.random() * 0.6, p.z, Math.cos(a) * sp, 1 + Math.random() * 3, Math.sin(a) * sp, 0.5 + Math.random() * 0.4, 8, 2, y);
    }
    if (!st.rings) buildRings();
    const tint = fxOf();
    for (let i = 0; i < st.rings.length; i++) { const r = st.rings[i]; r.n.geometry = i < SLAM.rings ? tint.ring() : tint.disc(); r.t = -i * SLAM.every; r.n.position.x = p.x; r.n.position.y = y + 0.06 + i * 0.01; r.n.position.z = p.z; }
    const G = KM.smash();
    // Rocks thrown up and out of the ground where the blade went in, every way.
    for (let i = 0; i < SLAM.rocks; i++) {
      const a = (i + Math.random() * 0.8) / SLAM.rocks * Math.PI * 2, sp = 1.5 + Math.random() * 3;
      env.fx.spawnParticle(SLAM_ROCKS[i % SLAM_ROCKS.length], x + Math.cos(a) * 0.15, y + 0.1, z + Math.sin(a) * 0.15, Math.cos(a) * sp, 7 + Math.random() * 5, Math.sin(a) * sp, 1.4 + Math.random() * 0.6, 12, 16, y + 0.05);
    }
    for (let i = 0; i < SLAM.dust; i++) {
      const a = i / SLAM.dust * Math.PI * 2, sp = 3 + Math.random() * 3;
      const d = env.fx.spawnParticle(G.dust[i % G.dust.length], p.x + Math.cos(a) * 0.5, y + 0.2, p.z + Math.sin(a) * 0.5, Math.cos(a) * sp, 0.4 + Math.random() * 0.6, Math.sin(a) * sp, 0.7 + Math.random() * 0.4, 1.2);
      if (d) d.smoke = true;
    }
    if (!w || !people || cave !== people.player) return;
    const feet = p.y - cave.baseY;
    for (let i = 0; i < st.foes.length; i++) {
      const k = st.foes[i];
      if (k.dead >= 0) continue;
      const dx = k.x - p.x, dz = k.z - p.z, d = Math.hypot(dx, dz);
      if (d - k.S.r > SLAM.reach || feet < k.y - 1 || feet > k.y + k.S.tall) continue;
      const ux = d > 1e-3 ? dx / d : Math.sin(yaw), uz = d > 1e-3 ? dz / d : Math.cos(yaw);
      foeHurt(k, blowOn(k, b.cut.hard * (1 + b.charge)), ux, uz, 0);
      // Thrown back fast along the ground, stopped by whatever it meets (`foeUpdate`), standing or fallen; a skeleton
      // the blow broke apart has its bones flung out that way instead.
      k.shove = SLAM.throw; k.shoveX = ux; k.shoveZ = uz; k.stagger = Math.max(k.stagger, 0.8);
      if (k.dead >= 0 && k.bones) {
        k.shove = 0;
        for (let j = 0; j < k.bones.length; j++) { const bone = k.bones[j]; bone.vx += ux * SLAM.fling; bone.vz += uz * SLAM.fling; bone.vy += 0.5; }
      }
    }
  };
  const slamUpdate = (dt) => {
    if (st.quake > 0) st.quake = Math.max(0, st.quake - dt);
    if (KNOCK.t > 0) KNOCK.t = Math.max(0, KNOCK.t - dt);
    if (st.rumble > 0) st.rumble = Math.max(0, st.rumble - dt);
    if (st.smokeT >= 0) {
      st.smokeT += dt;
      const k = Math.min(1, st.smokeT / SLAM.smokeLife), go = 1 - (1 - k) * (1 - k) * (1 - k), shrink = k < 1 - SLAM.fade ? 1 : (1 - k) / SLAM.fade;
      for (let i = 0; i < st.smoke.length; i++) {
        const m = st.smoke[i], n = m.n, r = SLAM.from + (m.out - SLAM.from) * go, s = m.size * (1 + (SLAM.swell - 1) * go) * shrink;
        n.position.x = m.cx + m.ux * r; n.position.y = m.y + SLAM.rise * go; n.position.z = m.cz + m.uz * r;
        n.rotation.y += m.spin * dt; n.rotation.x += m.spin * 0.6 * dt;
        n.scale.x = n.scale.y = n.scale.z = s; n.visible = k < 1;
      }
      if (k >= 1) st.smokeT = -1;
    }
    if (!st.rings) return;
    for (let i = 0; i < st.rings.length; i++) {
      const r = st.rings[i];
      if (r.t >= SLAM.life || r.t === -1) { r.n.visible = false; continue; }
      r.t += dt;
      const k = r.t / SLAM.life, disc = i === st.rings.length - 1;
      r.n.visible = r.t > 0 && k < 1;
      if (!r.n.visible) { if (k >= 1) r.t = SLAM.life; continue; }
      const size = disc ? 2.2 + 2.5 * k : 1 + SLAM.size * (1 - (1 - k) * (1 - k));
      // Soft: faint, and fading in as well as out.
      r.n.scale.x = r.n.scale.y = size; r.n.smokeOpacity = (disc ? SLAM.disc * (1 - k) * (1 - k) : SLAM.ring * Math.min(1, k * 20) * (1 - k) * (1 - k));
    }
  };
  // The view shaken while the slam settles: put on after the camera is placed (`shake`), taken off before it moves
  // again (`unshake`).
  const QUAKE = { on: false, x: 0, y: 0, z: 0 };
  const shake = (camera) => {
    st.eyeX = camera.position.x; st.eyeY = camera.position.y; st.eyeZ = camera.position.z;
    if (QUAKE.on || (st.quake <= 0 && st.rumble <= 0 && KNOCK.t <= 0)) return;
    // The slam's jolt, and the long rumble of the wand's rune (`RUNE.shake`), easing off over its last second.
    const a = (st.quake > 0 ? SLAM.quake * st.quakeAmp * (st.quake / SLAM.settle) ** 2 : 0) + (st.rumble > 0 ? RUNE.amp * Math.min(1, st.rumble) : 0);
    QUAKE.x = (Math.random() - 0.5) * 2 * a; QUAKE.y = (Math.random() - 0.5) * 2 * a; QUAKE.z = (Math.random() - 0.5) * 2 * a;
    // A blow taken (`KNOCK`), across the view and down.
    if (KNOCK.t > 0) {
      const k = KNOCK.t / KNOCK.time, b = KNOCK.amp * k * k * Math.cos((1 - k) * Math.PI * 2 * KNOCK.swings), dx = camera.target.x - camera.position.x, dz = camera.target.z - camera.position.z, l = Math.hypot(dx, dz) || 1;
      QUAKE.x -= dz / l * b * KNOCK.side; QUAKE.z += dx / l * b * KNOCK.side; QUAKE.y -= b * 0.6;
    }
    camera.position.x += QUAKE.x; camera.position.y += QUAKE.y; camera.position.z += QUAKE.z;
    camera.target.x += QUAKE.x * 0.6; camera.target.y += QUAKE.y * 0.6; camera.target.z += QUAKE.z * 0.6;
    QUAKE.on = true;
  };
  const unshake = (camera) => {
    if (!QUAKE.on) return;
    QUAKE.on = false;
    camera.position.x -= QUAKE.x; camera.position.y -= QUAKE.y; camera.position.z -= QUAKE.z;
    camera.target.x -= QUAKE.x * 0.6; camera.target.y -= QUAKE.y * 0.6; camera.target.z -= QUAKE.z * 0.6;
  };
  // Each cut throws a white swoosh of light out just past the blade's reach, in the plane the blade cut through, and
  // the blow lands as far out as it goes. A fixed pool of three.
  const SWOOSH = { reach: 0.6, life: 0.24, grow: 0.35 };
  const SW_FLAT = BL.math.quat.create(), SW_TILT = BL.math.quat.create(), SW_YAW = BL.math.quat.create();
  BL.math.quat.fromAxisAngle(SW_FLAT, 1, 0, 0, Math.PI / 2);
  const buildSwooshes = () => {
    st.swooshes = [];
    for (let i = 0; i < 5; i++) { const n = createNode({ geometry: KM.swoosh(), visible: false, sightHidden: true }); n.quaternion = BL.math.quat.create(); addChild(env.root, n);
      // Its other face, since a picture shows from one side only.
      const back = createNode({ geometry: KM.swoosh(), sightHidden: true, rotation: { x: 0, y: Math.PI, z: 0 } }); addChild(n, back);
      st.swooshes.push({ n, back, t: 0, size: 1, yaw: 0, spin: 0, cave: null, life: SWOOSH.life, plane: BL.math.quat.create(), fire: false, from: 1, lit: 0, slash: -1 });
    }
    // Every frame of the sword's slashes made now, so none is painted mid-fight.
    for (let style = 0; style < KM.SLASH.styles.length; style++) for (let f = 0; f < KM.SLASH.frames; f++) KM.slash(style * 16 + f);
  };
  // The maul at level 1 throws no swoosh: its strikes are the hammer's weight alone.
  const swooshless = (id, level) => id === "axe" && level === 1;
  const swooshOut = (cave, cut, reach, look = fxOf()) => {
    if (!st.swooshes) buildSwooshes();
    let w = st.swooshes[0];
    for (let i = 0; i < st.swooshes.length; i++) { if (st.swooshes[i].t <= 0) { w = st.swooshes[i]; break; } }
    const p = cave.root.position, q = BL.math.quat;
    // The frost blade's swoosh is fire, every other weapon's white.
    w.slash = look.slash === undefined ? -1 : look.slash;
    w.n.geometry = w.back.geometry = w.slash < 0 ? look.swoosh() : KM.slash(w.slash * 16);
    w.fire = !!look.fire; w.from = cut === CUTS[1] || cut.from > 0 ? 1 : -1; w.lit = 0;
    q.fromAxisAngle(SW_TILT, 0, 0, 1, cut.tilt);
    q.multiply(w.plane, SW_TILT, SW_FLAT);
    w.yaw = cave.root.rotation.y - (cut.spin ? 1.3 : 0); w.spin = cut.spin || 0; w.cave = cave; w.life = cut.life || (w.fire ? SWEEP.life : SWOOSH.life);
    q.fromAxisAngle(SW_YAW, 0, 1, 0, w.yaw);
    q.multiply(w.n.quaternion, SW_YAW, w.plane);
    w.n.position.x = p.x; w.n.position.y = p.y + 0.3 * cave.traits.height; w.n.position.z = p.z;
    w.size = reach / 0.9; w.t = w.life;
  };
  // The wand throws a fire swoosh with its second and third strikes, its two cuts at level 1 and its casts from level 2, the top sword's (`sword4`) swoosh
  // `grow` times as large: the cross slash's plane for the second, the backhand's for the third.
  const WAND_FIRE_SWOOSH = { grow: 1.4 };
  const wandSwoosh = (cave, step) => {
    const people = env.crew(), h = cave.traits.height, cut = CUTS[step === 1 ? 0 : 1];
    if (!people) return;
    // The top sword's reach (crew.js `meleeReach`), its blade's length from its cells, without building it.
    const blade = Math.hypot(0.625, 0.15) * h + (KM.FROST.blade[1] + 1) * h / 16 * KM.FROST.cell;
    swooshOut(cave, cut, (blade + 0.45 + cut.reach + SWOOSH.reach) * WAND_FIRE_SWOOSH.grow, FIRE_FX);
  };
  // A fire swoosh's sweep: while it shows, flames are lit along its arc from one horn to the other (a spinning cut's
  // all round as it goes), each a bit of fire from the scene's particles thrown out along the arc and rising as it
  // dies. `rate` flames a second, the arc swept in the first `over` of the swoosh's life.
  const SWEEP = { life: 0.34, rate: 150, over: 0.55, arc: Math.PI / 3, life0: 0.22, life1: 0.3, out: 2.6, rise: 2.2 };
  const SWEEP_BITS = [["#ff7a1a", 0.13], ["#ffb347", 0.1], ["#ffe9a0", 0.07], ["#ff4d12", 0.12], ["#ffd070", 0.09]].map(([color, w]) => BL.models.particleGeometry(color, w, 1));
  const SWEEP_AT = [0, 0, 0];
  const turned = (out, q, x, y, z) => {
    const qx = q[0], qy = q[1], qz = q[2], qw = q[3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    out[0] = x + qw * tx + qy * tz - qz * ty; out[1] = y + qw * ty + qz * tx - qx * tz; out[2] = z + qw * tz + qx * ty - qy * tx;
    return out;
  };
  const sweepFire = (w, k, size, dt) => {
    w.lit += SWEEP.rate * dt;
    const head = Math.min(1, k / SWEEP.over), P = w.n.position;
    while (w.lit >= 1) {
      w.lit -= 1;
      // Where along the arc: at the sweep's head, or anywhere behind it once it has gone by.
      const along = w.spin ? Math.random() : Math.max(0, head - Math.random() * 0.22), a = w.from * (along * 2 - 1) * SWEEP.arc, r = (0.72 + Math.random() * 0.24) * size;
      turned(SWEEP_AT, w.n.quaternion, Math.sin(a) * r, Math.cos(a) * r, 0);
      const ux = SWEEP_AT[0] / r, uy = SWEEP_AT[1] / r, uz = SWEEP_AT[2] / r, sp = SWEEP.out * (0.4 + Math.random() * 0.8);
      env.fx.spawnParticle(SWEEP_BITS[(Math.random() * SWEEP_BITS.length) | 0], P.x + SWEEP_AT[0], P.y + SWEEP_AT[1], P.z + SWEEP_AT[2], ux * sp, uy * sp + SWEEP.rise * Math.random(), uz * sp, SWEEP.life0 + Math.random() * SWEEP.life1, 9, -1.5, -1e3);
    }
  };
  // The frost blade in an Ooga's hand, the visitor's or another player's, burns: small flames stand off both its edges,
  // flickering, each a node on the blade itself (`KM.FROST.flames`), and embers lift off it into the air from the
  // scene's particles. Only while it is drawn. Each Ooga keeps its own (`cave.keepBurn`): the club node its flames hang
  // on, hung afresh on a new one (a body built anew), when its next ember is due, and whether it was drawn last frame.
  const BLADE = { ember: 0.06, rise: 0.9, drift: 0.35, life: 0.45 };
  const BLADE_BITS = [["#ff7a1a", 0.05], ["#ffb347", 0.04], ["#ffe9a0", 0.03]].map(([color, w]) => BL.models.particleGeometry(color, w, 1));
  // Other players' embers come out of the same particles as the fight's: only within `near` m of the visitor, and no
  // more than `rate` a second between them all.
  const OTHERS = { near: 30, rate: 40, most: 4 };
  let othersRoom = 0, burnClock = 0;
  const bladeWide = KM.FROST.wide;
  // Where along each the embers lift off it, as shares of its length up from the grip, and how far either side.
  // The wand carries it at every level, the maul (`axe`, its head) from level 2 (`LEVEL2`); the sword
  // carries none (at level 3 the frost blade has its own flames).
  const DUSTED = { wand: [0.1, 1, 0.08], axe: [0.72, 1, 0.22] };
  const LEVEL2 = { axe: true };
  // From level 2 the wand's gem glows brighter: the club node's `glow`, which scales its faces' own light.
  const GEM_GLOW = { wand: 1.8 };
  // Whether an ember of `cave`'s is due. None on the first frame it is drawn, when its place in the world is stale.
  const emberDue = (cave, B, dt, mine) => {
    if (!B.lit) { B.lit = true; return false; }
    if ((B.due -= dt) > 0) return false;
    B.due = BLADE.ember * (0.6 + Math.random() * 0.8);
    if (mine) return true;
    const people = env.crew(), me = people && people.player, p = cave.root.position, q = me && me.root.position;
    if (othersRoom < 1 || !q || Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > OTHERS.near) return false;
    othersRoom--;
    return true;
  };
  const dustOff = (cave, club, D) => {
    const top = BL.scene.boundsOf(club.geometry).max[1], y = top * (D[0] + Math.random() * (D[1] - D[0])), side = cave.traits.height * D[2] * (Math.random() * 2 - 1);
    BL.math.mat4.transformPoint(SWEEP_AT, club.world, 0, y, side);
    env.fx.spawnParticle(BLADE_BITS[(Math.random() * BLADE_BITS.length) | 0], SWEEP_AT[0], SWEEP_AT[1], SWEEP_AT[2], (Math.random() - 0.5) * BLADE.drift, BLADE.rise * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * BLADE.drift, BLADE.life * (0.6 + Math.random() * 0.8), 8, -0.6, -1e3);
  };
  // `cave`'s weapon in the look `skin` at level `at`, or null for none of the land's in its hand.
  const burn = (cave, skin, at, dt, mine) => {
    if (!skin && !cave.keepBurn) return;
    const club = cave.parts.club, B = cave.keepBurn || (cave.keepBurn = { club: null, flames: [], due: 0, lit: false });
    const drawn = !!skin && cave.weapon.primaryEquipped && club.visible !== false && cave.root.visible !== false, on = drawn && skin === "sword4";
    club.glow = GEM_GLOW[skin] && at >= 2 ? GEM_GLOW[skin] : 1;
    if (!on) for (let i = 0; i < B.flames.length; i++) B.flames[i].visible = false;
    if (!drawn) { B.lit = false; return; }
    if (!on) {
      // The wand, and the maul from level 2, carry the same dust of embers off them, without the blade's flames.
      if (DUSTED[skin] && (!LEVEL2[skin] || at >= 2) && emberDue(cave, B, dt, mine)) dustOff(cave, club, DUSTED[skin]);
      return;
    }
    const F = KM.FROST, HELD = KM.HELD.sword4, u = cave.traits.height / 16 * F.cell * HELD[0], lift = cave.traits.height / 16 * HELD[1], Y0 = F.blade[0], span = F.blade[1] - Y0;
    if (B.club !== club) {
      B.club = club; B.flames.length = 0;
      for (let i = 0; i < F.flames.length; i++) { const n = createNode({ geometry: KM.bladeFlame(), sightHidden: true }); addChild(club, n); B.flames.push(n); }
    }
    for (let i = 0; i < B.flames.length; i++) {
      const n = B.flames[i], [f, edge, big] = F.flames[i], lick = 0.75 + 0.3 * Math.sin(burnClock * (11 + i * 1.7) + i * 2.1) + 0.12 * Math.sin(burnClock * 23 + i);
      n.visible = true;
      n.position.x = 0; n.position.y = (Y0 + f * span) * u + lift; n.position.z = edge * bladeWide(f) * u;
      // Leaning out from its edge and a little up the blade.
      n.rotation.x = Math.sign(edge) * (0.95 + 0.2 * Math.sin(burnClock * 7 + i * 1.3));
      const size = big * cave.traits.height * 0.75;
      n.scale.x = n.scale.z = size * (0.85 + 0.15 * lick); n.scale.y = size * lick;
    }
    if (!emberDue(cave, B, dt, mine)) return;
    const f = Math.random(), z = (Math.random() * 2 - 1) * bladeWide(f) * u;
    BL.math.mat4.transformPoint(SWEEP_AT, club.world, 0, (Y0 + f * span) * u + lift, z);
    env.fx.spawnParticle(BLADE_BITS[(Math.random() * BLADE_BITS.length) | 0], SWEEP_AT[0], SWEEP_AT[1], SWEEP_AT[2], (Math.random() - 0.5) * BLADE.drift, BLADE.rise * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * BLADE.drift, BLADE.life * (0.6 + Math.random() * 0.8), 8, -0.6, -1e3);
  };
  const bladeUpdate = (dt, elapsed) => {
    const people = env.crew(), cave = people && people.player;
    burnClock = elapsed; othersRoom = Math.min(OTHERS.most, othersRoom + OTHERS.rate * dt);
    if (cave) burn(cave, arms.skin(), arms.active ? purse.level(arms.active) : 1, dt, true);
  };
  /** Another player's weapon burning as the visitor's does (`BL.keepRemoteArms`' `pose` put it in their hand). */
  const burnOther = (cave, dt) => burn(cave, cave.keepSkin || null, cave.keepLevel || 1, dt, false);
  const swooshUpdate = (dt) => {
    if (!st.swooshes) return;
    for (let i = 0; i < st.swooshes.length; i++) {
      const w = st.swooshes[i];
      if (w.t <= 0) continue;
      w.t -= dt;
      const k = 1 - Math.max(0, w.t) / w.life;
      // A spinning cut's swoosh goes round with the blade, as far as the body has spun.
      if (w.spin) { BL.math.quat.fromAxisAngle(SW_YAW, 0, 1, 0, w.yaw + w.cave.comboSpin); BL.math.quat.multiply(w.n.quaternion, SW_YAW, w.plane); }
      const size = w.size * (1 - SWOOSH.grow + SWOOSH.grow * k);
      // A spinning cut's swoosh shows only while the body unwinds.
      const stroke = w.spin ? w.cave.comboStroke : 0;
      w.n.visible = w.t > 0 && (!w.spin || stroke > 0 && stroke < 1);
      if (w.fire && w.n.visible) sweepFire(w, w.spin ? stroke : k, size, dt);
      if (w.slash >= 0) {
        // The slash sweeps across its arc a frame at a time, the way the cut goes (mirrored for a cut from the right).
        const along = w.spin ? stroke : k, frame = Math.min(KM.SLASH.frames - 1, Math.floor(along * KM.SLASH.frames));
        w.n.geometry = w.back.geometry = KM.slash(w.slash * 16 + frame);
        w.n.scale.x = w.from * w.size; w.n.scale.y = w.n.scale.z = w.size;
        w.n.smokeOpacity = w.back.smokeOpacity = Math.min(1, (1 - along) * 4);
        continue;
      }
      w.n.scale.x = w.n.scale.y = w.n.scale.z = size; w.n.smokeOpacity = w.back.smokeOpacity = w.spin ? Math.min(1, stroke * 6, (1 - stroke) * 3) : (1 - k) * (1 - k);
    }
  };
  // The wand's fireball (crew.js `CAST`, the crew's `onCast`): a ball of orange fire off the wand's tip, flying where
  // the crosshair points (the pilot's `aimTarget`, as a rifle's round does; straight ahead, level, where the view looks
  // back at the Ooga or there is none, and always out of combat), and onto an enemy within `far` m that lies within `assist` rad of that line or
  // its own width past it, the nearest to the line, trailing sparks, bursting on the first enemy it meets (the wand's damage, more for a charged cast) or on whatever
  // stands in its way (the scene's `air`), and past `range` where it has got to. An enemy it meets is thrown back `throw` m along
  // its flight (a skeleton it breaks apart has its bones flung that way). Its whoosh, burst and sparks are at `level`
  // of the cannon's. A fixed pool.
  const BOLT = { pool: 16, v: 0.32, tap: 0.5, level: 0.5, speed: 44, step: 0.35, range: 70, far: 60, assist: 0.06, size: 0.95, chest: 0.6, ahead: 0.75, side: 0.12, hit: 0.3, push: 0.7, throw: 3, fling: 5, trail: 0.022, sparks: 14 };
  // The wand from level 2 (crew.js `VOLLEY`): its second strike throws three balls in a V, and its
  // third lobs one in an arc (`lob`) to land `dist` m ahead, flying `speed` m/s across under `g` m/s², which bursts where
  // it comes down or on whatever it meets first, as a fireball does.
  const LOB = { dist: 10, speed: 11, g: 24 };
  const bolts = () => {
    if (!st.bolts) {
      st.bolts = [];
      for (let i = 0; i < BOLT.pool; i++) {
        const n = createNode({ geometry: KM.fireball(), visible: false, sightHidden: true, scale: { x: BOLT.size, y: BOLT.size, z: BOLT.size } });
        addChild(env.root, n);
        st.bolts.push({ n, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, g: 0, gone: 0, trail: 0, hard: 0, burst: 1, live: false, star: false });
      }
    }
    return st.bolts;
  };
  /** Ball `b`, launched from x, y, z, lobbed along dx, dz to come down `LOB.dist` m on, on the ground there. */
  const lob = (b, x, y, z, dx, dz) => {
    const l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, T = LOB.dist / LOB.speed, gx = x + ux * LOB.dist, gz = z + uz * LOB.dist;
    const gy = env.ground(gx, gz, y + 2), land = gy > y - 30 ? gy : y - 1;
    b.vx = ux * LOB.speed; b.vz = uz * LOB.speed; b.vy = (land - y + 0.5 * LOB.g * T * T) / T; b.g = LOB.g; b.sp = Math.hypot(LOB.speed, Math.abs(b.vy) + LOB.g * T);
  };
  const AIM_AT = { x: 0, y: 0, z: 0 };
  const cast = (cave, charge, aimAt) => {
    const w = arms.ware(arms.active), people = env.crew();
    if (!w || !people || cave !== people.player) return;
    const p = cave.root.position, yaw = cave.root.rotation.y + (cave.weapon.aiming ? cave.weapon.aimYaw : 0), feet = p.y - cave.baseY, h = cave.traits.height;
    const fx0 = Math.sin(yaw), fz0 = Math.cos(yaw);
    // Off the wand's tip: before the right shoulder, at the chest.
    const x = p.x + fx0 * BOLT.ahead - fz0 * BOLT.side, y = feet + h * BOLT.chest, z = p.z + fz0 * BOLT.ahead + fx0 * BOLT.side;
    let dx = fx0, dy = 0, dz = fz0;
    // Out of combat there is no crosshair to aim by: the ball flies level, the way the Ooga faces.
    const level = !cave.weapon.aiming;
    if (aimAt && !level) {
      aimAt(AIM_AT);
      const ax = AIM_AT.x - x, ay = AIM_AT.y - y, az = AIM_AT.z - z, l = Math.hypot(ax, ay, az);
      if (l > 0.5 && ax * fx0 + az * fz0 > 0.2 * Math.hypot(ax, az)) { dx = ax / l; dy = ay / l; dz = az / l; }
    }
    let best = Infinity, tx = dx, ty = dy, tz = dz;
    for (let i = 0; i < st.foes.length; i++) {
      const k = st.foes[i];
      if (k.dead >= 0) continue;
      const ex = k.x - x, ey = k.y + k.D.hip * 1.1 - y, ez = k.z - z, d = Math.hypot(ex, ey, ez);
      if (d > BOLT.far || d < 0.01) continue;
      const off = Math.acos(Math.max(-1, Math.min(1, (ex * dx + ey * dy + ez * dz) / d)));
      if (off < best && off < Math.max(BOLT.assist, Math.atan2(k.S.r + BOLT.hit, d))) { best = off; tx = ex / d; ty = ey / d; tz = ez / d; }
    }
    dx = tx; dy = ty; dz = tz;
    if (level) { const l = Math.hypot(dx, dz) || 1; dx /= l; dy = 0; dz /= l; }
    // The wand's cast held drawn up rains instead (`RAIN`).
    if (own.heldLast >= RAIN.at) { own.heldLast = 0; return; }
    const list = bolts();
    let b = list[0];
    for (let i = 0; i < list.length; i++) { if (!list[i].live) { b = list[i]; break; } if (list[i].gone > b.gone) b = list[i]; }
    b.live = true; b.x = x; b.y = y; b.z = z; b.vx = dx * BOLT.speed; b.vy = dy * BOLT.speed; b.vz = dz * BOLT.speed; b.gone = 0; b.trail = 0; b.sp = 0; b.g = 0;
    b.hard = 1 + charge; b.star = false;
    // One let go without being held drawn up bursts at `tap` of the size and loudness of one that was.
    b.burst = (own.heldLast >= DRAW_IN.heard ? 1 : BOLT.tap) * BOLT.level; own.heldLast = 0;
    b.struck = null; b.echo = false; b.n.geometry = KM.fireball();
    b.green = false;
    // The wand from level 2: its third cast lobbed in an arc.
    const step = cave.weapon.spellStep, volley = arms.active === "wand" && purse.level("wand") >= 2;
    if (volley && step === 2) lob(b, x, y, z, dx, dz);
    if (volley && (step === 1 || step === 2)) wandSwoosh(cave, step);
    tellAttack(cave, "cast", { dx, dy, dz, step, charge, held: b.burst >= BOLT.level ? DRAW_IN.heard : 0 });
    b.n.visible = true; b.n.position.x = x; b.n.position.y = y; b.n.position.z = z; b.n.scale.x = b.n.scale.y = b.n.scale.z = BOLT.size;
    // The wand's second cast from level 2 throws two more balls out either side of the first, in a V.
    if (volley && step === 1) {
      for (let s = -1; s <= 1; s += 2) {
        let o = list[0];
        for (let i = 0; i < list.length; i++) { if (!list[i].live) { o = list[i]; break; } if (list[i].gone > o.gone) o = list[i]; }
        const c = Math.cos(s * BOLT.v), n = Math.sin(s * BOLT.v), vx = dx * c + dz * n, vz = dz * c - dx * n;
        o.live = true; o.x = x; o.y = y; o.z = z; o.vx = vx * BOLT.speed; o.vy = dy * BOLT.speed; o.vz = vz * BOLT.speed; o.gone = 0; o.trail = 0; o.sp = 0; o.g = 0;
        o.hard = b.hard; o.burst = b.burst; o.star = false; o.green = false; o.struck = null; o.echo = false; o.n.geometry = b.n.geometry;
        o.n.visible = true; o.n.scale.x = o.n.scale.y = o.n.scale.z = BOLT.size; o.n.position.x = x; o.n.position.y = y; o.n.position.z = z;
      }
    }
    env.audio().fireball(x, y, z, BOLT.level);
  };
  // Where a place has the cannons' burst (`env.impact`, the yard's) the fireball bursts as a cannon's ball does, on
  // the ground under it when that is near; otherwise in a shower of sparks.
  const boltBurst = (b) => {
    b.live = false; b.n.visible = false;
    // The top sword's star: every enemy near the burst struck too (but the one it met).
    if (b.star) {
      b.star = false;
      for (let i = 0; i < st.foes.length; i++) {
        const e = st.foes[i];
        if (e === b.struck || e.dead >= 0 || Math.abs(e.y - b.y) > 4) continue;
        const dx = e.x - b.x, dz = e.z - b.z;
        if (Math.hypot(dx, dz) - e.S.r > STAR.splash) continue;
        foeHurt(e, blowOn(e, b.hard), dx, dz, 0.5); thrown(e, dx, dz, BOLT.throw, BOLT.fling);
      }
    }
    // Green fire bursts green, in sparks of its own, wherever it is.
    if (b.green) {
      env.audio().fireHit(b.x, b.y, b.z);
      for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 4.5; env.fx.spawnParticle(GREEN_BITS[i % GREEN_BITS.length], b.x, b.y, b.z, Math.cos(a) * sp, 1 + Math.random() * 3.5, Math.sin(a) * sp, 0.35 + Math.random() * 0.4, 8, 4, b.y - 2); }
      return;
    }
    if (env.impact) { const g = env.ground(b.x, b.z, b.y + 0.3); env.impact(b.x, g > b.y - 2.5 ? Math.min(g, b.y) : b.y, b.z, b.burst); return; }
    env.audio().fireHit(b.x, b.y, b.z);
    for (let i = 0, n = Math.round(BOLT.sparks * BOLT.level); i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 1.5 + Math.random() * 4;
      env.fx.spawnParticle(BOLT_BITS[i % BOLT_BITS.length], b.x, b.y, b.z, Math.cos(a) * sp, 1 + Math.random() * 3.5, Math.sin(a) * sp, 0.35 + Math.random() * 0.35, 8, 4, b.y - 2);
    }
  };
  // Thrown back along (dx, dz) `far` m by a blow, standing or fallen, stopped by whatever it meets (`shoved`); a
  // skeleton the blow broke apart has its bones flung that way at `fling` instead.
  const thrown = (k, dx, dz, far, fling) => {
    const d = Math.hypot(dx, dz) || 1;
    k.shove = far; k.shoveX = dx / d; k.shoveZ = dz / d; k.stagger = Math.max(k.stagger, 0.8);
    if (k.dead < 0 || !k.bones) return;
    k.shove = 0;
    for (let j = 0; j < k.bones.length; j++) { const bone = k.bones[j]; bone.vx += k.shoveX * fling; bone.vz += k.shoveZ * fling; bone.vy += 0.5; }
  };
  // The wand's cast (and the top sword's loadup) held `at` s: its rune laid round the Ooga's feet at once, heard as
  // keep-audio.js `wandRain`, every enemy within `hold` m held where it stands until it is over. Meanwhile a white beam
  // comes down from the sky on the Ooga in pulses and the rune (its charge's, in white) is `r` m round, with its
  // curtains of light and fairy dust (`RUNE`'s, scaled to it). Let go after `LOAD_FULL` s, its fire comes down in a
  // star before the Ooga (`STAR`); sooner, it is over. Under a roof (the halls, where there is no `env.impact`) its
  // fire comes from just under it (`low`).
  const RAIN = { at: 0.5, dark: 0.4, darkIn: 0.6, darkFor: 2, hold: 10, low: 4 };
  // Its dust: small red orbs.
  const RAIN_DUST = [["#ff2a1a", 0.035], ["#ff4a2a", 0.03], ["#e01810", 0.035], ["#ff6a40", 0.028]].map(([color, w]) => BL.models.particleGeometry(color, w, 1));
  // An aura under the Ooga (the wand's rain's, and in white at half its size the frost blade's lightning's): the rune
  // flat round its feet `r` m round (`disc`, its two variants of keep-models.js `runeCircle`), a thin beam down on it
  // from the sky (`beam`, `beamWide` across and `sky` tall), curtains of light standing up off it (`beams` of
  // `curtain(i)`, `tall` and `wide`) and dust shooting up all over it (`dust` a second of `bits`), coming up over
  // `grow` s and fading over `fade` s once let go, following the Ooga. With `orbs`, that many balls of fire (`orb`)
  // rise out of the ground one after another and circle the Ooga, each riding up and down on its own (`ORBIT`); with
  // `ring`, a fence of short beams (`ring.curtain`, `ring.tall`) stands round the rune's outer edge, turning with it.
  const ORBIT = { rise: 0.3, gap: 0.08, r: [0.34, 0.48], spin: 5.2, low: 0.35, high: 2.2, bob: [2.6, 4.2], size: 0.3 };
  const auraOf = (look) => {
    const A = { on: false, t: 0, out: 0, cave: null, disc: null, glow: null, beam: null, beams: [], orbs: [], fence: [], spin: 0, dust: 0 };
    const start = (cave) => {
      if (!A.disc || A.disc.parent !== env.root) {
        const flat = (geometry) => { const n = createNode({ geometry, visible: false, sightHidden: true, rotation: { x: -Math.PI / 2, y: 0, z: 0 } }); addChild(env.root, n); return n; };
        A.disc = flat(KM.runeCircle(look.disc[0])); A.glow = flat(KM.runeCircle(look.disc[1]));
        A.beam = createNode({ geometry: look.beam(), visible: false, sightHidden: true }); addChild(env.root, A.beam);
        A.beams = [];
        for (let i = 0; i < look.beams; i++) { const n = createNode({ geometry: look.curtain(i), visible: false, sightHidden: true }); addChild(env.root, n); A.beams.push({ n, a: 0, d: 0, tall: 1, wide: 1, delay: 0, phase: 0 }); }
        A.orbs = [];
        for (let i = 0; i < (look.orbs || 0); i++) { const n = createNode({ geometry: look.orb(), visible: false, sightHidden: true }); addChild(env.root, n); A.orbs.push({ n, a: 0, d: 0, bob: 1, phase: 0 }); }
        A.fence = [];
        for (let i = 0; i < (look.ring ? look.ring.count : 0); i++) { const n = createNode({ geometry: look.ring.curtain(i), visible: false, sightHidden: true }); addChild(env.root, n); A.fence.push({ n, phase: 0 }); }
      }
      for (let i = 0; i < A.orbs.length; i++) {
        const o = A.orbs[i];
        o.a = i / A.orbs.length * Math.PI * 2; o.d = look.r * (ORBIT.r[0] + Math.random() * (ORBIT.r[1] - ORBIT.r[0]));
        o.bob = ORBIT.bob[0] + Math.random() * (ORBIT.bob[1] - ORBIT.bob[0]); o.phase = Math.random() * Math.PI * 2;
      }
      for (const f of A.fence) f.phase = Math.random() * 10;
      for (let i = 0; i < A.beams.length; i++) {
        const b = A.beams[i];
        b.a = Math.random() * Math.PI * 2; b.d = i < look.beams * 0.7 ? look.r * (0.78 + Math.random() * 0.2) : look.r * Math.random() * 0.6;
        b.tall = look.tall[0] + Math.random() * (look.tall[1] - look.tall[0]); b.wide = look.wide[0] + Math.random() * (look.wide[1] - look.wide[0]);
        b.delay = Math.random() * 0.4; b.phase = Math.random() * 10;
      }
      A.on = true; A.t = 0; A.out = 0; A.cave = cave; A.spin = Math.random() * Math.PI * 2; A.dust = 0;
    };
    const stop = () => { if (A.on) { A.on = false; A.out = look.fade; } };
    const update = (dt) => {
      if (!A.disc || A.disc.parent !== env.root) return;
      const cave = A.cave;
      if (A.on) A.t += dt; else if (A.out > 0) A.out = Math.max(0, A.out - dt);
      const level = Math.min(1, A.t / look.grow) * (A.on ? 1 : A.out / look.fade);
      if (level <= 0 || !cave) { A.disc.visible = A.glow.visible = A.beam.visible = false; for (const b of A.beams) b.n.visible = false; for (const o of A.orbs) o.n.visible = false; for (const f of A.fence) f.n.visible = false; if (!A.on) A.cave = null; return; }
      const p = cave.root.position, feet = p.y - cave.baseY - liftOf(cave), t = A.t, D = 2 * look.r, up = Math.min(1, t / look.grow);
      for (const [n, size, op] of [[A.disc, D * (0.6 + 0.4 * BL.math.ease.outQuad(up)), level], [A.glow, D * (0.62 + 0.42 * BL.math.ease.outQuad(up)), level * (0.55 + 0.25 * Math.sin(t * 7))]]) {
        n.visible = true; n.position.x = p.x; n.position.y = feet + (n === A.glow ? 0.07 : 0.05); n.position.z = p.z;
        n.rotation.z = A.spin + t * RUNE.spin * 3; n.scale.x = n.scale.y = size; n.smokeOpacity = op;
      }
      // The thin beam down on the Ooga, turned to the view.
      const bm = A.beam;
      bm.visible = true; bm.position.x = p.x; bm.position.y = feet; bm.position.z = p.z;
      bm.rotation.y = Math.atan2(st.eyeX - p.x, st.eyeZ - p.z);
      // With `pulse` (a second's beats), it comes down in beats: bright and wide on each, faint between.
      const beat = look.pulse ? Math.pow(0.5 + 0.5 * Math.cos(t * look.pulse * Math.PI * 2), 3) : 1;
      bm.scale.x = look.beamWide * (0.85 + 0.15 * Math.sin(t * 11)) * (look.pulse ? 0.75 + 0.25 * beat : 1); bm.scale.y = look.sky; bm.scale.z = 1;
      bm.smokeOpacity = level * (look.pulse ? 0.25 + 0.75 * beat : 1);
      for (let i = 0; i < A.beams.length; i++) {
        const b = A.beams[i], n = b.n, k = Math.max(0, Math.min(1, (t - b.delay) / 0.5));
        n.visible = k > 0;
        if (!n.visible) continue;
        const bx = p.x + Math.cos(b.a) * b.d + Math.sin(t * 1.7 + b.phase) * 0.12 * look.r / 3, bz = p.z + Math.sin(b.a) * b.d;
        n.position.x = bx; n.position.y = feet; n.position.z = bz;
        n.rotation.y = Math.atan2(st.eyeX - bx, st.eyeZ - bz);
        n.scale.x = b.wide * (0.8 + 0.25 * Math.sin(t * 2.3 + b.phase)); n.scale.y = b.tall * BL.math.ease.outQuad(k) * (0.9 + 0.1 * Math.sin(t * 3.1 + b.phase)); n.scale.z = 1;
        n.smokeOpacity = level * (0.55 + 0.45 * Math.sin(t * 4 + b.phase * 2) ** 2);
      }
      // The balls of fire: each up out of the ground in turn, then round the Ooga, rising and falling as it goes.
      for (let i = 0; i < A.orbs.length; i++) {
        const o = A.orbs[i], n = o.n, k = Math.max(0, Math.min(1, (t - i * ORBIT.gap) / ORBIT.rise));
        n.visible = k > 0;
        if (!n.visible) continue;
        const a = o.a + t * ORBIT.spin, d = o.d * (0.4 + 0.6 * BL.math.ease.outQuad(k));
        const h = ORBIT.low + (ORBIT.high - ORBIT.low) * (0.5 + 0.5 * Math.sin(t * o.bob + o.phase));
        const ox = p.x + Math.cos(a) * d, oz = p.z + Math.sin(a) * d, size = ORBIT.size * (0.9 + 0.15 * Math.sin(t * 9 + o.phase));
        n.position.x = ox; n.position.y = feet + h * BL.math.ease.outQuad(k); n.position.z = oz;
        n.rotation.y = Math.atan2(st.eyeX - ox, st.eyeZ - oz);
        n.scale.x = n.scale.y = n.scale.z = size; n.smokeOpacity = level;
      }
      // The fence of short beams round the rune's edge, turning with it.
      const turn = A.spin + t * RUNE.spin * 3, edge = look.r * (0.6 + 0.4 * BL.math.ease.outQuad(up)) * 0.94;
      for (let i = 0; i < A.fence.length; i++) {
        const f = A.fence[i], n = f.n, a = turn + i / A.fence.length * Math.PI * 2;
        const fx = p.x + Math.cos(a) * edge, fz = p.z - Math.sin(a) * edge;
        n.visible = true; n.position.x = fx; n.position.y = feet; n.position.z = fz;
        n.rotation.y = Math.atan2(st.eyeX - fx, st.eyeZ - fz);
        n.scale.x = look.ring.wide; n.scale.y = look.ring.tall * up * (0.8 + 0.2 * Math.sin(t * 5 + f.phase)); n.scale.z = 1;
        n.smokeOpacity = level * (0.6 + 0.4 * Math.sin(t * 6 + f.phase) ** 2);
      }
      A.dust += look.dust * level * dt;
      while (A.dust >= 1) {
        A.dust -= 1;
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * look.r;
        env.fx.spawnParticle(look.bits[(Math.random() * look.bits.length) | 0], p.x + Math.cos(a) * d, feet + 0.1, p.z + Math.sin(a) * d, (Math.random() - 0.5) * 0.4, (3 + Math.random() * 4) * look.lift, (Math.random() - 0.5) * 0.4, 0.6 + Math.random() * 0.6, 6, -1.5, -1e3);
      }
    };
    return { start, stop, update, get on() { return A.on; } };
  };
  const rainAuraOf = (dust) => auraOf({ r: 3, disc: [0, 1], beam: KM.whiteBeam, beamWide: 0.825, pulse: 2.5, sky: 40, beams: 8, curtain: (i) => KM.auroraBeam(1 + (i % 2)), tall: [3.5, 7], wide: [0.6, 1.1], dust: 60 * dust, bits: RAIN_DUST, lift: 1, grow: 0.35, fade: 0.6,
    orbs: 5, orb: KM.lightOrb, ring: { count: 18, curtain: () => KM.auroraBeam(3), tall: 1.4, wide: 0.45 } });
  const rainStart = (C, cave) => {
    C.rain.on = true; C.rain.t = 0; C.rain.next = 0; C.rain.cave = cave; C.rain.fired = false; C.rain.star = -1;
    C.rainAura.start(cave);
    const p = cave.root.position;
    if (take(C, "sounding", p)) env.audio().wandRain(p.x, p.y, p.z, C.mine ? undefined : 0);
  };
  const rainStop = (C) => {
    if (!C.rain.on) return;
    C.rain.on = false; C.rainAura.stop();
    if (C.sounding) { C.sounding = false; env.audio().wandRainStop(); }
  };
  // A loadup let go after `LOAD_FULL` s (the wand's, the top sword's): `count` fireballs, `every` s apart, coming down
  // fast from the sky (`high` m, at `speed` m/s) on the points of a star `r` m round centred `ahead` m before the Ooga,
  // its points taken in the order a star is drawn, whether or not anything stands there; each bursts as a cannon's
  // ball does (`env.impact`), every enemy within `splash` m of it struck `hard` times the weapon's damage and thrown
  // back, its burst `burst` of a cannon's. At the wand's top level each is a bolt of lightning instead (`strikeAt`,
  // its ground's burst `bolt` of a cannon's). The top sword's come down in two rows (`ROWS`) instead of a star: the
  // first on the left row `from` m before the Ooga, the next on the right `step` m further, and so on, the rows
  // `half` m either side of its heading.
  const STAR = { count: 5, every: 0.12, ahead: 11, r: 3.5, high: 18, speed: 36, splash: 3.5, hard: 1, after: 1.4, burst: 0.5, bolt: 0.3, order: [0, 2, 4, 1, 3] };
  const ROWS = { from: 7, step: 2.5, half: 2 };
  const starDrop = (C, cave, i) => {
    const id = C.id, w = arms.ware(id);
    if (!w) return;
    const p = cave.root.position, yaw = cave.root.rotation.y, feet = p.y - cave.baseY, fx = Math.sin(yaw), fz = Math.cos(yaw);
    let tx, tz;
    if (id === "sword") { const d = ROWS.from + i * ROWS.step, side = (i % 2 ? 1 : -1) * ROWS.half; tx = p.x + fx * d - fz * side; tz = p.z + fz * d + fx * side; }
    else { const a = yaw + STAR.order[i] * Math.PI * 2 / 5; tx = p.x + fx * STAR.ahead + Math.sin(a) * STAR.r; tz = p.z + fz * STAR.ahead + Math.cos(a) * STAR.r; }
    const ty = env.ground(tx, tz, feet + 3);
    if (id === "wand" && C.level >= LEVELS.max) { strikeAt(C, tx, ty > feet - 30 ? ty : feet, tz, i === 0); return; }
    const sky = !!env.impact, x = tx - fx * 3, y = (ty > feet - 30 ? ty : feet) + (sky ? STAR.high : RAIN.low), z = tz - fz * 3;
    const list = bolts();
    let b = list[0];
    for (let j = 0; j < list.length; j++) { if (!list[j].live) { b = list[j]; break; } if (list[j].gone > b.gone) b = list[j]; }
    const gy = ty > feet - 30 ? ty : feet, l = Math.hypot(tx - x, gy - y, tz - z);
    b.live = true; b.x = x; b.y = y; b.z = z; b.sp = STAR.speed; b.vx = (tx - x) / l * b.sp; b.vy = (gy - y) / l * b.sp; b.vz = (tz - z) / l * b.sp; b.gone = 0; b.trail = 0; b.g = 0;
    b.hard = C.mine ? STAR.hard : 0; b.burst = STAR.burst; b.struck = null; b.star = C.mine; b.echo = !C.mine; b.green = false; b.n.geometry = KM.fireball();
    b.n.visible = true; b.n.position.x = x; b.n.position.y = y; b.n.position.z = z; b.n.scale.x = b.n.scale.y = b.n.scale.z = BOLT.size;
    env.audio().fireball(x, y, z, BOLT.level);
  };
  const rainUpdate = (C, dt) => {
    C.rainAura.update(dt);
    if (!C.rain.on) return;
    const cave = C.rain.cave;
    C.rain.t += dt;
    if (C.rain.star >= 0 && C.rain.star < STAR.count && (C.rain.next -= dt) <= 0) { C.rain.next += STAR.every; starDrop(C, cave, C.rain.star++); }
    if (C.rain.star >= STAR.count && C.rain.t >= C.rain.end) { rainStop(C); return; }
    if (!C.mine) return;
    // Every enemy near held where it stands (not one in the air, which comes down first).
    const p = cave.root.position;
    for (let i = 0; i < st.foes.length; i++) {
      const e = st.foes[i];
      if (e.dead < 0 && Math.hypot(e.x - p.x, e.z - p.z) - e.S.r < RAIN.hold) e.held = 0.15;
    }
  };
  const boltUpdate = (dt) => {
    if (!st.bolts) return;
    for (let i = 0; i < st.bolts.length; i++) {
      const b = st.bolts[i];
      if (!b.live) continue;
      // In steps of at most `step` m, so a ball this fast never passes through an enemy between frames.
      const sp = b.sp || BOLT.speed, steps = Math.max(1, Math.ceil(sp * dt / BOLT.step)), h = dt / steps;
      for (let sub = 0; sub < steps && b.live; sub++) {
        const ax = b.x, az = b.z;
        if (b.g) b.vy -= b.g * h;
        b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; b.gone += sp * h;
        let hit = null;
        for (let j = 0; j < st.foes.length; j++) {
          const k = st.foes[j];
          if (k.dead >= 0) continue;
          if (Math.hypot(k.x - b.x, k.z - b.z) < k.S.r + BOLT.hit && b.y > k.y - 0.2 && b.y < k.y + k.S.tall + 0.2) { hit = k; break; }
        }
        if (hit) { if (!b.echo) { foeHurt(hit, blowOn(hit, b.hard), b.vx, b.vz, BOLT.push); thrown(hit, b.vx, b.vz, BOLT.throw, BOLT.fling); } b.struck = hit; boltBurst(b); break; }
        if (b.gone > BOLT.range || env.ground(b.x, b.z, b.y) > b.y || env.air && !env.air(ax, az, b.x, b.z, b.y)) { boltBurst(b); break; }
      }
      if (!b.live) continue;
      b.n.position.x = b.x; b.n.position.y = b.y; b.n.position.z = b.z;
      b.n.rotation.y += dt * 9; b.n.rotation.x += dt * 6;
      // Its trail: sparks shed as it goes, drifting up and out.
      if ((b.trail -= dt) <= 0) {
        b.trail = BOLT.trail;
        env.fx.spawnParticle(BOLT_BITS[(Math.random() * BOLT_BITS.length) | 0], b.x, b.y, b.z, (Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8, 0.25 + Math.random() * 0.2, 6, -1.2, b.y - 3);
      }
    }
  };
  // The wand's charge (crew.js `CHARGE`, the crew's `onSpell`): a ball of fire swelling on the wand's gem (`orb`, up
  // to `size`) as sparks are drawn into it from round about, while the land darkens over the charge's `lead` seconds to
  // `dark` of its light (`darken`, `undarken`); then, as the wand is thrust forward, its path of destruction (`RIPPLE`)
  // and a flash of light as the dark lifts over `lift` s. A charge never answered fades on its own after `lead` + `late` s.
  const SPELL = { dark: 0.8, lift: 0.7, late: 0.6, flash: 1.2, flashFor: 0.25, size: 0.75, gem: 0.92, motes: 0.025, from: 1.6 };
  // The path of destruction: a front rippling out along the ground ahead of the Ooga from `from` to `length` m over
  // `time` s, widening as a cone (`cone`, its half angle, past `waist` m wide either side at its start): fire rising
  // from the ground across its width as it passes (`flames` of a fixed pool, `burst` a step, each growing to `tall` and
  // dying over `burn` s), and the ground heaving, rock and dust thrown up every `every` s (`across` places, each
  // `rocks`, `sparks` and `dust`); every enemy it reaches is struck once, `hard` times the wand's damage, thrown on
  // `throw` m along it. Every `beamEvery` steps a curtain of red or orange light (`beams` of a fixed pool, `beamTall`
  // and `beamWide`) stands up out of the fire behind the front, as the rain's do round the Ooga, and dies with it.
  // The maul's slam's pulse heard this long after the slam sets out.
  const MAUL_BOOM = 0.5;
  const RIPPLE = { from: 0.6, length: 20, time: 1.6, cone: 0.5, waist: 0.35, every: 0.05, across: 3, rocks: 1, sparks: 1, dust: 1, hard: 2, throw: 3.5, quake: 1, flames: 120, burst: 3, beams: 16, beamEvery: 2, beamTall: [3, 6], beamWide: [0.8, 1.4], tall: [0.8, 1.3], wide: [1.1, 1.6], pool: [1.5, 2.3], burn: [2.7, 3.1], fade: 0.8, cool: 1.2, embers: 0.8, smoke: 0.5 };
  const LAVA_BITS = [["#ffcf5a", 0.05], ["#ff8a1a", 0.06], ["#ff5a10", 0.05]].map(([color, w]) => BL.models.box({ w, h: w, d: w, color, emissive: 1 }));
  const LAVA_SMOKE = ["#2b2420", "#3b322c"].map((c) => BL.models.particleGeometry(c, 0.18, 0));
  const flamePool = (C) => {
    if (!C.flames.length || C.flames[0].n.parent !== env.root) {
      C.flames.length = 0;
      for (let i = 0; i < RIPPLE.flames; i++) {
        const n = createNode({ geometry: KM.lavaFlame(i % 3), visible: false, sightHidden: true }), pool = createNode({ geometry: KM.lavaPool(), visible: false, sightHidden: true, rotation: { x: -Math.PI / 2, y: 0, z: 0 } });
        addChild(env.root, pool); addChild(env.root, n);
        C.flames.push({ n, pool, t: 0, life: 1, size: 1, wide: 1, spread: 1, x: 0, y: 0, z: 0, phase: 0, ember: 0, smoke: 0 });
      }
    }
    return C.flames;
  };
  const flameUp = (C, x, y, z) => {
    const list = flamePool(C);
    let f = list[0];
    for (let i = 0; i < list.length; i++) { if (list[i].t <= 0) { f = list[i]; break; } if (list[i].t < f.t) f = list[i]; }
    f.life = f.t = RIPPLE.burn[0] + Math.random() * (RIPPLE.burn[1] - RIPPLE.burn[0]);
    f.size = RIPPLE.tall[0] + Math.random() * (RIPPLE.tall[1] - RIPPLE.tall[0]); f.wide = RIPPLE.wide[0] + Math.random() * (RIPPLE.wide[1] - RIPPLE.wide[0]);
    f.spread = RIPPLE.pool[0] + Math.random() * (RIPPLE.pool[1] - RIPPLE.pool[0]); f.x = x; f.y = y; f.z = z; f.phase = Math.random() * 40;
    f.ember = Math.random() * RIPPLE.embers; f.smoke = Math.random() * RIPPLE.smoke;
    f.n.position.x = x; f.n.position.y = y; f.n.position.z = z; f.n.rotation.y = Math.random() * 6; f.n.visible = true; f.n.glow = 1;
    f.pool.position.x = x; f.pool.position.y = y + 0.03 + Math.random() * 0.02; f.pool.position.z = z; f.pool.rotation.z = Math.random() * 6; f.pool.visible = true;
  };
  const flamesUpdate = (C, dt, elapsed) => {
    for (let i = 0; i < C.flames.length; i++) {
      const f = C.flames[i];
      if (f.t <= 0) continue;
      f.t -= dt;
      if (f.t <= 0) { f.n.visible = false; f.pool.visible = false; continue; }
      // Burning low over the ground like lava: a molten pool spreading out under it and glowing, slowly pulsing, the
      // squat flame over it licking up and flickering as a fire does, sparks rising off it and a wisp of smoke now and
      // then; over its last `fade` s the flame sinks into the pool and the pool cools to crust over `cool` s.
      const age = f.life - f.t, k = age / f.life, grow = Math.min(1, age * 4), fade = Math.min(1, f.t / RIPPLE.fade), q = elapsed + f.phase, n = f.n;
      const flick = 1 + BL.blaze.flare(elapsed, f.phase) * 1.5 + 0.06 * Math.sin(q * 5.3);
      const sz = f.size * grow * fade * flick;
      n.scale.x = n.scale.z = f.wide * grow * (0.6 + 0.4 * fade) * (1 + 0.04 * Math.sin(q * 3.1)); n.scale.y = sz;
      n.glow = 0.9 + 0.12 * Math.sin(q * 9) * Math.sin(q * 3.7);
      const p = f.pool, cool = Math.min(1, f.t / RIPPLE.cool), spread = f.spread * Math.min(1, age * 2.5);
      p.scale.x = p.scale.y = spread; p.smokeOpacity = cool * (0.85 + 0.15 * Math.sin(q * 1.7));
      if (fade > 0.4 && (f.ember -= dt) <= 0) {
        f.ember = RIPPLE.embers * (0.5 + Math.random());
        env.fx.spawnParticle(LAVA_BITS[(Math.random() * LAVA_BITS.length) | 0], f.x + (Math.random() - 0.5) * f.wide * 0.4, f.y + sz * 0.3, f.z + (Math.random() - 0.5) * f.wide * 0.4, (Math.random() - 0.5) * 0.6, 1.2 + Math.random() * 1.6, (Math.random() - 0.5) * 0.6, 0.6 + Math.random() * 0.5, 4, -0.8, f.y - 1);
      }
      if ((f.smoke -= dt) <= 0) {
        f.smoke = RIPPLE.smoke * (2 + Math.random() * 3);
        const d = env.fx.spawnParticle(LAVA_SMOKE[(Math.random() * LAVA_SMOKE.length) | 0], f.x, f.y + sz * 0.7, f.z, (Math.random() - 0.5) * 0.3, 0.5 + Math.random() * 0.4, (Math.random() - 0.5) * 0.3, 1 + Math.random() * 0.6, 1);
        if (d) d.smoke = true;
      }
    }
  };
  const fireBeamUp = (C, x, y, z) => {
    if (!C.fireBeams.length || C.fireBeams[0].n.parent !== env.root) {
      C.fireBeams.length = 0;
      for (let i = 0; i < RIPPLE.beams; i++) { const n = createNode({ geometry: KM.auroraBeam(1 + (i % 2)), visible: false, sightHidden: true }); addChild(env.root, n); C.fireBeams.push({ n, t: 0, life: 1, tall: 1, wide: 1, phase: 0, x: 0, z: 0 }); }
    }
    let b = C.fireBeams[0];
    for (let i = 0; i < C.fireBeams.length; i++) { if (C.fireBeams[i].t <= 0) { b = C.fireBeams[i]; break; } if (C.fireBeams[i].t < b.t) b = C.fireBeams[i]; }
    b.life = b.t = RIPPLE.burn[0] + Math.random() * (RIPPLE.burn[1] - RIPPLE.burn[0]);
    b.tall = RIPPLE.beamTall[0] + Math.random() * (RIPPLE.beamTall[1] - RIPPLE.beamTall[0]); b.wide = RIPPLE.beamWide[0] + Math.random() * (RIPPLE.beamWide[1] - RIPPLE.beamWide[0]);
    b.phase = Math.random() * 10; b.x = x; b.z = z; b.n.position.y = y;
  };
  const fireBeamsUpdate = (C, dt, elapsed) => {
    for (let i = 0; i < C.fireBeams.length; i++) {
      const b = C.fireBeams[i], n = b.n;
      if (b.t <= 0) continue;
      b.t -= dt;
      if (b.t <= 0) { n.visible = false; continue; }
      const age = b.life - b.t, k = Math.min(1, age / 0.5), fade = Math.min(1, b.t / RIPPLE.fade), q = elapsed + b.phase;
      n.visible = true; n.position.x = b.x + Math.sin(q * 1.7) * 0.12; n.position.z = b.z;
      n.rotation.y = Math.atan2(st.eyeX - b.x, st.eyeZ - b.z);
      n.scale.x = b.wide * (0.8 + 0.25 * Math.sin(q * 2.3)); n.scale.y = b.tall * BL.math.ease.outQuad(k) * (0.9 + 0.1 * Math.sin(q * 3.1)); n.scale.z = 1;
      n.smokeOpacity = fade * (0.55 + 0.45 * Math.sin(q * 4) ** 2);
    }
  };
  const rippleStart = (C, cave, yaw) => {
    const p = cave.root.position;
    C.ripple.on = true; C.ripple.t = 0; C.ripple.at = 0; C.ripple.id++;
    C.ripple.x = p.x; C.ripple.z = p.z; C.ripple.fx = Math.sin(yaw); C.ripple.fz = Math.cos(yaw); C.ripple.feet = p.y - cave.baseY - liftOf(cave);
    env.audio().fireHit(p.x + C.ripple.fx, C.ripple.feet + 1, p.z + C.ripple.fz);
    jolt(C, p, RIPPLE.quake);
  };
  const rippleUpdate = (C, dt, elapsed) => {
    flamesUpdate(C, dt, elapsed); fireBeamsUpdate(C, dt, elapsed);
    if (!C.ripple.on) return;
    C.ripple.t += dt;
    const k = Math.min(1, C.ripple.t / RIPPLE.time), front = RIPPLE.from + (RIPPLE.length - RIPPLE.from) * (1 - (1 - k) * (1 - k)), spread = Math.tan(RIPPLE.cone);
    const fx = C.ripple.fx, fz = C.ripple.fz, G = KM.smash();
    // The ground torn up across the front's width as it goes.
    if ((C.ripple.at -= dt) <= 0) {
      C.ripple.at = RIPPLE.every; C.ripple.step++;
      const half = RIPPLE.waist + front * spread;
      for (let j = 0; j < RIPPLE.across; j++) {
        const side = ((j + Math.random()) / RIPPLE.across * 2 - 1) * half, x = C.ripple.x + fx * front - fz * side, z = C.ripple.z + fz * front + fx * side;
        const y = env.ground(x, z, C.ripple.feet + 1.5);
        if (y < C.ripple.feet - 3 || y > C.ripple.feet + 3 || Math.random() > C.dust) continue;
        for (let i = 0; i < RIPPLE.rocks; i++) env.fx.spawnParticle(SLAM_ROCKS[(Math.random() * SLAM_ROCKS.length) | 0], x, y + 0.1, z, fx * 1.5 + (Math.random() - 0.5) * 2, 5 + Math.random() * 5, fz * 1.5 + (Math.random() - 0.5) * 2, 1 + Math.random() * 0.5, 12, 16, y + 0.05);
        for (let i = 0; i < RIPPLE.sparks; i++) env.fx.spawnParticle(BOLT_BITS[(Math.random() * BOLT_BITS.length) | 0], x, y + 0.2, z, fx * 2.5 + (Math.random() - 0.5) * 2.5, 2 + Math.random() * 4.5, fz * 2.5 + (Math.random() - 0.5) * 2.5, 0.45 + Math.random() * 0.35, 8, 3, y);
        for (let i = 0; i < RIPPLE.dust; i++) { const d = env.fx.spawnParticle(G.dust[(Math.random() * G.dust.length) | 0], x, y + 0.25, z, fx * 1.2, 0.5 + Math.random() * 0.8, fz * 1.2, 0.7 + Math.random() * 0.4, 1.2); if (d) d.smoke = true; }
      }
    }
    // Fire rising out of the ground the front has just passed over.
    if (C.ripple.burst !== C.ripple.step) {
      C.ripple.burst = C.ripple.step;
      const half = RIPPLE.waist + front * spread;
      for (let j = 0; j < RIPPLE.burst; j++) {
        const back = Math.random() * 0.8, side = (Math.random() * 2 - 1) * half, d = Math.max(RIPPLE.from, front - back), x = C.ripple.x + fx * d - fz * side, z = C.ripple.z + fz * d + fx * side;
        const y = env.ground(x, z, C.ripple.feet + 1.5);
        if (y > C.ripple.feet - 3 && y < C.ripple.feet + 3) { flameUp(C, x, y, z); if (j === 0 && C.ripple.step % RIPPLE.beamEvery === 0) fireBeamUp(C, x, y, z); }
      }
    }
    // Every enemy the front has reached inside the cone, struck once.
    const w = C.mine ? arms.ware(arms.active) : null;
    if (w) for (let i = 0; i < st.foes.length; i++) {
      const e = st.foes[i];
      if (e.dead >= 0 || e.rippled === C.ripple.id || C.ripple.feet < e.y - 1.5 || C.ripple.feet > e.y + e.S.tall) continue;
      const dx = e.x - C.ripple.x, dz = e.z - C.ripple.z, along = dx * fx + dz * fz, across = Math.abs(dx * fz - dz * fx);
      if (along < -e.S.r || along - e.S.r > front || across - e.S.r > RIPPLE.waist + Math.max(0, along) * spread) continue;
      e.rippled = C.ripple.id;
      foeHurt(e, blowOn(e, RIPPLE.hard), fx, fz, 0, false, true);
      // Thrown on along it at the front's touch, one it kills charring to ash as it goes (`ASH`).
      thrown(e, fx, fz, RIPPLE.throw, 0);
    }
    if (k >= 1) C.ripple.on = false;
  };
  // The level 3 wand's loadup (`strikeAt`, one bolt a point of its star): bolts of lightning out of the sky, up to `count` at once,
  // each standing `life` s and flickering between its variants, the ground under it bursting in sparks and fire (the
  // scene's `impact`, as a cannon ball's burst) and the enemy struck `hard` times the wand's damage, heard (keep-audio.js
  // `lightningHit`), one it kills charred to ash and one that lives standing frozen in place, glowing white, for `freeze` s.
  // The bolts' fixed pool, made the first time one is wanted in this scene.
  const strikePool = (C) => {
    if (!C.strikes.length || C.strikes[0].n.parent !== env.root) {
      C.strikes.length = 0;
      for (let i = 0; i < LIGHTNING.count; i++) { const n = createNode({ geometry: KM.lightning(i % LIGHTNING.variants), visible: false, sightHidden: true }); addChild(env.root, n); C.strikes.push({ n, foe: null, pt: { x: 0, y: 0, z: 0, dead: 0, point: true, heard: true }, wait: 0, t: 0, flick: 0 }); }
    }
  };
  // One bolt sent down on the ground at x, y, z (the top wand's loadup let go, a point of its star): every enemy within
  // `STAR.splash` m of it struck, as an enemy a bolt lands on is; false with every bolt still standing. Only the
  // first of a star is heard (`heard`), so its five come down as one strike of thunder.
  const strikeAt = (C, x, y, z, heard) => {
    strikePool(C);
    for (let i = 0; i < C.strikes.length; i++) { const s = C.strikes[i]; if (s.foe) continue; s.pt.x = x; s.pt.y = y; s.pt.z = z; s.pt.heard = heard; s.foe = s.pt; s.wait = 0; s.t = 0; return true; }
    return false;
  };
  const lightningUpdate = (C, dt) => {
    for (let i = 0; i < C.strikes.length; i++) {
      const s = C.strikes[i], e = s.foe;
      if (!e) continue;
      if (s.wait > 0) { s.wait -= dt; continue; }
      if (s.t === 0) {
        // It lands: the enemy struck where it stands now, the ground burst under it.
        const w = C.mine ? arms.ware(arms.active) : null, dx = e.x - (env.crew().player ? env.crew().player.root.position.x : e.x), dz = e.z - (env.crew().player ? env.crew().player.root.position.z : e.z);
        if (w && e.dead < 0) {
          // Struck where it stands, not knocked back; one that lives through it stands frozen and white (`freeze`).
          foeHurt(e, blowOn(e, LIGHTNING.hard), dx, dz, 0, false, true);
          if (e.dead < 0) e.frozen = LIGHTNING.freeze;
        }
        // A bolt on the ground strikes every enemy near it so.
        if (w && e.point) for (let j = 0; j < st.foes.length; j++) {
          const k = st.foes[j];
          if (k.dead >= 0 || Math.abs(k.y - e.y) > 4 || Math.hypot(k.x - e.x, k.z - e.z) - k.S.r > STAR.splash) continue;
          foeHurt(k, blowOn(k, LIGHTNING.hard), k.x - e.x, k.z - e.z, 0, false, true);
          if (k.dead < 0) k.frozen = LIGHTNING.freeze;
        }
        if ((!e.point || e.heard) && heard(C, e)) env.audio().lightningHit(e.x, e.y + 1, e.z);
        const y = env.ground(e.x, e.z, e.y + 1.5), at = y > e.y - 3 && y < e.y + 3 ? y : e.y;
        // The ground's burst is seen, not heard: the strike's own thunder is its sound.
        if (env.impact) env.impact(e.x, at, e.z, e.point ? STAR.bolt : LIGHTNING.burst, true);
        for (let j = 0; j < LIGHTNING.sparks; j++) { const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 6; env.fx.spawnParticle(BOLT_BITS[j % BOLT_BITS.length], e.x, at + 0.3, e.z, Math.cos(a) * sp, 2 + Math.random() * 5, Math.sin(a) * sp, 0.35 + Math.random() * 0.35, 8, 6, at); }
        s.bx = e.x; s.by = at; s.bz = e.z;
      }
      s.t += dt;
      const n = s.n;
      if (s.t >= LIGHTNING.life) { n.visible = false; s.foe = null; continue; }
      if ((s.flick -= dt) <= 0) { s.flick = LIGHTNING.flicker; n.geometry = KM.lightning((Math.random() * LIGHTNING.variants) | 0); n.rotation.y = Math.random() * Math.PI * 2; }
      const fade = 1 - s.t / LIGHTNING.life, wide = (LIGHTNING.wide[0] + Math.random() * (LIGHTNING.wide[1] - LIGHTNING.wide[0])) * (0.5 + 0.5 * fade);
      n.visible = true; n.position.x = s.bx; n.position.y = s.by; n.position.z = s.bz;
      n.scale.x = n.scale.z = wide; n.scale.y = 1;
    }
  };
  // The level 3 wand's fourth step (`runeStart`, as the charge is thrust): its rune laid flat on the ground, its middle
  // `ahead` m before the Ooga so its near edge is at their feet, the visitor warded from every blow while it lasts, `r` m round, glowing white, with curtains of northern light (`beams`) standing up off it round its
  // rim and here and there inside, rising, wavering and fading, and fairy dust shooting up from the ground all over it;
  // every enemy inside struck `hard` times the wand's damage as it lands and `pulse` times again at each of `pulses`
  // s, and the view rumbling `shake` s (`st.rumble`, `RUNE.amp`). It lasts `life` s, coming up over `grow` and fading
  // over its last `fade`.
  const RUNE = { ahead: 10, r: 10, life: 4.6, grow: 0.35, fade: 0.9, spin: 0.08, beams: 16, tall: [8, 17], wide: [1.4, 2.6], hard: 2, pulse: 1, pulses: [1, 2, 3], shake: 4, amp: 0.22, dust: 140 };
  const RUNE_DUST = [["#ffffff", 0.08], ["#dff6ff", 0.07], ["#b8ffe0", 0.06], ["#d8c8ff", 0.06]].map(([color, w]) => BL.models.particleGeometry(color, w, 1));
  const runeStart = (C, cave, yaw) => {
    if (!C.rune.disc || C.rune.disc.parent !== env.root) {
      const flat = (geometry) => { const n = createNode({ geometry, visible: false, sightHidden: true, rotation: { x: -Math.PI / 2, y: 0, z: 0 } }); addChild(env.root, n); return n; };
      C.rune.disc = flat(KM.runeCircle(0)); C.rune.glow = flat(KM.runeCircle(1));
      C.rune.beams = [];
      for (let i = 0; i < RUNE.beams; i++) { const n = createNode({ geometry: KM.auroraBeam(), visible: false, sightHidden: true }); addChild(env.root, n); C.rune.beams.push({ n, x: 0, z: 0, tall: 1, wide: 1, delay: 0, phase: 0 }); }
    }
    const p = cave.root.position, feet = p.y - cave.baseY - liftOf(cave);
    C.rune.x = p.x + Math.sin(yaw) * RUNE.ahead; C.rune.z = p.z + Math.cos(yaw) * RUNE.ahead;
    const g = env.ground(C.rune.x, C.rune.z, feet + 2);
    C.rune.y = g > feet - 4 && g < feet + 4 ? g : feet;
    C.rune.on = true; C.rune.t = 0; C.rune.hit = 0; C.rune.dust = 0; C.rune.spin = Math.random() * Math.PI * 2;
    for (let i = 0; i < C.rune.beams.length; i++) {
      const b = C.rune.beams[i], a = Math.random() * Math.PI * 2, d = i < RUNE.beams * 0.7 ? RUNE.r * (0.78 + Math.random() * 0.2) : RUNE.r * Math.random() * 0.6;
      b.x = C.rune.x + Math.cos(a) * d; b.z = C.rune.z + Math.sin(a) * d; b.tall = RUNE.tall[0] + Math.random() * (RUNE.tall[1] - RUNE.tall[0]); b.wide = RUNE.wide[0] + Math.random() * (RUNE.wide[1] - RUNE.wide[0]);
      b.delay = Math.random() * 0.6; b.phase = Math.random() * 10;
    }
    // Nothing hurts the visitor while their own stands.
    if (C.mine) { st.rumble = RUNE.shake; health.ward(RUNE.life); } else jolt(C, C.rune, 1);
    runeStrike(C, RUNE.hard);
  };
  const runeStrike = (C, hard) => {
    const w = C.mine ? arms.ware(arms.active) : null;
    if (!w) return;
    for (let i = 0; i < st.foes.length; i++) {
      const e = st.foes[i];
      if (e.dead >= 0 || Math.abs(e.y - C.rune.y) > 4) continue;
      const dx = e.x - C.rune.x, dz = e.z - C.rune.z;
      if (Math.hypot(dx, dz) - e.S.r > RUNE.r) continue;
      foeHurt(e, blowOn(e, hard), dx, dz, 0.4);
    }
  };
  const runeUpdate = (C, dt) => {
    if (!C.rune.on) return;
    C.rune.t += dt;
    const t = C.rune.t, life = RUNE.life;
    if (t >= life) { C.rune.on = false; C.rune.disc.visible = C.rune.glow.visible = false; for (const b of C.rune.beams) b.n.visible = false; return; }
    // Each pulse strikes again whoever stands in it.
    while (C.rune.hit < RUNE.pulses.length && t >= RUNE.pulses[C.rune.hit]) { C.rune.hit++; runeStrike(C, RUNE.pulse); }
    const up = Math.min(1, t / RUNE.grow), fade = Math.min(1, (life - t) / RUNE.fade), level = up * fade, D = 2 * RUNE.r;
    for (const [n, size, op] of [[C.rune.disc, D * (0.6 + 0.4 * BL.math.ease.outQuad(up)), level], [C.rune.glow, D * (0.62 + 0.42 * BL.math.ease.outQuad(up)), level * (0.55 + 0.25 * Math.sin(t * 7))]]) {
      n.visible = true; n.position.x = C.rune.x; n.position.y = C.rune.y + (n === C.rune.glow ? 0.07 : 0.05); n.position.z = C.rune.z;
      n.rotation.z = C.rune.spin + t * RUNE.spin; n.scale.x = n.scale.y = size; n.smokeOpacity = op;
    }
    for (let i = 0; i < C.rune.beams.length; i++) {
      const b = C.rune.beams[i], n = b.n, k = Math.max(0, Math.min(1, (t - b.delay) / 0.5));
      n.visible = k > 0;
      if (!n.visible) continue;
      const sway = Math.sin(t * 1.7 + b.phase) * 0.35;
      n.position.x = b.x + sway; n.position.y = C.rune.y; n.position.z = b.z;
      n.rotation.y = Math.atan2(st.eyeX - b.x, st.eyeZ - b.z);
      n.scale.x = b.wide * (0.8 + 0.25 * Math.sin(t * 2.3 + b.phase)); n.scale.y = b.tall * BL.math.ease.outQuad(k) * (0.9 + 0.1 * Math.sin(t * 3.1 + b.phase)); n.scale.z = 1;
      n.smokeOpacity = fade * (0.55 + 0.45 * Math.sin(t * 4 + b.phase * 2) ** 2);
    }
    // Fairy dust shooting up from all over it.
    C.rune.dust += RUNE.dust * C.dust * fade * dt;
    while (C.rune.dust >= 1) {
      C.rune.dust -= 1;
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * RUNE.r;
      env.fx.spawnParticle(RUNE_DUST[(Math.random() * RUNE_DUST.length) | 0], C.rune.x + Math.cos(a) * d, C.rune.y + 0.1, C.rune.z + Math.sin(a) * d, (Math.random() - 0.5) * 0.6, 4 + Math.random() * 7, (Math.random() - 0.5) * 0.6, 0.7 + Math.random() * 0.8, 6, -1.5, -1e3);
    }
  };
  // The maul's slam (its fourth strike, and its loadup's): a thick white pulse bursting out from where it lands over
  // the ground in every direction to `r` m over `time` s, a white ball swelling out from it, a disc clear at its middle
  // and thick white at its edge, a white wave followed by `rings` coloured ones rolling out, each enemy it reaches
  // struck `hard` times the maul's damage and thrown `throw` m out, the view jolted; its sound (keep-audio.js
  // `pulseBoom`) heard as the slam sets out (`swung`).
  const PULSE = { r: 10, time: 0.7, life: 1.1, hard: 1, throw: 6, fling: 6, rings: 3, every: 0.12, orb: 0.5, quake: 0.7 };
  // The top wand's or maul's first strike held drawn up lifts the Ooga off the ground (`LEVITATE`): it rises `rise` m
  // over `in` s, bobbing `bob` m up and down `rate` times a second, its head tipped back `look` to the sky, until it
  // is let go, then settles back down over `out` s. Laid over the
  // pose after the crew has moved it and taken off again at the top of the next frame (`unlevitate`, from
  // `undarken`), so nothing else ever reads a lifted body.
  const LEVITATE = { rise: 0.9, in: 0.7, out: 0.45, bob: 0.12, rate: 0.75, look: 0.7 };
  // How long a weapon's strike must be held down to be a loadup, which holds the Ooga still (`loading`).
  const LOADUP = { after: 0.25 };
  const unlevitate = (C) => {
    const c = C.lev.cave;
    if (!c) return;
    c.root.position.y -= C.lev.y; if (c.parts.head) c.parts.head.rotation.x += C.lev.head;
    C.lev.cave = null; C.lev.y = C.lev.head = 0;
  };
  const levitateUpdate = (C, dt, me, on) => {
    C.lev.k = on ? Math.min(1, C.lev.k + dt / LEVITATE.in) : Math.max(0, C.lev.k - dt / LEVITATE.out);
    C.lev.t = C.lev.k > 0 ? C.lev.t + dt : 0;
    if (!me || C.lev.k <= 0) return;
    const e = C.lev.k * C.lev.k * (3 - 2 * C.lev.k);
    C.lev.up = LEVITATE.rise * e + LEVITATE.bob * Math.sin(C.lev.t * LEVITATE.rate * Math.PI * 2) * e; C.lev.tip = LEVITATE.look * e;
    if (C.mine) lift(C, me);
  };
  const lift = (C, cave) => {
    C.lev.cave = cave; C.lev.y = C.lev.up; C.lev.head = C.lev.tip;
    cave.root.position.y += C.lev.y; if (cave.parts.head) cave.parts.head.rotation.x -= C.lev.head;
  };
  /** Another player's Ooga lifted by their loadup, once the remote pool has stood it where the room says. */
  const liftOther = (cave) => { for (let i = 0; i < others.length; i++) if (others[i].cave === cave && others[i].lev.k > 0) lift(others[i], cave); };
  // `red`: the top maul's loadup let go, its coloured waves and disc red; else orange.
  const pulseStart = (C, cave, red = false) => {
    if (!C.pulse.disc || C.pulse.disc.parent !== env.root) {
      const flat = (geometry) => { const n = createNode({ geometry, visible: false, sightHidden: true, rotation: { x: -Math.PI / 2, y: 0, z: 0 } }); addChild(env.root, n); return n; };
      C.pulse.disc = flat(KM.pulseDisc(1)); C.pulse.rings = [];
      for (let i = 0; i < PULSE.rings + 1; i++) C.pulse.rings.push(flat(KM.pulseWave(0)));
      C.pulse.orb = createNode({ geometry: KM.whiteOrb(), visible: false, sightHidden: true }); addChild(env.root, C.pulse.orb);
    }
    const p = cave.root.position;
    C.pulse.on = true; C.pulse.t = 0; C.pulse.id++; C.pulse.x = p.x; C.pulse.z = p.z; C.pulse.y = p.y - cave.baseY - liftOf(cave);
    C.pulse.count = PULSE.rings + 1;
    C.pulse.disc.geometry = KM.pulseDisc(red ? 2 : 1);
    for (let i = 0; i < C.pulse.rings.length; i++) { C.pulse.rings[i].geometry = KM.pulseWave(i ? (red ? 3 : 2) : 0); C.pulse.rings[i].visible = false; }
    if (C.mine) jolt(C, p, PULSE.quake);
  };
  const pulseUpdate = (C, dt) => {
    if (!C.pulse.on) return;
    C.pulse.t += dt;
    const t = C.pulse.t;
    if (t >= PULSE.life) { C.pulse.on = false; C.pulse.disc.visible = C.pulse.orb.visible = false; for (const r of C.pulse.rings) r.visible = false; return; }
    const k = Math.min(1, t / PULSE.time), front = PULSE.r * BL.math.ease.outQuad(k), fade = 1 - Math.max(0, (t - PULSE.time * 0.5) / (PULSE.life - PULSE.time * 0.5));
    const d = C.pulse.disc;
    d.visible = true; d.position.x = C.pulse.x; d.position.y = C.pulse.y + 0.06; d.position.z = C.pulse.z; d.scale.x = d.scale.y = 2 * front + 0.5; d.smokeOpacity = 0.8 * fade;
    for (let i = 0; i < C.pulse.count; i++) {
      const r = C.pulse.rings[i], ki = Math.max(0, Math.min(1, (t - i * PULSE.every) / PULSE.time));
      r.visible = ki > 0; if (!r.visible) continue;
      r.position.x = C.pulse.x; r.position.y = C.pulse.y + 0.08 + i * 0.01; r.position.z = C.pulse.z;
      r.scale.x = r.scale.y = 2 * PULSE.r * BL.math.ease.outQuad(ki) + 0.5; r.smokeOpacity = (1 - ki * 0.6) * fade;
    }
    // A white ball swelling out from the Ooga with the front, its whole size, fading as it grows.
    const o = C.pulse.orb, os = 2 * Math.max(0.6, front), oy = C.pulse.y + 1, ox = st.eyeX - C.pulse.x, oz = st.eyeZ - C.pulse.z;
    o.visible = true; o.position.x = C.pulse.x; o.position.y = oy; o.position.z = C.pulse.z; o.scale.x = o.scale.y = o.scale.z = os;
    o.rotation.y = Math.atan2(ox, oz); o.rotation.x = -Math.atan2(st.eyeY - oy, Math.hypot(ox, oz)); o.smokeOpacity = PULSE.orb * (1 - k) * (1 - k) * fade;
    // Each enemy the front reaches, struck and thrown out, once.
    if (!C.mine) return;
    const w = arms.ware(arms.active);
    for (let i = 0; i < st.foes.length; i++) {
      const e = st.foes[i];
      if (e.dead >= 0 || e.pulsed === C.pulse.id || Math.abs(e.y - C.pulse.y) > 5) continue;
      const dx = e.x - C.pulse.x, dz = e.z - C.pulse.z;
      if (Math.hypot(dx, dz) - e.S.r > front) continue;
      e.pulsed = C.pulse.id;
      if (w) foeHurt(e, blowOn(e, PULSE.hard), dx, dz, 0.6);
      thrown(e, dx, dz, PULSE.throw, PULSE.fling);
    }
  };
  // While the wand is raised for its rune, sparks drawn in to its tip as they are to the wand's gem.
  const frostMotes = (C, dt, cave, k) => {
    if ((C.spellMote -= dt) > 0) return;
    C.spellMote = SPELL.motes * (1.6 - k);
    const t = wandTip(cave), a = Math.random() * Math.PI * 2, e = (Math.random() - 0.3) * 1.2, r = SPELL.from * (0.7 + Math.random() * 0.6), life = 0.35 + Math.random() * 0.15;
    const ox = Math.cos(a) * Math.cos(e) * r, oy = Math.sin(e) * r, oz = Math.sin(a) * Math.cos(e) * r;
    env.fx.spawnParticle(BOLT_BITS[(Math.random() * BOLT_BITS.length) | 0], t.x + ox, t.y + oy, t.z + oz, -ox / life, -oy / life, -oz / life, life, 6, 0, -1e3);
  };
  const DARK = { arrays: ["clear", "sky", "ground", "horizon", "zenith", "sun", "direct", "fog"], scalars: ["directStrength", "ambientFloor", "stars"], saved: new Float64Array(40), lights: new Float32Array(BL.glRenderer.POINT_LIGHT_CAPACITY * 8), bodies: new Float32Array(BL.glRenderer.RELIT_MAX * 5), count: 0, on: false, near: 30 };
  const TIP = { x: 0, y: 0, z: 0 };
  const wandTip = (cave) => {
    const club = cave.parts.club, m = club.world, up = BL.scene.boundsOf(club.geometry).max[1] * SPELL.gem;
    TIP.x = m[12] + m[4] * up; TIP.y = m[13] + m[5] * up; TIP.z = m[14] + m[6] * up;
    return TIP;
  };
  // The level 3 wand pulls lightning out of the sky and lays its rune on the ground before the Ooga (`runeStart`);
  // the frost blade's charge is thrust to cast fire along the ground (`rippleStart`).
  const castCharge = (C, cave, lead) => {
    const rune = C.id === "wand", p = cave.root.position;
    C.spellCave = cave; C.spellT = 0; C.spellLead = lead; C.spellMote = 0; C.spellFrost = rune; C.spellRune = rune;
    if (!heard(C, p)) return;
    if (rune) env.audio().runeCall(p.x, p.y, p.z); else env.audio().spellCharge(p.x, p.y, p.z);
  };
  const castBlast = (C, cave, yaw) => { if (C.id === "wand") runeStart(C, cave, yaw); else rippleStart(C, cave, yaw); if (C.mine) st.flash = SPELL.flashFor; };
  const spell = (cave, phase, lead) => {
    const people = env.crew();
    if (!people || cave !== people.player) return;
    const turn = cave.root.rotation.y + (cave.weapon.aiming ? cave.weapon.aimYaw : 0), yaw = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (phase === "charge") { castCharge(own, cave, lead); tellAttack(cave, "charge", { step: 3, held: lead }); return; }
    const was = own.spellCave;
    own.spellCave = null; own.spellT = -1;
    if (phase === "blast" && was === cave) castBlast(own, cave, yaw);
    tellAttack(cave, phase, { step: 3, yaw });
  };
  // While the top maul's cast is held drawn up (crew.js `CAST`'s `wind`, `loadCast`), balls of white light are drawn
  // in to the Ooga from round about, as the wand's loadup's circling ones: a fixed pool of `orbs`, each setting out
  // `from` m off at its own height and going `turn` round the Ooga as it flies in to the chest over `life` s, `size` m
  // across and shrinking as it arrives, a new one every `every` s; heard (keep-audio.js `spellHold`) from `heard` s.
  const DRAW_IN = { heard: 0.18, orbs: 18, from: [1.6, 2.6], life: [0.28, 0.42], every: 0.03, chest: 0.62, rise: [-0.35, 0.75], size: 0.26, turn: Math.PI * 1.5 };
  const drawOrbs = (C) => {
    if (!C.lines) {
      C.lines = [];
      for (let i = 0; i < DRAW_IN.orbs; i++) {
        const n = createNode({ geometry: KM.lightOrb(), visible: false, sightHidden: true });
        addChild(env.root, n);
        C.lines.push({ n, t: 0, life: 1, a: 0, r: 0, y: 0 });
      }
    }
    return C.lines;
  };
  // And on the maul's head a ball of streaks swirling round it, each on an orbit of its own about a tilted axis, the
  // ball growing to `size` m across over `grow` s of the hold and gone the moment it is let go: crescents of light
  // (keep-models.js `swooshTint`, the sword's swooshes in orange, white and red) each going round in a plane of its own.
  const BALL = { streaks: 14, size: 1, grow: 1.1, start: 0.12, speed: [7, 13] };
  const MAUL_SWOOSH = [3, 0, 7];
  const BQ = BL.math.quat.create();
  const ballPool = (C) => {
    if (!C.ball) {
      C.ball = [];
      for (let i = 0; i < BALL.streaks; i++) {
        const look = KM.swooshTint(MAUL_SWOOSH[i % 3]);
        const n = createNode({ geometry: look, visible: false, sightHidden: true }); n.quaternion = BL.math.quat.create(); addChild(env.root, n);
        const back = createNode({ geometry: look, sightHidden: true, rotation: { x: 0, y: Math.PI, z: 0 } }); addChild(n, back);
        // The orbit's plane: the picture's own turned about a random axis.
        const ax = Math.random() * 2 - 1, ay = Math.random() * 2 - 1, az = Math.random() * 2 - 1, al = Math.hypot(ax, ay, az) || 1, plane = BL.math.quat.create();
        BL.math.quat.fromAxisAngle(plane, ax / al, ay / al, az / al, Math.random() * Math.PI * 2);
        C.ball.push({ n, back, plane, a: Math.random() * Math.PI * 2, w: (Math.random() < 0.5 ? -1 : 1) * (BALL.speed[0] + Math.random() * (BALL.speed[1] - BALL.speed[0])), r: 0.75 + Math.random() * 0.25 });
      }
    }
    return C.ball;
  };
  // The wand's draws no ball: tiny white and yellow orbs are pulled down into its tip from above (`MOTES`, `rate` a
  // second, each let go `from` m over it within `spread` of straight up and taking `life` s to arrive) until its rain
  // is over.
  const MOTES = { rate: 45, from: [1.4, 2.8], spread: 0.7, life: [0.35, 0.6] };
  const MOTE_LOOK = [["#ffffff", 0.03], ["#fff6c8", 0.026], ["#ffe14a", 0.03], ["#ffd21a", 0.024]].map(([color, w]) => BL.models.particleGeometry(color, w, 1));
  const motesUpdate = (C, dt, me) => {
    C.moteAt = (C.moteAt || 0) + MOTES.rate * C.dust * dt;
    const t = wandTip(me);
    while (C.moteAt >= 1) {
      C.moteAt -= 1;
      const a = Math.random() * Math.PI * 2, tip = Math.random() * MOTES.spread, r = MOTES.from[0] + Math.random() * (MOTES.from[1] - MOTES.from[0]), life = MOTES.life[0] + Math.random() * (MOTES.life[1] - MOTES.life[0]);
      const ox = Math.cos(a) * Math.sin(tip) * r, oy = Math.cos(tip) * r, oz = Math.sin(a) * Math.sin(tip) * r;
      env.fx.spawnParticle(MOTE_LOOK[(Math.random() * MOTE_LOOK.length) | 0], t.x + ox, t.y + oy, t.z + oz, -ox / life, -oy / life, -oz / life, life, 0, 0, -1e3);
    }
  };
  const ballUpdate = (C, dt, wand, maul, me) => {
    if (wand && (C.rain.on || C.heldFor < RAIN.at)) motesUpdate(C, dt, me);
    if (!maul && !C.ball) return;
    const list = ballPool(C), on = maul && C.heldFor > BALL.start;
    if (!on) { for (let i = 0; i < list.length; i++) list[i].n.visible = false; return; }
    const t = wandTip(me), k = Math.min(1, (C.heldFor - BALL.start) / BALL.grow), R = BALL.size / 2 * (0.15 + 0.85 * BL.math.ease.outQuad(k));
    for (let i = 0; i < list.length; i++) {
      const s = list[i], n = s.n;
      s.a += s.w * dt;
      BL.math.quat.fromAxisAngle(BQ, 0, 0, 1, s.a); BL.math.quat.multiply(n.quaternion, s.plane, BQ);
      n.position.x = t.x; n.position.y = t.y; n.position.z = t.z;
      n.scale.x = n.scale.y = n.scale.z = R * s.r / 0.9;
      n.visible = true;
      n.smokeOpacity = s.back.smokeOpacity = Math.min(1, 0.4 + k);
    }
  };
  const drawInUpdate = (C, dt) => {
    const people = env.crew(), me = C.mine ? people && people.player : C.cave, id = C.id;
    // How long the strike was held when it was let go (`pressLast`): a loadup held `LOAD_FULL` s fires at full power.
    if (!C.mine) { /* Told as it was let go (`unhold`). */ } else if (me && me.weapon.meleeHeld) C.pressFor += dt; else if (C.pressFor > 0) { C.pressLast = C.pressFor; C.pressFor = 0; }
    // The wand's cast held drawn up, or the top sword's or maul's first strike gone over to the cast (crew.js
    // `loadCast`): the sword's as the wand's, the maul's its own.
    const cast = C.mine ? !!me && me.weapon.meleeHeld && me.clubSwing === "cast" : C.hold;
    const wand = cast && (id === "wand" || id === "sword"), maul = cast && id === "axe", holding = wand || maul;
    // Any weapon's strike held down past a tap is a loadup: the Ooga stands where it is until it is let go (the strike
    // fired) or cut short (`loading`, `cancelLoad`; each scene holds its walking and jumping meanwhile, `holdMove`,
    // but not its jetpack's flight).
    C.loadup = C.mine && !!me && !!me.weapon.meleeHeld && me.weapon.meleeHeldTime >= LOADUP.after;
    // The wand's held that long rains fire from the sky until it is let go (`RAIN`).
    if (wand && !C.rain.on && C.heldFor + dt >= RAIN.at && C.heldFor < RAIN.at) rainStart(C, me);
    // Let go after `LOAD_FULL` s, its star comes down (`STAR`); sooner, it is over.
    if (!holding && C.rain.on && !C.rain.fired) {
      if (C.pressLast >= LOAD_FULL) { C.rain.fired = true; C.rain.star = 0; C.rain.next = 0; C.rain.end = C.rain.t + STAR.count * STAR.every + STAR.after; }
      else rainStop(C);
    }
    levitateUpdate(C, dt, me, holding && C.level >= LEVELS.max);
    // The top maul's held lays the wand's loadup on the ground under the Ooga too (the rune, its fence of short beams,
    // the orbs rising round the Ooga, the dust; `rainAura`), without the wand's rain of fire or its sound, from the
    // same moment the wand's comes (`RAIN.at`) until it is let go.
    const maulLoad = maul && C.heldFor + dt >= RAIN.at;
    if (maulLoad && !C.rain.on && !C.maulAura) { C.maulAura = true; C.rainAura.start(me); }
    else if (!maulLoad && C.maulAura) { C.maulAura = false; if (!C.rain.on) C.rainAura.stop(); }
    ballUpdate(C, dt, wand, maul, me);
    if (!holding && C.heldFor > 0) C.heldLast = C.heldFor;
    C.heldFor = holding ? C.heldFor + dt : 0;
    // Told to the other players once it is past a tap, and as it is let go, with how long it was held.
    if (C.mine && me && C.told !== (C.heldFor >= DRAW_IN.heard)) { C.told = !C.told; tellAttack(me, C.told ? "hold" : "unhold", { held: C.told ? 0 : Math.min(30, C.pressLast) }); }
    // The maul's held past a tap is heard (`spellHold`) until it is let go.
    if (maul && C.heldFor >= DRAW_IN.heard && !C.holdHeard) { C.holdHeard = true; const p = me.root.position; if (take(C, "holding", p)) env.audio().spellHold(p.x, p.y, p.z, C.mine ? undefined : 0); }
    else if (!maul && C.holdHeard) { C.holdHeard = false; if (C.holding) { C.holding = false; env.audio().spellHoldStop(); } }
    if (!maul && !C.lines) return;
    const list = drawOrbs(C);
    if (maul && (C.lineAt -= dt) <= 0) {
      C.lineAt = DRAW_IN.every;
      for (let i = 0; i < list.length; i++) {
        const l = list[i];
        if (l.t > 0) continue;
        l.life = DRAW_IN.life[0] + Math.random() * (DRAW_IN.life[1] - DRAW_IN.life[0]); l.t = l.life;
        l.a = Math.random() * Math.PI * 2; l.r = DRAW_IN.from[0] + Math.random() * (DRAW_IN.from[1] - DRAW_IN.from[0]);
        l.y = DRAW_IN.rise[0] + Math.random() * (DRAW_IN.rise[1] - DRAW_IN.rise[0]);
        break;
      }
    }
    const p = me ? me.root.position : null, h = me ? me.traits.height : 1, cy = p ? p.y - me.baseY + h * DRAW_IN.chest : 0;
    for (let i = 0; i < list.length; i++) {
      const l = list[i], n = l.n;
      if (l.t > 0) l.t -= dt;
      // Let go of the cast and every ball still on its way is gone with it.
      if (l.t <= 0 || !p || !maul) { l.t = 0; n.visible = false; continue; }
      const k = 1 - l.t / l.life, go = k * k, r = l.r * (1 - go), oy = l.y * h * (1 - go), a = l.a + k * DRAW_IN.turn;
      n.visible = true;
      n.position.x = p.x + Math.cos(a) * r; n.position.y = cy + oy; n.position.z = p.z + Math.sin(a) * r;
      n.rotation.y = Math.atan2(st.eyeX - n.position.x, st.eyeZ - n.position.z);
      n.scale.x = n.scale.y = n.scale.z = DRAW_IN.size * Math.min(1, k * 4) * (1 - 0.6 * go);
    }
  };
  // The wand raised for its fourth step: a white beam standing up off its gem into the sky, two crossed sheets turning
  // slowly, shooting up in `grow` s and gone in `gone` s once the wand is thrust.
  const SKY_BEAM = { tall: 40, wide: 3.2, grow: 0.25, gone: 0.08, spin: 0.8 };
  // The frost blade's beam is a thin bolt of white lightning from its tip into the sky (keep-models.js
  // `lightning`), its path flickering between its variants every `flicker` s.
  const SKY_BOLT = { flicker: 0.055, wide: [0.6, 0.9] };
  const skyBeamUpdate = (C, dt, cave, k) => {
    if (!C.sky) {
      C.sky = [0, 1].map(() => { const n = createNode({ geometry: KM.whiteBeam(), visible: false, sightHidden: true }); addChild(env.root, n); return n; });
      C.skyLevel = 0;
      C.skyBolt = createNode({ geometry: KM.lightning(0), visible: false, sightHidden: true }); addChild(env.root, C.skyBolt); C.skyFlick = 0;
    }
    if (C.spellFrost) {
      C.sky[0].visible = C.sky[1].visible = false;
      const raised = !!cave && C.spellT >= 0 && C.spellT < C.spellLead, b = C.skyBolt;
      C.skyLevel = raised ? Math.min(1, C.spellT / SKY_BEAM.grow) : Math.max(0, C.skyLevel - dt / SKY_BEAM.gone);
      b.visible = C.skyLevel > 0 && !!cave;
      if (!b.visible) return;
      if ((C.skyFlick -= dt) <= 0) { C.skyFlick = SKY_BOLT.flicker; b.geometry = KM.lightning((Math.random() * LIGHTNING.variants) | 0); b.rotation.y = Math.random() * Math.PI * 2; }
      const t = wandTip(cave), w = SKY_BOLT.wide[0] + Math.random() * (SKY_BOLT.wide[1] - SKY_BOLT.wide[0]);
      b.position.x = t.x; b.position.y = t.y; b.position.z = t.z;
      b.scale.x = b.scale.z = w * (0.6 + 0.4 * k); b.scale.y = BL.math.ease.outQuad(C.skyLevel);
      return;
    }
    if (C.skyBolt) C.skyBolt.visible = false;
    const raised = !!cave && C.spellT >= 0 && C.spellT < C.spellLead;
    C.skyLevel = raised ? Math.min(1, C.spellT / SKY_BEAM.grow) : Math.max(0, C.skyLevel - dt / SKY_BEAM.gone);
    const on = C.skyLevel > 0 && !!cave;
    C.sky[0].visible = C.sky[1].visible = on;
    if (!on) return;
    const t = wandTip(cave), reach = BL.math.ease.outQuad(C.skyLevel), flicker = 0.9 + 0.1 * Math.sin(C.spellT * 41);
    for (let i = 0; i < 2; i++) {
      const n = C.sky[i];
      n.position.x = t.x; n.position.y = t.y; n.position.z = t.z;
      n.rotation.y = C.spellT * SKY_BEAM.spin + i * Math.PI / 2;
      n.scale.x = SKY_BEAM.wide * (0.5 + 0.5 * k) * flicker; n.scale.y = SKY_BEAM.tall * reach; n.scale.z = 1;
      n.smokeOpacity = C.skyLevel;
    }
  };
  // The ball of fire a charge gathers at the tip (the wand's gem, the frost blade's point): three of the swirling
  // sprite (keep-models.js `fireSwirl`) turned to the view, each spun at its own rate, one way or the other, so its
  // flames swirl, the last a hot glow laid over them; it grows from a spark to `SWIRL.size` m across as the charge
  // builds, breathing as it does.
  const SWIRL = { size: 1.25, spin: [2.2, -3.1, 1.4], scale: [1, 0.86, 0.6], opacity: [1, 0.65, 0.4] };
  const swirlUpdate = (C, cave, k) => {
    if (!C.swirl) C.swirl = [0, 1, 2].map((i) => { const n = createNode({ geometry: KM.fireSwirl(i), visible: false, sightHidden: true }); addChild(env.root, n); return n; });
    // The wand's raise pulls the lightning down alone, with no fire gathering.
    const on = !!C.spellCave && !!cave && !C.spellRune && !C.spellFrost;
    for (let i = 0; i < 3; i++) C.swirl[i].visible = on;
    if (!on) return;
    const t = wandTip(cave), T = C.spellT, grow = BL.math.ease.outQuad(Math.min(1, k)), s = SWIRL.size * (0.12 + 0.88 * grow) * (1 + 0.06 * Math.sin(T * 9) + 0.03 * Math.sin(T * 23));
    const dx = st.eyeX - t.x, dy = st.eyeY - t.y, dz = st.eyeZ - t.z, yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dy, Math.hypot(dx, dz));
    for (let i = 0; i < 3; i++) {
      const n = C.swirl[i], size = s * SWIRL.scale[i];
      n.position.x = t.x; n.position.y = t.y; n.position.z = t.z;
      n.rotation.y = yaw; n.rotation.x = pitch; n.rotation.z = T * SWIRL.spin[i];
      // The middle one mirrored, so its flames turn against the first's.
      n.scale.x = (i === 1 ? -1 : 1) * size; n.scale.y = size; n.scale.z = 1;
      n.smokeOpacity = SWIRL.opacity[i] * Math.min(1, T * 6);
    }
  };
  const spellUpdate = (C, dt, elapsed) => {
    drawInUpdate(C, dt);
    rippleUpdate(C, dt, elapsed);
    lightningUpdate(C, dt);
    runeUpdate(C, dt);
    pulseUpdate(C, dt);
    rainUpdate(C, dt);
    const cave = C.spellCave;
    if (C.mine && st.flash > 0) st.flash = Math.max(0, st.flash - dt);
    if (cave && C.spellT >= 0) {
      C.spellT += dt;
      if (C.spellT > C.spellLead + SPELL.late) { C.spellCave = null; C.spellT = -1; }
    }
    const k = C.spellT >= 0 ? Math.min(1, C.spellT / C.spellLead) : 0;
    // The wand's rain held: the land half as dark as under the charge (`dark`) for its first `darkFor` s, eased in over `darkIn` s and lifting as it does.
    if (C.mine) st.dark = C.spellT >= 0 ? SPELL.dark * k * k : C.rain.on && C.rain.t < RAIN.darkFor ? Math.min(RAIN.dark, st.dark + dt * RAIN.dark / RAIN.darkIn) : Math.max(0, st.dark - dt * SPELL.dark / SPELL.lift);
    skyBeamUpdate(C, dt, cave, k);
    swirlUpdate(C, cave, k);
    if (C.spellCave && C.spellFrost) { frostMotes(C, dt, cave, k); return; }
    const o = C.swirl[0];
    if (!o.visible) return;
    const t = wandTip(cave);
    // Sparks drawn in to the gem from round about, quicker as the charge builds.
    if ((C.spellMote -= dt) <= 0) {
      C.spellMote = SPELL.motes * (1.6 - k);
      const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.3) * 1.2, r = SPELL.from * (0.7 + Math.random() * 0.6), life = 0.35 + Math.random() * 0.15;
      const ox = Math.cos(a) * Math.cos(e) * r, oy = Math.sin(e) * r, oz = Math.sin(a) * Math.cos(e) * r;
      env.fx.spawnParticle(BOLT_BITS[(Math.random() * BOLT_BITS.length) | 0], t.x + ox, t.y + oy, t.z + oz, -ox / life, -oy / life, -oz / life, life, 6, 0, -1e3);
    }
  };
  // Whoever casts: the visitor (`own`), and up to `CASTERS.others` other players at once, each with the whole of its
  // spells' state, so two casting together never take each other's. Another player's (`mine` false) is fed by what their
  // page tells (`echoAttack`) and plays for the look and the sound alone: nothing struck, held, warded or darkened, the
  // view shaken only near, and their dust thinner (`dust`), since all of it comes out of the same particles. One is free
  // for another player `CASTERS.quiet` s after it last heard from its own, when the last of its effects is over.
  const CASTERS = { others: 3, quiet: 6, hold: 60, dust: 0.4, near: 20, ear: 60 };
  const casterOf = (mine) => ({
    mine, cave: null, dust: mine ? 1 : CASTERS.dust, quiet: 0, hold: false, told: false, sounding: false, holding: false, wields: null, lv: 1,
    get id() { return mine ? arms.active : this.wields; }, get level() { return mine ? purse.level(arms.active) : this.lv; },
    rainAura: rainAuraOf(mine ? 1 : CASTERS.dust),
    // `fired`: let go after `LOAD_FULL` s, bringing down its star (`STAR`), over `STAR.after` s after the last.
    rain: { on: false, t: 0, next: 0, cave: null, fired: false, star: -1, end: 0 },
    ripple: { on: false, t: 0, x: 0, z: 0, fx: 0, fz: 0, feet: 0, at: 0, id: 0, step: 0, burst: -1 }, flames: [], fireBeams: [], strikes: [],
    rune: { on: false, t: 0, x: 0, y: 0, z: 0, hit: 0, dust: 0, disc: null, glow: null, beams: [] },
    pulse: { on: false, t: 0, x: 0, y: 0, z: 0, count: 0, id: 0, disc: null, orb: null, rings: [] },
    lev: { k: 0, t: 0, cave: null, y: 0, head: 0, up: 0, tip: 0 },
    spellCave: null, spellT: -1, spellLead: 2, spellMote: 0, spellFrost: false, spellRune: false, lines: null, lineAt: 0, heldFor: 0, pressFor: 0, pressLast: 0,
    holdHeard: false, heldLast: 0, sky: null, skyLevel: 0, skyBolt: null, skyFlick: 0, ball: null, swirl: null, moteAt: 0, maulAura: false, loadup: false
  });
  const own = casterOf(true), others = [];
  // How far off the ground `cave` is lifted just now by a loadup of its own.
  const liftOf = (cave) => {
    if (own.lev.cave === cave) return own.lev.y;
    for (let i = 0; i < others.length; i++) if (others[i].lev.cave === cave) return others[i].lev.y;
    return 0;
  };
  // How far the visitor is from `p`.
  const farOf = (p) => { const people = env.crew(), me = people && people.player; return me ? Math.hypot(me.root.position.x - p.x, me.root.position.z - p.z) : Infinity; };
  const heard = (C, p) => C.mine || farOf(p) < CASTERS.ear;
  // The held rain's sound (`sounding`) and the maul's hold's (`holding`) each play once at a time: the visitor's own
  // takes it from whoever has it, another player's only when it is free and they are near. Whether `C` has it now.
  const take = (C, what, p) => {
    if (!C.mine) { if (own[what] || !heard(C, p)) return false; for (let i = 0; i < others.length; i++) if (others[i][what]) return false; }
    else for (let i = 0; i < others.length; i++) others[i][what] = false;
    return C[what] = true;
  };
  const jolt = (C, p, amp) => {
    if (C.mine) { st.quake = SLAM.settle; st.quakeAmp = amp; return; }
    const far = farOf(p);
    if (far < CASTERS.near) { st.quakeAmp = Math.max(st.quake > 0 ? st.quakeAmp : 0, Math.max(0.2, 0.5 - far / 40) * amp); st.quake = Math.max(st.quake, SLAM.settle * 0.5); }
  };
  /** The caster for another player's Ooga, with weapon `id` at level `lv`; null with all of them busy. */
  const casterFor = (cave, id, lv) => {
    let C = null;
    for (let i = 0; i < others.length; i++) if (others[i].cave === cave) { C = others[i]; break; }
    if (!C) for (let i = 0; i < others.length; i++) if (!others[i].cave) { C = others[i]; break; }
    if (!C && others.length < CASTERS.others) others.push(C = casterOf(false));
    if (C) { C.cave = cave; C.wields = id; C.lv = lv; C.quiet = 0; }
    return C;
  };
  const castersUpdate = (dt, elapsed) => {
    spellUpdate(own, dt, elapsed);
    for (let i = 0; i < others.length; i++) {
      const C = others[i];
      if (!C.cave) continue;
      // Gone, out of sight or held on past all reason (its letting go never heard): let go of for them, for nothing.
      if (C.hold && (C.heldFor > CASTERS.hold || !C.cave.keepArm || !C.cave.root.parent || C.cave.root.visible === false)) { C.hold = false; C.pressLast = 0; }
      spellUpdate(C, dt, elapsed);
      if (C.hold) C.quiet = 0;
      else if ((C.quiet += dt) > CASTERS.quiet) C.cave = null;
    }
  };
  // The land's light taken down while the charge builds or Frey gives her warning (`gloom`, and up for the pulse's flash): put on once the scene has set
  // its light for the frame, and taken off again before it sets it the next.
  const darken = (R) => {
    if (DARK.on) return;
    const dark = Math.max(st.dark, st.gloom), f = (1 - dark) * (1 + SPELL.flash * st.flash / SPELL.flashFor);
    if (f === 1) return;
    let j = 0;
    for (let i = 0; i < DARK.arrays.length; i++) { const a = R[DARK.arrays[i]]; if (!a) continue; for (let c = 0; c < 3; c++) { DARK.saved[j++] = a[c]; a[c] *= f; } }
    for (let i = 0; i < DARK.scalars.length; i++) { const key = DARK.scalars[i]; if (R[key] === undefined) continue; DARK.saved[j++] = R[key]; R[key] *= f; }
    const L8 = R.lights, n = (R.lightCount || 0) * 8;
    for (let i = 0; i < n; i++) DARK.lights[i] = L8[i];
    for (let i = 0; i < n; i += 8) { L8[i + 4] *= f; L8[i + 5] *= f; L8[i + 6] *= f; }
    DARK.count = n; DARK.on = true;
    // The Ooga and the enemies near it keep their light: the renderers give it back inside their bodies (`relit`).
    if (dark > 0) {
      const B = DARK.bodies, people = env.crew(), me = people && people.player;
      let c = 0;
      if (me) {
        const p = me.root.position, h = me.traits.height, feet = p.y - me.baseY;
        B[0] = p.x; B[1] = p.z; B[2] = 0.35 * h + 0.25; B[3] = feet + 0.04; B[4] = feet + 2.2 * h; c = 1;
      }
      const mx = me ? me.root.position.x : 0, mz = me ? me.root.position.z : 0;
      for (let i = 0; i < st.foes.length && c < BL.glRenderer.RELIT_MAX; i++) {
        const k = st.foes[i];
        if (k.dead >= 0 || Math.abs(k.x - mx) > DARK.near || Math.abs(k.z - mz) > DARK.near) continue;
        const o = c++ * 5;
        B[o] = k.x; B[o + 1] = k.z; B[o + 2] = k.S.r + 0.35; B[o + 3] = k.y + 0.04; B[o + 4] = k.y + k.S.tall * 1.35 + 0.4;
      }
      R.relit = 1 / (1 - dark); R.relitBodies = B; R.relitCount = c;
    }
  };
  const undarken = (R) => {
    unlevitate(own);
    for (let i = 0; i < others.length; i++) unlevitate(others[i]);
    if (!DARK.on) return;
    let j = 0;
    for (let i = 0; i < DARK.arrays.length; i++) { const a = R[DARK.arrays[i]]; if (!a) continue; for (let c = 0; c < 3; c++) a[c] = DARK.saved[j++]; }
    for (let i = 0; i < DARK.scalars.length; i++) { const key = DARK.scalars[i]; if (R[key] === undefined) continue; R[key] = DARK.saved[j++]; }
    const L8 = R.lights;
    for (let i = 0; i < DARK.count; i++) L8[i] = DARK.lights[i];
    R.relit = 1; R.relitCount = 0;
    DARK.on = false;
  };
  const BLOW = { after: HIT_AFTER, arc: HIT_ARC, reach: 0, hard: 1, push: 1 };
  // Metres more a weapon's blows reach than its blade's length gives (`meleeReach`), for a blade so short it would
  // otherwise only meet an enemy already inside its swing (none now).
  const REACH_PLUS = {};
  // Another player's attack (`BL.keepLink`'s `atk`), played on their Ooga here as they made it there, for the look and
  // the sound alone: no enemy hurt, no experience, the view shaken only a little. `wield` stands for their weapon while
  // its effects are worked out (`fxOf`, `activeId`), so they burst in its own fire or white. Their cuts go through the
  // blows' queue, marked `echo`, which `blowLands` lands as swooshes and slams with no harm; their casts throw the ball
  // the way their page aimed it, `echo` too, which bursts where it meets something and harms nothing. Their spells
  // run on a caster of their own (`casterFor`): a strike held drawn up from `hold` to `unhold` (`held`, how long it was:
  // past `LOAD_FULL` its star comes down), and the fourth step's `charge` (`held`, its lead) to its `blast` or `cancel`.
  const echoAttack = (cave, m) => {
    if (!cave || !m.w || cave.root.visible === false) return;
    const lv = m.lv || 1, skin = skinAt(m.w, lv);
    if (m.k === "hold" || m.k === "unhold" || m.k === "charge" || m.k === "blast" || m.k === "cancel") {
      const C = casterFor(cave, m.w, lv);
      if (!C) return;
      if (m.k === "hold") { C.hold = true; C.heldFor = DRAW_IN.heard; C.pressLast = 0; }
      else if (m.k === "unhold") { C.hold = false; C.pressLast = m.held; }
      else if (m.k === "charge") castCharge(C, cave, m.held || 0.82);
      else { C.spellCave = null; C.spellT = -1; if (m.k === "blast") castBlast(C, cave, m.yaw); }
      return;
    }
    const wv = { id: m.w, skin, lv }, p = cave.root.position;
    if (m.k === "cut") {
      const cut = CUTS[Math.max(0, Math.min(CUTS.length - 1, m.step))];
      if (m.w === "axe") env.audio().maul(p.x, p.y + 1, p.z);
      else if (!cut.slam) env.audio().sword(p.x, p.y + 1, p.z);
      // The slam's orb, the only one, never taken from one under way; the maul's boom within earshot.
      if (cut.slam && !st.beamCave) beamOn(cave);
      if (cut.slam && m.w === "axe" && farOf(p) < CASTERS.ear) env.audio().pulseBoom(p.x, p.y, p.z, MAUL_BOOM);
      for (let i = 0; i < st.blows.length; i++) {
        const b = st.blows[i];
        if (b.t > 0) continue;
        b.cut = cut; b.t = cut.after; b.charge = m.charge; b.cave = cave; b.echo = wv; b.loaded = m.held > 0;
        if (cut.lead && !swooshless(wv.id, wv.lv)) { wield = wv; swooshOut(cave, cut, env.crew().meleeReach(cave) + 0.45 + cut.reach + SWOOSH.reach + (REACH_PLUS[m.w] || 0)); wield = null; }
        return;
      }
      return;
    }
    if (m.k === "cast" && m.dx !== undefined) {
      const yaw = cave.root.rotation.y, feet = p.y - cave.baseY, h = cave.traits.height, fx0 = Math.sin(yaw), fz0 = Math.cos(yaw);
      const x = p.x + fx0 * BOLT.ahead - fz0 * BOLT.side, y = feet + h * BOLT.chest, z = p.z + fz0 * BOLT.ahead + fx0 * BOLT.side;
      const fly = (dx, dz) => {
        const list = bolts();
        let b = list[0];
        for (let i = 0; i < list.length; i++) { if (!list[i].live) { b = list[i]; break; } if (list[i].gone > b.gone) b = list[i]; }
        b.live = true; b.x = x; b.y = y; b.z = z; b.vx = dx * BOLT.speed; b.vy = m.dy * BOLT.speed; b.vz = dz * BOLT.speed; b.gone = 0; b.trail = 0; b.sp = 0; b.g = 0;
        b.hard = 0; b.star = false; b.echo = true; b.burst = (m.held >= DRAW_IN.heard ? 1 : BOLT.tap) * BOLT.level; b.struck = null; b.green = false;
        b.n.geometry = KM.fireball();
        b.n.visible = true; b.n.position.x = x; b.n.position.y = y; b.n.position.z = z; b.n.scale.x = b.n.scale.y = b.n.scale.z = BOLT.size;
        return b;
      };
      // The wand from level 2: its third cast lobbed, its second three in a V.
      const volley = m.w === "wand" && lv >= 2, first = fly(m.dx, m.dz);
      if (volley && m.step === 2) lob(first, x, y, z, m.dx, m.dz);
      if (volley && (m.step === 1 || m.step === 2)) wandSwoosh(cave, m.step);
      if (volley && m.step === 1) for (let s = -1; s <= 1; s += 2) { const c = Math.cos(s * BOLT.v), n = Math.sin(s * BOLT.v); fly(m.dx * c + m.dz * n, m.dz * c - m.dx * n); }
      env.audio().fireball(x, y, z, BOLT.level);
    }
  };
  // This visitor's own attack, told to the land for the other players to see (`echoAttack` on their pages).
  const tellAttack = (cave, k, fields) => {
    const p = cave.root.position, id = arms.active, turn = cave.root.rotation.y;
    BL.keepLink.send("atk", { k, x: p.x, y: p.y - cave.baseY - liftOf(cave), z: p.z, yaw: Math.atan2(Math.sin(turn), Math.cos(turn)), w: id, lv: id ? purse.level(id) : 1, ...fields });
  };
  const swung = (cave, charge, step) => {
    if (charge < 0 || !arms.active) return;
    // The wand's cast is its fireball, as the throw lets it go (`cast`); its two cuts strike as the sword's do.
    // The wand's cast, or the top sword's loadup let go as one (crew.js `loadCast`), is its fireball alone.
    if ((SWINGS[arms.active] === "spell" || cave.clubSwing === "cast") && step === undefined) return;
    // The sword heard as it goes, each strike the next of its swings; the slam's as it meets the ground. The
    // maul's hammer whoosh at every strike as it goes, its slam's too.
    if (arms.active === "axe") { const p = cave.root.position; env.audio().maul(p.x, p.y + 1, p.z); }
    else if (!(step !== undefined && CUTS[step].slam)) { const p = cave.root.position; env.audio().sword(p.x, p.y + 1, p.z); }
    // The slam's orb of light round the Ooga from the moment it jumps.
    if (step !== undefined && CUTS[step].slam) beamOn(cave);
    // The maul's slam's pulse heard as it sets out, so its boom comes in as it lands.
    if (step !== undefined && CUTS[step].slam && arms.active === "axe") { const p = cave.root.position; env.audio().pulseBoom(p.x, p.y, p.z, MAUL_BOOM); }
    // Up to three blows on their way at once, so quick cuts each land.
    for (let i = 0; i < st.blows.length; i++) {
      const b = st.blows[i];
      if (b.t > 0) continue;
      b.cut = step === undefined ? BLOW : CUTS[step]; b.t = b.cut.after; b.charge = charge; b.cave = cave; b.echo = null;
      // The top maul's loadup let go as its slam (crew.js `loadSlammed`): its pulse red.
      b.loaded = step !== undefined && cave.weapon.loadSlammed;
      if (step !== undefined) tellAttack(cave, "cut", { step, charge, held: b.loaded ? 1 : 0 });
      // A spinning cut's swoosh sets out with the spin, not as the blow lands.
      if (b.cut.lead && !swooshless(arms.active, purse.level(arms.active))) swooshOut(cave, b.cut, env.crew().meleeReach(cave) + 0.45 + b.cut.reach + SWOOSH.reach + (REACH_PLUS[arms.active] || 0));
      return;
    }
  };
  const blowLands = (b) => {
    const cave = b.cave, cut = b.cut, w = arms.ware(arms.active), people = env.crew();
    b.cave = null;
    // Another player's cut: its swoosh and its slam, in their weapon's look, harming nothing.
    if (b.echo) {
      const wv = b.echo;
      b.echo = null;
      if (!cave || !people) return;
      wield = wv;
      const reach = people.meleeReach(cave) + 0.45 + cut.reach + (cut === BLOW ? 0 : SWOOSH.reach) + (REACH_PLUS[wv.id] || 0);
      if (cut !== BLOW && !cut.lead && wv.id === "wand") wandSwoosh(cave, cut === CUTS[1] ? 2 : 1);
      else if (cut !== BLOW && !cut.lead && !swooshless(wv.id, wv.lv)) swooshOut(cave, cut, reach);
      if (cut.slam) slamDown(cave, { cut, charge: b.charge, echo: true, loaded: b.loaded });
      wield = null;
      return;
    }
    if (!w || !people || cave !== people.player || !cave.weapon.primaryEquipped) return;
    const plain = cut === BLOW;
    const p = cave.root.position, feet = p.y - cave.baseY - (cave.hop || 0), reach = people.meleeReach(cave) + 0.45 + cut.reach + (plain ? 0 : SWOOSH.reach) + (REACH_PLUS[arms.active] || 0), yaw = cave.root.rotation.y;
    // The wand's two cuts (its second and third strikes at level 1) throw its great fire swoosh, as its casts do from level 2.
    if (!plain && !cut.lead && arms.active === "wand") wandSwoosh(cave, cut === CUTS[1] ? 2 : 1);
    else if (!plain && !cut.lead && !swooshless(arms.active, purse.level(arms.active))) swooshOut(cave, cut, reach);
    if (cut.slam) { slamDown(cave, b); return; }
    for (let i = 0; i < st.foes.length; i++) {
      const k = st.foes[i];
      if (k.dead >= 0) continue;
      const dx = k.x - p.x, dz = k.z - p.z, d = Math.hypot(dx, dz) - k.S.r;
      let off = Math.atan2(dx, dz) - yaw; off = Math.atan2(Math.sin(off), Math.cos(off));
      if (d < reach && (Math.abs(off) < cut.arc || d < 0.4) && feet > k.y - 1 && feet < k.y + k.S.tall) {
        foeHurt(k, blowOn(k, cut.hard * (1 + b.charge)), dx, dz, cut.push);
      }
    }
  };
  // An enemy struck: the hit heard and glowing red on it, knocked back a little and its own swing cut short; at no
  // health left it falls, pays its bounty into the land's bananas and is back at its post a while later. A skeleton
  // (`boneCut`) is heard as the steel's `cut`; any other as one of the recorded strikes, at random (keep-audio.js
  // `struck`).
  const KNOCK = { far: 1.5, reel: 0.4, lean: 0.34 };
  // And its head is knocked away from the blow, whichever side that came from, and springs back (`snapStep`): thrown at
  // `kick` rad/s by a plain cut, more by a harder one, on a spring of `stiff` damped by `damp`, `most` rad at most. The
  // skeletons' and the Frost Warden's; the rest reel with their bodies alone.
  const SNAP = { kick: 15, stiff: 230, damp: 13, most: 0.85 }, SNAP_Q = math.quat.create();
  const snaps = (S) => S.spiked || S.kind.startsWith("keep-skeleton");
  const snapHit = (k, ux, uz, hard) => {
    if (!snaps(k.S)) return;
    const s = Math.sin(k.yaw), c = Math.cos(k.yaw), v = SNAP.kick * Math.min(1.6, Math.sqrt(Math.max(0.5, hard)));
    // About x it nods the way the blow drives it, fore or back; about z it goes over to the side.
    k.snapVX = v * (ux * s + uz * c); k.snapVZ = -v * (ux * c - uz * s);
    // One that stands firm (`S.steady`) reels with his body at every blow all the same.
    if (k.S.steady) k.rock = KNOCK.reel;
  };
  const snapStep = (k, dt) => {
    if (!k.snapVX && !k.snapVZ && !k.snapX && !k.snapZ) return false;
    for (let t = Math.min(dt, 0.1); t > 0; t -= 1 / 120) {
      const h = Math.min(t, 1 / 120);
      k.snapVX += (-SNAP.stiff * k.snapX - SNAP.damp * k.snapVX) * h; k.snapVZ += (-SNAP.stiff * k.snapZ - SNAP.damp * k.snapVZ) * h;
      k.snapX = clamp(k.snapX + k.snapVX * h, -SNAP.most, SNAP.most); k.snapZ = clamp(k.snapZ + k.snapVZ * h, -SNAP.most, SNAP.most);
    }
    if (Math.abs(k.snapX) + Math.abs(k.snapZ) + 0.05 * (Math.abs(k.snapVX) + Math.abs(k.snapVZ)) < 0.004) k.snapX = k.snapZ = k.snapVX = k.snapVZ = 0;
    return true;
  };
  const boneCut = (S) => !S.voiced && S.kind.startsWith("keep-skeleton");
  const foeHurt = (k, damage, dx, dz, hard = 1, quiet = false, ash = false) => {
    // One not yet to be hurt (keep-boss.js) shrugs it off, heard alone.
    if (k.safe || k.still) { if (!quiet) env.audio().struck(k.x, k.y + k.D.hip, k.z); return; }
    // Struck, it is pushed back along the blow: `KNOCK.far` m for a plain cut (`hard` times that), less the bigger it
    // is (but for the Frost Warden, `thrown` as far as a small one), slid there over a moment (`shoved`) as it reels, stopped by
    // whatever stands behind it.
    const S = k.S, d = Math.hypot(dx, dz) || 1, push = KNOCK.far * hard * (S.thrown ? 1 : Math.sqrt(KM.SKELETON.hip / k.D.hip));
    if (!quiet) { if (boneCut(S)) env.audio().cut(k.x, k.y + k.D.hip, k.z); else env.audio().struck(k.x, k.y + k.D.hip, k.z); }
    k.hp -= damage; k.flash = FLASH;
    // One that stands firm (`S.steady`, keep-foes-sim.js) is rocked only so often.
    if (!(k.firm > 0 || k.entry >= 0)) { k.swing = -1; k.struck = false; k.stagger = Math.max(k.stagger, KNOCK.reel); k.v = 0; if (k.cut !== undefined) k.cut = 0; k.firm = S.steady || 0; }
    snapHit(k, dx / d, dz / d, hard);
    if (push > k.shove) { k.shove = push; k.shoveX = dx / d; k.shoveZ = dz / d; }
    // The weapon in hand learns from the blow (its mastery), and a fight it is part of counts as fought.
    if (credit && damage > 0 && S.level) { progress.practise(arms.active, S.level, k.hp <= 0); fight.dealt = true; fight.top = Math.max(fight.top, S.level); }
    // One the Keep object runs: the blow is its to take (where it stands, how far it is pushed, its health), and its
    // fall (`landEvent`'s `die`) says whose it was.
    if (shared(k)) {
      link.hit({ f: S.share, n: damage, push: Math.min(8, push), dx: dx / d, dz: dz / d, ash, mine: credit });
      k.hpHeld = 1;
      if (k.hp < 0) k.hp = 0;
      return;
    }
    if (k.hp > 0) return;
    if (S.level && credit) progress.kill(S.level);
    dropBananas(k.x, k.y, k.z, S.bounty);
    if (env.killed) env.killed(k);
    foeDie(k, ash);
  };
  // Brought down: it falls where it stands (a skeleton comes apart, the rest topple back and sink away, one burnt to
  // ash crumbles), one that topples whole (`topple`) with a roar (keep-audio.js `ogreDie`, or `ogreBellow` for one with `bellow`) and a wolf with its yelp; the rest fall silent.
  const foeDie = (k, ash) => {
    const S = k.S;
    // One with a fall of its own (`fall`, `topple`) has it whatever brought it down, the wand's fire too.
    if (S.fall || S.topple) ash = false;
    k.dead = 0; k.hp = 0; k.landed = false; k.ash = ash; k.grabT = -1; k.quakeT = -1; k.roarT = -1;
    if (ash) { k.flash = 0; redden(k.root, 0); k.crumbled = false; return; }
    if (S.silent) { /* the goblin falls without a sound */ }
    else if (S.quad) env.audio().yelp(k.x, k.y + k.D.hip, k.z);
    else if (S.topple) env.audio()[S.bellow ? "ogreBellow" : "ogreDie"](k.x, k.y + k.D.neck, k.z);
    if (S.fall) spikedFall(k);
    else if (k.bones) breakApart(k);
  };
  // A Spiked Skeleton brought down (`S.fall`): it comes apart at once as the white skeletons do, only faster (`fall`), and
  // `n` beams of light, blue and white by turns, shoot up out of it. A beam grows out of the ground to
  // its height (`tall`, `wide` m) and is gone up into the sky, each of the five at a pace of its own between `speed`'s two
  // (m/s), fading over the last of its `life` s; those are a small one's, and a larger
  // one's all greater by its size (`fall.size`). It bursts as a fireball does where it strikes (`impactLay`, `blast` times
  // its size), with no blast heard but its own clip, and in place of its fire see-through beams of light, blue and
  // white by turns, leap up off the ground and are gone (`fire`: over `burn` s, at their height `up` of the way through,
  // `wide` and `tall` times a ball's flames, `clear` how strongly they show). Fixed pools, the oldest reused.
  const SPIKED_END = { n: 5, pool: 40, life: 0.5, speed: [28, 95], tall: [4, 8], wide: [0.36, 0.6], blast: 0.3, blasts: 5, fire: { burn: 0.7, up: 0.3, wide: 4, tall: 2.3, clear: 0.65 } };
  const ICE_FIRE_BITS = ["#56c6f9", "#ffffff", "#8ad8ff", "#d6f3ff"].map((c) => BL.models.particleGeometry(c, 0.16, 1)), RED_FIRE_BITS = ["#ff2a14", "#ff5a3a", "#d01208", "#ff8a6a"].map((c) => BL.models.particleGeometry(c, 0.12, 1));
  // Outpost's (`fall.red`): red, and taller and wider for their smaller burst, so they still show.
  const RED_FIRE = { ...SPIKED_END.fire, wide: 5.5, tall: 3.2 };
  const spikedBurst = (k) => {
    if (!st.bursts) { st.bursts = []; for (let i = 0; i < SPIKED_END.blasts; i++) st.bursts.push(impactMake(env.root, (i) => KM.auroraBeam(i % 2 ? 3 : 4))); }
    const F = k.S.fall, m = impactNext(st.bursts), size = SPIKED_END.blast * F.size * (F.blast || 1);
    for (let i = 0; i < m.flames.length; i++) m.flames[i].n.geometry = KM.auroraBeam(F.red ? 5 : i % 2 ? 3 : 4);
    impactLay(m, k.x, k.y, k.z, size, k.D.hip, F.red ? RED_FIRE : SPIKED_END.fire);
    impactBits(env.fx, k.x, k.y, k.z, size, F.red ? RED_FIRE_BITS : ICE_FIRE_BITS);
  };
  // The blue flames one of the Frost Warden's Draugr burns in from the roof down and for as long as it is about, for the
  // look alone: `n` about its body and one up its middle, `out` and `size` to a metre of its height, thrown up behind it
  // as it falls and gone `die` s after it does. Each has its own, made the first time it burns.
  // `blast`: the size of the cannon ball's burst the first ones land with, `burn` s of fire left after it, `bursts` at once.
  const DROP = { from: 11, push: 2, heard: 0.55, blast: 0.8, burn: 1.8, bursts: 4 }, BURNING = { n: 5, out: 0.2, size: 1.5, up: 0.3, die: 0.5, clear: 0.5 };
  const burning = (k, dt, elapsed) => {
    const on = !k.gone && k.dead < BURNING.die;
    if (!k.fires) { if (!on) return; k.fires = []; for (let j = 0; j <= BURNING.n; j++) { const n = createNode({ geometry: KM.blueFlame(), visible: false, sightHidden: true }); addChild(env.root, n); k.fires.push(n); } }
    if (!on && !k.fires[0].visible) return;
    k.burn = Math.min(1, (k.burn || 0) + dt / BURNING.up);
    const tall = k.D.height, fade = k.burn * (k.dead < 0 ? 1 : 1 - k.dead / BURNING.die), up = k.lift > 0 ? 1.5 : 1;
    for (let j = 0; j < k.fires.length; j++) {
      const n = k.fires[j], mid = j === BURNING.n, a = j / BURNING.n * Math.PI * 2 + elapsed * 0.7, sz = tall * BURNING.size * (mid ? 1.15 : 0.7 + 0.25 * Math.sin(j * 2.4)) * (1 + BL.blaze.flare(elapsed, j * 1.9 + k.S.share));
      n.visible = on && k.root.visible;
      n.position.x = k.x + (mid ? 0 : Math.cos(a) * BURNING.out * tall); n.position.y = k.y + k.lift; n.position.z = k.z + (mid ? 0 : Math.sin(a) * BURNING.out * tall);
      n.rotation.y = a * 2; n.scale.x = n.scale.z = sz * (0.4 + 0.6 * fade); n.scale.y = sz * fade * up * (1.1 + Math.sin(elapsed * 9 + j * 1.7) * 0.15);
      n.glow = 1; n.smokeOpacity = BURNING.clear * fade;
    }
  };
  // The Frost Warden's far slam as the visitor sees it (keep-foes-sim.js `quakeStep`): his mace landing, the view shaken
  // by how near they are, and from it single shards of ice (keep-models.js `iceShard`) breaking up out of the ground in
  // rows `gap` m apart, at `pace` m/s: a fan `near` m to either side of its middle at the first row, `widen` m more for
  // each metre on and `wide` at the most, its shards about `apart` m from one another and leaning outward. Each is up in
  // `up` s, stands `stand` s and is gone back down in `sink` s, and strikes the visitor over its first `bite` s if they
  // are by it with their feet under `tall` m, once a slam. It ends where the ground does or something stands in its way,
  // and leaves out a shard that would come up past a wall or an edge. Never more than `max` in a fan, and `fans` of them
  // at a time, one for each of the slams he makes in a row.
  const ICE_FAN = { gap: 1.7, pace: 18, near: 0.7, widen: 0.17, wide: 3.4, apart: 1.6, up: 0.12, stand: 1.1, sink: 0.45, bite: 0.25, tall: 0.7, max: 48, fans: 3 };
  const shardsOut = (k, long) => {
    const KM = BL.keepModels, F = ICE_FAN, sx = Math.sin(k.yaw), sz = Math.cos(k.yaw), from = k.S.smash.ahead + 0.6;
    if (!st.ice) {
      st.ice = []; st.iceNext = 0;
      for (let j = 0; j < F.fans; j++) { const fan = { k, t: 0, n: 0, hit: false, all: [] }; st.ice.push(fan); for (let i = 0; i < F.max; i++) { const n = createNode({ geometry: KM.iceShard(i % KM.ICE_SHARDS), visible: false, sightHidden: true }); addChild(env.root, n); fan.all.push({ n, size: 1, at: 0, up: false }); } }
    }
    const I = st.ice[st.iceNext];
    st.iceNext = (st.iceNext + 1) % F.fans;
    for (const q of I.all) q.n.visible = false;
    I.k = k; I.t = 0; I.n = 0; I.hit = false;
    let px = k.x + sx * (from - 1), pz = k.z + sz * (from - 1), py = env.ground(px, pz, k.y + 1);
    for (let s = from; s <= long; s += F.gap) {
      const cx = k.x + sx * s, cz = k.z + sz * s, cy = env.ground(cx, cz, py + 1);
      if (Math.abs(cy - py) > 1 || !env.walk(px, pz, cx, cz, py, 0.2, 1)) break;
      const half = Math.min(F.wide, F.near + (s - from) * F.widen), row = 1 + Math.round(2 * half / F.apart);
      for (let i = 0; i < row && I.n < F.max; i++) {
        const side = (i / (row - 1) * 2 - 1) * half + (Math.random() - 0.5) * 0.4, on = (Math.random() - 0.5) * 0.8, x = cx + sz * side + sx * on, z = cz - sx * side + sz * on, y = env.ground(x, z, cy + 1);
        if (Math.abs(y - cy) > 1 || !env.walk(cx, cz, x, z, cy, 0.2, 1)) continue;
        const q = I.all[I.n++], n = q.n;
        n.position.x = x; n.position.y = y; n.position.z = z; n.rotation.y = k.yaw + side / F.wide * 1.3 + (Math.random() - 0.5) * 0.7;
        q.size = 0.7 + Math.random() * 0.5; q.at = (s + on - from + 0.4) / F.pace; q.up = false;
      }
      px = cx; pz = cz; py = cy;
    }
  };
  const FAR_SLAM = { walk: (ax, az, bx, bz, y, r, tall) => env.walk(ax, az, bx, bz, y, r, tall), ground: (x, z, y) => env.ground(x, z, y), rand: Math.random, roar: (k) => foeRoar(k),
    rear: (k) => env.audio().spikedSwish(k.x, k.y + k.D.neck, k.z, k.S.big),
    land: (k, long) => {
      foeSmash(k); shardsOut(k, long);
      const people = env.crew(), me = people && people.player, far = me ? Math.hypot(me.root.position.x - k.x, me.root.position.z - k.z) : 99;
      if (far < 40) { st.quakeAmp = Math.max(st.quake > 0 ? st.quakeAmp : 0, Math.max(0.2, 0.8 - far / 40)); st.quake = SLAM.settle; }
    } };
  const iceUpdate = (dt, I) => {
    if (!I.n) return;
    I.t += dt;
    const people = env.crew(), cave = people && people.player, p = cave && !env.leaving() ? cave.root.position : null, W = I.k.S.quake;
    let on = false;
    for (let i = 0; i < I.n; i++) {
      const q = I.all[i], n = q.n, t = I.t - q.at;
      if (t < 0) { on = true; continue; }
      if (!q.up) { q.up = true; if (i % 7 === 0) env.audio().iceBurst(n.position.x, n.position.y, n.position.z); if (i % 2 === 0) impactBits(env.fx, n.position.x, n.position.y, n.position.z, 0.3, ICE_FIRE_BITS); }
      const rise = Math.min(1, t / ICE_FAN.up), sink = Math.max(0, t - ICE_FAN.stand) / ICE_FAN.sink;
      n.visible = sink < 1;
      if (!n.visible) continue;
      on = true;
      // Past its height as it breaks through, and settling back to it.
      const h = rise < 1 ? rise * 1.15 : 1 + 0.15 * Math.max(0, 1 - (t - ICE_FAN.up) / 0.12);
      n.scale.x = n.scale.z = q.size * (0.6 + 0.4 * rise) * (1 - 0.35 * sink); n.scale.y = q.size * h * (1 - sink * sink);
      if (p && !I.hit && t < ICE_FAN.bite && Math.hypot(p.x - n.position.x, p.z - n.position.z) < W.half && Math.abs(p.y - cave.baseY - n.position.y) < ICE_FAN.tall) { I.hit = true; foeHit(I.k, cave); }
    }
    if (!on) I.n = 0;
  };
  const spikedBurstsUpdate = (dt, elapsed) => {
    if (st.ice) for (let i = 0; i < st.ice.length; i++) iceUpdate(dt, st.ice[i]);
    if (st.bursts) for (let i = 0; i < st.bursts.length; i++) if (st.bursts[i].t >= 0) impactPose(st.bursts[i], dt, elapsed, st.eyeX, st.eyeY, st.eyeZ);
    if (st.landings) for (let i = 0; i < st.landings.length; i++) if (st.landings[i].t >= 0) impactPose(st.landings[i], dt, elapsed, st.eyeX, st.eyeY, st.eyeZ);
  };
  const beamOut = (k, i) => {
    if (!st.upBeams) {
      st.upBeams = [];
      for (let j = 0; j < SPIKED_END.pool; j++) { const n = createNode({ geometry: KM.auroraBeam(4), visible: false, sightHidden: true }); addChild(env.root, n); st.upBeams.push({ n, t: SPIKED_END.life, x: 0, y: 0, z: 0, v: 0, tall: 1, wide: 1 }); }
      st.upNext = 0;
    }
    const w = st.upBeams[st.upNext], a = k.yaw + i / SPIKED_END.n * Math.PI * 2, [slow, fast] = SPIKED_END.speed;
    st.upNext = (st.upNext + 1) % SPIKED_END.pool;
    w.n.geometry = KM.auroraBeam(i % 2 ? 3 : 4); w.t = 0;
    // One of the five shares of the range each, out of order, so no two go up together.
    const big = k.S.fall.size;
    w.v = big * (slow + (fast - slow) * (i * 2 % SPIKED_END.n + Math.random()) / SPIKED_END.n);
    w.tall = big * (SPIKED_END.tall[0] + Math.random() * (SPIKED_END.tall[1] - SPIKED_END.tall[0])); w.wide = big * (SPIKED_END.wide[0] + Math.random() * (SPIKED_END.wide[1] - SPIKED_END.wide[0]));
    w.x = k.x + Math.sin(a) * k.S.r * 0.9; w.y = k.y + 0.2; w.z = k.z + Math.cos(a) * k.S.r * 0.9;
  };
  const spikedBeamsUpdate = (dt) => {
    if (!st.upBeams) return;
    for (let i = 0; i < st.upBeams.length; i++) {
      const w = st.upBeams[i], n = w.n, p = n.position;
      if (w.t >= SPIKED_END.life) continue;
      w.t += dt;
      if (w.t >= SPIKED_END.life) { n.visible = false; continue; }
      const top = w.v * w.t, foot = Math.max(0, top - w.tall), u = w.t / SPIKED_END.life;
      p.x = w.x; p.y = w.y + foot; p.z = w.z;
      n.visible = true; n.rotation.y = Math.atan2(st.eyeX - p.x, st.eyeZ - p.z);
      n.scale.x = w.wide; n.scale.y = top - foot;
      n.smokeOpacity = Math.min(1, (1 - u) * 2.5);
    }
  };
  const spikedFall = (k) => {
    // A Spiked Skeleton's bones, a node a part, are made the first time it falls.
    if (!k.bones) {
      const pieces = k.S.rig.pieces(k), big = k.S.big;
      k.parts = pieces.map((q) => q[0]);
      k.bones = pieces.map(([part, thick]) => { const n = createNode({ geometry: part.geometry, visible: false, scale: { x: big, y: big, z: big } }); for (const c of part.children) if (!c.sightHidden) addChild(n, createNode({ geometry: c.geometry, position: { ...c.position } })); addChild(env.root, n); return { n, vx: 0, vy: 0, vz: 0, sx: 0, sz: 0, rest: 0, ground: 0, down: false, thick: thick * big }; });
    }
    // Each as finely made as he is now (keep-draugr.js `detail`).
    if (k.S.rig.detail) k.parts.forEach((part, i) => { const n = k.bones[i].n; n.geometry = part.geometry; part.children.forEach((c, j) => { if (n.children[j]) n.children[j].geometry = c.geometry; }); });
    env.audio().spikedDie(k.x, k.y + k.D.neck, k.z, k.S.big);
    for (let i = 0; i < SPIKED_END.n; i++) beamOut(k, i);
    breakApart(k);
    spikedBurst(k);
  };
  // Killed by the wand's fourth-step fire: frozen where it stands mid-stride, charred to ash black over `char` s, its glow
  // dying with it, then at `crumble` s it falls to `bits` tiny blocks of ash that tumble down and lie a while, a puff of
  // ash smoke rising off them (the fx pool's own particles, so they need no pool of their own).
  const ASH = { char: 0.45, crumble: 1.05, bits: 44, size: 0.065, lie: [1.4, 2.2], smoke: 6 };
  const ASH_BITS = ["#141210", "#221f1c", "#2e2a26", "#3c3732", "#0b0a09"].map((color) => BL.models.box({ w: ASH.size, h: ASH.size, d: ASH.size, color }));
  const ASH_SMOKE = ["#2a2724", "#3a3632", "#1c1a18"].map((c) => BL.models.particleGeometry(c, 0.16, 0));
  const char = (node, v) => { node.scorch = v; node.glow = 1 - v; for (let i = 0; i < node.children.length; i++) char(node.children[i], v); };
  const ashUpdate = (k) => {
    if (k.crumbled) return;
    const v = Math.min(1, k.dead / ASH.char);
    char(k.root, v);
    // Frozen: a tremor as it chars, nothing else moving.
    k.root.position.x = k.x + (v < 1 ? (Math.random() - 0.5) * 0.03 * v : 0); k.root.position.z = k.z;
    if (k.dead < ASH.crumble) return;
    k.crumbled = true; k.root.visible = false;
    const S = k.S, ground = env.ground(k.x, k.z, k.y + 0.5);
    for (let i = 0; i < ASH.bits; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * S.r * 0.85, up = Math.random() * S.tall * 0.95;
      const x = k.x + Math.cos(a) * r, z = k.z + Math.sin(a) * r, out = 0.3 + Math.random() * 1.1;
      env.fx.spawnParticle(ASH_BITS[i % ASH_BITS.length], x, k.y + up, z, Math.cos(a) * out, Math.random() * 0.8, Math.sin(a) * out, ASH.lie[0] + Math.random() * (ASH.lie[1] - ASH.lie[0]), 4, 9, ground + ASH.size / 2);
    }
    for (let i = 0; i < ASH.smoke; i++) {
      const d = env.fx.spawnParticle(ASH_SMOKE[i % ASH_SMOKE.length], k.x + (Math.random() - 0.5) * S.r, k.y + Math.random() * S.tall * 0.7, k.z + (Math.random() - 0.5) * S.r, (Math.random() - 0.5) * 0.4, 0.5 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4, 1 + Math.random() * 0.6, 1);
      if (d) d.smoke = true;
    }
    env.audio().bones(k.x, k.y + 0.6, k.z);
  };
  // Its bones come apart where it stood: each part from where it was, flung well out and up every way, tumbling,
  // bouncing once where it comes down and scattered over the ground (`SCATTER`); the clatter heard, but for one whose own
  // fall is (`fall`).
  const SCATTER = { out: [2.2, 5.2], up: [2.8, 6.2], spin: 16, bounce: 0.38, slide: 0.55, gravity: 14 };
  const breakApart = (k) => {
    const quick = k.S.fall ? k.S.fall.speed : 1, spin = k.S.fall ? SCATTER.spin * k.S.fall.gravity / k.S.fall.speed : SCATTER.spin;
    BL.scene.updateWorld(k.root);
    for (let i = 0; i < k.parts.length; i++) {
      const part = k.parts[i], b = k.bones[i], m = part.world, a = Math.random() * Math.PI * 2, out = SCATTER.out[0] + Math.random() * (SCATTER.out[1] - SCATTER.out[0]);
      b.n.position.x = m[12]; b.n.position.y = m[13]; b.n.position.z = m[14];
      b.n.rotation.x = 0; b.n.rotation.y = k.yaw + (Math.random() - 0.5); b.n.rotation.z = 0;
      b.vx = Math.cos(a) * out * quick; b.vz = Math.sin(a) * out * quick; b.vy = (SCATTER.up[0] + Math.random() * (SCATTER.up[1] - SCATTER.up[0])) * quick;
      b.sx = (Math.random() - 0.5) * spin; b.sz = (Math.random() - 0.5) * spin; b.bounced = false;
      // The skull sits upright on the pile; every other bone lies along the ground.
      b.rest = part === k.head ? 0 : (Math.random() < 0.5 ? -1 : 1) * Math.PI / 2;
      b.lift = part === k.head ? 0 : b.thick || 0.06; b.ground = env.ground(m[12], m[14], k.y + 0.5) + b.lift;
      b.down = false; b.n.visible = true;
    }
    k.root.visible = false;
    if (!k.S.fall) env.audio().bones(k.x, k.y + 0.6, k.z);
  };
  const bonesUpdate = (k, dt) => {
    const gravity = SCATTER.gravity * (k.S.fall ? k.S.fall.gravity : 1);
    for (let i = 0; i < k.bones.length; i++) {
      const b = k.bones[i], n = b.n, p = n.position;
      if (!n.visible) continue;
      if (!b.down) {
        b.vy -= gravity * dt;
        // Knocked back off a wall or anything else standing in its way.
        const nx = p.x + b.vx * dt, nz = p.z + b.vz * dt;
        if (!env.air || env.air(p.x, p.z, nx, nz, p.y)) { p.x = nx; p.z = nz; } else { b.vx *= -0.3; b.vz *= -0.3; }
        p.y += b.vy * dt;
        n.rotation.x += b.sx * dt; n.rotation.z += b.sz * dt;
        // The ground under it where it has flown to, not where it set out.
        if (b.vy < 0) b.ground = env.ground(p.x, p.z, p.y + 0.5) + b.lift;
        if (p.y <= b.ground && b.vy < 0) {
          p.y = b.ground;
          if (!b.bounced) { b.bounced = true; b.vy *= -SCATTER.bounce; b.vx *= SCATTER.slide; b.vz *= SCATTER.slide; b.sx *= 0.5; b.sz *= 0.5; }
          else { b.down = true; b.vx = b.vz = 0; }
        }
      } else {
        n.rotation.x += (b.rest - n.rotation.x) * Math.min(1, dt * 14); n.rotation.z += (0 - n.rotation.z) * Math.min(1, dt * 14);
      }
    }
  };
  // The bananas an enemy is worth, paid straight to whoever brought it down: each flies from where it fell to the stash
  // at the foot of the screen (`#keep-bananas`), one after another, counted in and heard as it lands (`flights`, drawn
  // on the overlay). A fixed pool, nothing allocated a frame; a full one pays the rest straight in.
  const FLIGHTS = 48, FLY = 0.6, STAGGER = 0.09, RISE = 0.95;
  const DUST = ["#fff3a0", "#ffd84a", "#fffbe6", "#ffe27a"].map((c) => BL.models.particleGeometry(c, 0.05, 1));
  const buildDrops = () => {
    const s = st;
    s.flights = [];
    for (let i = 0; i < FLIGHTS; i++) s.flights.push({ on: false, x: 0, y: 0, z: 0, t: 0, sx: 0, sy: 0 });
    s.pickT = 0;
  };
  const SCREEN = { x: 0, y: 0, depth: 0 };
  const dropBananas = (x, y, z, n) => {
    const s = st;
    let left = n, stagger = 0;
    // A puff of fairy dust where it fell, as they set off.
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; env.fx.spawnParticle(DUST[k % DUST.length], x, y + RISE, z, Math.cos(a) * 0.9, 0.4 + Math.random() * 0.4, Math.sin(a) * 0.9, 0.6, 3, -0.6, -100); }
    for (let i = 0; i < s.flights.length && left > 0; i++) {
      const f = s.flights[i];
      if (f.on) continue;
      const a = (n - left) / n * Math.PI * 2, r = n > 1 ? 0.35 + n * 0.04 : 0;
      f.on = true; f.x = x + Math.cos(a) * r; f.y = y + RISE; f.z = z + Math.sin(a) * r; f.t = -stagger; stagger += STAGGER;
      const at = env.renderer.project(f.x, f.y, f.z, SCREEN); f.sx = at ? SCREEN.x : innerWidth / 2; f.sy = at ? SCREEN.y : innerHeight / 2;
      left--;
    }
    if (left > 0) purse.add(left);
  };
  const dropsUpdate = (dt) => {
    const s = st;
    for (let i = 0; i < s.flights.length; i++) {
      const f = s.flights[i];
      if (!f.on) continue;
      f.t += dt;
      if (f.t >= FLY) { f.on = false; purse.add(1); purse.pulse(); env.audio().pling(s.pickT); s.pickT = (s.pickT + 1) % 8; }
    }
  };
  /** Every banana still in the air paid in at once, as the scene is left. */
  const settleFlights = () => {
    const s = st;
    if (!s.flights) return;
    let n = 0;
    for (let i = 0; i < s.flights.length; i++) if (s.flights[i].on) { s.flights[i].on = false; n++; }
    if (n) purse.add(n);
  };
  // Each banana in flight on the overlay: from where the enemy fell (followed while the view moves) along an arc to
  // the stash, shrinking as it goes.
  // Each enemy's health over its head: a section for each of its hit points, lit while it has it, nearer ones larger,
  // none past BAR.far or for one fallen.
  // Each enemy's health over its head, a section a hit point, its level written before it (`BAR_LEVELS`, `BAR_FONTS`:
  // the words and the sizes made once).
  // A bar never grows past `wide` px: an enemy with more hit points has narrower sections, closer together.
  // The Frost Warden's (`BOSS_BAR`) is his alone: seen from anywhere in his arena while he fights, `n` sections of his full
  // health (`k.most`, keep-boss.js) emptying by degrees, his name over it in place of a level.
  const BAR = { far: 32, cell: 8, gap: 2, tall: 7, pad: 2, above: 0.35, type: 10, wide: 150 }, BOSS_BAR = { far: 70, n: 9, wide: 230, tall: 9 };
  const bossBar = (ctx2d, k) => {
    const z = Math.max(0.75, Math.min(1.2, 14 / Math.max(1, Math.hypot(k.x - st.eyeX, k.z - st.eyeZ)))), n = BOSS_BAR.n, gap = 2 * z, w = BOSS_BAR.wide * z, cw = (w - (n - 1) * gap) / n, h = BOSS_BAR.tall * z, pad = BAR.pad * z, x0 = SCREEN.x - w / 2, y0 = SCREEN.y - h, left = clamp(k.hp / k.most, 0, 1) * n;
    ctx2d.fillStyle = "rgba(6,12,22,0.82)";
    ctx2d.fillRect(x0 - pad, y0 - pad, w + pad * 2, h + pad * 2);
    for (let j = 0; j < n; j++) {
      ctx2d.fillStyle = "rgba(150,224,255,0.14)";
      ctx2d.fillRect(x0 + j * (cw + gap), y0, cw, h);
      ctx2d.fillStyle = k.flash > 0 ? "#e6f7ff" : "#38aef5";
      ctx2d.fillRect(x0 + j * (cw + gap), y0, cw * clamp(left - j, 0, 1), h);
    }
    ctx2d.font = BAR_FONTS[6]; ctx2d.textAlign = "center"; ctx2d.textBaseline = "alphabetic";
    ctx2d.lineWidth = 3; ctx2d.strokeStyle = "rgba(4,10,20,0.9)"; ctx2d.fillStyle = "#e6f7ff";
    ctx2d.strokeText(k.S.name, SCREEN.x, y0 - pad - 4); ctx2d.fillText(k.S.name, SCREEN.x, y0 - pad - 4);
    ctx2d.textAlign = "left";
  };
  const BAR_LEVELS = FOE_LEVELS.map((_, i) => `Lv ${i}`), BAR_FONTS = [];
  for (let i = 6; i <= 12; i++) BAR_FONTS.push(`700 ${i}px system-ui, sans-serif`);
  const drawBars = (ctx2d) => {
    const people = env.crew(), cave = people && people.player;
    if (!cave) return;
    const p = cave.root.position;
    for (let i = 0; i < st.foes.length; i++) {
      const k = st.foes[i];
      if (k.dead >= 0 || !k.root.visible) continue;
      const d = Math.hypot(k.x - p.x, k.z - p.z);
      if (k.safe || d > (k.S.roar ? BOSS_BAR.far : BAR.far) || !env.renderer.project(k.x, k.y + k.D.height + BAR.above, k.z, SCREEN)) continue;
      if (k.S.roar) { bossBar(ctx2d, k); continue; }
      const n = k.S.hp, left = Math.max(0, Math.ceil(k.hp)), z = Math.max(0.6, Math.min(1.2, 9 / Math.max(1, d)));
      const gap0 = (n > 16 ? 1 : BAR.gap) * z, cw = Math.min(BAR.cell * z, (BAR.wide * z - (n - 1) * gap0) / n), gap = gap0, h = BAR.tall * z, pad = BAR.pad * z, w = n * cw + (n - 1) * gap, x0 = SCREEN.x - w / 2, y0 = SCREEN.y - h;
      ctx2d.fillStyle = "rgba(12,10,9,0.78)";
      ctx2d.fillRect(x0 - pad, y0 - pad, w + pad * 2, h + pad * 2);
      for (let j = 0; j < n; j++) {
        ctx2d.fillStyle = j < left ? (k.flash > 0 ? "#ffe0d0" : "#e5432f") : "rgba(255,255,255,0.14)";
        ctx2d.fillRect(x0 + j * (cw + gap), y0, cw, h);
      }
      if (k.S.level) {
        ctx2d.font = BAR_FONTS[clamp(Math.round(BAR.type * z), 6, 12) - 6];
        ctx2d.textAlign = "right"; ctx2d.textBaseline = "middle";
        ctx2d.lineWidth = 3; ctx2d.strokeStyle = "rgba(12,10,9,0.85)"; ctx2d.fillStyle = "#f3efe4";
        ctx2d.strokeText(BAR_LEVELS[k.S.level], x0 - pad - 4, y0 + h / 2); ctx2d.fillText(BAR_LEVELS[k.S.level], x0 - pad - 4, y0 + h / 2);
        ctx2d.textAlign = "left"; ctx2d.textBaseline = "alphabetic";
      }
    }
  };
  const drawFlights = (ctx2d) => {
    const s = st;
    drawBars(ctx2d);
    let tx = 0, ty = 0, any = false;
    for (let i = 0; i < s.flights.length; i++) {
      const f = s.flights[i];
      if (!f.on || f.t < 0) continue;
      if (!any) { const r = purse.target(); tx = r.x; ty = r.y; any = true; }
      if (env.renderer.project(f.x, f.y, f.z, SCREEN)) { f.sx = SCREEN.x; f.sy = SCREEN.y; }
      const k = f.t / FLY, e = k * k * (3 - 2 * k), x = f.sx + (tx - f.sx) * e, y = f.sy + (ty - f.sy) * e - Math.sin(k * Math.PI) * 90, size = 28 - 14 * e;
      ctx2d.save();
      ctx2d.translate(x, y); ctx2d.rotate(k * 5);
      ctx2d.fillStyle = "#ffe53a"; ctx2d.strokeStyle = "#6a4a0a"; ctx2d.lineWidth = 2; ctx2d.shadowColor = "#fff2a0"; ctx2d.shadowBlur = 10;
      ctx2d.beginPath(); ctx2d.arc(0, -size * 0.35, size * 0.75, 0.35, Math.PI - 0.35); ctx2d.arc(0, -size * 0.85, size * 0.95, Math.PI - 0.55, 0.55, true); ctx2d.closePath();
      ctx2d.fill(); ctx2d.stroke();
      ctx2d.restore();
    }
  };
  // A battle on land (keep-progress.js `battle`): from the moment an enemy hunts the visitor until none has for
  // `FIGHT.over` s; one in which they dealt damage and were not struck down pays, by the hardest enemy fought.
  const FIGHT = { over: 8 };
  const fight = { on: false, quiet: 0, dealt: false, top: 0 };
  // Whether the blow being dealt now is the visitor's own (false only inside a blast from someone else's ball).
  let credit = true;
  const fightUpdate = (dt) => {
    let hunted = false;
    for (let i = 0; i < st.foes.length; i++) { const k = st.foes[i]; if (k.hunting && k.dead < 0) { hunted = true; if (k.S.level) fight.top = Math.max(fight.top, k.S.level); } }
    if (hunted) { fight.on = true; fight.quiet = 0; return; }
    if (!fight.on || (fight.quiet += dt) < FIGHT.over) return;
    if (fight.dealt && fight.top) progress.battle(fight.top, null);
    fight.on = false; fight.dealt = false; fight.top = 0;
  };
  // A level gained: gold beams of light up out of a rune under whoever gained it (`levelAura`), `LEVEL_UP.for` s.
  const LEVEL_DUST = [["#ffd24a", 0.035], ["#fff2b0", 0.03], ["#ffb020", 0.035], ["#ffe680", 0.028]].map(([color, w]) => BL.models.particleGeometry(color, w, 1));
  const levelAura = auraOf({ r: 2.2, disc: [2, 3], beam: KM.sunBeam, beamWide: 1.4, pulse: 1.6, sky: 40, beams: 10, curtain: () => KM.auroraBeam(2), tall: [4, 8], wide: [0.6, 1.1], dust: 70, bits: LEVEL_DUST, lift: 1.4, grow: 0.3, fade: 0.8,
    ring: { count: 14, curtain: () => KM.auroraBeam(2), tall: 1.6, wide: 0.45 } });
  const LEVEL_UP = { for: 3.2 };
  let levelT = -1;
  // The ice die taken: the same in its blue and white, taller and closer round whoever took it.
  const DIE_DUST = ["#56c6f9", "#ffffff", "#a6e4ff", "#2f9cf0"].map((color) => BL.models.particleGeometry(color, 0.034, 1));
  const dieAura = auraOf({ r: 1.9, disc: [0, 1], beam: KM.whiteBeam, beamWide: 1.1, pulse: 0, sky: 40, beams: 14, curtain: () => KM.auroraBeam(4), tall: [5, 10], wide: [0.5, 1], dust: 80, bits: DIE_DUST, lift: 1.5, grow: 0.25, fade: 0.9,
    ring: { count: 14, curtain: () => KM.auroraBeam(4), tall: 1.8, wide: 0.45 } });
  let dieT = -1;
  const dieBeams = (cave) => { if (!cave || !cave.root) return; dieAura.start(cave); dieT = 0; };
  const levelBeams = (cave) => { if (!cave || !cave.root) return; levelAura.start(cave); levelT = 0; };
  const levelUpdate = (dt) => {
    if (levelT >= 0 && (levelT += dt) >= LEVEL_UP.for) { levelT = -1; levelAura.stop(); }
    levelAura.update(dt);
    if (dieT >= 0 && (dieT += dt) >= LEVEL_UP.for) { dieT = -1; dieAura.stop(); }
    dieAura.update(dt);
  };
  const update = (dt, elapsed) => {
    const s = st;
    fightUpdate(dt);
    levelUpdate(dt);
    for (let i = 0; i < s.blows.length; i++) { const b = s.blows[i]; if (b.t > 0 && (b.t -= dt) <= 0) blowLands(b); }
    // Whoever was just struck glows red, fading.
    if (s.hurt > 0) { s.hurt = Math.max(0, s.hurt - dt); if (s.hurtOn.root) redden(s.hurtOn.root, 0.75 * s.hurt / FLASH); if (s.hurt === 0) s.hurtOn = null; }
    for (let i = 0; i < s.foes.length; i++) { const k = s.foes[i]; foeUpdate(k, dt, elapsed); if (k.ring) ringLay(k, dt, elapsed); if (k.S.from !== undefined && k.S.post.arena && !k.cold) burning(k, dt, elapsed); }
    for (let i = 0; i < s.tame.length; i++) foeUpdate(s.tame[i], dt, elapsed);
    // They keep apart, each shouldered out of another's way half the overlap, where it may step.
    for (let i = 0; i < s.foes.length; i++) for (let j = i + 1; j < s.foes.length; j++) {
      const a = s.foes[i], b = s.foes[j];
      if (a.dead >= 0 || b.dead >= 0) continue;
      const dx = b.x - a.x, dz = b.z - a.z;
      if (dx > 4 || dx < -4 || dz > 4 || dz < -4) continue;
      const d = Math.hypot(dx, dz), gap = a.S.r + b.S.r + 0.1 - d;
      if (gap <= 0 || d < 1e-4 || Math.abs(a.y - b.y) > 4) continue;
      const ux = dx / d * gap / 2, uz = dz / d * gap / 2;
      if (env.walk(a.x, a.z, a.x - ux, a.z - uz, a.y, a.S.r, a.S.tall)) { a.x -= ux; a.z -= uz; }
      if (env.walk(b.x, b.z, b.x + ux, b.z + uz, b.y, b.S.r, b.S.tall)) { b.x += ux; b.z += uz; }
    }
    dropsUpdate(dt);
    swooshUpdate(dt);
    bladeUpdate(dt, elapsed);
    boltUpdate(dt);
    shotsUpdate(dt);
    castersUpdate(dt, elapsed);
    slamUpdate(dt);
    beamUpdate(dt);
    pulsesUpdate(dt);
    spikedBeamsUpdate(dt);
    spikedBurstsUpdate(dt, elapsed);
  };
  // Thrown by a slam: slid out along the ground, fast then slowing, until it has gone its distance or meets something.
  const shoved = (k, dt) => {
    if (k.shove <= 0) return;
    const S = k.S, step = Math.min(k.shove, (3 + SLAM.speed * k.shove / SLAM.throw) * dt), nx = k.x + k.shoveX * step, nz = k.z + k.shoveZ * step;
    if (env.walk(k.x, k.z, nx, nz, k.y, S.r, S.tall)) { k.x = nx; k.z = nz; k.shove -= step; } else k.shove = 0;
  };
  // A burst among them (a cannon's ball): every enemy within `r` of it takes `damage` and is flung into the air,
  // `up` m/s, and away from it; one it breaks apart has its bones thrown up too.
  // `mine`: the visitor's own ball, whose kills and hits are theirs; any other's pays nothing (`credit`).
  const blast = (x, y, z, r, damage, up, mine = true) => {
    credit = mine;
    for (let i = 0; i < st.foes.length; i++) {
      const k = st.foes[i];
      if (k.dead >= 0) continue;
      const dx = k.x - x, dz = k.z - z, d = Math.hypot(dx, dz);
      if (d > r + k.S.r || Math.abs(k.y + k.D.hip - y) > r + 2) continue;
      const ox = d > 0.05 ? dx : Math.random() - 0.5, oz = d > 0.05 ? dz : Math.random() - 0.5;
      foeHurt(k, damage, ox, oz, 1.5, true);
      thrown(k, ox, oz, 5, 7);
      k.liftV = up * (0.8 + Math.random() * 0.4);
      if (k.dead >= 0 && k.bones) for (let j = 0; j < k.bones.length; j++) k.bones[j].vy += up * 0.7;
    }
    credit = true;
  };
  // A shooter's fire (a spec's `shot`): where the cannon on `k`'s shoulder ends, into `o`; whether a straight line
  // from it to the chest of `cave` is clear of the ground and of whatever stands in the air's way; the shot itself,
  // one of a fixed pool, flown straight in short steps so it never passes through anyone, hurting the visitor it
  // meets as a blow does (`foeHit`) and bursting in sparks on whatever else it meets.
  const SHOTS = 8, MUZZLE = { x: 0, y: 0, z: 0 };
  // The goblin's green fire's sparks.
  const GREEN_BITS = [["#3fd65a", 0.09], ["#9dff8a", 0.07], ["#e6ffd8", 0.05], ["#1f9e3a", 0.08]].map(([color, w]) => BL.models.box({ w, h: w, d: w, color, emissive: 1 }));
  const HAND_MUZZLE = { x: 0.35, y: 0.75, z: 0.5 };
  const muzzleOf = (k, o) => {
    // A staff's head: up its length from the grip, by where the rig last stood it (its node's `world`).
    if (k.S.shot && k.S.shot.green && k.sword) { const m = k.sword.world, t = k.D.tip; o.x = m[4] * t + m[12]; o.y = m[5] * t + m[13]; o.z = m[6] * t + m[14]; return; }
    const M = HAND_MUZZLE, sn = Math.sin(k.yaw), cs = Math.cos(k.yaw);
    o.x = k.x + sn * M.z + cs * M.x; o.y = k.y + k.D.hip + M.y; o.z = k.z + cs * M.z - sn * M.x;
  };
  const sighted = (k, cave) => {
    muzzleOf(k, MUZZLE);
    const p = cave.root.position, ty = p.y - cave.baseY + cave.traits.height * 0.55, dx = p.x - MUZZLE.x, dy = ty - MUZZLE.y, dz = p.z - MUZZLE.z, n = Math.max(1, Math.ceil(Math.hypot(dx, dy, dz) / 0.9));
    for (let i = 1; i < n; i++) {
      const x = MUZZLE.x + dx * i / n, y = MUZZLE.y + dy * i / n, z = MUZZLE.z + dz * i / n;
      if (env.ground(x, z, y) > y || env.air && !env.air(x, z, x, z, y)) return false;
    }
    return true;
  };
  const shots = () => {
    if (!st.shots) {
      st.shots = [];
      for (let i = 0; i < SHOTS; i++) {
        const n = createNode({ geometry: KM.fireball(), visible: false, sightHidden: true });
        addChild(env.root, n);
        st.shots.push({ n, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, gone: 0, trail: 0, live: false, by: null });
      }
    }
    return st.shots;
  };
  const shoot = (k, cave, aim = null) => {
    const F = k.S.shot, list = shots(), p = cave && cave.root.position;
    let b = list[0];
    for (let i = 0; i < list.length; i++) { if (!list[i].live) { b = list[i]; break; } if (list[i].gone > b.gone) b = list[i]; }
    muzzleOf(k, MUZZLE);
    // With nobody to aim at (a tame one's practice), straight out the way he faces and a little up.
    // Followed, at the point the Keep object aimed it (`aim`).
    const dx = aim ? aim.x - MUZZLE.x : p ? p.x - MUZZLE.x : Math.sin(k.yaw), dy = aim ? aim.y - MUZZLE.y : p ? p.y - cave.baseY + cave.traits.height * 0.55 - MUZZLE.y : 0.3, dz = aim ? aim.z - MUZZLE.z : p ? p.z - MUZZLE.z : Math.cos(k.yaw), l = Math.hypot(dx, dy, dz) || 1;
    b.green = !!F.green; b.n.geometry = b.green ? KM.greenFireball() : KM.fireball(); b.bits = b.green ? GREEN_BITS : BOLT_BITS;
    b.speed = F.speed || BOLT.speed;
    b.live = true; b.by = k; b.x = MUZZLE.x; b.y = MUZZLE.y; b.z = MUZZLE.z; b.vx = dx / l * b.speed; b.vy = dy / l * b.speed; b.vz = dz / l * b.speed; b.gone = 0; b.trail = 0;
    // It bursts as a fireball held drawn up does.
    b.burst = BOLT.level;
    b.n.visible = true; b.n.scale.x = b.n.scale.y = b.n.scale.z = BOLT.size; b.n.position.x = b.x; b.n.position.y = b.y; b.n.position.z = b.z;
    env.audio().fireball(b.x, b.y, b.z, BOLT.level);
    for (let i = 0; i < 6; i++) env.fx.spawnParticle(b.bits[i % b.bits.length], b.x, b.y, b.z, b.vx * 0.15 + (Math.random() - 0.5) * 3, b.vy * 0.15 + (Math.random() - 0.5) * 3, b.vz * 0.15 + (Math.random() - 0.5) * 3, 0.2 + Math.random() * 0.2, 6, 2, b.y - 3);
  };
  const shotsUpdate = (dt) => {
    if (!st.shots) return;
    const people = env.crew(), cave = people && people.player, p = cave ? cave.root.position : null;
    for (let i = 0; i < st.shots.length; i++) {
      const b = st.shots[i];
      if (!b.live) continue;
      const F = b.by.S.shot, steps = Math.max(1, Math.ceil(b.speed * dt / BOLT.step)), h = dt / steps;
      for (let sub = 0; sub < steps && b.live; sub++) {
        const ax = b.x, az = b.z;
        b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; b.gone += b.speed * h;
        if (p && !env.leaving() && !b.by.S.tame) {
          const feet = p.y - cave.baseY;
          if (Math.hypot(p.x - b.x, p.z - b.z) < (cave.bodyRadius || 0.4) + F.hit && b.y > feet - 0.15 && b.y < feet + cave.traits.height + 0.2) { boltBurst(b); foeHit(b.by, cave); break; }
        }
        if (b.gone > F.range || env.ground(b.x, b.z, b.y) > b.y || env.air && !env.air(ax, az, b.x, b.z, b.y)) { boltBurst(b); break; }
      }
      if (!b.live) continue;
      b.n.position.x = b.x; b.n.position.y = b.y; b.n.position.z = b.z;
      b.n.rotation.y += dt * 9; b.n.rotation.x += dt * 6;
      if ((b.trail -= dt) <= 0) {
        b.trail = BOLT.trail;
        env.fx.spawnParticle(b.bits[(Math.random() * b.bits.length) | 0], b.x, b.y, b.z, (Math.random() - 0.5) * 0.8, 0.4 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8, 0.25 + Math.random() * 0.2, 6, -1.2, b.y - 3);
      }
    }
  };
  // A wolf's grab (a spec's `grab`): whoever it took is stunned and held in its jaws, carried from side to side as it
  // shakes its head and bitten at each of `hits`; after `time` s it drops them and waits before it takes
  // anyone again. It ends at once if they are struck down, sit in something or the scene is being left.
  const grabStart = (k, cave) => {
    const people = env.crew();
    k.grabT = 0; k.grabHits = 0; k.grabWait = 0; k.v = 0; k.swing = -1;
    env.audio().growl(k.x, k.y + k.D.hip, k.z);
    if (people && people.stun) people.stun(cave, k.S.grab.time);
  };
  const grabStep = (k, dt, cave) => {
    const G = k.S.grab;
    k.grabT += dt; k.v = 0;
    if (!cave || env.leaving() || cave.camp.seat) { k.grabT = -1; return; }
    const p = cave.root.position, a = k.yaw + Math.sin(k.grabT * G.shake) * G.swing * Math.min(1, k.grabT / 0.2);
    p.x = k.x + Math.sin(a) * G.out; p.z = k.z + Math.cos(a) * G.out;
    cave.hop = G.lift + Math.abs(Math.cos(k.grabT * G.shake)) * 0.12; cave.hopV = 0; cave.leap.vx = cave.leap.vz = 0;
    while (k.grabHits < G.hits.length && k.grabT >= G.hits[k.grabHits]) {
      k.grabHits++;
      foeHit(k, cave, G.damage, false);
      if (health.value <= 0) { k.grabT = -1; return; }
    }
    if (k.grabT < G.time) return;
    k.grabT = -1; k.next = k.S.every[0] + Math.random() * (k.S.every[1] - k.S.every[0]); k.grace = Math.max(k.grace, 1.2);
  };
  // A patroller left alone (its post's `patrol`, keep-foes-sim.js's `patrolStep`): on to the next point of its
  // stretch once at this one (or held up), turning back at either end.
  const PATROL_SEEN = 160;
  const patrolStep = (k) => {
    const R = k.S.post.patrol, Q = k.pat;
    if (Math.hypot(k.x - Q.goX, k.z - Q.goZ) > 0.8 && k.stuck <= 0.8) return;
    Q.i += Q.dir;
    if (Q.i < 0 || Q.i >= R.length) { Q.dir = -Q.dir; Q.i += 2 * Q.dir; }
    Q.goX = R[Q.i][0]; Q.goZ = R[Q.i][1]; k.stuck = 0;
  };
  // A prowler left alone (a spec's `prowl`): it walks to a place within `roam` of its post, stops there `pause` s
  // doing one of its idle things (0 looking about, 1 sniffing the ground, 2 howling), then picks another; held up on
  // its way, or too long about it, it stops where it is.
  const prowl = (k, dt) => {
    const W = k.S.prowl, Q = k.quad;
    if (Q.pause > 0) {
      Q.pause -= dt; Q.idleT += dt;
      if (Q.pause > 0) return;
      const a = Math.random() * Math.PI * 2, r = W.roam * Math.sqrt(Math.random());
      Q.goX = k.S.post.x + Math.cos(a) * r; Q.goZ = k.S.post.z + Math.sin(a) * r; Q.walkT = 0;
    } else if ((Q.walkT += dt) > 14 || k.stuck > 0.8 || Math.hypot(k.x - Q.goX, k.z - Q.goZ) < 0.6) {
      const pick = Math.random();
      Q.pause = W.pause[0] + Math.random() * (W.pause[1] - W.pause[0]); Q.idle = pick < 0.5 ? 0 : pick < 0.86 ? 1 : 2; Q.idleT = 0; Q.goX = k.x; Q.goZ = k.z;
      if (Q.idle === 2) { Q.pause = Math.max(Q.pause, 3.4); env.audio().howl(k.x, k.y + k.D.hip, k.z); }
    }
  };
  // A four-legged rig's pose (`addQuad`). Its gait runs on its own cycle (`Q.gait`, 0 to 1 a stride, `GAIT.walk` m
  // long at a walk to `GAIT.run` at a run): each foot stands on the ground for `duty` of the cycle, carried back under
  // the body as it goes, then lifts and swings forward; at a walk the four fall one after another (left hind, left
  // fore, right hind, right fore), and toward a run the hind pair and then the fore pair fall nearly together, a
  // gallop, the body rocking and rising between them. Each leg's upper two lengths are solved to its foot from where
  // its joint rides on the pitched body (two bones in the leg's own plane, the elbow bent back and the stifle
  // forward), its last length tipped back as the foot pushes off. Standing it breathes, its tail sways, and its head
  // follows whoever it hunts or does its idle thing; stalking it goes low; a bite snaps the head forward with the jaw
  // wide; with someone in its jaws it stands and throws its head from side to side.
  const GAIT = { walk: 1.15, run: 2.3, duty: [0.66, 0.36], lift: [0.07, 0.2], offs: [[0, 0], [0.25, 0.5], [0.5, 0.12], [0.75, 0.62]], rest: [0.03, -0.08] };
  const quadPose = (k, dt, t, here, p) => {
    const S = k.S, Q = k.quad, D = Q.D, r = k.root, ease = Math.min(1, dt * 7);
    const run = clamp((k.v - S.walk) / (S.run - S.walk), 0, 1), moving = Math.min(1, k.v / (0.6 * Q.scale));
    Q.gait = (Q.gait + k.v * dt / ((GAIT.walk + (GAIT.run - GAIT.walk) * run) * Q.scale)) % 1;
    const g = Q.gait, duty = GAIT.duty[0] + (GAIT.duty[1] - GAIT.duty[0]) * run, reach = (GAIT.walk + (GAIT.run - GAIT.walk) * run) * duty * moving;
    const w = k.swing >= 0 ? k.swing : -1, snap = w >= 0 ? Math.sin(Math.PI * w) : 0;
    // With someone in its jaws: how far its head is thrown to one side, and its body after it.
    const held = k.grabT >= 0, shake = held ? Math.sin(k.grabT * S.grab.shake) * S.grab.swing * Math.min(1, k.grabT / 0.2) : 0;
    // Stalking: near whoever it hunts and not yet at a run, it goes low.
    Q.low += ((here && run < 0.3 ? 1 : 0) - Q.low) * Math.min(1, dt * 4);
    const bound = Math.sin(g * Math.PI * 2 + 0.6) * run * moving;
    const bodyY = D.hip + Math.sin(g * Math.PI * 4) * 0.012 * moving * (1 - run) + bound * 0.045 - run * 0.08 - Q.low * 0.07 + Math.sin(t * 1.8 + Q.neckY) * 0.004;
    const bodyZ = snap * 0.2;
    const pitch = Math.cos(g * Math.PI * 2 + 0.6) * 0.1 * run * moving + snap * 0.06 + (held ? 0.05 : 0);
    r.position.x = k.x; r.position.z = k.z; r.rotation.y = k.yaw;
    r.position.y += (k.y + k.lift - r.position.y) * Math.min(1, dt * 14);
    k.body.position.y = bodyY; k.body.position.z = bodyZ; k.body.rotation.x = pitch; k.body.rotation.y = Math.sin(g * Math.PI * 2) * 0.05 * moving * (1 - run) + shake * 0.22;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    for (let i = 0; i < 4; i++) {
      const leg = Q.legs[i], fore = leg.fore, len = leg.len, at = leg.at;
      // The joint, riding the pitched body.
      const jy = bodyY + at.y * cp - at.z * sp, jz = bodyZ + at.y * sp + at.z * cp;
      const ph = (g + GAIT.offs[i][0] + (GAIT.offs[i][1] - GAIT.offs[i][0]) * run) % 1;
      let fz, fy, toe;
      if (ph < duty) { const q = ph / duty; fz = (0.5 - q) * reach; fy = 0; toe = -0.12 + 0.75 * q * q; }
      else { const q = (ph - duty) / (1 - duty), sm = q * q * (3 - 2 * q); fz = (sm - 0.5) * reach; fy = (GAIT.lift[0] + (GAIT.lift[1] - GAIT.lift[0]) * run) * moving * Math.sin(Math.PI * q); toe = 0.63 - 0.75 * q + Math.sin(Math.PI * q) * 0.5; }
      const rest = fore ? 0.12 : 0.04;
      toe = rest + (toe - rest) * moving;
      fz += at.z + GAIT.rest[fore ? 0 : 1];
      // The wrist (or hock) the last length hangs from, and the two bones up to the joint.
      const wy = fy + len[2] * Math.cos(toe), wz = fz + len[2] * Math.sin(toe);
      const dy = wy - jy, dz = wz - jz, a = len[0], b = len[1], dist = clamp(Math.hypot(dy, dz), Math.abs(a - b) + 0.01, a + b - 0.002);
      const line = Math.atan2(-dz, -dy), bend = Math.acos(clamp((a * a + dist * dist - b * b) / (2 * a * dist), -1, 1)), up = line + (fore ? bend : -bend);
      const ey = jy - a * Math.cos(up), ez = jz - a * Math.sin(up), low = Math.atan2(-(wz - ez), -(wy - ey));
      leg.a.position.y = jy; leg.a.position.z = jz;
      leg.a.rotation.x = up; leg.b.rotation.x = low - up; leg.c.rotation.x = toe - low;
    }
    // Neck, head and jaw: what it is doing sets where they go, eased.
    let neckX = 0.22 * moving + 0.42 * run + 0.5 * Q.low, headX = -0.1 * moving - 0.25 * run - 0.3 * Q.low, jawX = 0.04 + Q.low * 0.12, look = 0;
    if (p && here) { look = Math.atan2(p.x - k.x, p.z - k.z) - k.yaw; look = clamp(Math.atan2(Math.sin(look), Math.cos(look)), -1.1, 1.1); }
    else if (k.v < 0.05 && Q.pause > 0) {
      const it = Q.idleT;
      if (Q.idle === 0) look = Math.sin(it * 0.9) * 0.8;
      else if (Q.idle === 1) { const down = Math.min(1, it / 0.6) * Math.min(1, Math.max(0, Q.pause) / 0.5); neckX = 1.05 * down; headX = 0.25 * down + Math.sin(it * 9) * 0.05 * down; look = Math.sin(it * 1.3) * 0.25; }
      else { const up2 = Math.min(1, it / 0.7) * Math.min(1, Math.max(0, Q.pause) / 0.6); neckX = -0.5 * up2; headX = -0.55 * up2; jawX = 0.32 * up2; }
    }
    if (w >= 0) { neckX = 0.35 + snap * 0.35; headX = -0.25; jawX = w < S.at ? 0.75 * Math.min(1, w / (S.at * 0.7)) : 0.75 * Math.max(0, 1 - (w - S.at) / 0.12); }
    if (held) { neckX = 0.3; headX = -0.12; jawX = 0.3; look = shake / 0.55 * 0.78; }
    const quick = w >= 0 || held ? 1 : ease;
    Q.neckX += (neckX - Q.neckX) * quick; Q.headX += (headX - Q.headX) * quick; Q.jawX += (jawX - Q.jawX) * (w >= 0 ? 1 : Math.min(1, dt * 10)); Q.neckY += (look - Q.neckY) * (held ? 1 : Math.min(1, dt * 5));
    Q.neck.rotation.x = Q.neckX - pitch * 0.5; Q.neck.rotation.y = Q.neckY * 0.55; Q.head.rotation.x = Q.headX; Q.head.rotation.y = Q.neckY * 0.45; Q.jaw.rotation.x = Q.jawX;
    // The tail: hanging and swaying, streaming out behind at a run, straight out in a lunge.
    const tailX = 0.8 + 0.55 * run + 0.25 * Q.low + (held ? 0.3 : 0);
    Q.tailX += (tailX - Q.tailX) * ease;
    Q.tail.rotation.x = Q.tailX - pitch + Math.sin(g * Math.PI * 2 + 1) * 0.08 * moving; Q.tail.rotation.z = Math.sin(t * 2.1 + Q.gait * 6.28) * (0.1 + 0.08 * moving);
    Q.tip.rotation.x = -0.12 + 0.25 * run + Math.sin(g * Math.PI * 2) * 0.1 * moving; Q.tip.rotation.z = Math.sin(t * 2.1 + Q.gait * 6.28 - 0.7) * 0.14;
  };
  // A goblin's small movements (a spec's `fidget`), laid over the pose: his weight shifting from foot to foot and his
  // chest breathing; his ears swaying as he walks, pricking up when he casts and twitching now and then, one or
  // both; his head looking about, tilting and nodding while nobody holds his eye; his free hand swinging loose and,
  // standing, now and then scratching his belly, lifting to his chin or resting on his belt; his staff rocking a
  // little in his grip. All of it eases, and all but the ears gives way as he walks or casts.
  const fidget = (k, dt, t, amp, run, sn) => {
    const F = k.fid, still = 1 - Math.min(1, amp * 2.2), cast = k.swing >= 0 ? 1 : 0, ease = Math.min(1, dt * 6);
    // Weight from foot to foot, and breath.
    const sway = Math.sin(t * 0.55 + F.sway) * still;
    k.body.rotation.z = sway * 0.035 + sn * amp * 0.04; k.body.position.x = sway * 0.03;
    const breath = Math.sin(t * 1.9 + F.sway);
    k.body.scale.y = 1 + breath * 0.012; k.head.position.y = k.D.neck + breath * 0.008;
    // The ears.
    if ((F.ear -= dt) <= 0) { F.ear = 1.5 + Math.random() * 4.5; F.earT = 0.32; F.earS = Math.random() < 0.4 ? 0 : Math.random() < 0.5 ? 1 : -1; }
    F.earT = Math.max(0, F.earT - dt);
    const tw = Math.sin(F.earT / 0.32 * Math.PI * 2) * (F.earT > 0 ? 0.22 : 0), flop = Math.abs(Math.cos(k.phase)) * amp * 0.22 - cast * 0.3 - run * 0.2, drift = Math.sin(t * 0.8 + F.sway) * 0.03;
    k.earL.rotation.z = -flop + drift + (F.earS >= 0 ? tw : 0); k.earR.rotation.z = flop - drift - (F.earS <= 0 ? tw : 0);
    k.earL.rotation.y = -run * 0.35 - cast * 0.12; k.earR.rotation.y = run * 0.35 + cast * 0.12;
    // Where his head wanders, and a tilt and a nod with it.
    if ((F.look -= dt) <= 0) { F.look = 1.8 + Math.random() * 3.6; F.lookY = Math.random() < 0.25 ? 0 : (Math.random() - 0.5) * 1.3; F.lookX = (Math.random() - 0.5) * 0.22; F.tilt = Math.random() < 0.3 ? (Math.random() - 0.5) * 0.3 : 0; }
    F.nod = (F.nod || 0) + (F.lookX * still - (F.nod || 0)) * ease * 0.5;
    k.head.rotation.z += ((F.tilt || 0) * still - sway * 0.03 - k.head.rotation.z) * ease * 0.5;
    // His free hand: standing, now and then one of three small things (0 a scratch at his belly, 1 a hand to his
    // chin, 2 a hand on his belt), eased in, held and eased out.
    if (F.actT < 0) { if (still > 0.9 && !cast && (F.act -= dt) <= 0) { F.actT = 0; F.kind = (Math.random() * 3) | 0; F.span = 2.2 + Math.random() * 1.6; } }
    else { F.actT += dt; if (F.actT > F.span || still < 0.5 || cast) { F.actT = -1; F.act = 4 + Math.random() * 7; } }
    const a = F.actT < 0 ? 0 : Math.min(1, F.actT / 0.45, (F.span - F.actT) / 0.45), want = a * a * (3 - 2 * a);
    F.hand += (want - F.hand) * Math.min(1, dt * 10);
    const h = F.hand, G = F.kind === 0 ? GOBLIN_ACTS[0] : F.kind === 1 ? GOBLIN_ACTS[1] : GOBLIN_ACTS[2], rub = F.kind === 0 ? Math.sin(t * 9) * 0.12 * h : F.kind === 1 ? Math.sin(t * 2.4) * 0.05 * h : 0;
    k.armL.rotation.x += (G[0] - k.armL.rotation.x) * h; k.foreL.rotation.x += (G[1] + rub - k.foreL.rotation.x) * h;
    k.armL.rotation.z = (0.07 + Math.sin(t * 1.1 + F.sway) * 0.02) * (1 - h) + G[2] * h; k.armR.rotation.z = -0.22 * (1 - cast) - 0.05;
    if (F.kind === 1) k.head.rotation.z += -0.12 * h * ease;
    // The staff rocks a little in his grip while he stands.
    // His staff arm is held out from his side, the staff upright beside his head, clear of his face.
    if (k.sword) k.sword.rotation.z = -k.armR.rotation.z;
    if (k.sword && !cast) k.sword.rotation.x += Math.sin(t * 0.7 + F.sway) * 0.035 * still;
    pixie(k, dt, cast);
    // Casting, his free hand comes up and out to balance the thrust.
    if (cast) { const w = k.swing, up = Math.min(1, w / 0.35), out = w < 0.4 ? 0 : Math.min(1, (w - 0.4) / 0.2), back = w < 0.75 ? 0 : (w - 0.75) / 0.25, g = (up * 0.6 + out * 0.4) * (1 - back); k.armL.rotation.x += (0.55 - k.armL.rotation.x) * g; k.foreL.rotation.x += (-0.5 - k.foreL.rotation.x) * g; k.armL.rotation.z = 0.07 + 0.4 * g; }
  };
  // Pixie dust off his staff's orb: tiny glowing motes of green, gold and white, `rate` a second (more as he casts),
  // drifting out and up and twinkling away, only while someone is within `near` m to see them.
  const PIXIE = { rate: 14, cast: 3, near: 70, out: 0.6, up: [0.25, 0.9], life: [0.8, 1.6] };
  const PIXIE_BITS = [["#9dff7a", 0.024], ["#e8ffb8", 0.018], ["#ffe27a", 0.02], ["#5cf07a", 0.026], ["#ffffff", 0.016]].map(([color, w]) => BL.models.box({ w, h: w, d: w, color, emissive: 1 }));
  const pixie = (k, dt, cast) => {
    const people = env.crew(), cave = people && people.player, p = cave && cave.root.position;
    if (!p || !k.sword || Math.hypot(p.x - k.x, p.z - k.z) > PIXIE.near) return;
    const F = k.fid;
    F.dust = (F.dust || 0) + dt * PIXIE.rate * (cast ? PIXIE.cast : 1);
    if (F.dust < 1) return;
    const m = k.sword.world, t = k.D.tip, x = m[4] * t + m[12], y = m[5] * t + m[13], z = m[6] * t + m[14];
    for (; F.dust >= 1; F.dust--) {
      const a = Math.random() * Math.PI * 2, r = 0.05 + Math.random() * 0.25, o = PIXIE.out * (0.3 + Math.random());
      env.fx.spawnParticle(PIXIE_BITS[(Math.random() * PIXIE_BITS.length) | 0], x + Math.cos(a) * r, y + (Math.random() - 0.5) * 0.3, z + Math.sin(a) * r, Math.cos(a) * o, PIXIE.up[0] + Math.random() * (PIXIE.up[1] - PIXIE.up[0]), Math.sin(a) * o, PIXIE.life[0] + Math.random() * (PIXIE.life[1] - PIXIE.life[0]), 4, -0.35, y - 4);
    }
  };
  // The free hand's three small things: the shoulder, the elbow and how far the arm is drawn across his front.
  const GOBLIN_ACTS = [[-0.35, -1.5, -0.3], [-0.75, -2.1, -0.38], [-0.05, -1.0, -0.2]];
  // The courtyard's goblin (a spec's `stroll`): he stands `stand` s, walks to somewhere within `roam` of his post that
  // he can stand on, and stands again; every `every` s, standing or walking, he stops and casts.
  const stroll = (k, dt) => {
    const W = k.S.stroll, R = k.roam;
    R.fire -= dt;
    if (k.swing >= 0) { R.goX = k.x; R.goZ = k.z; R.held = true; return; }
    if (R.held) { R.held = false; R.goX = R.toX === undefined ? k.x : R.toX; R.goZ = R.toZ === undefined ? k.z : R.toZ; }
    if (R.fire <= 0) { R.fire += W.every; k.swing = 0; return; }
    if (!R.walking) {
      if ((R.wait -= dt) > 0) return;
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2, r = W.roam * (0.35 + 0.65 * Math.random()), x = k.S.post.x + Math.sin(a) * r, z = k.S.post.z + Math.cos(a) * r;
        if (Math.hypot(x - k.x, z - k.z) < 3 || Math.abs(env.ground(x, z, k.y + 0.5) - k.y) > 0.3 || !env.walk(x, z, x, z, k.y, k.S.r + 0.4, k.S.tall)) continue;
        R.goX = R.toX = x; R.goZ = R.toZ = z; R.walking = true; R.walked = 0;
        return;
      }
      R.wait = 1;
    } else {
      R.walked += dt;
      if (Math.hypot(R.goX - k.x, R.goZ - k.z) < 0.6 || k.stuck > 0.8 || R.walked > 14) { R.walking = false; R.wait = W.stand; R.goX = R.toX = k.x; R.goZ = R.toZ = k.z; }
    }
  };
  // The enemies the Keep object runs for everyone (keep-foes-sim.js; the yard's alone carry a `share`), while it does.
  const shared = (k) => k.S.share !== undefined && link.live;
  // Where whoever a followed enemy hunts stands (its row's `whom`): the visitor, or another player as the room last put
  // them; null for nobody here.
  const FOLLOW_AT = { x: 0, y: 0, z: 0 };
  const followPoint = (k, cave) => {
    const id = k.whom;
    if (!id) return null;
    const me = BL.net.state.me;
    if (me && id === me.id) return cave ? cave.root.position : null;
    for (const rec of BL.net.remotes.values()) {
      if (rec.id !== id || !rec.body) continue;
      const at = ZM.offsetOf(rec.zone);
      FOLLOW_AT.x = rec.x + at.x; FOLLOW_AT.y = rec.y; FOLLOW_AT.z = rec.z + at.z;
      return FOLLOW_AT;
    }
    return null;
  };
  // A followed enemy brought to its row: where it is, eased there from what this page shows (on along its way by the
  // row's age), how it faces, how fast it goes, its health (but for a moment after this page's own blow, which the row
  // has yet to hear), whom it hunts, a swing it has begun or the next cut of a chain, a grab let go, and its fall or
  // return where its event went unheard.
  const followFoe = (k, dt, cave) => {
    const row = link.row(k.S.share);
    k.hpHeld = Math.max(0, (k.hpHeld || 0) - dt);
    if (!row) { if (k.S.from !== undefined && !k.gone && (k.dead < 0 || k.dead > RISEN.lie)) foeGone(k); k.v = 0; k.hunting = false; k.whom = 0; return; }
    const [, x, z, y, yaw, v, swing, cut, hp, dead, whom, flags] = row;
    if (k.gone) { if (dead < 0) foeRise(k, x, z, y, yaw); return; }
    if (dead >= 0) {
      // Its row can say it fell before its event does (`landEvent`): one with a fall of its own has it all the same.
      if (k.dead < 0 && (k.S.fall || k.S.topple) && dead < 1.5) { k.x = x; k.z = z; k.y = y; foeDie(k, false); }
      else if (k.dead < 0) { k.dead = dead; k.hp = 0; k.root.visible = false; if (k.bones) for (let i = 0; i < k.bones.length; i++) k.bones[i].n.visible = false; }
      return;
    }
    if (k.dead >= 0) { if (k.dead <= 1.5) return; if (k.S.from !== undefined && k.S.post.arena) { foeRise(k, x, z, y, yaw); return; } foeHome(k); }
    k.whom = whom; k.hunting = whom !== 0; k.v = v;
    // Struck by another player: its head goes back as if from before it.
    if (k.hpHeld <= 0 && hp < k.hp - 0.05 && k.hunting) snapHit(k, -Math.sin(k.yaw), -Math.cos(k.yaw), 1);
    if (k.hpHeld <= 0 || hp < k.hp) k.hp = hp;
    if (!(flags & 2) && k.grabT >= 0 && !k.grabMine) k.grabT = -1;
    const ahead = Math.min(0.3, link.age), tx = x + Math.sin(yaw) * v * ahead, tz = z + Math.cos(yaw) * v * ahead, e = Math.min(1, dt * 10);
    if (Math.abs(tx - k.x) > 6 || Math.abs(tz - k.z) > 6) { k.x = tx; k.z = tz; k.y = y; }
    else { k.x += (tx - k.x) * e; k.z += (tz - k.z) * e; k.y += (y - k.y) * e; }
    let gap = yaw - k.yaw; gap = Math.atan2(Math.sin(gap), Math.cos(gap)); k.yaw += gap * e;
    if (swing >= 0 && k.swing < 0 && swing < 0.5 && k.roarT < 0) { k.swing = Math.max(0, swing - 0.05); k.cut = cut; k.quakeT = -1; }
    else if (swing >= 0 && k.swing >= 0 && cut !== k.cut && k.S.combo) { k.cut = cut; k.swing = swing; }
  };
  // Its stride to a metre. The Frost Warden faster than his run (coming out into his arena) bounds, each step longer, so
  // that every one still lands as a thud of its own; the others' strides grow to `bound` times a walk's at a run.
  const strideOf = (k) => k.S.bound ? k.S.stride / (1 + (k.S.bound - 1) * clamp((k.v - k.S.walk) / (k.S.run - k.S.walk), 0, 1)) : k.S.quake && k.v > k.S.run ? k.S.stride * Math.sqrt(k.S.run / k.v) : k.S.stride;
  // What a followed enemy does this frame: its stride and a swing under way, landing on this
  // page's visitor if they stand before it as it comes down.
  const followSwing = (k, dt, cave) => {
    const S = k.S, p = cave ? cave.root.position : null;
    if (k.quakeT >= 0 && (k.quakeT += dt) > S.quake.wind + S.quake.hold + S.quake.lunge) k.quakeT = -1;
    if (k.roarT >= 0 && (k.roarT += dt) >= S.roar.time) k.roarT = -1;
    k.phase += k.v * dt * strideOf(k);
    if (k.swing < 0) return;
    const here = !!p && !env.leaving(), dx = here ? p.x - k.x : 0, dz = here ? p.z - k.z : 0;
    swingStep(k, dt, here, p, cave, dx, dz, Math.hypot(dx, dz), true);
  };
  // A land event from the Keep object (`[seq, kind, ...]`): one brought down (`die`, whose blow it was: that page has
  // its experience, its bananas and its count), one back at its post (`home`), a wolf's
  // grab (`grab`, whom it took: that page is held in its jaws), a far slam (`quake`), a roar (`roar`) and a shot (`shot`, the point it is aimed at).
  const landEvent = (e) => {
    const kind = e[1], k = st.foes.find((q) => q.S.share === e[2]);
    if (!k) return;
    const S = k.S, people = env.crew(), cave = people && people.player, me = BL.net.state.me;
    if (kind === "die") {
      if (me && e[3] === me.id) { if (S.level) progress.kill(S.level); dropBananas(k.x, k.y, k.z, S.bounty); if (env.killed) env.killed(k); }
      if (k.dead < 0) foeDie(k, e[4] === 1);
    } else if (kind === "home") foeHome(k);
    else if (k.dead >= 0) return;
    else if (kind === "quake" && S.quake) {
      // Rearing up; then, with where he stands and the way he faces, the mace landing.
      if (e.length < 8) { k.quakeT = 0; k.swing = -1; k.v = 0; FAR_SLAM.rear(k); return; }
      k.x = e[3]; k.z = e[4]; k.y = e[5]; k.yaw = e[6]; k.quakeT = S.quake.wind; k.v = 0;
      FAR_SLAM.land(k, e[7]);
    } else if (kind === "roar" && S.roar) foeRoar(k);
    else if (kind === "grab" && S.grab) {
      k.grabMine = !!me && e[3] === me.id && !!cave && !cave.camp.seat;
      if (k.grabMine) grabStart(k, cave);
      else { k.grabT = 0; k.grabHits = 0; k.v = 0; k.swing = -1; env.audio().growl(k.x, k.y + k.D.hip, k.z); }
    } else if (kind === "shot" && S.shot) {
      SHOT_AT.x = e[3]; SHOT_AT.y = e[4]; SHOT_AT.z = e[5];
      shoot(k, null, SHOT_AT);
    }
  };
  const SHOT_AT = { x: 0, y: 0, z: 0 };
  // A swing under way: its sound, its swooshes, a chain's spin, the smash or pulse as it strikes the ground, and the
  // blow landing on the visitor before it (or a shooter's fire); a chain goes on to its next cut. Following the Keep
  // object (`follow`), the blow lands on this page's visitor wherever they stand before it, and fire waits for its word.
  const swingStep = (k, dt, here, p, cave, dx, dz, d, follow) => {
    const S = k.S, D = k.D;
    const was = k.swing, C = S.combo ? S.combo.cuts[k.cut] : null, at = C ? C.at : S.at;
    k.swing += dt / (C ? C.swing : S.swing);
    if (was <= 0 && !S.shot && !S.quad && (!S.icy || S.steel)) env.audio().swish(k.x, k.y + D.hip * 1.8, k.z);
    // A chain's cut throws a white swoosh (an `icy` one's blue, and heard with it) out in its plane as it comes down (the sword below its top level); a
    // spin's goes round with it.
    if (C || S.slash) {
      const lead = C && C.spin ? 0.12 : at - 0.12;
      if (was < lead && k.swing >= lead) { swooshOut(k.fxCave, C || S.slash, S.reach * 0.9, S.icy && !S.steel ? ICE_FX : FX); if (S.icy && !S.steel) env.audio().spikedSwish(k.x, k.y + D.hip * 1.8, k.z, S.big); }
      if (C && C.spin) { const w = clamp((k.swing - 0.15) / 0.7, 0, 1), e = w * w * (3 - 2 * w); k.fxCave.comboSpin = C.spin * e; k.fxCave.comboStroke = w; k.hop = Math.sin(Math.PI * w) * C.hop; }
    }
    if (S.smash && (!C || C.smash) && was < S.smash.at && k.swing >= S.smash.at) foeSmash(k);
    if (S.pulse && was < S.pulse.at && k.swing >= S.pulse.at) foePulse(k);
    if (S.shot) { if (!follow && was < S.at && k.swing >= S.at && (here || S.tame)) shoot(k, S.tame ? null : cave); }
    else if (was < at && k.swing >= at && here && !k.struck) {
      let off = Math.atan2(dx, dz) - k.yaw; off = Math.atan2(Math.sin(off), Math.cos(off));
      if (d < S.reach && (C && C.all || Math.abs(off) < (C && C.arc || S.arc)) && Math.abs(p.y - cave.baseY - k.y) < S.tall) { k.struck = true; foeHit(k, cave); }
    }
    if (k.swing >= 1) {
      k.struck = false;
      // A chain goes straight on to its next cut, whether or not they stepped back; after its last, the wait.
      if (C) { k.hop = 0; k.fxCave.comboSpin = 0; k.fxCave.comboStroke = 0; }
      if (C && k.cut < S.combo.cuts.length - 1) { k.cut++; k.swing = 0; }
      else { k.swing = -1; k.next = (S.every[0] + Math.random() * (S.every[1] - S.every[0])) * (k.rest || 1); }
    }
  };
  // How long one that waited lies once it has fallen, s, how far off the visitor leaves it behind (and shakes off any that
  // is `tireless`).
  const RISEN = { lie: 5.5, far: 160 };
  const foeUpdate = (k, dt, elapsed) => {
    const S = k.S, D = k.D, people = env.crew(), cave = people && people.player, p = cave ? cave.root.position : null, big = D.hip / 0.78;
    // One the Keep object runs follows its row (`followFoe`) and does none of its own thinking below.
    const follow = shared(k);
    if (follow) followFoe(k, dt, cave); else shoved(k, dt);
    // One not yet called, and one left far behind by the only page that runs it.
    if (!follow && S.from !== undefined && k.dead < 0 && p && Math.hypot(p.x - k.x, p.z - k.z) > RISEN.far) foeGone(k);
    // A `tireless` first one led off and then left is back at its post.
    if (!follow && S.tireless && S.from === undefined && k.dead < 0 && p && Math.hypot(p.x - k.x, p.z - k.z) > RISEN.far && Math.hypot(k.x - S.post.x, k.z - S.post.z) > 1) foeHome(k);
    if (k.gone) return;
    // Flung into the air (`blast`), it comes down again.
    if (k.liftV !== 0 || k.lift > 0) { k.liftV -= 22 * dt; k.lift += k.liftV * dt; if (k.lift <= 0) { k.lift = 0; k.liftV = 0; if (k.falling) foeLand(k); } }
    if (k.firm > 0) k.firm -= dt;
    if (k.flash > 0) { k.flash = Math.max(0, k.flash - dt); redden(k.root, 0.8 * k.flash / FLASH); }
    // Fallen: it topples back and sinks away, and comes back at its post.
    if (k.dead >= 0) {
      k.grabT = -1;
      const was = k.dead;
      k.dead += dt;
      if (!follow && S.keeps !== undefined && was < FOES_SIM.WAVE.after && k.dead >= FOES_SIM.WAVE.after) callUp(S.keeps);
      if (k.ash) ashUpdate(k);
      else if (k.bones) {
        // The pile lies a moment, then sinks into the earth and is gone.
        bonesUpdate(k, dt);
        const sink = Math.max(0, k.dead - BONES_LIE);
        if (sink > 0) for (let i = 0; i < k.bones.length; i++) { const b = k.bones[i]; if (!b.n.visible) continue; b.n.position.y = b.ground - sink * sink * 0.35 * (S.fall ? S.fall.size : 1); if (sink > BONES_SINK) b.n.visible = false; }
      } else if (!S.fall) {
        k.root.position.x = k.x; k.root.position.z = k.z;
        const fall = Math.min(1, k.dead / 0.7), sink = Math.max(0, k.dead - 1.6);
        // Its body hits the ground as it finishes toppling.
        if (fall >= 1 && !k.landed) { k.landed = true; env.audio().ogreFall(k.x, k.y + 0.5, k.z); }
        // A wolf falls on its side; the rest topple back.
        if (S.quad) k.root.rotation.z = fall * fall * 1.5; else k.root.rotation.x = -fall * fall * 1.45;
        k.root.position.y = k.y + k.lift + (S.topple ? S.topple * S.big * fall * fall : 0) - sink * 0.9 * big;
        k.root.visible = sink < 1.6;
      }
      if (follow) return;
      if (S.from !== undefined) { if (k.dead > RISEN.lie) foeGone(k); }
      else if (k.dead > S.respawn && !kept(k, p)) foeHome(k);
      return;
    }
    if (k.grabT >= 0 && (k.frozen > 0 || k.held > 0)) k.grabT = -1;
    // Held where it stands by this page's spell: the object is told, so it stands there for everyone.
    if (follow && (k.frozen > 0 || k.held > 0) && (k.holdSent -= dt) <= 0) { k.holdSent = 0.4; link.hit({ f: S.share, n: 0, hold: 0.6, mine: true }); }
    // Struck by the frost blade's lightning: it stands where it is, in the pose it was struck in, glowing white.
    if (k.frozen > 0) {
      k.frozen -= dt; k.v = 0; k.swing = -1;
      redden(k.root, k.frozen > 0 ? 1 : 0);
      if (k.frozen > 0) return;
      k.flash = 0;
    }
    // Held by the wand's rain: where it stands, doing nothing.
    if (k.held > 0) { k.held -= dt; k.v = 0; k.swing = -1; return; }
    if (S.icy && !S.spiked) icyLife(k, dt, p);
    if (k.stagger > 0) { k.stagger -= dt; k.v = 0; }
    // A wolf with someone in its jaws stands and shakes them; nothing else until it lets go.
    if (k.grabT >= 0) {
      // Following, it shakes whoever it took on their page alone; on any other it only shakes its head.
      if (!follow || k.grabMine) grabStep(k, dt, cave); else if ((k.grabT += dt) >= S.grab.time) k.grabT = -1;
      k.hunting = true; quadPose(k, dt, elapsed, true, follow ? followPoint(k, cave) : p); return;
    }
    // Roaring, he does nothing else.
    if (!follow && k.roarT >= 0) { if ((k.roarT += dt) >= S.roar.time) k.roarT = -1; k.v = 0; spikedPose(k, dt, elapsed, k.hunting, p); return; }
    if (follow) {
      followSwing(k, dt, cave);
      const at = followPoint(k, cave);
      if (S.quad) quadPose(k, dt, elapsed, k.hunting && !!at, at); else if (S.ooga) oogaPose(k, dt, elapsed); else if (S.spiked) spikedPose(k, dt, elapsed, k.hunting && !!at, at); else bipedPose(k, dt, elapsed, k.hunting && !!at, at);
      return;
    }

    // Whom it walks to: the visitor while they are on the islet or its dock, else its post.
    k.grace = Math.max(0, k.grace - dt);
    const here = !S.tame && !!p && k.grace <= 0 && !env.leaving() && env.chase(k, p, p.y - cave.baseY);
    // One whose post says `eager` strikes as soon as it comes within reach of
    // whoever it has just taken after.
    if (here && !k.hunting && S.post && S.post.eager) k.next = 0;
    k.hunting = here;
    // One that keeps a far post (`lazy`), standing at it with nobody near, does nothing at all.
    if (!here && S.lazy && k.v === 0 && k.swing < 0 && k.flash === 0 && Math.hypot(k.x - S.post.x, k.z - S.post.z) < 0.6) return;
    // A prowler with nobody to follow and nobody near enough to see it stands as it is.
    if (!here && S.prowl && (!p || Math.hypot(p.x - k.x, p.z - k.z) > S.prowl.sleep)) { k.v = 0; return; }
    if (S.prowl && !here) prowl(k, dt);
    if (S.stroll) stroll(k, dt);
    // A patroller with nobody to follow walks its stretch while the visitor is within `PATROL_SEEN`, else stands.
    if (!here && k.pat) { if (!p || Math.hypot(p.x - k.x, p.z - k.z) > PATROL_SEEN) { k.v = 0; return; } patrolStep(k); }
    const home = S.prowl ? k.quad : S.stroll ? k.roam : k.pat || null;
    const tx = here ? p.x : home ? home.goX : S.post.x, tz = here ? p.z : home ? home.goZ : S.post.z, dx = tx - k.x, dz = tz - k.z, d = Math.hypot(dx, dz);
    if (S.quake && FOES_SIM.quakeStep(k, dt, here, p, here ? p.y - cave.baseY : 0, d, FAR_SLAM)) { k.phase += k.v * dt * S.stride; spikedPose(k, dt, elapsed, here, p); return; }
    const near = S.shot && k.blind ? S.shot.close : S.near;
    const want = k.stagger > 0 ? 0 : here && S.sprint ? (d > near ? (S.grab ? Math.min(S.run, (d - near) * 3 + 1.2) : S.run * (k.entry >= 0 ? S.quake.comes : 1)) : 0) : here ? (d > S.far ? S.run : d > near ? Math.min(S.walk, (d - near) * 3 + 0.9) : 0) : d > 0.5 ? S.walk : 0;
    k.v += clamp(want - k.v, -S.accel * dt, S.accel * dt);
    // The way it heads: straight at its target on the islet's top, but down on the dock and the path up from it, and
    // to or from them, along their middle (`lane`), so it never steps off the dock's side onto the sand below it.
    WAY.x = tx; WAY.z = tz;
    if (env.route) env.route(k, tx, tz, WAY);
    const aim = !here && d <= 0.5 ? (home ? k.yaw : S.post.yaw) : Math.atan2(WAY.x - k.x, WAY.z - k.z);
    if (d > 0.3 || !here) { let gap = aim - k.yaw; gap = Math.atan2(Math.sin(gap), Math.cos(gap)); k.yaw += clamp(gap, -S.turn * dt, S.turn * dt); }
    if (k.v > 0.01) {
      const sx = Math.sin(k.yaw) * k.v * dt, sz = Math.cos(k.yaw) * k.v * dt;
      // Held up a moment (a ledge it came off, a bank too high), it scrambles: up a ledge twice a step's height.
      const lift = k.stuck > 0.6 ? env.step : 0;
      if (env.walk(k.x, k.z, k.x + sx, k.z + sz, k.y + lift, S.r, S.tall)) { k.x += sx; k.z += sz; k.stuck = 0; }
      else if (env.walk(k.x, k.z, k.x + sx, k.z, k.y + lift, S.r, S.tall)) { k.x += sx; k.stuck += dt * 0.5; }
      else if (env.walk(k.x, k.z, k.x, k.z + sz, k.y + lift, S.r, S.tall)) { k.z += sz; k.stuck += dt * 0.5; }
      else { k.v = 0; k.stuck += dt; }
      k.y = env.ground(k.x, k.z, k.y + 0.3 + lift);
    } else k.stuck = 0;
    k.phase += k.v * dt * strideOf(k);
    // Within reach it swings, and the blow lands as the weapon comes forward if they are still there before it. A
    // skeleton (`ready`) counts its wait down as it runs after them too, so it swings as it reaches them.
    if (k.swing >= 0) {
      swingStep(k, dt, here, p, cave, dx, dz, d, false);
    } else if (S.grab && (k.next > 0 || !(here && d < S.reach - 0.3))) { k.next = Math.max(0, k.next - dt); k.grabWait = 0; }
    else if (here && k.stagger <= 0 && d < S.reach - 0.3) {
      k.next -= dt;
      if (k.next <= 0) {
        if (S.grab) {
          // A wolf takes them only square on, on their feet and able to be struck; else it looks again in a moment.
          let off = Math.atan2(dx, dz) - k.yaw; off = Math.atan2(Math.sin(off), Math.cos(off));
          if (d < S.grab.reach && Math.abs(off) < S.grab.arc && !cave.camp.seat && !cave.health.stunned && !health.warded) { if ((k.grabWait += dt) >= S.grab.wait) grabStart(k, cave); } else k.grabWait = 0;
          k.next = 0;
        } else if (!S.shot) { k.swing = 0; if (S.combo) k.cut = 0; }
        else {
          // A shooter fires only square on to whoever he follows and with a clear line to them; without one he
          // looks again in a moment and meanwhile comes on.
          let off = Math.atan2(dx, dz) - k.yaw; off = Math.atan2(Math.sin(off), Math.cos(off));
          if (Math.abs(off) < S.arc) { k.blind = !sighted(k, cave); if (k.blind) k.next = 0.4; else k.swing = 0; }
        }
      }
    } else if (S.ready && here) k.next = Math.max(0, k.next - dt);
    else if (S.shot) k.blind = false;
    if (S.quad) { quadPose(k, dt, elapsed, here, p); return; }
    if (S.ooga) { oogaPose(k, dt, elapsed); return; }
    if (S.spiked) { spikedPose(k, dt, elapsed, here, p); return; }
    bipedPose(k, dt, elapsed, here, p);
  };
  // An Ooga's pose (`S.ooga`), as another player's Ooga is posed (remote-players.js `pose`, `remoteArms`): the crew's
  // stride at the pace it goes, a walk's at its walk and a sprint's at its run, and its sword carried in its hand; in a cut the crew's own swing of that step of a level 2 sword, played from how
  // far the cut has got, the body's twist and the spin turning its parts as the crew turns them. At a run it runs as
  // a person does (`OOGA_RUN`): its arms pump against its legs with the free elbow folded, and its body rises
  // between footfalls, both feet off the ground, and is down again as each foot takes its weight. Its sword is put in
  // its hand the first time the crew is there to do it. Further than `OOGA_FAR` from the visitor (the Keep object's
  // own reach, keep-foes-sim.js `AWAKE`) it keeps the pose it has, where it stands.
  const OOGA_STAND = 0.3, OOGA_FAR = 160;
  const oogaPose = (k, dt, elapsed) => {
    const cave = k.cave, w = cave.weapon, parts = cave.parts, people = env.crew(), r = k.root, S = k.S, R = OOGA_RUN;
    if (!k.armed && people) { people.setClub(cave, armSpec("sword", 2, cave.traits.height)); cave.keepArm = "sword:2"; cave.keepSkin = skinAt("sword", 2); cave.keepLevel = 2; k.armed = true; }
    r.position.x = k.x; r.position.z = k.z; r.position.y += (k.y + k.lift + (k.swing >= 0 && k.hop || 0) - r.position.y) * Math.min(1, dt * 14); r.rotation.y = k.yaw;
    const me = people && people.player && people.player.root.position;
    if (k.armed && me && (Math.abs(me.x - k.x) > OOGA_FAR || Math.abs(me.z - k.z) > OOGA_FAR)) return;
    const moving = k.v > OOGA_STAND, run = moving ? clamp((k.v - S.walk) / (S.run - S.walk), 0, 1) : 0;
    if (moving) { k.phase += k.v * dt * R.stride; BL.crew.poseGait(cave, BL.crew.GAIT.walk, k.phase, run); }
    else { k.phase = 0; BL.crew.poseGait(cave, BL.crew.GAIT.stand); }
    const step = Math.sin(k.phase);
    if (moving) {
      // Both feet are off the ground about each footfall (crew.js `strideLeg`'s sprint), a quarter of a stride either side.
      const air = Math.max(0, -Math.cos(2 * k.phase)), centre = -0.2 + (R.back + 0.2) * run, arc = step * (0.3 + (R.swing - 0.3) * run);
      cave.root.position.y = k.baseY + k.bounce * run * air * air;
      parts.armR.rotation.x = centre - arc * (1 + (R.sword - 1) * run); parts.armL.rotation.x = centre + arc;
    } else cave.root.position.y = k.baseY;
    // The free arm's bend, which the crew gives an empty hand's arm as it poses what the Ooga holds.
    k.fold += ((moving ? k.hang + (R.fold - k.hang) * run : k.hang) - k.fold) * Math.min(1, dt * R.ease);
    cave.elbow.relaxed = k.fold - R.pump * run * step;
    if (k.armed) {
      const C = k.swing >= 0 ? S.combo.cuts[k.cut] : null;
      w.primaryEquipped = true; w.meleeHeld = false; w.meleeHeldTime = 0; w.meleeCharge = 0;
      if (C) { cave.clubSwing = "combo"; w.comboStep = k.cut; w.meleeStrikeTime = C.swing - OOGA_RECOVER; w.meleeTime = Math.max(1e-4, C.swing * (1 - k.swing)); }
      // Between cuts it carries its sword as a player's Ooga does after a chain, the body square again.
      else if (w.meleeTime) { w.meleeTime = 0; cave.clubSwing = cave.placeClub.swing; }
      BL.crew.poseEquipment(cave, true, elapsed);
      if (parts.loin && parts.loin.studyWrap) BL.oogaRig.drape(cave, dt);
    }
    const twist = cave.comboTwist || 0, turn = twist + (cave.comboSpin || 0);
    for (let i = 0; i < cave.root.children.length; i++) { const part = cave.root.children[i]; part.poseYaw = part === parts.head ? twist * 1.25 : turn; }
  };
  // A Spiked Skeleton's: stood where he is, and posed by his own rig (`S.rig`), as fine as he is near, his head on whom he
  // follows, each foot heard as it comes down and dust rising off him. Further than `OOGA_FAR` from the visitor he keeps
  // the pose he has, as the Oogas do.
  // A Draugr within `S.gape.near` m of whoever he hunts opens his mouth, his eyes flaring (`k.scare`, 0 to 1, which his
  // rig poses), until they are `far` off. He makes no sound.
  const scareStep = (k, dt, d) => {
    const W = k.S.gape;
    k.scaring = d < (k.scaring ? W.far : W.near);
    k.scare = clamp(k.scare + dt / (k.scaring ? W.open : -W.shut), 0, 1);
  };
  const spikedPose = (k, dt, elapsed, here, p) => {
    const S = k.S, r = k.root, people = env.crew(), me = people && people.player && people.player.root.position;
    r.position.x = k.x; r.position.z = k.z; if (k.falling) r.position.y = k.y + k.lift; else r.position.y += (k.y + k.lift - r.position.y) * Math.min(1, dt * 14); r.rotation.y = k.yaw;
    if (me && (Math.abs(me.x - k.x) > OOGA_FAR || Math.abs(me.z - k.z) > OOGA_FAR)) return;
    if (S.rig.detail && me) S.rig.detail(k, env.renderer.kind === "canvas2d" ? Infinity : Math.hypot(me.x - k.x, me.z - k.z) / S.big);
    let look = 0;
    if (here && p) { look = Math.atan2(p.x - k.x, p.z - k.z) - k.yaw; look = Math.atan2(Math.sin(look), Math.cos(look)); }
    if (S.gape) scareStep(k, dt, here && p ? Math.hypot(p.x - k.x, p.z - k.z) : Infinity);
    if (k.rock > 0) k.rock -= dt;
    if (S.rig.pose(k, dt, elapsed, here, look, Math.sin(clamp((S.steady ? k.rock || 0 : k.stagger) / KNOCK.reel, 0, 1) * Math.PI))) { if (S.stomp && k.v > (S.walk + S.run) / 2) env.audio().smash(k.x, k.y, k.z, S.stomp, 0); else env.audio().spikedStep(k.x, k.y, k.z, S.tread || S.big, clamp((k.v - S.walk) / (S.run - S.walk), 0, 1), S.carry); }
    if (snapStep(k, dt)) math.quat.multiply(k.head.quaternion, math.quat.fromEuler(SNAP_Q, k.snapX, 0, k.snapZ), k.head.quaternion);
    if (S.dust && me && !k.safe && Math.hypot(me.x - k.x, me.z - k.z) < S.dust.near) spikedDust(k, dt);
  };
  // The ring of light on the ground under the Skull Ogre (keep-ring.js) and the dust off it, standing or fallen.
  const ringLay = (k, dt, elapsed) => {
    const people = env.crew(), me = people && people.player && people.player.root.position;
    const up = k.dead >= 0 || k.lift > 0.06, eye = env.camera.position;
    BL.keepRing.step(k.ring, dt, k.x, k.y, k.z, me ? Math.hypot(me.x - k.x, me.z - k.z) : 0, up, env.ground);
    rises(k.rising, env.camera, k.x, k.y, k.z, k.ring.r * 0.95, Math.hypot(eye.x - k.x, eye.z - k.z) < RISING.ogre.near, elapsed, !up);
  };
  // The blue and white dust off one, the dice's own (`DICE_DUST`): from anywhere on his body, rising.
  const spikedDust = (k, dt) => {
    const S = k.S, H = k.D.height;
    k.dust = Math.min(3, k.dust + dt * S.dust.rate);
    for (; k.dust >= 1; k.dust--) {
      const a = Math.random() * Math.PI * 2, out = Math.sqrt(Math.random()) * S.r * 0.9;
      const q = env.fx.spawnParticle(SPIKED_BITS[S.spiked || "small"][(Math.random() * 5) | 0], k.x + Math.cos(a) * out, k.y + H * (0.15 + Math.random() * 0.85), k.z + Math.sin(a) * out, (Math.random() - 0.5) * 0.3, (0.7 + Math.random() * 0.9) * (0.5 + 0.5 * S.big), (Math.random() - 0.5) * 0.3, 1.1 + Math.random() * 1.1, 3, -0.35, -100);
      if (!q) return;
    }
  };
  // Outpost's (`outposted`) with the visitor near: that dust, and each foot heard as its stride brings it down.
  const icyLife = (k, dt, me) => {
    const S = k.S, foot = Math.floor(k.phase / Math.PI + 0.5), near = !!me && Math.hypot(me.x - k.x, me.z - k.z) < S.dust.near;
    if (near && foot !== k.foot && k.v > S.walk * 0.5) env.audio().spikedStep(k.x, k.y, k.z, S.big, clamp((k.v - S.walk) / (S.run - S.walk), 0, 1));
    k.foot = foot;
    if (near) spikedDust(k, dt);
  };
  // A two-legged enemy's pose, from where it stands, what it does and whom it follows (`here`, at `p`).
  const bipedPose = (k, dt, elapsed, here, p) => {
    const S = k.S, D = k.D, big = D.hip / 0.78;
    // The pose. Legs swing with the stride and bend behind, the body leans into a run and turns a little against the
    // legs, and both arms pump against them, each opposite its own leg, elbows bent the more the faster it goes.
    const run = clamp((k.v - S.walk) / (S.run - S.walk), 0, 1), amp = Math.min(1, k.v / 1.6) * (0.55 + 0.4 * run), sn = Math.sin(k.phase), cs = Math.cos(k.phase), t = elapsed;
    const r = k.root;
    r.position.x = k.x; r.position.z = k.z; r.position.y += (k.y + k.lift + (k.swing >= 0 && k.hop || 0) + Math.abs(cs) * 0.035 * big * amp - r.position.y) * Math.min(1, dt * 14); r.rotation.y = k.yaw + (k.swing >= 0 && k.fxCave ? k.fxCave.comboSpin : 0);
    // A turn about x swings what hangs down backward and tips what stands up forward.
    k.legs[0].rotation.x = sn * amp; k.legs[1].rotation.x = -sn * amp;
    k.knees[0].rotation.x = Math.max(0, cs) * amp * 1.5; k.knees[1].rotation.x = Math.max(0, -cs) * amp * 1.5;
    // Reeling from a blow, it rocks back and comes upright again.
    const reel = Math.sin(Math.min(1, Math.max(0, k.stagger) / KNOCK.reel) * Math.PI) * KNOCK.lean;
    k.body.rotation.x = run * 0.24 + Math.sin(t * 1.7) * 0.012 - reel; k.body.position.y = D.hip + Math.sin(t * 1.7) * 0.006 * big;
    const pump = amp * (0.45 + 0.6 * run);
    k.armL.rotation.x = sn * pump; k.foreL.rotation.x = -(0.2 + run * 1.15 + Math.max(0, -sn) * amp * 0.45);
    // The weapon arm: standing, the fist before the right hip and the weapon upright; in a swing the arm is pulled back
    // behind the shoulder with the weapon tipped back, then both come forward at whoever stands before it, and back.
    const CC = S.combo && k.swing >= 0 ? S.combo.cuts[k.cut] : null, H = S.hold, R = CC ? CC.raised : S.raised, K = CC ? CC.struck : S.struck;
    let shoulder = H[0] * (1 - 0.6 * run) - sn * pump * 0.8, elbow = H[1] - Math.max(0, sn) * amp * 0.3, blade = H[2] - run * 0.25, twist = sn * amp * 0.12;
    if (k.swing >= 0) {
      const w = k.swing, up = w < 0.4 ? w / 0.4 : 1, lift = up * up * (3 - 2 * up), down = w < 0.4 ? 0 : Math.min(1, (w - 0.4) / 0.16), fall = down * down, back = w < 0.72 ? 0 : (w - 0.72) / 0.28, home = back * back * (3 - 2 * back);
      const s0 = shoulder, e0 = elbow, b0 = blade;
      shoulder += (R[0] - s0) * lift + (K[0] - R[0]) * fall + (s0 - K[0]) * home;
      elbow += (R[1] - e0) * lift + (K[1] - R[1]) * fall + (e0 - K[1]) * home;
      blade += (R[2] - b0) * lift + (K[2] - R[2]) * fall + (b0 - K[2]) * home;
      twist += (-0.5 * lift + 0.95 * fall) * (1 - home) * (CC ? CC.twist : 1);
    }
    k.armR.rotation.x = shoulder; k.foreR.rotation.x = elbow; k.body.rotation.y = twist;
    // Two-handed (a spec's `both`): the other arm with the weapon arm, both drawn in so the fists meet on the grip.
    if (k.sword) k.sword.rotation.x = blade - (k.body.rotation.x + shoulder + elbow);
    // A shooter stands square to whoever he fires at, rocked back by it.
    if (S.shot) {
      const w = k.swing, kick = w < S.at ? 0 : Math.max(0, 1 - (w - S.at) / 0.3);
      k.body.rotation.y = sn * amp * 0.12; k.body.rotation.x -= kick * kick * 0.16 - (w >= 0 && w < S.at ? w / S.at * 0.05 : 0);
    }
    if (k.cape) k.cape.rotation.x = 0.1 + run * 0.55 + amp * 0.15 + Math.sin(t * 2.1) * 0.05;
    if (k.fid) fidget(k, dt, t, amp, run, sn);
    // Its head turns to whoever it follows while it stands.
    let look = 0;
    if (p && here) { look = Math.atan2(p.x - k.x, p.z - k.z) - k.yaw - twist; look = clamp(Math.atan2(Math.sin(look), Math.cos(look)), -1, 1); }
    if (k.fid && !here) look = k.fid.lookY * (1 - Math.min(1, amp * 2));
    k.head.rotation.y += (look - k.head.rotation.y) * Math.min(1, dt * (k.fid ? 3 : 5)); k.head.rotation.x = Math.sin(t * 0.9) * 0.03 - run * 0.15 + (k.fid ? k.fid.nod : 0);
    if (snaps(S)) { const was = k.snapZ; snapStep(k, dt); k.head.rotation.x += k.snapX; k.head.rotation.z += k.snapZ - was; }
  };
  buildDrops();
  // A loadup under way (the wand's or maul's first strike held drawn up), and the way to cut it short without
  // letting it go.
  const cancelLoad = () => {
    const people = env.crew(), me = people && people.player;
    if (!own.loadup || !me) return false;
    own.loadup = false;
    // Never let go: no pulse, rain or ball for having been drawn up.
    own.heldFor = 0;
    people.releaseSwing(me, true);
    return true;
  };
  return { add, update, swung, cast, spell, land: landEvent, darken, undarken, drawFlights, levelBeams, dieBeams, burnOther, liftOther, get loading() { return own.loadup; }, cancelLoad, get strikes() { return own.strikes; }, get bolts() { return st.bolts; }, get rain() { return own.rain; },
    // The ground shaken from outside (the volcano), `amp` of a slam's; and a blow from something that is no enemy
    // (`k`: `{ S: { blow, name } }`), with everything a blow does.
    echo: echoAttack,
    rumble: (amp) => { st.quake = SLAM.settle; st.quakeAmp = amp; }, strike: (k, cave, damage) => foeHit(k, cave, damage, false), gloom: (v) => { st.gloom = v; }, blast, homeAll: () => { for (let i = 0; i < st.foes.length; i++) if (st.foes[i].dead < 0) foeHome(st.foes[i]); }, get foes() { return st.foes; }, stand: foeHome, drop: foeDrop, gone: foeGone, roar: foeRoar, fell: (k) => foeDie(k, false), get tame() { return st.tame; }, hurt: (k) => foeHurt(k, 1, 0, 1), settleFlights, pay: dropBananas, get swooshes() { return st.swooshes; }, get smoke() { return st.smoke; }, get beam() { return st.beam; }, get pulses() { return st.pulses; }, shake, unshake, get quake() { return st.quake; }, get flights() { return st.flights; } };
  };
  BL.keepFoes = { LIGHTNING, create: foeWorld, LEVELS: FOE_LEVELS, KINDS: FOE_KINDS, tip: foeTip, SKEL, BLUE_SKEL, WOLF, GOBLIN, WRAITH, ICE_WRAITH, BLUE_OOGA, SPIKED_SMALL, SHARED: SHARED_SPEC };

  // The lanterns under the keep's balconies, three times a lantern's size on their chains, each hung from a pivot
  // under the deck's edge and swinging slowly about it (`swing`); `light(x, y, z, glass)` lights each where it hangs.
  const BIG_LANTERN = 3;
  const lanterns = {
    hang(parent, list, light, hidden) {
      const hang = KM.hangLantern();
      L.HUNG.forEach(([x, y, z], i) => {
        const pivot = createNode({ position: { x, y, z }, scale: { x: BIG_LANTERN, y: BIG_LANTERN, z: BIG_LANTERN } }), node = createNode({ position: { x: 0, y: -HANG, z: 0 }, geometry: hang.frame, sightHidden: hidden });
        const glass = createNode({ geometry: hang.glass, sightHidden: true });
        glass.glow = 1;
        addChild(node, glass, createNode({ geometry: KM.hangChain(), position: { x: 0, y: HANG / 2, z: 0 }, sightHidden: hidden }));
        addChild(pivot, node); addChild(parent, pivot);
        pivot.phase = i * 1.37;
        list.push(pivot);
        light(x, y - BIG_LANTERN * (HANG - hang.light.y), z, glass);
      });
    },
    swing(list, t) { for (let i = 0; i < list.length; i++) { const n = list[i]; n.rotation.z = Math.sin(t * 0.8 + n.phase) * 0.14; n.rotation.x = Math.sin(t * 0.55 + n.phase * 1.7) * 0.09; } }
  };
  BL.keepLanterns = lanterns;
  // The flag on the tip of the keep's great spire (keep-models.js `spireFlag`), the only one flown: a ripple runs out
  // along it to its fly (`stir`). `plant(keep, shift, list)`: under `keep`, `shift` along z (the halls stand the yard's
  // castle so from their rooftop). Its pole is sunk `FLAG_TIP` into the spire's point, measured off the castle's own mesh.
  const FLAG_WIND = 0.6, FLAG_TIP = 0.7;
  const flags = {
    plant(keep, shift, list) {
      const F = KM.spireFlag(), K = L.KEEP, k = 2.2;
      const node = createNode({ geometry: F.pole, position: { x: K.x, y: K.roof + K.arcade + K.spire - 0.9 - FLAG_TIP, z: K.z + shift }, rotation: { x: 0, y: FLAG_WIND, z: 0 }, scale: { x: k, y: k, z: k } });
      let parent = createNode({ position: { x: 0.05, y: KM.SPIRE_FLAG.top, z: 0 } });
      addChild(node, parent);
      const cols = [];
      for (let i = 0; i < F.cols.length; i++) {
        const col = createNode({ geometry: F.cols[i], position: { x: i ? F.col : 0, y: 0, z: 0 } });
        addChild(parent, col); cols.push(col); parent = col;
      }
      addChild(keep, node);
      list.push({ cols, phase: 0 });
    },
    stir(list, t) {
      for (let i = 0; i < list.length; i++) {
        const f = list[i], u = t + f.phase, gust = 0.7 + 0.3 * Math.sin(u * 0.33) * Math.sin(u * 0.21 + 1.3);
        for (let k = 0; k < f.cols.length; k++) {
          const n = f.cols[k];
          n.rotation.y = 0.11 * gust * Math.sin(u * 2.4 - k * 0.75);
          n.rotation.x = 0.035 * gust * Math.sin(u * 1.6 - k * 0.6 + 0.4);
        }
      }
    }
  };
  BL.keepFlags = flags;
  // The floating candles marking the rowboat's channel, each bobbing on the swell and its flame flickering. Those round
  // the edge of the water a boat may go on (keep-layout.js `EDGE`) stand `EDGE_CANDLE.size` times larger, each in a
  // halo of warm light that shows through the haze (two crossed soft glows, so none turns to the view), so the edge of
  // the land reads from out at sea.
  const EDGE_CANDLE = { size: 3.2, halo: 7 };
  const buildCandles = (s) => {
    const candle = KM.waterCandle(), flame = BL.blaze.smooth(), halo = KM.candleGlow(), glow = BL.scene.boundsOf(halo).radius;
    s.candles = [];
    for (let i = 0; i < L.CANDLES.length; i++) {
      const [x, z] = L.CANDLES[i], edge = i >= L.EDGE.from;
      const node = createNode({ geometry: candle, position: { x, y: L.SEA, z }, sightHidden: true }), f = createNode({ geometry: flame, position: { x: 0, y: KM.CANDLE.wick, z: 0 }, scale: { x: 0.2, y: 0.2, z: 0.2 }, sightHidden: true });
      addChild(node, f);
      if (edge) {
        node.scale.x = node.scale.y = node.scale.z = EDGE_CANDLE.size;
        for (const turn of [0, Math.PI / 2]) addChild(node, createNode({ geometry: halo, position: { x: 0, y: KM.CANDLE.wick + 0.05, z: 0 }, rotation: { x: 0, y: turn, z: 0 }, scale: { x: EDGE_CANDLE.halo / EDGE_CANDLE.size, y: EDGE_CANDLE.halo / EDGE_CANDLE.size, z: 1 }, sightHidden: true }));
      }
      addChild(root, node);
      s.candles.push({ node, flame: f, reach: (edge ? EDGE_CANDLE.halo * glow : 0) + CANDLE_ROOM, phase: L.hash2(Math.round(x * 3), Math.round(z)) * 40 });
    }
  };
  // What the view may show: a cone round its corners, `turn` wider (radians) than they are. Set by `lookOut` once the
  // camera stands for the frame, then asked of each thing within `r` of (x, y, z).
  const LOOK = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, cos: 1, sin: 0, all: false };
  const lookOut = (turn) => {
    const p = camera.position, t = camera.target, fx = t.x - p.x, fy = t.y - p.y, fz = t.z - p.z, l = Math.hypot(fx, fy, fz) || 1;
    const half = Math.atan(Math.tan(camera.fov / 2) * Math.hypot(1, renderer.size.width / renderer.size.height)) + turn;
    LOOK.x = p.x; LOOK.y = p.y; LOOK.z = p.z; LOOK.fx = fx / l; LOOK.fy = fy / l; LOOK.fz = fz / l;
    LOOK.cos = Math.cos(half); LOOK.sin = Math.sin(half); LOOK.all = !!camera.orthoMix || half > 1.5;
  };
  const inLook = (x, y, z, r) => {
    const dx = x - LOOK.x, dy = y - LOOK.y, dz = z - LOOK.z, ahead = dx * LOOK.fx + dy * LOOK.fy + dz * LOOK.fz;
    return LOOK.all || Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - ahead * ahead)) * LOOK.cos - ahead * LOOK.sin <= r;
  };
  // With room for a quick turn, for what must be ready before it is seen.
  const SHOWN_TURN = 0.3, mayShow = (x, y, z, r) => { lookOut(SHOWN_TURN); return inLook(x, y, z, r); };
  // Room round a candle for its shadow on the water.
  const CANDLE_ROOM = 4;
  const bobCandles = (s, elapsed) => {
    lookOut(0.05);
    for (let i = 0; i < s.candles.length; i++) {
      const c = s.candles[i];
      // One the view cannot show is left out of the frame's walk: most of them are behind it or well aside.
      if (!(c.node.visible = inLook(c.node.position.x, L.SEA, c.node.position.z, c.reach))) continue;
      const t = elapsed + c.phase, k = 0.2 * (1 + 0.6 * BL.blaze.flare(elapsed, c.phase));
      c.node.position.y = L.SEA + 0.04 + Math.sin(t * 0.9) * 0.05;
      c.node.rotation.x = Math.sin(t * 0.7) * 0.08; c.node.rotation.z = Math.sin(t * 0.83 + 1) * 0.08;
      c.flame.scale.x = c.flame.scale.z = k; c.flame.scale.y = k * (1.1 + Math.sin(t * 9) * 0.1); c.flame.glow = 1;
    }
  };
  // Its fires' lights, where they burn on a ship at `scale` (each frame's update carries them with it).
  const shipLights = (s, scale, lights, tint = HEARTH) => lights.map(([lx, ly, lz, reach]) => {
    const l = lamp(s.lamps, 0, 0, 0, Math.max(8, reach * scale), tint);
    l.lx = lx * scale; l.ly = ly * scale; l.lz = lz * scale;
    return l;
  });

  // ---------- the cannons ----------
  // A cannon on each turret's deck (keep-layout.js `TURRETS`, keep-models.js `cannon`), manned from the gunner's stool
  // behind it as the boat is sat in (a seat that holds its sitter, `lockMovement`): it aims where the gunner's view
  // looks, as a gun does in combat (the mouse, a stick or a drag), up to a quarter turn either side of straight out to
  // sea and through its lift, its turret's merlons out of sight meanwhile, and a click or Space (the seat's `act`)
  // fires a ball of fire along it, one every `wait` seconds; X or the Leave cannon button steps back off it. A ball flies
  // under gravity, trailing fire, and plunges where it meets the sea or bursts on whatever else it meets: a ship, a
  // dock, the castle's stone, a turret or the ground. A pool of `balls`, each page its own, nothing harmed.
  // `arc`: the share of its height a ship's gun's ball keeps (and of its gravity), so it flies a flatter arc to the same
  // place the full one would, its guide too; the raiders' and escorts' guns keep the full arc.
  const GUN = { turn: 2.6, lift: 1.6, ease: 9, over: 0.25, elev: [-0.22, 0.79], speed: 46, gravity: 12, arc: 0.75, wait: 1.2, reach: 2.7, balls: 40, kick: 0.4, life: 10, trail: 0.03, ahead: 1.3 };
  // The aim: the shot's path ahead of it as a line of small glowing dots `step` seconds of flight apart, and a ring
  // where it would come down.
  const AIM = { dots: 90, step: 0.07, size: 0.24, face: 0.6 };
  const FIRE_TINT = [1.7, 0.8, 0.25];
  const BLUE_TINT = [0.35, 0.9, 1.9], BLUE_BITS = ["#2f8bff", "#7cc4ff", "#e2f4ff", "#1f62e0"].map((c) => BL.models.particleGeometry(c, 0.22, 1));
  const FIRE_BITS = ["#ff8a1e", "#ffb347", "#ff5a1a", "#ffe08a"].map((c) => BL.models.particleGeometry(c, 0.16, 1));
  const WATER_BITS = ["#d8ecff", "#8fc0e6", "#ffffff"].map((c) => BL.models.particleGeometry(c, 0.14, 0.25));
  // Moving stools carry the hip offset measured when the sitter took the seat. Their footrest
  // follows the hull, independent of the point on shore or deck where a dismount would land.
  const carrySitter = (st, sn, cs) => {
    if (!st.sitter) return;
    const root = st.sitter.root, p = root.position;
    p.x = st.x + sn * st.forward; p.z = st.z + cs * st.forward;
    p.y = st.y + st.sitter.traits.height * .08;
    root.rotation.y = st.ry;
  };
  const placeGunner = (c) => {
    const st = c.seat, yaw = c.t.yaw + c.yaw, sn = Math.sin(yaw), cs = Math.cos(yaw), Z = KM.CANNON.stool.z;
    st.x = c.px + sn * Z; st.z = c.pz + cs * Z; st.y = c.t.top + KM.CANNON.stool.y; st.ry = yaw;
    carrySitter(st, sn, cs);
  };
  // A tower's cannon (keep-cannon.js), painted in `paint`, its barrel turning about its trunnions.
  const cannonNodes = (paint) => {
    const G = BL.keepCannon.parts(renderer.kind === "canvas2d", paint), made = (list, position) => { const node = createNode({ geometry: list[0], position }); for (const geometry of list.slice(1)) addChild(node, createNode({ geometry })); return node; };
    return { carriage: made(G.carriage, { x: 0, y: 0, z: 0 }), barrel: made(G.barrel, { x: 0, y: KM.CANNON.y, z: 0.25 }) };
  };
  const buildCannons = (s) => {
    const ball = KM.fireball();
    // On each turret on the front shore, then in each curtain tower's gallery, looking out of its opening; Cold Storj's
    // turrets' (`guard`) are painted light blue.
    s.cannons = [...L.TURRETS, ...L.GALLERIES].map((t, i) => {
      const ahead = t.ahead ?? GUN.ahead, px = t.x + Math.sin(t.yaw) * ahead, pz = t.z + Math.cos(t.yaw) * ahead;
      if (t.gallery) { lamp(s.lamps, t.x, t.floor + 2.9, t.z, 10, FLAME); const w = 0.6 - t.inner; lamp(s.lamps, t.x + Math.sin(t.yaw) * w, t.floor + 1.2, t.z + Math.cos(t.yaw) * w, 8, FLAME); }
      const pivot = createNode({ position: { x: px, y: t.top, z: pz }, rotation: { x: 0, y: t.yaw, z: 0 } }), { carriage, barrel } = cannonNodes(t.guard ? "blue" : "orange");
      addChild(pivot, carriage, barrel); addChild(root, pivot);
      input.add(carriage, { kind: "keep-cannon", index: i }, { radius: 1.8 });
      targets.push(carriage);
      const c = { t, px, pz, pivot, barrel, yaw: 0, elev: 0.3, wait: 0, kick: 0, seat: null };
      c.seat = { kind: "cannon", forward: 0, seatFront: .28, x: 0, y: 0, z: 0, floor: t.top, ry: 0, ground: false, sitter: null, walkAt: { x: px - Math.sin(t.yaw) * 2.3, z: pz - Math.cos(t.yaw) * 2.3 }, lockMovement: false, keepEquipment: true, allowWeapons: true, act: () => { fireCannon(s, c); return true; } };
      placeGunner(c);
      return c;
    });
    s.balls = [];
    for (let i = 0; i < GUN.balls; i++) {
      const node = createNode({ geometry: ball, visible: false, sightHidden: true }), light = lamp(s.lamps, 0, -100, 0, 18, FIRE_TINT);
      light.want = light.level = 0;
      addChild(root, node);
      const smoke = [];
      for (let k = 0; k < IRON_TRAIL.n; k++) { const p = createNode({ geometry: IRON_TRAIL.geo(), visible: false, sightHidden: true }); addChild(root, p); smoke.push({ node: p, age: IRON_TRAIL.life }); }
      s.balls.push({ node, light, on: false, flash: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, trail: 0, from: null, sws: -1, hostile: false, mine: false, smoke, next: 0, run: 0 });
    }
    // The impacts' own pools, so a burst never takes the slam's: each an orb, rings, a ring of smoke and a fire.
    s.impacts = [];
    for (let i = 0; i < IMPACT.n; i++) {
      const m = impactMake(root);
      const light = lamp(s.lamps, 0, -100, 0, 14, FIRE_TINT);
      light.want = light.level = 0;
      m.light = light;
      s.impacts.push(m);
    }
    s.manned = null;
    s.aimDots = [];
    const dot = KM.aimDot();
    for (let i = 0; i < AIM.dots; i++) { const n = createNode({ geometry: dot, visible: false, sightHidden: true }); addChild(root, n); s.aimDots.push(n); }
    s.aimRing = createNode({ geometry: KM.glowRing(), visible: false, sightHidden: true, rotation: { x: -Math.PI / 2, y: 0, z: 0 } });
    // And the ring for a shot that would strike the face of something: green, standing up against it.
    s.aimFace = createNode({ geometry: KM.greenRing(), visible: false, sightHidden: true });
    addChild(root, s.aimFace);
    addChild(root, s.aimRing);
  };
  // The cannon a body at (x, z) with its feet at `feet` stands beside on its turret's deck, free to be manned.
  const nearCannon = (x, z, feet) => {
    if (!scene || !scene.cannons) return null;
    for (let i = 0; i < scene.cannons.length; i++) { const c = scene.cannons[i]; if (!c.seat.sitter && Math.abs(feet - c.t.top) < 0.5 && Math.hypot(x - c.px, z - c.pz) < GUN.reach) return c; }
    return null;
  };
  const cannonLeave = () => document.getElementById("keep-cannon-leave");
  const manCannon = (c) => {
    if (siegeDown(c.t)) { hud.toast("This tower is down: its cannon is wrecked."); return false; }
    if (!people || !people.sitPlayer(c.seat)) return false;
    c.seat.lockMovement = true;
    scene.manned = c;
    // The view along the barrel, and the mouse turning it as it aims a gun: into combat's look if the gunner came
    // carrying (given back on leaving).
    c.carried = !c.seat.sitter.weapon.aiming;
    if (c.carried) pilot.modeAction("mode-toggle");
    pilot.orbit.yaw = pilot.orbit.tYaw = c.t.yaw + c.yaw + Math.PI;
    pilot.orbit.pitch = pilot.orbit.tPitch = 0.05;
    pilot.focusAim(true);
    cannonLeave().hidden = false;
    hud.hint(COARSE ? "Look to aim the cannon. FIRE to shoot. Leave cannon to step off." : "Mouse: aim the cannon · Click or Space: fire · X: leave", 6000);
    return true;
  };
  const leaveCannon = () => {
    const c = scene && scene.manned;
    if (!c) return false;
    c.seat.lockMovement = false;
    const cave = c.seat.sitter;
    if (cave && people) people.standPlayer(cave);
    if (c.carried && cave && cave.weapon.aiming) pilot.modeAction("mode-toggle");
    if (cave && people) people.poseWeapon(cave);
    c.carried = false;
    scene.manned = null;
    cannonLeave().hidden = true;
    return true;
  };
  // Whoever mans a cannon has their weapon out of sight meanwhile, after the pilot has posed it for the frame
  // (`leaveCannon` puts it back).
  const hideGunnerWeapon = (s) => {
    const helm = s.sail && s.sail.sail.seat.sitter, cave = (s.manned && s.manned.seat.sitter) || (s.gunner && s.gunSeat.sitter) || helm;
    if (!cave) return;
    const P = cave.parts;
    P.club.visible = P.gun.visible = false;
    if (P.chuk) P.chuk.visible = false;
    // At a ship's helm, both hands out on the wheel, working it as the rudder goes over.
    if (helm) for (const [arm, side] of [[P.armL, 1], [P.armR, -1]]) if (arm) { arm.rotation.x = -1.2 + side * s.sail.sail.w / s.sail.sail.C.turn * 0.35; arm.rotation.z = side * 0.14; }
  };
  const fireCannon = (s, c) => {
    if (c.wait > 0 || leaving) return;
    const b = s.balls.find((q) => !q.on && q.flash <= 0);
    if (!b) return;
    b.on = true; b.t = 0; b.trail = 0; b.sws = -1; b.from = c.t; b.hostile = false; b.mine = true; b.echo = false; b.g = TOWER_GUN.gravity;
    loadShot(b, progress.fires("cannon"));
    muzzle(c, b);
    b.node.visible = true;
    tellShot(b);
    c.wait = GUN.wait; c.kick = GUN.kick;
    audio.cannon(b.x, b.y, b.z);
    smokeRing(b.x, b.y, b.z, b.vx, b.vy, b.vz, 1.2);
    // The muzzle's flash and smoke.
    for (let i = 0; i < 8; i++) fx.spawnParticle(FIRE_BITS[i % FIRE_BITS.length], b.x, b.y, b.z, b.vx * 0.12 + (Math.random() - 0.5) * 3, b.vy * 0.12 + (Math.random() - 0.5) * 3, b.vz * 0.12 + (Math.random() - 0.5) * 3, 0.25 + Math.random() * 0.2, 6, 2, -100);
    for (let i = 0; i < 5; i++) { const p = fx.spawnParticle(KM.smash().dust[i % 3], b.x, b.y, b.z, b.vx * 0.05 + (Math.random() - 0.5) * 1.5, 0.6 + Math.random(), b.vz * 0.05 + (Math.random() - 0.5) * 1.5, 0.9 + Math.random() * 0.6, 1.2); if (p) p.smoke = true; }
  };
  // Where the cannon `c` sends its shot from and how fast, into `o` (x, y, z and vx, vy, vz).
  // The towers' and turrets' cannons fly their balls farther and flatter than a ship's guns (`TOWER_GUN`): faster and
  // falling a little more lightly, half as far again at the same lift, on a lower arc to any one mark.
  const TOWER_GUN = { speed: 64, gravity: 15.5 };
  const muzzle = (c, o, speed = TOWER_GUN.speed) => {
    const C = KM.CANNON, yaw = c.t.yaw + c.yaw, sn = Math.sin(yaw), cs = Math.cos(yaw), ce = Math.cos(c.elev), se = Math.sin(c.elev), out = 0.25 - c.kick * c.kick * 1.6 + ce * C.muzzle;
    o.x = c.px + sn * out; o.y = c.t.top + C.y + se * C.muzzle; o.z = c.pz + cs * out;
    o.vx = sn * ce * speed; o.vy = se * speed; o.vz = cs * ce * speed;
  };
  // The towers that fire on boats (BIG BTC's wall turrets): each turns its cannon after a rowboat someone
  // paddles within `range` of it (never nearer than `near`), no faster than `turn`, and fires every `wait` seconds or
  // so, the towers out of step with each other, at where the boat will be when the ball comes down, give or take
  // `spread` m at 100 m; its balls fly at `speed` on the cannons' own flight. A ball that comes down on the boat
  // (within `hit` of its hull) holes it: the `HULL` takes `hits` of them, riding `low` lower and burning (`fires`,
  // in the boat's frame) for each, and the last sinks it over `sink` s, tipping `tip` and going `deep` under, its
  // paddler carried back to the last dry ground they stood on.
  // A tower stands `hp` of an Ooga's cannon balls (any ball a visitor fires); the last brings it down to a stump
  // `stump` of its height, its cannon gone and its fire out, and it stands again `respawn` s later.
  // An Ooga's cannon ball bursting among the enemy: who it reaches, what it takes off them and how hard it throws them up.
  const SHELL = { r: 5, damage: 6, up: 11 };
  // A ball loaded as iron or fire (keep-progress.js `SHOT`): iron, the default, is a dark ball that casts no light,
  // trails no fire and bursts small with no fire left burning, doing `SHOT.iron` of a fireball's harm.
  // Every ball of a ShipWars match is fire, `MATCH_SHOT` times the size, so that it and where it strikes are seen from far off (`fire` 2), and
  // one of a ship with Fire Shot is blue and larger yet (3).
  const MATCH_SHOT = 1.8;
  const loadShot = (b, fire) => { b.iron = !fire; b.fire = +fire; b.node.geometry = b.fire === 3 ? KM.blueFireball() : fire ? KM.fireball() : BL.keepCannon.shot(); b.light.tint = b.fire === 3 ? BLUE_TINT : FIRE_TINT; b.run = 0; };
  // An iron ball's trail, so the dark ball reads in flight: a thick white streak of glowing puffs, one dropped every
  // `step` m it flies (a fixed `n` a ball, the oldest reused), each `size` across shrinking to nothing over `life` s.
  const IRON_TRAIL = { n: 28, step: 0.9, size: 0.55, life: 0.55, geo: () => BL.models.particleGeometry("#ffffff", 1, 0.9) };
  const ironTrail = (b, dt) => {
    if (b.on && b.iron) {
      b.run += Math.hypot(b.vx, b.vy, b.vz) * dt;
      while (b.run >= IRON_TRAIL.step) {
        b.run -= IRON_TRAIL.step;
        const back = b.run / Math.max(1e-3, Math.hypot(b.vx, b.vy, b.vz)), p = b.smoke[b.next];
        b.next = (b.next + 1) % IRON_TRAIL.n;
        p.age = back; p.node.visible = true;
        p.node.position.x = b.x - b.vx * back; p.node.position.y = b.y - b.vy * back; p.node.position.z = b.z - b.vz * back;
        p.node.rotation.x = Math.random() * 3; p.node.rotation.y = Math.random() * 3;
      }
    }
    for (let k = 0; k < IRON_TRAIL.n; k++) {
      const p = b.smoke[k];
      if (!p.node.visible) continue;
      p.age += dt;
      if (p.age >= IRON_TRAIL.life) { p.node.visible = false; continue; }
      const sc = IRON_TRAIL.size * (1 - p.age / IRON_TRAIL.life);
      p.node.scale.x = p.node.scale.y = p.node.scale.z = sc;
    }
  };
  const shotHarm = (b) => b.iron ? PROG.SHOT.iron : 1;
  const TOWER = { range: 177, near: 9, speed: 56, wait: [4.2, 7], spread: 3.4, turn: 1.3, arc: 2, hit: 0.5, hp: 3, respawn: 180, stump: 0.16 };
  const HULL = { hits: 3, low: 0.11, sink: 2.6, deep: 2.4, tip: 0.9, flame: 1.5, fires: [[0.25, 0.42, 1.25], [-0.28, 0.42, -1.05]] };
  // Whether an enemy with its feet at `feet` may step to (bx, bz) on the volcano's cone, where a block is a metre.
  const CONE_STEP = 1.25, CONE_DROP = 3;
  const coneClimb = (bx, bz, feet, r) => {
    const top = L.landTop(bx, bz);
    return (top >= BOUNDS.high || feet >= BOUNDS.high) && L.inBounds(bx, bz) && top <= feet + CONE_STEP && top >= feet - CONE_DROP && L.mouthArch(bx, bz) === Infinity && !L.turretAt(bx, bz, r);
  };
  // BIG BTC's volcano (keep-layout.js `VOLCANO`). It erupts at random, `every` seconds or so apart (`first` on a visit):
  // the ground growls for `warn` s, then for `time` s fire fountains from the crater (`blobs` of light thrown up `up`
  // m/s and `out` m/s outward, falling back down the cone's flanks to `fall` m under its top), ash rolls up off it
  // (`puffs`, each swelling to `swell` m as it climbs), the crater's light flares and the ground shakes for whoever is
  // within `feel` of the cone. It throws nothing down on the island. Standing in lava costs a hit point every `lava` s.
  const ERUPT = { every: [60, 170], first: [20, 75], warn: 2.6, time: 12, feel: 110, quake: 0.3, blobs: 44, up: [15, 27], out: [3, 12], fall: 26, puffs: 18, swell: 43, lava: 0.8, glow: 50 };
  const LAVA_TINT = [1.9, 0.62, 0.16], LAVA_K = { S: { blow: 1, name: "The lava" } }, BOMB_AT = { x: 0, y: 0, z: 0 };
  const between = (r) => r[0] + Math.random() * (r[1] - r[0]);
  const faceView = (n) => { const dx = camera.position.x - n.position.x, dy = camera.position.y - n.position.y, dz = camera.position.z - n.position.z; n.rotation.y = Math.atan2(dx, dz); n.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz)); };
  // The yard's own haze, taken once from the scene's constants, never from `RENDER_OPTS` as it stands (which
  // `hazeUpdate` writes over), so a match leaves the rest of the land as it was.
  const BASE_FOG = { tint: RENDER_OPTS.fog.slice(), near: RENDER_OPTS.fogNear, far: RENDER_OPTS.fogFar };
  const hazeUpdate = (dt) => {
    const R = RENDER_OPTS;
    R.fogNear = BASE_FOG.near; R.fogFar = BASE_FOG.far;
    // Lifted for a match, by ratio so it draws back evenly; the view's end goes out at once, and comes in once the haze is back.
    clearView = clamp(clearView + (swIn() ? dt : -dt) / CLEAR_VIEW.over, 0, 1);
    if (clearView > 0) { const e = clearView * clearView * (3 - 2 * clearView); R.fogNear *= Math.pow(CLEAR_VIEW.near / R.fogNear, e); R.fogFar *= Math.pow(CLEAR_VIEW.far / R.fogFar, e); }
    camera.far = clearView > 0 ? CLEAR_VIEW.end : VIEW_END;
    for (let c = 0; c < 3; c++) R.fog[c] = BASE_FOG.tint[c];
  };
  const buildVolcano = (s) => {
    const V = L.VOLCANO, C = V.cone, top = L.landTop(C.x, C.z) + 8, glow = KM.fireGlow(), sprite = (geometry) => { const n = createNode({ geometry, visible: false, sightHidden: true }); addChild(root, n); return n; };
    const E = s.erupt = { next: between(ERUPT.first), t: -1, roared: false, level: 0, quake: 0, blob: 0, puff: 0, lava: 0, top, x: C.x, z: C.z, blobs: [], puffs: [] };
    // The crater's own light and the cave mouth's.
    E.lamp = lamp(s.lamps, C.x, top, C.z, 55, LAVA_TINT);
    lamp(s.lamps, V.mouth.x1 - 3, V.court.y + 3, V.z, 15, LAVA_TINT);
    // The glow that hangs over the crater always, flaring in an eruption.
    E.glow = sprite(glow); E.glow.visible = true; E.glow.position.x = C.x; E.glow.position.y = top + 2; E.glow.position.z = C.z;
    for (let i = 0; i < ERUPT.blobs; i++) E.blobs.push({ n: sprite(glow), t: -1, life: 1, size: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
    for (let i = 0; i < ERUPT.puffs; i++) E.puffs.push({ n: sprite(KM.ashPuff()), t: -1, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 });
  };
  const volcanoFace = (s) => {
    const E = s.erupt;
    faceView(E.glow);
    for (let i = 0; i < E.blobs.length; i++) if (E.blobs[i].n.visible) faceView(E.blobs[i].n);
    for (let i = 0; i < E.puffs.length; i++) if (E.puffs[i].n.visible) { const n = E.puffs[i].n, roll = n.rotation.z; faceView(n); n.rotation.z = roll; }
  };
  const volcanoUpdate = (s, dt, elapsed) => {
    const E = s.erupt, cave = people && people.player, who = cave ? cave.root.position : pilot.orbit.target, far = Math.hypot(who.x - E.x, who.z - E.z);
    if (E.t < 0) { if ((E.next -= dt) <= 0) { E.t = 0; E.roared = false; audio.rumble(E.x, E.top, E.z); } }
    else {
      E.t += dt;
      if (!E.roared && E.t >= ERUPT.warn) { E.roared = true; audio.erupt(E.x, E.top, E.z, ERUPT.time); }
      if (E.t > ERUPT.warn + ERUPT.time + 2) { E.t = -1; E.next = between(ERUPT.every); }
    }
    const live = E.t >= ERUPT.warn && E.t < ERUPT.warn + ERUPT.time;
    E.level += ((live ? 1 : 0) - E.level) * Math.min(1, dt * (live ? 3 : 0.8));
    // The ground shaking under whoever is near, growing through the warning.
    if (E.t >= 0 && far < ERUPT.feel && (E.quake -= dt) <= 0) { E.quake = 0.25; s.foes.rumble(ERUPT.quake * (1 - far / ERUPT.feel) * (live ? 1 : Math.min(1, E.t / ERUPT.warn) * 0.6 * (E.t < ERUPT.warn ? 1 : 0))); }
    const flick = 1 + Math.sin(elapsed * 9.3) * 0.08 + Math.sin(elapsed * 23) * 0.05;
    E.lamp.level = E.lamp.want = (0.55 + E.level * 1.6) * flick;
    const g = E.glow, size = ERUPT.glow * (0.45 + E.level * 0.75) * flick;
    g.scale.x = g.scale.y = size; g.smokeOpacity = 0.35 + E.level * 0.6; faceView(g);
    if (live) {
      // The fountain: blobs of fire thrown up out of the crater.
      if ((E.blob -= dt) <= 0) {
        E.blob = 0.045;
        const b = E.blobs.find((q) => q.t < 0);
        if (b) { const a = Math.random() * Math.PI * 2, out = between(ERUPT.out); b.t = 0; b.life = 3.5 + Math.random() * 2.5; b.size = 5 + Math.random() * 7; b.x = E.x + Math.cos(a) * 3; b.y = E.top - 6; b.z = E.z + Math.sin(a) * 3; b.vx = Math.cos(a) * out; b.vz = Math.sin(a) * out; b.vy = between(ERUPT.up); }
      }
      // The ash rolling up off it.
      if ((E.puff -= dt) <= 0) {
        E.puff = 0.4;
        const q = E.puffs.find((c) => c.t < 0);
        if (q) { const a = Math.random() * Math.PI * 2; q.t = 0; q.life = 9 + Math.random() * 5; q.x = E.x + Math.cos(a) * 5; q.y = E.top + 4; q.z = E.z + Math.sin(a) * 5; q.vx = 2.4 + Math.cos(a) * 3; q.vz = Math.sin(a) * 3 - 1.2; q.vy = 8 + Math.random() * 5; q.spin = (Math.random() - 0.5) * 0.8; }
      }
    }
    for (let i = 0; i < E.blobs.length; i++) {
      const b = E.blobs[i];
      if (b.t < 0) continue;
      b.t += dt; b.vy -= 13 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const k = b.t / b.life, n = b.n;
      if (k >= 1 || b.y < E.top - ERUPT.fall) { b.t = -1; n.visible = false; continue; }
      n.visible = true; n.position.x = b.x; n.position.y = b.y; n.position.z = b.z; n.scale.x = n.scale.y = b.size * (1 - k * 0.5); n.smokeOpacity = Math.min(1, k * 8) * (1 - k * k); faceView(n);
    }
    for (let i = 0; i < E.puffs.length; i++) {
      const q = E.puffs[i];
      if (q.t < 0) continue;
      q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vy *= 1 - 0.12 * dt;
      const k = q.t / q.life, n = q.n;
      if (k >= 1) { q.t = -1; n.visible = false; continue; }
      n.visible = true; n.position.x = q.x; n.position.y = q.y; n.position.z = q.z; n.scale.x = n.scale.y = 12 + (ERUPT.swell - 12) * Math.sqrt(k); n.smokeOpacity = Math.min(1, k * 6) * (1 - k) * 0.85; faceView(n); n.rotation.z = q.spin * q.t;
    }
    // Standing in lava.
    if (cave && !leaving && !cave.camp.seat && L.lavaAt(cave.root.position.x, cave.root.position.z, cave.root.position.y - cave.baseY)) {
      if ((E.lava -= dt) <= 0) {
        E.lava = ERUPT.lava;
        const p = cave.root.position;
        for (let k = 0; k < 8; k++) fx.spawnParticle(FIRE_BITS[k % FIRE_BITS.length], p.x + (Math.random() - 0.5) * 0.6, p.y - cave.baseY + 0.2, p.z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 2, 2 + Math.random() * 3, (Math.random() - 0.5) * 2, 0.4 + Math.random() * 0.3, 6, 6, -100);
        s.foes.strike(LAVA_K, cave);
      }
    } else E.lava = 0.12;
  };
  // The hull's pips beside the health (`#keep-boat`), shown while the visitor sits in a boat, written on a change.
  // At or under `HULL_LOW` of a ship's hull hers glows red.
  const HULL_LOW = 0.34;
  let hullEl = null, hullShown = -2;
  const hullShow = (s) => {
    // A rowboat's three, or a ship's own number, for whoever sits in the one or at the helm of the other.
    // Or, while Cannon Basics' raiders come, the tower's.
    const cave = people && people.player, f = s.ferry, ship = s.sail || s.repair.w, tower = !!s.cannon;
    // At a ship's helm it is a ship: a dragon longship whose planks burn from her stern as far as her hull is whole.
    const helm = !tower && !!s.sail && ship === s.sail;
    const of = tower ? TOWER_QUEST.hp : ship ? ship.at.hull : HULL.hits, n = tower ? s.cannon.hp : ship ? ship.sail.hp : cave && f.seat.sitter === cave ? HULL.hits - f.hits : -1, key = n < 0 ? -1 : (tower ? 1e4 : 0) + (helm ? 1e5 : 0) + of * 100 + n;
    if (key === hullShown) return;
    hullShown = key;
    if (!hullEl) hullEl = document.getElementById("keep-boat");
    hullEl.hidden = n < 0;
    if (n < 0) return;
    hullEl.setAttribute("aria-label", tower ? "Tower" : helm ? "Ship hull" : "Boat hull");
    hullEl.querySelector("svg").hidden = tower;
    hullEl.setAttribute("aria-valuemax", of); hullEl.setAttribute("aria-valuenow", n);
    if (helm) {
      hullEl.dataset.helm = n > of * HULL_LOW ? "sound" : "low";
      hullEl.querySelector(".keep-hull-fill").style.transform = `scaleX(${clamp(n / of, 0, 1).toFixed(3)})`;
      hullEl.querySelector(".keep-hull-text").textContent = `${Math.ceil(n)}/${of}`;
      return;
    }
    delete hullEl.dataset.helm;
    let pips = hullEl.querySelectorAll("i");
    for (let i = pips.length; i < of; i++) hullEl.appendChild(document.createElement("i"));
    pips = hullEl.querySelectorAll("i");
    for (let i = 0; i < pips.length; i++) { pips[i].hidden = i >= of; pips[i].dataset.on = i < n; }
  };
  const hullHide = () => { if (hullEl) hullEl.hidden = true; hullShown = -2; };
  const buildTowers = (s) => {
    // BIG BTC's wall turrets, each with its own drum and height (`t.rise`); a roofed turret's cannon comes out of its
    // drum under the eaves (`low` under its top).
    const drums = s.bigBtcDrums;
    s.reds = L.VOLCANO.wall.turrets.map((t, i) => {
      const ahead = t.roofed ? t.r + 0.2 : GUN.ahead, low = t.roofed ? 2.2 : 0, px = t.x + Math.sin(t.yaw) * ahead, pz = t.z + Math.cos(t.yaw) * ahead;
      const pivot = createNode({ position: { x: px, y: t.top - low, z: pz }, rotation: { x: 0, y: t.yaw, z: 0 } }), { carriage, barrel } = cannonNodes("orange");
      addChild(pivot, carriage, barrel); addChild(root, pivot);
      // The layout's tower as it stands (a visit before may have left it a stump).
      t.top = t.y + t.rise;
      return { t, px, pz, low, pivot, barrel, light: lamp(s.lamps, t.x, t.top - 1.3, t.z, 12, FIRE_TINT), drum: drums[i], yaw: 0, elev: 0.3, wait: 2 + i * 1.3, kick: 0, hp: TOWER.hp, dead: -1 };
    });
  };
  // A visitor's cannon ball on the red tower `t`: a hit off it, and with none left it comes down (the layout's tower
  // with it, so nothing meets a wall that is not there) in a great burst, to stand again later.
  const towerHit = (s, t, b) => {
    const c = s.reds.find((q) => q.t === t);
    if (!c || c.dead >= 0 || (c.hp -= shotHarm(b)) > 0.01) return;
    c.dead = 0; c.pivot.visible = false; c.light.want = c.light.level = 0;
    c.drum.scale.y = TOWER.stump; t.top = t.y + t.rise * TOWER.stump;
    progress.tower(); haul.tower();
    BOMB_AT.x = t.x; BOMB_AT.y = t.y + 3; BOMB_AT.z = t.z;
    ballBlast(BOMB_AT, 1.6);
    for (let i = 0; i < 30; i++) { const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 7, p = fx.spawnParticle(KM.smash().rocks[i % KM.smash().rocks.length], t.x, t.y + 1 + Math.random() * 7, t.z, Math.cos(a) * sp, 2 + Math.random() * 6, Math.sin(a) * sp, 1.4 + Math.random() * 0.8, 9, 14, t.y - 0.5); if (p && i % 3 === 0) p.smoke = true; }
    hud.toast("A turret of BIG BTC is down!");
  };
  const towerRaise = (c) => { c.dead = -1; c.hp = TOWER.hp; c.pivot.visible = true; c.light.want = c.light.level = 1; c.drum.scale.y = 1; c.t.top = c.t.y + c.t.rise; };
  // The barrel's lift that lands a ball `flat` m off and `rise` m up at the towers' speed, on the low arc; NaN out of reach.
  // A raider's and an escort's guns keep a ship's flight (`SHIP_SHOT`, its speed; the ships' gravity).
  const SHIP_SHOT = 40;
  const towerLift = (flat, rise, speed = TOWER.speed, g = TOWER_GUN.gravity) => {
    const v2 = speed * speed, root2 = v2 * v2 - g * (g * flat * flat + 2 * rise * v2);
    return root2 < 0 ? NaN : Math.atan2(v2 - Math.sqrt(root2), g * flat);
  };
  // Whom the towers and the raiders fire on (`TOWER_AT`, `on` while there is anyone): the ship the visitor is out at sea
  // on (at her helm, manning one of her guns or standing on her deck; a ship of the fleet, `s.pool`, never a stand moored
  // at the shipyard), else a rowboat someone paddles.
  const aboardShip = (s) => {
    const near = (s.gunner && s.gunner.w) || (s.onShip && clock - s.onShipAt < 0.5 ? s.onShip : null);
    const w = s.sail || (near && near.inst && near.inst.on ? near : null);
    return w && w.sail.sink < 0 && !w.sw ? w : null;
  };
  const prey = (s) => {
    const f = TOWER_AT, ship = aboardShip(s);
    if (ship) { f.x = ship.at.x; f.z = ship.at.z; f.yaw = ship.at.yaw; f.v = ship.sail.v; f.y = L.SEA + ship.at.helm.y * 0.5; }
    else { f.x = s.ferry.x; f.z = s.ferry.z; f.yaw = s.ferry.yaw; f.v = s.ferry.v; f.y = s.ferry.y; }
    f.on = (!!ship || s.ferry.state === "paddling") && !leaving;
    return f;
  };
  const towersUpdate = (s, dt) => {
    // Behind a smoke screen they cannot see to fire.
    const f = prey(s), C = KM.CANNON, rowing = f.on && s.screen.t <= 0;
    for (let i = 0; i < s.reds.length; i++) {
      const c = s.reds[i], t = c.t;
      // Down: it does nothing, and stands again in its time.
      if (c.dead >= 0) { if ((c.dead += dt) > TOWER.respawn) towerRaise(c); continue; }
      c.wait = Math.max(0, c.wait - dt); c.kick = Math.max(0, c.kick - dt * 1.2);
      const d = Math.hypot(f.x - c.px, f.z - c.pz);
      if (rowing && d < TOWER.range && d > TOWER.near) {
        // Where the boat will be when the ball lands: its flight time taken from where it is now.
        const gy = t.top - c.low, lift0 = towerLift(d, f.y - gy - C.y), time = Number.isNaN(lift0) ? 0 : d / (TOWER.speed * Math.cos(lift0));
        const tx = f.x + Math.sin(f.yaw) * f.v * time, tz = f.z + Math.cos(f.yaw) * f.v * time, flat = Math.hypot(tx - c.px, tz - c.pz), lift = towerLift(flat, f.y + 0.4 - gy - C.y);
        let want = Math.atan2(tx - c.px, tz - c.pz) - t.yaw;
        want = Math.atan2(Math.sin(want), Math.cos(want));
        const inArc = Math.abs(want) < TOWER.arc && !Number.isNaN(lift);
        if (inArc) {
          c.yaw += clamp(want - c.yaw, -TOWER.turn * dt, TOWER.turn * dt); c.elev += clamp(lift - c.elev, -TOWER.turn * dt, TOWER.turn * dt);
          if (c.wait <= 0 && Math.abs(want - c.yaw) < 0.04 && Math.abs(lift - c.elev) < 0.03) {
            const b = s.balls.find((q) => !q.on && q.flash <= 0);
            if (b) {
              // Give or take a little: the aim thrown off by up to `spread` at 100 m.
              const off = TOWER.spread * flat / 100, keepYaw = c.yaw, keepElev = c.elev, a = Math.random() * Math.PI * 2, m = Math.sqrt(Math.random()) * off;
              c.yaw += Math.sin(a) * m / flat; c.elev = towerLift(Math.max(4, flat + Math.cos(a) * m), f.y + 0.4 - gy - C.y) || c.elev;
              b.on = true; b.t = 0; b.trail = 0; b.sws = -1; b.from = t; b.hostile = true; b.mine = false; b.g = TOWER_GUN.gravity;
              loadShot(b, PROG.SHOT.towerLevel >= PROG.SHOT.enemyFire);
              muzzle(c, b, TOWER.speed);
              c.yaw = keepYaw; c.elev = keepElev;
              b.node.visible = true;
              c.wait = TOWER.wait[0] + Math.random() * (TOWER.wait[1] - TOWER.wait[0]); c.kick = GUN.kick;
              audio.cannon(b.x, b.y, b.z);
              smokeRing(b.x, b.y, b.z, b.vx, b.vy, b.vz, 1.2);
              for (let k = 0; k < 8; k++) fx.spawnParticle(FIRE_BITS[k % FIRE_BITS.length], b.x, b.y, b.z, b.vx * 0.12 + (Math.random() - 0.5) * 3, b.vy * 0.12 + (Math.random() - 0.5) * 3, b.vz * 0.12 + (Math.random() - 0.5) * 3, 0.25 + Math.random() * 0.2, 6, 2, -100);
            }
          }
        }
      }
      c.pivot.rotation.y = t.yaw + c.yaw; c.barrel.rotation.x = -c.elev; c.barrel.position.z = 0.25 - c.kick * c.kick * 1.6;
    }
  };
  // Outpost Island's towers' cannons (keep-layout.js `OUTPOST.towers`, their galleries `defend`) and Cold Storj's turrets' (`guard`,
  // always on), friendly: unmanned, each takes the nearest raider (BIG BTC's ships among them) within
  // the towers' range for its mark, leads it by its way through the water as the towers lead a boat, and fires the
  // Oogas' own ball on it (never hostile, so it harms nobody of ours), holding fire while that raider is within
  // `clear` of a boat or ship of ours.
  const DEFEND = { clear: 15 };
  // Whether Outpost's towers engage the enemy's ships at all: not until an event starts it (`BL.keepEvents`, the
  // events still to come), so for now they stand quiet and fire only when a visitor mans one. Cold Storj's always do.
  const keepEvents = BL.keepEvents = { towersDefend: false };
  const defendUpdate = (s, c, dt) => {
    const t = c.t, C = KM.CANNON, f = prey(s);
    let mark = null, best = TOWER.range;
    for (let i = 0; i < s.raiders.length; i++) {
      const r = s.raiders[i], d = Math.hypot(r.at.x - c.px, r.at.z - c.pz);
      if (r.raid.sink < 0 && r.at.quest !== "cannon" && d < best && d > TOWER.near) { best = d; mark = r; }
    }
    if (!mark || (f.on && Math.hypot(f.x - mark.at.x, f.z - mark.at.z) < DEFEND.clear)) return;
    const g = mark.at, v = mark.raid.v, gy = t.top + C.y, aimY = L.SEA + 1.2, lift0 = towerLift(best, aimY - gy), time = Number.isNaN(lift0) ? 0 : best / (TOWER.speed * Math.cos(lift0));
    const tx = g.x + Math.sin(g.yaw) * v * time, tz = g.z + Math.cos(g.yaw) * v * time, flat = Math.hypot(tx - c.px, tz - c.pz), lift = towerLift(flat, aimY - gy);
    let want = Math.atan2(tx - c.px, tz - c.pz) - t.yaw;
    want = Math.atan2(Math.sin(want), Math.cos(want));
    if (Math.abs(want) > (t.arc ?? L.TURRET.arc) || Number.isNaN(lift)) return;
    c.yaw += clamp(want - c.yaw, -TOWER.turn * dt, TOWER.turn * dt); c.elev += clamp(lift - c.elev, -TOWER.turn * dt, TOWER.turn * dt);
    if (c.wait > 0 || Math.abs(want - c.yaw) > 0.04 || Math.abs(lift - c.elev) > 0.03 || leaving) return;
    const b = s.balls.find((q) => !q.on && q.flash <= 0);
    if (!b) return;
    // Give or take a little, as the towers' aim is.
    const off = TOWER.spread * flat / 100, keepYaw = c.yaw, keepElev = c.elev, a = Math.random() * Math.PI * 2, m = Math.sqrt(Math.random()) * off;
    c.yaw += Math.sin(a) * m / flat; c.elev = towerLift(Math.max(4, flat + Math.cos(a) * m), aimY - gy) || c.elev;
    b.on = true; b.t = 0; b.trail = 0; b.sws = -1; b.from = t; b.hostile = false; b.mine = false; b.g = TOWER_GUN.gravity;
    loadShot(b, false);
    muzzle(c, b, TOWER.speed);
    c.yaw = keepYaw; c.elev = keepElev;
    b.node.visible = true;
    c.wait = TOWER.wait[0] + Math.random() * (TOWER.wait[1] - TOWER.wait[0]); c.kick = GUN.kick;
    audio.cannon(b.x, b.y, b.z);
    smokeRing(b.x, b.y, b.z, b.vx, b.vy, b.vz, 1.2);
    for (let k = 0; k < 8; k++) fx.spawnParticle(FIRE_BITS[k % FIRE_BITS.length], b.x, b.y, b.z, b.vx * 0.12 + (Math.random() - 0.5) * 3, b.vy * 0.12 + (Math.random() - 0.5) * 3, b.vz * 0.12 + (Math.random() - 0.5) * 3, 0.25 + Math.random() * 0.2, 6, 2, -100);
  };
  // Whether a tower's ball at (x, y, z) has come down on the rowboat `f`: over its hull and no higher than its gunwale.
  const onBoat = (f, x, y, z) => {
    if (f.state !== "paddling" || y > f.y + 1.1) return false;
    const dx = x - f.x, dz = z - f.z, sn = Math.sin(f.yaw), cs = Math.cos(f.yaw), along = dx * sn + dz * cs, across = dx * cs - dz * sn;
    return Math.abs(along) < 2.4 + TOWER.hit && Math.abs(across) < 0.9 + TOWER.hit;
  };
  // A tower's ball home on the boat: it bursts there and holes it, and the last hit the hull can take sinks it, its
  // paddler into the water and back on the last dry ground they stood on.
  const holeBoat = (s, f, b) => {
    f.hits++;
    audio.blast(b.x, b.y, b.z, 0.6); audio.hull(b.x, b.y, b.z);
    for (let i = 0; i < 18; i++) { const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 6; fx.spawnParticle(FIRE_BITS[i % FIRE_BITS.length], b.x, b.y + 0.3, b.z, Math.cos(a) * sp, 3 + Math.random() * 6, Math.sin(a) * sp, 0.5 + Math.random() * 0.5, 9, 9, -100); }
    for (let i = 0; i < 8; i++) { const p = fx.spawnParticle(KM.smash().dust[i % 3], b.x, b.y + 0.3, b.z, (Math.random() - 0.5) * 2, 1 + Math.random() * 1.5, (Math.random() - 0.5) * 2, 1 + Math.random() * 0.6, 1.4); if (p) p.smoke = true; }
    if (f.hits < HULL.hits) return;
    const cave = f.seat.sitter;
    f.state = "sinking"; f.sink = 0; f.v = f.w = 0; f.swing = null; f.seat.lockMovement = false;
    audio.plunge(f.x, L.SEA, f.z);
    // The rowboat goes up too, in a burst of its own size.
    BOMB_AT.x = f.x; BOMB_AT.y = L.SEA + 0.4; BOMB_AT.z = f.z;
    ballBlast(BOMB_AT, 1.3);
    if (cave) {
      // Stood up on the last dry ground they stood on: where the boat went down is water, where no stand-up is let
      // finish, which left them sitting in the boat as it came back to its dock, unable to paddle it.
      if (s.safe) { f.seat.walkAt.x = s.safe.x; f.seat.walkAt.z = s.safe.z; f.seat.floor = s.safe.y; }
      else { f.seat.walkAt.x = f.x; f.seat.walkAt.z = f.z; f.seat.floor = L.SEA - 1; }
      if (!people.standPlayer(cave)) { f.seat.sitter = null; cave.camp.seat = null; cave.root.quaternion = null; cave.root.rotation.x = cave.root.rotation.z = 0; }
      if (s.safe) { Object.assign(cave.root.position, { x: s.safe.x, y: cave.baseY + s.safe.y, z: s.safe.z }); cave.hop = 0; cave.hopV = 0; }
      hud.toast("The boat is sunk! The water carries you back to shore.");
    }
  };
  // What a shot at (x, y, z), `t` seconds out of the turret `from`, meets: 0 nothing yet, 1 something it bursts on (a
  // ship, a dock, the castle's stone, a turret, the ground), 2 water, its surface then in `MEET.level`.
  const MEET = { level: 0 };
  const meets = (x, y, z, t, from) => {
    const ship = L.shipTop(x, z, 0.3), turret = L.turretAt(x, z, 0.3), deck = L.deckAt(x, z);
    if ((ship !== null && y <= ship + 2.5 && !(from && from.ship && t < 0.5)) || (turret && (turret !== from || t > 0.25) && y <= turret.top + 1.2) || (deck !== null && y <= deck) || (L.inWard(x, z, 0.3) && y <= L.wardTop(x, z, 0.3) && !L.galleryAir(x, y, z) && !(from && from.gallery && Math.hypot(x - from.x, z - from.z) < from.r + 0.8)) || L.westHit(x, y, z)) return 1;
    // ShipWars' islands stand in the sea with no ground of the land's under them.
    const isle = L.isleTop(x, z);
    if (isle > 0 && y <= L.SEA + isle) return 1;
    const water = L.waterAt(x, z);
    if (water !== null) { if (y <= water) { MEET.level = water; return 2; } return 0; }
    if (L.inBounds(x, z) && y <= L.landTop(x, z)) return 1;
    if (y <= L.SEA) { MEET.level = L.SEA; return 2; }
    return 0;
  };
  // The manned cannon's aim: its shot's path flown ahead (the same flight as a ball's) as a line of dots, smaller the
  // further out, and the ring where it comes down; hidden while nobody mans one.
  const AIM_SHOT = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  const aimUpdate = (s, elapsed) => {
    const c = s.manned || s.aimGun;
    let shown = 0;
    if (c && !leaving) {
      const o = AIM_SHOT, dt = AIM.step;
      if (c.gun) gunShot(c.ship, c.gun, o); else muzzle(c, o);
      const fall = c.gun ? GUN.gravity * GUN.arc : TOWER_GUN.gravity;
      let hit = 0;
      for (let i = 0; i < s.aimDots.length && !hit; i++) {
        // A few small steps a dot, so the path stops where the shot would.
        for (let k = 0; k < 3 && !hit; k++) {
          o.vy -= fall * dt / 3; o.x += o.vx * dt / 3; o.y += o.vy * dt / 3; o.z += o.vz * dt / 3;
          hit = meets(o.x, o.y, o.z, (i * 3 + k) * dt / 3, c.t);
        }
        if (hit) break;
        const n = s.aimDots[i], k = i / s.aimDots.length, pulse = 0.85 + 0.15 * Math.sin(elapsed * 6 - i * 0.5);
        n.visible = true; n.position.x = o.x; n.position.y = o.y; n.position.z = o.z;
        n.scale.x = n.scale.y = n.scale.z = AIM.size * (1 - 0.55 * k) * pulse / 0.1;
        shown = i + 1;
      }
      // Where it comes down: a ring lying on the water or the ground; or, where it would strike the face of something
      // (a hull's side, a tower, a wall: its top stands `AIM.face` or more over the shot there), a green ring standing
      // up against that face, turned back the way the shot came.
      const r = s.aimRing, f = s.aimFace, face = hit === 1 && groundFor(o.x, o.z, 400) - o.y > AIM.face, size = 5 + Math.sin(elapsed * 4) * 0.4;
      r.visible = !!hit && !face; f.visible = face;
      if (face) {
        const v = Math.hypot(o.vx, o.vz) || 1;
        f.position.x = o.x - o.vx / v * 0.35; f.position.y = o.y; f.position.z = o.z - o.vz / v * 0.35; f.rotation.y = Math.atan2(-o.vx, -o.vz);
        f.scale.x = f.scale.y = size; f.smokeOpacity = 0.9;
      } else if (hit) { r.position.x = o.x; r.position.y = (hit === 2 ? MEET.level : o.y) + 0.08; r.position.z = o.z; r.scale.x = r.scale.y = size; r.smokeOpacity = 0.6; }
    } else { s.aimRing.visible = false; s.aimFace.visible = false; }
    for (let i = shown; i < s.aimDots.length; i++) s.aimDots[i].visible = false;
  };
  // Where a ball bursts: the melee slam's own look, bigger (a white orb exploding outward, white rings rolling over the
  // ground and a ring of pale smoke pushed out), and a fire left burning there for `burn` seconds (dying down over its last `die`), riding a ship it
  // struck. A pool of `n`, the oldest reused.
  const IMPACT = { n: 12, rings: 3, every: 0.05, ringLife: 0.7, ringSize: 16, smoke: 18, smokeLife: 0.8, out: 6.5, rise: 0.6, start: 0.9, swell: 2, orb: 2.4, orbWide: 9, orbLife: 0.32, flare: 1.8, flames: 7, burn: 10, die: 1.2, spread: 1.6, flame: 1.7 };
  let impactPuff = null;
  const impactSmoke = () => {
    if (impactPuff) return impactPuff;
    const g = { verts: [], faces: [], lines: [], castShadow: false };
    BL.hubModels.puff(g, 0, 0, 0, 0.56, 0.48, 0.56, ["#9d9891", "#b8b3ab", "#d2cdc5", "#e8e4de"].map(BL.math.hexToRgb), BL.math.mulberry32(11));
    for (let i = 0; i < g.faces.length; i++) g.faces[i].emissive = Math.max(g.faces[i].emissive || 0, 0.18);
    return (impactPuff = g);
  };
  // One burst's nodes under `parent`: an orb, rings, a ring of smoke and a fire. A Spiked Skeleton brought down bursts so
  // too (`spikedBurst`).
  const impactMake = (parent, flame = BL.blaze.smooth) => {
    const smoke = impactSmoke();
    const orb = createNode({ geometry: KM.whiteOrb(), visible: false, sightHidden: true });
    const rings = [];
    for (let k = 0; k < IMPACT.rings + 1; k++) rings.push(createNode({ geometry: k < IMPACT.rings ? KM.whiteRing() : KM.whiteDisc(), visible: false, sightHidden: true, rotation: { x: -Math.PI / 2, y: 0, z: 0 } }));
    const puffs = [];
    for (let k = 0; k < IMPACT.smoke; k++) puffs.push({ n: createNode({ geometry: smoke, visible: false, sightHidden: true }), ux: 0, uz: 0, out: 0, size: 1, spin: 0, y: 0 });
    const flames = [];
    for (let k = 0; k < IMPACT.flames; k++) flames.push({ n: createNode({ geometry: flame(k), visible: false, sightHidden: true }), dx: 0, dz: 0, size: 1, phase: k * 1.9 });
    addChild(parent, orb, ...rings, ...puffs.map((q) => q.n), ...flames.map((q) => q.n));
    return { t: -1, x: 0, y: 0, z: 0, size: 1, burn: IMPACT.burn, mid: 0.8, fire: null, fade: 0, ship: null, sx: 0, sz: 0, orb, rings, puffs, flames, light: null };
  };
  // The pool's next: one at rest, else the oldest.
  const impactNext = (pool) => {
    let m = pool[0];
    for (let i = 1; i < pool.length; i++) if (pool[i].t < 0 || m.t >= 0 && pool[i].t > m.t) m = pool[i];
    return m;
  };
  // The ship a burst at (x, z) struck, if any.
  // The ship whose own hull (grown by `pad`) is under (x, z), or null: each tested in her own frame, so a burst on one
  // of two lying side by side is never put down to the other.
  const shipAt = (s, x, z, pad = 0.6) => {
    for (let i = 0; i < s.ships.length; i++) {
      const g = s.ships[i].at, dx = x - g.x, dz = z - g.z;
      if (dx * dx + dz * dz > (g.bow + pad) * (g.bow + pad)) continue;
      const sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = dx * sn + dz * cs, c = dx * cs - dz * sn;
      if (Math.abs(a) <= g.bow + pad && Math.abs(c) <= L.shipHalf(g, clamp(a, -g.bow * 0.98, g.bow * 0.98)) + pad) return s.ships[i];
    }
    return null;
  };
  // A burst begun at (x, y, z): its orb's middle `mid` m up, its fire left burning or, with `fire`, beams leaping up and gone
  // (`SPIKED_END.fire`).
  const impactLay = (m, x, y, z, size, mid = 0.8, fire = null) => {
    m.t = 0; m.x = x; m.y = y; m.z = z; m.size = size; m.mid = mid; m.fire = fire; m.burn = fire ? fire.burn : IMPACT.burn;
    for (let i = 0; i < m.puffs.length; i++) {
      const q = m.puffs[i], a = (i + (Math.random() - 0.5) * 0.6) / m.puffs.length * Math.PI * 2;
      q.ux = Math.cos(a); q.uz = Math.sin(a); q.out = IMPACT.out * size * (0.85 + Math.random() * 0.3); q.size = IMPACT.start * size * (0.8 + Math.random() * 0.4);
      q.spin = (Math.random() - 0.5) * 2.4; q.y = 0.25 + Math.random() * 0.2; q.n.rotation.x = Math.random() * 6; q.n.rotation.y = Math.random() * 6;
    }
    for (let i = 0; i < m.flames.length; i++) {
      const f = m.flames[i], a = Math.random() * Math.PI * 2, r = i ? IMPACT.spread * size * (0.4 + Math.random() * 0.6) : 0;
      f.dx = Math.cos(a) * r; f.dz = Math.sin(a) * r; f.size = IMPACT.flame * size * (i ? 0.6 + Math.random() * 0.5 : 1.3);
    }
  };
  // A burst `dt` s on, seen from (ex, ey, ez): how much of its fire is left in `fade`, at rest once it is all over.
  const impactPose = (m, dt, elapsed, ex, ey, ez) => {
    m.t += dt;
    // The orb, turned to the view, exploding outward and fading fast.
    const ko = m.t / IMPACT.orbLife, o = m.orb;
    o.visible = ko < 1;
    if (o.visible) {
      const out = 1 - (1 - ko) * (1 - ko) * (1 - ko), oy = m.y + m.mid, dx = ex - m.x, dy = ey - oy, dz = ez - m.z;
      o.position.x = m.x; o.position.y = oy; o.position.z = m.z;
      o.rotation.y = Math.atan2(dx, dz); o.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz));
      o.scale.x = o.scale.y = IMPACT.orb * m.size * (1 + (IMPACT.orbWide - 1) * out); o.scale.z = 1;
      o.smokeOpacity = IMPACT.flare * (1 - ko) * (1 - ko);
    }
    // The rings rolling out over the ground, the last a soft disc.
    for (let k = 0; k < m.rings.length; k++) {
      const r = m.rings[k], rt = m.t - k * IMPACT.every, kk = rt / IMPACT.ringLife, disc = k === m.rings.length - 1;
      r.visible = rt > 0 && kk < 1;
      if (!r.visible) continue;
      r.position.x = m.x; r.position.y = m.y + 0.06 + k * 0.01; r.position.z = m.z;
      r.scale.x = r.scale.y = m.size * (disc ? 3 + 4 * kk : 1.5 + IMPACT.ringSize * (1 - (1 - kk) * (1 - kk)));
      r.smokeOpacity = disc ? 0.4 * (1 - kk) * (1 - kk) : 0.5 * Math.min(1, kk * 20) * (1 - kk) * (1 - kk);
    }
    // The smoke pushed out, rising and swelling, then shrinking away.
    const ks = Math.min(1, m.t / IMPACT.smokeLife), go = 1 - (1 - ks) * (1 - ks) * (1 - ks), shrink = ks < 0.4 ? 1 : (1 - ks) / 0.6;
    for (let k = 0; k < m.puffs.length; k++) {
      const q = m.puffs[k], n = q.n, r = 0.6 * m.size + (q.out - 0.6 * m.size) * go;
      n.visible = ks < 1;
      if (!n.visible) continue;
      n.position.x = m.x + q.ux * r; n.position.y = m.y + q.y + IMPACT.rise * go; n.position.z = m.z + q.uz * r;
      n.rotation.y += q.spin * dt; n.rotation.x += q.spin * 0.6 * dt;
      n.scale.x = n.scale.y = n.scale.z = q.size * (1 + (IMPACT.swell - 1) * go) * shrink;
    }
    // The fire left burning, flickering, dying down at the end; or the beams, turned to the view, leaping up and sinking away.
    const life = m.t / m.burn, left = m.burn - m.t, F = m.fire, up = F ? 1 - life / F.up : 0, down = F ? (life - F.up) / (1 - F.up) : 0;
    const fade = F ? (up > 0 ? 1 - up * up : Math.max(0, 1 - down * down)) : left > IMPACT.die ? Math.min(1, m.t * 6) : Math.max(0, left / IMPACT.die);
    const wide = F ? F.wide : 1, tall = F ? F.tall : 1;
    for (let k = 0; k < m.flames.length; k++) {
      const f = m.flames[k], n = f.n;
      n.visible = life < 1;
      if (!n.visible) continue;
      const sz = f.size * fade * (1 + BL.blaze.flare(elapsed, f.phase));
      n.position.x = m.x + f.dx; n.position.y = m.y; n.position.z = m.z + f.dz;
      n.scale.x = n.scale.z = sz * wide; n.scale.y = sz * tall * (1.1 + Math.sin(elapsed * 7 + f.phase) * 0.1); n.glow = 1;
      if (F) { n.rotation.y = Math.atan2(ex - n.position.x, ez - n.position.z); n.smokeOpacity = F.clear * fade; }
    }
    m.fade = fade;
    // At rest once all of it is over, the rings and the smoke too.
    if (m.t >= Math.max(m.burn, IMPACT.smokeLife, IMPACT.ringLife + IMPACT.rings * IMPACT.every)) m.t = -1;
  };
  const impactAt = (s, x, y, z, size = 1, quiet = false) => {
    const m = impactNext(s.impacts);
    impactLay(m, x, y, z, size); m.quiet = quiet;
    m.ship = shipAt(s, x, z);
    if (m.ship) { const g = m.ship.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), dx = x - g.x, dz = z - g.z; m.sx = dx * cs - dz * sn; m.sz = dx * sn + dz * cs; }
  };
  const impactsUpdate = (s, dt, elapsed) => {
    for (let i = 0; i < s.impacts.length; i++) {
      const m = s.impacts[i];
      if (m.t < 0) continue;
      // Riding the ship it struck.
      if (m.ship) { const g = m.ship.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw); m.x = g.x + m.sx * cs + m.sz * sn; m.z = g.z - m.sx * sn + m.sz * cs; }
      impactPose(m, dt, elapsed, camera.position.x, camera.position.y, camera.position.z);
      const l = m.light;
      l.x = m.x; l.y = m.y + 1; l.z = m.z; l.level = l.want = m.t >= 0 ? (m.t < 0.3 ? 2.2 : 1.3) * m.fade * m.size : 0;
      if (m.t >= 0) {
        if (!m.quiet) audio.burn(m.fade * m.size, m.x, m.y, m.z);
        if (Math.random() < dt * 10) fx.spawnParticle(FIRE_BITS[(Math.random() * FIRE_BITS.length) | 0], m.x + (Math.random() - 0.5) * 1.6, m.y + 0.6, m.z + (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 0.8, 2 + Math.random() * 2, (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 0.4, 5, -1, -100);
      }
    }
  };
  // A ball bursting on something: the blast heard, fire and sparks, rock thrown up and smoke rolling off it.
  const BURST = { x: 0, y: 0, z: 0 };
  // `size` scales all of it, its loudness too (the wand's fireball let go unheld bursts at half).
  // An iron ball bursting on something: a crack, rock and splinters and a puff of dust, no flash and no fire left.
  const ironBlast = (b) => {
    const G = KM.smash();
    audio.blast(b.x, b.y, b.z, 0.45); audio.hull(b.x, b.y, b.z);
    for (let i = 0; i < 14; i++) { const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 6; fx.spawnParticle(G.rocks[i % G.rocks.length], b.x, b.y + 0.2, b.z, Math.cos(a) * sp, 2 + Math.random() * 5, Math.sin(a) * sp, 0.7 + Math.random() * 0.5, 1, 9); }
    for (let i = 0; i < 6; i++) { const p = fx.spawnParticle(G.dust[i % G.dust.length], b.x + (Math.random() - 0.5), b.y + 0.3, b.z + (Math.random() - 0.5), (Math.random() - 0.5) * 1.2, 0.8 + Math.random(), (Math.random() - 0.5) * 1.2, 0.9 + Math.random() * 0.5, 2, -0.3); if (p) p.smoke = true; }
  };
  // Its sparks and the rock it throws up.
  const impactBits = (fx, x, y, z, size, bits = FIRE_BITS) => {
    const G = KM.smash();
    for (let i = 0, n = Math.round(28 * size); i < n; i++) { const a = Math.random() * Math.PI * 2, sp = (3 + Math.random() * 10) * size; fx.spawnParticle(bits[i % bits.length], x, y + 0.3, z, Math.cos(a) * sp, (3 + Math.random() * 10) * size, Math.sin(a) * sp, 0.6 + Math.random() * 0.7, 9, 9, -100); }
    for (let i = 0, n = Math.round(16 * size); i < n; i++) { const a = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 6) * size; fx.spawnParticle(G.rocks[i % G.rocks.length], x, y + 0.2, z, Math.cos(a) * sp, (6 + Math.random() * 6) * size, Math.sin(a) * sp, 1.2 + Math.random() * 0.7, 9, 14, y - 0.1); }
  };
  const ballBlast = (b, size = 1, quiet = false) => {
    if (!quiet) audio.blast(b.x, b.y, b.z, size);
    impactAt(scene, b.x, b.y, b.z, size, quiet);
    impactBits(fx, b.x, b.y, b.z, size);
  };
  // A ball into the water: the plunge heard, a column of water thrown up, a ring of spray and steam where its fire
  // is quenched.
  const ballPlunge = (b, level) => {
    b.y = level;
    audio.plunge(b.x, b.y, b.z);
    for (let i = 0; i < 16; i++) fx.spawnParticle(WATER_BITS[i % WATER_BITS.length], b.x + (Math.random() - 0.5) * 0.6, level + 0.1, b.z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 2.2, 6 + Math.random() * 7, (Math.random() - 0.5) * 2.2, 1.1 + Math.random() * 0.7, 5, 15, level);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, sp = 3 + Math.random() * 2.5; fx.spawnParticle(WATER_BITS[i % WATER_BITS.length], b.x, level + 0.1, b.z, Math.cos(a) * sp, 2 + Math.random() * 2, Math.sin(a) * sp, 0.7 + Math.random() * 0.4, 5, 12, level); }
    for (let i = 0; i < 6; i++) { const p = fx.spawnParticle(KM.smash().dust[1], b.x + (Math.random() - 0.5), level + 0.3, b.z + (Math.random() - 0.5), (Math.random() - 0.5) * 0.8, 1 + Math.random() * 1.4, (Math.random() - 0.5) * 0.8, 1.4 + Math.random() * 0.8, 1.2); if (p) p.smoke = true; }
  };
  const cannonsUpdate = (s, dt, elapsed) => {
    const cave = people && people.player;
    for (let i = 0; i < s.cannons.length; i++) {
      const c = s.cannons[i];
      c.wait = Math.max(0, c.wait - dt); c.kick = Math.max(0, c.kick - dt * 1.2);
      if (cave && c.seat.sitter === cave && !leaving) {
        // The barrel follows where the view looks (the mouse, a stick or a drag turns the view, as aiming a gun does),
        // eased, no faster than the gun swings, within its arc and its lift.
        const fx0 = camera.target.x - camera.position.x, fy0 = camera.target.y - camera.position.y, fz0 = camera.target.z - camera.position.z, flat = Math.hypot(fx0, fz0);
        if (flat > 1e-4) {
          let want = Math.atan2(fx0, fz0) - c.t.yaw;
          const arc = c.t.arc ?? L.TURRET.arc;
          want = clamp(Math.atan2(Math.sin(want), Math.cos(want)), -arc, arc);
          const lift = clamp(Math.atan2(fy0, flat) + GUN.over, GUN.elev[0], GUN.elev[1]), k = 1 - Math.exp(-GUN.ease * dt);
          // A turret's gun goes right round (`arc` a half turn): it swings the short way, its turn kept within one.
          let turn = want - c.yaw;
          if (arc >= Math.PI) turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          c.yaw += clamp(turn * k, -GUN.turn * dt, GUN.turn * dt); c.elev += clamp((lift - c.elev) * k, -GUN.lift * dt, GUN.lift * dt);
          if (arc >= Math.PI) c.yaw = Math.atan2(Math.sin(c.yaw), Math.cos(c.yaw));
        }
      } else if (s.manned === c) { s.manned = null; c.seat.lockMovement = false; cannonLeave().hidden = true; }
      if ((c.t.guard || keepEvents.towersDefend && c.t.defend) && !c.seat.sitter && s.manned !== c) defendUpdate(s, c, dt);
      // In the gunner's own eyes only the aim's dots show: no cannon, no turret under it.
      // The cannon manned here out of sight, so it never stands in its gunner's view.
      const eyes = s.manned === c && pilot.view === "first-person";
      c.pivot.visible = s.manned !== c;
      // A front turret's merlons hidden while it is manned, and the whole turret in the gunner's own eyes.
      if (s.crowns[i]) { s.crowns[i].visible = s.manned !== c; s.drums[i].visible = s.ladders[i].visible = !eyes; }
      else if (c.t.gallery) { s.towers[c.t.i].visible = !eyes; if (s.shafts[c.t.i]) s.shafts[c.t.i].visible = !eyes; }
      c.pivot.rotation.y = c.t.yaw + c.yaw; c.barrel.rotation.x = -c.elev; c.barrel.position.z = 0.25 - c.kick * c.kick * 1.6;
      placeGunner(c);
    }
    towersUpdate(s, dt);
    sailGuns(s, dt);
    gunnerUpdate(s, dt);
    shipActs(s, dt);
    thorUpdate(s, dt);
    aimUpdate(s, elapsed);
    impactsUpdate(s, dt, elapsed);
    for (let i = 0; i < s.balls.length; i++) {
      const b = s.balls[i], l = b.light;
      ironTrail(b, dt);
      if (!b.on) {
        // The burst's flash dies away on the ball's own light.
        if (b.flash > 0) { b.flash = Math.max(0, b.flash - dt); l.level = l.want = b.flash / 0.35 * 1.6; }
        continue;
      }
      b.t += dt; b.vy -= (b.g || GUN.gravity) * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const n = b.node;
      n.position.x = b.x; n.position.y = b.y; n.position.z = b.z; n.rotation.x = b.t * 9; n.rotation.z = b.t * 6;
      n.scale.x = n.scale.y = n.scale.z = b.iron ? 1 : (b.fire > 1 ? MATCH_SHOT : 1) * (1 + Math.sin(b.t * 31) * 0.12);
      l.x = b.x; l.y = b.y; l.z = b.z; l.level = l.want = b.iron ? 0 : 1;
      if (!b.iron && (b.trail -= dt) <= 0) {
        b.trail = GUN.trail;
        fx.spawnParticle((b.fire === 3 ? BLUE_BITS : FIRE_BITS)[(Math.random() * FIRE_BITS.length) | 0], b.x, b.y, b.z, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.2, 0.35 + Math.random() * 0.3, 6, -0.5, -100);
      }
      // What it meets: stone, timber, a ship or the ground bursts it; water takes it.
      const holed = b.hostile && onBoat(s.ferry, b.x, b.y, b.z), met = holed ? 3 : meets(b.x, b.y, b.z, b.t, b.from), hit = met === 1;
      let done = met !== 0;
      if (holed) holeBoat(s, s.ferry, b);
      else if (hit) {
        if (b.iron) ironBlast(b); else ballBlast(b);
        // A visitor's ball on a red tower.
        const struck = b.hostile ? null : L.turretAt(b.x, b.z, 0.6);
        if (struck && struck.red && b.mine) towerHit(s, struck, b);
        // A raider's ball on the tower held in Cannon Basics.
        if (b.hostile && s.cannon) { const g = s.cannon.g; if (Math.hypot(b.x - g.x, b.z - g.z) < g.r + 1.5 && b.y > g.ground - 1 && b.y < g.floor + L.GALLERY.height + 4) cannonHit(s, b); }
        // BIG BTC's ball on one of Outpost's towers in the siege.
        if (b.hostile && s.siege) siegeHit(s, b);
        // A tower's or a raider's ball on a ship of the fleet; a visitor's on a raider, and among the enemy, who are
        // hurt and flung into the air by it.
        const on = shipAt(s, b.x, b.z);
        if (on) heelShip(on, b.x, b.z);
        if (on && on.sail && (on.sail.remote || on.sw)) noteHit(on, b.x, b.z);
        if (on && b.hostile && on.sail) hullHit(s, on, b);
        else if (on && !b.hostile && !b.echo && on.raid) raidHit(s, on, b);
        else if (on && !b.hostile && !b.echo && b.mine && on.sw) swHit(s, on, b);
        else if (!on && !b.hostile && !b.echo && b.mine) swFort(b);
        if (!b.hostile && !b.echo) s.foes.blast(b.x, b.y, b.z, SHELL.r * (b.iron ? 0.6 : 1), SHELL.damage * shotHarm(b), SHELL.up * (b.iron ? 0.6 : 1), b.mine);
      }
      else if (met === 2) { ballPlunge(b, MEET.level); if (b.mine && !b.echo) swGraze(s, b); }
      if (!done && (b.t > GUN.life || !L.inBounds(b.x, b.z) && b.y <= L.SEA)) { if (b.y <= L.SEA + 0.5) ballPlunge(b, L.SEA); done = true; }
      if (done) { b.on = false; b.echo = false; n.visible = false; b.flash = hit && !b.iron ? 0.35 : 0; if (!hit || b.iron) l.level = l.want = 0; }
    }
  };

  // ---------- the boat ----------
  // Where the boat waits on a first visit: at the islet's dock, its bow toward the castle.
  const berth = () => ({ x: FERRY.islet.x, z: FERRY.islet.z, yaw: Math.atan2(FERRY.quay.x - FERRY.islet.x, FERRY.quay.z - FERRY.islet.z) });
  // And the castle's quay's, its bow toward the islet.
  const quayBerth = () => ({ x: FERRY.quay.x, z: FERRY.quay.z, yaw: Math.atan2(FERRY.islet.x - FERRY.quay.x, FERRY.islet.z - FERRY.quay.z) });
  // And Cold Storj's, along its quay's face on the river's basin north of the pier, bow to the north.
  const storjBerth = () => ({ x: FERRY.storj.x, z: FERRY.storj.z, yaw: 0 });
  // And Outpost Island's, along its east pier's north side, bow out along the pier.
  const outpostBerth = () => ({ x: FERRY.outpost.x, z: FERRY.outpost.z, yaw: Math.PI / 2 });
  // Each boat's own dock, in the order `s.ferries` keeps them: where it waits to begin with, and goes back to sunk.
  const shipyardBerth = () => ({ x: FERRY.shipyard.x, z: FERRY.shipyard.z, yaw: 0 });
  const volcanoBerth = () => ({ x: FERRY.volcano.x, z: FERRY.volcano.z, yaw: 0 });
  const BOAT_HOMES = [berth, quayBerth, storjBerth, outpostBerth, shipyardBerth, volcanoBerth];
  // The visitor's own rowboat as this page keeps it across the keep's door (`world.keepRow`: null for none, unset
  // until they have had one this page life), and when they last rowed it (`rowAt`).
  let rowAt = 0, rowWait = 0, rowUse = 0, rowSent = null;
  const keepRow = (s) => {
    const f = s.myBoat;
    world.keepRow = f && f.state !== "gone" ? { x: f.x, z: f.z, yaw: f.yaw, hits: f.hits, at: rowAt } : null;
  };
  // The visitor's own rowboat put out at (x, z) turned `yaw`, moored, with `hits` holes in it.
  const raiseRow = (s, x, z, yaw, hits = 0) => {
    const f = s.myBoat;
    Object.assign(f, { x, z, yaw, state: "moored", v: 0, w: 0, stroke: 0, swing: null, hits: clamp(hits | 0, 0, HULL.hits - 1), sink: 0 });
    f.seat.lockMovement = false; f.boat.visible = true;
    placeSeat(f);
    rowAt = Date.now(); rowSent = null; rowWait = 0;
    return f;
  };
  // Gone (sunk, tied up at a dock, unused too long): told to the land, out of sight.
  const retireRow = (s) => {
    const f = s.myBoat;
    if (f.state === "gone") return;
    if (f.seat.sitter && people) people.standPlayer(f.seat.sitter);
    f.seat.sitter = null; f.seat.lockMovement = false;
    Object.assign(f, { state: "gone", v: 0, w: 0, swing: null, hits: 0, sink: 0, x: 0, z: L.PARKED + 1000 });
    f.boat.visible = false;
    BL.keepLink.send("ship", { k: "row", off: 1 });
    rowSent = null;
    keepRow(s);
  };
  const restoreRow = (s) => {
    const k = world.keepRow;
    s.askRow = k === undefined;
    if (!k || !Number.isFinite(k.x) || !Number.isFinite(k.z) || !Number.isFinite(k.yaw) || !(Date.now() - k.at < TTL)) { if (k) world.keepRow = null; return; }
    raiseRow(s, k.x, k.z, k.yaw, k.hits);
    rowAt = k.at;
  };
  // Struck down: whoever sits in a boat or at a helm is stood up (the boats stay where they lie; a ship goes, `shareShip`).
  const resetBoats = (s) => {
    for (const f of s.ferries) if (f.seat.sitter) { people.standPlayer(f.seat.sitter); f.seat.lockMovement = false; }
    if (s.myBoat.state === "paddling") s.myBoat.state = "moored";
    if (s.sail) helmDropped(s.sail);
    if (s.gunner) leaveShipGun();
    keepRow(s);
  };
  // The seat on its middle bench, facing the bow, where the boat now lies; its paddler sat on it.
  const placeSeat = (f) => {
    const st = f.seat, sn = Math.sin(f.yaw), cs = Math.cos(f.yaw);
    st.x = f.x + sn * BOAT.rower.z; st.z = f.z + cs * BOAT.rower.z; st.y = f.y + BOAT.rower.y; st.ry = f.yaw;
    st.footFloor = f.y + .12;
    carrySitter(st, sn, cs);
  };
  // How many of the hull's points (keep-layout.js `FERRY.hull`) would stand out of deep water, or in ShipWars' arena during a battle, with the boat at (x, z)
  // turned `yaw`: a move may never add one, so the boat stops at a shore, a deck or a ship and backs away again.
  const aground = (x, z, yaw) => {
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    let n = 0;
    for (const [c, a] of FERRY.hull) { const px = x + c * cs + a * sn, pz = z - c * sn + a * cs; if (!L.navigable(px, pz) || sw.fought && swDepth(px, pz, 0) > 0) n++; }
    return n;
  };
  // How many of the hull's points stand outside the candles' channel (keep-layout.js `LANE`) with the boat at (x, z)
  // turned `yaw`. On a first visit (`scene.lane`, from the first boarding until the visitor steps ashore by the castle
  // island's quay) a move may never add one, so the first crossing keeps between the candles.
  const outLane = (x, z, yaw) => {
    const sn = Math.sin(yaw), cs = Math.cos(yaw);
    let n = 0;
    for (const [c, a] of FERRY.hull) if (!L.inLane(x + c * cs + a * sn, z - c * sn + a * cs)) n++;
    return n;
  };
  // Where its paddler steps out: the nearest dry ground or deck beside the boat a body can stand on, or null.
  const landing = (f, cave) => {
    for (const d of LAND_REACH) for (let k = 0; k < 16; k++) {
      const a = f.yaw + Math.PI / 2 + (k % 2 ? -1 : 1) * Math.floor((k + 1) / 2) * Math.PI / 8, x = f.x + Math.sin(a) * d, z = f.z + Math.cos(a) * d;
      if (L.waterAt(x, z) !== null || L.inWard(x, z)) continue;
      const g = L.supportAt(x, z, L.SEA + STEP_UP);
      if (g < L.SEA + 0.2 || g > L.SEA + STEP_UP || !walkableFor(x, z, x, z, g, cave.bodyHeight, cave)) continue;
      return { x, z, g };
    }
    return null;
  };
  // Space in the boat: beside a dock or a shore it stands its paddler up there, as any seat does (the crew stands them
  // at `walkAt`); out on the water it says where to go.
  // The ship of the Oogas' whose hull the rowboat `f` lies within `GRAB` of, nobody at her helm, or null.
  const GRAB = 9;
  const shipBeside = (f) => {
    for (let i = 0; i < scene.fleet.length; i++) {
      const w = scene.fleet[i], g = w.at, dx = f.x - g.x, dz = f.z - g.z, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = dx * sn + dz * cs, c = dx * cs - dz * sn, ca = clamp(a, -g.bow, g.bow);
      if (w.sail.npc || g.z > L.PARKED || w.at.stand) continue;
      if (w.sail.sink < 0 && !w.sail.seat.sitter && Math.hypot(a - ca, Math.max(0, Math.abs(c) - L.shipHalf(g, ca))) < GRAB) return w;
    }
    return null;
  };
  // Beside the wheel of the ship `w`, to one side of it or the other (`side`), and `ahead` of it, into `DECK_AT`.
  const DECK_AT = { x: 0, z: 0, y: 0 };
  const byWheel = (w, side = 1, ahead = 0) => {
    const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = g.helm.a + (KM.HELM.z + ahead) * w.sail.hs, c = 1.1 * w.sail.hs * side;
    DECK_AT.x = g.x + sn * a + cs * c; DECK_AT.z = g.z + cs * a - sn * c; DECK_AT.y = L.SEA + g.helm.y;
    return DECK_AT;
  };
  const boatAct = (f) => {
    const cave = f && f.seat.sitter;
    if (!cave) return false;
    const spot = landing(f, cave);
    if (!spot) {
      // Alongside one of the Oogas' ships: aboard her, beside her wheel.
      const w = shipBeside(f);
      if (!w) { if (hud) hud.toast(LINES.away); return true; }
      const d = byWheel(w);
      f.seat.walkAt.x = d.x; f.seat.walkAt.z = d.z; f.seat.floor = d.y; f.seat.lockMovement = false;
      hud.toast(w.inst && !w.inst.own ? `You climb aboard ${w.inst.name || "another player"}'s ship. Ride along or man one of her guns.` : "You climb aboard. Take her wheel to sail her.");
      return false;
    }
    f.seat.walkAt.x = spot.x; f.seat.walkAt.z = spot.z; f.seat.floor = spot.g; f.seat.lockMovement = false;
    return false;
  };
  // A rowboat stand's ring opens the boat menu (`boatMenu`); the visitor's own rowboat, moored, is sat in at once.
  const board = (f) => {
    if (!f) return false;
    if (f.stand) { if (f.state !== "moored" || f.seat.sitter || !people) return false; return openBoats(f); }
    return boardRow(f);
  };
  const boardRow = (f, anywhere = false) => {
    if (!f) return false;
    // A stand: the visitor's own rowboat put out from beside it (their old one, wherever it lies, gone).
    if (f.stand) {
      if (f.state !== "moored" || f.seat.sitter || !people) return false;
      if (scene.myBoat.seat.sitter) return false;
      f = raiseRow(scene, f.x, f.z, f.yaw);
    }
    scene.ferry = f;
    if (f.state !== "moored" || !people || !people.sitPlayer(f.seat, anywhere)) return false;
    f.state = "paddling"; f.t = 0; f.v = 0; f.w = 0; f.stroke = 0; f.swing = null;
    f.seat.lockMovement = true;
    if (scene.first) { scene.first = false; scene.lane = true; markVisited(); if (!COARSE) showKeys(); }
    hud.hint(COARSE ? LINES.paddleTouch : LINES.paddle, 5000);
    return true;
  };
  // The free boat moored beside a body at (x, z) with its feet at `feet`, or null.
  const nearBoat = (x, z, feet) => {
    if (!scene || !scene.ferries || feet <= L.SEA - 0.5 || feet >= L.SEA + STEP_UP) return null;
    for (const f of scene.ferries) if (f.state === "moored" && !f.seat.sitter && (Math.hypot(x - f.seat.x, z - f.seat.z) <= BOARD_REACH || !!f.mark && Math.hypot(x - f.mark.x, z - f.mark.z) <= f.mark.r)) return f;
    return null;
  };
  // A stroke of the oars at `k` (0 to 1 round its cycle) at `pull` (0 at rest): swept from the catch, blades in, to the
  // finish, then lifted clear and carried back.
  const row = (r, k, pull) => {
    const drive = k < 0.55, u = drive ? k / 0.55 : (k - 0.55) / 0.45, sweep = (drive ? 0.55 - 1.1 * u : -0.55 + 1.1 * u) * pull, lift = drive ? -0.16 * pull : 0.1 * pull + (1 - pull) * 0.18;
    // Shorter inboard shafts keep the two handles apart and in front of the rower.
    const fitted = r.state === "paddling" && r.seat?.sitter?.parts.loin?.studyWrap;
    const turn = fitted ? .49 + .42 * sweep : sweep, tilt = fitted ? .55 * lift - .11 : lift;
    r.oars[0].scale.x = r.oars[1].scale.x = fitted ? .66 : 1;
    r.oars[0].rotation.y = turn; r.oars[0].rotation.z = tilt;
    r.oars[1].rotation.y = -turn; r.oars[1].rotation.z = -tilt;
  };
  // The paddler's arms with the oars, once the crew has posed them sitting: reaching forward to the handles and
  // pushing them through each stroke.
  const paddleArms = (f) => {
    const cave = f.seat.sitter;
    if (!cave || f.state !== "paddling") return;
    if (cave.parts.loin?.studyWrap) {
      const p = cave.parts, boat = f.boat, root = cave.root.position, sin = Math.sin(f.yaw), cos = Math.cos(f.yaw);
      p.club.visible = p.gun.visible = false;
      // Read the actual handle including the hull's pitch, roll and bob. The seated body only yaws.
      BL.scene.updateLocal(boat);
      for (let i = 0; i < 2; i++) {
        const oar = f.oars[i], side = i ? -1 : 1, m = oar.world;
        BL.scene.updateLocal(oar);
        BL.math.mat4.multiply(m, boat.local, oar.local);
        const dx = m[12] - root.x, dz = m[14] - root.z, grip = -.865 * side;
        const x = m[0] * cos - m[2] * sin, z = m[0] * sin + m[2] * cos;
        BL.oogaRig.grasp(cave, side, dx * cos - dz * sin + grip * x, m[13] - root.y + grip * m[1],
          dx * sin + dz * cos + grip * z, x, m[1], z);
      }
      return;
    }
    const k = f.stroke, drive = k < 0.55, u = drive ? k / 0.55 : (k - 0.55) / 0.45, reach = drive ? u : 1 - u, pull = Math.min(1, (Math.abs(f.v) + Math.abs(f.w) * 3) / FERRY.speed + 0.25);
    for (const [arm, side] of [[cave.parts.armL, 1], [cave.parts.armR, -1]]) {
      if (!arm) continue;
      arm.rotation.x = -1.05 - 0.45 * reach * pull; arm.rotation.z = side * 0.18;
    }
  };
  // The boat where it is this frame, bobbing on the water, its lantern swaying under its hook.
  const poseBoat = (r, x, y, z, yaw, t) => {
    r.boat.position.x = x; r.boat.position.y = y + Math.sin(t * 1.3) * 0.04; r.boat.position.z = z;
    r.boat.rotation.y = yaw; r.boat.rotation.x = Math.sin(t * 1.1) * 0.014; r.boat.rotation.z = Math.sin(t * 0.83) * 0.02;
    r.lantern.rotation.x = Math.sin(t * 1.7) * 0.09; r.lantern.rotation.z = Math.sin(t * 1.3) * 0.07;
    if (r.lamp) {
      const sn = Math.sin(yaw), cs = Math.cos(yaw);
      r.lamp.x = x + sn * BOAT.hook.z; r.lamp.y = y + BOAT.hook.y - 0.45; r.lamp.z = z + cs * BOAT.hook.z;
    }
  };
  // Paddled along the channel between the docks: W and S pull it ahead and back, A and D turn it (on the spot too, as
  // oars do), the view turning with it, anywhere on the water inside the candles round the land's edge; its hull never
  // goes into shallows, a deck or a ship. Left, it lies where it is.
  // How near a dock's stand the visitor's own rowboat must be left to be tied up there (the stand standing for it).
  const SWING = { near: 18 };
  // The boat that counts this frame (`s.ferry`: the one the escorts keep pace with, the castle looses at and whose
  // water and music are heard): the one the visitor sits in, else the one nearest them.
  const pickFerry = (s) => {
    const cave = people && people.player;
    let best = s.ferry, d = Infinity;
    for (const f of s.ferries) {
      if (f.state === "gone") continue;
      if (cave && f.seat.sitter === cave) { s.ferry = f; return; }
      const p = cave ? cave.root.position : pilot.orbit.target, e = Math.hypot(f.x - p.x, f.z - p.z);
      if (e < d) { d = e; best = f; }
    }
    s.ferry = best;
  };
  const ferryUpdate = (s, f, dt, elapsed) => {
    const cave = people && people.player, me = cave && f.seat.sitter === cave, active = f === s.ferry;
    f.t += dt;
    if (f.state === "gone") return;
    if (f.state === "paddling" && !me) {
      f.state = "moored"; f.v = f.w = 0; f.seat.lockMovement = false;
      // Stepped out by the castle island's quay, the first crossing is over and the boat goes where it likes.
      if (s.lane && Math.hypot(f.x - FERRY.quay.x, f.z - FERRY.quay.z) < 15) s.lane = false;
      // Left by one of the docks, it is tied up there and gone (the dock's own rowboat stands for it); anywhere else it
      // lies where it was left, for its owner to come back to.
      if (!f.stand && s.ferries.some((q) => q.stand && Math.hypot(f.x - q.x, f.z - q.z) < SWING.near)) retireRow(s);
      else keepRow(s);
      if (f.state === "gone") return;
    }
    // Sunk by the red towers: it goes under, and is gone (the visitor takes another from a dock).
    if (f.state === "sinking" && (f.sink += dt) > HULL.sink) { retireRow(s); return; }
    if (f.state === "paddling") {
      const axes = pilot.controls.axes, throttle = leaving ? 0 : clamp(axes.y, -1, 1), steer = leaving ? 0 : clamp(axes.x, -1, 1);
      f.v += clamp(throttle * FERRY.speed - f.v, -FERRY.speed / FERRY.ease * dt, FERRY.speed / FERRY.ease * dt);
      const pace = Math.abs(f.v) / FERRY.speed, wantW = -steer * FERRY.turn * (0.45 + 0.55 * Math.min(1, pace));
      f.w += clamp(wantW - f.w, -FERRY.turn * 2.5 * dt, FERRY.turn * 2.5 * dt);
      const ny = f.yaw + f.w * dt, nx = f.x + Math.sin(ny) * f.v * dt;
      const nz = f.z + Math.cos(ny) * f.v * dt, was = aground(f.x, f.z, f.yaw), lane = s.lane && me, out = lane ? outLane(f.x, f.z, f.yaw) : 0;
      let turned = 0, kept = false;
      if (aground(nx, nz, ny) <= was && !(kept = lane && outLane(nx, nz, ny) > out)) { turned = ny - f.yaw; f.x = nx; f.z = nz; f.yaw = ny; }
      else if (aground(f.x, f.z, ny) <= was && !(lane && outLane(f.x, f.z, ny) > out)) { turned = ny - f.yaw; f.yaw = ny; f.v = 0; }
      else { f.v = 0; f.w = 0; }
      if (kept && elapsed - s.hinted > 4) { s.hinted = elapsed; hud.hint(LINES.lane, 3200); }
      if (turned) { pilot.orbit.yaw += turned; pilot.orbit.tYaw += turned; }
      const work = Math.max(pace, Math.abs(f.w) / FERRY.turn * 0.7), prev = f.stroke;
      if (work > 0.02) {
        f.stroke = (f.stroke + dt / STROKE * (0.4 + 0.6 * work) * (f.v < -0.05 ? -1 : 1)) % 1;
        if (f.stroke < 0) f.stroke += 1;
        if (prev < 0.02 && f.stroke >= 0.02) audio.wash(f.x, f.y, f.z);
      }
      row(f, f.stroke, work > 0.02 ? Math.max(0.3, work) : 0);
      if (active) audio.wake(pace, f.x, f.y, f.z);
    } else { row(f, 0, 0); if (active) audio.wake(0, f.x, f.y, f.z); }
    // The rowing music while the visitor sits in the boat, faded out as they get out or leave.
    if (active) audio.rowing((f.state === "paddling" || !!s.sail) && !leaving, s.lane);
    // Holed, it rides lower for each hit and burns; sinking, it tips and goes under.
    const under = f.sink / HULL.sink;
    poseBoat(f, f.x, f.y - f.hits * HULL.low - under * under * HULL.deep, f.z, f.yaw, elapsed);
    if (f.sink > 0) { f.boat.rotation.z += under * HULL.tip; f.boat.rotation.x += under * 0.3; }
    for (let i = 0; i < f.fires.length; i++) {
      const n = f.fires[i];
      n.visible = f.hits > i && under < 0.6;
      if (n.visible) n.scale.x = n.scale.y = n.scale.z = HULL.flame * (1 + Math.sin(elapsed * 23 + i * 2.1) * 0.14 + Math.sin(elapsed * 41 + i) * 0.08);
    }
    placeSeat(f);
  };
  // What each says when tapped from afar (Frey's are `FREY_LINES`).
  const GUARD_LINES = {
    shipwright: ["Mind the wet tar.", "Forty winters at this bench, and she still leaks.", "Oak, iron and patience. And bananas.", "Ships on your left, guns on your right, work at my counter.", "Red sails in the west. I don't like it.", "A ship is only as good as the hand on her wheel."],
    armorer: ["Sword on your left, wand on your right.", "A blade is only as good as the arm that swings it.", "Bananas for steel. A fair trade.", "Mind the maul. It minds nobody."],
    bluemage: ["Come closer, traveller.", "Cold keeps what fire forgets.", "Mind the ice."],
    smith: ["Mind the sparks.", "Hot iron doesn't wait.", "A blade is only as good as its quench."],
    alchemist: ["Don't touch the green one.", "Every star has its herb.", "Mind the fumes, dear."]
  };
  // What each says of themselves as the pointer passes over them.
  const GUARD_TIPS = {
    frey: "Frey, the shieldmaiden · speak with her", shipwright: "Old Gunnar, the shipwright · ships, upgrades and work", armorer: "Aras-Son, the armorer · weapons for bananas",
    bluemage: "The Blue Mage · speak with him",
    smith: "Thorvald, the swordsmith · talk to him", alchemist: "Ylva, the alchemist · talk to her"
  };
  // Whoever is near enough to talk to; Frey only at the castle, and not while she warns them off.
  const freyAtCourt = (s) => s.frey.spot === L.FREY_SPOTS.court;
  const nearGuard = (x, z, feet) => {
    if (!scene) return null;
    for (const g of scene.guards) if ((g.at !== L.FREY || freyAtCourt(scene) && scene.frey.calm) && Math.hypot(x - g.at.x, z - g.at.z) < g.at.talk && Math.abs(feet - (g.at.y || 0)) < 1.5) return g;
    return null;
  };
  // Frey's quest, in the window (`talk`), by where it stands.
  const FREY_TALK = {
    ask: [
      { text: "A new face at the drawbridge! I am Frey. I have stood watch before this castle since the old fleet went down." },
      { text: "I lost something dear on the small island where you came in: an orange crystal, glowing like an ember. It lies on the back of the small island, past the portal you came through." },
      { text: "Bring it back to me and I'll tell you how to arm yourself. Will you go?", choices: [{ label: "Accept", value: "accept", main: true }, { label: "Decline", value: "decline" }] }
    ],
    active: [{ text: "The crystal lies on the back of the small island, behind the portal. Row back over and bring it to me. Mind the skeletons." }],
    carrying: [
      { text: "My crystal! You found it. You have my thanks, friend." },
      { text: "Now, to the shipyard. Cross the drawbridge into the courtyard, go out over the west bridge and down the stairs. The Armory is the hall on your left, and Aras-Son keeps its counter. Tell him Frey sent you, and he'll give you a sword." }
    ],
    reward: [{ text: "Aras-Son keeps the Armory at the shipyard: over the drawbridge, through the courtyard, over the west bridge, down the stairs and on your left. Tell him Frey sent you." }],
    done: [{ text: "That sword suits you. The skeletons on the small island pay in bananas, and Aras-Son will raise your blade for them, or sell you a heavier one." }]
  };
  // Her second, once Clear the Lanes is done, and the blue mage's, in the same words' places.
  const YES_NO = [{ label: "Accept", value: "accept", main: true }, { label: "Decline", value: "decline" }];
  const DICE_TALK = {
    citadel: {
      open: [
        { text: "Old Gunnar tells me you cleared the lanes. Then you're ready for something older than his ships." },
        { text: "In the Alchemy Room, on the keep's third level, stands a great cauldron. Brew twelve words in it, in their right order, and it gives up the Citadel Dice: thrown anywhere in Valhodl, it opens a portal back to this island." },
        { text: "The words are hidden in the ice of Cold Storj. The cauldron will tell you how to find them. Will you go?", choices: YES_NO }
      ],
      active: [{ text: "The cauldron stands in the Alchemy Room, on the keep's third level. Begin the Twelve Words there, and win the Citadel Dice." }]
    },
    frost: {
      locked: [{ text: "See me after you complete the Clear the Lanes quest." }],
      open: [
        { text: "So you are the one who cleared the lanes. I have watched your sails from this dock." },
        { text: "Beneath Cold Storj, past the bridge and the village of ice, the Frost Warden keeps a blue die. Thrown anywhere in Valhodl, it opens a portal back to this dock." },
        { text: "His gate has been shut to you. Say the word and it will open. Will you face him?", choices: YES_NO }
      ],
      active: [{ text: "His gate stands open to you now. Go in by the great cave, down into the dark and over the bridge. Beat the Frost Warden, and the blue die is yours." }],
      done: [{ text: "You have the blue die, and the Frost Warden has a sore head. Throw it whenever you want this dock under your feet." }]
    }
  };
  const DICE_HINT = { citadel: "Go to the cauldron in the Alchemy Room, on the keep's third level", frost: "Go down into the caves beneath Cold Storj" };
  // The quest `id` that opens a dice, spoken of by whoever gives it.
  const talkDice = (g, id, onDecline, onClose) => {
    const at = quests.diceOffer(id);
    return talk.show(g.at.name, DICE_TALK[id][at === "owned" ? "done" : at], (answer) => {
      if (answer === "accept" && quests.diceOffer(id) === "open" && quests.accept(id)) { questStarted(id); hud.hint(DICE_HINT[id], 7000); }
      else if (answer === "decline") onDecline();
    }, () => { onClose(); if (pilot) pilot.setMenuOpen(false); });
  };
  // Old Gunnar's two lessons, Cannon Basics and then Red Sails: his pitch for each (`ask`) and what he says as it is handed
  // in (`report`). Under way, his Quests tab says what to do.
  const LESSONS = {
    cannon: {
      ask: [
        { text: "You've the look of someone who wants a deck under their feet. Old Gunnar's the name. Every keel in this yard has had my mallet on it, and I say who sails them." },
        { text: "But nobody takes a ship of mine who can't work a gun. Take the rowboat moored along this quay, just south of the pier, and row out to Outpost Island, north of Cold Storj." },
        { text: "You won't go alone: two of my longships will sail as your escort, one on each side of you, and fire on any raider that comes for you on the way." },
        { text: COARSE ? "Climb one of its towers to the cannon at the top. Tap CANNON beside it to man it, look to aim it and tap FIRE. Raiders will come for that tower, one at a time."
          : "Climb one of its towers to the cannon at the top. Pressing Space Bar beside it mans it, the mouse aims it and a click fires. Raiders will come for that tower, one at a time." },
        { text: "Sink three of them before they bring the tower down, and come back and tell me. Will you go?", choices: [{ label: "Accept", value: "accept", main: true }, { label: "Decline", value: "decline" }] }
      ],
      report: [
        { text: "Three raiders on the bottom! Even my old ears heard the guns from here. You can work a cannon." },
        { text: "Come and talk to me again. I've a ship for you to try." }
      ]
    },
    sails: {
      ask: [
        { text: "You held that tower. Now let's see what you do with a deck under you." },
        { text: COARSE ? "Start small. The little longship along the north side of the pier, straight out from my hall, is yours to try: walk out to the wheel on her deck and take it. The left stick sails and steers her."
          : "Start small. The little longship along the north side of the pier, straight out from my hall, is yours to try: walk out to the wheel on her deck and take it. W and S sail her, A and D steer." },
        { text: COARSE ? "Tap the water off either side and that side's guns fire, one after another. Her four buttons are full sail, a quick repair, a smoke screen and her ram. Or mend her at a glowing ring on her deck."
          : "Her guns follow your mouse: point at the water off either side and click, and that side fires, one gun after another. Keys 1 to 4 are her full sail, a quick repair, a smoke screen and her ram. Or mend her at a glowing ring on her deck." },
        { text: "There are three raiders out to sea in the west, under red sails. Sink all three, come back and tell me, and any small longship is yours to sail. Will you go?", choices: [{ label: "Accept", value: "accept", main: true }, { label: "Decline", value: "decline" }] }
      ],
      report: [
        { text: "All three sunk! I saw the smoke from here. You can handle a ship." },
        { text: "Any small longship is yours to sail now. Want a bigger ship, or a better one? I sell them, and I've more work for a good hand at the guns." },
        { text: "And Aras-Son was asking after you, in the Armory across the stairs. Go and see him; he has work for a fighter." }
      ]
    }
  };
  // Whether Red Sails' raiders are wanted on the water: from the quest's taking until she is sunk.
  const redWanted = () => { const at = quests.stage("sails"); return at === "helm" || at === "hunt"; };
  // Old Gunnar's shipwright's hall: one window (`#keep-yard`) with a tab each for ships, upgrades and quests, opened on
  // one of them (`open(tab)`). Ships: the boats and ships of the yard, what each is, its price and the ship and
  // player level it asks (keep-progress.js `SHIP_BUY`). Upgrades: each ship the visitor sails, its hull, guns and sails
  // ranks with what the next does, its price and ship level (`UPGRADES`), then fireballs for the guns (`FIRE_SHOT`).
  // Quests: his quests in turn (`GUNNAR`), each with what it asks, what it pays, how far along it is and the ship
  // level it waits on, taken on and handed in here as by talking to him. Opened on one of his hall's rings
  // (keep-layout.js `STALL.rings`, its `id` for `tab`), it shows what that ring sells and nothing else. It looks as that
  // hall does (keep-stall.js `menu`, style.css `.keep-yard`), each thing sold there shown as it turns there in light.
  const YARD_NAMES = { small: "Small longship", large: "Great longship", galleon: "Galleon" }, UP_NAMES = { hull: "Hull", guns: "Guns", sails: "Sails" };
  const SHIP_ABOUT = {
    small: "Hull 3 · two guns a side · quick and handy. Yours for Old Gunnar's Cannon Basics.",
    large: "Hull 8 · four guns a side · faster than she looks, a heavier broadside.",
    galleon: "Hull 13 · eight guns a side · slow to turn, the heaviest broadside afloat."
  };
  const UP_ABOUT = { hull: "+1 hull point a rank", guns: "15% quicker reload a rank", sails: "5% more speed a rank" };
  const GEAR_NAMES = { thor: "Thor's Light" };
  const GEAR_ABOUT = { thor: "A fifth helm ability (key 5): lightning strikes every enemy ship within your guns' range three times, 30% of its hull in all. Ready again 5 minutes after." };
  const SHOT_NAMES = { ship: "Fireballs for your ship's guns", cannon: "Fireballs for the cannons you man" };
  const SHOT_ABOUT = { ship: "Every ship you sail fires fireballs: twice an iron ball's harm, and they leave fire burning.", cannon: "The turrets' and towers' cannons you man fire fireballs: twice an iron ball's harm, and fire left burning." };
  // Whether the visitor sails class `cls`: the small longship once Cannon Basics is done, the larger once bought.
  const sails = (cls) => cls === "small" ? quests.stage("cannon") === "done" : progress.state.ships.includes(cls);
  // What each ring of his hall sells, and of the Armory, as its hints name it.
  const RING_NAMES = { "ship:small": YARD_NAMES.small, "ship:large": YARD_NAMES.large, "ship:galleon": YARD_NAMES.galleon, "up:hull": "Hull upgrades", "up:guns": "Gun upgrades", "up:sails": "Sail upgrades", "shot:ship": SHOT_NAMES.ship, "shot:cannon": SHOT_NAMES.cannon, "gear:thor": GEAR_NAMES.thor, "arm:sword": "Sword", "arm:axe": "Maul", "arm:wand": "Wand", "arm:die": "Teleportation Dice" };
  const need = (ship, level) => [ship > 1 ? `ship level ${ship}` : "", level > 1 ? `player level ${level}` : ""].filter(Boolean).join(" and ");
  // What an item asks, shown whether it is met or not: "Needs …" until it is, then "… ✓".
  const asks = (ok, what) => !what ? "" : ok ? `${what[0].toUpperCase()}${what.slice(1)} ✓` : `Needs ${what}.`;
  const yard = (() => {
    let dialog = null, list = null, purseEl = null, note = null, close = null, tabs = null, onClose = null, tab = "ships";
    const ONE_NOTES = { ship: "ships", up: "upgrades" };
    const NOTES = { ships: "A ship bought is yours wherever she lies: take her wheel.", upgrades: "An upgrade fits every ship of its class you take the helm of.", quests: "Only your own guns count: a ship you sail or a cannon you man." };
    // What the thing `id` is in light, as over its ring (keep-stall.js `holo`), drawn once and kept, `big` for a ring's own window.
    const HOLO_PX = 180, HOLO_VIEW = { fov: 12, dist: 10, fill: 0.86, tilt: 0.24 }, HOLO_TURN = { ship: -1.05, "up:hull": -1.05, "up:sails": -0.7, "up:guns": -0.75, shot: 0.25, gear: 0.45, arm: -1.3 }, HOLO_ROLL = 0.75, HOLOS = BL.models.scopedMap ? BL.models.scopedMap() : new Map();
    const frame = (canvas, cls = "") => { const box = document.createElement("span"); box.className = `keep-wright-pic${cls}`; box.setAttribute("aria-hidden", "true"); box.append(canvas); return box; };
    const holoPicture = (id, big = false) => {
      let source = HOLOS.get(id);
      if (!source) {
        source = document.createElement("canvas");
        const V = HOLO_VIEW, draw = BL.iconRenderer.createRenderer(source, { width: HOLO_PX, height: HOLO_PX, transparent: true }), light = BL.keepStall.holo(id), geometry = { ...light, glass: 0, faces: light.faces.map((f) => ({ ...f, emissive: 0.6 })) }, v = geometry.verts, turn = HOLO_TURN[id] ?? HOLO_TURN[id.split(":")[0]], roll = id.startsWith("arm:") ? HOLO_ROLL : 0;
        const c1 = Math.cos(turn), s1 = Math.sin(turn), c2 = Math.cos(V.tilt), s2 = Math.sin(V.tilt), c3 = Math.cos(roll), s3 = Math.sin(roll);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i < v.length; i += 3) {
          const a = v[i] * c1 + v[i + 2] * s1, b = v[i + 1] * c2 - (v[i + 2] * c1 - v[i] * s1) * s2, x = a * c3 - b * s3, y = a * s3 + b * c3;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        const fit = V.fill * 2 * Math.tan(V.fov * Math.PI / 360) * V.dist / Math.max(x1 - x0, y1 - y0);
        const top = createNode({ position: { x: -(x0 + x1) / 2 * fit, y: -(y0 + y1) / 2 * fit, z: 0 }, rotation: { x: 0, y: 0, z: roll }, scale: { x: fit, y: fit, z: fit } }), lean = createNode({ rotation: { x: V.tilt, y: 0, z: 0 } }), cam = createCamera({ fov: V.fov, near: 0.1, far: 20 });
        addChild(top, lean); addChild(lean, createNode({ geometry, rotation: { x: 0, y: turn, z: 0 } }));
        cam.position.x = cam.position.y = 0; cam.position.z = V.dist; cam.target.x = cam.target.y = cam.target.z = 0;
        draw.render(top, cam); draw.dispose();
        HOLOS.set(id, source);
      }
      const c = document.createElement("canvas"); c.width = source.width; c.height = source.height; c.getContext("2d").drawImage(source, 0, 0);
      return frame(c, big ? " keep-wright-pic-big" : "");
    };
    const rune = (seed) => { const c = document.createElement("canvas"); BL.keepStall.menu.rune(c, seed); return frame(c, " keep-wright-pic-rune"); };
    const textIn = (cls, text) => { const n = document.createElement("span"); n.className = cls; n.textContent = text; return n; };
    const row = (pic, name, about, needs, price, label, data, enabled) => {
      const li = document.createElement("li"), info = document.createElement("div"), act = document.createElement("div"), b = document.createElement("button");
      info.className = "keep-wright-info"; act.className = "keep-wright-act";
      b.type = "button"; b.textContent = label; b.disabled = !enabled;
      Object.assign(b.dataset, data);
      info.append(textIn("keep-wright-name", name), textIn("keep-wright-about", about), textIn("keep-wright-needs", needs)); act.append(textIn("keep-wright-price", price), b); li.append(pic, info, act);
      return li;
    };
    const caption = (text) => { const li = document.createElement("li"); li.className = "keep-wright-caption"; li.textContent = text; return li; };
    // An upgrade's rank, or a weapon's level (`what`), after its name: three round shields, as many lit.
    const ranked = (li, n, what = "Rank") => { const box = document.createElement("span"); box.className = "keep-wright-ranks"; box.setAttribute("role", "img"); box.setAttribute("aria-label", `${what} ${n} of 3`); for (let i = 0; i < 3; i++) { const p = document.createElement("i"); if (i < n) p.dataset.lit = "true"; box.append(p); } li.querySelector(".keep-wright-name").append(box); return li; };
    const shipRow = (cls, have, big) => {
      const pic = holoPicture(`ship:${cls}`, big);
      if (cls === "small") return row(pic, YARD_NAMES.small, SHIP_ABOUT.small, sails("small") ? "" : "Finish Old Gunnar's Cannon Basics to sail her.", "", sails("small") ? "Yours" : "Cannon Basics", {}, false);
      if (progress.state.ships.includes(cls)) return row(pic, YARD_NAMES[cls], SHIP_ABOUT[cls], "", "", "Owned", {}, false);
      const B = debugGate(PROG.canBuyShip(progress.state, cls));
      return row(pic, YARD_NAMES[cls], SHIP_ABOUT[cls], asks(B.ok, need(B.ship, B.level)), `${BL.game.formatLarge(B.price)} bananas`, !B.ok ? "Locked" : have < B.price ? `Need ${BL.game.formatLarge(B.price - have)}` : "Buy", { ship: cls }, B.ok && have >= B.price);
    };
    const drawShips = (have) => {
      list.append(row(rune(0), "Rowboat", "Paddled by hand · no guns. One waits at every dock.", "", "", "Yours", {}, false));
      for (const cls of PROG.SHIP_CLASSES) list.append(shipRow(cls, have));
    };
    // The next rank of the upgrade `id` for ship `cls`; in the upgrade's own window (`alone`), under the ship's name and picture.
    const upRow = (cls, id, have, alone = false) => {
      const at = PROG.rankOfUpgrade(progress.state, cls, id), n = debugGate(PROG.nextUpgrade(progress.state, cls, id, true)), pic = holoPicture(alone ? `ship:${cls}` : `up:${id}`), name = alone ? YARD_NAMES[cls] : UP_NAMES[id], about = alone ? "" : UP_ABOUT[id];
      if (!n) return ranked(row(pic, name, about, "", "", "Max", {}, false), at);
      return ranked(row(pic, name, about, n.ok ? `Rank ${n.rank}: ship level ${n.ship} ✓` : `Rank ${n.rank} needs ship level ${n.ship}.`, `${BL.game.formatLarge(n.price)} bananas`, !n.ok ? "Locked" : have < n.price ? `Need ${BL.game.formatLarge(n.price - have)}` : `Rank ${n.rank}`, { up: `${cls}:${id}` }, n.ok && have >= n.price), at);
    };
    const shotRow = (kind, have, big) => {
      const pic = holoPicture(`shot:${kind}`, big);
      if (progress.state.shot.includes(kind)) return row(pic, SHOT_NAMES[kind], SHOT_ABOUT[kind], "", "", "Owned", {}, false);
      const F = debugGate(PROG.canFireShot(progress.state, kind));
      return row(pic, SHOT_NAMES[kind], SHOT_ABOUT[kind], asks(F.ok, need(F.ship, F.level)), `${BL.game.formatLarge(F.price)} bananas`, !F.ok ? "Locked" : have < F.price ? `Need ${BL.game.formatLarge(F.price - have)}` : "Buy", { shot: kind }, F.ok && have >= F.price);
    };
    // A sailing weapon for the helm (keep-progress.js `GEAR`).
    const gearRow = (id, have, big) => {
      const pic = holoPicture(`gear:${id}`, big);
      if (progress.state.gear.includes(id)) return row(pic, GEAR_NAMES[id], GEAR_ABOUT[id], "", "", "Owned", {}, false);
      const G = debugGate(PROG.canBuyGear(progress.state, id));
      return row(pic, GEAR_NAMES[id], GEAR_ABOUT[id], asks(G.ok, need(G.ship, G.level)), `${BL.game.formatLarge(G.price)} bananas`, !G.ok ? "Locked" : have < G.price ? `Need ${BL.game.formatLarge(G.price - have)}` : "Buy", { gear: id }, G.ok && have >= G.price);
    };
    const NO_SHIP = "No ship of yours to upgrade yet: Old Gunnar's Cannon Basics gives you the small longship.";
    const drawUpgrades = (have) => {
      let any = false;
      for (const cls of PROG.SHIP_CLASSES) {
        if (!sails(cls) && !DEBUG_BUY) continue;
        any = true;
        list.append(caption(YARD_NAMES[cls]));
        for (const id of PROG.UPGRADE_IDS) list.append(upRow(cls, id, have));
      }
      if (!any) list.append(caption(NO_SHIP));
      list.append(caption("Cannon shot"));
      for (const kind of PROG.SHOT_KINDS) list.append(shotRow(kind, have));
      list.append(caption("Sailing weapons"));
      for (const id of PROG.GEAR_IDS) list.append(gearRow(id, have));
    };
    // What one ring sells, `kind` and which: an upgrade, for each ship the visitor sails.
    const drawOne = (kind, id, have) => {
      if (kind === "ship") list.append(shipRow(id, have, true));
      else if (kind === "shot") list.append(shotRow(id, have, true));
      else if (kind === "gear") list.append(gearRow(id, have, true));
      else {
        const mine = PROG.SHIP_CLASSES.filter((cls) => sails(cls) || DEBUG_BUY), li = document.createElement("li"), info = document.createElement("div");
        info.className = "keep-wright-info"; info.append(textIn("keep-wright-name", UP_NAMES[id]), textIn("keep-wright-about", UP_ABOUT[id])); li.append(holoPicture(`up:${id}`, true), info); list.append(li);
        if (!mine.length) list.append(caption(NO_SHIP));
        for (const cls of mine) list.append(upRow(cls, id, have, true));
      }
    };
    const drawQuests = () => {
      GUNNAR.forEach((G, i) => {
        const pic = rune(i + 1);
        const q = QUEST_BY_ID.get(G.id), at = quests.stage(G.id), offer = gunnarOffer(G.id), pay = `${BL.game.formatLarge(PROG.QUEST_XP[G.id])} XP · ${BL.game.formatLarge(PROG.QUEST_XP[G.id])} ship XP${PROG.QUEST_BANANAS[G.id] ? ` · ${BL.game.formatLarge(PROG.QUEST_BANANAS[G.id])} bananas` : ""}`;
        if (at === "done") { list.append(row(pic, q.title, q.text.done, "", "", "Done", {}, false)); return; }
        if (at === "report") { list.append(row(pic, q.title, q.text.report, `Pays ${pay}.`, "", "Hand in", { report: G.id }, true)); return; }
        if (G.lesson && at) { list.append(row(pic, q.title, q.text[at], `${at === "hunt" && scene ? `${world.keepRedSunk.length} of ${scene.redShips.length} sunk · pays` : "Pays"} ${pay}.`, "", "Under way", {}, false)); return; }
        if (at === "hunt") { list.append(row(pic, q.title, q.text.hunt, `${G.parts ? `${haul.part(G.id, "red")} of ${G.parts.red} red · ${haul.part(G.id, "black")} of ${G.parts.black} black` : `${haul.count(G.id)} of ${G.need}`} · pays ${pay}.`, "", "Under way", {}, false)); return; }
        if (G.siege && (at === "sail" || at === "battle")) { const Q = scene && scene.siege; list.append(row(pic, q.title, q.text[at], `${Q ? `${Q.standing} of ${Q.towers.length} towers standing · ` : ""}Pays ${pay}.`, "", "Under way", {}, false)); return; }
        const level = PROG.canTakeQuest(progress.state, G.id), why = `${offer === "after" ? `After ${QUEST_BY_ID.get(G.after).title}. ` : ""}${level.ship ? `${asks(level.ok, `ship level ${level.ship}`)} ` : ""}Pays ${pay}.`;
        list.append(row(pic, q.title, G.offer, why, "", offer === "open" ? "Accept" : "Locked", { take: G.id }, offer === "open"));
      });
    };
    const draw = () => {
      const have = purse.bananas;
      purseEl.textContent = `Ship level ${progress.shipLevel} of ${PROG.SHIP_CAP} · player level ${progress.level} · ${BL.game.formatLarge(have)} banana${have === 1 ? "" : "s"}`;
      const [kind, one] = tab.split(":");
      for (const b of tabs) b.setAttribute("aria-selected", String(b.dataset.station === tab));
      tabs[0].parentNode.hidden = !!one;
      note.textContent = NOTES[one ? ONE_NOTES[kind] : tab] || "";
      list.replaceChildren();
      if (one) drawOne(kind, one, have); else if (tab === "ships") drawShips(have); else if (tab === "upgrades") drawUpgrades(have); else drawQuests();
    };
    const click = (e) => {
      const b = e.target.closest("button");
      if (!b || b.disabled) return;
      const D = b.dataset;
      if (D.up) {
        const [cls, id] = D.up.split(":");
        if (progress.upgrade(cls, id)) { hud.toast(`${YARD_NAMES[cls]}: ${UP_NAMES[id]} upgraded to rank ${PROG.rankOfUpgrade(progress.state, cls, id)} of 3.`); if (audio) audio.click(false); }
      } else if (D.ship) {
        if (progress.buyShip(D.ship)) { hud.toast(`The ${YARD_NAMES[D.ship].toLowerCase()} is yours: take her wheel wherever she lies.`); if (audio) audio.quest(); }
      } else if (D.shot) {
        if (progress.buyShot(D.shot)) { hud.toast(`${SHOT_NAMES[D.shot]}: bought.`); if (audio) audio.quest(); }
      } else if (D.gear) {
        if (progress.buyGear(D.gear)) { hud.toast(`${GEAR_NAMES[D.gear]} is yours: press 5 at a helm to call it down.`); if (audio) audio.quest(); }
      } else if (D.take) gunnarTake(D.take);
      else if (D.report) gunnarHandIn(D.report);
      draw();
    };
    const pick = (e) => { const b = e.target.closest("button[data-station]"); if (b) { tab = b.dataset.station; draw(); list.scrollTop = 0; } };
    const shut = () => { if (dialog && dialog.open) dialog.close(); };
    const closed = () => { if (onClose) { const f = onClose; onClose = null; f(); } };
    const outside = (e) => { if (e.target === dialog) shut(); };
    return {
      kit: { HOLO_PX, frame, holoPicture, textIn, row, ranked },
      get shown() { return !!dialog && dialog.open; },
      open(on, after) {
        if (dialog && dialog.open) return;
        dialog = document.getElementById("keep-yard"); list = document.getElementById("keep-yard-list"); purseEl = document.getElementById("keep-yard-purse"); close = document.getElementById("keep-yard-close"); note = document.getElementById("keep-yard-note");
        tabs = [...dialog.querySelectorAll("button[data-station]")];
        tab = on || "ships"; onClose = after;
        list.addEventListener("click", click); close.addEventListener("click", shut); dialog.addEventListener("close", closed); dialog.addEventListener("click", outside);
        for (const b of tabs) b.addEventListener("click", pick);
        draw(); dialog.showModal(); BL.keepStall.menu.dress(dialog);
      },
      dispose() {
        if (!dialog) return;
        list.removeEventListener("click", click); close.removeEventListener("click", shut); dialog.removeEventListener("close", closed); dialog.removeEventListener("click", outside);
        for (const b of tabs) b.removeEventListener("click", pick);
        onClose = null; shut(); dialog = list = purseEl = close = note = tabs = null;
      }
    };
  })();
  // A station's window, opened with the Ooga held still until it closes.
  const openStation = (tab) => {
    if (!pilot || talk.open || yard.shown) return false;
    if (tab.startsWith("arm:")) return openShop(tab.slice(4));
    pilot.setMenuOpen(true);
    yard.open(tab, () => { if (pilot) pilot.setMenuOpen(false); });
    return true;
  };
  // The boat menu (`#keep-boats`): opened from the white ring beside any dock's rowboat (`board`), a row for each boat
  // the visitor might take, those they may not yet greyed out with what it takes (`mayTake`, the same rules a helm
  // keeps). Choosing one puts them at its oars or its helm (`launch`), the Ooga held still while it is open. Under them,
  // every other player's ship at sea (`shipsOut`), read again every `SEEK` s while it is open, each to be joined (`joinShip`).
  const boatMenu = (() => {
    const SEEK = 1;
    let dialog = null, list = null, close = null, from = null, onClose = null, wait = 0, shownKey = null;
    const caption = (text) => { const li = document.createElement("li"); li.className = "keep-wright-caption"; li.textContent = text; return li; };
    // The ships at sea, after the visitor's own: drawn again only when what they say has changed, the button the
    // keyboard is on found again.
    const atSea = () => {
      const out = shipsOut(), key = JSON.stringify(out);
      if (key === shownKey) return;
      shownKey = key;
      const held = document.activeElement && list.contains(document.activeElement) ? document.activeElement.dataset.join : null;
      for (const li of list.querySelectorAll("[data-sea]")) li.remove();
      const rows = [caption("Ships at sea")];
      for (const q of out) {
        const li = row(`${q.name}'s ${YARD_NAMES[q.k].toLowerCase()}`, `${q.helm ? "Under sail" : "At anchor"} · ${q.crew ? `${q.crew} aboard` : "nobody aboard"} · hull\u00a0${q.hull}%`, "", "Join", "", true), b = li.querySelector("button");
        delete b.dataset.boat; b.dataset.join = q.key; b.setAttribute("aria-label", `Join ${q.name}'s ship`);
        rows.push(li);
      }
      if (!out.length) { const li = document.createElement("li"); li.className = "keep-boats-none"; li.textContent = "No other ships are at sea right now."; rows.push(li); }
      for (const li of rows) li.dataset.sea = "";
      list.append(...rows);
      if (held) { const b = [...list.querySelectorAll("[data-join]")].find((q) => q.dataset.join === held); (b || close).focus(); }
    };
    const row = (name, about, needs, label, kind, enabled) => {
      const li = document.createElement("li"), info = document.createElement("div"), n = document.createElement("span"), a = document.createElement("span"), r = document.createElement("span"), act = document.createElement("div"), b = document.createElement("button");
      info.className = "keep-wright-info"; act.className = "keep-wright-act"; n.className = "keep-wright-name"; n.textContent = name;
      a.className = "keep-wright-about"; a.textContent = about;
      r.className = "keep-wright-needs"; r.textContent = needs;
      b.type = "button"; b.textContent = label; b.disabled = !enabled; b.dataset.boat = kind;
      if (!enabled) li.className = "keep-boat-locked";
      info.append(n, a, r); act.append(b); li.append(info, act);
      return li;
    };
    const draw = () => {
      list.textContent = ""; shownKey = null; wait = SEEK;
      list.append(caption("Your ships"));
      list.append(row("Rowboat", "Paddled by hand · no guns. One waits at every dock.", "", "Row", "row", true));
      for (const cls of PROG.SHIP_CLASSES) {
        const why = mayTake(cls);
        const needs = why === "cannon" ? "Finish Old Gunnar's Cannon Basics to sail her." : why === "buy" ? (() => { const B = PROG.canBuyShip(progress.state, cls); return `Buy her from Old Gunnar: ship level ${B.ship}${B.level > 1 ? `, level ${B.level}` : ""}, ${BL.game.formatLarge(B.price)} bananas.`; })() : "";
        list.append(row(YARD_NAMES[cls], SHIP_ABOUT[cls], needs, why ? "Locked" : "Sail", cls, !why));
      }
      atSea();
    };
    const click = (e) => {
      const b = e.target.closest("button[data-boat], button[data-join]");
      if (!b || b.disabled || !from) return;
      const f = from, kind = b.dataset.boat, join = b.dataset.join;
      if (audio) audio.click(false);
      // Shut first, and the Ooga let go at once (the dialog's close event comes later), before it is seated.
      shut(); if (pilot) pilot.setMenuOpen(false);
      if (join) joinShip(join); else if (kind === "row") boardRow(f, true); else launch(kind, f);
    };
    const shut = () => { if (dialog && dialog.open) dialog.close(); };
    const closed = () => { from = null; if (onClose) { const f = onClose; onClose = null; f(); } };
    const outside = (e) => { if (e.target === dialog) shut(); };
    return {
      get shown() { return !!dialog && dialog.open; },
      update(dt) { if (!dialog || !dialog.open || (wait -= dt) > 0) return; wait = SEEK; atSea(); },
      open(f, after) {
        if (dialog && dialog.open) return;
        dialog = document.getElementById("keep-boats"); list = document.getElementById("keep-boats-list"); close = document.getElementById("keep-boats-close");
        from = f; onClose = after;
        list.addEventListener("click", click); close.addEventListener("click", shut); dialog.addEventListener("close", closed); dialog.addEventListener("click", outside);
        draw(); dialog.showModal(); BL.keepStall.menu.dress(dialog);
      },
      dispose() {
        if (!dialog) return;
        list.removeEventListener("click", click); close.removeEventListener("click", shut); dialog.removeEventListener("close", closed); dialog.removeEventListener("click", outside);
        onClose = null; shut(); dialog = list = close = from = null;
      }
    };
  })();
  const openBoats = (f) => {
    if (!pilot || talk.open || yard.shown || boatMenu.shown) return false;
    pilot.setMenuOpen(true);
    boatMenu.open(f, () => { if (pilot) pilot.setMenuOpen(false); });
    return true;
  };
  // Talking to Old Gunnar: a greeting the first time a visit, then his quests' tab while he has one to give or to hear
  // of, else his ships'; a quest met is handed in.
  const GUNNAR_HELLO = [
    { text: "Eh? Speak up, the saws have had my ears these forty winters. Old Gunnar's the name. Every keel in this yard has had my mallet on it." },
    { text: "Ships turn in the light on your left, upgrades and shot on your right: step up to one to buy it. Or ask me here, I sell the lot, and I've work for a good hand. Bring bananas: timber isn't free." }
  ];
  const talkGunnar = (g) => {
    const met = GUNNAR.find((G) => quests.stage(G.id) === "report");
    // A lesson met is heard out in the talk window; one he has to give is pitched there once a visit, and is in his Quests tab after.
    const lesson = met ? (met.lesson ? met : null) : GUNNAR.find((G) => G.lesson && gunnarOffer(G.id) === "open" && scene.gunnarTold !== G.id);
    if (lesson) {
      const id = lesson.id;
      if (met) gunnarHandIn(id); else scene.gunnarTold = id;
      scene.gunnarMet = true;
      pilot.setMenuOpen(true);
      return talk.show(g.at.name, LESSONS[id][met ? "report" : "ask"], (answer) => {
        if (answer === "accept") gunnarTake(id);
        else if (answer === "decline") guardSay(g, "The sea will wait. So will I.");
      }, () => { if (pilot) pilot.setMenuOpen(false); });
    }
    const tab = MARKS.shipwright.show() < 0 && !GUNNAR.some((G) => G.lesson && !["done", "after", "level"].includes(gunnarOffer(G.id))) ? "ships" : "quests";
    if (met) gunnarHandIn(met.id);
    if (scene && !scene.gunnarMet) {
      scene.gunnarMet = true;
      pilot.setMenuOpen(true);
      return talk.show(g.at.name, GUNNAR_HELLO, null, () => { if (pilot) pilot.setMenuOpen(false); openStation(tab); });
    }
    return openStation(tab);
  };
  // The mark over a quest giver's head: "Quest", in the docks' "Board"'s lettering and orange (`holoWord`), while they have a quest to give, "?" while they wait to hear it is done,
  // nothing otherwise; bobbing, turned to the view (`questMarks`, after the view is final).
  // Old Gunnar's: "?" while one of his quests waits to be handed in, "Quest" while one is his to give, else none.
  const MARKS = { frey: { lift: 4.6, show: () => { const at = quests.stage("crystal"); return !freyAtCourt(scene) ? -1 : at === null ? 0 : at === "carrying" ? 1 : quests.diceOffer("citadel") === "open" ? 0 : -1; } },
    bluemage: { lift: 4.2, show: () => scene.storjStand.visible && quests.diceOffer("frost") === "open" ? 0 : -1 },
    shipwright: { lift: 3.7, show: () => GUNNAR.some((G) => quests.stage(G.id) === "report") ? 1 : GUNNAR.some((G) => gunnarOffer(G.id) === "open") ? 0 : -1 } };
  const buildMarks = (s) => {
    for (const g of s.guards) {
      const M = MARKS[g.at.kind];
      if (!M) continue;
      g.marks = ["Quest", "?"].map((glyph, i) => { const tall = i ? 1.25 : 0.4, n = createNode({ geometry: i ? KM.questMark(glyph) : KM.holoWord(`${glyph}|bitcoin`), visible: false, sightHidden: true, scale: { x: tall, y: tall, z: 1 } }); addChild(root, n); return n; });
    }
  };
  const questMarks = (s, elapsed) => {
    for (let i = 0; i < s.guards.length; i++) {
      const g = s.guards[i], M = MARKS[g.at.kind];
      if (!M) continue;
      const show = M.show();
      for (let k = 0; k < 2; k++) {
        const n = g.marks[k];
        n.visible = k === show;
        if (!n.visible) continue;
        n.position.x = g.at.x; n.position.y = (g.at.y || 0) + M.lift + Math.sin(elapsed * 2.4 + i) * 0.12; n.position.z = g.at.z;
        faceView(n);
      }
    }
  };
  // A quest just taken on: its name large across the view (`#keep-quest-banner`, which hides itself once its animation
  // is over) and its chime.
  // Large words across the middle of the view (`#keep-quest-banner`, which hides itself once its animation is over):
  // `kicker` small over `text`, or `text` alone; a land's name (`land`) in the island names' white with a black glow,
  // half again as large.
  // A name into `el`, a trademark at its end (BIG BTC®) raised to the top of its capitals (`.keep-mark`).
  const nameInto = (el, text) => {
    const mark = text.endsWith("®");
    el.textContent = mark ? text.slice(0, -1) : text;
    if (mark) { const sup = document.createElement("span"); sup.className = "keep-mark"; sup.textContent = "®"; el.append(sup); }
  };
  // On an upright touch screen the badges stand down its sides, as many columns as they need, so the words take the room
  // between them (`--left`, `--right`), measured as they come. Under `BANNER_ROOM` pixels, as at a ship's helm on the
  // smallest phones, no word fits there and they keep the middle.
  const BANNER_ROOM = 110;
  const besideBadges = (el) => {
    const width = window.innerWidth;
    let left = 0, right = 0;
    if (COARSE && window.innerHeight > width) for (const badge of document.querySelectorAll(".keep-side > *, #keep-ship > *")) {
      const q = badge.getBoundingClientRect();
      if (!q.width) continue;
      if (q.left + q.right < width) left = Math.max(left, q.right); else right = Math.max(right, width - q.left);
    }
    el.style.setProperty("--left", `${Math.ceil(left)}px`); el.style.setProperty("--right", `${Math.ceil(right)}px`);
    el.toggleAttribute("data-beside", left + right > 0 && width - left - right - 20 >= BANNER_ROOM);
  };
  const banner = (kicker, text, land = false) => {
    const el = document.getElementById("keep-quest-banner"), over = document.getElementById("keep-quest-banner-kicker");
    besideBadges(el);
    el.dataset.land = String(land);
    over.textContent = kicker; over.hidden = !kicker;
    nameInto(document.getElementById("keep-quest-banner-name"), text);
    el.removeAttribute("data-show"); el.hidden = false; void el.offsetWidth; el.dataset.show = "1";
    el.addEventListener("animationend", () => { el.hidden = true; el.removeAttribute("data-show"); }, { once: true });
  };
  // The first time a visitor gets into a boat: the keys that paddle it, each with the way it goes, for `KEYS_FOR`
  // seconds (`#keep-keys`, which hides itself once its animation is over).
  const KEYS_FOR = 5;
  const showKeys = () => {
    const el = document.getElementById("keep-keys");
    el.style.setProperty("--for", `${KEYS_FOR}s`);
    el.removeAttribute("data-show"); el.hidden = false; void el.offsetWidth; el.dataset.show = "1";
    el.addEventListener("animationend", () => { el.hidden = true; el.removeAttribute("data-show"); }, { once: true });
  };
  const questStarted = (id) => {
    banner("New quest", QUEST_BY_ID.get(id).title);
    if (audio) audio.quest();
  };
  // Aras-Son's weapons, sold in the Armory by the shipyard (keep-layout.js `ARMS`): what each
  // is, the damage a blow of it does and its price in the land's own bananas (`BL.keepPurse`, which keeps them and what has been bought).
  // A ware with a `quest` is not sold: it is his to give once that quest reaches its `reward` step (Frey's crystal, for the sword),
  // which claiming it completes. The window (`#keep-shop`) is Old Gunnar's in all but what it sells; opened on a hologram (`only`, a
  // ware's id) it shows that weapon and its levels and nothing else. The ice die is shown with them and never sold: what it is, and
  // where it is won until it has been.
  const shop = (() => {
    // What was gained while the menu was open, announced once it closes (`BL.keepWeaponReveal`); the weapons whose Levels are open.
    let dialog = null, list = null, purseEl = null, close = null, onClose = null, gained = [], only = null;
    const unfolded = new Set(), { HOLO_PX, frame, holoPicture, textIn, row, ranked } = yard.kit;
    const small = (text, data) => { const b = document.createElement("button"); b.type = "button"; b.className = "keep-wright-small"; b.textContent = text; Object.assign(b.dataset, data); return b; };
    // A line for each level owned (its rank, name, cost and damage) with a button to use the weapon at that level.
    const levelList = (w, i, at, top) => {
      const ol = document.createElement("ol"); ol.className = "keep-wright-levels";
      for (let n = 1; n <= top; n++) {
        const li = document.createElement("li"), use = small(n === at ? "In use" : "Use", { useLevel: `${i}:${n}` }), name = textIn("keep-wright-name", levelName(w, n));
        li.dataset.current = String(n === at); use.disabled = n === at;
        li.append(name, textIn("keep-wright-level-about", `${n === 1 && w.quest ? "Quest reward" : `Cost ${levelPrice(w, n)} bananas`} · damage ${damageText(levelDamage(w, n))}`), use);
        ranked(li, n, "Level"); ol.append(li);
      }
      return ol;
    };
    const wareRow = (w, i, have) => {
      const owned = purse.owns(w.id), at = purse.level(w.id), top = purse.top(w.id), solo = !!only;
      let label, price = "", needs = "", ready = false;
      if (w.found) return row(frame(picture(w.id, HOLO_PX), solo ? " keep-wright-pic-big" : ""), w.name, w.about, owned ? "" : `${w.found}.`, owned ? "" : w.won || "Won in battle", owned ? "Yours" : "Not won yet", {}, false);
      if (w.quest && !owned) {
        ready = quests.stage(w.quest) === "reward"; label = ready ? "Claim" : "Help Frey first"; price = "Quest reward";
      } else if (!owned) {
        // Bought only from the player level its first tier asks (keep-progress.js `WEAPON_GATES`), with the gates on.
        const G = PROG.canBuy(progress.state, w.id), barred = GATES && !G.ok;
        ready = !barred && have >= w.price; label = barred ? "Locked" : ready ? "Buy" : `Need ${BL.game.formatLarge(w.price - have)}`; price = `${BL.game.formatLarge(w.price)} bananas`;
        if (GATES) needs = asks(G.ok, `player level ${G.level}`);
      } else if (top < LEVELS.max) {
        // Raised only from the player level and with the mastery of it the next tier asks, with the gates on.
        const cost = upgradePrice(w), G = PROG.canRaise(progress.state, w.id, top), barred = GATES && !G.ok, [title, what] = w.upgrades[top - 1];
        ready = !barred && have >= cost; label = barred ? "Locked" : ready ? "Upgrade" : `Need ${BL.game.formatLarge(cost - have)}`; price = `${BL.game.formatLarge(cost)} bananas`;
        needs = `Next, level ${top + 1}: ${title}. ${what} Damage ${damageText(w.damage * LEVELS.power[top])}.${GATES ? ` ${asks(G.ok, `player level ${G.level} and mastery ${BL.game.formatLarge(Math.min(G.have, G.mastery))} of ${BL.game.formatLarge(G.mastery)}`)}` : ""}`;
      } else label = "Max level";
      const li = row(holoPicture(`arm:${skinOf(w.id)}`, solo), w.name, `Damage ${damageText(owned ? damageOf(w) : w.damage)}${owned && at > 1 ? ` · ${levelName(w, at)}` : ""}`, needs, price, label, { buy: String(i) }, ready), info = li.querySelector(".keep-wright-info");
      if (owned) ranked(li, at, "Level");
      if (solo || !owned) info.insertBefore(textIn("keep-wright-about", w.about), info.children[1]);
      if (owned && w.levels) {
        const open = solo || unfolded.has(w.id), acts = document.createElement("span"); acts.className = "keep-wright-smalls";
        if (!solo) { const fold = small("Levels", { levels: w.id }); fold.setAttribute("aria-expanded", String(open)); acts.append(fold); }
        if (TEST && !ALL_LEVELS && top > 1) acts.append(small("Downgrade", { down: String(i) }));
        if (acts.children.length) info.append(acts);
        if (open) li.append(levelList(w, i, at, top));
      }
      return li;
    };
    const draw = () => {
      const have = purse.bananas;
      purseEl.textContent = `Player level ${progress.level} · ${BL.game.formatLarge(have)} banana${have === 1 ? "" : "s"}`;
      list.replaceChildren();
      WARES.forEach((w, i) => { if (!only || only === w.id) list.append(wareRow(w, i, have)); });
    };
    const got = (what, line) => { gained.push(what); draw(); hud.toast(line); };
    const click = (e) => {
      const b = e.target.closest("button");
      if (!b || b.disabled) return;
      const D = b.dataset;
      // A weapon's Levels opened or shut.
      if (D.levels) { if (!unfolded.delete(D.levels)) unfolded.add(D.levels); draw(); return; }
      // One of its levels put in use.
      if (D.useLevel) {
        const [i, n] = D.useLevel.split(":").map(Number), w = WARES[i];
        if (!purse.setLevel(w.id, n)) return;
        arms.rearm(); draw();
        hud.toast(`${w.name} set to level ${n}: ${levelName(w, n)}.`);
        if (audio) audio.click(false);
        return;
      }
      // The test flag's Downgrade: the weapon back down a level, at once.
      if (D.down) {
        const w = WARES[+D.down];
        if (purse.downgrade(w.id)) { arms.rearm(); draw(); hud.toast(`${w.name} taken back to level ${purse.level(w.id)}.`); }
        return;
      }
      if (!D.buy) return;
      const w = WARES[+D.buy];
      // Owned and raisable: a level up, announced once the menu closes.
      if (w.levels && purse.owns(w.id)) {
        const cost = upgradePrice(w);
        if (GATES && !PROG.canRaise(progress.state, w.id, purse.top(w.id)).ok) return;
        if (!cost || !purse.upgrade(w.id, cost)) return;
        const level = purse.level(w.id);
        arms.rearm();
        got({ id: w.id, level }, `${w.name} raised to level ${level} for ${cost} bananas.`);
        if (audio) audio.click(false);
        return;
      }
      if (w.quest) {
        if (quests.stage(w.quest) !== "reward" || !purse.buy(w.id, 0)) return;
        quests.advance(w.quest, "done");
        arms.choose(w.id);
        got(w.id, `Aras-Son hands you a ${w.name.toLowerCase()}. It is in your hand.`);
        return;
      }
      if (GATES && !PROG.canBuy(progress.state, w.id).ok) return;
      if (!purse.buy(w.id, w.price)) return;
      arms.choose(w.id);
      got(w.id, `${w.name} bought for ${w.price} bananas. It is in your hand.`);
    };
    const shut = () => { if (dialog && dialog.open) dialog.close(); };
    const closed = () => {
      if (onClose) onClose();
      if (gained.length) { BL.keepWeaponReveal.show(gained, audio); gained = []; }
    };
    const outside = (e) => { if (e.target === dialog) shut(); };
    const unhook = () => { list.removeEventListener("click", click); close.removeEventListener("click", shut); dialog.removeEventListener("close", closed); dialog.removeEventListener("click", outside); };
    return {
      get shown() { return !!dialog && dialog.open; },
      open(ware, after) {
        if (dialog && dialog.open) return;
        dialog = document.getElementById("keep-shop"); list = document.getElementById("keep-shop-list"); purseEl = document.getElementById("keep-shop-purse"); close = document.getElementById("keep-shop-close");
        only = ware; onClose = after; unfolded.clear();
        // On the test flag the purse is topped back up each time the menu opens.
        if (TEST && purse.bananas < TEST_BANANAS) purse.add(TEST_BANANAS - purse.bananas);
        list.addEventListener("click", click); close.addEventListener("click", shut); dialog.addEventListener("close", closed); dialog.addEventListener("click", outside);
        draw(); dialog.showModal(); BL.keepStall.menu.dress(dialog);
      },
      dispose() {
        if (!dialog) return;
        unhook();
        shut(); dialog = list = purseEl = close = onClose = only = null; gained = [];
      }
    };
  })();
  // The ring of either hall over the water a body at (x, z) with its feet at `feet` stands in (`STALL.rings`, `ARMS.rings`, its `id`), or null.
  const atStation = (x, z, feet) => {
    if (Math.abs(feet - L.SHIPYARD.y) > 0.6 || x < L.STALL.x0 || x > L.SHIPYARD.area) return null;
    const S = z > L.WEST.z ? L.ARMS : L.STALL;
    for (let i = 0; i < S.rings.length; i++) { const q = S.rings[i]; if (Math.hypot(x - q.x, z - q.z) < S.r) return q.id; }
    return null;
  };
  // The sword claimed for Frey's crystal: once the menu closes, Aras-Son shows how to use it and sends the visitor on
  // to Old Gunnar to learn to sail.
  const SWORD_LESSON = [
    { text: "That sword is yours now. Keep it close; the small island's skeletons will want a taste of it." },
    { text: COARSE ? "Tap to swing it. Tap again right after and it follows with a backhand, and once more for a spin that strikes all round. Three quick cuts in a row."
      : "Click to swing it. Click again right after and it follows with a backhand, and once more for a spin that strikes all round. Three quick cuts in a row." },
    { text: "Next, go and see Old Gunnar, the shipwright, in his hall on the shipyard's quay. He will teach you to sail." }
  ];
  const openShop = (only = null) => {
    if (!pilot || shop.shown) return false;
    pilot.setMenuOpen(true);
    const before = quests.stage("crystal");
    shop.open(only, () => {
      if (!pilot) return;
      if (before !== "reward" || quests.stage("crystal") !== "done") { pilot.setMenuOpen(false); return; }
      talk.show("Aras-Son", SWORD_LESSON, null, () => {
        if (pilot) pilot.setMenuOpen(false);
        hud.hint("Go to Old Gunnar at the shipyard to learn how to sail", 7000);
      });
    });
    return true;
  };
  const talkTo = (g) => {
    if (!pilot || talk.open) return false;
    if (g.at.kind === "shipwright") return talkGunnar(g);
    if (g.at.kind === "armorer") return openShop();
    if (g.at.kind === "bluemage") { pilot.setMenuOpen(true); return talkDice(g, "frost", () => guardSay(g, "The ice is patient. So am I."), () => {}); }
    const at = quests.stage("crystal");
    // The crystal is hers the moment she sees it.
    if (at === "carrying") { quests.advance("crystal", "reward"); hud.toast("Quest updated: Frey's Crystal"); }
    pilot.setMenuOpen(true);
    const frey = scene.frey;
    frey.attend(true);
    { const dice = quests.diceOffer("citadel"); if (dice === "open" || dice === "active") return talkDice(g, "citadel", () => freySays(scene, FREY_LINES.decline), () => frey.attend(false)); }
    return talk.show(g.at.name, FREY_TALK[at || "ask"], (answer) => {
      if (answer === "accept" && quests.accept("crystal")) questStarted("crystal");
      else if (answer === "decline") freySays(scene, FREY_LINES.decline);
    }, () => { frey.attend(false); if (pilot) pilot.setMenuOpen(false); });
  };
  // The crystal, while her quest waits on it: turning slowly and bobbing on its beach, taken by walking into it or with
  // Space beside it.
  const crystalWaits = () => quests.stage("crystal") === "active";
  const takeCrystal = () => {
    if (!crystalWaits() || !quests.advance("crystal", "carrying")) return false;
    audio.item();
    scene.pick.at = clock;
    hud.toast("You found the orange crystal. Bring it to Frey.");
    return true;
  };
  // The island being come to, named under the header (`#keep-area`) as the visitor comes within `near` of its shore
  // (an arrival too), and gone from it only past `far`, so a walk along the beach shows it once.
  // The shipyard and the Armory are named from the head of the stair down to each.
  const AREAS = { near: 12, far: 18, portal: "Portal Island", castle: "Citadel Island", shipyard: "The Shipyard", forge: "ShipWars", volcano: "BIG BTC®", storj: "Cold Storj", outpost: "Outpost Island" };
  // The castle island's waters, the shipyard's and the Armory's among them: a box round it (`CASTLE_WATERS`,
  // `hold` more to leave it), all of it Castle Island to anyone afloat; ashore, the shipyard and the Armory
  // are named apart, from the head of each one's stair down.
  const CASTLE_WATERS = { half: 230, z0: -240, z1: 70, hold: 12 };
  const inCastleWaters = (x, z, pad = 0) => Math.abs(x) < CASTLE_WATERS.half + pad && z > CASTLE_WATERS.z0 - pad && z < CASTLE_WATERS.z1 + pad;
  const areaOf = (x, z, was, afloat = false) => {
    // East past the Armory's water, the volcano's island and nothing else.
    if (x > L.VOLCANO.x - L.VOLCANO.r - 60) { const v = L.volcanoDist(x, z); return v > -AREAS.near || (was === "volcano" && v > -AREAS.far) ? "volcano" : null; }
    // Out north of Cold Storj, Outpost Island and its docks.
    { const O = L.OUTPOST, v = Math.max(Math.abs(x - O.x), Math.abs(z - O.z)); if (v < O.half + 14 || (was === "outpost" && v < O.half + 20) || L.nearOutpost(x, z) && was === "outpost") return "outpost"; }
    // West past the shipyard's water, Cold Storj (its river inside its shore).
    if (x < L.STORJ.east + 60) { const v = L.storjCoast(x, z); return v > -AREAS.near || (was === "storj" && v > -AREAS.far) ? "storj" : null; }
    if (afloat && inCastleWaters(x, z, was === "castle" ? CASTLE_WATERS.hold : 0)) return "castle";
    if (inCastleWaters(x, z) && x < L.SHIPYARD.area + (was === "shipyard" ? 6 : 0)) return "shipyard";
    if (inCastleWaters(x, z) && x > L.ARMORY.area - (was === "forge" ? 6 : 0)) return "forge";
    const i = L.isletDist(x, z), c = L.coastDist(x, z);
    if (i > -AREAS.near) return "portal";
    if (c > -AREAS.near) return "castle";
    // Between the two: still the one last named until well out from its shore.
    if (was === "portal" && i > -AREAS.far) return "portal";
    if (was === "castle" && c > -AREAS.far) return "castle";
    return null;
  };
  // Come to by sea, in a boat or at a ship's helm, the island's name stands large across the view instead.
  const areaUpdate = (s, x, z) => {
    const cave = people && people.player, afloat = !!s.sail || (!!cave && s.ferries.some((f) => f.seat.sitter === cave));
    const area = areaOf(x, z, s.area, afloat);
    if (area === s.area) return;
    s.area = world.keepArea = area;
    if (!area) return;
    if (afloat) banner("", AREAS[area], true); else areaShow(AREAS[area]);
  };
  // A place's name slid in under the header and faded away (`#keep-area`): an island here, a level of the keep in the
  // halls (scene-keep-halls.js).
  const areaShow = (name) => {
    const el = document.getElementById("keep-area");
    nameInto(el, name);
    el.removeAttribute("data-show"); el.hidden = false; void el.offsetWidth; el.dataset.show = "1";
  };
  BL.keepArea = { show: areaShow, banner, hide: () => { const el = document.getElementById("keep-area"); el.hidden = true; el.removeAttribute("data-show"); } };
  // The orange beam that comes down on someone or something (the crystal taken): out of the sky and
  // down onto it in `grow` seconds, an aura round it and a ring rolling out from its feet, following it and fading
  // over `life` seconds. `g` holds its beam, aura and ring nodes; `h` is how tall it stands, the look scaled from an
  // Ooga's (`BEAM_LOOK.height`) to it, and `sky`, when given, how high the beam itself reaches, for one seen from afar, widening with distance
  // (`far` of it) so it never thins to a thread.
  const BEAM_LOOK = { grow: 0.25, top: 9, wide: 2.2, ring: 0.9, height: 1.8, far: 0.045 };
  const drawBeam = (g, x, feet, z, h, since, life, t, sky = 0, eye = camera.position) => {
    const k = since / life, on = k >= 0 && k < 1;
    g.beam.visible = g.aura.visible = g.ring.visible = on;
    if (!on) return;
    const S = h / BEAM_LOOK.height, top = sky || BEAM_LOOK.top * S, face = Math.atan2(eye.x - x, eye.z - z);
    const reach = Math.min(1, since / BEAM_LOOK.grow), fade = Math.min(1, (1 - k) * 2.2), pulse = 0.85 + 0.15 * Math.sin(t * 7), ring = (since / BEAM_LOOK.ring) % 1;
    const b = g.beam, a = g.aura, r = g.ring;
    b.position.x = x; b.position.y = feet + top * (1 - reach); b.position.z = z; b.rotation.y = face;
    b.scale.x = (sky ? Math.max(BEAM_LOOK.wide * S, Math.hypot(eye.x - x, eye.z - z) * BEAM_LOOK.far) : BEAM_LOOK.wide * S) * pulse; b.scale.y = top * reach; b.scale.z = 1; b.smokeOpacity = 0.85 * fade;
    a.position.x = x; a.position.y = feet + h * 0.55; a.position.z = z; a.rotation.y = face;
    a.scale.x = a.scale.y = h * 1.4 * pulse; a.smokeOpacity = 0.9 * fade * reach;
    r.position.x = x; r.position.y = feet + 0.06; r.position.z = z; r.rotation.x = -Math.PI / 2;
    r.scale.x = r.scale.y = (1 + 4 * ring) * S; r.smokeOpacity = 0.75 * (1 - ring) * fade * reach;
  };
  // The crystal taken: the beam on the Ooga that took it, for `PICK.for` seconds.
  const PICK = { for: 2.6 };
  const pickUpdate = (s, t) => {
    const g = s.pick;
    if (!avatar) { g.beam.visible = g.aura.visible = g.ring.visible = false; return; }
    const p = avatar.root.position;
    drawBeam(g, p.x, p.y - avatar.baseY, p.z, avatar.traits.height, t - g.at, PICK.for, t);
  };
  // On a first visit, the beam on whichever rowboat lies nearest where the portal lets visitors out.
  const guideUpdate = (s, t) => {
    const g = s.guide;
    let f = null, best = Infinity;
    if (s.first) for (const q of s.ferries) { const d = Math.hypot(q.x - ARRIVE.x, q.z - ARRIVE.z); if (q.state === "moored" && d < best) { best = d; f = q; } }
    if (!f) { g.beam.visible = g.aura.visible = g.ring.visible = false; return; }
    drawBeam(g, f.x, f.y + GUIDE.lift, f.z, GUIDE.height, t, Infinity, t);
  };
  // While a quest is under way (and over Old Gunnar once the sword is claimed, until his first is taken), the same beam
  // standing up into the sky over where its next step is, `QUEST_BEAM.sky`
  // metres tall so it is seen from the other islands, one a place (`questSpots`), fading out as the visitor comes within `near` of it and back as they leave. The first visit's beam on the
  // rowboat comes first, and none stands while the visitor is at a ship's helm hunting the raider but over her.
  const QUEST_BEAM = { sky: 90, height: 3, near: 5, ease: 3, max: 4, draw: 440 };
  const questSpots = (s, out) => {
    let n = 0;
    const put = (x, feet, z, key) => { if (n >= QUEST_BEAM.max) return; const o = out[n++]; o.x = x; o.feet = feet; o.z = z; o.key = key; };
    const guard = (kind) => s.guards.find((g) => g.at.kind === kind);
    const crystal = quests.stage("crystal"), sails = quests.stage("sails");
    const gun = quests.stage("cannon");
    // The Alchemy Room's: on Cold Storj's summit, and once ashore there at its cave's door; its words read, at the keep's.
    const brew = BL.keepAlchemy.goal(world);
    if (brew === "ice") { if (s.area === "storj") put(L.STORJ.door.x + 2, L.STORJ.mouth.y, L.STORJ.mouth.z, "storj-door"); else put(L.STORJ.peak.x, L.STORJ.peak.top - 4, L.STORJ.peak.z, "storj"); }
    else if (brew === "room") put(L.KEEP.x, 0, L.KEEP.front + 2, "keep");
    // Frey's, until the cauldron's is begun, at the keep's door too; the blue mage's, on Cold Storj as the words are.
    else if (quests.stage("citadel") === "active") put(L.KEEP.x, 0, L.KEEP.front + 2, "keep");
    if (brew !== "ice" && quests.stage("frost") === "active") { if (s.area === "storj") put(L.STORJ.door.x + 2, L.STORJ.mouth.y, L.STORJ.mouth.z, "storj-door"); else put(L.STORJ.peak.x, L.STORJ.peak.top - 4, L.STORJ.peak.z, "storj"); }
    // One of Old Gunnar's quests met: over him until it is handed in; and, the sword in hand, until his first is taken.
    if ((crystal === "done" && gun === null) || GUNNAR.some((G) => quests.stage(G.id) === "report")) { const g = guard("shipwright"); if (g) put(g.at.x, g.at.y || 0, g.at.z, "gunnar"); }
    if (crystal === "active") put(L.CRYSTAL.x, s.crystalY, L.CRYSTAL.z, "crystal");
    else if (crystal === "carrying") { const at = freyAtCourt(s) ? L.FREY : L.FREY_SPOTS.court; put(at.x, 0, at.z, "frey"); }
    else if (crystal === "reward") put(L.ARMS.stand.x, L.ARMS.y, L.ARMS.stand.z, "merchant");
    if (gun === "tower") {
      // A tutorial: first over the nearest free rowboat, then, once the visitor is afloat or on Outpost Island, over its
      // tower nearest them.
      const p = avatar && avatar.root.position, O = L.OUTPOST;
      const afloat = !!s.sail || s.ferries.some((f) => f.seat.sitter === avatar), there = p && Math.hypot(p.x - O.x, p.z - O.z) < O.half + 70;
      if (p && !afloat && !there) {
        let boat = null, bd = Infinity;
        for (const f of s.ferries) if (f.state === "moored" && !f.seat.sitter) { const at = f.ring || f, d = Math.hypot(p.x - at.x, p.z - at.z); if (d < bd) { bd = d; boat = at; } }
        if (boat) put(boat.x, L.SEA, boat.z, "boat");
      } else {
        let best = null, bd = Infinity;
        for (const g of L.GALLERIES) if (g.outpost) { const d = p ? Math.hypot(p.x - g.x, p.z - g.z) : 0; if (d < bd) { bd = d; best = g; } }
        if (best) put(best.x, best.floor, best.z, "outpost");
      }
    } else if (gun === "battle") {
      if (s.cannon && s.cannon.live) for (const w of s.cannon.ships) if (w.at.wave === s.cannon.wave && w.raid.sink < 0 && w.at.z < 4000) put(w.at.x, L.SEA, w.at.z, "wave" + w.at.quest + s.cannon.ships.indexOf(w));
    }
    // Siege of Outpost: over Outpost Island until it starts, then over BIG BTC's longships still afloat.
    const siegeAt = quests.stage("outpost");
    if (siegeAt === "sail") put(L.OUTPOST.x, L.SEA, L.OUTPOST.z, "siege");
    else if (siegeAt === "battle" && s.siege && s.siege.live) for (const w of s.siege.ships) if (w.at.wave === s.siege.wave && w.raid.sink < 0 && w.at.z < 4000) put(w.at.x, L.SEA, w.at.z, "siege" + s.siege.ships.indexOf(w));
    if (sails === "helm") {
      const w = s.fleet.find((f) => f.at.drive && f.at.scale < 0.2);
      if (w && !w.sail.seat.sitter) put(w.sail.seat.x, L.SEA + w.at.helm.y, w.sail.seat.z, "helm");
    } else if (sails === "hunt") {
      s.redShips.forEach((red, i) => { if (red.raid.sink < 0 && red.at.z < 4000) put(red.at.x, L.SEA, red.at.z, "red" + i); });
    }
    return n;
  };
  const questBeamUpdate = (s, t, dt) => {
    const B = s.questBeams, n = s.first ? 0 : questSpots(s, B.spots), p = avatar && avatar.root.position, feet = p ? p.y - avatar.baseY : 0;
    for (let i = 0; i < B.slots.length; i++) {
      const g = B.slots[i], o = B.spots[i];
      if (i >= n) { g.key = ""; g.k = 0; g.beam.visible = g.aura.visible = g.ring.visible = false; continue; }
      if (g.key !== o.key) { g.key = o.key; g.at = t; g.k = 1; }
      const near = p && Math.hypot(p.x - o.x, p.z - o.z) < QUEST_BEAM.near && Math.abs(feet - o.feet) < 4;
      g.k = clamp(g.k + (near ? -dt : dt) * QUEST_BEAM.ease, 0, 1);
      // Further off than the view draws, it is drawn nearer along the same line and as much smaller, so it looks the
      // same and shows from anywhere in the land however far the next step is.
      const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z, cd = Math.hypot(o.x - cx, o.z - cz), k = cd > QUEST_BEAM.draw ? QUEST_BEAM.draw / cd : 1;
      drawBeam(g, cx + (o.x - cx) * k, cy + (o.feet - cy) * k, cz + (o.z - cz) * k, QUEST_BEAM.height * k, t - g.at, Infinity, t, QUEST_BEAM.sky * k);
      if (g.k < 0.02) { g.beam.visible = g.aura.visible = g.ring.visible = false; continue; }
      g.beam.smokeOpacity *= g.k; g.aura.smokeOpacity *= g.k; g.ring.smokeOpacity *= g.k;
    }
  };
  const crystalUpdate = (s, elapsed, dt) => {
    pickUpdate(s, elapsed);
    guideUpdate(s, elapsed);
    questBeamUpdate(s, elapsed, dt);
    const n = s.crystal;
    n.visible = crystalWaits();
    if (!n.visible) return;
    n.rotation.y = elapsed * 0.6;
    n.position.y = s.crystalY + 0.08 + Math.sin(elapsed * 1.7) * 0.06;
  };
  // What Frey says to the visitor as she hails them in each of her places, as they come too close and as she strikes.
  const FREY_LINES = {
    islet: ["Welcome to Valhodl! Go to the boat and sail to Citadel Island.", "Your boat is down at the dock. Sail it to Citadel Island!", "Citadel Island lies over the water. To the boat, friend!"],
    court: ["Well met, friend! I am Frey.", "Welcome to Citadel Island.", "Shield high, axe low. That's all there is to it.", "The Keep's door is open to you."],
    warn: ["Too close. Step back!", "That's near enough. Step back!", "Back off. I won't say it twice."], strike: ["I warned you."], decline: ["As you wish. I'll be here."]
  };
  // Her warning takes the land's light down by `dark`. Her blow throws the visitor back at `speed` m/s and `up`, `ease` less
  // at a time while it would put them down off her island's level ground, and takes `hurt` hit points but never the last.
  const FREY_WARNS = { dark: 0.72 }, FREY_BLOW = { speed: 12, up: 5.2, ease: 1, least: 3, hurt: 1 }, FREY_FOE = { x: 0, z: 0, yaw: 0, S: { name: "Frey" } };
  // How far off the view must be for her to go from one of her places to the other unseen, m.
  const FREY_MOVES = 120;
  // As tall as she is, her words stand beside her, clear of her face: how high her mouth is, and how far out, m.
  const FREY_SAYS = { y: 3.2, beside: 0.95, for: 4.4 };
  const freySays = (s, lines) => {
    const f = s.frey, B = s.freySaid;
    // One line at a time.
    if (B) { B.beat = B.beats.length; B.life = 0; }
    s.freySaid = fx.sayAt(f.at.x, FREY_SAYS.y, f.at.z, lines[s.freyLine++ % lines.length], FREY_SAYS.for);
    s.freySaid.beside = FREY_SAYS.beside;
  };
  const levelAt = (x, z) => L.standable(x, z, 0.4) || L.isletDist(x, z) > 3;
  const freyStrikes = (s, cave) => {
    const f = s.frey, p = cave.root.position;
    if (cave.camp.seat || cave.grabbedBy || health.warded) return;
    FREY_FOE.x = f.at.x; FREY_FOE.z = f.at.z; FREY_FOE.yaw = f.at.yaw;
    s.foes.strike(FREY_FOE, cave, Math.min(FREY_BLOW.hurt, health.value - 1));
    const dx = p.x - f.at.x, dz = p.z - f.at.z, d = Math.hypot(dx, dz) || 1, air = 2 * FREY_BLOW.up / BL.pilot.WALK.gravity;
    let v = FREY_BLOW.speed;
    while (v > FREY_BLOW.least && !levelAt(p.x + dx / d * v * air, p.z + dz / d * v * air)) v -= FREY_BLOW.ease;
    cave.leap.vx = dx / d * v; cave.leap.vz = dz / d * v; cave.leap.thrown = true; cave.leap.land = 0.25;
    cave.hopV = Math.max(cave.hopV, FREY_BLOW.up); cave.hop = Math.max(cave.hop, 0.05);
  };
  // The dust out of the ring in the staff of the mage `m`, who is at (x, z), once his body has been stood there.
  const staffDust = (R, view, m, x, z, away, elapsed) => {
    const e = m.ember(EMBER);
    rises(R, view, e.x, e.y, e.z, STAFF_RING, away < RISING.staff.near, elapsed, Math.abs(e.x - x) < 3 && Math.abs(e.z - z) < 3);
  };
  // The keep's own mage rises in the same dust (scene-keep-halls.js `magesLife`).
  BL.keepRises = { RISING, rises, staffDust };
  // Frey (keep-frey.js), told of everyone near her this frame: the visitor, and each other
  // player in the yard where the room last put them. What stands in a walker's way goes where she does. Where Frey stands and
  // whom she warns is each page's own: by its visitor. Old Gunnar behind his counter (keep-gunnar.js) is told of the nearest of them.
  const NEAREST = { x: 0, y: 0, z: 0, d: Infinity };
  const nearest = (G, x, y, z) => { const d = Math.hypot(x - G.x, z - G.z); if (d < NEAREST.d) { NEAREST.x = x; NEAREST.y = y; NEAREST.z = z; NEAREST.d = d; } };
  // What Frey and the shadow she casts reach.
  const FREY_SHOWN = 7;
  const wardensUpdate = (s, dt, cave, elapsed) => {
    const f = s.frey, G = s.gunnar.node.position, who = cave && cave.root.position;
    NEAREST.d = Infinity;
    if (cave) { f.see(cave, who.x, who.y - cave.baseY, who.z, true); nearest(G, who.x, who.y - cave.baseY, who.z); }
    for (const rec of BL.net.remotes.values()) {
      if (!rec.body || !yardZone(rec.zone)) continue;
      const at = ZM.offsetOf(rec.zone);
      f.see(rec, rec.x + at.x, rec.y, rec.z + at.z); nearest(G, rec.x + at.x, rec.y, rec.z + at.z);
    }
    if (NEAREST.d < Infinity) s.gunnar.see(NEAREST.x, NEAREST.y, NEAREST.z); else s.gunnar.see(null);
    s.gunnar.update(dt, Math.hypot(camera.position.x - G.x, camera.position.y - G.y - 1.5, camera.position.z - G.z));
    const off = Math.hypot(camera.position.x - f.at.x, camera.position.y - 1.5, camera.position.z - f.at.z);
    // Off to the castle once the visitor has sailed (or never was on the islet).
    if (off > FREY_MOVES && f.spot === L.FREY_SPOTS.islet) f.stand("court");
    const word = leaving ? null : f.update(dt, off, mayShow(f.at.x, L.FREY.top / 2, f.at.z, FREY_SHOWN));
    if (word === "hail") freySays(s, freyAtCourt(s) ? FREY_LINES.court : FREY_LINES.islet);
    else if (word === "warn") freySays(s, FREY_LINES.warn);
    else if (word === "cut") audio.swish(f.at.x, L.FREY.top * 0.6, f.at.z);
    else if (word === "strike" && cave) { freyStrikes(s, cave); freySays(s, FREY_LINES.strike); }
    BL.keepRing.step(s.freyRing, dt, f.at.x, 0, f.at.z, off);
    if (s.freySaid) { s.freySaid.at.x = f.at.x; s.freySaid.at.z = f.at.z; }
    s.foes.gloom(FREY_WARNS.dark * f.glow);
    // Never in the way of someone already where she steps.
    if (!who || Math.hypot(who.x - f.at.x, who.z - f.at.z) > L.FREY.r + 0.5) L.standFrey(f.at.x, f.at.z);
    rises(s.rising.frey, camera, f.at.x, 0, f.at.z, WARDEN_RING * 0.95, off < RISING.ring.near, elapsed);
  };
  // Cold Storj's mage, while the view is within `near` of him: told of everyone near him as he stands (`mage.yaw`), what
  // blocks a walker going where he does but never onto the visitor.
  const STORJ_MAGE = { near: 160 };
  const storjMageSees = (m, who, px, py, pz) => {
    const W = L.STORJ.mage, x = px - W.x, z = pz - W.z, sn = Math.sin(W.yaw), cs = Math.cos(W.yaw);
    m.see(who, x * cs - z * sn, py - W.y, x * sn + z * cs);
  };
  const storjMageUpdate = (s, dt, cave, elapsed) => {
    const W = L.STORJ.mage, m = s.storjMage, sn = Math.sin(W.yaw), cs = Math.cos(W.yaw), away = Math.hypot(camera.position.x - W.x, camera.position.z - W.z), p = cave && cave.root.position;
    s.storjStand.visible = away < STORJ_MAGE.near;
    if (!s.storjStand.visible) { s.rising.storj.update(camera, elapsed, false); s.rising.storjStaff.update(camera, elapsed, false); return; }
    if (p) storjMageSees(m, cave, p.x, p.y - cave.baseY, p.z);
    for (const rec of BL.net.remotes.values()) {
      if (!rec.body || !yardZone(rec.zone)) continue;
      const at = ZM.offsetOf(rec.zone);
      storjMageSees(m, rec, rec.x + at.x, rec.y, rec.z + at.z);
    }
    m.update(dt, away);
    BL.keepRing.step(s.storjMageRing, dt, m.at.x, 0, m.at.z, away);
    const x = W.x + m.at.x * cs + m.at.z * sn, z = W.z - m.at.x * sn + m.at.z * cs;
    s.blueMage.at.x = x; s.blueMage.at.z = z;
    if (!p || Math.hypot(p.x - x, p.z - z) > W.r + 0.5) L.standStorjMage(x, z);
    rises(s.rising.storj, camera, x, W.y, z, WARDEN_RING * 0.95, away < RISING.ring.near, elapsed);
    staffDust(s.rising.storjStaff, camera, m, x, z, away, elapsed);
  };
  // Aras-Son behind the Armory's counter, `size` of a mage's height, while the view is within `near` of him: told of everyone near him.
  const ARMORER = { near: 160, size: 0.8 }, ARMORER_AT = L.GUARDS.find((g) => g.kind === "armorer");
  const armorerSees = (m, who, px, py, pz) => {
    const W = ARMORER_AT, x = px - W.x, z = pz - W.z, sn = Math.sin(W.yaw), cs = Math.cos(W.yaw);
    m.see(who, x * cs - z * sn, py - W.y, x * sn + z * cs);
  };
  const armorerUpdate = (s, dt, cave) => {
    const W = ARMORER_AT, m = s.arasSon, away = Math.hypot(camera.position.x - W.x, camera.position.z - W.z), p = cave && cave.root.position;
    m.node.visible = away < ARMORER.near;
    if (!m.node.visible) return;
    if (p) armorerSees(m, cave, p.x, p.y - cave.baseY, p.z);
    for (const rec of BL.net.remotes.values()) {
      if (!rec.body || !yardZone(rec.zone)) continue;
      const at = ZM.offsetOf(rec.zone);
      armorerSees(m, rec, rec.x + at.x, rec.y, rec.z + at.z);
    }
    m.update(dt, away);
  };
  const guardSpeak = (who) => {
    const g = scene && scene.guards.find((k) => k.at.kind === who);
    if (!g) return;
    if (who === "frey") { if (scene.frey.calm) freySays(scene, freyAtCourt(scene) ? FREY_LINES.court : FREY_LINES.islet); return; }
    const lines = GUARD_LINES[who];
    guardSay(g, lines[g.line++ % lines.length]);
  };
  const guardSay = (g, line) => {
    // As tall as Old Gunnar and Aras-Son are, their words stand beside them, clear of their faces.
    const B = fx.sayAt(g.at.x, (g.at.y || 0) + FREY_SAYS.y, g.at.z, line, 2.6);
    if (B) B.beside = FREY_SAYS.beside;
  };
  // ---------- the ships ----------
  // How far a ship at (x, z) turned `yaw` would stand in what it must keep off, along its hull's circles: water too
  // shallow for its keel (more the shallower), another ship (by how far their hulls would overlap; one going under is sailed straight over) and the rowboat (by how
  // near it would come), and ShipWars' arena while it is closed to her (`swDepth`): a move may never add to it, so a ship stops at a shore, another ship or the boat and works
  // its way off again.
  const SHIP_CIRCLES = [-0.8, -0.4, 0, 0.4, 0.8];
  const shipFoul = (w, x, z, yaw, s) => {
    const g = w.at, f = s.ferry, sn = Math.sin(yaw), cs = Math.cos(yaw), r = g.beam * 1.05, low = L.SEA - g.keel - 0.4;
    let foul = 0;
    for (let i = 0; i < SHIP_CIRCLES.length; i++) {
      const a = SHIP_CIRCLES[i] * g.bow, px = x + sn * a, pz = z + cs * a;
      const ground = L.heightAt(px, pz);
      if (ground > low) foul += 1 + ground - low;
      if (sw.shut && !w.sw && (sw.fought || w.raid)) foul += swDepth(px, pz, r);
      const boat = Math.hypot(px - f.x, pz - f.z) - r - 2.5;
      if (boat < 0) foul -= boat;
      for (let k = 0; k < s.ships.length; k++) {
        const o = s.ships[k].at;
        if (o === g || o.z > L.PARKED || s.ships[k].hidden || o.under) continue;
        // A visitor's own ship takes no account of the stand she was put out from until she is clear of it.
        if (w.inst && w.inst.stand === s.ships[k] && !w.inst.clear) continue;
        const osn = Math.sin(o.yaw), ocs = Math.cos(o.yaw), or = o.beam * 1.05;
        for (let j = 0; j < SHIP_CIRCLES.length; j++) {
          const b = SHIP_CIRCLES[j] * o.bow, gap = Math.hypot(px - o.x - osn * b, pz - o.z - ocs * b) - r - or - 1;
          if (gap < 0) foul -= gap;
        }
      }
    }
    return foul;
  };
  // How the escorts move: their top speed, how fast they gather way, and how fast they turn going home and while they
  // keep pace with the boat (`follow`). Called out while they are further than `catchFrom` from their place by a rowing
  // boat (setting out from the castle island, their homes by the islet), they come on at `catch` speed, gathering way at
  // `catchAccel` and turning at `catchTurn`, then keep pace as ever once they are near it.
  // How fast the escorts' heading follows the boat's (rad/s), and how far they must have passed each other to change sides.
  const FORM_TURN = 0.5, FORM_SWAP = 4;
  // ---------- sailing ----------
  // The shipyard's fleet (keep-layout.js `SHIPS`' `drive`): the galleon, a great longship and a small one, each sailed
  // from a wheel on its deck (`helm`). By size (`small`, `large`, `galleon`: each faster than the one before and heavier
  // on her helm, the small longship the quickest to turn and gather way, the galleon the fastest ahead; `match` ShipWars' own, both sides' alike): how fast it sails ahead (`speed`) and
  // astern (`back`), how quickly it gathers way (`accel`) and loses it with no hand on the wheel (`drag`), how fast it
  // turns with way on (`turn`, `still` of that lying still), and how long each of its guns takes to load (`cool`).
  // Its helm is taken within `reach` of the wheel. The side its helmsman looks out over fires: no guns bear within
  // `bear` (a sine) of dead ahead or astern; the guns train `train` fore and aft with the view and lift with its
  // pitch as a manned cannon's do; one action fires every loaded gun of that side in turn from the bow aft, `ripple`
  // apart. A red tower's ball takes a point off its hull, each sitting it `low` of its draught lower; at none it goes
  // under over `sink` s, whoever is aboard stands on the shipyard's quay, and it is back at its mooring whole. Left
  // within `home` of its mooring it eases back onto it (`berth` m/s) and is mended; one that lies against a quay is
  // warped off it sideways at `warp` m/s as its helm is taken there.
  const SAIL = { small: { speed: 8.8, back: 4, accel: 2.8, drag: 2.2, turn: 0.72, cool: 3 }, large: { speed: 9.6, back: 3.75, accel: 2.55, drag: 1.4, turn: 0.45, cool: 4 }, galleon: { speed: 12.15, back: 3.75, accel: 2.4, drag: 1, turn: 0.3, cool: 5 },
    match: { speed: BL.keepShipWars.CLASS.speed, back: 5, accel: BL.keepShipWars.CLASS.accel, drag: 1.8, turn: BL.keepShipWars.CLASS.turn, cool: BL.keepShipWars.CLASS.cool },
    still: 0.35, reach: 2.8, reachLarge: 3.4, reachGalleon: 3.8, bear: 0.35, train: 0.3, ripple: 0.2, low: 0.12, sink: 3.2, home: 30, berth: 1.6, warp: 2.4 };
  // The helm's view from further off: scrolling out from the helmsman's shoulder draws the view back to circle the
  // whole ship (`start` of its length off to begin with, between `min` and `max`, `match` in ShipWars), as the rowboat's circles the boat:
  // looking about turns it round the ship and tilts it, from low over the water astern (`low`) to nearly straight down
  // (`high`), so the side that bears and the aim stay as they were; scrolling in under `min` comes back to the
  // shoulder. It is laid over the pilot's own view after the pilot has set it and taken off again before the next
  // frame reads it (`helmView`, `helmUnview`), so the pilot never knows.
  const HELM_VIEW = { min: 14, max: 150, match: 400, start: 1.9, low: 0.1, high: 1.48, ease: 5, quiet: 0.35 };
  const helmZoom = (factor) => {
    const s = scene, V = s && s.helmCam;
    if (!V || !s.sail) return false;
    if (V.quiet > 0) return true;
    if (V.on) {
      V.h *= factor;
      if (V.h < HELM_VIEW.min) { V.on = false; V.quiet = HELM_VIEW.quiet; }
      V.h = clamp(V.h, HELM_VIEW.min, s.sail.sw ? HELM_VIEW.match : HELM_VIEW.max);
      return true;
    }
    if (factor <= 1 || pilot.view === "first-person") return false;
    V.on = true; V.ship = s.sail; V.h = clamp(s.sail.at.bow * HELM_VIEW.start, HELM_VIEW.min, HELM_VIEW.max); V.quiet = HELM_VIEW.quiet * 0.5;
    return true;
  };
  const helmView = (s, dt) => {
    const V = s.helmCam;
    V.quiet = Math.max(0, V.quiet - dt);
    if (!s.sail) V.on = false;
    V.mix += ((V.on ? 1 : 0) - V.mix) * Math.min(1, dt * HELM_VIEW.ease);
    if (V.mix < 0.003 || !V.ship) { V.mix = V.on ? V.mix : 0; return; }
    V.show += (V.h - V.show) * Math.min(1, dt * 8);
    const g = V.ship.at, k = V.mix * V.mix * (3 - 2 * V.mix), P = camera.position, T = camera.target, yaw = pilot.orbit.yaw, ty = L.SEA + g.helm.y;
    const tilt = clamp(pilot.orbit.pitch, HELM_VIEW.low, HELM_VIEW.high), flat = Math.cos(tilt) * V.show;
    V.px = P.x; V.py = P.y; V.pz = P.z; V.tx = T.x; V.ty = T.y; V.tz = T.z; V.held = true;
    P.x += (g.x + Math.sin(yaw) * flat - P.x) * k; P.y += (ty + Math.sin(tilt) * V.show - P.y) * k; P.z += (g.z + Math.cos(yaw) * flat - P.z) * k;
    T.x += (g.x - T.x) * k; T.y += (ty - T.y) * k; T.z += (g.z - T.z) * k;
  };
  const helmUnview = (s) => {
    const V = s.helmCam;
    if (!V.held) return;
    V.held = false;
    camera.position.x = V.px; camera.position.y = V.py; camera.position.z = V.pz; camera.target.x = V.tx; camera.target.y = V.ty; camera.target.z = V.tz;
  };
  // From the helmsman's own eyes neither the ship they steer nor their own body is drawn, so no sail, hull or arm on
  // the wheel stands between them and the sea: both hidden once the view is final and shown again before the next
  // frame's work (her wake and the rest go by whether she shows).
  const UNSEEN = [null, null];
  const helmEyes = (s) => {
    if (!s.sail || pilot.view !== "first-person") return;
    UNSEEN[0] = s.sail.node; UNSEEN[1] = avatar ? avatar.root : null;
    for (let i = 0; i < 2; i++) if (UNSEEN[i] && UNSEEN[i].visible) UNSEEN[i].visible = false; else UNSEEN[i] = null;
  };
  const helmUneyes = () => { for (let i = 0; i < 2; i++) if (UNSEEN[i]) { UNSEEN[i].visible = true; UNSEEN[i] = null; } };
  const SAIL_SHOT = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, AIM_GUN = { ship: null, gun: null, t: null }, TOWER_AT = { x: 0, y: 0, z: 0, yaw: 0, v: 0, on: false };
  const helmLeave = () => document.getElementById("keep-cannon-leave");
  // The wheel's stool where the ship now lies, and its helmsman sat on it.
  const placeHelm = (w) => {
    const g = w.at, S = w.sail, st = S.seat, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = g.helm.a + KM.HELM.z * S.hs;
    st.x = g.x + sn * a; st.z = g.z + cs * a; st.y = w.node.position.y + g.helm.y + KM.HELM.y * S.hs; st.ry = g.yaw;
    st.footFloor = w.node.position.y + g.helm.y; st.seatFront = .27 * S.hs;
    // Her green circle shows only while her helm is free and she is afloat.
    // Moored at her dock, she is boarded from its circle instead.
    const home = !!S.dock && atHome(w), free = !st.sitter && !S.remote && !S.npc && !S.scenery && S.sink < 0;
    if (S.stand) S.stand.visible = free && !home;
    if (S.dock) S.dock.node.visible = free && home;
    carrySitter(st, sn, cs);
  };
  const buildFleet = (s) => {
    s.sail = null; s.aimGun = null;
    // The smoke screen's plumes, one set for the fleet (`layScreen`).
    s.screen = { t: -3, puffs: Array.from({ length: SHIP_ACTS[2].puffs }, () => { const n = createNode({ geometry: KM.ashPuff(), visible: false, sightHidden: true }); addChild(root, n); return { n, x: 0, y: 0, z: 0, t: 0, spin: 0, rise: 0 }; }) };
    s.helmCam = { on: false, ship: null, h: 30, show: 30, mix: 0, quiet: 0, held: false, px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0 };
    // The seat of a ship's gun this visitor mans (`manShipGun`), one for the page, moved to the gun.
    s.gunner = null;
    s.gunSeat = { kind: "shipgun", counterHeight: .67, x: 0, y: 0, z: 0, floor: 0, ry: 0, ground: false, sitter: null, walkAt: { x: 0, z: 0 }, lockMovement: false, keepEquipment: true, allowWeapons: true, act: () => { leaveShipGun(); return true; } };
    // The Oogas' ships: the shipyard's three stands, moored there as scenery (a visitor's own ship is put out from a
    // dock's boat menu, `launch`, and the stands' helms are nobody's), the visitors' own (`s.pool`), and the castle's
    // guards and the rowboat's escorts, which keep to their duty and are nobody's to sail (`npc`). ShipWars' two on show
    // off its dock (`display`) are both.
    s.fleet = s.ships.filter((w) => w.at.role !== "raider");
    // The Cursed's ship has a wheel modelled at her helm already.
    s.fleet.forEach((w, i) => {
      const g = w.at, big = g.kind === "galleon", C = w.sw ? SAIL.match : heavy(g) ? SAIL.galleon : g.scale < 0.2 ? SAIL.small : SAIL.large, m = g.scale, hs = big ? 1.2 : clamp(g.scale * 2.4, 0.45, 0.9), scenery = g.stand && !w.inst || g.role === "display";
      const wheel = createNode({ geometry: g.kind === "cursed" ? null : KM.helm(), position: { x: 0, y: g.helm.y / m, z: g.helm.a / m }, scale: { x: hs / m, y: hs / m, z: hs / m } });
      addChild(w.node, wheel);
      if (!scenery) { input.add(wheel, { kind: "keep-helm", index: i }, { radius: 1.3 }); targets.push(wheel); }
      w.sail = { C, hs, npc: g.role === "guard" || g.role === "escort" || g.role === "display", scenery, away: false, v: 0, w: 0, hp: g.hull, sink: -1, cast: 0, side: 0, train: 0, elev: 0.15, tx: 0, tz: 0, aimed: false, ashore: false, shoreAt: -1, acts: SHIP_ACTS.map(() => ({ on: 0, wait: 0 })), rip: -1, ripSide: 0, ripT: 0, carried: false, from: { ship: true },
        guns: g.guns.map(([a, c, y, size]) => ({ a, c, y, size, side: c > 0 ? 1 : -1, wait: 0 })),
        seat: { kind: "helm", forward: 0, seatFront: .27, x: 0, y: 0, z: 0, floor: 0, ry: 0, ground: false, sitter: null, walkAt: { x: 0, z: 0 }, lockMovement: false, keepEquipment: true, act: () => { if (!exitToDock()) leaveHelm(); return true; } } };
      // Where she is mended (`hurtAt`): a place on her deck where each blow fell, as many as `MEND` gives her kind, each
      // shown while the hull lost there (`pts`) is not yet mended, its light made the first time it is (`mendLight`).
      w.sail.mend = Array.from({ length: heavy(g) ? MEND.galleon : g.scale < 0.2 ? MEND.small : MEND.large }, () => {
        const at = createNode({ scale: { x: 1 / m, y: 1 / m, z: 1 / m }, visible: false });
        addChild(w.node, at);
        return { a: 0, c: 0, y: 0, pts: 0, at, ring: null, holo: null };
      });
      // The blows seen to fall on her where another page says what her hull is (`noteHit`): [along, across, when] each.
      w.sail.hits = new Float32Array(MEND.seen * 3); w.sail.hitNext = 0;
      // Where to stand to take her helm: the docks' white ring and ship of light (`HOLO`), on her deck at the
      // helmsman's place, as large as her breadth there lets it be (`helmRing`; anywhere in it takes her helm, `helmZone`).
      if (!scenery) {
        const k = helmRing(g), y = (g.helm.y + 0.08) / m, z = (g.helm.a + KM.HELM.z * hs) / m;
        w.sail.stand = boardMark(w.node, 0, y, z, k / m);
        if (!w.sail.npc) { w.sail.stand.holo = holoMark(w.node, 0, y, z, k / HOLO.k / m); holoSay(w.sail.stand.holo, "Steer"); }
      }
      // A ship moored at a dock is boarded from it: a white ring on the dock close beside her, nearest her helm, where
      // Space takes her helm (`dockSpot`, `nearHelm`).
      // It is half the reach across, a glowing green ring with a fence of short green beams turning round its edge
      // (`boardUpdate`), as the wand's loadup's ring is, without its rune.
      if (g.role === "docked" && !scenery) {
        const d = dockSpot(g);
        if (d) w.sail.dock = { x: d.x, y: d.y, z: d.z, node: boardMark(root, d.x, d.y + 0.06, d.z) };
      }
      placeHelm(w);
    });
  };
  // Where a moored ship is boarded from her dock (`dockSpot`): the first place on a deck at the docks' own level
  // (keep-layout.js `deckAt`, within `level` of the shipyard's, so a ramp or plank up her side is passed over),
  // stepping out from her side, then `in` metres onto it (or the middle of a narrower pier, so its edge or raised
  // coping never cuts the circle), along her from her helm toward her middle; `r` the circle's reach, and how near her
  // home she must lie (`home`) for it to stand.
  const DOCK_BOARD = { r: 1.4, in: 0.8, home: 2, level: 0.4 };
  // The boarding place's and the helm's look (`boardMark`): a glowing white ring `r` m round, `beams` short white beams
  // `tall` m tall and `wide` across turning round its edge at `spin` rad/s, as the wand's loadup's ring has, without its
  // rune. A rowboat's shows only to a view within `seen` metres.
  const BOARD_MARK = { r: 0.7, beams: 12, tall: 0.38, wide: 0.2, spin: 0.3, seen: 90 };
  // One on `parent` at (x, y, z) in its frame, `k` its scale there (1 on the root, a ship's 1 / her scale on her node).
  // `look`, a mark of another kind (ShipWars' rings): its ring's `tone` and beams' `beam`
  // (keep-models.js `boardRing`, `auroraBeam`), how many beams (`beams`) and how tall and wide each is (`tall`, `wide`,
  // in the ring's own units, so as large as `k` makes it).
  const MARK_LOOK = { tone: 0, beam: 3, beams: BOARD_MARK.beams, tall: BOARD_MARK.tall, wide: BOARD_MARK.wide };
  const boardMark = (parent, x, y, z, k = 1, look = MARK_LOOK) => {
    const node = createNode({ position: { x, y, z }, scale: { x: k, y: k, z: k }, sightHidden: true }), dk = BOARD_MARK.r / KM.BOARD_R;
    node.ring = createNode({ geometry: KM.boardRing(look.tone), rotation: { x: -Math.PI / 2, y: 0, z: 0 }, scale: { x: dk, y: dk, z: 1 }, sightHidden: true });
    addChild(node, node.ring);
    const fence = [];
    for (let i = 0; i < look.beams; i++) { const n = createNode({ geometry: KM.auroraBeam(look.beam), sightHidden: true }); addChild(node, n); fence.push({ n, phase: i * 1.7 }); }
    addChild(parent, node);
    node.fence = fence; node.look = look;
    return node;
  };
  // Its beams turned round it, each facing the view (`wx`, `wz` where it stands, `yaw` its frame's turn).
  const turnMark = (node, wx, wz, yaw, t, eye = camera.position) => {
    const turn = t * BOARD_MARK.spin, F = node.fence, look = node.look;
    for (let i = 0; i < F.length; i++) {
      const f = F[i], n = f.n, a = turn + i / F.length * Math.PI * 2, fx = Math.cos(a) * BOARD_MARK.r * 0.97, fz = -Math.sin(a) * BOARD_MARK.r * 0.97;
      n.position.x = fx; n.position.y = 0; n.position.z = fz;
      n.rotation.y = Math.atan2(eye.x - wx, eye.z - wz) - yaw;
      n.scale.x = look.wide; n.scale.y = look.tall * (0.8 + 0.2 * Math.sin(t * 5 + f.phase)); n.scale.z = 1;
      n.smokeOpacity = 0.6 + 0.4 * Math.sin(t * 6 + f.phase) ** 2;
    }
  };
  // The land's lights and banner for the halls' quests (keep-alchemy.js), `MARK` the circle in orange and `R` its own reach.
  BL.keepGuide = { beam: drawBeam, mark: boardMark, turn: turnMark, banner, MARK: { ...MARK_LOOK, tone: 2, beam: 2 }, R: BOARD_MARK.r };
  const boardUpdate = (s, t) => {
    for (const w of s.fleet) {
      const S = w.sail;
      if (S.dock && S.dock.node.visible) turnMark(S.dock.node, S.dock.x, S.dock.z, 0, t);
      if (S.stand && S.stand.visible) turnMark(S.stand, S.seat.x, S.seat.z, w.at.yaw, t);
      if (S.stand && S.stand.holo) holoTurn(S.stand.holo, S.stand.visible && Math.hypot(camera.position.x - S.seat.x, camera.position.z - S.seat.z) < BOARD_MARK.seen, S.seat.x, S.seat.z, w.at.yaw, t);
    }
    // The rowboats', put away while the visitor is out in one.
    for (const f of s.ferries) {
      if (!f.stand) continue;
      const m = f.mark;
      m.node.visible = !s.myBoat.seat.sitter && Math.hypot(camera.position.x - m.x, camera.position.z - m.z) < BOARD_MARK.seen;
      if (m.node.visible) turnMark(m.node, m.x, m.z, 0, t);
      if (m.holo) holoTurn(m.holo, m.node.visible, m.x, m.z, 0, t);
    }
  };
  // Where to stand on a deck (`onDeck(x, z)`) stepping out from (x, z) along (ux, uz): `into` metres onto it, or the middle
  // of a narrower one, `in` from its edge; null with none there.
  const deckSpot = (x, z, ux, uz, onDeck, into = DOCK_BOARD.in) => {
    for (let d = 0.2; d < 5; d += 0.2) {
      if (!onDeck(x + ux * d, z + uz * d)) continue;
      let wide = 0;
      while (wide < 2 * into && onDeck(x + ux * (d + wide + 0.2), z + uz * (d + wide + 0.2))) wide += 0.2;
      if (wide < 1) return null;
      const at = Math.min(into, wide / 2), k = d + at, ix = x + ux * k, iz = z + uz * k;
      return { x: ix, y: L.deckAt(ix, iz), z: iz, in: at };
    }
    return null;
  };
  // Every dock's own, where a ship is chosen (and, by `helmRing`, a free helm's): its ring `k` times the size, `in` m onto the dock (`yard` on the shipyard's
  // quay) or in the middle of a narrow pier, there only as large as keeps it `clear` of both edges; anywhere in it boards,
  // and over it, `y` m up, a great longship of white light at `scale`, turning at `spin` rad/s as she bobs, in faint white
  // rays that rise to her from the ring, `beams` of them apart from the rest, all as much smaller as the ring is.
  const HOLO = { k: 2, in: 2.2, clear: 0.1, y: 2.75, scale: 0.027, spin: 0.35, beams: 9, word: { y: 4.45, tall: 0.95 } };
  let holoShip = null;
  // One on `parent` at (x, y, z) in its frame, `k` its scale there; `shape`, another thing in light, at `scale`, in the ship's place, and `up`, how high it hangs.
  const holoMark = (parent, x, y, z, k, shape = null, scale = HOLO.scale, up = HOLO.y) => {
    if (!shape && !holoShip) { holoShip = LONGSHIP.whole("great", "own", (c) => { const t = Math.min(1, (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255 * 2.1); return [Math.round(58 + 186 * t), Math.round(118 + 132 * t), Math.round(176 + 79 * t)]; }); holoShip.glass = 0.4; }
    const node = createNode({ position: { x, y, z }, scale: { x: k, y: k, z: k }, sightHidden: true }), ship = createNode({ geometry: shape || holoShip, position: { x: 0, y: up, z: 0 }, scale: { x: scale, y: scale, z: scale }, sightHidden: true });
    const light = createNode({ geometry: KM.holoLight(), scale: { x: 3.5, y: up + 0.25, z: 1 }, sightHidden: true }), beams = [];
    addChild(node, ship, light);
    for (let i = 0; i < HOLO.beams; i++) { const n = createNode({ geometry: KM.auroraBeam(3), scale: { x: 0.13, y: up * (0.86 + 0.14 * ((i * 7) % 3) / 2), z: 1 }, sightHidden: true }); addChild(node, n); beams.push(n); }
    addChild(parent, node);
    return { node, ship, light, beams, word: null, up };
  };
  // What to do in the ring under it, in light over the ship of light (`HOLO.word`: how high, how tall): "Board" at a dock,
  // "Steer" at a free wheel, a side's name at each of ShipWars' rings.
  const holoSay = (H, word) => {
    H.word = createNode({ geometry: KM.holoWord(word), position: { x: 0, y: HOLO.word.y, z: 0 }, scale: { x: HOLO.word.tall, y: HOLO.word.tall, z: 1 }, sightHidden: true });
    addChild(H.node, H.word);
  };
  // Turned for the view where it is `shown` (`wx`, `wz` where it stands, `yaw` its frame's turn), `lean` off upright.
  const holoTurn = (H, shown, wx, wz, yaw, t, lean = 0) => {
    H.node.visible = shown;
    if (!shown) return;
    const face = Math.atan2(camera.position.x - wx, camera.position.z - wz) - yaw;
    H.ship.rotation.y = t * HOLO.spin; H.ship.rotation.z = lean + Math.sin(t * 0.9) * 0.05; H.ship.position.y = H.up + Math.sin(t * 1.3) * 0.07;
    if (H.word) H.word.rotation.y = face;
    H.light.rotation.y = face; H.light.smokeOpacity = 0.72 + 0.08 * Math.sin(t * 2.1);
    for (let i = 0; i < H.beams.length; i++) {
      const n = H.beams[i], a = i * 2.4 + t * 0.12, r = 0.35 + 0.9 * ((i * 5) % HOLO.beams) / HOLO.beams;
      n.position.x = Math.cos(a) * r; n.position.z = Math.sin(a) * r; n.rotation.y = face; n.smokeOpacity = 0.14 + 0.16 * Math.sin(t * 1.4 + i * 1.9) ** 2;
    }
  };
  // On a dock abreast of its rowboat's rower's bench, on whichever side it lies, `into` m from its edge (`deckSpot`).
  const boatSpot = (f, into) => {
    const sn = Math.sin(f.yaw), cs = Math.cos(f.yaw), onDeck = (x, z) => L.deckAt(x, z) !== null;
    return deckSpot(f.seat.x, f.seat.z, cs, -sn, onDeck, into) || deckSpot(f.seat.x, f.seat.z, -cs, sn, onDeck, into);
  };
  const dockSpot = (g) => {
    const h = g.home, sn = Math.sin(h.yaw), cs = Math.cos(h.yaw), onDeck = (x, z) => { const y = L.deckAt(x, z); return y !== null && Math.abs(y - L.SHIPYARD.y) <= DOCK_BOARD.level; };
    for (const k of [1, 0.75, 0.5, 0.25, 0, -0.25, -0.5]) {
      const a = g.helm.a * k, half = L.shipHalf(g, a);
      for (const side of [1, -1]) {
        const c = side * half, d = deckSpot(h.x + sn * a + cs * c, h.z + cs * a - sn * c, side * cs, -side * sn, onDeck);
        if (d) return d;
      }
    }
    return null;
  };
  const atHome = (w) => Math.hypot(w.at.x - w.at.home.x, w.at.z - w.at.home.z) < DOCK_BOARD.home;
  // Whether the helm `nearHelm` last found is taken from her dock's circle.
  let helmFromDock = false;
  // How near the helmsman's place a body must stand to take a ship's helm, by her size: `along` her that reach, and
  // `across` her no further than her deck's breadth there and a step over her side (onto a pier alongside).
  const helmReach = (w) => w.at.kind === "galleon" ? SAIL.reachGalleon : w.at.scale < 0.2 ? SAIL.reach : SAIL.reachLarge;
  // The ring at her helm, as many times a small one's size, and the reach taken no less than it.
  const helmRing = (g) => Math.min(HOLO.k, (L.shipHalf(g, g.helm.a) - HOLO.clear) / BOARD_MARK.r);
  const helmZone = (w) => { if (!w.zone) { const r = helmReach(w), ring = BOARD_MARK.r * helmRing(w.at); w.zone = { along: Math.max(r, ring), across: Math.max(ring, Math.min(r, L.shipHalf(w.at, w.at.helm.a) + 0.5)) }; } return w.zone; };
  // The ship whose free helm a body at (x, z) with its feet at `feet` stands by, or null: a stand's (from her dock's
  // circle), the visitor's own (on her deck by the wheel, or from a dock or shore beside her, `BOARD_SHIP`), never a
  // guard's, an escort's or another player's.
  const BOARD_SHIP = { reach: 3.2, rise: 2.6 };
  const nearHelm = (x, z, feet) => {
    helmFromDock = false;
    if (!scene || !scene.fleet || scene.sail) return null;
    for (let i = 0; i < scene.fleet.length; i++) {
      const w = scene.fleet[i], S = w.sail;
      if (S.remote || S.npc || S.scenery || (w.inst && !w.inst.own)) continue;
      if (S.dock && !S.seat.sitter && S.sink < 0 && atHome(w) && Math.hypot(x - S.dock.x, z - S.dock.z) < DOCK_BOARD.r && Math.abs(feet - S.dock.y) < 0.6) { helmFromDock = true; return w; }
      // The visitor's own, left alongside a dock or a shore: boarded from beside her.
      if (w.inst && !S.seat.sitter && S.sink < 0 && L.shipTop(x, z) === null && Math.abs(feet - L.SEA - w.at.helm.y) < BOARD_SHIP.rise) {
        const g = w.at, dx = x - g.x, dz = z - g.z, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = dx * sn + dz * cs, c = dx * cs - dz * sn, ca = clamp(a, -g.bow, g.bow);
        if (Math.hypot(a - ca, Math.max(0, Math.abs(c) - L.shipHalf(g, ca))) < BOARD_SHIP.reach) { helmFromDock = true; return w; }
      }
      if (S.seat.sitter || S.sink >= 0 || Math.abs(feet - L.SEA - w.at.helm.y) >= 1.7) continue;
      const Z = helmZone(w), dx = x - S.seat.x, dz = z - S.seat.z, sn = Math.sin(w.at.yaw), cs = Math.cos(w.at.yaw), a = (dx * sn + dz * cs) / Z.along, c = (dx * cs - dz * sn) / Z.across;
      if (a * a + c * c < 1) return w;
    }
    return null;
  };
  const CAST_CLEAR = 2;
  // What keeps the visitor from sailing a ship of class `cls`: "buy" (the great longship and the galleon are bought
  // from Old Gunnar), "cannon" (none of the longships until Old Gunnar's Cannon Basics is done), or null; on a debug page
  // nothing (`DEBUG_BUY`). The boat menu and every helm ask the same.
  const mayTake = (cls) => {
    if (DEBUG_BUY) return null;
    if (cls !== "small" && !progress.owns(cls)) return "buy";
    if (quests.stage("cannon") !== "done") return "cannon";
    return null;
  };
  // Clear water a little off the dock the rowboat stand `f` lies by, for a ship of class `cls`: out from the dock's
  // nearest point through the berth, `LAUNCH.from` to `to` m in `step`s, at each bow out to sea or lying along the
  // dock either way, and `side` m to either side, the first where she fouls nothing (`sailFoul`); null if there is none.
  const LAUNCH = { from: 8, to: 70, step: 3, side: [0, 10, -10] }, LAUNCH_AT = { x: 0, z: 0, yaw: 0 }, LAUNCH_DOCK = { x: 0, z: 0, y: 0, d: 0 };
  const launchSpot = (cls, f) => {
    const rig = scene.pool.find((w) => shipClass(w) === cls);
    if (!rig) return null;
    let ux = Math.sin(f.yaw), uz = Math.cos(f.yaw);
    if (L.nearDock(f.x, f.z, 30, LAUNCH_DOCK)) { const dx = f.x - LAUNCH_DOCK.x, dz = f.z - LAUNCH_DOCK.z, l = Math.hypot(dx, dz); if (l > 0.3) { ux = dx / l; uz = dz / l; } }
    const out = Math.atan2(ux, uz), yaws = [out, out + Math.PI / 2, out - Math.PI / 2], I = rig.inst, clear = I.clear;
    // Tested clear of every ship, her own stand too.
    I.clear = true;
    try {
      for (let d = LAUNCH.from + rig.at.beam; d <= LAUNCH.to; d += LAUNCH.step) {
        for (const side of LAUNCH.side) {
          const x = f.x + ux * d + uz * side, z = f.z + uz * d - ux * side;
          for (const yaw of yaws) if (sailFoul(rig, x, z, yaw, scene) === 0) { LAUNCH_AT.x = x; LAUNCH_AT.z = z; LAUNCH_AT.yaw = yaw; return LAUNCH_AT; }
        }
      }
    } finally { I.clear = clear; }
    return null;
  };
  // A ship of class `cls` chosen from the boat menu at the stand `f`: put out whole a little off the dock
  // (any they had out is gone), and the visitor sat at her helm.
  const launch = (cls, f) => {
    const cave = people && people.player;
    if (!cave || !scene || scene.sail || mayTake(cls)) return false;
    const at = launchSpot(cls, f);
    if (!at) { hud.toast("There's no clear water for her here. Try another dock."); return false; }
    if (scene.mine) retireShip(scene, scene.mine);
    const w = ownShip(scene, cls, at.x, at.z, at.yaw);
    if (!w) { hud.toast("Every ship of that kind is out. Try again in a moment."); return false; }
    w.inst.clear = true;
    return takeHelm(w, true);
  };
  const takeHelm = (w, anywhere = false) => {
    const cave = people && people.player;
    if (!cave || scene.sail || w.sail.sink >= 0 || w.sail.npc || w.sail.scenery) return false;
    // Another player's ship is theirs to steer.
    if (w.inst && !w.inst.own) { hud.toast(`That's ${w.inst.name || "another player"}'s ship. You can ride along or man one of her guns.`); return false; }
    // The great longships and the galleon are bought from Old Gunnar in his hall once the ship level allows (keep-progress.js
    // `SHIP_BUY`), and are the visitor's to sail from then on.
    const cls = shipClass(w);
    // A ShipWars ship is her captain's for the match, whatever they own; on a debug page every helm is open (`DEBUG_BUY`),
    // bought or not and with or without Old Gunnar's quest, for testing.
    const why = w.sw ? null : mayTake(cls);
    if (why === "buy") {
      const B = PROG.canBuyShip(progress.state, cls), what = cls === "galleon" ? "The galleon" : "The great longships";
      hud.toast(`${what} must be bought from Old Gunnar in his hall by the bridge first: ship level ${B.ship}${B.level > 1 ? ` and level ${B.level}` : ""}, ${B.price} bananas.`);
      return false;
    }
    // Not even the small ones until Old Gunnar's first quest, Cannon Basics, is done.
    if (why === "cannon") {
      hud.toast("The longships aren't yours to sail yet. Finish Old Gunnar's Cannon Basics first.");
      return false;
    }
    const S = w.sail;
    // Stood up again where they are, until the helm is left somewhere else.
    S.seat.walkAt.x = cave.root.position.x; S.seat.walkAt.z = cave.root.position.z; S.seat.floor = cave.root.position.y - cave.baseY;
    placeHelm(w);
    if (!people.sitPlayer(S.seat, anywhere)) return false;
    S.seat.lockMovement = true;
    scene.sail = w; S.away = true;
    fitShip(w, true);
    levelCard.ship = true;
    shipEmblem(w, cave);
    // Taken at its mooring, a ship that lies against a quay is warped off it first (keep-layout.js `cast`).
    // A visitor's own ship, put out where her stand lies, is warped off far enough to clear the stand wholly (her own
    // breadth and the stand's, and `CAST_CLEAR` more), so she has room to turn.
    S.cast = w.at.cast && Math.hypot(w.at.x - w.at.home.x, w.at.z - w.at.home.z) < 2 ? (w.inst ? Math.max(Math.abs(w.at.cast), 2 * w.at.beam + CAST_CLEAR) : Math.abs(w.at.cast)) : 0;
    // The helm is worked with the pointer free, as the rowboat is: whoever came aiming leaves combat's look for it
    // (given back as they step off), so the mouse lays the guns and a drag turns the view.
    S.carried = !!cave.weapon.aiming;
    if (S.carried) pilot.modeAction("mode-toggle");
    pilot.orbit.yaw = pilot.orbit.tYaw = w.at.yaw + Math.PI;
    pilot.orbit.pitch = pilot.orbit.tPitch = 0.4;
    const out = helmLeave();
    out.textContent = "Leave helm"; out.hidden = false;
    shipBar(w);
    BL.hud.clearToast("captain");
    // Red Sails: at a small longship's wheel, out after the red sails.
    if (!w.sw && w.at.scale < 0.2 && quests.stage("sails") === "helm" && quests.advance("sails", "hunt")) hud.toast("Quest updated: sail west and find the three ships with red sails");
    hud.hint(COARSE ? "The stick sails and steers. Tap the water to fire at it. Drag to look, pinch to see further." : "W S: sail · A D: steer · Mouse: lay the guns · Click: fire · Drag: look · Scroll: nearer or further · X: leave the helm", 10000);
    return true;
  };
  // Where the helmsman steps off: a dock or a shore within reach at about the deck's height, else the deck beside the
  // wheel.
  // `shoreSpot` writes the dock or shore spot into the seat and answers whether there is one.
  const shoreSpot = (w, cave) => {
    const g = w.at, st = w.sail.seat, deck = L.SEA + g.helm.y;
    for (const d of LAND_REACH) for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2, x = st.x + Math.sin(a) * d, z = st.z + Math.cos(a) * d;
      if (L.shipTop(x, z, 0.3) !== null || L.waterAt(x, z) !== null || L.inWard(x, z)) continue;
      const top = L.supportAt(x, z, deck + 1.5);
      if (Math.abs(top - deck) > 1.5 || !walkableFor(x, z, x, z, top, cave.bodyHeight, cave)) continue;
      st.walkAt.x = x; st.walkAt.z = z; st.floor = top;
      return true;
    }
    return false;
  };
  const helmLanding = (w, cave, stay = false) => {
    if (!stay && shoreSpot(w, cave)) return;
    const g = w.at, st = w.sail.seat, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = g.helm.a + KM.HELM.z * w.sail.hs, c = 1.1 * w.sail.hs;
    st.walkAt.x = g.x + sn * a + cs * c; st.walkAt.z = g.z + cs * a - sn * c; st.floor = L.SEA + g.helm.y;
  };
  // The helm let go of: its helmsman's own view back, the panel and the button put away.
  // A ship's class as the progress reads it (keep-progress.js `SHIP_CLASSES`).
  const shipClass = (w) => w.at.kind === "galleon" ? "galleon" : w.at.scale < 0.2 ? "small" : "large";
  // The visitor's upgrades for her class (bought from Old Gunnar) fitted to the ship they take the helm of: more hull, a
  // quicker reload, more speed. The reload and speed come off again as they leave her; the hull stays as fitted, so
  // damage taken at the helm is still there to mend on her deck (taking the hull back down to its base would count a
  // hull holed only into its upgrade as whole, with no ring to mend it at, and whole again at the next helm).
  const fitShip = (w, on) => {
    // A match ship's are the match's word (`swRow`).
    if (w.sw) return;
    const S = w.sail, g = w.at;
    // The layout's ship outlives a visit, still fitted, so its base hull is read once a page.
    if (!S.baseC) S.baseC = S.C;
    if (g.baseHull === undefined) g.baseHull = g.hull;
    if (!on) { S.C = S.baseC; return; }
    const F = PROG.fitted(progress.state, shipClass(w)), was = g.hull;
    S.C = Object.assign({}, S.baseC, { speed: S.baseC.speed * F.speed, cool: S.baseC.cool * F.reload });
    g.hull = g.baseHull + F.hull;
    S.hp = S.hp >= was ? g.hull : Math.min(S.hp, g.hull);
  };
  // A battle at sea (keep-progress.js `battle` with a ship's class): from a raider's first shot at the visitor or the
  // visitor's first hit on one until neither for `SEA_FIGHT.over` s; one in which they hit a raider and were not sunk
  // pays, by the largest raider fought. And sailing itself: a point of ship experience every `SAIL_XP.per` m under way
  // at a helm or in a rowboat, at most `SAIL_XP.hour` an hour.
  const SEA_FIGHT = { over: 12 }, SEA_RANK = { small: 1, large: 2, galleon: 3 };
  const seaFight = { on: false, quiet: 0, dealt: false, top: null };
  const seaEngaged = (w, dealt) => {
    seaFight.on = true; seaFight.quiet = 0;
    if (dealt) { seaFight.dealt = true; const c = shipClass(w); if (!seaFight.top || SEA_RANK[c] > SEA_RANK[seaFight.top]) seaFight.top = c; }
  };
  const seaLost = () => { seaFight.on = false; seaFight.dealt = false; seaFight.top = null; };
  const sailing = { x: NaN, z: NaN, dist: 0, hour: 0, given: 0 };
  const seaUpdate = (s, dt) => {
    if (seaFight.on && (seaFight.quiet += dt) >= SEA_FIGHT.over) { if (seaFight.dealt && seaFight.top) progress.battle(0, seaFight.top); seaLost(); }
    const cave = people && people.player, boat = s.sail ? s.sail.at : s.ferry && cave && s.ferry.seat.sitter === cave ? s.ferry : null;
    if ((sailing.hour += dt) >= 3600) { sailing.hour = 0; sailing.given = 0; }
    if (!boat) { sailing.x = NaN; return; }
    if (Number.isFinite(sailing.x)) sailing.dist += Math.min(30, Math.hypot(boat.x - sailing.x, boat.z - sailing.z));
    sailing.x = boat.x; sailing.z = boat.z;
    if (sailing.dist >= PROG.SAIL_XP.per) {
      const n = Math.floor(sailing.dist / PROG.SAIL_XP.per);
      sailing.dist -= n * PROG.SAIL_XP.per;
      const give = Math.min(n, PROG.SAIL_XP.hour - sailing.given);
      if (give > 0) { sailing.given += give; progress.sailed(give); }
    }
  };
  const helmDropped = (w) => {
    const S = w.sail, cave = people && people.player;
    if (S.seat.sitter) standOff(w, S.seat.sitter);
    S.seat.lockMovement = false; S.rip = -1; S.ashore = false; S.shoreAt = -1;
    if (S.carried && cave && !cave.weapon.aiming) pilot.modeAction("mode-toggle");
    if (cave && people) people.poseWeapon(cave);
    S.carried = false;
    fitShip(w, false);
    levelCard.ship = false;
    scene.sail = null; scene.aimGun = null;
    const out = helmLeave();
    out.hidden = true; out.textContent = "Leave cannon";
    shipBar(null);
  };
  // Stands whoever sits at a ship's helm up off it, whatever has become of where they meant to step off: at
  // `helmLanding`'s spot, else on the deck beside the wheel or either side of it, else where they sit, so nobody is
  // ever left on a stool with the helm let go of.
  const standOff = (w, cave, stay = false) => {
    const st = w.sail.seat;
    st.lockMovement = false;
    if (!cave || !people || cave.camp.seat !== st) return;
    helmLanding(w, cave, stay);
    if (people.standPlayer(cave)) return;
    const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), deck = L.SEA + g.helm.y;
    for (const [a, c] of [[0, 1.1], [0, -1.1], [-1.4, 0], [1.4, 0.6], [1.4, -0.6]]) {
      const along = g.helm.a + a * w.sail.hs, across = c * w.sail.hs;
      st.walkAt.x = g.x + sn * along + cs * across; st.walkAt.z = g.z + cs * along - sn * across; st.floor = deck;
      if (people.standPlayer(cave)) return;
    }
    // Nowhere fit to stand: up where they sit.
    st.walkAt.x = cave.root.position.x; st.walkAt.z = cave.root.position.z; st.floor = deck;
    if (!people.standPlayer(cave)) { st.sitter = null; cave.camp.seat = null; cave.root.position.y = deck + cave.baseY; }
  };
  // `stay`: on her deck, a shore alongside or not.
  const leaveHelm = (stay = false) => {
    const w = scene && scene.sail;
    if (!w) return false;
    standOff(w, w.sail.seat.sitter, stay);
    helmDropped(w);
    return true;
  };
  // The last dock the visitor stood on (`s.lastDock`, kept across the keep's door on `world.keepLastDock`): where the
  // water brings them back to, and the crew of a ship that is gone; their last dry ground when they have stood on none.
  // A fall into the water within `OFF_SHIP` s of being on a ship is off that ship (`s.onShip`).
  const OFF_SHIP = 4, DOCK_AT = { x: 0, z: 0, y: 0, d: 0 };
  const toLastDock = (s, cave) => {
    const at = s.lastDock || s.safe;
    if (!cave || !at) return false;
    if (cave.camp.seat) { const st = cave.camp.seat; st.lockMovement = false; st.walkAt.x = at.x; st.walkAt.z = at.z; st.floor = at.y; if (!people.standPlayer(cave)) { st.sitter = null; cave.camp.seat = null; } }
    const p = cave.root.position;
    Object.assign(p, { x: at.x, y: cave.baseY + at.y, z: at.z });
    cave.hop = 0; cave.hopV = 0;
    if (s.safe) { s.safe.x = at.x; s.safe.y = at.y; s.safe.z = at.z; }
    s.wet = 0;
    world.keepLastDock = s.lastDock;
    return true;
  };
  // The visitor's ship whose deck the Ooga `cave` stands on, or null.
  const shipUnder = (s, cave) => {
    if (!cave || cave.camp.seat || L.shipTop(cave.root.position.x, cave.root.position.z, 0.2) === null) return null;
    for (const w of s.pool) if (w.inst.on && onDeck(w, cave)) return w;
    return null;
  };
  // Off a ship's deck onto a dock: a body standing on any ship's deck (not sat anywhere) within `reach` m of a dock,
  // quay or pier is put on it, at its nearest place a body can stand (keep-layout.js `nearDock`), facing the dock.
  // With something in the way there, the nearest clear place on the dock round it (`round`, m off).
  const OFF_DECK = { reach: 20, round: [1.2, 2.4, 3.6] }, OFF_AT = { x: 0, z: 0, y: 0, d: 0 };
  const dockClear = (x, z, y, cave) => L.shipTop(x, z, 0.3) === null && walkableFor(x, z, x, z, y, cave.bodyHeight, cave);
  const dockSpotBy = (x, z, cave) => {
    if (!L.nearDock(x, z, OFF_DECK.reach, OFF_AT)) return false;
    const X = OFF_AT.x, Z = OFF_AT.z, Y = OFF_AT.y;
    if (dockClear(X, Z, Y, cave)) return true;
    for (const r of OFF_DECK.round) for (let i = 0; i < 8; i++) {
      const px = X + Math.sin(i * Math.PI / 4) * r, pz = Z + Math.cos(i * Math.PI / 4) * r, y = L.deckAt(px, pz);
      if (y !== null && Math.abs(y - Y) < 0.6 && dockClear(px, pz, y, cave)) { OFF_AT.x = px; OFF_AT.z = pz; OFF_AT.y = y; return true; }
    }
    return false;
  };
  // By whoever is at (x, z) aboard the ship `w`, else by her keel from stern to bow: from a long ship's far end, or
  // abreast of a building, it is she that lies by the dock.
  const dockSpotOf = (w, x, z, cave) => {
    if (dockSpotBy(x, z, cave)) return true;
    const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw);
    for (let i = -2; i <= 2; i++) if (dockSpotBy(g.x + sn * g.bow * i / 2, g.z + cs * g.bow * i / 2, cave)) return true;
    return false;
  };
  const deckDockSpot = (x, z, feet, cave) => {
    if (!cave || cave.camp.seat) return false;
    const top = L.shipTop(x, z, 0.2);
    // On her gun deck too, under her main one.
    if (top === null || feet > top + 3) return false;
    const w = deckOf(scene, x, z, feet);
    return !!w && dockSpotOf(w, x, z, cave);
  };
  // Whether the visitor, at a ship's helm, at one of her guns or on her deck, may leave her for a dock (`OFF_AT`); a
  // ShipWars match ship is left only as she always was, from her deck.
  const mayExit = () => {
    const s = scene, cave = people && people.player;
    if (!s || !cave || leaving) return false;
    const p = cave.root.position, w = s.sail || (s.gunner && s.gunner.w);
    return w ? !w.sw && w.sail.sink < 0 && dockSpotOf(w, p.x, p.z, cave) : deckDockSpot(p.x, p.z, p.y - cave.baseY, cave);
  };
  // Off the ship and onto the dock in one: the helm or the gun let go of first.
  const exitToDock = () => {
    if (!mayExit()) return false;
    const { x, y, z } = OFF_AT;
    if (scene.sail) leaveHelm(true); else if (scene.gunner) leaveShipGun();
    scene.repair.w = null;
    const cave = people.player, p = cave.root.position, yaw = Math.atan2(x - p.x, z - p.z);
    Object.assign(p, { x, y: cave.baseY + y, z });
    cave.root.rotation.y = yaw; cave.hop = 0; cave.hopV = 0;
    if (scene.safe) { scene.safe.x = x; scene.safe.y = y; scene.safe.z = z; }
    scene.offDeck = false;
    noteDock(false);
    return true;
  };
  // The line that says so (`#keep-dock-note`), up for as long as it can be done and no window is open; a tap on it does
  // it too. With the mouse held captured on deck the browser keeps the first Escape for itself.
  let dockNote = "";
  const noteDock = (on) => {
    const say = !on || document.querySelector("dialog[open]") ? "" : COARSE ? "Tap" : document.pointerLockElement && !scene.gunner ? "Esc twice" : "Esc";
    if (say === dockNote) return;
    dockNote = say;
    const el = document.getElementById("keep-dock-note");
    el.hidden = !say;
    if (say) { el.firstElementChild.textContent = say; el.lastChild.textContent = COARSE ? " here: exit to dock" : ": exit to dock"; }
  };
  // The line that offers a word with Frey or the blue mage (`#keep-speak-note`), up while the visitor is near enough to them and
  // not too near (`nearGuard`) and no window is open; a tap on it speaks with them too. `who` is what they are called, or "" for nobody.
  let speakNote = "";
  const noteSpeak = (who) => {
    const show = who && !document.querySelector("dialog[open]") ? who : "";
    if (show === speakNote) return;
    speakNote = show;
    const el = document.getElementById("keep-speak-note");
    el.hidden = !show;
    if (show) { el.firstElementChild.textContent = COARSE ? "Tap" : "Space"; el.lastChild.textContent = `${COARSE ? " here: speak" : ": Speak"} with ${show}`; }
  };
  // A crewmate on another page mended a point of this visitor's own ship (`mend`): taken here, whose word her hull is,
  // off the ring they mended at (`i`: the i-th ring still to mend, in the order `mendTold` sends them, which is how the
  // crewmate's page has them; `mendKeep` takes any other off the most hurt).
  const crewMended = (s, id, m) => {
    const w = s && s.mine;
    if (!w || m.o !== meId() || shipClass(w) !== m.k || w.sail.sink >= 0 || w.sail.hp >= w.at.hull) return;
    w.sail.hp = Math.min(w.at.hull, w.sail.hp + m.n);
    if (Number.isInteger(m.i)) {
      for (let j = 0, n = 0; j < w.sail.mend.length; j++) {
        const q = w.sail.mend[j];
        if (q.pts <= 0) continue;
        if (n++ === m.i) { q.pts = Math.max(0, q.pts - m.n); break; }
      }
    }
  };
  // How much of the hull would lie where it may not, with the ship at (x, z) turned `yaw`: `shipFoul`'s shallows,
  // ships and rowboat, and every point of its outline over something built or outside the land's bounds.
  const sailFoul = (w, x, z, yaw, s) => {
    const g = w.at, sn = Math.sin(yaw), cs = Math.cos(yaw);
    let foul = shipFoul(w, x, z, yaw, s);
    for (let k = -5; k <= 5; k++) {
      const a = k / 5 * g.bow, half = L.shipHalf(g, a * 0.98), px = x + sn * a, pz = z + cs * a;
      if (!L.hullClear(px, pz)) foul++;
      if (half > 0.3 && !L.hullClear(px + cs * half, pz - sn * half)) foul++;
      if (half > 0.3 && !L.hullClear(px - cs * half, pz + sn * half)) foul++;
    }
    return foul;
  };
  // Back on its mooring, whole.
  // The emblem on a ship's stern while it is the visitor's (`shipEmblem`): their own Ooga's head, copied once from the
  // Ooga they sail it with, fixed to the aft face of the stern post under its curl, facing aft, `EMBLEM.tall` of the
  // ship's length tall, standing `out` of its own height off the post and `up` of it over the deck's height. It stays with the ship wherever she is left, and
  // goes when she is sent home (`moorShip`: the visitor struck down, or sunk) or another Ooga sails her.
  const EMBLEM = { tall: 0.0425, out: 0.3, up: 0.1, head: 0.36 };
  const headCopy = (n) => {
    const c = createNode({ geometry: n.geometry, position: { x: n.position.x, y: n.position.y, z: n.position.z }, rotation: { x: n.rotation.x, y: n.rotation.y, z: n.rotation.z }, scale: { x: n.scale.x, y: n.scale.y, z: n.scale.z }, visible: n.visible, sightHidden: true });
    if (n.quaternion) c.quaternion = { ...n.quaternion };
    for (let i = 0; i < n.children.length; i++) addChild(c, headCopy(n.children[i]));
    return c;
  };
  BL.keepHeadCopy = headCopy;
  const shipEmblem = (w, cave) => {
    const S = w.sail, g = w.at, m = g.scale, head = cave && cave.parts && cave.parts.head;
    if (!head || S.emblemOf === cave) return;
    if (S.emblem) removeChild(w.node, S.emblem);
    const big = g.bow * 2 * EMBLEM.tall, f = big / (EMBLEM.head * (cave.traits.height || 1)) / m;
    const e = headCopy(head);
    e.position.x = 0; e.position.y = (g.helm.y + big * EMBLEM.up) / m; e.position.z = -(g.bow + big * EMBLEM.out) / m;
    e.rotation.x = 0; e.rotation.y = Math.PI; e.rotation.z = 0; e.quaternion = null; e.visible = true;
    e.scale.x = e.scale.y = e.scale.z = f;
    addChild(w.node, e);
    S.emblem = e; S.emblemOf = cave;
  };
  const moorShip = (w) => {
    const g = w.at, S = w.sail;
    if (S.emblem) { removeChild(w.node, S.emblem); S.emblem = null; S.emblemOf = null; }
    g.x = g.home.x; g.z = g.home.z; g.yaw = g.home.yaw;
    S.v = S.w = 0; S.hp = g.hull; S.sink = -1; S.rip = -1; S.cast = 0; S.away = false; w.vx = w.vz = 0; w.placed = false;
    for (let i = 0; i < S.guns.length; i++) S.guns[i].wait = 0;
  };
  // ---------- the visitors' own ships ----------
  // Each player sails a ship of their own (`inst`), put out from a dock's boat menu (`launch`), of one of the shipyard's
  // stands' kinds, which stay at their berths as scenery: one ship a player, of any kind, and one rowboat. Their own is `s.mine`, sailed and
  // mended on this page, its hull this page's to say, and told to the land (`shareShip`); every other player's within
  // `SHOW` m is a copy put out from the page's pool (`POOL` of each kind) and eased to where its owner's page says it
  // lies (`shipsSync`), nobody's helm here but anyone's to walk aboard, ride and man a gun of. One sunk, or whose owner
  // is off her (`shareShip`; the land's object drops her soon after their page is gone, worker/src/games/keep.js), is gone: another
  // is taken from any dock. A ship's emblem is its owner's head (`shipEmblem`).
  const POOL = { small: 4, large: 3, galleon: 2 }, SHOW = 400, TTL = 60 * 60000, SHIP_USE = 60;
  // `many`: past this many ships and rowboats in the land, each page tells of its own half as often, for the land's object.
  const REMOTE_SAIL = { ease: 6, every: 0.1, far: 30, many: 24 };
  const sailEvery = () => REMOTE_SAIL.every * (BL.keepLink.shipsCount > REMOTE_SAIL.many ? 2 : 1);
  const meId = () => (BL.net.state.me && BL.net.state.me.id) || 0;
  const freeRig = (s, k) => { for (const w of s.pool) if (!w.inst.on && shipClass(w) === k) return w; return null; };
  // A pool ship put out at (x, z) turned `yaw`, whole or with `hp` of her hull, nobody aboard.
  const raiseShip = (w, x, z, yaw, hp) => {
    const g = w.at, S = w.sail, I = w.inst;
    if (g.baseHull !== undefined) g.hull = g.baseHull;
    g.x = x; g.z = z; g.yaw = yaw;
    S.v = S.w = 0; S.hp = clamp(Math.round(hp ?? g.hull), 1, g.hull); S.sink = -1; S.rip = -1; S.cast = 0; S.away = true; S.remote = null; S.side = 0;
    for (const gun of S.guns) gun.wait = 0;
    for (const act of S.acts) { act.on = 0; act.wait = 0; }
    w.vx = w.vz = 0; w.heel = w.heelV = 0; w.boom = -1; w.boomN = 0; w.placed = false;
    w.lean = 0; w.leanYaw = yaw; w.leanX = x; w.leanZ = z;
    I.on = true; I.fresh = true; w.node.visible = true;
    I.clear = Math.hypot(x - I.stand.at.home.x, z - I.stand.at.home.z) > g.bow + I.stand.at.bow;
  };
  // A pool ship put away: out of sight and out of the land, nobody's.
  const parkShip = (w) => {
    const I = w.inst, S = w.sail, cave = people && people.player;
    if (scene && scene.sail === w) { standOff(w, S.seat.sitter); helmDropped(w); }
    if (scene && scene.gunner && scene.gunner.w === w) leaveShipGun();
    if (S.seat.sitter && S.seat.sitter !== cave) S.seat.sitter = null;
    if (S.emblem) { removeChild(w.node, S.emblem); S.emblem = null; S.emblemOf = null; }
    I.on = false; I.own = false; I.owner = 0; I.key = ""; I.name = ""; I.row = null;
    S.remote = null; S.sink = -1;
    w.at.x = 0; w.at.z = L.PARKED + 1000;
  };
  // When the visitor's ship is next told to the land, and what of her was last told.
  let shipWait = 0, useWait = 0, shipSent = null;
  // The farthest other player's ship of kind `k` this page shows, put away for one that matters more; null if none is out.
  const giveWay = (s, k) => {
    const p = people && people.player ? people.player.root.position : pilot.orbit.target;
    let far = -1, w = null;
    for (const q of s.pool) if (q.inst.on && !q.inst.own && shipClass(q) === k) { const d = Math.hypot(q.at.x - p.x, q.at.z - p.z); if (d > far) { far = d; w = q; } }
    if (w) parkShip(w);
    return w;
  };
  // Another player's ship, as the land last told of her (`key`, `m`), put out on the pool's ship `w`.
  const showShip = (w, key, m) => {
    raiseShip(w, m.x, m.z, m.yaw, m.hp);
    w.inst.own = false; w.inst.owner = m.owner; w.inst.key = key; w.inst.row = m; w.inst.name = m.name;
  };
  // Whether another player's ship may be joined from a dock: afloat, no rowboat, and her captain somewhere in the
  // land; and that captain's name.
  const joinable = (m) => {
    if (m.owner === meId() || !POOL[m.k] || m.sink >= 0) return false;
    const rec = BL.net.remotes.get(m.owner);
    return !!rec && (yardZone(rec.zone) || rec.zone === "byzantine-keep.halls" || ZM.keepPlace(rec.zone) === "byzantine-keep.halls");
  };
  const captainOf = (m) => { const rec = BL.net.remotes.get(m.owner); return m.name || (rec && (rec.display || rec.login)) || "Another player"; };
  // How many are aboard her: at her helm, at her guns or on her deck.
  const crewOf = (m) => {
    let n = m.helm ? 1 : 0;
    const now = performance.now(), me = meId();
    BL.keepLink.eachGun((id, g) => { if (id !== me && g.o === m.owner && g.k === m.k) n++; });
    for (const d of decks.values()) if (d.o === m.owner && d.k === m.k && now - d.heard < DECK.stale * 1000) n++;
    return n;
  };
  // The ships at sea a visitor might join, those under sail first, for the boat menu.
  const shipsOut = () => {
    const out = [];
    BL.keepLink.eachShip((key, m) => { if (joinable(m)) out.push({ key, k: m.k, name: captainOf(m), helm: m.helm, crew: crewOf(m), hull: Math.round(clamp(m.hp / (m.max || 30), 0, 1) * 100) }); });
    return out.sort((a, b) => b.helm - a.helm || a.name.localeCompare(b.name) || (a.key < b.key ? -1 : 1));
  };
  // The visitor put on another player's ship (`key`, from the boat menu) beside her wheel, facing her bow, wherever she
  // sails, to ride along or man a gun: no level or ship of their own asked. Theirs stays where it lies.
  // They stand `JOIN.ahead` of the wheel, looked down on at `JOIN.pitch`, so a cabin behind it hides neither them nor the deck.
  const JOIN = { ahead: 3.2, pitch: 0.4 };
  const joinShip = (key) => {
    const cave = people && people.player, s = scene;
    if (!cave || !s || s.sail || cave.camp.seat) return false;
    let m = null, w = null;
    BL.keepLink.eachShip((k, row) => { if (k === key) m = row; });
    if (!m || !joinable(m)) { hud.toast("That ship is gone. Choose another."); return false; }
    for (const q of s.pool) if (q.inst.on && q.inst.key === key) { w = q; break; }
    if (!w) {
      w = freeRig(s, m.k) || giveWay(s, m.k);
      if (!w) { hud.toast("She can't be reached just now. Try again in a moment."); return false; }
      showShip(w, key, m);
    }
    const d = byWheel(w, crewOf(m) % 2 ? -1 : 1, JOIN.ahead), p = cave.root.position;
    if (s.repair.w) s.repair.w = null;
    p.x = d.x; p.y = cave.baseY + d.y; p.z = d.z; cave.root.rotation.y = w.at.yaw; cave.hop = 0; cave.hopV = 0; s.wet = 0;
    pilot.orbit.yaw = pilot.orbit.tYaw = w.at.yaw + Math.PI; pilot.orbit.pitch = pilot.orbit.tPitch = JOIN.pitch;
    hud.toast(`You're aboard ${captainOf(m)}'s ship. Ride along or man one of her guns.`);
    return true;
  };
  // This visitor's own ship of a stand's kind, put out at (x, z) turned `yaw` (where the stand lies, unless given).
  const ownShip = (s, k, x, z, yaw, hp) => {
    let w = freeRig(s, k);
    // Every one of that kind out for someone else: the farthest of theirs gives way.
    if (!w && !(w = giveWay(s, k))) return null;
    raiseShip(w, x, z, yaw, hp);
    const I = w.inst;
    I.own = true; I.owner = meId(); I.key = I.owner + ":" + k;
    s.mine = w; shipSent = null; shipWait = useWait = 0;
    return w;
  };
  // This visitor's ship gone (sunk, left, or replaced), told to the land.
  const retireShip = (s, w) => {
    BL.keepLink.send("ship", { k: shipClass(w), off: 1 });
    parkShip(w);
    if (s.mine === w) s.mine = null;
    shipSent = null;
  };
  // Whether the Ooga `cave` stands on the deck of the ship `w` (not sat anywhere), within `pad` of her side.
  const onDeck = (w, cave, pad = 0.2) => {
    if (!cave || cave.camp.seat) return false;
    const g = w.at, p = cave.root.position, dx = p.x - g.x, dz = p.z - g.z, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = dx * sn + dz * cs, c = dx * cs - dz * sn;
    return Math.abs(a) < g.bow && Math.abs(c) < L.shipHalf(g, a) + pad && Math.abs(p.y - cave.baseY - L.SEA - g.helm.y) < 9;
  };
  // Whoever stands on her deck goes with her as she moves from (ox, oz) turned `oyaw` to where she lies now.
  const carryAboard = (w, ox, oz, oyaw) => {
    const g = w.at, cave = people && people.player, turned = g.yaw - oyaw;
    if (!cave || cave.camp.seat || (g.x === ox && g.z === oz && !turned)) return;
    const p = cave.root.position, dx = p.x - ox, dz = p.z - oz, sn = Math.sin(oyaw), cs = Math.cos(oyaw), a = dx * sn + dz * cs, c = dx * cs - dz * sn;
    if (!(Math.abs(a) < g.bow && Math.abs(c) < L.shipHalf(g, a) + 0.2 && Math.abs(p.y - cave.baseY - L.SEA - g.helm.y) < 9)) return;
    const s1 = Math.sin(g.yaw), c1 = Math.cos(g.yaw);
    p.x = g.x + s1 * a + c1 * c; p.z = g.z + c1 * a - s1 * c; cave.root.rotation.y += turned;
    pilot.orbit.yaw += turned; pilot.orbit.tYaw += turned;
  };
  // The visitor's own ship told to the land: every `REMOTE_SAIL.every` s while they steer her, once as she moves or
  // changes otherwise, and every `SHIP_USE` s in any case (with `use` while they stand aboard her, which marks her
  // for the raiders as her helm does). She is gone as soon as they are off her: stood on a dock, a shore or another ship,
  // or sat anywhere else (in the air over her, or in the water, they are not off yet).
  const offShip = (s, w, cave) => {
    const st = cave.camp.seat, p = cave.root.position, feet = p.y - cave.baseY;
    if (st) return !!s.gunner || (st !== w.sail.seat && st !== s.gunSeat);
    return !!shipUnder(s, cave) || (feet - groundFor(p.x, p.z, feet) < 0.05 && L.shipTop(p.x, p.z) === null && L.waterAt(p.x, p.z) === null);
  };
  // How long the smoke screen this visitor laid still hides them (`layScreen`), told to the land with their ship, whose
  // raiders do not fire on one under it.
  const smokeLeft = (s) => s.screen && s.screen.t > 0 ? Math.round(s.screen.t * 10) / 10 : 0;
  const shareShip = (s, dt) => {
    shipWait -= dt; useWait -= dt;
    const w = s.mine;
    if (!w) return;
    const g = w.at, S = w.sail, cave = people && people.player, helm = s.sail === w, use = !helm && (onDeck(w, cave) || (!!s.gunner && s.gunner.w === w));
    if (!helm && !use && S.sink < 0 && cave && offShip(s, w, cave)) { retireShip(s, w); return; }
    // With the link down she is told of the moment it is back, before the land gives her up.
    const net = BL.keepLink.net;
    if (!net || net.state !== "live") { shipSent = null; return; }
    const P = shipSent, moved = !P || Math.abs(g.x - P.x) > 0.05 || Math.abs(g.z - P.z) > 0.05 || Math.abs(g.yaw - P.yaw) > 0.01 || S.hp !== P.hp || (S.sink >= 0) !== (P.sink >= 0) || helm !== P.helm || use !== P.use;
    if (shipWait > 0 || !(helm || use || moved || useWait <= 0)) return;
    // Her rings go with her (`dm`), so her crew and everyone near mend where she was struck.
    const dm = mendTold(w);
    if (BL.keepLink.send("ship", { k: shipClass(w), x: g.x, z: g.z, yaw: g.yaw, v: S.v, hp: Math.round(S.hp), max: g.hull, sink: S.sink, helm, use, sm: smokeLeft(s), ...(dm ? { dm } : {}) })) {
      shipWait = sailEvery(); if (useWait <= 0) useWait = SHIP_USE;
      shipSent = { x: g.x, z: g.z, yaw: g.yaw, hp: S.hp, sink: S.sink, helm, use };
    }
  };
  // Every other player's ship within `SHOW` m (`BL.keepLink`'s `eachShip`), each a copy from the pool eased to where
  // its owner's page says she lies, her hull and her sinking as theirs, their head on her stern; whoever stands on her
  // deck here rides with her, and is washed ashore as she sinks.
  let syncN = 0;
  const shipsSync = (s, dt) => {
    const link = BL.keepLink, me = meId(), k = 1 - Math.exp(-REMOTE_SAIL.ease * dt), cave = people && people.player, p = cave ? cave.root.position : pilot.orbit.target;
    const n = ++syncN;
    link.eachShip((key, m) => {
      if (m.owner === me || !POOL[m.k] || Math.hypot(m.x - p.x, m.z - p.z) > SHOW) return;
      let w = null;
      for (const q of s.pool) if (q.inst.on && q.inst.key === key) { w = q; break; }
      if (!w) {
        w = freeRig(s, m.k);
        if (!w) return;
        showShip(w, key, m);
      }
      w.inst.row = m; w.inst.seen = n; w.inst.name = m.name;
    });
    for (const w of s.pool) {
      const I = w.inst;
      if (!I.on || I.own) continue;
      if (I.seen !== n) {
        // Gone (sunk, or her owner off her): whoever stands on her deck or mans one of her guns here is put on the dock she
        // lies by, else back on their last one.
        const crew = people && people.player;
        if (crew && (onDeck(w, crew, 0.3) || (s.gunner && s.gunner.w === w))) { if (!exitToDock()) { if (s.gunner) leaveShipGun(); toLastDock(s, crew); } hud.toast("The ship is gone. You're back on the dock."); }
        parkShip(w);
        continue;
      }
      const m = I.row, g = w.at, S = w.sail, ox = g.x, oz = g.z, oyaw = g.yaw, t = I.fresh || Math.hypot(m.x - g.x, m.z - g.z) > REMOTE_SAIL.far ? 1 : k;
      I.fresh = false;
      g.x += (m.x - g.x) * t; g.z += (m.z - g.z) * t;
      g.yaw += Math.atan2(Math.sin(m.yaw - g.yaw), Math.cos(m.yaw - g.yaw)) * t;
      // Whoever stands on her deck here goes with her, a jump to where her owner's page says she is too.
      carryAboard(w, ox, oz, oyaw);
      // Her hull as her owner has fitted her.
      if (g.baseHull === undefined) g.baseHull = g.hull;
      g.hull = m.max > 0 ? m.max : g.baseHull;
      S.remote = m.owner; S.v = m.v; S.hp = clamp(m.hp, 0, g.hull); S.away = true;
      // Her rings as her owner's page has them; one that sends none leaves them to the blows seen here (`mendKeep`).
      if (m.dm) mendFrom(w, m.dm);
      else if (m.hp >= g.hull) for (const q of S.mend) q.pts = 0;
      if (S.sink < 0 && m.sink >= 0) { S.v = S.w = 0; w.boom = 0; w.boomN = 0; audio.plunge(g.x, L.SEA, g.z); washAshore(s, w, false); }
      S.sink = m.sink;
      const body = remotes && remotes.body(m.owner);
      if (body) shipEmblem(w, body);
    }
    // A stand hides while a ship lies over her berth (one just put out from her), so the two never show as one.
    for (const st of s.stands) {
      st.hidden = false;
      for (const w of s.pool) if (w.inst.on && Math.hypot(w.at.x - st.at.home.x, w.at.z - st.at.home.z) < st.at.beam * 2 + 0.3) { st.hidden = true; break; }
    }
  };
  const gunnerHip = cave => cave.seatPad?.visible ? cave.seatPad.scale.y * .5 - cave.seatPad.position.y : cave.traits.height * .08;
  // A remote player at someone's ship: sat at her helm, facing her bow, hands on her wheel, at the gun they man, or
  // stood on her deck where their page says (`deckRemote`).
  const seatRemote = (cave, rec, dt) => {
    if (!scene || !scene.pool) return false;
    for (const w of scene.pool) {
      const I = w.inst;
      if (!I.on || I.own || I.owner !== rec.id || !I.row || !I.row.helm) continue;
      const st = w.sail.seat, P = cave.parts;
      cave.root.position.x = st.x; cave.root.position.y = st.y + cave.traits.height * 0.08; cave.root.position.z = st.z;
      cave.root.rotation.y = st.ry;
      if (P.shinR) BL.bodyFrameV2.poseSeatedLegs(P, "seated");
      else if (P.legL) P.legL.rotation.x = P.legR.rotation.x = -Math.PI / 2;
      if (P.armL) { P.armL.quaternion = P.armR.quaternion = null; P.armL.rotation.x = P.armR.rotation.x = -1.15; }
      return true;
    }
    const gm = BL.keepLink.gunOf(rec.id), w = gm && shipOwned(scene, gm.o, gm.k), gun = w && w.sail.guns[gm.g];
    if (!gun) return deckRemote(cave, rec, dt);
    gunStand(w, gun, GUNNER_AT);
    cave.root.position.x = GUNNER_AT.x; cave.root.position.y = GUNNER_AT.y + gunnerHip(cave); cave.root.position.z = GUNNER_AT.z;
    cave.root.rotation.y = GUNNER_AT.ry;
    return true;
  };
  // ---------- aboard ----------
  // Whoever stands on a player's ship (or a ShipWars ship) tells the land where on her (`deck`: along, across and over
  // her waterline, and their heading off her bow), every `every` s while that changes and every `again` s regardless,
  // and `off` once they step off. Every other page stands them there on her as it draws her (`deckRemote`: eased in her
  // own frame at `ease`, carried by her heading, her rise and fall and her lean), so they ride her deck and face as
  // she does, never sliding about it as two eased copies (theirs of her, and here of them) would; a word for a ship
  // this page does not show, or more than `far` m past her bow from where they are, is passed over, and one not
  // heard again within `stale` s (their page gone) is let go.
  const DECK = { every: 0.1, again: 1, ease: 12, far: 20, stale: 3 };
  const DECK_SENT = { on: false, w: null, a: 0, c: 0, y: 0, ry: 0 };
  let deckWait = 0, deckAgain = 0;
  const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const shareDeck = (s, dt) => {
    deckWait -= dt; deckAgain -= dt;
    const cave = people && people.player;
    if (deckWait > 0 || !cave) return;
    const p = cave.root.position, feet = p.y - cave.baseY, w = cave.camp.seat || s.gunner ? null : deckOf(s, p.x, p.z, feet);
    if (!w || !(w.sw ? w.sw.s >= 0 : w.inst && w.inst.on && w.inst.owner)) {
      if (DECK_SENT.on && BL.keepLink.send("deck", { off: true })) DECK_SENT.on = false;
      return;
    }
    const g = w.at, dx = p.x - g.x, dz = p.z - g.z, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = dx * sn + dz * cs, c = dx * cs - dz * sn, y = feet - L.SEA, ry = wrapAngle(cave.root.rotation.y - g.yaw), D = DECK_SENT;
    if (D.on && D.w === w && deckAgain > 0 && Math.abs(a - D.a) < 0.03 && Math.abs(c - D.c) < 0.03 && Math.abs(y - D.y) < 0.03 && Math.abs(ry - D.ry) < 0.02) return;
    const at = { a: Math.round(a * 100) / 100, c: Math.round(c * 100) / 100, y: Math.round(y * 100) / 100, ry: Math.round(ry * 100) / 100 };
    if (!BL.keepLink.send("deck", w.sw ? { s: w.sw.s, ...at } : { o: w.inst.owner, k: shipClass(w), ...at })) return;
    deckWait = DECK.every; deckAgain = DECK.again;
    D.on = true; D.w = w; D.a = a; D.c = c; D.y = y; D.ry = ry;
  };
  // Each other player's last word of where they stand aboard, by their id, and where it has them eased to here.
  const decks = new Map();
  // When each was last known aboard this visitor's own ship: its captain is told as someone comes aboard who has not
  // been for `CREW_AGAIN` s.
  const crewSeen = new Map(), CREW_AGAIN = 60;
  const crewHeard = (id, m) => {
    const now = performance.now(), was = crewSeen.get(id);
    // Letting go of a gun leaves them on her deck: still aboard.
    if (m.off) { if (m.t === "gun" && was !== undefined) crewSeen.set(id, now); return; }
    if (m.o !== meId() || id === m.o || !scene || !scene.mine || shipClass(scene.mine) !== m.k) return;
    crewSeen.set(id, now);
    if (was !== undefined && now - was < CREW_AGAIN * 1000) return;
    const rec = BL.net.remotes.get(id);
    hud.toast(`${(rec && (rec.display || rec.login)) || "Another player"} came aboard your ship.`);
  };
  const deckHeard = (id, m) => {
    if (m.off) { decks.delete(id); return; }
    let d = decks.get(id);
    if (!d) { d = { o: 0, k: "", s: -1, a: 0, c: 0, y: 0, ry: 0, ea: 0, ec: 0, ey: 0, ery: 0, fresh: true, heard: 0 }; decks.set(id, d); }
    d.heard = performance.now();
    const s = Number.isInteger(m.s) ? m.s : -1, o = m.o || 0, k = m.k || "";
    if (s !== d.s || o !== d.o || k !== d.k) d.fresh = true;
    d.s = s; d.o = o; d.k = k; d.a = m.a; d.c = m.c; d.y = m.y; d.ry = m.ry;
  };
  const deckRemote = (cave, rec, dt) => {
    const d = decks.get(rec.id);
    if (!d || !scene) return false;
    if (performance.now() - d.heard > DECK.stale * 1000) { decks.delete(rec.id); return false; }
    const w = d.s >= 0 ? swRigOf(scene, d.s) : shipOwned(scene, d.o, d.k), p = cave.root.position;
    if (!w || !w.node.visible || Math.hypot(p.x - w.at.x, p.z - w.at.z) > w.at.bow + DECK.far) return false;
    const k = d.fresh || !(dt > 0) ? 1 : 1 - Math.exp(-DECK.ease * dt);
    d.fresh = false;
    d.ea += (d.a - d.ea) * k; d.ec += (d.c - d.ec) * k; d.ey += (d.y - d.ey) * k; d.ery += wrapAngle(d.ry - d.ery) * k;
    // Through her heading, her lean (about her length) and her rise and fall, as she is drawn.
    const g = w.at, n = w.node, cr = Math.cos(n.rotation.z), sr = Math.sin(n.rotation.z), x1 = d.ec * cr - d.ey * sr, y1 = d.ec * sr + d.ey * cr, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw);
    p.x = g.x + sn * d.ea + cs * x1; p.z = g.z + cs * d.ea - sn * x1; p.y = n.position.y + y1 + cave.baseY;
    cave.root.rotation.y = g.yaw + d.ery;
    return true;
  };
  // The ship of `owner`'s of kind `k` this page shows, or null.
  const shipOwned = (s, owner, k) => {
    for (const w of s.pool) if (w.inst.on && w.inst.owner === owner && shipClass(w) === k) return w;
    return null;
  };
  // ---------- ShipWars ----------
  // The sea battle of FIAT against BITCOIN run from the ShipWars dock (src/js/keep-shipwars.js; this is its look and its
  // controls, and keep-shipwars-hud.js, `SWH`, where it is run, its window and its bar). On the dock: a ring
  // a side in its own colour with its ship in light and "Play Team Fiat" or "Play Team Bitcoin" over it (`s.swMarks`, `SWV.sides`), which joins that
  // side and opens the window, and the leaderboard's stand between them (`swBoard`, a tap opens its window), and off the dock one of each side's ships on show (`display`). Out at sea: the arena's buoys, the wall of light at its edge, the
  // shards (`KM.shard`), and the match ships: rigs of their own (`s.swRigs`, FIAT's the Cursed's ship and BITCOIN's the
  // galleon, apart from the visitors' pool), put out from the match's rows (`swSync`). A ship this visitor
  // captains is sailed here while they have her helm, as their own is, and told to the match (`swship`); off it a
  // computer has her, and she and every other are eased to where the match says. Every hull is the match's word: this
  // page's ball on an enemy ship is told (`swHit`) and comes back in her row. A computer's balls are the match's own
  // (`shot`), shown here. Only her faction's players may be aboard a match ship, man her guns or mend her; a match
  // player who falls in, or whose ship goes down, is put on one of their faction's afloat, till theirs is back.
  const SW = BL.keepShipWars, SWH = BL.keepShipWarsHud;
  const SWV = { send: 0.1, here: 3, deck: 1.8, rune: { wide: 2.5, long: 1.38, y: 0.25, tall: 3, far: 420, each: 1.5, flash: 2 }, band: { tall: 3, y: 0.1, dim: 0.3 }, mine: { y: 0.5, size: 1.5, glow: 9 }, ink: { puffs: 20, size: [46, 74], high: 26 }, shard: { y: 3, size: 6, glow: 21, word: 11.5, tall: 2.2, grow: 95, seen: 700 }, stormN: 160, stormTall: 42, buoy: 4, isle: { beam: [3, 6, 2], tall: 160, wide: 80, flag: 5.8, block: 19, reach: 160, down: -0.3 }, lane: { y: 0.4, pace: 2.6 }, holo: { scale: 0.05, low: 1.1, high: 2.5, word: 2.75, near: 1.8 }, sides: [{ name: "Fiat", word: "Play Team Fiat", tone: 1, beam: 6 }, { name: "Bitcoin", word: "Play Team Bitcoin", tone: 2, beam: 2 }], show: { off: 20, y: 12.5, tall: 3, seen: 420 }, dockSeen: 90, arenaSeen: 420, out: 60 };
  const SW_INK = [1.6, 1.2, 2].map((w) => BL.models.box({ w, h: w * 0.8, d: w, color: "#0b0910" }));
  const SW_SMOKE = [2, 1.5, 2.6].map((w) => BL.models.box({ w, h: w * 0.8, d: w, color: "#3c4048" }));
  const SHARD_NAMES = { health: "Health", shield: "Shield", fire: "Fire Shot", sail: "Full Sail", reload: "Rapid Reload", ink: "Kraken Ink", ghost: "Ghost Ship", hash: "Hash Boost", cold: "Cold Storage", mines: "FUD Mines", thor: "Thor's Hammer" };
  // What each does, told as it is taken; those of a whole side (`hash`, `cold`) are told to all of it (`swEvent`).
  const SHARD_SAY = (() => {
    const K = SW.KINDS;
    return { health: "a quarter of your hull repaired.", shield: `nothing can damage you for ${K.shield.for} s.`, fire: `your hits burn for ${K.fire.for} s.`, sail: `much faster for ${K.sail.for} s.`, reload: `guns load twice as fast for ${K.reload.for} s.`, ink: `enemies in the cloud can't fire for ${K.ink.for} s.`,
      ghost: `off their map, and nothing can damage you for ${K.ghost.for} s. You can't fire.`, mines: `${K.mines.n} dropped behind you.`, thor: "lightning on the nearest enemy." };
  })();
  const sw = { seq: 0, primed: false, phase: 0, joined: false, f: -1, s: -1, helm: 0, send: 0, here: 0, boardKey: 0, frame: 0, st: null, shut: false, fought: false, paid: 0 };
  const swReset = () => { sw.seq = 0; sw.primed = false; sw.phase = 0; sw.joined = false; sw.f = -1; sw.s = -1; sw.helm = 0; sw.send = 0; sw.here = 0; sw.boardKey = 0; sw.st = null; sw.shut = sw.fought = false; clearView = 0; };
  // The arena is closed to every ship but the match's from the countdown until the battle is over (`sw.shut`): the raiders
  // are off it from the first (`raidStep`), a visitor's own ship and boat from the battle's start (`sw.fought`), as from a
  // shore. How deep a hull's circle `r` round (x, z) stands in it, and whether (x, z) is within `pad` of what raiders keep out of.
  const swDepth = (x, z, r) => { const A = L.SHIPWARS.arena; return Math.max(0, A.r + r - Math.hypot(x - A.x, z - A.z)); };
  const swShun = (x, z, pad) => sw.shut && swDepth(x, z, L.SHIPWARS.clear + pad) > 0;
  const SW_CLEAR = { x: 0, z: 0 };
  // Whatever of this visitor's lies in it once the battle is on is moved out past the buoys with whoever is aboard, and
  // unhurt, to the nearest bearing where she lies clear.
  const swClear = (s) => {
    const w = s.mine, f = s.myBoat, cave = people && people.player;
    if (w && w.inst.on && w.sail.sink < 0) {
      const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw);
      let deep = 0;
      for (let i = 0; i < SHIP_CIRCLES.length; i++) deep = Math.max(deep, swDepth(g.x + sn * SHIP_CIRCLES[i] * g.bow, g.z + cs * SHIP_CIRCLES[i] * g.bow, g.beam * 1.05));
      if (deep > 1) {
        const ox = g.x, oz = g.z, aboard = s.sail === w || s.gunner && s.gunner.w === w || onDeck(w, cave);
        for (let i = 0; i < 15; i++) { SW.clearOf(ox, oz, g.bow, SW_CLEAR, Math.ceil(i / 2) * 0.2 * (i & 1 ? 1 : -1)); if (sailFoul(w, SW_CLEAR.x, SW_CLEAR.z, g.yaw, s) === 0) break; }
        g.x = SW_CLEAR.x; g.z = SW_CLEAR.z; w.sail.v = w.sail.w = 0;
        carryAboard(w, ox, oz, g.yaw); placeHelm(w);
        if (aboard) hud.toast("ShipWars has begun. Your ship is moved clear of it.");
      }
    }
    if (f.state !== "gone" && f.state !== "sinking" && swDepth(f.x, f.z, 0) > 1) {
      SW.clearOf(f.x, f.z, 3, SW_CLEAR);
      f.x = SW_CLEAR.x; f.z = SW_CLEAR.z; f.v = f.w = 0;
      placeSeat(f); keepRow(s);
      if (f.seat.sitter === cave && cave) hud.toast("ShipWars has begun. Your boat is moved clear of it.");
    }
  };
  const swRigOf = (s, i) => { for (const w of s.swRigs) if (w.inst.on && w.sw.s === i) return w; return null; };
  // Whose a match ship is: her captain's, or the computer's that has her.
  const swShipName = (st, i) => {
    const row = st.ships[i];
    if (!row) return "a ship";
    if (row[3] === SWH.me()) return "your ship";
    for (const r of st.who) if (r[0] === row[3]) return `${r[3] || "someone"}'s ship`;
    return `${SW.BOTS[row[1]][row[16]] || "a computer captain"}'s ship`;
  };
  const upper = (t) => t[0].toUpperCase() + t.slice(1);
  // One of the helm's five asked of the match, which times it too (keep-shipwars.js `ACTS`).
  const swAct = (w, id) => SWH.send("swact", { s: w.sw.s, a: id });
  /** Whether this visitor is in a match under way. */
  const swIn = () => sw.joined && sw.phase === SW.PHASE.battle;
  // The arena's islands (keep-layout.js `SHIPWARS.reef`), there between matches too: the rocks, and on each that is taken a tower with a
  // cannon, a flag, its ring on the water and a beam of light over it, in its holder's colour (`swIsleStep`).
  const buildIsles = (s, lit) => {
    const S = L.SHIPWARS, A = S.arena, M = BL.keepShipWarsModels, V = SWV.isle, at = createNode({}), put = (geometry, q, y, more = {}, parent = at) => { const n = createNode({ geometry, position: { x: q.x, y, z: q.z }, ...more }); addChild(parent, n); return n; };
    s.swLand = at; s.swIsles = [];
    addChild(root, at);
    S.reef.forEach((q, i) => {
      const turn = { x: 0, y: i * 2.4, z: 0 }, top = L.SEA + q.top;
      if (!q.ring) { put(M.rock(i % 4), q, L.SEA, { rotation: turn, scale: { x: q.r, y: q.top, z: q.r } }); return; }
      put(M.held(), q, L.SEA, { rotation: turn, scale: { x: q.r, y: 1, z: q.r } });
      put(M.tower(), q, L.SEA + L.SW_TOWER.low, { rotation: turn });
      const pole = { x: q.x + 3.7, z: q.z }, { carriage, barrel } = cannonNodes("orange"), pivot = put(null, q, top);
      addChild(pivot, carriage, barrel);
      put(M.pole(), pole, top);
      const flag = put(M.flag(-1), pole, top + V.flag, { sightHidden: true }), ring = lit(KM.boardRing(0)), beam = lit(KM.auroraBeam(V.beam[0])), ice = lit(KM.boardRing(3));
      ice.position.x = q.x; ice.position.z = q.z; ice.position.y = L.SEA + 0.5; ice.rotation.x = -Math.PI / 2;
      ring.position.x = beam.position.x = q.x; ring.position.z = beam.position.z = q.z; ring.position.y = L.SEA + 0.35; beam.position.y = top; ring.rotation.x = -Math.PI / 2; ring.scale.x = ring.scale.y = q.ring / KM.BOARD_R; beam.scale.x = V.wide; beam.scale.y = V.tall;
      // Lengths of light standing round its ring from north, sunwise as the map's own ring goes, as many shown as it is held.
      const band = Array.from({ length: M.BAND.n }, (_, n) => { const b = lit(M.band(0)); b.position.x = q.x; b.position.y = L.SEA + SWV.band.y; b.position.z = q.z; b.rotation.y = -(n + 0.5) / M.BAND.n * Math.PI * 2; b.scale.x = b.scale.z = q.ring; b.scale.y = SWV.band.tall; b.smokeOpacity = 0.8; return b; });
      s.swIsles.push({ q, f: -1, tone: 0, pivot, barrel, flag, pole, ring, beam, ice, band, bandTone: 0, shown: 0, yaw: i * 1.3, elev: 0.15, kick: 0, smoke: 0, block: i ? null : put(M.block(), q, top + V.block, { sightHidden: true }) });
    });
    s.swLanes = [0, 1, 2, 3].map((part) => { const n = lit(M.lane(part)); n.position.x = A.x; n.position.y = L.SEA + SWV.lane.y - (part === 3 ? 0.1 : 0); n.position.z = A.z; n.smokeOpacity = 0.16; return n; });
  };
  // The islands as the match `st` has them (null or no battle: nobody's, their guns still), and the currents while it is fought.
  // The first `n` lengths of an island's band, in `tone`, or none of them on the off beat.
  const swBand = (o, n, tone, on) => {
    if (o.bandTone !== tone && n) { o.bandTone = tone; const g = BL.keepShipWarsModels.band(tone); for (const b of o.band) b.geometry = g; }
    if (!on) n = 0;
    if (o.shown === n) return;
    for (let i = Math.min(n, o.shown); i < Math.max(n, o.shown); i++) o.band[i].visible = i < n;
    o.shown = n;
  };
  const swIsleStep = (s, st, near, dt, elapsed) => {
    s.swLand.visible = near;
    const battle = near && !!st && st.phase === SW.PHASE.battle;
    for (let p = 0; p < 4; p++) { const n = s.swLanes[p]; n.visible = battle; if (battle && p < 3) { const k = (elapsed * SWV.lane.pace - p) % 3; n.smokeOpacity = 0.18 + 0.7 * Math.max(0, 1 - Math.min(k, 3 - k)); } }
    if (!near) { for (const o of s.swIsles) { o.ice.visible = false; swBand(o, 0, 0, false); } return; }
    const V = SWV.isle, eye = camera.position;
    for (let i = 0; i < s.swIsles.length; i++) {
      const o = s.swIsles[i], I = battle ? st.isles[i] : null, dark = !I, f = dark ? -1 : I[0], v = dark ? 0 : I[1], tone = f >= 0 ? f + 1 : v < -0.02 ? 1 : v > 0.02 ? 2 : 0;
      if (o.f !== f) { o.f = f; o.flag.geometry = BL.keepShipWarsModels.flag(f); o.beam.geometry = KM.auroraBeam(V.beam[f + 1]); }
      if (o.tone !== tone) { o.tone = tone; o.ring.geometry = KM.boardRing(tone); }
      o.flag.rotation.y = Math.atan2(eye.x - o.pole.x, eye.z - o.pole.z) + Math.sin(elapsed * 1.7 + i) * 0.12;
      const held = Math.abs(v), part = held > 0.005 && held < 0.995;
      o.ring.visible = o.beam.visible = !dark;
      swBand(o, part ? Math.max(1, Math.round(held * o.band.length)) : 0, !dark && I[3] === 2 ? 2 : v < 0 ? 0 : 1, dark || I[3] !== 2 || Math.sin(elapsed * 14) > -0.3);
      // Kept cold: a ring of ice drawn in over its shore, breathing.
      o.ice.visible = !dark && I[4] > 0;
      if (o.ice.visible) { const k = o.q.ring / KM.BOARD_R * (0.72 + 0.05 * Math.sin(elapsed * 2)); o.ice.scale.x = o.ice.scale.y = k; o.ice.smokeOpacity = Math.min(1, I[4] / 3); }
      if (!dark) {
        // Bright as it is held, beating while a side is taking it and quick while both are in it.
        const beat = I[3] ? 0.5 + 0.5 * Math.sin(elapsed * (I[3] === 2 ? 14 : 5)) : 1;
        o.ring.smokeOpacity = (0.4 + 0.5 * Math.abs(v)) * (0.5 + 0.5 * beat) * (part ? SWV.band.dim / 0.5 : 1);
        o.beam.rotation.y = Math.atan2(eye.x - o.q.x, eye.z - o.q.z); o.beam.smokeOpacity = f < 0 ? 0.3 : st.boost[f] > 0 ? 0.35 + 0.6 * Math.abs(Math.sin(elapsed * 5)) : 0.55;
      }
      if (o.block) { o.block.rotation.y = elapsed * 0.4; o.block.position.y = L.SEA + o.q.top + V.block + Math.sin(elapsed * 0.8) * 0.5; }
      // Its gun follows the nearest enemy of whoever holds it, and hangs, smoking, while it is knocked out.
      const down = !dark && I[2] === 0;
      let to = down ? V.down : 0.15, yaw = o.yaw;
      if (f >= 0 && !down) { let bd = V.reach; for (const w of s.swRigs) if (w.inst.on && w.sw.f !== f && w.sail.sink < 0) { const d = Math.hypot(w.at.x - o.q.x, w.at.z - o.q.z); if (d < bd) { bd = d; yaw = Math.atan2(w.at.x - o.q.x, w.at.z - o.q.z); to = o.elev; } } }
      if (down && (o.smoke -= dt) <= 0) { o.smoke = 0.18; const p = fx.spawnParticle(SW_INK[(Math.random() * SW_INK.length) | 0], o.q.x + Math.random() * 2 - 1, L.SEA + o.q.top + 1, o.q.z + Math.random() * 2 - 1, (Math.random() - 0.5) * 1.2, 2.4 + Math.random(), (Math.random() - 0.5) * 1.2, 2, 0.4, -0.3, -100); if (p) p.smoke = true; }
      const k = 1 - Math.exp(-3 * dt), gap = yaw - o.pivot.rotation.y;
      o.pivot.rotation.y += Math.atan2(Math.sin(gap), Math.cos(gap)) * k; o.yaw = yaw; o.elev += ((to < 0 ? to : Math.max(0.1, to)) - o.elev) * (to < 0 ? k : 0);
      if (!down && o.elev < 0) o.elev = 0.15;
      o.kick = Math.max(0, o.kick - dt * 2.5);
      o.barrel.rotation.x = -o.elev; o.barrel.position.z = 0.25 - o.kick * o.kick * 1.6;
    }
  };
  // The dock's and the arena's parts, and each rig's own effects.
  const buildShipWars = (s) => {
    const S = L.SHIPWARS, lit = (geometry, parent = root) => { const n = createNode({ geometry, visible: false, sightHidden: true }); addChild(parent, n); return n; };
    s.swMarks = S.joins.map((J, f) => {
      const V = SWV.sides[f], k = J.r / BOARD_MARK.r, m = { at: J, node: boardMark(root, J.x, S.y + 0.06, J.z, k, { ...MARK_LOOK, tone: V.tone, beam: V.beam }), holo: holoMark(root, J.x, S.y + 0.06, J.z, k / HOLO.k, BL.keepShipWarsModels.ship(f), SWV.holo.scale, SWV.holo.low) };
      holoSay(m.holo, `${V.word}|${SW.FACTIONS[f]}`);
      return m;
    });
    // The names of the two ships on show, off each one's bow on the dock's side, clear of her sails.
    s.swShow = s.ships.filter((w) => w.at.role === "display").map((w) => {
      const g = w.at, n = createNode({ geometry: KM.holoWord(`${SW.NAMES[g.sw]}|${SW.FACTIONS[g.sw]}`), position: { x: g.x - SWV.show.off, y: L.SEA + SWV.show.y, z: g.z }, scale: { x: SWV.show.tall, y: SWV.show.tall, z: 1 }, sightHidden: true });
      addChild(root, n);
      return n;
    });
    s.swBuoys = createNode({});
    for (const b of S.buoys) addChild(s.swBuoys, createNode({ geometry: KM.waterCandle(), position: { x: b.x, y: L.SEA, z: b.z }, scale: { x: SWV.buoy, y: SWV.buoy, z: SWV.buoy }, sightHidden: true }));
    addChild(root, s.swBuoys);
    s.swStorm = Array.from({ length: SWV.stormN }, () => lit(KM.auroraBeam(3)));
    s.swShards = Array.from({ length: SW.SHARD.live }, () => ({ id: 0, kind: "", node: lit(KM.shard("health")), glow: lit(KM.shardGlow("health")), word: lit(KM.holoWord(`${SHARD_NAMES.health}|health`)), spin: Math.random() * 6 }));
    s.swMines = Array.from({ length: SW.KINDS.mines.most }, (_, i) => { const node = lit(BL.keepShipWarsModels.mine()), glow = lit(KM.shardGlow("mines")); node.scale.x = node.scale.y = node.scale.z = SWV.mine.size; glow.scale.x = glow.scale.y = SWV.mine.glow; return { node, glow, spin: i * 1.7 }; });
    // Ink: each cloud's puffs lie over its circle by a turn of the golden angle, thick at its middle.
    s.swInk = Array.from({ length: SW.KINDS.ink.most }, () => ({ id: 0, puffs: Array.from({ length: SWV.ink.puffs }, (_, i) => { const n = lit(KM.ashPuff()), r = SW.KINDS.ink.r * 0.8 * Math.sqrt(i / SWV.ink.puffs), a = i * 2.4; return { n, x: Math.cos(a) * r, z: Math.sin(a) * r, y: 4 + (i * 7 % 10) / 10 * SWV.ink.high * (1 - 0.6 * r / SW.KINDS.ink.r), size: between(SWV.ink.size), spin: i }; }) }));
    // The lines of light under a ship with a power-up, every kind's colour made now (`swRow`).
    s.swRunes = {};
    for (const k of Object.keys(SW.KINDS)) s.swRunes[k] = BL.keepRing.mesh(KM.SHARD_HEX[k]);
    for (const w of s.swRigs) {
      const g = w.at, m = g.scale;
      w.sw.light = createNode({ geometry: BL.keepShipWarsModels.ship(w.sw.f), position: w.node.position, rotation: w.node.rotation, scale: w.node.scale, visible: false, sightHidden: true });
      addChild(root, w.sw.light);
      w.swFx = { rune: BL.keepRing.createOval(root, SW.CLASS.half * SWV.rune.wide, SW.CLASS.bow * SWV.rune.long, s.swRunes.shield), kind: "shield", flash: 0, flashOf: "", walls: [-1, 1].map((side) => {
        const n = lit(KM.shieldWall(), w.node);
        n.position.x = side * (g.beam + 0.6) / m; n.position.y = -0.4 / m; n.rotation.y = side * Math.PI / 2; n.scale.x = g.bow * 0.95 / m; n.scale.y = (g.helm.y + 4) / m;
        return n;
      }) };
    }
    buildIsles(s, lit);
    // The leaderboard's stand at the quay's seaward edge (keep-shipwars-models.js), in full near by and plain from off, and
    // its board, painted when the leaderboard changes.
    const B = S.board, M = BL.keepShipWarsModels, V = M.BOARD, stand = createNode({ position: { x: B.x, y: S.y, z: B.z }, rotation: { x: 0, y: B.yaw, z: 0 } }), near = renderer.kind !== "canvas2d" ? createNode() : null, off = createNode({ geometry: M.far() }), board = M.board();
    if (near) { for (const q of M.parts()) addChild(near, BL.keepStall.part(q)); addChild(stand, near); }
    addChild(stand, off);
    addChild(stand, createNode({ geometry: board.face, position: { x: 0, y: V.y, z: V.z }, sightHidden: true }));
    addChild(root, stand);
    for (const [u, y, z] of M.LAMPS) lamp(s.lamps, B.x - z, S.y + y, B.z + u, LANTERN_REACH + 2, FLAME);
    input.add(stand, { kind: "keep-swboard" }, { radius: 4 });
    targets.push(stand);
    s.swBoard = { board, near, off };
    board.paint(null);
  };
  // Whether a body at (x, z) with its feet at `feet` stands in the ring a match is joined from.
  // The side whose ring they stand in, or -1.
  const nearJoin = (x, z, feet) => { const S = L.SHIPWARS; return Math.abs(feet - S.y) < 1.2 ? S.joins.findIndex((J) => Math.hypot(x - J.x, z - J.z) < J.r) : -1; };
  const openShipWars = (side) => { if (!pilot || talk.open || yard.shown || boatMenu.shown) return false; return SWH.open(side); };
  // Off whatever they sit at: a helm, a ship's gun, a tower's cannon, a boat or any seat.
  const swUnseat = (s, cave) => {
    if (s.sail) leaveHelm(true);
    if (s.gunner) leaveShipGun();
    if (s.manned) leaveCannon();
    s.repair.w = null;
    const st = cave.camp.seat;
    if (st) { st.lockMovement = false; if (!people.standPlayer(cave)) { st.sitter = null; cave.camp.seat = null; } }
  };
  // A match player set on the deck of the ship `w`, by her helm.
  const swAboard = (s, w, cave) => {
    swUnseat(s, cave);
    if (s.mine) retireShip(s, s.mine);
    const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = g.helm.a + SWV.deck, p = cave.root.position;
    p.x = g.x + sn * a; p.z = g.z + cs * a; p.y = L.SEA + g.helm.y + cave.baseY + 0.1;
    cave.root.rotation.y = g.yaw; cave.hop = 0; cave.hopV = 0;
    s.wet = 0; s.onShip = null;
    if (s.safe) { s.safe.x = p.x; s.safe.y = L.SEA + g.helm.y; s.safe.z = p.z; }
  };
  // The ship this match player belongs on now: theirs, or while she is under, another of their faction's afloat; null
  // with none.
  const swBerth = (s) => {
    const mine = swRigOf(s, sw.s);
    if (mine && mine.sail.sink < 0) return mine;
    for (const w of s.swRigs) if (w.inst.on && w.sw.f === sw.f && w.sail.sink < 0) return w;
    return null;
  };
  /** A match player in the water is put on a ship of their faction's: true when they are seen to. */
  const swRescue = (s, cave) => {
    if (!swIn() || !cave) return false;
    const w = swBerth(s);
    // None of theirs afloat: they wait in the water for the first to come back.
    if (w) swAboard(s, w, cave);
    return true;
  };
  // This page's ball on an enemy match ship: told to the match, which takes it off her hull if it stands.
  const swHit = (s, w, b) => {
    if (!swIn() || w.sw.f === sw.f || w.sail.sink >= 0) return;
    audio.hull(b.x, b.y, b.z);
    SWH.send("swhit", b.sws >= 0 ? { s: w.sw.s, n: 1, f: b.sws } : { s: w.sw.s, n: 1 });
  };
  // One on the tower of an enemy's island: told to the match, which counts it against the fort (keep-shipwars.js `FORT`).
  const swFort = (b) => {
    const q = swIn() ? L.isleAt(b.x, b.z, 0.6) : null;
    if (!q || !q.ring || Math.hypot(b.x - q.x, b.z - q.z) > L.SW_TOWER.r + 3) return;
    const i = L.SHIPWARS.reef.indexOf(q), I = sw.st && sw.st.isles[i];
    if (!I || I[0] !== 1 - sw.f || !(I[2] > 0)) return;
    audio.hull(b.x, b.y, b.z);
    SWH.send("swhit", b.sws >= 0 ? { i, n: 1, f: b.sws } : { i, n: 1 });
  };
  // One into the water so near an enemy match ship that it would have struck the broader of the two kinds strikes her too,
  // so neither side is the harder to hit (keep-shipwars.js `CLASS`).
  const swGraze = (s, b) => {
    if (!swIn()) return;
    for (const w of s.swRigs) {
      if (!w.inst.on || w.sw.f === sw.f || w.sail.sink >= 0) continue;
      const g = w.at, dx = b.x - g.x, dz = b.z - g.z, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw);
      if (Math.abs(dx * sn + dz * cs) > SW.CLASS.bow || Math.abs(dx * cs - dz * sn) > SW.CLASS.half) continue;
      noteHit(w, b.x, b.z); heelShip(w, b.x, b.z); swHit(s, w, b);
      return;
    }
  };
  // A lightning bolt on the rig `w` (Thor's Hammer), on the fleet's own bolts (`thorUpdate` plays them out).
  const swBolt = (s, w) => {
    const T = s.thor, b = T.bolts.find((q) => q.t < 0) || T.bolts[0], g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), along = (Math.random() - 0.5) * g.bow;
    b.t = 0; b.flick = 0; b.x = g.x + sn * along; b.z = g.z + cs * along; b.y = w.node.position.y + g.keel * 0.6;
    heelShip(w, b.x + cs * 2, b.z - sn * 2);
    audio.lightningHit(b.x, b.y + 1, b.z);
    impactAt(s, b.x, b.y, b.z, LIGHTNING.burst, true);
  };
  const swEvent = (s, st, e) => {
    const kind = e[1], me = SWH.me();
    if (kind === "shot") { echoShot(s, { x: e[3], y: e[4], z: e[5], vx: e[6], vy: e[7], vz: e[8], f: e[9] ? 3 : 2 }); if (e[2] < -1) { const F = s.swIsles[-2 - e[2]]; F.kick = 1; F.yaw = Math.atan2(e[6], e[8]); F.elev = Math.atan2(e[7], Math.hypot(e[6], e[8])); } }
    else if (kind === "isle") { if (sw.joined) { hud.toast(`${SW.NAMES[e[3]]} ${e[3] === sw.f ? "takes" : "has taken"} ${L.SHIPWARS.reef[e[2]].name}.`); if (e[3] === sw.f) audio.item(); } }
    else if (kind === "lost") { if (sw.joined && e[3] === sw.f) hud.toast(`${upper(L.SHIPWARS.reef[e[2]].name)} is lost.`); }
    else if (kind === "sink") {
      if (sw.joined) hud.toast(`${e[3] >= 0 ? upper(swShipName(st, e[3])) : e[3] < -1 ? `The fort on ${L.SHIPWARS.reef[-2 - e[3]].name}` : "The sea beyond the wall of light"} sank ${swShipName(st, e[2])}.`);
      const w = swRigOf(s, e[2]), cave = people && people.player;
      if (w && cave && swIn() && (s.sail === w || s.gunner && s.gunner.w === w || onDeck(w, cave, 0.4))) swSunk(s, w, cave);
    } else if (kind === "spawn") {
      // Theirs is back: aboard her again, her captain at her helm.
      const w = e[2] === sw.s && swIn() ? swRigOf(s, sw.s) : null;
      if (w) sw.helm = -1;
    } else if (kind === "take") {
      const taker = swRigOf(s, e[2]);
      if (taker && !(SW_FX_ORDER.includes(e[3]))) { taker.swFx.flash = SWV.rune.flash; taker.swFx.flashOf = e[3]; }
      if (!sw.joined || e[2] !== sw.s) return;
      if (SHARD_SAY[e[3]]) hud.toast(`${SHARD_NAMES[e[3]]}: ${SHARD_SAY[e[3]]}`);
      audio.item();
      if (e[3] === "reload") { const w = swRigOf(s, sw.s); if (w) for (const gun of w.sail.guns) gun.wait = 0; }
    } else if (kind === "hash") { if (sw.joined && e[2] === sw.f) hud.toast(`Hash Boost: your islands mine twice as fast for ${SW.KINDS.hash.for} s.`); }
    else if (kind === "cold") { if (sw.joined && e[3] === sw.f) hud.toast(e[2] < 0 ? `Cold Storage: the next island you take is safe for ${SW.KINDS.cold.for} s.` : `Cold Storage: ${L.SHIPWARS.reef[e[2]].name} can't be captured for ${SW.KINDS.cold.for} s.`); }
    else if (kind === "boom") { const w = swRigOf(s, e[4]), y = L.SEA + 0.6; impactAt(s, e[2], y, e[3], 2.4, true); audio.blast(e[2], y, e[3], 0.8); if (w) { noteHit(w, e[2], e[3]); heelShip(w, e[2], e[3]); } }
    else if (kind === "thor") { const w = swRigOf(s, e[2]); if (w) audio.swordRaise(w.at.x, L.SEA + w.at.helm.y, w.at.z); }
    else if (kind === "ram") { const w = swRigOf(s, e[2]), r = swRigOf(s, e[3]); if (w && r && s.sail !== w) ramBlow(s, w, r); if (r && sw.joined && e[3] === sw.s) hud.toast("Rammed!"); }
    else if (kind === "bolt") { const w = swRigOf(s, e[2]); if (w) swBolt(s, w); }
    else if (kind === "captain" && e[3] === me) hud.toast("You are her captain now. Take the helm.", "captain");
    else if (kind === "halving") { if (sw.joined) { hud.toast(`Halving: islands now mine a block every ${SW.mineFor(e[2])} s.`); audio.quest(); } }
    else if (kind === "count") { if (audio && (sw.joined || SWH.state().lobby.some((r) => r[0] === me))) audio.quest(); }
  };
  // The ship they were on going down: onto another of their faction's afloat, else left to the water.
  const swSunk = (s, w, cave) => {
    swUnseat(s, cave);
    const to = swBerth(s);
    if (to) swAboard(s, to, cave);
    hud.hint(`Your ship is sunk. ${to ? "Man a gun here: she" : "She"} is back in ${SW.T.respawn} s.`, 5000);
  };
  // The match begun with this visitor in it, or joined under way: put aboard their ship, her captain at her helm.
  const swJoin = (s, st, mine) => {
    const cave = people && people.player, w = swRigOf(s, mine[2]);
    if (!cave || !w || leaving) return;
    // Whatever window of the land's was open goes: they are at sea now.
    for (const d of document.querySelectorAll("dialog.keep-yard[open]")) d.close();
    sw.joined = true; sw.f = mine[1]; sw.s = mine[2]; sw.here = 0;
    const captain = st.ships[sw.s][3] === SWH.me();
    if (w.sail.sink < 0) swAboard(s, w, cave); else { const to = swBerth(s); if (to) swAboard(s, to, cave); }
    // Her captain takes her helm once she stands where she was put (`swSync`, for a few seconds).
    sw.helm = captain ? 4 : 0;
    banner("ShipWars", SW.NAMES[sw.f]);
    if (audio) audio.quest();
    hud.hint(captain ? `You captain this ship for ${SW.NAMES[sw.f]}. Hold her in an island's ring of light to take it. Islands mine blocks, slower after each Halving, and a ship you sink is always one block: first to ${st.target} wins.` : `You crew this ship for ${SW.NAMES[sw.f]}. Man a gun or mend her hull. Islands you hold mine blocks: first to ${st.target} wins.`, 9000);
  };
  // This visitor out of the match: off its ships and out of its waters, onto its dock.
  const swAshore = (s) => {
    const cave = people && people.player, was = sw.joined, S = L.SHIPWARS;
    sw.joined = false; sw.f = -1; sw.s = -1; sw.helm = 0;
    if (!cave) return;
    const p = cave.root.position;
    let on = was && Math.hypot(p.x - S.arena.x, p.z - S.arena.z) < S.arena.r + SWV.out;
    for (const w of s.swRigs) if (w.inst.on && (s.sail === w || (s.gunner && s.gunner.w === w) || onDeck(w, cave, 0.4))) on = true;
    if (!on) return;
    swUnseat(s, cave);
    s.lastDock = { x: S.land.x, y: S.y, z: S.land.z };
    toLastDock(s, cave);
  };
  // The match over (or this page out of reach of it): everyone here back on the dock, the rigs put away.
  const swLeave = (s) => {
    swAshore(s);
    for (const w of s.swRigs) if (w.inst.on) swPark(w);
  };
  // What a match owes this visitor (keep-shipwars.js `due`), told and paid once, however long after its end this page
  // hears of it; said again to be paid for as long as it is still owed.
  const swPay = (r) => {
    SWH.send("swpaid", { n: r.n });
    if (r.n === sw.paid) return;
    sw.paid = r.n;
    const won = r.winner === r.f, { sinks, takes, part } = r;
    banner(r.winner < 0 ? "ShipWars" : `${SW.NAMES[r.winner]} wins`, r.winner < 0 ? "A draw" : `${r.score[0]} · ${r.score[1]}`);
    if (audio) audio.quest();
    const pay = PROG.shipwarsPay({ won, ranked: r.ranked, part, sinks, takes }), n = (v) => v.toLocaleString("en-US");
    progress.shipwars(pay);
    BL.keepPurse.add(pay.bananas);
    const did = [sinks && `${sinks} ${sinks === 1 ? "ship" : "ships"} sunk`, takes && `${takes} ${takes === 1 ? "island" : "islands"} taken`].filter(Boolean).join(", ");
    hud.toast(`${r.winner < 0 ? "A draw." : won ? "Victory!" : `${SW.NAMES[r.winner]} takes it this time.`} ${n(pay.xp)} XP and ${n(pay.bananas)} bananas${part < 0.99 ? " for the part you played" : ""}${did ? `: ${did}` : ""}.${r.ranked ? "" : " Practice pays a quarter. Play against people for the full reward."}`);
  };
  const swPark = (w) => {
    swGhost(w, false);
    for (const n of w.swFx.walls) n.visible = false;
    w.swFx.flash = 0; BL.keepRing.shut(w.swFx.rune);
    w.sw.s = -1;
    parkShip(w);
  };
  // A ghost ship: all of her put out of the view, and her shape in her side's light instead, on the same place and turn as her own
  // node (`buildShipWars`): beside it, not under it, since the Fiat ship's hull is that node's own.
  const swGhost = (w, on) => {
    if (on === w.sw.light.visible) return;
    w.sw.light.visible = on;
    BL.scene.hideFromCamera(w.node, "ghost", on);
  };
  // Whether an enemy's ink lies over the match ship `w` (keep-shipwars.js `inked`).
  const swInked = (w) => { for (const c of sw.st.clouds) if (c[1] !== w.sw.f && Math.hypot(c[2] - w.at.x, c[3] - w.at.z) < SW.KINDS.ink.r) return true; return false; };
  // The mines afloat and the clouds of ink, as the match has them (null: none).
  const swSeaStep = (s, st, dt, elapsed) => {
    const V = SWV.mine, eye = camera.position;
    for (let i = 0; i < s.swMines.length; i++) {
      const o = s.swMines[i], q = st ? st.mines[i] : null;
      o.node.visible = o.glow.visible = !!q;
      if (!q) continue;
      const y = L.SEA + V.y + Math.sin(elapsed * 1.4 + q[0]) * 0.4;
      o.node.position.x = o.glow.position.x = q[2]; o.node.position.z = o.glow.position.z = q[3]; o.node.position.y = y; o.glow.position.y = y + 2.4;
      o.node.rotation.y = q[0] + elapsed * 0.3; o.node.rotation.z = 0.14 * Math.sin(elapsed * 1.1 + q[0]);
      o.glow.rotation.y = Math.atan2(eye.x - q[2], eye.z - q[3]); o.glow.smokeOpacity = 0.35 + 0.55 * Math.max(0, Math.sin(elapsed * 4 + q[0]));
    }
    for (let k = 0; k < s.swInk.length; k++) {
      const C = s.swInk[k], q = st ? st.clouds[k] : null, age = q ? SW.KINDS.ink.for - q[4] : 0;
      if (q && C.id !== q[0]) { C.id = q[0]; audio.plunge(q[2], L.SEA, q[3]); }
      for (let i = 0; i < C.puffs.length; i++) {
        const p = C.puffs[i], n = p.n;
        n.visible = !!q;
        if (!q) continue;
        const out = 1 - Math.exp(-(age + 0.15) * 2.2), size = p.size * (0.35 + 0.65 * out);
        n.position.x = q[2] + p.x * out; n.position.z = q[3] + p.z * out; n.position.y = L.SEA + p.y * out + Math.sin(elapsed * 0.7 + p.spin) * 1.2; n.scale.x = n.scale.y = size;
        faceView(n); n.rotation.z = p.spin + elapsed * 0.08; n.smokeOpacity = Math.min(1, q[4] / 1.5) * 0.92;
      }
    }
  };
  const SW_FX_ORDER = ["shield", "ghost", "fire", "sail", "reload"];
  // A match ship's row onto her rig: put out when first seen, her hull and her effects the match's word.
  const swRow = (s, row, dt, k, me) => {
    const [i, f, , cap, x, z, yaw, v, hp, max, sink, fxRow, crew, gunRows, , adrift, , fit, waits] = row;
    let w = swRigOf(s, i);
    if (!w) {
      for (const q of s.swRigs) if (!q.inst.on && q.at.sw === f) { w = q; break; }
      if (!w) return;
      raiseShip(w, x, z, yaw, max);
      w.sw.s = i; w.sw.f = f; w.sw.fit = -1; w.sw.asked = 0; w.sail.C = SAIL.match;
      // Come back to a match under way: the helm's five wait as long as the match says.
      if (cap === me) for (let n = 0; n < waits.length; n++) w.sail.acts[n].wait = waits[n];
    }
    const g = w.at, S = w.sail, I = w.inst, own = cap === me, steers = own && s.sail === w, F = w.sw.fx;
    I.seen = sw.frame; I.own = own; I.owner = cap; I.name = "";
    if (g.baseHull === undefined) g.baseHull = g.hull;
    g.hull = max; S.hp = hp;
    // Her captain's upgrades: told to the match while she has none fitted, then her pace, and her reload for whoever is at a gun, as it has them.
    if (fit !== w.sw.fit) { w.sw.fit = fit; const R = SW.ranksOf(fit); S.C = fit > 0 ? { ...SAIL.match, speed: SAIL.match.speed * R.speed, cool: SAIL.match.cool * R.reload } : SAIL.match; }
    if (own && fit < 0 && (w.sw.asked -= dt) <= 0) { w.sw.asked = 2; SWH.send("swfit", { s: i, h: PROG.bestRank(progress.state, "hull"), g: PROG.bestRank(progress.state, "guns"), v: PROG.bestRank(progress.state, "sails") }); }
    for (let n = 0; n < SW.FX.length; n++) F[SW.FX[n]] = fxRow[n];
    w.sw.guns.clear();
    for (const [gi, id] of gunRows) w.sw.guns.set(gi, id);
    w.sw.crew = crew;
    const down = sink >= 0, back = S.sink >= 0 && !down;
    if (S.sink < 0 && down) { S.v = S.w = 0; w.boom = 0; w.boomN = 0; audio.plunge(g.x, L.SEA, g.z); }
    S.sink = down ? sink : -1;
    const ox = g.x, oz = g.z, oyaw = g.yaw;
    if (steers && !back && !adrift) S.remote = null;
    else {
      // Another captain's, a computer's, or this one's just put back afloat, or sailed by a computer while this page slept
      // (`adrift`, until the match hears she is where it has her): where the match says she lies.
      const t = back || I.fresh || Math.hypot(x - g.x, z - g.z) > REMOTE_SAIL.far ? 1 : k;
      g.x += (x - g.x) * t; g.z += (z - g.z) * t; g.yaw += Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw)) * t;
      if (own) { S.remote = null; S.v = steers ? 0 : v; S.w = 0; } else { S.remote = cap || -1; S.v = v; S.away = true; }
      carryAboard(w, ox, oz, oyaw);
    }
    I.fresh = false;
    // Her effects: a shield's walls down both sides, the Mage's lines of light under her in her effects' colours (keep-ring.js), and a ghost
    // drawn as a ship of light in her own place (`swGhost`).
    swGhost(w, F.ghost > 0 && !down);
    const shield = F.shield > 0 && !down;
    for (const n of w.swFx.walls) { n.visible = shield; if (shield) n.smokeOpacity = 0.55 + 0.25 * Math.sin(performance.now() / 140); }
    // One just taken that is over at once shows first, for a moment; else each she has in turn.
    const X = w.swFx, V = SWV.rune;
    let kind = "", n = 0;
    X.flash = down ? 0 : Math.max(0, X.flash - dt);
    if (X.flash > 0) kind = X.flashOf;
    else if (!down) {
      for (const id of SW_FX_ORDER) if (F[id] > 0) n++;
      if (n) { n = Math.floor(performance.now() / 1000 / V.each) % n; for (const id of SW_FX_ORDER) if (F[id] > 0 && n-- === 0) { kind = id; break; } }
    }
    if (kind && X.kind !== kind) { X.kind = kind; BL.keepRing.tint(X.rune, s.swRunes[kind]); }
    if (down) BL.keepRing.shut(X.rune);
    else BL.keepRing.stepOval(X.rune, dt, g.x, L.SEA + V.y, g.z, g.yaw, !!kind, Math.hypot(camera.position.x - g.x, camera.position.y - L.SEA, camera.position.z - g.z), V.far, V.tall);
    // Another's smoke screen: dark smoke about her (this page's own is laid in front of her, `layScreen`).
    if (F.smoke > 0 && !down && !steers) for (let n = 0; n < 3; n++) {
      const a = (Math.random() - 0.5) * 2.4 * g.bow, c = (Math.random() - 0.5) * 4 * g.beam, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw);
      const p = fx.spawnParticle(SW_SMOKE[(Math.random() * SW_SMOKE.length) | 0], g.x + sn * a + cs * c, L.SEA + 0.5 + Math.random() * (g.helm.y + 4), g.z + cs * a - sn * c, (Math.random() - 0.5) * 2, 0.8 + Math.random(), (Math.random() - 0.5) * 2, 1.3 + Math.random() * 0.8, 2.6);
      if (p) p.smoke = true;
    }
    // Her captain's page says where she is while they steer her.
    if (steers && !down && sw.send <= 0) SWH.send("swship", { s: i, x: g.x, z: g.z, yaw: g.yaw, v: S.v });
  };
  // ShipWars for the frame, after the visitors' own ships are placed.
  const swSync = (s, dt, elapsed) => {
    const link = BL.keepLink, me = SWH.me(), cave = people && people.player, p = cave ? cave.root.position : pilot.orbit.target, P = SW.PHASE, S = L.SHIPWARS;
    const nearDock = Math.hypot(p.x - S.board.x, p.z - S.board.z) < SWV.dockSeen, nearArena = Math.hypot(p.x - S.arena.x, p.z - S.arena.z) < S.arena.r + SWV.arenaSeen;
    SWH.step(dt, nearDock || nearArena);
    const st = SWH.state();
    sw.frame++; sw.st = st;
    { const due = SWH.due(); if (due) swPay(due); }
    sw.shut = !!st && SW.closed(st.phase); sw.fought = !!st && st.phase === P.battle;
    if ((sw.send -= dt) < -SWV.send) sw.send = 0;
    if (link.swBoardVersion !== sw.boardKey) { sw.boardKey = link.swBoardVersion; s.swBoard.board.paint(link.swBoard); }
    { const Q = s.swBoard, B = S.board; if (Q.near) { Q.near.visible = Math.hypot(camera.position.x - B.x, camera.position.z - B.z) < STALL_FAR; Q.off.visible = !Q.near.visible; } }
    s.swBuoys.visible = nearArena;
    swIsleStep(s, st, nearArena, dt, elapsed);
    for (let i = 0; i < s.swShow.length; i++) { const n = s.swShow[i], c = camera.position; n.visible = Math.hypot(c.x - n.position.x, c.z - n.position.z) < SWV.show.seen; n.rotation.y = Math.atan2(c.x - n.position.x, c.z - n.position.z); }
    // Each ring's ship hangs low, and lifts clear over the visitor's head, its words with it, as they step in under it.
    for (let i = 0; i < s.swMarks.length; i++) { const M = s.swMarks[i], J = M.at, V = SWV.holo, H = M.holo; H.up = cave ? V.high + (V.low - V.high) * L.smooth((Math.hypot(p.x - J.x, p.z - J.z) - J.r) / V.near) : V.low; H.word.position.y = H.up + V.word; M.node.visible = Math.hypot(camera.position.x - J.x, camera.position.z - J.z) < BOARD_MARK.seen; if (M.node.visible) turnMark(M.node, J.x, J.z, 0, elapsed); holoTurn(M.holo, M.node.visible, J.x, J.z, 0, elapsed); }
    if (!st) {
      if (sw.phase === P.battle || sw.joined) swLeave(s);
      sw.phase = 0; sw.primed = false;
      for (const n of s.swStorm) n.visible = false;
      for (const o of s.swShards) { o.node.visible = o.glow.visible = o.word.visible = false; o.id = 0; }
      swSeaStep(s, null, dt, elapsed);
      return;
    }
    const battle = st.phase === P.battle;
    if (st.phase === P.countdown && sw.phase !== P.countdown && swDepth(p.x, p.z, 0) > 0 && !st.lobby.some((q) => q[0] === me)) hud.hint(`ShipWars starts here in ${Math.ceil(st.t)} s. Sail clear of the buoys.`, 8000);
    if (battle) {
      const k = 1 - Math.exp(-REMOTE_SAIL.ease * dt);
      for (const row of st.ships) swRow(s, row, dt, k, me);
      for (const w of s.swRigs) if (w.inst.on && w.inst.seen !== sw.frame) swPark(w);
      if (sw.send <= 0) sw.send = SWV.send;
      let mine = null;
      for (const r of st.who) if (r[0] === me) mine = r;
      if (mine && !sw.joined) swJoin(s, st, mine);
      if (!mine && sw.joined) swAshore(s);
      swClear(s);
    }
    sw.phase = battle ? P.battle : sw.phase;
    // Its events since the last heard (none of those before this page came).
    for (const e of st.ev) if (e[0] > sw.seq) { if (sw.primed) swEvent(s, st, e); sw.seq = e[0]; }
    sw.primed = true;
    if (battle && sw.joined) {
      if ((sw.here -= dt) <= 0) { sw.here = SWV.here; SWH.send("swhere"); }
      const w = swRigOf(s, sw.s);
      if (w && cave && w.sail.sink < 0) {
        if (sw.helm < 0) { swAboard(s, w, cave); sw.helm = w.inst.own ? 4 : 0; }
        else if (sw.helm > 0) { sw.helm = Math.max(0, sw.helm - dt); if (w.inst.own && !s.sail && !cave.camp.seat && takeHelm(w)) sw.helm = 0; }
      }
    }
    // Nobody but her faction's match players stands on a match ship.
    if (battle && cave && !cave.camp.seat) { const on = deckOf(s, p.x, p.z, p.y - cave.baseY); if (on && on.sw && (!sw.joined || on.sw.f !== sw.f)) { if (sw.joined) swRescue(s, cave); else { s.lastDock = s.lastDock || { x: S.land.x, y: S.y, z: S.land.z }; toLastDock(s, cave); hud.toast("Only a match's own crews may be aboard. Join at the ShipWars dock."); } } }
    if (!battle && sw.phase === P.battle) swLeave(s);
    sw.phase = st.phase;
    // The wall of light at its edge, and the shards.
    const wall = battle && nearArena, r = S.arena.r;
    for (let i = 0; i < s.swStorm.length; i++) {
      const n = s.swStorm[i];
      n.visible = wall;
      if (!wall) continue;
      const a = i / s.swStorm.length * Math.PI * 2 + elapsed * 0.02;
      n.position.x = S.arena.x + Math.cos(a) * r; n.position.y = L.SEA - 0.5; n.position.z = S.arena.z + Math.sin(a) * r;
      n.rotation.y = Math.atan2(camera.position.x - n.position.x, camera.position.z - n.position.z);
      n.scale.x = Math.PI * 2 * r / s.swStorm.length * 1.25 / 0.25; n.scale.y = SWV.stormTall * (0.85 + 0.15 * Math.sin(elapsed * 0.7 + i));
      n.smokeOpacity = 0.3;
    }
    swSeaStep(s, battle && nearArena ? st : null, dt, elapsed);
    for (let i = 0; i < s.swShards.length; i++) {
      const o = s.swShards[i], q = battle && nearArena ? st.shards[i] : null;
      o.node.visible = o.glow.visible = !!q;
      if (!q) { o.id = 0; o.word.visible = false; continue; }
      if (o.id !== q[0]) { o.id = q[0]; if (o.kind !== q[1]) { o.kind = q[1]; o.node.geometry = KM.shard(q[1]); o.glow.geometry = KM.shardGlow(q[1]); o.word.geometry = KM.holoWord(`${SHARD_NAMES[q[1]]}|${q[1]}`); } }
      const V = SWV.shard, y = L.SEA + V.y + Math.sin(elapsed * 1.6 + o.spin) * 0.6, yaw = Math.atan2(camera.position.x - q[2], camera.position.z - q[3]), off = Math.hypot(camera.position.x - q[2], camera.position.z - q[3]);
      o.node.position.x = o.glow.position.x = q[2]; o.node.position.z = o.glow.position.z = q[3];
      o.node.position.y = y; o.glow.position.y = y + V.size * 0.75;
      o.node.rotation.y = elapsed * 1.1 + o.spin; o.node.scale.x = o.node.scale.y = o.node.scale.z = V.size;
      o.glow.rotation.y = yaw; o.glow.scale.x = o.glow.scale.y = V.glow; o.glow.smokeOpacity = 0.6 + 0.2 * Math.sin(elapsed * 3 + o.spin);
      // Its name over it, larger the further off past `grow` m so it reads the same, fading out by `seen`.
      o.word.visible = off < V.seen;
      if (o.word.visible) { const k = V.tall * Math.max(1, off / V.grow); o.word.position.x = q[2]; o.word.position.y = y + V.word + (k - V.tall) * 0.5; o.word.position.z = q[3]; o.word.rotation.y = yaw; o.word.scale.x = o.word.scale.y = k; o.word.smokeOpacity = clamp((V.seen - off) / 60, 0, 1); }
    }
  };
  // A sailed ship's move for the frame: the helmsman's throttle and rudder, the hull kept off whatever it may not
  // lie over (a move may never foul more than it already does, so a ship works its way off a berth it starts
  // against), the view and whoever stands on its deck carried round with it; left near its mooring, it eases home.
  const sailStep = (s, w, dt) => {
    const g = w.at, S = w.sail, C = S.C, cave = people && people.player, me = !!cave && S.seat.sitter === cave && !leaving;
    if (S.sink >= 0) {
      // A ShipWars ship's sinking is the land's to run (`swRow`).
      if (w.sw) return;
      // Gone under: a visitor's own ship is gone for good (they take another from a stand).
      if ((S.sink += dt) > SAIL.sink) { if (w.inst) { if (w.inst.own) retireShip(s, w); } else moorShip(w); }
      return;
    }
    // A ShipWars ship with nobody at her helm is the match's to move (`swRow`).
    if (w.sw && !me) return;
    // Warping off its quay, sideways, before its helmsman has the wheel.
    if (S.cast > 0) {
      const step = Math.min(S.cast, SAIL.warp * dt), side = Math.sign(g.cast), nx = g.x + Math.cos(g.yaw) * side * step, nz = g.z - Math.sin(g.yaw) * side * step;
      // Stopped short where going on would foul something (a quay, another ship).
      if (sailFoul(w, nx, nz, g.yaw, s) > sailFoul(w, g.x, g.z, g.yaw, s) + 1e-6) { S.cast = 0; return; }
      g.x = nx; g.z = nz; S.cast = me ? S.cast - step : 0;
      return;
    }
    // Clear of her stand once wholly apart from it.
    if (w.inst && !w.inst.clear && Math.hypot(g.x - w.inst.stand.at.home.x, g.z - w.inst.stand.at.home.z) > g.bow + w.inst.stand.at.bow) w.inst.clear = true;
    const axes = pilot.controls.axes, throttle = me ? clamp(axes.y, -1, 1) : 0, steer = me ? clamp(axes.x, -1, 1) : 0;
    // Under full sail she is faster and gathers way sooner; ramming, she drives full ahead, faster again, her helm stiff.
    const ram = S.acts[3].on > 0, full = S.acts[0].on > 0 || (!!w.sw && w.sw.fx.sail > 0), gain = (ram ? SHIP_ACTS[3].gain : 1) * (full && !(ram && w.sw) ? SHIP_ACTS[0].gain : 1), haste = ram ? SHIP_ACTS[3].haste : full ? SHIP_ACTS[0].haste : 1, go = ram ? 1 : throttle;
    const want = go > 0 ? go * C.speed * gain : go * C.back, rate = (go ? C.accel * haste : C.drag) * dt;
    S.v += clamp(want - S.v, -rate, rate);
    const pace = Math.abs(S.v) / C.speed, wantW = -steer * C.turn * (ram ? SHIP_ACTS[3].stiff : 1) * (SAIL.still + (1 - SAIL.still) * Math.min(1, pace));
    S.w += clamp(wantW - S.w, -C.turn * 2 * dt, C.turn * 2 * dt);
    // Nobody at the wheel: a stand stays at her berth; a visitor's own ship lies where she is while they are aboard her
    // (`shareShip` puts her away once they are off); a guard or an escort left near its station eases back onto it and
    // goes back to its duty.
    if (!me && Math.abs(S.v) < 0.05) {
      S.v = 0; S.w = 0;
      const H = g.home, d = Math.hypot(H.x - g.x, H.z - g.z);
      if (g.role === "instance") return;
      if (g.role === "docked") { if (d < SAIL.home && S.hp < g.hull) S.hp = g.hull; return; }
      if (d > 1e-3 && d < SAIL.home) {
        const step = Math.min(d, SAIL.berth * dt);
        let gap = H.yaw - g.yaw; gap = Math.atan2(Math.sin(gap), Math.cos(gap));
        g.x += (H.x - g.x) / d * step; g.z += (H.z - g.z) / d * step; g.yaw += clamp(gap, -0.4 * dt, 0.4 * dt);
      } else if (d <= 1e-3) { g.x = H.x; g.z = H.z; let gap = H.yaw - g.yaw; gap = Math.atan2(Math.sin(gap), Math.cos(gap)); g.yaw += clamp(gap, -0.4 * dt, 0.4 * dt); if (Math.abs(gap) < 0.01 && (S.hp < g.hull || S.away)) { S.hp = g.hull; S.away = false; w.vx = w.vz = 0; w.placed = false; } }
      return;
    }
    if (S.v === 0 && S.w === 0) return;
    const ox = g.x, oz = g.z, oyaw = g.yaw, ny = g.yaw + S.w * dt, way = w.sw ? SW.carried(g.x, g.z, ny, S.v) : S.v, nx = g.x + Math.sin(ny) * way * dt, nz = g.z + Math.cos(ny) * way * dt, was = sailFoul(w, g.x, g.z, g.yaw, s) + 1e-6;
    const v0 = Math.abs(S.v);
    S.bump = Math.max(0, (S.bump || 0) - dt);
    if (sailFoul(w, nx, nz, ny, s) <= was) { g.x = nx; g.z = nz; g.yaw = ny; }
    else {
      // Run into another ship (not a shore or a dock) at any pace: her timbers crunch, once a meeting, and she rolls.
      if (v0 > 1.2 && S.bump <= 0 && !(ram && S.acts[3].on > 0) && shipFoul(w, nx, nz, ny, s) > shipFoul(w, g.x, g.z, g.yaw, s)) {
        S.bump = 1.5; audio.crash(g.x + Math.sin(g.yaw) * g.bow, L.SEA + 1, g.z + Math.cos(g.yaw) * g.bow, clamp(v0 / 8, 0.4, 1));
        w.heelV += (Math.random() < 0.5 ? -1 : 1) * HEEL.kick * 0.6;
      }
      if (sailFoul(w, nx, nz, g.yaw, s) <= was) { g.x = nx; g.z = nz; S.w = 0; }
      else if (sailFoul(w, g.x, g.z, ny, s) <= was) { g.yaw = ny; S.v *= Math.max(0, 1 - 4 * dt); }
      else { S.v = 0; S.w = 0; }
    }
    const turned = g.yaw - oyaw;
    if (ram) ramCheck(s, w);
    if (me && turned) { pilot.orbit.yaw += turned; pilot.orbit.tYaw += turned; }
    // Whoever stands on its deck goes with it.
    carryAboard(w, ox, oz, oyaw);
  };
  // Where gun `gun` of the ship `w` sends its shot from and how fast, into `o` (as `muzzle` does a turret's): out
  // over its own side, trained and lifted as the helmsman looks.
  const gunShot = (w, gun, o) => {
    const g = w.at, S = w.sail, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), gx = g.x + sn * gun.a + cs * gun.c, gz = g.z + cs * gun.a - sn * gun.c, gy = w.node.position.y + gun.y;
    // Laid on the helmsman's mark (`S.tx`, `S.tz`): turned to it and lifted to land a ball on it, or as far toward
    // it as a ball will carry.
    const tx = S.tx - gx, tz = S.tz - gz, flat = Math.hypot(tx, tz) || 1, dx = tx / flat, dz = tz / flat, lift = gunLift(flat, (L.SEA + 0.3 - gy) / GUN.arc), ce = Math.cos(lift), se = Math.sin(lift), out = KM.CANNON.muzzle * gun.size;
    o.x = gx + dx * ce * out; o.y = gy + se * out * GUN.arc; o.z = gz + dz * ce * out;
    // The full arc's flight with its height (and its fall, the ball's `g`) taken down to `GUN.arc` of it: the same path across.
    o.vx = dx * ce * GUN.speed; o.vy = se * GUN.speed * GUN.arc; o.vz = dz * ce * GUN.speed;
  };
  // The lift that lands an Ooga's ball `flat` m off and `rise` m up, on the low arc; out of reach, the lift that
  // carries furthest.
  const gunLift = (flat, rise) => {
    const v2 = GUN.speed * GUN.speed, g = GUN.gravity, root2 = v2 * v2 - g * (g * flat * flat + 2 * rise * v2);
    return root2 < 0 ? Math.PI / 4 : Math.max(-0.4, Math.atan2(v2 - Math.sqrt(root2), g * flat));
  };
  // The helmsman's mark from the pointer: where the mouse (or a finger) lies over the sea is where the guns are laid,
  // the side it lies off the side that fires, all the way round from bow to stern on each. Taken with the view as it
  // is shown (after `helmView`). With no pointer to go by (a controller, or the pointer held by the view) the mark
  // is left to the view (`sailGuns`).
  const MOUSE = { x: 0, y: 0, seen: false, downX: 0, downY: 0, downAt: 0 }, AIM_VIEW = BL.math.mat4.create(), AIM_RAY = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 }, AIM_UP = { x: 0, y: 1, z: 0 };
  const helmMark = (s) => {
    const w = s.sail;
    if (!w) return;
    const S = w.sail, g = w.at;
    S.aimed = MOUSE.seen && document.pointerLockElement !== canvas;
    if (!S.aimed) return;
    BL.math.mat4.lookAt(AIM_VIEW, camera.position, camera.target, camera.up || AIM_UP);
    BL.math.mat4.rayFromView(AIM_RAY, AIM_VIEW, renderer.size.width, renderer.size.height, camera.fov, camera.position, MOUSE.x, MOUSE.y, camera.orthoMix, camera.orthoHeight);
    const R = AIM_RAY, flat = Math.hypot(R.dx, R.dz) || 1, far = R.dy > -0.02 ? 400 : Math.min(400, (L.SEA - R.oy) / R.dy * flat);
    S.tx = R.ox + R.dx / flat * far; S.tz = R.oz + R.dz / flat * far;
    const dx = S.tx - g.x, dz = S.tz - g.z, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = dx * sn + dz * cs, c = dx * cs - dz * sn;
    // Over the ship herself no guns bear.
    S.side = Math.abs(a) < g.bow && Math.abs(c) < L.shipHalf(g, a) + 0.6 ? 0 : c >= 0 ? 1 : -1;
  };
  const helmPointer = (e, down) => {
    const r = canvas.getBoundingClientRect();
    MOUSE.x = (e.clientX - r.left) * renderer.size.width / (r.width || 1); MOUSE.y = (e.clientY - r.top) * renderer.size.height / (r.height || 1); MOUSE.seen = true;
    if (down) { MOUSE.downX = e.clientX; MOUSE.downY = e.clientY; MOUSE.downAt = performance.now(); }
  };
  // A click or a tap on the water (not a drag of the view) fires at where it lies.
  const helmClick = (e) => {
    // At a ship's gun, a tap or a click that is no drag fires it (the pointer's, on a touch screen).
    if (scene && scene.gunner && !leaving && e.button === 0 && performance.now() - MOUSE.downAt <= 350 && Math.hypot(e.clientX - MOUSE.downX, e.clientY - MOUSE.downY) <= 6) { if (COARSE) fireShipGun(scene); return; }
    if (!scene || !scene.sail || leaving || e.button !== 0 || performance.now() - MOUSE.downAt > 350 || Math.hypot(e.clientX - MOUSE.downX, e.clientY - MOUSE.downY) > 6) return;
    helmPointer(e, false);
    helmMark(scene);
    fireSide(scene, scene.sail);
  };
  const fireGun = (s, w, gun) => {
    // A ghost ship (ShipWars) fires nothing.
    if (w.sw && w.sw.fx.ghost > 0) { hud.hint("A ghost ship cannot fire", 1500); return; }
    if (w.sw && sw.st && swInked(w)) { hud.hint("You can't fire inside enemy ink", 1500); return; }
    const b = s.balls.find((q) => !q.on && q.flash <= 0);
    if (!b) return;
    b.on = true; b.t = 0; b.trail = 0; b.sws = -1; b.from = w.sail.from; b.hostile = false; b.mine = true; b.echo = false; b.g = GUN.gravity * GUN.arc;
    // A match ship's ball says which ship it left from (ShipWars scores a hit from her).
    if (w.sw) b.sws = w.sw.s;
    loadShot(b, w.sw ? w.sw.fx.fire > 0 ? 3 : 2 : progress.fires("ship"));
    gunShot(w, gun, b);
    b.node.visible = true;
    tellShot(b);
    gun.wait = w.sail.C.cool * (w.sw && w.sw.fx.reload > 0 ? 0.5 : 1);
    kickGun(w, w.sail.guns.indexOf(gun)); smokeRing(b.x, b.y, b.z, b.vx, b.vy, b.vz, gun.size);
    audio.cannon(b.x, b.y, b.z);
    for (let i = 0; i < 8; i++) fx.spawnParticle(FIRE_BITS[i % FIRE_BITS.length], b.x, b.y, b.z, b.vx * 0.12 + (Math.random() - 0.5) * 3, b.vy * 0.12 + (Math.random() - 0.5) * 3, b.vz * 0.12 + (Math.random() - 0.5) * 3, 0.25 + Math.random() * 0.2, 6, 2, -100);
    for (let i = 0; i < 4; i++) { const p = fx.spawnParticle(KM.smash().dust[i % 3], b.x, b.y, b.z, b.vx * 0.05 + (Math.random() - 0.5) * 1.5, 0.6 + Math.random(), b.vz * 0.05 + (Math.random() - 0.5) * 1.5, 0.9 + Math.random() * 0.6, 1.2); if (p) p.smoke = true; }
  };
  // The broadside: every loaded gun of the side looked out over, one after another from the bow aft.
  const fireSide = (s, w) => {
    const S = w.sail;
    if (leaving || S.rip >= 0) return;
    if (!S.side) { hud.hint(S.aimed ? "Point at the water off either side to lay the guns" : "Look out over a side to bring its guns to bear", 2400); return; }
    S.rip = 0; S.ripSide = S.side; S.ripT = 0;
  };
  // The sailed ship's guns for the frame: loading, the side its helmsman looks out over, their train and lift after
  // the view, the broadside running down the side, the gun the aim is drawn from, and the panel.
  const sailGuns = (s, dt) => {
    for (let k = 0; k < s.fleet.length; k++) { const guns = s.fleet[k].sail.guns; for (let i = 0; i < guns.length; i++) if (guns[i].wait > 0) guns[i].wait = Math.max(0, guns[i].wait - dt); }
    s.aimGun = null;
    // The helm left some way of its own (its helmsman stood up by something else): let go of.
    if (s.sail && s.sail.sail.seat.sitter !== (people && people.player)) helmDropped(s.sail);
    const w = s.sail;
    if (!w) return;
    const S = w.sail, g = w.at, fx0 = camera.target.x - camera.position.x, fy0 = camera.target.y - camera.position.y, fz0 = camera.target.z - camera.position.z, flat = Math.hypot(fx0, fz0);
    // With no pointer to go by, the mark is set by the view: out over the side looked over, as far as the look's
    // pitch would throw a ball.
    if (!S.aimed && flat > 1e-4) {
      let rel = Math.atan2(fx0, fz0) - g.yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      S.side = Math.abs(Math.sin(rel)) < SAIL.bear ? 0 : rel > 0 ? 1 : -1;
      const k = 1 - Math.exp(-GUN.ease * dt), lift = clamp(Math.atan2(fy0, flat) + GUN.over, GUN.elev[0], GUN.elev[1]);
      let off = rel - S.side * Math.PI / 2; off = Math.atan2(Math.sin(off), Math.cos(off));
      S.train += ((S.side ? clamp(off, -SAIL.train, SAIL.train) : 0) - S.train) * k; S.elev += (lift - S.elev) * k;
      const yaw = g.yaw + S.side * Math.PI / 2 + S.train, reach = Math.max(8, GUN.speed * GUN.speed * Math.sin(2 * Math.max(0.03, S.elev)) / GUN.gravity);
      S.tx = g.x + Math.sin(yaw) * reach; S.tz = g.z + Math.cos(yaw) * reach;
    }
    if (S.rip >= 0) {
      S.ripT -= dt;
      while (S.ripT <= 0 && S.rip < S.guns.length) {
        const gun = S.guns[S.rip++];
        if (gun.side !== S.ripSide || gun.wait > 0 || gunTaken(w, S.rip - 1)) continue;
        fireGun(s, w, gun); S.ripT += SAIL.ripple;
      }
      if (S.rip >= S.guns.length) S.rip = -1;
    }
    // The aim is drawn from the middle gun of the side that bears.
    if (S.side && !leaving) {
      const half = S.guns.length / 2, gun = S.guns[(S.side > 0 ? 0 : half) + (half >> 1)];
      AIM_GUN.ship = w; AIM_GUN.gun = gun; AIM_GUN.t = S.from; s.aimGun = AIM_GUN;
    }
  };
  // ---------- a ship's guns, manned ----------
  // Anyone but her helmsman may man a gun of a visitor's ship (their own or another player's) from beside it on her
  // deck (`SHIP_GUN.reach`): sat behind it facing out over its side, the gun laid where the view looks (out over its
  // side within `train` of square, as far as the look's pitch throws a ball) and fired on a click, Space or FIRE, its
  // ball theirs. The land's object keeps one gunner a gun (`gun`), and the helm's broadside passes over a gun that is
  // manned (`gunTaken`).
  // `reach` is kept short so the mending rings at a longship's bow (keep-layout.js `ship.mend`) stand clear of it.
  const SHIP_GUN = { reach: 0.9, rise: 1.4, inboard: 0.9, train: 0.6, below: 2.4 };
  // A galleon's gunner looks out of the gunport (`portView`): the view laid `out` m outside her side over the gun, `up`
  // m over its trunnions, looking where the gunner looks; laid after the pilot and taken off before the next frame reads
  // it, as the helm's view is.
  const PORT_VIEW = { out: 2.4, up: 0.7 };
  const portCam = { held: false, px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0 };
  const portView = (s) => {
    const G = s.gunner;
    if (!G || G.w.at.kind !== "galleon" || leaving) return;
    const w = G.w, g = w.at, gun = G.gun, side = gun.c > 0 ? 1 : -1, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), c = gun.c + side * PORT_VIEW.out;
    const P = camera.position, T = camera.target, fx0 = T.x - P.x, fy0 = T.y - P.y, fz0 = T.z - P.z;
    portCam.px = P.x; portCam.py = P.y; portCam.pz = P.z; portCam.tx = T.x; portCam.ty = T.y; portCam.tz = T.z; portCam.held = true;
    P.x = g.x + sn * gun.a + cs * c; P.z = g.z + cs * gun.a - sn * c; P.y = w.node.position.y + gun.y + PORT_VIEW.up;
    T.x = P.x + fx0; T.y = P.y + fy0; T.z = P.z + fz0;
  };
  const portUnview = () => {
    if (!portCam.held) return;
    portCam.held = false;
    camera.position.x = portCam.px; camera.position.y = portCam.py; camera.position.z = portCam.pz; camera.target.x = portCam.tx; camera.target.y = portCam.ty; camera.target.z = portCam.tz;
  };
  // Below a galleon's main deck the view is the Ooga's own eyes (the camera never stands in her hull), and back as it
  // was once it is up on deck again (`belowDeck`).
  const belowDeck = (s, cave, p, feet) => {
    const below = !!cave && L.shipCeiling(p.x, p.z, feet) < Infinity;
    if (below) {
      if (!s.belowView) s.belowView = pilot.view;
      if (pilot.view !== "first-person") pilot.enterClose(!!cave.weapon.aiming);
    } else if (s.belowView) {
      const was = s.belowView;
      s.belowView = null;
      if (was !== "first-person" && pilot.view === "first-person") pilot.exitClose(true);
    }
  };
  // A ship's deck overhead as the crew and the pilot ask (her main deck over her gun deck), under the land's own.
  const shipCeil = (x, z, feet) => Math.min(90, L.shipCeiling(x, z, feet));
  const GUNNER_AT = { x: 0, y: 0, z: 0, ry: 0 }, NEAR_GUN = { w: null, i: 0 };
  // Where the gunner of gun `gun` of the ship `w` sits, where she lies now, into `out`.
  const gunStand = (w, gun, out) => {
    const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), side = gun.c > 0 ? 1 : -1;
    // The galleon's guns are worked on her gun deck, below her main deck: the gunner behind the breech, on its floor.
    if (g.kind === "galleon") {
      const c = gun.c - side * SHIP_GUN.below;
      out.x = g.x + sn * gun.a + cs * c; out.z = g.z + cs * gun.a - sn * c;
      out.y = w.node.position.y + L.GALLEON.gunDeck.floor * g.scale;
      out.ry = g.yaw + side * Math.PI / 2;
      return;
    }
    const c = gun.c - side * Math.min(SHIP_GUN.inboard, Math.abs(gun.c) * 0.5);
    out.x = g.x + sn * gun.a + cs * c; out.z = g.z + cs * gun.a - sn * c;
    const top = L.shipTop(out.x, out.z);
    out.y = w.node.position.y + (top !== null && Math.abs(top - L.SEA - g.helm.y) < 6 ? top - L.SEA : g.helm.y);
    out.ry = g.yaw + side * Math.PI / 2;
  };
  // Who mans gun `i` of the ship `w`, by account (0 for nobody, or a ship of nobody's account).
  const gunTaken = (w, i) => {
    if (w.sw) { const id = w.sw.guns.get(i) || 0; return id === SWH.me() ? meId() : id; }
    if (!w.inst || !w.inst.owner) return 0;
    let by = 0;
    const k = shipClass(w);
    BL.keepLink.eachGun((id, m) => { if (m.o === w.inst.owner && m.k === k && m.g === i) by = id; });
    return by;
  };
  // A ship whose guns may be manned: a visitor's own put out, or one of the shipyard's stands where she lies.
  const gunShip = (w) => !!w.sail && !w.sail.npc && (w.inst ? w.inst.on : !!w.at.stand);
  // How far (x, z) lies from the line along gun `gun` of the ship `w` from its mount back to where its gunner stands
  // (beside its carriage anywhere counts, below a galleon's deck).
  const gunLine = (w, gun, x, z) => {
    const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), mx = g.x + sn * gun.a + cs * gun.c, mz = g.z + cs * gun.a - sn * gun.c;
    const vx = GUNNER_AT.x - mx, vz = GUNNER_AT.z - mz, len = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((x - mx) * vx + (z - mz) * vz) / len));
    return Math.hypot(x - mx - vx * t, z - mz - vz * t);
  };
  const nearShipGun = (x, z, feet) => {
    if (!scene || !scene.fleet || scene.sail || scene.gunner) return null;
    const me = meId();
    let best = null, bestD = Infinity;
    for (const w of scene.fleet) {
      if (!gunShip(w) || w.sail.sink >= 0 || Math.hypot(x - w.at.x, z - w.at.z) > w.at.bow + 3) continue;
      // A ShipWars ship's guns are her faction's match players' alone.
      if (w.sw && !(swIn() && w.sw.f === sw.f)) continue;
      for (let i = 0; i < w.sail.guns.length; i++) {
        gunStand(w, w.sail.guns[i], GUNNER_AT);
        if (Math.abs(feet - GUNNER_AT.y) >= SHIP_GUN.rise) continue;
        const d = w.at.kind === "galleon" ? gunLine(w, w.sail.guns[i], x, z) : Math.hypot(x - GUNNER_AT.x, z - GUNNER_AT.z);
        if (d >= SHIP_GUN.reach || d >= bestD) continue;
        const by = gunTaken(w, i);
        if (by && by !== me) continue;
        best = w; bestD = d; NEAR_GUN.i = i;
      }
    }
    if (!best) return null;
    NEAR_GUN.w = best;
    return NEAR_GUN;
  };
  const manShipGun = (w, i) => {
    const s = scene, cave = people && people.player, st = s.gunSeat;
    if (!cave || s.gunner || s.sail || !gunShip(w)) return false;
    const gun = w.sail.guns[i];
    gunStand(w, gun, GUNNER_AT);
    st.x = GUNNER_AT.x; st.y = GUNNER_AT.y; st.z = GUNNER_AT.z; st.ry = GUNNER_AT.ry; st.floor = GUNNER_AT.y;
    st.walkAt.x = GUNNER_AT.x; st.walkAt.z = GUNNER_AT.z;
    if (!people.sitPlayer(st)) return false;
    st.lockMovement = true;
    s.gunner = { w, i, gun, at: performance.now(), carried: !cave.weapon.aiming, aimed: false };
    if (s.gunner.carried) pilot.modeAction("mode-toggle");
    pilot.orbit.yaw = pilot.orbit.tYaw = GUNNER_AT.ry + Math.PI;
    pilot.orbit.pitch = pilot.orbit.tPitch = 0.08;
    pilot.focusAim(true);
    if (w.sw) SWH.send("swgun", { s: w.sw.s, g: i });
    else if (w.inst && w.inst.owner) BL.keepLink.send("gun", { o: w.inst.owner, k: shipClass(w), g: i });
    const out = cannonLeave();
    out.textContent = "Leave cannon"; out.hidden = false;
    hud.hint(COARSE ? "Look to aim the gun. Tap the water to fire. LEAVE to step off." : "Mouse: aim the gun · Click: fire · Space or X: leave", 6000);
    return true;
  };
  const leaveShipGun = () => {
    const s = scene, G = s && s.gunner;
    if (!G) return false;
    const st = s.gunSeat, cave = st.sitter;
    st.lockMovement = false;
    s.gunner = null; s.aimGun = null;
    if (G.w.node.gunsNode) G.w.node.gunsNode.visible = true;
    if (cave && people && !people.standPlayer(cave)) { st.sitter = null; cave.camp.seat = null; }
    if (G.carried && cave && cave.weapon.aiming) pilot.modeAction("mode-toggle");
    if (cave && people) people.poseWeapon(cave);
    cannonLeave().hidden = true;
    if (G.w.sw) SWH.send("swgun", { off: 1 });
    else if (G.w.inst && G.w.inst.owner) BL.keepLink.send("gun", { off: 1 });
    return true;
  };
  const fireShipGun = (s) => {
    const G = s.gunner;
    if (!G || leaving || G.gun.wait > 0) return;
    if (!G.aimed) { hud.hint("Look out over this gun's side to bring it to bear", 2000); return; }
    fireGun(s, G.w, G.gun);
  };
  // The manned gun for the frame: its gunner kept at it as she moves, let go if she is gone or another mans it, and
  // laid where the view looks.
  const gunnerUpdate = (s, dt) => {
    const G = s.gunner, cave = people && people.player;
    if (!G) return;
    const w = G.w, S = w.sail, g = w.at, st = s.gunSeat;
    if (!cave || !gunShip(w) || S.sink >= 0 || st.sitter !== cave || s.sail) { leaveShipGun(); return; }
    const by = gunTaken(w, G.i);
    if (by && by !== meId() && performance.now() - G.at > 600) { leaveShipGun(); hud.toast("Someone else mans that gun."); return; }
    // Her guns out of sight while this visitor mans one, so none stands in their view.
    if (w.node.gunsNode) w.node.gunsNode.visible = false;
    gunStand(w, G.gun, GUNNER_AT);
    st.x = GUNNER_AT.x; st.y = GUNNER_AT.y; st.z = GUNNER_AT.z; st.ry = GUNNER_AT.ry; st.floor = GUNNER_AT.y;
    const p = cave.root.position;
    p.x = st.x; p.z = st.z;
    p.y = st.y + gunnerHip(cave);
    cave.root.rotation.y = st.ry;
    const fx0 = camera.target.x - camera.position.x, fy0 = camera.target.y - camera.position.y, fz0 = camera.target.z - camera.position.z, flat = Math.hypot(fx0, fz0);
    if (flat < 1e-4) return;
    const side = G.gun.c > 0 ? 1 : -1;
    let rel = Math.atan2(fx0, fz0) - g.yaw - side * Math.PI / 2;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    G.aimed = Math.abs(rel) < Math.PI / 2;
    const yaw = g.yaw + side * Math.PI / 2 + clamp(rel, -SHIP_GUN.train, SHIP_GUN.train), lift = clamp(Math.atan2(fy0, flat) + GUN.over, GUN.elev[0], GUN.elev[1]);
    const reach = Math.max(8, GUN.speed * GUN.speed * Math.sin(2 * Math.max(0.03, lift)) / GUN.gravity);
    S.tx = GUNNER_AT.x + Math.sin(yaw) * reach; S.tz = GUNNER_AT.z + Math.cos(yaw) * reach;
    if (G.aimed && !leaving) { AIM_GUN.ship = w; AIM_GUN.gun = G.gun; AIM_GUN.t = S.from; s.aimGun = AIM_GUN; }
  };
  // Another player's ball (`shot`, a gun of theirs fired): flown here for the look alone, harming nothing.
  const ECHO_FROM = { ship: true };
  const echoShot = (s, m) => {
    const b = s.balls.find((q) => !q.on && q.flash <= 0);
    if (!b) return;
    b.on = true; b.t = 0; b.trail = 0; b.sws = -1; b.from = ECHO_FROM; b.hostile = false; b.mine = false; b.echo = true; b.g = m.g || GUN.gravity;
    loadShot(b, +m.f);
    b.x = m.x; b.y = m.y; b.z = m.z; b.vx = m.vx; b.vy = m.vy; b.vz = m.vz;
    b.node.visible = true;
    // Seen as its gun fired it: the gun that fired it kicks back (on a ship this page shows) and the smoke rings out.
    kickNear(s, b.x, b.z); smokeRing(b.x, b.y, b.z, b.vx, b.vy, b.vz);
    audio.cannon(b.x, b.y, b.z);
    for (let i = 0; i < 6; i++) fx.spawnParticle(FIRE_BITS[i % FIRE_BITS.length], b.x, b.y, b.z, b.vx * 0.12 + (Math.random() - 0.5) * 3, b.vy * 0.12 + (Math.random() - 0.5) * 3, b.vz * 0.12 + (Math.random() - 0.5) * 3, 0.25 + Math.random() * 0.2, 6, 2, -100);
  };
  const tellShot = (b) => { BL.keepLink.send("shot", { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, f: b.fire > 1 ? b.fire : !b.iron, g: b.g }); };
  // A red tower's ball on a ship of the fleet: a point off its hull, and with none left it sinks, whoever is aboard
  // stood on the shipyard's quay.
  const hullHit = (s, w, b) => {
    const S = w.sail;
    if (S.sink >= 0) return;
    audio.hull(b.x, b.y, b.z);
    // Another player's ship: her hull is her owner's page's to say (`shipsSync`); a ShipWars ship's the land's. One on
    // show takes no harm.
    if (S.remote || w.sw || w.at.role === "display") return;
    const was = mendsLeft(w);
    S.hp = Math.max(0, S.hp - shotHarm(b));
    // A ring where it struck, as much mending as it made (`mendKeep` keeps the rings to it).
    hurtAt(w, b.x, b.z, mendsLeft(w) - was);
    if (S.hp > 0.01) return;
    S.hp = 0; S.sink = 0; S.v = S.w = 0; w.boom = 0; w.boomN = 0;
    audio.plunge(w.at.x, L.SEA, w.at.z);
    if (s.sail === w) seaLost();
    washAshore(s, w, !!(w.inst && w.inst.own));
  };
  // A ship gone under: whoever this page drives at her helm, at one of her guns or standing on her deck is back on the
  // last dock they stood on (`toLastDock`; the shipyard's quay if they have stood on none).
  const washAshore = (s, w, own) => {
    const S = w.sail, cave = people && people.player, Q = L.SHIPYARD.quay;
    if (!cave) return;
    const helmed = S.seat.sitter === cave, gunning = !!(s.gunner && s.gunner.w === w), aboard = helmed || gunning || onDeck(w, cave, 0.3);
    if (!aboard) return;
    if (gunning) leaveShipGun();
    if (!s.lastDock) s.lastDock = { x: Q.x1 - 3, y: L.SHIPYARD.y, z: L.WEST.z };
    if (helmed) { S.seat.walkAt.x = s.lastDock.x; S.seat.walkAt.z = s.lastDock.z; S.seat.floor = s.lastDock.y; S.seat.lockMovement = false; people.standPlayer(cave); helmDropped(w); }
    toLastDock(s, cave);
    s.onShip = null;
    hud.toast(own ? "Your ship is sunk! You're back on the dock. Take another from the shipyard." : "The ship is sunk! You're back on the dock.");
  };
  // The raiders (keep-layout.js `SHIPS`' `raider`). One comes out when whoever the towers would fire
  // on (`prey`) is within `wake` of its mooring and hunts them until they are `lose` from it: it closes to `stand`,
  // then turns broadside and runs along beside them, and whenever they lie within `range` and `abeam` of square off one of its sides it
  // fires that side's loaded guns one after another (`ripple` apart, each `cool` s to load) at where they will be,
  // give or take `spread` m at 100 m, on the towers' own flight. By size (`large`, `small`): its `speed`, `accel`
  // and `turn`, the same as the Oogas' own ship of that size (`SAIL`), so neither outsails the other but by full sail.
  // A visitor's ball takes a point off its hull; at none it goes under over `sink` s and is back at its
  // mooring `respawn` s later. Nobody to hunt, it goes home.
  const RAID = { roam: 0.55, wake: 150, lose: 240, near: 34, stand: 95, range: 115, abeam: 0.5, ripple: 0.35, spread: 5, sink: 3.2, respawn: 180,
    // A great raider keeps the pace keep-sea-sim.js gives it, slower than a great longship under a visitor's hand.
    large: { speed: 6.4, accel: 1.7, turn: SAIL.large.turn, cool: 6.5 }, small: { speed: SAIL.small.speed, accel: SAIL.small.accel, turn: SAIL.small.turn, cool: 5 },
    galleon: { speed: SAIL.galleon.speed, accel: SAIL.galleon.accel, turn: SAIL.galleon.turn, cool: 8 } };
  // Where one of BIG BTC's rovers is put out (keep-layout.js `SHIPS`' `rove`): a random place on the open water of its
  // `wander` box, deep enough, clear of everything built and of the castle island's waters, and `ROVE.away` from
  // whoever it would hunt (`p`, null before the visit has anyone), set as its home.
  const ROVE = { tries: 60, away: 220, deep: 6, outpost: 280, step: 18 };
  // Whether a rover sails straight from (ax, az) to (bx, bz) in open water all the way, so it never makes for a point
  // across an island or past Outpost Island's guns; and whether (x, z) is out of the Oogas' Outpost Island's guns' reach.
  const roveOpen = (ax, az, bx, bz) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / ROVE.step);
    for (let i = 1; i <= n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; if (L.heightAt(x, z) > L.SEA - WANDER.deep || !L.hullClear(x, z) || !roveClear(x, z)) return false; }
    return true;
  };
  const roveClear = (x, z) => Math.hypot(x - L.OUTPOST.x, z - L.OUTPOST.z) > ROVE.outpost;
  const roveSpot = (g, p) => {
    const W = g.wander;
    for (let i = 0; i < ROVE.tries; i++) {
      const x = W.x0 + Math.random() * (W.x1 - W.x0), z = W.z0 + Math.random() * (W.z1 - W.z0);
      if (L.wanderOut(x, z) || inCastleWaters(x, z, 30) || !roveClear(x, z) || L.heightAt(x, z) > L.SEA - ROVE.deep || !L.hullClear(x, z) || swShun(x, z, 40) || (p && Math.hypot(x - p.x, z - p.z) < ROVE.away)) continue;
      // Nor anywhere near another ship (`KEEP_OFF`'s buffer, twice over), so none is put out on top of another.
      if (scene && scene.ships.some((o) => o.at !== g && Math.abs(o.at.z) < 2000 && Math.hypot(o.at.x - x, o.at.z - z) < 2 * ((g.bow + o.at.bow) * KEEP_OFF.length + KEEP_OFF.margin))) continue;
      g.home.x = x; g.home.z = z; g.home.yaw = Math.random() * Math.PI * 2;
      return true;
    }
    return false;
  };
  // Cannon Basics (`QUESTS`' `cannon`): the visitor reaching the gallery of one of Outpost Island's towers starts it.
  // Its raiders (keep-layout.js `SHIPS`' `quest: "cannon"`) come in waves (their `wave`: three, one at a time), the
  // next `gap` s after the last of a wave is sunk, each put out at sea `spawn` m from the tower along the way its
  // gallery looks (a wave's two, were there two, `apart` across it), at `pace` of their usual speed. They never close on the tower: each comes in slantwise, turning
  // broadside on as it nears `stand`, keeping within `cone` of the gallery's way out, and fires each side as it bears within `range` (`abeam` of square), sailing on
  // all the while, and sheers off again if it comes nearer, turning the other way whenever the shore holds it. The
  // other towers hold their fire on them (`defendUpdate`). The tower takes `hp` of their balls: the last brings it
  // down, the quest goes back to its first step and the visitor is set down before Old Gunnar's counter. Out of the gallery for `away`
  // s, or the yard left, and the try is called off. While the quest wants the rowboat, taking one puts the two
  // escorts out beside it at once (`escortSnap`), and once it is done they are put back at their stations.
  const TOWER_QUEST = { pace: 0.55, hp: 12, spawn: 240, gap: 6, away: 4, apart: 50, stand: 85, range: 120, abeam: 0.7, cone: 0.55 };
  const CANNON_AT = { x: 0, z: 0, y: 0, yaw: 0, v: 0, on: true };
  const cannonTick = (s, dt) => {
    const cave = people && people.player, at = quests.stage("cannon");
    if (!cave || leaving) return;
    escortSnap(s, cave, at);
    const p = cave.root.position, here = L.galleryAt(p.x, p.z, p.y - cave.baseY);
    if (!s.cannon) {
      // A battle left over from a visit that ended mid-way starts over.
      if (at === "battle") quests.set("cannon", "tower");
      if (quests.stage("cannon") !== "tower" || !here || !here.outpost || !quests.advance("cannon", "battle")) return;
      s.cannon = { g: here, wave: 0, waves: 1 + Math.max(...s.cannonShips.map((w) => w.at.wave)), left: 0, hp: TOWER_QUEST.hp, next: 3, away: 0, live: false, ships: s.cannonShips };
      banner("Defend the tower", "Cannon Basics");
      if (audio) audio.quest();
      hud.toast(`Raiders are coming for this tower! Man the cannon: ${COARSE ? "tap CANNON" : "press Space Bar"} beside it.`);
      return;
    }
    const Q = s.cannon;
    if (here === Q.g || (s.manned && s.manned.t === Q.g)) Q.away = 0;
    else if ((Q.away += dt) > TOWER_QUEST.away) { s.cannon = null; quests.set("cannon", "tower"); hud.toast("You left the tower, and the raiders turn back. Climb an Outpost tower to try again."); return; }
    if (!Q.live && Q.next > 0 && (Q.next -= dt) <= 0) cannonSpawn(s);
  };
  // The escorts with the rowboat only while it is out on the water: once it is `start` from every dock they are put
  // out beside it at once (`L.dockDist`), and once it comes within `stop` of one they are put back at their stations.
  // A row set out from Castle Island's waters (`inCastleWaters`) puts none out: they sail in from their stations off
  // Portal Island and home again, as they always did; but while Cannon Basics wants them (its `tower` and `battle`
  // steps) both are put out beside the boat wherever it set out from, since sailing in from Portal Island they could
  // never catch it on its way north to Outpost Island. Each takes the first clear place abreast of the boat, further
  // out each try, then astern of it; with none clear it is put out level with the boat anyway.
  const ESCORT_DOCK = { start: 20, stop: 10 };
  const escortSnap = (s, cave, at) => {
    const f = s.ferry, rowing = f.state === "paddling" && f.seat.sitter === cave, wants = at === "tower" || at === "battle";
    const d = rowing ? L.dockDist(f.x, f.z) : 0, on = rowing && (s.escorting ? d > ESCORT_DOCK.stop : d >= ESCORT_DOCK.start);
    if (on && !s.escorting) {
      s.escorting = true;
      // Set out from Castle Island's waters, they sail in from their stations off Portal Island rather than appear.
      s.escortSailed = !wants && inCastleWaters(f.x, f.z);
      if (s.escortSailed) { if (wants) hud.toast("Old Gunnar's escorts are on their way from Portal Island. They'll fire on any raider that comes for you."); return; }
      const hx = Math.sin(f.yaw), hz = Math.cos(f.yaw), px = hz, pz = -hx;
      s.escorts.forEach((w, i) => {
        const g = w.at;
        // One a player sailed off and left somewhere comes back to its duty for the quest.
        if (wants && w.sail && w.sail.away && !w.sail.seat.sitter && !w.sail.remote) w.sail.away = false;
        if (w.sail && (w.sail.away || w.sail.seat.sitter)) return;
        if (Math.hypot(g.x - f.x, g.z - f.z) < 60) return;
        const side = (i ? -1 : 1);
        let placed = false;
        for (const ahead of [1, 0, -1.5, -3]) {
          for (const k of [1, 1.4, 1.9, 2.5, 3.2]) {
            const x = f.x + hx * L.SHIP.ahead * ahead + px * side * L.SHIP.side * k, z = f.z + hz * L.SHIP.ahead * ahead + pz * side * L.SHIP.side * k;
            if (shipFoul(w, x, z, f.yaw, s) > 0) continue;
            g.x = x; g.z = z; g.yaw = f.yaw; w.vx = w.vz = 0; w.ttx = x; w.ttz = z; w.slot = side; placed = true;
            break;
          }
          if (placed) break;
        }
        if (!placed && wants) { const x = f.x + px * side * L.SHIP.side * 2, z = f.z + pz * side * L.SHIP.side * 2; g.x = x; g.z = z; g.yaw = f.yaw; w.vx = w.vz = 0; w.ttx = x; w.ttz = z; w.slot = side; }
      });
      if (wants) hud.toast("Old Gunnar's escorts are with you. They'll fire on any raider that comes for you.");
    } else if (!on && s.escorting) {
      s.escorting = false;
      // Those that sailed in sail home again (`shipUpdate`, once nobody rows).
      if (s.escortSailed) { s.escortSailed = false; return; }
      for (const w of s.escorts) { if (w.sail && (w.sail.away || w.sail.seat.sitter)) continue; const g = w.at; g.x = g.home.x; g.z = g.home.z; g.yaw = g.home.yaw; w.vx = w.vz = 0; w.ttx = g.x; w.ttz = g.z; }
    }
  };
  // The next wave out at sea off the tower, turned toward it, whole.
  const cannonSpawn = (s) => {
    const Q = s.cannon, wave = Q.ships.filter((w) => w.at.wave === Q.wave), sn = Math.sin(Q.g.yaw), cs = Math.cos(Q.g.yaw);
    wave.forEach((w, k) => {
      const g = w.at, R = w.raid, off = (k - (wave.length - 1) / 2) * TOWER_QUEST.apart;
      let d = TOWER_QUEST.spawn, x = 0, z = 0;
      for (; d > 80; d -= 10) { x = Q.g.x + sn * d + cs * off; z = Q.g.z + cs * d - sn * off; if (L.navigable(x, z)) break; }
      g.x = x; g.z = z; g.yaw = Math.atan2(Q.g.x - x, Q.g.z - z);
      R.sink = -1; R.hp = g.hull; R.v = 0; R.rip = -1; R.hunting = true; R.side = wave.length > 1 ? (k ? -1 : 1) : Math.random() < 0.5 ? -1 : 1; R.stuck = 0;
      for (const gun of R.guns) gun.wait = 0;
    });
    Q.live = true; Q.left = wave.length;
    hud.toast(wave.length > 1 ? `Wave ${Q.wave + 1} of ${Q.waves}: ${wave.length} raiders are coming!` : `Wave ${Q.wave + 1} of ${Q.waves}: a raider is coming!`);
  };
  const cannonSunk = (s) => {
    const Q = s && s.cannon;
    if (!Q) return;
    if (--Q.left > 0) { hud.toast("A raider is sunk! One more in this wave."); return; }
    Q.live = false; Q.wave++;
    if (Q.wave < Q.waves) { Q.next = TOWER_QUEST.gap; hud.toast(`Wave ${Q.wave} of ${Q.waves} sunk! More are coming.`); return; }
    s.cannon = null;
    if (quests.advance("cannon", "report")) { banner("Quest updated", "Every raider sunk"); if (audio) audio.quest(); hud.toast("Every raider is sunk! Go back to Old Gunnar in his hall by the bridge."); }
  };
  // A raider's ball on the held tower; with none left it falls, and the try with it.
  const cannonHit = (s, b) => {
    const Q = s.cannon;
    if (--Q.hp > 0) { hud.toast(Q.hp <= 3 ? "The tower can't take much more!" : "Your tower is hit!"); return; }
    BOMB_AT.x = Q.g.x; BOMB_AT.y = Q.g.floor + 2; BOMB_AT.z = Q.g.z;
    ballBlast(BOMB_AT, 1.8);
    s.cannon = null;
    quests.set("cannon", "tower");
    leaveCannon();
    const cave = people && people.player, S = L.STALL;
    if (cave) {
      const { x, z } = S.stand, p = cave.root.position;
      Object.assign(p, { x, y: cave.baseY + L.supportAt(x, z, S.y + 2), z });
      cave.root.rotation.y = Math.PI / 2; cave.hop = 0; cave.hopV = 0;
      s.safe.x = p.x; s.safe.y = p.y - cave.baseY; s.safe.z = p.z; s.wet = 0;
    }
    banner("Quest failed", "The tower fell");
    hud.toast("Old Gunnar's escorts hauled you back to the shipyard. Row to Outpost and climb a tower to try again.");
  };
  // Siege of Outpost (`QUESTS`' `outpost`, Old Gunnar's second): the visitor coming within `start` of Outpost Island
  // starts it. BIG BTC's longships (keep-layout.js `SHIPS`' `quest: "outpost"`, small and great, no galleon) come in
  // waves (their `wave`), the next `gap` s after the last of a wave is sunk, each put out `spawn` m off the island,
  // spread round it. Each goes for the nearest of its eight towers still standing, closing to `stand` and running
  // broadside along past it at `pace` of its speed, firing within `range`; but for the visitor, afloat within `engage`
  // of it, as any raider does. A tower takes `hp` of their balls and then burns, its cannon wrecked. Every raider sunk
  // and it is won; every tower down and it is lost, and it starts over `retry` s later (the visitor told so first) if
  // they are still near, else on the next approach. Gone `away` m from the island for `leave` s, or the yard left,
  // and it is called off.
  // They fire from range: none comes within `keep` of the island's middle (a tower's spire stands about 84 m out),
  // standing `stand` off the tower it shells with its guns reaching `range`, and holding that ring while it fires on
  // the visitor too. A fallen tower's spire burns (`siegeFires`) until the siege is over, won or lost.
  const SIEGE = { start: 260, spawn: 260, gap: 8, hp: 6, engage: 130, keep: 140, stand: 110, range: 130, pace: 0.7, away: 700, leave: 10, smoke: 0.12, retry: 8 };
  const SIEGE_AT = { x: 0, z: 0, y: 0, yaw: 0, v: 0, on: true };
  const siegeDown = (g) => !!(scene && scene.siege && scene.siege.towers.some((T) => T.g === g && T.down));
  const siegeTick = (s, dt) => {
    const cave = people && people.player;
    if (!cave || leaving) return;
    const p = cave.root.position, O = L.OUTPOST, d = Math.hypot(p.x - O.x, p.z - O.z);
    if (!s.siege) {
      // A battle left over from a visit that ended mid-way starts over.
      if (quests.stage("outpost") === "battle") quests.set("outpost", "sail");
      // Lost, it waits a few seconds so the visitor reads that it was, then starts over.
      if (s.siegeRetry > 0 && (s.siegeRetry -= dt) > 0) return;
      if (quests.stage("outpost") !== "sail" || d > SIEGE.start || !quests.advance("outpost", "battle")) return;
      const towers = L.GALLERIES.filter((g) => g.outpost).map((g) => ({ g, hp: SIEGE.hp, down: false }));
      s.siege = { wave: 0, waves: 1 + Math.max(...s.siegeShips.map((w) => w.at.wave)), left: 0, next: 3, live: false, away: 0, towers, standing: towers.length, ships: s.siegeShips };
      banner(s.siegeRetry < 0 ? "Siege restarted" : "Defend the outpost", "Siege of Outpost");
      if (audio) audio.quest();
      hud.toast(s.siegeRetry < 0 ? "The siege starts over: every tower stands again, and BIG BTC's longships are coming back!" : "BIG BTC's longships are coming for Outpost Island! Sink them before every tower falls.");
      s.siegeRetry = 0;
      return;
    }
    const Q = s.siege;
    if (d < SIEGE.away) Q.away = 0;
    else if ((Q.away += dt) > SIEGE.leave) { s.siege = null; quests.set("outpost", "sail"); hud.toast("You left Outpost Island, and BIG BTC's longships turn back. Sail back to try again."); return; }
    if (!Q.live && Q.next > 0 && (Q.next -= dt) <= 0) siegeSpawn(s);
  };
  // Each of Outpost's towers' spire fires: flames up the spire's slate from its eaves to its tip, a glow and black
  // smoke off it, shown while the siege has that tower down; out again, and the tower as it was, once the siege is
  // over however it ends.
  const SPIRE_FLAMES = [[0.08, 0, 0.92, 1.25], [0.08, 2.1, 0.92, 1.25], [0.08, 4.2, 0.92, 1.25], [0.38, 1, 0.62, 1.05], [0.38, 3.1, 0.62, 1.05], [0.38, 5.2, 0.62, 1.05], [0.66, 0.4, 0.34, 0.85], [0.66, 3.5, 0.34, 0.85], [0.9, 0, 0.05, 0.7]];
  const SPIRE_TALL = 11.7, SPIRE_FIRE = 3.1;
  const buildSiegeFires = (s) => {
    const blaze = BL.blaze.smooth();
    s.siegeT = 0;
    s.siegeFires = L.GALLERIES.filter((g) => g.outpost).map((g, i) => {
      const base = g.floor + L.GALLERY.height + L.GALLERY.ceil;
      const flames = SPIRE_FLAMES.map(([up, a, out, k], j) => {
        const n = createNode({ geometry: blaze, position: { x: g.x + Math.sin(a + i) * g.r * out, y: base + SPIRE_TALL * up, z: g.z + Math.cos(a + i) * g.r * out }, visible: false, sightHidden: true });
        addChild(root, n);
        return { n, base: SPIRE_FIRE * k, phase: i * 2.3 + j * 1.7 };
      });
      const light = lamp(s.lamps, g.x, base + SPIRE_TALL * 0.4, g.z, 26, FIRE_TINT);
      light.want = light.level = 0;
      return { g, flames, light, base, on: false, smoke: 0 };
    });
  };
  const siegeFires = (s, dt) => {
    const Q = s.siege, time = s.siegeT += dt;
    for (let i = 0; i < s.siegeFires.length; i++) {
      const F = s.siegeFires[i], on = !!Q && Q.towers.some((T) => T.g === F.g && T.down);
      if (on !== F.on) {
        F.on = on;
        for (const f of F.flames) f.n.visible = on;
        F.light.want = F.light.level = on ? 1 : 0;
      }
      if (!on) continue;
      for (const f of F.flames) { const z = f.base * (1 + BL.blaze.flare(time, f.phase)); f.n.scale.x = f.n.scale.z = z; f.n.scale.y = z * (1.1 + Math.sin(time * 6 + f.phase) * 0.08); f.n.glow = 1; }
      if ((F.smoke -= dt) > 0) continue;
      F.smoke = SIEGE.smoke;
      const g = F.g, a = Math.random() * Math.PI * 2, up = Math.random(), r = g.r * (1 - up) * 0.8;
      const p = fx.spawnParticle(SMOKE_BITS[(Math.random() * SMOKE_BITS.length) | 0], g.x + Math.cos(a) * r, F.base + SPIRE_TALL * up + 1, g.z + Math.sin(a) * r, (Math.random() - 0.5) * 1.2, 2.4 + Math.random() * 2, (Math.random() - 0.5) * 1.2, 3 + Math.random() * 1.5, 2, -0.8, -100);
      if (p) p.smoke = true;
      fx.spawnParticle(FIRE_BITS[(Math.random() * FIRE_BITS.length) | 0], g.x + Math.cos(a) * r * 0.8, F.base + SPIRE_TALL * up, g.z + Math.sin(a) * r * 0.8, (Math.random() - 0.5) * 1.5, 3 + Math.random() * 3, (Math.random() - 0.5) * 1.5, 0.7 + Math.random() * 0.5, 4, -2, -100);
    }
  };
  // The next wave out at sea round the island, spread across the side the first comes from, each turned toward it.
  const siegeSpawn = (s) => {
    const Q = s.siege, O = L.OUTPOST, wave = Q.ships.filter((w) => w.at.wave === Q.wave), base = Math.random() * Math.PI * 2;
    wave.forEach((w, k) => {
      const g = w.at, R = w.raid, a = base + (k - (wave.length - 1) / 2) * 0.55;
      let d = SIEGE.spawn, x = 0, z = 0;
      for (; d > 90; d -= 10) { x = O.x + Math.sin(a) * d; z = O.z + Math.cos(a) * d; if (L.navigable(x, z)) break; }
      g.x = x; g.z = z; g.yaw = Math.atan2(O.x - x, O.z - z);
      R.sink = -1; R.hp = g.hull; R.v = 0; R.rip = -1; R.hunting = true; R.side = k % 2 ? -1 : 1; R.stuck = 0; R.mine = false;
      for (const gun of R.guns) gun.wait = 0;
    });
    Q.live = true; Q.left = wave.length;
    hud.toast(`Wave ${Q.wave + 1} of ${Q.waves}: ${wave.length} of BIG BTC's longships are coming for Outpost!`);
  };
  const siegeSunk = (s) => {
    const Q = s && s.siege;
    if (!Q) return;
    if (--Q.left > 0) { hud.toast(`A BIG BTC longship is sunk! ${Q.left} more in this wave.`); return; }
    Q.live = false; Q.wave++;
    if (Q.wave < Q.waves) { Q.next = SIEGE.gap; hud.toast(`Wave ${Q.wave} of ${Q.waves} sunk! More are coming.`); return; }
    s.siege = null;
    if (quests.advance("outpost", "report")) { banner("Quest updated", "Outpost Island held"); if (audio) audio.quest(); hud.toast("Outpost Island held! Go back to Old Gunnar in his hall by the bridge."); }
  };
  // BIG BTC's ball on a standing tower of Outpost's: a hit off it, and with none left it falls, and with every one down
  // the siege is lost.
  const siegeHit = (s, b) => {
    const Q = s.siege, T = Q.towers.find((q) => !q.down && Math.hypot(b.x - q.g.x, b.z - q.g.z) < q.g.r + 1.5 && b.y > q.g.ground - 1 && b.y < q.g.floor + L.GALLERY.height + 4);
    if (!T) return;
    if (--T.hp > 0) { if (T.hp <= 2) hud.toast("An Outpost tower can't take much more!"); return; }
    T.down = true;
    Q.standing--;
    BOMB_AT.x = T.g.x; BOMB_AT.y = T.g.floor + 2; BOMB_AT.z = T.g.z;
    ballBlast(BOMB_AT, 1.8);
    if (s.manned && s.manned.t === T.g) leaveCannon();
    if (Q.standing > 0) { hud.toast(`An Outpost tower is down! ${Q.standing} of ${Q.towers.length} still stand.`); return; }
    s.siege = null;
    s.siegeRetry = SIEGE.retry;
    quests.set("outpost", "sail");
    banner("Quest failed", "Outpost has fallen");
    hud.toast(`Every tower on Outpost Island has fallen. You failed: the siege restarts in ${SIEGE.retry} seconds.`);
  };
  const raidFire = (s, w, gun, T) => {
    const b = s.balls.find((q) => !q.on && q.flash <= 0);
    if (!b) return;
    seaEngaged(w, false);
    const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), gx = g.x + sn * gun.a + cs * gun.c, gz = g.z + cs * gun.a - sn * gun.c, gy = w.node.position.y + gun.y;
    // Where they will be when the ball lands, thrown off a little.
    const d0 = Math.hypot(T.x - gx, T.z - gz), lift0 = towerLift(d0, T.y - gy, SHIP_SHOT, GUN.gravity), time = Number.isNaN(lift0) ? 0 : d0 / (SHIP_SHOT * Math.cos(lift0));
    const a = Math.random() * Math.PI * 2, m = Math.sqrt(Math.random()) * RAID.spread * d0 / 100;
    const tx = T.x + Math.sin(T.yaw) * T.v * time + Math.cos(a) * m, tz = T.z + Math.cos(T.yaw) * T.v * time + Math.sin(a) * m, flat = Math.hypot(tx - gx, tz - gz), lift = towerLift(Math.max(4, flat), T.y + 0.4 - gy, SHIP_SHOT, GUN.gravity);
    if (Number.isNaN(lift)) return;
    const dx = (tx - gx) / (flat || 1), dz = (tz - gz) / (flat || 1), ce = Math.cos(lift), se = Math.sin(lift), out = KM.CANNON.muzzle * gun.size;
    b.on = true; b.t = 0; b.trail = 0; b.sws = -1; b.from = w.raid.from; b.hostile = true; b.mine = false; b.g = GUN.gravity;
    loadShot(b, PROG.enemyFires(shipClass(w)));
    b.x = gx + dx * ce * out; b.y = gy + se * out; b.z = gz + dz * ce * out; b.vx = dx * ce * SHIP_SHOT; b.vy = se * SHIP_SHOT; b.vz = dz * ce * SHIP_SHOT;
    b.node.visible = true;
    gun.wait = w.raid.C.cool;
    kickGun(w, w.raid.guns.indexOf(gun)); smokeRing(b.x, b.y, b.z, b.vx, b.vy, b.vz, gun.size);
    audio.cannon(b.x, b.y, b.z);
    for (let i = 0; i < 8; i++) fx.spawnParticle(FIRE_BITS[i % FIRE_BITS.length], b.x, b.y, b.z, b.vx * 0.12 + (Math.random() - 0.5) * 3, b.vy * 0.12 + (Math.random() - 0.5) * 3, b.vz * 0.12 + (Math.random() - 0.5) * 3, 0.25 + Math.random() * 0.2, 6, 2, -100);
  };
  // The rowboat's escorts in its defence (`shipUpdate`): each raider that has the rowboat for its mark (hunting it
  // while it is rowed and no ship of ours is sailed) draws them off their places to lie `stand` off its side toward the
  // boat, a ship's length apart, and fire on it each gun on the side it lies off in turn within `range`, a gun loading
  // `cool` s, the Oogas' own ball (never hostile, so it harms nobody of ours).
  const DEFEND_ESCORT = { range: 90, stand: 24, apart: 14, cool: 5, ripple: 0.35 };
  /** The raider attacking the rowboat nearest (x, z), or null. */
  const attackerNear = (s, x, z) => {
    let best = null, bd = Infinity;
    for (let i = 0; i < s.raiders.length; i++) {
      const r = s.raiders[i], R = r.raid;
      if (R.sink >= 0 || !R.hunting) continue;
      const d = Math.hypot(r.at.x - x, r.at.z - z);
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  };
  const ESCORT_FROM = { ship: true };
  /** An escort `w`'s guns on the side the raider `m` lies off, fired one after another when loaded and in range. */
  const escortGuns = (s, w, m, dt) => {
    const g = w.at;
    if (!w.eguns) w.eguns = g.guns.map(([a, c, y, size]) => ({ a, c, y, size, side: c > 0 ? 1 : -1, wait: Math.random() * DEFEND_ESCORT.cool }));
    for (let i = 0; i < w.eguns.length; i++) if (w.eguns[i].wait > 0) w.eguns[i].wait = Math.max(0, w.eguns[i].wait - dt);
    if (!m) return;
    const sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), dx = m.at.x - g.x, dz = m.at.z - g.z, d = Math.hypot(dx, dz);
    if (d > DEFEND_ESCORT.range) return;
    const side = dx * cs - dz * sn > 0 ? 1 : -1;
    if ((w.eripT = (w.eripT || 0) - dt) > 0) return;
    const T = TOWER_AT2;
    T.x = m.at.x; T.z = m.at.z; T.yaw = m.at.yaw; T.v = m.raid.v; T.y = L.SEA + 1.2;
    for (let i = 0; i < w.eguns.length; i++) {
      const gun = w.eguns[i];
      if (gun.side !== side || gun.wait > 0) continue;
      escortFire(s, w, gun, T);
      w.eripT = DEFEND_ESCORT.ripple;
      return;
    }
  };
  const TOWER_AT2 = { x: 0, y: 0, z: 0, yaw: 0, v: 0 };
  const escortFire = (s, w, gun, T) => {
    const b = s.balls.find((q) => !q.on && q.flash <= 0);
    if (!b) return;
    const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), gx = g.x + sn * gun.a + cs * gun.c, gz = g.z + cs * gun.a - sn * gun.c, gy = w.node.position.y + gun.y;
    const d0 = Math.hypot(T.x - gx, T.z - gz), lift0 = towerLift(d0, T.y - gy, SHIP_SHOT, GUN.gravity), time = Number.isNaN(lift0) ? 0 : d0 / (SHIP_SHOT * Math.cos(lift0));
    const a = Math.random() * Math.PI * 2, m = Math.sqrt(Math.random()) * RAID.spread * d0 / 100;
    const tx = T.x + Math.sin(T.yaw) * T.v * time + Math.cos(a) * m, tz = T.z + Math.cos(T.yaw) * T.v * time + Math.sin(a) * m, flat = Math.hypot(tx - gx, tz - gz), lift = towerLift(Math.max(4, flat), T.y - gy, SHIP_SHOT, GUN.gravity);
    if (Number.isNaN(lift)) return;
    const dx = (tx - gx) / (flat || 1), dz = (tz - gz) / (flat || 1), ce = Math.cos(lift), se = Math.sin(lift), out = KM.CANNON.muzzle * gun.size;
    b.on = true; b.t = 0; b.trail = 0; b.sws = -1; b.from = ESCORT_FROM; b.hostile = false; b.mine = false; b.g = GUN.gravity;
    loadShot(b, false);
    b.x = gx + dx * ce * out; b.y = gy + se * out; b.z = gz + dz * ce * out; b.vx = dx * ce * SHIP_SHOT; b.vy = se * SHIP_SHOT; b.vz = dz * ce * SHIP_SHOT;
    b.node.visible = true;
    gun.wait = DEFEND_ESCORT.cool;
    kickGun(w, w.eguns.indexOf(gun)); smokeRing(b.x, b.y, b.z, b.vx, b.vy, b.vz, gun.size);
    audio.cannon(b.x, b.y, b.z);
    for (let i = 0; i < 8; i++) fx.spawnParticle(FIRE_BITS[i % FIRE_BITS.length], b.x, b.y, b.z, b.vx * 0.12 + (Math.random() - 0.5) * 3, b.vy * 0.12 + (Math.random() - 0.5) * 3, b.vz * 0.12 + (Math.random() - 0.5) * 3, 0.25 + Math.random() * 0.2, 6, 2, -100);
  };
  // A wandering raider's next point: somewhere in its box of water deep enough for it, clear of everything built, and
  // never between the portal's islet and the castle island; given up for another after `WANDER.give` s.
  const WANDER = { tries: 24, deep: 4, give: 75, clear: 40, roveTries: 60 };
  const wanderTo = (g, R) => {
    const W = g.wander;
    R.goalFor = WANDER.give;
    for (let i = 0, n = g.rove ? WANDER.roveTries : WANDER.tries; i < n; i++) {
      const x = W.x0 + Math.random() * (W.x1 - W.x0), z = W.z0 + Math.random() * (W.z1 - W.z0);
      if (L.wanderOut(x, z) || L.heightAt(x, z) > L.SEA - WANDER.deep || !L.hullClear(x, z) || Math.hypot(x - g.x, z - g.z) < WANDER.clear || swShun(x, z, 40)) continue;
      // A rover makes only for open water it can sail to straight, out of the castle's waters and Outpost's guns.
      if (g.rove && (inCastleWaters(x, z, 30) || !roveClear(x, z) || !roveOpen(g.x, g.z, x, z))) continue;
      R.goal = [x, z]; return;
    }
    R.goal = g.rove ? [g.x, g.z] : [g.roam[0][0], g.roam[0][1]];
    if (g.rove) R.goalFor = 6;
  };
  // How far apart BIG BTC's and the raiders' ships keep: within `length` times both ships' lengths and `margin` m of
  // another, its heading pushed away (`push` at their nearest) and, one ahead, its speed eased (`slow`); within
  // `locked` of both lengths, shouldered straight apart at `part` m/s.
  const KEEP_OFF = { length: 1.1, margin: 14, push: 4, slow: 0.7, locked: 0.75, part: 4 };
  // The land's raiders as the Keep object runs them (src/js/keep-sea-sim.js, worker/src/games/keep.js), so every
  // player sees the same: while `BL.keepLink.sea` has rows, each raider of no quest (`w.share`, its index there) is
  // eased to where the object says she is (`followRaid`), her hull, hunting and sinking its; each broadside the object
  // fires is flown here as its ball (`seaEvent`'s `fire`), landing on this page's own boat or ship as any raider's
  // does; a hit this page lands on one goes to the object (`raidDamage`), and her sinking (`sink`) credits the player
  // it names, if this one. With no rows (signed out, the object out of reach) each page runs its own, as before.
  const FOLLOW_SEA = { ease: 5, far: 40 };
  const seaSunkLook = (w) => { const R = w.raid; R.hp = 0; R.sink = 0; R.v = 0; R.rip = -1; w.boom = 0; w.boomN = 0; audio.plunge(w.at.x, L.SEA, w.at.z); };
  const followRaid = (s, w, row, dt) => {
    if (!row) return;
    w.swHeld = false;
    const g = w.at, R = w.raid, [x, z, yaw, v, hp, sink, hunting] = row;
    const k = Math.hypot(x - g.x, z - g.z) > FOLLOW_SEA.far ? 1 : 1 - Math.exp(-FOLLOW_SEA.ease * dt);
    g.x += (x - g.x) * k; g.z += (z - g.z) * k;
    g.yaw += Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw)) * k;
    R.v = v; R.hunting = !!hunting;
    if (sink >= 0 && R.sink < 0) seaSunkLook(w);
    if (sink < 0) R.hp = hp;
    R.sink = sink;
  };
  const seaEvent = (e) => {
    const s = scene;
    if (!s || !s.shared) return;
    const w = s.shared[e[2]];
    if (!w) return;
    if (e[1] === "fire") {
      const b = s.balls.find((q) => !q.on && q.flash <= 0);
      if (!b) return;
      const T = prey(s);
      if (T.on && Math.hypot(T.x - w.at.x, T.z - w.at.z) < RAID.lose) seaEngaged(w, false);
      b.on = true; b.t = 0; b.trail = 0; b.sws = -1; b.from = w.raid.from; b.hostile = true; b.mine = false; b.g = GUN.gravity;
      loadShot(b, e[9] === 1);
      b.x = e[3]; b.y = e[4]; b.z = e[5]; b.vx = e[6]; b.vy = e[7]; b.vz = e[8];
      b.node.visible = true;
      kickNear(s, b.x, b.z); smokeRing(b.x, b.y, b.z, b.vx, b.vy, b.vz);
      audio.cannon(b.x, b.y, b.z);
      for (let i = 0; i < 8; i++) fx.spawnParticle(FIRE_BITS[i % FIRE_BITS.length], b.x, b.y, b.z, b.vx * 0.12 + (Math.random() - 0.5) * 3, b.vy * 0.12 + (Math.random() - 0.5) * 3, b.vz * 0.12 + (Math.random() - 0.5) * 3, 0.25 + Math.random() * 0.2, 6, 2, -100);
    } else if (e[1] === "sink") {
      if (w.raid.sink < 0) seaSunkLook(w);
      const me = BL.net.state.me && BL.net.state.me.id;
      if (!me || e[3] !== me) return;
      // Ours: the sinking's experience and what quests it counts toward, as on a page alone.
      progress.sink(shipClass(w)); haul.sunk(shipClass(w), !!w.at.bigBtc);
      const paid = sinkPay(w);
      hud.toast(`${sunkLine(w)} +${paid} bananas`);
    }
  };
  // This visitor's own rowboat, told to the land as their ship is (`shareShip`): every `REMOTE_SAIL.every` s while
  // they row it (`helm`, for the raiders to hunt and the others to see), once as it stops or moves otherwise, and every
  // `SHIP_USE` s in any case. Unrowed past `TTL`, it is gone.
  const shareBoat = (s, dt) => {
    rowWait -= dt; rowUse -= dt;
    const f = s.myBoat;
    if (!f || f.state === "gone") return;
    const helm = f.state === "paddling" && f.seat.sitter === avatar;
    if (helm) rowAt = Date.now();
    else if (Date.now() - rowAt > TTL) { retireRow(s); return; }
    const P = rowSent, moved = !P || Math.abs(f.x - P.x) > 0.05 || Math.abs(f.z - P.z) > 0.05 || Math.abs(f.yaw - P.yaw) > 0.01 || f.hits !== P.hits || helm !== P.helm || (f.state === "sinking") !== P.sinking;
    if (rowWait > 0 || !(helm || moved || rowUse <= 0)) return;
    const sinking = f.state === "sinking";
    if (BL.keepLink.send("ship", { k: "row", x: f.x, z: f.z, yaw: f.yaw, v: f.v, hp: Math.max(0, HULL.hits - f.hits), max: HULL.hits, sink: sinking ? f.sink : -1, helm, use: false, sm: smokeLeft(s) })) {
      rowWait = sailEvery(); if (rowUse <= 0) rowUse = SHIP_USE;
      rowSent = { x: f.x, z: f.z, yaw: f.yaw, hits: f.hits, helm, sinking };
    }
  };
  // As keep-sea-sim.js `CALM`: the raiders this page runs sleep once the visitor has been off the water this long, s.
  const CALM = 20;
  const raidStep = (s, w, dt) => {
    const g = w.at, R = w.raid, C = R.C, H = g.home;
    if (w.share !== undefined) { const rows = BL.keepLink.sea; if (rows) { followRaid(s, w, rows[w.share], dt); return; } }
    // ShipWars' arena closing (`sw.shut`): any in it or close by, asleep or not, is off the water, unsunk, until it opens,
    // and then back at home.
    if (sw.shut ? w.swHeld || R.sink < 0 && swShun(g.x, g.z, 0) : w.swHeld) {
      if (!w.swHeld) { w.swHeld = true; g.x = H.x; g.z = 5000; R.v = 0; R.rip = -1; R.hunting = false; }
      else if (!sw.shut) { w.swHeld = false; if (g.rove) roveSpot(g, null); R.goal = null; g.x = H.x; g.z = H.z; g.yaw = H.yaw; R.hp = g.hull; R.leg = 1; }
      return;
    }
    // Nobody afloat (`s.calm`): she lies where she is, asleep, until somebody sails or rows; one going down goes down.
    if (!g.quest && s.calm > CALM && (R.sink < 0 || R.sink > RAID.sink && g.z > 4000)) { R.v = 0; R.rip = -1; R.hunting = false; return; }
    let T = prey(s);
    // Cannon Basics' raiders: on the water only while their own wave is under way, and then for the tower the visitor
    // holds, whoever else is about (`cannonSpawn` puts each out at sea).
    if (g.quest === "cannon") {
      const Q = s.cannon, live = !!Q && Q.live && Q.wave === g.wave;
      if (!live && R.sink < 0) { R.sink = RAID.sink + 1; g.x = H.x; g.z = 5000; R.v = 0; R.rip = -1; R.hunting = false; }
      if (live) { const A = CANNON_AT; A.x = Q.g.x; A.z = Q.g.z; A.y = Q.g.floor + 1.5; A.yaw = 0; A.v = 0; A.on = true; T = A; }
    }
    // Siege of Outpost's longships: on the water only while their own wave is under way, and then after the visitor
    // when they sail within `engage` of one (`prey`), else the nearest of Outpost's towers still standing.
    else if (g.quest === "outpost") {
      const Q = s.siege, live = !!Q && Q.live && Q.wave === g.wave;
      R.siegeTower = null;
      if (!live && R.sink < 0) { R.sink = RAID.sink + 1; g.x = H.x; g.z = 5000; R.v = 0; R.rip = -1; R.hunting = false; }
      if (live && R.sink < 0 && !(T.on && Math.hypot(T.x - g.x, T.z - g.z) < SIEGE.engage)) {
        let best = null, bd = Infinity;
        for (const tw of Q.towers) if (!tw.down) { const d = Math.hypot(tw.g.x - g.x, tw.g.z - g.z); if (d < bd) { bd = d; best = tw; } }
        if (best) { const A = SIEGE_AT; A.x = best.g.x; A.z = best.g.z; A.y = best.g.floor + 1.5; A.yaw = 0; A.v = 0; A.on = true; T = A; R.siegeTower = best; }
      }
    }
    // A quest's raider is on the water only while that quest wants her: gone otherwise, and whole at her station when
    // it does.
    else if (g.quest) {
      const wanted = redWanted() && !world.keepRedSunk.includes(s.redShips.indexOf(w));
      if (!wanted && R.sink < 0) { R.sink = RAID.sink + 1; g.x = H.x; g.z = 5000; R.v = 0; R.rip = -1; R.hunting = false; }
      else if (wanted && R.sink > RAID.sink) { g.x = H.x; g.z = H.z; g.yaw = H.yaw; R.sink = -1; R.hp = g.hull; R.v = 0; R.hunting = false; }
    }
    // Sunk: under, then gone from the water, then back at its mooring.
    if (R.sink >= 0) {
      R.sink += dt;
      if (R.sink > RAID.sink && g.z < 4000) { g.x = H.x; g.z = 5000; }
      if (!g.quest && R.sink > RAID.sink + RAID.respawn && (g.rove || !swShun(H.x, H.z, 0))) { if (g.rove) roveSpot(g, T.on ? T : null); R.goal = null; g.x = H.x; g.z = H.z; g.yaw = H.yaw; R.sink = -1; R.hp = g.hull; R.v = 0; R.hunting = false; R.leg = 1; }
      return;
    }
    for (let i = 0; i < R.guns.length; i++) if (R.guns[i].wait > 0) R.guns[i].wait = Math.max(0, R.guns[i].wait - dt);
    // A roamer comes for whoever sails near where it is now, a moored one for whoever nears its mooring.
    const from = g.roam ? g : H;
    // One the visitor's own gun has hit (`R.avenge`) comes after them wherever they sail, until it is sunk or they leave the water.
    if (!T.on) R.avenge = false;
    R.hunting = g.quest === "cannon" || g.quest === "outpost" && !!s.siege || T.on && (R.avenge || Math.hypot(T.x - from.x, T.z - from.z) < (R.hunting ? RAID.lose : g.wake || RAID.wake));
    const dx = T.x - g.x, dz = T.z - g.z, d = Math.hypot(dx, dz), bearing = Math.atan2(dx, dz);
    let rel = bearing - g.yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    let wantYaw = H.yaw, speed = 0;
    if (R.hunting && g.quest === "cannon") {
      // Standing off the tower: slantwise in, broadside on near `stand`, sheering off nearer than that, the other way
      // round whenever the shore holds it.
      // It keeps within `cone` of the way the gallery looks out, where the tower's cannon can bear on it: past half
      // of that it turns back toward the middle, and outside it altogether it makes straight for the middle line.
      const Q = TOWER_QUEST, G = s.cannon.g, a = L.galleryAngle(G, g.x, g.z), off = d > Q.stand ? Math.PI / 2 * clamp(1 - (d - Q.stand) / 150, 0.35, 1) : Math.PI / 2 + clamp((Q.stand - d) / 30, 0, 0.7);
      if (Math.abs(a) > Q.cone) {
        const mx = G.x + Math.sin(G.yaw) * Q.stand, mz = G.z + Math.cos(G.yaw) * Q.stand;
        wantYaw = Math.atan2(mx - g.x, mz - g.z);
      } else {
        if (Math.abs(a) > Q.cone * 0.5) {
          // The side whose way along takes it back toward the middle.
          const y = bearing - off;
          R.side = Math.abs(L.galleryAngle(G, g.x + Math.sin(y) * 10, g.z + Math.cos(y) * 10)) < Math.abs(a) ? 1 : -1;
          R.stuck = 0;
        }
        wantYaw = bearing - R.side * off;
      }
      speed = C.speed * Q.pace;
    } else if (R.hunting && R.siegeTower) {
      // Closing on the tower, then running broadside along past it, sheering off when nearer than `stand`; the other
      // way round whenever the shore holds it.
      wantYaw = d > SIEGE.stand ? bearing : bearing - R.side * Math.PI / 2 * (d < SIEGE.stand - 25 ? 1.35 : 1);
      speed = C.speed * SIEGE.pace;
    } else if (R.hunting) {
      // Closing, then running along beside them on whichever side they already lie.
      // Within `stand` it turns broadside to bring its guns to bear, and nearer than `near` runs along beside them.
      wantYaw = d > RAID.stand ? bearing : bearing - (rel > 0 ? 1 : -1) * Math.PI / 2; speed = d > RAID.stand ? C.speed : C.speed * (d > RAID.near ? 0.45 : 0.6);
    } else if (g.wander) {
      // Wandering: on to a point picked at random in its water, and another once there, or after a while, as when
      // something stands in its way.
      if (!R.goal || (R.goalFor -= dt) <= 0 || Math.hypot(R.goal[0] - g.x, R.goal[1] - g.z) < 16 || swShun(R.goal[0], R.goal[1], 20)) wanderTo(g, R);
      wantYaw = Math.atan2(R.goal[0] - g.x, R.goal[1] - g.z); speed = C.speed * RAID.roam;
    } else if (g.roam) {
      // Its round, a point at a time, at an easy pace.
      const P = g.roam[R.leg % g.roam.length], pd = Math.hypot(P[0] - g.x, P[1] - g.z);
      if (pd < 16 || swShun(P[0], P[1], 20)) R.leg = (R.leg + 1) % g.roam.length;
      wantYaw = Math.atan2(P[0] - g.x, P[1] - g.z); speed = C.speed * RAID.roam;
    } else {
      const hd = Math.hypot(H.x - g.x, H.z - g.z);
      if (hd > 4) { wantYaw = Math.atan2(H.x - g.x, H.z - g.z); speed = Math.min(C.speed * 0.7, hd * 0.4 + 0.6); }
    }
    // Siege of Outpost's longships hold off the island (`SIEGE.keep`): inside that ring they run round it, and the
    // deeper in the more they turn out from it, so they fire from range whatever they fire on.
    if (g.quest === "outpost" && R.hunting) {
      const O = L.OUTPOST, ox = g.x - O.x, oz = g.z - O.z, dc = Math.hypot(ox, oz);
      if (dc < SIEGE.keep) { wantYaw = Math.atan2(ox, oz) + R.side * Math.PI / 2 * (1 - clamp((SIEGE.keep - dc) / 30, 0, 1)); speed = Math.max(speed, C.speed * SIEGE.pace); }
    }
    // Keeping its distance (`KEEP_OFF`): every other raider on the water within the two ships' lengths and a margin
    // of it pushes its heading away, the harder the nearer, and one dead ahead inside that slows it, so they never
    // close on each other and lock together.
    {
      let px = Math.sin(wantYaw), pz = Math.cos(wantYaw), near = 0;
      for (let i = 0; i < s.raiders.length; i++) {
        const o = s.raiders[i];
        if (o === w || o.raid.sink >= 0 || !o.node.visible) continue;
        const ox = g.x - o.at.x, oz = g.z - o.at.z, d2 = ox * ox + oz * oz, buf = (g.bow + o.at.bow) * KEEP_OFF.length + KEEP_OFF.margin;
        if (d2 >= buf * buf || d2 < 1e-6) continue;
        const dd = Math.sqrt(d2), f = (1 - dd / buf) * KEEP_OFF.push;
        px += ox / dd * f; pz += oz / dd * f;
        // Already locked together: shouldered straight apart, where the water lets it go.
        if (dd < (g.bow + o.at.bow) * KEEP_OFF.locked) {
          const step = KEEP_OFF.part * dt, nx = g.x + ox / dd * step, nz = g.z + oz / dd * step;
          if (L.hullClear(nx, nz) && L.heightAt(nx, nz) < L.SEA - g.keel - 0.4) { g.x = nx; g.z = nz; }
        }
        // One ahead of it: it eases off.
        if ((-ox * Math.sin(g.yaw) - oz * Math.cos(g.yaw)) / dd > 0.5) near = Math.max(near, 1 - dd / buf);
      }
      if (px !== Math.sin(wantYaw) || pz !== Math.cos(wantYaw)) { wantYaw = Math.atan2(px, pz); if (speed === 0) speed = C.speed * 0.4; }
      speed *= 1 - near * KEEP_OFF.slow;
    }
    // Out of ShipWars' closed arena: steered off it, harder the nearer.
    if (sw.shut) {
      const Z = L.SHIPWARS, ox = g.x - Z.arena.x, oz = g.z - Z.arena.z, dd = Math.hypot(ox, oz) || 1, k = clamp((Z.arena.r + Z.clear + 50 - dd) / 50, 0, 2) * 5;
      if (k > 0) { wantYaw = Math.atan2(Math.sin(wantYaw) + ox / dd * k, Math.cos(wantYaw) + oz / dd * k); speed = Math.max(speed, C.speed * 0.6); }
    }
    let gap = wantYaw - g.yaw; gap = Math.atan2(Math.sin(gap), Math.cos(gap));
    const goal = speed * Math.max(0.25, Math.cos(gap));
    R.v += clamp(goal - R.v, -C.accel * dt, C.accel * dt);
    const turn = clamp(gap * 1.5, -C.turn, C.turn) * (0.4 + 0.6 * Math.min(1, Math.abs(R.v) / C.speed));
    const wasX = g.x, wasZ = g.z;
    if (R.v !== 0 || turn !== 0) {
      const ny = g.yaw + turn * dt, nx = g.x + Math.sin(ny) * R.v * dt, nz = g.z + Math.cos(ny) * R.v * dt, was = sailFoul(w, g.x, g.z, g.yaw, s) + 1e-6;
      if (sailFoul(w, nx, nz, ny, s) <= was) { g.x = nx; g.z = nz; g.yaw = ny; }
      else if (sailFoul(w, nx, nz, g.yaw, s) <= was) { g.x = nx; g.z = nz; }
      else if (sailFoul(w, g.x, g.z, ny, s) <= was) { g.yaw = ny; R.v *= Math.max(0, 1 - 3 * dt); }
      else R.v *= Math.max(0, 1 - 3 * dt);
    }
    // Held up against the shore while standing off the tower: it turns the other way round.
    if ((g.quest === "cannon" || R.siegeTower) && R.hunting) { R.stuck = Math.hypot(g.x - wasX, g.z - wasZ) < C.speed * 0.15 * dt ? (R.stuck || 0) + dt : 0; if (R.stuck > 1.5) { R.side = -R.side; R.stuck = 0; } }
    // A broadside from the side they lie off, one gun after another.
    const reach = g.quest === "cannon" ? TOWER_QUEST.range : R.siegeTower ? SIEGE.range : RAID.range, abeam = g.quest === "cannon" ? TOWER_QUEST.abeam : RAID.abeam;
    if (R.rip < 0 && R.hunting && s.screen.t <= 0 && d < reach && Math.abs(Math.abs(rel) - Math.PI / 2) < abeam) {
      const side = rel > 0 ? 1 : -1;
      for (let i = 0; i < R.guns.length; i++) if (R.guns[i].side === side && R.guns[i].wait <= 0) { R.rip = 0; R.ripSide = side; R.ripT = 0; break; }
    }
    if (R.rip >= 0) {
      R.ripT -= dt;
      while (R.ripT <= 0 && R.rip < R.guns.length) {
        const gun = R.guns[R.rip++];
        if (gun.side !== R.ripSide || gun.wait > 0) continue;
        if (R.hunting) raidFire(s, w, gun, T);
        R.ripT += RAID.ripple;
      }
      if (R.rip >= R.guns.length) R.rip = -1;
    }
  };
  // A visitor's ball on a raider: a point off its hull, and with none left it sinks.
  // Only the visitor's own balls (`mine`: a cannon they man, the guns of a ship they sail) make it their fight and their
  // sinking: one sunk by the towers or the escorts alone pays nobody.
  const raidHit = (s, w, b) => { if (w.raid.sink < 0) { audio.hull(b.x, b.y, b.z); if (b.mine) { w.raid.mine = true; seaEngaged(w, true); } raidDamage(w, shotHarm(b)); } };
  // A raider of the visitor's own sinking pays its class's bananas (keep-progress.js `SINK_BANANAS`), flying from
  // where she went down to the stash; how many it paid.
  const sinkPay = (w) => {
    const n = PROG.SINK_BANANAS[shipClass(w)] || 0;
    if (n && scene && scene.foes) scene.foes.pay(w.at.x, L.SEA + 2, w.at.z, n); else if (n) purse.add(n);
    return n;
  };
  // What the visitor is told they sank (a hit short of that is seen and heard, not told), by whose the ship is: BIG BTC's (red sails under its mark, its galleons
  // and longships alike), the Cursed's, Red Sails' quarry, or a black-sailed raider.
  const foeName = (w) => w.at.faction === "cursed" ? "Cursed ship" : w.at.bigBtc ? (w.at.kind === "galleon" ? "BIG BTC galleon" : "BIG BTC longship") : w.at.quest === "sails" ? "red-sailed ship" : "raider";
  const SHIP_TOLD = new Map();
  /** That line, made once a name. */
  const sunkLine = (w) => { const k = foeName(w); let t = SHIP_TOLD.get(k); if (!t) SHIP_TOLD.set(k, t = `The ${k} is sunk!`); return t; };
  // `n` points off a raider's hull, however they are taken; with none left it sinks.
  const raidDamage = (w, n) => {
    const R = w.raid;
    if (R.sink >= 0) return;
    // One the Keep object runs: the hit is its to take, and her sinking (`seaEvent`) says whose it was.
    if (w.share !== undefined && BL.keepLink.sea) { BL.keepLink.send("hit", { r: w.share, n, mine: !!R.mine }); return; }
    R.hp -= n;
    if (R.mine) R.avenge = true;
    if (R.hp > 0.01) return;
    R.hp = 0; R.sink = 0; R.avenge = false; R.v = 0; R.rip = -1; w.boom = 0; w.boomN = 0;
    audio.plunge(w.at.x, L.SEA, w.at.z);
    const mine = R.mine, paid = mine ? sinkPay(w) : 0;
    if (mine) { progress.sink(shipClass(w)); haul.sunk(shipClass(w), !!w.at.bigBtc); }
    R.mine = false;
    if (w.at.quest === "cannon") { cannonSunk(scene); return; }
    if (w.at.quest === "outpost") { siegeSunk(scene); return; }
    // A red-sailed raider: her sinking is what Old Gunnar's quest asks.
    if (w.at.quest === "sails" && scene) {
      if (quests.stage("sails") === "helm") quests.advance("sails", "hunt");
      const i = scene.redShips.indexOf(w);
      if (quests.stage("sails") === "hunt" && !world.keepRedSunk.includes(i)) world.keepRedSunk.push(i);
      const left = scene.redShips.length - world.keepRedSunk.length;
      if (left > 0) { hud.toast(`A red-sailed ship is sunk! ${left} more to go.`); return; }
      if (quests.advance("sails", "report")) { world.keepRedSunk = []; banner("Quest updated", "Red Sails are sunk"); if (audio) audio.quest(); hud.toast("All three red-sailed ships are sunk! Sail back to the shipyard and tell Old Gunnar."); return; }
    }
    hud.toast(paid ? `${sunkLine(w)} +${paid} bananas` : sunkLine(w));
  };
  // A ship's own four, in place of her helmsman's weapons down the left of the screen (`#keep-ship`, keys 1 to 4),
  // each working `time` s (0: at once) and then not to be had again for `cool` s, counted down on its button:
  // full sail (`gain` times her speed, gathered `haste` times as fast); a quick repair (`part` of her hull back at
  // once, never past whole); a smoke screen (`puffs` plumes of black smoke laid `wide` either way across the line to
  // the nearest enemy, a raider before a red tower, `off` of the way to it and no nearer than `near` nor further than
  // `far`, each swelling from `size[0]` to `size[1]` m; while it hangs neither the raiders nor the towers fire); and
  // ramming (full ahead at `gain` times her speed, her helm stiff, until her bow comes within `touch` of a raider's
  // hull, which takes `part` of its hull off it and rolls it, or the time runs out).
  const SHIP_ACTS = [
    { id: "sail", time: 10.5, cool: 30, gain: 1.7, haste: 2.5 },
    { id: "mend", time: 0, cool: 180, part: 0.5 },
    { id: "smoke", time: 7, cool: 120, puffs: 14, wide: 30, off: 0.4, near: 16, far: 38, size: [9, 24] },
    { id: "ram", time: 5.25, cool: 30, gain: 2.3, haste: 4, touch: 3.6, part: 0.2, stiff: 0.35 },
    // Thor's Light, bought at Old Gunnar's (keep-progress.js `GEAR`): every raider afloat within `reach` struck by
    // `strikes` bolts, each `part` of her full hull, one landing every `gap` s across them all (`thorUpdate`).
    { id: "thor", time: 0, cool: 300, reach: 130, strikes: 3, part: 0.1, gap: 0.22, gear: true }
  ];
  let shipEl = null;
  const SHIP_ICONS = ["sail", "repair", "smoke", "ram", "thor"];
  // While sailing, Quests, the bananas, the player card and Map stand in a column down the right (`#keep-sail-side`),
  // moved there with their listeners and put back in their places at the end of the menu along the foot as the helm is
  // let go.
  const sailSide = (on) => {
    const side = document.getElementById("keep-sail-side"), foot = document.getElementById("keep-side");
    if (!side || !foot) return;
    const book = document.getElementById("keep-quests-open"), card = document.getElementById("keep-level-card"), map = document.getElementById("keep-map-open"), bananas = document.getElementById("keep-bananas");
    if (on) { if (book.parentNode !== side) side.append(book, bananas, card, map); side.hidden = false; return; }
    if (book.parentNode === side) foot.append(book, bananas, card, map);
    side.hidden = true;
  };
  const shipBar = (w) => {
    if (!shipEl) {
      shipEl = { root: document.getElementById("keep-ship"), arms: [document.getElementById("keep-arms"), document.getElementById("keep-dice")], acts: [...document.querySelectorAll("#keep-ship .keep-ship-act")], shown: [] };
      shipEl.root.addEventListener("click", (e) => { const b = e.target.closest(".keep-ship-act"); if (b && scene && scene.sail) { shipAct(scene, scene.sail, +b.dataset.act); b.blur(); } });
      // The ship's four in the land's art (keep-icon-data.js), in place of their drawn pictures, laid as every icon is.
      shipEl.acts.forEach((b, i) => { const id = SHIP_ICONS[i], old = b.querySelector(".keep-arm-picture"); if (old && BL.keepIcons && BL.keepIcons[id]) old.replaceWith(picture(id, 70)); });
      // Over each icon's circle, a pie of the time left: orange while it works, dark while it cannot be used again.
      shipEl.pies = shipEl.acts.map((b) => { const pie = document.createElement("i"); pie.className = "keep-ship-pie"; pie.setAttribute("aria-hidden", "true"); b.querySelector(".keep-arm-picture").append(pie); return pie; });
      shipEl.pieShown = [];
    }
    shipEl.root.hidden = !w;
    for (const el of shipEl.arms) if (w) el.dataset.helm = "true"; else delete el.dataset.helm;
    if (w) arms.fold();
    // At a helm the column is the ship's: the player's health stands aside until they leave it, and the bananas go
    // over to the right with Quests, the player card and Map (`sailSide`).
    document.getElementById("keep-health").hidden = !!w;
    sailSide(!!w);
    shipEl.shown.length = 0; shipEl.pieShown.length = 0;
  };
  // Each button's state and count, and its pie of the time left (`--left`, 0 to 1, in 200ths), written only when what it
  // reads changes.
  const shipPaint = (S) => {
    for (let i = 0; i < SHIP_ACTS.length; i++) {
      const a = S.acts[i], A = SHIP_ACTS[i], left = a.on > 0 ? a.on / A.time : a.wait > 0 ? a.wait / A.cool : 0, q = Math.ceil(left * 200);
      if (shipEl.pieShown[i] !== q) { shipEl.pieShown[i] = q; shipEl.pies[i].style.setProperty("--left", String(q / 200)); }
      const need = PROG.ACT_LEVEL[A.id], short = progress.shipLevel < need, unbought = A.gear && !progress.hasGear(A.id), locked = short || unbought;
      const key = locked ? (unbought ? -2000 : 0) - 1000 - need : a.on > 0 ? -1 : Math.ceil(a.wait);
      if (shipEl.shown[i] === key) continue;
      shipEl.shown[i] = key;
      const el = shipEl.acts[i];
      el.dataset.state = locked ? "locked" : key < 0 ? "on" : key > 0 ? "wait" : "ready";
      el.title = unbought ? `Buy it at Old Gunnar's (ship level ${need})` : short ? `Opens at ship level ${need}` : "";
      el.querySelector("b").textContent = short ? `Lv ${need}` : unbought ? "Buy" : key > 0 ? (key >= 60 ? `${Math.floor(key / 60)}:${String(key % 60).padStart(2, "0")}` : String(key)) : "";
    }
  };
  const shipAct = (s, w, i) => {
    const S = w.sail, A = SHIP_ACTS[i], a = S.acts[i], g = w.at;
    if (!A || leaving || S.sink >= 0 || S.cast > 0) return;
    // Each opens at its own ship level (keep-progress.js `ACT_LEVEL`).
    if (progress.shipLevel < PROG.ACT_LEVEL[A.id]) { hud.hint(`Opens at ship level ${PROG.ACT_LEVEL[A.id]}`, 1800); return; }
    if (A.gear && !progress.hasGear(A.id)) { hud.hint("Buy Thor's Light at Old Gunnar's", 2000); return; }
    if (a.on > 0) return;
    if (a.wait > 0) { hud.hint(`Not yet: ${a.wait >= 60 ? `${Math.floor(a.wait / 60)}:${String(Math.ceil(a.wait) % 60).padStart(2, "0")}` : `${Math.ceil(a.wait)} s`}`, 1600); return; }
    if (A.id === "thor") { if (thorCall(s, w)) a.wait = A.cool; return; }
    if (A.id === "mend") {
      if (S.hp >= g.hull) { hud.hint("Her hull is whole", 1800); return; }
      S.hp = Math.min(g.hull, S.hp + Math.ceil(g.hull * A.part)); if (w.sw) swAct(w, A.id);
      audio.hammer(g.x, L.SEA + g.helm.y, g.z);
      a.wait = A.cool;
      return;
    }
    if (A.id === "smoke") layScreen(s, w);
    else if (A.id === "sail") hud.toast("Full sail!");
    else hud.toast("Ramming speed!");
    if (w.sw) swAct(w, A.id);
    a.on = A.time;
  };
  // The fleet's four counted down each frame, whoever is at a helm: what works runs out and then waits.
  const shipActs = (s, dt) => {
    for (let k = 0; k < s.fleet.length; k++) {
      const acts = s.fleet[k].sail.acts;
      for (let i = 0; i < acts.length; i++) {
        const a = acts[i];
        if (a.on > 0) { a.on -= dt; if (a.on <= 0) { a.on = 0; a.wait = SHIP_ACTS[i].cool; } }
        else if (a.wait > 0) a.wait = Math.max(0, a.wait - dt);
      }
    }
    if (s.sail) shipPaint(s.sail.sail);
  };
  // Thor's Light from the ship `w`: every raider afloat within `reach` gets `strikes` bolts, shuffled across them and
  // landing `gap` s apart (a queue of at most `THOR_QUEUE`), each standing and flickering as the level 3 sword's do
  // (`LIGHTNING`'s life, flicker and width, its variants and sparks) on a pool of `THOR_BOLTS` nodes, heard as they are
  // (keep-audio.js `swordRaise` as it is called, `lightningHit` as each lands), and taking `part` of her full hull.
  // False with no enemy ship in reach, so it is not spent.
  const THOR_BOLTS = 8, THOR_QUEUE = 64;
  const thorCall = (s, w) => {
    const A = SHIP_ACTS[4], g = w.at, T = s.thor, targets = [];
    // In a match its bolts are the match's to land (`swEvent`), a little nearer than it reaches, for how far both have come.
    if (w.sw) {
      let n = 0;
      for (const r of s.swRigs) if (r.inst.on && r.sw.f !== w.sw.f && r.sail.sink < 0 && Math.hypot(r.at.x - g.x, r.at.z - g.z) < A.reach - 5) n++;
      if (!n) { hud.hint("No enemy ship in range", 1800); return false; }
      swAct(w, "thor");
      hud.toast(`Thor's Light! Lightning on ${n} enemy ship${n === 1 ? "" : "s"}.`);
      return true;
    }
    for (const r of s.raiders) if (r.raid.sink < 0 && r.at.z < 4000 && r.node.visible && Math.hypot(r.at.x - g.x, r.at.z - g.z) < A.reach) targets.push(r);
    if (!targets.length) { hud.hint("No enemy ship in range", 1800); return false; }
    const queue = [];
    for (const r of targets) { for (let k = 0; k < A.strikes; k++) queue.push(r); r.raid.mine = true; seaEngaged(r, true); }
    for (let i = queue.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0, q = queue[i]; queue[i] = queue[j]; queue[j] = q; }
    T.queue.length = 0;
    for (let i = 0; i < queue.length && i < THOR_QUEUE; i++) T.queue.push(queue[i]);
    T.next = 0.35;
    audio.swordRaise(g.x, L.SEA + g.helm.y, g.z);
    hud.toast(`Thor's Light! Lightning on ${targets.length} enemy ship${targets.length === 1 ? "" : "s"}.`);
    return true;
  };
  const buildThor = (s) => {
    s.thor = { queue: [], next: 0, bolts: Array.from({ length: THOR_BOLTS }, (_, i) => { const n = createNode({ geometry: KM.lightning(i % LIGHTNING.variants), visible: false, sightHidden: true }); addChild(root, n); return { n, t: -1, flick: 0, x: 0, y: 0, z: 0 }; }) };
  };
  const thorUpdate = (s, dt) => {
    const T = s.thor;
    if (T.queue.length && (T.next -= dt) <= 0) {
      T.next += SHIP_ACTS[4].gap;
      const w = T.queue.shift();
      // One sunk before her later bolts came is passed over.
      if (w.raid.sink < 0 && w.at.z < 4000) {
        const b = T.bolts.find((q) => q.t < 0) || T.bolts[0], g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), along = (Math.random() - 0.5) * g.bow, y = w.node.position.y + g.keel * 0.6;
        b.t = 0; b.flick = 0; b.x = g.x + sn * along; b.z = g.z + cs * along; b.y = y;
        raidDamage(w, g.hull * SHIP_ACTS[4].part);
        heelShip(w, b.x + cs * 2, b.z - sn * 2);
        audio.lightningHit(b.x, b.y + 1, b.z);
        impactAt(s, b.x, b.y, b.z, LIGHTNING.burst, true);
        for (let j = 0; j < LIGHTNING.sparks; j++) { const a = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 6; fx.spawnParticle(BOLT_BITS[j % BOLT_BITS.length], b.x, b.y + 0.3, b.z, Math.cos(a) * sp, 2 + Math.random() * 5, Math.sin(a) * sp, 0.35 + Math.random() * 0.35, 8, 6, L.SEA); }
      }
    }
    for (let i = 0; i < T.bolts.length; i++) {
      const b = T.bolts[i], n = b.n;
      if (b.t < 0) continue;
      b.t += dt;
      if (b.t >= LIGHTNING.life) { b.t = -1; n.visible = false; continue; }
      if ((b.flick -= dt) <= 0) { b.flick = LIGHTNING.flicker; n.geometry = KM.lightning((Math.random() * LIGHTNING.variants) | 0); n.rotation.y = Math.random() * Math.PI * 2; }
      const fade = 1 - b.t / LIGHTNING.life, wide = (LIGHTNING.wide[0] + Math.random() * (LIGHTNING.wide[1] - LIGHTNING.wide[0])) * (0.5 + 0.5 * fade) * 1.6;
      n.visible = true; n.position.x = b.x; n.position.y = b.y; n.position.z = b.z;
      n.scale.x = n.scale.z = wide; n.scale.y = 1;
    }
  };
  // The smoke screen laid from the ship `w`: across the line to the nearest enemy, part of the way to it.
  const layScreen = (s, w) => {
    const A = SHIP_ACTS[2], g = w.at, Sc = s.screen;
    let ex = w.sail.tx, ez = w.sail.tz, best = 320;
    for (const r of s.raiders) { const d = Math.hypot(r.at.x - g.x, r.at.z - g.z); if (r.raid.sink < 0 && d < best) { best = d; ex = r.at.x; ez = r.at.z; } }
    if (w.sw) { best = 320; for (const r of s.swRigs) { const d = Math.hypot(r.at.x - g.x, r.at.z - g.z); if (r.inst.on && r.sw.f !== w.sw.f && r.sail.sink < 0 && d < best) { best = d; ex = r.at.x; ez = r.at.z; } } }
    else if (best >= 320) { best = 240; for (const c of s.reds) { const d = Math.hypot(c.t.x - g.x, c.t.z - g.z); if (c.dead < 0 && d < best) { best = d; ex = c.t.x; ez = c.t.z; } } }
    const dx = ex - g.x, dz = ez - g.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, off = clamp(d * A.off, A.near, A.far) + g.beam, cx = g.x + ux * off, cz = g.z + uz * off;
    Sc.t = A.time;
    Sc.puffs.forEach((q, i) => {
      const along = (i / (Sc.puffs.length - 1) - 0.5) * 2 * (A.wide + g.bow * 0.4) + (Math.random() - 0.5) * 5, out = (Math.random() - 0.5) * 7;
      q.x = cx - uz * along + ux * out; q.z = cz + ux * along + uz * out; q.y = L.SEA + 4 + Math.random() * 6; q.t = -Math.random() * 0.5; q.spin = (Math.random() - 0.5) * 0.5; q.rise = 0.5 + Math.random() * 0.8;
    });
    audio.plunge(cx, L.SEA, cz);
    hud.toast(w.sw ? "Smoke screen! Forts and computer captains cannot see to fire." : "Smoke screen! They cannot see to fire.");
  };
  // The screen's plumes: swelling fast, hanging while it lasts, thinning away after.
  const screenUpdate = (s, dt) => {
    const Sc = s.screen, A = SHIP_ACTS[2];
    if (Sc.t <= -3) return;
    Sc.t -= dt;
    for (let i = 0; i < Sc.puffs.length; i++) {
      const q = Sc.puffs[i], n = q.n;
      q.t += dt;
      if (q.t < 0 || Sc.t <= -3) { n.visible = false; continue; }
      const grow = 1 - Math.exp(-q.t * 1.6), fade = Sc.t > 0 ? 1 : Math.max(0, 1 + Sc.t / 3), size = A.size[0] + (A.size[1] - A.size[0]) * grow;
      n.visible = fade > 0; n.position.x = q.x; n.position.y = q.y + q.rise * q.t; n.position.z = q.z; n.scale.x = n.scale.y = size; n.smokeOpacity = Math.min(1, q.t * 3) * fade;
      faceView(n); n.rotation.z = q.spin * q.t;
    }
  };
  // Ramming: her bow against a raider's hull.
  const RAM_PART = 0.25;
  // The blow of `w`'s bow on `r`, seen and heard: both roll, timber and water fly.
  const ramBlow = (s, w, r) => {
    const g = w.at, o = r.at, bx = g.x + Math.sin(g.yaw) * g.bow, bz = g.z + Math.cos(g.yaw) * g.bow, across = (bx - o.x) * Math.cos(o.yaw) - (bz - o.z) * Math.sin(o.yaw);
    r.heelV += (across >= 0 ? -1 : 1) * HEEL.kick * 3; w.heelV += (Math.random() < 0.5 ? -1 : 1) * HEEL.kick * 0.8;
    audio.ram(bx, L.SEA + 1, bz); audio.blast(bx, L.SEA + 1, bz, 0.7);
    // The view shakes for whoever is aboard either.
    if (s.sail === w || s.sail === r || s.gunner && (s.gunner.w === w || s.gunner.w === r)) s.foes.rumble(0.7);
    for (let i = 0; i < 22; i++) { const d = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 7; fx.spawnParticle(KM.smash().rocks[i % KM.smash().rocks.length], bx, L.SEA + 1.2, bz, Math.cos(d) * sp, 3 + Math.random() * 6, Math.sin(d) * sp, 1 + Math.random() * 0.6, 8, 14, L.SEA); }
    for (let i = 0; i < 14; i++) { const d = Math.random() * Math.PI * 2, sp = 2 + Math.random() * 4; fx.spawnParticle(WATER_BITS[i % WATER_BITS.length], bx, L.SEA + 0.2, bz, Math.cos(d) * sp, 4 + Math.random() * 5, Math.sin(d) * sp, 0.9 + Math.random() * 0.5, 5, 14, L.SEA); }
  };
  const ramCheck = (s, w) => {
    const S = w.sail, a = S.acts[3], A = SHIP_ACTS[3], g = w.at;
    // A ghost ship (ShipWars) goes by without a blow.
    if (a.on <= 0 || w.sw && w.sw.fx.ghost > 0) return;
    const bx = g.x + Math.sin(g.yaw) * g.bow, bz = g.z + Math.cos(g.yaw) * g.bow;
    for (const r of w.sw ? s.swRigs : s.raiders) {
      const o = r.at;
      if (w.sw ? !r.inst.on || r.sw.f === w.sw.f || r.sail.sink >= 0 : r.raid.sink >= 0) continue;
      const dx = bx - o.x, dz = bz - o.z, sn = Math.sin(o.yaw), cs = Math.cos(o.yaw), along = dx * sn + dz * cs, across = dx * cs - dz * sn;
      if (Math.abs(along) > o.bow + A.touch || Math.abs(across) > L.shipHalf(o, clamp(along, -o.bow * 0.98, o.bow * 0.98)) + A.touch) continue;
      a.on = 0; a.wait = A.cool;
      S.v *= 0.25;
      ramBlow(s, w, r);
      if (w.sw) { SWH.send("swram", { s: w.sw.s, o: r.sw.s }); return; }
      r.raid.v *= 0.3;
      // A quarter of a hull her own size: more off a smaller ship, less off a greater one.
      r.raid.mine = true; seaEngaged(r, true);
      raidDamage(r, g.hull * RAM_PART);
      return;
    }
  };
  // Mending a ship of the fleet: stood on her deck, away from the wheel, a visitor works on her hull, a point back
  // every `each` s, until she is whole, they walk off or take a seat, or she goes under.
  // A ring glows on her deck where each blow fell (`w.sail.mend`, `hurtAt`), a light standing up out of each and a
  // mallet turning over it, and the work is done standing within `reach` of one of them, a mallet in hand; a point
  // mended there takes a point off that ring, and it goes once it has none.
  const REPAIR = { each: 5, knock: 0.5, reach: 2.0, reachSmall: 1.3 };
  const repairReach = (w) => w.at.kind !== "galleon" && w.at.scale < 0.2 ? REPAIR.reachSmall : REPAIR.reach;
  // How many rings each kind of ship has to show at once (a blow past them adds to the nearest), how near another a
  // blow adds to it rather than making one of its own (m), and how far in from her side a ring stands (of her
  // half-beam there), so it lies on the deck, clear of the guns at her rail.
  // `seen` is how many blows seen to fall on a ship whose hull another page keeps are held, each `fresh` s, to put the
  // points she loses at when the word of them comes (`noteHit`).
  const MEND = { galleon: 8, large: 6, small: 4, join: 2.5, inboard: 0.45, seen: 8, fresh: 6 };
  // A ring at (along `a`, across `c`) on her deck, where it lies and how high.
  const mendPlace = (w, q, a, c) => {
    const g = w.at, m = g.scale, A = clamp(a, -g.bow * 0.85, g.bow * 0.85), half = L.shipHalf(g, A) * MEND.inboard, C = clamp(c, -half, half);
    q.a = A; q.c = C; q.y = L.deckHeight(g, A, C);
    q.at.position.x = C / m; q.at.position.y = (q.y + 0.07) / m; q.at.position.z = A / m;
  };
  // `n` points of hull lost at (along `a`, across `c`) in her frame: added to a ring within `join` of it, else to a new
  // one there, else (every ring taken) to the nearest.
  const hurtHere = (w, a, c, n) => {
    const M = w.sail.mend;
    let near = null, nd = MEND.join, free = null, any = null, ad = Infinity;
    for (let i = 0; i < M.length; i++) {
      const q = M[i];
      if (q.pts <= 0) { if (!free) free = q; continue; }
      const d = Math.hypot(q.a - a, q.c - c);
      if (d < nd) { nd = d; near = q; }
      if (d < ad) { ad = d; any = q; }
    }
    const q = near || free || any;
    if (q === free) mendPlace(w, q, a, c);
    q.pts += n;
  };
  // The same for a blow that fell at (x, z) in the land.
  const hurtAt = (w, x, z, n) => {
    if (!w.sail || !(n > 0)) return;
    const g = w.at, dx = x - g.x, dz = z - g.z, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw);
    hurtHere(w, dx * sn + dz * cs, dx * cs - dz * sn, n);
  };
  // How many points of mending she wants: a part of a point lost wants one.
  const mendsLeft = (w) => Math.max(0, Math.ceil(w.at.hull - w.sail.hp - 1e-6));
  // Her rings kept to her hull, however it changed (mended at once by `mend`, a blow with no place to it, her owner's
  // or the match's word): more on the rings than she has lost comes off the most hurt first, and less goes on a ring
  // amidships.
  const mendKeep = (w) => {
    const S = w.sail, M = S.mend, lost = S.sink >= 0 ? 0 : mendsLeft(w);
    let on = 0;
    for (let i = 0; i < M.length; i++) on += M[i].pts;
    while (on > lost) {
      let top = M[0];
      for (let i = 1; i < M.length; i++) if (M[i].pts > top.pts) top = M[i];
      const off = Math.min(top.pts, on - lost);
      top.pts -= off; on -= off;
    }
    // Lost with no ring for it: where a blow was seen to fall on her, the oldest first, else amidships.
    const H = S.hits, now = performance.now() / 1000;
    while (on < lost) {
      let k = -1;
      for (let i = 0; i < MEND.seen; i++) if (H[i * 3 + 2] > 0 && now - H[i * 3 + 2] < MEND.fresh && (k < 0 || H[i * 3 + 2] < H[k * 3 + 2])) k = i;
      if (k < 0) { hurtHere(w, 0, 0, lost - on); break; }
      hurtHere(w, H[k * 3], H[k * 3 + 1], 1); H[k * 3 + 2] = 0; on++;
    }
  };
  // A blow seen to fall at (x, z) on a ship whose hull another page keeps (her owner's, or the match's): held a while,
  // for the point she loses to go there.
  const noteHit = (w, x, z) => {
    const S = w.sail, g = w.at, dx = x - g.x, dz = z - g.z, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), j = S.hitNext * 3;
    S.hits[j] = dx * sn + dz * cs; S.hits[j + 1] = dx * cs - dz * sn; S.hits[j + 2] = performance.now() / 1000;
    S.hitNext = (S.hitNext + 1) % MEND.seen;
  };
  // Her rings as her owner's page has them (`dm`: [along, across, points] each).
  const mendFrom = (w, dm) => {
    const M = w.sail.mend;
    for (let i = 0; i < M.length; i++) {
      const q = M[i], j = i * 3;
      if (j + 2 < dm.length) { mendPlace(w, q, dm[j], dm[j + 1]); q.pts = dm[j + 2]; } else q.pts = 0;
    }
  };
  // Her rings told to the land with her (`dm`), or undefined while she has none.
  const mendTold = (w) => {
    let dm;
    for (const q of w.sail.mend) if (q.pts > 0) (dm || (dm = [])).push(Math.round(q.a * 100) / 100, Math.round(q.c * 100) / 100, q.pts);
    return dm;
  };
  // The ship of the fleet whose deck a body at (x, z) with its feet at `feet` stands on, or null.
  const deckOf = (s, x, z, feet) => {
    for (let i = 0; i < s.fleet.length; i++) {
      const w = s.fleet[i], g = w.at, dx = x - g.x, dz = z - g.z, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), a = dx * sn + dz * cs, c = dx * cs - dz * sn;
      if (g.z > L.PARKED) continue;
      if (Math.abs(a) < g.bow && Math.abs(c) < L.shipHalf(g, a) && Math.abs(feet - L.SEA - g.helm.y) < 6) return w;
    }
    return null;
  };
  // The ring still to mend on the ship `w` nearest (x, z) with feet at `feet`, where it lies now and which it is into
  // `RING_AT`; false when none is within reach.
  const RING_AT = { x: 0, z: 0, i: -1 };
  const ringAt = (w, x, z, feet) => {
    const g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), reach = repairReach(w);
    let best = reach;
    for (let i = 0; i < w.sail.mend.length; i++) {
      const q = w.sail.mend[i];
      if (q.pts <= 0) continue;
      const rx = g.x + sn * q.a + cs * q.c, rz = g.z + cs * q.a - sn * q.c, d = Math.hypot(x - rx, z - rz);
      if (d < best && Math.abs(feet - L.SEA - q.y) < 1.5) { best = d; RING_AT.x = rx; RING_AT.z = rz; RING_AT.i = i; }
    }
    return best < reach;
  };
  const nearRepair = (x, z, feet) => {
    if (!scene || !scene.fleet) return null;
    const w = deckOf(scene, x, z, feet);
    // Another player's ship too: her crew mend her, each point sent to her owner's page (`mend`).
    if (!w || w.sail.npc || w.at.stand || w.sail.hp >= w.at.hull || w.sail.sink >= 0) return null;
    return ringAt(w, x, z, feet) ? w : null;
  };
  const toggleRepair = (w) => {
    const R = scene.repair;
    if (R.w) { R.w = null; hud.toast("You leave the hull as it is."); return true; }
    R.w = w; R.t = 0; R.knock = 0;
    return true;
  };
  const repairUpdate = (s, dt, elapsed) => {
    const R = s.repair, w = R.w, cave = people && people.player;
    if (!w) return;
    const p = cave && cave.root.position, axes = pilot.controls.axes;
    if (!cave || leaving || cave.camp.seat || w.sail.sink >= 0 || Math.hypot(axes.x, axes.y) > 0.25 || deckOf(s, p.x, p.z, p.y - cave.baseY) !== w) { R.w = null; return; }
    // Turned to the ring while they work.
    const at = ringAt(w, p.x, p.z, p.y - cave.baseY) ? RING_AT.i : -1;
    // Their ring mended (here, or by someone else) and none other within reach: the work is done.
    if (at < 0) { R.w = null; return; }
    { const dx = RING_AT.x - p.x, dz = RING_AT.z - p.z; if (Math.hypot(dx, dz) > 0.25) { let gap = Math.atan2(dx, dz) - cave.root.rotation.y; gap = Math.atan2(Math.sin(gap), Math.cos(gap)); cave.root.rotation.y += clamp(gap, -4 * dt, 4 * dt); } }
    R.t += dt;
    if ((R.knock -= dt) <= 0) {
      R.knock = REPAIR.knock;
      audio.hammer(p.x, p.y, p.z);
      fx.spawnParticle(KM.smash().dust[0], p.x + Math.sin(cave.root.rotation.y) * 0.6, p.y - cave.baseY + 0.4, p.z + Math.cos(cave.root.rotation.y) * 0.6, (Math.random() - 0.5) * 0.8, 0.8 + Math.random() * 0.6, (Math.random() - 0.5) * 0.8, 0.5, 2.5, 3, -100);
    }
    if (R.t < REPAIR.each) return;
    // Which of her rings still to mend this is, counted as `mendTold` sends them (her owner's page counts the same way).
    let rank = 0;
    for (let j = 0; j < at; j++) if (w.sail.mend[j].pts > 0) rank++;
    R.t = 0; w.sail.hp = Math.min(w.at.hull, w.sail.hp + 1); w.sail.mend[at].pts = Math.max(0, w.sail.mend[at].pts - 1);
    // Another player's ship: the point told to the land and to her owner's page, whose word her hull is, with the ring
    // it was mended at (`i`, its `rank`).
    if (w.sw) SWH.send("swmend", { s: w.sw.s, n: 1 });
    else if (w.sail.remote && w.inst) { const k = shipClass(w); BL.keepLink.send("mend", { o: w.inst.owner, k, n: 1, i: rank }); BL.keepLink.mended(w.inst.owner + ":" + k, 1); }
    if (w.sail.hp >= w.at.hull || !ringAt(w, p.x, p.z, p.y - cave.baseY)) R.w = null;
  };
  // The light at the place `q` on the ship `w`: the docks' white ring at the reach the work is done from (`repairReach`),
  // and over it a mallet in light and "Repair", smaller than a dock's (`MEND_LIGHT.k`).
  const MEND_LIGHT = { k: 0.68, aside: 1.2, lift: 1.3, look: { ...MARK_LOOK, beams: 8 } };
  const mendLight = (w, q) => {
    q.ring = boardMark(q.at, 0, 0.03, 0, repairReach(w) / BOARD_MARK.r, MEND_LIGHT.look);
    q.holo = holoMark(q.at, 0, 0.03, 0, MEND_LIGHT.k, BL.keepStall.holo("mallet"), 1);
    holoSay(q.holo, "Repair");
  };
  // Whoever mends a hull swings a mallet arm, after the pilot has posed them for the frame.
  const repairPose = (s, elapsed) => {
    const R = s.repair, cave = R.w && people && people.player, P = cave && cave.parts;
    if (R.mallet) R.mallet.visible = !!cave;
    // The mending places: on every ship that is hurt and may be mended, near the view, each ring where a blow fell turning
    // under its mallet of light, kept to her hull first (`mendKeep`).
    for (let i = 0; i < s.fleet.length; i++) {
      const w = s.fleet[i], g = w.at, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw), hurt = w.sail.hp < g.hull && w.sail.sink < 0 && !w.sail.npc && !g.stand && Math.hypot(camera.position.x - g.x, camera.position.z - g.z) < BOARD_MARK.seen + g.bow;
      mendKeep(w);
      for (let k = 0; k < w.sail.mend.length; k++) {
        const q = w.sail.mend[k], want = hurt && q.pts > 0;
        q.at.visible = want;
        if (!want) continue;
        if (!q.ring) mendLight(w, q);
        const x = g.x + sn * q.a + cs * q.c, z = g.z + cs * q.a - sn * q.c;
        turnMark(q.ring, x, z, g.yaw, elapsed);
        // By a free wheel its light stands off to the side away from it, its word over the wheel's own.
        const H = w.sail.stand, by = !!H && H.visible, da = q.a - g.helm.a - KM.HELM.z * w.sail.hs, off = by ? clamp(1 - Math.hypot(da, q.c) / 2.4, 0, 1) : 0, l = Math.hypot(da, q.c) || 1;
        q.holo.node.position.x = q.c / l * off * MEND_LIGHT.aside; q.holo.node.position.z = da / l * off * MEND_LIGHT.aside;
        q.holo.word.position.y = HOLO.word.y + (off > 0 ? MEND_LIGHT.lift : 0);
        holoTurn(q.holo, true, x, z, g.yaw, elapsed, HOLO_LEAN);
      }
    }
    if (!cave || !P.armR) return;
    // Bent over the work, the mallet raised and brought down on each knock; the weapon they carry is out of sight.
    const beat = (elapsed % REPAIR.knock) / REPAIR.knock, swing = beat < 0.7 ? beat / 0.7 : 1 - (beat - 0.7) / 0.3;
    P.armR.rotation.x = -0.55 - swing * 1.25;
    if (P.forearmR) P.forearmR.rotation.x = -0.5 - swing * 0.5;
    if (P.torso) P.torso.rotation.x = 0.32;
    P.club.visible = P.gun.visible = false;
    if (P.chuk) P.chuk.visible = false;
    if (!R.mallet) R.mallet = createNode({ geometry: KM.mallet(), sightHidden: true });
    const sculpted = P.loin?.studyWrap, hand = sculpted ? P.fingersR : P.forearmR || P.armR;
    if (sculpted) {
      P.armR.quaternion = null;
      BL.oogaRig.hold(cave);
    }
    if (R.mallet.parent !== hand) {
      if (R.mallet.parent) removeChild(R.mallet.parent, R.mallet);
      addChild(hand, R.mallet);
      R.mallet.position.x = sculpted ? .08 : 0;
      R.mallet.position.y = sculpted ? 0 : -cave.traits.height * (P.forearmR ? 0.2 : 0.36);
      R.mallet.rotation.x = sculpted ? 0 : Math.PI / 2;
      R.mallet.rotation.z = sculpted ? -Math.PI / 2 : 0;
    }
    R.mallet.visible = true;
  };
  const ESCORT_BACK = { after: 5, time: 3, speed: 3, slow: 0.4 };
  const ESCORT = { speed: 8, accel: 3, turn: 0.8, follow: 0.7, catch: 24, catchAccel: 8, catchTurn: 1.5, catchFrom: 20, hold: Math.PI / 4 };
  // How the great ships back out to their anchorage and come forward again: at most `speed`, gathering and losing way
  // at `accel`, so each eases out and in.
  const GUARD = { speed: 2.8, accel: 0.7 };
  // The great ships lie out toward the way in and back out to their anchorage as the rowboat comes. While someone
  // rows, the two small ones keep their places a little ahead of the rowboat the way it is going, each on its own side
  // of the channel (the one from the islet's left on the left), so when the boat turns about they come about where
  // they are and never cross; they come no nearer the quay than `SHIP.stop`, nor nearer the islet than its dock, and
  // once nobody rows they turn about and go home. Each steers for where it is going (turning to face its way before it gathers
  // way, and near there to the heading wanted), keeps pace with a place that moves, and heaves and rolls a little as
  // it goes, its fires with it.
  const shipUpdate = (s, dt, elapsed) => {
    // How long this visitor has been off the water, s, for the raiders this page runs to sleep by (`raidStep`).
    s.calm = prey(s).on ? 0 : (s.calm ?? Infinity) + dt;
    // The escorts keep with the rowboat only while it is out on the water (`escortSnap`).
    const f = s.ferry, rowing = f.state === "paddling" && !!s.escorting;
    // Which way the boat is going (its bow, or its stern while it backs), changed only once it is truly under way the
    // other way, and the escorts' heading, eased round after it so a boat turning on the spot does not swing them
    // about; standing, they take its heading at once.
    if (Math.abs(f.v) > 0.8) s.dir = f.v > 0 ? 1 : -1;
    const travel = f.yaw + (s.dir < 0 ? Math.PI : 0);
    if (!rowing || s.formYaw === undefined) s.formYaw = travel;
    else { let gap = travel - s.formYaw; gap = Math.atan2(Math.sin(gap), Math.cos(gap)); s.formYaw += clamp(gap, -FORM_TURN * dt, FORM_TURN * dt); }
    const hx = Math.sin(s.formYaw), hz = Math.cos(s.formYaw), px = hz, pz = -hx;
    // The rowboat turning hard (its way more than `ESCORT.hold` off the escorts' heading): they stop going ahead and only
    // come round, until it is going their way again.
    let turnGap = travel - s.formYaw;
    turnGap = Math.atan2(Math.sin(turnGap), Math.cos(turnGap));
    const hold = rowing && Math.abs(turnGap) > ESCORT.hold;
    // A raider attacking the rowboat: the escorts go to defend it.
    const defending = rowing && !s.sail;
    // One on each side of it: each keeps the side it is on, the two changing sides only once they have truly passed
    // each other, so they never cross under the boat's bow as it turns about.
    if (s.escorts.length === 2) {
      const [a, b] = s.escorts, oa = (a.at.x - f.x) * px + (a.at.z - f.z) * pz, ob = (b.at.x - f.x) * px + (b.at.z - f.z) * pz;
      if (!a.slot) { a.slot = oa >= ob ? 1 : -1; b.slot = -a.slot; }
      else if ((oa - ob) * a.slot < -FORM_SWAP) { a.slot = -a.slot; b.slot = -b.slot; }
    }
    for (const w of s.ships) {
      // Going under, she is in nobody's way (`shipFoul`, keep-layout.js `navigable`).
      w.at.under = !!(w.raid && w.raid.sink >= 0 || w.sail && w.sail.sink >= 0);
      const g = w.at, M = ESCORT;
      // A visitor's ship put away: out of sight, its lights out of the land.
      if (w.inst && !w.inst.on) {
        if (w.node.visible) { w.node.visible = false; for (const l of w.lights) { l.x = 0; l.z = L.PARKED * 2; } }
        continue;
      }
      // A ship someone has taken, or left away from its duty, is sailed (`sailStep`), not about its duty.
      if (w.sail && w.sail.remote) { /* Another player's: placed by `shipsSync`. */ }
      else if (w.sail && (g.role === "docked" || g.role === "instance" || w.sail.away)) sailStep(s, w, dt);
      else if (g.role === "escort") {
        let tx, tz, tyaw;
        const mark = defending ? attackerNear(s, f.x, f.z) : null;
        escortGuns(s, w, mark, dt);
        if (mark) {
          // Off the raider's side toward the boat, the two a ship's length apart, broadside on to it.
          const rx = f.x - mark.at.x, rz = f.z - mark.at.z, rd = Math.hypot(rx, rz) || 1, ux = rx / rd, uz = rz / rd, side = (w.slot || Math.sign(g.home.x)) * DEFEND_ESCORT.apart / 2;
          tx = mark.at.x + ux * DEFEND_ESCORT.stand - uz * side; tz = mark.at.z + uz * DEFEND_ESCORT.stand + ux * side; tyaw = Math.atan2(-uz, ux);
        } else if (rowing) {
          // A little ahead of it the way it is going and abreast of it, wherever it goes; a shore, a dock or a ship
          // holds it off (`shipFoul`) and it comes on again once the way is clear.
          const side = (w.slot || Math.sign(g.home.x)) * L.SHIP.side;
          tx = f.x + hx * L.SHIP.ahead + px * side; tz = f.z + hz * L.SHIP.ahead + pz * side; tyaw = s.formYaw;
        } else { tx = g.home.x; tz = g.home.z; tyaw = g.home.yaw; }
        // The place's own way, which the ship keeps up with (never more than its top speed, so a place that jumps, as
        // the rowing starts or stops, is only steered for).
        let tvx = dt > 0 ? (tx - w.ttx) / dt : 0, tvz = dt > 0 ? (tz - w.ttz) / dt : 0;
        const tv = Math.hypot(tvx, tvz);
        if (tv > M.speed) { tvx *= M.speed / tv; tvz *= M.speed / tv; }
        w.ttx = tx; w.ttz = tz;
        const dx = tx - g.x, dz = tz - g.z, d = Math.hypot(dx, dz), catching = rowing && d > M.catchFrom && !(hold && !mark), top = catching ? M.catch : M.speed;
        const k = Math.min(top, d * 0.5) / (d || 1);
        let wx = tvx + dx * k, wz = tvz + dz * k;
        // Steered round the rowboat rather than at it, as its place lies past the boat, and kept off the other escort.
        const bx = g.x - f.x, bz = g.z - f.z, bd = Math.hypot(bx, bz), clear = g.beam + 9;
        if (bd < clear && bd > 0.01) { const push = (clear - bd) * 0.7 / bd; wx += bx * push; wz += bz * push; }
        for (const o of s.escorts) {
          if (o === w) continue;
          const ox = g.x - o.at.x, oz = g.z - o.at.z, od = Math.hypot(ox, oz), apart = g.bow * 1.1;
          if (od < apart && od > 0.01) { const push = (apart - od) * 0.6 / od; wx += ox * push; wz += oz * push; }
        }
        const wv = Math.hypot(wx, wz);
        if (wv > top) { wx *= top / wv; wz *= top / wv; }
        // Far off it faces the way it goes, turning about before it gathers way (never going stern first); keeping its
        // place by the boat it holds the boat's heading, and going home it holds its own way in until it is there.
        // Held while the rowboat turns hard: no way ahead, only coming round to its heading.
        const still = hold && !mark;
        if (still) wx = wz = 0;
        const far = d > (rowing ? 6 : 1.5);
        let gap = (far && !still ? Math.atan2(wx, wz) : tyaw) - g.yaw;
        gap = Math.atan2(Math.sin(gap), Math.cos(gap));
        if (far && wv > 0.5) { const m = Math.max(0, Math.cos(gap)); wx *= m; wz *= m; }
        // Close by its place, little more than drifting into it, and never much stern first.
        else if (wv > 0.5) { let back = Math.atan2(wx, wz) - g.yaw; back = Math.atan2(Math.sin(back), Math.cos(back)); const m = Math.max(0.25, Math.cos(back)); wx *= m; wz *= m; }
        // Home, it comes to rest there before it turns to face the castle island.
        if (!far && !rowing) wx = wz = 0;
        // Backing off (`ESCORT_BACK`), it gathers no way ahead: the astern below has the helm alone.
        const accel = catching ? M.catchAccel : M.accel;
        if (!(w.backT > 0)) { w.vx += clamp(wx - w.vx, -accel * dt, accel * dt); w.vz += clamp(wz - w.vz, -accel * dt, accel * dt); }
        // Turning the short way round would swing its bow or stern onto something (a shore, most often): it comes round
        // the long way instead, and keeps at it until the short way and the long way agree. A turn it cannot make leaves
        // it free to move on as it heads.
        if (w.spin) { w.spinT -= dt; if (w.spinT <= 0 || Math.sign(gap) === w.spin) w.spin = 0; }
        const rate = catching ? M.catchTurn : rowing ? M.follow : M.turn, turn = w.spin ? w.spin * rate * dt : clamp(gap, -rate * dt, rate * dt), nx = g.x + w.vx * dt, nz = g.z + w.vz * dt, ny = g.yaw + turn;
        const was = shipFoul(w, g.x, g.z, g.yaw, s) + 1e-6, damp = Math.max(0, 1 - 3 * dt), fromX = g.x, fromZ = g.z;
        if (w.backT > 0) {
          // Backing off after being held up: astern, her bow coming round toward where she is going, then on again.
          w.backT -= dt;
          const bvx = -Math.sin(g.yaw) * ESCORT_BACK.speed, bvz = -Math.cos(g.yaw) * ESCORT_BACK.speed, bt = clamp(gap, -M.turn * dt, M.turn * dt);
          w.vx += clamp(bvx - w.vx, -M.accel * dt, M.accel * dt); w.vz += clamp(bvz - w.vz, -M.accel * dt, M.accel * dt);
          const bx = g.x + w.vx * dt, bz = g.z + w.vz * dt;
          if (shipFoul(w, bx, bz, g.yaw + bt, s) <= was) { g.x = bx; g.z = bz; g.yaw += bt; }
          else if (shipFoul(w, bx, bz, g.yaw, s) <= was) { g.x = bx; g.z = bz; }
          else if (shipFoul(w, g.x, g.z, g.yaw + bt, s) <= was) { g.yaw += bt; w.vx *= damp; w.vz *= damp; }
          else { w.vx *= damp; w.vz *= damp; w.backT = 0; }
        }
        else if (shipFoul(w, nx, nz, ny, s) <= was) { g.x = nx; g.z = nz; g.yaw = ny; }
        else if (shipFoul(w, nx, nz, g.yaw, s) <= was) { g.x = nx; g.z = nz; }
        else if (shipFoul(w, g.x, g.z, ny, s) <= was) { g.yaw = ny; w.vx *= damp; w.vz *= damp; }
        else if (turn !== 0 && shipFoul(w, g.x, g.z, g.yaw - Math.sign(turn) * rate * dt, s) <= was) {
          g.yaw -= Math.sign(turn) * rate * dt; w.spin = -Math.sign(turn); w.spinT = 4; w.vx *= damp; w.vz *= damp;
        } else { w.vx *= damp; w.vz *= damp; }
        // Held up `ESCORT_BACK.after` s on her way somewhere (making less than `slow` of way), she backs off for
        // `time` s and tries again.
        if (!(w.backT > 0)) {
          const going = far && !still && wv > 0.5;
          w.stuckT = going && Math.hypot(g.x - fromX, g.z - fromZ) < ESCORT_BACK.slow * dt ? (w.stuckT || 0) + dt : 0;
          if (w.stuckT > ESCORT_BACK.after) { w.stuckT = 0; w.backT = ESCORT_BACK.time; w.spin = 0; }
        }
      }
      else if (g.role === "raider") raidStep(s, w, dt);
      else if (g.role === "guard") {
        // Out toward the way in while the rowboat is further off than its own reach of the ship's line, backed out to its
        // anchorage once it comes nearer, and out again once it is away; a page that opens with the boat already near
        // finds it there. It draws back for a ship someone sails as it does for the rowboat.
        const tx = (s.sail ? s.sail.at.z : f.z) < g.home.z + g.reach ? g.home.x : g.fore;
        if (!w.placed) { g.x = tx; w.placed = true; }
        w.vx += clamp(clamp((tx - g.x) * 0.3, -GUARD.speed, GUARD.speed) - w.vx, -GUARD.accel * dt, GUARD.accel * dt);
        g.x += w.vx * dt;
      }
      const n = w.node, t = elapsed + w.phase, sn = Math.sin(g.yaw), cs = Math.cos(g.yaw);
      n.position.x = g.x; n.position.z = g.z; n.position.y = L.SEA + Math.sin(t * 0.4) * 0.16;
      n.rotation.y = g.yaw; n.rotation.z = Math.sin(t * 0.29) * 0.02; n.rotation.x = Math.sin(t * 0.23) * 0.009;
      if (n.gunHot) gunKickUpdate(n, dt);
      // Going down, she blows up along her hull.
      if (w.boom >= 0) sinkBooms(w, dt);
      // Rolled by a blow, it rights itself.
      if (w.heel !== 0 || w.heelV !== 0) {
        w.heelV -= (w.heel * HEEL.spring + w.heelV * HEEL.damp) * dt; w.heel += w.heelV * dt;
        if (Math.abs(w.heel) < 1e-4 && Math.abs(w.heelV) < 1e-3) w.heel = w.heelV = 0;
        n.rotation.z += w.heel;
      }
      if (dt > 0) {
        if (w.lean === undefined) { w.lean = 0; w.leanYaw = g.yaw; w.leanX = g.x; w.leanZ = g.z; }
        const C = heavy(g) ? LEAN.galleon : g.scale < 0.2 ? LEAN.small : LEAN.large, dy = g.yaw - w.leanYaw;
        const turn = Math.atan2(Math.sin(dy), Math.cos(dy)) / dt, way = Math.hypot(g.x - w.leanX, g.z - w.leanZ) / dt;
        const want = C.most * clamp(turn / C.turn, -1, 1) * clamp(way / LEAN.way, 0, 1);
        w.lean += (want - w.lean) * (1 - Math.exp(-LEAN.ease * dt));
        w.leanYaw = g.yaw; w.leanX = g.x; w.leanZ = g.z;
        n.rotation.z += w.lean;
      }
      // A ship of the fleet sits lower for each hit its hull has taken, and sinking tips and goes under.
      if (w.sail) {
        const S = w.sail, under = S.sink < 0 ? 0 : Math.min(1.2, S.sink / SAIL.sink);
        n.position.y -= (g.hull - S.hp) / g.hull * g.keel * SAIL.low * 3 + under * under * (g.keel + g.helm.y + 3);
        n.rotation.z += under * 0.6; n.rotation.x += under * 0.2;
        placeHelm(w);
      }
      // A raider sunk tips and goes under, and is gone until it comes back.
      if (w.raid && w.raid.sink >= 0) {
        const under = Math.min(1, w.raid.sink / RAID.sink);
        n.position.y -= under * under * (g.keel + g.helm.y + 4); n.rotation.z += under * 0.6; n.rotation.x += under * 0.2;
      }
      n.visible = !(w.raid && w.raid.sink > RAID.sink) && !(w.at.stand && w.hidden) && !(w.sw && w.sail.sink > SAIL.sink * 1.2);
      for (const l of w.lights) { l.x = g.x + l.lx * cs + l.lz * sn; l.y = n.position.y + l.ly; l.z = g.z - l.lx * sn + l.lz * cs; }
    }
  };
  // The other players' own rowboats within `SHOW` m (`BL.keepLink`'s rows of kind `row`), each in a rig of the pool
  // eased to where its owner's page says it lies, rowed while they row it; and the stands hidden under any boat that
  // lies over them (one just put out from there). The visitor's own, as the land's object last kept it, is put out
  // again on the first word from it when this page has none of its own (`s.askRow`).
  let boatsN = 0;
  const otherBoats = (s, dt, elapsed) => {
    const link = BL.keepLink, me = meId(), cave = people && people.player, p = cave ? cave.root.position : pilot.orbit.target, k = 1 - Math.exp(-REMOTE_SAIL.ease * dt), n = ++boatsN;
    if (s.askRow && link.shipsHeard && me) {
      s.askRow = false;
      let m = null;
      link.eachShip((key, q) => { if (q.owner === me && q.k === "row") m = q; });
      if (m && m.sink < 0 && s.myBoat.state === "gone") { raiseRow(s, m.x, m.z, m.yaw, HULL.hits - m.hp); keepRow(s); }
    }
    if (s.others.length) link.eachShip((key, m) => {
      if (m.owner === me || m.k !== "row" || m.sink >= 0 || Math.hypot(m.x - p.x, m.z - p.z) > SHOW) return;
      let o = null;
      for (const q of s.others) if (q.key === key) { o = q; break; }
      if (!o) { for (const q of s.others) if (!q.key) { o = q; break; } if (!o) return; o.key = key; o.x = m.x; o.z = m.z; o.yaw = m.yaw; }
      o.seen = n; o.row = m;
    });
    for (let i = 0; i < s.others.length; i++) {
      const o = s.others[i];
      if (!o.key) continue;
      if (o.seen !== n) { o.key = ""; o.row = null; o.boat.visible = false; o.x = 0; o.z = L.PARKED + 1000; continue; }
      const m = o.row, t = Math.hypot(m.x - o.x, m.z - o.z) > REMOTE_SAIL.far ? 1 : k;
      o.x += (m.x - o.x) * t; o.z += (m.z - o.z) * t; o.yaw += Math.atan2(Math.sin(m.yaw - o.yaw), Math.cos(m.yaw - o.yaw)) * t; o.v = m.v;
      o.boat.visible = true;
      poseBoat(o, o.x, L.SEA, o.z, o.yaw, elapsed + i * 1.7);
      const work = m.helm ? Math.min(1, Math.abs(m.v) / FERRY.speed + 0.2) : 0;
      if (work > 0.02) o.stroke = (o.stroke + dt / STROKE * (0.4 + 0.6 * work) * (m.v < -0.05 ? -1 : 1) + 1) % 1;
      row(o, o.stroke, work > 0.02 ? Math.max(0.3, work) : 0);
    }
    for (const f of s.ferries) {
      if (!f.stand) continue;
      let hide = s.myBoat.state !== "gone" && Math.hypot(s.myBoat.x - f.x, s.myBoat.z - f.z) < 2.2;
      for (let i = 0; i < s.others.length && !hide; i++) if (s.others[i].key && Math.hypot(s.others[i].x - f.x, s.others[i].z - f.z) < 2.2) hide = true;
      f.hidden = hide; f.boat.visible = !hide;
    }
  };

  // Wakes: every boat under way (the rowboats, other players' boats and the ships) lays a trail of pale foam astern,
  // a puff every `trail` of its half beam travelled, each `size` of its half beam across growing to `spread` and fading
  // over `life` s plus `lifeBeam` s a metre of half beam, and a rowboat throws a bow wave ahead (a ship none): a puff either side of its stem
  // every `bow` of its half beam, pushed outward at `out` of its speed and fading over `bowLife` s, so the two lines
  // open into a V behind it. Each is as strong as its speed is to `full` m/s plus its half beam. Read from each boat's
  // node as it was posed this frame (its way along its heading), so whatever moves it, the wake follows. A fixed pool,
  // the oldest puff taken when all are out.
  const FOAM = { pool: 256, y: 0.12, min: 0.35, jump: 6, trail: 0.85, size: 2.2, spread: 4.5, life: 2.4, lifeBeam: 1.4, alpha: 0.5,
    bow: 0.6, bowSize: 0.9, bowSpread: 2.4, bowLife: 1.1, bowLifeBeam: 0.5, bowAlpha: 0.65, out: 0.45, drag: 1.3, full: 1.5 };
  // The bow wave's measures in the boat's half beam: how far back from the stem it stands (`back`), how wide and how
  // long it runs (`wide`, `long`), how high it heaps at full way (`high`), how far its foot sits under the sea's
  // surface (`sink`, m) so its edges melt into the water, how quickly it rises and settles (`ease`), and the spray off
  // its crest past `sprayFrom` of full way, `spray` bits a second.
  const BULGE = { back: 0.75, wide: 2.2, long: 3.6, high: 0.62, sink: -0.08, ease: 2.5, sprayFrom: 0.35, spray: 26 };
  const SPRAY_BITS = [["#f2f8ff", 0.09], ["#d7e8f5", 0.07], ["#ffffff", 0.05], ["#bcd4e6", 0.1]].map(([color, w]) => BL.models.box({ w, h: w, d: w, color, emissive: 0.25 }));
  const buildWakes = (s) => {
    const G = KM.foam();
    s.puffs = [];
    for (let i = 0; i < FOAM.pool; i++) {
      const n = createNode({ geometry: G, visible: false, sightHidden: true, rotation: { x: -Math.PI / 2, y: 0, z: 0 } });
      addChild(root, n);
      s.puffs.push({ n, t: 0, life: 0, x: 0, z: 0, vx: 0, vz: 0, s0: 0, s1: 0, a: 0 });
    }
    s.puffAt = 0;
    // Each rowboat's bow wave: a mound of water heaped up before its stem and running back along both sides of it
    // (keep-models.js `bowWave`), on the scene's root, standing as high as it goes fast; a ship (`ship`) throws none,
    // only her wake astern.
    const from = (node, bow, stern, half, ship = false) => {
      const wave = ship ? null : createNode({ geometry: KM.bowWave(), visible: false, sightHidden: true });
      if (wave) addChild(root, wave);
      return { node, bow, stern, half, px: node.position.x, pz: node.position.z, trail: 0, head: 0, wave, lift: 0, spray: 0 };
    };
    s.wakes = [
      ...s.ferries.map((f) => from(f.boat, FERRY.hull[0][1], -FERRY.hull[1][1], FERRY.hull[2][0])),
      ...s.others.map((o) => from(o.boat, FERRY.hull[0][1], -FERRY.hull[1][1], FERRY.hull[2][0])),
      ...s.ships.filter((w) => w.at.role !== "docked" || w.at.drive).map((w) => from(w.node, w.at.bow, w.at.bow, L.shipHalf(w.at, 0), true))
    ];
  };
  const foamPuff = (s, x, z, vx, vz, s0, s1, life, a) => {
    const p = s.puffs[s.puffAt];
    s.puffAt = (s.puffAt + 1) % s.puffs.length;
    p.t = 0; p.life = life; p.x = x; p.z = z; p.vx = vx; p.vz = vz; p.s0 = s0; p.s1 = s1; p.a = a;
    p.n.visible = true; p.n.position.y = L.SEA + FOAM.y;
  };
  const wakesUpdate = (s, dt) => {
    if (!s.puffs || dt <= 0) return;
    for (let i = 0; i < s.wakes.length; i++) {
      const e = s.wakes[i], n = e.node, x = n.position.x, z = n.position.z, dx = x - e.px, dz = z - e.pz;
      e.px = x; e.pz = z;
      if (!n.visible || Math.abs(dx) + Math.abs(dz) > FOAM.jump) { e.trail = e.head = 0; e.lift = 0; if (e.wave) e.wave.visible = false; continue; }
      const yaw = n.rotation.y, hx = Math.sin(yaw), hz = Math.cos(yaw), way = dx * hx + dz * hz, v = way / dt, speed = Math.abs(v);
      // The bow wave rises and settles as she gathers and loses way.
      const want = speed < FOAM.min ? 0 : Math.min(1, speed / (FOAM.full + e.half * 2.5));
      e.lift += (want - e.lift) * Math.min(1, dt * BULGE.ease);
      if (e.wave && e.lift < 0.02) e.wave.visible = false;
      else if (e.wave) {
        const d0 = v >= 0 ? 1 : -1, fore = d0 > 0 ? e.bow : -e.stern, h = e.half, W = e.wave;
        W.visible = true;
        W.position.x = x + hx * (fore - d0 * h * BULGE.back); W.position.z = z + hz * (fore - d0 * h * BULGE.back); W.position.y = L.SEA + BULGE.sink;
        W.rotation.y = d0 > 0 ? yaw : yaw + Math.PI;
        const bob = 1 + Math.sin(performance.now() * 0.004 + e.bow) * 0.06;
        W.scale.x = h * BULGE.wide; W.scale.z = h * BULGE.long; W.scale.y = h * BULGE.high * e.lift * bob;
        // Spray thrown up off the crest when she drives hard.
        if (e.lift > BULGE.sprayFrom) {
          e.spray += dt * BULGE.spray * (e.lift - BULGE.sprayFrom) * (1 + h);
          for (; e.spray >= 1; e.spray--) {
            const side = Math.random() < 0.5 ? -1 : 1, ox = hz * side, oz = -hx * side, out = 1 + Math.random() * 2.2, up = 1.6 + Math.random() * 2.6 * e.lift * (0.6 + h * 0.4);
            fx.spawnParticle(SPRAY_BITS[(Math.random() * SPRAY_BITS.length) | 0], x + hx * fore + ox * h * 0.4, L.SEA + 0.2 + h * 0.1, z + hz * fore + oz * h * 0.4, ox * out + hx * speed * 0.4, up, oz * out + hz * speed * 0.4, 0.5 + Math.random() * 0.4, 6, 9, L.SEA);
          }
        }
      }
      if (speed < FOAM.min) continue;
      const d = v > 0 ? 1 : -1, h = e.half, k = Math.min(1, speed / (FOAM.full + h)), go = Math.abs(way);
      // Astern: foam where the boat has just been.
      e.trail += go;
      if (e.trail >= FOAM.trail * h) {
        e.trail = 0;
        const back = d > 0 ? -e.stern : e.bow, jit = (Math.random() - 0.5) * h * 0.4;
        foamPuff(s, x + hx * back + hz * jit, z + hz * back - hx * jit, 0, 0, FOAM.size * h, FOAM.spread * h, FOAM.life + FOAM.lifeBeam * h, FOAM.alpha * k);
      }
      // Ahead: a wave thrown off either side of a rowboat's stem.
      e.head += go;
      if (e.wave && e.head >= FOAM.bow * h) {
        e.head = 0;
        const fore = d > 0 ? e.bow : -e.stern, cx = x + hx * fore, cz = z + hz * fore, push = speed * FOAM.out + 0.3, life = FOAM.bowLife + FOAM.bowLifeBeam * h;
        for (const side of [-1, 1]) {
          const ox = hz * side, oz = -hx * side;
          foamPuff(s, cx + ox * h * 0.5, cz + oz * h * 0.5, ox * push, oz * push, FOAM.bowSize * h, FOAM.bowSpread * h, life, FOAM.bowAlpha * k);
        }
      }
    }
    const drag = Math.exp(-FOAM.drag * dt);
    for (let i = 0; i < s.puffs.length; i++) {
      const p = s.puffs[i];
      if (!p.n.visible) continue;
      p.t += dt;
      if (p.t >= p.life) { p.n.visible = false; continue; }
      p.x += p.vx * dt; p.z += p.vz * dt; p.vx *= drag; p.vz *= drag;
      const k = p.t / p.life, size = p.s0 + (p.s1 - p.s0) * (1 - (1 - k) * (1 - k));
      p.n.position.x = p.x; p.n.position.z = p.z; p.n.scale.x = p.n.scale.y = size;
      p.n.smokeOpacity = p.a * Math.min(1, p.t * 6) * (1 - k) * (1 - k);
    }
  };

  // The lights this frame: every lamp at its level, the nearest to whoever walks first, so each tier keeps those.
  const lightUp = (s, dt, elapsed, fx0, fz0, fy0 = 0) => {
    const lamps = s.lamps, order = s.order, L8 = RENDER_OPTS.lights;
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i], d = Math.hypot(l.x - fx0, (l.y - 1.5 - fy0) * 1.5, l.z - fz0);
      if (l.wake && d < WAKE) l.want = 1;
      l.level += (l.want - l.level) * Math.min(1, dt * WAKE_EASE);
      if (l.glass) l.glass.glow = l.wake ? UNLIT + (1 - UNLIT) * l.level : 1;
      l.key = l.level > 0.08 ? d : 1e9;
    }
    for (let i = 1; i < order.length; i++) {
      const v = order[i], key = lamps[v].key;
      let j = i - 1;
      while (j >= 0 && lamps[order[j]].key > key) { order[j + 1] = order[j]; j--; }
      order[j + 1] = v;
    }
    let n = 0;
    for (let i = 0; i < order.length && n < BL.glRenderer.POINT_LIGHT_CAPACITY; i++) {
      const l = lamps[order[i]];
      if (l.key >= 1e9) break;
      const k = l.level * (0.9 + Math.sin(elapsed * 9.3 + l.phase) * 0.06 + Math.sin(elapsed * 23.7 + l.phase * 3.1) * 0.04), o = n++ * 8;
      L8[o] = l.x; L8[o + 1] = l.y; L8[o + 2] = l.z; L8[o + 3] = l.reach; L8[o + 4] = l.tint[0] * k; L8[o + 5] = l.tint[1] * k; L8[o + 6] = l.tint[2] * k; L8[o + 7] = 0;
    }
    RENDER_OPTS.lightCount = n;
  };

  const groundFor = (x, z, feet = 0) => L.supportAt(x, z, feet);
  const walkableFor = (ax, az, bx, bz, y, height, actor) => L.walkClear(ax, az, bx, bz, y, actor.bodyRadius || 0.35);
  // In the air: over everything, the castle's stone by its tops.
  const flyableFor = (ax, az, bx, bz, y, height, actor) => L.flyClear(ax, az, bx, bz, y, actor.bodyRadius || 0.35);
  const jetpackStatus = (cave) => {
    JETPACK_HUD.owned = !!cave?.jetpackOwned; JETPACK_HUD.equipped = !!cave?.jet; JETPACK_HUD.fuel = cave?.jetFuel ?? 1; JETPACK_HUD.blocked = false;
    return JETPACK_HUD;
  };
  const toggleJetpack = () => {
    const cave = people && people.player;
    if (!cave || !cave.jetpackOwned || leaving) return false;
    if (cave.jet) { people.removeJetpack(cave); hud.toast("Jetpack off"); }
    else if (people.wearJetpack(cave, BL.hubModels.jetpack(), BL.hubModels.jetFlame())) hud.toast("Jetpack on!");
    else return false;
    pilot.showAct();
    return true;
  };
  // Where a traveller stands on arriving: out of ₿IFRÖST's arch, out of the keep's great door, or out of a tower's.
  const arrivalFor = (place, r, boot = false) => {
    if (boot) {
      const q = new URLSearchParams(location.search);
      if (q.get("debug") === "1" && q.get("castle") === "shipyard") return { x: L.SHIPYARD.quay.x1 - 3, y: L.SHIPYARD.y, z: L.WEST.z, yaw: -Math.PI / 2 };
      if (LANES_TEST) return L.CITADEL_ARRIVE;
      if (q.get("debug") === "1" && q.get("castle") === "shipwars") return { x: L.ARMORY.quay.x0 + 3, y: L.ARMORY.y, z: L.WEST.z, yaw: Math.PI / 2 };
      if (q.get("debug") === "1" && q.get("castle") === "storj") return { x: L.STORJ.dock.quay.x1 - 3, y: L.STORJ.dock.y, z: L.STORJ.z + 6, yaw: Math.PI / 2 };
      if (q.get("debug") === "1" && q.get("castle") === "outpost") { const P = L.OUTPOST.arms[1].pier; return { x: P.x1 - 2, y: L.OUTPOST.dock.y, z: (P.z0 + P.z1) / 2, yaw: -Math.PI / 2 }; }
      if (q.get("debug") === "1" && (q.get("castle") === "volcano" || q.get("castle") === "bigbtc")) return { x: L.VOLCANO.dock.quay.x0 + 2.5, y: L.VOLCANO.dock.y, z: L.VOLCANO.z - 4, yaw: Math.PI / 2 };
      if (q.get("debug") === "1" && q.has("castle") && q.get("castle") !== "0" && !FIRST_TEST) return { x: 0, y: QUAY.y, z: (QUAY.z0 + QUAY.z1) / 2, yaw: Math.PI };
    }
    if (place === "door") return { x: YARD.door.x, z: YARD.door.z + 3.0, yaw: 0 };
    // One who has been before (`firstVisit`) steps out of the Citadel's arch at the head of the sea stair, facing the
    // castle; a first visit, out of the islet's, to row across.
    if ((!place || place === "islet") && !firstVisit()) return L.CITADEL_ARRIVE;
    // Called out of the halls to a ShipWars match: on its dock, till they are put aboard.
    if (place === "shipwars") return { x: L.SHIPWARS.land.x, y: L.SHIPWARS.y, z: L.SHIPWARS.land.z, yaw: Math.PI / 2 };
    // Back out of the volcano's cave, at its mouth, looking out over the court.
    if (place === "cave") return { x: L.VOLCANO.mouth.enter - 3.6, y: L.VOLCANO.court.y, z: L.VOLCANO.z, yaw: -Math.PI / 2 };
    // Back up out of Cold Storj's great cave, on its quay before the mouth, looking out down the river.
    if (place === "storj-0") return { x: L.STORJ.mouth.x + 3, y: L.STORJ.mouth.y, z: L.STORJ.mouth.z, yaw: Math.PI / 2 };
    // Struck down on Cold Storj or in its caves: on its dock's quay, at the foot of the bridge in, facing up it.
    if (place === "storj-dock") return { x: L.STORJ.dock.quay.x0 + 10, y: L.STORJ.dock.y, z: L.STORJ.z, yaw: -Math.PI / 2 };
    // Out of the Citadel Dice's portal, thrown in the halls.
    if (place === "citadel-die") return L.CITADEL_DICE;
    // Fallen off the halls' rooftop: on into the yard from where it went over, still in the air.
    if (place === "drop" && world.keepDrop) { const d = world.keepDrop; world.keepDrop = null; return d; }
    // Up the tower's stair into its gallery: on the stair head coming up through its floor, looking up it at the
    // cannon and out of the opening.
    const up = /^gallery-(\d+)$/.exec(place || ""), g = up && L.GALLERIES[+up[1]];
    if (g) {
      const W = L.GALLERY.well, along = W.arrive - g.inner, x = g.x + Math.sin(g.yaw) * along, z = g.z + Math.cos(g.yaw) * along;
      // The view close behind and over the climber's head, looking up the steps at the cannon.
      return { x, y: L.wellAt(x, z, g.floor - 1), z, yaw: g.yaw, pitch: 0.3, dist: 3.5 };
    }
    const m = /^tower-(\d+)$/.exec(place || ""), d = m && TOWER_DOORS[+m[1]];
    if (d) { const out = d.front + r + 2.4; return { x: d.cx + d.dx * out, y: d.y || 0, z: d.cz + d.dz * out, yaw: Math.atan2(d.dx, d.dz) }; }
    return ARRIVE;
  };
  // Where a die's portal lets out (`DIE_OUT`, by its kind): the place, and the floor there.
  const DIE_OUT = { die: "storj-dock", cdie: "citadel-die" };
  const dieDock = (kind) => { const at = arrivalFor(DIE_OUT[kind], 0); return { ...at, y: L.supportAt(at.x, at.z, at.y + 0.5) }; };
  // Which door into the halls a body `r` across at (x, z) has walked into: the keep's great door or a tower's.
  const doorAt = (x, z, r, feet = 0) => {
    // The great door, from just before it; never from behind the keep.
    if (z - r < KEEP.front + 1.0 && z > KEEP.front - 3 && Math.abs(x - YARD.door.x) < 1.4) return "door";
    for (const d of TOWER_DOORS) {
      const ox = x - d.cx, oz = z - d.cz, out = ox * d.dx + oz * d.dz;
      if (out > 0 && out < d.front + 0.4 + r && Math.abs(ox * d.dz - oz * d.dx) < d.half && Math.abs(feet - (d.y || 0)) < 1) return `tower-${d.i}`;
    }
    return null;
  };
  // The view keeps over the ground and the water, inside the land, and out of the castle's stone: following someone on
  // the ground, inside the yard or in front of the gatehouse's face unless it is in the passage; and never inside a
  // wall, a tower or the keep.
  const clampTarget = (p) => {
    p.x = clamp(p.x, BOUNDS.x0 + 8, BOUNDS.x - 8); p.z = clamp(p.z, BOUNDS.z0 + 8, BOUNDS.z1 - 8); p.y = clamp(p.y, L.SEA + 0.5, 85);
  };
  const clampCamera = (p) => {
    p.x = clamp(p.x, BOUNDS.x0 + 4, BOUNDS.x - 4); p.z = clamp(p.z, BOUNDS.z0 + 4, BOUNDS.z1 - 4);
    // In the main gate's passage, or under the west or east gate's arch.
    const inPassage = (Math.abs(p.x) < GATE.passage - 0.5 && p.y < GATE.spring + 2.2) || (p.z < CZ - YARD.halfZ + 1 && p.z > CZ - CASTLE.halfZ - 1 && p.y < L.westArchTop(p.x * 1.1) - 0.2) || (Math.abs(p.x) > YARD.half - 1 && Math.abs(p.x) < CASTLE.half + 1 && p.y < L.westArchTop((p.z - L.WEST.z) * 1.1) - 0.2);
    const who = avatar ? avatar.root.position : null, low = !!who && who.y - avatar.baseY < 6;
    if (who && low && L.inYard(who.x, who.z, -1)) {
      // Following someone in the yard, it stays inside the curtain and out of the keep's stone.
      p.x = clamp(p.x, -YARD.half + 0.5, YARD.half - 0.5); p.z = Math.max(p.z, CZ - YARD.halfZ + 0.5);
      if (!inPassage) p.z = Math.min(p.z, GATE.back - 0.6);
      const kx = p.x - KEEP.x, kz = p.z - KEEP.z, kd = Math.hypot(kx, kz), out = KEEP.r + 0.7;
      if (kd < out && p.y < KEEP.roof + KEEP.arcade + 6) { const k = out / (kd || 1); p.x = KEEP.x + kx * k; p.z = KEEP.z + (kd ? kz : 1) * k; }
    } else if (who && low && who.z > GATE.front && Math.abs(who.x) < CASTLE.half + 8 && p.z < GATE.front + 0.7 && Math.abs(p.x) < CASTLE.half + 8 && p.y < 60 && !inPassage) p.z = GATE.front + 0.7;
    // Following someone up on the keep's balconies or flying round it, the view stays out of the keep's stone rather
    // than rising over its spire.
    const kx = p.x - KEEP.x, kz = p.z - KEEP.z, kd = Math.hypot(kx, kz), balcony = who && who.y - avatar.baseY > L.BALCONY.floors[0] - 1 && kd < L.BALCONY.outer + 3 && p.y < KEEP.roof + KEEP.arcade;
    if (balcony && kd < KEEP.r + 0.7) { const k = (KEEP.r + 0.7) / (kd || 1); p.x = KEEP.x + kx * k; p.z = KEEP.z + (kd ? kz : 1) * k; }
    // Following someone in a tower's gallery, the view stays inside its wall and under its ceiling, or out through its
    // opening.
    const g = who && (L.galleryAt(who.x, who.z, who.y - avatar.baseY) || L.galleryAir(who.x, who.y - avatar.baseY + 0.1, who.z));
    if (g) {
      const gx = p.x - g.x, gz = p.z - g.z, gd = Math.hypot(gx, gz), lim = g.inner - 0.35;
      if (gd > lim && Math.abs(L.galleryAngle(g, p.x, p.z)) >= L.GALLERY.open - 0.1) { const k = lim / gd; p.x = g.x + gx * k; p.z = g.z + gz * k; }
      // On the stair head coming up through the floor, the view stands over the floor behind, looking over the climber.
      const low = who.y - avatar.baseY < g.floor - 0.2;
      if (gd <= g.r + 0.3 || Math.abs(L.galleryAngle(g, p.x, p.z)) < L.GALLERY.open) p.y = clamp(p.y, g.floor + (low ? 1.3 : 0.4), g.floor + L.GALLERY.height - 0.35);
    }
    const top = !L.inWard(p.x, p.z, 0.3) ? 0 : balcony ? L.wardTop(p.x, p.z, 0.3, false) : L.wardTop(p.x, p.z, 0.3);
    if (top > 0 && p.y < top + 0.4 && !inPassage && !L.galleryAir(p.x, p.y, p.z)) p.y = top + 0.4;
    // Over the west or east bridge and its stair the view keeps above the deck; following someone under one of its
    // arches, it keeps under the soffit instead.
    const B = L.WEST_BRIDGE, bx = L.fold(p.x);
    let way = -1e9;
    if (bx <= B.x0 && bx >= L.WEST_STAIR.x1 && Math.abs(p.z - B.z) <= B.halfW + 0.3) {
      const under = L.bridgeSoffit(bx), deck = L.wayY(bx);
      if (who && who.y - avatar.baseY < deck - B.thick && p.y < under) p.y = Math.min(p.y, under - 0.35);
      else way = deck;
    }
    // And over BIG BTC's wall and its stairs, or under its gate's soffit.
    const ring = L.bigBtcWalkY(p.x, p.z);
    if (ring !== null) {
      const under = L.bigBtcSoffit(p.x, p.z);
      if (who && who.y - avatar.baseY < ring - 2 && p.y < under) p.y = Math.min(p.y, under - 0.35);
      else way = ring;
    }
    const floor = Math.max(L.landTop(p.x, p.z), L.moatDist(p.x, p.z) < 0 ? MOAT.water : -1e9, Math.hypot(p.x - COURT.x, p.z - COURT.z) < COURT.r || L.inYard(p.x, p.z, 0) ? 0 : -1e9,
      L.stairsAt(p.x, p.z) ?? -1e9, L.deckAt(p.x, p.z) ?? -1e9, way);
    p.y = clamp(p.y, floor + 0.45, 90);
  };

  const enter = (ctx) => {
    scatterWait = 0;
    ({ renderer, game, world, go } = ctx);
    canvas = ctx.canvas;
    camera = createCamera({ fov: 55, near: 0.3, far: VIEW_END });
    root = createNode();
    hud = BL.hud.create({ signal: ctx.signal, roster: BL.contributors.activeRoster });
    health.show(world);
    // The level card, and a level gained: the beams under the visitor's Ooga, the chime, and its unlocks said; and
    // another player's level-up, told by the land's object, plays the same beams under theirs.
    levelCard.show({ beams: () => { if (scene && people) scene.foes.levelBeams(people.player); }, chime: () => { if (audio) audio.quest(); }, toast: (t) => hud.toast(t), player: () => people && people.player, menu: (on) => { if (pilot) pilot.setMenuOpen(on); } });
    BL.keepLink.onLevelUp = (id) => { const c = remotes && remotes.body(id); if (c && scene) scene.foes.levelBeams(c); };
    SWH.bind({ toast: (t) => hud.toast(t), menu: (on) => { if (pilot) pilot.setMenuOpen(on); }, click: () => { if (audio) audio.click(false); } });
    BL.keepMap.bind({ pose: () => { const c = people && people.player; return c ? { x: c.root.position.x, z: c.root.position.z, yaw: c.root.rotation.y } : null; }, menu: (on) => { if (pilot) pilot.setMenuOpen(on); } });
    questBook.show((on) => { if (pilot) pilot.setMenuOpen(on); }, world);
    hooks = {};
    input = BL.interact.create({ canvas, renderer, camera, hooks });
    pilot = BL.pilot.create({
      carry: true,
      // Tab opens the weapon wheel, the mouse left captured (`BL.keepArms.wheel`), unless at a ship's helm.
      tabKey: () => !(scene && (scene.sail || scene.manned || scene.gunner)) && arms.wheel(),
      holdMove: (cave) => BL.keepLoadupHold(scene && scene.foes, cave),
      renderer, canvas, camera, hud, presets: PRESETS, landing: "arrival", pitch: PITCH, dist: DIST,
      follow: FOLLOW, clampTarget, clampCamera: BL.pilot.lineClamp(clampCamera, () => pilot && pilot.orbit.target), ceilingAt: shipCeil, coarse: COARSE, mayPossess, jetpackStatus,
      close: { eyeHeight: 1.1, eyeRatio: 0.95, eyeForward: 0.16, pitch: [-1.35, 1.35], trailingDist: 4, orbitDist: 5, maxStep: 0.6, groundAt: groundFor },
      // The left button fires the cannon while one is manned.
      primaryAction: (down) => {
        if (scene && scene.sail) { if (down) fireSide(scene, scene.sail); return true; }
        if (scene && scene.gunner) { if (down) fireShipGun(scene); return true; }
        if (!scene || !scene.manned) return false;
        if (down) fireCannon(scene, scene.manned);
        return true;
      }
    });
    const tipFor = (hit) => {
      const o = hit.owner;
      if (o.kind === "keep-guard") return GUARD_TIPS[o.who];
      if (o.kind === "keep-crystal") return "Frey's orange crystal · take it";
      if (o.kind === "keep-swboard") return "ShipWars leaderboard · open it";
      if (o.kind === "keep-station") return `${RING_NAMES[o.station]} · step up to it to buy`;
      if (FOE_KINDS.has(o.kind)) return foeTip(o.kind);
      if (o.kind === "keep-piece") return PIECE_NAMES[o.piece] || "";
      if (o.kind === "keep-cannon") return "A cannon · man it from its turret's deck";
      if (o.kind === "keep-helm") {
        const w = scene && scene.fleet[o.index];
        if (w && w.sail.npc) return "A ship of the castle's fleet, at her duty";
        if (w && w.inst && !w.inst.own) return `${w.inst.name || "Another player"}'s ship · climb aboard to ride or man a gun`;
        if (w && w.at.stand) return "A ship of the shipyard · put out your own from a dock's rowboat ring";
        return "Your ship's helm · take it to sail her and fire her guns";
      }
      if (o.kind === "keep-ferry") { const f = scene && scene.ferries[o.index]; return f && f.stand ? "A rowboat · stand in its white ring to choose a ship or join another player's" : f && f.state === "moored" ? "Your rowboat · sit in it and paddle wherever you like" : "Your rowboat"; }
      return o.kind === "keep-arch" ? "₿IFRÖST · the way back" : "";
    };
    Object.assign(hooks, {
      onHover: (hit, p) => {
        if (hit && tipFor(hit)) hud.tooltip.show(tipFor(hit), p.x, p.y);
        else hud.tooltip.hide();
      },
      onHoverMove: (hit, p) => { if (tipFor(hit)) hud.tooltip.show(tipFor(hit), p.x, p.y); },
      onTap: (hit) => {
        if ((!hit || !TAPPED.has(hit.owner.kind)) && strike && strike.tap()) return;
        if (!hit) return;
        const o = hit.owner;
        if (o.kind === "keep-arch") return hud.toast("Walk through the arch to go back to ₿IFRÖST");
        if (o.kind === "keep-helm") {
          const w = scene.fleet[o.index], p = pilot.player && pilot.player.root.position;
          if (scene.sail === w) fireSide(scene, w);
          else if (p && nearHelm(p.x, p.z, p.y - pilot.player.baseY) === w) takeHelm(w);
          else hud.toast("Walk up to the wheel to take the helm");
          return;
        }
        if (o.kind === "keep-cannon") {
          const cave = pilot.player, p = cave && cave.root.position, c = scene.cannons[o.index];
          if (scene.manned === c) fireCannon(scene, c);
          else if (p && nearCannon(p.x, p.z, p.y - cave.baseY) === c) manCannon(c);
          else hud.toast("Climb the turret's ladder to man its cannon");
          return;
        }
        if (o.kind === "keep-ferry") {
          const p = pilot.player && pilot.player.root.position;
          const f = scene.ferries[o.index], near = p && nearBoat(p.x, p.z, p.y - pilot.player.baseY);
          if (near === f) board(f);
          else if (f.state === "moored") hud.toast(f.stand ? "Stand in the white ring on the dock to board the boat" : "Walk up beside the boat to board it");
          return;
        }
        if (o.kind === "keep-guard") {
          const p = pilot.player && pilot.player.root.position, g = p && nearGuard(p.x, p.z, p.y - pilot.player.baseY);
          return g ? talkTo(g) : guardSpeak(o.who);
        }
        if (o.kind === "keep-swboard") { if (pilot && !talk.open && !yard.shown && !boatMenu.shown) SWH.openBoard(scene.swBoard.board); return; }
        if (o.kind === "keep-station") {
          const p = pilot.player && pilot.player.root.position, at = p && atStation(p.x, p.z, p.y - pilot.player.baseY);
          if (at === o.station) openStation(o.station);
          else hud.toast(`Step up to it: ${RING_NAMES[o.station]}`);
          return;
        }
        if (o.kind === "keep-crystal") {
          const p = pilot.player && pilot.player.root.position;
          if (p && Math.hypot(p.x - L.CRYSTAL.x, p.z - L.CRYSTAL.z) < L.CRYSTAL.reach) takeCrystal();
          else hud.toast("Walk up to the crystal to take it");
          return;
        }
      },
      ...pilot.hooks,
      // A quick second click (a chain's next cut) is a strike too, not the view's double tap.
      onDoubleTap: (hit) => { if ((!hit || !TAPPED.has(hit.owner.kind)) && strike && strike.tap()) return; pilot.hooks.onDoubleTap(hit); },
      // At a ship's helm, scrolling out from the shoulder goes up into the view from above (`helmZoom`).
      onZoom: (factor, ...rest) => { if (!helmZoom(factor)) pilot.hooks.onZoom(factor, ...rest); }
    });
    hud.setDestinations(Object.keys(VIEW_NAMES), VIEW_NAMES);
    hud.setAreaLabel("Valhodl");
    hud.el.modeDestination.title = "Valhodl · choose a viewpoint";
    hud.el.modeDestinationLabel.textContent = "Valhodl views. Open Map to choose a viewpoint";
    const presetView = (name) => {
      if (leaving || !VIEW_NAMES[name]) return false;
      pilot.goPreset(name);
      hud.setDetachedView(name, true);
      return true;
    };
    hud.onAction((action, value) => {
      if (action === "leave") hud.toast("Walk through the portal to return to ₿IFRÖST.");
      else if (action === "reset-view") pilot.resetCamera();
      else if (action === "act") pilot.action();
      else if (action === "jetpack-toggle") toggleJetpack();
      else if (action.startsWith("weapon-")) pilot.weaponAction(action);
      else if (action === "mode-preset") return presetView(value);
      else if (!leaving && action.startsWith("mode-")) pilot.modeAction(action);
    });
    fx = BL.fx.create({ root, input, hooks, hud, game, world, renderer, camera, overlay: ctx.overlay, tickerAt: { x: 0, y: 7, z: 20 }, speech: BL.keepSpeech });
    scene = build();
    // Back out of the keep, the island already named stays named; any other arrival names where it lands.
    scene.area = ctx.from === "keephalls" ? world.keepArea || null : null;
    // Escape with the mouse held captured is the browser's (it lets the cursor go, the key never reaching the page): a
    // loadup under way is cut short as the cursor comes free, as Escape does.
    // And a cannon manned (a tower's or a ship's) is let go of as the cursor comes free, as Escape does.
    document.addEventListener("pointerlockchange", () => {
      if (document.pointerLockElement || !scene) return;
      if (scene.foes && scene.foes.loading) scene.foes.cancelLoad();
      // Off a ship's gun near a dock it is onto the dock, unless a window or another program took the cursor.
      if (scene.gunner) { if (!document.hasFocus() || document.querySelector("dialog[open]") || !exitToDock()) leaveShipGun(); }
      else if (scene.manned) leaveCannon();
    }, { signal: ctx.signal });
    cannonLeave().addEventListener("click", () => { if (!leaveHelm(true) && !leaveShipGun()) leaveCannon(); cannonLeave().blur(); }, { signal: ctx.signal });
    { const note = document.getElementById("keep-dock-note"); note.addEventListener("click", () => { note.blur(); exitToDock(); }, { signal: ctx.signal }); }
    { const note = document.getElementById("keep-speak-note"); note.addEventListener("click", () => {
      note.blur();
      const p = pilot && pilot.player && pilot.player.root.position, g = p && nearGuard(p.x, p.z, p.y - pilot.player.baseY);
      if (g) talkTo(g);
    }, { signal: ctx.signal }); }
    // The pointer over the view, for a ship's helm (`helmMark`): where it lies, and a click or tap that is no drag.
    MOUSE.seen = false;
    canvas.addEventListener("pointermove", (e) => helmPointer(e, false), { signal: ctx.signal });
    canvas.addEventListener("pointerdown", (e) => helmPointer(e, true), { signal: ctx.signal });
    canvas.addEventListener("pointerup", helmClick, { signal: ctx.signal });
    strike = carryStrike(canvas, ctx.signal, pilot);

    // The visitor's Ooga: `character=` on a page that opens here, else the one handed over, else their own.
    const roster = BL.contributors.roster;
    const asked = ctx.from === null ? new URLSearchParams(location.search).get("character")?.trim().toLowerCase() : null;
    const named = asked ? roster.find((c) => c.name.toLowerCase() === asked) : null, assigned = BL.net.preferredCharacter();
    // While the land is being built, a debug page with no `character=` plays rules-without-rulers (`TEST_PLAYER`).
    const testing = ctx.from === null && new URLSearchParams(location.search).get("debug") === "1" ? roster.find((c) => c.name === TEST_PLAYER) : null;
    const picked = named || world.pilot && roster.find((c) => c.name === world.pilot) || testing || assigned && roster.find((c) => c.name === assigned.handle) || null;
    const playerName = picked && !BL.net.mayDrive(picked.name) ? picked.name : null;
    world.pilot = null;
    if (playerName) {
      playerWorld = { level: 0, weapons: world.weapons, magazine: world.magazine };
      const shared = { headCeiling: L.shipCeiling, root, input, hud, game, world: playerWorld, playerName, weaponsEnabled: true, fx, onSwing: (cave, charge, step) => scene && scene.foes.swung(cave, charge, step), onCast: (cave, charge) => scene && (scene.die.cast(cave, shared.aimTarget) || scene.foes.cast(cave, charge, shared.aimTarget)), onSpell: (cave, phase, lead) => scene && scene.foes && scene.foes.spell(cave, phase, lead), viewYaw: 0, outsideActors: () => remotes ? remotes.actors() : NO_ACTORS, outsideActorHeight: BL.remotePlayers.BODY_HEIGHT,
        groundAt: groundFor, walkable: walkableFor, flyable: flyableFor, ceilingAt: shipCeil, deckAt: (x, z, feet) => { const w = scene && deckOf(scene, x, z, feet); return w ? w.at : null; }, jetpackAllowed: () => true,
        ladders: L.LADDERS,
        useNear: (x, z, reach, feet = 0) => {
          // Held still by a loadup: Space neither jumps nor uses anything (with a jetpack on, it flies).
          if (scene && scene.foes && scene.foes.loading) return !(pilot.player && pilot.player.jet);
          const guard = feet < L.LOW ? nearGuard(x, z, feet) : null;
          if (guard) return talkTo(guard);
          const station = atStation(x, z, feet);
          if (station) return openStation(station);
          const boat = nearBoat(x, z, feet);
          if (boat) return board(boat);
          const side = nearJoin(x, z, feet);
          if (side >= 0) return openShipWars(side);
          if (feet < L.LOW && scene && scene.crystal.visible && Math.hypot(x - L.CRYSTAL.x, z - L.CRYSTAL.z) < L.CRYSTAL.reach) return takeCrystal();
          const gun = nearCannon(x, z, feet);
          if (gun) return manCannon(gun);
          const wheel = nearHelm(x, z, feet);
          if (wheel) return takeHelm(wheel);
          const shipGun = nearShipGun(x, z, feet);
          if (shipGun) return manShipGun(shipGun.w, shipGun.i);
          const mend = nearRepair(x, z, feet);
          if (mend || (scene && scene.repair.w)) return toggleRepair(mend);
          return COARSE && exitToDock();
        } };
      people = shared.crew = BL.crew.create(shared);
      world.weapons = playerWorld.weapons;
      world.magazine = playerWorld.magazine;
      pilot.bind(shared);
      avatar = people.cavemen.get(playerName);
      const at = arrivalFor(ctx.place, avatar.bodyRadius || 0.4, ctx.from === null);
      scene.nameAt = scene.first ? NAME_AFTER : -1;
      Object.assign(avatar.root.position, { x: at.x, y: avatar.baseY + (at.y || 0), z: at.z });
      // The whole island is open to a jetpack, worn from the moment of arriving.
      people.setJetpackOwnership(avatar, true, BL.hubModels.jetpack(), BL.hubModels.jetFlame());
      people.wearJetpack(avatar, BL.hubModels.jetpack(), BL.hubModels.jetFlame());
      avatar.root.rotation.y = at.yaw;
      // In as it left ₿IFRÖST: view and combat (pilot.js `arrive`). What it came in with waits parked until it
      // leaves; the land's own weapons, bought of the armory's merchant, are its only ones (`arms`).
      pilot.arrive(avatar);
      people.parkWeapons(avatar);
      arms.bind(people, avatar, () => pilot && pilot.refreshCombat(), () => audio, (m) => hud && hud.toast(m));
      pilot.refreshCombat();
      // A page that opens here (a reload too) starts on the islet before the arch, never where the tab last stood.
      pilot.navigate({ position: { x: at.x, y: at.y || 0, z: at.z }, yaw: at.yaw - Math.PI, pitch: at.pitch ?? 0.2, dist: at.dist ?? 5.5 });
    }
    unsubscribeAccount = BL.net.subscribe(accountChanged);
    remotes = BL.remotePlayers.create({ root, crew: people, fx, visible: (rec) => yardZone(rec.zone), posed: (cave, feet, rec, dt) => { seatRemote(cave, rec, dt); remoteArms.pose(cave, rec, dt, people); if (scene) { scene.foes.burnOther(cave, dt); scene.foes.liftOther(cave); } } });
    // Another player's attack: their Ooga swings it, and its effects play here for the look alone.
    BL.keepLink.onSea = seaEvent;
    BL.keepLink.onLand = (e) => { if (scene && scene.foes) scene.foes.land(e); };
    unRelay = BL.keepLink.onRelay((id, m) => {
      if (m.t === "shot") { if (scene && scene.balls) echoShot(scene, m); return; }
      if (m.t === "mend") { crewMended(scene, id, m); return; }
      if (m.t === "deck" || m.t === "gun") crewHeard(id, m);
      if (m.t === "deck") { deckHeard(id, m); return; }
      if (m.t !== "atk" || !remotes || !scene) return;
      // A portal's shutting is heard even once whoever went through it is gone from here.
      if (m.k === "portalshut") { scene.die.echo(id, null, m); return; }
      const body = remotes.body(id); if (!body) return; remoteArms.strike(body, m); if (BL.keepDie.is(m.w)) scene.die.echo(id, body, m); else scene.foes.echo(body, m);
    });
    footsteps = BL.footsteps.create();
    audio = BL.keepAudio.create();
    BL.keepNow.show();
    clock = 0;
    // The land's own object, joined only now.
    BL.keepLink.open(null);
    { const p = avatar ? avatar.root.position : ARRIVE; lightUp(scene, 0, 0, p.x, p.z); }
    if (avatar) { const p = avatar.root.position; scene.safe = { x: p.x, y: p.y - avatar.baseY, z: p.z }; scene.archX = p.x; scene.archZ = p.z; }
    // Out of a die's portal, walked into in the halls (`keepDieOut` which die's).
    if (avatar && world.keepDieOut && ctx.place === DIE_OUT[world.keepDieOut]) { const at = dieDock(world.keepDieOut); scene.die.arrive(at.x, at.y, at.z, at.yaw, world.keepDieOut); }
    world.keepDieOut = null;
    leaving = false;
    actPrompt = false;

    keepScene.root = root;
    keepScene.camera = camera;
    keepScene.input = input;
    // The scenery is packed at idle, now everything stands (keep-pack.js).
    BL.keepPack.start(root);
    keepScene.debug = {
      hud, camera, controls: pilot.controls, pilot, crew: people, cavemen: people ? people.cavemen : null,
      keep: { mayShow, bobCandles: (t) => bobCandles(scene, t), get scene() { return scene; }, get avatar() { return avatar; }, spawn: (kind, ahead = 6) => { const S = FOE_KINDS.get(kind), p = avatar && avatar.root.position; if (!S || !p) return false; const yaw = avatar.root.rotation.y; scene.foes.add({ ...S, chase: "near", post: { x: p.x + Math.sin(yaw) * ahead, z: p.z + Math.cos(yaw) * ahead, y: p.y - avatar.baseY, yaw: yaw + Math.PI } }); return true; }, get audio() { return audio; }, get ferry() { return scene && scene.ferry; }, get ships() { return scene && scene.ships; }, get wakes() { return scene && scene.wakes; }, foul: (i, x, z, yaw) => shipFoul(scene.ships[i], x, z, yaw, scene), board, helm: (i) => takeHelm(scene.fleet[i]), leaveHelm: () => leaveHelm(), strike: () => skyStrike(scene) }
    };
  };

  // Lightning in the sky over the land now and then, silent: a bolt far off over the sea and the whole night lit for a
  // moment, flickering twice, somewhere within `ahead` rad of where the view looks. One every `every` s at random (two and a half to seven and a half minutes), counted on the page's clock
  // across the yard's visits (`world.keepSkyStrike`, the moment of the next), so going in and out of the keep does not
  // put it off. The bolt stands `far` m off the view in a random direction, `tall` m from the sea up into the clouds;
  // the flash lifts the sky, the haze and the light by `lift` at its height, `flash` s in all. On a debug page
  // `skybolt=N` strikes every N s instead.
  // The land's object (worker/src/games/keep.js) over game-net.js, one socket for the page's whole time in Valhodl,
  // its yard and its halls alike: each scene `open`s it with what it does with the state it is sent, `here(dt)` once a
  // frame tells the object this page is still in the land every few minutes (which keeps what has been opened), `handoff()`
  // as one Valhodl scene goes to the other keeps it open across the switch, and `leave()` in each scene's `leave` closes
  // it unless a handoff is under way or the next scene, Valhodl's other, opens it again in the same task (the director
  // leaves one scene and enters the next together, so the close waits a microtask for that). `drop()` lets go of one
  // the object refused.
  // The land's object also carries each player's level (worker/src/games/keep.js `lv`): this page says its own as it
  // comes, when it levels and with each `here`, and hears everyone's (`levelOf`, by account id), a rise in someone's
  // count of level-ups calling `onLevelUp(id)` so their beams play here too.
  BL.keepLink = (() => {
    let net = null, onState = null, handing = false, since = 0, closing = false, told = false, fullTold = false, onLevelUp = null, armed = null, shipsHeard = false, retold = -Infinity;
    const levels = new Map(), ups = new Map();
    // What the other players do that this page shows (`relay`): every ship and rowboat in the land, this page's own
    // among them (`ships`, by `owner:kind`, as the object keeps them), the gun of someone's ship each player mans
    // (`guns`, by the gunner's account), and each one's weapon, as last heard (from the relays and the state a page
    // gets as it comes in), and each attack and ball handed to whoever listens (`onRelay`).
    const ships = new Map(), guns = new Map(), arms = new Map(), listeners = new Set();
    // The land's enemy ships as the object runs them (`sea`: a row a raider, and its latest events): the rows as last
    // heard and when, and each event not yet played handed once to `onSea` (by its number, `seaSeq`).
    let seaRows = null, seaAt = 0, seaSeq = 0, seaPrimed = false, onSea = null;
    // The land's enemies as the object runs them (`land`, keep-foes-sim.js): a row an enemy near anyone, by its index,
    // as last heard and when, and each new event handed once to `onLand`. Where this page's visitor stands goes to it a
    // few times a second while they are on foot in the yard (`stand`), and their blows on those enemies (`fhit`).
    const landRows = new Map();
    let landAt = 0, landSeq = 0, landPrimed = false, onLand = null, standT = 0, standing = false;
    // Where the object needs to know the visitor stands: within `STIR` m of a shared enemy's post (past keep-foes-sim.js
    // `AWAKE`, so it wakes there), or of the ShipWars dock. Elsewhere it is told nothing and may
    // sleep.
    const STIR = BL.keepFoesSim.AWAKE + 20, POSTS = BL.keepFoesSim.posts().map((q) => q.post), DOCK = L.SHIPWARS.board;
    const stirs = (x, z) => {
      // Whoever an enemy is after, wherever they have led it.
      const me = BL.net.state.me;
      if (me) for (const r of landRows.values()) if (r[10] === me.id) return true;
      if (Math.hypot(x - DOCK.x, z - DOCK.z) < 100) return true;
      // And near a battle, to be sent all of it.
      if (sw.fought && swDepth(x, z, SWV.arenaSeen) > 0) return true;
      for (let i = 0; i < POSTS.length; i++) if (Math.abs(POSTS[i].x - x) < STIR && Math.abs(POSTS[i].z - z) < STIR) return true;
      return false;
    };
    // The caves' beneath Cold Storj (keep-beneath-foes.js) as the object last sent them, only while this page's visitor
    // is down there: their rows, and each new event handed once to `onCave(e)`. Coming down again starts from the next
    // event heard.
    const caveRows = new Map();
    let caveBoss = null, caveAt = -Infinity, caveSeq = 0, cavePrimed = false, onCave = null, caveT = 0, caveOn = false;
    const caveHeard = (c) => {
      if (!c || !Array.isArray(c.rows) || !Array.isArray(c.ev)) { cavePrimed = false; return; }
      const first = !cavePrimed;
      cavePrimed = true; caveAt = performance.now();
      caveRows.clear();
      for (const r of c.rows) if (Array.isArray(r) && r.length === 12) caveRows.set(r[0], r);
      const B = c.boss;
      caveBoss = B && Number.isInteger(B.p) && Number.isFinite(B.t) && Number.isFinite(B.max) && Array.isArray(B.dice) && Array.isArray(B.owed) && Array.isArray(B.who) ? B : null;
      for (const e of c.ev) { if (!Array.isArray(e) || !(e[0] > caveSeq)) continue; caveSeq = e[0]; if (!first && onCave) onCave(e); }
    };
    // ShipWars as the object last sent it (`sw`, src/js/keep-shipwars.js `state`) and its leaderboard (`swb`).
    let swState = null, swAt = 0, swBoard = null, swBoardKey = "", swBoardV = 0, swDue = null;
    const landHeard = (land) => {
      if (!land || !Array.isArray(land.rows)) return;
      landRows.clear();
      for (const r of land.rows) if (Array.isArray(r) && r.length === 12) landRows.set(r[0], r);
      landAt = performance.now();
      if (!Array.isArray(land.ev)) return;
      // The first state heard (with events or none) only sets where this page starts; every event after it plays.
      const first = !landPrimed;
      landPrimed = true;
      for (const e of land.ev) {
        if (!Array.isArray(e) || !(e[0] > landSeq)) continue;
        landSeq = e[0];
        if (!first && onLand) onLand(e);
      }
    };
    const seaHeard = (sea) => {
      if (!sea || !Array.isArray(sea.rows)) return;
      seaRows = sea.rows; seaAt = performance.now();
      if (!Array.isArray(sea.ev)) return;
      const first = !seaPrimed;
      seaPrimed = true;
      for (const e of sea.ev) {
        if (!Array.isArray(e) || !(e[0] > seaSeq)) continue;
        seaSeq = e[0];
        // Events from before this page came are not played (a fire long landed, a sinking long over).
        if (!first && onSea) onSea(e);
      }
    };
    // A point mended on someone's ship (by a crewmate here or on another page): on her row until her owner says.
    const mended = (key, n) => { const row = ships.get(key); if (row && row.sink < 0) row.hp = Math.min(row.max || 30, row.hp + n); };
    const relayed = (id, m) => {
      if (m.t === "ship") {
        const key = id + ":" + m.k, was = ships.get(key);
        if (m.off) ships.delete(key);
        else ships.set(key, { owner: id, k: m.k, x: m.x, z: m.z, yaw: m.yaw, v: m.v, hp: m.hp, max: m.max || 30, sink: m.sink, helm: !!m.helm, name: was ? was.name : "", dm: m.dm || null });
      }
      else if (m.t === "mend") mended(m.o + ":" + m.k, m.n);
      else if (m.t === "gun") { if (m.off) guns.delete(id); else guns.set(id, { o: m.o, k: m.k, g: m.g }); }
      else if (m.t === "arm") { if (m.id) arms.set(id, m); else arms.delete(id); }
      for (const fn of listeners) fn(id, m);
    };
    const roster = (s) => {
      if (Array.isArray(s.ships)) { ships.clear(); for (const r of s.ships) if (Array.isArray(r) && r.length >= 10) ships.set(r[0] + ":" + r[1], { owner: r[0], k: r[1], x: r[2], z: r[3], yaw: r[4], v: r[5], hp: r[6], max: r[10] || 30, sink: r[7], helm: !!r[8], name: r[9] }); shipsHeard = true; }
      if (Array.isArray(s.guns)) { guns.clear(); for (const r of s.guns) if (Array.isArray(r) && r.length === 4) guns.set(r[0], { o: r[1], k: r[2], g: r[3] }); }
      if (Array.isArray(s.arms)) { arms.clear(); for (const r of s.arms) if (Array.isArray(r) && r.length === 3) arms.set(r[0], { t: "arm", id: r[1], level: r[2] }); }
    };
    const sendArm = () => { if (net && net.state === "live" && armed) net.send({ t: "arm", ...armed }); };
    const sendLevel = () => { if (net && net.state === "live") { net.send({ t: "lv", lv: BL.keepProgressStore.progress.level, posts: POSTS.length }); told = true; } };
    const heard = (s) => {
      if (!s) return;
      roster(s);
      if (s.sw && typeof s.sw === "object" && Array.isArray(s.sw.ships) && Array.isArray(s.sw.lobby) && Array.isArray(s.sw.who) && Array.isArray(s.sw.ev) && Array.isArray(s.sw.shards) && Array.isArray(s.sw.isles) && Array.isArray(s.sw.clouds) && Array.isArray(s.sw.mines) && Array.isArray(s.sw.boost)) { swState = s.sw; swAt = performance.now(); }
      // And what its last match owes this visitor (`due`), for as long as it does.
      { const d = s.swdue; swDue = d && typeof d === "object" && Number.isSafeInteger(d.n) && Array.isArray(d.score) && [d.f, d.winner, d.sinks, d.takes, d.part].every(Number.isFinite) ? d : null; }
      // The leaderboard compared as it arrives, so the frame only reads its version.
      if (s.swb && typeof s.swb === "object") { const key = JSON.stringify(s.swb); if (key !== swBoardKey) { swBoardKey = key; swBoard = s.swb; swBoardV++; } }
      seaHeard(s.sea);
      landHeard(s.land);
      caveHeard(s.cave);
      if (!Array.isArray(s.lv)) return;
      const me = BL.net.state.me && BL.net.state.me.id;
      // An object that slept or started again has forgotten this page's level and weapon: each told again.
      const lost = me && (!s.lv.some((r) => Array.isArray(r) && r[0] === me) || (armed && armed.id && Array.isArray(s.arms) && !s.arms.some((r) => Array.isArray(r) && r[0] === me)));
      if (lost && performance.now() - retold > 5000) { retold = performance.now(); sendArm(); sendLevel(); }
      levels.clear();
      for (const row of s.lv) {
        if (!Array.isArray(row) || row.length !== 3) continue;
        const [id, lv, n] = row;
        levels.set(id, lv);
        const was = ups.get(id);
        ups.set(id, n);
        if (was !== undefined && n > was && id !== me && onLevelUp) onLevelUp(id);
      }
    };
    const open = (fn) => {
      onState = fn; handing = false; closing = false;
      if (!net && BL.gameNet.offers("keep")) { net = BL.gameNet.open("keep", "keep", { state: (msg) => { if (!told) { sendLevel(); sendArm(); } heard(msg.s); if (onState) onState(msg); }, relay: relayed }); since = 0; told = false; }
      return net;
    };
    const here = (dt) => {
      // The object takes only so many pages: said once a visit, as the ships and enemies here are then this page's own.
      if (net && net.refused === "full" && !fullTold) { fullTold = true; BL.hud.toast("Valhodl is full. Until you come back, its ships and enemies are yours alone."); }
      if (!net || net.state !== "live" || (since += dt) < 240) return; since = 0; net.send({ t: "here" }); sendLevel(); sendArm();
    };
    const drop = () => { if (net) net.close(); net = null; fullTold = false; levels.clear(); ups.clear(); ships.clear(); guns.clear(); shipsHeard = false; arms.clear(); told = false; seaRows = null; seaSeq = 0; seaPrimed = false; caveRows.clear(); caveAt = -Infinity; caveSeq = 0; cavePrimed = false; caveOn = false; caveBoss = null; swState = null; swDue = null; landRows.clear(); landAt = 0; landSeq = 0; landPrimed = false; standing = false; };
    const handoff = () => { if (net) handing = true; };
    const leave = () => {
      onState = null;
      if (handing || !net) return;
      closing = true;
      queueMicrotask(() => { if (closing) { closing = false; drop(); } });
    };
    return { open, here, drop, handoff, leave, level: sendLevel, levelOf: (id) => levels.get(id) || 0, eachLevel: (fn) => levels.forEach(fn), set onLevelUp(fn) { onLevelUp = fn; }, get net() { return net; },
      /** Sends `fields` as a message of type `t` to the land, for the other pages: false while not open. */
      send: (t, fields) => { const sent = !!net && net.state === "live" && net.send({ t, ...fields }); if (sent && t === "swpaid") swDue = null; return sent; },
      /** The weapon in this visitor's hand (`{ id, level }`, null for none), told to the land now and on each join. */
      arm(a) { armed = a ? { id: a.id, level: a.level } : { id: null, level: 1 }; sendArm(); },
      /** Hears each message another player's page sends (`fn(id, m)`); returns the way to stop. */
      onRelay(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      /** Every ship and rowboat in the land as last heard (`fn(key, row)`, `row`: owner, k, x, z, yaw, v, hp, sink,
       *  helm, name), whether the object has said yet, the gun each player mans (`fn(id, { o, k, g })`), and the weapon
       *  each holds. */
      eachShip: (fn) => ships.forEach((m, key) => fn(key, m)), mended, get shipsHeard() { return shipsHeard; }, get shipsCount() { return ships.size; }, eachGun: (fn) => guns.forEach((m, id) => fn(id, m)), gunOf: (id) => guns.get(id) || null, armOf: (id) => arms.get(id) || null,
      /** The land's raiders' rows as the object last sent them, for as long as the link is live (sleeping, the object
       *  sends none, and the raiders lie where its last rows have them), else null (the page then runs its own). */
      get sea() { return seaRows && net && net.state === "live" ? seaRows : null; },
      /** ShipWars' match as the object last sent it, while that was within the last two seconds, else null; and its
       *  leaderboard as last heard. */
      get sw() { return swState && net && net.state === "live" && performance.now() - swAt < 2000 ? swState : null; },
      get swBoard() { return swBoard; },
      /** What its last match owes this visitor, until this page says it is paid (`swpaid`), or null. */
      get swDue() { return swDue; },
      get swBoardVersion() { return swBoardV; },
      /** Hears each new sea event (`fn([seq, kind, ...])`). */
      set onSea(fn) { onSea = fn; },
      /** Whether the object runs the land's enemies for this page now (its rows heard within the last two seconds). */
      get land() { return !!net && net.state === "live" && performance.now() - landAt < 2000; },
      /** The row of the shared enemy `f` (`[f, x, z, y, yaw, v, swing, cut, hp, dead, whom, flags]`), or null. */
      landRow: (f) => landRows.get(f) || null,
      /** How long ago the rows were heard, s. */
      get landAge() { return (performance.now() - landAt) / 1000; },
      /** Hears each new land event (`fn([seq, kind, ...])`). */
      set onLand(fn) { onLand = fn; },
      /** Where the visitor stands (their feet), told a few times a second where the land needs it (`stirs`); null once they are not on foot here. */
      stand(dt, x, y, z) {
        if (!net || net.state !== "live") return;
        if (x === null || !stirs(x, z)) { if (standing) { net.send({ t: "pos", off: 1 }); standing = false; } return; }
        if ((standT -= dt) > 0 && standing) return;
        standT = 0.25; standing = true;
        net.send({ t: "pos", x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, z: Math.round(z * 100) / 100 });
      },
      /** The caves' enemies: whether the object runs them for this page now, the row of `f` or null, how long ago the
       *  rows were heard (s), each new event (`fn([seq, kind, ...])`), where the visitor stands down there (their feet, a
       *  few times a second, null once they are not; `own`, whether they have an ice die), and a blow on one. */
      get cave() { return !!net && net.state === "live" && performance.now() - caveAt < 2000; },
      /** The fight in the Frost Warden's arena (keep-boss.js `state`, `who` with each one's name) or null, and asking for the
       *  die a win there owes. */
      get caveBoss() { return caveBoss; },
      askDie: () => !!net && net.state === "live" && net.send({ t: "cavedie" }),
      caveRow: (f) => caveRows.get(f) || null,
      get caveAge() { return (performance.now() - caveAt) / 1000; },
      set onCave(fn) { onCave = fn; },
      caveStand(dt, x, y, z, own) {
        if (!net || net.state !== "live") return;
        if (x === null) { if (caveOn) { net.send({ t: "cavepos", off: 1 }); caveOn = false; } return; }
        if ((caveT -= dt) > 0 && caveOn) return;
        caveT = 0.25; caveOn = true;
        net.send({ t: "cavepos", x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, z: Math.round(z * 100) / 100, own: own ? 1 : 0 });
      },
      caveHit: (fields) => !!net && net.state === "live" && net.send({ t: "cavehit", ...fields }),
      /** A blow on the shared enemy `f`. */
      fhit: (fields) => !!net && net.state === "live" && net.send({ t: "fhit", ...fields }) };
  })();
  // The kit's pieces among the props (keep-models.js `kit`: crates and barrels), each a poke target at its pick sphere,
  // the cluster placed at (x, y, z) turned `ry` and `k` times its size; what each is called when pointed at (`PIECE_NAMES`).
  const PIECE_NAMES = { crate: "Crate", barrel: "Barrel" };
  const pieceTargets = (kind, x, y, z, ry, k = 1) => {
    const c = KM.kit(kind);
    if (!c) return;
    const P = c.picks, cs = Math.cos(ry), sn = Math.sin(ry);
    for (let i = 0; i < P.length; i += 6) {
      const lx = P[i + 2] * k, lz = P[i + 4] * k, node = createNode({ position: { x: x + lx * cs + lz * sn, y: y + P[i + 3] * k, z: z - lx * sn + lz * cs } });
      BL.scene.updateWorld(node);
      input.add(node, { kind: "keep-piece", piece: P[i] }, { radius: Math.max(0.35, P[i + 5] * k) });
      targets.push(node);
    }
  };
  // The yard's zones: its own, and each of its areas' (zone-map.js `FRAME_SETS`).
  const ZM = BL.zoneMap, yardZone = (zone) => zone === "byzantine-keep" || ZM.keepPlace(zone) === "byzantine-keep";
  const SKY_STRIKE = { every: [150, 450], far: [110, 200], tall: [120, 170], flash: 0.7, lift: { sky: 3.2, light: 1.1 }, ahead: 1.1,
    beats: [[0, 0.11, 1], [0.11, 0.19, 0.15], [0.19, 0.3, 0.75], [0.3, 0.7, 0.35]] };
  const SKY_TEST = (() => { const q = new URLSearchParams(location.search), n = Number(q.get("skybolt")); return q.get("debug") === "1" && n > 0 ? [n, n] : null; })();
  const FLASH = { on: false, arrays: ["horizon", "zenith", "fog", "sky", "ground", "sun", "direct"], skyish: 3, saved: new Float32Array(32), floor: 0 };
  let skyBolts = null;
  const buildSkyStrike = (s) => {
    // The land's lightning bolts, each a copy of the sword's that pierces the haze, laid once a page.
    if (!skyBolts) skyBolts = [0, 1, 2].map((i) => Object.assign({}, KM.lightning(i), { fogPierce: 0.85 }));
    s.skyBolt = createNode({ geometry: skyBolts[0], visible: false, sightHidden: true });
    addChild(root, s.skyBolt);
    s.skyT = -1;
    const now = performance.now() / 1000;
    if (!(world.keepSkyStrike > now) || SKY_TEST) world.keepSkyStrike = now + between(SKY_TEST || SKY_STRIKE.every);
  };
  /** Takes the flash off the render options again, at the top of the frame. */
  const unflash = (R) => {
    if (!FLASH.on) return;
    let j = 0;
    for (let n = 0; n < FLASH.arrays.length; n++) { const a = R[FLASH.arrays[n]]; if (!a) continue; for (let c = 0; c < 3; c++) a[c] = FLASH.saved[j++]; }
    R.ambientFloor = FLASH.floor;
    FLASH.on = false;
  };
  /** Strikes now (also the debug handle's `strike`). */
  const skyStrike = (s) => {
    const look = Math.atan2(camera.target.x - camera.position.x, camera.target.z - camera.position.z), a = look + (Math.random() * 2 - 1) * SKY_STRIKE.ahead;
    const d = between(SKY_STRIKE.far), b = s.skyBolt, tall = between(SKY_STRIKE.tall);
    b.geometry = skyBolts[(Math.random() * skyBolts.length) | 0];
    b.position.x = camera.position.x + Math.sin(a) * d; b.position.z = camera.position.z + Math.cos(a) * d; b.position.y = L.SEA;
    b.rotation.y = Math.random() * Math.PI * 2;
    b.scale.x = b.scale.y = b.scale.z = tall / KM.LIGHTNING_LEN;
    s.skyT = 0;
  };
  const skyStrikeUpdate = (s, dt) => {
    const now = performance.now() / 1000;
    if (s.skyT < 0 && now >= world.keepSkyStrike) { world.keepSkyStrike = now + between(SKY_TEST || SKY_STRIKE.every); skyStrike(s); }
    if (s.skyT < 0) return;
    s.skyT += dt;
    const t = s.skyT, B = SKY_STRIKE.beats;
    let k = 0;
    for (let i = 0; i < B.length; i++) if (t >= B[i][0] && t < B[i][1]) { k = B[i][2] * (i === B.length - 1 ? 1 - (t - B[i][0]) / (B[i][1] - B[i][0]) : 1); break; }
    s.skyBolt.visible = t < B[2][1] && k > 0.2;
    if (t >= SKY_STRIKE.flash) { s.skyT = -1; s.skyBolt.visible = false; return; }
    if (k <= 0) return;
    // The night lit: the sky and the haze most, the light on everything less.
    const R = RENDER_OPTS;
    let j = 0;
    for (let n = 0; n < FLASH.arrays.length; n++) { const a = R[FLASH.arrays[n]]; if (!a) continue; const f = 1 + k * (n < FLASH.skyish ? SKY_STRIKE.lift.sky : SKY_STRIKE.lift.light); for (let c = 0; c < 3; c++) { FLASH.saved[j++] = a[c]; a[c] *= f; } }
    FLASH.floor = R.ambientFloor; R.ambientFloor *= 1 + k * SKY_STRIKE.lift.light;
    FLASH.on = true;
  };
  const update = (dt, elapsed) => {
    const s = scene;
    clock = elapsed;
    if (s.storjRain) s.storjRain.scroll(elapsed, false);
    snowUpdate(s, dt, elapsed);
    s.outpost.visible = Math.hypot(camera.position.x - L.OUTPOST.x, camera.position.z - L.OUTPOST.z) < OUTPOST_SEEN;
    if (s.foes) s.foes.unshake(camera);
    helmUneyes();
    helmUnview(s);
    portUnview();
    unflash(RENDER_OPTS);
    if (s.foes) s.foes.undarken(RENDER_OPTS);
    pilot.readInput(dt);
    pickFerry(s);
    for (let i = 0; i < s.ferries.length; i++) ferryUpdate(s, s.ferries[i], dt, elapsed);
    hullShow(s);
    shipsSync(s, dt); boatMenu.update(dt);
    swSync(s, dt, elapsed);
    shipUpdate(s, dt, elapsed);
    boardUpdate(s, elapsed);
    shareShip(s, dt);
    shareDeck(s, dt);
    shareBoat(s, dt);
    breathUpdate(s, dt, elapsed);
    windUpdate(s, dt);
    crystalUpdate(s, elapsed, dt);
    if (people) people.update(dt, elapsed);
    s.foes.update(dt, elapsed);
    s.die.update(dt, elapsed);
    cannonsUpdate(s, dt, elapsed);
    volcanoUpdate(s, dt, elapsed);
    hazeUpdate(dt);
    repairUpdate(s, dt, elapsed);
    burnUpdate(s, elapsed);
    health.tick(dt);
    seaUpdate(s, dt);
    paddleArms(s.ferry);
    if (strike) strike.tick(dt);
    pilot.update(dt);
    hideGunnerWeapon(s);
    repairPose(s, elapsed);
    helmView(s, dt);
    helmEyes(s);
    portView(s);
    helmMark(s);
    // What turns to face the view does so now the view is final: the smoke screen, and the eruption's fire and ash.
    screenUpdate(s, dt);
    volcanoFace(s);
    questMarks(s, elapsed);
    cannonTick(s, dt);
    siegeTick(s, dt);
    siegeFires(s, dt);
    s.foes.shake(camera);
    const drivenHere = people && people.player;
    BL.net.setBody(drivenHere ? drivenHere.traits.name : null);
    if (drivenHere) {
      // The yard is far bigger than the room's bounds on a position: each is reported from the middle of the area it
      // is in, under that area's zone (zone-map.js `frameZone`), and other pages add the middle back.
      const p = drivenHere.root.position, zone = ZM.frameZone("keep-yard", p.x, p.z, BL.net.state.zone), at = ZM.originOf(zone);
      BL.net.setZone(zone);
      BL.net.sendPose(p.x - at.x, p.y - drivenHere.baseY, p.z - at.z, drivenHere.root.rotation.y, null, BL.crew.jetFlags(drivenHere), BL.crew.weaponFlags(drivenHere), BL.crew.visualState(drivenHere));
      health.report();
    }
    remotes.update(dt);
    footsteps.update(drivenHere);
    // The land's object hears this page is still here once a minute, which also keeps what has been opened; and,
    // while the visitor is on foot, where they stand, for the enemies it runs.
    BL.keepLink.here(dt);
    if (drivenHere && !drivenHere.camp.seat && !leaving) { const p = drivenHere.root.position; BL.keepLink.stand(dt, p.x, p.y - drivenHere.baseY, p.z); }
    else BL.keepLink.stand(dt, null);

    // The gateposts' light: their curtains swaying and pulsing on their tops, and cold dust rising off them.
    {
      const G = s.diceGates, cx = camera.position.x, cz = camera.position.z;
      for (let i = 0; i < s.diceBeams.length; i++) {
        const b = s.diceBeams[i], n = b.n, t = elapsed + b.phase;
        n.position.x = b.x + Math.sin(t * 0.9) * 0.6; n.position.y = b.top - 0.2; n.position.z = b.z + Math.cos(t * 0.7) * 0.6;
        n.rotation.y = Math.atan2(cx - b.x, cz - b.z);
        n.scale.x = b.wide * (0.8 + 0.25 * Math.sin(t * 1.3)); n.scale.y = b.tall * (0.85 + 0.15 * Math.sin(t * 0.8)); n.scale.z = 1;
        n.smokeOpacity = 0.35 + 0.5 * Math.sin(t * 1.9) ** 2;
      }
      if (G.length) s.diceDust(camera, LESS_MOTION.matches ? 0 : elapsed, Math.hypot(cx - G[0].x, cz - L.STORJ.z) < DICE_DUST.near);
    }
    wardensUpdate(s, dt, drivenHere, elapsed);
    storjMageUpdate(s, dt, drivenHere, elapsed);
    armorerUpdate(s, dt, drivenHere);
    for (let i = 0; i < s.crows.length; i++) {
      const c = s.crows[i], t = elapsed + c.phase, a = t * c.speed, p = c.node.position, pose = KM.crow(CROW_POSES[Math.floor(t * 5.5) & 3]);
      p.x = c.cx + Math.cos(a) * c.r; p.z = c.cz + Math.sin(a) * c.r; p.y = c.y + Math.sin(t * 0.43) * 2.2;
      c.node.rotation.y = Math.atan2(-Math.sin(a) * c.speed, Math.cos(a) * c.speed);
      if (c.node.geometry !== pose) c.node.geometry = pose;
    }

    otherBoats(s, dt, elapsed);
    wakesUpdate(s, dt);
    flags.stir(s.flags, elapsed);
    bobCandles(s, elapsed);
    lanterns.swing(s.swingers, elapsed);
    const who = drivenHere ? drivenHere.root.position : pilot.orbit.target;
    audio.listen(who.x, who.y, who.z);
    // The land's playlist wherever the visitor goes on foot, none while they row or sail (the sailing music has it);
    // held as it is while they leave (the halls carry it on).
    if (!leaving) BL.keepAudio.music.play(s.ferry.state === "paddling" || s.sail ? null : "land");
    BL.keepNow.play(audio.song || BL.keepAudio.music.song, audio.next || BL.keepAudio.music.next);
    if (s.nameAt >= 0 && elapsed >= s.nameAt) { s.nameAt = -1; banner("Welcome to", "Valhodl", true); }
    lightUp(s, dt, elapsed, who.x, who.z, drivenHere ? who.y - drivenHere.baseY : who.y);
    // The wand's charge darkens the land over everything the frame has lit.
    s.foes.darken(RENDER_OPTS);
    skyStrikeUpdate(s, dt, who);
    for (let i = 0; i < s.torches.length; i++) { const f = s.torches[i], k = TORCH * (1 + BL.blaze.flare(elapsed, f.phase)); f.node.scale.x = f.node.scale.z = k; f.node.scale.y = k * (1.05 + Math.sin(elapsed * 7 + f.phase) * 0.06); f.node.glow = 1; }
    // The shadows keep about the castle's front, and go with whoever walks out along a bridge to the shipyard or the
    // Armory.
    const away = clamp((Math.abs(who.x) - 40) / 40, 0, 1);
    // On a grid `SHADOW_STEP` m square, so the light holds still between steps and the renderer keeps its baked shadow
    // of everything that stands still, drawing only what moves each frame.
    RENDER_OPTS.shadowCenter.x = Math.round(who.x * (0.7 + 0.3 * away) / SHADOW_STEP) * SHADOW_STEP;
    RENDER_OPTS.shadowCenter.z = Math.round((who.z + (CZ + CASTLE.halfZ - who.z) * 0.22 * (1 - away)) / SHADOW_STEP) * SHADOW_STEP;
    scatterUpdate(s, dt);
    shipDetailUpdate(s, dt);
    stirBanners(s, elapsed);
    for (let i = 0; i < s.stalls.length; i++) stallUpdate(s.stalls[i], drivenHere ? who : null, drivenHere ? who.y - drivenHere.baseY : 0, elapsed);
    for (let i = 0; i < s.flies.length; i++) {
      const f = s.flies[i], t = elapsed + f.phase, p = f.node.position;
      p.x = f.x + Math.sin(t * 0.37) * 1.9 + Math.sin(t * 0.91) * 0.5; p.z = f.z + Math.cos(t * 0.31) * 1.9; p.y = f.lift + 0.7 + (Math.sin(t * 0.53) + 1) * 0.9;
      f.node.glow = Math.max(0, Math.sin(t * 1.3)) ** 2;
    }

    if (drivenHere && !leaving) {
      const p = drivenHere.root.position, feet = p.y - drivenHere.baseY, r = drivenHere.bodyRadius || 0.4, ground = groundFor(p.x, p.z, feet);
      const seated = !!drivenHere.camp.seat, grounded = !seated && feet - ground < 0.3 && feet < L.LOW, wet = seated ? null : L.waterAt(p.x, p.z);
      // The ship they are on (her deck under them, or her helm or one of her guns theirs), and when.
      const onShip = s.sail || (s.gunner && s.gunner.w) || shipUnder(s, drivenHere);
      belowDeck(s, drivenHere, p, feet);
      if (onShip) { s.onShip = onShip; s.onShipAt = elapsed; }
      // Down in the sea or the moat, the water carries the Ooga back to the last dock it stood on (else the last dry
      // ground); fallen off their own ship, the ship is gone.
      if (wet !== null && feet < wet + 0.2) {
        s.wet += dt;
        if (s.wet > WET_FOR && swRescue(s, drivenHere)) { /* Back aboard in their ShipWars match. */ }
        else if (s.wet > WET_FOR && (s.lastDock || s.safe)) {
          s.wet = 0;
          const overboard = !!s.onShip && elapsed - s.onShipAt < OFF_SHIP && s.onShip === s.mine;
          toLastDock(s, drivenHere);
          if (overboard) { retireShip(s, s.mine); hud.toast("You fell overboard. Your ship is gone; take another from the shipyard."); }
          else hud.toast("The water carries you back to the dock.");
          s.onShip = null;
        }
      } else {
        s.wet = 0;
        if (!seated && feet - ground < 0.05 && wet === null && !L.lavaAt(p.x, p.z, feet) && L.shipTop(p.x, p.z) === null) {
          s.safe.x = p.x; s.safe.y = ground; s.safe.z = p.z;
          // Stood on a dock, quay or pier: the last dock, where the water brings them back to.
          if (L.nearDock(p.x, p.z, 0.2, DOCK_AT, 0) && Math.abs(DOCK_AT.y - feet) < 0.6) {
            if (!s.lastDock) s.lastDock = { x: 0, y: 0, z: 0 };
            s.lastDock.x = p.x; s.lastDock.y = ground; s.lastDock.z = p.z;
          }
        }
      }
      const boat = grounded && nearBoat(p.x, p.z, feet), gun = !seated && (!!nearCannon(p.x, p.z, feet) || !!nearShipGun(p.x, p.z, feet)), wheel = !seated && !!nearHelm(p.x, p.z, feet), mend = !seated && (!!s.repair.w || !!nearRepair(p.x, p.z, feet));
      areaUpdate(s, p.x, p.z);
      s.snow.near = L.storjCoast(p.x, p.z) > -SNOW.near;
      const guard = grounded && nearGuard(p.x, p.z, feet), crystal = grounded && s.crystal.visible ? Math.hypot(p.x - L.CRYSTAL.x, p.z - L.CRYSTAL.z) : Infinity;
      const station = grounded && !guard && atStation(p.x, p.z, feet);
      noteSpeak(!guard ? "" : guard.at === L.FREY ? "Frey" : guard === s.blueMage ? "the Blue Mage" : "");
      // Walked into, the crystal is taken.
      if (crystal < L.CRYSTAL.take) takeCrystal();
      // At a ship's helm Space or Escape leaves it: onto a dock or a shore alongside (`shoreSpot`, asked a few times a
      // second), else onto her deck beside the wheel.
      // Aboard a ship within `OFF_DECK.reach` of a dock, Escape puts them on the dock from her helm, a gun or her deck
      // (`exitToDock`, asked a few times a second), and a line says so for as long (`noteDock`).
      if (elapsed - s.offAt > 0.2) { s.offAt = elapsed; s.offDeck = !!pilot.player && mayExit(); noteDock(s.offDeck); }
      if (s.sail) {
        const S = s.sail.sail;
        if (elapsed - S.shoreAt > 0.2) { S.shoreAt = elapsed; S.ashore = !!pilot.player && shoreSpot(s.sail, pilot.player); }
        hud.setAct(s.offDeck ? "TO DOCK" : S.ashore ? "STEP OFF" : "LEAVE"); actPrompt = true;
        if (S.ashore && !s.offDeck && elapsed - s.hinted > 4) { s.hinted = elapsed; hud.hint(COARSE ? "Tap STEP OFF to go ashore" : "Space or Esc: step ashore", 3200); }
      } else if (s.gunner) { hud.setAct("LEAVE"); actPrompt = true; }
      else if (s.manned) { hud.setAct("FIRE"); actPrompt = true; }
      else if (wheel) {
        hud.setAct(helmFromDock ? "BOARD" : "HELM"); actPrompt = true;
        if (elapsed - s.hinted > 2.5) { s.hinted = elapsed; hud.hint(helmFromDock ? (COARSE ? "Tap BOARD to board her and take her helm" : "Space: board her and take her helm") : COARSE ? "Tap HELM to take the ship's wheel" : "Space: take the helm", 3200); }
      } else if (gun) { hud.setAct("CANNON"); actPrompt = true; }
      else if (mend) {
        hud.setAct(s.repair.w ? "STOP" : "REPAIR"); actPrompt = true;
        if (!s.repair.w && elapsed - s.hinted > 2.5) { s.hinted = elapsed; hud.hint(COARSE ? "Tap REPAIR at a glowing ring to mend the ship's hull" : "Space at a glowing ring: mend the ship's hull", 3200); }
      }
      // On a deck near a dock: the button steps off onto it on a touch screen (Space is the helm's and the guns').
      else if (s.offDeck && COARSE) { hud.setAct("TO DOCK"); actPrompt = true; }
      else if (grounded && nearJoin(p.x, p.z, feet) >= 0) {
        hud.setAct("PLAY NOW"); actPrompt = true;
        if (elapsed - s.hinted > 2.5) { s.hinted = elapsed; const side = SWV.sides[nearJoin(p.x, p.z, feet)].name; hud.hint(COARSE ? `Tap PLAY NOW to join Team ${side}` : `Space: join Team ${side}`, 3200); }
      }
      else if (guard && guard.at.kind === "shipwright") {
        hud.setAct("SHOP"); actPrompt = true;
        if (elapsed - s.hinted > 2.5) { s.hinted = elapsed; hud.hint(COARSE ? "Tap SHOP for Old Gunnar's ships, upgrades and quests" : "Space: Old Gunnar's ships, upgrades and quests", 3200); }
      } else if (guard && guard.at.kind === "armorer") {
        hud.setAct("TRADE"); actPrompt = true;
        if (elapsed - s.hinted > 2.5) { s.hinted = elapsed; hud.hint(COARSE ? "Tap TRADE for Aras-Son's weapons" : "Space: Aras-Son's weapons", 3200); }
      } else if (station) {
        // The dice are looked at there, not sold.
        const act = station === "arm:die" ? "LOOK" : "BUY";
        hud.setAct(act); actPrompt = true;
        // One ring to the next, its own hint at once.
        if (s.ringHint !== station || elapsed - s.hinted > 2.5) { s.ringHint = station; s.hinted = elapsed; hud.hint(COARSE ? `Tap ${act}: ${RING_NAMES[station]}` : `Space: ${RING_NAMES[station]}`, 3200); }
      }
      else if (guard) { hud.setAct("TALK"); actPrompt = true; } else if (crystal < L.CRYSTAL.reach) { hud.setAct("TAKE"); actPrompt = true; }
      else if (boat) {
        hud.setAct("BOARD"); actPrompt = true;
        if (elapsed - s.hinted > 2.5) { s.hinted = elapsed; hud.hint(COARSE ? "Tap BOARD to choose a ship" : "Space: choose a ship", 3200); }
      } else {
        if (actPrompt) { actPrompt = false; pilot.showAct(); }
        if (s.near) { hud.hideHint(); s.hinted = -Infinity; }
      }
      s.near = boat || !!guard || !!station || wheel || (mend && !s.repair.w);
      // Into the halls through the great door or a tower's, walked into.
      const below = !seated && feet - ground < 0.3 && L.galleryExit(p.x, p.z, feet), inside = below ? `towertop-${below.i}` : grounded && doorAt(p.x, p.z, drivenHere.bodyRadius || 0.4, feet);
      if (inside) { world.pilot = drivenHere.traits.name; BL.keepAudio.music.handoff(); leaving = go("keephalls", inside); if (leaving) BL.keepLink.handoff(); }
      // In under the volcano's arch or Cold Storj's mouth at its river's head (well over `L.LOW`, so only
      // standing on the ground is asked): underground, into its cave.
      else if (!seated && feet - ground < 0.3 && L.caveAt(p.x, p.z)) { world.pilot = drivenHere.traits.name; BL.keepAudio.music.handoff(); leaving = go("keephalls", L.caveAt(p.x, p.z)); if (leaving) BL.keepLink.handoff(); }
      // Flown in through one of the keep's arches: on into the halls' level where it came in, still in the air.
      else if (!leaving && L.arcadeAt(feet) && Math.hypot(p.x - KEEP.x, p.z - KEEP.z) < KEEP.r - 0.8) {
        world.pilot = drivenHere.traits.name;
        world.keepDrop = { x: p.x, y: Math.max(L.arcadeAt(feet).floor, feet), z: p.z + (0.4 - KEEP.front), yaw: drivenHere.root.rotation.y };
        BL.keepAudio.music.handoff();
        leaving = go("keephalls", "drop");
        if (leaving) BL.keepLink.handoff();
      }
      // Home through either arch, walked or flown into from its front.
      if (feet < L.LOW && (L.archCross(ARCH, s.archX, s.archZ, p.x, p.z, r) || L.archCross(L.CITADEL_ARCH, s.archX, s.archZ, p.x, p.z, r))) leaveKeep();
      s.archX = p.x; s.archZ = p.z;
    } else noteSpeak("");
    stepTweens(dt);
    fx.update(dt, elapsed);
  };
  // Each island's name in the sky over it, for finding the way: small and half see-through (`alpha`), shown from
  // `from` m off and whole by `full`, on the overlay so the haze never hides it; RED SAILS over Red Sails' raider is
  // larger (`red`).
  const SKY_NAMES = { from: 70, full: 120, font: "400 14px 'Uncial Antiqua', Georgia, serif", red: "400 28px 'Uncial Antiqua', Georgia, serif", spacing: "1.5px", alpha: 0.5, markFont: "400 10px 'Uncial Antiqua', Georgia, serif", markUp: 4, at: [
    { name: "PORTAL ISLAND", x: ISLET.x, y: 34, z: ISLET.z }, { name: "CITADEL ISLAND", x: KEEP.x, y: 96, z: KEEP.z }, { name: "BIG BTC®", mark: "BIG BTC", w: 0, mw: 0, x: L.VOLCANO.cone.x, y: 62, z: L.VOLCANO.cone.z }, { name: "COLD STORJ", x: L.STORJ.peak.x, y: L.STORJ.peak.top + 15, z: L.STORJ.peak.z }, { name: "OUTPOST ISLAND", x: L.OUTPOST.x, y: 92, z: L.OUTPOST.z }] };
  const SKY_AT = { x: 0, y: 0, depth: 0 };
  const drawSkyNames = (ctx2d) => {
    const eye = camera.position;
    ctx2d.save();
    ctx2d.font = SKY_NAMES.font; ctx2d.textAlign = "center"; ctx2d.textBaseline = "middle"; ctx2d.letterSpacing = SKY_NAMES.spacing; ctx2d.lineWidth = 2; ctx2d.lineJoin = "round"; ctx2d.strokeStyle = "rgba(6,8,16,0.85)"; ctx2d.fillStyle = "#f3efe4";
    for (let i = 0; i < SKY_NAMES.at.length; i++) {
      const n = SKY_NAMES.at[i], k = clamp((Math.hypot(n.x - eye.x, n.z - eye.z) - SKY_NAMES.from) / (SKY_NAMES.full - SKY_NAMES.from), 0, 1);
      if (k <= 0 || !renderer.project(n.x, n.y, n.z, SKY_AT)) continue;
      // project also returns points beyond the viewport. Leave room for the
      // full label and its stroke before skipping canvas text layout.
      if (SKY_AT.x < -256 || SKY_AT.x > renderer.size.width + 256 || SKY_AT.y < -64 || SKY_AT.y > renderer.size.height + 64) continue;
      ctx2d.globalAlpha = k * SKY_NAMES.alpha;
      if (n.mark) {
        // The trademark after the name, smaller and raised to the top of its capitals, the two centred together. Their
        // widths are measured once (the land's font is in before the scene is built).
        if (!n.w) { n.w = ctx2d.measureText(n.mark).width; ctx2d.font = SKY_NAMES.markFont; n.mw = ctx2d.measureText("®").width; ctx2d.font = SKY_NAMES.font; }
        const x = SKY_AT.x - (n.w + 1 + n.mw) / 2;
        ctx2d.textAlign = "left";
        ctx2d.strokeText(n.mark, x, SKY_AT.y); ctx2d.fillText(n.mark, x, SKY_AT.y);
        ctx2d.font = SKY_NAMES.markFont;
        ctx2d.strokeText("®", x + n.w + 1, SKY_AT.y - SKY_NAMES.markUp); ctx2d.fillText("®", x + n.w + 1, SKY_AT.y - SKY_NAMES.markUp);
        ctx2d.font = SKY_NAMES.font; ctx2d.textAlign = "center";
      } else { ctx2d.strokeText(n.name, SKY_AT.x, SKY_AT.y); ctx2d.fillText(n.name, SKY_AT.x, SKY_AT.y); }
    }
    // And over Red Sails' raider while the quest wants her found, from nearer to: RED SAILS, in red.
    if (redWanted()) for (const red of scene.redShips) {
      if (red.raid.sink >= 0 || red.at.z > 4000) continue;
      const k = clamp((Math.hypot(red.at.x - eye.x, red.at.z - eye.z) - 30) / 30, 0, 1);
      if (k > 0 && renderer.project(red.at.x, L.SEA + 16, red.at.z, SKY_AT)) { ctx2d.font = SKY_NAMES.red; ctx2d.letterSpacing = "3px"; ctx2d.lineWidth = 4; ctx2d.globalAlpha = k * 0.95; ctx2d.fillStyle = "#ff6a5a"; ctx2d.strokeText("RED SAILS", SKY_AT.x, SKY_AT.y); ctx2d.fillText("RED SAILS", SKY_AT.x, SKY_AT.y); }
    }
    ctx2d.restore();
  };
  const drawExtra = (ctx2d, project) => { if (scene && !leaving) { drawSkyNames(ctx2d); } remotes.drawNames(ctx2d, project, true); if (scene) scene.foes.drawFlights(ctx2d); };
  const overlay = (dt) => fx.drawOverlay(dt, drawExtra);
  // A loadup under way (a weapon's strike held down): no walking or running until it is let go or cut short (Escape),
  // though a jetpack still flies, and in the air it carries the Ooga where it steers (`BL.keepLoadupHold`, the pilot's
  // `holdMove`, both Valhodl scenes).
  BL.keepLoadupHold = (foes, cave) => !!foes && foes.loading && !(cave && cave.jet && (cave.jet.thrust || cave.hop > 0.1));
  const onKey = (e) => {
    // Escape cuts a loadup short, the strike never let go.
    if (scene && scene.foes && scene.foes.loading && BL.controls.matches(e, "escape") && !e.repeat) { scene.foes.cancelLoad(); hud.hint("Loadup cancelled", 1500); return true; }
    // Escape aboard a ship near a dock is onto the dock, from her helm or a gun too.
    if (scene && (scene.sail || scene.gunner) && BL.controls.matches(e, "escape") && !e.repeat && exitToDock()) return true;
    // Escape at a helm leaves it.
    if (scene && scene.sail && BL.controls.matches(e, "escape") && !e.repeat) { leaveHelm(); return true; }
    // And off a cannon, a tower's or a ship's.
    if (scene && scene.manned && BL.controls.matches(e, "escape") && !e.repeat) { leaveCannon(); return true; }
    if (scene && scene.gunner && BL.controls.matches(e, "escape") && !e.repeat) { leaveShipGun(); return true; }
    if (scene && !scene.sail && BL.controls.matches(e, "escape") && !e.repeat && pilot.player && !pilot.looking && exitToDock()) return true;
    if (scene && scene.sail && e.code === "KeyX" && !e.repeat) { leaveHelm(true); return true; }
    // At a helm 1 to 4 are the ship's own four.
    if (scene && scene.sail && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && /^Digit[1-5]$/.test(e.code)) { shipAct(scene, scene.sail, +e.code.slice(5) - 1); return true; }
    if (scene && scene.manned && e.code === "KeyX" && !e.repeat) { leaveCannon(); return true; }
    if (scene && scene.gunner && e.code === "KeyX" && !e.repeat) { leaveShipGun(); return true; }
    if (BL.controls.matches(e, "resetView") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !leaving) return pilot.resetCamera();
    if (BL.controls.matches(e, "view") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !leaving) {
      if (pilot.modeAction("mode-toggle")) { e.preventDefault(); return true; }
    }
    if (BL.controls.matches(e, "jetpack") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) return toggleJetpack();
    // 1 to 3 take a weapon in hand as a hotbar's keys do, and 4 the dice.
    if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !leaving && /^Digit[1-4]$/.test(e.code)) return arms.key(+e.code.slice(5));
    if (BL.controls.matches(e, "escape")) {
      // Escape frees the cursor or ends a look, never leaves the land or the room: the way out is walking it.
      pilot.escape();
      return true;
    }
    return !leaving && BL.crew.signatureKeyDown(e, people);
  };
  const onDonation = (donation, counted = null) => {
    game.recordDonation(donation, counted && counted.exact);
    world.level = Math.min(BL.pile.MAX_BANANAS, world.level + (counted ? counted.exact : BL.game.bananasFor(donation.sats)));
  };
  // A way out that was refused: the visitor stays, the Ooga theirs again.
  const stay = () => { leaving = false; };

  const leave = () => {
    BL.keepPack.stop();
    helmUneyes();
    strike = null;
    if (scene && scene.cannon) { scene.cannon = null; quests.set("cannon", "tower"); }
    if (scene && scene.siege) { scene.siege = null; quests.set("outpost", "sail"); }
    sailSide(false);
    unflash(RENDER_OPTS);
    if (scene && scene.foes) { scene.foes.undarken(RENDER_OPTS); scene.foes.settleFlights(); }
    // Off any helm, oars or gun, as the other players see it: their ship is gone, and their rowboat stays where it
    // lies, for them to come back to (`TTL`).
    if (scene && scene.gunner) leaveShipGun();
    if (scene && scene.fleet && scene.sail) helmDropped(scene.sail);
    if (scene && scene.mine) retireShip(scene, scene.mine);
    if (scene && scene.ferries) { const r = scene.myBoat; if (r && r.seat.sitter && people) { people.standPlayer(r.seat.sitter); r.state = "moored"; } rowSent = null; rowWait = 0; shareBoat(scene, 0); keepRow(scene); }
    shipSent = null; shipWait = 0; useWait = 0; rowSent = null; rowWait = 0;
    if (scene && scene.die) scene.die.stop();
    BL.keepLink.onSea = null;
    BL.keepLink.onLand = null;
    BL.keepLink.stand(0, null);
    if (unRelay) unRelay();
    unRelay = null;
    noteDock(false); noteSpeak("");
    decks.clear(); crewSeen.clear(); DECK_SENT.on = false; DECK_SENT.w = null;
    remoteArms.clear();
    // The red towers stand whole in the layout again for the next visit.
    if (scene && scene.reds) for (const c of scene.reds) c.t.top = c.t.y + c.t.rise;
    BL.keepLink.leave();
    if (!leaving) world.pilot = pilot.player ? pilot.player.traits.name : null;
    unsubscribeAccount();
    unsubscribeAccount = null;
    BL.net.setBody(null);
    remotes.dispose();
    remotes = null;
    footsteps.dispose();
    footsteps = null;
    audio.dispose();
    BL.keepAudio.music.leave();
    BL.keepNow.hide();
    audio = null;
    cannonLeave().hidden = true;
    arms.release();
    if (avatar) people.unparkWeapons(avatar);
    if (people) people.dispose();
    fx.dispose();
    pilot.dispose();
    for (const node of targets) input.remove(node);
    targets.length = 0;
    while (root.children.length) removeChild(root, root.children[root.children.length - 1]);
    const count = input.targetCount;
    input.dispose();
    talk.shut();
    questBook.hide();
    shop.dispose();
    // ShipWars: its bar and window gone, and what this page showed of it forgotten (`SWH` keeps their place in it).
    SWH.unbind(); swReset();
    weaponReveal.stop();
    for (const id of ["keep-quest-banner", "keep-area", "keep-keys"]) { const el = document.getElementById(id); el.hidden = true; el.removeAttribute("data-show"); }
    health.hide();
    levelCard.hide(); yard.dispose(); boatMenu.dispose(); BL.keepLink.onLevelUp = null; BL.keepMap.unbind();
    hullHide();
    hud.dispose();
    scene = hud = hooks = input = pilot = fx = people = avatar = playerWorld = canvas = null;
    keepScene.input = keepScene.debug = null;
    return { targets: count };
  };
  const liveGeometry = (set) => {
    if (avatar) set.add(avatar.headOpen).add(avatar.headClosed);
    if (remotes) remotes.liveGeometry(set);
    // A crow swaps through its wingbeat, so every pose stays on the GPU.
    if (scene && scene.crows.length) for (let i = 0; i < 3; i++) set.add(KM.crow(i));
    if (scene) { set.add(KM.glowBeam()).add(KM.glowDisc()).add(KM.glowRing()); }
  };
  const stats = () => {
    let nodes = 0;
    traverseVisible(root, () => nodes++);
    const all = (n) => 1 + n.children.reduce((sum, c) => sum + all(c), 0);
    return { visibleNodes: nodes, allNodes: all(root), tweens: tweenCount(), targets: input.targetCount, ...fx.stats(), ...(remotes ? remotes.stats() : {}) };
  };

  const buildSteps = function* () { yield* KM.buildSteps(); yield* CURSED.ship.steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); yield* BL.keepLongship.steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); yield* BL.keepGalleon.steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); yield* BL.keepCannon.parts.steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); BL.keepCannon.shot(); yield* BL.keepStall.steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); BL.keepShipWarsModels.parts(); BL.keepShipWarsModels.far(); yield; for (const f of [0, 1]) { BL.keepShipWarsModels.ship(f); yield; } for (const k of Object.keys(SW.KINDS)) { BL.keepRing.mesh(KM.SHARD_HEX[k]); yield; } for (const size of ["large", "small"]) yield* BL.keepSpiked.mesh[size].steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); for (const level of BL.keepOgre.mesh) yield* level.steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); for (const level of BL.keepFrey.mesh) yield* level.steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); yield* BL.keepGunnar.steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); for (const lite of [0, 1]) yield* BL.keepMage.mesh(lite).steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); yield* BL.keepMage.mesh(2).steps({ until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }); };
  const keepScene = BL.deferred.scene("keep", {
    // Voice zone: a land of its own, reached from the ₿IFRÖST chamber.
    voiceZone: "byzantine-keep",
    // The halls' builders stay warm while the yard runs, and the yard's while the halls do.
    keeps: ["keephalls"],
    // Its load leaves the most dead objects of any: have a phone's Safari collect them on the way (build-tasks.js).
    collectsLoad: true,
    micKey: true,
    controlsHelp: (touch) => { const help = BL.crew.signatureHelp(pilot.controlsHelp(touch, ["jetpack"]), pilot.player, touch); help.title = "Valhodl · " + help.title; help.rows.push(BL.controlsHelp.row(["1", "3"], "Choose a weapon (1 to 3)"), BL.controlsHelp.row(["4"], "Teleport dice · again to switch"), BL.controlsHelp.row(["tab"], "Weapon wheel · W A S D switch weapons")); return help; },
    controlsHelpHold: (on) => { pilot.controls.reset(); pilot.setMenuOpen(on, false); },
    id: "keep", buildSteps, enter, update, overlay, onDonation, onKey, renderOpts: RENDER_OPTS, stay, leave, stats, liveGeometry,
    root: null, camera: null, input: null, debug: null, agent: null, agentView: null, agentControls: null, agentHandoff: null,
    get inMotion() {
      return !!scene;
    }
  });
})();
