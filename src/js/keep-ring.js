// The ring of light on the ground under some of Valhodl's own (scene-keep.js): the Skull Ogre's and Cold Storj's mage's
// blue, the keep's mages' and Frey's orange. Lines of light as a character's own ground circle is (character-aura.js
// `parts.sigil`, whose turn and beats these are), in a Norse pattern: a serpent round its edge with its tail in its jaws,
// the sixteen runes of the Viking age twice round, and a knot of one endless strand woven over and under itself.
// Stretched to an oval and in any colour, it lies under a ShipWars ship with a power-up (`createOval`, scene-keep.js `swRow`).
(() => {
  "use strict";
  const BL = window.BL, { createNode, addChild } = BL.scene, { geometry, pushVert, face } = BL.models, { quat, hexToRgb } = BL.math;
  const { sin, cos, abs, min, max, hypot, TAU, clamp, lerp, hash } = BL.keepSculpt, smooth = (t) => t * t * (3 - 2 * t), QA = quat.create(), QB = quat.create();
  // `r` m to the serpent's back as it is built, `up` m off the ground, drawn within `far` m of the view. The colours are its
  // bright lines, its own and its deep ones.
  const RING = { r: 2.7, up: 0.05, far: 110 }, COLORS = [["#8fdcff", "#56c6f9", "#2f9fe0"], ["#ffc27a", "#ff8a1e", "#dc5a08"]];
  // Any other colour's own three.
  const tonesOf = (hex) => { const c = hexToRgb(hex); return [c.map((v) => Math.round(v + (255 - v) * 0.5)), c, c.map((v) => Math.round(v * 0.72))]; };
  // Each rune's strokes in a box half as wide as it is tall, its foot at 0.
  const FUTHARK = [
    [[[0, 0], [0, 1]], [[0, 0.32], [0.5, 0.72]], [[0, 0.62], [0.5, 1]]], [[[0, 0], [0, 1], [0.48, 0.68], [0.48, 0]]], [[[0, 0], [0, 1]], [[0, 0.78], [0.42, 0.52], [0, 0.26]]],
    [[[0.25, 0], [0.25, 1]], [[0, 0.8], [0.5, 0.56]], [[0, 0.5], [0.5, 0.26]]], [[[0, 0], [0, 1], [0.44, 0.76], [0, 0.5], [0.48, 0]]], [[[0, 0], [0, 1]], [[0, 0.42], [0.46, 0.9]]],
    [[[0.25, 0], [0.25, 1]], [[0, 0.7], [0.5, 0.3]], [[0, 0.3], [0.5, 0.7]]], [[[0.25, 0], [0.25, 1]], [[0, 0.64], [0.5, 0.4]]], [[[0.25, 0], [0.25, 1]]],
    [[[0.25, 0], [0.25, 1]], [[0, 0.4], [0.5, 0.64]]], [[[0.04, 1], [0.04, 0.44], [0.46, 0.62], [0.46, 0]]], [[[0.25, 0], [0.25, 1]], [[0, 0.7], [0.25, 1], [0.5, 0.7]]],
    [[[0, 0], [0, 1], [0.42, 0.76], [0, 0.5], [0.42, 0.24], [0, 0]]], [[[0.25, 0], [0.25, 1]], [[0, 1], [0.25, 0.58], [0.5, 1]]], [[[0, 0], [0, 1], [0.44, 0.66]]], [[[0.25, 0], [0.25, 1]], [[0, 0], [0.25, 0.42], [0.5, 0]]]
  ];
  // `color`: one of `COLORS`, or a colour of its own ("#rrggbb").
  const mesh = BL.models.variants((color) => {
    const g = geometry(), veils = [geometry(), geometry(), geometry()], U = RING.r, [lit, main, deep] = typeof color === "string" ? tonesOf(color) : COLORS[color].map(hexToRgb);
    const at = (r, a) => [sin(a) * r, cos(a) * r];
    // A line `w` wide through `pts`, its corners mitred, facing up.
    const line = (pts, w, color) => {
      const n = pts.length, L = [], Q = [];
      for (let i = 0; i < n; i++) {
        const a = pts[max(0, i - 1)], b = pts[i], c = pts[min(n - 1, i + 1)], u = hypot(b[0] - a[0], b[1] - a[1]) || 1, v = hypot(c[0] - b[0], c[1] - b[1]) || 1;
        let x = 0, z = 0;
        if (i) { x += (b[0] - a[0]) / u; z += (b[1] - a[1]) / u; }
        if (i < n - 1) { x += (c[0] - b[0]) / v; z += (c[1] - b[1]) / v; }
        const l = hypot(x, z) || 1, e = (i && i < n - 1 ? min(2, 2 / l) : 1) * w / 2 / l;
        L.push(pushVert(g, (b[0] - z * e) * U, 0, (b[1] + x * e) * U)); Q.push(pushVert(g, (b[0] + z * e) * U, 0, (b[1] - x * e) * U));
      }
      for (let i = 0; i < n - 1; i++) face(g, [L[i], L[i + 1], Q[i + 1], Q[i]], color, { emissive: 1 });
    };
    const ring = (r, w, color) => { const pts = []; for (let i = 0; i <= 96; i++) pts.push(at(r, i / 96 * TAU)); line(pts, w, color); };
    const gem = (r, a, s, color) => { const p = [at(r + s, a), at(r, a + s * 0.7 / max(r, s)), at(r - s, a), at(r, a - s * 0.7 / max(r, s))].map(([x, z]) => pushVert(g, x * U, 0, z * U)); face(g, p, color, { emissive: 1 }); face(g, p.slice().reverse(), color, { emissive: 1 }); };
    // The serpent: its two edges and the scales between, thinning to the tail between its jaws.
    const BACK = 0.95, NECK = 0.2, TAIL = TAU + 0.07, thick = (a) => 0.046 * (0.12 + 0.88 * smooth(clamp((TAIL - a) / 1.9, 0, 1))) * (0.72 + 0.28 * smooth(clamp((a - NECK) / 0.5, 0, 1)));
    for (const s of [-1, 1]) { const pts = []; for (let i = 0; i <= 132; i++) { const a = lerp(NECK, TAIL, i / 132); pts.push(at(BACK + s * thick(a), a)); } line(pts, 0.016, main); }
    for (let a = NECK + 0.12; a < TAIL - 0.8; a += 0.0785) { const h = thick(a) * 0.62; line([at(BACK - h, a), at(BACK, a - 0.03), at(BACK + h, a)], 0.011, deep); }
    // Its head, by how far along its way and out from its back: brow and snout, the jaw below, a crest behind, an eye.
    const head = (pts, w, color) => line(pts.map(([along, out]) => at(BACK + out, NECK - along)), w, color);
    head([[0, 0.034], [0.05, 0.078], [0.12, 0.084], [0.17, 0.062], [0.25, 0.058], [0.3, 0.074], [0.335, 0.056], [0.325, 0.034], [0.24, 0.024], [0.14, 0.018], [0.115, 0]], 0.016, lit);
    head([[0, -0.034], [0.06, -0.06], [0.16, -0.062], [0.25, -0.052], [0.3, -0.03], [0.24, -0.028], [0.15, -0.02], [0.115, 0]], 0.016, lit);
    head([[0.05, 0.078], [-0.03, 0.118], [-0.13, 0.12], [-0.045, 0.086], [0.0, 0.055]], 0.013, lit);
    gem(BACK + 0.049, NECK - 0.115, 0.014, lit);
    for (const [r, w, c] of [[0.868, 0.016, main], [0.846, 0.007, deep], [0.664, 0.007, deep], [0.642, 0.016, main]]) ring(r, w, c);
    // The runes stand with their heads out, one after another as they are read.
    const tall = 0.118, mid = 0.755, n = FUTHARK.length * 2;
    for (let i = 0; i < n; i++) for (const s of FUTHARK[i % FUTHARK.length]) line(s.map(([x, y]) => at(mid + (y - 0.5) * tall, -(i / n * TAU + (x - 0.25) * tall / mid))), 0.0155, lit);
    for (let i = 0; i < n; i++) gem(mid, -(i + 0.5) / n * TAU, i % 16 === 15 ? 0.02 : 0.009, main);
    // The knot: eight loops in three times round. Where it meets itself the strand that is under is broken off.
    const TURNS = 3, LOOPS = 8, M = 432, strand = 0.026, way = [];
    for (let i = 0; i < M; i++) { const a = i / M * TURNS * TAU, b = a * LOOPS / TURNS; way.push([...at(0.41 + 0.185 * cos(b), a), sin(b)]); }
    const under = way.map((p, i) => way.some((q, j) => { const d = abs(i - j); return min(d, M - d) > 30 && q[2] > p[2] && hypot(p[0] - q[0], p[1] - q[1]) < strand * 1.75; }));
    for (const s of [-1, 1]) {
      let run = [];
      const from = under.indexOf(true);
      for (let j = 0; j <= M; j++) {
        const i = (from + j) % M, a = way[(i + M - 1) % M], b = way[(i + 1) % M], l = hypot(b[0] - a[0], b[1] - a[1]);
        if (!under[i]) run.push([way[i][0] - s * strand * (b[1] - a[1]) / l, way[i][1] + s * strand * (b[0] - a[0]) / l]);
        else { if (run.length > 1) line(run, 0.0145, main); run = []; }
      }
    }
    ring(0.15, 0.014, main); ring(0.125, 0.007, deep); for (let i = 0; i < 4; i++) gem(0.056, i / 4 * TAU, 0.036, lit);
    // Curtains of light standing on the serpent, in three beats.
    for (let i = 0; i < 28; i++) {
      const veil = veils[i % 3], a = (i + hash(i, 3, 7) * 0.7) / 28 * TAU, h = 0.7 + hash(i, 5, 1) * 0.75, w = 0.13 + hash(i, 9, 4) * 0.1, [x, z] = at(U * (0.97 + hash(i, 2, 8) * 0.05), a), tx = cos(a), tz = -sin(a);
      for (const [wide, high, tone] of [[1, 1, deep], [0.45, 0.72, lit]]) {
        const q = [[-0.5, 0], [0.5, 0], [0.12, high], [-0.12, high]].map(([u, y]) => pushVert(veil, x + tx * w * wide * u, h * y, z + tz * w * wide * u));
        face(veil, q, tone, { emissive: 1 }); face(veil, q.slice().reverse(), tone, { emissive: 1 });
      }
    }
    // Turning in an oval it reaches past what its longest axis tells the renderer's culling, so one in a ship's colour has
    // corners of nothing that far out.
    if (typeof color === "string") for (const m of [g, ...veils]) for (const [x, z] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) pushVert(m, x * U * 1.4, 0, z * U * 1.4);
    for (const m of [g, ...veils]) m.castShadow = false;
    BL.keepPack.kept(g);
    return { lines: g, veils };
  });
  const CALM = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  /** A ring `r` m to its serpent's back, blue or `orange`, under `root`, not under whoever it is for: it turns and tips by itself. */
  const create = (root, r = RING.r, orange = false) => {
    const M = mesh(orange ? 1 : 0), n = createNode({ geometry: M.lines, visible: false, sightHidden: true, quaternion: quat.create() });
    const veils = M.veils.map((geometry) => { const v = createNode({ geometry, smokeOpacity: 0.4, sightHidden: true }); addChild(n, v); return v; });
    addChild(root, n);
    return { n, veils, r, clock: 0, laid: 0, tipX: 0, tipZ: 0, rise: 0 };
  };
  /** One for a ship: an oval `wide` m by `long` m from its middle to its serpent's back, its lines (`M`, a `mesh`) going round
   *  it as it turns with her (`stepOval`). */
  const createOval = (root, wide, long, M) => {
    const at = createNode({ scale: { x: wide / RING.r, y: 1, z: long / RING.r } }), G = create(at);
    addChild(root, at); G.at = at;
    tint(G, M);
    return G;
  };
  /** The ring `G` in another colour's lines, `M` (`mesh`). */
  const tint = (G, M) => { G.n.geometry = M.lines; for (let i = 0; i < G.veils.length; i++) G.veils[i].geometry = M.veils[i]; };
  // The ground (`ground(x, z, feet)`) at (x, z) over the ring's own `y`; none where it is a drop or a wall.
  const over = (ground, x, y, z) => { const g = ground(x, z, y + 0.7) - y; return abs(g) < 1.2 ? g : 0; };
  /** `dt` s of the ring `G`, under one at (x, y, z), `off` m from the view: it goes while they are `up` off their feet and
   *  opens as they stand. Given the land's `ground` it tips to its slope; without, the ground is level. */
  const step = (G, dt, x, y, z, off, up = false, ground = null, far = RING.far) => {
    const A = BL.characterAura.SIGIL, n = G.n, calm = CALM.matches;
    G.clock += dt; G.laid = calm ? (up ? 0 : 1) : clamp(G.laid + (up ? -1 : 1) * dt / A.fold, 0, 1);
    n.visible = G.laid > 0.02 && off < far;
    if (!n.visible) return;
    if (ground) {
      const e = G.r * 0.8, x0 = over(ground, x - e, y, z), x1 = over(ground, x + e, y, z), z0 = over(ground, x, y, z - e), z1 = over(ground, x, y, z + e), ease = min(1, dt * 14);
      // Over a crest it lies on the crest, and in a dip on the dip's sides.
      G.tipX += ((x1 - x0) / (2 * e) - G.tipX) * ease; G.tipZ += ((z1 - z0) / (2 * e) - G.tipZ) * ease; G.rise += (max(0, (x0 + x1) / 2, (z0 + z1) / 2) - G.rise) * ease;
    }
    const size = G.r / RING.r;
    n.position.x = x; n.position.y = y + G.rise + RING.up; n.position.z = z;
    n.scale.x = n.scale.z = smooth(G.laid) * size; n.scale.y = size;
    quat.fromEuler(QA, -Math.atan(G.tipZ), 0, Math.atan(G.tipX)); quat.fromEuler(QB, 0, calm ? 0 : G.clock * A.turn % TAU, 0); quat.multiply(n.quaternion, QA, QB);
    for (let i = 0; i < G.veils.length; i++) {
      const w = calm ? 0.5 : 0.5 + 0.5 * sin(G.clock * A.rise + i * 2.1);
      G.veils[i].scale.y = (A.low + (1 - A.low) * w) * G.laid; G.veils[i].smokeOpacity = A.veil[0] + (A.veil[1] - A.veil[0]) * w;
    }
  };
  /** `dt` s of a ship's oval, about (x, y, z) and heading `yaw`; `on` while it is to be open, drawn within `far` m, its curtains `tall` times as high. */
  const stepOval = (G, dt, x, y, z, yaw, on, off, far, tall) => {
    const p = G.at.position;
    p.x = x; p.y = y; p.z = z; G.at.rotation.y = yaw; G.at.scale.y = tall;
    step(G, dt, 0, 0, 0, off, !on, null, far);
  };
  /** Put away at once, unfolded again from nothing. */
  const shut = (G) => { G.laid = 0; G.n.visible = false; };
  BL.keepRing = { FUTHARK, create, step, mesh, createOval, stepOval, tint, shut };
})();
