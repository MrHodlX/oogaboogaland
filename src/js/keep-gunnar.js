// Old Gunnar, Valhodl's shipwright (keep-layout.js `GUARDS`), behind the counter of his stall (keep-stall.js), from the
// owner's picture: a broad old shipbuilder with long copper hair, one thick braid down his back and small ones before, a
// great beard, grey-brown fur over his shoulders pinned with two silver brooches, a blue tunic with knotwork along its
// hem, cream sleeves and leather bracers, a wide belt hung with his tools, a torn blue cloak with a ship on its back, a
// crate of timber and scrolls over it, and his rolled plans in his right hand.
//
// He is sculpted here with keep-sculpt.js. His head starts from the human body Frey's does (keep-frey-data.js), made
// older, heavier and a man's (`manly`), and so does the fist round his plans; his open hand is cast from rounded bones
// (`cast`). The ship on his cloak, the knot on his red cloth and his brooches are cut from the picture
// (keep-gunnar-data.js, `lay`); his knotwork is plaited by rule (`plait`) and his plans drawn (`drawing`). Units are half
// his height, scaled to metres (`U`) as he is finished; each part is made about its own joint (`JOINTS`), his limbs
// hanging straight down. `mesh[level]` is his parts at three levels by distance; keep-sculpt.js, keep-spiked.js and
// keep-frey-data.js load before him.
//
// He never walks. `create(lite)` is him alive: he breathes, shifts his weight, blinks and looks about him; his cloak,
// skirt and belt cloth stir in one mesh whose points move by a few slow waves (`stir`), and his braids hang as chains
// (`Chain`). Whoever comes near he turns his head to and waves to once, and again only after they have gone (`GREET`).
// `lite`, for the canvas renderer, is the far figure standing still. Nothing here allocates after `create`.
(() => {
  "use strict";
  const BL = window.BL, { createNode, addChild } = BL.scene, { cachedSteps, scopedMap } = BL.models, { quat } = BL.math;
  const { sin, cos, exp, abs, min, max, hypot, floor, sqrt, atan2, PI, TAU, clamp, lerp, ramp, bell, wrap, pause, hash, noise, put, mold, sheet, rod, ball, shade, finish, pack } = BL.keepSculpt;
  const { frame } = BL.keepSpiked, DATA = BL.keepGunnarData, BODY = BL.keepFreyData;
  // Metres to one of his units; he stands two high.
  const U = 1.4, smooth = (t) => t * t * (3 - 2 * t);
  // His joints: hips over the ground and apart, the chest's foot over the hips, shoulders and neck over that, and the
  // lengths of an upper arm, a forearm to the wrist, a thigh and a shin.
  const J = { hip: 0.992, hipX: 0.115, waist: 0.07, shoulderX: 0.25, shoulderY: 0.455, neck: 0.555, neckZ: 0, upper: 0.325, fore: 0.27, thigh: 0.46, shin: 0.45, ankle: 0.1 };
  // Where he stands on the ground: how far out each foot is, how far forward, and how far its toes turn out.
  const STAND = [{ x: 0.345, z: 0.03, out: 0.5 }, { x: -0.335, z: 0.0, out: -0.62 }];

  // A curve through [x, y] points, held level past its ends.
  const curve = (pts) => {
    const n = pts.length, slope = (a, b) => (pts[b][1] - pts[a][1]) / (pts[b][0] - pts[a][0]), M = pts.map((p, i) => slope(max(0, i - 1), min(n - 1, i + 1)));
    return (x) => {
      if (x <= pts[0][0]) return pts[0][1];
      if (x >= pts[n - 1][0]) return pts[n - 1][1];
      let i = 0; while (x > pts[i + 1][0]) i++;
      const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
      return pts[i][1] * (2 * t3 - 3 * t2 + 1) + M[i] * h * (t3 - 2 * t2 + t) + pts[i + 1][1] * (3 * t2 - 2 * t3) + M[i + 1] * h * (t3 - t2);
    };
  };
  const pow = (c, k) => Math.sign(c) * abs(c) ** k;

  // ---------- what is baked of him (keep-gunnar-data.js) ----------
  const bytes = (s) => { const t = atob(s), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out.buffer; };
  const pictures = scopedMap(), picture = (name) => pictures.get(name) || pictures.set(name, (() => {
    const { w, h, d } = DATA.pic[name], light = new Float32Array(w * h);
    for (let i = 0; i < light.length; i++) { const c = d.charCodeAt(i); light[i] = (c > 96 ? c - 71 : c > 64 ? c - 65 : c > 47 ? c + 4 : c === 43 ? 62 : 63) / 63; }
    return { w, h, light };
  })()).get(name);
  /** How light the picture `P` is at (s, t), 0 to 1 across and down; 0 past its edges. */
  const lay = (P, s, t) => {
    if (s < 0 || s > 1 || t < 0 || t > 1) return 0;
    const x = clamp(s * P.w - 0.5, 0, P.w - 1.001), y = clamp(t * P.h - 0.5, 0, P.h - 1.001), i = floor(x), j = floor(y), u = x - i, v = y - j, o = j * P.w + i, L = P.light;
    return lerp(lerp(L[o], L[o + 1], u), lerp(L[o + P.w], L[o + P.w + 1], u), v);
  };

  // ---------- his paints: (x, y, z, how far from the sheet's edge, into, and where on the sheet) ----------
  const tint = (out, r, g, b, k) => { out[0] = lerp(out[0], r, k); out[1] = lerp(out[1], g, k); out[2] = lerp(out[2], b, k); };
  const dull = (out, k) => { out[0] *= k; out[1] *= k; out[2] *= k; };
  const SKIN = (x, y, z, e, out) => { const n = noise(x * 24, y * 24, z * 24), f = noise(x * 140, y * 140, z * 140); put(out, 202, 154, 124, 0.82 + 0.14 * n + 0.1 * f); tint(out, 172, 104, 80, 0.26 * n); };
  const SILVER = (x, y, z, e, out) => { const n = noise(x * 60, y * 60, z * 60), f = noise(x * 170, y * 170, z * 170); put(out, 168, 160, 150, 0.45 + 0.4 * n + 0.35 * f); tint(out, 58, 46, 38, 0.6 * ramp(0.6, 0.85, noise(x * 40 + 4, y * 40, z * 40))); };
  const STEEL = (x, y, z, e, out) => { const n = noise(x * 34, y * 34, z * 34), f = noise(x * 130, y * 130, z * 130); put(out, 122, 116, 110, 0.42 + 0.45 * n + 0.4 * f); tint(out, 96, 58, 34, 0.5 * ramp(0.58, 0.82, noise(x * 23 + 4, y * 23, z * 23))); };
  const BRASS = (x, y, z, e, out) => { const n = noise(x * 50, y * 50, z * 50), f = noise(x * 130, y * 130, z * 130); put(out, 168, 122, 62, 0.45 + 0.45 * n + 0.38 * f); tint(out, 62, 40, 24, 0.6 * ramp(0.55, 0.8, noise(x * 27 + 4, y * 27, z * 27))); };
  // Leather of a colour: worn pale along an edge, scuffed, dark in its creases.
  const hide = (r, g, b) => (x, y, z, e, out) => {
    const n = noise(x * 34, y * 34, z * 34), f = noise(x * 130, y * 80, z * 130), scuff = ramp(0.66, 0.86, noise(x * 70, y * 30, z * 70 + 5));
    put(out, r, g, b, 0.52 + 0.45 * n + 0.32 * f); tint(out, r * 1.6 + 20, g * 1.6 + 16, b * 1.6 + 12, 0.35 * scuff); tint(out, r * 0.35, g * 0.3, b * 0.3, 0.6 * ramp(0.0035, 0.0005, e));
  };
  const TAN = hide(116, 74, 48), BROWN = hide(82, 57, 43), DARKHIDE = hide(66, 45, 34), BOOT = hide(82, 60, 49), ASH = hide(74, 66, 62);
  // A strap, by where across it (`u`) and along it (`v`): stitched, dark at its edges.
  const STRAPPED = (x, y, z, e, out, u, v) => { TAN(x, y, z, 1, out); const c = abs(u - 0.5); dull(out, 0.9); tint(out, 40, 22, 14, 0.7 * ramp(0.42, 0.5, c)); tint(out, 214, 160, 104, 0.5 * bell(c - 0.36, 0.03) * ramp(0.2, 0.6, abs(((v * 26) % 1) - 0.5) * 2)); };
  // Wood, its grain along y; `long` sets how drawn out the grain is.
  const wood = (r, g, b, seed = 0) => (x, y, z, e, out, u = 0, v = 0) => {
    const n = noise(x * 90 + seed, y * 5, z * 90), f = noise(x * 210 + seed, y * 14, z * 210), broad = noise(x * 14 + seed, y * 4, z * 14 + 3);
    put(out, r, g, b, 0.5 + 0.34 * n + 0.26 * f + 0.3 * broad); tint(out, r * 0.3, g * 0.26, b * 0.24, 0.75 * ramp(0.7, 0.78, n)); tint(out, r * 1.35 + 14, g * 1.35 + 12, b * 1.35 + 10, 0.4 * ramp(0.62, 0.8, f));
  };
  const OAK = wood(122, 84, 58), PALE = wood(148, 100, 66, 7), GREY = wood(104, 82, 70, 3), HAFT = wood(120, 80, 52, 11);
  // Wool dyed blue, thick and weathered; `lit` how far it stands out in a fold (0 to 1).
  const wool = (out, x, y, z, lit = 0.6, worn = 1) => {
    const n = noise(x * 12, y * 7, z * 12), f = noise(x * 120, y * 90, z * 120); put(out, 53, 66, 80, (0.4 + 0.5 * lit) * (0.8 + 0.3 * n + 0.22 * f));
    tint(out, 150, 96, 60, worn * 0.6 * ramp(0.79, 0.9, noise(x * 40, y * 21, z * 40 + 9) * 0.75 + 0.25 * f)); tint(out, 14, 20, 30, 0.5 * ramp(0.68, 0.85, noise(x * 30 + 5, y * 12, z * 30)));
  };
  const CREAM = [186, 160, 134], LINEN = (x, y, z, e, out) => { const n = noise(x * 14, y * 14, z * 14), f = noise(x * 150, y * 150, z * 150); put(out, 200, 176, 152, 0.72 + 0.24 * n + 0.14 * f); tint(out, 134, 104, 78, 0.35 * ramp(0.5, 0.85, noise(x * 26 + 7, y * 26, z * 26))); };
  const FUR = [100, 83, 70], FURRY = (x, y, z, e, out) => put(out, 62, 44, 34, 0.5 + 0.6 * noise(x * 40, y * 40, z * 40));
  const PAPER = (x, y, z, e, out) => { const n = noise(x * 18, y * 18, z * 18), f = noise(x * 90, y * 90, z * 90); put(out, 208, 174, 138, 0.8 + 0.2 * n + 0.08 * f); tint(out, 148, 104, 66, 0.45 * ramp(0.6, 0.85, f * 0.5 + n * 0.5) + 0.5 * ramp(0.008, 0.001, e)); tint(out, 90, 58, 38, 0.5 * ramp(0.88, 0.94, noise(x * 110, y * 110, z * 110))); };
  const HEMP = (x, y, z, e, out) => put(out, 156, 120, 88, 0.62 + 0.5 * noise(x * 160, y * 160, z * 160));
  const TROUSER = (x, y, z, e, out) => put(out, 58, 46, 42, 0.6 + 0.45 * noise(x * 20, y * 20, z * 20) + 0.25 * noise(x * 120, y * 120, z * 120));
  // Hair, by where on a lock (`u` round it, `t` along it): brown in its hollows, copper, bright along a strand.
  const strands = (seed, dim = 1) => (x, y, z, e, out, u, t) => { const n = noise(cos(u * TAU) * 3.2, t * 2.5, seed + sin(u * TAU) * 3.2), f = noise(u * 34, t * 4, seed + 7); put(out, 146, 90, 54, dim * (0.2 + 0.62 * n + 0.56 * f)); tint(out, 214, 156, 106, 0.55 * ramp(0.56, 0.86, n * 0.45 + f * 0.55)); };
  // A band of knotwork, `s` along it in its own heights and `t` across, 0 to 1: how much of it is thread. Four threads,
  // each under and over the next, between two lines.
  const plait = (s, t) => {
    let on = max(ramp(0.05, 0.025, abs(t - 0.035)), ramp(0.05, 0.025, abs(t - 0.965)));
    for (let k = 0; k < 4; k++) {
      const w = PI * (s * 1.15 + k * 0.5), mid = 0.5 + 0.34 * sin(w), slope = 0.34 * PI * 1.15 * cos(w), d = abs(t - mid) / sqrt(1 + slope * slope);
      // Where it goes under another it stops short.
      const under = ramp(0.0, 0.5, sin(w * 2 + k * PI)) * ramp(0.12, 0.05, abs(((s * 2.3 + k) % 1 + 1) % 1 - 0.5)) * 0.8;
      on = max(on, ramp(0.056, 0.032, d) * (1 - under));
    }
    return on;
  };

  // The ship on his plans, drawn in thin ink at `s` across the sheet and `t` down it: her planks from sheer to keel, her
  // ribs, her mast, sail and stays, a carved head at either end, and his measures under her.
  const drawing = (s, t) => {
    const x = (s - 0.5) / 0.4, r = abs(x), sheer = 0.6 - 0.27 * r ** 2.6, keel = 0.79 - 0.4 * r ** 4, pen = (d, w = 0.006) => ramp(w * 1.7, w * 0.5, abs(d)); let on = 0;
    if (r < 1) {
      const deep = (t - sheer) / (keel - sheer), slope = sqrt(1 + (2.6 * 0.27 / 0.4 * r ** 1.6) ** 2);
      if (deep > -0.1 && deep < 1.1) { for (let k = 0; k <= 5; k++) on = max(on, (k % 5 ? 0.7 : 1) * pen((deep - k / 5) * (keel - sheer) / slope, k % 5 ? 0.0045 : 0.008)); if (deep > 0 && deep < 1) { const rib = (x * 9 + 0.6 * deep * x) % 1; on = max(on, 0.55 * pen((abs(rib) - 0.5) * 0.044, 0.004), 0.3 * ramp(0.55, 1, deep)); } }
      if (r < 0.62) on = max(on, 0.9 * pen(hypot(((abs(x) * 7) % 1 - 0.5) * 0.057, t - sheer - 0.014) - 0.016, 0.004));
    }
    // Her stem and stern curl in on themselves.
    { const px = r * 0.4 - 0.388, py = t - 0.283, d = hypot(px, py), a = atan2(py, px); on = max(on, ramp(0.07, 0.06, d) * pen(d - 0.033 - 0.012 * a, 0.007)); }
    if (t > 0.06 && t < sheer) on = max(on, pen(s - 0.5, 0.007));
    const half = 0.23 + 0.035 * (t - 0.14) / 0.34, foot = 0.47 + 0.03 * cos(x * 2.6);
    if (abs(s - 0.5) < 0.29) on = max(on, pen(t - 0.135, 0.008)); if (t > 0.14 && t < foot) { on = max(on, pen(abs(s - 0.5) - half, 0.006)); if (abs(s - 0.5) < half) on = max(on, 0.5 * pen(((abs(s - 0.5) / half * 4) % 1 - 0.5) * half / 4, 0.0045)); }
    if (abs(s - 0.5) < half + 0.006) on = max(on, pen(t - foot, 0.006)); if (t > 0.07 && t < sheer) on = max(on, 0.6 * pen(abs(s - 0.5) - (t - 0.07) * 0.86, 0.004));
    if (abs(s - 0.5) < 0.4) { on = max(on, 0.8 * pen(t - 0.87, 0.005)); if (abs(t - 0.87) < 0.018) on = max(on, 0.8 * pen(((s * 12.5) % 1 - 0.5) * 0.08, 0.005)); }
    return on;
  };

  // ---------- his shapes: `a` round from his front, `y` up ----------
  const TW = curve([[1.05, 0.176], [1.15, 0.17], [1.24, 0.17], [1.32, 0.186], [1.42, 0.214], [1.5, 0.215], [1.56, 0.168], [1.61, 0.098], [1.66, 0.09]]);
  const TF = curve([[1.05, 0.152], [1.15, 0.146], [1.24, 0.147], [1.34, 0.155], [1.44, 0.152], [1.52, 0.128], [1.58, 0.092], [1.64, 0.074]]);
  const TB = curve([[1.05, 0.14], [1.2, 0.13], [1.34, 0.138], [1.46, 0.148], [1.55, 0.13], [1.61, 0.1], [1.66, 0.09]]);
  const torso = (a, y, grow = 0) => { const c = cos(a), s = sin(a); return [pow(s, 0.88) * (TW(y) + grow), y, pow(c, 0.9) * ((c > 0 ? TF(y) : TB(y)) + grow)]; };
  // The skirt of his tunic, `v` 0 at his belt to 1 at half a unit below it.
  const FOLD = (a) => 0.6 * sin(a * 8 + 0.6 * sin(a * 3)) + 0.4 * sin(a * 17 + 1.3);
  const skirt = (a, v, grow = 0) => {
    // It lies over his knees, which stand out under it.
    const c = cos(a), s = sin(a), w = abs(wrap(a)), g = grow + 0.021 * v ** 1.2 * FOLD(a) * (1 - 0.6 * bell(w - 0.8, 0.45)) + 0.05 * v ** 2 * bell(w - 0.85, 0.48);
    return [pow(s, 0.92) * (lerp(0.182, 0.392, v ** 0.8) + g), 1.165 - 0.62 * v, pow(c, 0.92) * ((c > 0 ? lerp(0.15, 0.268, v ** 0.85) : lerp(0.142, 0.23, v)) + g)];
  };
  // Where on the skirt height `y` is.
  const below = (y) => clamp((1.165 - y) / 0.62, 0, 1.2);
  // The fur over his shoulders: from his neck (`t` 0) to its edge (1), open down his front.
  const OPEN = 0.62, SIDEX = curve([[0, 0.1], [0.3, 0.2], [0.55, 0.288], [0.78, 0.342], [1, 0.362]]), SIDEY = curve([[0, 1.678], [0.3, 1.692], [0.55, 1.632], [0.78, 1.525], [1, 1.41]]);
  const FOREZ = curve([[0, 0.075], [0.4, 0.13], [0.75, 0.165], [1, 0.178]]), FOREY = curve([[0, 1.64], [0.4, 1.605], [0.75, 1.52], [1, 1.45]]), BACKZ = curve([[0, 0.1], [0.4, 0.162], [0.75, 0.188], [1, 0.198]]), BACKY = curve([[0, 1.68], [0.4, 1.63], [0.75, 1.53], [1, 1.43]]);
  const mantle = (a, t) => {
    const s = sin(a), c = cos(a), side = s * s, ends = c > 0;
    return [s * SIDEX(t), lerp((ends ? FOREY : BACKY)(t), SIDEY(t), side ** 0.8) + 0.008 * sin(a * 7) * t, -0.01 + pow(c, 0.95) * (ends ? FOREZ : BACKZ)(t)];
  };
  // His cloak: from under the fur, round behind him, to a hem that falls lowest right of its middle.
  const HEM = curve([[0, 0.44], [0.08, 0.455], [0.16, 0.43], [0.28, 0.385], [0.45, 0.34], [0.62, 0.3], [0.7, 0.305], [0.82, 0.365], [0.92, 0.43], [1, 0.49]]), TOP = 1.53, REACH = 1.66;
  const flat = (u) => ramp(0.12, 0.24, abs(u - 0.47)), PLEAT = (u) => 0.62 * sin(u * 43 + 1.5 * sin(u * 9)) + 0.38 * sin(u * 71 + 2);
  const cloak = (u, v, grow = 0) => {
    const a = lerp(REACH, TAU - REACH, u), g = grow + v ** 0.8 * (0.03 * flat(u) + 0.004) * PLEAT(u) - 0.02 * v * bell(u - 0.655, 0.018);
    return [sin(a) * (lerp(0.235, 0.485, v ** 0.9) + g), lerp(TOP, HEM(u), v), -0.022 + cos(a) * (lerp(0.168, 0.305, v ** 0.85) + g)];
  };
  // Its threads lie closer over the ship: [how many of them, how far across].
  const COLS = [[0, 0], [0.22, 0.3], [0.78, 0.63], [1, 1]], column = (r) => { let i = 0; while (i < COLS.length - 2 && r > COLS[i + 1][0]) i++; return lerp(COLS[i][1], COLS[i + 1][1], (r - COLS[i][0]) / (COLS[i + 1][0] - COLS[i][0])); };

  // His head, from the one Frey's is: a point of hers made his. Heavier in the brow, nose and jaw, thick in the neck,
  // lined, his eyes narrowed.
  const HEADED = 1.045, manly = (p) => {
    let [x, y, z] = p; const s = abs(x), front = ramp(0.02, 0.07, z), neck = ramp(1.725, 1.68, y) * ramp(0.09, 0.05, z);
    let dx = 1 + 0.1 * ramp(1.8, 1.745, y) * ramp(1.67, 1.7, y) + 0.2 * neck, dy = 0, dz = 0;
    // Gaunt: narrow over the brow, his cheeks fallen in.
    dx -= 0.045 * front * ramp(1.8, 1.84, y); dx -= 0.075 * front * bell(y - 1.79, 0.022) * ramp(0.04, 0.06, s);
    dx += front * (0.38 * bell(s, 0.027) * bell(y - 1.804, 0.014) + 0.3 * bell(s, 0.02) * bell(y - 1.835, 0.024));
    dz += front * (0.0085 * bell(s, 0.012) * bell(y - 1.839, 0.015) + 0.005 * bell(s, 0.016) * bell(y - 1.804, 0.015)); dy -= front * 0.004 * bell(s, 0.018) * bell(y - 1.8, 0.012);
    // Brow, down and out over the eyes, and knit; a hollow under each cheekbone, bags under his eyes.
    dz += front * (0.0095 * bell(s - 0.032, 0.026) * bell(y - 1.862, 0.0095) + 0.005 * bell(s - 0.064, 0.014) * bell(y - 1.822, 0.014) - 0.01 * bell(s - 0.058, 0.018) * bell(y - 1.785, 0.02) + 0.0022 * bell(s - 0.036, 0.018) * bell(y - 1.8235, 0.0045) - 0.0025 * bell(s - 0.034, 0.02) * bell(y - 1.8165, 0.003));
    dy += front * (-0.0095 * bell(s - 0.032, 0.027) * bell(y - 1.8585, 0.011) + 0.0024 * bell(s - 0.039, 0.016) * bell(y - 1.831, 0.006));
    dz -= front * (0.0035 * bell(s - 0.0075, 0.0022) * bell(y - 1.866, 0.012) + 0.0035 * bell(s - lerp(0.05, 0.024, ramp(1.765, 1.81, y)), 0.0045) * ramp(1.755, 1.775, y) * ramp(1.818, 1.806, y));
    // Lines across his forehead.
    dz += front * 0.0009 * sin((y - 0.004 * cos(s * 40)) * 545) * ramp(1.873, 1.88, y) * ramp(1.91, 1.9, y) * ramp(0.062, 0.04, s);
    if (neck) z = lerp(z, -0.035 + (z + 0.035) * 1.16, neck);
    p[0] = x * dx * HEADED; p[1] = 1.72 + (y + dy - 1.72) * HEADED; p[2] = (z + dz) * HEADED;
  };
  const EYES = BODY.eyes.map((e) => [e[0] * HEADED, 1.72 + (e[1] - 1.7205) * HEADED, (e[2] - 0.0005) * HEADED]), EYE = BODY.eyeR * HEADED;
  // His hair lies on an egg about `CROWN`; `line` is how far down from its top it starts, by how far round from his brow.
  const CROWN = [0, 1.852, 0.002], line = curve([[0, 0.86], [0.3, 0.92], [0.55, 1.0], [0.8, 1.22], [1.05, 1.42], [1.3, 1.52], [1.6, 1.56], [1.85, 1.78], [2.2, 2.2], [2.6, 2.45], [PI, 2.5]]);
  const egg = (x, y, z) => 1 / hypot(x / 0.111, y / (y > 0 ? 0.15 : 0.152), z / (z > 0 ? 0.127 : 0.142));

  // ---------- the figure ----------
  // The fist and the plans are about the middle of what it holds; the open hand about its wrist, fingers down, thumb
  // forward; a braid's length hangs from there.
  const HELD = [0, 1, 0], JOINTS = { pelvis: [0, 0.985, 0], chest: [0, 1.055, 0], pack: [0, 1.055, 0], head: [0, 1.61, 0], eye: HELD, lid: HELD, thigh: [0, 1.01, 0], shin: [0, 0.55, 0], foot: [0, 0.1, 0],
    upperArm: [0, 1.51, 0], forearm: [0, 1.185, 0], fist: HELD, palm: HELD, plans: HELD, cloth: [0, 0, 0] };
  // The great braid's lengths, `L` each, from `r[i]` thick to `r[i + 1]`; those before his ears.
  const TAIL = { n: 3, L: 0.066, r: [0.04, 0.038, 0.034, 0.026] }, LOCK = { n: 3, L: 0.08, r: [0.0125, 0.0125, 0.0115, 0.009] };
  for (let i = 0; i < TAIL.n; i++) JOINTS["tail" + i] = HELD;
  for (let i = 0; i < LOCK.n; i++) JOINTS["lock" + i] = HELD;
  const LEVELS = [{ grid: 1, tufts: 1, few: 7 }, { grid: 0.45, tufts: 0.3, few: 5 }, { grid: 0.16, tufts: 0.05, few: 3 }];
  // How each point of his cloth stirs, four numbers a point (`stir`): kept with the mold it is in.
  const buildSteps = (level) => function* (slice = null) {
    const { grid, tufts, few } = LEVELS[level], q = (n, least = 3) => max(least, Math.round(n * grid)), near = level === 0, fine = level < 2;
    const trunk = {}, crown = {}, leg = {}, arm = {}, hand = {}, held = {}, hair = {};
    const plate = (set, name) => (set[name] || (set[name] = {})).plate || (set[name].plate = mold()), soft = (set, name) => (set[name] || (set[name] = {})).soft || (set[name].soft = mold());
    const points = (M) => M.verts.length / 3;
    // A piece made upright about (0, 0, 0), turned (rz, then rx, then ry) and set at (x, y, z) in the mold `M`.
    const join = (M, sub, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const o = points(M), cx = cos(rx), sx = sin(rx), cy = cos(ry), sy = sin(ry), cz = cos(rz), sz = sin(rz);
      const turn = (from, to, i, tx, ty, tz) => {
        const a = from[i] * cz - from[i + 1] * sz, b = from[i] * sz + from[i + 1] * cz, c = from[i + 2], d = b * cx - c * sx, e = b * sx + c * cx;
        to.push(a * cy + e * sy + tx, d + ty, -a * sy + e * cy + tz);
      };
      for (let i = 0; i < sub.verts.length; i += 3) { turn(sub.verts, M.verts, i, x, y, z); turn(sub.norms, M.norms, i, 0, 0, 0); M.pigment.push(sub.pigment[i], sub.pigment[i + 1], sub.pigment[i + 2]); M.heat.push(sub.heat[i / 3]); }
      for (const f of sub.faces) M.faces.push({ i: f.i.map((k) => k + o), color: f.color, emissive: f.emissive });
    };
    // What is baked of a body into a mold: `at` moves a point, `paint(x, y, z, nx, ny, nz, out)`.
    const meshOf = (name, at) => {
      const D = BODY.mesh[name], v = new Int16Array(bytes(D.v)), V = new Float64Array(v.length), N = new Float64Array(v.length), F = [], P = [0, 0, 0];
      for (let i = 0; i < v.length; i += 3) { P[0] = v[i] / 15000; P[1] = v[i + 1] / 15000; P[2] = v[i + 2] / 15000; at(P); V[i] = P[0]; V[i + 1] = P[1]; V[i + 2] = P[2]; }
      for (const [s, k] of [[D.q, 4], [D.t, 3]]) if (s) { const I = new Uint16Array(bytes(s)); for (let i = 0; i < I.length; i += k) F.push(Array.from(I.subarray(i, i + k))); }
      for (const f of F) {
        const a = f[0] * 3, b = f[1] * 3, c = f[2] * 3, d = f[f.length - 1] * 3, ux = V[c] - V[a], uy = V[c + 1] - V[a + 1], uz = V[c + 2] - V[a + 2], two = f.length === 4, vx = two ? V[d] - V[b] : V[c] - V[b], vy = two ? V[d + 1] - V[b + 1] : V[c + 1] - V[b + 1], vz = two ? V[d + 2] - V[b + 2] : V[c + 2] - V[b + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const i of f) { N[i * 3] += nx; N[i * 3 + 1] += ny; N[i * 3 + 2] += nz; }
      }
      for (let i = 0; i < N.length; i += 3) { const l = hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
      return { V, N, F };
    };
    const pour = (M, { V, N, F }, paint) => {
      const o = points(M), RGB = [0, 0, 0, 0], G = M.pigment;
      for (let i = 0; i < V.length; i += 3) { paint(V[i], V[i + 1], V[i + 2], N[i], N[i + 1], N[i + 2], RGB); M.verts.push(V[i], V[i + 1], V[i + 2]); M.norms.push(N[i], N[i + 1], N[i + 2]); G.push(RGB[0], RGB[1], RGB[2]); M.heat.push(0); }
      for (const f of F) { const i = f.map((k) => k + o); M.faces.push({ i, color: [G[i[0] * 3], G[i[0] * 3 + 1], G[i[0] * 3 + 2]], emissive: 0 }); }
    };
    const hoop = (M, x, y, z, rx, rz, h, t, tilt, turn, paint, nu = 36) => sheet(M, q(nu, 6), fine ? 4 : 3, (u, v) => { const a = u * TAU, p = t * sin(PI * v) ** 0.5; return [x + sin(a) * (rx + p), y + tilt * cos(a - turn) + (0.5 - v) * h, z + cos(a) * (rz + p)]; }, { paint, closed: true, from: [x, y, z] });
    // A block with rounded edges, the more square the smaller `k`.
    const block = (M, x, y, z, rx, ry, rz, n, k, paint, puff = null) => sheet(M, q(n, 8), q(n * 0.8, 6), (u, v) => {
      const a = u * TAU, b = v * PI, s = sin(b) ** k, X = pow(sin(a), k) * s, Y = pow(cos(b), k), Z = pow(cos(a), k) * s; return [x + X * rx, y + Y * ry, z + Z * (rz + (puff ? puff(X, Y, Z) : 0))];
    }, { paint, closed: true, from: [x, y, z] });
    // A rod as keep-sculpt.js's, for one that turns about as it goes: `side` is any way it never runs along; `flat` over 1 lies it wide across that.
    const tress = (M, pts, side, r, seg, rings, paint, flat = 1) => {
      const n = pts.length - 1, at = (t, k) => { const g = clamp(t, 0, 1) * n, i = min(n - 1, floor(g)), w = g - i, a = pts[max(0, i - 1)][k], b = pts[i][k], c = pts[i + 1][k], d = pts[min(n, i + 2)][k]; return 0.5 * (2 * b + (c - a) * w + (2 * a - 5 * b + 4 * c - d) * w * w + (3 * b - a - 3 * c + d) * w * w * w); };
      sheet(M, seg, rings, (u, v) => {
        const e = 0.004; let dx = at(v + e, 0) - at(v - e, 0), dy = at(v + e, 1) - at(v - e, 1), dz = at(v + e, 2) - at(v - e, 2), l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        let x = dy * side[2] - dz * side[1], y = dz * side[0] - dx * side[2], z = dx * side[1] - dy * side[0]; l = hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
        const R = r(v) * (v === 0 || v === 1 ? 0.02 : 1), c = cos(u * TAU) * R * flat, s = sin(u * TAU) * R / flat;
        return [at(v, 0) + x * c + (dy * z - dz * y) * s, at(v, 1) + y * c + (dz * x - dx * z) * s, at(v, 2) + z * c + (dx * y - dy * x) * s];
      }, { paint, closed: true });
    };
    // A rope through `pts`, laid up of three strands.
    const rope = (M, pts, r, paint = HEMP) => {
      let long = 0; for (let i = 1; i < pts.length; i++) long += hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      const turns = long / (r * 9), lie = (u, v) => abs(cos((u * 3 + v * turns * 3) * PI)), rings = near ? Math.ceil(long / (r * 1.05)) : fine ? Math.ceil(long / (r * 3)) : pts.length + 1;
      const n = pts.length - 1, at = (t) => { const g = clamp(t, 0, 1) * n, i = min(n - 1, floor(g)), w = g - i, a = pts[max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[min(n, i + 2)]; return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * w + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * w * w + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * w * w * w)); };
      sheet(M, near ? 7 : few, rings, (u, v) => {
        const p = at(v), a = at(v - 0.004), b = at(v + 0.004); let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        // Any two ways across it that turn smoothly as it bends.
        let x = 0.31 * dz - 0.9 * dy, y = 0.9 * dx - 0.3 * dz, z = 0.3 * dy - 0.31 * dx; l = hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
        const R = r * (v === 0 || v === 1 ? 0.02 : near ? 0.72 + 0.34 * lie(u, v) : 1), c = cos(u * TAU) * R, s = sin(u * TAU) * R;
        return [p[0] + x * c + (dy * z - dz * y) * s, p[1] + y * c + (dz * x - dx * z) * s, p[2] + z * c + (dx * y - dy * x) * s];
      }, { closed: true, paint: (x, y, z, e, out, u, v) => { paint(x, y, z, e, out); dull(out, near ? 0.34 + 0.76 * lie(u, v) : 0.75); } });
    };
    // A sawn timber from `a` to `b`, `w` across and `h` through, `up` the way it is through; its ends square.
    const beam = (M, a, b, w, h, up, paint, bend = 0) => {
      let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]; const long = hypot(dx, dy, dz); dx /= long; dy /= long; dz /= long;
      let sx = dy * up[2] - dz * up[1], sy = dz * up[0] - dx * up[2], sz = dx * up[1] - dy * up[0]; const l = hypot(sx, sy, sz); sx /= l; sy /= l; sz /= l;
      const nx = sy * dz - sz * dy, ny = sz * dx - sx * dz, nz = sx * dy - sy * dx, c = min(w, h) * 0.09, across = near ? 3 : 1, ring = [], seed = a[0] * 97 + a[1] * 53 + a[2] * 31;
      for (let s = 0; s < 4; s++) for (let i = 0; i <= across; i++) { const t = (i / across * 2 - 1), W = w / 2, H = h / 2; ring.push(s === 0 ? [t * (W - c), H] : s === 1 ? [W, -t * (H - c)] : s === 2 ? [-t * (W - c), -H] : [-W, t * (H - c)]); }
      const nv = near ? max(6, Math.ceil(long / 0.018)) : fine ? 6 : 3, F = [0, 0, 0, 0];
      sheet(M, ring.length, nv, (u, v) => {
        const [p, r] = ring[Math.round(u * ring.length) % ring.length], cap = v === 0 || v === 1 ? 0.0 : 1, t = v < 1.01 / nv ? (v === 0 ? 0 : 0.0006) : v > 1 - 1.01 / nv ? (v === 1 ? 1 : 0.9994) : v;
        const wear = near ? 0.0016 * (noise(p * 60 + seed, t * long * 22, r * 60) - 0.5) : 0, k = cap * (1 + wear / max(w, h) * 2), P = p * k, R = r * k + wear + bend * (4 * t * (1 - t)), T = t * long;
        return [a[0] + dx * T + sx * P + nx * R, a[1] + dy * T + sy * P + ny * R, a[2] + dz * T + sz * P + nz * R];
      }, { closed: true, paint: (x, y, z, e, out, u, v) => {
        const [p, r] = ring[Math.round(u * ring.length) % ring.length], t = v * long; paint(p + seed, t, r, 1, F, u, v); out[0] = F[0]; out[1] = F[1]; out[2] = F[2]; out[3] = 0;
        // Inked along its edges and ends, pale where it is worn.
        const edge = min(w / 2 - abs(p), h / 2 - abs(r)) , corner = max(w / 2 - abs(p), h / 2 - abs(r)); tint(out, 34, 20, 13, 0.78 * ramp(c * 2.6, c, corner) * ramp(0.25, 0.5, noise(t * 40 + seed, p * 20, r * 20))); tint(out, 196, 142, 96, 0.35 * ramp(c * 2.2, c, corner) * ramp(0.55, 0.75, noise(t * 30 + seed, 4, p * 9)));
        if (v < 0.02 || v > 0.98) tint(out, 170, 118, 76, 0.45); if (edge < 0) dull(out, 0.8);
      } });
    };
    const nail = (M, x, y, z, r = 0.0042, paint = STEEL) => { if (fine) ball(M, x, y, z, r, few, paint); };
    // A lock of fur from `p` along `d`, lying on a hide that faces `n`: a ridged blade that droops, dark at its root and pale at its tip.
    const tuft = (M, p, n, d, long, wide, droop, tone, warm) => {
      let sx = n[1] * d[2] - n[2] * d[1], sy = n[2] * d[0] - n[0] * d[2], sz = n[0] * d[1] - n[1] * d[0];
      const l = hypot(sx, sy, sz) || 1; sx *= wide / l; sy *= wide / l; sz *= wide / l;
      const o = points(M), rows = near ? 3 : fine ? 2 : 1, r = FUR[0] * tone + 14 * warm, g = FUR[1] * tone + 4 * warm, b = FUR[2] * tone;
      const v = (t, side, up, k, pale) => {
        const h = up * wide * 0.7, fall = droop * long * t * t;
        M.verts.push(p[0] + d[0] * long * t + sx * side + n[0] * h, p[1] + d[1] * long * t + sy * side + n[1] * h - fall, p[2] + d[2] * long * t + sz * side + n[2] * h);
        const nx = n[0] + sx / wide * side * 0.5, ny = n[1] + sy / wide * side * 0.5, nz = n[2] + sz / wide * side * 0.5, m = hypot(nx, ny, nz) || 1;
        M.norms.push(nx / m, ny / m, nz / m); M.pigment.push(lerp(r * k, 198, pale), lerp(g * k, 176, pale), lerp(b * k, 154, pale)); M.heat.push(0);
      };
      for (let i = 0; i < rows; i++) { const t = i / rows, w = [0.6, 1, 0.72][rows === 1 ? 1 : i], k = 0.34 + 0.9 * t, pale = 0.32 * t * t * tone; v(t, -w, 0, k * 0.8, pale * 0.6); v(t, 0, 1, k * 1.2, pale); v(t, w, 0, k * 0.7, pale * 0.4); }
      v(1, 0, 0, 1.4, 0.5 * min(1.2, tone));
      const G = M.pigment, quad = (...i) => M.faces.push({ i, color: [G[i[0] * 3], G[i[0] * 3 + 1], G[i[0] * 3 + 2]], emissive: 0 });
      for (let i = 0; i < rows - 1; i++) for (let s = 0; s < 2; s++) { const a = o + i * 3 + s; quad(a + 3, a + 4, a + 1, a); }
      const a = o + (rows - 1) * 3; quad(a + 3, a + 1, a); quad(a + 3, a + 2, a + 1);
    };
    // A cuff of fur round (0, y, 0), `r` across and `h` either way, its locks hanging `long`.
    const cuff = (M, y, r, h, count, long, tone = 0.9) => {
      const P = [0, 0, 0], N = [0, 0, 0], D = [0, 0, 0], total = Math.round(count * tufts);
      sheet(M, q(30, 8), q(8), (u, v) => { const a = u * TAU, k = r + 0.012 * sin(PI * v); return [sin(a) * k, y + h * (1 - 2 * v), cos(a) * k]; }, { paint: FURRY, closed: true });
      for (let i = 0; i < total; i++) {
        const h1 = hash(i, 1, 51), h2 = hash(i, 2, 52), h3 = hash(i, 3, 53), a = i * 2.39996, up = lerp(1, -0.8, h1), k = r + 0.01 * (1 - up * up), clump = noise(sin(a) * 4 + 9, up * 1.5, cos(a) * 4) - 0.5;
        P[0] = sin(a) * k; P[1] = y + h * up; P[2] = cos(a) * k; N[0] = sin(a); N[1] = 0.2; N[2] = cos(a);
        const lean = clump * 1.6 + (h3 - 0.5) * 0.3, out = 0.4 + 0.25 * h2; D[0] = sin(a) * out + cos(a) * lean; D[1] = up > 0.75 ? 0.5 : -0.9; D[2] = cos(a) * out - sin(a) * lean; const l = hypot(D[0], D[1], D[2]); for (let c = 0; c < 3; c++) D[c] /= l;
        tuft(M, P, N, D, long * (0.65 + 0.7 * h3), 0.0078 / sqrt(tufts) ** 0.75, 0.25, tone * (0.6 + 0.9 * noise(sin(a) * 5, up * 2, cos(a) * 5 + 3)), h2);
      }
    };
    // `turns` of a plait of three, `L` long from (0, 1, 0) down, from `r0` to `r1` thick.
    const braid = (M, L, r0, r1, seed, turns = 1, n = 30) => {
      for (let k = 0; k < 3; k++) tress(M, Array.from({ length: 8 * turns + 1 }, (_, i) => { const t = i / (8 * turns), w = t * TAU * turns + k * TAU / 3, R = lerp(r0, r1, t); return [R * 0.8 * sin(w), 1.004 - (L + 0.008) * t, R * 0.5 * sin(2 * w)]; }), [0, 0, 1], (t) => lerp(r0, r1, t) * 0.63, near ? 12 : few, q(n * turns, 5), strands(seed + k, 0.92));
    };
    const bead = (M, x, y, z, r, h = 0.012) => sheet(M, near ? 14 : few, near ? 6 : 3, (u, v) => { const a = u * TAU, k = r * (1 + 0.16 * sin(PI * v) + 0.1 * bell(v, 0.12) + 0.1 * bell(v - 1, 0.12)); return [x + sin(a) * k, y + (0.5 - v) * h, z + cos(a) * k]; }, { paint: SILVER, closed: true, from: [x, y, z] });

    // A sheet rolled up: from `a` up to `b`, `r` across, its loose edge and the turns within showing at its ends.
    const roll = (M2, a, b, r, turns = 2.6, mark = 0) => {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], long = hypot(...d), y = d.map((v) => v / long); let x = [y[1], -y[0], 0]; const l = hypot(...x); x = x.map((v) => v / l); const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
      const f = (u, v) => { const g = u * turns, t = g * TAU, R = r * (1 - 0.24 * g) * (1 + 0.02 * sin(v * 9 + t)), T = long * (v + 0.012 * sin(t + 1) * (v - 0.5)); return [0, 1, 2].map((k) => a[k] + y[k] * T + (x[k] * sin(t) + z[k] * cos(t)) * R); };
      const LEAF = (px, py, pz, e, out, u, v) => { PAPER(px, py, pz, e, out); if (u * turns < 1.02) { const s = noise(u * 30, v * 9, mark), line2 = bell(((v * 7 + s) % 1) - 0.5, 0.05) * ramp(0.5, 0.6, noise(u * 16, v * 5, mark + 3)); tint(out, 96, 64, 42, 0.5 * line2); } else dull(out, 0.6); };
      for (const inward of [false, true]) sheet(M2, near ? 56 : fine ? 20 : 8, near ? 24 : 4, f, { paint: LEAF, from: [a[0] + d[0] / 2, a[1] + d[1] / 2, a[2] + d[2] / 2], inward });
    };
    // A solid cast in the mold `M` from how far each point is outside it, `far(x, y, z)`: a net of points `cell` apart drawn
    // over where that is nothing, between the corners `lo` and `hi`.
    const cast = function* (M, far, lo, hi, cell, paint) {
      const n = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / cell) + 1), at = (i, j, k) => (i * n[1] + j) * n[2] + k, F = new Float32Array(n[0] * n[1] * n[2]), id = new Int32Array(F.length).fill(-1), RGB = [0, 0, 0, 0], base = points(M); let count = base;
      // Four points a side at a time, and only where its skin may be: elsewhere one measure does for them all.
      const W = 4, mid = (W - 1) / 2;
      for (let i = 0; i < n[0]; i += W) for (let j = 0; j < n[1]; j += W) for (let k = 0; k < n[2]; k += W) {
        const d = far(lo[0] + (i + mid) * cell, lo[1] + (j + mid) * cell, lo[2] + (k + mid) * cell), all = abs(d) > cell * 4;
        for (let a = i; a < min(n[0], i + W); a++) for (let b = j; b < min(n[1], j + W); b++) for (let c = k; c < min(n[2], k + W); c++) F[at(a, b, c)] = all ? d : far(lo[0] + a * cell, lo[1] + b * cell, lo[2] + c * cell);
        if (!k) yield* pause(slice);
      }
      const STEP = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], h = cell * 0.5;
      for (let i = 0; i < n[0] - 1; i++) for (let j = 0; j < n[1] - 1; j++) for (let k = 0; k < n[2] - 1; k++) {
        let x = 0, y = 0, z = 0, c = 0; const o = at(i, j, k), o2 = o + n[2], o3 = o + n[1] * n[2], o4 = o3 + n[2], s = (F[o] < 0) + (F[o + 1] < 0) + (F[o2] < 0) + (F[o2 + 1] < 0) + (F[o3] < 0) + (F[o3 + 1] < 0) + (F[o4] < 0) + (F[o4 + 1] < 0);
        if (s === 0 || s === 8) continue;
        for (let e = 0; e < 3; e++) for (let q2 = 0; q2 < 4; q2++) { const a = q2 & 1, b = q2 >> 1, p = e === 0 ? [0, a, b] : e === 1 ? [a, 0, b] : [a, b, 0], f0 = F[at(i + p[0], j + p[1], k + p[2])], f1 = F[at(i + p[0] + STEP[e][0], j + p[1] + STEP[e][1], k + p[2] + STEP[e][2])]; if (f0 < 0 === f1 < 0) continue; const t = f0 / (f0 - f1); x += p[0] + STEP[e][0] * t; y += p[1] + STEP[e][1] * t; z += p[2] + STEP[e][2] * t; c++; }
        if (!c) continue;
        x = lo[0] + (i + x / c) * cell; y = lo[1] + (j + y / c) * cell; z = lo[2] + (k + z / c) * cell; id[at(i, j, k)] = count++;
        let nx = far(x + h, y, z) - far(x - h, y, z), ny = far(x, y + h, z) - far(x, y - h, z), nz = far(x, y, z + h) - far(x, y, z - h); const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        RGB[3] = 0; paint(x, y, z, nx, ny, nz, RGB); M.verts.push(x, y, z); M.norms.push(nx, ny, nz); M.pigment.push(RGB[0], RGB[1], RGB[2]); M.heat.push(0);
      }
      for (let i = 1; i < n[0] - 1; i++) for (let j = 1; j < n[1] - 1; j++) for (let k = 1; k < n[2] - 1; k++) for (let e = 0; e < 3; e++) {
        const f0 = F[at(i, j, k)], f1 = F[at(i + STEP[e][0], j + STEP[e][1], k + STEP[e][2])]; if (f0 < 0 === f1 < 0) continue;
        const A = STEP[(e + 1) % 3], B = STEP[(e + 2) % 3], f = [id[at(i, j, k)], id[at(i - A[0], j - A[1], k - A[2])], id[at(i - A[0] - B[0], j - A[1] - B[1], k - A[2] - B[2])], id[at(i - B[0], j - B[1], k - B[2])]]; if (min(...f) < 0) continue;
        if (f0 >= 0) f.reverse(); const o = f[0] * 3; M.faces.push({ i: f, color: [M.pigment[o], M.pigment[o + 1], M.pigment[o + 2]], emissive: 0 });
      }
    };
    // ---- his head ----
    {
      const B = soft(crown, "head"), M = plate(crown, "head"), H = meshOf("head" + level, manly), roots = level ? meshOf("head1", manly) : H, eyeY = EYES[0][1];
      // Where his beard grows: under a line from before his ear down past the corner of his mouth, and over his lip.
      const bearded = (x, y, z) => { const s = abs(x), low = curve([[0, 1.752], [0.022, 1.756], [0.036, 1.775], [0.06, 1.79], [0.078, 1.808], [0.092, 1.828]])(s); return ramp(low + 0.006, low - 0.006, y) * ramp(1.665, 1.70, y) * ramp(0.004, 0.022, z + 0.4 * max(0, 1.775 - y)); };
      pour(B, H, (x, y, z, nx, ny, nz, out) => {
        SKIN(x, y, z, 1, out); const s = abs(x), ey = y - eyeY, up = z > 0.05 ? 1 : 0, ink = (d, w, k) => tint(out, 92, 44, 30, k * ramp(w, 0, abs(d)));
        // Ruddy on his nose and cheeks, dark round his eyes and in the lines he has worn into it.
        tint(out, 196, 98, 72, up * (0.4 * bell(s - 0.055, 0.02) * bell(y - 1.822, 0.018) + 0.35 * bell(s, 0.02) * bell(y - 1.808, 0.012)));
        tint(out, 104, 56, 42, up * (0.62 * bell(s - 0.026, 0.012) * bell(ey - 0.008, 0.014) + 0.5 * bell(s - 0.041, 0.022) * bell(ey - 0.011, 0.0065) + 0.34 * bell(s - 0.036, 0.018) * bell(ey + 0.019, 0.006)));
        if (up) {
          for (const h of [1.8925, 1.904, 1.9155]) ink(y - h - 0.004 * cos(s * 46) + 0.003 * noise(x * 40, h * 99, 1), 0.0026, 0.4 * ramp(0.056, 0.03, s + 0.02 * noise(x * 30, h * 70, 4)));
          ink(s - 0.0085 - 0.05 * max(0, y - 1.872), 0.0014, 0.65 * ramp(1.866, 1.872, y) * ramp(1.892, 1.884, y));
          ink(s - lerp(0.054, 0.027, ramp(1.768, 1.812, y)), 0.0026, 0.62 * ramp(1.76, 1.775, y) * ramp(1.822, 1.812, y));
          for (let i = -1; i < 2; i++) ink(ey + 0.002 - i * 0.006 - (s - 0.062) * i * 0.6, 0.0013, 0.5 * ramp(0.061, 0.065, s) * ramp(0.084, 0.074, s));
          ink(ey + 0.0205 - 6 * (s - 0.04) ** 2, 0.0013, 0.5 * ramp(0.02, 0.026, s) * ramp(0.06, 0.052, s));
          // Nostrils; the line of his mouth.
          tint(out, 46, 20, 16, 0.85 * bell(s - 0.0105, 0.0052) * bell(y - 1.7995, 0.0036) * ramp(0.1, -0.35, ny)); ink(y - 1.7725, 0.0022, 0.9 * ramp(0.03, 0.022, s)); tint(out, 168, 92, 76, 0.55 * bell(y - 1.766, 0.006) * ramp(0.026, 0.016, s));
          // Old ash rubbed down his right temple and over the cheekbone; a scar down the other brow, and one across his right cheek.
          const rough = 0.55 + 0.6 * noise(x * 160, y * 160, z * 60);
          tint(out, 78, 74, 76, 0.85 * rough * ramp(0.0055, 0.003, abs(x + 0.064 + 0.09 * (y - 1.9))) * ramp(1.868, 1.876, y) * ramp(1.93, 1.92, y));
          tint(out, 74, 70, 74, 0.9 * rough * ramp(0.0135, 0.0105, abs(x + 0.062) + 0.75 * abs(y - 1.826 + 0.35 * (x + 0.062))));
          tint(out, 236, 206, 184, 0.8 * ramp(0.0028, 0.0012, abs(x - 0.06 + 0.12 * (y - 1.89))) * ramp(1.845, 1.852, y) * ramp(1.93, 1.92, y));
          ink(y - 1.822 - 0.75 * (x + 0.045), 0.0016, 0.75 * ramp(0.02, 0.016, abs(x + 0.048)));
        }
        // The beard's own dark at its roots; hair at his temples and nape.
        const grown = bearded(x, y, z); tint(out, 112, 66, 36, 0.8 * grown); tint(out, 84, 46, 26, 0.85 * (ramp(1.925, 1.95, y) + (z < 0.02 ? ramp(1.75, 1.78, y) * ramp(0.06, 0.03, z) * ramp(0.085, 0.06, s) : 0)));
        tint(out, 110, 60, 44, 0.45 * ramp(1.75, 1.7, y) * ramp(0.3, -0.5, ny + nz * 0.3));
        // Dark in the slit of an eye.
        tint(out, 26, 16, 14, 0.6 * up * bell(s - 0.041, 0.022) * bell(ey - 0.0045, 0.005));
      });
      yield* pause(slice);
      // His eyes, grey, and the lid that comes down over one: each about its own middle, an eye looking along z.
      { const E = soft(crown, "eye"), L = soft(crown, "lid");
        sheet(E, near ? 36 : fine ? 16 : 8, near ? 26 : fine ? 12 : 5, (u, v) => { const a = u * TAU, b = v * PI * 0.62, k = EYE * (1 + 0.05 * bell(b, 0.42)); return [sin(b) * sin(a) * k, 1 + sin(b) * cos(a) * k, cos(b) * k]; }, { closed: true, from: [0, 1, -0.01], paint: (x, y, z, e, out) => {
          const dy = y - 1, d = hypot(x, dy), f = noise(atan2(x, dy) * 7, d * 200, 3); put(out, 198, 184, 168, 0.95 - 0.5 * ramp(-0.001, 0.0062, dy)); tint(out, 160, 84, 66, 0.4 * ramp(0.008, 0.013, abs(x)));
          tint(out, 118, 136, 142, ramp(0.0071, 0.0063, d)); tint(out, 176, 190, 186, 0.55 * f * ramp(0.0064, 0.003, d)); tint(out, 28, 34, 38, 0.85 * ramp(0.0048, 0.0066, d) * ramp(0.0078, 0.0067, d)); tint(out, 8, 8, 9, ramp(0.003, 0.0025, d)); tint(out, 255, 255, 250, ramp(0.0018, 0.001, hypot(x - 0.0022, dy - 0.0026))); tint(out, 20, 13, 12, 0.7 * ramp(0.0032, 0.007, dy));
        } });
        sheet(L, near ? 24 : 8, near ? 12 : 5, (u, v) => { const a = lerp(-1.45, 1.45, u), b = lerp(0.0, 1.35, v), k = EYE * 1.07; return [sin(a) * cos(b - 0.1) * k, 1 + sin(b - 0.1) * k, cos(a) * cos(b - 0.1) * k]; }, { from: [0, 1, -0.02], paint: (x, y, z, e, out, u, v) => { SKIN(x, y, z, 1, out); tint(out, 150, 88, 66, 0.5); dull(out, 0.72); tint(out, 34, 17, 13, 0.95 * ramp(0.2, 0.1, v)); tint(out, 90, 46, 34, 0.5 * bell(v - 0.62, 0.05)); } }); }
      // Brows: short hairs, thick, low and straight, knit over his nose.
      for (const s of [-1, 1]) for (let i = 0; i < (near ? 70 : fine ? 16 : 4); i++) {
        const n = near ? 70 : fine ? 16 : 4, t = (i + 0.5) / n, h = hash(i, s + 2, 61), h2 = hash(i, s + 2, 62), x = lerp(0.0115, 0.068, t), y = 1.8605 + 0.0085 * ramp(0, 0.75, t) - 0.004 * ramp(0.75, 1, t) + 0.009 * (h - 0.5) * (1 - 0.5 * t), z = lerp(0.1365, 0.108, t ** 1.7), l = 0.0135 * (0.7 + 0.6 * h2);
        tress(B, [[s * (x - 0.003), y - 0.002, z - 0.002], [s * (x + l * 0.4), y + 0.002, z + 0.0035 - 0.003 * t], [s * (x + l), y + 0.0015 - 0.003 * t, z - 0.001 - 0.01 * t]], [0, 0, 1], (v) => (near ? 0.0014 : 0.003) * (1 - 0.75 * v) * (fine ? 1 : 2), 4, near ? 5 : 3, strands(i + 300, 0.55));
      }
      // His beard: a dark heart to it, and locks over that from every point of his jaw, drawn down and in to its tip.
      const TIP = [0, 1.586, 0.142];
      sheet(B, q(44, 8), q(30, 5), (u, v) => { const a = u * TAU, y = lerp(1.748, 1.606, v), w = lerp(0.045, 0.011, v), d = lerp(0.05, 0.012, v), k = 1 + 0.12 * noise(sin(a) * 6 + 5, v * 3, cos(a) * 6); return [sin(a) * w * k, y, lerp(0.082, 0.128, v ** 0.7) + cos(a) * d * k]; }, { closed: true, paint: (x, y, z, e, out, u, v) => strands(41, 0.66)(x, y, z, e, out, u * 3, v) });
      { const { V, N } = roots, seeds = []; for (let i = 0; i < V.length; i += 3) if (bearded(V[i], V[i + 1], V[i + 2]) > 0.5 && !(V[i + 1] < 1.765 && V[i + 1] > 1.752 && abs(V[i]) < 0.02)) seeds.push(i);
        const want = near ? 620 : fine ? 170 : 26, every = max(1, seeds.length / want);
        for (let c = 0, n = 0; c < seeds.length; c += every, n++) {
          const i = seeds[floor(c)], x = V[i], y = V[i + 1], z = V[i + 2], h = hash(n, 1, 71), h2 = hash(n, 2, 72), h3 = hash(n, 3, 73), s = abs(x), mid = ramp(0.085, 0.015, s), high = ramp(1.72, 1.8, y);
          // Short on his cheeks and close to them; long from his chin, in to a tip.
          const jaw = ramp(0.075, 0.03, s), reach = lerp(0.16, 1, jaw * ramp(1.8, 1.755, y) + 0.3 * mid * high) * (0.72 + 0.34 * h), side = x * lerp(0.86, 0.42, mid * reach) + 0.026 * (h2 - 0.5) * reach;
          const ex = lerp(x * 0.97, side * 0.6, reach), ey = lerp(y - 0.03, TIP[1] + 0.05 * (1 - mid) + 0.035 * h3 + 0.25 * s, reach), ez = lerp(z + 0.004, TIP[2] - 0.35 * s - 0.022 * (h2 - 0.3) * 2, reach), nx = N[i], ny = min(0.1, N[i + 1]), nz = max(-0.1, N[i + 2]) + 0.12, o = lerp(0.0035, 0.013, min(1, reach * 1.3)) + 0.006 * h3 * reach;
          tress(B, [[x - nx * 0.003, y - ny * 0.003, z - nz * 0.003], [lerp(x, ex, 0.25) + nx * o, lerp(y, ey, 0.22) + ny * o * 0.3, lerp(z, ez, 0.3) + nz * o], [lerp(x, ex, 0.62) + nx * o * 0.8 + 0.0065 * sin(n), lerp(y, ey, 0.62), lerp(z, ez, 0.68) + nz * o * 0.8 + 0.003 * cos(n * 1.7)], [ex, ey, ez]], [nx, ny + 0.02, nz], (v) => (near ? lerp(0.0021, 0.0032, reach) : fine ? 0.0062 : 0.016) * (0.5 + 0.7 * h2) * (0.35 + 0.9 * sin(PI * clamp(0.1 + v * 0.86, 0, 1))), near ? 5 : 4, near ? 8 : fine ? 5 : 3, strands(n, 0.72 + 0.56 * h3 + 0.34 * mid * reach), 1.35);
        } }
      // His moustache, parted under his nose, and the two thin plaits its ends hang in, ringed with silver.
      for (const s of [-1, 1]) {
        for (let i = 0; i < (near ? 84 : fine ? 20 : 4); i++) {
          const t = hash(i, s + 4, 81), h = hash(i, s + 4, 82), x = 0.0005 + 0.032 * t, y = 1.7945 - 0.006 * t - 0.012 * h, z = 0.1535 - 0.62 * x + 0.005 * h, l = 0.6 + 0.4 * hash(i, s + 4, 83);
          tress(B, [[s * x, y, z - 0.003], [s * (x + 0.007), y - 0.009, z + 0.0085], [s * (0.024 + 0.014 * t), lerp(1.779, 1.768, h) - 0.004 * (1 - t), 0.151 - 0.012 * t + 0.004 * h], [s * (0.043 + 0.006 * h), lerp(1.764, 1.742, l), 0.13], [s * (0.05 - 0.004 * h), lerp(1.758, 1.712, l), 0.1255]], [0, 0.15, 1], (v) => (near ? 0.003 : fine ? 0.0055 : 0.011) * (0.5 + 0.7 * h) * (0.35 + 0.8 * sin(PI * clamp(0.1 + 0.85 * v, 0, 1))), 4, near ? 9 : fine ? 6 : 4, strands(i + 200, 0.8 + 0.35 * h), 1.25);
        }
        if (fine) { const sub = mold(), rings = mold(); braid(sub, 0.09, 0.0085, 0.0062, 260 + s * 4, 3, 16); for (const y of [0.972, 0.948, 0.922]) bead(rings, 0, y, 0, 0.0102, 0.0125); ball(rings, 0, 0.904, 0, 0.0062, few + 2, SILVER); join(B, sub, s * 0.0515, 0.729, 0.1235, -0.05, 0, s * 0.05); join(M, rings, s * 0.0515, 0.729, 0.1235, -0.05, 0, s * 0.05); }
      }
      yield* pause(slice);
      // His hair: a cap of it swept back off his brow, and broad locks laid over that, drawn back to a ring at the crown of his
      // head or down behind his ears to his shoulders.
      const sweep = (x, y, z) => atan2(x, y - 1.79);
      sheet(B, q(110, 14), q(44, 8), (u, v) => {
        const a = u * TAU, th = v * line(abs(wrap(a))), x = sin(th) * sin(a), y = cos(th), z = sin(th) * cos(a), w = sweep(x * 0.1, CROWN[1] + y * 0.14, 0), r = egg(x, y, z) + 0.007 * (noise(w * 26, z * 5, 3) - 0.5) + 0.006 * ramp(1, 0.6, v) * ramp(-0.6, 0.5, z + y * 0.6) - 0.013 * ramp(0.93, 1, v);
        return [CROWN[0] + x * r, CROWN[1] + y * r, CROWN[2] + z * r];
      }, { closed: true, from: CROWN, paint: (x, y, z, e, out) => strands(4, 0.62)(x, y, z, e, out, sweep(x, y, z) * 2.2, z * 5) });
      const slerp = (A, B2, t) => { const dot = clamp(A[0] * B2[0] + A[1] * B2[1] + A[2] * B2[2], -0.98, 0.98), g = Math.acos(dot), p = sin((1 - t) * g) / sin(g), o = sin(t * g) / sin(g); return [A[0] * p + B2[0] * o, A[1] * p + B2[1] * o, A[2] * p + B2[2] * o]; };
      const RING = (() => { const l = hypot(0, 0.3, -1); return [0, 0.3 / l, -1 / l]; })(), tops = near ? 380 : fine ? 100 : 16;
      for (let i = 0; i < tops; i++) {
        const h1 = hash(i, 5, 1), h2 = hash(i, 6, 2), h3 = hash(i, 7, 3), a = lerp(-1.32, 1.32, (i + h1) / tops), th = line(abs(a)) * lerp(0.995, 0.2, h2 * h2), root = [sin(th) * sin(a), cos(th), sin(th) * cos(a)], end = [RING[0] + 0.12 * Math.sign(a) * h3, RING[1] + 0.12 * (h1 - 0.5), RING[2]], l = hypot(end[0], end[1], end[2]), E = end.map((v) => v / l), pts = [];
        for (let k = 0; k <= 9; k++) { const t = k / 9, p = slerp(root, E, t), r = egg(p[0], p[1], p[2]) + 0.002 + (0.004 + 0.014 * h3 * h3) * sin(PI * min(1, t * 1.1)) + 0.005 * ramp(0, 0.25, t) * ramp(0.95, 0.5, abs(a)) * (1 - t) - 0.004 * ramp(0.08, 0, t), sway = 0.005 * sin(t * 7 + a * 5 + h1 * 2) * h2; pts.push([p[0] * r + sway * 0.6, CROWN[1] + p[1] * r + sway, CROWN[2] + p[2] * r]); }
        const m = slerp(root, E, 0.5); tress(B, pts, m, (t) => (near ? 0.0036 : fine ? 0.0085 : 0.021) * (0.5 + 0.8 * h2) * (0.25 + 0.8 * sin(PI * clamp(0.1 + t * 0.8, 0, 1))), near ? 5 : 4, near ? 11 : fine ? 7 : 5, strands(i, 0.6 + 0.66 * hash(i, 8, 4)), 1.5);
      }
      // Loose down behind his ears and over his collar.
      const loose = near ? 200 : fine ? 60 : 12;
      for (let i = 0; i < loose; i++) {
        const h1 = hash(i, 15, 1), h2 = hash(i, 16, 2), h3 = hash(i, 17, 3), s = i & 1 ? -1 : 1, t0 = (i + h1) / loose, a = s * lerp(1.98, 2.85, t0), th = lerp(1.25, 1.66, h2), rx = sin(th) * sin(a), ry = cos(th), rz = sin(th) * cos(a), r = egg(rx, ry, rz) - 0.004, x = rx * r, y = CROWN[1] + ry * r, z = CROWN[2] + rz * r;
        const out = 0.012 + 0.022 * h3 * h3, foot = lerp(1.735, 1.65, h1) + 0.02 * ramp(2.4, 2.9, abs(a)), bx = sin(a) * lerp(0.098, 0.118, h3) * (abs(a) < 1.6 ? 1.06 : 1), bz = min(-0.018, cos(a) * 0.12) - 0.006, wavy = 0.02 * (h1 - 0.5);
        tress(B, [[x, y, z], [lerp(x, bx, 0.35) + sin(a) * out * 0.9, lerp(y, foot, 0.28), lerp(z, bz, 0.4) + cos(a) * out * 0.8], [bx + wavy + s * 0.004, lerp(y, foot, 0.62), bz - wavy], [bx * 0.99 - wavy + s * out * 0.5, foot, bz + 0.01 * (h2 - 0.6)]], [sin(a), 0.05, cos(a)], (t) => (near ? 0.0036 : fine ? 0.009 : 0.02) * (0.5 + 0.8 * h2) * (0.3 + 0.8 * sin(PI * clamp(0.12 + t * 0.8, 0, 1))), near ? 5 : 4, near ? 9 : fine ? 6 : 4, strands(i + 400, 0.5 + 0.66 * h3), 1.4);
      }
      // Wisps that stand off his head.
      if (near) for (let i = 0; i < 40; i++) {
        const h = hash(i, 3, 91), h2 = hash(i, 4, 92), h3 = hash(i, 5, 93), a = (h < 0.5 ? -1 : 1) * lerp(0.6, 2.7, h3), th = 0.5 + 0.95 * h2, x = sin(th) * sin(a), y = cos(th), z = sin(th) * cos(a), r = egg(x, y, z) + 0.005, k = 0.01 + 0.02 * h3 * h3, at = (t, up) => [x * (r + up) + 0.02 * t * cos(a) * (h3 - 0.5), CROWN[1] + y * (r + up) - 0.04 * t * t, CROWN[2] + z * (r + up) - 0.05 * t];
        tress(B, [at(0, -0.004), at(0.35, k * 0.8), at(0.7, k), at(1, k * 0.7)], [1, 0.2, 0], (t) => 0.0014 * (1 - 0.7 * t), 3, 9, strands(i + 160, 1));
      }
      // And thin locks that have come loose, down past his ears and out over the fur.
      if (fine) for (let i = 0; i < (near ? 34 : 12); i++) {
        const s = i & 1 ? -1 : 1, h = hash(i, 23, 1), h2 = hash(i, 24, 2), h3 = hash(i, 25, 3), a = s * lerp(1.62, 2.5, h), th = lerp(1.05, 1.5, h2), x = sin(th) * sin(a), y = cos(th), z = sin(th) * cos(a), r = egg(x, y, z) + 0.002, far = 0.016 + 0.034 * h3, foot = lerp(1.76, 1.655, h2), c = 0.012 * (h - 0.5);
        tress(B, [[x * r, CROWN[1] + y * r, CROWN[2] + z * r], [x * r + s * far * 0.55, lerp(CROWN[1] + y * r, foot, 0.3), CROWN[2] + z * r - 0.004], [x * r + s * far + c, lerp(CROWN[1] + y * r, foot, 0.7), CROWN[2] + z * r + 0.6 * c], [x * r + s * far * 1.15 - c, foot, CROWN[2] + z * r + 0.012 * (h3 - 0.3)]], [sin(a), 0.05, cos(a)], (t) => (near ? 0.0027 : 0.005) * (0.6 + 0.6 * h3) * (1 - 0.8 * t * t), 4, near ? 9 : 6, strands(i + 460, 0.75 + 0.5 * h), 1.3);
      }
      // The ring at his crown, and from it the head of the great braid, worked down the back of his skull.
      const spine = (t) => { const th = lerp(-1.3, -2.02, t), y = cos(th), z = sin(th), r = egg(0, y, z) + 0.016; return [0, CROWN[1] + y * r, CROWN[2] + z * r]; };
      for (let k = 0; k < 3; k++) tress(B, Array.from({ length: 17 }, (_, i) => { const t = i / 16, w = t * TAU + k * TAU / 3, p = spine(t), R = lerp(0.014, 0.04, ramp(0, 0.6, t)); return [p[0] + R * 0.8 * sin(w), p[1], p[2] - R * 0.5 * sin(2 * w)]; }), [1, 0.1, 0], (t) => lerp(0.014, 0.025, ramp(0, 0.5, t)), near ? 14 : few, q(44, 8), strands(70 + k, 0.92));
      { const p = spine(0.0); if (fine) rod(M, Array.from({ length: 13 }, (_, i) => { const a = i / 12 * TAU; return [sin(a) * 0.0165, p[1] + 0.008 + cos(a) * 0.0165, p[2] - 0.013 - cos(a) * 0.005]; }), 0.0032, few, q(40), SILVER); }
      if (fine) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const p = spine(0.62); bead(M, s * (0.016 + 0.009 * i), p[1] + 0.004 * i, p[2] - 0.026 + 0.006 * i, 0.0066, 0.0075); }
      for (let i = 0; i < TAIL.n; i++) {
        const T = soft(hair, "tail" + i); braid(T, TAIL.L, TAIL.r[i], TAIL.r[i + 1], 80 + i * 5, 1, 34);
        if (fine) { bead(plate(hair, "tail" + i), 0.004, 0.965, -TAIL.r[i] * 0.86, 0.0068, 0.009); }
        if (i === TAIL.n - 1) { for (let k = 0; k < (near ? 16 : 5); k++) { const a = k * 2.4, h = hash(k, 3, 8); tress(T, [[sin(a) * 0.014, 1.006 - TAIL.L, cos(a) * 0.01], [sin(a) * 0.02, 0.98 - TAIL.L, cos(a) * 0.014], [sin(a) * 0.008, 0.955 - TAIL.L - 0.015 * h, cos(a) * 0.006]], [0, 0, 1], (t) => (near ? 0.006 : 0.011) * (1 - 0.8 * t), few, q(9), strands(k + 60)); } if (fine) hoop(plate(hair, "tail" + i), 0, 1.0 - TAIL.L, 0, 0.0165, 0.014, 0.016, 0.004, 0, 0, SILVER, 24); }
      }
      for (let i = 0; i < LOCK.n; i++) {
        const T = soft(hair, "lock" + i), G = plate(hair, "lock" + i); braid(T, LOCK.L, LOCK.r[i], LOCK.r[i + 1], 120 + i * 4, 2, 22);
        bead(G, 0, i ? 0.958 : 0.985, 0, LOCK.r[i] * 1.3, 0.015); if (i === 1 && fine) bead(G, 0, 0.938, 0, LOCK.r[i] * 1.22, 0.01);
        if (i === LOCK.n - 1) { bead(G, 0, 1.004 - LOCK.L, 0, 0.0122, 0.014); for (let k = 0; k < 5; k++) rod(T, [[0, 1.004 - LOCK.L, 0], [(k - 2) * 0.0045, 0.98 - LOCK.L, 0.003], [(k - 2) * 0.0025, 0.955 - LOCK.L, 0]], (t) => 0.0042 * (1 - 0.8 * t), few, 4, strands(k + 140)); }
      }
      yield* pause(slice);
    }
    // ---- his trunk: the tunic, open at his throat over leather and a linen edge, his belts, his strap, and the fur ----
    const at = (a, y, grow) => torso(a, y, grow);
    {
      const B = soft(trunk, "chest"), M = plate(trunk, "chest");
      // The opening at his throat, and the pale placket below it with a band of knotwork either side.
      const gape = (y) => 0.066 * ramp(1.462, 1.6, y) ** 0.8;
      const THROAT = (x, y, z, out) => { const s = abs(x), g = gape(y), low = 1.592 - s * 0.2; if (y > low) { SKIN(x, y, z, 1, out); tint(out, 116, 58, 40, 0.4); return; } TAN(x, y, z, 1, out); dull(out, 0.72); tint(out, 34, 18, 12, 0.75 * ramp(0.0045, 0.001, g - s)); tint(out, 38, 20, 13, 0.7 * bell(((y * 44) % 1 + 1) % 1 - 0.5, 0.1) * ramp(0.02, 0.0, s)); tint(out, 34, 18, 12, 0.8 * ramp(low - 0.008, low, y)); };
      // The linen edge of the opening and the knotwork beside it, on a facing of its own, finer than the wool.
      const inner = (y) => lerp(gape(y) + 0.027, 0.0315, ramp(1.475, 1.462, y)), KNOTS = 0.043;
      for (const side of [-1, 1]) sheet(B, q(44, 4), q(170, 7), (u, v) => {
        const y = lerp(1.594, 1.312, v), x = side * lerp(ramp(1.47, 1.48, y) * gape(y), inner(y) + KNOTS + 0.004, u), a = Math.asin(clamp(pow(x / (TW(y) + 0.01), 1 / 0.88), -0.98, 0.98)), p = torso(a, y, 0.0105 + 0.017 * bell(y - 1.335, 0.03) + 0.003 * bell(u - 0.12, 0.12) * ramp(1.44, 1.47, y)); return [x, y, p[2]];
      }, { from: [side * 0.06, 1.4, -0.4], thick: 0.004, paint: (x, y, z, e, out) => {
        const s = abs(x), t = (s - inner(y)) / KNOTS;
        if (t > 0) { wool(out, x, y, z, 0.62, 0.5); if (t < 1) tint(out, CREAM[0], CREAM[1], CREAM[2], 0.95 * plait((y + 0.3) / KNOTS * 0.86, t)); return; }
        const d = -t * KNOTS; LINEN(x, y, z, 1, out); dull(out, 0.88); tint(out, 44, 28, 22, 0.8 * ramp(0.0022, 0.0006, d)); tint(out, 54, 34, 26, 0.9 * bell(d - 0.0125, 0.0018) * ramp(0.4, 0.6, abs(((y * 55) % 1 + 1) % 1 - 0.5) * 2)); tint(out, 90, 64, 48, 0.6 * ramp(0.004, 0, s) * ramp(1.475, 1.462, y));
      } });
      sheet(B, q(120, 12), q(80, 8), (u, v) => {
        const a = u * TAU, y = lerp(1.625, 1.075, v), w = abs(wrap(a)), p = torso(a, y), s = abs(p[0]), open = ramp(0.004, -0.004, s - gape(y)) * ramp(1.2, 0.9, w), blouse = 0.017 * bell(y - 1.335, 0.03), crease = 0.0055 * sin(y * 60 + 9 * sin(a * 2)) * noise(a * 3 + 9, y * 9, 4) * ramp(0.4, 0.9, w);
        return torso(a, y, 0.006 * (1 - open) + blouse + crease * (1 - open) + 0.004 * bell(s - gape(y) - 0.012, 0.012) * ramp(1.2, 0.9, w) * ramp(1.44, 1.47, y));
      }, { closed: true, from: [0, 1.36, 0], paint: (x, y, z, e, out, u) => {
        const w = abs(wrap(u * TAU)), s = abs(x), g = gape(y);
        wool(out, x, y, z, 0.55 + 0.35 * noise(x * 13, y * 9, z * 13) - 0.2 * bell(y - 1.29, 0.016), 0.8);
        if (w < 1.1 && s < g) THROAT(x, y, z, out);
      } });
      // The neck of the leather under it, turned over.
      sheet(B, q(70, 10), fine ? 6 : 3, (u, v) => { const a = u * TAU, c = cos(a); return torso(a, 1.64 - 0.034 * ramp(-0.4, 1, c) - 0.036 * v, 0.007 + 0.007 * sin(PI * v) ** 0.5); }, { closed: true, from: [0, 1.6, 0], paint: DARKHIDE });
      // A thong about his neck, with a claw of silver.
      if (fine) { rod(B, [-1.1, -0.7, -0.3, 0, 0.3, 0.7, 1.1].map((a) => { const p = torso(a, 1.545 + 0.055 * a * a, 0.007); return p; }), 0.0035, few, q(36), DARKHIDE); const p = torso(0, 1.538, 0.013); ball(M, p[0], p[1], p[2], 0.0085, few + 3, SILVER); rod(M, [[0, 1.532, p[2]], [0.001, 1.518, p[2] + 0.004], [0, 1.504, p[2]]], (t) => 0.0052 * (1 - 0.8 * t), few, 6, SILVER); }
      // Laces across the placket.
      if (near) for (let i = 0; i < 4; i++) { const y = 1.318 + i * 0.03, z = torso(0, y, 0.011)[2]; for (const s of [-1, 1]) rod(B, [[s * 0.022, y - s * 0.004, z - 0.002], [0, y + 0.006, z + 0.004], [-s * 0.022, y + 0.016 - s * 0.003, z - 0.003]], 0.0016, 4, 8, BROWN); }
      // The great strap from his right shoulder across to his left side, and the thin one that meets it at a ring.
      const strap = (from, to, wide, grow, paint, thick = 0.006) => sheet(B, fine ? 9 : 3, q(60, 5), (u, v) => {
        const y = lerp(from[1], to[1], v), dx = to[0] - from[0], dy = to[1] - from[1], l = hypot(dx, dy), k = (u - 0.5) * wide, X = lerp(from[0], to[0], v) - dy / l * k, Y = y + dx / l * k, r = X / (TW(Y) + 0.012), a = Math.asin(clamp(pow(r, 1 / 0.88), -0.985, 0.985));
        return [X, Y, torso(a, Y, grow + 0.0025 * sin(PI * u) ** 0.4)[2] + 0.012 * bell(Y - 1.335, 0.03)];
      }, { paint, from: [0, 1.4, -0.2], thick });
      strap([-0.135, 1.555], [0.205, 1.262], 0.043, 0.019, STRAPPED); strap([0.15, 1.548], [-0.008, 1.455], 0.013, 0.02, STRAPPED, 0.004);
      { const z = torso(0, 1.447, 0.036)[2]; rod(M, Array.from({ length: 13 }, (_, i) => { const a = i / 12 * TAU; return [-0.008 + sin(a) * 0.026, 1.447 + cos(a) * 0.026, z - 0.006 * abs(sin(a))]; }), 0.0042, few + 1, q(48, 8), SILVER); rod(M, [[-0.022, 1.462, z], [-0.006, 1.449, z + 0.006], [0.012, 1.432, z]], 0.0032, few, 7, SILVER); }
      if (fine) for (const t of [0.52, 0.6, 0.72, 0.84]) { const x = lerp(-0.135, 0.205, t), y = lerp(1.555, 1.262, t), p = torso(Math.asin(clamp(x / (TW(y) + 0.012), -0.98, 0.98)), y, 0.029); nail(M, x, y, p[2] + 0.012 * bell(y - 1.335, 0.03), 0.005, BRASS); }
      // The broad dark belt, rising to a point before, and the brown one over it with its great ring.
      const girdle = (y, h, grow, rise2, nv, paint, wave = 0) => sheet(B, q(150, 10), near ? nv : fine ? 5 : 3, (u, v) => { const a = u * TAU, w = abs(wrap(a)), peak = rise2 * ramp(0.75, 0, w), Y = lerp(y + h / 2 + peak, y - h / 2, v); return torso(a, Y, grow + 0.005 * sin(PI * v) ** 0.35 + wave * noise(a * 7, Y * 30, 3)); }, { paint, closed: true, from: [0, y, 0] });
      const TOOLED = (hideOf, dark) => (x, y, z, e, out, u, v) => { hideOf(x, y, z, 1, out); const c = abs(v - 0.5) * 2, a = u * TAU, seam = abs(((a * 3.2) % 1 + 1) % 1 - 0.5); tint(out, dark, dark * 0.6, dark * 0.45, 0.8 * ramp(0.9, 1, c)); tint(out, 200, 142, 88, 0.45 * bell(c - 0.72, 0.06) * ramp(0.3, 0.7, abs(((a * 30) % 1) - 0.5) * 2)); tint(out, dark, dark * 0.55, dark * 0.4, 0.7 * ramp(0.012, 0.003, seam)); };
      girdle(1.285, 0.075, 0.019, 0.022, 12, TOOLED(BROWN, 30)); girdle(1.218, 0.07, 0.033, 0, 12, TOOLED(TAN, 38));
      if (fine) { for (let i = 0; i < 14; i++) { const a = 0.5 + i * (TAU - 1) / 13, p = at(a, 1.218, 0.041); nail(M, p[0], p[1], p[2], 0.0062, BRASS); const r = at(a + 0.2, 1.292, 0.026); nail(M, r[0], r[1], r[2], 0.0046, STEEL); } }
      // Loops of leather over it, that hold his tools.
      for (const a of [-1.15, -0.72, 0.62, 0.95, 1.45, -1.7, 2.5, 3.6]) sheet(B, fine ? 5 : 3, q(16, 4), (u, v) => { const p = torso(a + (u - 0.5) * 0.13, 1.218 + (0.5 - v) * 0.088, 0.037 + 0.008 * sin(PI * v) ** 0.4); return p; }, { paint: BROWN, from: [0, 1.218, 0], thick: 0.004 });
      { const c = [-0.002, 1.222], z = torso(0, 1.222, 0.045)[2], face = (x, y) => torso(Math.asin(clamp(x / 0.24, -0.9, 0.9)), y, 0.045)[2];
        sheet(M, q(64, 12), near ? 12 : few, (u, v) => { const a = u * TAU, b = v * TAU, r = 0.0525 + cos(b) * 0.0058, x = c[0] + sin(a) * r, y = c[1] + cos(a) * r; return [x, y, face(x, y) + 0.004 + sin(b) * 0.0058]; }, { closed: true, from: null, paint: (x, y, z2, e, out, u) => { SILVER(x, y, z2, e, out); dull(out, 0.9 + 0.25 * abs(sin(u * TAU * 2 + 0.6))); } });
        sheet(M, q(40, 8), q(12), (u, v) => { const a = u * TAU, r = 0.04 * v, x = c[0] + sin(a) * r, y = c[1] + cos(a) * r; return [x, y, face(x, y) - 0.002 + 0.007 * (1 - v * v) + 0.002 * sin(a * 3 + v * 9)]; }, { closed: true, from: [0, 1.222, 0], paint: (x, y, z2, e, out, u, v) => { TAN(x, y, z2, 1, out); tint(out, 190, 128, 70, 0.4 * ramp(0.3, 0.8, sin(u * TAU * 3 + v * 9))); tint(out, 40, 22, 14, 0.8 * ramp(0.88, 1, v)); } });
        rod(M, [[-0.056, 1.224, z + 0.006], [-0.01, 1.221, z + 0.014], [0.056, 1.219, z + 0.006]], (t) => lerp(0.0066, 0.0036, t), few, q(16), SILVER); }
      // The red sash under them, wound and knotted.
      sheet(B, q(150, 10), near ? 12 : 3, (u, v) => { const a = u * TAU, Y = lerp(1.186, 1.138, v) + 0.006 * sin(a * 3); return torso(a, Y, 0.026 + 0.008 * sin(PI * v) + 0.005 * sin(v * 14 + a * 5)); }, { closed: true, from: [0, 1.16, 0], paint: (x, y, z, e, out, u, v) => { put(out, 112, 50, 44, 0.56 + 0.4 * (0.5 + 0.5 * sin(v * 14 + u * TAU * 5)) + 0.2 * noise(x * 90, y * 90, z * 90)); } });
      yield* pause(slice);
      // The mantle: a hide, and shaggy locks over it from its edge up, each row over the one below.
      const F = soft(trunk, "chest"), span = (u) => lerp(OPEN, TAU - OPEN, u), hideAt = (u, v) => mantle(span(u), v);
      sheet(F, q(70, 14), q(20, 4), hideAt, { paint: FURRY, from: [0, 1.4, 0] }); sheet(F, q(70, 14), q(20, 4), hideAt, { paint: FURRY, from: [0, 1.4, 0], inward: true });
      const rows = Math.round(30 * sqrt(tufts)), wide = 0.0074 / sqrt(tufts) ** 0.85, P = [0, 0, 0], N = [0, 0, 0], D = [0, 0, 0];
      for (let j = rows; j >= 0; j--) {
        const t = j / rows, n = Math.round((90 + 170 * t) * sqrt(tufts));
        for (let i = 0; i < n; i++) {
          const h1 = hash(i, j, 3), h2 = hash(i, j, 17), h3 = hash(i, j, 29), a = span(clamp((i + h1) / n, 0, 1)), tt = clamp(t + (h2 - 0.5) / rows, 0, 1), p = mantle(a, tt), e = mantle(a, tt + 0.03), r = mantle(a + 0.03, tt);
          if (p[2] > 0 && hypot(abs(p[0]) - 0.158, p[1] - 1.585) < 0.05) continue; // Nothing grows over a brooch.
          let dx = e[0] - p[0], dy = e[1] - p[1], dz = e[2] - p[2], l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
          let ax = r[0] - p[0], ay = r[1] - p[1], az = r[2] - p[2]; l = hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
          let nx = ay * dz - az * dy, ny = az * dx - ax * dz, nz = ax * dy - ay * dx; l = (nx * p[0] + ny * 0.6 + nz * p[2] < 0 ? -1 : 1) * (hypot(nx, ny, nz) || 1); nx /= l; ny /= l; nz /= l;
          // It lies in clumps that part and curl one over another, and is pressed flat under the crate.
          const lock = noise(a * 11, tt * 8, 2) - 0.5, pressed = ramp(0.5, 0.2, abs(wrap(a - PI))) * ramp(0.55, 0.8, tt), lift = (0.3 + 0.45 * h3 + 0.5 * bell(tt, 0.16) + 0.5 * ramp(0.2, 0.9, noise(a * 9 + 40, tt * 7, 6))) * (1 - 0.85 * pressed), sway = lock * 3 + (h1 - 0.5) * 0.4;
          N[0] = nx; N[1] = ny; N[2] = nz; for (let c = 0; c < 3; c++) P[c] = p[c];
          D[0] = dx + nx * lift + ax * sway; D[1] = dy + ny * lift + ay * sway; D[2] = dz + nz * lift + az * sway; l = hypot(D[0], D[1], D[2]); D[0] /= l; D[1] /= l; D[2] /= l;
          tuft(F, P, N, D, (0.062 + 0.046 * h2) * (1 - 0.25 * bell(tt - 1, 0.2)) * (1 - 0.3 * pressed), wide * (0.7 + 0.7 * h3), 0.3, 0.16 + 1.15 * ramp(0.2, 0.85, noise(a * 13, tt * 10, 8)) + 0.25 * h2, h3);
        }
        if ((j & 3) === 0) yield* pause(slice);
      }
      // Its brooches: beaten silver, a rim and what is cut in each from the picture.
      const brooch = (name, x, y, z, r, ry, rx) => {
        const I = picture(name), sub = mold(), on = (u, v) => [0.5 + sin(u * TAU) * v * 0.475, 0.5 - cos(u * TAU) * v * 0.475];
        sheet(sub, q(84, 12), q(36, 5), (u, v) => { const a = u * TAU, d = r * v, [s, t] = on(u, v), cut = v < 0.84 ? lay(I, s, t) : 0; return [sin(a) * d, cos(a) * d, r * (0.1 + 0.12 * (1 - v * v) + 0.1 * bell(v - 0.92, 0.055) + 0.08 * cut - 0.3 * ramp(0.965, 1, v))]; }, { closed: true, from: [0, 0, -r], paint: (x0, y0, z0, e, out, u, v) => { const [s, t] = on(u, v), cut = v < 0.86 ? lay(I, s, t) : 0.85 * ramp(0.86, 0.91, v); put(out, 186, 176, 164, 0.1 + 1.0 * cut); tint(out, 90, 74, 60, 0.3 * noise(s * 30, t * 30, 1)); } });
        join(M, sub, x, y, z, rx, ry);
      };
      brooch("brooch0", -0.158, 1.566, 0.166, 0.047, -0.35, -0.2); brooch("brooch1", 0.158, 1.574, 0.166, 0.049, 0.35, -0.2);
      // Thongs that hang from them.
      if (fine) for (const [x, y, l] of [[-0.15, 1.52, 0.11], [-0.176, 1.52, 0.075], [0.172, 1.53, 0.09]]) { const z = 0.176; rod(B, [[x, y, z], [x + 0.004, y - l * 0.5, z + 0.007], [x - 0.003, y - l, z + 0.002]], (t) => 0.0036 + 0.0014 * bell(t - 0.8, 0.15), few, q(14), TAN); }
      yield* pause(slice);
    }
    // ---- what hangs at his belt, each piece made hanging from (0, 0, 0) ----
    // Set against his skirt at `a` round him, `y` up, `off` clear of it, leaning out as it does and `tilt` to a side.
    const hang = (M, sub, a, y, off, tilt = 0, lean = null) => { const p = y > 1.165 ? torso(a, y, 0.04 + off) : skirt(a, below(y), off), r = y > 1.165 ? p : skirt(a, below(y - 0.15), off); join(M, sub, p[0], y, p[2], -(lean ?? atan2(hypot(r[0], r[2]) - hypot(p[0], p[2]), 0.15)), a, tilt); };
    const turned = (M, L, rs, paint, x = 0, z = 0, seg = 16) => sheet(M, near ? seg : few + 1, near ? max(10, rs.length * 5) : fine ? rs.length * 2 : rs.length, (u, v) => { const a = u * TAU, g = v * (rs.length - 1), i = min(rs.length - 2, floor(g)), r = lerp(rs[i], rs[i + 1], smooth(g - i)) * (v === 0 || v === 1 ? 0.05 : 1); return [x + sin(a) * r, -L * v, z + cos(a) * r]; }, { paint, closed: true, from: [x, -L / 2, z] });
    // Leather goods: a bag `w` by `h` by `d`, its flap, seams and strap loops, and what is worked on it in silver.
    const bag = (S1, S2, w, h, d, tone, clasp) => {
      const C = hide(...tone), front = (x, y) => d * (1 - 0.18 * abs(x / w) ** 3 - 0.12 * abs(y / h) ** 3);
      block(S1, 0, -h, 0, w, h, d, 60, 0.34, (x, y, z, e, out) => { C(x, y, z, 1, out); const X = abs(x / w), Y = (y + h) / h; tint(out, 36, 20, 13, 0.75 * bell(X - 0.86, 0.035) * ramp(0, 0.01, z) + 0.6 * bell(Y + 0.86, 0.035) * ramp(0, 0.01, z)); tint(out, 205, 142, 92, 0.4 * bell(X - 0.76, 0.03) * ramp(0.3, 0.7, abs(((y * 90) % 1) + 0.5) * 2)); tint(out, 40, 22, 14, 0.5 * ramp(-0.5, -1, Y)); });
      // The flap: over its top and half way down its front, its edge bound.
      sheet(S1, q(40, 6), q(34, 5), (u, v) => { const x = (u * 2 - 1) * w * 1.03, down = h * (1.04 + 0.16 * (1 - (u * 2 - 1) ** 2)), t = v * (d * 1.5 + down), back = d * 1.5; if (t < back) return [x, 0.006 + 0.004 * sin(t / back * PI), -d * 0.72 + t]; const y = -(t - back); return [x, y + 0.006, front(x, y + h) + 0.005 + 0.012 * bell(y, 0.02) * 0 + 0.004 * (t - back) / down]; }, { from: [0, -h, -d], thick: 0.0045, paint: (x, y, z, e, out) => { C(x, y, z, 1, out); dull(out, 1.12); tint(out, 38, 21, 13, 0.8 * ramp(0.0045, 0.001, e)); tint(out, 214, 156, 102, 0.55 * bell(e - 0.008, 0.0016) * ramp(0.3, 0.7, abs((((x + y) * 90) % 1)) )); } });
      if (fine) for (const s of [-1, 1]) for (const y of [-0.05, -h * 1.9]) nail(S2, s * w * 0.84, y, front(w * 0.84, y + h) + 0.004, 0.0055, STEEL);
      if (!fine) return;
      if (clasp) {
        // A buckle on the flap, and under it a plate with a beast's face of silver wire.
        const z0 = d + 0.008; rod(S2, Array.from({ length: 11 }, (_, i) => { const a = i / 10 * TAU; return [sin(a) * 0.013, -h * 1.06 + cos(a) * 0.022, z0 + 0.003]; }), 0.0036, few, q(36), SILVER); rod(S2, [[0, -h * 1.06 + 0.02, z0 + 0.003], [0.002, -h * 1.06, z0 + 0.008], [0, -h * 1.06 - 0.032, z0 + 0.002]], 0.0034, few, 9, SILVER);
        for (const s of [-1, 1]) { rod(S2, [[0, -h * 1.34, z0], [s * 0.016, -h * 1.38, z0], [s * 0.022, -h * 1.5, z0], [s * 0.01, -h * 1.58, z0], [s * 0.004, -h * 1.5, z0], [s * 0.012, -h * 1.46, z0]], 0.0024, few, q(26), SILVER); rod(S2, [[0, -h * 1.66, z0], [s * 0.02, -h * 1.62, z0], [s * 0.026, -h * 1.74, z0], [0, -h * 1.84, z0]], 0.0022, few, q(20), SILVER); }
      } else {
        // Silver wire scrolled down its front.
        const z0 = d + 0.007; for (let i = 0; i < 3; i++) { const y = -h * (0.55 + i * 0.42), s = i & 1 ? -1 : 1, r = 0.02 - i * 0.002; rod(S2, Array.from({ length: 12 }, (_, k) => { const t = k / 11, a = t * TAU * 1.25 + 0.6, k2 = lerp(1, 0.32, t); return [s * sin(a) * r * k2, y + cos(a) * r * 1.35 * k2, z0 + 0.002]; }), 0.0028, few, q(34), SILVER); }
        rod(S2, [[0.012, -h * 0.42, z0], [-0.016, -h * 0.9, z0], [0.016, -h * 1.3, z0], [0, -h * 1.75, z0]], 0.0024, few, q(30), SILVER);
      }
    };
    // An awl or a knife in a turned haft, `L` long, its metal `paint`.
    const awl = (S1, S2, L, r, metal, cross) => {
      const cap = mold(), grip = mold(), foot = mold(); rod(S2, [[0, 0.012, 0], [0.006, 0.0, 0.002], [0, -0.012, 0]], 0.0042, few, 6, SILVER);
      turned(cap, L * 0.26, [0.4 * r, 1.15 * r, 0.8 * r, 1.2 * r, 0.9 * r, 1.05 * r], metal); join(S2, cap, 0, -0.008, 0); if (cross) { rod(S2, [[-0.026, -L * 0.17, 0.002], [0, -L * 0.2, 0.006], [0.026, -L * 0.17, 0.002]], (t) => 0.0058 + 0.0035 * abs(t * 2 - 1), few, q(16), metal); }
      turned(grip, L * 0.6, [0.85 * r, 1.08 * r, r, 1.12 * r, 0.95 * r, 0.9 * r], HAFT); join(S1, grip, 0, -L * 0.26, 0); if (fine) for (const t of [0.3, 0.58, 0.84]) hoop(S2, 0, -L * t, 0, r * 0.98, r * 0.98, 0.006, 0.0022, 0, 0, metal, 20);
      turned(foot, L * 0.16, [r, 0.95 * r, 0.6 * r, 0.12 * r], metal); join(S2, foot, 0, -L * 0.84, 0);
    };
    {
      const B = soft(trunk, "pelvis"), M = plate(trunk, "pelvis"), both = (make) => { const a = mold(), b = mold(); make(a, b); return [a, b]; }, set = ([a, b], ...where) => { if (a.verts.length) hang(B, a, ...where); if (b.verts.length) hang(M, b, ...where); };
      // Dark under his skirt, so nothing shows through.
      sheet(B, q(50, 10), q(14, 4), (u, v) => skirt(u * TAU, 0.86 * v, -0.028), { paint: (x, y, z, e, out) => { TROUSER(x, y, z, e, out); dull(out, 0.6); }, closed: true, from: [0, 0.9, 0] }); sheet(B, q(40, 8), 3, (u, v) => { const p = skirt(u * TAU, 0.86, -0.03); return [p[0] * (1 - v * 0.99), p[1] + 0.02 * v, p[2] * (1 - v * 0.99)]; }, { paint: (x, y, z, e, out) => { TROUSER(x, y, z, e, out); dull(out, 0.45); }, closed: true, from: [0, 1.2, 0] });
      // At his right: a flapped pouch, a long mallet and a chisel through a loop before it.
      set(both((a, b) => { bag(a, b, 0.05, 0.068, 0.036, [102, 68, 48], false); }), -0.98, 1.035, 0.042, -0.3);
      set(both((a, b) => { const h = mold(), k = mold(); turned(h, 0.27, [0.011, 0.017, 0.0145, 0.016, 0.0155, 0.018, 0.013], HAFT); join(a, h, 0, 0.02, 0); for (const y of [-0.02, -0.12, -0.2]) hoop(b, 0, y, 0, 0.0155, 0.0155, 0.012, 0.004, 0, 0, BRASS, 24); turned(k, 0.075, [0.015, 0.027, 0.029, 0.027, 0.016], PALE); join(a, k, 0, -0.235, 0); }), -0.56, 1.175, 0.09, -0.5);
      set(both((a, b) => { const h = mold(), k = mold(); turned(h, 0.1, [0.012, 0.017, 0.013, 0.016], DARKHIDE); join(a, h, 0, 0.03, 0); turned(k, 0.1, [0.014, 0.02, 0.023, 0.021, 0.014], STEEL); join(b, k, 0, -0.065, 0); }), -0.92, 1.2, 0.07, -0.32);
      // Before: a knife in gilt; past the red cloth a round-headed mallet, an awl, a steel, a wooden case, and his satchel on its strap.
      set(both((a, b) => awl(a, b, 0.32, 0.0125, BRASS, true)), -0.43, 1.135, 0.024, -0.08);
      set(both((a, b) => { ball(a, 0, -0.012, 0, 0.028, near ? 18 : 6, PALE); hoop(b, 0, -0.012, 0, 0.0275, 0.0275, 0.014, 0.004, 0, 0, SILVER, 30); hoop(b, 0, -0.046, 0, 0.012, 0.012, 0.018, 0.004, 0, 0, SILVER, 20); const h = mold(); turned(h, 0.2, [0.01, 0.0125, 0.011, 0.0135, 0.012, 0.015, 0.009], HAFT); join(a, h, 0, -0.05, 0); hoop(b, 0, -0.215, 0, 0.0132, 0.0132, 0.03, 0.002, 0, 0, STEEL, 18); }), 0.4, 1.125, 0.028, 0.02);
      set(both((a, b) => awl(a, b, 0.29, 0.0115, BRASS, false)), 0.6, 1.12, 0.026, 0.05);
      set(both((a, b) => { const k = mold(); turned(k, 0.14, [0.009, 0.0165, 0.018, 0.0175, 0.012], STEEL); join(b, k, 0, 0.0, 0); }), 0.76, 1.15, 0.04, 0.16);
      set(both((a, b) => { const k = mold(); turned(k, 0.165, [0.024, 0.0275, 0.0262, 0.0265, 0.0275, 0.0235], OAK); join(a, k, 0, 0.012, 0); for (const y of [0.0, -0.14]) hoop(a, 0, y, 0, 0.0268, 0.0268, 0.016, 0.0035, 0, 0, BROWN, 26); ball(b, 0, 0.018, 0, 0.012, few + 2, BRASS); }), 0.99, 1.185, 0.05, 0.3);
      set(both((a, b) => bag(a, b, 0.083, 0.094, 0.042, [114, 74, 50], true)), 0.94, 0.97, 0.05, 0.1, 0.1);
      { const p = torso(0.72, 1.2, 0.05), r = skirt(0.86, below(0.985), 0.07); sheet(B, fine ? 5 : 3, q(24, 4), (u, v) => [lerp(p[0], r[0], v) + (u - 0.5) * 0.024, lerp(p[1], 0.985, v), lerp(p[2], r[2], v) + 0.012 * sin(PI * v)], { paint: STRAPPED, from: [0, 1.1, 0], thick: 0.004 }); if (fine) for (const t of [0.35, 0.68]) rod(M, Array.from({ length: 9 }, (_, i) => { const a = i / 8 * TAU; return [lerp(p[0], r[0], t) + sin(a) * 0.016, lerp(p[1], 0.985, t) + cos(a) * 0.018, lerp(p[2], r[2], t) + 0.012 * sin(PI * t) + 0.005]; }), 0.003, few, q(24), BRASS); }
      // His hammer at his right side behind, head up in a loop, and a hatchet at his left.
      set(both((a, b) => { block(b, 0, 0.012, 0, 0.044, 0.026, 0.024, 22, 0.3, STEEL); const h = mold(); turned(h, 0.27, [0.013, 0.014, 0.0135, 0.015, 0.0145, 0.016, 0.012], HAFT); join(a, h, 0, 0.0, 0); sheet(a, q(24, 6), q(10), (u, v) => { const k = u * TAU, r = 0.021 - 0.003 * v; return [sin(k) * r * 1.5, -0.05 - 0.17 * v, cos(k) * r]; }, { paint: DARKHIDE, closed: true, thick: 0.003 }); }), -1.62, 1.12, 0.04, 0.05);
      // A coil of rope at his left hip.
      const ring = (M2, x, y, z, w, h, n, r, slant) => { for (let i = 0; i < n; i++) { const k = i / max(1, n - 1) - 0.5; rope(M2, Array.from({ length: 17 }, (_, j) => { const t = j / 16 * TAU, wide = w * (1 + 0.1 * hash(i, j & 15, 3)) * (0.62 + 0.38 * (0.5 - 0.5 * cos(t))); return [x + sin(t) * wide + slant[0] * k, y - h * (0.5 - 0.5 * cos(t)) * (1 + 0.05 * k * (i & 1 ? 1 : -1)) , z + slant[1] * k + 0.006 * sin(t * 2 + i)]; }), r); } };
      const coil = mold(); ring(coil, 0, 0, 0, 0.042, 0.3, fine ? 4 : 2, fine ? 0.0088 : 0.013, [0.02, 0.03]); hoop(coil, 0, -0.05, 0, 0.028, 0.03, 0.045, 0.008, 0, 0, HEMP, 20); hang(B, coil, 1.36, 1.13, 0.05, 0.1);
      yield* pause(slice);
    }
    // ---- what he carries on his back: the crate, what stands in it, and what is tied to it ----
    {
      const B = soft(trunk, "pack"), M = plate(trunk, "pack"), X0 = -0.17, X1 = 0.262, Z0 = -0.236, Z1 = -0.43, Y0 = 1.12, Y1 = 1.5, OUT = [0, 0, -1], SIDE = [1, 0, 0], shake = (i, k) => (hash(i, k, 77) - 0.5);
      const plank = (a, b, w, h, up, i, bend = 0) => beam(B, a, b, w, h, up, wood(lerp(98, 130, hash(i, 1, 5)), lerp(68, 88, hash(i, 1, 5)), lerp(48, 61, hash(i, 1, 5)), i * 7), bend);
      // Its posts and its rails, nailed, none quite true; the boards of its floor and of the chest inside it.
      const posts = [[X0 + 0.02, Z1], [X1 - 0.02, Z1], [X0 + 0.02, Z0], [X1 - 0.02, Z0]];
      posts.forEach(([x, z], i) => plank([x + 0.008 * shake(i, 1), Y0 - 0.01, z], [x + 0.014 * shake(i, 2) + (x > 0 ? 0.006 : -0.004), Y1 + 0.03 + 0.03 * hash(i, 3, 3), z], 0.04, 0.03, OUT, i));
      const rails = [1.455, 1.375, 1.272, 1.165];
      rails.forEach((y, i) => {
        const l = 0.02 * shake(i, 4), r = 0.026 * shake(i, 5); plank([X0 - 0.014, y + r, Z1 - 0.026], [X1 + 0.016, y + l, Z1 - 0.026], 0.041, 0.02, OUT, i + 10); plank([X0 + 0.004, y + l, Z0 + 0.022], [X1 - 0.004, y + r, Z0 + 0.022], 0.038, 0.014, OUT, i + 30);
        for (const s of [0, 1]) plank([s ? X1 + 0.012 : X0 - 0.012, y - 0.012 + r, Z0 + 0.01], [s ? X1 + 0.012 : X0 - 0.012, y - 0.012 + l, Z1 - 0.014], 0.038, 0.018, SIDE, i + 20 + s * 5);
        if (fine) for (const [x, yy] of [[X0 + 0.012, y + r], [X0 + 0.03, y + r - 0.01], [X1 - 0.014, y + l], [X1 - 0.03, y + l + 0.01]]) nail(M, x, yy, Z1 - 0.038, 0.0042);
      });
      for (let i = 0; i < 5; i++) { const z = lerp(Z0 - 0.02, Z1 + 0.02, i / 4); plank([X0, Y0 + 0.006, z], [X1, Y0 + 0.006, z], 0.042, 0.014, [0, 1, 0], i + 40); }
      for (let i = 0; i < 5; i++) { const x = lerp(X0 + 0.075, X1 - 0.075, i / 4); beam(B, [x, Y0 + 0.02, Z1 + 0.016], [x + 0.004 * shake(i, 8), Y1 - 0.018 - 0.026 * hash(i, 9, 1), Z1 + 0.016], 0.064, 0.02, OUT, i & 1 ? PALE : wood(156, 104, 66, i)); }
      beam(B, [0.05, Y0 + 0.02, -0.335], [0.05, Y1 - 0.07, -0.335], X1 - X0 - 0.09, 0.13, OUT, wood(60, 36, 22, 9));
      // Timber stood in it, a turned post, and two rolls of plans tied with red.
      const TIMBER = [[0.222, 1.735, -0.372, 0.05, 0.032, GREY, 0.016], [0.17, 1.655, -0.38, 0.046, 0.034, GREY, 0.012], [0.196, 1.61, -0.325, 0.052, 0.036, OAK, 0.02], [0.238, 1.66, -0.31, 0.034, 0.028, GREY, 0.018], [0.132, 1.6, -0.36, 0.03, 0.03, PALE, 0.006]];
      TIMBER.forEach(([x, y, z, w, h, paint, lean]) => beam(B, [x - 0.03, 1.3, z], [x + lean, y, z + 0.006], w, h, OUT, paint));
      beam(B, [-0.088, 1.3, -0.37], [-0.168, 1.668, -0.352], 0.058, 0.05, OUT, OAK); beam(B, [-0.055, 1.3, -0.3], [-0.112, 1.585, -0.29], 0.04, 0.03, OUT, GREY);
      sheet(B, near ? 22 : few + 3, near ? 26 : 4, (u, v) => { const a = u * TAU, r = (v === 0 || v === 1 ? 0.002 : 0.033) * (1 + 0.05 * sin(a * 5 + v * 4)); return [0.083 + 0.012 * v + sin(a) * r, lerp(1.32, 1.622, clamp(v * 1.04 - 0.02, 0, 1)), -0.362 + cos(a) * r]; }, { closed: true, paint: (x, y, z, e, out, u, v) => { OAK(x, y, z, e, out); tint(out, 214, 172, 124, 0.8 * ramp(0.955, 0.965, v)); } });
      roll(B, [0.0, 1.36, -0.358], [-0.052, 1.6, -0.36], 0.047, 2.6, 2); roll(B, [0.05, 1.3, -0.325], [0.028, 1.572, -0.318], 0.03, 2.4, 5);
      sheet(B, q(34, 6), 3, (u, v) => { const a = u * TAU, r = 0.0495, c = [-0.036, 1.52, -0.362]; return [c[0] + sin(a) * r, c[1] + (0.5 - v) * 0.018 + sin(a) * r * 0.2, c[2] + cos(a) * r]; }, { closed: true, from: [-0.036, 1.52, -0.362], paint: (x, y, z, e, out) => put(out, 132, 34, 28, 0.7 + 0.5 * noise(x * 90, y * 90, z * 90)) });
      if (fine) for (const s of [-1, 1]) rod(B, [[-0.036, 1.52, -0.414], [-0.036 + s * 0.02, 1.505, -0.422], [-0.036 + s * 0.03, 1.475, -0.418]], (t) => 0.004 * (1 - 0.5 * t), few, 8, (x, y, z, e, out) => put(out, 142, 38, 30, 0.9));
      // Roped round: two turns down its left, and one drawn across its top.
      const R = fine ? 0.0092 : 0.012, OUTER = Z1 - 0.045;
      for (const x of [0.118, 0.142]) rope(B, [[x, 1.1, Z1 + 0.05], [x + 0.002, 1.102, OUTER + 0.004], [x + 0.006 * shake(x * 1000, 1), 1.2, OUTER - 0.004], [x - 0.004, 1.32, OUTER - 0.006], [x + 0.004, 1.44, OUTER - 0.005], [x, 1.492, OUTER + 0.01], [x, 1.5, Z1 + 0.05]], R);
      rope(B, [[X1 + 0.03, 1.43, Z1 + 0.02], [X1 + 0.012, 1.436, OUTER + 0.006], [0.13, 1.452, OUTER - 0.006], [0.02, 1.488, OUTER - 0.002], [X0 + 0.02, 1.52, Z1 - 0.026], [X0 - 0.022, 1.515, Z1 + 0.03]], R); rope(B, [[0.13, 1.41, OUTER - 0.012], [0.03, 1.395, OUTER - 0.002], [X0 + 0.01, 1.418, OUTER - 0.002], [X0 - 0.03, 1.41, Z1 + 0.04]], R * 0.72);
      for (let i = 0; i < (fine ? 4 : 1); i++) rope(B, Array.from({ length: 9 }, (_, k) => { const a = k / 8 * TAU; return [0.13 + sin(a) * 0.024, 1.442 + i * 0.013 + 0.004 * cos(a), OUTER - 0.003 + cos(a) * 0.016]; }), R * 0.8);
      // On its side toward his right: rope looped from the post, a hammer hung in it, a shackle, and the great coil below.
      const hung = (x, y, z, w, h, n, r, k0 = 0.62) => { for (let i = 0; i < n; i++) { const k = i / max(1, n - 1) - 0.5; rope(B, Array.from({ length: 17 }, (_, j) => { const t = j / 16 * TAU, down = 0.5 - 0.5 * cos(t); return [x + sin(t) * w * (k0 + (1 - k0) * down) * (1 + 0.12 * k) + 0.012 * k, y - h * down * (1 + 0.1 * k), z - 0.034 * k * (0.3 + down) - 0.012 * down]; }), r); } };
      hung(-0.2, 1.52, -0.388, 0.026, 0.26, fine ? 3 : 1, R);
      { const h = mold(), k = mold(); turned(h, 0.165, [0.011, 0.0135, 0.0125, 0.0128, 0.0125], HAFT); join(B, h, -0.212, 1.372, -0.43, 0.05, 0, 0.04); sheet(k, near ? 40 : 8, near ? 24 : 5, (u, v) => { const a = u * TAU, c = v * 2 - 1, wide = 0.052 * abs(c) ** 0.8, r = 0.0235 - 0.0095 * bell(c, 0.42) + 0.006 * c * c; return [Math.sign(c) * wide, pow(sin(a), 0.7) * (v === 0 || v === 1 ? 0.003 : r * 1.15), pow(cos(a), 0.7) * (v === 0 || v === 1 ? 0.003 : r)]; }, { closed: true, from: [0, 0, 0], paint: STEEL }); join(M, k, -0.206, 1.222, -0.43, 0, 0, 0.12); }
      rope(B, [[-0.205, 1.2, -0.43], [-0.207, 1.15, -0.436], [-0.208, 1.1, -0.43]], R * 0.8);
      rod(M, Array.from({ length: 15 }, (_, i) => { const a = lerp(0.35, TAU - 0.35, i / 14); return [-0.208 + sin(a) * 0.032, 1.066 + cos(a) * 0.046, -0.425]; }), (t) => 0.0062 + 0.003 * bell(t - 0.5, 0.2), few + 1, q(40, 8), SILVER);
      hung(-0.21, 1.055, -0.372, 0.056, 0.25, fine ? 5 : 2, fine ? 0.0098 : 0.016, 0.42);
      // Under it: a satchel on its strap at his left, and an awl with gilt guards on a cord.
      { const a = mold(), b = mold(); bag(a, b, 0.076, 0.098, 0.036, [102, 66, 48], false); join(B, a, 0.232, 1.03, -0.392, 0.1, PI, -0.2); join(M, b, 0.232, 1.03, -0.392, 0.1, PI, -0.2);
        beam(B, [0.182, 1.135, -0.375], [0.214, 1.02, -0.388], 0.054, 0.016, OUT, (x, y, z, e, out, u, v) => TAN(x, y, z, 1, out)); }
      { const a = mold(), b = mold(); awl(a, b, 0.27, 0.0135, BRASS, true); join(B, a, -0.07, 1.085, -0.37, 0.06, PI, 0.03); join(M, b, -0.07, 1.085, -0.37, 0.06, PI, 0.03); rope(B, [[-0.07, 1.14, -0.4], [-0.071, 1.085, -0.372]], 0.005); }
      yield* pause(slice);
    }
    // ---- his cloth: the panels of his skirt, the red cloth before, the cloak and its torn lining ----
    // `stir` holds for each point how far it swings, which way, and where in the wave it is.
    const stir = [];
    {
      const M = soft(trunk, "cloth"); let from = 0;
      const swing = (top, long, far, power, phase) => { for (let i = from; i < points(M); i++) { const x = M.verts[i * 3], y = M.verts[i * 3 + 1], z = M.verts[i * 3 + 2], t = clamp((top - y) / long, 0, 1.2), l = hypot(x, z) || 1, w = far * t ** power, k = phase(x, y, z, t); stir.push(x / l * w, z / l * w, sin(k), cos(k), t); } from = points(M); };
      const TRIM = { edge: 0.034, line: 0.041, band: 0.092 };
      // The foot of a cloth, `d` over its hem and `s` along it: a pale edge stitched down, and knotwork over that.
      const hemmed = (out, d, s, n, k = 1) => {
        if (d < TRIM.line + TRIM.band) { const t = (d - TRIM.line) / TRIM.band; if (t > 0) tint(out, CREAM[0], CREAM[1], CREAM[2], k * 0.94 * plait(s / TRIM.band, t)); }
        if (d < TRIM.edge) { put(out, 190, 160, 130, 0.7 + 0.36 * n); tint(out, 60, 42, 32, 0.8 * bell(d - TRIM.edge * 0.62, 0.0026) * ramp(0.35, 0.6, abs(((s * 42) % 1 + 1) % 1 - 0.5) * 2)); tint(out, 104, 74, 54, 0.6 * ramp(0.55, 0.8, noise(s * 40, d * 60, 7))); } else if (d < TRIM.line) dull(out, 0.45);
      };
      const PANELS = [{ a0: -0.5, a1: 0.3, foot: 0.478, off: -0.011, n: 64 }, { a0: 1.62, a1: TAU - 1.7, foot: 0.54, off: -0.012, n: 90 }, { a0: -1.98, a1: -0.255, foot: 0.585, off: 0.004, n: 120, trim: 1 }, { a0: 0.2, a1: 1.95, foot: 0.535, off: 0.004, n: 120, trim: -1 }];
      for (const p of PANELS) {
        const span = (u) => lerp(p.a0, p.a1, u), foot = (u) => p.foot + 0.05 * (p.trim ? (p.trim > 0 ? 1 - u : -(1 - u) * 0.3) : 0) + 0.006 * noise(u * 9, p.n, 1), torn = (u) => 0.012 * ramp(0.62, 0.8, noise(u * p.n * 0.4, 3, p.n)) + 0.003 * noise(u * p.n, 1, 2);
        const at2 = (u, v, g = 0) => { const y = lerp(1.17, foot(u), v) + torn(u) * ramp(0.965, 1, v), q2 = skirt(span(u), below(y), p.off + g); q2[1] = y; return q2; };
        for (const inward of [false, true]) for (const low of inward ? [2] : [0, 1]) sheet(M, inward ? q(p.n * 0.5, 5) : q(low ? p.n * 1.3 : p.n * 0.7, 6), inward ? q(20, 3) : q(low ? 46 : 20, low ? 5 : 3), (u, v) => at2(u, low === 2 ? v : low ? lerp(0.72, 1, v) : 0.74 * v, inward ? -0.013 : low ? 0 : -0.0012 * ramp(0.96, 1, v)), { from: [0, 0.8, 0], inward, paint: (x, y, z, e, out, u) => {
          const a = span(u), lit = 0.5 + 0.5 * FOLD(a) * ramp(1.15, 0.8, y); wool(out, x, y, z, 0.3 + 0.62 * lit); if (inward) { dull(out, 0.4); return; }
          const s = a * 0.31, d = y - foot(u) - 0.004; hemmed(out, d, s, noise(x * 90, y * 90, z * 90)); dull(out, 0.68 + 0.4 * lit);
          // Down the edge of a front panel, a worn braid of gold; brass studs on the one between.
          if (p.trim) { const c = (p.trim > 0 ? 1 - u : u) * (p.a1 - p.a0) * 0.24; if (d > TRIM.line) { tint(out, 164, 112, 64, 0.85 * bell(c - 0.007, 0.0028) * ramp(0.3, 0.6, noise(1, y * 60, 3))); tint(out, 150, 100, 62, 0.6 * bell(c - 0.026, 0.004) * ramp(0.52, 0.7, noise(c * 90, y * 46, 8))); } }
          tint(out, 156, 102, 64, 0.8 * ramp(0.7, 0.82, noise(a * 18, y * 8, 21)) * ramp(0.55, 0.7, noise(a * 60, y * 40, 22)));
        } });
        swing(1.15, 0.62, 0.01, 1.5, (x, y, z, t) => 2.6 * t + 2.2 * atan2(x, z));
      }

      yield* pause(slice);
      // The red cloth, a darker one under its left edge, its knot at the foot.
      const KNOT = picture("knot"), RED = (u, w) => 0.5 + 0.5 * sin(u * 13 + 1.1 + 0.9 * w);
      for (const [cx, w0, w1, foot, off, dim] of [[0.118, 0.05, 0.085, 0.565, 0.012, 0.52], [0.043, 0.128, 0.168, 0.548, 0.021, 1]]) {
        const across = (u, V) => cx + (u - 0.5) * lerp(w0, w1, V) + 0.01 * V, low = (u) => foot + 0.008 * noise(u * 14, off * 99, 2) + (dim < 1 ? 0.01 * noise(u * 40, 3, 1) : 0);
        const at3 = (u, v, g) => { const y = lerp(1.158, low(u), v), x = across(u, v), V = below(y), W = lerp(0.182, 0.392, V ** 0.8), a = Math.asin(clamp(x / W, -0.95, 0.95)); return [x, y, skirt(a, V)[2] + off + g + 0.006 * ramp(0, 0.2, v) * (RED(u, v) - 0.5) * 2 * (1 - 0.6 * v)]; };
        for (const inward of [false, true]) sheet(M, inward ? 6 : q(dim < 1 ? 22 : 56, 4), inward ? q(12, 3) : q(dim < 1 ? 40 : 150, 6), (u, v) => at3(u, v, inward ? -0.003 : 0), { from: [cx, 0.85, -0.3], inward, paint: (x, y, z, e, out, u, v) => {
          const n = noise(x * 100, y * 80, z * 100), lit = RED(u, v); put(out, 122, 56, 50, dim * (0.62 + 0.36 * lit * (1 - 0.5 * v) + 0.16 * n + 0.14 * v)); if (inward) { dull(out, 0.4); return; }
          tint(out, 46, 16, 16, 0.75 * ramp(0.45, 0, v) * ramp(0.35, 0.05, lit)); tint(out, 84, 34, 28, 0.5 * ramp(0.62, 0.8, noise(x * 40, y * 22, 6)));
          const edge = min(u, 1 - u) * lerp(w0, w1, v); tint(out, 176, 112, 82, 0.6 * bell(edge - 0.007, 0.002) * ramp(0.3, 0.6, abs(((y * 60) % 1) - 0.5) * 2)); tint(out, 70, 24, 22, 0.7 * ramp(0.004, 0.0005, edge));
          if (dim === 1) { const s = 0.5 + (u - 0.5) * lerp(w0, w1, v) / 0.098, t = (0.755 - y) / 0.16; tint(out, 200, 150, 112, 0.92 * lay(KNOT, s, t)); }
        } });
        swing(1.15, 0.6, 0.013, 1.4, (x, y, z, t) => 2.2 * t + 3 * x);
      }
      yield* pause(slice);
      // The cloak: folded wool, his ship on its back, knotwork over a pale edge, and torn and faded below that.
      const SHIP = picture("ship"), ragged = (u) => 0.016 * ramp(0.5, 0.75, noise(u * 34, 2, 6)) + 0.012 * ramp(0.6, 0.72, noise(u * 90, 5, 6)), long = 1.34;
      const cloakAt = (u, v, g = 0) => { const p = cloak(u, v, g); p[1] += ragged(u) * ramp(0.97, 1, v); return p; };
      for (const [nu, nv, r0, r1] of [[q(130, 14), q(22, 3), 0, 0.37], [q(190, 14), q(86, 4), 0.36, 0.85], [q(290, 14), q(52, 5), 0.84, 1]]) sheet(M, nu, nv, (c, r) => cloakAt(r1 < 0.9 ? column(c) : c, lerp(r0, r1, r), r1 < 0.9 ? -0.0012 * ramp(r1 - 0.012, r1, lerp(r0, r1, r)) : 0), { from: [0, 1, 0.1], paint: (x, y, z, e, out, c, r) => {
        const u = r1 < 0.9 ? column(c) : c, v = lerp(r0, r1, r), fold = 0.5 + 0.5 * PLEAT(u) * flat(u), lit = lerp(0.62, fold, ramp(0.02, 0.4, v) * 0.85); wool(out, x, y, z, 0.22 + 0.66 * lit, 0.75);
        // Worn brown along the folds, and in one long stain.
        tint(out, 122, 78, 54, 0.62 * ramp(0.55, 0.75, noise(u * 60, y * 5, 31)) * ramp(0.5, 0.72, noise(u * 170, y * 26, 32)) * ramp(0.3, 0.55, v)); tint(out, 70, 42, 32, 0.8 * bell(u - 0.655, 0.013) * ramp(0.45, 0.6, v));
        const d = y - HEM(u) - 0.024, n = noise(x * 90, y * 90, z * 90);
        // Small tongues of old colour over the band.
        tint(out, 176, 116, 74, 0.85 * ramp(0.62, 0.68, noise(u * 46, 7, 3)) * ramp(0.03, 0.0, abs(d - 0.158) + 1.6 * abs(((u * 46) % 1) - 0.5) / 46 * long));
        if (d > 0) hemmed(out, d, u * long, n); else { tint(out, 150, 88, 62, 0.75 * ramp(0.42, 0.6, noise(u * 70, d * 60, 12))); dull(out, 0.9); }
        dull(out, 0.66 + 0.42 * lit);
        const ship = lay(SHIP, (0.19 - x) / 0.29, (1.0 - y) / 0.463); if (ship && z < 0) tint(out, 184, 152, 122, 0.95 * ship * (0.8 + 0.25 * n));
      } });
      sheet(M, q(90, 8), q(40, 5), (u, v) => cloakAt(u, v, lerp(-0.001, -0.012, ramp(0, 0.025, min(u, 1 - u)))), { from: [0, 1, 0.1], inward: true, paint: (x, y, z, e, out, u, v) => { const n = noise(u * 40, y * 5, 3); put(out, 66, 42, 32, 0.45 + 0.4 * n + 0.2 * noise(x * 60, y * 60, z * 60)); } });
      swing(1.5, 1.15, 0.03, 1.7, (x, y, z, t) => 3.6 * t + 1.6 * atan2(x, -z));
      // Its brown lining, hanging lower behind his legs in torn strips.
      const strip = (u) => 0.255 + 0.05 * noise(floor(u * 7) * 3, 2, 9) + 0.028 * ramp(0.5, 0.7, noise(u * 50, 5, 9));
      for (const inward of [false, true]) sheet(M, q(84, 9), q(30, 4), (u, v) => { const a = lerp(PI - 0.62, PI + 0.72, u), y = lerp(0.95, strip(u), v), g = 0.012 * sin(u * 44) * v; return [sin(a) * (lerp(0.27, 0.37, v) + g), y, -0.022 + cos(a) * (lerp(0.215, 0.262, v) + g)]; }, { from: [0, 0.6, 0.1], inward, paint: (x, y, z, e, out, u, v) => { const n = noise(u * 24, y * 4, 5), f = noise(u * 120, y * 12, 5); put(out, 92, 58, 42, 0.5 + 0.4 * n + 0.3 * f); tint(out, 20, 12, 9, 0.8 * ramp(0.06, 0.02, abs(((u * 7) % 1 + 1) % 1 - 0.5 + 0.44))); } });
      swing(1.2, 0.95, 0.018, 1.5, (x, y, z, t) => 3 * t + 5 * x);
      yield* pause(slice);
    }
    // ---- a leg: dark trousers gathered into a tall boot under a cuff of fur, bound crosswise ----
    {
      const T = soft(leg, "thigh"), B = soft(leg, "shin"), M = plate(leg, "shin"), F = soft(leg, "foot");
      const RUMPLE = (a, y) => 0.012 * sin(y * 70 + 3 * sin(a * 2) + 2 * noise(a * 2, y * 9, 3)) * noise(sin(a) * 3 + 4, y * 14, cos(a) * 3);
      sheet(T, q(50, 7), q(60, 5), (u, v) => { const a = u * TAU, y = lerp(1.06, 0.5, v), r = lerp(0.1, 0.078, v) + RUMPLE(a, y) * 0.7; return [sin(a) * r, y, cos(a) * r]; }, { paint: TROUSER, closed: true, from: [0, 0.75, 0] });
      sheet(B, q(50, 7), q(30, 4), (u, v) => { const a = u * TAU, y = lerp(0.6, 0.42, v), r = 0.079 + 0.018 * bell(y - 0.49, 0.03) + RUMPLE(a, y) * 1.2; return [sin(a) * r, y, cos(a) * r]; }, { paint: TROUSER, closed: true, from: [0, 0.5, 0] });
      const calf = curve([[0.08, 0.062], [0.16, 0.06], [0.26, 0.066], [0.38, 0.078], [0.46, 0.08]]);
      sheet(B, q(56, 8), q(72, 6), (u, v) => { const a = u * TAU, y = lerp(0.47, 0.085, v), r = calf(y) + 0.0045 * sin(y * 78 + 2 * sin(a + 1)) * (0.4 + noise(sin(a) * 4, y * 12, cos(a) * 4)) + 0.007 * bell(y - 0.17, 0.02); return [sin(a) * r, y, cos(a) * (r + 0.004) - (cos(a) < 0 ? 0.012 * ramp(0.2, 0.36, y) : 0)]; }, { paint: (x, y, z, e, out) => { BOOT(x, y, z, 1, out); dull(out, 0.72 + 0.34 * (0.5 + 0.5 * sin(y * 78 + 2 * sin(atan2(x, z) + 1)))); }, closed: true });
      // Thongs wound crosswise up it, a stud where they cross before.
      const LACE = hide(142, 92, 54);
      for (let i = 0; i < 4; i++) { const y = 0.388 - i * 0.066, r = calf(y) + 0.004; for (const s of [-1, 1]) hoop(B, 0, y, -0.003, r, r + 0.006, 0.0135, 0.0065, s * 0.034, PI / 2, LACE, 44); if (fine) { ball(M, 0, y, r + 0.012, 0.0085, few + 3, BRASS); ball(M, 0.002, y, -r - 0.012, 0.007, few + 2, BRASS); } }
      cuff(B, 0.448, 0.086, 0.026, 760, 0.054, 1.0); cuff(B, 0.208, 0.066, 0.01, 220, 0.034, 0.8);
      // The foot: a thick sole with a heel to it, a cap sewn down the middle, straps over the arch.
      const along = (z) => clamp((z + 0.08) / 0.31, 0, 1);
      const sole = (z) => { const t = along(z); return (0.055 + 0.024 * sin(PI * clamp(t * 1.05 - 0.02, 0, 1)) + 0.008 * ramp(0.5, 0.75, t)) * (1 - 0.45 * ramp(0.88, 1, t) ** 2) * sqrt(max(0.02, 1 - max(0, 1 - t / 0.15) ** 2)); };
      const top = (z) => { const t = along(z); return lerp(0.15, 0.078, ramp(0.24, 0.74, t)) * (1 - 0.36 * ramp(0.9, 1, t)) + 0.009 * bell(t - 0.86, 0.1); };
      const upper = (z, a, g) => { const c = cos(a), h = top(z); return [pow(sin(a), 0.75) * (sole(z) + g), max(0.026, 0.036 + c * (c > 0 ? h - 0.036 + g : 0.012)), z]; };
      sheet(F, q(60, 8), q(74, 7), (u, v) => { const a = u * TAU, z = lerp(-0.08, 0.232, v - 0.06 * sin(v * TAU) / TAU * ramp(0.5, 0, v) - 0.03 * bell(v - 0.06, 0.03)), seam = 0.0045 * bell(wrap(a), 0.07) * ramp(0.62, 0.68, along(z)), cap = 0.004 * ramp(0.63, 0.645, along(z)); return upper(z, a, v === 0 || v === 1 ? -0.035 : cap - seam + 0.002 * noise(a * 3, z * 40, 1)); }, { closed: true, paint: (x, y, z, e, out, u) => {
        BOOT(x, y, z, 1, out); const a = wrap(u * TAU), t = along(z); tint(out, 150, 108, 84, 0.55 * ramp(0.62, 0.68, t) * ramp(0.35, 0.75, noise(x * 40, y * 40, z * 40) + 0.3 * cos(a))); tint(out, 26, 15, 11, 0.85 * ramp(0.62, 0.68, t) * bell(a, 0.045)); tint(out, 28, 17, 12, 0.8 * bell(t - 0.632, 0.007)); tint(out, 28, 17, 12, 0.5 * ramp(0.045, 0.036, y));
      } });
      sheet(F, q(44, 10), q(6, 3), (u, v) => { const a = u * TAU, c = cos(a), z = 0.076 + c * 0.165, w = sole(clamp(z, -0.075, 0.22)) + 0.0085, k = v < 0.02 || v > 0.98 ? 0.92 : 1; return [Math.sign(sin(a)) * min(abs(sin(a)) * 0.15, w) * k, 0.036 * (1 - v) + 0.001 + (z > 0.0 && z < 0.055 ? 0.006 * v : 0), 0.076 + c * 0.165 * k]; }, { closed: true, paint: (x, y, z, e, out, u, v) => { BOOT(x, y, z, 1, out); tint(out, 128, 94, 74, 0.55); tint(out, 30, 18, 13, 0.7 * ramp(0.22, 0.05, v) + 0.7 * bell(((u * 34) % 1) - 0.5, 0.09) * ramp(0.4, 0.6, v)); } });
      for (const [z, w, k] of [[0.02, 0.017, 1], [0.062, 0.017, -1], [0.1, 0.016, 1]]) sheet(F, q(34, 6), fine ? 5 : 3, (u, v) => { const a = lerp(-1.75, 1.75, u); return upper(z + (v - 0.5) * w + k * 0.02 * sin(a), a, 0.002 + 0.0065 * sin(PI * v) ** 0.5); }, { paint: LACE, from: [0, 0.02, z] });
      if (fine) for (const s of [-1, 1]) for (const z of [0.04, 0.082]) { const p = upper(z, s * 0.5, 0.009); ball(F, p[0], p[1], p[2], 0.0052, few + 1, BRASS); }
      yield* pause(slice);
    }
    // ---- an arm: a short blue sleeve, linen under it rolled above the elbow, a bracer buckled and laced ----
    {
      const A = soft(arm, "upperArm"), F = soft(arm, "forearm"), G = plate(arm, "forearm");
      const crumple = (a, y, k) => k * (sin(y * 85 + 3.5 * sin(a) + 5 * noise(sin(a) * 2 + 3, y * 7, cos(a) * 2)) * 0.6 + noise(sin(a) * 5 + 3, y * 34, cos(a) * 5) - 0.3);
      const cap = (y) => sqrt(max(0.02, 1 - ramp(1.5, 1.585, y) ** 2));
      sheet(A, q(64, 8), q(44, 6), (u, v) => { const a = u * TAU, y = lerp(1.585, 1.318 + 0.012 * sin(a * 3), v), r = lerp(0.082, 0.092, ramp(1.45, 1.33, y)) * cap(y) + 0.006 * sin(a * 6 + 1) * ramp(1.42, 1.32, y); return [sin(a) * r, y, cos(a) * r]; }, { closed: true, from: [0, 1.42, 0], thick: 0.006, paint: (x, y, z, e, out, u) => {
        const a = u * TAU, d = y - 1.318 - 0.012 * sin(a * 3); wool(out, x, y, z, 0.6 + 0.3 * sin(a * 6 + 1)); const t = (d - 0.008) / 0.05; if (t > 0 && t < 1) tint(out, 168, 126, 86, 0.75 * plait(a * 1.75, t)); tint(out, 172, 134, 96, 0.8 * bell(d - 0.004, 0.003));
      } });
      // Its knotwork, on a band of its own over the foot of the sleeve.
      if (near) sheet(A, 190, 26, (u, v) => { const a = u * TAU, y = lerp(1.384, 1.3165, v) + 0.012 * sin(a * 3), r = lerp(0.082, 0.092, ramp(1.45, 1.33, y)) + 0.006 * sin(a * 6 + 1) * ramp(1.42, 1.32, y) + 0.0022 * ramp(0, 0.08, v); return [sin(a) * r, y, cos(a) * r]; }, { closed: true, from: [0, 1.35, 0], paint: (x, y, z, e, out, u, v) => { const a = u * TAU; wool(out, x, y, z, 0.6 + 0.3 * sin(a * 6 + 1)); const t = 1.02 - v * 1.14; if (t > 0 && t < 1) tint(out, 176, 146, 116, 0.85 * plait(a * 1.75, t)); tint(out, 172, 134, 96, 0.8 * bell(v - 0.95, 0.03)); } });
      sheet(A, q(64, 8), q(60, 6), (u, v) => { const a = u * TAU, y = lerp(1.37, 1.165, v), r = lerp(0.07, 0.076, sin(PI * v)) * sqrt(max(0.05, 1 - ramp(0.82, 1, v) ** 2 * 0.7)) + crumple(a, y, 0.0075) * ramp(1.36, 1.3, y); return [sin(a) * r, y, cos(a) * r]; }, { closed: true, from: [0, 1.25, 0], paint: (x, y, z, e, out, u) => { LINEN(x, y, z, 1, out); dull(out, 0.82 + 24 * crumple(u * TAU, y, 0.0075)); } });
      sheet(F, q(70, 8), q(60, 6), (u, v) => { const a = u * TAU, b = v * PI, y = 1.176 + cos(b) * 0.066, r = sin(b) ** 0.6 * (0.077 + 0.006 * bell(y - 1.135, 0.02)) + crumple(a, y, 0.009) * sin(b); return [sin(a) * r, y, cos(a) * r]; }, { closed: true, from: [0, 1.17, 0], paint: (x, y, z, e, out, u) => { LINEN(x, y, z, 1, out); dull(out, 0.8 + 24 * crumple(u * TAU, y, 0.009)); } });
      const brace = curve([[0.9, 0.0435], [0.96, 0.0475], [1.04, 0.058], [1.13, 0.0715]]);
      sheet(F, q(76, 8), q(80, 6), (u, v) => { const a = u * TAU, y = lerp(1.137 + 0.012 * cos(a), 0.926, v), panel = 0.0022 * ramp(0.03, 0.1, abs(((a / TAU * 6) % 1 + 1) % 1 - 0.5)), r = brace(y) + panel + 0.0045 * bell(v, 0.05) + 0.0025 * noise(a * 3, y * 40, 2); return [sin(a) * r, y, cos(a) * r]; }, { closed: true, thick: 0.006, paint: (x, y, z, e, out, u, v) => { BROWN(x, y, z, e, out); const c = abs(((u * 6) % 1 + 1) % 1 - 0.5); tint(out, 28, 16, 11, 0.8 * ramp(0.05, 0.015, c)); tint(out, 176, 118, 74, 0.35 * bell(c - 0.1, 0.02)); } });
      // Its bands and buckles, and the lacing down it.
      for (const [y, w, paint] of [[1.106, 0.026, TAN], [1.0, 0.015, ASH], [0.958, 0.024, ASH]]) { hoop(F, 0, y, 0, brace(y) + 0.003, brace(y) + 0.003, w, 0.0062, 0.005, y * 40, paint, 44); if (fine) for (const a of [0.35, 2.4, -2.1]) ball(G, sin(a) * (brace(y) + 0.009), y, cos(a) * (brace(y) + 0.009), 0.0052, few + 1, BRASS); }
      if (fine) { const y = 1.106, r = brace(y) + 0.013; rod(G, Array.from({ length: 9 }, (_, i) => { const a = i / 8 * TAU, b = 0.75 + sin(a) * 0.2; return [sin(b) * r, y + cos(a) * 0.017, cos(b) * r]; }), 0.0034, few, q(26), SILVER); for (let i = 0; i < 4; i++) for (const s of [-1, 1]) rod(F, [-0.55, 0, 0.55].map((b, k) => { const Y = 1.08 - i * 0.022 + s * (k - 1) * 0.013, R2 = brace(Y) + 0.0055; return [sin(b) * R2, Y, cos(b) * R2]; }), 0.0024, 4, q(12), DARKHIDE); }
      sheet(F, q(44, 7), q(18, 4), (u, v) => { const a = u * TAU, y = lerp(0.936, 0.89, v), r = 0.0425 - 0.004 * v + 0.0025 * sin(v * 20 + a); return [sin(a) * r, y, cos(a) * r * 1.06]; }, { paint: ASH, closed: true, from: [0, 0.91, 0], thick: 0.004 });
      yield* pause(slice);
    }
    // ---- his hands: the fist round his plans, thickened from Frey's; the open one cast from rounded bones ----
    {
      const LIVE = (x, y, z, nx, ny, nz, out) => { SKIN(x, y, z, 1, out); tint(out, 160, 82, 58, 0.4 * ramp(0.2, 0.9, noise(x * 60, y * 60, z * 60))); };
      pour(soft(hand, "fist"), meshOf("hand" + level, (p) => { p[0] *= 1.16; p[1] = 1 + (p[1] - 1) * 1.2; p[2] *= 1.12; }), LIVE);
      // The open hand hangs from its wrist at (0, 1, 0): its back toward +x, its thumb toward +z.
      const M = soft(hand, "palm"), BONES = [], bone = (ax, ay, az, bx, by, bz, ra, rb, k) => BONES.push([ax, ay, az, bx - ax, by - ay, bz - az, ra, rb, k]);
      bone(0, 0.03, 0, 0, -0.012, 0, 0.0245, 0.022, 0.012); bone(0.002, -0.02, -0.014, 0.003, -0.066, -0.021, 0.0165, 0.0135, 0.014); bone(0.002, -0.02, 0.0, 0.004, -0.072, -0.004, 0.0165, 0.0135, 0.014); bone(0.002, -0.02, 0.012, 0.003, -0.071, 0.014, 0.0168, 0.0135, 0.014); bone(-0.007, -0.012, 0.012, -0.006, -0.038, 0.027, 0.0165, 0.0145, 0.014); bone(-0.006, -0.02, -0.017, -0.004, -0.052, -0.022, 0.0135, 0.0115, 0.014);
      const TIPS = [], finger = (z, y, spread, l, r, bend) => { let px = 0.004, py = y, pz = z, a = bend * 0.4; for (let k = 0; k < 3; k++) { const L = l * [0.43, 0.32, 0.25][k], nx = px - sin(a) * L, ny = py - cos(a) * L, nz = pz + spread * L; bone(px, py, pz, nx, ny, nz, r * [1.04, 0.98, 0.93][k], r * [0.96, 0.92, 0.8][k], k ? 0.003 : 0.0065); px = nx; py = ny; pz = nz; a += bend * [0.9, 0.6, 0][k]; } TIPS.push([px, py, pz, a]); };
      finger(0.0215, -0.066, 0.13, 0.071, 0.0104, 0.2); finger(0.0065, -0.071, 0.04, 0.079, 0.0106, 0.16); finger(-0.0085, -0.068, -0.05, 0.073, 0.0101, 0.2); finger(-0.0225, -0.06, -0.16, 0.058, 0.009, 0.26);
      bone(-0.008, -0.03, 0.028, -0.011, -0.058, 0.0465, 0.0142, 0.0122, 0.008); bone(-0.011, -0.058, 0.0465, -0.01, -0.084, 0.0555, 0.0118, 0.0088, 0.003); TIPS.push([-0.01, -0.084, 0.0555, 0]);
      const flesh = (x, y, z) => { let d = 1; for (const [ax, ay, az, dx, dy, dz, ra, rb, k] of BONES) { const px = x - ax, py = y - ay, pz = z - az, t = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1), qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t, e = sqrt(qx * qx + qy * qy + qz * qz) - lerp(ra, rb, t), h = clamp(0.5 + 0.5 * (d - e) / k, 0, 1); d = lerp(d, e, h) - k * h * (1 - h); } return d; };
      yield* cast(M, flesh, [-0.052, -0.166, -0.054], [0.034, 0.036, 0.078], near ? 0.0026 : fine ? 0.0046 : 0.0085, (x, y, z, nx, ny, nz, out) => {
        LIVE(x, y, z, nx, ny, nz, out); if (nx < -0.2) tint(out, 214, 132, 100, 0.4);
        // Knuckles, the creases of his palm, his nails.
        for (const [ax, ay, az, dx, dy, dz, ra, , k] of BONES) if (k < 0.004) { const d = hypot(x - ax, y - ay, z - az); if (d < ra * 1.7) tint(out, 146, 70, 50, 0.5 * bell(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / hypot(dx, dy, dz), 0.0022)); }
        if (nx < -0.3 && y < -0.01) for (const [y0, k, z0] of [[-0.058, 0.35, 0], [-0.045, -0.3, 0.004]]) tint(out, 128, 60, 44, 0.34 * bell(y - y0 - k * (z - z0) - 9 * (z - z0) ** 2, 0.002) * ramp(0.026, 0.012, abs(z)));
        for (const [tx, ty, tz, a] of TIPS) if (nx > 0.35) { const v = hypot((y - ty - 0.001) * 0.8, (z - tz) * 1.15); tint(out, 206, 154, 126, 0.7 * ramp(0.0068, 0.0052, v)); tint(out, 116, 58, 42, 0.5 * bell(v - 0.0072, 0.0011)); }
      });
      for (let i = 1; i < M.verts.length; i += 3) M.verts[i] += 1;
      yield* pause(slice);
    }
    // ---- his plans, about the middle of what his fist holds: two rolls through it, and the ship's drawing hung from his thumb ----
    {
      const B = soft(held, "plans"), D = [-0.69, 0.6, 0.3], along = (t, x = 0, y = 0, z = 0) => [D[0] * t + x, 1 + D[1] * t + y, D[2] * t + z];
      roll(B, along(-0.1), along(0.29), 0.0245, 2.4, 11); roll(B, along(-0.04, 0.024, 0.044, 0.012), along(0.31, 0.024, 0.044, 0.012), 0.031, 2.6, 15);
      // The sheet: `s` across it, past its left edge curling back behind; `t` down it.
      const W = 0.27, H = 0.37, C = 0.022, cs = cos(0.3), sn = sin(0.3), leaf = (s, t) => {
        let x, z; const arc = PI * C / W;
        if (s >= 0) { x = s * W; z = 0.012 * sin(s * 3 + t * 2) - 0.02 * t * t * (1 - s); } else if (s > -arc) { const g = -s / arc * PI; x = -sin(g) * C; z = -C + cos(g) * C - 0.02 * t * t; } else { x = (-s - arc) * W; z = -2 * C - 0.02 * t * t - 0.03 * t; }
        const back = s < 0 ? 1 : 0, y = -t * H * (back ? 1.06 : 1) + 0.05 * (max(0, s)) - 0.012 * bell(t - 1, 0.1) * noise(s * 9, 3, 1); x += -0.1 * t * back * ramp(-0.02, -0.3, s);
        // Aslant, and turned to look forward and out from him.
        const X0 = x - 0.15, X = X0 * 0.97 - y * 0.22, Y = y * 0.97 + X0 * 0.22, Z = z + 0.036; return [X * cs - Z * sn * 0.6, 1 + Y + 0.02, X * sn * 0.7 + Z * cs];
      };
      const S0 = -0.72, over = (u) => u < 0.26 ? lerp(S0, 0, u / 0.26) : (u - 0.26) / 0.74;
      for (const inward of [false, true]) sheet(B, inward ? q(60, 8) : q(130, 14), inward ? q(20, 4) : q(104, 8), (u, v) => leaf(over(u), v), { from: [0.1, 0.85, inward ? -0.6 : -0.6], inward, paint: (x, y, z, e, out, u, v) => {
        const s = over(u); PAPER(x, y, z, e, out); if (s < 0) { dull(out, 0.86); return; } if (inward) { dull(out, 0.75); return; }
        tint(out, 82, 52, 34, 0.9 * drawing(s, v / 0.93) * (0.75 + 0.35 * noise(s * 30, v * 30, 8))); if (v > 0.86) for (const k of [0.89, 0.92, 0.95]) tint(out, 96, 62, 40, 0.5 * bell(v - k - 0.01 * noise(s * 9, k * 40, 1), 0.0026) * ramp(0.4, 0.55, noise(s * 24, k * 90, 5)) * ramp(0.08, 0.14, s));
      } });
      yield* pause(slice);
    }
    // Each four-cornered face is cut along the way its colour changes least, so a line drawn across the grain of a grid stays a line.
    for (const M of [trunk.cloth, trunk.chest, held.plans, crown.head, arm.upperArm].map((p) => p.soft)) { const G = M.pigment, L = (i) => G[i * 3] + G[i * 3 + 1] + G[i * 3 + 2]; for (const f of M.faces) if (f.i.length === 4 && abs(L(f.i[1]) - L(f.i[3])) < abs(L(f.i[0]) - L(f.i[2]))) f.i.push(f.i.shift()); }
    // What stands over a point darkens it; what is hung is darkened by the figure it hangs on.
    for (const set of [trunk, crown, leg, arm]) {
      const all = Object.values(set).flatMap((p) => [p.plate, p.soft].filter(Boolean)), was = all.map((M) => M.pigment.slice()); yield* shade(set, slice);
      all.forEach((M, i) => { const a = M.pigment, b = was[i]; for (let k = 0; k < a.length; k++) a[k] = lerp(b[k], a[k], 0.72); });
    }
    // Each point keeps the way it was made facing, so fur and hair take the light as the mass they lie in does. Those are
    // kept short of one: past the edge of a thin strand the renderer reads a longer one, and over one it is glass to it.
    const all = { ...trunk, ...crown, ...leg, ...arm, ...hand, ...held, ...hair }, out = {};
    for (const name of Object.keys(all)) {
      const made = out[name] = finish({ [name]: all[name] }, JOINTS, {}, 0.12)[name];
      for (const kind of Object.keys(made)) {
        const g = made[kind], N = all[name][kind].norms; for (let i = 0; i < g.verts.length; i++) g.verts[i] *= U;
        if (name !== "cloth") { g.normals = new Float32Array(N.length); for (let i = 0; i < N.length; i++) g.normals[i] = N[i] * 0.6; }
      }
      yield* pause(slice);
    }
    yield* pack(out, slice);
    out.cloth.stir = Float32Array.from(stir);
    return out;
  };
  const mesh = [0, 1, 2].map((level) => cachedSteps(buildSteps(level)));
  const steps = function* (slice = null) { for (const m of mesh) yield* m.steps(slice); };

  // ---------- his life ----------
  // Whoever is within `near` m he waves to once, `lift` s up, `hold` s at it and `drop` s down, his forearm swinging `beat`
  // times a second; and again only once they have been past `far`, or nobody has been about, for `gone` s. He looks at whoever is
  // within `look`, turning his head no further than `neck` and his eyes `eyes` past it.
  const GREET = { near: 6, far: 9, gone: 2, look: 8.5, lift: 0.7, hold: 2.1, drop: 0.95, beat: 1.55, swing: 0.27, neck: 0.66, eyes: 0.42 };
  // His levels change past these many metres from the eye, and back `KEEP` of the way; past `STILL` he holds still.
  const FAR = [8.5, 34], KEEP = 0.88, STILL = 60, G = 9.81 / U;
  const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], T = [0, 0, 0];
  const place = (n, p) => { n.position.x = p[0] * U; n.position.y = p[1] * U; n.position.z = p[2] * U; };
  // Where (x, y, z) of `n`'s own is, `n` being at `from`, into `out`.
  const off = (out, n, from, x, y, z) => { quat.rotateVec(T, n.quaternion, x, y, z); out[0] = from[0] + T[0]; out[1] = from[1] + T[1]; out[2] = from[2] + T[2]; };
  // How far behind him a braid lies at a height, over the fur and before what is in the crate; how far before him the small ones.
  const BEHIND = curve([[1.45, 0.25], [1.56, 0.222], [1.64, 0.185], [1.7, 0.158], [1.78, 0.14]]), BEFORE = curve([[1.48, 0.204], [1.54, 0.2], [1.6, 0.172], [1.66, 0.124], [1.74, 0.06], [1.8, 0.03]]);
  const keepBack = (X, o) => { const z = -BEHIND(X[o + 1]); if (X[o + 2] > z) X[o + 2] = z; else if (X[o + 2] < z - 0.05) X[o + 2] = z - 0.05; }, fore = (side) => (X, o) => { const z = BEFORE(X[o + 1]); if (X[o + 2] < z) X[o + 2] = z; if (X[o] * side < 0.096) X[o] = 0.096 * side; }, keepFore = [fore(1), fore(-1)];
  // A braid: `n` lengths of `L` from a point on his head, a point at each joint.
  const Chain = (n, L) => {
    const X = new Float64Array((n + 1) * 3), P = new Float64Array((n + 1) * 3);
    let last = 0;
    const hangs = (x, y, z) => { last = 0; for (let i = 0; i <= n; i++) { X[i * 3] = x; X[i * 3 + 1] = y - i * L; X[i * 3 + 2] = z; } P.set(X); };
    const step = (dt, x, y, z, wx, wz, keep) => {
      const slow = last ? exp(-2.6 * dt) * min(3, dt / last) : 0; last = dt;
      for (let o = 3; o < (n + 1) * 3; o++) { const v = (X[o] - P[o]) * slow, c = o % 3; P[o] = X[o]; X[o] += v + (c === 1 ? -G : c ? wz : wx) * dt * dt; }
      X[0] = x; X[1] = y; X[2] = z;
      for (let turn = 0; turn < 6; turn++) {
        for (let i = 1; i <= n; i++) keep(X, i * 3);
        for (let i = 0; i < n; i++) { const a = i * 3, b = a + 3, dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2], d = hypot(dx, dy, dz) || 1e-6, k = (d - L) / d * (i ? 0.5 : 1); if (i) { X[a] += dx * k; X[a + 1] += dy * k; X[a + 2] += dz * k; } X[b] -= dx * k; X[b + 1] -= dy * k; X[b + 2] -= dz * k; }
      }
    };
    return { X, hangs, step, n };
  };
  const TAIL_AT = [0, 1.79, -0.142], LOCK_AT = [0.093, 1.76, -0.008];
  // A leg of two lengths from the hip `from` to the ankle `to`, its knee toward (px, py, pz).
  const legTo = (one, two, from, to, px, py, pz) => {
    let dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2]; const d = hypot(dx, dy, dz); dx /= d; dy /= d; dz /= d;
    const along = (J.thigh * J.thigh - J.shin * J.shin + d * d) / (2 * d), side = sqrt(max(0, J.thigh * J.thigh - along * along)), k = px * dx + py * dy + pz * dz; px -= dx * k; py -= dy * k; pz -= dz * k; const l = hypot(px, py, pz) || 1;
    C[0] = from[0] + dx * along + px / l * side; C[1] = from[1] + dy * along + py / l * side; C[2] = from[2] + dz * along + pz / l * side;
    place(one, from); place(two, C); frame(one.quaternion, from[0] - C[0], from[1] - C[1], from[2] - C[2], px, 0.2, pz); frame(two.quaternion, C[0] - to[0], C[1] - to[1], C[2] - to[2], px, 0.2, pz);
  };

  /** Him, standing at the counter: `{ node, see, update, joints, greeting }`. `lite` is the canvas renderer's, far and still. */
  const create = (lite) => {
    const node = createNode({}), M = mesh.map((m, i) => lite && i < 2 ? null : m()), wears = [];
    const part = (name, under = node) => {
      let n = null;
      for (const kind of ["soft", "plate"]) if (M.some((m) => m && m[name][kind])) { const at = M.map((m) => m && m[name][kind] || null), g = createNode(n ? { geometry: at[2] } : { geometry: at[2], quaternion: quat.create() }); if (n) addChild(n, g); else n = g; wears.push({ n: g, at }); }
      addChild(under, n); return n;
    };
    const pair = (name) => [part(name), part(name)], many = (name, n) => Array.from({ length: n }, (_, i) => part(name + i));
    const R = { pelvis: part("pelvis"), chest: part("chest"), pack: part("pack"), head: part("head"), thigh: pair("thigh"), shin: pair("shin"), foot: pair("foot"), upperArm: pair("upperArm"), forearm: pair("forearm"), palm: part("palm"), fist: part("fist"), plans: part("plans") };
    const eyes = EYES.map(([x, y, z]) => { const e = [part("eye", R.head), part("lid", R.head)]; for (const n of e) { n.position.x = x * U; n.position.y = (y - JOINTS.head[1]) * U; n.position.z = z * U; } return e; });
    const tail = many("tail", TAIL.n), locks = [many("lock", LOCK.n), many("lock", LOCK.n)], tailOf = Chain(TAIL.n, TAIL.L), lockOf = [Chain(LOCK.n, LOCK.L), Chain(LOCK.n, LOCK.L)];
    // His cloth is his own: its points are moved in place.
    const drapes = M.map((m, i) => { if (!m) return null; const g = m.cloth.soft; return { from: g.verts, stir: m.cloth.stir, geometry: i === 2 ? g : BL.compactGeometry.moving({ ...g, verts: Float64Array.from(g.verts), dynamic: true, revision: 0 }, g) }; });
    const cloth = createNode({ geometry: drapes[2].geometry }); addChild(node, cloth);

    let clock = 0, level = 2, look = 0, nod = 0, wave = 0, began = -1, ready = true, away = 0, gap = 99, blink = 0, nextBlink = 2, glance = 0, tip = 0, nextGlance = 1.5, seed = 0, eyeTurn = 0, eyeTip = 0;
    const seen = { x: 0, y: 0, z: 0, on: false };
    // Throwaway numbers from a clock of his own, the same on every page load.
    const chance = () => hash(++seed, 7, 41);

    // An arm from the shoulder in `B`, its upper length along (ux, uy, uz) and its lower along (fx, fy, fz), which is left in
    // `C`, and his wrist in `B`; the elbow's crease toward the hint.
    const arm = (i, ux, uy, uz, fx, fy, fz, hintX, hintY, hintZ) => {
      const l = hypot(ux, uy, uz), m = hypot(fx, fy, fz); ux /= l; uy /= l; uz /= l; fx /= m; fy /= m; fz /= m;
      place(R.upperArm[i], B); frame(R.upperArm[i].quaternion, -ux, -uy, -uz, hintX * 0.3, 0.2, 1);
      B[0] += ux * J.upper; B[1] += uy * J.upper; B[2] += uz * J.upper; place(R.forearm[i], B); frame(R.forearm[i].quaternion, -fx, -fy, -fz, hintX * 0.7, hintY, hintZ);
      B[0] += fx * J.fore; B[1] += fy * J.fore; B[2] += fz * J.fore; C[0] = fx; C[1] = fy; C[2] = fz;
    };
    const pose = (dt) => {
      const shift = sin(clock * 0.43) * 0.7 + sin(clock * 0.27 + 1.1) * 0.5, breath = sin(clock * 1.3), hx = 0.0125 * shift, hy = J.hip - 0.004 * shift * shift + 0.0015 * breath, hz = 0.004 * sin(clock * 0.31);
      A[0] = hx; A[1] = hy; A[2] = hz; place(R.pelvis, A); quat.fromEuler(R.pelvis.quaternion, 0, 0.012 * sin(clock * 0.27), 0.012 * shift);
      const turn = 0.02 * sin(clock * 0.23) + look * 0.16, lean = 0.012 + 0.007 * breath, roll = -0.014 * shift;
      quat.fromEuler(R.chest.quaternion, lean, turn, roll); quat.fromEuler(R.pack.quaternion, lean, turn, roll);
      A[1] += J.waist; place(R.chest, A); place(R.pack, A); const sx = A[0], sy = A[1], sz = A[2]; R.chest.scale.z = 1 + 0.012 * breath; R.chest.scale.x = 1 + 0.004 * breath;
      off(B, R.chest, A, 0, J.neck, J.neckZ); place(R.head, B); quat.fromEuler(R.head.quaternion, 0.02 + nod + 0.008 * sin(clock * 0.9), turn * 0.4 + look, 0.012 * sin(clock * 0.37));
      const hX = B[0], hY = B[1], hZ = B[2];
      const shut = blink > 0 ? sin(PI * clamp(blink, 0, 1)) ** 0.7 : 0;
      for (let i = 0; i < 2; i++) { quat.fromEuler(eyes[i][0].quaternion, eyeTip, eyeTurn, 0); quat.fromEuler(eyes[i][1].quaternion, lerp(-0.4, 0.12, shut) + eyeTip * 0.5 * (1 - shut), 0, 0); }
      // Right: hanging out from him, his fist round the plans, which swing a little in it.
      A[0] = sx; A[1] = sy; A[2] = sz; off(B, R.chest, A, -J.shoulderX, J.shoulderY + 0.003 * breath, 0); place(R.upperArm[1], B);

      arm(1, -0.5 - 0.006 * shift, -1, -0.02, -0.16, -1, 0.36 + 0.01 * breath, 0, 0, 1);
      { const wx = -C[0], wy = -C[1], wz = -C[2], dx = -0.69, dy = 0.6, dz = 0.3, k = 0.85 * (dx * wx + dy * wy + dz * wz); frame(R.fist.quaternion, dx - wx * k, dy - wy * k, dz - wz * k, wx, wy, wz); for (let c = 0; c < 3; c++) B[c] += C[c] * 0.098; place(R.fist, B); place(R.plans, B); quat.fromEuler(R.plans.quaternion, 0.018 * sin(clock * 0.83) + 0.01 * sin(clock * 1.9), 0.022 * sin(clock * 0.61 + 1), -0.35 * hx + 0.014 * sin(clock * 0.71)); }
      // Left: at his side, or up beside his shoulder, palm out, waving.
      { const w = smooth(clamp(wave, 0, 1)), t = clock - began - GREET.lift * 0.7, beat = began >= 0 ? sin(TAU * GREET.beat * t) * smooth(clamp(wave * 3 - 2, 0, 1)) : 0, lag = began >= 0 ? sin(TAU * GREET.beat * t - 0.9) * smooth(clamp(wave * 3 - 2, 0, 1)) : 0;
        const up = lerp(0.2, 2.86, w), out = sin(up), g = 1.5 * smooth(clamp(w * 1.5 - 0.35, 0, 1)), ox = lerp(0.06, 0.82, w), oz = lerp(1, 0.62, w);
        off(B, R.chest, A, J.shoulderX, J.shoulderY + 0.003 * breath + 0.012 * w, 0);
        arm(0, lerp(0.5, 0.78, w) + 0.006 * shift, lerp(-1, -0.7, w), lerp(-0.02, 0.26, w) + 0.25 * sin(PI * w), out * ox + GREET.swing * beat, -cos(up), out * oz, -sin(g), 0.8 * out * (1 - w), cos(g) + 0.02);
        const tilt = 0.24 * lag; place(R.palm, B); frame(R.palm.quaternion, -(C[0] + tilt), -C[1], -(C[2] - 0.1 * w), -sin(g), 0.8 * out * (1 - w), cos(g) + 0.02); }
      for (let i = 0; i < 2; i++) {
        const f = STAND[i], m = i ? -1 : 1; A[0] = hx + m * J.hipX; A[1] = hy - 0.03; A[2] = hz; B[0] = f.x; B[1] = J.ankle; B[2] = f.z; legTo(R.thigh[i], R.shin[i], A, B, sin(f.out), 0.1, cos(f.out)); place(R.foot[i], B); quat.fromEuler(R.foot[i].quaternion, 0, f.out, 0);
      }
      // His braids.
      const wx = 0.5 * sin(clock * 0.7) + 0.3 * sin(clock * 1.7), wz = 0.35 * sin(clock * 0.53 + 2); A[0] = hX; A[1] = hY; A[2] = hZ;
      if (dt > 0) {
        off(B, R.head, A, TAIL_AT[0], TAIL_AT[1] - JOINTS.head[1], TAIL_AT[2]); tailOf.step(dt, B[0], B[1], B[2], wx, wz, keepBack);
        for (let i = 0; i < 2; i++) { off(B, R.head, A, i ? -LOCK_AT[0] : LOCK_AT[0], LOCK_AT[1] - JOINTS.head[1], LOCK_AT[2]); lockOf[i].step(dt, B[0], B[1], B[2], wx, wz, keepFore[i]); }
      }
      string(tailOf, tail, -1); string(lockOf[0], locks[0], 1); string(lockOf[1], locks[1], 1);
      swayed(hx, hy - J.hip, hz);
    };
    // A braid's lengths laid along its points.
    const string = (chain, parts, face) => { const X = chain.X; for (let i = 0; i < chain.n; i++) { const o = i * 3; C[0] = X[o]; C[1] = X[o + 1]; C[2] = X[o + 2]; place(parts[i], C); frame(parts[i].quaternion, X[o] - X[o + 3], X[o + 1] - X[o + 4], X[o + 2] - X[o + 5], 0, 0.25 * face, 1); } };
    // His cloth, hung from hips at (hx, hy, hz) from where they were: slow waves down it, that grow to its foot.
    const swayed = (hx, hy, hz) => {
      const D = drapes[level]; if (level === 2) return;
      const V = D.geometry.verts, P = D.from, W = D.stir, n = P.length, gust = 0.65 + 0.35 * sin(clock * 0.29), p = clock * 1.15, s = sin(p) * gust, c = cos(p) * gust, s2 = 0.4 * sin(clock * 0.47), ax = hx * U, ay = hy * U, az = hz * U;
      for (let o = 0, w = 0; o < n; o += 3, w += 5) { const d = (s * W[w + 3] - c * W[w + 2] + s2) * U, k = 1 - 0.5 * W[w + 4]; V[o] = P[o] + W[w] * d + ax * k; V[o + 1] = P[o + 1] + ay * k; V[o + 2] = P[o + 2] + W[w + 1] * d + az * k; }
      D.geometry.revision++;
    };
    const step = (dt) => {
      clock += dt;
      // Who is about, and whether to wave.
      if (gap > GREET.far) { away += dt; if (away > GREET.gone) ready = true; } else away = 0;
      if (ready && began < 0 && gap < GREET.near) { ready = false; began = clock; }
      if (began >= 0) { const t = clock - began; wave = t < GREET.lift ? t / GREET.lift : max(0, min(1, 1 - (t - GREET.lift - GREET.hold) / GREET.drop)); if (t > GREET.lift + GREET.hold + GREET.drop) began = -1; }
      // His head to them, or slowly about the yard; his eyes ahead of it.
      const near = seen.on && gap < GREET.look; let turn, down;
      if (near) { const d = hypot(seen.x, seen.z); turn = atan2(seen.x, seen.z); if (abs(turn) > 2.3) turn = 0; down = clamp(atan2(1.85 * U - seen.y - 1.55, max(1, d)), -0.2, 0.5); }
      else { if (clock > nextGlance) { nextGlance = clock + 2.6 + 4 * chance(); glance = (chance() - 0.5) * 1.15; tip = 0.02 + 0.13 * chance() * chance(); } turn = glance; down = tip; }
      const want = clamp(turn, -GREET.neck, GREET.neck), greet = began >= 0 ? 0.09 * bell(clock - began - 0.75, 0.22) : 0;
      look += (want - look) * min(1, dt * (near ? 4.2 : 1.7)); nod += (down * 0.75 + greet - nod) * min(1, dt * (greet ? 9 : 3.2));
      eyeTurn += (clamp(turn - look * 1.1, -GREET.eyes, GREET.eyes) - eyeTurn) * min(1, dt * 14); eyeTip += (clamp(down - nod, -0.2, 0.2) - eyeTip) * min(1, dt * 14);
      if (blink > 0) { blink += dt / 0.19; if (blink >= 1) blink = 0; } else if (clock > nextBlink) { blink = 0.01; nextBlink = clock + (chance() < 0.18 ? 0.32 : 1.8 + 3.6 * chance()); }
    };
    /** Where the nearest player's feet are this frame, in the frame `node.position` is in; `see(null)` when nobody is about. */
    const see = (x, y, z) => {
      if (x === null || x === undefined) { seen.on = false; gap = 99; return; }
      const dx = x - node.position.x, dz = z - node.position.z, yaw = node.rotation.y, sn = sin(yaw), cs = cos(yaw);
      seen.x = dx * cs - dz * sn; seen.z = dx * sn + dz * cs; seen.y = y - node.position.y; seen.on = abs(seen.y) < 6; gap = seen.on ? hypot(dx, dz) : 99;
    };
    /** `dt` seconds on. `eye`, how many metres off the view is, picks how finely he is drawn; without it, how far off the
     *  nearest player is does. */
    const update = (dt, eye = gap) => {
      if (lite) return;
      let to = level;
      while (to < 2 && eye > FAR[to]) to++;
      while (to > 0 && eye < FAR[to - 1] * KEEP) to--;
      if (to !== level) { level = to; for (const w of wears) w.n.geometry = w.at[level]; cloth.geometry = drapes[level].geometry; }
      if (dt <= 1e-4) return;
      const t = min(0.12, dt), n = Math.ceil(t * 60 - 0.05); for (let i = 0; i < n; i++) step(t / n);
      if (eye < STILL) pose(t / n);
    };
    // Settled before the renderer first measures him.
    tailOf.hangs(TAIL_AT[0], TAIL_AT[1], -0.2); for (let i = 0; i < 2; i++) lockOf[i].hangs(i ? -LOCK_AT[0] : LOCK_AT[0], LOCK_AT[1], 0.12);
    for (let i = 0; i < 60; i++) pose(1 / 60);
    if (!lite) for (level = 0; level < 2; level++) swayed(0, 0, 0);
    return { node, see, update, joints: R, get greeting() { return began >= 0; } };
  };
  BL.keepGunnar = { create, steps, mesh, HEIGHT: 2 * U };
})();
