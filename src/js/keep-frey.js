// Frey, who welcomes whoever comes to Valhodl (keep-layout.js `FREY`), a friend who keeps her distance, from the maintainer's
// reference picture: a shieldmaiden with copper hair in a long braid, dark paint about her eyes, a grey fur mantle over
// orange cloth and brown leather, a long orange cloak with a stave of eight arms on its back and knotwork along its torn
// hem, an orange round shield on her left arm and a bearded axe in her right hand.
//
// Her head, her hands and the shapes of her limbs are a sculpted body's (keep-frey-data.js), her clothes, braids, shield
// and axe built over them with keep-sculpt.js, and her pigments are read from the picture itself, cut in flat pieces
// (`lay`, and `rise` for the relief of its leather and knots). She stands on bones of her own lengths and moves as the
// Draugr does (keep-draugr.js): his stride (keep-spiked.js `legs`), his arms bent to what they hold (`limb`), his axe
// held low and his shield before her, and his chain of three cuts (`CUTS`), which she practises alone. Units are his,
// half his height, scaled to metres at the end; `mesh[level]` is her parts at three levels by distance.
//
// Her cloak, her skirt and the cloth at her belt are cloth (`weave`): a net of points hung from her shoulders or hips,
// kept in the world, not on her, so that they trail, swing on past her as she stops and wrap as she turns. Each has
// weight and catches the air, keeps its lengths, and lies over her legs and back (`limbsOf`). What is drawn is a finer
// grid curved through those points. Her braids are chains of the same kind (`Chain`).
//
// `create(lite)` is her alive. She keeps one of her places (`stand`; keep-layout.js `FREY_SPOTS`), walking from post to post
// of her round there, which the clock picks so that every page has her at the same one. She stops for whoever is in her way,
// turns to whoever comes near, lifts her axe to them once, and goes on. The visitor who comes too close (`GUARD`) she warns,
// backing off with her eyes alight; one who still comes on, she strikes. At the castle she stands still for the visitor near
// enough to talk to (keep-layout.js `FREY.talk`), and minds nothing else while they do (`attend`). What a blow does is the
// scene's (scene-keep.js `wardensUpdate`). Nothing here allocates after `create`.
(() => {
  "use strict";
  const BL = window.BL, { createNode, addChild } = BL.scene, { cachedSteps, scopedMap } = BL.models, { quat } = BL.math;
  const { sin, cos, exp, abs, min, max, hypot, floor, sqrt, atan2, PI, TAU, clamp, lerp, ramp, bell, wrap, pause, hash, noise, put, mold, sheet, rod, ball, shade, finish, pack } = BL.keepSculpt;
  const { limb, frame, place, legs, J: BONES, DIMS: GIANT, STRIDE } = BL.keepSpiked, { CH, CUTS } = BL.keepDraugr, DATA = BL.keepFreyData;
  // `BIG` her size against the great one's, `U` the metres to one of her units.
  const S = GIANT.height / 2, BIG = 0.5, U = S * BIG, smooth = (t) => t * t * (3 - 2 * t);
  // Her joints, as keep-spiked.js `J`: she stands straighter than a Draugr, narrower, her arms shorter.
  const J = { ...BONES, hip: 0.99, hipX: 0.115, waist: 0.08, shoulderX: 0.222, shoulderY: 0.46, neck: 0.55, neckZ: 0.004, upper: 0.325, fore: 0.35 };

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

  // ---------- what is baked of her (keep-frey-data.js) ----------
  const bytes = (s) => { const t = atob(s), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out.buffer; };
  // A piece of the picture, laid flat: a letter a point for how light it is, then for each four points two of colour.
  const pictures = scopedMap(), picture = (name) => pictures.get(name) || pictures.set(name, (() => {
    const { w, h, d, rag } = DATA.pic[name], code = (i) => { const c = d.charCodeAt(i); return (c > 96 ? c - 71 : c > 64 ? c - 65 : c > 47 ? c + 4 : c === 43 ? 62 : 63) * 255 / 63; }, rgb = new Float32Array(w * h * 3), n = w * h, m = n / 4, light = new Float32Array(n);
    for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i++) { const c = (j >> 1) * (w >> 1) + (k >> 1), y = light[i] = code(i), b = (code(n + c) - 128) / 0.564, r = (code(n + m + c) - 128) / 0.713; rgb[i * 3] = y + r; rgb[i * 3 + 1] = y - 0.509 * r - 0.194 * b; rgb[i * 3 + 2] = y + b; }
    return { w, h, rgb, light, rag };
  })()).get(name);
  const W4 = [0, 0, 0, 0], H4 = [0, 0, 0, 0], cubic = (t, o) => { const a = t * t, b = a * t; o[0] = (-t + 2 * a - b) / 2; o[1] = (2 - 5 * a + 3 * b) / 2; o[2] = (t + 4 * a - 3 * b) / 2; o[3] = (b - a) / 2; };
  /** The picture `P` at (s, t), 0 to 1 across and down, over `out` by `k`. */
  const lay = (P, s, t, out, k = 1) => {
    const x = clamp(s * P.w - 0.5, 0, P.w - 1.001), y = clamp(t * P.h - 0.5, 0, P.h - 1.001), i = floor(x), j = floor(y); let r = 0, g = 0, b = 0;
    cubic(x - i, W4); cubic(y - j, H4);
    for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) { const o = (clamp(j + q - 1, 0, P.h - 1) * P.w + clamp(i + p - 1, 0, P.w - 1)) * 3, w = W4[p] * H4[q]; r += P.rgb[o] * w; g += P.rgb[o + 1] * w; b += P.rgb[o + 2] * w; }
    out[0] = lerp(out[0], max(0, r), k); out[1] = lerp(out[1], max(0, g), k); out[2] = lerp(out[2], max(0, b), k);
  };
  // How far it stands up there, -1 to 1: what is lighter than what is round it is higher.
  const rise = (P, s, t, wide = 3) => {
    const at = (x, y) => P.light[clamp(floor(y), 0, P.h - 1) * P.w + clamp(floor(x), 0, P.w - 1)], x = s * P.w, y = t * P.h; let sum = 0;
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; sum += at(x + cos(a) * wide, y + sin(a) * wide); }
    return clamp(((at(x, y) + at(x + 1, y) + at(x, y + 1) + at(x - 1, y) + at(x, y - 1)) / 5 - sum / 8) / 45, -1, 1);
  };
  // Her front and her back in the picture, where they stand on her: 294.2 of its points to one of her units, with
  // her nose, mouth and chin drawn to where it has them.
  const DOWN = curve([[1.55, 143.7], [1.64, 117.2], [1.707, 95.6], [1.761, 81.6], [1.792, 73.8], [1.841, 58.1], [1.93, 31.9], [2.05, -3.4]]);
  const down = (y) => y > 1.55 && y < 2.05 ? DOWN(y) : 599.7 - 294.2 * y;
  const AHEAD = [231.8, 150, 4, 160, 300], REAR = [641.7, 594, 4, 96, 126];
  const before = (x, y, out, k = 1) => lay(picture("front"), (AHEAD[0] + 294.2 * x - AHEAD[1]) / AHEAD[3], (down(y) - AHEAD[2]) / AHEAD[4], out, k);
  const behind = (x, y, out, k = 1) => lay(picture("back"), (REAR[0] - 294.2 * x - REAR[1]) / REAR[3], (down(y) - REAR[2]) / REAR[4], out, k);
  const relief = (x, y, wide) => rise(picture("front"), (AHEAD[0] + 294.2 * x - AHEAD[1]) / AHEAD[3], (down(y) - AHEAD[2]) / AHEAD[4], wide);
  // How far her skin is from an axis down a part of her, `a` round it from her front and `t` along it.
  const tables = scopedMap(), girth = (name) => tables.get(name) || tables.set(name, (() => {
    const { na, nt, r } = DATA.table[name], R = new Uint16Array(bytes(r));
    return (a, t) => { const x = ((a / TAU) % 1 + 1) % 1 * na, y = clamp(t, 0, 1) * (nt - 1), i = floor(x) % na, j = min(nt - 2, floor(y)), u = x - floor(x), v = y - j, n = (i + 1) % na; return lerp(lerp(R[j * na + i], R[j * na + n], u), lerp(R[(j + 1) * na + i], R[(j + 1) * na + n], u), v) / 20000; };
  })()).get(name);

  // ---------- her paints ----------
  const tint = (out, r, g, b, k) => { out[0] = lerp(out[0], r, k); out[1] = lerp(out[1], g, k); out[2] = lerp(out[2], b, k); };
  const SKIN = (x, y, z, e, out) => { const n = noise(x * 22, y * 22, z * 22), f = noise(x * 130, y * 130, z * 130); put(out, 204, 142, 108, 0.84 + 0.14 * n + 0.08 * f); tint(out, 170, 92, 64, 0.2 * n); };
  const IRON = (x, y, z, e, out) => { const n = noise(x * 30, y * 30, z * 30), f = noise(x * 110, y * 110, z * 110); put(out, 104, 95, 86, 0.38 + 0.5 * n + 0.36 * f); tint(out, 96, 56, 32, 0.6 * ramp(0.55, 0.8, noise(x * 19 + 4, y * 19, z * 19))); };
  const BRASS = (x, y, z, e, out) => { const n = noise(x * 44, y * 44, z * 44), f = noise(x * 120, y * 120, z * 120); put(out, 164, 132, 88, 0.42 + 0.5 * n + 0.38 * f); tint(out, 66, 46, 32, 0.7 * ramp(0.5, 0.78, noise(x * 17 + 4, y * 17, z * 17))); };
  const HIDE = (x, y, z, e, out) => { const n = noise(x * 36, y * 36, z * 36), f = noise(x * 120, y * 40, z * 120); put(out, 88, 58, 42, 0.4 + 0.5 * n + 0.4 * f); tint(out, 160, 112, 76, ramp(0.007, 0.001, e) * 0.45 + 0.3 * ramp(0.7, 0.9, f)); };
  const STRAP = (x, y, z, e, out) => { const n = noise(x * 60, y * 60, z * 60); put(out, 122, 76, 48, 0.4 + 0.7 * n); tint(out, 176, 124, 84, 0.4 * ramp(0.006, 0.001, e)); };
  const DARK = (x, y, z, e, out) => put(out, 46, 33, 27, 0.7 + 0.6 * noise(x * 30, y * 30, z * 30));
  // The orange wool: thick, flecked, weathered darker in patches, frayed pale at an edge.
  const WOOL = (x, y, z, e, out) => {
    const n = noise(x * 16, y * 10, z * 16), f = noise(x * 90, y * 60, z * 90); put(out, 196, 72, 18, 0.6 + 0.3 * n + 0.3 * f);
    tint(out, 92, 32, 12, 0.6 * ramp(0.55, 0.82, noise(x * 9 + 4, y * 7, z * 9) * 0.55 + 0.45 * f)); tint(out, 50, 24, 16, 0.7 * ramp(0.74, 0.84, noise(x * 64, y * 64, z * 64 + 9))); tint(out, 226, 120, 54, 0.4 * ramp(0.01, 0.002, e));
  };
  // Hair, by where on a lock (`u` round it, `t` along it): auburn in its hollows, copper, bright along a strand.
  const strands = (seed, dim = 1) => (x, y, z, e, out, u, t) => { const n = noise(u * 11, t * 3, seed), f = noise(u * 31, t * 5, seed + 7); put(out, 178, 84, 40, dim * (0.26 + 0.62 * n + 0.5 * f)); tint(out, 232, 142, 80, 0.5 * ramp(0.58, 0.86, n * 0.6 + f * 0.4)); };
  // And with it, on her head, the picture's own hair wherever it has any there.
  const H3 = [0, 0, 0, 0], hairOf = (seed, dim = 1, own = 0.62) => { const base = strands(seed, dim); return (x, y, z, e, out, u, t) => {
    base(x, y, z, e, out, u, t); (z > 0.03 ? before : behind)(x * 0.96, y - 0.012, H3);
    const red = ramp(1.5, 1.9, H3[0] / (H3[1] + 1)) * ramp(26, 60, H3[0]) * own * (z > 0.03 ? 1 : ramp(1.74, 1.78, y)); tint(out, H3[0] * 1.15, H3[1] * 1.15, H3[2] * 1.15, red);
  }; };

  // ---------- her shapes: `a` round from her front, `y` up ----------
  const torso = (a, y, grow = 0) => { const r = girth("torso")(a, (y - 1.116) / 0.516), c = cos(a), s = sin(a); return [s * (r + grow), y, 0.01 + c * (r + grow)]; };
  const HW = curve([[0.6, 0.23], [0.78, 0.222], [0.9, 0.214], [1.0, 0.202], [1.1, 0.176], [1.2, 0.154]]);
  const HF = curve([[0.6, 0.16], [0.8, 0.142], [0.95, 0.128], [1.08, 0.12], [1.2, 0.116]]);
  const HB = curve([[0.6, 0.18], [0.8, 0.186], [0.95, 0.186], [1.08, 0.15], [1.2, 0.122]]);
  const hips = (a, y, grow = 0) => { const c = cos(a); return [sin(a) * (HW(y) + grow), y, pow(c, 0.9) * ((c > 0 ? HF(y) : HB(y)) + grow)]; };
  // Her eyes: where, and how big round.
  const EYES = DATA.eyes, EYE = DATA.eyeR;
  // Her hair lies on an egg about `CROWN`; `line` is how far down from its top it comes, by how far round from her brow.
  const CROWN = [0, 1.85, 0.006], line = curve([[0, 0.93], [0.35, 0.97], [0.62, 1.08], [0.85, 1.3], [1.05, 1.5], [1.3, 1.56], [1.6, 1.5], [1.85, 1.72], [2.2, 2.2], [2.6, 2.5], [PI, 2.6]]);
  const egg = (x, y, z) => 1 / hypot(x / 0.111, y / (y > 0 ? 0.156 : 0.15), z / (z > 0 ? 0.123 : 0.134));
  // The mantle: from her neck (`t` 0) over her shoulders to its edge (1), open down her front.
  const OPEN = 0.5;
  const mantle = (a, t) => {
    const w = abs(wrap(a)), side = sin(a) ** 2, back = ramp(1.7, PI, w), out = t ** 0.8, edge = 1.475 + 0.02 * side - 0.02 * back + 0.05 * ramp(0.9, OPEN, w) + 0.012 * sin(a * 7);
    return [sin(a) * lerp(0.092, 0.345, out), lerp(1.672 + 0.03 * back, edge, t ** lerp(1.2, 2.3, side)) + 0.014 * side * sin(PI * t), -0.012 + cos(a) * lerp(0.085, w < PI / 2 ? 0.2 : 0.205, out)];
  };
  const FURRY = (x, y, z, e, out) => put(out, 58, 46, 38, 0.5 + 0.7 * noise(x * 40, y * 40, z * 40));

  // ---------- the figure ----------
  // The hands, the axe and the shield are each about what is held, which runs along y through (0, 1, 0); a braid's
  // length hangs from there.
  const HELD = [0, 1, 0], JOINTS = { pelvis: [0, 0.99, 0], chest: [0, 1.07, 0], head: [0, 1.62, J.neckZ], thigh: [0, 1.01, 0], shin: [0, 0.55, 0], foot: [0, 0.1, 0],
    upperArm: [0, 1.435, 0], forearm: [0, 1.11, 0], hand0: HELD, hand1: HELD, axe: HELD, shield: HELD };
  // The great braid's lengths, `L` each, from `r[i]` thick to `r[i + 1]`, plaited for `plait` of them and loose below; the
  // small ones', by her face.
  const TAIL = { n: 5, L: 0.12, plait: 2, r: [0.032, 0.03, 0.026, 0.024, 0.018, 0.008] }, LOCK = { n: 2, L: 0.13, r: [0.0125, 0.0115, 0.008] };
  for (let i = 0; i < TAIL.n; i++) JOINTS["tail" + i] = HELD;
  for (let i = 0; i < LOCK.n; i++) JOINTS["lock" + i] = HELD;
  const LEVELS = [{ grid: 0.8, tufts: 1, few: 7, locks: 560 }, { grid: 0.38, tufts: 0.28, few: 5, locks: 150 }, { grid: 0.16, tufts: 0.07, few: 3, locks: 26 }];
  const buildSteps = (level) => function* (slice = null) {
    const { grid, tufts, few, locks } = LEVELS[level], q = (n) => max(3, Math.round(n * grid)), near = level === 0, fine = level < 2;
    const trunk = {}, crown = {}, leg = {}, arm = {}, axe = {}, shield = {}, hair = {};
    const plate = (set, name) => (set[name] || (set[name] = {})).plate || (set[name].plate = mold()), soft = (set, name) => (set[name] || (set[name] = {})).soft || (set[name].soft = mold());
    // What is baked as a mesh into a mold: `at` moves a point, `paint(x, y, z, nx, ny, nz, out)`; `turned` for its mirror.
    const pour = (M, name, at, paint, turned = false) => {
      const D = DATA.mesh[name + level], v = new Int16Array(bytes(D.v)), V = new Float64Array(v.length), N = new Float64Array(v.length), F = [], P = [0, 0, 0], o = M.verts.length / 3, RGB = [0, 0, 0, 0];
      for (let i = 0; i < v.length; i += 3) { P[0] = v[i] / 15000; P[1] = v[i + 1] / 15000; P[2] = v[i + 2] / 15000; at(P); V[i] = P[0]; V[i + 1] = P[1]; V[i + 2] = P[2]; }
      for (const [s, k] of [[D.q, 4], [D.t, 3]]) if (s) { const I = new Uint16Array(bytes(s)); for (let i = 0; i < I.length; i += k) { const f = Array.from(I.subarray(i, i + k)); F.push(turned ? f.reverse() : f); } }
      for (const f of F) {
        const a = f[0] * 3, b = f[1] * 3, c = f[2] * 3, d = f[f.length - 1] * 3, ux = V[c] - V[a], uy = V[c + 1] - V[a + 1], uz = V[c + 2] - V[a + 2], two = f.length === 4, vx = two ? V[d] - V[b] : V[c] - V[b], vy = two ? V[d + 1] - V[b + 1] : V[c + 1] - V[b + 1], vz = two ? V[d + 2] - V[b + 2] : V[c + 2] - V[b + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const i of f) { N[i * 3] += nx; N[i * 3 + 1] += ny; N[i * 3 + 2] += nz; }
      }
      for (let i = 0; i < V.length; i += 3) {
        const l = hypot(N[i], N[i + 1], N[i + 2]) || 1; RGB[3] = 0; paint(V[i], V[i + 1], V[i + 2], N[i] / l, N[i + 1] / l, N[i + 2] / l, RGB);
        M.verts.push(V[i], V[i + 1], V[i + 2]); M.norms.push(N[i] / l, N[i + 1] / l, N[i + 2] / l); M.pigment.push(RGB[0], RGB[1], RGB[2]); M.heat.push(0);
      }
      const G = M.pigment; for (const f of F) { const i = f.map((k) => k + o); M.faces.push({ i, color: [G[i[0] * 3], G[i[0] * 3 + 1], G[i[0] * 3 + 2]], emissive: 0 }); }
    };
    const hoop = (M, x, y, z, rx, rz, h, t, tilt, turn, paint, nu = 36) => sheet(M, q(nu), fine ? 4 : 3, (u, v) => { const a = u * TAU, p = t * sin(PI * v) ** 0.5; return [x + sin(a) * (rx + p), y + tilt * cos(a - turn) + (0.5 - v) * h, z + cos(a) * (rz + p)]; }, { paint, closed: true, from: [x, y, z] });
    // An egg about (x, y, z).
    const blob = (M, x, y, z, rx, ry, rz, n, paint) => sheet(M, q(n), q(n * 0.6), (u, v) => { const a = u * TAU, b = v * PI; return [x + sin(b) * sin(a) * rx, y + cos(b) * ry, z + sin(b) * cos(a) * rz]; }, { paint, closed: true });
    // A round of beaten brass `r` across from the picture, turned `ry` round and tipped `rx`.
    const medal = (M, name, x, y, z, r, ry, rx) => {
      const P = picture(name), c = cos(ry), n = sin(ry), cx = cos(rx), sx = sin(rx), on = (u, v) => [0.5 + sin(u * TAU) * v * 0.485, 0.5 - cos(u * TAU) * v * 0.485];
      sheet(M, q(76), q(34), (u, v) => {
        const a = u * TAU, d = r * v, [s, t] = on(u, v), h = r * (0.16 + 0.12 * (1 - v * v) + 0.1 * bell(v - 0.9, 0.08) + 0.055 * rise(P, s, t) - 0.34 * ramp(0.95, 1, v)), X = sin(a) * d, Y = cos(a) * d * cx - h * sx, Z = cos(a) * d * sx + h * cx;
        return [x + X * c + Z * n, y + Y, z - X * n + Z * c];
      }, { paint: (x0, y0, z0, e, out, u, v) => { const [s, t] = on(u, v); put(out, 0, 0, 0, 1); lay(P, s, t, out); }, closed: true, from: [x - n * cx, y + sx, z - c * cx] });
    };
    // A rod as keep-sculpt.js's, for one that turns about as it goes: `side` is any way it never runs along.
    const tress = (M, pts, side, r, seg, rings, paint, flat = 1) => {
      const n = pts.length - 1, at = (t, k) => { const g = clamp(t, 0, 1) * n, i = min(n - 1, floor(g)), w = g - i, a = pts[max(0, i - 1)][k], b = pts[i][k], c = pts[i + 1][k], d = pts[min(n, i + 2)][k]; return 0.5 * (2 * b + (c - a) * w + (2 * a - 5 * b + 4 * c - d) * w * w + (3 * b - a - 3 * c + d) * w * w * w); };
      sheet(M, seg, rings, (u, v) => {
        const e = 0.004; let dx = at(v + e, 0) - at(v - e, 0), dy = at(v + e, 1) - at(v - e, 1), dz = at(v + e, 2) - at(v - e, 2), l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        let x = dy * side[2] - dz * side[1], y = dz * side[0] - dx * side[2], z = dx * side[1] - dy * side[0]; l = hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
        const R = r(v) * (v === 0 || v === 1 ? 0.02 : 1), c = cos(u * TAU) * R * flat, s = sin(u * TAU) * R / flat;
        return [at(v, 0) + x * c + (dy * z - dz * y) * s, at(v, 1) + y * c + (dz * x - dx * z) * s, at(v, 2) + z * c + (dx * y - dy * x) * s];
      }, { paint, closed: true });
    };
    // A tuft of fur from `p` along `d`, lying on a hide that faces `n`: a ridged blade, dark at its root and pale at its tip.
    const tuft = (M, p, n, d, long, wide, droop, tone, warm) => {
      let sx = n[1] * d[2] - n[2] * d[1], sy = n[2] * d[0] - n[0] * d[2], sz = n[0] * d[1] - n[1] * d[0];
      const l = hypot(sx, sy, sz) || 1; sx *= wide / l; sy *= wide / l; sz *= wide / l;
      const o = M.verts.length / 3, rows = fine ? 2 : 1, r = 92 * tone + 8 * warm, g = 80 * tone + 4 * warm, b = 71 * tone;
      const v = (t, side, up, k) => {
        const h = up * wide * 0.8;
        M.verts.push(p[0] + d[0] * long * t + sx * side + n[0] * h, p[1] + d[1] * long * t + sy * side + n[1] * h - droop * long * t * t, p[2] + d[2] * long * t + sz * side + n[2] * h);
        const nx = n[0] + sx / wide * side * 0.6, ny = n[1] + sy / wide * side * 0.6, nz = n[2] + sz / wide * side * 0.6, m = hypot(nx, ny, nz) || 1;
        M.norms.push(nx / m, ny / m, nz / m); M.pigment.push(r * k, g * k, b * k); M.heat.push(0);
      };
      for (let i = 0; i < rows; i++) { const t = i * 0.5, w = i ? 0.8 : 0.7, k = i ? 0.8 : 0.3; v(t, -w, 0, k); v(t, 0, 1, k * 1.25); v(t, w, 0, k); }
      v(1, 0, 0, 1.75);
      const G = M.pigment, quad = (...i) => M.faces.push({ i, color: [G[i[0] * 3], G[i[0] * 3 + 1], G[i[0] * 3 + 2]], emissive: 0 });
      for (let i = 0; i < rows - 1; i++) for (let s = 0; s < 2; s++) { const a = o + i * 3 + s; quad(a + 3, a + 4, a + 1, a); }
      const a = o + (rows - 1) * 3; quad(a + 3, a + 1, a); quad(a + 3, a + 2, a + 1);
    };
    // A cuff of fur round (0, y, 0), `r` across and `h` either way.
    const cuff = (M, y, r, h, count, long, tone = 0.9) => {
      const P = [0, 0, 0], N = [0, 0, 0], D = [0, 0, 0], total = Math.round(count * tufts);
      sheet(M, q(30), q(8), (u, v) => { const a = u * TAU, k = r + 0.014 * sin(PI * v); return [sin(a) * k, y + h * (1 - 2 * v), cos(a) * k]; }, { paint: FURRY, closed: true });
      for (let i = 0; i < total; i++) {
        const h1 = hash(i, 1, 51), h2 = hash(i, 2, 52), h3 = hash(i, 3, 53), a = i * 2.39996, up = lerp(1, -1, h1), k = r + 0.012 * (1 - up * up);
        P[0] = sin(a) * k; P[1] = y + h * up; P[2] = cos(a) * k; N[0] = sin(a); N[1] = 0.15; N[2] = cos(a); D[0] = sin(a) * 0.55 + (h3 - 0.5) * 0.7; D[1] = up > 0.55 ? 0.6 : -0.85; D[2] = cos(a) * 0.55 + (h2 - 0.5) * 0.7;
        tuft(M, P, N, D, long * (0.7 + 0.6 * h3), 0.0037 / sqrt(tufts) ** 0.8, 0.3, tone * (0.65 + 0.7 * h2), h3);
      }
    };
    // `turns` of a plait of three, `L` long from (0, 1, 0) down, from `r0` to `r1` thick.
    const braid = (M, L, r0, r1, seed) => {
      for (let k = 0; k < 3; k++) tress(M, Array.from({ length: 9 }, (_, i) => { const t = i / 8, w = t * TAU + k * TAU / 3, R = lerp(r0, r1, t); return [R * 0.82 * sin(w), 1.004 - (L + 0.008) * t, R * 0.5 * sin(2 * w)]; }), [0, 0, 1], (t) => lerp(r0, r1, t) * 0.62, few * 2, q(30), strands(seed + k, 0.95));
    };
    // What the picture has of a limb seen from before, wrapped round it: `s` across it at `a` round.
    const dull = (out, k) => { out[0] *= k; out[1] *= k; out[2] *= k; };
    const wrapped = (a, inset = 0.42) => 0.5 + inset * sin(a);

    // ---- her head ----
    {
      const B = soft(crown, "head"), M = plate(crown, "head"), EDGE = [0, 0, 0, 0];
      pour(B, "head", (p) => {
        // Her brows are drawn down, and in, over her eyes; her chin is a little up.
        const s = abs(p[0]); if (p[2] > 0.03) { p[1] += 0.0022 * bell(s - 0.039, 0.016) * bell(p[1] - 1.831, 0.006) - 0.0076 * bell(s - 0.036, 0.021) * bell(p[1] - 1.8585, 0.0105) + 0.003 * bell(s - 0.017, 0.009) * bell(p[1] - 1.868, 0.012); p[2] += 0.003 * bell(s - 0.03, 0.02) * bell(p[1] - 1.868, 0.009); p[0] *= 1 - 0.05 * ramp(1.77, 1.71, p[1]) * ramp(1.66, 1.7, p[1]); }
      }, (x, y, z, nx, ny, nz, out) => {
        SKIN(x, y, z, 1, out); const s = abs(x);
        // The picture's own face where it looks at us; past its edge, skin as light as it is there.
        const lit = ramp(0.0, 0.42, nz) * ramp(0.082, 0.066, s) * ramp(1.955, 1.93, y), low = ramp(1.71, 1.68, y) * ramp(0.05, 0.066, s);
        tint(out, 116, 62, 40, 0.45 * ramp(1.72, 1.68, y) * ramp(0.35, -0.5, ny + nz * 0.3));
        if (z > 0) before(x, y, out, lit * (1 - low));
        tint(out, 60, 24, 12, 0.75 * ramp(1.915, 1.945, y) * ramp(0.2, 0.05, nz)); if (z < -0.02) tint(out, 70, 28, 14, 0.8 * ramp(1.72, 1.76, y));
        // Dark in the slit of an eye.
        const ex = s - 0.0394, ey = y - 1.841; tint(out, 26, 18, 18, 0.6 * bell(ex, 0.021) * bell(ey - 0.006, 0.006));
      });
      yield* pause(slice);
      for (let i = 0; i < 2; i++) {
        const [ex, ey, ez] = EYES[i], s = Math.sign(ex);
        sheet(B, near ? 40 : fine ? 16 : 8, near ? 30 : fine ? 12 : 6, (u, v) => { const a = u * TAU, b = v * PI * 0.55, k = 1 + 0.05 * bell(b, 0.42); return [ex + sin(b) * sin(a) * EYE * k, ey - 0.0008 + sin(b) * cos(a) * EYE * k, ez + cos(b) * EYE * k]; }, { closed: true, from: [ex, ey, ez - 0.01], paint: (x, y, z, e, out) => {
          const dx = x - ex + s * 0.0008, dy = y - ey, d = hypot(dx, dy), f = noise(atan2(dx, dy) * 7, d * 200, i); put(out, 196, 186, 174, 0.92 - 0.55 * ramp(-0.001, 0.0062, dy)); tint(out, 150, 84, 70, 0.4 * ramp(0.008, 0.013, abs(dx)));
          tint(out, 142, 152, 134, ramp(0.0068, 0.006, d)); tint(out, 196, 196, 166, 0.55 * f * ramp(0.0062, 0.003, d)); tint(out, 34, 42, 34, 0.85 * ramp(0.0046, 0.0064, d) * ramp(0.0074, 0.0064, d)); tint(out, 8, 8, 9, ramp(0.0028, 0.0023, d)); tint(out, 255, 255, 250, ramp(0.0016, 0.0009, hypot(dx - 0.0021, dy - 0.0024))); tint(out, 20, 14, 14, 0.7 * ramp(0.0036, 0.0072, dy));
        } });
        rod(M, [[s * 0.097, 1.79, -0.022], [s * 0.102, 1.772, -0.02], [s * 0.101, 1.752, -0.018]], 0.0018, few, 5, BRASS); for (const [y, r] of [[1.745, 0.0062], [1.73, 0.0085], [1.714, 0.005]]) ball(M, s * 0.101, y, -0.018, r, few + 2, BRASS);
      }
      // Her hair: a cap swept back off her brow, and locks laid over it from its edge to where the braid begins.
      const sweep = (x, y, z) => atan2(x, y - 1.79), wave = (a, th) => 0.006 * sin(a * 9 + 5 * th) * sin(th * 6 + a * 2);
      sheet(B, q(170), q(70), (u, v) => {
        const a = u * TAU, th = v * line(abs(wrap(a))), x = sin(th) * sin(a), y = cos(th), z = sin(th) * cos(a), w = sweep(x * 0.1, CROWN[1] + y * 0.14, 0), r = egg(x, y, z) + 0.004 * (noise(w * 60, z * 4, 5) - 0.5) + 0.008 * ramp(1, 0.6, v) * ramp(-0.6, 0.5, z + y * 0.6) - 0.012 * ramp(0.94, 1, v) + 0.006 * (noise(w * 24, z * 5, 3) - 0.5) + wave(a, th) * 0.6;
        return [CROWN[0] + x * r, CROWN[1] + y * r, CROWN[2] + z * r];
      }, { closed: true, from: CROWN, paint: (x, y, z, e, out) => hairOf(4, 0.8, 0.7)(x, y, z, e, out, sweep(x, y, z) * 3.4, z * 6) });
      const root = [0, 0.05, -1];
      for (let i = 0; i < locks; i++) {
        const h1 = hash(i, 5, 1), h2 = hash(i, 6, 2), h3 = hash(i, 7, 3), a = lerp(-2.4, 2.4, (i + h1) / locks), th = line(abs(a)) * lerp(0.99, 0.3, h2 * h2), ax = sin(th) * sin(a), ay = cos(th), az = sin(th) * cos(a);
        const bx = root[0] + 0.3 * (h3 - 0.5) + 0.14 * Math.sign(a), by = root[1] + 0.5 * (h2 - 0.5) - 0.12 * ramp(1, 2, abs(a)), bz = root[2], bl = hypot(bx, by, bz), dot = clamp((ax * bx + ay * by + az * bz) / bl, -0.98, 0.98), g = Math.acos(dot), pts = [];
        for (let k = 0; k <= 10; k++) {
          const t = k / 10, p = sin((1 - t) * g) / sin(g), o = sin(t * g) / sin(g) / bl, x = ax * p + bx * o, y = ay * p + by * o, z = az * p + bz * o, r = egg(x, y, z) + (0.002 + 0.009 * h3 * h3) * sin(PI * min(1, t * 1.15)) + 0.006 * ramp(0, 0.25, t) * ramp(1.2, 0.7, abs(a)) - 0.004 * ramp(0.1, 0, t), sway = 0.0045 * sin(t * 8 + a * 5 + h1 * 2) * (0.4 + h2);
          pts.push([CROWN[0] + x * r + sway * 0.7, CROWN[1] + y * r + sway, CROWN[2] + z * r]);
        }
        tress(B, pts, [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], (t) => (0.0018 + 0.0022 * h2) * (0.12 + 0.88 * sin(PI * clamp(0.06 + t * 0.84, 0, 1))) * (near ? 1 : fine ? 1.7 : 3), max(3, few - 4), q(25), hairOf(i, 0.68 + 0.42 * hash(i, 8, 4), 0.35), 0.6);
      }
      // Loose: strands swept off her brow and down before her ears, and wisps that stand off her head.
      if (fine) for (const s of [-1, 1]) for (let i = 0; i < (near ? 22 : 7); i++) {
        const h = hash(i, s + 4, 9), h2 = hash(i, s + 4, 12), t0 = i / (near ? 22 : 7), x = 0.022 + 0.05 * t0, out = 0.004 + 0.02 * h * h, long = 0.06 + 0.15 * h2 * h2, wavy = 0.007 * (h - 0.5), top = 1.95 - 0.028 * t0;
        tress(B, [[s * x, top, 0.112 - 0.02 * t0], [s * (x + 0.034 - 0.012 * t0), top - 0.012, 0.122 - 0.03 * t0], [s * (0.088 + out * 0.4), 1.898 - 0.02 * h2, 0.096 - 0.034 * t0], [s * (0.098 + out + wavy), 1.898 - long * 0.35, 0.078 - 0.04 * t0], [s * (0.1 + out - wavy), 1.898 - long * 0.7, 0.066 - 0.04 * t0], [s * (0.093 + out * 1.3 + 0.01 * (h2 - 0.5)), 1.898 - long, 0.056 - 0.04 * t0]], [0, 0, 1], (t) => (0.0024 + 0.003 * (1 - h)) * (0.35 + 0.65 * sin(PI * clamp(0.1 + t * 0.75, 0, 1))) * (1 - 0.6 * t * t), few, q(34), strands(i + 40, 0.7 + 0.5 * h), 0.6);
      }
      if (near) for (let i = 0; i < 46; i++) {
        const h = hash(i, 3, 91), h2 = hash(i, 4, 92), h3 = hash(i, 5, 93), a = (h < 0.5 ? -1 : 1) * lerp(0.75, 2.8, h3), th = 0.3 + 1.05 * h2, x = sin(th) * sin(a), y = cos(th), z = sin(th) * cos(a), r = egg(x, y, z) + 0.006, k = 0.016 + 0.03 * h3 * h3;
        const at = (t, up) => [CROWN[0] + x * (r + up) + 0.03 * t * cos(a) * (h3 - 0.5), CROWN[1] + y * (r + up) - 0.03 * t * t, CROWN[2] + z * (r + up) - 0.055 * t];
        tress(B, [at(0, -0.004), at(0.35, k * 0.8), at(0.7, k), at(1, k * 0.6)], [1, 0.2, 0], (t) => 0.0012 * (1 - 0.7 * t), 3, 10, strands(i + 160, 1.1));
      }
      // The braid's head, worked into the hair down the back of her skull, a ring of silver over it.
      const spine = (t) => { const th = lerp(-0.72, -1.72, t), y = cos(th), z = sin(th), r = egg(0, y, z) + 0.012; return [0, CROWN[1] + y * r, CROWN[2] + z * r]; };
      for (let k = 0; k < 3; k++) tress(B, Array.from({ length: 17 }, (_, i) => { const t = i / 16, w = t * TAU * 1.5 + k * TAU / 3, p = spine(t), R = lerp(0.016, 0.03, ramp(0, 0.5, t)); return [p[0] + R * sin(w), p[1], p[2] - R * 0.5 * sin(2 * w)]; }), [1, 0.1, 0], (t) => lerp(0.013, 0.019, ramp(0, 0.4, t)), few * 2, q(56), strands(70 + k, 0.95));
      { const p = spine(0.02); if (fine) rod(M, Array.from({ length: 13 }, (_, i) => { const a = i / 12 * TAU; return [sin(a) * 0.014, p[1] + cos(a) * 0.012, p[2] - 0.016 - cos(a) * 0.008]; }), 0.0026, few, q(40), IRON); }
      for (let i = 0; i < TAIL.n; i++) {
        const T = soft(hair, "tail" + i), G = plate(hair, "tail" + i), r = TAIL.r[i], loose = i - TAIL.plait;
        if (loose < 0) { braid(T, TAIL.L, r, TAIL.r[i + 1], 80 + i * 5); if (fine) ball(G, 0.004, 0.96, -r * 0.95, 0.006, few + 1, IRON); continue; }
        // Below its silver band it is loose, then drawn in, and hung with rings.
        if (loose === 0) hoop(G, 0, 1.0, 0, r * 0.86, r * 0.74, 0.026, 0.005, 0, 0, IRON, 30);
        if (loose < 2) for (let k = 0; k < (near ? 26 : fine ? 10 : 4); k++) {
          const a = k * 2.4, s = sqrt((k + 0.5) / (near ? 26 : fine ? 10 : 4)), h = hash(k, i, 8), top = loose ? 0.026 : 0.012, low = loose ? 0.008 : 0.028, w = 0.012 * (h - 0.5);
          tress(T, [[sin(a) * top * s, 1.01, cos(a) * top * s * 0.7], [sin(a) * lerp(top, low, 0.5) * s * 1.25 + w, 1 - TAIL.L * 0.4, cos(a) * lerp(top, low, 0.5) * s], [sin(a) * low * s - w, 0.99 - TAIL.L * (0.95 + (loose ? 0.25 * h : 0)), cos(a) * low * s * 0.7]], [0, 0, 1], (t) => (near ? 0.0046 : 0.009) * (1 - (loose ? 0.75 : 0.2) * t), few, q(18), strands(k + 60, 0.9 + 0.3 * h));
        } else {
          rod(T, [[0, 1.01, 0], [0.002, 0.95, 0], [0, 1 - TAIL.L, 0]], 0.0045, few, 8, DARK);
          for (const y of [0.985, 0.955, 0.915]) hoop(G, 0, y, 0, 0.0075, 0.0075, 0.013, 0.0035, 0, 0, IRON, 16);
          ball(G, 0, 1 - TAIL.L, 0, 0.0095, few + 2, IRON);
        }
      }
      for (let i = 0; i < LOCK.n; i++) {
        braid(soft(hair, "lock" + i), LOCK.L, LOCK.r[i], LOCK.r[i + 1], 120 + i * 4);
        hoop(plate(hair, "lock" + i), 0, 1 - (i ? LOCK.L * 0.94 : 0.02), 0, LOCK.r[i ? 2 : 0] * 1.2, LOCK.r[i ? 2 : 0] * 1.05, 0.016, 0.0025, 0, 0, IRON, 16);
        if (i) for (let k = 0; k < 4; k++) rod(soft(hair, "lock1"), [[0, 1.004 - LOCK.L, 0], [(k - 1.5) * 0.005, 0.98 - LOCK.L, 0.003], [(k - 1.5) * 0.003, 0.945 - LOCK.L, 0]], (t) => 0.004 * (1 - 0.8 * t), few, 5, strands(k + 140));
      }
      yield* pause(slice);
    }
    // ---- her trunk: her throat and shoulders, the wrapped cloth, the corset and its belts, all of the picture; the mantle over it ----
    {
      const B = soft(trunk, "chest"), M = plate(trunk, "chest"), F = soft(trunk, "chest");
      // What it shows where it faces us, and past that her cloth above and her leather below.
      const DRESS = (x, y, z, e, out, u) => {
        const a = wrap(u * TAU), side = abs(a);
        if (y > 1.55) SKIN(x, y, z, 1, out); else if (y > 1.355 + 0.012 * sin(a * 5)) WOOL(x, y, z, 1, out); else HIDE(x, y, z, 1, out);
        if (z > 0) before(x * lerp(1, 0.93, ramp(0.7, 1.2, side)), y, out, ramp(1.45, 1.1, side));
      };
      const cloth = (y) => 0.007 * ramp(1.6, 1.54, y) + 0.014 * ramp(1.385, 1.36, y);
      sheet(B, q(200), q(170), (u, v) => {
        const a = u * TAU, y = lerp(1.625, 1.09, v), w = wrap(a), p = torso(a, y, 0), f = ramp(1.35, 0.9, abs(w));
        // Between, the wrap leaves her throat bare to the V it makes.
        const bare = ramp(0.02, -0.012, abs(p[0]) - 0.32 * (y - 1.41)), grow = cloth(y) * (1 - bare) + f * 0.0075 * relief(p[0], y, 3) * (1 - bare * 0.8) + (1 - f) * 0.004 * (noise(a * 9, y * 30, 2) - 0.5);
        return torso(a, y, grow);
      }, { paint: DRESS, closed: true, from: [0, 1.36, 0] });
      // The straps that cross her breast, and the belts, stand off it, each where the picture has it.
      const LAID = (x, y, z, e, out) => { HIDE(x, y, z, 1, out); if (z > 0.02) before(x, y, out); };
      const strap = (from, to, wide) => sheet(B, fine ? 7 : 3, q(56), (u, v) => {
        const x = lerp(from[0], to[0], v), y = lerp(from[1], to[1], v), dx = to[0] - from[0], dy = to[1] - from[1], l = hypot(dx, dy), k = (u - 0.5) * wide, X = x - dy / l * k, Y = y + dx / l * k, a = Math.asin(clamp(X / (girth("torso")(PI / 3, (Y - 1.116) / 0.516) + 0.012), -0.95, 0.95));
        const p = torso(a, Y, 0.017 + 0.005 * sin(PI * u) + 0.004 * relief(X, Y, 3)); return [X, Y, p[2]];
      }, { paint: LAID, from: [0, 1.42, -0.2], thick: 0.006 });
      strap([0.108, 1.545], [-0.075, 1.36], 0.044); strap([-0.105, 1.55], [-0.02, 1.445], 0.04);
      for (const [y, h, grow] of [[1.262, 0.04, 0.022], [1.214, 0.034, 0.025], [1.16, 0.04, 0.03]]) sheet(B, q(110), fine ? 7 : 3, (u, v) => { const a = u * TAU, w = wrap(a), Y = y + (0.5 - v) * h - 0.006 * cos(a) + (y < 1.18 ? 0.02 * sin(a - 0.6) : 0), p = torso(a, max(1.118, Y), 0), g = grow + 0.005 * sin(PI * v) + 0.004 * ramp(1.3, 0.9, abs(w)) * relief(p[0], Y, 3), o = torso(a, max(1.118, Y), g); o[1] = Y; return o; }, { paint: DRESS, closed: true, from: [0, y, 0], thick: 0.006 });
      { const z = (x, y) => torso(Math.asin(clamp(x / 0.15, -0.9, 0.9)), y, 0.03)[2]; medal(M, "buckle", -0.013, 1.24, z(-0.013, 1.24) - 0.002, 0.0635, -0.05, 0); medal(M, "medal", 0.082, 1.152, z(0.082, 1.15) + 0.002, 0.047, 0.5, 0.05); }
      if (fine) for (const [x, y] of [[0.07, 1.256], [0.1, 1.252], [-0.1, 1.244], [0.095, 1.205], [-0.085, 1.21]]) { const p = torso(Math.asin(x / 0.155), y, 0.03); ball(M, x, y, p[2], 0.0048, few, BRASS); }
      yield* pause(slice);
      // The mantle: a hide, and shaggy fur over it from its edge up, each row over the one below.
      const span = (u) => lerp(OPEN, TAU - OPEN, u), hide = (u, v) => mantle(span(u), v);
      sheet(F, q(70), q(20), hide, { paint: FURRY, from: [0, 1.4, 0] }); sheet(F, q(70), q(20), hide, { paint: FURRY, from: [0, 1.4, 0], inward: true });
      const rows = Math.round(42 * sqrt(tufts)), wide = 0.0042 / sqrt(tufts) ** 0.85, P = [0, 0, 0], N = [0, 0, 0], D = [0, 0, 0];
      for (let j = rows; j >= 0; j--) {
        const t = lerp(0.0, 1, j / rows), n = Math.round((90 + 230 * t) * sqrt(tufts));
        for (let i = 0; i < n; i++) {
          const h1 = hash(i, j, 3), h2 = hash(i, j, 17), h3 = hash(i, j, 29), a = span(clamp((i + h1) / n, 0, 1)), tt = clamp(t + (h2 - 0.5) / rows, 0, 1), p = mantle(a, tt), e = mantle(a, tt + 0.03), r = mantle(a + 0.03, tt);
          let dx = e[0] - p[0], dy = e[1] - p[1], dz = e[2] - p[2], l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
          let ax = r[0] - p[0], ay = r[1] - p[1], az = r[2] - p[2]; l = hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
          let nx = ay * dz - az * dy, ny = az * dx - ax * dz, nz = ax * dy - ay * dx; l = (nx * p[0] + ny * 0.6 + nz * p[2] < 0 ? -1 : 1) * (hypot(nx, ny, nz) || 1); nx /= l; ny /= l; nz /= l;
          // It lies in locks, that part and curl one over another.
          const lock = noise(a * 11, tt * 8, 2) - 0.5, lift = 0.24 + 0.5 * h3 + 0.55 * bell(tt, 0.12), sway = lock * 2.6 + (h1 - 0.5) * 0.7;
          N[0] = nx; N[1] = ny; N[2] = nz; for (let c = 0; c < 3; c++) P[c] = p[c];
          D[0] = dx + nx * lift + ax * sway; D[1] = dy + ny * lift + ay * sway; D[2] = dz + nz * lift + az * sway; l = hypot(D[0], D[1], D[2]); D[0] /= l; D[1] /= l; D[2] /= l;
          tuft(F, P, N, D, (0.062 + 0.062 * h2) * (0.85 + 0.35 * tt), wide * (0.7 + 0.7 * h3), 0.22, 0.22 + 1.1 * noise(a * 16, tt * 13, 8) + 0.3 * h2, h3);
        }
        if ((j & 3) === 0) yield* pause(slice);
      }
      medal(M, "medal", -0.166, 1.592, 0.158, 0.049, -0.4, -0.22); medal(M, "medal", 0.162, 1.6, 0.158, 0.049, 0.4, -0.22); medal(M, "medal", -0.142, 1.512, -0.222, 0.049, PI + 0.42, -0.25);
    }
    // ---- her hips: dark hide, leather lappets, and the pouches at her right ----
    {
      const B = soft(trunk, "pelvis"), M = plate(trunk, "pelvis"), POUCH = picture("pouch");
      sheet(B, q(60), q(30), (u, v) => hips(u * TAU, lerp(1.14, 0.84, v), -0.004), { paint: DARK, closed: true, from: [0, 0.95, 0] });
      blob(B, 0, 0.87, -0.02, 0.115, 0.06, 0.12, 18, DARK);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        const mid = 0.95 + i * 0.45, half = 0.31, foot = 0.9 + 0.05 * hash(i, s + 3, 4);
        sheet(B, q(20), q(24), (u, v) => { const c = u * 2 - 1, a = mid + half * c, y = lerp(1.14, foot + 0.05 * abs(c) + 0.03 * hash(floor(u * 9), i, s + 8), v), p = hips(a, y, 0.022 + 0.006 * (i & 1) + 0.018 * v); return [s * p[0], y, p[2]]; }, { paint: (x, y, z, e, out, u, v) => { HIDE(x, y, z, e, out); tint(out, 150, 58, 20, 0.45 * ramp(0.55, 0.62, noise(u * 4 + i * 7, v * 3, s + 2))); tint(out, 160, 112, 72, 0.5 * bell(u - 0.12, 0.03) + 0.5 * bell(u - 0.88, 0.03)); }, from: [0, 1, 0], thick: 0.006 });
      }
      for (const [a, y0, w, h, lean] of [[-1.02, 1.06, 0.034, 0.074, 0.06], [-1.28, 0.94, 0.03, 0.058, 0.08]]) {
        const p = hips(a, y0, 0.06), c = cos(a), s = sin(a), on = (u, v) => [0.5 + 0.47 * sin(u * TAU), v * 0.98 + 0.01];
        sheet(B, q(56), q(50), (u, v) => {
          const b = u * TAU, e = v * PI, k = abs(sin(e)) ** 0.3, [i, j] = on(u, v), g = cos(b) > 0 ? 0.006 * rise(POUCH, i, j) : 0, x = w * pow(sin(b), 0.45) * k, d = (0.026 + g) * pow(cos(b), 0.45) * k, y = h * pow(cos(e), 0.6);
          return [p[0] + x * c + d * s + (y - h) * lean, y0 + y, p[2] - x * s + d * c];
        }, { paint: (x, y, z, e, out, u, v) => { HIDE(x, y, z, 1, out); const [i, j] = on(u, v); lay(POUCH, i, j, out, ramp(-0.3, 0.2, cos(u * TAU))); }, closed: true });
      }
      yield* pause(slice);
    }
    // ---- a leg: strong and bare, inked, a tall boot bound with straps under a cuff of fur ----
    {
      const T = soft(leg, "thigh"), B = soft(leg, "shin"), F = soft(leg, "foot"), R = girth("thigh"), INK = picture("thigh"), BOOT = picture("boot"), FOOT = picture("foot"), knee = (a, y) => R(a, (1.079 - y) / 0.6) * 1.03;
      const BARE = (x, y, z, e, out, u) => { SKIN(x, y, z, 1, out); const a = u * TAU, t = (0.985 - y) / 0.445, c = cos(a); lay(INK, wrapped(a, 0.42), clamp(t, 0.02, 0.98), out, (c > 0 ? 0.95 : 0.5) * ramp(1.0, 0.86, abs(sin(a))) * ramp(1.0, 0.95, y)); tint(out, 46, 33, 27, ramp(0.98, 1.0, y)); };
      sheet(T, q(90), q(110), (u, v) => { const a = u * TAU, y = lerp(1.05, 0.515, v), r = knee(a, y); return [sin(a) * r, y, cos(a) * r]; }, { paint: BARE, closed: true, from: [0, 0.75, 0] });
      sheet(B, q(60), q(24), (u, v) => { const a = u * TAU, y = lerp(0.585, 0.44, v), r = knee(a, y) * 0.985; return [sin(a) * r, y, cos(a) * r]; }, { paint: BARE, closed: true, from: [0, 0.5, 0] });
      const calf = (y) => 0.058 + 0.03 * ramp(0.12, 0.4, y), boot = (y) => clamp((0.47 - y) / 0.36, 0.01, 0.99);
      const BOUND = (x, y, z, e, out, u) => { put(out, 0, 0, 0, 1); lay(BOOT, wrapped(u * TAU, 0.44), boot(y), out); dull(out, 0.8); };
      sheet(B, q(110), q(130), (u, v) => { const a = u * TAU, y = lerp(0.48, 0.085, v), r = calf(y) + 0.006 * rise(BOOT, wrapped(a, 0.44), boot(y), 4) + 0.003 * sin(y * 95 + 2 * sin(a)); return [sin(a) * r, y, cos(a) * (r + 0.004) - (cos(a) < 0 ? 0.014 * ramp(0.2, 0.36, y) : 0)]; }, { paint: BOUND, closed: true });
      for (let i = 0; i < 6; i++) { const y = 0.39 - i * 0.043, r = calf(y) + 0.004; hoop(B, 0, y, -0.003, r, r + 0.007, 0.011 + 0.005 * hash(i, 2, 2), 0.0075, (i & 1 ? 1 : -1) * (0.022 + 0.014 * hash(i, 1, 1)), i * 2.1, i % 3 === 1 ? HIDE : STRAP, 44); }
      cuff(B, 0.475, 0.083, 0.036, 1150, 0.055, 1.15); cuff(B, 0.155, 0.064, 0.014, 200, 0.03, 0.8);
      // The boot's foot: a thick sole, a toe cap, straps over the arch.
      const along = (z) => clamp((z + 0.08) / 0.3, 0, 1);
      const sole = (z) => { const t = along(z); return (0.052 + 0.02 * sin(PI * clamp(t * 1.05 - 0.02, 0, 1)) + 0.006 * ramp(0.5, 0.75, t)) * (1 - 0.5 * ramp(0.86, 1, t) ** 2) * (0.72 + 0.28 * ramp(0, 0.1, t)); };
      const top = (z) => { const t = along(z); return lerp(0.145, 0.072, ramp(0.24, 0.74, t)) * (1 - 0.4 * ramp(0.88, 1, t)) + 0.008 * bell(t - 0.85, 0.09); };
      const upper = (z, a, g) => { const c = cos(a), h = top(z); return [pow(sin(a), 0.75) * (sole(z) + g), max(0.02, 0.032 + c * (c > 0 ? h - 0.032 + g : 0.014)), z]; }, over = (a, z) => [0.5 + 0.36 * wrap(a) / 1.6, clamp(lerp(0.05, 0.97, ramp(0.2, 1, along(z))), 0, 1)];
      sheet(F, q(70), q(80), (u, v) => { const a = u * TAU, z = lerp(-0.08, 0.22, v), [i, j] = over(a, z); return upper(z, a, v === 0 || v === 1 ? -0.03 : 0.003 * rise(FOOT, i, j, 4) * ramp(1.7, 1.2, abs(wrap(a)))); }, { paint: (x, y, z, e, out, u) => { HIDE(x, y, z, 1, out); const a = u * TAU, [i, j] = over(a, z); lay(FOOT, i, j, out, ramp(1.9, 1.3, abs(wrap(a)))); dull(out, 0.8); }, closed: true });
      sheet(F, q(40), q(6), (u, v) => { const a = u * TAU, c = cos(a), z = 0.07 + c * 0.157, w = sole(clamp(z, -0.075, 0.21)) + 0.008, k = v < 0.02 || v > 0.98 ? 0.9 : 1; return [Math.sign(sin(a)) * min(abs(sin(a)) * 0.15, w) * k, 0.03 * (1 - v) + 0.001, 0.07 + c * 0.157 * k]; }, { paint: DARK, closed: true });
      for (const [z, w] of [[0.045, 0.02], [0.09, 0.018]]) sheet(F, q(30), fine ? 4 : 3, (u, v) => { const a = lerp(-1.7, 1.7, u); return upper(z + (v - 0.5) * w + 0.012 * sin(a * 1.2 + z * 40), a, 0.002 + 0.007 * sin(PI * v) ** 0.5); }, { paint: STRAP, from: [0, 0.02, z] });
      yield* pause(slice);
    }
    // ---- an arm: inked, a band above, a laced bracer under fur; and her hands, closed ----
    {
      const A = soft(arm, "upperArm"), F = soft(arm, "forearm"), UP = girth("upperArm"), LOW = girth("forearm"), INK = picture("arm"), BRACE = picture("bracer");
      sheet(A, q(64), q(80), (u, v) => { const a = u * TAU, y = lerp(1.47, 1.085, v), t = (1.445 - y) / 0.335, r = UP(a, t) * lerp(1.12, 1.24, ramp(0, 0.5, t)) * (1 - 0.14 * ramp(0.88, 1.05, (1.445 - y) / 0.335)) * sqrt(max(0.02, 1 - ramp(1.42, 1.475, y) ** 2)); return [sin(a) * r, y, cos(a) * r]; }, { closed: true, from: [0, 1.3, 0], paint: (x, y, z, e, out, u) => {
        SKIN(x, y, z, 1, out); const a = wrap(u * TAU), t = clamp((1.37 - y) / 0.29, 0.03, 0.8); lay(INK, lerp(0.16, 0.82, 0.5 + 0.5 * cos(a)), t, out, 0.95 * ramp(1.13, 1.17, y));
      } });
      hoop(A, 0, 1.345, 0, 0.066, 0.066, 0.03, 0.007, 0.004, 1, HIDE, 44); hoop(A, 0, 1.345, 0, 0.071, 0.071, 0.009, 0.004, 0.004, 1, BRASS, 44);
      const fore = (a, y) => LOW(a, (1.115 - y) / 0.335) * 1.06, sleeve = curve([[0.79, 0.048], [0.87, 0.05], [0.96, 0.058], [1.06, 0.066]]);
      sheet(F, q(50), q(36), (u, v) => { const a = u * TAU, y = lerp(1.14, 0.795, v), r = fore(a, y); return [sin(a) * r, y, cos(a) * r]; }, { paint: SKIN, closed: true, from: [0, 0.95, 0] });
      blob(F, 0, 1.108, 0, 0.054, 0.056, 0.055, 40, SKIN);
      const tall = (y) => clamp((1.05 - y) / 0.24, 0.01, 0.8);
      sheet(F, q(80), q(76), (u, v) => { const a = u * TAU, y = lerp(1.055 + 0.01 * cos(a), 0.8 - 0.01 * cos(a), v), r = sleeve(y) + 0.004 * rise(BRACE, wrapped(a), tall(y), 3) + 0.004 * bell(v - 1, 0.05); return [sin(a) * r, y, cos(a) * r]; }, { paint: (x, y, z, e, out, u) => { put(out, 0, 0, 0, 1); lay(BRACE, wrapped(u * TAU), tall(y), out); dull(out, 0.85); }, closed: true, thick: 0.006 });
      for (const [y, w] of [[1.012, 0.02], [0.918, 0.013], [0.842, 0.024]]) { hoop(F, 0, y, 0, sleeve(y) + 0.002, sleeve(y) + 0.002, w, 0.0065, 0.006, y * 40, STRAP, 40); if (fine) for (const s of [-1, 1]) ball(plate(arm, "forearm"), s * 0.014, y + 0.003, sleeve(y) + 0.007, 0.0045, few, IRON); }
      cuff(F, 1.066, 0.066, 0.02, 640, 0.044);
      const LIVE = (x, y, z, nx, ny, nz, out) => { SKIN(x, y, z, 1, out); tint(out, 150, 78, 54, 0.35 * ramp(0.2, 0.9, noise(x * 60, y * 60, z * 60))); };
      for (const s of [0, 1]) pour(soft(arm, "hand" + s), "hand", s ? () => {} : (p) => { p[0] = -p[0]; }, LIVE, !s);
      // Bound at the wrist, where the hand goes into its sleeve.
      for (const s of [0, 1]) sheet(soft(arm, "hand" + s), q(40), q(16), (u, v) => { const a = u * TAU, k = 0.003 * sin(v * 22); return [sin(a) * (0.035 + k + 0.006 * v), 1 + cos(a) * (0.05 + k), lerp(0.072, 0.125, v)]; }, { paint: STRAP, closed: true, from: [0, 1, 0.1], thick: 0.004 });
      yield* pause(slice);
    }
    // ---- the axe: a wrapped haft, a square iron head on it and a bearded blade, cut with knots ----
    {
      const W = soft(axe, "axe"), M = plate(axe, "axe"), IMG = picture("axe"), HAFT = picture("haft"), Y0 = 1.44;
      // Where (y along the haft past the head's middle, z out along the blade) is in the picture, in its points.
      const on = (y, z) => { const s = y * 294.2, d = z * 294.2; return [(42 - 0.47 * s + 0.88 * d - 20) / 80, (407 + 0.88 * s + 0.47 * d - 378) / 132]; };
      const STEEL = (x, y, z, e, out) => { put(out, 0, 0, 0, 1); const [s, t] = on(y - Y0, max(z, -0.03)); lay(IMG, s, t, out); const dim = out[0] + out[1] + out[2]; tint(out, 92, 86, 82, ramp(90, 30, dim)); out[0] *= 1.12; out[1] *= 1.12; out[2] *= 1.12; };
      const wound = (y) => ((y - 0.86) / 0.19 % 1 + 1) % 1;
      sheet(W, q(28), q(150), (u, v) => { const a = u * TAU, y = lerp(0.8, Y0 + 0.02, v), r = 0.02 + 0.003 * rise(HAFT, wrapped(a, 0.42), wound(y), 4) + 0.002 * sin(y * 190); return [sin(a) * r, y, cos(a) * r]; }, { paint: (x, y, z, e, out, u) => { put(out, 0, 0, 0, 1); lay(HAFT, wrapped(u * TAU, 0.42), wound(y) * 0.9 + 0.05, out); }, closed: true, from: [0, 1.1, 0] });
      ball(M, 0, 0.8, 0, 0.024, few + 3, IRON); ball(M, 0, Y0 + 0.085, 0, 0.019, few + 3, IRON);
      const f = (t) => Math.sign(t) * abs(t) ** 0.22;
      sheet(M, q(56), q(40), (u, v) => { const a = u * TAU, e = v * PI, k = abs(sin(e)) ** 0.16; return [0.034 * f(sin(a)) * k, Y0 + 0.066 * f(cos(e)), 0.004 + 0.046 * f(cos(a)) * k]; }, { paint: STEEL, closed: true, dent: 0.003 });
      const HI = [[0, 0.03, -0.04], [0.45, 0.092, -0.002], [0.8, 0.135, 0.012], [1, 0.172, -0.05]], LO = [[0, 0.024, 0.056], [0.4, 0.05, 0.09], [0.75, 0.1, 0.165], [1, 0.192, 0.275]];
      const edge = [HI, LO].map((K) => [curve(K.map((k) => [k[0], k[1]])), curve(K.map((k) => [k[0], k[2]]))]);
      for (const s of [-1, 1]) sheet(M, q(90), q(120), (w, v) => {
        const z = lerp(edge[0][0](w), edge[1][0](w), v) + 0.05 * w * w * sin(PI * v) ** 0.8, y = lerp(edge[0][1](w), edge[1][1](w), v), [i, j] = on(y, z), rim = ramp(0, 0.05, min(v, 1 - v)), body = lerp(0.022, 0.011, ramp(0, 0.45, w)) * (1 - ramp(0.76, 1, w) * 0.95) * (0.25 + 0.75 * rim);
        return [s * (body + 0.003 * rim * ramp(0.95, 0.7, w) * rise(IMG, i, j, 3)), Y0 + y, z];
      }, { from: [-s, Y0 + 0.05, 0.1], paint: (x, y, z, e, out, w) => { STEEL(x, y, z, e, out); tint(out, 176, 170, 164, 0.35 * ramp(0.86, 0.98, w)); } });
      yield* pause(slice);
    }
    // ---- the shield, facing +z about its grip at (0, 1, 0) ----
    {
      const R = 0.36, Z = 0.075, W = soft(shield, "shield"), M = plate(shield, "shield"), FACE = picture("shield"), dome = (d) => Z + 0.035 * (1 - (d / R) ** 2), boards = 8, seam = (x) => ramp(0.07, 0.02, abs(((x / R + 1) / 2 * boards + 0.5) % 1 - 0.5)), nu = near ? 136 : fine ? 70 : 36;
      const on = (x, y) => [0.5 + 0.455 * x / R, 0.5 - 0.455 * y / R];
      const side = (g, paint, inward) => sheet(W, inward ? q(120) : nu, inward ? q(64) : nu, (u, v) => { const x = lerp(-1, 1, u) * R * 0.985, y = sqrt(max(0, R * R * 0.975 - x * x)) * (v * 2 - 1), [s, t] = on(x, y); return [x, 1 + y, dome(hypot(x, y)) + g + (inward ? 0.003 * seam(x) : 0.0035 * rise(FACE, s, t, 3) - 0.0025 * seam(x))]; }, { paint, from: [0, 1, inward ? 9 : -9] });
      side(0, (x, y, z, e, out) => { put(out, 0, 0, 0, 1); const [s, t] = on(x, y - 1); lay(FACE, s, t, out); dull(out, 0.92); tint(out, 40, 20, 12, 0.5 * seam(x)); }, false);
      side(-0.018, (x, y, z, e, out) => { put(out, 124, 82, 48, 0.36 + 0.5 * noise(x * 90, y * 7, z * 90) + 0.35 * noise(x * 20, y * 5, z * 20)); tint(out, 22, 14, 10, 0.85 * seam(x)); }, true);
      const round = near ? 12 : fine ? 8 : 5;
      // Its rim is iron before and wood behind.
      sheet(M, q(140), round, (u, v) => { const a = u * TAU, b = v * TAU, k = 1 + 0.12 * (noise(sin(a) * 9 + 4, cos(a) * 9, 2) - 0.5), d = R - 0.004 + pow(cos(b), 0.6) * 0.02 * k; return [sin(a) * d, 1 + cos(a) * d, Z - 0.008 + pow(sin(b), 0.6) * 0.022 * k]; }, { closed: true, from: null, paint: (x, y, z, e, out) => { IRON(x, y, z, e, out); tint(out, 132, 88, 48, 0.8 * ramp(Z + 0.002, Z - 0.012, z) * (0.6 + 0.5 * noise(x * 40, y * 40, 3))); } });
      if (fine) for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; ball(M, sin(a) * (R - 0.006), 1 + cos(a) * (R - 0.006), Z + 0.013, 0.0072, few, IRON); }
      // The boss: a flange riveted down, and a dome.
      sheet(M, q(64), q(34), (u, v) => { const a = u * TAU, d = 0.125 * v, h = v < 0.74 ? 0.08 * sqrt(max(0, 1 - (v / 0.76) ** 2)) + 0.007 : 0.009 - 0.012 * ramp(0.95, 1, v); return [sin(a) * d, 1 + cos(a) * d, dome(d) + h]; }, { closed: true, from: [0, 1, -1], paint: (x, y, z, e, out, u, v) => { IRON(x, y, z, e, out); const k = v < 0.72 ? 0.78 : 0.95; out[0] *= k; out[1] *= k; out[2] *= k; }, dent: 0.003 });
      if (fine) for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; ball(M, sin(a) * 0.109, 1 + cos(a) * 0.109, dome(0.109) + 0.01, 0.0052, few, IRON); }
      for (const y of [1.17, 0.83]) sheet(W, q(30), 4, (u, v) => [lerp(-0.29, 0.29, u), y + (v - 0.5) * 0.05, dome(0.2) - 0.024 - 0.014 * sin(PI * v) ** 0.5], { paint: STRAP, from: [0, y, 9] });
      tress(W, [[0, 1.16, Z + 0.004], [0, 1.1, 0.008], [0, 1, 0], [0, 0.9, 0.008], [0, 0.84, Z + 0.004]], [1, 0, 0], () => 0.0175, few + 2, q(40), HIDE);
      yield* pause(slice);
    }
    // The picture is lit already, so what stands over a point darkens it by half of what it would.
    for (const set of [trunk, crown, leg, arm, axe, shield]) {
      const all = Object.values(set).flatMap((p) => [p.plate, p.soft].filter(Boolean)), was = all.map((M) => M.pigment.slice()); yield* shade(set, slice);
      all.forEach((M, i) => { const a = M.pigment, b = was[i]; for (let k = 0; k < a.length; k++) a[k] = (a[k] + b[k]) * 0.5; });
    }
    const out = finish({ ...trunk, ...crown, ...leg, ...arm, ...axe, ...shield, ...hair }, JOINTS, { axe: 0.14, shield: 0.1, pelvis: 0.06 }, 0.07);
    for (const part of Object.values(out)) for (const g of Object.values(part)) for (let i = 0; i < g.verts.length; i++) g.verts[i] *= S;
    return yield* pack(out, slice);
  };
  const mesh = [0, 1, 2].map((level) => cachedSteps(buildSteps(level)));

  // ---------- her cloth ----------
  // The cloak's length and breadths; its colours, its stave, its knotwork and its torn hem are the picture's.
  const CLOAK = { long: 1.41, top: 0.7, foot: 1.12 };
  const tear = (u, seed, n, deep) => { const g = u * n + seed * 3.7, k = floor(g), w = g - k; return deep * ((0.25 + 0.75 * hash(k, seed, 41)) * abs(w * 2 - 1) ** 1.2 + 0.25 * noise(u * n * 3, seed, 2)); };
  const ragged = (P) => (u) => { const x = clamp(u, 0, 1) * (P.rag.length - 1), i = min(P.rag.length - 2, floor(x)); return lerp(P.rag[i], P.rag[i + 1], x - i); };
  // A grid's four points and weights about `g` along `n` cells, for a curve through them.
  const across = (g, n, at, w, o) => {
    const i = min(n - 1, floor(g)), t = g - i, t2 = t * t, t3 = t2 * t;
    at[o] = max(0, i - 1); at[o + 1] = i; at[o + 2] = i + 1; at[o + 3] = min(n, i + 2);
    w[o] = (-t + 2 * t2 - t3) / 2; w[o + 1] = (2 - 5 * t2 + 3 * t3) / 2; w[o + 2] = (t + 4 * t2 - 3 * t3) / 2; w[o + 3] = (t3 - t2) / 2;
  };
  // What is drawn of a cloth of `nu` by `nv` cells: `cu` by `cv` cells curved through its points, both its sides.
  const skin = (cu, cv, nu, nv, rag, paint, slit) => {
    const cols = cu + 1, side = cols * (cv + 1), verts = new Float64Array(side * 6), pigment = new Uint8Array(side * 6), faces = [], least = Array.from({ length: cols }, (_, i) => rag(i / cu)), even = min(...least) * 0.97, knee = even / (least.reduce((a, b) => a + b, 0) / cols), reach = (i, j) => { const t = j / cv; return t < knee ? t / knee * even : lerp(even, least[i], (t - knee) / (1 - knee)); }, ui = new Uint8Array(cols * 4), uw = new Float64Array(cols * 4), vi = new Uint8Array(side * 4), vw = new Float64Array(side * 4), row = new Float64Array((nv + 1) * 3), RGB = [0, 0, 0, 0];
    // Its rows lie even to where its shortest thread ends, and only below run out along its tears.
    for (let i = 0; i < cols; i++) { across(i / cu * nu, nu, ui, uw, i * 4); for (let j = 0; j <= cv; j++) across(reach(i, j) * nv, nv, vi, vw, (j * cols + i) * 4); }
    for (let j = 0; j <= cv; j++) for (let i = 0; i < cols; i++) for (const back of [0, 1]) {
      paint(i / cu, reach(i, j), back, RGB);
      const o = (back * side + j * cols + i) * 3; for (let c = 0; c < 3; c++) pigment[o + c] = clamp(RGB[c], 0, 255);
    }
    for (let j = 0; j < cv; j++) for (let i = 0; i < cu; i++) {
      if (slit(i / cu, j / cv)) continue;
      const a = j * cols + i, b = a + cols, color = [pigment[a * 3], pigment[a * 3 + 1], pigment[a * 3 + 2]];
      faces.push({ i: [a, b, b + 1, a + 1], color, emissive: 0 }, { i: [a + 1 + side, b + 1 + side, b + side, a + side], color, emissive: 0 });
    }
    const geometry = BL.compactGeometry.packMoving({ verts, faces, lines: [], smooth: true, dynamic: true, revision: 0, vertexPigment: pigment });
    const write = (L) => {
      for (let i = 0; i < cols; i++) {
        const o = i * 4, a = ui[o] * 3, b = ui[o + 1] * 3, c = ui[o + 2] * 3, d = ui[o + 3] * 3, wa = uw[o], wb = uw[o + 1], wc = uw[o + 2], wd = uw[o + 3];
        for (let j = 0, r = 0, at = 0; j <= nv; j++, at += (nu + 1) * 3) for (let k = 0; k < 3; k++, r++) row[r] = L[at + a + k] * wa + L[at + b + k] * wb + L[at + c + k] * wc + L[at + d + k] * wd;
        for (let j = 0; j <= cv; j++) {
          const p = (j * cols + i) * 4, q = (j * cols + i) * 3, e = vi[p] * 3, f = vi[p + 1] * 3, g = vi[p + 2] * 3, h = vi[p + 3] * 3;
          for (let k = 0; k < 3; k++) verts[q + k] = verts[side * 3 + q + k] = (row[e + k] * vw[p] + row[f + k] * vw[p + 1] + row[g + k] * vw[p + 2] + row[h + k] * vw[p + 3]) * S;
        }
      }
    };
    let points = null;
    /** Its grid through the last points it was given. The renderer asks for it only in a frame that shows the cloth. */
    geometry.settle = () => { if (points) { write(points); points = null; } };
    /** Drawn through the points `L`, which are in her own frame. */
    const draw = (L) => { points = L; geometry.revision++; };
    return { geometry, draw };
  };
  // The air: `G` her weight's pull and `AIR` how hard it holds cloth square to it and along it, all in her units.
  const G = 9.81 / U, AIR = { square: 2.7, along: 0.5 }, WIND = [0, 0, 0], TURNS = 5, FLOOR = 0.03;
  // The limbs cloth lies over (`limbsOf`), each two ends and a breadth: her trunk, her seat, her legs, and last her arms.
  const LIMBS = new Float64Array(11 * 7), BODY = 7, ALL = 11;
  // Points kept in the world, `X`, taken with her from where she was, `from`, to where she is, `me`.
  const along = (X, from, me) => {
    const turn = me.yaw - from.yaw, sn = sin(turn), cs = cos(turn), fx = from.x / U, fz = from.z / U, mx = me.x / U, mz = me.z / U;
    for (let o = 0; o < X.length; o += 3) { const x = X[o] - fx, z = X[o + 2] - fz; X[o] = mx + x * cs + z * sn; X[o + 2] = mz + z * cs - x * sn; }
  };
  const BACK = -1, FRONT = 1, ROUND = 0;
  /**
   * A cloth hung from `node` (`joint` in the model): `nu` by `nv` cells, `lay(u, v)` where it starts, `long`, `top` and
   * `foot` its length and breadths. `lies` is where it keeps to her: behind, before or all round. `held` rows under its top
   * are drawn toward where they were laid. `skins` are what is drawn of it, near and far.
   */
  const weave = ({ nu, nv, joint, lay, long, top, foot, lies, held, limbs, clear = 0, stiff = 0.06, skins }) => {
    const cols = nu + 1, n = cols * (nv + 1), X = new Float64Array(n * 3), P = new Float64Array(n * 3), L = new Float64Array(n * 3), pins = cols * (held + 1), home = new Float64Array(pins * 3), was = new Float64Array(pins * 3), goal = new Float64Array(pins * 3), laid = new Float64Array(n * 3), drop = long / nv;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = lay(i / nu, j / nv), o = (j * cols + i) * 3; for (let c = 0; c < 3; c++) { laid[o + c] = p[c] - joint[c]; if (o < pins * 3) home[o + c] = laid[o + c]; } }
    // Its threads: along and down, then across each cell, then over two cells, which keeps it from creasing sharp.
    const ends = [], rests = [], gives = [], wide = (j) => lerp(top, foot, j / nv) / nu, tie = (a, b, rest, give) => { ends.push(a, b); rests.push(rest); gives.push(give); };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = j * cols + i;
      if (j && i < nu) tie(a, a + 1, wide(j), 1);
      if (j < nv) tie(a, a + cols, drop, 1);
      if (j < nv && i < nu) { const d = hypot((wide(j) + wide(j + 1)) / 2, drop); tie(a, a + cols + 1, d, 0.4); tie(a + 1, a + cols, d, 0.4); }
      if (j && i < nu - 1) tie(a, a + 2, wide(j) * 2, stiff);
      if (j < nv - 1) tie(a, a + cols * 2, drop * 2, 0.16);
    }
    const E = Uint16Array.from(ends), R = Float64Array.from(rests), K = Float64Array.from(gives), ties = R.length;
    // Its held points where her body has them now, `home` into the world.
    const pin = (to, node, me, from, count) => {
      const sn = sin(me.yaw), cs = cos(me.yaw), q = node.quaternion, px = node.position.x / S, py = node.position.y / S, pz = node.position.z / S;
      for (let o = 0; o < count * 3; o += 3) { quat.rotateVec(TURN, q, from[o], from[o + 1], from[o + 2]); const x = px + TURN[0], z = pz + TURN[2]; to[o] = me.x / U + x * cs + z * sn; to[o + 1] = py + TURN[1]; to[o + 2] = me.z / U - x * sn + z * cs; }
    };
    // How long its last step was: its points' speed is what they moved in it.
    let last = 0;
    /** Hung afresh, at rest. */
    const hang = (node, me) => { last = 0; pin(X, node, me, laid, n); P.set(X); pin(goal, node, me, home, pins); };
    /** As it lay on her when she was at `from`, at rest. */
    const carry = (from, node, me) => { last = 0; along(X, from, me); P.set(X); pin(goal, node, me, home, pins); };
    const solve = (h, me, t) => {
      const keep = last ? min(3, h / last) : 0; last = h;
      const sn = sin(me.yaw), cs = cos(me.yaw), hh = h * h, mx = me.x / U, mz = me.z / U;
      for (let j = 1, o = cols * 3; j <= nv; j++) for (let i = 0; i <= nu; i++, o += 3) {
        const l = i ? o - 3 : o, r = i < nu ? o + 3 : o, u = o - cols * 3, d = j < nv ? o + cols * 3 : o, ax = X[r] - X[l], ay = X[r + 1] - X[l + 1], az = X[r + 2] - X[l + 2], bx = X[d] - X[u], by = X[d + 1] - X[u + 1], bz = X[d + 2] - X[u + 2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const m = sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= m; ny /= m; nz /= m;
        const vx = (X[o] - P[o]) * keep, vy = (X[o + 1] - P[o + 1]) * keep, vz = (X[o + 2] - P[o + 2]) * keep, wx = WIND[0] - vx / h, wy = WIND[1] - vy / h, wz = WIND[2] - vz / h, f = (wx * nx + wy * ny + wz * nz) * AIR.square;
        P[o] = X[o]; P[o + 1] = X[o + 1]; P[o + 2] = X[o + 2];
        X[o] += vx + (nx * f + wx * AIR.along) * hh; X[o + 1] += vy + (ny * f + wy * AIR.along - G) * hh; X[o + 2] += vz + (nz * f + wz * AIR.along) * hh;
      }
      for (let o = 0; o < cols * 3; o++) X[o] = lerp(was[o], goal[o], t);
      for (let j = 1, o = cols * 3; j <= held; j++) { const k = 0.4 / j; for (let i = 0; i < cols * 3; i++, o++) X[o] += (lerp(was[o], goal[o], t) - X[o]) * k; }
      for (let turn = 0; turn < TURNS; turn++) for (let c = 0; c < ties; c++) {
        const ia = E[c * 2], a = ia * 3, b = E[c * 2 + 1] * 3, dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2], d = sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, k = (d - R[c]) / d * K[c] * (ia < cols ? 1 : 0.5);
        if (ia >= cols) { X[a] += dx * k; X[a + 1] += dy * k; X[a + 2] += dz * k; }
        X[b] -= dx * k; X[b + 1] -= dy * k; X[b + 2] -= dz * k;
      }
      for (let j = 1, o = cols * 3; j <= nv; j++) {
        const most = drop * j * 1.015;
        for (let i = 0; i <= nu; i++, o += 3) {
          // No longer than it was woven, whatever pulls at it.
          const c = i * 3, tx = X[o] - X[c], ty = X[o + 1] - X[c + 1], tz = X[o + 2] - X[c + 2], far = tx * tx + ty * ty + tz * tz;
          if (far > most * most) { const k = most / sqrt(far); X[o] = X[c] + tx * k; X[o + 1] = X[c + 1] + ty * k; X[o + 2] = X[c + 2] + tz * k; }
          // Out over each limb it is in, to the side of her it keeps to, and slowed where it rubs.
          let sx = sn * lies, sz = cs * lies;
          if (lies === ROUND) { sx = X[o] - mx; sz = X[o + 2] - mz; const l = sqrt(sx * sx + sz * sz) || 1; sx /= l; sz /= l; }
          for (let b = 0; b < limbs * 7; b += 7) {
            const ax = LIMBS[b], ay = LIMBS[b + 1], az = LIMBS[b + 2], bx = LIMBS[b + 3] - ax, by = LIMBS[b + 4] - ay, bz = LIMBS[b + 5] - az, r = LIMBS[b + 6] + clear, w = clamp(((X[o] - ax) * bx + (X[o + 1] - ay) * by + (X[o + 2] - az) * bz) / (bx * bx + by * by + bz * bz || 1), 0, 1);
            let dx = X[o] - ax - bx * w, dy = X[o + 1] - ay - by * w, dz = X[o + 2] - az - bz * w; const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= r * r) continue;
            const s = dx * sx + dz * sz; if (s < 0) { dx -= 2 * s * sx; dz -= 2 * s * sz; }
            const k = r / (sqrt(d2) || 1e-6);
            X[o] = ax + bx * w + dx * k; X[o + 1] = ay + by * w + dy * k; X[o + 2] = az + bz * w + dz * k;
            P[o] += (X[o] - P[o]) * 0.25; P[o + 1] += (X[o + 1] - P[o + 1]) * 0.25; P[o + 2] += (X[o + 2] - P[o + 2]) * 0.25;
          }
          if (X[o + 1] < FLOOR) { X[o + 1] = FLOOR; P[o] += (X[o] - P[o]) * 0.5; P[o + 2] += (X[o + 2] - P[o + 2]) * 0.5; }
        }
      }
    };
    /** `dt` s on, her body having moved to where `node` and `me` have it. */
    const step = (dt, node, me) => { was.set(goal); pin(goal, node, me, home, pins); solve(dt / 2, me, 0.5); solve(dt / 2, me, 1); };
    const draw = (me, coarse) => {
      const sn = sin(me.yaw), cs = cos(me.yaw), mx = me.x / U, mz = me.z / U;
      for (let o = 0; o < n * 3; o += 3) { const x = X[o] - mx, z = X[o + 2] - mz; L[o] = x * cs - z * sn; L[o + 1] = X[o + 1]; L[o + 2] = x * sn + z * cs; }
      skins[coarse ? 1 : 0].draw(L);
    };
    return { X, cols, nv, hang, carry, step, draw, skins };
  };
  const TURN = [0, 0, 0];
  // A braid: `n` lengths of `L` from a point on her head, a point at each joint, kept in the world as cloth is.
  const Chain = (n, L) => {
    const X = new Float64Array((n + 1) * 3), P = new Float64Array((n + 1) * 3);
    let last = 0;
    const hang = (x, y, z) => { last = 0; for (let i = 0; i <= n; i++) { X[i * 3] = x; X[i * 3 + 1] = y - i * L; X[i * 3 + 2] = z; } P.set(X); };
    const carry = (from, me) => { last = 0; along(X, from, me); P.set(X); };
    const step = (dt, x, y, z, keep) => {
      const slow = last ? exp(-1.6 * dt) * min(3, dt / last) : 0; last = dt;
      for (let o = 3; o < (n + 1) * 3; o++) { const v = (X[o] - P[o]) * slow; P[o] = X[o]; X[o] += v - (o % 3 === 1 ? G * dt * dt : 0); }
      X[0] = x; X[1] = y; X[2] = z;
      for (let turn = 0; turn < 6; turn++) {
        for (let i = 1; i <= n; i++) keep(X, i * 3, P);
        for (let i = 0; i < n; i++) { const a = i * 3, b = a + 3, dx = X[b] - X[a], dy = X[b + 1] - X[a + 1], dz = X[b + 2] - X[a + 2], d = hypot(dx, dy, dz) || 1e-6, k = (d - L) / d * (i ? 0.5 : 1); if (i) { X[a] += dx * k; X[a + 1] += dy * k; X[a + 2] += dz * k; } X[b] -= dx * k; X[b + 1] -= dy * k; X[b + 2] -= dz * k; }
      }
    };
    return { X, hang, carry, step, n };
  };

  // ---------- her poses, as keep-draugr.js's ----------
  const N = 21, V = (...v) => Float64Array.from(v);
  // As she stands and walks: the axe hung low at her right, its head before her so her thumb lies to the left of the haft and her fingers round it from the right, the shield before her left side. `HAIL`: the axe held high.
  const REST = V(-0.4, 0.84, -0.02, -0.24, -0.58, 0.78, 0, -0.8, -0.6, 0.43, 0.98, 0.16, 0.78, 0.04, 0.6, 0.05, 0, 0.02, -0.05, 0, 0.02);
  const HAIL = V(-0.36, 1.6, 0.2, -0.16, 0.97, 0.1, 0.35, 0, 0.93, 0.42, 0.97, 0.2, 0.62, 0.05, 0.78, 0.05, 0, -0.05, 0.12, -0.04, 0.02);
  // How long each of the three cuts takes her, s.
  const DRILL = [1.1, 1, 1.5];

  // ---------- her life ----------
  // Her round: her place's posts, one after another, `slot` s from each to the next. At its `drill`, if it has one, she
  // goes through her cuts, with nobody within `clear` m.
  const SPOTS = BL.keepLayout.FREY_SPOTS, TALK = BL.keepLayout.FREY.talk, WALK = { slot: 16, speed: 1.5, accel: 1.5, turn: 1.7, there: 0.35, clear: 11 };
  // Whoever comes within `near` m she turns to and hails, once until they have been `far` off or her place's `again` s are gone; she
  // stands with them `hold` s. She walks into nobody `close` before her.
  const GREET = { near: 8.5, far: 15, hold: 4.6, close: 4, look: 11, neck: 1.05 };
  // The visitor within `near` m of her, their feet under `tall`, she warns: she faces them and backs off at `speed` till
  // they are `free` off. Still that near `heed` s on, they are struck: she comes at them (`rush` m/s, to `stop` m) in one cut
  // of `cut` s, which lands `hit` of the way through on whoever is within `reach` before her. Kept clear of for `last` s, or
  // `after` s from a blow, she is easy again.
  const GUARD = { near: 2.9, tall: 3.6, free: 4.4, speed: 2.1, heed: 2, last: 4, rush: 3.4, stop: 2, cut: 0.95, hit: 0.46, reach: 4, arc: 1.2, after: 1.6, turn: 3.6 };
  const CALM = 0, WARNS = 1, STRIKES = 2, RESTS = 3, READY = CUTS[1][3][1];
  // The light in her eyes then: how far before each, and how big, more and less as it burns.
  const FLARE = { out: 0.021, size: 0.085 };
  // Her levels change past these many metres from the eye, and back `KEEP` of the way; past `STILL` her cloth holds still.
  const FAR = [16, 42], KEEP = 0.88, STILL = 70;
  const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], E = [0, 0, 0], T = [0, 0, 0], TMP = new Float64Array(N);
  const mix = (out, a, b, t) => { for (let i = 0; i < N; i++) out[i] = a[i] + (b[i] - a[i]) * t; };
  // Where (x, y, z) of `node`'s own is, `node` being at `at`, into `out`.
  const off = (out, node, at, x, y, z) => { quat.rotateVec(T, node.quaternion, x, y, z); out[0] = at[0] + T[0]; out[1] = at[1] + T[1]; out[2] = at[2] + T[2]; };

  // A hand about what it holds along (yx, yy, yz), its wrist toward its elbow, (wx, wy, wz) from it: a haft lies aslant in it.
  const clasp = (q, yx, yy, yz, wx, wy, wz) => { const k = 0.8 * (yx * wx + yy * wy + yz * wz) / (wx * wx + wy * wy + wz * wz); frame(q, yx - wx * k, yy - wy * k, yz - wz * k, wx, wy, wz); };

  const create = (lite) => {
    const node = createNode({ scale: { x: BIG, y: BIG, z: BIG } }), M = mesh.map((m, i) => lite && i < 2 ? null : m()), wears = [];
    const part = (name) => {
      let n = null;
      // Some of her small metal is not on her from afar.
      for (const kind of ["soft", "plate"]) if (M.some((m) => m && m[name][kind])) { const at = M.map((m) => m && m[name][kind] || null), g = createNode(n ? { geometry: at[2] } : { geometry: at[2], quaternion: quat.create() }); if (n) addChild(n, g); else n = g; wears.push({ n: g, at }); }
      addChild(node, n); return n;
    };
    const pair = (name) => [part(name), part(name)], many = (name, n) => Array.from({ length: n }, (_, i) => part(name + i));
    const R = { step: 0, pelvis: part("pelvis"), chest: part("chest"), head: part("head"), axe: part("axe"), shield: part("shield"), upperArm: pair("upperArm"), forearm: pair("forearm"), hand: [part("hand0"), part("hand1")], thigh: pair("thigh"), shin: pair("shin"), foot: pair("foot") };
    const flares = EYES.map(([x, y, z]) => { const o = JOINTS.head, n = createNode({ geometry: BL.keepModels.eyeFlare(), visible: false, sightHidden: true, position: { x: (x - o[0]) * S, y: (y - o[1]) * S, z: (z + FLARE.out - o[2]) * S } }); addChild(R.head, n); return n; });
    const tail = many("tail", TAIL.n), lockL = many("lock", LOCK.n), lockR = many("lock", LOCK.n);
    // The cloak, from under the fur round her back; the skirt, open before; and the long cloth at her belt.
    const never = () => false, fold = (u, n, k) => 1 - k + k * cos(u * TAU * n + 1.3 * sin(u * 17));
    const cloth = (o, near, far, rag, paint, slit) => { const w = weave({ ...o, skins: [lite ? null : skin(near[0], near[1], o.nu, o.nv, rag, paint, slit), skin(far[0], far[1], o.nu, o.nv, rag, paint, never)] }); w.node = createNode({ geometry: w.skins[1].geometry }); addChild(node, w.node); return w; };
    const CLOAKED = picture("cloak"), APRON = picture("apron");
    const cloakAt = (u, v) => { const a = lerp(1.42, TAU - 1.42, u), k = 1 + 0.5 * v; return [sin(a) * 0.262 * k, 1.545 - CLOAK.long * v * 0.985, cos(a) * (0.175 + 0.13 * v) - 0.015 - 0.03 * v + 0.022 * v * sin(a * 13)]; };
    const cloak = cloth({ nu: 20, nv: 22, joint: JOINTS.chest, lay: cloakAt, ...CLOAK, lies: BACK, held: 2, limbs: ALL, clear: 0.04, stiff: 0.3 }, [144, 184], [64, 84], ragged(CLOAKED), (u, v, back, out) => { put(out, 0, 0, 0, 1); for (let i = 0; i < 4; i++) lay(CLOAKED, u + (i & 1 ? 0.002 : -0.002), v + (i & 2 ? 0.0016 : -0.0016), out, 1 / (i + 1)); const k = back ? 0.45 : 0.92; out[0] *= k; out[1] *= k; out[2] *= k; }, never);
    const OPENING = 0.72, skirtAt = (u, v) => { const p = hips(lerp(OPENING, TAU - OPENING, u), 1.13, 0.016 + 0.05 * v); return [p[0], 1.13 - 0.42 * v, p[2]]; };
    const skirt = cloth({ nu: 24, nv: 9, joint: JOINTS.pelvis, lay: skirtAt, long: 0.42, top: 1.0, foot: 1.5, lies: ROUND, held: 0, limbs: BODY }, [84, 34], [26, 10], (u) => 1 - tear(u, 7, 19, 0.3), (u, v, back, out) => { put(out, 0, 0, 0, 1); lay(CLOAKED, 0.84 + 0.11 * sin(u * 23), 0.16 + 0.44 * v, out); const k = (back ? 0.4 : 0.9) * fold(u, 11, 0.12) * lerp(0.6, 1, ramp(0, 0.4, v)); out[0] *= k; out[1] *= k; out[2] *= k; }, (u, v) => u > 0.3 && u < 0.7 || v > 0.7 && hash(floor(u * 84), 2, 5) < 0.12);
    // The apron, leather and chain on wool, from under her belt.
    const beltAt = (u, v) => { const x = lerp(-0.183, 0.116, u); return [x * (1 + 0.1 * v), 1.165 - 0.74 * v, 0.152 - 1.1 * x * x + 0.02 * v]; };
    const belt = cloth({ nu: 10, nv: 14, joint: JOINTS.pelvis, lay: beltAt, long: 0.74, top: 0.31, foot: 0.34, lies: FRONT, held: 0, limbs: BODY, clear: 0.02 }, [56, 112], [26, 48], ragged(APRON), (u, v, back, out) => { put(out, 0, 0, 0, 1); lay(APRON, u, v, out); const k = back ? 0.4 : 0.9; out[0] *= k; out[1] *= k; out[2] *= k; }, never);
    const cloths = [[cloak, R.chest], [skirt, R.pelvis], [belt, R.pelvis]], tailOf = Chain(TAIL.n, TAIL.L), lockOf = [Chain(LOCK.n, LOCK.L), Chain(LOCK.n, LOCK.L)];

    const now = Float64Array.from(REST), from = Float64Array.from(REST), me = { x: 0, z: 0, yaw: 0, v: 0, spin: 0 };
    const met = new WeakMap(), greet = { who: null, t: 0, gone: 0, x: 0, y: 0, z: 0, seen: false }, next = { rec: null, d: 0, x: 0, y: 0, z: 0 }, gaze = { who: null, d: 0, x: 0, y: 0, z: 0 };
    let clock = 0, level = 2, phase = 0, amp = 0, look = 0, nod = 0, cut = -1, swing = 0, drilled = -1, blocked = false, company = false, hung = false, rests = false;
    const left = { x: 0, z: 0, yaw: 0 };
    // Her place, and the visitor: where they are, how far (`gap`, 99 out of her way), and what she makes of them.
    let spot = SPOTS.court, mode = CALM, since = 0, landed = false, glow = 0, word = null, talking = false;
    const guest = { rec: null, x: 0, z: 0, gap: 99 };
    const turnAt = () => floor(Date.now() / 1000 / WALK.slot) % spot.round.length;

    // A point of her head's own, `p` in the model, in the world, into `B`.
    const onHead = (x, y, z) => {
      const o = JOINTS.head, h = R.head, sn = sin(me.yaw), cs = cos(me.yaw); quat.rotateVec(T, h.quaternion, x - o[0], y - o[1], z - o[2]);
      const lx = h.position.x / S + T[0], lz = h.position.z / S + T[2]; B[1] = h.position.y / S + T[1]; B[0] = me.x / U + lx * cs + lz * sn; B[2] = me.z / U - lx * sn + lz * cs;
    };
    // Into `LIMBS`, her body as cloth meets it.
    const world = (o, x, y, z) => { const sn = sin(me.yaw), cs = cos(me.yaw); LIMBS[o] = me.x / U + x * cs + z * sn; LIMBS[o + 1] = y; LIMBS[o + 2] = me.z / U - x * sn + z * cs; };
    const nodeAt = (o, n) => world(o, n.position.x / S, n.position.y / S, n.position.z / S);
    const at = (o, n, x, y, z) => { quat.rotateVec(T, n.quaternion, x, y, z); world(o, n.position.x / S + T[0], n.position.y / S + T[1], n.position.z / S + T[2]); };
    const limbsOf = () => {
      const P = R.pelvis, c = R.chest;
      for (let i = 0; i < 2; i++) {
        const m = i ? -1 : 1, t = i * 7, a = 21 + i * 14, b = 49 + i * 14;
        at(t, P, m * 0.075, 0.06, 0); at(t + 3, c, m * 0.08, 0.42, 0.005); LIMBS[t + 6] = 0.135;
        nodeAt(a, R.thigh[i]); nodeAt(a + 3, R.shin[i]); LIMBS[a + 6] = 0.094; nodeAt(a + 7, R.shin[i]); nodeAt(a + 10, R.foot[i]); LIMBS[a + 13] = 0.084;
        nodeAt(b, R.upperArm[i]); nodeAt(b + 3, R.forearm[i]); LIMBS[b + 6] = 0.06; nodeAt(b + 7, R.forearm[i]); nodeAt(b + 10, R.hand[i]); LIMBS[b + 13] = 0.056;
      }
      at(14, P, -0.09, 0.0, -0.075); at(17, P, 0.09, 0.0, -0.075); LIMBS[20] = 0.155;
    };
    // The great braid lies down her back over the fur and the cloak; the small ones hang before her shoulders.
    const BEHIND = curve([[1.25, 0.24], [1.4, 0.262], [1.5, 0.25], [1.6, 0.2], [1.68, 0.15], [1.76, 0.12]]), BEFORE = curve([[1.35, 0.2], [1.46, 0.205], [1.55, 0.165], [1.63, 0.11], [1.72, 0.06]]);
    const depth = (X, o) => (X[o] - me.x / U) * sin(me.yaw) + (X[o + 2] - me.z / U) * cos(me.yaw), shove = (X, o, by, P) => { const x = sin(me.yaw) * by, z = cos(me.yaw) * by; X[o] += x; X[o + 2] += z; P[o] += x; P[o + 2] += z; };
    const keepBack = (X, o, P) => {
      const lift = R.chest.position.y / S - JOINTS.chest[1], K = cloak.X, mid = (cloak.cols >> 1) * 3;
      let limit = R.chest.position.z / S - BEHIND(X[o + 1] - lift);
      for (let j = 0; j <= cloak.nv; j++) { const c = j * cloak.cols * 3 + mid; if (K[c + 1] <= X[o + 1]) { if (j > 2) limit = min(limit, depth(K, c) - 0.03); break; } }
      const d = depth(X, o); if (d > limit) shove(X, o, limit - d, P);
    };
    const keepFore = (X, o, P) => { const d = depth(X, o), limit = R.chest.position.z / S + BEFORE(X[o + 1] - R.chest.position.y / S + JOINTS.chest[1]); if (d < limit) shove(X, o, limit - d, P); };
    const LOCK_AT = [0.081, 1.795, 0.042], TAIL_AT = [0, 1.812, -0.142];
    // A braid's lengths laid along its points.
    const string = (chain, parts) => {
      const X = chain.X, sn = sin(me.yaw), cs = cos(me.yaw);
      for (let i = 0; i < chain.n; i++) {
        const o = i * 3, x = X[o] - me.x / U, z = X[o + 2] - me.z / U, dx = X[o] - X[o + 3], dy = X[o + 1] - X[o + 4], dz = X[o + 2] - X[o + 5];
        A[0] = x * cs - z * sn; A[1] = X[o + 1]; A[2] = x * sn + z * cs; place(parts[i], A); frame(parts[i].quaternion, dx * cs - dz * sn, dy, dx * sn + dz * cs, 0, 0, 1);
      }
    };

    // How fast her feet go: turning where she stands, she steps round.
    const pace = () => me.v + (me.v < 0 ? -0.25 : 0.25) * abs(me.spin);
    const pose = (dt) => {
      const Q = now;
      if (cut >= 0) {
        const keys = CUTS[cut], w = min(1, swing); let a = from, t0 = 0, i = 0;
        while (i < keys.length - 1 && w > keys[i][0]) { t0 = keys[i][0]; a = keys[i][1]; i++; }
        mix(Q, a, keys[i][1], smooth(clamp((w - t0) / (keys[i][0] - t0), 0, 1)));
      } else { mix(TMP, Q, greet.who && greet.t > 0.5 && greet.t < 2.5 ? HAIL : mode ? READY : REST, min(1, dt * 4.5)); Q.set(TMP); }
      amp += (min(1, abs(pace()) / WALK.speed) - amp) * min(1, dt * 7);
      const sn = sin(phase), cs = cos(phase), breath = sin(clock * 1.4), idle = 1 - amp, sink = Q[CH.sink] - REST[CH.sink];
      // Her hips: highest as they pass over the foot that bears her, swaying over it, and turning with the leg that goes forward.
      const hx = sn * 0.022 * amp + sin(clock * 0.55) * 0.016 * idle, hy = J.hip - max(0, sink) - 0.056 * amp - 0.05 * idle + abs(sn) * 0.03 * amp + breath * 0.003 - 0.004 * abs(sin(clock * 0.55)) * idle, hz = Q[CH.push];
      const lean = Q[CH.lean] + 0.03 * amp + breath * 0.008 * idle, turn = Q[CH.turn] + cs * 0.1 * amp, roll = -sn * 0.03 * amp - sin(clock * 0.55) * 0.02 * idle;
      A[0] = hx; A[1] = hy; A[2] = hz; place(R.pelvis, A); quat.fromEuler(R.pelvis.quaternion, lean * 0.25, Q[CH.turn] * 0.2 - cs * 0.11 * amp, -roll * 1.3);
      quat.fromEuler(R.chest.quaternion, lean, turn, roll);
      off(C, R.pelvis, A, 0, J.waist, 0); place(R.chest, C); off(B, R.chest, C, 0, J.neck, J.neckZ); place(R.head, B);
      const who = greet.who ? greet : gaze.who ? gaze : null, side = who ? clamp(wrap(atan2(who.x - me.x, who.z - me.z) - me.yaw), -GREET.neck, GREET.neck) : sin(clock * 0.33) * 0.32 * (0.4 + 0.6 * idle), down = who ? clamp(atan2(1.8 * U - who.y - 1.6, max(1.2, hypot(who.x - me.x, who.z - me.z))), -0.1, 0.55) : 0.02;
      look += (side - look) * min(1, dt * 4); nod += (down + (greet.who ? 0.22 * bell(greet.t - 2.9, 0.3) : 0) - nod) * min(1, dt * 5);
      quat.fromEuler(R.head.quaternion, lean * 0.4 + Q[CH.nod] * 0.6 + nod + 0.012 * sin(clock * 0.9), turn * 0.3 + look, 0);
      const lift = 0.7 * (hy - 0.89 + Q[CH.sink]);
      for (let i = 0; i < 2; i++) {
        const m = i ? -1 : 1, g = i ? CH.G : CH.H;
        off(B, R.chest, C, m * J.shoulderX, J.shoulderY, 0);
        E[0] = Q[g] + hx * 0.6; E[1] = Q[g + 1] + lift; E[2] = Q[g + 2] + (i ? cs * 0.085 : -cs * 0.03) * amp;
        const d = hypot(E[0] - B[0], E[1] - B[1], E[2] - B[2]), most = J.upper + J.fore - 0.01;
        if (d > most) { const e = most / d; for (let c = 0; c < 3; c++) E[c] = B[c] + (E[c] - B[c]) * e; }
        limb(R.upperArm[i], R.forearm[i], J.upper, J.fore, B, E, m * 0.7, -0.5, -0.6, m * -0.15, 0.35, 1);
        const elbow = R.forearm[i].position, wx = elbow.x / S - E[0], wy = elbow.y / S - E[1], wz = elbow.z / S - E[2], held = i ? R.axe : R.shield;
        place(held, E); place(R.hand[i], E);
        if (i) { frame(held.quaternion, Q[3], Q[4], Q[5], Q[6], Q[7], Q[8]); clasp(R.hand[i].quaternion, Q[3], Q[4], Q[5], wx, wy, wz); }
        else {
          const fx = Q[12], fy = Q[13], fz = Q[14], f = fy / (fx * fx + fy * fy + fz * fz), ux = -fx * f, uy = 1 - fy * f, uz = -fz * f;
          frame(held.quaternion, ux, uy, uz, fx, fy, fz); clasp(R.hand[i].quaternion, ux, uy, uz, wx, wy, wz);
        }
      }
      // Her stride is the Draugr's, her feet nearer in under her.
      legs(R, phase, amp, 0, Q[CH.wide] - lerp(-0.03, 0.115, amp), hx, hy, hz, J.hipX);
    };

    // What she makes of the visitor, `gap` m off along (gx, gz).
    const heed = (dt, gap, gx, gz) => {
      since += dt;
      if (talking) { mode = CALM; return; }
      const close = gap < GUARD.near;
      if (mode === CALM) { if (close) { mode = WARNS; since = 0; greet.who = null; cut = -1; word = "warn"; met.get(guest.rec).at = clock; } }
      else if (mode === WARNS) {
        if (close && since > GUARD.heed) { mode = STRIKES; landed = false; cut = 0; swing = 0; from.set(now); word = "cut"; }
        else if (since > GUARD.last) mode = CALM;
      } else if (mode === STRIKES) {
        if (cut < 0) { mode = RESTS; since = 0; }
        else if (!landed && swing >= GUARD.hit) { landed = true; if (gap < GUARD.reach && abs(wrap(atan2(gx, gz) - me.yaw)) < GUARD.arc) word = "strike"; }
      } else if (since > GUARD.after) mode = CALM;
    };
    const step = (dt) => {
      clock += dt;
      const gx = guest.x - me.x, gz = guest.z - me.z, gap = guest.gap < 99 ? hypot(gx, gz) : 99;
      heed(dt, gap, gx, gz);
      if (!greet.who && next.rec && cut < 0 && !mode && !talking) { greet.who = next.rec; greet.t = greet.gone = 0; greet.x = next.x; greet.y = next.y; greet.z = next.z; met.get(next.rec).at = clock; if (next.rec === guest.rec) word = "hail"; }
      else if (greet.who) { greet.t += dt; greet.gone = greet.seen ? 0 : greet.gone + dt; if (greet.t > GREET.hold || greet.gone > 0.6 && greet.t > 1.6) greet.who = null; }
      // On to her post; there, alone, she goes through her cuts once.
      const at = turnAt(), p = spot.round[at], tx = p[0] - me.x, tz = p[1] - me.z, d = hypot(tx, tz), going = d > WALK.there && !greet.who && !blocked && cut < 0 && !mode && !talking && !(spot === SPOTS.court && gap < TALK);
      if (cut >= 0) {
        swing += dt / (mode ? GUARD.cut : DRILL[cut]);
        if (swing >= 1) { swing = 0; from.set(now); cut = cut < 2 && !company && !mode ? cut + 1 : -1; }
      } else if (!going && !greet.who && !company && !mode && me.v < 0.05 && d <= WALK.there && at === spot.drill && drilled !== at) { drilled = at; cut = 0; swing = 0; from.set(now); }
      if (drilled !== at) drilled = -1;
      const most = mode ? GUARD.turn : WALK.turn, face = (mode || talking) && gap < 99 ? atan2(gx, gz) : greet.who ? atan2(greet.x - me.x, greet.z - me.z) : going ? atan2(tx, tz) : me.yaw, turn = wrap(face - me.yaw);
      me.spin += (clamp(turn * 2.4, -most, most) - me.spin) * min(1, dt * 6); me.yaw = wrap(me.yaw + me.spin * dt);
      // Her way back ends at the edge of her place.
      const sx = me.x - spot.x, sz = me.z - spot.z, room = spot.r - hypot(sx, sz), back = sin(me.yaw) * sx + cos(me.yaw) * sz < 0 ? sqrt(2 * 2 * max(0, room)) : GUARD.speed, quick = mode ? 3.5 : 1;
      const want = mode === STRIKES ? (gap > GUARD.stop && gap < 99 ? GUARD.rush * max(0, cos(turn)) : 0) : mode ? (gap < GUARD.free ? -min(GUARD.speed, back) * max(0, cos(turn)) : 0) : going ? min(WALK.speed, sqrt(2 * 0.7 * d)) * max(0, cos(turn)) ** 2 : 0;
      me.v += clamp(want - me.v, -WALK.accel * 1.4 * quick * dt, WALK.accel * quick * dt);
      me.x += sin(me.yaw) * me.v * dt; me.z += cos(me.yaw) * me.v * dt;
      { const x = me.x - spot.x, z = me.z - spot.z, out = hypot(x, z) / spot.r; if (out > 1) { me.x = spot.x + x / out; me.z = spot.z + z / out; } }
      glow += ((mode ? 1 : 0) - glow) * min(1, dt * (mode ? 7 : 2.5));
      for (let i = 0; i < 2; i++) { const n = flares[i]; n.visible = glow > 0.02; if (n.visible) { n.scale.x = n.scale.y = n.scale.z = FLARE.size * S * (0.4 + 0.6 * glow) * (1 + 0.1 * sin(clock * 13 + i)); n.smokeOpacity = min(1, glow * 1.2); } }
      phase += pace() * dt * STRIDE / BIG / max(0.45, amp);
      pose(dt);
      node.position.x = me.x; node.position.z = me.z; node.rotation.y = me.yaw;
    };
    const flow = (dt) => {
      const gust = 0.5 + 0.32 * sin(clock * 0.47) + 0.24 * sin(clock * 1.13 + 1.7);
      WIND[0] = 0.42 * gust; WIND[1] = 0.03 * sin(clock * 2.1); WIND[2] = 0.3 * gust + 0.12 * sin(clock * 0.8);
      limbsOf();
      if (!hung) { for (let i = 0; i < 3; i++) cloths[i][0].hang(cloths[i][1], me); onHead(TAIL_AT[0], TAIL_AT[1], TAIL_AT[2]); tailOf.hang(B[0], B[1], B[2]); for (let i = 0; i < 2; i++) { onHead(i ? -LOCK_AT[0] : LOCK_AT[0], LOCK_AT[1], LOCK_AT[2]); lockOf[i].hang(B[0], B[1], B[2]); } hung = true; }
      for (let i = 0; i < 3; i++) cloths[i][0].step(dt, cloths[i][1], me);
      onHead(TAIL_AT[0], TAIL_AT[1], TAIL_AT[2]); tailOf.step(dt, B[0], B[1], B[2], keepBack);
      for (let i = 0; i < 2; i++) { onHead(i ? -LOCK_AT[0] : LOCK_AT[0], LOCK_AT[1], LOCK_AT[2]); lockOf[i].step(dt, B[0], B[1], B[2], keepFore); }
    };
    // Canvas 2D (`lite`) reads the grids as they stand, so there they are written at once.
    const draw = (written = lite) => { for (let i = 0; i < 3; i++) { const c = cloths[i][0], k = level > 0 ? 1 : 0; c.draw(me, k); if (written) c.skins[k].geometry.settle(); } string(tailOf, tail); string(lockOf[0], lockL); string(lockOf[1], lockR); };
    /** Someone at (x, z), their feet at `y`, this frame; `rec` any object that stays theirs, `mine` the page's visitor. */
    const see = (rec, x, y, z, mine = false) => {
      const dx = x - me.x, dz = z - me.z, d = hypot(dx, dz);
      if (mine) { guest.rec = rec; guest.x = x; guest.z = z; guest.gap = y < GUARD.tall && y > -2 ? d : 99; }
      if (abs(y) > 6) return;
      if (d < WALK.clear) company = true;
      if (d < GREET.look && (!gaze.who || d < gaze.d)) { gaze.who = rec; gaze.d = d; gaze.x = x; gaze.y = y; gaze.z = z; }
      let m = met.get(rec);
      if (d > GREET.far) { if (m) m.at = -1; return; }
      if (!m) { m = { at: -1 }; met.set(rec, m); }
      if (d < GREET.close) { const p = spot.round[turnAt()]; if ((p[0] - me.x) * dx + (p[1] - me.z) * dz > 0) blocked = true; }
      if (greet.who === rec) { greet.x = x; greet.y = y; greet.z = z; greet.seen = true; return; }
      if (greet.who || d > GREET.near) return;
      if (m.at >= 0 && clock - m.at < spot.again) return;
      if (!next.rec || d < next.d) { next.rec = rec; next.d = d; next.x = x; next.y = y; next.z = z; }
    };
    /** `dt` seconds on, after this frame's `see`s, for a view `away` metres off, `watched` where it may show her (out of
     *  it her cloth and braids rest as they lie on her, and go on from there). What came of the visitor in
     *  it: "hail", "warn", "cut" as she sets about a blow, "strike" as it lands on them, or null. */
    const update = (dt, away, watched = true) => {
      if (!lite) {
        let to = level;
        while (to < 2 && away > FAR[to]) to++;
        while (to > 0 && away < FAR[to - 1] * KEEP) to--;
        if (to !== level) { level = to; for (const w of wears) w.n.geometry = w.at[level]; for (const [c] of cloths) c.node.geometry = c.skins[level > 0 ? 1 : 0].geometry; }
      }
      word = null;
      const moves = away < STILL;
      if (!watched && !rests) { left.x = me.x; left.z = me.z; left.yaw = me.yaw; }
      else if (watched && rests && hung) { for (const [c, on] of cloths) c.carry(left, on, me); tailOf.carry(left, me); lockOf[0].carry(left, me); lockOf[1].carry(left, me); }
      rests = !watched;
      // Even steps, so a slow frame moves her as a quick one does.
      if (dt > 1e-4) { const t = min(0.12, dt), n = Math.ceil(t * 60 - 0.05), h = t / n; for (let i = 0; i < n; i++) { step(h); if (moves && watched) flow(h); } }
      // Not yet hung where she now stands (a first frame of no length), her cloth keeps the shape it had: drawn, it would
      // be measured from her last place and never seen again.
      if (!moves) hung = false; else if (hung && watched) draw();
      greet.seen = false; next.rec = gaze.who = null; blocked = company = false; guest.gap = 99;
      return word;
    };
    // At the post the clock has her at, her cloth hung and settled before the renderer first measures it.
    /** Puts her in her place `name`, at the post the clock has her at. */
    const stand = (name) => {
      spot = SPOTS[name]; mode = CALM; talking = false; greet.who = null; cut = -1; me.v = me.spin = glow = 0; hung = false;
      const p = spot.round[turnAt()], q = spot.round[(turnAt() + 1) % spot.round.length]; me.x = p[0]; me.z = p[1]; me.yaw = atan2(q[0] - p[0], q[1] - p[1]);
      node.position.x = me.x; node.position.z = me.z; node.rotation.y = me.yaw;
    };
    /** Whether the page's visitor is talking to her: she stands, faces them and lets them be. */
    const attend = (on) => { talking = on; };
    stand("court");
    for (let i = 0; i < 40; i++) { pose(1 / 60); flow(1 / 60); }
    if (!lite) { level = 0; draw(true); level = 2; }
    draw(true);
    return { node, at: me, see, update, stand, attend, joints: R, greeting: greet, get spot() { return spot; }, get glow() { return glow; }, /** Neither warning nor striking anyone. */ get calm() { return mode === CALM; } };
  };
  BL.keepFrey = { mesh, create, HEIGHT: 2 * U };
})();
