// HALLOWEEN: the ghost hunt in the arcade's ghost arena, OBL-Audio-lab's ghost invasion. A herald ghost floats orange
// over the arena's middle; woken, it cackles and shoots straight up out of sight, the land quakes, the arcade's iron
// fence closes the arena (its GAME MODE) and the night deepens, and every hunter's rifle never runs dry. Then seven
// rounds of ghosts come in over the wall top and float down after the players, the boss blinks about inside the arena
// spitting more, and when he burns (or every player is down) the dawn comes back and the fence sinks.
//
// The herald loads this group when a player starts or joins (data-defer="halloween") and hands `create` one adapter
// (`arenaHunt` in scene-arcade.js), whose hooks there are tagged HALLOWEEN, so the hunt comes out by deleting the group
// and those lines. The rules are ghost-sim.js; the server runs them for everyone in the arena (worker/src/games/
// ghost-hunt.js) and this page follows it (ghost-sync.js), sending where its player stands and every round it fires,
// which the server alone decides the hits of; a page alone (signed out, no backend) runs its own with the same rules.
// A following page draws the hunt a little behind the server's newest (`smooth`), so what it shows is a moment the
// server can rewind a shot to. Everything this file draws is pooled and built once a visit: the
// herald, MAX_GHOSTS ghosts, the boss, the drops, beams, soul streams and ice; `update` and `drawOverlay` allocate
// nothing past a cue's or a toast's string. The visitor's Ooga keeps the bar the ghosts take from: five segments, no
// healing between hits, down under a gravestone when it empties.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { clamp, ease } = BL.math;
  const { createNode, addChild, removeChild, createCamera } = BL.scene;
  const SIM = BL.ghostSim, ST = SIM.STATE, C = SIM.CONFIG, MODELS = BL.ghostModels, TIERS = MODELS.TIERS;
  const { ACTION: PAD, state: pad } = BL.gamepad, padActions = pad.actions;
  const TAU = Math.PI * 2;
  // The rising (ms): the orange beam held on the herald, its vanishing straight up, when the land starts to quake, how
  // long it shakes (`QUAKE` metres at its height), then a moment before the dusk's countdown; how it settles at dawn.
  const HERALD_BEAM_MS = 1400, VANISH_MS = 900, RISE_AT = HERALD_BEAM_MS + 400, RISE_MS = 2200, SETTLE_MS = 700, QUAKE = 0.14, SINK_MS = 1200;
  // The hunt's night: how deep it goes past the clock's own night (light and sky kept), and the boss's extra dark.
  const NIGHT_KEEP = 0.45, BOSS_KEEP = 0.7;
  // While a banner is up (a round coming, a round cleared, the boss, the end, a pause) the island goes darker still, to
  // `BANNER_KEEP` of the hunt's night, over `BANNER_IN_S`, and lifts again over `BANNER_OUT_S` for play.
  const BANNER_KEEP = 0.4, BANNER_IN_S = 0.6, BANNER_OUT_S = 0.9;
  // How long a page waits on the server's answer to its start, and how long a hunt shown goes without a word from the
  // server before it drifts away.
  const NIGHT_FADE_MS = 6000, COOLDOWN_MS = 5000, START_WAIT_MS = 24000, LOST_HOST_MS = 6000;
  // The herald's lap here (the rise above) is the one the rules run (ghost-sim.js `ARENA.lapMs`).
  if (RISE_AT + RISE_MS + SETTLE_MS !== SIM.ARENA.lapMs) throw new Error("ghost-game: the herald's lap differs from ghost-sim.js ARENA.lapMs");
  const MAX_BEAMS = 8, MAX_SOULS = 6, MAX_GRAVES = C.MAX_PLAYERS;
  const BOSS_Y = C.BOSS.y;
  // How tall each stands (m): a plain ghost, a general, a wraith and the boss, as the rules' shots meet them; the herald.
  const HEIGHT = SIM.HIT.ghostH, BOSS_H = SIM.HIT.bossH, HERALD_H = 1.7;
  const MAX_ORBS = 8 * 5, ORB_TURN_MS = 650, ORB_R = 0.42, ORB_Y = 0.55;
  // The herald's green wisps, how many and their light.
  const HERALD_WISPS = 4, WISP = [70, 255, 114];
  // The herald's beam out of the sky when it is clicked: white-hot to orange.
  const HERALD_BEAM = { core: [255, 240, 205], mid: [255, 150, 40], edge: [255, 100, 10] };
  // A drop's light, the lab's (draw.js): its pulse, ring, beam and mist; a power-up's beam, flash, rings and sparks.
  const RING_MS = 1200, MIST_MS = 750, MISTS = 24, POWER_MS = 1300, POWER_LAND_MS = 220, POWERS = 2, BEAM_TOP = 30;
  const GREEN = { core: [230, 255, 235], mid: [60, 255, 110], edge: [40, 255, 90], ring: [90, 255, 130], spark: [120, 255, 150] };
  // A skeleton's beam: white.
  const WHITE = { core: [255, 255, 255], mid: [232, 238, 255], edge: [190, 205, 255] };
  const POWER_COLOURS = MODELS.DROPS.map((d, kind) => kind === 4 ? GREEN : { core: d.mist[0], mid: d.mist[1], edge: d.mist[2], ring: d.mist[1], spark: d.mist[1] });
  const hex = (c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  const TIPS = ["Ghost · shoot it!", "Ghost general · beware its eye beam", "Wraith · it pulls at your soul"];
  const BRUTE_TIPS = ["Gorilla · it leaps at you and slams the ground", "Skeleton · it crawls after you", "Giant spider · it spits venom",
    "Halving Hourglass · halves your rifle while it stands"];
  // The hourglass's tower: how tall it stands (to its crystal's tip), how long its sand takes to run through, how many
  // orbs circle it, and how wide the green beam held on its crystal is.
  const GLASS_H = MODELS.HOURGLASS_TOP, SAND_MS = 12000, GLASS_ORBS = 10, GLASS_BEAM_W = 2.6;
  const DROP_WORDS = ["Bomb! Every ghost burns", "Shield up for everyone", "Ice! The ghosts slow down", "Health banana! Everyone's bar is full", "Double points",
    "Tess joins you! She zaps any ghost that comes near", "Lightning Network! Bolts strike every enemy", "Monkeys! One at each side, shooting with you"];
  const DROP_CUES = ["boom", "shield", "ice", "health", "double", "tess", "thunder", "monkeys"];
  // The monkeys at a player's hips (where, how big and where they aim are the rules', ghost-sim.js `MONKEY`) and how
  // they bob; each shot of theirs a rock in the air as long as a banana round is (`ROCK_FLIGHT_S`, the rifle's), a
  // rifle round's damage (`rifleDamage`), as far as `ROCK_RANGE`.
  const MONKEY_SIZE = SIM.MONKEY.size, MONKEY_BOB = 0.04, ROCK_FLIGHT_S = 0.22, ROCK_RANGE = SIM.HIT.range;
  // A following page draws the hunt this far behind the server's newest motion (ms): two of its ticks and a little more,
  // so a late frame still has one either side to ease between.
  const INTERP_MS = 120;
  // What each rifle tier fires (ghost-sim.js `WEAPON`), for the round banner that hands it out.
  const RIFLE_WORDS = ["", "yellow laser", "green laser", "red laser"];
  // The monkeys' shots: bursts of orange laser this long, each trailing a spark or two.
  const LASER_LEN = 1.1;
  const MAX_ROCKS = 16;
  // A player gone down: their grave rises out of the ground over `GRAVE_RISE_MS` (and sinks as quickly when they come
  // back), and this page's view pans round to stand `GRAVE_VIEW_BACK` m in front of its own, `GRAVE_VIEW_UP` m up.
  // Players glowing: everyone bright orange as a round starts and their health comes back, one purple as the monkeys
  // come down on them; how long each takes to fade, how big round the Ooga, and the colours.
  const HEAL_GLOW_MS = 1800, GIFT_GLOW_MS = 2600, GLOW_SIZE = 1.9, HEAL_GLOW = [255, 150, 40], GIFT_GLOW = [180, 100, 255];
  const GRAVE_RISE_MS = 700, GRAVE_VIEW_BACK = 3.4, GRAVE_VIEW_UP = 1.5, GRAVE_PAN = 2.4;
  // How fast a player who is down swings their view round the hunter they follow (radians a second at full tilt).
  const GRAVE_TURN = 1.8;
  // Watching while down: riding behind a hunter still standing, how far back and up the view stands and the height on
  // them it looks at.
  const WATCH_BACK = 4.6, WATCH_UP = 2.4, WATCH_LOOK = 1.4;
  // The elixirs' orange: their glow, the light round one taken and round a player brought back.
  const ELIXIR_GLOW = [255, 140, 30];
  // The lightning drop over the pile: how high over the pile's top it spins and how fast; each bolt it calls down, how
  // long it shows, how wide and tall; how far a struck enemy shakes.
  const BOLT_OVER = 1.5, BOLT_SPIN = 3, STRIKE_MS = 300, STRIKE_W = 4.5, STRIKE_H = 40, STRIKE_SHAKE = 0.12;
  // Tess at her player's side: how far out to their right (as the camera sees them) and up, how quickly she keeps up,
  // and how long her zap's beam shows.
  const TESS_SIDE = 0.9, TESS_UP = 1.9, TESS_FOLLOW = 7, ZAP_SHOW_S = 0.3;
  // The lab's debug keys, here with Shift held (the island's own keys take the bare ones): the drops, the next round,
  // a ghost, a general, a wraith, the boss, burn them all, thaw, ten kills.
  const DEBUG_KEYS = { Digit1: "drop", Digit2: "drop", Digit3: "drop", Digit4: "drop", Digit5: "drop", Digit6: "drop", Digit7: "drop", Digit8: "drop", KeyN: "next", KeyG: "ghost",
    Digit9: "results", KeyZ: "hourglass", KeyJ: "general", KeyX: "wraith", KeyY: "gorilla", KeyH: "skeleton", KeyV: "spider", KeyE: "revive", KeyO: "boss", KeyB: "nuke", KeyU: "unfreeze", KeyK: "kills" };
  // The gorillas' arrival: a green beam from the sky (the double points' colours), the landing's flash and rings twice a
  // power-up's size, the land shaking under it for `LAND_SHAKE_S` at `LAND_SHAKE` of the quake; how much larger than the
  // island's gorillas it is, how tall it stands, and how far off its slam still shakes the view.
  // The spider: drawn `SPIDER_SCALE` times its model's size, so `SPIDER_H` tall (its abdomen's top). Its feet stand
  // planted and each leg reaches its own by two-bone IK; a foot `STEP_AT` (in the model's units) from where it rests
  // beside the body steps there, its whole four with it (`STEP_WITH`), taking `STEP_MS` and rising `STEP_LIFT`, landing
  // `STEP_LEAD` of the way past it, the two fours in turn. Then the arc its venom flies and how long the green splash
  // lies where it lands.
  const SPIDER_SCALE = 2, SPIDER_H = 1.25 * SPIDER_SCALE, STEP_AT = 0.32, STEP_WITH = 0.1, STEP_MS = 80, STEP_LIFT = 0.17, STEP_LEAD = 0.8;
  const VENOM_ARC = 1.6, PUDDLE_MS = 1600, VENOM_GLOW = [125, 255, 58];
  // Where venom lands, a green ring the splash's width (sim.js SPIDER.venomR) pulses `RING_PULSES` times over `PUDDLE_MS`.
  const RING_PULSES = 3;
  // Spiderlings and ghosts dying together share one shriek (the spiderlings' `brood`): at most one each `LING_CRY_MS`.
  const LING_CRY_MS = 120;
  // A spiderling: drawn `LING_SCALE` of its mother's model, its legs changing stride every `LING_STRIDE` m it runs, and
  // the height its scatter out of her flings it. The Fiat Rush's drop in their green beams, at most `LING_BEAMS` shown
  // at once, from `LING_DROP_FROM` up.
  const LING_SCALE = 0.38, LING_STRIDE = 0.18, LING_HOP = 0.9, LING_BEAMS = 8, LING_DROP_FROM = 10;
  const BRUTE_SCALE = 1.25, BRUTE_H = 1.5 * BRUTE_SCALE, BONES_SCALE = 1.5, BONES_H = 0.7 * BONES_SCALE, ARRIVAL = 2, ARRIVE_LAND_MS = 1100, SLAM_FELT = 14, LAND_SHAKE_S = 1, LAND_SHAKE = 0.6;
  // The skeleton's crawl (m, radians): its chest's pivot height and how far it leans up, the shoulders in the chest's
  // frame and how wide its arms splay, the upper arm and forearm-to-claw lengths; each hand's path in the body's frame
  // (from `front` to `back` planted at `plant` for `stance` of the cycle, then lifted `lift` forward again), how many
  // cycles a metre crawled, and where both hands lunge to strike.
  const CRAWL = { y: 0.36, pitch: 0.3, sx: 0.17, sy: -0.04, sz: 0.38, spread: 0.25, l1: 0.3, l2: 0.37,
    front: 0.85, back: 0.42, plant: 0.02, lift: 0.14, stance: 0.6, rate: 1.2, strikeY: 0.8, strikeZ: 1.0 };
  // Its lunge (ms, m, radians): how long, how far ahead and how high the body springs, how far the chest rears and
  // rises, its jaw's rest (open), widest and the point of the lunge (0..1) where it snaps shut.
  const LUNGE = { ms: 520, reach: 0.7, lift: 0.35, rear: 0.9, up: 0.12, open: 0.55, wide: 0.95, snap: 0.5 };
  // Lightning while the night is down: a strike every few seconds onto the bluff, its flash on the sky and its thunder.
  const STRIKE_GAP_MS = 5000, STRIKE_SPREAD_MS = 9000, BOLT_H = 46, BOLT_W = 9;
  const pg = (c, s, e = 1) => BL.models.particleGeometry(c, s, e);
  const ECTO = [pg("#7dffb0", 0.09), pg("#d8ffe8", 0.06)];
  const VAPOR = [pg("#78ff8c", 0.1), pg("#50dc6e", 0.08), pg("#3cc85a", 0.07)];
  const DIRT = [pg("#4a3a2a", 0.09, 0), pg("#2a2420", 0.08, 0), pg("#ff8a1f", 0.05)];
  const EMBERS = [pg("#ff9a2e", 0.06), pg("#ffcf6b", 0.05), pg("#ff6a10", 0.05)];
  const MOTES = [pg("#7dff9a", 0.06), pg("#c8ffd4", 0.05), pg("#2fd85a", 0.05)];
  const ZAPS = [pg("#ffffff", 0.06), pg("#9fd0ff", 0.05), pg("#4f9dff", 0.05)];
  const SPARKLE = [pg("#e2c8ff", 0.05), pg("#aa5aff", 0.05)];
  // A ghost bursting into pixels: its own colours, or the bomb's embers, a pumpkin's purple, a tagged ghost's pale blue.
  const PIXELS = {
    plain: [pg("#f4f7fb", 0.09), pg("#dfe5ef", 0.08), pg("#c3ccdb", 0.07), pg("#1a1c24", 0.07, 0)],
    general: [pg("#a9cbff", 0.1), pg("#6fa8ff", 0.09), pg("#3d7fe8", 0.08), pg("#e8f1ff", 0.07)],
    wraith: [pg("#2a2633", 0.1, 0.2), pg("#0b0a10", 0.09, 0), pg("#3a3548", 0.08, 0.2), pg("#eef2ff", 0.07)],
    burned: [pg("#ff8a1f", 0.09), pg("#ffd23f", 0.08), pg("#4a2a1a", 0.08, 0), pg("#f4f7fb", 0.07)],
    pumpkin: [pg("#b05cff", 0.1), pg("#ff8a1f", 0.09), pg("#f4f7fb", 0.07)],
    tagged: [pg("#cfe0ff", 0.09), pg("#96c8ff", 0.08), pg("#f4f7fb", 0.07)],
    zapped: [pg("#ffffff", 0.09), pg("#bfe0ff", 0.08), pg("#5aa8ff", 0.08), pg("#2a6cff", 0.07)],
    gorilla: [pg("#0f5a22", 0.12, 0.2), pg("#3dff66", 0.11), pg("#6dff8c", 0.1), pg("#093a15", 0.1, 0.1)],
    skeleton: [pg("#f8f6f0", 0.09), pg("#e4e0d6", 0.08), pg("#ffffff", 0.07), pg("#ff3b2f", 0.06)],
    // A giant spider: green and purple chitin, its red eyes, a spray of its venom.
    spider: [pg("#4fb83a", 0.11), pg("#8a3fd0", 0.1), pg("#c8ff2e", 0.08), pg("#ff2a1a", 0.06)],
    // The hourglass: its orange sats, its green crystal and runes, stone and brass.
    hourglass: [pg("#f7931a", 0.1), pg("#7dff9a", 0.09), pg("#4a505c", 0.09), pg("#c28d34", 0.06)],
    boss: [pg("#f4f7fb", 0.22), pg("#dfe5ef", 0.18), pg("#c3ccdb", 0.15), pg("#ff3b2f", 0.15)],
    herald: [pg("#ff9a2e", 0.1), pg("#ffcf6b", 0.09), pg("#ff6a10", 0.08)]
  };
  const SPARKS = POWER_COLOURS.map((c) => [pg(hex(c.spark), 0.06), pg(hex(c.core), 0.05)]);

  // A hunt hosted off the scene's origin (the arcade's ghost arena) works about its own ground at (0, 0, 0): `inside`
  // brings a scene point in, its camera is seen from there (`pull` each frame, `push` where the hunt moves the view) and
  // its effects go back out (the floor they settle on moved up with the ground).
  const inside = (p, out) => { out.x = p.x - out.ox; out.y = p.y - out.oy; out.z = p.z - out.oz; return out; };
  const groundCamera = (cam, O) => ({
    position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 }, get up() { return cam.up; }, get fov() { return cam.fov; },
    pull() {
      const p = this.position, t = this.target;
      p.x = cam.position.x - O.x; p.y = cam.position.y - O.y; p.z = cam.position.z - O.z;
      t.x = cam.target.x - O.x; t.y = cam.target.y - O.y; t.z = cam.target.z - O.z;
    },
    push() {
      const p = this.position, t = this.target;
      cam.position.x = p.x + O.x; cam.position.y = p.y + O.y; cam.position.z = p.z + O.z;
      cam.target.x = t.x + O.x; cam.target.y = t.y + O.y; cam.target.z = t.z + O.z;
    }
  });
  const groundFx = (fx, O) => {
    const spawnParticle = (geometry, x, y, z, vx, vy, vz, life, spin, gravity, floor = 0.03) => fx.spawnParticle(geometry, x + O.x, y + O.y, z + O.z, vx, vy, vz, life, spin, gravity, floor + O.y);
    return {
      spawnParticle,
      burst: (x, y, z, count, geos, speed = 3) => {
        for (let i = 0; i < count; i++) {
          const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
          spawnParticle(geos[i % geos.length], x, y, z, Math.cos(a) * s, 1.5 + Math.random() * 2.5, Math.sin(a) * s, 1.4 + Math.random() * 0.8);
        }
      },
      sayAt: (x, y, z, text, dur) => fx.sayAt(x + O.x, y + O.y, z + O.z, text, dur),
      damageNumber: (x, y, z, amount) => fx.damageNumber(x + O.x, y + O.y, z + O.z, amount)
    };
  };
  const create = (hub) => {
    const { root, renderer, crew, island, npcSync } = hub;
    const net = BL.net, coarse = hub.coarse;
    // Where the hunt's ground stands in the scene: the island's at its origin, the arcade's ghost arena at its middle
    // (`hub.origin`). What the hunt reads of the scene (its players, the camera, a hit) comes in through `local`, and
    // what it draws goes under `group`, stood there.
    const O = hub.origin || { x: 0, y: 0, z: 0 }, groundView = hub.origin ? groundCamera(hub.camera, O) : null;
    const camera = groundView || hub.camera, guide = hub.guide, fx = hub.origin ? groundFx(hub.fx, O) : hub.fx;
    const LOCAL = { x: 0, y: 0, z: 0, ox: O.x, oy: O.y, oz: O.z }, LOCAL2 = { x: 0, y: 0, z: 0, ox: O.x, oy: O.y, oz: O.z };
    const local = (p) => inside(p, LOCAL);
    // The arena's own: the zones its players stand in, its size, the herald's size, how many may hunt.
    const inZone = hub.inZone;
    // The arena keeps its stone floor: no blight (`hub.blight` false).
    const BLIGHT = hub.blight !== false, ARENA_R = hub.arenaRadius || 30, HERALD_SIZE = hub.heraldHeight || HERALD_H, MAX_READY = hub.maxPlayers || C.MAX_PLAYERS;
    // `?skip=N` starts a hunt at round N, as the lab's did (the boss's round, 8, at his countdown).
    const SKIP = Math.max(1, Math.min(SIM.ROUNDS.length + 1, parseInt(hub.params.get("skip"), 10) || 1));
    MODELS.prepare();
    const group = createNode({ sightHidden: true, position: { x: O.x, y: O.y, z: O.z } });
    addChild(root, group);
    const targetNodes = [], target = (node, owner) => { hub.addTarget(node, owner); targetNodes.push(node); };
    const audio = BL.ghostAudio.create(), hud = BL.ghostHud.create({ coarse: hub.coarse, onMusic: () => audio.toggleMusic(), onSkip: () => audio.skip(),
      onReady: () => readyUp(), onDecline: () => decline(), onLobby: hub.lobbyOpen,
      onSpectateNext: () => { if (viewHeld) { specId = nextStanding(specId); downYaw = 0; } } });
    // A remote shot can arrive before the first update after the deferred hunt loads.
    audio.level(hub.hearing ? hub.hearing() : 1);
    // Every mesh the hunt has shown, kept on the GPU for the visit (`liveGeometry`): frames swap in and out.
    const used = [];
    const keep = (geometry) => {
      if (!geometry.ghostWorn) { geometry.ghostWorn = true; used.push(geometry); }
      return geometry;
    };
    const wear = (node, geometry) => {
      if (node.geometry !== geometry) node.geometry = keep(geometry);
    };
    // A sprite once its picture is ready; until then the node keeps what it showed.
    const show = (node, geometry) => { if (geometry) wear(node, geometry); };
    // Turns a sprite to the camera, upright.
    const billboard = (node) => { node.rotation.y = Math.atan2(camera.position.x - node.position.x, camera.position.z - node.position.z); };
    // A picture square to the view, tipping back as the view looks down so it shows from overhead too, its top toward
    // the top of the screen (the camera's `up` once the view looks straight down); it turns about its middle (`h` up from
    // its foot), so it stays where it stands.
    const face = (node, h) => {
      const p = node.position, fx = camera.target.x - camera.position.x, fy = camera.target.y - camera.position.y, fz = camera.target.z - camera.position.z;
      const across = Math.hypot(fx, fz), up = camera.up;
      node.rotation.y = across > 1e-4 * Math.abs(fy) || !up ? Math.atan2(-fx, -fz) : Math.atan2(-up.x, -up.z);
      const tip = -Math.atan2(-fy, across), s = Math.sin(tip), c = Math.cos(tip);
      node.rotation.x = tip;
      p.x -= h / 2 * Math.sin(node.rotation.y) * s; p.y += h / 2 * (1 - c); p.z -= h / 2 * Math.cos(node.rotation.y) * s;
    };
    const lieFlat = (node) => { node.rotation.x = -Math.PI / 2; node.rotation.y = 0; };
    // A velocity (vx, vz) as the camera sees it at (x, z): `sx` to the right, `sy` toward the camera.
    const SCREEN = { sx: 0, sy: 0 }, VIEW = [0, false, -1];
    const onScreen = (x, z, vx, vz) => {
      let dx = x - camera.position.x, dz = z - camera.position.z;
      const d = Math.hypot(dx, dz) || 1;
      dx /= d; dz /= d;
      SCREEN.sx = -vx * dz + vz * dx; SCREEN.sy = -(vx * dx + vz * dz);
      return SCREEN;
    };

    // The herald's lap: its beam, its vanishing and the land's quake; the dusk starts with the click.
    const lapMs = RISE_AT + RISE_MS + SETTLE_MS, nightAt = 0;
    // Where the herald floats while idle (`hub.heraldAt`, on the room's clock so every page has it in the same place).
    const HERALD_AT = { x: 0, y: 0, z: 0 };
    const idlePoint = (now) => {
      const at = hub.heraldAt(now);
      HERALD_AT.x = at.x; HERALD_AT.y = at.y; HERALD_AT.z = at.z;
      return HERALD_AT;
    };

    // Where ghosts come in (`hub.spots`), and the middle, where the lightning drop hangs: reached within `pileRadius` and
    // a step.
    const spots = hub.spots, PILE = { x: 0, z: 0, r: hub.pileRadius() + 0.9 };
    const sim = SIM.create({ seed: SIM.ARENA.seed, spots, lapMs, pile: PILE, elixirs: hub.elixirSpots, maxReady: MAX_READY });
    const S = sim.state;
    // The rifles' tier as the hunt stands (it grows with the rounds, red for the boss), and a round's damage at it (half,
    // at least 1, while an hourglass stands).
    const rifleTier = () => SIM.weaponTier(S.round, S.state === ST.BOSS);
    const rifleDamage = () => sim.shotDamage();

    // ---------- nodes ----------
    const pool = (n, geometry, extra) => Array.from({ length: n }, () => {
      const node = createNode({ visible: false, geometry, ...extra });
      addChild(group, node);
      return node;
    });
    const herald = createNode({ visible: true, geometry: hub.heraldGeometry ? keep(hub.heraldGeometry) : null });
    addChild(group, herald);
    const owner = (role, slot) => ({
      kind: "halloween", role, slot, priority: role === "herald" ? 3 : 2, weaponType: role === "herald" ? "object" : "enemy", active: role === "herald",
      tooltip: () => role === "herald" ? S.state === ST.GATHER ? coarse ? "The restless ghost · tap it to ready up" : "The restless ghost · click it to ready up"
        : "A restless ghost · click it to start the ghost hunt"
        : role === "boss" ? "THE BOSS · shoot him down" : role === "ling" ? "Spiderling · it scuttles after you and bites" : role === "brute" ? BRUTE_TIPS[sim.brutes[slot].kind] : TIPS[sim.ghosts[slot].tier],
      // Clicking the herald readies a player in its lobby; only a shot wakes it (`hit`), but in the arena a click does too.
      tap: () => { if (role === "herald" && (S.state === ST.GATHER || hub.tapWakes && S.state === ST.IDLE)) tapHerald(); }
    });
    const heraldOwner = owner("herald", -1);
    target(herald, heraldOwner);
    const ghostNodes = [], ghostOwners = [];
    // Per slot: the id shown, its dying state, last hp, the flash's end, the sampled position and its velocity.
    const shown = new Float64Array(C.MAX_GHOSTS), dyingShown = new Float64Array(C.MAX_GHOSTS), hpShown = new Float64Array(C.MAX_GHOSTS);
    // `view` per slot: where it is drawn (x, y, z) and its sprite's foot with the bob (beams and bars start there).
    const flashUntil = new Float64Array(C.MAX_GHOSTS), sample = new Float64Array(C.MAX_GHOSTS * 7), view = new Float64Array(C.MAX_GHOSTS * 4);
    // Per slot, the drawing it shows (the lab's view and mirror, a general's sector) so it turns only when it moves.
    const viewShown = new Int8Array(C.MAX_GHOSTS), mirrorShown = new Uint8Array(C.MAX_GHOSTS), sectorShown = new Int8Array(C.MAX_GHOSTS).fill(-1);
    for (let i = 0; i < C.MAX_GHOSTS; i++) {
      const node = createNode({ visible: false });
      addChild(group, node);
      const o = owner("ghost", i);
      target(node, o);
      ghostNodes.push(node); ghostOwners.push(o);
    }
    const bossNode = createNode({ visible: false }), bossOwner = owner("boss", -1);
    addChild(group, bossNode);
    target(bossNode, bossOwner);
    // Each drop: the item, its aura, the halo and pulsing ring on the ground, the beam over it once landed, the streak
    // behind it while it falls, the scorch where it struck.
    const dropNodes = pool(C.MAX_DROPS, null), auras = pool(C.MAX_DROPS, null), halos = pool(C.MAX_DROPS, null), pulses = pool(C.MAX_DROPS, null);
    const dropBeams = pool(C.MAX_DROPS, null), streaks = pool(C.MAX_DROPS, null), scorches = pool(C.MAX_DROPS, null);
    // Each drop is called down by a thick beam of its own colour from the sky, as a gorilla is; and the shield is a
    // bubble round every player while it lasts.
    const dropColumns = pool(C.MAX_DROPS, null), bubbles = pool(C.MAX_PLAYERS, null);
    const dropShown = new Float64Array(C.MAX_DROPS), dropLanded = new Uint8Array(C.MAX_DROPS);
    // The mist bursting from a drop's foot as it strikes: puffs from a ring, each its start, place, heading and colour.
    const mists = pool(MISTS, null), mistAt = new Float64Array(MISTS).fill(-1e9), mistPlace = new Float64Array(MISTS * 6);
    let mistNext = 0;
    // A drop taken: its power-up on the one who took it, each its start, its taker and kind; a column, a flash, two rings.
    const powerColumns = pool(POWERS, null), powerFlashes = pool(POWERS, null), powerRings = pool(POWERS * 2, null);
    const powerAt = new Float64Array(POWERS).fill(-1e9), powerBy = new Float64Array(POWERS), powerKind = new Uint8Array(POWERS), powerSparked = new Uint8Array(POWERS);
    let powerNext = 0;
    const orbNodes = pool(MAX_ORBS, null);
    // The monkeys, two a player (left, right); the rocks they fire (from, to, and when, seconds on the page's clock);
    // where this page's own two stand (x, y, z each), to fire from.
    const monkeyNodes = pool(C.MAX_PLAYERS * 2, null);
    const rockNodes = pool(MAX_ROCKS, MODELS.laserBurst()), rockPath = new Float64Array(MAX_ROCKS * 6), rockAt = new Float64Array(MAX_ROCKS).fill(-1);
    const myMonkeys = new Float64Array(6), MONKEY_AT = { x: 0, y: 0, z: 0 };
    // Each player's glow (by their slot in the hunt), and when the monkeys last came to each.
    const playerGlows = pool(C.MAX_PLAYERS, null), giftAt = new Float64Array(C.MAX_PLAYERS).fill(-1e9);
    // Whether each player held monkeys last frame, so losing them to a hit can shriek.
    const monkeysHad = new Uint8Array(C.MAX_PLAYERS);
    let rockNext = 0, monkeysOn = false;
    // The graves: each player's gone down, the player it is for, where and which way it faces, when it rose and sank.
    const graveNodes = pool(MAX_GRAVES, MODELS.gravestone()), graveHeads = pool(MAX_GRAVES, null);
    const graveFor = new Float64Array(MAX_GRAVES), graveAt = new Float64Array(MAX_GRAVES * 3), graveRose = new Float64Array(MAX_GRAVES), graveSank = new Float64Array(MAX_GRAVES);
    // A copy of each character's head, made the first time one goes down (its parts' meshes, shared with the crew's).
    const heads = new Map();
    // The lightning drop's bolt, and the bolts it calls down: one a ghost, a gorilla and the boss.
    const STRIKES = C.MAX_GHOSTS + C.BRUTE.max + 1;
    const boltDrop = pool(1, MODELS.lightningBolt())[0], strikeNodes = pool(STRIKES, null), strikeGlows = pool(STRIKES, null);
    const strikeHeard = new Float64Array(STRIKES);
    const heraldWisps = pool(HERALD_WISPS, null), heraldBeam = pool(1, null)[0], heraldGlow = pool(1, null)[0];
    // The herald's launch as the scene may dress it: how strongly its beam holds it (0 to 1) and where its middle is, in
    // the scene's own frame (`launch`).
    const LAUNCH = { k: 0, x: 0, y: 0, z: 0 };
    // The gorillas: the island's own gorilla rig in its glowing code green, one per slot, every part shootable; each
    // slot's arrival beam, ground glow, landing flash and two rings.
    const B = C.BRUTE, BP = SIM.BRUTE_PHASE;
    const rigs = [], bruteOwners = [];
    for (let i = 0; i < B.max; i++) {
      const rig = BL.agent.create({ managed: true, form: "code", groundAt: () => 0, scale: BRUTE_SCALE });
      rig.root.visible = false;
      rig.root.sightHidden = true;
      addChild(group, rig.root);
      const o = owner("brute", i);
      // its drawn body's meshes (clanker-body.js), or without it the rig's own parts
      const meshes = (node) => { if (node.geometry) target(node, o); for (const child of node.children) meshes(child); };
      if (rig.body) { for (const r of rig.body.rigs) meshes(r); rig.body.onRig = meshes; }
      else for (const name in rig.parts) { const part = rig.parts[name]; if (part && part.geometry) target(part, o); }
      rigs.push(rig); bruteOwners.push(o);
    }
    // The skeletons: a crawling upper body in each slot too (ghost-models.js `skeletonParts`), shown in place of the
    // gorilla when the slot's `kind` is 1, every bone shootable. The chest leans up from the hips, its tail dragging and
    // its arms pulling it along; `cycle` is the crawl's phase (0..1), the left arm half a cycle from the right.
    // One skeleton's bones, each shootable for `o` (a new-enemy card's has none), the whole of it `BONES_SCALE` its
    // model's size.
    const buildSkeleton = (o) => {
      const P = MODELS.skeletonParts();
      const node = (geometry, x, y, z) => createNode({ geometry, position: { x, y, z } });
      const root = createNode({ visible: false, sightHidden: true, scale: { x: BONES_SCALE, y: BONES_SCALE, z: BONES_SCALE } });
      const torso = node(P.chest, 0, CRAWL.y, 0), tail = node(P.tail, 0, 0, -0.1), skull = node(P.skull, 0, 0.06, 0.5), jaw = node(P.jaw, 0, 0.03, 0);
      const shL = node(P.upper, CRAWL.sx, CRAWL.sy, CRAWL.sz), shR = node(P.upper, -CRAWL.sx, CRAWL.sy, CRAWL.sz);
      const foL = node(P.fore, 0, -CRAWL.l1, 0), foR = node(P.fore, 0, -CRAWL.l1, 0);
      addChild(skull, jaw);
      addChild(shL, foL);
      addChild(shR, foR);
      addChild(torso, tail, skull, shL, shR);
      addChild(root, torso);
      if (o) for (const n of [torso, tail, skull, jaw, shL, shR, foL, foR]) target(n, o);
      return { root, torso, tail, skull, jaw, shL, shR, foL, foR, cycle: 0 };
    };
    const skels = [];
    for (let i = 0; i < B.max; i++) {
      const k = buildSkeleton(bruteOwners[i]);
      addChild(group, k.root);
      skels.push(k);
    }
    // The spiders, a rig a slot: its body, and each leg turned toward its foot from its hip on the head (`turn`), raised
    // there by its femur (`hip`), the tibia from the knee and the tarsus from the ankle, bent down by its fixed bend.
    // Right legs from the front, at [x, z, rest yaw, rest reach]; the left mirror them. Each leg keeps where its foot
    // stands on the island and, stepping, where it lifted from and where it will land (`feet`, `from`, `to`, three a leg)
    // and how far through the step it is (`stepT`, below 0 while planted).
    const SPIDER_LEGS = [[0.2, 0.36, -1.0, 1.15], [0.24, 0.2, -0.4, 1.0], [0.24, 0.04, 0.35, 1.0], [0.2, -0.12, 1.0, 1.1]];
    const LEG = MODELS.SPIDER_LEG;
    // One spider, its body and legs shootable for `o` (a new-enemy card's has none), at `scale` its model's size.
    const buildSpider = (o, scale) => {
      const P = MODELS.spiderParts();
      const root = createNode({ visible: false, sightHidden: true, scale: { x: scale, y: scale, z: scale } });
      const body = createNode({ geometry: P.body });
      addChild(root, body);
      if (o) target(body, o);
      const legs = [];
      for (let k = 0; k < 8; k++) {
        const [x, z, yaw, reach] = SPIDER_LEGS[k % 4], side = k < 4 ? 1 : -1, hx = side * x;
        const turnNode = createNode({ position: { x: hx, y: MODELS.SPIDER_HIP, z } });
        const hip = createNode({ geometry: P.femur }), knee = createNode({ geometry: P.tibia, position: { x: LEG.femur, y: 0, z: 0 } });
        const ankle = createNode({ geometry: P.tarsus, position: { x: LEG.tibia, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: -LEG.bend } });
        addChild(knee, ankle);
        addChild(hip, knee);
        addChild(turnNode, hip);
        addChild(body, turnNode);
        if (o) target(hip, o);
        // Alternating fours: right 1 and 3 with left 2 and 4, then the others.
        legs.push({ turn: turnNode, hip, knee, ankle, hx, hz: z, restX: hx + side * Math.cos(yaw) * reach, restZ: z - Math.sin(yaw) * reach,
          group: (k % 4 + (side > 0 ? 0 : 1)) % 2 });
      }
      return { root, body, legs, spat: 0, planted: false, feet: new Float64Array(24), from: new Float64Array(24), to: new Float64Array(24), stepT: new Float64Array(8).fill(-1) };
    };
    const spiders = [];
    for (let i = 0; i < B.max; i++) {
      const k = buildSpider(bruteOwners[i], SPIDER_SCALE);
      addChild(group, k.root);
      spiders.push(k);
    }
    // The tarsus's reach from the knee, folded into one straight part for the IK (its length, and the angle it stands
    // below the tibia's line).
    const LOWER = Math.hypot(LEG.tibia + LEG.tarsus * Math.cos(LEG.bend), LEG.tarsus * Math.sin(LEG.bend));
    const LOWER_TILT = Math.atan2(-LEG.tarsus * Math.sin(LEG.bend), LEG.tibia + LEG.tarsus * Math.cos(LEG.bend));
    // The spiderlings, one node a slot over their two strides, each a target of its own.
    const lingNodes = pool(C.LING.max, MODELS.spiderling(0), { sightHidden: true, scale: { x: LING_SCALE, y: LING_SCALE, z: LING_SCALE } });
    const lingOwners = lingNodes.map((node, i) => { const o = owner("ling", i); target(node, o); return o; });
    const lingShown = new Float64Array(C.LING.max), lingBit = new Float64Array(C.LING.max), lingRun = new Float64Array(C.LING.max), lingPhase = new Int8Array(C.LING.max);
    const lingBeams = pool(LING_BEAMS, null), lingGlows = pool(LING_BEAMS, null);
    const lingX = new Float64Array(C.LING.max), lingZ = new Float64Array(C.LING.max);
    // The hourglasses: the tower, its glass, the sand above and below the neck, its crystal and the orbs circling it; a
    // green ring pulsing round each and the green beam held on its crystal.
    const buildGlass = (o) => {
      const P = MODELS.hourglassParts();
      const root = createNode({ visible: false, sightHidden: true }), frame = createNode({ geometry: P.frame }), glass = createNode({ geometry: P.glass });
      const top = createNode({ geometry: P.sandTop, position: { x: 0, y: MODELS.HOURGLASS_NECK + 0.04, z: 0 } });
      const bottom = createNode({ geometry: P.sandBottom, position: { x: 0, y: MODELS.HOURGLASS_FLOOR + 0.01, z: 0 } });
      const crystal = createNode({ geometry: P.crystal, position: { x: 0, y: MODELS.HOURGLASS_CRYSTAL, z: 0 } });
      const orbs = Array.from({ length: GLASS_ORBS }, () => createNode({ geometry: P.orb }));
      addChild(root, frame, top, bottom, crystal, ...orbs, glass);
      if (o) { target(frame, o); target(glass, o); target(crystal, o); }
      return { root, top, bottom, crystal, orbs };
    };
    // The tower's living parts at `s` seconds: its crystal turning and breathing, and its orbs circling in three tilted
    // bands at their own heights and speeds, the middle one the other way round.
    const poseGlass = (k, s) => {
      k.crystal.rotation.y = s * 1.6;
      const breathe = 1 + 0.08 * Math.sin(s * 3.2);
      k.crystal.scale.x = k.crystal.scale.y = k.crystal.scale.z = breathe;
      for (let n = 0; n < GLASS_ORBS; n++) {
        const node = k.orbs[n], band = n % 3, a = (band === 1 ? -1 : 1) * s * (1.5 - 0.3 * band) + n * 2.4;
        const r = 1.05 + 0.18 * band + 0.06 * Math.sin(s * 1.3 + n), tilt = (band - 1) * 0.35;
        node.position.x = Math.cos(a) * r;
        node.position.z = Math.sin(a) * r;
        node.position.y = 0.95 + band * 0.95 + Math.sin(a) * r * tilt + 0.1 * Math.sin(s * 2.1 + n * 1.7);
        const size = 0.85 + 0.3 * Math.sin(s * 5 + n * 1.3);
        node.scale.x = node.scale.y = node.scale.z = size;
      }
    };
    const glasses = [], glassRings = pool(B.max, null), glassBeams = pool(B.max, null);
    for (let i = 0; i < B.max; i++) {
      const k = buildGlass(bruteOwners[i]);
      addChild(group, k.root);
      glasses.push(k);
    }
    // The glowing "$" over each big spider and each spiderling.
    const spiderDollars = pool(B.max, MODELS.dollar()), lingDollars = pool(C.LING.max, MODELS.dollar());
    let fiatVoiceAt = -1e9;
    // Each spider's venom glob in flight and the green splash where the last one landed.
    const venoms = pool(B.max, MODELS.spiderParts().venom), puddles = pool(B.max, null), venomRings = pool(B.max, null);
    let lingCried = -1e9;
    const puddleAt = new Float64Array(B.max).fill(-1e9), puddleX = new Float64Array(B.max), puddleZ = new Float64Array(B.max);
    // By kind (gorilla, skeleton, spider, hourglass), built once so drawing a brute builds nothing: each slot's bodies,
    // and each kind's height, base health and death pixels. Each is drawn as tall as the rules' shots meet it
    // (ghost-sim.js `HIT.bruteH`).
    const bodies = rigs.map((rig, i) => [rig.root, skels[i].root, spiders[i].root, glasses[i].root]);
    const KIND_H = [BRUTE_H, BONES_H, SPIDER_H, GLASS_H], KIND_HP = [B.hp, C.BONES.hp, C.SPIDER.hp, C.HOURGLASS.hp];
    if (KIND_H.some((h, k) => h !== SIM.HIT.bruteH[k])) throw new Error("ghost-game: an enemy's height differs from ghost-sim.js HIT.bruteH");
    const KIND_PIXELS = [PIXELS.gorilla, PIXELS.skeleton, PIXELS.spider, PIXELS.hourglass];
    // A brute's body as this page draws it, how tall it stands and its full health this round.
    const bodyOf = (i, b) => bodies[i][b.kind];
    const heightOf = (b) => KIND_H[b.kind];
    const fullHp = (b) => SIM.hpOf(KIND_HP[b.kind], S.round);
    // Every body of slot `i` but the one its brute of kind `kind` wears put away, and its kind's extras with them.
    const hideOthers = (i, kind) => {
      const roots = bodies[i];
      for (let k = 0; k < roots.length; k++) if (k !== kind) roots[k].visible = false;
      if (kind !== 2) venoms[i].visible = spiderDollars[i].visible = false;
      if (kind !== 3) glassRings[i].visible = glassBeams[i].visible = false;
    };
    // The elixirs on the totems: each a sprite with its glow, and which were taken as last drawn.
    const elixirNodes = pool(C.ELIXIR.max, null), elixirGlows = pool(C.ELIXIR.max, null);
    let elixirsShown = 0, reviveShown = 0;
    // A player brought back glows the elixir's orange for REVIVE_GLOW_MS, as a drop does where it lies: an aura round
    // them and, on the ground at their feet, a pulsing glow with a ring rolling out of it.
    const reviveAura = pool(1, null)[0], reviveHalo = pool(1, null)[0], revivePulse = pool(1, null)[0];
    let reviveGlowFor = 0, reviveGlowAt = -1e9;
    const arriveBeams = pool(B.max, null), arriveGlows = pool(B.max, null), landFlashes = pool(B.max, null), landRings = pool(B.max * 2, null);
    const bruteShown = new Float64Array(B.max), brutePhase = new Int8Array(B.max), bruteLand = new Float64Array(B.max).fill(-1e9);
    const bruteSlam = new Float64Array(B.max), bruteX = new Float64Array(B.max), bruteZ = new Float64Array(B.max), bruteY = new Float64Array(B.max);
    const bruteAt = new Float64Array(B.max), bruteSpeed = new Float64Array(B.max);
    const boltNode = pool(1, null)[0], boltGlow = pool(1, null)[0];
    const beams = pool(MAX_BEAMS, MODELS.beam()), souls = pool(MAX_SOULS, MODELS.soul(), { smokeOpacity: 0.85 });
    const ring = pool(1, MODELS.shockwave())[0], zapBeam = pool(1, MODELS.zap())[0];
    keep(MODELS.blight().dark); keep(MODELS.blight().veins);
    keep(MODELS.beam()); keep(MODELS.zap()); keep(MODELS.soul()); keep(MODELS.shockwave()); keep(MODELS.gravestone());
    keep(MODELS.orb(false)); keep(MODELS.orb(true)); keep(MODELS.rock()); keep(MODELS.laserBurst()); keep(MODELS.lightningBolt()); keep(MODELS.spiderParts().venom); keep(MODELS.spiderling(0)); keep(MODELS.spiderling(1)); keep(MODELS.dollar());
    for (let i = 0; i < C.WEAPON.damage.length - 1; i++) keep(MODELS.laserBolt(i));

    // ---------- the hunt's place on this page ----------
    // A snapshot after a gap (a page joining a hunt under way, or back from where no frames came) holds the cues its first
    // frame would play for everything that happened meanwhile (`catchUp`, `audio.hush`); a hunt seen from its lobby or
    // frame by frame plays them all.
    const CATCH_UP_MS = 1500;
    let catchUp = false, snapAt = -Infinity;
    const restore = (snap) => {
      if (!sim.load(snap)) return;
      const now = clock();
      if (S.state !== ST.IDLE && S.state !== ST.GATHER && (prevState === ST.IDLE || now - snapAt > CATCH_UP_MS)) catchUp = true;
      heardAt = snapAt = now;
    };
    const sync = BL.ghostSync.create({
      npcSync,
      onSnapshot: (snap) => { if (npcSync.role === "follow") restore(snap); },
      onMotion: (frame) => { if (npcSync.role === "follow") motionIn(frame); }
    });
    let skew = 0, heardAt = 0, idleAt = -Infinity, startAskedAt = 0, prevState = ST.IDLE, lastRole = "";
    // The clock the hunt runs on: the server's as its socket has it (the room's before it has spoken), plus the debug
    // `simulate`'s skew.
    const clock = () => npcSync.serverNow() + skew;
    // The hunt's own time: held where it stopped while paused (a follower's snapshots move its start on only 4 a second),
    // and on a following page as far behind as it draws the hunt (`lag`, `smooth`), so every animation keyed to the
    // rules' times keeps step with the places it is drawn at.
    let lag = 0;
    const huntTime = () => S.paused ? S.now : clock() - S.epoch - lag;
    const togglePause = () => { if (sim.pause(!S.paused, clock())) audio.play("thump"); };
    // This page's player in the hunt: its account (the server's id for it) when following, 1 when alone.
    const myId = () => npcSync.role === "solo" ? 1 : (npcSync.link && npcSync.link.id) || net.state.selfId;

    // ---------- the server's motion ----------
    // A following page hears where every ghost, gorilla, spiderling and the boss stands each server tick (game-wire.js
    // frames, `motionIn`) and keeps the last moments (`motionPast`, a game-timeline.js table laid out as the rules'
    // target table: [id's low 16 bits, x, y, z, heading, flags]); each frame `smooth` writes the places as they stood
    // `INTERP_MS` behind the newest over the sim's own, eased between ticks, so everything that reads the sim draws the
    // hunt as it stood then, and sets `lag` so the hunt's clock does too. The state the server sends a few times a
    // second still says what is there and what it does. Too far from what came (a gap, a new hunt), it draws the sim's
    // own places as they come, eased (`lag` 0).
    const MOTION_W = 6, MOTION_TYPE = [0, SIM.TARGET_BRUTES, SIM.TARGET_LINGS, SIM.TARGET_BOSS];
    const motionPast = BL.gameTimeline.create({ slots: SIM.TARGET_SLOTS, width: MOTION_W, depth: 12, lerp: [1, 2, 3] });
    const motionRows = new Float64Array(SIM.TARGET_SLOTS * MOTION_W), motionAt = new Float64Array(SIM.TARGET_SLOTS * MOTION_W);
    const motionIn = (f) => {
      motionRows.fill(0);
      for (let i = 0; i < f.count; i++) {
        const k = i * BL.gameWire.ROW_WIDTH, type = f.rows[k], base = MOTION_TYPE[type];
        if (base === undefined) continue;
        const o = (base + f.rows[k + 1]) * MOTION_W;
        if (o >= motionRows.length || type === 3 && f.rows[k + 1]) continue;
        motionRows[o] = f.rows[k + 2]; motionRows[o + 1] = f.rows[k + 3]; motionRows[o + 2] = f.rows[k + 4]; motionRows[o + 3] = f.rows[k + 5];
        motionRows[o + 4] = f.rows[k + 6]; motionRows[o + 5] = 1;
      }
      // A hunt's time only goes forward: one going back is a new hunt (or the server picking one up again).
      if (motionPast.count && !(f.gameMs > motionPast.newest)) motionPast.clear();
      motionPast.push(f.gameMs, motionRows);
      const me = myId();
      for (let i = 0; i < f.confirms; i++) if (f.confirm[i * BL.gameWire.CONFIRM_WIDTH] === me) confirmed++;
    };
    const smooth = (now) => {
      lag = 0;
      if (S.paused || S.state === ST.IDLE || !motionPast.count) return;
      const want = now - S.epoch - INTERP_MS;
      if (want < motionPast.oldest - INTERP_MS || want > motionPast.newest + 4 * INTERP_MS) return;
      motionPast.sample(want, motionAt);
      lag = INTERP_MS;
      const W = MOTION_W;
      for (let i = 0; i < C.MAX_GHOSTS; i++) {
        const g = sim.ghosts[i], o = i * W;
        if (g.on && motionAt[o + 5] && motionAt[o] === (g.id & 0xffff)) { g.x = motionAt[o + 1]; g.y = motionAt[o + 2]; g.z = motionAt[o + 3]; }
      }
      for (let i = 0; i < B.max; i++) {
        const b = sim.brutes[i], o = (SIM.TARGET_BRUTES + i) * W;
        if (b.on && motionAt[o + 5] && motionAt[o] === (b.id & 0xffff)) { b.x = motionAt[o + 1]; b.y = motionAt[o + 2]; b.z = motionAt[o + 3]; b.heading = motionAt[o + 4]; }
      }
      for (let i = 0; i < C.LING.max; i++) {
        const l = sim.lings[i], o = (SIM.TARGET_LINGS + i) * W;
        if (l.on && motionAt[o + 5] && motionAt[o] === (l.id & 0xffff)) { l.x = motionAt[o + 1]; l.z = motionAt[o + 3]; l.heading = motionAt[o + 4]; }
      }
      const o = SIM.TARGET_BOSS * W;
      if (S.bossOn && motionAt[o + 5]) { S.bossX = motionAt[o + 1]; S.bossZ = motionAt[o + 3]; }
    };

    // Every hunter's rifle never runs dry; each one's own setting comes back with the dawn.
    const ammo = new Map();
    const armHunter = (cave) => {
      if (!cave || ammo.has(cave)) return;
      ammo.set(cave, cave.weapon.unlimited);
      cave.weapon.unlimited = true;
      if (cave === crew.player && !hub.gorillaActive()) hub.readyGun();
    };
    const disarmHunters = () => {
      // Only revoke ammunition this hunt granted. The arena may already have revoked its own loan on exit.
      for (const [cave, was] of ammo) if (!was) cave.weapon.unlimited = false;
      ammo.clear();
    };

    // ---------- the herald, clicked ----------
    const pickOoga = () => {
      const own = net.ownCharacter(), mine = own && crew.cavemen.get(own.handle);
      if (mine && !hub.mayDriveOoga(mine) && !mine.remoteControlled) return mine;
      for (const cave of crew.list) {
        if (hub.mayDriveOoga(cave) || cave.remoteControlled || !cave.root.visible || crew.stateOf(cave) === "away") continue;
        if (cave.state === "working" || cave.state === "chilling") return cave;
      }
      return null;
    };
    // A hunter needs an Ooga: the visitor's own, or a free one; false (with a toast) when there is none to be had.
    const hunter = () => {
      if (hub.gorillaActive()) { hub.hud.toast("Ghost hunts are for Oogas · let go of the gorilla first"); return false; }
      if (crew.player) return true;
      const cave = pickOoga();
      if (!cave) { hub.hud.toast("Pick an Ooga Booga first, then wake the ghost"); return false; }
      return hub.selectOoga(cave);
    };
    // The lobby's Ready (the button, R, or the herald clicked again): this page's player is in.
    const readyUp = () => {
      if (S.state !== ST.GATHER || !hunter()) return;
      const me = sim.playerById(myId());
      if (!(me && me.ready) && sim.full()) { hub.hud.toast(`The hunt is full · ${MAX_READY} hunters at most`); return; }
      declined = false;
      audio.open();
      if (npcSync.role === "follow") sync.ready();
      else sim.ready(myId());
      // Take the aiming view inside the press; the rifle becomes available when the hunt enables combat.
      if (crew.player && !hub.gorillaActive()) hub.readyGun();
    };
    let declined = false;
    const decline = () => { declined = true; hud.lobby(null); };
    // ---------- the lobby and the waiting room ----------
    // The lobby's rows (one a player there, pooled) and the key its card was last drawn for.
    const LOBBY_ROWS = Array.from({ length: C.MAX_PLAYERS }, () => ({ id: 0, name: "", ready: false, host: false }));
    let lobbyShown = -1, padFrame = -1;
    // Debug only (Shift+9): the stand-in hunters of a mock hunt's end, by id: their names and Oogas from the roster.
    const MOCK = new Map();
    const nameOf = (id) => {
      if (MOCK.has(id)) return MOCK.get(id).name;
      if (id === myId()) {
        const me = net.state.me;
        return me ? `${me.display || me.login} (you)` : "You";
      }
      const rec = net.remotes.get(id);
      return rec ? rec.display || rec.login || "A hunter" : "A hunter";
    };
    // While the lobby is open (and this visitor has not said "not this time"): who is there and who is ready, and the
    // seconds left; drawn again only when one of those changes.
    const drawLobby = (t) => {
      // Only a page in the arena is invited (a spectator watching from outside it follows the hunt but never the lobby).
      if (S.state !== ST.GATHER || declined || !inZone(hub.zoneOf(crew.player))) { lobbyShown = -1; hud.lobby(null); return; }
      const secs = Math.max(0, Math.ceil((S.endsAt - t) / 1000));
      let count = 0, readyBits = 0, ids = 0, meReady = false, hostReady = !S.startedBy;
      for (const q of sim.players) {
        if (!q.on || count >= LOBBY_ROWS.length) continue;
        LOBBY_ROWS[count].ready = !!q.ready; LOBBY_ROWS[count].id = q.id; LOBBY_ROWS[count].host = q.id === S.startedBy;
        if (q.id === S.startedBy && q.ready) hostReady = true;
        if (q.ready) readyBits += 1 << count;
        if (q.id === myId() && q.ready) meReady = true;
        ids += q.id * (count + 1);
        count++;
      }
      const signIn = !!net.state.backend && !net.state.me;
      // A pad's A is the card's Ready and its B "Not this time", for presses made while the card is up.
      if (lobbyShown === -1) padFrame = pad.frame;
      else if (pad.frame !== padFrame) {
        padFrame = pad.frame;
        if (padActions.pressed & PAD.act) readyUp();
        else if (padActions.pressed & PAD.back && !meReady) { decline(); return; }
      }
      // One number for all of it: seconds, how many, which (a sum of ids by place), who is ready, and the two flags.
      const key = secs * 1e14 + count * 1e12 + (ids % 10000) * 1e8 + readyBits * 8 + (hostReady ? 4 : 0) + (meReady ? 2 : 0) + (signIn ? 1 : 0);
      if (key === lobbyShown) return;
      lobbyShown = key;
      for (let i = 0; i < count; i++) LOBBY_ROWS[i].name = nameOf(LOBBY_ROWS[i].id);
      // Until the host is ready nothing starts: they are asked, and everyone else waits on them.
      const goal = !hostReady ? S.startedBy === myId() ? `Ready up to start the hunt · ${secs} s` : `Waiting for the host to ready up · ${secs} s`
        : `Gather by ${hub.gatherAt || "the banana pile"} and ready up · starts in ${secs} s`;
      hud.lobby(key, goal, LOBBY_ROWS, count, meReady, signIn);
    };
    // Waiting room: the hunt is on and this visitor is not in it (they did not ready, came later or left it): the arena
    // walks them out to its hallway until the hunt ends (`hub.spectate`).
    const waiting = () => {
      if (S.state < ST.LAP || S.state > ST.DEFEAT) return false;
      const me = sim.playerById(myId());
      return quitting || !(me && me.inGame);
    };
    // This page's player quit the hunt under way (the arena's Exit), out of it here at once while the host hears.
    let quitting = false;
    const quit = () => {
      if (off(S.state) || quitting) return;
      quitting = true;
      if (npcSync.role === "follow") sync.leave();
      else sim.leave(myId());
      letGo();
    };
    let spectating = false;
    const spectate = (on) => {
      if (on === spectating) return;
      spectating = on;
      if (on) {
        hub.spectate(true);
        hub.hud.toast(hub.waitingToast);
      } else hub.spectate(false);
    };
    const tapHerald = () => {
      if (S.state === ST.GATHER) { readyUp(); return; }
      if (S.state !== ST.IDLE || !hunter()) return;
      // Its "oogaa" plays as the lobby opens (`onState`), on every page.
      audio.open();
      if (npcSync.role === "follow") {
        sync.start(SKIP);
        startAskedAt = clock();
        hub.hud.toast("The ghost stirs…");
      } else sim.start(clock(), myId(), SKIP);
    };

    // ---------- presence: who the ghosts can see ----------
    const PLAYER_AT = { x: 0, y: 0, z: 0 };
    // Where a hunting player stands now: this page's own Ooga live, another's as the room last had it.
    const playerAt = (id) => {
      const cave = crew.player;
      if (id === myId() && cave) {
        const p = local(cave.root.position);
        PLAYER_AT.x = p.x; PLAYER_AT.y = p.y - cave.baseY; PLAYER_AT.z = p.z;
        return PLAYER_AT;
      }
      const rec = net.remotes.get(id);
      if (rec) { const p = local(rec); PLAYER_AT.x = p.x; PLAYER_AT.y = p.y; PLAYER_AT.z = p.z; return PLAYER_AT; }
      const p = sim.playerById(id);
      if (!p) return null;
      PLAYER_AT.x = p.x; PLAYER_AT.y = p.y; PLAYER_AT.z = p.z;
      return PLAYER_AT;
    };
    const inArena = (x, y, z) => y > -1.5 && Math.hypot(x, z) <= ARENA_R;
    let localHere = false;
    // A page alone presents its own player to its hunt (the server presents everyone from the poses they send).
    const gatherPlayers = () => {
      sim.beginPresence();
      const cave = crew.player;
      localHere = false;
      if (cave && !hub.gorillaActive()) {
        const p = local(cave.root.position), feet = p.y - cave.baseY;
        if (inZone(hub.zoneOf(cave)) && inArena(p.x, feet, p.z)) { sim.present(myId(), p.x, feet, p.z); localHere = true; }
      }
      // The debug stand-in (Shift+E) lies where it was laid until it is brought back (and a moment more), or the round ends.
      if (bot.on && (!(S.state === ST.ACTIVE || S.state === ST.BOSS) || bot.dropAt && huntTime() >= bot.dropAt)) { bot.on = false; sim.debug.dropBot(); }
      if (bot.on) sim.present(SIM.REVIVE_BOT, bot.x, bot.y, bot.z);
    };
    const bot = { on: false, x: 0, y: 0, z: 0, dropAt: 0, head: "" };

    // ---------- what a spectator hears of the hunters ----------
    // A hunter hears their own hurt (`followMe`) and their own hits (`hitAs`); a page not in the hunt (a hallway
    // spectator, or a hunter who left it) hears any hunter's hurt from the snapshots, at most one cue a frame. A slot's
    // first sight of a hunter only takes its count, so joining late sounds nothing that happened before.
    const segSeen = new Int8Array(C.MAX_PLAYERS).fill(-1), idSeen = new Float64Array(C.MAX_PLAYERS);
    const hearHurts = () => {
      const me = sim.playerById(myId()), hunter = !!me && !!me.inGame && !quitting, fight = S.state >= ST.COUNTDOWN && S.state <= ST.DEFEAT;
      let hurt = false;
      for (let i = 0; i < C.MAX_PLAYERS; i++) {
        const q = sim.players[i];
        if (!fight || !q.on || !q.inGame || q.id === myId()) { segSeen[i] = -1; continue; }
        if (idSeen[i] !== q.id) { idSeen[i] = q.id; segSeen[i] = -1; }
        if (segSeen[i] >= 0 && q.seg < segSeen[i]) hurt = true;
        segSeen[i] = q.seg;
      }
      if (hurt && !hunter) audio.play("hurt");
    };
    // Another player's rifle in the arena (net.js `subscribeShots`; the room relays an arena player's shots to the arena
    // and both halves of its hallway, `watchesGhost`): its sound, once, at this page's level. A shot from outside the
    // arena sounds nothing here; this page's own sounds in `shot`.
    const offShots = net.subscribeShots((id) => {
      const rec = net.remotes.get(id);
      if (rec && inZone(rec.zone)) audio.play("shot");
    });

    // ---------- this page's own Ooga in the hunt ----------
    let segShown = -1, knockT = 0, knockX = 0, knockZ = 0;
    const followMe = (dt, t) => {
      const cave = crew.player, me = sim.playerById(myId());
      const hunting = S.state >= ST.COUNTDOWN && S.state <= ST.DEFEAT;
      if (!cave || !me || !hunting) { segShown = me ? me.seg : -1; return; }
      const health = cave.health;
      if (segShown >= 0 && me.seg < segShown) {
        crew.damage(cave, me.seg === 0 ? 25 : 25 / C.PLAYER_SEGMENTS * (segShown - me.seg), true);
        hud.flash("hurt");
        audio.play("hurt");
        const p = local(cave.root.position), dx = p.x - me.hitX, dz = p.z - me.hitZ, d = Math.hypot(dx, dz) || 1;
        knockT = 0.16; knockX = dx / d * 6; knockZ = dz / d * 6;
      } else if (segShown >= 0 && me.seg > segShown && !health.stunned) health.value = 100;
      segShown = me.seg;
      if (t < me.frozenUntil) {
        if (!health.stunned) crew.damage(cave, 25, false);
        health.value = 0;
      } else if (!health.stunned) health.delay = Math.max(health.delay, 0.5);
      if (knockT > 0) {
        knockT -= dt;
        hub.pull(cave, knockX * dt, knockZ * dt);
      }
    };

    // ---------- night ----------
    // Off: no hunt, or only its lobby. The night, the rocks and the closed arena begin at LAP.
    const off = (st) => st === ST.IDLE || st === ST.GATHER;
    let nightK = 0, dim = 0;
    // The blight: dark corrupted ground spreading out from the pile over the meadow (which lies at y 0) as the night
    // falls, reaching a little past the ring wall, its veins pulsing, and drawing back into the pile as the dawn lifts
    // it; laid just over the ground, under every other mark on it (the drops' glows and rings stand from 0.02 up). Its
    // dark is solid, so the blended light over it always shows, and comes and goes by its size alone.
    const BLIGHT_D = hub.ringRadius * 2 / 0.86 + 2;
    const blightDark = pool(1, null)[0], blightVeins = pool(1, null)[0];
    const drawBlight = (now) => {
      if (!BLIGHT) return;
      const k = nightK, d = BLIGHT_D * (1 - (1 - k) * (1 - k) * (1 - k)), B = MODELS.blight();
      sprite(blightDark, B.dark, 0, 0.008, 0, d, d, k > 0.002 ? 1 : 0, true);
      sprite(blightVeins, B.veins, 0, 0.012, 0, d, d, k * (0.55 + 0.25 * Math.sin(now / 700)), true);
    };
    const nightOf = (t) => {
      const st = S.state;
      if (off(st)) return 0;
      // The night lifts over the whole dawn, which is quick after a defeat.
      if (st === ST.DAWN) return 1 - clamp((t - (S.endsAt - sim.dawnMs())) / sim.dawnMs(), 0, 1);
      return clamp((t - (S.lapAt + nightAt)) / NIGHT_FADE_MS, 0, 1);
    };
    // The hunt's night is darker than the clock's: light, sky and ground all held down, more so while the boss lives.
    const shade = (R) => {
      if (nightK <= 0 && dim <= 0 && hush <= 0 && flash <= 0 && strikeFlash <= 0) return;
      // A lightning flash lights the dark sky and ground for a moment.
      const k = (1 - (1 - NIGHT_KEEP) * ease.inOutQuad(nightK)) * (1 - (1 - BOSS_KEEP) * dim) * (1 - (1 - BANNER_KEEP) * ease.inOutQuad(hush))
        * (1 + 2.2 * Math.max(flash, strikeFlash));
      R.directStrength *= k;
      R.ambientFloor *= k;
      for (let i = 0; i < 3; i++) { R.sky[i] *= k; R.ground[i] *= k; R.clear[i] *= k; R.horizon[i] *= k; R.zenith[i] *= k; }
    };

    // ---------- HUD lines (rebuilt only when what they say changes) ----------
    // ---------- the new-enemy cards ----------
    // A round that brings in new enemies opens with a card for each in turn through its countdown (ghost-sim.js
    // `INTRO_PAGES`, `introMs` a card), the last list the boss's: its name, what it does, and the enemy itself on the card.
    // A ghost is its own picture (`tier`), three hovering ("trio") or one ("float"); the rest are the hunt's own models
    // playing a loop ("clip").
    const INTROS = [
      [{ art: "ghost", layout: "trio", tier: TIERS.plain, name: "Ghosts",
        text: "They float in over the bluff and drift after the nearest Ooga. Each touch takes one of your five health cells, so shoot them down before they reach you." },
      { art: "gorilla", layout: "clip", name: "Gorillas",
        text: "When a round is down to its last two ghosts, a green beam calls a gorilla down. It lands shaking the ground, then leaps at you and slams its fists into everyone near." }],
      [{ art: "general", layout: "trio", tier: TIERS.general, name: "Ghost Generals",
        text: "Big blue ghosts that come with the pack and take more hits. Get within a few metres and an eye beam locks on and burns a health cell. Back away to break it." },
      { art: "skeleton", layout: "clip", name: "Skeletons",
        text: "Called down in a white beam, they crawl after you on their arms with their jaws hanging open. Get too close and one lunges up and bites." },
      { art: "spider", layout: "clip", name: "Giant Spiders",
        text: "Fast and huge. Within 7 m one rears up and spits green venom that splashes everyone where it lands. Kill it and it bursts into fifteen spiderlings." },
      { art: "hourglass", layout: "clip", name: "Halving Hourglass",
        text: "A warded tower that drops in a green beam somewhere inside the walls and stands there under it. While any hourglass stands, every rifle shot does half damage. Smash it first." }],
      [{ art: "wraith", layout: "float", tier: TIERS.wraith, name: "Wraiths",
        text: "Black ghosts edged in white. Within 5 m a wraith grabs at your soul and takes a health cell, and it holds on until you get well away." },
      { art: "swarm", layout: "clip", name: "Fiat Rush",
        text: "When the round is down to its last two ghosts, spiderlings drop in one after another, each in a green beam, up to ten at a time. One bite each, and a bomb clears them fast." }],
      null, null, null, null,
      [{ art: "boss", layout: "float", tier: TIERS.boss, name: "The Boss",
        text: "He shows himself inside the walls three seconds at a time, spitting out every kind of enemy, then vanishes and comes back somewhere else. An hourglass comes with him." }]
    ];
    // Each card's line over its name, and the first moving model of each list, baked while the round before it ends.
    const INTRO_CLIP = INTROS.map((list, i) => {
      if (!list) return null;
      list.forEach((page, n) => { page.kicker = (i === SIM.ROUNDS.length ? `Round ${i + 1} · the boss` : `Round ${i + 1} · new enemy`) + (list.length > 1 ? ` ${n + 1} of ${list.length}` : ""); });
      const clip = list.find((page) => page.layout === "clip");
      return clip ? clip.art : null;
    });
    // The moving models: each built once a visit, its own nodes off the island, posed for each of its `frames` (played
    // at `fps`) and drawn by the HUD's portrait renderer into one of `CARD_MAX` pictures, a picture a frame while its
    // card is coming or up, so none of it costs a frame more than one small drawing. The view takes in `h` round height
    // `y`, the model turned `CARD_TURN` toward it. That renderer draws no pictures, so a pose lists where each "$" floats
    // (`marks`: x, y, z and height, `count` of them) and the "$" is painted over the model there.
    const CARD_W = 320, CARD_H = 220, CARD_MAX = 24, CARD_TURN = -0.55;
    const SWARM = [[-1.15, -0.2], [-0.45, 0.45], [0.3, -0.35], [1.05, 0.25], [-0.6, -0.95], [0.6, -1.05]];
    const FIGURES = {
      // Rearing up to beat its chest, then down on all fours.
      gorilla: { frames: 16, fps: 12, h: 3.2, y: 1.25,
        build: () => { const rig = BL.agent.create({ managed: true, form: "code", groundAt: () => 0, scale: BRUTE_SCALE }); return { root: rig.root, rig }; },
        pose: (k, f) => {
          if (f === 0) { for (let n = 0; n < 20; n++) k.rig.poseManaged(0.05, 0, 0, 0, CARD_TURN, 0, false); k.rig.beat(); }
          k.rig.poseManaged(1 / 12, 0, 0, 0, CARD_TURN, 0, false);
        } },
      // Crawling on its arms, its jaw chattering.
      skeleton: { frames: 16, fps: 12, h: 1.0 * BONES_SCALE, y: 0.38 * BONES_SCALE,
        build: () => { const k = buildSkeleton(null); k.root.visible = true; k.root.rotation.y = CARD_TURN; return k; },
        pose: (k, f) => {
          const u = f / 16, wave = Math.sin(u * TAU), pitch = CRAWL.pitch, chestY = CRAWL.y + 0.025 * Math.abs(wave);
          k.torso.position.y = chestY; k.torso.rotation.x = -pitch; k.torso.rotation.z = 0.07 * wave;
          k.tail.rotation.x = -0.35; k.tail.rotation.y = -0.3 * Math.sin(u * TAU + 0.7);
          k.skull.rotation.x = pitch - 0.15; k.skull.rotation.y = 0.12 * wave;
          k.jaw.rotation.x = LUNGE.open + 0.2 * Math.max(0, Math.sin(u * TAU * 4));
          const hl = handAt(u);
          reachArm(k.shL, k.foL, 1, hl.y, hl.z, pitch, chestY);
          const hr = handAt((u + 0.5) % 1);
          reachArm(k.shR, k.foR, -1, hr.y, hr.z, pitch, chestY);
        } },
      // Walking on the spot, its fours stepping in turn, its "$" over it.
      spider: { frames: 16, fps: 12, h: 2.5, y: 0.95,
        build: () => {
          const k = buildSpider(null, 1);
          k.root.visible = true; k.root.rotation.y = CARD_TURN;
          return { root: k.root, k, marks: new Float64Array(4), count: 1 };
        },
        pose: (q, f) => {
          const u = f / 16, k = q.k;
          k.body.position.y = 0.02 * Math.sin(u * TAU * 2);
          for (const L of k.legs) {
            const a = (u * 2 + L.group * 0.5) * TAU;
            reachLeg(L, L.restX, Math.max(0, Math.sin(a)) * 0.12 - k.body.position.y, L.restZ - 0.14 * Math.cos(a), 0);
          }
          q.marks[1] = 1.45 + 0.05 * Math.sin(u * TAU); q.marks[3] = 0.5;
        } },
      // Spiderlings scuttling on the spot, each with its "$".
      swarm: { frames: 16, fps: 12, h: 1.7, y: 0.4,
        build: () => {
          const root = createNode(), lings = SWARM.map(([x, z], n) => {
            const node = createNode({ geometry: MODELS.spiderling(0), position: { x, y: 0, z }, rotation: { x: 0, y: CARD_TURN * 0.5 + (n % 3 - 1) * 0.35, z: 0 },
              scale: { x: LING_SCALE, y: LING_SCALE, z: LING_SCALE } });
            addChild(root, node);
            return node;
          });
          return { root, lings, marks: new Float64Array(SWARM.length * 4), count: SWARM.length };
        },
        pose: (q, f) => {
          for (let n = 0; n < q.lings.length; n++) {
            const node = q.lings[n], hop = 0.07 * Math.abs(Math.sin((f / 16 * 4 + n * 0.37) * Math.PI)), m = n * 4;
            node.geometry = MODELS.spiderling(((f >> 1) + n) % 2);
            node.position.y = hop;
            q.marks[m] = node.position.x; q.marks[m + 1] = hop + 0.62; q.marks[m + 2] = node.position.z; q.marks[m + 3] = 0.28;
          }
        } },
      // Its sand running through, its orbs circling, swaying a little.
      hourglass: { frames: 24, fps: 8, h: 4.4, y: 1.95,
        build: () => { const k = buildGlass(null); k.root.visible = true; return k; },
        pose: (k, f) => {
          const u = f / 24, top = Math.max(0.05, 1 - u), heap = 0.1 + 0.9 * u;
          k.top.scale.x = k.top.scale.z = Math.sqrt(top); k.top.scale.y = top;
          k.bottom.scale.x = k.bottom.scale.z = Math.sqrt(heap); k.bottom.scale.y = heap;
          k.root.rotation.y = CARD_TURN + 0.25 * Math.sin(u * TAU);
          poseGlass(k, f / 8);
        } }
    };
    const cardFrames = Array.from({ length: CARD_MAX }, () => { const c = document.createElement("canvas"); c.width = CARD_W; c.height = CARD_H; return c; });
    const cardFigures = {}, cardCamera = createCamera({ fov: 28, near: 0.1, far: 60 });
    let cardCanvas = null, cardRenderer = null, cardArt = "", cardBaked = 0;
    // Draws the next frame of `art`'s loop, if any is left (a new model starts over).
    const bakeCard = (art) => {
      const F = FIGURES[art];
      if (art !== cardArt) { cardArt = art; cardBaked = 0; }
      if (cardBaked >= F.frames) return;
      if (!cardRenderer) {
        cardCanvas = document.createElement("canvas");
        cardRenderer = BL.iconRenderer.createRenderer(cardCanvas, { width: CARD_W, height: CARD_H });
      }
      const k = cardFigures[art] || (cardFigures[art] = F.build());
      F.pose(k, cardBaked);
      const fit = F.h * 0.5 / Math.tan(14 * Math.PI / 180);
      cardCamera.position.x = 0; cardCamera.position.y = F.y + fit * 0.3; cardCamera.position.z = fit;
      cardCamera.target.x = 0; cardCamera.target.y = F.y; cardCamera.target.z = 0;
      cardRenderer.render(k.root, cardCamera);
      const g = cardFrames[cardBaked].getContext("2d");
      g.clearRect(0, 0, CARD_W, CARD_H);
      g.drawImage(cardCanvas, 0, 0, CARD_W, CARD_H);
      if (k.marks) for (let n = 0; n < k.count; n++) cardMark(g, k.marks, n * 4);
      cardBaked++;
    };
    // The "$" at `marks[o..o + 3]` (its foot and height) painted where the card's camera sees it.
    const cardMark = (g, marks, o) => {
      const image = MODELS.dollar().imageSurface.fallback(), e = cardCamera.position, at = cardCamera.target;
      let fx = at.x - e.x, fy = at.y - e.y, fz = at.z - e.z;
      const fl = Math.hypot(fx, fy, fz);
      fx /= fl; fy /= fl; fz /= fl;
      const rl = Math.hypot(fz, fx), rx = -fz / rl, rz = fx / rl, ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
      const vx = marks[o] - e.x, vy = marks[o + 1] - e.y, vz = marks[o + 2] - e.z;
      const cz = vx * fx + vy * fy + vz * fz, F = CARD_H / 2 / Math.tan(cardCamera.fov / 2) / cz;
      const sx = CARD_W / 2 + (vx * rx + vz * rz) * F, sy = CARD_H / 2 - (vx * ux + vy * uy + vz * uz) * F;
      const h = marks[o + 3] * F, w = h * image.width / image.height;
      g.drawImage(image, sx - w / 2, sy - h, w, h);
    };
    // The picture card `page` shows at `t`: its ghost's, or its model's loop frame among those drawn so far.
    const cardPicture = (page, t) => {
      if (page.layout !== "clip") return MODELS.portrait(page.tier);
      bakeCard(page.art);
      return cardBaked && cardArt === page.art ? cardFrames[Math.floor(t / 1000 * FIGURES[page.art].fps) % cardBaked] : null;
    };
    let bannerKey = -1, bannerUp = false, hush = 0;
    const drawHud = (t) => {
      const st = S.state;
      hud.show(st !== ST.IDLE && st !== ST.GATHER);
      drawLobby(t);
      if (st === ST.IDLE) { bannerKey = -1; return; }
      if (st === ST.ACTIVE || st === ST.BOSS) {
        let enemies = sim.alive() + sim.brutesAlive();
        for (let i = 0; i < sim.lings.length; i++) if (sim.lings[i].on && !sim.lings[i].dying) enemies++;
        hud.wave(S.round, SIM.ROUNDS.length, enemies, RIFLE_WORDS[rifleTier()] || "Blaster", st === ST.BOSS);
      } else hud.wave(0);
      const bossShow = st === ST.BOSS && S.bossOn;
      hud.boss(bossShow ? S.bossHp / Math.max(1, S.bossMax) : -1);
      const secs = st === ST.COUNTDOWN || st === ST.BREAK ? Math.max(0, Math.ceil((S.endsAt - t) / 1000)) : 0;
      const bossIntro = st === ST.BOSS && t - stateAt < 3500;
      const dawnWords = st === ST.DAWN && S.outcome === SIM.OUTCOME.ABANDON && t - stateAt < 4000;
      // The Fiat Rush's warning: its spiderlings are on their way.
      const rush = st === ST.ACTIVE && S.swarmAt > 0 && !S.swarmSent;
      // A countdown's cards in turn, `introMs` each, then its last `COUNTDOWN_MS` without one; while a round before one
      // ends, its first model is drawn ahead.
      const toBoss = sim.bossNext(), pages = st === ST.COUNTDOWN && !S.paused ? SIM.introPages(S.round, toBoss) : 0;
      let card = null;
      if (pages) {
        const list = INTROS[toBoss ? SIM.ROUNDS.length : S.round - 1], ms = SIM.introMs(pages), start = S.endsAt - C.COUNTDOWN_MS - pages * ms;
        const page = Math.max(0, Math.floor((t - start) / ms));
        card = page < pages ? list[Math.min(page, list.length - 1)] : null;
      } else if (st === ST.LAP || st === ST.NIGHT || st === ST.BREAK) {
        const next = INTRO_CLIP[st === ST.BREAK ? toBoss ? SIM.ROUNDS.length : S.round : 0];
        if (next) bakeCard(next);
      }
      hud.intro(card, card ? cardPicture(card, t) : null);
      bannerUp = S.paused || st === ST.COUNTDOWN || st === ST.BREAK || bossIntro || rush || st === ST.VICTORY || st === ST.DEFEAT || dawnWords;
      const bk = st * 1000 + secs * 10 + (bossIntro ? 1 : 0) + (dawnWords ? 2 : 0) + (rush ? 4 : 0) + (card ? 8 : 0) + S.round * 1e5 + (S.paused ? 1e8 : 0);
      if (bk !== bannerKey) {
        bannerKey = bk;
        if (S.paused) hud.banner("Paused", "P to go on");
        else if (st === ST.COUNTDOWN && toBoss) hud.banner(`Round ${SIM.ROUNDS.length + 1}`, secs >= 3 ? "THE BOSS is coming" : `${secs}`, false, !!card);
        else if (st === ST.COUNTDOWN) {
          // A round that hands out stronger rifles says so for the countdown's first two seconds.
          const tier = rifleTier(), upgrade = S.round > 1 && tier !== SIM.weaponTier(S.round - 1, false);
          hud.banner(`Round ${S.round}`, upgrade && secs >= 3 ? `rifles upgraded · ${RIFLE_WORDS[tier]}` : secs >= 4 ? "get ready" : `${secs}`, false, !!card);
        }
        else if (st === ST.BREAK) hud.banner(`Round ${S.round} cleared!`, sim.bossNext() ? `the boss comes in ${secs}` : `next round in ${secs}`);
        else if (bossIntro) hud.banner("THE BOSS is here", `Round ${SIM.ROUNDS.length + 1} · rifles upgraded · ${RIFLE_WORDS[rifleTier()]}`);
        else if (rush) hud.banner("FIAT RUSH", "", true);
        else if (st === ST.VICTORY) hud.banner("The island is safe!", "", true);
        else if (st === ST.DEFEAT) hud.banner("The ghosts took the island", "every Ooga down");
        else if (dawnWords) hud.banner("The ghosts drift away", "nobody was left to haunt");
        else hud.banner(null);
      }
      drawScores(st);
      hud.halving(st >= ST.COUNTDOWN && st <= ST.BOSS && sim.halving());
    };

    // ---------- the scoreboard and the podium ----------
    // Each hunter's face and points along the top through the hunt (the leader's glowing green), and as a won hunt ends
    // the top three on a podium; drawn again only when what they show changes. One pooled row a hunter.
    const SCORE_ROWS = Array.from({ length: C.MAX_PLAYERS }, () => ({ cave: null, name: "", points: 0, lead: false }));
    const PODIUM_ROWS = [0, 1, 2].map(() => ({ cave: null, name: "", points: 0 }));
    const lastCave = new Map();
    let scoresKey = -1, podiumUp = false;
    const scored = (q) => q.on && q.inGame && q.id !== SIM.REVIVE_BOT;
    // The Ooga a hunter plays: this page's own, another's as the room names it, the last one seen if they let go.
    const caveOf = (id) => {
      if (MOCK.has(id)) return MOCK.get(id).cave;
      const own = id === myId() ? crew.player || null : null;
      const name = own ? own.traits.name : id === myId() ? net.ownCharacter()?.handle : net.remotes.get(id)?.body;
      const cave = own || (name ? crew.cavemen.get(name) : null);
      if (cave) { if (lastCave.get(id) !== cave) lastCave.set(id, cave); return cave; }
      return lastCave.get(id) || null;
    };
    const drawScores = (st) => {
      if (st < ST.COUNTDOWN || st > ST.DEFEAT) {
        if (scoresKey !== -1) { scoresKey = -1; hud.scores(null); }
        drawPodium(false);
        return;
      }
      let key = 7, best = 0;
      for (let i = 0; i < C.MAX_PLAYERS; i++) {
        const q = sim.players[i];
        if (!scored(q)) continue;
        key = (key * 31 + (i + 1) * 7919 + q.kills * 13 + (caveOf(q.id) ? 1 : 0)) % 2147483647;
        best = Math.max(best, q.kills);
      }
      if (key !== scoresKey) {
        scoresKey = key;
        let n = 0;
        for (let i = 0; i < C.MAX_PLAYERS; i++) {
          const q = sim.players[i];
          if (!scored(q)) continue;
          const row = SCORE_ROWS[n++];
          row.cave = caveOf(q.id); row.name = nameOf(q.id); row.points = q.kills; row.lead = best > 0 && q.kills === best;
        }
        hud.scores(SCORE_ROWS, n);
      }
      drawPodium(st === ST.VICTORY);
    };
    // The results card goes up once as the hunt is won: every hunter by points, best first (ties by who joined first),
    // with the enemies each killed, and the first three on the podium, standing whole.
    const RESULT_ROWS = Array.from({ length: C.MAX_PLAYERS }, () => ({ name: "", foes: 0, points: 0 })), resultSlots = new Int32Array(C.MAX_PLAYERS);
    const drawPodium = (on) => {
      if (!on) { if (podiumUp) { podiumUp = false; hud.results(null); } return; }
      if (podiumUp) return;
      podiumUp = true;
      let n = 0;
      for (; n < C.MAX_PLAYERS; n++) {
        let pick = -1;
        for (let i = 0; i < C.MAX_PLAYERS; i++) {
          const q = sim.players[i];
          let taken = false;
          for (let j = 0; j < n; j++) if (resultSlots[j] === i) taken = true;
          if (taken || !scored(q)) continue;
          if (pick < 0 || q.kills > sim.players[pick].kills) pick = i;
        }
        if (pick < 0) break;
        resultSlots[n] = pick;
        const q = sim.players[pick], row = RESULT_ROWS[n];
        row.name = nameOf(q.id); row.foes = q.foes; row.points = q.kills;
        if (n < 3) { const top = PODIUM_ROWS[n]; top.cave = caveOf(q.id); top.name = row.name; top.points = q.kills; }
      }
      hud.results(`${S.kills} points`, PODIUM_ROWS, RESULT_ROWS, n);
    };

    // ---------- the hunters' lanterns ----------
    // Through the hunt's night each hunter still standing carries a soft lantern over their head, so the others can
    // pick them out across the dark meadow without the night itself lifting. The hub keeps `lanternsWanted()` of its
    // point-light slots back from its own lamps (fewer on a lower tier) and `lanterns` fills them with the hunters
    // nearest the view, brightening as the night falls and fading with the dawn.
    const LANTERNS = 4, LANTERN = { up: 2.3, radius: 7, r: 1.0, g: 0.9, b: 0.75, gain: 1.2 };
    const lanternSlots = new Int32Array(LANTERNS);
    const lit = (q) => scored(q) && !down(q.id);
    const lanternsWanted = () => {
      if (nightK <= 0 || off(S.state)) return 0;
      let n = 0;
      for (const q of sim.players) if (lit(q) && playerAt(q.id)) n++;
      return Math.min(LANTERNS, n);
    };
    const lanterns = (lights, at, wanted) => {
      const tg = camera.target, k = nightK * LANTERN.gain;
      let n = 0;
      for (; n < wanted; n++) {
        let pick = -1, near = Infinity;
        for (let i = 0; i < C.MAX_PLAYERS; i++) {
          const q = sim.players[i];
          let taken = false;
          for (let j = 0; j < n; j++) if (lanternSlots[j] === i) taken = true;
          if (taken || !lit(q)) continue;
          const p = playerAt(q.id);
          if (!p) continue;
          const d = (p.x - tg.x) ** 2 + (p.z - tg.z) ** 2;
          if (d < near) { near = d; pick = i; }
        }
        if (pick < 0) break;
        lanternSlots[n] = pick;
        const p = playerAt(sim.players[pick].id), o = (at + n) * 8;
        lights[o] = p.x + O.x; lights[o + 1] = p.y + O.y + LANTERN.up; lights[o + 2] = p.z + O.z; lights[o + 3] = LANTERN.radius;
        lights[o + 4] = LANTERN.r * k; lights[o + 5] = LANTERN.g * k; lights[o + 6] = LANTERN.b * k; lights[o + 7] = 0;
      }
      return n;
    };

    // ---------- cues from what changed ----------
    let swarmShown = false, stateAt = 0, pickShown = 0, bombShown = 0, spitShown = 0, ringT = -1, ringX = 0, ringZ = 0, cackled = false, bossShownHit = 0;
    const beamShown = new Float64Array(C.MAX_GHOSTS), soulShown = new Float64Array(C.MAX_GHOSTS);
    const onState = (st, prev, t) => {
      stateAt = t;
      // The hunt proper begins as the herald launches (straight from IDLE on a page that joins mid-hunt), not in its lobby.
      const wasOff = prev === ST.IDLE || prev === ST.GATHER;
      // Woken by a shot, the herald calls the gorillas' "oogaa" as its lobby opens.
      if (st === ST.GATHER) { declined = false; if (prev === ST.IDLE) audio.play("oogaa"); }
      if (wasOff && st !== ST.IDLE && st !== ST.GATHER) {
        guide.lend(driveTess);
        tessHolder = 0; tessGone = 0;
        hub.gameMode(true);
        cackled = beamed = rumbled = false;
        segShown = -1;
        // The hunt's playlist comes with the hunt, in a new random order (each track fetched as it comes up).
        audio.newPlaylist();
      }
      if (st === ST.DAWN) { hub.gameMode(false); disarmHunters(); audio.play("rumble", 1.6); }
      if (st === ST.COUNTDOWN) {
        audio.play("wave");
      }
      if (st === ST.BOSS) audio.play("scream", 1);
      if (st === ST.VICTORY) audio.play("health");
      if (st === ST.DEFEAT) audio.play("scream", 0.6);
      // A lobby that closed with nobody ready leaves the herald where it was, not resting.
      if (st === ST.IDLE) { quitting = false; idleAt = prev === ST.GATHER ? -Infinity : clock(); hub.gameMode(false); disarmHunters(); guide.lend(null); zapBeam.visible = false; }
    };
    const cueDrops = (t) => {
      for (let i = 0; i < C.MAX_DROPS; i++) {
        const d = sim.drops[i];
        if (d.on && d.id !== dropShown[i]) {
          dropShown[i] = d.id; dropLanded[i] = 0;
          if (d.kind === SIM.LIGHTNING_DROP) {
            dropLanded[i] = 1;
            audio.play("network");
            hub.hud.toast(coarse ? "Lightning Network over the banana pile · get to the pile!" : "Lightning Network over the banana pile · run to the pile!");
          } else audio.play("fall", C.FALL_MS / 1000);
        }
        if (d.on && !dropLanded[i] && t >= d.at + C.FALL_MS) {
          dropLanded[i] = 1;
          audio.play("thump");
          // Nine puffs of mist from round its foot, each a little apart.
          for (let k = 0; k < 9; k++) {
            const m = mistNext, a = d.id + k * 0.7, o = m * 6;
            mistNext = (mistNext + 1) % MISTS;
            mistAt[m] = d.at + C.FALL_MS;
            mistPlace[o] = d.x; mistPlace[o + 1] = d.z; mistPlace[o + 2] = Math.cos(a) * (0.4 + 0.6 * (k % 3) / 2); mistPlace[o + 3] = Math.sin(a) * (0.4 + 0.6 * (k % 3) / 2);
            mistPlace[o + 4] = d.kind; mistPlace[o + 5] = MODELS.DROPS[d.kind].h * 0.45;
          }
        }
        if (!d.on) dropShown[i] = 0;
      }
      if (S.pickAt && S.pickAt !== pickShown) {
        pickShown = S.pickAt;
        const p = powerNext;
        powerNext = (powerNext + 1) % POWERS;
        powerAt[p] = S.pickAt; powerBy[p] = S.pickBy; powerKind[p] = S.pickKind; powerSparked[p] = 0;
        if (S.pickKind === SIM.MONKEY_DROP) for (let i = 0; i < C.MAX_PLAYERS; i++) if (sim.players[i].on && sim.players[i].id === S.pickBy) giftAt[i] = S.pickAt;
        audio.play(DROP_CUES[S.pickKind]);
        hub.hud.toast(DROP_WORDS[S.pickKind]);
      }
      // A hit takes a player's monkeys away: the shriek. A slot reset (its `hitAt` back to 0) is no hit.
      for (let i = 0; i < C.MAX_PLAYERS; i++) {
        const q = sim.players[i], had = monkeysHad[i];
        monkeysHad[i] = q.on && q.monkeys ? 1 : 0;
        if (had && !monkeysHad[i] && q.on && q.hitAt) audio.play("shriek");
      }
      if (S.bombAt && S.bombAt !== bombShown) {
        bombShown = S.bombAt;
        const at = playerAt(S.pickBy);
        ringT = 0; ringX = at ? at.x : 0; ringZ = at ? at.z : 0;
      }
      if (S.spitAt && S.spitAt !== spitShown) {
        spitShown = S.spitAt;
        audio.play("launch"); fx.burst(S.bossX, BOSS_Y + BOSS_H * 0.6, S.bossZ, 6, VAPOR, 2.2);
      }
      // The Fiat Rush's first spiderling drops with a shriek.
      if (S.swarmSent && !swarmShown) { swarmShown = true; audio.play("brood"); }
      else if (!S.swarmSent) swarmShown = false;
    };

    // ---------- drawing ----------
    // Bursts a ghost `height` tall standing at (x, y, z) into `count` pixels across its picture, flying out from its
    // middle and shrinking away (the particle pool's own fade).
    const explode = (x, y, z, height, set, count) => {
      const cx = camera.position.x - x, cz = camera.position.z - z, d = Math.hypot(cx, cz) || 1, rx = -cz / d, rz = cx / d;
      for (let k = 0; k < count; k++) {
        const u = Math.random() - 0.5, w = 0.1 + Math.random() * 0.85;
        const px = x + rx * u * height * 0.55, py = y + w * height, pz = z + rz * u * height * 0.55;
        const ox = px - x, oy = py - y - height * 0.5, oz = pz - z, len = Math.hypot(ox, oy, oz) || 1, speed = (2 + Math.random() * 2.6) * height / 1.3;
        fx.spawnParticle(set[k % set.length], px, py, pz, ox / len * speed + (Math.random() - 0.5), oy / len * speed + 1.4, oz / len * speed + (Math.random() - 0.5),
          0.5 + Math.random() * 0.45, 9, 2.6, -50);
      }
    };
    const deathFx = (g, x, y, z) => {
      const kind = g.dying, set = kind === SIM.DYING.ZAPPED ? PIXELS.zapped : kind === SIM.DYING.BURNED ? PIXELS.burned : kind === SIM.DYING.PUMPKIN ? PIXELS.pumpkin : kind === SIM.DYING.TAGGED ? PIXELS.tagged
        : g.tier === SIM.TIER.GENERAL ? PIXELS.general : g.tier === SIM.TIER.WRAITH ? PIXELS.wraith : PIXELS.plain;
      explode(x, y, z, HEIGHT[g.tier], set, g.tier === SIM.TIER.PLAIN ? 22 : 30);
    };
    const drawGhosts = (dt, t, now) => {
      const easeK = 1 - Math.exp(-14 * dt);
      for (let i = 0; i < C.MAX_GHOSTS; i++) {
        const g = sim.ghosts[i], node = ghostNodes[i], o = ghostOwners[i], s = i * 7, v = i * 4;
        if (!g.on) {
          node.visible = false; o.active = false; shown[i] = 0;
          continue;
        }
        const height = HEIGHT[g.tier], big = g.tier !== SIM.TIER.PLAIN;
        if (g.id !== shown[i]) {
          shown[i] = g.id; dyingShown[i] = g.dying; hpShown[i] = g.hp; flashUntil[i] = 0;
          viewShown[i] = 0; mirrorShown[i] = 0; sectorShown[i] = -1;
          node.visible = false;
          sample[s] = g.x; sample[s + 1] = g.y; sample[s + 2] = g.z; sample[s + 3] = now; sample[s + 4] = sample[s + 5] = sample[s + 6] = 0;
          view[v] = g.x; view[v + 1] = g.y; view[v + 2] = g.z;
          view[v + 3] = g.y;
          if (t - g.spawnAt < C.DESCEND_MS) fx.burst(g.sx, g.sy, g.sz, 3, ECTO, 1.2);
        }
        // Sampled positions move in steps (a 20 Hz tick, a 4 Hz frame): carry them on by their own velocity a moment.
        if (g.x !== sample[s] || g.y !== sample[s + 1] || g.z !== sample[s + 2]) {
          const gap = Math.max(0.016, (now - sample[s + 3]) / 1000);
          sample[s + 4] = (g.x - sample[s]) / gap; sample[s + 5] = (g.y - sample[s + 1]) / gap; sample[s + 6] = (g.z - sample[s + 2]) / gap;
          sample[s] = g.x; sample[s + 1] = g.y; sample[s + 2] = g.z; sample[s + 3] = now;
        }
        // Drawn behind the server's motion (`lag`), the sim already holds the smoothed place: it is drawn there exactly,
        // as the server rewinds a shot to it.
        const ahead = lag ? 0 : Math.min(0.3, (now - sample[s + 3]) / 1000), tx = sample[s] + sample[s + 4] * ahead, ty = sample[s + 1] + sample[s + 5] * ahead, tz = sample[s + 2] + sample[s + 6] * ahead;
        const far = lag || Math.hypot(tx - view[v], tz - view[v + 2]) > 4;
        view[v] += (tx - view[v]) * (far ? 1 : easeK); view[v + 1] += (ty - view[v + 1]) * (far ? 1 : easeK); view[v + 2] += (tz - view[v + 2]) * (far ? 1 : easeK);
        // Which drawing, as the lab chose it: by how it moves across the camera's view, once it moves enough.
        if (Math.hypot(sample[s + 4], sample[s + 6]) > 0.17) {
          const sv = onScreen(view[v], view[v + 2], sample[s + 4], sample[s + 6]);
          MODELS.viewOf(big, sv.sx, sv.sy, sectorShown[i], VIEW);
          viewShown[i] = VIEW[0]; mirrorShown[i] = VIEW[1] ? 1 : 0; sectorShown[i] = VIEW[2];
        }
        if (g.hp < hpShown[i] && !g.dying) {
          if (t >= flashUntil[i]) audio.play("hit");
          flashUntil[i] = t + 80;
        }
        hpShown[i] = g.hp;
        // Dead, it bursts into pixels where it was drawn and is gone (the sim keeps it a moment for the other pages).
        if (g.dying) {
          if (!dyingShown[i] && node.visible) {
            deathFx(g, view[v], view[v + 3], view[v + 2]);
            if (g.dying === SIM.DYING.SHOT || g.dying === SIM.DYING.PUMPKIN) audio.play("hit");
            if (t - lingCried >= LING_CRY_MS) { lingCried = t; audio.play("brood"); }
          }
          dyingShown[i] = g.dying;
          node.visible = o.active = false;
          continue;
        }
        dyingShown[i] = 0;
        // It swells in as it comes over the crest; solid throughout, so its edge stays clean.
        const age = t - g.spawnAt, bob = Math.sin((now / 1000) * TAU * 0.6 + g.phase) * 0.065 * height;
        const grow = age < 600 ? 0.35 + 0.65 * ease.outBack(clamp(age / 600, 0, 1)) : 1;
        node.visible = o.active = true;
        // Struck by the lightning, it shakes and flickers white and blue until its zap is done.
        const zapped = g.struckAt > 0 && t >= g.struckAt, jx = zapped ? (Math.random() - 0.5) * 2 * STRIKE_SHAKE : 0, jz = zapped ? (Math.random() - 0.5) * 2 * STRIKE_SHAKE : 0;
        node.position.x = view[v] + jx; node.position.y = view[v + 1] + bob; node.position.z = view[v + 2] + jz;
        node.scale.x = node.scale.y = node.scale.z = height * grow;
        face(node, height * grow);
        const tier = g.tier === SIM.TIER.GENERAL ? TIERS.general : g.tier === SIM.TIER.WRAITH ? TIERS.wraith : TIERS.plain;
        const mode = zapped ? ((now / 55 | 0) % 2 ? MODELS.MODE.flash : MODELS.MODE.tagged)
          : t < flashUntil[i] ? MODELS.MODE.flash : t < S.slowUntil ? MODELS.MODE.iced : MODELS.MODE.normal;
        if (zapped && Math.random() < 0.3) fx.spawnParticle(ZAPS[Math.random() * 3 | 0], view[v] + (Math.random() - 0.5) * 0.6 * height, view[v + 1] + bob + Math.random() * height, view[v + 2] + (Math.random() - 0.5) * 0.6 * height,
          (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.25, 4, 0, -50);
        show(node, MODELS.ghost(tier, viewShown[i], mirrorShown[i] === 1, mode));
        view[v + 3] = view[v + 1] + bob;
      }
    };
    // A general's or a wraith's five orbs, going round it (the first eight big ghosts).
    const drawOrbs = (now) => {
      let n = 0;
      for (let i = 0; i < C.MAX_GHOSTS && n + 5 <= MAX_ORBS; i++) {
        const g = sim.ghosts[i];
        if (!g.on || g.dying || g.tier === SIM.TIER.PLAIN || !ghostNodes[i].visible) continue;
        const v = i * 4, height = HEIGHT[g.tier], wraith = g.tier === SIM.TIER.WRAITH, turn = now / ORB_TURN_MS;
        for (let k = 0; k < 5; k++, n++) {
          const node = orbNodes[n], a = turn + k * TAU / 5;
          wear(node, MODELS.orb(wraith));
          node.visible = true;
          node.position.x = view[v] + Math.cos(a) * ORB_R * height;
          node.position.y = view[v + 3] + ORB_Y * height + Math.sin(a * 2) * 0.05 * height;
          node.position.z = view[v + 2] + Math.sin(a) * ORB_R * height;
          node.scale.x = node.scale.y = node.scale.z = height / 1.3;
        }
      }
      for (; n < MAX_ORBS; n++) orbNodes[n].visible = false;
    };
    let bossX = 0, bossZ = 0, bossView = 0, bossMirror = false, bossCame = 0;
    // How far the boss has come out (0 to 1) while he shows himself (sim.js BOSS.shownMs), swelling in and shrinking
    // away over `BOSS_POP_MS`; 0 while he is gone.
    const BOSS_POP_MS = 250;
    let bossSize = BOSS_H;
    const bossOut = (t) => {
      const since = t - S.bossShownAt, left = S.bossShownAt + C.BOSS.shownMs - t;
      return S.bossShownAt > 0 && since >= 0 && left > 0 ? Math.min(1, since / BOSS_POP_MS, left / BOSS_POP_MS) : 0;
    };
    const drawBoss = (dt, t, now) => {
      const on = S.bossOn && (S.state === ST.BOSS || S.state === ST.VICTORY);
      // Beaten, he bursts into a storm of pixels at once.
      if (on && S.bossDyingAt && bossNode.visible) {
        explode(bossNode.position.x, bossNode.position.y, bossNode.position.z, bossSize, PIXELS.boss, 120);
        audio.play("scream", 1);
      }
      const out = on && !S.bossDyingAt ? bossOut(t) : 0, was = bossNode.visible;
      // He comes in a puff of vapour and leaves in another.
      if (on && !S.bossDyingAt && out > 0 && S.bossShownAt !== bossCame) {
        bossCame = S.bossShownAt;
        fx.burst(S.bossX, BOSS_Y + BOSS_H * 0.5, S.bossZ, 18, VAPOR, 3);
        audio.play("arrive");
      } else if (was && out <= 0 && !S.bossDyingAt) fx.burst(bossNode.position.x, BOSS_Y + BOSS_H * 0.5, bossNode.position.z, 14, VAPOR, 2.6);
      bossNode.visible = out > 0;
      bossOwner.active = bossNode.visible;
      if (!bossNode.visible) return;
      const k = 0;
      const full = BOSS_H;
      const bob = Math.sin(now / 1000 * TAU * 0.6) * 0.065 * full * 3 / 4, size = full * ease.outBack(out);
      bossSize = size;
      if (dt > 0 && Math.hypot(S.bossX - bossX, S.bossZ - bossZ) > 0.01) {
        const sv = onScreen(S.bossX, S.bossZ, (S.bossX - bossX) / dt, (S.bossZ - bossZ) / dt);
        MODELS.viewOf(false, sv.sx, sv.sy, -1, VIEW);
        bossView = VIEW[0]; bossMirror = VIEW[1];
      }
      bossX = S.bossX; bossZ = S.bossZ;
      const zapped = S.bossStruckAt > 0 && t >= S.bossStruckAt, shake = zapped ? STRIKE_SHAKE * 3 : 0;
      bossNode.position.x = S.bossX + (Math.random() - 0.5) * 2 * shake; bossNode.position.y = BOSS_Y + bob; bossNode.position.z = S.bossZ + (Math.random() - 0.5) * 2 * shake;
      bossNode.scale.x = bossNode.scale.y = bossNode.scale.z = Math.max(0.01, size);
      face(bossNode, Math.max(0.01, size));
      if (S.bossHitAt !== bossShownHit) { bossShownHit = S.bossHitAt; audio.play("hit"); }
      const flashed = t - S.bossHitAt < 140 && !k;
      show(bossNode, MODELS.ghost(TIERS.boss, bossView, bossMirror, flashed ? MODELS.MODE.flash : MODELS.MODE.normal));
    };
    const sprite = (node, geometry, x, y, z, w, h, opacity, flat) => {
      show(node, geometry);
      node.visible = opacity > 0.01;
      if (!node.visible) return;
      node.position.x = x; node.position.y = y; node.position.z = z;
      if (flat) lieFlat(node); else { node.rotation.x = 0; billboard(node); }
      node.scale.x = w; node.scale.y = h; node.scale.z = 1;
      node.smokeOpacity = Math.min(1, opacity);
    };
    // The lab's drops: each comes down out of the sky, accelerating, a streak of air behind it; strikes, scorches the
    // ground and bursts mist; then glows where it lies (a halo, a ring swelling out, an aura and a beam of light), the
    // bomb and the banana floating up a little and breathing.
    // The lightning drop: a white bolt spinning over the top of the banana pile, held in a blue beam out of the sky until
    // someone reaches the pile.
    let boltOn = false;
    const drawBolt = (i, d, t, now) => {
      const spec = MODELS.DROPS[d.kind], mist = spec.mist, grow = clamp((t - d.at) / C.FALL_MS, 0, 1), pulse = 0.75 + 0.25 * Math.sin(now / 160);
      const y = hub.pileTop() + BOLT_OVER + 0.12 * Math.sin(now / 420), reach = Math.min(1, (t - d.at) / 250);
      dropNodes[i].visible = halos[i].visible = pulses[i].visible = dropBeams[i].visible = streaks[i].visible = scorches[i].visible = false;
      boltDrop.visible = grow > 0;
      boltDrop.position.x = d.x; boltDrop.position.y = y; boltDrop.position.z = d.z;
      boltDrop.rotation.y = now / 1000 * BOLT_SPIN;
      boltDrop.scale.x = boltDrop.scale.y = boltDrop.scale.z = spec.h * ease.outBack(grow);
      sprite(dropColumns[i], MODELS.beamOf(mist[1], mist[2], mist[2], false), d.x, y + BEAM_TOP * (1 - reach), d.z, 2.4, BEAM_TOP * reach, 0.6, false);
      sprite(auras[i], MODELS.glowDisc(mist[2]), d.x, y, d.z, 2.2, 2.2, 0.4 * pulse * grow, false);
      if (Math.random() < 0.25) fx.spawnParticle(ZAPS[Math.random() * 3 | 0], d.x + (Math.random() - 0.5) * 0.7, y + (Math.random() - 0.5) * 1.1, d.z + (Math.random() - 0.5) * 0.7,
        (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.3, 4, 0, -50);
    };
    const drawDrops = (t, now) => {
      boltOn = false;
      for (let i = 0; i < C.MAX_DROPS; i++) {
        const d = sim.drops[i], node = dropNodes[i];
        if (!d.on) {
          node.visible = auras[i].visible = halos[i].visible = pulses[i].visible = dropBeams[i].visible = streaks[i].visible = scorches[i].visible = dropColumns[i].visible = false;
          continue;
        }
        const spec = MODELS.DROPS[d.kind], h = spec.h, r = h * 0.45, mist = spec.mist;
        if (spec.lightning) { drawBolt(i, d, t, now); boltOn = true; continue; }
        const ground = island.surfaceAt(d.x, d.z), ft = clamp((t - d.at) / C.FALL_MS, 0, 1), lift = 18 * (1 - ft * ft);
        const landed = ft >= 1, since = t - d.at - C.FALL_MS, pulse = 0.75 + 0.25 * Math.sin(now / 300 + d.id);
        let hover = 0;
        if (landed && spec.hover) {
          const u = clamp(since / 900, 0, 1);
          hover = u * u * (3 - 2 * u) * (0.6 + 0.2 * Math.sin(TAU * since / 2800 + d.id));
        }
        // Standing pictures dig their foot in a little once landed; floating ones do not.
        const foot = ground + lift + hover - (landed && !spec.hover ? 0.05 : 0), mid = foot + h * 0.5;
        if (spec.tess) node.visible = false;
        else { sprite(node, MODELS.drop(d.kind), d.x, foot, d.z, h, h, 1, false); face(node, h); }
        sprite(auras[i], MODELS.glowDisc(mist[1]), d.x, mid, d.z, h * 2.8, h * 2.8, 0.5 * pulse, false);
        sprite(halos[i], MODELS.glowDisc(mist[1]), d.x, ground + 0.03, d.z, r * 6.8, r * 6.8, 0.55 * pulse, true);
        const ring = (now / RING_MS + d.id * 0.37) % 1, ringR = r * (1.2 + 2.6 * ring);
        sprite(pulses[i], MODELS.ringOf(mist[1]), d.x, ground + 0.04, d.z, ringR * 2 / 0.9, ringR * 2 / 0.9, landed ? 0.7 * (1 - ring) : 0, true);
        sprite(dropBeams[i], MODELS.beamOf(mist[1], mist[1], mist[2], true), d.x, mid, d.z, r * 1.4 * 4, h * 5, landed ? 0.4 * pulse : 0, false);
        sprite(streaks[i], MODELS.beamOf(mist[0], mist[1], mist[2], true), d.x, foot + h, d.z, r * 4, h * 3, landed ? 0 : 0.5, false);
        sprite(scorches[i], MODELS.scorch(), d.x, ground + 0.02, d.z, r * 3, r * 3, landed ? 0.9 : 0, true);
        // The beam it comes down in: down from the sky in its first moment, held while it falls, gone soon after.
        const reach = Math.min(1, (t - d.at) / 250), column = landed ? Math.max(0, 1 - since / 600) : 1;
        sprite(dropColumns[i], MODELS.beamOf(mist[0], mist[1], mist[2], false), d.x, ground + BEAM_TOP * (1 - reach), d.z, 1.4 * 4, BEAM_TOP * reach, column, false);
      }
      for (let m = 0; m < MISTS; m++) {
        const k = (t - mistAt[m]) / MIST_MS, node = mists[m];
        if (k < 0 || k >= 1) { node.visible = false; continue; }
        const o = m * 6, r = mistPlace[o + 5], spread = r * (1 + 3.2 * k), x = mistPlace[o] + mistPlace[o + 2] * spread, z = mistPlace[o + 1] + mistPlace[o + 3] * spread;
        const size = r * 2 * (0.5 + 1.1 * k), y = island.surfaceAt(x, z) + 0.1 + r * 0.3 * k;
        sprite(node, MODELS.glowDisc(MODELS.DROPS[mistPlace[o + 4]].mist[0]), x, y + size / 2, z, size, size, 0.55 * (1 - k), false);
      }
    };
    // A drop taken: a beam of its colour slams down onto the one who took it, a flash at their feet, two rings roll out
    // along the ground and sparks spiral up off them (the lab's power-up).
    const drawPowers = (t) => {
      for (let p = 0; p < POWERS; p++) {
        const ms = t - powerAt[p], column = powerColumns[p], flash = powerFlashes[p], r0 = powerRings[p * 2], r1 = powerRings[p * 2 + 1];
        const at = ms >= 0 && ms < POWER_MS ? playerAt(powerBy[p]) : null;
        if (!at) { column.visible = flash.visible = r0.visible = r1.visible = false; continue; }
        const c = POWER_COLOURS[powerKind[p]], reach = Math.min(1, ms / POWER_LAND_MS);
        const fade = ms < POWER_LAND_MS ? 1 : Math.max(0, 1 - (ms - POWER_LAND_MS) / 700), body = 1.6;
        const width = body * (ms < POWER_LAND_MS ? 0.35 : 0.35 + 0.5 * (1 - fade)) * fade + 0.05;
        sprite(column, MODELS.beamOf(c.core, c.mid, c.edge, false), at.x, at.y + BEAM_TOP * (1 - reach), at.z, width * 4, BEAM_TOP * reach, fade, false);
        const lit = ms < POWER_LAND_MS ? reach : fade, glow = body * 2.6;
        sprite(flash, MODELS.glowDisc(c.core), at.x, at.y + body * 0.4, at.z, glow, glow, 0.9 * lit, false);
        for (let k = 0; k < 2; k++) {
          const u = (ms - POWER_LAND_MS - k * 120) / (k ? 800 : 650), node = k ? r1 : r0;
          const radius = body * (0.3 + 3.2 * (1 - (1 - u) * (1 - u)));
          sprite(node, MODELS.ringOf(c.ring), at.x, at.y + 0.05, at.z, radius * 2 / 0.9, radius * 2 / 0.9, u > 0 && u < 1 ? 0.9 * (1 - u) : 0, true);
        }
        if (!powerSparked[p] && ms >= POWER_LAND_MS) {
          powerSparked[p] = 1;
          for (let k = 0; k < 14; k++) {
            const a = k * 0.9, rad = body * (0.25 + 0.1 * (k % 5));
            fx.spawnParticle(SPARKS[powerKind[p]][k % 3 ? 0 : 1], at.x + Math.cos(a) * rad, at.y + 0.2 + (k % 5) * 0.1, at.z + Math.sin(a) * rad,
              -Math.sin(a) * 1.6, 1.4 + (k % 4) * 0.4, Math.cos(a) * 1.6, 1.0, 6, -1.6, -50);
          }
        }
      }
    };
    const aim = (node, x, y, z, tx, ty, tz, flicker) => {
      const dx = tx - x, dy = ty - y, dz = tz - z, len = Math.hypot(dx, dy, dz);
      node.visible = len > 0.1;
      node.position.x = x; node.position.y = y; node.position.z = z;
      node.rotation.y = Math.atan2(dx, dz);
      node.rotation.x = Math.atan2(-dy, Math.hypot(dx, dz));
      node.scale.x = node.scale.y = flicker;
      node.scale.z = len;
    };
    let soulOnMe = false;
    const drawBeams = (dt, t, now) => {
      let b = 0, w = 0;
      soulOnMe = false;
      const me = myId(), cave = crew.player;
      for (let i = 0; i < C.MAX_GHOSTS; i++) {
        const g = sim.ghosts[i];
        if (!g.on || g.dying) { beamShown[i] = soulShown[i] = 0; continue; }
        const v = i * 4, height = HEIGHT[g.tier], ex = view[v], ey = view[v + 3] + 0.72 * height, ez = view[v + 2];
        if (g.beamTarget) {
          if (g.beamAt !== beamShown[i]) { beamShown[i] = g.beamAt; audio.play("laser", g.beamUntil - g.beamAt); }
          const at = playerAt(g.beamTarget);
          if (at && t >= g.beamAt + C.BEAM.windMs && t < g.beamUntil && b < MAX_BEAMS) aim(beams[b++], ex, ey, ez, at.x, at.y + 1.0, at.z, 1 + 0.3 * Math.sin(now * 0.04 + i));
        }
        if (g.soulTarget) {
          if (g.soulAt !== soulShown[i]) { soulShown[i] = g.soulAt; audio.play("screech"); }
          const at = playerAt(g.soulTarget);
          if (at && t < g.soulUntil && w < MAX_SOULS) aim(souls[w++], ex, ey - 0.15 * height, ez, at.x, at.y + 1.1, at.z, 1 + 0.4 * Math.sin(now * 0.02 + i));
          if (g.soulTarget === me && cave && t < g.soulUntil) {
            soulOnMe = true;
            const p = local(cave.root.position), dx = view[v] - p.x, dz = view[v + 2] - p.z, d = Math.hypot(dx, dz);
            if (d > 1.2 && !S.paused) hub.pull(cave, dx / d * 3.2 * dt, dz / d * 3.2 * dt);
          }
        }
      }
      for (; b < MAX_BEAMS; b++) beams[b].visible = false;
      for (; w < MAX_SOULS; w++) souls[w].visible = false;
      hud.soul(soulOnMe);
    };
    // The shield: a bubble round every player in the arena while it lasts, fading over its last second.
    const drawBubbles = (t, now) => {
      const left = S.shieldUntil - t, fade = Math.min(1, left / 1000), h = 2.1;
      let n = 0;
      if (left > 0) for (const p of sim.players) {
        if (!p.on || !p.here || n >= C.MAX_PLAYERS) continue;
        const at = playerAt(p.id);
        if (!at) continue;
        const wobble = 1 + 0.02 * Math.sin(now / 200 + n);
        sprite(bubbles[n++], MODELS.bubble(), at.x, at.y + h * 0.48, at.z, h * 1.24 * wobble, h * 1.28, fade, false);
      }
      for (; n < C.MAX_PLAYERS; n++) bubbles[n].visible = false;
    };
    // How far up the herald has shot by the end of its vanishing (m).
    const LAUNCH_HEIGHT = 55;
    let heraldView = 0, heraldMirror = false, heraldX = 0, heraldZ = 0, beamed = false, rumbled = false;
    const drawHerald = (dt, t, now) => {
      const st = S.state, idle = st === ST.IDLE, since = t - S.lapAt;
      // The land quakes as the herald launches (joined during it, it still sounds).
      if (st === ST.LAP && !rumbled && since >= RISE_AT) {
        rumbled = true;
        if (since < RISE_AT + RISE_MS) audio.play("rumble", (RISE_MS + 1000) / 1000);
      }
      const showIdle = idle && clock() - idleAt >= COOLDOWN_MS || st === ST.GATHER;
      // Clicked, an orange beam comes down out of the sky onto it; then it cackles and shoots straight up the beam out of
      // sight, sparks streaming behind it.
      const held = st === ST.LAP && since < HERALD_BEAM_MS;
      const vanishing = st === ST.LAP && since >= HERALD_BEAM_MS && since < HERALD_BEAM_MS + VANISH_MS;
      herald.visible = showIdle || held || vanishing;
      heraldOwner.active = showIdle;
      const at = idlePoint(held || vanishing ? S.epoch + S.lapAt : now), p = herald.position;
      const ground = held || vanishing ? island.surfaceAt(at.x, at.z) : 0;
      if (held && !beamed) { beamed = true; audio.play("arrive"); }
      const beamK = held ? 1 : vanishing ? Math.min(1, 2.5 * (1 - (since - HERALD_BEAM_MS) / VANISH_MS)) : 0, reach = held ? Math.min(1, since / 300) : 1;
      LAUNCH.k = held ? reach : beamK;
      sprite(heraldBeam, MODELS.beamOf(HERALD_BEAM.core, HERALD_BEAM.mid, HERALD_BEAM.edge, false), at.x, ground + BEAM_TOP * (1 - reach), at.z, 1.4 * 3, BEAM_TOP * reach, beamK, false);
      sprite(heraldGlow, MODELS.glowDisc(HERALD_BEAM.mid), at.x, ground + 0.03, at.z, 3, 3, 0.7 * beamK * (0.8 + 0.2 * Math.sin(now / 90)), true);
      if (!herald.visible) { for (const n of heraldWisps) n.visible = false; return; }
      const size = HERALD_SIZE;
      let rise = 0;
      if (held) {
        // In the beam: it trembles, and embers lift off it into the light.
        at.x += (Math.random() - 0.5) * 0.06; at.z += (Math.random() - 0.5) * 0.06;
        if (Math.random() < dt * 14) fx.spawnParticle(EMBERS[Math.random() * 3 | 0], at.x + (Math.random() - 0.5) * 0.8, at.y + Math.random() * size, at.z + (Math.random() - 0.5) * 0.8,
          0, 1.5 + Math.random() * 2, 0, 0.9, 3, 0.5, -50);
      } else if (vanishing) {
        const k = (since - HERALD_BEAM_MS) / VANISH_MS;
        if (!cackled) {
          cackled = true;
          audio.play("scream", 0.8);
          audio.play("launch");
          fx.sayAt(at.x, at.y + 3, at.z, "The night is ours…", 2.4);
          fx.burst(at.x, at.y + 0.3, at.z, 14, EMBERS, 3.2);
        }
        rise = LAUNCH_HEIGHT * k * k;
        for (let n = 0; n < 2; n++) fx.spawnParticle(EMBERS[Math.random() * 3 | 0], at.x + (Math.random() - 0.5) * 0.5, at.y + rise + Math.random() * 0.4, at.z + (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 0.6, -1.5 - Math.random() * 2, (Math.random() - 0.5) * 0.6, 0.7 + Math.random() * 0.4, 5, 1, -50);
      } else {
        // It shows the drawing for how it drifts, as the ghosts do.
        if (dt > 0 && (at.x !== heraldX || at.z !== heraldZ)) {
          const sv = onScreen(at.x, at.z, (at.x - heraldX) / dt, (at.z - heraldZ) / dt);
          if (Math.hypot(sv.sx, sv.sy) > 0.17) { MODELS.viewOf(false, sv.sx, sv.sy, -1, VIEW); heraldView = VIEW[0]; heraldMirror = VIEW[1]; }
        }
        herald.rotation.z = 0;
        if (Math.random() < dt * 2.5) fx.spawnParticle(EMBERS[Math.random() * 3 | 0], at.x + (Math.random() - 0.5) * 0.6, at.y + 0.2, at.z + (Math.random() - 0.5) * 0.6, 0, 0.3, 0, 1.2, 1, -0.3, -50);
      }
      p.x = heraldX = at.x; p.y = at.y + rise; p.z = heraldZ = at.z;
      LAUNCH.x = O.x + p.x; LAUNCH.y = O.y + p.y + HERALD_SIZE * 0.55; LAUNCH.z = O.z + p.z;
      const foot = p.y;
      herald.scale.x = herald.scale.y = herald.scale.z = size;
      face(herald, size);
      show(herald, MODELS.ghost(TIERS.herald, heraldView, heraldMirror, MODELS.MODE.normal));
      // Its green wisps go round it, rising and falling as they go, faster in the beam, each leaving a trail of motes.
      const turn = held || vanishing ? now / 260 : st === ST.GATHER ? now / 330 : now / ORB_TURN_MS;
      for (let k = 0; k < HERALD_WISPS; k++) {
        const a = turn + k * TAU / HERALD_WISPS, x = heraldX + Math.cos(a) * ORB_R * size * 1.15, z = heraldZ + Math.sin(a) * ORB_R * size * 1.15;
        const y = foot + (ORB_Y + 0.18 * Math.sin(a * 2 + k)) * size, glow = 0.8 + 0.2 * Math.sin(now / 130 + k * 2);
        sprite(heraldWisps[k], MODELS.glowDisc(WISP), x, y, z, 0.42 * glow, 0.42 * glow, 0.95, false);
        if (Math.random() < dt * 9) fx.spawnParticle(MOTES[k % 3], x, y, z, 0, 0.15, 0, 0.6, 2, 0.2, -50);
      }
    };
    // The land shakes after the herald launches (and a little at dawn): the camera is moved for the frame
    // (`shake`, after every view is set) and put back before the next one (`unshake`).
    const SHAKE = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };
    let quake = 0;
    // A short jolt on top of the quake: a gorilla slamming someone down; and the seconds left of a gorilla's landing shake.
    let jolt = 0, landShake = 0;
    const quakeOf = (t) => {
      const st = S.state;
      if (st === ST.LAP) {
        const k = (t - S.lapAt - RISE_AT) / RISE_MS;
        return k <= 0 || k >= 1.15 ? 0 : Math.sin(Math.min(1, k / 0.15) * Math.PI / 2) * (k > 0.85 ? Math.max(0, (1.15 - k) / 0.3) : 1);
      }
      if (st === ST.DAWN) {
        const k = (t - (S.endsAt - sim.dawnMs())) / Math.min(sim.dawnMs(), SINK_MS);
        return k <= 0 || k >= 1 ? 0 : 0.4 * Math.sin(k * Math.PI);
      }
      return 0;
    };
    const unshake = (camera) => {
      const p = camera.position, q = camera.target;
      p.x -= SHAKE.x; p.y -= SHAKE.y; p.z -= SHAKE.z;
      q.x -= SHAKE.tx; q.y -= SHAKE.ty; q.z -= SHAKE.tz;
      SHAKE.x = SHAKE.y = SHAKE.z = SHAKE.tx = SHAKE.ty = SHAKE.tz = 0;
    };
    const shake = (camera) => {
      if (quake <= 0) return;
      const a = QUAKE * quake, p = camera.position, q = camera.target;
      SHAKE.x = (Math.random() - 0.5) * 2 * a; SHAKE.y = (Math.random() - 0.5) * 2 * a; SHAKE.z = (Math.random() - 0.5) * 2 * a;
      SHAKE.tx = SHAKE.x * 0.4 + (Math.random() - 0.5) * a; SHAKE.ty = SHAKE.y * 0.4 + (Math.random() - 0.5) * a; SHAKE.tz = SHAKE.z * 0.4 + (Math.random() - 0.5) * a;
      p.x += SHAKE.x; p.y += SHAKE.y; p.z += SHAKE.z;
      q.x += SHAKE.tx; q.y += SHAKE.ty; q.z += SHAKE.tz;
    };
    // Tess, lent to the hunt (`hub.guide` calls this in her place while it lasts): hidden until a drop brings her down
    // out of the sky, then at the side of whoever took her, zapping; sent away when a ghost gets them. Her rig stands in
    // the scene: `p` is where she is about the hunt's ground, written back to it once she has moved.
    const TESS_TO = { x: 0, y: 0, z: 0 }, TESS_AT = { x: 0, y: 0, z: 0 };
    let tessHolder = 0, tessGone = 0, tessZap = 0, zapLeft = 0;
    const driveTess = (rig, dt) => {
      const t = huntTime(), now = clock(), P = rig.position, p = TESS_AT, root = rig.root;
      p.x = P.x - O.x; p.y = P.y - O.y; p.z = P.z - O.z;
      let holder = null, drop = null;
      for (const q of sim.players) if (q.on && q.tess) { holder = q; break; }
      if (!holder) for (const d of sim.drops) if (d.on && d.kind === SIM.TESS_DROP) { drop = d; break; }
      if (holder && holder.id !== tessHolder) { rig.flare(); rig.nod(); rig.say("I've got your back! Ghosts, beware."); tessZap = holder.zapAt; }
      if (!holder && tessHolder) {
        rig.say("Eep! I'll be back.");
        tessGone = t;
        // Sent away by a ghost, she screams; let go as the hunt ends, she goes quietly.
        if (S.state >= ST.COUNTDOWN && S.state <= ST.BOSS) audio.play("tessGone");
      }
      tessHolder = holder ? holder.id : 0;
      let follow = TESS_FOLLOW;
      if (holder) {
        const at = playerAt(holder.id);
        if (at) {
          let dx = at.x - camera.position.x, dz = at.z - camera.position.z;
          const d = Math.hypot(dx, dz) || 1;
          dx /= d; dz /= d;
          TESS_TO.x = at.x - dz * TESS_SIDE; TESS_TO.z = at.z + dx * TESS_SIDE; TESS_TO.y = at.y + TESS_UP + 0.08 * Math.sin(now / 500);
        }
        rig.watching = !!at;
        if (at) { rig.watch.x = at.x + O.x; rig.watch.y = at.y + 1 + O.y; rig.watch.z = at.z + O.z; }
      } else if (drop) {
        const ft = clamp((t - drop.at) / C.FALL_MS, 0, 1), ground = island.surfaceAt(drop.x, drop.z);
        TESS_TO.x = drop.x; TESS_TO.z = drop.z; TESS_TO.y = ground + 18 * (1 - ft * ft) + 0.7 + (ft >= 1 ? 0.12 * Math.sin(now / 500) : 0);
        // She comes down with the drop, from where it starts.
        if (!root.visible) { p.x = TESS_TO.x; p.y = TESS_TO.y; p.z = TESS_TO.z; }
        if (ft < 1) follow = 60;
        rig.watching = false;
      } else {
        // Nobody has her: she shoots off up into the night and waits out of sight.
        if (root.visible && t - tessGone < 1500) { TESS_TO.x = p.x; TESS_TO.z = p.z; TESS_TO.y = p.y + 12; follow = 3; }
        else { root.visible = false; zapBeam.visible = false; rig.mode = 0; return; }
        rig.watching = false;
      }
      root.visible = true;
      const k = 1 - Math.exp(-follow * dt), nx = p.x + (TESS_TO.x - p.x) * k, ny = p.y + (TESS_TO.y - p.y) * k, nz = p.z + (TESS_TO.z - p.z) * k;
      if (dt > 0) { rig.vel.x = (nx - p.x) / dt; rig.vel.y = (ny - p.y) / dt; rig.vel.z = (nz - p.z) / dt; }
      p.x = nx; p.y = ny; p.z = nz;
      P.x = nx + O.x; P.y = ny + O.y; P.z = nz + O.z;
      // Her zap: the working beam onto the ghost she kills, our amber bolt with it, sparks and a crack.
      if (holder && holder.zapAt && holder.zapAt !== tessZap) {
        tessZap = holder.zapAt;
        zapLeft = ZAP_SHOW_S;
        rig.aim.x = holder.zapX + O.x; rig.aim.y = holder.zapY + 0.8 + O.y; rig.aim.z = holder.zapZ + O.z;
        rig.flare();
        audio.play("zap");
        fx.burst(holder.zapX, holder.zapY + 0.8, holder.zapZ, 8, EMBERS, 3);
      }
      zapLeft = Math.max(0, zapLeft - dt);
      rig.mode = zapLeft > 0 ? 1 : 0;
      rig.steady = rig.calm = false;
      if (zapLeft > 0) aim(zapBeam, p.x, p.y, p.z, rig.aim.x - O.x, rig.aim.y - O.y, rig.aim.z - O.z, 1 + 0.3 * Math.sin(now * 0.05));
      else zapBeam.visible = false;
    };
    // ---------- the gorillas ----------
    const drawBrutes = (dt, t, now) => {
      const cave = crew.player;
      for (let i = 0; i < B.max; i++) {
        const b = sim.brutes[i], rig = rigs[i], o = bruteOwners[i], beam = arriveBeams[i], glow = arriveGlows[i], burst = landFlashes[i];
        if (t - puddleAt[i] >= PUDDLE_MS) puddles[i].visible = venomRings[i].visible = false;
        else {
          // The splash: a glow where it fell, and round it a ring as wide as it reached, pulsing as it fades.
          const u = (t - puddleAt[i]) / PUDDLE_MS, gy = island.surfaceAt(puddleX[i], puddleZ[i]), beat = 0.5 + 0.5 * Math.cos(u * RING_PULSES * TAU);
          const ring = C.SPIDER.venomR * 2 / 0.9 * (0.94 + 0.06 * beat);
          sprite(puddles[i], MODELS.glowDisc(VENOM_GLOW), puddleX[i], gy + 0.04, puddleZ[i], C.SPIDER.venomR * 1.6, C.SPIDER.venomR * 1.6, 0.55 * (1 - u), true);
          sprite(venomRings[i], MODELS.ringOf(VENOM_GLOW), puddleX[i], gy + 0.05, puddleZ[i], ring, ring, (1 - u) * (0.45 + 0.55 * beat), true);
        }
        if (!b.on) {
          hideOthers(i, -1); o.active = false;
          beam.visible = glow.visible = burst.visible = landRings[i * 2].visible = landRings[i * 2 + 1].visible = false;
          bruteShown[i] = 0;
          continue;
        }
        if (b.id !== bruteShown[i]) {
          bruteShown[i] = b.id; brutePhase[i] = 0; bruteLand[i] = -1e9; bruteSlam[i] = b.slamAt;
          bruteX[i] = b.x; bruteZ[i] = b.z; bruteY[i] = b.y;
          bruteAt[i] = S.now; bruteSpeed[i] = 0;
          if (b.phase === BP.BEAM) audio.play("arrive");
        }
        const ground = island.surfaceAt(b.x, b.z);
        // Dead, it bursts into green pixels (a skeleton into bone, a spider into chitin and venom).
        if (b.dying) {
          const body = bodyOf(i, b);
          if (body.visible) {
            explode(body.position.x, body.position.y, body.position.z, heightOf(b), KIND_PIXELS[b.kind], b.kind >= 2 ? 90 : 40);
            audio.play("hit");
            // A spider bursts with a shriek, its brood spilling out of it (the sim's `brood`).
            if (b.kind === 2) { audio.play("brood"); fx.burst(b.x, ground + 1, b.z, 30, VAPOR, 5); landShake = 0.5; }
          }
          hideOthers(i, -1); o.active = false;
          beam.visible = glow.visible = burst.visible = landRings[i * 2].visible = landRings[i * 2 + 1].visible = false;
          continue;
        }
        hideOthers(i, b.kind);
        if (b.kind === 1) { drawSkeleton(i, b, ground, dt, t, now); continue; }
        if (b.kind === 2) { drawSpider(i, b, ground, dt, t, now); continue; }
        if (b.kind === 3) { drawHourglass(i, b, ground, dt, t, now); continue; }
        const since = t - b.phaseAt, pulse = 0.75 + 0.25 * Math.sin(now / 200);
        // The beam: down out of the sky to where it will land, held while it falls, gone soon after it lands.
        let column = 0, reach = 1;
        if (b.phase === BP.BEAM) { reach = Math.min(1, since / 300); column = 1; }
        else if (b.phase === BP.FALL) column = 1;
        else if (b.phase === BP.SHAKE) column = Math.max(0, 1 - since / 600);
        sprite(beam, MODELS.beamOf(GREEN.core, GREEN.mid, GREEN.edge, false), b.x, ground + BEAM_TOP * (1 - reach), b.z, 1.4 * 4, BEAM_TOP * reach, column, false);
        sprite(glow, MODELS.glowDisc(GREEN.mid), b.x, ground + 0.03, b.z, 3.5, 3.5, b.phase <= BP.FALL ? 0.6 * pulse : 0, true);
        // Dropping out of the beam it calls its "oogaa" on the way down.
        if (brutePhase[i] < BP.FALL && b.phase >= BP.FALL) audio.play("oogaa");
        // Landing: a double-points power-up twice the size, the land shaking under it.
        if (brutePhase[i] < BP.SHAKE && b.phase >= BP.SHAKE) {
          bruteLand[i] = t;
          audio.play("slam");
          landShake = LAND_SHAKE_S;
          rig.beat();
          for (let k = 0; k < 24; k++) {
            const a = k * 0.9, rad = 0.6 + 0.12 * (k % 5);
            fx.spawnParticle(SPARKS[4][k % 3 ? 0 : 1], b.x + Math.cos(a) * rad, ground + 0.2 + (k % 5) * 0.12, b.z + Math.sin(a) * rad, -Math.sin(a) * 2.4, 1.8 + (k % 4) * 0.5, Math.cos(a) * 2.4, 1.1, 6, -1.4, -50);
          }
          fx.burst(b.x, ground + 0.1, b.z, 10, DIRT, 3);
        }
        // Close enough, it springs: dust where it pushed off.
        if (brutePhase[i] !== BP.LEAP && b.phase === BP.LEAP) {
          audio.play("thump");
          fx.burst(b.fromX, ground + 0.1, b.fromZ, 8, DIRT, 2.5);
        }
        brutePhase[i] = b.phase;
        const ms = t - bruteLand[i];
        const lit = ms >= 0 && ms < ARRIVE_LAND_MS ? Math.max(0, 1 - ms / 700) : 0, size = 1.6 * 2.6 * ARRIVAL;
        sprite(burst, MODELS.glowDisc(GREEN.core), b.x, ground + 0.8, b.z, size, size, 0.9 * lit, false);
        for (let k = 0; k < 2; k++) {
          const u = (ms - k * 120) / (k ? 800 : 650), radius = 1.6 * ARRIVAL * (0.3 + 3.2 * (1 - (1 - u) * (1 - u)));
          sprite(landRings[i * 2 + k], MODELS.ringOf(GREEN.ring), b.x, ground + 0.05, b.z, radius * 2 / 0.9, radius * 2 / 0.9, u > 0 && u < 1 ? 0.9 * (1 - u) : 0, true);
        }
        // The gorilla: hidden while called down, falling, shaking where it landed, then on all fours after someone.
        const shown = b.phase >= BP.FALL;
        rig.root.visible = shown;
        o.active = shown;
        if (!shown) continue;
        // Movement arrives on 50 ms sim ticks (250 ms snapshots on followers).
        // Measure that interval, then keep the shared gait running between
        // updates instead of alternating idle frames with clipped speed spikes.
        // Drawn behind the server's motion (`lag`), it moves every frame: its speed is how far it went, eased.
        if (lag) {
          const v = dt > 0 ? Math.hypot(b.x - bruteX[i], b.z - bruteZ[i]) / dt : 0;
          bruteSpeed[i] += (Math.min(v, 2 * B.speed) - bruteSpeed[i]) * (1 - Math.exp(-8 * dt));
          bruteX[i] = b.x; bruteZ[i] = b.z; bruteAt[i] = S.now;
        } else if (S.now !== bruteAt[i]) {
          const elapsed = (S.now - bruteAt[i]) / 1000;
          bruteSpeed[i] = elapsed > 0 ? Math.hypot(b.x - bruteX[i], b.z - bruteZ[i]) / elapsed : 0;
          bruteX[i] = b.x; bruteZ[i] = b.z; bruteAt[i] = S.now;
        }
        const zapped = b.struckAt > 0 && t >= b.struckAt, shake = zapped ? STRIKE_SHAKE * 2 : b.phase === BP.SHAKE ? 0.05 : 0;
        let heading = b.heading;
        const target = b.target ? playerAt(b.target) : null;
        if (target && b.phase === BP.RECOVER) heading = Math.atan2(target.x - b.x, target.z - b.z);
        // Falling it stands as high as the sim has it; leaping, it arcs over the ground; otherwise it is on it.
        const k = b.phase === BP.LEAP ? clamp(since / B.leapMs, 0, 1) : 0;
        const lift = b.phase === BP.FALL ? Math.max(0, b.y) : B.leapH * 4 * k * (1 - k);
        rig.poseManaged(dt, b.x + (Math.random() - 0.5) * shake, ground + lift + (Math.random() - 0.5) * shake, b.z + (Math.random() - 0.5) * shake,
          heading, b.phase === BP.CHASE && !zapped && !S.paused ? bruteSpeed[i] : 0, b.phase === BP.FALL || b.phase === BP.LEAP);
        if (zapped && Math.random() < 0.4) fx.spawnParticle(ZAPS[Math.random() * 3 | 0], b.x + (Math.random() - 0.5) * 1.2, ground + Math.random() * BRUTE_H * 1.3, b.z + (Math.random() - 0.5) * 1.2,
          (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.25, 4, 0, -50);
        // The slam: it lands with its fists into the ground beside them, the ground rings and shakes, and the dirt flies.
        if (b.slamAt && b.slamAt !== bruteSlam[i]) {
          bruteSlam[i] = b.slamAt;
          rig.pound(false, 1);
          audio.play("slam");
          audio.play("rumble", 0.9);
          fx.burst(b.x, ground + 0.1, b.z, 16, DIRT, 4);
          bruteLand[i] = t;
          if (cave) {
            const p = local(cave.root.position), felt = 1 - Math.hypot(p.x - b.x, p.z - b.z) / SLAM_FELT;
            if (felt > 0) jolt = Math.max(jolt, 0.4 + 0.6 * felt);
          }
        }
      }
    };

    // A skeleton: called down in a white beam, dropping with its arms flung up, landing in a puff of dust and crawling
    // on, its jaw hanging open; in reach it lunges up at its player, arms out, and its jaw snaps shut on the bite. Each arm reaches its hand (two-bone IK in the chest's frame) along a path
    // in the body's frame: planted and pulling back for `stance` of its cycle, lifted forward the rest.
    const reachArm = (sh, fo, side, ty, tz, pitch, chestY) => {
      const y = ty - chestY, c = Math.cos(pitch), s = Math.sin(pitch);
      const dy = y * c - tz * s - CRAWL.sy, dz = y * s + tz * c - CRAWL.sz, L1 = CRAWL.l1, L2 = CRAWL.l2;
      const d = clamp(Math.hypot(dy, dz), Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3);
      const e = Math.acos((d * d - L1 * L1 - L2 * L2) / (2 * L1 * L2));
      sh.rotation.x = Math.atan2(-dz, -dy) - Math.atan2(L2 * Math.sin(e), L1 + L2 * Math.cos(e));
      sh.rotation.z = side * CRAWL.spread;
      fo.rotation.x = e;
    };
    // Where a hand is `u` (0..1) through its cycle: HAND.y, HAND.z in the body's frame.
    const HAND = { y: 0, z: 0 };
    const handAt = (u) => {
      if (u < CRAWL.stance) { HAND.z = CRAWL.front + (CRAWL.back - CRAWL.front) * (u / CRAWL.stance); HAND.y = CRAWL.plant; }
      else { const k = (u - CRAWL.stance) / (1 - CRAWL.stance); HAND.z = CRAWL.back + (CRAWL.front - CRAWL.back) * k; HAND.y = CRAWL.plant + CRAWL.lift * Math.sin(Math.PI * k); }
      return HAND;
    };
    const drawSkeleton = (i, b, ground, dt, t, now) => {
      const k = skels[i], o = bruteOwners[i], since = t - b.phaseAt, pulse = 0.75 + 0.25 * Math.sin(now / 200);
      let column = 0, reach = 1;
      if (b.phase === BP.BEAM) { reach = Math.min(1, since / 300); column = 1; }
      else if (b.phase === BP.FALL) column = 1;
      else column = Math.max(0, 1 - (t - bruteLand[i]) / 600);
      sprite(arriveBeams[i], MODELS.beamOf(WHITE.core, WHITE.mid, WHITE.edge, false), b.x, ground + BEAM_TOP * (1 - reach), b.z, 1.4 * 3, BEAM_TOP * reach, column, false);
      sprite(arriveGlows[i], MODELS.glowDisc(WHITE.mid), b.x, ground + 0.03, b.z, 2.6, 2.6, b.phase <= BP.FALL ? 0.6 * pulse : 0, true);
      landFlashes[i].visible = landRings[i * 2].visible = landRings[i * 2 + 1].visible = false;
      if (brutePhase[i] <= BP.FALL && b.phase > BP.FALL) { bruteLand[i] = t; audio.play("thump"); fx.burst(b.x, ground + 0.1, b.z, 10, DIRT, 2.5); }
      brutePhase[i] = b.phase;
      const shown = b.phase >= BP.FALL;
      k.root.visible = o.active = shown;
      if (!shown) return;
      const speed = dt > 0 ? Math.hypot(b.x - bruteX[i], b.z - bruteZ[i]) / dt : 0;
      bruteX[i] = b.x; bruteZ[i] = b.z;
      if (b.slamAt && b.slamAt !== bruteSlam[i]) { bruteSlam[i] = b.slamAt; audio.play("bite"); }
      const zapped = b.struckAt > 0 && t >= b.struckAt, falling = b.phase === BP.FALL;
      const crawling = b.phase === BP.CHASE && !zapped ? Math.min(1, speed / 1.5) : 0;
      k.cycle = (k.cycle + Math.min(speed, 6) * dt * CRAWL.rate * (crawling > 0 ? 1 : 0)) % 1;
      // The lunge: up and forward over LUNGE.ms and back down (`strike` its arc, 0..1..0), the jaw wide on the way up and
      // snapping shut at the top.
      const since0 = b.slamAt ? t - b.slamAt : Infinity, lunging = since0 < LUNGE.ms, u = lunging ? since0 / LUNGE.ms : 1;
      const strike = lunging ? Math.sin(Math.PI * u) : 0, wave = Math.sin(k.cycle * Math.PI * 2);
      // The chest rears up to strike; it rolls and lurches a little with each pull, and breathes while it waits.
      const pitch = CRAWL.pitch + LUNGE.rear * strike, chestY = CRAWL.y + 0.025 * Math.abs(wave) * crawling + 0.012 * Math.sin(now / 420) * (1 - crawling) + LUNGE.up * strike;
      k.torso.position.y = chestY;
      k.torso.rotation.x = -pitch;
      k.torso.rotation.z = 0.07 * wave * crawling;
      k.tail.rotation.x = -0.35;
      k.tail.rotation.y = -0.3 * Math.sin(k.cycle * Math.PI * 2 + 0.7) * crawling;
      k.skull.rotation.x = pitch - 0.15;
      k.skull.rotation.y = zapped ? (Math.random() - 0.5) * 0.6 : 0.12 * wave * crawling;
      k.jaw.rotation.x = lunging ? (u < LUNGE.snap ? LUNGE.open + (LUNGE.wide - LUNGE.open) * u / LUNGE.snap : LUNGE.open * clamp((u - LUNGE.snap) / 0.3, 0, 1))
        : LUNGE.open + (zapped ? Math.random() * 0.4 : 0.1 * Math.max(0, Math.sin(now / 90)));
      if (falling) {
        // Flung up as it drops.
        k.shL.rotation.x = k.shR.rotation.x = -2.7; k.shL.rotation.z = CRAWL.spread; k.shR.rotation.z = -CRAWL.spread;
        k.foL.rotation.x = k.foR.rotation.x = 0.3;
      } else {
        const hl = handAt(k.cycle), ly = hl.y, lz = hl.z, hr = handAt((k.cycle + 0.5) % 1);
        reachArm(k.shL, k.foL, 1, ly + (CRAWL.strikeY - ly) * strike, lz + (CRAWL.strikeZ - lz) * strike, pitch, chestY);
        reachArm(k.shR, k.foR, -1, hr.y + (CRAWL.strikeY - hr.y) * strike, hr.z + (CRAWL.strikeZ - hr.z) * strike, pitch, chestY);
      }
      const jit = zapped ? STRIKE_SHAKE * 2 : 0, r = k.root;
      const ahead = LUNGE.reach * strike;
      r.position.x = b.x + Math.sin(b.heading) * ahead + (Math.random() - 0.5) * jit; r.position.z = b.z + Math.cos(b.heading) * ahead + (Math.random() - 0.5) * jit;
      r.position.y = ground + (falling ? Math.max(0, b.y) : LUNGE.lift * strike);
      r.rotation.y = b.heading;
      if (zapped && Math.random() < 0.4) fx.spawnParticle(ZAPS[Math.random() * 3 | 0], b.x + (Math.random() - 0.5) * 0.8, ground + Math.random() * BONES_H, b.z + (Math.random() - 0.5) * 0.8,
        (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.25, 4, 0, -50);
    };

    // A brute's arrival: a beam of `colour` down out of the sky to where it will land, held while it falls, gone soon
    // after it lands; the glow under it while it comes.
    const arrive = (i, b, ground, colour, width, t, now) => {
      const since = t - b.phaseAt, pulse = 0.75 + 0.25 * Math.sin(now / 200);
      let column = 0, reach = 1;
      if (b.phase === BP.BEAM) { reach = Math.min(1, since / 300); column = 1; }
      else if (b.phase === BP.FALL) column = 1;
      else column = Math.max(0, 1 - (t - bruteLand[i]) / 600);
      sprite(arriveBeams[i], MODELS.beamOf(colour.core, colour.mid, colour.edge, false), b.x, ground + BEAM_TOP * (1 - reach), b.z, 1.4 * width, BEAM_TOP * reach, column, false);
      sprite(arriveGlows[i], MODELS.glowDisc(colour.mid), b.x, ground + 0.03, b.z, width, width, b.phase <= BP.FALL ? 0.6 * pulse : 0, true);
      landFlashes[i].visible = landRings[i * 2].visible = landRings[i * 2 + 1].visible = false;
    };
    // The Halving Hourglass: called down in a green beam that stays on its crystal while it stands, its orange sand
    // running through the neck and over again, sats trickling down it, orbs circling it, a green ring pulsing round its
    // foot.
    const drawHourglass = (i, b, ground, dt, t, now) => {
      const k = glasses[i], o = bruteOwners[i];
      arrive(i, b, ground, GREEN, 3.2, t, now);
      if (brutePhase[i] <= BP.FALL && b.phase > BP.FALL) { bruteLand[i] = t; audio.play("thump"); fx.burst(b.x, ground + 0.1, b.z, 14, DIRT, 3); }
      brutePhase[i] = b.phase;
      const shown = b.phase >= BP.FALL;
      k.root.visible = o.active = shown;
      if (!shown) { glassRings[i].visible = glassBeams[i].visible = false; return; }
      const zapped = b.struckAt > 0 && t >= b.struckAt, jit = zapped ? STRIKE_SHAKE * 2 : 0, r = k.root;
      r.position.x = b.x + (Math.random() - 0.5) * jit; r.position.z = b.z + (Math.random() - 0.5) * jit;
      r.position.y = ground + (b.phase === BP.FALL ? Math.max(0, b.y) : 0);
      r.rotation.y = now / 4000;
      const u = (t % SAND_MS) / SAND_MS, top = Math.max(0.05, 1 - u), heap = 0.1 + 0.9 * u;
      k.top.scale.x = k.top.scale.z = Math.sqrt(top); k.top.scale.y = top;
      k.bottom.scale.x = k.bottom.scale.z = Math.sqrt(heap); k.bottom.scale.y = heap;
      poseGlass(k, now / 1000);
      if (b.phase > BP.FALL && Math.random() < dt * 14) fx.spawnParticle(PIXELS.hourglass[0], r.position.x, r.position.y + MODELS.HOURGLASS_NECK, r.position.z, 0, -1.5, 0, 0.5, 2, 0, -50);
      const beat = 0.5 + 0.5 * Math.sin(now / 260), ring = 2.6 * (0.95 + 0.05 * beat), standing = b.phase > BP.FALL;
      sprite(glassRings[i], MODELS.ringOf(GREEN.mid), b.x, ground + 0.05, b.z, ring * 2 / 0.9, ring * 2 / 0.9, standing ? 0.4 + 0.4 * beat : 0, true);
      // Standing, the beam stays on it from the sky down to its crystal's tip, fading in as the arrival's beam fades.
      const held = standing ? Math.min(1, (t - bruteLand[i]) / 600) * (0.7 + 0.2 * beat) : 0;
      sprite(glassBeams[i], MODELS.beamOf(GREEN.core, GREEN.mid, GREEN.edge, false), r.position.x, r.position.y + GLASS_H - 0.1, r.position.z, GLASS_BEAM_W, BEAM_TOP, held, false);
      if (zapped && Math.random() < 0.4) fx.spawnParticle(ZAPS[Math.random() * 3 | 0], b.x + (Math.random() - 0.5) * 1.6, ground + Math.random() * GLASS_H, b.z + (Math.random() - 0.5) * 1.6,
        (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.25, 4, 0, -50);
    };
    // The spiderlings: flung out of their mother in a hop, then scuttling after their player, their legs changing
    // stride as they run; a bite, and a pop of green when one dies.
    const drawLings = (dt, t) => {
      let beamN = 0;
      for (let i = 0; i < C.LING.max; i++) {
        const l = sim.lings[i], node = lingNodes[i], o = lingOwners[i];
        if (!l.on) { node.visible = o.active = lingDollars[i].visible = false; lingShown[i] = 0; continue; }
        if (l.id !== lingShown[i]) { lingShown[i] = l.id; lingBit[i] = l.bitAt; lingRun[i] = 0; lingX[i] = l.x; lingZ[i] = l.z; lingPhase[i] = 0; }
        const ground = island.surfaceAt(l.x, l.z);
        if (l.dying) {
          if (node.visible) {
            explode(l.x, ground + 0.2, l.z, 0.5, PIXELS.spider, 10);
            if (t - lingCried >= LING_CRY_MS) { lingCried = t; audio.play("brood"); }
          }
          node.visible = o.active = lingDollars[i].visible = false;
          continue;
        }
        // A Fiat Rush spiderling: a green beam down to where it will land, then it drops out of it (not yet a target).
        if (l.phase === SIM.LING_PHASE.DROP) {
          const since = t - l.phaseAt, fall = clamp((since - C.LING.dropBeamMs) / C.LING.dropFallMs, 0, 1);
          if (beamN < LING_BEAMS) {
            const reach = Math.min(1, since / 300), pulse = 0.75 + 0.25 * Math.sin(t / 200);
            sprite(lingBeams[beamN], MODELS.beamOf(GREEN.core, GREEN.mid, GREEN.edge, false), l.x, ground + BEAM_TOP * (1 - reach), l.z, 1.4 * 1.2, BEAM_TOP * reach, 1 - fall, false);
            sprite(lingGlows[beamN], MODELS.glowDisc(GREEN.mid), l.x, ground + 0.03, l.z, 1.6, 1.6, 0.6 * pulse, true);
            beamN++;
          }
          o.active = lingDollars[i].visible = false;
          node.visible = since > C.LING.dropBeamMs;
          node.position.x = l.x; node.position.z = l.z;
          node.position.y = ground + LING_DROP_FROM * (1 - fall * fall);
          node.rotation.y = l.heading;
          show(node, MODELS.spiderling(0));
          lingPhase[i] = l.phase;
          continue;
        }
        // Landed: a puff of dirt and a soft thump.
        if (lingPhase[i] === SIM.LING_PHASE.DROP) { fx.burst(l.x, ground + 0.1, l.z, 6, DIRT, 2); audio.play("thump"); }
        lingPhase[i] = l.phase;
        if (l.bitAt && l.bitAt !== lingBit[i]) { lingBit[i] = l.bitAt; audio.play("bite"); }
        lingRun[i] += Math.hypot(l.x - lingX[i], l.z - lingZ[i]);
        lingX[i] = l.x; lingZ[i] = l.z;
        const u = l.phase === SIM.LING_PHASE.SCATTER ? clamp((t - l.phaseAt) / C.LING.scatterMs, 0, 1) : 1;
        node.visible = o.active = true;
        node.position.x = l.x; node.position.z = l.z;
        node.position.y = ground + LING_HOP * 4 * u * (1 - u);
        node.rotation.y = l.heading;
        show(node, MODELS.spiderling(Math.floor(lingRun[i] / LING_STRIDE) % 2));
        sprite(lingDollars[i], MODELS.dollar(), l.x, node.position.y + 0.8 + 0.06 * Math.sin(t / 250 + i), l.z, 0.45, 0.45, 0.8, false);
      }
      for (; beamN < LING_BEAMS; beamN++) lingBeams[beamN].visible = lingGlows[beamN].visible = false;
    };
    // Where leg `L` of spider `k` rests on the island, beside its body as it stands now, into `out` at `o`.
    const restFoot = (k, L, out, o) => {
      const r = k.root, h = r.rotation.y, c = Math.cos(h), sn = Math.sin(h);
      const x = r.position.x + (L.restX * c + L.restZ * sn) * SPIDER_SCALE, z = r.position.z + (-L.restX * sn + L.restZ * c) * SPIDER_SCALE;
      out[o] = x; out[o + 1] = island.surfaceAt(x, z); out[o + 2] = z;
    };
    // How far (in the model's units) leg `n`'s foot stands from its rest.
    const RESTING = new Float64Array(3);
    const strayed = (k, n) => {
      restFoot(k, k.legs[n], RESTING, 0);
      return Math.hypot(k.feet[n * 3] - RESTING[0], k.feet[n * 3 + 2] - RESTING[2]) / SPIDER_SCALE;
    };
    // Its legs: falling, curled under it; otherwise each foot planted and its leg reaching it (two-bone IK in the leg's
    // own upright plane, its knee up), the fours stepping in turn as the feet stray from their rests.
    const walkSpider = (k, falling, zapped, dt) => {
      const legs = k.legs, feet = k.feet;
      if (falling) {
        for (const L of legs) {
          L.turn.rotation.y = Math.atan2(-(L.restZ - L.hz), L.restX - L.hx);
          L.hip.rotation.z = 0.9; L.knee.rotation.z = -1.7;
        }
        k.planted = false;
        return;
      }
      if (!k.planted) {
        for (let n = 0; n < 8; n++) { restFoot(k, legs[n], feet, n * 3); k.stepT[n] = -1; }
        k.planted = true;
      }
      // Steps under way go on; then the four whose feet strayed furthest step, while the other four stand.
      const busy0 = stepFeet(k, dt, 0), busy1 = stepFeet(k, dt, 1);
      if (!busy0 && !busy1) {
        let worst0 = 0, worst1 = 0;
        for (let n = 0; n < 8; n++) { const d = strayed(k, n); if (legs[n].group) worst1 = Math.max(worst1, d); else worst0 = Math.max(worst0, d); }
        const g = worst0 >= worst1 ? 0 : 1;
        if (Math.max(worst0, worst1) > STEP_AT) {
          for (let n = 0; n < 8; n++) {
            if (legs[n].group !== g || strayed(k, n) <= STEP_WITH) continue;
            const o = n * 3;
            restFoot(k, legs[n], RESTING, 0);
            k.from[o] = feet[o]; k.from[o + 1] = feet[o + 1]; k.from[o + 2] = feet[o + 2];
            const tx = RESTING[0] + (RESTING[0] - feet[o]) * STEP_LEAD, tz = RESTING[2] + (RESTING[2] - feet[o + 2]) * STEP_LEAD;
            k.to[o] = tx; k.to[o + 1] = island.surfaceAt(tx, tz); k.to[o + 2] = tz;
            k.stepT[n] = 0;
          }
        }
      }
      // Each leg reaches its foot from its hip, in the body's frame.
      const r = k.root, h = r.rotation.y, c = Math.cos(h), sn = Math.sin(h), rx = k.body.rotation.x, cr = Math.cos(rx), sr = Math.sin(rx);
      for (let n = 0; n < 8; n++) {
        const L = legs[n], o = n * 3, dx = feet[o] - r.position.x, dz = feet[o + 2] - r.position.z;
        const lift = k.stepT[n] >= 0 ? Math.sin(Math.PI * k.stepT[n]) * STEP_LIFT : 0;
        const lx = (dx * c - dz * sn) / SPIDER_SCALE, lz = (dx * sn + dz * c) / SPIDER_SCALE, ly = (feet[o + 1] - r.position.y) / SPIDER_SCALE + lift - k.body.position.y;
        reachLeg(L, lx, ly * cr + lz * sr, -ly * sr + lz * cr, zapped ? (Math.random() - 0.5) * 0.25 : 0);
      }
    };
    // Leg `L` reaching its foot at (lx, by, bz) in its body's frame: two-bone IK in the leg's own upright plane, its knee
    // up, turned and lifted by `shake` more.
    const reachLeg = (L, lx, by, bz, shake) => {
      const vx = lx - L.hx, vy = by - MODELS.SPIDER_HIP, vz = bz - L.hz, d = Math.hypot(vx, vz);
      const reach = clamp(Math.hypot(d, vy), Math.abs(LEG.femur - LOWER) + 1e-3, LEG.femur + LOWER - 1e-3);
      const up = Math.acos(clamp((LEG.femur * LEG.femur + reach * reach - LOWER * LOWER) / (2 * LEG.femur * reach), -1, 1));
      const knee = Math.acos(clamp((LEG.femur * LEG.femur + LOWER * LOWER - reach * reach) / (2 * LEG.femur * LOWER), -1, 1));
      L.turn.rotation.y = Math.atan2(-vz, vx) + shake;
      L.hip.rotation.z = Math.atan2(vy, d) + up + shake;
      L.knee.rotation.z = -(Math.PI - knee) - LOWER_TILT;
    };
    // Steps the feet of four `g` along their arcs; true while any of them is still in the air.
    const stepFeet = (k, dt, g) => {
      let busy = false;
      for (let n = 0; n < 8; n++) {
        if (k.legs[n].group !== g || k.stepT[n] < 0) continue;
        const u = Math.min(1, k.stepT[n] + dt * 1000 / STEP_MS), o = n * 3, e = u * u * (3 - 2 * u);
        k.feet[o] = k.from[o] + (k.to[o] - k.from[o]) * e;
        k.feet[o + 1] = k.from[o + 1] + (k.to[o + 1] - k.from[o + 1]) * e;
        k.feet[o + 2] = k.from[o + 2] + (k.to[o + 2] - k.from[o + 2]) * e;
        k.stepT[n] = u >= 1 ? -1 : u;
        if (u < 1) busy = true;
      }
      return busy;
    };
    // A giant spider: called down in a white beam, dropping legs curled, landing in a puff of dust and walking on, its
    // legs in alternating fours; in range it rears up and spits its glob of venom, which arcs to where its player stood
    // and splashes green there.
    const drawSpider = (i, b, ground, dt, t, now) => {
      const k = spiders[i], o = bruteOwners[i], since = t - b.phaseAt, pulse = 0.75 + 0.25 * Math.sin(now / 200);
      let column = 0, reach = 1;
      if (b.phase === BP.BEAM) { reach = Math.min(1, since / 300); column = 1; }
      else if (b.phase === BP.FALL) column = 1;
      else column = Math.max(0, 1 - (t - bruteLand[i]) / 600);
      sprite(arriveBeams[i], MODELS.beamOf(WHITE.core, WHITE.mid, WHITE.edge, false), b.x, ground + BEAM_TOP * (1 - reach), b.z, 1.4 * 4, BEAM_TOP * reach, column, false);
      sprite(arriveGlows[i], MODELS.glowDisc(WHITE.mid), b.x, ground + 0.03, b.z, 3.2, 3.2, b.phase <= BP.FALL ? 0.6 * pulse : 0, true);
      landFlashes[i].visible = landRings[i * 2].visible = landRings[i * 2 + 1].visible = false;
      // Landing it shakes the ground a second, and a voice calls the Fiat Rush (once for spiders landing together).
      if (brutePhase[i] <= BP.FALL && b.phase > BP.FALL) {
        bruteLand[i] = t; audio.play("thump"); fx.burst(b.x, ground + 0.1, b.z, 14, DIRT, 3);
        landShake = Math.max(landShake, LAND_SHAKE_S);
        if (t - fiatVoiceAt > 2500) { fiatVoiceAt = t; audio.play("fiatRush"); }
      }
      brutePhase[i] = b.phase;
      const shown = b.phase >= BP.FALL;
      k.root.visible = o.active = shown;
      // Its glowing "$", bobbing over it.
      if (shown) sprite(spiderDollars[i], MODELS.dollar(), b.x, ground + SPIDER_H + 0.9 + 0.12 * Math.sin(now / 300 + i), b.z, 1.2, 1.2, 0.75 + 0.25 * Math.sin(now / 160 + i), false);
      else spiderDollars[i].visible = false;
      if (!shown) { venoms[i].visible = false; k.planted = false; return; }
      bruteX[i] = b.x; bruteZ[i] = b.z;
      const zapped = b.struckAt > 0 && t >= b.struckAt, falling = b.phase === BP.FALL, spitting = b.phase === BP.SPIT;
      // Rearing up through the wind-up, then down again as the glob leaves; its feet stay where they stand.
      const rear = spitting ? (t < b.fromY ? clamp(since / C.SPIDER.windMs, 0, 1) : Math.max(0, 1 - (t - b.fromY) / 200)) : 0;
      k.body.rotation.x = -0.42 * rear;
      k.body.position.y = 0;
      // It faces its player while it gathers itself; it turns at most so fast, its legs stepping round with it.
      const target = b.target ? playerAt(b.target) : null;
      const want = target && b.phase === BP.RECOVER ? Math.atan2(target.x - b.x, target.z - b.z) : b.heading, r = k.root;
      const turnBy = Math.atan2(Math.sin(want - r.rotation.y), Math.cos(want - r.rotation.y));
      r.rotation.y = k.planted ? r.rotation.y + clamp(turnBy, -4 * dt, 4 * dt) : want;
      const jit = zapped ? STRIKE_SHAKE * 2 : 0;
      r.position.x = b.x + (Math.random() - 0.5) * jit; r.position.z = b.z + (Math.random() - 0.5) * jit;
      r.position.y = ground + (falling ? Math.max(0, b.y) : 0);
      walkSpider(k, falling, zapped, dt);
      // The glob in flight: from its fangs up an arc to where its player stood.
      const v = venoms[i], flying = spitting && t >= b.fromY && t < b.toY;
      v.visible = flying;
      if (flying) {
        if (k.spat !== b.fromY) { k.spat = b.fromY; audio.play("spit"); }
        const u = (t - b.fromY) / Math.max(1, b.toY - b.fromY), h = b.heading;
        const sx = b.fromX + Math.sin(h) * 0.75 * SPIDER_SCALE, sz = b.fromZ + Math.cos(h) * 0.75 * SPIDER_SCALE, sy = ground + MODELS.SPIDER_HIP * SPIDER_SCALE;
        const ey = island.surfaceAt(b.toX, b.toZ) + 0.15;
        v.position.x = sx + (b.toX - sx) * u; v.position.z = sz + (b.toZ - sz) * u;
        v.position.y = sy + (ey - sy) * u + VENOM_ARC * 4 * u * (1 - u);
        v.scale.x = v.scale.y = v.scale.z = 1.6 * (1 + 0.2 * Math.sin(now / 40));
        if (Math.random() < 0.5) fx.spawnParticle(VAPOR[Math.random() * 3 | 0], v.position.x, v.position.y, v.position.z, 0, -0.5, 0, 0.3, 3, 0, -50);
      }
      // Where it lands, a green splash, the venom lying there a moment.
      if (b.slamAt && b.slamAt !== bruteSlam[i]) {
        bruteSlam[i] = b.slamAt;
        audio.play("splat");
        const gy = island.surfaceAt(b.toX, b.toZ);
        fx.burst(b.toX, gy + 0.15, b.toZ, 24, VAPOR, 4);
        puddleAt[i] = t; puddleX[i] = b.toX; puddleZ[i] = b.toZ;
      }
      if (zapped && Math.random() < 0.4) fx.spawnParticle(ZAPS[Math.random() * 3 | 0], b.x + (Math.random() - 0.5) * 1.6, ground + Math.random() * SPIDER_H, b.z + (Math.random() - 0.5) * 1.6,
        (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.25, 4, 0, -50);
    };

    // ---------- the monkeys ----------
    // Where a player stands and faces, and how tall their Ooga is: this page's own as it stands, another's as the room
    // last had it (false when nowhere).
    const STANDS = { x: 0, y: 0, z: 0, yaw: 0, h: 1.5 };
    const standing = (id) => {
      const cave = crew.player;
      if (id === myId() && cave) {
        const p = local(cave.root.position);
        STANDS.x = p.x; STANDS.y = p.y - cave.baseY; STANDS.z = p.z; STANDS.yaw = cave.root.rotation.y; STANDS.h = (cave.visualHeight ?? cave.bodyHeight);
        return true;
      }
      // The debug stand-in (Shift+E) lies where it was laid.
      if (id === SIM.REVIVE_BOT && bot.on) {
        STANDS.x = bot.x; STANDS.y = bot.y; STANDS.z = bot.z; STANDS.yaw = 0; STANDS.h = 1.5;
        return true;
      }
      const rec = net.remotes.get(id), body = rec && crew.cavemen.get(rec.body);
      if (!rec) return false;
      const p = local(rec);
      STANDS.x = p.x; STANDS.y = p.y; STANDS.z = p.z; STANDS.yaw = rec.yaw; STANDS.h = body ? (body.visualHeight ?? body.bodyHeight) : 1.5;
      return true;
    };
    // Each player glowing: orange as a round starts, purple as the monkeys come to them, fading out.
    const drawGlows = (t) => {
      for (let i = 0; i < C.MAX_PLAYERS; i++) {
        const q = sim.players[i], node = playerGlows[i];
        const heal = S.healAt ? clamp(1 - (t - S.healAt) / HEAL_GLOW_MS, 0, 1) : 0, gift = clamp(1 - (t - giftAt[i]) / GIFT_GLOW_MS, 0, 1);
        if (!q.on || heal <= 0 && gift <= 0 || down(q.id) || !standing(q.id)) { node.visible = false; continue; }
        const purple = gift > heal, k = purple ? gift : heal, size = GLOW_SIZE * STANDS.h, y = STANDS.y + STANDS.h * 0.5;
        sprite(node, MODELS.glowDisc(purple ? GIFT_GLOW : HEAL_GLOW), STANDS.x, y, STANDS.z, size, size, 0.95 * k, false);
        if (Math.random() < k * 0.5) fx.spawnParticle(purple ? SPARKLE[Math.random() * 2 | 0] : EMBERS[Math.random() * 3 | 0], STANDS.x + (Math.random() - 0.5) * 0.8,
          STANDS.y + Math.random() * STANDS.h, STANDS.z + (Math.random() - 0.5) * 0.8, 0, 0.8 + Math.random(), 0, 0.7, 3, 0.3, -50);
      }
    };
    // Each player's monkeys sit low at their sides, one each side (left of an Ooga facing +z is +x), bobbing, the lab's
    // drawing for the way the player faces as the camera sees it: the front coming, the back going, the
    // side across (its picture faces left; mirrored going right). This page's own are where its rocks leave from.
    const drawMonkeys = (now) => {
      let n = 0;
      monkeysOn = false;
      for (const q of sim.players) {
        if (!q.on || !q.monkeys || !(huntTime() >= q.frozenUntil) || n + 2 > monkeyNodes.length || !standing(q.id)) continue;
        const s = Math.sin(STANDS.yaw), c = Math.cos(STANDS.yaw), sv = onScreen(STANDS.x, STANDS.z, s, c);
        let view = 1, mirror = sv.sx > 0;
        if (Math.abs(sv.sy) > Math.abs(sv.sx)) { view = sv.sy > 0 ? 0 : 2; mirror = false; }
        const geometry = MODELS.monkey(view, mirror), mine = q.id === myId();
        for (let k = 0; k < 2; k++) {
          const side = k ? -1 : 1, node = monkeyNodes[n++], bob = Math.sin(now / 380 + q.id + k * 1.7) * MONKEY_BOB;
          SIM.monkeyPosition(STANDS.x, STANDS.y, STANDS.z, STANDS.yaw, STANDS.h, side, MONKEY_AT);
          const x = MONKEY_AT.x, y = MONKEY_AT.y - MONKEY_SIZE * 0.5 + bob, z = MONKEY_AT.z;
          sprite(node, geometry, x, y, z, MONKEY_SIZE, MONKEY_SIZE, 1, false);
          face(node, MONKEY_SIZE);
          if (mine) { myMonkeys[k * 3] = x; myMonkeys[k * 3 + 1] = y + MONKEY_SIZE * 0.5; myMonkeys[k * 3 + 2] = z; }
        }
        if (mine) monkeysOn = true;
      }
      for (; n < monkeyNodes.length; n++) monkeyNodes[n].visible = false;
    };
    // ---------- what a shot meets ----------
    // Every enemy as this page shows it, as a target table (ghost-sim.js `targets`): the rules' own places, each ghost
    // where it is drawn and only while it shows. A page alone lands what its shots meet here; a following page shows what
    // they meet at once (`predicted`) and sends each round to the server, which rewinds to the moment this page showed
    // (`huntTime`), decides what it met and lands it (`confirmed` counts those of this page's it took).
    const ROWS = new Float64Array(SIM.TARGET_SLOTS * SIM.TARGET_WIDTH), MET = { slot: -1, id: 0, along: 0, x: 0, y: 0, z: 0 }, AIM = { x: 0, y: 0, z: 0 };
    let predicted = 0, confirmed = 0;
    const seen = () => {
      sim.targets(ROWS);
      for (let i = 0, o = 0; i < C.MAX_GHOSTS; i++, o += SIM.TARGET_WIDTH) {
        if (!(ROWS[o + 5] & SIM.TARGET_OPEN)) continue;
        if (!ghostNodes[i].visible) { ROWS[o + 5] = SIM.TARGET_ON; continue; }
        ROWS[o + 1] = view[i * 4]; ROWS[o + 2] = view[i * 4 + 3] + HEIGHT[sim.ghosts[i].tier] * 0.5; ROWS[o + 3] = view[i * 4 + 2];
      }
      return ROWS;
    };
    const fighting = () => S.state === ST.ACTIVE || S.state === ST.BOSS;
    // What met a shot (`MET`, a target table's slot) landed: `hitAs` by its role and slot. Its id, -1 when nothing took it.
    const landed = (met, damage) => {
      const s = met.slot, role = s < SIM.TARGET_BRUTES ? "ghost" : s < SIM.TARGET_LINGS ? "brute" : s < SIM.TARGET_BOSS ? "ling" : "boss";
      const slot = role === "ghost" ? s : role === "brute" ? s - SIM.TARGET_BRUTES : role === "ling" ? s - SIM.TARGET_LINGS : -1;
      return hitAs(role, slot, met.x, met.y, met.z, damage);
    };
    // A monkey's rock (`k` 0 the one on the left, 1 the right) as this page's player fires from `from` toward `to`:
    // aimed to its own side of theirs, drawn in the air; the id of what it met, -1 for nothing.
    const monkeyRound = (k, from, to, rows) => {
      const side = k ? -1 : 1, cave = crew.player, p = cave.root.position;
      SIM.monkeyOrigin(p.x - O.x, p.y - cave.baseY - O.y, p.z - O.z, cave.root.rotation.y, side, MONKEY_AT);
      const ox = MONKEY_AT.x, oy = MONKEY_AT.y, oz = MONKEY_AT.z;
      SIM.monkeyAim(from.x, from.z, to.x, to.y, to.z, side, AIM);
      let dx = AIM.x - ox, dy = AIM.y - oy, dz = AIM.z - oz;
      const len = Math.hypot(dx, dy, dz) || 1;
      dx /= len; dy /= len; dz /= len;
      const struck = SIM.resolveShot(rows, ox, oy, oz, dx, dy, dz, ROCK_RANGE, -1, 0, 0, MET);
      const r = rockNext, o = r * 6;
      rockNext = (rockNext + 1) % MAX_ROCKS;
      rockPath[o] = myMonkeys[k * 3]; rockPath[o + 1] = myMonkeys[k * 3 + 1]; rockPath[o + 2] = myMonkeys[k * 3 + 2];
      rockPath[o + 3] = struck ? MET.x : AIM.x; rockPath[o + 4] = struck ? MET.y : AIM.y; rockPath[o + 5] = struck ? MET.z : AIM.z;
      rockAt[r] = clock() / 1000;
      return struck ? landed(MET, rifleDamage()) : -1;
    };
    // This page's player fired from `from` toward `to` (the round's line as the crew fired it, `to` where its round
    // stops): the round meets the first enemy within its reach (a metre past where it stops, since a mesh and a ball
    // differ), each monkey fires a rock too, and a following page sends the round to the server with what it saw meet.
    const fire = (from, to) => {
      if (!fighting()) return;
      let dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
      const len = Math.hypot(dx, dy, dz);
      if (!(len > 1e-6)) return;
      dx /= len; dy /= len; dz /= len;
      const rows = seen();
      const rifle = SIM.resolveShot(rows, from.x, from.y, from.z, dx, dy, dz, Math.min(ROCK_RANGE, len + 1), -1, 0, 0, MET) ? landed(MET, rifleDamage()) : -1;
      const left = monkeysOn ? monkeyRound(0, from, to, rows) : -1, right = monkeysOn ? monkeyRound(1, from, to, rows) : -1;
      if (npcSync.role === "follow") sync.shot(huntTime(), from.x, from.y, from.z, dx, dy, dz, len, rifle, left, right);
    };
    // The monkeys' laser bursts in the air, each along its line for as long as a banana round flies, sparks trailing.
    const drawRocks = () => {
      const s = clock() / 1000;
      for (let k = 0; k < MAX_ROCKS; k++) {
        const node = rockNodes[k], u = rockAt[k] < 0 ? 2 : (s - rockAt[k]) / ROCK_FLIGHT_S, o = k * 6;
        node.visible = u >= 0 && u <= 1;
        if (!node.visible) continue;
        const dx = rockPath[o + 3] - rockPath[o], dy = rockPath[o + 4] - rockPath[o + 1], dz = rockPath[o + 5] - rockPath[o + 2];
        node.position.x = rockPath[o] + dx * u;
        node.position.y = rockPath[o + 1] + dy * u;
        node.position.z = rockPath[o + 2] + dz * u;
        node.rotation.y = Math.atan2(dx, dz);
        node.rotation.x = Math.atan2(-dy, Math.hypot(dx, dz));
        node.scale.x = node.scale.y = 1; node.scale.z = LASER_LEN;
        if (Math.random() < 0.5) fx.spawnParticle(EMBERS[Math.random() * 3 | 0], node.position.x, node.position.y, node.position.z, 0, 0.2, 0, 0.25, 3, 0, -50);
      }
    };

    // ---------- graves ----------
    // A copy of a character's head as the crew built it (its own mesh and whatever it wears that shows), made once.
    const copyHead = (from) => {
      const node = createNode({ geometry: from.geometry, position: { x: 0, y: 0, z: 0 }, scale: { x: from.scale.x, y: from.scale.y, z: from.scale.z }, sightHidden: true });
      const add = (parent, src) => {
        for (const c of src.children || []) {
          if (!c.visible) continue;
          const copy = createNode({ geometry: c.geometry || null, position: { x: c.position.x, y: c.position.y, z: c.position.z },
            rotation: { x: c.rotation.x, y: c.rotation.y, z: c.rotation.z }, scale: { x: c.scale.x, y: c.scale.y, z: c.scale.z } });
          addChild(parent, copy);
          add(copy, c);
        }
      };
      add(node, from);
      return node;
    };
    const headOf = (id) => {
      const name = id === myId() && crew.player ? crew.player.traits.name : id === SIM.REVIVE_BOT ? bot.head : net.remotes.get(id)?.body;
      const cave = name && crew.cavemen.get(name);
      if (!cave || !cave.parts.head) return null;
      let head = heads.get(name);
      if (!head) heads.set(name, head = copyHead(cave.parts.head));
      return head;
    };
    // Whether player `id` is down (their grave stands): the hub hides another's body while it is, as this page does
    // its own.
    const down = (id) => {
      const p = sim.playerById(id);
      return !!p && S.state >= ST.COUNTDOWN && S.state <= ST.DEFEAT && huntTime() < p.frozenUntil;
    };
    // Whether any hunter is still standing: none once the last of them (or the only one) goes down.
    const anyStanding = () => {
      for (const q of sim.players) if (scored(q) && q.here && !down(q.id)) return true;
      return false;
    };
    let viewHeld = false, hidMine = null, downYaw = 0;
    // Gives the view and this page's Ooga back (a hunt ending, the island left).
    const letGo = () => {
      spectating = false;
      if (viewHeld) { viewHeld = false; hub.holdView(false); }
      hud.spectate(null);
      if (hidMine) { hidMine.root.visible = true; hidMine = null; }
      downYaw = 0;
    };
    const drawGraves = (dt, t) => {
      for (let i = 0; i < MAX_GRAVES; i++) {
        const q = sim.players[i], grave = graveNodes[i], holder = graveHeads[i];
        const isDown = q.on && down(q.id);
        if (isDown && graveFor[i] !== q.id) {
          // Gone down: the grave rises where they fell, facing the island's middle, their head set on its top.
          // Where the hunt says they went down (the same on every page, and where an elixir brings them back).
          if (!q.downAt && !standing(q.id)) continue;
          graveFor[i] = q.id; graveRose[i] = t; graveSank[i] = 0;
          const o = i * 3, gx = q.downAt ? q.downX : STANDS.x, gz = q.downAt ? q.downZ : STANDS.z;
          const yaw = Math.hypot(gx, gz) > 0.5 ? Math.atan2(-gx, -gz) : 0;
          graveAt[o] = gx; graveAt[o + 1] = island.surfaceAt(gx, gz); graveAt[o + 2] = gz;
          grave.rotation.y = yaw;
          for (const c of holder.children.slice()) removeChild(holder, c);
          const head = headOf(q.id);
          if (head) { if (head.parent) removeChild(head.parent, head); addChild(holder, head); }
          audio.play("thump"); audio.play("rumble", 0.8); audio.play("down", !anyStanding());
          fx.burst(gx, graveAt[o + 1] + 0.2, gz, 14, DIRT, 2.4);
        }
        if (!isDown && graveFor[i] && !graveSank[i]) graveSank[i] = t;
        if (!graveFor[i]) { grave.visible = holder.visible = false; continue; }
        const o = i * 3, rise = clamp((t - graveRose[i]) / GRAVE_RISE_MS, 0, 1), sink = graveSank[i] ? clamp((t - graveSank[i]) / GRAVE_RISE_MS, 0, 1) : 0;
        if (sink >= 1 || !q.on) { graveFor[i] = 0; grave.visible = holder.visible = false; continue; }
        const up = ease.outBack(rise) * (1 - ease.inOutQuad(sink)), y = graveAt[o + 1] - MODELS.GRAVE_TOP * (1 - up);
        grave.visible = holder.visible = true;
        grave.position.x = graveAt[o]; grave.position.y = y; grave.position.z = graveAt[o + 2];
        holder.position.x = graveAt[o]; holder.position.y = y + MODELS.GRAVE_TOP - 0.06; holder.position.z = graveAt[o + 2];
        holder.rotation.y = grave.rotation.y;
      }
      // This page's own: its Ooga gone from sight, and the view turned to stand before its grave until it is back.
      const me = sim.playerById(myId()), cave = crew.player, mine = me && cave && !quitting && down(me.id);
      if (mine) { cave.root.visible = false; hidMine = cave; }
      else if (hidMine) { hidMine.root.visible = true; hidMine = null; }
      let slot = -1;
      if (mine) for (let i = 0; i < MAX_GRAVES; i++) if (graveFor[i] === me.id) slot = i;
      // Each time they go down they follow a hunter still standing, the first in the hunt's order.
      if (slot >= 0 && !viewHeld) { viewHeld = true; downYaw = 0; specId = nextStanding(0); hub.holdView(true); }
      else if (slot < 0 && viewHeld) { viewHeld = false; hub.holdView(false); }
      if (slot >= 0) { watch(slot, dt); if (groundView) groundView.push(); }
      // The fight over, its banner or its results say so in place of whom they watch.
      hud.spectate(slot >= 0 && S.state < ST.VICTORY, specId ? nameOf(specId) : "Nobody left standing", !!specId);
    };

    // ---------- watching while down ----------
    // A player who is down only follows the others: riding behind a hunter still standing, the turn keys (or a stick)
    // swinging the view round them and Next moving on to the next, and on by itself whenever the one watched goes down
    // or leaves. Nothing moves the view about on its own: with nobody left standing it holds still before this
    // player's own grave until they are back or the hunt ends.
    let specId = 0;
    // A hunter this page can watch: someone else in the hunt, standing, and still driving an Ooga in the arena as the
    // room has them; one who lets go of theirs is passed over as one who goes down is.
    const watchable = (id) => {
      if (!id || id === myId() || id === SIM.REVIVE_BOT || down(id) || !sim.playerById(id)?.inGame) return false;
      const rec = net.remotes.get(id);
      if (!rec || rec.bodyKind !== "ooga" || !inZone(rec.zone)) return false;
      const p = local(rec);
      return inArena(p.x, p.y, p.z);
    };
    // The next hunter to watch after `id`, in the hunt's order and round again; 0 when there is none.
    const nextStanding = (id) => {
      let from = -1;
      for (let i = 0; i < C.MAX_PLAYERS; i++) if (sim.players[i].on && sim.players[i].id === id) from = i;
      for (let n = 1; n <= C.MAX_PLAYERS; n++) {
        const q = sim.players[(from + n + C.MAX_PLAYERS) % C.MAX_PLAYERS];
        if (q.on && watchable(q.id)) return q.id;
      }
      return 0;
    };
    // Eases the view toward standing at (ex, ey, ez) looking at (lx, ly, lz).
    const ease3 = (ex, ey, ez, lx, ly, lz, k) => {
      const p = camera.position, tg = camera.target;
      p.x += (ex - p.x) * k; p.y += (ey - p.y) * k; p.z += (ez - p.z) * k;
      tg.x += (lx - tg.x) * k; tg.y += (ly - tg.y) * k; tg.z += (lz - tg.z) * k;
    };
    const watch = (slot, dt) => {
      const k = 1 - Math.exp(-GRAVE_PAN * dt);
      if (!watchable(specId)) { specId = nextStanding(specId); downYaw = 0; }
      const rec = specId ? net.remotes.get(specId) : null;
      if (rec) {
        // Behind them as their own view stands, the turn keys swinging it round them.
        const a = hub.heldAxes();
        downYaw += clamp(a.orbitYaw + a.yaw - a.x, -1, 1) * GRAVE_TURN * dt;
        const yaw = rec.yaw + Math.PI + downYaw, p = local(rec);
        ease3(p.x + Math.sin(yaw) * WATCH_BACK, p.y + WATCH_UP, p.z + Math.cos(yaw) * WATCH_BACK, p.x, p.y + WATCH_LOOK, p.z, k);
        return;
      }
      // Nobody to follow: still, before this player's own grave.
      const o = slot * 3, yaw = graveNodes[slot].rotation.y;
      ease3(graveAt[o] + Math.sin(yaw) * GRAVE_VIEW_BACK, graveAt[o + 1] + GRAVE_VIEW_UP, graveAt[o + 2] + Math.cos(yaw) * GRAVE_VIEW_BACK,
        graveAt[o], graveAt[o + 1] + MODELS.GRAVE_TOP * 0.8, graveAt[o + 2], k);
    };

    // ---------- the elixirs ----------
    // Each untaken one glows on its totem's front while a round is fought, bobbing; one taken bursts into embers where
    // it hung, and a player brought back stands up in a burst of its light.
    const drawElixirs = (now) => {
      const on = S.state === ST.ACTIVE || S.state === ST.BOSS, spots = hub.elixirSpots, gone = S.elixirsTaken & ~elixirsShown;
      for (let i = 0; i < elixirNodes.length; i++) {
        const at = spots[i];
        if (gone & (1 << i) && at) { fx.burst(at.x, at.y, at.z, 16, EMBERS, 2.2); audio.play("elixir"); }
        if (!on || !at || S.elixirsTaken & (1 << i)) { elixirNodes[i].visible = elixirGlows[i].visible = false; continue; }
        const bob = Math.sin(now / 520 + i * 1.9) * 0.06, pulse = 0.75 + 0.25 * Math.sin(now / 260 + i);
        sprite(elixirGlows[i], MODELS.glowDisc(ELIXIR_GLOW), at.x, at.y + bob - 0.45, at.z, 1.1 * pulse, 1.1 * pulse, 0.55 * pulse, false);
        sprite(elixirNodes[i], MODELS.elixir(), at.x, at.y + bob - 0.25, at.z, 0.5, 0.5, 1, false);
      }
      elixirsShown = S.elixirsTaken;
      if (S.reviveAt && S.reviveAt !== reviveShown) {
        reviveShown = S.reviveAt;
        const at = playerAt(S.reviveOf);
        audio.play("revived");
        reviveGlowFor = S.reviveOf; reviveGlowAt = now;
        if (S.reviveOf === SIM.REVIVE_BOT) bot.dropAt = huntTime() + REVIVE_GLOW_MS;
        if (at) fx.sayAt(at.x, at.y + 2.2, at.z, "I'm back!", 2);
      }
      drawReviveGlow(now);
    };
    const REVIVE_GLOW_MS = 3000;
    const drawReviveGlow = (now) => {
      const k = clamp(1 - (now - reviveGlowAt) / REVIVE_GLOW_MS, 0, 1);
      if (k <= 0 || !standing(reviveGlowFor)) { reviveAura.visible = reviveHalo.visible = revivePulse.visible = false; return; }
      // Full for its first two thirds, fading over the last.
      const fade = Math.min(1, k * 3), pulse = 0.75 + 0.25 * Math.sin(now / 160), size = GLOW_SIZE * STANDS.h * 1.15 * pulse;
      const ring = (now / RING_MS) % 1, ringR = 0.5 * (1.2 + 2.6 * ring), ground = STANDS.y;
      sprite(reviveAura, MODELS.glowDisc(ELIXIR_GLOW), STANDS.x, ground + STANDS.h * 0.5, STANDS.z, size, size, 0.95 * fade, false);
      sprite(reviveHalo, MODELS.glowDisc(ELIXIR_GLOW), STANDS.x, ground + 0.03, STANDS.z, 3.4 * pulse, 3.4 * pulse, 0.6 * fade, true);
      sprite(revivePulse, MODELS.ringOf(ELIXIR_GLOW), STANDS.x, ground + 0.04, STANDS.z, ringR * 2 / 0.9, ringR * 2 / 0.9, 0.75 * (1 - ring) * fade, true);
    };

    // ---------- the minimap ----------
    // An FPS radar, bottom left, turning with the view so where the camera looks is always up, centred on the visitor's
    // Ooga (the camera's target when there is none, or under a grave): the island from above (painted once from the
    // terrain), the game's wall, the pile, the untaken elixirs, a cone for the field of view, the other players (blue;
    // grey while down), the ghosts (red, bigger for a general or wraith), the gorillas (green), the skeletons (bone) and
    // the boss, with N E S W round the rim. Nothing it draws a frame allocates.
    const MAP = { range: 26, half: 30, size: 192 };
    const MAP_INK = { spider: "#c8ff2e", hourglass: "#f7931a", ring: "rgba(255,138,31,0.55)", pile: "#ffd23f", elixir: "#ff8a1f", player: "#4fa3ff", down: "#8a8f99", ghost: "#ff453a",
      gorilla: "#3dff66", bones: "#f8f6f0", boss: "#ff2a1f", me: "#ffffff", edge: "rgba(0,0,0,0.75)", letter: "#f3e9d2", north: "#ff8a1f" };
    const MAP_KIND = [MAP_INK.gorilla, MAP_INK.bones, MAP_INK.spider, MAP_INK.hourglass];
    // The compass points: a letter and its way on the island (north is -z, the bearing's zero; east +x).
    const COMPASS = [["N", 0, -1], ["E", 1, 0], ["S", 0, 1], ["W", -1, 0]];
    let mapTerrain = null, mapCone = null, mapConeFor = 0;
    // The island from above, once: open sky dark, the meadow a dark moss, paths a pale earth, rock lighter as it rises.
    const terrainPicture = () => {
      const n = MAP.size, canvas = document.createElement("canvas");
      canvas.width = canvas.height = n;
      const g = canvas.getContext("2d"), img = g.createImageData(n, n), d = img.data;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = -MAP.half + (i + 0.5) / n * MAP.half * 2, z = -MAP.half + (j + 0.5) / n * MAP.half * 2, o = (j * n + i) * 4;
        if (!island.onLand(x, z)) { d[o + 3] = 0; continue; }
        const h = island.surfaceAt(x, z), k = clamp(h / 8, 0, 1);
        if (island.isPath(x, z)) { d[o] = 104; d[o + 1] = 96; d[o + 2] = 80; }
        else if (h < 0.3) { d[o] = 46; d[o + 1] = 60; d[o + 2] = 48; }
        else { d[o] = 72 + 90 * k; d[o + 1] = 74 + 88 * k; d[o + 2] = 76 + 84 * k; }
        d[o + 3] = 235;
      }
      g.putImageData(img, 0, 0);
      return canvas;
    };
    // Where (x, z) falls on the map: MAP_AT.x, MAP_AT.y in its pixels.
    const MAP_AT = { x: 0, y: 0 };
    let mapCx = 0, mapCz = 0, mapSin = 0, mapCos = 1, mapScale = 1, mapMid = 0;
    const mapAt = (x, z) => {
      const dx = x - mapCx, dz = z - mapCz;
      MAP_AT.x = mapMid + (-dx * mapCos + dz * mapSin) * mapScale;
      MAP_AT.y = mapMid - (dx * mapSin + dz * mapCos) * mapScale;
      return MAP_AT;
    };
    const dot = (g, x, z, r, ink) => {
      const p = mapAt(x, z), far = Math.hypot(p.x - mapMid, p.y - mapMid);
      if (far > mapMid - 2) return;
      g.beginPath();
      g.arc(p.x, p.y, r, 0, TAU);
      g.fillStyle = ink;
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = MAP_INK.edge;
      g.stroke();
    };
    const drawMinimap = (t) => {
      const map = hud.map, canvas = map.canvas;
      if (canvas.hidden || !canvas.width) return;
      if (!mapTerrain) mapTerrain = terrainPicture();
      const g = canvas.getContext("2d"), w = canvas.width, k = w / 180;
      const cave = crew.player, mine = cave && cave.root.visible;
      const at = mine ? local(cave.root.position) : camera.target;
      mapCx = at.x; mapCz = at.z;
      const yaw = Math.atan2(camera.target.x - camera.position.x, camera.target.z - camera.position.z);
      mapSin = Math.sin(yaw); mapCos = Math.cos(yaw); mapMid = w / 2; mapScale = mapMid / MAP.range;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, w, w);
      g.save();
      g.beginPath();
      g.arc(mapMid, mapMid, mapMid, 0, TAU);
      g.clip();
      // The island, the wall and the pile in the world's own frame, turned and scaled onto the map.
      const a = -mapCos * mapScale, b = -mapSin * mapScale, c = mapSin * mapScale, d = -mapCos * mapScale;
      g.setTransform(a, b, c, d, mapMid - (a * mapCx + c * mapCz), mapMid - (b * mapCx + d * mapCz));
      g.globalAlpha = 0.9;
      g.drawImage(mapTerrain, -MAP.half, -MAP.half, MAP.half * 2, MAP.half * 2);
      g.globalAlpha = 1;
      g.beginPath();
      g.arc(0, 0, hub.ringRadius, 0, TAU);
      g.lineWidth = 2 / mapScale;
      g.strokeStyle = MAP_INK.ring;
      g.stroke();
      g.setTransform(1, 0, 0, 1, 0, 0);
      // The field of view: a cone up from the middle, as wide as the camera sees, fading out.
      const aspect = renderer.size.height ? renderer.size.width / renderer.size.height : 1, half = Math.atan(Math.tan(camera.fov / 2) * aspect);
      if (!mapCone || mapConeFor !== w) {
        mapCone = g.createRadialGradient(mapMid, mapMid, 0, mapMid, mapMid, mapMid);
        mapCone.addColorStop(0, "rgba(255,255,255,0.42)"); mapCone.addColorStop(1, "rgba(255,255,255,0)");
        mapConeFor = w;
      }
      g.beginPath();
      g.moveTo(mapMid, mapMid);
      g.arc(mapMid, mapMid, mapMid, -Math.PI / 2 - half, -Math.PI / 2 + half);
      g.closePath();
      g.fillStyle = mapCone;
      g.fill();
      dot(g, 0, 0, 3.5 * k, MAP_INK.pile);
      const fighting = S.state === ST.ACTIVE || S.state === ST.BOSS;
      if (fighting) for (let i = 0; i < hub.elixirSpots.length && i < C.ELIXIR.max; i++) if (!(S.elixirsTaken & (1 << i))) dot(g, hub.elixirSpots[i].x, hub.elixirSpots[i].z, 3 * k, MAP_INK.elixir);
      for (let i = 0; i < C.MAX_GHOSTS; i++) {
        const q = sim.ghosts[i];
        if (q.on && !q.dying && ghostNodes[i].visible) dot(g, view[i * 4], view[i * 4 + 2], (q.tier === SIM.TIER.PLAIN ? 2.6 : 3.6) * k, MAP_INK.ghost);
      }
      for (let i = 0; i < B.max; i++) {
        const q = sim.brutes[i];
        if (q.on && !q.dying && q.phase >= BP.FALL) dot(g, q.x, q.z, (q.kind === 1 ? 3 : 4.2) * k, MAP_KIND[q.kind]);
      }
      for (const l of sim.lings) {
        if (l.on && !l.dying) dot(g, l.x, l.z, 2 * k, MAP_INK.spider);
      }
      if (S.bossOn && !S.bossDyingAt && bossOut(t) > 0) dot(g, S.bossX, S.bossZ, 6 * k, MAP_INK.boss);
      const me = myId();
      for (const q of sim.players) {
        if (!q.on || q.id === me) continue;
        const at = playerAt(q.id);
        if (at) dot(g, at.x, at.z, 3.4 * k, t < q.frozenUntil ? MAP_INK.down : MAP_INK.player);
      }
      // The visitor: an arrow at the middle, pointing the way they look.
      g.beginPath();
      g.moveTo(mapMid, mapMid - 7 * k); g.lineTo(mapMid + 5 * k, mapMid + 5 * k); g.lineTo(mapMid, mapMid + 2.5 * k); g.lineTo(mapMid - 5 * k, mapMid + 5 * k);
      g.closePath();
      g.fillStyle = MAP_INK.me;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = MAP_INK.edge;
      g.stroke();
      // The compass round the rim.
      g.font = map.font;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const rim = mapMid - 9 * k;
      for (let i = 0; i < COMPASS.length; i++) {
        const point = COMPASS[i], ex = point[1], ez = point[2], px = -ex * mapCos + ez * mapSin, py = -(ex * mapSin + ez * mapCos);
        g.fillStyle = i ? MAP_INK.letter : MAP_INK.north;
        g.fillText(point[0], mapMid + px * rim, mapMid + py * rim);
      }
      g.restore();
    };

    // ---------- the storm ----------
    let nextStrike = 0, boltT = -1, boltX = 0, boltY = 0, boltZ = 0, boltVariant = 0, flash = 0;
    // A strike's flash strobes twice and decays, as the island's own weather does.
    const flashAt = (s) => s < 0.08 ? 1 : s < 0.14 ? 0.25 : s < 0.22 ? 0.85 : 0.85 * Math.exp(-(s - 0.22) / 0.18);
    const strike = () => {
      const a = Math.random() * TAU, r = 24 + Math.random() * 5;
      boltX = Math.sin(a) * r; boltZ = -Math.cos(a) * r;
      const ground = island.surfaceAt(boltX, boltZ);
      boltY = ground > -100 ? ground : 0;
      boltT = 0;
      boltVariant = Math.random() * 4 | 0;
      const away = Math.hypot(boltX - camera.position.x, boltY - camera.position.y, boltZ - camera.position.z);
      audio.play("thunder", Math.min(2, 0.15 + away / 90));
      fx.burst(boltX, boltY + 0.3, boltZ, 8, EMBERS, 3);
    };
    const drawStorm = (dt, now) => {
      const storming = S.state >= ST.NIGHT && S.state <= ST.DEFEAT && nightK > 0.5 && !S.paused;
      if (!storming) nextStrike = 0;
      else if (!nextStrike) nextStrike = now + STRIKE_GAP_MS * 0.5 + Math.random() * STRIKE_SPREAD_MS;
      else if (now >= nextStrike) { strike(); nextStrike = now + STRIKE_GAP_MS + Math.random() * STRIKE_SPREAD_MS; }
      if (boltT < 0) { flash = 0; boltNode.visible = boltGlow.visible = false; return; }
      boltT += dt;
      flash = flashAt(boltT);
      if (boltT > 1.2) { boltT = -1; flash = 0; boltNode.visible = boltGlow.visible = false; return; }
      const shown = boltT < 0.3 ? flash : 0;
      sprite(boltNode, MODELS.bolt(boltVariant), boltX, boltY, boltZ, BOLT_W, BOLT_H, shown, false);
      sprite(boltGlow, MODELS.glowDisc([170, 205, 255]), boltX, boltY + 0.05, boltZ, 7, 7, 0.8 * flash, true);
    };
    // ---------- the lightning drop's bolts ----------
    // Each struck enemy's bolt out of the sky as its turn comes: a white flash over it, its crack (no more than one a
    // ninety milliseconds, however many fall together), sparks and the sky lit.
    let strikeFlash = 0, strikeSoundAt = -1e9;
    const strikeOne = (k, at, x, y, z, t, now) => {
      const node = strikeNodes[k], glow = strikeGlows[k], ms = at > 0 ? t - at : -1;
      if (ms < 0 || ms > STRIKE_MS) { node.visible = glow.visible = false; return; }
      if (strikeHeard[k] !== at) {
        strikeHeard[k] = at;
        if (now - strikeSoundAt > 90) { strikeSoundAt = now; audio.play("strike"); }
        strikeFlash = Math.max(strikeFlash, 0.8);
        fx.burst(x, y + 0.4, z, 8, ZAPS, 3.5);
      }
      const o = flashAt(ms / 1000);
      sprite(node, MODELS.bolt(k % 4), x, y, z, STRIKE_W, STRIKE_H, o, false);
      sprite(glow, MODELS.glowDisc([170, 205, 255]), x, y + 0.6, z, 3.5, 3.5, 0.9 * o, false);
    };
    const drawStrikes = (dt, t, now) => {
      strikeFlash = Math.max(0, strikeFlash - dt * 3);
      for (let i = 0; i < C.MAX_GHOSTS; i++) {
        const g = sim.ghosts[i];
        strikeOne(i, g.on ? g.struckAt : 0, view[i * 4], view[i * 4 + 3], view[i * 4 + 2], t, now);
      }
      for (let i = 0; i < C.BRUTE.max; i++) {
        const b = sim.brutes[i], p = bodyOf(i, b).position;
        strikeOne(C.MAX_GHOSTS + i, b.on ? b.struckAt : 0, p.x, p.y, p.z, t, now);
      }
      strikeOne(STRIKES - 1, S.bossOn ? S.bossStruckAt : 0, S.bossX, BOSS_Y, S.bossZ, t, now);
    };
    const drawRing = (dt) => {
      if (ringT < 0) { ring.visible = false; return; }
      ringT += dt;
      const k = ringT / 0.5;
      if (k >= 1) { ringT = -1; ring.visible = false; return; }
      ring.visible = true;
      ring.position.x = ringX; ring.position.y = island.surfaceAt(ringX, ringZ) + 0.3; ring.position.z = ringZ;
      ring.scale.x = ring.scale.z = 1 + 22 * k; ring.scale.y = 1;
      ring.smokeOpacity = 1 - k;
    };

    // ---------- the frame ----------
    // What to paint ahead: every ghost's views (mirrored sides too) plain and flashed, the herald's, and the drops.
    const WARM = [];
    for (const tier of [TIERS.plain, TIERS.general, TIERS.wraith, TIERS.boss, TIERS.herald]) {
      const general = tier === TIERS.general || tier === TIERS.wraith, views = general ? 5 : 3;
      for (let view = 0; view < views; view++) for (const mirror of view === 2 ? [false, true] : [false]) {
        for (const mode of tier === TIERS.herald ? [MODELS.MODE.normal] : [MODELS.MODE.normal, MODELS.MODE.flash]) WARM.push([tier, view, mirror, mode]);
      }
    }
    for (let kind = 0; kind < MODELS.DROPS.length; kind++) if (!MODELS.DROPS[kind].tess && !MODELS.DROPS[kind].lightning) WARM.push([-1, kind]);
    let warm = 0;
    const update = (dt) => {
      if (groundView) groundView.pull();
      const now = clock(), role = npcSync.role;
      PILE.r = hub.pileRadius() + 0.9;
      if (role !== "follow") {
        lag = 0;
        if (S.state !== ST.IDLE) gatherPlayers();
        sim.advance(now);
        if (startAskedAt) startAskedAt = 0;
      } else {
        smooth(now);
        localHere = false;
        const cave = crew.player;
        // This page's player where the server presents it from: standing in the arena (its own ground), every frame a
        // pose might be due (ghost-sync.js sends at most ten a second, one a second while still).
        if (cave && !hub.gorillaActive() && inZone(hub.zoneOf(cave))) {
          const p = local(cave.root.position), feet = p.y - cave.baseY;
          localHere = S.state !== ST.IDLE && inArena(p.x, feet, p.z);
          sync.pose(p.x, feet, p.z, cave.root.rotation.y, cave.bodyHeight, performance.now());
        }
        // Just turned follower (a page come back to the arena): the server's frames get a fair wait.
        if (role !== lastRole) heardAt = now;
        if (S.state !== ST.IDLE && now - heardAt > LOST_HOST_MS) { sim.clear(); motionPast.clear(); hub.hud.toast("The ghosts drift away"); }
        if (startAskedAt && S.state === ST.IDLE && now - startAskedAt > START_WAIT_MS) { startAskedAt = 0; hub.hud.toast("The ghost slips away"); }
        else if (startAskedAt && S.state !== ST.IDLE) startAskedAt = 0;
      }
      lastRole = role;
      // How much of the hunt's music and sound this page hears (`hub.hearing`, #422): all of it in the arena, a hallway
      // spectator's share by where they stand, set before this frame's cues so every one of them plays at it.
      const heard = hub.hearing ? hub.hearing() : 1;
      audio.level(heard);
      audio.hush(catchUp);
      const t = huntTime();
      if (S.state !== prevState) { onState(S.state, prevState, t); prevState = S.state; }
      spectate(waiting());
      nightK = nightOf(t);
      drawBlight(now);
      // The playlist runs from the herald's launch to the victory banner, wherever the hunt is heard; the mini player
      // shows it meanwhile.
      const musicTime = (S.state >= ST.LAP && S.state <= ST.BOSS || S.state === ST.VICTORY) && heard > 0;
      audio.music(musicTime);
      hud.player(musicTime ? audio.nowPlaying : null, audio.musicOn, audio.tracks > 1);
      jolt = Math.max(0, jolt - dt * 2.2);
      landShake = Math.max(0, landShake - dt);
      // The landing shake holds for its second, easing off over the last quarter of one.
      quake = Math.max(quakeOf(t), jolt, LAND_SHAKE * Math.min(1, landShake / 0.25));
      // Hallway pages follow the hunt too, but keep their ordinary weapon and ammunition policy.
      if (localHere && S.state >= ST.LAP && S.state <= ST.DEFEAT) armHunter(crew.player);
      dim += clamp((S.bossOn && S.state === ST.BOSS ? 1 : 0) - dim, -dt / 1.5, dt / 1.5);
      hush += clamp((bannerUp && S.state !== ST.IDLE ? 1 : 0) - hush, -dt / BANNER_OUT_S, dt / BANNER_IN_S);
      drawHerald(dt, t, now);
      if (S.state !== ST.IDLE || sim.alive()) {
        cueDrops(t);
        drawGhosts(dt, t, now);
        drawBoss(dt, t, now);
        drawOrbs(now);
        drawDrops(t, now);
        if (!boltOn) boltDrop.visible = false;
        drawStrikes(dt, t, now);
        drawPowers(t);
        drawBeams(dt, t, now);
        drawGraves(dt, t);
        drawElixirs(now);
        drawBubbles(t, now);
        drawBrutes(dt, t, now);
        drawLings(dt, t);
        drawMonkeys(now);
        drawGlows(t);
        drawRocks();
        drawStorm(dt, now);
        followMe(dt, t);
      } else {
        for (const n of ghostNodes) n.visible = false;
        bossNode.visible = false;
        for (const list of [dropNodes, auras, halos, pulses, dropBeams, streaks, scorches, mists, powerColumns, powerFlashes, powerRings, orbNodes, arriveBeams, arriveGlows, landFlashes, landRings, dropColumns, bubbles, strikeNodes, strikeGlows, monkeyNodes, rockNodes, graveNodes, playerGlows, elixirNodes, elixirGlows]) for (const n of list) n.visible = false;
        reviveAura.visible = reviveHalo.visible = revivePulse.visible = false;
        rockAt.fill(-1); graveFor.fill(0); giftAt.fill(-1e9);
        letGo();
        boltDrop.visible = false; strikeFlash = 0;
        for (const rig of rigs) rig.root.visible = false;
        for (const k of skels) k.root.visible = false;
        for (const k of spiders) { k.root.visible = false; k.planted = false; }
        for (const list of [venoms, puddles, venomRings, lingNodes, glassRings, glassBeams, spiderDollars, lingDollars, lingBeams, lingGlows]) for (const n of list) n.visible = false;
        for (const k of glasses) k.root.visible = false;
        hud.halving(false);
        for (const o of lingOwners) o.active = false;
        lingShown.fill(0); puddleAt.fill(-1e9);
        boltNode.visible = boltGlow.visible = false;
        flash = 0;
        for (const n of beams) n.visible = false;
        for (const n of souls) n.visible = false;
        hud.soul(false);
        // Idle: paint the hunt's sprites one a frame, so the first round has nothing left to paint.
        if (warm < WARM.length) {
          const w = WARM[warm], geo = w[0] < 0 ? MODELS.drop(w[1]) : MODELS.ghost(w[0], w[1], w[2], w[3]);
          if (geo) { keep(geo); warm++; }
        }
      }
      hearHurts();
      drawRing(dt);
      drawHud(t);
      drawMinimap(t);
      if (catchUp) { catchUp = false; audio.hush(false); }
      audio.update();
    };

    // ---------- the hub's hooks ----------
    const BAR = { x: 0, y: 0 };
    // The visitor's own health while a round is in play (a round, or the boss's fight): a cell a hit point on a little
    // plank sign held over their Ooga's head in the lobby card's wood, green, red at two or fewer, filling back a cell
    // at a time in an orange glow as a round starts. None for anyone not hunting with an Ooga, nor while down. An
    // elixir carried bobs beside it (a revive under way shows as a ring over the grave, `drawReviveRings`). In first
    // person, or with the head off screen, the same sign stays just below the crosshair.
    const HEALTH = { cell: 13, cellH: 7, gap: 3, pad: 5, lift: 0.45, glowMs: 1800, stepMs: 200 };
    const WOOD = { edge: "#4a3319", plank: "#a9773f", wood: "#8a6236", nail: "#3a2a18", empty: "rgba(0,0,0,0.5)", on: "#3ce65a", low: "#ff453a", glow: "#ff8a1f" };
    const drawHealth = (ctx2d, project) => {
      if (S.state !== ST.ACTIVE && S.state !== ST.BOSS) return;
      const me = sim.playerById(myId()), t = huntTime();
      if (me && t < me.frozenUntil) return;
      if (!me || !crew.player || waiting() || hub.gorillaActive() || !localHere || !standing(me.id)) return;
      const n = C.PLAYER_SEGMENTS, w = n * HEALTH.cell + (n - 1) * HEALTH.gap + HEALTH.pad * 2, h = HEALTH.cellH + HEALTH.pad * 2;
      const img = me.elixir ? MODELS.picture("elixir") : null, ih = h + 16, iw = img ? ih * img.naturalWidth / img.naturalHeight : 0;
      const p = crew.player.parts.head.cameraHidden ? null : project(STANDS.x, STANDS.y + STANDS.h + HEALTH.lift, STANDS.z);
      const size = renderer.size, extra = img ? iw + 5 : 0, vertical = img ? 10 : 0;
      const inView = p && p.x - w / 2 >= 12 && p.x + w / 2 + extra <= size.width - 12
        && p.y - h - vertical >= 12 && p.y + vertical <= size.height - 12;
      const x = Math.round((inView ? p.x : size.width / 2) - w / 2), y = Math.round(inView ? p.y - h : size.height / 2 + 48), half = Math.round(h / 2);
      const since = S.healAt ? t - S.healAt : Infinity, glow = clamp(1 - since / HEALTH.glowMs, 0, 1);
      if (glow > 0) {
        ctx2d.globalAlpha = glow;
        ctx2d.shadowColor = WOOD.glow;
        ctx2d.shadowBlur = 18 * glow;
        ctx2d.fillStyle = WOOD.glow;
        ctx2d.fillRect(x - 2, y - 2, w + 4, h + 4);
        ctx2d.shadowBlur = 0;
        ctx2d.globalAlpha = 1;
      }
      // The sign: an edge, two planks with a seam between, a nail in each corner.
      ctx2d.fillStyle = WOOD.edge;
      ctx2d.fillRect(x, y, w, h);
      ctx2d.fillStyle = WOOD.plank;
      ctx2d.fillRect(x + 2, y + 2, w - 4, half - 2);
      ctx2d.fillStyle = WOOD.wood;
      ctx2d.fillRect(x + 2, y + half + 1, w - 4, h - half - 3);
      ctx2d.fillStyle = WOOD.nail;
      ctx2d.fillRect(x + 3, y + 3, 2, 2); ctx2d.fillRect(x + w - 5, y + 3, 2, 2);
      ctx2d.fillRect(x + 3, y + h - 5, 2, 2); ctx2d.fillRect(x + w - 5, y + h - 5, 2, 2);
      const lit = me.seg <= 2 ? WOOD.low : WOOD.on;
      for (let i = 0; i < n; i++) {
        const on = i < me.seg && (glow <= 0 || since >= i * HEALTH.stepMs);
        ctx2d.fillStyle = on ? lit : WOOD.empty;
        ctx2d.fillRect(x + HEALTH.pad + i * (HEALTH.cell + HEALTH.gap), y + HEALTH.pad, HEALTH.cell, HEALTH.cellH);
      }
      if (img) {
        ctx2d.shadowColor = WOOD.glow;
        ctx2d.shadowBlur = 10;
        ctx2d.drawImage(img, x + w + 5, Math.round(y + h / 2 - ih / 2 + Math.sin(t / 300) * 2), iw, ih);
        ctx2d.shadowBlur = 0;
      }
    };
    // A revive under way, for everyone: over the grave of the one being brought back, a dark disc and an orange ring
    // filling clockwise from the top over ELIXIR.reviveMs, the whole seconds left in its middle.
    const COUNTDOWN = ["1", "2", "3", "4", "5", "6", "7", "8", "9"], RING_R = 18, RING_FONT = "700 15px sans-serif";
    const drawReviveRings = (ctx2d, project, t) => {
      for (const q of sim.players) {
        if (!q.on || !q.elixir || !q.reviveTarget) continue;
        let slot = -1;
        for (let i = 0; i < MAX_GRAVES; i++) if (graveFor[i] === q.reviveTarget) slot = i;
        if (slot < 0) continue;
        const o = slot * 3, p = project(graveAt[o], graveAt[o + 1] + MODELS.GRAVE_TOP + 0.75, graveAt[o + 2]);
        if (!p) continue;
        const k = clamp((t - q.reviveSince) / C.ELIXIR.reviveMs, 0, 1), x = Math.round(p.x), y = Math.round(p.y);
        const left = clamp(Math.ceil(C.ELIXIR.reviveMs * (1 - k) / 1000), 1, COUNTDOWN.length);
        ctx2d.save();
        ctx2d.beginPath();
        ctx2d.arc(x, y, RING_R + 5, 0, TAU);
        ctx2d.fillStyle = "rgba(20,12,4,0.72)";
        ctx2d.fill();
        ctx2d.lineWidth = 5;
        ctx2d.beginPath();
        ctx2d.arc(x, y, RING_R, 0, TAU);
        ctx2d.strokeStyle = "rgba(255,138,31,0.25)";
        ctx2d.stroke();
        if (k > 0) {
          ctx2d.lineCap = "round";
          ctx2d.shadowColor = WOOD.glow;
          ctx2d.shadowBlur = 10;
          ctx2d.beginPath();
          ctx2d.arc(x, y, RING_R, -Math.PI / 2, -Math.PI / 2 + TAU * k);
          ctx2d.strokeStyle = WOOD.glow;
          ctx2d.stroke();
          ctx2d.shadowBlur = 0;
        }
        ctx2d.font = RING_FONT;
        ctx2d.textAlign = "center";
        ctx2d.textBaseline = "middle";
        ctx2d.fillStyle = "#ffd9a8";
        ctx2d.fillText(COUNTDOWN[left - 1], x, y + 1);
        ctx2d.restore();
      }
    };
    // The overlay's projection from the hunt's ground (`origin`).
    let sceneProject = null;
    const groundProject = (x, y, z) => sceneProject(x + O.x, y + O.y, z + O.z);
    const drawOverlay = (ctx2d, scene) => {
      if (S.state === ST.IDLE) return;
      sceneProject = scene;
      const project = hub.origin ? groundProject : scene;
      drawHealth(ctx2d, project);
      drawReviveRings(ctx2d, project, huntTime());
      for (let i = 0; i < C.MAX_GHOSTS; i++) {
        const g = sim.ghosts[i];
        const full = SIM.hpOf(C.HP[g.tier], S.round);
        if (!g.on || g.dying || g.hp >= full || !ghostNodes[i].visible) continue;
        const v = i * 4, p = project(view[v], view[v + 3] + HEIGHT[g.tier] + 0.15, view[v + 2]);
        if (!p) continue;
        BAR.x = p.x; BAR.y = p.y;
        const w = g.tier !== SIM.TIER.PLAIN ? 48 : 30, frac = g.hp / full;
        ctx2d.globalAlpha = 0.85;
        ctx2d.fillStyle = "rgba(0,0,0,0.55)";
        ctx2d.fillRect(BAR.x - w / 2 - 1, BAR.y - 4, w + 2, 6);
        ctx2d.fillStyle = "#ff453a";
        ctx2d.fillRect(BAR.x - w / 2, BAR.y - 3, w * frac, 4);
        ctx2d.globalAlpha = 1;
      }
      for (let i = 0; i < B.max; i++) {
        const b = sim.brutes[i], root = bodyOf(i, b), max = fullHp(b);
        if (!b.on || b.dying || b.hp >= max || !root.visible) continue;
        const r = root.position, p = project(r.x, r.y + heightOf(b) + 0.3, r.z);
        if (!p) continue;
        const w = b.kind === 1 ? 30 : 48, frac = b.hp / max;
        ctx2d.globalAlpha = 0.85;
        ctx2d.fillStyle = "rgba(0,0,0,0.55)";
        ctx2d.fillRect(p.x - w / 2 - 1, p.y - 4, w + 2, 6);
        ctx2d.fillStyle = "#ff453a";
        ctx2d.fillRect(p.x - w / 2, p.y - 3, w * frac, 4);
        ctx2d.globalAlpha = 1;
      }
    };
    /**
     * A weapon landed on the herald, a ghost or the boss (the hub's weaponImpact); `shot` when a round did it. A round's
     * damage was settled as it was fired (`fire`): its meeting an enemy here only stops the round. A bash with the gun's
     * butt lands here, and a following page sends it to the server, which finds what it met.
     */
    const hit = (source, h, power, byPlayer, shot = false) => {
      const o = h.owner;
      if (!byPlayer) return;
      // Only a shot wakes the herald; the rest of a burst must not ready the visitor in the lobby it just opened.
      if (o.role === "herald") { if (shot && S.state === ST.IDLE) tapHerald(); return; }
      if (shot || !fighting()) return;
      const at = local(h), id = hitAs(o.role, o.slot, at.x, at.y, at.z, SIM.HIT.bash.damage);
      if (id >= 0 && npcSync.role === "follow") sync.bash(huntTime(), id);
    };
    /**
     * `damage` to the ghost or gorilla in `slot`, or the boss, landing at (x, y, z), for this page's player: its number,
     * sound and flash here, and on a page alone its damage (a following page's comes from the server). Its id, -1 when it
     * is gone or going.
     */
    const hitAs = (role, slot, x, y, z, damage) => {
      let id;
      if (role === "boss") id = 0;
      else if (role === "ling") {
        const l = sim.lings[slot];
        if (!l.on || l.dying) return -1;
        id = l.id;
      } else if (role === "brute") {
        const b = sim.brutes[slot];
        if (!b.on || b.dying) return -1;
        id = b.id;
      } else {
        const g = sim.ghosts[slot];
        if (!g.on || g.dying) return -1;
        id = g.id;
        flashUntil[slot] = huntTime() + 80;
      }
      fx.damageNumber(x, y + 0.25, z, damage);
      audio.play("hit");
      if (npcSync.role === "follow") predicted++;
      else sim.hitBy(id, damage, myId());
      return id;
    };
    // Debug (Shift+9): straight to a won hunt's end with this page's player and three stand-ins from the roster (Oogas
    // other than the visitor's own), with mock points and enemies, a hunt opened first if none is under way.
    const MOCK_SCORES = [{ id: -101, kills: 212, foes: 168 }, { id: -102, kills: 147, foes: 121 }, { id: -103, kills: 96, foes: 80 }];
    const mockResults = (me) => {
      if (S.state === ST.IDLE) sim.start(clock(), me, 1);
      MOCK.clear();
      let k = 0;
      const own = crew.player ? crew.player.traits.name : net.ownCharacter()?.handle;
      for (const cave of crew.list) {
        if (k >= MOCK_SCORES.length) break;
        if (cave.traits.name === own) continue;
        MOCK.set(MOCK_SCORES[k++].id, { name: BL.characters.displayOf(cave.traits.name), cave });
      }
      const rows = MOCK_SCORES.slice(0, k);
      if (!sim.debug.results(me, { kills: 180, foes: 140 }, rows)) hub.hud.toast("Debug · no results to show");
    };
    /** The lab's debug keys, with Shift, on a `debug=1` page during a hunt; true when one was used. */
    const key = (e) => {
      if (S.state === ST.GATHER && !declined && (e.key === "r" || e.key === "R") && !e.shiftKey && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) { readyUp(); return true; }
      // P holds the hunt still and lets it go on, for everyone in it (a follower asks the server, which takes it only
      // from a debug account); on a debug page only.
      if (hub.debug && (e.key === "p" || e.key === "P") && !e.shiftKey && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && S.state >= ST.LAP && S.state <= ST.BOSS) {
        if (npcSync.role === "follow") sync.pause();
        else togglePause();
        return true;
      }
      if (!hub.debug || !e.shiftKey || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return false;
      const what = DEBUG_KEYS[e.code];
      if (!what || S.state === ST.IDLE && what !== "results") return false;
      if (npcSync.role === "follow") { hub.hud.toast("Ghost debug keys work on a page hunting alone"); return true; }
      const me = myId();
      if (what === "results") { mockResults(me); return true; }
      if (what === "drop") {
        // 1–6 the lab's six, 7 the monkeys, 8 the lightning.
        const kind = e.code === "Digit7" ? SIM.MONKEY_DROP : e.code === "Digit8" ? SIM.LIGHTNING_DROP : Number(e.code.slice(5)) - 1;
        hub.hud.toast(sim.debug.drop(kind) ? `Debug · ${SIM.DROP[kind]} drop` : `Debug · no ${SIM.DROP[kind]} drop now`);
      } else if (what === "next") { sim.debug.next(); hub.hud.toast("Debug · next round"); }
      else if (what === "ghost" || what === "general" || what === "wraith") {
        const tier = what === "ghost" ? SIM.TIER.PLAIN : what === "general" ? SIM.TIER.GENERAL : SIM.TIER.WRAITH;
        hub.hud.toast(sim.debug.ghost(tier) ? `Debug · a ${what === "ghost" ? "ghost" : what}` : "Debug · ghosts come only while a round runs");
      } else if (what === "boss") { sim.jump(ST.BOSS); hub.hud.toast("Debug · the boss"); }
      else if (what === "nuke") { sim.debug.nuke(); hub.hud.toast("Debug · every ghost burns"); }
      else if (what === "unfreeze") { sim.debug.unfreeze(me); hub.hud.toast("Debug · thawed"); }
      else if (what === "kills") { sim.debug.kills(me, 10); hub.hud.toast("Debug · +10 kills"); }
      else if (what === "gorilla") hub.hud.toast(sim.debug.gorilla(me) ? "Debug · a gorilla" : "Debug · gorillas come only while a round runs");
      else if (what === "skeleton") hub.hud.toast(sim.debug.skeleton(me) ? "Debug · a skeleton" : "Debug · skeletons come only while a round runs");
      else if (what === "spider") hub.hud.toast(sim.debug.spider(me) ? "Debug · a spider" : "Debug · spiders come only while a round runs");
      else if (what === "hourglass") hub.hud.toast(sim.debug.hourglass() ? "Debug · an hourglass" : "Debug · hourglasses come only while a round runs");
      else if (what === "revive") {
        // An elixir, and a stand-in hunter down a step in front of the visitor's Ooga: stand still to watch the revive.
        const cave = crew.player;
        if (cave) {
          const p = local(cave.root.position), h = cave.root.rotation.y;
          bot.x = p.x + Math.sin(h) * 1.4; bot.y = p.y - cave.baseY; bot.z = p.z + Math.cos(h) * 1.4;
        }
        bot.on = !!cave && sim.debug.revive(me, bot.x, bot.z);
        bot.dropAt = 0;
        // Its grave wears another Ooga's head from the roster (any but the visitor's own).
        if (bot.on && !bot.head) for (const name of crew.cavemen.keys()) if (name !== cave.traits.name) { bot.head = name; break; }
        // Toasts stand down in GAME MODE, so the answer is said in the world.
        if (bot.on) fx.sayAt(bot.x, bot.y + 2, bot.z, "Debug · down here! Stand by me with the elixir", 3);
        else if (cave) hub.fx.sayAt(cave.root.position.x, cave.root.position.y + 2.2, cave.root.position.z, "Debug · revives only while a round runs", 2.5);
      }
      return true;
    };
    /** The visitor's own rifle fired, from `from` toward `to` (the hub's shot hook): its sound, the round and the monkeys' rocks. */
    const shot = (from, to) => {
      audio.play("shot");
      fire(inside(from, LOCAL), inside(to, LOCAL2));
    };
    const liveGeometry = (set) => {
      for (let i = 0; i < used.length; i++) set.add(used[i]);
      for (const rig of rigs) rig.liveGeometry(set);
    };
    const dispose = () => {
      sync.dispose();
      for (const node of targetNodes) hub.removeTarget(node);
      targetNodes.length = 0;
      for (const rig of rigs) rig.dispose();
      if (cardFigures.gorilla) cardFigures.gorilla.rig.dispose();
      if (cardRenderer) cardRenderer.dispose();
      hub.gameMode(false);
      letGo();
      disarmHunters();
      guide.lend(null);
      offShots();
      audio.dispose();
      hud.dispose();
      removeChild(root, group);
      for (const geo of used) geo.ghostWorn = false;
      used.length = 0;
    };

    // ---------- debug (`__ooga.halloween`) ----------
    const debug = {
      sim, spots, lapMs, herald, rigs,
      get state() { return Object.keys(ST).find((k) => ST[k] === S.state); },
      get round() { return S.round; },
      get role() { return npcSync.role; },
      get audio() { return audio; },
      start: () => { if (npcSync.role === "follow") sync.start(SKIP); else sim.start(clock(), myId(), SKIP); },
      /** A following page's rounds shown as landing here, and of those the server's motion has confirmed it took. */
      get shots() { return { predicted, confirmed, lag, past: motionPast.count }; },
      /** Straight to a state by name ("BOSS", "BREAK", ...), and a round for a countdown. */
      skip: (state, round) => sim.jump(ST[state], round),
      end: () => { if (S.state !== ST.IDLE) sim.jump(ST.DAWN); },
      /** Runs the hunt `seconds` on, frames of `dt`, without waiting for the clock. */
      simulate: (seconds, dt = 1 / 30) => {
        for (let t = 0; t < seconds; t += dt) { skew += dt * 1000; update(dt); }
      },
      tap: () => tapHerald()
    };

    return {
      start: () => { if (S.state === ST.IDLE) tapHerald(); }, quit, restore, motionIn,
      update, drawOverlay, hit, shot, key, down, get waiting() { return spectating; }, shotGeometry: () => { const tier = rifleTier(); return tier ? MODELS.laserBolt(tier - 1) : MODELS.rock(); }, lanternsWanted, lanterns, shade, shake, unshake, dispose, liveGeometry, debug,
      get hunting() { return !off(S.state); }, get launch() { return LAUNCH; },
      get inHunt() { return !off(S.state) && !quitting && !!sim.playerById(myId())?.inGame; },
      /** Whether room player `id` is one of this running hunt's hunters (a spectator never is). */
      isHunter: (id) => !off(S.state) && !!sim.playerById(id)?.inGame,
      get inMotion() { return S.state !== ST.IDLE || sim.alive() > 0; },
      stats: () => ({ ghosts: sim.alive() + sim.brutesAlive() })
    };
  };

  BL.halloween = { create };
})();
