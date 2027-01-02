// The orange mage in the middle of the keep's Shield Hall (keep-halls-layout.js `ELDER`), from the maintainer's reference
// picture: a hood with nothing in it, a robe, mantle and cloak of black cloth written over in burning ones and noughts,
// a sun at his breast with the ₿ on it, and a bladed staff with a ring of fire in its crook. `create(lite, "blue")` is his
// brother on Cold Storj's dock (keep-layout.js `STORJ.mage`), the same but that all that burns burns blue; and
// `create(lite, "white")` the ones in the keep, their cloth white and their fire orange: eight round the top level's table and
// (keep-halls-layout.js `MAGES`), and Aras-Son in the Armory by the shipyard (keep-layout.js `ARMS`).
//
// He floats a little off the ground, rising and sinking. His cloth is `weave`s: a grid of points a function of where on the cloth and when, seen
// from both sides, its digits cut as faces of their own that ride on it. The cloths move one over another, each slower
// or later than the one within, and the cloak hangs close about him but for when it swells out wide (`flare`). Whoever comes inside his perimeter (`see`, once a frame each, then `update`) he looks
// at until they have gone out of it: his head first, then his shoulders, and last, slowly, all of him. Who comes right up to him he turns to face and
// drifts back from, no further than his `ROAM`. Every joint is a
// critically damped spring. Nothing here allocates after `create`.
(() => {
  "use strict";
  const BL = window.BL, { createNode, addChild } = BL.scene, { cachedSteps, variants } = BL.models;
  const { sin, cos, exp, abs, min, max, hypot, floor, asin, atan2, PI, TAU, clamp, lerp, ramp, bell, wrap, pause, hash, noise, put, burn, forged, cloth, HORN, COPPER, FIRE, LEATHER, LINK, mold, sheet, rod, ball, tools, shade, finish, pack } = BL.keepSculpt;
  // `S` his size against a man's, 2 m to his hood's point.
  const S = 1.6, JOINTS = { base: [0, 0, 0], torso: [0, 1.2, 0], head: [0, 1.66, -0.01], ring: [-0.462, 1.915, 0.165] };
  const NIGHT = cloth(40, 38, 42), GLOVE = cloth(30, 28, 30), IRON = forged(0, 0), EDGE = forged(0.012, 0);

  // ---------- cloth ----------
  // The digits, in a box one high about its middle: their points and the faces between them.
  const DIGITS = (() => {
    const out = [[-0.15, 0.5], [0.15, 0.5], [0.31, 0.3], [0.31, -0.3], [0.15, -0.5], [-0.15, -0.5], [-0.31, -0.3], [-0.31, 0.3]], within = [[-0.09, 0.37], [0.09, 0.37], [0.18, 0.24], [0.18, -0.24], [0.09, -0.37], [-0.09, -0.37], [-0.18, -0.24], [-0.18, 0.24]];
    return [
      { p: [...out, ...within, [-0.11, -0.19], [-0.06, -0.23], [0.11, 0.19], [0.06, 0.23]], q: [...out.map((_, i) => [i, (i + 1) % 8, 8 + (i + 1) % 8, 8 + i]), [19, 18, 17, 16]] },
      { p: [[-0.05, 0.5], [0.08, 0.5], [0.08, -0.4], [-0.05, -0.4], [-0.05, 0.36], [-0.25, 0.22], [-0.25, 0.34], [-0.26, -0.39], [0.28, -0.39], [0.28, -0.5], [-0.26, -0.5]], q: [[0, 1, 2, 3], [0, 4, 5, 6], [7, 8, 9, 10]] }
    ];
  })();
  const AT = [0, 0, 0], PEN = [0, 0, 0, 0], INK = [[255, 96, 20], [240, 74, 12], [255, 122, 34]];
  // A cloth of `nu` by `nv` cells. `shape(u, v, t, out)` is where a point of it is at `t` seconds; `paint(u, v, side,
  // out)` its colour and heat, on the side away from the upright through `about` (1) and the other (-1); `write(pen)`
  // sets its digits, `pen.col` down it and `pen.row` across it; `closed` joins its ends round.
  const weave = (nu, nv, { shape, paint, write = null, closed = false, about = [0, 0] }) => {
    const cols = nu + 1, side = cols * (nv + 1), verts = new Float64Array(side * 6), pigment = new Uint8Array(side * 6), heat = new Float64Array(side * 2), faces = [], at = (u, v) => { shape(closed ? u - floor(u) : u, v, 0, AT); return [AT[0], AT[1], AT[2]]; };
    const lay = (t) => {
      for (let j = 0, o = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, o += 3) {
        shape(closed && i === nu ? 0 : i / nu, j / nv, t, AT);
        verts[o] = verts[side * 3 + o] = AT[0]; verts[o + 1] = verts[side * 3 + o + 1] = AT[1]; verts[o + 2] = verts[side * 3 + o + 2] = AT[2];
      }
    };
    lay(0);
    let facing = 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = (j * cols + i) * 3, b = a + 3, d = a + cols * 3, c = d + 3, ux = verts[c] - verts[a], uy = verts[c + 1] - verts[a + 1], uz = verts[c + 2] - verts[a + 2], vx = verts[d] - verts[b], vy = verts[d + 1] - verts[b + 1], vz = verts[d + 2] - verts[b + 2];
      facing += (uy * vz - uz * vy) * (verts[a] - about[0]) + (ux * vy - uy * vx) * (verts[a + 2] - about[1]);
    }
    const way = facing < 0 ? -1 : 1;
    for (const s of [1, -1]) for (let j = 0, k = s > 0 ? 0 : side; j <= nv; j++) for (let i = 0; i <= nu; i++, k++) {
      paint(closed && i === nu ? 0 : i / nu, j / nv, s, PEN); heat[k] = PEN[3];
      for (let c = 0; c < 3; c++) pigment[k * 3 + c] = clamp(PEN[c], 0, 255);
    }
    for (let s = 1; s >= -1; s -= 2) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const o = (s > 0 ? 0 : side) + j * cols + i, q = [o, o + 1, o + cols + 1, o + cols];
      faces.push({ i: s * way > 0 ? q : q.reverse(), color: [pigment[o * 3], pigment[o * 3 + 1], pigment[o * 3 + 2]], emissive: Math.round((heat[q[0]] + heat[q[1]] + heat[q[2]] + heat[q[3]]) * 4) / 16 });
    }
    const geometry = { verts, faces, lines: [], smooth: true, dynamic: true, revision: 0, vertexPigment: pigment };
    // The digits: for each of their points, the cell it is over and how far across and down it.
    const cell = [], fu = [], fv = [], marks = [], ink = [];
    const slope = (u, v) => {
      const e = 0.004, u0 = closed ? u - e : max(0, u - e), u1 = closed ? u + e : min(1, u + e), v0 = max(0, v - e), v1 = min(1, v + e), a = at(u0, v), b = at(u1, v), c = at(u, v0), d = at(u, v1);
      return { U: a.map((p, i) => (b[i] - p) / (u1 - u0)), V: c.map((p, i) => (d[i] - p) / (v1 - v0)) };
    };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = hypot(a[0], a[1], a[2]) || 1; return a.map((c) => c / l); };
    const set = (u, v, size, s, up, { U, V }) => {
      const n = unit(cross(U, V)).map((c) => c * way * s), raw = up === "y" ? [0, 1, 0] : V.map((c) => up === "down" ? c : -c), k = dot(raw, n), Y = unit(raw.map((c, i) => c - n[i] * k)), X = cross(Y, n), uu = dot(U, U), vv = dot(V, V), uv = dot(U, V), det = uu * vv - uv * uv || 1;
      const D = DIGITS[hash(floor(u * 997), floor(v * 991), cell.length) < 0.5 ? 0 : 1], base = cell.length, tint = INK[floor(hash(cell.length, 3, 5) * 3)];
      for (const [x, y] of D.p) {
        const P = [0, 1, 2].map((i) => (X[i] * x + Y[i] * y) * size), a = dot(P, U), b = dot(P, V);
        let gu = (u + (a * vv - b * uv) / det) * nu, gv = (v + (b * uu - a * uv) / det) * nv;
        if (closed) gu = (gu + nu * 2) % nu;
        const i = clamp(floor(gu), 0, nu - 1), j = clamp(floor(gv), 0, nv - 1);
        cell.push(j * cols + i); fu.push(clamp(gu - i, 0, 1)); fv.push(clamp(gv - j, 0, 1));
      }
      // Laid on the side it is read from, and lit.
      for (const q of D.q) ink.push({ i: [...q].reverse().map((p) => p + base), color: tint, emissive: 0.7 });
      marks.push({ from: base, to: cell.length, lift: way * s * 0.005 });
    };
    const pen = {
      /** Digits down the cloth at `u` from `v0` to `v1`, `size(v)` high; `keep(v)` the share of them written. */
      col: (u, v0, v1, size, { side: s = 1, keep = () => 1, up = "up" } = {}) => {
        for (let v = v0, n = 0; v < v1; n++) { const m = slope(u, v), h = size(v), dv = h * 1.22 / hypot(...m.V); if (v + dv * 0.5 < v1 && hash(n, floor(u * 613), s + 4) < keep(v)) set(u, v + dv * 0.5, h, s, up, m); v += dv; }
      },
      /** Digits across the cloth at `v` from `u0` to `u1`. */
      row: (v, u0, u1, size, { side: s = 1, up = "up", keep = 1 } = {}) => {
        for (let u = u0, n = 0; u < u1; n++) { const m = slope(u, v), du = size * 0.84 / hypot(...m.U); if (u + du * 0.5 < u1 && hash(n, floor(v * 613), s + 9) < keep) set(u + du * 0.5, v, size, s, up, m); u += du; }
      }
    };
    if (write) write(pen);
    const script = cell.length ? { verts: new Float64Array(cell.length * 3), faces: ink, lines: [], smooth: true, dynamic: true, revision: 0, castShadow: false } : null;
    const over = () => {
      const W = script.verts, V = verts;
      for (let m = 0; m < marks.length; m++) {
        const M = marks[m], a = cell[M.from] * 3, c = a + cols * 3 + 3, b = a + 3, d = a + cols * 3, ux = V[c] - V[a], uy = V[c + 1] - V[a + 1], uz = V[c + 2] - V[a + 2], vx = V[d] - V[b], vy = V[d + 1] - V[b + 1], vz = V[d + 2] - V[b + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = M.lift / (hypot(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l;
        for (let k = M.from; k < M.to; k++) {
          const p = cell[k] * 3, x = fu[k], y = fv[k], q = p + cols * 3, A = (1 - x) * (1 - y), B = x * (1 - y), C = x * y, E = (1 - x) * y;
          W[k * 3] = V[p] * A + V[p + 3] * B + V[q + 3] * C + V[q] * E + nx; W[k * 3 + 1] = V[p + 1] * A + V[p + 4] * B + V[q + 4] * C + V[q + 1] * E + ny; W[k * 3 + 2] = V[p + 2] * A + V[p + 5] * B + V[q + 5] * C + V[q + 2] * E + nz;
        }
      }
    };
    if (script) over();
    return { geometry, script, move: (t) => { lay(t); geometry.revision++; if (script) { over(); script.revision++; } } };
  };

  // ---------- the cut of his clothes ----------
  // The robe from the belt, `a` round him: flat before him, folded behind, spread on the ground.
  const robeAt = (a, v, t, out, grow = 0) => {
    const w = v ** 1.35, c = cos(a), s = sin(a), loose = v * ramp(0.35, 0.9, abs(wrap(a))), slow = t * 0.55;
    const f = loose * (0.026 * cos(a * 13 + 0.35 * sin(slow + a)) + 0.012 * cos(a * 23 + 2)) + 0.007 * v * sin(slow * 1.6 + a * 2 - v * 3) + 0.05 * ramp(0.92, 1, v);
    out[0] = s * (0.158 + 0.27 * w + f + grow); out[1] = 1.215 - 1.205 * v; out[2] = c * (0.128 + (c > 0 ? 0.2 : 0.25) * w + f + grow);
    return f;
  };
  // How far the cloak is swelled out, 0 to 1; its digits are laid out for halfway.
  let flare = 0.5;
  // The cloak, from his right side (u 0) round his back to his left: it spreads behind him, its hem lifting at the sides.
  const cloakAt = (u, v, t, out) => {
    const a = -(1.42 + u * (TAU - 2.84)), w = v ** 1.5, edge = ramp(0.3, 0, min(u, 1 - u)) * flare, right = u < 0.5 ? 1 : 0, slow = t * 0.5, s = sin(a), c = cos(a);
    const f = v * (0.03 * cos(a * 15 + 0.4 * sin(slow * 0.8 + a * 2)) + 0.014 * cos(a * 27 + 1)) + w * (0.03 * sin(a * 3 - slow * 1.7 + v * 2) + 0.016 * sin(a * 5 + slow * 2.3 - v * 3));
    out[0] = s * (0.225 + (0.29 + 0.21 * flare + 0.34 * edge) * w + f);
    out[1] = 1.52 - 1.44 * v + w * edge * (right ? 0.3 : 0.44) + 0.05 * w * edge * sin(slow * 1.3 + u * 9) + 0.02 * w * cos(a * 9);
    out[2] = c * (0.17 + 0.24 * w + f) - 0.05 * v - 0.06 * w * edge + 0.05 * w * edge * sin(slow * 1.1 + 1 + right * 2);
    return f;
  };
  const along = (pts, t, k) => { const g = clamp(t, 0, 1) * (pts.length - 1), i = min(pts.length - 2, floor(g)), w = g - i, a = pts[max(0, i - 1)][k], b = pts[i][k], c = pts[i + 1][k], d = pts[min(pts.length - 1, i + 2)][k]; return 0.5 * (2 * b + (c - a) * w + (2 * a - 5 * b + 4 * c - d) * w * w + (3 * b - a - 3 * c + d) * w * w * w); };
  // The cloak's near edge, thrown over his left shoulder: down across his breast to his hip and out into the tail.
  const FOLD = [[0.045, 1.53, 0.2], [0.16, 1.36, 0.215], [0.29, 1.15, 0.205], [0.4, 0.93, 0.19], [0.53, 0.7, 0.14], [0.72, 0.52, 0.06], [0.93, 0.4, -0.03]], BACK = [[0.3, 1.53, 0.06], [0.345, 1.4, 0.07], [0.39, 1.21, 0.05], [0.47, 1.01, 0.02], [0.59, 0.8, -0.03], [0.77, 0.66, -0.09], [0.97, 0.56, -0.13]];
  const foldAt = (u, v, t, out) => {
    const slow = t * 0.5, puff = sin(PI * v), f = 0.012 * u * cos(v * 15 + 1) + 0.03 * puff * (1 - 0.5 * u) + u * u * 0.024 * sin(slow * 1.5 - u * 4 + v);
    const x = lerp(along(FOLD, u, 0), along(BACK, u, 0), v), shut = 1 - flare;
    out[0] = x - shut * 0.6 * max(0, x - 0.4) + f * 0.45; out[1] = lerp(along(FOLD, u, 1), along(BACK, u, 1), v) - shut * 0.3 * u * u + 0.02 * u * u * sin(slow * 1.2 + 2); out[2] = lerp(along(FOLD, u, 2), along(BACK, u, 2), v) + f;
    return f;
  };
  const mantleAt = (a, v, t, out, grow = 0) => {
    const c = cos(a), s = sin(a), r = sin(v * PI / 2) ** 0.85, slow = t * 0.6, f = v * v * (0.01 * cos(a * 9 + 0.5) + 0.0045 * sin(slow * 1.4 + a * 3));
    out[0] = s * (lerp(0.105, 0.335, r) + f + grow); out[2] = c * (lerp(0.105, c > 0 ? 0.215 : 0.225, r) + f + grow) - 0.005;
    out[1] = 1.675 - 0.055 * v - 0.115 * v ** 2.6 - 0.035 * v ** 3 * (bell(abs(wrap(a)) - 0.42, 0.22) + 0.6 * bell(abs(wrap(a)) - 1.57, 0.4)) + 0.0045 * v * v * sin(slow + a * 2);
    return f;
  };
  // His right sleeve, along the arm that holds the staff: close above, hanging deep below its mouth.
  const ARM = [[-0.19, 1.485, 0], [-0.28, 1.42, 0.03], [-0.36, 1.405, 0.08], [-0.435, 1.41, 0.13]];
  const sleeveAt = (u, v, t, out) => {
    const b = u * TAU, x = along(ARM, v, 0), y = along(ARM, v, 1), z = along(ARM, v, 2), up = cos(b), low = max(0, -up), drop = 0.02 + 0.35 * v ** 0.75, w = 0.062 + 0.03 * v - 0.03 * v * low, slow = t * 0.62, sway = low * low * v * v * (0.024 * sin(slow * 1.5) + 0.012 * sin(slow * 2.7 + 1));
    const h = sin(b) * w + sway + low * v * 0.012 * cos(v * 16);
    out[0] = x + h * 0.6 + 0.04 * low * v; out[1] = y + (up > 0 ? up * (0.066 + 0.008 * v) : up * (0.06 + drop)); out[2] = z + h * 0.8 - 0.03 * low * v;
    return 0;
  };
  const cuffAt = (u, v, t, out) => {
    const a = u * TAU, r = 0.072 + 0.035 * v * v, slow = t * 0.62; out[0] = 0.262 + 0.03 * v + sin(a) * r * 0.9 + 0.008 * v * sin(slow * 1.4 + 2); out[1] = 1.47 - 0.37 * v - 0.03 * v * v * cos(a + 2.6); out[2] = 0.005 + 0.07 * v + cos(a) * r + 0.008 * v * sin(slow * 1.2); return 0;
  };
  // The hood in arches one behind another, from the one his face would be in (v 0) up to its point and down his neck.
  const HOOD = [[0.155, 0.13, 1.878, 1.668], [0.09, 0.152, 1.955, 1.65], [0.0, 0.158, 1.985, 1.63], [-0.09, 0.146, 1.925, 1.61], [-0.15, 0.1, 1.82, 1.6], [-0.178, 0, 1.68, 1.6]];
  const hoodAt = (u, v, t, out, grow = 0) => {
    const b = u * PI, w = along(HOOD, v, 1) - grow, top = along(HOOD, v, 2) - grow, low = along(HOOD, v, 3), k = sin(b), f = 0.006 * cos(v * 17 + 3 * k) * ramp(0.1, 0.4, v) * k;
    out[0] = cos(b) * (w + f) * (1 + 0.1 * bell(k - 0.45, 0.3)); out[1] = low + (top - low) * k ** 0.85 + 0.022 * bell(b - PI / 2, 0.2) * (1 - v); out[2] = along(HOOD, v, 0) - 0.03 * (1 - v) * (1 - k) + 0.015 * (1 - v) * k;
    return f;
  };

  // ---------- his hard parts ----------
  const buildSteps = (lite) => function* (slice = null) {
    const D = lite ? 0.45 : 0.85, q = (n) => max(3, Math.round(n * D)), { thorn, chain } = tools(lite), parts = { base: {}, torso: {}, head: {}, ring: {} }, few = lite ? 5 : 8;
    const plate = (n) => parts[n].plate || (parts[n].plate = mold()), soft = (n) => parts[n].soft || (parts[n].soft = mold());
    const hoop = (M, c, r, thick, paint, n = 36) => rod(M, Array.from({ length: n + 1 }, (_, i) => { const a = i / n * TAU; return [c[0] + sin(a) * r, c[1] + cos(a) * r, c[2]]; }), thick, few, q(n * 2), paint);
    // Nothing: the dark in his hood.
    sheet(soft("head"), q(30), q(20), (u, v) => { hoodAt(u, lerp(0.1, 0.96, v), 0, AT, 0.012); return [AT[0], AT[1], AT[2]]; }, { paint: (x, y, z, e, out) => put(out, 3, 2, 2, 1), inward: true, from: [0, 1.75, 0.02] });
    ball(soft("head"), 0, 1.74, -0.02, 0.1, q(18), (x, y, z, e, out) => put(out, 2, 1, 1, 1));
    rod(soft("head"), Array.from({ length: 25 }, (_, i) => { hoodAt(i / 24, 0, 0, AT); return [AT[0], AT[1], AT[2]]; }), 0.0055, few, q(70), (x, y, z, e, out) => { put(out, 104, 48, 22, 1); });
    yield* pause(slice);
    // His breast under the belts and straps, and what hangs from them.
    const T = soft("torso"), I = plate("torso"), body = (a, y, g = 0) => { const t = clamp((y - 1.15) / 0.35, 0, 1); return [sin(a) * (0.152 + 0.055 * t + g), y, cos(a) * (0.122 + 0.045 * t + g)]; };
    sheet(T, q(64), q(26), (u, v) => body(u * TAU, lerp(1.12, 1.56, v)), { paint: NIGHT, closed: true });
    for (const [y, h, g] of [[1.235, 0.03, 0.012], [1.19, 0.024, 0.02]]) sheet(T, q(72), q(6), (u, v) => { const p = body(u * TAU, y, g + 0.003 * sin(v * PI)); return [p[0], y + (v - 0.5) * h + (g > 0.015 ? 0.012 * sin(u * TAU + 0.6) : 0), p[2]]; }, { paint: LEATHER, closed: true, thick: 0.005 });
    sheet(T, q(44), 4, (u, v) => { const a = lerp(-1.1, 0.75, u), p = body(a, lerp(1.27, 1.52, u), 0.009); return [p[0] + (v - 0.5) * 0.018, p[1] - (v - 0.5) * 0.032, p[2]]; }, { paint: LEATHER, from: [0, 1.4, 0], thick: 0.004 });
    const box = (M, x, y, z, w, h, d, paint) => sheet(M, lite ? 8 : 20, lite ? 5 : 12, (u, v) => { const a = u * TAU, e = v * PI, f = (t) => Math.sign(t) * abs(t) ** 0.3; return [x + w * f(sin(a)) * abs(sin(e)) ** 0.3, y + h * f(cos(e)), z + d * f(cos(a)) * abs(sin(e)) ** 0.3]; }, { paint, closed: true });
    const frame = (x, y, z, r) => rod(I, [[x - r, y - r], [x - r, y + r], [x + r, y + r], [x + r, y - r], [x - r, y - r]].map(([a, b]) => [a, b, z]), 0.0035, few, q(26), HORN);
    frame(-0.075, 1.235, 0.128, 0.019); frame(-0.02, 1.193, 0.145, 0.016); frame(-0.1, 1.335, 0.138, 0.017);
    box(T, -0.168, 1.155, 0.085, 0.026, 0.05, 0.022, LEATHER); box(T, -0.168, 1.165, 0.092, 0.011, 0.018, 0.018, FIRE);
    // Vials and a sheathed knife.
    for (const [x, long, glow] of [[0.075, 0.052, 0], [0.115, 0.05, 1], [0.158, 0.046, 1]]) {
      const z = 0.158 - x * x * 1.6, y = 1.168; rod(T, [[x, y, z], [x, y - long * 0.4, z], [x, y - long * 0.9, z], [x, y - long, z]], 0.0125, few, q(12), LEATHER); if (glow) rod(T, [[x, y - 0.012, z], [x, y - long * 0.62, z]], 0.0138, few, 4, FIRE); rod(I, [[x, y + 0.004, z], [x, y + 0.014, z]], 0.0095, few, 3, COPPER);
    }
    rod(I, [[0.098, 1.125, 0.16], [0.1, 1.05, 0.172], [0.101, 0.985, 0.182]], (t) => 0.014 * (1 - t) ** 0.55 + 0.0008, few, q(16), IRON);
    chain(T, [[-0.12, 1.18, 0.142], [-0.128, 1.05, 0.17], [-0.122, 0.92, 0.205], [-0.125, 0.8, 0.235]], 16);
    ball(T, -0.125, 0.785, 0.238, 0.0135, few + 4, FIRE); hoop(I, [-0.125, 0.785, 0.238], 0.017, 0.003, COPPER, 16);
    yield* pause(slice);
    // The sun at his throat, the Bitcoin coin its face, and the cords it hangs by.
    const c = [0, 1.555, 0.222], disc = (z, r, paint) => sheet(I, q(40), q(8), (u, v) => { const a = u * TAU; return [c[0] + sin(a) * r * v, c[1] + cos(a) * r * v, z - 0.004 * v * v]; }, { paint, closed: true, from: [0, 1.555, 0] });
    const lit = (r, g, b, heat) => (x, y, z, e, out) => { put(out, r, g, b, 0.92 + 0.12 * noise(x * 60, y * 60, z * 60)); out[3] = heat; };
    disc(c[2] + 0.004, 0.066, lit(247, 134, 20, 0.4));
    hoop(I, [c[0], c[1], c[2] + 0.002], 0.068, 0.0075, COPPER);
    // The ₿, its strokes from -1 to 1 up, leaning to his left as the mark does: flat bands, a little proud of the coin.
    const PALE = lit(255, 248, 236, 0.6), stroke = (pts, cells, half = 0.17) => {
      const n = pts.length - 1, at = (t, k) => { const i = min(n - 1, floor(t * n)), w = t * n - i, p0 = pts[max(0, i - 1)][k], p1 = pts[i][k], p2 = pts[i + 1][k], p3 = pts[min(n, i + 2)][k]; return 0.5 * (2 * p1 + (p2 - p0) * w + (2 * p0 - 5 * p1 + 4 * p2 - p3) * w * w + (3 * p1 - p0 - 3 * p2 + p3) * w * w * w); };
      sheet(I, q(cells), 4, (u, v) => {
        const a = max(0, u - 0.01), b = min(1, u + 0.01), dx = at(b, 0) - at(a, 0), dy = at(b, 1) - at(a, 1), l = hypot(dx, dy), s = (v * 2 - 1) * half, x = at(u, 0) - dy / l * s, y = at(u, 1) + dx / l * s;
        return [c[0] + (x * 0.97 + y * 0.242) * 0.039, c[1] + (y * 0.97 - x * 0.242) * 0.039, c[2] + 0.0065 + 0.0025 * (1 - (v * 2 - 1) ** 2)];
      }, { paint: PALE, from: [0, 1.555, 0], thick: 0.004 });
    };
    stroke([[-0.36, 0.8], [-0.36, 0], [-0.36, -0.8]], 8);
    stroke([[-0.7, 0.8], [-0.3, 0.8], [0.12, 0.8], [0.42, 0.68], [0.52, 0.42], [0.42, 0.16], [0.12, 0.04], [-0.36, 0.04]], 28);
    stroke([[-0.36, 0.04], [0.2, 0.04], [0.54, -0.1], [0.66, -0.38], [0.54, -0.66], [0.2, -0.8], [-0.3, -0.8], [-0.7, -0.8]], 28);
    for (const x of [-0.24, 0.22]) for (const s of [-1, 1]) stroke([[x, s * 0.8], [x, s * 1.24]], 4, 0.12);
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; thorn(I, [c[0] + sin(a) * 0.072, c[1] + cos(a) * 0.072, c[2]], [sin(a), cos(a), 0], i & 1 ? 0.018 : 0.034, 0.0034, [0, 0, 0], i & 1 ? COPPER : FIRE); }
    for (const s of [-1, 1]) {
      for (const k of [0, 1]) rod(T, Array.from({ length: 15 }, (_, i) => { const t = i / 14, w = t * 15 + k * PI; return [s * lerp(0.075, 0.215, t) + cos(w) * 0.0055, lerp(1.592, 1.672, t) + 0.018 * sin(PI * t) * -1 + sin(w) * 0.0055, lerp(0.215, 0.09, t * t)]; }), 0.0062, few, q(40), (x, y, z, e, out) => put(out, 122, 66, 42, 0.6 + 0.6 * noise(x * 70, y * 70, z * 70)));
      ball(I, s * 0.078, 1.59, 0.218, 0.0155, few + 4, COPPER); ball(I, s * 0.215, 1.674, 0.09, 0.013, few + 2, COPPER);
    }
    yield* pause(slice);
    // His hands: the right about the staff, the left hanging.
    const G = soft("base"), hand = [-0.5, 1.41, 0.17];
    rod(G, [ARM[2], [-0.425, 1.408, 0.125], [-0.462, 1.41, 0.15]], (t) => 0.036 - 0.004 * sin(t * PI), few + 4, q(14), GLOVE);
    ball(G, hand[0] + 0.028, hand[1], hand[2] - 0.012, 0.034, lite ? 8 : 16, GLOVE);
    for (let i = 0; i < 5; i++) {
      const thumb = i === 4, y = hand[1] + (thumb ? 0.052 : 0.033 - i * 0.0215), R = 0.03;
      rod(G, Array.from({ length: 7 }, (_, k) => { const a = thumb ? lerp(0.6, -1.8, k / 6) : lerp(0.2, 3.9, k / 6); return [hand[0] + cos(a) * R, y - 0.004 * k / 6 + (thumb ? -0.014 * k / 6 : 0), hand[2] + sin(a) * R]; }), (t) => 0.0125 - 0.003 * t + 0.0012 * sin(t * 19), few, q(20), GLOVE);
      if (i === 1) rod(G, Array.from({ length: 5 }, (_, k) => { const a = lerp(1.0, 1.7, k / 4); return [hand[0] + cos(a) * R, y, hand[2] + sin(a) * R]; }), 0.0142, few, 4, FIRE);
    }
    const H = soft("torso"), wrist = [0.292, 1.1, 0.075];
    rod(H, [[0.285, 1.2, 0.05], wrist, [0.295, 1.04, 0.09]], (t) => 0.034 - 0.006 * t, few + 4, q(12), GLOVE);
    ball(H, 0.297, 1.025, 0.095, 0.034, lite ? 8 : 14, GLOVE);
    for (let i = 0; i < 4; i++) { const z = 0.125 - i * 0.02, l = [0.9, 1.05, 1, 0.8][i]; rod(H, [[0.3, 1.025, z], [0.304, 0.985, z + 0.002], [0.3, 0.985 - 0.036 * l, z + 0.004], [0.286, 0.985 - 0.066 * l, z + 0.006]], (t) => 0.0125 - 0.005 * t, few, q(16), GLOVE); }
    rod(H, [[0.285, 1.035, 0.12], [0.272, 1.0, 0.138], [0.266, 0.965, 0.14]], (t) => 0.0125 - 0.004 * t, few, q(12), GLOVE);
    yield* pause(slice);
    // The staff: a dark, knotted shaft bound under its head, and the blade that bends round the ring.
    const W = plate("base"), shaft = (y) => [lerp(-0.462, -0.512, y / 1.75) + 0.004 * sin(y * 7), y, lerp(0.215, 0.16, y / 1.75) + 0.003 * sin(y * 5 + 1)], WOOD = (x, y, z, e, out) => put(out, 62, 47, 42, 0.45 + 0.8 * noise(x * 70, y * 12, z * 70));
    rod(W, Array.from({ length: 22 }, (_, i) => shaft(i / 21 * 1.78)), (t) => 0.0145 + 0.004 * t + 0.009 * bell(t - 0.5, 0.012) + 0.005 * bell(t - 0.52, 0.02) + 0.002 * noise(t * 40, 1, 1), lite ? 6 : 11, q(150), WOOD);
    thorn(W, shaft(0.88), [-0.5, 1, 0.2], 0.04, 0.012, [0, 0, 0], WOOD);
    rod(W, Array.from({ length: 34 }, (_, i) => { const p = shaft(1.655 + i * 0.0032), a = i * 0.55; return [p[0] + cos(a) * 0.0225, p[1], p[2] + sin(a) * 0.0225]; }), 0.0062, few, q(90), COPPER);
    const tip = (v) => shaft(1.76)[0] + 0.012 * v, blade = (u, v, s) => {
      const outer = -0.021 - 0.052 * sin(PI * clamp(v * 1.02, 0, 1)) ** 1.3 * (1 - 0.25 * v), inner = 0.021 + 0.034 * bell(v - 0.2, 0.07) - 0.032 * ramp(0.24, 0.45, v) + 0.012 * bell(v - 0.78, 0.09), end = 1 - ramp(0.8, 1, v) * 0.96, x = lerp(outer, inner, u) * end, k = abs(u * 2 - 1);
      return [tip(v) + x, 1.755 + 0.41 * v, 0.16 + s * 0.013 * (1 - k ** 3) * (1 - 0.8 * v)];
    };
    for (const s of [-1, 1]) sheet(W, q(18), q(64), (u, v) => blade(u, v, s), { from: [tip(0), 1.96, 0.16 - s * 0.2], paint: (x, y, z, e, out, u, v) => { const n = noise(x * 50, y * 20, z * 50), b = ramp(0.5, 0.05, u) * ramp(0.05, 0.3, v); put(out, lerp(78, 255, b), lerp(62, 186, b), lerp(56, 138, b), 0.55 + 0.6 * n); } });
    yield* pause(slice);
    const O = plate("ring"), o = JOINTS.ring;
    hoop(O, o, 0.036, 0.0055, FIRE); hoop(O, o, 0.022, 0.0034, FIRE, 20); hoop(O, o, 0.0295, 0.003, COPPER, 28);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = i % 4 ? 0.046 : 0.056; rod(O, [[o[0] + sin(a) * 0.036, o[1] + cos(a) * 0.036, o[2]], [o[0] + sin(a) * r, o[1] + cos(a) * r, o[2]]], (t) => 0.0032 * (1 - 0.7 * t), 4, 2, FIRE); }
    yield* shade(parts, slice);
    return yield* pack(finish(parts, JOINTS, { base: 0.08, torso: 0.1, ring: 0 }), slice);
  };
  // The blue one's colours: whatever is warm turned as far to the pale blue of the ice (keep-models.js `DIE_ICE`), so his
  // copper is blued steel and his leather slate.
  const chill = (c, o = 0) => { const r = c[o], b = c[o + 2]; if (r > b) { c[o] = b + (r - b) * 0.3; c[o + 1] = max(c[o + 1], b + (r - b) * 0.78); c[o + 2] = r; } return c; };
  const tinted = (g, tint) => {
    const pigment = g.vertexPigment && g.vertexPigment.slice();
    if (pigment) for (let i = 0; i < pigment.length; i += 3) tint(pigment, i);
    // Copied one by one: his parts may have been packed since they were built (keep-pack.js).
    const faces = Array.from({ length: g.faces.length }, (_, i) => { const f = BL.compactGeometry.copyFace(g, i); return { ...f, color: tint([...f.color]) }; });
    return { ...g, faces, ...(pigment ? { vertexPigment: pigment } : {}) };
  };
  // The white ones' cloth and gloves: whatever of them is near black and of no colour, white.
  const bleach = (c, o = 0) => { const hi = max(c[o], c[o + 1], c[o + 2]); if (hi < 90 && hi - min(c[o], c[o + 1], c[o + 2]) < 12) { const w = min(228, 96 + hi * 2.6); c[o] = w; c[o + 1] = w * 0.975; c[o + 2] = w * 0.94; } return c; };
  // 0 his parts and 1 the coarse ones; 2 and 3 the same in blue, 4 and 5 in white (but the dark in his hood).
  const LOOKS = ["black", "blue", "white"];
  const mesh = variants((i) => cachedSteps(i < 2 ? buildSteps(!!i) : function* (slice = null) {
    const first = yield* mesh(i % 2).steps(slice), out = {}, blue = i < 4;
    for (const name of Object.keys(first)) { out[name] = {}; for (const kind of Object.keys(first[name])) out[name][kind] = blue ? tinted(first[name][kind], chill) : kind === "soft" && name !== "head" ? tinted(first[name][kind], bleach) : first[name][kind]; }
    return yield* pack(out, slice);
  }));

  // ---------- his life ----------
  // His perimeter: he looks at whoever comes within `near` metres until they are `far` off. His head turns by itself as
  // far as `neck`; what is left his body follows at up to `turn` a second.
  const WATCH = { near: 9, far: 10.5, neck: 0.95, turn: 0.55 };
  // Past `STILL` m from the view his cloth holds still.
  const STILL = 70;
  // He floats `up` metres off the ground, `bob` more and less, once every `every` seconds.
  const FLOAT = { up: 0.31, bob: 0.12, every: 5.2 };
  // Whoever comes within `near` metres of his robe he faces, turning at up to `turn`, and backs away from at `speed`
  // until they are `free` off, staying within `r` of `z` before his place; he goes back at `home` once they have gone.
  const ROAM = { near: 1, free: 1.5, turn: 2.6, speed: 1.7, home: 0.8, accel: 2.2, z: 1.3, r: 2.6, tall: 2 };
  const CH = { headY: 0, headX: 1, backY: 2, backX: 3, flare: 4, leanX: 5, leanZ: 6 };
  /** One of them in a `look` of `LOOKS`, `size` times his height. `like`, another of his look: he wears that one's clothes,
   *  which move as that one's do, all of them drawn as one. `still`: he keeps his place and faces ahead, his head alone turning.
   *  `roam` how far before his place the middle of his ground is, and how far across it reaches (`ROAM.z`, `ROAM.r`). */
  const create = (lite, look = "black", { like = null, still = false, size = 1, roam = ROAM } = {}) => {
    flare = 0.5;
    const blue = look === "blue", white = look === "white", K = S * size;
    const M = mesh((lite ? 1 : 0) + LOOKS.indexOf(look) * 2)(), node = createNode({ scale: { x: K, y: K, z: K } }), N = {}, burning = [];
    const hang = (to, geometry, J, glow, dim = 1) => { const n = createNode({ geometry, position: { x: -J[0], y: -J[1], z: -J[2] } }); addChild(to, n); if (glow !== undefined) burning.push({ n, phase: glow, dim }); return n; };
    for (const [name, up] of [["base", null], ["torso", "base"], ["head", "torso"], ["ring", "base"]]) {
      const j = JOINTS[name], p = up ? JOINTS[up] : [0, 0, 0];
      N[name] = createNode({ position: { x: j[0] - p[0], y: j[1] - p[1], z: j[2] - p[2] } });
      addChild(up ? N[up] : node, N[name]);
      for (const kind of ["plate", "soft"]) if (M[name][kind]) { const n = createNode({ geometry: M[name][kind] }); addChild(N[name], n); burning.push({ n, phase: burning.length, dim: 1 }); }
    }
    // Black cloth lit from under, or white: `dark` in its folds, `hot` where the fire is behind it.
    const dye = (u, v, out, dark, hot) => {
      const n = 0.72 + 0.3 * noise(u * 90, v * 14, 3) + 0.2 * noise(u * 12, v * 6, 8);
      if (white) put(out, 226, 221, 212, 0.3 + 0.7 * min(1.1, n * dark)); else put(out, 15, 14, 17, n * dark);
      const h = clamp(hot * (0.75 + 0.5 * noise(u * 26, v * 5, 5)), 0, 1); out[0] = lerp(out[0], 178, h); out[1] = lerp(out[1], 50, h); out[2] = lerp(out[2], 10, h); out[3] = h > 0.12 ? h * 0.26 : 0;
    };
    const g = (n) => max(4, Math.round(n * (lite ? 0.45 : 1))), some = lite ? 0.45 : 1;
    const sew = () => {
      const robe = weave(g(92), g(20), { closed: true, shape: (u, v, t, out) => robeAt(u * TAU, v, t, out),
        paint: (u, v, s, out) => dye(u, v, out, (0.75 + 0.4 * cos(u * TAU * 13) * v) * (s > 0 ? 1 : 0.4), s > 0 ? 0.16 * ramp(0.72, 1, v) * ramp(0.2, -0.9, cos(u * TAU * 13)) + 0.16 * ramp(0.95, 1, v) : 0) });
      const wide = (v) => lerp(0.112, 0.15, v), panel = weave(g(14), g(26), { shape: (u, v, t, out) => { const s = u * 2 - 1, w = v * 0.95, rx = 0.158 + 0.27 * w ** 1.35; robeAt(asin(clamp(s * wide(v) / rx, -0.99, 0.99)), w, t, out, 0.012 + 0.006 * v); out[0] += 0.007 * v * v * sin(t * 0.42 + v * 2); },
        paint: (u, v, s, out) => dye(u, v, out, s > 0 ? 0.8 : 0.4, s > 0 ? 0.4 * ramp(0.035, 0.0, min(u, 1 - u)) + 0.12 * ramp(0.7, 1, v) : 0),
        write: (pen) => { for (const [u, h] of [[0.07, 0.013], [0.17, 0.024], [0.27, 0.014], [0.36, 0.032], [0.49, 0.036], [0.6, 0.015], [0.69, 0.033], [0.8, 0.013], [0.88, 0.022], [0.95, 0.011]]) pen.col(u, 0.03, 0.97, (v) => h * (0.85 + 0.4 * v), { keep: (v) => some * (0.94 - 0.62 * ramp(0.55, 1, v)) }); } });
      const cloak = weave(g(96), g(24), { shape: cloakAt,
        paint: (u, v, s, out) => { const a = 1.42 + u * (TAU - 2.84), fold = cos(a * 15), sideways = ramp(0.38, 0.1, min(u, 1 - u)); dye(u, v, out, 0.8 + 0.3 * fold * v * s, s > 0 ? 0.22 * ramp(0.95, 1, v) : (0.02 + 0.2 * ramp(0.3, 1, v)) * sideways * (0.62 + 0.38 * fold)); },
        write: (pen) => {
          const size = (v) => 0.018 + 0.036 * v;
          for (let i = 0; i < 9; i++) for (const s of [0, 1]) { const u = 0.022 + i * 0.037; pen.col(s ? 1 - u : u, 0.3 + 0.02 * (i % 3), 0.97, i % 3 === 2 ? (v) => size(v) * 0.5 : size, { side: -1, keep: (v) => some * (i < 6 ? 0.9 : 0.55) }); }
          for (let i = 0; i < 11; i++) pen.col(0.12 + i * 0.076, 0.42 + 0.1 * hash(i, 2, 2), 0.9, i & 1 ? (v) => size(v) * 0.5 : (v) => size(v) * 0.85, { side: 1, keep: (v) => some * 0.75 * ramp(0.36, 0.65, v) });
          pen.row(0.955, 0.01, 0.99, 0.036, { side: 1, keep: some });
        } });
      const fold = weave(g(44), g(10), { shape: foldAt, paint: (u, v, s, out) => dye(v, u, out, s > 0 ? 0.85 + 0.2 * cos(v * 15 + 1) : 0.5, s > 0 ? 0.35 * ramp(0.05, 0, v) + 0.1 * ramp(0.6, 1, u) : 0.1 * u),
        write: (pen) => { for (const [v, h, k] of [[0.09, 0.02, 0.96], [0.24, 0.026, 0.96], [0.4, 0.016, 0.85], [0.58, 0.024, 0.5]]) pen.row(v, 0.06, 0.88, h, { up: "down", keep: some * k }); } });
      const mantle = weave(g(84), g(10), { closed: true, shape: (u, v, t, out) => mantleAt(u * TAU, v, t, out),
        paint: (u, v, s, out) => dye(u, v, out, s > 0 ? 0.75 + 0.25 * v + 0.15 * cos(u * TAU * 9 + 0.5) * v : 0.35, s > 0 ? 0.5 * ramp(0.95, 1, v) : 0), write: (pen) => { pen.row(0.865, 0.004, 0.996, 0.036, { keep: lite ? 0.6 : 0.97 }); } });
      const sleeve = weave(g(30), g(20), { closed: true, about: [-0.33, 0.07], shape: sleeveAt, paint: (u, v, s, out) => dye(v, u, out, s > 0 ? 0.8 + 0.2 * cos(v * 16) : 0.25, s > 0 ? 0.5 * ramp(0.955, 1, v) + 0.1 * ramp(0.35, 1, v) * ramp(0.1, -1, cos(u * TAU)) : 0),
        write: (pen) => { pen.row(0.895, 0, 1, 0.027, { up: "up", keep: lite ? 0.6 : 0.97 }); } });
      const cuff = weave(g(26), g(9), { closed: true, about: [0.28, 0.04], shape: cuffAt, paint: (u, v, s, out) => dye(u, v, out, s > 0 ? 0.85 : 0.25, s > 0 ? 0.65 * ramp(0.94, 1, v) : 0), write: (pen) => { pen.row(0.86, 0, 1, 0.02, { keep: lite ? 0.6 : 0.97 }); } });
      const vest = weave(g(24), g(8), { shape: (u, v, t, out) => { const p = lerp(-0.62, 0.62, u), y = lerp(1.47, 1.265, v), k = clamp((y - 1.15) / 0.35, 0, 1); out[0] = sin(p) * (0.158 + 0.055 * k); out[1] = y; out[2] = cos(p) * (0.128 + 0.045 * k); }, paint: (u, v, s, out) => dye(u, v, out, s > 0 ? 0.8 : 0.3, 0.05),
        write: (pen) => { for (let i = 0; i < 12; i++) pen.col(0.05 + i * 0.082, 0.02, 0.98, () => i % 3 === 1 ? 0.02 : 0.014, { keep: () => some * 0.9 }); } });
      const hood = weave(g(44), g(22), { shape: hoodAt, about: [0, -0.02], paint: (u, v, s, out) => dye(u, v, out, s > 0 ? 0.85 + 0.25 * cos(v * 17 + 3 * sin(u * PI)) : 0.12, s > 0 ? 0.5 * ramp(0.035, 0, v) + 0.12 * ramp(0.2, 0.05, v) : 0), write: (pen) => { pen.row(0.085, 0.03, 0.97, 0.026, { up: "down", keep: lite ? 0.6 : 0.97 }); } });
      // Which way each hangs, and those that move.
      const cloths = [[robe, "base"], [panel, "base"], [cloak, "base"], [fold, "base"], [sleeve, "base"], [cuff, "torso"], [mantle, "torso"], [vest, "torso"], [hood, "head"]], moving = [[robe, panel, sleeve, cuff, mantle], [cloak, fold]];
      for (const [c] of cloths) for (const g of [c.geometry, c.script]) if (g) {
        if (blue) { const cold = tinted(g, chill); g.faces = cold.faces; if (cold.vertexPigment) g.vertexPigment = cold.vertexPigment; }
        BL.compactGeometry.packMoving(g);
      }
      return { cloths, moving, wearers: 1, dim: new Map([[cloak, 0.5], [fold, 0.7]]) };
    };
    const worn = like ? like.worn : sew(), moving = worn.moving;
    worn.cloths.forEach(([c, to], i) => { hang(N[to], c.geometry, JOINTS[to]); if (c.script) hang(N[to], c.script, JOINTS[to], i * 0.9, worn.dim.get(c) || 1); });

    const val = new Float64Array(7), vel = new Float64Array(7), aim = new Float64Array(7);
    const ease = (i, w, dt) => { const x = val[i] - aim[i], t = (vel[i] + w * x) * dt, e = exp(-w * dt); val[i] = aim[i] + (x + t) * e; vel[i] = (vel[i] - w * t) * e; };
    const me = { x: 0, z: 0, yaw: 0, spin: 0, vx: 0, vz: 0 }, home = { x: 0, z: 0 }, watch = { who: null, x: 0, y: 0, z: 0, seen: false }, next = { rec: null, d: 0, x: 0, y: 0, z: 0 };
    // `shy` while he is backing away, `girth` his robe's half breadth.
    let clock = like ? like.worn.wearers++ * 1.7 : 0, last = 0, odd = 0, shy = false, girth = 0.6;
    const place = (x, z, r) => { me.x = home.x = x; me.z = home.z = z; girth = r; };
    /** Someone at (x, z), their feet at `y`, this frame; `rec` any object that stays theirs. */
    const see = (rec, x, y, z) => {
      const d = hypot(x - me.x, z - me.z);
      if (abs(y) > 7 || d > WATCH.far) return;
      // The nearest of those who have come right up to him has his eye before any other.
      if (d - girth < ROAM.near && y < ROAM.tall && watch.who !== rec && (!watch.who || hypot(watch.x - me.x, watch.z - me.z) > d + 0.5)) watch.who = rec;
      if (watch.who === rec) { watch.x = x; watch.y = y; watch.z = z; watch.seen = true; }
      else if (d < WATCH.near && (!next.rec || d < next.d)) { next.rec = rec; next.d = d; next.x = x; next.y = y; next.z = z; }
    };
    const step = (dt) => {
      clock += dt;
      const on = !!watch.who, off = on ? wrap(atan2(watch.x - me.x, watch.z - me.z) - me.yaw) : 0;
      // His body comes round only for what his head cannot reach, and goes back to the water when they have gone.
      const dx = watch.x - me.x, dz = watch.z - me.z, away = hypot(dx, dz), gap = on && !still && watch.y < ROAM.tall ? away - girth : 99, close = gap < ROAM.near;
      shy = close || shy && gap < ROAM.free;
      const turn = !on || still ? -me.yaw : shy ? off : off - clamp(off, -WATCH.neck, WATCH.neck), most = shy ? ROAM.turn : WATCH.turn, rate = clamp(turn * (shy ? 2.4 : 0.9), -most, most);
      me.spin += (rate - me.spin) * min(1, dt * (shy ? 5 : 1.6));
      // Back from them, along the edge of his ground where he has come to it; home again when nobody is by the way.
      let wx = 0, wz = 0;
      if (shy && away > 0.05) { wx = -dx / away * ROAM.speed; wz = -dz / away * ROAM.speed; }
      else if (gap > ROAM.free + 0.6) { const hx = home.x - me.x, hz = home.z - me.z, h = hypot(hx, hz), v = min(ROAM.home, h * 0.8) / (h || 1); wx = hx * v; wz = hz * v; }
      const cx = me.x - home.x, cz = me.z - home.z - roam.z, c = hypot(cx, cz), outward = c > 0 ? (wx * cx + wz * cz) / c : 0;
      if (outward > 0) { const k = ramp(roam.r - 0.5, roam.r, c) * outward / c; wx -= cx * k; wz -= cz * k; }
      const gain = min(1, dt * ROAM.accel); me.vx += (wx - me.vx) * gain; me.vz += (wz - me.vz) * gain;
      me.x += me.vx * dt; me.z += me.vz * dt; me.yaw = wrap(me.yaw + me.spin * dt);
      const flat = max(1.5, hypot(watch.x - me.x, watch.z - me.z)), look = clamp(off, -1.15, 1.15), breath = sin(clock * 1.05);
      aim[CH.headY] = on ? look * 0.84 : 0.16 * sin(clock * 0.17) + 0.06 * sin(clock * 0.43 + 1); aim[CH.headX] = on ? clamp(atan2(1.75 * K - watch.y - 1, flat), 0, 0.5) * 0.8 : 0.07 + 0.012 * breath;
      aim[CH.backY] = on ? look * 0.16 : 0.012 * sin(clock * 0.31); aim[CH.backX] = 0.012 + 0.006 * breath;
      // The cloak: close about him, swelling out every so often as the air takes it, and as he moves.
      const pace = hypot(me.vx, me.vz), air = 0.5 + 0.32 * sin(clock * 0.41) + 0.18 * sin(clock * 0.93 + 1.2), sn = sin(me.yaw), cs = cos(me.yaw);
      aim[CH.flare] = max(0.06 + 0.94 * ramp(0.52, 0.84, air), min(0.55, pace * 0.35));
      aim[CH.leanX] = (me.vx * sn + me.vz * cs) * 0.05; aim[CH.leanZ] = -(me.vx * cs - me.vz * sn) * 0.05;
      ease(CH.headY, 3.4, dt); ease(CH.headX, 3.2, dt); ease(CH.backY, 2.2, dt); ease(CH.backX, 2.2, dt); ease(CH.flare, 1.3, dt); ease(CH.leanX, 2.4, dt); ease(CH.leanZ, 2.4, dt);
    };
    /** `dt` seconds on, after this frame's `see`s, for a view `off` metres away. */
    const update = (dt, off) => {
      if (!watch.seen) watch.who = null;
      if (!watch.who && next.rec) { watch.who = next.rec; watch.x = next.x; watch.y = next.y; watch.z = next.z; }
      watch.seen = false; next.rec = null;
      last = min(0.12, last + dt);
      while (last > 1e-4) { const h = min(1 / 60, last); step(h); last -= h; }
      node.position.x = me.x; node.position.z = me.z; node.position.y = size * (FLOAT.up + FLOAT.bob * sin(clock * TAU / FLOAT.every)); node.rotation.y = me.yaw;
      N.base.rotation.x = val[CH.leanX]; N.base.rotation.z = val[CH.leanZ];
      N.head.rotation.y = val[CH.headY]; N.head.rotation.x = val[CH.headX]; N.torso.rotation.y = val[CH.backY]; N.torso.rotation.x = val[CH.backX];
      N.torso.position.y = JOINTS.torso[1] + 0.003 * sin(clock * 1.05);
      N.ring.rotation.z = clock * 0.35;
      for (let i = 0; i < burning.length; i++) burning[i].n.glow = (0.84 + 0.13 * sin(clock * 0.9 + burning[i].phase) + 0.03 * sin(clock * 4.7 + burning[i].phase * 2)) * burning[i].dim;
      // They move so slowly that half of them a frame is enough: the clothes, then the cloak.
      if (!like && off < STILL) { odd ^= 1; flare = clamp(val[CH.flare], 0, 1); for (let i = 0; i < moving[odd].length; i++) moving[odd][i].move(clock); }
    };
    /** Somewhere by the ring in his staff, in the world, into `out`. */
    const ember = (out) => {
      const m = node.world, a = Math.random() * TAU, x = JOINTS.ring[0] + cos(a) * 0.05, y = JOINTS.ring[1] + sin(a) * 0.05, z = JOINTS.ring[2];
      out.x = m[0] * x + m[4] * y + m[8] * z + m[12]; out.y = m[1] * x + m[5] * y + m[9] * z + m[13]; out.z = m[2] * x + m[6] * y + m[10] * z + m[14];
      return out;
    };
    return { node, at: me, place, see, update, ember, joints: N, watching: watch, worn };
  };
  BL.keepMage = { mesh, create };
})();
