// The dock's travelling arcade cloud and its solo descent. The hub owns island physics and visibility.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { createNode, addChild, removeChild } = BL.scene;
  const RADIUS = 4.5, DEPTH = 2.5;
  // The ride up takes LIFT_SECONDS, turning the view to the island over its first LIFT_VIEW_SECONDS; at the top the
  // ride's framing eases into the player's own view over SETTLE_SECONDS.
  const LIFT_SECONDS = 6, LIFT_VIEW_SECONDS = 1.5, SETTLE_SECONDS = 1, DOCK_LENGTH = 4;
  const START_VIEW = { height: 6, distance: 18 };
  const BOOST_SPEED = 28, BOOST_RISE = 4, BOUNCE_RISE = 12, LAUNCH_CLEARANCE = 0.04;
  const GUST_WAIT = 1.2, RECOVERY_GRACE_SECONDS = 0.75, DOCK_MUSIC_LEVEL = 0.28, WARNING_THIN = 0.32, TAU = Math.PI * 2;
  // Power-ups (plan 3): X-ray's seconds and how far it reads clouds (further in a hazy level), and the sky feather's lift.
  // A guide card introduces each, bounce clouds and tornadoes the first time a browser session plays a level that has it.
  const XRAY_SECONDS = 30, XRAY_RADIUS = 60, XRAY_HAZE_RADIUS = 120, UPDRAFT_RISE = 13;
  // The grappling hook: how far it reaches from the Ooga's chest, how fast it flies out and reels back, how fast it
  // pulls, how near the bite it lets go by itself, and the longest pull.
  const HOOK_RANGE = 40, HOOK_FLY = 90, HOOK_REEL = 70, HOOK_PULL = 18, HOOK_ARRIVE = 1, HOOK_PULL_SECONDS = 4;
  const INTRODUCED = ["bounce", "gust", "tornado", "portal", "xray", "updraft", "hook"], GUIDE_KEY = "ooga-cloud-hopper-guide-v1", ITEMS_KEY = "ooga-cloud-hopper-items-v1";
  // Each pickup's light under it, by kind, in the tint of its glow.
  const PICKUP_LIGHT = { jetpack: [0.55, 0.65, 0.75], xray: [0.35, 0.78, 0.88], updraft: [0.45, 0.8, 0.6], hook: [0.88, 0.72, 0.4] };
  const COARSE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const PICKUP_TOAST = { xray: "X-ray goggles · every nearby cloud's time", updraft: `Sky feather · ${COARSE ? "JUMP!" : "Space"} once both jumps are spent`,
    hook: COARSE ? "Grappling hook · aim at a cloud and hold its button" : "Grappling hook · click a cloud and hold to swing to it" };
  // Where the hook is: in hand, flying out, biting a cloud, or reeling back in.
  const HAND = 0, OUT = 1, BIT = 2, REEL = 3, HOOK_NAMES = ["hand", "out", "bit", "reel"];
  // A tornado (Thunderhead's) takes an Ooga within `WHIRL_TAKE` of its side and lets it go past `WHIRL_LET_GO`: it is
  // drawn in toward it, carried round and lifted, harder the nearer it is (`WHIRL_PULL`, `WHIRL_SPIN` and `WHIRL_LIFT`
  // m/s at its side), on in through its wall, its grip on the Ooga's flight taking hold over time (`WHIRL_GRIP` a second
  // at its side at full strength, besides the air's own drag), so speed brought in (a boost cloud's) carries a rider on
  // through a young one. One wholly inside the funnel `SWEPT_DWELL` s on end is swept up (one through it quicker is still
  // whirled, and may yet steer out): drawn in to its axis over `SWEPT_DRAW` s and whirled up the core for `SWEPT_CLIMB` s, where it is kept
  // spinning round inside the funnel near its top (`SWEPT_SINK` m under it, `SWEPT_RING` m round its axis, `SWEPT_SPIN`
  // rad/s) until a replay or exit; `SWEPT_HOLD` s after it gets there the run is lost. The view draws back `SWEPT_OUT` m outside the
  // funnel's side and rises after the Ooga, `SWEPT_BEHIND` m under it and never nearer the top than `SWEPT_UNDER` m
  // under it, turning up to follow it. Its roar is heard within `WHIRL_HEARD` of its axis.
  // A gust (Aurora Heights') pushes an airborne Ooga across the course at up to GUST_PUSH m/s², a drift of about 15 m/s
  // against the air's own drag, faster than steering can lean into it. One standing on a cloud slides with it more
  // gently, easing toward GUST_SLIDE m/s at GUST_GRIP a second, enough to carry one that just stands there off the
  // cloud's edge but not one walking against it (7.75 m/s).
  const GUST_PUSH = 22, GUST_SLIDE = 6, GUST_GRIP = 3;
  const WHIRL_TAKE = 18, WHIRL_LET_GO = 22, WHIRL_PULL = 7, WHIRL_SPIN = 12, WHIRL_LIFT = 5, WHIRL_GRIP = 10, WHIRL_HEARD = 110;
  const SWEPT_DWELL = 0.15, SWEPT_DRAW = 0.5, SWEPT_CLIMB = 2.4, SWEPT_HOLD = 1.2;
  const SWEPT_SINK = 10, SWEPT_RING = 6, SWEPT_SPIN = 2.6;
  const SWEPT_OUT = 12, SWEPT_BEHIND = 6, SWEPT_UNDER = 4;
  // Once a run Flipside's world turns over, unannounced, as the rider reaches a place seeded with its course
  // (`course.due`), as a tornado comes or a gust blows, and stays so to the finish: the sky, the sea, the storm round
  // it and the clouds roll half a turn round the course's axis over TURN_SECONDS (at once under reduced motion),
  // while the island stays the right way up to the rider, to be landed on and the run won on it. The rider goes on as it was going, its speed and the controls held untouched, so it steers all through
  // the roll. As the world turns the clouds stop holding it for FALL_SECONDS (`lowering`): it simply falls, by the
  // crew's own gravity and its own speed, nothing of it held or moved by the run. Then, the world still rolling, a
  // burst of updraft wind under it throws it back up (`windLift`), on the roll's own time: at once if it is in the air
  // or moving at all, or, if it stands on a cloud, the moment it leaves it before GUST_WAIT, and not at all that turn
  // if it never does. The same for every rider, pack or none, a pack and fuel it holds left as they were. The lift is
  // aimed at the nearest landing ahead, never the one it is over, that will still be solid when it gets there (`liftTarget`):
  // up to LIFT_OVER over that cloud's top (higher only when it is too far to reach at LIFT_SPEED otherwise), and
  // forward at a steady speed just far enough to come down on its middle where its swing will have it, with no hands on the controls; no further, so it never
  // carries a rider on down the course. The rider then steers and lands it itself. One that falls CLIMB_FALL
  // metres further under the course, where it is, before its first landing
  // is lifted again, once, from rest TURN_DROP under where the roll began; from then on, as after that first
  // landing, a fall is lost as any other is. It changes nothing of the course.
  const TURN_SECONDS = 2.2, TURN_HOLD = 0.6, TURN_DROP = 8, CLIMB_FALL = 30, FALL_SECONDS = 0.45;
  // How far further the turned-over sky is tilted round the level axis across the course, so that ahead of the rider
  // its far edges (the sea's, the space band's seams) sit lower in the view (rad; negative is down ahead).
  const TILT = -8 * Math.PI / 180;
  // The wind lift: how far over the target cloud's top its arc peaks, how far off a cloud may be to aim at, how long
  // its wind shows round the rider, its fastest speed across, and the least it lifts a rider over where it caught it
  // (so it is always a lift, even over a cloud below).
  const LIFT_OVER = 1.6, LIFT_REACH = 36, LIFT_SHOW = 1, LIFT_SPEED = 14, LIFT_UP = 1.2;
  // The updraft stops steering the rider onto a landing this long (s) before it comes down there, so the last stretch
  // is the flight it has.
  const LIFT_HOME = 0.1;
  // A portal cloud throws the rider that touches it on down the course: over WARP_SECONDS the Ooga, unseen, streaks
  // to a landing as SPARKS violet sparkles trailing WARP_TRAIL metres, the view gliding after it, and comes out WARP_EDGE inside the
  // landing's near side and WARP_OVER above it, with the speed it went in with (no more than carries it across the
  // landing in the WARP_SETTLE seconds it takes to touch down) and the controls as they were held, in a puff of
  // PUFF_SECONDS. For WARP_SAFE seconds after a warp, or after being let go under the clouds, no tornado takes the
  // rider and the world does not turn over.
  // Nothing a warp or a flip shows is built, uploaded or looked up on the frame it starts. As a run's course is laid
  // every mesh either will show (the sparkle, each cloud's day and night fill, the jetpack and its flame) is handed to
  // the renderer to ready (`warmRun`). Then, each frame, a rider within WARM_SECONDS of touching a portal cloud (by how
  // fast the two close) has its landing noted (`readyTo`: the portal's own, the same all through a run), and one within WARM_SECONDS of a flip's place (at its speed down the course, WARM_PACE at least)
  // has those meshes readied once more (`readyFlip`). A rider that turns away drops the landing found; nothing else is
  // held, and nothing of the course changes.
  const WARM_SECONDS = 1.2, WARM_PACE = 6;
  const WARP_SECONDS = 0.5, WARP_STEP = 1 / 30, WARP_REACH = 60, WARP_EDGE = 1, WARP_OVER = 0.12, WARP_SETTLE = 0.18, WARP_SAFE = 1.5, SPARKS = 24, WARP_TRAIL = 3.5, PUFF_SECONDS = 0.3;
  let guideSeen = false, itemsSeen = null;
  const hasSeenGuide = () => {
    if (!guideSeen) {
      try { guideSeen = sessionStorage.getItem(GUIDE_KEY) === "1"; } catch (_) { /* The page-session flag still works without storage. */ }
    }
    return guideSeen;
  };
  const seenItems = () => {
    if (!itemsSeen) {
      itemsSeen = new Set();
      try { for (const kind of (sessionStorage.getItem(ITEMS_KEY) || "").split(",")) if (INTRODUCED.includes(kind)) itemsSeen.add(kind); }
      catch (_) { /* The page-session set still works without storage. */ }
    }
    return itemsSeen;
  };
  // X-ray's labels, made once so drawing allocates nothing: whole seconds, and the seconds until a cloud is back.
  const SECONDS = Array.from({ length: 100 }, (_, n) => String(n)), BACK = SECONDS.map((n) => `${n}s`);
  // The banana pile's distance beside its label, whole metres, made once so drawing allocates nothing.
  const METRES = Array.from({ length: 1600 }, (_, n) => `${n} m`);
  const RING_DASH = [3, 3], HAZE_DASH = [6, 5], NO_DASH = [];
  // A warning thins its cloud in a dithered pulse that quickens from 2 to 6 a second as its time runs out.
  // It starts and ends at full opacity, and support stays whole throughout.
  const thinning = (progress, seconds) => WARNING_THIN * (0.5 - 0.5 * Math.cos(Math.PI * 2 * seconds * progress * (2 + 2 * progress)));
  // Page-session results survive hub visits, but never mix different signed-in players.
  // Each keeps per level its runs, ten best times and last seed, and which level it played last; the
  // four players who played longest ago go first, which bounds the session scores a page holds.
  const sessions = new Map(), SCORE_LIMIT = 10, SESSION_PLAYERS = 4, LEVELS = BL.cloudHopperLevels.LEVELS;
  const create = (ctx) => {
    const { root, dock, crew, pilot, hud, camera, game } = ctx;
    const ux = Math.cos(dock.rotation.y), uz = -Math.sin(dock.rotation.y);
    const home = ctx.launchPoint || { x: dock.position.x + ux * (DOCK_LENGTH + RADIUS - 0.25), y: dock.position.y, z: dock.position.z + uz * (DOCK_LENGTH + RADIUS - 0.25) };
    const length = Math.hypot(home.x, home.z), nx = home.x / length, nz = home.z / length;
    const start = { x: 0, y: 0, z: 0 };
    let level = LEVELS[0], player = "", farBefore = 0, watched = "", boardStatus = "loading";
    const heading = Math.atan2(-nx, -nz), platform = createNode({ sightHidden: true });
    const cloud = BL.cloudHopperModels.cloud(RADIUS, RADIUS, DEPTH);
    const cabinet = ctx.arcade ? createNode({ visible: false }) : BL.cloudHopperModels.cabinet();
    cabinet.position.x = nx * 1.5; cabinet.position.z = nz * 1.5; cabinet.rotation.y = heading;
    // Everything of the run hangs from one holder: the launch cloud, the course and the replay ghost. The storm's
    // scenery hangs from another, which turns with the sky (see the world turned over, below).
    const gameRoot = createNode({ sightHidden: true }), skyRoot = createNode({ sightHidden: true }), worldTurn = [0, 0, 0, 1];
    skyRoot.quaternion = [0, 0, 0, 1];
    addChild(platform, cloud, cabinet); addChild(gameRoot, platform); addChild(root, gameRoot, skyRoot);
    Object.assign(platform.position, home);
    platform.visible = !ctx.arcade;
    const routeRoot = createNode({ visible: false, sightHidden: true });
    addChild(gameRoot, routeRoot);
    // ---- the world turned over (Flipside) ----------------------------------------------------------------------
    // The rider and its physics never turn: gravity stays down the screen, the controls stay as they are, and every
    // cloud stays where the course has it, with the same height to land on. What turns is the view, by `turn` radians
    // round the course's axis (`turnAxis`, through `turnAbout`), which rolls the sky and the sea. Everything that
    // hangs from the scene's root (the island and all on it, the run, the Ooga) is drawn turned back by the same
    // roll (`holdGame` writes the root's own place and rotation, and puts them back as the world comes upright or
    // the run ends), so the island and the run show where they are, the right way up to the rider, with the sea
    // overhead and the sky under them; the storm's own scenery (`skyRoot`) is held against that, so it turns with
    // the sky. Nothing of the island's is changed but how its root is drawn. The clouds
    // themselves turn over with the world, each where it is (`turnClouds`): round the same axis through its own
    // middle, so one upside down shows its flat underside upward, level with the top it had, and that underside is
    // what the rider lands, stands and bounces on, its puffs hanging under it. Lit from under meanwhile, the clouds
    // take the night fill, and a boost cloud's arrows show on its underside (`underNodes`). `turns` is how many rolls
    // are done, `turning` the seconds into one (-1 none) from `turnFrom`, `lowering` its first FALL_SECONDS, while the
    // rider falls by itself before the gust; `climbing` is a rider lifted by the gust and not
    // yet landed, `rescued` that its one fall has been put back. A course's first roll turns the world round the
    // rider (`turnPivot`) and leaves it upside down; Flipside has the one, so its world stays so to the finish.
    // (A second would turn it back round an axis sliding from there to the rider, to end upright with no far swing.)
    const turnAxis = { x: 1, z: 0 }, turnPivot = { x: 0, y: 0, z: 0 }, turnAbout = { x: 0, y: 0, z: 0 }, checkpoint = { x: 0, y: 0, z: 0 };
    const ORIGIN = { x: 0, y: 0, z: 0 }, spun = { x: 0, y: 0, z: 0 }, turnedUp = { x: 0, y: 1, z: 0 }, turnHeld = { x: 0, y: 0, z: 0 };
    const trueEye = { x: 0, y: 0, z: 0 }, trueTarget = { x: 0, y: 0, z: 0 };
    // Where the roll stands (`rolled`), and where it will stand as this frame is drawn (`drawnTurn`).
    const rolled = { turn: 0, x: 0, y: 0, z: 0 }, drawnTurn = { turn: 0, x: 0, y: 0, z: 0 };
    let gustWait = false, turnWall = 0, turn = 0, turns = 0, turning = -1, turnFrom = 0, lowering = false, climbing = false, rescued = false, viewTurned = false, trueUp = null, nightSky = false;
    // A portal's warp: the seconds into it (-1 none) from `warpFrom` to the landing `warpTo`, where it comes out
    // (`warpAt`), the speed carried through, the seconds into its puff (-1 none), the portal that flashed and when,
    // and until when no tornado takes the rider.
    const warpFrom = { x: 0, y: 0, z: 0 }, warpAt = { x: 0, y: 0, z: 0 }, warpSpeed = { x: 0, z: 0 };
    let warping = -1, warpTo = null, warpTakes = WARP_SECONDS, puffing = -1, flashed = -1, flashAt = 0, safeUntil = 0;
    // Readied ahead: whether the run's meshes are with the renderer, the portal a rider is about to touch (its index
    // among the clouds, -1 none) with the landing found for it, and the flip readied for (-1 none).
    let warmedRun = false, readyPortal = -1, readyTo = null, readyFlip = -1, warmOk = true;
    const stillMotion = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Turns (x, y, z) by `angle` round the axis through `about`, into `out`.
    const spin = (x, y, z, angle, about, out) => {
      const c = Math.cos(angle), n = Math.sin(angle), ax = turnAxis.x, az = turnAxis.z;
      const px = x - about.x, py = y - about.y, pz = z - about.z, along = (ax * px + az * pz) * (1 - c);
      out.x = about.x + px * c - az * py * n + ax * along;
      out.y = about.y + py * c + (az * px - ax * pz) * n;
      out.z = about.z + pz * c + ax * py * n + az * along;
      return out;
    };
    // Once the world has turned over, the sky (and everything that rolls with it: the sea, the lagoon, the space band)
    // is turned on a further TILT round the level axis across the course, so that ahead of the rider it all sits that
    // much lower in the view; it grows with the roll and is none upright. `tip` turns a point by `angle` round that
    // axis through `about`; `view` takes a point of the run to where the turned view draws it (`t` the roll), and
    // `unview` takes it back. The run itself, held turned back by the same, shows just where it did.
    const tip = (x, y, z, angle, about, out) => {
      const kx = -turnAxis.z, kz = turnAxis.x, c = Math.cos(angle), n = Math.sin(angle);
      const px = x - about.x, py = y - about.y, pz = z - about.z, along = (kx * px + kz * pz) * (1 - c);
      out.x = about.x + px * c - kz * py * n + kx * along;
      out.y = about.y + py * c + (kz * px - kx * pz) * n;
      out.z = about.z + pz * c + kx * py * n + kz * along;
      return out;
    };
    const tiltOf = (t) => TILT * Math.min(1, Math.abs(t) / Math.PI);
    const view = (x, y, z, t, about, out) => { spin(x, y, z, -t, about, out); return tip(out.x, out.y, out.z, -tiltOf(t), about, out); };
    const unview = (x, y, z, t, about, out) => { tip(x, y, z, tiltOf(t), about, out); return spin(out.x, out.y, out.z, t, about, out); };
    // A tornado's slabs and spray and a gust's streaks are batches, and a batch's matrices are the world's own to
    // the renderer, whatever node it hangs from: the holder's turn back never reaches them. So while the world is
    // turned each is turned back here as it is written, by the turn this frame will be drawn with, and a tornado
    // shows where it takes a rider and the wind where it blows. Nothing is made.
    const placeBatch = (node) => {
      if (drawnTurn.turn === 0) return;
      const d = node.instanceData, t = drawnTurn.turn;
      for (let o = 0, end = node.instanceCount * 20; o < end; o += 20) {
        if (d[o] === 0 && d[o + 1] === 0 && d[o + 2] === 0 && d[o + 5] === 0) continue;
        for (let c = o; c < o + 12; c += 4) { view(d[c], d[c + 1], d[c + 2], t, ORIGIN, spun); d[c] = spun.x; d[c + 1] = spun.y; d[c + 2] = spun.z; }
        view(d[o + 12], d[o + 13], d[o + 14], t, drawnTurn, spun); d[o + 12] = spun.x; d[o + 13] = spun.y; d[o + 14] = spun.z;
      }
    };
    // The island's own batches (its road, the banana pile's shell, its lawn: every batch under the scene's root but
    // outside the run's two holders) are drawn by their matrices alone too, so the root's turn back never reaches them
    // either. Each frame the world is drawn turned they are turned with it once the view is final (`turnIsland`, as the
    // pilot settles it), their own matrices kept, and put back as the next frame begins (`untilIsland`), so whatever
    // writes them only ever reads and writes the world's own. Upright again, each is handed back to the renderer as
    // its owner left it. They are gathered ahead of the roll (`gatherIsland`), each copy kept for the next run.
    const islandBatches = [], batchCopies = new Map();
    let gathered = 0;
    const gatherBatches = (node) => {
      if (node === gameRoot || node === skyRoot) return;
      if (node.instanceData) {
        let e = batchCopies.get(node);
        if (!e) batchCopies.set(node, e = { node, data: null, raw: new Float32Array(node.instanceData.length), n: 0, turn: 0, version: -1, run: 0 });
        e.run = gathered; islandBatches.push(e);
      }
      for (let i = 0; i < node.children.length; i++) gatherBatches(node.children[i]);
    };
    const gatherIsland = () => {
      if (islandBatches.length && turn !== 0) return;
      untilIsland(true); islandBatches.length = 0; gathered++;
      gatherBatches(root);
      for (const [node, e] of batchCopies) if (e.run !== gathered) batchCopies.delete(node);
    };
    const turnIsland = () => {
      if (!viewTurned || turn === 0) return;
      const m = turnFrame;
      for (let i = 0; i < islandBatches.length; i++) {
        const e = islandBatches[i], node = e.node, d = node.instanceData, n = node.instanceCount * 20;
        // Already turned and not yet put back: a panel open (Controls, the pad's settings) holds the scene's update, so
        // `untilIsland` waits while the view is settled for every draw; turning it again would turn it twice and keep
        // the turned matrices as the ones to put back.
        if (e.data || !node.visible || !d || !n) continue;
        if (e.raw.length < n) e.raw = new Float32Array(d.length);
        const raw = e.raw;
        for (let o = 0; o < n; o += 20) {
          for (let c = o; c < o + 16; c++) raw[c] = d[c];
          // (An empty slot stays empty.)
          if (d[o] === 0 && d[o + 1] === 0 && d[o + 2] === 0 && d[o + 5] === 0) continue;
          for (let c = o; c < o + 16; c += 4) {
            const x = d[c], y = d[c + 1], z = d[c + 2], w = d[c + 3];
            d[c] = m[0] * x + m[4] * y + m[8] * z + m[12] * w;
            d[c + 1] = m[1] * x + m[5] * y + m[9] * z + m[13] * w;
            d[c + 2] = m[2] * x + m[6] * y + m[10] * z + m[14] * w;
          }
        }
        e.data = d; e.n = n;
        // The renderer keeps what it last took while nothing changes: a new turn, or a write of the owner's, goes up.
        if (e.turn !== turn || e.version !== node.instanceVersion) node.instanceVersion++;
        e.turn = turn; e.version = node.instanceVersion;
      }
    };
    const untilIsland = (upright) => {
      for (let i = 0; i < islandBatches.length; i++) {
        const e = islandBatches[i];
        if (e.data) { const d = e.data, raw = e.raw; for (let o = 0; o < e.n; o += 20) for (let c = o; c < o + 16; c++) d[c] = raw[c]; e.data = null; }
        if (upright && e.turn !== 0) { e.node.instanceVersion++; e.turn = 0; }
      }
    };
    pilot.onSettle(turnIsland);
    // The scene's root turned back by the world's roll, so the island and the run show where the view had them
    // before the roll, and the storm's scenery held against it. Upright, the root is as the scene made it.
    // The root's turn back as one matrix (`turnFrame`): what takes the view the pilot sets into the world as drawn,
    // so the pilot judges the rider's head (first person hides it) where it is drawn until `turnView` turns the view.
    const turnFrame = BL.math.mat4.create(), UNIT = { x: 1, y: 1, z: 1 };
    const frameView = () => pilot.setViewFrame(turn !== 0 && !viewTurned ? turnFrame : null);
    const holdGame = () => {
      // The roll's turn back (round the course's axis) and then the tilt's (round the level axis across it), as one.
      const rs = Math.sin(-turn / 2), rc = Math.cos(turn / 2), ts = Math.sin(-tiltOf(turn) / 2), tc = Math.cos(tiltOf(turn) / 2);
      const ax = turnAxis.x * rs, az = turnAxis.z * rs, kx = -turnAxis.z * ts, kz = turnAxis.x * ts;
      const qx = tc * ax + kx * rc, qy = kz * ax - kx * az, qz = tc * az + kz * rc, qw = tc * rc - kx * ax - kz * az;
      if (turn === 0) { root.quaternion = null; root.position.x = root.position.y = root.position.z = 0; }
      else {
        const q = root.quaternion || (root.quaternion = worldTurn);
        q[0] = qx; q[1] = qy; q[2] = qz; q[3] = qw;
        view(0, 0, 0, turn, turnAbout, spun);
        root.position.x = spun.x; root.position.y = spun.y; root.position.z = spun.z;
        BL.math.mat4.fromTQS(turnFrame, root.position, q, UNIT);
      }
      frameView();
      const s = skyRoot.quaternion;
      s[0] = -qx; s[1] = -qy; s[2] = -qz; s[3] = qw;
      unview(0, 0, 0, turn, turnAbout, spun);
      skyRoot.position.x = spun.x; skyRoot.position.y = spun.y; skyRoot.position.z = spun.z;
      turnClouds();
    };
    // What a cloud's node keeps for turning over (`rest`): where its node sits from its own middle (half its depth
    // under its top) while upright, its heading, a rotation to write in place and how far the turn has moved it.
    const restOf = (node, depth) => ({ x: node.position.x, y: node.position.y + depth / 2, z: node.position.z, yaw: node.rotation.y,
      q: [0, 0, 0, 1], dx: 0, dy: 0, dz: 0 });
    cloud.rest = restOf(cloud, DEPTH);
    // Every cloud turned over by the world's roll where it is: by `turn` round the course's axis through its own
    // middle, against the root's turn back, so it keeps the world's way up while its place in the run stays. Half
    // a turn puts its underside where its top was. Nothing is made: each node's rotation is written in place.
    const turnCloud = (node, ax, az, w) => {
      const r = node.rest;
      if (!r) return;
      spin(r.x, r.y, r.z, turn, ORIGIN, spun);
      const mx = spun.x - r.x, my = spun.y - r.y, mz = spun.z - r.z;
      node.position.x += mx - r.dx; node.position.y += my - r.dy; node.position.z += mz - r.dz;
      r.dx = mx; r.dy = my; r.dz = mz;
      if (turn === 0) { node.quaternion = null; return; }
      // The roll after the cloud's own heading.
      const sy = Math.sin(r.yaw / 2), cy = Math.cos(r.yaw / 2), q = r.q;
      q[0] = ax * cy - az * sy; q[1] = w * sy; q[2] = az * cy + ax * sy; q[3] = w * cy;
      node.quaternion = q;
    };
    const turnClouds = () => {
      const half = Math.sin(turn / 2), ax = turnAxis.x * half, az = turnAxis.z * half, w = Math.cos(turn / 2);
      turnCloud(cloud, ax, az, w);
      for (const node of cloudNodes) turnCloud(node, ax, az, w);
    };
    // Where a point of the run shows in the turned world, for the overlay and the lights.
    const shown = (x, y, z, out) => turn === 0 ? (out.x = x, out.y = y, out.z = z, out) : view(x, y, z, turn, turnAbout, out);
    // The clouds, lit from under while the world is upside down, take the night fill then.
    const relight = (under) => {
      const dark = nightSky || under;
      cloud.geometry = BL.cloudHopperModels.cloudMesh(0, "normal", dark);
      for (const node of cloudNodes) BL.cloudHopperModels.relight(node, dark);
    };
    // The view goes back to the pilot's own.
    const restoreView = () => {
      if (!viewTurned) return;
      Object.assign(camera.position, trueEye); Object.assign(camera.target, trueTarget); camera.up = trueUp;
      viewTurned = false; frameView();
    };
    // The world upright, the rider back where the crew keeps it and seen, the sparkles put away.
    const resetTurn = () => {
      untilIsland(true); restoreView();
      if (warping >= 0 && actor) actor.root.visible = true;
      if (turn !== 0 && cloudNodes.length) relight(false);
      turn = turns = 0; turning = -1; lowering = climbing = rescued = gustWait = false; warping = puffing = flashed = -1; warpTo = null; safeUntil = 0;
      readyPortal = readyFlip = -1; readyTo = null;
      holdGame(); audio.turned(false);
      for (const spark of sparks) spark.visible = false;
      liftAt = -1; lifts = 0; for (const s of liftStreaks) s.visible = false;
    };
    // After the pilot has set the view: the world rolls by turning the view the other way round the same axis.
    const turnView = () => {
      if (turn === 0 || !active()) return;
      Object.assign(trueEye, camera.position); Object.assign(trueTarget, camera.target); trueUp = camera.up; viewTurned = true;
      view(trueEye.x, trueEye.y, trueEye.z, turn, turnAbout, camera.position);
      view(trueTarget.x, trueTarget.y, trueTarget.z, turn, turnAbout, camera.target);
      camera.up = view(trueUp?.x || 0, trueUp ? trueUp.y : 1, trueUp?.z || 0, turn, ORIGIN, turnedUp);
      frameView();
    };
    // The view the run itself works in, whether or not the roll has turned the camera yet this frame.
    const eye = () => viewTurned ? trueEye : camera.position;
    // The crosshair's ray in the run's own frame: the renderer casts it through the view it last drew, the rolled one.
    const crosshair = (out) => {
      const size = ctx.renderer.size;
      ctx.renderer.ray(size.width / 2, size.height / 2, camera, out);
      if (turn === 0) return out;
      unview(out.dx, out.dy, out.dz, turn, ORIGIN, spun); out.dx = spun.x; out.dy = spun.y; out.dz = spun.z;
      const from = eye(); out.ox = from.x; out.oy = from.y; out.oz = from.z;
      return out;
    };
    // The course's height at a place: the top of the landing nearest it in plan.
    const courseTop = (x, z) => {
      let top = -Infinity, near = Infinity;
      for (const c of course.landings) { const d = (c.x - x) ** 2 + (c.z - z) ** 2; if (d < near) { near = d; top = c.top; } }
      return top;
    };
    // The rider has reached where the world turns over, `level` the course's height there: it starts to fall as the
    // world starts to roll (`checkpoint`, where a rescued fall is put back, stands TURN_DROP under where it was, and
    // never nearer the sea than a climb's fall). Its speed over the course and the controls held are left as they
    // are, and the view stays the player's own to look round with.
    const beginTurn = (level) => {
      const p = actor.root.position;
      turning = 0; turnFrom = turn; lowering = true; climbing = rescued = gustWait = false; turnWall = raceNow();
      Object.assign(turnHeld, p); Object.assign(checkpoint, p);
      checkpoint.y = Math.min(p.y, Math.max(p.y - TURN_DROP, level + actor.baseY - TURN_DROP, ctx.seaY + actor.baseY + CLIMB_FALL + 10));
      if (turn === 0) Object.assign(turnPivot, p);
      if (hookHeld && hookAt !== HAND) letGo();
      hookDown = false;
      // Whatever the way in (a rider set down near it never passed the warm-up), everything the roll and the gust
      // show is readied now, FALL_SECONDS before the gust, not as it comes.
      if (readyFlip !== turns) { readyFlip = turns; warmRun(); gatherIsland(); }
      audio.turnOver(); audio.turned(turn === 0);
    };
    // The landing the wind lift aims at, from the rider's feet `feet` at (x, z), never the one it is over: the nearest
    // in plan of those not behind it down the course (none further from the finish than it, by more than its own
    // reach) that are within LIFT_REACH and will be solid from when the lift brings the rider down on them to a second
    // after; the nearest not behind it that shows at all if none is. Into `liftAim`: the cloud, where its middle will
    // be then, and the flight's time.
    const liftAim = { cloud: null, x: 0, z: 0, top: 0, t: 0, vy: 0 };
    // The climb's last frame: where the rider was and the throw's speed across then, so the next frame can tell how
    // much of its move was the rider's own steering (`ok` once there is a frame to compare with).
    const liftLast = { x: 0, z: 0, vx: 0, vz: 0, dt: 0, ok: false };
    const liftTarget = (x, z, feet) => {
      const g = BL.pilot.WALK.gravity, end = course.landings[course.landings.length - 1], out = Math.hypot(x - end.x, z - end.z);
      let best = null, near = Infinity, any = null, anyNear = Infinity;
      for (const c of course.landings) {
        if (!c.active) continue;
        const d = Math.hypot(c.x - x, c.z - z), behind = Math.hypot(c.x - end.x, c.z - end.z) > out + Math.max(c.rx, c.rz);
        // Never the cloud the rider is over (one that has hardly fallen from where it stood as the world turned): the
        // gust always carries it on to the next.
        if (d < Math.max(c.rx, c.rz) + 1) continue;
        // The fallback is the nearest not behind the rider, so the wind never throws it back up the course.
        if (!behind && d < anyNear) { anyNear = d; any = c; }
        if (d > LIFT_REACH || behind) continue;
        const apex = Math.max(feet + LIFT_UP, c.top + LIFT_OVER), t = Math.sqrt(2 * (apex - feet) / g) + Math.sqrt(2 * (apex - c.top) / g);
        if (!course.steadyAt(c, seconds + t) || !course.steadyAt(c, seconds + t + 1)) continue;
        if (d < near) { near = d; best = c; }
      }
      const c = best || any;
      if (!c) return null;
      // Peaking LIFT_OVER over its top, or higher where the cloud is too far to reach in that time at LIFT_SPEED
      // across (a rider let go well over it, or far from it), so the flight lasts long enough to get there.
      let apex = Math.max(feet + LIFT_UP, c.top + LIFT_OVER), vy = 0, t = 0, ax = c.x, az = c.z;
      for (let tries = 0; tries < 80; tries++, apex += 0.5) {
        vy = Math.sqrt(2 * g * (apex - feet)); t = vy / g + Math.sqrt(2 * (apex - c.top) / g);
        const off = course.offsetAt(c, seconds + t);
        ax = c.baseX + c.moveX * off; az = c.baseZ + c.moveZ * off;
        if (Math.hypot(ax - x, az - z) / t <= LIFT_SPEED) break;
      }
      liftAim.cloud = c; liftAim.x = ax; liftAim.z = az; liftAim.top = c.top; liftAim.t = t; liftAim.vy = vy;
      return liftAim;
    };
    // The wind lift: a gust from under the rider, up at the speed that peaks LIFT_OVER over the target's top and across
    // at a steady speed to where its middle will be as it lands, shown as the gusts' own streaks rushing up past it and
    // heard as a short gust's whoosh (nothing of the sky feather's). It fires once as the roll lets the rider go, and
    // once more only for the one fall it is put back from (`startClimb`). The controls are left as they are; Space is
    // the rider's own (a jump, an air jump, or its own pack's thrust). `lifts` counts them, for the tests.
    let liftAt = -1, lifts = 0;
    const windLift = () => {
      const p = actor.root.position, leap = actor.leap, aim = liftTarget(p.x, p.z, p.y - actor.baseY);
      lifts++;
      liftAt = displayTime; audio.liftGust();
      liftLast.ok = false;
      if (!aim) { liftAim.cloud = null; return; }
      // Thrown, as the wind carries it: no drag on its speed across, which is held on the landing each frame till it
      // lands (see the run's step), which ends the throw.
      actor.hopV = aim.vy; leap.thrown = true;
      leap.vx = (aim.x - p.x) / aim.t; leap.vz = (aim.z - p.z) / aim.t;
    };
    // The rider let go under the clouds and lifted: as the roll lowered it; or, fallen from the lift (`again`), from
    // under where the roll began, at rest.
    const startClimb = (again) => {
      const p = actor.root.position, leap = actor.leap;
      if (again) { Object.assign(p, checkpoint); leap.vx = leap.vz = 0; actor.hop = 1; }
      else {
        // A rider that has hardly dropped is still inside the cloud it stood on, which holds again now the fall is
        // over: the gust lifts it from that cloud's top, so landing on it never takes the throw away.
        const feet = p.y - actor.baseY, top = course.supportAt(p.x, p.z, feet, 3);
        if (Number.isFinite(top) && top > feet) p.y = top + actor.baseY + 0.05;
        actor.hop = Math.max(actor.hop, 0.05);
      }
      actor.hopV = 0; actor.jumps = 1; leap.land = 0;
      climbing = true; unrecoverableAt = -1; safeUntil = seconds + WARP_SAFE;
      windLift();
    };
    // Where a roll stands `t` seconds in, into `out`: how far the world has turned and the point its axis goes
    // through; whether it is over (upside down round where it began after the first, upright after the second).
    const rollAt = (t, out) => {
      const length = stillMotion ? TURN_HOLD : TURN_SECONDS, over = t >= length;
      const u = over || stillMotion ? 0 : t / length, k = u * u * (3 - 2 * u), slide = turnFrom > 0 && !over ? k : 0;
      out.turn = over ? (turnFrom === 0 ? Math.PI : 0) : turnFrom + Math.PI * k;
      out.x = turnPivot.x + (turnHeld.x - turnPivot.x) * slide; out.y = turnPivot.y + (turnHeld.y - turnPivot.y) * slide;
      out.z = turnPivot.z + (turnHeld.z - turnPivot.z) * slide;
      return over;
    };
    // Each frame of a roll, after the crew moved: the world turns on, and FALL_SECONDS in, the rider having fallen
    // meanwhile by itself (nothing of it held or moved by the run), the gust catches it. Whether the rider is still
    // falling, so the run's other work on it (the wind's and a tornado's push, pickups, portals) waits for the gust,
    // as it waited through the old lowering. Under reduced motion the world is over at once. The gust comes FALL_SECONDS
    // in by the run's clock or by the race's own, whichever is first, so a slow frame as the world starts to turn (the
    // run's steps are capped) never holds the rider falling longer than that.
    const turnStep = () => {
      turning += stepTime;
      const over = rollAt(turning, rolled), falling = lowering;
      turn = rolled.turn; turnAbout.x = rolled.x; turnAbout.y = rolled.y; turnAbout.z = rolled.z;
      // FALL_SECONDS in (by the run's clock or the race's, whichever is first): a rider in the air or moving up or
      // down at all is lifted at once; one standing on a cloud is watched until GUST_WAIT, lifted the moment it leaves
      // the cloud, and if it never does the gust is called off for that turn. Never more than one gust a turn.
      const since = Math.max(turning, (raceNow() - turnWall) / 1000), aloft = actor.hop > 1e-3 || Math.abs(actor.hopV) > 1e-6;
      if (lowering && since >= FALL_SECONDS - 1e-9) { lowering = false; gustWait = true; }
      if (gustWait && aloft) {
        gustWait = false; startClimb(false);
        hud.toast("The world turned over · the wind lifts you · steer onto a cloud");
      } else if (gustWait && since >= GUST_WAIT) gustWait = false;
      if (falling) seconds = (raceNow() - startedAt) / 1000, overlay.update(seconds);
      holdGame();
      if (!over || gustWait) return falling;
      turning = -1; turns++;
      if (turnFrom === 0) relight(true);
      else relight(false);
      return falling;
    };
    // A portal touched: it flashes and, if a landing stands safe to come out on, the rider goes in with its speed
    // and its controls as they are.
    const beginWarp = (portal, fresh = true) => {
      if (warping >= 0) return;
      const to = course.warpTo(portal);
      readyPortal = -1; readyTo = null;
      // It flashes as it is touched, once a touch (it is asked again each frame it is stood on with nowhere to throw).
      if (fresh) { flashed = portal.index; flashAt = displayTime; }
      if (!to) return;
      warping = 0; warpTo = to;
      Object.assign(warpFrom, actor.root.position);
      // A throw further than the usual takes that much longer, so the view never goes faster than a usual one's.
      warpTakes = WARP_SECONDS * Math.max(1, Math.hypot(to.x - warpFrom.x, to.z - warpFrom.z) / WARP_REACH);
      warpSpeed.x = actor.leap.vx; warpSpeed.z = actor.leap.vz;
      // A warp out of the flip's lift ends the lift: the warp sets the rider down on its own landing, and the lift's
      // steering must never read the warp's jump as the rider's own move.
      if (climbing) { climbing = false; actor.leap.thrown = false; }
      liftLast.ok = false;
      if (hookHeld && hookAt !== HAND) letGo();
      hookDown = false; actor.root.visible = false;
      audio.warp();
    };
    // Hands the renderer every mesh a warp or a flip will show, so none is built or uploaded as it starts: true once
    // it has taken them all (it takes none until its programs are ready). A renderer with nothing to ready has none.
    const warmEach = (geometry) => { if (geometry && ctx.renderer.prepareGeometry && !ctx.renderer.prepareGeometry(geometry)) warmOk = false; };
    const warmRun = () => {
      warmOk = true;
      warmEach(sparks[0].geometry); warmEach(liftStreak); warmEach(BL.hubModels.jetpack()); warmEach(BL.hubModels.jetFlame());
      warmEach(BL.cloudHopperModels.cloudMesh(0, "normal", false)); warmEach(BL.cloudHopperModels.cloudMesh(0, "normal", true));
      for (const node of cloudNodes) BL.cloudHopperModels.alternates(node, warmEach);
      for (const surface of underNodes) if (surface) warmEach(surface.geometry);
      return warmOk;
    };
    // Each frame of a run: readies what the rider is about to set off (see WARM_SECONDS).
    const readyAhead = () => {
      const p = actor.root.position, feet = p.y - actor.baseY, dt = stepTime > 0 ? stepTime : 1 / 60, R = BL.cloudHopperCourse.PORTAL.r;
      const vx = (p.x - beforeStep.x) / dt, vy = (p.y - beforeStep.y) / dt, vz = (p.z - beforeStep.z) / dt;
      let near = null;
      for (let k = 0; k < course.portals.length; k++) {
        const q = course.portals[k], rx = q.x - p.x, ry = q.top - feet, rz = q.z - p.z, d = Math.hypot(rx, ry, rz) || 1;
        const closing = ((vx - (q.x - q.previousX) / dt) * rx + vy * ry + (vz - (q.z - q.previousZ) / dt) * rz) / d;
        if (d - R <= Math.max(closing, 0) * WARM_SECONDS + 1) near = q;
      }
      if (!near) { readyPortal = -1; readyTo = null; }
      else if (readyPortal !== near.index) {
        readyPortal = near.index; readyTo = course.warpTo(near);
        warmEach(sparks[0].geometry);
      }
      const left = course.toFlip(p.x, p.z, turns);
      if (readyFlip !== turns && left <= Math.max((course.toFlip(beforeStep.x, beforeStep.z, turns) - left) / dt, WARM_PACE) * WARM_SECONDS) {
        readyFlip = turns; warmRun(); gatherIsland();
      }
    };
    // The trail and the puff: a handful of violet sparkles, each with its own fixed scatter, written in place.
    const scatter = new Float32Array(SPARKS * 3);
    { const rand = BL.math.mulberry32(7311); for (let i = 0; i < scatter.length; i++) scatter[i] = rand() * 2 - 1; }
    // The trail: the Ooga's body is a cluster of sparkles where it is, the rest strung out behind it for WARP_TRAIL
    // metres (no further back than where it went in), smaller and looser toward the tail. The view follows the unseen
    // Ooga, so the whole trail shows ahead of it.
    // A sparkle's square turned square to the eye.
    const faceEye = (n) => {
      const e = eye(), dx = e.x - n.position.x, dy = e.y - n.position.y, dz = e.z - n.position.z;
      n.rotation.y = Math.atan2(dx, dz); n.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz));
    };
    const trail = () => {
      const p = actor.root.position, mid = (actor.visualHeight ?? actor.bodyHeight) * 0.4;
      const gone = Math.hypot(p.x - warpFrom.x, p.y - warpFrom.y, p.z - warpFrom.z), span = Math.hypot(warpAt.x - warpFrom.x, warpAt.y - warpFrom.y, warpAt.z - warpFrom.z) || 1;
      for (let i = 0; i < SPARKS; i++) {
        const spark = sparks[i], tail = i / SPARKS, back = Math.min(gone, WARP_TRAIL * tail) / span, loose = 0.35 + 0.45 * tail;
        spark.visible = true;
        spark.position.x = p.x - (warpAt.x - warpFrom.x) * back + scatter[i * 3] * loose;
        spark.position.y = p.y + mid - (warpAt.y - warpFrom.y) * back + scatter[i * 3 + 1] * loose;
        spark.position.z = p.z - (warpAt.z - warpFrom.z) * back + scatter[i * 3 + 2] * loose;
        spark.scale.x = spark.scale.y = spark.scale.z = 1.3 - 0.9 * tail; faceEye(spark);
      }
    };
    const puff = (dt) => {
      puffing += dt;
      const t = puffing / PUFF_SECONDS, out = 0.3 + 1.9 * t, size = Math.max(0, 0.5 * (1 - t)), mid = (actor.visualHeight ?? actor.bodyHeight) * 0.4;
      for (let i = 0; i < SPARKS; i++) {
        const spark = sparks[i];
        spark.visible = t < 1;
        spark.position.x = warpAt.x + scatter[i * 3] * out; spark.position.y = warpAt.y + mid + scatter[i * 3 + 1] * out * 0.6; spark.position.z = warpAt.z + scatter[i * 3 + 2] * out;
        spark.scale.x = spark.scale.y = spark.scale.z = size * 2.4; faceEye(spark);
      }
      if (t >= 1) puffing = -1;
    };
    // Each frame of a warp, after the crew moved (its moves are overwritten): the Ooga, unseen, eases along a straight
    // line to where it comes out, the pilot's view following it as ever, so the view glides and never cuts.
    const warpStep = () => {
      // (A frame that came late moves the view no further than a thirtieth of a second's worth: at this speed a long
      // frame's whole step would show as a jump, so the streak takes that much longer instead.)
      warping += Math.min(stepTime, WARP_STEP);
      const u = Math.min(1, warping / warpTakes), k = u * u * (3 - 2 * u), p = actor.root.position, to = warpTo;
      // Out a little inside the landing's near side, the way the rider was going (or down the course), over where it
      // stands now, since it swings.
      const speed = Math.hypot(warpSpeed.x, warpSpeed.z), span = Math.hypot(to.x - warpFrom.x, to.z - warpFrom.z) || 1;
      const dx = speed > 1 ? warpSpeed.x / speed : (to.x - warpFrom.x) / span, dz = speed > 1 ? warpSpeed.z / speed : (to.z - warpFrom.z) / span;
      // How far the landing reaches that way from its middle, turned as it is.
      const lx = (dx * to.cosYaw - dz * to.sinYaw) * to.rz, lz = (dx * to.sinYaw + dz * to.cosYaw) * to.rx;
      const reach = Math.max(0, to.rx * to.rz / (Math.hypot(lx, lz) || 1) - WARP_EDGE);
      warpAt.x = to.x - dx * reach; warpAt.y = to.top + actor.baseY + WARP_OVER; warpAt.z = to.z - dz * reach;
      p.x = warpFrom.x + (warpAt.x - warpFrom.x) * k; p.y = warpFrom.y + (warpAt.y - warpFrom.y) * k; p.z = warpFrom.z + (warpAt.z - warpFrom.z) * k;
      actor.hop = 1; actor.hopV = 0; actor.leap.vx = actor.leap.vz = 0; actor.root.visible = false;
      seconds = (raceNow() - startedAt) / 1000; overlay.update(seconds);
      trail();
      if (u < 1) return;
      // Out, just over the landing, with the speed it went in with, held to what carries it across the landing.
      const most = 2 * reach / WARP_SETTLE, keep = speed > most ? most / speed : 1;
      Object.assign(p, warpAt);
      actor.leap.vx = warpSpeed.x * keep; actor.leap.vz = warpSpeed.z * keep; actor.leap.land = 0;
      actor.hop = WARP_OVER; actor.hopV = 0; actor.jumps = 1; actor.root.visible = true;
      warping = -1; warpTo = null; puffing = 0; safeUntil = seconds + WARP_SAFE;
      // The trail goes the frame the rider comes out; the puff takes over from the next.
      for (const spark of sparks) spark.visible = false;
      launchContacts.fill(0); unrecoverableAt = -1;
    };
    const from = { x: 0, y: 0, z: 0 }, carry = { x: 0, y: 0, z: 0 };
    const liftGoal = { x: 0, y: 0, z: 0 }, ghostStart = { x: 0, y: 0, z: 0 };
    const targetScreen = { x: 0, y: 0, depth: 0 }, goalShown = { x: 0, y: 0, z: 0 };
    let rideView = "shoulder", keepCarry = false, intoCombat = false;
    // The run's own start in combat, which the hub's `combatOnly` lets through while the ride holds the controls; a hook
    // picked up (`force`) brings combat too, since the mouse throws it only there.
    const startCombat = (force = false) => {
      if (!force && keepCarry || actor.weapon.aiming) return;
      intoCombat = true;
      try { pilot.modeAction("mode-toggle"); } finally { intoCombat = false; }
    };
    let phase = "idle", actor = null, saved = null, course = null, age = 0, startedAt = 0, seconds = 0, displayTime = 0;
    let session = null, latest = null, run = 0, courseSeed = 0, courseDrift = 0;
    let unrecoverableAt = -1;
    let runnerName = "", dockMusicOn = false, scoreTicket = null, unwatchScores = null;
    // The power-ups this attempt: when X-ray ends (race seconds, -1 off) and whether its end was cued, a feather held,
    // and when the feather's gust began (-1 none).
    let xrayUntil = -1, xrayWarned = false, feather = false, gustAt = -1;
    // The grappling hook: whether one is held, where it is (`HAND`, `OUT`, `BIT`, `REEL`), whether its button is down,
    // the cloud it flies to or bites (null on a miss), its bite in that cloud's frame (across, and down from its top),
    // its head and where a miss stops, and how long it has pulled.
    let hookHeld = false, hookAt = HAND, hookDown = false, hookCloud = null, hookPull = 0;
    const hookTip = { x: 0, y: 0, z: 0 }, hookEnd = { x: 0, y: 0, z: 0 }, hookBite = { x: 0, y: 0, z: 0 }, hookChest = { x: 0, y: 0, z: 0 };
    const aimRay = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 }, aimHit = { x: 0, y: 0, z: 0, t: 0, cloud: null };
    // Rendering and player physics pause in a hidden tab. Keep the race's
    // wall clock on that same timeline while the soundtrack plays on.
    let helpHeld = false, hiddenAt = document.hidden ? performance.now() : -1, hiddenTime = 0;
    const raceNow = () => (hiddenAt < 0 ? performance.now() : hiddenAt) - hiddenTime;
    const onVisibility = () => {
      if (document.hidden || helpHeld) {
        if (hiddenAt < 0) hiddenAt = performance.now();
      } else if (hiddenAt >= 0) {
        hiddenTime += performance.now() - hiddenAt;
        hiddenAt = -1;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    const fallOrigin = { x: 0, y: 0, z: 0 }, fallVelocity = { x: 0, y: 0, z: 0 };
    const fallEye = { x: 0, y: 0, z: 0 }, fallTarget = { x: 0, y: 0, z: 0 }, beforeStep = { x: 0, y: 0, z: 0 };
    const launchContacts = new Uint8Array(BL.cloudHopperCourse.MAX_CLOUDS);
    const fallRight = { x: 1, y: 0, z: 0 }, fallUp = { x: 0, y: 1, z: 0 };
    let fallSavedUp = null, fallOrthoHeight = 0, fallVisible = true;
    const fallViewShift = BL.math.mat4.create();
    let fallTime = 0, fallDuration = 0, stepTime = 0, falling = false, liftViewMix = 0;
    const endFall = () => {
      if (!falling) return;
      actor.root.visible = fallVisible;
      // The fixed camera did not travel with the actor. Rebase the pilot's
      // retained anchors before the ordinary replay/exit relocation.
      Object.assign(camera.position, fallEye); Object.assign(camera.target, fallTarget);
      camera.up = fallSavedUp; camera.orthoHeight = fallOrthoHeight;
      BL.math.mat4.identity(fallViewShift);
      fallViewShift[12] = actor.root.position.x - fallOrigin.x;
      fallViewShift[13] = actor.root.position.y - fallOrigin.y;
      fallViewShift[14] = actor.root.position.z - fallOrigin.z;
      pilot.transformView(fallViewShift, 0);
      falling = false;
    };
    const fallView = () => {
      if (swept >= 0) {
        // Swept up: the view (`sweepStep` moves it) turns up after the Ooga, up the core and out of the top.
        const k = Math.min(1, stepTime * 20);
        sweptLook.x += (sweptAim.x - sweptLook.x) * k; sweptLook.y += (sweptAim.y - sweptLook.y) * k; sweptLook.z += (sweptAim.z - sweptLook.z) * k;
        Object.assign(camera.position, sweptEye); Object.assign(camera.target, sweptLook);
        return true;
      }
      if (!falling) return false;
      const p = actor.root.position;
      Object.assign(camera.position, fallEye);
      let dx = p.x - fallEye.x, dy = p.y - actor.baseY + (actor.visualHeight ?? actor.bodyHeight) * 0.5 - fallEye.y, dz = p.z - fallEye.z;
      let length = Math.hypot(dx, dy, dz);
      if (length < 1e-7) {
        dx = fallTarget.x - fallEye.x; dy = fallTarget.y - fallEye.y; dz = fallTarget.z - fallEye.z;
        length = Math.hypot(dx, dy, dz);
        if (length < 1e-7) { dx = -nx; dy = -1; dz = -nz; length = Math.SQRT2; }
      }
      const x = dx / length, y = dy / length, z = dz / length;
      // Retain screen-right through a vertical fall instead of flipping at
      // the lookAt pole. Tilt above the torso to put it at 75% screen height.
      const dot = fallRight.x * x + fallRight.y * y + fallRight.z * z;
      let rx = fallRight.x - dot * x, ry = fallRight.y - dot * y, rz = fallRight.z - dot * z;
      let r = Math.hypot(rx, ry, rz);
      if (r < 1e-7) { rx = -z; ry = 0; rz = x; r = Math.hypot(rx, rz); }
      if (r < 1e-7) { rx = nz; rz = -nx; r = 1; }
      rx /= r; ry /= r; rz /= r;
      const ux = ry * z - rz * y, uy = rz * x - rx * z, uz = rx * y - ry * x;
      const tangent = Math.tan(camera.fov * 0.5), q = 0.5 * tangent;
      const ortho = fallOrthoHeight > 0 ? Math.max(0, Math.min(1, camera.orthoMix || 0)) : 0;
      // An unusually wide orthographic view may need a tighter scale to frame
      // a nearby torso below centre without moving the held camera position.
      if (ortho > 0) camera.orthoHeight = Math.min(fallOrthoHeight, 3 * length / ortho);
      const perspective = 1 - ortho, offset = ortho * (camera.orthoHeight || 0) / (2 * tangent);
      const a = 1 + q * q * perspective * perspective;
      const depth = (-q * q * perspective * offset + Math.sqrt(Math.max(0, length * length * a - q * q * offset * offset))) / a;
      const c = depth / length, s = q * (perspective * depth + offset) / length;
      camera.target.x = fallEye.x + (x * c + ux * s) * length;
      camera.target.y = fallEye.y + (y * c + uy * s) * length;
      camera.target.z = fallEye.z + (z * c + uz * s) * length;
      fallUp.x = ux * c - x * s; fallUp.y = uy * c - y * s; fallUp.z = uz * c - z * s;
      camera.up = fallUp;
      pilot.syncHeadVisibility(actor);
      return true;
    };
    const cloudNodes = [], boostNodes = [], underNodes = [], bounceNodes = [], pickupNodes = [];
    const cloudFading = new Uint8Array(BL.cloudHopperCourse.MAX_CLOUDS), cloudWarning = new Uint8Array(BL.cloudHopperCourse.MAX_CLOUDS);
    const action = { kind: "cloud-hopper" };
    const active = () => phase !== "idle", playing = () => active() && phase !== "intro";
    const held = () => phase === "intro" || phase === "lifting" || phase === "briefing" || phase === "won" || phase === "dq";
    const overlay = BL.cloudHopperHud.create({ onStart: () => beginRun(), onReplay: () => beginRun(), onExit: () => exit(),
      onGuideDone: () => finishGuide(), onSelect: (id) => selectLevel(id), onNext: () => nextLevel(), onHook: (down) => hookAction(down),
      onGhost: (key) => toggleGhost(key),
      letterSign: hud.letterSign });
    const ghost = BL.cloudHopperGhost.create({ root: gameRoot, renderer: ctx.renderer });
    let ghostRecording = null;
    const replays = BL.cloudHopperReplays?.create({ onBoard: board => overlay.setHighscores(board),
      onState: state => overlay.setReplayState?.(state),
      onHide: () => { ghostRecording = null; ghost.hide(); },
      // A recording loaded early waits for the start cloud; the results card shows none.
      onPlay: recording => { ghostRecording = recording; if (phase === "ready" || phase === "running") stageGhost(); } });
    // The ghost is chosen before a run (G or its button), never during one, and the choice carries to the next run.
    // From a key (`say`), a toast says what it did, since the cards cover the ghost's button.
    const toggleGhost = (say = false) => {
      if (!replays || !active()) return false;
      if (phase === "running") { if (say) hud.toast("Turn the ghost on or off before the run starts"); return true; }
      const was = replays.wanted;
      replays.toggle();
      // Unchanged means no ghost to race: a level with no time yet, or a record whose run left no replay.
      const record = Object.keys(BL.highscores?.get(level.board)?.highscores || {}).length > 0;
      if (say) hud.toast(replays.wanted !== was ? replays.wanted ? "Record ghost on" : "Record ghost off"
        : record ? "This record has no saved replay to race" : "No record ghost for this level yet");
      return true;
    };
    const audio = BL.cloudHopperAudio.create();
    const scenery = BL.cloudHopperSky.create({ root: skyRoot, renderer: ctx.renderer, seaY: ctx.seaY, onStrike: (distance) => audio.thunder(distance) });
    // Thunderhead's tornadoes, one a spot and any of them up at once, each writing its own whirl; `tornado` is the one
    // that matters now (the one that has the Ooga, else the nearest down, else the nearest brewing), whose whirl the
    // course takes. And whether one has the Ooga (and the height it took it at).
    const tornadoes = BL.cloudHopperTornado.SPOTS.map((spot, which) => BL.cloudHopperTornado.create({ root: routeRoot, renderer: ctx.renderer, which, place: placeBatch,
      onDrop: (x, y, z) => { if (actor) audio.tornadoForm(Math.hypot(x - actor.root.position.x, y - actor.root.position.y, z - actor.root.position.z)); },
      onStrike: (distance) => audio.thunder(distance) }));
    const whirls = tornadoes.map(() => ({ x: 0, z: 0, strength: 0, reach: 1, core: 1, speed: 0, draw: 0, rise: 0 }));
    // Aurora Heights' gusts of wind.
    const gust = BL.cloudHopperGust.create({ root: routeRoot, renderer: ctx.renderer, place: placeBatch });
    let slideX = 0, slideZ = 0;
    let tornado = tornadoes[0];
    // How long the Ooga has been wholly inside a tornado's funnel on end (s).
    let whirled = false, engulfed = 0;
    // Swept up inside one: how long since (-1 not), the angle round its axis, the height it was taken at, the side of
    // it the view drew back to and how far the view tilts up behind the DQ card, and the view: where it watches from,
    // what it eases toward looking at and what it looks at (with what the pilot had, given back after), and its axis
    // at the view's height; and its axis where the outline test samples it.
    let swept = -1, sweptAngle = 0, sweptFrom = 0, sweptR = 1, sweptSide = 0, sweptTilt = 0;
    const sweptEye = { x: 0, y: 0, z: 0 }, sweptAim = { x: 0, y: 0, z: 0 }, sweptLook = { x: 0, y: 0, z: 0 };
    const sweptAxis = { x: 0, z: 0 }, insideAxis = { x: 0, z: 0 };
    const sweptCamPos = { x: 0, y: 0, z: 0 }, sweptCamTarget = { x: 0, y: 0, z: 0 }, sweptOrigin = { x: 0, y: 0, z: 0 };
    const whirlAxis = { x: 0, z: 0 };
    // The hook's rope and head, and the feather's gust of leaves: built once, shown when used.
    const rope = createNode({ geometry: BL.cloudHopperModels.rope(), visible: false, sightHidden: true });
    const hookNode = createNode({ geometry: BL.cloudHopperModels.hookHead(), visible: false, sightHidden: true }), leaves = [];
    addChild(routeRoot, rope, hookNode);
    for (let i = 0; i < 12; i++) {
      const leaf = createNode({ geometry: BL.cloudHopperModels.leaf(), visible: false, sightHidden: true });
      leaves.push(leaf); addChild(routeRoot, leaf);
    }
    // The wind lift's gust: streaks of wind like a gust's (cloud-hopper-gust.js's own look), built once, rushing up and
    // on past the rider for LIFT_SHOW seconds as it is lifted.
    const liftStreak = BL.models?.box ? BL.models.noShadow(BL.models.box({ w: 1, h: 0.045, d: 0.045, color: "#dff4ff", emissive: 0.75 })) : null, liftStreaks = [];
    for (let i = 0; i < 18; i++) {
      const s = createNode({ geometry: liftStreak, visible: false, sightHidden: true });
      liftStreaks.push(s); addChild(routeRoot, s);
    }
    // A warp's sparkles: built once, shown while one streaks and puffs.
    const sparks = [];
    for (let i = 0; i < SPARKS; i++) {
      const spark = createNode({ geometry: BL.cloudHopperModels.sparkle(), visible: false, sightHidden: true });
      sparks.push(spark); addChild(routeRoot, spark);
    }
    const nearIndex = new Int16Array(8), nearDistance = new Float32Array(8), drawnX = new Float32Array(8), drawnY = new Float32Array(8);
    const screen = { x: 0, y: 0, depth: 0 }, edge = { x: 0, y: 0, depth: 0 };
    const dockMusicLevel = () => {
      const cave = pilot.player;
      if (!cave || cave !== crew.player) return 0;
      const p = cave.root.position, feet = p.y - cave.baseY, radius = cave.bodyRadius || 0.3;
      const along = (p.x - dock.position.x) * ux + (p.z - dock.position.z) * uz;
      const across = Math.abs((p.x - dock.position.x) * -uz + (p.z - dock.position.z) * ux);
      const clamp = BL.math.clamp;
      let level = 0;
      // Fade along the shoreward half of the deck and at its sides. Height
      // checks keep the score off below the dock while allowing normal jumps.
      if (along >= 0 && along <= DOCK_LENGTH + radius && feet >= dock.position.y - 0.4 && feet <= dock.position.y + 3) {
        level = clamp(along / 2, 0, 1) * clamp((1 + radius - across) / 0.6, 0, 1);
      }
      const cloud = platform.position;
      if (feet >= cloud.y - 0.4 && feet <= cloud.y + 3) {
        level = Math.max(level, clamp((RADIUS + radius - Math.hypot(p.x - cloud.x, p.z - cloud.z)) / 0.8, 0, 1));
      }
      return level * DOCK_MUSIC_LEVEL;
    };
    const updateDockMusic = () => {
      const level = dockMusicLevel();
      if (level > 0) {
        if (!dockMusicOn) {
          // The dock plays the score of the level played last.
          audio.song(Math.max(1, game.state.cloudHopper.last) - 1);
          audio.stage("dock"); audio.level(level, 0.6); audio.unlock(); dockMusicOn = true;
        } else audio.level(level);
        audio.tick();
      } else if (dockMusicOn) {
        // The spatial fade reaches zero at the edge; leave no background
        // scheduler running after the visitor has left this part of the hub.
        audio.stop(); dockMusicOn = false;
      }
    };
    const onJump = (cave) => {
      if (cave === actor && (phase === "ready" || phase === "running")) audio.jump();
    };
    const stageGhost = () => {
      const p = platform.position, edge = RADIUS - 0.6;
      ghostStart.x = p.x - nx * edge; ghostStart.y = p.y; ghostStart.z = p.z - nz * edge;
      // The sole playback source is the opted-in shared winner, never this browser's personal best.
      ghost.play(ghostRecording, phase === "running" ? null : ghostStart, heading);
      if (phase === "running") ghost.update(seconds);
    };
    // X-ray's goggles on the Ooga's face while they last, the face anchor shown as it was before once they come off.
    let goggles = null, gogglesOn = null, faceShown = false;
    const wearGoggles = (on) => {
      if (on === !!goggles) return;
      if (on) { gogglesOn = actor.parts.face; faceShown = gogglesOn.visible; goggles = BL.cloudHopperModels.wornGoggles(actor); addChild(gogglesOn, goggles); gogglesOn.visible = true; }
      else { removeChild(gogglesOn, goggles); gogglesOn.visible = faceShown; goggles = gogglesOn = null; }
    };
    const clearRoute = (keepMusic = false) => {
      ghost.hide(); finishLightsOut();
      if (!keepMusic) { audio.stop(); dockMusicOn = false; }
      cloudFading.fill(0); cloudWarning.fill(0);
      // Cloud meshes belong to the shared island kit and stay cached after a run.
      for (const node of cloudNodes) removeChild(node.parent, node);
      for (const node of boostNodes) if (node) removeChild(node.parent, node);
      for (const node of underNodes) if (node) removeChild(node.parent, node);
      for (const node of bounceNodes) if (node) removeChild(node.parent, node);
      for (const node of pickupNodes) removeChild(node.parent, node);
      resetTurn();
      cloudNodes.length = boostNodes.length = underNodes.length = bounceNodes.length = pickupNodes.length = 0;
      launchContacts.fill(0); unrecoverableAt = -1;
      scenery.clear(); for (const t of tornadoes) t.clear(); whirled = false; audio.tornado(0);
      gust.clear(); slideX = slideZ = 0; overlay.setGust("calm", false); audio.gust(0); cloud.geometry = BL.cloudHopperModels.cloudMesh(0);
      xrayUntil = gustAt = -1; xrayWarned = feather = hookHeld = hookDown = false; hookAt = HAND; hookCloud = null;
      wearGoggles(false);
      rope.visible = hookNode.visible = false;
      for (const leaf of leaves) leaf.visible = false;
      overlay.setPowers(-1, false, -1);
      course = null; routeRoot.visible = false;
    };
    const moveRider = () => {
      const p = platform.position;
      carry.x = p.x - nx * 1.25; carry.y = p.y; carry.z = p.z - nz * 1.25;
      ctx.move(carry, heading);
    };
    // Control back at the top: the view framing the island eases into the one the player keeps (first person or the
    // shoulder, its own boom and height) instead of jumping there.
    // `holdView` takes the view as shown before control comes back (which already solves the player's own), and
    // `settleView` eases from it.
    const settlePose = {};
    const holdView = () => { pilot.cameraHandoff.capture(settlePose); };
    const settleView = () => { pilot.cameraHandoff.begin(settlePose, false, SETTLE_SECONDS); };
    const turnLiftView = (mix) => {
      if (ctx.arcade && phase === "lifting") {
        // Show the rider and cloud even when play uses first person. The retained play view returns at the top.
        pilot.framePoint(liftGoal, 0.4, 1, START_VIEW);
        return;
      }
      const blend = mix === 1 ? 1 : (mix - liftViewMix) / Math.max(1e-9, 1 - liftViewMix);
      const closeView = pilot.view === "first-person" || pilot.view === "shoulder";
      // Keep the selected view across rides and replays. Only orbit needs
      // the raised overview to see the island beyond the foreground cloud.
      if (closeView) pilot.releaseFrame(true);
      pilot.framePoint(liftGoal, overlay.frameY, blend, closeView ? null : START_VIEW);
      liftViewMix = mix;
    };
    const setPhase = (next) => {
      phase = next; age = 0;
      hud.setPanelsHidden(next === "lifting" || next === "briefing" || next === "ready" || next === "running");
      cabinet.visible = !ctx.arcade && (next === "idle" || next === "intro");
      pilot.setActive(!held());
      overlay.show(next, seconds, session && played().scores, latest);
      audio.stage(next === "won" && latest?.run === played().scores[0]?.run ? "best" : next);
      audio.level(next === "intro" || next === "lifting" ? DOCK_MUSIC_LEVEL : 1, 0.8);
      if (next === "intro") audio.unlock();
      // The run is played in combat; control back at the top takes mouse-look again (natively inside a gesture).
      if (next === "ready") pilot.focusAim(typeof navigator !== "undefined" && !!navigator.userActivation?.isActive);
    };
    // Whether this run carries each: bounce clouds by its course's own clouds, tornadoes by its level's sky, and gusts,
    // portal clouds and a power-up by its level's count.
    const carries = (kind) => kind === "bounce" ? course.clouds.some(c => c.kind === "bounce")
      : kind === "tornado" ? !!level.sky?.tornado : kind === "gust" ? level.layout.gusts > 0
        : kind === "portal" ? level.layout.portals > 0 : level.layout[kind] > 0;
    // What this run carries that this browser session has not been shown yet.
    const newItems = () => INTRODUCED.filter((kind) => carries(kind) && !seenItems().has(kind));
    const finishGuide = () => {
      if (phase !== "briefing") return;
      holdView();
      guideSeen = true;
      for (const kind of INTRODUCED) if (carries(kind)) seenItems().add(kind);
      try { sessionStorage.setItem(GUIDE_KEY, "1"); sessionStorage.setItem(ITEMS_KEY, [...seenItems()].join(",")); }
      catch (_) { /* Keep completion for this page session. */ }
      // A key held while reading must not move the rider off the start cloud.
      pilot.controls.reset();
      setPhase("ready");
      // Close views regain their active camera solver after the held tips.
      if (pilot.view === "first-person" || pilot.view === "shoulder") turnLiftView(1);
      settleView();
      stageGhost();
    };
    const prepareEquipment = cave => {
      if (!saved) saved = { jetOwned: cave.jetpackOwned, jetWorn: !!cave.jet, fuel: cave.jetFuel, recovering: cave.jetRecovering,
        primary: cave.weapon.primaryOwned, secondary: cave.weapon.secondaryOwned, slot: cave.weapon.equipped ? 2 : cave.weapon.primaryEquipped ? 1 : 0,
        aiming: cave.weapon.aiming };
      cave.weapon.primaryOwned = cave.weapon.secondaryOwned = false; crew.selectWeapon(0, cave);
      crew.setJetpackOwnership(cave, false); cave.jetFuel = 0; cave.jetRecovering = false;
      crew.clearProjectiles();
    };
    const restoreEquipment = () => {
      if (!saved || !actor) return;
      crew.removeJetpack(actor);
      crew.setJetpackOwnership(actor, saved.jetOwned, actor.jetpackGeometry, actor.jetpackFlameGeometry);
      actor.jetFuel = saved.fuel; actor.jetRecovering = saved.recovering;
      if (saved.jetWorn) crew.wearJetpack(actor, BL.hubModels.jetpack(), BL.hubModels.jetFlame());
      actor.weapon.primaryOwned = saved.primary; actor.weapon.secondaryOwned = saved.secondary;
      crew.selectWeapon(saved.slot, actor);
      // An Ooga that came in carrying goes back to carrying.
      if (!saved.aiming && actor.weapon.aiming && pilot.player === actor) pilot.modeAction("mode-toggle");
      saved = null; pilot.showAct();
    };
    // A level's start stands its route out from the final cloud, which is 12 m off the coast, and its slope
    // above that cloud, along the dock's heading.
    const placeStart = () => {
      Object.assign(liftGoal, ctx.finish());
      const radius = ctx.mainlandRadius + 12 + level.route;
      start.x = liftGoal.x + nx * radius; start.y = liftGoal.y + 18 + level.slope * level.route; start.z = liftGoal.z + nz * radius;
    };
    // Levels open in this browser; the session record of the level being played; and the level a visit starts on:
    // the one played last this visit, else the highest open one this player has not finished, else the highest.
    const opened = () => Math.min(LEVELS.length, game.state.cloudHopper.unlocked);
    const played = () => session.levels[level.id - 1];
    const pickLevel = () => {
      if (session.lastLevel) return session.lastLevel;
      for (let id = opened(); id > 1; id--) if (!game.cloudHopperBest(player, id)) return id;
      return game.cloudHopperBest(player, 1) ? opened() : 1;
    };
    // The selected level's personal best stays separate from its public shared board.
    const showLevels = () => overlay.setLevels({ selected: level.id, unlocked: opened(),
      bests: LEVELS.map((each) => game.cloudHopperBest(player, each.id)) });
    // The cards choose on the intro and on the result card's Level select; the run places its own start.
    const selectLevel = (id) => {
      if (phase !== "intro" && phase !== "won" && phase !== "dq") return;
      level = LEVELS[id - 1]; showLevels(); watchBoard(); audio.song(level.id - 1);
    };
    // Watch only the selected level, through its cards and active run; times never cross levels.
    const watchBoard = () => {
      unwatchScores?.();
      watched = level.board;
      boardStatus = "loading";
      overlay.setHighscores(null);
      ghost.clear();
      replays?.select(level.board, level.courseVersion);
      unwatchScores = BL.highscores?.watch(level.board, board => replays ? replays.update(board) : overlay.setHighscores(board),
        status => { boardStatus = status; overlay.setHighscoreStatus(status); },
        submissions => overlay.setSubmissions(submissions)) || null;
      if (!BL.highscores) overlay.setHighscoreStatus("unavailable");
    };
    // The next level rides up from beside the island to its own start, as a first run does.
    const nextLevel = () => {
      if (phase !== "won" || level.id >= opened()) return;
      level = LEVELS[level.id]; beginRun(true);
    };
    const launch = (fromArcade = false) => {
      if (active()) return false;
      const cave = pilot.player;
      if (!cave || cave !== crew.player) { hud.toast("Choose an Ooga and walk onto the Cloud Hopper cloud"); return false; }
      if (ctx.arcade ? !fromArcade : !near(cave.root.position.x, cave.root.position.y - cave.baseY + 1.1, cave.root.position.z)) return false;
      const refusal = ctx.refusal();
      if (refusal) { hud.toast(refusal); return false; }
      actor = cave; prepareEquipment(cave); platform.visible = true;
      if (ctx.arcade) { Object.assign(platform.position, home); moveRider(); }
      overlay.setRunner(cave);
      const login = BL.net.state.me?.login || "";
      runnerName = login || cave.traits.name; player = game.cloudHopperPlayer(BL.net.state.me);
      session = sessions.get(player);
      if (!session) {
        session = { levels: LEVELS.map(() => ({ runs: 0, scores: [], lastSeed: null })), lastLevel: 0 };
        sessions.set(player, session);
        if (sessions.size > SESSION_PLAYERS) sessions.delete(sessions.keys().next().value);
      }
      level = LEVELS[pickLevel() - 1]; showLevels(); audio.song(level.id - 1);
      seconds = 0; latest = null; placeStart();
      watchBoard();
      setPhase("intro"); pilot.freeCursor();
      return true;
    };
    const beginRun = (ride = false) => {
      const replay = phase === "won" || phase === "dq", climb = ctx.arcade || !replay || ride;
      if (phase !== "intro" && !replay || level.id > opened()) return false;
      const cave = actor;
      rideView = pilot.view; keepCarry = replay && !cave.weapon.aiming;
      if (!cave || pilot.player !== cave || crew.player !== cave) { cancel(); return false; }
      const refusal = ctx.refusal();
      if (refusal) { hud.toast(refusal); return false; }
      prepareEquipment(cave);
      // The view is the pilot's own again before the fall's or the sweep's is given back.
      restoreView(); endFall(); endSweep();
      clearRoute(true);
      audio.unlock();
      if (climb) Object.assign(platform.position, home);
      Object.assign(from, platform.position);
      liftViewMix = 0;
      const record = played();
      seconds = startedAt = 0; latest = null; run = ++record.runs; session.lastLevel = level.id; showLevels();
      audio.song(level.id - 1); game.playCloudHopper(level.id);
      if (watched !== level.board) watchBoard();
      ghost.clear();
      replays?.start();
      overlay.setHighscoreStatus(boardStatus);
      scoreTicket = BL.highscores?.begin(level.board) || null;
      // Each attempt gets fresh clouds; the ghost keeps its original route.
      courseSeed = BL.math.randomInt(4294967296);
      if (courseSeed === record.lastSeed) courseSeed = (courseSeed + 1) >>> 0;
      record.lastSeed = courseSeed;
      placeStart();
      course = BL.cloudHopperCourse.create({ start, finish: liftGoal, mainlandRadius: ctx.mainlandRadius, seed: courseSeed,
        layout: level.layout, timing: level.timing, runSpeed: BL.pilot.WALK.speed * BL.pilot.WALK.run, jumpSpeed: BL.crew.JUMP_SPEED });
      // Far starts keep the island in view, and the level's scenery too.
      const reach = scenery.build(level, course, start, liftGoal);
      if (level.sky?.tornado) for (let i = 0; i < tornadoes.length; i++) tornadoes[i].start(courseSeed, course, liftGoal, i, level.sky.fog);
      gust.start(courseSeed, course, liftGoal, level.layout.gusts || 0, level.layout.gustBlow);
      if (!farBefore) farBefore = camera.far;
      camera.far = Math.max(farBefore, Math.hypot(start.x - liftGoal.x, start.y - liftGoal.y, start.z - liftGoal.z) + 150, reach);
      // The world turns round the course's own axis.
      { const across = Math.hypot(start.x - liftGoal.x, start.z - liftGoal.z) || 1; turnAxis.x = (start.x - liftGoal.x) / across; turnAxis.z = (start.z - liftGoal.z) / across; }
      warmedRun = false; readyPortal = readyFlip = -1; readyTo = null;
      // A night sky's clouds, the launch cloud among them, take the night fill.
      const dark = nightSky = !!level.sky?.night;
      cloud.geometry = BL.cloudHopperModels.cloudMesh(0, "normal", dark);
      for (const c of course.clouds) {
        const node = BL.cloudHopperModels.cloud(c.rx, c.rz, c.depth, c.kind, c.yaw, dark);
        const surface = c.kind === "boost" ? BL.cloudHopperModels.boostSurface(c, node) : null;
        // A boost cloud of a course whose world turns over has its arrows on its underside too, shown while it is
        // upside down; every cloud of one keeps what it turns over by.
        const under = surface && course.flips.length ? BL.cloudHopperModels.boostSurface(c, node, turnAxis) : null;
        if (course.flips.length) node.rest = restOf(node, c.depth);
        node.position.x += c.x; node.position.y += c.y; node.position.z += c.z;
        node.smokeOpacity = 1;
        cloudNodes.push(node); addChild(routeRoot, node);
        boostNodes.push(surface); underNodes.push(under);
        for (const arrows of [surface, under]) if (arrows) {
          arrows.position.x = c.x; arrows.position.y = c.y + 0.025; arrows.position.z = c.z;
          arrows.smokeOpacity = 1; arrows.visible = arrows === surface;
          addChild(routeRoot, arrows);
        }
        const marker = c.kind === "bounce" ? BL.cloudHopperModels.bounceMarker() : null;
        bounceNodes.push(marker);
        if (marker) {
          BL.cloudHopperModels.updateBounceMarker(marker, c, displayTime);
          addChild(routeRoot, marker);
        }
      }
      for (const p of course.pickups) {
        const node = BL.cloudHopperModels.pickup(p.kind);
        node.position.x = p.x; node.position.y = p.y; node.position.z = p.z;
        BL.cloudHopperModels.updateJetpackPickup(node, camera, displayTime + p.index * 2, level.sky?.fog);
        pickupNodes.push(node); addChild(routeRoot, node);
      }
      routeRoot.visible = true;
      if (!climb) Object.assign(platform.position, start);
      // Every arcade attempt rides from beside the island; guidance waits until the cloud reaches the top.
      const items = climb ? null : newItems(), guide = !climb && !hasSeenGuide(), briefing = guide || !!items?.length;
      if (briefing) overlay.setGuide(guide, items);
      setPhase(climb ? "lifting" : briefing ? "briefing" : "ready");
      // A first run starts in combat, at the shoulder or in first person; X switches to carry and back from there,
      // and a run played again keeps the mode the last one ended in.
      startCombat();
      if (!replay) ctx.mode(true);
      moveRider();
      if (climb && ctx.arcade) turnLiftView(0);
      if (!climb) {
        if (!briefing) stageGhost();
        pilot.controls.reset(); turnLiftView(1);
        if (briefing) pilot.freeCursor();
      }
      return true;
    };
    const near = (x, y, z) => !ctx.arcade && !active() && Math.abs(y - 1.1 - platform.position.y) < 0.45
      && Math.hypot(x - platform.position.x, z - platform.position.z) < RADIUS - 0.4;
    // `how` a run is lost: "water" (into the sea, or out of reach of every cloud) or "tornado" (swept up its core).
    const finish = (won, how = "water") => {
      seconds = (raceNow() - startedAt) / 1000;
      if (won) {
        const record = played();
        const recording = ghost.finish(seconds, actor);
        if (recording) {
          recording.seed = courseSeed; recording.driftTime = courseDrift;
          recording.courseVersion = level.courseVersion;
        }
        // Saved in this browser, signed in or out, online or not: the player's best and the next level.
        const saved = game.recordCloudHopper(player, level.id, Math.round(seconds * 1000), LEVELS.length);
        latest = { time: seconds, run, username: runnerName, personalBest: saved.best, unlocked: saved.unlocked };
        showLevels();
        BL.highscores?.submit(scoreTicket, level.board, Math.round(seconds * 1000), recording);
        const scores = record.scores;
        let at = 0;
        while (at < scores.length && scores[at].time <= seconds) at++;
        if (at < SCORE_LIMIT) {
          scores.splice(at, 0, latest);
          if (scores.length > SCORE_LIMIT) scores.length = SCORE_LIMIT;
        }
      }
      // Into the water the view holds and watches the fall; a tornado keeps the Ooga spinning at its top instead.
      else if (how !== "tornado") {
        const p = actor.root.position, gravity = BL.pilot.WALK.gravity;
        Object.assign(fallOrigin, p); Object.assign(fallEye, camera.position); Object.assign(fallTarget, camera.target);
        fallSavedUp = camera.up; fallOrthoHeight = camera.orthoHeight || 0;
        fallVisible = actor.root.visible;
        const ux = camera.up?.x || 0, uy = camera.up ? camera.up.y : 1, uz = camera.up?.z || 0;
        const dx = camera.target.x - camera.position.x, dy = camera.target.y - camera.position.y, dz = camera.target.z - camera.position.z;
        fallRight.x = dy * uz - dz * uy; fallRight.y = dz * ux - dx * uz; fallRight.z = dx * uy - dy * ux;
        const r = Math.hypot(fallRight.x, fallRight.y, fallRight.z);
        if (r > 1e-7) { fallRight.x /= r; fallRight.y /= r; fallRight.z /= r; }
        else { fallRight.x = nz; fallRight.y = 0; fallRight.z = -nx; }
        fallVelocity.x = stepTime > 0 ? (p.x - beforeStep.x) / stepTime : 0;
        fallVelocity.z = stepTime > 0 ? (p.z - beforeStep.z) / stepTime : 0;
        fallVelocity.y = Math.min(0, actor.hopV);
        const depth = p.y - actor.baseY - (ctx.seaY - (actor.visualHeight ?? actor.bodyHeight) - 8);
        fallDuration = (fallVelocity.y + Math.sqrt(fallVelocity.y ** 2 + 2 * gravity * Math.max(0, depth))) / gravity;
        fallTime = 0; falling = true;
        // Crew simulation is held on the result screen, so clear its last
        // powered pose now instead of leaving a frozen flame on the falling pack.
        if (actor.jet) crew.cutJet(actor);
      }
      ghost.hide();
      // A tornado ends with the run and lets the clouds go, unless the run ended in it, when it goes on behind the card.
      replays?.end();
      if (how !== "tornado") { for (let i = 0; i < tornadoes.length; i++) tornadoes[i].clear(whirls[i]); course.whirl.strength = 0; audio.tornado(0); }
      gust.clear(); slideX = slideZ = 0; overlay.setGust("calm", false); audio.gust(0);
      whirled = false;
      overlay.setDq(how);
      // A hook out comes home with the run's end.
      hookAt = HAND; hookCloud = null; hookDown = false; rope.visible = hookNode.visible = false;
      scoreTicket = null;
      setPhase(won ? "won" : "dq");
      pilot.freeCursor();
    };
    // Exits and scene changes park at the dock before the hub can release its actor.
    const cancel = (keepMusic = false) => {
      unwatchScores?.(); unwatchScores = null; scoreTicket = null; watched = "";
      replays?.clear();
      if (farBefore) { camera.far = farBefore; farBefore = 0; }
      if (!active()) {
        if (!keepMusic) { audio.stop(); dockMusicOn = false; }
        return;
      }
      const park = playing();
      restoreView(); endFall(); endSweep(); resetTurn();
      pilot.releaseFrame(true);
      cabinet.visible = !ctx.arcade;
      if (park) ctx.mode(false);
      clearRoute(keepMusic); phase = "idle";
      hud.setPanelsHidden(false);
      ghost.clear();
      if (park) {
        Object.assign(platform.position, home);
        if (pilot.player === actor && crew.player === actor) moveRider();
      }
      restoreEquipment();
      if (ctx.arcade) { platform.visible = false; ctx.park(); }
      actor = null; session = latest = null; runnerName = "";
      overlay.hide(); pilot.setActive(true); pilot.controls.reset();
    };
    const exit = () => {
      if (!active()) return false;
      if (ctx.arcade && ctx.cabinet?.()) { ctx.onExit(); return true; }
      cancel(!ctx.arcade);
      if (ctx.arcade) ctx.onExit();
      else { audio.stage("dock"); audio.level(dockMusicLevel(), 0.8); dockMusicOn = true; }
      return true;
    };
    const preUpdate = (dt) => {
      // The pilot and the run work in the view as it was before the world's roll turned it, and the island's batches
      // are the world's own again for whatever writes them.
      untilIsland(false); restoreView();
      displayTime += dt;
      if (cabinet.visible) BL.cloudHopperModels.updateCabinet(cabinet, displayTime);
      if (!active()) { if (!ctx.arcade) updateDockMusic(); return; }
      if (pilot.player !== actor || crew.player !== actor) { cancel(); return; }
      audio.tick();
      if (falling) {
        // Results stop input and the race clock, not the visible fall. Integrate
        // through the sea surface and stop only once the whole body is submerged.
        fallTime = Math.min(fallDuration, fallTime + dt);
        const p = actor.root.position;
        p.x = fallOrigin.x + fallVelocity.x * fallTime;
        p.y = fallOrigin.y + fallVelocity.y * fallTime - BL.pilot.WALK.gravity * fallTime * fallTime * 0.5;
        p.z = fallOrigin.z + fallVelocity.z * fallTime;
        // The ocean is a painted background, so it cannot occlude the body.
        // Hide it after submersion, retaining the held camera until replay/exit.
        if (fallTime === fallDuration) actor.root.visible = false;
        return;
      }
      // Thunderhead's rain falls while the rider is up there.
      audio.rain(level.sky?.scenery === "storm" && (phase === "lifting" || phase === "briefing" || phase === "ready" || phase === "running"));
      if (!course || phase === "won") return;
      Object.assign(beforeStep, actor.root.position); stepTime = dt;
      // The turn this frame is drawn with: the roll's next step, which comes after the crew has moved.
      if (turning >= 0 && phase === "running" && swept < 0) rollAt(turning + dt, drawnTurn);
      else { drawnTurn.turn = turn; drawnTurn.x = turnAbout.x; drawnTurn.y = turnAbout.y; drawnTurn.z = turnAbout.z; }
      // Carry planted feet with the drifting, dissolving surface before ordinary gravity runs.
      let riding = null, oldTop = 0;
      const p = actor.root.position, feet = p.y - actor.baseY;
      if (!held() && actor.hop < 0.001 && actor.hopV <= 0 && !actor.jet?.thrust) {
        const contact = course.contactAt(p.x, p.z, feet);
        if (contact && Math.abs(feet - contact.top) < 0.06) { riding = contact; oldTop = contact.top; }
      }
      // Each tornado on its own clock; the one that matters now turns the clouds near it as the course moves them.
      if ((phase === "running" || swept >= 0) && level.sky?.tornado) {
        let best = -1, nearest = Infinity;
        for (let i = 0; i < tornadoes.length; i++) {
          const t = tornadoes[i];
          t.update(dt, p.x, p.z, liftGoal, whirls[i], camera.position);
          if (!t.active) continue;
          t.axisAt(feet, whirlAxis);
          const rank = Math.hypot(p.x - whirlAxis.x, p.z - whirlAxis.z) + (t.down ? 0 : 1e6);
          if (rank < nearest) { nearest = rank; best = i; }
        }
        if (!whirled && swept < 0 && best >= 0) tornado = tornadoes[best];
        Object.assign(course.whirl, whirls[tornadoes.indexOf(tornado)]);
        tornado.axisAt(feet, whirlAxis);
        const near = Math.max(0, 1 - Math.max(0, Math.hypot(p.x - whirlAxis.x, p.z - whirlAxis.z) - 6) / WHIRL_HEARD);
        audio.tornado(near * Math.max(tornado.strength, tornado.forming * 0.35));
      }
      // A gust: warned of at the screen's edge it comes from (by the view's right) with a rising whoosh, then pushing an
      // airborne Ooga across the course and sliding one planted on a cloud, which leaves it at the slide's speed.
      if (phase === "running" && level.layout.gusts) {
        const was = gust.state;
        // Read against the run's own view (its warning's side is the view's right as the player sees it, the world
        // turned over or not).
        gust.update(dt, p.x, p.z, eye(), viewTurned ? trueTarget : camera.target);
        if (was === "calm" && gust.state === "warning") audio.gustWarn();
        // (A level's own lighter wind pushes by its layout's `gustPush` of that.)
        const push = swept < 0 ? gust.strength * (level.layout.gustPush ?? 1) : 0;
        if (riding) {
          const k = 1 - Math.exp(-GUST_GRIP * dt);
          slideX += (gust.pushX * GUST_SLIDE * push - slideX) * k; slideZ += (gust.pushZ * GUST_SLIDE * push - slideZ) * k;
          p.x += slideX * dt; p.z += slideZ * dt;
        } else {
          // Not while it falls into the flip, nor while the flip's updraft carries it to its landing: it would push the
          // rider off the landing the updraft aims at.
          if (actor.hop > 0 && !lowering && !climbing) {
            actor.leap.vx += slideX + gust.pushX * GUST_PUSH * push * dt; actor.leap.vz += slideZ + gust.pushZ * GUST_PUSH * push * dt;
          }
          slideX = slideZ = 0;
        }
        const fx = camera.target.x - camera.position.x, fz = camera.target.z - camera.position.z;
        overlay.setGust(gust.state, gust.pushX * -fz + gust.pushZ * fx > 0);
        audio.gust(gust.strength);
      }
      // The flip's updraft carries the rider onto a landing whatever it does on the way, and never back up the course.
      // Each frame it takes the rider's own move since the last (the throw's speed plus whatever it steered) and lands
      // it on the landing ahead that move fits best: for each solid landing not behind, how long the rider will take
      // to come down to its top from its height and fall now (so an air jump only lengthens the flight), where its
      // middle will be then, and the speed across that gets there, no faster than LIFT_SPEED and never back toward the
      // start. Hands off, that is the landing the lift aimed at; steering picks a nearer or further one or one to the
      // side, and the throw's speed is set so that throw and steering together arrive (`liftAim` follows the choice).
      if (climbing && actor.leap.thrown && liftAim.cloud && phase === "running") {
        const leap = actor.leap, g = BL.pilot.WALK.gravity, vy = actor.hopV;
        let mx = leap.vx, mz = leap.vz, sx = 0, sz = 0;
        if (liftLast.ok && liftLast.dt > 0) { mx = (p.x - liftLast.x) / liftLast.dt; mz = (p.z - liftLast.z) / liftLast.dt; sx = mx - liftLast.vx; sz = mz - liftLast.vz; }
        const fx = liftGoal.x - p.x, fz = liftGoal.z - p.z, fl = Math.hypot(fx, fz) || 1;
        let best = null, score = Infinity, bx = 0, bz = 0;
        for (const c of course.landings) {
          if (!c.active || c.top > feet) continue;
          const left = (vy + Math.sqrt(vy * vy + 2 * g * (feet - c.top))) / g;
          if (left <= LIFT_HOME || !course.steadyAt(c, seconds + left)) continue;
          const off = course.offsetAt(c, seconds + left), rx = (c.baseX + c.moveX * off - p.x) / left, rz = (c.baseZ + c.moveZ * off - p.z) / left;
          if (Math.hypot(rx, rz) > LIFT_SPEED || rx * fx + rz * fz < 0) continue;
          const miss = Math.hypot(rx - mx, rz - mz);
          if (miss < score) { score = miss; best = c; bx = rx; bz = rz; }
        }
        if (best) {
          const left = (vy + Math.sqrt(vy * vy + 2 * g * (feet - best.top))) / g;
          liftAim.cloud = best; liftAim.top = best.top; liftAim.x = p.x + bx * left; liftAim.z = p.z + bz * left; leap.vx = bx - sx; leap.vz = bz - sz;
        }
        liftLast.x = p.x; liftLast.z = p.z; liftLast.vx = leap.vx; liftLast.vz = leap.vz; liftLast.dt = dt; liftLast.ok = true;
      }
      if (puffing >= 0) puff(dt);
      course.update(dt, phase === "running" ? (raceNow() - startedAt) / 1000 : undefined);
      // Lanes swing smoothly, so a planted rider rides the cloud's whole move however long the frame.
      if (riding) {
        p.x += riding.x - riding.previousX; p.z += riding.z - riding.previousZ;
        p.y += riding.top - oldTop;
      }
      for (let i = 0; i < cloudNodes.length; i++) {
        const c = course.clouds[i], node = cloudNodes[i];
        // A single cue at warning and at fade onset, measured from the rider in all three
        // dimensions. Distant events are discarded, never queued on approach.
        if (phase === "running" && (c.warning >= 0 && !cloudWarning[i] || c.fading && !cloudFading[i])) {
          const distance = Math.hypot(c.x - p.x, c.top - p.y, c.z - p.z);
          if (c.fading) audio.fade(distance); else audio.warn(distance);
        }
        cloudWarning[i] = c.warning >= 0 ? 1 : 0;
        cloudFading[i] = c.fading ? 1 : 0;
        const opacity = c.warning >= 0 ? c.opacity * (1 - thinning(c.warning, course.timing.warn)) : c.opacity;
        node.position.x += c.x - c.previousX; node.position.y += c.lift - c.previousLift; node.position.z += c.z - c.previousZ;
        node.smokeOpacity = opacity; node.visible = c.opacity > 0;
        // A portal cloud's gold glows with a soft pulse, and flashes as a rider touches it.
        if (c.kind === "portal") node.glow = 1 + 0.25 * Math.sin(displayTime * 5 + i) + (flashed === i ? 2.5 * Math.max(0, 1 - (displayTime - flashAt) / 0.3) : 0);
        const surface = boostNodes[i], under = underNodes[i];
        if (surface) {
          // Its arrows show on whichever side is up, and on neither while it rolls over.
          const arrows = turn === 0 || !under ? surface : under;
          arrows.position.x = c.x; arrows.position.y = c.y + c.lift + 0.025; arrows.position.z = c.z;
          arrows.smokeOpacity = opacity; arrows.visible = c.active && turning < 0;
          if (under) (arrows === surface ? under : surface).visible = false;
          BL.cloudHopperModels.updateBoostSurface(arrows, displayTime);
        }
        if (bounceNodes[i]) BL.cloudHopperModels.updateBounceMarker(bounceNodes[i], c, displayTime);
      }
      for (let i = 0; i < pickupNodes.length; i++) {
        const pickup = course.pickups[i], node = pickupNodes[i];
        node.visible = pickup.active && pickup.y > ctx.seaY;
        node.position.x = pickup.x; node.position.y = pickup.y; node.position.z = pickup.z;
        if (node.visible) BL.cloudHopperModels.updateJetpackPickup(node, camera, displayTime + i * 2, level.sky?.fog);
      }
      if (hookHeld && (phase === "ready" || phase === "running")) updateHook(dt);
      whirlOoga();
      // How far down the course the rider has come, for the scenery that grows with it (Flipside's rift): only while it
      // races, so the lift up from the island never counts.
      let progress = 0;
      if (phase === "running" && actor && course) { const a = actor.root.position, end = course.landings[course.landings.length - 1];
        progress = Math.max(0, Math.min(1, 1 - Math.hypot(a.x - end.x, a.z - end.z) / (Math.hypot(start.x - end.x, start.z - end.z) || 1))); }
      if (phase === "running" && actor && course) {
        overlay.courseStatus(progress, whirled ? "Caught in wind" : climbing ? "Ride the lift" :
          actor.hopV > 0.02 ? "Rising" : actor.hopV < -0.02 ? "Line up landing" :
          actor.hop > 0.02 ? "At the apex" : "Ready to jump");
      }
      scenery.update(dt, camera, progress);
      if (phase === "lifting") {
        age += dt;
        const t = Math.min(1, age / LIFT_SECONDS), k = t * t * (3 - 2 * t), p = platform.position;
        p.x = from.x + (start.x - from.x) * k;
        p.y = from.y + (start.y - from.y) * k;
        p.z = from.z + (start.z - from.z) * k;
        moveRider();
        // Follow the full eased climb in decibels so the early gain change
        // stays gentle. The audio layer smooths each frame's target.
        audio.level(DOCK_MUSIC_LEVEL ** (1 - k));
        const view = Math.min(1, age / LIFT_VIEW_SECONDS);
        if (t === 1) {
          holdView();
          if (ctx.arcade) {
            pilot.releaseFrame(true);
            pilot.enterClose();
            if (rideView !== "first-person") pilot.exitClose();
            startCombat();
          }
          pilot.controls.reset();
          const items = newItems();
          if (hasSeenGuide() && !items.length) { setPhase("ready"); stageGhost(); }
          else { overlay.setGuide(!hasSeenGuide(), items); setPhase("briefing"); pilot.freeCursor(); }
        }
        turnLiftView(view * view * (3 - 2 * view));
        if (t === 1 && phase === "ready") settleView();
      }
    };
    const platformSupport = (x, z, y, rise, radius) => {
      const p = platform.position, r = RADIUS + radius;
      return platform.visible && (x - p.x) ** 2 + (z - p.z) ** 2 <= r * r && p.y <= y + rise + 1e-5 ? p.y : -Infinity;
    };
    // While the rider falls into the flip (`lowering`) the clouds right round it hold it no longer, so it drops away.
    const dropping = (x, z, y) => { if (!lowering || !actor) return false; const p = actor.root.position;
      return Math.hypot(x - p.x, z - p.z) < 2.5 && Math.abs(y - (p.y - actor.baseY)) < 2.5; };
    const supportAt = (x, z, y, rise, radius = 0.3) => Math.max(platformSupport(x, z, y, rise, radius),
      course && !held() && !dropping(x, z, y) ? course.supportAt(x, z, y, rise, radius) : -Infinity);
    const launchFromCloud = () => {
      const p = actor.root.position, feet = p.y - actor.baseY, radius = actor.bodyRadius || 0.3;
      let cloud = null, first = Infinity, fresh = true;
      for (const candidate of course.clouds) {
        if (candidate.kind === "normal") continue;
        const held = launchContacts[candidate.index];
        launchContacts[candidate.index] = Number.isFinite(course.touchTime(candidate, p.x, p.z, feet, actor.bodyHeight, radius)) ? 1 : 0;
        // A portal throws a rider for as long as it is touched: one that had nowhere to throw to as the rider came
        // onto it throws the moment it has, the rider standing or walking on it.
        if (held && candidate.kind !== "portal") continue;
        const time = course.touchTime(candidate, p.x, p.z, feet, actor.bodyHeight, radius,
          beforeStep.x, beforeStep.z, beforeStep.y - actor.baseY);
        if (time < first) { cloud = candidate; first = time; fresh = !held; }
      }
      if (!cloud) return;
      if (cloud.kind === "portal") { beginWarp(cloud, fresh); return; }
      const bounce = cloud.kind === "bounce";
      // A boost or bounce cloud is a landing too: it ends the flip's climb, so a fall long after it is lost as any
      // other is, never lifted back under where the roll began.
      climbing = false;
      crew.elevate(0);
      p.y += LAUNCH_CLEARANCE; actor.hop += LAUNCH_CLEARANCE;
      actor.hopV = bounce ? BOUNCE_RISE : BOOST_RISE;
      actor.jumps = 1;
      actor.leap.vx = bounce ? 0 : cloud.boostX * BOOST_SPEED;
      actor.leap.vz = bounce ? 0 : cloud.boostZ * BOOST_SPEED;
      actor.leap.land = 0; actor.leap.thrown = actor.leap.rageThrown = false;
      audio.jump();
    };
    // ---- Flipside's finish lights ------------------------------------------------------------------------------
    // After the flip the island is lit from under and reads dark. The island's own lamps are lit and its ambient light
    // lifted (the hub does it, by `finishLights`), its lanterns with them; and four of the fun blimps wait out beyond
    // the island from the start, drifting slowly in over it as the rider nears, each on its own slow path, each with a
    // stage searchlight under it that comes on, the first held on the banana pile and the others sweeping smoothly
    // over their own parts of the island: a narrow round
    // cone (SPOT.spread across), warm gold at the lens cooling to blue-white and fading as it falls, a soft glow at the
    // lens and a bright pool where it lands. The paths are seeded, so every run is the same. Decoration only:
    // emissive meshes, see-through beams and added light, no lights that cast shadows; all built once, nothing
    // allocated a frame. Level 5 only.
    const FINISH_NEAR = 150, FINISH_WAIT = 240, FINISH_HOVER = 70, SPOT = { spread: 0.07, glass: 0.32, pool: 2.6, lens: 2.2 }, BLIMPS = 4;
    const finishLit = { holder: null, blimps: [], inv: new Float64Array(16), eye: new Float64Array(3) };
    // A cone along local +x from its lens (x 0) to the floor (x 1), its bands warm to cool; the renderer fades a light
    // beam along +x, so it is brightest at the lens.
    const spotCone = () => {
      const M = BL.models, g = M.geometry(), SIDES = 16, AT = [0, 0.3, 0.65, 1], INKS = [[255, 214, 140], [250, 236, 205], [214, 228, 255]], rows = [];
      for (const x of AT) { const r = 0.012 + x * SPOT.spread, row = []; for (let i = 0; i < SIDES; i++) { const a = i / SIDES * TAU; row.push(M.pushVert(g, x, Math.cos(a) * r, Math.sin(a) * r)); } rows.push(row); }
      for (let j = 0; j < AT.length - 1; j++) for (let i = 0; i < SIDES; i++) {
        const q = [rows[j][i], rows[j + 1][i], rows[j + 1][(i + 1) % SIDES], rows[j][(i + 1) % SIDES]];
        M.face(g, q, INKS[j], { emissive: 1 }); M.face(g, [...q].reverse(), INKS[j], { emissive: 1 });
      }
      g.glass = SPOT.glass; g.lightBeam = 1.12; g.castShadow = false;
      return g;
    };
    // Added light on a square, from a radial paint: the lens glow and the pool.
    const softLight = (stops, ring) => {
      const canvas = document.createElement("canvas"); canvas.width = canvas.height = 128;
      const paint = canvas.getContext("2d"), gr = paint.createRadialGradient(64, 64, 0, 64, 64, 62);
      for (const [at, rgba] of stops) gr.addColorStop(at, rgba);
      paint.fillStyle = gr; paint.fillRect(0, 0, 128, 128);
      if (ring) { paint.strokeStyle = ring; paint.lineWidth = 3; paint.shadowColor = ring; paint.shadowBlur = 6; paint.beginPath(); paint.arc(64, 64, 44, 0, TAU); paint.stroke(); }
      const g = BL.models.panel({ tilesX: 1, tilesY: 1, color: "#000000" });
      g.castShadow = false; g.cutawayPreserve = true;
      g.imageSurface = { fallback: () => canvas, rect: [-0.5, -0.5, 1, 1], cutout: true, soft: true, blend: "add", bright: 1.6 };
      return g;
    };
    const buildFinishLights = () => {
      if (finishLit.holder || !BL.models?.panel || !BL.cloudHopperSky.farBlimp) return;
      const h = finishLit.holder = createNode({ sightHidden: true, visible: false });
      addChild(root, h);
      const cone = spotCone(), lens = softLight([[0, "rgba(255,250,235,1)"], [0.2, "rgba(255,215,140,0.75)"], [0.55, "rgba(255,190,110,0.18)"], [1, "rgba(255,180,100,0)"]]);
      const pool = softLight([[0, "rgba(255,248,230,0.7)"], [0.35, "rgba(250,240,215,0.42)"], [0.65, "rgba(235,236,250,0.14)"], [1, "rgba(220,230,255,0)"]]);
      const rand = BL.math.mulberry32(5150), roam = Math.min(34, (ctx.mainlandRadius || 60) * 0.45);
      for (let k = 0; k < BLIMPS; k++) {
        const b = createNode({ geometry: BL.cloudHopperSky.farBlimp(k % 4), sightHidden: true, scale: { x: 1.6, y: 1.6, z: 1.6 } });
        const c = createNode({ geometry: cone, sightHidden: true, visible: false }), l = createNode({ geometry: lens, sightHidden: true, visible: false, scale: { x: SPOT.lens, y: SPOT.lens, z: SPOT.lens } });
        const p = createNode({ geometry: pool, sightHidden: true, visible: false, rotation: { x: -Math.PI / 2, y: 0, z: 0 } });
        addChild(h, b, c, l, p);
        // Where it hovers (round the island, a quarter turn apart), the slow drift about there, and the sweep of its
        // spot over its own part of the island: each two sines of its own rates and phases.
        const a = (k + 0.15 + rand() * 0.2) / BLIMPS * TAU, r = 18 + rand() * 8;
        finishLit.blimps.push({ b, c, l, p, k, hx: Math.cos(a) * r, hz: Math.sin(a) * r, hy: 28 + rand() * 9, out: 25 + rand() * 20, back: 55 + rand() * 25,
          drift: [0.05 + rand() * 0.05, 0.04 + rand() * 0.05, rand() * TAU, rand() * TAU],
          // The first keeps its spot on the banana pile, swaying a little round it; the others roam.
          sweep: k === 0 ? [0, 0, 0.8, 0.3, 0.23, 0, 1.3] : [Math.cos(a) * roam * 0.45, Math.sin(a) * roam * 0.45, roam * (0.35 + rand() * 0.2), 0.11 + rand() * 0.07, 0.08 + rand() * 0.07, rand() * TAU, rand() * TAU] });
      }
    };
    // The lights out and the pile's glow gone, as a run is cleared away or another level is chosen.
    const finishLightsOut = () => {
      if (finishLit.holder) finishLit.holder.visible = false;
      if (ctx.pileGlow) ctx.pileGlow(0);
    };
    const updateFinishLights = () => {
      if (!finishLit.holder) return;
      const on = level.id === 5 && (phase === "running" || phase === "won") && !!actor;
      finishLit.holder.visible = on;
      if (!on) { finishLightsOut(); return; }
      const t = displayTime, gx = liftGoal.x, gz = liftGoal.z, base = ctx.pileTop() - 0.4;
      finishLit.holder.position.x = gx; finishLit.holder.position.y = base; finishLit.holder.position.z = gz;
      // In over the island as the rider nears: from far off to hovering over it as it comes from FINISH_NEAR to two
      // thirds of that; then the spots come on over the next stretch.
      // Waiting beyond the island from the start, on its far side from the way the course comes in (so none is ever
      // behind the rider), and drifting slowly in over it as the rider comes from FINISH_WAIT to FINISH_HOVER away.
      const a = actor.root.position, d = Math.hypot(a.x - gx, a.z - gz), arrive = Math.max(0, Math.min(1, (FINISH_WAIT - d) / (FINISH_WAIT - FINISH_HOVER)));
      const away = Math.hypot(start.x - gx, start.z - gz) || 1, ux = (gx - start.x) / away, uz = (gz - start.z) / away;
      const lamp = Math.max(0, Math.min(1, (FINISH_NEAR * 0.75 - d) / (FINISH_NEAR / 4))), ease = arrive * arrive * (3 - 2 * arrive), lit = lamp * lamp * (3 - 2 * lamp);
      // The eye in the holder's frame (last frame's), so a beam the camera comes into hides rather than fill the view.
      const M4 = BL.math.mat4, inv = finishLit.inv, eye = finishLit.eye;
      M4.invert(inv, finishLit.holder.world); M4.transformPoint(eye, inv, camera.position.x, camera.position.y, camera.position.z);
      for (const bl of finishLit.blimps) {
        const [w1, w2, p1, p2] = bl.drift, b = bl.b;
        const hx = bl.hx + Math.sin(t * w1 + p1) * 5, hz = bl.hz + Math.sin(t * w2 + p2) * 5;
        const r = Math.hypot(bl.hx, bl.hz) || 1, wx = bl.hx + bl.hx / r * bl.out + ux * bl.back, wz = bl.hz + bl.hz / r * bl.out + uz * bl.back;
        b.visible = true;
        b.position.x = wx + (hx - wx) * ease; b.position.z = wz + (hz - wz) * ease;
        b.position.y = bl.hy + (1 - ease) * 8 + Math.sin(t * 0.4 + bl.k) * 0.8;
        // Side on to the island while it waits, then turning with its drift once over it.
        b.rotation.y = Math.atan2(wz, -wx) * (1 - ease) + Math.atan2(-Math.cos(t * w1 + p1) * w1, Math.cos(t * w2 + p2) * w2) * ease;
        const show = lit > 0.01;
        bl.c.visible = bl.l.visible = bl.p.visible = show;
        if (!show) continue;
        // Where its spot lands now, on the ground there; the cone from the lens under the gondola to it.
        const [cx, cz, roam, s1, s2, q1, q2] = bl.sweep, tx = cx + Math.sin(t * s1 + q1) * roam, tz = cz + Math.sin(t * s2 + q2) * roam;
        // The banana spot's pool lies on the ground under the pile, which hides its middle: the pile itself is what it
        // lights (`pileGlow`), the pool only a warm glow round its foot.
        const ground = (ctx.groundAt ? ctx.groundAt(gx + tx, gz + tz) : base) - base + 0.15;
        if (bl.k === 0 && ctx.pileGlow) ctx.pileGlow(0.45 * lit);
        const lx = b.position.x, ly = b.position.y - 3.6, lz = b.position.z;
        const dx = tx - lx, dy = ground - ly, dz = tz - lz, flat = Math.hypot(dx, dz), len = Math.hypot(flat, dy);
        bl.c.position.x = bl.l.position.x = lx; bl.c.position.y = bl.l.position.y = ly; bl.c.position.z = bl.l.position.z = lz;
        bl.c.rotation.y = Math.atan2(-dz, dx); bl.c.rotation.z = Math.atan2(dy, flat);
        bl.c.scale.x = len; bl.c.scale.y = bl.c.scale.z = len * lit;
        // How near the eye is to the beam's axis, along its length: within NEAR of it the cone is hidden.
        const ex = eye[0] - lx, ey = eye[1] - ly, ez = eye[2] - lz, along = Math.max(0, Math.min(len, (ex * dx + ey * dy + ez * dz) / (len || 1)));
        bl.c.visible = Math.hypot(ex - dx / (len || 1) * along, ey - dy / (len || 1) * along, ez - dz / (len || 1) * along) > 2.5 + along * SPOT.spread;
        // The lens glow faces down the beam; the pool lies on the ground, as wide as the cone there.
        bl.l.rotation.y = Math.atan2(dx, dz); bl.l.rotation.x = -Math.atan2(dy, flat) + Math.PI;
        bl.l.scale.x = bl.l.scale.y = bl.l.scale.z = SPOT.lens * (0.4 + 0.6 * lit);
        bl.p.position.x = tx; bl.p.position.y = ground; bl.p.position.z = tz;
        bl.p.scale.x = bl.p.scale.y = bl.p.scale.z = Math.max(SPOT.pool, len * SPOT.spread * 2.2) * (bl.k === 0 ? 1.8 : 1) * lit;
      }
    };
    const keepGhost = () => { ghost.record(seconds, actor); ghost.update(seconds); };
    const postUpdate = () => {
      // Swept up by a tornado, the Ooga spins round over its top behind the DQ card too, until a replay or exit.
      // (Whatever the level: lights left from a Level 5 run go out the moment another level is chosen.)
      if (level.id === 5) buildFinishLights();
      updateFinishLights();
      if (swept >= 0) { sweepStep(); return; }
      // The rider's ghost (the recording and the one shown) keeps on through the flip's fall and every warp, which the
      // run's other work waits out: the race clock runs on, and a warp's unseen Ooga is recorded unseen.
      if (turning >= 0 && phase === "running" && turnStep()) { keepGhost(); return; }
      if (warping >= 0 && phase === "running") { warpStep(); keepGhost(); return; }
      if (course && !warmedRun && (course.flips.length || course.portals.length)) warmedRun = warmRun();
      if (phase !== "ready" && phase !== "running") return;
      const p = actor.root.position, feet = p.y - actor.baseY;
      if (phase === "ready" && (actor.hop > 0.02 || actor.hopV > 0.02 || Math.abs(feet - platform.position.y) > 0.08
        || platformSupport(p.x, p.z, feet, 0.04, 0.3) === -Infinity)) {
        startedAt = raceNow(); courseDrift = course.start();
        if (scoreTicket) ghost.begin(actor, runnerName);
        setPhase("running");
      }
      if (phase === "running") {
        seconds = (raceNow() - startedAt) / 1000; overlay.update(seconds);
        if (feet <= ctx.seaY) { finish(false); return; }
        if (actor.hop === 0 && actor.hopV <= 0) {
          const top = ctx.pileSurface(p.x, p.z, feet + 1e-6, 0, 0.3);
          if (Number.isFinite(top) && Math.abs(feet - top) < 1e-6) { finish(true); return; }
        }
        // The world turns over as the rider reaches the place, never during a climb or a warp, nor in the moment
        // after one that a tornado leaves it too. A rider that has fallen further under the course than a roll lowers
        // one is left to its fall; the world turns once it is back.
        if (turning < 0 && !climbing && seconds >= safeUntil && course.due(p.x, p.z, turns)) {
          const level = courseTop(p.x, p.z);
          if (feet >= level - TURN_DROP) { beginTurn(level); keepGhost(); return; }
        }
        // The climb after it ends on a landing. A fall from it starts it again, the once; a second is a fall like
        // any other, lost by the rules every fall is, as is every fall after that first landing.
        if (climbing) {
          if (actor.hop < 0.001 && actor.hopV <= 0 && course.contactAt(p.x, p.z, feet)) climbing = false;
          // (Fallen, that is, CLIMB_FALL further under the course where it is than a roll lowers one: the course
          // falls away as it goes, so a rider flying on under it is far under where it was let go and has not fallen.)
          else if (feet < courseTop(p.x, p.z) - TURN_DROP - CLIMB_FALL) {
            if (rescued) climbing = false;
            else { rescued = true; startClimb(true); hud.toast("Back under the clouds · the wind lifts you again"); }
          }
        }
        if (course.flips.length || course.portals.length) readyAhead();
        launchFromCloud();
        keepGhost();
        if (warping >= 0) return;
      }
      // Refill before retiring an empty pack, preserving its equipped state
      // even when the pickup arrives on the frame its last fuel was spent.
      const pickup = course.pickupAt(p.x, feet, p.z, actor.bodyHeight, wants);
      if (pickup) {
        if (pickup.kind === "jetpack") {
          const refill = actor.jetpackOwned;
          if (!refill) crew.setJetpackOwnership(actor, true, BL.hubModels.jetpack(), BL.hubModels.jetFlame());
          actor.jetFuel = 1; actor.jetRecovering = false;
          // One taken during a roll's climb is the rider's own from then on, and stays on at the landing.
          pilot.showAct(); hud.toast(refill ? "Jetpack refilled" : COARSE ? "Jetpack collected · tap its button to wear it" : "Jetpack collected · J to equip");
        } else {
          // Another X-ray goggles refresh it to full; a feather or a hook is taken only with none held.
          if (pickup.kind === "xray") { xrayUntil = seconds + XRAY_SECONDS; xrayWarned = false; wearGoggles(true); }
          else if (pickup.kind === "updraft") feather = true;
          else { hookHeld = true; hookAt = HAND; hookDown = false; startCombat(true); }
          audio.power(pickup.kind); hud.toast(PICKUP_TOAST[pickup.kind]);
        }
        for (let i = 0; i < pickupNodes.length; i++) if (!course.pickups[i].active) pickupNodes[i].visible = false;
      }
      const xrayLeft = phase === "running" && xrayUntil > seconds ? xrayUntil - seconds : -1;
      if (!xrayWarned && xrayLeft >= 0 && xrayLeft <= 2) { audio.xrayEnding(); xrayWarned = true; }
      if (xrayLeft < 0 && goggles) wearGoggles(false);
      overlay.setPowers(xrayLeft >= 0 ? Math.ceil(xrayLeft) : -1, feather, hookHeld ? hookAt === HAND ? 0 : 1 : -1);
      updateGust(); placeHook();
      if (actor.jetpackOwned && actor.jetFuel <= 0) {
        crew.setJetpackOwnership(actor, false); actor.jetRecovering = false;
        pilot.showAct(); hud.toast("Jetpack empty");
      }
      audio.jet(!!actor.jet?.thrust && actor.jet.power > 0 && actor.jetFuel > 0);
      if (phase === "running" && actor.hopV < 0) {
        const speed = BL.pilot.WALK.speed * BL.pilot.WALK.run + Math.hypot(actor.leap.vx, actor.leap.vz);
        // A feather held is one more upward kick, counted with the air jump as one reset as tall as both.
        const jump = Math.hypot(actor.jumps < 2 ? BL.crew.JUMP_SPEED : 0, feather ? UPDRAFT_RISE : 0);
        const tank = actor.traits.jetTank > 0 ? actor.traits.jetTank : 1;
        const jetSeconds = actor.jetpackOwned ? actor.jetFuel * BL.crew.JET_FUEL_SECONDS * tank : 0;
        if (whirled || climbing || hookReach() || course.canRecover(p.x, feet, p.z, actor.hopV, speed, jump, ctx.seaY,
          jetSeconds, BL.crew.JET_ACCEL, BL.crew.JET_RISE, actor.bodyHeight)) unrecoverableAt = -1;
        else {
          // Keep control briefly beyond the reach envelope. A recovered
          // trajectory starts a fresh grace period if it later becomes hopeless.
          if (unrecoverableAt < 0) unrecoverableAt = seconds;
          if (seconds - unrecoverableAt >= RECOVERY_GRACE_SECONDS) finish(false);
        }
      } else unrecoverableAt = -1;
    };
    // Which pickups the rider takes now: a jetpack and X-ray always (a full tank or goggles worn just stay full), a
    // feather or a hook only with none held.
    const wants = (kind) => kind === "updraft" ? !feather : kind === "hook" ? !hookHeld : true;
    // The Ooga's chest, where the rope starts.
    const chest = (height = actor.bodyHeight) => {
      const p = actor.root.position;
      hookChest.x = p.x; hookChest.y = p.y - actor.baseY + height * 0.6; hookChest.z = p.z;
      return hookChest;
    };
    // Where the crosshair points, from the Ooga's chest on (so nothing behind it is aimed at): the cloud in the hook's
    // reach it lands on, in `aimHit`, or false.
    const aim = () => {
      const c = chest();
      crosshair(aimRay);
      const along = Math.max(0, (c.x - aimRay.ox) * aimRay.dx + (c.y - aimRay.oy) * aimRay.dy + (c.z - aimRay.oz) * aimRay.dz);
      const ox = aimRay.ox + aimRay.dx * along, oy = aimRay.oy + aimRay.dy * along, oz = aimRay.oz + aimRay.dz * along;
      return course.hit(ox, oy, oz, aimRay.dx, aimRay.dy, aimRay.dz, HOOK_RANGE + 10, aimHit)
        && Math.hypot(aimHit.x - c.x, aimHit.y - c.y, aimHit.z - c.z) <= HOOK_RANGE;
    };
    // The hook's button (the mouse's left button in combat, a pad's RT, the touch chip): pressed, it throws the hook
    // at the cloud under the crosshair, or out to its full reach on a miss; let go, a biting hook lets go and reels in.
    // Every press during a run is the hook's, so the empty-handed Ooga never swings at the air.
    const hookAction = (down) => {
      if (!playing()) return false;
      if (phase !== "ready" && phase !== "running") return true;
      if (!down) {
        hookDown = false;
        if (hookHeld && hookAt === BIT) letGo();
        return true;
      }
      hookDown = true;
      if (!hookHeld || hookAt !== HAND || lowering) return true;
      const c = chest();
      Object.assign(hookTip, c);
      if (aim()) {
        hookCloud = aimHit.cloud;
        hookBite.x = aimHit.x - hookCloud.x; hookBite.y = hookCloud.top - aimHit.y; hookBite.z = aimHit.z - hookCloud.z;
      } else {
        hookCloud = null;
        const along = Math.max(0, (c.x - aimRay.ox) * aimRay.dx + (c.y - aimRay.oy) * aimRay.dy + (c.z - aimRay.oz) * aimRay.dz) + HOOK_RANGE;
        hookEnd.x = aimRay.ox + aimRay.dx * along; hookEnd.y = aimRay.oy + aimRay.dy * along; hookEnd.z = aimRay.oz + aimRay.dz * along;
      }
      hookAt = OUT; audio.hookThrow();
      return true;
    };
    const letGo = () => { hookAt = REEL; hookCloud = null; audio.hookRelease(); };
    // Moves the hook's head `step` metres toward a point; true once it is there.
    const hookToward = (x, y, z, step) => BL.grapple.toward(hookTip, x, y, z, step);
    // Before the crew moves: the hook flies, bites, pulls the Ooga toward its bite while the button is held, and
    // reels back once it lets go, the Ooga keeping its speed and the crew's air drag easing it.
    const updateHook = (dt) => {
      if (hookAt === HAND) return;
      if (hookAt === REEL) {
        const c = chest();
        if (hookToward(c.x, c.y, c.z, HOOK_REEL * dt)) hookAt = HAND;
        return;
      }
      if (hookCloud && !hookCloud.active) { letGo(); return; }
      if (hookAt === OUT) {
        if (!hookCloud) {
          if (hookToward(hookEnd.x, hookEnd.y, hookEnd.z, HOOK_FLY * dt)) {
            // A miss: the hook is gone.
            hookHeld = false; hookAt = HAND; audio.hookLost(); hud.toast("Hook lost");
          }
          return;
        }
        if (!hookToward(hookCloud.x + hookBite.x, hookCloud.top - hookBite.y, hookCloud.z + hookBite.z, HOOK_FLY * dt)) return;
        hookAt = BIT; hookPull = 0; audio.hookHit();
        // Let go before it bit: it lets go at once.
        if (!hookDown) { letGo(); return; }
        // A hook that bites and holds ends the flip's climb: the swing is the rider's own, as a landing is.
        climbing = false;
        actor.jumps = 1;
      }
      hookTip.x = hookCloud.x + hookBite.x; hookTip.y = hookCloud.top - hookBite.y; hookTip.z = hookCloud.z + hookBite.z;
      // Pulled to stand just over the cloud's top at the bite, slowing over the last metres.
      const p = actor.root.position, feet = p.y - actor.baseY;
      const dx = hookTip.x - p.x, dy = hookCloud.top + 0.8 - feet, dz = hookTip.z - p.z, d = Math.hypot(dx, dy, dz);
      hookPull += dt;
      if (d < HOOK_ARRIVE || hookPull > HOOK_PULL_SECONDS) { letGo(); return; }
      const speed = BL.grapple.pullSpeed(d, HOOK_PULL);
      if (actor.hop < 0.001) { crew.elevate(0); p.y += LAUNCH_CLEARANCE; actor.hop += LAUNCH_CLEARANCE; }
      actor.leap.vx = dx * speed; actor.leap.vz = dz * speed;
      actor.hopV = actor.hop <= LAUNCH_CLEARANCE ? Math.max(dy * speed, 4) : dy * speed;
      actor.leap.land = 0; actor.leap.thrown = actor.leap.rageThrown = false;
    };
    // After the crew moves: the rope from the chest to the hook's head, and the head pointing along it.
    const placeHook = () => {
      const out = hookHeld && hookAt !== HAND;
      rope.visible = hookNode.visible = out;
      if (!out) return;
      const c = chest(actor.visualHeight ?? actor.bodyHeight), dx = hookTip.x - c.x, dy = hookTip.y - c.y, dz = hookTip.z - c.z;
      const length = Math.hypot(dx, dy, dz), yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dy, Math.hypot(dx, dz));
      rope.position.x = c.x; rope.position.y = c.y; rope.position.z = c.z;
      rope.rotation.x = hookNode.rotation.x = pitch; rope.rotation.y = hookNode.rotation.y = yaw;
      rope.scale.z = Math.max(0.01, length);
      hookNode.position.x = hookTip.x; hookNode.position.y = hookTip.y; hookNode.position.z = hookTip.z;
    };
    // A tornado down near the Ooga takes it: lifted off whatever it stands on, drawn in, round and up, harder the nearer
    // it comes, all of it easing as the tornado dies, until it does or the Ooga steers out past `WHIRL_LET_GO`; it
    // keeps the speed it has when let go. Its grip eases the Ooga's flight toward the whirl's, so speed brought in
    // carries on a while. A hook biting a cloud holds it out of the whirl, and a run is never lost while it is whirled,
    // at its wall or through it, unless it is wholly inside the funnel `SWEPT_DWELL` s on end (`sweep`).
    const whirlOoga = () => {
      if (swept >= 0) return;
      // A rider just warped in or let go under the clouds gets WARP_SAFE seconds before a tornado can take it, and
      // none takes one on its way through a warp.
      if (!tornado.down || hookAt === BIT || phase !== "running" || lowering || warping >= 0 || seconds < safeUntil) { whirled = false; engulfed = 0; return; }
      const p = actor.root.position, feet = p.y - actor.baseY;
      tornado.axisAt(feet, whirlAxis);
      const dx = p.x - whirlAxis.x, dz = p.z - whirlAxis.z, r = Math.max(0.1, Math.hypot(dx, dz)), side = tornado.radiusAt(feet);
      if (feet > tornado.top - 4 || feet < tornado.bottom || side <= 0 || r > side + (whirled ? WHIRL_LET_GO : WHIRL_TAKE)) { whirled = false; engulfed = 0; return; }
      const s = tornado.strength;
      engulfed = r + (actor.bodyRadius || 0.3) < side ? engulfed + stepTime : 0;
      if (engulfed >= SWEPT_DWELL) { engulfed = 0; sweep(dx, dz, r); return; }
      whirled = true;
      // Inside its wall the pull grows a little more toward the core while the spin holds at its wall's.
      const k = Math.max(0, 1 - (r - side) / WHIRL_TAKE), pull = WHIRL_PULL * s * Math.min(1.25, k) ** 2, spin = WHIRL_SPIN * s * (0.35 + 0.65 * Math.min(1, k));
      if (actor.hop < 0.001) { crew.elevate(0); p.y += LAUNCH_CLEARANCE; actor.hop += LAUNCH_CLEARANCE; }
      // Its grip, harder the nearer and stronger it is, eases the flight toward the whirl's. The crew's air drag eases it
      // toward rest afterwards, so the grip aims past the whirl's by as much and the two settle on it together.
      const grip = Math.max(0.05, WHIRL_GRIP * s * Math.min(1, k) ** 2), drag = BL.pilot.WALK.ledgeDrag;
      const hold = 1 - Math.exp(-grip * stepTime), aim = (grip + drag) / grip;
      actor.leap.vx += ((-dz / r * spin - dx / r * pull + tornado.vx * s) * aim - actor.leap.vx) * hold;
      actor.leap.vz += ((dx / r * spin - dz / r * pull + tornado.vz * s) * aim - actor.leap.vz) * hold;
      actor.hopV = Math.max(actor.hopV, WHIRL_LIFT * s * k);
      actor.jumps = 1; actor.leap.land = 0; actor.leap.thrown = actor.leap.rageThrown = false;
    };
    // Engulfed: the controls let go, a hook out lets go too, and the view starts from where it stood and draws back on
    // its own side of the funnel. `r` is how far the Ooga stood from the axis, from where it is drawn in.
    const sweep = (dx, dz, r) => {
      const p = actor.root.position;
      swept = 0; sweptAngle = Math.atan2(dz, dx); sweptFrom = p.y - actor.baseY; sweptR = r; sweptTilt = 0; whirled = true;
      sweptSide = Math.atan2(camera.position.z - whirlAxis.z, camera.position.x - whirlAxis.x);
      if (hookHeld && hookAt !== HAND) letGo();
      hookDown = false;
      pilot.setActive(false); pilot.controls.reset();
      Object.assign(sweptCamPos, camera.position); Object.assign(sweptCamTarget, camera.target); Object.assign(sweptOrigin, actor.root.position);
      Object.assign(sweptEye, camera.position); Object.assign(sweptLook, p); Object.assign(sweptAim, p);
      tornado.hold(true);
      audio.tornadoForm(0);
    };
    // Each frame swept up, after the crew moved (its moves are overwritten), on behind the DQ card: whirled up the core,
    // spinning, and widening near the top to circle round inside it, where it is kept spinning and tumbling, bobbing.
    const sweepStep = () => {
      const dt = stepTime, p = actor.root.position, top = tornado.top;
      swept += dt;
      actor.hop = 10; actor.hopV = 0; actor.leap.vx = actor.leap.vz = 0;
      const u = Math.min(1, swept / SWEPT_CLIMB), out = Math.max(0, Math.min(1, (u - 0.7) / 0.3)), ring = out * out * (3 - 2 * out);
      const feet = sweptFrom + (top - SWEPT_SINK - sweptFrom) * u * u * (3 - 2 * u) + Math.sin(swept * 2.2) * 0.4 * ring;
      // Drawn in from where it was engulfed to a metre off the axis, turning no faster there than the whirl carried it.
      const drawn = Math.min(1, swept / SWEPT_DRAW), base = sweptR + (1 - sweptR) * drawn * drawn * (3 - 2 * drawn);
      const radius = base + (SWEPT_RING - base) * ring, spin = (12 + (SWEPT_SPIN - 12) * ring) * Math.min(1, 1 / base);
      tornado.axisAt(feet, whirlAxis);
      sweptAngle += dt * spin;
      p.x = whirlAxis.x + Math.cos(sweptAngle) * radius; p.y = feet + actor.baseY; p.z = whirlAxis.z + Math.sin(sweptAngle) * radius;
      actor.root.rotation.y += dt * (20 - 6 * ring); actor.root.rotation.x = Math.sin(swept * 5) * 0.6; actor.root.rotation.z = Math.sin(swept * 9) * 0.5;
      // The view draws back out of the funnel on its own side and rises after the Ooga, never up to the top, so it
      // turns up to follow it up the core; once it circles the view holds on the middle of its ring.
      const eyeY = Math.min(feet - SWEPT_BEHIND, top - SWEPT_UNDER), away = tornado.radiusAt(eyeY) + SWEPT_OUT, k = Math.min(1, dt * 4);
      tornado.axisAt(eyeY, sweptAxis);
      sweptEye.x += (sweptAxis.x + Math.cos(sweptSide) * away - sweptEye.x) * k;
      sweptEye.y += (eyeY - sweptEye.y) * k;
      sweptEye.z += (sweptAxis.z + Math.sin(sweptSide) * away - sweptEye.z) * k;
      // Aimed a little over it, so it rides low in the frame, clear of the clock; behind the DQ card, which covers the
      // middle of the screen, tilted up further so it rides at 75% of the screen's height, as the fall into the water does.
      const tilt = Math.atan(0.5 * Math.tan(camera.fov * 0.5)), mix = sweptTilt / tilt;
      sweptTilt += ((phase === "running" ? 0 : tilt) - sweptTilt) * Math.min(1, dt * 3);
      const ax = p.x + (whirlAxis.x - p.x) * ring, az = p.z + (whirlAxis.z - p.z) * ring, reach = Math.hypot(ax - sweptEye.x, az - sweptEye.z);
      const ay = (p.y + 3) * (1 - mix) + (feet + (actor.visualHeight ?? actor.bodyHeight) * 0.5) * mix;
      // Never so high that the frame's top edge looks over the funnel's near rim: the view sees tornado, not past it.
      tornado.axisAt(top, sweptAxis);
      const rim = Math.max(1, Math.hypot(sweptAxis.x - sweptEye.x, sweptAxis.z - sweptEye.z) - tornado.radiusAt(top) * 1.15);
      const pitch = Math.min(Math.atan2(ay - sweptEye.y, reach) + sweptTilt, Math.atan2(top - sweptEye.y, rim) - camera.fov * 0.5);
      sweptAim.x = ax; sweptAim.z = az;
      sweptAim.y = sweptEye.y + reach * Math.tan(pitch);
      if (phase === "running" && swept >= SWEPT_CLIMB + SWEPT_HOLD) finish(false, "tornado");
    };
    // Whether a tornado's funnel holds the Ooga or stands between it and the eye, where the hub shows its outline
    // through it: points from the Ooga's middle back along the sight line, short of the eye, tested against the funnel.
    const hiddenByTornado = () => {
      if (!actor || !level.sky?.tornado || !tornado.active) return false;
      const p = actor.root.position, e = eye(), mid = p.y - actor.baseY + (actor.visualHeight ?? actor.bodyHeight) * 0.5;
      for (let i = 0; i <= 12; i++) {
        const t = i / 12 * 0.9, x = p.x + (e.x - p.x) * t, y = mid + (e.y - mid) * t, z = p.z + (e.z - p.z) * t;
        tornado.axisAt(y, insideAxis);
        // Its slabs' ragged rims reach a little past its radius.
        if (Math.hypot(x - insideAxis.x, z - insideAxis.z) < tornado.radiusAt(y) * 1.15) return true;
      }
      return false;
    };
    // Replay or exit after a sweep: the Ooga back as it was and the pilot's view rebased, as after a fall.
    const endSweep = () => {
      if (swept < 0) return;
      actor.root.visible = true; actor.root.rotation.x = actor.root.rotation.z = 0;
      tornado.hold(false);
      Object.assign(camera.position, sweptCamPos); Object.assign(camera.target, sweptCamTarget);
      BL.math.mat4.identity(fallViewShift);
      fallViewShift[12] = actor.root.position.x - sweptOrigin.x;
      fallViewShift[13] = actor.root.position.y - sweptOrigin.y;
      fallViewShift[14] = actor.root.position.z - sweptOrigin.z;
      pilot.transformView(fallViewShift, 0);
      swept = -1;
    };
    // A hook held saves a fall while any cloud stands in its reach, since its pull outruns gravity.
    const hookReach = () => {
      if (!hookHeld) return false;
      if (hookAt === BIT) return true;
      const c = chest();
      for (const cloud of course.clouds) {
        if (cloud.active && Math.hypot(cloud.x - c.x, cloud.top - c.y, cloud.z - c.z) <= HOOK_RANGE + Math.min(cloud.rx, cloud.rz)) return true;
      }
      return false;
    };
    // The sky feather, on a Space press with both jumps spent and no worn pack (the crew's `spentJump`): a gust
    // throws the Ooga up, keeping its speed across.
    const updraft = (cave) => {
      if (cave !== actor || phase !== "running" || !feather || actor.jet) return false;
      feather = false; actor.hopV = UPDRAFT_RISE; gustAt = displayTime;
      audio.updraft();
      return true;
    };
    // The gust's leaves spiral up round the Ooga for under a second.
    const updateGust = () => {
      if (liftAt >= 0) {
        // Streaks of the lift's gust rushing up from under the rider and on the way it is carried, each its own place
        // round it and speed, thinning as the gust passes; held still under reduced motion.
        const age = displayTime - liftAt, on = age < LIFT_SHOW, p = actor.root.position, feet = p.y - actor.baseY;
        const v = Math.hypot(actor.leap.vx, actor.leap.vz) || 1, fx = actor.leap.vx / v, fz = actor.leap.vz / v, rush = stillMotion ? 0 : 1;
        for (let i = 0; i < liftStreaks.length; i++) {
          const s = liftStreaks[i], a = i * 2.39996, r = 0.8 + (i % 4) * 0.55, up = ((i * 0.37 + age * (7 + (i % 3) * 2) * rush) % 6) - 3;
          s.visible = on && age < LIFT_SHOW * (0.6 + 0.4 * ((i * 7) % 5) / 4);
          if (!s.visible) continue;
          s.position.x = p.x + Math.cos(a) * r + fx * up * 0.3; s.position.y = feet - 1 + up; s.position.z = p.z + Math.sin(a) * r + fz * up * 0.3;
          // Laid along the wind: mostly up, leaning the way it carries the rider.
          s.rotation.y = Math.atan2(-fz, fx); s.rotation.z = Math.PI / 2 - 0.35;
          s.scale.x = 1.6 + (i % 3) * 0.6;
        }
        if (!on) { liftAt = -1; for (const s of liftStreaks) s.visible = false; }
      }
      if (gustAt < 0) return;
      const age = displayTime - gustAt, on = age < 0.9, p = actor.root.position, feet = p.y - actor.baseY;
      for (let i = 0; i < leaves.length; i++) {
        const leaf = leaves[i], a = i / leaves.length * TAU + age * 7, r = 0.5 + age * 1.1, k = 0.2 + 1.4 * (1 - age / 0.9);
        leaf.visible = on;
        if (!on) continue;
        leaf.position.x = p.x + Math.cos(a) * r; leaf.position.y = feet - 0.6 + age * 3.2 + (i % 4) * 0.25; leaf.position.z = p.z + Math.sin(a) * r;
        leaf.rotation.y = -a; leaf.rotation.z = age * 9 + i; leaf.scale.x = leaf.scale.y = leaf.scale.z = k;
      }
      if (!on) gustAt = -1;
    };
    // A cloud's outline on the overlay: its top's rim projected at 16 points, dashed or not.
    const outline = (c2, c, dash) => {
      c2.beginPath();
      let drawn = 0;
      for (let k = 0; k <= 16; k++) {
        const a = k / 16 * TAU, lx = Math.cos(a) * (c.rx + 0.2), lz = Math.sin(a) * (c.rz + 0.2);
        shown(c.x + lx * c.cosYaw + lz * c.sinYaw, c.top + 0.05, c.z - lx * c.sinYaw + lz * c.cosYaw, spun);
        const q = ctx.renderer.project(spun.x, spun.y, spun.z, edge);
        if (!q) continue;
        if (drawn++) c2.lineTo(q.x, q.y); else c2.moveTo(q.x, q.y);
      }
      c2.setLineDash(dash); c2.stroke(); c2.setLineDash(NO_DASH);
    };
    // X-ray (plan 3.3): for the nearest clouds in reach, their solid time read from the schedule itself, a ring
    // emptying over 20 s with whole seconds in it (red and pulsing while it warns), a gold ∞ diamond on one that
    // never fades, a dashed ring and the time until it is back for one gone, and in haze a dashed outline round one
    // past where the fog begins. A label that would overlap another is left out.
    const drawXray = (c2) => {
      const p = actor.root.position, haze = level.sky?.fog, radius = haze ? XRAY_HAZE_RADIUS : XRAY_RADIUS, size = ctx.renderer.size;
      const cap = COARSE || size.width < 600 ? 5 : 8, clouds = course.clouds;
      let count = 0, drawn = 0;
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i], d = Math.hypot(c.x - p.x, c.top - p.y, c.z - p.z);
        if (d > radius) continue;
        let at = Math.min(count, cap);
        while (at > 0 && nearDistance[at - 1] > d) {
          if (at < cap) { nearIndex[at] = nearIndex[at - 1]; nearDistance[at] = nearDistance[at - 1]; }
          at--;
        }
        if (at < cap) { nearIndex[at] = i; nearDistance[at] = d; if (count < cap) count++; }
      }
      c2.save();
      // A thin cyan edge says it is on.
      c2.fillStyle = "rgba(64, 220, 255, 0.18)";
      c2.fillRect(0, 0, size.width, 6); c2.fillRect(0, size.height - 6, size.width, 6); c2.fillRect(0, 0, 6, size.height); c2.fillRect(size.width - 6, 0, 6, size.height);
      c2.textAlign = "center"; c2.textBaseline = "middle"; c2.lineJoin = "round";
      const pulse = 0.55 + 0.45 * Math.sin(displayTime * 12);
      for (let n = 0; n < count; n++) {
        const c = clouds[nearIndex[n]], s = course.solidLeft(c);
        const warning = c.phase === BL.cloudHopperCourse.WARNING || c.phase === BL.cloudHopperCourse.FADING;
        const color = s === Infinity ? "#ffd54a" : s <= 0 ? "#8aa0b8" : warning ? "#ff5a45" : s < 8 ? "#ffb23e" : "#5fe08a";
        if (haze && nearDistance[n] > haze[0] + 20) { c2.strokeStyle = color; c2.lineWidth = 2; outline(c2, c, HAZE_DASH); }
        shown(c.x, c.top + 1.2, c.z, spun);
        const q = ctx.renderer.project(spun.x, spun.y, spun.z, screen);
        if (!q || q.x < 0 || q.x > size.width || q.y < 0 || q.y > size.height) continue;
        const x = Math.round(q.x), y = Math.round(q.y);
        let clear = true;
        for (let k = 0; k < drawn && clear; k++) if (Math.abs(drawnX[k] - x) < 30 && Math.abs(drawnY[k] - y) < 30) clear = false;
        if (!clear) continue;
        drawnX[drawn] = x; drawnY[drawn] = y; drawn++;
        if (s === Infinity) {
          c2.beginPath(); c2.moveTo(x, y - 15); c2.lineTo(x + 15, y); c2.lineTo(x, y + 15); c2.lineTo(x - 15, y); c2.closePath();
          c2.fillStyle = "rgba(40, 28, 6, 0.8)"; c2.fill(); c2.strokeStyle = "#ffd54a"; c2.lineWidth = 3; c2.stroke();
          c2.font = "bold 16px ui-monospace, monospace"; c2.fillStyle = "#ffe27a"; c2.fillText("∞", x, y + 1);
          continue;
        }
        c2.beginPath(); c2.arc(x, y, 13, 0, TAU); c2.fillStyle = "rgba(8, 18, 30, 0.72)"; c2.fill();
        c2.lineWidth = 4; c2.strokeStyle = "rgba(255,255,255,0.18)"; c2.stroke();
        c2.globalAlpha = warning ? pulse : 1;
        if (s > 0) { c2.beginPath(); c2.arc(x, y, 13, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, s / 20)); c2.strokeStyle = color; c2.stroke(); }
        else { c2.setLineDash(RING_DASH); c2.beginPath(); c2.arc(x, y, 13, 0, TAU); c2.strokeStyle = color; c2.lineWidth = 2; c2.stroke(); c2.setLineDash(NO_DASH); }
        c2.globalAlpha = 1;
        c2.font = "bold 11px ui-monospace, monospace"; c2.fillStyle = s <= 0 ? "#b9c6d6" : "#ffffff";
        c2.fillText(s <= 0 ? BACK[Math.min(99, Math.ceil(-s))] : s > 99 ? "99+" : SECONDS[Math.ceil(s)], x, y + 0.5);
      }
      c2.restore();
    };
    const drawOverlay = (c2) => {
      ghost.drawName(c2);
      if (phase === "running") {
        if (xrayUntil > seconds) drawXray(c2);
      }
      // A hook in hand rings the cloud in reach under the crosshair in gold where it would bite.
      if (hookHeld && hookAt === HAND && (phase === "ready" || phase === "running") && aim()) {
        shown(aimHit.x, aimHit.y, aimHit.z, spun);
        const q = ctx.renderer.project(spun.x, spun.y, spun.z, screen);
        if (q) {
          c2.save(); c2.lineWidth = 3;
          c2.strokeStyle = "rgba(20, 14, 8, 0.85)"; c2.beginPath(); c2.arc(q.x, q.y, 11, 0, TAU); c2.stroke();
          c2.strokeStyle = "#ffd54a"; c2.lineWidth = 2; c2.stroke();
          c2.restore();
        }
      }
      if (phase !== "lifting" && phase !== "ready" && phase !== "running") return;
      // Keep the finish readable from the clouds, anchored to the live pile
      // rather than the course's fixed camera-framing point, where it is drawn (turned with the island once the world
      // has turned over).
      shown(liftGoal.x, ctx.pileTop() + 0.35, liftGoal.z, goalShown);
      const point = ctx.renderer.project(goalShown.x, goalShown.y, goalShown.z, targetScreen);
      const size = ctx.renderer.size;
      if (!point || point.x < 0 || point.x > size.width || point.y < 0 || point.y > size.height) return;
      const x = Math.round(point.x), y = Math.round(point.y);
      c2.save();
      c2.strokeStyle = "rgba(20, 14, 8, 0.9)"; c2.lineWidth = 3; c2.lineJoin = "round";
      c2.textAlign = "center"; c2.textBaseline = "middle";
      c2.font = "bold 13px ui-monospace, monospace"; c2.fillStyle = "#ffe49a";
      c2.strokeText("BANANA PILE", x, y - 48);
      c2.fillText("BANANA PILE", x, y - 48);
      // How far the rider is from it, live, centred over the label.
      const a = actor.root.position, metres = METRES[Math.min(METRES.length - 1, Math.round(Math.hypot(liftGoal.x - a.x, ctx.pileTop() - (a.y - actor.baseY), liftGoal.z - a.z)))];
      c2.fillStyle = "#ffffff";
      c2.strokeText(metres, x, y - 65);
      c2.fillText(metres, x, y - 65);
      c2.font = "bold 11px ui-monospace, monospace"; c2.fillStyle = "#fff5d8";
      c2.strokeText("TOUCH TO FINISH", x, y - 31);
      c2.fillText("TOUCH TO FINISH", x, y - 31);
      c2.beginPath(); c2.moveTo(x - 7, y - 12); c2.lineTo(x, y - 4); c2.lineTo(x + 7, y - 12);
      c2.lineJoin = "round"; c2.lineCap = "round";
      c2.strokeStyle = "rgba(20, 14, 8, 0.9)"; c2.lineWidth = 6; c2.stroke();
      c2.strokeStyle = "#ffd96a"; c2.lineWidth = 3; c2.stroke();
      c2.restore();
    };
    const dispose = () => {
      if (finishLit.holder) removeChild(root, finishLit.holder);
      cancel(); overlay.dispose(); ghost.dispose(); clearRoute(); scenery.dispose(); for (const t of tornadoes) t.dispose(); gust.dispose();
      audio.dispose();
      document.removeEventListener("visibilitychange", onVisibility);
      turn = 0; holdGame(); untilIsland(true); islandBatches.length = 0; batchCopies.clear();
      removeChild(root, gameRoot); removeChild(root, skyRoot);
      phase = "idle"; actor = null;
    };
    const liveGeometry = (set) => {
      ghost.liveGeometry(set);
      set.add(rope.geometry); set.add(hookNode.geometry); for (const t of tornadoes) t.liveGeometry(set); gust.liveGeometry(set);
      set.add(leaves[0].geometry);
      for (const surface of boostNodes) if (surface) set.add(surface.geometry);
      for (const surface of underNodes) if (surface) set.add(surface.geometry);
      for (const marker of bounceNodes) if (marker) for (const part of marker.children) set.add(part.geometry);
      set.add(sparks[0].geometry);
      // Both fills of every cloud of a course whose world turns over: the swap between them is readied ahead.
      if (course && course.flips.length) for (const node of cloudNodes) BL.cloudHopperModels.alternates(node, (geometry) => { if (geometry) set.add(geometry); });
      for (const node of pickupNodes) for (const part of node.children) set.add(part.geometry);
    };
    const pickupLightsWanted = () => {
      if (!routeRoot.visible || !course) return 0;
      let count = 0;
      for (const p of course.pickups) if (p.active && p.y > ctx.seaY) count++;
      return count;
    };
    // The hub lights at most a couple of pickups: the nearest to the view, so a pickup close by is never left dark.
    const litIndex = new Int16Array(4), litDistance = new Float32Array(4);
    const pickupLights = (lights, offset, capacity) => {
      if (!routeRoot.visible || !course) return 0;
      const eye = camera.position, cap = Math.min(capacity, litIndex.length);
      let count = 0;
      for (let i = 0; i < course.pickups.length; i++) {
        const p = course.pickups[i];
        if (!p.active || p.y <= ctx.seaY) continue;
        const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
        let at = Math.min(count, cap);
        while (at > 0 && litDistance[at - 1] > d) { if (at < cap) { litIndex[at] = litIndex[at - 1]; litDistance[at] = litDistance[at - 1]; } at--; }
        if (at < cap) { litIndex[at] = i; litDistance[at] = d; if (count < cap) count++; }
      }
      for (let n = 0; n < count; n++) {
        const p = course.pickups[litIndex[n]], at = (offset + n) * 8, pulse = 0.92 + Math.sin((displayTime + p.index * 2) * 2.4) * 0.08, tint = PICKUP_LIGHT[p.kind];
        // Soft uplight grounds the pickup on its cloud; the pack's material
        // fill keeps the upper tanks readable without a blue hotspot.
        shown(p.x, p.y - 0.3, p.z, spun);
        lights[at] = spun.x; lights[at + 1] = spun.y; lights[at + 2] = spun.z; lights[at + 3] = 2.4;
        lights[at + 4] = tint[0] * pulse; lights[at + 5] = tint[1] * pulse; lights[at + 6] = tint[2] * pulse; lights[at + 7] = 0;
      }
      return count;
    };
    const controlsHelpHold = on => {
      helpHeld = on; onVisibility();
      if (hookDown) hookAction(false);
    };
    const controlsHelp = touch => {
      if (held()) return { title: "Cloud Hopper · " + (phase === "lifting" ? "Riding the lift" : "Waiting"), rows: [BL.controlsHelp.row(touch ? [] : BL.controls.shortcutKeys("escape"), "Exit Cloud Hopper", touch ? "Exit button" : "")] };
      const H = BL.controlsHelp, rows = [touch ? H.row([], "Move", "Left stick") : H.movement("Move")];
      rows.push(H.row(touch ? [] : ["shiftleft"], "Run", touch ? "Left stick, past its ring" : ""));
      rows.push(H.row(touch ? [] : [" "], "Jump / use a sky feather", touch ? "Jump button" : ""));
      if ((pilot.player?.jetpackOwned || pilot.player?.jet)) rows.push(H.row(touch ? [] : BL.controls.shortcutKeys("jetpack"), "Wear / remove collected jetpack; hold jump to climb", touch ? "Jetpack button" : ""));
      // Carry leaves the mouse's buttons alone, so there the hook goes from its button, or X brings back the crosshair.
      if (hookHeld) rows.push(H.row([], "Aim at a cloud and hold to reel in; release to fly on",
        touch ? "Hook button" : actor?.weapon.aiming ? "Left mouse" : "Hook button, or X to aim with the mouse"));
      if (!touch && !held()) rows.push(H.row(BL.controls.shortcutKeys("resetView"), "Reset camera"));
      if (!touch) rows.push(H.row(BL.controls.shortcutKeys("view"), "Switch carry and combat"));
      if (!touch && phase !== "running") rows.push(H.row(BL.controls.shortcutKeys("ghost"), "Record ghost on or off"));
      rows.push(H.row(touch ? [] : BL.controls.shortcutKeys("escape"), "Exit Cloud Hopper", touch ? "Exit button" : ""));
      return { title: "Cloud Hopper", rows };
    };
    return { controlsHelp, controlsHelpHold, platform, cabinet, action, launch, near, exit, cancel, preUpdate, postUpdate, onJump, updraft, hookAction, toggleGhost, fallView, turnView, supportAt, dispose, liveGeometry, pickupLightsWanted, pickupLights, drawOverlay,
      get active() { return active(); }, get playing() { return playing(); }, get held() { return held(); }, get intoCombat() { return intoCombat; },
      get actor() { return actor; }, get phase() { return phase; }, get time() { return seconds; },
      get course() { return course; }, get start() { return start; }, get level() { return level; },
      // The level's fixed sky, which the hub samples instead of its clock while a run plays, and its lightning now.
      get sky() { return level.sky; }, get flash() {
        if (!playing()) return 0;
        let flash = scenery.flash;
        for (const t of tornadoes) flash = Math.max(flash, t.flash);
        return flash;
      },
      // The power-ups held now, for debugging.
      get powers() { return { xray: Math.max(0, xrayUntil - seconds), feather, hook: hookHeld ? HOOK_NAMES[hookAt] : "" }; },
      // The cloud the hook flies to or bites, and the one under the crosshair in its reach now, for debugging.
      get hooked() { return hookCloud; }, get aimed() { return course && actor && aim() ? aimHit.cloud : null; },
      // Thunderhead's tornado that matters now, all of them, and whether one has the Ooga, for debugging.
      get tornado() { return tornado; }, get tornadoes() { return tornadoes; }, get whirled() { return whirled; }, get swept() { return swept; }, get hiddenByTornado() { return hiddenByTornado(); },
      // Aurora Heights' gust and how fast it slides a planted Ooga, for debugging.
      get gust() { return gust; }, get slide() { return Math.hypot(slideX, slideZ); },
      // Flipside's roll: how far the world has turned (radians), whether it is turning, and a climb under way.
      get turn() { return turn; }, get tilt() { return tiltOf(turn); }, get turnAxis() { return turnAxis; }, get turning() { return turning >= 0; }, get lowering() { return lowering; }, get climbing() { return climbing; }, get rescued() { return rescued; },
      get turns() { return turns; }, get warping() { return warping >= 0; },
      // Flipside lights its finish: 1 asks the hub to light the island's own lamps and lanterns once the world has turned.
      get finishLights() { return level.id === 5 ? 1 : 0; },
      // Where the banana pile stands, for debugging.
      get goal() { return liftGoal; },
      // Where a rescued fall from the gust is put back, for the tests.
      get checkpoint() { return checkpoint; },
      // The wind lift's last aim: the landing, where its middle was to be as the rider came down, and the flight's time.
      get liftAim() { return liftAim.cloud ? liftAim : null; }, get lifts() { return lifts; },
      // What is readied ahead, for debugging: the run's meshes, the landing found for the portal about to be touched
      // (null none) and the flip readied for (-1 none).
      get warmed() { return warmedRun; }, get readied() { return readyPortal >= 0 ? readyTo : null; }, get readiedFlip() { return readyFlip; },
      // The holder that keeps the run where it is in the turned world, for debugging.
      get gameRoot() { return gameRoot; },
      get bound() { return Math.hypot(start.x, start.z) + 80; } };
  };
  BL.cloudHopper = { create, LIFT_SECONDS };
})();
