(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { clamp, damp, mat4, quat } = BL.math;
  const { boundsOf, updateWorld, hideFromCamera } = BL.scene;
  const { create: createControls } = BL.controls;
  const { ACTION: PAD, state: pad } = BL.gamepad, padActions = pad.actions;
  const BASE_FOV = 48 * Math.PI / 180;
  const MAX_FOV = 64 * Math.PI / 180;
  const MIN_HFOV = 58 * Math.PI / 180;
  const YAW_RATE = 1.7, PITCH_RATE = 1.1, DIRECT_VIEW_RATE = 28;
  // Trailing pitch stops 1e-4 short of +-PI/2 so the vertical view keeps a horizontal part and retains its yaw.
  const TRAILING_PITCH = [-Math.PI / 2 + 1e-4, Math.PI / 2 - 1e-4];
  const CLOSE_RATE = 12, CLOSE_SNAP = 0.001, CLOSE_PINCH_EXIT = 1.08, CLOSE_LOOK_DIST = 4;
  const AIM_ENTRY_RATE = 8, CARRY_FOCUS_TIME = 0.22;
  const OVERHEAD_TIME = 0.65, OVERHEAD_MIN = 5, OVERHEAD_ZOOM_RATE = 10, OVERHEAD_ZOOM_FAST = 18;
  const OVERHEAD_NORTH_TIME = 0.6;
  // A bird's-eye scroll hands over to the shoulder this far above the feet (in Ooga heights).
  const OVERHEAD_HANDOFF = 2.85;
  const overheadNorthEase = t => t * t * t * (10 + t * (-15 + 6 * t));
  const SHOT_SPREAD = 0.015, ADS_SPREAD = 0.005, SPREAD_MASS = 1 - Math.exp(-4.5);
  const TARGET_INTERVAL = 0.05, HIT_TIME = 0.16, TARGET_MARGIN = 0.035;
  const AIM_CLOSE_HIT = 0.9, AIM_SPREAD_NEAR = 6, AIM_SPREAD_MAX = 2.4;
  const AIM_RETICLE_RADIUS = 14;
  const AUTO_AIM_PROPS = new Set(["crate", "barrel", "rock"]);
  const SHOULDER_PITCH = 0.42, SHOULDER_LIFT = 0.8, SHOULDER_LIFT_UP = 0.16, SHOULDER_LEVEL = 0.22, SHOULDER_DISTANCE = 3.6, SHOULDER_SIDE = 0.9;
  // A cursor point nearer the body than this (in Ooga heights) is beside it: the shoulder eye cannot centre it.
  const SHOULDER_NEAR = 1.2;
  // A settled shoulder replay with less side offset than this is a collapsed cursor entry and is repaired. Links saved
  // before the shoulder moved out kept 0.6 and replay as recorded.
  const SHOULDER_REPAIR_SIDE = 0.6;
  const SHOULDER_SWAP_RATE = 10, PEEK_CAMERA = 0.34, PEEK_RATE = 14;
  const RIGHT_DOUBLE_TIME = 350, RIGHT_TAP_TRAVEL = 8;
  // The live pilot's turn toward a point (see `turnToward`), for the live players tab, which outlives every scene.
  let turnActive = null;
  // The settle of every pilot not yet disposed for good, which `BL.pilot.settle` runs before each draw.
  const livePilots = [];
  // A lying head may look toward either shoulder, the wall behind it or the
  // feet, but never back through its pillow or the ground beneath its face.
  const LYING_YAW_LIMIT = 80 * Math.PI / 180, LYING_PITCH_LIMIT = 70 * Math.PI / 180;
  const CLOSE_GROUND_RATE = 9, CLOSE_TELEPORT = 0.8, STEP_CAMERA_RATE = 20;
  const WALK = { speed: 7.75, run: 1.5, gravity: 9.8, step: 0.6, ledgeRise: 2.4, ledgeSpeed: 3, ledgeDrag: 1.5 };
  const ACT_DO = "JUMP!", ACT_FLY = "Blast off!";
  // Compare the displayed eye with the actor's normal carry focus. A view at
  // exactly 45 degrees, or below the actor, enters shoulder combat.
  const combatEntryView = (eye, focus) => eye.y - focus.y > Math.hypot(eye.x - focus.x, eye.z - focus.z) ? "birds-eye" : "shoulder";
  // Camera rotations carry look and up together, including a sleeper's roll.
  // Local -Z looks forward; local +Y is the top of the rendered image.
  const viewRotation = (out, fx, fy, fz, ux, uy, uz, yaw) => {
    let length = Math.hypot(fx, fy, fz);
    if (length < 1e-9) { fx = -Math.sin(yaw); fy = 0; fz = -Math.cos(yaw); length = 1; }
    const bx = -fx / length, by = -fy / length, bz = -fz / length;
    let rx = uy * bz - uz * by, ry = uz * bx - ux * bz, rz = ux * by - uy * bx;
    length = Math.hypot(rx, ry, rz);
    if (length < 1e-9) { rx = Math.cos(yaw); ry = 0; rz = -Math.sin(yaw); length = 1; }
    rx /= length; ry /= length; rz /= length;
    ux = by * rz - bz * ry; uy = bz * rx - bx * rz; uz = bx * ry - by * rx;
    const trace = rx + uy + bz;
    if (trace > 0) {
      const s = Math.sqrt(trace + 1) * 2;
      out[0] = (uz - by) / s; out[1] = (bx - rz) / s; out[2] = (ry - ux) / s; out[3] = s / 4;
    } else if (rx > uy && rx > bz) {
      const s = Math.sqrt(1 + rx - uy - bz) * 2;
      out[0] = s / 4; out[1] = (ux + ry) / s; out[2] = (bx + rz) / s; out[3] = (uz - by) / s;
    } else if (uy > bz) {
      const s = Math.sqrt(1 + uy - rx - bz) * 2;
      out[0] = (ux + ry) / s; out[1] = s / 4; out[2] = (by + uz) / s; out[3] = (bx - rz) / s;
    } else {
      const s = Math.sqrt(1 + bz - rx - uy) * 2;
      out[0] = (bx + rz) / s; out[1] = (by + uz) / s; out[2] = s / 4; out[3] = (ry - ux) / s;
    }
    quat.normalize(out);
  };
  const CAMERA_HANDOFF_TIME = 0.4;
  const CAMERA_POSE_FIELDS = ["eyeX", "eyeY", "eyeZ", "targetX", "targetY", "targetZ", "upX", "upY", "upZ", "hasUp", "fov", "near", "orthoMix", "orthoHeight"];
  const CAMERA_BLEND_FIELDS = ["eyeX", "eyeY", "eyeZ", "fov", "near", "orthoMix", "orthoHeight"];
  const cameraHandoff = (camera, renderer) => {
    const raw = {}, shown = {}, up = { x: 0, y: 1, z: 0 };
    const rotation = quat.create(), endpointRotation = quat.create();
    const forward = new Float64Array(3), top = new Float64Array(3);
    let active = false, elapsed = 0, nativePosition = false, duration = CAMERA_HANDOFF_TIME;
    let sourceHead = null, sourceRoot = null;
    const restoreHead = () => {
      if (sourceHead) hideFromCamera(sourceHead, raw, false);
      sourceHead = sourceRoot = null;
    };
    const overlapsHead = (node, margin) => {
      if (!node.visible) return false;
      if (node.geometry) {
        const b = boundsOf(node.geometry), m = node.world, c = b.center;
        const x = m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12] - camera.position.x;
        const y = m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13] - camera.position.y;
        const z = m[2] * c[0] + m[6] * c[1] + m[10] * c[2] + m[14] - camera.position.z;
        const scale = Math.sqrt(Math.max(m[0] * m[0] + m[1] * m[1] + m[2] * m[2],
          m[4] * m[4] + m[5] * m[5] + m[6] * m[6], m[8] * m[8] + m[9] * m[9] + m[10] * m[10]));
        const radius = b.radius * scale + margin;
        if (x * x + y * y + z * z <= radius * radius) return true;
      }
      for (let i = 0; i < node.children.length; i++) if (overlapsHead(node.children[i], margin)) return true;
      return false;
    };
    const checkHead = () => {
      if (!sourceHead) return;
      updateWorld(sourceRoot, sourceRoot.parent ? sourceRoot.parent.world : undefined);
      const tangent = Math.tan(camera.fov * 0.5), aspect = renderer.size.width / Math.max(1, renderer.size.height);
      const margin = camera.near * Math.sqrt(1 + tangent * tangent * (1 + aspect * aspect));
      if (!overlapsHead(sourceHead, margin)) restoreHead();
    };
    const capturePose = (out) => {
      out.eyeX = camera.position.x; out.eyeY = camera.position.y; out.eyeZ = camera.position.z;
      out.targetX = camera.target.x; out.targetY = camera.target.y; out.targetZ = camera.target.z;
      out.hasUp = !!camera.up;
      out.upX = camera.up ? camera.up.x : 0; out.upY = camera.up ? camera.up.y : 1; out.upZ = camera.up ? camera.up.z : 0;
      out.fov = camera.fov; out.near = camera.near;
      out.orthoMix = camera.orthoMix || 0; out.orthoHeight = camera.orthoHeight || 0;
      return out;
    };
    const capture = (out, head = null, root = null) => {
      checkHead();
      capturePose(out);
      // Rapid retargeting carries the still-overlapping original head across release.
      out.sourceHead = sourceHead || head;
      out.sourceRoot = sourceHead ? sourceRoot : root;
      return out;
    };
    const write = (pose) => {
      camera.position.x = pose.eyeX; camera.position.y = pose.eyeY; camera.position.z = pose.eyeZ;
      camera.target.x = pose.targetX; camera.target.y = pose.targetY; camera.target.z = pose.targetZ;
      up.x = pose.upX; up.y = pose.upY; up.z = pose.upZ;
      camera.up = pose.hasUp ? up : null;
      camera.fov = pose.fov; camera.near = pose.near;
      camera.orthoMix = pose.orthoMix; camera.orthoHeight = pose.orthoHeight;
    };
    const poseRotation = (out, pose) => {
      const dx = pose.targetX - pose.eyeX, dy = pose.targetY - pose.eyeY, dz = pose.targetZ - pose.eyeZ;
      viewRotation(out, dx, dy, dz, pose.upX, pose.upY, pose.upZ, Math.atan2(-dx, -dz));
    };
    // `seconds`, for a scripted view settling back into the player's own, is how long the blend takes.
    const begin = (source, followPosition = false, seconds = CAMERA_HANDOFF_TIME) => {
      cancel();
      nativePosition = followPosition; duration = seconds;
      capturePose(raw);
      for (let i = 0; i < CAMERA_POSE_FIELDS.length; i++) {
        const key = CAMERA_POSE_FIELDS[i]; shown[key] = source[key];
      }
      poseRotation(rotation, shown);
      elapsed = 0; active = true;
      write(shown);
      // Keep the outgoing head hidden while the blend's eye still overlaps it; an incoming controller hiding the
      // same head holds it too, and it shows once neither does.
      if (source.sourceHead) {
        sourceHead = source.sourceHead; sourceRoot = source.sourceRoot;
        hideFromCamera(sourceHead, raw, true);
        checkHead();
      }
      return true;
    };
    const restore = () => { if (active) write(raw); };
    const ease = t => t * t * t * (10 + t * (-15 + 6 * t));
    const apply = (dt) => {
      if (!active) { checkHead(); return false; }
      // Endpoint solvers retain their own camera history. Never feed the
      // displayed acquisition blend back into collision or orbit damping.
      capturePose(raw);
      const before = ease(elapsed / duration);
      elapsed = Math.min(duration, elapsed + Math.max(0, dt));
      if (elapsed === duration) { active = false; checkHead(); return true; }
      const amount = (ease(elapsed / duration) - before) / (1 - before);
      if (amount > 0) {
        const fromLength = Math.hypot(shown.targetX - shown.eyeX, shown.targetY - shown.eyeY, shown.targetZ - shown.eyeZ);
        const toLength = Math.hypot(raw.targetX - raw.eyeX, raw.targetY - raw.eyeY, raw.targetZ - raw.eyeZ);
        const length = Math.max(1e-6, fromLength + (toLength - fromLength) * amount);
        poseRotation(endpointRotation, raw);
        // Follow the previous displayed rotation toward the live destination;
        // a moving actor crossing a half turn cannot flip the chosen arc.
        quat.slerpTo(rotation, endpointRotation, amount);
        quat.rotateVec(forward, rotation, 0, 0, -1);
        quat.rotateVec(top, rotation, 0, 1, 0);
        for (let i = 0; i < CAMERA_BLEND_FIELDS.length; i++) {
          const key = CAMERA_BLEND_FIELDS[i];
          // Native mode-entry arcs already start at the displayed eye and
          // preserve their radius. A second position blend would cut the arc.
          shown[key] = nativePosition && i < 3 ? raw[key] : shown[key] + (raw[key] - shown[key]) * amount;
        }
        shown.targetX = shown.eyeX + forward[0] * length;
        shown.targetY = shown.eyeY + forward[1] * length;
        shown.targetZ = shown.eyeZ + forward[2] * length;
        shown.upX = top[0]; shown.upY = top[1]; shown.upZ = top[2]; shown.hasUp = true;
      }
      write(shown);
      checkHead();
      return true;
    };
    const cancel = () => { active = false; restoreHead(); };
    return { capture, begin, restore, apply, cancel, check: checkHead, get active() { return active; } };
  };
  // The visitor's own control, carried from one scene's pilot to the next (#421): which Ooga, the view, combat, the look
  // as an angle from the Ooga's heading, the pitch, zoom and overhead height, the shoulder side and the weapon in hand
  // (0 none, 1 primary, 2 rifle) and its rounds. A pilot made with `carry` keeps it current while it drives an Ooga, so a
  // change in any such scene is what the next one gets; `arrive` reads it. Scenes that restrict the view or the
  // weapons (the games, the poker room, the Timechain rooms) carry nothing, so passing through them changes nothing.
  let carried = null;
  // The visitor's last choice of view in this browser (localStorage VIEW_KEY): carry or combat, the view, the look from
  // the Ooga's heading, pitch, zoom, overhead height, shoulder side and the weapon in hand, never its rounds or a captured
  // cursor, and whether the jetpack was worn where the scene has one (`jetpackStatus`). `remember` keeps it in `chosen`,
  // but not while a game forces combat (`combatOnly`), and it is written when the page hides or closes. A page's first
  // arrival, before anything is carried, comes back in it (`arrive`), the jetpack put back on through the scene's
  // `wearJetpack`. Debug pages neither read nor write it, so fixtures and the suite always start from the default view.
  const VIEW_KEY = "ooga-view", VIEWS = ["first-person", "shoulder", "birds-eye", "orbit"];
  const KEEP_VIEW = !new URLSearchParams(location.search).has("debug");
  // Bird's-eye combat is a game's to offer (`birdsEye`, the ghost hunt's). A debug page's `birdseye=1` offers it in every
  // scene that does not keep it out, for the checks of the overhead camera and the island's cutaway.
  const BIRDS_EYE_FIXTURE = !KEEP_VIEW && new URLSearchParams(location.search).get("birdseye") === "1";
  const chosen = { view: "", combat: false, relYaw: 0, pitch: 0, distance: 0, height: 0, side: 1, held: 0, jet: null };
  const readView = () => {
    let v = null;
    try { v = JSON.parse(localStorage.getItem(VIEW_KEY)); } catch { return null; }
    if (!v || !VIEWS.includes(v.view) || typeof v.combat !== "boolean" || ![v.relYaw, v.pitch, v.distance, v.height].every(Number.isFinite)
      || Math.abs(v.pitch) > Math.PI / 2 || !(v.distance > 0 && v.distance < 1e3) || Math.abs(v.height) > 1e3 || (v.side !== 1 && v.side !== -1) || ![0, 1, 2].includes(v.held)) return null;
    return { name: "", view: v.view, combat: v.combat, focused: false, relYaw: v.relYaw, pitch: v.pitch, distance: v.distance, height: v.height, side: v.side, held: v.held, ammo: NaN, jet: v.jet === true };
  };
  const saved = KEEP_VIEW ? readView() : null;
  if (saved) chosen.jet = saved.jet;
  const saveView = () => {
    if (!chosen.view) return;
    const relYaw = Math.atan2(Math.sin(chosen.relYaw), Math.cos(chosen.relYaw));
    try { localStorage.setItem(VIEW_KEY, JSON.stringify({ ...chosen, relYaw })); } catch { /* Storage may be unavailable. */ }
  };
  if (KEEP_VIEW) {
    window.addEventListener("pagehide", saveView);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") saveView(); });
  }
  const create = (ctx) => {
    // `fly` is a camera-only game's own view (Ooga Mine, whose operators are its game's, not an Ooga the visitor walks):
    // the movement keys move that view. Every scene where the visitor walks an Ooga passes none.
    const { renderer, canvas, camera, hud, presets, dist: [DIST_MIN, DIST_MAX], follow, fly = null, clampTarget, clampCamera, coarse, close = null, ceilingAt = null, mayPossess = null } = ctx;
    // A scene that is first person only (`close.only`): once the eye is entered, no
    // scroll, pinch, mode button, shortcut, Escape or letting go leaves it while the pilot lives.
    const firstOnly = !!(close && close.only);
    const handoff = cameraHandoff(camera, renderer);
    let solvingHandoff = false;
    let crew = null, fx = null, input = null, reticleTarget = null, liveTarget = null, active = true;
    let restoredPose = null;
    // The camera's own target while no Ooga is driven: only between a scene's teardown and its next possession, or
    // where no Ooga may be driven at all. It never moves by itself or on input.
    const freeTarget = { x: 0, y: 0, z: 0 };
    const followTarget = { x: 0, y: 0, z: 0 };
    let frameLift = 0, frameLiftWanted = 0;
    const view = presets[ctx.landing];
    hud.setMapViews?.(presets);
    const orbit = { ...view, tYaw: view.yaw, tPitch: view.pitch, tDist: view.dist, tx: view.target.x, ty: view.target.y, tz: view.target.z };
    let panStrafe = 0, panForward = 0, panClimb = 0, panYaw = view.yaw;
    let closeWanted = false, shoulderView = false, closeMix = 0, closeVelocity = 0, closeRate = CLOSE_RATE, distanceVelocity = 0, closeExitScale = 1, closeCave = null, hiddenHead = null, viewPitch = orbit.pitch;
    let groundView = 0, groundTarget = 0, groundX = 0, groundZ = 0, groundZone = 0, groundValid = false, groundLift = 0, groundEasing = false;
    let groundMoved = 0, stepLift = 0, stepVelocity = 0;
    let sleepingView = false, trailingPitchChosen = false;
    let restOrbitCave = null, restOrbitYaw = 0, restOrbitPitch = 0;
    let lyingView = 0, lyingCave = null, lyingYaw = 0, lyingPitch = 0;
    const sleepForward = new Float64Array(3), sleepUp = new Float64Array(3);
    const sleepCameraUp = { x: 0, y: 1, z: 0 };
    const orbitRotation = quat.create(), headRotation = quat.create(), cameraRotation = quat.create(), releaseRotation = quat.create();
    const entryRoll = quat.create(), inverseRotation = quat.create();
    let releaseMix = 0, closeCameraActive = false;
    let headOrbit = false, exitAngleHold = false, exitBodyX = 0, exitBodyY = 0, exitBodyZ = 0;
    const headOrbitOffset = { x: 0, y: 0, z: 0 };
    // Who hides the driven Ooga's head (BL.scene.hideFromCamera), apart from the handoff's and a doorway's own holds.
    const headOwner = {};
    const headInverse = mat4.create(), headPartMatrix = mat4.create(), headEye = new Float64Array(3), headNear = new Float64Array(3), headBounds = new Float64Array(6);
    const rollingForward = new Float64Array(3), rollingUp = new Float64Array(3), rollingRight = new Float64Array(3), rollingBaseForward = new Float64Array(3);
    const entryPosition = { x: 0, y: 0, z: 0 };
    let entryRebase = false, entryOffsetActive = false;
    const previousEye = { x: 0, y: 0, z: 0 }, eyeVelocity = { x: 0, y: 0, z: 0 }, dollyVelocity = { x: 0, y: 0, z: 0 };
    const previousAnchor = { x: 0, y: 0, z: 0 }, motionAnchor = { x: 0, y: 0, z: 0 }, anchorVelocity = { x: 0, y: 0, z: 0 };
    const DOLLY_HANDOFF = 0.25;
    let eyeMotionValid = false, dollyTime = DOLLY_HANDOFF;
    const carryDollyVelocity = (following = false) => {
      dollyVelocity.x = eyeVelocity.x - (following ? anchorVelocity.x : 0);
      dollyVelocity.y = eyeVelocity.y - (following ? anchorVelocity.y : 0);
      dollyVelocity.z = eyeVelocity.z - (following ? anchorVelocity.z : 0);
      dollyTime = eyeMotionValid ? 0 : DOLLY_HANDOFF;
    };
    const restingView = (cave) => !!cave && (crew.sleeping || cave.camp.seat?.lying);
    const headAnchor = (cave, out) => {
      const p = restingView(cave) && cave.root.quaternion ? cave.sleepHead : cave.root.position;
      out.x = p.x; out.z = p.z;
      out.y = p.y + (p === cave.sleepHead ? 0 : -cave.baseY + cave.headOffset * close.eyeRatio + cave.viewLift);
    };
    const bind = (systems) => {
      crew = systems.crew;
      input = systems.input;
      reticleTarget = systems.reticleTarget || null;
      liveTarget = systems.liveTarget || null;
      sightClear = systems.fireReachable || null;
      cursorClear = systems.cursorReachable || sightClear;
      aimSurface = systems.aimSurface || null;
      systems.aimTarget = aimTarget;
      systems.meleeTarget = meleeTarget;
      systems.onWeaponHit = weaponHit;
      fx = systems.fx;
    };
    const player = () => crew ? crew.player : null;
    const petView = BL.petControl?.create(camera, on => showPet(on));
    // A rider's visible body is above the pet's ground position. Use the same
    // origin for the shoulder camera, its handoff and shots from the carry HUD.
    const riderOrigin = { x: 0, y: 0, z: 0 };
    const bodyOrigin = cave => {
      const p = cave.root.position, offset = cave.root.poseOffset;
      if (!offset) return p;
      riderOrigin.x = p.x + offset.x; riderOrigin.y = p.y + offset.y; riderOrigin.z = p.z + offset.z;
      return riderOrigin;
    };
    const petCamera = () => petView?.active && !(petView.mounted && armed());
    // A third-person pet drive keeps this pilot's orbit: the same angle and zoom, centred on the pet, so the view
    // the Ooga gets back is the one left. `petLast` carries the pet's own step into the centre without lag.
    const petMax = ctx.petMaxDistance ?? DIST_MAX;
    const petAnchor = { x: 0, y: 0, z: 0 }, petLast = { x: 0, y: 0, z: 0 };
    let petFollowing = false;
    // The pet branch takes every pointer before interact.js sees it, so it reads a two-finger pinch itself;
    // its gesture ids are negative, apart from interact.js's wheel ids.
    const petFingerA = { id: -1, x: 0, y: 0, at: 0 }, petFingerB = { id: -1, x: 0, y: 0, at: 0 };
    let petDragX = 0, petDragY = 0, petPinchDist = 0, petPinchGesture = 0, petZoomSpent = null, petTook = false;
    const petPinch = (e) => {
      const a = petFingerA, b = petFingerB;
      const f = a.id === e.pointerId ? a : b.id === e.pointerId ? b : null;
      petDragX = petDragY = 0;
      // A finger already down when the ride began is taken up at its first move, which turns nothing.
      if (e.type === "pointerdown" || !f && e.type === "pointermove" && e.buttons) {
        const free = f || (a.id < 0 ? a : b.id < 0 ? b : null);
        if (free) {
          free.id = e.pointerId; free.x = e.clientX; free.y = e.clientY;
          free.at = e.type === "pointerdown" ? e.timeStamp : -Infinity;
          if (e.type === "pointermove" || e.pointerType === "touch") canvas.setPointerCapture(e.pointerId);
        }
      } else if (f && e.type === "pointermove") {
        f.at = -Infinity;
        petDragX = e.clientX - f.x; petDragY = e.clientY - f.y;
        f.x = e.clientX; f.y = e.clientY;
      } else if (f) f.id = -1;
      if (a.id < 0 || b.id < 0) { petPinchDist = 0; return false; }
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (!petPinchDist) petPinchGesture++;
      else if (d > 0) hooks.onZoom(petPinchDist / d, -petPinchGesture);
      petPinchDist = d;
      return true;
    };
    const stopPet = () => {
      if (!petView?.active) return;
      petView.stop();
      controls.reset();
    };
    const controlTransition = {}, arrivalTransition = {}, arrivalKeep = { relYaw: 0, pitch: 0, distance: 0 };
    let resumeSleepOverhead = false;
    // Carry still owns an orbit. Combat's overhead pointer stays on the upper
    // centreline: vertical input sets its reach, horizontal input turns the view.
    const overheadMin = ctx.birdsEyeMin ?? OVERHEAD_MIN;
    const overheadScrollMin = cave => Math.min(overheadMin, OVERHEAD_HANDOFF * cave.traits.height + cave.baseY);
    // A scene with no follow (the mine) never carries an Ooga, so it never reads this.
    const carryOrbitMin = follow ? Math.max(DIST_MIN, clamp(close ? close.trailingDist : follow.min, follow.min, follow.max)) : DIST_MIN;
    // Where a reset puts a carried Ooga's view: the scene's `follow.view` (pitch, dist), else the shoulder's angle
    // at the trailing distance.
    const carryView = follow && follow.view ? follow.view : { pitch: SHOULDER_PITCH, dist: carryOrbitMin };
    // A driven Ooga can come closer than the free camera. The same distance
    // starts the dolly into the eyes and stops the first gesture back out.
    const carryNear = Math.min(2, DIST_MAX);
    const overheadDefault = ctx.birdsEyeMin ?? Math.max(OVERHEAD_MIN + 1, DIST_MAX * 0.5);
    let overheadActive = false, overheadMix = 0, overheadExit = 0, overheadTime = 0;
    let overheadHeight = overheadDefault, overheadWanted = overheadHeight, overheadVelocity = 0, overheadYaw = 0;
    let overheadTargetYaw = 0, overheadEntryYaw = 0, overheadEntryPitch = 0, overheadEntryRadius = 0, overheadToShoulder = false, overheadNorthUp = false;
    let overheadNorthStartYaw = 0, overheadNorthTime = 0;
    let overheadX = 0, overheadY = 0, overheadPointerMoved = false, overheadCeiling = Infinity;
    const overheadEntry = { x: 0, y: 0, z: 0 }, overheadAim = { x: 0, y: 0, z: 0 };
    const overheadRotation = quat.create(), overheadStartRotation = quat.create(), overheadViewRotation = quat.create();
    // Carry entered from overhead keeps the same root-centred orbit, including
    // its vertical pole. It must not inherit head/portrait framing or a clamp.
    let centeredCarry = false, carryTime = OVERHEAD_TIME, carryStartOrtho = 0, carryStartScale = 0, carryFov = BASE_FOV;
    let carrySelection = false;
    const carrySelectionEye = { x: 0, y: 0, z: 0 }, carrySelectionBody = { x: 0, y: 0, z: 0 };
    const carryStartRotation = quat.create();
    const aimCorrection = quat.create(), aimScreenRay = new Float64Array(3);
    let overheadFov = BASE_FOV, overheadStartOrtho = 0, overheadStartScale = 0;
    const reticle = document.getElementById("weapon-reticle");
    const targetHit = { node: null, owner: null, x: 0, y: 0, z: 0, distance: 0, type: "object" };
    const assistedTargetHit = { node: null, owner: null, x: 0, y: 0, z: 0, distance: 0, type: "object" };
    const assistedTargetScreen = { x: 0, y: 0 }, aimProjection = new Float64Array(3), aimCenter = new Float64Array(3);
    const targetOrigin = { x: 0, y: 0, z: 0 };
    let targetWait = 0, targetPrimary = false, targetActive = false, hitRemaining = 0, hitStrength = 0;
    let combatTooltipCave = null, combatTooltipText = "", combatTooltipNoDot = false;
    let assistedTargetActive = false, assistedTargetInRange = false, assistedTargetClose = false, assistedTargetDistance = Infinity, assistedTargetWait = 0, assistedReticleX = NaN, assistedReticleY = NaN;
    const targetFeedback = (type) => {
      if (reticle.dataset.target !== type) reticle.dataset.target = type;
    };
    const feedbackType = (hit) => {
      if (!hit || !hit.owner) return "none";
      const kind = hit.owner.kind;
      // An NPC ghost track (npc-ghosts.js) is a roster NPC drawn while its player drives a separate body: never a target.
      if ((kind === "clanker" || kind === "caveman") && hit.owner.cave.ghostTrack) return "none";
      if (kind === "clanker" || kind === "agent") return "friendly";
      if (kind === "caveman") return hit.type;
      if (kind === "crate") return "object";
      return reticleTarget ? reticleTarget(hit) : hit.type;
    };
    const cameraTargets = () => ctx.cameraTargets?.() !== false;
    const visualTarget = (owner) => cameraTargets() && owner.cave !== player();
    const setCombatTooltip = (hit) => {
      const owner = hit && hit.owner, gorilla = owner && owner.kind === "clanker";
      const cave = owner && (gorilla || owner.kind === "caveman") ? owner.cave : null;
      // A ghost gorilla shows its online dot, as a ghost Ooga does; a gorilla turning ghost or solid under the
      // crosshair changes the dot without the target changing.
      const noDot = !!gorilla && !cave.ghostTrack;
      if (cave !== combatTooltipCave) combatTooltipText = cave ? gorilla ? `🦍 ${owner.entry.owner.traits.display}` : cave.traits.display : "";
      else if (!cave || noDot === combatTooltipNoDot && !hud.el.tooltip.hidden && hud.el.tooltipText.textContent === combatTooltipText) return;
      combatTooltipCave = cave;
      combatTooltipNoDot = noDot;
      if (cave) hud.tooltip.show(combatTooltipText, 0, 0, cave, noDot);
      else hud.tooltip.hide();
    };
    // A live remote player in front of what the crosshair found, or anywhere along it when it found nothing (the scene's
    // `liveTarget`, which never tests the visitor's own body): the dot turns friendly and the name behind it goes.
    const liveInFront = (ox, oy, oz, dx, dy, dz) => {
      if (!liveTarget) return false;
      const limit = targetActive ? targetHit.distance : 60, live = liveTarget(ox, oy, oz, dx, dy, dz, limit);
      if (targetActive ? !(live < limit) : live === Infinity) return false;
      targetActive = false;
      targetFeedback("friendly");
      setCombatTooltip(null);
      return true;
    };
    const clearFeedback = () => {
      targetWait = hitRemaining = hitStrength = 0;
      targetActive = false;
      setCombatTooltip(null);
      targetFeedback("none");
      if (reticle.dataset.hit !== "none") reticle.dataset.hit = "none";
      reticle.style.removeProperty("--reticle-hit");
    };
    const weaponHit = (source, type) => {
      if (source !== player() || !armed()) return;
      hitRemaining = HIT_TIME;
      hitStrength = 1;
      if (reticle.dataset.hit !== type) reticle.dataset.hit = type;
      reticle.style.setProperty("--reticle-hit", "1");
    };
    const aimEntryBody = { x: 0, y: 0, z: 0 };
    const aimEntry = { x: 0, y: 0, z: 0 };
    const aimEntryRotation = quat.create(), aimLookRotation = quat.create(), aimPanRotation = quat.create();
    const aimForward = new Float64Array(3);
    let aimEntryRadius = 0, aimEntryYaw = 0, aimEntryHeight = 0, aimBodyYaw = 0, aimBodyPitch = 0, aimBodyHeadYaw = 0, aimAtCursor = false, aimPreserveFacing = false;
    let aimWeaponYaw = 0, aimWeaponPitch = 0, overheadWeaponYaw = 0, overheadWeaponPitch = 0;
    let aimScreenX = 0, aimScreenY = 0, aimEntryOrtho = 0;
    const aimPoint = { x: 0, y: 0, z: 0 };
    const cursorItem = { x: 0, y: 0, z: 0 };
    const cursorPoint = { x: 0, y: 0, z: 0 }, cursorRay = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 };
    const cursorView = mat4.create(), cursorUp = { x: 0, y: 1, z: 0 };
    let cursorAim = false, cursorOccluded = false, cursorDirection = false, shoulderSide = SHOULDER_SIDE, shoulderSideTarget = SHOULDER_SIDE;
    let peekTarget = 0, peekMix = 0;
    // `ads` is held by right-click (`mouseAds`) or a pad's LT (`padAds`); letting go of one leaves the other's.
    let aimCave = null, aimMix = 0, aimVelocity = 0, adsMix = 0, ads = false, mouseAds = false, disposed = false;
    let aimLeftAccepted = false, aimLeftFocused = false, aimReleaseEvent = null, attackReleaseBlocked = false;
    let rightDownAt = -Infinity, rightTapAt = -Infinity, rightTravel = 0, rightExitHeld = false;
    // The Ooga whose AK the HUD's button holds the trigger of (full auto until let go), or null.
    let primaryButtonCave = null, triggerButtonCave = null;
    // The weapon held when an attack began ("primary", "secondary"), or "scene" when the
    // scene's own primary action took it (`weapon-attack-down`).
    let attackWith = "";
    // A scene flying a camera of its own with the pilot held (the studio's free camera) still lets the weapon selector
    // and the mode's switch reach the Ooga (`setButtonsHeld`).
    let buttonsHeld = false;
    const setButtonsHeld = (on) => { buttonsHeld = !!on; };
    // The trigger let go of, or a hold ended for it (the Ooga changed, the gun went away, the view was taken).
    const releaseTriggerButton = () => {
      if (triggerButtonCave && crew) crew.setWeaponTrigger(false);
      triggerButtonCave = null;
    };
    const buttonTarget = { x: 0, y: 0, z: 0 };
    let reticleRadius = -1;
    let zoomTilt = false, zoomPitchVelocity = 0, zoomAnchorPitch = 0, zoomAnchorDistance = DIST_MIN;
    let carryExitMode = 0, carryExitBase = 0, carryExitHeight = 0, carryExitVelocity = 0, carryFocusRemaining = 0;
    const stopCarryExit = () => {
      if (!carryExitMode) return;
      carryExitMode = 0;
      carryFocusRemaining = 0;
      orbit.tPitch = orbit.pitch;
      zoomTilt = false;
      zoomPitchVelocity = 0;
    };
    let lockPending = false, lockCancelled = false, aimLocked = false, softAimFocused = false, externalControl = false, externalCamera = false, externalCombat = null, menuOpen = false, unlockedAt = -Infinity;
    let savedPitch = 0, savedDist = 0, savedNear = camera.near, sightClear = null, cursorClear = null, aimSurface = null;
    const weaponViewReady = (cave) => active && !!cave && !cave.health.stunned && !restingView(cave) && (closeWanted || (!cave.camp.seat || cave.camp.seat.allowWeapons) && !cave.bedTravel.mode);
    // Lying in a hammock keeps the view it was lain down in: combat's look and capture carry on, with the weapons parked
    // under the cloth (the crew refuses them on a seat) and a dot for a crosshair (`syncWeaponHud`).
    const lyingLook = (cave) => active && !!cave && !!cave.camp.seat?.lying && !crew.sleeping && !cave.health.stunned;
    // A swivel seat or beanbag can keep combat's camera through the first-person/shoulder
    // handoff without granting permission to equip or fire a weapon.
    const seatCombatReady = (cave) => lyingLook(cave) || active && !!cave && !!cave.camp.seat?.combatView && !crew.sleeping && !cave.health.stunned;
    const restCombat = (cave) => seatCombatReady(cave) && cave.weapon.aiming;
    const shoulderBoomPitch = (pitch) => Math.max(pitch, Math.min(0, pitch + SHOULDER_LEVEL));
    // Level and downward aim lift the eye so the head sits below the
    // crosshair and the band beside it stays clear. Looking up sinks the body
    // in the frame on its own, so the lift eases back before the boom lowers.
    const shoulderLift = (pitch) => {
      const t = clamp(-pitch / SHOULDER_LEVEL, 0, 1);
      return SHOULDER_LIFT + (SHOULDER_LIFT_UP - SHOULDER_LIFT) * t * t * (3 - 2 * t);
    };
    const shoulderDistance = (cave, pitch) => {
      // Keep the feet above the bottom 5% with the head below the crosshair.
      // Looking toward the horizon needs a little more room.
      const height = (cave.headOffset * 0.95 + cave.viewLift) / cave.traits.height + shoulderLift(pitch);
      const margin = 0.9 * Math.tan(BASE_FOV / 2), angle = pitch - shoulderBoomPitch(pitch);
      return Math.max(SHOULDER_DISTANCE, height * (Math.cos(pitch) - margin * Math.sin(pitch)) / (margin * Math.cos(angle) + Math.sin(angle)));
    };
    const armed = () => {
      const cave = player();
      return weaponViewReady(cave) && cave.weapon.aiming || restCombat(cave);
    };
    // Combat goes overhead only where the scene offers it (`birdsEye`, the ghost hunt's while it runs) and does not keep
    // it out (`noOverhead`, Cloud Hopper's). Anywhere else combat keeps to the shoulder and first person: X enters it at
    // the shoulder, nothing leaves the shoulder for overhead, and a double right-click there does nothing.
    const noOverhead = () => !!ctx.noOverhead?.() || !(BIRDS_EYE_FIXTURE || ctx.birdsEye?.());
    // Only combat aims. Carry's first person is the orbit's own dolly into the Ooga's eyes.
    const aimView = () => armed() && (closeWanted || shoulderView);
    const lyingType = (cave) => cave && (closeWanted || closeMix > 0) && cave.root.quaternion
      ? restingView(cave) ? 1 : cave.camp.rolling ? 2 : 0 : 0;
    // The shell's eyes are painted on its curved front. At their midpoint the
    // face reaches the front of the head mesh. Follow its pitch and leg pose
    // in both views, leaving the shoulder and the weapon on the body.
    const shellEye = cave => {
      const head = cave.parts.head;
      BL.scene.updateLocal(cave.root);
      // Ignore a personal cut's turn only for the eye. Mirrors and shadows
      // still need the head to follow the swing, even when hidden from view.
      const turn = cave.primaryCombo && cave.clubSwing === "combo" && !cave.placeClub && head.poseYaw;
      if (turn) head.poseYaw = 0;
      BL.scene.updateLocal(head);
      mat4.multiply(headPartMatrix, cave.root.local, head.local);
      if (turn) {
        head.poseYaw = turn;
        BL.scene.updateLocal(head);
      }
      mat4.transformPoint(headEye, headPartMatrix, 0, cave.traits.shell.eye * cave.traits.height / 16, boundsOf(head.geometry).max[2]);
      return headEye;
    };
    const closeEye = cave => {
      if (BL.crew.shellRig(cave)) return shellEye(cave);
      if (!cave.camp.seat?.beanbag) return null;
      posedHeadFrame(cave);
      return headEye;
    };
    const posedHeadFrame = (cave) => {
      updateWorld(cave.root, cave.root.parent ? cave.root.parent.world : undefined);
      const head = cave.parts.head, bounds = boundsOf(head.geometry), m = head.world;
      mat4.transformPoint(headEye, m, bounds.center[0], bounds.center[1], bounds.max[2] + 0.01);
      let length = Math.hypot(m[0], m[1], m[2]);
      rollingRight[0] = m[0] / length; rollingRight[1] = m[1] / length; rollingRight[2] = m[2] / length;
      length = Math.hypot(m[4], m[5], m[6]);
      rollingUp[0] = m[4] / length; rollingUp[1] = m[5] / length; rollingUp[2] = m[6] / length;
      length = Math.hypot(m[8], m[9], m[10]);
      rollingBaseForward[0] = m[8] / length; rollingBaseForward[1] = m[9] / length; rollingBaseForward[2] = m[10] / length;
    };
    const syncLyingView = (cave) => {
      const type = lyingType(cave);
      if (type === lyingView && cave === lyingCave) return type;
      lyingView = type;
      lyingCave = type ? cave : null;
      lyingYaw = lyingPitch = 0;
      if (!type) return 0;
      posedHeadFrame(cave);
      if (cave.camp.seat?.lying) return type;
      let fx = camera.target.x - camera.position.x, fy = camera.target.y - camera.position.y, fz = camera.target.z - camera.position.z;
      const length = Math.hypot(fx, fy, fz) || 1;
      fx /= length; fy /= length; fz /= length;
      const right = fx * rollingRight[0] + fy * rollingRight[1] + fz * rollingRight[2];
      const up = fx * rollingUp[0] + fy * rollingUp[1] + fz * rollingUp[2];
      const forward = fx * rollingBaseForward[0] + fy * rollingBaseForward[1] + fz * rollingBaseForward[2];
      lyingYaw = clamp(Math.atan2(right, forward), -LYING_YAW_LIMIT, LYING_YAW_LIMIT);
      lyingPitch = clamp(Math.atan2(-up, Math.hypot(right, forward)), -LYING_PITCH_LIMIT, LYING_PITCH_LIMIT);
      return type;
    };
    const moveLyingView = (yaw, pitch) => {
      lyingYaw = clamp(lyingYaw + yaw, -LYING_YAW_LIMIT, LYING_YAW_LIMIT);
      lyingPitch = clamp(lyingPitch + pitch, -LYING_PITCH_LIMIT, LYING_PITCH_LIMIT);
    };
    const applyLyingView = (cave) => {
      posedHeadFrame(cave);
      const cy = Math.cos(lyingYaw), sy = Math.sin(lyingYaw), cp = Math.cos(lyingPitch), sp = Math.sin(lyingPitch);
      const fx = rollingBaseForward[0] * cy + rollingRight[0] * sy;
      const fy = rollingBaseForward[1] * cy + rollingRight[1] * sy;
      const fz = rollingBaseForward[2] * cy + rollingRight[2] * sy;
      rollingForward[0] = fx * cp - rollingUp[0] * sp;
      rollingForward[1] = fy * cp - rollingUp[1] * sp;
      rollingForward[2] = fz * cp - rollingUp[2] * sp;
      sleepCameraUp.x = rollingUp[0] * cp + fx * sp;
      sleepCameraUp.y = rollingUp[1] * cp + fy * sp;
      sleepCameraUp.z = rollingUp[2] * cp + fz * sp;
      viewRotation(headRotation, rollingForward[0], rollingForward[1], rollingForward[2], sleepCameraUp.x, sleepCameraUp.y, sleepCameraUp.z, orbit.yaw);
    };
    const viewMode = () => petCamera() ? (petView.third ? "orbit" : "first-person")
      : !player() ? "detached" : closeWanted ? "first-person" : shoulderView ? "shoulder" : armed() ? "birds-eye" : "orbit";
    // How far a seated Ooga's head follows the view: only as far as the view is its own eyes. Seen from outside it sits
    // looking straight out from the seat (a lying or armed seat looks where it likes).
    const seatedLook = (cave) => cave && cave.camp.seat && !cave.camp.seat.lying && !cave.camp.seat.allowWeapons ? closeMix : 1;
    const birdsEye = () => armed() && !closeWanted && !shoulderView;
    const captureControl = (out) => {
      const cave = player(), overhead = birdsEye();
      out.active = !!cave;
      out.combat = !!cave && cave.weapon.aiming;
      out.view = resumeSleepOverhead ? "birds-eye" : viewMode();
      out.yaw = overhead ? overheadYaw : orbit.yaw;
      out.pitch = overhead ? Math.PI / 2 : orbit.pitch;
      out.distance = overhead ? overheadHeight - cave.baseY : orbit.dist;
      out.height = overhead ? overheadHeight : cave ? camera.position.y - cave.root.position.y + cave.baseY : orbit.dist;
      out.side = shoulderSideTarget < 0 ? -1 : 1;
      out.focused = softAimFocused || document.pointerLockElement === canvas;
      return handoff.capture(out, hiddenHead ? hiddenHead.parts.head : null, hiddenHead ? hiddenHead.root : null);
    };
    const assistedView = () => birdsEye() || overheadExit > 0 && aimAtCursor;
    const carryCursor = BL.cursor.create({ canvas, requestLock: () => lockAim(), unlock: () => unlockAim() });
    const setSoftAimFocus = (active) => {
      softAimFocused = !!active;
      document.body.classList.toggle("aim-cursor-focused", softAimFocused);
      if (softAimFocused) {
        canvas.tabIndex = -1;
        canvas.focus({ preventScroll: true });
      } else if (document.activeElement === canvas) canvas.blur();
    };
    const resetPointer = (preserveZoom = false) => {
      if (input) input.reset(preserveZoom === true);
      controls.clearPointer();
    };
    const clearRightGesture = () => {
      rightDownAt = rightTapAt = -Infinity;
      rightTravel = 0;
      rightExitHeld = false;
    };
    let primaryTaken = false;
    const unlockAim = (preserveZoom = false) => {
      if (externalControl && !disposed) return;
      if (primaryTaken) { primaryTaken = false; ctx.primaryAction(false); }
      lockCancelled = true;
      aimLocked = false;
      unlockedAt = -Infinity;
      clearRightGesture();
      setSoftAimFocus(false);
      ads = false;
      primaryButtonCave = null;
      releaseTriggerButton();
      aimLeftAccepted = aimLeftFocused = false;
      carryCursor.endAim();
      if (crew) {
        const cave = player();
        if (cave) crew.stopBurst(cave);
        crew.releaseSwing(cave, true);
      }
      if (carryCursor.active) {
        carryCursor.stop();
      }
      resetPointer(preserveZoom);
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    };
    const freeCursor = () => {
      if (externalControl || disposed) return false;
      controls.reset();
      if (player()) crew.steer(0, 0, 0, 0, 0);
      unlockAim();
      return true;
    };
    // Another playable actor shares the canvas and controls, but owns its own
    // aim events and pointer lock until it hands the pilot control back. A guided
    // doorway can keep the native camera following while its input stays blocked.
    const setExternalControl = (active, combat = null, followCamera = false) => {
      clearRightGesture();
      if (active) stopPet();
      externalControl = !!active;
      externalCamera = !!active && followCamera;
      externalCombat = active ? combat : null;
      aimLocked = false;
      unlockedAt = -Infinity;
      if (!externalControl) return;
      camera.orthoMix = 0;
      setSoftAimFocus(false);
      ads = false;
      primaryButtonCave = null;
      releaseTriggerButton();
      aimLeftAccepted = aimLeftFocused = false;
      aimReleaseEvent = null;
      carryCursor.stop();
      resetPointer();
    };
    const retireAimLock = () => {
      document.removeEventListener("pointerlockchange", aimLockChanged);
      document.removeEventListener("pointerlockerror", aimLockFailed);
    };
    const aimLockFailed = () => {
      lockPending = false;
      if (externalControl && !disposed) return;
      carryCursor.endAim();
      if (carryCursor.modal) carryCursor.stop();
      if (disposed) retireAimLock();
      if (!disposed && armed()) hud.hint("Mouse capture unavailable");
    };
    const lockAim = () => {
      if (externalControl || menuOpen && !carryCursor.modal || coarse || disposed || !armed()) return;
      lockCancelled = false;
      if (lockPending || document.pointerLockElement === canvas || !canvas.requestPointerLock) return;
      lockPending = true;
      let request;
      try { request = canvas.requestPointerLock(); }
      catch (_) { aimLockFailed(); return; }
      if (request && request.then) request.then(() => {
        lockPending = false;
        if (externalControl && !disposed) return;
        if (disposed || !armed() || lockCancelled) {
          // An old capture can settle after a menu already restored soft
          // mouse-look. Cancel that capture without losing the new focus.
          const restore = !disposed && !menuOpen && armed() && softAimFocused;
          unlockAim();
          if (restore) focusAim();
        }
        if (disposed) retireAimLock();
      }, aimLockFailed);
    };
    const focusAim = (capture = false) => {
      if (externalControl || menuOpen || coarse || disposed || !armed()) return false;
      setSoftAimFocus(true);
      if (capture) lockAim();
      return true;
    };
    // A menu releases mouse-look without changing carry/combat intent. Network
    // transitions can close it without a gesture: soft focus restores the
    // crosshair then, and the next real canvas click takes native lock again.
    const setMenuOpen = (on, restore = true, centeredDialog = null) => {
      if (menuOpen === on) return;
      const centered = on && centeredDialog && !coarse && armed() && (softAimFocused || lockPending || document.pointerLockElement === canvas);
      menuOpen = on;
      if (on) {
        if (centered) {
          // The browser cannot warp a released native pointer. Hand relative motion to
          // the menu pointer at the crosshair instead, with all combat input held.
          controls.reset(); resetPointer(); clearRightGesture();
          ads = mouseAds = false; aimLeftAccepted = aimLeftFocused = false;
          setSoftAimFocus(false);
          if (player()) { crew.stopBurst(player()); crew.releaseSwing(player(), true); }
          carryCursor.startModal(centeredDialog); lockAim();
        } else freeCursor();
        if (player()) { crew.thrust(false); crew.holdRocketJump(false); }
        attackReleaseBlocked = true;
        clearFeedback();
      } else {
        if (carryCursor.modal) carryCursor.stop();
        controls.reset();
        resetPointer();
        if (restore && armed()) focusAim(!!navigator.userActivation?.isActive);
      }
      reticle.hidden = on || !armed();
    };
    const captureAimEntry = (cave) => {
      const p = bodyOrigin(cave), up = camera.up || cursorUp;
      aimEntryOrtho = camera.orthoMix || 0;
      aimEntry.x = camera.position.x; aimEntry.y = camera.position.y; aimEntry.z = camera.position.z;
      aimEntryBody.x = p.x; aimEntryBody.y = p.y; aimEntryBody.z = p.z;
      viewRotation(aimEntryRotation, camera.target.x - aimEntry.x, camera.target.y - aimEntry.y, camera.target.z - aimEntry.z, up.x, up.y, up.z, orbit.yaw);
      aimBodyYaw = cave.root.rotation.y; aimBodyPitch = cave.parts.head.rotation.x;
      aimBodyHeadYaw = cave.parts.head.rotation.y;
      aimWeaponYaw = cave.root.rotation.y + cave.weapon.aimYaw;
      aimWeaponPitch = cave.weapon.aimPitch;
      const x = aimEntry.x - p.x, z = aimEntry.z - p.z;
      const y = aimEntry.y - p.y + cave.baseY - cave.headOffset * 0.95 - cave.viewLift;
      aimEntryRadius = Math.hypot(x, z);
      aimEntryYaw = Math.atan2(x, z);
      aimEntryHeight = y;
    };
    const releaseCursorAim = () => {
      if (!aimAtCursor && !aimPreserveFacing) return;
      aimAtCursor = aimPreserveFacing = false;
      // A new look gesture takes over from the displayed eye and heading.
      // Reusing the old arc origin would jump sideways when its endpoint turns.
      const dx = camera.target.x - camera.position.x, dy = camera.target.y - camera.position.y, dz = camera.target.z - camera.position.z;
      const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(-dy, Math.hypot(dx, dz));
      const changed = Math.abs(Math.atan2(Math.sin(yaw - orbit.yaw), Math.cos(yaw - orbit.yaw))) + Math.abs(pitch - orbit.pitch);
      orbit.yaw = orbit.tYaw = yaw;
      orbit.pitch = orbit.tPitch = pitch;
      if (aimMix === 1 && changed < 1e-4) return;
      captureAimEntry(player());
      carryCursor.rebaseAim();
      aimMix = aimVelocity = 0;
    };
    const syncAim = (preserveZoom = false) => {
      if (externalControl) return;
      const controlled = player(), combat = armed();
      const overhead = birdsEye();
      if (overhead && !overheadActive) { beginOverhead(controlled, resumeSleepOverhead); resumeSleepOverhead = false; }
      else if (!overhead && overheadActive) overheadExit = overheadMix;
      overheadActive = overhead;
      if (!combat) overheadMix = overheadExit = 0;
      reticle.hidden = menuOpen || !combat;
      if (!combat) setCombatTooltip(null);
      if (!overhead && !overheadExit) resetAssist();
      const cursorFocused = softAimFocused || document.pointerLockElement === canvas;
      if (combat && !menuOpen && overhead && !coarse && cursorFocused && (!carryCursor.active || carryCursor.visible)) {
        const rect = canvas.getBoundingClientRect();
        carryCursor.start(rect.left + overheadX * rect.width / renderer.size.width,
          rect.top + overheadY * rect.height / renderer.size.height, false, false);
      } else if (combat && !menuOpen && !overhead && carryCursor.active) { carryCursor.stop(); resetPointer(preserveZoom); }
      if (!combat && (carryCursor.active || softAimFocused || document.pointerLockElement === canvas)) unlockAim(preserveZoom);
      const cave = aimView() ? controlled : null;
      if (cave === aimCave) return;
      clearRightGesture();
      if (carryCursor.active) {
        ads = false;
        if (controlled) crew.stopBurst(controlled);
        crew.releaseSwing(controlled, true);
      } else if (!combat) unlockAim(preserveZoom);
      if (aimCave) {
        camera.near = savedNear;
        const p = aimCave.root.position;
        orbit.tx = p.x; orbit.ty = p.y - aimCave.baseY + follow.y + aimCave.viewLift; orbit.tz = p.z;
        if (!closeWanted) {
          // Rebase the displayed eye around the real follow anchor. A fake
          // focus below it would sink toward the body on the first exit frame.
          const dx = camera.position.x - orbit.tx, dy = camera.position.y - orbit.ty, dz = camera.position.z - orbit.tz;
          orbit.dist = Math.hypot(dx, dy, dz);
          orbit.yaw = Math.atan2(dx, dz);
          const behind = aimCave.root.rotation.y + Math.PI;
          orbit.tYaw = orbit.yaw + Math.atan2(Math.sin(behind - orbit.yaw), Math.cos(behind - orbit.yaw));
          orbit.pitch = Math.atan2(dy, Math.hypot(dx, dz));
          followTarget.x = orbit.tx; followTarget.y = orbit.ty; followTarget.z = orbit.tz;
          orbit.target = followTarget;
          carryExitMode = !overhead && aimCave === player() && weaponViewReady(aimCave)
            ? ceilingAt && ceilingAt(p.x, p.z, p.y - aimCave.baseY, aimCave) < Infinity ? 1 : 2 : 0;
          carryFocusRemaining = carryExitMode ? CARRY_FOCUS_TIME : 0;
          carryExitBase = carryExitHeight = dy;
          carryExitVelocity = 0;
          closeMix = closeVelocity = 0;
          trailingPitchChosen = true;
          distanceVelocity = zoomPitchVelocity = 0;
          orbit.tPitch = Math.max(0.08, savedPitch); orbit.tDist = Math.max(orbit.dist, savedDist);
          viewRotation(cameraRotation, camera.target.x - camera.position.x, camera.target.y - camera.position.y, camera.target.z - camera.position.z, 0, 1, 0, orbit.yaw);
          closeCameraActive = true;
        }
        if (!overhead) aimCave.weapon.aimYaw = 0;
      }
      aimCave = cave;
      clearFeedback();
      reticle.hidden = menuOpen || !combat;
      if (!cave) { peekTarget = peekMix = 0; return; }
      centeredCarry = false;
      carryExitMode = 0;
      carryFocusRemaining = 0;
      savedPitch = orbit.tPitch; savedDist = orbit.tDist; savedNear = camera.near;
      captureAimEntry(cave);
      sleepingView = false;
      const dx = camera.target.x - camera.position.x, dy = camera.target.y - camera.position.y, dz = camera.target.z - camera.position.z;
      // A point beside/under the body cannot be centred from the normal
      // shoulder eye. Keep the character's heading instead of permanently
      // shrinking the sideways offset to reach that point.
      const cursorTooClose = cursorAim && Math.hypot(cursorPoint.x - cave.root.position.x, cursorPoint.z - cave.root.position.z) < SHOULDER_NEAR * cave.traits.height;
      aimPreserveFacing = (cursorOccluded || cursorTooClose) && !closeWanted;
      aimAtCursor = cursorAim && !aimPreserveFacing && !closeWanted;
      orbit.yaw = orbit.tYaw = Math.atan2(-dx, -dz);
      orbit.pitch = orbit.tPitch = closeWanted ? Math.atan2(-dy, Math.hypot(dx, dz)) : SHOULDER_PITCH;
      shoulderSide = shoulderSideTarget = SHOULDER_SIDE;
      if (aimPreserveFacing) {
        // A wall in front of the orbit eye is an obstruction to navigation,
        // not an instruction to turn the character back toward that wall.
        orbit.yaw = orbit.tYaw = aimBodyYaw + aimBodyHeadYaw + Math.PI;
        // A near-body cursor hit keeps the actor's facing, but an overhead
        // exit must retain the displayed viewing angle instead of sinking to its head angle.
        orbit.pitch = orbit.tPitch = overheadExit
          ? clamp(Math.atan2(-dy, Math.hypot(dx, dz)), TRAILING_PITCH[0], TRAILING_PITCH[1]) : aimBodyPitch;
      } else if (cursorDirection) {
        // Empty sky supplies an orientation, not an arbitrary finite point
        // whose parallax would turn the actor during the shoulder handoff.
        const horizontal = Math.hypot(cursorRay.dx, cursorRay.dz);
        orbit.yaw = orbit.tYaw = horizontal > 1e-6 ? Math.atan2(-cursorRay.dx, -cursorRay.dz) : aimBodyYaw + aimBodyHeadYaw + Math.PI;
        orbit.pitch = orbit.tPitch = clamp(Math.atan2(-cursorRay.dy, horizontal), TRAILING_PITCH[0], TRAILING_PITCH[1]);
      } else if (aimAtCursor) {
        const h = cave.traits.height, p = cave.root.position;
        const x = cursorPoint.x - p.x, z = cursorPoint.z - p.z, horizontal = Math.hypot(x, z);
        const side = SHOULDER_SIDE * h;
        if (horizontal > 1e-6) orbit.yaw = orbit.tYaw = Math.atan2(-x, -z) + Math.asin(side / horizontal);
        const forward = Math.sqrt(Math.max(0, horizontal * horizontal - side * side));
        const y = p.y - cave.baseY + cave.headOffset * 0.95 + cave.viewLift - cursorPoint.y;
        // Solve the viewing angle from the safe shoulder eye. Aiming slightly
        // above eye level must not drag the physical boom under the character.
        let low = TRAILING_PITCH[0], high = TRAILING_PITCH[1];
        for (let i = 0; i < 32; i++) {
          const pitch = (low + high) * 0.5, boom = shoulderBoomPitch(pitch), distance = shoulderDistance(cave, pitch) * h;
          const look = Math.atan2(y + shoulderLift(pitch) * h + Math.sin(boom) * distance, forward + Math.cos(boom) * distance);
          if (pitch < look) low = pitch; else high = pitch;
        }
        orbit.pitch = orbit.tPitch = (low + high) * 0.5;
        // Preserve the selected point's screen position while the pointer
        // approaches the reticle. Camera translation and pan share this aim.
        mat4.lookAt(cursorView, camera.position, camera.target, camera.up || cursorUp);
        const rx = cursorPoint.x - camera.position.x, ry = cursorPoint.y - camera.position.y, rz = cursorPoint.z - camera.position.z;
        const depth = mat4.projectionDepth(-(cursorView[2] * rx + cursorView[6] * ry + cursorView[10] * rz), camera.fov, camera.orthoMix, camera.orthoHeight);
        const tangent = Math.tan(camera.fov * 0.5);
        aimScreenX = (cursorView[0] * rx + cursorView[4] * ry + cursorView[8] * rz) / depth / tangent / (renderer.size.width / renderer.size.height);
        aimScreenY = (cursorView[1] * rx + cursorView[5] * ry + cursorView[9] * rz) / depth / tangent;
      }
      cursorAim = cursorOccluded = cursorDirection = false;
      aimMix = aimVelocity = adsMix = zoomPitchVelocity = 0;
      zoomTilt = false;
      // Carry an ongoing inward dolly into shoulder view instead of braking
      // to a stop just because the scroll crossed the camera-mode boundary.
      if (eyeMotionValid) {
        const h = cave.traits.height, sy = Math.sin(orbit.yaw), cy = Math.cos(orbit.yaw), boomPitch = shoulderBoomPitch(orbit.pitch);
        const distance = shoulderDistance(cave, orbit.pitch) * h * (1 - closeMix), side = shoulderSide * h * (1 - closeMix);
        const horizontal = Math.cos(boomPitch) * distance - Math.cos(orbit.pitch) * 0.16 * h * closeMix;
        const endX = sy * horizontal + cy * side, endZ = cy * horizontal - sy * side;
        const endY = Math.sin(boomPitch) * distance + shoulderLift(orbit.pitch) * h * (1 - closeMix);
        const radial = Math.hypot(endX, endZ) - aimEntryRadius;
        const yaw = Math.atan2(Math.sin(Math.atan2(endX, endZ) - aimEntryYaw), Math.cos(Math.atan2(endX, endZ) - aimEntryYaw));
        const es = Math.sin(aimEntryYaw), ec = Math.cos(aimEntryYaw);
        // Carry the incoming velocity along the arc's tangent, not a chord
        // through the character when the new target is off to one side.
        const vx = es * radial + aimEntryRadius * ec * yaw;
        const vy = endY - aimEntryHeight;
        const vz = ec * radial - aimEntryRadius * es * yaw;
        const length2 = vx * vx + vy * vy + vz * vz;
        if (length2 > 1e-8) aimVelocity = clamp(((eyeVelocity.x - anchorVelocity.x) * vx + (eyeVelocity.y - anchorVelocity.y) * vy + (eyeVelocity.z - anchorVelocity.z) * vz) / length2, 0, AIM_ENTRY_RATE);
      }
      headOrbit = exitAngleHold = entryOffsetActive = entryRebase = false;
      releaseMix = 0;
      camera.near = Math.min(savedNear, 0.06);
      hud.tooltip.hide();
    };
    // Resolve the viewing ray on a shot or cursor-directed entry. Bounded
    // bisection reuses terrain/prop sweeps without per-frame geometry scans.
    const pointAlongAim = (out, x, y, z, dx, dy, dz, reach = 60, clear = sightClear, iterations = 12) => {
      let lo = 0, hi = reach;
      if (clear && !clear(x, y, z, x + dx * hi, y + dy * hi, z + dz * hi)) {
        for (let i = 0; i < iterations; i++) {
          const mid = (lo + hi) * 0.5;
          if (clear(x, y, z, x + dx * mid, y + dy * mid, z + dz * mid)) lo = mid;
          else hi = mid;
        }
        hi = lo;
      } else hi = 60;
      out.x = x + dx * hi; out.y = y + dy * hi; out.z = z + dz * hi;
      if (aimSurface) aimSurface(out, x, y, z);
    };
    const spreadRadius = () => renderer.size.height * (SHOT_SPREAD + (ADS_SPREAD - SHOT_SPREAD) * adsMix) / (2 * Math.tan(camera.fov / 2));
    const targetAlongAim = (out, x, y, z, dx, dy, dz) => {
      if (!cameraTargets() || !input || !input.weaponTargets || !input.weaponTargets.ray(targetHit, x, y, z, dx, dy, dz, 60, player())) return false;
      const clear = sightClear || cursorClear, near = Math.max(0, targetHit.distance - 1e-5);
      // The real target must precede scenery padding, especially at grazing
      // angles. Exclude its own shell while keeping intervening cover solid.
      if (clear && !clear(x, y, z, x + dx * near, y + dy * near, z + dz * near, targetHit.node, true)) return false;
      out.x = targetHit.x; out.y = targetHit.y; out.z = targetHit.z;
      return true;
    };
    // The view ray aims, but cover counts only from the muzzle's depth on: a palm or rock
    // between the camera and the Ooga must not stop the aim point behind the gun.
    const aimAlongView = (out, x, y, z, dx, dy, dz) => {
      // The mounted eye looks from below the barrel. A nearby target
      // can be visible there even before the ray reaches muzzle depth.
      if (!petView?.mounted || petView.third) {
        crew.weaponOrigin(targetOrigin, player(), false);
        const skip = Math.max(0, (targetOrigin.x - x) * dx + (targetOrigin.y - y) * dy + (targetOrigin.z - z) * dz);
        x += dx * skip; y += dy * skip; z += dz * skip;
      }
      if (!targetAlongAim(out, x, y, z, dx, dy, dz)) pointAlongAim(out, x, y, z, dx, dy, dz);
    };
    const aimTarget = (out, spread = false) => {
      if (assistedView()) {
        const cave = player();
        crew.weaponOrigin(targetOrigin, cave, false);
        if (assistedTargetActive || overheadExit && aimAtCursor) {
          const point = overheadExit && aimAtCursor ? cursorPoint : assistedTargetHit;
          if (!spread || assistedTargetClose) {
            out.x = point.x; out.y = point.y; out.z = point.z;
            return;
          }
          // Assisted aim belongs to the selected world target, independent of
          // where the detached camera happens to be. Apply the same bounded
          // shot variance around the muzzle-to-target ray.
          let fx = point.x - targetOrigin.x, fy = point.y - targetOrigin.y, fz = point.z - targetOrigin.z;
          const distance = Math.hypot(fx, fy, fz);
          fx /= distance; fy /= distance; fz /= distance;
          const horizontal = Math.hypot(fx, fz);
          const rx = horizontal > 1e-8 ? fz / horizontal : 1, ry = 0, rz = horizontal > 1e-8 ? -fx / horizontal : 0;
          const ux = fy * rz - fz * ry, uy = fz * rx - fx * rz, uz = fx * ry - fy * rx;
          const radius = SHOT_SPREAD * Math.min(AIM_SPREAD_MAX, Math.max(0.35, distance / AIM_SPREAD_NEAR))
            * Math.sqrt(-2 * Math.log(1 - Math.random() * SPREAD_MASS)) / 3;
          const angle = Math.random() * Math.PI * 2;
          const side = Math.cos(angle) * radius, lift = Math.sin(angle) * radius;
          const dx = fx + rx * side + ux * lift, dy = fy + ry * side + uy * lift, dz = fz + rz * side + uz * lift;
          if (!targetAlongAim(out, targetOrigin.x, targetOrigin.y, targetOrigin.z, dx, dy, dz)) {
            pointAlongAim(out, targetOrigin.x, targetOrigin.y, targetOrigin.z, dx, dy, dz);
          }
          return;
        }
        const yaw = cave.root.rotation.y;
        out.x = targetOrigin.x + Math.sin(yaw) * 60;
        out.y = targetOrigin.y;
        out.z = targetOrigin.z + Math.cos(yaw) * 60;
        return;
      }
      if (spread) {
        // A circular Gaussian, truncated at three sigma so the ring bounds
        // the shot cone. Inverse sampling needs two draws and no retry loop.
        const radius = spreadRadius() * Math.sqrt(-2 * Math.log(1 - Math.random() * SPREAD_MASS)) / 3;
        const angle = Math.random() * Math.PI * 2;
        mat4.lookAt(cursorView, camera.position, camera.target, camera.up || cursorUp);
        mat4.rayFromView(cursorRay, cursorView, renderer.size.width, renderer.size.height, camera.fov, camera.position,
          renderer.size.width / 2 + Math.cos(angle) * radius, renderer.size.height / 2 + Math.sin(angle) * radius, camera.orthoMix, camera.orthoHeight);
        aimAlongView(out, cursorRay.ox, cursorRay.oy, cursorRay.oz, cursorRay.dx, cursorRay.dy, cursorRay.dz);
        return;
      }
      const p = camera.position, dx = camera.target.x - p.x, dy = camera.target.y - p.y, dz = camera.target.z - p.z;
      const length = Math.hypot(dx, dy, dz);
      aimAlongView(out, p.x, p.y, p.z, dx / length, dy / length, dz / length);
    };
    const resolveReticleTarget = (out, cave, primary, visual = false) => {
      if (visual && !cameraTargets() || !input || !input.weaponTargets) return false;
      crew.weaponOrigin(targetOrigin, cave, primary);
      const eye = camera.position, dx = camera.target.x - eye.x, dy = camera.target.y - eye.y, dz = camera.target.z - eye.z;
      const length = Math.hypot(dx, dy, dz), reach = visual ? 60 : primary ? crew.meleeReach(cave) : 60;
      const eyeReach = reach + Math.hypot(eye.x - targetOrigin.x, eye.y - targetOrigin.y, eye.z - targetOrigin.z);
      // Visual inspection includes the Ooga's own companion; weapon contacts
      // keep their existing friendly-fire exclusions.
      if (!input.weaponTargets.ray(out, eye.x, eye.y, eye.z, dx / length, dy / length, dz / length, Math.min(60, eyeReach),
        visual ? null : cave, visual ? visualTarget : null, visual)) return false;
      const mx = out.x - targetOrigin.x, my = out.y - targetOrigin.y, mz = out.z - targetOrigin.z;
      const distance = Math.hypot(mx, my, mz), near = Math.max(0, 1 - TARGET_MARGIN / Math.max(distance, TARGET_MARGIN));
      const cameraNear = Math.max(0, out.distance - TARGET_MARGIN) / length;
      const clear = sightClear || cursorClear;
      // Melee contacts keep their weapon reach; visual feedback can inspect
      // interactive targets farther away without changing a released strike.
      return distance <= reach && (!clear || clear(eye.x, eye.y, eye.z, eye.x + dx * cameraNear, eye.y + dy * cameraNear, eye.z + dz * cameraNear, out.node, true))
        && (!clear || clear(targetOrigin.x, targetOrigin.y, targetOrigin.z, targetOrigin.x + mx * near, targetOrigin.y + my * near, targetOrigin.z + mz * near, out.node, true));
    };
    const meleeTarget = (out, cave) => {
      if (cave !== player() || !cave.weapon.primaryEquipped && !cave.weapon.equipped) return false;
      const primary = cave.weapon.primaryEquipped;
      if (!armed()) {
        crew.weaponOrigin(targetOrigin, cave, true);
        const yaw = cave.root.rotation.y;
        return input.weaponTargets.verticalRay(out, targetOrigin.x, targetOrigin.y, targetOrigin.z,
          Math.sin(yaw), Math.cos(yaw), crew.meleeReach(cave), cave, sightClear || cursorClear) && (!primary || out.type === "object");
      }
      if (assistedView()) {
        if (!assistedTargetActive || !(primary ? assistedTargetInRange : assistedMeleeInRange(cave)) || primary && assistedTargetHit.type !== "object") return false;
        Object.assign(out, assistedTargetHit);
        return true;
      }
      return resolveReticleTarget(out, cave, true) && (!primary || out.type === "object");
    };
    const updateFeedback = (cave, dt) => {
      if (solvingHandoff) return;
      if (hitRemaining > 0) {
        hitRemaining = Math.max(0, hitRemaining - dt);
        const strength = Math.round(hitRemaining / HIT_TIME * 100) / 100;
        if (strength !== hitStrength) {
          hitStrength = strength;
          reticle.style.setProperty("--reticle-hit", String(strength));
        }
        if (!hitRemaining) reticle.dataset.hit = "none";
      }
      targetWait -= dt;
      const primary = cave.weapon.primaryEquipped;
      if (targetWait > 0 && primary === targetPrimary) {
        setCombatTooltip(targetActive ? targetHit : null);
        return;
      }
      targetWait = TARGET_INTERVAL;
      targetPrimary = primary;
      if (assistedView()) {
        targetActive = !!(input && input.weaponTargets && input.weaponTargets.ray(targetHit,
          cursorRay.ox, cursorRay.oy, cursorRay.oz, cursorRay.dx, cursorRay.dy, cursorRay.dz, 60, null, visualTarget, true));
        if (targetActive) {
          const clear = sightClear || cursorClear, near = Math.max(0, 1 - TARGET_MARGIN / Math.max(targetHit.distance, TARGET_MARGIN));
          if (clear && !clear(cursorRay.ox, cursorRay.oy, cursorRay.oz,
            cursorRay.ox + (targetHit.x - cursorRay.ox) * near, cursorRay.oy + (targetHit.y - cursorRay.oy) * near,
            cursorRay.oz + (targetHit.z - cursorRay.oz) * near, targetHit.node, true)) targetActive = false;
        }
        if (liveInFront(cursorRay.ox, cursorRay.oy, cursorRay.oz, cursorRay.dx, cursorRay.dy, cursorRay.dz)) return;
        targetFeedback(targetActive ? feedbackType(targetHit) : "none");
        setCombatTooltip(targetActive ? targetHit : null);
        return;
      }
      targetActive = resolveReticleTarget(targetHit, cave, primary, true);
      const eye = camera.position;
      if (cameraTargets() && liveInFront(eye.x, eye.y, eye.z, camera.target.x - eye.x, camera.target.y - eye.y, camera.target.z - eye.z)) return;
      targetFeedback(targetActive ? feedbackType(targetHit) : "none");
      setCombatTooltip(targetActive ? targetHit : null);
    };
    const positionReticle = (x, y) => {
      x = Math.round(x * 100) / 100; y = Math.round(y * 100) / 100;
      if (x !== assistedReticleX) { assistedReticleX = x; reticle.style.left = `${x}px`; }
      if (y !== assistedReticleY) { assistedReticleY = y; reticle.style.top = `${y}px`; }
      if (birdsEye() && carryCursor.active && !carryCursor.visible) {
        carryCursor.placeCanvas(x, y, renderer.size.width, renderer.size.height);
      }
    };
    const syncReticleRadius = () => {
      const radius = Math.round(spreadRadius() * 100) / 100;
      if (radius !== reticleRadius) {
        reticleRadius = radius;
        reticle.style.setProperty("--reticle-radius", `${radius}px`);
      }
    };
    const resetAssist = () => {
      assistedTargetActive = assistedTargetInRange = assistedTargetClose = false;
      assistedTargetDistance = Infinity;
      assistedTargetWait = 0;
      // The HUD survives scene visits; its offset may belong to the previous
      // pilot even when this visit has never positioned the overhead reticle.
      if (!Number.isNaN(assistedReticleX) || reticle.style.left || reticle.style.top) {
        assistedReticleX = assistedReticleY = NaN;
        reticle.style.removeProperty("left");
        reticle.style.removeProperty("top");
      }
      if (reticle.dataset.close !== "false") reticle.dataset.close = "false";
      if (reticle.dataset.occluded !== "false") reticle.dataset.occluded = "false";
    };
    const autoTarget = (owner, node) => cameraTargets() && !!(owner && (owner.kind === "caveman" || owner.kind === "room-sign"
      || owner.kind === "prop" && AUTO_AIM_PROPS.has(owner.prop)
      || owner.kind === "halloween" && owner.role !== "herald" && owner.active) || node && node.mirror); // HALLOWEEN: halloween
    const centerTarget = (hit) => {
      const owner = hit.owner, node = hit.node;
      if (!owner || !node) return;
      if (owner.kind === "caveman") {
        const target = owner.cave, p = target.root.position;
        hit.x = p.x; hit.y = p.y - target.baseY + target.bodyHeight * 0.5; hit.z = p.z;
        return;
      }
      const bounds = boundsOf(node.geometry);
      mat4.transformPoint(aimCenter, node.world, (bounds.min[0] + bounds.max[0]) * 0.5,
        (bounds.min[1] + bounds.max[1]) * 0.5, (bounds.min[2] + bounds.max[2]) * 0.5);
      hit.x = aimCenter[0]; hit.y = aimCenter[1]; hit.z = aimCenter[2];
    };
    const assistedMeleeInRange = (cave) => {
      crew.weaponOrigin(targetOrigin, cave, true);
      const dx = assistedTargetHit.x - targetOrigin.x, dy = assistedTargetHit.y - targetOrigin.y, dz = assistedTargetHit.z - targetOrigin.z;
      const distance = Math.hypot(dx, dy, dz);
      if (distance > crew.meleeReach(cave)) return false;
      const clear = sightClear || cursorClear, near = Math.max(0, 1 - TARGET_MARGIN / Math.max(distance, TARGET_MARGIN));
      return !clear || clear(targetOrigin.x, targetOrigin.y, targetOrigin.z,
        targetOrigin.x + dx * near, targetOrigin.y + dy * near, targetOrigin.z + dz * near, assistedTargetHit.node, true);
    };
    const sameLevelTarget = (owner, node) => {
      if (!autoTarget(owner, node)) return false;
      const cave = player(), feet = cave.root.position.y - cave.baseY - cave.hop;
      if (owner && owner.cave) {
        const other = owner.cave;
        const floor = other.root.position.y - other.baseY - (other.hop || 0);
        return floor >= feet - 0.7 && floor < overheadCeiling - 0.2;
      }
      const bounds = boundsOf(node.geometry), m = node.world;
      const y = m[1] * bounds.center[0] + m[5] * bounds.center[1] + m[9] * bounds.center[2] + m[13];
      return y >= feet - 0.4 && y < overheadCeiling;
    };
    const projectAim = (point) => {
      mat4.lookAt(cursorView, camera.position, camera.target, camera.up || cursorUp);
      mat4.transformPoint(aimProjection, cursorView, point.x, point.y, point.z);
      if (-aimProjection[2] <= 0.01) return false;
      const depth = mat4.projectionDepth(-aimProjection[2], camera.fov, camera.orthoMix, camera.orthoHeight), focal = renderer.size.height / (2 * Math.tan(camera.fov / 2));
      assistedTargetScreen.x = renderer.size.width / 2 + aimProjection[0] * focal / depth;
      assistedTargetScreen.y = renderer.size.height / 2 - aimProjection[1] * focal / depth;
      return true;
    };
    const beginOverhead = (cave, preserve = false, preserveNorth = false) => {
      const p = cave.root.position, up = camera.up || cursorUp;
      overheadWeaponYaw = cave.root.rotation.y + cave.weapon.aimYaw;
      overheadWeaponPitch = cave.weapon.aimPitch;
      // North-up is a deliberate N-key state, not a sticky default inherited
      // by the next live entry from orbit or shoulder view. Replays opt in by
      // restoring their recorded lock before resuming the held pose.
      if (!preserveNorth) overheadNorthUp = false;
      overheadEntry.x = camera.position.x - p.x;
      overheadEntry.y = camera.position.y - p.y;
      overheadEntry.z = camera.position.z - p.z;
      viewRotation(overheadStartRotation, camera.target.x - camera.position.x, camera.target.y - camera.position.y,
        camera.target.z - camera.position.z, up.x, up.y, up.z, orbit.yaw);
      overheadEntryRadius = Math.hypot(overheadEntry.x, overheadEntry.y, overheadEntry.z);
      overheadEntryPitch = Math.atan2(overheadEntry.y, Math.hypot(overheadEntry.x, overheadEntry.z));
      overheadEntryYaw = Math.hypot(overheadEntry.x, overheadEntry.z) > 1e-7 ? Math.atan2(overheadEntry.x, overheadEntry.z) : orbit.yaw;
      overheadYaw = orbit.yaw;
      overheadNorthStartYaw = overheadYaw; overheadNorthTime = 0;
      overheadTargetYaw = overheadNorthUp
        ? overheadYaw + Math.atan2(Math.sin(-overheadYaw), Math.cos(-overheadYaw))
        : overheadYaw;
      viewRotation(overheadRotation, 0, -1, 0, -Math.sin(overheadYaw), 0, -Math.cos(overheadYaw), overheadYaw);
      overheadHeight = overheadWanted = preserve ? overheadEntryRadius + cave.baseY : overheadDefault;
      overheadVelocity = 0;
      overheadTime = overheadMix = overheadExit = 0;
      overheadFov = camera.fov;
      overheadStartOrtho = camera.orthoMix || 0;
      overheadStartScale = camera.orthoHeight || 0;
      overheadPointerMoved = preserve;
      overheadToShoulder = centeredCarry = false;
      overheadX = renderer.size.width / 2; overheadY = renderer.size.height / 2;
      if (preserve) {
        const rect = canvas.getBoundingClientRect();
        overheadY = clamp((carryCursor.y - rect.top) * renderer.size.height / rect.height, 0, renderer.size.height / 2);
        positionReticle(overheadX, overheadY);
      }
      const dx = camera.target.x - camera.position.x, dy = camera.target.y - camera.position.y, dz = camera.target.z - camera.position.z;
      const length = Math.hypot(dx, dy, dz);
      if (!targetAlongAim(overheadAim, camera.position.x, camera.position.y, camera.position.z, dx / length, dy / length, dz / length)) {
        const distance = dy < -1e-5 ? (p.y - cave.baseY - camera.position.y) / dy : 60 / length;
        overheadAim.x = camera.position.x + dx * distance;
        overheadAim.y = camera.position.y + dy * distance;
        overheadAim.z = camera.position.z + dz * distance;
      }
      closeMix = closeVelocity = 0;
      restoreHead();
    };
    const moveOverheadPointer = (dx, dy) => {
      if (!dx && !dy) return;
      // Resume from the visible edge, not the retained target's off-screen
      // projection, so a small inward movement immediately takes over.
      overheadPointerMoved = true;
      const halfHeight = renderer.size.height / 2;
      overheadX = renderer.size.width / 2;
      overheadY = clamp(overheadY + dy, 0, halfHeight);
      if (dx) {
        // Turn toward the pixel the mouse would have reached. Keep a finite
        // lever arm near the Ooga so crossing the centre cannot flip the view.
        const reach = Math.max(AIM_RETICLE_RADIUS, halfHeight * 0.2, halfHeight - overheadY);
        overheadTargetYaw -= Math.atan2(dx, reach);
        overheadNorthUp = false;
      }
      assistedTargetWait = 0;
    };
    const overheadRay = (cave, x, y) => {
      // Hop is measured from support, which can switch to the abyss floor
      // before the body falls. Aim and cut planes follow the actual body.
      const feet = cave.root.position.y - cave.baseY;
      overheadCeiling = ctx.birdsEyeCeiling ? ctx.birdsEyeCeiling(cave) : feet + (cave.visualHeight ?? cave.bodyHeight) + 0.4;
      mat4.lookAt(cursorView, camera.position, camera.target, camera.up || cursorUp);
      mat4.rayFromView(cursorRay, cursorView, renderer.size.width, renderer.size.height, camera.fov, camera.position, x, y, camera.orthoMix, camera.orthoHeight);
      // Roofs above the revealed level must not steal either the zoom anchor
      // or the assisted target. Both queries start at the same cut plane.
      const skip = cursorRay.dy < -1e-5 ? Math.max(0, (overheadCeiling - cursorRay.oy) / cursorRay.dy) : 0;
      cursorRay.ox += cursorRay.dx * skip; cursorRay.oy += cursorRay.dy * skip; cursorRay.oz += cursorRay.dz * skip;
    };
    const anchorOverheadPointer = (cave) => {
      if (!overheadPointerMoved) return;
      // Capture the actual pixel hit once, even if the wheel arrives before
      // the next aim update. Assisted hits are throttled and centred on items.
      overheadRay(cave, overheadX, overheadY);
      pointAlongAim(overheadAim, cursorRay.ox, cursorRay.oy, cursorRay.oz, cursorRay.dx, cursorRay.dy, cursorRay.dz,
        DIST_MAX * 2, cursorClear, 18);
      const reach = Math.hypot(overheadAim.x - cursorRay.ox, overheadAim.y - cursorRay.oy, overheadAim.z - cursorRay.oz);
      if (input && input.weaponTargets && input.weaponTargets.ray(targetHit,
        cursorRay.ox, cursorRay.oy, cursorRay.oz, cursorRay.dx, cursorRay.dy, cursorRay.dz, reach + 0.01, cave, sameLevelTarget)) {
        overheadAim.x = targetHit.x; overheadAim.y = targetHit.y; overheadAim.z = targetHit.z;
      }
      overheadPointerMoved = false;
      assistedTargetWait = 0;
    };
    const updateBirdsEyeAim = (cave, dt) => {
      if (solvingHandoff) return;
      const p = cave.root.position, feet = p.y - cave.baseY;
      const halfWidth = renderer.size.width / 2, halfHeight = renderer.size.height / 2;
      overheadX = halfWidth;
      overheadY = clamp(overheadY, 0, halfHeight);
      let rayY = overheadY;
      const projected = overheadPointerMoved || projectAim(overheadAim);
      if (!overheadPointerMoved) {
        const margin = Math.min(AIM_RETICLE_RADIUS, halfHeight / 2);
        rayY = projected ? Math.min(halfHeight, assistedTargetScreen.y) : 0;
        // Zoom retains the full forward projection beyond the top edge, so
        // zooming back out finds the same point. Neither display nor picking
        // may drift sideways or behind the Ooga as it walks or the view turns.
        overheadY = clamp(rayY, margin, halfHeight);
      }
      // Refresh the revealed floor even while an anchor has no forward ray;
      // the query below remains disabled until that anchor returns in front.
      overheadRay(cave, overheadX, rayY);
      if (projected && cursorRay.dy < -1e-5) {
        const floor = overheadPointerMoved ? feet : overheadAim.y;
        const distance = Math.max(0, (floor - cursorRay.oy) / cursorRay.dy);
        overheadAim.x = cursorRay.ox + cursorRay.dx * distance;
        overheadAim.y = floor;
        overheadAim.z = cursorRay.oz + cursorRay.dz * distance;
      }
      assistedTargetWait -= dt;
      if (!projected) {
        assistedTargetActive = false;
        assistedTargetWait = 0;
      } else if (assistedTargetWait <= 0) {
        assistedTargetWait = TARGET_INTERVAL;
        assistedTargetActive = !!(input && input.weaponTargets && input.weaponTargets.ray(assistedTargetHit,
          cursorRay.ox, cursorRay.oy, cursorRay.oz, cursorRay.dx, cursorRay.dy, cursorRay.dz, DIST_MAX * 2, cave, sameLevelTarget));
        if (!assistedTargetActive && input && input.weaponTargets) {
          const dx = overheadAim.x - p.x, dz = overheadAim.z - p.z, distance = Math.hypot(dx, dz);
          if (distance > 0.05) assistedTargetActive = input.weaponTargets.verticalRay(assistedTargetHit,
            p.x, feet + cave.bodyHeight * 0.5, p.z, dx / distance, dz / distance,
            Math.min(60, distance + 0.7), cave, sightClear || cursorClear, sameLevelTarget);
        }
        if (assistedTargetActive) {
          centerTarget(assistedTargetHit);
          const clear = sightClear || cursorClear;
          crew.weaponOrigin(targetOrigin, cave, false);
          if (clear && !clear(targetOrigin.x, targetOrigin.y, targetOrigin.z,
            assistedTargetHit.x, assistedTargetHit.y, assistedTargetHit.z, assistedTargetHit.node, true)) assistedTargetActive = false;
        }
      }
      const point = assistedTargetActive ? assistedTargetHit : overheadAim;
      const dx = point.x - p.x, dz = point.z - p.z;
      let pitch = 0;
      if (assistedTargetActive) {
        const dy = point.y - p.y - cave.traits.height * 0.45;
        assistedTargetDistance = Math.hypot(dx, dy, dz);
        assistedTargetInRange = !cave.weapon.primaryEquipped || assistedMeleeInRange(cave);
        assistedTargetClose = assistedTargetInRange && assistedTargetDistance <= cave.traits.height * AIM_CLOSE_HIT;
        pitch = -Math.atan2(dy, Math.hypot(dx, dz));
      } else {
        assistedTargetInRange = assistedTargetClose = false;
        assistedTargetDistance = Infinity;
      }
      if (Math.hypot(dx, dz) > 0.05 && !cave.camp.seat?.lying) {
        const turn = Math.atan2(Math.sin(Math.atan2(dx, dz) - cave.root.rotation.y), Math.cos(Math.atan2(dx, dz) - cave.root.rotation.y));
        crew.look(cave.root.rotation.y + turn * (1 - Math.exp(-20 * dt)), pitch, seatedLook(cave));
      }
      const weaponTurn = Math.atan2(Math.sin(cave.root.rotation.y - overheadWeaponYaw), Math.cos(cave.root.rotation.y - overheadWeaponYaw));
      const weaponYaw = overheadWeaponYaw + weaponTurn * overheadMix - cave.root.rotation.y;
      cave.weapon.aimYaw = Math.atan2(Math.sin(weaponYaw), Math.cos(weaponYaw));
      cave.weapon.aimPitch = overheadWeaponPitch + (pitch - overheadWeaponPitch) * overheadMix;
      crew.poseWeapon(cave);
      // Assistance may choose an item's centre, but never move the pointer.
      const visible = !overheadPointerMoved || projectAim(point);
      positionReticle(overheadX, overheadY);
      if (reticle.dataset.close !== "false") reticle.dataset.close = "false";
      if (reticle.dataset.occluded !== String(!visible)) reticle.dataset.occluded = String(!visible);
      if (reticleRadius !== AIM_RETICLE_RADIUS) {
        reticleRadius = AIM_RETICLE_RADIUS;
        reticle.style.setProperty("--reticle-radius", `${AIM_RETICLE_RADIUS}px`);
      }
      updateFeedback(cave, dt);
    };
    const setOverheadProjection = (cave, mix) => {
      const p = cave.root.position;
      camera.orthoMix = mix;
      // Match scale at the character, even when entering from a horizontal
      // orbit: a ray/floor intersection has unbounded depth near the horizon.
      const dx = camera.target.x - camera.position.x, dy = camera.target.y - camera.position.y, dz = camera.target.z - camera.position.z;
      const depth = ((p.x - camera.position.x) * dx + (p.y - camera.position.y) * dy + (p.z - camera.position.z) * dz) / Math.max(1e-9, Math.hypot(dx, dy, dz));
      camera.orthoHeight = 2 * Math.tan(camera.fov / 2) * Math.max(camera.near, depth);
    };
    const updateOverhead = (cave, dt) => {
      syncJetpackHud(); syncWeaponHud();
      crew.elevate(0);
      overheadTime = Math.min(OVERHEAD_TIME, overheadTime + dt);
      const t = overheadTime / OVERHEAD_TIME;
      overheadMix = t * t * (3 - 2 * t);
      if (overheadNorthUp) {
        // A finite shortest-arc trajectory starts and stops with zero velocity
        // and acceleration. Even a half turn stays below 0.25 rad per 60 Hz
        // frame, and reaches exact north before the replay settling deadline.
        overheadNorthTime = Math.min(OVERHEAD_NORTH_TIME, overheadNorthTime + dt);
        overheadYaw = overheadNorthStartYaw + (overheadTargetYaw - overheadNorthStartYaw)
          * overheadNorthEase(overheadNorthTime / OVERHEAD_NORTH_TIME);
      } else {
        overheadYaw = damp(overheadYaw, overheadTargetYaw, 14, dt);
        overheadNorthStartYaw = overheadYaw; overheadNorthTime = 0;
      }
      viewRotation(overheadRotation, 0, -1, 0, -Math.sin(overheadYaw), 0, -Math.cos(overheadYaw), overheadYaw);
      const delta = overheadHeight - overheadWanted;
      // A full-height wheel jump should not spend almost a second approaching
      // the shoulder boundary. Retain the gentle small-step spring, but raise
      // its critical rate with travel so large deltas finish promptly.
      const travel = clamp(Math.abs(delta) / Math.max(1, DIST_MAX - overheadMin), 0, 1);
      const zoomRate = OVERHEAD_ZOOM_RATE + (OVERHEAD_ZOOM_FAST - OVERHEAD_ZOOM_RATE) * Math.sqrt(travel);
      const impulse = (overheadVelocity + zoomRate * delta) * dt;
      const decay = Math.exp(-zoomRate * dt);
      const nextHeight = overheadWanted + (delta + impulse) * decay;
      // Close overhead entry permits a much longer dolly than the old minimum.
      // Bound each step without slowing the final approach to shoulder.
      overheadHeight += clamp(nextHeight - overheadHeight, -240 * dt, 240 * dt);
      overheadVelocity = (overheadVelocity - zoomRate * impulse) * decay;
      if (Math.abs(overheadHeight - overheadWanted) < 0.001 && Math.abs(overheadVelocity) < 0.01) {
        overheadHeight = overheadWanted; overheadVelocity = 0;
      }
      const p = cave.root.position, remaining = 1 - overheadMix;
      // Travel on the sphere, not its chord, so toggling X never changes the
      // distance to the character. Scroll entry may still dolly to its height.
      const radius = overheadEntryRadius * remaining + (overheadHeight - cave.baseY) * overheadMix;
      const pitch = overheadEntryPitch + (Math.PI / 2 - overheadEntryPitch) * overheadMix;
      const horizontal = Math.cos(pitch) * radius;
      camera.position.x = p.x + Math.sin(overheadEntryYaw) * horizontal;
      camera.position.y = p.y + Math.sin(pitch) * radius;
      camera.position.z = p.z + Math.cos(overheadEntryYaw) * horizontal;
      overheadViewRotation.set(overheadStartRotation);
      quat.slerpTo(overheadViewRotation, overheadRotation, overheadMix);
      quat.rotateVec(aimForward, overheadViewRotation, 0, 0, -1);
      quat.rotateVec(sleepUp, overheadViewRotation, 0, 1, 0);
      camera.target.x = camera.position.x + aimForward[0] * CLOSE_LOOK_DIST;
      camera.target.y = camera.position.y + aimForward[1] * CLOSE_LOOK_DIST;
      camera.target.z = camera.position.z + aimForward[2] * CLOSE_LOOK_DIST;
      sleepCameraUp.x = sleepUp[0]; sleepCameraUp.y = sleepUp[1]; sleepCameraUp.z = sleepUp[2];
      camera.up = sleepCameraUp;
      camera.fov = overheadFov;
      camera.near = savedNear;
      if (ctx.observeOrbit) ctx.observeOrbit(camera.position, dt);
      setOverheadProjection(cave, overheadStartOrtho + (1 - overheadStartOrtho) * overheadMix);
      if (overheadStartOrtho) camera.orthoHeight = overheadStartScale * remaining + camera.orthoHeight * overheadMix;
      orbit.tx = p.x; orbit.ty = p.y; orbit.tz = p.z;
      updateBirdsEyeAim(cave, dt);
      eyeMotionValid = false;
      if (overheadToShoulder) {
        headAnchor(cave, aimPoint);
        // Calibrate at floor zero, then compare relative to this head. The
        // same clearance follows floors, props, hills and a falling body.
        const headHeight = cave.headOffset * close.eyeRatio + cave.viewLift;
        if (camera.position.y - aimPoint.y <= overheadScrollMin(cave) - headHeight + 0.08) shooterView(true, null, null, true);
      }
    };
    const beginCenteredCarry = (cave) => {
      carrySelection = false;
      const p = cave.root.position, up = camera.up || cursorUp;
      const dx = camera.position.x - p.x, dy = camera.position.y - p.y, dz = camera.position.z - p.z;
      orbit.dist = orbit.tDist = Math.hypot(dx, dy, dz);
      orbit.yaw = orbit.tYaw = Math.hypot(dx, dz) > 1e-7 ? Math.atan2(dx, dz) : overheadYaw;
      orbit.pitch = orbit.tPitch = Math.atan2(dy, Math.hypot(dx, dz));
      if (orbit.dist < 1e-6) { orbit.dist = orbit.tDist = 1e-6; orbit.pitch = orbit.tPitch = Math.PI / 2; }
      viewRotation(carryStartRotation, camera.target.x - camera.position.x, camera.target.y - camera.position.y,
        camera.target.z - camera.position.z, up.x, up.y, up.z, orbit.yaw);
      carryTime = 0;
      carryStartOrtho = camera.orthoMix || 0;
      carryStartScale = camera.orthoHeight || 0;
      carryFov = camera.fov;
      orbit.target = followTarget;
      followTarget.x = orbit.tx = p.x; followTarget.y = orbit.ty = p.y; followTarget.z = orbit.tz = p.z;
      headAnchor(cave, aimPoint);
      headOrbitOffset.x = p.x - aimPoint.x; headOrbitOffset.y = p.y - aimPoint.y; headOrbitOffset.z = p.z - aimPoint.z;
      headOrbit = exitAngleHold = trailingPitchChosen = centeredCarry = true;
      exitBodyX = p.x; exitBodyY = p.y; exitBodyZ = p.z;
      carryExitMode = carryFocusRemaining = 0;
      distanceVelocity = zoomPitchVelocity = 0;
      zoomTilt = closeCameraActive = false;
    };
    const endCenteredCarry = () => {
      if (!centeredCarry) return;
      // Ordinary orbit uses world-up, which cannot represent the exact pole.
      orbit.pitch = clamp(orbit.pitch, TRAILING_PITCH[0], TRAILING_PITCH[1]);
      orbit.tPitch = clamp(orbit.tPitch, TRAILING_PITCH[0], TRAILING_PITCH[1]);
      centeredCarry = false;
      carrySelection = false;
    };
    const trackGround = (cave, fixedFollow) => {
      const p = cave.root.position, ground = p.y - cave.baseY - cave.hop;
      const zone = close.zone ? close.zone() : 0;
      groundMoved = Math.hypot(p.x - groundX, p.z - groundZ);
      const airborne = cave.hop > 0.001 || Math.abs(cave.hopV) > 0.001 || !!cave.jet && cave.jet.thrust;
      const reset = fixedFollow || !groundValid || airborne || zone !== groundZone || groundMoved > CLOSE_TELEPORT || Math.abs(ground - groundTarget) > close.maxStep + 1e-6;
      groundX = p.x; groundZ = p.z; groundZone = zone;
      groundTarget = ground;
      groundValid = true;
      groundEasing = !airborne;
      return reset;
    };
    // The hub's centred and shoulder views follow the root directly. Cancel just
    // the change of floor under a walking Ooga, then ease that offset to zero.
    // Keep the real root for replay, weapon poses and contact with the ground.
    const stepCamera = (cave, dt) => {
      if (!close?.visualGroundAt) return 0;
      const previous = groundTarget;
      const fixed = ctx.fixedFollow?.() || closeMix === 1 || petView?.mounted || crew.sleeping
        || cave.camp.seat || cave.camp.rolling || cave.ladder?.plane || cave.grabbedBy;
      if (trackGround(cave, fixed)) {
        stepLift = stepVelocity = 0;
      } else if (groundMoved > 1e-6) stepLift += previous - groundTarget;
      if (stepLift || stepVelocity) {
        const decay = Math.exp(-STEP_CAMERA_RATE * dt), impulse = (stepVelocity + STEP_CAMERA_RATE * stepLift) * dt;
        stepLift = (stepLift + impulse) * decay;
        stepVelocity = (stepVelocity - STEP_CAMERA_RATE * impulse) * decay;
        if (Math.abs(stepLift) < 1e-5 && Math.abs(stepVelocity) < 1e-4) stepLift = stepVelocity = 0;
      }
      groundValid = !fixed && groundEasing;
      groundLift = 0;
      groundView = groundTarget;
      return stepLift;
    };
    const updateCenteredCarry = (cave, dt) => {
      syncJetpackHud(); syncWeaponHud();
      if (!crew.sleeping) crew.elevate(0);
      const p = cave.root.position;
      if (carrySelection && (trailingViewInput || trailingZoomInput || p.x !== carrySelectionBody.x
        || p.y !== carrySelectionBody.y || p.z !== carrySelectionBody.z)) carrySelection = false;
      carryTime = Math.min(OVERHEAD_TIME, carryTime + dt);
      const t = carryTime / OVERHEAD_TIME, mix = t * t * (3 - 2 * t);
      orbit.yaw = damp(orbit.yaw, orbit.tYaw, 14, dt);
      orbit.pitch = damp(orbit.pitch, orbit.tPitch, 14, dt);
      const delta = orbit.dist - orbit.tDist, impulse = (distanceVelocity + OVERHEAD_ZOOM_RATE * delta) * dt;
      const decay = Math.exp(-OVERHEAD_ZOOM_RATE * dt);
      orbit.dist = orbit.tDist + (delta + impulse) * decay;
      distanceVelocity = (distanceVelocity - OVERHEAD_ZOOM_RATE * impulse) * decay;
      const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch), sy = Math.sin(orbit.yaw), cy = Math.cos(orbit.yaw);
      followTarget.x = orbit.tx = p.x; followTarget.y = orbit.ty = p.y; followTarget.z = orbit.tz = p.z;
      camera.position.x = p.x + sy * cp * orbit.dist;
      camera.position.y = p.y + sp * orbit.dist + stepCamera(cave, dt);
      camera.position.z = p.z + cy * cp * orbit.dist;
      viewRotation(overheadRotation, -sy * cp, -sp, -cy * cp, -sy * sp, cp, -cy * sp, orbit.yaw);
      overheadViewRotation.set(carryStartRotation);
      quat.slerpTo(overheadViewRotation, overheadRotation, mix);
      quat.rotateVec(aimForward, overheadViewRotation, 0, 0, -1);
      quat.rotateVec(sleepUp, overheadViewRotation, 0, 1, 0);
      camera.target.x = camera.position.x + aimForward[0] * CLOSE_LOOK_DIST;
      camera.target.y = camera.position.y + aimForward[1] * CLOSE_LOOK_DIST;
      camera.target.z = camera.position.z + aimForward[2] * CLOSE_LOOK_DIST;
      if (carrySelection) {
        camera.position.x = carrySelectionEye.x; camera.position.y = carrySelectionEye.y; camera.position.z = carrySelectionEye.z;
        camera.target.x = p.x; camera.target.y = p.y; camera.target.z = p.z;
        if (Math.hypot(camera.target.x - camera.position.x, camera.target.y - camera.position.y, camera.target.z - camera.position.z) < 1e-6) camera.target.y -= 1e-6;
      }
      sleepCameraUp.x = sleepUp[0]; sleepCameraUp.y = sleepUp[1]; sleepCameraUp.z = sleepUp[2];
      camera.up = sleepCameraUp;
      camera.fov = carryFov; camera.near = savedNear;
      if (ctx.observeOrbit) {
        if (!carrySelection) ctx.observeOrbit(camera.position, dt);
      } else if (!externalControl) {
        // Restored carry views still belong inside the scene, including the
        // stationary selection held just after arrival. Keep their look and
        // requested zoom while moving both eye and target clear of the walls.
        const x = camera.position.x, y = camera.position.y, z = camera.position.z;
        clampCamera(camera.position, 0, undefined, false, dt);
        camera.target.x += camera.position.x - x;
        camera.target.y += camera.position.y - y;
        camera.target.z += camera.position.z - z;
      }
      setOverheadProjection(cave, carryStartOrtho * (1 - mix));
      camera.orthoHeight = carryStartScale * (1 - mix) + camera.orthoHeight * mix;
      syncHeadVisibility(cave);
      trailingViewInput = trailingZoomInput = false;
      eyeMotionValid = false;
    };
    const aimMouseMove = (e) => {
      if (petCamera()) return;
      if (externalControl || menuOpen || !armed() || document.pointerLockElement !== canvas && (!softAimFocused || e.target !== canvas)) return;
      if (e.movementX || e.movementY) resumePose();
      if (birdsEye()) {
        if (document.pointerLockElement === canvas) moveOverheadPointer(e.movementX, e.movementY);
        else {
          const rect = canvas.getBoundingClientRect();
          // Soft focus also owns a virtual pointer: zoom may have moved it
          // away from the native cursor, so absolute coordinates would jump.
          moveOverheadPointer(e.movementX * renderer.size.width / rect.width,
            e.movementY * renderer.size.height / rect.height);
        }
        return;
      }
      if (e.movementX || e.movementY) releaseCursorAim();
      const sensitivity = ads ? 0.0015 : 0.0025;
      const cave = player();
      if (syncLyingView(cave)) {
        moveLyingView(-e.movementX * sensitivity, e.movementY * sensitivity);
        return;
      }
      if (turning) {
        if (!e.movementX && !e.movementY) return;
        stopTurn();
      }
      orbit.yaw = orbit.tYaw -= e.movementX * sensitivity;
      orbit.pitch = orbit.tPitch = clamp(orbit.tPitch + e.movementY * sensitivity, TRAILING_PITCH[0], TRAILING_PITCH[1]);
    };
    // Mouse and trackpad taps expose the same buttons.
    const releasePrimary = (cave, focused = null) => {
      const released = crew.releaseSwing(cave, false, focused);
      if (released) syncWeaponHud();
      return released;
    };
    const releaseRightTap = () => {
      const now = performance.now();
      if (Number.isFinite(rightDownAt)) rightTapAt = aimView()
        && now - rightDownAt <= RIGHT_DOUBLE_TIME && rightTravel <= RIGHT_TAP_TRAVEL ? now : -Infinity;
      rightDownAt = -Infinity;
      rightExitHeld = false;
    };
    // Observe interruptions before canvas/UI handlers consume them. Tap and
    // ADS classification stays in aimPointer, including virtual cursor events.
    const interruptRightGesture = (e) => {
      if (externalControl || e.pointerType !== "mouse") return;
      if (e.type === "pointercancel") { clearRightGesture(); ads = mouseAds = false; }
      else if (e.buttons & ~2 || e.button >= 0 && e.button !== 2
        || e.target !== canvas && e.button === 2 && (e.type === "pointerdown" || e.type === "pointermove" && (e.buttons & 2))) clearRightGesture();
    };
    const turnPet = (dx, dy) => {
      if (!petView.third) petView.turn(-dx * .004, -dy * .004);
      else {
        orbit.tYaw -= dx * 4e-3;
        orbit.tPitch = clamp(orbit.tPitch + dy * 3.5e-3, TRAILING_PITCH[0], TRAILING_PITCH[1]);
      }
    };
    const aimPointer = (e) => {
      // interact.js hears nothing while the pet view takes the pointers, so it first lets go of the fingers it holds:
      // one lifted unheard would make the next single finger a pinch.
      const takes = petCamera() && !menuOpen && active;
      if (takes && !petTook) input.reset();
      petTook = takes;
      // A pet is steered by the same stick, from the same corner of the view as interact.js gives it on foot.
      if (takes && e.type === "pointerdown" && e.pointerType === "touch") {
        if (petFingerA.id >= 0 && BL.controls.staleTouch(canvas, petFingerA.id, e)) petFingerA.id = -1;
        if (petFingerB.id >= 0 && BL.controls.staleTouch(canvas, petFingerB.id, e)) petFingerB.id = -1;
        if (petFingerA.id < 0 || petFingerB.id < 0) petPinchDist = 0;
        const held = petFingerA.id >= 0 ? petFingerA : petFingerB.id >= 0 ? petFingerB : null;
        const first = held ? null : BL.controls.unland(e);
        if (first) { canvas.setPointerCapture(first.pointerId); petFingerA.id = first.pointerId; petFingerA.x = first.clientX; petFingerA.y = first.clientY; }
        else if (!(held && BL.controls.pinchPair(e.timeStamp - held.at, e.clientX - held.x, e.clientY - held.y))
          && BL.controls.land(e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      }
      // Fingers are tracked with the menu open too, so one lifted under it frees its slot.
      const pinching = petCamera() && active && e.pointerType !== "mouse" && petPinch(e);
      if (takes) {
        const turns = !pinching && e.type === "pointermove" && (e.buttons || document.pointerLockElement === canvas);
        if (turns) {
          // A finger's own travel: a touch screen's browser may report none.
          const finger = e.pointerType !== "mouse";
          if (!BL.controls.pushLook(e, petDragX, petDragY)) turnPet(finger ? petDragX : e.movementX, finger ? petDragY : e.movementY);
        }
        if (pinching) { BL.controls.dropLook(petFingerA.id); BL.controls.dropLook(petFingerB.id); }
        else if (!turns) BL.controls.dropLook(e.pointerId);
        else if (e.pointerType === "touch" && BL.controls.driving() && !BL.controls.stickLook) BL.controls.markLook(e, petDragX, petDragY);
        e.preventDefault(); e.stopImmediatePropagation(); return;
      }
      if (!active || externalControl || e.pointerType !== "mouse") return;
      if (menuOpen) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (crew && crew.sleeping) {
        clearRightGesture();
        if (e.button === 2 || e.buttons & 2) {
          ads = false;
          e.preventDefault(); e.stopImmediatePropagation(); return;
        }
      }
      const rightPress = e.button === 2 && (e.type === "pointerdown" || e.type === "pointermove" && (e.buttons & 2));
      if (rightPress && armed() && aimView() && !softAimFocused && document.pointerLockElement !== canvas) {
        clearRightGesture();
        ads = false;
        aimLeftAccepted = aimLeftFocused = false;
        // Keep mouse-look usable when native pointer lock is denied. Set the
        // hold guard after capture, whose callbacks can cancel input inline.
        setSoftAimFocus(true);
        lockAim();
        rightExitHeld = true;
        e.preventDefault(); e.stopImmediatePropagation(); return;
      }
      if (e.type === "pointermove" && Number.isFinite(rightDownAt)) rightTravel += Math.hypot(e.movementX || 0, e.movementY || 0);
      if (e.button === 2 && e.type === "pointerup") releaseRightTap();
      // The carry cursor can absorb the release that follows a view switch.
      // A fresh press is a new gesture even if that release never reached us.
      if (rightExitHeld && e.type === "pointerdown") rightExitHeld = false;
      if (rightExitHeld) { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (e.type === "pointerdown") {
        if (e.button === 2 && !(e.buttons & ~2) && aimView()) {
          const now = performance.now();
          // Combat's double right-click leaves for overhead, so where there is none it is an ordinary press.
          if (now - rightTapAt <= RIGHT_DOUBLE_TIME && !(player().weapon.aiming && noOverhead())) {
            e.preventDefault(); e.stopImmediatePropagation();
            ads = false;
            shooterView(false);
            rightExitHeld = true;
            return;
          }
          rightDownAt = now; rightTravel = 0;
        }
        rightTapAt = -Infinity;
      }
      // Carry leaves the buttons alone: the right one changes no view there, and both together walk.
      if (!armed()) return;
      if (e.type === "pointermove") ctx.aimPointer?.(e.clientX, e.clientY);
      if (birdsEye() && rightPress) {
        e.preventDefault(); e.stopImmediatePropagation();
        shooterView(true, renderer.size.width / 2, renderer.size.height / 2);
        return;
      }
      // A modified scene link is a native click, as in carry: do not capture the
      // mouse or cancel its default. Still take the press away from weapons.
      const leftPress = e.button === 0 && (e.type === "pointerdown" || e.type === "pointermove" && (e.buttons & 1));
      if (leftPress && (e.metaKey || e.ctrlKey) && ctx.modifiedClick?.(e)) {
        primaryTaken = true;
        e.stopImmediatePropagation();
        return;
      }
      if (e.button === 0 && primaryTaken && (e.type === "pointerup" || e.type === "pointermove" && !(e.buttons & 1))) {
        primaryTaken = false;
        e.stopImmediatePropagation();
        // Open within the uncancelled native release, preserving the browser's tab modifiers.
        ctx.primaryAction(false, e);
        return;
      }
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.type === "pointercancel") {
        ads = mouseAds = false;
        aimLeftAccepted = aimLeftFocused = false;
        if (primaryTaken) { primaryTaken = false; ctx.primaryAction(false); }
        const cave = player();
        crew.stopBurst(cave);
        crew.releaseSwing(cave, true);
        return;
      }
      if (e.button !== 0 && e.button !== 2) return;
      // While another mouse button is held, presses and releases arrive as
      // pointermove with the changed button, not pointerdown / pointerup.
      const pressed = e.type === "pointerdown" || e.type === "pointermove" && (e.buttons & (e.button === 0 ? 1 : 2));
      if (pressed) {
        // An ordinary capture click never attacks. A page that loaded already
        // focused in first person upgrades to pointer lock without swallowing
        // the click because mouse-look was active before the gesture.
        if (document.pointerLockElement !== canvas) {
          const alreadyFocused = softAimFocused;
          lockAim();
          if (!alreadyFocused) {
            // The capturing click never attacks, but a scene may answer what the free cursor was on.
            if (e.button === 0 && ctx.captureClick?.(e.clientX, e.clientY) && ctx.primaryAction) primaryTaken = true;
            return;
          }
        }
        resumePose();
        // A scene may take the left button first (`primaryAction`, Cloud Hopper's grappling hook), and then its release.
        if (e.button === 0 && ctx.primaryAction?.(true, e)) primaryTaken = true;
        else if (e.button === 0) {
          attackReleaseBlocked = !crew.weaponsEnabled;
          if (player().weapon.primaryEquipped) crew.swingWeapon(player(), true, ads);
          else {
            const w = player().weapon, before = w.shotsFired + w.triggerQueued;
            aimLeftFocused = ads;
            weaponAction("weapon-fire", true);
            aimLeftAccepted = !ads || w.triggerHeld || w.reloadFireHeld || w.shotsFired + w.triggerQueued > before;
          }
        }
        if (e.button === 2) {
          ads = mouseAds = true;
          if (!attackReleaseBlocked && e.buttons & 1 && !player().weapon.primaryEquipped && crew.setWeaponTrigger(true, true)) aimLeftAccepted = true;
        }
      } else if (e.type === "pointerup" || e.type === "pointermove") {
        if (e.button === 0) {
          releaseAimAttack(e);
          releasePrimary(player(), ads);
        }
        if (e.button === 2) { mouseAds = false; ads = padAds; }
      }
    };
    const petNote = document.getElementById("pet-note"), petButton = document.getElementById("pet-hud");
    const canRide = () => !firstOnly && !ctx.combatOnly?.() && BL.petControl.rideable(player().pet);
    const leavePet = () => {
      if (!active || menuOpen || externalControl || !petView.active) return;
      petNote.blur();
      if (petView.mounted) {
        if (player()?.pet?.mount?.off) hud.toast("Getting off…");
        else if ((player()?.hop || player()?.hopV) && !player()?.jet) hud.toast("Land before getting off");
        else if (!petView.dismount()) hud.toast("No room to get off · Move to open space");
        else if (!petView.third) exitClose();
        return;
      }
      const flight = player()?.pet?.solo?.flight;
      if (flight) captureControl(controlTransition);
      stopPet();
      if (flight) handoff.begin(controlTransition);
    };
    const showPet = on => {
      petNote.hidden = !on;
      petNote.onclick = on ? leavePet : null;
      if (on) petNote.lastElementChild.textContent = petView.mounted ? "Dismount" : "Return to Ooga";
      BL.hud.placeMic();
      syncPetHud(!fly && !ctx.combatOnly?.());
    };
    // On the pet's back (`ride`) or driving it alone, from P or the touch button.
    const startPet = ride => {
      if (player().hop) captureControl(controlTransition);
      if (!crew.sleeping && petView.start(player(), !closeWanted, ride)) {
        if (petCamera() && petView.third) petOrbitFromView();
        petFingerA.id = petFingerB.id = -1; petPinchDist = 0;
        if (!ride && !player().pet.solo.flight) controls.reset();
        releaseTriggerButton(); handoff.cancel(); restoreHead();
        crew.stopBurst(player()); crew.releaseSwing(player(), true);
        crew.steer(0, 0);
        if (player().hop) handoff.begin(controlTransition);
        else if (!ride) crew.thrust(false);
        crew.holdRocketJump(false);
        if (coarse) hud.toast(ride ? "Riding pet · Left stick steers · Tap Dismount to get off" : `${player().pet.solo.flight ? "Flying" : "Driving"} pet · Left stick steers · Tap Return to Ooga when done`);
        else hud.toast(ride ? "Riding pet · Space jumps or jets · P to get off" : player().pet.solo.flight ? "Flying pet · Hold Space to climb · P to return" : "Driving pet · Space jumps · P to return");
      } else hud.toast(!ride ? "Stand on the ground beside your pet first" : coarse ? "Move beside your pet with room above" : "Move beside your pet with room above · Shift+P to drive alone");
    };
    const petTap = () => {
      petButton.blur();
      if (!active || menuOpen || externalControl) return;
      if (petView?.active) leavePet();
      else if (player()?.pet) startPet(canRide());
    };
    if (coarse && petView && petButton) petButton.onclick = petTap;
    // The button stands while the driven Ooga has a pet in sight, wherever the view's button does.
    const syncPetHud = (shown) => {
      if (!coarse || !petButton) return;
      const pet = shown && petView && player()?.pet, on = !!pet && !!petView.active, show = !!pet && (on || pet.node.visible && !pet.keeping);
      if (petButton.hidden === show) petButton.hidden = !show;
      if (!show) return;
      const label = on ? petView.mounted ? "Get off your pet" : "Return to your Ooga" : canRide() ? "Ride your pet" : "Drive your pet";
      if (petButton.title === label) return;
      petButton.title = label;
      petButton.setAttribute("aria-label", label);
      petButton.setAttribute("aria-pressed", String(on));
    };
    const aimKey = (e) => {
      if (externalControl || menuOpen || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Tab") {
        // A scene may take Tab for itself (`tabKey`: Valhodl's weapon wheel), the mouse left captured.
        if (ctx.tabKey && !e.repeat && ctx.tabKey(e)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
        if (!e.repeat) {
          const captured = armed() && (softAimFocused || !lockCancelled && (lockPending || document.pointerLockElement === canvas));
          freeCursor();
          if (captured && !BL.controls.uiKey(e)) controls.consumeTab(e);
        }
        return;
      }
      if (BL.controls.uiKey(e)) return;
      if (active && petView && (BL.controls.matches(e, "pet") || petView.active && e.key === "Escape")) {
        if (!player()?.pet && !petView.active) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.repeat) return;
        if (petView.active) { leavePet(); return; }
        startPet(!e.shiftKey && canRide());
        return;
      }
      if (petView?.active) {
        const riderKey = e.key === " " || petView.mounted && (BL.controls.matches(e, "jetpack") || BL.controls.matches(e, "view") || BL.controls.matches(e, "weapon")
          || BL.controls.matches(e, "swapWeapon") || BL.controls.matches(e, "attack"));
        if (!riderKey && e.key.length === 1 && !"wasdqerf".includes(e.key.toLowerCase())) {
          e.preventDefault(); e.stopImmediatePropagation();
        }
        if (petCamera()) return;
      }
      // R swaps magazines whenever the AK is drawn, aimed or not: V fires it unaimed, so it empties unaimed.
      // Otherwise R stays the free camera's pitch.
      const cave = player();
      const key = e.key.toLowerCase();
      if (BL.controls.matches(e, "bash") && armed() && cave.weapon.equipped) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) weaponAction("weapon-bash");
        return;
      }
      if (birdsEye() && BL.controls.matches(e, "north")) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.repeat) return;
        resumePose();
        overheadNorthUp = true;
        overheadNorthStartYaw = overheadYaw; overheadNorthTime = 0;
        overheadPointerMoved = true;
        assistedTargetWait = 0;
        overheadTargetYaw = overheadYaw + Math.atan2(Math.sin(-overheadYaw), Math.cos(-overheadYaw));
        return;
      }
      if (BL.controls.matches(e, "reload") && !controls.rightShift && cave && cave.weapon.equipped) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat) weaponAction(ctx.reloadAnywhere ? "weapon-reload" : "magazine-swap");
        return;
      }
    };
    const releaseAimAttack = (e) => {
      if (externalControl || menuOpen || !crew || aimReleaseEvent === e || e.type === "mouseup" && aimReleaseEvent?.type === "pointerup"
        && e.button === aimReleaseEvent.button && e.timeStamp - aimReleaseEvent.timeStamp < 100) return;
      aimReleaseEvent = e;
      const cave = player(), focused = aimLeftFocused || ads;
      // Chorded mouse buttons do not consistently emit a second pointerdown:
      // some browsers report only the release while right-click remains held.
      // Count that release as the click only when its press did not already
      // fire or queue a focused single shot.
      if (!attackReleaseBlocked && cave && cave.weapon.equipped && focused && !aimLeftAccepted && armed()) crew.setWeaponTrigger(true, true);
      crew.setWeaponTrigger(false);
      attackReleaseBlocked = false;
      aimLeftAccepted = aimLeftFocused = false;
    };
    const aimMouseUp = (e) => {
      if (externalControl || e.pointerType !== "mouse") return;
      // A scene-owned press released away from the canvas is cancelled, never fired.
      if (e.button === 0 && primaryTaken) { primaryTaken = false; ctx.primaryAction(false); return; }
      if (e.button === 2) {
        mouseAds = false;
        ads = padAds;
        if (e.target === canvas) releaseRightTap();
        else clearRightGesture();
      }
      if (e.target.closest && e.target.closest(".equipment-hud")) return;
      if (e.button === 0 && crew) { releaseAimAttack(e); releasePrimary(player(), ads); }
    };
    const aimVisibility = () => { if (document.hidden) unlockAim(); };
    const aimLockChanged = () => {
      lockPending = false;
      if (externalControl && !disposed) return;
      const locked = document.pointerLockElement === canvas;
      if (locked && lockCancelled) { document.exitPointerLock(); return; }
      if (locked) setSoftAimFocus(false);
      if (aimLocked && !locked) unlockedAt = performance.now();
      aimLocked = locked;
      if (!locked) {
        if (primaryTaken) { primaryTaken = false; ctx.primaryAction(false); }
        clearRightGesture();
        ads = false;
        aimLeftAccepted = aimLeftFocused = false;
        carryCursor.endAim();
        if (crew) {
          const cave = player();
          if (cave) crew.stopBurst(cave);
          crew.releaseSwing(cave, true);
        }
        if (carryCursor.active) {
          carryCursor.stop();
          resetPointer();
        }
      } else if (disposed || !armed()) document.exitPointerLock();
      if (disposed) retireAimLock();
    };
    window.addEventListener("mousemove", aimMouseMove);
    window.addEventListener("pointerup", aimMouseUp);
    window.addEventListener("pointerdown", interruptRightGesture, true);
    window.addEventListener("pointermove", interruptRightGesture, true);
    window.addEventListener("pointerup", interruptRightGesture, true);
    window.addEventListener("pointercancel", interruptRightGesture, true);
    window.addEventListener("blur", unlockAim);
    document.addEventListener("pointerlockchange", aimLockChanged);
    document.addEventListener("pointerlockerror", aimLockFailed);
    document.addEventListener("visibilitychange", aimVisibility);
    canvas.addEventListener("pointerdown", aimPointer, true);
    canvas.addEventListener("pointermove", aimPointer, true);
    canvas.addEventListener("pointerup", aimPointer, true);
    canvas.addEventListener("pointercancel", aimPointer, true);

    const resetGroundView = () => {
      const cave = player();
      if (cave) crew.elevate(0);
      groundView = groundTarget = groundLift = 0;
      groundEasing = false;
      groundValid = false;
    };
    const restoreHead = () => {
      if (!hiddenHead) return;
      hideFromCamera(hiddenHead.parts.head, headOwner, false);
      hiddenHead = null;
    };
    const hideHead = (cave) => {
      if (hiddenHead === cave) return;
      restoreHead();
      hiddenHead = cave;
      hideFromCamera(cave.parts.head, headOwner, true);
    };
    const includeHeadPart = (node) => {
      if (!node.visible) return;
      if (node.geometry) {
        const b = boundsOf(node.geometry), m = headPartMatrix;
        mat4.multiply(m, headInverse, node.world);
        const cx = b.center[0], cy = b.center[1], cz = b.center[2];
        const hx = (b.max[0] - b.min[0]) * 0.5, hy = (b.max[1] - b.min[1]) * 0.5, hz = (b.max[2] - b.min[2]) * 0.5;
        for (let axis = 0; axis < 3; axis++) {
          const center = m[axis] * cx + m[axis + 4] * cy + m[axis + 8] * cz + m[axis + 12];
          const extent = Math.abs(m[axis]) * hx + Math.abs(m[axis + 4]) * hy + Math.abs(m[axis + 8]) * hz;
          headBounds[axis] = Math.min(headBounds[axis], center - extent);
          headBounds[axis + 3] = Math.max(headBounds[axis + 3], center + extent);
        }
      }
      for (const child of node.children) includeHeadPart(child);
    };
    // Distance past which hiding work is provably idle: hats and headgear
    // keep the head subtree within ~3.5 m of the root even on the tallest Ooga
    // (height 1.16) under step lift, and the widest near-plane corner (near
    // 0.5 m at MAX_FOV on an ultrawide) reaches ~1.3 m beyond the eye, so
    // neither can touch the head from 6 m out. Judged fresh each frame from
    // the placed camera; a hidden head never skips, so it always restores.
    const HEAD_HIDE_RANGE = 6;
    // The frame this camera is set in, as a matrix to the world as drawn, while a scene draws the world turned from
    // it and has not yet turned the view to match (Cloud Hopper's flip: `setViewFrame`); null while the camera is the
    // drawn one. Every head is judged where it is drawn, so the camera is taken into the drawn world by it first.
    let viewFrame = null;
    const setViewFrame = (m) => { viewFrame = m || null; };
    // Whether the camera's eye or near plane touches a head (the whole subtree under it, so hats and masks
    // count): the one test for hiding a driven body's head, the pilot's Ooga's and a driven gorilla's.
    const headInView = (root, head, camera) => {
      updateWorld(root, root.parent ? root.parent.world : undefined);
      mat4.invert(headInverse, head.world);
      if (viewFrame) mat4.multiply(headInverse, headInverse, viewFrame);
      headBounds[0] = headBounds[1] = headBounds[2] = Infinity;
      headBounds[3] = headBounds[4] = headBounds[5] = -Infinity;
      includeHeadPart(head);
      mat4.transformPoint(headEye, headInverse, camera.position.x, camera.position.y, camera.position.z);
      if (headEye[0] >= headBounds[0] && headEye[0] <= headBounds[3]
        && headEye[1] >= headBounds[1] && headEye[1] <= headBounds[4]
        && headEye[2] >= headBounds[2] && headEye[2] <= headBounds[5]) return true;
      let fx = camera.target.x - camera.position.x, fy = camera.target.y - camera.position.y, fz = camera.target.z - camera.position.z;
      const length = Math.hypot(fx, fy, fz);
      fx /= length; fy /= length; fz /= length;
      const up = camera.up, ux = up ? up.x : 0, uy = up ? up.y : 1, uz = up ? up.z : 0;
      let rx = fy * uz - fz * uy, ry = fz * ux - fx * uz, rz = fx * uy - fy * ux;
      const rightLength = Math.hypot(rx, ry, rz);
      rx /= rightLength; ry /= rightLength; rz /= rightLength;
      const vx = ry * fz - rz * fy, vy = rz * fx - rx * fz, vz = rx * fy - ry * fx;
      const halfH = camera.near * Math.tan(camera.fov * 0.5), halfW = halfH * renderer.size.width / Math.max(1, renderer.size.height);
      mat4.transformPoint(headNear, headInverse, camera.position.x + fx * camera.near, camera.position.y + fy * camera.near, camera.position.z + fz * camera.near);
      // A tilted head can still fill the view just beyond the near plane.
      // During close zoom give the skull its full turning radius, even when
      // the plane has cleared the flat back of the head.
      if (closeMix > 0 && head.geometry) {
        const b = boundsOf(head.geometry), c = b.center;
        const dx = headNear[0] - c[0], dy = headNear[1] - c[1], dz = headNear[2] - c[2];
        if (dx * dx + dy * dy + dz * dz <= b.radius * b.radius) return true;
      }
      for (let axis = 0; axis < 3; axis++) {
        const m = headInverse;
        const extent = Math.abs(m[axis] * rx + m[axis + 4] * ry + m[axis + 8] * rz) * halfW
          + Math.abs(m[axis] * vx + m[axis + 4] * vy + m[axis + 8] * vz) * halfH;
        if (headNear[axis] + extent < headBounds[axis] || headNear[axis] - extent > headBounds[axis + 3]) return false;
      }
      return true;
    };
    // Past this the test is provably idle (see HEAD_HIDE_RANGE); a hidden head is always judged, so it always shows again.
    // Both sides where they are drawn: the body by its parent's world (a turned scene root moves it), the camera by
    // `viewFrame` when one is set.
    const headInRange = (root, camera) => {
      const w = root.parent ? root.parent.world : null, p = root.position, c = camera.position, f = viewFrame;
      const bx = w ? w[0] * p.x + w[4] * p.y + w[8] * p.z + w[12] : p.x;
      const by = w ? w[1] * p.x + w[5] * p.y + w[9] * p.z + w[13] : p.y;
      const bz = w ? w[2] * p.x + w[6] * p.y + w[10] * p.z + w[14] : p.z;
      const cx = f ? f[0] * c.x + f[4] * c.y + f[8] * c.z + f[12] : c.x;
      const cy = f ? f[1] * c.x + f[5] * c.y + f[9] * c.z + f[13] : c.y;
      const cz = f ? f[2] * c.x + f[6] * c.y + f[10] * c.z + f[14] : c.z;
      const dx = cx - bx, dy = cy - by, dz = cz - bz;
      return dx * dx + dy * dy + dz * dz <= HEAD_HIDE_RANGE * HEAD_HIDE_RANGE;
    };
    const syncHeadVisibility = (cave, shown = camera) => {
      if (solvingHandoff) return;
      if (!cave) { restoreHead(); return; }
      if (!hiddenHead && !headInRange(cave.root, shown)) return;
      if (headInView(cave.root, cave.parts.head, shown)) hideHead(cave); else restoreHead();
    };
    // Judges every head from the camera exactly as it will be drawn: the director calls it (through `BL.pilot.settle`)
    // after the scene and everything else that moves the view this frame, so a view laid over the pilot's (a booth,
    // a tour, a doorway's walk, a shake) can never draw a head the pilot hid from its own eye, or hide one it can see.
    const settlers = [];
    const settle = (shown) => {
      if (disposed || shown !== camera) return;
      handoff.check();
      syncHeadVisibility(player());
      for (let i = 0; i < settlers.length; i++) settlers[i]();
    };
    const onSettle = (fn) => { settlers.push(fn); };
    // For another body this pilot's camera shows from its eyes (a driven gorilla): true while its head should be hidden.
    const judgeHead = (root, head, hidden) => (hidden || headInRange(root, camera)) && headInView(root, head, camera);
    livePilots.push(settle);
    const faceWith = (cave) => {
      closeCave = cave;
      entryPosition.x = camera.position.x; entryPosition.y = camera.position.y; entryPosition.z = camera.position.z;
      entryRebase = true;
      carryDollyVelocity();
      closeRate = 10;
      entryOffsetActive = false;
      closeMix = closeVelocity = 0;
      headOrbit = exitAngleHold = false;
      // Boom and close-distance flattening can differ from the requested orbit: enter along the direction on screen.
      const dx = camera.target.x - camera.position.x, dy = camera.target.y - camera.position.y, dz = camera.target.z - camera.position.z, up = camera.up;
      viewRotation(cameraRotation, dx, dy, dz, up ? up.x : 0, up ? up.y : 1, up ? up.z : 0, orbit.yaw);
      orbit.yaw = orbit.tYaw = Math.atan2(-dx, -dz);
      orbit.pitch = orbit.tPitch = Math.atan2(-dy, Math.hypot(dx, dz));
      closeCameraActive = true;
      sleepingView = !!(cave && restingView(cave) && cave.root.quaternion);
      if (!sleepingView) {
        viewRotation(headRotation, dx, dy, dz, 0, 1, 0, orbit.yaw);
        inverseRotation[0] = -headRotation[0]; inverseRotation[1] = -headRotation[1]; inverseRotation[2] = -headRotation[2]; inverseRotation[3] = headRotation[3];
        quat.multiply(entryRoll, inverseRotation, cameraRotation);
      }
    };
    const lockCurrentAimPoint = () => {
      // Save the surface beneath the displayed reticle before the eye moves.
      // Keeping only the viewing direction introduces shoulder parallax.
      const p = camera.position, dx = camera.target.x - p.x, dy = camera.target.y - p.y, dz = camera.target.z - p.z;
      const length = Math.hypot(dx, dy, dz) || 1;
      if (!targetAlongAim(cursorPoint, p.x, p.y, p.z, dx / length, dy / length, dz / length)) {
        pointAlongAim(cursorPoint, p.x, p.y, p.z, dx / length, dy / length, dz / length, 60, sightClear || cursorClear, 18);
      }
      if (Math.hypot(cursorPoint.x - p.x, cursorPoint.y - p.y, cursorPoint.z - p.z) < 0.1) {
        cursorPoint.x = p.x + dx / length * 60; cursorPoint.y = p.y + dy / length * 60; cursorPoint.z = p.z + dz / length * 60;
      }
      aimAtCursor = true; aimPreserveFacing = false;
      aimScreenX = aimScreenY = 0;
    };
    // Carry uses the pet camera directly. Combat keeps the reticle and zooms to the same eye.
    const enterClose = (combat = false, preserveZoom = false) => {
      const cave = player();
      if (petCamera()) { petView.setThird(false); return; }
      if (!close || closeWanted || !cave) return;
      clearRightGesture();
      closeWanted = true;
      shoulderView = false;
      closeExitScale = 1;
      if (restingView(cave) && closeMix === 0) {
        restOrbitCave = cave; restOrbitYaw = orbit.yaw; restOrbitPitch = orbit.pitch;
      }
      if (combat && weaponViewReady(cave)) {
        if (!cave.weapon.equipped && !cave.weapon.primaryEquipped) crew.selectWeapon(cave.weapon.selectedSlot, cave);
        cave.weapon.aiming = true;
      }
      syncAim(preserveZoom);
      if (aimView()) {
        if (cave.camp.rolling) releaseCursorAim();
        else if (!aimAtCursor) lockCurrentAimPoint();
        headOrbit = exitAngleHold = entryOffsetActive = entryRebase = false;
        return;
      }
      faceWith(cave);
    };
    // Out of first person: in combat to the shoulder, or with `shoulder` false to the overhead view where the scene
    // offers it; in carry along the view's own ray back out to its near orbit.
    const exitClose = (shoulder = true) => {
      const cave = player();
      if (petCamera()) { if (petView.setThird(true)) petOrbitFromView(); return; }
      if (!closeWanted || firstOnly || !cave) return;
      clearRightGesture();
      shoulderView = cave.weapon.aiming && (shoulder || noOverhead());
      if (aimView()) {
        if (!cave.camp.rolling && !cave.camp.seat?.lying) lockCurrentAimPoint();
        closeWanted = false;
        closeExitScale = 1;
        headOrbit = exitAngleHold = entryOffsetActive = entryRebase = false;
        closeCave = null;
        return;
      }
      if (closeMix < 1) carryDollyVelocity(true);
      else dollyTime = DOLLY_HANDOFF;
      closeRate = closeMix < 1 ? 10 : CLOSE_RATE;
      distanceVelocity = 0;
      const up = camera.up, dx = camera.target.x - camera.position.x, dy = camera.target.y - camera.position.y, dz = camera.target.z - camera.position.z;
      if (dollyTime < DOLLY_HANDOFF) {
        // Outward zoom moves along the held viewing ray: keep longitudinal velocity, drop a fading sideways head turn.
        const along = (dollyVelocity.x * dx + dollyVelocity.y * dy + dollyVelocity.z * dz) / (dx * dx + dy * dy + dz * dz);
        dollyVelocity.x = dx * along; dollyVelocity.y = dy * along; dollyVelocity.z = dz * along;
      }
      viewRotation(cameraRotation, dx, dy, dz, up ? up.x : 0, up ? up.y : 1, up ? up.z : 0, orbit.yaw);
      orbit.yaw = orbit.tYaw = Math.atan2(-dx, -dz);
      orbit.pitch = orbit.tPitch = Math.atan2(-dy, Math.hypot(dx, dz));
      viewRotation(headRotation, dx, dy, dz, 0, 1, 0, orbit.yaw);
      inverseRotation[0] = -headRotation[0]; inverseRotation[1] = -headRotation[1]; inverseRotation[2] = -headRotation[2]; inverseRotation[3] = headRotation[3];
      quat.multiply(entryRoll, inverseRotation, cameraRotation);
      // Zoom back on the ray already viewed, roll included.
      // The starting eye becomes the head-relative orbit anchor, so only distance changes after a collision nudge.
      headAnchor(cave, followTarget);
      headOrbitOffset.x = camera.position.x - followTarget.x; headOrbitOffset.y = camera.position.y - followTarget.y; headOrbitOffset.z = camera.position.z - followTarget.z;
      followTarget.x = camera.position.x; followTarget.y = camera.position.y; followTarget.z = camera.position.z;
      orbit.target = followTarget;
      orbit.tx = orbit.target.x; orbit.ty = orbit.target.y; orbit.tz = orbit.target.z;
      const body = cave.root.position;
      exitBodyX = body.x; exitBodyY = body.y; exitBodyZ = body.z;
      headOrbit = exitAngleHold = closeCameraActive = trailingPitchChosen = true;
      releaseMix = 0;
      closeWanted = false;
      syncHeadVisibility(cave);
      // The new orbit starts at the displayed eye, even mid-entry; its dolly begins there without moving it.
      closeMix = 1;
      closeVelocity = 0;
      entryRebase = entryOffsetActive = false;
      closeExitScale = 1;
      closeCave = null;
      orbit.tDist = carryNear;
      if (restingView(cave)) {
        // A reclining head's ray and roll belong only to first person. Let the normal
        // close-view blend return to a world-up orbit instead of holding that head basis.
        headOrbit = exitAngleHold = shoulderView = false;
        quat.fromEuler(entryRoll, 0, 0, 0);
        orbit.yaw = orbit.tYaw = restOrbitCave === cave ? restOrbitYaw : cave.root.rotation.y + Math.PI;
        orbit.pitch = orbit.tPitch = restOrbitCave === cave ? restOrbitPitch : carryView.pitch;
        headAnchor(cave, followTarget);
        orbit.tx = followTarget.x; orbit.ty = followTarget.y; orbit.tz = followTarget.z;
      }
      if (crew.sleeping) crew.look(0, 0, 0);
    };
    const syncJetpackHud = () => {
      const cave = player(), status = ctx.jetpackStatus && ctx.jetpackStatus(cave);
      if (status) hud.setJetpack(status.owned, status.equipped, status.fuel, status.blocked);
      else hud.setJetpack(!!(cave && cave.jet), !!(cave && cave.jet), cave ? cave.jetFuel : 0);
    };
    const syncModeHud = () => {
      // With no weapon to its name the mode button only changes how the view looks around; while a game keeps the Ooga
      // in combat (`combatOnly`: the ghost hunt), or flies a camera with no Ooga at all (`fly`: Ooga Mine), it has
      // nothing to switch, and stands aside.
      const w = player()?.weapon;
      if (hud.setMode) hud.setMode(player(), armed(), viewMode(), !fly && !ctx.combatOnly?.(), !!crew?.weaponsEnabled && (!w || w.primaryOwned || w.secondaryOwned));
      syncPetHud(!fly && !ctx.combatOnly?.());
    };
    let reloadPrompt = false;
    const syncWeaponHud = () => {
      const cave = player(), weapon = cave && cave.weapon;
      // Combat uses a dot when the Ooga owns no weapons or has parked them to rest.
      const seat = cave?.camp.seat;
      const unarmed = String(!!weapon && (!weapon.primaryOwned && !weapon.secondaryOwned || !!seat?.lying || !!seat?.beanbag));
      if (reticle.dataset.unarmed !== unarmed) reticle.dataset.unarmed = unarmed;
      const ready = !!crew?.weaponsEnabled && !!weapon && !cave.grabbedBy && !crew.sleeping && (!seat || seat.allowWeapons) && !cave.bedTravel.mode;
      const primaryReady = ready && weapon.primaryOwned;
      const secondaryReady = ready && weapon.secondaryOwned;
      if (primaryButtonCave && (primaryButtonCave !== cave || !primaryReady || !weapon.primaryEquipped)) {
        crew.releaseSwing(primaryButtonCave, true);
        primaryButtonCave = null;
      }
      if (triggerButtonCave && (triggerButtonCave !== cave || !secondaryReady || !weapon.equipped)) releaseTriggerButton();
      const reload = secondaryReady && weapon.equipped && crew.canReload(cave);
      hud.setWeapon(ready ? cave : null);
      const count = secondaryReady && crew ? crew.magazineCount(cave) : 0, canSwap = !!crew && secondaryReady && crew.canSwapMagazine(cave);
      hud.setMagazine(count, crew ? crew.magazineAmmo(cave, 0) : 0, crew ? crew.magazineAmmo(cave, 1) : 0, canSwap,
        weapon && weapon.reloading && weapon.reloadSpare ? weapon.reloadMagazine : -1);
      if (reload && !weapon.reloading) {
        hud.setAct("RELOAD +6");
        reloadPrompt = true;
      } else if (reloadPrompt) {
        reloadPrompt = false;
        showAct();
      }
    };
    const showAct = () => {
      const cave = player();
      if (cave) hud.setAct(petView?.active && !petView.mounted ? ACT_DO : cave.camp.burning ? "DROP & ROLL!" : cave.camp.seat ? "STAND UP!" : crew.sleeping ? "WAKE UP!" : cave.jet && !cave.jetRecovering ? ACT_FLY : ACT_DO);
      syncModeHud();
      syncJetpackHud();
    };
    // The point a HUD shot goes at while carrying: along the Ooga's facing, onto the target there if one stands in the
    // way, written into `buttonTarget`.
    const facingTarget = (cave) => {
      const p = bodyOrigin(cave), yaw = cave.root.rotation.y;
      const dx = Math.sin(yaw), dz = Math.cos(yaw), y = p.y + cave.traits.height * 0.45;
      if (input && input.weaponTargets.verticalRay(targetHit, p.x, y, p.z, dx, dz, 60, cave, sightClear || cursorClear, autoTarget)) {
        centerTarget(targetHit);
        buttonTarget.x = targetHit.x; buttonTarget.y = targetHit.y; buttonTarget.z = targetHit.z;
      } else {
        buttonTarget.x = p.x + dx * 60;
        buttonTarget.y = y;
        buttonTarget.z = p.z + dz * 60;
      }
      return buttonTarget;
    };
    const weaponAction = (action, held = false) => {
      // Attack below Jump and a desktop hold use the weapon in hand. With neither in hand, take the
      // club out and swing. A scene's primary action (Cloud Hopper's hook) gets the press first.
      if (action === "weapon-attack-up" || action === "weapon-attack-cancel") {
        const was = attackWith;
        attackWith = "";
        if (was === "scene") { ctx.primaryAction(false); return true; }
        return was ? weaponAction(`weapon-${was}-${action === "weapon-attack-up" ? "up" : "cancel"}`) : true;
      }
      if (action === "weapon-attack-down") {
        attackWith = "";
        if (active && !menuOpen && ctx.primaryAction?.(true)) { attackWith = "scene"; return true; }
        const w = player()?.weapon;
        if (!w) return false;
        const gun = w.equipped || !w.primaryOwned ? "secondary" : "primary";
        if (!weaponAction(`weapon-${gun}-down`)) return false;
        attackWith = gun;
        return true;
      }
      if (action === "weapon-primary-up" || action === "weapon-primary-cancel") {
        if (primaryButtonCave) {
          if (action === "weapon-primary-cancel") crew.releaseSwing(primaryButtonCave, true);
          else releasePrimary(primaryButtonCave);
        }
        primaryButtonCave = null;
        if (crew) syncWeaponHud();
        return true;
      }
      if (action === "weapon-secondary-up" || action === "weapon-secondary-cancel") {
        releaseTriggerButton();
        if (crew) syncWeaponHud();
        return true;
      }
      const cave = player();
      if (!active && !buttonsHeld || menuOpen || !crew.weaponsEnabled || !cave || cave.grabbedBy || crew.sleeping) return false;
      resumePose();
      if (action === "weapon-primary" || action === "weapon-primary-down") {
        const alreadyHeld = !cave.weapon.equipped;
        if (!cave.weapon.primaryEquipped) {
          crew.selectWeapon(1, cave);
          syncAim();
        }
        if (alreadyHeld) {
          const charge = action === "weapon-primary-down";
          if (crew.swingWeapon(cave, true)) {
            if (charge) primaryButtonCave = cave;
            else releasePrimary(cave);
          }
        }
      } else if (action === "weapon-secondary" || action === "weapon-secondary-down") {
        if (!cave.weapon.equipped) {
          crew.selectWeapon(2, cave);
          syncAim();
        } else {
          // Navigation looks back toward the character. A HUD shot follows
          // the character's facing instead of that unrelated orbit-camera ray.
          const target = armed() && active ? null : facingTarget(cave);
          // The trigger runs full auto while held. A single press fires one burst.
          const fired = action === "weapon-secondary-down" ? crew.setWeaponTrigger(true, ads, target) : crew.fireWeapon(cave, target, ads ? 1 : undefined);
          if (fired && action === "weapon-secondary-down") triggerButtonCave = cave;
          if (!fired && !cave.weapon.unlimited && !cave.weapon.ammo) hud.hint(coarse ? "Empty magazine · tap RELOAD beside the pile" : "Empty magazine · press Space within reach of the pile to reload");
        }
      } else if (action === "weapon-toggle" || action === "weapon-switch") {
        crew.toggleWeapon(cave);
        syncAim();
        // The HUD leaves the cursor on the selector. G and the pad can take aim straight away.
        if (action === "weapon-toggle" && armed() && cave.weapon.equipped) lockAim();
      } else if (action === "weapon-fire") {
        if (cave.weapon.primaryEquipped) crew.swingWeapon(cave, false, ads);
        else if (!(held ? crew.setWeaponTrigger(true, ads) : crew.fireWeapon(cave, null, ads ? 1 : undefined)) && cave.weapon.equipped && !cave.weapon.unlimited && !cave.weapon.ammo) hud.hint(coarse ? "Empty magazine · tap RELOAD beside the pile" : "Empty magazine · press Space within reach of the pile to reload");
      } else if (action === "weapon-bash") {
        crew.bashWeapon(cave);
      } else if (action === "weapon-reload") {
        crew.startReload(cave);
      } else if (action === "magazine-swap" || action === "weapon-magazine") {
        if (!crew.swapMagazine(cave) && !crew.hasMagazine(cave)) hud.hint(coarse ? "Find a spare magazine · RELOAD beside the pile fills the AK and both spares" : "Find a spare magazine · Space reloads the AK and both spares beside the pile");
      } else return false;
      syncWeaponHud();
      return true;
    };
    const weaponMode = (slot) => {
      if (!active || !crew?.weaponsEnabled) return false;
      const cave = player();
      if (!cave) return false;
      if (slot === 0) return true;
      resumePose();
      if (!crew.selectWeapon(slot, cave)) return true;
      ads = false;
      syncAim();
      if (armed()) lockAim();
      syncWeaponHud();
      return true;
    };
    // Wheel and right-click choose a camera while X owns carry/combat intent.
    const shooterView = (active, px = null, py = null, scroll = false) => {
      resumePose();
      const cave = player();
      if (!weaponViewReady(cave) && !restCombat(cave) || !active && cave.weapon.aiming && noOverhead()) return;
      clearRightGesture();
      if (active && birdsEye() && !closeWanted) {
        anchorOverheadPointer(cave);
        // The assisted hit may be centred on an object and refreshed on a
        // throttle. The cursor anchor is the exact rendered ray hit, including
        // its elevation, and is the only point that can cross modes unchanged.
        cursorPoint.x = overheadAim.x; cursorPoint.y = overheadAim.y; cursorPoint.z = overheadAim.z;
        cursorOccluded = false;
        cursorAim = true;
      } else if (active && px !== null && py !== null && !closeWanted) {
        mat4.lookAt(cursorView, camera.position, camera.target, camera.up || cursorUp);
        mat4.rayFromView(cursorRay, cursorView, renderer.size.width, renderer.size.height, camera.fov, camera.position, px, py, camera.orthoMix, camera.orthoHeight);
        // Navigation can place the eye farther away than a weapon's range.
        // Reach across the island from that eye, not just sixty units into
        // the air above the floor, then retain that world point throughout.
        const position = cave.root.position;
        const reach = Math.max(60, Math.hypot(camera.position.x - position.x, camera.position.y - position.y, camera.position.z - position.z) + DIST_MAX);
        pointAlongAim(cursorPoint, cursorRay.ox, cursorRay.oy, cursorRay.oz, cursorRay.dx, cursorRay.dy, cursorRay.dz, reach, cursorClear, 18);
        const hitDepth = Math.hypot(cursorPoint.x - cursorRay.ox, cursorPoint.y - cursorRay.oy, cursorPoint.z - cursorRay.oz);
        const p = cave.root.position, headY = p.y - cave.baseY + cave.headOffset * 0.95 + cave.viewLift;
        const actorDepth = (p.x - cursorRay.ox) * cursorRay.dx + (headY - cursorRay.oy) * cursorRay.dy + (p.z - cursorRay.oz) * cursorRay.dz;
        // Classify only on entry, using the same solids as the aim ray. A
        // surface nearer than the character must also obstruct their head;
        // visible targets beyond the character retain normal cursor aiming.
        cursorOccluded = hitDepth < actorDepth - cave.traits.height * 0.25 && !!sightClear
          && !sightClear(cursorRay.ox, cursorRay.oy, cursorRay.oz, p.x, headY, p.z);
        if (hitDepth < 0.1) {
          // An orbit eye inside scenery has no surface in front of its ray.
          // Do not turn that zero-depth hit into a target behind the character.
          cursorPoint.x = cursorRay.ox + cursorRay.dx * reach;
          cursorPoint.y = cursorRay.oy + cursorRay.dy * reach;
          cursorPoint.z = cursorRay.oz + cursorRay.dz * reach;
        }
        if (cameraTargets() && input && input.aimPoint(px, py, cursorItem, cave)) {
          const solidDepth = Math.hypot(cursorPoint.x - cursorRay.ox, cursorPoint.y - cursorRay.oy, cursorPoint.z - cursorRay.oz);
          const itemDepth = Math.hypot(cursorItem.x - cursorRay.ox, cursorItem.y - cursorRay.oy, cursorItem.z - cursorRay.oz);
          const forwardDepth = -(cursorView[2] * (cursorItem.x - cursorRay.ox) + cursorView[6] * (cursorItem.y - cursorRay.oy) + cursorView[10] * (cursorItem.z - cursorRay.oz));
          if (forwardDepth > 0.1 && itemDepth <= solidDepth + 0.1) {
            cursorPoint.x = cursorItem.x; cursorPoint.y = cursorItem.y; cursorPoint.z = cursorItem.z;
          }
        }
        cursorAim = true;
      }
      if (active && !cave.weapon.equipped && !cave.weapon.primaryEquipped) crew.selectWeapon(cave.weapon.selectedSlot, cave);
      shoulderView = active && !closeWanted;
      if (!active) {
        closeWanted = false;
        crew.releaseSwing(cave, true);
        crew.stopBurst(cave);
        if (!coarse) {
          resetPointer(scroll);
          if (armed()) carryCursor.stop();
          else unlockAim(scroll);
        }
      }
      syncAim(scroll);
      if (active) {
        if (armed() && !coarse && px !== null && py !== null && !closeWanted && !overheadExit) {
          const rect = canvas.getBoundingClientRect();
          carryCursor.beginAim(rect.left + px, rect.top + py);
        }
        if (armed()) { focusAim(); lockAim(); }
      } else {
        if (armed()) { focusAim(); lockAim(); }
        zoomTilt = false;
        zoomPitchVelocity = 0;
        // Scroll starts at the displayed shoulder radius; the configured
        // overhead framing still belongs to deliberate right-click entry.
        if (birdsEye()) overheadHeight = overheadWanted = scroll ? overheadEntryRadius + cave.baseY : overheadMin;
        restoreHead();
      }
      crew.poseWeapon(cave);
      syncWeaponHud();
      syncModeHud();
    };
    // `held`: the scene is flying its own camera (`setButtonsHeld`), so the Ooga changes mode and the camera is left
    // alone; the scene gives the view back for the new mode itself.
    const modeAction = (action, held = false) => {
      const cave = player();
      if (cave && firstOnly) {
        hud.hint("First person only in here");
        return true;
      }
      if (action !== "mode-toggle" || !cave) return false;
      // Back to the Ooga's own camera first, so the switch is from the view it was kept in.
      endLook();
      const combatOnly = !!ctx.combatOnly?.();
      if (combatOnly && cave.weapon.aiming) return true;
      if (held) {
        // Standing (not seated, in bed or stunned) to go into combat; coming out of it always.
        const w = cave.weapon;
        if (!w.aiming && (cave.health.stunned || cave.camp.seat && !cave.camp.seat.allowWeapons || cave.bedTravel.mode || crew.sleeping)) {
          hud.hint(crew.sleeping ? "Wake this Ooga Booga before entering shooter mode" : "Stand up before entering shooter mode");
          return true;
        }
        w.aiming = !w.aiming;
        if (!w.aiming) { crew.stopBurst(cave); crew.releaseSwing(cave, true); }
        else if (!w.equipped && !w.primaryEquipped) crew.selectWeapon(w.selectedSlot, cave);
        crew.poseWeapon(cave);
        syncWeaponHud();
        syncModeHud();
        return true;
      }
      // A game's combat intent survives sleep/stuns; readiness still gates aiming and attacks.
      if (!weaponViewReady(cave) && !seatCombatReady(cave) && !combatOnly) {
        hud.hint(crew.sleeping ? "Wake this Ooga Booga before entering shooter mode" : "Stand up before entering shooter mode");
        return true;
      }
      if (petView?.mounted && !cave.weapon.aiming) {
        closeWanted = !petView.third;
        closeMix = closeWanted ? 1 : 0;
        closeVelocity = 0;
      }
      const enteringOrbit = !cave.weapon.aiming && !closeWanted && !shoulderView;
      const enteringView = enteringOrbit ? noOverhead() ? "shoulder" : combatEntryView(camera.position, cave.root.position) : null;
      if (enteringOrbit) {
        captureControl(controlTransition);
        if (handoff.active) eyeMotionValid = false;
        handoff.cancel();
      }
      resumePose();
      const leavingOverhead = birdsEye();
      clearRightGesture();
      if (enteringOrbit) {
        shoulderView = enteringView === "shoulder";
        // An interrupted acquisition may still display another heading than
        // its orbit endpoint. Carry the shown heading into the overhead view.
        const dx = camera.target.x - camera.position.x, dz = camera.target.z - camera.position.z;
        if (Math.hypot(dx, dz) > 1e-7) orbit.yaw = orbit.tYaw = Math.atan2(-dx, -dz);
        else if (camera.up && Math.hypot(camera.up.x, camera.up.z) > 1e-7) orbit.yaw = orbit.tYaw = Math.atan2(-camera.up.x, -camera.up.z);
      }
      cave.weapon.aiming = !cave.weapon.aiming;
      if (!cave.weapon.aiming) {
        crew.stopBurst(cave);
        crew.releaseSwing(cave, true);
        unlockAim();
        // Keep the shoulder distance through the handoff. Zoom can then bring the orbit closer.
        if (shoulderView) { shoulderView = false; savedDist = clamp(SHOULDER_DISTANCE, DIST_MIN, DIST_MAX); }
      } else {
        // A freshly possessed character can carry its primary without an
        // equipped slot yet. Match scroll/right-click entry before posing it.
        if (!cave.weapon.equipped && !cave.weapon.primaryEquipped) crew.selectWeapon(cave.weapon.selectedSlot, cave);
        if (birdsEye()) {
          beginOverhead(cave, true);
          overheadActive = true;
        }
        carryCursor.stop();
        resetPointer();
        focusAim();
        lockAim();
      }
      crew.poseWeapon(cave);
      syncAim();
      if (petView?.mounted && !armed()) {
        // Carry owns its own eye switch. Don't leave combat's close view
        // latched when the rider zooms out or gets off.
        closeWanted = false; closeCave = null;
        closeMix = closeVelocity = 0;
        petOrbitFromView();
        if (!petView.third) cave.pet.drive[4] = -orbit.pitch;
      }
      if (leavingOverhead) beginCenteredCarry(cave);
      if (enteringOrbit) {
        // Native aim/orbit solvers own the arc and collision constraints.
        // Retain the complete displayed pose while they begin that handoff.
        handoff.begin(controlTransition, true);
        targetWait = assistedTargetWait = 0;
        finishHandoffView(0);
      }
      syncWeaponHud();
      syncModeHud();
      return true;
    };
    const requireCombat = () => {
      const cave = player();
      if (cave && !cave.weapon.aiming && ctx.combatOnly?.()) modeAction("mode-toggle");
    };
    const possess = (cave, transition = null) => {
      // A separate body (crew.js `separateBodies`) stands for its NPC: asking for that NPC keeps it.
      if (cave && (cave === player() || player()?.npc === cave)) { requireCombat(); return true; }
      if (!cave || crew.cavemen.get(cave.traits.name) !== cave) { hud.toast("That Ooga is not available here"); return false; }
      // A scene may refuse an Ooga (whose it is, who is here): the refusal says why and nothing changes.
      const refusal = mayPossess && mayPossess(cave);
      if (refusal) {
        if (!BL.net.unsaid(refusal)) hud.toast(refusal);
        return false;
      }
      // A ghost track (npc-ghosts.js) is someone else's driven Ooga's NPC: never taken over here.
      if (cave.remoteControlled || cave.ghostTrack) { hud.toast(`Someone is already driving ${cave.traits.display}`); return false; }
      // With separate bodies (the hub) the NPC's activity never blocks a body of one's own: an away NPC stays away.
      if (!crew.separateBodies && !cave.avatar && cave.state !== "working" && cave.state !== "chilling" && cave.state !== "sleeping") {
        hud.toast(`${cave.traits.display} is in another place`);
        return false;
      }
      // Every acquisition snapshots the outgoing controller before releasing it.
      // Detached selection keeps its eye; active selection carries mode and view.
      const incoming = transition && typeof transition === "object" ? transition : captureControl(controlTransition);
      const previous = player() && (player().npc || player());
      clearRightGesture();
      release(true);
      if (!crew.control(cave)) {
        if (crew.separateBodies) hud.toast(`No clear ground beside ${cave.traits.display} right now`);
        // Nobody is ever left without an Ooga: the one driven before is taken again, as it was viewed.
        if (previous && previous !== cave) possess(previous, incoming);
        return false;
      }
      // From here on the Ooga is the one driven: the NPC's own body where it is driven, else a separate one.
      cave = player();
      restoredPose = null;
      takeView(cave, incoming);
      fx.say(cave, crew.sleeping ? "zzz..." : "Ooga? Me?", 1.6);
      if (cave.jet && cave.jetRecovering) hud.hint("Jetpack recharges on the ground · restart above 20% fuel");
      requireCombat();
      return true;
    };
    // The Ooga driven now in the view and mode `incoming` describes (as `captureControl` writes them), the shown camera
    // handing over to it: a possession's, or `adopt`'s for an Ooga already driven.
    const takeView = (cave, incoming, blend = true) => {
      if (!blend) handoff.cancel();
      centeredCarry = carrySelection = resumeSleepOverhead = false;
      const nextView = incoming.active ? incoming.view : "orbit";
      // Combat that was overhead, or would go there, comes in at the shoulder where this scene offers no overhead.
      const level = !!incoming.active && !!incoming.combat && nextView !== "first-person" && nextView !== "shoulder" && noOverhead();
      closeWanted = nextView === "first-person";
      shoulderView = !!incoming.combat && nextView === "shoulder" || level;
      closeMix = closeWanted ? 1 : 0;
      closeVelocity = 0; closeCave = closeWanted ? cave : null;
      carryExitMode = carryFocusRemaining = 0;
      cave.weapon.aiming = !!incoming.active && !!incoming.combat;
      if (cave.weapon.aiming && !crew.sleeping && !cave.weapon.equipped && !cave.weapon.primaryEquipped) crew.selectWeapon(cave.weapon.selectedSlot, cave);
      hud.setWeapon(null);
      eyeMotionValid = false;
      dollyTime = DOLLY_HANDOFF;
      distanceVelocity = 0;
      zoomTilt = false;
      zoomPitchVelocity = 0;
      headOrbit = exitAngleHold = false;
      // Carry's first person turns its eye by the orbit's look alone: no roll kept from a view before.
      quat.fromEuler(entryRoll, 0, 0, 0);
      releaseMix = 0;
      resetGroundView();
      restoreHead();
      camera.fov = incoming.fov;
      syncAim();
      orbit.yaw = orbit.tYaw = incoming.yaw;
      orbit.pitch = orbit.tPitch = level ? SHOULDER_PITCH : incoming.pitch;
      orbit.dist = orbit.tDist = incoming.distance;
      shoulderSide = shoulderSideTarget = incoming.side < 0 ? -SHOULDER_SIDE : SHOULDER_SIDE;
      aimAtCursor = aimPreserveFacing = false;
      aimMix = 1; aimVelocity = 0;
      if (birdsEye()) {
        overheadHeight = overheadWanted = incoming.height;
        overheadYaw = overheadTargetYaw = incoming.yaw;
        overheadNorthUp = false; overheadNorthTime = 0;
        overheadTime = OVERHEAD_TIME; overheadMix = 1; overheadVelocity = 0;
        update(0);
      } else if (!closeWanted && !shoulderView) {
        const p = cave.root.position;
        if (incoming.active) {
          const cp = Math.cos(incoming.pitch);
          camera.position.x = p.x + Math.sin(incoming.yaw) * cp * incoming.distance;
          camera.position.y = p.y + Math.sin(incoming.pitch) * incoming.distance;
          camera.position.z = p.z + Math.cos(incoming.yaw) * cp * incoming.distance;
        } else {
          camera.position.x = incoming.eyeX; camera.position.y = incoming.eyeY; camera.position.z = incoming.eyeZ;
        }
        camera.target.x = p.x; camera.target.y = p.y; camera.target.z = p.z;
        beginCenteredCarry(cave);
        carryTime = OVERHEAD_TIME; carryStartOrtho = carryStartScale = 0;
        camera.orthoMix = camera.orthoHeight = 0;
        carrySelection = true;
        carrySelectionEye.x = camera.position.x; carrySelectionEye.y = camera.position.y; carrySelectionEye.z = camera.position.z;
        carrySelectionBody.x = p.x; carrySelectionBody.y = p.y; carrySelectionBody.z = p.z;
        resumeSleepOverhead = crew.sleeping && nextView === "birds-eye" && cave.weapon.aiming;
        unlockAim();
        updateCenteredCarry(cave, 0);
      } else {
        if (restingView(cave) && closeWanted) faceWith(cave);
        update(0);
      }
      if (incoming.active && incoming.focused && armed()) focusAim(true);
      hud.el.act.hidden = false;
      showAct();
      syncAim();
      syncWeaponHud();
      hud.tooltip.hide();
      syncModeHud();
      if (blend) handoff.begin(incoming);
      targetWait = assistedTargetWait = 0;
      finishHandoffView(0);
    };
    // The view and mode of the Ooga driven now, to give back later with `adopt` (the Timechain doorway keeps the one it
    // was walked into with, and the room's on the way out): the view, combat, the look as an angle from the Ooga's
    // heading, pitch, zoom, the overhead height over its feet and the shoulder side, as `carried` keeps them.
    const viewState = () => {
      const cave = player();
      if (!cave) return null;
      const overhead = birdsEye(), feet = cave.root.position.y - cave.baseY;
      return { view: resumeSleepOverhead ? "birds-eye" : viewMode(), combat: !!cave.weapon.aiming, relYaw: (overhead ? overheadYaw : orbit.yaw) - cave.root.rotation.y,
        pitch: overhead ? Math.PI / 2 : orbit.pitch, distance: overhead ? overheadHeight - cave.baseY : orbit.dist, height: overhead ? overheadHeight - feet : camera.position.y - feet,
        side: shoulderSideTarget < 0 ? -1 : 1 };
    };
    // The Ooga driven now takes a view and mode `viewState` gave, blending from the view shown, without letting go of it.
    // Scripted doorways pass blend=false when their own lens already animates the handoff.
    // First person keeps the look it has (where the Ooga faces now is what it looks at); the others take the kept look
    // from the Ooga's heading, pitch and zoom.
    const adopt = (state, blend = true) => {
      const cave = player();
      if (!cave || !state || !VIEWS.includes(state.view) || firstOnly) return false;
      const t = captureControl(controlTransition), feet = cave.root.position.y - cave.baseY;
      t.active = true; t.view = state.view; t.combat = state.combat; t.side = state.side; t.focused = false;
      if (state.view !== "first-person") {
        t.yaw = cave.root.rotation.y + state.relYaw; t.pitch = state.pitch; t.distance = state.distance;
        t.height = state.view === "birds-eye" ? feet + state.height : state.height;
      }
      // What a letting go would clear, short of letting go: a look, the centred carry, a captured cursor and the
      // close view's held angles.
      endLook();
      clearRightGesture();
      endCenteredCarry();
      unlockAim();
      headOrbit = exitAngleHold = closeCameraActive = entryRebase = entryOffsetActive = false;
      takeView(cave, t, blend);
      requireCombat();
      return true;
    };
    const rememberSleepView = () => {
      const up = camera.up;
      viewRotation(releaseRotation, camera.target.x - camera.position.x, camera.target.y - camera.position.y, camera.target.z - camera.position.z, up ? up.x : 0, up ? up.y : 1, up ? up.z : 0, orbit.yaw);
      releaseMix = 1;
    };
    // `carried` from the Ooga driven now, written in place every frame and on letting go, so it is current however a scene
    // tears down: the look relative to its heading, so it means the same in another scene; the overhead height over its
    // feet. As `captureControl` reads it, without the camera pose.
    const remember = (cave) => {
      if (!ctx.carry) return;
      const c = carried || (carried = {}), w = cave.weapon, overhead = birdsEye(), feet = cave.root.position.y - cave.baseY;
      c.name = cave.traits.name; c.view = resumeSleepOverhead ? "birds-eye" : viewMode(); c.combat = !!w.aiming;
      c.focused = softAimFocused || document.pointerLockElement === canvas;
      c.relYaw = (overhead ? overheadYaw : orbit.yaw) - cave.root.rotation.y;
      c.pitch = overhead ? Math.PI / 2 : orbit.pitch; c.distance = overhead ? overheadHeight - cave.baseY : orbit.dist;
      c.height = overhead ? overheadHeight - feet : camera.position.y - feet; c.side = shoulderSideTarget < 0 ? -1 : 1;
      // Parked weapons (crew.js `parkWeapons`) are still the visitor's: the next scene with weapons gets them back.
      c.held = w.parked ? w.parked.held : w.equipped ? 2 : w.primaryEquipped ? 1 : 0; c.ammo = w.parked ? w.parked.ammo : w.ammo;
      if (!KEEP_VIEW || ctx.combatOnly?.()) return;
      chosen.view = c.view; chosen.combat = c.combat; chosen.relYaw = c.relYaw; chosen.pitch = c.pitch;
      chosen.distance = c.distance; chosen.height = c.height; chosen.side = c.side; chosen.held = c.held;
      // Only a scene with jetpacks has a say: one without leaves the choice made where it could be.
      if (ctx.jetpackStatus && cave.jetpackOwned) chosen.jet = !!cave.jet;
    };
    // The next `navigate`, in this same tick, keeps this look, pitch and zoom from the Ooga's new heading.
    let arriving = null, arrivalMovement = false;
    // A crossing inside a scene (`navigate` with `keepView`) keeps the look the visitor has now, as an arrival keeps the
    // carried one: its angle from the Ooga's heading, its pitch and its zoom.
    const crossingKeep = { relYaw: 0, pitch: 0, distance: 0 };
    // A scene's arrival with the visitor's own Ooga: possessed with the view and combat it last had where they carry, its
    // weapon back in hand where this scene allows (the primary when the rifle is not), and the next `navigate` keeping the
    // look, pitch and zoom. Nothing blends in from the old scene's camera, whose coordinates mean nothing here. Before
    // anything is carried this page, the view this browser last chose stands in, for whichever Ooga arrives; `anyOoga`
    // takes what is carried for a different Ooga too (one account's Ooga giving way to another's). Whether a carried
    // state was applied; without one it is an ordinary possess.
    const arrive = (cave, anyOoga = false) => {
      const c = !ctx.carry ? null : carried ? (anyOoga || carried.name === cave.traits.name ? carried : null) : saved;
      if (!c) { possess(cave); return false; }
      const t = captureControl(arrivalTransition), feet = cave.root.position.y - cave.baseY, held = c.held, ammo = c.ammo, focused = c.focused;
      t.active = true; t.view = c.view; t.combat = c.combat; t.yaw = cave.root.rotation.y + c.relYaw; t.pitch = c.pitch;
      t.distance = c.distance; t.height = c.view === "birds-eye" ? feet + c.height : c.height; t.side = c.side; t.focused = false;
      // Letting go of an Ooga already driven rewrites `carried`: the look the navigate keeps is copied first. An overhead
      // look comes in at the shoulder's pitch where this scene offers no overhead (`takeView`).
      arrivalKeep.relYaw = c.relYaw; arrivalKeep.pitch = c.view === "birds-eye" && noOverhead() ? SHOULDER_PITCH : c.pitch;
      arrivalKeep.distance = c.distance;
      if (!possess(cave, t)) return false;
      cave = player();
      // A scene load may finish after its input gesture. Restore mouse-look without requesting native lock;
      // the next canvas gesture can capture it. A deliberately released cursor stays released.
      if (focused) focusAim();
      handoff.cancel();
      // The weapon and rounds it left with: once let go of, the Ooga works as the crew's again through the fade, and its
      // work can take up the rifle or fire it.
      const w = cave.weapon, now = w.equipped ? 2 : w.primaryEquipped ? 1 : 0, slot = held === 2 && w.secondaryOwned ? 2 : held && w.primaryOwned ? 1 : 0;
      if (Number.isFinite(ammo)) w.ammo = ammo;
      if (crew.weaponsEnabled && slot !== now && (slot || !w.aiming)) crew.selectWeapon(slot, cave);
      // The jetpack this browser last wore, on the page's first arrival.
      if (c === saved && c.jet && !cave.jet && ctx.wearJetpack) ctx.wearJetpack(cave);
      arriving = arrivalKeep;
      arrivalMovement = true;
      return true;
    };
    // Lifecycle only (a scene's teardown, a switch to another Ooga or a gorilla, an account that may no longer drive it):
    // the camera stays where it is, on a target of its own, until the next possession.
    const release = () => {
      stopPet();
      if (firstOnly && player() && !disposed) return;
      bagViewer = null;
      arrivalMovement = false;
      handoff.cancel();
      restoredPose = null;
      endCenteredCarry();
      const cave = player();
      if (!cave) return;
      remember(cave);
      cave.weapon.aiming = false;
      resumeSleepOverhead = false;
      shoulderView = false;
      unlockAim();
      eyeMotionValid = false;
      dollyTime = DOLLY_HANDOFF;
      if (restingView(cave) && closeWanted) {
        const dx = camera.target.x - camera.position.x, dy = camera.target.y - camera.position.y, dz = camera.target.z - camera.position.z;
        rememberSleepView();
        // Close-view input was head-relative; the held camera resumes from that world direction, easing roll upright.
        orbit.yaw = orbit.tYaw = Math.atan2(-dx, -dz);
        orbit.pitch = orbit.tPitch = clamp(Math.atan2(-dy, Math.hypot(dx, dz)), TRAILING_PITCH[0], TRAILING_PITCH[1]);
      }
      if ((closeWanted || closeMix > 0) && ctx.releaseView) ctx.releaseView(cave, camera.position);
      closeWanted = false;
      resetGroundView();
      restoreHead();
      entryRebase = entryOffsetActive = false;
      closeCave = null;
      crew.release();
      syncAim();
      const portrait = clamp(1 - renderer.size.width / Math.max(1, renderer.size.height), 0, 0.6);
      freeTarget.x = camera.target.x;
      freeTarget.y = camera.target.y + portrait * 0.6;
      freeTarget.z = camera.target.z;
      const dx = camera.position.x - freeTarget.x, dy = camera.position.y - freeTarget.y, dz = camera.position.z - freeTarget.z;
      orbit.dist = orbit.tDist = Math.hypot(dx, dy, dz);
      const horizontal = Math.hypot(dx, dz);
      orbit.yaw = orbit.tYaw = horizontal > 1e-5 ? Math.atan2(dx, dz)
        : camera.up ? Math.atan2(camera.up.x, camera.up.z) : orbit.yaw;
      orbit.pitch = orbit.tPitch = clamp(Math.atan2(dy, horizontal), TRAILING_PITCH[0], TRAILING_PITCH[1]);
      closeMix = closeVelocity = 0;
      orbit.target = freeTarget;
      orbit.tx = freeTarget.x; orbit.ty = freeTarget.y; orbit.tz = freeTarget.z;
      distanceVelocity = zoomPitchVelocity = 0;
      dollyTime = DOLLY_HANDOFF;
      eyeMotionValid = false;
      headOrbit = exitAngleHold = closeCameraActive = false;
      carryExitMode = carryFocusRemaining = 0;
      hud.el.act.hidden = true;
      syncJetpackHud();
      syncWeaponHud();
      syncModeHud();
    };
    // Scenes close their own UI first. A press ends a look at a place, or frees the cursor; past those the scene may
    // act on it (leave). It never lets go of the Ooga: the visitor always drives one.
    const escape = () => {
      if (menuOpen) return true;
      if (externalControl) return false;
      if (looking()) { endLook(); return true; }
      if (softAimFocused || lockPending && !lockCancelled || document.pointerLockElement === canvas || performance.now() - unlockedAt < 100) {
        unlockAim();
        return true;
      }
      return false;
    };
    // Nearby actions consume a press; a ready jetpack leaves Space as throttle.
    const action = () => {
      if (menuOpen) return true;
      if (petView?.active) {
        if (active && !externalControl) {
          if (petView.mounted) return crew.playerAction();
          if (player()?.pet?.solo?.flight && player().jet && player().jetFuel > 0) return false;
          crew.jumpPlayer();
        }
        return true;
      }
      // A press during a look goes back to the Ooga first, then acts as the Ooga's own.
      if (looking()) endLook();
      if (player()?.grabbedBy) return true;
      if (ctx.onPlayerAction && ctx.onPlayerAction()) return true;
      if (!active) return true;
      if (externalControl) return false;
      resumePose();
      // A camera-only game takes the press itself (`onFreeAction`, Ooga Mine's work).
      return player() ? crew.playerAction() : !!ctx.onFreeAction && ctx.onFreeAction();
    };
    // Held it climbs, clicked it acts; both mouse buttons on the canvas walk
    const controls = createControls({ move: document.getElementById("joy-move"), runs: true, boost: hud.el.act, chord: canvas, onAction: action, onDrag: (e, dx, dy) => { if (active && !menuOpen && !externalControl) input.orbitBy(e, dx, dy); }, pressActions: true, tabNavigation: true, thumbs: true, shooter: () => petCamera() ? false : externalCombat ? externalCombat() : armed(), canDescend: () => !!fly });
    window.addEventListener("keydown", aimKey, true);
    // Shoulder is a stop for the whole gesture, including momentum. Input's
    // wheel/pinch id is authoritative; callers without one use a quiet gap or reversal.
    const ZOOM_PAUSE = 220;
    // A turn toward a point still easing in an aiming view, whose input otherwise writes the angles directly.
    let turning = false;
    const stopTurn = () => {
      if (!turning) return;
      turning = false;
      orbit.tYaw = orbit.yaw; orbit.tPitch = orbit.pitch;
    };
    let trailingViewInput = false, trailingZoomInput = false, zoomGesture = null, zoomAt = -Infinity, zoomDirection = 0, zoomStopped = false;
    const zoomPitch = (cave, fromDistance) => {
      if (!weaponViewReady(cave)) return;
      if (carryExitMode === 1) return;
      if (!zoomTilt) {
        zoomAnchorPitch = trailingPitchChosen ? orbit.tPitch : viewPitch;
        zoomAnchorDistance = fromDistance;
      }
      // Tilt down from the chosen view as it zooms out, so the far end of the
      // range looks over the place around the actor rather than along it.
      // Below a ceiling, keep the chosen angle exactly; the horizontal boom is
      // only the one-time transition out of shooter view.
      const span = Math.log(DIST_MAX / DIST_MIN);
      const change = Math.log(orbit.tDist / zoomAnchorDistance) / span;
      const p = cave.root.position, covered = ceilingAt && ceilingAt(p.x, p.z, p.y - cave.baseY, cave) < Infinity;
      orbit.tPitch = covered ? zoomAnchorPitch
        : clamp(zoomAnchorPitch + 0.7 * change, Math.min(0.08, zoomAnchorPitch), Math.max(1.1, zoomAnchorPitch));
      trailingPitchChosen = true;
      zoomTilt = true;
    };
    const hooks = {
      hoverIgnore: () => closeWanted || closeMix > 0 ? player() : null,
      onOrbit: (dx, dy) => {
        if (menuOpen) return;
        if (dx || dy) resumePose();
        if ((dx || dy) && hud.fadeDetachedName) hud.fadeDetachedName();
        if (birdsEye()) { moveOverheadPointer(dx, dy); return; }
        // Only a thumb on a button brings a pet's view here (interact.js): the canvas's own drags are `aimPointer`'s.
        if (petCamera()) { turnPet(dx, dy); return; }
        dx *= BL.interact.lookGain; dy *= BL.interact.lookGain;
        const cave = player();
        if (syncLyingView(cave)) {
          if (dx || dy) releaseCursorAim();
          moveLyingView(-dx * 0.0025, dy * 0.0025);
          return;
        }
        if (aimView()) {
          if (dx || dy) releaseCursorAim();
          if (turning) {
            if (!dx && !dy) return;
            stopTurn();
          }
          orbit.yaw = orbit.tYaw -= dx * 0.0025;
          orbit.pitch = orbit.tPitch = clamp(orbit.tPitch + dy * 0.0025, TRAILING_PITCH[0], TRAILING_PITCH[1]);
          return;
        }
        if (dx || dy) stopCarryExit();
        if (dy) { zoomTilt = false; zoomPitchVelocity = 0; }
        orbit.tYaw -= dx * 4e-3;
        if (dy) orbit.tPitch = clamp(orbit.tPitch + dy * 3.5e-3, TRAILING_PITCH[0], TRAILING_PITCH[1]);
        if (cave && !closeWanted) {
          trailingViewInput = true;
          if (dy) trailingPitchChosen = true;
        }
      },
      onZoom: (factor, gesture = null, px = null, py = null) => {
        if (menuOpen || factor === 1 || firstOnly) return;
        // As with the Ooga: zooming in past the nearest orbit goes into the pet's eyes, zooming out comes back.
        // A gesture that crosses between the eyes and the orbit is spent, as the Ooga's is.
        if (petCamera()) {
          if (gesture !== null && gesture === petZoomSpent) return;
          const third = petView.third;
          if (!third) { if (factor > 1 && petView.setThird(true)) petOrbitFromView(); }
          else if (factor < 1 && orbit.tDist <= DIST_MIN + 1e-3) petView.setThird(false);
          else orbit.tDist = clamp(orbit.tDist * factor, DIST_MIN, petMax);
          if (petView.third !== third) petZoomSpent = gesture;
          return;
        }
        const now = performance.now(), direction = Math.sign(factor - 1);
        const fresh = gesture !== null ? gesture !== zoomGesture
          : zoomGesture !== null || direction !== zoomDirection || now - zoomAt > ZOOM_PAUSE;
        zoomGesture = gesture; zoomAt = now; zoomDirection = direction;
        if (fresh) zoomStopped = false;
        if (zoomStopped) return;
        clearRightGesture();
        resumePose();
        if (hud.fadeDetachedName) hud.fadeDetachedName();
        const cave = player();
        if (birdsEye()) {
          // X may preserve a radius below the scroll boundary. Scrolling in
          // there enters shoulder from this pose, never first lifting out.
          const minimum = overheadScrollMin(cave);
          const wanted = clamp(overheadWanted * factor, Math.min(overheadWanted, minimum), Math.max(overheadWanted, DIST_MAX));
          if (wanted !== overheadWanted) {
            anchorOverheadPointer(cave);
            overheadWanted = wanted;
          }
          overheadToShoulder = factor < 1 && wanted <= minimum;
          if (overheadToShoulder) zoomStopped = true;
          return;
        }
        if (aimView()) {
          // Entering shoulder consumes this gesture. A fresh outward
          // gesture can keep zooming through orbit or overhead distance.
          if (factor < 1) {
            if (shoulderView) enterClose(false, true);
            return;
          }
          if (closeWanted) {
            exitClose();
            zoomStopped = true;
            return;
          }
          // Combat that may not go overhead stops at the shoulder.
          if (noOverhead() && cave.weapon.aiming) { zoomStopped = true; return; }
          shooterView(false, null, null, true);
          if (birdsEye()) {
            overheadWanted = clamp(overheadWanted * factor, Math.min(overheadWanted, overheadScrollMin(cave)), Math.max(overheadWanted, DIST_MAX));
            return;
          }
        }
        if (!close) {
          orbit.tDist = clamp(orbit.tDist * factor, DIST_MIN, DIST_MAX);
          return;
        }
        if (closeWanted) {
          if (factor > 1) {
            closeExitScale *= factor;
            if (closeExitScale >= CLOSE_PINCH_EXIT) {
              exitClose();
              if (player()) { trailingZoomInput = true; zoomStopped = true; }
            }
          } else closeExitScale = 1;
          return;
        }
        const fromDistance = orbit.tDist;
        // Inward zoom ends the shoulder handoff indoors too. Holding its
        // height on a shorter boom can put the eye directly above its target.
        if (factor < 1 && carryExitMode) stopCarryExit();
        const minimum = cave ? carryNear : DIST_MIN;
        orbit.tDist = clamp(fromDistance * factor, Math.min(fromDistance, minimum), Math.max(fromDistance, DIST_MAX));
        zoomPitch(cave, fromDistance);
        if (player()) {
          // Ease the chosen distance in the orbit itself: a wheel event must not teleport the eye before its dolly starts.
          trailingZoomInput = true;
        }
        // Past the near orbit the same gesture dollies on into the Ooga's eyes: carry has no shoulder to stop at.
        if (factor < 1 && orbit.tDist <= minimum + 0.001) enterClose(false, true);
      },
      onDoubleTap: (hit) => {
        if (hit && hit.owner.kind === "caveman") {
          const cave = hit.owner.cave;
          if (cave !== player()) possess(cave);
        }
      }
    };
    // A view preset is a look at that place: the visitor keeps driving their Ooga (`look`).
    const goPreset = (name) => {
      const p = presets[name];
      if (p) look(p);
    };
    // Reset framing in the current place. Unlike a preset or navigation, this
    // never releases, relocates or wakes the actor, nor changes cursor focus.
    const resetCamera = () => {
      if (!follow || !active || externalControl || disposed) return false;
      releaseFrame(true);
      handoff.cancel();
      clearRightGesture();
      const cave = player(), overhead = birdsEye(), yaw = overhead ? overheadYaw : cave ? cave.root.rotation.y + Math.PI : orbit.yaw;
      restoredPose = null;
      carrySelection = centeredCarry = false;
      carryExitMode = carryFocusRemaining = 0;
      headOrbit = exitAngleHold = entryRebase = entryOffsetActive = false;
      releaseMix = 0;
      eyeMotionValid = false; dollyTime = DOLLY_HANDOFF;
      distanceVelocity = zoomPitchVelocity = closeVelocity = aimVelocity = overheadVelocity = carryExitVelocity = 0;
      zoomTilt = trailingViewInput = trailingZoomInput = false;
      trailingPitchChosen = true;
      overheadToShoulder = false;
      cursorAim = cursorOccluded = cursorDirection = aimAtCursor = aimPreserveFacing = false;
      clearFeedback(); resetAssist();
      quat.fromEuler(entryRoll, 0, 0, 0);
      camera.up = null;
      orbit.yaw = orbit.tYaw = yaw;
      const carryReset = !!cave && !closeWanted && !overhead && !aimView();
      orbit.pitch = orbit.tPitch = closeWanted ? 0 : carryReset ? carryView.pitch : SHOULDER_PITCH;
      closeMix = closeWanted ? 1 : 0;
      closeExitScale = 1; closeCave = closeWanted ? cave : null;
      closeCameraActive = !!cave && closeWanted && !aimView();
      aimMix = 1;
      if (cave) {
        const p = restingView(cave) && cave.root.quaternion ? cave.sleepHead : cave.root.position;
        followTarget.x = orbit.tx = p.x; followTarget.z = orbit.tz = p.z;
        followTarget.y = orbit.ty = p === cave.sleepHead ? p.y : p.y - cave.baseY + follow.y + cave.viewLift;
        orbit.target = followTarget;
        orbit.dist = orbit.tDist = carryReset ? carryView.dist : carryOrbitMin;
        if (closeWanted && syncLyingView(cave)) lyingYaw = lyingPitch = 0;
        if (overhead) {
          beginOverhead(cave, false, true);
          overheadYaw = overheadTargetYaw = overheadEntryYaw = overheadNorthStartYaw = yaw;
          overheadTime = OVERHEAD_TIME; overheadMix = 1; overheadNorthTime = OVERHEAD_NORTH_TIME;
          overheadHeight = overheadWanted = overheadDefault;
          overheadPointerMoved = false;
          overheadAim.x = p.x; overheadAim.y = p.y - cave.baseY; overheadAim.z = p.z;
        }
      } else {
        const portrait = clamp(1 - renderer.size.width / Math.max(1, renderer.size.height), 0, 0.6);
        freeTarget.x = orbit.tx = camera.target.x;
        freeTarget.y = orbit.ty = camera.target.y + portrait * 0.6;
        freeTarget.z = orbit.tz = camera.target.z;
        orbit.target = freeTarget;
        orbit.yaw = orbit.tYaw = view.yaw;
        orbit.pitch = orbit.tPitch = view.pitch;
        orbit.dist = orbit.tDist = view.dist;
      }
      update(0);
      return true;
    };
    // Call before the crew moves: reads keys and sticks for this frame.
    // A pad's triggers are the mouse's buttons: RT fires (held for auto in combat, V's shot outside it), LT aims down
    // the sights (in bird's-eye it takes the shoulder, as right-click does). X is R, Y is G, B is F and View is X.
    // Each press is acted on once; a trigger held when the pilot lets go of input is let go of with it, and LT also
    // when combat ends. Letting go of LT leaves a right-click aim held with the mouse.
    // `primaryTaken` and `padPrimary`: a scene's `primaryAction` took the mouse's left press or the pad's RT.
    let padFrame = -1, padFire = false, padAds = false, padPrimary = false;
    const resetPad = () => { padFrame = pad.frame; padFire = padAds = mouseAds = ads = false; };
    const readPad = () => {
      const live = active && !externalControl && !menuOpen;
      if (padPrimary && (!live || !(padActions.held & PAD.fire))) { padPrimary = false; ctx.primaryAction(false); }
      if (padFire && (!live || !(padActions.held & PAD.fire))) {
        padFire = false;
        weaponAction("weapon-primary-up");
        crew.setWeaponTrigger(false);
      }
      if (padAds && (!live || !armed() || !(padActions.held & PAD.aim))) {
        padAds = false;
        if (!(live && armed() && mouseAds)) ads = false;
      }
      if (pad.frame === padFrame) return;
      padFrame = pad.frame;
      const cave = player();
      if (!live || !padActions.pressed || !cave) return;
      if (padActions.pressed & PAD.view && crew.weaponsEnabled) modeAction("mode-toggle");
      if (padActions.pressed & PAD.aim && armed()) {
        if (birdsEye()) shooterView(true, renderer.size.width / 2, renderer.size.height / 2);
        else padAds = ads = true;
      }
      if (padActions.pressed & PAD.fire && ctx.primaryAction?.(true)) padPrimary = true;
      else if (padActions.pressed & PAD.fire) {
        if (!armed()) weaponAction("weapon-fire");
        else padFire = weaponAction(cave.weapon.primaryEquipped ? "weapon-primary-down" : "weapon-fire", true);
      }
      if (padActions.pressed & PAD.reload && cave.weapon.equipped) weaponAction(ctx.reloadAnywhere ? "weapon-reload" : "magazine-swap");
      if (padActions.pressed & PAD.swapWeapon) weaponAction("weapon-toggle");
      if (padActions.pressed & PAD.bash && armed() && cave.weapon.equipped) weaponAction("weapon-bash");
    };
    const rideThrust = axes => {
      const pet = player()?.pet;
      crew.thrust(!!(pet?.mount || pet?.solo?.flight) && axes.up > 0);
    };
    const readInput = (dt) => {
      if (BL.broadcastCamera?.controlling) {
        crew.steer(0,0,0,0,0);
        crew.thrust(false);
        releaseTriggerButton();
        return;
      }
      if (petView?.active && (!active || externalControl || !player())) stopPet();
      if (!petView?.active || petView.mounted) readPad();
      if (petView?.active) {
        crew.steer(0, 0); crew.thrust(false);
        if (menuOpen) return;
        if (petCamera()) {
          const a = controls.read();
          if (petView.third) {
            orbit.tYaw += a.yaw * 2.7 * dt;
            orbit.tPitch = clamp(orbit.tPitch + a.pitch * 1.9 * dt, TRAILING_PITCH[0], TRAILING_PITCH[1]);
          }
          if (triggerButtonCave === player()) crew.aimTrigger(facingTarget(player()));
          if (petView.input(player(), a, dt, orbit.yaw + Math.PI)) { rideThrust(a); return; }
        }
      }
      if (!active || externalControl || menuOpen) { if (!buttonsHeld) releaseTriggerButton(); return; }
      if (arrivalMovement) { arrivalMovement = false; controls.takeMovement(); }
      syncAim();
      const a = controls.read();
      // Arrival easing keeps its label; only manual camera input fades it.
      if ((a.x || a.y || a.up || a.yaw || a.pitch || a.orbitYaw) && hud.fadeDetachedName) hud.fadeDetachedName();
      const cave = player();
      // A held AK button keeps firing where the Ooga faces as it turns (in combat, where it aims), before the crew moves.
      if (triggerButtonCave) {
        if (triggerButtonCave !== cave) releaseTriggerButton();
        else crew.aimTrigger(armed() ? null : facingTarget(cave));
      }
      const lying = syncLyingView(cave);
      const shoulderCombat = !!cave && armed() && shoulderView && !closeWanted;
      if (shoulderCombat && a.shiftTap) shoulderSideTarget = -shoulderSideTarget;
      peekTarget = shoulderCombat && a.peek && !a.sprint ? a.x : 0;
      const planted = shoulderCombat && !!a.peek && !a.sprint;
      // A scene may hold the Ooga where it stands for a while (`holdMove(cave)`: Valhodl's weapon loadups), the view
      // and the jetpack still its own.
      const held = !!cave && !!ctx.holdMove && ctx.holdMove(cave);
      // The controller already removed the chosen radial dead zone. Map
      // its remaining travel onto the crew's usable range above 5% jitter.
      const stick = cave && (pad.lx || pad.ly) && a.x === pad.lx && a.y === pad.ly ? Math.hypot(a.x, a.y) : 0;
      const gain = stick && stick < 1 ? .95 + .05 / stick : 1;
      const moveX = planted || held ? 0 : a.x * gain, moveY = planted || held ? 0 : a.y * gain;
      if (restoredPose) {
        if (a.x || a.y || a.up || a.yaw || a.pitch || a.orbitYaw) resumePose();
        else return;
      }
      if (aimView()) {
        // Armed, the controls keep Q/E off the look axis (birds-eye orbits with them); aiming views turn with them here.
        // A pad's look speed lets `a.yaw` pass 1; Q and E take only the room left, as they did at 1.
        const turnMax = Math.max(1, Math.abs(a.yaw)), turn = clamp(a.yaw + a.orbitYaw, -turnMax, turnMax);
        if (a.x || a.y || a.up || turn || a.pitch) releaseCursorAim();
        if (lying) moveLyingView(turn * YAW_RATE * dt, a.pitch * PITCH_RATE * dt);
        else if (turning && !turn && !a.pitch) {
          orbit.yaw = damp(orbit.yaw, orbit.tYaw, 14, dt);
          orbit.pitch = damp(orbit.pitch, orbit.tPitch, 14, dt);
          if (Math.abs(orbit.tYaw - orbit.yaw) < 1e-3 && Math.abs(orbit.tPitch - orbit.pitch) < 1e-3) {
            orbit.yaw = orbit.tYaw; orbit.pitch = orbit.tPitch; turning = false;
          }
        } else {
          stopTurn();
          orbit.yaw = orbit.tYaw += turn * YAW_RATE * dt;
          orbit.pitch = orbit.tPitch = clamp(orbit.tPitch + a.pitch * PITCH_RATE * dt, TRAILING_PITCH[0], TRAILING_PITCH[1]);
        }
        if (armed()) poseAim();
      }
      // A stick supplies angular velocity. Apply this frame's deflection
      // before steering, so reversing or releasing it leaves no queued turn.
      const stickView = cave && (pad.rx || pad.ry) && !lying && !birdsEye() && !aimView();
      if (stickView && pad.rx && a.yaw) orbit.tYaw = orbit.yaw += a.yaw * YAW_RATE * dt;
      const movementYaw = birdsEye() ? overheadYaw : orbit.yaw;
      // The normal aim and trigger logic still runs in combat. Only the pet takes the stride.
      if (petView?.mounted && petView.input(cave, a, dt, movementYaw + Math.PI, true, moveX, moveY)) { rideThrust(a); return; }
      const fx0 = -Math.sin(movementYaw), fz0 = -Math.cos(movementYaw);
      const rx = Math.cos(movementYaw), rz = -Math.sin(movementYaw);
      if (cave) {
        const p = cave.root.position;
        followTarget.x = p.x;
        followTarget.y = p.y - cave.baseY + follow.y + frameLift;
        followTarget.z = p.z;
        orbit.target = followTarget;
        if (cave.jet) crew.thrust(a.up > 0);
        else if (cave.traits.footRockets) crew.holdRocketJump(a.up > 0);
        crew.steer(fx0 * moveY + rx * moveX, fz0 * moveY + rz * moveX, armed() ? 1 : close ? closeMix : 0, moveY, moveX,
          armed() && ads ? 0.65 : a.sprint ? WALK.run : 1, peekTarget);
      } else if (fly) {
        // A camera-only game's view (`fly`).
        if (orbit.target === freeTarget) {
          const stopStrafe = panStrafe && (!a.x || panStrafe * a.x < 0), stopForward = panForward && (!a.y || panForward * a.y < 0);
          const stopClimb = panClimb && (!a.up || panClimb * a.up < 0);
          if (stopStrafe || stopForward || stopClimb) {
            // Consume released or reversed input's leftover damping; the eye's current center stops release snapping back.
            const offset = orbit.dist * (1 - closeMix), cp = Math.cos(viewPitch);
            const centerX = camera.position.x - Math.sin(orbit.yaw) * cp * offset;
            const centerY = camera.position.y - Math.sin(viewPitch) * offset;
            const centerZ = camera.position.z - Math.cos(orbit.yaw) * cp * offset;
            const sr = Math.sin(panYaw), cr = Math.cos(panYaw);
            if (stopStrafe) {
              const target = (centerX - freeTarget.x) * cr - (centerZ - freeTarget.z) * sr;
              const current = (centerX - orbit.tx) * cr - (centerZ - orbit.tz) * sr;
              freeTarget.x += target * cr; freeTarget.z -= target * sr;
              orbit.tx += current * cr; orbit.tz -= current * sr;
            }
            if (stopForward) {
              const target = (centerX - freeTarget.x) * sr + (centerZ - freeTarget.z) * cr;
              const current = (centerX - orbit.tx) * sr + (centerZ - orbit.tz) * cr;
              freeTarget.x += target * sr; freeTarget.z += target * cr;
              orbit.tx += current * sr; orbit.tz += current * cr;
            }
            if (stopClimb) freeTarget.y = orbit.ty = centerY;
          }
        }
        if (a.x || a.y || a.up) {
          if (orbit.target !== freeTarget) {
            freeTarget.x = orbit.target.x;
            freeTarget.y = orbit.target.y;
            freeTarget.z = orbit.target.z;
            orbit.target = freeTarget;
          }
          const speed = (fly.speed + orbit.tDist * fly.perDist) * dt;
          freeTarget.x += (fx0 * a.y + rx * a.x) * speed;
          freeTarget.z += (fz0 * a.y + rz * a.x) * speed;
          if (a.up) {
            // Underground bounds apply to the eye: a pitched orbit's focus can sit below its floor, and must stay there.
            const offset = fly.yMin === undefined ? 0 : Math.sin(viewPitch) * orbit.dist * (1 - closeMix);
            freeTarget.y = clamp(freeTarget.y + a.up * fly.climb * dt, (fly.yMin === undefined ? 0 : fly.yMin) - offset, fly.yMax - offset);
          }
          clampTarget(freeTarget);
        }
        panStrafe = a.x; panForward = a.y; panClimb = a.up;
        panYaw = orbit.yaw;
      }
      if (a.yaw || a.pitch) stopCarryExit();
      if (birdsEye()) {
        if (a.orbitYaw) {
          overheadNorthUp = false;
          overheadPointerMoved = true;
          assistedTargetWait = 0;
        }
        overheadTargetYaw += a.orbitYaw * YAW_RATE * dt;
        if (a.yaw || a.pitch) moveOverheadPointer(-a.yaw * 500 * dt, a.pitch * 500 * dt);
        return;
      }
      if (!aimView() && lying && (a.yaw || a.pitch)) {
        moveLyingView(a.yaw * YAW_RATE * dt, a.pitch * PITCH_RATE * dt);
      } else if (!lying && a.yaw) {
        if (!stickView || !pad.rx) orbit.tYaw += a.yaw * YAW_RATE * dt;
        if (cave && !closeWanted) trailingViewInput = true;
      }
      if (!lying && a.pitch) {
        zoomTilt = false;
        zoomPitchVelocity = 0;
        const directPitch = stickView && pad.ry;
        orbit.tPitch = clamp((directPitch ? orbit.pitch : orbit.tPitch) + a.pitch * PITCH_RATE * dt, TRAILING_PITCH[0], TRAILING_PITCH[1]);
        if (directPitch) orbit.pitch = orbit.tPitch;
        if (cave && !closeWanted) trailingViewInput = trailingPitchChosen = true;
      }
    };
    // The camera moves only on input: no drift, auto-orbit or inertia.

    const poseAim = () => {
      if (player()?.grabbedBy || player()?.camp.seat?.lying) return;
      const mix = seatedLook(player());
      // Switching to combat leaves a seated head turned where the eye already is.
      if (player().camp.seat?.beanbag) {
        crew.look(orbit.yaw + Math.PI, orbit.pitch, mix);
        return;
      }
      if (aimPreserveFacing) {
        crew.look(aimBodyYaw, aimBodyPitch, mix);
        player().parts.head.rotation.y = aimBodyHeadYaw * mix;
        return;
      }
      const turn = Math.atan2(Math.sin(orbit.yaw + Math.PI - aimBodyYaw), Math.cos(orbit.yaw + Math.PI - aimBodyYaw));
      crew.look(aimBodyYaw + turn * aimMix, aimBodyPitch + (orbit.pitch - aimBodyPitch) * aimMix, mix);
    };
    const updateAim = (cave, dt) => {
      syncJetpackHud(); syncWeaponHud();
      crew.elevate(0);
      // Match the navigation dolly: zoom starts with continuous velocity,
      // rather than taking its largest sideways/backward step on entry.
      const target = closeWanted ? 1 : 0, decay = Math.exp(-CLOSE_RATE * dt);
      let delta = closeMix - target, impulse = (closeVelocity + CLOSE_RATE * delta) * dt;
      closeMix = target + (delta + impulse) * decay;
      closeVelocity = (closeVelocity - CLOSE_RATE * impulse) * decay;
      if (closeMix < 0 || closeMix > 1 || Math.abs(closeMix - target) < CLOSE_SNAP && Math.abs(closeVelocity) < CLOSE_SNAP * CLOSE_RATE) {
        closeMix = clamp(closeMix, 0, 1);
        if (Math.abs(closeMix - target) < CLOSE_SNAP) closeMix = target;
        closeVelocity = 0;
      }
      // Releasing a shoulder target can restart this spring while zooming in.
      // Finish its eye/aim handoff at the close-view rate so first person
      // cannot retain a slower shoulder offset after the zoom has settled.
      const entryRate = closeWanted ? CLOSE_RATE : AIM_ENTRY_RATE;
      const entryDecay = Math.exp(-entryRate * dt);
      delta = aimMix - 1; impulse = (aimVelocity + entryRate * delta) * dt;
      aimMix = 1 + (delta + impulse) * entryDecay;
      aimVelocity = (aimVelocity - entryRate * impulse) * entryDecay;
      if (1 - aimMix < CLOSE_SNAP && Math.abs(aimVelocity) < CLOSE_SNAP * entryRate) { aimMix = 1; aimVelocity = 0; }
      poseAim();
      shoulderSide = damp(shoulderSide, shoulderSideTarget, SHOULDER_SWAP_RATE, dt);
      if (Math.abs(shoulderSide - shoulderSideTarget) < 1e-4) shoulderSide = shoulderSideTarget;
      peekMix = damp(peekMix, peekTarget, PEEK_RATE, dt);
      if (Math.abs(peekMix - peekTarget) < 1e-4) peekMix = peekTarget;
      adsMix = damp(adsMix, ads ? 1 : 0, CLOSE_RATE, dt);
      if (Math.abs(adsMix - (ads ? 1 : 0)) < CLOSE_SNAP) adsMix = ads ? 1 : 0;
      const h = cave.traits.height, p = bodyOrigin(cave);
      if ((cave.camp.rolling || cave.camp.seat?.lying) && closeWanted) {
        // First person belongs to the rolling or resting head rather than an upright
        // world-space boom. The rendered head supplies the eye, forward and
        // up axes, while bounded local look follows it through the roll.
        syncLyingView(cave);
        applyLyingView(cave);
        camera.position.x = headEye[0]; camera.position.y = headEye[1]; camera.position.z = headEye[2];
        camera.target.x = headEye[0] + rollingForward[0] * CLOSE_LOOK_DIST;
        camera.target.y = headEye[1] + rollingForward[1] * CLOSE_LOOK_DIST;
        camera.target.z = headEye[2] + rollingForward[2] * CLOSE_LOOK_DIST;
        camera.up = sleepCameraUp;
        camera.orthoMix = 0;
        camera.fov = Math.min(MAX_FOV, Math.max(BASE_FOV, 2 * Math.atan(Math.tan(MIN_HFOV / 2) / (renderer.size.width / Math.max(1, renderer.size.height))))) * (1 - 0.2 * adsMix);
        cave.weapon.aimYaw = lyingYaw;
        cave.weapon.aimPitch = lyingPitch;
        crew.poseWeapon(cave);
        if (armed()) updateFeedback(cave, dt);
        syncHeadVisibility(cave);
        carryCursor.updateAim(aimMix);
        eyeMotionValid = false;
        return;
      }
      const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch), sy = Math.sin(orbit.yaw), cy = Math.cos(orbit.yaw);
      const shoulderHeight = cave.headOffset * 0.95 + cave.viewLift;
      const face = closeMix ? closeEye(cave) : null;
      const eyeClearance = face ? shoulderHeight + closeMix * (face[1] - p.y + cave.baseY - shoulderHeight) : shoulderHeight;
      const eyeY = p.y - cave.baseY + eyeClearance;
      // Aiming down the sights narrows the view only: the eye holds its place,
      // so the zoom spreads the actor out from the crosshair rather than in.
      const distance = shoulderDistance(cave, orbit.pitch) * h * (1 - closeMix), side = shoulderSide * h * (1 - closeMix);
      const eyeForward = face ? 0 : 0.16 * h * closeMix;
      // Ordinary aim stays above the head. Only a steep upward look lowers
      // the boom; distance supplies the room needed to keep the feet in view.
      const boomPitch = shoulderBoomPitch(orbit.pitch), horizontal = Math.cos(boomPitch) * distance - cp * eyeForward;
      const peek = peekMix * PEEK_CAMERA * h;
      const x = p.x + sy * horizontal + cy * (side + peek) + (face ? (face[0] - p.x) * closeMix : 0);
      const y = eyeY + Math.sin(boomPitch) * distance + shoulderLift(orbit.pitch) * h * (1 - closeMix);
      const z = p.z + cy * horizontal - sy * (side + peek) + (face ? (face[2] - p.z) * closeMix : 0);
      if (aimMix < 1 && closeMix > 0) {
        // A fresh inward scroll may arrive before shoulder entry finishes.
        // Approach the eyes directly; a polar arc flips sides as it crosses
        // the head to reach the first-person eye just in front of the face.
        camera.position.x = aimEntry.x + p.x - aimEntryBody.x + (x - aimEntry.x - p.x + aimEntryBody.x) * aimMix;
        camera.position.y = aimEntry.y + p.y - aimEntryBody.y + (y - aimEntry.y - p.y + aimEntryBody.y) * aimMix;
        camera.position.z = aimEntry.z + p.z - aimEntryBody.z + (z - aimEntry.z - p.z + aimEntryBody.z) * aimMix;
      } else if (aimMix < 1) {
        const endX = x - p.x, endY = y - eyeY, endZ = z - p.z;
        const endYaw = Math.atan2(endX, endZ);
        const arcYaw = aimEntryYaw + Math.atan2(Math.sin(endYaw - aimEntryYaw), Math.cos(endYaw - aimEntryYaw)) * aimMix;
        const arcHorizontal = aimEntryRadius + (Math.hypot(endX, endZ) - aimEntryRadius) * aimMix;
        camera.position.x = p.x + Math.sin(arcYaw) * arcHorizontal;
        camera.position.y = eyeY + aimEntryHeight + (endY - aimEntryHeight) * aimMix;
        camera.position.z = p.z + Math.cos(arcYaw) * arcHorizontal;
      } else {
        camera.position.x = x; camera.position.y = y; camera.position.z = z;
      }
      camera.position.y += stepCamera(cave, dt) * (1 - closeMix) * aimMix;
      // The outward dolly is an orbit path. Keep it unrestricted throughout
      // the handoff instead of dropping physical clearance only at mix zero.
      clampCamera(camera.position, closeMix, eyeClearance, false, dt, false, true, false, !closeWanted);
      // Use the actual pet eye for the viewing ray. The rider and the AK
      // stay in world space, so a shot still starts at the muzzle above it.
      if (petView?.mounted) {
        petView.setThird(!closeWanted);
        if (closeMix) {
          petView.eyePosition(petAnchor);
          const pos = camera.position;
          pos.x += (petAnchor.x - pos.x) * closeMix;
          pos.y += (petAnchor.y - pos.y) * closeMix;
          pos.z += (petAnchor.z - pos.z) * closeMix;
        }
      }
      camera.fov = Math.min(MAX_FOV, Math.max(BASE_FOV, 2 * Math.atan(Math.tan(MIN_HFOV / 2) / (renderer.size.width / Math.max(1, renderer.size.height))))) * (1 - 0.2 * adsMix);
      setOverheadProjection(cave, aimEntryOrtho * (1 - aimMix));
      if (aimAtCursor && !overheadExit) {
        // Solve a world-up view that puts the selected point under the gliding
        // cursor. Interpolating an unrelated camera rotation lets it drift off
        // the object or even push that object outside the screen mid-swoop.
        const dx = cursorPoint.x - camera.position.x, dy = cursorPoint.y - camera.position.y, dz = cursorPoint.z - camera.position.z;
        const tangent = Math.tan(camera.fov * 0.5), remaining = 1 - aimMix;
        const sx = aimScreenX * remaining * tangent * renderer.size.width / renderer.size.height, sy = aimScreenY * remaining * tangent;
        const pitch = Math.atan(sy) - Math.asin(clamp(dy / Math.hypot(dx, dy, dz) * Math.sqrt((1 + sx * sx + sy * sy) / (1 + sy * sy)), -1, 1));
        const yaw = Math.atan2(-dx, -dz) + Math.atan2(sx, Math.cos(pitch) + sy * Math.sin(pitch));
        viewRotation(aimPanRotation, -Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch), 0, 1, 0, yaw);
      } else {
        viewRotation(aimLookRotation, -sy * cp, -sp, -cy * cp, 0, 1, 0, orbit.yaw);
        aimPanRotation.set(aimEntryRotation);
        quat.slerpTo(aimPanRotation, aimLookRotation, aimMix);
        if (aimAtCursor && overheadExit) {
          // Retain a picked point through a vertical camera's singularity.
          // Rotate the interpolated screen ray onto that world point, carrying
          // its roll continuously rather than solving a world-up Euler view.
          const tangent = Math.tan(camera.fov * 0.5), remaining = 1 - aimMix;
          const dx = cursorPoint.x - camera.position.x, dy = cursorPoint.y - camera.position.y, dz = cursorPoint.z - camera.position.z;
          const length = Math.hypot(dx, dy, dz), x = dx / length, y = dy / length, z = dz / length;
          let sx = aimScreenX * remaining * tangent * renderer.size.width / renderer.size.height, sy = aimScreenY * remaining * tangent;
          const perspective = 1 - camera.orthoMix, offset = camera.orthoMix * camera.orthoHeight / (2 * tangent);
          let across = sx * sx + sy * sy;
          // A hybrid ray has a displaced origin. Solve its positive view
          // depth, then rotate that full camera-to-point vector onto the aim.
          // This keeps an off-centre target under the same gliding reticle.
          if (across * offset * offset >= length * length && across > 0) {
            const scale = length * 0.999 / (Math.sqrt(across) * offset);
            sx *= scale; sy *= scale; across = sx * sx + sy * sy;
          }
          const a = 1 + across * perspective * perspective;
          const depth = (-across * perspective * offset + Math.sqrt(Math.max(0, length * length * a - across * offset * offset))) / a;
          const w = perspective * depth + offset;
          quat.rotateVec(aimScreenRay, aimPanRotation, sx * w / length, sy * w / length, -depth / length);
          aimCorrection[0] = aimScreenRay[1] * z - aimScreenRay[2] * y;
          aimCorrection[1] = aimScreenRay[2] * x - aimScreenRay[0] * z;
          aimCorrection[2] = aimScreenRay[0] * y - aimScreenRay[1] * x;
          aimCorrection[3] = 1 + aimScreenRay[0] * x + aimScreenRay[1] * y + aimScreenRay[2] * z;
          quat.normalize(aimCorrection);
          quat.multiply(aimPanRotation, aimCorrection, aimPanRotation);
        }
      }
      quat.rotateVec(aimForward, aimPanRotation, 0, 0, -1);
      camera.target.x = camera.position.x + aimForward[0] * CLOSE_LOOK_DIST;
      camera.target.y = camera.position.y + aimForward[1] * CLOSE_LOOK_DIST;
      camera.target.z = camera.position.z + aimForward[2] * CLOSE_LOOK_DIST;
      // A sleeper may wake from a rolled view. Carry its full orientation
      // through the existing aim dolly before returning to world-up.
      if (aimMix < 1) {
        quat.rotateVec(sleepUp, aimPanRotation, 0, 1, 0);
        sleepCameraUp.x = sleepUp[0]; sleepCameraUp.y = sleepUp[1]; sleepCameraUp.z = sleepUp[2];
        camera.up = sleepCameraUp;
      } else camera.up = null;
      if (reticle.dataset.ads !== String(ads)) reticle.dataset.ads = String(ads);
      // Use the same cone and current FOV as the emitted shots, including
      // the ADS transition. Write the DOM only while its visible size changes.
      if (!solvingHandoff) syncReticleRadius();
      // Pose tracks the same ray without collision work between shots.
      if (aimAtCursor) {
        aimPoint.x = cursorPoint.x; aimPoint.y = cursorPoint.y; aimPoint.z = cursorPoint.z;
      } else if (aimPreserveFacing) {
        aimPoint.x = p.x - sy * cp * 60;
        aimPoint.y = eyeY - sp * 60;
        aimPoint.z = p.z - cy * cp * 60;
      } else {
        aimPoint.x = camera.position.x + (camera.target.x - camera.position.x) * 15;
        aimPoint.y = camera.position.y + (camera.target.y - camera.position.y) * 15;
        aimPoint.z = camera.position.z + (camera.target.z - camera.position.z) * 15;
      }
      cave.weapon.aimPitch = -Math.atan2(aimPoint.y - p.y - h * 0.45, Math.hypot(aimPoint.x - p.x, aimPoint.z - p.z));
      const yaw = Math.atan2(aimPoint.x - p.x, aimPoint.z - p.z) - cave.root.rotation.y;
      cave.weapon.aimYaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
      if (overheadExit) {
        // Blend the world aim, so the arm and its attached gun move with
        // the camera handoff even while the body turns beneath them.
        const worldYaw = cave.root.rotation.y + cave.weapon.aimYaw;
        const turn = Math.atan2(Math.sin(worldYaw - aimWeaponYaw), Math.cos(worldYaw - aimWeaponYaw));
        const localYaw = aimWeaponYaw + turn * aimMix - cave.root.rotation.y;
        cave.weapon.aimYaw = Math.atan2(Math.sin(localYaw), Math.cos(localYaw));
        cave.weapon.aimPitch = aimWeaponPitch + (cave.weapon.aimPitch - aimWeaponPitch) * aimMix;
      }
      // Keep the world hold for reflections; the renderer applies the sight
      // pose only while uploading the player's camera view.
      crew.poseWeapon(cave, camera, 0);
      cave.gunSightMix = petView?.mounted ? 0 : adsMix * closeMix * aimMix;
      if (reticle.dataset.sight !== String(cave.gunSightMix > 0.95)) reticle.dataset.sight = String(cave.gunSightMix > 0.95);
      if (armed()) updateFeedback(cave, dt);
      syncHeadVisibility(cave);
      if (overheadExit) {
        overheadMix = overheadExit * (1 - aimMix);
        // A selected point retains its reticle during the swoop. Once the
        // handoff finishes the ordinary shoulder reticle owns the centre.
        if (aimAtCursor && projectAim(cursorPoint)) positionReticle(assistedTargetScreen.x, assistedTargetScreen.y);
        else positionReticle(renderer.size.width / 2, renderer.size.height / 2);
        if (aimMix === 1) { overheadMix = overheadExit = 0; resetAssist(); }
      }
      carryCursor.updateAim(aimMix);
      eyeMotionValid = false;
    };
    // Taking the pet from any third-person view starts its orbit from the camera as shown, so nothing jumps.
    const petOrbitFromView = () => {
      const t = camera.target, dx = camera.position.x - t.x, dy = camera.position.y - t.y, dz = camera.position.z - t.z;
      const horizontal = Math.hypot(dx, dz);
      stopTurn();
      orbit.tx = t.x; orbit.ty = t.y; orbit.tz = t.z;
      orbit.dist = orbit.tDist = clamp(Math.hypot(dx, dy, dz), DIST_MIN, petMax);
      if (horizontal > 1e-5) orbit.yaw = orbit.tYaw = Math.atan2(dx, dz);
      orbit.pitch = orbit.tPitch = clamp(Math.atan2(dy, horizontal), TRAILING_PITCH[0], TRAILING_PITCH[1]);
      distanceVelocity = 0;
      petFollowing = false;
    };
    const updatePetOrbit = (dt) => {
      const a = petAnchor;
      if (petFollowing) { orbit.tx += a.x - petLast.x; orbit.ty += a.y - petLast.y; orbit.tz += a.z - petLast.z; }
      petLast.x = a.x; petLast.y = a.y; petLast.z = a.z; petFollowing = true;
      orbit.tx = damp(orbit.tx, a.x, 5, dt); orbit.ty = damp(orbit.ty, a.y, 5, dt); orbit.tz = damp(orbit.tz, a.z, 5, dt);
      orbit.yaw = damp(orbit.yaw, orbit.tYaw, 14, dt);
      orbit.pitch = damp(orbit.pitch, orbit.tPitch, 14, dt);
      const delta = orbit.dist - orbit.tDist, decay = Math.exp(-CLOSE_RATE * dt), impulse = (distanceVelocity + CLOSE_RATE * delta) * dt;
      orbit.dist = orbit.tDist + (delta + impulse) * decay;
      distanceVelocity = (distanceVelocity - CLOSE_RATE * impulse) * decay;
      const cp = Math.cos(orbit.pitch);
      camera.target.x = orbit.tx; camera.target.y = orbit.ty; camera.target.z = orbit.tz;
      camera.position.x = orbit.tx + Math.sin(orbit.yaw) * cp * orbit.dist;
      camera.position.y = orbit.ty + Math.sin(orbit.pitch) * orbit.dist;
      camera.position.z = orbit.tz + Math.cos(orbit.yaw) * cp * orbit.dist;
      clampCamera(camera.position, 0, undefined, false, dt);
    };
    const updateCamera = (dt) => {
      if (petCamera() && petView.view(player(), petAnchor)) {
        syncJetpackHud();
        const c = player();
        hud.setAct((petView.mounted || c.pet.solo?.flight) && c.jet && !c.jetRecovering && c.jetFuel > 0 ? ACT_FLY : ACT_DO);
        if (petView.mounted) { syncModeHud(); syncWeaponHud(); }
        if (petView.third) updatePetOrbit(dt);
        return;
      }
      if (externalControl && !externalCamera) return;
      if (closeWanted || shoulderView || armed()) frameLiftWanted = 0;
      frameLift = damp(frameLift, frameLiftWanted, 6, dt);
      if (Math.abs(frameLift - frameLiftWanted) < 1e-4) frameLift = frameLiftWanted;
      if (restoredPose) {
        applyPose(restoredPose);
        syncJetpackHud(); syncWeaponHud();
        if (armed()) updateFeedback(player(), dt);
        syncHeadVisibility(player());
        return;
      }
      syncAim();
      const cave = player();
      if (cave) cave.gunSightMix = 0;
      syncModeHud();
      if (birdsEye()) { updateOverhead(cave, dt); return; }
      // A bed or seated pose has its own camera anchor; a held carry-exit
      // height must not turn its later zoom into a vertical, singular orbit.
      if (carryExitMode && !weaponViewReady(cave)) stopCarryExit();
      if (aimView()) { updateAim(cave, dt); return; }
      if (centeredCarry && cave && !closeWanted && !shoulderView) { updateCenteredCarry(cave, dt); return; }
      endCenteredCarry();
      stepLift = stepVelocity = 0;
      const fixedFollow = !!cave && !!ctx.fixedFollow?.();
      camera.orthoMix = 0;
      if (!restingView(cave)) restOrbitCave = null;
      const sleeping = !!(cave && restingView(cave) && cave.root.quaternion);
      const rolling = !!(cave && cave.camp.rolling && cave.root.quaternion);
      const lying = syncLyingView(cave);
      if (sleepingView && !sleeping && cave && closeWanted && closeMix > 0) {
        rememberSleepView();
        // Waking restores the bed's upright stance: ease rendered roll to that heading, no sleep-relative Euler angles.
        orbit.yaw = orbit.tYaw = cave.root.rotation.y + Math.PI;
        orbit.pitch = orbit.tPitch = 0;
        quat.fromEuler(entryRoll, 0, 0, 0);
      }
      if (sleeping && !sleepingView) {
        lyingView = 0;
      }
      sleepingView = sleeping;
      if ((cave || headOrbit) && (closeWanted || closeMix > 0 || closeCameraActive)) {
        if (!closeCameraActive) {
          const up = camera.up;
          viewRotation(cameraRotation, camera.target.x - camera.position.x, camera.target.y - camera.position.y, camera.target.z - camera.position.z, up ? up.x : 0, up ? up.y : 1, up ? up.z : 0, orbit.yaw);
          closeCameraActive = true;
        }
      } else closeCameraActive = false;
      camera.up = null;
      syncJetpackHud();
      syncWeaponHud();
      if (cave) {
        const p = cave.root.position;
        if (headOrbit) {
          headAnchor(cave, followTarget);
          followTarget.x += headOrbitOffset.x; followTarget.y += headOrbitOffset.y; followTarget.z += headOrbitOffset.z;
        } else {
          // Follow the horizontal step made since readInput, without
          // spring lag or a snap on a scripted move. Height still eases.
          if ((pad.lx || pad.ly) && !sleeping && !fixedFollow && orbit.target === followTarget) {
            const dx = p.x - followTarget.x, dz = p.z - followTarget.z;
            if (Math.hypot(dx, dz) <= WALK.speed * WALK.run * dt + 1e-5) {
              orbit.tx += dx; orbit.tz += dz;
            }
          }
          const focus = sleeping ? cave.sleepHead : !closeWanted && cave.camp.seat?.viewFocus || p;
          followTarget.x = focus.x;
          followTarget.y = sleeping ? cave.sleepHead.y : p.y - cave.baseY + follow.y + frameLift;
          followTarget.z = focus.z;
        }
      }
      if (exitAngleHold && !closeWanted && closeMix === 0 && !sleeping) {
        const body = cave ? cave.root.position : freeTarget;
        if (Math.hypot(body.x - exitBodyX, body.y - exitBodyY, body.z - exitBodyZ) > 1e-5) exitAngleHold = false;
      }
      const directTrailingView = trailingViewInput && !!cave && !closeWanted;
      // Crossing into first person starts a dolly even when the same wheel event changed the trailing distance.
      // Its corridor recovery keeps the normal motion budget instead of acting as a direct drag.
      const directCameraPosition = directTrailingView || trailingZoomInput && !!cave && !closeWanted;
      trailingViewInput = false;
      trailingZoomInput = false;
      let groundReset = false;
      if (closeWanted && cave && cave !== closeCave) {
        resetGroundView();
        closeMix = closeVelocity = 0;
        faceWith(cave);
      }
      if (close) {
        // Analytic critically damped step: speed stays continuous.
        // First-order easing would add its largest step exactly when the wheel reaches first person.
        const target = closeWanted ? 1 : 0, delta = closeMix - target;
        const decay = Math.exp(-closeRate * dt), impulse = (closeVelocity + closeRate * delta) * dt;
        closeMix = target + (delta + impulse) * decay;
        closeVelocity = (closeVelocity - closeRate * impulse) * decay;
        if (closeMix < 0 || closeMix > 1 || Math.abs(closeMix - target) < CLOSE_SNAP && Math.abs(closeVelocity) < CLOSE_SNAP * closeRate) {
          closeMix = closeMix < 0 ? 0 : closeMix > 1 ? 1 : target;
          closeVelocity = 0;
        }
      } else closeMix = closeVelocity = 0;
      // Direct drags and held keys ease fast rather than land as sent, so uneven input per frame cannot judder.
      orbit.yaw = damp(orbit.yaw, orbit.tYaw, directTrailingView ? DIRECT_VIEW_RATE : 14, dt);
      if (carryExitMode && cave && !closeWanted) {
        zoomPitchVelocity = 0;
      } else if (zoomTilt && cave && !closeWanted && !directTrailingView) {
        const delta = orbit.pitch - orbit.tPitch, decay = Math.exp(-14 * dt), impulse = (zoomPitchVelocity + 14 * delta) * dt;
        orbit.pitch = orbit.tPitch + (delta + impulse) * decay;
        zoomPitchVelocity = (zoomPitchVelocity - 14 * impulse) * decay;
      } else {
        orbit.pitch = damp(orbit.pitch, orbit.tPitch, directTrailingView ? DIRECT_VIEW_RATE : 14, dt);
        zoomPitchVelocity = 0;
      }
      if (cave && close && !sleeping && !rolling) crew.look(orbit.yaw + Math.PI, orbit.pitch, closeMix);
      if (cave && close && !sleeping && !rolling) {
        // A fixed follow keeps the body and camera on the same physical
        // height, without terrain samples or lingering step-height offsets.
        groundReset = trackGround(cave, fixedFollow);
        const p = cave.root.position, ground = groundTarget;
        if (groundReset) groundView = ground;
        else {
          const visualGround = close.visualGroundAt ? close.visualGroundAt(p.x, p.z, ground) : ground;
          // The terrain sample removes the voxel-sized stair jump spatially.
          // Bound its remaining correction by horizontal travel so an uneven
          // footprint cannot transfer a one-frame kick into the body and
          // follow camera. Unlike time damping this keeps pace on a long
          // staircase instead of accumulating height lag. First person stays
          // fixed to the physical eye for precise aiming.
          const groundStep = groundMoved > 1e-6 ? groundMoved * 1.05 : CLOSE_GROUND_RATE * dt * 0.08;
          groundView = closeMix > 0.5 ? visualGround : clamp(visualGround, groundView - groundStep, groundView + groundStep);
        }
        // The orbit already eases toward its target. Give it the smooth floor
        // before leg length or a low ceiling clips the body's correction.
        const terrainLift = groundView - ground;
        groundLift = clamp(terrainLift, -cave.baseY * 0.5, cave.baseY * 0.75);
        crew.elevate(groundLift);
        groundLift = cave.viewLift;
        groundView = ground + groundLift;
        const lift = close.visualGroundAt ? terrainLift + (groundLift - terrainLift) * closeMix : groundLift;
        followTarget.y = p.y - cave.baseY + (headOrbit ? cave.headOffset * close.eyeRatio + headOrbitOffset.y : follow.y + frameLift) + lift;
      } else {
        if (cave && close && !sleeping && !rolling) crew.elevate(0);
        groundLift = 0;
        groundEasing = false;
        groundValid = false;
      }
      {
        // Wheel events change the destination, never the current distance velocity; exact critically damped step.
        const delta = orbit.dist - orbit.tDist, decay = Math.exp(-CLOSE_RATE * dt);
        const impulse = (distanceVelocity + CLOSE_RATE * delta) * dt;
        orbit.dist = orbit.tDist + (delta + impulse) * decay;
        distanceVelocity = (distanceVelocity - CLOSE_RATE * impulse) * decay;
      }
      // Keep the chosen boom rigid relative to a moving body. Lagging its
      // anchor changes the distance and angle on hills and during jumps.
      orbit.tx = fixedFollow ? orbit.target.x : damp(orbit.tx, orbit.target.x, 5, dt);
      orbit.ty = fixedFollow ? orbit.target.y : damp(orbit.ty, orbit.target.y, 5, dt);
      orbit.tz = fixedFollow ? orbit.target.z : damp(orbit.tz, orbit.target.z, 5, dt);
      if (carryExitMode && cave && !closeWanted) {
        // Below a ceiling, extend the boom at the displayed eye's height.
        // Outdoors, ease height separately so a down-aim cannot first dip
        // while its steep viewing angle returns to the chosen carry angle.
        if (carryExitMode === 2) {
          const target = Math.max(carryExitBase, Math.sin(orbit.tPitch) * orbit.tDist);
          const delta = carryExitHeight - target, decay = Math.exp(-CLOSE_RATE * dt);
          const impulse = (carryExitVelocity + CLOSE_RATE * delta) * dt;
          carryExitHeight = target + (delta + impulse) * decay;
          carryExitVelocity = (carryExitVelocity - CLOSE_RATE * impulse) * decay;
        }
        orbit.pitch = Math.asin(clamp(carryExitHeight / orbit.dist, -1, 1));
      }
      const { width, height } = renderer.size;
      const aspect = width / Math.max(1, height);
      camera.fov = clamp(2 * Math.atan(Math.tan(MIN_HFOV / 2) / aspect), BASE_FOV, MAX_FOV);
      const portrait = clamp(1 - aspect, 0, 0.6);
      let flatten = 0;
      if (cave && close && !trailingPitchChosen && !headOrbit) {
        const span = close.trailingDist - DIST_MIN;
        flatten = span > 0 ? clamp((close.trailingDist - orbit.dist) / span, 0, 1) : 1;
        flatten = flatten * flatten * (3 - 2 * flatten);
      }
      viewPitch = orbit.pitch * (1 - flatten);
      const cp = Math.cos(viewPitch), sp = Math.sin(viewPitch);
      let targetX = orbit.tx, targetY = orbit.ty - portrait * 0.6, targetZ = orbit.tz;
      const orbitX = orbit.tx + Math.sin(orbit.yaw) * cp * orbit.dist;
      const orbitY = orbit.ty + sp * orbit.dist;
      const orbitZ = orbit.tz + Math.cos(orbit.yaw) * cp * orbit.dist;
      let eyeX = freeTarget.x, eyeZ = freeTarget.z, eyeY = freeTarget.y, eyeClearance = close ? close.eyeHeight : 0;
      if ((cave || headOrbit) && closeCameraActive) {
        if (lying && !headOrbit) {
          applyLyingView(cave);
        } else {
          const cp = Math.cos(orbit.pitch);
          viewRotation(headRotation, -Math.sin(orbit.yaw) * cp, -Math.sin(orbit.pitch), -Math.cos(orbit.yaw) * cp, 0, 1, 0, orbit.yaw);
          quat.multiply(headRotation, headRotation, entryRoll);
        }
      }
      if (closeMix > 0) {
        if (headOrbit && !closeWanted) {
          eyeX = orbit.tx; eyeY = orbit.ty; eyeZ = orbit.tz;
        } else if (lying) {
          eyeX = headEye[0]; eyeY = headEye[1]; eyeZ = headEye[2];
          eyeClearance = Math.max(0.1, eyeY - close.groundAt(eyeX, eyeZ, eyeY - 0.1));
        } else if (cave) {
          const face = closeEye(cave);
          if (face) {
            eyeX = face[0]; eyeY = face[1]; eyeZ = face[2];
          } else {
            const origin = bodyOrigin(cave), heading = cave.root.rotation.y, forward = close.eyeForward;
            eyeX = origin.x + Math.sin(heading) * forward;
            eyeY = origin.y - cave.baseY + cave.headOffset * close.eyeRatio + cave.viewLift;
            eyeZ = origin.z + Math.cos(heading) * forward;
          }
          eyeClearance = eyeY - close.groundAt(eyeX, eyeZ, cave.root.position.y - cave.baseY - cave.hop);
        }
      }
      camera.position.x = orbitX + (eyeX - orbitX) * closeMix;
      camera.position.y = orbitY + (eyeY - orbitY) * closeMix;
      camera.position.z = orbitZ + (eyeZ - orbitZ) * closeMix;
      if (entryRebase) {
        // A reversed dolly or a new possession may use another orbit pivot; its zero-time endpoint is the displayed eye.
        entryRebase = false;
        entryOffsetActive = true;
      }
      if (entryOffsetActive) {
        camera.position.x += (entryPosition.x - orbitX) * (1 - closeMix);
        camera.position.y += (entryPosition.y - orbitY) * (1 - closeMix);
        camera.position.z += (entryPosition.z - orbitZ) * (1 - closeMix);
        if (closeMix === 1) entryOffsetActive = false;
      }
      if (dollyTime < DOLLY_HANDOFF) {
        dollyTime = Math.min(DOLLY_HANDOFF, dollyTime + dt);
        const u = dollyTime / DOLLY_HANDOFF, remaining = 1 - u;
        // Finite handoff starts at the previous rendered velocity with zero acceleration and ends at zero for all three.
        // Lets the new dolly brake before reversing direction.
        const carry = dollyTime * remaining * remaining * remaining * (1 + 3 * u);
        camera.position.x += dollyVelocity.x * carry;
        camera.position.y += dollyVelocity.y * carry;
        camera.position.z += dollyVelocity.z * carry;
      }
      const unclampedX = camera.position.x, unclampedY = camera.position.y, unclampedZ = camera.position.z;
      if (!(lying && closeWanted && closeMix === 1)) clampCamera(camera.position, closeMix, eyeClearance, groundEasing, dt, groundReset, directCameraPosition, !cave && orbit.target === freeTarget, headOrbit && !closeWanted && (exitAngleHold || closeMix > 0));
      // A portal wall may pass between the eye and its body while fading out.
      // Translate the orbit's target equally instead of flipping across it.
      if (ctx.preserveClampedLook) {
        targetX += camera.position.x - unclampedX; targetY += camera.position.y - unclampedY; targetZ += camera.position.z - unclampedZ;
      }
      const lookCp = Math.cos(orbit.pitch), lookSp = Math.sin(orbit.pitch);
      let lookX = camera.position.x - Math.sin(orbit.yaw) * lookCp * CLOSE_LOOK_DIST;
      let lookY = camera.position.y - lookSp * CLOSE_LOOK_DIST;
      let lookZ = camera.position.z - Math.cos(orbit.yaw) * lookCp * CLOSE_LOOK_DIST;
      if ((cave || headOrbit) && closeCameraActive) {
        viewRotation(orbitRotation, targetX - camera.position.x, targetY - camera.position.y, targetZ - camera.position.z, 0, 1, 0, orbit.yaw);
        // Follow the previously rendered rotation: a fresh shortest arc between two moving endpoints can reverse at 180.
        if (headOrbit || closeMix === 1) quat.copy(cameraRotation, headRotation);
        else if (carryExitMode && !closeWanted && closeMix === 0) {
          // Finish recentering promptly, independently of the zoom spring
          // or later wheel events. Keep following the body's moving anchor.
          const remaining = Math.max(0, carryFocusRemaining - dt);
          const blend = carryFocusRemaining > 0 ? 1 - (remaining / carryFocusRemaining) ** 2 : 1;
          quat.slerpTo(cameraRotation, orbitRotation, blend);
          carryFocusRemaining = remaining;
          if (!remaining) closeCameraActive = false;
        } else quat.slerpTo(cameraRotation, closeWanted ? headRotation : orbitRotation, 1 - Math.exp(-CLOSE_RATE * dt));
        if (!headOrbit && !closeWanted && closeMix === 0) {
          // The close-view boom can end on a different side of the head than the unrestricted orbit.
          // Settle its orientation too; do not discard a still-rolled camera at the position snap.
          const sign = cameraRotation[0] * orbitRotation[0] + cameraRotation[1] * orbitRotation[1] + cameraRotation[2] * orbitRotation[2] + cameraRotation[3] * orbitRotation[3] < 0 ? -1 : 1;
          const error = Math.hypot(cameraRotation[0] - sign * orbitRotation[0], cameraRotation[1] - sign * orbitRotation[1], cameraRotation[2] - sign * orbitRotation[2], cameraRotation[3] - sign * orbitRotation[3]);
          if (error < 1e-4) closeCameraActive = false;
        }
      }
      camera.target.x = targetX + (lookX - targetX) * closeMix;
      camera.target.y = targetY + (lookY - targetY) * closeMix;
      camera.target.z = targetZ + (lookZ - targetZ) * closeMix;
      if (releaseMix > 0) {
        releaseMix = damp(releaseMix, 0, CLOSE_RATE, dt);
        if (releaseMix < CLOSE_SNAP) releaseMix = 0;
        viewRotation(orbitRotation, camera.target.x - camera.position.x, camera.target.y - camera.position.y, camera.target.z - camera.position.z, 0, 1, 0, orbit.yaw);
        quat.copy(cameraRotation, releaseRotation);
        quat.slerpTo(cameraRotation, orbitRotation, 1 - releaseMix);
      }
      if ((cave || headOrbit) && closeCameraActive || releaseMix > 0) {
        quat.rotateVec(sleepForward, cameraRotation, 0, 0, -1);
        quat.rotateVec(sleepUp, cameraRotation, 0, 1, 0);
        camera.target.x = camera.position.x + sleepForward[0] * CLOSE_LOOK_DIST;
        camera.target.y = camera.position.y + sleepForward[1] * CLOSE_LOOK_DIST;
        camera.target.z = camera.position.z + sleepForward[2] * CLOSE_LOOK_DIST;
        sleepCameraUp.x = sleepUp[0]; sleepCameraUp.y = sleepUp[1]; sleepCameraUp.z = sleepUp[2];
        camera.up = sleepCameraUp;
      }
      syncHeadVisibility(cave);
      if (cave && close) headAnchor(cave, motionAnchor);
      else {
        const anchor = cave ? cave.root.position : freeTarget;
        motionAnchor.x = anchor.x; motionAnchor.y = anchor.y; motionAnchor.z = anchor.z;
      }
      if (dt > 0 && eyeMotionValid) {
        eyeVelocity.x = (camera.position.x - previousEye.x) / dt;
        eyeVelocity.y = (camera.position.y - previousEye.y) / dt;
        eyeVelocity.z = (camera.position.z - previousEye.z) / dt;
        anchorVelocity.x = (motionAnchor.x - previousAnchor.x) / dt;
        anchorVelocity.y = (motionAnchor.y - previousAnchor.y) / dt;
        anchorVelocity.z = (motionAnchor.z - previousAnchor.z) / dt;
      } else if (!eyeMotionValid) {
        eyeVelocity.x = eyeVelocity.y = eyeVelocity.z = 0;
        anchorVelocity.x = anchorVelocity.y = anchorVelocity.z = 0;
      }
      previousEye.x = camera.position.x; previousEye.y = camera.position.y; previousEye.z = camera.position.z;
      previousAnchor.x = motionAnchor.x; previousAnchor.y = motionAnchor.y; previousAnchor.z = motionAnchor.z;
      eyeMotionValid = true;
    };
    const finishHandoffView = (dt) => {
      const cave = player();
      if (birdsEye()) updateBirdsEyeAim(cave, dt);
      else if (armed()) {
        if (overheadExit) {
          if (aimAtCursor && projectAim(cursorPoint)) positionReticle(assistedTargetScreen.x, assistedTargetScreen.y);
          else positionReticle(renderer.size.width / 2, renderer.size.height / 2);
        }
        syncReticleRadius();
        updateFeedback(cave, dt);
      }
      syncHeadVisibility(cave);
    };
    // A body lying in a hammock keeps its own head still, since the eye's frame is read from it (`applyLyingView`), so the
    // first-person look it gives is written here for the room (crew.js `visualState`); neutral in any other view.
    const shareRestLook = () => {
      const cave = player();
      if (!cave?.camp.seat?.lying) return;
      const looking = closeWanted && lyingView === 1;
      cave.restLookYaw = looking ? lyingYaw : 0;
      cave.restLookPitch = looking ? lyingPitch : 0;
    };
    // Only the view through the reclined head faces the screen on entry.
    // Orbit and shoulder keep their own heading, pitch and zoom.
    let bagViewer = null;
    const syncBagView = cave => {
      const seat = cave.camp.seat, entering = cave !== bagViewer;
      if (entering) {
        bagViewer = cave;
        releaseCursorAim();
        quat.fromEuler(entryRoll, 0, 0, 0);
      }
      // Put the screen in the seat's turn arc even when the orbit was
      // facing the sitter from the opposite side.
      const forward = seat.ry + Math.PI, circle = 2 * Math.PI;
      const centre = forward + circle * Math.round((orbit.yaw - forward) / circle);
      if (entering && seat.screen) {
        posedHeadFrame(cave);
        const dx = seat.screen.x - headEye[0], dz = seat.screen.z - headEye[2];
        const yaw = Math.atan2(-dx, -dz);
        orbit.tYaw = yaw + circle * Math.round((centre - yaw) / circle);
        orbit.tPitch = Math.atan2(headEye[1] - seat.screen.y, Math.hypot(dx, dz));
        turning = aimView();
      }
      orbit.yaw = clamp(orbit.yaw, centre - seat.turnLimit, centre + seat.turnLimit);
      orbit.tYaw = clamp(orbit.tYaw, centre - seat.turnLimit, centre + seat.turnLimit);
      orbit.pitch = clamp(orbit.pitch, -seat.lookUp, seat.lookDown);
      orbit.tPitch = clamp(orbit.tPitch, -seat.lookUp, seat.lookDown);
    };
    const update = (dt) => {
      arriving = null;
      // The pet's view has let go, and interact.js never heard of the fingers it had: one still down turns nothing more.
      if ((petFingerA.id >= 0 || petFingerB.id >= 0) && !petCamera()) {
        BL.controls.dropLook(petFingerA.id); BL.controls.dropLook(petFingerB.id);
        petFingerA.id = petFingerB.id = -1; petPinchDist = 0;
      }
      if (closeWanted && player()?.camp?.seat?.beanbag) syncBagView(player());
      else bagViewer = null;
      if (ctx.carry && player()) remember(player());
      if (externalControl && !externalCamera) return;
      // Overhead where the scene no longer offers it (a hunt that ended, a view left lying down) comes down to the
      // shoulder, as a right-click there does. A held replay keeps its pose until it is resumed.
      if (birdsEye() && noOverhead() && !restoredPose) shooterView(true, null, null, true);
      const blending = handoff.active;
      if (blending) { handoff.restore(); solvingHandoff = true; }
      updateCamera(dt);
      shareRestLook();
      solvingHandoff = false;
      if (handoff.apply(dt) || blending) finishHandoffView(dt);
    };
    // A connected doorway retains control mode and transforms the displayed
    // camera plus cached anchors. An acquisition blend ends at that boundary.
    const portalPoints = [camera.position, camera.target, freeTarget, followTarget, entryPosition, previousEye,
      previousAnchor, motionAnchor, overheadAim, aimEntryBody, aimEntry, aimPoint, cursorItem, cursorPoint, targetOrigin, buttonTarget,
      carrySelectionEye, carrySelectionBody];
    const portalVectors = [headOrbitOffset, overheadEntry, eyeVelocity, dollyVelocity, anchorVelocity, sleepCameraUp, cursorUp];
    const portalRotations = [orbitRotation, headRotation, cameraRotation, releaseRotation, overheadRotation,
      overheadStartRotation, overheadViewRotation, carryStartRotation, aimEntryRotation, aimLookRotation, aimPanRotation];
    const portalRotation = quat.create();
    const transformView = (m, yaw) => {
      handoff.cancel();
      for (const p of portalPoints) {
        const x = p.x, y = p.y, z = p.z;
        p.x = m[0] * x + m[4] * y + m[8] * z + m[12];
        p.y = m[1] * x + m[5] * y + m[9] * z + m[13];
        p.z = m[2] * x + m[6] * y + m[10] * z + m[14];
      }
      for (const v of portalVectors) {
        const x = v.x, z = v.z;
        v.x = m[0] * x + m[8] * z; v.z = m[2] * x + m[10] * z;
      }
      if (camera.up && camera.up !== sleepCameraUp && camera.up !== cursorUp) {
        const x = camera.up.x, z = camera.up.z;
        camera.up.x = m[0] * x + m[8] * z; camera.up.z = m[2] * x + m[10] * z;
      }
      const x = orbit.tx, z = orbit.tz, ex = exitBodyX, ez = exitBodyZ, gx = groundX, gz = groundZ;
      orbit.tx = m[0] * x + m[8] * z + m[12]; orbit.ty += m[13]; orbit.tz = m[2] * x + m[10] * z + m[14];
      exitBodyX = m[0] * ex + m[8] * ez + m[12]; exitBodyY += m[13]; exitBodyZ = m[2] * ex + m[10] * ez + m[14];
      groundX = m[0] * gx + m[8] * gz + m[12]; groundZ = m[2] * gx + m[10] * gz + m[14];
      groundView += m[13]; groundTarget += m[13]; groundValid = false;
      orbit.yaw += yaw; orbit.tYaw += yaw; panYaw += yaw; lyingYaw += yaw;
      overheadYaw += yaw; overheadTargetYaw += yaw; overheadEntryYaw += yaw; overheadNorthStartYaw += yaw; aimEntryYaw += yaw; aimBodyYaw += yaw;
      aimWeaponYaw += yaw; overheadWeaponYaw += yaw;
      quat.fromEuler(portalRotation, 0, yaw, 0);
      for (const q of portalRotations) quat.multiply(q, portalRotation, q);
      restoredPose = null;
      clearFeedback();
      assistedTargetActive = false; assistedTargetWait = 0;
    };
    // Scripted rides tilt through the pilot so retained zoom/aim state cannot
    // flatten the view again. Overhead becomes a tilted shoulder view.
    const tiltView = (pitch) => {
      // Rides pause input, so weaponViewReady/birdsEye are false even when
      // the retained combat view would return to overhead on arrival.
      if (player()?.weapon.aiming && !closeWanted && !shoulderView) shoulderView = true;
      syncAim();
      releaseCursorAim();
      stopCarryExit();
      trailingPitchChosen = true;
      zoomTilt = false; zoomPitchVelocity = 0;
      orbit.pitch = orbit.tPitch = clamp(pitch, TRAILING_PITCH[0], TRAILING_PITCH[1]);
    };
    // A scripted ride/restart frames a distant world point beneath its HUD.
    // Solve from the real eye, including the shoulder offset and collision,
    // and keep the ordinary view's state so input resumes without snapping.
    const framePoint = (point, screenY, mix = 1, overview = null) => {
      const cave = player();
      if (!follow || !cave || externalControl || disposed) return false;
      mix = clamp(mix, 0, 1);
      if (!mix) return true;
      const dx = camera.position.x - camera.target.x, dy = camera.position.y - camera.target.y, dz = camera.position.z - camera.target.z;
      const horizontal = Math.hypot(dx, dz), up = camera.up;
      const startYaw = horizontal > 1e-7 ? Math.atan2(dx, dz)
        : up && Math.hypot(up.x, up.z) > 1e-7 ? Math.atan2(-up.x, -up.z) : orbit.yaw;
      const startPitch = Math.atan2(dy, horizontal);
      handoff.cancel(); restoredPose = null;
      if (overview) {
        closeWanted = shoulderView = false;
        cave.weapon.aiming = false;
        syncAim();
        frameLift += (overview.height - frameLift) * mix;
        frameLiftWanted = frameLift;
        orbit.dist += (clamp(overview.distance, DIST_MIN, DIST_MAX) - orbit.dist) * mix;
      }
      tiltView(startPitch);
      endCenteredCarry();
      headOrbit = exitAngleHold = entryRebase = entryOffsetActive = false;
      releaseMix = 0;
      aimMix = 1; aimVelocity = 0; aimEntryOrtho = overheadMix = overheadExit = 0; adsMix = ads ? 1 : 0;
      cursorAim = cursorOccluded = cursorDirection = aimAtCursor = aimPreserveFacing = false;
      closeMix = closeWanted ? 1 : 0; closeVelocity = 0; closeCave = closeWanted ? cave : null;
      closeCameraActive = closeWanted;
      distanceVelocity = 0; orbit.tDist = orbit.dist;
      eyeMotionValid = false; dollyTime = DOLLY_HANDOFF;
      trailingViewInput = trailingZoomInput = false;
      peekTarget = peekMix = 0; shoulderSide = shoulderSideTarget;
      quat.fromEuler(entryRoll, 0, 0, 0);
      camera.up = null;
      const p = cave.root.position;
      followTarget.x = orbit.tx = p.x; followTarget.z = orbit.tz = p.z;
      followTarget.y = orbit.ty = p.y - cave.baseY + follow.y + cave.viewLift + frameLift;
      orbit.target = followTarget;
      orbit.yaw = orbit.tYaw = startYaw;
      groundValid = false;
      updateCamera(0);
      const offset = Math.atan((1 - 2 * clamp(screenY, 0.05, 0.95)) * Math.tan(camera.fov * 0.5));
      // One blended correction while turning; a restart or the settled ride
      // resolves the eye's small movement as its boom follows the new angle.
      const passes = mix === 1 ? 4 : 1;
      for (let i = 0; i < passes; i++) {
        const x = camera.position.x - point.x, y = camera.position.y - point.y, z = camera.position.z - point.z;
        const yaw = Math.atan2(x, z), pitch = clamp(Math.atan2(y, Math.hypot(x, z)) + offset, TRAILING_PITCH[0], TRAILING_PITCH[1]);
        const dx = camera.position.x - camera.target.x, dy = camera.position.y - camera.target.y, dz = camera.position.z - camera.target.z;
        const lookYaw = Math.atan2(dx, dz), lookPitch = Math.atan2(dy, Math.hypot(dx, dz));
        const wantedYaw = startYaw + Math.atan2(Math.sin(yaw - startYaw), Math.cos(yaw - startYaw)) * mix;
        const wantedPitch = startPitch + (pitch - startPitch) * mix;
        orbit.yaw = orbit.tYaw = orbit.yaw + Math.atan2(Math.sin(wantedYaw - lookYaw), Math.cos(wantedYaw - lookYaw));
        orbit.pitch = orbit.tPitch = clamp(orbit.pitch + wantedPitch - lookPitch, TRAILING_PITCH[0], TRAILING_PITCH[1]);
        updateCamera(0);
      }
      eyeMotionValid = false;
      return true;
    };
    const releaseFrame = (immediate = false) => {
      frameLiftWanted = 0;
      if (!immediate || !frameLift) return;
      frameLift = 0;
      const cave = player();
      if (cave && !headOrbit && !closeWanted && !shoulderView && !birdsEye()) {
        followTarget.y = cave.root.position.y - cave.baseY + follow.y + cave.viewLift;
        if (orbit.target === followTarget) orbit.ty = followTarget.y;
      }
    };
    const travelMatrix = new Float64Array(16);
    mat4.identity(travelMatrix);
    const travelRefusal = () => {
      const cave = player();
      if (!active || externalControl || disposed) return "Finish the current interaction before travelling";
      if (!cave) return "Choose an Ooga before travelling";
      if (mayPossess) { const denied = mayPossess(cave); if (denied) return denied; }
      if (!cave.root.visible || cave.remoteControlled || cave.health.stunned) return "This Ooga cannot travel right now";
      if (crew.sleeping || cave.bedTravel.manual) return "Wake up before travelling";
      if (cave.bedTravel.mode) return "Finish getting up before travelling";
      if (cave.camp.seat) return "Stand up before travelling";
      if (cave.camp.rolling) return "Finish rolling before travelling";
      if (cave.grabbedBy) return "Wait until this Ooga is released before travelling";
      if (cave.ladder && (cave.ladder.plane || cave.ladder.mix > 0)) return "Finish climbing before travelling";
      if (cave.hop > 0.001 || Math.abs(cave.hopV) > 0.001 || cave.jet && cave.jet.thrust || cave.rocketJumpTime > 0 || cave.leap.thrown) return "Land before travelling";
      return null;
    };
    // The scene validates support and the translated camera before calling.
    // Translation preserves the view family, framing, heading and focus.
    const travel = (position) => {
      if (travelRefusal() || !position || !Number.isFinite(position.x) || !Number.isFinite(position.y) || !Number.isFinite(position.z)) return false;
      clearRightGesture();
      const cave = player(), p = cave.root.position, lift = cave.viewLift;
      travelMatrix[12] = position.x - p.x;
      travelMatrix[13] = position.y + cave.baseY - p.y;
      travelMatrix[14] = position.z - p.z;
      crew.relocatePlayer(position, cave.root.rotation.y);
      crew.elevate(lift);
      transformView(travelMatrix, 0);
      controls.reset(); resetPointer();
      eyeMotionValid = false; dollyTime = DOLLY_HANDOFF;
      distanceVelocity = zoomPitchVelocity = overheadVelocity = carryExitVelocity = 0;
      eyeVelocity.x = eyeVelocity.y = eyeVelocity.z = 0;
      dollyVelocity.x = dollyVelocity.y = dollyVelocity.z = 0;
      anchorVelocity.x = anchorVelocity.y = anchorVelocity.z = 0;
      return true;
    };
    // The scene supplies a safe arrival and resets its collision history first.
    // navigate changes location only, never the visitor's mode or chosen Ooga.
    const navigate = (destination) => {
      handoff.cancel();
      clearRightGesture();
      restoredPose = null;
      centeredCarry = false;
      carryExitMode = carryFocusRemaining = 0;
      eyeMotionValid = false;
      dollyTime = DOLLY_HANDOFF;
      distanceVelocity = 0;
      sleepingView = false;
      headOrbit = exitAngleHold = false;
      entryRebase = entryOffsetActive = false;
      closeCameraActive = false;
      releaseMix = 0;
      quat.fromEuler(entryRoll, 0, 0, 0);
      trailingPitchChosen = false;
      zoomTilt = false;
      zoomPitchVelocity = 0;
      camera.up = null;
      const cave = player(), position = destination.position;
      // An arrival keeps the carried look as an angle from the heading this scene gives, and the carried pitch and zoom; a
      // scripted crossing that carries its own camera through a shield says `framed` and keeps its framing.
      // `keepView` (a doorway inside a scene) keeps the look shown now the same way.
      let keep = cave && !destination.framed ? arriving : null;
      if (!keep && cave && destination.keepView && !destination.framed) {
        crossingKeep.relYaw = orbit.yaw - cave.root.rotation.y; crossingKeep.pitch = orbit.pitch; crossingKeep.distance = orbit.dist;
        keep = crossingKeep;
      }
      arriving = null;
      const yaw = keep ? destination.yaw + Math.PI + keep.relYaw : destination.yaw, pitch = keep ? clamp(keep.pitch, TRAILING_PITCH[0], TRAILING_PITCH[1]) : destination.pitch;
      const dist = keep ? clamp(keep.distance, DIST_MIN, DIST_MAX) : destination.dist;
      resetGroundView();
      overheadToShoulder = false;
      if (birdsEye()) { overheadTime = OVERHEAD_TIME; overheadMix = 1; }
      trailingViewInput = trailingZoomInput = false;
      closeMix = closeWanted ? 1 : 0;
      closeVelocity = 0;
      closeExitScale = 1;
      closeCave = closeWanted ? cave : null;
      orbit.yaw = orbit.tYaw = yaw;
      orbit.pitch = orbit.tPitch = pitch;
      orbit.dist = orbit.tDist = dist;
      if (cave) {
        crew.relocatePlayer(position, destination.yaw + Math.PI);
        if (birdsEye()) {
          // Navigation is a new arrival: an old floor's cursor anchor must
          // not pull the next shoulder handoff back toward that upper level.
          overheadAim.x = cave.root.position.x;
          overheadAim.y = cave.root.position.y - cave.baseY;
          overheadAim.z = cave.root.position.z;
          overheadPointerMoved = false;
          assistedTargetWait = 0;
        }
        followTarget.x = position.x;
        followTarget.y = position.y + follow.y;
        followTarget.z = position.z;
        orbit.target = followTarget;
      } else {
        // No Ooga yet (a scene still arriving): the camera's own target is set there for the possession that follows.
        // A destination named by its position alone looks where an Ooga standing there would be followed.
        const target = destination.target;
        freeTarget.x = target ? target.x : position.x;
        freeTarget.y = target ? target.y : position.y + (follow ? follow.y : 0);
        freeTarget.z = target ? target.z : position.z;
        orbit.target = freeTarget;
      }
      orbit.tx = orbit.target.x;
      orbit.ty = orbit.target.y;
      orbit.tz = orbit.target.z;
      if (aimView()) {
        // Navigation is a new physical arrival, not a dolly from the old
        // scene position or from where a fresh camera was left before a
        // possess. Start directly at its selected shoulder or first-person eye.
        aimMix = 1; aimVelocity = 0;
        aimAtCursor = aimPreserveFacing = false;
      }
      update(0);
    };
    // Debug replay holds the recorded view until a navigation gesture. This
    // preserves an interrupted camera dolly as well as an ordinary settled view.
    const copyVector = (out, value) => { out[0] = value.x; out[1] = value.y; out[2] = value.z; };
    const readVector = (out, value) => { out.x = value[0]; out.y = value[1]; out.z = value[2]; };
    const capturePose = (out) => {
      const cave = player();
      copyVector(out.position, camera.position); copyVector(out.target, camera.target);
      const up = camera.up || cursorUp;
      copyVector(out.up, up); out.fov = camera.fov;
      out.orthoMix = camera.orthoMix || 0; out.orthoHeight = camera.orthoHeight || 0;
      out.mode = viewMode();
      out.closeWanted = closeWanted;
      out.combat = armed();
      out.birdsEyeNorthUp = overheadNorthUp;
      out.character = cave ? cave.traits.name : "";
      out.orbit[0] = orbit.yaw; out.orbit[1] = orbit.pitch; out.orbit[2] = orbit.dist;
      out.orbit[3] = orbit.tx; out.orbit[4] = orbit.ty; out.orbit[5] = orbit.tz;
      if (birdsEye()) { out.orbit[0] = overheadYaw; out.orbit[1] = Math.PI / 2; out.orbit[2] = overheadHeight; }
      out.shoulderSide = shoulderSide; out.closeMix = closeMix; out.ads = adsMix;
      out.headOrbit = headOrbit; copyVector(out.headOffset, headOrbitOffset);
      if (cave) {
        copyVector(out.actor, cave.root.position); copyVector(out.body, cave.root.rotation); copyVector(out.head, cave.parts.head.rotation);
        out.bodyRolled = !!cave.root.quaternion; out.headRolled = !!cave.parts.head.quaternion;
        for (let i = 0; i < 4; i++) {
          out.bodyQuaternion[i] = cave.root.quaternion ? cave.root.quaternion[i] : i === 3 ? 1 : 0;
          out.headQuaternion[i] = cave.parts.head.quaternion ? cave.parts.head.quaternion[i] : i === 3 ? 1 : 0;
        }
        out.selectedSlot = cave.weapon.equipped ? 2 : cave.weapon.primaryEquipped ? 1 : cave.weapon.selectedSlot;
        out.ammo = cave.weapon.ammo; out.unlimited = !!cave.weapon.unlimited;
        out.magazines[0] = crew.magazineAmmo(cave, 0); out.magazines[1] = crew.magazineAmmo(cave, 1); out.magazineCount = crew.magazineCount(cave);
        out.aimYaw = cave.weapon.aimYaw; out.aimPitch = cave.weapon.aimPitch;
        out.jetpack = !!cave.jet; out.fuel = cave.jetFuel;
        out.hop = cave.hop; out.hopV = cave.hopV; out.lift = cave.viewLift;
      } else {
        out.actor.fill(0); out.body.fill(0); out.head.fill(0); out.magazines.fill(0);
        out.bodyQuaternion.fill(0); out.bodyQuaternion[3] = 1;
        out.headQuaternion.fill(0); out.headQuaternion[3] = 1;
        out.bodyRolled = out.headRolled = out.unlimited = out.jetpack = false;
        out.selectedSlot = 1; out.ammo = out.magazineCount = out.aimYaw = out.aimPitch = out.hop = out.hopV = out.lift = 0;
        out.fuel = 1;
      }
      return out;
    };
    const applyPose = (pose) => {
      const cave = player();
      // A look at a place holds only the camera: the Ooga goes on standing, falling or riding where it is.
      if (cave && pose !== lookPose) {
        readVector(cave.root.position, pose.actor); readVector(cave.root.rotation, pose.body); readVector(cave.parts.head.rotation, pose.head);
        cave.root.quaternion = pose.bodyRolled ? pose.bodyQuaternion : null;
        cave.parts.head.quaternion = pose.headRolled ? pose.headQuaternion : null;
        cave.hop = pose.hop; cave.hopV = pose.hopV;
        crew.elevate(pose.lift);
        crew.poseWeapon(cave);
      }
      readVector(camera.position, pose.position); readVector(camera.target, pose.target);
      readVector(sleepCameraUp, pose.up); camera.up = sleepCameraUp; camera.fov = pose.fov;
      camera.orthoMix = pose.orthoMix ?? (pose.mode === "birds-eye" && pose.combat ? 1 : 0);
      camera.orthoHeight = pose.orthoHeight ?? 2 * Math.tan(camera.fov / 2) * pose.orbit[2];
    };
    const restorePose = (pose, exactCamera = true) => {
      handoff.cancel();
      clearRightGesture();
      const cave = player();
      restoredPose = null;
      centeredCarry = false;
      // Read old replay links only at this boundary; all current state and
      // newly copied links use combat and the birds-eye view identifier.
      if (pose.combat === undefined && typeof pose.battle === "boolean") pose.combat = pose.battle;
      delete pose.battle;
      const oldOverhead = pose.mode === "orbit" && pose.combat;
      // First person is only ever an Ooga's own eyes.
      closeWanted = !!cave && (typeof pose.closeWanted === "boolean" ? pose.closeWanted : pose.mode === "first-person" || pose.mode === "eye-level");
      // Only combat has a shoulder view: a replay of an older carry shoulder goes on in the orbit.
      shoulderView = !!cave && pose.mode === "shoulder" && pose.combat !== false;
      // Older cursor-target entries saved a collapsed shoulder eye, sometimes
      // with an offset effectively zero. Repair it before holding the replay;
      // waiting for input leaves the first frame centred behind the head.
      const repairShoulder = shoulderView && !closeWanted && pose.closeMix === 0 && Math.abs(pose.shoulderSide) < SHOULDER_REPAIR_SIDE - 1e-4;
      if (repairShoulder) exactCamera = false;
      if (cave) {
        cave.weapon.aiming = pose.combat === undefined ? pose.mode === "shoulder" || closeWanted && !crew.sleeping : !!pose.combat;
        crew.steer(0, 0, 0, 0, 0);
      }
      applyPose(pose);
      syncAim();
      orbit.yaw = orbit.tYaw = pose.orbit[0]; orbit.pitch = orbit.tPitch = pose.orbit[1]; orbit.dist = orbit.tDist = pose.orbit[2];
      orbit.tx = pose.orbit[3]; orbit.ty = pose.orbit[4]; orbit.tz = pose.orbit[5];
      const target = cave ? followTarget : freeTarget;
      target.x = orbit.tx; target.y = orbit.ty; target.z = orbit.tz; orbit.target = target;
      headOrbit = pose.headOrbit; readVector(headOrbitOffset, pose.headOffset);
      closeMix = pose.closeMix; closeVelocity = distanceVelocity = aimVelocity = 0; aimMix = 1;
      closeCave = cave; shoulderSide = pose.shoulderSide;
      // Exact replay holds its captured eye; once resumed, old links with a
      // collapsed shoulder offset ease back to the selected shoulder.
      shoulderSideTarget = pose.shoulderSide < 0 ? -SHOULDER_SIDE : SHOULDER_SIDE;
      if (repairShoulder) shoulderSide = shoulderSideTarget;
      ads = pose.ads > 0.5; adsMix = pose.ads;
      carryExitMode = carryFocusRemaining = 0; eyeMotionValid = false;
      trailingPitchChosen = true; zoomTilt = false;
      aimAtCursor = aimPreserveFacing = false;
      if (cave) {
        aimBodyYaw = pose.body[1]; aimBodyPitch = pose.head[0]; aimBodyHeadYaw = pose.head[1];
        cave.weapon.aimYaw = pose.aimYaw; cave.weapon.aimPitch = pose.aimPitch;
      }
      if (birdsEye()) {
        overheadHeight = overheadWanted = oldOverhead ? overheadDefault : pose.orbit[2];
        overheadVelocity = 0;
        overheadToShoulder = false;
        overheadNorthUp = !!pose.birdsEyeNorthUp;
        overheadYaw = pose.orbit[0];
        overheadNorthStartYaw = overheadYaw; overheadNorthTime = 0;
        overheadTargetYaw = overheadNorthUp
          ? overheadYaw + Math.atan2(Math.sin(-overheadYaw), Math.cos(-overheadYaw))
          : overheadYaw;
        overheadFov = camera.fov;
        viewRotation(overheadRotation, 0, -1, 0, -Math.sin(overheadYaw), 0, -Math.cos(overheadYaw), overheadYaw);
        overheadTime = OVERHEAD_TIME; overheadMix = 1;
        overheadAim.x = pose.actor[0] + Math.sin(pose.body[1] + pose.aimYaw) * 8;
        overheadAim.y = pose.actor[1] - cave.baseY;
        overheadAim.z = pose.actor[2] + Math.cos(pose.body[1] + pose.aimYaw) * 8;
        if (oldOverhead) exactCamera = false;
      } else if (cave && pose.mode === "orbit" && pose.headOrbit &&
        Math.hypot(orbit.tx - pose.actor[0], orbit.ty - pose.actor[1], orbit.tz - pose.actor[2]) < 1e-5) {
        // Root-centred carry uses the existing replay anchor/offset fields.
        beginCenteredCarry(cave);
      }
      if (!exactCamera) { update(0); capturePose(pose); }
      restoredPose = pose;
      update(0);
      requireCombat();
    };
    const resumePose = () => {
      if (!restoredPose) return;
      if (looking()) { endLook(); return; }
      restoredPose = null;
      const cave = player();
      if (cave && !crew.sleeping) { cave.root.quaternion = null; cave.parts.head.quaternion = null; }
      if (birdsEye()) {
        const height = overheadWanted;
        beginOverhead(cave, true, true);
        overheadWanted = height;
        overheadPointerMoved = false;
      } else if (centeredCarry) beginCenteredCarry(cave);
      else if (armed()) {
        captureAimEntry(player());
        aimMix = aimVelocity = 0;
      }
      resetGroundView();
    };
    // A look at a place (a view preset, a place's own button): the camera held there while the visitor goes on driving
    // the same Ooga, which stands where it is. The character's own camera, its view and carry or combat, is kept once, as
    // the first look begins; looking from one place to another keeps that first one. A movement (or any other camera
    // input, or Escape) ends the look and gives it all back, and the movement goes on to the Ooga in that same frame.
    // A scene may keep a look through a drag by turning it instead (`turnLook`).
    const posePlace = () => ({
      position: [0, 0, 0], target: [0, 0, 0], up: [0, 1, 0], fov: 0, orthoMix: 0, orthoHeight: 0, mode: "", closeWanted: false,
      combat: false, birdsEyeNorthUp: false, character: "", orbit: [0, 0, 0, 0, 0, 0], shoulderSide: 0, closeMix: 0, ads: 0,
      headOrbit: false, headOffset: [0, 0, 0], actor: [0, 0, 0], body: [0, 0, 0], head: [0, 0, 0], bodyRolled: false, headRolled: false,
      bodyQuaternion: [0, 0, 0, 1], headQuaternion: [0, 0, 0, 1], selectedSlot: 1, ammo: 0, unlimited: false, magazines: [0, 0],
      magazineCount: 0, aimYaw: 0, aimPitch: 0, jetpack: false, fuel: 1, hop: 0, hopV: 0, lift: 0
    });
    const lookPose = posePlace(), keptPose = posePlace();
    const looking = () => restoredPose === lookPose;
    const look = (place) => {
      const cave = player(), t = place.target, cp = Math.cos(place.pitch);
      if (!cave) {
        // No Ooga yet (a scene still arriving): the camera's own target goes there.
        freeTarget.x = orbit.tx = t.x; freeTarget.y = orbit.ty = t.y; freeTarget.z = orbit.tz = t.z;
        orbit.target = freeTarget;
        orbit.yaw = orbit.tYaw = place.yaw; orbit.pitch = orbit.tPitch = place.pitch; orbit.dist = orbit.tDist = place.dist;
        return;
      }
      if (!looking()) capturePose(keptPose);
      handoff.cancel();
      clearRightGesture();
      unlockAim();
      crew.steer(0, 0, 0, 0, 0); crew.thrust(false); crew.holdRocketJump(false);
      capturePose(lookPose);
      lookPose.position[0] = t.x + Math.sin(place.yaw) * cp * place.dist;
      lookPose.position[1] = t.y + Math.sin(place.pitch) * place.dist;
      lookPose.position[2] = t.z + Math.cos(place.yaw) * cp * place.dist;
      lookPose.target[0] = t.x; lookPose.target[1] = t.y; lookPose.target[2] = t.z;
      lookPose.up[0] = lookPose.up[2] = 0; lookPose.up[1] = 1;
      lookPose.orthoMix = lookPose.orthoHeight = 0;
      restoredPose = lookPose;
      update(0);
    };
    // Turn a held look round its own target, at the rates a drag turns the orbit; the look goes on. `minPitch`, `maxPitch`
    // bound its height.
    const turnLook = (dx, dy, minPitch, maxPitch) => {
      if (!looking()) return;
      const p = lookPose.position, t = lookPose.target, x = p[0] - t[0], y = p[1] - t[1], z = p[2] - t[2], dist = Math.hypot(x, y, z);
      const yaw = Math.atan2(x, z) - dx * 4e-3, pitch = clamp(Math.asin(y / dist) + dy * 3.5e-3, minPitch, maxPitch);
      p[0] = t[0] + Math.sin(yaw) * Math.cos(pitch) * dist;
      p[1] = t[1] + Math.sin(pitch) * dist;
      p[2] = t[2] + Math.cos(yaw) * Math.cos(pitch) * dist;
    };
    const endLook = () => {
      if (!looking()) return;
      restoredPose = null;
      // Where the Ooga stands now, not where it stood as the look began.
      capturePose(lookPose);
      for (let i = 0; i < 3; i++) { keptPose.actor[i] = lookPose.actor[i]; keptPose.body[i] = lookPose.body[i]; keptPose.head[i] = lookPose.head[i]; }
      for (let i = 0; i < 4; i++) { keptPose.bodyQuaternion[i] = lookPose.bodyQuaternion[i]; keptPose.headQuaternion[i] = lookPose.headQuaternion[i]; }
      keptPose.bodyRolled = lookPose.bodyRolled; keptPose.headRolled = lookPose.headRolled;
      keptPose.hop = lookPose.hop; keptPose.hopV = lookPose.hopV; keptPose.lift = lookPose.lift;
      restorePose(keptPose, true);
      resumePose();
    };
    // `keepInput` hands keys and sticks held meanwhile on to the Ooga (a tour that a movement ended).
    const setActive = (value, keepInput = false) => {
      if (active === value) return;
      if (!value) stopPet();
      handoff.cancel();
      active = value;
      if (!keepInput) controls.reset();
      resetPad();
      unlockAim();
      carryCursor.endAim();
      if (crew && player()) {
        crew.stopBurst(player()); crew.stopReload(player(), true); crew.releaseSwing(player(), true);
        // Held propulsion lets go too: readInput, which would see its key released, does not run while inactive.
        crew.steer(0, 0, 0, 0, 0); crew.thrust(false); crew.holdRocketJump(false);
      }
      reticle.hidden = menuOpen || !value || !armed();
    };
    const dispose = (keep = false) => {
      stopPet();
      if (player()) remember(player());
      handoff.cancel();
      if (turnActive === turnToward) turnActive = null;
      turning = false;
      restoredPose = null;
      disposed = true;
      resetPad();
      unlockAim();
      carryCursor.dispose();
      clearFeedback();
      resetAssist();
      reticle.hidden = true;
      camera.near = savedNear;
      camera.orthoMix = camera.orthoHeight = 0;
      window.removeEventListener("mousemove", aimMouseMove);
      window.removeEventListener("pointerup", aimMouseUp);
      window.removeEventListener("pointerdown", interruptRightGesture, true);
      window.removeEventListener("pointermove", interruptRightGesture, true);
      window.removeEventListener("pointerup", interruptRightGesture, true);
      window.removeEventListener("pointercancel", interruptRightGesture, true);
      window.removeEventListener("keydown", aimKey, true);
      window.removeEventListener("blur", unlockAim);
      document.removeEventListener("visibilitychange", aimVisibility);
      if (!lockPending) retireAimLock();
      canvas.removeEventListener("pointerdown", aimPointer, true);
      canvas.removeEventListener("pointermove", aimPointer, true);
      canvas.removeEventListener("pointerup", aimPointer, true);
      canvas.removeEventListener("pointercancel", aimPointer, true);
      resetGroundView();
      restoreHead();
      hud.el.act.hidden = true;
      hud.setAct(ACT_DO);
      hud.setWeapon(null);
      hud.setMagazine(0, 0, 0, false);
      if (hud.setMode) hud.setMode(null, false, "detached", false);
      if (petButton?.onclick === petTap) { petButton.hidden = true; petButton.onclick = null; }
      controls.dispose();
      if (!keep) { crew = fx = input = null; const i = livePilots.indexOf(settle); if (i >= 0) livePilots.splice(i, 1); }
    };
    const suspend = () => { release(true); setActive(false); dispose(true); };
    const resume = () => {
      disposed = false;
      active = true;
      resetPad();
      if (coarse && petView && petButton) petButton.onclick = petTap;
      controls.resume(); carryCursor.resume();
      window.addEventListener("mousemove", aimMouseMove);
      window.addEventListener("pointerup", aimMouseUp);
      window.addEventListener("pointerdown", interruptRightGesture, true);
      window.addEventListener("pointermove", interruptRightGesture, true);
      window.addEventListener("pointerup", interruptRightGesture, true);
      window.addEventListener("pointercancel", interruptRightGesture, true);
      window.addEventListener("blur", unlockAim);
      document.addEventListener("pointerlockchange", aimLockChanged);
      document.addEventListener("pointerlockerror", aimLockFailed);
      document.addEventListener("visibilitychange", aimVisibility);
      canvas.addEventListener("pointerdown", aimPointer, true);
      canvas.addEventListener("pointermove", aimPointer, true);
      canvas.addEventListener("pointerup", aimPointer, true);
      canvas.addEventListener("pointercancel", aimPointer, true);
      window.addEventListener("keydown", aimKey, true);
      turnActive = turnToward;
    };
    // The first claim can precede the first frame. Give it the landing eye.
    const aspect = renderer.size.width / Math.max(1, renderer.size.height), portrait = clamp(1 - aspect, 0, 0.6);
    camera.fov = clamp(2 * Math.atan(Math.tan(MIN_HFOV / 2) / aspect), BASE_FOV, MAX_FOV);
    freeTarget.x = orbit.tx; freeTarget.y = orbit.ty; freeTarget.z = orbit.tz;
    orbit.target = freeTarget;
    camera.position.x = orbit.tx + Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist;
    camera.position.y = orbit.ty + Math.sin(orbit.pitch) * orbit.dist;
    camera.position.z = orbit.tz + Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * orbit.dist;
    camera.target.x = orbit.tx; camera.target.y = orbit.ty - portrait * 0.6; camera.target.z = orbit.tz;
    const refreshCombat = () => {
      if (!crew) return;
      requireCombat();
      if (!crew.combatEnabled) {
        const cave = player();
        if (cave) { crew.stopBurst(cave); crew.stopReload(cave, true); crew.releaseSwing(cave, true); }
        primaryButtonCave = null;
        releaseTriggerButton();
        aimLeftAccepted = aimLeftFocused = false; aimReleaseEvent = null;
        attackReleaseBlocked = true;
      }
      syncWeaponHud(); syncModeHud();
    };
    // Turn the view toward a world point (the live players tab: a player, or the door on the way to them). The view
    // eases round to face it at its usual pace and tips up or down to it; nothing moves, though in
    // first person and the aiming views the Ooga turns on the spot with the view, as it always does there. A point
    // seen from overhead turns the map until it lies ahead. Refused while something else holds the camera (a tour, a
    // menu) or the Ooga lies down; true when the view turns. Input during the turn takes over at once.
    const turnToward = (x, y, z) => {
      if (disposed || !active || externalControl || menuOpen) return false;
      const cave = player();
      if (syncLyingView(cave)) return false;
      resumePose();
      if (birdsEye()) {
        const p = cave.root.position, dx = x - p.x, dz = z - p.z;
        if (dx * dx + dz * dz < 1e-6) return false;
        const yaw = Math.atan2(-dx, -dz);
        overheadNorthUp = false;
        overheadTargetYaw = overheadYaw + Math.atan2(Math.sin(yaw - overheadYaw), Math.cos(yaw - overheadYaw));
        return true;
      }
      // First person turns about the eye, the shoulder view about the body it looks past, any other view about what
      // it looks at, so the point lands in the middle of the picture.
      const aiming = aimView(), shoulder = aiming && !closeWanted;
      // A view held on a clicked point lets go of it first, as a look does, or it would keep facing that point.
      if (aiming) releaseCursorAim();
      const orbitFollow = cave && follow && !aiming && !closeWanted;
      const from = closeWanted ? camera.position : shoulder || orbitFollow ? cave.root.position : camera.target;
      const dx = x - from.x, dz = z - from.z, horizontal = Math.hypot(dx, dz);
      if (horizontal < 1e-3) return false;
      let yaw = Math.atan2(-dx, -dz);
      if (shoulder) {
        const h = cave.traits.height, side = shoulderSide * h;
        if (Math.abs(side) < horizontal) yaw += Math.asin(side / horizontal);
        const forward = Math.sqrt(Math.max(0, horizontal * horizontal - side * side));
        const height = from.y - cave.baseY + cave.headOffset * 0.95 + cave.viewLift - y;
        // The shoulder boom lifts and changes length with pitch. Solve from that eye, as a cursor aim does.
        let low = TRAILING_PITCH[0], high = TRAILING_PITCH[1];
        for (let i = 0; i < 32; i++) {
          const pitch = (low + high) * 0.5, boom = shoulderBoomPitch(pitch), distance = shoulderDistance(cave, pitch) * h;
          const look = Math.atan2(height + shoulderLift(pitch) * h + Math.sin(boom) * distance, forward + Math.cos(boom) * distance);
          if (pitch < look) low = pitch; else high = pitch;
        }
        orbit.tPitch = (low + high) * 0.5;
      } else if (orbitFollow) {
        endCenteredCarry();
        // Release the carry handoff before solving: it restores the old pitch.
        stopCarryExit();
        // Centre the selected point on a ray passing above the whole head (including hats), rather than through
        // the follow anchor in the torso. Solve only on the click; ordinary camera damping owns the transition.
        // The eight world bounds corners also cover wide heads when looking uphill or downhill at close zoom.
        updateWorld(cave.root, cave.root.parent ? cave.root.parent.world : undefined);
        mat4.identity(headInverse);
        headBounds[0] = headBounds[1] = headBounds[2] = Infinity;
        headBounds[3] = headBounds[4] = headBounds[5] = -Infinity;
        includeHeadPart(cave.parts.head);
        const base = from.y - cave.baseY + follow.y + cave.viewLift;
        const top = Number.isFinite(headBounds[4]) ? headBounds[4] : from.y + (cave.visualHeight ?? cave.bodyHeight);
        const distance = orbit.tDist, sx = dx / horizontal, sz = dz / horizontal;
        const aspect = renderer.size.width / Math.max(1, renderer.size.height);
        const fov = clamp(2 * Math.atan(Math.tan(MIN_HFOV / 2) / aspect), BASE_FOV, MAX_FOV);
        const gap = 0.08 * Math.tan(fov * 0.5);
        let low = base, high = Math.max(base, top, y) + horizontal + distance + 1;
        for (let i = 0; i < 32; i++) {
          const anchor = (low + high) * 0.5, pitch = Math.atan2(anchor - y, horizontal);
          const cp = Math.cos(pitch), sp = Math.sin(pitch);
          let clear = true;
          for (let corner = 0; corner < 8; corner++) {
            const along = (headBounds[corner & 1 ? 3 : 0] - from.x) * sx
              + (headBounds[corner & 4 ? 5 : 2] - from.z) * sz;
            const height = headBounds[corner & 2 ? 4 : 1] - anchor;
            const depth = distance + along * cp - height * sp;
            if (depth <= camera.near || (along * sp + height * cp) / depth > -gap) { clear = false; break; }
          }
          if (clear) high = anchor; else low = anchor;
        }
        frameLiftWanted = high - base;
        orbit.tPitch = clamp(Math.atan2(high - y, horizontal), TRAILING_PITCH[0], TRAILING_PITCH[1]);
        headOrbit = exitAngleHold = false;
        trailingPitchChosen = true;
        zoomTilt = false; zoomPitchVelocity = 0;
      } else {
        orbit.tPitch = clamp(Math.atan2(from.y - y, horizontal), TRAILING_PITCH[0], TRAILING_PITCH[1]);
      }
      orbit.tYaw = orbit.yaw + Math.atan2(Math.sin(yaw - orbit.yaw), Math.cos(yaw - orbit.yaw));
      turning = aiming;
      return true;
    };
    turnActive = turnToward;
    // Read only when help opens, using this pilot's real capabilities and HUD.
    const controlsHelp = (touch, shortcuts = []) => {
      const H = BL.controlsHelp, rows = [], cave = player();
      if (cave?.pet && !touch) rows.push(H.row(BL.controls.shortcutKeys("pet"), !firstOnly && !ctx.combatOnly?.() && BL.petControl.rideable(cave.pet)
        ? "Ride / get off · Space jump or jet · X combat · Shift+P drive pet alone" : "Drive pet / return · Q/E turn · R/F look"));
      const add = (action, text, gesture) => rows.push(H.row(touch ? [] : BL.controls.shortcutKeys(action), text, touch ? gesture : ""));
      if (touch) {
        if (cave?.pet && petButton && !petButton.hidden) rows.push(H.row([], canRide() ? "Ride your pet, or get off" : "Drive your pet, or return", "Tap the paw"));
        rows.push(H.row([], "Walk", "Left stick"), H.row([], "Look around", BL.controls.stickLook ? "Push and hold" : "Drag"), H.row([], "Change camera distance", "Pinch"));
      } else {
        rows.push(H.movement("Walk"));
        rows.push(H.row(BL.controls.keysFor("yawLeft", "yawRight"), "Turn the view"));
        rows.push(H.row([], "Look around · change camera distance", "Drag / scroll"));
      }
      if (looking()) rows.push(H.row(touch ? [] : BL.controls.shortcutKeys("escape"), "Back to your Ooga (or just move)", touch ? "Left stick" : ""));
      if (cave) {
        rows.push(H.row(touch ? [] : ["shiftleft"], "Run", touch ? "Left stick, past its ring" : ""));
        rows.push(H.row(touch ? [] : [" "], hud.el.act.textContent.trim() || "Jump / use nearby object", touch ? "Action button" : ""));
        if (!firstOnly && !ctx.combatOnly?.() && (weaponViewReady(cave) || seatCombatReady(cave))) add("view", "Toggle view control", "View button");
        if (!touch && !firstOnly && armed()) rows.push(H.row([], "Zoom / aim", "Hold right mouse click"));
        if (!touch && armed() && shoulderView && !closeWanted) rows.push(H.row(["shiftright"], "Tap to swap shoulder · hold with A/D to peek"));
        if (!touch && birdsEye()) add("north", "Face north", "");
        if (crew.weaponsEnabled && !cave.grabbedBy && !crew.sleeping && (!cave.camp.seat || cave.camp.seat.allowWeapons) && !cave.bedTravel.mode && (cave.weapon.primaryOwned || cave.weapon.secondaryOwned)) {
          if (!touch && shortcuts.includes("weapon")) rows.push(H.row(BL.controls.shortcutKeys("weapon").filter(key => key === "1" ? cave.weapon.primaryOwned : cave.weapon.secondaryOwned), "Select owned weapon"));
          if (cave.weapon.primaryOwned && cave.weapon.secondaryOwned && (touch || shortcuts.includes("swapWeapon"))) add("swapWeapon", "Swap weapon", "Tap weapon icon");
          if (touch || shortcuts.includes("attack") || armed()) rows.push(H.row(touch || !shortcuts.includes("attack") ? [] : BL.controls.shortcutKeys("attack"), "Hit / shoot", touch ? "Hit! / Shoot!" : armed() ? "Left mouse click" : "Hold weapon icon"));
          if (cave.weapon.equipped) {
            add("reload", ctx.reloadAnywhere ? "Reload" : "Swap magazine", "Magazine button");
            if (!touch && armed()) add("bash", "Rifle bash", "");
          }
          if (!touch && armed()) rows.push(H.row(["tab"], "Release the mouse cursor"));
        }
      }
      if (!touch) add("resetView", "Reset camera", "View button");
      if (!touch) add("escape", "Release cursor · back", "Back button");
      if (cave && shortcuts.includes("jetpack") && (cave.jetpackOwned || cave.jet) && !document.getElementById("jetpack-hud").hidden) add("jetpack", "Wear / remove jetpack · hold jump to climb", "Jetpack button");
      return { title: "Controlling an Ooga", rows };
    };
    return { orbit, hooks, controls, controlsHelp, cursor: carryCursor, cameraHandoff: handoff, captureControl, capturePose, arrive, restorePose, focusAim, setMenuOpen, setExternalControl,
      // The first person's field of view at this canvas's shape (unaimed), for a view held from outside to match it.
      eyeFov: () => Math.min(MAX_FOV, Math.max(BASE_FOV, 2 * Math.atan(Math.tan(MIN_HFOV / 2) / (renderer.size.width / Math.max(1, renderer.size.height))))),
      get ownsCamera() { return !externalControl || externalCamera; },
      get poseHeld() { return !!restoredPose; }, get aiming() { return armed(); },
      get aimFocused() { return softAimFocused || document.pointerLockElement === canvas; },
      // Scenery follows the displayed blend, not the entry's local clock:
      // carry/shoulder exits and mid-transition reversals retain this value.
      get birdsEye() { return birdsEye(); }, get birdsEyeMix() { return camera.orthoMix || 0; }, get birdsEyeHeight() { return overheadHeight; }, get birdsEyeNorthUp() { return overheadNorthUp; },
      get birdsEyeCeiling() { return overheadCeiling; },
      get shoulderEntryMix() { return aimMix; },
      // The view being kept: "first-person", "shoulder", "birds-eye", "orbit", or "detached" with nobody driven.
      get view() { return viewMode(); },
      bind, setActive, setButtonsHeld, refreshCombat, viewState, adopt, readInput, update, syncHeadVisibility, setViewFrame, onSettle, judgeHead, turnToward, goPreset, look, turnLook, endLook, get looking() { return looking(); }, resetCamera, freeCursor, navigate, travelRefusal, travel, transformView, tiltView, framePoint, releaseFrame, enterClose, exitClose, possess, release, escape, action, modeAction, weaponAction, weaponMode, showAct, suspend, resume, dispose, get player() {
      return player();
    }, get assistedTarget() {
      if (birdsEye() && assistedTargetActive) return assistedTargetHit;
      return aimView() && (cursorAim || aimAtCursor) ? cursorPoint : null;
    }, get assistedTargetDistance() {
      return birdsEye() && assistedTargetActive ? assistedTargetDistance : Infinity;
    }, get moving() {
      // A press can arrive between frames, before readInput updates crew steer.
      const cave = player(), a = controls.read();
      return !!cave && !cave.grabbedBy && (Math.hypot(a.x, a.y) > 0.05 || cave.hop > 0 || cave.hopV > 0);
    }, get mode() {
      return viewMode();
    }, get closeMix() {
      return closeMix;
    }, get atShellEye() {
      const cave = player();
      if (!cave || !BL.crew.shellRig(cave)) return false;
      const eye = shellEye(cave), p = camera.position;
      return Math.hypot(p.x - eye[0], p.y - eye[1], p.z - eye[2]) <= camera.near;
    }, get closeWanted() {
      return closeWanted;
    }, get preserveExitAngle() {
      return headOrbit && !closeWanted && (exitAngleHold || closeMix > 0);
    }, get groundLift() {
      return groundLift;
    }, get groundView() {
      return groundView;
    }, get groundTarget() {
      return groundTarget;
    }, get viewPitch() {
      return viewPitch;
    } };
  };
  // A scene's camera limits applied along the line from the view's target to the eye, across the floor: the eye comes in
  // along that line, at the height the scene's own `clamp` gives it, to the last point that clamp leaves where it is,
  // rather than being projected onto whichever room's bounds the eye happens to be in, so walking from one room or
  // passage into another never throws the view across the gap between their bounds. The height limits (floor, ceiling)
  // stay projections, so a view pitched up from a distance keeps its distance and is not drawn in to the Ooga.
  // `target()` names the point the view follows (null keeps the scene's clamp as it was), and one the scene's clamp would
  // itself move keeps it too. Allocation-free: a scratch point and a march of `LINE_STEP` metres, then a bisection.
  const LINE_STEP = 0.2;
  const lineClamp = (clamp, target) => {
    const q = { x: 0, y: 0, z: 0 };
    const fits = (x, y, z) => { q.x = x; q.y = y; q.z = z; clamp(q); return Math.abs(q.x - x) + Math.abs(q.y - y) + Math.abs(q.z - z) < 1e-6; };
    return (p) => {
      const x = p.x, y = p.y, z = p.z;
      if (fits(x, y, z)) return false;
      q.x = x; q.y = y; q.z = z; clamp(q);
      const h = q.y, t = target();
      if (!t || !fits(t.x, h, t.z)) { clamp(p); return true; }
      p.y = h;
      if (fits(x, h, z)) return true;
      const tx = t.x, tz = t.z, dx = x - tx, dz = z - tz, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / LINE_STEP));
      let lo = 0, hi = 1;
      for (let i = 1; i <= n; i++) { const k = i / n; if (!fits(tx + dx * k, h, tz + dz * k)) { hi = k; break; } lo = k; }
      for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (fits(tx + dx * m, h, tz + dz * m)) lo = m; else hi = m; }
      p.x = tx + dx * lo; p.z = tz + dz * lo;
      return true;
    };
  };
  BL.pilot = { get carried() { return carried; }, create, lineClamp, WALK, YAW_RATE, PITCH_RATE, combatEntryView, BIRDS_EYE_FIXTURE,
    turnToward: (x, y, z) => turnActive ? turnActive(x, y, z) : false,
    // The director's last word before each draw: every live pilot judges the heads its camera shows (`settle`).
    settle: (camera) => { for (let i = 0; i < livePilots.length; i++) livePilots[i](camera); } };
})();
