// The ice shootout's workshop: cloth cut as shells round a body, twill letters and numbers sewn on along the cloth's own
// curve, and the joint arithmetic both figures are posed with. Metres, +z the way the wearer faces, +x its left, y up.
(() => {
  "use strict";
  const BL = window.BL, M = BL.models, quat = BL.math.quat, rgbOf = BL.math.hexToRgb;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), mix = (a, b, t) => a + (b - a) * t;
  const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const tones = new Map(), tone = hex => { let c = tones.get(hex); if (!c) tones.set(hex, c = rgbOf(hex)); return c; };

  // ---- cloth ----
  // A closed shell from a surface `at(u, v)`: u runs once round the wearer (0 front, .25 its left, .5 back, .75 its right),
  // v from the bottom edge (0) to the top (1). `color(u, v)` is read at each face's middle; `cuts` and `sides` add rows and
  // columns exactly there, so a stripe's edge is straight. `lining` colours the inside, for an open hem or cuff.
  // `from` and `to` keep only part of the way round (an open panel).
  const shell = ({ at, around = 28, along = 10, cuts = [], sides = [], color, lining = null, from = 0, to = 1, emissive = 0 }) => {
    const g = M.geometry(), open = to - from < 1, steps = (n, extra, a, b) => {
      const all = []; for (let i = 0; i <= n; i++) all.push(a + (b - a) * i / n);
      for (const c of extra) if (c > a && c < b) { let near = 0; for (let i = 1; i < all.length; i++) if (Math.abs(all[i] - c) < Math.abs(all[near] - c)) near = i; if (near && near < all.length - 1 && Math.abs(all[near] - c) < (b - a) / n * .34 && !extra.includes(all[near])) all[near] = c; else if (!all.includes(c)) all.push(c); }
      return all.sort((p, q) => p - q); };
    const us = steps(around, sides, from, to), vs = steps(along, cuts, 0, 1), cols = open ? us.length : us.length - 1;
    const fill = typeof color === "function" ? color : () => color;
    for (const v of vs) for (let i = 0; i < cols; i++) g.verts.push(...at(us[i], v));
    for (let j = 1; j < vs.length; j++) for (let i = 1; i < us.length; i++) {
      const a = (j - 1) * cols + i - 1, b = (j - 1) * cols + i % cols, c = j * cols + i % cols, d = j * cols + i - 1, hex = fill((us[i - 1] + us[i]) / 2, (vs[j - 1] + vs[j]) / 2);
      if (hex) M.face(g, [a, b, c, d], tone(hex), { emissive });
    }
    if (lining) { const shift = g.verts.length / 3, n = g.faces.length; for (let i = 0, end = g.verts.length; i < end; i++) g.verts.push(g.verts[i]); for (let i = 0; i < n; i++) M.face(g, g.faces[i].i.map(k => k + shift).reverse(), tone(lining), { emissive }); }
    g.smooth = true;
    return g;
  };
  // The outward unit normal of a surface at (u, v), measured from its neighbours.
  const normal = (at, u, v, out = [0, 0, 0]) => {
    const e = .002, a = at(u - e, v), b = at(u + e, v), c = at(u, Math.max(0, v - e)), d = at(u, Math.min(1, v + e));
    const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = d[0] - c[0], by = d[1] - c[1], bz = d[2] - c[2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
    out[0] = x / l; out[1] = y / l; out[2] = z / l; return out;
  };

  // ---- twill ----
  // Block letters as strokes in a box 1 high, `w` wide; corners cut the way sewn numbers are.
  const k = .2, O = [[0, k], [0, 1 - k], [k, 1], [.66 - k, 1], [.66, 1 - k], [.66, k], [.66 - k, 0], [k, 0]];
  const GLYPHS = {
    0: { w: .66, s: [O], c: [1] }, 1: { w: .4, s: [[[.02, .78], [.22, 1], [.22, 0]], [[0, 0], [.44, 0]]] }, 2: { w: .64, s: [[[0, .74], [0, 1 - k], [k, 1], [.64 - k, 1], [.64, 1 - k], [.64, .64], [0, .14], [0, 0], [.66, 0]]] },
    3: { w: .64, s: [[[0, .78], [0, 1 - .16], [.16, 1], [.48, 1], [.64, .84], [.64, .64], [.5, .52], [.24, .52]], [[.5, .52], [.64, .4], [.64, k], [.44, 0], [k, 0], [0, k], [0, .24]]] }, 4: { w: .68, s: [[[.5, 0], [.5, 1], [0, .32], [0, .26], [.7, .26]]] },
    5: { w: .64, s: [[[.62, 1], [0, 1], [0, .56], [.46, .56], [.64, .4], [.64, k], [.44, 0], [k, 0], [0, k]]] }, 6: { w: .64, s: [[[.64, .8], [.46, 1], [k, 1], [0, .8], [0, k], [k, 0], [.44, 0], [.64, k], [.64, .38], [.46, .55], [0, .55]]] },
    7: { w: .62, s: [[[0, 1], [.62, 1], [.62, .86], [.22, 0]]] }, 8: { w: .64, s: [[[.16, .53], [0, .67], [0, .84], [.16, 1], [.48, 1], [.64, .84], [.64, .67], [.48, .53], [.16, .53], [0, .38], [0, k], [k, 0], [.44, 0], [.64, k], [.64, .38], [.48, .53]]] },
    9: { w: .64, s: [[[0, k], [.18, 0], [.44, 0], [.64, k], [.64, .8], [.44, 1], [k, 1], [0, .8], [0, .62], [.18, .45], [.64, .45]]] },
    A: { w: .68, s: [[[0, 0], [0, .72], [.22, 1], [.46, 1], [.68, .72], [.68, 0]], [[0, .4], [.68, .4]]] }, B: { w: .64, s: [[[0, 0], [0, 1], [.46, 1], [.62, .86], [.62, .66], [.48, .53], [0, .53]], [[.48, .53], [.66, .38], [.66, .16], [.48, 0], [0, 0]]] },
    C: { w: .64, s: [[[.64, .74], [.64, .8], [.44, 1], [k, 1], [0, .8], [0, k], [k, 0], [.44, 0], [.64, k], [.64, .26]]] }, D: { w: .66, s: [[[0, 0], [0, 1], [.44, 1], [.66, .78], [.66, .22], [.44, 0], [0, 0]]] },
    E: { w: .58, s: [[[.6, 1], [0, 1], [0, 0], [.6, 0]], [[0, .52], [.48, .52]]] }, F: { w: .58, s: [[[.6, 1], [0, 1], [0, 0]], [[0, .52], [.48, .52]]] }, G: { w: .66, s: [[[.64, .76], [.64, .8], [.44, 1], [k, 1], [0, .8], [0, k], [k, 0], [.46, 0], [.66, k], [.66, .46], [.38, .46]]] },
    H: { w: .66, s: [[[0, 0], [0, 1]], [[.66, 0], [.66, 1]], [[0, .5], [.66, .5]]] }, I: { w: .3, s: [[[.15, 0], [.15, 1]], [[0, 1], [.3, 1]], [[0, 0], [.3, 0]]] }, J: { w: .58, s: [[[.58, 1], [.58, k], [.4, 0], [.18, 0], [0, k], [0, .3]]] },
    K: { w: .66, s: [[[0, 0], [0, 1]], [[.64, 1], [.06, .48]], [[.2, .6], [.66, 0]]] }, L: { w: .56, s: [[[0, 1], [0, 0], [.58, 0]]] }, M: { w: .84, s: [[[0, 0], [0, 1], [.42, .42], [.84, 1], [.84, 0]]] }, N: { w: .68, s: [[[0, 0], [0, 1], [.68, 0], [.68, 1]]] },
    O: { w: .66, s: [O], c: [1] }, P: { w: .62, s: [[[0, 0], [0, 1], [.44, 1], [.62, .84], [.62, .62], [.44, .46], [0, .46]]] }, Q: { w: .66, s: [O, [[.36, .3], [.7, -.06]]], c: [1] }, R: { w: .64, s: [[[0, 0], [0, 1], [.44, 1], [.62, .84], [.62, .64], [.44, .48], [0, .48]], [[.36, .48], [.66, 0]]] },
    S: { w: .62, s: [[[.62, .78], [.62, .82], [.44, 1], [.18, 1], [0, .84], [0, .66], [.16, .53], [.46, .5], [.62, .36], [.62, .18], [.44, 0], [.18, 0], [0, .18], [0, .24]]] }, T: { w: .64, s: [[[0, 1], [.64, 1]], [[.32, 1], [.32, 0]]] }, U: { w: .66, s: [[[0, 1], [0, k], [k, 0], [.46, 0], [.66, k], [.66, 1]]] },
    V: { w: .68, s: [[[0, 1], [.34, 0], [.68, 1]]] }, W: { w: .92, s: [[[0, 1], [.2, 0], [.46, .62], [.72, 0], [.92, 1]]] }, X: { w: .66, s: [[[0, 0], [.66, 1]], [[0, 1], [.66, 0]]] }, Y: { w: .66, s: [[[0, 1], [.33, .5], [.66, 1]], [[.33, .5], [.33, 0]]] }, Z: { w: .62, s: [[[0, 1], [.62, 1], [0, 0], [.64, 0]]] },
    "₿": { w: .66, s: [[[0, 0], [0, 1], [.46, 1], [.62, .86], [.62, .66], [.48, .53], [0, .53]], [[.48, .53], [.66, .38], [.66, .16], [.48, 0], [0, 0]], [[-.14, 1], [0, 1]], [[-.14, 0], [0, 0]], [[.18, 1], [.18, 1.2]], [[.4, 1], [.4, 1.2]], [[.18, 0], [.18, -.2]], [[.4, 0], [.4, -.2]]] },
    "-": { w: .4, s: [[[0, .5], [.4, .5]]] }, "'": { w: .1, s: [[[.05, 1], [.05, .74]]] }, "!": { w: .14, s: [[[.07, 1], [.07, .3]], [[.07, .13], [.07, 0]]] }, ".": { w: .14, s: [[[.07, .13], [.07, 0]]] }, " ": { w: .36, s: [] }
  };
  // One stroke `t` wide along a line of points, its corners mitred: flat convex pieces, counter-clockwise from the front.
  const stroke = (points, t, closed = false, cap = 0) => {
    const p = points.map(q => [q[0], q[1]]), n = p.length, h = t / 2, L = [], R = [];
    if (!closed && cap) { const e = (a, b) => { const x = a[0] - b[0], y = a[1] - b[1], l = Math.hypot(x, y) || 1; a[0] += x / l * cap; a[1] += y / l * cap; }; e(p[0], [...p[1]]); e(p[n - 1], [...p[n - 2]]); }
    const way = (a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    for (let i = 0; i < n; i++) {
      const a = closed || i ? way(p[(i + n - 1) % n], p[i]) : null, b = closed || i < n - 1 ? way(p[i], p[(i + 1) % n]) : null, u = a || b, w = b || a;
      let mx = -(u[1] + w[1]), my = u[0] + w[0]; const l = Math.hypot(mx, my) || 1; mx /= l; my /= l; const s = Math.min(1.45, 1 / Math.max(.2, mx * -w[1] + my * w[0])) * h;
      L.push([p[i][0] + mx * s, p[i][1] + my * s]); R.push([p[i][0] - mx * s, p[i][1] - my * s]);
    }
    const out = []; for (let i = 0; i < (closed ? n : n - 1); i++) { const j = (i + 1) % n; out.push([R[i], R[j], L[j], L[i]]); }
    return out;
  };
  // Words as flat pieces about their middle: `{ pieces, w, h }` in units of the letters' height.
  const letters = (text, { weight = .2, space = .17, grow = 0 } = {}) => {
    const pieces = []; let x = 0;
    for (const ch of String(text).toUpperCase()) { const G = GLYPHS[ch]; if (!G) continue; const t = weight + 2 * grow; G.s.forEach((line, i) => { for (const q of stroke(line, t, !!G.c?.[i], weight * .5 - .02 + grow)) pieces.push(q.map(([a, b]) => [a + x, b])); }); x += G.w + weight + space; }
    const w = Math.max(0, x - weight - space); for (const q of pieces) for (const v of q) { v[0] -= w / 2; v[1] -= .5; }
    return { pieces, w, h: 1 };
  };
  // Lay flat convex pieces (x across, y up, in metres) on a surface `at(u, v)`, centred at `u`, `v` and lifted `lift` off
  // it, cut fine enough (`fine`, metres) to follow the curve. `mirror` is never needed: +x of the pieces is always the
  // reader's right.
  const lay = (at, pieces, { u, v, lift = .004, color, size = 1, fine = .04, tilt = 0, emissive = 0 }) => {
    const g = M.geometry(), e = .004, c = at(u, v), a = at(u + e, v), b = at(u, Math.min(1, v + e)), d = at(u, Math.min(1, v + e) - e), ku = e / (Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) || 1), kv = e / (Math.hypot(b[0] - d[0], b[1] - d[1], b[2] - d[2]) || 1);
    const ct = Math.cos(tilt), st = Math.sin(tilt), n = [0, 0, 0], ink = tone(color), put = ([x, y]) => { const X = (x * ct - y * st) * size, Y = (x * st + y * ct) * size, uu = u + X * ku, vv = clamp(v + Y * kv, 0, 1), p = at(uu, vv); normal(at, uu, vv, n); return M.geometry && (g.verts.push(p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift), g.verts.length / 3 - 1); };
    const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], span = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) * size;
    for (const q of pieces) {
      const quad = q.length === 4 ? q : null;
      if (!quad) { M.face(g, q.map(put), ink, { emissive }); continue; }
      const U = Math.max(1, Math.ceil(Math.max(span(q[0], q[1]), span(q[3], q[2])) / fine)), V = Math.max(1, Math.ceil(Math.max(span(q[1], q[2]), span(q[0], q[3])) / fine)), ids = [];
      for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) ids.push(put(lerp(lerp(q[0], q[1], i / U), lerp(q[3], q[2], i / U), j / V)));
      for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const o = j * (U + 1) + i; M.face(g, [ids[o], ids[o + 1], ids[o + U + 2], ids[o + U + 1]], ink, { emissive }); }
    }
    g.smooth = true; g.castShadow = false;
    return g;
  };
  // Sewn-on words: a border layer with the face layer over it. `size` is the letters' height in metres.
  const twill = (at, text, { u, v, size, face, edge = null, border = .05, weight = .2, space = .17, lift = .004, fine, tilt = 0 }) => {
    const top = letters(text, { weight, space }), parts = [];
    if (edge) parts.push(lay(at, letters(text, { weight, space, grow: border }).pieces, { u, v, size, lift, color: edge, fine, tilt }));
    parts.push(lay(at, top.pieces, { u, v, size, lift: lift * (edge ? 1.9 : 1), color: face, fine, tilt }));
    const g = M.merge(...parts); g.smooth = true; g.castShadow = false; return g;
  };
  // A flat surface to lay on when the piece is flat: x across `w`, y up `h`, facing +z at depth z.
  const flat = (w, h, z = 0) => (u, v) => [(u - .5) * w, (v - .5) * h, z];
  // Filled round or many-sided shapes for crests: a fan cut into quads about a middle.
  const blob = (points, middle = [0, 0]) => { const out = []; for (let i = 0; i < points.length; i++) out.push([middle, points[i], points[(i + 1) % points.length]]); return out; };
  // A run of stitches along a line of flat points.
  const stitches = (points, { long = .018, gap = .012, thick = .004 } = {}) => { const out = []; for (let i = 1; i < points.length; i++) { const a = points[i - 1], b = points[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(l / (long + gap)); for (let j = 0; j < n; j++) { const t0 = (j * (long + gap) + gap / 2) / l, t1 = t0 + long / l; out.push(...stroke([[mix(a[0], b[0], t0), mix(a[1], b[1], t0)], [mix(a[0], b[0], t1), mix(a[1], b[1], t1)]], thick)); } } return out; };

  // ---- joints ----
  // A frame whose down (-y) runs along d and whose front (+z) looks as nearly along f as it can.
  const aim = (out, d, f) => {
    let l = Math.hypot(d[0], d[1], d[2]) || 1; const yx = -d[0] / l, yy = -d[1] / l, yz = -d[2] / l, k = f[0] * yx + f[1] * yy + f[2] * yz;
    let zx = f[0] - k * yx, zy = f[1] - k * yy, zz = f[2] - k * yz; l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    const xx = yy * zz - yz * zy, xy = yz * zx - yx * zz, xz = yx * zy - yy * zx, t = xx + yy + zz;
    if (t > 0) { const s = 2 * Math.sqrt(t + 1); out[3] = s / 4; out[0] = (yz - zy) / s; out[1] = (zx - xz) / s; out[2] = (xy - yx) / s; }
    else if (xx > yy && xx > zz) { const s = 2 * Math.sqrt(1 + xx - yy - zz); out[3] = (yz - zy) / s; out[0] = s / 4; out[1] = (yx + xy) / s; out[2] = (zx + xz) / s; }
    else if (yy > zz) { const s = 2 * Math.sqrt(1 + yy - xx - zz); out[3] = (zx - xz) / s; out[0] = (yx + xy) / s; out[1] = s / 4; out[2] = (zy + yz) / s; }
    else { const s = 2 * Math.sqrt(1 + zz - xx - yy); out[3] = (xy - yx) / s; out[0] = (zx + xz) / s; out[1] = (zy + yz) / s; out[2] = s / 4; }
    return out;
  };
  const turn = (o, q, x, y, z) => { const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x); o[0] = x + q[3] * tx + q[1] * tz - q[2] * ty; o[1] = y + q[3] * ty + q[2] * tx - q[0] * tz; o[2] = z + q[3] * tz + q[0] * ty - q[1] * tx; return o; };
  // (the modelled bodies' bones carry plain arrays, which math.js multiply cannot write to)
  const times = (o, a, b) => { const x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]; o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o; };
  const inverse = (o, q) => { o[0] = -q[0]; o[1] = -q[1]; o[2] = -q[2]; o[3] = q[3]; return o; };
  const qa = quat.create(), qb = quat.create(), up = [0, 0, 0], low = [0, 0, 0], mid = [0, 0, 0];
  // Bend a two-bone limb from `from` to `to` (both in the parent's frame), the joint pushed toward `pole`.
  const limb = (upper, lower, from, to, a, b, pole, front, lowFront, world) => {
    let dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2]; const far = Math.hypot(dx, dy, dz) || 1, d = clamp(far, Math.abs(a - b) + .01, a + b - .004);
    dx /= far; dy /= far; dz /= far; const along = (a * a - b * b + d * d) / (2 * d), out = Math.sqrt(Math.max(0, a * a - along * along)), k = pole[0] * dx + pole[1] * dy + pole[2] * dz;
    let px = pole[0] - k * dx, py = pole[1] - k * dy, pz = pole[2] - k * dz; const l = Math.hypot(px, py, pz) || 1; px /= l; py /= l; pz /= l;
    mid[0] = from[0] + dx * along + px * out; mid[1] = from[1] + dy * along + py * out; mid[2] = from[2] + dz * along + pz * out;
    up[0] = mid[0] - from[0]; up[1] = mid[1] - from[1]; up[2] = mid[2] - from[2]; low[0] = from[0] + dx * d - mid[0]; low[1] = from[1] + dy * d - mid[1]; low[2] = from[2] + dz * d - mid[2];
    aim(qa, up, front); aim(world, low, lowFront); quat.copy(upper.quaternion, qa); times(lower.quaternion, inverse(qb, qa), world);
  };
  BL.iceShootoutKit = Object.freeze({ clamp, mix, ease, shell, normal, letters, stroke, lay, twill, flat, blob, stitches, aim, turn, times, inverse, limb });
})();
