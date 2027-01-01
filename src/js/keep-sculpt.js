// How the court's mage and Frey are sculpted (keep-mage.js, keep-frey.js): smooth, not cut in voxels. A figure is
// `mold`s that `sheet`s, `rod`s and `ball`s are pressed into: grids of points over a surface, given thickness and a
// rolled edge where it is plate, painted a colour a point (metal, leather, cloth, and fire, which its faces give off),
// then darkened where the rest of the figure stands over it (`shade`) and cut into geometry about its joints (`finish`).
(() => {
  "use strict";
  const BL = window.BL;
  const { sin, cos, exp, abs, min, max, hypot, floor, sqrt, atan2, asin, acos, PI } = Math, TAU = PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
  const ramp = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const bell = (x, w) => exp(-(x / w) * (x / w));
  const wrap = (a) => atan2(sin(a), cos(a));
  const pause = function* (slice) { if (slice) yield* BL.buildTasks.pause(slice); };

  // ---------- noise ----------
  const hash = (x, y, z) => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  // `hash` at the eight corners round the point: a step along an axis adds that axis's number to its share of the hash.
  const corner = (m) => { const h = Math.imul(m ^ (m >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, z) => {
    const i = floor(x), j = floor(y), k = floor(z);
    let u = x - i, v = y - j, w = z - k;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const a = Math.imul(i, 374761393), b = a + 374761393 | 0, c = Math.imul(j, 668265263), d = c + 668265263 | 0, e = Math.imul(k, 1440662683), f = e + 1440662683 | 0;
    return lerp(lerp(lerp(corner(a ^ c ^ e), corner(b ^ c ^ e), u), lerp(corner(a ^ d ^ e), corner(b ^ d ^ e), u), v),
      lerp(lerp(corner(a ^ c ^ f), corner(b ^ c ^ f), u), lerp(corner(a ^ d ^ f), corner(b ^ d ^ f), u), v), w);
  };

  // ---------- paints: (x, y, z, how far from the sheet's edge, into, and where on the sheet) ----------
  // Into `out`: a colour, and how far it burns (0 to 1), which the faces give off as light.
  const put = (out, r, g, b, k) => { out[0] = r * k; out[1] = g * k; out[2] = b * k; out[3] = 0; };
  // `h` of fire over what is there: dull red at its edge, orange, and a yellow heart.
  const burn = (out, h) => {
    if (h < 0.06) return;
    const t = min(1, h), m = ramp(0.06, 0.4, t), k = ramp(0.45, 1, t);
    out[0] = lerp(out[0], lerp(150, 255, k), m); out[1] = lerp(out[1], lerp(26, 108, k), m); out[2] = lerp(out[2], lerp(4, 22, k), m); out[3] = max(out[3], m * lerp(0.28, 0.72, k));
  };
  // Blackened steel, long in the field: scoured bright in patches and along its edges, scratched, brown with rust in its
  // hollows. `trim` metres of beaten copper round its edge; `cracks`, how freely fire shows through splits in it.
  const forged = (trim, cracks, tone = 1) => (x, y, z, e, out) => {
    const broad = noise(x * 7 + 3, y * 7, z * 7), fine = noise(x * 38, y * 32, z * 38), scour = ramp(0.45, 0.8, broad * 0.3 + fine * 0.35 + 0.35 * noise(x * 24 + y * 50, y * 9, z * 24)), scratch = ramp(0.68, 0.82, noise(x * 110 + y * 60, y * 16, z * 110)) * 0.6, rust = ramp(0.52, 0.8, noise(x * 10 + 20, y * 10, z * 10 + 7)) * (0.35 + 0.5 * fine);
    const v = tone * (lerp(46, 98, scour) * (0.85 + 0.3 * broad) + 52 * scratch);
    let r = lerp(v * 0.95, 70, rust * 0.6), g = lerp(v, 42, rust * 0.6), b = lerp(v * 1.03, 30, rust * 0.6);
    if (trim) { const c = ramp(trim + 0.003, trim - 0.003, e), k = 0.55 + 0.75 * noise(x * 46, y * 46, z * 46); r = lerp(r, 158 * k, c); g = lerp(g, 78 * k, c); b = lerp(b, 40 * k, c); }
    else { const w = ramp(0.009, 0.001, e) * (0.4 + 0.6 * fine); r = lerp(r, 176, w); g = lerp(g, 176, w); b = lerp(b, 174, w); }
    put(out, r, g, b, 1);
    if (cracks) burn(out, ramp(0.05, 0.012, abs(noise(x * 15 + 1.3 * broad, y * 12, z * 15 + 5) - 0.5)) * 0.85 * ramp(0.74 - 0.3 * cracks, 0.9 - 0.3 * cracks, noise(x * 8 + 40, y * 8, z * 8)) * ramp(trim, trim + 0.012, e));
  };
  const HORN = (x, y, z, e, out) => put(out, 118, 116, 112, 0.5 + 0.75 * noise(x * 40, y * 40, z * 40));
  const COPPER = (x, y, z, e, out) => put(out, 190, 96, 46, 0.6 + 0.7 * noise(x * 50, y * 50, z * 50));
  const FIRE = (x, y, z, e, out) => { put(out, 0, 0, 0, 1); burn(out, 0.62 + 0.4 * noise(x * 60, y * 60, z * 60)); };
  const cloth = (r, g, b) => (x, y, z, e, out) => put(out, r, g, b, 0.7 + 0.4 * noise(x * 60, y * 22, z * 60) + 0.2 * noise(x * 9, y * 9, z * 9));
  const LEATHER = (x, y, z, e, out) => { const n = noise(x * 45, y * 45, z * 45), s = noise(x * 110, y * 18, z * 110); put(out, 66, 48, 40, 0.6 + 0.5 * n + 0.25 * s); };
  const LINK = (x, y, z, e, out) => put(out, 96, 92, 90, 0.5 + 0.8 * noise(x * 70, y * 70, z * 70));

  // ---------- sheets ----------
  const mold = () => ({ verts: [], norms: [], pigment: [], heat: [], faces: [] });
  const RGB = [0, 0, 0, 0], LIP = 2;
  // `f(u, v)` over `nu` by `nv` cells into the mold `M`. `closed` joins its two ends round; `from` is the point it faces
  // away from (its own middle otherwise), `inward` turns it to face that. `thick` gives it a back and a rim, `roll` a
  // raised edge `band` wide, `dent` a beaten surface, `skip(u, v)` leaves cells out, `crisp` (0 to 1) draws
  // the grid closer toward its open edges.
  const sheet = (M, nu, nv, f, { paint, closed = false, from = null, inward = false, thick = 0, roll = 0, band = 0.009, dent = 0, skip = null, crisp = 0 }) => {
    const near = (t) => t === 1 ? 1 : t - crisp * sin(t * TAU) / TAU;
    const cols = closed ? nu : nu + 1, rows = nv + 1, count = cols * rows, P = new Float64Array(count * 3), N = new Float64Array(count * 3), E = new Float64Array(count);
    for (let j = 0, o = 0; j < rows; j++) for (let i = 0; i < cols; i++, o += 3) { const p = f(closed ? i / nu : near(i / nu), near(j / nv)); P[o] = p[0]; P[o + 1] = p[1]; P[o + 2] = p[2]; }
    let cx = 0, cy = 0, cz = 0;
    if (from) [cx, cy, cz] = from; else { for (let o = 0; o < P.length; o += 3) { cx += P[o]; cy += P[o + 1]; cz += P[o + 2]; } cx /= count; cy /= count; cz /= count; }
    const normals = () => {
      N.fill(0);
      let facing = 0;
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const a = (j * cols + i) * 3, b = (j * cols + (i + 1) % cols) * 3, c = ((j + 1) * cols + (i + 1) % cols) * 3, d = ((j + 1) * cols + i) * 3;
        const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[b], vy = P[d + 1] - P[b + 1], vz = P[d + 2] - P[b + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        facing += nx * (P[a] + P[c] - 2 * cx) + ny * (P[a + 1] + P[c + 1] - 2 * cy) + nz * (P[a + 2] + P[c + 2] - 2 * cz);
        for (const q of [a, b, c, d]) { N[q] += nx; N[q + 1] += ny; N[q + 2] += nz; }
      }
      const s = (facing < 0) !== inward ? -1 : 1;
      for (let o = 0; o < N.length; o += 3) { const l = s * (hypot(N[o], N[o + 1], N[o + 2]) || 1); N[o] /= l; N[o + 1] /= l; N[o + 2] /= l; }
      return s < 0;
    };
    let flip = normals();
    // How far each point is from an open edge, along the sheet.
    const gap = (a, b) => hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    E.fill(1);
    for (let i = 0; i < cols; i++) {
      for (let j = 0, d = 0; j < rows; j++) { if (j) d += gap(j * cols + i, (j - 1) * cols + i); E[j * cols + i] = min(E[j * cols + i], d); }
      for (let j = rows - 1, d = 0; j >= 0; j--) { if (j < rows - 1) d += gap(j * cols + i, (j + 1) * cols + i); E[j * cols + i] = min(E[j * cols + i], d); }
    }
    if (!closed) for (let j = 0; j < rows; j++) {
      for (let i = 0, d = 0; i < cols; i++) { if (i) d += gap(j * cols + i, j * cols + i - 1); E[j * cols + i] = min(E[j * cols + i], d); }
      for (let i = cols - 1, d = 0; i >= 0; i--) { if (i < cols - 1) d += gap(j * cols + i, j * cols + i + 1); E[j * cols + i] = min(E[j * cols + i], d); }
    }
    if (roll || dent) {
      for (let k = 0, o = 0; k < count; k++, o += 3) {
        const h = roll * bell(E[k], band) + dent * (noise(P[o] * 24, P[o + 1] * 24, P[o + 2] * 24) - 0.5);
        P[o] += N[o] * h; P[o + 1] += N[o + 1] * h; P[o + 2] += N[o + 2] * h;
      }
      flip = normals();
    }
    const base = M.verts.length / 3;
    const add = (o, back) => {
      M.verts.push(P[o] - N[o] * back, P[o + 1] - N[o + 1] * back, P[o + 2] - N[o + 2] * back);
      const s = back ? -1 : 1, k = back ? 0.4 : 1;
      M.norms.push(N[o] * s, N[o + 1] * s, N[o + 2] * s);
      const n = o / 3; paint(P[o], P[o + 1], P[o + 2], E[n], RGB, closed ? n % cols / nu : near(n % cols / nu), near(floor(n / cols) / nv)); M.heat.push(back ? 0 : RGB[3]);
      M.pigment.push(RGB[0] * k, RGB[1] * k, RGB[2] * k);
    };
    for (let o = 0; o < P.length; o += 3) add(o, 0);
    if (thick) for (let o = 0; o < P.length; o += 3) add(o, thick);
    // A face takes its first point's colour for the canvas renderer, and in eighths the fire of all four.
    const H = M.heat, G = M.pigment, quad = (a, b, c, d) => M.faces.push({ i: flip ? [d, c, b, a] : [a, b, c, d], color: [G[a * 3], G[a * 3 + 1], G[a * 3 + 2]], emissive: Math.round((H[a] + H[b] + H[c] + H[d]) * 2) / 8 });
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (skip && skip(i / nu, j / nv)) continue;
      const a = base + j * cols + i, b = base + j * cols + (i + 1) % cols, c = base + (j + 1) * cols + (i + 1) % cols, d = base + (j + 1) * cols + i;
      quad(a, b, c, d);
      // Its back only as far in as an edge shows it.
      if (thick && (j < LIP || j >= nv - LIP || !closed && (i < LIP || i >= nu - LIP))) quad(d + count, c + count, b + count, a + count);
    }
    if (thick) {
      for (let i = 0; i < nu; i++) {
        const a = base + i, b = base + (i + 1) % cols, c = base + nv * cols + i, d = base + nv * cols + (i + 1) % cols;
        quad(a + count, b + count, b, a); quad(c, d, d + count, c + count);
      }
      if (!closed) for (let j = 0; j < nv; j++) {
        const a = base + j * cols, d = base + (j + 1) * cols;
        quad(a + count, a, d, d + count); quad(a + nu, a + nu + count, d + nu + count, d + nu);
      }
    }
  };
  // A round rod through `pts`, `r(t)` thick, its ends closed.
  const rod = (M, pts, r, seg, rings, paint) => {
    const n = pts.length - 1, at = (t, k) => {
      const g = clamp(t, 0, 1) * n, i = min(n - 1, floor(g)), w = g - i, p0 = pts[max(0, i - 1)][k], p1 = pts[i][k], p2 = pts[i + 1][k], p3 = pts[min(n, i + 2)][k];
      return 0.5 * (2 * p1 + (p2 - p0) * w + (2 * p0 - 5 * p1 + 4 * p2 - p3) * w * w + (3 * p1 - p0 - 3 * p2 + p3) * w * w * w);
    };
    const thick = typeof r === "function" ? r : () => r;
    sheet(M, seg, rings, (u, v) => {
      const t = v, e = 0.004;
      let dx = at(t + e, 0) - at(t - e, 0), dy = at(t + e, 1) - at(t - e, 1), dz = at(t + e, 2) - at(t - e, 2);
      const l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      let ax = abs(dy) < 0.9 ? -dz : 0, ay = abs(dy) < 0.9 ? 0 : dz, az = abs(dy) < 0.9 ? dx : -dy;
      const al = hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
      const bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax, a = u * TAU, R = thick(t) * (v === 0 || v === 1 ? 0.02 : 1), c = cos(a) * R, s = sin(a) * R;
      return [at(t, 0) + ax * c + bx * s, at(t, 1) + ay * c + by * s, at(t, 2) + az * c + bz * s];
    }, { paint, closed: true });
  };
  const ball = (M, x, y, z, r, seg, paint) => sheet(M, seg, max(3, seg >> 1), (u, v) => { const a = u * TAU, b = v * PI; return [x + r * sin(b) * cos(a), y + r * cos(b), z + r * sin(b) * sin(a)]; }, { paint, closed: true });
  // Small work, coarser if `lite`.
  const tools = (lite) => {
    // A thorn from `p` along `d`, `long`, bent toward `bend`; a chain of links along `pts`.
    const thorn = (M, p, d, long, r, bend = [0, 0, 0], paint = HORN) => {
      const l = long / (hypot(d[0], d[1], d[2]) || 1), at = (t) => [0, 1, 2].map((k) => p[k] + d[k] * l * t + bend[k] * long * t * t);
      rod(M, [at(-0.12), at(0.3), at(0.7), at(1)], (t) => r * (1 - t) ** 0.8 + 0.0006, lite ? 4 : 7, lite ? 3 : 7, paint);
    };
    const chain = (M, pts, n) => {
      const at = (t) => { const g = t * (pts.length - 1), i = min(pts.length - 2, floor(g)), w = g - i; return [0, 1, 2].map((k) => lerp(pts[i][k], pts[i + 1][k], w)); };
      for (let i = 0; i < n; i++) {
        const c = at((i + 0.5) / n), a = at(i / n), b = at((i + 1) / n), dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = hypot(dx, dy, dz), ux = dx / l, uy = dy / l, uz = dz / l;
        // Each link lies across the one before it.
        let sx = uy, sy = -ux, sz = 0; const sl = hypot(sx, sy) || 1; sx /= sl; sy /= sl;
        if (i & 1) { const tx = uy * sz - uz * sy, ty = uz * sx - ux * sz, tz = ux * sy - uy * sx; sx = tx; sy = ty; sz = tz; }
        const ring = [];
        for (let k = 0; k <= 8; k++) { const t = k / 8 * TAU, e = cos(t) * l * 0.74, f = sin(t) * 0.0115; ring.push([c[0] + ux * e + sx * f, c[1] + uy * e + sy * f, c[2] + uz * e + sz * f]); }
        rod(M, ring, 0.0042, lite ? 3 : 5, lite ? 6 : 10, LINK);
      }
    };
    return { thorn, chain };
  };
  // Every point darkened by how much of him stands close over it, and warmed by whatever of him burns there: a coarse
  // grid of where his surfaces are, and short rays out from each point through it.
  const RAYS = (() => { const out = []; for (let i = 0; i < 18; i++) { const y = 1 - (i + 0.5) / 9, r = sqrt(1 - y * y), a = i * 2.39996; out.push([cos(a) * r, y, sin(a) * r]); } return out; })();
  // How far out along a ray it looks, what a hit there counts for, and each ray's reach at each of those, laid flat: this
  // runs some millions of times for a room of figures.
  const FAR = (() => { const out = []; for (let s = 0.055; s < 0.21; s += 0.03) out.push(s); return Float64Array.from(out); })(), HITS = FAR.map((s) => 1 - s * 2.6);
  const RAY = Float64Array.from(RAYS.flat()), REACH = Float64Array.from(RAYS.flatMap((R) => Array.from(FAR, (s) => [R[0] * s, R[1] * s, R[2] * s]).flat()));
  const CELL = 0.026, GX = 64, GY = 84, GZ = 100;
  // The points `from` to `to` (their places in the mold's lists) darkened by what stands round them in `grid`, warmed by its fires.
  const shadePoints = (M, grid, from, to) => {
    const V = M.verts, N = M.norms, P = M.pigment, H = M.heat, rays = RAYS.length, steps = FAR.length;
    for (let i = from; i < to; i += 3) {
      const own = H[i / 3], x = V[i], y = V[i + 1], z = V[i + 2], nx = N[i], ny = N[i + 1], nz = N[i + 2];
      let hit = 0, sum = 0, warm = 0;
      for (let k = 0; k < rays; k++) {
        const d = RAY[k * 3] * nx + RAY[k * 3 + 1] * ny + RAY[k * 3 + 2] * nz;
        if (d < 0.18) continue;
        sum += d;
        for (let s = 0, r = k * steps * 3; s < steps; s++, r += 3) {
          const u = (x + REACH[r]) / CELL + GX / 2, v = (y + REACH[r + 1]) / CELL, w = (z + REACH[r + 2]) / CELL + 30;
          if (!(u >= 0 && v >= 0 && w >= 0 && u < GX && v < GY && w < GZ)) continue;
          const there = grid[((u | 0) * GY + (v | 0)) * GZ + (w | 0)];
          if (there) { hit += d * HITS[s]; if (there === 2) warm += d; break; }
        }
      }
      const k = lerp(1 - 0.72 * ramp(0.04, 0.95, sum ? hit / sum : 0), 1, min(1, own * 1.6)), w = sum ? min(1, warm / sum * 1.5) * (1 - own) : 0;
      P[i] = P[i] * k + 86 * w; P[i + 1] = P[i + 1] * k + 32 * w; P[i + 2] = P[i + 2] * k + 7 * w;
    }
  };
  // Points shaded between two chances to let the page draw.
  const SHADE_RUN = 4096 * 3;
  const shade = function* (parts, slice) {
    const grid = new Uint8Array(GX * GY * GZ), all = Object.values(parts).flatMap((p) => [p.plate, p.soft].filter(Boolean));
    for (const { verts: V, heat: H } of all) for (let i = 0; i < V.length; i += 3) {
      const u = V[i] / CELL + GX / 2, v = V[i + 1] / CELL, w = V[i + 2] / CELL + 30;
      if (!(u >= 0 && v >= 0 && w >= 0 && u < GX && v < GY && w < GZ)) continue;
      const c = ((u | 0) * GY + (v | 0)) * GZ + (w | 0);
      grid[c] = max(grid[c], H[i / 3] > 0.45 ? 2 : 1);
    }
    for (const M of all) for (let i = 0; i < M.verts.length; i += SHADE_RUN) {
      shadePoints(M, grid, i, min(i + SHADE_RUN, M.verts.length));
      yield* pause(slice);
    }
  };
  /** The molds of `parts` as geometry, each about its own joint; plate with the night's sheen, `sheen[name]` or `usual`. */
  const finish = (parts, joints, sheen, usual = 0) => {
    const out = {};
    for (const name of Object.keys(parts)) {
      const J = joints[name], made = out[name] = {};
      for (const kind of ["plate", "soft"]) {
        const M = parts[name][kind];
        if (!M) continue;
        for (let i = 0; i < M.verts.length; i += 3) { M.verts[i] -= J[0]; M.verts[i + 1] -= J[1]; M.verts[i + 2] -= J[2]; }
        const g = made[kind] = { verts: M.verts, faces: M.faces, lines: [], smooth: true };
        const P = M.pigment, bytes = g.vertexPigment = new Uint8Array(P.length);
        for (let i = 0; i < P.length; i++) bytes[i] = clamp(P[i], 0, 255);
        const shine = sheen[name] ?? usual;
        if (kind === "plate" && shine) g.chrome = shine;
      }
    }
    return out;
  };
  // A figure's finished `parts` packed as they are made (compact-geometry.js): near he is some hundreds of thousands of
  // faces, and a level nobody has come close enough to see never stands in the scene for keep-pack.js to find. A face's own
  // colour, which only the canvas renderer reads, is taken to a whole one, so it packs into its three bytes. `but` is
  // left plain, for cloth that moves.
  const whole = (v) => Math.round(clamp(v, 0, 255)) || 0;
  const packed = (g) => {
    if (BL.compactGeometry.storageOf(g)) return g;
    for (const { color } of g.faces) for (let k = 0; k < 3; k++) color[k] = whole(color[k]);
    return BL.compactGeometry.pack(g, { immutable: true, renderOnly: true });
  };
  const pack = function* (parts, slice) {
    for (const name of Object.keys(parts)) for (const g of Object.values(parts[name])) { packed(g); yield* pause(slice); }
    return parts;
  };
  // A picture painted anew, by `paint`, for whoever needs it: WebGL for its texture (gl-renderer.js `bindPicture`), `read`
  // for its pixels; neither keeps the canvas. `canvas` is one that is kept, for Canvas 2D, which draws from it every frame.
  // A new `version` has it painted again.
  const picture = (rect, paint) => {
    let kept = null, at = 0;
    return {
      rect, version: 1, paint,
      read: () => { const c = paint(), d = c.getContext("2d").getImageData(0, 0, c.width, c.height); c.width = c.height = 0; return d; },
      get canvas() { if (at !== this.version) { kept = paint(); at = this.version; } return kept; }
    };
  };
  // A geometry's surface wearing picture `P`, laid over `rect`.
  const pictured = (P, rect, background) => ({ picture: P, get canvas() { return P.canvas; }, get version() { return P.version; }, rect, smooth: true, mips: true, sharedAtlas: true, background });
  BL.keepSculpt = { picture, pictured, sin, cos, exp, abs, min, max, hypot, floor, sqrt, atan2, asin, acos, PI, TAU, clamp, lerp, ramp, bell, wrap, pause, hash, noise, put, burn, forged, cloth, HORN, COPPER, FIRE, LEATHER, LINK, RGB, mold, sheet, rod, ball, tools, shade, finish, packed, pack };
})();
