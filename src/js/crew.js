// The cavemen from the roster: activity and presence, repository work trips, weapons and magazines, pile
// reloading, sleep, grounded cheers, strolls, possession, jetpack flight and pokes.
//
// A character with a `tint` pair wears its second colourway while the coin is up on the day
// (`chain.snapshot.priceUsd` against `priceOpenUsd`) and its first while it is down, on the old timer when
// there is no reading; a poke's toggle holds `TINT_HOLD` seconds before the price has its say again.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { math, models, contributors } = BL;
  const { clamp, lerp, damp, ease, randomInt } = math;
  const { createNode, addChild, removeChild, addTween } = BL.scene;
  // A cached accessor descriptor must not retain a departed controller scope.
  // The receiver owns its policy through a weak key, including player changes.
  const interactionPolicies = new WeakMap();
  const interactionProperty = { get() { return interactionPolicies.get(this)(); } };
  const interactionGetter = (object, name, read) => {
    interactionPolicies.set(object, read);
    Object.defineProperty(object, name, interactionProperty);
  };
  const EAT_RATE = 1 / 20;
  const CHEW_PERIOD = 3.2;
  const AMMO_MAX = 30, AMMO_PER_BANANA = 3, RELOAD_PERIOD = 1.2, BURST_ROUNDS = 3, BURST_STEP = 0.09, SHOT_PERIOD = 0.44;
  const RELOAD_LOW = -0.2, RELOAD_HIGH = -2.3;
  const AIM_LAP = SHOT_PERIOD * AMMO_MAX / BURST_ROUNDS;
  const FOCUSED_AUTO_HOLD = 0.12;
  // A push into the hammock (hub-hammock.js `bump`), k from 0 to 1 over PUSH_TIME: how far both arms are taken from whatever the walk
  // or stand pose has them doing to PUSH_REACH (just past level, as pushing someone on a swing). They ease out with the bed's own shove
  // (hub-hammock.js `LEAN_RISE`), follow it through a little further, and ease back, smooth at both ends so the pose never snaps.
  const PUSH_TIME = 0.55, PUSH_OUT = 0.25, PUSH_HOLD = 0.45, PUSH_REACH = -1.8, PUSH_FOLLOW = -0.12;
  const easeInOut = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const pushWeight = (k) => k < PUSH_OUT ? easeInOut(k / PUSH_OUT) : k < PUSH_HOLD ? 1 : 1 - easeInOut((k - PUSH_HOLD) / (1 - PUSH_HOLD));
  const pushReach = (k) => PUSH_REACH + PUSH_FOLLOW * Math.sin(Math.min(1, k / PUSH_HOLD) * Math.PI);
  const SHOT_POWER = 0.5, HEADSHOT_MULTIPLIER = 2.5;
  // A shot cut short at a gorilla still reaches this far past it on its last
  // step, so a body that bobbed or turned during the flight takes the hit.
  const SHOT_SURFACE_REACH = 0.5;
  const GUN_MUZZLE_Y = -0.01, GUN_MUZZLE_Z = 0.67;
  const GUN_SIGHT_DOWN = Math.atan2(0.09 - 0.08, 0.59 + 0.18);
  const GUN_SIGHT_DROP = 0.08 * Math.cos(GUN_SIGHT_DOWN) + 0.18 * Math.sin(GUN_SIGHT_DOWN);
  const MELEE_RECHARGE_DELAY = 0.1, MELEE_RECHARGE_TIME = 0.1, MELEE_HIT_POWER = 1.25;
  const MELEE_WIND = 0.08, MELEE_STRIKE = 0.03, MELEE_RECOVER = 0.112;
  const MELEE_RELEASE = MELEE_STRIKE + MELEE_RECOVER, MELEE_TIME = MELEE_WIND + MELEE_RELEASE;
  // A strike's length, nearly instant (two frames at 60 fps), a quick tap's and a cut's alike however charged. Let go,
  // a strike comes straight down at once from wherever the wind-up had got to, already moving, and gathers speed into
  // the bottom, where it stops dead (`strikeEase`), as a blow lands; the pose and a hit's stop alike, so a contact
  // stops it where it shows.
  const strikeTime = () => MELEE_STRIKE;
  /** The swing of step `step` of `cave`'s weapon as its own page swings it, for another page to play it on its body
   *  (scene-keep.js's other players): its kind (a chain's step), how long its strike lasts and its whole time. */
  const strikeOf = (cave, step, as) => {
    const kind = as || (cave.wandChain ? cave.chain[Math.max(0, Math.min(cave.chain.length - 1, step))] : cave.clubSwing);
    const strike = kind === "combo" ? COMBO[Math.max(0, Math.min(3, step))].strike : kind === "cast" ? CAST.strike : kind === "charge" ? CHARGE.time : MELEE_STRIKE;
    return { kind, strike, total: strike + MELEE_RECOVER };
  };
  const strikeEase = (t) => t * (0.6 + 0.4 * t);
  const MELEE_CHARGE_DELAY = 0.24, MELEE_CHARGE_TIME = 1;
  const MELEE_READY_HOLD = 0.5, MELEE_CARRY_BLEND = 0.25;
  const GUN_BASH_TIME = 0.28, GUN_BASH_IMPACT = 0.13, GUN_BASH_POWER = 1;
  const clearMeleeThrust = (cave) => {
    const w = cave.weapon, p = cave.parts.armR.position;
    p.x -= w.meleeOffsetX; p.y -= w.meleeOffsetY; p.z -= w.meleeOffsetZ;
    w.meleeOffsetX = w.meleeOffsetY = w.meleeOffsetZ = 0;
  };
  const clearGunBashThrust = (cave) => {
    const offset = cave.weapon.bashOffset;
    cave.parts.armR.position.z -= offset;
    cave.parts.armL.position.z -= offset;
    cave.weapon.bashOffset = 0;
  };
  // Carrying, swapping and bashing can bring both shoulders forward. Clear their combined travel before
  // the next pose, including a switch back to the primary weapon.
  const advanceShoulders = (cave, dz) => {
    cave.parts.armR.position.z += dz;
    cave.parts.armL.position.z += dz;
    cave.weapon.bashOffset += dz;
  };
  const AXE_STICK_DELAY = 1, AXE_STICK_BLEND = 0.3, AXE_STICK_ARM = -1.5;
  // The modelled look: a modelled body (models' `modelled`) holds its axe square to its forearm, so the two move as
  // one, and plants it as a resting stick once still: the upper arm a little forward of the shoulder (STICK_RAISE) and
  // the elbow bent until the forearm points straight ahead, the haft upright through the fist with its butt on the
  // ground. Its weapon's `stick` is how far through that move it is: planted in STICK_PLANT seconds, and carried again
  // in STICK_AWAY once it sets off. The move is the elbow's: the upper arm only eases to its small lean forward while
  // the elbow bends from the carry to the plant, never swinging the arm up, and on the way the wrist holds the haft
  // back from square only as far as keeps its butt STICK_CLEAR over the ground.
  // Carrying it, the weight draws the elbow nearly straight (STICK_HANG).
  const STICK_RAISE = -0.3, STICK_CLEAR = 0.6 / 16, STICK_STRAIGHT = 0.05, STICK_HANG = 0.175, STICK_PLANT = 0.6, STICK_AWAY = 0.3;
  // SIT_FIST is how high the free fist's middle rests over the ground when its body sits there, in the body's heights.
  const AXE_BUTT = 3 / 16, HIP = 7 / 16, LYING_ELBOW = 0.1, SIT_FIST = 0.1, BACK_MIDDLE = 0.28;
  // How far into the back of the head a slung weapon may reach before it counts as in it, in the body's heights,
  // and the most it is turned about its own length to clear the head: twenty-one degrees, and no further.
  const SLING_SLACK = 0.02, SLING_TURN = 21 * Math.PI / 180;
  // Half the depth of a rifle lying flat on a back, and how far beside a pack it lies, in the body's heights; the
  // most a rifle leans across the back to pass the head (forty-five degrees), the most a primary leans out beside a
  // pack, and how far a rifle beside a pack leans out, the same for every body whatever its head or hair.
  const RIFLE_SCALE = 0.8;
  const GUN_FLAT = 0.047, GUN_BESIDE = 0.07, GUN_LEAN_EASY = 0.8, GUN_LEAN_MOST = Math.PI / 4, GUN_LEAN_PACKED = 0.05;
  // How far a long primary (an axe, or a stick held as one) leans out beside a pack, the same for every body, and how
  // far it is turned about its length there, so its head, which points in toward the body, angles back off the back.
  const CLUB_LEAN_PACKED = 0.3, CLUB_TURN_PACKED = -0.5;
  // How far into a palm the rifle's wood is sunk where a hand holds it, of the palm's own distance from the middle
  // of its fist: the stock's neck a little, and the handguard to a little past the middle of the fist.
  const STOCK_SINK = 0.6, GUARD_SINK = 1.2;
  // How far the wood stands out past a holding hand's thumb, in the body's heights.
  const THUMB_COVER = 0.004;
  // Where a rifle's handguard ends and the barrel begins, and the furthest back a hand holds it, along the rifle
  // in the body's heights.
  const GUARD_END = 0.35, GUARD_MIDDLE = 0.19;
  // A body built with a second colourway changes between the two on its own,
  // never sooner than TINT_MIN and never later than TINT_MAX.
  // A maintainer runs the whole island's circuit, so it stands at the pile for a
  // while between trips instead of scurrying from one cave straight to the next.
  const WORK_REST_MIN = 7, WORK_REST_SPREAD = 16;
  // How long a character carries its rifle before swapping to the other weapon,
  // and how long the spin that answers it lasts: a flourish, not a stance.
  const SWAP_MIN = 20, SWAP_SPREAD = 40, TWIRL_MIN = 0.3, TWIRL_SPREAD = 1.7, TWIRL_SWAP = 0.35, TWIRL_FIRST = 0.35;
  const swapWait = (melee) => melee ? TWIRL_MIN + Math.random() * TWIRL_SPREAD : SWAP_MIN + Math.random() * SWAP_SPREAD;
  const TINT_MIN = 360, TINT_MAX = 900;
  const tintWait = () => TINT_MIN + Math.random() * (TINT_MAX - TINT_MIN);
  // A tinted character wears its second colourway while the coin is up on the day (the chain's price
  // against the day's open), the first while it is down; without a reading it changes on the timer.
  // A poke's toggle holds for TINT_HOLD seconds before the price has its say again.
  const TINT_HOLD = 8;
  // Standalone rig and equipment previews also pose these parts without a viewer's settings.
  const effectDetail = () => BL.characterPower?.detail ?? 2;
  const tintWanted = () => {
    const c = BL.chain && BL.chain.snapshot;
    if (!c || !(c.priceOpenUsd > 0) || !(c.priceUsd > 0)) return -1;
    return c.priceUsd >= c.priceOpenUsd ? 1 : 0;
  };
  // The free stick folds against the handle when the weapon is stowed and flies
  // out in line with it in the hand, where the wrist spins it at the hip.
  const TAU = Math.PI * 2;
  // Spun overhead on a raised arm at CHUK_SPINS turns a second: the circle clears
  // the ground, which a spin at the hip cannot, the pair being most of a metre long.
  // Past about five turns a second a 60Hz frame steps more than a third of a turn
  // and the spin strobes, reading slower than it is.
  // Fifteen turns a second steps 90 degrees between frames at 60Hz, so the pair
  // would strobe on its own. Six copies trail it by CHUK_TRAIL each: the fan is
  // wider than a frame's step, consecutive frames overlap, and the eye reads an arc.
  const CHUK_FOLD = 2.4, CHUK_SPINS = 15, CHUK_TRAIL = 0.32, CHUK_ARM = -2.05, CHUK_ARM_OUT = -0.32, CHUK_OUT = 0.16;
  // A weighted flail lands harder than a club and moves faster than one.
  const NUNCHAKU_POWER = 2, NUNCHAKU_RATE = 1.9;
  const GUN_HOLD = 0.24, GUN_KICK = 0.045, GUN_FLASH_TIME = 0.035;
  const MAGAZINE_SWAP_TIME = 0.44;
  const RELOAD_HANDOFF_TIME = 0.32, RELOAD_FULL_HOLD = 0.24;
  const GUN_FLASH = models.merge(
    models.box({ w: 0.12, h: 0.035, d: 0.07, color: "#ffd94a", emissive: 1 }),
    models.box({ w: 0.035, h: 0.12, d: 0.07, color: "#ffd94a", emissive: 1 }),
    models.box({ w: 0.05, h: 0.05, d: 0.08, color: "#fff4c4", emissive: 1 })
  );
  const HEALTH_MAX = 100, HEALTH_REGEN_DELAY = 4, HEALTH_REGEN_RATE = 20, HEALTH_PICKUP_TIME = 0.35;
  // A timed stun's Ooga caught in the air comes down at DAZE_FALL metres a second.
  const DAZE_FALL = 9;
  const GEAR_PICKUP_RADIUS = 0.72;
  const STUN_BIRD = models.merge(
    models.box({ w: 0.09, h: 0.055, d: 0.055, color: "#ffd84a", emissive: 0.7 }),
    models.box({ w: 0.12, h: 0.035, d: 0.045, color: "#f2b83b", emissive: 0.6, offset: { x: -0.085, y: 0.035 } }),
    models.box({ w: 0.12, h: 0.035, d: 0.045, color: "#f2b83b", emissive: 0.6, offset: { x: 0.085, y: 0.035 } })
  );
  const BODY_PARTS = ["torso", "head", "legR", "legL", "armR", "armL"];
  // A modelled arm is the upper arm alone: its forearm and hand are nodes of their own under it.
  const MODELLED_ARMS = ["forearmR", "forearmL", "fingersR", "fingersL"];
  const FAN_STANDOFF = 1.1;
  const FAN_ARC = 2.2;
  // FAN_SPREAD is the widest the fan opens, keeping the near side clear however many eat.
  const FAN_SPREAD = 5;
  const FAN_SLOT_MAX = 128;
  const POKES = ["Ooga?", "Booga!", "No poke.", "Hmm banana?", "Ooga booga booga."];
  const SLEEP_POKES = ["zzz... grr", "five more minutes", "zzz"];
  const SLEEP_POSES = ["left", "stomach", "back", "right"];
  const BUILD_QUOTES = ["Ooga Booga!", "Ooga Booga BUILD!", "Ooga Booga MORE TOOLS!"];
  const IDLE_QUOTES = ["Ooga.", "Hmm.", "Nice rock.", "Booga?", "Where banana?", "Ooga booga.", "Sky big.", "Good cave."];
  const PHASE_QUOTES = {
    dawn: ["Sun come.", "Big yawn.", "Cold rock.", "Bird loud.", "Sky pink.", "Ooga wake."],
    morning: ["Good day for banana.", "Ooga work.", "Sun warm.", "Rock dry now.", "Big day.", "Booga hungry."],
    noon: ["Hot rock.", "Sun high.", "Shade good.", "Ooga sweat.", "Banana warm.", "Too bright."],
    dusk: ["Sky orange. Pretty.", "Fire soon.", "Sun go down.", "Long shadow.", "Ooga tired.", "Bug sing."],
    night: ["Stars many.", "Fire warm.", "Moon big.", "Dark out there.", "Ooga count star.", "Owl."],
    midnight: ["Ooga not sleepy.", "Owl says hoo.", "Very dark. Very quiet.", "Rock cold.", "Booga snore.", "Moon watch."]
  };
  // A voiced contributor speaks his own idle line half the time, held 3s so it reads.
  const VOICE_MIX = 0.5, VOICE_SECONDS = 3;
  const EAT_MIN = 14, EAT_SPREAD = 20, HUNGRY_LINGER = 4, IDLE_MIN = 3, IDLE_SPREAD = 6, TRIPS_MAX = 3;
  const CHILL_MIN = 120, CHILL_SPREAD = 120;
  // Long, staggered rests keep idle NPCs off the paths without pausing their
  // reactions to workers, fire, possession or a change in contribution state.
  const chillPause = (cave) => CHILL_MIN + ((cave.index * 0.61803398875 + cave.act.trips * 0.41421356237) % 1) * CHILL_SPREAD;
  const { WALK } = BL.pilot;
  const WANDER_SPEED = 1.3, RUSH_SPEED = 2.8, PLAYER_SPEED = WALK.speed;
  const PLAYER_STEP = 0.125;
  const LADDER_SPEED = 2.4;
  const SHOULDER_GAP = 0.68, SHOULDER_TOUCH = 1.1, SHOULDER_REACH = 1.3, SHOULDER_TWIST = 1.05;
  // A body the scene owns rather than the roster can be bigger than an Ooga, so
  // the gap kept from it is wider than the one walkers keep from each other.
  const OUTSIDE_GAP = 0.86;
  // Other players give way rather than stand in a walker's way. A driven Ooga on foot walks on into another player's
  // gap down to `PUSH_DEPTH` of it, and each page moves its own Ooga back out of any player's gap at up to
  // `PUSH_SPEED` metres a second, unless it is walking into them itself. One that has not given way after
  // `PUSH_PATIENCE` seconds of pushing (a page that no longer answers, a body with nowhere to go) is walked through.
  const PUSH_DEPTH = 0.55, PUSH_SPEED = 3, PUSH_PATIENCE = 0.6;
  const FOLLOW_GAP = 1.15, FOLLOW_RELEASE = 1.7, NPC_PASS_REACH = 1.9;
  const FIRE_FLEE_REACH = 8, FIRE_FLEE_CLEAR = 10, FIRE_MEMORY_RELEASE = 3, NPC_WALK_SPEED = 1.6;
  const NAV_WIDTH = 21, NAV_SIZE = NAV_WIDTH * NAV_WIDTH, NAV_HALF = 10, NAV_CELL = 0.5, NAV_STEP = 0.025, NAV_CENTER = NAV_HALF * NAV_WIDTH + NAV_HALF;
  const JUMP_SPEED = 4.8, ROCKET_JUMP_TIME = 2 * JUMP_SPEED / WALK.gravity;
  const JET_FUEL_SECONDS = 8, JET_MOVE_SECONDS = JET_FUEL_SECONDS * 2, JET_REFILL_SECONDS = 4, JET_LAUNCH_FUEL = 0.2;
  // Fuel limits range and altitude; releasing thrust falls back to ordinary gravity.
  const JET_ACCEL = 20, JET_RISE = 7, JET_SPEED = 6.4, JET_PUFF = 0.05;
  const COMPANION_FLIGHT = Object.freeze({ gain: 3, catchUp: 1.35, climbOver: 8 });
  // How a companion follows its Ooga, shared by a character's pet and DSB's adopted dogs (`rescue-dogs.js`). On foot it
  // makes for a spot `back` behind its Ooga and to its own side, at up to `run` m/s, wanting `ease` m/s for each metre
  // still to go and easing toward that at `accel` a second, turning toward its spot at `turn` a second; stopped by a
  // wall `stuck` seconds while further than `behind` from its Ooga, or its Ooga moved more than `moved` in one frame,
  // it turns up beside it. In the air it flies `side` out and `up` over its Ooga's feet, aiming where its Ooga is going
  // (`flyCompanion`'s gain), and turns up beside it once `far` behind or held up `held` seconds with no way on.
  const COMPANION_FOLLOW = Object.freeze({ back: 0.95, run: 6.9, ease: 2.6, accel: 6, turn: 7, stuck: 0.4, behind: 2.5, moved: 3, side: 1.2, up: 0.4, far: 30, held: 1.5 });
  const wrapAngle = (a) => a - Math.round(a / TAU) * TAU;
  // The four-legged gait and its pose (models.js), kept here by name.
  const { QUAD_GAIT, poseQuadruped } = models;
  // Shared dog flight steering, extracted from rescue-dogs.js. Both the authored
  // companion and DSB's adopted dog use this exact clearance/floor/speed path.
  // State and callbacks are retained by the caller; no per-frame objects are made.
  const flyCompanion = (s, tx, ty, tz, dt, floorAt, clear) => {
    const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz);
    s.speed += (Math.min(JET_SPEED * COMPANION_FLIGHT.catchUp, d * COMPANION_FLIGHT.gain) - s.speed) * Math.min(1, dt * 4);
    if (d > 0.1) {
      let turn = Math.atan2(dx, dz) - s.heading;
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
      s.heading += turn * Math.min(1, dt * 6);
    }
    let rise = clamp((ty - s.y) * COMPANION_FLIGHT.gain, -JET_RISE, JET_RISE);
    if (d > 0.02 && s.speed > 0.01) {
      const go = Math.min(s.speed * dt, d), nx = s.x + dx / d * go, nz = s.z + dz / d * go;
      if (clear(s.x, s.z, nx, nz, s.y)) { s.x = nx; s.z = nz; }
      else { s.speed = 0; rise = s.y < ty + COMPANION_FLIGHT.climbOver ? JET_RISE : Math.min(rise, 0); }
    }
    let floor = floorAt(s.x, s.z, s.y);
    if (floor > s.y + 0.05) floor = floorAt(s.x, s.z, s.y - 0.65);
    const y = Math.max(s.y + rise * dt, floor + 0.15);
    let at = s.y, free = Number.isFinite(y);
    while (free && Math.abs(y - at) > 1e-7) {
      at += Math.sign(y - at) * Math.min(0.2, Math.abs(y - at));
      free = clear(s.x, s.z, s.x, s.z, at);
    }
    if (free) s.y = y;
    s.phase += dt * 4;
    return d < 0.15 && Math.abs(ty - s.y) < 0.15;
  };
  // A pet whose owner's `look` sets `petRidesHat` rides the hat instead of flying beside a jetpack owner: the moment
  // the jetpack goes on, grounded or not, it leaps up over `leap` seconds, trots a loop round the crown at `speed`
  // radians a second (turning back each lap) while the jetpack is worn, and hops down over `hop` seconds with `hopUp`
  // lift when it comes off (the maintainer's call on #520: other pages see the same from the shared jetpack state).
  // The loop is measured per head and equipment appearance (`HAT_SEATS`): `ring` angles round the top of the head and all it
  // wears, each with the radius and height a pet of its width stands at, the middle of the outermost run of surface
  // within a pet's width of the lowest there (a brim round a crown; on a bare head, its top). Under Calm it sits still.
  const HAT_RIDE = Object.freeze({ ring: 16, steps: 24, leap: 0.5, hop: 0.4, hopUp: 2.5, speed: 1.4, bob: 0.04 });
  const HAT_SEATS = new WeakMap(), HAT_SEAT_LIMIT = 64;
  // Read live; a context without matchMedia (the suite's bare loaders) is never Calm.
  const CALM = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  const RIDE_HEAD = math.quat.create(), RIDE_TURN = math.quat.create(), RIDE_SPIN = math.quat.create(), RIDE_MATRIX = math.mat4.create();
  const hatSeatOf = (cave) => {
    const head = cave.parts.head, dog = cave.parts.dog, equipment = BL.characterEquipment;
    const selected = equipment?.selection(cave);
    let key = !selected ? "authored" : selected.item === "none" ? "none"
      : selected.item + ":" + selected.version + ":" + equipment.size(cave);
    const wardrobe = BL.characterWardrobe?.wearing(cave);
    const perch = cave.traits?.shell?.perch || -1;
    if (dog.petSize) key += "|" + dog.petSize + "@" + dog.scale.x + ":" + perch;
    if (wardrobe) key += "|" + wardrobe;
    let seats = HAT_SEATS.get(cave.headOpen);
    if (!seats) HAT_SEATS.set(cave.headOpen, seats = new Map());
    let seat = seats.get(key);
    if (seat) return seat;
    // Every shown vertex under the head, in the head's own frame; measured once, so plain arrays.
    const points = [];
    const gather = (node, m) => {
      const geometry = node === head ? cave.headOpen : node.geometry, verts = geometry ? geometry.verts : null;
      if (verts) for (let i = 0; i < verts.length; i += 3) {
        const x = verts[i], y = verts[i + 1], z = verts[i + 2];
        points.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
      }
      for (const child of node.children) {
        if (!child.visible) continue;
        BL.scene.updateLocal(child);
        gather(child, math.mat4.multiply(math.mat4.create(), m, child.local));
      }
    };
    gather(head, math.mat4.create());
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, half = 0;
    for (let i = 1; i < points.length; i += 3) { minY = Math.min(minY, points[i]); maxY = Math.max(maxY, points[i]); }
    // The top of the head and what it wears: the face, beard and chin below are never somewhere to stand.
    const floor = maxY - (maxY - minY) * 0.4, top = [];
    for (let i = 0; i < points.length; i += 3) if (points[i + 1] >= floor) {
      top.push(points[i], points[i + 1], points[i + 2]);
      minX = Math.min(minX, points[i]); maxX = Math.max(maxX, points[i]);
      minZ = Math.min(minZ, points[i + 2]); maxZ = Math.max(maxZ, points[i + 2]);
    }
    const dv = dog.geometry.verts;
    for (let i = 0; i < dv.length; i += 3) half = Math.max(half, Math.abs(dv[i]) * dog.scale.x);
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    let outer = 0;
    for (let i = 0; i < top.length; i += 3) outer = Math.max(outer, Math.hypot(top[i] - cx, top[i + 2] - cz));
    const n = HAT_RIDE.ring, steps = HAT_RIDE.steps, reach = Math.max(half, outer - half), heights = new Float64Array(steps + 1);
    seat = { cx, cz, perch, side: (perch < 0 ? 3 : 1) * n / 4, shoulder: dog.petSize === "small" && Math.min(maxX-minX,maxZ-minZ) < half*2.5, r: new Float32Array(n), y: new Float32Array(n) };
    for (let a = 0; a < n; a++) {
      const sa = Math.sin(a / n * Math.PI * 2), ca = Math.cos(a / n * Math.PI * 2);
      let low = Infinity;
      for (let s = 0; s <= steps; s++) {
        const px = cx + sa * reach * s / steps, pz = cz + ca * reach * s / steps;
        let h = -Infinity;
        for (let i = 0; i < top.length; i += 3) if (Math.hypot(top[i] - px, top[i + 2] - pz) <= half) h = Math.max(h, top[i + 1]);
        heights[s] = h;
        if (h > -Infinity) low = Math.min(low, h);
      }
      let hi = -1, lo = -1;
      for (let s = steps; s >= 0; s--) {
        const fits = heights[s] > -Infinity && heights[s] <= low + half;
        if (fits && hi < 0) hi = s;
        if (hi >= 0) { if (fits) lo = s; else break; }
      }
      let stand = Math.round((lo + hi) / 2);
      // On the dragon's side of a raised crown, tuck its flank against the stem.
      // Stop before its footprint would climb above the original standing surface.
      if (dog.reptile && dog.petSize === "small" && a === seat.side && lo > 0 && heights[lo - 1] > heights[stand]) {
        const surface = heights[stand];
        while (stand > lo && heights[stand - 1] === surface) stand--;
      }
      seat.r[a] = reach * stand / steps;
      seat.y[a] = heights[stand];
      if (dog.petSize === "small" && !Number.isFinite(seat.y[a])) seat.shoulder = true;
    }
    if (dog.reptile && dog.tail && dog.petSize === "small" && !seat.shoulder) {
      // In model units, the tail lies along -Z until it clears the rear edge of the crown.
      const edge = (cz - minZ) * head.scale.z / dog.scale.z;
      let behind = -(dog.spine?.[0].position.z || 0), previous = 0;
      seat.tailBend = [];
      for (let joint = dog.tail; joint; joint = joint.children[0]) {
        behind -= joint.position.z;
        const t = clamp((behind - edge + .35) / 1.22, 0, 1);
        const pitch = -1.42 * t * t * (3 - 2 * t);
        seat.tailBend.push(pitch - previous);
        previous = pitch;
      }
    }
    if (seats.size >= HAT_SEAT_LIMIT) seats.delete(seats.keys().next().value);
    seats.set(key, seat);
    return seat;
  };
  // A pet's ride state for `poseHatRide`: its owner's measured seat, where on the loop it is and which way it trots,
  // and the leap's or hop's clock and ends, which the local crew and remote copies each keep.
  const stomachSeatOf = (cave) => {
    const b = BL.scene.boundsOf(cave.parts.torso.geometry), dog = cave.parts.dog;
    return { x: (b.min[0] + b.max[0]) / 2, y: (b.min[1] + b.max[1]) / 2,
      z: b.max[2] + 0.015 - BL.scene.boundsOf(dog.geometry).min[1] * dog.scale.y };
  };
  const hatRide = (cave) => ({ stomach: stomachSeatOf(cave), kind: 0, yaw: 0, seat: hatSeatOf(cave), q: math.quat.create(), angle: Math.PI, dir: 1, run: 0, step: 0,
    t: 1, sx: 0, sy: 0, sz: 0, ex: 0, ez: 0, vy: 0, free: false });
  // Equipment changes are events, not frame work. Keep the pet's loop phase, quaternion and leap state while
  // measuring the newly visible headwear; clones with the same version and size share the bounded cached seat.
  const refreshHatRide = (cave) => { if (cave.pet?.ride) cave.pet.ride.seat = hatSeatOf(cave); };
  // A one-piece waist between two leg pairs, or two separate girdles
  // on an articulated torso. Measure at attachment and on size changes only.
  const fitHarness = (pet, pack) => {
    const n = pet.node, at = n.packAt, legs = n.legs;
    if (!pet.saddle || pet.ride || n.petSize === "small" || !BL.petControl.rideable(pet) && n.petSize !== "large") return null;
    let front = Infinity, rear = -Infinity;
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i], bounds = BL.scene.boundsOf(leg.geometry);
      const z = leg.position.z + (leg.parent === n ? 0 : leg.parent.position.z);
      if (i < 2) front = Math.min(front, z + bounds.min[2] * leg.scale.z);
      else rear = Math.max(rear, z + bounds.max[2] * leg.scale.z);
    }
    const body = BL.scene.boundsOf(n.geometry);
    if (at && n.spine) {
      const jets = BL.reptilePets.crocJets(), size = Math.max(at.scale, 1.5);
      const mid = at.z + jets.centre * at.scale, reach = (jets.along + .072) * size;
      if (front - rear >= .95 * (body.max[0] - body.min[0]) && mid - reach >= rear && mid + reach <= front) return jets;
    }
    // Slice the torso at the waist. Ears, muzzle and tail never size the belt.
    if (front <= rear) return null;
    const z = (front + rear) / 2, jets = BL.reptilePets.waistJets(n.geometry, z, front - rear);
    if (!jets || jets.high > pet.saddle.y + .04) return null;
    const { size, depth, high } = jets;
    // character-baked validates reach from the pet's origin. The plume extends down
    // toward the feet, so charging its whole length above the back rejects deep chests.
    // Without an anchor the top of the mesh is a lower bound on its validated radius.
    const reach = at ? Math.hypot(at.y, at.z) + 1.2 * at.scale : body.max[1] + .3;
    const vertical = Math.max(Math.abs(high + .04 * depth), Math.abs(high - .42 * depth));
    if (Math.hypot(.40 * size, vertical, Math.abs(z) + .072 * size) > reach) return null;
    pack.position.y = high; pack.position.z = z;
    pack.scale.x = pack.scale.y = size; pack.scale.z = depth;
    return jets;
  };
  // Use the authored pack anchor or sit on top of the rendered mesh.
  const fitPetPack = pet => {
    const { node, pack, flame } = pet;
    const at = node.packAt, authored = at ? at.scale : 0.25;
    const jets = pet.jets = fitHarness(pet, pack);
    pack.geometry = jets ? jets.pack : BL.hubModels.jetpack();
    if (!jets) addJetGauge(pack);
    else showJetFuel(pack, 0);
    flame.geometry = jets ? jets.flame : BL.hubModels.jetFlame();
    // Scale the plumes together about the nozzle plane, straight down.
    flame.rotation.x = jets ? -Math.PI / 2 : 0;
    flame.position.y = jets ? jets.centre : 0;
    flame.position.z = jets ? jets.drop : 0;
    if (jets && !jets.along) return;
    // Published crocodiles can still carry the miniature dragon's pack dimensions.
    // Enlarge the tanks about their centre so the exhaust stays behind the shoulders.
    const size = jets ? Math.max(authored, 1.5) : authored;
    let top = 0;
    if (!at) for (let i = 1; i < node.geometry.verts.length; i += 3) top = Math.max(top, node.geometry.verts[i]);
    pack.position.y = at ? at.y : top;
    pack.position.z = at ? at.z : 0;
    if (size > authored) {
      const bounds = BL.scene.boundsOf(pack.geometry);
      pack.position.z -= (size - authored) * (bounds.min[1] + bounds.max[1]) / 2;
    }
    pack.scale.x = pack.scale.y = pack.scale.z = size;
  };
  // Only substantial pets with four modelled legs use the ground run; measure the body without its tail or pack.
  const measurePetRun = (pet) => {
    const node = pet.node, legs = node.legs;
    const body = node.geometry && legs?.length === 4 && legs.every((leg) => !!leg.geometry) ? BL.scene.boundsOf(node.geometry) : null;
    pet.runHeight = body ? body.max[1] - Math.min(0, body.min[1]) : 0;
    pet.runLength = body ? body.max[2] - body.min[2] : 0;
    // A mounted rider sits on the back at the same anchor as the stowed pack.
    pet.saddle = body && (node.packAt || { y: body.max[1], z: 0 });
    // Its whole width, legs and all, as it stands: how far a side-on pet waits from ground it is kept off.
    let half = 0;
    const span = (n, ox) => {
      if (n === pet.pack) return;
      const x0 = ox + n.position.x, v = n.geometry?.verts;
      if (v) for (let i = 0; i < v.length; i += 3) half = Math.max(half, Math.abs(x0 + v[i]));
      for (const c of n.children) span(c, x0);
    };
    span(node, -node.position.x);
    pet.halfWidth = half;
  };
  // A published revision changes the pet's authored fit, not its position, gait or ride state in this scene.
  const refreshPet = (cave, source) => {
    const pet = cave.pet, node = pet.node;
    pet.stopControl?.();
    pet.restPitch = pet.pitch = source.rotation.x;
    if (pet.reptile) BL.reptileGait.measure(pet.reptile);
    pet.side = source.position.x;
    pet.lift = source.position.y;
    pet.drop = node.legs ? 0.75 * node.legs[0].position.y * node.scale.y : 0;
    measurePetRun(pet);
    fitPetPack(pet);
  };
  // A worn wardrobe (character-wardrobe.js) gave this body new geometry: what was measured from the old is measured again.
  const refreshBody = (cave) => {
    if (cave.root.drawPose) cave.root.drawPose = null;
    if (cave.clubSlingProfile) cave.clubSlingProfile = clubSlingProfile(cave.parts.club.geometry);
    if (cave.meleePoints) cave.meleePoints = meleeExtremes(cave.parts.club.geometry);
    if (cave.clubTorsoBounds) cave.clubTorsoBounds = BL.scene.boundsOf(cave.parts.torso.geometry);
    if (cave.visualRadius !== undefined) { BL.scene.updateWorld(cave.root); cave.visualRadius = bodyRadiusOf(cave); }
    if (cave.slingRoll !== undefined) cave.slingRoll = undefined;
    if (cave.pet?.ride) { cave.pet.ride.seat = hatSeatOf(cave); cave.pet.ride.stomach = stomachSeatOf(cave); }
    // At a new height what the crew hung on the body at its old one stands where it would at this one.
    const h = cave.traits.height;
    // Measured on the build at rest, feet at 0, so neither the ground under the body nor its pose counts.
    if (cave.visualHeight !== undefined) cave.visualHeight = bodyHeightOf(cave.template) + (cave.legForm?.lift || 0);
    else if (cave.bodyHeight !== undefined) cave.bodyHeight = bodyHeightOf(cave.template) + (cave.legForm?.lift || 0);
    const flash = cave.parts.gunFlash;
    if (flash) { flash.position.y = GUN_MUZZLE_Y * h; flash.position.z = 0.695 * h; flash.scale.x = flash.scale.y = flash.scale.z = h; }
    const birds = cave.stunBirds;
    if (birds) {
      birds.position.y = cave.headOffset + 0.42 * h;
      birds.children.forEach((bird, i) => { const angle = i / 3 * Math.PI * 2; bird.position.x = Math.sin(angle) * 0.34 * h; bird.position.z = Math.cos(angle) * 0.34 * h; bird.scale.x = bird.scale.y = bird.scale.z = h; });
    }
    // A worn jetpack, the crew's or another player's copy (remote-players.js `presentationJet`), at its new height.
    for (const jet of [cave.jet, cave.presentationJet]) {
      if (!jet || jet.node === cave.parts.jetpack) continue;
      jet.node.position.y = 0.06 * h + (jet === cave.jet ? cave.viewLift || 0 : 0); jet.node.position.z = -0.18 * h; jet.node.scale.x = jet.node.scale.y = jet.node.scale.z = h;
      seatJetpack(cave, jet.node, jet.node.geometry, jet);
    }
  };
  // Trots the pet `dt` along its loop (not under Calm) and stands `node` there: `m` is the head's matrix in the node's
  // parent frame, so the pet keeps to the hat through every turn and tilt of the head. Writes in place; allocates nothing.
  const poseHatRide = (ride, node, m, dt) => {
    const seat = ride.seat, n = seat.r.length, calm = CALM.matches;
    // Keep the tail behind the crown and leave room for headwear on the opposite side.
    if (seat.tailBend) {
      const side = seat.side;
      posePetFrame(ride, node, m, seat.cx + seat.perch * seat.r[side], seat.y[side], seat.cz, 0, 0, 0);
      return;
    }
    if (dt > 0 && !calm) {
      const go = HAT_RIDE.speed * dt;
      ride.angle += ride.dir * go; ride.run += go; ride.step += go * 9;
      if (ride.run >= Math.PI * 2) { ride.run -= Math.PI * 2; ride.dir = -ride.dir; }
    }
    const f = ((ride.angle / (Math.PI * 2)) % 1 + 1) % 1 * n, i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f);
    const sa = Math.sin(ride.angle), ca = Math.cos(ride.angle), r = seat.r[i] + (seat.r[j] - seat.r[i]) * t;
    const x = seat.cx + sa * r, z = seat.cz + ca * r;
    const y = seat.y[i] + (seat.y[j] - seat.y[i]) * t + (calm ? 0 : Math.abs(Math.sin(ride.step)) * HAT_RIDE.bob);
    posePetFrame(ride, node, m, x, y, z, 0,
      calm ? 0 : Math.atan2(ride.dir * ca, -ride.dir * sa), calm ? 0 : Math.sin(ride.step) * 0.08);
  };
  // A pet stands on the torso's front, facing along its length, and inherits its owner's sway.
  const poseStomachRide = (ride, node, m) => {
    const s = ride.stomach;
    posePetFrame(ride, node, m, s.x, s.y, s.z, Math.PI / 2, ride.yaw, 0);
  };
  const posePetFrame = (ride, node, m, x, y, z, pitch, yaw, roll) => {
    node.position.x = m[0] * x + m[4] * y + m[8] * z + m[12];
    node.position.y = m[1] * x + m[5] * y + m[9] * z + m[13];
    node.position.z = m[2] * x + m[6] * y + m[10] * z + m[14];
    // The head's turn without its scale (Shepperd's method on the normalized columns).
    const lx = Math.hypot(m[0], m[1], m[2]), ly = Math.hypot(m[4], m[5], m[6]), lz = Math.hypot(m[8], m[9], m[10]);
    const m00 = m[0] / lx, m10 = m[1] / lx, m20 = m[2] / lx, m01 = m[4] / ly, m11 = m[5] / ly, m21 = m[6] / ly;
    const m02 = m[8] / lz, m12 = m[9] / lz, m22 = m[10] / lz, q = RIDE_HEAD, trace = m00 + m11 + m22;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1);
      q[3] = 0.25 / s; q[0] = (m21 - m12) * s; q[1] = (m02 - m20) * s; q[2] = (m10 - m01) * s;
    } else if (m00 > m11 && m00 > m22) {
      const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
      q[3] = (m21 - m12) / s; q[0] = 0.25 * s; q[1] = (m01 + m10) / s; q[2] = (m02 + m20) / s;
    } else if (m11 > m22) {
      const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
      q[3] = (m02 - m20) / s; q[0] = (m01 + m10) / s; q[1] = 0.25 * s; q[2] = (m12 + m21) / s;
    } else {
      const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
      q[3] = (m10 - m01) / s; q[0] = (m02 + m20) / s; q[1] = (m12 + m21) / s; q[2] = 0.25 * s;
    }
    math.quat.fromEuler(RIDE_TURN, pitch, pitch ? 0 : yaw, roll);
    if (pitch) {
      math.quat.fromEuler(RIDE_SPIN, 0, yaw, 0);
      math.quat.multiply(RIDE_TURN, RIDE_TURN, RIDE_SPIN);
    }
    math.quat.multiply(ride.q, q, RIDE_TURN);
    node.quaternion = ride.q;
  };
  // Its perch as the body stands now, `dt` along its trot: the hat, a shoulder, or a resting owner's stomach.
  const seatRider = (cave, dt) => {
    const { ride, node } = cave.pet, resting = ride.kind === 2, shoulder = !resting && ride.seat.shoulder;
    const support = resting || shoulder ? cave.parts.torso : cave.parts.head;
    BL.scene.updateLocal(cave.root); BL.scene.updateLocal(support);
    math.mat4.multiply(RIDE_MATRIX, cave.root.local, support.local);
    if (resting) poseStomachRide(ride, node, RIDE_MATRIX);
    else if (shoulder) {
      const top = BL.scene.boundsOf(support.geometry).max;
      posePetFrame(ride, node, RIDE_MATRIX, top[0]*.91, top[1], 0, 0, 0, 0);
    } else poseHatRide(ride, node, RIDE_MATRIX, dt);
  };
  // A dance poses the body after its pet was seated: a pet up on its Ooga is seated again on the danced body.
  const reseatPet = (cave) => { if (cave.pet?.ride && cave.pet.mode === 4) seatRider(cave, 0); };
  // Shared by the local crew and live remote rigs; each viewer simulates the pet against its own scene.
  const createPets = (ctx, root, bodyClear = null) => {
    const groundAt = ctx.groundAt || (() => 0), walkable = ctx.walkable || (() => true);
    // A character's pet: the node its file builds as `parts.dog`, on the side of its Ooga it stands on there, is lifted
    // off the body into the crew's root. It follows as DSB's adopted dogs do (`COMPANION_FOLLOW`): on foot a step behind
    // its Ooga, every step checked with the scene's `walkable` and set on the floor under it at its own height plus a
    // step; with a jetpack owner aloft, in the air beside it through the shared flight helper, leading its Ooga's move,
    // and drifting with it as it falls; or, with `petRidesHat` in the owner's look, up onto the hat (`rideHat`). Out of
    // reach (`PET_SNAP`, a door, a relocation) it turns up at its spot. Hidden with its Ooga. Allocates nothing.
    const PET_SNAP = 7, PET_STEP = 0.45, PET_HEIGHT = 0.5, PET_ARRIVE = 0.15, PET_YAW = 1.5;
    // A long reptile beside a still Ooga keeps its spot through small turns, and closes a short gap by stepping sideways.
    const PET_REALIGN = 0.7, PET_SIDESTEP = 1.2;
    // Ground a scene keeps pets off (`ctx.petKeepOff(x, z, feet, reach, out)`, true with a waiting spot in `out` and
    // `out.yaw` along its edge): they wait there side on to it, keeping that spot until the next one is PET_KEEP_MOVE
    // away, and are never stood or walked onto it. `reach` is half the pet's width, as it waits side on.
    const PET_KEEP_MOVE = 1.5, KEEP = { x: 0, z: 0, yaw: 0 };
    const keptOff = (pet, x, z, feet) => !!ctx.petKeepOff && ctx.petKeepOff(x, z, feet, pet.reach, KEEP);
    // Mounting checks the short crossing to a flank. While driving, use
    // the Ooga's step and airborne sweep, keeping a jump at world height.
    const ridePath = (cave, x, z, y, tx, tz, clearance, rise = null) => {
      const driving = rise !== null, air = rise > 0, feet = air ? y + rise : y;
      const step = driving ? WALK.step : PET_STEP, clear = air && ctx.flyable ? ctx.flyable : walkable;
      const n = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / PLAYER_STEP));
      let ax = x, az = z;
      for (let i = 1; i <= n; i++) {
        const bx = lerp(x, tx, i / n), bz = lerp(z, tz, i / n);
        const probe = air ? feet : driving ? y : y + PET_STEP;
        const floor = groundAt(bx, bz, probe, probe, cave), bottom = air ? feet : floor;
        if (!Number.isFinite(floor) || (air ? floor > feet : floor - y > step || !driving && y - floor > step)
          || driving && ctx.abyssAt && ctx.abyssAt(bx, bz, floor, cave)
          || keptOff(cave.pet, bx, bz, floor)
          || !clear(ax, az, bx, bz, air ? feet : y, clearance, cave)
          || !air && !walkable(bx, bz, bx, bz, floor, clearance, cave)
          || ctx.ceilingAt && ctx.ceilingAt(bx, bz, bottom, cave) < bottom + clearance
          || bodyClear && !bodyClear(cave, ax, az, bx, bz, bottom, clearance, air)) return NaN;
        ax = bx; az = bz; y = floor;
      }
      return y;
    };
    // A scene with moving decks (`ctx.deckAt(x, z, feet)`: the ship under a body, its `x`, `z` and `yaw`, or null): a pet
    // aboard is carried by the ship's own move and turn since the last frame (`DECK`) before it follows, so it walks only
    // as its Ooga moves about the deck. While its Ooga stands, it keeps one place on the deck until that Ooga is
    // PET_BERTH away from where it was, so a remote Ooga's sampled position sliding over the deck never sets it walking.
    const PET_BERTH = 2;
    const DECK = { x: 0, z: 0, toX: 0, toZ: 0, turn: 0, sin: 0, cos: 1,
      // The place in `o`'s fields `kx` and `kz`, carried with the deck; `slide` turns a direction alone.
      move(o, kx, kz) {
        const dx = o[kx] - DECK.x, dz = o[kz] - DECK.z;
        o[kx] = DECK.toX + dx * DECK.cos + dz * DECK.sin; o[kz] = DECK.toZ - dx * DECK.sin + dz * DECK.cos;
      },
      slide(o, kx, kz) { const x = o[kx], z = o[kz]; o[kx] = x * DECK.cos + z * DECK.sin; o[kz] = z * DECK.cos - x * DECK.sin; } };
    const carryPet = (cave) => {
      const pet = cave.pet, g = pet.deck, node = pet.node, ride = pet.ride;
      if (!g || !pet.warm) return;
      const turn = wrapAngle(g.yaw - pet.deckYaw);
      if (g.x === pet.deckX && g.z === pet.deckZ && !turn) return;
      // Put somewhere else altogether (her rig taken for another ship): she carries nobody there.
      if (Math.hypot(g.x - pet.deckX, g.z - pet.deckZ) > PET_SNAP) { pet.deck = null; return; }
      DECK.x = pet.deckX; DECK.z = pet.deckZ; DECK.toX = g.x; DECK.toZ = g.z; DECK.turn = turn; DECK.sin = Math.sin(turn); DECK.cos = Math.cos(turn);
      DECK.move(pet, "x", "z"); DECK.move(pet, "ownX", "ownZ"); DECK.move(pet, "berthX", "berthZ"); DECK.move(pet, "askX", "askZ");
      DECK.move(node.position, "x", "z");
      pet.heading += turn; pet.course += turn; pet.yaw += turn; pet.berthYaw += turn; node.rotation.y += turn;
      if (ride) { DECK.move(ride, "sx", "sz"); DECK.move(ride, "ex", "ez"); }
      if (pet.mount) { DECK.move(pet.mount, "x", "z"); pet.mount.yaw += turn; }
      if (pet.drive) { DECK.move(pet.drive, 0, 2); pet.drive[3] = wrapAngle(pet.drive[3] + turn); }
      if (pet.reptile) BL.reptileGait.carry(pet.reptile, DECK);
      if (pet.python) pet.python.carry(DECK);
    };
    const boardPet = (cave) => {
      const pet = cave.pet, p = pet.node.position, hat = pet.mode > 2;
      const g = pet.deck = pet.warm ? ctx.deckAt(hat ? p.x : pet.x, hat ? p.z : pet.z, hat ? p.y - cave.baseY - pet.lift : pet.feet) : null;
      if (g) { pet.deckX = g.x; pet.deckZ = g.z; pet.deckYaw = g.yaw; }
    };
    const RUN = { height: 0.64, length: 0.52, walk: 8.2, sprint: 14.4, start: 2.6, stop: 1.0, settle: 0.5,
      blocked: 0.85, beyond: 3, walkStride: 4.6, stride: 2.8, bob: 0.095 };
    // A pet whose file sets `hop` (a frog, a rabbit) hops after its Ooga instead of walking: crouched between hops, it
    // leaps a stretch at a time, hind legs kicking back and fore legs reaching for the landing, nose up and then down. Each
    // hop is chosen at take-off: `reach` seconds of the speed it wants, between `shortest` and `longest` metres and never
    // past where its spot will be when it lands (its Ooga's pace carries the spot on while it is aloft), `air` of the hop's time aloft (within `airMin` and `airMax` seconds) and the rest crouched, so it keeps
    // the walker's average pace; the arc rises `arc` of the hop's length, `high` metres at most. Hurrying (its Ooga running,
    // or the pet fallen behind: the follower's `running`, which a hopper shares with the large pets) each hop is chosen
    // from the `hurry` set instead: longer, higher and with hardly a pause. The legs' angles aloft run
    // from `kick` to `trail` (hind) and from `launch` to `reach` (fore), crouched they are `sitFront` and `sitHind` with
    // the body `crouch` of its lying drop down, and the body pitches `tilt` either way.
    // Following freely it never takes off for less than `least` metres: it sits until a full leap is due, and stays where
    // it sat when its Ooga stops nearer than that. A spot a scene puts it on (a hold, beside the bed) it hops right onto.
    const HOP = { min: 1.1, reach: 0.65, least: 1.5, shortest: 0.28, longest: 3.6, air: 0.72, airMin: 0.16, airMax: 0.55, arc: 0.32, high: 0.7,
      hurry: { reach: 0.5, longest: 5.5, air: 0.88, high: 1 },
      kick: 1.35, trail: 0.75, launchFront: 0.45, reachFront: -0.95, sitFront: -0.12, sitHind: 0.55, crouch: 0.35, tilt: 0.32 };
    // Its horizontal speed this frame: a hop under way carries on to its landing, a crouched pet waits out its pause, and
    // one that wants to move (`want` the follower's speed, `d` how far its spot is, `lead` its Ooga's pace, `hurry` whether
    // it is running, `exact` whether its spot must be reached) takes off.
    const hopSpeed = (hop, dt, want, d, lead, hurry, exact) => {
      if (hop.air > 0) {
        if ((hop.t += dt / hop.air) >= 1) { hop.t = 0; hop.air = 0; hop.wait = hop.rest; }
        return hop.v;
      }
      if ((hop.wait -= dt) > 0) return 0;
      hop.blocked = false;
      if (!(want > 0.05)) return 0;
      const set = hurry ? HOP.hurry : HOP, v = Math.max(want, HOP.min), full = clamp(v * set.reach, HOP.shortest, set.longest);
      const length = Math.min(full, d + lead * clamp(set.air * full / v, HOP.airMin, HOP.airMax));
      if (length < (exact ? 0.05 : HOP.least)) return 0;
      hop.air = clamp(set.air * length / v, HOP.airMin, HOP.airMax);
      hop.rest = Math.max(0, length / v - hop.air);
      hop.v = length / hop.air; hop.t = 0; hop.high = Math.min(set.high, length * HOP.arc);
      return hop.v;
    };
    const landHop = (hop) => { if (hop) { hop.air = hop.t = hop.wait = 0; hop.blocked = false; } };
    const resetPetRun = (pet) => {
      pet.running = pet.ownerRunning = false;
      pet.ownerPace = pet.runMix = pet.runDelay = 0;
      pet.previousGap = Infinity;
    };
    const attachPet = (cave) => {
      const node = cave.parts.dog, p = node.position;
      if (node.reptile) node.petSize = BL.reptileGait.sizeOf(node, cave.traits);
      removeChild(cave.root, node);
      addChild(root, node);
      node.visible = false;
      // The pack sits on top of the pet, or where the pet's file puts it (`packAt`: its height, how far along, its size).
      const pack = createNode({ rotation: { x: Math.PI / 2, y: 0, z: 0 }, visible: false });
      const flame = createNode({ visible: false });
      addChild(pack, flame); addChild(node, pack);
      // Its spot: `back` behind its Ooga, as DSB's adopted dogs keep (`COMPANION_FOLLOW`), and `side` to its own side.
      const pet = cave.pet = { node, pack, flame, side: p.x, back: COMPANION_FOLLOW.back, lift: p.y, x: 0, y: 0, z: 0, feet: 0, heading: 0, step: 0, wag: 0, puff: 0,
        jets: null, outlet: 0, speed: 0, phase: 0, mode: 0, fall: 0, stuck: 0, warm: false, ride: (node.petSize ? node.petSize === "small" : cave.traits.petRidesHat) ? hatRide(cave) : null,
        // How far it has lain down (0 standing, 1 down), how far its body comes down when it has, and how long a step
        // it could not take has kept it from its spot by the bed.
        down: 0, sit: 0, pitch: node.rotation.x, drop: node.legs ? 0.75 * node.legs[0].position.y * node.scale.y : 0, wait: 0,
        // Where its Ooga stood last frame, for the lead in flight and the drift in a fall, and how long it has been held up.
        ownX: NaN, ownY: NaN, ownZ: NaN, lag: 0,
        // A spot a scene holds it at in place of its trailing one (`hold`: x, z and the way it faces, as the Ember Den's
        // portrait booth sets it, null to let go), and the hold it last answered, so a new one or a let-go snaps it there.
        // A hold on another floor than its Ooga's names that floor's height too (`y`, as the EntropyLab clean room's
        // viewing deck does for a pet whose Ooga is down on the lab floor): it then turns up only at that spot.
        // A hold that says `walk` (the Ember Den lift's seats) is walked to and back from instead, and is snapped to only
        // when the way there stays blocked.
        hold: null, held: null, ridePath, mount: null, solo: null, rider: { x: 0, y: 0, z: 0 },
        // Ease the heel's heading so it need not chase every turn of its owner's rifle.
        yaw: NaN, realign: false, course: 0, reach: 0.3, halfWidth: 0, keeping: false, keepX: 0, keepZ: 0, keepYaw: 0,
        // The ship it is aboard and how she lay last frame (`carryPet`), and the place on her deck it keeps beside a
        // standing Ooga (`berth`), chosen for the spot asked for then (`ask`).
        deck: null, deckX: 0, deckZ: 0, deckYaw: 0, berthed: false, berthX: 0, berthZ: 0, berthYaw: 0, askX: 0, askZ: 0 };
      pet.restPitch = node.rotation.x;
      const bounds = node.geometry && BL.scene.boundsOf(node.geometry);
      pet.eye = bounds ? { x: bounds.center[0], y: bounds.max[1] * 0.84, z: bounds.max[2] * 0.82 } : { x: 0, y: 0.18, z: 0 };
      // The articulated reptiles keep their head in the third spine joint.
      // Place the eye near the back of the skull without inheriting gait sway.
      const skull = node.reptile && node.spine?.[2];
      if (skull?.geometry) {
        const head = BL.scene.boundsOf(skull.geometry);
        pet.eye.y = skull.parent.position.y + skull.position.y + head.max[1] * .86;
        pet.eye.z = skull.parent.position.z + skull.position.z + head.max[2] * .2;
      }
      pet.reptile = node.reptile ? BL.reptileGait.create(node) : null;
      pet.hop = node.hop && !node.reptile ? { t: 0, air: 0, wait: 0, rest: 0, v: 0, high: 0, blocked: false } : null;
      measurePetRun(pet);
      fitPetPack(pet);
      if (node.skins?.neck) pet.python = BL.pythonPet.create(cave);
      resetPetRun(pet);
      pet.floorAt = (x, z, y) => groundAt(x, z, y, y, cave);
      pet.clear = (ax, az, bx, bz, y) => (ctx.flyable || walkable)(ax, az, bx, bz, y, PET_HEIGHT, cave);
    };
    // A relocation may put the authored trailing spot inside a wall or off an edge.
    // Try that spot, the owner's feet, then a bounded ring; never publish invalid ground.
    const placePet = (cave, tx, tz, feet, heading, spots = 10) => {
      const pet = cave.pet, p = cave.root.position;
      for (let i = 0; i < spots; i++) {
        const angle = heading + (i - 2) * Math.PI / 4;
        const x = i === 0 ? tx : i === 1 ? p.x : p.x + Math.sin(angle) * 1.2;
        const z = i === 0 ? tz : i === 1 ? p.z : p.z + Math.cos(angle) * 1.2;
        const y = groundAt(x, z, feet + PET_STEP, feet + PET_STEP, cave);
        if (!Number.isFinite(y) || y < -100 || !walkable(x, z, x, z, y, PET_HEIGHT, cave) || keptOff(pet, x, z, y)) continue;
        if (pet.reptile) BL.reptileGait.release(pet.reptile);
        landHop(pet.hop);
        pet.x = x; pet.z = z; pet.feet = y; pet.heading = heading; pet.warm = true;
        return true;
      }
      pet.warm = false;
      return false;
    };
    // The hat ride's own modes, after the heel's 0 and the fall's 2 (1, flight beside the owner, is never used): 3 the
    // leap up, 4 on the hat, 5 the hop down. The hop goes to the heel's side when the way there is clear at the hat's
    // height (else the other side, else straight down) and hands over to the fall, which lands only on checked ground.
    // Off a resting owner the heel's spot means nothing and the bed itself is the ground under the hop, so a scene with a
    // bed (`ctx.petLanding`) names the checked spot beyond it to hop to, and the hop leaves the bed without asking it.
    // True while the ride poses the pet this frame.
    const rideHat = (cave, dt, equipped, tx, tz, resting) => {
      const pet = cave.pet, ride = pet.ride, node = pet.node, r = cave.root, p = node.position;
      const kind = resting ? 2 : equipped ? 1 : 0;
      if ((pet.mode === 3 || pet.mode === 4) && !kind) {
        const feet = p.y - cave.baseY - pet.lift, mx = 2 * r.position.x - tx, mz = 2 * r.position.z - tz;
        const off = ride.kind === 2 && ctx.petLanding ? ctx.petLanding(p.x, p.z) : null;
        const side = off ? 0 : pet.clear(r.position.x, r.position.z, tx, tz, feet) ? 1 : pet.clear(r.position.x, r.position.z, mx, mz, feet) ? -1 : 0;
        ride.sx = p.x; ride.sy = p.y; ride.sz = p.z; ride.t = 0; ride.vy = HAT_RIDE.hopUp; ride.free = !!off;
        ride.ex = off ? off.x : side > 0 ? tx : side < 0 ? mx : p.x; ride.ez = off ? off.z : side > 0 ? tz : side < 0 ? mz : p.z;
        node.quaternion = null; node.cameraHidden = false;
        node.rotation.x = pet.pitch; node.rotation.z = 0;
        node.rotation.y = Math.atan2(ride.ex - p.x, ride.ez - p.z);
        pet.mode = 5; ride.kind = 0;
      } else if (kind && (pet.mode !== 3 && pet.mode !== 4 || kind !== ride.kind)) {
        ride.sx = p.x; ride.sy = p.y; ride.sz = p.z;
        ride.t = pet.warm && node.visible && !CALM.matches ? 0 : 1;
        ride.angle = Math.atan2(p.x - r.position.x, p.z - r.position.z) - r.rotation.y;
        pet.mode = 3; ride.kind = kind; ride.yaw = 0;
      }
      if (pet.mode === 5) {
        if (!(dt > 0)) return true;
        ride.t = Math.min(1, ride.t + dt / HAT_RIDE.hop);
        const feet = p.y - cave.baseY - pet.lift, nx = ride.sx + (ride.ex - ride.sx) * ride.t, nz = ride.sz + (ride.ez - ride.sz) * ride.t;
        if (ride.free || pet.clear(p.x, p.z, nx, nz, feet)) { p.x = nx; p.z = nz; } else { ride.sx = ride.ex = p.x; ride.sz = ride.ez = p.z; }
        p.y += ride.vy * dt; ride.vy -= BL.pilot.WALK.gravity * dt;
        if (ride.t < 1 && p.y - cave.baseY - pet.lift > groundAt(p.x, p.z, feet, feet, cave)) return true;
        pet.x = p.x; pet.z = p.z; pet.feet = Math.max(p.y - cave.baseY - pet.lift, feet); pet.heading = node.rotation.y;
        pet.fall = Math.min(0, ride.vy); pet.stuck = 0; pet.warm = true; pet.mode = 2;
        return false;
      }
      if (pet.mode !== 3 && pet.mode !== 4) return false;
      seatRider(cave, pet.mode === 4 ? dt : 0);
      // The stomach companion stays visible when the owner looks down in first person.
      node.cameraHidden = !resting && cave.parts.head.cameraHidden;
      if (pet.mode === 3) {
        ride.t = Math.min(1, ride.t + Math.max(0, dt) / HAT_RIDE.leap);
        const k = ease.inOutQuad(ride.t), arc = 4 * ride.t * (1 - ride.t) * 0.6;
        p.x = ride.sx + (p.x - ride.sx) * k; p.y = ride.sy + (p.y - ride.sy) * k + arc; p.z = ride.sz + (p.z - ride.sz) * k;
        if (ride.t >= 1) pet.mode = 4;
      }
      pet.warm = true;
      return true;
    };
    const updatePet = (cave, dt, resting = undefined) => {
      const pet = cave.pet;
      if (cave.petAway) { pet.node.visible = pet.warm = false; return; }
      if (ctx.deckAt) carryPet(cave);
      if ((pet.drive || pet.remote) && cave.root.visible) {
        pet.node.visible = true;
        BL.petControl.update(cave, dt, ctx.ceilingAt);
      } else followPet(cave, dt, resting);
      if (!pet.jets && pet.pack.visible) showJetFuel(pet.pack, cave.jetFuel);
      if (pet.python) pet.python.update(dt);
      if (pet.arriving) BL.petPresence.arrive(pet);
      if (ctx.deckAt) boardPet(cave);
    };
    const followPet = (cave, dt, resting) => {
      const seat = cave.camp?.seat;
      if (resting === undefined) resting = !!(seat?.kind === "hammock" && !seat.entry && !seat.exit && !seat.fall);
      const pet = cave.pet, r = cave.root, node = pet.node;
      node.visible = r.visible;
      if (!r.visible) {
        pet.warm = false; pet.mode = 0; pet.pack.visible = pet.flame.visible = false;
        resetPetRun(pet);
        if (pet.ride) { pet.ride.kind = 0; node.quaternion = null; node.cameraHidden = false; }
        return;
      }
      const F = COMPANION_FOLLOW;
      // Its Ooga's move since last frame; a jump further than a frame's walk is a relocation, which leads nothing.
      let mx = r.position.x - pet.ownX, mz = r.position.z - pet.ownZ;
      const my = r.position.y - pet.ownY, relocated = !(Math.abs(mx) + Math.abs(mz) <= F.moved);
      // Standing or sat aboard a ship, its Ooga goes nowhere but with her.
      const aboard = !!pet.deck && !relocated && (!!seat || cave.gait === GAIT.stand);
      if (aboard) mx = mz = 0;
      pet.ownX = r.position.x; pet.ownY = r.position.y; pet.ownZ = r.position.z;
      const longBody = pet.reptile && node.petSize === "large";
      // A fall sets the landing direction while the body rolls. The roll isn't a walk or a turn in place.
      if (relocated || seat?.fall || !pet.warm || !(pet.yaw === pet.yaw)) { pet.yaw = r.rotation.y; pet.realign = false; }
      else if (pet.python || (!pet.reptile && !cave.jet)) {
        // A turn in place (notably facing the pile) can change the way a pet looks
        // without sweeping its resting spot around the owner's heels.
        pet.yaw = wrapAngle(pet.yaw + wrapAngle(r.rotation.y - pet.yaw) * Math.min(1, dt * PET_YAW, Math.hypot(mx, mz)));
      } else if (dt > 0) {
        // On a stationary turn the crocodile's wide offset would keep moving after it brakes.
        // Let the target turn at the same rate as its resting pose, keeping the gait's turn cap.
        // Beside a still Ooga it only follows a real turn, so small turns do not keep it shuffling.
        const still = longBody && Math.abs(mx) + Math.abs(mz) < 1e-7;
        const off = wrapAngle(r.rotation.y - pet.yaw);
        if (!still) pet.realign = false;
        else if (Math.abs(off) > PET_REALIGN) pet.realign = true;
        else if (Math.abs(off) < 0.002) pet.realign = false;
        if (!still || pet.realign) pet.yaw = wrapAngle(pet.yaw + off * Math.min(1, dt * (still ? 3 : PET_YAW)));
      }
      const h = pet.yaw, sh = Math.sin(h), ch = Math.cos(h);
      let tx = r.position.x - sh * pet.back + ch * pet.side, tz = r.position.z - ch * pet.back - sh * pet.side;
      // A legged companion keeps off the bed its Ooga is in: its spot is the ground beside the bed.
      const beside = node.legs && !pet.ride && ctx.petLanding && (resting || seat?.kind === "hammock") ? ctx.petLanding(r.position.x, r.position.z, true) : null;
      if (beside) { tx = beside.x; tz = beside.z; }
      if (aboard) {
        const facing = pet.reptile || cave.jet ? h : r.rotation.y;
        if (!pet.berthed || Math.hypot(tx - pet.askX, tz - pet.askZ) > PET_BERTH) { pet.berthX = pet.askX = tx; pet.berthZ = pet.askZ = tz; pet.berthYaw = facing; }
        else if (Math.abs(wrapAngle(facing - pet.berthYaw)) > PET_REALIGN) pet.berthYaw = facing;
        tx = pet.berthX; tz = pet.berthZ;
      }
      pet.berthed = aboard;
      const rug = !pet.hold && ctx.petRug?.(cave);
      const hold = pet.hold || rug || null, rehold = hold !== pet.held && !(hold || pet.held).walk;
      let face = hold ? hold.yaw : aboard ? pet.berthYaw : pet.reptile || cave.jet ? h : r.rotation.y;
      pet.held = hold;
      if (hold) { tx = hold.x; tz = hold.z; }
      else if (pet.reptile?.bask > .05 && !relocated) {
        // Push up on planted feet before turning to follow the departing owner.
        tx = pet.x; tz = pet.z; face = pet.heading;
      }
      pet.reach = Math.max(0.3, pet.halfWidth * node.scale.x);
      if (keptOff(pet, tx, tz, r.position.y - cave.baseY)) {
        if (!pet.keeping || Math.hypot(KEEP.x - pet.keepX, KEEP.z - pet.keepZ) > PET_KEEP_MOVE) {
          // Along the edge, whichever way round is nearer its Ooga's heading.
          pet.keepX = KEEP.x; pet.keepZ = KEEP.z;
          pet.keepYaw = Math.abs(wrapAngle(KEEP.yaw - h)) <= Math.PI / 2 ? KEEP.yaw : wrapAngle(KEEP.yaw + Math.PI);
        }
        pet.keeping = true; tx = pet.keepX; tz = pet.keepZ; face = pet.keepYaw;
      } else pet.keeping = false;
      const feet = r.position.y - cave.baseY;
      // The floor it turns up on: its Ooga's, or a held spot's own, where that is the only place it may.
      const apart = !!hold && hold.y !== undefined, level = apart ? hold.y : feet, spots = apart ? 1 : 10;
      const equipped = !rug && !!cave.jet, powered = equipped && !cave.jetRecovering && cave.jetFuel > 0 && (cave.jet.thrust || cave.jet.power > 0);
      const ownerFloor = groundAt(r.position.x, r.position.z, feet, feet, cave);
      // A tap can end thrust well below 1.2 m. Keep the crocodile flying through the rest of the climb.
      const coasting = longBody && pet.mode === 1 && cave.hopV > 0;
      const airborne = equipped && feet > ownerFloor + (powered || coasting ? 0.02 : 1.2);
      // A pet riding the hat never wears its own little jetpack.
      pet.pack.visible = equipped && !pet.ride && !pet.python;
      if (pet.ride) {
        if (rideHat(cave, dt, equipped, tx, tz, !rug && resting)) {
          const ride = pet.ride;
          if (pet.reptile) {
            const hoppingDown = pet.mode === 5;
            const drape = hoppingDown ? pet.reptile.perched : ride.kind === 1;
            BL.reptileGait.release(pet.reptile, drape && ride.seat.tailBend, hoppingDown ? 1 - ride.t : ride.t);
          }
          resetPetRun(pet);
          return;
        }
      } else if (!pet.python && airborne && (powered || cave.hopV >= -0.05)) pet.mode = 1;
      else if (pet.mode === 1) { pet.mode = 2; pet.fall = Math.min(0, cave.hopV); }
      if (pet.mode && !(dt > 0)) return;
      if (pet.mode && dt > 0) {
        if (pet.reptile) BL.reptileGait.release(pet.reptile);
        landHop(pet.hop);
        resetPetRun(pet);
        pet.down = 0;
        if (!pet.warm) {
          if (!pet.clear(r.position.x, r.position.z, tx, tz, feet + 0.4)) { node.visible = false; return; }
          pet.x = tx; pet.z = tz; pet.feet = feet + 0.4; pet.warm = true;
        }
        if (pet.mode === 1) {
          const fx = r.position.x + ch * (pet.side < 0 ? -F.side : F.side), fz = r.position.z - sh * (pet.side < 0 ? -F.side : F.side);
          const ahead = relocated ? 0 : Math.max(0, 1 / (COMPANION_FLIGHT.gain * dt) - 1), far = Math.hypot(fx - pet.x, fz - pet.z);
          if ((relocated || far > F.far || (pet.lag += dt) > F.held) && pet.clear(r.position.x, r.position.z, fx, fz, feet)) {
            pet.x = fx; pet.z = fz; pet.feet = feet; pet.speed = 0; pet.lag = 0;
          }
          pet.y = pet.feet;
          flyCompanion(pet, fx + mx * ahead, feet + F.up + my * ahead, fz + mz * ahead, dt, pet.floorAt, pet.clear);
          if (far < 4 || Math.hypot(fx - pet.x, fz - pet.z) < far - dt) pet.lag = 0;
          pet.feet = pet.y;
        } else {
          // Falling with its Ooga, it keeps up with its Ooga's drift across.
          if (!relocated && feet > ownerFloor + 0.02 && (mx || mz) && pet.clear(pet.x, pet.z, pet.x + mx, pet.z + mz, pet.feet)) { pet.x += mx; pet.z += mz; }
          const floor = groundAt(pet.x, pet.z, pet.feet, pet.feet, cave);
          const next = Math.max(floor, pet.feet + pet.fall * dt - 0.5 * BL.pilot.WALK.gravity * dt * dt);
          pet.fall -= BL.pilot.WALK.gravity * dt;
          let clear = Number.isFinite(next), y = pet.feet;
          while (clear && y > next) { y = Math.max(next, y - 0.2); clear = pet.clear(pet.x, pet.z, pet.x, pet.z, y); }
          if (clear && floor > -100) { pet.feet = next; pet.stuck = 0; }
          else pet.stuck += dt;
          if (clear && pet.feet <= floor + 0.001 && walkable(pet.x, pet.z, pet.x, pet.z, floor, PET_HEIGHT, cave)) { pet.mode = 0; pet.fall = 0; }
          // DSB's bounded recovery: a blocked landing may relocate only to checked ground.
          else if (pet.stuck > 1.5 && feet <= ownerFloor + PET_STEP && placePet(cave, tx, tz, feet, h)) { pet.mode = 0; pet.stuck = pet.fall = 0; }
        }
        pet.flame.visible = equipped && pet.mode === 1;
        pet.flame.scale.y = 0.7 + Math.sin(pet.phase * 10) * 0.3;
        node.position.x = pet.x; node.position.z = pet.z; node.position.y = cave.baseY + pet.feet + pet.lift;
        node.rotation.y = pet.heading; node.rotation.z = 0;
        if (pet.flame.visible && !cave.ghostTrack && ctx.fx && (pet.puff -= dt) <= 0) {
          pet.puff = PET_PUFF;
          const k = node.scale.y, pack = pet.pack, jets = pet.jets, sin = Math.sin(pet.heading), cos = Math.cos(pet.heading);
          let side = 0, back = pack.position.z * k - 0.12, height = pack.position.y * k;
          if (jets) {
            // Take turns so four outlets still cost one spark per puff.
            const size = pack.scale.x;
            side = (pet.outlet & 1 ? jets.side : -jets.side) * size * node.scale.x;
            back = (pack.position.z + (jets.centre + (pet.outlet & 2 ? jets.along : -jets.along)) * size) * node.scale.z;
            height -= (jets.drop + 0.12 * pet.flame.scale.y) * pack.scale.z * k;
            pet.outlet = (pet.outlet + 1) & 3;
          }
          ctx.fx.burst(node.position.x + sin * back + cos * side, node.position.y + height, node.position.z + cos * back - sin * side, 1, JET_SPARKS, 0.8, cave);
        }
        if (node.legs) {
          pet.wag += dt;
          if (pet.mode === 1) poseQuadruped(node, QUAD_GAIT.flyFront, QUAD_GAIT.flyHind, 0, Math.sin(pet.wag * 7) * 0.25, 0.35);
          else poseQuadruped(node, QUAD_GAIT.landFront, QUAD_GAIT.landHind, 0, 0, 0);
        }
        return;
      }
      pet.flame.visible = false;
      // A grounded pet stays where it is while its owner aims from a fixed spot.
      // A scene's assigned mark, a landing or a relocation still gets its normal placement.
      const planted = dt > 0 && cave.weapon?.aiming && pet.warm && !rehold && !hold && !seat && !resting && !beside
        && Math.abs(mx) + Math.abs(my) + Math.abs(mz) < 1e-7;
      if (planted) { tx = pet.x; tz = pet.z; pet.speed = 0; }
      const dx = tx - pet.x, dz = tz - pet.z, d = Math.hypot(dx, dz);
      let moving = false, distance = 0, snap = d > PET_SNAP, along = 0;
      const large = !!pet.reptile || pet.runHeight * node.scale.y >= RUN.height && pet.runLength * node.scale.z >= RUN.length;
      // Pythons and hoppers share the dog's catch-up pace, but drive their own wave or hops from actual travel.
      const canRun = (large || !!pet.python || !!pet.hop) && !hold && !resting && !seat && !beside && !airborne;
      // Found standing where it is kept off (landed there, or the ground came to it), it turns up at its spot.
      const reset = !pet.warm || relocated || rehold || keptOff(pet, pet.x, pet.z, pet.feet);
      pet.lag = 0;
      if (canRun && !reset && dt > 0) {
        // Measure what this rig actually did, so remote interpolated bodies do not need the driver's key state.
        const walk = BL.pilot.WALK.speed;
        pet.ownerPace += (Math.min(walk * 2, Math.hypot(mx, mz) / dt) - pet.ownerPace) * Math.min(1, dt * 9);
        pet.ownerRunning = pet.ownerPace > walk * (pet.ownerRunning ? 1.045 : 1.12);
        // A long reptile's eased follow gap at walking speed is about 1.5 m. Let it
        // switch back to walking once it has closed that gap after a turn or sprint.
        const caughtUp = longBody ? 1.8 : RUN.stop;
        pet.running = pet.ownerRunning || d > (pet.running ? caughtUp : RUN.start);
        along = d > 0.12 ? Math.max(0, (mx * dx + mz * dz) / (d * dt)) : 0;
        // A real relocation is still immediate. A normal follow gap gets a chance while the pet is closing it.
        pet.runDelay = d > PET_SNAP && d >= pet.previousGap - 0.01 ? pet.runDelay + dt : 0;
        pet.previousGap = d;
        snap = d > PET_SNAP + RUN.beyond || (d > PET_SNAP && pet.runDelay > RUN.settle);
      } else if (!canRun || reset) resetPetRun(pet);
      else snap = d > PET_SNAP + RUN.beyond;
      if (reset || snap) {
        resetPetRun(pet);
        if (!placePet(cave, tx, tz, level, face, spots)) { node.visible = false; return; }
        pet.speed = pet.stuck = 0; pet.course = pet.heading;
      } else if (dt > 0) {
        // Easing into a speed that falls as it nears its spot, and turning toward it as it goes.
        let atRest = false;
        const cap = canRun ? (pet.running ? RUN.sprint : RUN.walk) : F.run;
        if (longBody) {
          // A long muzzle exaggerates every correction. Follow the gap smoothly even with sampled
          // owner poses, braking into tight turns so the pet never circles its stopping point.
          const bearing = Math.atan2(dx, dz), turn = d > PET_ARRIVE ? wrapAngle(bearing - pet.heading) : 0;
          if (d > PET_ARRIVE && d < PET_SIDESTEP && pet.speed < 1.5 && Math.abs(turn) > 1) {
            // A short gap off to its side or behind: step across to it facing its Ooga's way, never wheeling round.
            pet.course = bearing;
            pet.heading += clamp(wrapAngle(face - pet.heading) * (1 - Math.exp(-6 * dt)), -2 * dt, 2 * dt);
            pet.speed += (Math.min(0.8, (d - 0.08) * 3) - pet.speed) * (1 - Math.exp(-12 * dt));
          } else {
            pet.heading += clamp(turn * (1 - Math.exp(-12 * dt)), -4.5 * dt, 4.5 * dt);
            const want = d <= PET_ARRIVE ? 0 : Math.min(cap, (d - 0.08) * 5.5) * Math.max(0, Math.cos(turn));
            pet.speed += (want - pet.speed) * (1 - Math.exp(-17 * dt));
            // Arrived, it brakes along the way it was going rather than its heading, which may face away.
            if (d > PET_ARRIVE) pet.course = pet.heading;
          }
        } else {
          // Stop at the mark, then leave a little room for the target to settle as an NPC
          // turns at the pile. A seat still needs the pet inside its arrival radius.
          const arrive = pet.speed > 0 ? 0.12 : hold || beside ? PET_ARRIVE - 0.01 : 0.25;
          if (d <= arrive) { pet.speed = 0; atRest = true; }
          else {
            const turn = wrapAngle(Math.atan2(dx, dz) - pet.heading);
            pet.heading += clamp(turn * Math.min(1, dt * F.turn), -7 * dt, 7 * dt);
            pet.course = pet.heading;
            const want = Math.min(cap, along + (d - 0.08) * F.ease) * Math.max(0, Math.cos(turn));
            pet.speed += (want - pet.speed) * Math.min(1, dt * F.accel);
          }
        }
        const pace = pet.hop ? hopSpeed(pet.hop, dt, pet.speed, d, pet.ownerPace, pet.running, !!(hold || beside)) : pet.speed;
        // A hop cut short by a wall stays blocked through the rest of its arc and its pause, all of it time stuck, until
        // it may take off again (`hopSpeed`).
        let blocked = !!pet.hop?.blocked;
        if (pace > 0.01) {
          const step = Math.min(pace * dt, d), nx = pet.x + Math.sin(pet.course) * step, nz = pet.z + Math.cos(pet.course) * step;
          const floor = groundAt(nx, nz, pet.feet + PET_STEP, pet.feet + PET_STEP, cave);
          if (Number.isFinite(floor) && Math.abs(floor - pet.feet) <= PET_STEP
            && walkable(pet.x, pet.z, nx, nz, pet.feet, PET_HEIGHT, cave)
            && walkable(nx, nz, nx, nz, floor, PET_HEIGHT, cave) && !keptOff(pet, nx, nz, floor)) {
            pet.x = nx; pet.z = nz; distance = step; moving = true;
            pet.feet = floor; pet.stuck = 0; blocked = false;
            if (pet.hop) pet.hop.blocked = false;
          } else { blocked = true; pet.speed = 0; }
        }
        if (blocked) {
          // A running companion gets longer to recover before using the checked placement by its owner.
          if (pet.hop) { pet.hop.v = 0; pet.hop.blocked = true; }
          // Her rail or her mast in the way of its place on the deck: it stays where it got to.
          if (aboard && !hold && Math.hypot(r.position.x - pet.x, r.position.z - pet.z) <= F.behind) { pet.berthX = pet.x; pet.berthZ = pet.z; }
          if ((pet.stuck += dt) > (canRun ? RUN.blocked : F.stuck)
            && (hold?.walk || Math.hypot(r.position.x - pet.x, r.position.z - pet.z) > F.behind)
            && placePet(cave, tx, tz, level, face, spots)) {
            pet.stuck = 0;
            resetPetRun(pet);
          }
        }
        // At its spot and still, it turns the way its Ooga faces (or the way a held spot says).
        if (!pet.python && !planted && (longBody ? d < PET_ARRIVE && pet.speed < 0.2 : atRest)) {
          const turn = wrapAngle(face - pet.heading) * Math.min(1, dt * 3);
          pet.heading += clamp(turn, -4.5 * dt, 4.5 * dt);
        }
      }
      // A paused gait keeps its lateral offset, too.
      if (longBody && !reset && !snap && !(dt > 0)) return;
      // Kept from its spot by the bed (up on the cloth, a step too high to come down), it turns up there.
      pet.wait = beside && !moving && d > PET_ARRIVE ? pet.wait + Math.max(0, dt) : 0;
      if (pet.wait > 0.6 && placePet(cave, tx, tz, level, face, spots)) pet.wait = 0;
      node.position.x = pet.x; node.position.z = pet.z;
      node.rotation.y = pet.heading;
      if (dt > 0) {
        const mix = canRun && pet.running ? clamp(distance / (dt * 4), 0, 1) : 0;
        pet.runMix += (mix - pet.runMix) * Math.min(1, dt * 9);
        pet.step += distance * (large ? lerp(RUN.walkStride, RUN.stride, pet.runMix) : node.legs ? QUAD_GAIT.stride : 9);
      }
      if (node.legs) {
        // On its four legs it walks as DSB's dogs do, rather than the legless pet's bob and roll. A frame with no time
        // in it (a pause) holds the last pose rather than reading the pet as standing.
        if (!(dt > 0)) return;
        const walk = moving ? Math.min(1, pet.speed / QUAD_GAIT.pace) : 0;
        pet.wag += dt;
        // A study rug seats the pet. A personal cushion uses the lying pose
        // beside a hammock, even at zero height. Only lift the drawn body.
        const arrived = !moving && d < PET_ARRIVE, sits = !!hold?.sit && arrived;
        const lies = rug?.cushion !== undefined ? arrived : resting && !moving;
        pet.down += ((lies || sits ? 1 : 0) - pet.down) * Math.min(1, dt * QUAD_GAIT.settle);
        pet.sit += ((sits ? 1 : 0) - pet.sit) * Math.min(1, dt * QUAD_GAIT.settle);
        const down = pet.down, sit = Math.min(pet.sit, down), lie = down - sit;
        const lift = rug?.cushion ? rug.cushion * clamp((.5 - d) / (.5 - PET_ARRIVE), 0, 1) : 0;
        const run = pet.runMix * (1 - down), phase = pet.step;
        if (pet.reptile) {
          const settled = rug?.door && !moving && d < PET_ARRIVE && Math.abs(wrapAngle(face - pet.heading)) < .08;
          BL.reptileGait.pose(cave, distance, dt, settled ? rug : null, ctx.rugVisitor);
          node.position.y += lift;
          return;
        }
        if (pet.hop) {
          // Aloft it arcs and stretches out; on the ground it crouches, and lies or sits down as any legged pet does.
          const hop = pet.hop, a = hop.air > 0 ? hop.t : -1, up = 1 - down;
          const front = a >= 0 ? lerp(HOP.launchFront, HOP.reachFront, a) : HOP.sitFront;
          const hind = a >= 0 ? lerp(HOP.kick, HOP.trail, a) : HOP.sitHind;
          node.position.y = cave.baseY + pet.feet + pet.lift + (a >= 0 ? 4 * hop.high * a * (1 - a) : -HOP.crouch * pet.drop) * up
            - lie * pet.drop - sit * 0.5 * pet.drop;
          node.rotation.z = 0; node.rotation.x = pet.pitch + (a >= 0 ? -HOP.tilt * Math.cos(Math.PI * a) : 0) * up - 0.4 * sit;
          poseQuadruped(node, front * up + QUAD_GAIT.lieFront * lie + 0.35 * sit, hind * up + QUAD_GAIT.lieHind * down, 0, Math.sin(pet.wag * 7) * 0.25 * up, 0);
          return;
        }
        const bound = (0.5 + 0.5 * Math.cos(phase)) * RUN.bob;
        node.position.y = cave.baseY + pet.feet + pet.lift + lift
          + lerp(Math.abs(Math.cos(phase)) * QUAD_GAIT.bob * walk, bound, run) - lie * pet.drop - sit * 0.5 * pet.drop;
        node.rotation.z = 0; node.rotation.x = pet.pitch - 0.4 * sit;
        poseQuadruped(node, QUAD_GAIT.lieFront * lie + 0.35 * sit, QUAD_GAIT.lieHind * down, Math.sin(phase) * QUAD_GAIT.swing * walk * (1 - down), Math.sin(pet.wag * 7) * 0.25 * (1 - 0.6 * down), 0);
        if (run > 0.001) {
          // Gather the front pair, then the rear pair, with a slight lead step rather than the walk's diagonal swing.
          for (let i = 0; i < 4; i++) {
            const leg = node.legs[i], front = i < 2;
            leg.rotation.x = lerp(leg.rotation.x, (front ? -0.12 : 0.18) + 1.02 * Math.sin(phase + (front ? 0 : 2.65) + (i & 1) * 0.48), run);
          }
        }
        return;
      }
      node.position.y = cave.baseY + pet.feet + pet.lift + (moving ? Math.abs(Math.sin(pet.step)) * 0.08 : 0);
      node.rotation.z = moving ? Math.sin(pet.step) * 0.08 : 0;
    };
    // Transfer a grounded follower across a topology change. The fresh rig finds its first contacts here.
    const resume = (pet, old) => {
      if (!old?.warm || !pet || old.mode || !(old.reptile || pet.reptile)) return;
      pet.x = old.x; pet.z = old.z; pet.feet = old.feet; pet.heading = old.heading;
      pet.ownX = old.ownX; pet.ownY = old.ownY; pet.ownZ = old.ownZ;
      pet.speed = old.speed; pet.warm = true; pet.hold = old.hold; pet.held = old.held;
    };
    return { attach: attachPet, update: updatePet, resume };
  };
  const JET_SPARKS = [models.particleGeometry("#ffb13b", 0.09, 1), models.particleGeometry("#f3efe4", 0.07, 0.6)];
  const LAND_DUST = [models.particleGeometry("#a3874f", 0.1, 0)];
  // Sparks out of a jetpack, `power` (1 to 3) a puff every JET_PUFF: from the pack, or from both soles of a body whose
  // rockets are in its feet (`soleSparks`, also its rocket jump's). Every page sparks every body it draws: its own
  // crew's, and other players' copies (remote-players.js). The burst names the body it came from, so the room's NPC
  // stream (npc-sync.js) passes on an NPC's sparks alone.
  const soleSparks = (fx, cave, power) => {
    const p = cave.root.position, side = Math.min(0.20, cave.traits.height * 2.5 / 16), yaw = cave.root.rotation.y;
    const dx = Math.cos(yaw) * side, dz = -Math.sin(yaw) * side;
    fx.burst(p.x - dx, p.y - cave.baseY + 0.04, p.z - dz, power, JET_SPARKS, 1.1, cave);
    fx.burst(p.x + dx, p.y - cave.baseY + 0.04, p.z + dz, power, JET_SPARKS, 1.1, cave);
  };
  const jetSparks = (fx, cave, power) => {
    if (cave.traits.footRockets) { soleSparks(fx, cave, power / 2); return; }
    const p = cave.root.position;
    fx.burst(p.x, p.y + 0.12, p.z, power, JET_SPARKS, 1.1, cave);
  };
  // A pet's little jetpack sparks as DSB's adopted dogs' do: one spark every PET_PUFF, just behind its pack.
  const PET_PUFF = 0.08;

  const BURN_FLAMES = [models.particleGeometry("#ff8a2a", 0.14, 1), models.particleGeometry("#ffc148", 0.12, 1)];
  const BURN_SMOKE = models.particleGeometry("#70685f", 0.18, 0);
  const ROLL_SECONDS = 3, SOOT_SECONDS = 10, EMBER_HEAT_SECONDS = 4;
  // STEP is a drop deeper than a step, mirroring the hub's STEP_MAX.
  const STEP = WALK.step;
  const YAWN_DUR = 2.4;
  const REACH = 1.6;
  const MUZZLE = new Float32Array(3);
  const meleeExtremes = (geometry) => {
    const verts = geometry.verts, points = new Uint32Array(6);
    for (let i = 3; i < verts.length; i += 3) for (let axis = 0; axis < 3; axis++) {
      if (verts[i + axis] < verts[points[axis * 2] + axis]) points[axis * 2] = i;
      if (verts[i + axis] > verts[points[axis * 2 + 1] + axis]) points[axis * 2 + 1] = i;
    }
    return points;
  };
  const GUN_ARM = math.quat.create(), GUN_GRIP = math.quat.create(), GUN_SWAP_TARGET = math.quat.create(), GUN_SIGHT = math.quat.create();
  const MELEE_REST_ARM = math.quat.create(), MELEE_REST_CLUB = math.quat.create(), MELEE_REST_GRIP = new Float64Array(3);
  const AXE_FORWARD_ROTATION = math.quat.create(), AXE_UPRIGHT_ROTATION = math.quat.create(), AXE_ARM_INVERSE = math.quat.create();
  math.quat.fromEuler(AXE_FORWARD_ROTATION, 0, Math.PI / 2, Math.PI / 2);
  math.quat.fromEuler(AXE_ARM_INVERSE, -0.26, 0, 0);
  math.quat.multiply(AXE_FORWARD_ROTATION, AXE_ARM_INVERSE, AXE_FORWARD_ROTATION);
  math.quat.fromEuler(AXE_UPRIGHT_ROTATION, 0, Math.PI / 2, 0);
  const FINGER_INVERSE = math.quat.create(), FINGER_TARGET = math.quat.create();
  const CLUB_SLING_TILT = -0.3, CLUB_SLING_ANGLE = -0.8, CLUB_SLICES = 8;
  const CLUB_ROTATION = math.quat.create(), CLUB_POINT = new Float64Array(3);
  const CLUB_AXES = new Float64Array(9);
  const CLUB_FIT = { x: 0, y: 0, z: 0, ex: 0, ey: 0, ez: 0, hx: 0, hy: 0, hz: 0, lo: 0, hi: 0, side: false, axes: new Float64Array(9) };
  // Cache the diagonal club's profile once. Separate height strips let its
  // handle lie against the back without its wider head entering the hair.
  const clubSlingProfile = (geometry) => {
    const verts = geometry.verts, profile = new Float64Array(CLUB_SLICES * 6);
    let bottom = Infinity, top = -Infinity;
    for (let i = 0; i < verts.length; i += 3) {
      bottom = Math.min(bottom, verts[i + 1]); top = Math.max(top, verts[i + 1]);
    }
    for (let i = 0; i < CLUB_SLICES; i++) {
      const k = i * 6;
      profile[k] = Infinity; profile[k + 1] = -Infinity;
      profile[k + 2] = lerp(bottom, top, i / CLUB_SLICES);
      profile[k + 3] = lerp(bottom, top, (i + 1) / CLUB_SLICES);
      profile[k + 4] = Infinity; profile[k + 5] = -Infinity;
    }
    const cursor = geometry.compactGeometry ? BL.compactGeometry.createCursor(geometry) : null;
    const ids = [];
    for (let f = 0, count = geometry.faces.length; f < count; f++) {
      // Copied out of the cursor once a face: every slice below reads them again.
      const from = (cursor ? BL.compactGeometry.readFace(geometry, f, cursor) : geometry.faces[f]).i;
      ids.length = from.length;
      for (let i = 0; i < ids.length; i++) ids[i] = from[i];
      for (let k = 0; k < profile.length; k += 6) {
        const low = profile[k + 2], high = profile[k + 3];
        for (let i = 0; i < ids.length; i++) {
          const a = ids[i] * 3, b = ids[(i + 1) % ids.length] * 3, ay = verts[a + 1], by = verts[b + 1];
          if (ay >= low && ay <= high) {
            profile[k] = Math.min(profile[k], verts[a]); profile[k + 1] = Math.max(profile[k + 1], verts[a]);
            profile[k + 4] = Math.min(profile[k + 4], verts[a + 2]); profile[k + 5] = Math.max(profile[k + 5], verts[a + 2]);
          }
          for (let edge = 0; edge < 2; edge++) {
            const boundary = edge ? high : low;
            if ((ay < boundary) === (by < boundary)) continue;
            const t = (boundary - ay) / (by - ay), x = lerp(verts[a], verts[b], t), z = lerp(verts[a + 2], verts[b + 2], t);
            profile[k] = Math.min(profile[k], x); profile[k + 1] = Math.max(profile[k + 1], x);
            profile[k + 4] = Math.min(profile[k + 4], z); profile[k + 5] = Math.max(profile[k + 5], z);
          }
        }
      }
    }
    return profile;
  };
  const clubSlingAxes = (club) => {
    math.quat.fromEuler(CLUB_ROTATION, club.rotation.x, club.rotation.y, club.rotation.z);
    const q = club.quaternion || CLUB_ROTATION;
    for (let i = 0; i < 3; i++) {
      math.quat.rotateVec(CLUB_POINT, q, i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0);
      CLUB_AXES[i * 3] = CLUB_POINT[0]; CLUB_AXES[i * 3 + 1] = CLUB_POINT[1]; CLUB_AXES[i * 3 + 2] = CLUB_POINT[2];
    }
  };
  // Intersect the placement interval on each separating axis. The rear (or
  // left-hip) endpoint touches the oriented body bounds as the body turns.
  const clubFitAxis = (x, y, z) => {
    const f = CLUB_FIT, a = f.axes, c = CLUB_AXES;
    const radius = f.ex * Math.abs(x * c[0] + y * c[1] + z * c[2])
      + f.ey * Math.abs(x * c[3] + y * c[4] + z * c[5])
      + f.ez * Math.abs(x * c[6] + y * c[7] + z * c[8])
      + f.hx * Math.abs(x * a[0] + y * a[1] + z * a[2])
      + f.hy * Math.abs(x * a[3] + y * a[4] + z * a[5])
      + f.hz * Math.abs(x * a[6] + y * a[7] + z * a[8]);
    const distance = f.x * x + f.y * y + f.z * z;
    const direction = f.side ? x : z;
    if (Math.abs(direction) < 1e-9) return Math.abs(distance) <= radius;
    const lo = (-radius - distance) / direction, hi = (radius - distance) / direction;
    f.lo = Math.max(f.lo, Math.min(lo, hi)); f.hi = Math.min(f.hi, Math.max(lo, hi));
    return f.lo <= f.hi;
  };
  const clubRearContact = (cave, node, bounds, side = false) => {
    const club = cave.parts.club, profile = cave.clubSlingProfile, scale = node.scale, p = node.position, f = CLUB_FIT;
    f.side = side;
    math.quat.fromEuler(CLUB_ROTATION, node.rotation.x, node.rotation.y, node.rotation.z);
    const q = node.quaternion || CLUB_ROTATION;
    math.quat.rotateVec(CLUB_POINT, q, bounds.center[0] * scale.x, bounds.center[1] * scale.y, bounds.center[2] * scale.z);
    const yaw = node.poseYaw - club.poseYaw, sr = Math.sin(yaw), cr = Math.cos(yaw);
    const x = p.x + CLUB_POINT[0], z = p.z + CLUB_POINT[2];
    const cx = x * cr + z * sr, cy = p.y + CLUB_POINT[1], cz = z * cr - x * sr;
    f.hx = (bounds.max[0] - bounds.min[0]) * scale.x / 2;
    f.hy = (bounds.max[1] - bounds.min[1]) * scale.y / 2;
    f.hz = (bounds.max[2] - bounds.min[2]) * scale.z / 2;
    for (let i = 0; i < 3; i++) {
      math.quat.rotateVec(CLUB_POINT, q, i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0);
      f.axes[i * 3] = CLUB_POINT[0] * cr + CLUB_POINT[2] * sr; f.axes[i * 3 + 1] = CLUB_POINT[1];
      f.axes[i * 3 + 2] = CLUB_POINT[2] * cr - CLUB_POINT[0] * sr;
    }
    let depth = Infinity;
    for (let k = 0; k < profile.length; k += 6) {
      const x = (profile[k] + profile[k + 1]) / 2, y = (profile[k + 2] + profile[k + 3]) / 2, z = (profile[k + 4] + profile[k + 5]) / 2;
      f.x = (side ? 0 : club.position.x) + CLUB_AXES[0] * x + CLUB_AXES[3] * y + CLUB_AXES[6] * z - cx;
      f.y = club.position.y + CLUB_AXES[1] * x + CLUB_AXES[4] * y + CLUB_AXES[7] * z - cy;
      f.z = (side ? club.position.z : 0) + CLUB_AXES[2] * x + CLUB_AXES[5] * y + CLUB_AXES[8] * z - cz;
      f.ex = (profile[k + 1] - profile[k]) / 2; f.ey = (profile[k + 3] - profile[k + 2]) / 2; f.ez = (profile[k + 5] - profile[k + 4]) / 2;
      f.lo = -Infinity; f.hi = Infinity;
      let intersects = true;
      for (let i = 0; i < 9 && intersects; i += 3) {
        const x = f.axes[i], y = f.axes[i + 1], z = f.axes[i + 2];
        intersects = clubFitAxis(x, y, z) && clubFitAxis(CLUB_AXES[i], CLUB_AXES[i + 1], CLUB_AXES[i + 2]);
        for (let j = 0; j < 9 && intersects; j += 3) {
          const a = CLUB_AXES[j], b = CLUB_AXES[j + 1], c = CLUB_AXES[j + 2];
          intersects = clubFitAxis(y * c - z * b, z * a - x * c, x * b - y * a);
        }
      }
      if (intersects) depth = Math.min(depth, f.lo);
    }
    return depth;
  };
  const SLEEP_COMPRESSION = 0.025, SLEEP_DEEP_COMPRESSION = 0.16;
  const SLEEP_BOUNDS = { min: Infinity, headMin: Infinity, coreMin: Infinity, feetMin: Infinity };
  const SLEEP_BASE = math.quat.create(), SLEEP_TILT = math.quat.create(), SLEEP_INVERSE = math.quat.create();
  const LOOK_ROTATION = math.quat.create();
  const PILLOW_CLIP_A = new Float64Array(48), PILLOW_CLIP_B = new Float64Array(48);
  const PILLOW_FRAME = { x: 0, y: 0, z: 0, sr: 0, cr: 1, minX: 0, maxX: 0, minZ: 0, maxZ: 0, minimum: Infinity, enough: -Infinity };
  const clipHeadToPillow = (node) => {
    if (!node.visible) return;
    const frame = PILLOW_FRAME;
    if (node.geometry) {
      const geometry = node.geometry, verts = geometry.verts, m = node.world;
      const compact = geometry.compactGeometry ? BL.compactGeometry.storageOf(geometry) : null, faces = compact ? null : geometry.faces;
      for (let index = 0, total = compact ? compact.count : faces.length; index < total; index++) {
        const corners = compact ? compact.indices : faces[index].i, from = compact ? compact.offsets[index] : 0;
        let src = PILLOW_CLIP_A, dst = PILLOW_CLIP_B, count = compact ? compact.offsets[index + 1] - from : corners.length;
        // Clipping only cuts between a face's corners, so a face whose lowest corner is no lower than the lowest point
        // found so far cannot lower it.
        let lowest = Infinity;
        for (let i = 0; i < count; i++) {
          const v = corners[from + i] * 3, y = m[1] * verts[v] + m[5] * verts[v + 1] + m[9] * verts[v + 2] + m[13] - frame.y;
          if (y < lowest) lowest = y;
        }
        if (lowest >= frame.minimum) continue;
        for (let i = 0; i < count; i++) {
          const v = corners[from + i] * 3, x = m[0] * verts[v] + m[4] * verts[v + 1] + m[8] * verts[v + 2] + m[12] - frame.x;
          const z = m[2] * verts[v] + m[6] * verts[v + 1] + m[10] * verts[v + 2] + m[14] - frame.z;
          src[i * 3] = x * frame.cr - z * frame.sr;
          src[i * 3 + 1] = m[1] * verts[v] + m[5] * verts[v + 1] + m[9] * verts[v + 2] + m[13] - frame.y;
          src[i * 3 + 2] = x * frame.sr + z * frame.cr;
        }
        for (let edge = 0; edge < 4 && count >= 3; edge++) {
          const axis = edge < 2 ? 0 : 2, sign = edge & 1 ? -1 : 1;
          const bound = edge === 0 ? frame.maxX : edge === 1 ? frame.minX : edge === 2 ? frame.maxZ : frame.minZ;
          let out = 0;
          for (let i = 0; i < count; i++) {
            const a = i * 3, b = ((i + 1) % count) * 3, ai = (src[a + axis] - bound) * sign <= 0, bi = (src[b + axis] - bound) * sign <= 0;
            if (ai) { dst[out * 3] = src[a]; dst[out * 3 + 1] = src[a + 1]; dst[out * 3 + 2] = src[a + 2]; out++; }
            if (ai !== bi) {
              const k = (bound - src[a + axis]) / (src[b + axis] - src[a + axis]);
              dst[out * 3] = lerp(src[a], src[b], k); dst[out * 3 + 1] = lerp(src[a + 1], src[b + 1], k); dst[out * 3 + 2] = lerp(src[a + 2], src[b + 2], k); out++;
            }
          }
          count = out;
          const swap = src; src = dst; dst = swap;
        }
        let area = 0, minimum = Infinity;
        for (let i = 0; i < count; i++) {
          const a = i * 3, b = ((i + 1) % count) * 3;
          area += src[a] * src[b + 2] - src[b] * src[a + 2];
          minimum = Math.min(minimum, src[a + 1]);
        }
        if (Math.abs(area) > 1e-12) frame.minimum = Math.min(frame.minimum, minimum);
        if (frame.minimum < frame.enough) return;
      }
    }
    for (const child of node.children) { clipHeadToPillow(child); if (frame.minimum < frame.enough) return; }
  };
  // `below` asks only whether any face reaches under it: faces above it are passed over, and the first one under it answers.
  const pillowMinimum = (cave, bed, fitting, below = Infinity) => {
    const frame = PILLOW_FRAME, box = bed.collisionBoxes, travel = cave.bedTravel;
    frame.x = fitting ? 0 : bed.x; frame.y = fitting ? -travel.restY : bed.y; frame.z = fitting ? -travel.restZ : bed.z;
    frame.sr = fitting ? 0 : bed.sr; frame.cr = fitting ? 1 : bed.cr;
    frame.minX = box[6]; frame.maxX = box[9]; frame.minZ = box[8]; frame.maxZ = box[11]; frame.minimum = below; frame.enough = below === Infinity ? -Infinity : below;
    clipHeadToPillow(cave.parts.head);
    return frame.minimum;
  };
  const measureSleeper = (node, head, headNode, feet = false, legR, legL) => {
    if (!node.visible) return;
    if (node.geometry) {
      const verts = node.geometry.verts, m = node.world;
      for (let i = 0; i < verts.length; i += 3) {
        const y = m[1] * verts[i] + m[5] * verts[i + 1] + m[9] * verts[i + 2] + m[13];
        if (head) SLEEP_BOUNDS.headMin = Math.min(SLEEP_BOUNDS.headMin, y);
        else {
          SLEEP_BOUNDS.min = Math.min(SLEEP_BOUNDS.min, y);
          if (feet) SLEEP_BOUNDS.feetMin = Math.min(SLEEP_BOUNDS.feetMin, y);
          else SLEEP_BOUNDS.coreMin = Math.min(SLEEP_BOUNDS.coreMin, y);
        }
      }
    }
    for (const child of node.children) measureSleeper(child, head || child === headNode, headNode, feet || child === legR || child === legL, legR, legL);
  };
  // On the back or stomach the pillow can give way completely. Only tilt the body
  // for a large head if it would sink deeper into the mattress than a shoulder.
  const flatSupport = () => Math.min(SLEEP_BOUNDS.coreMin, SLEEP_BOUNDS.headMin + SLEEP_DEEP_COMPRESSION - SLEEP_COMPRESSION);
  const flatSleep = pose => pose === "back" || pose === "stomach";
  const measureSleepPitch = (cave, pitch) => {
    BL.characterPower.rest(cave);
    const scale = cave.parts.torso.scale.y;
    cave.parts.torso.scale.y = 0.985;
    math.quat.fromAxisAngle(SLEEP_TILT, 1, 0, 0, pitch);
    math.quat.multiply(cave.sleepTargetRotation, SLEEP_TILT, SLEEP_BASE);
    cave.root.quaternion = cave.sleepTargetRotation;
    BL.scene.updateWorld(cave.root);
    SLEEP_BOUNDS.min = SLEEP_BOUNDS.headMin = SLEEP_BOUNDS.coreMin = SLEEP_BOUNDS.feetMin = Infinity;
    measureSleeper(cave.root, false, cave.parts.head, false, cave.parts.legR, cave.parts.legL);
    // Fit both ends of the breathing cycle once so it cannot deepen settled mattress compression later.
    cave.parts.torso.scale.y = 1.015;
    BL.scene.updateWorld(cave.parts.torso, cave.root.world);
    measureSleeper(cave.parts.torso, false, cave.parts.head);
    cave.parts.torso.scale.y = scale;
  };
  const setVec = (v, x, y, z) => {
    v.x = x;
    v.y = y;
    v.z = z;
    return v;
  };
  const popNode = (node) => {
    const target = { ...node.scale };
    Object.assign(node.scale, { x: 0.01, y: 0.01, z: 0.01 });
    addTween({
      dur: 0.5, ease: ease.outBack, update: (k) => {
        node.scale.x = target.x * k;
        node.scale.y = target.y * k;
        node.scale.z = target.z * k;
      }
    });
  };
  const addJetGauge = node => {
    if (node.jetFuel) return;
    node.jetFuel = createNode({ geometry: BL.hubModels.jetFuel(), position: { x: 0, y: 0.132, z: 0 }, visible: false });
    addChild(node, node.jetFuel);
  };
  const showJetFuel = (node, level) => {
    const fill = node?.jetFuel;
    if (!fill) return;
    fill.visible = level > 0;
    fill.scale.y = fill.visible ? Math.min(level, 1) : 1;
  };
  // A jetpack on a caveman's back with the flame as its first child: the crew's own, and another player's
  // (remote-players.js). `lift` raises it with the caveman's view.
  const jetpackNode = (root, height, lift, geometry, flameGeometry) => {
    const node = createNode({ position: { x: 0, y: 0.06 * height + lift, z: -0.18 * height }, scale: { x: height, y: height, z: height }, geometry });
    addChild(node, createNode({ geometry: flameGeometry, visible: false }));
    addChild(root, node);
    return node;
  };
  // On a modelled body the pack sits on the back itself; `side` and `depth` on its `jet` are how far it reaches to
  // either side and behind, for what is slung beside it and over it. Shared with other players' copies.
  const seatJetpack = (cave, node, geometry, jet) => {
    addJetGauge(node);
    showJetFuel(node, cave.jetFuel ?? 1);
    if (!cave.modelled) return;
    // Align the cap with the unposed shoulder crown, independent of tank size.
    const bounds = BL.scene.boundsOf(geometry), height = cave.traits.height;
    const size = cave.parts.shinR ? Math.min(1.08, height) : height;
    node.scale.x = node.scale.y = node.scale.z = size;
    const arm = cave.parts.armL;
    node.position.y = arm.position.y + BL.scene.boundsOf(arm.geometry).max[1] * arm.scale.y - bounds.max[1] * size;
    node.position.z = -cave.back - bounds.max[2] * size;
    if (shellRig(cave)) {
      node.position.z += cave.traits.shell.pack * height;
      if (jet) {
        jet.mountY = node.position.y - cave.parts.head.position.y;
        jet.mountZ = node.position.z - cave.parts.head.position.z;
      }
    }
    if (jet) {
      jet.side = bounds.max[0] * size;
      jet.depth = (bounds.max[2] - bounds.min[2]) * size;
    }
  };
  // What other pages need to draw a caveman's jetpack (`net.sendPose`'s `jet`): 1 while worn, plus its flame's power
  // (0 to 3) times 2.
  const jetFlags = (cave) => cave && cave.jet ? 1 | cave.jet.power << 1 : 0;
  // A character's signature: the one move its key plays for it, chosen from what it has, a second form before a gas mask
  // before a second colourway before nunchaku (`SIGNATURES`). `signatureFlags` is what other pages need to show it, sent
  // as the pose's `sg` (net.js): the colourway worn or the form powered up (1), a count of the puffs played (2 to 126,
  // wrapping), and a foot rocket's burn (128), which is no signature but has no other way to reach them. The twirl rides
  // the visual flags.
  // An articulated shell uses the signature slot it already has. Carry its choice between visits on this page.
  let longLegs = false;
  const stretches = cave => shellRig(cave) && cave.traits.shell.extend && !!cave.parts.shinR && !cave.traits.power;
  const SIGNATURES = Object.freeze({ legs: "Grow or shorten legs", power: "Power up or down", puff: "Puff a ₿ from your mask", tint: "Change colourway", twirl: "Twirl nunchaku" });
  // A character's explicit key wins over its reviewed legacy default.
  const SIGNATURE_KEYS = Object.freeze(["b", "c", "k", "o", "u", "z"]);
  const signatureKey = (cave) => {
    const traits = cave?.traits;
    if (SIGNATURE_KEYS.includes(traits?.signatureKey)) return traits.signatureKey;
    return BL.characterLegacy?.get(traits?.name)?.fit?.signatureKey || "b";
  };
  const signatureMatch = (e, cave) => !e.metaKey && !e.ctrlKey && !e.altKey && !!signatureOf(cave) && e.key.toLowerCase() === signatureKey(cave);
  const signatureOf = (cave) => !cave ? null : stretches(cave) ? "legs" : cave.traits.power ? "power" : cave.traits.gasMask ? "puff" : cave.tint ? "tint" : cave.traits.nunchaku ? "twirl" : null;
  // The places past the island share these two: the key's press, asked for after their own keys (true when it was the
  // signature's), and its row in the controls help.
  const signatureKeyDown = (e, crew) => {
    if (!crew || !signatureMatch(e, crew.player)) return false;
    if (!e.repeat) crew.signature();
    return true;
  };
  const signatureHelp = (help, player, touch) => {
    const kind = touch ? null : signatureOf(player);
    if (kind) help.rows.push(BL.controlsHelp.row([signatureKey(player)], SIGNATURES[kind]));
    return help;
  };
  // A sleeper is never powered up: its head would not fit the bed.
  const poweredUp = (cave) => cave.powered && cave.state !== "sleeping";
  const signatureFlags = (cave) => !cave ? 0 : (stretches(cave) ? +BL.appleLegs.extended(cave) : cave.traits.power ? poweredUp(cave) : cave.tintState & 1) | (cave.signatureCount & 63) << 1 | (cave.rocketJumpTime > 0 ? 128 : 0);
  // Every voxel part is paired with its twin both ways, so one pass over the body changes the colourway and a
  // second pass changes it back. `wearTint` puts on the one asked for, on a crew's body or another page's copy.
  const swapTint = (cave) => {
    const tint = cave.tint;
    const visit = (node) => {
      const twin = node.geometry && tint.get(node.geometry);
      if (twin) node.geometry = twin;
      for (let i = 0; i < node.children.length; i++) visit(node.children[i]);
    };
    visit(cave.root);
    cave.headOpen = tint.get(cave.headOpen) || cave.headOpen;
    cave.headClosed = tint.get(cave.headClosed) || cave.headClosed;
    cave.portraitHead = tint.get(cave.portraitHead) || cave.portraitHead;
    cave.parts.head.geometry = cave.state === "sleeping" ? cave.headClosed : cave.headOpen;
  };
  const wearTint = (cave, state) => {
    if (!cave.tint || (cave.tintState | 0) === state) return;
    swapTint(cave);
    cave.tintState = state;
  };
  // Other pages have no seat object. Hide the rifle there too, without
  // changing the player's selection, ammunition or owned equipment.
  const seatStowsGun = cave => cave.camp.seat && (cave.parts.loin?.studyWrap || cave.camp.seat.hearthChair) && !cave.camp.seat.allowWeapons;
  // What other pages need to draw a caveman's weapons (`net.sendPose`'s `weapon`): the one in hand (1 its primary,
  // 2 the gun, 0 neither), 4 while aiming, and the gun's rounds (0 to 31) from bit 3.
  const weaponFlags = (cave) => {
    if (!cave || !cave.weapon) return 0;
    const w = cave.weapon, rounds = w.unlimited ? AMMO_MAX : Math.max(0, Math.min(31, w.ammo | 0));
    if (cave.camp.seat?.beanbag || w.equipped && seatStowsGun(cave)) return rounds << 3;
    return (w.equipped ? 2 : w.primaryEquipped ? 1 : 0) | (w.aiming ? 4 : 0) | rounds << 3;
  };
  // Standing and moving Oogas share one island cylinder, anchored at the
  // feet. Hats, extensions and live swaps change only the measured drawing.
  const PLAY_BODY = Object.freeze({ height: 1.6, radius: 0.3, shoulder: 1.2, reach: 1.6 });
  const playOrigin = (out, cave) => {
    const p = cave.root.position;
    return setVec(out, p.x, p.y - cave.baseY + PLAY_BODY.shoulder, p.z);
  };
  // At the roof the shared cylinder still decides where everyone can fly. Fit the
  // drawing to it with the current head pose, including the hat and any leg lift.
  // The standing pitch envelope would leave a gap even with the head level.
  const crownY = node => {
    if (!node.visible) return -Infinity;
    let top = -Infinity;
    if (node.geometry) {
      const m = node.world, v = node.geometry.verts;
      for (let i = 0; i < v.length; i += 3) top = Math.max(top, m[1] * v[i] + m[5] * v[i + 1] + m[9] * v[i + 2] + m[13]);
    }
    for (let i = 0; i < node.children.length; i++) top = Math.max(top, crownY(node.children[i]));
    return top;
  };
  const flightLift = (cave, ceiling, feet, height, air) => {
    const gap = ceiling - feet - height;
    if (air <= 0 || gap > 1 && !cave.power && ceiling > feet + (cave.visualHeight ?? height)) return 0;
    BL.scene.updateLocal(cave.root);
    BL.scene.updateWorld(cave.parts.head, cave.root.local);
    const top = crownY(cave.parts.head);
    // A tall head meets the roof early. A shorter one closes the remaining
    // distance over the final metre. Never lower the feet through the floor.
    const room = ceiling - top - 0.005;
    return room < 0 ? Math.max(-air, room) : Math.max(0, room - gap) * clamp(1 - gap, 0, 1);
  };
  // Cache the head's full pitch envelope for fitting and presentation.
  const bodyHeightOf = (cave) => {
    BL.scene.updateWorld(cave.root);
    const head = cave.parts.head, pivotY = head.world[13], pivotZ = head.world[14];
    let reach = 0;
    const inspect = (geometry, m) => {
      const verts = geometry.verts;
      for (let i = 0; i < verts.length; i += 3) {
        const y = m[1] * verts[i] + m[5] * verts[i + 1] + m[9] * verts[i + 2] + m[13] - pivotY;
        const z = m[2] * verts[i] + m[6] * verts[i + 1] + m[10] * verts[i + 2] + m[14] - pivotZ;
        reach = Math.max(reach, Math.hypot(y, z));
      }
    };
    const visit = (node) => {
      if (!node.visible) return;
      if (node.geometry) inspect(node.geometry, node.world);
      for (const child of node.children) visit(child);
    };
    visit(head);
    inspect(cave.headClosed, head.world);
    return pivotY + reach;
  };
  // Measured torso width for fitting, previews and water effects.
  const bodyRadiusOf = (cave) => {
    let radius2 = 0;
    const part = cave.parts.torso, verts = part.geometry.verts, m = part.world;
    for (let i = 0; i < verts.length; i += 3) {
      const x = m[0] * verts[i] + m[4] * verts[i + 1] + m[8] * verts[i + 2] + m[12] - cave.root.position.x;
      const z = m[2] * verts[i] + m[6] * verts[i + 1] + m[10] * verts[i + 2] + m[14] - cave.root.position.z;
      radius2 = Math.max(radius2, x * x + z * z);
    }
    return Math.sqrt(radius2);
  };
  const createMagazineModel = () => {
    const model = models.spareMagazine();
    model.handRotation = math.quat.create(); model.armRotation = math.quat.create();
    model.armStart = math.quat.create(); model.armRest = math.quat.create();
    return model;
  };
  // Shared magazine placement changes visual nodes only; local inventory and scene hooks stay with the crew.
  const fullestMagazine = (cave) => {
    const ammo = cave.weapon.spareAmmo;
    let selected = 0;
    for (let i = 1; i < ammo.length; i++) if (ammo[i] > ammo[selected]) selected = i;
    return selected;
  };
  // Mirror the reach after the ammunition changes hands. The glove arrives
  // before the spare lifts, and leaves only after putting the old one away.
  const swapPhase = time => 1 - Math.abs(1 - 2 * time / MAGAZINE_SWAP_TIME);
  const swapEase = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  const hipReach = phase => swapEase(phase / 0.41);
  // The curved spare's lower cap sits 0.045 forward of its upper cap.
  // Align the cap centres vertically while the magazine hangs on the hip.
  const HIP_MAGAZINE_PITCH = Math.atan2(0.045, 0.214);
  // Keep the wide gloves on the wood, clear of the receiver and rear sight.
  // The same anchors start the swap and finish the reload.
  const shellMagazine = (holder, model, index, swapping) => {
    const parts = holder.parts, gun = parts.gun, w = holder.weapon, h = holder.traits.height;
    const node = model.node, q = model.handRotation;
    // The default belt is inside the shell. Keep two fixed slots on the
    // outer hip so exchanging the ammo counts cannot reorder the shells.
    const { rifle: fit, handling } = holder.traits.shell, slot = index ? fit.spare : fit.belt;
    // Leave room for the curved magazine between its centre and the shell.
    const x = (slot[0] + 0.035) * h, y = slot[1] * h, z = slot[2] * h;
    math.quat.fromAxisAngle(q, 1, 0, 0, HIP_MAGAZINE_PITCH);
    node.quaternion = q;
    setVec(node.position, x, y, z);
    setVec(node.scale, h, h, h);
    if (!swapping) return;

    const phase = swapPhase(w.swapTime), reach = hipReach(phase);
    const lift = swapEase((phase - 0.46) / 0.51), k = gun.scale.x * h;
    if (lift > 0) {
      // Sweep out around the cheek, then fit the shell to the receiver.
      math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.1825 * k, 0.0675 * k);
      // The rear slot has farther to travel around the side of the shell.
      const arc = lift * (1 - lift), swing = handling.arc[0] + (index ? 0.27 : 0);
      setVec(node.position, lerp(x, gun.position.x + MUZZLE[0], lift) + swing * h * arc,
        lerp(y, gun.position.y + MUZZLE[1], lift),
        lerp(z, gun.position.z + MUZZLE[2], lift) + handling.arc[1] * h * arc);
      math.quat.slerpTo(q, gun.quaternion, lift);
      const scale = lerp(h, k, lift);
      setVec(node.scale, scale, scale, scale);
    }
    // Trace the empty hand from the actual handguard through a low,
    // outboard arc. Never move the shoulder to make the last bit of reach.
    math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.012 * k, fit.guard * k);
    const sx = gun.position.x + MUZZLE[0];
    const sy = gun.position.y + MUZZLE[1];
    const sz = gun.position.z + MUZZLE[2];
    const arc = reach * (1 - reach);
    reachArm(holder, parts.armL, parts.forearmL, holder.reachL, lerp(sx, node.position.x, reach) + handling.handArc[0] * h * arc,
      lerp(sy, node.position.y, reach) + handling.handArc[1] * h * arc, lerp(sz, node.position.z, reach) + handling.handArc[2] * h * arc, lerp(0.6, 1, reach), -1, 0.2 + lift);
  };
  const broadRifle = cave => cave.modelled && cave.template.traits.bodyShape === "beer-belly" && !shellRig(cave);
  const magazineBeltZ = (holder, index) => holder.parts.legL.position.z
    + (holder.weapon.spareAmmo.length === 2 ? index === fullestMagazine(holder) ? 0.095 : -0.085 : 0) * holder.traits.height;
  const poseMagazine = (holder, index) => {
    if (index >= holder.weapon.spareAmmo.length) {
      const model = holder.magazineModels[index];
      if (model && model.node.parent) {
        removeChild(model.node.parent, model.node);
        return true;
      }
      return false;
    }
    const magazineModel = holder.magazineModels[index];
    const magazineHandRotation = magazineModel.handRotation, magazineArmRotation = magazineModel.armRotation;
    const magazineArmStart = magazineModel.armStart, magazineArmRest = magazineModel.armRest;
    const node = magazineModel.node, loading = (holder.weapon.spareAmmo.length > 0 && holder.weapon.reloadSpare) && holder.weapon.reloadMagazine === index;
    node.visible = !(holder.state === "sleeping" && holder.bedroll?.outdoor);
    // A worker can cheer through a swap. Leave the spare on the belt while the cheer owns both arms.
    const swapping = holder.weapon.swapTime > 0 && holder.weapon.swapMagazine === index
      && !(holder.state === "working" && holder.cheer > 0 && holder.modelled && !broadRifle(holder) && !shellRig(holder));
    const shell = shellRig(holder) && !loading;
    const parent = swapping || shell ? holder.root : loading ? holder.parts.armR : holder.parts.torso;
    const attached = !node.parent;
    if (node.parent !== parent) {
      if (node.parent) removeChild(node.parent, node);
      if (parent) addChild(parent, node);
    }
    const h = holder.traits.height;
    if (shell) {
      node.poseYaw = holder.parts.torso.poseYaw;
      shellMagazine(holder, magazineModel, index, swapping);
      magazineModel.setAmmo(holder.weapon.spareAmmo[index]);
      return attached;
    }
    const hip = holder.clubTorsoBounds.max[0];
    const beltZ = magazineBeltZ(holder, index);
    node.poseYaw = swapping ? holder.parts.torso.poseYaw : 0;
    if (swapping) {
      // A modelled body fits the spare and its hand together once the rifle has its final place.
      if (holder.modelled) { magazineModel.setAmmo(holder.weapon.spareAmmo[index]); return attached; }
      // The left hand brings the spare from its hip to the lowered rifle,
      // then returns the old magazine to its ranked place on the left hip.
      const parts = holder.parts, torso = parts.torso, gun = parts.gun, arm = parts.armL;
      const progress = 1 - holder.weapon.swapTime / MAGAZINE_SWAP_TIME;
      const blend = ease.inOutQuad(1 - Math.abs(progress * 2 - 1));
      if (arm.quaternion) magazineArmRest.set(arm.quaternion);
      else math.quat.fromEuler(magazineArmRest, arm.rotation.x, arm.rotation.y, arm.rotation.z);
      math.quat.fromEuler(magazineHandRotation, torso.rotation.x, torso.rotation.y, torso.rotation.z);
      math.quat.rotateVec(MUZZLE, magazineHandRotation, hip * torso.scale.x + 0.039 * h, 0.035 * h * torso.scale.y, beltZ);
      const hipX = torso.position.x + MUZZLE[0], hipY = torso.position.y + MUZZLE[1], hipZ = torso.position.z + MUZZLE[2];
      math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.1825 * h * gun.scale.y, 0.0675 * h * gun.scale.z);
      setVec(node.position, lerp(hipX, gun.position.x + MUZZLE[0] + 0.1 * h, blend), lerp(hipY, gun.position.y + MUZZLE[1], blend), lerp(hipZ, gun.position.z + MUZZLE[2], blend));
      math.quat.slerpTo(magazineHandRotation, gun.quaternion, blend);
      node.quaternion = magazineHandRotation;
      setVec(node.scale, h, h, h);
      math.quat.rotateVec(MUZZLE, magazineHandRotation, 0, 0.08 * h, 0);
      const dx = node.position.x - MUZZLE[0] - arm.position.x, dy = node.position.y - MUZZLE[1] - arm.position.y, dz = node.position.z - MUZZLE[2] - arm.position.z;
      const length = Math.hypot(dx, dy, dz), reach = Math.hypot(0.625, 0.15), ax = -0.15 / reach, ay = -0.625 / reach;
      GUN_ARM[0] = ay * dz / length; GUN_ARM[1] = -ax * dz / length;
      GUN_ARM[2] = (ax * dy - ay * dx) / length; GUN_ARM[3] = 1 + (ax * dx + ay * dy) / length;
      math.quat.normalize(GUN_ARM);
      math.quat.fromEuler(GUN_GRIP, 0, -Math.PI / 2, 0);
      math.quat.multiply(GUN_SWAP_TARGET, GUN_ARM, GUN_GRIP);
      magazineArmRotation.set(progress < 0.5 ? magazineArmStart : magazineArmRest);
      math.quat.slerpTo(magazineArmRotation, GUN_SWAP_TARGET, blend);
      arm.quaternion = magazineArmRotation;
    } else if (loading) {
      // Rest the shell's end on the inward-facing fingertips, leaving
      // the window clear at the raised rifle magazine's sideways angle.
      if (!parent.quaternion) math.quat.fromEuler(GUN_ARM, parent.rotation.x, parent.rotation.y, parent.rotation.z);
      const q = parent.quaternion || GUN_ARM;
      FINGER_INVERSE[0] = -q[0]; FINGER_INVERSE[1] = -q[1]; FINGER_INVERSE[2] = -q[2]; FINGER_INVERSE[3] = q[3];
      const grip = shellRig(holder) && holder.traits.shell.handling.magazine;
      if (grip) math.quat.fromEuler(GUN_GRIP, 0, grip[0], grip[1]);
      else math.quat.fromEuler(GUN_GRIP, -Math.PI / 2, Math.PI / 2, 0);
      math.quat.multiply(magazineHandRotation, FINGER_INVERSE, GUN_GRIP);
      node.quaternion = magazineHandRotation;
      math.quat.rotateVec(MUZZLE, magazineHandRotation, 0, -0.07 * h, 0);
      if (grip) {
        const e = holder.elbow, bend = holder.parts.forearmR.rotation.x;
        // Hold the lower end so the top and the banana window remain visible.
        math.quat.rotateVec(MUZZLE, magazineHandRotation, 0, grip[2] * h / holder.armScale, 0);
        setVec(node.position, MUZZLE[0], e.y - e.length * Math.cos(bend) + MUZZLE[1], e.z - e.length * Math.sin(bend) + MUZZLE[2]);
      } else setVec(node.position, MUZZLE[0], -0.58 * h + MUZZLE[1], 0.25 * h + MUZZLE[2]);
      setVec(node.scale, h, h, h);
    } else {
      // Both spares sit side by side on the anatomical left hip. The
      // fullest is forward; ties keep slot order and both curve alike.
      node.quaternion = null;
      setVec(node.rotation, 0, 0, 0);
      setVec(node.position, hip + 0.039 * h / parent.scale.x, 0.035 * h, beltZ / parent.scale.z);
      setVec(node.scale, h / parent.scale.x, h, h / parent.scale.z);
    }
    magazineModel.setAmmo(holder.weapon.spareAmmo[index]);
    return attached;
  };
  const poseMagazineSlots = (cave) => {
    for (let i = 0; i < 2; i++) {
      if (i < cave.weapon.spareAmmo.length && !cave.magazineModels[i]) cave.magazineModels[i] = createMagazineModel();
      poseMagazine(cave, i);
    }
  };
  // The local and remote third-person equipment use one pose path. Only the local crew supplies
  // hooks for its inventory models, work targets and camera presentation.
  const builtInJetpack = (cave) => !!cave.parts.jetpack && (!cave.traits.baked || !!cave.traits.footRockets);
  // A mesh alone never equips a pack. The reviewed built-in pack starts
  // worn, while foot rockets wait for their normal activation.
  const prepareJetpack = (cave) => {
    const { jetpack, jetFlame } = cave.parts;
    if (!jetpack) return;
    if (!builtInJetpack(cave)) jetpack.visible = jetFlame.visible = false;
    else if (!cave.traits.footRockets && !cave.jet) cave.jet = { node: jetpack, flame: jetFlame, thrust: false, spending: false, power: 0, puff: 0 };
  };
  const backPack = (cave) => !!cave.jet && !builtInJetpack(cave);
  // Whether the primary is held, planted and slung as an axe: the character's own is, by its `stoneAxe` trait; a place's
  // weapon in its stead (`setClub`) never is, and is carried as on any other Ooga.
  const heldAsAxe = (cave) => cave.traits.stoneAxe && !cave.ownClub;
  // A character's own club whose geometry is `keptInHand` (YellowBrokeIt's can) is a thing carried, not only a weapon:
  // a place with no weapons (`parkWeapons`) leaves it in the hand, with nothing to swing. A worn or place weapon never is.
  const clubInHand = (cave) => cave.weapon.primaryOwned || !!cave.weapon.parked && !!cave.parts.club.geometry.keptInHand;
  const carryingAxe = (cave, controlled) => cave.weapon.primaryOwned && heldAsAxe(cave) && cave.root.visible && cave.state !== "sleeping"
    && (controlled ? !cave.weapon.equipped : cave.state === "chilling")
    && !cave.weapon.aiming && cave.weapon.meleeTime <= 0 && !cave.weapon.reloading && !cave.weapon.reloadHandoff
    && !cave.build && !cave.bedTravel.mode && !cave.camp.seat
    && (controlled || !cave.camp.burning && !cave.camp.rolling && !cave.camp.panic.active);
  const meleePresented = (cave, controlled, elapsed) => {
    if (!cave.traits.nunchaku || cave.weapon.reloading || cave.weapon.reloadHandoff) return false;
    if (controlled) return cave.twirlUntil > elapsed && !cave.weapon.aiming && cave.weapon.meleeTime <= 0;
    return cave.meleeOut && cave.work.phase !== "station" && cave.work.phase !== "shoot" && !cave.build;
  };
  // The modelled look: a modelled arm reaches for a point. The rotation whose rows are given, as a quaternion.
  const basisQuat = (q, m00, m01, m02, m10, m11, m12, m20, m21, m22) => {
    const t = m00 + m11 + m22;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q[3] = s / 4; q[0] = (m21 - m12) / s; q[1] = (m02 - m20) / s; q[2] = (m10 - m01) / s; }
    else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q[3] = (m21 - m12) / s; q[0] = s / 4; q[1] = (m01 + m10) / s; q[2] = (m02 + m20) / s; }
    else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q[3] = (m02 - m20) / s; q[0] = (m01 + m10) / s; q[1] = s / 4; q[2] = (m12 + m21) / s; }
    else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q[3] = (m10 - m01) / s; q[0] = (m02 + m20) / s; q[1] = (m12 + m21) / s; q[2] = s / 4; }
  };
  // Turns `arm` at the shoulder (into `out`) and bends its forearm so the hand lies at (tx, ty, tz), in the frame
  // the arm hangs in, with the elbow out toward the pole (px, py, pz). A point out of reach is reached toward.
  const reachArm = (cave, arm, forearm, out, tx, ty, tz, px, py, pz) => {
    const e = cave.elbow, upper = Math.hypot(e.y, e.z) * cave.armScale, lean = Math.atan2(-e.z, -e.y), fore = e.length * cave.armScale;
    let vx = tx - arm.position.x, vy = ty - arm.position.y, vz = tz - arm.position.z, d = Math.hypot(vx, vy, vz);
    if (d < 1e-6) return false;
    vx /= d; vy /= d; vz /= d;
    d = clamp(d, Math.abs(upper - fore) + 1e-4, (upper + fore) * 0.9995);
    // The elbow's bend for a hand that far from the shoulder, then the hand's own line in the arm's frame, in
    // which the arm bends in its y-z plane.
    const flex = Math.acos(clamp((d * d - upper * upper - fore * fore) / (2 * upper * fore), -1, 1)) - lean;
    const hy = e.y - e.length * Math.cos(flex), hz = e.z + e.length * Math.sin(flex), hl = Math.hypot(hy, hz), h1 = hy / hl, h2 = hz / hl;
    // The elbow stands off that line on one side of it, and that side is turned to the pole.
    const side = e.z * h1 - e.y * h2 < 0 ? -1 : 1, along = px * vx + py * vy + pz * vz;
    let nx = px - along * vx, ny = py - along * vy, nz = pz - along * vz;
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-6) return false;
    nx *= side / nl; ny *= side / nl; nz *= side / nl;
    const xx = vy * nz - vz * ny, xy = vz * nx - vx * nz, xz = vx * ny - vy * nx;
    basisQuat(out, xx, vx * h1 - nx * h2, vx * h2 + nx * h1, xy, vy * h1 - ny * h2, vy * h2 + ny * h1, xz, vz * h1 - nz * h2, vz * h2 + nz * h1);
    forearm.rotation.x = -flex;
    arm.quaternion = out;
    return true;
  };
  // The turn of a hand about its forearm that lays what it holds along (ax, ay, az), given in the frame the arm
  // hangs in: the hand closes round that line, its thumb at the far end of it for a right hand.
  const handTurn = (arm, forearm, ax, ay, az) => {
    const q = arm.quaternion, flex = -forearm.rotation.x, c = Math.cos(flex), sn = Math.sin(flex);
    FINGER_INVERSE[0] = -q[0]; FINGER_INVERSE[1] = -q[1]; FINGER_INVERSE[2] = -q[2]; FINGER_INVERSE[3] = q[3];
    math.quat.rotateVec(MUZZLE, FINGER_INVERSE, ax, ay, az);
    return Math.atan2(-(MUZZLE[1] * sn + MUZZLE[2] * c), MUZZLE[0]);
  };
  // A modelled nunchaku's free stick, hung from the chain at the top of the held one. Stowed, it folds against the
  // handle as before. Flung (a cut, a wound-up hold or a spin), it flies out in line with the handle. Otherwise it is
  // a weight on the chain: it keeps the way it was moving, falls under its own weight, loses a little of its swing
  // each moment, and is held to the chain's length from the pivot, so it hangs when the hand is still and swings
  // behind when the hand moves. It cannot come nearer the handle than CHUK_CLEAR, so it hangs beside the fist, not
  // through it. The club's place in the world is last frame's, which is near enough. State is kept on the cave.
  const CHUK_FALL = 9.8, CHUK_DRAG = 2.4, CHUK_CLEAR = 0.38, CHUK_STEP = 1 / 30;
  const swingNunchaku = (cave, dt, held, flung) => {
    const parts = cave.parts, chuk = parts.chuk, W = parts.club.world;
    const at = cave.chukSwing || (cave.chukSwing = new Float64Array(7)), turn = cave.chukTurn || (cave.chukTurn = math.quat.create());
    if (!held) {
      cave.chukAngle = damp(cave.chukAngle, CHUK_FOLD, 12, dt);
      chuk.quaternion = null;
      chuk.rotation.x = cave.chukAngle;
      at[6] = 0;
      return;
    }
    // The club's own axes in the world, and the pivot at the top of the handle.
    const sx = Math.hypot(W[0], W[1], W[2]) || 1, sy = Math.hypot(W[4], W[5], W[6]) || 1, sz = Math.hypot(W[8], W[9], W[10]) || 1;
    const ax = W[4] / sy, ay = W[5] / sy, az = W[6] / sy, reach = chuk.position.y, length = chuk.swing * sy;
    const px = W[12] + W[4] * reach, py = W[13] + W[5] * reach, pz = W[14] + W[6] * reach;
    let dx, dy, dz;
    if (flung) {
      dx = ax; dy = ay; dz = az;
      at[3] = at[0] = px + dx * length; at[4] = at[1] = py + dy * length; at[5] = at[2] = pz + dz * length;
    } else {
      // Begun, or left far behind by a jump in place: it starts hanging straight down, at rest.
      if (!at[6] || Math.hypot(at[0] - px, at[1] - py, at[2] - pz) > length * 3) { at[3] = at[0] = px; at[4] = at[1] = py - length; at[5] = at[2] = pz; }
      const step = Math.min(dt, CHUK_STEP), keep = Math.max(0, 1 - CHUK_DRAG * step);
      const nx = at[0] + (at[0] - at[3]) * keep, ny = at[1] + (at[1] - at[4]) * keep - CHUK_FALL * step * step, nz = at[2] + (at[2] - at[5]) * keep;
      dx = nx - px; dy = ny - py; dz = nz - pz;
      const far = Math.hypot(dx, dy, dz) || 1;
      dx /= far; dy /= far; dz /= far;
      // Kept off the handle: no nearer its own line, down from the pivot, than CHUK_CLEAR.
      const along = -(dx * ax + dy * ay + dz * az), most = Math.cos(CHUK_CLEAR);
      if (along > most) {
        let ox = dx + ax * along, oy = dy + ay * along, oz = dz + az * along, off = Math.hypot(ox, oy, oz);
        if (off < 1e-4) { ox = W[8] / sz; oy = W[9] / sz; oz = W[10] / sz; off = 1; }
        const side = Math.sin(CHUK_CLEAR) / off;
        dx = -ax * most + ox * side; dy = -ay * most + oy * side; dz = -az * most + oz * side;
      }
      at[3] = at[0]; at[4] = at[1]; at[5] = at[2];
      at[0] = px + dx * length; at[1] = py + dy * length; at[2] = pz + dz * length;
    }
    at[6] = 1;
    // The way it hangs, in the club's own frame, and the turn that lays the stick's length along it.
    const lx = (dx * W[0] + dy * W[1] + dz * W[2]) / sx, ly = dx * ax + dy * ay + dz * az, lz = (dx * W[8] + dy * W[9] + dz * W[10]) / sz, flat = Math.hypot(lx, lz);
    if (flat < 1e-6) math.quat.fromAxisAngle(turn, 1, 0, 0, ly > 0 ? 0 : Math.PI);
    else math.quat.fromAxisAngle(turn, lz / flat, 0, -lx / flat, Math.atan2(flat, ly));
    chuk.quaternion = turn;
  };
  // Weights hung from a weapon (`parts.hangers`: nodes under the club, each with `hang`, how far below its own place,
  // the pivot, its weight hangs in the club's units): each is a weight on its cord as the nunchaku's free stick is,
  // but never flung: it keeps the way it was moving, falls under its own weight, loses a little of its swing each
  // moment and is held to its cord's length, so it hangs straight down when the weapon is still and swings behind it
  // as it moves or strikes. Cords only pull, so it never swings higher than HANG_MAX from straight down. A node's own
  // geometry hangs along its -y. Off the body (laid under a hammock), each lies folded along the weapon, pressed flat
  // across it (its x, the way a weapon laid on its broad face stands up) so its cords lie on the ground, and, where it
  // is marked `flat`, its first child (a dish) is turned a quarter about z to lie flat with it (`layHangers`, which the
  // hammock calls before it measures what it lays) and, once it lies, lowered by the node's `flatDrop` (metres) to the
  // ground beside the weapon, until the weapon is taken up again. The child is found on the node itself, since a copied
  // body copies its nodes. Slung on the back, each is held still, hanging down the weapon's length and leaned HANG_SLUNG
  // in toward its shaft. Its drag works against its swing about its pivot, not its motion through the world, so it
  // follows the weapon as it is carried about and only sways a little behind it. State is kept on the node; nothing
  // allocates.
  const HANG_LAID = 0.12;
  const layHangers = (cave) => {
    const list = cave.parts.hangers;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      list[i].quaternion = null;
      list[i].scale.x = HANG_LAID;
      if (list[i].hangAt) list[i].hangAt[6] = 0;
      if (list[i].flat) list[i].children[0].rotation.z = Math.PI / 2;
    }
  };
  const HANG_DRAG = 7, HANG_MAX = 55 * Math.PI / 180, HANG_COS = Math.cos(HANG_MAX), HANG_SIN = Math.sin(HANG_MAX);
  const HANG_SLUNG = 0.6, HANG_SLUNG_COS = Math.cos(HANG_SLUNG), HANG_SLUNG_SIN = Math.sin(HANG_SLUNG);
  const swingHangers = (cave, dt) => {
    const parts = cave.parts, list = parts.hangers, club = parts.club, W = club.world;
    if (club.parent === cave.root) {
      for (let i = 0; i < list.length; i++) {
        const node = list[i], p = node.position, turn = node.hangTurn || (node.hangTurn = math.quat.create());
        node.scale.x = 1;
        if (node.flat) { node.children[0].rotation.z = 0; node.children[0].position.x = 0; }
        if (node.hangAt) node.hangAt[6] = 0;
        const out = Math.hypot(p.x, p.z) || 1, mx = p.x / out * HANG_SLUNG_SIN, mz = p.z / out * HANG_SLUNG_SIN;
        math.quat.fromAxisAngle(turn, mz / HANG_SLUNG_SIN, 0, -mx / HANG_SLUNG_SIN, Math.atan2(HANG_SLUNG_SIN, HANG_SLUNG_COS));
        node.quaternion = turn;
      }
      return;
    }
    if (club.parent !== parts.armR && club.parent !== parts.armL) {
      layHangers(cave);
      // The weapon lies on its broad face, its x standing up or down: the dish goes down, whichever that is.
      const down = W[1] > 0 ? -1 : 1;
      for (let i = 0; i < list.length; i++) if (list[i].flat && list[i].flatDrop) list[i].children[0].position.x = down * list[i].flatDrop / HANG_LAID;
      return;
    }
    const sx = Math.hypot(W[0], W[1], W[2]) || 1, sy = Math.hypot(W[4], W[5], W[6]) || 1, sz = Math.hypot(W[8], W[9], W[10]) || 1;
    const step = Math.min(dt, CHUK_STEP), keep = Math.max(0, 1 - HANG_DRAG * step);
    for (let i = 0; i < list.length; i++) {
      const node = list[i], p = node.position, length = node.hang * sy;
      node.scale.x = 1;
      if (node.flat) { node.children[0].rotation.z = 0; node.children[0].position.x = 0; }
      const at = node.hangAt || (node.hangAt = new Float64Array(10)), turn = node.hangTurn || (node.hangTurn = math.quat.create());
      const px = W[0] * p.x + W[4] * p.y + W[8] * p.z + W[12], py = W[1] * p.x + W[5] * p.y + W[9] * p.z + W[13], pz = W[2] * p.x + W[6] * p.y + W[10] * p.z + W[14];
      if (!at[6] || Math.hypot(at[0] - px, at[1] - py, at[2] - pz) > length * 3) { at[3] = at[0] = px; at[4] = at[1] = py - length; at[5] = at[2] = pz; at[7] = px; at[8] = py; at[9] = pz; }
      // Its swing is what it moves less what its pivot moved; the drag takes from that, and the rest it follows.
      const mx0 = px - at[7], my0 = py - at[8], mz0 = pz - at[9], follow = 1 - keep;
      const nx = at[0] + (at[0] - at[3]) * keep + mx0 * follow, ny = at[1] + (at[1] - at[4]) * keep + my0 * follow - CHUK_FALL * step * step, nz = at[2] + (at[2] - at[5]) * keep + mz0 * follow;
      at[7] = px; at[8] = py; at[9] = pz;
      let dx = nx - px, dy = ny - py, dz = nz - pz;
      const far = Math.hypot(dx, dy, dz) || 1;
      dx /= far; dy /= far; dz /= far;
      if (-dy < HANG_COS) {
        const flat = Math.hypot(dx, dz);
        if (flat < 1e-6) { dx = 0; dz = 0; dy = -1; } else { dx = dx / flat * HANG_SIN; dz = dz / flat * HANG_SIN; dy = -HANG_COS; }
      }
      at[3] = at[0]; at[4] = at[1]; at[5] = at[2];
      at[0] = px + dx * length; at[1] = py + dy * length; at[2] = pz + dz * length;
      at[6] = 1;
      // The turn that lays the node's -y along the cord, in the club's own frame.
      const mx = -(dx * W[0] + dy * W[1] + dz * W[2]) / sx, my = -(dx * W[4] + dy * W[5] + dz * W[6]) / sy, mz = -(dx * W[8] + dy * W[9] + dz * W[10]) / sz;
      const flat = Math.hypot(mx, mz);
      if (flat < 1e-6) math.quat.fromAxisAngle(turn, 1, 0, 0, my > 0 ? 0 : Math.PI);
      else math.quat.fromAxisAngle(turn, mz / flat, 0, -mx / flat, Math.atan2(flat, my));
      node.quaternion = turn;
    }
  };
  // A skater's board (`parts.board` with a `ride`, on a modelled body). Running, he rides it: the board comes off
  // his back and under his feet, its wheels on the ground, and he stands on its deck, side on to the way he is
  // going with his feet apart along it and his arms out, looking ahead. The deck's height goes onto `baseY`, the
  // hip's height over the ground, so the ground and everything measured from it stay where they are while his
  // body stands that much higher. He is turned by `poseYaw`, as a shoulder squeezing past a wall is, so his heading
  // is still the way he goes. The wheels turn by the ground covered, and he carves a little from side to side.
  // `riding` is whether he should be on it; it eases on and off, and `cave.skate` is how far on he is. A jump on it
  // is an ollie (`air`): the board stays under his feet, its nose popping up as he rises (`cave.hopV`), level at the
  // top and dipping a little as he comes down, his arms out wider, and its wheels still while it is off the ground.
  // Other players' copies ride it too (remote-players.js), from the pose's skate flag (8192 in its visual flags) and their own climb.
  const OLLIE_TILT = 0.55, OLLIE_RATE = 14, OLLIE_LIFT = 0.04;
  const SKATE_ON = 0.22, SKATE_OFF = 0.3, SKATE_YAW = -1.15, SKATE_HEAD = 0.3, SKATE_STANCE = 0.09, SKATE_APART = 0.035, SKATE_FOOT = 1.9 / 16, SKATE_CARVE = 0.07;
  const skateLeg = (leg, side, e, h) => {
    if (leg.skateX === undefined) leg.skateX = leg.position.x;
    leg.rotation.x = lerp(leg.rotation.x, 0, e);
    leg.rotation.z = side * SKATE_STANCE * e;
    leg.position.x = leg.skateX + side * SKATE_APART * h * e;
  };
  const skateArm = (arm, out, e) => {
    if (arm.quaternion) return;
    arm.rotation.x = lerp(arm.rotation.x, -0.12, e);
    arm.rotation.z = out;
  };
  const rideBoard = (cave, dt, riding, moved, air) => {
    const parts = cave.parts, board = parts.board, ride = board.ride, h = cave.traits.height, was = cave.skate || 0;
    cave.skateRiding = riding;
    const on = cave.skate = riding ? Math.min(1, was + dt / SKATE_ON) : Math.max(0, was - dt / SKATE_OFF);
    const popTo = riding && air ? clamp(cave.hopV / JUMP_SPEED, -0.35, 1) : 0, popWas = cave.ollie || 0;
    const pop = cave.ollie = popWas + (popTo - popWas) * Math.min(1, dt * OLLIE_RATE);
    if (!on && !was) return;
    const e = ease.inOutQuad(on), p = cave.root.position, rest = ride.rest;
    // The feet stand a little apart on the deck, leaning out, so the inner edge of each sole is its lowest point.
    const legs = cave.baseY - (cave.skateLift || 0), lift = e * (ride.deck + legs * (Math.cos(SKATE_STANCE) - 1) + SKATE_FOOT * h * Math.sin(SKATE_STANCE)), change = lift - (cave.skateLift || 0);
    cave.skateLift = lift; cave.baseY += change; p.y += change;
    cave.skateRoll = ((cave.skateRoll || 0) + moved * 0.9) % TAU;
    const carve = Math.sin(cave.skateRoll) * SKATE_CARVE * e;
    for (let i = 0; i < cave.root.children.length; i++) {
      const part = cave.root.children[i];
      if (part !== board) part.poseYaw = (part === parts.head ? 0 : cave.shoulder ? cave.shoulder.yaw : cave.skateTurn || 0) + (SKATE_YAW + carve) * e * (part === parts.head ? SKATE_HEAD : 1);
    }
    // Under his feet it lies along the way he goes, its wheels on the ground; it swings out behind him on its way there.
    board.poseYaw = 0;
    setVec(board.position, lerp(rest.x, 0, e), lerp(rest.y, ride.under - cave.baseY, e) + Math.max(0, pop) * OLLIE_LIFT * h * e, lerp(rest.z, 0, e) - Math.sin(Math.PI * e) * 0.3 * h);
    setVec(board.rotation, -Math.PI / 2 * e - pop * OLLIE_TILT * e, carve * 0.6, rest.turn * (1 - e));
    if (parts.boardWheels && !air) for (let i = 0; i < parts.boardWheels.length; i++) parts.boardWheels[i].rotation.x = (parts.boardWheels[i].rotation.x + moved / ride.wheel * (on > 0.5 ? 1 : 0)) % TAU;
    skateLeg(parts.legL, 1, e, h); skateLeg(parts.legR, -1, e, h);
    // His arms are out for balance, the one that leads a little more, and wider still in an ollie.
    const wide = 1 + 0.7 * Math.abs(pop);
    skateArm(parts.armL, 0.5 * wide * e, e); skateArm(parts.armR, -0.32 * wide * e, e);
  };
  // A shield worn on the left forearm (`parts.shield`) goes onto the back while the weapon is slung there: over the
  // weapon, flat to the back and facing behind, its middle on the middle of the back. With the weapon back in the
  // hand it is on the forearm again, where it was hung.
  const stowShield = (cave, stow, h) => {
    const shield = cave.parts.shield, parent = stow ? cave.root : cave.parts.forearmL;
    if (!shield.worn) shield.worn = { x: shield.position.x, y: shield.position.y, z: shield.position.z, turn: shield.rotation.y };
    if (shield.parent !== parent) {
      removeChild(shield.parent, shield);
      addChild(parent, shield);
    }
    if (stow) {
      // Clear of the thickest part of the weapon under it, as that lies on the back.
      const profile = cave.clubSlingProfile, quarter = cave.parts.club.geometry.slingTurn !== undefined;
      let thick = 0;
      for (let k = 0; k < profile.length; k += 6) thick = Math.max(thick, quarter ? profile[k + 1] - profile[k] : profile[k + 5] - profile[k + 4]);
      setVec(shield.position, 0, BACK_MIDDLE * h, -cave.back - thick - 0.012 * h);
      shield.rotation.y = Math.PI;
    } else {
      setVec(shield.position, shield.worn.x, shield.worn.y, shield.worn.z);
      shield.rotation.y = shield.worn.turn;
    }
  };
  // A modelled arm's top is its deltoid, rounded about a point down the arm (`elbow.deltoid`), and the rig's shoulder
  // pivot stands out past the trunk. Turned about the pivot, an arm raised for a cut swings its deltoid up and away from
  // the shoulder; turned about that point, it stays on the shoulder. The arm keeps its turn and moves by `k` of how far
  // turning about the pivot carried that point from where it hangs at rest, which is nothing at rest. The move rides
  // the melee thrust, so the next pose takes it off again.
  const DELTOID_REST = math.quat.create(), DELTOID = new Float64Array(3);
  math.quat.fromEuler(DELTOID_REST, -0.2, 0, -0.12);
  const keepDeltoid = (cave, k) => {
    const arm = cave.parts.armR, w = cave.weapon, d = cave.elbow.deltoid * cave.armScale;
    math.quat.rotateVec(DELTOID, DELTOID_REST, 0, -d, 0);
    math.quat.rotateVec(MUZZLE, arm.quaternion, 0, -d, 0);
    const dx = (DELTOID[0] - MUZZLE[0]) * k, dy = (DELTOID[1] - MUZZLE[1]) * k, dz = (DELTOID[2] - MUZZLE[2]) * k;
    w.meleeOffsetX += dx; w.meleeOffsetY += dy; w.meleeOffsetZ += dz;
    arm.position.x += dx; arm.position.y += dy; arm.position.z += dz;
  };
  // A modelled arm's stance and cut with its primary weapon. Standing ready it hangs as the other arm does, its elbow at
  // that arm's bend. A cut bends the elbow to a right angle and swings the whole arm from the shoulder, up for the
  // wind-up and down through the cut, the elbow and the wrist held stiff: a light cut lifts it SWING_LOW from hanging,
  // a charged one up to SWING_HIGH, and it comes back down to hanging, where it started, and no further. The weapon stands square
  // to the forearm, its length along the thumb's side of the fist and its head (-x in its frame: an axe's or a hockey
  // stick's blade) out along the hand, so it lies in the hand's own plane.
  const SWING_LOW = 1.4, SWING_HIGH = 2.6, SWING_ELBOW = Math.PI / 2;
  const SWING_BACK = 0.35, SWING_BACK_CHARGE = 0.3, SWING_BACK_ELBOW = 2.6, SWING_THRUST = 0.22, SWING_THRUST_ELBOW = 0;
  // A `stab`, for a short blade: the fist drawn back to the hip, the elbow folded, then driven straight out
  // ahead at chest height with the arm level and the blade pointing on along it.
  const STAB_DRAW = -0.3, STAB_DRAW_CHARGE = 0.2, STAB_DRAW_ELBOW = 2.1, STAB_OUT = 2.05, STAB_OUT_ELBOW = 0.12, STAB_TIP = -Math.PI / 2;
  // A `cast` (the Byzantine Keep's wand) is thrown as a pitcher throws: drawn up, the body leans back and turns its upper
  // half to the right, the left arm raised straight out at the enemy and the right fist high in the air behind; then
  // the right arm is thrown forward with the wand pointing straight at the enemy as the body turns to the left and tips
  // forward, the left arm pulling down to the left and the right foot stepping forward. The head stays on the enemy.
  // Over its strike (`strike` s) it draws up for its first `lead` and throws through the rest, letting its fireball go
  // `fire` of the way through the throw (`castFire`, the crew's `onCast`); a held one draws up over `wind` s.
  // `right` and `left` are each arm's [lift, turn toward the body's left, elbow, the wand tipped on the fist], drawn up
  // and thrown; `twist`, `tip` (+ forward) and `legR`/`legL` the body's.
  const CAST = Object.freeze({
    strike: 0.31, lead: 0.5, fire: 0.42, wind: 0.15,
    right: [[2.8, 0.45, 0.55, -Math.PI / 2], [1.68, -0.5, 0.05, -Math.PI / 2]],
    left: [[1.1, 0.8, 0.12], [-0.15, 0.35, 0.95]],
    twist: [-0.95, 0.55], tip: [-0.3, 0.14], legR: [0.18, -0.62], legL: [-0.05, 0.32],
  });
  const CAST_REST_L = math.quat.create(), CAST_L = math.quat.create(), CAST_WIND = new Float64Array(4), CAST_END = new Float64Array(4);
  // A weapon set to swing as a `spell` (crew `setClub`'s `swing`: the Byzantine Keep's wand) chains four steps as the
  // sword's combo chains its cuts (COMBO_WINDOW, COMBO_GAP): the cast, the sword's cross slash and its backhand sweep,
  // and the `charge`: the wand raised to the sky over `raise` s (`right`, `left`: each arm's pose there; `look` the
  // head's tip up, `tip` the body's lean back), trembling as it charges, thrust forward at `fire` s over `thrust` into
  // the cast's throw, its pulse let go as the thrust lands (the crew's `onSpell(cave, "blast")`, after `"charge"` as it
  // starts), held to `hold` s and lowered back to its carry by `time` s; `shake` the tremble's lift and rate.
  const SPELL = Object.freeze(["cast", "combo", "combo", "charge"]);
  // A weapon set to swing as `frost` (the Byzantine Keep's sword at its top level) chains the same way: the sword's
  // first three cuts, the spin coiled after the backhand as it is in a combo, and the wand's charge for its fourth.
  const FROST_CHAIN = Object.freeze(["combo", "combo", "combo", "charge"]);
  // A weapon set to swing as a `volley` (the Byzantine Keep's wand from its second level) casts three times (the scene
  // makes the second three balls in a V and the third a ball lobbed in an arc) and charges as the wand does.
  const VOLLEY = Object.freeze(["cast", "cast", "cast", "charge"]);
  // How long a combo's first cut is held before a `loadCast` weapon goes over to the cast held drawn up (setClub).
  const LOAD_CAST = 0.25;
  const CHARGE = Object.freeze({ raise: 0.2, fire: 0.7, thrust: 0.12, hold: 2.32, time: 2.6, right: [2.95, 0.12, 0.12, -Math.PI / 2], left: [0.45, 0.15, 0.5], look: 0.75, tip: -0.12, shake: [0.05, 38] });
  // The fourth cut, the slam: a jump (`hop`, of JUMP_SPEED) with the sword raised over the head in both hands over the
  // first `lead` of its strike, brought down through the rest to the ground as the body lands.
  // A weapon set to swing as a `combo` (crew `setClub`'s `swing`: the Byzantine Keep's sword) has three cuts, taken in
  // turn by strikes that follow one another within COMBO_WINDOW of the last: a cross slash from over the right shoulder
  // down to the left hip, with a leap forward, a backhand sweep back across level, and a long level sweep with the
  // arm out as the body, coiled a quarter turn to the right as it draws up, unwinds counterclockwise seen from above, with a
  // little jump, back to facing ahead (`COMBO_COIL`, `COMBO_SPIN`,
  // `COMBO_SPIN_HOP`, head and all), which a charged strike also is. A cut
  // starts no sooner than COMBO_GAP after the last one did. Each is its strike's length and two poses, drawn up and struck through: how far the arm is lifted
  // from hanging, turned across the body (+ toward the left), its elbow's bend, the blade tipped on the fist (0 square
  // to the forearm, -pi/2 along it) and the body's turn with the cut. A `level` cut keeps a sword's edge level. A tap draws up over the first COMBO_LEAD of its strike.
  const COMBO = Object.freeze([
    { strike: 0.2, wind: [2.25, -0.55, 1.0, -0.3, -0.4], end: [0.55, 0.95, 0.3, -1.0, Math.PI / 2] },
    { strike: 0.22, level: true, wind: [1.1, 1.15, 1.4, -1.55, Math.PI / 2], end: [1.3, -0.5, 0.1, -1.5, -Math.PI / 2] },
    { strike: 0.85, quick: 0.55, level: true, wind: [1.35, -0.75, 0.5, -1.5, 0], end: [1.4, -0.55, 0.05, -1.55, 0] },
    { strike: 0.88, lead: 0.55, hop: 1.69, both: true, wind: [2.75, 0.1, 0.8, 0.35, 0], end: [0.7, 0.05, 0.1, -1.0, 0] },
  ]);
  const COMBO_FIST = new Float64Array(3);
  // The head goes with the first two cuts' turn and a little past it (left on the first, right on the second). Through
  // the slam's jump the head tips down and the feet come up in front (`slamTuck`, 0 to 1), let go as the body comes down.
  const COMBO_HEAD = 1.25, SLAM_NOD = 0.6, SLAM_LEG_R = -1.35, SLAM_LEG_L = -1.15, SLAM_TUCK_IN = 14, SLAM_TUCK_OUT = 14, SLAM_TUCK_LOW = 1.3;
  // The slam's jump, as many times gravity going up and coming down: the same 2.1 m in two thirds of the time.
  const COMBO_RISE = 1.6, COMBO_DROP = 3;
  const COMBO_WINDOW = 1.1, COMBO_GAP = 0.5, COMBO_SPIN = Math.PI * 2, COMBO_COIL = -Math.PI / 2, COMBO_LEAD = 0.45, COMBO_LEAD_COILED = 0.15, COMBO_HOLD = 0.8, COMBO_UNTURN = 0.25, COMBO_HEAVY = 0.5, COMBO_HOP = 0.55, COMBO_LEAP = 4.2, COMBO_SPIN_HOP = 0.5;
  const COMBO_A = math.quat.create(), COMBO_B = math.quat.create(), COMBO_WIND = new Float64Array(5);
  const comboArm = (out, pose) => {
    math.quat.fromAxisAngle(SWING_TURN, 1, 0, 0, -pose[0]);
    math.quat.multiply(out, SWING_TURN, SWING_REST);
    math.quat.fromAxisAngle(SWING_TURN, 0, 1, 0, pose[1]);
    math.quat.multiply(out, SWING_TURN, out);
  };
  // The weapon in the fist, as the forearm's frame sees it: the hand's own turn on its forearm, then the weapon across it.
  const SWING_CLUB = math.quat.create(), SWING_TURN = math.quat.create(), SWING_REST = math.quat.create(), SWING_LIVE = math.quat.create();
  math.quat.fromAxisAngle(SWING_TURN, 0, 1, 0, Math.PI / 2);
  math.quat.fromAxisAngle(SWING_CLUB, 0, 0, 1, Math.PI / 2);
  math.quat.multiply(SWING_CLUB, SWING_TURN, SWING_CLUB);
  // A blade resting in the fist of a body sitting on the ground turns a quarter about its length, so its flat faces
  // sideways and its edge forward, as it does in the hand standing or in a chair.
  const SIT_BLADE = math.quat.create();
  math.quat.fromAxisAngle(SIT_BLADE, 0, 1, 0, Math.PI / 2);
  // The arm hanging at rest, as the other one hangs, the turn the swing lifts from.
  math.quat.fromEuler(SWING_REST, -0.2, 0, -0.1);
  math.quat.fromEuler(CAST_REST_L, -0.2, 0, 0.1);
  // The weapon in the right fist, at its middle, square to the forearm bent by `flex`, the hand turned on its forearm
  // as it hangs, so the weapon stands in the elbow's plane: in the arm's frame, the forearm's bend, then the hand's hold.
  // A weapon's `combatTurn` turns it that much more about its own length in this hold (Joe's scales, front to back).
  // A sword (a weapon slung hilt up, broad along its z) turns a quarter, its edge ahead as in its carry; `edge` is how
  // much of that quarter it takes, 0 for a cut swept level.
  const COMBAT_TURN = math.quat.create(), EDGE_TURN = -Math.PI / 2;
  const restInFist = (cave, flex, tip = 0, edge = 1) => {
    const club = cave.parts.club, e = cave.elbow, turn = club.geometry.combatTurn || (club.geometry.slingHiltUp ? EDGE_TURN * edge : 0);
    cave.handTurnR = Math.PI / 2;
    math.quat.fromAxisAngle(cave.axeRotation, 1, 0, 0, -flex - tip);
    math.quat.multiply(cave.axeRotation, cave.axeRotation, SWING_CLUB);
    if (turn) {
      math.quat.fromAxisAngle(COMBAT_TURN, 0, 1, 0, turn);
      math.quat.multiply(cave.axeRotation, cave.axeRotation, COMBAT_TURN);
    }
    club.quaternion = cave.axeRotation;
    setVec(club.position, 0, e.y - e.length * Math.cos(flex), e.z + e.length * Math.sin(flex));
  };
  // An arm of a body sitting on the ground: straight down from the shoulder, the forearm forward to the fist on the
  // ground (`ground`, the fist's middle's height in the body's frame).
  const sitArm = (cave, arm, forearm, out, ground) => {
    // The sculpt's open fingertips hang lower than the fist. Lift the club just far
    // enough for the end of its handle, and give the feet room between both wrists.
    const sculpted = forearm.studyElbow;
    const slim = sculpted && cave.template.traits.slim, broad = sculpted && cave.template.traits.bodyShape === "big";
    if (sculpted) {
      const club = arm === cave.parts.armR && cave.weapon?.primaryOwned;
      const lift = slim ? (club ? .012 : broad ? .0276 : .0263) : (club ? .04 : .0496);
      ground += lift * cave.traits.height;
    }
    const e = cave.elbow, fore = e.length * cave.armScale, elbowY = arm.position.y - Math.hypot(e.y, e.z) * cave.armScale;
    const drop = Math.min(fore, elbowY - ground), reach = Math.sqrt(fore * fore - drop * drop);
    const side = Math.sign(arm.position.x);
    const spread = broad ? .45 : slim ? .35 : .405;
    const x = sculpted ? side * spread * cave.traits.height : arm.position.x;
    reachArm(cave, arm, forearm, out, x, elbowY - drop, arm.position.z + reach, sculpted ? side * .32 : 0, -1, 0);
  };
  const poseSeatedLegs = (parts, pose) => {
    if (parts.shinR) return BL.bodyFrameV2.poseSeatedLegs(parts, pose);
    const r = parts.legR, l = parts.legL;
    if (r.skins?.seated && l.skins?.seated) {
      r.geometry = r.skins[pose];
      l.geometry = l.skins[pose];
    }
    r.rotation.x = l.rotation.x = pose === "stand" ? 0 : -Math.PI / 2;
  };
  // Sitting on the ground as an idle Ooga sits by a fire, for a body the crew does not run (remote-players.js's Ooga Chat
  // speakers on clouds): legs out before it, each arm hanging from the shoulder with its forearm reaching forward until
  // the fist rests on the ground, the ground where `poseEquipment` puts it for a seat that is the ground (the root stands
  // `traits.height` * 0.08 over it, as `sitPlayer` places a sitter).
  const poseGroundSit = (cave) => {
    const parts = cave.parts, h = cave.traits.height;
    poseGait(cave, GAIT.stand);
    if (cave.legForm) parts.legR.seatHeight = .08 * h;
    poseSeatedLegs(parts, "ground");
    parts.armL.quaternion = parts.armR.quaternion = null;
    const ground = -h * 0.08 + SIT_FIST * h;
    sitArm(cave, parts.armL, parts.forearmL, cave.reachL, ground);
    sitArm(cave, parts.armR, parts.forearmR, cave.reachR, ground);
  };
  // `wind` and `stroke` as the cut has them; `stance`, 1 until the weapon goes back to its carry and 0 there.
  const swingArm = (cave, wind, stroke, stance) => {
    const parts = cave.parts, w = cave.weapon, arm = parts.armR, fore = parts.forearmR, club = parts.club, e = cave.elbow;
    const shellAxe = shellRig(cave) && heldAsAxe(cave) && cave.traits.shell.axe;
    const carryFlex = -fore.rotation.x, hang = shellAxe ? shellAxe.hang : e.relaxed !== undefined ? e.relaxed : e.rest, yaw = (w.aiming ? w.aimYaw : 0) - arm.poseYaw;
    // A weapon set to swing `back` (crew `setClub`'s `swing`) is drawn back over the shoulder, the elbow folded and the
    // blade tipped back behind it, and driven forward through the cut, the arm out and the blade pointing ahead.
    const back = cave.clubSwing === "back", combo = cave.clubSwing === "combo" ? COMBO[w.comboStep || 0] : null;
    if (combo) {
      if (cave.primaryCombo) { cave.cutWind = wind; cave.cutStroke = stroke; }
      // Drawn up to the cut's first pose (a held one easing to the overhead cut's as it charges) and struck through to its second.
      const b = combo.end, heavy = w.meleeHeld && !(cave.comboSteps > 0 && cave.comboSteps < 3) ? clamp(w.meleeCharge / COMBO_HEAVY, 0, 1) : 0, a = COMBO_WIND;
      for (let i = 0; i < 5; i++) a[i] = lerp(combo.wind[i], COMBO[2].wind[i], heavy);
      comboArm(COMBO_A, a); comboArm(COMBO_B, b);
      math.quat.slerpTo(COMBO_A, COMBO_B, stroke);
      // The body's twist and spin turn the arm with it (its `poseYaw`); only a shoulder's squeeze past a wall is undone.
      const own = cave.shoulder ? (w.aiming ? w.aimYaw : 0) - cave.shoulder.yaw : yaw;
      math.quat.fromAxisAngle(SWING_TURN, 0, 1, 0, own);
      math.quat.multiply(COMBO_A, SWING_TURN, COMBO_A);
      math.quat.fromEuler(SWING_LIVE, arm.rotation.x, arm.rotation.y + own, arm.rotation.z);
      math.quat.slerpTo(SWING_LIVE, COMBO_A, wind);
      cave.reachR.set(SWING_LIVE);
      arm.quaternion = cave.reachR;
      const flex = lerp(hang, lerp(a[2], b[2], stroke), wind);
      fore.rotation.x = -flex;
      restInFist(cave, flex, lerp(a[3], b[3], stroke) * wind, 1 - wind * (combo.level ? 1 : heavy));
      // The cross slash finishes turned a quarter to the left, the right shoulder to the attack, and the backhand sweep a
      // quarter to the right, the left shoulder to it; each holds there while the chain may go on (the next cut taking
      // the body from there), easing back once it can't.
      const after = w.comboStep < 2 && !w.meleeHeld && w.meleeTime <= MELEE_RECOVER;
      cave.comboTwist = after ? b[4] * clamp((COMBO_HOLD + COMBO_UNTURN - w.comboAge) / COMBO_UNTURN, 0, 1) : lerp(a[4], b[4], stroke) * (w.comboChained ? 1 : wind * stance);
      // The third cut's spin: drawn up, the body coils a quarter turn to the right (`COMBO_COIL`), its left shoulder to
      // the attack, then unwinds counterclockwise through the stroke, a turn and a quarter, back to facing ahead. A
      // charged strike coils as it charges.
      const spinning = w.comboStep === 2 && !w.meleeHeld && cave.comboProgress < 1;
      cave.comboStroke = spinning ? stroke : 0;
      cave.comboSpin = spinning ? COMBO_COIL * (w.comboCoiled ? 1 : wind) + (COMBO_SPIN - COMBO_COIL) * ease.inOutQuad(stroke) : w.meleeHeld && w.comboStep === 2 && w.comboCoiled ? COMBO_COIL : w.meleeHeld ? COMBO_COIL * wind * heavy : 0;
      // The little jump as the unwinding starts.
      if (spinning && w.comboHop && stroke > 0) { w.comboHop = false; if (!cave.hop && !cave.hopV) { cave.hopV = JUMP_SPEED * COMBO_SPIN_HOP; cave.jumps = 1; cave.leap.vx = Math.sin(w.comboYaw || 0) * COMBO_LEAP; cave.leap.vz = Math.cos(w.comboYaw || 0) * COMBO_LEAP; } }
      if (stance < 1) {
        const carry = 1 - stance;
        math.quat.slerpTo(cave.reachR, MELEE_REST_ARM, carry);
        fore.rotation.x = -lerp(flex, carryFlex, carry);
        math.quat.slerpTo(cave.axeRotation, MELEE_REST_CLUB, carry);
        setVec(club.position, lerp(club.position.x, MELEE_REST_GRIP[0], carry), lerp(club.position.y, MELEE_REST_GRIP[1], carry), lerp(club.position.z, MELEE_REST_GRIP[2], carry));
      }
      keepDeltoid(cave, stance);
      // The slam is in both hands: the left reaches the grip under the right fist, wherever the right arm has it.
      const both = combo.both ? wind * stance : 0;
      if (both > 0) {
        const left = parts.armL, foreL = parts.forearmL, wasFlex = foreL.rotation.x;
        math.quat.rotateVec(COMBO_FIST, cave.reachR, club.position.x, club.position.y, club.position.z);
        math.quat.fromEuler(SWING_LIVE, left.rotation.x, left.rotation.y, left.rotation.z);
        if (reachArm(cave, left, foreL, cave.reachL, arm.position.x + COMBO_FIST[0] + 0.035 * cave.traits.height, arm.position.y + COMBO_FIST[1] - 0.02 * cave.traits.height, arm.position.z + COMBO_FIST[2], 0.8, -1, -0.3)) {
          math.quat.slerpTo(SWING_LIVE, cave.reachL, both);
          cave.reachL.set(SWING_LIVE);
          foreL.rotation.x = lerp(wasFlex, foreL.rotation.x, both);
        }
      }
      return;
    }
    if (cave.clubSwing === "cast" || cave.clubSwing === "charge") {
      // The charge: the wand raised to the sky over its `raise`, the head tipped up, trembling harder as the charge
      // builds, then at `fire` thrust forward over `thrust` into the cast's own throw, pointed straight at the enemy,
      // its pulse let go as the thrust lands; its `stroke` comes in seconds.
      const charging = cave.clubSwing === "charge", secs = stroke, sky = !charging && w.loadCast && cave.loadSky, raised = charging || sky;
      let tremble = 0;
      if (charging) {
        stroke = strikeEase(clamp((secs - CHARGE.fire) / CHARGE.thrust, 0, 1));
        if (secs < CHARGE.fire) tremble = CHARGE.shake[0] * clamp((secs - CHARGE.raise) / (CHARGE.fire - CHARGE.raise), 0, 1) * Math.sin(secs * CHARGE.shake[1]);
        // Squared to the front out of the last cut's turn as the wand goes up, and kept so after.
        const square = ease.inOutQuad(clamp(secs / CHARGE.raise, 0, 1));
        cave.comboTwist = w.spellTwist * (1 - square);
        if (square >= 1) w.spellTwist = 0;
        if (w.chargeArmed && secs >= CHARGE.fire + CHARGE.thrust) { w.chargeArmed = false; cave.spellBlast = true; }
      }
      const k = wind * stance, a = CAST_WIND, b = CAST_END, R = CAST.right, Lf = CAST.left, R0 = raised ? CHARGE.right : R[0], L0 = raised ? CHARGE.left : Lf[0];
      for (let i = 0; i < 4; i++) { a[i] = R0[i]; b[i] = R[1][i]; }
      a[0] += tremble;
      comboArm(COMBO_A, a); comboArm(COMBO_B, b);
      math.quat.slerpTo(COMBO_A, COMBO_B, stroke);
      const own = (w.aiming ? w.aimYaw : 0) - cave.shoulder.yaw;
      math.quat.fromAxisAngle(SWING_TURN, 0, 1, 0, own);
      math.quat.multiply(COMBO_A, SWING_TURN, COMBO_A);
      math.quat.fromEuler(SWING_LIVE, arm.rotation.x, arm.rotation.y + own, arm.rotation.z);
      math.quat.slerpTo(SWING_LIVE, COMBO_A, k);
      cave.reachR.set(SWING_LIVE);
      arm.quaternion = cave.reachR;
      const flex = lerp(hang, lerp(a[2], b[2], stroke), k);
      fore.rotation.x = -flex;
      restInFist(cave, flex, lerp(a[3], b[3], stroke) * k);
      if (stance < 1) {
        const carry = 1 - stance;
        math.quat.slerpTo(cave.reachR, MELEE_REST_ARM, carry);
        fore.rotation.x = -lerp(flex, carryFlex, carry);
        math.quat.slerpTo(cave.axeRotation, MELEE_REST_CLUB, carry);
        setVec(club.position, lerp(club.position.x, MELEE_REST_GRIP[0], carry), lerp(club.position.y, MELEE_REST_GRIP[1], carry), lerp(club.position.z, MELEE_REST_GRIP[2], carry));
      }
      keepDeltoid(cave, stance);
      // The left arm, from where it hangs now: raised at the enemy, then pulled down to the left.
      const left = parts.armL, foreL = parts.forearmL, liftL = lerp(L0[0], Lf[1][0], stroke), turnL = lerp(L0[1], Lf[1][1], stroke);
      math.quat.fromAxisAngle(SWING_TURN, 1, 0, 0, -liftL);
      math.quat.multiply(CAST_L, SWING_TURN, CAST_REST_L);
      math.quat.fromAxisAngle(SWING_TURN, 0, 1, 0, turnL + own);
      math.quat.multiply(CAST_L, SWING_TURN, CAST_L);
      math.quat.fromEuler(SWING_LIVE, left.rotation.x, left.rotation.y + own, left.rotation.z);
      math.quat.slerpTo(SWING_LIVE, CAST_L, k);
      cave.reachL.set(SWING_LIVE);
      left.quaternion = cave.reachL;
      cave.castForeL = foreL.rotation.x;
      foreL.rotation.x = lerp(foreL.rotation.x, -lerp(L0[2], Lf[1][2], stroke), k);
      cave.castOn = true; cave.castK = k;
      cave.castTwist = lerp(raised ? 0 : CAST.twist[0], CAST.twist[1], stroke) * k;
      cave.castTip = lerp(raised ? CHARGE.tip : CAST.tip[0], CAST.tip[1], stroke) * k;
      cave.castLegR = lerp(raised ? 0 : CAST.legR[0], CAST.legR[1], stroke); cave.castLegL = lerp(raised ? 0 : CAST.legL[0], CAST.legL[1], stroke);
      cave.spellLook = raised ? k * (1 - stroke) : 0;
      // The fireball leaves the wand once, as the throw comes through.
      if (!charging && w.castArmed && !w.meleeHeld && stroke >= CAST.fire) { w.castArmed = false; cave.castFire = true; }
      return;
    }
    const stab = cave.clubSwing === "stab";
    const lift = stab ? wind * lerp(STAB_DRAW - STAB_DRAW_CHARGE * w.meleeCharge, STAB_OUT, stroke)
      : back ? wind * ((1 - stroke) * -(SWING_BACK + SWING_BACK_CHARGE * w.meleeCharge) + stroke * SWING_THRUST) : lerp(SWING_LOW, SWING_HIGH, w.meleeCharge) * (1 - stroke) * wind;
    // Ready, the arm as it hangs now, with its walk's sway; swinging, the hanging arm lifted from the shoulder.
    math.quat.fromEuler(SWING_LIVE, shellAxe ? Math.min(shellAxe.shoulder, arm.rotation.x) - Math.max(0, arm.poseLean || 0) * shellAxe.lean : arm.rotation.x, arm.rotation.y + yaw, arm.rotation.z);
    math.quat.fromAxisAngle(SWING_TURN, 1, 0, 0, -lift);
    math.quat.multiply(cave.reachR, SWING_TURN, SWING_REST);
    math.quat.fromAxisAngle(SWING_TURN, 0, 1, 0, yaw);
    math.quat.multiply(cave.reachR, SWING_TURN, cave.reachR);
    math.quat.slerpTo(SWING_LIVE, cave.reachR, wind);
    cave.reachR.set(SWING_LIVE);
    arm.quaternion = cave.reachR;
    const flex = lerp(hang, stab ? lerp(STAB_DRAW_ELBOW, STAB_OUT_ELBOW, stroke) : back ? lerp(SWING_BACK_ELBOW, SWING_THRUST_ELBOW, stroke) : SWING_ELBOW, wind);
    fore.rotation.x = -flex;
    // A stab's blade turns down out of the fist to run on along the forearm as it drives out.
    // Roll the head forward through contact, keeping the shaft in the glove.
    const chop = shellAxe ? -(shellAxe.chop + clamp(w.aiming ? w.aimPitch : 0, -shellAxe.tilt, shellAxe.tilt)) * stroke * wind : 0;
    restInFist(cave, flex, stab ? STAB_TIP * wind : chop);
    // Back to the carry: the arm, the elbow's bend and the weapon ease into it together.
    if (stance < 1) {
      const carry = 1 - stance;
      math.quat.slerpTo(cave.reachR, MELEE_REST_ARM, carry);
      fore.rotation.x = -lerp(flex, carryFlex, carry);
      math.quat.slerpTo(cave.axeRotation, MELEE_REST_CLUB, carry);
      setVec(club.position, lerp(club.position.x, MELEE_REST_GRIP[0], carry), lerp(club.position.y, MELEE_REST_GRIP[1], carry), lerp(club.position.z, MELEE_REST_GRIP[2], carry));
    }
    keepDeltoid(cave, stance);
  };
  // How far a modelled body's slung weapon is turned about its own length: not at all, or a little at a time, the
  // side of it nearest the head swinging out behind, and only until none of it lies in the head. Worked out once a
  // body, from where the middle of the weapon's length sits and how far behind the body's middle the weapon lies.
  // The head is taken as its own outline from every side: its reach along each of the SLING directions (the six
  // axes and every diagonal between them), which follows the cut edges and corners of a blocky head.
  const SLING = [];
  for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) { const l = Math.hypot(x, y, z); SLING.push(x / l, y / l, z / l); }
  const SLING_REACH = new Float64Array(SLING.length / 3);
  const slingRoll = (cave, middle, z) => {
    if (cave.slingRoll !== undefined) return cave.slingRoll;
    // A weapon with a turn of its own (`slingTurn`) always lies at that turn about its length.
    if (cave.parts.club.geometry.slingTurn !== undefined) return cave.slingRoll = cave.parts.club.geometry.slingTurn;
    const club = cave.parts.club.geometry.verts, head = cave.parts.head.position, skull = cave.parts.head.geometry.verts, h = cave.traits.height;
    const lean = Math.sin(CLUB_SLING_ANGLE), rise = Math.cos(CLUB_SLING_ANGLE), slack = SLING_SLACK * h;
    SLING_REACH.fill(-Infinity);
    for (let i = 0; i < skull.length; i += 3) {
      const x = skull[i] + head.x, y = skull[i + 1] + head.y, at = skull[i + 2] + head.z;
      for (let k = 0; k < SLING_REACH.length; k++) SLING_REACH[k] = Math.max(SLING_REACH[k], x * SLING[k * 3] + y * SLING[k * 3 + 1] + at * SLING[k * 3 + 2]);
    }
    let roll = 0;
    for (; skull.length && roll > -SLING_TURN; roll -= 0.05) {
      const sin = Math.sin(roll), cos = Math.cos(roll);
      let inside = false;
      for (let i = 0; i < club.length && !inside; i += 3) {
        // The point turned about the weapon's length, then leaned across the back.
        const lx = club[i] * cos + club[i + 2] * sin, ly = club[i + 1] - middle, x = lx * rise - ly * lean, y = BACK_MIDDLE * h + lx * lean + ly * rise;
        const at = z - club[i] * sin + club[i + 2] * cos;
        inside = true;
        for (let k = 0; k < SLING_REACH.length && inside; k++) inside = x * SLING[k * 3] + y * SLING[k * 3 + 1] + at * SLING[k * 3 + 2] < SLING_REACH[k] - slack;
      }
      if (!inside) break;
    }
    return cave.slingRoll = Math.max(roll, -SLING_TURN);
  };
  // Points along every edge of a mesh, no further apart than `step`: enough to find where it would lie in something.
  // Null past EDGE_POINTS of them: a published weapon may be any shape, and the cast's take under 7,000.
  const EDGE_POINTS = 20000, LEAN_TESTS = 16e6;
  const edgePoints = (g, step) => {
    const v = g.verts, out = [], cursor = g.compactGeometry ? BL.compactGeometry.createCursor(g) : null;
    for (let f = 0; f < g.faces.length; f++) {
      const ids = (cursor ? BL.compactGeometry.readFace(g, f, cursor) : g.faces[f]).i;
      for (let k = 0; k < ids.length; k++) {
        const a = ids[k] * 3, b = ids[(k + 1) % ids.length] * 3, n = Math.max(1, Math.ceil(Math.hypot(v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]) / step));
        if (!(out.length / 3 + n <= EDGE_POINTS)) return null;
        for (let i = 0; i < n; i++) out.push(lerp(v[a], v[b], i / n), lerp(v[a + 1], v[b + 1], i / n), lerp(v[a + 2], v[b + 2], i / n));
      }
    }
    return new Float32Array(out);
  };
  // A modelled body's head, hair and all, as triangles in the body's frame (kept once a body, with `low`, the height
  // of its underside), and whether a point lies in it: where the head has a face both ahead of the point and behind
  // it, on the line through it from front to back, each by more than `slack`.
  const headTriangles = (cave) => {
    if (cave.headTriangles) return cave.headTriangles;
    const head = cave.parts.head, g = head.geometry, v = g.verts, p = head.position, out = [];
    const cursor = g.compactGeometry ? BL.compactGeometry.createCursor(g) : null;
    let low = Infinity;
    for (let f = 0; f < g.faces.length; f++) {
      const ids = (cursor ? BL.compactGeometry.readFace(g, f, cursor) : g.faces[f]).i, first = ids[0] * 3;
      for (let k = 1; k + 1 < ids.length; k++) {
        const b = ids[k] * 3, c = ids[k + 1] * 3;
        out.push(v[first] + p.x, v[first + 1] + p.y, v[first + 2] + p.z, v[b] + p.x, v[b + 1] + p.y, v[b + 2] + p.z, v[c] + p.x, v[c + 1] + p.y, v[c + 2] + p.z);
        low = Math.min(low, v[first + 1] + p.y, v[b + 1] + p.y, v[c + 1] + p.y);
      }
    }
    const tris = cave.headTriangles = new Float32Array(out);
    tris.low = low;
    return tris;
  };
  const inHead = (tris, x, y, z, slack) => {
    let ahead = false, behind = false;
    for (let i = 0; i < tris.length; i += 9) {
      const ax = tris[i], ay = tris[i + 1], bx = tris[i + 3], by = tris[i + 4], cx = tris[i + 6], cy = tris[i + 7];
      if (x < ax && x < bx && x < cx || x > ax && x > bx && x > cx || y < ay && y < by && y < cy || y > ay && y > by && y > cy) continue;
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, w = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const at = u * tris[i + 2] + w * tris[i + 5] + (1 - u - w) * tris[i + 8];
      if (at > z + slack) ahead = true; else if (at < z - slack) behind = true;
      if (ahead && behind) return true;
    }
    return false;
  };
  // How far a modelled body's slung rifle leans across its back when it lies on it at (x, z): as every rifle does
  // (`from`), or further, a little at a time, until its barrel passes beside the head and no part of it is in the
  // head; and never past GUN_LEAN_MOST, where it stays up on the back and its barrel passes through whatever hair
  // hangs that low. Worked out once a body for each place it is slung.
  const slungLean = (cave, x, z, from, key) => {
    if (cave[key] !== undefined) return cave[key];
    const h = cave.traits.height, tris = headTriangles(cave), y = 0.24 * h, slack = SLING_SLACK * h;
    const scale = cave.parts.gun.scale.x;
    const points = cave.gunPoints || (cave.gunPoints = edgePoints(cave.parts.gunBody.geometry, 0.03 * h));
    // Too much to try each lean (the cast's is half of it at the most): it takes the furthest.
    if (!points || points.length / 3 * (tris.length / 9) > LEAN_TESTS) return cave[key] = GUN_LEAN_MOST;
    let clear = 0;
    for (let lean = from; lean <= GUN_LEAN_MOST + 1e-9 && !clear; lean += 0.05) {
      math.quat.fromEuler(GUN_ARM, 0, 0, -lean);
      math.quat.fromEuler(GUN_GRIP, -Math.PI / 2, Math.PI, -Math.PI / 2);
      math.quat.multiply(GUN_SIGHT, GUN_ARM, GUN_GRIP);
      let inside = false;
      for (let i = 0; i < points.length && !inside; i += 3) {
        math.quat.rotateVec(MUZZLE, GUN_SIGHT, points[i] * scale, points[i + 1] * scale, points[i + 2] * scale);
        inside = y + MUZZLE[1] > tris.low && inHead(tris, x + MUZZLE[0], y + MUZZLE[1], z + MUZZLE[2], slack);
      }
      if (!inside) clear = lean;
    }
    return cave[key] = clear || GUN_LEAN_MOST;
  };
  // How far a modelled body's slung primary leans out when it hangs beside its pack, the middle of its length at
  // (x, the middle of the back, z): nearly upright, or further out a little at a time until none of it is in the
  // head. Worked out once a body; 0 when no lean clears the head, and it lies on the pack instead.
  const besideLean = (cave, x, z, middle) => {
    if (cave.clubLeanPacked !== undefined) return cave.clubLeanPacked;
    const h = cave.traits.height, tris = headTriangles(cave), y = BACK_MIDDLE * h, slack = SLING_SLACK * h, points = edgePoints(cave.parts.club.geometry, 0.08 * h);
    if (!points || points.length / 3 * (tris.length / 9) > LEAN_TESTS) return cave.clubLeanPacked = 0;
    let clear = 0;
    for (let lean = 0.05; lean <= GUN_LEAN_EASY + 1e-9 && !clear; lean += 0.05) {
      const sin = Math.sin(lean), cos = Math.cos(lean);
      let inside = false;
      for (let i = 0; i < points.length && !inside; i += 3) {
        const along = points[i + 1] - middle, up = y - points[i] * sin + along * cos;
        inside = up > tris.low && inHead(tris, x + points[i] * cos + along * sin, up, z + points[i + 2], slack);
      }
      if (!inside) clear = lean;
    }
    return cave.clubLeanPacked = clear;
  };
  // Turns a modelled arm by `turn` about its line from the shoulder to the hand, into `out`: the hand stays where it
  // is and turns about the arm's length as it would about its forearm, which for a straight arm is the same line.
  const SWIVEL = math.quat.create(), SWIVEL_AXIS = new Float64Array(3);
  const swivelArm = (cave, arm, forearm, out, turn) => {
    const e = cave.elbow, k = cave.armScale, flex = -forearm.rotation.x;
    math.quat.rotateVec(SWIVEL_AXIS, arm.quaternion, 0, (e.y - e.length * Math.cos(flex)) * k, (e.z + e.length * Math.sin(flex)) * k);
    const l = Math.hypot(SWIVEL_AXIS[0], SWIVEL_AXIS[1], SWIVEL_AXIS[2]);
    if (l < 1e-6) return;
    // Toward the shoulder, as the forearm's own length runs.
    math.quat.fromAxisAngle(SWIVEL, -SWIVEL_AXIS[0] / l, -SWIVEL_AXIS[1] / l, -SWIVEL_AXIS[2] / l, turn);
    math.quat.multiply(out, SWIVEL, arm.quaternion);
    arm.quaternion = out;
  };
  // Puts a modelled arm's hand on the rifle's wood: the wood's middle at (tx, ty, tz), running along (ax, ay, az),
  // halfX and halfY its half width and half height in the rifle's frame (whose turn is g), the elbow toward the pole.
  // The wood is about as thick as a fist, so a fist closed round it would have the wood showing through it. The
  // hand holds it in its palm instead: it lies against the wood on the side its palm faces, with the wood sunk
  // into the palm, so the hand overlaps the wood and covers it there. `sink` is how far, of the palm's distance from
  // the middle of its fist: at 1 the wood reaches the middle of the fist, and past that only the back of the hand
  // stands out of the wood. The palm faces square to the wood and the forearm, so the arm is placed again from
  // where the first placing left the forearm, twice. The thumb lies across the fingers on the palm's side, so it
  // is sunk in the wood: the wood stands out past it, and the fist sits back toward its wrist as far as keeps the
  // thumb's end (`fist.tip`) inside every face of the wood, so the thumb never shows through it. The arm reaches
  // for wherever that puts the fist; the hand stays at its wrist. It returns the hand's turn about its forearm, and
  // leaves the fist's middle in HOLD_AT.
  // Narrows HOLD_FIT to where `x` may be for `a + b * x`, a point's place across one face of a part, to stay no
  // further than `half` from its middle; `fitted` reads it: the low end, or with `high` the high end, or the middle
  // where nothing fits.
  const HOLD_FIT = new Float64Array(2), HOLD_AT = new Float64Array(3);
  const narrow = (a, b, half) => {
    if (Math.abs(b) < 1e-6) return;
    const low = (-half - a) / b, high = (half - a) / b;
    HOLD_FIT[0] = Math.max(HOLD_FIT[0], Math.min(low, high));
    HOLD_FIT[1] = Math.min(HOLD_FIT[1], Math.max(low, high));
  };
  const fitted = (high) => HOLD_FIT[0] <= HOLD_FIT[1] ? HOLD_FIT[high ? 1 : 0] : (HOLD_FIT[0] + HOLD_FIT[1]) / 2;
  const holdPart = (cave, arm, forearm, out, g, tx, ty, tz, ax, ay, az, halfX, halfY, sink, px, py, pz) => {
    reachArm(cave, arm, forearm, out, tx, ty, tz, px, py, pz);
    for (let pass = 0; pass < 2; pass++) {
      const flex = -forearm.rotation.x;
      math.quat.rotateVec(MUZZLE, out, 0, Math.cos(flex), -Math.sin(flex));
      const fx = MUZZLE[0], fy = MUZZLE[1], fz = MUZZLE[2];
      let zx = ay * fz - az * fy, zy = az * fx - ax * fz, zz = ax * fy - ay * fx;
      const zl = Math.hypot(zx, zy, zz) || 1;
      zx /= zl; zy /= zl; zz /= zl;
      // Toward the knuckles: down the forearm, square to the part.
      const along = fx * ax + fy * ay + fz * az;
      let kx = along * ax - fx, ky = along * ay - fy, kz = along * az - fz;
      const kl = Math.hypot(kx, ky, kz) || 1;
      kx /= kl; ky /= kl; kz /= kl;
      // Both lines in the part's own frame, across it. How far the part reaches toward the palm: its half width and
      // half height along that line.
      FINGER_INVERSE[0] = -g[0]; FINGER_INVERSE[1] = -g[1]; FINGER_INVERSE[2] = -g[2]; FINGER_INVERSE[3] = g[3];
      math.quat.rotateVec(MUZZLE, FINGER_INVERSE, zx, zy, zz);
      const palmX = MUZZLE[0], palmY = MUZZLE[1], reach = halfX * Math.abs(palmX) + halfY * Math.abs(palmY), cover = THUMB_COVER * cave.traits.height;
      math.quat.rotateVec(MUZZLE, FINGER_INVERSE, kx, ky, kz);
      const knuckleX = MUZZLE[0], knuckleY = MUZZLE[1];
      // A point of the thumb's end, (z, y) in the hand, stands at `palm * (z - d) + knuckle * (back - y)` across the
      // part, with the fist `d` out from the part's middle and `back` toward the knuckles. The face the palm looks
      // through sets `d`, no nearer than the sink puts it; the face across the knuckles sets `back`, never toward the
      // knuckles. Each is fitted to every point with the other where it stands, three times over.
      const tip = cave.fist.tip, faceX = Math.abs(palmX) > Math.abs(palmY);
      const palmA = faceX ? palmX : palmY, knuckleA = faceX ? knuckleX : knuckleY, halfA = (faceX ? halfX : halfY) - cover;
      const palmB = faceX ? palmY : palmX, knuckleB = faceX ? knuckleY : knuckleX, halfB = (faceX ? halfY : halfX) - cover;
      const sunk = reach + cave.fist.palm * (1 - sink);
      let d = sunk, back = 0;
      for (let fit = 0; fit < 3; fit++) {
        HOLD_FIT[0] = -Infinity; HOLD_FIT[1] = Infinity;
        for (let i = 0; i < tip.length; i += 2) narrow(palmA * tip[i] + knuckleA * (back - tip[i + 1]), -palmA, halfA);
        d = Math.max(sunk, fitted(false));
        HOLD_FIT[0] = -Infinity; HOLD_FIT[1] = Infinity;
        for (let i = 0; i < tip.length; i += 2) narrow(palmB * (tip[i] - d) - knuckleB * tip[i + 1], knuckleB, halfB);
        back = Math.min(0, fitted(true));
      }
      HOLD_AT[0] = tx - zx * d + kx * back; HOLD_AT[1] = ty - zy * d + ky * back; HOLD_AT[2] = tz - zz * d + kz * back;
      reachArm(cave, arm, forearm, out, HOLD_AT[0], HOLD_AT[1], HOLD_AT[2], px, py, pz);
    }
    return handTurn(arm, forearm, ax, ay, az);
  };
  // A cap centred on the joint needs no translational correction. Only the
  // round rig has its head and torso in one shell around those joints.
  // The head mesh is also its back. Keep the gear in root space
  // for first person, but rotate its resting offsets about the head pivot.
  const followShell = (head, node) => {
    const r = head.rotation, p = node.position, o = head.position;
    if (!node.quaternion) setVec(node.rotation, r.x, r.y, r.z);
    if (!r.x && !r.y && !r.z) return;
    math.quat.fromEuler(GUN_ARM, r.x, r.y, r.z);
    math.quat.rotateVec(MUZZLE, GUN_ARM, p.x - o.x, p.y - o.y, p.z - o.z);
    setVec(p, o.x + MUZZLE[0], o.y + MUZZLE[1], o.z + MUZZLE[2]);
    if (node.quaternion) math.quat.multiply(node.quaternion, GUN_ARM, node.quaternion);
  };
  const shellRig = cave => !!cave.traits?.shell && !!cave.parts.fingersR?.skins?.closed && !!cave.parts.fingersL?.skins?.closed;
  const weaponViewNodes = cave => {
    const p = cave.parts, nodes = [p.armR, p.fingersR, p.gunBody, p.gunFlash, ...p.gunBananas];
    if (shellRig(cave) && cave.traits.stoneAxe) nodes.push(p.forearmR, p.club);
    return nodes;
  };
  // Leave room for the stock and the fingers wrapped around it. A beard below
  // the support hand can stand farther forward than the shirt.
  const rifleClearance = cave => {
    const { torso, head, armR } = cave.parts, h = cave.traits.height, bounds = cave.gunHeadBounds;
    const chest = torso.position.z + cave.clubTorsoBounds.max[2] * torso.scale.z + 0.22 * h;
    const chin = head.position.y + bounds.min[1] * head.scale.y;
    return chin < armR.position.y - 0.16 * h ? Math.max(chest, head.position.z + bounds.max[2] * head.scale.z + 0.185 * h) : chest;
  };
  // A modelled body's hands on its rifle, wherever the rifle has been put. Aiming, the right is round the pistol
  // grip. With `straight` the rifle goes out to full reach before the shoulder and elbow are fitted.
  // Carrying (`both`), the right holds the stock and the left the handguard,
  // elbows down and out, each fist's thumb toward the muzzle; the rifle then moves across the body until the two
  // fists are as far either side of its middle, and the hands take it again there.
  const gripRifle = (cave, both, straight, load = 0) => {
    const parts = cave.parts, gun = parts.gun, g = gun.quaternion, h = cave.traits.height * gun.scale.x, p = gun.position;
    math.quat.rotateVec(MUZZLE, g, 0, -0.14 * h, -0.184 * h);
    let rx = p.x + MUZZLE[0], ry = p.y + MUZZLE[1], rz = p.z + MUZZLE[2];
    const bend = straight && cave.weapon.aiming && !parts.forearmR.studyElbow;
    if (straight) {
      const e = cave.elbow, s = parts.armR.position, d = Math.hypot(rx - s.x, ry - s.y, rz - s.z), k = (Math.hypot(e.y, e.z) + e.length) * cave.armScale * 0.999 / d - 1;
      const dx = (rx - s.x) * k, dy = (ry - s.y) * k, dz = (rz - s.z) * k;
      p.x += dx; p.y += dy; p.z += dz; rx += dx; ry += dy; rz += dz;
      // Fit the shoulder after placing the grip. The elbow can then bend around
      // the cheek without shifting the muzzle or rolling the forearm back into it.
      if (bend) advanceShoulders(cave, 0.085 * cave.traits.height);
      reachArm(cave, parts.armR, parts.forearmR, cave.reachR, rx, ry, rz, bend ? -1.2 : -0.8, -1, -0.4);
    }
    if (both && shellRig(cave)) {
      // Keep the gloves on the wood and let the elbows clear the curved sides of the shell.
      math.quat.rotateVec(MUZZLE, g, 0, -0.02 * h, cave.traits.shell.rifle.stock * h);
      reachArm(cave, parts.armR, parts.forearmR, cave.reachR, p.x + MUZZLE[0], p.y + MUZZLE[1], p.z + MUZZLE[2], -0.6, -1, 0.2);
      math.quat.rotateVec(MUZZLE, g, 0, -0.012 * h, cave.traits.shell.rifle.guard * h);
      reachArm(cave, parts.armL, parts.forearmL, cave.reachL, p.x + MUZZLE[0], p.y + MUZZLE[1], p.z + MUZZLE[2], 0.6, -1, 0.2);
      return;
    }
    if (both) {
      // Spread the grips along the wood and bring the elbows forward around a broad chest.
      const wide = broadRifle(cave), fitted = !wide && !parts.forearmR.studyElbow, elbowY = wide ? -0.6 : -1;
      const stock = (wide ? -0.425 : -0.29) * h;
      const guard = wide ? 0.28 * h : Math.max(GUARD_MIDDLE * h, GUARD_END * h - cave.fist.span);
      if (wide) {
        // Carry high across the chest, with the magazine tipped out over the belly. Leave enough
        // reach for the hands to come in from the shoulders, even on a shorter baked arm.
        const e = cave.elbow, reach = (Math.hypot(e.y, e.z) + e.length) * cave.armScale;
        math.quat.fromEuler(g, -0.25 - 0.12 * load, Math.PI / 2 - 0.12, -0.8 + 0.24 * load);
        setVec(p, -(stock + guard) / 2, parts.armR.position.y - 0.02 * cave.traits.height,
          parts.armR.position.z + Math.min(0.49 * cave.traits.height, 0.88 * reach));
      } else if (fitted) {
        // Keep the low diagonal carry. Turn the stock across the waist before a deep
        // torso or a low beard pushes the support hand past full extension.
        const height = cave.traits.height, e = cave.elbow;
        const reach = (Math.hypot(e.y, e.z) + e.length) * cave.armScale;
        const gap = rifleClearance(cave) - p.z;
        const fit = clamp(gap / (0.12 * height), 0, 1);
        math.quat.fromEuler(g, -0.53 + 0.19 * fit, Math.PI - 2.23 + 0.43 * fit, 0);
        advanceShoulders(cave, clamp(gap - 0.02 * height, 0, 0.12 * height));
        p.z += clamp(gap, 0, Math.max(0, parts.armR.position.z + 0.74 * reach - p.z));
      }
      math.quat.rotateVec(MUZZLE, g, 0, 0, 1);
      const bx = MUZZLE[0], by = MUZZLE[1], bz = MUZZLE[2];
      for (let pass = 0; pass < 2; pass++) {
        math.quat.rotateVec(MUZZLE, g, 0, -0.02 * h, stock);
        cave.handTurnR = holdPart(cave, parts.armR, parts.forearmR, cave.reachR, g, p.x + MUZZLE[0], p.y + MUZZLE[1], p.z + MUZZLE[2], -bx, -by, -bz, 0.0385 * h, 0.047 * h, STOCK_SINK, fitted ? -0.68 : -0.8, elbowY, wide ? 1 : fitted ? 0.32 : -0.4);
        const right = HOLD_AT[0];
        math.quat.rotateVec(MUZZLE, g, 0, -0.012 * h, guard);
        cave.handTurnL = holdPart(cave, parts.armL, parts.forearmL, cave.reachL, g, p.x + MUZZLE[0], p.y + MUZZLE[1], p.z + MUZZLE[2], bx, by, bz, 0.045 * h, 0.061 * h, GUARD_SINK, fitted ? 0.38 : 0.8, elbowY, wide ? 1 : fitted ? 0.4 : -0.3);
        if (pass === 0) p.x -= (right + HOLD_AT[0]) / 2;
      }
      return;
    }
    if (!parts.armR.quaternion) return;
    math.quat.rotateVec(MUZZLE, g, 0, -0.97, -0.26);
    const ax = MUZZLE[0], ay = MUZZLE[1], az = MUZZLE[2];
    cave.handTurnR = handTurn(parts.armR, parts.forearmR, ax, ay, az);
    // Held straight out, the whole arm turns from the shoulder, about its own line to the grip, as far as the hand
    // would turn on its forearm, so the wrist stays in line with the hand. The hand stays where it is and turns
    // only by what is left.
    if (straight && !bend) {
      swivelArm(cave, parts.armR, parts.forearmR, cave.reachR, cave.handTurnR);
      cave.handTurnR = handTurn(parts.armR, parts.forearmR, ax, ay, az);
    }
  };
  // Keep the stock in the right palm while the left hand reaches for the spare.
  const fitRifleSwap = cave => {
    const w = cave.weapon, parts = cave.parts, gun = parts.gun, q = gun.quaternion, p = gun.position;
    const h = cave.traits.height, size = h * gun.scale.x, e = cave.elbow;
    const phase = swapPhase(w.swapTime), take = hipReach(phase), lift = swapEase((phase - 0.41) / 0.56);
    const turn = swapEase(phase / 0.72), right = parts.armR, left = parts.armL;
    const reach = (Math.hypot(e.y, e.z) + e.length) * cave.armScale;
    const torso = parts.torso, bounds = cave.clubTorsoBounds;
    const depth = Math.min(reach * 0.81, Math.max(reach * 0.62, rifleClearance(cave)));
    // On a deep chest bring the shoulders forward with the reach, then release them on return.
    advanceShoulders(cave, clamp(depth - 0.59 * reach - w.bashOffset, 0, 0.1 * h) * take);
    const tx = 0.03 * h, ty = right.position.y - 0.43 * reach, tz = Math.max(depth, right.position.z + 0.57 * reach);
    math.quat.fromEuler(GUN_SWAP_TARGET, -0.37, 1.35, -0.16);
    math.quat.slerpTo(q, GUN_SWAP_TARGET, turn);
    setVec(p, lerp(p.x, tx, turn), lerp(p.y, ty, turn), lerp(p.z, tz, turn));
    math.quat.rotateVec(MUZZLE, q, 0, 0, 1);
    const bx = MUZZLE[0], by = MUZZLE[1], bz = MUZZLE[2];
    math.quat.rotateVec(MUZZLE, q, 0, -0.02 * size, -0.29 * size);
    cave.handTurnR = holdPart(cave, right, parts.forearmR, cave.reachR, q,
      p.x + MUZZLE[0], p.y + MUZZLE[1], p.z + MUZZLE[2], -bx, -by, -bz, 0.0385 * size, 0.047 * size, STOCK_SINK, parts.forearmR.studyElbow ? -0.8 : -0.68, -1, lerp(parts.forearmR.studyElbow ? -0.4 : 0.32, 0.45, take));

    // Trace an arc around the torso and meet the well at the rifle's scale. On the way
    // back the outgoing magazine returns to its new belt slot after the ammunition changes.
    const spare = cave.magazineModels[w.swapMagazine], node = spare.node, rotation = spare.handRotation;
    math.quat.fromEuler(rotation, torso.rotation.x, torso.rotation.y, torso.rotation.z);
    math.quat.rotateVec(MUZZLE, rotation, bounds.max[0] * torso.scale.x + 0.039 * h, 0.035 * h * torso.scale.y, magazineBeltZ(cave, w.swapMagazine));
    const x = torso.position.x + MUZZLE[0], y = torso.position.y + MUZZLE[1], z = torso.position.z + MUZZLE[2];
    math.quat.rotateVec(MUZZLE, q, 0, -0.1825 * size, 0.0675 * size);
    const arc = 4 * lift * (1 - lift), scale = lerp(h, size, lift);
    // With two spares, one leg of the exchange can reach behind the hip.
    const swing = w.spareAmmo.length === 2 ? 0.17 : 0.12;
    setVec(node.position, lerp(x, p.x + MUZZLE[0], lift) + swing * h * arc,
      lerp(y, p.y + MUZZLE[1], lift), lerp(z, p.z + MUZZLE[2], lift) + 0.14 * h * arc);
    setVec(node.scale, scale, scale, scale);
    math.quat.slerpTo(rotation, q, lift);
    node.quaternion = rotation;

    // Start at the supporting hand's current position, then sweep outside the hip.
    const fore = parts.forearmL, flex = -fore.rotation.x;
    if (!left.quaternion) math.quat.fromEuler(GUN_ARM, left.rotation.x, left.rotation.y, left.rotation.z);
    math.quat.rotateVec(MUZZLE, left.quaternion || GUN_ARM, 0, (e.y - e.length * Math.cos(flex)) * cave.armScale, (e.z + e.length * Math.sin(flex)) * cave.armScale);
    const out = 4 * take * (1 - take);
    // Start with the elbow from the two-handed carry and turn it out as the hand lets go.
    const release = fore.studyElbow ? 0 : 1 - take;
    if (!reachArm(cave, left, fore, cave.reachL,
      lerp(left.position.x + MUZZLE[0], node.position.x + (0.105 - 0.052 * lift) * h, take) + out * 0.105 * h,
      lerp(left.position.y + MUZZLE[1], node.position.y + 0.07 * (1 - lift) * h, take),
      lerp(left.position.z + MUZZLE[2], node.position.z + 0.065 * (1 - lift) * h, take) + out * 0.12 * h,
      lerp(1, 0.38, release), -1, lerp(-0.5, 0.4, release) + 0.95 * lift)) return;
    const start = cave.handTurnL ?? -Math.PI / 2;
    math.quat.rotateVec(MUZZLE, rotation, 0, 1, 0);
    const delta = handTurn(left, fore, MUZZLE[0], MUZZLE[1], MUZZLE[2]) - start;
    cave.handTurnL = start + Math.atan2(Math.sin(delta), Math.cos(delta)) * take;
  };
  // Keep the stock in the right palm while the left comes off the wood. Swing out past the
  // widest part of the shirt before coming up to the magazine. HOLD_AT is the last grip fitted.
  const loadBroadRifle = (cave, phase) => {
    const w = cave.weapon, parts = cave.parts, arm = parts.armL, gun = parts.gun, h = cave.traits.height;
    const swapping = w.swapTime > 0 && w.swapMagazine < w.spareAmmo.length;
    const take = ease.inOutQuad(Math.min(1, phase * 3));
    const lift = ease.inOutQuad(Math.max(0, (phase * 3 - 1) / 2));
    const arc = 4 * lift * (1 - lift), hip = cave.clubTorsoBounds.max[0] + 0.039 * h;
    const size = h * gun.scale.x;
    math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.1825 * size, 0.0675 * size);
    const x = lerp(hip, gun.position.x + MUZZLE[0] + 0.1 * h, lift) + 0.18 * h * arc;
    const y = lerp(0.035 * h, gun.position.y + MUZZLE[1], lift);
    const beltZ = swapping ? magazineBeltZ(cave, w.swapMagazine) : parts.legL.position.z;
    const z = lerp(beltZ, gun.position.z + MUZZLE[2], lift) + 0.18 * h * arc;
    if (swapping) {
      const spare = cave.magazineModels[w.swapMagazine], node = spare.node;
      setVec(node.position, x, y, z);
      setVec(node.scale, h, h, h);
      math.quat.fromEuler(spare.handRotation, 0, 0, 0);
      math.quat.slerpTo(spare.handRotation, gun.quaternion, lift);
      node.quaternion = spare.handRotation;
    }
    const out = 4 * take * (1 - take);
    reachArm(cave, arm, parts.forearmL, cave.reachL,
      lerp(HOLD_AT[0], x + 0.09 * h, take) + 0.16 * h * out,
      lerp(HOLD_AT[1], y + (0.15 - 0.1 * lift) * h, take),
      lerp(HOLD_AT[2], z + (0.11 - 0.155 * lift) * h, take) + 0.18 * h * out, 1, -0.3, 0.3 + 0.6 * lift);
    const turn = handTurn(arm, parts.forearmL, 0, 1, 0);
    cave.handTurnL += Math.atan2(Math.sin(turn - cave.handTurnL), Math.cos(turn - cave.handTurnL)) * take;
    if (parts.snack.visible) {
      const e = cave.elbow, flex = -parts.forearmL.rotation.x;
      setVec(parts.snack.position, -0.065 * h, e.y - e.length * Math.cos(flex), e.z + e.length * Math.sin(flex));
    }
  };
  const handSkin = (fingers, skin) => {
    const skins = fingers.skins;
    if (skins?.open) fingers.geometry = skins[skin];
  };
  const poseFingers = (arm, fingers, held, side, turn = null) => {
    fingers.highlight = arm.highlight;
    // Select a square side with an exact quarter turn about the palm. The
    // pair keeps its spacing and follows every rotation of the hand.
    // Weapon grips already roll the whole wrist inward, using the front side.
    math.quat.fromEuler(fingers.quaternion, 0, turn !== null ? turn : held && arm.quaternion ? 0 : side * Math.PI / 2, 0);
  };
  // Lying down bypasses the usual grip pass. Release the last item and turn both palms inward.
  const restHands = parts => {
    handSkin(parts.fingersL, "open"); handSkin(parts.fingersR, "open");
    poseFingers(parts.armL, parts.fingersL, false, -1);
    poseFingers(parts.armR, parts.fingersR, false, 1);
  };
  // Keep the change of bend smooth through takeoff and stopping. The swing is
  // tied to the existing step phase, so the leading forearm folds a little more.
  const strideFlex = (cave, side) => (cave.strideBend ?? lerp(cave.elbow.walk, cave.elbow.run ?? cave.elbow.walk, cave.gaitMix))
    + side * 0.14 * Math.sin(cave.gaitPhase);
  const looseElbow = (cave, side) => {
    const seat = cave.camp.seat;
    if (seat && !seat.lying && !seat.ground && models.deepBody(cave)) return seat.counterHeight ? 1.02 : .86;
    if (cave.elbow.walk !== undefined) {
      if (cave.gait === GAIT.walk) return strideFlex(cave, side);
      if (cave.gait === GAIT.stand && !cave.camp.seat && !cave.bedTravel.mode && !cave.restLower) return cave.strideBend ?? cave.elbow.rest;
    }
    return cave.elbow.relaxed;
  };
  const STAND_ARM = 0.31;
  const looseArm = (cave, arm, fore, side) => {
    const bend = looseElbow(cave, side);
    fore.rotation.x = -bend;
    if (!shellRig(cave)) return;
    const pose = cave.traits.shell.stance;
    // Ease the free arm toward its hanging pose at a walk. The axe still uses the full
    // carry bend. Local arms follow the damped bend, remote arms the shared stride mix.
    if (cave.gait === GAIT.walk) {
      const e = cave.elbow;
      const run = cave.strideBend !== undefined && e.run > e.walk
        ? clamp((cave.strideBend - e.walk) / (e.run - e.walk), 0, 1) : cave.gaitMix;
      const swing = side > 0 ? cave.freeArmR : cave.freeArmL;
      if (arm.rotation.x === swing) arm.rotation.x = lerp(swing, pose.shoulder, 0.4 * (1 - run));
      fore.rotation.x = -lerp(bend, pose.elbow, 0.5 * (1 - run));
    }
    // Only lower a free arm still in its standing pose. The upper
    // sleeve runs back from the shoulder, so tip it forward as the walk settles.
    if (cave.gait === GAIT.stand && arm.rotation.x === STAND_ARM
      && !cave.camp.seat && !cave.bedTravel.mode && !cave.restLower) {
      const rest = clamp((cave.elbow.walk - bend) / (cave.elbow.walk - cave.elbow.rest), 0, 1);
      // Fold the downhill arm forward as the shoulder drops in a peek.
      const lean = Math.sqrt(clamp(side * arm.poseLean * 2, 0, 1));
      arm.rotation.x = lerp(STAND_ARM, pose.shoulder + pose.lean * lean, rest);
      const clearance = side < 0 && cave.weapon.equipped && cave.weapon.aiming ? 0.09 : 0;
      arm.rotation.z = lerp(arm.rotation.z, -side * pose.spread + clearance, rest);
      fore.rotation.x = -lerp(bend, pose.elbow + pose.fold * lean, rest);
    }
  };
  // Align the channel through the fingers (local X) with the handle.
  // The axis arrives in the parent arm's space for an axe and root space
  // for a rifle. Undo the forearm's bend before solving wrist roll and tilt.
  const wrapGrip = (fingers, fore, arm, q, y, z) => {
    math.quat.rotateVec(MUZZLE, q, 0, y, z);
    alignGrip(fingers, fore, arm, MUZZLE[0], MUZZLE[1], MUZZLE[2]);
  };
  const alignGrip = (fingers, fore, arm, x, y, z) => {
    if (arm) {
      const a = arm.quaternion;
      // A target on the elbow pole has no unique bend. Keep the resting wrist.
      if (!a) return;
      FINGER_INVERSE[0] = -a[0]; FINGER_INVERSE[1] = -a[1]; FINGER_INVERSE[2] = -a[2]; FINGER_INVERSE[3] = a[3];
      math.quat.rotateVec(MUZZLE, FINGER_INVERSE, x, y, z);
      x = MUZZLE[0]; y = MUZZLE[1]; z = MUZZLE[2];
    }
    const c = Math.cos(fore.rotation.x), s = Math.sin(fore.rotation.x);
    const rise = y * c + z * s, depth = z * c - y * s;
    math.quat.fromEuler(fingers.quaternion, 0, Math.atan2(-depth, x), Math.atan2(rise, Math.hypot(x, depth)));
  };
  const poseHands = (cave, leftSupportsGun = false, elapsed) => {
    const parts = cave.parts, drawn = cave.weapon.carry === "hands";
    const rightHeld = parts.club.visible && parts.club.parent === parts.armR || drawn || (cave.weapon.reloadSpare && cave.weapon.spareAmmo.length > 0);
    const leftHeld = parts.snack.visible || cave.traits.cigarette || leftSupportsGun
      || shellRig(cave) && (cave.weapon.reloading || cave.weapon.reloadHandoff)
      || parts.club.visible && parts.club.parent === parts.armL;
    // A modelled body with a relaxed bend of its own lets an empty hand hang by it, down at its side, wherever
    // nothing else has placed that arm.
    const relaxed = cave.modelled && cave.elbow.relaxed !== undefined;
    if ((relaxed || cave.traits.baked) && !cave.weapon.reloading && !cave.weapon.reloadHandoff && !cave.weapon.swapTime) {
      const rest = -cave.elbow.rest, w = cave.weapon;
      const freeR = !rightHeld && !parts.armR.quaternion && parts.forearmR.rotation.x === rest;
      const freeL = !leftHeld && !parts.armL.quaternion && parts.forearmL.rotation.x === rest;
      const motion = elapsed !== undefined && cave.traits.baked && (cave.gait === GAIT.walk || cave.gait === GAIT.stand)
        && !cave.camp.seat && !cave.bedTravel.mode && !cave.restLower && !(cave.cheer > 0) && !cave.build
        && !(cave.catchT > 0 || cave.yawn > 0 || cave.hop > 0) && !cave.camp.burning && !cave.camp.rolling
        && !cave.shownLean && !w.aiming && !w.meleeTime && !w.meleeReadyTime && !w.bashTime && !leftSupportsGun
        && !cave.remoteSeated && !w.burstRemaining && !(w.recoil > 0) && cave.work.phase !== "shoot"
        && cave.state !== "sleeping" && !cave.skate && !cave.pet?.mount && !cave.pet?.remoteRide && !cave.pushT && !cave.camp.panic.active
        && !parts.snack.visible && !w.meleeHeld && BL.characterLive?.movements?.(cave.traits.baked);
      if (motion) {
        const pose = cave.personalPose || (cave.personalPose = makeDrawPose(cave));
        pose.motion = motion; pose.elapsed = elapsed;
        pose.right = freeR && parts.armR.rotation.x === cave.freeArmR;
        pose.left = freeL && parts.armL.rotation.x === cave.freeArmL;
        cave.root.drawPose = pose;
      }
      if (relaxed && freeR) looseArm(cave, parts.armR, parts.forearmR, 1);
      if (relaxed && freeL) looseArm(cave, parts.armL, parts.forearmL, -1);
    }
    const grip = cave.camp.seat?.grip;
    const controls = grip && shellRig(cave) && !leftHeld && !rightHeld;
    if (controls) {
      // Both hands follow the actual bar, including the rower's moving handle.
      const seat = cave.camp.seat, wheel = seat.steeringWheel, fit = cave.traits.shell.controls;
      const y = wheel ? 0.337 - fit.seatLift : grip.y, z = wheel ? 1.173 - fit.seatForward : seat.crank ? fit.crank : grip.z;
      const shift = wheel ? fit.wheelShift : 0, span = wheel ? grip.x : fit.barSpan, pole = wheel ? fit.wheelPole : fit.barPole;
      reachArm(cave, parts.armR, parts.forearmR, cave.reachR, shift - span, y, z, -pole, -1, 0);
      reachArm(cave, parts.armL, parts.forearmL, cave.reachL, shift + span, y, z, pole, -1, 0);
    } else if (grip && models.deepBody(cave)) {
      if (!rightHeld) reachArm(cave, parts.armR, parts.forearmR, cave.reachR, -grip.x, grip.y, grip.z, -.8, -1, -.16);
      if (!leftHeld) reachArm(cave, parts.armL, parts.forearmL, cave.reachL, grip.x, grip.y, grip.z, .8, -1, -.16);
    }
    poseFingers(parts.armR, parts.fingersR, rightHeld, 1, cave.handTurnR);
    poseFingers(parts.armL, parts.fingersL, leftHeld, -1, cave.handTurnL);
    if (shellRig(cave)) {
      const w = cave.weapon, fit = cave.traits.shell.handling;
      const loading = w.reloading || w.reloadHandoff > 0 || w.reloadHandoff < 0 && (w.reloadSpare || !leftSupportsGun);
      let angle = 0;
      if (loading) {
        // One banana enters per half-period. Pull the empty glove back
        // along the same arc between successive rounds and handoffs.
        const spare = w.reloadSpare && w.spareAmmo.length > 0, phase = cave.glovePhase ?? 0;
        const handoff = clamp(w.reloadHandoffTime / RELOAD_HANDOFF_TIME, 0, 1);
        const t = w.reloadHandoff < 0 ? ease.inOutQuad(Math.abs(2 * handoff - 1))
          : w.reloadHandoff ? ease.inOutQuad(clamp((w.reloadHandoffTime - RELOAD_HANDOFF_TIME) / RELOAD_FULL_HOLD, 0, 1))
            + ease.inOutQuad(Math.max(0, 1 - 2 * handoff))
          : phase < 0.34 ? 1 - ease.inOutQuad(phase / 0.34) : ease.inOutQuad((phase - 0.34) / 0.66);
        parts.snack.visible = !w.reloadHandoff && phase >= 0.32;
        // Aim the inner tip at the mouth of the spare or at the end of
        // the rifle magazine. Account for the banana curve and wrist roll.
        const gun = parts.gun, k = cave.traits.height * gun.scale.x;
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.294 * k, 0.09 * k);
        let x = gun.position.x + MUZZLE[0], y = gun.position.y + MUZZLE[1], z = gun.position.z + MUZZLE[2];
        if (spare && parts.armR.quaternion) {
          const mag = cave.magazineModels[w.reloadMagazine], p = mag.node.position;
          math.quat.rotateVec(MUZZLE, mag.handRotation, 0, 0.11 * cave.traits.height, -0.022 * cave.traits.height);
          math.quat.rotateVec(MUZZLE, parts.armR.quaternion, p.x + MUZZLE[0], p.y + MUZZLE[1], p.z + MUZZLE[2]);
          const a = parts.armR.position;
          x = a.x + cave.armScale * MUZZLE[0];
          y = a.y + cave.armScale * MUZZLE[1];
          z = a.z + cave.armScale * MUZZLE[2];
        }
        const support = cave.traits.shell.rifle.support;
        angle = lerp(fit.turns[0], spare ? fit.turns[1] : fit.turns[2], t);
        reachArm(cave, parts.armL, parts.forearmL, cave.reachL, lerp(support[0], x + fit.reach * Math.cos(angle), t),
          lerp(support[1], y - fit.drop, t), lerp(support[2], z + fit.reach * Math.sin(angle), t), 0.8, -1, 0.55);
      }
      if (loading || parts.snack.visible) {
        const snack = parts.snack, e = cave.elbow, fore = parts.forearmL;
        setVec(snack.scale, fit.scale, fit.scale, fit.scale);
        // The banana's long axis runs across the body. Express that turn in
        // the upper arm's frame, then seat the curved centre in the glove.
        const arm = parts.armL, a = fore.rotation.x;
        if (!arm.quaternion) math.quat.fromEuler(GUN_ARM, arm.rotation.x, arm.rotation.y, arm.rotation.z);
        const q = arm.quaternion || GUN_ARM;
        FINGER_INVERSE[0] = -q[0]; FINGER_INVERSE[1] = -q[1]; FINGER_INVERSE[2] = -q[2]; FINGER_INVERSE[3] = q[3];
        math.quat.fromEuler(GUN_GRIP, 0, -angle, 0);
        math.quat.multiply(cave.snackTurn, FINGER_INVERSE, GUN_GRIP);
        snack.quaternion = cave.snackTurn;
        math.quat.rotateVec(MUZZLE, snack.quaternion, fit.snack[0], fit.snack[1], 0);
        setVec(snack.position, MUZZLE[0], e.y - e.length * Math.cos(a) + MUZZLE[1], e.z - e.length * Math.sin(a) + MUZZLE[2]);
        math.quat.fromEuler(GUN_GRIP, 0, Math.PI / 2, 0);
        math.quat.multiply(GUN_ARM, snack.quaternion, GUN_GRIP);
        wrapGrip(parts.fingersL, fore, null, GUN_ARM, 0, -1);
      }
      if (controls) {
        // The thumbs are mirrored in the meshes. Both overhand grips need
        // the same -X axis. The wheel faces the driver, reversing its tilt.
        const wheel = cave.camp.seat.steeringWheel;
        math.quat.fromEuler(GUN_GRIP, wheel ? cave.traits.shell.controls.wheelTilt : 0, wheel ? 0 : Math.PI / 2, 0);
        wrapGrip(parts.fingersR, parts.forearmR, parts.armR, GUN_GRIP, 0, -1);
        wrapGrip(parts.fingersL, parts.forearmL, parts.armL, GUN_GRIP, 0, wheel ? 1 : -1);
      }
      if (parts.club.visible && parts.club.parent === parts.armR && heldAsAxe(cave)) {
        const club = parts.club, r = club.rotation;
        if (!club.quaternion) math.quat.fromEuler(GUN_GRIP, r.x, r.y, r.z);
        wrapGrip(parts.fingersR, parts.forearmR, null, club.quaternion || GUN_GRIP, -1, 0);
      } else if (cave.weapon.reloadSpare && cave.magazineModels[cave.weapon.reloadMagazine]) {
        wrapGrip(parts.fingersR, parts.forearmR, null, cave.magazineModels[cave.weapon.reloadMagazine].handRotation, -1, 0);
      } else if (drawn && parts.gun.visible && parts.armR.quaternion) {
        const carry = leftSupportsGun && !loading;
        const q = parts.gun.quaternion;
        wrapGrip(parts.fingersR, parts.forearmR, parts.armR, q, carry ? 0 : -1, carry ? -1 : 0);
        if (carry && !w.swapTime && parts.armL.quaternion) wrapGrip(parts.fingersL, parts.forearmL, parts.armL, q, 0, 1);
        if (cave.weapon.swapTime > 0 && parts.armL.quaternion) {
          const magazine = cave.magazineModels[cave.weapon.swapMagazine];
          if (magazine) {
            const hand = parts.fingersL;
            if (carry) wrapGrip(hand, parts.forearmL, parts.armL, q, 0, 1);
            GUN_GRIP.set(hand.quaternion);
            wrapGrip(hand, parts.forearmL, parts.armL, magazine.handRotation, 1, 0);
            math.quat.slerpTo(hand.quaternion, GUN_GRIP, 1 - hipReach(swapPhase(w.swapTime)));
          }
        }
      }
    }
    // A shell has a separate tight fist for running. Keep the grip skin on held items.
    const idle = cave.gait === GAIT.stand && !cave.camp.seat && !cave.bedTravel.mode;
    const moving = shellRig(cave) && !idle && !controls, stride = moving && cave.gait === GAIT.walk;
    const skin = idle || (stride && cave.gaitMix < 0.5) ? "open" : moving ? "closed" : "fist";
    handSkin(parts.fingersR, rightHeld ? "fist" : skin);
    handSkin(parts.fingersL, leftHeld ? "fist" : skin);
    if (moving) {
      // Turn free palms inward on a stride. The thumb leads as the arm
      // swings forward and the wrist rolls back a little on the return.
      const pose = cave.traits.shell.stance;
      const turn = stride ? lerp(pose.walk, pose.run, cave.gaitMix) : pose.closed;
      const roll = stride ? pose.roll * Math.sin(cave.gaitPhase) : 0;
      if (!rightHeld) math.quat.fromEuler(parts.fingersR.quaternion, 0, turn - roll, 0);
      if (!leftHeld) math.quat.fromEuler(parts.fingersL.quaternion, 0, -turn - roll, 0);
    }
  };
  const reloadHandoffBlend = (w) => ease.inOutQuad(1 - Math.abs(1 - 2 * Math.min(RELOAD_HANDOFF_TIME, w.reloadHandoffTime) / RELOAD_HANDOFF_TIME));
  const poseEquipment = (cave, controlled, elapsed, hooks = null, sightCamera = null, sightMix = 0) => {
    if (cave.root.drawPose) cave.root.drawPose = null;
    poseHeld(cave, controlled, elapsed, hooks, sightCamera, sightMix);
    cave.camp.seat?.poseArms?.(cave);
    // First-person aim places the weapon again. Always fit the fingers last,
    // without advancing the cloth or the sleep transition a second time.
    if (cave.parts.loin?.studyWrap) {
      BL.oogaRig.poseGrip(cave);
      const seat = cave.camp.seat;
      if (seat?.grip && !seat.allowWeapons && !seat.grip.moving) {
        const g = seat.grip;
        BL.oogaRig.bar(cave, g.x, seat.y + g.above - cave.root.position.y, g.z, g);
      } else if (seat?.handProp) BL.oogaRig.hold(cave);
    }
  };
  const poseHeld = (cave, controlled, elapsed, hooks, sightCamera, sightMix) => {
    if (cave.parts.chukTrail) cave.twirlActive = false;
    if (cave.health.stunned || cave.grabbedBy) return;
    const w = cave.weapon, parts = cave.parts, gun = parts.gun, h = cave.traits.height;
    clearGunBashThrust(cave);
    clearMeleeThrust(cave);
    const broad = broadRifle(cave);
    if (broad && !w.reloading) {
      const snack = cave.template.parts.snack.position;
      setVec(parts.snack.position, snack.x, snack.y, snack.z);
    }
    if (cave.gunSightStretch) {
      setVec(parts.armR.scale, cave.armScale, cave.armScale, cave.armScale);
      setVec(parts.fingersR.scale, 1, 1, 1);
      cave.gunSightStretch = false;
    }
    const sightArmOffset = cave.gunSightArmOffset;
    parts.armR.position.x -= sightArmOffset.x; parts.armR.position.y -= sightArmOffset.y; parts.armR.position.z -= sightArmOffset.z;
    sightArmOffset.x = sightArmOffset.y = sightArmOffset.z = 0;
    if (sightCamera && controlled) { cave.gunSightCamera = sightCamera; cave.gunSightMix = sightMix; }
    if (controlled || w.spareAmmo.length) { if (hooks) hooks.syncMagazine(cave); else poseMagazineSlots(cave); }
    let leftSupportsGun = false;
    parts.armL.quaternion = parts.armR.quaternion = null;
    cave.handTurnR = cave.handTurnL = null;
    for (let i = 0; i < parts.gunBananas.length; i++) {
      const banana = parts.gunBananas[i], visible = !cave.gunSkin && w.ammo > (i + 1) * BURST_ROUNDS;
      if (visible && !banana.visible && (w.reloading || gun.ammoReloading)) banana.ammoPopAt = elapsed;
      banana.visible = visible;
      const pop = 1 - 0.45 * (1 - clamp((elapsed - banana.ammoPopAt) / 0.22, 0, 1)) ** 3;
      setVec(banana.scale, models.GUN_BANANA_SCALE.x * h * pop, models.GUN_BANANA_SCALE.y * h * pop, models.GUN_BANANA_SCALE.z * h * pop);
    }
    gun.ammoReloading = w.reloading;
    if (backPack(cave) && shellRig(cave) && cave.jet.node?.parent === cave.root) {
      const jet = cave.jet, pivot = parts.head.position;
      setVec(jet.node.position, 0, pivot.y + jet.mountY, pivot.z + jet.mountZ);
      followShell(parts.head, jet.node);
    }
    if (cave.restEquipment) { parts.gunFlash.visible = false; w.carry = "rest"; return; }
    if (cave.sleepWeapons.visible || gun.parent === cave.sleepWeapons) {
      cave.sleepWeapons.visible = cave.root.visible && !cave.bedroll?.outdoor;
      parts.gunFlash.visible = false;
      w.carry = "bed";
      return;
    }
    const awakeTravel = !cave.bedTravel.mode || cave.bedTravel.mode === "walk" && !cave.bedTravel.toBed;
    // Stow long guns clear of the chair back or ground. Leave the hands
    // free at controls, and keep the normal combat pose on armed seats.
    const sitting = cave.camp.seat;
    const stowed = seatStowsGun(cave);
    const atControls = stowed && (sitting.grip || sitting.handProp || sitting.hearthChair);
    const ready = w.secondaryOwned && !stowed && (controlled || w.equipped || cave.state === "working") && cave.root.visible && cave.state !== "sleeping" && awakeTravel
      && (controlled || !cave.camp.burning && !cave.camp.rolling && !cave.camp.panic.active);
    const working = !controlled && cave.state === "working";
    const celebrating = working && cave.cheer > 0;
    const spareLoading = ready && (w.reloadSpare && w.spareAmmo.length > 0) && !celebrating;
    const drawn = ready && !spareLoading && !meleePresented(cave, controlled, elapsed) && (working || controlled && w.equipped || !w.reloading && (!!cave.build || w.recoil > 0));
    parts.gunFlash.visible = drawn && w.recoil > GUN_HOLD - GUN_FLASH_TIME;
    gun.visible = ready;
    // Only resize the shared model. Custom props and the first-person view retain their own framing.
    // A swap always uses the carry pose and scale. Leave the aim input alone so
    // the sights and grip return as soon as the exchange finishes.
    const swapping = w.swapTime > 0 && cave.modelled;
    const size = cave.gunSkin || !parts.gunBody.visible ? 1 : lerp(RIFLE_SCALE, 1, drawn && !swapping ? sightMix : 0);
    setVec(gun.scale, size, size, size);
    const slungClub = (drawn || spareLoading) && (controlled || working);
    const primaryHeld = w.primaryOwned && controlled && w.primaryEquipped && !cave.camp.seat && !cave.bedTravel.mode;
    const primaryReady = primaryHeld && (w.aiming || w.meleeTime > 0 || w.meleeReadyTime > 0);
    const returningPrimary = primaryReady && !w.aiming && w.meleeTime <= 0;
    const raisedPrimary = primaryReady && !returningPrimary;
    // The axe's ordinary stance is independent of combat selection, both
    // before possession and when moving in the initial navigation view.
    const primaryCarry = !slungClub && carryingAxe(cave, controlled);
    // A pack takes the centre of the back, and the nunchaku rides the hip either way.
    const sideSling = slungClub && (cave.traits.nunchaku || heldAsAxe(cave) && backPack(cave) && !cave.modelled);
    const twirling = !cave.pullingChair && !slungClub && !primaryReady && cave.traits.nunchaku && meleePresented(cave, controlled, elapsed);
    const clubParent = slungClub ? cave.root : twirling && cave.twirlHand ? parts.armL : parts.armR;
    if (parts.club.parent !== clubParent) {
      removeChild(parts.club.parent, parts.club);
      addChild(clubParent, parts.club);
      // A modelled arm drawn at a scale carries what it holds at that scale too: the weapon is scaled back to size
      // in the hand, and is its own size on the back.
      if (cave.modelled) parts.club.scale.x = parts.club.scale.y = parts.club.scale.z = clubParent === cave.root ? 1 : 1 / cave.armScale;
    }
    // The trail follows the hand the weapon is in, on the few frames it changes.
    if (parts.chukTrail && clubParent !== cave.root && parts.chukTrail[0].parent !== clubParent) {
      for (let i = 0; i < parts.chukTrail.length; i++) {
        const ghost = parts.chukTrail[i];
        removeChild(ghost.parent, ghost);
        addChild(clubParent, ghost);
      }
    }
    parts.club.quaternion = null;
    // A weapon resting in the right fist on the ground (sitting there), left where the sitting arm put it.
    let restingClub = false;
    if (cave.modelled) {
      // The elbows rest at their own bend. Lying down they are nearly straight, so the arms lie along the body; on its
      // side, where the arms come across it, they bend until the fists rest in front of it and not in it. The
      // forearms light up with their arms.
      const travel = cave.bedTravel, lying = travel.mode === "rest" || travel.mode === "lie";
      parts.forearmR.rotation.x = parts.forearmL.rotation.x = lying && (travel.pose === "left" || travel.pose === "right") ? -cave.elbow.clear
        : lying ? -LYING_ELBOW : -cave.elbow.rest;
      // Sitting on the ground, each arm hangs straight down from the shoulder, and its forearm angles forward toward
      // the feet as far as brings the fist down to the ground there (straight down, where the ground is out of reach);
      // the left only while it holds no snack. An idle Ooga
      // sits so by a fire, and a player in a seat that is the ground itself (`seat.ground`, the character studio's
      // places by its fire).
      const seat = cave.camp ? cave.camp.seat : null;
      const lowered = !seat ? cave.restLower : seat.ground ? Math.max(0, cave.baseY - h * 0.08) : 0;
      if (lowered > 0) {
        const ground = lowered - cave.baseY + SIT_FIST * h;
        if (!parts.snack.visible) sitArm(cave, parts.armL, parts.forearmL, cave.reachL, ground + (shellRig(cave) ? cave.traits.shell.seatHand * h : 0));
        const axeLift = shellRig(cave) && heldAsAxe(cave) && parts.club.visible && parts.club.parent === parts.armR;
        sitArm(cave, parts.armR, parts.forearmR, cave.reachR, ground + (axeLift ? cave.traits.shell.axe.seated * h : 0));
        // Stand the weapon where the fist holds it, leaving space for the butt.
        if (parts.club.parent === parts.armR && (w.primaryOwned || !parts.forearmR.studyElbow)) {
          restInFist(cave, -parts.forearmR.rotation.x, 0, 0);
          if (parts.club.geometry.slingTurn !== undefined) math.quat.multiply(cave.axeRotation, cave.axeRotation, SIT_BLADE);
          restingClub = true;
        }
      }
      parts.forearmR.highlight = parts.armR.highlight;
      parts.forearmL.highlight = parts.armL.highlight;
    }
    if (primaryCarry && cave.modelled) {
      // Walking, the axe swings with the arm, its head ahead. Standing still he plants it in one move: the elbow
      // bends the forearm up from its carry to level, the haft turning upright with it, and the hand slides along the
      // haft to where it rests on it. A remote copy has no `stick` and goes by its idle time.
      // An extended body cannot plant a short axe from that height. Keep the carry grip.
      const move = cave.legForm ? 0 : w.stick === undefined ? clamp((w.axeIdle - AXE_STICK_DELAY) / AXE_STICK_BLEND, 0, 1) : w.stick, stick = ease.inOutQuad(move);
      // The shoulder's height over the ground, less what a body sitting on the ground is lowered by.
      const elbow = cave.elbow, arm = parts.armR.rotation, shoulder = (cave.hip || HIP * h) - (cave.restLower || 0) + parts.armR.position.y;
      // The elbow's distance from the shoulder, and how far behind straight down it hangs.
      const armK = cave.armScale, reach = Math.hypot(elbow.y, elbow.z) * armK, fore = elbow.length * armK, lean = Math.atan2(-elbow.z, -elbow.y);
      const carry = elbow.walk !== undefined && cave.gait === GAIT.walk ? strideFlex(cave, 1) : STICK_HANG;
      // The short body needs room for the blade below the haft at ankle height.
      const short = shellRig(cave) && cave.traits.shell.axe;
      const pitch = lerp(short ? Math.max(short.pitch, carry) : carry, Math.PI / 2, stick);
      const grip = lerp((short ? short.grip : 7 / 16) * h, shoulder - reach * Math.cos(-STICK_RAISE - lean) - AXE_BUTT * h - (short ? short.lift : 0), stick), length = grip + AXE_BUTT * h;
      // The upper arm only eases to its small lean forward. It leaves its walking swing for that over the first third
      // of the move, so posing twice in a frame changes nothing.
      const forward = -STICK_RAISE * stick;
      arm.x = lerp(short ? clamp(arm.x, -0.34, 0.24) : arm.x, -forward, Math.min(1, move * 3));
      arm.y = arm.z = 0;
      const flex = Math.max(STICK_STRAIGHT, pitch - forward);
      parts.forearmR.rotation.x = -flex;
      // The haft stands square to the forearm, a quarter turn from upright when the forearm hangs, unless that would
      // put its butt under STICK_CLEAR over the ground: then the wrist holds it back toward level until the fist has
      // risen far enough, as it has by the end, where the butt rests on the ground. `raised` is the forearm's pitch
      // from hanging and `fist` the fist's height over the ground.
      const raised = flex - arm.x, fist = shoulder - reach * Math.cos(-arm.x - lean) - fore * Math.cos(raised);
      // Leave clearance for the flared butt while it tilts toward the ground.
      const margin = short ? 0.058 * Math.sqrt(1 - stick) : 0;
      const tilt = Math.min(raised, Math.asin(clamp((fist - STICK_CLEAR * h * (1 - stick) - margin) / length, -1, 1)));
      math.quat.fromEuler(AXE_ARM_INVERSE, Math.PI / 2 - tilt - arm.x, 0, 0);
      math.quat.multiply(cave.axeRotation, AXE_ARM_INVERSE, AXE_UPRIGHT_ROTATION);
      math.quat.rotateVec(MUZZLE, cave.axeRotation, 0, grip, 0);
      setVec(parts.club.position, -MUZZLE[0] / armK, elbow.y - elbow.length * Math.cos(flex) - MUZZLE[1] / armK, elbow.z + elbow.length * Math.sin(flex) - MUZZLE[2] / armK);
      setVec(parts.club.rotation, 0, 0, 0);
      parts.club.quaternion = cave.axeRotation;
    } else if (primaryCarry) {
      const stick = cave.catchT > 0 || cave.yawn > 0 ? 0
        : ease.inOutQuad(clamp((w.axeIdle - AXE_STICK_DELAY) / AXE_STICK_BLEND, 0, 1));
      // While walking, local +Y points straight ahead. Once still, raise
      // the arm and rotate that axis upright while the grip slides from the
      // haft midpoint to just beneath the stone head.
      parts.armR.rotation.x = lerp(parts.armR.rotation.x, AXE_STICK_ARM, stick);
      parts.armR.rotation.y = parts.armR.rotation.z = 0;
      const clubFit = BL.characterLegacy?.get(cave.traits.name)?.fit?.club;
      const grip = lerp((clubFit?.carry ?? 7) / 16, (clubFit?.upright ?? 11) / 16, stick) * h;
      const gripX = lerp(0.075, 0.025, stick) * h;
      cave.axeRotation.set(AXE_FORWARD_ROTATION);
      math.quat.slerpTo(cave.axeRotation, AXE_UPRIGHT_ROTATION, stick);
      math.quat.fromEuler(AXE_ARM_INVERSE, -parts.armR.rotation.x, 0, 0);
      math.quat.multiply(cave.axeRotation, AXE_ARM_INVERSE, cave.axeRotation);
      math.quat.rotateVec(MUZZLE, cave.axeRotation, 0, grip, 0);
      setVec(parts.club.position, gripX - MUZZLE[0], -0.625 * h - MUZZLE[1], 0.15 * h - MUZZLE[2]);
      setVec(parts.club.rotation, 0, 0, 0);
      parts.club.quaternion = cave.axeRotation;
    } else if (sideSling) {
      // The axe hangs against the anatomical left side (+X) with its stone above
      // the tanks; the shorter nunchaku rides the drawing hand's hip, head down.
      if (cave.traits.nunchaku) {
        // Tucked at the drawing hand's hip, sticks up, clear of the thigh.
        setVec(parts.club.position, -0.34 * h, -0.05 * h + cave.viewLift, -0.02 * h);
        setVec(parts.club.rotation, 0.18, 0, -0.16);
      } else {
        setVec(parts.club.position, 0.36 * h, 0.04 * h + cave.viewLift, -0.255 * h);
        setVec(parts.club.rotation, -0.035, 0, 0.04);
      }
    } else if (restingClub) {
      // Resting in the fist on the ground, as the sitting arm left it.
    } else if (twirling) {
      // Held, it spins flat over a raised arm. With x at a quarter turn the
      // stick lies in the horizontal plane and y sweeps it round the hand.
      // Either hand takes it, the whole pose mirroring with the side.
      const side = cave.twirlHand ? 1 : -1, arm = side < 0 ? parts.armR : parts.armL;
      arm.rotation.x = CHUK_ARM;
      arm.rotation.y = 0;
      arm.rotation.z = side < 0 ? CHUK_ARM_OUT : -CHUK_ARM_OUT;
      // The circle sits a little outside the arm, so it sweeps past him.
      const turn = (elapsed * CHUK_SPINS * TAU + cave.phase) % TAU, spin = side < 0 ? turn : -turn;
      const out = side * CHUK_OUT * h;
      setVec(parts.club.position, out, -0.62 * h, 0.08 * h);
      setVec(parts.club.rotation, Math.PI / 2, spin, 0);
      // Keep the pose for remote targeting even when the copies are omitted from
      // every draw pass, including shadows and reflections.
      cave.twirlActive = !cave.ownClub;
      const detail = effectDetail();
      for (let i = 0; i < parts.chukTrail.length; i++) {
        const ghost = parts.chukTrail[i];
        ghost.visible = cave.twirlActive && (detail === 2 || detail === 1 && i === 0);
        setVec(ghost.position, out, -0.62 * h, 0.08 * h);
        setVec(ghost.rotation, Math.PI / 2, spin + side * (i + 1) * CHUK_TRAIL, 0);
      }
    } else {
      const clubFit = slungClub && BL.characterLegacy?.get(cave.traits.name)?.fit?.club;
      const slingX = clubFit?.slingX ?? -0.25, slingY = clubFit?.slingY ?? 0.25;
      setVec(parts.club.position, slungClub ? slingX * h : 0,
        (slungClub ? slingY : raisedPrimary ? -0.625 : -0.62) * h,
        (slungClub ? -0.3 : raisedPrimary ? 0.15 : 0.08) * h);
      setVec(parts.club.rotation, slungClub ? heldAsAxe(cave) ? 0 : CLUB_SLING_TILT : raisedPrimary ? 0 : cave.clubCarry.x,
        slungClub || raisedPrimary ? 0 : cave.clubCarry.y || 0, slungClub ? CLUB_SLING_ANGLE : raisedPrimary ? Math.PI / 2 : cave.clubCarry.z);
      if (cave.modelled && !slungClub && !raisedPrimary && clubParent === parts.armR && (clubInHand(cave) && !atControls || !parts.forearmR.studyElbow && cave.elbow.walk === undefined)) {
        // A modelled arm bends at the elbow until the forearm is square to what the hand carries, and the grip goes
        // with the hand. A forearm that leans further than that at rest stays there, and what it carries leans
        // less to stay square to the fist.
        // A carry already turned a quarter about the haft (its `y`) holds its lean as z.
        const elbow = cave.elbow, carry = cave.clubCarry, lean = carry.y ? carry.z : carry.x, flex = clamp(Math.PI / 2 - lean, elbow.rest, 1.5);
        parts.forearmR.rotation.x = -flex;
        parts.club.rotation.x = Math.min(lean, Math.PI / 2 - flex);
        // An axe, or any stick held as one, keeps its head ahead in the hand, never across.
        if (heldAsAxe(cave) || carry.y) setVec(parts.club.rotation, 0, Math.PI / 2, parts.club.rotation.x);
        setVec(parts.club.position, 0, elbow.y - elbow.length * Math.cos(flex), elbow.z + elbow.length * Math.sin(flex));
      }
    }
    if (parts.chukTrail && !twirling) {
      for (let i = 0; i < parts.chukTrail.length; i++) parts.chukTrail[i].visible = false;
    }
    parts.club.poseYaw = slungClub ? parts.torso.poseYaw : 0;
    if (parts.shield && cave.modelled) stowShield(cave, slungClub && !sideSling, h);
    if (slungClub) {
      // A modelled body's slung weapon lies on its back, whatever its head overhangs or its belt stands out: the
      // middle of its length crosses the middle of the back (BACK_MIDDLE of its height over the hip), and it is
      // as far behind the body's middle as the back is, plus half its own depth where it crosses. It is flat
      // against the back unless that would put it in the head, when it is turned about its own length.
      const flat = cave.modelled && !sideSling;
      if (flat) {
        const profile = cave.clubSlingProfile, middle = (profile[2] + profile[profile.length - 3]) / 2, k = (CLUB_SLICES >> 1) * 6;
        // Half its depth where it crosses the back: across it, for a weapon slung a quarter turned.
        const quarter = parts.club.geometry.slingTurn !== undefined;
        const depth = (quarter ? profile[k + 1] - profile[k] : profile[k + 5] - profile[k + 4]) / 2, packed = backPack(cave) && cave.jet.side;
        // With a pack on, it hangs beside the pack against the back, leaning out past the head; a long one (an axe,
        // or a stick held as one) at the same lean and turn on every body, its head in toward the body and angled back.
        const long = heldAsAxe(cave), besideX = packed ? cave.jet.side + GUN_BESIDE * h : 0;
        const beside = packed ? long ? CLUB_LEAN_PACKED : besideLean(cave, besideX, -cave.back - depth, middle) : 0;
        // A weapon slung hilt up (`slingHiltUp`) lies the other way up along the same slant, mirrored, so its grip
        // comes up over the drawing hand's shoulder.
        const roll = beside ? long ? CLUB_TURN_PACKED : 0 : slingRoll(cave, middle, -cave.back - depth), lean = beside ? -beside : CLUB_SLING_ANGLE;
        const angle = parts.club.geometry.slingHiltUp ? Math.PI - lean : lean;
        parts.club.rotation.x = 0;
        parts.club.rotation.z = angle;
        parts.club.position.x = besideX * (beside ? 1 : 0) + Math.sin(angle) * middle;
        parts.club.position.y = BACK_MIDDLE * h - Math.cos(angle) * middle;
        // Where no lean beside the pack clears the head, it lies across the pack.
        parts.club.position.z = -cave.back - (packed && !beside ? cave.jet.depth : 0) - depth;
        // Beside a pack the attachment is on the receding side of the shell.
        if (shellRig(cave) && long) parts.club.position.z += cave.traits.shell.axe.sling[packed ? 1 : 0] * h;
        if (roll) {
          // Turned about its own length first, then leaned across the back.
          math.quat.fromEuler(GUN_ARM, 0, 0, angle);
          math.quat.fromEuler(GUN_GRIP, 0, roll, 0);
          math.quat.multiply(cave.axeRotation, GUN_ARM, GUN_GRIP);
          parts.club.quaternion = cave.axeRotation;
        }
        if (long && shellRig(cave)) {
          if (!roll) {
            math.quat.fromEuler(cave.axeRotation, 0, 0, angle);
            parts.club.quaternion = cave.axeRotation;
          }
          followShell(parts.head, parts.club);
        }
      }
      clubSlingAxes(parts.club);
      if (cave.traits.nunchaku) {
        // Fit along the hip instead of letting a fixed offset enter a tilted torso.
        const hip = clubRearContact(cave, parts.torso, cave.clubTorsoBounds, true);
        if (hip !== Infinity) parts.club.position.x = hip;
      }
      const contact = flat ? Infinity : Math.min(clubRearContact(cave, parts.head, cave.gunHeadBounds),
        sideSling ? parts.club.position.z : clubRearContact(cave, parts.torso, cave.clubTorsoBounds));
      if (contact !== Infinity) parts.club.position.z = contact;
    }
    parts.club.visible = clubInHand(cave) && !atControls && (slungClub || !drawn);
    if (!primaryReady) cave.comboTwist = cave.comboSpin = cave.comboStroke = 0;
    // A cast's pose is laid on afresh each frame it lasts (`swingArm`); its left arm handed back as it was.
    if (cave.castOn) {
      cave.castOn = false; cave.castTwist = cave.castTip = cave.castK = cave.spellLook = 0;
      if (parts.armL.quaternion === cave.reachL) parts.armL.quaternion = null;
      if (parts.forearmL) parts.forearmL.rotation.x = cave.castForeL;
    }
    if (primaryReady) {
      if (returningPrimary) {
        math.quat.fromEuler(MELEE_REST_ARM, parts.armR.rotation.x, parts.armR.rotation.y, parts.armR.rotation.z);
        if (parts.club.quaternion) MELEE_REST_CLUB.set(parts.club.quaternion);
        else math.quat.fromEuler(MELEE_REST_CLUB, parts.club.rotation.x, parts.club.rotation.y, parts.club.rotation.z);
        MELEE_REST_GRIP[0] = parts.club.position.x; MELEE_REST_GRIP[1] = parts.club.position.y; MELEE_REST_GRIP[2] = parts.club.position.z;
        setVec(parts.club.position, 0, -0.625 * h, 0.15 * h);
        setVec(parts.club.rotation, 0, 0, Math.PI / 2);
        parts.club.quaternion = null;
      }
      let wind = 0, stroke = 0;
      cave.comboProgress = 1;
      const release = w.meleeStrikeTime + MELEE_RECOVER;
      const cast = cave.clubSwing === "cast";
      if (cave.clubSwing === "charge") {
        // Raised over its start, held through the charge and the blast, lowered at its end; `stroke` in seconds.
        if (w.meleeTime > MELEE_RECOVER) {
          const C = CHARGE;
          stroke = (release - w.meleeTime) / w.meleeStrikeTime * C.time;
          wind = ease.inOutQuad(clamp(stroke / C.raise, 0, 1)) * (1 - ease.inOutQuad(clamp((stroke - C.hold) / (C.time - C.hold), 0, 1)));
        }
      } else if (w.meleeHeld) {
        wind = cast && w.loadCast && cave.loadSky ? ease.inOutQuad(clamp(w.loadHeld / CHARGE.raise, 0, 1)) : ease.inOutQuad(clamp(w.meleeHeldTime / (cast ? CAST.wind : MELEE_WIND), 0, 1));
      } else if (cast && w.meleeTime > MELEE_RECOVER) {
        // A cast draws up over the start of its strike (at once if held), throws, and holds the throw a moment.
        const u = clamp((release - w.meleeTime) / w.meleeStrikeTime, 0, 1), drawn = w.meleeHeldTime > 0 ? ease.inOutQuad(clamp(w.meleeHeldTime / CAST.wind, 0, 1)) : 0;
        const lead = CAST.lead * (1 - drawn), end = lead + (1 - lead) * 0.7;
        wind = lead > 0 ? Math.max(drawn, ease.inOutQuad(clamp(u / lead, 0, 1))) : 1;
        stroke = strikeEase(clamp((u - lead) / (end - lead), 0, 1));
      } else if (w.meleeTime > release) {
        wind = ease.inOutQuad(clamp(1 - (w.meleeTime - release) / MELEE_WIND, 0, 1));
      } else if (w.meleeTime > MELEE_RECOVER) {
        // Straight down from the wind-up as it was let go (a held cut's), however far it had got.
        stroke = strikeEase((release - w.meleeTime) / w.meleeStrikeTime);
        wind = w.meleeHeldTime > 0 ? ease.inOutQuad(clamp(w.meleeHeldTime / MELEE_WIND, 0, 1)) : 1;
        if (cave.clubSwing === "combo") {
          // A tap's cut draws up first, over the start of its strike; one already drawn up strikes at once.
          const u = (release - w.meleeTime) / w.meleeStrikeTime, own = COMBO[w.comboStep || 0].lead, lead = own || (w.comboCoiled ? COMBO_LEAD_COILED : COMBO_LEAD) * (1 - wind);
          cave.comboProgress = clamp(u, 0, 1);
          if (lead > 0) wind = Math.max(wind, ease.inOutQuad(clamp(u / lead, 0, 1)));
          stroke = strikeEase(clamp((u - lead) / (1 - lead), 0, 1));
        }
      } else if (w.meleeTime > 0) {
        const recovery = 1 - ease.inOutQuad(1 - w.meleeTime / MELEE_RECOVER);
        wind = recovery;
        stroke = w.meleeStop;
      }
      const recovering = !w.meleeHeld && w.meleeTime <= MELEE_RECOVER;
      // Every Ooga is a modelled body, which swings its own way (`swingArm`).
      swingArm(cave, wind, stroke, returningPrimary ? ease.inOutQuad(clamp(w.meleeReadyTime / MELEE_CARRY_BLEND, 0, 1)) : 1);
    } else if (primaryCarry) {
      // The pose above preserves the anatomical right arm's walking sway.
    } else if (primaryHeld) parts.armR.rotation.y = 0;
    w.carry = primaryCarry ? "hands" : !ready ? "hidden" : drawn ? "hands" : "back";
    if (!ready) {
      if (hooks && controlled) hooks.posePeek(cave, 0);
      else if (cave.shownLean !== undefined) leanBody(cave, cave.shownLean);
      poseHands(cave, leftSupportsGun, elapsed);
      return;
    }
    if (drawn) {
      if (!w.reloading) parts.snack.visible = false;
      // Keep the loading hand free while workers carry their rifle for
      // the whole trip, including an empty magazine and each banana load.
      const lowCarry = !cave.pullingChair && !w.reloading && !celebrating && (swapping
        || (controlled ? !w.aiming : working && (cave.work.phase !== "shoot" || hooks && hooks.workBodyTarget && !cave.work.targetReady) && !cave.build)
          && !w.burstRemaining && w.recoil <= 0);
      leftSupportsGun = lowCarry;
      // Facing +Z, the character's right hand is armR (-X), and their
      // left hand is armL (+X). Keep the left hand high and the right low.
      const gripRight = cave.pullingChair || w.reloading || !lowCarry && (controlled || working);
      const arm = gripRight ? parts.armR : parts.armL;
      const steadyAim = controlled && w.aiming && !swapping && !w.reloading && !w.reloadHandoff;
      // Swing the free forearm clear of the torso before reaching for the spare or a round.
      const fitArms = cave.modelled && !broad && !parts.forearmL.studyElbow;
      if (fitArms && (steadyAim || w.reloading)) parts.armL.rotation.z = cave.armLZ + (w.reloading ? 0.23 : 0.18);
      if (!gripRight) leftSupportsGun = true;
      if (w.reloading) {
        arm.rotation.x = -Math.PI / 2; arm.rotation.y = 0;
      } else if (lowCarry) {
        arm.rotation.x = -1; arm.rotation.y = 0;
      } else if (!w.reloading && (!cave.build || cave.build.phase === "shoot")) {
        // One kick per emitted banana, returning before the next burst round.
        const kick = clamp((w.recoil - GUN_HOLD + GUN_KICK) / GUN_KICK, 0, 1);
        arm.rotation.x = (steadyAim ? -Math.PI / 2 : -1.55) + (controlled ? w.aimPitch : 0) - 0.11 * kick * kick;
        if (controlled) arm.rotation.y = w.aimYaw - (steadyAim ? arm.poseYaw : 0);
        if (!gripRight && !cave.build) parts.armR.rotation.x = -1.2;
      }
      // The shoulder pivot still follows the twisting torso, but the arm
      // counterturns to keep its rifle aligned with the crosshair direction.
      // Leave out the relaxed arm splay while aiming; it skews the barrel.
      math.quat.fromEuler(GUN_ARM, arm.rotation.x, lowCarry ? 0.2 : arm.rotation.y, steadyAim || w.reloading ? 0 : lowCarry ? -0.15 : arm.rotation.z);
      // Roll around the arm's own axis so the finger nubs face inward.
      // Keep the rifle's aim independent of that wrist roll.
      math.quat.fromEuler(GUN_GRIP, 0, gripRight ? Math.PI / 2 : -Math.PI / 2, 0);
      math.quat.multiply(cave.gunHandRotation, GUN_ARM, GUN_GRIP);
      arm.quaternion = cave.gunHandRotation;
      // During reload, rest the grip against the upper finger edge so
      // the rifle sits inward without burying its receiver in the hand.
      math.quat.rotateVec(MUZZLE, cave.gunHandRotation, 0, (w.reloading ? -0.58 : -0.625) * h, (w.reloading ? 0.25 : 0.15) * h);
      // A modelled arm drawn at a scale has its palm that much nearer the shoulder (ARM is 1 for every other body).
      const ARM = cave.modelled ? cave.armScale : 1;
      const palmX = arm.position.x + MUZZLE[0] * ARM, palmY = arm.position.y + MUZZLE[1] * ARM, palmZ = arm.position.z + MUZZLE[2] * ARM;
      // Solve the carry's lower wrist from the raised left hand. Reload
      // holds the rifle upright in the extended right hand.
      if (w.reloading) math.quat.fromEuler(gun.quaternion, -Math.PI / 2, Math.PI / 2, 0);
      else if (lowCarry) math.quat.fromEuler(gun.quaternion, 0.53, -2.23, 0);
      else {
        math.quat.fromEuler(GUN_GRIP, Math.PI / 2 + (cave.build || controlled ? 0 : w.aimPitch), 0, 0);
        math.quat.multiply(gun.quaternion, GUN_ARM, GUN_GRIP);
      }
      // Aim and recoil pivot the rifle around the grip held in the palm.
      math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.14 * h * gun.scale.y, -0.184 * h * gun.scale.z);
      setVec(gun.position, palmX - MUZZLE[0], palmY - MUZZLE[1], palmZ - MUZZLE[2]);
      if (broad && (lowCarry || w.reloading || w.swapTime || w.reloadHandoff)) {
        // The loading arm's rise is set by poseReload on both the local and remote bodies.
        const load = w.swapTime ? Math.max(0, swapPhase(w.swapTime))
          : w.reloading && !w.reloadHandoff ? clamp((parts.armL.rotation.x - RELOAD_LOW) / (RELOAD_HIGH - RELOAD_LOW), 0, 1) : 0;
        advanceShoulders(cave, 0.065 * h);
        gripRifle(cave, true, false, load);
        if (w.swapTime || load) loadBroadRifle(cave, load);
      } else if (lowCarry) {
        // Lower the character's right arm without stretching it.
        const rightArm = parts.armR, reach = Math.hypot(0.625, 0.15);
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.08 * h, 0.27 * h);
        const dx = gun.position.x + MUZZLE[0] - rightArm.position.x;
        const dy = gun.position.y + MUZZLE[1] - rightArm.position.y;
        const dz = gun.position.z + MUZZLE[2] - rightArm.position.z;
        const length = Math.hypot(dx, dy, dz), ax = 0.15 / reach, ay = -0.625 / reach;
        GUN_ARM[0] = ay * dz / length; GUN_ARM[1] = -ax * dz / length;
        GUN_ARM[2] = (ax * dy - ay * dx) / length; GUN_ARM[3] = 1 + (ax * dx + ay * dy) / length;
        math.quat.normalize(GUN_ARM);
        math.quat.fromEuler(GUN_GRIP, 0, Math.PI / 2, 0);
        math.quat.multiply(cave.gunSupportRotation, GUN_ARM, GUN_GRIP);
        rightArm.quaternion = cave.gunSupportRotation;
        math.quat.rotateVec(MUZZLE, rightArm.quaternion, 0, -0.625 * h, 0.15 * h);
        const rightX = rightArm.position.x + MUZZLE[0] * ARM, rightY = rightArm.position.y + MUZZLE[1] * ARM, rightZ = rightArm.position.z + MUZZLE[2] * ARM;
        // Carry stock-down from the right hand toward the raised left palm.
        math.quat.fromEuler(gun.quaternion, -0.53, Math.PI - 2.23, 0);
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.14 * h * gun.scale.y, -0.184 * h * gun.scale.z);
        setVec(gun.position, rightX - MUZZLE[0], rightY - MUZZLE[1], rightZ - MUZZLE[2]);
        // Turn the whole left arm around its long axis toward the wood.
        // Its palm stays in place and the nubs stay on the hand's edge.
        const leftArm = parts.armL, q = leftArm.quaternion;
        math.quat.rotateVec(MUZZLE, q, 0, -0.625 * h, 0);
        const leftX = leftArm.position.x + MUZZLE[0], leftY = leftArm.position.y + MUZZLE[1], leftZ = leftArm.position.z + MUZZLE[2];
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.0475 * h, 0.27 * h);
        const woodX = gun.position.x + MUZZLE[0] - leftX, woodY = gun.position.y + MUZZLE[1] - leftY, woodZ = gun.position.z + MUZZLE[2] - leftZ;
        FINGER_INVERSE[0] = -q[0]; FINGER_INVERSE[1] = -q[1]; FINGER_INVERSE[2] = -q[2]; FINGER_INVERSE[3] = q[3];
        math.quat.rotateVec(MUZZLE, FINGER_INVERSE, woodX, woodY, woodZ);
        math.quat.fromEuler(GUN_GRIP, 0, Math.atan2(MUZZLE[0], MUZZLE[2]), 0);
        math.quat.multiply(cave.gunHandRotation, q, GUN_GRIP);
        // Seat the inner nub's upper rear corner against the wood with a
        // small shoulder turn. The rigid arm and attached fingers keep
        // their shape; the rifle stays in the lowered right hand.
        const gq = gun.quaternion, cornerReach2 = (0.5 * 0.5 + 9 * 9 + 2.5 * 2.5) / 256;
        FINGER_INVERSE[0] = -gq[0]; FINGER_INVERSE[1] = -gq[1]; FINGER_INVERSE[2] = -gq[2]; FINGER_INVERSE[3] = gq[3];
        math.quat.rotateVec(MUZZLE, FINGER_INVERSE, leftArm.position.x - gun.position.x, leftArm.position.y - gun.position.y, leftArm.position.z - gun.position.z);
        const shoulderX = MUZZLE[0] / h, shoulderY = MUZZLE[1] / h, shoulderZ = MUZZLE[2] / h;
        const contactX = shoulderX - Math.sqrt(cornerReach2 - (shoulderY + 0.0475) ** 2 - (shoulderZ - 0.345) ** 2);
        math.quat.rotateVec(MUZZLE, gq, contactX * h, -0.0475 * h, 0.345 * h);
        const bx = gun.position.x + MUZZLE[0] - leftArm.position.x;
        const by = gun.position.y + MUZZLE[1] - leftArm.position.y;
        const bz = gun.position.z + MUZZLE[2] - leftArm.position.z;
        math.quat.rotateVec(MUZZLE, q, h / 32, -9 * h / 16, 2.5 * h / 16);
        FINGER_TARGET[0] = MUZZLE[1] * bz - MUZZLE[2] * by;
        FINGER_TARGET[1] = MUZZLE[2] * bx - MUZZLE[0] * bz;
        FINGER_TARGET[2] = MUZZLE[0] * by - MUZZLE[1] * bx;
        FINGER_TARGET[3] = cornerReach2 * h * h + MUZZLE[0] * bx + MUZZLE[1] * by + MUZZLE[2] * bz;
        math.quat.normalize(FINGER_TARGET);
        math.quat.multiply(cave.gunHandRotation, FINGER_TARGET, q);
        // A modelled body takes the rifle where that leaves it, in both hands.
        if (shellRig(cave)) {
          // Carry across the lower edge of the shell.
          const bash = w.bashTime > 0 ? Math.sin(Math.PI * (1 - w.bashTime / GUN_BASH_TIME)) : 0;
          const fit = cave.traits.shell.rifle;
          math.quat.fromEuler(gun.quaternion, fit.pitch - fit.pitch * bash, fit.yaw, 0);
          const floor = cave.camp.seat?.ground || cave.restLower > 0;
          const carry = fit.carry;
          setVec(gun.position, carry[0] * h, (carry[1] + fit.bash[0] * bash + (floor ? fit.floor : 0)) * h, (carry[2] + fit.bash[1] * bash) * h);
        }
        if (cave.modelled) gripRifle(cave, true);
      } else if (broad && controlled && !sightMix && !celebrating) {
        // Keep the barrel on the aim line. Tuck the grip back a little so the elbow can bend
        // outside the ribs, leaving the wrist in line with the forearm.
        const e = cave.elbow, s = parts.armR.position, reach = (Math.hypot(e.y, e.z) + e.length) * ARM;
        const side = 0.075 - 0.28 * clamp(w.aimPitch, 0, 0.75);
        math.quat.rotateVec(MUZZLE, gun.quaternion, side * reach, -0.08 * reach, 0.92 * reach);
        const x = s.x + MUZZLE[0], y = s.y + MUZZLE[1], z = s.z + MUZZLE[2];
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.14 * h * size, -0.184 * h * size);
        setVec(gun.position, x - MUZZLE[0], y - MUZZLE[1], z - MUZZLE[2]);
        reachArm(cave, parts.armR, parts.forearmR, cave.reachR, x, y, z, -1.4, -0.75, 0);
        gripRifle(cave, false);
        const left = parts.armL.position;
        reachArm(cave, parts.armL, parts.forearmL, cave.reachL, cave.clubTorsoBounds.max[0] + 0.14 * h, left.y - 0.41 * h, left.z + 0.21 * h, 1, -0.4, 0);
        cave.handTurnL = -Math.PI / 2;
      } else if (shellRig(cave) && controlled && !w.reloading && !celebrating) {
        // Run the stock just inside the elbow. Leave enough bend for the
        // bash, and a little more space beside the cheek on upward shots.
        const s = parts.armR.position, e = cave.elbow;
        const thrust = w.bashTime > 0 ? Math.sin(Math.PI * (1 - w.bashTime / GUN_BASH_TIME)) : 0;
        // Draw the stock inward as the camera reaches the eyes.
        const eye = cave.gunSightCamera?.position, root = cave.root.position;
        const close = w.aiming && eye ? clamp(1.5 - Math.hypot(eye.x - root.x, eye.z - root.z) / h * 2, 0, 1) : 0;
        const fit = cave.traits.shell.rifle;
        const reach = (Math.hypot(e.y, e.z) + e.length) * cave.armScale * lerp(fit.reach[0], fit.reach[1], thrust);
        const side = lerp(fit.aimSide[0] + fit.aimSide[1] * thrust, fit.aimSide[2], close), drop = lerp(fit.aimDrop[0], fit.aimDrop[1], close);
        math.quat.rotateVec(MUZZLE, gun.quaternion, side * reach, drop * reach, Math.sqrt(1 - side * side - drop * drop) * reach);
        const x = s.x + MUZZLE[0], y = s.y + MUZZLE[1], z = s.z + MUZZLE[2];
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.14 * h * size, -0.184 * h * size);
        setVec(gun.position, x - MUZZLE[0], y - MUZZLE[1], z - MUZZLE[2]);
        reachArm(cave, parts.armR, parts.forearmR, cave.reachR, x, y, z, -1, -1, 0);
        gripRifle(cave, false, false);
      } else if (cave.modelled && !w.reloading) {
        // Other modelled arms extend to the grip unless first-person sights place them.
        gripRifle(cave, false, !(controlled && sightMix > 0));
      }
      if (shellRig(cave) && w.reloadHandoff < 0 && lowCarry) {
        // At the end of a refill, bring the stock and handguard directly
        // back to carry from the handoff. Keep the butt by the right hand.
        const tuck = reloadHandoffBlend(w), k = h * size;
        const turn = cave.traits.shell.rifle.reloadTurn;
        math.quat.fromEuler(GUN_ARM, turn[0], turn[1], turn[2]);
        math.quat.slerpTo(gun.quaternion, GUN_ARM, tuck);
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.02 * k, cave.traits.shell.rifle.stock * k);
        const p = gun.position, { reload, support } = cave.traits.shell.rifle;
        setVec(p, lerp(p.x, reload[0] - MUZZLE[0], tuck), lerp(p.y, reload[1] - MUZZLE[1], tuck), lerp(p.z, reload[2] - MUZZLE[2], tuck));
        gripRifle(cave, true);
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.012 * k, cave.traits.shell.rifle.guard * k);
        reachArm(cave, parts.armL, parts.forearmL, cave.reachL, lerp(p.x + MUZZLE[0], support[0], tuck),
          lerp(p.y + MUZZLE[1], support[1], tuck), lerp(p.z + MUZZLE[2], support[2], tuck), tuck, -1, 0);
      } else if (shellRig(cave) && !celebrating && (w.reloading || w.reloadHandoff)) {
        // Locate the pistol grip first, with the butt clear of the elbow.
        const tuck = w.reloadHandoff ? reloadHandoffBlend(w) : 0;
        const fit = cave.traits.shell.rifle;
        const x = fit.grip[0] + fit.tuck[0] * tuck, y = fit.grip[1] + fit.tuck[1] * tuck, z = fit.grip[2] + fit.tuck[2] * tuck;
        const turn = fit.reloadTurn;
        math.quat.fromEuler(gun.quaternion, turn[0], turn[1], turn[2]);
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.14 * h * size, -0.184 * h * size);
        setVec(gun.position, x - MUZZLE[0], y - MUZZLE[1], z - MUZZLE[2]);
        reachArm(cave, parts.armR, parts.forearmR, cave.reachR, x, y, z, fit.reloadPole, -1, 0);
      } else if (shellRig(cave) && !celebrating && w.swapTime > 0) {
        // Keep the magazine well out in front, clear of the nose and gloves.
        const blend = swapEase(swapPhase(w.swapTime));
        const turn = cave.traits.shell.rifle.swapTurn;
        math.quat.fromEuler(GUN_SWAP_TARGET, turn[0], turn[1], turn[2]);
        math.quat.slerpTo(gun.quaternion, GUN_SWAP_TARGET, blend);
        const fit = cave.traits.shell.rifle, target = fit.swapCarry;
        const x = lerp(gun.position.x, target[0] * h, blend);
        const y = lerp(gun.position.y, target[1] * h, blend);
        const z = lerp(gun.position.z, target[2] * h, blend);
        setVec(gun.position, x, y, z);
        // Keep the right glove at the stock neck throughout the swap.
        const k = h * size;
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.02 * k, fit.stock * k);
        reachArm(cave, parts.armR, parts.forearmR, cave.reachR, x + MUZZLE[0], y + MUZZLE[1], z + MUZZLE[2], -0.6, -1, 0.2);
      } else if (!broad && !celebrating && cave.modelled && w.swapTime > 0) {
        if (w.swapMagazine < w.spareAmmo.length) fitRifleSwap(cave);
      } else if (!broad && !celebrating && (w.swapTime > 0 || w.reloadHandoff)) {
        // Lower the right hand diagonally across the body, bringing the
        // rifle's magazine toward the spare on the anatomical left hip.
        // Blend from the current carry/aim pose and keep the grip attached.
        const progress = 1 - w.swapTime / MAGAZINE_SWAP_TIME;
        const blend = w.reloadHandoff ? reloadHandoffBlend(w) : ease.inOutQuad(1 - Math.abs(progress * 2 - 1));
        const right = parts.armR;
        math.quat.fromEuler(GUN_ARM, w.reloadHandoff ? -0.25 : -0.2, 0, w.reloadHandoff ? 0.9 : 0.64);
        math.quat.fromEuler(GUN_GRIP, 0, Math.PI / 2, 0);
        math.quat.multiply(GUN_SWAP_TARGET, GUN_ARM, GUN_GRIP);
        math.quat.slerpTo(right.quaternion, GUN_SWAP_TARGET, blend);
        if (w.reloadHandoff) {
          math.quat.fromEuler(GUN_GRIP, Math.PI / 2, 0, 0);
          math.quat.multiply(GUN_SWAP_TARGET, GUN_ARM, GUN_GRIP);
        } else {
          // Keep the right grip low while tilting the magazine well up
          // toward the spare arriving in the left hand.
          math.quat.fromEuler(GUN_SWAP_TARGET, -0.35, 0.5, 1.13);
        }
        math.quat.slerpTo(gun.quaternion, GUN_SWAP_TARGET, blend);
        math.quat.rotateVec(MUZZLE, right.quaternion, 0, (w.reloading ? lerp(-0.58, -0.625, blend) : -0.625) * h, (w.reloading ? lerp(0.25, 0.15, blend) : 0.15) * h);
        const handX = right.position.x + MUZZLE[0] * ARM, handY = right.position.y + MUZZLE[1] * ARM, handZ = right.position.z + MUZZLE[2] * ARM;
        math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.14 * h * gun.scale.y, -0.184 * h * gun.scale.z);
        setVec(gun.position, handX - MUZZLE[0], handY - MUZZLE[1], handZ - MUZZLE[2]);
      }
    } else {
      // Keep the magazine outside the hair, and beside back-mounted gear.
      const head = parts.head, bounds = cave.gunHeadBounds, sideCarry = backPack(cave) || cave.traits.skater;
      math.quat.fromEuler(GUN_ARM, head.rotation.x, head.rotation.y, head.rotation.z);
      const q = head.quaternion || GUN_ARM, x = q[0], y = q[1], z = q[2], qw = q[3];
      const zx = 2 * (x * z - y * qw) * head.scale.x, zy = 2 * (y * z + x * qw) * head.scale.y, zz = (1 - 2 * (x * x + y * y)) * head.scale.z;
      const rear = head.position.z + zx * (zx < 0 ? bounds.max[0] : bounds.min[0]) + zy * (zy < 0 ? bounds.max[1] : bounds.min[1]) + zz * (zz < 0 ? bounds.max[2] : bounds.min[2]);
      let gunX = (sideCarry ? 0.34 : 0.06) * h, gunZ = Math.min(-0.245 * h, rear - 0.055 * h), lean = sideCarry ? 0.05 : 0.45;
      if (cave.modelled) {
        // A modelled body's slung rifle lies flat on its back, leaning as far as takes its barrel past the head, up to
        // forty-five degrees; beside its pack against the back it stands nearly upright, alike on every body.
        const packed = sideCarry && cave.jet && cave.jet.side;
        if (packed) gunX = cave.jet.side + GUN_BESIDE * h;
        gunZ = -cave.back - GUN_FLAT * h * size;
        if (shellRig(cave)) gunZ += cave.traits.shell.rifle.sling[packed ? 1 : 0] * h;
        lean = packed ? GUN_LEAN_PACKED : slungLean(cave, gunX, gunZ, lean, sideCarry ? "gunLeanSide" : "gunLean");
      }
      setVec(gun.position, gunX, 0.24 * h + cave.viewLift, gunZ);
      math.quat.fromEuler(GUN_ARM, 0, 0, -lean);
      math.quat.fromEuler(GUN_GRIP, -Math.PI / 2, Math.PI, -Math.PI / 2);
      math.quat.multiply(gun.quaternion, GUN_ARM, GUN_GRIP);
      if (shellRig(cave)) followShell(head, gun);
      if (spareLoading) {
        const arm = parts.armR;
        // Raise the hand to the height of the magazine in the upright AK.
        arm.rotation.x = shellRig(cave) ? cave.traits.shell.handling.arm : -1.976; arm.rotation.y = 0;
        math.quat.fromEuler(GUN_ARM, arm.rotation.x, 0, arm.rotation.z);
        math.quat.fromEuler(GUN_GRIP, 0, Math.PI / 2, 0);
        math.quat.multiply(cave.gunHandRotation, GUN_ARM, GUN_GRIP);
        arm.quaternion = cave.gunHandRotation;
        if (w.reloadHandoff) {
          math.quat.fromEuler(GUN_ARM, -0.25, 0, 0.9);
          math.quat.multiply(GUN_SWAP_TARGET, GUN_ARM, GUN_GRIP);
          math.quat.slerpTo(arm.quaternion, GUN_SWAP_TARGET, reloadHandoffBlend(w));
        }
        if (shellRig(cave)) {
          const tuck = w.reloadHandoff ? reloadHandoffBlend(w) : 0;
          const fit = cave.traits.shell.handling;
          reachArm(cave, arm, parts.forearmR, cave.reachR, fit.spare[0] + fit.tuck[0] * tuck, fit.spare[1] + fit.tuck[1] * tuck,
            fit.spare[2] + fit.tuck[2] * tuck, fit.pole, -1, 0);
        }
        if (hooks) hooks.syncMagazine(cave); else poseMagazineSlots(cave);
      }
    }
    if (w.swapTime > 0) { if (hooks) hooks.syncMagazine(cave); else poseMagazineSlots(cave); leftSupportsGun = true; }
    if (hooks && working && hooks.workBodyTarget && cave.work.phase === "shoot" && cave.work.aimReady && drawn && !celebrating
      && !w.reloading && !w.reloadHandoff && !w.swapTime) hooks.poseWorkAim(cave);
    if (hooks && controlled) { hooks.posePeek(cave, 0); hooks.aimPeek(cave); }
    // Another page's Ooga leans as its own page leans it (remote-players.js).
    else if (cave.shownLean !== undefined) { leanBody(cave, cave.shownLean); aimLean(cave); }
    if (sightCamera && sightMix > 0 && controlled && drawn && w.equipped && w.aiming
      && !w.reloading && !w.reloadHandoff && !w.swapTime && !cave.root.quaternion) {
      const eye = sightCamera.position, target = sightCamera.target, p = cave.root.position;
      const dx = target.x - eye.x, dy = target.y - eye.y, dz = target.z - eye.z;
      const length = Math.hypot(dx, dy, dz) || 1, yaw = cave.root.rotation.y, cy = Math.cos(yaw), sy = Math.sin(yaw);
      const fx = (cy * dx - sy * dz) / length, fy = dy / length, fz = (sy * dx + cy * dz) / length;
      const flat = Math.max(1e-5, Math.hypot(fx, fz));
      const kick = clamp((w.recoil - GUN_HOLD + GUN_KICK) / GUN_KICK, 0, 1);
      const forward = (0.85 - 0.04 * kick) * h, drop = (GUN_SIGHT_DROP - 0.02 * kick) * h;
      const sightPitch = -Math.atan2(fy, flat) + GUN_SIGHT_DOWN - 0.035 * kick;
      // Keep the sights straight and centered on the view ray.
      const ex = cy * (eye.x - p.x) - sy * (eye.z - p.z);
      const ez = sy * (eye.x - p.x) + cy * (eye.z - p.z);
      gun.position.x = lerp(gun.position.x, ex + fx * forward + fy * fx / flat * drop, sightMix);
      gun.position.y = lerp(gun.position.y, eye.y - p.y + fy * forward - flat * drop, sightMix);
      gun.position.z = lerp(gun.position.z, ez + fz * forward + fy * fz / flat * drop, sightMix);
      math.quat.fromEuler(GUN_SIGHT, sightPitch, Math.atan2(fx, fz), 0);
      math.quat.slerpTo(gun.quaternion, GUN_SIGHT, sightMix);
      gun.poseLean *= 1 - sightMix;
      // The gun moves to the eye in this pose; carry the gripping hand with
      // it instead of leaving the arm at its pre-sight position.
      const arm = parts.armR;
      math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.14 * h * gun.scale.y, -0.184 * h * gun.scale.z);
      const tx = gun.position.x + MUZZLE[0] - arm.position.x;
      const ty = gun.position.y + MUZZLE[1] - arm.position.y;
      const tz = gun.position.z + MUZZLE[2] - arm.position.z;
      math.quat.rotateVec(MUZZLE, arm.quaternion, 0, -0.625 * h, 0.15 * h);
      const ax = MUZZLE[0], ay = MUZZLE[1], az = MUZZLE[2];
      GUN_ARM[0] = ay * tz - az * ty;
      GUN_ARM[1] = az * tx - ax * tz;
      GUN_ARM[2] = ax * ty - ay * tx;
      GUN_ARM[3] = Math.hypot(ax, ay, az) * Math.hypot(tx, ty, tz) + ax * tx + ay * ty + az * tz;
      math.quat.normalize(GUN_ARM);
      math.quat.multiply(cave.gunHandRotation, GUN_ARM, arm.quaternion);
      arm.quaternion = cave.gunHandRotation;
      math.quat.rotateVec(MUZZLE, arm.quaternion, 0, -0.625 * h, 0.15 * h);
      if (shellRig(cave)) {
        // The centered sights put the grip beyond the usual reach.
        // Extend only in the eye pass, keeping the shoulder fixed, the glove
        // at its usual size and a little elbow bend below the sight line.
        const e = cave.elbow, length = (Math.hypot(e.y, e.z) + e.length) * cave.armScale;
        const sight = cave.traits.shell.rifle.sight, reach = length * lerp(sight[0], sight[1], sightMix);
        const k = Math.min(1, reach / Math.hypot(tx, ty, tz));
        if (k < 1) {
          const scale = cave.armScale / k;
          setVec(arm.scale, scale, scale, scale);
          setVec(parts.fingersR.scale, k, k, k);
          cave.gunSightStretch = true;
        }
        reachArm(cave, arm, parts.forearmR, cave.reachR, arm.position.x + k * tx, arm.position.y + k * ty,
          arm.position.z + k * tz, -1, -1 - 3 * sightMix, 0);
      } else {
        sightArmOffset.x = tx - MUZZLE[0]; sightArmOffset.y = ty - MUZZLE[1]; sightArmOffset.z = tz - MUZZLE[2];
        arm.position.x += sightArmOffset.x; arm.position.y += sightArmOffset.y; arm.position.z += sightArmOffset.z;
      }
    }
    if (controlled && drawn && w.bashTime > 0 && !shellRig(cave)) {
      const lunge = 0.16 * h * Math.sin(Math.PI * (1 - w.bashTime / GUN_BASH_TIME));
      gun.position.z += lunge;
      advanceShoulders(cave, lunge);
    }
    poseHands(cave, leftSupportsGun, elapsed);
  };

  // Compact semantic presentation, sampled on the existing pose channel. Angles are centiradians and
  // durations milliseconds. Ownership is independent of the selected hand; these values never grant gear.
  // An Ooga's gait as the crew poses it, shared with other pages' copies of it (remote-players.js), so every page
  // shows the same body: standing, walking at its step's `phase`, flying, falling from the island with its arms up,
  // or climbing a ladder at its `phase`, `mix` of the way onto it. It poses the legs, arms and torso only, never where
  // the body stands, and remembers the gait for the room (`visualState`). The arms start from the splay the model was
  // built with (`armRZ`, `armLZ`), whatever the last frame left them at.
  const GAIT = Object.freeze({ stand: 0, walk: 1, fly: 2, fall: 3, ladder: 4 });
  // One cycle from heel strike to toe-off to recovery. Each row is thigh pitch, knee flexion
  // and foot pitch in radians, first walking then sprinting. Positive pitch is forward.
  const STRIDE = [
    [0.42, 0.20, 0.23, 0.61, 0.28, 0.15], [0.34, 0.33, 0.04, 0.46, 0.42, 0.05],
    [0.24, 0.36, 0, 0.31, 0.52, 0], [0.10, 0.24, 0, 0.09, 0.43, -0.056],
    [-0.12, 0.17, -0.08, -0.19, 0.34, -0.22], [-0.25, 0.30, -0.32, -0.41, 0.44, -0.76],
    [-0.31, 0.60, -0.77, -0.49, 0.88, -1.44], [-0.2, 1.16, -1.14, -0.24, 1.46, -1.65],
    [0.14, 1.55, -1.12, 0.38, 1.75, -1.27], [0.41, 1.32, -0.53, 0.82, 1.68, -0.68],
    [0.55, 0.82, -0.09, 0.99, 1.2, -0.13], [0.54, 0.38, 0.15, 0.88, 0.62, 0.13]
  ];
  const strideAngle = (i, t, j, run) => {
    const n = STRIDE.length, a = STRIDE[(i + n - 1) % n], b = STRIDE[i], c = STRIDE[(i + 1) % n], d = STRIDE[(i + 2) % n];
    const p = lerp(a[j], a[j + 3], run), q = lerp(b[j], b[j + 3], run);
    const r = lerp(c[j], c[j + 3], run), s = lerp(d[j], d[j + 3], run);
    return q + (r - q) * t * t * (3 - 2 * t) + 0.5 * t * (1 - t) * ((1 - t) * (r - p) - t * (s - q));
  };
  const showStride = (leg, shin) => {
    leg.geometry = leg.skins.thigh;
    shin.geometry = shin.skins.calf;
    shin.visible = true;
  };
  const strideStep = phase => ((phase / TAU - 0.25) % 1 + 1) % 1 * STRIDE.length;
  const strideLeg = (leg, knee, shin, foot, toes, step, run, anchored, longWalk, thigh = 0, flex = 0, ankle = 0) => {
    const i = Math.floor(step), t = step - i;
    const hip = strideAngle(i, t, 0, run) + thigh, bend = strideAngle(i, t, 1, run) + flex, pitch = strideAngle(i, t, 2, run) + ankle;
    showStride(leg, shin);
    // Roll from heel to the ball and then the long toe. The sprint has a shorter contact
    // window and an airborne phase. Move at the hip without stretching the shin or foot.
    const roll = easeInOut(step - 3) * easeInOut((lerp(8, 7, run) - step) / 2);
    toes.rotation.x = clamp(pitch, -0.72, 0) * roll;
    const walk = easeInOut(7 - step) + easeInOut(step - 11);
    const sprint = easeInOut(step / 1.5) * easeInOut(5.5 - step);
    const support = lerp(walk, sprint, run);
    const unit = -toes.position.y / 1.02;
    const clearance = 0.24 * unit * easeInOut(step - 6) * easeInOut(11 - step);
    if (anchored) return BL.appleLegs.stride(leg, knee, shin, foot, toes, hip, bend, pitch, support, clearance, step * TAU / STRIDE.length, longWalk);
    leg.rotation.x = -hip;
    BL.bodyFrameV2.bendKnee(knee, shin, bend);
    foot.rotation.x = hip - bend - pitch;
    const toePitch = pitch - toes.rotation.x, s = Math.sin(pitch), c = Math.cos(pitch);
    // Heights below the ankle, in model units. The longest toe reaches 0.9021 past the ball.
    const tip = Math.max(0, -0.02 * Math.cos(toePitch) - 0.9021 * Math.sin(toePitch));
    const sole = 1.02 * c + Math.max(1.4973 * s, tip - 2.1669 * s);
    // Read both segment lengths from the rig. Earlier V2 bakes have shorter bones but the same feet.
    const depth = -shin.position.y * (Math.cos(hip) - 1) - foot.position.y * (Math.cos(hip - bend) - 1) + (sole - 1.02) * unit;
    BL.bodyFrameV2.setStrideLift(leg, lerp(Math.max(0, depth + clearance), depth, support));
  };
  // Open each thigh out from the hip, with the lower leg hanging down on articulated bodies.
  // The leg crossing the back leads the other. The same pose runs on the driver and the room's copy.
  const riderLeg = (leg, knee, shin, foot, toes, side, cross, sit, swing, load, height) => {
    const reach = cross - .18 * sit + .32 * swing;
    leg.rotation.y = side * (1.22 * cross + .22 * swing);
    if (!shin) { leg.rotation.x = -1.54 * reach + .21 * sit - .28 * load; return; }
    const hip = 1.78 * reach + .46 * load, bend = 1.26 * cross + .38 * swing + .92 * load;
    showStride(leg, shin);
    toes.rotation.x = 0;
    const lift = height ? BL.appleLegs.riderLift(shin, foot, toes, height + leg.position.y, hip, bend, .25 * cross) : 0;
    leg.rotation.x = -hip - lift;
    BL.bodyFrameV2.bendKnee(knee, shin, bend + lift);
    foot.rotation.x = hip - bend - .25 * cross;
  };
  const poseRider = (cave, cross, sit, side, swing, load, sway) => {
    const p = cave.parts;
    // Measure from the pet's foot plane, including its jump and the animated saddle offset.
    const height = cave.legForm ? cave.root.position.y + cave.root.poseOffset.y - cave.pet.node.position.y + cave.baseY + cave.pet.lift : 0;
    riderLeg(p.legR, p.kneeR, p.shinR, p.footR, p.toesR, -1, cross, sit, side > 0 ? swing : 0, load, height);
    riderLeg(p.legL, p.kneeL, p.shinL, p.footL, p.toesL, 1, cross, sit, side < 0 ? swing : 0, load, height);
    if (p.shinR) BL.bodyFrameV2.drape(p, -p.legR.rotation.x, -p.legL.rotation.x, 0);
    p.torso.rotation.x = .16 * cross + .26 * load + .14 * swing;
    p.torso.rotation.z = -.13 * side * swing + .045 * sway * sit;
    if (cave.weapon?.equipped || cave.weapon?.meleeTime || cave.weapon?.meleeHeld) return;
    const brace = .65 * cross + .35 * swing + .28 * load;
    if (!p.armL.quaternion) p.armL.rotation.x = -.2 - brace;
    if (!p.armR.quaternion) p.armR.rotation.x = -.2 - brace;
  };
  const poseGait = (cave, gait, phase = 0, mix = gait === GAIT.ladder ? 1 : 0) => {
    const parts = cave.parts, stepped = gait === GAIT.walk || gait === GAIT.ladder;
    if (cave.root.drawPose) cave.root.drawPose = null;
    cave.gait = gait; cave.gaitPhase = stepped ? phase : 0; cave.gaitMix = stepped ? mix : 0;
    cave.closeSide = 0; cave.closeBack = false;
    if (parts.legR.highSeat) BL.appleLegs.seat(parts, false);
    if (parts.shinR && gait !== GAIT.walk) poseSeatedLegs(parts, "stand");
    parts.legR.rotation.y = parts.legL.rotation.y = 0;
    parts.legR.rotation.z = parts.legL.rotation.z = 0;
    parts.torso.rotation.x = parts.torso.rotation.z = 0;
    parts.armR.rotation.y = parts.armL.rotation.y = 0;
    parts.armR.rotation.z = cave.armRZ; parts.armL.rotation.z = cave.armLZ;
    if (gait === GAIT.walk) {
      const swing = Math.sin(phase);
      if (parts.shinR) {
        const n = STRIDE.length, step = strideStep(phase);
        const anchored = !!cave.legForm || stretches(cave);
        const longWalk = (cave.legForm?.fraction || 0) * (1 - mix);
        strideLeg(parts.legL, parts.kneeL, parts.shinL, parts.footL, parts.toesL, step, mix, anchored, longWalk);
        strideLeg(parts.legR, parts.kneeR, parts.shinR, parts.footR, parts.toesR, (step + n / 2) % n, mix, anchored, longWalk);
      } else {
        parts.legR.rotation.x = swing * 0.55;
        parts.legL.rotation.x = -swing * 0.55;
      }
      const folded = cave.modelled && cave.elbow.walk !== undefined;
      const centre = folded ? lerp(0.23, 0.34, mix) : -0.2, arc = swing * (folded ? lerp(0.39, 0.58, mix) : 0.3);
      parts.armR.rotation.x = centre - arc;
      parts.armL.rotation.x = centre + arc;
    } else if (gait === GAIT.stand) {
      parts.legR.rotation.x = parts.legL.rotation.x = 0;
      parts.armR.rotation.x = parts.armL.rotation.x = cave.modelled && cave.elbow.walk !== undefined ? STAND_ARM : -0.2;
    } else if (gait === GAIT.ladder) {
      const wave = Math.sin(phase);
      parts.torso.rotation.x = -0.12 * mix;
      parts.armR.rotation.x = lerp(-0.2, -2.2 + wave * 0.2, mix);
      parts.armL.rotation.x = lerp(-0.2, -2.2 - wave * 0.2, mix);
      parts.legR.rotation.x = wave * 0.35 * mix;
      parts.legL.rotation.x = -wave * 0.35 * mix;
    } else {
      parts.legR.rotation.x = -0.5;
      parts.legL.rotation.x = -0.3;
      parts.armR.rotation.x = parts.armL.rotation.x = gait === GAIT.fall ? -2.1 : -1.1;
    }
    // Only an arm still at this frame's gait angle can take a custom loop.
    cave.freeArmR = parts.armR.rotation.x; cave.freeArmL = parts.armL.rotation.x;
    if (parts.shinR && gait !== GAIT.stand) drapeStride(parts);
  };
  const drapeStride = parts => {
    const r = parts.legR.rotation.x, l = parts.legL.rotation.x;
    BL.bodyFrameV2.drape(parts, Math.max(0, -r * 0.98), Math.max(0, -l * 0.98), Math.max(0, r, l) * 0.82);
  };
  // A render pass can visit an actor several times (mirrors, portals). Keep
  // one reversible pose per body, never an incremental edit to the next step.
  const makeDrawPose = cave => {
    const root = cave.root, angles = new Float64Array(16);
    // Torso, head, both arms, two tools, pack and two spare magazines.
    const upper = new Array(9), turns = new Float64Array(27);
    let count = 0;
    let hip, knee, shin, foot, toes, legY, lift, thigh, flex, ankle, toe;
    let armR, armL, foreR, foreL, pitch, yaw, roll, front, right, left, back;
    const carry = node => {
      if (!node || node.parent !== root) return;
      const i = count * 3;
      upper[count++] = node;
      turns[i] = node.poseTip; turns[i + 1] = node.poseYaw; turns[i + 2] = node.poseLean;
      node.poseTip += angles[4];
      node.poseYaw += angles[5];
      node.poseLean += angles[6];
    };
    const pose = { root, active: false, next: null, motion: null, elapsed: 0, right: false, left: false,
      apply() {
        const p = cave.parts, motion = pose.motion, sample = BL.characterMovements.sample;
        const walk = cave.gait === GAIT.walk, cycle = walk ? cave.gaitPhase / TAU : pose.elapsed / motion.idleSeconds;
        for (let i = 0; i < motion.idle[0].length; i++) {
          angles[i] = walk ? lerp(sample(motion.walk, cycle, i), sample(motion.run, cycle, i), cave.gaitMix)
            : sample(motion.idle, cycle, i);
        }
        armR = p.armR.rotation.x; foreR = p.forearmR.rotation.x;
        armL = p.armL.rotation.x; foreL = p.forearmL.rotation.x;
        if (pose.right) { p.armR.rotation.x += angles[0]; p.forearmR.rotation.x -= angles[1]; }
        if (pose.left) { p.armL.rotation.x += angles[2]; p.forearmL.rotation.x -= angles[3]; }
        if (motion.format === 1) return;
        // Turn about the hips as one piece, including any tool carried in a
        // hand. A child already inherits its parent's transform.
        carry(p.torso); carry(p.head); carry(p.armR); carry(p.armL);
        carry(p.gun); carry(p.club); carry(cave.jet?.node);
        for (let i = 0; i < cave.magazineModels.length; i++) carry(cave.magazineModels[i]?.node);
        const head = p.head.rotation;
        pitch = head.x; yaw = head.y; roll = head.z;
        head.x += angles[7]; head.y += angles[8]; head.z += angles[9];
        if (!walk) return;
        // Only one foot can be in recovery. Never offset the planted leg.
        const n = STRIDE.length, l = strideStep(cave.gaitPhase), r = (l + n / 2) % n;
        const step = Math.max(l, r), weight = easeInOut(step - lerp(7, 6, cave.gaitMix)) * easeInOut(11 - step);
        if (!weight) return;
        const isRight = r > l, i = isRight ? 10 : 13;
        hip = isRight ? p.legR : p.legL;
        thigh = hip.rotation.x;
        // An older, one-piece leg can swing at the hip only.
        if (!p.shinR) { hip.rotation.x -= angles[i] * weight; return; }
        knee = isRight ? p.kneeR : p.kneeL;
        shin = isRight ? p.shinR : p.shinL; foot = isRight ? p.footR : p.footL; toes = isRight ? p.toesR : p.toesL;
        legY = hip.position.y; lift = hip.strideLift;
        flex = shin.rotation.x; ankle = foot.rotation.x; toe = toes.rotation.x;
        front = p.loin.rotation.x; right = p.fringeR.rotation.x; left = p.fringeL.rotation.x; back = p.fringeBack.rotation.x;
        strideLeg(hip, knee, shin, foot, toes, step, cave.gaitMix, !!cave.legForm || stretches(cave),
          (cave.legForm?.fraction || 0) * (1 - cave.gaitMix), angles[i] * weight, angles[i + 1] * weight, angles[i + 2] * weight);
        drapeStride(p);
      },
      restore() {
        const p = cave.parts;
        p.armR.rotation.x = armR; p.forearmR.rotation.x = foreR;
        p.armL.rotation.x = armL; p.forearmL.rotation.x = foreL;
        if (pose.motion.format === 1) return;
        while (count) {
          const node = upper[--count], i = count * 3;
          node.poseTip = turns[i]; node.poseYaw = turns[i + 1]; node.poseLean = turns[i + 2];
          upper[count] = null;
        }
        setVec(p.head.rotation, pitch, yaw, roll);
        if (!hip) return;
        hip.rotation.x = thigh;
        if (!shin) { hip = null; return; }
        hip.position.y = legY; hip.strideLift = lift;
        BL.bodyFrameV2.bendKnee(knee, shin, flex);
        foot.rotation.x = ankle; toes.rotation.x = toe;
        p.loin.rotation.x = front; p.fringeR.rotation.x = right; p.fringeL.rotation.x = left; p.fringeBack.rotation.x = back;
        hip = knee = shin = foot = toes = null;
      }
    };
    return pose;
  };
  // A walk seen close up keeps a step sideways (`side`, -1 to 1) or back readable in a mirror without turning the body.
  const poseCloseWalk = (cave, side, back) => {
    const parts = cave.parts;
    cave.closeSide = side; cave.closeBack = back;
    parts.torso.rotation.x = back ? 0.07 : 0;
    parts.torso.rotation.z = -side * 0.08;
    parts.legR.rotation.z = parts.legL.rotation.z = side * 0.1;
  };
  // The body leaning round a corner by `lean` (radians), from the hips: the root is already at the hips, so a pivot
  // above the torso pushes the hips out while barely moving the head. Held children inherit the lean; root-level
  // gear follows it explicitly.
  const setPeekPart = (node, lean, pivot) => {
    if (!node) return;
    node.poseLean = lean;
    node.poseLeanY = pivot;
  };
  const leanBody = (cave, lean) => {
    const parts = cave.parts, pivot = 0;
    setPeekPart(parts.torso, lean, pivot);
    setPeekPart(parts.armR, lean, pivot);
    setPeekPart(parts.armL, lean, pivot);
    setPeekPart(parts.head, lean, pivot);
    setPeekPart(parts.gun, parts.gun.parent === cave.root ? lean : 0, pivot);
    setPeekPart(parts.club, parts.club.parent === cave.root ? lean : 0, pivot);
    if (cave.jet) setPeekPart(cave.jet.node, cave.jet.node.parent === cave.root ? lean : 0, pivot);
    for (let i = 0; i < cave.magazineModels.length; i++) {
      const model = cave.magazineModels[i];
      if (model) setPeekPart(model.node, model.node.parent === cave.root ? lean : 0, pivot);
    }
  };
  // Leaning, the shoulder follows the body but the aimed rifle keeps pointing along the aim line, even aiming uphill
  // or downhill: the inverse of the body's roll in the arm's frame before its twist.
  const aimLean = (cave) => {
    const w = cave.weapon, arm = cave.parts.armR, gun = cave.parts.gun, lean = arm.poseLean;
    if (lean && w.equipped && w.aiming && !w.reloading && !w.reloadHandoff && !w.swapTime) {
      math.quat.fromEuler(GUN_ARM, 0, -arm.poseYaw, 0);
      math.quat.fromEuler(GUN_GRIP, 0, 0, -lean);
      math.quat.multiply(GUN_ARM, GUN_ARM, GUN_GRIP);
      math.quat.fromEuler(GUN_GRIP, 0, arm.poseYaw, 0);
      math.quat.multiply(GUN_ARM, GUN_ARM, GUN_GRIP);
      math.quat.multiply(arm.quaternion, GUN_ARM, arm.quaternion);
      math.quat.multiply(gun.quaternion, GUN_ARM, gun.quaternion);
      math.quat.rotateVec(MUZZLE, GUN_ARM, gun.position.x - arm.position.x, gun.position.y - arm.position.y, gun.position.z - arm.position.z);
      setVec(gun.position, arm.position.x + MUZZLE[0], arm.position.y + MUZZLE[1], arm.position.z + MUZZLE[2]);
    }
  };
  // The visual state: 17 numbers, then (from pages that send them) the body's own pose: its gait (0 standing, the
  // walk's step phase in centiradians plus 1, 1000 flying, 1001 falling, 1002 seated, 1003 on the ground, 2000 plus a ladder's phase), the peek's
  // lean, a close walk's step sideways and back, the shoulder's turn round an obstacle, and how far onto a ladder.
  const VISUAL_SIZE = 23, VISUAL_BODY = 17, BED_GAIT = 1004;
  const visualMillis = (value, max) => Math.round(clamp(value || 0, 0, max) * 1000);
  // A deep body's cushion on its seat (models.deepBody), `lift` metres of it under the hip, hidden at 0, the root
  // standing SEAT_PAD_HIP over its top. Its own page sets it in `fitDeep`; other pages from its pose's seated gait,
  // 1100 and the lift in centimetres (`visualState`, remote-players.js), so everyone draws what holds it up.
  const SEAT_PAD_HIP = .026;
  const padHip = cave => shellRig(cave) ? cave.traits.shell.seatHip : SEAT_PAD_HIP;
  let seatPadGeometry = null;
  const seatPad = (cave, lift) => {
    cave.padLift = lift;
    if (!cave.seatPad) {
      if (lift <= 0) return;
      seatPadGeometry ||= models.merge(
        models.box({ w: .55, h: .82, d: .36, color: "#533638", offset: { y: -.09 } }),
        models.box({ w: .56, h: .05, d: .37, color: "#e0ae62", offset: { y: .34 } }),
        models.box({ w: .57, h: .14, d: .38, color: "#995140", offset: { y: .43 } }));
      cave.seatPad = createNode({ geometry: seatPadGeometry });
      cave.seatPad.seatSupport = true;
      addChild(cave.root, cave.seatPad);
    }
    const pad = cave.seatPad;
    pad.visible = lift > 0;
    if (!pad.visible) return;
    pad.scale.y = lift;
    pad.position.y = -padHip(cave) - lift * .5;
  };
  const seatHeight = (cave, seat) => seat.y + cave.traits.height * (seat.hipLift ?? .08);
  // Presence sends feet no lower than the floor. The observer has the same
  // seat as sitPlayer, so it need not infer hip height from standing legs.
  const posePersonalChair = (cave, seat) => {
    const p = cave.root.position, parts = cave.parts;
    p.y = seatHeight(cave, seat);
    if (cave.legForm) {
      parts.legR.seatHeight = p.y - seat.floor;
      poseSeatedLegs(parts, parts.legR.geometry === parts.legR.skins.ground ? "ground" : "seated");
    } else if (!parts.shinR) {
      parts.legR.rotation.x = parts.legL.rotation.x = -Math.PI / 2;
      parts.armL.rotation.x = parts.armR.rotation.x = models.deepBody(cave) ? -.45 : -.75;
    }
  };
  // The visitor's own primary borrows the first three sword poses. A weapon supplied
  // by a place always keeps its own setClub specification, including its hold rules.
  const ownCombo = (cave) => cave.clubSwing === "combo" && !cave.placeClub;
  const poseTurn = (cave, yaw) => {
    for (let i = 0; i < cave.root.children.length; i++) {
      const part = cave.root.children[i];
      part.poseYaw = (part === cave.parts.head ? (cave.comboTwist || 0) * COMBO_HEAD : yaw + (cave.comboTwist || 0) + (cave.castTwist || 0)) + (cave.comboSpin || 0);
    }
  };
  const resetCombo = (cave) => {
    const w = cave.weapon;
    cave.comboTwist = cave.comboSpin = cave.comboStroke = 0; cave.comboProgress = 1;
    w.comboHop = w.comboCoiled = w.comboChained = w.comboBuffer = w.comboPressed = false;
    w.comboStep = w.comboYaw = 0; w.comboAge = COMBO_WINDOW;
  };
  const clearPrimary = (cave) => {
    if (!ownCombo(cave)) return;
    resetCombo(cave);
    cave.clubSwing = undefined; cave.comboSteps = 0;
  };
  // With a primary in hand the two poker flags are free to name the cut.
  // Its age fits the existing 320-unit time field, even through the spin.
  const readPrimary = (cave, cut, phase, age) => {
    if (!cut) { clearPrimary(cave); return; }
    const w = cave.weapon;
    cave.clubSwing = "combo"; cave.comboSteps = 3;
    w.comboStep = cut - 1; w.comboCoiled = cut === 3; w.comboChained = cut > 1;
    w.meleeStrikeTime = w.comboCoiled ? COMBO[2].quick : COMBO[w.comboStep].strike;
    w.comboAge = w.meleeHeld ? 0 : phase * COMBO_WINDOW / 320 + age;
    w.meleeTime = Math.max(0, w.meleeStrikeTime + MELEE_RECOVER - w.comboAge);
    if (!w.meleeHeld && !w.meleeHeldTime) w.meleeHeldTime = 1e-4;
  };
  const visualState = (cave) => {
    if (!cave || !cave.weapon) return null;
    const w = cave.weapon, v = cave.visualData || (cave.visualData = new Int16Array(VISUAL_SIZE));
    // A body lying in a hammock sends the look its first-person view gives (pilot.js `shareRestLook`), as the head and the aim.
    const lying = !!cave.camp?.seat?.lying, bag = cave.camp?.seat?.beanbag;
    v[0] = Math.round(clamp(lying ? cave.restLookPitch : cave.parts.head.rotation.x, -1.57, 1.57) * 100);
    v[1] = Math.round(clamp(w.aimPitch, -1.57, 1.57) * 100);
    v[2] = Math.round(clamp(lying ? cave.restLookYaw : bag ? cave.parts.head.rotation.y : w.aimYaw, -3.14, 3.14) * 100);
    const handoff = w.reloadHandoff < 0 ? 1 : w.reloadHandoff === 1 ? 2 : w.reloadHandoff === 2 ? 3 : 0;
    const cut = w.primaryEquipped && ownCombo(cave) && (w.meleeHeld || w.comboAge < COMBO_WINDOW) ? w.comboStep + 1 : 0;
    v[3] = (w.primaryOwned ? 1 : 0) | (w.secondaryOwned && (bag || !seatStowsGun(cave)) ? 2 : 0) | (cave.jetpackOwned || cave.jet || cave.traits.footRockets ? 4 : 0)
      | (w.reloading ? 8 : 0) | (w.reloadSpare ? 16 : 0) | (w.meleeHeld ? 32 : 0) | (cave.skate > 0 && cave.skateRiding ? 8192 : 0)
      | cut << 6 | handoff << 8 | (cave.twirlHand ? 1024 : 0) | (w.reloadMagazine ? 2048 : 0) | (w.swapMagazine ? 4096 : 0);
    v[4] = visualMillis(w.recoil, GUN_HOLD);
    v[5] = visualMillis(w.reloadTime + w.reloadStep * RELOAD_PERIOD / 2, RELOAD_PERIOD);
    v[6] = visualMillis(w.reloadHandoffTime, RELOAD_FULL_HOLD + RELOAD_HANDOFF_TIME);
    v[7] = visualMillis(w.swapTime, MAGAZINE_SWAP_TIME);
    v[8] = cut ? w.meleeHeld ? 0 : Math.round(w.comboAge * 320 / COMBO_WINDOW) : visualMillis(w.meleeTime, MELEE_TIME);
    v[9] = visualMillis(w.meleeHeldTime, MELEE_CHARGE_DELAY + MELEE_CHARGE_TIME);
    v[10] = Math.round(clamp(w.meleeCharge, 0, 1) * 100);
    v[11] = visualMillis(w.meleeReadyTime, MELEE_READY_HOLD + MELEE_CARRY_BLEND);
    v[12] = visualMillis(w.axeIdle, AXE_STICK_DELAY + AXE_STICK_BLEND);
    v[13] = visualMillis(w.bashTime, GUN_BASH_TIME);
    v[14] = visualMillis(cave.twirlUntil - (cave.presentationTime || 0), TWIRL_MIN + TWIRL_SPREAD);
    v[15] = w.spareAmmo.length > 0 ? w.spareAmmo[0] + 1 : 0;
    v[16] = w.spareAmmo.length > 1 ? w.spareAmmo[1] + 1 : 0;
    const gait = cave.gait;
    const step = Math.min(628, Math.round((cave.gaitPhase % TAU + TAU) % TAU * 100));
    v[17] = gait === GAIT.walk ? 1 + step : gait === GAIT.ladder ? 2000 + step : gait === GAIT.fly ? 1000 : gait === GAIT.fall ? 1001 : 0;
    // Use two spare gait codes. Older pages see a stationary player, with the same position.
    // One-piece legs have no shin skin to report the seated gait below.
    if (bag || cave.camp?.seat?.personalChair) v[17] = 1002;
    if (cave.parts.shinR && !lying) {
      const leg = cave.parts.legR;
      if (leg.geometry === leg.skins.seated) v[17] = cave.padLift > 0 ? 1100 + Math.min(99, Math.round(cave.padLift * 100)) : 1002;
      else if (leg.geometry === leg.skins.ground) v[17] = 1003;
    }
    if (cave.pet?.mount) v[17] = BL.petControl.gait(cave.pet.mount);
    else if (cave.pet?.solo?.flight) v[17] = 1300;
    v[18] = Math.round(clamp((cave.peek || 0) * 0.5, -0.5, 0.5) * 100);
    v[19] = Math.round(clamp(cave.closeSide || 0, -1, 1) * 100);
    v[20] = cave.closeBack ? 1 : 0;
    v[21] = Math.round(clamp(cave.shoulder ? cave.shoulder.yaw : 0, -1.57, 1.57) * 100);
    // No stride mix while sitting. Send the hip-to-floor distance for the same knee bend on other pages.
    v[22] = cave.legForm && (v[17] === 1002 || v[17] === 1003 || v[17] >= 1100 && v[17] <= 1199)
      ? Math.floor(clamp(cave.parts.legR.seatHeight ?? .55, 0, 1.5) * 100 / 1.5) : Math.round(clamp(cave.gaitMix || 0, 0, 1) * 100);
    // Share the pet's ground contact in the unused stride mix. A solo pet can land while its owner hovers.
    if (cave.pet?.mount || cave.pet?.solo?.flight) v[22] = (cave.pet.solo || cave).hop > 0 ? 100 : 0;
    // In bed the gait names the side a roll started on. Its mix is progress lying down or turning,
    // so a page joining mid-motion can fit the same pose without restarting the animation.
    const travel = cave.bedTravel;
    if (travel?.manual && cave.state === "sleeping") {
      v[17] = BED_GAIT + SLEEP_POSES.indexOf(travel.roll < 1 ? travel.fromPose : travel.pose);
      v[22] = Math.floor((travel.mode === "lie" ? travel.phase : travel.roll) * 100);
    }
    // Not a visual number: the signature flags ride along as their own pose field (net.js `sg`).
    v.signature = signatureFlags(cave);
    v.jetFuel = cave.jetFuel;
    return v;
  };
  // A remote owns only this small visual state, never the crew's inventory, health, AI or NPC stream.
  const preparePresentation = (cave) => {
    Object.assign(cave, {
      weapon: { primaryOwned: true, secondaryOwned: true, equipped: false, primaryEquipped: false, aiming: false,
        ammo: AMMO_MAX, spareAmmo: [], reloadMagazine: 0, swapMagazine: 0, recoil: 0, reloadSpare: false, reloading: false, reloadHandoff: 0,
        reloadHandoffTime: 0, swapTime: 0, burstRemaining: 0, aimPitch: 0, aimYaw: 0, meleeHeld: false,
        meleeTime: 0, meleeHeldTime: 0, meleeReadyTime: 0, meleeCharge: 0, loadCast: false, loadHeld: 0, loadSlammed: false,
        meleeStrikeTime: MELEE_STRIKE, meleeStop: 1, meleeOffsetX: 0, meleeOffsetY: 0, meleeOffsetZ: 0,
        bashTime: 0, bashOffset: 0, axeIdle: 0, carry: "hidden" },
      health: { stunned: false }, camp: { seat: null, burning: false, rolling: false, panic: { active: false } },
      bedTravel: { mode: "" }, sleepWeapons: { visible: false }, state: "chilling", build: null,
      work: { phase: "" }, viewLift: 0, catchT: 0, pushT: 0, yawn: 0, cheer: 0, phase: 0,
      twirlUntil: 0, twirlHand: 0, meleeOut: false, chukAngle: CHUK_FOLD,
      // Its body as its own page poses it (remote-players.js): the gait and the peek's lean.
      gait: 0, gaitPhase: 0, gaitMix: 0, closeSide: 0, closeBack: false, shownLean: 0, armRZ: cave.parts.armR.rotation.z, armLZ: cave.parts.armL.rotation.z,
      axeRotation: math.quat.create(), gunHandRotation: math.quat.create(), gunSupportRotation: math.quat.create(),
      reachR: math.quat.create(), reachL: math.quat.create(), snackTurn: math.quat.create(), handTurnR: null, handTurnL: null,
      gunSightArmOffset: { x: 0, y: 0, z: 0 }, clubSlingProfile: clubSlingProfile(cave.parts.club.geometry),
      clubTorsoBounds: BL.scene.boundsOf(cave.parts.torso.geometry), magazineModels: [null, null], jet: null, jetpackOwned: false
    });
    const flash = cave.parts.gunFlash = createNode({ geometry: GUN_FLASH, position: { x: 0, y: GUN_MUZZLE_Y * cave.traits.height, z: 0.695 * cave.traits.height },
      scale: { x: cave.traits.height, y: cave.traits.height, z: cave.traits.height }, visible: false });
    addChild(cave.parts.gun, flash);
    for (const banana of cave.parts.gunBananas) banana.ammoPopAt = -Infinity;
  };
  const poseReload = (cave, chew, head = true) => {
    const parts = cave.parts;
    // Both local and remote poses receive the same two-banana cycle.
    if (shellRig(cave)) cave.glovePhase = (2 * chew) % 1;
    parts.armL.rotation.x = chew < 0.55 ? lerp(RELOAD_LOW, RELOAD_HIGH, chew / 0.55) : lerp(RELOAD_HIGH, RELOAD_LOW, (chew - 0.55) / 0.45);
    if (head) parts.head.rotation.x = Math.sin(chew * Math.PI) * 0.15;
    parts.snack.visible = chew < 0.6;
    parts.snack.scale.x = parts.snack.scale.y = parts.snack.scale.z = models.BANANA_AMMO_SCALE;
  };

  const create = (ctx) => {
    const { root, input, hud, game, world, bedrolls, viewYaw, buildSpots, walkIn, wanderSpot } = ctx;
    // A scene opts in (the hub does): roster NPCs then pass through peers and
    // players and skip incidental contact effects. A driven Ooga stays normal.
    const passiveNpcs = ctx.npcPassive === true;
    // A passive NPC follows predetermined waypoints only: its route walks
    // (`cave.walk.route`, clanking to chilling) and every work leg (outbound,
    // station, return) step
    // straight toward the next waypoint on the island's terrain alone
    // (`ctx.npcFixedTerrainAt`), without traffic, recovery searches, detours or
    // object checks: it passes through anything in its way. Only its meadow
    // legs (pile to a site's first route point and back to its loading slot)
    // consult a planner, the authored spokes and pile ring (`ctx.npcFixedPaths`);
    // cave legs walk the site's authored route points directly. Bed travel is a
    // beam; the short local slot walk and chill/roof wanders keep their own
    // movement. A scene without a terrain-only floor gets none of this.
    const fixedTerrainAt = ctx.npcFixedTerrainAt || null;
    const fixedPaths = passiveNpcs && fixedTerrainAt && ctx.npcFixedPaths || null;
    // A followed Ooga (`cave.follow`) walks where the island's world puts it, on terrain alone as a fixed leg does.
    const fixedTrip = (cave) => !!cave.follow && !!fixedTerrainAt || !!fixedPaths && !!cave.pathing && cave.nonInteractive && !cave.bedTravel.mode
      && (cave.walk ? !!cave.walk.route : cave.state === "working"
        && (cave.work.phase === "outbound" || cave.work.phase === "station" || cave.work.phase === "return"));
    const meadowLeg = (cave) => fixedTrip(cave) && !cave.walk
      && (cave.work.phase === "outbound" && cave.work.index === 0 || cave.work.phase === "return" && cave.work.index < 0);
    const pathsFor = (cave) => meadowLeg(cave) ? fixedPaths : fixedTrip(cave) ? null : ctx.npcPaths;
    let combatEnabled = ctx.combatEnabled === true;
    let weaponsEnabled = combatEnabled || ctx.weaponsEnabled === true;
    // Scenes can accept a harmless weapon interaction before a game enables damage.
    const weaponContactsEnabled = () => combatEnabled || weaponsEnabled && !!ctx.weaponInteraction;
    const weaponContactAllowed = hit => combatEnabled || weaponsEnabled && ctx.weaponInteraction?.(hit.owner, hit.node);
    // playerName creates one playable actor without roster scheduling, beds or a pile.
    // groundAt takes the caveman's current height: support is layered, so the answer depends on where he is.
    const groundAt = ctx.groundAt || (() => 0);
    const walkable = ctx.walkable || (() => true);
    const npcWalkable = ctx.npcWalkable || walkable;
    const pets = createPets(ctx, root, (c, ax, az, x, z, y, height, air) =>
      (air || shoulderClear(c, x, z)) && outsideClear(ax, az, x, z, y, height, c.bodyRadius, false, air));
    const attachPet = pets.attach, updatePet = pets.update;
    const inBananas = ctx.inBananas || (() => false);
    const npcDestinationBlocked = ctx.npcDestinationBlocked || inBananas;
    const flyable = ctx.flyable || walkable;
    const workSites = ctx.workSites?.length ? ctx.workSites : null;
    const workBodyTarget = workSites ? ctx.workTarget : null;
    const workCompanionTarget = ctx.workCompanionTarget;
    // A site is eligible when the worker is fresh in either of its repos, or when it is
    // the fallback (namesake) cave and the worker's fresh repo has no cave of
    // its own. An override or maintainer may visit every work cave.
    const siteRepos = new Set();
    if (workSites) for (const site of workSites) {
      siteRepos.add(site.repo);
      if (site.additionalRepo) siteRepos.add(site.additionalRepo);
    }
    const siteActive = (cave, site) => {
      if (contributors.debugRoster) return contributors.hasRecentActivity(cave.contributor, site.repo);
      if (cave.override === "working" || cave.traits.maintainer || !contributors.hasRecentActivity) return true;
      if (contributors.hasRecentActivity(cave.contributor, site.repo)
        || site.additionalRepo && contributors.hasRecentActivity(cave.contributor, site.additionalRepo)) return true;
      if (!site.fallback) return false;
      for (const repo of cave.contributor.activity.keys()) {
        if (!siteRepos.has(repo) && contributors.hasRecentActivity(cave.contributor, repo)) return true;
      }
      return false;
    };
    const cavemen = new Map();
    // crewList mirrors roster order; the Map is written only in create and cleared in dispose, so it stays valid.
    const crewList = [];
    const NPC_RECOVERY_SPOT = { x: 0, y: 0, z: 0 };
    if (!world.weapons) world.weapons = new Map();
    if (!world.health) world.health = new Map();
    const legacyMagazine = world.magazine || (world.magazine = { owned: false, count: 0, ammo: 0, carrier: null });
    let recipeTimer = 0;
    const claimLegacyMagazines = (weapon) => {
      const count = legacyMagazine.count === 2 ? 2 : 1;
      for (let i = 0; i < count && weapon.spareAmmo.length < 2; i++) weapon.spareAmmo.push(legacyMagazine.ammo);
      legacyMagazine.owned = false; legacyMagazine.count = legacyMagazine.ammo = 0; legacyMagazine.carrier = null;
    };
    // Separate bodies (the hub): driving an Ooga builds the visitor a body of its own with this same constructor, while
    // the roster NPC stays the same object on its own track. The body owns the page's persistent `world` weapons, health
    // and magazine (carried across scenes as before); roster NPCs keep their AI inventory in this crew's own maps, so
    // neither can spend or reset the other's.
    const separateBodies = ctx.separateBodies === true && !ctx.playerName;
    const npcWorld = separateBodies ? { weapons: new Map(), health: new Map() } : world;
    const buildCave = (contributor, i, body = false) => {
      const maps = body ? world : npcWorld;
      // An Ooga away as its scene opens has no model built for it: it keeps a hidden stand-in until `embody`.
      const standIn = !body && ctx.standIns === true && contributor.local !== true && contributors.stateFor(contributor) === "away";
      const cave = standIn ? models.standIn(contributors.traitsFor(contributor.name))
        : !body && ctx.characterModel ? ctx.characterModel(contributor.name) : models.caveman(contributors.traitsFor(contributor.name));
      cave.standIn = standIn;
      const h = cave.traits.height;
      // The model's own nodes, which a renewed build swaps (`renewBody`), apart from what the crew hangs on the root.
      cave.modelNodes = cave.root.children.slice();
      let health = maps.health.get(contributor.name);
      if (!health) { health = { value: HEALTH_MAX, delay: 0, stunned: false, recovering: false }; maps.health.set(contributor.name, health); }
      health.max = HEALTH_MAX;
      health.value = clamp(Number.isFinite(health.value) ? health.value : HEALTH_MAX, 0, HEALTH_MAX);
      health.delay = Math.max(0, Number.isFinite(health.delay) ? health.delay : 0);
      health.stunned = health.value <= 0 || health.stunned === true && health.value < HEALTH_MAX;
      health.recovering = health.stunned && health.value >= HEALTH_MAX;
      if (!combatEnabled) { health.value = HEALTH_MAX; health.delay = 0; health.stunned = health.recovering = false; }
      const stunBirds = createNode({ position: { x: 0, y: cave.headOffset + 0.42 * h, z: 0 }, visible: false, sightHidden: true });
      for (let bird = 0; bird < 3; bird++) {
        const angle = bird / 3 * Math.PI * 2;
        addChild(stunBirds, createNode({ geometry: STUN_BIRD, position: { x: Math.sin(angle) * 0.34 * h, y: 0, z: Math.cos(angle) * 0.34 * h }, scale: { x: h, y: h, z: h }, sightHidden: true }));
      }
      addChild(cave.root, stunBirds);
      cave.parts.gunFlash = createNode({
        geometry: GUN_FLASH, position: { x: 0, y: GUN_MUZZLE_Y * h, z: 0.695 * h },
        scale: { x: h, y: h, z: h }, visible: false
      });
      addChild(cave.parts.gun, cave.parts.gunFlash);
      cave.gunViewNodes = weaponViewNodes(cave);
      let weapon = maps.weapons.get(contributor.name);
      if (!weapon) { weapon = { equipped: false, ammo: AMMO_MAX }; maps.weapons.set(contributor.name, weapon); }
      if (weapon.primaryOwned === undefined) weapon.primaryOwned = true;
      if (weapon.secondaryOwned === undefined) weapon.secondaryOwned = true;
      weapon.ammo = Math.round(clamp(weapon.ammo, 0, AMMO_MAX));
      weapon.unlimited = weapon.unlimited === true;
      if (!weapon.spareAmmo) weapon.spareAmmo = [];
      if ((body || !separateBodies) && legacyMagazine.owned && legacyMagazine.carrier === contributor.name) {
        claimLegacyMagazines(weapon);
      }
      weapon.reloading = false; weapon.reloadTime = weapon.reloadStep = weapon.cooldown = weapon.recoil = weapon.aimPitch = 0;
      weapon.swapTime = 0; weapon.swapCommitted = false; weapon.swapMagazine = 0;
      weapon.reloadSpare = false; weapon.reloadMagazine = weapon.reloadNext = 0; weapon.reloadHandoff = weapon.reloadHandoffTime = 0;
      weapon.reloadHandoffFrame = weapon.reloadFire = weapon.reloadFireHeld = false;
      weapon.reloadFireRounds = BURST_ROUNDS;
      weapon.burstRemaining = weapon.burstTimer = 0;
      weapon.triggerHeld = weapon.triggerSingle = false;
      weapon.triggerHeldTime = 0;
      weapon.triggerQueued = 0;
      weapon.burstPlayerAim = false;
      weapon.burstWork = false;
      weapon.burstTarget = weapon.burstTarget || { x: 0, y: 0, z: 0 };
      weapon.shotsFired = weapon.shotsFired || 0;
      weapon.carry = "hidden";
      weapon.aiming = false;
      weapon.aimYaw = 0;
      weapon.primaryEquipped = false;
      weapon.selectedSlot = weapon.selectedSlot === 2 ? 2 : 1;
      weapon.meleeTime = 0;
      weapon.meleeHeld = false;
      weapon.meleeReadyTime = 0;
      weapon.meleeTarget = { node: null, owner: null, x: 0, y: 0, z: 0, distance: 0, type: "none" };
      weapon.meleeOffsetX = weapon.meleeOffsetY = weapon.meleeOffsetZ = 0;
      weapon.meleeHeldTime = weapon.meleeCharge = 0;
      weapon.meleeStrikeTime = MELEE_STRIKE;
      weapon.meleeHit = false;
      weapon.meleeStop = 1;
      weapon.meleePower = 1;
      weapon.meleeHitAt = -Infinity;
      weapon.bashTime = 0;
      weapon.bashOffset = 0;
      weapon.axeIdle = cave.traits.stoneAxe ? AXE_STICK_DELAY + AXE_STICK_BLEND : 0;
      weapon.stick = cave.traits.stoneAxe ? 1 : 0;
      Object.assign(cave, {
        weapon, primaryCombo: ctx.primaryCombo === true,
        tintTime: cave.tint ? tintWait() : 0, tintState: 0, tintHold: 0, signatureCount: 0, powered: false,
        chukAngle: CHUK_FOLD,
        meleeOut: false,
        meleeSwap: swapWait(false),
        twirlUntil: -Infinity,
        twirlHand: 0,
        twirlFlipAt: Infinity,
        health,
        stunBirds,
        stunGear: {
          selectedSlot: 1, drops: [
            { kind: "ammo", slot: 0, active: false, returning: false, node: null, model: null, owner: null, ammo: 0, label: "", unlimited: false, equipped: false, fuel: 0, sx: 0, sy: 0, sz: 0, returnTime: 0 },
            { kind: "magazine", slot: 1, active: false, returning: false, node: null, model: null, owner: null, ammo: 0, label: "", unlimited: false, equipped: false, fuel: 0, sx: 0, sy: 0, sz: 0, returnTime: 0 },
            { kind: "magazine", slot: 2, active: false, returning: false, node: null, model: null, owner: null, ammo: 0, label: "", unlimited: false, equipped: false, fuel: 0, sx: 0, sy: 0, sz: 0, returnTime: 0 }
          ]
        },
        axeRotation: math.quat.create(),
        gunHandRotation: math.quat.create(),
        gunSupportRotation: math.quat.create(),
        reachR: math.quat.create(), reachL: math.quat.create(), snackTurn: math.quat.create(), handTurnR: null, handTurnL: null,
        gunSightArmOffset: { x: 0, y: 0, z: 0 },
        gunSightCamera: null,
        gunSightMix: 0, gunSightStretch: false,
        magazineModels: [weapon.spareAmmo.length > 0 ? createMagazineModel() : null, weapon.spareAmmo.length > 1 ? createMagazineModel() : null],
        meleePoints: meleeExtremes(cave.parts.club.geometry),
        clubSlingProfile: clubSlingProfile(cave.parts.club.geometry),
        clubTorsoBounds: BL.scene.boundsOf(cave.parts.torso.geometry),
        work: { phase: "", site: 0, plannedSite: -1, targetReady: false, aimReady: false, aimSample: i, index: 0, place: -1, blocked: false, blockedTime: 0, gait: 0, timer: i * 0.137, emptyTime: 0, rest: 0, reloadSlot: false, reservedAt: Infinity, direct: false, position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 },
          sight: { x: 0, y: 0, z: 0 }, sightSite: -1, drawnTarget: null,
          aimSeed: math.fnv1a(contributor.name), aimAt: -1, loop: 0, offset: 0, direction: 1 },
        slot: null,
        pileApproach: false,
        index: i,
        animation: { due: true, dt: 0, pending: 0, at: 0, interval: 0, state: "", kind: "", bed: "", updates: 0 },
        bedroll: null,
        // Where the island's world puts it (island-world.js `follow`: x, z, heading, act, site) and the state it gives.
        follow: null, followAct: -1, followGait: 0, worldState: null,
        bedTravel: { mode: "", route: null, plan: null, index: 0, surface: 0, toBed: false, bed: null, manual: false, pose: "left", roll: 1, phase: 0, blocked: 0, retry: 0, fromX: 0, fromY: 0, fromZ: 0, fromYaw: 0, fromPose: "left", fromHeadYaw: 0, headYaw: 0, fromArmRX: 0, fromArmLX: 0, fromArmRZ: 0, fromArmLZ: 0, fromElbow: 0, armRX: 0, armLX: 0, armRZ: 0, armLZ: 0, elbow: 0, compression: SLEEP_COMPRESSION, fromCompression: SLEEP_COMPRESSION, restY: 0, restZ: 0, pitch: 0 },
        sleepHead: { x: 0, y: 0, z: 0 },
        sleepWeapons: createNode({ visible: false }),
        headLookRotation: math.quat.create(), headLookPosition: { x: 0, y: 0, z: 0 },
        restLookYaw: 0, restLookPitch: 0,
        sleepRotation: math.quat.create(), sleepFromRotation: math.quat.create(), sleepTargetRotation: math.quat.create(),
        // Knockout effects are not equipment: waking or resetting a pose must never show them.
        sleepParts: { armRX: cave.parts.armR.position.x, armLX: cave.parts.armL.position.x, headX: cave.parts.head.position.x, headY: cave.parts.head.position.y, headZ: cave.parts.head.position.z, equipment: cave.root.children.filter((node) => node !== stunBirds && !BODY_PARTS.some((key) => cave.parts[key] === node)) },
        phase: i * 1.37,
        idleSeed: math.fnv1a(contributor.name + "/fireside") / 4294967296, blinking: false,
        baseY: cave.root.position.y,
        restLower: 0,
        camp: { seat: null, burning: false, rolling: false, burnAge: 0, reactionDelay: 0, ignitions: 0, contactBurning: false, contactBounds: new Float64Array(6), panic: { active: false, threat: null, remembered: false, memory: new Float64Array(contributors.roster.length * 4), gorillaMemory: new Float64Array(contributors.roster.length * 4), speed: 0, heading: 0, turnAt: 0, phase: 0, escapeX: 0, escapeZ: 0, resumeSleep: false, resumeWalk: null, rand: math.mulberry32(math.fnv1a(contributor.name + "/panic")) }, rollTime: 0, soot: 0, fadeTime: 0, puff: 0, smokeTime: 0, cooldown: 0, spread: new Float32Array(BODY_PARTS.length), burnTime: new Float32Array(BODY_PARTS.length), scorch: new Float32Array(BODY_PARTS.length), rollScorch: new Float32Array(BODY_PARTS.length), x: 0, z: 0, floor: 0, heading: 0, rotation: math.quat.create(), base: math.quat.create(), turn: math.quat.create() },
        bodyHeight: PLAY_BODY.height, bodyRadius: PLAY_BODY.radius,
        visualHeight: bodyHeightOf(cave), visualRadius: bodyRadiusOf(cave),
        flightOffset: { x: 0, y: 0, z: 0 }, flightCeiling: Infinity,
        shoulder: { phase: 0, other: null, outside: null, outsideId: null, rear: false, prop: false, side: 1, dodge: 1, amount: 0, yaw: 0, targetYaw: 0, attempted: false, originX: 0, originZ: 0, forwardX: 0, forwardZ: 1, heading: 0, snapX: 0, snapZ: 0, motionX: 0, motionZ: 0, snapVX: 0, snapVZ: 0, propOffset: 0, obstacle: { node: null, minAlong: 0, maxAlong: 0, minAcross: 0, maxAcross: 0, minContactAcross: 0, maxContactAcross: 0 } },
        state: "away",
        humanControlled: false,
        contributor,
        // A guest's own likeness (contributors.js `addLocal`) is the visitor's avatar alone: it has no NPC track and is
        // in the world only while driven.
        avatar: contributor.local === true,
        zzzTimer: 0,
        build: null,
        walk: null,
        pathing: ctx.npcPaths ? ctx.npcPaths.createState() : null,
        traffic: { moving: false, waiting: false, yielding: false, leader: null, crossing: null, tx: 0, tz: 0, fx: 0, fz: 1, distance: 0, speed: 0 },
        progress: {
          x: NaN, z: NaN, stalled: 0, motionless: 0, retry: 0, replanned: false, navigationHop: false, escaped: false,
          backoff: 0, backX: 0, backZ: 0, detours: 0, replans: 0, resets: 0, roofTime: 0
        },
        roofEscape: { active: false, jumping: false, blocked: 0 },
        ladder: ctx.ladders ? {
          plane: null, cooldown: 0, across: 0, along: 0, descentHeld: false, mix: 0,
          flat: { width: 0, depth: 0, overlap: 0 }, vertical: { width: 0, height: 0, overlap: 0 }
        } : null,
        avoidance: {
          active: false, side: i & 1 ? 1 : -1, stalled: 0, best: Infinity, tx: NaN, tz: NaN, goalX: NaN, goalZ: NaN, pathIndex: -1, pathVersion: -1,
          detour: { site: -1, phase: 0, side: 1, entryX: 0, goalX: NaN, goalZ: NaN, x: 0, z: 0 },
          navigation: {
            mode: 0, x: 0, z: 0, count: 0, index: 0, searches: 0, expansions: 0,
            jumpCandidate: 0, jumps: 0, jumpX: 0, jumpZ: 0, clearance: 0, double: false, boosted: false, moving: false,
            costs: null, parents: null, heights: null, closed: null, path: null
          }
        },
        hop: 0,
        hopV: 0,
        jumps: 0,
        rocketJumpTime: 0, rocketJumpHeld: false, rocketPuff: 0,
        maskBreath: null, breathBatch: null,
        cheer: 0,
        catchT: 0,
        pushT: 0,
        yawn: 0,
        yawnAt: 12 + i * 4.3 + Math.random() * 20,
        leap: { vx: 0, vz: 0, land: 0, thrown: false, rageThrown: false },
        highlightTarget: 0,
        highlight: 0,
        nextBuildAt: 8 + i * 2.5 + Math.random() * 6,
        jet: null,
        jetpackOwned: false,
        jetpackGeometry: null,
        jetpackFlameGeometry: null,
        jetFuel: 1,
        jetRecovering: false,
        riding: { support: null, outside: null, x: 0, y: 0, z: 0, vy: 0, updated: false, continuous: false },
        grabbedBy: null,
        viewLift: 0,
        peek: 0,
        // The gait the crew last posed (`poseGait`) and a close walk's step sideways and back, for the room.
        gait: 0, gaitPhase: 0, gaitMix: 0, strideBend: cave.elbow?.rest, closeSide: 0, closeBack: false, armRZ: cave.parts.armR.rotation.z, armLZ: cave.parts.armL.rotation.z,
        act: { kind: "eat", until: 0, trips: 0, sayAt: 0, said: true, phase: 0, spot: { x: 0, z: 0, ry: NaN, sit: false } }
      });
      // Non-enumerable policy stays out of saved state. The driven Ooga (control()
      // marks it humanControlled before it becomes the player) and any
      // remote-controlled body keep normal interactions.
      // A separate player body (`cave.npc`) is never a passive NPC, from its first placement check on.
      interactionGetter(cave, "nonInteractive", () => passiveNpcs && !ctx.playerName && !cave.npc
        && !cave.humanControlled && !cave.remoteControlled);
      prepareJetpack(cave);
      cave.root.visible = false;
      addChild(root, cave.root);
      addChild(root, cave.sleepWeapons);
      // A pet a character builds (`parts.dog`) walks at its heel rather than riding on the body.
      cave.attachCompanion = attachPet;
      if (cave.parts.dog) attachPet(cave);
      registerHits(cave);
      return cave;
    };
    // Its body's parts as pick and hit targets.
    const registerHits = (cave) => {
      cave.hitNodes = [];
      const registerHead = (node, owner) => {
        if (node.geometry) { cave.hitNodes.push(node); input.add(node, owner); }
        for (const child of node.children) registerHead(child, owner);
      };
      for (const key of BODY_PARTS) {
        const owner = { kind: "caveman", cave, priority: 1, hitRegion: key === "head" ? "head" : "body" };
        // The visible helmet/mask can extend well beyond the underlying head.
        // Register its actual surfaces, sharing the head's damage region.
        if (key === "head") registerHead(cave.parts.head, owner);
        else { cave.hitNodes.push(cave.parts[key]); input.add(cave.parts[key], owner); }
      }
      if (cave.modelled) {
        const owner = { kind: "caveman", cave, priority: 1, hitRegion: "body" };
        for (const key of MODELLED_ARMS) { cave.hitNodes.push(cave.parts[key]); input.add(cave.parts[key], owner); }
      }
    };
    // A body whose character was published anew with parts the old build lacks (character-live.js `outdated`): the
    // model's own nodes swapped for a fresh build's under the same root, in the same frame, and everything the crew
    // measured or hung on them taken over, so the Ooga goes on with its routine, its seat, its weapon and its pet where
    // it was. What it wore comes off first and goes back on at its next equipment pass (equipment.js `clear`).
    const renewBody = (cave) => {
      clearGunBashThrust(cave);
      if (cave.legForm || cave.legDirection) BL.appleLegs.set(cave, false);
      BL.equipment?.clear(cave);
      // Return parked gear before the swap so the old weapons cannot come back when the Ooga stands.
      if (cave.restEquipment) cave.restEquipment.release(cave);
      const atBed = cave.parts.gun.parent === cave.sleepWeapons;
      if (atBed) takeBedWeapons(cave);
      // A place's weapon is put by for the swap too, and goes into the fresh build's hand after it.
      const placeClub = cave.placeClub;
      if (placeClub) setClub(cave, null);
      cave.clubHung = null;
      const fresh = !cave.npc && ctx.characterModel ? ctx.characterModel(cave.contributor.name) : models.caveman(contributors.traitsFor(cave.contributor.name));
      const old = cave.parts, root = cave.root, flash = old.gunFlash, lift = fresh.root.position.y - cave.template.root.position.y;
      for (const node of cave.hitNodes) input.remove(node);
      const oldPet = cave.pet;
      if (oldPet) { oldPet.stopControl?.(); removeChild(oldPet.node.parent, oldPet.node); cave.pet = null; }
      if (cave.jet && cave.jet.node === old.jetpack) cave.jet = null;
      removeChild(flash.parent, flash);
      // The club starts under the arm, outside modelNodes. Carrying the rifle moves it onto the root.
      if (old.club.parent === root) removeChild(root, old.club);
      for (const node of cave.modelNodes) removeChild(root, node);
      cave.modelNodes = fresh.root.children.slice();
      for (const node of cave.modelNodes) { removeChild(fresh.root, node); addChild(root, node); }
      for (const key of Object.keys(fresh)) if (key !== "root") Object.defineProperty(cave, key, Object.getOwnPropertyDescriptor(fresh, key));
      BL.characterWardrobe?.forget(cave); BL.characterLive?.forget(cave);
      const parts = cave.parts, h = cave.traits.height;
      parts.gunFlash = flash;
      addChild(parts.gun, flash);
      cave.gunViewNodes = weaponViewNodes(cave);
      cave.baseY += lift; root.position.y += lift;
      cave.armRZ = parts.armR.rotation.z; cave.armLZ = parts.armL.rotation.z;
      const stunBirds = cave.stunBirds;
      cave.sleepParts = { armRX: parts.armR.position.x, armLX: parts.armL.position.x, headX: parts.head.position.x, headY: parts.head.position.y, headZ: parts.head.position.z, equipment: root.children.filter((node) => node !== stunBirds && !BODY_PARTS.some((key) => parts[key] === node)) };
      cave.weapon.axeIdle = cave.traits.stoneAxe ? AXE_STICK_DELAY + AXE_STICK_BLEND : 0;
      cave.weapon.stick = cave.traits.stoneAxe ? 1 : 0;
      cave.slingRoll = undefined;
      prepareJetpack(cave);
      if (parts.dog) { attachPet(cave); pets.resume(cave.pet, oldPet); cave.pet.node.visible = root.visible; }
      refreshBody(cave);
      if (cave === player && longLegs && stretches(cave) && cave.state !== "sleeping" && !cave.camp.seat?.lying) BL.appleLegs.set(cave, true);
      registerHits(cave);
      if (placeClub) setClub(cave, placeClub);
      if (atBed && cave.bedroll) putBedWeapons(cave);
    };
    // Its own body for an Ooga that has stood in as the shared one, before anything shows or poses it. The scene's
    // registries hear of every body since the last time at once (`tellModels`): a refresh may bring back several.
    let modelsChanged = false;
    const embody = (cave) => {
      if (!cave.standIn) return;
      cave.standIn = false;
      renewBody(cave);
      cave.tintTime = cave.tint ? tintWait() : 0;
      cave.strideBend = cave.elbow?.rest;
      if (ctx.refreshMirrorObject) ctx.refreshMirrorObject(cave.root);
      modelsChanged = true;
    };
    const tellModels = () => {
      if (!modelsChanged) return;
      modelsChanged = false;
      if (ctx.onModelChange) ctx.onModelChange();
    };
    // The same over two frames, for an Ooga still hidden (island-world.js): its model is built in the first, and hung and
    // told of in the second, so neither lands in the frame that shows it.
    let rigged = null;
    const readyBody = (cave) => {
      if (rigged !== cave) { rigged = cave; models.templateFor(contributors.traitsFor(cave.contributor.name)); return; }
      rigged = null;
      embody(cave);
      tellModels();
    };
    const stopRoster = separateBodies && BL.equipment?.watchRoster?.();
    // Characters the page shows anew while the crew runs (character-live.js `subscribe`), whose bodies are renewed at
    // the top of the next update: the roster's and any separate body of the same character.
    const renewed = new Set();
    const stopRenewing = BL.characterLive ? BL.characterLive.subscribe((handle) => renewed.add(handle.toLowerCase())) : null;
    const renewNamed = () => {
      for (const name of renewed) {
        for (const cave of members) {
          // A stand-in has nothing of the old build to renew.
          if (cave.standIn || cave.traits.name.toLowerCase() !== name) continue;
          const current = BL.characters.get(name);
          if ((current?.baked || null) === (cave.traits.baked || null) && !BL.characterLive.outdated(cave)) continue;
          if (BL.characterLoads.full()) return; // leave this and later names for the next frame
          BL.equipment?.clear(cave);
          BL.characterLive.refresh(cave, true);
          if (BL.characterLive.outdated(cave)) renewBody(cave);
          if (ctx.fx) BL.characterLive.sparkle(ctx.fx, cave);
        }
        renewed.delete(name);
      }
    };
    contributors.roster.forEach((contributor, i) => {
      if (ctx.playerName ? contributor.name !== ctx.playerName : !contributors.activeRoster.includes(contributor)) return;
      const cave = buildCave(contributor, i);
      cavemen.set(contributor.name, cave);
      crewList.push(cave);
    });
    // Everything the frame steps: the roster, then a driven separate body.
    const members = crewList.slice();
    const stateOf = (cave) => {
      // An avatar nobody drives is out of the world: no routine, seat, bed or work of its own.
      if (cave.avatar && cave !== player && !ctx.playerName) return "away";
      // The island's world (island-world.js) decides an NPC's state where it runs.
      if (cave.worldState && cave !== player) return cave.worldState;
      const activity = contributors.stateFor(cave.contributor);
      // A signed-in owner can arrive even after their activity expired; other away NPCs stay away.
      return activity === "away" && !ctx.playerName && !(cave.override && (cave === player || BL.net?.ownCharacter?.()?.handle === cave.traits.name))
        ? "away" : cave.override || activity;
    };
    const groundY = (cave) => {
      const p = cave.root.position;
      const feet = p.y - cave.baseY + cave.restLower;
      // A fixed meadow leg stands on terrain alone, so no per-frame grounding
      // can lift it onto an object it is passing through.
      if (fixedTrip(cave)) return cave.baseY + fixedTerrainAt(p.x, p.z, feet);
      return cave.baseY + groundAt(p.x, p.z, feet, feet, cave);
    };
    const grounded = (cave) => cave.bedTravel.mode === "rest" || cave.hop === 0 && cave.hopV <= 0 && Math.abs(cave.root.position.y + cave.restLower - groundY(cave)) < 1e-6;
    // Disposable packs use all remaining fuel, with neither a refill nor a launch recovery gate.
    const jetpackRefills = (cave) => !ctx.jetpackRefills || ctx.jetpackRefills(cave) !== false;
    const atPile = (cave) => cave.act.kind === "eat" || cave.act.kind === "rush";
    const sleepPriority = (a, b) => (b.contributor.lastContributionAt || b.contributor.lastCommitAt) -
      (a.contributor.lastContributionAt || a.contributor.lastCommitAt) || a.index - b.index;
    // Shared beds are reserved only for this nap. A home stays private while its owner is awake.
    const claimBedroll = (cave) => {
      // A returning owner has priority over the local visitor in the
      // designated lower bed. Wake through the ordinary gear/pose path.
      if (player && cave !== player && cave.homeBed?.personalBunk && cave.homeBed.sleeper === player) {
        const bed = cave.homeBed, at = bed.walkAt;
        for (let i = 0; i < 5; i++) {
          const along = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .55;
          const x = at.x + along * bed.sr, z = at.z + along * bed.cr;
          if (!walkable(x, z, x, z, bed.y, player.bodyHeight, player)) continue;
          if (wakePlayer()) setVec(player.root.position, x, bed.y + player.baseY, z);
          break;
        }
      }
      if (cave.homeBed?.personalBunk && cave.homeBed.sleeper?.restEquipment === SLEEPER_GEAR)
        wakeSleeper(cave.homeBed.sleeper);
      if (cave.homeBed && (!cave.homeBed.sleeper || cave.homeBed.sleeper === cave)) {
        releaseBedroll(cave);
        cave.bedroll = cave.homeBed;
        cave.bedroll.sleeper = cave;
        return true;
      }
      // A puppet can come back with a bed that changed hands while the host posed it.
      if (cave.bedroll?.privateRoom) releaseBedroll(cave);
      if (cave.bedroll && !cave.bedroll.outdoor) return true;
      if (ctx.bedRoute) {
        let available = 0;
        for (const bed of bedrolls) if (!bed.privateRoom && !bed.sleeper) available++;
        // Reserve vacancies for more recent sleepers even when their update
        // comes later in stable roster order. Never evict an occupied bed.
        if (available) for (const other of crewList) {
          if (other !== cave && other !== player && !other.homeBed && (!other.bedroll || other.bedroll.outdoor) && !other.camp.burning && !other.camp.panic.active
            && stateOf(other) === "sleeping" && sleepPriority(other, cave) < 0) available--;
        }
        if (available > 0) for (const bed of bedrolls) if (!bed.privateRoom && !bed.sleeper) {
          releaseBedroll(cave); cave.bedroll = bed; bed.sleeper = cave; return true;
        }
        if (cave.bedroll) return true;
        for (const bed of ctx.outdoorBedrolls || []) if (!bed.sleeper) { cave.bedroll = bed; bed.sleeper = cave; return true; }
        // The scene's next fixed anchor, found only when an overflow sleeper needs it.
        const bed = ctx.moreOutdoorBedrolls && ctx.moreOutdoorBedrolls();
        if (bed) { cave.bedroll = bed; bed.sleeper = cave; return true; }
        return false;
      }
      cave.bedroll = bedrolls.find((bed) => !bed.sleeper) || bedrolls[cave.index % bedrolls.length];
      if (!cave.bedroll.sleeper) cave.bedroll.sleeper = cave;
      return true;
    };
    const releaseBedroll = (cave) => {
      if (cave.bedroll?.interior?.sleepSeat) {
        clearLounge(cave.parts);
        cave.parts.legR.seatHeight = undefined;
      }
      if (cave.bedroll && cave.bedroll.sleeper === cave) {
        cave.bedroll.sleeper = null;
      }
      cave.bedroll = null;
    };
    // A visitor drives a separate body. Its roster Ooga keeps the assignment.
    const mayUseBed = (bed, cave) => !bed.privateRoom || bed.personalBunk && cave === player && bed.interior.canSleep(bed) ||
      (bed.hearth || bed.originalOwner || bed.directOwner) && bed === (cave.npc || cave).homeBed;
    // Install every room change before assigning any vacated beds. This
    // also handles two owners asleep in one another's rooms. A puppet's
    // host moves it. The present player's separate body never owns a home.
    const assignRooms = (sites, vacant) => {
      const homes = new Map(), displaced = [];
      for (const bed of bedrolls) {
        const site = sites.get(bed.room);
        const privateRoom = !!site || !!bed.originalOwner || !!bed.oldFixed || Array.isArray(vacant) && !vacant.includes(bed.roomKey);
        // Keep the two stock anchors private even when the ladder is
        // unfolded. Only the lower one is ever in the NPC home map.
        bed.interior = site?.group?.interiors;
        // Standalone art, the stock shell, and protected original designs
        // all keep the same lower mattress. Only its assigned owner may
        // manually use it; a guest cannot get a bed through decorative art.
        const directOwner = site?.owner && !bed.interior && !bed.bunk && !site.expiresAt ? site.owner : null;
        const directChanged = bed.directOwner !== directOwner;
        bed.directOwner = directOwner;
        // A single still owns its lower rest ID and walk-up interaction.
        const personalBunk = !!bed.interior && (!bed.bunk || bed.interior.bunk);
        if (!!bed.privateRoom !== privateRoom || !!bed.personalBunk !== personalBunk || directChanged) {
          bed.personalBunk = personalBunk;
          bed.privateRoom = privateRoom;
          if (bed.bunk) bed.node.visible = bed.bunk.visible = !privateRoom || personalBunk;
          else bed.standAt = privateRoom && !personalBunk && !directOwner ? null : bed.walkAt;
        }
        // A live claim wins over an original room in either floor order. The old bed stays private.
        if (site && !bed.bunk) homes.set(site.owner.toLowerCase(), bed);
        else if (bed.originalOwner) {
          const owner = BL.characters.ownerOf(bed.originalOwner);
          if (!homes.has(owner)) homes.set(owner, bed);
        }
      }
      for (const cave of crewList) {
        cave.homeBed = homes.get(BL.characters.ownerOf(cave.traits.name));
        if (cave.puppet || cave.follow || cave === player || cave.state !== "sleeping") continue;
        if (cave.homeBed ? cave.bedroll === cave.homeBed : !cave.bedroll?.privateRoom) continue;
        standFromBed(cave);
        releaseBedroll(cave);
        displaced.push(cave);
      }
      if (player?.bedTravel.manual && player.bedroll && !mayUseBed(player.bedroll, player)) {
        const bed = bedrolls.find(b => !b.privateRoom && !b.sleeper);
        if (!bed) wakePlayer();
        else {
          standFromBed(player);
          releaseBedroll(player);
          player.bedroll = player.bedTravel.bed = bed;
          bed.sleeper = player;
          player.bedTravel.manual = true;
          lieDown(player);
          player.bedTravel.phase = 1;
          runBed(player, 0);
        }
      }
      for (const cave of displaced) startSleep(cave, true);
    };
    const stateCounts = () => {
      const counts = { working: 0, chilling: 0, sleeping: 0, away: 0 };
      for (let i = 0; i < crewList.length; i++) counts[crewList[i].state]++;
      return counts;
    };
    const workingCavemen = () => [...cavemen.values()].filter((c) => c.state === "working" && !c.walk && !c.bedTravel.mode);
    const releaseBuild = (cave) => {
      if (!cave.build) return;
      if (!cave.build.built) buildSpots.push(cave.build.spot);
      cave.build = null;
    };
    // The slam's nod (`SLAM_NOD`) laid over whatever pitch the head has: the last one is taken off first, unless the
    // head has been posed afresh since it went on.
    const nodHead = (cave, nod) => {
      const head = cave.parts.head;
      if (cave.slamNod && head.rotation.x === cave.slamHeadX) head.rotation.x -= cave.slamNod;
      head.rotation.x += nod;
      cave.slamNod = nod; cave.slamHeadX = head.rotation.x;
    };
    // The head's nod: down through the slam's jump, up to the sky as a spell's charge builds.
    const headNod = (cave) => SLAM_NOD * (cave.slamTuck || 0) - CHARGE.look * (cave.spellLook || 0);
    const clearHeadLook = (cave) => {
      const head = cave.parts.head;
      if (head.quaternion !== cave.headLookRotation) return;
      head.quaternion = null;
      setVec(head.position, cave.headLookPosition.x, cave.headLookPosition.y, cave.headLookPosition.z);
    };
    const clearShoulder = (cave) => {
      const s = cave.shoulder;
      s.phase = s.yaw = s.targetYaw = 0;
      s.other = s.outside = s.outsideId = null;
      s.obstacle.node = null;
      s.rear = s.prop = false;
      s.motionX = s.motionZ = 0;
      s.attempted = false;
      for (let i = 0; i < cave.root.children.length; i++) cave.root.children[i].poseYaw = 0;
    };
    const takeBedWeapons = (cave) => {
      const rest = cave.sleepWeapons, parts = cave.parts;
      if (parts.gun.parent !== rest) return;
      removeChild(rest, parts.club); addChild(parts.armR, parts.club);
      removeChild(rest, parts.gun); addChild(cave.root, parts.gun);
      if (cave.jet && !builtInJetpack(cave) && cave.jet.node.parent === rest) {
        removeChild(rest, cave.jet.node);
        cave.jet = null;
      }
      parts.club.quaternion = null;
      setVec(parts.club.position, 0, -0.62 * cave.traits.height, 0.08 * cave.traits.height);
      setVec(parts.club.rotation, cave.clubRest.x, cave.clubRest.y || 0, cave.clubRest.z);
      rest.visible = false;
      if (ctx.refreshMirrorObject) ctx.refreshMirrorObject(cave.root);
    };
    const leanBedWeapon = (node, geometry, x, wall, rack) => {
      node.poseYaw = 0;
      setVec(node.position, 0, 0, 0);
      BL.scene.updateLocal(node);
      const verts = geometry.verts || BL.compactGeometry.storageOf(geometry).verts, m = node.local;
      let bottom = Infinity, rear = Infinity, contact = 0;
      for (let i = 0; i < verts.length; i += 3) {
        bottom = Math.min(bottom, m[1] * verts[i] + m[5] * verts[i + 1] + m[9] * verts[i + 2]);
        const z = m[2] * verts[i] + m[6] * verts[i + 1] + m[10] * verts[i + 2];
        if (z < rear) { rear = z; contact = i; }
      }
      if (rack) {
        // The carved wall steps in quarter-metre blocks. Find its face at
        // the tilted mesh's rearmost point once, when the gear is put down.
        const i = contact, c = Math.cos(rack.ry), s = Math.sin(rack.ry);
        const along = x + m[0] * verts[i] + m[4] * verts[i + 1] + m[8] * verts[i + 2];
        const y = rack.y - bottom + m[1] * verts[i] + m[5] * verts[i + 1] + m[9] * verts[i + 2];
        let lo = -.35, hi = .35;
        for (let j = 0; j < 10; j++) {
          const z = (lo + hi) / 2;
          if (ctx.rockAt(rack.x + s * along - c * z, y, rack.z + c * along + s * z)) lo = z;
          else hi = z;
        }
        wall = hi;
      }
      setVec(node.position, x, -bottom, wall - rear);
    };
    const BED_WEAPONS_X = [-0.48, 0.48];
    const putBedWeapons = (cave, bed = cave.bedroll) => {
      const rest = cave.sleepWeapons, parts = cave.parts;
      removeChild(parts.club.parent, parts.club); addChild(rest, parts.club);
      removeChild(parts.gun.parent, parts.gun); addChild(rest, parts.gun);
      // A top bunk's sleeper stands theirs on the floor too (`weaponsY`), just past the bunk's open side (`weaponsX`).
      const rack = bed.rack || bed.interior?.sleepSeat?.rack, anchor = rack || bed;
      setVec(rest.position, anchor.x, anchor.weaponsY ?? anchor.y ?? 0, anchor.z);
      setVec(rest.rotation, 0, anchor.node ? anchor.node.rotation.y : (anchor.ry || 0) - Math.PI / 2, 0);
      const lean = rack ? .29 : .18;
      rest.visible = cave.root.visible && !bed.outdoor;
      rest.matrixLiving = !!cave.root.matrixLiving;
      // The hearth bed has a solid headboard. Stow both weapons out
      // of sight, keeping their normal parents for the wake-up path.
      parts.club.visible = cave.weapon.primaryOwned && !bed.hearth;
      parts.gun.visible = cave.weapon.secondaryOwned && !bed.hearth;
      parts.club.quaternion = null;
      parts.gunFlash.visible = false;
      const parkJet = bed === cave.bedroll && !builtInJetpack(cave);
      if (parkJet && cave.jetpackOwned && !cave.jet && cave.jetpackGeometry) makeJetpack(cave, cave.jetpackGeometry, cave.jetpackFlameGeometry);
      if (parkJet && cave.jet) {
        if (cave.jet.node.parent) removeChild(cave.jet.node.parent, cave.jet.node);
        addChild(rest, cave.jet.node);
        cave.jet.node.quaternion = null;
        setVec(cave.jet.node.rotation, -lean, 0, 0);
        cave.jet.flame.visible = false;
      }
      // Both actual weapons stand on the floor and lean into the head wall.
      // Keeping them outside the body also excludes them from mattress fitting.
      const wall = bed.wall ?? (bed.sleep ? -bed.sleep.depth / 2 - bed.sleep.wallInset + 0.015 : -1.15);
      setVec(parts.club.rotation, -lean, 0, 0);
      math.quat.fromEuler(parts.gun.quaternion, -Math.PI / 2 - lean, 0, Math.PI / 2);
      const across = anchor.weaponsX || BED_WEAPONS_X;
      leanBedWeapon(parts.club, parts.club.geometry, across[0], wall, rack);
      leanBedWeapon(parts.gun, parts.gunBody.geometry, across[1], wall, rack);
      if (parkJet && cave.jet) leanBedWeapon(cave.jet.node, cave.jet.node.geometry, across[2] ?? 0, wall, rack);
      if (ctx.refreshMirrorObject) ctx.refreshMirrorObject(cave.root);
    };
    // Use the bed's floor and wall fit for the actual weapons. A parked pack
    // has no flight state, including when its owner has already taken it off.
    const leaveBeanbag = cave => {
      const rest = cave.sleepWeapons, p = cave.parts;
      takeBedWeapons(cave);
      if (rest.pack) { removeChild(rest, rest.pack); rest.pack = null; }
      rest.rack = null;
      if (cave.remoteSeated !== undefined) removeChild(root, rest);
      if (!p.shinR) poseSeatedLegs(p, "stand");
      clearLounge(p);
      cave.restEquipment = null;
    };
    const clearLounge = p => {
      p.armL.quaternion = p.armR.quaternion = null;
      p.head.poseOffset = p.legL.poseOffset = p.legR.poseOffset = null;
      p.legL.poseTip = p.legR.poseTip = 0;
      p.legL.poseYaw = p.legR.poseYaw = 0;
      p.head.poseTip = p.torso.poseTip = p.armL.poseTip = p.armR.poseTip = 0;
      p.torso.poseYaw = p.armL.poseYaw = p.armR.poseYaw = 0;
    };
    const BAG_GEAR = { beanbag: true, release: leaveBeanbag };
    const poseBeanbag = (cave, seat) => {
      // The wire carries floor-clamped feet, so remote sitters need the
      // same hip height as sitPlayer, independent of standing leg length.
      if (cave.remoteSeated) cave.root.position.y = seatHeight(cave, seat);
      const p = cave.parts;
      if (!cave.sleepWeapons.children) cave.sleepWeapons = createNode({ visible: false, sightHidden: true });
      const rest = cave.sleepWeapons;
      if (p.gun.parent !== rest || rest.rack !== seat.rack) {
        if (!rest.parent) addChild(root, rest);
        cave.restEquipment = BAG_GEAR;
        rest.rack = seat.rack;
        putBedWeapons(cave, seat);
      }
      if (!p.shinR) poseSeatedLegs(p, "ground");
      rest.visible = cave.root.visible;
      rest.matrixLiving = !!cave.root.matrixLiving;
      p.club.visible = cave.weapon.primaryOwned;
      p.gun.visible = cave.weapon.secondaryOwned;
      if (cave.jetpackOwned && !rest.pack && !builtInJetpack(cave)) {
        const h = cave.traits.height;
        rest.pack = createNode({ geometry: BL.hubModels.jetpack(), scale: { x: h, y: h, z: h } });
        addChild(rest, rest.pack);
        rest.pack.rotation.x = -.29;
        leanBedWeapon(rest.pack, rest.pack.geometry, seat.rack.weaponsX[2], 0, seat.rack);
      }
      if (rest.pack) rest.pack.visible = cave.jetpackOwned;
      lounge(cave, seat);
    };
    const resetPose = (cave) => {
      cave.root.position.y += cave.restLower; cave.restLower = 0;
      if (cave.ladder) { cave.ladder.plane = null; cave.ladder.mix = 0; cave.ladder.cooldown = 0; }
      cave.roofEscape.active = cave.roofEscape.jumping = false; cave.roofEscape.blocked = 0;
      clearMeleeThrust(cave);
      takeBedWeapons(cave);
      clearHeadLook(cave);
      clearShoulder(cave);
      Object.assign(cave.root.rotation, { x: 0, y: 0, z: 0 });
      cave.root.quaternion = null;
      Object.assign(cave.root.scale, { x: 1, y: 1, z: 1 });
      Object.assign(cave.parts.armR.rotation, { x: -0.2, y: 0, z: -0.12 });
      Object.assign(cave.parts.armL.rotation, { x: -0.2, y: 0, z: 0.12 });
      cave.parts.armL.quaternion = cave.parts.armR.quaternion = null;
      poseSeatedLegs(cave.parts, "stand");
      cave.parts.legR.rotation.z = cave.parts.legL.rotation.z = 0;
      cave.parts.head.rotation.x = 0;
      cave.parts.head.rotation.y = 0;
      cave.parts.head.position.x = cave.sleepParts.headX;
      cave.parts.head.position.y = cave.sleepParts.headY + cave.viewLift;
      cave.parts.head.position.z = cave.sleepParts.headZ;
      cave.parts.armR.position.x = cave.sleepParts.armRX;
      cave.parts.armL.position.x = cave.sleepParts.armLX;
      cave.parts.torso.scale.y = 1;
      cave.parts.club.visible = cave.weapon.primaryOwned;
      for (const node of cave.sleepParts.equipment) node.visible = true;
      if (builtInJetpack(cave)) cave.parts.jetpack.visible = !!cave.jet || cave.rocketJumpTime > 0;
      cave.parts.snack.visible = false;
      cave.parts.gun.visible = false;
      cave.yawn = 0;
    };
    // Keep local control separate from remote presence; the HUD applies the current account
    // to local drivers so sign-in and sign-out repaint every scene's green dot immediately.
    // One row per roster Ooga: a separate body speaks through its NPC's row, which shows its own track's state.
    const refreshRosterRow = (cave) => {
      if (cave.npc) cave = cave.npc;
      const local = cave.humanControlled || !!cave.localBody;
      hud.setRosterRow(cave.traits.name, cave.state, contributors.ageLabel(cave.contributor), local, !local && !!(cave.remoteControlled || cave.ghostTrack));
    };
    let player = null;
    const magazineCount = (cave = player) => cave ? cave.weapon.spareAmmo.length : 0;
    const magazineAmmo = (cave = player, index = 0) => cave ? cave.weapon.spareAmmo[index] || 0 : 0;
    const hasMagazine = (cave = player) => magazineCount(cave) > 0;
    const totalAmmo = (cave = player) => {
      if (!cave) return 0;
      let total = cave.weapon.ammo;
      for (let i = 0; i < cave.weapon.spareAmmo.length; i++) total += cave.weapon.spareAmmo[i];
      return total;
    };
    const nextReloadMagazine = (cave) => {
      const ammo = cave.weapon.spareAmmo;
      let selected = -1, rounds = -1;
      for (let i = 0; i < ammo.length; i++) if (ammo[i] < AMMO_MAX && ammo[i] > rounds) {
        selected = i;
        rounds = ammo[i];
      }
      return selected;
    };
    const reloadingSpare = (cave) => hasMagazine(cave) && cave.weapon.reloadSpare;
    const syncMagazineSlot = (holder, index) => poseMagazine(holder, index);
    const syncMagazineHolder = (holder) => {
      let changed = syncMagazineSlot(holder, 0);
      changed = syncMagazineSlot(holder, 1) || changed;
      if (changed && ctx.refreshMirrorObject) ctx.refreshMirrorObject(holder.root);
      return changed;
    };
    const syncMagazine = (holder = null) => {
      let changed = false;
      if (holder) changed = syncMagazineHolder(holder);
      else for (let caveIndex = 0; caveIndex < members.length; caveIndex++) {
        changed = syncMagazineHolder(members[caveIndex]) || changed;
      }
      if (changed && ctx.onModelChange) ctx.onModelChange();
    };
    const collectMagazine = (cave = player) => {
      if (!cave) return false;
      const w = cave.weapon;
      if (w.reloading || w.swapTime || w.reloadHandoff) return false;
      if (w.spareAmmo.length < 2) {
        const index = w.spareAmmo.length;
        if (!cave.magazineModels[index]) cave.magazineModels[index] = createMagazineModel();
        w.spareAmmo.push(AMMO_MAX);
      } else {
        let lowest = -1, ammo = w.ammo;
        for (let i = 0; i < w.spareAmmo.length; i++) if (w.spareAmmo[i] <= ammo) { lowest = i; ammo = w.spareAmmo[i]; }
        if (ammo >= AMMO_MAX) return false;
        if (lowest < 0) { stopBurst(cave); w.ammo = AMMO_MAX; }
        else w.spareAmmo[lowest] = AMMO_MAX;
      }
      syncMagazine(cave);
      return true;
    };
    const collectAmmo = (amount, cave = player) => {
      if (!cave) return 0;
      const w = cave.weapon;
      let remaining = Math.max(0, Math.floor(amount));
      const supplied = remaining;
      // Fill the AK first, then the fullest unfinished spare and the last spare.
      // The caller consumes the pickup even when all capacity is already full.
      for (let pass = 0; pass < 3 && remaining; pass++) {
        const selected = w.ammo < AMMO_MAX ? -1 : nextReloadMagazine(cave);
        const ammo = selected < 0 ? w.ammo : w.spareAmmo[selected];
        if (ammo >= AMMO_MAX) break;
        const rounds = Math.min(remaining, AMMO_MAX - ammo);
        if (selected < 0) w.ammo += rounds;
        else w.spareAmmo[selected] += rounds;
        remaining -= rounds;
      }
      syncMagazine(cave);
      return supplied - remaining;
    };
    // Ground magazines remain physical inventory until they are empty. A cave
    // with a free spare slot takes the magazine itself; a cave already carrying
    // two spares only draws the rounds its existing magazines can hold.
    const collectGroundMagazine = (amount, cave = player) => {
      const available = Math.max(0, Math.floor(amount));
      if (!cave) return available;
      const w = cave.weapon;
      if (w.reloading || w.swapTime || w.reloadHandoff) return available;
      if (w.spareAmmo.length < 2) {
        const index = w.spareAmmo.length;
        if (!cave.magazineModels[index]) cave.magazineModels[index] = createMagazineModel();
        w.spareAmmo.push(Math.min(AMMO_MAX, available));
        syncMagazine(cave);
        return Math.max(0, available - AMMO_MAX);
      }
      return available - collectAmmo(available, cave);
    };
    const removeMagazines = (cave = player) => {
      if (!cave) return 0;
      const count = magazineCount(cave);
      if (!count) return 0;
      stopReload(cave, true);
      cave.weapon.spareAmmo.length = 0;
      syncMagazine(cave);
      return count;
    };
    // World-space drive vector plus signed close-view intent. Reused every frame.
    const steer = { x: 0, z: 0, view: 0, forward: 0, strafe: 0, speed: 1, peek: 0 };
    // Bed routes are planned a slice at a time (`stepPlans`, PLAN_MS of each frame, one Ooga after another), so a poll
    // that wakes every sleeper at once never stalls a frame. A grounded Ooga waits where it stands until its route is
    // ready; it is planned from that same spot, so it is the route an unbroken plan would have made.
    const PLAN_MS = 4, planQueue = [];
    // The first waypoint of a route's tail that stays on the surface past every ramp, found once per route: a worker
    // walking out of bed hands over to ordinary work routing there. Never past the last leg, which ends any route.
    const surfaceTail = (route) => {
      if (route.surfaceStart !== undefined) return route.surfaceStart;
      let i = route.length - 1;
      while (i > 0 && route[i - 1].y >= -1e-7) i--;
      return i;
    };
    const finishBedRoute = (cave, route) => {
      const travel = cave.bedTravel;
      travel.plan = null;
      travel.route = route;
      travel.surface = route ? surfaceTail(route) : 0;
      travel.mode = route ? "walk" : "waiting";
      travel.retry = 1;
    };
    const stepPlans = () => {
      if (!planQueue.length) return;
      const until = performance.now() + PLAN_MS;
      while (planQueue.length && performance.now() < until) {
        const cave = planQueue[0], travel = cave.bedTravel, planning = travel.plan;
        // A trip changed or ended while it waited (it stood up, lay down, was taken over) drops its plan.
        if (!planning || travel.mode !== "waiting") { travel.plan = null; planQueue.shift(); continue; }
        const step = planning.next();
        if (step.done) { planQueue.shift(); finishBedRoute(cave, step.value); }
      }
    };
    // Feet below the home island's surface mean its headquarters only over the home island itself: a scene with
    // ground lower than that elsewhere (the Mempool island's chamber) says where through `ctx.underHome`.
    const underHome = (x, z) => !ctx.underHome || ctx.underHome(x, z);
    const startBedRoute = (cave, bed, toBed) => {
      const travel = cave.bedTravel;
      if (cave.nonInteractive && toBed) {
        // Status changes place passive NPCs at their reserved bed directly.
        // Keep the real rest pose and reservation, without a cross-island route.
        travel.plan = travel.route = null;
        travel.bed = bed; travel.toBed = true;
        cave.walk = null; cave.hop = cave.hopV = cave.jumps = 0;
        cave.act.kind = "bed";
        lieDown(cave); travel.phase = 1; runBed(cave, 0);
        return;
      }
      cave.avoidance.tx = NaN;
      if (!toBed && cave.state === "working") {
        const slot = closestSlot(cave);
        if (slot) cave.slot = slot;
      }
      const ground = groundY(cave), airborne = cave.hop > 0 || cave.hopV > 0 || cave.root.position.y - ground > 0.1;
      travel.plan = null;
      if (!airborne && ctx.bedPlan) {
        cave.root.position.y = ground;
        travel.plan = ctx.bedPlan(cave, bed, toBed);
        if (!planQueue.includes(cave)) planQueue.push(cave);
        travel.route = null;
        travel.index = travel.phase = travel.blocked = 0;
        travel.toBed = toBed;
        travel.bed = bed;
        travel.mode = "waiting";
        travel.retry = 1;
        cave.walk = null;
        cave.act.kind = toBed ? "bed" : "return";
        return;
      }
      travel.route = airborne ? null : ctx.bedRoute(cave, bed, toBed);
      travel.surface = travel.route ? surfaceTail(travel.route) : 0;
      if (airborne) cave.hop = Math.max(cave.hop, cave.root.position.y - ground);
      else cave.root.position.y = ground;
      travel.index = travel.phase = travel.blocked = 0;
      travel.toBed = toBed;
      travel.bed = bed;
      travel.mode = airborne ? "landing" : travel.route ? "walk" : "waiting";
      travel.retry = 1;
      cave.walk = null;
      cave.act.kind = toBed ? "bed" : "return";
    };
    const standFromBed = (cave) => {
      const travel = cave.bedTravel, lying = travel.mode === "rest" || travel.mode === "lie";
      if (lying) cave.root.position.y = cave.baseY + (cave.bedroll.y === undefined ? groundAt(cave.root.position.x, cave.root.position.z, Infinity, Infinity, cave) : cave.bedroll.y);
      resetPose(cave);
      if (lying) {
        cave.hop = cave.hopV = cave.jumps = 0;
        cave.leap.vx = cave.leap.vz = cave.leap.land = 0;
      }
      cave.cheer = cave.catchT = 0;
      travel.mode = "";
      travel.route = null;
      travel.plan = null;
      travel.manual = false;
    };
    // Fit a deep body (models.deepBody) to a static seat once, keeping the exit and the furniture in place: forward of
    // the seat's back, and on a cushion that lifts its eyes over the counter it faces (`counterHeight`, from the floor).
    const fitDeep = (cave, seat) => {
      const room = seat.sphereRoom, studio = seat.studioId !== undefined;
      const lounge = studio || seat.viewYaw !== undefined && seat.allowWeapons;
      const front = seat.frontClearance ?? (lounge ? (studio && seat.viewYaw !== undefined ? .32 : seat.viewYaw !== undefined ? .29 : .21)
        : room === "conference" ? .17 : room === "lecture" || room === "theater" || room === "planetarium" ? .18
        : seat.kind === "rail" || seat.kind === "booth" ? .19 : seat.kind === "spectator" && seat.place.top < .6 ? .14 : 0);
      const p = cave.root.position;
      p.x += front * Math.sin(seat.ry);
      p.z += front * Math.cos(seat.ry);
      const head = cave.template.parts.head, bounds = cave.gunHeadBounds;
      const eyes = head.position.y + bounds.center[1] * head.scale.y * Math.cos(.32) - bounds.max[2] * head.scale.z * Math.sin(.32);
      const top = seat.y + (seat.trimHeight || 0);
      const lift = seat.counterHeight ? seat.floor + seat.counterHeight + .29 - top - padHip(cave) - eyes : 0;
      if (lift <= 0) return;
      seatPad(cave, lift);
      p.y = top + lift + padHip(cave);
    };
    // Distances from the seat anchor to the forward edge of the cushion or its base.
    // A lounger supports the calves on its footrest. Moving stations own their placement.
    const fitLegs = (cave, seat) => {
      const room = seat.sphereRoom, p = cave.root.position;
      const edge = seat.seatFront ?? (room === "conference" ? .41 : room === "lecture" ? .34
        : room === "theater" ? .4 : room === "temple" ? .335 : room === "genesis" ? .22
        : room === "workout" && !seat.grip ? .21 : seat.kind === "bench" ? .31 : 0);
      const top = seat.y + (seat.trimHeight || 0);
      if (!cave.padLift && seat.trimHeight) p.y += seat.trimHeight;
      if (!edge) return;
      const sx = Math.sin(seat.ry), sz = Math.cos(seat.ry);
      const ahead = (p.x - seat.x) * sx + (p.z - seat.z) * sz;
      const shift = BL.bodyFrameV2.seatForward(cave, edge, p.y - top) - ahead;
      if (seat.forward !== undefined) seat.forward = Math.max(0, shift);
      if (shift > 0) { p.x += shift * sx; p.z += shift * sz; }
    };
    const clearSeat = cave => {
      const seat = cave.camp.seat;
      if (!seat) return;
      if (cave.restEquipment === BAG_GEAR) leaveBeanbag(cave);
      seatPad(cave, 0);
      if (seat.sitter === cave) seat.sitter = null;
      if (seat.poseLegs) seat.poseLegs(cave.parts, false);
      else if (cave.parts.shinR) poseSeatedLegs(cave.parts, "stand");
      if (seat.forward !== undefined) seat.forward = 0;
      cave.parts.legR.seatHeight = undefined;
      cave.camp.seat = null;
      if (seat.lying && cave.humanControlled && longLegs && stretches(cave)) BL.appleLegs.set(cave, true);
    };
    const startSleep = (cave, settle = false) => {
      // A passive NPC beams into bed: no walk from the pile, no seat kept.
      settle = settle || cave.nonInteractive;
      if (cave.nonInteractive) {
        clearSeat(cave);
        cave.hop = cave.hopV = cave.jumps = 0;
        cave.leap.vx = cave.leap.vz = cave.leap.land = 0;
      }
      const r = cave.root, visible = r.visible;
      if (cave === player) release();
      standFromBed(cave);
      releaseBuild(cave);
      removeJetpack(cave);
      stopReload(cave);
      cave.work.phase = "";
      cave.work.plannedSite = -1; cave.work.targetReady = cave.work.aimReady = false;
      cave.state = "sleeping";
      cave.parts.head.geometry = cave.headOpen;
      r.visible = true;
      if (!visible && !settle) setVec(r.position, walkIn.x, cave.baseY + groundAt(walkIn.x, walkIn.z, Infinity, Infinity, cave), walkIn.z);
      if (claimBedroll(cave)) {
        if (settle) {
          // An existing sleeper is already in bed on entry. Reuse the final
          // lie-down pose without planning or animating a trip from the pile.
          cave.walk = null;
          cave.act.kind = "bed";
          cave.bedTravel.toBed = true;
          cave.bedTravel.bed = cave.bedroll;
          lieDown(cave);
          cave.bedTravel.phase = 1;
          runBed(cave, 0);
        } else startBedRoute(cave, cave.bedroll, true);
      }
      else {
        // A full HQ must not leave new sleepers at the model origin inside the pile.
        // Reuse the scene's collision- and occupancy-checked recovery spots; if all
        // are occupied, remain hidden and retry instead of stacking at a fallback.
        cave.walk = null;
        cave.act.kind = "bed";
        if (!visible || settle) {
          r.visible = !!ctx.npcRecoverySpot && ctx.npcRecoverySpot(cave, NPC_RECOVERY_SPOT);
          if (r.visible) setVec(r.position, NPC_RECOVERY_SPOT.x, cave.baseY + NPC_RECOVERY_SPOT.y, NPC_RECOVERY_SPOT.z);
          cave.hop = cave.hopV = 0;
        }
        cave.bedTravel.mode = "waiting"; cave.bedTravel.toBed = true; cave.bedTravel.retry = 1;
      }
      refreshRosterRow(cave);
    };
    const applyState = (cave, state, settle = false) => {
      if (state !== "away") embody(cave);
      if (cave.grabbedBy) {
        if (cave.state === state) return;
        if (ctx.releaseGrabbed) ctx.releaseGrabbed(cave);
      }
      if (cave.camp.burning || cave.camp.panic.active) return;
      // A passive NPC's status change beams it straight to its destination: the
      // pile's loading fan, a chill spot or its bed. The one walk is clanking to
      // chilling, which returns along its route via the pile (startChillReturn).
      const beam = cave.nonInteractive;
      const wasAwake = cave.state === "working" || cave.state === "chilling";
      if (cave.state === state) {
        // Same-state call still re-seats a moved eater; it must interrupt nothing else.
        if (state === "working") walkToSlot(cave);
        return;
      }
      if ((ctx.bedRoute || beam) && state === "sleeping") { startSleep(cave, beam || settle && cave.state === "away"); return; }
      if (!beam && ctx.bedRoute && cave.state === "sleeping" && (state === "working" || state === "chilling")) { beginWalk(cave, state); return; }
      // Clanking to chilling is a walk, not a beam: back along the route to the
      // pile, then to the chill spot (falls back to the beam with no chill spot).
      if (beam && fixedPaths && cave.pathing && state === "chilling" && cave.state === "working" && cave.root.visible
        && !cave.root.quaternion && !cave.camp.seat && startChillReturn(cave)) { refreshRosterRow(cave); return; }
      if (cave === player) release();
      if (ctx.bedRoute || cave.bedTravel.mode) { standFromBed(cave); cave.bedTravel.bed = null; }
      cave.state = state;
      cave.walk = null;
      cave.pileApproach = false;
      if (cave.pathing) { cave.pathing.tx = NaN; cave.pathing.index = cave.pathing.count; }
      stopReload(cave);
      cave.work.phase = "";
      cave.work.plannedSite = -1; cave.work.targetReady = cave.work.aimReady = false;
      cave.parts.head.geometry = state === "sleeping" ? cave.headClosed : cave.headOpen;
      resetPose(cave);
      if (beam) {
        clearSeat(cave);
        cave.hop = cave.hopV = cave.jumps = 0;
        cave.leap.vx = cave.leap.vz = cave.leap.land = 0;
        cave.bedTravel.plan = cave.bedTravel.route = null;
        cave.bedTravel.mode = "";
      }
      releaseBuild(cave);
      if (state === "sleeping") claimBedroll(cave);
      else releaseBedroll(cave);
      const r = cave.root;
      if (state === "working" || state === "chilling") {
        r.visible = true;
        if ((beam || !wasAwake) && state === "working") {
          if ((beam || settle) && ctx.initialWorkSpot) {
            // A crowded loading fan is a destination, not safe initial support on another Ooga's head.
            if (!ctx.initialWorkSpot(cave, NPC_RECOVERY_SPOT)) {
              // With no clear arrival left, the next refresh retries from away instead of stacking bodies.
              cave.state = "away"; r.visible = false;
              refreshRosterRow(cave);
              return;
            }
            setVec(r.position, NPC_RECOVERY_SPOT.x, cave.baseY + NPC_RECOVERY_SPOT.y, NPC_RECOVERY_SPOT.z);
            r.rotation.y = Math.atan2(-NPC_RECOVERY_SPOT.x, -NPC_RECOVERY_SPOT.z);
          } else standAtSlot(cave);
        } else r.position.y = groundY(cave) + cave.hop;
        if (state === "working") startMeal(cave);
        else if (wanderSpot) {
          if ((beam || settle) && wanderSpot(cave.act.spot, cave, true) !== false) {
            const spot = cave.act.spot;
            setVec(r.position, spot.x, cave.baseY + groundAt(spot.x, spot.z, Infinity, Infinity, cave), spot.z);
            if (!Number.isNaN(spot.ry)) r.rotation.y = spot.ry;
            cave.act.kind = "idle";
            cave.act.until = elapsed + chillPause(cave);
          } else if (beam) {
            // A status relocation never becomes a cross-island commute when
            // its destination is temporarily unavailable. Retry on refresh.
            cave.state = "away"; r.visible = false;
            refreshRosterRow(cave);
            return;
          } else startWander(cave);
        } else { cave.act.kind = "idle"; cave.act.until = elapsed + chillPause(cave); }
        // The beam glyphs present a passive relocation instead of the pop.
        if (!beam && !wasAwake) popNode(r);
      } else if (state === "sleeping") {
        r.visible = !cave.bedroll.hidden;
        Object.assign(r.position, { x: cave.bedroll.x, y: cave.bedroll.y === undefined ? 0.42 : cave.bedroll.y, z: cave.bedroll.z });
        Object.assign(r.rotation, { x: cave.bedroll.rx || 0, y: cave.bedroll.ry || 0, z: cave.bedroll.rz === undefined ? -Math.PI / 2 : cave.bedroll.rz });
        cave.parts.armR.rotation.x = -1.5;
        cave.parts.armL.rotation.x = -1.5;
        if (shellRig(cave)) restHands(cave.parts);
        putBedWeapons(cave);
        if (r.visible) popNode(r);
      } else {
        r.visible = false;
      }
      refreshRosterRow(cave);
    };
    const beginWalk = (cave, state = "working") => {
      if (cave.nonInteractive) { applyState(cave, state, true); return; }
      if (cave === player && cave.bedTravel.manual && cave.state === "sleeping") { wakePlayer(); return; }
      if (cave.state === "away") { applyState(cave, state, true); return; }
      if (ctx.bedRoute && cave.state === "sleeping") {
        // An overflow sleeper may have neither a bed nor a visible waiting spot.
        // Settle a newly active Ooga normally instead of routing from an absent bed.
        if (!cave.bedroll) {
          standFromBed(cave); releaseBedroll(cave);
          cave.state = "away"; applyState(cave, state, true); return;
        }
        const bed = cave.bedroll, lying = cave.bedTravel.mode === "rest" || cave.bedTravel.mode === "lie";
        standFromBed(cave);
        // The lying pose is centered over the mattress. Start the return at its
        // authored floor-side approach, clear of the next sleeper and the bed's collision shell.
        // An Ooga still on its way to bed turns back from where it stands.
        if (lying) { const at = bed.walkAt || bed; setVec(cave.root.position, at.x, cave.baseY + at.y, at.z); }
        releaseBedroll(cave);
        cave.state = state;
        cave.parts.head.geometry = cave.headOpen;
        startBedRoute(cave, bed, false);
        refreshRosterRow(cave);
        return;
      }
      const from = cave.state === "sleeping" ? cave.bedroll.wakeAt || cave.bedroll : walkIn;
      const fresh = cave.state !== "sleeping";
      if (cave.bedTravel.mode) standFromBed(cave);
      cave.state = state;
      cave.work.phase = "";
      cave.work.plannedSite = -1; cave.work.targetReady = cave.work.aimReady = false;
      releaseBedroll(cave);
      cave.parts.head.geometry = cave.headOpen;
      cave.walk = { tx: cave.slot.x, tz: cave.slot.z, speed: 2, phase: 0, heading: Math.atan2(cave.slot.x - from.x, cave.slot.z - from.z), to: "slot" };
      cave.avoidance.tx = NaN;
      resetPose(cave);
      releaseBuild(cave);
      cave.act.kind = "eat";
      const r = cave.root;
      r.visible = true;
      Object.assign(r.position, { x: from.x, y: cave.baseY + groundAt(from.x, from.z, Infinity, Infinity, cave), z: from.z });
      r.rotation.y = cave.walk.heading;
      if (state === "working") { walkToSlot(cave, true); cave.walk.speed = 2; }
      else if (wanderSpot) startWander(cave);
      else { cave.walk = null; startMeal(cave); }
      if (fresh) popNode(r);
      refreshRosterRow(cave);
    };
    // FAN_CENTER faces away from viewYaw so eaters gather on the far side of the view.
    const FAN_CENTER = Math.atan2(Math.cos(viewYaw), Math.sin(viewYaw)) + Math.PI;
    const wantedFanRadius = ctx.reloadSlotRadius || (() => Math.max(ctx.pile.footprintEdge, ctx.pile.pileEdge()) + FAN_STANDOFF);
    let fanRadius = ctx.playerName ? 0 : wantedFanRadius();
    const fanSlots = [];
    const assignFanSlots = (entries, isWorking) => {
      const farSide = FAN_CENTER;
      const eaters = entries.filter(isWorking);
      fanSlots.length = 0;
      const count = Math.min(FAN_SLOT_MAX, Math.max(eaters.length, Math.floor(FAN_SPREAD * fanRadius / FAN_ARC) + 1));
      // Growing circumference adds spare slots without widening neighbour spacing or filling the near side.
      const angleStep = Math.min(FAN_ARC / fanRadius, 1.1, FAN_SPREAD / Math.max(1, count - 1));
      for (let i = 0; i < count; i++) {
        const angle = farSide + (i - (count - 1) / 2) * angleStep;
        fanSlots.push({ x: Math.cos(angle) * fanRadius, z: Math.sin(angle) * fanRadius });
      }
      // Spread eaters across the full fan so nobody stands between the camera and the pile.
      eaters.forEach((cave, i) => {
        cave.slot = fanSlots[eaters.length > 1 ? Math.round(i * (count - 1) / (eaters.length - 1)) : Math.floor(count / 2)];
      });
    };
    // Whether a passive NPC is only passing through (on a work trip or a walk), not standing anywhere.
    const passing = (other) => other !== player && other.nonInteractive && (other.walk || other.work.phase === "outbound" || other.work.phase === "return");
    const slotAvailable = (cave, slot) => {
      const floor = groundAt(slot.x, slot.z, 0, 0, cave);
      if (ctx.npcLandingAllowed && !ctx.npcLandingAllowed(slot.x, floor, slot.z, cave.bodyHeight)) return false;
      // A returning worker's reserved slot is kept through others passing over it (passive work trips pass through each
      // other) and against later reservations; re-checked every frame, either swung walkers between slots mid-leg.
      const held = cave.work.reloadSlot && cave.slot === slot && cave.state === "working" && cave.work.phase === "return";
      for (let index = 0; index < crewList.length; index++) {
        const other = crewList[index];
        if (other === cave || !other.root.visible) continue;
        const p = other.root.position, feet = p.y - other.baseY, gap = Math.max(SHOULDER_GAP, cave.bodyRadius + other.bodyRadius);
        if (feet < floor + cave.bodyHeight && feet + other.bodyHeight > floor && Math.hypot(p.x - slot.x, p.z - slot.z) < gap
          && !(held && passing(other))) return false;
        // Reserve approaching eaters' destinations as well as their bodies; a player can still take the place first.
        if (other !== player && other.walk?.to === "slot" && Math.hypot(other.walk.tx - slot.x, other.walk.tz - slot.z) < gap) return false;
        if (other !== player && other.state === "working" && other.work.phase === "return" && other.work.reloadSlot
          && other.slot && Math.hypot(other.slot.x - slot.x, other.slot.z - slot.z) < gap
          && !(held && (cave.work.reservedAt < other.work.reservedAt || cave.work.reservedAt === other.work.reservedAt && cave.index < other.index))) return false;
      }
      return true;
    };
    const closestSlot = (cave, direct = false) => {
      let closest = null, distance = Infinity;
      const p = cave.root.position;
      for (const slot of fanSlots) {
        const d = Math.hypot(slot.x - p.x, slot.z - p.z);
        if (d < distance && slotAvailable(cave, slot) && (!direct || npcWalkable(p.x, p.z, slot.x, slot.z, p.y - cave.baseY, cave.bodyHeight, cave))) { closest = slot; distance = d; }
      }
      return closest;
    };
    const approachPile = (cave) => {
      if (cave.pileApproach) return true;
      const p = cave.root.position;
      if (Math.hypot(p.x, p.z) > fanRadius + 2) return false;
      const slot = closestSlot(cave, true);
      if (!slot) return false;
      // Leave the ring for the nearest reachable vacancy, and keep that
      // reservation until arrival instead of chasing changing path hints.
      cave.slot = slot; cave.pileApproach = true;
      cave.avoidance.tx = NaN;
      return true;
    };
    const standAtSlot = (cave) => {
      setVec(cave.root.position, cave.slot.x, cave.baseY + groundAt(cave.slot.x, cave.slot.z, Infinity, Infinity, cave), cave.slot.z);
      cave.root.rotation.y = Math.atan2(-cave.slot.x, -cave.slot.z);
    };
    let elapsed = 0;
    const startMeal = (cave) => {
      cave.act.kind = cave.state === "working" ? "eat" : "idle";
      cave.act.until = elapsed + (cave.state === "working" ? EAT_MIN + Math.random() * EAT_SPREAD : chillPause(cave));
      cave.act.trips = 0;
      cave.parts.snack.visible = false;
    };
    const walkToSlot = (cave, force = false) => {
      if (cave.state !== "working" || cave.build) return;
      if (cave.bedTravel.mode) return;
      if (!force && !atPile(cave)) return;
      const slot = closestSlot(cave);
      if (slot) cave.slot = slot;
      cave.pileApproach = false;
      if (cave.walk) {
        cave.walk.tx = cave.slot.x;
        cave.walk.tz = cave.slot.z;
        cave.walk.to = "slot";
        if (force) cave.walk.speed = RUSH_SPEED;
        // A passive NPC's own one-leg walk (`runWalk`'s `local` route) ends at the new slot too; an authored route's
        // legs stay as authored.
        if (cave.walk.local && cave.walk.route) {
          const leg = cave.walk.route[0];
          leg.x = cave.slot.x; leg.z = cave.slot.z; cave.walk.leg = 0;
          if (cave.pathing) cave.pathing.tx = NaN;
        }
        return;
      }
      const { x, z } = cave.root.position;
      if (Math.hypot(cave.slot.x - x, cave.slot.z - z) < 0.15) return;
      cave.walk = { tx: cave.slot.x, tz: cave.slot.z, speed: force ? RUSH_SPEED : 1.6, phase: 0, heading: cave.root.rotation.y, to: "slot" };
      cave.avoidance.tx = NaN;
      cave.parts.snack.visible = false;
      cave.parts.head.rotation.x = 0;
      cave.parts.head.rotation.y = 0;
    };
    const updateFan = () => {
      const wanted = wantedFanRadius();
      if (Math.abs(wanted - fanRadius) < 0.08) return;
      fanRadius = wanted;
      const entries = [...cavemen.values()];
      assignFanSlots(entries, (cave) => cave.state === "working");
      for (const cave of entries) walkToSlot(cave);
    };
    const refreshStates = (settle = false) => {
      if (ctx.playerName) return;
      const entries = [...cavemen.values()];
      const next = new Map(entries.map((cave) => [cave, (cave.puppet || cave.follow) && cave !== player && !cave.remoteControlled ? cave.state : stateOf(cave)]));
      fanRadius = wantedFanRadius();
      assignFanSlots(entries, (cave) => next.get(cave) === "working");
      // Waking/away actors release beds first; sleepers then claim newest-first.
      entries.sort((a, b) => Number(next.get(a) === "sleeping") - Number(next.get(b) === "sleeping") ||
        (next.get(a) === "sleeping" ? sleepPriority(a, b) : a.index - b.index));
      for (const cave of entries) {
        // The room host owns a puppet's activity as well as its pose. A local
        // poll may have older timestamps: do not start a second transition
        // (or settle it elsewhere) before the next host frame corrects it.
        // Taking local/remote control still wins before sync releases the puppet.
        // A followed Ooga's activity is the island's world's, set with its pose (island-world.js).
        if ((cave.puppet || cave.follow) && cave !== player && !cave.remoteControlled) { refreshRosterRow(cave); continue; }
        const target = next.get(cave);
        if (target === "away") { applyState(cave, target, settle); refreshRosterRow(cave); continue; }
        if (cave === player) {
          if (target !== "sleeping" && !cave.bedTravel.manual) cave.state = target;
          refreshRosterRow(cave);
          continue;
        }
        if (!settle && (target === "working" || target === "chilling") && cave.state !== "working" && cave.state !== "chilling") beginWalk(cave, target);
        else applyState(cave, target, settle);
        // State can stay unchanged for hours, but its last-seen label advances
        // every minute and accepted activity may move this row up the roster.
        refreshRosterRow(cave);
        if (cave.traits.stoneAxe) poseWeapon(cave);
      }
      tellModels();
    };
    // A page following the room's host takes its Oogas' status from the frames and leaves its own bed trip as it was.
    // Handed back awake, that trip would hold the Ooga in `runBed`, rifle hidden and club in hand. Still sleeping,
    // a local `rest` could leave it at the host's travelling position forever. Reapply the host's status once at
    // handoff, settling sleepers in this page's reserved bed just as at arrival; frames do not carry bed ownership.
    // Opt-in, in-memory evidence for intermittent handoffs; no frame-loop work or persistent logging.
    let sleepTracing = false;
    const sleepHistory = [];
    const sleepSnapshot = cave => {
      const r = cave.root, t = cave.bedTravel, b = cave.bedroll;
      return { name: cave.traits.name, state: cave.state, puppet: !!cave.puppet,
        position: { ...r.position }, rotation: { ...r.rotation }, quaternion: r.quaternion ? Array.from(r.quaternion) : null,
        bed: b ? { index: bedrolls?.indexOf(b) ?? -1, x: b.x, y: b.y, z: b.z, owner: b.sleeper?.traits.name || null } : null,
        travel: { mode: t.mode, index: t.index, toBed: t.toBed, blocked: t.blocked, retry: t.retry, manual: !!t.manual } };
    };
    const sleepDiagnostics = enabled => {
      if (typeof enabled === "boolean") { sleepTracing = enabled; if (!enabled) sleepHistory.length = 0; }
      return { enabled: sleepTracing, hostId: BL.net?.state.hostId || null, selfId: BL.net?.state.selfId || null,
        elapsed, history: sleepHistory.slice(), current: crewList.map(sleepSnapshot) };
    };
    const resumeFromHost = (cave, fromHost = null, reason = "handoff") => {
      if (cave === player || cave.remoteControlled) return;
      if (cave.state !== "sleeping" && ((cave.state !== "working" && cave.state !== "chilling") || !cave.bedTravel.mode)) return;
      const before = sleepTracing ? sleepSnapshot(cave) : null;
      const state = cave.state;
      cave.state = "away"; applyState(cave, state, true);
      if (before) {
        if (sleepHistory.length === 64) sleepHistory.shift();
        sleepHistory.push({ elapsed, reason, fromHost, hostId: BL.net?.state.hostId || null, before, after: sleepSnapshot(cave) });
      }
    };
    const rush = () => {
      if (!wanderSpot) return;
      for (let caveIndex = 0; caveIndex < crewList.length; caveIndex++) {
        const cave = crewList[caveIndex];
        if (workSites) continue;
        if (cave.state !== "working" || cave.build || cave === player) continue;
        cave.act.kind = "rush";
        cave.act.until = elapsed + EAT_MIN + Math.random() * EAT_SPREAD;
        cave.act.trips = 0;
        walkToSlot(cave, true);
        if (!cave.walk) cave.act.kind = "eat";
      }
    };
    const startWander = (cave) => {
      const spot = cave.act.spot;
      if (wanderSpot(spot, cave) === false) {
        cave.walk = null;
        cave.act.kind = "idle";
        cave.act.until = elapsed + chillPause(cave);
        return;
      }
      cave.act.kind = "wander";
      standPose(cave);
      cave.act.trips++;
      cave.walk = { tx: spot.x, tz: spot.z, speed: WANDER_SPEED + Math.random() * 0.5, phase: 0, heading: cave.root.rotation.y, to: "spot" };
      cave.avoidance.tx = NaN;
      cave.parts.snack.visible = false;
      cave.parts.head.rotation.x = 0;
      cave.parts.head.rotation.y = 0;
    };
    const arriveAtSpot = (cave) => {
      const a = cave.act;
      if (!Number.isNaN(a.spot.ry)) cave.root.rotation.y = a.spot.ry;
      a.kind = "idle";
      a.until = elapsed + (cave.state === "chilling" ? chillPause(cave) : IDLE_MIN + Math.random() * IDLE_SPREAD);
      a.sayAt = elapsed + 0.8 + Math.random() * 2;
      a.said = false;
    };
    const meleePreviousWorld = math.mat4.create(), meleeCurrentWorld = math.mat4.create(), meleeProbeWorld = math.mat4.create(), meleeContactInverse = math.mat4.create();
    const meleeContact = { node: null, owner: null, x: 0, y: 0, z: 0, distance: 0, type: "none" };
    const weaponHit = { node: null, owner: null, x: 0, y: 0, z: 0, distance: 0, type: "none" };
    const weaponCover = { node: null, owner: null, x: 0, y: 0, z: 0, distance: 0, type: "none" };
    const weaponStart = { x: 0, y: 0, z: 0 };
    const weaponOrigin = (out, cave = player, melee = false) => {
      if (melee) return playOrigin(out, cave);
      BL.scene.updateWorld(cave.root);
      const h = cave.traits.height;
      math.mat4.transformPoint(MUZZLE, cave.parts.gun.world, 0, GUN_MUZZLE_Y * h, GUN_MUZZLE_Z * h);
      return setVec(out, MUZZLE[0], MUZZLE[1], MUZZLE[2]);
    };
    // Only a scene-issued weapon (the Keep) can set a different reach.
    const meleeReach = (cave = player) => {
      if (!cave.placeClub) return PLAY_BODY.reach;
      const geometry = cave.placeClub.geometry;
      return Math.hypot(0.625, 0.15) + (geometry.reach || BL.scene.boundsOf(geometry).max[1]);
    };
    const findMeleeTarget = (cave) => {
      const hit = cave.weapon.meleeTarget;
      if (!weaponContactsEnabled() || !ctx.meleeTarget || !ctx.meleeTarget(hit, cave) || !weaponContactAllowed(hit)) hit.node = hit.owner = null;
    };
    const weaponContactClear = (from, hit, melee = false) => {
      if (melee && input.weaponTargets) {
        const dx = hit.x - from.x, dy = hit.y - from.y, dz = hit.z - from.z, distance = Math.hypot(dx, dy, dz);
        if (distance > meleeReach() + 0.1) return false;
        if (distance > 1e-6 && input.weaponTargets.ray(weaponCover, from.x, from.y, from.z, dx / distance, dy / distance, dz / distance, distance + 1e-5, player, combatEnabled ? null : ctx.weaponInteraction)) {
          if (weaponCover.owner !== hit.owner && (!hit.owner.cave || weaponCover.owner.cave !== hit.owner.cave)) return false;
          // A club can touch several faces of the same object at once. Test
          // cover up to its nearest face, not through the object's interior.
          hit = weaponCover;
        }
      }
      if (!ctx.fireReachable) return true;
      const dx = hit.x - from.x, dy = hit.y - from.y, dz = hit.z - from.z, distance = Math.hypot(dx, dy, dz);
      // The exact mesh query already identified this prop's first face. Ignore
      // only that prop during cover clearance: at a grazing angle its padded
      // collision shell can start much farther away than a fixed retreat.
      // Retain the small retreat for terrain touching the contacted surface.
      const k = distance > 0.035 ? 1 - 0.035 / distance : 0;
      return ctx.fireReachable(from.x, from.y, from.z, from.x + dx * k, from.y + dy * k, from.z + dz * k, hit.node, melee);
    };
    const meleePower = (cave = player, charge = 0) => (cave ? 0.25 + 0.75 * clamp((elapsed - cave.weapon.meleeHitAt - MELEE_RECHARGE_DELAY) / MELEE_RECHARGE_TIME, 0, 1) : 1) * (1 + charge);
    const spendMeleePower = (cave) => {
      const w = cave.weapon;
      w.meleePower = meleePower(cave, w.meleeCharge);
      w.meleeHitAt = elapsed;
    };
    const strikeMeleePower = (cave) => cave.weapon.meleePower * MELEE_HIT_POWER * (cave.traits.nunchaku ? NUNCHAKU_POWER : 1);
    const hitMeleeTarget = (cave, powerOverride = null) => {
      if (cave.nonInteractive) return false;
      const w = cave.weapon, hit = w.meleeTarget;
      if (!hit.node) return false;
      const dx = hit.x - weaponStart.x, dy = hit.y - weaponStart.y, dz = hit.z - weaponStart.z, distance = Math.hypot(dx, dy, dz);
      if (!weaponContactAllowed(hit) || !input.weaponTargets.valid(hit, cave) || !weaponContactClear(weaponStart, hit, true)) {
        hit.node = hit.owner = null;
        return false;
      }
      w.meleeHit = true;
      const inv = distance > 1e-6 ? 1 / distance : 0;
      // The reticle's in-range object owns this strike. A neighboring prop
      // may stop its visible arc, but cannot steal damage from that target.
      if (combatEnabled && hit.node.mirror && ctx.onProjectileMove) {
        ctx.onProjectileMove(hit.x - dx * inv * 0.02, hit.y - dy * inv * 0.02, hit.z - dz * inv * 0.02,
          hit.x + dx * inv * 0.02, hit.y + dy * inv * 0.02, hit.z + dz * inv * 0.02, 0);
      }
      const power = powerOverride === null ? strikeMeleePower(cave) : powerOverride;
      if (ctx.onWeaponHit) ctx.onWeaponHit(cave, hit.type, power);
      if (ctx.onWeaponImpact) ctx.onWeaponImpact(cave, hit, dx * inv, dy * inv, dz * inv, power);
      hit.node = hit.owner = null;
      return true;
    };
    const meleeSceneryBlocked = (cave, before, after) => {
      if (!ctx.fireReachable) return false;
      const verts = cave.parts.club.geometry.verts;
      // Interactive contacts use the full mesh. Six authored extremities also
      // stop the blade at solid scenery without making terrain pick targets.
      for (let point = 0; point < cave.meleePoints.length; point++) {
        const i = cave.meleePoints[point];
        const x = verts[i], y = verts[i + 1], z = verts[i + 2];
        const ax = before[0] * x + before[4] * y + before[8] * z + before[12];
        const ay = before[1] * x + before[5] * y + before[9] * z + before[13];
        const az = before[2] * x + before[6] * y + before[10] * z + before[14];
        const bx = after[0] * x + after[4] * y + after[8] * z + after[12];
        const by = after[1] * x + after[5] * y + after[9] * z + after[13];
        const bz = after[2] * x + after[6] * y + after[10] * z + after[14];
        if (!ctx.fireReachable(ax, ay, az, bx, by, bz, null, true)) return true;
      }
      return false;
    };
    // Three in-flight rounds per worker keep a synchronized cave volley from
    // recycling another worker's projectile. The visit's roster fixes the cap.
    const bulletPool = Array.from({ length: Math.max(32, workBodyTarget ? crewList.length * BURST_ROUNDS : 0) }, () => {
      const node = createNode({ geometry: models.bananaGeometry(), scale: { x: models.BANANA_AMMO_SCALE, y: models.BANANA_AMMO_SCALE, z: models.BANANA_AMMO_SCALE }, visible: false, matrixLiving: !!ctx.matrixLivingPile });
      addChild(root, node);
      return { node, serial: 0, life: 0, duration: .22, arc: 0, reach: 0, tomato: false, source: null, feedback: false, workShot: false, visual: false, site: -1, aimSample: 0, from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: 0 } };
    });
    let bulletIdx = 0, bulletSerial = 0, tomatoesThrown = 0, throwCooldown = 0, tomatoGeometry = null;
    const clearProjectiles = () => { for (const b of bulletPool) { b.life = 0; b.node.visible = false; b.source = null; } throwCooldown = 0; };
    // Throws share the capped projectile pool, collision callbacks and disposal with gun rounds.
    const throwTomato = () => {
      const cave = player; if (!(combatEnabled || weaponsEnabled && ctx.tomatoContact) || !cave || cave.grabbedBy || throwCooldown > 0 || cave.health.stunned || cave.state === "sleeping") return false;
      if (!tomatoGeometry) tomatoGeometry = models.merge(models.box({ w: .28, h: .24, d: .28, color: "#e34d32" }), models.box({ w: .13, h: .07, d: .13, color: "#578544", offset: { x: 0, y: .15, z: 0 } }));
      const b = bulletPool[bulletIdx++ % bulletPool.length], p = cave.root.position;
      playOrigin(b.from, cave);
      if (ctx.aimTarget) ctx.aimTarget(b.to); else setVec(b.to, p.x + Math.sin(cave.root.rotation.y) * 16, b.from.y, p.z + Math.cos(cave.root.rotation.y) * 16);
      const dx = b.to.x - b.from.x, dy = b.to.y - b.from.y, dz = b.to.z - b.from.z, k = Math.min(1, 22 / (Math.hypot(dx, dy, dz) || 1));
      setVec(b.to, b.from.x + dx * k, b.from.y + dy * k - 1.4, b.from.z + dz * k);
      if (ctx.clipProjectileTarget) ctx.clipProjectileTarget(b.from, b.to);
      b.node.geometry = tomatoGeometry; setVec(b.node.scale, 1, 1, 1); setVec(b.node.position, b.from.x, b.from.y, b.from.z);
      b.node.visible = true; b.duration = b.life = .8; b.arc = 1.8; b.tomato = true; b.source = cave; b.feedback = b.workShot = b.visual = false;
      throwCooldown = .45; tomatoesThrown++; ctx.onTomatoThrow?.(b.from); return true;
    };
    // HALLOWEEN: a `straight` round (the hunt's lasers) points along its line and never tumbles as a rock or banana does.
    const aimRound = (node, dx, dy, dz) => {
      if (node.geometry.straight) setVec(node.rotation, Math.atan2(-dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
      else setVec(node.rotation, 0, Math.atan2(dx, dz), 0.6);
    };
    // Doorway sweeps and ghost tracks show only the flight. The host records it for followers like any
    // other visual replay, with no hits, reach or reactions.
    const visibleWorkShot = (cave) => cave.ghostTrack || cave.work.phase === "shoot" && workSites?.[cave.work.site]?.aimLoops;
    const shotStart = { x: 0, y: 0, z: 0 };
    const fireBullet = (cave, spot) => {
      if (cave.nonInteractive) {
        if (!visibleWorkShot(cave)) return;
        BL.scene.updateWorld(cave.root);
        const h = cave.traits.height;
        math.mat4.transformPoint(MUZZLE, cave.parts.gun.world, 0, GUN_MUZZLE_Y * h, GUN_MUZZLE_Z * h);
        const ty = spot.y === undefined ? groundAt(spot.x, spot.z) + 0.75 : spot.y;
        showShot(cave, MUZZLE[0], MUZZLE[1], MUZZLE[2], spot.x, ty, spot.z);
        if (ctx.onShot) {
          const b = bulletPool[(bulletIdx - 1) % bulletPool.length];
          ctx.onShot(cave, b.from, b.to);
        }
        return;
      }
      const bullet = bulletPool[bulletIdx++ % bulletPool.length], node = bullet.node;
      bullet.serial = ++bulletSerial;
      node.geometry = models.bananaGeometry(); setVec(node.scale, models.BANANA_AMMO_SCALE, models.BANANA_AMMO_SCALE, models.BANANA_AMMO_SCALE);
      if (ctx.shotGeometry?.(cave)) { node.geometry = ctx.shotGeometry(cave); setVec(node.scale, 1, 1, 1); } // HALLOWEEN: the hunt's rocks
      bullet.duration = .22; bullet.arc = 0; bullet.tomato = false;
      const h = cave.traits.height;
      BL.scene.updateWorld(cave.root);
      math.mat4.transformPoint(MUZZLE, cave.parts.gun.world, 0, GUN_MUZZLE_Y * h, GUN_MUZZLE_Z * h);
      // Test aim, cover and competitive hits from the island shoulder. The
      // visible round and its replay still leave the fitted muzzle.
      const muzzle = setVec(bullet.from, MUZZLE[0], MUZZLE[1], MUZZLE[2]);
      const from = cave === player ? playOrigin(shotStart, cave) : muzzle;
      const to = setVec(bullet.to, spot.x, spot.y === undefined ? groundAt(spot.x, spot.z) + 0.75 : spot.y, spot.z);
      bullet.workShot = cave !== player && !!workBodyTarget && cave.weapon.burstWork;
      bullet.site = cave.work.site;
      bullet.aimSample = cave.work.aimSample;
      const shotClear = bullet.workShot && ctx.workShotClear || ctx.fireReachable;
      if (!bullet.workShot && ctx.continueShot) ctx.continueShot(from, to);
      let surfaceHit = false;
      if (cave === player && input.weaponTargets) {
        const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, distance = Math.hypot(dx, dy, dz);
        // Resolve a real surface before padding truncates the visible shot.
        // The aiming point may itself stop at padded scenery, so continue the
        // same ray through the normal firing range and check intervening cover.
        surfaceHit = distance > 1e-6 && input.weaponTargets.ray(weaponHit, from.x, from.y, from.z, dx / distance, dy / distance, dz / distance, Math.max(60, distance), cave)
          && !weaponHit.node.mirror && weaponContactClear(from, weaponHit);
        if (surfaceHit) setVec(to, weaponHit.x, weaponHit.y, weaponHit.z);
      }
      // A phase doorway consumes the round before scenery or workers behind it.
      if (ctx.clipProjectileTarget && ctx.clipProjectileTarget(from, to)) surfaceHit = false;
      bullet.reach = surfaceHit && (weaponHit.owner.kind === "clanker" || weaponHit.owner.kind === "halloween") ? SHOT_SURFACE_REACH : 0; // HALLOWEEN: halloween
      if (!surfaceHit && shotClear && !shotClear(from.x, from.y, from.z, to.x, to.y, to.z)) {
        bullet.workShot = false;
        let lo = 0, hi = 1;
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) * 0.5;
          if (shotClear(from.x, from.y, from.z, lerp(from.x, to.x, mid), lerp(from.y, to.y, mid), lerp(from.z, to.z, mid))) lo = mid;
          else hi = mid;
        }
        to.x = lerp(from.x, to.x, lo); to.y = lerp(from.y, to.y, lo); to.z = lerp(from.z, to.z, lo);
      }
      aimRound(node, to.x - muzzle.x, to.y - muzzle.y, to.z - muzzle.z);
      setVec(node.position, muzzle.x, muzzle.y, muzzle.z);
      node.visible = true;
      bullet.life = 0.22;
      bullet.source = cave; bullet.feedback = false; bullet.visual = false;
      // The room's NPC host records each shot for the pages following it (npc-sync.js).
      if (cave === player && ctx.onPlayerShot) ctx.onPlayerShot(cave, from, to);
      if (ctx.onShot) ctx.onShot(cave, muzzle, to);
      // Other players see the visitor's own shots fly (remote-players.js replays them with no hits).
      if (cave === player && BL.net) BL.net.sendShot(muzzle.x, muzzle.y, muzzle.z, to.x, to.y, to.z);
    };
    // A shot replayed from the NPC host: the same flight, with no hits, no mirror crossing and no gorilla
    // impact (the host's events carry those).
    const showShot = (cave, fx, fy, fz, tx, ty, tz) => {
      if (cave?.nonInteractive && !visibleWorkShot(cave)) return;
      const bullet = bulletPool[bulletIdx++ % bulletPool.length], node = bullet.node;
      node.geometry = models.bananaGeometry(); setVec(node.scale, models.BANANA_AMMO_SCALE, models.BANANA_AMMO_SCALE, models.BANANA_AMMO_SCALE);
      if (ctx.shotGeometry?.(cave)) { node.geometry = ctx.shotGeometry(cave); setVec(node.scale, 1, 1, 1); } // HALLOWEEN: the hunt's rocks
      // A ghost track's round flies in its ghost's colour (the scene's `shotLook`, npc-ghosts.js).
      if (cave?.ghostTrack && ctx.shotLook) node.geometry = ctx.shotLook(cave, node.geometry) || node.geometry;
      bullet.duration = .22; bullet.arc = 0; bullet.tomato = false;
      setVec(bullet.from, fx, fy, fz);
      setVec(bullet.to, tx, ty, tz);
      aimRound(node, tx - fx, ty - fy, tz - fz);
      setVec(node.position, fx, fy, fz);
      node.visible = true;
      bullet.life = 0.22;
      bullet.source = cave; bullet.feedback = true; bullet.workShot = false; bullet.visual = true;
    };
    const updateBullets = (dt) => {
      throwCooldown = Math.max(0, throwCooldown - dt);
      for (let i = 0; i < bulletPool.length; i++) {
        const bullet = bulletPool[i];
        if (bullet.life <= 0) continue;
        const remaining = bullet.life, step = Math.min(dt, remaining), p = bullet.node.position, x = p.x, y = p.y, z = p.z;
        bullet.life = Math.max(0, bullet.life - dt);
        const k = 1 - bullet.life / bullet.duration, from = bullet.from, to = bullet.to;
        if (bullet.visual) {
          setVec(p, lerp(from.x, to.x, k), lerp(from.y, to.y, k), lerp(from.z, to.z, k));
          if (!bullet.node.geometry.straight) bullet.node.rotation.x += dt * 24;
          if (!bullet.life) bullet.node.visible = bullet.visual = false;
          continue;
        }
        if (bullet.workShot) {
          // Each round follows its own body anchor as the gorilla runs. Later
          // shots may aim at a different limb without redirecting this one.
          // Interrupted/blocked rounds never count as body impacts.
          if (bullet.source.work.site !== bullet.site || !workBodyTarget(bullet.source, to, bullet.aimSample)) {
            bullet.life = 0; bullet.workShot = false;
          } else {
            const portion = step / remaining;
            const nx = lerp(x, to.x, portion), ny = lerp(y, to.y, portion), nz = lerp(z, to.z, portion);
            const shotClear = ctx.workShotClear || ctx.fireReachable;
            if (shotClear && !shotClear(x, y, z, nx, ny, nz)) { bullet.life = 0; bullet.workShot = false; }
            else setVec(p, nx, ny, nz);
          }
        } else setVec(p, lerp(from.x, to.x, k), lerp(from.y, to.y, k) + bullet.arc * 4 * k * (1 - k), lerp(from.z, to.z, k));
        if (bullet.tomato && ctx.tomatoContact?.(x, y, z, p)) bullet.life = 0;
        const absorbed = !bullet.source?.nonInteractive && ctx.absorbProjectile && ctx.absorbProjectile(x, y, z, p, step, bullet.source, bullet.workShot);
        if (absorbed) bullet.life = 0;
        let impacted = false, dx = 0, dy = 0, dz = 0, distance = 0;
        if (!bullet.source?.nonInteractive && weaponContactsEnabled() && !absorbed && !bullet.feedback && !bullet.workShot && !bullet.tomato && input.weaponTargets
          && (bullet.source === player || BL.net && BL.net.state.resolved && !BL.net.state.me)) {
          dx = p.x - x; dy = p.y - y; dz = p.z - z; distance = Math.hypot(dx, dy, dz);
          if (distance > 1e-6 && input.weaponTargets.ray(weaponHit, x, y, z, dx / distance, dy / distance, dz / distance, distance + (bullet.life ? 0 : bullet.reach) + 1e-5, bullet.source, combatEnabled ? null : ctx.weaponInteraction)) {
            setVec(weaponStart, x, y, z);
            if (weaponContactClear(weaponStart, weaponHit)) {
              bullet.feedback = true;
              if (!weaponHit.node.mirror) { setVec(p, weaponHit.x, weaponHit.y, weaponHit.z); bullet.life = 0; }
              impacted = true;
            }
          }
        }
        if (!bullet.source?.nonInteractive && ctx.onProjectileMove) ctx.onProjectileMove(x, y, z, p.x, p.y, p.z, step, bullet.source, bullet.workShot);
        // Emit the crossing while the struck glass still exists.
        if (impacted && !bullet.tomato) {
          const power = SHOT_POWER * (weaponHit.owner.hitRegion === "head" ? HEADSHOT_MULTIPLIER : 1);
          if (ctx.onWeaponHit) ctx.onWeaponHit(bullet.source, weaponHit.type, power);
          if (ctx.onWeaponImpact) ctx.onWeaponImpact(bullet.source, weaponHit, dx / distance, dy / distance, dz / distance, power, bullet);
        }
        if (!bullet.node.geometry.straight) bullet.node.rotation.x += dt * 24;
        if (!bullet.life) {
          if (bullet.tomato) ctx.onTomatoImpact?.(p);
          if (bullet.workShot && !bullet.source?.nonInteractive && ctx.workHit) ctx.workHit(bullet.source);
          bullet.workShot = false;
          bullet.node.visible = false;
        }
      }
    };
    const seatBlocksWeapons = cave => !!cave.camp.seat && !cave.camp.seat.allowWeapons;
    const stopReload = (cave = player, immediate = false) => {
      if (!cave) return;
      const w = cave.weapon;
      const ready = !immediate && hasMagazine(cave) && w.equipped && cave.root.visible && cave.state !== "sleeping"
        && !cave.bedTravel.mode && !cave.camp.burning && !cave.camp.rolling && !cave.camp.panic.active && !seatBlocksWeapons(cave);
      if (!ready) {
        w.reloadSpare = false;
        w.reloadHandoff = w.reloadHandoffTime = 0;
        w.reloadFire = w.reloadFireHeld = false;
        w.reloadFireRounds = BURST_ROUNDS;
      } else if (w.reloadHandoff > 0 || w.reloadSpare && !w.reloadHandoff) {
        // Reverse an interrupted handoff from its displayed point, rather
        // than restarting with the magazine suddenly back in the raised hand.
        w.reloadHandoffTime = w.reloadHandoff === 2 ? RELOAD_HANDOFF_TIME / 2 + Math.abs(Math.min(RELOAD_HANDOFF_TIME, w.reloadHandoffTime) - RELOAD_HANDOFF_TIME / 2)
          : w.reloadHandoff > 0 ? Math.max(0, RELOAD_HANDOFF_TIME - w.reloadHandoffTime) : RELOAD_HANDOFF_TIME;
        w.reloadHandoff = w.reloadHandoffTime > 0 ? -1 : 0;
      }
      w.reloading = false;
      w.reloadTime = w.reloadStep = 0;
      w.swapTime = 0;
      w.swapCommitted = false;
      cave.parts.snack.visible = false;
    };
    const handoffToSpare = (cave) => {
      const w = cave.weapon;
      const index = nextReloadMagazine(cave);
      if (index < 0) return;
      w.reloadHandoff = w.reloadSpare ? 2 : 1;
      w.reloadNext = index;
      if (!w.reloadSpare) w.reloadMagazine = index;
      w.reloadHandoffTime = RELOAD_FULL_HOLD + RELOAD_HANDOFF_TIME;
      w.reloadTime = w.reloadStep = 0;
      cave.parts.snack.visible = false;
    };
    const reloadRadius = ctx.reloadRadius || (() => Math.max(ctx.pile.footprintEdge, ctx.pile.pileEdge()) + FAN_STANDOFF + 0.55);
    const reloadHeight = ctx.reloadHeight || 0;
    const nearReload = (cave = player) => {
      if (ctx.reloadPolicy) return !!cave && ctx.reloadPolicy.near(cave);
      if (!cave || !cave.weapon.secondaryOwned || !cave.root.visible || cave.health.stunned || cave.state === "sleeping" || cave.camp.burning || cave.camp.rolling || cave.bedTravel.mode || seatBlocksWeapons(cave)) return false;
      // An Ooga the island's world reloads (island-world.js) stands where the world put it: the server's world sizes its
      // pile from its own reading, which this page's pile need not match, and from a fan that page thinks too far out
      // the reload never played.
      if (cave.follow && cave.followAct === FOLLOW_RELOAD) return true;
      const p = cave.root.position, feet = p.y - cave.baseY, reach = reloadRadius() + cave.bodyRadius;
      return p.x * p.x + p.z * p.z <= reach * reach && feet <= reloadHeight + 1.2 && feet + cave.bodyHeight >= reloadHeight - 0.2;
    };
    const reloadMissing = (cave) => AMMO_MAX * (1 + magazineCount(cave)) - totalAmmo(cave);
    const reloadBite = (cave) => {
      const index = nextReloadMagazine(cave);
      return Math.min(AMMO_PER_BANANA, cave.weapon.ammo < AMMO_MAX ? AMMO_MAX - cave.weapon.ammo : index >= 0 ? AMMO_MAX - cave.weapon.spareAmmo[index] : 0);
    };
    const canReload = (cave = player) => {
      if (!weaponsEnabled && cave === player) return false;
      if (!cave || cave.grabbedBy || cave !== player && cave.state !== "working" || cave.weapon.swapTime > 0 || cave.weapon.reloadHandoff < 0) return false;
      const missing = reloadMissing(cave);
      return missing > 0 && (ctx.reloadPolicy ? ctx.reloadPolicy.available(cave, reloadBite(cave)) : world.level >= reloadBite(cave) / AMMO_PER_BANANA) && nearReload(cave);
    };
    const startReload = (cave = player) => {
      if (!canReload(cave) || cave.weapon.reloadHandoff) return false;
      stopBurst(cave);
      if (ownCombo(cave)) selectWeapon(2, cave);
      cave.weapon.equipped = true;
      cave.weapon.primaryEquipped = false;
      cave.weapon.selectedSlot = 2;
      if (!cave.weapon.reloading) cave.weapon.reloadTime = cave.weapon.reloadStep = 0;
      cave.weapon.reloading = true;
      cave.weapon.recoil = 0;
      if (cave.weapon.ammo === AMMO_MAX && !cave.weapon.reloadSpare) {
        // The rifle needs no loading pose. Put it straight on the back and
        // raise the fullest incomplete spare, preserving the handoff only
        // for transitions between two physical spare magazines.
        const index = nextReloadMagazine(cave);
        cave.weapon.reloadSpare = true;
        cave.weapon.reloadMagazine = cave.weapon.reloadNext = index;
        cave.weapon.reloadHandoffFrame = false;
        cave.parts.snack.visible = false;
      }
      return true;
    };
    const toggleWeapon = (cave = player) => selectWeapon(cave && cave.weapon.equipped ? 1 : 2, cave);
    const selectWeapon = (slot, cave = player) => {
      if (!cave || cave.health.stunned || cave.state === "sleeping" || cave !== player && (cave.camp.burning || cave.camp.rolling) || seatBlocksWeapons(cave) || cave.bedTravel.mode) return false;
      if (slot === 1 && !cave.weapon.primaryOwned || slot === 2 && !cave.weapon.secondaryOwned) return false;
      stopBurst(cave); stopReload(cave, true);
      clearGunBashThrust(cave);
      clearPrimary(cave);
      cave.weapon.primaryEquipped = slot === 1;
      cave.weapon.equipped = slot === 2;
      if (slot) cave.weapon.selectedSlot = slot;
      cave.weapon.meleeTime = 0;
      cave.weapon.meleeReadyTime = 0;
      cave.weapon.meleeTarget.node = null;
      cave.weapon.meleeHeld = false;
      cave.weapon.meleeHeldTime = cave.weapon.meleeCharge = 0;
      cave.weapon.meleeStrikeTime = MELEE_STRIKE;
      cave.weapon.meleePower = 1;
      cave.weapon.bashTime = 0;
      cave.weapon.axeIdle = slot === 1 && cave.traits.stoneAxe ? AXE_STICK_DELAY + AXE_STICK_BLEND : 0;
      cave.weapon.stick = slot === 1 && cave.traits.stoneAxe ? 1 : 0;
      cave.parts.armR.rotation.y = cave.parts.armL.rotation.y = 0;
      poseWeapon(cave);
      return true;
    };
    const configureWeapon = (cave, slot = 0, ammo = null, unlimited = ammo === "unlimited") => {
      if (!cave) return false;
      if (slot === 1) cave.weapon.primaryOwned = true;
      if (slot === 2) cave.weapon.secondaryOwned = true;
      let changed = slot === 1 || slot === 2 ? selectWeapon(slot, cave) : false;
      const rounds = typeof ammo === "number" || typeof ammo === "string" && ammo.trim() ? Number(ammo) : NaN;
      if (ammo === "unlimited" || Number.isFinite(rounds)) {
        stopBurst(cave); stopReload(cave, true);
        cave.weapon.unlimited = unlimited;
        cave.weapon.ammo = Number.isFinite(rounds) ? Math.floor(clamp(rounds, 0, AMMO_MAX)) : AMMO_MAX;
        poseWeapon(cave);
        changed = true;
      }
      return changed;
    };
    // A place with no weapons (DSB Land, ₿IFRÖST's chamber, the Lightning Factory and its Jet Hangar, the arcade's hall)
    // parks the visitor's on the weapon itself for the visit: nothing owned is nothing to hold, no button and no key that brings one out. It
    // hands them back as it leaves, so the next scene with weapons gets what they came in with (pilot.js `remember`).
    const parkWeapons = (cave) => {
      const w = cave.weapon;
      if (w.parked) return;
      w.parked = { primaryOwned: w.primaryOwned, secondaryOwned: w.secondaryOwned, selectedSlot: w.selectedSlot,
        held: w.equipped ? 2 : w.primaryEquipped ? 1 : 0, unlimited: w.unlimited, ammo: w.ammo, spareAmmo: w.spareAmmo.slice() };
      selectWeapon(0, cave);
      w.primaryOwned = w.secondaryOwned = false;
      w.spareAmmo.length = 0;
      poseWeapon(cave);
    };
    const unparkWeapons = (cave) => {
      const w = cave.weapon, was = w.parked;
      if (!was) return;
      w.parked = null;
      w.primaryOwned = was.primaryOwned; w.secondaryOwned = was.secondaryOwned; w.unlimited = was.unlimited; w.ammo = was.ammo;
      w.spareAmmo.splice(0, w.spareAmmo.length, ...was.spareAmmo);
      selectWeapon(was.held, cave);
      w.selectedSlot = was.selectedSlot;
    };
    // A place's own weapon in the primary's place (the Byzantine Keep's sword and axe): `club` is its geometry and the
    // angles it rests and is carried at, and `swing: "back"` for a cut drawn back over the shoulder and driven forward;
    // null puts the character's own back, with all that hangs on it. Slung and drawn as any club is.
    const setClub = (cave, club) => {
      const parts = cave.parts;
      if (!club && !cave.ownClub) return;
      if (!cave.ownClub) {
        cave.ownClub = { geometry: parts.club.geometry, rest: cave.clubRest, carry: cave.clubCarry };
        // What hangs on the character's own club (a torch's flames, a nunchaku's free stick) comes off with it. Listed
        // once, the first time, so nothing a place hangs on its weapon is ever taken for the character's.
        if (!cave.clubHung) cave.clubHung = parts.club.children.slice();
        for (const node of cave.clubHung) removeChild(parts.club, node);
      }
      const use = club || cave.ownClub;
      cave.placeClub = club;
      parts.club.geometry = use.geometry; cave.clubRest = use.rest; cave.clubCarry = use.carry || use.rest; cave.clubSwing = club ? club.swing : undefined;
      // A `spell` chains its steps (`SPELL`), each swung as its own kind; it starts on the cast.
      cave.wandChain = cave.clubSwing === "spell" || cave.clubSwing === "frost" || cave.clubSwing === "volley";
      cave.chain = cave.clubSwing === "frost" ? FROST_CHAIN : cave.clubSwing === "volley" ? VOLLEY : SPELL;
      if (cave.wandChain) cave.clubSwing = cave.chain[0];
      // `steps`: how many moves of its chain it swings (the first ones, 0 for all), and a held strike goes over to the
      // spin only once the chain reaches it.
      cave.comboSteps = club && club.steps || 0;
      // `pause`: seconds after the chain's last move is done before it can start again (the Keep's level 1).
      cave.chainPause = club && club.pause || 0;
      // `loadCast`: a combo's first cut held past LOAD_CAST s goes over to the cast held drawn up (the Keep's level 3
      // maul's and sword's loadups), and back to the combo as it is let go: with a `loadSlam`, its last cut, the slam,
      // once held that many seconds or more since it went over (`loadSlammed`, which the scene reads as the slam is
      // heard), else its first; with none, thrown as a cast and back to the combo once it is done.
      cave.loadCast = !!(club && club.loadCast); cave.loadSlam = club && club.loadSlam || 0;
      // `loadSky`: its cast held drawn up with the weapon raised to the sky as the charge raises it (`CHARGE`), going
      // up over `CHARGE.raise` s once it has gone over, and thrown forward from there.
      cave.loadSky = !!(club && club.loadSky);
      cave.weapon.chainWait = 0; cave.weapon.loadCast = false;
      const was = cave.weapon;
      if (was.chargeArmed && ctx.onSpell && cave === player) ctx.onSpell(cave, "cancel");
      was.spellStep = cave.chain.length - 1; was.spellAge = COMBO_WINDOW; was.spellBuffer = was.chargeArmed = false; was.spellTwist = 0;
      resetCombo(cave);
      cave.clubSlingProfile = clubSlingProfile(use.geometry); cave.slingRoll = undefined; cave.clubLeanPacked = undefined;
      if (!club) {
        cave.ownClub = null;
        for (const node of cave.clubHung) addChild(parts.club, node);
      }
      poseWeapon(cave);
    };
    // A combo's cut on its way: the chain's clock started again, the first two cuts' leap forward off the ground and the
    // spin's little jump, which carries it forward too.
    const comboStruck = (cave) => {
      const w = cave.weapon;
      w.comboAge = 0;
      w.comboYaw = cave.root.rotation.y;
      if (w.comboStep < 2 && cave === player && !cave.hop && !cave.hopV && !cave.camp.seat && !cave.ladder?.plane) {
        const yaw = cave.root.rotation.y;
        cave.hopV = JUMP_SPEED * COMBO_HOP; cave.jumps = 1;
        cave.leap.vx = Math.sin(yaw) * COMBO_LEAP; cave.leap.vz = Math.cos(yaw) * COMBO_LEAP;
      }
      // The slam's jump as it starts, high enough that the body comes down as the blade does (even off the end of the
      // spin's little jump, still coming down).
      if (COMBO[w.comboStep].hop && cave === player && cave.hop < 0.4 && cave.hopV <= 0 && !cave.jet?.thrust && !cave.camp.seat && !cave.ladder?.plane) { cave.hopV = JUMP_SPEED * COMBO[w.comboStep].hop; cave.jumps = 1; cave.leap.vx = cave.leap.vz = 0; cave.slamming = true; }
      w.comboHop = w.comboStep === 2 && cave === player && !cave.hop && !cave.hopV && !cave.camp.seat && !cave.ladder?.plane;
    };
    const swingWeapon = (cave = player, held = false, focused = false) => {
      if (!weaponsEnabled) return false;
      if (!cave || cave.grabbedBy || cave.health.stunned || !cave.weapon.primaryOwned || !cave.weapon.primaryEquipped || cave !== player && (cave.camp.burning || cave.camp.rolling) || cave.camp.seat || cave.bedTravel.mode) return false;
      const w = cave.weapon, arm = cave.parts.armR, club = cave.parts.club;
      if (w.meleeHeld) return false;
      if (cave.primaryCombo && cave === player && !cave.placeClub && !cave.clubSwing) {
        resetCombo(cave);
        cave.clubSwing = "combo"; cave.comboSteps = 3;
      }
      // Buffer one released tap. A press alone cannot land a hit, even when
      // the preceding cut ends while the button is still down.
      if (ownCombo(cave)) {
        if (w.comboPressed || w.comboBuffer) return false;
        if (w.meleeTime > MELEE_RECOVER || w.comboAge < COMBO_GAP) {
          if (held) w.comboPressed = true;
          else w.comboBuffer = true;
          return held;
        }
        if (!held) return swingWeapon(cave, true, focused) && releaseSwing(cave, false, focused);
      }
      w.loadSlammed = false;
      // The chain's last move done, it waits out its pause before another; a press meanwhile is dropped.
      if (w.chainWait > 0) return false;
      if (cave.wandChain) {
        // A spell's step asked for while the last is on its way waits for it and follows as it ends; none waits on the charge.
        if (w.meleeTime > MELEE_RECOVER || w.spellAge < COMBO_GAP) { if (cave.clubSwing !== "charge") w.spellBuffer = true; return false; }
        w.spellStep = w.spellAge < COMBO_WINDOW ? (w.spellStep + 1) % (cave.comboSteps || cave.chain.length) : 0;
        w.spellAge = 0; w.spellTwist = cave.comboTwist || 0;
        cave.clubSwing = cave.chain[w.spellStep];
        // A spell's second and third steps are the sword's first two cuts, the third following on from the second; a
        // frost chain's first three are the sword's own, its spin coiled from the backhand.
        if (cave.clubSwing === "combo") {
          const off = cave.chain === SPELL ? 1 : 0;
          w.comboStep = w.spellStep - off; w.comboCoiled = !off && w.comboStep === 2; w.comboChained = off ? w.spellStep === 2 : w.comboStep >= 1;
        }
        else cave.comboSpin = cave.comboStroke = 0;
        if (cave.clubSwing === "charge") {
          w.meleeTarget.node = null;
          w.meleeReadyTime = 0; w.meleeHeld = false; w.meleeHeldTime = w.meleeCharge = 0;
          w.meleeStrikeTime = CHARGE.time; w.meleeTime = CHARGE.time + MELEE_RECOVER;
          w.chargeArmed = true; w.meleeHit = false; w.meleeStop = 1; w.meleePower = meleePower(cave);
          if (cave === player && BL.net) BL.net.sendSwing();
          if (cave === player && ctx.onSpell) ctx.onSpell(cave, "charge", CHARGE.fire + CHARGE.thrust);
          return true;
        }
      }
      const combo = cave.clubSwing === "combo", cast = cave.clubSwing === "cast";
      // A cut asked for while the last is still on its way waits for it, and follows as it ends.
      if (combo && !cave.wandChain && (w.meleeTime > MELEE_RECOVER || w.comboAge < COMBO_GAP)) { w.comboBuffer = true; return false; }
      // A cast is thrown whole before the next.
      if (cast && w.meleeTime > MELEE_RECOVER) return false;
      if (combo && !cave.wandChain) {
        const chained = w.comboAge < COMBO_WINDOW;
        // The spin straight after the backhand sweep starts already coiled, so it comes sooner.
        w.comboCoiled = chained && w.comboStep === 1;
        w.comboChained = chained && w.comboStep < 2;
        w.comboStep = chained ? (w.comboStep + 1) % (cave.comboSteps || COMBO.length) : 0;
      }
      w.meleeTarget.node = null;
      if (!held) findMeleeTarget(cave);
      w.meleeReadyTime = 0;
      w.meleeHeld = held;
      if (held && cave === player && !ownCombo(cave)) BL.duel?.active?.charge(cave, true);
      w.meleeHeldTime = w.meleeCharge = 0;
      w.meleeStrikeTime = combo ? (w.comboCoiled ? COMBO[w.comboStep].quick : COMBO[w.comboStep].strike) : cast ? CAST.strike : MELEE_STRIKE;
      w.meleeTime = (cast ? 0 : MELEE_WIND) + w.meleeStrikeTime + MELEE_RECOVER;
      w.castArmed = cast && !held;
      if (combo && !held) comboStruck(cave);
      if (cave.chainPause && cave.comboSteps && (cave.wandChain ? w.spellStep : w.comboStep) === cave.comboSteps - 1) w.chainWait = w.meleeTime + cave.chainPause;
      w.meleeHit = false;
      w.meleeStop = 1;
      w.meleePower = meleePower(cave);
      if (!held) spendMeleePower(cave);
      if (!held && w.meleeTarget.node) {
        weaponOrigin(weaponStart, cave, true);
        hitMeleeTarget(cave);
      }
      // A strike other players see; a held swing tells them when it is let go (releaseSwing).
      if (!held && cave === player && BL.net) BL.net.sendSwing();
      // The scene hears the driven Ooga's own strikes (a duel's melee, duel.js): `fn(cave, charge)`, 0 to 1, or -1 a bash.
      if (!held && cave === player && ctx.onSwing) ctx.onSwing(cave, 0, combo ? w.comboStep : undefined);
      return true;
    };
    const bashWeapon = (cave = player) => {
      if (!weaponsEnabled) return false;
      if (!cave || cave.grabbedBy || cave !== player || cave.health.stunned || cave.state === "sleeping" || !cave.root.visible
        || !cave.weapon.equipped || cave.weapon.reloading || cave.weapon.swapTime || cave.weapon.reloadHandoff
        || cave.weapon.bashTime || cave.camp.seat || cave.bedTravel.mode) return false;
      stopBurst(cave);
      const w = cave.weapon;
      w.meleeTarget.node = w.meleeTarget.owner = null;
      findMeleeTarget(cave);
      w.bashTime = GUN_BASH_TIME;
      if (BL.net?.state.movementAuthority && BL.net.state.zone === "outside") BL.net.sendSwing(true);
      if (ctx.onSwing) ctx.onSwing(cave, -1);
      return true;
    };
    const releaseSwing = (cave = player, cancel = false, focused = null) => {
      if (!weaponsEnabled) cancel = true;
      if (!cave) return false;
      const w = cave.weapon;
      // A charge cut short comes straight down again, its pulse never let go.
      if (cancel && w.chargeArmed) {
        w.chargeArmed = false; w.spellTwist = 0; w.meleeTime = Math.min(w.meleeTime, MELEE_RECOVER);
        if (cave === player && ctx.onSpell) ctx.onSpell(cave, "cancel");
      }
      if (ownCombo(cave)) {
        if (cancel) w.comboBuffer = w.comboPressed = false;
        else if (w.comboPressed) { w.comboPressed = false; w.comboBuffer = true; return true; }
      }
      if (!w.meleeHeld) return false;
      if (cancel && cave === player && !ownCombo(cave)) BL.duel?.active?.charge(cave, false);
      // With no `loadSlam` the cast is let go as one (the Keep's level 3 sword's loadup).
      if (w.loadCast && !cancel && cave.loadSlam) {
        w.loadCast = false; cave.clubSwing = "combo"; w.loadSlammed = !!cave.loadSlam && w.loadHeld >= cave.loadSlam;
        w.comboStep = w.loadSlammed ? (cave.comboSteps || COMBO.length) - 1 : 0; w.comboCoiled = w.comboChained = false; w.meleeCharge = 0;
      }
      w.meleeTarget.node = null;
      if (!cancel) findMeleeTarget(cave);
      w.meleeHeld = false;
      if (cave.wandChain) w.spellAge = 0;
      const combo = cave.clubSwing === "combo";
      // The Hub rewards the third release. Only a place weapon can charge straight to the spin.
      if (ownCombo(cave)) w.meleeCharge = w.comboStep === 2 ? 1 : 0;
      else if (combo && !cave.wandChain && !cancel && w.meleeCharge >= COMBO_HEAVY && !(cave.comboSteps > 0 && cave.comboSteps < 3)) { if (w.comboStep !== 2) w.comboCoiled = w.comboChained = false; w.comboStep = 2; }
      const cast = cave.clubSwing === "cast";
      w.meleeStrikeTime = combo ? (w.comboCoiled && w.comboStep === 2 ? COMBO[2].quick : COMBO[w.comboStep].strike) : cast ? CAST.strike : strikeTime();
      w.meleeTime = cancel ? 0 : w.meleeStrikeTime + MELEE_RECOVER;
      if (cancel) w.chainWait = 0;
      w.castArmed = cast && !cancel;
      // A tap let go within its own frame still draws up before it strikes.
      if (combo && !cancel) { w.meleeHeldTime = Math.max(w.meleeHeldTime, 1e-4); comboStruck(cave); }
      if (cancel) {
        clearPrimary(cave);
        w.comboBuffer = false;
        w.meleeReadyTime = 0;
        w.meleePower = 1;
        w.meleeHeldTime = w.meleeCharge = 0;
        w.meleeStrikeTime = MELEE_STRIKE;
      } else spendMeleePower(cave);
      if (!cancel && w.meleeTarget.node) {
        weaponOrigin(weaponStart, cave, true);
        hitMeleeTarget(cave);
      }
      if (!cancel && cave === player && BL.net) BL.net.sendSwing();
      if (!cancel && cave === player && ctx.onSwing) ctx.onSwing(cave, w.meleeCharge, combo ? w.comboStep : undefined);
      return true;
    };
    // Thrusters built into a character sit wherever its own model puts them, so
    // only the standard pack takes the centre of the back.
    const jetTank = (cave) => cave.traits.jetTank > 0 ? cave.traits.jetTank : 1;
    const carryingStoneAxe = (cave) => carryingAxe(cave, cave === player);
    // Two states only, so nothing can wind up out of step: folded against the
    // handle while the weapon is stowed, out in line with it while it is in hand.
    const poseNunchaku = (cave, dt) => {
      // A modelled nunchaku's free stick is a weight on its chain while the pair is in the hand (see swingNunchaku).
      if (cave.modelled && cave.parts.chuk.swing) {
        const w = cave.weapon, held = cave.parts.club.parent === cave.parts.armR;
        swingNunchaku(cave, dt, held, held && (w.meleeTime > 0 || w.meleeHeld || meleeDrawn(cave)));
        return;
      }
      const out = cave.parts.club.parent === cave.parts.armR && (cave.weapon.primaryEquipped || meleeDrawn(cave));
      cave.chukAngle = damp(cave.chukAngle, out ? 0 : CHUK_FOLD, 12, dt);
      cave.parts.chuk.rotation.x = cave.chukAngle;
    };
    // The driven Ooga's push into the hammock registered: both arms ease out and back over PUSH_TIME, run by `runPlayer` with the other arm
    // overrides. Only this page draws it (the room's pose carries no push flag).
    const pushPose = (cave = player) => {
      if (!cave || cave.camp.seat || cave.state === "sleeping") return false;
      cave.pushT = PUSH_TIME;
      return true;
    };
    // An Ooga with its own melee weapon swaps hands now and then: the rifle rides
    // its back while the melee weapon is out, and comes back for the shooting.
    // Driven, it spins on demand instead, for one burst at a time.
    const meleeDrawn = (cave) => meleePresented(cave, cave === player, elapsed);
    // Each bout picks a hand, and now and then passes the pair across. The hand
    // it starts on always spins for less time than the one it ends on.
    const startTwirl = (cave, seconds) => {
      cave.twirlHand = Math.random() < 0.5 ? 1 : 0;
      cave.twirlFlipAt = Math.random() < TWIRL_SWAP ? elapsed + seconds * TWIRL_FIRST : Infinity;
    };
    // N spins it for the same bout the idle loop rolls. A fresh press takes either
    // hand; pressing again while it spins passes it across and starts a new bout.
    const twirl = (cave = player) => {
      if (!cave || !cave.traits.nunchaku || cave.state === "sleeping" || cave.camp.burning || cave.camp.rolling) return false;
      const seconds = swapWait(true);
      if (cave.twirlUntil <= elapsed) startTwirl(cave, seconds);
      else {
        cave.twirlHand = cave.twirlHand ? 0 : 1;
        cave.twirlFlipAt = Infinity;
      }
      cave.twirlUntil = elapsed + seconds;
      return true;
    };
    // Cue the mask's Bitcoin mark between regular breaths unless one is already in the air.
    const puff = (cave = player) => !!cave && !!cave.traits.gasMask && cave.state !== "sleeping" && !!cave.maskBreath?.cue();
    // The ceiling a powered-up head fits under, at any body here (a scene's `headCeiling(x, z, feet)`; outdoors none).
    const headCeiling = (cave) => {
      if (!ctx.headCeiling || !cave.powered || cave.traits.power <= 1) return Infinity;
      const p = cave.root.position;
      return ctx.headCeiling(p.x, p.z, p.y - cave.baseY);
    };
    // The signature key plays the driven Ooga's signature (`signatureOf`); a puff is counted so other pages play it too.
    const signature = (cave = player) => {
      const kind = signatureOf(cave);
      if (kind === "legs") {
        if (cave.state === "sleeping" || cave.camp.seat?.lying || cave.grabbedBy || cave.camp.rolling) return false;
        elevatePlayer(0);
        longLegs = !longLegs;
        BL.appleLegs.start(cave, longLegs);
        return true;
      }
      if (kind === "power") {
        if (cave.state === "sleeping" || BL.characterPower.busy(cave)) return false;
        cave.powered = !cave.powered;
        return true;
      }
      if (kind === "puff") {
        if (!puff(cave)) return false;
        cave.signatureCount = cave.signatureCount + 1 & 63;
        return true;
      }
      return kind === "tint" ? toggleTint(cave) : kind === "twirl" ? twirl(cave) : false;
    };
    const poseWorkAim = (cave) => {
      const arm = cave.parts.armR, gun = cave.parts.gun, p = cave.root.position, target = cave.work.drawnTarget, h = cave.traits.height;
      const turn = cave.root.rotation.y + arm.poseYaw, sr = Math.sin(turn), cr = Math.cos(turn);
      const wx = target.x - p.x, wz = target.z - p.z;
      const dx = cr * wx - sr * wz - arm.position.x, dy = target.y - p.y - arm.position.y, dz = sr * wx + cr * wz - arm.position.z;
      // The muzzle sits 0.15h sideways and 0.11h above the shoulder's aim
      // axis after the wrist roll and grip offset. Solve those offsets too:
      // simply pitching toward the head-height target misses moving body parts.
      const across = Math.hypot(dx, dz), side = 0.15 * h, lift = 0.11 * h;
      const yaw = Math.atan2(dx, dz) - Math.asin(clamp(side / Math.max(side, across), -1, 1));
      const forward = Math.sqrt(Math.max(0, across * across - side * side));
      const pitch = Math.asin(clamp(lift / Math.max(lift, Math.hypot(dy, forward)), -1, 1)) - Math.atan2(dy, forward);
      math.quat.fromEuler(gun.quaternion, pitch, yaw, 0);
      math.quat.fromEuler(GUN_GRIP, -Math.PI / 2, 0, 0);
      math.quat.multiply(GUN_ARM, gun.quaternion, GUN_GRIP);
      math.quat.fromEuler(GUN_GRIP, 0, Math.PI / 2, 0);
      math.quat.multiply(cave.gunHandRotation, GUN_ARM, GUN_GRIP);
      arm.quaternion = cave.gunHandRotation;
      math.quat.rotateVec(MUZZLE, arm.quaternion, 0, -0.625 * h, 0.15 * h);
      const px = arm.position.x + MUZZLE[0], py = arm.position.y + MUZZLE[1], pz = arm.position.z + MUZZLE[2];
      math.quat.rotateVec(MUZZLE, gun.quaternion, 0, -0.14 * h * gun.scale.y, -0.184 * h * gun.scale.z);
      setVec(gun.position, px - MUZZLE[0], py - MUZZLE[1], pz - MUZZLE[2]);
      cave.weapon.aimPitch = pitch;
      // That places the rifle for a one-piece arm; a modelled body (every Ooga's) then reaches its own arm, elbow and
      // hand straight out to the grip, as its aim does anywhere else, keeping the rifle's line on the target.
      if (cave.modelled) gripRifle(cave, false, true);
    };
    const weaponPoseHooks = { syncMagazine: (cave) => syncMagazine(cave), posePeek: (cave, dt) => posePeek(cave, dt),
      aimPeek: (cave) => aimPeek(cave), poseWorkAim: (cave) => poseWorkAim(cave), workBodyTarget };
    const poseWeapon = (cave, sightCamera = null, sightMix = 0) =>
      poseEquipment(cave, cave === player, elapsed, weaponPoseHooks, sightCamera, sightMix);
    // The shell turns through the eye during a cut. Use the same strike and
    // recovery for a shorter, forward arc in the player's camera pass only.
    const axePose = { arm: null, grip: null, club: null, shoulder: null, handle: null,
      bend: 0, right: 0, left: 0, gun: 0, lean: 0 };
    const shoulder = { x: 0, y: 0, z: 0 }, handle = { x: 0, y: 0, z: 0 };
    const armView = math.quat.create(), clubView = math.quat.create(), gloveView = math.quat.create();
    const poseAxeView = (cave, camera) => {
      const p = cave.parts, w = cave.weapon, arm = p.armR, fore = p.forearmR, club = p.club;
      if (!cave.primaryCombo || cave.placeClub || !heldAsAxe(cave) || !shellRig(cave)
        || !w.primaryEquipped || !club.visible || club.parent !== arm
        || cave.camp.seat || cave.bedTravel.mode || (!w.aiming && !w.meleeTime && !w.meleeReadyTime)) return false;
      const a = axePose;
      a.arm = arm.quaternion; a.grip = p.fingersR.quaternion; a.club = club.quaternion;
      a.shoulder = arm.position; a.handle = club.position; a.bend = fore.rotation.x;
      a.right = arm.poseYaw; a.left = p.armL.poseYaw; a.gun = p.gun.poseYaw; a.lean = arm.poseLean;
      arm.poseYaw = arm.poseLean = p.armL.poseYaw = p.gun.poseYaw = 0;
      arm.position = shoulder; club.position = handle;
      const h = cave.traits.height, q = math.quat;
      const wind = ownCombo(cave) && w.meleeTime ? cave.cutWind : 0;
      const t = wind ? cave.cutStroke : 0, arc = 4 * t * (1 - t);
      const back = w.comboStep === 1, spin = w.comboStep === 2, turn = back ? wind : 0;
      const step = cave.gait === GAIT.walk ? Math.sin(cave.gaitPhase) : 0;
      // Lift the shoulder into the backhand and open the elbow as the
      // fist sweeps out to the right. Keep a bend through full reach.
      const x = lerp(-0.265 + 0.012 * step, back ? lerp(-0.09, -0.315, t) : lerp(-0.33, 0.075, t), wind);
      const y = lerp(-0.195 + 0.012 * step * step, back ? lerp(-0.065, -0.095, t) + 0.018 * arc
        : (spin ? -0.166 : lerp(-0.085, -0.195, t)) + 0.023 * arc, wind);
      const z = lerp(0.40, back ? lerp(0.54, 0.475, t) + 0.06 * arc : 0.41 + 0.09 * arc, wind);
      setVec(shoulder, -0.26 * h, (-0.26 + 0.04 * turn) * h, 0.015 * turn * h);
      reachArm(cave, arm, fore, armView, x * h, y * h, z * h, -0.65 + 1.35 * turn, -1 + 0.38 * turn, 0);
      const e = cave.elbow, bend = fore.rotation.x;
      setVec(handle, 0, e.y - e.length * Math.cos(bend), e.z - e.length * Math.sin(bend));
      const cut = back ? 0 : wind;
      const lift = lerp(0.94, spin ? 1.19 : lerp(0.76, 1.68, t), cut);
      const sweep = lerp(-0.33, (2 * t - 1) * (spin ? 1.31 : 0.94), cut);
      q.fromEuler(SWING_TURN, lift, sweep, 0);
      q.fromAxisAngle(COMBAT_TURN, 0, 1, 0, lerp(Math.PI - 0.64, 2.9, cut));
      q.multiply(SWING_TURN, SWING_TURN, COMBAT_TURN);
      AXE_ARM_INVERSE[0] = -armView[0]; AXE_ARM_INVERSE[1] = -armView[1]; AXE_ARM_INVERSE[2] = -armView[2]; AXE_ARM_INVERSE[3] = armView[3];
      q.multiply(clubView, AXE_ARM_INVERSE, SWING_TURN);
      if (turn) {
        // Roll about the forearm with the cutting edge along the knuckles.
        // A little flex is enough to bring the edge through the target.
        q.rotateVec(MUZZLE, armView, 0, -Math.cos(bend), -Math.sin(bend));
        const roll = handTurn(arm, fore, -MUZZLE[2], lerp(-0.19, 0.045, t), MUZZLE[0]);
        q.fromEuler(SWING_TURN, -0.10, roll, Math.PI / 2 + 0.18);
        q.fromAxisAngle(COMBAT_TURN, 1, 0, 0, bend);
        q.multiply(SWING_TURN, COMBAT_TURN, SWING_TURN);
        q.slerpTo(clubView, SWING_TURN, turn);
      }
      club.quaternion = clubView; p.fingersR.quaternion = gloveView;
      wrapGrip(p.fingersR, fore, null, clubView, -1, 0);
      if (turn) {
        // Lock the knuckles to the cutting edge through the sweep, in
        // the bent forearm's frame. Both grips share the handle axis.
        q.fromAxisAngle(SWING_TURN, 1, 0, 0, -bend);
        q.multiply(SWING_TURN, SWING_TURN, clubView);
        q.fromAxisAngle(COMBAT_TURN, 0, 0, 1, -Math.PI / 2);
        q.multiply(SWING_TURN, SWING_TURN, COMBAT_TURN);
        q.slerpTo(gloveView, SWING_TURN, turn);
      }
      const eye = camera.position, target = camera.target, yaw = cave.root.rotation.y;
      const dx = target.x - eye.x, dy = target.y - eye.y, dz = target.z - eye.z;
      q.fromEuler(SWING_TURN, -Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz) - yaw, 0);
      q.multiply(armView, SWING_TURN, armView);
      // In carry mode draw up with the first cut and lower back out of sight.
      const ready = w.aiming || w.meleeTime && (w.comboChained || w.meleeTime <= MELEE_RECOVER) ? 1
        : w.meleeTime ? wind : ease.inOutQuad(clamp(w.meleeReadyTime / MELEE_CARRY_BLEND, 0, 1));
      q.rotateVec(MUZZLE, SWING_TURN, shoulder.x, shoulder.y - (1 - ready) * 0.6 * h, shoulder.z);
      const r = cave.root.position, ex = eye.x - r.x, ez = eye.z - r.z, c = Math.cos(yaw), s = Math.sin(yaw);
      setVec(shoulder, ex * c - ez * s + MUZZLE[0], eye.y - r.y + MUZZLE[1], ex * s + ez * c + MUZZLE[2]);
      return true;
    };
    const restoreAxeView = cave => {
      const p = cave.parts, a = axePose;
      p.armR.quaternion = a.arm; p.fingersR.quaternion = a.grip; p.club.quaternion = a.club;
      p.armR.position = a.shoulder; p.club.position = a.handle; p.forearmR.rotation.x = a.bend;
      p.armR.poseYaw = a.right; p.armL.poseYaw = a.left; p.gun.poseYaw = a.gun; p.armR.poseLean = a.lean;
      a.arm = a.grip = a.club = a.shoulder = a.handle = null;
    };
    const stopBurst = (cave) => {
      const w = cave.weapon;
      w.burstRemaining = w.burstTimer = w.recoil = 0;
      w.triggerHeld = w.triggerSingle = false;
      w.triggerHeldTime = 0;
      w.triggerQueued = 0;
      w.reloadFire = w.reloadFireHeld = false;
      w.reloadFireRounds = BURST_ROUNDS;
    };
    const weaponReady = (cave) => !!cave && (weaponsEnabled || cave !== player && (cave.work.phase === "shoot" || cave.build)) && !cave.grabbedBy && cave.root.visible && !cave.health.stunned && cave.weapon.secondaryOwned && cave.weapon.equipped && !cave.weapon.reloading && !cave.weapon.swapTime && !cave.weapon.reloadHandoff && !cave.weapon.bashTime && (cave.weapon.unlimited || cave.weapon.ammo > 0)
      && cave.state !== "sleeping" && (cave === player || !cave.camp.burning && !cave.camp.rolling && !cave.camp.panic.active) && !cave.bedTravel.mode && !seatBlocksWeapons(cave);
    const canFire = (cave = player) => weaponReady(cave) && cave.weapon.cooldown <= 0 && !cave.weapon.burstRemaining;
    const canSwapMagazine = (cave = player) => (weaponsEnabled || cave !== player) && hasMagazine(cave) && cave.weapon.secondaryOwned && (cave === player || cave.state === "working") && cave.root.visible && !cave.health.stunned
      && cave.weapon.equipped && !cave.weapon.reloading && !cave.weapon.swapTime && !cave.weapon.reloadHandoff
      && cave.state !== "sleeping" && !cave.camp.burning && !cave.camp.rolling && !cave.camp.panic.active && !cave.bedTravel.mode && !seatBlocksWeapons(cave);
    const swapMagazine = (cave = player, index = null) => {
      if (!canSwapMagazine(cave)) return false;
      const w = cave.weapon;
      if (index === null) index = fullestMagazine(cave);
      if (index < 0 || index >= w.spareAmmo.length) return false;
      stopBurst(cave);
      const magazineArmStart = cave.magazineModels[index].armStart;
      const left = cave.parts.armL;
      if (left.quaternion) magazineArmStart.set(left.quaternion);
      else math.quat.fromEuler(magazineArmStart, left.rotation.x, left.rotation.y, left.rotation.z);
      w.swapTime = MAGAZINE_SWAP_TIME;
      w.swapMagazine = index;
      w.swapCommitted = false;
      w.cooldown = Math.max(w.cooldown, MAGAZINE_SWAP_TIME);
      poseWeapon(cave);
      return true;
    };
    const emitWeaponShot = (cave, late = 0) => {
      const w = cave.weapon, p = cave.root.position, spot = w.burstTarget;
      if (w.burstWork && workBodyTarget) {
        if (!aimWork(cave, workSites[cave.work.site], late)) return false;
        setVec(spot, cave.work.target.x, cave.work.target.y, cave.work.target.z);
      }
      const spread = w.burstPlayerAim && cave === player && w.aiming;
      if (w.burstPlayerAim && cave === player && ctx.aimTarget) ctx.aimTarget(spot, spread);
      else if (w.burstPlayerAim) {
        const yaw = cave.root.rotation.y, pitch = cave.parts.head.rotation.x;
        setVec(spot, p.x + Math.sin(yaw) * Math.cos(pitch) * 8, p.y + cave.traits.height * 0.45 - Math.sin(pitch) * 8, p.z + Math.cos(yaw) * Math.cos(pitch) * 8);
      }
      // Player spread changes the projectile, not the arm's centered aim.
      if (!spread) {
        if (cave === player) {
          const yaw = Math.atan2(spot.x - p.x, spot.z - p.z) - cave.root.rotation.y;
          w.aimYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
        }
        w.aimPitch = -Math.atan2(spot.y - p.y - cave.traits.height * 0.45, Math.hypot(spot.x - p.x, spot.z - p.z));
      }
      if (w.burstWork && ctx.workShotClear) {
        poseWeapon(cave);
        weaponOrigin(weaponStart, cave);
        cave.work.blocked = !ctx.workShotClear(weaponStart.x, weaponStart.y, weaponStart.z, spot.x, spot.y, spot.z);
        if (cave.work.blocked) return false;
      }
      if (!w.unlimited) w.ammo--;
      w.shotsFired++; w.recoil = GUN_HOLD;
      poseWeapon(cave, cave === player ? cave.gunSightCamera : null, cave === player ? cave.gunSightMix : 0);
      fireBullet(cave, spot);
      if (cave === player && cave.gunSightMix > 0) poseWeapon(cave);
      return true;
    };
    const interruptReloadToFire = (cave) => {
      if (!weaponsEnabled || cave !== player || !cave || !cave.root.visible || !cave.weapon.equipped || !cave.weapon.unlimited && cave.weapon.ammo <= 0 || cave.weapon.swapTime
        || cave.state === "sleeping" || cave.bedTravel.mode || seatBlocksWeapons(cave)) return false;
      if (cave.weapon.reloading) { stopReload(cave); poseWeapon(cave); }
      return cave.weapon.reloadHandoff < 0;
    };
    const fireWeapon = (cave = player, target = null, rounds = BURST_ROUNDS) => {
      if (interruptReloadToFire(cave)) {
        const w = cave.weapon;
        w.reloadFire = true;
        w.reloadFireRounds = rounds;
        w.burstPlayerAim = !target;
        if (target) setVec(w.burstTarget, target.x, target.y === undefined ? groundAt(target.x, target.z) + 0.75 : target.y, target.z);
        return true;
      }
      if (!canFire(cave)) return false;
      const w = cave.weapon;
      w.burstPlayerAim = !target;
      w.burstWork = cave !== player && !!workSites && cave.work.phase === "shoot";
      if (target) setVec(w.burstTarget, target.x, target.y === undefined ? groundAt(target.x, target.z) + 0.75 : target.y, target.z);
      w.burstRemaining = (w.unlimited ? rounds : Math.min(rounds, w.ammo)) - 1;
      w.burstTimer = BURST_STEP;
      w.cooldown = rounds === 1 ? BURST_STEP : SHOT_PERIOD;
      if (!emitWeaponShot(cave)) { stopBurst(cave); w.cooldown = 0; return false; }
      if (!w.unlimited && !w.ammo) w.triggerHeld = false;
      return true;
    };
    // `target`, when given, is the point the held trigger fires at (the carry view's facing) in place of the player's
    // aim; `aimTrigger` moves it while the trigger stays held.
    const setWeaponTrigger = (held, single = false, target = null) => {
      if (held && !weaponsEnabled) return false;
      if (!player) return false;
      const w = player.weapon;
      if (!held) {
        w.triggerHeld = false;
        w.triggerSingle = false;
        w.triggerHeldTime = 0;
        w.reloadFireHeld = false;
        if (!w.burstRemaining) w.burstTimer = 0;
        return true;
      }
      if (interruptReloadToFire(player)) {
        w.triggerSingle = single;
        w.reloadFire = w.reloadFireHeld = true;
        w.reloadFireRounds = single ? 1 : BURST_ROUNDS;
        w.burstPlayerAim = !target;
        if (target) setVec(w.burstTarget, target.x, target.y, target.z);
        return true;
      }
      if (!weaponReady(player)) return false;
      // Keep the press's aim even when the shot must wait for the previous cooldown.
      w.burstPlayerAim = !target;
      if (target) setVec(w.burstTarget, target.x, target.y, target.z);
      if (w.triggerHeld) return true;
      w.triggerSingle = single;
      w.triggerHeld = true;
      w.triggerHeldTime = 0;
      if (!w.burstRemaining) {
        // A fresh press may wait out the previous shot's cooldown. It never
        // resumes automatically after reload, stow or another cancellation.
        w.burstTimer = 0;
        if (!fireWeapon(player, target, single ? 1 : BURST_ROUNDS) && single && w.cooldown > 0) {
          // Preserve each distinct semi-automatic press until the mechanical
          // shot clock allows it. Pointer release must not erase a fast second
          // click; cancellation paths clear the queue through stopBurst.
          w.triggerQueued = Math.min(AMMO_MAX, w.triggerQueued + 1);
        }
      }
      return true;
    };
    // Re-aim a held trigger: at `target` (the carry view's facing, followed as the Ooga turns), or with null at the
    // player's own aim again. Nothing while no trigger is held.
    const aimTrigger = (target) => {
      if (!player) return;
      const w = player.weapon;
      if (!w.triggerHeld && !w.reloadFireHeld) return;
      w.burstPlayerAim = !target;
      if (target) setVec(w.burstTarget, target.x, target.y, target.z);
    };
    const updateWeapon = (cave, dt) => {
      const w = cave.weapon;
      // A donation pauses the worker's burst and magazine timers while the
      // free hand cheers. The unfinished reload resumes from the same round.
      if (cave !== player && cave.state === "working" && cave.cheer > 0) { stopBurst(cave); return; }
      w.cooldown = Math.max(0, w.cooldown - dt);
      if (w.triggerHeld && w.triggerSingle) {
        w.triggerHeldTime += dt;
        if (w.triggerHeldTime >= FOCUSED_AUTO_HOLD) w.triggerSingle = false;
      }
      w.recoil = Math.max(0, w.recoil - dt);
      w.reloadHandoffFrame = !!w.reloadHandoff;
      if (w.reloadHandoff) {
        if (!hasMagazine(cave) || !w.equipped || !cave.root.visible || cave.state === "sleeping"
          || cave.camp.burning || cave.camp.rolling || cave.camp.panic.active || cave.bedTravel.mode || seatBlocksWeapons(cave)) stopReload(cave, true);
        else {
          w.reloadHandoffTime = Math.max(0, w.reloadHandoffTime - dt);
          if (w.reloadHandoff === 2) {
            if (w.reloadHandoffTime <= RELOAD_HANDOFF_TIME / 2) w.reloadMagazine = w.reloadNext;
          } else w.reloadSpare = w.reloadHandoff > 0 ? w.reloadHandoffTime <= RELOAD_HANDOFF_TIME / 2 : w.reloadHandoffTime > RELOAD_HANDOFF_TIME / 2;
          if (!w.reloadHandoffTime) w.reloadHandoff = 0;
        }
      }
      if (w.swapTime > 0) {
        if (!hasMagazine(cave) || cave !== player && cave.state !== "working" || !w.equipped || w.reloading
          || !cave.root.visible || cave.state === "sleeping" || cave.camp.burning || cave.camp.rolling || cave.camp.panic.active || cave.bedTravel.mode) {
          w.swapTime = 0; w.swapCommitted = false;
        } else {
          w.swapTime = Math.max(0, w.swapTime - dt);
          if (!w.swapCommitted && w.swapTime <= MAGAZINE_SWAP_TIME / 2) {
            const ammo = w.ammo;
            w.ammo = w.spareAmmo[w.swapMagazine]; w.spareAmmo[w.swapMagazine] = ammo;
            w.swapCommitted = true;
          }
        }
      }
      if (w.reloadFire) {
        if (w.reloadHandoff) return;
        if (cave !== player || !weaponReady(cave)) { stopBurst(cave); return; }
        if (!canFire(cave)) return;
        const held = w.reloadFireHeld, rounds = w.reloadFireRounds, target = w.burstPlayerAim ? null : w.burstTarget;
        w.reloadFire = w.reloadFireHeld = false;
        w.reloadFireRounds = BURST_ROUNDS;
        poseWeapon(cave);
        fireWeapon(cave, target, rounds);
        w.triggerHeld = held && (w.unlimited || w.ammo > 0);
        return;
      }
      if (w.triggerQueued && !w.burstRemaining && w.cooldown <= 0) {
        if (!weaponReady(cave)) { stopBurst(cave); return; }
        w.triggerQueued--;
        fireWeapon(cave, w.burstPlayerAim ? null : w.burstTarget, 1);
        return;
      }
      if (!w.burstRemaining && !w.triggerHeld) return;
      // A short focused press stays a single shot. A longer hold resumes
      // automatic fire on the same shot clock.
      if (w.triggerSingle && !w.burstRemaining) {
        w.burstTimer = Math.max(0, w.burstTimer - dt);
        return;
      }
      if (!weaponReady(cave) || w.burstWork && (cave.work.phase !== "shoot" || !siteActive(cave, workSites[cave.work.site]))) {
        stopBurst(cave);
        return;
      }
      if (w.triggerHeld && !w.burstTimer && w.triggerHeldTime < FOCUSED_AUTO_HOLD) { fireWeapon(cave, w.burstPlayerAim ? null : w.burstTarget); return; }
      w.burstTimer -= dt;
      // Finish a tapped burst; holding continues on the same shot clock.
      // Keep the normal magazine-sized catch-up bound in unlimited debug mode.
      let shots = 0;
      while ((w.burstRemaining || w.triggerHeld) && (w.unlimited || w.ammo > 0) && w.burstTimer <= 1e-9 && shots++ < AMMO_MAX) {
        if (!emitWeaponShot(cave, -w.burstTimer)) { stopBurst(cave); break; }
        if (w.burstRemaining) w.burstRemaining--;
        w.burstTimer += BURST_STEP;
        if (w.triggerHeld) w.cooldown = Math.max(0, w.burstTimer);
      }
      if (!w.unlimited && !w.ammo) w.triggerHeld = false;
      if (!w.burstRemaining && !w.triggerHeld) w.burstTimer = 0;
    };
    const runReload = (cave, dt) => {
      const w = cave.weapon, parts = cave.parts;
      if (!w.reloading) return false;
      if (!canReload(cave)) { stopReload(cave); return false; }
      if (w.reloadHandoff || w.reloadHandoffFrame) { parts.snack.visible = false; return true; }
      if (w.ammo === AMMO_MAX && (!w.reloadSpare || w.spareAmmo[w.reloadMagazine] === AMMO_MAX)) { handoffToSpare(cave); return true; }
      w.reloadTime += dt;
      // Fill the AK before both spares without depleting the pile.
      // Finish showing that magazine before touching the next.
      let missing = reloadMissing(cave);
      while (w.reloadTime >= RELOAD_PERIOD / 2 && missing > 0) {
        const rounds = reloadBite(cave);
        if (ctx.reloadPolicy ? !ctx.reloadPolicy.available(cave, rounds) : world.level < rounds / AMMO_PER_BANANA) break;
        w.reloadTime -= RELOAD_PERIOD / 2;
        w.reloadStep = 1 - w.reloadStep;
        if (w.reloadSpare) w.spareAmmo[w.reloadMagazine] += rounds;
        else w.ammo += rounds;
        if (ctx.reloadPolicy) ctx.reloadPolicy.consume(cave, rounds);
        missing -= rounds;
        if (missing && (w.reloadSpare ? w.spareAmmo[w.reloadMagazine] === AMMO_MAX : w.ammo === AMMO_MAX)) { handoffToSpare(cave); return true; }
      }
      if (!missing || (ctx.reloadPolicy ? !ctx.reloadPolicy.available(cave, reloadBite(cave)) : world.level < reloadBite(cave) / AMMO_PER_BANANA)) { stopReload(cave); return true; }
      poseReload(cave, w.reloadTime / RELOAD_PERIOD + w.reloadStep * 0.5);
      return true;
    };
    const builtEquipment = [];
    const dismantling = [];
    const spawnEquipment = (spot) => {
      const geometry = models.buildableGeos[Math.floor(Math.random() * models.buildableGeos.length)]();
      const node = createNode({ position: { x: spot.x, y: groundAt(spot.x, spot.z), z: spot.z }, rotation: { x: 0, y: spot.ry, z: 0 }, geometry, sightHidden: !!geometry.sightHidden });
      addChild(root, node);
      builtEquipment.push({ node, spot });
      popNode(node);
      if (ctx.onModelChange) ctx.onModelChange();
    };
    const startBuild = (cave) => {
      cave.weapon.equipped = true;
      if (!buildSpots.length) {
        const oldest = builtEquipment.shift();
        if (!oldest) {
          cave.nextBuildAt = elapsed + 20;
          return;
        }
        dismantling.push(oldest.node);
        addTween({
          dur: 0.4, ease: ease.inQuad, update: (k) => {
            const s = Math.max(0.01, 1 - k);
            setVec(oldest.node.scale, s, s, s);
          }, done: () => {
            removeChild(root, oldest.node);
            const i = dismantling.indexOf(oldest.node);
            if (i >= 0) dismantling.splice(i, 1);
            if (ctx.onModelChange) ctx.onModelChange();
          }
        });
        buildSpots.push(oldest.spot);
      }
      const spot = buildSpots.splice(Math.floor(Math.random() * buildSpots.length), 1)[0];
      cave.build = {
        spot,
        phase: "turn",
        t: 0,
        shots: 0,
        shotTimer: 0,
        built: false,
        startYaw: cave.root.rotation.y,
        targetYaw: Math.atan2(spot.x - cave.slot.x, spot.z - cave.slot.z)
      };
      cave.parts.snack.visible = false;
      cave.parts.head.rotation.x = 0;
      ctx.fx.say(cave, BUILD_QUOTES[Math.floor(Math.random() * BUILD_QUOTES.length)], 2);
    };
    const runBuild = (cave, dt) => {
      const b = cave.build, parts = cave.parts;
      b.t += dt;
      if (b.phase === "turn") {
        const k = Math.min(1, b.t / 0.35);
        cave.root.rotation.y = lerp(b.startYaw, b.targetYaw, k);
        parts.armL.rotation.x = lerp(-0.2, -1.55, k);
        parts.armR.rotation.x = lerp(-0.2, -1.1, k);
        parts.gun.visible = true;
        parts.snack.visible = false;
        if (k >= 1) {
          b.phase = "shoot";
          b.t = 0;
        }
      } else if (b.phase === "shoot") {
        parts.armL.rotation.x = -1.55;
        b.shotTimer -= dt;
        if (b.shotTimer <= 0 && b.shots < 5) {
          b.shotTimer = 0.16;
          if (fireWeapon(cave, b.spot)) b.shots++;
          else if (cave.weapon.ammo === 0) b.shots = 5;
        }
        if (b.shots >= 5 && b.t > 1.15) {
          b.phase = "reveal";
          b.t = 0;
        }
      } else if (b.phase === "reveal") {
        if (!b.built) {
          b.built = true;
          spawnEquipment(b.spot);
        }
        if (b.t > 0.45) {
          b.phase = "return";
          b.t = 0;
        }
      } else if (b.phase === "return") {
        const k = Math.min(1, b.t / 0.35);
        cave.root.rotation.y = lerp(b.targetYaw, Math.atan2(-cave.slot.x, -cave.slot.z), k);
        parts.armL.rotation.x = lerp(-1.55, -0.2, k);
        parts.armR.rotation.x = lerp(-1.1, -0.2, k);
        if (k >= 1) {
          parts.gun.visible = false;
          cave.build = null;
          cave.nextBuildAt = elapsed + 14 + Math.random() * 22;
        }
      }
    };
    const walkPose = (cave, phase, run = 0) => {
      poseGait(cave, GAIT.walk, phase, run);
      cave.root.position.y = groundY(cave) + (cave.parts.shinR ? 0 : Math.abs(Math.sin(phase)) * 0.04);
    };
    const standPose = (cave) => {
      cave.root.position.y += cave.restLower; cave.restLower = 0;
      cave.parts.armL.quaternion = null;
      poseGait(cave, GAIT.stand);
    };
    const prepareDragged = (cave) => {
      if (cave.nonInteractive) return false;
      if (!combatEnabled) return false;
      if (cave === player) elevatePlayer(0);
      clearHeadLook(cave);
      clearShoulder(cave);
      standPose(cave);
      stopBurst(cave); stopReload(cave, true); releaseSwing(cave, true);
      clearGunBashThrust(cave); clearMeleeThrust(cave);
      clearPrimary(cave);
      const w = cave.weapon;
      w.meleeTime = w.meleeReadyTime = w.bashTime = 0;
      w.meleeTarget.node = w.meleeTarget.owner = null;
      cave.walk = null; cave.work.phase = ""; cave.work.direct = true;
      releaseBuild(cave);
      cave.avoidance.active = false; cave.avoidance.tx = NaN; cave.avoidance.navigation.mode = 0;
      cave.traffic.moving = cave.traffic.waiting = false;
      if (cave.pathing) { cave.pathing.tx = NaN; cave.pathing.index = cave.pathing.count; }
      cave.hop = cave.hopV = cave.rocketJumpTime = 0; cave.rocketJumpHeld = false;
      cave.leap.vx = cave.leap.vz = cave.leap.land = 0; cave.leap.thrown = cave.leap.rageThrown = false;
      cave.riding.support = null;
      if (cave.jet) {
        cave.jet.thrust = cave.jet.spending = false; cave.jet.power = 0; cave.jet.flame.visible = false;
      } else if (cave.traits.footRockets) cave.parts.jetpack.visible = cave.parts.jetFlame.visible = false;
      cave.act.kind = "idle";
      cave.parts.snack.visible = cave.parts.gunFlash.visible = false;
      if (cave === player) steer.x = steer.z = steer.forward = steer.strafe = steer.peek = 0;
    };
    const recoverDragged = (cave) => {
      clearHeadLook(cave);
      cave.root.rotation.x = cave.root.rotation.z = 0;
      standPose(cave);
      cave.parts.head.rotation.x = 0;
      cave.parts.armR.rotation.z = -0.12;
      cave.parts.armL.rotation.z = 0.12;
      cave.act.kind = cave === player ? "player" : "idle";
      cave.act.until = elapsed + 0.35;
    };
    const standPlayer = (cave = player, animate = false) => {
      if (!cave || !cave.camp.seat) return false;
      const seat = cave.camp.seat;
      const moving = cave === player && Math.hypot(steer.x, steer.z) > 0.05 && !cave.weapon.aiming;
      if (animate && seat.exit) {
        if (moving) seat.exit.target.ry = Math.atan2(steer.x, steer.z);
        return true;
      }
      let exitZ = seat.walkAt.z, clear = false;
      for (let i = 0; i < 3; i++) {
        exitZ = seat.walkAt.z + (i === 1 ? 0.65 : i === 2 ? -0.65 : 0);
        if (walkable(seat.walkAt.x, exitZ, seat.walkAt.x, exitZ, seat.floor, cave.bodyHeight, cave)) { clear = true; break; }
      }
      if (!clear) return false;
      const finish = () => {
        if (cave.camp.seat !== seat || !walkable(seat.walkAt.x, exitZ, seat.walkAt.x, exitZ, seat.floor, cave.bodyHeight, cave)) return false;
        if (seat.releaseEquipment) seat.releaseEquipment(cave);
        seat.entry = seat.exit = null;
        clearSeat(cave);
        cave.root.quaternion = null;
        cave.root.rotation.x = cave.root.rotation.z = 0;
        standPose(cave);
        setVec(cave.root.position, seat.walkAt.x, seat.floor + cave.baseY, exitZ);
        cave.hop = cave.hopV = 0;
        return true;
      };
      // Normal input may animate a seat's exit. Forced scene/actor cleanup stays immediate.
      return animate && seat.leave ? seat.leave(cave, { x: seat.walkAt.x, y: seat.floor + cave.baseY, z: exitZ,
        ry: moving ? Math.atan2(steer.x, steer.z) : cave.root.rotation.y }, finish) : finish();
    };
    // `anywhere`: sat down wherever they are, off the ground too and with nowhere yet to stand up (a scene putting
    // its player back in a boat out on the water).
    const sitPlayer = (seat, anywhere = false) => {
      const cave = player;
      if (!cave || cave.grabbedBy || cave.camp.burning || cave.camp.rolling || cave.camp.seat || seat.sitter || (!anywhere && !grounded(cave))) return false;
      if (!anywhere && !walkable(seat.walkAt.x, seat.walkAt.z, seat.walkAt.x, seat.walkAt.z, seat.floor, cave.bodyHeight, cave)) return false;
      elevatePlayer(0);
      if (cave.legDirection || seat.lying && cave.legForm) BL.appleLegs.set(cave, !seat.lying && longLegs);
      if (seat.keepEquipment && cave.jet) cutJet(cave);
      else removeJetpack(cave);
      releaseBuild(cave);
      cave.walk = null;
      cave.hop = cave.hopV = cave.cheer = cave.catchT = 0;
      cave.leap.vx = cave.leap.vz = 0;
      cave.rocketJumpTime = 0;
      if (cave.traits.footRockets && !cave.jet) cave.parts.jetpack.visible = cave.parts.jetFlame.visible = false;
      cave.camp.seat = seat;
      seat.sitter = cave;
      cave.root.rotation.y = seat.ry;
      setVec(cave.root.position, seat.x, seatHeight(cave, seat), seat.z);
      if (seat.steeringWheel && shellRig(cave)) {
        const fit = cave.traits.shell.controls;
        cave.root.position.y += fit.seatLift;
        cave.root.position.x += fit.seatForward * Math.sin(seat.ry);
        cave.root.position.z += fit.seatForward * Math.cos(seat.ry);
      } else if (!seat.lying && !seat.ground && (models.deepBody(cave) || shellRig(cave))) fitDeep(cave, seat);
      if (cave.parts.shinR && !seat.lying && !seat.ground) fitLegs(cave, seat);
      if (seat.beanbag) poseBeanbag(cave, seat);
      return true;
    };
    const beginPanic = (cave) => {
      const panic = cave.camp.panic;
      if (panic.active) return;
      panic.speed = (cave.walk ? cave.walk.speed : NPC_WALK_SPEED) * 2;
      panic.resumeWalk = cave.walk;
      panic.resumeSleep = cave.state === "sleeping";
      panic.active = cave !== player;
      panic.phase = 0;
      panic.heading = cave.root.rotation.y;
      panic.turnAt = 0;
      if (cave.state === "sleeping" || cave.bedTravel.mode) {
        const sleepingPose = cave.state === "sleeping" && !ctx.bedRoute;
        standFromBed(cave);
        releaseBedroll(cave);
        cave.bedTravel.bed = null;
        cave.state = contributors.stateFor(cave.contributor) === "working" ? "working" : "chilling";
        if (cave === player) cave.override = cave.state;
        cave.parts.head.geometry = cave.headOpen;
        if (sleepingPose) cave.root.position.y = groundY(cave);
        assignFanSlots([...cavemen.values()], (entry) => entry.state === "working");
        refreshRosterRow(cave);
      }
      releaseBuild(cave);
      cave.walk = null;
      cave.avoidance.navigation.mode = 0;
      cave.avoidance.active = false;
      cave.avoidance.stalled = 0;
      cave.avoidance.tx = NaN;
      if (cave.pathing) cave.pathing.tx = NaN;
      cave.act.kind = cave === player ? "player" : "panic";
      cave.cheer = cave.catchT = cave.yawn = 0;
      cave.parts.snack.visible = cave.parts.gun.visible = false;
    };
    const finishPanic = (cave) => {
      const panic = cave.camp.panic, resumeWalk = panic.resumeWalk, resumeSleep = panic.resumeSleep;
      panic.active = false;
      panic.threat = panic.resumeWalk = null;
      panic.resumeSleep = false;
      cave.avoidance.navigation.mode = 0;
      cave.avoidance.active = false;
      cave.avoidance.stalled = 0;
      cave.avoidance.tx = NaN;
      if (cave.pathing) cave.pathing.tx = NaN;
      standPose(cave);
      if (cave === player) { cave.act.kind = "player"; return; }
      if (resumeSleep) {
        if (ctx.bedRoute) startSleep(cave);
        else applyState(cave, "sleeping");
        return;
      }
      cave.act.kind = "idle";
      cave.act.until = elapsed + (cave.state === "chilling" ? chillPause(cave) : 1.5);
      cave.act.said = true;
      const p = cave.root.position, feet = p.y - cave.baseY;
      if (ctx.bedRoute && feet < -0.5 && underHome(p.x, p.z) && (!ctx.abyssAt || !ctx.abyssAt(p.x, p.z, feet, cave))) startBedRoute(cave, null, false);
      else if (resumeWalk) {
        cave.walk = resumeWalk;
        cave.act.kind = resumeWalk.to === "spot" ? "wander" : "rush";
      }
    };
    // Soot from a blast at close range (wallet-bombs.js): every part blackened at once and fading over `seconds`,
    // with a little smoke, through the same char the fire leaves.
    const soot = (cave, seconds) => {
      if (cave.nonInteractive) return;
      const c = cave.camp;
      c.scorch.fill(1);
      c.fadeTime = seconds;
      c.smokeTime = Math.min(seconds, 2);
    };
    const ignite = (cave) => {
      if (!combatEnabled || !cave || cave.nonInteractive) return false;
      const c = cave.camp;
      if (c.burning || c.rolling || c.cooldown > 0 || !cave.root.visible || cave.state === "away") return false;
      if (cave.grabbedBy && ctx.releaseGrabbed) ctx.releaseGrabbed(cave);
      if (c.seat && !standPlayer(cave)) return false;
      beginPanic(cave);
      const variation = math.fnv1a(cave.traits.name + "/fire/" + ++c.ignitions) / 4294967296;
      const reaction = (cave.index + c.ignitions - 1) % 3;
      c.reactionDelay = reaction === 0 ? 0.6 + variation * 0.65 : reaction === 1 ? 3 + variation * 3 : 10.5 + variation * 2.5;
      c.burning = true;
      // Fire interrupts loading, but it never unequips or cancels the selected
      // attack. The controlled visitor can keep fighting while the body burns
      // and through the physical roll; NPC panic still owns its own pose.
      stopReload(cave);
      c.burnAge = c.rollTime = c.puff = 0;
      c.spread.fill(0);
      c.burnTime.fill(0);
      updateFireSpread(cave);
      if (cave === player) poseWeapon(cave);
      ctx.fx.say(cave, "HOT! DROP & ROLL!", 2);
      return true;
    };
    const updateFireThreats = () => {
      const gorillas = ctx.fireThreats ? ctx.fireThreats() : null;
      // With nothing burning anywhere the pair loops can only clear memory flags; a fill says the same, since a
      // remembered position is read only behind a live flag and a flag is always set together with its position.
      let burning = false;
      for (let i = 0; i < members.length; i++) if (members[i].camp.burning) { burning = true; break; }
      if (!burning && gorillas) for (let i = 0; i < gorillas.length; i++) if (gorillas[i].fire.burning) { burning = true; break; }
      for (let caveIndex = 0; caveIndex < members.length; caveIndex++) {
        const cave = members[caveIndex];
        const panic = cave.camp.panic, memory = panic.memory, gorillaMemory = panic.gorillaMemory, p = cave.root.position;
        panic.threat = null;
        panic.remembered = false;
        panic.escapeX = panic.escapeZ = 0;
        // A passive NPC never flees fire. Its memories are already zero: release
        // clears them (clearCombatEffects), and a hidden remote body is zeroed
        // below every frame, so skip the repeated fills.
        if (cave.nonInteractive) continue;
        if (cave === player || !cave.root.visible || cave.state === "away") { memory.fill(0); gorillaMemory.fill(0); continue; }
        if (cave.camp.rolling) continue;
        if (!burning) { memory.fill(0); gorillaMemory.fill(0); continue; }
        const reach = panic.active ? FIRE_FLEE_CLEAR : FIRE_FLEE_REACH, feet = p.y - cave.baseY;
        let nearest = Infinity;
        for (let otherIndex = 0; otherIndex < members.length; otherIndex++) {
          const other = members[otherIndex];
          const at = other.index * 4;
          if (other === cave || !other.root.visible || !other.camp.burning) { memory[at + 3] = 0; continue; }
          const q = other.root.position, floor = other.camp.rolling ? other.camp.floor : q.y - other.baseY;
          const floorReach = Math.max(0.8, cave.bodyHeight * 0.65);
          if (Math.abs(feet - floor) > floorReach) { memory[at + 3] = 0; continue; }
          const distance = Math.hypot(p.x - q.x, p.z - q.z);
          const y = Math.max(feet, floor) + Math.min(cave.bodyHeight, other.bodyHeight) * 0.35;
          if (distance < reach && (!ctx.fireReachable || ctx.fireReachable(p.x, y, p.z, q.x, y, q.z))) {
            memory[at] = q.x; memory[at + 1] = q.z; memory[at + 2] = floor; memory[at + 3] = 1;
          } else if (memory[at + 3] && distance >= Math.max(FIRE_FLEE_CLEAR + FIRE_MEMORY_RELEASE, Math.hypot(p.x - memory[at], p.z - memory[at + 1]) + FIRE_MEMORY_RELEASE)) {
            // Running out of sight does not make a stationary fire safe; only a receding or dead source frees its memory.
            memory[at + 3] = 0;
          }
          if (!memory[at + 3]) continue;
          panic.remembered = true;
          const dx = p.x - memory[at], dz = p.z - memory[at + 1], rememberedDistance = Math.hypot(dx, dz);
          if (rememberedDistance >= FIRE_FLEE_CLEAR || Math.abs(feet - memory[at + 2]) > floorReach) continue;
          if (rememberedDistance < nearest) { nearest = rememberedDistance; panic.threat = other; }
          const weight = (FIRE_FLEE_CLEAR - rememberedDistance) / Math.max(0.04, rememberedDistance * rememberedDistance);
          panic.escapeX += dx * weight; panic.escapeZ += dz * weight;
        }
        const canFleeRage = gorillas && !cave.humanControlled && !cave.remoteControlled
          && !cave.puppet && !cave.grabbedBy && !cave.health.stunned && !cave.leap.thrown;
        if (gorillas) for (let otherIndex = 0; otherIndex < gorillas.length; otherIndex++) {
          const other = gorillas[otherIndex], at = otherIndex * 4;
          // Rage shares the remembered flee direction, never ignition or
          // drop-and-roll. runCamp stands resting NPCs and runs on grounded feet.
          const raging = canFleeRage && other.rage?.active;
          if (!other.active || !other.root.visible || !other.fire.burning && !raging) { gorillaMemory[at + 3] = 0; continue; }
          const q = other.root.position, floor = q.y;
          const floorReach = Math.max(0.8, Math.min(cave.bodyHeight, other.height) * 0.65);
          if (Math.abs(feet - floor) > floorReach) { gorillaMemory[at + 3] = 0; continue; }
          const distance = Math.hypot(p.x - q.x, p.z - q.z);
          const y = Math.max(feet, floor) + Math.min(cave.bodyHeight, other.height) * 0.35;
          if (distance < reach && (!ctx.fireReachable || ctx.fireReachable(p.x, y, p.z, q.x, y, q.z))) {
            gorillaMemory[at] = q.x; gorillaMemory[at + 1] = q.z; gorillaMemory[at + 2] = floor; gorillaMemory[at + 3] = 1;
          } else if (gorillaMemory[at + 3] && distance >= Math.max(FIRE_FLEE_CLEAR + FIRE_MEMORY_RELEASE,
            Math.hypot(p.x - gorillaMemory[at], p.z - gorillaMemory[at + 1]) + FIRE_MEMORY_RELEASE)) gorillaMemory[at + 3] = 0;
          if (!gorillaMemory[at + 3]) continue;
          panic.remembered = true;
          const dx = p.x - gorillaMemory[at], dz = p.z - gorillaMemory[at + 1], rememberedDistance = Math.hypot(dx, dz);
          if (rememberedDistance >= FIRE_FLEE_CLEAR || Math.abs(feet - gorillaMemory[at + 2]) > floorReach) continue;
          if (rememberedDistance < nearest) { nearest = rememberedDistance; panic.threat = other; }
          const weight = (FIRE_FLEE_CLEAR - rememberedDistance) / Math.max(0.04, rememberedDistance * rememberedDistance);
          panic.escapeX += dx * weight; panic.escapeZ += dz * weight;
        }
      }
    };
    const runPanic = (cave, dt) => {
      const c = cave.camp, panic = c.panic, p = cave.root.position;
      clearHeadLook(cave);
      if (panic.threat && Math.hypot(panic.escapeX, panic.escapeZ) > 1e-6) panic.heading = Math.atan2(panic.escapeX, panic.escapeZ);
      else if (c.burning && c.burnAge >= panic.turnAt) {
        panic.heading += (panic.rand() - 0.5) * 2.8;
        panic.turnAt = c.burnAge + 0.55 + panic.rand() * 0.8;
      }
      const tx = p.x + Math.sin(panic.heading) * 3, tz = p.z + Math.cos(panic.heading) * 3;
      let remaining = panic.speed * dt * (inBananas(cave) ? 0.5 : 1), moved = 0;
      // Physical substeps keep the fast run solid; direct targets deliberately bypass the path network.
      while (remaining > 1e-8) {
        const distance = walkToward(cave, tx, tz, remaining);
        if (!distance) break;
        remaining -= distance; moved += distance;
      }
      if (moved > 0) {
        panic.phase += moved * 5;
        walkPose(cave, panic.phase);
        p.y = groundY(cave);
        if (c.burning && !panic.threat && cave.avoidance.active) panic.heading = cave.root.rotation.y;
      } else standPose(cave);
      if (c.burning) {
        cave.parts.armR.rotation.x = -1.8 + Math.sin(panic.phase) * 0.3;
        cave.parts.armL.rotation.x = -1.8 - Math.sin(panic.phase) * 0.3;
      }
      cave.parts.snack.visible = cave.parts.gun.visible = false;
    };
    const dropRoll = (cave = player) => {
      if (!cave || !cave.camp.burning) return false;
      const c = cave.camp;
      if (c.rolling) return true;
      clearShoulder(cave);
      if (cave === player) elevatePlayer(0);
      if (cave.jet) {
        cave.jet.thrust = false;
        cave.jet.spending = false;
        cave.jet.power = 0;
        cave.jet.flame.visible = false;
      }
      cave.walk = null;
      releaseBuild(cave);
      cave.hop = cave.hopV = cave.cheer = cave.catchT = 0;
      cave.leap.vx = cave.leap.vz = 0;
      c.rolling = true;
      c.rollTime = 0;
      c.rollScorch.set(c.scorch);
      c.fadeTime = SOOT_SECONDS;
      c.x = cave.root.position.x; c.z = cave.root.position.z;
      c.floor = groundY(cave) - cave.baseY;
      c.heading = cave.root.rotation.y;
      math.quat.fromEuler(c.base, -Math.PI / 2, c.heading, 0);
      cave.root.quaternion = c.rotation;
      return true;
    };
    const blinkAtFire = (cave) => {
      // Sample on the simulation clock, even when a distant body skips a pose. Unequal intervals, no AI dice.
      const blink = (elapsed + cave.idleSeed * 12) % (9 + 3 * cave.idleSeed);
      if ((blink < 0.13 || blink >= 4.1 && blink < 4.23) && cave.parts.head.geometry === cave.headOpen) {
        cave.parts.head.geometry = cave.headClosed;
        cave.blinking = true;
      }
    };
    const runCamp = (cave, dt) => {
      cave.root.position.y += cave.restLower; cave.restLower = 0;
      const c = cave.camp, parts = cave.parts, p = cave.root.position;
      if (c.seat || c.rolling) clearHeadLook(cave);
      if (cave !== player && cave.root.visible && cave.state !== "away" && !c.rolling) {
        if (c.burning || c.panic.threat || c.panic.remembered) {
          if (c.seat && !standPlayer(cave)) return true;
          beginPanic(cave);
          if (grounded(cave)) {
            if (c.burning && c.burnAge >= c.reactionDelay) dropRoll(cave);
            else if (!c.burning && !c.panic.threat) { standPose(cave); return true; }
            else { runPanic(cave, dt); return true; }
          }
        } else if (c.panic.active && grounded(cave)) {
          finishPanic(cave);
        }
      }
      if (c.seat) {
        if (cave === player && !c.seat.lockMovement && Math.hypot(steer.x, steer.z) > 0.05 && standPlayer(cave, true) && !c.seat) return false;
        standPose(cave);
        if (cave.legForm) parts.legR.seatHeight = Math.max(0, cave.root.position.y - (c.seat.footFloor ?? c.seat.floor));
        if (c.seat.poseLegs) c.seat.poseLegs(parts, true);
        else if (c.seat.beanbag) poseSeatedLegs(parts, cave.legForm ? "seated" : "ground");
        else if (c.seat.ground) {
          poseSeatedLegs(parts, "ground");
          blinkAtFire(cave);
        }
        else if (c.seat.kind === "bench" || c.seat.kind === "chair" || parts.shinR && !c.seat.lying) {
          const low = parts.shinR && c.seat.sphereRoom === "planetarium" && !cave.legForm ||
            !cave.padLift && c.seat.y - (c.seat.footFloor ?? c.seat.floor) < cave.traits.height * (parts.shinR ? 0.23 : 0.3);
          poseSeatedLegs(parts, low ? "ground" : "seated");
        } else parts.legR.rotation.x = parts.legL.rotation.x = -Math.PI / 2;
        parts.armR.rotation.x = parts.armL.rotation.x = parts.shinR && !c.seat.lying ? BL.bodyFrameV2.restArm : -0.75;
        if (!c.seat.lying && !c.seat.ground && models.deepBody(cave)) {
          parts.armR.rotation.x = parts.armL.rotation.x = c.seat.counterHeight ? -.52 : -.45;
          if (c.seat.crank) {
            const angle = .22 * Math.cos(c.seat.crank.rotation.x);
            parts.legR.rotation.x -= angle;
            parts.legL.rotation.x += angle;
          }
        }
        // A modelled body lying in its seat has its elbows nearly straight, so its arms rest at its sides.
        if (cave.modelled) parts.forearmR.rotation.x = parts.forearmL.rotation.x = c.seat.lying ? -LYING_ELBOW : -cave.elbow.rest;
        parts.snack.visible = false;
        return true;
      }
      if (!c.rolling) return false;
      c.rollTime = Math.min(ROLL_SECONDS, c.rollTime + dt);
      const progress = c.rollTime / ROLL_SECONDS, cooled = progress * progress * (3 - 2 * progress);
      for (let i = 0; i < BODY_PARTS.length; i++) c.scorch[i] = lerp(c.rollScorch[i], Math.max(c.rollScorch[i], c.spread[i]), cooled);
      const angle = Math.sin(c.rollTime * 7) * 1.25, offset = Math.sin(c.rollTime * 7) * 0.35;
      const x = c.x + Math.cos(c.heading) * offset, z = c.z - Math.sin(c.heading) * offset;
      // Keep the sweep on clear ground: a wall or bench limits travel while the roll still puts flames out in place.
      if (flyable(p.x, p.z, x, z, c.floor + 0.02, Math.max(0.5, cave.bodyHeight * 0.35), cave)) { p.x = x; p.z = z; }
      p.y = c.floor + cave.traits.height * 0.26;
      math.quat.fromEuler(c.turn, 0, angle, 0);
      math.quat.multiply(c.rotation, c.base, c.turn);
      parts.legR.rotation.x = parts.legL.rotation.x = -0.65;
      parts.armR.rotation.x = parts.armL.rotation.x = -1.5;
      parts.snack.visible = false;
      // Plant the lowest part of the rotating body so wide shoulders do not sink into the floor mid-roll.
      BL.scene.updateWorld(cave.root, cave.root.parent ? cave.root.parent.world : undefined);
      let bottom = Infinity;
      for (const key of BODY_PARTS) {
        const part = parts[key], b = BL.scene.boundsOf(part.geometry), m = part.world;
        const center = m[1] * b.center[0] + m[5] * b.center[1] + m[9] * b.center[2] + m[13];
        const extent = (Math.abs(m[1]) * (b.max[0] - b.min[0]) + Math.abs(m[5]) * (b.max[1] - b.min[1]) + Math.abs(m[9]) * (b.max[2] - b.min[2])) * 0.5;
        bottom = Math.min(bottom, center - extent);
      }
      p.y += c.floor + 0.015 - bottom;
      if (c.rollTime === ROLL_SECONDS) {
        c.burning = c.rolling = false;
        c.fadeTime = SOOT_SECONDS;
        c.smokeTime = 3;
        c.cooldown = 1.2;
        c.puff = 0;
        cave.root.quaternion = null;
        cave.root.rotation.x = cave.root.rotation.z = 0;
        cave.root.rotation.y = c.heading;
        standPose(cave);
        p.y = groundY(cave);
        finishPanic(cave);
      }
      return true;
    };
    const updateFireSpread = (cave) => {
      const c = cave.camp;
      BL.scene.updateWorld(cave.root, cave.root.parent ? cave.root.parent.world : undefined);
      const front = cave.root.position.y - cave.baseY + (cave.visualHeight ?? cave.bodyHeight) * Math.min(1.05, 0.12 + c.burnAge * 0.09);
      for (let i = 0; i < BODY_PARTS.length; i++) {
        const part = cave.parts[BODY_PARTS[i]], b = BL.scene.boundsOf(part.geometry), m = part.world;
        const center = m[1] * b.center[0] + m[5] * b.center[1] + m[9] * b.center[2] + m[13];
        const extent = (Math.abs(m[1]) * (b.max[0] - b.min[0]) + Math.abs(m[5]) * (b.max[1] - b.min[1]) + Math.abs(m[9]) * (b.max[2] - b.min[2])) * 0.5;
        // Hands (index >= 4) catch from the legs after a short delay.
        const transfer = i >= 4 ? clamp((c.burnAge - 1) / 2, 0, 1) : 1;
        c.spread[i] = Math.max(c.spread[i], clamp((front - center + extent) / (extent * 2), 0, 1) * transfer);
      }
    };
    const fireView = (cave, out) => {
      let coverage = 0, ember = 0, soot = 0;
      if (cave) {
        const c = cave.camp, progress = c.rollTime / ROLL_SECONDS;
        const heat = c.burning ? (c.rolling ? 1 - progress * progress * (3 - 2 * progress) : 1) : 0;
        for (let i = 0; i < BODY_PARTS.length; i++) {
          coverage += c.spread[i] * heat;
          ember += c.spread[i] * (0.22 + 0.78 * c.burnTime[i] / EMBER_HEAT_SECONDS) * heat;
          soot += c.scorch[i];
        }
      }
      out.coverage = clamp(coverage / BODY_PARTS.length, 0, 1);
      out.ember = clamp(ember / BODY_PARTS.length, 0, 1);
      out.soot = clamp(soot / BODY_PARTS.length, 0, 1);
      return out;
    };
    const updateCampEffects = (cave, dt) => {
      const c = cave.camp;
      c.cooldown = Math.max(0, c.cooldown - dt);
      // Nothing hot: with fadeTime out the fade factor is exactly 0 and heat is 0 unlit, so every write below
      // only reproduces the zeros already on the parts, and the puff gate turns the same state away on its own.
      if (!c.burning && !c.rolling && c.fadeTime === 0 && c.smokeTime === 0) return;
      if (c.burning && !c.rolling) {
        c.burnAge += dt;
        updateFireSpread(cave);
      }
      const remaining = Math.max(0, c.fadeTime - (c.rolling ? 0 : dt)), fade = c.fadeTime > 0 ? remaining / c.fadeTime : 0;
      c.fadeTime = remaining;
      c.soot = 0;
      const progress = c.rollTime / ROLL_SECONDS;
      const heat = c.burning ? (c.rolling ? 1 - progress * progress * (3 - 2 * progress) : 1) : 0;
      for (let i = 0; i < BODY_PARTS.length; i++) {
        if (c.burning && !c.rolling && c.spread[i] > 0) c.burnTime[i] = Math.min(EMBER_HEAT_SECONDS, c.burnTime[i] + dt);
        c.scorch[i] *= fade;
        const part = cave.parts[BODY_PARTS[i]];
        part.scorch = c.scorch[i];
        // Each limb heats from when the fire front reaches it; older flames brighten, then cool into char in a roll.
        const temperature = 0.22 + 0.78 * c.burnTime[i] / EMBER_HEAT_SECONDS;
        part.ember = c.spread[i] * temperature * heat * (0.96 + Math.sin(elapsed * 11 + cave.phase + i * 1.7) * 0.025 + Math.sin(elapsed * 23 + i) * 0.015);
        // Fixed head surfaces such as the gas mask share the head's heat and char; what is worn on the face anchor
        // (Cloud Hopper's goggles) does not.
        if (part === cave.parts.head) for (const child of part.children) {
          if (child === cave.parts.face) continue;
          child.ember = part.ember;
          child.scorch = part.scorch;
        }
        const fingers = part === cave.parts.armR ? cave.parts.fingersR : part === cave.parts.armL ? cave.parts.fingersL : null;
        if (fingers) { fingers.ember = part.ember; fingers.scorch = part.scorch; }
        if (fingers && cave.modelled) { const fore = fingers.parent; fore.ember = part.ember; fore.scorch = part.scorch; }
        c.soot = Math.max(c.soot, c.scorch[i]);
      }
      c.smokeTime = Math.max(0, c.smokeTime - dt);
      if (!c.burning && c.smokeTime === 0 || !cave.root.visible || dt === 0) return;
      c.puff -= dt;
      if (c.puff > 0) return;
      c.puff = c.burning ? 0.08 : 0.2;
      BL.scene.updateWorld(cave.root, cave.root.parent ? cave.root.parent.world : undefined);
      let total = 0;
      for (let i = 0; i < BODY_PARTS.length; i++) total += c.spread[i];
      const count = c.burning ? Math.ceil(4 * (c.rolling ? 1 - c.rollTime / ROLL_SECONDS : 1)) : 0;
      for (let i = 0; i < count + 1; i++) {
        // Emit from the reached surfaces of the real limbs; their world transforms keep flames attached while moving.
        let pick = Math.random() * total, index = BODY_PARTS.length - 1;
        for (let j = 0; j < BODY_PARTS.length; j++) {
          pick -= c.spread[j];
          if (pick < 0) { index = j; break; }
        }
        const part = cave.parts[BODY_PARTS[index]], b = BL.scene.boundsOf(part.geometry), m = part.world;
        const side = Math.random() < 0.5, edge = Math.random() < 0.5 ? -1 : 1;
        const x = side ? b.center[0] + edge * ((b.max[0] - b.min[0]) * 0.5 + 0.035) : lerp(b.min[0], b.max[0], Math.random());
        const y = lerp(b.min[1], b.max[1], Math.random() * c.spread[index]);
        const z = side ? lerp(b.min[2], b.max[2], Math.random()) : b.center[2] + edge * ((b.max[2] - b.min[2]) * 0.5 + 0.035);
        const wx = m[0] * x + m[4] * y + m[8] * z + m[12], wy = m[1] * x + m[5] * y + m[9] * z + m[13], wz = m[2] * x + m[6] * y + m[10] * z + m[14];
        if (i < count) ctx.fx.spawnParticle(BURN_FLAMES[i % 2], wx, wy, wz, (Math.random() - 0.5) * 0.2, 0.5 + Math.random() * 0.5, (Math.random() - 0.5) * 0.2, 0.45, 2, -0.2, -Infinity);
        else ctx.fx.spawnParticle(BURN_SMOKE, wx, wy + 0.12, wz, (Math.random() - 0.5) * 0.25, 0.6, (Math.random() - 0.5) * 0.25, 1.2, 0.5, -0.15, -Infinity);
      }
    };
    const updateFireContacts = () => {
      let burning = false;
      // Passive NPCs neither spread nor catch fire: no bounds, sources or targets.
      for (let i = 0; i < members.length; i++) if (!members[i].nonInteractive && members[i].root.visible && members[i].camp.burning) { burning = true; break; }
      if (!burning) return;
      for (let caveIndex = 0; caveIndex < members.length; caveIndex++) {
        const cave = members[caveIndex];
        const c = cave.camp, p = cave.root.position, b = c.contactBounds;
        if (cave.nonInteractive) { c.contactBurning = false; continue; }
        c.contactBurning = c.burning;
        if (!cave.root.visible || cave.state === "away") continue;
        if (!cave.root.quaternion) {
          // 0.38 half-extent matches the standing collision body, head clearance included.
          b[0] = p.x - 0.38; b[1] = p.y - cave.baseY; b[2] = p.z - 0.38;
          b[3] = p.x + 0.38; b[4] = b[1] + cave.bodyHeight; b[5] = p.z + 0.38;
        } else {
          BL.scene.updateWorld(cave.root, cave.root.parent ? cave.root.parent.world : undefined);
          b[0] = b[1] = b[2] = Infinity;
          b[3] = b[4] = b[5] = -Infinity;
          for (const key of BODY_PARTS) {
            const part = cave.parts[key], bounds = BL.scene.boundsOf(part.geometry), m = part.world;
            for (let axis = 0; axis < 3; axis++) {
              const center = m[axis] * bounds.center[0] + m[axis + 4] * bounds.center[1] + m[axis + 8] * bounds.center[2] + m[axis + 12];
              const extent = (Math.abs(m[axis]) * (bounds.max[0] - bounds.min[0]) + Math.abs(m[axis + 4]) * (bounds.max[1] - bounds.min[1]) + Math.abs(m[axis + 8]) * (bounds.max[2] - bounds.min[2])) * 0.5;
              b[axis] = Math.min(b[axis], center - extent);
              b[axis + 3] = Math.max(b[axis + 3], center + extent);
            }
          }
        }
      }
      for (let sourceIndex = 0; sourceIndex < members.length; sourceIndex++) {
        const source = members[sourceIndex];
        if (!source.root.visible || !source.camp.contactBurning) continue;
        const a = source.camp.contactBounds;
        for (let targetIndex = 0; targetIndex < members.length; targetIndex++) {
          const target = members[targetIndex];
          if (source === target || target.nonInteractive || !target.root.visible || target.state === "away" || target.camp.burning || target.camp.cooldown > 0) continue;
          const b = target.camp.contactBounds;
          if (a[1] > b[4] + 0.06 || b[1] > a[4] + 0.06) continue;
          if (!source.root.quaternion && !target.root.quaternion) {
            // A blocked substep stops just outside the collision radius; 0.81 lets the flame fringe still transfer fire.
            if (Math.hypot(source.root.position.x - target.root.position.x, source.root.position.z - target.root.position.z) > 0.81) continue;
          } else if (Math.hypot(Math.max(0, a[0] - b[3], b[0] - a[3]), Math.max(0, a[2] - b[5], b[2] - a[5])) > 0.06) continue;
          const y = (Math.max(a[1], b[1]) + Math.min(a[4], b[4])) * 0.5;
          if (ctx.fireReachable && !ctx.fireReachable((a[0] + a[3]) * 0.5, y, (a[2] + a[5]) * 0.5, (b[0] + b[3]) * 0.5, y, (b[2] + b[5]) * 0.5)) continue;
          ignite(target);
        }
      }
    };
    // Give both elbows a resting bend independent of the previous weapon.
    // Lying on a side, reach the lower arm forward and fold the upper over it.
    const shellRest = (cave, left, right, back) => {
      const parts = cave.parts, pose = cave.traits.shell.sleep, side = left + right;
      parts.armL.rotation.x = pose.back * back + pose.lower * left + pose.upper * right;
      parts.armR.rotation.x = pose.back * back + pose.lower * right + pose.upper * left;
      parts.armL.rotation.z = pose.spread * (1 - side) - pose.fold * right;
      parts.armR.rotation.z = -pose.spread * (1 - side) + pose.fold * left;
      parts.forearmL.rotation.x = pose.elbow - pose.bend * right;
      parts.forearmR.rotation.x = pose.elbow - pose.bend * left;
      restHands(parts);
    };
    const sleepParts = (cave, k) => {
      clearHeadLook(cave);
      const parts = cave.parts, travel = cave.bedTravel;
      parts.armR.quaternion = parts.armL.quaternion = null;
      parts.armR.rotation.y = parts.armL.rotation.y = 0;
      math.quat.fromEuler(parts.fingersR.quaternion, 0, Math.PI, 0);
      math.quat.fromEuler(parts.fingersL.quaternion, 0, Math.PI, 0);
      parts.armR.position.x = lerp(cave.sleepParts.armRX, travel.armRX, k);
      parts.armL.position.x = lerp(cave.sleepParts.armLX, travel.armLX, k);
      parts.armR.rotation.x = parts.armL.rotation.x = lerp(-0.2, 0, k);
      parts.armR.rotation.z = lerp(-0.12, travel.armRZ, k);
      parts.armL.rotation.z = lerp(0.12, travel.armLZ, k);
      if (cave.modelled) parts.forearmR.rotation.x = parts.forearmL.rotation.x = -travel.elbow;
      const bag = cave.bedroll.interior?.sleepSeat;
      if (!bag && shellRig(cave)) shellRest(cave, k, 0, 0);
      if (bag && cave.legForm) parts.legR.seatHeight = bag.y - bag.floor + cave.traits.height * .08;
      poseSeatedLegs(parts, bag && k > .5 ? (cave.legForm ? "seated" : "ground") : "stand");
      parts.legR.rotation.z = parts.legL.rotation.z = 0;
      setVec(parts.head.position, cave.sleepParts.headX, cave.sleepParts.headY, cave.sleepParts.headZ);
      parts.head.rotation.x = 0;
      parts.head.rotation.y = travel.headYaw * k;
      if (bag) {
        if (!cave.legForm || k <= .5) parts.legR.rotation.x = parts.legL.rotation.x = -Math.PI / 2 * k;
        lounge(cave, bag, k);
      }
    };
    const updateSleepHead = (cave) => {
      const p = cave.root.position, head = cave.parts.head.position;
      const offset = cave.parts.head.poseOffset;
      math.quat.rotateVec(MUZZLE, cave.sleepRotation, head.x, head.y + (offset?.y || 0) + cave.traits.height * 3.5 / 16, head.z + (offset?.z || 0));
      setVec(cave.sleepHead, p.x + MUZZLE[0], p.y + MUZZLE[1], p.z + MUZZLE[2]);
    };
    const fitSleepPose = (cave, pose) => {
      clearHeadLook(cave);
      BL.characterAura.restGills(cave);
      const travel = cave.bedTravel, bed = cave.bedroll, r = cave.root;
      const px = r.position.x, py = r.position.y, pz = r.position.z, ax = cave.parts.armR.position.x, bx = cave.parts.armL.position.x;
      const az = cave.parts.armR.rotation.z, bz = cave.parts.armL.rotation.z, side = pose === "left" || pose === "right";
      travel.headYaw = 0;
      travel.armRX = cave.sleepParts.armRX; travel.armLX = cave.sleepParts.armLX;
      if (bed.interior?.sleepingBag) {
        // Keep the lower rest ID and a single existing wire pose. Each
        // viewer fits that pose to the beanbag instead of a mattress.
        travel.pose = "back";
        travel.armRZ = -.12; travel.armLZ = .12; travel.elbow = LYING_ELBOW;
        travel.pitch = travel.compression = 0;
        travel.restY = bed.interior.sleepSeat.y - bed.y + cave.traits.height * .08;
        travel.restZ = bed.interior.bagZ;
        math.quat.fromAxisAngle(cave.sleepTargetRotation, 0, 1, 0, bed.node.rotation.y);
        r.quaternion = cave.sleepRotation;
        return;
      }
      travel.armRZ = side ? 0.35 : 0; travel.armLZ = -travel.armRZ;
      // Set before the body is measured, so what held the weapons never props it off the bed. On its side, where the arms
      // come across it, the elbows bend until the fists rest in front of it and not in it.
      travel.elbow = side && cave.modelled ? cave.elbow.clear : LYING_ELBOW;
      sleepParts(cave, 1);
      r.quaternion = null;
      setVec(r.position, 0, 0, 0);
      if (pose === "left") setVec(r.rotation, 0, Math.PI / 2, -Math.PI / 2);
      else if (pose === "right") setVec(r.rotation, 0, -Math.PI / 2, Math.PI / 2);
      else if (pose === "stomach") setVec(r.rotation, Math.PI / 2, Math.PI, 0);
      else setVec(r.rotation, -Math.PI / 2, 0, 0);
      math.quat.fromEuler(SLEEP_BASE, r.rotation.x, r.rotation.y, r.rotation.z);
      const rigid = shellRig(cave);
      if (rigid) {
        shellRest(cave, +(pose === "left"), +(pose === "right"), +(pose === "back"));
        // One rigid shell from crown to hips. Centre its full length on the
        // sheet and support the lowest mesh without moving the head or arms.
        const sleep = cave.traits.shell.sleep;
        travel.pitch = bed.outdoor ? 0 : side ? sleep.sidePitch : sleep.backPitch;
        measureSleepPitch(cave, travel.pitch);
        travel.restZ = bed.outdoor ? 0 : sleep.offset * bed.sleep.depth;
        travel.compression = bed.outdoor ? 0 : SLEEP_COMPRESSION;
        travel.restY = (bed.outdoor ? 0.03 : bed.sleep.surface - travel.compression) - Math.min(SLEEP_BOUNDS.min, SLEEP_BOUNDS.headMin);
        if (!bed.outdoor) travel.restY += Math.max(0, bed.sleep.pillowTop - SLEEP_COMPRESSION * 0.6 - pillowMinimum(cave, bed, true));
      } else measureSleepPitch(cave, 0);
      if (bed.outdoor || rigid) {
        if (!rigid) {
          // Bare rock supports the whole body without a pillow.
          travel.pitch = travel.restZ = travel.compression = 0;
          travel.restY = 0.03 - Math.min(SLEEP_BOUNDS.min, SLEEP_BOUNDS.headMin);
        }
        math.quat.fromAxisAngle(SLEEP_TILT, 0, 1, 0, bed.node.rotation.y);
        math.quat.multiply(cave.sleepTargetRotation, SLEEP_TILT, cave.sleepTargetRotation);
        setVec(r.position, px, py, pz);
        cave.parts.armR.position.x = ax; cave.parts.armL.position.x = bx;
        cave.parts.armR.rotation.z = az; cave.parts.armL.rotation.z = bz;
        r.quaternion = cave.sleepRotation;
        travel.pose = pose;
        return;
      }
      // If a face or mask would pass through the mattress, try resting on a cheek
      // before tilting the whole body. Turn at the neck without moving the joint.
      if (pose === "stomach" && SLEEP_BOUNDS.min - SLEEP_BOUNDS.headMin > bed.sleep.surface - SLEEP_COMPRESSION) {
        const straight = SLEEP_BOUNDS.headMin;
        cave.parts.head.rotation.y = Math.PI * 5 / 12;
        measureSleepPitch(cave, 0);
        if (SLEEP_BOUNDS.headMin > straight) travel.headYaw = cave.parts.head.rotation.y;
        else {
          cave.parts.head.rotation.y = 0;
          measureSleepPitch(cave, 0);
        }
      }
      // Leave room for a deep body's crown in every roll, including the pillow contact solve.
      const pillowZ = bed.sleep.pillowZ + (models.deepBody(cave) ? 0.4 : 0);
      let pitch = 0;
      if (side) {
        // Neck and legs share one rigid body transform; solve pitch from the real pillow face and supporting foot.
        // The broader shoulder/side may compress the mattress between those ends.
        let lo = -Math.PI / 6, hi = Math.PI / 6;
        for (let i = 0; i < 20; i++) {
          pitch = (lo + hi) / 2;
          measureSleepPitch(cave, pitch);
          travel.restY = bed.sleep.surface - SLEEP_COMPRESSION - SLEEP_BOUNDS.feetMin;
          math.quat.rotateVec(MUZZLE, cave.sleepTargetRotation, cave.sleepParts.headX, cave.sleepParts.headY + cave.traits.height * 3.5 / 16, cave.sleepParts.headZ);
          travel.restZ = pillowZ - MUZZLE[2];
          const rest = bed.sleep.pillowTop - SLEEP_COMPRESSION * 0.6;
          if (pillowMinimum(cave, bed, true, rest) < rest) lo = pitch;
          else hi = pitch;
        }
        pitch = hi;
      } else if (SLEEP_BOUNDS.feetMin > flatSupport()) {
        let lo = 0, hi = Math.PI / 3;
        for (let i = 0; i < 20; i++) {
          pitch = (lo + hi) / 2;
          measureSleepPitch(cave, pitch);
          if (SLEEP_BOUNDS.feetMin > flatSupport()) lo = pitch;
          else hi = pitch;
        }
        pitch = hi;
      }
      measureSleepPitch(cave, pitch);
      travel.pitch = pitch;
      travel.restY = bed.sleep.surface - SLEEP_COMPRESSION - (side ? SLEEP_BOUNDS.feetMin : Math.min(SLEEP_BOUNDS.feetMin, flatSupport()));
      // Centre the head over the pillow without shifting it relative to the shoulders.
      const q = cave.sleepTargetRotation;
      math.quat.rotateVec(MUZZLE, q, cave.sleepParts.headX, cave.sleepParts.headY + cave.traits.height * 3.5 / 16, cave.sleepParts.headZ);
      travel.restZ = pillowZ - MUZZLE[2];
      travel.compression = SLEEP_COMPRESSION;
      if (side) {
        // Left pose rests armL: the lower arm hugs the torso instead of driving its shoulder through the mattress.
        const arm = pose === "left" ? cave.parts.armL : cave.parts.armR;
        SLEEP_BOUNDS.min = Infinity;
        measureSleeper(arm, false, cave.parts.head);
        const tuck = Math.max(0, bed.sleep.surface - SLEEP_DEEP_COMPRESSION - travel.restY - SLEEP_BOUNDS.min) / Math.cos(pitch);
        if (pose === "left") arm.position.x = travel.armLX -= tuck;
        else arm.position.x = travel.armRX += tuck;
        measureSleepPitch(cave, pitch);
        travel.compression = Math.max(SLEEP_COMPRESSION, bed.sleep.surface - travel.restY - Math.min(SLEEP_BOUNDS.min, SLEEP_BOUNDS.headMin));
      }
      math.quat.fromAxisAngle(SLEEP_TILT, 0, 1, 0, bed.node.rotation.y);
      math.quat.multiply(q, SLEEP_TILT, q);
      setVec(r.position, px, py, pz);
      cave.parts.armR.position.x = ax; cave.parts.armL.position.x = bx;
      cave.parts.armR.rotation.z = az; cave.parts.armL.rotation.z = bz;
      r.quaternion = cave.sleepRotation;
      travel.pose = pose;
    };
    const lieDown = (cave) => {
      const travel = cave.bedTravel, r = cave.root;
      travel.fromX = r.position.x; travel.fromY = r.position.y; travel.fromZ = r.position.z; travel.fromYaw = r.rotation.y;
      resetPose(cave);
      cave.parts.club.visible = false;
      for (const node of cave.sleepParts.equipment) node.visible = false;
      if (cave.bedroll.outdoor) for (const model of cave.magazineModels) if (model) model.node.visible = false;
      stopBurst(cave);
      stopReload(cave, true);
      putBedWeapons(cave);
      math.quat.fromEuler(cave.sleepFromRotation, 0, travel.fromYaw, 0);
      math.quat.copy(cave.sleepRotation, cave.sleepFromRotation);
      fitSleepPose(cave, "left");
      sleepParts(cave, 0);
      travel.mode = "lie";
      travel.phase = 0;
      travel.route = null;
      travel.roll = 1;
      updateSleepHead(cave);
    };
    const turnSleep = (cave, pose) => {
      if (cave.bedroll.interior?.sleepingBag) return;
      clearHeadLook(cave);
      const travel = cave.bedTravel;
      if (travel.pose === pose) return;
      travel.fromX = cave.root.position.x; travel.fromY = cave.root.position.y; travel.fromZ = cave.root.position.z;
      travel.fromHeadYaw = cave.parts.head.rotation.y;
      travel.fromArmRX = cave.parts.armR.position.x; travel.fromArmLX = cave.parts.armL.position.x; travel.fromCompression = travel.compression;
      travel.fromArmRZ = cave.parts.armR.rotation.z; travel.fromArmLZ = cave.parts.armL.rotation.z;
      if (cave.modelled) travel.fromElbow = -cave.parts.forearmR.rotation.x;
      math.quat.copy(cave.sleepFromRotation, cave.sleepRotation);
      travel.fromPose = travel.pose;
      fitSleepPose(cave, pose);
      travel.roll = 0;
    };
    const playerBody = (other) => other === player || other.humanControlled || other.remoteControlled;
    const shoulderNeighbor = (cave, other) => {
      if (cave.nonInteractive || other.nonInteractive) return false;
      if (other === cave || !other.root.visible || other.state === "away" || other.root.quaternion || other.camp.seat) return false;
      const feet = cave.root.position.y - cave.baseY, floor = other.root.position.y - other.baseY;
      return feet < floor + other.bodyHeight - 0.05 && feet + cave.bodyHeight > floor + 0.05 && Math.abs(feet - floor) < STEP;
    };
    const outsideNeighbor = (cave, body) => {
      const feet = cave.root.position.y - cave.baseY;
      // A rider on the top is touching, not overlapping; root/baseY arithmetic can differ by a few ulps.
      return feet < body.y + (body.height || ctx.outsideActorHeight) - 1e-7 && feet + cave.bodyHeight > body.y + 1e-7;
    };
    const snapshotTraffic = (cave) => {
      const traffic = cave.traffic, travel = cave.bedTravel, work = cave.work, p = cave.root.position;
      traffic.moving = false;
      // A fixed meadow leg has no peers to prepare for.
      if (fixedTrip(cave)) {
        traffic.waiting = traffic.yielding = false;
        traffic.leader = traffic.crossing = null;
        return;
      }
      if (cave === player || !cave.root.visible || cave.grabbedBy || cave.camp.seat || cave.camp.panic.active || cave.hop > 0 || cave.hopV > 0) return;
      let target = null;
      if (cave.roofEscape.active) { traffic.tx = traffic.tz = 0; traffic.moving = true; }
      else if (travel.mode === "walk") target = travel.route[travel.index];
      else if (!travel.mode && (cave.state === "working" || cave.state === "chilling")) {
        if (cave.walk) { traffic.tx = cave.walk.tx; traffic.tz = cave.walk.tz; traffic.moving = true; }
        else if (workSites && cave.state === "working") {
          if (work.phase === "outbound" || work.phase === "return") target = work.index >= 0 ? workSites[work.site].route[work.index] : cave.slot;
          else if (work.phase === "station") target = work.position;
        }
      }
      if (target) { traffic.tx = target.x; traffic.tz = target.z; traffic.moving = true; }
      if (!traffic.moving) return;
      let dx = traffic.tx - p.x, dz = traffic.tz - p.z;
      traffic.distance = Math.hypot(dx, dz);
      const path = cave.pathing;
      const detour = cave.avoidance.detour;
      if (detour.site >= 0 && detour.goalX === traffic.tx && detour.goalZ === traffic.tz) {
        dx = detour.x - p.x; dz = detour.z - p.z;
      } else if (cave.state === "working" && path && path.tx === traffic.tx && path.tz === traffic.tz && path.index < path.count) {
        dx = path.targetX - p.x; dz = path.targetZ - p.z;
      }
      const length = Math.hypot(dx, dz);
      traffic.moving = length > 1e-6;
      traffic.speed = cave.roofEscape.active ? RUSH_SPEED : cave.walk ? cave.walk.speed : travel.mode === "walk" ? 2 : RUSH_SPEED;
      if (traffic.moving) { traffic.fx = dx / length; traffic.fz = dz / length; }
    };
    const waitingFor = (other, cave) => {
      // Following and crossing share one wait graph. Never close a cycle,
      // including a worker queue whose leader is yielding back to its tail.
      for (let depth = 0; other && depth < crewList.length; depth++) {
        if (other === cave) return true;
        const traffic = other.traffic;
        other = traffic.waiting ? traffic.leader || traffic.crossing : null;
      }
      return false;
    };
    const following = (cave, other, gap) => {
      const a = cave.traffic, b = other.traffic;
      // Once recovery has found a safe step, let the shoulder pass finish
      // instead of immediately joining the same oscillating queue again.
      if (cave.progress.escaped || cave.shoulder.phase && cave.shoulder.other === other
        || playerBody(other) || !b.moving || !shoulderNeighbor(cave, other) || waitingFor(other, cave)) return false;
      // A yielding nonworker is stationary traffic, not the leader of a worker
      // queue. Following it can close a cycle with the worker it yielded to.
      if (cave.state === "working" && other.state !== "working" && (b.waiting || b.crossing === cave || a.fx * b.fx + a.fz * b.fz < 0.95)) return false;
      const sameGoal = Math.hypot(a.tx - b.tx, a.tz - b.tz) <= 0.8;
      if (a.fx * b.fx + a.fz * b.fz < (sameGoal && a.leader === other ? -0.2 : sameGoal ? 0.7 : 0.85)) return false;
      const dx = other.shoulder.snapX - cave.shoulder.snapX, dz = other.shoulder.snapZ - cave.shoulder.snapZ;
      const along = dx * a.fx + dz * a.fz, across = dx * a.fz - dz * a.fx;
      // Equal progress has one deterministic leader. A stopped follower never
      // makes its leader yield back, even when both start shoulder to shoulder.
      if (along < -0.08 || sameGoal && b.distance > a.distance + 0.05
        || (sameGoal ? Math.abs(b.distance - a.distance) <= 0.05 : Math.abs(along) <= 0.08) && other.index > cave.index) return false;
      return Math.abs(across) < 0.85 && along < gap;
    };
    const crossingSoon = (cave, other, holding = false) => {
      const a = cave.traffic, b = other.traffic;
      if (cave.progress.escaped || cave.shoulder.phase && cave.shoulder.other === other
        || playerBody(other) || !b.moving || !shoulderNeighbor(cave, other) || waitingFor(other, cave)) return false;
      const workerFirst = cave.state !== "working" && other.state === "working";
      if (cave.state === "working" && other.state !== "working" || !workerFirst && other.index >= cave.index) return false;
      const dot = a.fx * b.fx + a.fz * b.fz;
      const dx = other.shoulder.snapX - cave.shoulder.snapX, dz = other.shoulder.snapZ - cave.shoulder.snapZ;
      if (dx * dx + dz * dz > (workerFirst ? 20.25 : 9)) return false;
      if (workerFirst && holding) {
        // Once waiting, let the worker's shoulders pass the crossing before
        // stepping back into its lane. A turn away releases the wait too.
        return dx * b.fx + dz * b.fz < 0.95 && Math.abs(dx * b.fz - dz * b.fx) < 2.5;
      }
      if (dot < (workerFirst ? -0.94 : -0.7) || dot > (workerFirst ? 0.94 : 0.7)) return false;
      const vx = b.fx * b.speed - a.fx * a.speed, vz = b.fz * b.speed - a.fz * a.speed;
      const closing = dx * vx + dz * vz, speed2 = vx * vx + vz * vz;
      if (closing >= 0 || speed2 < 1e-6) return false;
      const time = Math.min(workerFirst ? 1.1 : 0.65, -closing / speed2), gap = workerFirst ? 1.05 : 0.8;
      // Workers have priority independent of roster order. Look far enough
      // ahead to stop a crossing walker before it occupies the working lane.
      return (dx + vx * time) ** 2 + (dz + vz * time) ** 2 < gap * gap;
    };
    const spaceWalker = (cave) => {
      const traffic = cave.traffic;
      if (cave.nonInteractive) { traffic.waiting = traffic.yielding = false; traffic.leader = traffic.crossing = null; return; }
      traffic.yielding = !!(traffic.moving && ctx.npcYieldAhead && ctx.npcYieldAhead(cave, traffic.fx, traffic.fz));
      if (traffic.yielding) { traffic.waiting = true; traffic.leader = traffic.crossing = null; return; }
      if (!traffic.moving) { traffic.waiting = false; traffic.leader = traffic.crossing = null; return; }
      if (traffic.crossing && crossingSoon(cave, traffic.crossing, true)) { traffic.waiting = true; traffic.leader = null; return; }
      traffic.crossing = null;
      if (cave.state !== "working") for (let otherIndex = 0; otherIndex < crewList.length; otherIndex++) {
        const other = crewList[otherIndex];
        if (other.state === "working" && crossingSoon(cave, other)) {
          traffic.crossing = other; traffic.waiting = true; traffic.leader = null; return;
        }
      }
      if (traffic.leader && following(cave, traffic.leader, FOLLOW_RELEASE)) { traffic.waiting = true; return; }
      traffic.leader = null;
      for (let otherIndex = 0; otherIndex < crewList.length; otherIndex++) {
        const other = crewList[otherIndex];
        if (!following(cave, other, FOLLOW_GAP)) continue;
        traffic.leader = other; break;
      }
      // Separate stop and resume distances let a full gap open without
      // stop/start flicker around one boundary; branching releases immediately.
      traffic.waiting = !!traffic.leader;
      if (!traffic.waiting) for (let otherIndex = 0; otherIndex < crewList.length; otherIndex++) {
        const other = crewList[otherIndex];
        if (crossingSoon(cave, other)) { traffic.crossing = other; traffic.waiting = true; break; }
      }
    };
    // One swept gap, used by every walker on the island. Already inside it and
    // moving apart is allowed, so a crowd unpicks itself instead of locking.
    // Every body the scene walks that is not on the roster: the Agent and any it
    // has called in. One array, rebuilt only when that crowd changes.
    const spotOccupied = (cave, x, y, z, nearby = false) => {
      if (cave.nonInteractive) return false;
      for (let i = 0; i < crewList.length; i++) {
        const other = crewList[i], p = other.root.position, floor = p.y - other.baseY;
        if (other.nonInteractive) continue;
        const gap = Math.max(SHOULDER_GAP, cave.bodyRadius + other.bodyRadius), distance = Math.hypot(x - p.x, z - p.z);
        if (other !== cave && (cave === player || !playerBody(other)) && other.root.visible && y < floor + other.bodyHeight && y + cave.bodyHeight > floor
          && distance < gap && (!nearby || Math.hypot(cave.root.position.x - x, cave.root.position.z - z) < Math.max(1.5, gap + distance + 0.15))) return true;
      }
      return false;
    };
    // `soft`: the driven Ooga on foot, which presses into another player's gap (`PUSH_DEPTH`) and through the one it
    // is walking through (`pushThrough`), noting the player that held it off (`pushBlock`).
    const outsideClear = (fromX, fromZ, x, z, y, height, radius = 0, npc = false, players = false, soft = false) => {
      if (passiveNpcs && npc) return true;
      const bodies = ctx.outsideActors && ctx.outsideActors();
      if (!bodies) return true;
      for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        if (body.nonInteractive || passiveNpcs && !body.player || npc && body.player || players && !body.player) continue;
        if (y >= body.y + (body.height || ctx.outsideActorHeight) || y + height <= body.y) continue;
        const pushing = soft && body.player;
        if (pushing && pushThrough !== null && bodyKey(body) === pushThrough) continue;
        if (!gapClear(fromX, fromZ, x, z, body, Math.max(OUTSIDE_GAP, (body.radius || 0) + radius) * (pushing ? PUSH_DEPTH : 1))) {
          if (pushing) pushBlock = body;
          return false;
        }
      }
      return true;
    };
    // The push between players (`PUSH_DEPTH`): the player that last held the driven Ooga off, the one it is walking
    // through, and how long it has pushed without getting anywhere. Remote bodies' slots are reused, so a body is
    // known by its player's id.
    let pushBlock = null, pushThrough = null, pushStall = 0;
    const bodyKey = (body) => body.id === null || body.id === undefined ? body : body.id;
    // After a step on foot that wanted `want` metres: held off by a player and barely moving, the push runs on, and
    // once it has run `PUSH_PATIENCE` the driven Ooga walks through that player.
    const pushOn = (want, fromX, fromZ, dt) => {
      const p = player.root.position;
      if (pushBlock && Math.hypot(p.x - fromX, p.z - fromZ) < want * 0.3) {
        pushStall += dt;
        if (pushStall >= PUSH_PATIENCE) { pushThrough = bodyKey(pushBlock); pushStall = 0; }
      } else pushStall = 0;
      pushBlock = null;
    };
    // The driven Ooga moved by someone else, a step at a time, only where it could walk and never off a drop.
    const shove = (cave, dx, dz) => {
      const p = cave.root.position, steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / PLAYER_STEP));
      dx /= steps; dz /= steps;
      let moved = false;
      for (let i = 0; i < steps; i++) {
        const feet = p.y - cave.baseY, x = p.x + dx, z = p.z + dz;
        if (!canStep(cave, false, p.x, p.z, x, z) || Math.abs(groundAt(x, z, feet, feet, cave) - feet) > STEP) break;
        p.x = x; p.z = z; p.y = groundY(cave);
        moved = true;
      }
      return moved;
    };
    // Another player in the driven Ooga's gap moves it out, straight away from them or else to one side, unless it is
    // walking into them (it is the one pushing, and they give way on their own page) or the scene holds it in place
    // (`holdsPlace`). The player it walked through is let go once it is clear of them.
    const giveWay = (cave, dt) => {
      const bodies = ctx.outsideActors && ctx.outsideActors();
      if (!bodies) return;
      const p = cave.root.position, walking = Math.hypot(steer.x, steer.z) > 0.05;
      let ox = 0, oz = 0, through = false;
      for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        if (!body.player || body.nonInteractive || !outsideNeighbor(cave, body)) continue;
        const gap = Math.max(OUTSIDE_GAP, (body.radius || 0) + cave.bodyRadius);
        let dx = p.x - body.x, dz = p.z - body.z;
        const d = Math.hypot(dx, dz);
        if (d >= gap) continue;
        if (pushThrough !== null && bodyKey(body) === pushThrough) through = true;
        if (walking && steer.x * dx + steer.z * dz < 0) continue;
        if (d > 1e-4) { dx /= d; dz /= d; }
        else {
          // Squarely on top: on along the way they last moved, or else back the way this one faces.
          const m = Math.hypot(body.dx, body.dz);
          if (m > 1e-6) { dx = body.dx / m; dz = body.dz / m; }
          else { dx = -Math.sin(cave.root.rotation.y); dz = -Math.cos(cave.root.rotation.y); }
        }
        ox += dx * (gap - d); oz += dz * (gap - d);
      }
      if (!through) pushThrough = null;
      const want = Math.hypot(ox, oz);
      if (want < 1e-4 || cave.hop > 0 || cave.hopV > 0 || cave.root.quaternion || ctx.holdsPlace && ctx.holdsPlace(cave)) return;
      const step = Math.min(want, PUSH_SPEED * dt), ux = ox / want * step, uz = oz / want * step;
      if (!shove(cave, ux, uz) && !shove(cave, -uz, ux)) shove(cave, uz, -ux);
    };
    // Another player's body is solid from above too: its top holds the driven Ooga anywhere the gap above would hold
    // it off from the side, so it never comes down inside the body. A scene with character support adds this to its
    // own (`groundAt`); NPCs pass through players, so they never stand on one.
    const outsideSupportAt = (cave, x, z, y, rise) => {
      const bodies = cave && cave === player && ctx.outsideActors ? ctx.outsideActors() : null;
      let floor = -Infinity;
      if (bodies) for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i], top = body.y + (body.height || ctx.outsideActorHeight), gap = Math.max(OUTSIDE_GAP, (body.radius || 0) + cave.bodyRadius);
        if (body.player && top > floor && top <= y + rise + 1e-7 && (x - body.x) ** 2 + (z - body.z) ** 2 < gap * gap - 1e-8) floor = top;
      }
      return floor;
    };
    // The player whose top the driven Ooga stood on before the scene last moved them (`dx`, `dz`, and `dy` for their
    // top), so it rides that move as a passenger rides the crew.
    const outsideRide = (cave) => {
      if (cave.hop > 0 || cave.hopV > 0 || !ctx.outsideActors) return null;
      const bodies = ctx.outsideActors(), p = cave.root.position, feet = p.y - cave.baseY;
      for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        if (!body.player) continue;
        const top = body.y - body.dy + (body.height || ctx.outsideActorHeight), gap = Math.max(OUTSIDE_GAP, (body.radius || 0) + cave.bodyRadius);
        if (Math.abs(top - feet) <= 1e-6 && (p.x - body.x + body.dx) ** 2 + (p.z - body.z + body.dz) ** 2 < gap * gap - 1e-8) return body;
      }
      return null;
    };
    const gapClear = (fromX, fromZ, x, z, q, gap = SHOULDER_GAP) => {
      const dx = x - fromX, dz = z - fromZ, length = dx * dx + dz * dz;
      const ox = fromX - q.x, oz = fromZ - q.z, before = ox * ox + oz * oz;
      if (before < gap * gap && (x - q.x) ** 2 + (z - q.z) ** 2 > before && ox * dx + oz * dz >= 0) return true;
      const t = length ? clamp(-(ox * dx + oz * dz) / length, 0, 1) : 0;
      return (ox + dx * t) ** 2 + (oz + dz * t) ** 2 >= gap * gap - 1e-8;
    };
    // NPCs pass through players; all other pairs retain their swept body gaps.
    // Passive NPCs have no peer or body gap at all.
    const shoulderClear = (cave, x, z) => {
      if (cave.nonInteractive) return true;
      const p = cave.root.position;
      for (let otherIndex = 0; otherIndex < crewList.length; otherIndex++) {
        const other = crewList[otherIndex];
        if (!shoulderNeighbor(cave, other) || cave !== player && playerBody(other)) continue;
        // NPC queues keep their full body footprints; the player's deliberate shoulder pass stays unchanged.
        const gap = cave === player ? SHOULDER_GAP : Math.max(SHOULDER_GAP, cave.bodyRadius + other.bodyRadius);
        if (!gapClear(p.x, p.z, x, z, other.root.position, gap)) return false;
      }
      // Walking bodies the scene owns rather than the roster keep the same gap.
      return outsideClear(p.x, p.z, x, z, p.y - cave.baseY, cave.bodyHeight, cave.bodyRadius, cave !== player, false, cave === player);
    };
    // The same gap from the other side: a scene's own walker against the whole crew.
    const actorClear = (fromX, fromZ, x, z, y, height) => {
      for (let otherIndex = 0; otherIndex < crewList.length; otherIndex++) {
        const other = crewList[otherIndex];
        if (other.nonInteractive || !other.root.visible || other.state === "away" || other.root.quaternion || other.camp.seat) continue;
        const feet = other.root.position.y - other.baseY;
        if (y >= feet + other.bodyHeight || y + height <= feet) continue;
        if (!gapClear(fromX, fromZ, x, z, other.root.position, OUTSIDE_GAP)) return false;
      }
      return true;
    };
    const shoulderStep = (cave, fx, fz, distance, npc, reach = SHOULDER_REACH) => {
      const s = cave.shoulder, p = cave.root.position;
      if (cave.nonInteractive) { s.phase = 0; return -1; }
      if (cave.hop > 0 || cave.hopV > 0 || cave.root.quaternion || cave.camp.seat || cave.camp.panic.active) return -1;
      const bodies = npc && ctx.outsideActors ? ctx.outsideActors() : null;
      if (s.outside) {
        // Remote actor slots are reused as visitors come and go. Follow the
        // visitor's id; other scene-owned actors retain their stable pointer.
        let outside = null;
        if (bodies) for (let i = 0; i < bodies.length; i++) {
          const body = bodies[i];
          if (s.outsideId === null ? body !== s.outside : body.id !== s.outsideId) continue;
          if (outsideNeighbor(cave, body)) outside = body;
          break;
        }
        // A departed player needs no return sidestep: the NPC never left its route.
        if (!outside) { s.outsideId = null; s.phase = s.outside.player ? 0 : 2; }
        s.outside = outside;
      }
      let bodyX = fx, bodyZ = fz, bodyReach = reach;
      const a = cave.avoidance, path = cave.pathing;
      if (npc && path && a.pathIndex >= 0 && a.pathVersion === path.version && a.goalX === path.tx && a.goalZ === path.tz) {
        // A lane's short steering hint can point back into the body being
        // passed. Anticipate bodies toward the next bend; props still use
        // the immediate hint so a wall beyond a clear stop stays untouched.
        const dx = a.tx - p.x, dz = a.tz - p.z, remaining = Math.hypot(dx, dz);
        if (remaining > 1e-7) { bodyX = dx / remaining; bodyZ = dz / remaining; bodyReach = Math.min(NPC_PASS_REACH, remaining); }
      }
      // A deliberate turn starts a new line; returning never moves an actor without input or against a new heading.
      if (s.phase && (s.prop ? fx * s.forwardX + fz * s.forwardZ : bodyX * s.forwardX + bodyZ * s.forwardZ) < (npc ? 0.3 : 0.94)) { s.phase = 0; s.other = s.outside = s.outsideId = null; }
      if (!s.phase) {
        let nearest = npc ? Infinity : SHOULDER_REACH, found = null, foundOutside = null, foundGap = SHOULDER_GAP, across = 0, rear = false;
        for (let otherIndex = 0; otherIndex < crewList.length; otherIndex++) {
          const other = crewList[otherIndex];
          if (!shoulderNeighbor(cave, other)) continue;
          // Spacing already owns same-direction traffic. Starting a pass as
          // that wait releases would steer the follower back into its leader.
          if (npc && following(cave, other, NPC_PASS_REACH)) continue;
          const dx = other.shoulder.snapX - s.snapX, dz = other.shoulder.snapZ - s.snapZ;
          const along = dx * bodyX + dz * bodyZ, side = dx * bodyZ - dz * bodyX;
          const gap = npc ? Math.max(SHOULDER_GAP, cave.bodyRadius + other.bodyRadius) : SHOULDER_GAP;
          const extra = gap - SHOULDER_GAP;
          if (Math.abs(along) >= nearest || Math.abs(along) >= bodyReach + extra || Math.abs(side) >= SHOULDER_TOUCH + extra
            || !(npc && playerBody(other)) && dx * dx + dz * dz < SHOULDER_GAP * SHOULDER_GAP - 1e-6) continue;
          // A moving leader yields only to a faster walker closing from behind, not to standing or receding neighbours.
          if (along <= 0 && (along < -0.95 || (other.shoulder.snapVX - s.snapVX) * bodyX + (other.shoulder.snapVZ - s.snapVZ) * bodyZ < 0.08)) continue;
          nearest = Math.abs(along); found = other; foundGap = gap; across = side; rear = along <= 0;
        }
        if (bodies) for (let i = 0; i < bodies.length; i++) {
          const body = bodies[i];
          if (!outsideNeighbor(cave, body)) continue;
          const dx = body.x - s.snapX, dz = body.z - s.snapZ;
          const along = dx * bodyX + dz * bodyZ, side = dx * bodyZ - dz * bodyX;
          const gap = Math.max(OUTSIDE_GAP, (body.radius || 0) + cave.bodyRadius), extra = gap - SHOULDER_GAP;
          if (along <= 0 || along >= nearest || along >= bodyReach + extra || Math.abs(side) >= SHOULDER_TOUCH + extra
            || !body.player && dx * dx + dz * dz < SHOULDER_GAP * SHOULDER_GAP - 1e-6) continue;
          nearest = along; found = null; foundOutside = body; foundGap = gap; across = side; rear = false;
        }
        const hit = s.obstacle, prop = !!ctx.shoulderObstacle && ctx.shoulderObstacle(cave, fx, fz, reach, hit)
          && (!found && !foundOutside || hit.minAlong < nearest - foundGap);
        if (!found && !foundOutside && !prop) return -1;
        if (!prop) { fx = bodyX; fz = bodyZ; }
        s.phase = 1; s.other = prop ? null : found; s.prop = prop; s.rear = !prop && rear;
        s.outside = prop ? null : foundOutside;
        s.outsideId = s.outside && s.outside.id !== undefined ? s.outside.id : null;
        s.originX = p.x; s.originZ = p.z;
        s.forwardX = fx; s.forwardZ = fz;
        s.heading = npc ? Math.atan2(fx, fz) : cave.root.rotation.y;
        if (prop) across = (hit.minAcross + hit.maxAcross) * 0.5;
        const dx = prop ? fx * hit.minAlong + fz * across : foundOutside ? foundOutside.x - s.snapX : found.shoulder.snapX - s.snapX;
        const dz = prop ? fz * hit.minAlong - fx * across : foundOutside ? foundOutside.z - s.snapZ : found.shoulder.snapZ - s.snapZ;
        const side = dx * Math.cos(s.heading) - dz * Math.sin(s.heading);
        s.side = Math.abs(side) < 0.02 ? 1 : Math.sign(side);
        s.dodge = Math.abs(across) < 0.02 ? (s.rear ? -1 : 1) : Math.sign(across);
        if (npc && !prop && !(foundOutside ? foundOutside.player : playerBody(found))) {
          // Pick the open shoulder before advancing into a body beside a
          // wall. Keep that side for the pass instead of retrying the wall.
          const offset = Math.max(0, foundGap + 0.015 - s.dodge * across);
          if (offset && !walkerClear(cave, p.x - fz * s.dodge * offset, p.z + fx * s.dodge * offset)) {
            const opposite = foundGap + 0.015 + s.dodge * across;
            if (walkerClear(cave, p.x + fz * s.dodge * opposite, p.z - fx * s.dodge * opposite)) s.dodge = -s.dodge;
          }
        }
        s.amount = prop ? clamp(1 - Math.max(hit.minContactAcross, -hit.maxContactAcross, 0) / 0.3, 0, 1) : clamp(1 - Math.abs(across) / (SHOULDER_TOUCH + foundGap - SHOULDER_GAP), 0, 1);
        if (prop) s.propOffset = s.dodge > 0 ? hit.minAcross - 0.315 : hit.maxAcross + 0.315;
      }
      fx = s.forwardX; fz = s.forwardZ;
      const throughPlayer = npc && !s.prop && (s.outside ? s.outside.player : s.other && playerBody(s.other));
      const offset = throughPlayer ? 0 : (p.x - s.originX) * fz - (p.z - s.originZ) * fx;
      let targetOffset = 0, along = 0;
      if (s.phase === 1) {
        if (s.prop) {
          const hit = s.obstacle, progress = (p.x - s.originX) * fx + (p.z - s.originZ) * fz;
          const lineX = s.originX + fx * progress, lineZ = s.originZ + fz * progress;
          along = Math.max(0, hit.minAlong - progress);
          // Test the original line at the body's current height.
          // Keeps long benches and irregular trunks beside us until their real rear surface clears, not a broad box.
          if (!ctx.shoulderObstacleActive(hit.node) || progress > hit.minAlong + 0.3
            && ctx.shoulderPropClear(cave, lineX + fx * 0.3, lineZ + fz * 0.3)
            && (npc ? walkerClear(cave, lineX + fx * 0.3, lineZ + fz * 0.3) : canStep(cave, false, p.x, p.z, lineX + fx * 0.3, lineZ + fz * 0.3))) s.phase = 2;
          else {
            targetOffset = s.propOffset;
            s.targetYaw = s.side * s.amount * SHOULDER_TWIST * clamp((SHOULDER_REACH - along) / 0.8, 0, 1);
          }
        } else if (!s.outside && (!s.other || !shoulderNeighbor(cave, s.other))) s.phase = 2;
        else {
          const q = s.outside || s.other.root.position;
          const gap = s.outside ? Math.max(OUTSIDE_GAP, (s.outside.radius || 0) + cave.bodyRadius)
            : npc ? Math.max(SHOULDER_GAP, cave.bodyRadius + s.other.bodyRadius) : SHOULDER_GAP;
          const extra = gap - SHOULDER_GAP;
          along = (q.x - p.x) * fx + (q.z - p.z) * fz;
          if ((s.rear ? along > gap + 0.12 : along < -gap - 0.12) || Math.hypot(q.x - p.x, q.z - p.z) > (npc ? NPC_PASS_REACH : SHOULDER_REACH) + extra + 0.5) s.phase = 2;
          else {
            if (!throughPlayer) {
              const otherOffset = (q.x - s.originX) * fz - (q.z - s.originZ) * fx;
              targetOffset = -s.dodge * Math.max(0, gap + 0.015 - s.dodge * otherOffset);
            }
            s.targetYaw = (s.rear ? -1 : 1) * s.side * s.amount * SHOULDER_TWIST * clamp((SHOULDER_REACH + extra - Math.abs(along)) / 0.8, 0, 1);
          }
        }
      }
      if (s.phase === 2 && (throughPlayer || Math.abs(offset) < 0.005)) { s.phase = 0; s.other = s.outside = s.outsideId = null; s.obstacle.node = null; return -1; }
      s.attempted = true;
      // Players never divert an NPC's route. Keep only the shoulder twist;
      // ordinary walking below still checks terrain, props and NPC bodies.
      if (throughPlayer) return -1;
      const turn = Math.atan2(targetOffset - offset, s.phase === 1 ? Math.max(0.28, Math.abs(along) * 0.65) : 0.6);
      let moved = false;
      // Start with a proportional sidestep, then tighten toward the tangent in small angular steps when close.
      for (let i = 0; i <= 18; i++) {
        const angle = i ? turn - s.dodge * i * Math.PI / 36 : turn;
        if (Math.abs(angle) > Math.PI / 2 + 1e-6) break;
        const forward = Math.cos(angle) * distance, side = Math.sin(angle) * distance;
        const x = p.x + fx * forward + fz * side, z = p.z + fz * forward - fx * side;
        if (s.prop && !ctx.shoulderPropClear(cave, x, z)) continue;
        if (!(npc ? walkerClear(cave, x, z) : canStep(cave, false, p.x, p.z, x, z))) continue;
        p.x = x; p.z = z; p.y = groundY(cave);
        moved = true; break;
      }
      // A wall can block the sidestep before shoulders meet: keep clear forward travel, stop at the real boundary.
      if (!moved) {
        const x = p.x + fx * distance, z = p.z + fz * distance;
        if ((!s.prop || ctx.shoulderPropClear(cave, x, z))
          && (npc ? walkerClear(cave, x, z) : canStep(cave, false, p.x, p.z, x, z))) {
          p.x = x; p.z = z; p.y = groundY(cave);
          moved = true;
        }
      }
      if (npc) cave.root.rotation.y = s.heading;
      return moved ? distance : 0;
    };
    const poseShoulder = (cave, dt) => {
      const s = cave.shoulder;
      if (cave.nonInteractive) {
        if (s.phase || s.yaw || s.targetYaw || s.attempted || s.other || s.outside || s.outsideId || s.obstacle.node)
          clearShoulder(cave);
        return;
      }
      if (cave.root.quaternion || cave.camp.seat || cave.hop > 0 || cave.hopV > 0 || cave.camp.panic.active) {
        clearShoulder(cave);
        // A combo cut's twist and spin go on in the air (the spin's own jump).
        const turn = (cave.comboTwist || 0) + (cave.comboSpin || 0) + (cave.castTwist || 0);
        if (turn && !cave.root.quaternion && !cave.camp.seat) for (let i = 0; i < cave.root.children.length; i++) {
          const part = cave.root.children[i];
          part.poseYaw = (cave.comboTwist || 0) * (part === cave.parts.head ? COMBO_HEAD : 1) + (part === cave.parts.head ? 0 : cave.castTwist || 0) + (cave.comboSpin || 0);
        }
        return;
      }
      if (!s.attempted) { s.phase = 0; s.other = s.outside = s.outsideId = null; s.obstacle.node = null; }
      s.yaw = damp(s.yaw, s.attempted ? s.targetYaw : 0, 16, dt);
      if (Math.abs(s.yaw) < 1e-5) s.yaw = 0;
      poseTurn(cave, s.yaw);
    };
    // Walkers keep swept clearance from scenery and NPCs; players are passable.
    const walkerClear = (cave, x, z) => {
      const p = cave.root.position, feet = p.y - cave.baseY;
      const panic = cave.camp.panic;
      if (!cave.nonInteractive && panic.active && panic.threat) {
        const threat = panic.threat.root.position;
        if (Math.hypot(x - threat.x, z - threat.z) < Math.min(1.1, Math.hypot(p.x - threat.x, p.z - threat.z)) - 1e-7) return false;
      }
      // shoulderClear includes both the roster and every scene-owned body.
      return shoulderClear(cave, x, z) && npcWalkable(p.x, p.z, x, z, feet, cave.bodyHeight, cave)
        && groundAt(x, z, feet, feet, cave) >= feet - STEP - 1e-7;
    };
    const resetWalkerRoute = (cave, retainPath = false) => {
      const path = cave.pathing, traffic = cave.traffic;
      // A direct pile approach has no cached path target. Recovery can step
      // back outside that approach, so retain its actual destination too.
      const direct = retainPath && path && !Number.isFinite(path.tx) && traffic.moving
        && cave.state === "working" && !cave.bedTravel.mode;
      const tx = direct ? traffic.tx : retainPath && path ? path.tx : NaN;
      const tz = direct ? traffic.tz : retainPath && path ? path.tz : NaN;
      const a = cave.avoidance;
      a.active = false; a.tx = NaN; a.stalled = 0; a.best = Infinity;
      a.navigation.mode = 0; a.detour.site = -1;
      cave.traffic.waiting = cave.traffic.yielding = false; cave.traffic.leader = cave.traffic.crossing = null;
      cave.pileApproach = false;
      if (cave.pathing) { cave.pathing.tx = NaN; cave.pathing.index = cave.pathing.count = 0; }
      clearShoulder(cave);
      // Recovery changes steering, not the destination. Publish its rebuilt
      // surface route in this frame, including while the short backoff runs.
      const paths = pathsFor(cave);
      if (paths && Number.isFinite(tx) && Number.isFinite(tz)) paths.target(cave, tx, tz);
    };
    // Independent of changing path hints and traffic waits: a failed route may
    // otherwise restart its local recovery forever without moving the Ooga.
    const watchWalker = (cave, dt, fromX, fromZ) => {
      const progress = cave.progress, p = cave.root.position, travel = cave.bedTravel, work = cave.work;
      // A fixed meadow leg stands on terrain and walks through whatever is in
      // its way: no roof check, escape, replan or relocation.
      if (fixedTrip(cave)) {
        progress.x = p.x; progress.z = p.z; progress.stalled = progress.motionless = progress.retry = progress.backoff = progress.roofTime = 0;
        progress.replanned = progress.navigationHop = progress.escaped = false; return;
      }
      const airborne = cave.hop > 0 || cave.hopV > 0;
      const roof = dt > 0 && cave !== player && cave.root.visible && (cave.state === "working" || cave.state === "chilling")
        && !cave.roofEscape.active && !cave.health.stunned && !cave.camp.burning && !cave.camp.rolling
        && ctx.npcStrandedAt && ctx.npcStrandedAt(cave, p.x, p.y - cave.baseY, p.z);
      if (!roof) progress.roofTime = 0;
      else if ((progress.roofTime += dt) >= 8 && !airborne && ctx.npcRecoverySpot) {
        if (ctx.npcRecoverySpot(cave, NPC_RECOVERY_SPOT)) {
          setVec(p, NPC_RECOVERY_SPOT.x, cave.baseY + NPC_RECOVERY_SPOT.y, NPC_RECOVERY_SPOT.z);
          cave.hop = cave.hopV = cave.jumps = 0; cave.leap.vx = cave.leap.vz = cave.leap.land = 0;
          resetWalkerRoute(cave);
          if (cave.state === "chilling") { cave.walk = null; startWander(cave); }
          progress.x = p.x; progress.z = p.z;
          progress.stalled = progress.motionless = progress.retry = progress.backoff = progress.roofTime = 0;
          progress.replanned = progress.navigationHop = progress.escaped = false; progress.resets++;
          return;
        }
        progress.roofTime = 6;
      }
      // Retain the navigation intent through its landing frame, when the
      // ordinary traffic snapshot is still paused and mode 4 has just ended.
      const navigationHop = cave.avoidance.navigation.mode === 4 || progress.navigationHop;
      const attempting = cave.walk || travel.mode === "walk" || cave.state === "working" && workSites
        && (work.phase === "outbound" || work.phase === "return" || work.phase === "station");
      if (dt <= 0 || !attempting || !navigationHop && (!cave.traffic.moving || cave.traffic.distance < 0.15) || cave === player || !cave.root.visible
        || cave.traffic.yielding || cave.health.stunned || cave.camp.seat || cave.camp.burning || cave.camp.rolling || cave.cheer > 0
        || airborne && !navigationHop || cave.root.quaternion || cave.roofEscape.active) {
        progress.x = p.x; progress.z = p.z; progress.stalled = progress.motionless = progress.retry = progress.backoff = 0;
        progress.replanned = progress.navigationHop = progress.escaped = false; return;
      }
      progress.navigationHop = navigationHop && airborne;
      if (!Number.isFinite(progress.x) || Math.hypot(p.x - progress.x, p.z - progress.z) >= 0.45) {
        progress.x = p.x; progress.z = p.z; progress.stalled = progress.motionless = progress.retry = 0; progress.replanned = progress.escaped = false; return;
      }
      // A leader can move back and forth without opening a gap. Measure this
      // walker's progress even in a queue, so a safe lateral step can free it.
      progress.stalled += dt;
      progress.motionless = Math.hypot(p.x - fromX, p.z - fromZ) > 1e-5 ? 0 : progress.motionless + dt;
      // Failed recovery jumps count as stalled travel, but neither replanning
      // nor relocation may interrupt the collision-checked airborne motion.
      if (airborne) return;
      // Small back-and-forth steps are not progress. Give a jittering walker
      // the same swept escape and route repair as a stationary one, before
      // the last-resort relocation can become eligible.
      const stuck = progress.motionless >= 0.8 || progress.stalled >= 2;
      if (!progress.escaped && stuck) {
        progress.escaped = true;
        const heading = Math.atan2(cave.traffic.tx - p.x, cave.traffic.tz - p.z);
        for (let side = 0; side < 5; side++) {
          const angle = heading + (side === 4 ? Math.PI : (side & 1 ? -1 : 1) * (Math.PI / 2 + (side >> 1) * Math.PI / 4));
          const dx = Math.sin(angle), dz = Math.cos(angle), x = p.x + dx * 0.4, z = p.z + dz * 0.4;
          if (!walkerClear(cave, x, z)) continue;
          resetWalkerRoute(cave, true);
          progress.backX = dx; progress.backZ = dz; progress.backoff = 0.4; progress.detours++;
          break;
        }
      }
      if (!progress.replanned && progress.stalled >= 1 && stuck && !progress.backoff) {
        resetWalkerRoute(cave, true); progress.replanned = true; progress.replans++;
        ctx.fx.say(cave, "COMING THROUGH!", 1.8);
        if (travel.mode === "walk" && ctx.bedRoute) startBedRoute(cave, travel.toBed ? cave.bedroll : travel.bed, travel.toBed);
      }
      // A queue may try a swept detour, but waiting never permits relocation.
      if (progress.stalled < 8 || cave.traffic.waiting) return;
      progress.retry -= dt;
      if (progress.retry > 0) return;
      progress.retry = 4;
      const feet = p.y - cave.baseY, heading = Math.atan2(cave.traffic.tx - p.x, cave.traffic.tz - p.z);
      for (let ring = 0; ring < 3; ring++) for (let side = 0; side < 8; side++) {
        const angle = heading + side * Math.PI / 4, radius = 0.9 + ring * 0.75;
        const x = p.x + Math.sin(angle) * radius, z = p.z + Math.cos(angle) * radius;
        const y = groundAt(x, z, feet, feet, cave);
        if (!Number.isFinite(y) || Math.abs(y - feet) > STEP || ctx.abyssAt && ctx.abyssAt(x, z, y, cave)
          || ctx.npcLandingAllowed && !ctx.npcLandingAllowed(x, y, z, cave.bodyHeight, cave)
          || !npcWalkable(x, z, x, z, y, cave.bodyHeight, cave) || !outsideClear(x, z, x, z, y, cave.bodyHeight, cave.bodyRadius)) continue;
        let occupied = false;
        for (let i = 0; i < crewList.length; i++) {
          const other = crewList[i], q = other.root.position, floor = q.y - other.baseY;
          if (other !== cave && other.root.visible && y < floor + other.bodyHeight && y + cave.bodyHeight > floor
            && Math.hypot(x - q.x, z - q.z) < Math.max(SHOULDER_GAP, cave.bodyRadius + other.bodyRadius)) { occupied = true; break; }
        }
        if (occupied) continue;
        // Last resort only: preserve activity and possessions, and place the
        // feet on nearby verified support, never another floor or body.
        setVec(p, x, cave.baseY + y, z);
        cave.hop = cave.hopV = cave.jumps = 0; cave.leap.vx = cave.leap.vz = cave.leap.land = 0;
        resetWalkerRoute(cave);
        if (travel.mode === "walk" && ctx.bedRoute) startBedRoute(cave, travel.toBed ? cave.bedroll : travel.bed, travel.toBed);
        progress.x = x; progress.z = z; progress.stalled = progress.motionless = progress.retry = progress.backoff = 0;
        progress.replanned = progress.escaped = false; progress.resets++;
        ctx.fx.say(cave, "BACK AT IT!", 1.8);
        return;
      }
    };
    const recoverWalker = (cave, tx, tz, dt, usePath = false) => {
      const a = cave.avoidance, nav = a.navigation, p = cave.root.position, path = cave.pathing;
      if (fixedTrip(cave)) { nav.mode = 0; return; }
      // Keep the route identity stable and recover toward its current segment.
      // The path index advances within a route; replans and explicit route
      // resets invalidate the cached target before restarting stall tracking.
      const stable = usePath && path && Number.isFinite(path.tx) && Number.isFinite(path.tz) && path.count > 1 && path.index < path.count - 1;
      const gx = stable ? path.tx : tx, gz = stable ? path.tz : tz;
      const leg = stable ? Math.min(path.index, path.count - 2) : -1, version = stable ? path.version : -1;
      const changed = gx !== a.goalX || gz !== a.goalZ || version !== a.pathVersion || !Number.isFinite(a.tx);
      if (changed || leg > a.pathIndex) {
        a.goalX = gx; a.goalZ = gz; a.pathIndex = leg; a.pathVersion = version;
        let end = leg + 1;
        if (stable) {
          // Graph samples along one straight lane are not recovery goals:
          // a sub-metre sample can finish the search before the obstruction.
          // Stop at the next bend, keeping recovery on this side of its wall.
          const dx = path.laneX[end] - path.laneX[leg], dz = path.laneZ[end] - path.laneZ[leg];
          while (end + 1 < path.count) {
            const nx = path.laneX[end + 1] - path.laneX[end], nz = path.laneZ[end + 1] - path.laneZ[end];
            if (dx * nx + dz * nz <= 0 || Math.abs(dx * nz - dz * nx) > 1e-7) break;
            end++;
          }
        }
        a.tx = stable ? path.laneX[end] : tx; a.tz = stable ? path.laneZ[end] : tz;
        // Rounded bends have short, non-collinear samples. A nearby clear
        // sample can end recovery before the blocked lookahead, so retain
        // the route's lookahead there, rather than its final destination.
        const nearby = Math.hypot(a.tx - p.x, a.tz - p.z);
        if (stable && nearby < 0.75 && Math.hypot(tx - p.x, tz - p.z) > nearby) { a.tx = tx; a.tz = tz; }
        a.best = Infinity; a.stalled = 0; nav.mode = 0;
      }
      const distance = Math.hypot(a.tx - p.x, a.tz - p.z);
      if (cave.traffic.waiting) { a.stalled = 0; a.best = Infinity; nav.mode = 0; return; }
      if (distance < a.best - 0.1) { a.best = distance; a.stalled = 0; }
      else a.stalled += dt;
      if (!nav.mode && a.stalled > 0.75 && distance > 0.15) {
        // A small fixed local search escapes a cul-de-sac; spread over frames, unobstructed walking never searches.
        // Allocate each Ooga's grid on its first search so concurrent multi-frame searches never overwrite each other.
        if (!nav.costs) {
          nav.costs = new Float32Array(NAV_SIZE); nav.parents = new Int16Array(NAV_SIZE);
          nav.heights = new Float32Array(NAV_SIZE); nav.closed = new Uint8Array(NAV_SIZE);
          nav.path = new Int16Array(NAV_SIZE);
        }
        nav.mode = 1; nav.x = p.x; nav.z = p.z; nav.count = nav.index = 0; nav.searches++;
        nav.costs.fill(Infinity); nav.parents.fill(-1); nav.closed.fill(0);
        nav.costs[NAV_CENTER] = 0; nav.heights[NAV_CENTER] = p.y - cave.baseY;
      }
    };
    const recoveryBodies = new Array(crewList.length), recoveryOutside = [];
    let recoveryBodyCount = 0, recoveryOutsideCount = 0;
    const recoveryHeight = (cave, x, z, y, tx, tz, step) => {
      const dx = tx - x, dz = tz - z, distance = Math.hypot(dx, dz);
      if (distance < 1e-7) return y;
      step = Math.min(step, NAV_STEP);
      const steps = Math.max(1, Math.ceil(distance / step));
      const fromX = x, fromZ = z;
      // Fetch and filter the crowd once per edge. Keep short swept checks
      // only for nearby bodies: escape and height rules depend on each step.
      recoveryBodyCount = recoveryOutsideCount = 0;
      for (let n = 0; n < crewList.length; n++) {
        const other = crewList[n];
        if (other !== cave && !playerBody(other) && other.root.visible && other.state !== "away" && !other.root.quaternion && !other.camp.seat
          && Math.hypot(other.root.position.x - x, other.root.position.z - z) <= distance + Math.max(SHOULDER_GAP, cave.bodyRadius + other.bodyRadius)) recoveryBodies[recoveryBodyCount++] = other;
      }
      const outside = ctx.outsideActors && ctx.outsideActors();
      if (outside) for (let n = 0; n < outside.length; n++) {
        const body = outside[n];
        if (!body.player && Math.hypot(body.x - x, body.z - z) <= distance + Math.max(OUTSIDE_GAP, (body.radius || 0) + cave.bodyRadius)) recoveryOutside[recoveryOutsideCount++] = body;
      }
      // A coarse edge can cross a deep corner before reaching a higher tread.
      // Follow the same short, supported steps as the walker, not the line
      // between endpoint heights, or recovery will select that edge forever.
      for (let i = 1; i <= steps; i++) {
        const along = Math.min(distance, i * step) / distance;
        const nx = fromX + dx * along, nz = fromZ + dz * along;
        for (let n = 0; n < recoveryOutsideCount; n++) {
          const body = recoveryOutside[n];
          if (y < body.y + (body.height || ctx.outsideActorHeight) && y + cave.bodyHeight > body.y
            && !gapClear(x, z, nx, nz, body, Math.max(OUTSIDE_GAP, (body.radius || 0) + cave.bodyRadius))) return NaN;
        }
        for (let n = 0; n < recoveryBodyCount; n++) {
          const other = recoveryBodies[n], floor = other.root.position.y - other.baseY;
          if (y < floor + other.bodyHeight - 0.05 && y + cave.bodyHeight > floor + 0.05 && Math.abs(y - floor) < STEP
            && !gapClear(x, z, nx, nz, other.root.position, Math.max(SHOULDER_GAP, cave.bodyRadius + other.bodyRadius))) return NaN;
        }
        if (!npcWalkable(x, z, nx, nz, y, cave.bodyHeight, cave)) return NaN;
        const height = groundAt(nx, nz, y, y, cave);
        if (height < y - STEP - 1e-7 || height > y + STEP + 1e-7) return NaN;
        x = nx; z = nz; y = height;
      }
      return y;
    };
    const searchWalker = (cave, tx, tz, step) => {
      const nav = cave.avoidance.navigation;
      for (let budget = 0; budget < 6; budget++) {
        let current = -1, best = Infinity;
        for (let i = 0; i < NAV_SIZE; i++) if (!nav.closed[i] && nav.costs[i] < Infinity) {
          const x = nav.x + (i % NAV_WIDTH - NAV_HALF) * NAV_CELL, z = nav.z + (Math.floor(i / NAV_WIDTH) - NAV_HALF) * NAV_CELL;
          const score = nav.costs[i] + Math.hypot(tx - x, tz - z);
          if (score < best) { current = i; best = score; }
        }
        if (current < 0) { nav.mode = 3; nav.jumpCandidate = 0; return; }
        nav.closed[current] = 1; nav.expansions++;
        const col = current % NAV_WIDTH, row = Math.floor(current / NAV_WIDTH);
        const x = nav.x + (col - NAV_HALF) * NAV_CELL, z = nav.z + (row - NAV_HALF) * NAV_CELL, y = nav.heights[current];
        const remaining = Math.hypot(tx - x, tz - z);
        // A stalled walker needs a step out of its current cell. Accepting
        // the center produces an empty route and clears the stall unchanged.
        const destination = current !== NAV_CENTER && remaining < 0.75 && Number.isFinite(recoveryHeight(cave, x, z, y, tx, tz, step));
        const exit = (col === 0 || row === 0 || col === NAV_WIDTH - 1 || row === NAV_WIDTH - 1)
          && remaining < Math.hypot(tx - nav.x, tz - nav.z) - 0.5;
        if (destination || exit) {
          for (let i = current; i !== NAV_CENTER && i >= 0; i = nav.parents[i]) nav.path[nav.count++] = i;
          nav.index = nav.count - 1; nav.mode = 2;
          return;
        }
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          if ((!dx && !dz) || col + dx < 0 || col + dx >= NAV_WIDTH || row + dz < 0 || row + dz >= NAV_WIDTH) continue;
          const next = current + dz * NAV_WIDTH + dx, cost = nav.costs[current] + Math.hypot(dx, dz) * NAV_CELL;
          if (nav.closed[next] || cost >= nav.costs[next]) continue;
          const nx = x + dx * NAV_CELL, nz = z + dz * NAV_CELL;
          const height = recoveryHeight(cave, x, z, y, nx, nz, step);
          if (!Number.isFinite(height)) continue;
          nav.costs[next] = cost; nav.parents[next] = current; nav.heights[next] = height;
        }
      }
    };
    const jumpWalker = (cave, tx, tz) => {
      const nav = cave.avoidance.navigation, p = cave.root.position, feet = p.y - cave.baseY;
      if (inBananas(cave) || nav.jumpCandidate >= 8) { nav.mode = 0; cave.avoidance.stalled = -1; return; }
      // The search spans frames: traffic or scenery can clear before it fails.
      // Recheck the supported ground route before committing to an escape jump.
      if (Number.isFinite(recoveryHeight(cave, p.x, p.z, feet, tx, tz, NAV_STEP))) {
        nav.mode = 0; cave.avoidance.stalled = 0; cave.avoidance.best = Infinity; cave.avoidance.active = false;
        return;
      }
      for (let otherIndex = 0; otherIndex < crewList.length; otherIndex++) {
        const other = crewList[otherIndex];
        if (!shoulderNeighbor(cave, other)) continue;
        const q = other.root.position;
        if (Math.min(Math.hypot(p.x - q.x, p.z - q.z), Math.hypot(tx - q.x, tz - q.z)) >= SHOULDER_REACH) continue;
        // A crowd can invalidate a local search while it is being explored.
        // Refresh the ground route when either the walker or its hint is
        // beside someone, instead of jumping out of a passing queue.
        nav.mode = 0; cave.avoidance.stalled = -0.25; return;
      }
      const distance = Math.hypot(tx - p.x, tz - p.z), reach = Math.min(distance, SHOULDER_REACH);
      if (distance > 1e-7 && !shoulderClear(cave, p.x + (tx - p.x) * reach / distance, p.z + (tz - p.z) * reach / distance)) {
        // Another Ooga can close a doorway only temporarily. Retry ordinary
        // walking after yielding instead of jumping onto the visitor's head.
        nav.mode = 0; cave.avoidance.stalled = -0.25;
        return;
      }
      const candidate = nav.jumpCandidate++, turn = candidate ? Math.ceil(candidate / 2) * (candidate & 1 ? 1 : -1) * Math.PI / 4 : 0;
      const angle = Math.atan2(tx - p.x, tz - p.z) + turn, endX = p.x + Math.sin(angle) * 1.1, endZ = p.z + Math.cos(angle) * 1.1;
      // Rotated escape candidates need the same crowd check as the forward
      // route: another Ooga's head is not a recovery platform.
      if (!shoulderClear(cave, endX, endZ)) return;
      const landing = groundAt(endX, endZ, feet + 2.1, feet + 2.1, cave), clearance = Math.max(feet, landing) + 0.08;
      const maxDrop = ctx.npcRecoveryDrop && ctx.npcRecoveryDrop(p.x, feet, p.z, cave) ? 4 : 3;
      if (landing < feet - maxDrop || landing > feet + 2.1 || !flyable(endX, endZ, endX, endZ, landing + 1e-5, cave.bodyHeight, cave)
        || ctx.npcLandingAllowed && !ctx.npcLandingAllowed(endX, landing, endZ, cave.bodyHeight, cave)) return;
      const double = landing > feet + 0.85;
      let x = p.x, z = p.z, y = feet, velocity = JUMP_SPEED, boosted = false, moving = false;
      // Check one candidate per frame against swept bodies and actual support.
      // A lift before lateral travel lets a wedged NPC jump onto its obstacle.
      for (let i = 0; i < 120; i++) {
        velocity -= WALK.gravity * 0.025;
        if (double && !boosted && velocity <= 0) { velocity = JUMP_SPEED; boosted = true; }
        const nextY = y + velocity * 0.025;
        if (nextY >= clearance) moving = true;
        const remaining = Math.hypot(endX - x, endZ - z), step = moving ? Math.min(0.075, remaining) : 0;
        const nx = remaining ? x + (endX - x) * step / remaining : x, nz = remaining ? z + (endZ - z) * step / remaining : z;
        if (ctx.npcHazardClear && !ctx.npcHazardClear(x, y, z, nx, nextY, nz, cave.bodyHeight, cave)) return;
        if (moving && velocity < 0 && nextY <= landing && Math.hypot(endX - nx, endZ - nz) < 0.6) {
          if (!flyable(nx, nz, nx, nz, landing + 1e-5, cave.bodyHeight, cave)) return;
          nav.mode = 4; nav.jumpX = endX; nav.jumpZ = endZ; nav.clearance = clearance; nav.double = double;
          nav.boosted = nav.moving = false; nav.jumps++; cave.hopV = JUMP_SPEED;
          cave.leap.vx = cave.leap.vz = 0;
          return;
        }
        if (nextY < feet - maxDrop || !flyable(x, z, nx, nz, Math.min(y, nextY) + 1e-5, cave.bodyHeight, cave)
          || !flyable(nx, nz, nx, nz, nextY + 1e-5, cave.bodyHeight, cave)) return;
        x = nx; z = nz; y = nextY;
      }
    };
    const walkToward = (cave, tx, tz, distance) => {
      // A fixed meadow leg steps straight along its authored waypoint and passes
      // through any object in its way: the authored paths are clear, so there is
      // no blocking check. Each step settles on the terrain beneath it (groundY).
      if (fixedTrip(cave)) {
        const p = cave.root.position, dx = tx - p.x, dz = tz - p.z, left = Math.hypot(dx, dz);
        if (left < 1e-7) return 0;
        const step = Math.min(distance, PLAYER_STEP, left);
        p.x += dx / left * step; p.z += dz / left * step; p.y = groundY(cave);
        const angle = Math.atan2(dx, dz);
        cave.root.rotation.y += Math.atan2(Math.sin(angle - cave.root.rotation.y), Math.cos(angle - cave.root.rotation.y)) * 0.35;
        return step;
      }
      if (cave.traffic.yielding) return 0;
      const progress = cave.progress;
      if (progress.backoff > 0) {
        const p = cave.root.position, step = Math.min(distance, progress.backoff, PLAYER_STEP);
        const x = p.x + progress.backX * step, z = p.z + progress.backZ * step;
        if (!walkerClear(cave, x, z)) { progress.backoff = 0; return 0; }
        p.x = x; p.z = z; p.y = groundY(cave);
        progress.backoff = Math.max(0, progress.backoff - step);
        return step;
      }
      if (cave.traffic.waiting) return 0;
      const nav = cave.avoidance.navigation;
      if (nav.mode === 1) { searchWalker(cave, cave.avoidance.tx, cave.avoidance.tz, NAV_STEP); return 0; }
      if (nav.mode === 3) { jumpWalker(cave, cave.avoidance.tx, cave.avoidance.tz); return 0; }
      if (nav.mode === 4) return 0;
      if (nav.mode === 2) {
        while (nav.index >= 0) {
          const i = nav.path[nav.index], x = nav.x + (i % NAV_WIDTH - NAV_HALF) * NAV_CELL, z = nav.z + (Math.floor(i / NAV_WIDTH) - NAV_HALF) * NAV_CELL;
          if (Math.hypot(x - cave.root.position.x, z - cave.root.position.z) < 1e-6) { nav.index--; continue; }
          tx = x; tz = z; break;
        }
        if (nav.index < 0) { nav.mode = 0; cave.avoidance.stalled = 0; cave.avoidance.best = Infinity; cave.avoidance.active = false; }
      }
      const p = cave.root.position, dx = tx - p.x, dz = tz - p.z, remaining = Math.hypot(dx, dz);
      if (remaining < 1e-7) return 0;
      const step = Math.min(distance, nav.mode === 2 ? NAV_STEP : PLAYER_STEP, remaining), heading = Math.atan2(dx, dz), avoidance = cave.avoidance;
      // A clear stop before a wall must not trigger a pass around the wall beyond it; probe only the route left.
      // Recovery waypoints already clear solid bodies; a shoulder detour here can circle a blocked waypoint forever.
      const passing = nav.mode === 2 ? -1 : shoulderStep(cave, dx / remaining, dz / remaining, step, true, Math.min(NPC_PASS_REACH, remaining));
      if (passing >= 0) {
        avoidance.active = false;
        // A wall can close the chosen shoulder side. Let the ordinary
        // two-sided detour below try the open side before starting recovery.
        if (passing || cave.shoulder.prop) return passing;
      }
      let angle = heading;
      const ahead = nav.mode === 2 ? step : avoidance.active ? Math.min(0.9, remaining) : step;
      if (walkerClear(cave, p.x + Math.sin(heading) * step, p.z + Math.cos(heading) * step)
        && (ahead === step || walkerClear(cave, p.x + Math.sin(heading) * ahead, p.z + Math.cos(heading) * ahead))) avoidance.active = false;
      else {
        if (nav.mode === 2) { nav.mode = 0; avoidance.stalled = 0.8; return 0; }
        let clear = false;
        // Fixed capacity, no path allocation: each candidate is tested for the step and a body-width look-ahead.
        for (let side = 0; side < 2 && !clear; side++) {
          const sign = side ? -avoidance.side : avoidance.side;
          for (let turn = 1; turn <= 4; turn++) {
            angle = heading + sign * turn * Math.PI / 6;
            const look = Math.max(step, 0.35), sx = Math.sin(angle), sz = Math.cos(angle);
            if (!walkerClear(cave, p.x + sx * look, p.z + sz * look) || !walkerClear(cave, p.x + sx * step, p.z + sz * step)) continue;
            avoidance.side = sign;
            avoidance.active = clear = true;
            break;
          }
        }
        if (!clear) { if (avoidance.stalled >= 0) avoidance.stalled = Math.max(0.8, avoidance.stalled); return 0; }
      }
      p.x += Math.sin(angle) * step; p.z += Math.cos(angle) * step;
      p.y = groundY(cave);
      cave.root.rotation.y += Math.atan2(Math.sin(angle - cave.root.rotation.y), Math.cos(angle - cave.root.rotation.y)) * 0.35;
      return step;
    };
    const runBed = (cave, dt) => {
      const travel = cave.bedTravel, p = cave.root.position;
      // A journey begun before the Ooga became passive (released by its
      // driver mid-route) finishes as a beam instead of a walk.
      if (cave.nonInteractive && (travel.mode === "walk" || travel.mode === "waiting" || travel.mode === "landing")) {
        if (travel.toBed && cave.bedroll) { startSleep(cave, true); return; }
        if (!travel.toBed) {
          // One fallen past the abyss's respawn depth takes the scene's respawn first, as every abyss arrival does: it
          // has priority over work slots and keeps clear of other players, which settling into the slot would not.
          if (ctx.abyssAt && ctx.abyssAt(p.x, p.z, p.y - cave.baseY, cave) && p.y - cave.baseY < ctx.abyssRespawnY) {
            travel.mode = ""; travel.route = null; travel.bed = null; travel.plan = null;
            return;
          }
          const state = cave.state;
          cave.state = "away"; applyState(cave, state, true);
          return;
        }
      }
      if (travel.mode === "rest" && cave.bedroll?.outdoor && cave !== player && (travel.retry -= dt) <= 0) {
        travel.retry = 1;
        const previous = cave.bedroll;
        if (claimBedroll(cave) && cave.bedroll !== previous) {
          const next = cave.bedroll;
          // Stand up at the old outdoor bed before starting the walk to a
          // newly vacant indoor one; the new mattress is not the current floor.
          cave.bedroll = previous; standFromBed(cave); cave.bedroll = next;
          startSleep(cave); return;
        }
      }
      if (travel.mode === "landing") {
        runPlayer(cave, dt, false);
        if (ctx.abyssAt && ctx.abyssAt(p.x, p.z, p.y - cave.baseY, cave) && p.y - cave.baseY < ctx.abyssRespawnY) {
          if (ctx.respawnSpot && !ctx.respawnSpot(cave, NPC_RECOVERY_SPOT)) return;
          if (ctx.onAbyssRespawn) ctx.onAbyssRespawn(cave);
          if (ctx.respawnSpot) setVec(p, NPC_RECOVERY_SPOT.x, cave.baseY + NPC_RECOVERY_SPOT.y, NPC_RECOVERY_SPOT.z);
          else setVec(p, walkIn.x, cave.baseY + groundAt(walkIn.x, walkIn.z, Infinity, Infinity, cave), walkIn.z);
          cave.hop = cave.hopV = cave.jumps = 0;
          cave.leap.vx = cave.leap.vz = 0; cave.leap.thrown = cave.leap.rageThrown = false;
        }
        if (grounded(cave)) startBedRoute(cave, travel.toBed ? cave.bedroll : travel.bed, travel.toBed);
        return;
      }
      if (travel.mode === "waiting") {
        if (travel.toBed && !cave.bedroll) {
          travel.retry -= dt;
          if (travel.retry <= 0) {
            if (!cave.root.visible) startSleep(cave, true);
            else if (claimBedroll(cave)) startSleep(cave);
            else travel.retry = 1;
          }
          return;
        }
        if (!grounded(cave)) { startBedRoute(cave, travel.toBed ? cave.bedroll : travel.bed, travel.toBed); return; }
        if (travel.plan) return;
        travel.retry -= dt;
        if (travel.retry <= 0) {
          if (!travel.toBed || claimBedroll(cave)) startBedRoute(cave, travel.toBed ? cave.bedroll : travel.bed, travel.toBed);
          else travel.retry = 1;
        }
        return;
      }
      if (travel.mode === "walk") {
        if (cave.hop > 0 || cave.hopV > 0) { runPlayer(cave, dt, false); return; }
        // Past its last ramp the route runs on the meadow. A worker standing there leaves it for ordinary work routing
        // to a live eating slot; a chiller walks on to the apron its route ends at.
        if (!travel.toBed && cave.state !== "chilling" && travel.index >= travel.surface
          && p.y - cave.baseY >= -1e-6) {
          travel.mode = ""; travel.route = null; travel.bed = null;
          if (cave.state === "working") { startMeal(cave); walkToSlot(cave, true); }
          else if (wanderSpot) startWander(cave);
          else startMeal(cave);
          return;
        }
        let remaining = dt * 2 * (inBananas(cave) ? 0.5 : 1), recoveryChecked = false;
        while (remaining > 1e-8 && travel.index < travel.route.length) {
          const target = travel.route[travel.index], dx = target.x - p.x, dz = target.z - p.z, distance = Math.hypot(dx, dz);
          // HQ flight links are validated in both directions when the graph
          // is built. Follow the vertical and horizontal legs without snapping
          // to support under the open balcony.
          if (target.flight || travel.route[travel.index - 1]?.flight) {
            const dy = target.y + cave.baseY - p.y, length = Math.hypot(distance, dy);
            const t = length > 1e-6 ? Math.min(1, remaining * 2 / length) : 1;
            p.x += dx * t; p.y += dy * t; p.z += dz * t;
            if (distance > 1e-6) cave.root.rotation.y = Math.atan2(dx, dz);
            if (t === 1) travel.index++;
            travel.blocked = 0;
            standPose(cave);
            return;
          }
          if (distance < 1e-6) { travel.index++; continue; }
          if (travel.index + 1 < travel.route.length && ctx.npcRouteBlocked && ctx.npcRouteBlocked(cave, target.x, target.y, target.z)
            && ctx.bedRouteClear(cave, travel.route[travel.index + 1])) { travel.index++; continue; }
          // Scenery may cover an intermediate waypoint: aim around the prop toward the next one, never insist on it.
          // Keep the doorway turn until the shortcut is clear; temporary bodies still use local walking avoidance.
          if (distance < 3 && travel.index + 1 < travel.route.length && !npcWalkable(target.x, target.z, target.x, target.z, target.y, cave.bodyHeight, cave)) {
            const next = travel.route[travel.index + 1];
            if (ctx.bedRouteClear(cave, next)) { travel.index++; continue; }
          }
          const detour = ctx.npcDetour && ctx.npcDetour(cave, target.x, target.z, target.y), aim = detour ? cave.avoidance.detour : target;
          if (!recoveryChecked) { recoverWalker(cave, aim.x, aim.z, dt); recoveryChecked = true; }
          const step = walkToward(cave, aim.x, aim.z, remaining);
          if (!step) { travel.blocked += dt; break; }
          // travel.blocked is the current obstruction duration, like avoidance.stalled; clear it when progress resumes.
          travel.blocked = 0;
          travel.phase += step * 4.5;
          remaining -= step;
          if (Math.hypot(target.x - p.x, target.z - p.z) < 1e-6) travel.index++;
        }
        if (travel.index === travel.route.length) {
          standPose(cave);
          if (travel.toBed) lieDown(cave);
          else {
            // Layered support can leave the feet below the meadow even when
            // the final waypoint's x/z was reached. Never start work there.
            if (p.y - cave.baseY < -1e-6 && underHome(p.x, p.z)) {
              if (!ctx.initialWorkSpot || !ctx.initialWorkSpot(cave, NPC_RECOVERY_SPOT)) {
                travel.mode = "waiting"; travel.route = null; travel.retry = 1;
                return;
              }
              setVec(p, NPC_RECOVERY_SPOT.x, cave.baseY + NPC_RECOVERY_SPOT.y, NPC_RECOVERY_SPOT.z);
            }
            travel.mode = ""; travel.route = null; travel.bed = null;
            if (cave.state === "chilling" && wanderSpot) startWander(cave);
            else { cave.root.rotation.y = Math.atan2(-p.x, -p.z); startMeal(cave); }
          }
        } else {
          walkPose(cave, travel.phase);
          // Contact stays on the physical floor; gait motion lives in the limbs.
          p.y = groundY(cave);
        }
        return;
      }
      moveSleeper(cave, dt);
    };
    // A body in its bed: lying down, at rest, or turning over.
    const moveSleeper = (cave, dt, progress = 0) => {
      const travel = cave.bedTravel, p = cave.root.position, bed = cave.bedroll;
      if (travel.mode === "lie") {
        travel.phase = Math.max(progress, Math.min(1, travel.phase + dt / 0.85));
        const k = ease.inOutQuad(travel.phase), angle = bed.node.rotation.y;
        // A late arrival starts at the position already reached, with only the remaining distance to go.
        const move = travel.lieStart ? (k - travel.lieStart) / (1 - travel.lieStart) : k;
        setVec(p, lerp(travel.fromX, bed.x + Math.sin(angle) * travel.restZ, move), lerp(travel.fromY, bed.y + travel.restY, move), lerp(travel.fromZ, bed.z + Math.cos(angle) * travel.restZ, move));
        math.quat.copy(cave.sleepRotation, cave.sleepFromRotation);
        math.quat.slerpTo(cave.sleepRotation, cave.sleepTargetRotation, k);
        sleepParts(cave, k);
        if (travel.phase === 1) {
          travel.mode = "rest";
          cave.parts.head.geometry = cave.headClosed;
        }
      } else if (travel.mode === "rest") {
        if (travel.manual && cave === player && bed.sleep) {
          if (Math.abs(steer.forward) > 0.05 && Math.abs(steer.forward) >= Math.abs(steer.strafe)) turnSleep(cave, steer.forward > 0 ? "stomach" : "back");
          else if (Math.abs(steer.strafe) > 0.05) turnSleep(cave, steer.strafe < 0 ? "right" : "left");
        }
        if (travel.roll < 1) {
          travel.roll = Math.max(progress, Math.min(1, travel.roll + dt / 0.55));
          const k = ease.inOutQuad(travel.roll);
          math.quat.copy(cave.sleepRotation, cave.sleepFromRotation);
          math.quat.slerpTo(cave.sleepRotation, cave.sleepTargetRotation, k);
          setVec(p, lerp(travel.fromX, bed.x + Math.sin(bed.node.rotation.y) * travel.restZ, k), lerp(travel.fromY, bed.y + travel.restY, k) + Math.sin(k * Math.PI) * 0.09, lerp(travel.fromZ, bed.z + Math.cos(bed.node.rotation.y) * travel.restZ, k));
          cave.parts.head.rotation.y = lerp(travel.fromHeadYaw, travel.headYaw, k);
          cave.parts.armR.position.x = lerp(travel.fromArmRX, travel.armRX, k);
          cave.parts.armL.position.x = lerp(travel.fromArmLX, travel.armLX, k);
          cave.parts.armR.rotation.z = lerp(travel.fromArmRZ, travel.armRZ, k);
          cave.parts.armL.rotation.z = lerp(travel.fromArmLZ, travel.armLZ, k);
          if (cave.modelled) cave.parts.forearmR.rotation.x = cave.parts.forearmL.rotation.x = -lerp(travel.fromElbow, travel.elbow, k);
          const rigid = shellRig(cave);
          if (rigid) {
            const a = travel.fromPose, b = travel.pose;
            shellRest(cave, lerp(+(a === "left"), +(b === "left"), k),
              lerp(+(a === "right"), +(b === "right"), k), lerp(+(a === "back"), +(b === "back"), k));
          }
          // A side-to-back roll is taller than either end pose: lift from the real meshes while turning, then settle.
          BL.scene.updateWorld(cave.root);
          SLEEP_BOUNDS.min = SLEEP_BOUNDS.headMin = Infinity;
          measureSleeper(cave.root, false, cave.parts.head);
          const compression = lerp(travel.fromCompression, travel.compression, k);
          const surface = bed.y + bed.sleep.surface;
          const headLift = !rigid && (flatSleep(travel.fromPose) || flatSleep(travel.pose))
            ? surface - Math.max(compression, SLEEP_DEEP_COMPRESSION) - SLEEP_BOUNDS.headMin
            : Math.max(surface - compression - SLEEP_BOUNDS.headMin, bed.sleep.pillowTop - SLEEP_COMPRESSION * 0.6 - pillowMinimum(cave, bed, false));
          p.y += Math.max(0, surface - compression - SLEEP_BOUNDS.min, headLift);
        }
      }
      if (!cave.animation || cave.animation.due) {
        cave.parts.torso.scale.y = 1 + Math.sin(elapsed * 1.4 + cave.phase) * 0.015;
        updateSleepHead(cave);
      }
      if (travel.mode === "rest") {
        cave.zzzTimer -= dt;
        if (cave.zzzTimer <= 0) { cave.zzzTimer = 1.6; ctx.fx.zzzAt(cave.sleepHead.x, cave.sleepHead.y + 0.35, cave.sleepHead.z, cave); }
      }
    };
    // Rest names the bed and target side. The gait, when present, lets a viewer arrive partway through
    // lying down or rolling over. The body holds the bed here until `wakeSleeper`.
    const poseSleeper = (cave, bed, rec, dt) => {
      const travel = cave.bedTravel, r = cave.root, pose = SLEEP_POSES[rec.rest[2]], settled = rec.rest[1] === 2;
      const gait = rec.visualBody && rec.visual ? rec.visual[17] : 0;
      const timed = gait >= BED_GAIT && gait < BED_GAIT + SLEEP_POSES.length;
      const progress = timed ? rec.visual[22] / 100 : 0;
      if (cave.bedroll !== bed) {
        wakeSleeper(cave);
        cave.sleepRotation ||= math.quat.create(); cave.sleepFromRotation ||= math.quat.create(); cave.sleepTargetRotation ||= math.quat.create();
        cave.sleepHead ||= { x: 0, y: 0, z: 0 };
        if (!cave.sleepWeapons.children) cave.sleepWeapons = createNode({ visible: false, sightHidden: true });
        cave.bedroll = bed;
        cave.state = "sleeping";
        cave.zzzTimer = 0;
        addChild(root, cave.sleepWeapons);
        cave.restEquipment = SLEEPER_GEAR;
        parkSleeperGear(cave);
        travel.fromX = r.position.x; travel.fromY = r.position.y; travel.fromZ = r.position.z;
        math.quat.fromEuler(cave.sleepFromRotation, 0, timed ? rec.yaw : r.rotation.y, 0);
        math.quat.copy(cave.sleepRotation, cave.sleepFromRotation);
        fitSleepPose(cave, settled && timed && progress < 1 ? SLEEP_POSES[gait - BED_GAIT] : pose);
        travel.mode = settled ? "rest" : "lie";
        travel.phase = settled ? 1 : Math.min(progress, 0.99);
        travel.lieStart = settled ? 0 : ease.inOutQuad(travel.phase);
        travel.roll = 1;
        if (settled) cave.parts.head.geometry = cave.headClosed;
      }
      if (!bed.sleeper) bed.sleeper = cave;
      if (cave.jet && !builtInJetpack(cave) && cave.jet.node.parent !== cave.sleepWeapons) parkSleeperGear(cave);
      if (builtInJetpack(cave)) cave.parts.jetpack.visible = false;
      cave.sleepWeapons.visible = r.visible;
      r.quaternion = cave.sleepRotation;
      // Advance smoothly between samples, catching up on a late one without rewinding on repeats.
      if (timed && settled && travel.mode === "lie") {
        travel.mode = "rest";
        cave.parts.head.geometry = cave.headClosed;
      }
      if (travel.mode === "rest" && travel.pose !== pose) {
        holdSleeper(cave, 0);
        turnSleep(cave, pose);
      }
      holdSleeper(cave, dt, progress);
    };
    // The pool stands the body up every frame, so the whole pose is laid again, then moved on by `dt`.
    const holdSleeper = (cave, dt, progress) => {
      const travel = cave.bedTravel, bed = cave.bedroll, angle = bed.node.rotation.y;
      if (travel.mode === "rest") {
        sleepParts(cave, 1);
        if (!bed.interior?.sleepSeat && shellRig(cave) && travel.roll === 1) shellRest(cave, +(travel.pose === "left"), +(travel.pose === "right"), +(travel.pose === "back"));
        setVec(cave.root.position, bed.x + Math.sin(angle) * travel.restZ, bed.y + travel.restY, bed.z + Math.cos(angle) * travel.restZ);
        math.quat.copy(cave.sleepRotation, cave.sleepTargetRotation);
      }
      moveSleeper(cave, dt, progress);
      if (cave.parts.loin?.studyWrap && !bed.interior?.sleepSeat) BL.oogaRig.restPose(cave);
    };
    // Its weapons and pack stand at the bed as a sleeper's do; the pool's pack goes back on as it was worn.
    const parkSleeperGear = (cave) => {
      const jet = cave.jet;
      if (jet && !builtInJetpack(cave)) {
        const { node } = jet;
        cave.bedPack = { node, position: { ...node.position }, rotation: { ...node.rotation }, quaternion: node.quaternion };
      }
      putBedWeapons(cave);
    };
    const wakeSleeper = (cave) => {
      if (cave.restEquipment !== SLEEPER_GEAR) return;
      const { parts, root: r, sleepParts: rest } = cave, pack = cave.bedPack;
      takeBedWeapons(cave);
      if (pack) {
        if (pack.node.parent) removeChild(pack.node.parent, pack.node);
        addChild(r, pack.node);
        Object.assign(pack.node.position, pack.position); Object.assign(pack.node.rotation, pack.rotation);
        pack.node.quaternion = pack.quaternion;
        cave.bedPack = null;
      }
      removeChild(root, cave.sleepWeapons);
      releaseBedroll(cave);
      cave.restEquipment = null;
      cave.state = "chilling";
      cave.bedTravel.mode = "";
      r.quaternion = null;
      r.rotation.x = r.rotation.z = 0;
      setVec(parts.head.position, rest.headX, rest.headY, rest.headZ);
      parts.head.rotation.y = 0;
      parts.armR.position.x = rest.armRX; parts.armL.position.x = rest.armLX;
      parts.torso.scale.y = 1;
      parts.head.geometry = cave.headOpen;
      if (parts.loin?.studyWrap) BL.oogaRig.restPose(cave);
    };
    // What the pool lets go of with a body it drops (`restEquipment.release`).
    const SLEEPER_GEAR = { release: wakeSleeper };
    // Keep backward and lateral steps readable in a mirror without turning the body.
    const closeWalkPose = (cave) => poseCloseWalk(cave, steer.strafe, steer.forward < -0.05);
    const posePeek = (cave, dt) => {
      cave.peek = damp(cave.peek, steer.peek, 14, dt);
      if (Math.abs(cave.peek) < 1e-4 && !steer.peek) cave.peek = 0;
      leanBody(cave, cave.peek * 0.5);
    };
    const aimPeek = aimLean;
    // Flying pose, legs trailing and arms out
    const flyPose = (cave) => poseGait(cave, GAIT.fly);
    // A passive route walk follows its predetermined waypoints in order: straight
    // steps on terrain, passing through bodies and objects. A `fixed` waypoint is
    // reached along the authored spokes and pile ring. Arrival rests at a chill
    // spot or starts the meal at the pile.
    const runRouteWalk = (cave, dt) => {
      const w = cave.walk, p = cave.root.position, route = w.route;
      w.leg = w.leg || 0;
      let remaining = w.speed * dt, moved = 0;
      while (remaining > 1e-8 && w.leg < route.length) {
        const leg = route[w.leg];
        if (Math.hypot(leg.x - p.x, leg.z - p.z) < 1e-6) { w.leg++; cave.pathing.tx = NaN; continue; }
        let tx = leg.x, tz = leg.z;
        if (leg.fixed) { fixedPaths.target(cave, leg.x, leg.z); tx = cave.pathing.targetX; tz = cave.pathing.targetZ; }
        const step = walkToward(cave, tx, tz, remaining);
        if (!step) break;
        moved += step; remaining -= step;
      }
      // Reaching the pile on a walk from work picks the chill spot only now, so
      // the pile always comes first; with none free, it rests at the pile.
      if (w.leg >= route.length && w.chillAfterPile) {
        w.chillAfterPile = false;
        const spot = cave.act.spot;
        if (wanderSpot && wanderSpot(spot, cave) !== false) {
          route.push({ x: spot.x, z: spot.z, fixed: true });
          w.tx = spot.x; w.tz = spot.z;
        } else {
          cave.walk = null; cave.pathing.tx = NaN; standPose(cave);
          cave.act.kind = "idle"; cave.act.until = elapsed + chillPause(cave);
          return;
        }
      }
      if (w.leg >= route.length) {
        cave.walk = null; cave.pathing.tx = NaN;
        if (w.to === "spot") arriveAtSpot(cave);
        else { cave.root.rotation.y = Math.atan2(-p.x, -p.z); startMeal(cave); }
        standPose(cave);
        return;
      }
      w.heading = cave.root.rotation.y;
      w.phase += moved * 5;
      if (moved) walkPose(cave, w.phase); else standPose(cave);
      p.y = groundY(cave);
    };
    // Work to chill for a passive Ooga: back along the work route it is on, to
    // the banana pile (its loading slot, the nearest slot, or the pile ring in
    // its own direction), then on to a chill spot chosen on arrival there.
    const startChillReturn = (cave) => {
      const p = cave.root.position, work = cave.work, route = workSites && work.site >= 0 ? workSites[work.site]?.route : null, legs = [];
      // The route point it last passed on the way in, or the one it is returning to.
      const from = !route ? -1 : work.phase === "outbound" ? Math.min(work.index, route.length) - 1
        : work.phase === "station" || work.phase === "shoot" ? route.length - 1
        : work.phase === "return" ? Math.min(work.index, route.length - 1) : -1;
      for (let i = from; i >= 0; i--) legs.push({ x: route[i].x, z: route[i].z, fixed: false });
      // The loading ring at the real pile edge (the scene's ring, else the pile's own edge).
      const slot = cave.slot || closestSlot(cave), angle = Math.atan2(p.x, p.z), ring = wantedFanRadius();
      const pile = slot || { x: Math.sin(angle) * ring, z: Math.cos(angle) * ring };
      legs.push({ x: pile.x, z: pile.z, fixed: true });
      stopReload(cave); stopBurst(cave);
      releaseBuild(cave);
      cave.state = "chilling";
      cave.work.phase = ""; cave.work.plannedSite = -1; cave.work.targetReady = cave.work.aimReady = false;
      cave.pileApproach = false;
      cave.act.kind = "wander"; cave.act.trips++;
      cave.walk = { tx: pile.x, tz: pile.z, speed: WANDER_SPEED + 0.5, phase: 0, heading: cave.root.rotation.y, to: "spot",
        route: legs, leg: 0, chillAfterPile: true };
      cave.pathing.tx = NaN; cave.avoidance.tx = NaN;
      cave.parts.snack.visible = false;
      return true;
    };
    const runWalk = (cave, dt) => {
      // A passive NPC's local walk (to its slot, or a chill wander) is one direct
      // predetermined waypoint too: no graph, avoidance or destination checks.
      // `local` marks this one leg as the walk's own target, which `walkToSlot` moves with the slot.
      if (!cave.walk.route && fixedPaths && cave.nonInteractive && cave.pathing && !cave.bedTravel.mode) {
        cave.walk.route = [{ x: cave.walk.tx, z: cave.walk.tz, fixed: false }];
        cave.walk.local = true;
      }
      if (fixedTrip(cave)) { runRouteWalk(cave, dt); return; }
      // A growing pile or new fire can cover a chosen destination; pick a safe spot instead of circling it.
      if (cave.walk.to === "spot" && npcDestinationBlocked(cave, cave.walk.tx, cave.walk.tz)) startWander(cave);
      const w = cave.walk, p = cave.root.position;
      if (w.to === "slot" && !slotAvailable(cave, cave.slot)) {
        const slot = closestSlot(cave);
        if (!slot) { standPose(cave); return; }
        cave.slot = slot; w.tx = slot.x; w.tz = slot.z;
        cave.avoidance.active = cave.pileApproach = false;
      }
      // Painted trails guide work trips. Resting Oogas roam freely, retaining
      // the same swept scenery checks and bounded local obstacle avoidance.
      if (cave.state !== "working" && cave.pathing) {
        cave.pathing.tx = NaN; cave.pathing.index = cave.pathing.count;
        cave.pathing.targetX = w.tx; cave.pathing.targetZ = w.tz;
      }
      const detour = ctx.npcDetour && ctx.npcDetour(cave, w.tx, w.tz), diversion = cave.avoidance.detour;
      const direct = w.to === "slot" && approachPile(cave), paths = cave.state === "working" && !direct && !detour && ctx.npcPaths;
      if (direct) {
        w.tx = cave.slot.x; w.tz = cave.slot.z;
        if (cave.pathing) { cave.pathing.tx = NaN; cave.pathing.index = cave.pathing.count; cave.pathing.targetX = w.tx; cave.pathing.targetZ = w.tz; }
      }
      if (paths && (!cave.avoidance.navigation.mode || cave.pathing.tx !== w.tx || cave.pathing.tz !== w.tz)) paths.target(cave, w.tx, w.tz);
      recoverWalker(cave, detour ? diversion.x : paths ? cave.pathing.targetX : w.tx, detour ? diversion.z : paths ? cave.pathing.targetZ : w.tz, dt, !!paths);
      let remaining = w.speed * dt * (inBananas(cave) ? 0.5 : 1), moved = 0;
      while (remaining > 1e-8 && Math.hypot(w.tx - p.x, w.tz - p.z) > 1e-6) {
        if (paths && (!cave.avoidance.navigation.mode || cave.pathing.tx !== w.tx || cave.pathing.tz !== w.tz)) paths.target(cave, w.tx, w.tz);
        if (detour) ctx.npcDetour(cave, w.tx, w.tz);
        const step = walkToward(cave, detour ? diversion.x : paths ? cave.pathing.targetX : w.tx, detour ? diversion.z : paths ? cave.pathing.targetZ : w.tz, remaining);
        if (!step) break;
        moved += step; remaining -= step;
      }
      if (Math.hypot(w.tx - p.x, w.tz - p.z) < 1e-6) {
        cave.shoulder.phase = 0; cave.shoulder.other = cave.shoulder.outside = cave.shoulder.outsideId = null;
        if (w.to === "spot") {
          arriveAtSpot(cave);
        } else {
          cave.root.rotation.y = Math.atan2(-p.x, -p.z);
          if (cave !== player) startMeal(cave);
        }
        standPose(cave);
        cave.walk = null;
        return;
      }
      w.heading = cave.root.rotation.y;
      w.phase += moved * 5;
      if (moved) walkPose(cave, w.phase); else standPose(cave);
      // The gait belongs to the limbs; the physical feet stay on the support.
      p.y = groundY(cave);
    };
    const planWorkSite = (cave, resume = false, announceTrip = false) => {
      const previous = cave.weapon.workSite === undefined ? -1 : cave.weapon.workSite;
      const first = resume && previous >= 0 ? 0 : 1;
      let selected = -1;
      for (let offset = first; offset < first + workSites.length; offset++) {
        const index = (previous + offset) % workSites.length, site = workSites[index];
        if (!siteActive(cave, site)) continue;
        selected = index;
        break;
      }
      if (cave.work.plannedSite !== selected || announceTrip) {
        cave.work.plannedSite = selected;
        if (ctx.workPlanned) ctx.workPlanned(cave, selected);
      }
      return selected;
    };
    const selectWorkSite = (cave, resume = false) => {
      let index = cave.work.plannedSite;
      if (resume || index < 0 || !siteActive(cave, workSites[index])) index = planWorkSite(cave, resume);
      if (index < 0) return false;
      const work = cave.work, site = workSites[index];
      work.site = cave.weapon.workSite = index;
      work.index = 0;
      if (site.position) { if (site.position(cave, work.position) === false) return false; }
      else setVec(work.position, site.route[site.route.length - 1].x, 0, site.route[site.route.length - 1].z);
      work.phase = "outbound";
      work.targetReady = work.aimReady = false;
      work.blocked = false; work.blockedTime = 0;
      work.rest = cave.traits.maintainer ? WORK_REST_MIN + Math.random() * WORK_REST_SPREAD : 0;
      work.reloadSlot = work.direct = cave.pileApproach = false; work.reservedAt = Infinity;
      cave.act.kind = "work";
      cave.weapon.equipped = true;
      cave.avoidance.tx = NaN;
      // Publish an outbound trip with its surface route already planned.
      // Reload can start this phase after the frame's walking update.
      const paths = pathsFor(cave);
      if (paths && cave.pathing) paths.target(cave, site.route[0].x, site.route[0].z);
      return true;
    };
    const walkWorkTo = (cave, target, dt, followPath = true) => {
      const p = cave.root.position, work = cave.work, paths = followPath && !work.direct && pathsFor(cave);
      // The root faces the path. Leave the last cave target's pitch behind.
      setVec(cave.parts.head.rotation, 0, 0, 0);
      if (!paths && cave.pathing) {
        cave.pathing.tx = NaN; cave.pathing.index = cave.pathing.count;
        cave.pathing.targetX = target.x; cave.pathing.targetZ = target.z;
      }
      if (Math.hypot(target.x - p.x, target.z - p.z) < 0.12) { standPose(cave); return true; }
      if (paths && (!cave.avoidance.navigation.mode || cave.pathing.tx !== target.x || cave.pathing.tz !== target.z)) paths.target(cave, target.x, target.z);
      recoverWalker(cave, paths ? cave.pathing.targetX : target.x, paths ? cave.pathing.targetZ : target.z, dt, !!paths);
      let remaining = RUSH_SPEED * dt * (inBananas(cave) ? 0.5 : 1), moved = 0;
      while (remaining > 1e-8 && Math.hypot(target.x - p.x, target.z - p.z) >= 0.12) {
        if (paths && (!cave.avoidance.navigation.mode || cave.pathing.tx !== target.x || cave.pathing.tz !== target.z)) paths.target(cave, target.x, target.z);
        const step = walkToward(cave, paths ? cave.pathing.targetX : target.x, paths ? cave.pathing.targetZ : target.z, remaining);
        if (!step) break;
        moved += step; remaining -= step;
      }
      work.gait += moved * 5;
      if (moved) walkPose(cave, work.gait); else standPose(cave);
      p.y = groundY(cave);
      return Math.hypot(target.x - p.x, target.z - p.z) < 0.12;
    };
    const faceWork = (cave, target) => {
      const p = cave.root.position, dx = target.x - p.x, dz = target.z - p.z, distance = Math.hypot(dx, dz);
      cave.work.drawnTarget = target;
      cave.root.rotation.y = Math.atan2(dx, dz);
      cave.weapon.aimPitch = -Math.atan2(target.y - p.y - cave.traits.height * 0.45, distance);
      if (workBodyTarget) {
        cave.parts.head.rotation.x = -Math.atan2(target.y - p.y - cave.parts.head.position.y, distance);
        cave.parts.head.rotation.y = 0;
      }
    };
    // Mix the handle with the station arrival time once per visit. The island's clock is shared by pages
    // following the same trip. Use separate bits for the loop, direction and starting fraction.
    const startAim = (cave, site) => {
      if (!site.aimLoops) return;
      const work = cave.work;
      work.aimAt = cave.follow ? cave.follow.aimAt : elapsed * 1000;
      let seed = work.aimSeed ^ Math.round(work.aimAt);
      seed = Math.imul(seed ^ seed >>> 16, 0x7feb352d);
      seed = Math.imul(seed ^ seed >>> 15, 0x846ca68b);
      seed ^= seed >>> 16;
      work.loop = (seed & 255) % site.aimLoops;
      work.direction = seed & 256 ? 1 : -1;
      work.offset = (seed >>> 9) / 0x800000;
    };
    // Ease between body parts once per frame. A doorway already moves continuously, so following its
    // current point directly keeps the displayed rifle on the same path as the shots.
    const trackWork = (cave, dt) => {
      const work = cave.work, target = work.target, sight = work.sight;
      const sweep = work.targetReady && workSites[work.site]?.aimLoops;
      const k = !sweep && work.sightSite === work.site ? 1 - Math.exp(-10 * dt) : 1;
      work.sightSite = work.site;
      setVec(sight, lerp(sight.x, target.x, k), lerp(sight.y, target.y, k), lerp(sight.z, target.z, k));
      faceWork(cave, sight);
    };
    const aimWork = (cave, site, late = 0) => {
      const work = cave.work, p = cave.root.position;
      work.targetReady = work.aimReady = false;
      if (workBodyTarget) {
        if (site.aimLoops) {
          // Every bullet keeps the loop and fraction from its own shot, including two rounds in one frame.
          const age = (cave.follow ? cave.follow.clock : elapsed) - work.aimAt / 1000 - late;
          const phase = work.offset + work.direction * age / AIM_LAP;
          work.aimSample = work.loop + (phase - Math.floor(phase));
        } else work.aimSample = cave.weapon.shotsFired + cave.index;
        work.targetReady = !!workBodyTarget(cave, work.target, work.aimSample);
        if (!work.targetReady) {
          // Carry the rifle while watching the approaching companion. This
          // look target never enables firing outside the assigned cave.
          if (!workCompanionTarget || !workCompanionTarget(cave, work.target)) {
            if (!site.target) return false;
            site.target(cave, work.target);
          }
        }
      } else if (site.target) site.target(cave, work.target);
      else setVec(work.target, work.position.x + Math.sin(elapsed + cave.phase) * 2, p.y + 0.8, work.position.z - 3);
      faceWork(cave, work.target);
      work.aimReady = !workBodyTarget || work.targetReady;
      return !workBodyTarget || work.targetReady;
    };
    const runWork = (cave, dt) => {
      const work = cave.work, weapon = cave.weapon;
      if (!work.phase) {
        if (weapon.ammo >= AMMO_MAX) {
          if (!selectWorkSite(cave)) { standPose(cave); return; }
        } else {
          work.site = Math.min(workSites.length - 1, weapon.workSite || 0);
          work.phase = nearReload(cave) ? "reload" : "return";
          work.index = workSites[work.site].route.length - 1;
          planWorkSite(cave);
        }
      }
      const site = workSites[work.site];
      // A page following the room's host takes the phase and site from its frames but no place along the route: handed
      // back its Oogas, its own index can lie off either end of this one, and a thrown frame here would freeze the picture.
      if (!site) { work.phase = ""; standPose(cave); return; }
      const route = site.route;
      if (work.phase === "outbound") work.index = Math.max(0, Math.min(work.index, route.length));
      else if (work.phase === "return") work.index = Math.min(work.index, route.length - 1);
      if ((work.phase === "outbound" || work.phase === "station" || work.phase === "shoot") && !siteActive(cave, site)) {
        work.index = work.phase === "outbound" ? Math.min(work.index, route.length - 1) : route.length - 1;
        work.phase = "return"; cave.act.kind = "reload-return"; cave.avoidance.tx = NaN;
        planWorkSite(cave);
      }
      if ((work.phase === "return" || work.phase === "reload") && (work.plannedSite < 0 || !siteActive(cave, workSites[work.plannedSite]))) planWorkSite(cave);
      if (work.phase === "outbound") {
        const approach = route[route.length - 1], p = cave.root.position;
        if (work.index === route.length - 1 && site.approachDistance && Math.hypot(approach.x - p.x, approach.z - p.z) <= site.approachDistance) {
          work.phase = "station"; cave.avoidance.tx = NaN;
        } else if (work.index < route.length) {
          if (walkWorkTo(cave, route[work.index], dt)) { work.index++; cave.avoidance.tx = NaN; }
          return;
        } else {
          work.phase = "station";
        }
      }
      if (work.phase === "station") {
        // A nonworker can occupy a reserved shooting place after it was
        // selected. Walking around that body cannot reach its exact center.
        const occupied = spotOccupied(cave, work.position.x, work.position.y, work.position.z, true);
        work.blockedTime = occupied ? work.blockedTime + dt : 0;
        // An occupied place re-invokes the site's position hook every 0.8 s by
        // design. It is also the place-cycling hook, so it must be total and bounded.
        if (work.blockedTime >= 0.8 && site.position) {
          work.blockedTime = 0;
          const x = work.position.x, y = work.position.y, z = work.position.z, place = work.place;
          if (site.position(cave, work.position, true) !== false && Number.isFinite(work.position.x)
            && Number.isFinite(work.position.y) && Number.isFinite(work.position.z)) {
            if (work.position.x !== x || work.position.y !== y || work.position.z !== z) {
              resetWalkerRoute(cave); cave.progress.backoff = 0;
            }
          } else {
            setVec(work.position, x, y, z); work.place = place;
          }
        }
        if (walkWorkTo(cave, work.position, dt, !site.approachDistance)) {
          work.phase = "shoot"; work.direct = false; work.timer = 0.2 + cave.index * 0.07; work.emptyTime = work.blockedTime = 0;
          startAim(cave, site);
          aimWork(cave, site);
        }
      } else if (work.phase === "shoot") {
        if (site.approachDistance && Math.hypot(cave.root.position.x - work.position.x, cave.root.position.z - work.position.z) > 0.45) {
          stopBurst(cave); work.phase = "station"; cave.avoidance.tx = NaN;
          return;
        }
        work.blockedTime = work.blocked ? work.blockedTime + dt : 0;
        if (work.blockedTime >= 0.6 && site.position) {
          work.blockedTime = 0;
          if (site.position(cave, work.position, true) !== false) {
            stopBurst(cave); work.blocked = false; work.phase = "station"; cave.avoidance.tx = NaN;
            return;
          }
        }
        standPose(cave);
        cave.act.kind = "work";
        const targetReady = aimWork(cave, site);
        if (targetReady) work.timer -= dt;
        else work.timer = Math.max(0.2, work.timer);
        if (targetReady && work.timer <= 0 && weapon.ammo > 0 && !weapon.burstRemaining && weapon.cooldown <= 0) {
          if (fireWeapon(cave, work.target)) work.timer = 0.22 + (cave.index % 3) * 0.045;
          else if (work.blocked) work.timer = 0.15;
        }
        if (!weapon.ammo && !weapon.swapTime) {
          // Send the companion ahead as soon as this cave's last shot is
          // fired. The owner's empty-rifle pause and reload trip are separate.
          if (!work.emptyTime && !(hasMagazine(cave) && magazineAmmo(cave, fullestMagazine(cave)) > 0))
            planWorkSite(cave, false, true);
          // Let the last banana land while the visibly empty rifle remains
          // aimed into the cave, then lower it for the return to the pile.
          work.emptyTime += dt;
          if (work.emptyTime >= 0.45) {
            if (hasMagazine(cave) && magazineAmmo(cave, fullestMagazine(cave)) > 0 && swapMagazine(cave)) {
              work.emptyTime = 0;
            } else {
              work.phase = "return"; work.index = route.length - 1;
              cave.act.kind = "reload-return"; cave.avoidance.tx = NaN;
              // The next cave was announced on the final shot. A companion
              // whose next shift is here stays inside through the reload.
            }
          }
        }
      } else if (work.phase === "return") {
        if (work.index >= 0) {
          const point = route[work.index], direct = site.approachDistance && work.index === route.length - 1;
          if (direct && Math.hypot(point.x - cave.root.position.x, point.z - cave.root.position.z) < 0.8) {
            work.index--; cave.avoidance.tx = NaN;
          } else {
            if (walkWorkTo(cave, point, dt, !direct)) { work.index--; cave.avoidance.tx = NaN; }
            return;
          }
        }
        if (work.index < 0) {
          if (!work.reloadSlot || !cave.slot || !slotAvailable(cave, cave.slot)) {
            const slot = closestSlot(cave);
            if (!slot) { standPose(cave); return; }
            cave.slot = slot; work.reloadSlot = true; work.reservedAt = elapsed; cave.pileApproach = false;
          }
          // A passive meadow leg keeps its reserved slot along the authored ring. The direct approach re-picks the
          // nearest slot it can sweep to past props and the pile, which swings a walker on the ring to another slot.
          const direct = !fixedTrip(cave) && approachPile(cave);
          if (walkWorkTo(cave, cave.slot, dt, !direct)) { work.phase = "reload"; work.direct = false; cave.act.kind = "reload"; }
        }
      } else if (work.phase === "reload") {
        standPose(cave);
        cave.root.rotation.y = Math.atan2(-cave.root.position.x, -cave.root.position.z);
        if (!nearReload(cave)) { work.phase = "return"; work.index = -1; return; }
        if (!reloadMissing(cave)) {
          if (weapon.reloadHandoff) return;
          // Loaded and in no hurry: stand at the pile before the next trip.
          if (work.rest > 0) { work.rest -= dt; return; }
          selectWorkSite(cave);
          return;
        }
        if (!weapon.reloading) startReload(cave);
        runReload(cave, dt);
      }
    };
    // A followed Ooga (island-world.js): the island's world says where it stands, which way it faces and what it does,
    // written into `cave.follow` each frame (`act` as island-sim.js `ACT` numbers it, `site` the cave it works or -1);
    // the crew poses it as it poses its own: walking, idling and sitting (with its lines and the donation cheer), aiming
    // into its cave and firing its bursts there, and eating its magazine back at the pile.
    const FOLLOW_STAND = 1, FOLLOW_SIT = 2, FOLLOW_WALK = 3, FOLLOW_AIM = 4, FOLLOW_FIRE = 5, FOLLOW_RELOAD = 6;
    const runFollow = (cave, dt) => {
      const f = cave.follow, p = cave.root.position, w = cave.weapon, work = cave.work, a = cave.act;
      const moved = Math.hypot(f.x - p.x, f.z - p.z), working = cave.state === "working";
      p.x = f.x; p.z = f.z;
      cave.root.rotation.y = f.heading;
      work.site = f.site;
      const fresh = f.act !== cave.followAct;
      if (fresh) {
        if (cave.followAct === FOLLOW_RELOAD && w.reloading) stopReload(cave, true);
        if (f.act === FOLLOW_STAND || f.act === FOLLOW_SIT) { a.kind = "idle"; a.said = false; a.sayAt = elapsed + 0.8 + Math.random() * 2; a.until = Infinity; }
        // A fresh magazine for each cave: the bananas on the rifle count down as it fires.
        if (f.act === FOLLOW_AIM) w.ammo = AMMO_MAX;
        cave.followAct = f.act;
      }
      a.spot.sit = f.act === FOLLOW_SIT && !working;
      if (f.act === FOLLOW_WALK) {
        if (working) setVec(cave.parts.head.rotation, 0, 0, 0);
        work.phase = working && f.site >= 0 ? "outbound" : "";
        a.kind = working ? "work" : "wander";
        cave.followGait += moved * 5;
        if (moved > 1e-5) walkPose(cave, cave.followGait); else { standPose(cave); p.y = groundY(cave) + cave.hop; }
        return;
      }
      // A resting Ooga stands up once, as it starts resting, and is posed whole that frame: `runIdle` poses it only on
      // its animation's due frames, so far off a stand every frame would undo its seat between them.
      if (f.act === FOLLOW_STAND || f.act === FOLLOW_SIT || !working) {
        if (fresh) {
          const an = cave.animation;
          standPose(cave);
          if (!an.due) { an.due = true; an.dt = an.pending; an.pending = 0; }
        }
        work.phase = ""; runIdle(cave, dt); return;
      }
      standPose(cave);
      p.y = groundY(cave) + cave.hop;
      if (f.act === FOLLOW_AIM || f.act === FOLLOW_FIRE) {
        const site = workSites && workSites[f.site];
        work.phase = "shoot"; a.kind = "work"; w.equipped = true;
        if (site && site.target) {
          if (site.aimLoops && work.aimAt !== f.aimAt) startAim(cave, site);
          aimWork(cave, site);
          if (f.act === FOLLOW_FIRE && canFire(cave)) fireWeapon(cave, work.target);
        }
        return;
      }
      work.phase = "reload"; a.kind = "reload";
      cave.root.rotation.y = Math.atan2(-p.x, -p.z);
      if (!w.reloading && canReload(cave)) startReload(cave);
      runReload(cave, dt);
    };
    const quoteFor = () => {
      const table = ctx.phase ? PHASE_QUOTES[ctx.phase()] : IDLE_QUOTES;
      return table[Math.floor(Math.random() * table.length)];
    };
    const idleSay = (cave) => {
      const voice = contributors.voiceFor(cave.traits.name);
      if (voice && Math.random() < VOICE_MIX) ctx.fx.say(cave, voice.idle[Math.floor(Math.random() * voice.idle.length)], VOICE_SECONDS);
      else ctx.fx.say(cave, quoteFor(), 2);
    };
    const runYawn = (cave) => {
      // Re-armed in every phase so the stagger holds when midnight arrives mid-visit.
      if (ctx.phase && elapsed > cave.yawnAt) {
        cave.yawnAt = elapsed + 25 + Math.random() * 30;
        if (ctx.phase() === "midnight") cave.yawn = YAWN_DUR;
      }
      if (cave.yawn <= 0) return false;
      const parts = cave.parts;
      const k = Math.sin((1 - cave.yawn / YAWN_DUR) * Math.PI);
      parts.armR.rotation.x = parts.armL.rotation.x = -0.2 - 2.2 * k;
      parts.head.rotation.x = -0.25 * k;
      parts.snack.visible = false;
      return true;
    };
    const runIdle = (cave, dt) => {
      const parts = cave.parts, a = cave.act;
      cave.root.position.y = groundY(cave) + cave.hop;
      const sitting = cave.state === "chilling" && a.spot.sit && cave.hop === 0;
      if (sitting && cave.legForm) parts.legR.seatHeight = .08 * cave.traits.height;
      if (cave.animation.due) poseSeatedLegs(parts, sitting ? "ground" : "stand");
      if (sitting) {
        blinkAtFire(cave);
        // Only the resting pose is lowered; support and hops still use standing feet.
        cave.restLower = Math.max(0, cave.baseY - cave.traits.height * 0.08);
        cave.root.position.y -= cave.restLower;
      }
      if (cave.animation.due) parts.torso.scale.y = 1 + Math.sin(elapsed * 2.2 + cave.phase) * 0.015;
      if (cave.cheer > 0) {
        const wave = Math.sin(elapsed * 14 + cave.phase) * 0.35;
        parts.armR.rotation.x = -2.6 + wave;
        parts.armL.rotation.x = -2.6 - wave;
        parts.head.rotation.x = -0.15;
        return;
      }
      if (cave.catchT > 0) {
        const k = cave.catchT;
        parts.armR.rotation.x = -0.2 - k * 1.6;
        parts.armL.rotation.x = -0.2 - k * 1.6;
        parts.head.rotation.x = -k * 0.2;
        return;
      }
      if (cave.state !== "chilling" && runYawn(cave)) return;
      if (cave.animation.due) {
        if (sitting) {
          // Watch the fire between glances. Ease out, hold, then return without sweeping through to the other side.
          const seed = cave.idleSeed, t = elapsed + 18 * seed, glance = t % 9;
          const k = CALM.matches ? 0 : ease.inOutQuad(clamp(Math.min(glance, 2.8 - glance) / 0.85, 0, 1));
          parts.head.rotation.y = (t % 18 < 9 ? 0.13 : -0.1) * k;
          parts.head.rotation.x = 0.1 - 0.032 * k;
        } else {
          parts.head.rotation.y = Math.sin(elapsed * 0.9 + cave.phase) * 0.55;
          parts.head.rotation.x = 0.08 + Math.sin(elapsed * 0.5 + cave.phase) * 0.1;
        }
        const arm = sitting ? -0.75 : -0.2, step = cave.animation.dt;
        parts.armL.rotation.x = damp(parts.armL.rotation.x, arm, 10, step);
        parts.armR.rotation.x = damp(parts.armR.rotation.x, arm, 10, step);
      }
      if (!a.said && elapsed > a.sayAt) {
        a.said = true;
        if (Math.random() < 0.6) idleSay(cave);
      }
      // A followed Ooga's next move is the island's world's, not this one's.
      if (cave.follow) return;
      if (cave.state === "chilling" && ctx.npcRouteBlocked && ctx.npcRouteBlocked(cave, cave.root.position.x, cave.root.position.y - cave.baseY, cave.root.position.z)) { startWander(cave); return; }
      if (elapsed < a.until) return;
      parts.head.rotation.y = 0;
      parts.head.rotation.x = 0;
      if (cave.state === "chilling") {
        if (wanderSpot) startWander(cave);
        else a.until = elapsed + chillPause(cave);
        return;
      }
      if (!wanderSpot || (world.level >= 1 && (a.trips >= TRIPS_MAX || Math.random() < 0.45))) {
        a.kind = "eat";
        walkToSlot(cave, true);
        if (cave.walk) cave.walk.speed = 1.6;
      } else {
        startWander(cave);
      }
    };
    const footSparks = (cave, power) => { if (effectDetail()) soleSparks(ctx.fx, cave, power); };
    const runRocketJump = (cave, dt) => {
      const burning = jetpackRefills(cave) && cave.rocketJumpTime > 0 && cave.rocketJumpHeld && cave.hopV > 0 && !cave.health.stunned;
      if (!burning) cave.rocketJumpTime = 0;
      else {
        const burn = Math.min(dt, cave.rocketJumpTime);
        // Half gravity for twice the ordinary apex time gives exactly the
        // height of two full jumps timed at their apices, without jetpack fuel.
        cave.hopV += WALK.gravity * burn * 0.5;
        cave.rocketJumpTime -= burn;
        cave.rocketPuff -= dt;
        if (cave.rocketPuff <= 0) { cave.rocketPuff = effectDetail() === 2 ? JET_PUFF : JET_PUFF * 4; footSparks(cave, 1); }
      }
      cave.parts.jetpack.visible = burning;
      cave.parts.jetFlame.visible = burning;
      if (burning) cave.parts.jetFlame.scale.y = 0.7 + Math.sin(elapsed * 40 + cave.phase) * 0.3;
    };
    const runJet = (cave, dt, driving, liftOnly) => {
      const jet = cave.jet;
      if (!jetpackRefills(cave)) cave.jetRecovering = false;
      if (cave.jetRecovering) jet.thrust = false;
      const hover = cave.pet?.solo?.flight && cave.jetFuel > 0 && !cave.jetRecovering;
      const moving = !liftOnly && driving && !cave.jetRecovering && (cave.hop > 0 || cave.hopV > 0) && (cave.pet?.mount || hover
        ? Math.hypot(cave.pet.drive[0] - cave.pet.x, cave.pet.drive[2] - cave.pet.z) > 0
        : Math.hypot(steer.x, steer.z) > 0.05);
      // One tank. The parked pilot burns at idle even with the pet throttle released.
      jet.power = hover && !jet.thrust ? 1 : (jet.thrust ? 2 : 0) + (moving ? 1 : 0);
      jet.spending = jet.power > 0;
      // A character's own thrusters can hold less than the standard pack: the gauge
      // still reads its own tank, that tank is just a shorter burn.
      if (jet.spending) cave.jetFuel = Math.max(0, cave.jetFuel - dt * jet.power / (JET_MOVE_SECONDS * jetTank(cave)));
      if (cave.jetFuel < 1e-10) { cave.jetFuel = 0; jet.thrust = false; jet.power = 0; }
      // A throw can already be rising faster than the pack's powered speed.
      // Thrust must not erase that momentum when the visitor first presses it.
      if (!hover && jet.thrust && cave.hopV < JET_RISE) {
        cave.hopV = Math.min(cave.hopV + JET_ACCEL * dt, JET_RISE);
      }
      if (jet.power) {
        jet.puff -= dt;
        if (jet.puff <= 0) {
          const detail = effectDetail();
          jet.puff = detail === 2 ? JET_PUFF : JET_PUFF * 4;
          if (detail) jetSparks(ctx.fx, cave, jet.power);
        }
      }
      jet.flame.visible = jet.power > 0;
      if (jet.power) jet.flame.scale.y = (0.7 + Math.sin(elapsed * 40 + cave.phase) * 0.3) * jet.power / 2;
    };
    // Flying is also blocked by rock standing above him.
    const canStep = (cave, flying, fromX, fromZ, toX, toZ) =>
      (cave !== player || !ctx.lounge?.dragging || ctx.lounge.canTow(toX, toZ)) && clearStep(cave, flying, fromX, fromZ, toX, toZ);
    const clearStep = (cave, flying, fromX, fromZ, toX, toZ) => {
      const y = cave.root.position.y - cave.baseY;
      // Step smoothing raises the drawing only.
      const height = cave.bodyHeight;
      // On foot, the scene's own walkers are bodies to walk round, not through.
      if (!flying && cave.hop <= 0 && (!shoulderClear(cave, toX, toZ)
        || !outsideClear(fromX, fromZ, toX, toZ, y, height, cave.bodyRadius, false, false, cave === player))) return false;
      // Other players hold off a jump or a flight as they do a walk, so neither comes down inside one.
      if ((flying || cave.hop > 0) && !outsideClear(fromX, fromZ, toX, toZ, y, height, cave.bodyRadius, false, true)) return false;
      return flying || cave.hop > 0
        ? flyable(fromX, fromZ, toX, toZ, y, height, cave) && groundAt(toX, toZ, y, y, cave) <= y
        : walkable(fromX, fromZ, toX, toZ, y, height, cave);
    };
    const SLIDE = { x: 0, z: 0 };
    const movePlayer = (cave, flying, dx, dz) => {
      const p = cave.root.position, steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / PLAYER_STEP));
      dx /= steps;
      dz /= steps;
      for (let i = 0; i < steps; i++) {
        const speed = inBananas(cave) ? 0.5 : 1, sx = dx * speed, sz = dz * speed;
        const distance = Math.hypot(sx, sz);
        if (!flying && distance > 1e-8 && shoulderStep(cave, sx / distance, sz / distance, distance, false) >= 0) continue;
        if (canStep(cave, flying, p.x, p.z, p.x + sx, p.z + sz)) {
          p.x += sx;
          p.z += sz;
        } else if (ctx.slideStep && ctx.slideStep(cave, flying, p.x, p.z, p.x + sx, p.z + sz, SLIDE)
          && canStep(cave, flying, p.x, p.z, SLIDE.x, SLIDE.z)) {
          // A scene that knows its walls' faces turns a step into one along the face it ran into.
          p.x = SLIDE.x;
          p.z = SLIDE.z;
        } else {
          if (sx && canStep(cave, flying, p.x, p.z, p.x + sx, p.z)) p.x += sx;
          if (sz && canStep(cave, flying, p.x, p.z, p.x, p.z + sz)) p.z += sz;
        }
        if (!flying && cave.hop === 0) p.y = groundY(cave);
      }
    };
    const clearFlight = cave => {
      if (cave.root.poseOffset === cave.flightOffset) cave.root.poseOffset = null;
    };
    const fitFlight = cave => {
      clearFlight(cave);
      if (!ctx.ceilingAt || !cave.jet || cave.root.poseOffset || cave.pet?.mount || cave.grabbedBy || !cave.root.visible) return;
      const local = cave === player, p = cave.root.position, feet = p.y - cave.baseY;
      const ceiling = local ? cave.flightCeiling : ctx.ceilingAt(p.x, p.z, feet, cave, false);
      if (ceiling === Infinity) return;
      const air = local ? cave.hop : feet - groundAt(p.x, p.z, feet, feet, cave);
      const lift = flightLift(cave, ceiling, feet, cave.bodyHeight, air);
      if (lift) {
        cave.flightOffset.y = lift;
        cave.root.poseOffset = cave.flightOffset;
      }
    };
    const clampPlayerCeiling = (cave, ground, feet = cave.root.position.y - cave.baseY) => {
      if (!ctx.ceilingAt) return;
      const p = cave.root.position, ceiling = ctx.ceilingAt(p.x, p.z, feet, cave);
      cave.flightCeiling = ceiling;
      const m = cave.pet?.mount;
      const height = m ? m.clearance + (m.t < 1 || m.off ? PLAY_BODY.radius : 0) : cave.bodyHeight;
      const limit = Math.max(0, ceiling - (ground - cave.baseY) - height);
      // Held thrust keeps contact instead of integrating a gravity drop between impulses; a higher roof releases it.
      const held = cave.jet && cave.jet.thrust && feet + height >= ceiling - 1e-7;
      if (cave.hop <= limit && !held) return;
      cave.hop = limit;
      cave.hopV = held ? 0 : Math.min(cave.hopV, 0);
    };
    // A ladder owns a vertical body rectangle and a separate horizontal footprint. The top quarter of the
    // vertical rectangle clearing the landing starts the inward handoff; feet still rise at climbing speed.
    const ladderPose = (cave) => {
      const mix = cave.ladder.mix;
      standPose(cave);
      poseGait(cave, GAIT.ladder, cave.act.phase, mix);
      cave.parts.head.rotation.x = -0.1 * mix;
      cave.parts.snack.visible = false;
    };
    const leaveLadder = (cave, cooldown = 0.35) => {
      const l = cave.ladder;
      l.plane = null; l.cooldown = cooldown; l.mix = 0; l.descentHeld = false;
      cave.hop = Math.max(0, cave.root.position.y - groundY(cave));
      cave.hopV = 0; cave.jumps = cave.hop > 0 ? 1 : 0;
      standPose(cave);
    };
    const runLadder = (cave, dt, driving) => {
      const l = cave.ladder;
      if (!l) return false;
      const p = cave.root.position, feet = p.y - cave.baseY;
      l.cooldown = Math.max(0, l.cooldown - dt);
      if (!l.plane && driving && l.cooldown === 0 && (steer.x || steer.z) && !cave.jet?.thrust) {
        for (const plane of ctx.ladders) {
          if (feet < plane.bottom - 0.1 || feet > plane.top + 0.15) continue;
          if (plane.bunk && (!plane.bunk.visible || cave.leap.thrown || cave.hopV !== 0)) continue;
          const dx = p.x - plane.x, dz = p.z - plane.z, along = dx * plane.nx + dz * plane.nz;
          const across = dx * plane.nz - dz * plane.nx, outward = steer.x * plane.nx + steer.z * plane.nz;
          const gap = plane.gap ?? cave.bodyRadius * 0.5, half = plane.width / 2;
          // At the top the outward walking command becomes descent until released, so a held W cannot
          // immediately reverse the mount and put the character back on the deck.
          const fromTop = Math.abs(feet - plane.top) < 0.15 && outward > 0.05;
          const fromFace = feet < plane.top - 0.15 && outward < -0.05;
          // Catch a stride crossing the rungs before a short Ooga can step onto the mattress underneath.
          const reach = plane.bunk ? Math.max(0.08, -outward * PLAYER_SPEED * steer.speed * dt) : 0.08;
          if ((!fromTop && !fromFace) || Math.abs(across) > (plane.bunk ? half : half - 0.1)
            || along < -cave.bodyRadius || along > gap + reach) continue;
          l.plane = plane; l.across = across; l.along = along;
          l.descentHeld = fromTop && steer.forward > 0.05;
          l.flat.width = l.vertical.width = cave.bodyRadius * 2;
          l.flat.depth = cave.bodyRadius * 2; l.vertical.height = cave.bodyHeight;
          clearShoulder(cave);
          cave.hopV = 0; cave.leap.vx = cave.leap.vz = cave.leap.land = 0;
          cave.leap.thrown = cave.leap.rageThrown = false;
          break;
        }
      }
      if (!l.plane) return false;
      if (l.plane.bunk && !l.plane.bunk.visible) { leaveLadder(cave); return false; }
      const plane = l.plane, height = l.vertical.height;
      if (steer.forward <= 0.05) l.descentHeld = false;
      const gap = plane.gap ?? cave.bodyRadius * 0.5, inset = plane.inset;
      const speed = LADDER_SPEED * (driving ? steer.speed : 1);
      // Narrow bunk ladders follow pressure into or away from the rungs even with the camera turned.
      const inward = -(steer.x * plane.nx + steer.z * plane.nz);
      const axis = !driving ? -1 : plane.bunk ? (Math.abs(inward) > 0.05 ? inward : 0)
        : l.descentHeld ? -steer.forward : steer.forward;
      const side = driving && !plane.bunk ? steer.strafe : 0, step = speed * dt / Math.max(1, Math.hypot(axis, side));
      // Clear the solid mattress edge before moving vertically. On reaching its top, step across.
      const landing = plane.bunk && feet >= plane.top - 1e-7 && axis > 0;
      const align = plane.bunk && !landing && Math.abs(l.along - gap) > 1e-6;
      const nextFeet = align ? feet : clamp(feet + axis * step, plane.bottom, plane.top);
      const across = plane.bunk ? l.across - clamp(l.across, -Math.abs(axis) * step, Math.abs(axis) * step)
        : clamp(l.across - side * step, -plane.width / 2 + 0.1, plane.width / 2 - 0.1);
      // Open landings start blending onto the deck at 25% exposure.
      const exposed = clamp((nextFeet + height - plane.top) / height, 0, 1);
      const blend = clamp((exposed - 0.25) / 0.75, 0, 1);
      const landingTarget = lerp(gap, -inset, blend);
      const target = plane.bunk ? (landing ? -inset : gap)
        : axis < 0 ? Math.max(l.along, landingTarget) : Math.min(l.along, landingTarget);
      const along = axis === 0 ? l.along : l.along + clamp(target - l.along, -speed * dt, speed * dt);
      const nx = plane.x + plane.nz * across + plane.nx * along;
      const nz = plane.z - plane.nx * across + plane.nz * along;
      // Check scenery at the actual feet height; a ladder never grants passage through a machine or wall.
      if (!flyable(p.x, p.z, nx, nz, Math.min(feet, nextFeet), cave.bodyHeight, cave)) return true;
      l.along = along; l.across = across; p.x = nx; p.z = nz; p.y = cave.baseY + nextFeet;
      cave.hop = Math.max(0, p.y - groundY(cave)); cave.hopV = 0;
      cave.root.rotation.y = Math.atan2(-plane.nx, -plane.nz);
      l.vertical.overlap = 1 - exposed;
      l.flat.overlap = clamp((l.flat.depth / 2 - along) / l.flat.depth, 0, 1);
      l.mix = plane.bunk ? clamp((along + inset) / (gap + inset), 0, 1) : 1 - blend;
      cave.act.phase += Math.hypot(axis, side) * dt * 8;
      ladderPose(cave);
      if (axis > 0 && nextFeet >= plane.top && along <= -inset + 1e-6
        || axis < 0 && nextFeet <= plane.bottom && along >= gap - 1e-6) leaveLadder(cave, plane.bunk ? 0 : 0.35);
      return true;
    };
    const runPlayer = (cave, dt, driving = true) => {
      if (runLadder(cave, dt, driving)) return;
      const p = cave.root.position, leap = cave.leap;
      const fromX = p.x, fromZ = p.z;
      const wasGround = groundY(cave);
      const onGorilla = ctx.standingOnGorilla && ctx.standingOnGorilla(cave, wasGround);
      const liftOnly = !!ctx.jetpackLiftOnly?.(cave);
      if (cave.jet) runJet(cave, dt, driving, liftOnly);
      else if (cave.traits.footRockets) runRocketJump(cave, dt);
      clampPlayerCeiling(cave, wasGround);
      p.y = wasGround + cave.hop;
      if (!liftOnly && !cave.pet?.drive && cave.jet && cave.jet.thrust && ctx.glideJetCeiling && ctx.glideJetCeiling(cave, dt)) cave.hopV = Math.max(cave.hopV, JET_RISE);
      // A lift-only pack leaves walking, sprinting and ordinary air control intact.
      const flying = !liftOnly && !!cave.jet && !cave.jetRecovering && cave.jetFuel > 0 && (cave.jet.thrust || cave.hop > 0.05);
      const len = driving ? Math.hypot(steer.x, steer.z) : 0;
      const jetSteering = leap.thrown && flying && len > 0.05;
      if (len > 0.05) {
        if (jetSteering) {
          // A steered flight is the visitor's again: Oogas, short props and
          // decor block it as they do any other flight.
          leap.rageThrown = false;
          // Counter-thrust steers the actual throw velocity, not a second
          // displacement that an outward throw can permanently overpower.
          const speed = Math.min(1, len) * JET_SPEED, vx = leap.vx, vz = leap.vz;
          const dx = steer.x / len * speed - vx, dz = steer.z / len * speed - vz;
          const difference = Math.hypot(dx, dz), burn = Math.min(dt, difference / JET_ACCEL);
          const blend = difference > 0 ? Math.min(1, JET_ACCEL * dt / difference) : 0;
          leap.vx += dx * blend; leap.vz += dz * blend;
          // Integrate the acceleration and any constant-speed remainder so
          // braking and reversal cover the same distance at every frame rate.
          movePlayer(cave, flying, (vx + leap.vx) * 0.5 * burn + leap.vx * (dt - burn),
            (vz + leap.vz) * 0.5 * burn + leap.vz * (dt - burn));
        } else {
          const k = Math.min(1, len) * (flying ? JET_SPEED : PLAYER_SPEED * steer.speed) * dt;
          pushBlock = null;
          if (cave !== player || !ctx.lounge?.dragging || ctx.lounge.turnTow(flying, steer.x, steer.z, clearStep))
            movePlayer(cave, flying, steer.x / len * k, steer.z / len * k);
          if (cave === player) pushOn(flying ? 0 : k, fromX, fromZ, dt);
        }
        const heading = Math.atan2(steer.x, steer.z);
        if (!cave.weapon.aiming && Math.abs(steer.forward) > 0.05 && Math.abs(steer.strafe) <= 0.05) cave.root.rotation.y = heading;
        else if (!cave.weapon.aiming) cave.root.rotation.y += Math.atan2(Math.sin(heading - cave.root.rotation.y), Math.cos(heading - cave.root.rotation.y)) * Math.min(1, 12 * dt) * (1 - steer.view);
        cave.act.phase += dt * 10 * steer.speed * (steer.view > 0 && steer.forward < -0.05 ? -1 : 1);
        const positionY = p.y;
        walkPose(cave, cave.act.phase, cave.parts.shinR ? clamp((steer.speed - 1) / (WALK.run - 1), 0, 1) : 0);
        p.y = positionY;
        if (steer.view > 0) closeWalkPose(cave);
        cave.parts.snack.visible = false;
      } else {
        if (cave === player) pushStall = 0;
        cave.act.phase = 0;
        standPose(cave);
        cave.parts.torso.scale.y = 1 + Math.sin(elapsed * 2.2 + cave.phase) * 0.015;
      }
      if (cave.hop > 0 && !cave.pet?.drive && (leap.vx || leap.vz) && !jetSteering) {
        const dx = leap.vx * dt, dz = leap.vz * dt;
        movePlayer(cave, flying, dx, dz);
        if (!leap.thrown) {
          leap.vx = damp(leap.vx, 0, WALK.ledgeDrag, dt);
          leap.vz = damp(leap.vz, 0, WALK.ledgeDrag, dt);
        }
        flyPose(cave);
      }
      if (flying || liftOnly && cave.jet?.thrust) flyPose(cave);
      else if (cave.hop > 0 && ctx.abyssAt && ctx.abyssAt(p.x, p.z, p.y - cave.baseY, cave)) poseGait(cave, GAIT.fall);
      // Airborne he holds a world height, so ground steps never lift him.
      if (flying || cave.hop > 0) cave.hop = Math.max(0, cave.hop + wasGround - groundY(cave));
      else {
        // Off a ledge the new support is the lower layer, and the height line below would snap him down in one frame.
        // Carry the drop in hop instead, so he leaves at his old height and falls forward.
        const drop = wasGround - groundY(cave);
        if (drop > STEP) {
          cave.hop += drop;
          // Platform games can keep walk-offs as ordinary falls; only explicit jump input adds lift.
          if (!onGorilla && !inBananas(cave) && ctx.autoLedgeJump?.(cave) !== false) {
            cave.hopV = Math.max(cave.hopV, WALK.ledgeRise);
            // Aim may face away from travel. Leaving the same ledge must
            // carry the same motion in combat and carry views.
            const dx = p.x - fromX, dz = p.z - fromZ, distance = Math.hypot(dx, dz);
            leap.vx = (distance > 1e-7 ? dx / distance : Math.sin(cave.root.rotation.y)) * WALK.ledgeSpeed;
            leap.vz = (distance > 1e-7 ? dz / distance : Math.cos(cave.root.rotation.y)) * WALK.ledgeSpeed;
          }
        }
      }
      // Only this line sets the height, so nothing compounds.
      const ground = groundY(cave);
      // A fresh ledge fall is still above the cave roof; query the ceiling at that world height, not the apron's.
      clampPlayerCeiling(cave, ground, ground - cave.baseY + cave.hop);
      cave.root.position.y = ground + cave.hop;
      if (grounded(cave)) cave.jumps = 0;
      else cave.jumps = Math.max(1, cave.jumps);
      if (cave.hop === 0 && (leap.vx || leap.vz || leap.thrown)) {
        leap.vx = leap.vz = 0;
        leap.thrown = leap.rageThrown = false;
        leap.land = 0.25;
        ctx.fx.burst(p.x, p.y + 0.05, p.z, 6, LAND_DUST, 1.2);
      }
      if (leap.land > 0) {
        leap.land = Math.max(0, leap.land - dt);
        cave.parts.torso.scale.y = 1 - leap.land * 0.6;
      }
      if (cave.catchT > 0) {
        const k = cave.catchT;
        cave.parts.armR.rotation.x = -0.2 - k * 1.6;
        cave.parts.armL.rotation.x = -0.2 - k * 1.6;
        cave.parts.head.rotation.x = -k * 0.2;
      } else cave.parts.head.rotation.x = 0;
      if (cave.pushT > 0) {
        cave.pushT = Math.max(0, cave.pushT - dt);
        const k = 1 - cave.pushT / PUSH_TIME, w = pushWeight(k), to = pushReach(k), arms = cave.parts;
        arms.armR.rotation.x += (to - arms.armR.rotation.x) * w;
        arms.armL.rotation.x += (to - arms.armL.rotation.x) * w;
      }
    };
    const runRoofEscape = (cave, dt) => {
      if (!ctx.npcCaveRoofAt || cave.humanControlled || cave.health.stunned || cave.jet) return false;
      const escape = cave.roofEscape, p = cave.root.position;
      if (!escape.active) {
        if (!grounded(cave) || !ctx.npcCaveRoofAt(p.x, p.y - cave.baseY, p.z)) return false;
        escape.active = true; escape.jumping = false; escape.blocked = 0;
        resetWalkerRoute(cave); stopBurst(cave);
      }
      if (escape.jumping) {
        if (grounded(cave)) {
          escape.active = escape.jumping = false; escape.blocked = 0;
          resetWalkerRoute(cave);
          return false;
        }
        // Keep the inward running momentum throughout the fall. The usual
        // airborne sweep, ceiling clamp and support query own the landing.
        const distance = Math.hypot(p.x, p.z);
        cave.leap.vx = distance ? -p.x / distance * RUSH_SPEED : 0;
        cave.leap.vz = distance ? -p.z / distance * RUSH_SPEED : 0;
        runPlayer(cave, dt, false);
        return true;
      }
      if (p.y - cave.baseY <= STEP && !ctx.npcCaveRoofAt(p.x, p.y - cave.baseY, p.z)) {
        escape.active = false; resetWalkerRoute(cave); return false;
      }
      let remaining = RUSH_SPEED * dt, moved = 0;
      while (remaining > 1e-8) {
        const distance = Math.hypot(p.x, p.z);
        if (distance < 0.1) { escape.active = false; return false; }
        const sx = -p.x / distance, sz = -p.z / distance, feet = p.y - cave.baseY;
        const ahead = groundAt(p.x + sx * 0.75, p.z + sz * 0.75, feet, feet, cave);
        if (feet - ahead > STEP || escape.blocked >= 0.4) {
          escape.jumping = true; escape.blocked = 0;
          cave.root.rotation.y = Math.atan2(sx, sz);
          clearShoulder(cave);
          cave.hopV = JUMP_SPEED; cave.jumps = 1;
          cave.leap.vx = sx * RUSH_SPEED; cave.leap.vz = sz * RUSH_SPEED;
          cave.parts.snack.visible = false;
          flyPose(cave);
          return true;
        }
        const step = walkToward(cave, 0, 0, remaining);
        if (!step) { escape.blocked += dt; break; }
        escape.blocked = 0; moved += step; remaining -= step;
      }
      if (moved) {
        cave.act.phase += moved * 5;
        walkPose(cave, cave.act.phase);
        p.y = groundY(cave);
      } else standPose(cave);
      cave.parts.snack.visible = false;
      return true;
    };
    // The NPC host's colourway, on a page following it.
    const setTint = wearTint;
    // A hand toggle restarts the timer too, so it does not flip again seconds later.
    const toggleTint = (cave) => {
      if (!cave || !cave.tint) return false;
      swapTint(cave);
      cave.tintState ^= 1;
      cave.tintTime = tintWait();
      cave.tintHold = TINT_HOLD;
      return true;
    };
    // Only settled cosmetic poses may wait. Work, travel, sleep marks and all
    // other behavior still consume every frame's dt, independently of the view.
    const prepareAnimation = (cave, dt) => {
      const a = cave.animation, w = cave.weapon, bed = cave.bedTravel;
      const resting = cave.state === "sleeping" && (!bed.mode || bed.mode === "rest" && bed.roll === 1)
        || (cave.state === "working" || cave.state === "chilling") && cave.act.kind === "idle" && !bed.mode;
      const quiet = resting && cave !== player && !cave.remoteControlled && !cave.walk && !cave.build
        && !cave.hop && !cave.hopV && !cave.grabbedBy && !cave.health.stunned && !cave.ladder?.plane
        && !cave.camp.seat && !cave.camp.burning && !cave.camp.rolling && !cave.camp.panic.active
        && cave.cheer <= 0 && cave.catchT <= 0 && cave.yawn <= 0 && !cave.traits.nunchaku
        && !w.reloading && !w.reloadHandoff && !w.swapTime && !w.burstRemaining && !w.recoil
        && !w.meleeTime && !w.bashTime && !cave.shoulder.attempted && Math.abs(cave.shoulder.yaw) < 1e-5
        // A modelled body planting its axe moves every frame until it rests on it.
        && !(cave.modelled && w.stick < 1 && w.axeIdle > 0);
      const interval = quiet && ctx.animationInterval ? ctx.animationInterval(cave) : 0;
      const changed = a.state !== cave.state || a.kind !== cave.act.kind || a.bed !== bed.mode;
      a.pending += dt;
      a.due = !interval || interval < a.interval || changed || elapsed >= a.at;
      a.dt = a.due ? a.pending : 0;
      if (a.due) {
        a.pending = 0;
        // Stagger first samples without drawing from the crew's behavior dice.
        a.at = elapsed + interval * (a.interval ? 1 : 0.5 + cave.index * 0.61803398875 % 0.5);
        a.updates++;
      }
      a.interval = interval; a.state = cave.state; a.kind = cave.act.kind; a.bed = bed.mode;
    };
    const updateCaveman = (cave, dt) => {
      if (cave.animation.due) clearHeadLook(cave);
      const parts = cave.parts;
      if (!(cave.ladder && cave.ladder.plane) && cave.root.visible && (cave.state === "working" || cave.state === "chilling" || cave.bedTravel.mode === "landing" || cave.bedTravel.mode === "waiting" || cave.bedTravel.mode === "walk")) {
        // Hop is relative to support but the body lives at a world height; rebase before gravity when support changes.
        const floor = groundY(cave), p = cave.root.position;
        cave.hop = Math.max(0, p.y - floor);
        if (p.y < floor) p.y = floor;
      }
      cave.highlight = damp(cave.highlight, cave.highlightTarget, 12, dt);
      for (let i = 0; i < BODY_PARTS.length; i++) parts[BODY_PARTS[i]].highlight = cave.highlight;
      if (cave.modelled) for (let i = 0; i < MODELLED_ARMS.length; i++) parts[MODELLED_ARMS[i]].highlight = cave.highlight;
      // A carved head breathes its candlelight from dim to bright
      if (cave.animation.due && cave.traits.pumpkin) parts.head.glow = 0.62 + 0.38 * Math.sin(elapsed * 2.1 + cave.phase);
      if (cave.traits.nunchaku && (cave.meleeSwap -= dt) <= 0) {
        cave.meleeOut = !cave.meleeOut;
        cave.meleeSwap = swapWait(cave.meleeOut);
        if (cave.meleeOut) startTwirl(cave, cave.meleeSwap);
      }
      if (cave.twirlFlipAt <= elapsed) {
        cave.twirlHand = cave.twirlHand ? 0 : 1;
        cave.twirlFlipAt = Infinity;
      }
      if (cave.tint) {
        if (cave.tintHold > 0) cave.tintHold -= dt;
        const want = cave.tintHold > 0 ? -1 : tintWanted();
        if (want >= 0) {
          if (want !== cave.tintState) {
            swapTint(cave);
            cave.tintState = want;
          }
          cave.tintTime = tintWait();
        } else if ((cave.tintTime -= dt) <= 0) {
          swapTint(cave);
          cave.tintState ^= 1;
          cave.tintTime = tintWait();
        }
      }
      const hovering = cave.pet?.solo?.flight && cave.jet && !cave.jetRecovering && cave.jetFuel > 0;
      if (!hovering && !(cave.ladder && cave.ladder.plane) && (cave.hopV > 0 || cave.hop > 0)) {
        // The slam's jump (`COMBO`'s `rise` and `drop`) is pulled down harder than any other, up and on the way down.
        cave.hopV -= WALK.gravity * (cave.slamming ? (cave.hopV > 0 ? COMBO_RISE : COMBO_DROP) : 1) * dt;
        // Fruit halves vertical travel without changing ballistic momentum; leaving restores normal movement at once.
        const verticalScale = inBananas(cave) ? 0.5 : 1;
        cave.hop = Math.max(0, cave.hop + cave.hopV * dt * verticalScale);
        if (cave.hop === 0 && cave.hopV < 0) {
          cave.hopV = 0; cave.slamming = false;
          if (cave.jet && cave.jetFuel < JET_LAUNCH_FUEL && jetpackRefills(cave)) cave.jetRecovering = true;
        }
      }
      if (cave.slamming && cave.hop === 0 && cave.hopV <= 0) cave.slamming = false;
      if (cave.slamming || cave.slamTuck) {
        const up = cave.slamming && (cave.hopV > 0 || cave.hop > SLAM_TUCK_LOW);
        cave.slamTuck = damp(cave.slamTuck || 0, up ? 1 : 0, up ? SLAM_TUCK_IN : SLAM_TUCK_OUT, dt);
        if (!up && cave.slamTuck < 1e-3) cave.slamTuck = 0;
      }
      const recovery = cave.avoidance.navigation;
      if (recovery.mode === 4 && cave !== player) {
        if (cave.hop === 0 && cave.hopV <= 0) {
          recovery.mode = 0; cave.avoidance.stalled = 0; cave.avoidance.best = Infinity;
          cave.leap.vx = cave.leap.vz = 0; cave.root.position.y = groundY(cave);
        } else {
          if (recovery.double && !recovery.boosted && cave.hopV <= 0 && !inBananas(cave)) { recovery.boosted = true; cave.hopV = JUMP_SPEED; }
          if (groundY(cave) - cave.baseY + cave.hop >= recovery.clearance) recovery.moving = true;
          const dx = recovery.jumpX - cave.root.position.x, dz = recovery.jumpZ - cave.root.position.z, distance = Math.hypot(dx, dz);
          const speed = recovery.moving && !inBananas(cave) ? Math.min(3, distance / dt) : 0;
          cave.leap.vx = distance ? dx / distance * speed : 0; cave.leap.vz = distance ? dz / distance * speed : 0;
        }
      }
      if (cave.cheer > 0) cave.cheer -= dt;
      if (cave.yawn > 0) cave.yawn -= dt;
      if (cave.catchT > 0) cave.catchT = Math.max(0, cave.catchT - dt * 1.6);
      if (cave.bedTravel.mode) { runBed(cave, dt); return; }
      if (cave.state !== "working" && cave.state !== "chilling") {
        if (cave.state === "sleeping" && cave.bedroll && !cave.bedroll.hidden) {
          if (cave.animation.due) parts.torso.scale.y = 1 + Math.sin(elapsed * 1.4 + cave.phase) * 0.03;
          cave.zzzTimer -= dt;
          if (cave.zzzTimer <= 0) {
            cave.zzzTimer = 1.6;
            ctx.fx.zzzAt(cave.bedroll.x + 0.6, (cave.bedroll.y === undefined ? 0 : cave.bedroll.y) + 0.55, cave.bedroll.z, cave);
          }
        }
        return;
      }
      if (cave.follow && cave !== player) { runFollow(cave, dt); return; }
      if (cave !== player && cave.ladder && cave.ladder.plane) { runLadder(cave, dt, false); return; }
      if (ctx.playerName && cave !== player) { standPose(cave); poseWeapon(cave); return; }
      if (cave === player) {
        runPlayer(cave, dt);
        giveWay(cave, dt);
        runReload(cave, dt);
        return;
      }
      if (ctx.abyssAt && ctx.abyssAt(cave.root.position.x, cave.root.position.z, cave.root.position.y - cave.baseY, cave)) {
        if (cave.leap.thrown) {
          // A thrown Ooga keeps the launch velocity over open water.
          runPlayer(cave, dt, false);
          if (cave.root.position.y - cave.baseY >= (ctx.seaY ?? ctx.abyssRespawnY)) return;
          cave.leap.thrown = cave.leap.rageThrown = false;
        } else {
          // Releasing possession must not strand an Ooga beneath the world.
          cave.root.position.y = groundY(cave) + cave.hop;
          flyPose(cave);
          cave.parts.armR.rotation.x = cave.parts.armL.rotation.x = -2.1;
          if (cave.root.position.y - cave.baseY >= ctx.abyssRespawnY) return;
        }
        if (ctx.respawnSpot && !ctx.respawnSpot(cave, NPC_RECOVERY_SPOT)) return;
        if (ctx.onAbyssRespawn) ctx.onAbyssRespawn(cave);
        cave.hop = cave.hopV = cave.jumps = 0;
        cave.leap.vx = cave.leap.vz = 0;
        standPose(cave);
        // A scene's respawn location takes priority over work and wander slots.
        if (ctx.respawnSpot) {
          setVec(cave.root.position, NPC_RECOVERY_SPOT.x, cave.baseY + NPC_RECOVERY_SPOT.y, NPC_RECOVERY_SPOT.z);
          cave.walk = null; cave.work.phase = ""; cave.work.direct = true; cave.act.spot.sit = false;
          resetWalkerRoute(cave); cave.progress.backoff = 0;
        }
        else if (cave.slot) standAtSlot(cave);
        else if (ctx.npcRecoverySpot && ctx.npcRecoverySpot(cave, NPC_RECOVERY_SPOT))
          setVec(cave.root.position, NPC_RECOVERY_SPOT.x, cave.baseY + NPC_RECOVERY_SPOT.y, NPC_RECOVERY_SPOT.z);
        else setVec(cave.root.position, walkIn.x, cave.baseY + groundAt(walkIn.x, walkIn.z, Infinity, Infinity, cave), walkIn.z);
        startMeal(cave);
        return;
      }
      if (cave.leap.thrown) { runPlayer(cave, dt, false); return; }
      if (runRoofEscape(cave, dt)) return;
      if (cave.hop > 0 || cave.hopV > 0) { runPlayer(cave, dt, false); return; }
      if (workSites && cave.state === "working" && cave.cheer > 0) {
        standPose(cave);
        runIdle(cave, dt);
        parts.snack.visible = false;
        return;
      }
      if (cave.walk) {
        runWalk(cave, dt);
        return;
      }
      if (cave.state === "chilling") {
        if (cave.act.kind !== "idle") { cave.act.kind = "idle"; cave.act.until = elapsed + chillPause(cave); }
        runIdle(cave, dt);
        return;
      }
      if (workSites) { runWork(cave, dt); return; }
      if (cave.build) {
        runBuild(cave, dt);
        cave.root.position.y = groundY(cave) + cave.hop;
        return;
      }
      if (!cave.weapon.ammo && !cave.weapon.reloading) startReload(cave);
      if (runReload(cave, dt)) return;
      if (cave.act.kind === "idle") {
        runIdle(cave, dt);
        return;
      }
      // Idle breathing scales the torso, not the root.
      cave.root.position.y = groundY(cave) + cave.hop;
      parts.torso.scale.y = 1 + Math.sin(elapsed * 2.2 + cave.phase) * 0.015;
      const fed = world.level >= 1;
      if (cave.cheer > 0) {
        const wave = Math.sin(elapsed * 14 + cave.phase) * 0.35;
        parts.armR.rotation.x = -2.6 + wave;
        parts.armL.rotation.x = -2.6 - wave;
        parts.head.rotation.x = -0.15;
        parts.snack.visible = false;
        return;
      }
      if (cave.catchT > 0) {
        const k = cave.catchT;
        parts.armR.rotation.x = -0.2 - k * 1.6;
        parts.armL.rotation.x = -0.2 - k * 1.6;
        parts.head.rotation.x = -k * 0.2;
        return;
      }
      if (runYawn(cave)) return;
      parts.armR.rotation.x = damp(parts.armR.rotation.x, -0.2, 10, dt);
      if (wanderSpot) {
        if (!fed && cave.act.until > elapsed + HUNGRY_LINGER) cave.act.until = elapsed + HUNGRY_LINGER;
        if (elapsed > cave.act.until) {
          startWander(cave);
          return;
        }
      }
      if (fed) {
        // Random building spawns and dismantles props; passive NPCs make no such
        // changes and simply keep eating.
        if (!cave.nonInteractive && elapsed > cave.nextBuildAt && (buildSpots.length || builtEquipment.length)) {
          startBuild(cave);
          return;
        }
        world.level = Math.max(0, world.level - EAT_RATE * dt);
        const chew = (elapsed + cave.phase) % CHEW_PERIOD / CHEW_PERIOD;
        if (chew < 0.18) parts.armL.rotation.x = lerp(-0.2, -1.05, chew / 0.18);
        else if (chew < 0.42) parts.armL.rotation.x = lerp(-1.05, -2.3, (chew - 0.18) / 0.24);
        else if (chew < 0.58) parts.armL.rotation.x = lerp(-2.3, -0.2, (chew - 0.42) / 0.16);
        else parts.armL.rotation.x = -0.2;
        parts.head.rotation.x = chew > 0.34 && chew < 0.54 ? Math.sin((chew - 0.34) / 0.2 * Math.PI) * 0.22 : 0;
        parts.snack.visible = chew >= 0.18 && chew < 0.42;
        parts.snack.scale.x = parts.snack.scale.y = parts.snack.scale.z = models.BANANA_AMMO_SCALE;
      } else {
        parts.armL.rotation.x = -0.1;
        parts.snack.visible = false;
        parts.head.rotation.x = 0.35;
      }
    };
    const ensureStunDrop = (cave, drop) => {
      if (drop.node) return drop.node;
      const h = cave.traits.height;
      if (drop.kind === "magazine") {
        drop.model = models.spareMagazine();
        drop.node = drop.model.node;
      } else {
        const geometry = drop.kind === "ammo" ? models.bananaGeometry() : null;
        drop.node = createNode({ geometry, sightHidden: true, matrixLiving: !!ctx.matrixLivingPile });
      }
      drop.node.sightHidden = true;
      drop.node.matrixLiving = !!ctx.matrixLivingPile;
      const scale = drop.kind === "ammo" ? 0.75 : h;
      setVec(drop.node.scale, scale, scale, scale);
      addChild(root, drop.node);
      return drop.node;
    };
    const placeStunDrop = (cave, drop, geometry = null) => {
      const node = ensureStunDrop(cave, drop), h = cave.traits.height, p = cave.root.position;
      if (geometry) node.geometry = geometry;
      const angle = cave.index * 1.71 + drop.slot * 1.2566370614359172;
      const radius = (0.58 + drop.slot * 0.055) * h;
      const x = p.x + Math.sin(angle) * radius, z = p.z + Math.cos(angle) * radius;
      setVec(node.position, x, groundAt(x, z, p.y - cave.baseY) + 0.09 * h, z);
      setVec(node.rotation, Math.PI / 2, angle, 0);
      node.quaternion = null;
      node.visible = true;
      drop.owner = cave;
      drop.active = true;
      drop.returning = false;
      drop.returnTime = 0;
      if (drop.kind === "ammo") drop.label = drop.unlimited ? "∞" : "+" + drop.ammo;
      else if (drop.kind === "magazine") drop.label = "+1 MAG";
      if (drop.model) drop.model.setAmmo(drop.ammo);
      if (ctx.refreshMirrorObject) ctx.refreshMirrorObject(node);
    };
    const collectStunDrop = (drop, cave) => {
      const w = cave.weapon;
      if (drop.kind === "ammo") {
        if (drop.unlimited) {
          if (w.unlimited) return false;
          w.unlimited = true;
          drop.ammo = 0;
        } else {
          if (w.unlimited) return false;
          const added = collectAmmo(drop.ammo, cave);
          if (!added) return false;
          drop.ammo -= added;
          if (drop.ammo > 0) {
            drop.label = "+" + drop.ammo;
            return true;
          }
        }
      } else if (drop.kind === "magazine") {
        const before = drop.ammo, count = w.spareAmmo.length;
        drop.ammo = collectGroundMagazine(drop.ammo, cave);
        if (drop.model) drop.model.setAmmo(drop.ammo);
        if (drop.ammo === before && w.spareAmmo.length === count) return false;
        if (drop.ammo > 0) return true;
      }
      drop.active = drop.returning = false;
      drop.node.visible = false;
      if (!cave.health.stunned) poseWeapon(cave);
      return true;
    };
    const dropStunGear = (cave) => {
      const w = cave.weapon, gear = cave.stunGear, drops = gear.drops;
      gear.selectedSlot = w.selectedSlot;
      if (cave.sleepWeapons.visible) takeBedWeapons(cave);
      if (w.secondaryOwned && (w.ammo > 0 || w.unlimited)) {
        const drop = drops[0];
        drop.ammo = w.ammo; drop.unlimited = w.unlimited;
        w.ammo = 0; w.unlimited = false;
        placeStunDrop(cave, drop);
      }
      for (let i = 0; i < 2; i++) {
        const drop = drops[i + 1];
        if (i >= w.spareAmmo.length) continue;
        drop.ammo = w.spareAmmo[i];
        placeStunDrop(cave, drop);
      }
      w.spareAmmo.length = 0;
      syncMagazine(cave);
      w.equipped = w.primaryEquipped = w.aiming = false;
      cave.parts.club.visible = cave.parts.gun.visible = cave.parts.gunFlash.visible = false;
      if (cave.parts.chukTrail) for (const trail of cave.parts.chukTrail) trail.visible = false;
    };
    const finishStun = (cave) => {
      const w = cave.weapon, health = cave.health;
      health.stunned = health.recovering = false; health.daze = 0;
      cave.stunBirds.visible = false;
      setVec(cave.parts.head.rotation, 0, 0, 0);
      const selected = cave.stunGear.selectedSlot;
      w.selectedSlot = selected === 2 && w.secondaryOwned ? 2 : w.primaryOwned ? 1 : w.secondaryOwned ? 2 : 0;
      w.primaryEquipped = w.selectedSlot === 1;
      w.equipped = w.selectedSlot === 2;
      poseWeapon(cave);
    };
    const updateStunGear = (dt) => {
      for (let ownerIndex = 0; ownerIndex < members.length; ownerIndex++) {
        const owner = members[ownerIndex], drops = owner.stunGear.drops, target = owner.root.position;
        let waiting = false;
        for (let dropIndex = 0; dropIndex < drops.length; dropIndex++) {
          const drop = drops[dropIndex];
          if (!drop.active) continue;
          waiting = true;
          if (owner.health.recovering) {
            if (!drop.returning) {
              drop.returning = true; drop.returnTime = 0;
              drop.sx = drop.node.position.x; drop.sy = drop.node.position.y; drop.sz = drop.node.position.z;
            }
            drop.returnTime = Math.min(HEALTH_PICKUP_TIME, drop.returnTime + dt);
            const k = ease.inOutQuad(drop.returnTime / HEALTH_PICKUP_TIME);
            setVec(drop.node.position, lerp(drop.sx, target.x, k), lerp(drop.sy, target.y + (owner.visualHeight ?? owner.bodyHeight) * 0.46, k), lerp(drop.sz, target.z, k));
            drop.node.rotation.y += dt * 8;
            if (drop.returnTime >= HEALTH_PICKUP_TIME) {
              const collected = collectStunDrop(drop, owner);
              if (drop.active && (drop.kind === "magazine" || drop.kind === "ammo")) placeStunDrop(owner, drop);
              else if (!collected) { drop.active = drop.returning = false; drop.node.visible = false; }
              waiting = false;
              for (let i = dropIndex + 1; i < drops.length; i++) if (drops[i].active) { waiting = true; break; }
            }
            continue;
          }
          const p = drop.node.position;
          for (let caveIndex = 0; caveIndex < members.length; caveIndex++) {
            const cave = members[caveIndex], q = cave.root.position;
            if ((cave === owner && owner.health.stunned) || !cave.root.visible || cave.health.stunned) continue;
            if (Math.hypot(q.x - p.x, q.z - p.z) <= GEAR_PICKUP_RADIUS + cave.bodyRadius && Math.abs(q.y - cave.baseY + cave.bodyHeight * 0.5 - p.y) <= cave.bodyHeight
              && collectStunDrop(drop, cave)) break;
          }
        }
        if (owner.health.recovering && !waiting) finishStun(owner);
      }
    };
    const updateHealth = (cave, dt) => {
      const health = cave.health, birds = cave.stunBirds;
      if (health.stunned && cave.grabbedBy && ctx.releaseGrabbed) ctx.releaseGrabbed(cave);
      if (health.daze > 0) {
        // A timed stun (`stun`): the same birds and wobble, over when its time is up, an Ooga in the air sinking down.
        if ((health.daze -= dt) <= 0) {
          // Back as it was: the same thing in hand (or nothing), still in combat if it was.
          finishStun(cave);
          cave.weapon.equipped = health.dazeHeld === 2; cave.weapon.primaryEquipped = health.dazeHeld === 1;
          poseWeapon(cave);
          return false;
        }
        if (cave.hop > 0) { cave.hop = Math.max(0, cave.hop - DAZE_FALL * dt); cave.root.position.y = groundY(cave) + cave.hop; }
      } else if (health.value < HEALTH_MAX) {
        if (health.stunned) health.value = Math.min(HEALTH_MAX, health.value + HEALTH_REGEN_RATE * dt);
        else if (health.delay > 0) health.delay = Math.max(0, health.delay - dt);
        else health.value = Math.min(HEALTH_MAX, health.value + HEALTH_REGEN_RATE * dt);
        if (health.value >= HEALTH_MAX && health.stunned) health.recovering = true;
      }
      birds.visible = cave.root.visible && health.stunned;
      if (!health.stunned) return false;
      birds.rotation.y += dt * 5.5;
      for (let i = 0; i < birds.children.length; i++) birds.children[i].position.y = Math.sin(elapsed * 7 + i * 2.1) * 0.045 * cave.traits.height;
      cave.walk = null;
      cave.traffic.moving = cave.traffic.waiting = false;
      cave.leap.vx = cave.leap.vz = cave.hopV = 0;
      if (cave.jet) {
        cave.jet.thrust = cave.jet.spending = false;
        cave.jet.power = 0;
        cave.jet.flame.visible = false;
      }
      clearHeadLook(cave);
      standPose(cave);
      cave.parts.armR.quaternion = cave.parts.armL.quaternion = null;
      setVec(cave.parts.armR.rotation, 0.05, 0, -0.04);
      setVec(cave.parts.armL.rotation, 0.05, 0, 0.04);
      setVec(cave.parts.head.rotation, Math.sin(elapsed * 3.1) * 0.08, Math.sin(elapsed * 4.8) * 0.72, Math.sin(elapsed * 2.4) * 0.1);
      cave.parts.club.visible = cave.parts.gun.visible = cave.parts.gunFlash.visible = cave.parts.snack.visible = false;
      if (cave.parts.chukTrail) for (const trail of cave.parts.chukTrail) trail.visible = false;
      cave.weapon.carry = "hidden";
      poseHands(cave);
      return true;
    };
    const damage = (cave, power = 1, showDamage = false) => {
      if (!combatEnabled || cave?.nonInteractive) return false;
      if (!cave || !cave.root.visible || cave.health.stunned || power <= 0) return false;
      const health = cave.health;
      const p = cave.root.position;
      const dealt = power * 4;
      health.value = Math.max(0, health.value - dealt);
      if (showDamage) ctx.fx.damageNumber(p.x, p.y - cave.baseY + (cave.visualHeight ?? cave.bodyHeight) + 0.15, p.z, dealt);
      health.delay = HEALTH_REGEN_DELAY;
      if (health.value <= 0) {
        health.stunned = true;
        health.recovering = false;
        health.delay = 0;
        cave.walk = null;
        cave.leap.vx = cave.leap.vz = cave.hopV = 0;
        cave.rocketJumpTime = 0;
        if (cave.traits.footRockets && !cave.jet) cave.parts.jetpack.visible = cave.parts.jetFlame.visible = false;
        stopBurst(cave);
        stopReload(cave, true);
        releaseSwing(cave, true);
        // A released strike is no longer held, but its pose and contact timer
        // must stop before the stunned update takes over until recovery.
        const w = cave.weapon;
        clearGunBashThrust(cave);
        clearMeleeThrust(cave);
        clearPrimary(cave);
        w.meleeTime = w.meleeReadyTime = 0;
        w.bashTime = 0;
        w.meleeTarget.node = w.meleeTarget.owner = null;
        dropStunGear(cave);
      }
      return true;
    };
    // A stun outside combat, `seconds` long (a duel's loser, duel.js): the birds, the wobbling head and nothing in the
    // hands, as an Ooga out of health, but with its gear kept, and over by itself, when what it held is back in hand
    // and it is still in combat if it was. False when it cannot be.
    const stun = (cave, seconds) => {
      if (!cave || !cave.root.visible || cave.health.stunned || !(seconds > 0)) return false;
      const health = cave.health, w = cave.weapon;
      health.stunned = true; health.recovering = false; health.daze = seconds;
      health.dazeHeld = w.equipped ? 2 : w.primaryEquipped ? 1 : 0;
      cave.walk = null;
      cave.leap.vx = cave.leap.vz = cave.hopV = 0;
      cave.rocketJumpTime = 0;
      stopBurst(cave); stopReload(cave, true); releaseSwing(cave, true);
      clearGunBashThrust(cave); clearMeleeThrust(cave);
      clearPrimary(cave);
      w.meleeTime = w.meleeReadyTime = w.bashTime = 0;
      w.meleeTarget.node = w.meleeTarget.owner = null;
      cave.stunGear.selectedSlot = w.selectedSlot;
      w.equipped = w.primaryEquipped = false;
      cave.parts.club.visible = cave.parts.gun.visible = cave.parts.gunFlash.visible = false;
      if (cave.parts.chukTrail) for (const trail of cave.parts.chukTrail) trail.visible = false;
      return true;
    };
    // The rifle's magazine and both spares full (a duel's start, duel.js), for an Ooga that owns one.
    const fillAmmo = (cave = player) => {
      if (!cave || !cave.weapon.secondaryOwned || cave.weapon.parked) return false;
      const w = cave.weapon;
      stopBurst(cave); stopReload(cave, true);
      w.ammo = AMMO_MAX;
      for (let i = 0; i < 2; i++) {
        if (!cave.magazineModels[i]) cave.magazineModels[i] = createMagazineModel();
        w.spareAmmo[i] = AMMO_MAX;
      }
      syncMagazine(cave);
      poseWeapon(cave);
      return true;
    };
    // An Ooga's rifle set to `loaded` rounds and its spare magazines to `rounds` (one entry a magazine, two at most):
    // what it carried before a duel filled them (duel.js), given back as the duel ends.
    const setAmmo = (cave, loaded, rounds) => {
      if (!cave || cave.weapon.parked) return false;
      const w = cave.weapon;
      stopBurst(cave); stopReload(cave, true);
      w.ammo = Math.floor(clamp(loaded, 0, AMMO_MAX));
      w.spareAmmo.length = 0;
      for (let i = 0; i < rounds.length && i < 2; i++) {
        if (!cave.magazineModels[i]) cave.magazineModels[i] = createMagazineModel();
        w.spareAmmo.push(Math.floor(clamp(rounds[i], 0, AMMO_MAX)));
      }
      syncMagazine(cave);
      if (!cave.health.stunned) poseWeapon(cave);
      return true;
    };
    // ---------- the jetpack ----------
    const makeJetpack = (cave, geometry, flameGeometry) => {
      const node = jetpackNode(cave.root, cave.traits.height, cave.viewLift, geometry, flameGeometry);
      cave.jet = { node, flame: node.children[0], thrust: false, spending: false, power: 0, puff: 0 };
      seatJetpack(cave, node, geometry, cave.jet);
      return node;
    };
    // Put the jetpack on a caveman's back
    const wearJetpack = (cave, geometry, flameGeometry) => {
      if (cave.jet || cave.camp.seat?.beanbag || ctx.jetpackAllowed && !ctx.jetpackAllowed(cave)) return null;
      if (!jetpackRefills(cave)) cave.jetRecovering = false;
      if (builtInJetpack(cave)) {
        cave.rocketJumpTime = 0;
        cave.parts.jetpack.visible = true;
        cave.jet = { node: cave.parts.jetpack, flame: cave.parts.jetFlame, thrust: false, spending: false, power: 0, puff: 0 };
        if (ctx.refreshMirrorObject) ctx.refreshMirrorObject(cave.root);
        return cave.parts.jetpack;
      }
      const node = makeJetpack(cave, geometry, flameGeometry);
      if (ctx.refreshMirrorObject) ctx.refreshMirrorObject(cave.root);
      if (cave.jetFuel < JET_LAUNCH_FUEL && jetpackRefills(cave) && grounded(cave)) cave.jetRecovering = true;
      return node;
    };
    const cutJet = (cave) => {
      const jet = cave.jet;
      jet.thrust = jet.spending = false;
      jet.power = jet.puff = 0;
      jet.flame.visible = false;
    };
    const removeJetpack = (cave) => {
      if (!cave.jet) return false;
      clearFlight(cave);
      if (builtInJetpack(cave)) {
        cutJet(cave);
        cave.parts.jetpack.visible = false;
        cave.jet = null;
        if (ctx.refreshMirrorObject) ctx.refreshMirrorObject(cave.root);
        return true;
      }
      if (cave.jet.node.parent) removeChild(cave.jet.node.parent, cave.jet.node);
      cave.jet = null;
      if (ctx.refreshMirrorObject) ctx.refreshMirrorObject(cave.root);
      return true;
    };
    const setJetpackOwnership = (cave, owned, geometry = null, flameGeometry = null) => {
      if (!cave) return false;
      cave.jetpackOwned = !!owned;
      if (geometry) cave.jetpackGeometry = geometry;
      if (flameGeometry) cave.jetpackFlameGeometry = flameGeometry;
      if (!owned) removeJetpack(cave);
      else if (cave.state === "sleeping" && cave.bedroll && cave.sleepWeapons.visible) putBedWeapons(cave);
      return true;
    };
    const thrust = (on) => {
      if (player && player.jet) player.jet.thrust = !!on && !player.grabbedBy && !player.health.stunned && !player.jetRecovering && player.jetFuel > 0;
    };
    const holdRocketJump = (on) => {
      if (player && player.traits.footRockets && !player.jet) player.rocketJumpHeld = !!on && !player.grabbedBy && jetpackRefills(player);
    };

    const sleepPlayer = (bed) => {
      const cave = player;
      if (!cave || cave.grabbedBy || cave.camp.burning || cave.camp.seat || cave.state === "sleeping" || !bed || !mayUseBed(bed, cave) || bed.sleeper && bed.sleeper !== cave) return false;
      // Step smoothing may still be settling when SLEEP appears; admission uses planted feet, before clearing it.
      if (!grounded(cave)) return false;
      elevatePlayer(0);
      releaseBuild(cave);
      removeJetpack(cave);
      cave.walk = null;
      cave.hop = cave.hopV = cave.cheer = cave.catchT = 0;
      if (cave.legForm || cave.legDirection) BL.appleLegs.set(cave, !!bed.interior?.sleepSeat && longLegs);
      cave.override = cave.state = "sleeping";
      cave.bedroll = bed;
      bed.sleeper = cave;
      cave.bedTravel.manual = true;
      cave.bedTravel.bed = bed;
      cave.act.kind = "bed";
      lieDown(cave);
      refreshRosterRow(cave);
      return true;
    };
    const wakePlayer = () => {
      const cave = player;
      if (!cave || !cave.bedTravel.manual || cave.state !== "sleeping") return false;
      const bed = cave.bedroll;
      standFromBed(cave);
      releaseBedroll(cave);
      cave.override = cave.state = (cave.controlOverride || contributors.stateFor(cave.contributor)) === "working" ? "working" : "chilling";
      cave.bedTravel.bed = null;
      cave.parts.head.geometry = cave.headOpen;
      // A bed with no room to stand on it (a lower bunk) is left from the spot beside it.
      if (bed.standAt) { cave.root.position.x = bed.standAt.x; cave.root.position.z = bed.standAt.z; }
      if (longLegs && stretches(cave)) BL.appleLegs.set(cave, true);
      cave.root.position.y = groundY(cave);
      cave.root.rotation.y = bed.node ? bed.node.rotation.y : bed.ry || 0;
      cave.act.kind = "player";
      cave.act.phase = 0;
      refreshRosterRow(cave);
      return true;
    };
    // A separate body starts fresh where its NPC is and as it faces, on its own feet: the NPC keeps its pose, seat or
    // bed. When that spot is inside something (a bed, a seat), the nearest clear spot on a small ring takes it. Each
    // candidate is checked as the player is (`walkable` and other players' bodies, never the passive shortcuts); with
    // none clear the body is not made at all.
    const BODY_RING = [0, 0.8, 1.4];
    const placeBody = (body, npc) => {
      // An away or hidden NPC has no place of its own: the body starts on the pile's ring on its side, facing the pile.
      const present = npc.root.visible && npc.state !== "away", np = npc.root.position;
      const side = Math.atan2(np.x, np.z), ring = wantedFanRadius() + 1;
      const p = present ? np : { x: Math.sin(side) * ring, y: npc.baseY + groundAt(Math.sin(side) * ring, Math.cos(side) * ring, Infinity, Infinity, body), z: Math.cos(side) * ring };
      const heading = present ? npc.root.rotation.y : side + Math.PI, feet = p.y - npc.baseY, height = body.bodyHeight;
      for (let r = 0; r < BODY_RING.length; r++) for (let k = 0; k < (r ? 8 : 1); k++) {
        const a = heading + k * Math.PI / 4, x = p.x + Math.sin(a) * BODY_RING[r], z = p.z + Math.cos(a) * BODY_RING[r];
        const y = groundAt(x, z, feet + PLAYER_STEP, feet + PLAYER_STEP, body);
        if (!Number.isFinite(y) || y < -100 || ctx.abyssAt && ctx.abyssAt(x, z, y, body) || !walkable(x, z, x, z, y, height, body)
          || !outsideClear(x, z, x, z, y, height, body.bodyRadius, false, true)) continue;
        Object.assign(body.root.position, { x, y: y + body.baseY, z });
        body.root.rotation.y = heading;
        return true;
      }
      return false;
    };
    // The nodes and targets a body made, removed; nothing else about it was ever announced.
    const discardBody = (body) => {
      for (const drop of body.stunGear.drops) {
        if (drop.active) collectStunDrop(drop, body);
        if (drop.node && drop.node.parent) removeChild(drop.node.parent, drop.node);
      }
      for (const model of body.magazineModels) if (model && model.node.parent) removeChild(model.node.parent, model.node);
      for (const node of body.hitNodes) input.remove(node);
      removeChild(root, body.root);
      removeChild(root, body.sleepWeapons);
      if (body.pet) removeChild(root, body.pet.node);
      if (body.breathBatch) removeChild(root, body.breathBatch);
    };
    // Null when no clear spot is found: the NPC, its flags and its ghost stay exactly as they were.
    const spawnBody = (npc) => {
      const body = buildCave(npc.contributor, npc.index, true);
      embody(npc);
      body.npc = npc;
      body.override = body.state = npc.state === "working" ? "working" : "chilling";
      body.act.kind = "idle";
      standPose(body);
      if (!placeBody(body, npc)) { discardBody(body); body.npc = null; return null; }
      npc.localBody = body;
      body.root.visible = true;
      members.push(body);
      if (ctx.onBody) ctx.onBody(body, true);
      refreshRosterRow(npc);
      return body;
    };
    // Everything the body built goes with it; its NPC is left exactly as its track has it.
    const disposeBody = (body) => {
      const npc = body.npc, at = members.indexOf(body);
      if (at >= 0) members.splice(at, 1);
      if (ctx.onBody) ctx.onBody(body, false);
      stopBurst(body); stopReload(body);
      releaseBedroll(body);
      clearSeat(body);
      discardBody(body);
      for (const bullet of bulletPool) if (bullet.source === body) bullet.source = null;
      if (npc && npc.localBody === body) npc.localBody = null;
      if (npc) refreshRosterRow(npc);
    };
    const control = (cave) => {
      // An avatar is its own body: taken out of the world's away, it stands where it was last let go, and the scene
      // places an arrival (the hub at the pile when it has no place).
      if (cave && cave.avatar && !ctx.playerName) {
        if (cave === player) return true;
        if (cave.state === "away") { cave.override = null; cave.state = "chilling"; cave.root.visible = true; }
        if (controlCave(cave)) return true;
        applyState(cave, "away");
        return false;
      }
      if (separateBodies && cave && !cave.npc && cavemen.get(cave.traits.name) === cave) {
        if (player && player.npc === cave) return true;
        // Someone else's driven Ooga (a ghost track) is never taken over; a fresh body otherwise.
        if (cave.remoteControlled || cave.ghostTrack && !cave.localBody) return false;
        // Any activity: an away NPC stays away and untouched, its body starting at the pile (`placeBody`).
        const body = spawnBody(cave);
        if (!body) return false;
        // The previous driven body (another Ooga's) goes only once this one has a checked place.
        release();
        if (controlCave(body, true)) return true;
        disposeBody(body);
        return false;
      }
      return controlCave(cave);
    };
    // `placed`: a separate body already stands on checked support; control keeps that height.
    const controlCave = (cave, placed = false) => {
      if (cave.grabbedBy && ctx.releaseGrabbed) ctx.releaseGrabbed(cave);
      if (cave === player || cave.state !== "working" && cave.state !== "chilling" && cave.state !== "sleeping") return false;
      release();
      if (legacyMagazine.owned && !legacyMagazine.carrier) {
        claimLegacyMagazines(cave.weapon);
        for (let i = 0; i < cave.weapon.spareAmmo.length; i++) if (!cave.magazineModels[i]) cave.magazineModels[i] = createMagazineModel();
      }
      cave.humanControlled = true;
      cave.weapon.aiming = false;
      refreshRosterRow(cave);
      cave.controlOverride = cave.override;
      cave.work.direct = false;
      stopBurst(cave);
      stopReload(cave);
      clearShoulder(cave);
      if (cave.state === "sleeping" && (!ctx.bedRoute || cave.bedTravel.mode === "rest" || cave.bedTravel.mode === "lie")) {
        player = cave;
        syncMagazine();
        cave.bedTravel.manual = true;
        if (!ctx.bedRoute) {
          math.quat.fromEuler(cave.sleepRotation, cave.root.rotation.x, cave.root.rotation.y, cave.root.rotation.z);
          cave.root.quaternion = cave.sleepRotation;
          cave.bedTravel.mode = "rest";
          cave.bedTravel.roll = 1;
          updateSleepHead(cave);
        }
        return true;
      }
      if (cave.state === "sleeping") {
        if (ctx.bedRoute) standFromBed(cave);
        else { resetPose(cave); cave.root.position.y = cave.baseY + groundAt(cave.root.position.x, cave.root.position.z, Infinity, Infinity, cave); }
        releaseBedroll(cave);
        cave.override = cave.state = (cave.controlOverride || contributors.stateFor(cave.contributor)) === "working" ? "working" : "chilling";
        cave.parts.head.geometry = cave.headOpen;
        assignFanSlots([...cavemen.values()], (entry) => entry.state === "working");
        refreshRosterRow(cave);
      }
      player = cave;
      syncMagazine();
      cave.camp.panic.active = false;
      cave.camp.panic.threat = cave.camp.panic.resumeWalk = null;
      cave.camp.panic.remembered = false;
      cave.camp.panic.memory.fill(0);
      cave.camp.panic.gorillaMemory.fill(0);
      cave.camp.panic.resumeSleep = false;
      releaseBuild(cave);
      cave.avoidance.navigation.mode = 0; cave.avoidance.tx = NaN;
      cave.walk = null;
      cave.bedTravel.mode = "";
      cave.bedTravel.route = null;
      cave.act.kind = "player";
      cave.act.phase = 0;
      cave.parts.gun.visible = false;
      cave.parts.snack.visible = false;
      cave.parts.head.rotation.x = 0;
      cave.parts.head.rotation.y = 0;
      if (longLegs && stretches(cave)) BL.appleLegs.set(cave, true);
      standPose(cave);
      if (!placed && (!ctx.abyssAt || !ctx.abyssAt(cave.root.position.x, cave.root.position.z, cave.root.position.y - cave.baseY, cave))) cave.root.position.y = groundY(cave) + cave.hop;
      if (cave.jet && cave.jetFuel < JET_LAUNCH_FUEL && jetpackRefills(cave) && grounded(cave)) cave.jetRecovering = true;
      poseWeapon(cave);
      return true;
    };
    const release = () => {
      player?.pet?.stopControl?.();
      if (player?.grabbedBy && ctx.releaseGrabbed) ctx.releaseGrabbed(player);
      if (!player) return;
      clearHeadLook(player);
      clearFlight(player);
      const cave = player;
      if (cave.legForm || cave.legDirection) BL.appleLegs.set(cave, false);
      BL.equipment?.clear(cave);
      if (passiveNpcs && !ctx.playerName) clearCombatEffects(cave);
      clearGunBashThrust(cave);
      cave.humanControlled = false;
      cave.rocketJumpHeld = false;
      cave.weapon.aiming = false;
      refreshRosterRow(cave);
      stopBurst(cave);
      stopReload(cave);
      cave.work.phase = "";
      cave.work.plannedSite = -1; cave.work.targetReady = cave.work.aimReady = false;
      clearPrimary(cave);
      cave.weapon.primaryEquipped = false;
      cave.weapon.meleeTime = 0;
      cave.weapon.bashTime = 0;
      cave.weapon.meleeHeld = false;
      cave.weapon.meleeReadyTime = 0;
      cave.weapon.meleeTarget.node = cave.weapon.meleeTarget.owner = null;
      cave.weapon.meleeHeldTime = cave.weapon.meleeCharge = 0;
      cave.weapon.meleeStrikeTime = MELEE_STRIKE;
      cave.work.direct = false;
      clearShoulder(cave);
      // A separate body goes with its driver: the NPC's own track, seat and bed are never touched.
      if (cave.npc) {
        if (cave.jet) { cave.jet.thrust = cave.jet.spending = false; cave.jet.power = 0; }
        elevatePlayer(0);
        player = null;
        syncMagazine();
        steer.x = steer.z = steer.view = steer.forward = steer.strafe = steer.peek = 0;
        disposeBody(cave);
        return;
      }
      if (cave.camp.seat && !standPlayer(cave)) clearSeat(cave);
      if (cave.bedTravel.manual && cave.state === "sleeping") {
        cave.bedTravel.manual = false;
        player = null;
        syncMagazine();
        steer.x = steer.z = steer.view = steer.forward = steer.strafe = steer.peek = 0;
        cave.peek = 0;
        posePeek(cave, 0);
        cave.override = cave.controlOverride;
        applyState(cave, stateOf(cave));
        return;
      }
      elevatePlayer(0);
      player = null;
      syncMagazine();
      steer.x = steer.z = steer.view = steer.forward = steer.strafe = steer.peek = 0;
      cave.peek = 0;
      posePeek(cave, 0);
      cave.leap.vx = cave.leap.vz = cave.leap.land = 0;
      if (cave.jet) {
        cave.jet.thrust = false;
        cave.jet.spending = false;
        cave.jet.power = 0;
        cave.jet.flame.visible = false;
      }
      if (!cave.camp.rolling) {
        standPose(cave);
        if (!ctx.abyssAt || !ctx.abyssAt(cave.root.position.x, cave.root.position.z, cave.root.position.y - cave.baseY, cave)) cave.root.position.y = groundY(cave) + cave.hop;
      }
      cave.act.kind = "idle";
      cave.act.until = elapsed + (cave.state === "chilling" ? chillPause(cave) : 1.5);
      cave.act.said = true;
      cave.act.trips = 0;
      if (!cave.camp.burning && ctx.bedRoute && cave.root.position.y - cave.baseY < -0.5 && underHome(cave.root.position.x, cave.root.position.z) && (!ctx.abyssAt || !ctx.abyssAt(cave.root.position.x, cave.root.position.z, cave.root.position.y - cave.baseY, cave))) startBedRoute(cave, null, false);
      cave.override = cave.controlOverride;
      if (ctx.playerName) return;
      applyState(cave, stateOf(cave));
      if (workSites && cave.state === "working" && !cave.camp.burning && !cave.camp.rolling) {
        // Resume useful work from the visitor's actual location. Only this
        // leg ignores the painted trails; swept walking still avoids solids.
        cave.walk = null;
        cave.avoidance.active = false; cave.avoidance.tx = NaN; cave.avoidance.navigation.mode = 0;
        cave.avoidance.detour.site = -1;
        cave.traffic.moving = cave.traffic.waiting = false;
        cave.traffic.leader = cave.traffic.crossing = null;
        if (cave.pathing) { cave.pathing.tx = NaN; cave.pathing.index = cave.pathing.count; }
        if (totalAmmo(cave) > 0) {
          if (selectWorkSite(cave, true)) { cave.work.phase = "station"; cave.work.direct = true; }
        } else {
          const slot = closestSlot(cave, true) || closestSlot(cave);
          if (slot) cave.slot = slot;
          cave.work.phase = "return"; cave.work.index = -1; cave.work.direct = true;
          cave.work.reloadSlot = !!slot; cave.work.reservedAt = slot ? elapsed : Infinity; cave.pileApproach = false;
          cave.act.kind = "reload-return";
          planWorkSite(cave);
        }
      }
    };
    const steerPlayer = (x, z, view = 0, forward = 0, strafe = 0, speed = 1, peek = 0) => {
      if (player?.grabbedBy) x = z = forward = strafe = peek = 0;
      steer.x = x;
      steer.z = z;
      steer.view = clamp(view, 0, 1);
      steer.forward = forward;
      steer.strafe = strafe;
      steer.speed = speed;
      steer.peek = clamp(peek, -1, 1);
    };
    // Keeps possession and equipment while discarding motion at a safe arrival.
    const relocatePlayer = (position, heading) => {
      const cave = player;
      if (!cave) return;
      clearFlight(cave);
      cave.flightCeiling = Infinity;
      cave.pet?.stopControl?.();
      if (cave.grabbedBy && ctx.releaseGrabbed) ctx.releaseGrabbed(cave);
      if (cave.ladder) { cave.ladder.plane = null; cave.ladder.mix = 0; cave.ladder.cooldown = 0; }
      stopReload(cave);
      clearShoulder(cave);
      // Relocation skips the normal stand-up animation. Release a reclining seat's
      // rotation before the destination supplies its heading.
      const previousSeat = cave.camp.seat;
      if (previousSeat?.lying) {
        if (previousSeat.releaseEquipment) previousSeat.releaseEquipment(cave);
        previousSeat.entry = previousSeat.exit = null;
        cave.root.quaternion = null;
        cave.parts.head.quaternion = null;
      }
      clearSeat(cave);
      if (cave.camp.rolling) { cave.camp.rolling = false; cave.root.quaternion = null; }
      if (cave.bedTravel.manual) wakePlayer();
      elevatePlayer(0);
      steer.x = steer.z = steer.view = steer.forward = steer.strafe = steer.peek = 0;
      cave.peek = 0;
      posePeek(cave, 0);
      cave.hop = cave.hopV = cave.act.phase = 0;
      cave.rocketJumpTime = cave.rocketPuff = 0;
      cave.rocketJumpHeld = false;
      if (cave.traits.footRockets && !cave.jet) cave.parts.jetpack.visible = cave.parts.jetFlame.visible = false;
      cave.jumps = 0;
      cave.leap.vx = cave.leap.vz = cave.leap.land = 0;
      cave.leap.thrown = cave.leap.rageThrown = false;
      cave.cheer = cave.catchT = cave.yawn = 0;
      if (cave.jet) {
        cave.jet.thrust = false;
        cave.jet.spending = false;
        cave.jet.power = 0;
        cave.jet.flame.visible = false;
        cave.jet.puff = 0;
      }
      standPose(cave);
      cave.parts.torso.scale.y = 1;
      cave.parts.head.rotation.x = cave.parts.head.rotation.y = 0;
      cave.root.rotation.x = cave.root.rotation.z = 0;
      cave.root.rotation.y = heading;
      setVec(cave.root.position, position.x, position.y + cave.baseY, position.z);
      if (cave.jet && cave.jetFuel < JET_LAUNCH_FUEL && jetpackRefills(cave) && grounded(cave)) cave.jetRecovering = true;
    };
    const bagWrist = math.mat4.create(), bagPalm = math.mat4.create(), bagStart = math.quat.create();
    const shoulderTurn = .16;
    // Undo the recline and shoulder turn before reaching. The palm stays
    // on the seam in seat space while the elbow follows the shoulder.
    const reachRim = (cave, seat, arm, fore, q, side, y) => {
      const rim = seat.rim, c = Math.cos(seat.recline), s = Math.sin(seat.recline);
      const cy = Math.cos(arm.poseYaw), sy = Math.sin(arm.poseYaw);
      const x = side * rim.x, z = c * rim.z - s * y;
      reachArm(cave, arm, fore, q, cy * x - sy * z, c * y + s * rim.z, sy * x + cy * z, side, -.4, -.12);
    };
    // Fit the open glove once at the middle and both ends of the turn.
    // Use the skin, since a hand's pivot can be well above its fingertips.
    const restArm = (cave, seat, arm, fore, hand, q, fit, side, turn, k) => {
      if (fit.geometry !== hand.geometry || fit.arm !== arm.geometry) {
        fit.geometry = hand.geometry;
        fit.arm = arm.geometry;
        const v = hand.geometry.verts || BL.compactGeometry.storageOf(hand.geometry).verts;
        const top = seat.rim.y - (seat.y - seat.floor) - cave.traits.height * .08;
        arm.poseTip = seat.recline;
        BL.scene.updateLocal(hand);
        for (let i = -1; i <= 1; i++) {
          arm.poseYaw = shoulderTurn * i;
          let y = top + SIT_FIST * cave.traits.height;
          for (let j = 0; j < 3; j++) {
            reachRim(cave, seat, arm, fore, q, side, y);
            BL.scene.updateLocal(arm);
            BL.scene.updateLocal(fore);
            math.mat4.multiply(bagWrist, arm.local, fore.local);
            math.mat4.multiply(bagPalm, bagWrist, hand.local);
            let low = Infinity;
            for (let n = 0; n < v.length; n += 3) {
              const x = v[n], h = v[n + 1], z = v[n + 2];
              const across = side * (bagPalm[0] * x + bagPalm[4] * h + bagPalm[8] * z + bagPalm[12]) - seat.rim.x;
              // The cloth rises more steeply inside the seam than outside.
              const slope = across < 0 ? seat.rim.inner : seat.rim.outer;
              low = Math.min(low, bagPalm[1] * x + bagPalm[5] * h + bagPalm[9] * z + bagPalm[13] - slope * across);
            }
            y += top - low;
          }
          fit[i + 1] = y;
        }
        arm.poseTip = seat.recline * k;
        arm.poseYaw = shoulderTurn * turn;
      }
      reachRim(cave, seat, arm, fore, q, side, lerp(fit[1], fit[turn < 0 ? 0 : 2], Math.abs(turn)));
      if (k < 1) {
        math.quat.fromEuler(bagStart, -.2, 0, side * .12);
        math.quat.slerpTo(bagStart, q, k);
        math.quat.copy(q, bagStart);
        fore.rotation.x = lerp(-.65, fore.rotation.x, k);
      }
    };
    // Call after the camera's damped angles update, keeping pose and view in lockstep.
    const lounge = (cave, seat, k = 1) => {
      const p = cave.parts, tilt = seat.recline * k, head = p.head;
      // The same limits apply to a local look and a remote sitter's eased pose.
      head.rotation.y = clamp(head.rotation.y, -seat.turnLimit, seat.turnLimit);
      head.rotation.x = clamp(head.rotation.x, -seat.lookUp, seat.lookDown);
      // Carry the neck back with the torso, but turn the head about
      // vertical. Yawing on a tipped axis raises and rolls the eyes.
      const y = head.position.y + cave.traits.height * .18, z = head.position.z;
      const c = Math.cos(tilt), s = Math.sin(tilt);
      setVec(seat.neck, 0, (c - 1) * y - s * z, s * y + (c - 1) * z);
      head.poseOffset = seat.neck;
      head.poseTip = 0;
      p.torso.poseTip = p.armL.poseTip = p.armR.poseTip = tilt;
      const turn = Math.sin(head.rotation.y) * k;
      p.torso.poseYaw = p.armL.poseYaw = p.armR.poseYaw = shoulderTurn * turn;
      setVec(seat.feet, 0, -.026 * k, .18 * k);
      p.legR.poseOffset = p.legL.poseOffset = p.legR.long ? null : seat.feet;
      p.legR.poseTip = p.legL.poseTip = (p.legR.long ? -.32 : -.10) * k;
      p.legL.poseYaw = .13 * k; p.legR.poseYaw = -.13 * k;
      p.armL.quaternion = p.armR.quaternion = null;
      restHands(p);
      if (cave.modelled) {
        restArm(cave, seat, p.armL, p.forearmL, p.fingersL, cave.reachL, seat.handL, 1, turn, k);
        restArm(cave, seat, p.armR, p.forearmR, p.fingersR, cave.reachR, seat.handR, -1, turn, k);
        if (p.forearmR.studyElbow) BL.oogaRig.poseGrip(cave);
      } else {
        const rest = -.2 + .06 * k;
        setVec(p.armL.rotation, rest - .24 * Math.max(0, turn), -.24 * k, .12 + .32 * k);
        setVec(p.armR.rotation, rest + .24 * Math.min(0, turn), .24 * k, -.12 - .32 * k);
      }
    };
    const lookPlayer = (heading, pitch, mix, viewRotation = null) => {
      if (!player || player.grabbedBy) return;
      clearHeadLook(player);
      if (player.camp.rolling) return;
      const root = player.root, head = player.parts.head, seat = player.camp.seat;
      if (seat?.beanbag) {
        const turn = heading - root.rotation.y;
        head.rotation.y = Math.atan2(Math.sin(turn), Math.cos(turn)) * mix;
        head.rotation.x = pitch * mix;
        lounge(player, seat);
        return;
      }
      // Sitting up with nothing to look at, the head faces straight out from the seat.
      if (mix <= 0) { if (seat && !seat.lying && !seat.allowWeapons) head.rotation.x = head.rotation.y = 0; return; }
      if (seat && !seat.allowWeapons) {
        head.rotation.y = clamp(Math.atan2(Math.sin(heading - root.rotation.y), Math.cos(heading - root.rotation.y)), -1.2, 1.2) * mix;
        head.rotation.x = pitch * mix;
        return;
      }
      if (player.bedTravel.manual) {
        if (!viewRotation || !root.quaternion) return;
        const q = root.quaternion, look = player.headLookRotation;
        // The camera looks along -Z while the model's face looks along +Z.
        LOOK_ROTATION[0] = -viewRotation[2]; LOOK_ROTATION[1] = viewRotation[3]; LOOK_ROTATION[2] = viewRotation[0]; LOOK_ROTATION[3] = -viewRotation[1];
        SLEEP_INVERSE[0] = -q[0]; SLEEP_INVERSE[1] = -q[1]; SLEEP_INVERSE[2] = -q[2]; SLEEP_INVERSE[3] = q[3];
        math.quat.multiply(LOOK_ROTATION, SLEEP_INVERSE, LOOK_ROTATION);
        math.quat.fromEuler(look, 0, head.rotation.y, 0);
        math.quat.slerpTo(look, LOOK_ROTATION, mix);
        setVec(player.headLookPosition, head.position.x, head.position.y, head.position.z);
        // Rotate about the face centre so the eye anchor and authored pillow contact survive close-view exit.
        const center = player.traits.height * 3.5 / 16;
        math.quat.rotateVec(MUZZLE, look, 0, center, 0);
        head.position.x -= MUZZLE[0]; head.position.y += center - MUZZLE[1]; head.position.z -= MUZZLE[2];
        head.quaternion = look;
        return;
      }
      root.rotation.y += Math.atan2(Math.sin(heading - root.rotation.y), Math.cos(heading - root.rotation.y)) * mix;
      // The slam's nod rides over the look, taken off again before the look eases on.
      nodHead(player, 0);
      head.rotation.x += (pitch - head.rotation.x) * mix;
      nodHead(player, headNod(player));
      head.rotation.y = 0;
      if (player.jet && player.hop > 0) fitFlight(player);
    };
    // Shift the visible body while its root stays on the exact collision surface.
    // Scaling each leg about its hip keeps the feet on that same voxel step.
    const elevatePlayer = (lift) => {
      if (!player || player.grabbedBy || player.bedTravel.manual || player.camp.seat || player.camp.rolling) return;
      const cave = player, parts = cave.parts;
      // Step smoothing moves the rendered head after physics; clamp the lift to the same full-footprint ceiling.
      if (lift > 0 && ctx.ceilingAt) {
        const p = cave.root.position, feet = p.y - cave.baseY;
        lift = Math.min(lift, Math.max(0, ctx.ceilingAt(p.x, p.z, feet, cave) - feet - (cave.visualHeight ?? cave.bodyHeight)));
      }
      const delta = lift - cave.viewLift;
      if (!delta) return;
      parts.legR.position.y += delta;
      parts.legL.position.y += delta;
      parts.torso.position.y += delta;
      parts.armR.position.y += delta;
      parts.armL.position.y += delta;
      parts.head.position.y += delta;
      if (cave.jet) cave.jet.node.position.y += delta;
      cave.viewLift = lift;
      parts.legR.scale.y = parts.legL.scale.y = (cave.baseY + lift) / cave.baseY;
    };
    const jumpPlayer = () => {
      if (!player || player.grabbedBy || player.health.stunned || player.bedTravel.manual || player.camp.seat || player.camp.rolling) return false;
      if (player.ladder && player.ladder.plane) {
        const plane = player.ladder.plane;
        leaveLadder(player);
        player.hopV = JUMP_SPEED; player.jumps = 1;
        player.leap.vx = plane.nx * WALK.ledgeSpeed; player.leap.vz = plane.nz * WALK.ledgeSpeed;
        ctx.onJump?.(player);
        return true;
      }
      // Solo jumps move only the pet. A rider uses the usual jump counter
      // and gravity below unless a ready pack took the press.
      const solo = player.pet?.solo, mount = player.pet?.mount;
      if (solo) {
        if (solo.jumps >= 2) return false;
        solo.jumps++; solo.hopV = JUMP_SPEED;
        return true;
      }
      if (mount && (mount.t < 1 || mount.off)) return false;
      if (player.jet && !player.jetRecovering) return false;
      if (!mount && player.traits.footRockets && !player.jet && jetpackRefills(player)) {
        if (!grounded(player)) return false;
        elevatePlayer(0);
        player.jumps = 1;
        player.hopV = JUMP_SPEED;
        player.rocketJumpTime = ROCKET_JUMP_TIME;
        player.rocketJumpHeld = true;
        player.rocketPuff = 0;
        ctx.onJump?.(player);
        return true;
      }
      if (grounded(player)) player.jumps = 0;
      else player.jumps = Math.max(1, player.jumps);
      // With both jumps spent the scene may still use the press (`spentJump`, Cloud Hopper's sky feather): true when it did.
      if (player.jumps >= 2 && !inBananas(player)) return !!ctx.spentJump?.(player);
      // Takeoff clears step smoothing (elevatePlayer(0)) before testing headroom.
      elevatePlayer(0);
      player.jumps++;
      player.hopV = JUMP_SPEED;
      ctx.onJump?.(player);
      return true;
    };
    // The pack's weight halves a tap jump; holding continues thrust.
    // A nearby action consumes the press, and airborne presses add no impulse.
    // The same launch impulse and held throttle on foot and in the saddle.
    const launchJet = () => {
      if (player.jetFuel > 0 && grounded(player)) {
        elevatePlayer(0);
        player.jumps = 1;
        player.hopV = JUMP_SPEED * Math.SQRT1_2;
        ctx.onJump?.(player);
      }
      return false;
    };
    const playerAction = () => {
      if (!player || player.grabbedBy || player.health.stunned) return false;
      const mount = player.pet?.mount;
      if (mount) {
        if (player.jet && !player.jetRecovering) return launchJet();
        jumpPlayer();
        return true;
      }
      if (player.camp.burning) return dropRoll();
      // A seat may take the act itself (`seat.act`, true when it did), as the forklift's starts it; else it stands up.
      if (player.camp.seat) return player.camp.seat.act && player.camp.seat.act() || standPlayer(player, true);
      if (player.bedTravel.manual) return wakePlayer();
      // An attached ladder owns this press, even with an idle or built-in pack.
      // Consume it so held Space cannot immediately turn the release into thrust.
      if (player.ladder?.plane) return jumpPlayer();
      if (weaponsEnabled && !player.weapon.reloading && !player.weapon.swapTime && !player.weapon.reloadHandoff && player.weapon.equipped && reloadMissing(player) > 0 && nearReload(player)) {
        if (!startReload(player)) hud.hint("No bananas in the pile");
        return true;
      }
      const p = player.root.position, feet = p.y - player.baseY;
      if (!player.weapon.reloading && !player.weapon.swapTime && !player.weapon.reloadHandoff && ctx.useNear && ctx.useNear(p.x, p.z, REACH + 0.6, feet)) return true;
      if (player.jet && !player.jetRecovering) return launchJet();
      const jumped = jumpPlayer();
      // Let the held Space reach the rocket jump after the initial press.
      return !(jumped && player.traits.footRockets && !player.jet && jetpackRefills(player));
    };
    // The first tap of a double-tap takes an Ooga, so the prompt waits out that
    // window: a modal opening under the second tap would swallow it.
    const openRecipeSoon = (cave) => {
      window.clearTimeout(recipeTimer);
      recipeTimer = window.setTimeout(() => {
        recipeTimer = 0;
        if (player !== cave) hud.openRecipe();
      }, BL.interact.DOUBLE_MS + 40);
    };
    const pokeCave = (cave) => {
      if (cave.nonInteractive) return;
      // One Ooga answers a poke with the prompt for building another one. It is
      // a machine: it answers asleep as well as awake.
      if (cave.traits.recipe) openRecipeSoon(cave);
      if (cave.state === "sleeping") {
        ctx.fx.say(cave, SLEEP_POKES[randomInt(SLEEP_POKES.length)], 1.8);
        const travel = cave.bedTravel;
        if (travel.mode === "rest" && travel.roll === 1 && cave.bedroll.sleep && randomInt(3) === 0) turnSleep(cave, SLEEP_POSES[(SLEEP_POSES.indexOf(travel.pose) + 1 + randomInt(3)) % SLEEP_POSES.length]);
        return;
      }
      const voice = contributors.voiceFor(cave.traits.name);
      ctx.fx.say(cave, voice ? voice.poke : POKES[randomInt(POKES.length)], 1.8);
    };
    // Dropped ammo's labels; drawn by fx.drawOverlay.
    const drawDrops = (ctx2d, project) => {
      if (!combatEnabled) return;
      ctx2d.save();
      ctx2d.font = "bold 13px ui-monospace, monospace";
      ctx2d.textAlign = "center";
      ctx2d.textBaseline = "bottom";
      // A stroked outline reads like the old shadow and costs nothing; a blur on the overlay does not.
      ctx2d.fillStyle = "#ffe291";
      ctx2d.strokeStyle = "#17130b";
      ctx2d.lineWidth = 3;
      ctx2d.lineJoin = "round";
      for (let caveIndex = 0; caveIndex < members.length; caveIndex++) {
        const drops = members[caveIndex].stunGear.drops;
        for (let dropIndex = 0; dropIndex < drops.length; dropIndex++) {
          const drop = drops[dropIndex];
          if (!drop.active || drop.kind !== "ammo" && drop.kind !== "magazine") continue;
          const p = drop.node.position, pos = project(p.x, p.y + 0.4, p.z);
          if (pos) { ctx2d.strokeText(drop.label, pos.x, pos.y + 1); ctx2d.fillText(drop.label, pos.x, pos.y); }
        }
      }
      ctx2d.restore();
    };
    // Resolve a standing stack bottom-up, once per actor, so passengers get this frame's motion in any order.
    const updateMember = (cave, dt) => {
      const riding = cave.riding;
      if (riding.updated) return;
      if (riding.support) updateMember(riding.support, dt);
      const p = cave.root.position, x = p.x, y = p.y, z = p.z;
      cave.presentationTime = elapsed;
      // Release only our own blink, even if a seat, a walk or another pose takes over mid-blink.
      if (cave.blinking) {
        if (cave.state !== "sleeping" && cave.parts.head.geometry === cave.headClosed) cave.parts.head.geometry = cave.headOpen;
        cave.blinking = false;
      }
      prepareAnimation(cave, dt);
      if ((combatEnabled || cave.health.daze > 0) && updateHealth(cave, dt)) {
        riding.continuous = false;
        riding.updated = true;
        return;
      }
      // A scene may host a seated resident without sending them into ordinary work/stroll AI.
      if (ctx.residentPose && ctx.residentPose(cave, dt)) {
        riding.continuous = false;
        riding.updated = true;
        return;
      }
      // Test both endpoints against the same current heap. A resize or a
      // relocation between frames must not masquerade as an exit.
      const wasInBananas = cave.root.visible && (cave.state === "working" || cave.state === "chilling") && inBananas(cave);
      const support = riding.support, outside = riding.outside;
      if (support && support.root.visible && support.riding.continuous) {
        const q = support.root.position, from = support.riding;
        ctx.carryCharacter(cave, q.x - from.x, q.y - from.y, q.z - from.z);
      } else if (outside) ctx.carryCharacter(cave, outside.dx, outside.dy, outside.dz);
      const ownX = p.x, ownY = p.y, ownZ = p.z;
      const w = cave.weapon, club = cave.parts.club, meleeBefore = w.meleeTime, bashBefore = w.bashTime;
      const meleeRelease = w.meleeStrikeTime + MELEE_RECOVER;
      // Only the forward stroke can hit. Held wind-up and recovery never
      // repeatedly disturb a surface, and idle actors do no contact work.
      const meleeStep = dt * (cave.traits.nunchaku && !ownCombo(cave) ? NUNCHAKU_RATE : 1);
      const striking = weaponContactsEnabled() && dt > 0 && (ctx.onMeleeStrike || input.weaponTargets || ctx.fireReachable) && cave === player && w.primaryEquipped && !w.meleeHeld && !w.meleeHit
        && w.meleeTime > MELEE_RECOVER && w.meleeTime - meleeStep < meleeRelease
        && !cave.camp.seat && !cave.bedTravel.mode;
      if (striking) {
        BL.scene.updateWorld(cave.root);
        meleePreviousWorld.set(club.world);
      }
      clearMeleeThrust(cave);
      updateWeapon(cave, dt);
      // Always display and check the end of the chop before recovering, even
      // when a frame would otherwise step across the horizontal limit.
      const meleeFloor = w.meleeHeld ? MELEE_RELEASE : w.meleeTime > MELEE_RECOVER ? MELEE_RECOVER : 0;
      w.meleeTime = Math.max(meleeFloor, w.meleeTime - meleeStep);
      w.bashTime = Math.max(0, w.bashTime - dt);
      w.meleeReadyTime = meleeBefore > 0 && w.meleeTime === 0 ? MELEE_READY_HOLD + MELEE_CARRY_BLEND : Math.max(0, w.meleeReadyTime - dt);
      if (w.chainWait > 0 && !w.meleeHeld) w.chainWait -= dt;
      if (cave.clubSwing === "combo") {
        if (!w.meleeHeld) w.comboAge += dt;
        if (w.comboBuffer && w.meleeTime <= MELEE_RECOVER && w.comboAge >= COMBO_GAP) { w.comboBuffer = false; if (swingWeapon(cave, true)) releaseSwing(cave, false); }
      }
      if (cave.wandChain) {
        if (!w.meleeHeld) w.spellAge += dt;
        if (w.spellBuffer && w.meleeTime <= MELEE_RECOVER && w.spellAge >= COMBO_GAP) { w.spellBuffer = false; if (swingWeapon(cave, true)) releaseSwing(cave, false); }
      }
      if (w.meleeHeld) {
        w.meleeHeldTime = Math.min(MELEE_CHARGE_DELAY + MELEE_CHARGE_TIME, w.meleeHeldTime + dt);
        w.meleeCharge = ownCombo(cave) ? 0 : ease.inOutQuad(clamp((w.meleeHeldTime - MELEE_CHARGE_DELAY) / MELEE_CHARGE_TIME, 0, 1));
        if (cave.loadCast && !w.loadCast && cave.clubSwing === "combo" && w.comboStep === 0 && w.meleeHeldTime >= LOAD_CAST) {
          w.loadCast = true; w.loadHeld = 0; cave.clubSwing = "cast"; cave.comboSpin = cave.comboStroke = cave.comboTwist = 0;
          w.meleeStrikeTime = CAST.strike; w.meleeTime = CAST.strike + MELEE_RECOVER;
        }
        if (w.loadCast) w.loadHeld += dt;
      } else if (w.loadCast && w.meleeTime <= 0) { w.loadCast = false; cave.clubSwing = "combo"; w.comboAge = w.spellAge = COMBO_WINDOW; }
      if (!runCamp(cave, dt)) updateCaveman(cave, dt);
      else if (!cave.camp.seat?.allowWeapons) stopReload(cave);
      if (workBodyTarget && cave !== player && cave.work.phase === "shoot" && cave.act.kind === "work" && cave.cheer <= 0) trackWork(cave, dt);
      else cave.work.sightSite = -1;
      watchWalker(cave, dt, x, z);
      if (cave.modelled && cave.elbow.walk !== undefined) {
        const bend = cave.gait === GAIT.walk ? lerp(cave.elbow.walk, cave.elbow.run ?? cave.elbow.walk, cave.gaitMix) : cave.elbow.rest;
        cave.strideBend = damp(cave.strideBend, bend, 16, dt);
      }
      const axeMoving = Math.hypot(p.x - x, p.z - z) > 1e-5 || cave.hop > 1e-4 || Math.abs(cave.hopV) > 1e-4
        || cave.catchT > 0 || cave.yawn > 0;
      w.axeIdle = carryingStoneAxe(cave) && !axeMoving ? Math.min(AXE_STICK_DELAY + AXE_STICK_BLEND, w.axeIdle + dt) : 0;
      // A modelled body's move between carrying its axe and resting on it.
      if (cave.modelled) w.stick = w.axeIdle >= AXE_STICK_DELAY ? Math.min(1, w.stick + dt / STICK_PLANT) : Math.max(0, w.stick - dt / STICK_AWAY);
      if (cave.animation.due) {
        poseShoulder(cave, cave.animation.dt);
        if (cave.parts.chuk) poseNunchaku(cave, cave.animation.dt);
        if (cave.parts.hangers) swingHangers(cave, cave.animation.dt);
        if (cave === player) posePeek(cave, cave.animation.dt);
        poseWeapon(cave);
        if (cave.camp.seat?.beanbag) poseBeanbag(cave, cave.camp.seat);
        if (cave.slamTuck || cave.slamNod || cave.spellLook) {
          const k = cave.slamTuck || 0, parts = cave.parts, nod = headNod(cave);
          parts.legR.rotation.x = lerp(parts.legR.rotation.x, SLAM_LEG_R, k);
          parts.legL.rotation.x = lerp(parts.legL.rotation.x, SLAM_LEG_L, k);
          nodHead(cave, nod);
        }
        // A cast's lean (`CAST`): the upper body tipped about the hips and the right foot stepping forward.
        const tip = cave.castTip || cave.camp.seat?.recline || 0;
        if ((tip || cave.castTipShown) && !cave.camp.seat?.beanbag) {
          const parts = cave.parts;
          parts.torso.poseTip = parts.head.poseTip = parts.armR.poseTip = parts.armL.poseTip = tip;
          parts.club.poseTip = parts.club.parent === cave.root ? tip : 0;
          cave.castTipShown = tip;
        }
        if (cave.castK) {
          const parts = cave.parts, k = cave.castK;
          parts.legR.rotation.x = lerp(parts.legR.rotation.x, cave.castLegR, k);
          parts.legL.rotation.x = lerp(parts.legL.rotation.x, cave.castLegL, k);
        }
        if (cave.castFire) { cave.castFire = false; if (ctx.onCast) ctx.onCast(cave, cave.weapon.meleeCharge); }
        if (cave.spellBlast) { cave.spellBlast = false; if (ctx.onSpell && cave === player) ctx.onSpell(cave, "blast"); }
        // A skater rides his board while he runs on the ground: the visitor's own sprint. A jump with the sprint held
        // keeps him on it, an ollie, until he lands.
        if (cave.modelled && cave.parts.board && cave.parts.board.ride) {
          const air = cave.hop > 0 || cave.hopV > 0, moved = Math.hypot(p.x - x, p.z - z);
          rideBoard(cave, cave.animation.dt, cave === player && steer.speed > 1.05
            && !cave.camp.seat && !cave.bedTravel.mode && !(cave.ladder && cave.ladder.plane) && !w.aiming && !(cave.jet && cave.jet.thrust)
            && (air ? cave.skate > 0 : moved > 1e-5 && p.y - groundY(cave) < 0.8), moved, air);
        }
      }
      if (cave.ladder && cave.ladder.plane) ladderPose(cave);
      if (cave.parts.loin?.studyWrap && (cave.animation.due || cave.bedTravel.mode)) {
        if (!cave.bedroll?.interior?.sleepSeat) BL.oogaRig.restPose(cave);
        BL.oogaRig.drape(cave, cave.animation.dt);
      }
      if (weaponContactsEnabled() && bashBefore > GUN_BASH_IMPACT && w.bashTime <= GUN_BASH_IMPACT && cave === player && w.equipped && !w.reloading && !w.swapTime && !w.reloadHandoff && !cave.health.stunned && !cave.camp.seat && !cave.bedTravel.mode) {
        weaponOrigin(weaponStart, cave, true);
        hitMeleeTarget(cave, GUN_BASH_POWER);
      }
      if (striking && w.meleeTime > 0 && club.visible && club.parent === cave.parts.armR && !cave.bedTravel.mode) {
        // The power spent on release stays with the strike until its arc lands.
        BL.scene.updateWorld(cave.root);
        weaponOrigin(weaponStart, cave, true);
        const interactive = input.weaponTargets && input.weaponTargets.strike(weaponHit, meleePreviousWorld, club.world, club.geometry, cave, combatEnabled ? null : ctx.weaponInteraction)
          && weaponContactClear(weaponStart, weaponHit, true);
        const blocked = combatEnabled && !interactive && meleeSceneryBlocked(cave, meleePreviousWorld, club.world);
        if (interactive || blocked) {
          // Refine only a confirmed contact. Ordinary swings do one mesh
          // query per frame; five bounded probes find where the blade met
          // the surface, for the impact's place and direction.
          meleeCurrentWorld.set(club.world);
          if (interactive) Object.assign(meleeContact, weaponHit);
          let low = 0, high = 1;
          for (let i = 0; i < 5; i++) {
            const middle = (low + high) / 2;
            for (let j = 0; j < 16; j++) meleeProbeWorld[j] = lerp(meleePreviousWorld[j], meleeCurrentWorld[j], middle);
            const touching = interactive
              ? input.weaponTargets.strike(weaponHit, meleePreviousWorld, meleeProbeWorld, club.geometry, cave, combatEnabled ? null : ctx.weaponInteraction) && weaponContactClear(weaponStart, weaponHit, true)
              : meleeSceneryBlocked(cave, meleePreviousWorld, meleeProbeWorld);
            if (touching) {
              high = middle;
              if (interactive) Object.assign(meleeContact, weaponHit);
            } else low = middle;
          }
          w.meleeHit = true;
          if (!hitMeleeTarget(cave)) {
            const power = strikeMeleePower(cave);
            if (interactive) {
              for (let j = 0; j < 16; j++) meleeProbeWorld[j] = lerp(meleePreviousWorld[j], meleeCurrentWorld[j], high);
              if (combatEnabled && meleeContact.node.mirror && ctx.onMeleeStrike) ctx.onMeleeStrike(meleePreviousWorld, meleeProbeWorld, club.geometry, dt, power);
              if (ctx.onWeaponHit) ctx.onWeaponHit(cave, meleeContact.type, power);
              if (ctx.onWeaponImpact) {
                // The contact's own swept motion supplies the impact direction,
                // including wrist rotation rather than only the moving grip.
                math.mat4.invert(meleeContactInverse, meleeProbeWorld);
                math.mat4.transformPoint(MUZZLE, meleeContactInverse, meleeContact.x, meleeContact.y, meleeContact.z);
                const x = MUZZLE[0], y = MUZZLE[1], z = MUZZLE[2];
                let dx = (meleeProbeWorld[0] - meleePreviousWorld[0]) * x + (meleeProbeWorld[4] - meleePreviousWorld[4]) * y + (meleeProbeWorld[8] - meleePreviousWorld[8]) * z + meleeProbeWorld[12] - meleePreviousWorld[12];
                let dy = (meleeProbeWorld[1] - meleePreviousWorld[1]) * x + (meleeProbeWorld[5] - meleePreviousWorld[5]) * y + (meleeProbeWorld[9] - meleePreviousWorld[9]) * z + meleeProbeWorld[13] - meleePreviousWorld[13];
                let dz = (meleeProbeWorld[2] - meleePreviousWorld[2]) * x + (meleeProbeWorld[6] - meleePreviousWorld[6]) * y + (meleeProbeWorld[10] - meleePreviousWorld[10]) * z + meleeProbeWorld[14] - meleePreviousWorld[14];
                let length = Math.hypot(dx, dy, dz);
                if (length < 1e-8) { dx = Math.sin(cave.root.rotation.y); dy = 0; dz = Math.cos(cave.root.rotation.y); length = 1; }
                ctx.onWeaponImpact(cave, meleeContact, dx / length, dy / length, dz / length, power);
              }
            }
          }
        } else if (w.meleeTime <= MELEE_RECOVER && w.meleeTarget.node) {
          // Resolve the reticle target even if the visible skin passed beside it.
          hitMeleeTarget(cave);
        } else if (combatEnabled && !input.weaponTargets && ctx.onMeleeStrike) {
          w.meleeHit = ctx.onMeleeStrike(meleePreviousWorld, club.world, club.geometry, dt, strikeMeleePower(cave));
        }
        // A hit counts once and the cut goes on through it: the arm is never held on what it struck.
      }
      // A passive NPC stands on nobody, so it skips the character support scan.
      if (ctx.characterSupportAt) riding.support = cave.nonInteractive ? null : ctx.characterSupportAt(cave);
      if (dt > 0 && cave.root.visible && (cave.state === "working" || cave.state === "chilling") && ctx.onBodyMove) ctx.onBodyMove(cave, x, y, z, dt);
      if (dt > 0) {
        const s = cave.shoulder, speed = PLAYER_SPEED * (cave === player ? steer.speed : 1);
        const continuous = Math.hypot(p.x - x, p.z - z) <= speed * dt + 1e-5;
        s.motionX = continuous ? (p.x - x) / dt : 0; s.motionZ = continuous ? (p.z - z) / dt : 0;
      }
      // Release clears a passive NPC's effects once (clearCombatEffects).
      if (combatEnabled && !cave.nonInteractive) updateCampEffects(cave, dt);
      if (wasInBananas && dt > 0 && cave.root.visible && (cave.state === "working" || cave.state === "chilling") && !inBananas(cave) && ctx.pile.spill) {
        const dx = p.x - x, dy = p.y - y, dz = p.z - z;
        // Respawns and scripted arrivals also move during update; only continuous movement carries fruit along.
        if (Math.hypot(dx, dz) <= (Math.max(JET_SPEED, PLAYER_SPEED * (cave === player ? steer.speed : 1)) + WALK.ledgeSpeed) * dt + 1e-5 && Math.abs(dy) <= Math.abs(cave.hopV) * dt + STEP + 1e-5
          && Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-7) {
          const feet = p.y - cave.baseY;
          // Upward exits shed fruit at the feet crossing the top; side exits scatter it along the whole body.
          const height = dy > Math.hypot(dx, dz) ? 0 : cave.bodyHeight;
          ctx.pile.spill(p.x, feet + 0.04, p.z, dx / dt, dy / dt, dz / dt, height);
        }
      }
      const refills = jetpackRefills(cave);
      if (refills && !cave.pet?.solo?.flight && cave.jetFuel < 1 && grounded(cave)) {
        if (cave.jet && cave.jetFuel < JET_LAUNCH_FUEL) cave.jetRecovering = true;
        if (!cave.jet || !cave.jet.spending) cave.jetFuel = Math.min(1, cave.jetFuel + dt / (JET_REFILL_SECONDS * jetTank(cave)));
      }
      if (!refills || cave.jetFuel > JET_LAUNCH_FUEL) cave.jetRecovering = false;
      if (cave.jet) showJetFuel(cave.jet.node, cave.jetFuel);
      // Check only this actor's own motion: a stack can add several legitimate walking velocities.
      // Keep the old fall speed when landing zeros hopV; respawns must never teleport passengers.
      riding.continuous = dt > 0 && Math.hypot(p.x - ownX, p.z - ownZ) <= (Math.max(PLAYER_SPEED * (cave === player ? steer.speed : 1), JET_SPEED) + WALK.ledgeSpeed) * dt + 1e-5
        && Math.abs(p.y - ownY) <= Math.max(Math.abs(riding.vy), Math.abs(cave.hopV)) * dt + STEP + WALK.gravity * dt * dt + 1e-5;
      riding.updated = true;
    };
    const update = (dt, now) => {
      elapsed = now;
      if (renewed.size) renewNamed();
      tellModels();
      if (player) {
        clearFlight(player);
        player.flightCeiling = Infinity;
        if (player.legDirection) BL.appleLegs.step(player, dt);
      }
      // Solo island games retain their roster, but only the driven Ooga advances.
      const npcPaused = !!(ctx.npcPaused && ctx.npcPaused());
      if (!npcPaused) {
        if (ctx.prepareNpcRoutes) ctx.prepareNpcRoutes();
        stepPlans();
        updateBullets(dt);
      }
      // Snapshot both sides before anyone moves, so a centred meeting gives both the same right-shoulder default.
      // Previous-frame motion distinguishes an overtaker from someone merely behind.
      for (let caveIndex = 0; caveIndex < members.length; caveIndex++) {
        const cave = members[caveIndex];
        if (npcPaused && cave !== player) continue;
        if (stopRoster && !cave.avatar && !cave.standIn && caveIndex < crewList.length) BL.equipment.applyRoster(cave);
        const s = cave.shoulder, riding = cave.riding, p = cave.root.position;
        riding.support = riding.outside = null; riding.updated = riding.continuous = false;
        riding.x = p.x; riding.y = p.y; riding.z = p.z;
        riding.vy = cave.hopV;
        s.snapX = p.x; s.snapZ = p.z;
        s.snapVX = s.motionX; s.snapVZ = s.motionZ;
        s.attempted = false; s.targetYaw = 0;
        snapshotTraffic(cave);
      }
      // A puppet (`cave.puppet`, set by npc-sync.js on a page following the room's NPC host) is posed from the
      // network: no spacing and no AI of its own; everything else about it stays as it is.
      for (let i = 0; i < members.length; i++) if (!members[i].puppet && !members[i].follow && (!npcPaused || members[i] === player)) spaceWalker(members[i]);
      if (!npcPaused && dt > 0 && ctx.characterSupportAt) for (let i = 0; i < members.length; i++) {
        const cave = members[i];
        cave.riding.support = cave.nonInteractive ? null : ctx.characterSupportAt(cave);
      }
      // The driven Ooga on another player's head rides their move, where the scene carries passengers.
      if (dt > 0 && player && ctx.carryCharacter && !player.riding.support) player.riding.outside = outsideRide(player);
      if (!npcPaused && combatEnabled && dt > 0) updateFireContacts();
      if (!npcPaused && combatEnabled) updateFireThreats();
      for (let i = 0; i < members.length; i++) if (!members[i].puppet && !members[i].standIn && (!npcPaused || members[i] === player)) updateMember(members[i], dt);
      // After all poses, including players held by a table or lounge chair.
      for (let i = 0; i < members.length; i++) {
        const cave = members[i];
        if (cave.standIn) continue;
        if (cave.traits.gasMask || cave.maskBreath) BL.bitcoinSmoke.breathe(cave, root, ctx.fx, now,
          cave === player || (!npcPaused && (cave.state === "working" || cave.state === "chilling")));
        if (cave.parts.torch || cave.parts.sigil || cave.parts.gills || cave.traits.pixieDust) BL.characterAura.update(cave, ctx.fx, dt, now,
          cave === player || (!npcPaused && (cave.state === "working" || cave.state === "chilling")));
        // Only its player powers an Ooga up; left to itself it goes back to its own size.
        if (cave.traits.power || cave.power) BL.characterPower.update(cave, cave === player && poweredUp(cave), dt, headCeiling(cave));
      }
      if (player?.jet && player.hop > 0) fitFlight(player);
      // A paused NPC's companion waits too; the driven Ooga's pet still follows.
      for (let i = 0; i < members.length; i++) if (members[i].pet && (!npcPaused || members[i] === player)) updatePet(members[i], dt);
      if (!npcPaused && combatEnabled) updateStunGear(dt);
      if (!npcPaused || player) syncMagazine(npcPaused ? player : null);
      if (!npcPaused && combatEnabled && dt > 0) updateFireContacts();
      // Collision exclusions belong to this ordered update only; input and relocation see ordinary bodies.
      for (let i = 0; i < members.length; i++) members[i].riding.support = members[i].riding.outside = null;
    };
    const pause = () => { window.clearTimeout(recipeTimer); recipeTimer = 0; };
    const setCombatEnabled = (on) => {
      on = on === true;
      if (on === combatEnabled) return;
      combatEnabled = on;
      weaponsEnabled = on || ctx.weaponsEnabled === true;
      if (on) return;
      // Game state ends synchronously; ordinary work and its decorative shots continue.
      for (const bullet of bulletPool) if (!bullet.workShot && !bullet.visual) {
        bullet.life = 0; bullet.node.visible = false; bullet.source = null;
      }
      throwCooldown = 0;
      for (const cave of members) clearCombatEffects(cave);
    };
    // Ends grabs, throws, swings, stuns, fire, rolling and panic at once: when
    // a game ends, and when a driven Ooga is released into the passive Hub policy.
    const clearCombatEffects = (cave) => {
      {
        const w = cave.weapon, health = cave.health, camp = cave.camp;
        if (cave.grabbedBy && ctx.releaseGrabbed) ctx.releaseGrabbed(cave);
        cave.grabbedBy = null;
        if (cave.leap.thrown) {
          cave.leap.vx = cave.leap.vz = cave.leap.land = 0;
          cave.hopV = Math.min(0, cave.hopV);
          cave.leap.thrown = cave.leap.rageThrown = false;
          recoverDragged(cave);
        }
        if (cave === player || !w.burstWork) { stopBurst(cave); cave.parts.gunFlash.visible = false; }
        if (cave === player) stopReload(cave, true);
        releaseSwing(cave, true); clearGunBashThrust(cave); clearMeleeThrust(cave);
        clearPrimary(cave);
        w.meleeTime = w.meleeReadyTime = w.bashTime = 0;
        w.meleeTarget.node = w.meleeTarget.owner = null;
        for (const drop of cave.stunGear.drops) {
          if (drop.active) collectStunDrop(drop, cave);
          drop.active = drop.returning = false;
          if (drop.node) drop.node.visible = false;
        }
        health.value = HEALTH_MAX; health.delay = 0;
        if (health.stunned) finishStun(cave);
        health.stunned = health.recovering = false; cave.stunBirds.visible = false;
        if (camp.rolling) {
          cave.root.quaternion = null; cave.root.rotation.x = cave.root.rotation.z = 0;
          standPose(cave); cave.root.position.y = groundY(cave);
        }
        camp.burning = camp.contactBurning = camp.rolling = false;
        camp.burnAge = camp.rollTime = camp.soot = camp.fadeTime = camp.puff = camp.smokeTime = camp.cooldown = 0;
        camp.spread.fill(0); camp.burnTime.fill(0); camp.scorch.fill(0); camp.rollScorch.fill(0);
        for (const key of BODY_PARTS) {
          const part = cave.parts[key];
          part.ember = part.scorch = 0;
          if (part === cave.parts.head) for (const child of part.children) {
            if (child !== cave.parts.face) child.ember = child.scorch = 0;
          }
        }
        cave.parts.fingersR.ember = cave.parts.fingersR.scorch = cave.parts.fingersL.ember = cave.parts.fingersL.scorch = 0;
        if (cave.modelled) cave.parts.forearmR.ember = cave.parts.forearmR.scorch = cave.parts.forearmL.ember = cave.parts.forearmL.scorch = 0;
        camp.panic.memory.fill(0); camp.panic.gorillaMemory.fill(0); camp.panic.remembered = false;
        if (camp.panic.active) finishPanic(cave);
        camp.panic.threat = null;
      }
    };
    const dispose = () => {
      pause();
      if (stopRenewing) stopRenewing();
      if (stopRoster) stopRoster();
      sleepTracing = false; sleepHistory.length = 0;
      planQueue.length = 0;
      player = null;
      for (let i = members.length - 1; i >= 0; i--) if (members[i].npc) disposeBody(members[i]);
      members.length = 0;
      for (let caveIndex = 0; caveIndex < crewList.length; caveIndex++) {
        const cave = crewList[caveIndex];
        for (let dropIndex = 0; dropIndex < cave.stunGear.drops.length; dropIndex++) {
          const drop = cave.stunGear.drops[dropIndex];
          if (drop.active) collectStunDrop(drop, cave);
          if (drop.node && drop.node.parent) removeChild(drop.node.parent, drop.node);
        }
        if (cave.health.stunned) {
          cave.health.value = HEALTH_MAX;
          cave.health.stunned = cave.health.recovering = false; cave.health.daze = 0;
        }
        for (const model of cave.magazineModels) if (model && model.node.parent) removeChild(model.node.parent, model.node);
        stopBurst(cave);
        stopReload(cave);
        releaseBedroll(cave);
        clearSeat(cave);
        for (const node of cave.hitNodes) input.remove(node);
        removeChild(root, cave.root);
        removeChild(root, cave.sleepWeapons);
        if (cave.pet) removeChild(root, cave.pet.node);
        if (cave.breathBatch) removeChild(root, cave.breathBatch);
      }
      cavemen.clear();
      crewList.length = 0;
      fanSlots.length = 0;
      for (const bullet of bulletPool) removeChild(root, bullet.node);
      bulletPool.length = 0;
      for (const built of builtEquipment) removeChild(root, built.node);
      builtEquipment.length = 0;
      for (const node of dismantling) removeChild(root, node);
      dismantling.length = 0;
    };
    if (ctx.playerName) {
      const cave = cavemen.get(ctx.playerName);
      cave.override = cave.state = "working";
      cave.root.visible = true;
      cave.act.kind = "idle";
      standPose(cave);
    }
    const stats = () => ({ built: builtEquipment.length, tomatoesThrown, projectiles: bulletPool.reduce((n, b) => n + (b.life > 0 ? 1 : 0), 0) });
    return {
      passiveNpcs, separateBodies, pets, poseAxeView, restoreAxeView,
      showShot, setTint, spotOccupied, setCombatEnabled, siteActive,
      get combatEnabled() { return combatEnabled; },
      get weaponsEnabled() { return weaponsEnabled; },
      cavemen, list: crewList, fanSlots, stateOf, stateCounts, workingCavemen, refreshStates, embody, readyBody, resumeFromHost, sleepDiagnostics, refreshRosterRow, updateFan, rush, pokeCave, idleSay, drawDrops,
      throwTomato, clearProjectiles, control, release, relocatePlayer, assignRooms, mayUseBed, sleepPlayer, wakePlayer, poseSleeper, wakeSleeper, poseBeanbag, sitPlayer, standPlayer, clearHeadLook, prepareDragged, recoverDragged, ignite, soot, dropRoll, damage, stun, fillAmmo, setAmmo, fireView, steer: steerPlayer, look: lookPlayer, elevate: elevatePlayer, playerAction, jumpPlayer, poseWeapon, wearJetpack, removeJetpack, setJetpackOwnership, cutJet, thrust, holdRocketJump, update, pause, dispose, stats,
      actorClear, outsideSupportAt, builtInJetpack, toggleTint, twirl, puff, signature, headCeiling, fitFlight, pushPose, toggleWeapon, selectWeapon, configureWeapon, parkWeapons, unparkWeapons, setClub, swingWeapon, bashWeapon, releaseSwing, fireWeapon, setWeaponTrigger, aimTrigger, canFire, weaponOrigin, meleeReach, meleePower, nearReload, canReload, startReload, stopReload, stopBurst, canSwapMagazine, swapMagazine, collectMagazine, collectGroundMagazine, collectAmmo, removeMagazines, hasMagazine, magazineCount, magazineAmmo, totalAmmo, workSites,
      get sleeping() { return !!(player && player.bedTravel.manual && player.state === "sleeping"); },
      // The driven Ooga's steering as last set, the world direction in `x` and `z`; live, not a copy.
      get steering() { return steer; },
      get player() {
        return player;
      }
    };
  };
  BL.crew = { get longLegs() { return longLegs; }, stretches, shellRig, seatPad, posePersonalChair, strikeOf, create, createPets, rideBoard, hatRide, refreshHatRide, refreshBody, refreshPet, fitPetPack, poseHatRide, poseStomachRide, reseatPet, HAT_RIDE, createMagazineModel, poseMagazine, visualState, readPrimary, poseTurn, VISUAL_SIZE, VISUAL_BODY, GAIT, poseGait, poseRider, poseCloseWalk, poseGroundSit, addJetGauge, showJetFuel, seatJetpack, jetSparks, preparePresentation, poseEquipment, poseReload, reachArm, alignGrip, strikeTime, PLAY_BODY, flightLift, bodyHeightOf, bodyRadiusOf, SLEEP_POSES, jetpackNode, builtInJetpack, jetFlags, weaponFlags, SIGNATURES, SIGNATURE_KEYS, signatureOf, signatureKey, signatureMatch, signatureKeyDown, signatureHelp, signatureFlags, wearTint, flyCompanion, COMPANION_FLIGHT, COMPANION_FOLLOW, QUAD_GAIT, poseQuadruped, LAND_DUST, JET_SPARKS, EAT_RATE, AMMO_MAX, AMMO_PER_BANANA, RELOAD_PERIOD, BURST_ROUNDS, CHUK_FOLD, layHangers, swingHangers, BURST_STEP, MELEE_CHARGE_DELAY, HEALTH_MAX, HEALTH_REGEN_DELAY, HEALTH_REGEN_RATE, JUMP_SPEED, JET_ACCEL, JET_SPEED, JET_RISE, JET_PUFF, JET_FUEL_SECONDS, JET_MOVE_SECONDS, JET_REFILL_SECONDS, JET_LAUNCH_FUEL };
  BL.crew.restHands = restHands;
})();
