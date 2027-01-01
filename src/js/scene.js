(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { mat4 } = BL.math;
  // Nodes acquire many different shapes. Give the optional pose fields
  // general slots before writing the numeric defaults. Otherwise V8 boxes
  // the angles on each read in updateLocal, even on unposed scenery.
  const restPose = { poseYaw: 0, poseLean: 0, poseLeanY: 0, poseTip: 0 };
  const createNode = (options = {}) => ({
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    poseYaw: null,
    poseLean: null,
    poseLeanY: null,
    poseTip: null,
    scale: { x: 1, y: 1, z: 1 },
    geometry: null,
    glow: 1,
    highlight: 0,
    scorch: 0,
    ember: 0,
    visible: true,
    cameraHidden: false,
    parent: null,
    children: [],
    // World cull sphere, written once per frame by the renderer's collect pass.
    cullX: 0,
    cullY: 0,
    cullZ: 0,
    cullR: 0,
    // One WebGL traversal stamp and the inherited visibility and Matrix flags.
    renderMemo: -1,
    renderFlags: 0,
    // A clone or pool may supply its own matrix storage.
    world: options?.world ?? mat4.create(),
    local: options?.local ?? mat4.create(),
    ...restPose,
    ...options
  });
  const addChild = (parent, ...children) => {
    for (const child of children) {
      child.parent = parent;
      parent.children.push(child);
    }
    return parent;
  };
  const removeChild = (parent, child) => {
    const i = parent.children.indexOf(child);
    if (i >= 0) {
      parent.children.splice(i, 1);
      child.parent = null;
    }
  };
  const updateLocal = (node) => {
    // A node carrying a quaternion turns by it instead of its Euler rotation
    if (node.quaternion) mat4.fromTQS(node.local, node.position, node.quaternion, node.scale);
    else mat4.fromTRS(node.local, node.position, node.rotation, node.scale);
    // A rider follows the animated saddle while its collision and presence stay at ground level.
    const offset = node.poseOffset;
    if (offset) {
      node.local[12] += offset.x; node.local[13] += offset.y; node.local[14] += offset.z;
    }
    // A body pose turns both the part and its pivot in the parent's frame.
    // It must not change the authored gait or the character's facing direction.
    if (node.poseYaw) {
      const m = node.local, c = Math.cos(node.poseYaw), s = Math.sin(node.poseYaw);
      for (let i = 0; i < 16; i += 4) {
        const x = m[i], z = m[i + 2];
        m[i] = c * x + s * z; m[i + 2] = c * z - s * x;
      }
    }
    // A planted peek rolls upper-body parts around one shared hip height.
    // Each part remains a root child, so the same transform makes the torso,
    // head, arms and equipment move as one without disturbing either foot.
    if (node.poseLean) {
      const m = node.local, c = Math.cos(node.poseLean), s = Math.sin(node.poseLean), pivot = node.poseLeanY;
      for (let i = 0; i < 16; i += 4) {
        const x = m[i], y = m[i + 1] - (i === 12 ? pivot : 0);
        m[i] = c * x - s * y;
        m[i + 1] = s * x + c * y + (i === 12 ? pivot : 0);
      }
    }
    // A body tipped forward (+) or back (-) about the hips, the root's origin, in the parent's frame: the upper-body
    // parts turned together about its side axis, as `poseLean` rolls them about its front one.
    if (node.poseTip) {
      const m = node.local, c = Math.cos(node.poseTip), s = Math.sin(node.poseTip);
      for (let i = 0; i < 16; i += 4) {
        const y = m[i + 1], z = m[i + 2];
        m[i + 1] = c * y - s * z;
        m[i + 2] = s * y + c * z;
      }
    }
  };
  // Only the renderer sees cosmetic poses. Nested views (including a Canvas
  // reflection) share the outer pose. Restore even the cached world matrices
  // before aiming, picking or a later simulation step can read them.
  let drawing = false, posed = null;
  const withDrawPoses = render => (root, camera, opts, rigs) => {
    if (drawing) return render(root, camera, opts, rigs);
    drawing = true;
    try { return render(root, camera, opts, rigs); }
    finally {
      drawing = false;
      while (posed) {
        const pose = posed;
        posed = pose.next;
        pose.next = null;
        pose.active = false;
        pose.restore();
        updateWorld(pose.root, pose.root.parent?.world || null);
      }
    }
  };
  const updateWorld = (node, parentWorld) => {
    if (!node.visible) return;
    // A node may bring itself up to date first (a clanker's body taking its driver's pose: clanker-body.js).
    if (node.beforeWorld) node.beforeWorld(parentWorld);
    if (drawing && node.drawPose && !node.drawPose.active) {
      const pose = node.drawPose;
      pose.active = true;
      pose.next = posed;
      posed = pose;
      pose.apply();
    }
    updateLocal(node);
    if (parentWorld) mat4.multiply(node.world, parentWorld, node.local);
    else node.world.set(node.local);
    const children = node.children;
    for (let i = 0; i < children.length; i++) updateWorld(children[i], node.world);
  };
  const traverseVisible = (node, fn) => {
    if (!node.visible) return;
    fn(node);
    const children = node.children;
    for (let i = 0; i < children.length; i++) traverseVisible(children[i], fn);
  };
  const createCamera = ({ fov = 50, near = 0.2, far = 60, orthoMix = 0, orthoHeight = 0 } = {}) => ({
    fov: fov * Math.PI / 180,
    near,
    far,
    orthoMix,
    orthoHeight,
    position: { x: 0, y: 3, z: 8 },
    target: { x: 0, y: 1, z: 0 }
  });
  const cameraProjection = (out, camera, aspect, near = camera.near) => mat4.perspective(out, camera.fov, aspect, near, camera.far, camera.orthoMix || 0, camera.orthoHeight || 0);
  // Ancestor-inherited node attributes; both renderers walk the same graph, so the walks live here, not in each.
  const matrixModeOf = (node) => {
    let partial = 0;
    while (node) {
      // 5: drawn in its own palette inside the Matrix (the Agent)
      if (node.matrixNative) return 5;
      if (node.matrixLiving) return 2;
      if (node.matrixCloud) return 4;
      if (node.matrixEmissiveLiving || node.matrixSignLiving) partial = 3;
      node = node.parent;
    }
    return partial;
  };
  const hiddenFromCamera = (node) => {
    for (let n = node; n; n = n.parent) if (n.cameraHidden) return true;
    return false;
  };
  // Hides a node from the camera for as long as any owner asks, and shows it as it was once the last lets go, so
  // owners hiding one head (the pilot's first person, a doorway's walk into the eyes, a view's handoff) can let go in
  // any order without one putting back a flag another had changed.
  const hideFromCamera = (node, owner, on) => {
    let owners = node.cameraOwners;
    if (on) {
      if (!owners) owners = node.cameraOwners = new Set();
      if (owners.has(owner)) return;
      if (!owners.size) node.cameraHiddenBefore = node.cameraHidden;
      owners.add(owner);
      node.cameraHidden = true;
    } else if (owners && owners.delete(owner) && !owners.size) node.cameraHidden = node.cameraHiddenBefore;
  };
  const hiddenFromCutaway = (node) => {
    for (let n = node; n; n = n.parent) if (n.cutawayWholeHidden) return true;
    return false;
  };
  const boundsCache = new WeakMap();
  const boundsOf = (geometry) => {
    let b = boundsCache.get(geometry);
    if (b) return b;
    // Lists of several types come through here, so each corner is read once.
    const v = geometry.verts, length = v.length;
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < length; i += 3) {
      const x = v[i], y = v[i + 1], z = v[i + 2];
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
    let r2 = 0;
    for (let i = 0; i < length; i += 3) {
      const dx = v[i] - cx, dy = v[i + 1] - cy, dz = v[i + 2] - cz;
      r2 = Math.max(r2, dx * dx + dy * dy + dz * dz);
    }
    b = { center: [cx, cy, cz], radius: Math.sqrt(r2), min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
    boundsCache.set(geometry, b);
    return b;
  };
  // For a piece that carries the whole's own, finished `verts`: it takes the whole's measurement instead of its own.
  const shareBounds = (piece, whole) => { boundsCache.set(piece, boundsOf(whole)); return piece; };
  const tweens = [];
  const addTween = ({ delay = 0, dur, ease = (t) => t, update, done }) => {
    const tw = { delay, dur, ease, update, done, t: 0, alive: true };
    tweens.push(tw);
    return tw;
  };
  // Reverse iteration keeps splice indices valid.
  // Never call clearTweens from an update/done callback: it truncates this loop's array.
  const stepTweens = (dt) => {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      if (!tw.alive) {
        tweens.splice(i, 1);
        continue;
      }
      if (tw.delay > 0) {
        tw.delay -= dt;
        continue;
      }
      tw.t += dt / tw.dur;
      const k = Math.min(1, tw.t);
      tw.update(tw.ease(k));
      if (k >= 1) {
        tw.alive = false;
        tweens.splice(i, 1);
        if (tw.done) tw.done();
      }
    }
  };
  const tweenCount = () => tweens.length;
  const clearTweens = () => {
    for (const tw of tweens) tw.alive = false;
    tweens.length = 0;
  };
  BL.scene = { createNode, addChild, removeChild, updateLocal, updateWorld, withDrawPoses, traverseVisible, createCamera, cameraProjection, boundsOf, shareBounds, matrixModeOf, hiddenFromCamera, hideFromCamera, hiddenFromCutaway, addTween, stepTweens, tweenCount, clearTweens };
})();
