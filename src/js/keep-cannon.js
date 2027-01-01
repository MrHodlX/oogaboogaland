// The cannon on every tower and turret of Valhodl (scene-keep.js `buildCannons`, `buildTowers`) and the iron ball it
// fires, from the maintainer's reference picture: a long gun of blackened iron, hooped in steel and wound with rope, on a
// charred oak carriage with two great planked wheels and a trail that runs back to the block its gunner sits on, all of
// it painted in worn orange with staves of eight arms, diamonds and triangles.
//
// Sculpted smooth with keep-sculpt.js. The paint is lines of its own laid a hair over what they are painted on (`Brush`),
// so it is crisp however near one stands. It keeps the measures of keep-models.js `CANNON`: its trunnions `y` up, its
// muzzle `muzzle` before them, its seat at `stool`. `parts(lite, paint)` is `{ carriage, barrel }`, each a list of geometry,
// the barrel's about its trunnions; the renderer takes the coarser of the three levels as one is smaller in the view.
// `paint` is "orange", or "blue" on Cold Storj's turrets. A ship's guns are the same cannon black all over, unpainted
// (`gun`, `gunsFar`).
(() => {
  "use strict";
  const BL = window.BL, { cachedSteps, cached, scopedMap } = BL.models, { CANNON } = BL.keepModels;
  const { sin, cos, abs, min, max, hypot, PI, TAU, lerp, ramp, noise, put, pause, mold, sheet, rod, ball, shade, finish } = BL.keepSculpt;
  const { kept, facesOf } = BL.keepPack;
  // Where the trunnions stand in the carriage's frame, the wheels' radius, middle and breadth, and the cheeks' middle.
  const T = { y: CANNON.y, z: 0.25 }, WHEEL = { r: 0.44, x: 0.63, wide: 0.13, face: 0.355 }, CHEEK = 0.4;

  // ---------- paints ----------
  const mix = (out, r, g, b, k) => { out[0] = lerp(out[0], r, k); out[1] = lerp(out[1], g, k); out[2] = lerp(out[2], b, k); };
  // Black iron, pitted and scratched, rust in its hollows and bright along an edge.
  const IRON = (x, y, z, e, out) => {
    const n = noise(x * 30, y * 30, z * 30), f = noise(x * 95, y * 95, z * 95), b = noise(x * 6 + 3, y * 6, z * 6);
    put(out, 38, 37, 40, 0.4 + 0.55 * n + 0.6 * f); mix(out, 92, 50, 30, 0.4 * ramp(0.62, 0.85, 0.6 * b + 0.4 * n));
    mix(out, 104, 102, 102, 0.5 * ramp(0.71, 0.82, noise(x * 130, y * 130, z * 14))); mix(out, 8, 8, 9, 0.75 * ramp(0.035, 0.012, abs(noise(x * 13 + 9, y * 13, z * 7) - 0.5)) * ramp(0.5, 0.7, b));
    mix(out, 150, 146, 142, 0.7 * ramp(0.012, 0.002, e));
  };
  // Worn steel, for hoops, rivets, rings and tyres.
  const STEEL = (x, y, z, e, out) => { const n = noise(x * 40, y * 40, z * 40), f = noise(x * 120, y * 120, z * 120); put(out, 104, 99, 96, 0.36 + 0.5 * n + 0.35 * f); mix(out, 104, 58, 36, 0.6 * ramp(0.52, 0.78, noise(x * 17, y * 17, z * 17 + 5))); };
  // Oak burnt black, its grain along `z` or `y`, split here and there, brown where it is rubbed.
  const oak = (gx, gy, gz) => (x, y, z, e, out) => {
    const g = noise(x * gx, y * gy, z * gz), n = noise(x * 14, y * 14, z * 14), f = noise(x * 90, y * 90, z * 90);
    put(out, 50, 42, 38, 0.36 + 0.6 * g + 0.35 * f); mix(out, 98, 62, 40, 0.34 * ramp(0.55, 0.82, 0.6 * n + 0.4 * g)); mix(out, 9, 8, 8, 0.8 * ramp(0.06, 0.02, abs(g - 0.42)) * ramp(0.4, 0.65, n)); mix(out, 128, 92, 66, 0.55 * ramp(0.012, 0.002, e));
  };
  const ALONG = oak(75, 75, 5), END = (x, y, z, e, out) => put(out, 50, 42, 38, 0.45 + 0.5 * noise(x * 8, y * 8, z * 8)), DARK = (x, y, z, e, out) => put(out, 9, 8, 8, 1);
  // The orange, laid on by hand and long in the weather: thin here, gone there.
  const ORANGE = (x, y, z, out) => { const n = noise(x * 42, y * 42, z * 42), f = noise(x * 130, y * 130, z * 130); put(out, 224, 80, 18, 0.62 + 0.38 * n + 0.22 * f); mix(out, 62, 34, 22, 0.8 * ramp(0.62, 0.8, 0.55 * n + 0.45 * f)); };
  // A painted band from far off, where its pattern is one tint with the iron.
  const RUBBED = (x, y, z, e, out) => put(out, 128, 54, 24, 1);
  const HEMP = (x, y, z, e, out, u, v) => { const s = 0.5 + 0.5 * sin((u * 2 + v * 46) * TAU); put(out, 134, 106, 78, 0.34 + 0.55 * s + 0.25 * noise(x * 120, y * 120, z * 120)); };

  // ---------- shapes ----------
  // Turned about an axis, `at(r, a, l)` where `r` out, `a` round and `l` along is; `prof` rows of [l, r]. It faces away from
  // `from`, or its own middle.
  const turned = (M, at, prof, seg, paint, more) => sheet(M, seg, prof.length - 1, (u, v) => { const p = prof[Math.round(v * (prof.length - 1))]; return at(p[1], u * TAU, p[0]); }, { closed: true, paint, ...more });
  // `n` rows evenly between two.
  const rows = (l0, r0, l1, r1, n) => Array.from({ length: n + 1 }, (_, i) => [lerp(l0, l1, i / n), lerp(r0, r1, i / n)]);
  // A beam `w` by `h`, its corners rounded, from `p` to `q` ([x, y, z], at one x), `cells` long, its ends closed.
  const beam = (M, p, q, w, h, cells, paint, round = 0.012) => {
    const dy = q[1] - p[1], dz = q[2] - p[2], L = hypot(dy, dz), cy = dz / L, cz = -dy / L, edge = [], soft = [], across = max(1, Math.round(cells * w / L)), up = max(1, Math.round(cells * h / L));
    const side = (x0, y0, x1, y1, n) => { for (let i = 0; i <= n; i++) { edge.push([lerp(x0, x1, i / n), lerp(y0, y1, i / n)]); soft.push(i === 0 || i === n); } }, a = w / 2, b = h / 2, r = round;
    side(-a + r, -b, a - r, -b, across); side(a, -b + r, a, b - r, up); side(a - r, b, -a + r, b, across); side(-a, b - r, -a, -b + r, up);
    const n = edge.length, at = (i, t, k) => { const [x, y] = edge[i % n]; return [p[0] + x * k, lerp(p[1], q[1], t) + y * k * cy, lerp(p[2], q[2], t) + y * k * cz]; }, i = (u) => Math.round(u * n) % n;
    sheet(M, n, cells, (u, v) => at(i(u), v, 1), { closed: true, paint: (x, y, z, e, out, u) => paint(x, y, z, min(e, soft[i(u)] ? 0.004 : 1), out) });
    const mid = [p[0], (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    for (const t of [0, 1]) sheet(M, n, max(1, min(4, across >> 2)), (u, v) => at(i(u), t, 1 - v), { closed: true, paint: paint === ALONG ? END : paint, from: mid });
  };
  // A ring of round stuff `r` thick, `R` across from its middle `c`, in the plane of two ways `u` and `v`.
  const hoop = (M, c, R, r, u, v, seg, n, paint, long = 1) => rod(M, Array.from({ length: n + 1 }, (_, i) => { const a = i / n * TAU, s = sin(a) * R, k = cos(a) * R * long; return [0, 1, 2].map((j) => c[j] + u[j] * s + v[j] * k); }), r, seg, n, paint);
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];

  // ---------- the painting ----------
  // Lines and patches in orange on the surface `on(s, t)`, a point of the picture put in the world; `reach` the longest
  // a piece may be before it is cut again to lie along the surface; `far`, a stave's arms are bare.
  // `mark` keeps which of a part's points are paint (`M.paint`), for `recolour`.
  const mark = (M, i) => (M.paint ||= []).push(i);
  const Brush = (M, on, reach, far = false) => {
    const RGB = [0, 0, 0, 0], point = (s, t) => { const p = on(s, t); mark(M, M.verts.length / 3); M.verts.push(p[0], p[1], p[2]); ORANGE(p[0], p[1], p[2], RGB); M.pigment.push(RGB[0], RGB[1], RGB[2]); M.norms.push(p[3], p[4], p[5]); M.heat.push(0); return M.verts.length / 3 - 1; };
    const quad = (a, b, c, d) => {
      // Turned to face the way its surface does.
      const V = M.verts, N = M.norms, A = a * 3, B = b * 3, C = c * 3, D = d * 3, ux = V[C] - V[A], uy = V[C + 1] - V[A + 1], uz = V[C + 2] - V[A + 2], vx = V[D] - V[B], vy = V[D + 1] - V[B + 1], vz = V[D + 2] - V[B + 2];
      const out = (uy * vz - uz * vy) * N[A] + (uz * vx - ux * vz) * N[A + 1] + (ux * vy - uy * vx) * N[A + 2] >= 0, G = M.pigment;
      M.faces.push({ i: out ? [a, b, c, d] : [d, c, b, a], color: [G[A], G[A + 1], G[A + 2]], emissive: 0.125 });
    };
    const line = (s0, t0, s1, t1, w, w1 = w) => {
      const l = hypot(s1 - s0, t1 - t0) || 1, n = max(1, Math.ceil(l / reach)), a = -(t1 - t0) / l / 2, b = (s1 - s0) / l / 2; let p = -1, q = -1;
      for (let i = 0; i <= n; i++) { const k = i / n, s = lerp(s0, s1, k), t = lerp(t0, t1, k), e = lerp(w, w1, k), c = point(s + a * e, t + b * e), d = point(s - a * e, t - b * e); if (i) quad(p, q, d, c); p = c; q = d; }
    };
    const path = (pts, w) => { for (let i = 1; i < pts.length; i++) line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w); };
    const tri = (a, b, c) => { const p = point(a[0], a[1]), q = point(b[0], b[1]), r = point(c[0], c[1]), m = point((a[0] + c[0]) / 2, (a[1] + c[1]) / 2); quad(p, q, r, m); };
    // The stave of eight arms, `R` out from (s, t), from `r` on: each arm barbed, more finely with `fine`.
    const stave = (s, t, R, r, w, fine) => {
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU, x = sin(a), y = cos(a), at = (d, o) => [s + x * d * R + y * o * R, t + y * d * R - x * o * R], long = i & 1 ? 0.92 : 1, go = (p, q, k) => line(p[0], p[1], q[0], q[1], k);
        go(at(r / R, 0), at(long, 0), w);
        for (const [d, o] of fine ? [[0.44, 0.13], [0.62, 0.17], [0.8, 0.13]] : far ? [] : [[0.62, 0.17]]) for (const m of [-1, 1]) { const tip = at((d + o * 0.85) * long, m * o); go(at(d * long, 0), tip, w * 0.82); if (fine && d === 0.62) go(tip, at((d + o * 0.85 + 0.09) * long, m * o * 1.02), w * 0.7); }
      }
    };
    return { line, path, tri, stave };
  };

  // Three levels: 0 near, 1 by the turret's foot, 2 from the sea. `plain`, for a ship's guns, is the near one with all its
  // fittings but no rounder than the next.
  const buildSteps = (level, plain = false) => function* (slice = null) {
    const near = level === 0, far = level === 2, bare = !near, few = (a, b, c) => [a, b, c][plain ? 1 : level], part = () => ({ plate: mold(), soft: mold() }), P = { barrel: part(), carriage: part() };

    // ---------- the barrel, along z from its trunnions ----------
    const I = P.barrel.plate, S = P.barrel.soft, round = few(48, 22, 10), gun = (r, a, l) => [sin(a) * r, T.y + cos(a) * r, T.z + l];
    // How thick it is along its length: a stout breech, a long taper, and the swell of its muzzle.
    const girth = (l) => l < -0.2 ? lerp(0.285, 0.272, ramp(-0.8, -0.2, l)) : lerp(0.272, 0.2, min(1, (l + 0.2) / 1.75)) + 0.088 * ramp(1.56, 1.9, l);
    const muzzle = CANNON.muzzle, cells = few(84, 16, 6), bore = 0.172;
    turned(I, gun, Array.from({ length: cells + 1 }, (_, i) => { const l = lerp(-0.8, muzzle, i / cells); return [l, girth(l)]; }), round, IRON);
    turned(I, gun, [[-0.8, 0.285], [-0.825, 0.24], [-0.845, 0.15], [-0.85, 0.055]], round, IRON, { from: [0, T.y, T.z] });
    turned(I, gun, [[-0.845, 0.06], [-0.88, 0.045], [-0.9, 0.05], [-0.92, 0.068], [-0.95, 0.074], [-0.978, 0.058], [-0.995, 0.002]], few(16, 10, 6), STEEL);
    // Its mouth: the painted face, a worn lip, and the dark of the bore.
    const face = muzzle + 0.004, inside = [0, T.y, T.z + muzzle - 0.4];
    turned(I, gun, rows(face, girth(muzzle), face, bore, few(4, 2, 1)), round, IRON, { from: inside });
    turned(S, gun, [[face, bore], [muzzle - 0.05, bore - 0.006], [1.5, bore - 0.01], [1.2, bore - 0.01]], round, DARK, { inward: true });
    turned(S, gun, [[1.2, bore], [1.2, 0.002]], few(16, 10, 6), DARK, { from: inside.map((v, k) => k === 2 ? 0 : v) });
    if (near) for (const [l, R] of [[face, girth(muzzle)], [face, bore + 0.004]]) hoop(I, [0, T.y, T.z + l], R, 0.009, X, Y, few(7, 5, 4), round, STEEL);
    // Its hoops: the riveted steel at the breech, and the painted ones between two rims.
    const band = (a, b, thick, paint) => { const r = (l) => girth(l) + thick; turned(I, gun, [[a, girth(a)], [a, r(a)], ...rows(a, r(a), b, r(b), few(3, 2, 1)), [b, girth(b)]], round, paint); };
    band(-0.805, -0.69, 0.018, STEEL);
    if (near) for (const l of [-0.78, -0.715]) for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, r = girth(l) + 0.019; ball(I, sin(a) * r, T.y + cos(a) * r, T.z + l, 0.011, 7, STEEL); }
    const BANDS = [[-0.65, -0.525, 12], [-0.33, -0.2, 12], [0.63, 0.75, 11], [1.4, 1.52, 9], [1.79, 1.985, 10]];
    for (const [a, b, n] of BANDS) {
      const first = I.verts.length / 3;
      band(a, b, 0.012, far ? RUBBED : IRON);
      if (far) for (let i = first; i < I.verts.length / 3; i++) mark(I, i);
      if (near) for (const l of [a, b]) hoop(I, [0, T.y, T.z + l], girth(l) + 0.012, 0.0085, X, Y, few(6, 4, 3), round, STEEL);
      // Diamonds one in another, and triangles filling between them. `s` is round it and `t` along.
      if (far) continue;
      const w = b - a, m = (a + b) / 2, B = Brush(S, (s, t) => { const r = girth(m + t) + 0.0155, c = s / girth(m), x = sin(c), y = cos(c); return [x * r, T.y + y * r, T.z + m + t, x, y, 0]; }, 0.05), step = TAU * girth(m) / n, h = w / 2 - 0.017, k = bare ? 0.022 : 0.0115;
      for (let i = 0; i < n; i++) {
        const s = i * step, q = step / 2;
        B.path([[s - q, 0], [s, h], [s + q, 0], [s, -h], [s - q, 0]], k);
        if (!near) continue;
        B.path([[s - q * 0.45, 0], [s, h * 0.46], [s + q * 0.45, 0], [s, -h * 0.46], [s - q * 0.45, 0]], k * 0.9);
        for (const e of [-1, 1]) B.tri([s + q * 0.62, e * h], [s + q, e * h * 0.42], [s + q * 1.38, e * h]);
      }
    }
    // Triangles round the face of the muzzle, points in and out by turns, and the stave on either flank.
    { const r0 = bore + 0.018, r1 = girth(muzzle) - 0.014, B = Brush(S, (s, t) => [sin(s) * t, T.y + cos(s) * t, T.z + face + 0.004, 0, 0, 1], 1), n = 16, q = PI / n;
      for (let i = 0; i < n; i++) { const a = i / n * TAU; if (bare) B.tri([a - q, r0], [a, r1], [a + q, r0]); else { B.tri([a - q * 0.72, r0], [a, r1 - 0.016], [a + q * 0.72, r0]); B.tri([a + q * 0.4, r1], [a + q, r0 + 0.022], [a + q * 1.6, r1]); } } }
    for (const side of [-1, 1]) {
      const l0 = 1.075, up = 1.13, r0 = girth(l0), B = Brush(S, (s, t) => { const a = side * (up - t / r0), l = l0 + s, r = girth(l) + 0.004, x = sin(a), y = cos(a); return [x * r, T.y + y * r, T.z + l, x, y, 0]; }, 0.035, far);
      B.stave(0, 0, 0.2, 0, bare ? 0.03 : 0.0165, near);
    }
    // The trunnions, and rope wound about it before and behind them.
    for (const s of [-1, 1]) { const at = (r, a, l) => [s * l, T.y + cos(a) * r, T.z + sin(a) * r]; turned(I, at, [[0.2, 0.062], [0.49, 0.062], [0.49, 0.05], [0.505, 0.002]], few(18, 10, 6), STEEL); }
    const wind = bare ? [[0.44, 0.03, 0.035]] : [[0.1, 0, 0.019], [0.145, 0.006, 0.019], [0.4, 0.045, 0.02], [0.44, 0.012, 0.02], [0.482, -0.012, 0.02], [0.526, -0.05, 0.02]];
    for (const [l, lean, r] of wind) rod(S, Array.from({ length: 25 }, (_, i) => { const a = i / 24 * TAU, z = l + lean * cos(a + 0.6), R = girth(z) + r * 0.75; return [sin(a) * R, T.y + cos(a) * R, T.z + z]; }), r, few(8, 4, 3), few(72, 18, 8), HEMP);
    if (near) {
      // Lifting eyes on its back, a chain lying over it from the one to the cheek, and an end of rope hanging.
      for (const l of [-0.42, 0.27, 0.575]) { const y = T.y + girth(l); hoop(I, [0, y + 0.042, T.z + l], 0.042, 0.0135, l === 0.27 ? X : Z, Y, few(8, 5), few(18, 10), STEEL); }
      const links = few(15, 8);
      for (let i = 0; i < links; i++) { const k = i / (links - 1), a = 0.1 + k * 1.75, l = 0.29 - 0.1 * k, r = girth(l) + 0.02, u = [cos(a), -sin(a), 0], out = [sin(a), cos(a), 0]; hoop(I, [sin(a) * r, T.y + cos(a) * r, T.z + l], few(0.0165, 0.025), few(0.0062, 0.01), i & 1 ? out : Z, u, few(5, 4), few(10, 7), STEEL, 1.5); }
    }
    yield* pause(slice);

    // ---------- the carriage ----------
    const F = P.carriage.plate, W = P.carriage.soft, long = few(44, 9, 1);
    for (const s of [-1, 1]) {
      const x = s * CHEEK;
      // Each cheek: the block that bears the trunnion, and the trail running back down to the gunner's seat.
      beam(W, [x, 0.575, -0.09], [x, 0.575, 0.6], 0.115, 0.37, few(22, 4, 1), ALONG); beam(W, [x, 0.545, 0.05], [x, 0.215, -1.5], 0.105, 0.235, long, ALONG);
      // Iron over the trunnion and round the cheek's front.
      if (near) {
        const strap = (r, a, l) => [x + l, T.y + cos(a) * r, T.z + sin(a) * r];
        sheet(F, few(16, 8), 1, (u, v) => strap(0.079, (u - 0.5) * PI * 1.06, (v - 0.5) * 0.125), { paint: STEEL, thick: 0.013, from: [x, T.y, T.z] });
        beam(F, [x, 0.768, -0.02], [x, 0.768, 0.165], 0.125, 0.016, few(6, 3), STEEL, 0.004); beam(F, [x, 0.768, 0.335], [x, 0.768, 0.52], 0.125, 0.016, few(6, 3), STEEL, 0.004);
        for (const z of [0.03, 0.115, 0.385, 0.47]) ball(F, x, 0.782, z, 0.015, few(9, 5), STEEL);
      }
      // A strap along the trail and one up the cheek, painted, with their rivets.
      const down = (0.545 - 0.215) / 1.55, ys = (z) => 0.545 + (z - 0.05) * down, out = x + s * 0.056;
      beam(F, [out, ys(-0.1), -0.1], [out, ys(-1.42), -1.42], 0.012, 0.105, few(30, 6, 1), IRON, 0.003);
      const B = Brush(W, (a, t) => [out + s * 0.0095, ys(a) + t, a, s, 0, 0], 1), h = 0.036, k = bare ? 0.02 : 0.0105, runs = bare ? 6 : 11;
      for (let i = 0; i < runs; i++) { const a = -1.36 + i * 1.2 / runs, d = 1.2 / runs, m = a + d / 2; B.path([[a, 0], [m, h], [a + d, 0], [m, -h], [a, 0]], k); if (near) { B.line(m, -h * 0.5, m, h * 0.5, k); for (const e of [-1, 1]) B.tri([a - d * 0.24, e * h], [a, e * h * 0.36], [a + d * 0.24, e * h]); } }
      if (near) {
        const C = Brush(W, (a, t) => [x + s * 0.0625, t, a, s, 0, 0], 1);
        C.path([[0.47, 0.46], [0.57, 0.46], [0.57, 0.72], [0.47, 0.72], [0.47, 0.46]], 0.009); C.path([[0.48, 0.59], [0.52, 0.69], [0.56, 0.59], [0.52, 0.49], [0.48, 0.59]], 0.011); C.line(0.52, 0.53, 0.52, 0.65, 0.011);
        const D = Brush(W, (a, t) => [x + a, t, 0.6045, 0, 0, 1], 1);
        D.path([[-0.04, 0.42], [0.04, 0.42], [0.04, 0.74], [-0.04, 0.74], [-0.04, 0.42]], 0.008); D.path([[-0.03, 0.58], [0, 0.71], [0.03, 0.58], [0, 0.45], [-0.03, 0.58]], 0.011);
        for (const z of [-0.14, -0.55, -0.97, -1.39]) ball(F, out + s * 0.006, ys(z), z, 0.0145, few(9, 5), STEEL);
        for (const z of [-0.3, -0.78]) beam(F, [x, ys(z) - 0.125, z], [x, ys(z) + 0.125, z + 0.001], 0.122, 0.04, few(8, 3), STEEL, 0.004);
      }
      // The disc on the seat's flank.
      const disc = (r, a, l) => [s * l, 0.2 + cos(a) * r, -1.55 + sin(a) * r];
      turned(F, disc, [[0.44, 0.1], [0.482, 0.1], [0.49, 0.085], [0.49, 0.04], [0.52, 0.032], [0.526, 0.002]], few(24, 12, 6), STEEL);
      if (near) { const E = Brush(W, (a, t) => [s * 0.4945, 0.2 + cos(a) * t, -1.55 + sin(a) * t, s, 0, 0], 0.4); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; E.tri([a - 0.3, 0.05], [a, 0.082], [a + 0.3, 0.05]); } }
    }
    // The gunner's seat, the trail's end: a block on the ground, shod in iron, with a board on it; and what ties the cheeks.
    beam(W, [0, 0.18, -1.73], [0, 0.18, -1.37], 0.88, 0.36, few(12, 3, 1), ALONG, 0.02); beam(W, [0, CANNON.stool.y - 0.03, -1.75], [0, CANNON.stool.y - 0.03, -1.35], 0.62, 0.06, few(14, 3, 1), ALONG, 0.014);
    if (near) for (const z of [-1.7, -1.4]) beam(F, [0, 0.18, z - 0.022], [0, 0.18, z + 0.022], 0.892, 0.372, few(3, 1), STEEL, 0.02);
    beam(W, [0, 0.3, -0.98], [0, 0.3, -0.84], 0.7, 0.13, few(5, 2, 1), ALONG); beam(W, [0, WHEEL.r, T.z - 0.055], [0, WHEEL.r, T.z + 0.055], 1.06, 0.11, few(4, 2, 1), ALONG);
    beam(W, [0, 0.37, 0.47], [0, 0.37, 0.56], 0.7, 0.13, few(4, 2, 1), ALONG);
    // The plate hung on its front, with the stave on it, and the ring under that.
    beam(F, [0, 0.315, 0.56], [0, 0.315, 0.585], 0.27, 0.27, few(2, 1, 1), IRON, 0.008);
    { const B = Brush(W, (s, t) => [s, 0.315 + t, 0.5885, 0, 0, 1], 1, far); B.stave(0, 0, 0.108, 0, bare ? 0.02 : 0.0115, near); if (near) B.path([[-0.121, -0.121], [0.121, -0.121], [0.121, 0.121], [-0.121, 0.121], [-0.121, -0.121]], 0.008);
      const C = Brush(W, (s, t) => [s, 0.37 + t, 0.5645, 0, 0, 1], 1); for (const m of [-1, 1]) for (const c of bare ? [0.24] : [0.185, 0.265]) C.path([[m * c - 0.035, 0], [m * c, 0.045], [m * c + 0.035, 0], [m * c, -0.045], [m * c - 0.035, 0]], 0.011); }
    if (near) {
      for (const m of [-1, 1]) for (const e of [-1, 1]) ball(F, m * 0.118, 0.315 + e * 0.118, 0.588, 0.011, few(8, 5), STEEL);
      hoop(F, [0.24, 0.29, 0.59], 0.026, 0.009, X, Y, few(6, 4), few(14, 8), STEEL); hoop(F, [0.24, 0.2, 0.592], 0.066, 0.0125, X, Y, few(8, 5), few(26, 14), STEEL);
      for (const m of [-1, 1]) { hoop(F, [m * 0.3, 0.41, -1.36], 0.03, 0.009, X, Y, few(6, 4), few(14, 8), STEEL); hoop(F, [m * 0.3, 0.33, -1.345], 0.055, 0.0105, X, Y, few(7, 5), few(22, 12), STEEL); }
    }
    yield* pause(slice);

    // ---------- the wheels ----------
    const rim = few(56, 24, 10);
    for (const s of [-1, 1]) {
      const at = (r, a, l) => [s * (WHEEL.x + l), WHEEL.r + cos(a) * r, T.z + sin(a) * r], h = WHEEL.wide / 2, R = WHEEL.r, r = WHEEL.face, middle = at(0, 0, 0);
      // The tyre and its two faces, and the planks between, seamed from the hub out.
      turned(F, at, [[-h, R - 0.008], [-h + 0.01, R], [0, R], [h - 0.01, R], [h, R - 0.008]], rim, STEEL, { from: middle });
      const planks = (x, y, z, e, out) => { const a = Math.atan2(z - T.z, y - WHEEL.r) / TAU * 12, k = abs(a - Math.round(a)) * hypot(y - WHEEL.r, z - T.z) * TAU / 12, d = hypot(y - WHEEL.r, z - T.z); ALONG(d + Math.floor(a + 0.5) * 3.7, a * 0.09, d, 1, out); mix(out, 5, 5, 5, 0.9 * ramp(0.008, 0.003, k)); };
      for (const e of [-1, 1]) {
        turned(F, at, [[e * h, R - 0.008], [e * h, (R + r) / 2], [e * h, r], [e * (h - 0.018), r - 0.004]], rim, IRON, { from: middle });
        turned(W, at, rows(e * (h - 0.018), r, e * (h - 0.018), 0.06, few(9, 3, 1)), few(96, 24, 10), planks, { from: middle });
      }
      // The hub: a painted boss, steel at its lip, a nut on the axle.
      turned(F, at, [[h - 0.02, 0.118], [h + 0.02, 0.116], [h + 0.036, 0.104], [h + 0.066, 0.066], [h + 0.07, 0.05]], few(28, 14, 7), IRON); turned(F, at, [[h + 0.06, 0.05], [h + 0.1, 0.047], [h + 0.108, 0.036], [h + 0.11, 0.002]], few(14, 8, 5), STEEL);
      turned(F, at, [[-h + 0.02, 0.09], [-h - 0.05, 0.08], [-h - 0.05, 0.03]], few(18, 10, 5), STEEL);
      if (near) hoop(F, at(0, 0, h + 0.004), 0.119, 0.0095, Y, Z, few(6, 4), few(28, 14), STEEL);
      if (near) for (let i = 0; i < 8; i++) { const p = at((R + r) / 2, (i + 0.5) / 8 * TAU, h + 0.003); ball(F, p[0], p[1], p[2], 0.013, 8, STEEL); }
      const flat = (l) => (a, d) => [...at(d, a, l), s, 0, 0], B = Brush(W, flat(h + 0.004), 0.12), n = bare ? 16 : 24, lo = r + 0.013, hi = R - 0.02, c = (lo + hi) / 2, k = bare ? 0.016 : 0.0095;
      // Round its face, a zigzag crossed on itself. A line's own breadth there is laid in radians and metres alike, so these are patches.
      for (let i = 0; i < n; i++) { const a = i / n * TAU, q = PI / n, w = k / c / 2; for (const [t0, t1] of bare ? [[lo, hi]] : [[lo, hi], [hi, lo]]) { B.tri([a - q - w, t0], [a, t1], [a - q + w, t0]); B.tri([a + q - w, t0], [a, t1], [a + q + w, t0]); } if (near) B.tri([a - w * 2.4, c], [a, c + 0.017], [a + w * 2.4, c]); }
      const D = Brush(W, (y, z) => [s * (WHEEL.x + h - 0.0135), WHEEL.r + y, T.z + z, s, 0, 0], 1, far); D.stave(0, 0, 0.335, 0.115, bare ? 0.042 : 0.026, near);
      if (near) { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, p = (d, o) => [cos(a) * d - sin(a) * o, sin(a) * d + cos(a) * o]; D.tri(p(0.12, -0.03), p(0.2, 0), p(0.12, 0.03)); }
        // And on the boss and round the tread.
        const H = Brush(W, (a, t) => { const l = lerp(h + 0.0385, h + 0.0685, t), d = lerp(0.105, 0.067, t); return [...at(d, a, l), s, 0, 0]; }, 0.5); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; H.tri([a - 0.26, 0.02], [a, 0.9], [a + 0.26, 0.02]); }
        const G = Brush(W, (d, l) => { const a = d / R; return [...at(R + 0.0035, a, l), 0, cos(a), sin(a)]; }, 0.06), m = 18, step = TAU * R / m; for (let i = 0; i < m; i++) { const d = i * step, q = step / 2; G.path([[d - q, 0], [d, 0.042], [d + q, 0], [d, -0.042], [d - q, 0]], 0.011); if (near) G.path([[d - q * 0.4, 0], [d, 0.018], [d + q * 0.4, 0], [d, -0.018], [d - q * 0.4, 0]], 0.009); } }
    }
    yield* pause(slice);

    // Each point darkened by what stands close over it, in the measure `shade` was made for: `K` of its size, `BACK` along.
    const K = 0.6, BACK = 0.36, all = [P.barrel.plate, P.barrel.soft, P.carriage.plate, P.carriage.soft];
    for (const M of all) for (let i = 0; i < M.verts.length; i += 3) { M.verts[i] *= K; M.verts[i + 1] *= K; M.verts[i + 2] = M.verts[i + 2] * K + BACK; }
    yield* shade(P, slice);
    for (const M of all) for (let i = 0; i < M.verts.length; i += 3) { M.verts[i] /= K; M.verts[i + 1] /= K; M.verts[i + 2] = (M.verts[i + 2] - BACK) / K; }
    const out = finish(P, { barrel: [0, T.y, T.z], carriage: [0, 0, 0] }, { barrel: 0.12, carriage: 0.08 });
    for (const name of ["barrel", "carriage"]) for (const kind of ["plate", "soft"]) out[name][kind].paint = Uint32Array.from(P[name][kind].paint || []);
    return out;
  };
  const levels = [0, 1, 2].map((level) => cachedSteps(buildSteps(level))), fitted = cachedSteps(buildSteps(0, true));
  const lists = (M) => ({ barrel: [M.barrel.plate, M.barrel.soft], carriage: [M.carriage.plate, M.carriage.soft] });
  // One of its parts in another paint, its points shared with the first: `tint(rgb, painted)` answers a point's colour.
  // `bare` leaves off what is painted on it; `flat` colours its faces too, which canvas draws by.
  const recolour = (g, tint, bare, flat) => {
    const from = g.vertexPigment, to = new Uint8Array(from.length), painted = new Uint8Array(from.length / 3), rgb = [0, 0, 0];
    for (const i of g.paint) painted[i] = 1;
    for (let i = 0; i < painted.length; i++) { rgb[0] = from[i * 3]; rgb[1] = from[i * 3 + 1]; rgb[2] = from[i * 3 + 2]; tint(rgb, painted[i]); to.set(rgb, i * 3); }
    let faces = bare || flat ? facesOf(g) : g.faces;
    // (a painted band is iron, seen from off, and stays; what a brush laid on it glows faintly, and goes)
    if (bare) faces = faces.filter((f) => !(painted[f.i[0]] && f.emissive === 0.125));
    if (flat) faces = faces.map((f) => { const i = f.i[0] * 3; return { ...f, color: [to[i], to[i + 1], to[i + 2]] }; });
    return { ...g, vertexPigment: to, faces, foliageLods: undefined };
  };
  const BLUE = (c, painted) => { if (painted) { const k = c[0] / 224; c[0] = min(255, 112 * k); c[1] = min(255, 196 * k); c[2] = min(255, 250 * k); } };
  const BLACK = (c) => { const k = 0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2]; c[0] = 0.5 * k; c[1] = 0.5 * k; c[2] = 0.54 * k; };
  const ranked = (M) => { for (const name of ["barrel", "carriage"]) M[0][name].forEach((g, i) => { g.foliageLods = { owner: g, medium: M[1][name][i], far: M[2][name][i] }; }); return M[0]; };
  const inPaint = (M, tint, bare, flat) => ({ barrel: M.barrel.map((g) => recolour(g, tint, bare, flat)), carriage: M.carriage.map((g) => recolour(g, tint, bare, flat)) });
  const packAll = (m) => { for (const g of [...m.barrel, ...m.carriage]) kept(g, 64); return m; };
  const steps = cachedSteps(function* (slice = null) {
    const M = []; for (const level of levels) M.push(lists(yield* level.steps(slice)));
    // The gun first, out of their plain faces; then they are packed, and the blue ones share what they hold.
    const gun = broadside([lists(yield* fitted.steps(slice)), M[1], M[2]].map((m) => inPaint(m, BLACK, true, false))); fitted.clear(); yield* pause(slice);
    for (const m of M) { packAll(m); yield* pause(slice); }
    return { orange: ranked(M), blue: ranked(M.map((m) => inPaint(m, BLUE, false, false))), gun };
  });
  const lite = cached(() => { const M = lists(levels[2]()); const blue = packAll(inPaint(M, BLUE, false, true)), gun = broadside([inPaint(M, BLACK, true, true)]); return { orange: packAll(M), blue, gun }; });
  // The whole cannon as one of a ship's guns at each level, its foot at the origin and its muzzle out to +x (port).
  const broadside = (levels) => {
    const made = levels.map((M) => {
      const g = { verts: [], faces: [], lines: [], smooth: true, chrome: 0.1, castShadow: false }, tone = [];
      for (const [list, y, z] of [[M.carriage, 0, 0], [M.barrel, T.y, T.z]]) for (const part of list) {
        const v = part.verts, map = new Int32Array(v.length / 3).fill(-1);
        for (const f of facesOf(part)) g.faces.push({ ...f, i: f.i.map((i) => { if (map[i] < 0) { map[i] = g.verts.length / 3; g.verts.push(v[i * 3 + 2] + z, v[i * 3 + 1] + y, -v[i * 3]); tone.push(part.vertexPigment[i * 3], part.vertexPigment[i * 3 + 1], part.vertexPigment[i * 3 + 2]); } return map[i]; }) });
      }
      g.vertexPigment = Uint8Array.from(tone); return kept(g);
    });
    if (made.length > 1) made[0].foliageLods = { owner: made[0], medium: made[1], far: made[2] };
    return made;
  };
  /** The cannon; `flat`, on canvas, its coarsest level alone. */
  const parts = (flat, paint = "orange") => (flat ? lite() : steps())[paint];
  parts.steps = steps.steps;
  /** One of a ship's guns, black, its foot at the origin and its muzzle to +x, at life size. */
  const gun = (flat) => (flat ? lite() : steps()).gun[0];
  // One of them from far off, foot at the origin and muzzle to +x as `gun`'s: its barrel, its wheels and its trail.
  const speck = cached(() => {
    const { box, turn, turnedX, turnedZ, moved, shaded } = BL.models, Q = PI / 2, wheel = () => turnedX(turn([[0.44, -0.07], [0.44, 0.07], [0, 0.07]], 8, "#17171a"), Q);
    return shaded([moved(turnedZ(turn([[0.1, -0.9], [0.29, -0.8], [0.27, 0], [0.2, 1.5], [0.28, 1.85], [0.28, CANNON.muzzle], [0, 1.9]], 7, "#1b1b1f"), -Q), T.z, T.y, 0), moved(wheel(), T.z, WHEEL.r, WHEEL.x), moved(turnedX(turn([[0.44, -0.07], [0.44, 0.07], [0, 0.07]], 8, "#17171a"), -Q), T.z, WHEEL.r, -WHEEL.x)],
      [box({ w: 1.9, h: 0.24, d: 0.86, color: "#141315", offset: { x: -0.55, y: 0.34, z: 0 } })]);
  });
  // Every gun of a ship at once for a view from off, each `at` [x, y, z, side, size] in her frame, one geometry.
  const sets = scopedMap();
  const gunsFar = (at, key) => {
    if (!sets.has(key)) {
      const one = speck(), g = { ...one, verts: [], faces: [], lines: [], castShadow: false }, n = one.verts.length / 3; g.normals = one.normals ? [] : undefined;
      at.forEach(([x, y, z, side, size], k) => {
        const base = k * n;
        for (let i = 0; i < n; i++) { g.verts.push(x + side * size * one.verts[i * 3], y + size * one.verts[i * 3 + 1], z + side * size * one.verts[i * 3 + 2]); if (g.normals) g.normals.push(side * one.normals[i * 3], one.normals[i * 3 + 1], side * one.normals[i * 3 + 2]); }
        for (const f of one.faces) g.faces.push({ ...f, i: f.i.map((i) => base + i), ...(f.n ? { n: undefined } : {}) });
      });
      if (g.normals) g.normals = Float32Array.from(g.normals);
      sets.set(key, kept(g, 64));
    }
    return sets.get(key);
  };

  /** The iron ball, the stave on each of its six sides. */
  const shot = cached(() => {
    const R = 0.26, P = { ball: { plate: mold(), soft: mold() } }, M = P.ball.plate;
    ball(M, 0, 0, 0, R, 40, IRON);
    for (const [n, u, v] of [[X, Y, Z], [Y, Z, X], [Z, X, Y]]) for (const m of [-1, 1]) Brush(M, (s, t) => { const p = [0, 1, 2].map((k) => n[k] * m * R + u[k] * s + v[k] * t), l = hypot(p[0], p[1], p[2]), d = p.map((c) => c / l); return [d[0] * (R + 0.004), d[1] * (R + 0.004), d[2] * (R + 0.004), d[0], d[1], d[2]]; }, 0.06).stave(0, 0, 0.17, 0, 0.018, true);
    const g = finish(P, { ball: [0, 0, 0] }, { ball: 0.12 }).ball.plate;
    g.castShadow = false;
    return kept(g);
  });
  BL.keepCannon = { parts, gun, gunsFar, shot };
})();
