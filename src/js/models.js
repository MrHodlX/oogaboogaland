// Procedural geometry: the lab room (`labRoom`), cavemen (`caveman`), props, and
// the shared builders (`box`, `bevelBox`, `lathe`, `tube`, `ring`, `polyline`, `merge`, `makeVox`, `voxCoords`,
// `voxelGeometry`, `cached`).
//
// Every caveman wears a hide belt, a fur shoulder strap and a loincloth whose flaps hang over the thighs
// (`k.loinFlaps(v)`, colours from `k.loin`, which a torso hook may set; a character that replaces its torso
// in `gear` calls it itself, as 2140data does). Shaven faces get a mouth and bare heads ears. None of these
// draws from `k.rand`, so no character's existing draws move.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { hexToRgb, damp } = BL.math;
  const { createNode, addChild } = BL.scene;
  const geometry = () => ({ verts: [], faces: [], lines: [] });
  const characterGeometry = (geo) => {
    geo.characterPart = true;
    if (geo.glassShell) geo.glassShell.characterPart = true;
    return geo;
  };
  const pushVert = (geo, x, y, z) => {
    geo.verts.push(x, y, z);
    return geo.verts.length / 3 - 1;
  };
  const face = (geo, indices, color, { emissive = 0 } = {}) => {
    geo.faces.push({ i: indices, color, emissive });
  };
  const box = ({ w = 1, h = 1, d = 1, color, emissive = 0, offset = {} } = {}) => {
    const geo = geometry();
    const ox = offset.x || 0, oy = offset.y || 0, oz = offset.z || 0;
    const px = w / 2, py = h / 2, pz = d / 2;
    const b = geo.verts.length / 3;
    geo.verts.push(
      -px + ox, -py + oy, -pz + oz,
      px + ox, -py + oy, -pz + oz,
      px + ox, py + oy, -pz + oz,
      -px + ox, py + oy, -pz + oz,
      -px + ox, -py + oy, pz + oz,
      px + ox, -py + oy, pz + oz,
      px + ox, py + oy, pz + oz,
      -px + ox, py + oy, pz + oz);
    const c = [b, b + 1, b + 2, b + 3, b + 4, b + 5, b + 6, b + 7];
    const rgb = hexToRgb(color);
    const opts = { emissive };
    face(geo, [c[4], c[5], c[6], c[7]], rgb, opts);
    face(geo, [c[1], c[0], c[3], c[2]], rgb, opts);
    face(geo, [c[5], c[1], c[2], c[6]], rgb, opts);
    face(geo, [c[0], c[4], c[7], c[3]], rgb, opts);
    face(geo, [c[3], c[7], c[6], c[2]], rgb, opts);
    face(geo, [c[0], c[1], c[5], c[4]], rgb, opts);
    return geo;
  };
  // A box with every edge chamfered: the chunky, rounded-looking timber of the island's signs, bridges and boards.
  // Each corner splits into three vertices, one on each face it touches; the chamfers take a lighter tone so
  // edges catch the light like a painted plank. Winding is fixed per face against the outward direction.
  const bevelBox = ({ w = 1, h = 1, d = 1, color, emissive = 0, offset = {}, bevel = Math.min(w, h, d) * 0.2 } = {}) => {
    const geo = geometry();
    const half = [w / 2, h / 2, d / 2], off = [offset.x || 0, offset.y || 0, offset.z || 0];
    const rgb = hexToRgb(color), edge = rgb.map((v) => Math.min(255, Math.round(v * 1.1))), opts = { emissive };
    // vert(s, a): the corner with signs s = [sx, sy, sz], on the face of axis a.
    const index = new Map();
    const vert = (s, a) => {
      const key = s[0] * 9 + s[1] * 3 + s[2] + a * 27;
      let i = index.get(key);
      if (i === undefined) {
        const p = [0, 1, 2].map((k) => s[k] * (k === a ? half[k] : half[k] - bevel) + off[k]);
        index.set(key, i = pushVert(geo, p[0], p[1], p[2]));
      }
      return i;
    };
    const add = (ids, c, out) => {
      const v = geo.verts;
      let nx = 0, ny = 0, nz = 0;
      for (let k = 0; k < ids.length; k++) {
        const p = ids[k] * 3, q = ids[(k + 1) % ids.length] * 3;
        nx += (v[p + 1] - v[q + 1]) * (v[p + 2] + v[q + 2]);
        ny += (v[p + 2] - v[q + 2]) * (v[p] + v[q]);
        nz += (v[p] - v[q]) * (v[p + 1] + v[q + 1]);
      }
      face(geo, nx * out[0] + ny * out[1] + nz * out[2] < 0 ? ids.reverse() : ids, c, opts);
    };
    const S = [-1, 1];
    for (let a = 0; a < 3; a++) {
      const b = (a + 1) % 3, c = (a + 2) % 3;
      for (const sa of S) {
        const s = (u, t) => { const r = [0, 0, 0]; r[a] = sa; r[b] = u; r[c] = t; return r; };
        const out = [0, 0, 0];
        out[a] = sa;
        add([vert(s(-1, -1), a), vert(s(1, -1), a), vert(s(1, 1), a), vert(s(-1, 1), a)], rgb, out);
      }
      // The four chamfers running along axis a.
      for (const sb of S) for (const sc of S) {
        const s = (t) => { const r = [0, 0, 0]; r[a] = t; r[b] = sb; r[c] = sc; return r; };
        const out = [0, 0, 0];
        out[b] = sb; out[c] = sc;
        add([vert(s(-1), b), vert(s(1), b), vert(s(1), c), vert(s(-1), c)], edge, out);
      }
    }
    for (const sx of S) for (const sy of S) for (const sz of S) {
      const s = [sx, sy, sz];
      add([vert(s, 0), vert(s, 1), vert(s, 2)], edge, s);
    }
    return geo;
  };
  const panel = ({ w = 1, h = 1, tilesX = 4, tilesY = 4, color, altColor, emissive = 0 } = {}) => {
    const geo = geometry();
    const rgb = hexToRgb(color);
    const alt = altColor ? hexToRgb(altColor) : rgb;
    const grid = [];
    for (let ty = 0; ty <= tilesY; ty++) {
      const row = [];
      for (let tx = 0; tx <= tilesX; tx++) {
        row.push(pushVert(geo, (tx / tilesX - 0.5) * w, (ty / tilesY - 0.5) * h, 0));
      }
      grid.push(row);
    }
    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        face(geo, [grid[ty][tx], grid[ty][tx + 1], grid[ty + 1][tx + 1], grid[ty + 1][tx]], (tx + ty) % 2 ? alt : rgb, { emissive });
      }
    }
    return geo;
  };
  const lathe = ({ profile, segments = 8, color, emissive = 0 } = {}) => {
    const geo = geometry();
    const rgb = typeof color === "string" ? hexToRgb(color) : null;
    const rings = profile.map(([r, y]) => {
      const ring = [];
      for (let s = 0; s < segments; s++) {
        const a = s / segments * Math.PI * 2;
        ring.push(pushVert(geo, Math.cos(a) * r, y, Math.sin(a) * r));
      }
      return ring;
    });
    for (let p = 0; p < rings.length - 1; p++) {
      const t = p / (rings.length - 1);
      const c = rgb || hexToRgb(color(t));
      for (let s = 0; s < segments; s++) {
        const s2 = (s + 1) % segments;
        face(geo, [rings[p][s], rings[p + 1][s], rings[p + 1][s2], rings[p][s2]], c, { emissive });
      }
    }
    return geo;
  };
  // Subtract a polygonal vertical bore from a flat mesh at build time. Retained fragments keep their face tags.
  // The caller supplies a liner; this cuts the opening without adding a cap across it.
  const cutCylinder = (geo, x, z, radius, minY = -Infinity, segments = 16) => {
    const planes = [], kept = [], verts = geo.verts;
    if (Number.isFinite(minY)) planes.push([0, -1, 0, minY]);
    for (let k = 0; k < segments; k++) {
      const a = (k + 0.5) / segments * Math.PI * 2, nx = Math.cos(a), nz = Math.sin(a);
      planes.push([nx, 0, nz, -nx * x - nz * z - radius * Math.cos(Math.PI / segments)]);
    }
    for (const f of geo.faces) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, top = -Infinity;
      for (const i of f.i) {
        minX = Math.min(minX, verts[i * 3]); maxX = Math.max(maxX, verts[i * 3]);
        minZ = Math.min(minZ, verts[i * 3 + 2]); maxZ = Math.max(maxZ, verts[i * 3 + 2]); top = Math.max(top, verts[i * 3 + 1]);
      }
      if (maxX <= x - radius || minX >= x + radius || maxZ <= z - radius || minZ >= z + radius || top < minY) { kept.push(f); continue; }
      let inside = f.i.map(i => [verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]]);
      for (const p of planes) {
        const inner = [], outer = [];
        for (let k = 0; k < inside.length; k++) {
          const a = inside[k], b = inside[(k + 1) % inside.length];
          const da = p[0] * a[0] + p[1] * a[1] + p[2] * a[2] + p[3], db = p[0] * b[0] + p[1] * b[1] + p[2] * b[2] + p[3];
          if (da <= 0) inner.push(a);
          if (da >= 0) outer.push(a);
          if (da * db < 0) {
            const t = da / (da - db), v = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
            inner.push(v); outer.push(v);
          }
        }
        if (outer.length >= 3) kept.push({ ...f, i: outer.map(v => pushVert(geo, v[0], v[1], v[2])) });
        inside = inner;
        if (inside.length < 3) break;
      }
    }
    geo.faces = kept;
    return geo;
  };
  const tube = ({ path, radius, rings = 8, segments = 6, colorFn, emissive = 0 } = {}) => {
    const geo = geometry();
    const ringIdx = [];
    for (let p = 0; p <= rings; p++) {
      const t = p / rings;
      const center = path(t);
      const ahead = path(Math.min(1, t + 0.01));
      const behind = path(Math.max(0, t - 0.01));
      let tx = ahead.x - behind.x, ty = ahead.y - behind.y, tz = ahead.z - behind.z;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      let nx = ty, ny = -tx, nz = 0;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
      const r = radius(t);
      const ring = [];
      for (let s = 0; s < segments; s++) {
        const a = s / segments * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        ring.push(pushVert(geo, center.x + (nx * ca + bx * sa) * r, center.y + (ny * ca + by * sa) * r, center.z + (nz * ca + bz * sa) * r));
      }
      ringIdx.push(ring);
    }
    for (let p = 0; p < rings; p++) {
      const c = hexToRgb(colorFn(p / rings));
      for (let s = 0; s < segments; s++) {
        const s2 = (s + 1) % segments;
        face(geo, [ringIdx[p][s], ringIdx[p][s2], ringIdx[p + 1][s2], ringIdx[p + 1][s]], c, { emissive });
      }
    }
    return geo;
  };
  const ring = ({ r = 0.3, thickness = 0.05, y = 0, segments = 12, color, emissive = 0 } = {}) => lathe({
    profile: [[r - thickness, y - thickness], [r + thickness, y - thickness], [r + thickness, y + thickness], [r - thickness, y + thickness], [r - thickness, y - thickness]],
    segments,
    color,
    emissive
  });
  const polyline = ({ points, color, emissive = 0.8, closed = false } = {}) => {
    const geo = geometry();
    const rgb = hexToRgb(color);
    const idx = points.map((p) => pushVert(geo, p.x, p.y, p.z));
    const count = closed ? idx.length : idx.length - 1;
    for (let i = 0; i < count; i++) geo.lines.push({ i: [idx[i], idx[(i + 1) % idx.length]], color: rgb, emissive });
    return geo;
  };
  const mergeTarget = (geos) => {
    const out = geometry();
    // One grid survives a merge when every voxel part shares its unit; the renderer checks each face against it.
    const voxel = geos.find((geo) => geo.voxel)?.voxel;
    if (voxel && geos.every((geo) => !geo.voxel || geo.voxel[0] === voxel[0])) out.voxel = voxel;
    return out;
  };
  const appendParts = (out, geos, begin, end) => {
    for (let p = begin; p < end; p++) {
      const geo = geos[p], shift = out.verts.length / 3;
      // Index walk, not a spread: a large geometry would overflow the stack.
      const v = geo.verts;
      for (let i = 0; i < v.length; i++) out.verts.push(v[i]);
      // A packed part gives fresh face records, so merging it never fills its legacy face cache.
      const packed = BL.compactGeometry?.storageOf(geo);
      for (let n = 0, count = packed ? packed.count : geo.faces.length; n < count; n++) {
        const f = packed ? BL.compactGeometry.copyFace(geo, n) : geo.faces[n];
        out.faces.push({ ...f, i: f.i.map((i) => i + shift) });
      }
      for (const l of geo.lines) out.lines.push({ ...l, i: l.i.map((i) => i + shift) });
    }
    return out;
  };
  const merge = (...geos) => appendParts(mergeTarget(geos), geos, 0, geos.length);
  // Large assemblies can exhaust a frame just copying the parts. Preserve face and vertex order.
  const mergeSteps = function* (geos, slice) {
    const out = mergeTarget(geos);
    if (!slice) return appendParts(out, geos, 0, geos.length);
    for (let i = 0; i < geos.length; i += 16) {
      appendParts(out, geos, i, Math.min(i + 16, geos.length));
      yield* BL.buildTasks.pause(slice);
    }
    return out;
  };
  // Draw the liquid and rolled lip as solids, with the vessel wall in its own
  // translucent pass. Keep the wall vertices on the solid for grip bounds.
  const glassVessel = ({ liquidProfile, glassProfile, liquid, segments = 24 }) => {
    const fluid = lathe({ profile: liquidProfile, segments, color: liquid, emissive: 0.75 });
    const glass = lathe({ profile: glassProfile, segments, color: "#d5ece8" });
    const rim = geometry(), wall = geometry();
    rim.verts = wall.verts = glass.verts;
    let top = -Infinity;
    for (const point of glassProfile) top = Math.max(top, point[1]);
    for (let i = 0; i < glass.faces.length; i++) {
      const band = Math.floor(i / segments);
      const atLip = Math.min(glassProfile[band][1], glassProfile[band + 1][1]) >= top - 0.026;
      (atLip ? rim.faces : wall.faces).push(glass.faces[i]);
    }
    wall.glassOpacity = 0.14;
    wall.castShadow = false;
    wall.smooth = true;
    const vessel = merge(fluid, rim);
    vessel.glassShell = wall;
    return vessel;
  };
  const attachGlassShell = (node) => {
    if (node.geometry.glassShell) addChild(node, createNode({ geometry: node.geometry.glassShell }));
    return node;
  };
  // Key stays a string: cells are not all integral (half-steps) and the span exceeds a bit-packed key's range.
  const voxKey = (x, y, z) => x + "," + y + "," + z;
  const voxCoords = (k, out) => {
    const a = k.split(",");
    out[0] = +a[0];
    out[1] = +a[1];
    out[2] = +a[2];
    return out;
  };
  const voxMap = (key) => {
    const map = new Map();
    return {
      map,
      has: (x, y, z) => map.has(key(x, y, z)),
      get: (x, y, z) => map.get(key(x, y, z)),
      set: (x, y, z, c) => map.set(key(x, y, z), c),
      del: (x, y, z) => map.delete(key(x, y, z)),
      // Every cell as (x, y, z, colour), whatever the key.
      each(fn) {
        const at = [0, 0, 0];
        for (const [k, c] of map) { voxCoords(k, at); fn(at[0], at[1], at[2], c); }
      },
      fill(x0, x1, y0, y1, z0, z1, c) {
        for (let x = x0; x <= x1; x++) {
          for (let y = y0; y <= y1; y++) {
            for (let z = z0; z <= z1; z++) {
              const value = typeof c === "function" ? c(x, y, z) : c;
              if (value != null) map.set(key(x, y, z), value);
            }
          }
        }
      }
    };
  };
  const makeVox = () => voxMap(voxKey);
  // A fine map, for the refined body's many small cells (see FINE): makeVox's interface (`has`, `get`, `set`, `del`,
  // `each`, `fill`) and `clear`, `size` and `clone` on a dense box of cells, each its colour plus one (0 empty) in a
  // Uint16Array, grown by `PAD` cells a side whenever a cell lands outside it.
  const makeFineVox = (from, bounds) => {
    const PAD = 8;
    let x0 = 0, y0 = 0, z0 = 0, nx = 0, ny = 0, nz = 0, cells = new Uint16Array(0), count = 0;
    if (from) ({ x0, y0, z0, nx, ny, nz, count } = from.box()), cells = from.box().cells.slice();
    else if (bounds) {
      x0 = bounds[0]; y0 = bounds[2]; z0 = bounds[4];
      nx = bounds[1] - x0 + 1; ny = bounds[3] - y0 + 1; nz = bounds[5] - z0 + 1;
      cells = new Uint16Array(nx * ny * nz);
    }
    const inside = (x, y, z) => x >= x0 && y >= y0 && z >= z0 && x < x0 + nx && y < y0 + ny && z < z0 + nz;
    // Whether the box is as small as its cells allow: true once trimmed, until it grows (a deleted cell leaves it a little
    // large, which costs a pass nothing it would notice).
    let tight = false;
    const grow = (x, y, z) => {
      tight = false;
      const ax = nx ? Math.min(x0, x - PAD) : x - PAD, ay = ny ? Math.min(y0, y - PAD) : y - PAD, az = nz ? Math.min(z0, z - PAD) : z - PAD;
      const bx = nx ? Math.max(x0 + nx, x + PAD + 1) : x + PAD + 1, by = ny ? Math.max(y0 + ny, y + PAD + 1) : y + PAD + 1;
      const bz = nz ? Math.max(z0 + nz, z + PAD + 1) : z + PAD + 1;
      const mx = bx - ax, my = by - ay, mz = bz - az, next = new Uint16Array(mx * my * mz);
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const src = (i * ny + j) * nz, dst = ((i + x0 - ax) * my + j + y0 - ay) * mz + z0 - az;
        next.set(cells.subarray(src, src + nz), dst);
      }
      x0 = ax; y0 = ay; z0 = az; nx = mx; ny = my; nz = mz; cells = next;
    };
    const v = {
      has: (x, y, z) => inside(x, y, z) && cells[((x - x0) * ny + y - y0) * nz + z - z0] !== 0,
      get(x, y, z) {
        if (!inside(x, y, z)) return undefined;
        const c = cells[((x - x0) * ny + y - y0) * nz + z - z0];
        return c ? c - 1 : undefined;
      },
      set(x, y, z, c) {
        if (c === undefined || c === null) throw new Error("a fine cell needs a colour");
        if (!inside(x, y, z)) grow(x, y, z);
        const i = ((x - x0) * ny + y - y0) * nz + z - z0;
        if (!cells[i]) count++;
        cells[i] = c + 1;
      },
      del(x, y, z) {
        if (!inside(x, y, z)) return;
        const i = ((x - x0) * ny + y - y0) * nz + z - z0;
        if (cells[i]) { cells[i] = 0; count--; }
      },
      each(fn) {
        for (let x = 0, i = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++, i++) {
          if (cells[i]) fn(x + x0, y + y0, z + z0, cells[i] - 1);
        }
      },
      fill(xa, xb, ya, yb, za, zb, c) {
        if (typeof c !== "function") {
          // One colour: the box grown to both corners once, then written straight.
          if (c == null || xa > xb || ya > yb || za > zb) return;
          if (!inside(xa, ya, za)) grow(xa, ya, za);
          if (!inside(xb, yb, zb)) grow(xb, yb, zb);
          const value = c + 1;
          for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb; y++) {
            for (let i = ((x - x0) * ny + y - y0) * nz + za - z0, end = i + zb - za; i <= end; i++) {
              if (!cells[i]) count++;
              cells[i] = value;
            }
          }
          return;
        }
        for (let x = xa; x <= xb; x++) for (let y = ya; y <= yb; y++) for (let z = za; z <= zb; z++) {
          const value = c(x, y, z);
          if (value != null) v.set(x, y, z, value);
        }
      },
      clear() { cells.fill(0); count = 0; tight = false; },
      // Shrinks the box to the cells it holds, so a pass over it covers no empty space.
      trim() {
        if (tight) return v;
        tight = true;
        // Each side found by reading in from it to its first cell, so the cells within are never read.
        const slab = ny * nz;
        let ax = 0, bx = nx - 1, ay = 0, by = ny - 1, az = nz, bz = -1;
        first: for (; ax < nx; ax++) for (let i = ax * slab, end = i + slab; i < end; i++) if (cells[i]) break first;
        if (ax === nx) { x0 = y0 = z0 = nx = ny = nz = 0; cells = new Uint16Array(0); return v; }
        last: for (; bx > ax; bx--) for (let i = bx * slab, end = i + slab; i < end; i++) if (cells[i]) break last;
        low: for (; ay < ny; ay++) for (let x = ax; x <= bx; x++) for (let i = (x * ny + ay) * nz, end = i + nz; i < end; i++) if (cells[i]) break low;
        high: for (; by > ay; by--) for (let x = ax; x <= bx; x++) for (let i = (x * ny + by) * nz, end = i + nz; i < end; i++) if (cells[i]) break high;
        for (let x = ax; x <= bx; x++) for (let y = ay; y <= by; y++) {
          const row = (x * ny + y) * nz;
          for (let z = 0; z < az; z++) if (cells[row + z]) { az = z; break; }
          for (let z = nz - 1; z > bz; z--) if (cells[row + z]) { bz = z; break; }
        }
        if (ax === 0 && ay === 0 && az === 0 && bx === nx - 1 && by === ny - 1 && bz === nz - 1) return v;
        const mx = bx - ax + 1, my = by - ay + 1, mz = bz - az + 1, next = new Uint16Array(mx * my * mz);
        for (let i = 0; i < mx; i++) for (let j = 0; j < my; j++) {
          const src = ((i + ax) * ny + j + ay) * nz + az;
          next.set(cells.subarray(src, src + mz), (i * my + j) * mz);
        }
        x0 += ax; y0 += ay; z0 += az; nx = mx; ny = my; nz = mz; cells = next;
        return v;
      },
      get size() { return count; },
      clone: () => makeFineVox(v),
      // The box itself, for passes that read it directly (`rounded`).
      box: () => ({ x0, y0, z0, nx, ny, nz, cells, count })
    };
    return v;
  };
  // Exposed voxel faces emitted as run-merged quads.
  const CELL = [0, 0, 0];
  const SIX = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  // A cell's exposed faces onto the six directions' lists, in FACE_QUADS' order (+y, -y, +x, -x, +z, -z).
  const exposeCell = (F, has, x, y, z, c) => {
    if (!has(x, y + 1, z)) F[0].push({ a: y, b: z, r: x, c });
    if (!has(x, y - 1, z)) F[1].push({ a: y, b: z, r: x, c });
    if (!has(x + 1, y, z)) F[2].push({ a: x, b: y, r: z, c });
    if (!has(x - 1, y, z)) F[3].push({ a: x, b: y, r: z, c });
    if (!has(x, y, z + 1)) F[4].push({ a: z, b: y, r: x, c });
    if (!has(x, y, z - 1)) F[5].push({ a: z, b: y, r: x, c });
  };
  const FACE_QUADS = [
    (emit, f, r1) => emit([[f.r, f.a + 1, f.b], [f.r, f.a + 1, f.b + 1], [r1 + 1, f.a + 1, f.b + 1], [r1 + 1, f.a + 1, f.b]], f.c),
    (emit, f, r1) => emit([[f.r, f.a, f.b], [r1 + 1, f.a, f.b], [r1 + 1, f.a, f.b + 1], [f.r, f.a, f.b + 1]], f.c),
    (emit, f, r1) => emit([[f.a + 1, f.b, f.r], [f.a + 1, f.b + 1, f.r], [f.a + 1, f.b + 1, r1 + 1], [f.a + 1, f.b, r1 + 1]], f.c),
    (emit, f, r1) => emit([[f.a, f.b, f.r], [f.a, f.b, r1 + 1], [f.a, f.b + 1, r1 + 1], [f.a, f.b + 1, f.r]], f.c),
    (emit, f, r1) => emit([[f.r, f.b, f.a + 1], [r1 + 1, f.b, f.a + 1], [r1 + 1, f.b + 1, f.a + 1], [f.r, f.b + 1, f.a + 1]], f.c),
    (emit, f, r1) => emit([[f.r, f.b, f.a], [f.r, f.b + 1, f.a], [r1 + 1, f.b + 1, f.a], [r1 + 1, f.b, f.a]], f.c)
  ];
  const sortFaces = (list) => list.sort((p, q) => p.a - q.a || p.b - q.b || p.r - q.r);
  // The end of the run of faces from `i` that merge into one quad: same plane and row, consecutive along r, one colour.
  const runEnd = (list, i) => {
    let j = i + 1;
    while (j < list.length && list[j].a === list[i].a && list[j].b === list[i].b && list[j].r === list[j - 1].r + 1 && list[j].c === list[i].c) j++;
    return j;
  };
  const voxelFaces = (iterate, has, emit) => {
    const F = [[], [], [], [], [], []];
    iterate((x, y, z, c) => exposeCell(F, has, x, y, z, c));
    for (let d = 0; d < 6; d++) {
      const list = sortFaces(F[d]), quad = FACE_QUADS[d];
      for (let i = 0; i < list.length;) { const j = runEnd(list, i); quad(emit, list[i], list[j - 1].r); i = j; }
    }
  };
  // `voxelFaces` a slice at a time, for a builder readied behind a door while the visitor walks (factory-scene-models.js
  // `hall`): the same faces in the same order, its clock read every 512th cell or run.
  const voxelFacesSteps = function* (vox, emit, slice) {
    const cells = [], F = [[], [], [], [], [], []], due = () => !!slice && BL.buildTasks.due(slice, 511);
    vox.each((x, y, z, c) => { cells.push(x, y, z, c); });
    for (let i = 0; i < cells.length; i += 4) {
      if (due()) yield* BL.buildTasks.pause(slice);
      exposeCell(F, vox.has, cells[i], cells[i + 1], cells[i + 2], cells[i + 3]);
    }
    for (let d = 0; d < 6; d++) {
      if (slice) yield* BL.buildTasks.pause(slice);
      const list = sortFaces(F[d]), quad = FACE_QUADS[d];
      for (let i = 0; i < list.length;) {
        if (due()) yield* BL.buildTasks.pause(slice);
        const j = runEnd(list, i); quad(emit, list[i], list[j - 1].r); i = j;
      }
    }
  };
  // Exposed voxel faces merged into the largest same-coloured rectangles each plane allows, wound as `voxelFaces` winds
  // them. The refined Oogas bake this way: cells split eight ways would otherwise cost them several times the faces.
  // Each writes its quad's four corners, x y z in turn, into `o`.
  const corners = (o, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) => {
    o[0] = ax; o[1] = ay; o[2] = az; o[3] = bx; o[4] = by; o[5] = bz; o[6] = cx; o[7] = cy; o[8] = cz; o[9] = dx; o[10] = dy; o[11] = dz;
  };
  const RECT_QUADS = [
    (o, a, r0, r1, b0, b1) => corners(o, r0, a + 1, b0, r0, a + 1, b1 + 1, r1 + 1, a + 1, b1 + 1, r1 + 1, a + 1, b0),
    (o, a, r0, r1, b0, b1) => corners(o, r0, a, b0, r1 + 1, a, b0, r1 + 1, a, b1 + 1, r0, a, b1 + 1),
    (o, a, r0, r1, b0, b1) => corners(o, a + 1, b0, r0, a + 1, b1 + 1, r0, a + 1, b1 + 1, r1 + 1, a + 1, b0, r1 + 1),
    (o, a, r0, r1, b0, b1) => corners(o, a, b0, r0, a, b0, r1 + 1, a, b1 + 1, r1 + 1, a, b1 + 1, r0),
    (o, a, r0, r1, b0, b1) => corners(o, r0, b0, a + 1, r1 + 1, b0, a + 1, r1 + 1, b1 + 1, a + 1, r0, b1 + 1, a + 1),
    (o, a, r0, r1, b0, b1) => corners(o, r0, b0, a, r0, b1 + 1, a, r1 + 1, b1 + 1, a, r1 + 1, b0, a)
  ];
  const QUAD = new Float64Array(12);
  // A fine map's exposed faces, merged into same-coloured rectangles, on its dense box. One pass finds every exposed face
  // in each of the six directions (RECT_QUADS' order) and lays it on that direction's mask, kept the box's size and left
  // empty again by the merging; then each direction's faces, in the box's order, grow greedily within their slice, first
  // along its inner axis R and then down its outer axis B (`RECT_AXES`: the slice's axis A, then B and R, with the box's
  // x outermost and z innermost, so the faces come in each slice's order). RECT_SWAP says when RECT_QUADS take B as their
  // rows rather than R.
  const RECT_AXES = [[1, 0, 2], [1, 0, 2], [0, 1, 2], [0, 1, 2], [2, 0, 1], [2, 0, 1]], RECT_SWAP = [true, true, false, false, true, true];
  const rectMasks = [new Uint16Array(0), new Uint16Array(0), new Uint16Array(0), new Uint16Array(0), new Uint16Array(0), new Uint16Array(0)];
  const rectLists = [[], [], [], [], [], []];
  const gridRects = (v, emit) => {
    const { x0, y0, z0, nx, ny, nz, cells } = v.box(), total = cells.length, base = [x0, y0, z0], size = [nx, ny, nz], step = [ny * nz, nz, 1];
    if (rectMasks[0].length < total) for (let d = 0; d < 6; d++) rectMasks[d] = new Uint16Array(total);
    const [m0, m1, m2, m3, m4, m5] = rectMasks, [l0, l1, l2, l3, l4, l5] = rectLists;
    for (let d = 0; d < 6; d++) rectLists[d].length = 0;
    const sx = step[0], sy = step[1];
    for (let x = 0, i = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++, i++) {
      const c = cells[i];
      if (!c) continue;
      if (y + 1 >= ny || !cells[i + sy]) { m0[i] = c; l0.push(i); }
      if (y === 0 || !cells[i - sy]) { m1[i] = c; l1.push(i); }
      if (x + 1 >= nx || !cells[i + sx]) { m2[i] = c; l2.push(i); }
      if (x === 0 || !cells[i - sx]) { m3[i] = c; l3.push(i); }
      if (z + 1 >= nz || !cells[i + 1]) { m4[i] = c; l4.push(i); }
      if (z === 0 || !cells[i - 1]) { m5[i] = c; l5.push(i); }
    }
    const at = [0, 0, 0];
    for (let d = 0; d < 6; d++) {
      const [A, B, R] = RECT_AXES[d], mask = rectMasks[d], list = rectLists[d], sB = step[B], sR = step[R], nB = size[B], nR = size[R];
      for (let n = 0; n < list.length; n++) {
        const start = list[n], c = mask[start];
        if (!c) continue;
        at[0] = Math.floor(start / sx); at[1] = Math.floor(start / sy) % ny; at[2] = start % nz;
        const b0 = at[B], r0 = at[R];
        let r1 = r0, b1 = b0;
        while (r1 + 1 < nR && mask[start + (r1 + 1 - r0) * sR] === c) r1++;
        for (let row = true; row && b1 + 1 < nB; ) {
          const line = start + (b1 + 1 - b0) * sB;
          for (let r = 0; r <= r1 - r0 && row; r++) row = mask[line + r * sR] === c;
          if (row) b1++;
        }
        for (let b = 0; b <= b1 - b0; b++) for (let r = 0; r <= r1 - r0; r++) mask[start + b * sB + r * sR] = 0;
        const a = at[A] + base[A], bl = b0 + base[B], bh = b1 + base[B], rl = r0 + base[R], rh = r1 + base[R];
        if (RECT_SWAP[d]) RECT_QUADS[d](QUAD, a, bl, bh, rl, rh);
        else RECT_QUADS[d](QUAD, a, rl, rh, bl, bh);
        emit(QUAD, c - 1);
      }
    }
  };
  // Keep the public string keys (including half cells) used by character hooks. For a compact
  // integer model, one dense occupancy byte replaces six string lookups per cell while meshing.
  const meshCells = (vox, emit) => {
    const size = vox.map?.size;
    if (!(size >= 128 && size <= 65536)) return voxelFaces(fn => vox.each(fn), vox.has, emit);
    const cells = new Int32Array(size * 3), colors = new Array(size);
    let n = 0, lx = Infinity, ly = Infinity, lz = Infinity, hx = -Infinity, hy = -Infinity, hz = -Infinity;
    vox.each((x, y, z, c) => {
      if (n < 0) return;
      if (x !== (x | 0) || y !== (y | 0) || z !== (z | 0)) { n = -1; return; }
      cells[n * 3] = x; cells[n * 3 + 1] = y; cells[n * 3 + 2] = z; colors[n++] = c;
      lx = Math.min(lx, x); ly = Math.min(ly, y); lz = Math.min(lz, z);
      hx = Math.max(hx, x); hy = Math.max(hy, y); hz = Math.max(hz, z);
    });
    // A border of empty cells keeps neighbour indices in range. Sparse or fractional
    // geometry uses its original lookup with exactly the same iteration order.
    const sy = hz - lz + 3, sx = sy * (hy - ly + 3), volume = sx * (hx - lx + 3);
    if (n !== size || volume > 16 * size) return voxelFaces(fn => vox.each(fn), vox.has, emit);
    const occupied = new Uint8Array(volume);
    const at = (x, y, z) => (x - lx + 1) * sx + (y - ly + 1) * sy + z - lz + 1;
    for (let i = 0; i < cells.length; i += 3) occupied[at(cells[i], cells[i + 1], cells[i + 2])] = 1;
    voxelFaces(fn => {
      for (let i = 0; i < n; i++) fn(cells[i * 3], cells[i * 3 + 1], cells[i * 3 + 2], colors[i]);
    }, (x, y, z) => occupied[at(x, y, z)], emit);
  };
  const voxelGeometry = (vox, { unit, palette, origin = { x: 0, y: 0, z: 0 }, emissive = {}, rects = false }) => {
    const geo = geometry();
    geo.voxel = new Float32Array([unit, origin.x, origin.y, origin.z]);
    const rgb = palette.map((c) => typeof c === "string" ? hexToRgb(c) : c);
    const emit = (pts, c) => {
      face(geo, pts.map(([x, y, z]) => pushVert(geo, origin.x + x * unit, origin.y + y * unit, origin.z + z * unit)), rgb[c], { emissive: emissive[c] || 0 });
    };
    // A rectangle's four corners come flat (`QUAD`).
    const quad = (o, c) => {
      const n = geo.verts.length / 3;
      for (let q = 0; q < 12; q += 3) geo.verts.push(origin.x + o[q] * unit, origin.y + o[q + 1] * unit, origin.z + o[q + 2] * unit);
      face(geo, [n, n + 1, n + 2, n + 3], rgb[c], { emissive: emissive[c] || 0 });
    };
    if (rects) gridRects(vox, quad);
    else meshCells(vox, emit);
    return geo;
  };
  // voxelGeometry's run-merged faces a slice at a time (`voxelFacesSteps`), the same geometry.
  const voxelGeometrySteps = function* (vox, { unit, palette, origin = { x: 0, y: 0, z: 0 }, emissive = {} }, slice = null) {
    const geo = geometry();
    geo.voxel = new Float32Array([unit, origin.x, origin.y, origin.z]);
    const rgb = palette.map((c) => typeof c === "string" ? hexToRgb(c) : c);
    const emit = (pts, c) => {
      face(geo, pts.map(([x, y, z]) => pushVert(geo, origin.x + x * unit, origin.y + y * unit, origin.z + z * unit)), rgb[c], { emissive: emissive[c] || 0 });
    };
    yield* voxelFacesSteps(vox, emit, slice);
    return geo;
  };
  const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)));
  const shade = (hex, k) => hexToRgb(hex).map((v) => clamp255(v * k));
  const mixRgb = (a, b, t) => a.map((v, i) => clamp255(v + (b[i] - v) * t));
  // Builder caches remember which scenes used them. Leaving a scene drops the ones that only it used (`release`), so a
  // visit's meshes are rebuilt on the next visit instead of staying resident for the page; renderer.releaseUnused
  // frees their GPU side. A hand-rolled cache joins with `track(drop)` and calls `use()` on every read.
  const scopedCaches = new Set();
  let cacheScope = null;
  const track = (drop, peek = null) => {
    const entry = { scenes: new Set(), last: undefined, drop, peek, use: () => {
      if (entry.last === cacheScope) return;
      entry.last = cacheScope;
      if (cacheScope !== null) entry.scenes.add(cacheScope);
      scopedCaches.add(entry);
    }, clear: () => {
      entry.drop();
      entry.scenes.clear();
      entry.last = undefined;
      scopedCaches.delete(entry);
    } };
    return entry;
  };
  const setScope = (id) => { cacheScope = id; };
  const scope = () => cacheScope;
  // Scope one synchronous build batch. Async builders call this again after each await, without borrowing the
  // active scene's scope while their code, images or next frame are pending.
  const withScope = (id, build, arg) => {
    const previous = cacheScope;
    cacheScope = id;
    try { return build(arg); }
    finally { cacheScope = previous; }
  };
  // Each keyed payload has its own owners, as variants do. Iteration counts as a read too; clearing a key removes
  // its tracking entry, so the registry does not grow with one-off sign labels, room themes or colours.
  class ScopedMap extends Map {
    #owners = new Map();
    constructor(values) {
      super();
      if (values) for (const [key, value] of values) this.set(key, value);
    }
    get(key) { this.#owners.get(key)?.use(); return super.get(key); }
    has(key) { this.#owners.get(key)?.use(); return super.has(key); }
    set(key, value) {
      let owner = this.#owners.get(key);
      if (!owner) {
        owner = track(() => { Map.prototype.delete.call(this, key); this.#owners.delete(key); }, () => Map.prototype.get.call(this, key));
        this.#owners.set(key, owner);
      }
      owner.use();
      return super.set(key, value);
    }
    delete(key) {
      const owner = this.#owners.get(key);
      if (!owner) return false;
      owner.clear();
      return true;
    }
    clear() { for (const owner of this.#owners.values()) owner.clear(); }
    *entries() { for (const entry of super.entries()) { this.#owners.get(entry[0]).use(); yield entry; } }
    *values() { for (const key of super.keys()) { this.#owners.get(key).use(); yield super.get(key); } }
    [Symbol.iterator]() { return this.entries(); }
    forEach(fn, receiver) { super.forEach((value, key) => { this.#owners.get(key).use(); fn.call(receiver, value, key, this); }); }
  }
  const scopedMap = (values) => new ScopedMap(values);
  // A canvas `w` by `h` painted by `paint` when it is first drawn, let go once its texture is up (gl-renderer.js
  // `drawImageSurface`) and painted again for another; Canvas 2D, which draws from it every frame, keeps it.
  const painted = (w, h, paint) => {
    let canvas = null;
    return {
      fallback: () => {
        if (!canvas) { canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h; paint(canvas.getContext("2d"), w, h); }
        return canvas;
      },
      dropPicture: () => { if (canvas) canvas.width = canvas.height = 0; canvas = null; }
    };
  };
  // A past hub read must not pin meshes absent from the newly built hub. Inspect payload containers, never their
  // vertex/face arrays or lazy accessors; the scratch releases every reference even when a payload is cyclic.
  const cacheProbe = [], cacheSeen = new Set();
  const liveCache = (value, live, arrays) => {
    let meshes = false;
    cacheProbe.push(value);
    try {
      while (cacheProbe.length) {
        const part = cacheProbe.pop();
        if (!part || typeof part !== "object" || cacheSeen.has(part)) continue;
        cacheSeen.add(part);
        const verts = Object.getOwnPropertyDescriptor(part, "verts"), faces = Object.getOwnPropertyDescriptor(part, "faces");
        if ((Array.isArray(verts?.value) || ArrayBuffer.isView(verts?.value)) && Array.isArray(faces?.value)) {
          meshes = true;
          if (live.has(part) || arrays.has(verts.value) || arrays.has(faces.value)) return 1;
        } else if (part instanceof Map) {
          for (const child of Map.prototype.values.call(part)) cacheProbe.push(child);
        } else if (Array.isArray(part)) {
          for (let i = 0; i < part.length; i++) if (part[i] && typeof part[i] === "object") cacheProbe.push(part[i]);
        } else if (!ArrayBuffer.isView(part)) {
          for (const key of Object.keys(part)) {
            const child = Object.getOwnPropertyDescriptor(part, key).value;
            if (child && typeof child === "object") cacheProbe.push(child);
          }
        }
      }
      return meshes ? 2 : 0;
    } finally { cacheProbe.length = 0; cacheSeen.clear(); }
  };
  const release = (id, keep, live = null) => {
    const returned = live && cacheScope === "hub", arrays = returned ? new Set() : null;
    // Projective windows wrap a mesh without copying its arrays. Their source is live too, even when only the wrapper
    // is a node's geometry; retain that cache rather than rebuilding a second copy beside the live window.
    if (returned) for (const mesh of live) {
      if (!mesh || typeof mesh !== "object") continue;
      const verts = Object.getOwnPropertyDescriptor(mesh, "verts"), faces = Object.getOwnPropertyDescriptor(mesh, "faces");
      if (verts?.value) arrays.add(verts.value);
      if (faces?.value) arrays.add(faces.value);
    }
    for (const entry of scopedCaches) {
      if (!entry.scenes.has(id) && !(returned && entry.scenes.has("hub"))) continue;
      if (keep.some(k => entry.scenes.has(k))) {
        // An explicitly kept scene's off-graph variants stay warm too; only hub-only caches use live-mesh pruning.
        if (!returned || keep.some(k => k !== "hub" && entry.scenes.has(k)) || !entry.peek || liveCache(entry.peek(), live, arrays) !== 2) continue;
      }
      entry.clear();
    }
  };
  const assertReleased = (id) => {
    for (const entry of scopedCaches) if (entry.scenes.size === 1 && entry.scenes.has(id)) throw new Error(`${id}: scene-only model cache survived release`);
  };
  const cached = (build) => {
    let value = null;
    const entry = track(() => { value = null; }, () => value);
    const read = () => { entry.use(); return value || (value = build()); };
    // Owners with a shorter lifetime than their scene scope can release the same tracked entry explicitly.
    read.clear = entry.clear;
    return read;
  };
  // A pure cached builder can publish only its completed value, while yielding inside its construction loops.
  // Ordinary calls retain the synchronous API; a scene's build phase drains steps with its own scope and signal.
  const cachedSteps = (build) => {
    let value = null;
    const entry = track(() => { value = null; }, () => value);
    const steps = function* (slice = null) {
      entry.use();
      if (value) return value;
      const built = yield* build(slice);
      value = built;
      return value;
    };
    const read = () => {
      entry.use();
      if (value) return value;
      const iterator = steps();
      let next;
      do { next = iterator.next(); } while (!next.done);
      return next.value;
    };
    read.steps = steps;
    read.clear = entry.clear;
    return read;
  };
  // A finished mesh its builder keeps, packed (compact-geometry.js): what keeps it and every copy spread from it then
  // share one set of lists. Points stay exact, for what is walked on, fitted or measured; a piece that is only drawn
  // takes 32, the graphics card's own precision, as keep-pack.js gives it. A caller that wants a loose copy to move
  // takes `merge(geo)`.
  const packed = (geo, precision = 64) => (BL.compactGeometry?.enabled ? BL.compactGeometry.pack(geo, { immutable: true, renderOnly: true, precision }) : geo);
  const variants = (build) => {
    const cache = [], entries = [];
    return (i = 0) => {
      // One hub cabinet must not make every cabinet built by the Arcade a hub resident.
      const entry = entries[i] || (entries[i] = track(() => { cache[i] = null; }, () => cache[i]));
      entry.use();
      return cache[i] || (cache[i] = build(i));
    };
  };
  const noShadow = (geo) => {
    geo.castShadow = false;
    return geo;
  };
  const BANANA_AMMO_SCALE = 0.34;
  // A rifle magazine banana's resting scale, in caveman heights: as built, and as the crew sets it once its reload pop
  // has settled.
  const GUN_BANANA_SCALE = { x: 0.135, y: 0.175, z: 0.11 };
  // Full-shouldered profile hides the dead space between curved bananas without the old pointed silhouette.
  const BANANA_PILE_PROFILE = [[1, 0], [0.98, 0.11], [0.9, 0.31], [0.72, 0.53], [0.5, 0.7], [0.28, 0.82], [0.1, 0.87], [0, 0.88]];
  const bananaPileRadiusScale = (angle, radius) => {
    // fade keeps the foot of the mound circular, blending the lumpy silhouette in above it.
    const fade = Math.min(1, Math.max(0, (1 - radius) / 0.18));
    return 1 + fade * (-0.025
      + Math.sin(angle * 3 + radius * 5.7 + 0.4) * 0.012
      + Math.sin(angle * 5 - radius * 8.3 + 1.7) * 0.008
      + Math.sin(angle * 9 + radius * 13.1) * 0.004);
  };
  const bananaPileHeightOffset = (angle, radius) => {
    const fade = radius * (1 - radius) * 4;
    return fade * (Math.sin(angle * 2 + radius * 4.1) * 0.018
      + Math.sin(angle * 6 - radius * 7.3 + 0.8) * 0.009
      + Math.sin(angle * 11 + radius * 15.7) * 0.004);
  };
  const bananaGeometry = cached(() => tube({
    rings: 8,
    segments: 5,
    path: (t) => {
      const a = (t - 0.5) * 2;
      return { x: Math.sin(a) * 0.55, y: (1 - Math.cos(a)) * 0.55 + 0.1, z: 0 };
    },
    radius: (t) => 0.085 * Math.pow(Math.sin(Math.PI * t), 0.55) + 0.012,
    colorFn: (t) => t < 0.08 || t > 0.92 ? "#5a3a1a" : t < 0.2 || t > 0.8 ? "#c9b23a" : "#f5c542"
  }));
  const banana = () => createNode({ geometry: bananaGeometry() });
  const magazineBananaGeometry = cached(() => {
    // On a return visit the carried banana can outlive the magazine. Give the
    // cropped mesh its own faces without materialising the original's face cache.
    const banana = bananaGeometry(), C = BL.compactGeometry;
    const source = C?.storageOf(banana) ? C.unpack(banana) : banana;
    // Crop the hidden ends of each oversized indicator so a lower row cannot
    // stick past the magazine's narrower curve above it.
    return characterGeometry({ ...source, verts: source.verts.map((v, i) => i % 3 === 0 ? Math.max(-0.3, Math.min(0.3, v)) : i % 3 === 1 ? Math.min(0.25, v) : v) });
  });
  // Deliberate near-duplicate of bananaGeometry: full depth and dimensions of a carried banana.
  // Its origin is recentred so pile tiles sit evenly across the mound surface.
  const bananaTileNearGeometry = cached(() => tube({
    rings: 8,
    segments: 5,
    path: (t) => {
      const a = (t - 0.5) * 2;
      return { x: Math.sin(a) * 0.55, y: (1 - Math.cos(a)) * 0.55 - 0.075, z: 0 };
    },
    radius: (t) => 0.085 * Math.pow(Math.sin(Math.PI * t), 0.55) + 0.012,
    colorFn: (t) => t < 0.08 || t > 0.92 ? "#5a3a1a" : t < 0.2 || t > 0.8 ? "#c9b23a" : "#f5c542"
  }));
  const bananaTileDistantGeometry = cached(() => {
    const source = bananaTileNearGeometry(), geo = geometry(), rings = [0, 1, 2, 4, 6, 7, 8];
    // Merge only the middle yellow spans; the tips and cross section stay exact.
    for (const ring of rings) for (let segment = 0; segment < 5; segment++) {
      const i = (ring * 5 + segment) * 3;
      geo.verts.push(source.verts[i], source.verts[i + 1], source.verts[i + 2]);
    }
    for (let p = 0; p < rings.length - 1; p++) for (let s = 0; s < 5; s++) {
      const next = (s + 1) % 5, original = source.faces[rings[p] * 5 + s];
      face(geo, [p * 5 + s, p * 5 + next, (p + 1) * 5 + next, (p + 1) * 5 + s], original.color, original);
    }
    return geo;
  });
  const bananaTileGeometry = (distant = false) => distant ? bananaTileDistantGeometry() : bananaTileNearGeometry();
  const bananaPileCoreGeometry = (worldRadius = 0.45, worldHeight = 0.48, faceSize = 0.16) => {
    const geo = geometry();
    const segments = Math.max(24, Math.min(384, Math.ceil(Math.PI * 2 * worldRadius / faceSize)));
    const profile = [];
    for (let i = 0; i < BANANA_PILE_PROFILE.length - 1; i++) {
      const outer = BANANA_PILE_PROFILE[i], inner = BANANA_PILE_PROFILE[i + 1];
      const length = Math.hypot((outer[0] - inner[0]) * worldRadius, (outer[1] - inner[1]) * worldHeight);
      const steps = Math.max(1, Math.ceil(length / faceSize));
      for (let step = 0; step < steps; step++) {
        const t = step / steps;
        profile.push([outer[0] + (inner[0] - outer[0]) * t, outer[1] + (inner[1] - outer[1]) * t]);
      }
    }
    // Golden panels so any backing visible between shell bananas still reads as part of the pile.
    const colors = ["#c9a21d", "#ddb72b", "#b98f14", "#e5c13a", "#d1aa22"].map(hexToRgb);
    const rings = profile.map(([radius, y], ringIndex) => {
      const ring = [];
      for (let segment = 0; segment < segments; segment++) {
        const angle = segment / segments * Math.PI * 2;
        const warpedRadius = radius * bananaPileRadiusScale(angle, radius);
        const warpedY = y + bananaPileHeightOffset(angle, radius);
        ring.push(pushVert(geo, Math.cos(angle) * warpedRadius, warpedY, Math.sin(angle) * warpedRadius));
      }
      return ring;
    });
    for (let ring = 0; ring < rings.length - 1; ring++) {
      for (let segment = 0; segment < segments; segment++) {
        const next = (segment + 1) % segments;
        const shadeIndex = Math.floor(Math.abs(Math.sin((segment + 1) * 12.9898 + (ring + 1) * 78.233)) * colors.length) % colors.length;
        face(geo, [rings[ring][segment], rings[ring + 1][segment], rings[ring + 1][next], rings[ring][next]], colors[shadeIndex]);
      }
    }
    const top = pushVert(geo, 0, BANANA_PILE_PROFILE[BANANA_PILE_PROFILE.length - 1][1], 0);
    const last = rings[rings.length - 1];
    for (let segment = 0; segment < segments; segment++) {
      const next = (segment + 1) % segments;
      face(geo, [last[segment], top, last[next]], colors[(segment + 3) % colors.length]);
    }
    geo.pileSegments = segments;
    geo.pileRings = rings.length;
    geo.pileFaceSize = faceSize;
    return geo;
  };
  const particleCache = scopedMap();
  const particleGeometry = (color, size = 0.07, emissive = 1) => {
    const key = `${color}/${size}/${emissive}`;
    let geo = particleCache.get(key);
    if (!geo) {
      geo = box({ w: size, h: size, d: size, color, emissive });
      geo.castShadow = false;
      particleCache.set(key, geo);
    }
    return geo;
  };
  const clubVoxels = (rand) => {
    const v = makeVox();
    const woodJ = () => rand() < 0.2 ? 1 : 0;
    v.fill(0, 1, 0, 4, 0, 1, woodJ);
    v.fill(-1, 2, 5, 7, -1, 2, woodJ);
    v.fill(-1, 2, 8, 10, -1, 2, woodJ);
    for (const [cx, cz] of [[-1, -1], [-1, 2], [2, -1], [2, 2]]) v.del(cx, 10, cz);
    return v;
  };
  const CLUB_PALETTE = [hexToRgb("#5c4425"), hexToRgb("#3f2e18")];
  // Kept for a character file that still paints its own gold variant from it; nothing in the game draws gold now.
  const GOLD_CLUB_PALETTE = [hexToRgb("#e0b53a"), hexToRgb("#c99a2e")];
  const GUN_PALETTE = { body: "#393e44", stock: "#82502c", barrel: "#25282c", emissive: 0 };
  const appendMagazineShell = (pieces, h, pal) => {
    // Thin curved shell, with broad side cheeks framing a narrow window. The
    // large banana marks overlap inside it; the casing hides their cropped tips.
    for (let i = 0; i < 6; i++) {
      const y = (-0.09 - i * 0.035) * h, z = (0.045 + i * i * 0.0018) * h;
      for (const end of [-1, 1]) {
        pieces.push(box({ w: 0.065 * h, h: 0.038 * h, d: 0.02 * h, color: pal.body, offset: { y, z: z + end * 0.055 * h } }));
        for (const side of [-1, 1]) pieces.push(box({ w: 0.007 * h, h: 0.038 * h, d: 0.04 * h, color: pal.body, offset: { x: side * 0.029 * h, y, z: z + end * 0.045 * h } }));
      }
      if (!i || i === 5) pieces.push(box({ w: 0.065 * h, h: 0.021 * h, d: 0.13 * h, color: pal.body, offset: { y: y + (i ? -0.0195 : 0.0195) * h, z } }));
    }
  };
  const spareMagazineShell = cached(() => {
    const pieces = [];
    appendMagazineShell(pieces, 1, GUN_PALETTE);
    const geo = merge(...pieces);
    for (let i = 0; i < geo.verts.length; i += 3) { geo.verts[i + 1] += 0.1825; geo.verts[i + 2] -= 0.0675; }
    return characterGeometry(geo);
  });
  const spareMagazine = () => {
    const node = createNode({ geometry: spareMagazineShell() }), bananas = [];
    for (let i = 0; i < 10; i++) {
      const curve = i * 5 / 9;
      const round = createNode({ geometry: magazineBananaGeometry(), position: { x: 0, y: 0.0762 - i * 0.02044, z: -0.0225 + curve * curve * 0.0018 },
        rotation: { x: 0, y: Math.PI / 2, z: 0 }, scale: { x: 0.135, y: 0.175, z: 0.11 } });
      bananas.push(round); addChild(node, round);
    }
    let shown = 30;
    const setAmmo = (ammo) => {
      if (ammo === shown) return;
      shown = ammo;
      const filled = Math.round(ammo / 3);
      for (let i = 0; i < bananas.length; i++) bananas[i].visible = i < filled;
    };
    return { node, bananas, setAmmo };
  };
  const gunGeometry = (h, pal) => {
    const stock = bevelBox({ bevel: 0.009 * h, w: 0.085 * h, h: 0.13 * h, d: 0.28 * h, color: pal.stock, offset: { z: -0.37 * h } });
    for (let i = 0; i < stock.verts.length; i += 3) {
      const front = (stock.verts[i + 2] / h + 0.51) / 0.28;
      stock.verts[i] *= 1 - front * 0.12;
      stock.verts[i + 1] = stock.verts[i + 1] * (1 - front * 0.35) + (-0.04 + front * 0.025) * h;
    }
    // Keep the handguard just inside the receiver where they overlap, then
    // slope only its underside upward toward the barrel.
    const handguard = bevelBox({ bevel: 0.008 * h, w: 0.09 * h, h: 0.122 * h, d: 0.22 * h, color: pal.stock, offset: { z: 0.24 * h } });
    for (let i = 0; i < handguard.verts.length; i += 3) {
      if (handguard.verts[i + 1] < 0) handguard.verts[i + 1] += (handguard.verts[i + 2] / h - 0.13) / 0.22 * 0.02 * h;
    }
    // The upper gas tube meets the front of the wood and slopes into the barrel.
    const gasBlock = box({ w: 0.029 * h, h: 0.029 * h, d: Math.hypot(0.06, 0.05) * h, color: pal.barrel, emissive: pal.emissive });
    const angle = Math.atan2(0.05, 0.06), cos = Math.cos(angle), sin = Math.sin(angle);
    for (let i = 0; i < gasBlock.verts.length; i += 3) {
      const y = gasBlock.verts[i + 1], z = gasBlock.verts[i + 2];
      gasBlock.verts[i + 1] = y * cos - z * sin + 0.01 * h;
      gasBlock.verts[i + 2] = y * sin + z * cos + 0.46 * h;
    }
    // A compact rear blade with an open, half-round notch. Its top and the
    // front post define the first-person sight line.
    const rearSight = [box({ w: 0.042 * h, h: 0.004 * h, d: 0.014 * h, color: pal.barrel, offset: { y: 0.067 * h, z: -0.18 * h } })];
    for (let i = 0; i < 8; i++) {
      const low = 0.069 + i * 0.011 / 8, high = low + 0.011 / 8;
      const mid = (low + high) * 0.5;
      const inner = Math.sqrt(Math.max(0, 0.011 ** 2 - (mid - 0.08) ** 2));
      const width = 0.021 - inner;
      for (const side of [-1, 1]) rearSight.push(box({ w: width * h, h: (high - low) * h, d: 0.014 * h,
        color: pal.barrel, offset: { x: side * (0.021 + inner) * 0.5 * h, y: mid * h, z: -0.18 * h } }));
    }
    const pieces = [
      // Long receiver, tapered wooden stock, barrel and raised gas tube.
      bevelBox({ bevel: 0.012 * h, w: 0.11 * h, h: 0.13 * h, d: 0.4 * h, color: pal.body, emissive: pal.emissive, offset: { z: -0.035 * h } }),
      stock,
      box({ w: 0.09 * h, h: 0.14 * h, d: 0.02 * h, color: pal.barrel, offset: { z: -0.516 * h, y: -0.04 * h } }),
      handguard,
      box({ w: 0.035 * h, h: 0.035 * h, d: 0.38 * h, color: pal.barrel, emissive: pal.emissive, offset: { z: 0.47 * h, y: -0.01 * h } }),
      box({ w: 0.026 * h, h: 0.026 * h, d: 0.095 * h, color: pal.barrel, emissive: pal.emissive, offset: { z: 0.3925 * h, y: 0.035 * h } }),
      gasBlock,
      box({ w: 0.03 * h, h: 0.085 * h, d: 0.03 * h, color: pal.barrel, offset: { z: 0.59 * h, y: 0.0075 * h } }),
      ...rearSight,
      box({ w: 0.01 * h, h: 0.04 * h, d: 0.016 * h, color: pal.barrel, offset: { y: 0.07 * h, z: 0.59 * h } }),
      box({ w: 0.065 * h, h: 0.18 * h, d: 0.066 * h, color: pal.stock, offset: { y: -0.14 * h, z: -0.184 * h } }),
      // A hollow guard ends behind the magazine, leaving a visible gap.
      box({ w: 0.045 * h, h: 0.012 * h, d: 0.106 * h, color: pal.body, offset: { y: -0.13 * h, z: -0.098 * h } }),
      box({ w: 0.045 * h, h: 0.077 * h, d: 0.012 * h, color: pal.body, offset: { y: -0.0975 * h, z: -0.045 * h } }),
      box({ w: 0.045 * h, h: 0.077 * h, d: 0.012 * h, color: pal.body, offset: { y: -0.0975 * h, z: -0.151 * h } }),
      box({ w: 0.014 * h, h: 0.045 * h, d: 0.012 * h, color: pal.barrel, offset: { y: -0.083 * h, z: -0.112 * h } })
    ];
    // Shallow side panels catch the light when the prop is carried against the body.
    for (const side of [-1, 1]) {
      pieces.push(box({ w: 0.005 * h, h: 0.012 * h, d: 0.328 * h, color: "#626870",
        offset: { x: side * 0.056 * h, y: 0.041 * h, z: -0.032 * h } }));
      for (const z of [-0.171, 0.092]) pieces.push(box({ w: 0.006 * h, h: 0.016 * h, d: 0.016 * h, color: "#888b88",
        offset: { x: side * 0.056 * h, y: -0.014 * h, z: z * h } }));
    }
    appendMagazineShell(pieces, h, pal);
    return merge(...pieces);
  };
  // Re-axis a lathe to +z; the index reverse keeps the winding correct after the y/z swap.
  const forward = (geo, { x = 0, y = 0, z = 0 } = {}) => {
    const out = geometry();
    for (let v = 0; v < geo.verts.length; v += 3) out.verts.push(x + geo.verts[v], y + geo.verts[v + 2], z + geo.verts[v + 1]);
    out.faces = geo.faces.map((f) => ({ ...f, i: [...f.i].reverse() }));
    return out;
  };
  // Moves a freshly built geometry by (x, y, z), in place.
  const moved = (geo, x, y, z) => {
    const v = geo.verts;
    for (let i = 0; i < v.length; i += 3) { v[i] += x; v[i + 1] += y; v[i + 2] += z; }
    return geo;
  };
  // Turns a freshly built geometry about y, the way a node's rotation.y would.
  const turnedY = (geo, a) => {
    const v = geo.verts, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i], z = v[i + 2];
      v[i] = x * c + z * s;
      v[i + 2] = -x * s + z * c;
    }
    return geo;
  };
  // Turns a freshly built geometry about z: a positive angle rolls +x toward +y.
  const turnedZ = (geo, a) => {
    const v = geo.verts, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i], y = v[i + 1];
      v[i] = x * c - y * s;
      v[i + 1] = x * s + y * c;
    }
    return geo;
  };
  // A convex outline, counter-clockwise from the front, extruded `depth` thick about z 0.
  const prism = (points, depth, color, emissive = 0) => {
    const geo = geometry(), rgb = hexToRgb(color), opts = { emissive }, n = points.length;
    const back = points.map(([x, y]) => pushVert(geo, x, y, -depth / 2)), front = points.map(([x, y]) => pushVert(geo, x, y, depth / 2));
    for (let i = 0; i < n; i++) face(geo, [back[i], back[(i + 1) % n], front[(i + 1) % n], front[i]], rgb, opts);
    face(geo, front, rgb, opts);
    face(geo, back.slice().reverse(), rgb, opts);
    return geo;
  };
  // Tips a freshly built geometry about x: a positive angle leans its top toward +z.
  const turnedX = (geo, a) => {
    const v = geo.verts, c = Math.cos(a), s = Math.sin(a);
    for (let i = 0; i < v.length; i += 3) {
      const y = v[i + 1], z = v[i + 2];
      v[i + 1] = y * c - z * s;
      v[i + 2] = y * s + z * c;
    }
    return geo;
  };
  // Resting club angles: x tilts the head forward, z rolls it; carry is the working hang.
  const CLUB_REST = { x: 0.95, z: 0 };
  // The four-legged gait DSB Land's dogs walk with (`rescue-dogs.js` reads it from crew.js, which keeps it by name), shared with a companion built
  // with legs (a character's `parts.dog` whose node lists them as `legs`: fore left, fore right, hind left, hind right,
  // each hinged at its hip, and an optional `tail` at its root): the legs swing in diagonal pairs, `swing` radians at
  // `pace` metres a second, a stride `stride` radians a metre, the body bobbing `bob`; aloft they stretch fore and aft
  // (`flyFront`, `flyHind`), touching down they tuck a little (`landFront`, `landHind`). A companion whose Ooga rests
  // in the hammock keeps off the bed: its spot is the ground close beside it that the scene names (`ctx.petLanding`
  // with `lying`), and there it lies down, its legs out fore and aft (`lieFront`, `lieHind`) and its body down onto
  // them, three quarters of its hips' height, eased at `settle` a second; it gets up as it moves or its Ooga does.
  const QUAD_GAIT = Object.freeze({ swing: 0.65, pace: 1.4, stride: 11, bob: 0.018, flyFront: -1.05, flyHind: 1.1, landFront: -0.2, landHind: 0.2,
    lieFront: -1.5, lieHind: 1.5, settle: 5 });
  // Sets a legged companion's legs (`front` and `hind` their set angles, `swing` this stride's) and its tail (`wag` its
  // yaw, `droop` its pitch).
  const poseQuadruped = (node, front, hind, swing, wag, droop) => {
    const legs = node.legs;
    for (let n = 0; n < 4; n++) legs[n].rotation.x = (n < 2 ? front : hind) + (n === 0 || n === 3 ? swing : -swing);
    if (node.tail) { node.tail.rotation.y = wag; node.tail.rotation.x = droop; }
  };
  // ---- The refined body ----------------------------------------------------------------------------------------------
  // The modelled look (hero-body.js) is every Ooga's: "R", always. The voxel bodies it replaced can no longer be
  // shown: the switch that built them to compare the two is retired. Character files read this for what they build
  // under the modelled look.
  const STYLE = "R";
  // Every Ooga is authored on the sixteenths grid of `buildCaveman` (a character file's `u`) and drawn at FINE times that
  // detail. Once every hook has run, each authored part is drawn again on the fine grid: the head is the same head with
  // every cell split FINE ways each way, rounded behind its face, whose cells all stay, so no face changes; the torso
  // keeps its cells, TORSO_RISE taller (the head and arms lifted with it), its hip band shorter and its chest longer,
  // narrow at the waist and full through the chest into the shoulders, over a hip band fitted to the thighs and a
  // loincloth wrapped close round them; arms and legs are drawn anew from smooth profiles over plain block fists and
  // feet, the legs `LEG_UNITS` from hip to sole (five authored) and LEGS_IN closer together. Every shape here is given in
  // authored units and drawn at whatever FINE is. Colours come from the authored part region by region, so a sleeve, a
  // cuff, a boot or a glove stays where its owner drew it, and whatever a hook built out past the plain part rides along.
  // Nothing here draws from `k.rand`: the body's own small variation and the cloth's weave are hashed from the grid.
  const FINE = 4, LEG_UNITS = 7, FOOT_UNITS = 1.5, TORSO_RISE = 1, LEGS_IN = 0.5;
  // The refined body's proportions as shares of an Ooga's height, for what is set beside an Ooga before one is built:
  // the hip over the soles (a built Ooga's root stands there), and how much higher than authored the torso's top, the
  // head and the shoulders stand.
  const BODY = { hip: LEG_UNITS / 16, rise: TORSO_RISE / 16 };
  // Every Ooga is built through here, many cells at a time, so the hot paths keep Math's functions at hand.
  const { imul, floor, abs } = Math;
  const fineMix = (x, y, z) => ((imul(x + 101, 73856093) ^ imul(y + 37, 19349663) ^ imul(z + 13, 83492791)) >>> 0) % 1000;
  // The body's grain, half an authored unit across at any FINE, so speckle and weave keep one size and their faces merge.
  const GRAIN = Math.max(1, FINE / 2);
  const grainMix = (x, y, z, salt) => fineMix(floor(x / GRAIN) + salt, floor(y / GRAIN), floor(z / GRAIN));
  const upscaled = (v) => {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    v.each((x, y, z) => {
      if (x < lo[0]) lo[0] = x; if (x > hi[0]) hi[0] = x; if (y < lo[1]) lo[1] = y; if (y > hi[1]) hi[1] = y;
      if (z < lo[2]) lo[2] = z; if (z > hi[2]) hi[2] = z;
    });
    const out = lo[0] > hi[0] ? makeFineVox() : makeFineVox(null, [lo[0] * FINE, hi[0] * FINE + FINE - 1, lo[1] * FINE, hi[1] * FINE + FINE - 1, lo[2] * FINE, hi[2] * FINE + FINE - 1]);
    v.each((ax, ay, az, c) => {
      const x = ax * FINE, y = ay * FINE, z = az * FINE;
      out.fill(x, x + FINE - 1, y, y + FINE - 1, z, z + FINE - 1, c);
    });
    return out;
  };
  // Rounds a fine map's convex edges: a cell goes when it lies outside the quarter circle of radius r that edge is rounded
  // to, judged by how deep it sits under each of the edge's two faces, and when the body runs on behind it both ways
  // past the rounding, so a brim, a strap or a single authored cell keeps its shape. Each of `edges` is
  // [axis a, the side a's face looks to, axis b, the side b's face looks to, r]; `keep(x, y, z)` protects a cell. Every
  // cell is judged on the map as it was.
  // The rounding's six run buffers, reused and grown to the largest box rounded so far.
  const roundRuns = [0, 1, 2, 3, 4, 5].map(() => new Uint8Array(0));
  const rounded = (v, edges, keep) => {
    // Straight on the fine map's dense box, with each cell's run of filled cells in each of the six directions (`runs`:
    // x, y and z, each positive then negative), so each edge is judged in a few reads.
    v.trim();
    const { x0, y0, z0, nx, ny, nz, cells } = v.box(), size = [nx, ny, nz], step = [ny * nz, nz, 1], total = cells.length;
    if (roundRuns[0].length < total) for (let r = 0; r < 6; r++) roundRuns[r] = new Uint8Array(total);
    const runs = roundRuns;
    for (let a = 0; a < 3; a++) for (let side = 0; side < 2; side++) {
      const run = runs[a * 2 + side], s = side ? -1 : 1, st = step[a], n = size[a];
      if (st === 1) {
        // Along z each line is its own run of cells, walked from its far end (in direction s) back, counting filled
        // cells ahead.
        for (let line = 0; line < total; line += n) {
          let at = line + (s > 0 ? n - 1 : 0), ahead = 0;
          for (let m = 0; m < n; m++, at -= s) {
            run[at] = ahead;
            ahead = cells[at] ? (ahead < 255 ? ahead + 1 : 255) : 0;
          }
        }
        continue;
      }
      // Along x or y a whole row of cells at a time (st of them, side by side in the box), from the far row back.
      for (let base = 0; base < total; base += n * st) {
        const far = base + (s > 0 ? (n - 1) * st : 0);
        for (let q = 0; q < st; q++) run[far + q] = 0;
        for (let m = s > 0 ? n - 2 : 1; m >= 0 && m < n; m -= s) {
          const row = base + m * st, ahead = row + s * st;
          for (let q = 0; q < st; q++) {
            const before = run[ahead + q];
            run[row + q] = cells[ahead + q] ? (before < 255 ? before + 1 : 255) : 0;
          }
        }
      }
    }
    const p = [0, 0, 0], drop = [], count = edges.length;
    // Each edge needs its cell near both its faces: a cell's `near` holds a bit for each direction it lies within some
    // edge's radius of a face in (`reach`, the largest radius looking that way), and `able` lists, for each such set of
    // bits, the edges whose two faces it holds.
    const reach = [0, 0, 0, 0, 0, 0], need = [], plan = [];
    for (let e = 0; e < count; e++) {
      const [a, sa, b, sb, r] = edges[e], da = a * 2 + (sa > 0 ? 0 : 1), db = b * 2 + (sb > 0 ? 0 : 1);
      reach[da] = Math.max(reach[da], r);
      reach[db] = Math.max(reach[db], r);
      need.push(1 << da | 1 << db);
      // Each edge's runs toward its two faces (`toA`, `toB`) and away from them, and its steps through the box.
      plan.push({ a, b, r, sa, sb, toA: runs[da], toB: runs[db], fromA: runs[da ^ 1], fromB: runs[db ^ 1], stepA: sa * step[a], stepB: sb * step[b] });
    }
    const able = [];
    for (let near = 0; near < 64; near++) able.push(need.flatMap((bits, e) => (near & bits) === bits ? [e] : []));
    const [r0, r1, r2, r3, r4, r5] = runs, [q0, q1, q2, q3, q4, q5] = reach;
    for (let x = 0, index = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++, index++) {
      if (!cells[index]) continue;
      const near = (r0[index] < q0 ? 1 : 0) | (r1[index] < q1 ? 2 : 0) | (r2[index] < q2 ? 4 : 0) | (r3[index] < q3 ? 8 : 0)
        | (r4[index] < q4 ? 16 : 0) | (r5[index] < q5 ? 32 : 0);
      // Near no edge's two faces at once, no edge's rounding reaches it.
      const list = able[near];
      if (!list.length) continue;
      if (keep && keep(x + x0, y + y0, z + z0)) continue;
      p[0] = x; p[1] = y; p[2] = z;
      for (let n = 0; n < list.length; n++) {
        const edge = plan[list[n]], r = edge.r, i = edge.toA[index];
        if (i >= r) continue;
        const j = edge.toB[index];
        if (j >= r) continue;
        const di = r - i - 0.5, dj = r - j - 0.5;
        if (di * di + dj * dj <= r * r) continue;
        // The corner cell i toward a's face and j toward b's must be filled, with nothing past it toward either face.
        const qa = p[edge.a] + edge.sa * i, qb = p[edge.b] + edge.sb * j, na = size[edge.a], nb = size[edge.b];
        if (qa < 0 || qb < 0 || qa >= na || qb >= nb) continue;
        const corner = index + edge.stepA * i + edge.stepB * j;
        if (cells[corner] === 0) continue;
        const pa = qa + edge.sa, pb = qb + edge.sb;
        if (pa >= 0 && pa < na && cells[corner + edge.stepA] !== 0) continue;
        if (pb >= 0 && pb < nb && cells[corner + edge.stepB] !== 0) continue;
        if (edge.fromA[index] >= r - i + 1 && edge.fromB[index] >= r - j + 1) { drop.push(x, y, z); break; }
      }
    }
    for (let d = 0; d < drop.length; d += 3) v.del(drop[d] + x0, drop[d + 1] + y0, drop[d + 2] + z0);
    return v;
  };
  // A rounding radius given in half units, in fine cells.
  const half = (n) => Math.max(1, Math.round(n * FINE / 2));
  // Edge lists for `rounded`, axes 0 x, 1 y, 2 z: the four edges running up a part, then those along its top and foot.
  const upEdges = (back, front) => [[0, -1, 2, -1, back], [0, 1, 2, -1, back], [0, -1, 2, 1, front], [0, 1, 2, 1, front]];
  const rimEdges = (dir, side, back, front) => [[1, dir, 0, -1, side], [1, dir, 0, 1, side], [1, dir, 2, -1, back], [1, dir, 2, 1, front]];
  // Is a point (dx, dz) from a rounded rectangle's middle inside it: half width hx, half depth hz, corner radius rc?
  const inRound = (dx, dz, hx, hz, rc) => {
    dx = abs(dx); dz = abs(dz);
    if (dx > hx + 1e-6 || dz > hz + 1e-6) return false;
    const qx = dx - (hx - rc), qz = dz - (hz - rc);
    return qx <= 0 || qz <= 0 || qx * qx + qz * qz <= rc * rc + 1e-6;
  };
  // A profile's values at y: knots [y, ...values], straight between them and held past either end, written into `out`.
  const profile = (knots, y, out) => {
    let i = 1;
    while (i < knots.length - 1 && y > knots[i][0]) i++;
    const a = knots[i - 1], b = knots[i], t = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
    for (let n = 1; n < a.length; n++) out[n - 1] = a[n] + (b[n] - a[n]) * t;
    return out;
  };
  // The arm in authored units from the fist's foot, about its axis 1.5 in from the authored arm's corner: the fist a
  // plain block (FIST_HALF each way, FIST_TOP tall), then [y, half width, half depth, corner radius]: a wrist and forearm,
  // the upper arm swelling smoothly into the shoulder's deltoid and rolling over at its top, which stands half a unit
  // over the pivot (11), level with the torso's top. A slim build's shoulder is its arm's width, rounded over.
  const FIST_TOP = 3, FIST_HALF = 2, ARM_TOP = 11.5;
  const ARM_PROFILE = [[3, 1.5, 1.5, 0.8], [6, 1.5, 1.5, 1], [8, 2.4, 2, 1.4], [8.6, 2.5, 2, 1.5], [10.4, 2.5, 2, 1.6], [11, 2.3, 1.85, 1.6],
    [11.3, 2, 1.6, 1.4], [11.5, 1.6, 1.3, 1.1]];
  const SLIM_ARM_PROFILE = [[3, 1.5, 1.5, 0.8], [10.6, 1.5, 1.5, 1], [11.5, 1.1, 1.1, 0.8]];
  // Which authored row a height on the arm takes its colours from: the fist from the fist's two, the arm from its six,
  // the shoulder from its three.
  const armSourceY = (y) => y < FIST_TOP ? Math.min(1, Math.floor(y / 1.5)) : y < 8.5 ? Math.min(7, 2 + Math.floor((y - 3) * 6 / 5.5)) : Math.min(10, 8 + Math.floor(y - 8.5));
  // The leg in authored units from the sole, about its axis 2 in from the authored leg's corner: the foot a plain block
  // FOOT_UNITS tall, as wide as the shin, then [y, half width, half depth, corner radius]: from the ankle the leg widens
  // evenly all the way to the hip, where it is as wide as the authored leg, so it is already narrowing where it leaves
  // the loincloth and nothing bulges under the cloth. `THIGH` is its top, for the hips.
  const FOOT_BOX = [0.5, 3.5, 0, 5];
  const LEG_PROFILE = [[FOOT_UNITS, 1.5, 1.5, 0.9], [2.5, 1.5, 1.5, 0.9], [LEG_UNITS, 2, 2, 1.2]];
  const THIGH = LEG_PROFILE[LEG_PROFILE.length - 1];
  // A leg's authored rows are two of foot and three of leg: the foot's lower row its sole, the leg's end rows keep their
  // thickness (a cuff, a boot's top) and its middle row stretches.
  const legSourceY = (y) => y < 1 ? 0 : y < FOOT_UNITS ? 1 : y < 2.5 ? 2 : y < 6 ? 3 : 4;
  // A part's authored map read as colours: the cell itself, or the nearest one in its row, or in the nearest row.
  const colourSource = (v) => {
    // A fine map may change after its source is made, so its cells are read from a copy taken now; an authored part's
    // never does.
    const kept = v.clone ? v.clone() : null;
    let rows = null;
    const rowsOfSource = () => {
      rows = new Map();
      (kept || v).each((x, y, z, c) => {
        let row = rows.get(y);
        if (!row) rows.set(y, row = []);
        row.push(x, z, c);
      });
      return rows;
    };
    // A fine source's nearest kept cell in row ry to (x, z), or undefined when the row is empty: found ring by ring
    // outward, the least squared distance and, of those, the least x then z, which a walk along the row finds first.
    let box = null;
    const nearestKept = (ry, x, z) => {
      if (!box) box = kept.box();
      const { x0, y0, z0, nx, ny, nz, cells } = box, j = ry - y0;
      if (j < 0 || j >= ny) return undefined;
      const qx = x - x0, qz = z - z0, far = Math.max(qx, nx - 1 - qx, qz, nz - 1 - qz);
      let best = Infinity, bi = 0, bk = 0, colour;
      const look = (i, k) => {
        if (i < 0 || k < 0 || i >= nx || k >= nz) return;
        const c = cells[(i * ny + j) * nz + k];
        if (!c) return;
        const e = (i - qx) * (i - qx) + (k - qz) * (k - qz);
        if (e < best || e === best && (i < bi || i === bi && k < bk)) { best = e; bi = i; bk = k; colour = c - 1; }
      };
      for (let r = 0; r <= far && r * r <= best; r++) {
        if (!r) { look(qx, qz); continue; }
        for (let i = qx - r; i <= qx + r; i++) { look(i, qz - r); look(i, qz + r); }
        for (let k = qz - r + 1; k < qz + r; k++) { look(qx - r, k); look(qx + r, k); }
      }
      return colour;
    };
    // A fine source is asked each cell about once, and answers straight. An authored part's answer is kept by the cell
    // asked about (its cells lie well within 128 of its origin), since a fine part asks the same authored cell many
    // times.
    if (kept) return colourAt;
    const known = new Map();
    return (x, y, z) => {
      const key = ((x + 128) * 256 + y + 128) * 256 + z + 128;
      let c = known.get(key);
      if (c === undefined) known.set(key, c = colourAt(x, y, z));
      return c;
    };
    function colourAt(x, y, z) {
      const c = v.get(x, y, z);
      if (c !== undefined) return c;
      // The cell as it stood when the source was made, else its nearest in the row.
      const was = kept ? kept.get(x, y, z) : undefined;
      if (was !== undefined) return was;
      if (kept) {
        for (let d = 0; d < 16; d++) {
          let found = nearestKept(y - d, x, z);
          if (found === undefined && d) found = nearestKept(y + d, x, z);
          if (found !== undefined) return found;
        }
        return undefined;
      }
      if (!rows) rowsOfSource();
      for (let d = 0; d < 16; d++) for (const ry of d ? [y - d, y + d] : [y]) {
        const row = rows.get(ry);
        if (!row) continue;
        let best = Infinity, colour;
        for (let i = 0; i < row.length; i += 3) {
          const e = (row[i] - x) ** 2 + (row[i + 1] - z) ** 2;
          if (e < best) { best = e; colour = row[i + 2]; }
        }
        return colour;
      }
      return undefined;
    }
  };
  // The authored cells a part's plain shape leaves out, as `[x, y, z, colour]`: whatever a hook built out past it.
  const extrasOf = (v, plain) => {
    const out = [];
    for (const [key, c] of v.map) {
      if (plain.has(key)) continue;
      voxCoords(key, CELL);
      out.push(CELL[0], CELL[1], CELL[2], c);
    }
    return out;
  };
  // Plain authored shapes, for telling what a hook added: an arm (either build) with its fist, and a leg with its toes.
  const PLAIN_ARM = new Set(), PLAIN_LEG = new Set();
  for (let x = -1; x <= 3; x++) for (let z = -1; z <= 3; z++) for (let y = 0; y <= 10; y++) {
    if (y < 2 || y > 7 || x >= 0 && x <= 2 && z >= 0 && z <= 2) PLAIN_ARM.add(voxKey(x, y, z));
  }
  for (let x = 0; x <= 3; x++) for (let y = 0; y <= 4; y++) for (let z = 0; z <= 6; z++) {
    if (y < 2 ? z <= 5 || y === 0 : z <= 3) PLAIN_LEG.add(voxKey(x, y, z));
  }
  // Lays authored extras on a fine part: each cell its eight, rows mapped by `rowsOf` (the fine rows an authored row
  // became), and pressed in toward the part's axis until it touches it, so a buckle never floats off a narrower limb.
  const layExtras = (fine, extras, rowsOf, ax, az) => {
    const solid = fine.clone();
    for (let i = 0; i < extras.length; i += 4) {
      const x0 = extras[i] * FINE, z0 = extras[i + 2] * FINE, c = extras[i + 3];
      const [y0, y1] = rowsOf(extras[i + 1]);
      const cx = x0 + 0.5 * FINE - ax, cz = z0 + 0.5 * FINE - az;
      const sx = Math.abs(cx) >= Math.abs(cz) ? -Math.sign(cx) : 0, sz = sx ? 0 : -Math.sign(cz);
      let shift = 0;
      const touches = (s) => {
        for (let x = x0; x < x0 + FINE; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z < z0 + FINE; z++) {
          const px = x + sx * s, pz = z + sz * s;
          if (solid.has(px + 1, y, pz) || solid.has(px - 1, y, pz) || solid.has(px, y, pz + 1) || solid.has(px, y, pz - 1)
            || solid.has(px, y + 1, pz) || solid.has(px, y - 1, pz) || solid.has(px, y, pz)) return true;
        }
        return false;
      };
      while (shift < 2 * FINE && (sx || sz) && !touches(shift)) shift++;
      for (let x = x0; x < x0 + FINE; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z < z0 + FINE; z++) {
        const px = x + sx * shift, pz = z + sz * shift;
        if (!fine.has(px, y, pz)) fine.set(px, y, pz, c);
      }
    }
    return fine;
  };
  // The fine rows an authored row became on a part drawn from `source` up to `top` units, or its own rows for one past it.
  const rowsOf = (source, top) => (oy) => {
    let a = Infinity, b = -Infinity;
    for (let y = 0; (y + 0.5) / FINE < top; y++) if (source((y + 0.5) / FINE) === oy) { a = Math.min(a, y); b = y; }
    return a <= b ? [a, b] : [oy * FINE, oy * FINE + FINE - 1];
  };
  const ARM_ROWS_OF = rowsOf(armSourceY, ARM_TOP), LEG_ROWS_OF = rowsOf(legSourceY, LEG_UNITS);
  // A leg's authored height mapped onto the refined leg, for anything a hook hung on a leg that is not a voxel map: the
  // foot drops to the sole and shallows to the refined foot, and the leg above it stretches.
  const legHeight = (y, u) => y <= -3 * u ? -LEG_UNITS * u + (y + 5 * u) * FOOT_UNITS / 2 : y * (LEG_UNITS - FOOT_UNITS) / 3;
  // The shared body every contributor gets. A character file (src/characters/<handle>.js)
  // adds its own look through `dress` hooks, each called with the build kit `k` at a fixed
  // point, so the hashed jitter draws in the same order for every build:
  //   torso(k, v)  before the belly holes       club(k)      the left-hand item
  //   gear(k)      arm and body attachments      skull(k, v)  replaces the head block
  //   crown(k, v)  hats and hair over the head    eyes(k, v)   replaces the eyes
  //   mark(k, v)   face paint after the pupils
  //   headgear(k)  nodes on the head              extras(k)    nodes on the root, last
  //   hat(k, v), hatNodes(k)  removable authored headwear, apart from hair, faces and anatomy
  //   tint(k, palette)  a second colourway: return an alternate palette and every
  //                     voxel part is baked again under it, paired in `tint`; a body of
  //                     its own (`model`) is dressed again in it, and a mesh a hook
  //                     built pairs with the twin it names as `tinted`
  //   refine(k, part, v, side)  paints a part's fine map before it bakes (see FINE)
  // `look` flags read here: slim, bald, cleanShaven, wideEyes, hairless, noBrow, noPupils,
  // face ("nose" | "smirk" | "beard" | "none"), eyeColor, eyeGlow.
  // A character file may keep the slot numbers its first build was given; every later build registers that
  // character's colours in the same order first, so after a released cache rebuilds the model those numbers
  // still name the same colours. The base palette ahead of them comes from the same traits every time.
  const colorOrders = new WeakMap();
  const buildCaveman = (traits) => {
    const { skin, hair, height: h, belly, rand } = traits;
    const dress = traits.dress || (traits.stoneIdentity && STYLE === "R" && BL.oogaRig?.dress) || {};
    const u = h / 16;
    const P = { skin: 0, skinDk: 1, hair: 2, hairDk: 3, fur: 4, spot: 5, white: 6, black: 7, nose: 8, stubble: 9, wood: 10, stone: 11, stoneDk: 12 };
    const palette = [
      shade(skin, 1),
      shade(skin, 0.9),
      shade(hair, 1),
      shade(hair, 0.85),
      shade(traits.fur, 1),
      hexToRgb("#4a2f16"),
      hexToRgb("#f2efe4"),
      hexToRgb("#141414"),
      shade(skin, traits.noseShade === undefined ? 1.18 : traits.noseShade),
      mixRgb(shade(skin, 1), [201, 194, 178], 0.55),
      hexToRgb("#5c4425"),
      hexToRgb("#7a7a7a"),
      hexToRgb("#565656")
    ];
    // A character's own colours join the palette on first use.
    const colors = new Map();
    let order = traits.dress ? colorOrders.get(traits.dress) : null;
    if (traits.dress && !order) colorOrders.set(traits.dress, order = []);
    const color = (hex) => {
      let c = colors.get(hex);
      if (c === undefined) {
        colors.set(hex, c = palette.length);
        palette.push(hexToRgb(hex));
        if (order) order.push(hex);
      }
      return c;
    };
    if (order) for (let i = 0, n = order.length; i < n; i++) color(order[i]);
    const jit = (base, dark, p) => () => rand() < p ? dark : base;
    const skinJ = jit(P.skin, P.skinDk, 0.08);
    const hairJ = jit(P.hair, P.hairDk, 0.12);
    const leopard = jit(P.fur, P.spot, 0.05);
    const rosettes = (v, x0, x1, y0, y1, z0, z1, count) => {
      for (let i = 0; i < count; i++) {
        const x = x0 + Math.floor(rand() * (x1 - x0 + 1));
        const y = y0 + Math.floor(rand() * (y1 - y0 + 1));
        const z = z0 + Math.floor(rand() * (z1 - z0 + 1));
        if (v.get(x, y, z) === P.fur) v.set(x, y, z, P.spot);
        const nx = x + (rand() < 0.5 ? 1 : -1);
        if (v.get(nx, y, z) === P.fur) v.set(nx, y, z, P.spot);
      }
    };
    // Each voxel map is kept with what it was baked from, so a second colourway
    // can bake the same maps again under another palette.
    const bakes = [];
    // A voxel part's geometry is filled once the build is done (`pending`), since the refined body (see FINE) draws most
    // parts again and their authored meshes would go unused; until then it is an empty geometry, which no hook reads.
    const vg = (v, origin, emissive) => {
      const geo = geometry();
      bakes.push({ v, origin, emissive, geo, unit: u, pending: true });
      return geo;
    };
    // Meshes a pending bake now: once the build is done, or sooner where the refinement reads a mesh a hook hung on.
    const fill = (bake) => {
      if (!bake.pending) return;
      bake.pending = false;
      Object.assign(bake.geo, voxelGeometry(bake.v, { unit: bake.unit, palette, origin: bake.origin, emissive: bake.emissive }));
    };
    const parts = {};
    // The hip's height over the soles: the refined body's longer legs (see FINE). Authored legs stay five units.
    const legH = LEG_UNITS * u;
    // How much longer a male build's shins are drawn (see SHIN), which stands it taller.
    let longer = 0, hipOverride;
    const root = createNode({ position: { x: 0, y: legH, z: 0 } });
    const eyeCells = [];
    // nose: the beard's nose jitter pair; lid: closed-eye colour; headEmissive: lit head indices
    // loin: the loincloth's two colours, fur and spot unless a torso hook names its own.
    // legH: the root's height over the soles, for anything a hook stands on the ground beside its Ooga.
    // fine: how many fine cells a refine hook's maps run to an authored unit (see FINE).
    const k = { traits, h, u, rand, P, color, jit, skinJ, hairJ, leopard, vg, root, parts, legH, fine: FINE, armX: 0, eyeCells, nose: [P.nose, P.skin], lid: null, headEmissive: undefined, loin: null };
    // Hashed from the cell, never drawn from rand, so no character's existing draws move.
    const cellMix = (x, y, z) => ((Math.imul(x + 11, 73856093) ^ Math.imul(y + 7, 19349663) ^ Math.imul(z + 5, 83492791)) >>> 0) % 7;
    // The loincloth every Ooga wears: a flap front and back that hangs over the thighs, cut ragged at the hem.
    const loinFlaps = (v) => {
      const [a, b] = k.loin || [P.fur, P.spot];
      for (const z of [0, 5]) for (let x = 2; x <= 6; x++) {
        const hem = x === 2 || x === 6 ? -1 : cellMix(x, 0, z) < 2 ? -3 : -2;
        for (let y = -1; y >= hem; y--) v.set(x, y, z, cellMix(x, y, z) === 0 ? b : a);
      }
    };
    k.loinFlaps = loinFlaps;
    const legVox = (side) => {
      const v = makeVox();
      v.fill(0, 3, 2, 4, 0, 3, skinJ);
      v.fill(0, 3, 0, 1, 0, 5, skinJ);
      // Mirror the toes so each pair starts at the foot's inner edge.
      v.set(side < 0 ? 3 : 0, 0, 6, P.skin);
      v.set(side < 0 ? 1 : 2, 0, 6, P.skin);
      return v;
    };
    const leg = (side) => createNode({ position: { x: side * 2.5 * u, y: 0, z: 0 }, geometry: vg(legVox(side), { x: -2 * u, y: -5 * u, z: -2.5 * u }) });
    // Facing +Z, local -X is anatomical right and +X is anatomical left.
    parts.legR = leg(-1);
    parts.legL = leg(1);
    const torsoVox = () => {
      const v = makeVox();
      if (traits.slim) {
        v.fill(0, 8, 0, 2, 0, 5, leopard);
        v.fill(1, 7, 3, 7, 1, 4, leopard);
        rosettes(v, 0, 8, 0, 7, 0, 5, 12);
      } else {
        v.fill(0, 8, 0, 2, 0, 5, leopard);
        rosettes(v, 0, 8, 0, 2, 0, 5, 8);
        v.fill(1, 7, 3, 7, 1, 4, skinJ);
        // A hide belt with a stone buckle, and a fur strap over one shoulder to the other hip.
        v.fill(1, 7, 3, 3, 1, 4, P.wood);
        v.set(4, 3, 4, P.stone);
        for (let y = 4; y <= 7; y++) {
          const x = 7 - Math.round((y - 4) * 1.6);
          for (const z of [1, 4]) for (const dx of [0, 1]) if (x + dx >= 1 && x + dx <= 7) v.set(x + dx, y, z, cellMix(x + dx, y, z) === 0 ? P.spot : P.fur);
        }
      }
      if (dress.torso) dress.torso(k, v);
      for (let x = 0; x <= 8; x++) for (let z = 0; z <= 5; z++) if (rand() < 0.18) v.del(x, 0, z);
      loinFlaps(v);
      return v;
    };
    parts.torso = createNode({ scale: { x: belly, y: 1, z: belly }, geometry: vg(torsoVox(), { x: -4.5 * u, y: 0, z: -3 * u }) });
    const armVox = () => {
      const v = makeVox();
      v.fill(0, 2, 2, 7, 0, 2, skinJ);
      if (traits.slim) {
        v.fill(0, 2, 8, 10, 0, 2, leopard);
        rosettes(v, 0, 2, 8, 10, 0, 2, 2);
      } else {
        v.fill(-1, 3, 8, 10, -1, 3, skinJ);
      }
      v.fill(-1, 3, 0, 1, -1, 3, skinJ);
      return v;
    };
    // A fixed pair sits on one square palm side and rotates with the arm.
    const fingerVox = makeVox();
    fingerVox.set(0, 1, 4, P.skin);
    fingerVox.set(2, 1, 4, P.skin);
    const fingerGeometry = vg(fingerVox, { x: -1.5 * u, y: -u, z: -1.5 * u });
    const armX = k.armX = 0.29 * h * belly + 0.09 * h;
    const arm = (side) => {
      const node = createNode({
        position: { x: side * armX, y: 0.46 * h, z: 0 },
        rotation: { x: -0.2, y: 0, z: side * 0.1 },
        geometry: vg(armVox(), { x: -1.5 * u, y: -11 * u, z: -1.5 * u })
      });
      const fingers = createNode({ position: { x: 0, y: -10 * u, z: 0 }, geometry: fingerGeometry, quaternion: BL.math.quat.create() });
      BL.math.quat.fromEuler(fingers.quaternion, 0, -side * Math.PI / 2, 0);
      parts[side < 0 ? "fingersR" : "fingersL"] = fingers;
      addChild(node, fingers);
      return node;
    };
    parts.armR = arm(-1);
    parts.armL = arm(1);
    // club(k) returns { voxels, palette } for a voxel item, or { default }
    // geometry, plus optional rest and carry angles ({ x, y, z } in the rotation's YXZ order, y 0
    // when left out: a quarter turn in y with the tilt in z turns a blade about its haft).
    // A worn weapon (`traits.wardrobe.weapon`, character-wardrobe.js: already this Ooga's size) takes the club's place.
    // The character's own club hook and the stock club's draws still run, so nothing drawn after them moves.
    const authoredClub = dress.club ? dress.club(k) : {};
    const clubV = authoredClub.voxels || clubVoxels(rand);
    const club = traits.wardrobe?.weapon || authoredClub;
    const clubOrigin = { x: -1 * u, y: -1 * u, z: -1 * u };
    const clubRest = club.rest || CLUB_REST, clubCarry = club.carry || clubRest;
    const skins = {
      // The modelled look's default club is turned from wood (heroBody.club) in place of the block one.
      club: club.default ? { default: club.default }
        : STYLE === "R" && !club.voxels ? { default: BL.heroBody.club(u, club.palette || CLUB_PALETTE, !!traits.slim) }
        : { default: voxelGeometry(clubV, { unit: u, palette: club.palette || CLUB_PALETTE, origin: clubOrigin }) },
      gun: { default: gunGeometry(h, GUN_PALETTE) }
    };
    parts.club = createNode({
      position: { x: 0, y: -0.62 * h, z: 0.08 * h },
      rotation: { x: clubRest.x, y: clubRest.y || 0, z: clubRest.z },
      geometry: skins.club.default
    });
    addChild(parts.armR, parts.club);
    parts.snack = createNode({
      position: { x: 0, y: -0.62 * h, z: 0.18 * h },
      scale: { x: BANANA_AMMO_SCALE, y: BANANA_AMMO_SCALE, z: BANANA_AMMO_SCALE },
      rotation: { x: 0.4, y: 0, z: 1.2 },
      geometry: bananaGeometry(),
      visible: false
    });
    addChild(parts.armL, parts.snack);
    parts.gun = createNode({ quaternion: BL.math.quat.create(), visible: false });
    parts.gun.ammoReloading = false;
    parts.gunBody = createNode({ geometry: skins.gun.default });
    addChild(parts.gun, parts.gunBody);
    parts.gunBananas = [];
    for (let i = 0; i < 9; i++) {
      const curve = i * 5 / 8;
      const round = createNode({ geometry: magazineBananaGeometry(), position: { x: 0, y: (-0.1063 - i * 0.023) * h, z: (0.045 + curve * curve * 0.0018) * h }, rotation: { x: 0, y: Math.PI / 2, z: 0 }, scale: { x: GUN_BANANA_SCALE.x * h, y: GUN_BANANA_SCALE.y * h, z: GUN_BANANA_SCALE.z * h } });
      round.ammoPopAt = -Infinity;
      parts.gunBananas.push(round);
      addChild(parts.gun, round);
    }
    addChild(root, parts.gun);
    if (dress.gear) dress.gear(k);
    const headVox = makeVox();
    {
      const v = headVox;
      if (!(dress.skull && dress.skull(k, v))) {
        v.fill(0, 6, 0, 5, 0, 5, skinJ);
        v.fill(1, 5, 0, 1, 6, 6, skinJ);
      }
      const face = traits.face || (traits.slim || traits.cleanShaven ? "nose" : "beard");
      if (face === "nose") {
        v.fill(3, 3, 2, 3, 6, 6, P.nose);
        // A mouth under it, so a shaven face has an expression.
        v.fill(2, 4, 0, 0, 5, 5, P.spot);
      } else if (face === "smirk") {
        v.set(3, 1, 6, P.nose);
        v.fill(2, 4, 0, 0, 6, 6, P.spot);
      } else if (face === "beard") {
        v.fill(0, 6, 0, 1, 5, 7, jit(P.hair, P.stubble, 0.25));
        v.fill(1, 5, -2, -1, 5, 7, (x, y) => y === -2 && rand() < 0.35 ? null : rand() < 0.15 ? P.hairDk : P.hair);
        v.set(1, 0, 7, P.white);
        v.set(5, 0, 7, P.white);
        v.fill(2, 4, 2, 3, 6, 7, jit(k.nose[0], k.nose[1], 0.25));
      }
      if (!traits.noBrow) v.fill(0, 6, 4, 4, 6, 6, hairJ);
      const hairy = !traits.bald && !traits.hairless;
      if (hairy) {
        v.fill(-1, 7, 6, 8, -1, 6, hairJ);
        v.fill(-1, 7, traits.slim ? -5 : -2, 5, -2, -1, hairJ);
        v.fill(-1, -1, traits.slim ? -3 : 2, 5, -1, 4, hairJ);
        v.fill(7, 7, traits.slim ? -3 : 2, 5, -1, 4, hairJ);
      }
      // Ears on a bare head; hair covers them otherwise.
      if (!hairy && !dress.skull) for (const x of [-1, 7]) v.fill(x, x, 2, 3, 2, 3, P.skinDk);
      if (dress.hat && !traits.equipmentBare) dress.hat(k, v);
      if (dress.crown) dress.crown(k, v);
      // Ragged hair: a few exposed cells go. One cut out of the middle of a flat stretch of hair behind the face (a cell
      // with hair or head on every side but its outer one) is a hole, so it goes back once the pass is over; the draws
      // are taken as ever, so nobody's later ones move, and the outline stays ragged.
      const whole = new Set(v.map.keys()), torn = [];
      for (const [key, c] of [...v.map]) {
        if (c !== P.hair && c !== P.hairDk) continue;
        voxCoords(key, CELL);
        const x = CELL[0], y = CELL[1], z = CELL[2];
        const exposed = !v.has(x + 1, y, z) || !v.has(x - 1, y, z) || !v.has(x, y, z + 1) || !v.has(x, y, z - 1) || !v.has(x, y + 1, z);
        if (exposed && rand() < 0.07) { v.del(x, y, z); torn.push(key, c); }
      }
      for (let i = 0; i < torn.length; i += 2) {
        voxCoords(torn[i], CELL);
        const x = CELL[0], y = CELL[1], z = CELL[2];
        if (z >= 5) continue;
        let open = 0;
        for (const [dx, dy, dz] of SIX) if (!whole.has(voxKey(x + dx, y + dy, z + dz))) open++;
        if (open <= 1) v.map.set(torn[i], torn[i + 1]);
      }
      if (hairy) {
        for (let x = 0; x <= 6; x++) for (let z = 0; z <= 5; z++) if (rand() < 0.08) v.set(x, 9, z, rand() < 0.5 ? P.hair : P.hairDk);
      }
      if (!(dress.eyes && dress.eyes(k, v))) {
        const eye = traits.eyeColor ? color(traits.eyeColor) : P.white;
        if (traits.eyeGlow) k.headEmissive = { [eye]: traits.eyeGlow };
        const eyes = traits.wideEyes ? [[0, 2], [4, 6]] : [[0, 1], [5, 6]];
        const eyeY0 = traits.wideEyes ? 1 : 2, eyeY1 = traits.wideEyes ? 4 : 3;
        for (const [ex0, ex1] of eyes) {
          for (let x = ex0; x <= ex1; x++) for (let y = eyeY0; y <= eyeY1; y++) {
            v.set(x, y, 5, eye);
            eyeCells.push([x, y]);
          }
        }
      }
      if (!traits.noPupils) {
        v.set(1, 2, 5, P.black);
        v.set(5, 2, 5, P.black);
      }
      if (dress.mark) dress.mark(k, v);
    }
    const headOrigin = { x: -3.5 * u, y: 0, z: -3 * u };
    // Dress hooks define any glowing face cells for both the head and portrait.
    const headEmissive = k.headEmissive;
    let headOpen = vg(headVox, headOrigin, headEmissive);
    // Each character may widen the central-face crop to retain a hat or hair.
    // Bounds are in the same voxel coordinates as the character's head hooks.
    const portraitVox = makeVox();
    const portraitMin = traits.portrait?.min || [0, -2, 0];
    const portraitMax = traits.portrait?.max || [6, 5, 8];
    for (const [k, c] of headVox.map) {
      voxCoords(k, CELL);
      const x = CELL[0], y = CELL[1], z = CELL[2];
      if (x >= portraitMin[0] && x <= portraitMax[0] && y >= portraitMin[1] && y <= portraitMax[1] && z >= portraitMin[2] && z <= portraitMax[2]) portraitVox.map.set(k, c);
    }
    let portraitHead = vg(portraitVox, headOrigin, headEmissive);
    const closedVox = makeVox();
    for (const [key, c] of headVox.map) closedVox.map.set(key, c);
    for (const [x, y] of eyeCells) closedVox.set(x, y, 5, k.lid !== null ? k.lid : y === 2 ? P.skinDk : P.skin);
    let headClosed = vg(closedVox, headOrigin, k.headEmissive);
    parts.head = createNode({ position: { x: 0, y: 0.5 * h, z: 0.02 * h }, geometry: headOpen });
    parts.face = createNode({ position: { x: 0, y: 0, z: 0 }, scale: { x: h, y: h, z: h }, visible: false });
    addChild(parts.head, parts.face);
    const beforeHat = parts.head.children.length;
    if (dress.hatNodes && !traits.equipmentBare) dress.hatNodes(k);
    parts.nativeHat = parts.head.children.slice(beforeHat);
    const beforeGear = parts.head.children.length;
    if (dress.headgear) dress.headgear(k);
    // What the character wears on its face beside its hat (a gas mask, a cowling), which a worn mask stands in for.
    parts.nativeHeadgear = parts.head.children.slice(beforeGear);
    addChild(root, parts.legR, parts.legL, parts.torso, parts.armR, parts.armL, parts.head);
    if (dress.extras) dress.extras(k);
    // What a character's own hooks hung on its club (itsLiran's plate) stays with its own club, off a worn weapon.
    if (traits.wardrobe?.weapon) for (const child of parts.club.children) child.visible = false;
    // The refined body (see FINE): every authored part drawn again on the fine grid, after every hook. A character's
    // `refine(k, part, v, side)` hook may paint the fine maps before they bake: "head", "closed" and "portrait" (the
    // head's three faces), "torso", "arm", "fingers" and "leg" (with its side), in fine cells of the part's own frame,
    // `k.fine` of them to an authored unit.
    const weaves = new Map(), refinedSources = new Set();
    // What a modelled body hands the crew: that it is one, its elbow, how far behind its middle its back is, the
    // scale its arms are drawn at, and its fist.
    let modelled = false, elbow = null, back = 0, armScale = 1, fist = null;
    // The face button's head, built the first time something shows it (only a face icon does).
    let facePending = null;
    // A modelled body's is one it has already. Made out here, so that it keeps nothing of the refining below alive.
    const faceMade = (face, bake) => () => { if (bake) bakes.push(bake); return face; };
    // A modelled body dressed from its authored blocks, and how to dress it again from another palette (see tint).
    let worn = null, rewear = null, wearing = null;
    {
      const F = FINE, fineU = u / F, bakeOf = new Map(), done = new Map();
      for (const bake of bakes) bakeOf.set(bake.geo, bake);
      // What each body part was authored as, before anything is refined: a modelled body wears these blocks
      // (heroBody.wear). A part a character gave a mesh of its own has none.
      const blocksOf = (node) => bakeOf.get(node.geometry)?.v || null;
      const authored = { torso: blocksOf(parts.torso), armR: blocksOf(parts.armR), armL: blocksOf(parts.armL), legR: blocksOf(parts.legR), legL: blocksOf(parts.legL),
        lit: bakeOf.get(parts.torso.geometry)?.emissive };
      // Worn clothes (`traits.wardrobe.paint`, equipment-wardrobe.js) are laid over the authored blocks before anything
      // wears them: each clears its own rows and lays its own blocks, its colours joining the palette after the
      // character's own (never its recorded order, so a later build of the character keeps its indices).
      if (traits.wardrobe?.paint) BL.equipmentWardrobe.paint(authored, traits.wardrobe.paint, P, (rgb) => palette.push(rgb) - 1);
      // The authoring script reads what a character's blocks wore (scripts/equipment-wardrobe.mjs), never a page.
      if (traits.capture) Object.assign(traits.capture, { authored, palette, P, head: headVox, stockHead: !(dress.model || dress.skull || dress.hat || dress.crown || dress.eyes || dress.mark || dress.refine) });
      const fineBake = (v, origin, emissive) => {
        v.trim();
        const geo = voxelGeometry(v, { unit: fineU, palette, origin, emissive, rects: true });
        bakes.push({ v, origin, emissive, geo, unit: fineU, rects: true });
        return geo;
      };
      // The body's own fine variation: skin and hair speckled grain by grain, a fleck or two in the fur.
      const fineBody = (c, x, y, z, salt) => {
        const m = grainMix(x, y, z, salt);
        return c === P.skin || c === P.skinDk ? (m < 40 ? P.skinDk : P.skin)
          : c === P.hair || c === P.hairDk ? (m < 120 ? P.hairDk : P.hair) : c === P.fur && m < 25 ? P.spot : c;
      };
      const once = (geo, tag, make) => {
        const key = geo, seen = done.get(key);
        if (seen && seen[tag]) return seen[tag];
        const bake = bakeOf.get(geo);
        if (bake) refinedSources.add(geo);
        const out = bake ? make(bake) : geo;
        (seen || done.set(key, {}).get(key))[tag] = out;
        return out;
      };
      // Cloth gets a weave: a few grains of every colour a part wears widely, outside the body's own colours and
      // anything glowing, a shade darker or lighter, as Kortik's robe and his sister's overalls are. The shades join the
      // palette once a build, each after its colour, and a second colourway shades them from its own (see tint).
      const weave = (c, dark) => {
        let pair = weaves.get(c);
        if (!pair) {
          const rgb = palette[c];
          pair = [palette.length, palette.length + 1];
          palette.push(rgb.map((value) => clamp255(value * 0.86)), rgb.map((value) => clamp255(value * 1.08)));
          weaves.set(c, pair);
        }
        return pair[dark ? 0 : 1];
      };
      const BODY_COLOURS = new Set([P.skin, P.skinDk, P.hair, P.hairDk, P.fur, P.spot, P.white, P.black, P.nose, P.stubble]);
      const fabric = (v, salt, emissive, keep) => {
        v.trim();
        const { x0, y0, z0, nx, ny, nz, cells } = v.box(), counts = new Uint32Array(palette.length + 1), least = 4 * F * F * F;
        for (let i = 0; i < cells.length; i++) counts[cells[i]]++;
        // Which colours weave: worn widely, not the body's own, not glowing.
        const woven = new Uint8Array(counts.length);
        for (let c = 1; c < counts.length; c++) woven[c] = counts[c] >= least && !BODY_COLOURS.has(c - 1) && !(emissive && emissive[c - 1] !== undefined) ? 1 : 0;
        for (let x = 0, i = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++, i++) {
          const stored = cells[i];
          if (!woven[stored] || keep && keep(x + x0, y + y0, z + z0)) continue;
          const m = grainMix(x + x0, y + y0, z + z0, salt);
          if (m < 70) cells[i] = weave(stored - 1, true) + 1;
          else if (m >= 975) cells[i] = weave(stored - 1, false) + 1;
        }
        return v;
      };
      // The head rounds at the back, over its crown and under it, but its face (the front plane and all before it,
      // from the brow down: eyes, nose, mouth, beard and paint) keeps every cell, so no face changes.
      const faceKeep = (x, y, z) => z >= 5 * F && y < 6 * F;
      const HEAD_EDGES = [...upEdges(half(4), half(3)), ...rimEdges(1, half(4), half(4), half(3)), ...rimEdges(-1, half(2), half(3), half(2))];
      const roundHead = (v) => fabric(rounded(upscaled(v), HEAD_EDGES, faceKeep), 900, k.headEmissive, faceKeep);
      // Each authored head is rounded once and copied for each use. The closed eyes are the open head with its eye
      // cells closed (they lie on the face, which rounding and weave leave alone), and the face button the open head cut
      // to the portrait's bounds.
      const roundedHeads = new Map();
      const roundedOf = (src) => {
        let r = roundedHeads.get(src);
        if (!r) {
          if (src === closedVox) {
            r = roundedOf(headVox).clone();
            for (const [x, y] of eyeCells) {
              const c = closedVox.get(x, y, 5);
              for (let fx = x * F; fx < x * F + F; fx++) for (let fy = y * F; fy < y * F + F; fy++) for (let fz = 5 * F; fz < 6 * F; fz++) {
                if (r.has(fx, fy, fz)) r.set(fx, fy, fz, c);
              }
            }
          } else r = roundHead(src);
          roundedHeads.set(src, r);
        }
        return r;
      };
      const head = (geo, part) => once(geo, part, (bake) => {
        const v = roundedOf(bake.v).clone();
        if (dress.refine) dress.refine(k, part, v);
        return fineBake(v, bake.origin, bake.emissive);
      });
      // The face button is the same rounded head, cut to the portrait's bounds.
      const portrait = (geo) => once(geo, "portrait", (bake) => {
        const full = roundedOf(headVox), v = makeFineVox();
        const lo = portraitMin.map((n) => n * F), hi = portraitMax.map((n) => n * F + F - 1);
        full.each((x, y, z, c) => {
          if (x >= lo[0] && x <= hi[0] && y >= lo[1] && y <= hi[1] && z >= lo[2] && z <= hi[2]) v.set(x, y, z, c);
        });
        if (dress.refine) dress.refine(k, "portrait", v);
        return fineBake(v, bake.origin, bake.emissive);
      });
      // The torso, TORSO_RISE taller than it was authored, in proportion: its hip band two units tall, not three, and
      // its chest the longer for it (`TORSO_FROM`, a new height's authored one, in units), easing out into a full chest
      // (`SIDE`, how far its sides move; a slim build's waist comes in over the belt first, the others' keeps its width),
      // deeper before (`DEEP`) and shaped behind (`BACK`), which runs out under each arm's shoulder its whole height (`REACH`, how far
      // short of the arm's middle it stops) so the shoulder sits in the torso. Its hip band fits the body over the thighs
      // and slopes in to the waist (`BAND_IN`, a slim build's the more), and
      // the loincloth is a wrap close round them, a panel before and behind and a shorter one down each hip, in place of
      // the authored flaps. `TORSO_KNOTS` maps an authored height on the torso to its new one, for what a hook hung there.
      const TORSO_KNOTS = [[0, 0], [3, 2], [4, 3], [8, 8 + TORSO_RISE]];
      const TORSO_FROM = TORSO_KNOTS.map(([a, b]) => [b, a]);
      // A slim build's waist comes in over the belt; the others' lower torso keeps its width up into the chest.
      const SIDE = traits.slim ? [[2.95, 0], [3.05, -0.5], [4.25, -0.5], [4.75, 0], [5.1, 0.5], [9, 0.5]] : [[4.75, 0], [5.1, 0.5], [9, 0.5]];
      const REACH = [[4.25, 3.5], [4.75, 2.9], [5.25, 2.35], [5.75, 1.95], [6.5, 1.65], [7.5, 1.5], [9, 1.5]];
      const DEEP = [[4.5, 0], [5, 0.5], [8.5, 0.5], [9, 0.25]];
      // The back, by how far it stands out past the authored torso, in units up it: rising a little from the waist and
      // level from there to the top, smooth across, so no ledge or bump shows on it.
      const BACK = [[4.25, 0], [5.5, 0.15], [9, 0.15]];
      const BAND_UNITS = 2, BAND_IN = traits.slim ? [[1, 0, 0], [1.25, 0.1, 0], [2, 0.8, 0.5]] : [[1, 0, 0], [2, 0.4, 0.5]], WRAP = [2, 2.5, 1.25];
      // The shoulder line keeps nearly square into the shoulders (its top's side edges barely rounded), so the upper back
      // meets each deltoid rather than falling away before it.
      const TORSO_EDGES = [...upEdges(half(3), half(4)), ...rimEdges(1, half(1), half(2), half(3)), ...rimEdges(-1, half(2), half(2), half(2))];
      const TORSO_SOFT = [...upEdges(half(1), half(1)), ...rimEdges(1, half(1), half(1), half(1)), ...rimEdges(-1, half(2), half(1), half(1))];
      const CX = 4.5 * F, CZ = 3 * F, at = [0, 0, 0];
      // The run of a row through the torso's middle, along x at depth z (or along z at column x), or null.
      const runX = (v, y, z) => {
        if (!v.has(CX - 1, y, z) || !v.has(CX, y, z)) return null;
        let lo = CX - 1, hi = CX;
        while (v.has(lo - 1, y, z)) lo--;
        while (v.has(hi + 1, y, z)) hi++;
        return [lo, hi];
      };
      const runZ = (v, x, y) => {
        if (!v.has(x, y, CZ - 1) || !v.has(x, y, CZ)) return null;
        let lo = CZ - 1, hi = CZ;
        while (v.has(x, y, lo - 1)) lo--;
        while (v.has(x, y, hi + 1)) hi++;
        return [lo, hi];
      };
      // Where the thighs stand in the torso's fine cells: the outermost column clear of them each side, and the depths
      // just before and behind them.
      const hips = () => {
        const sx = parts.torso.scale.x * fineU, sz = parts.torso.scale.z * fineU, legX = Math.abs(parts.legR.position.x), legZ = parts.legR.position.z - 0.5 * u;
        const xR = Math.ceil(CX - 0.5 + (legX + THIGH[1] * u) / sx);
        return { xL: 2 * CX - 1 - xR, xR, zf: Math.ceil(CZ - 0.5 + (legZ + THIGH[2] * u) / sz), zb: Math.floor(CZ - 0.5 + (legZ - THIGH[2] * u) / sz) };
      };
      const torso = (geo) => once(geo, "torso", (bake) => {
        const old = upscaled(bake.v), ob = old.box(), sx = parts.torso.scale.x, top = (8 + TORSO_RISE) * F;
        const [loinA, loinB] = k.loin || [P.fur, P.spot];
        // In proportion: each new row from its authored one, anything over the authored torso raised.
        const newRows = new Map();
        for (let y = 0; y < top; y++) {
          const from = Math.min(8 * F - 1, Math.floor(profile(TORSO_FROM, (y + 0.5) / F, at)[0] * F));
          if (!newRows.has(from)) newRows.set(from, []);
          newRows.get(from).push(y);
        }
        const rowCache = new Map();
        const rowsFor = (y) => {
          let rows = rowCache.get(y);
          if (!rows) rowCache.set(y, rows = y < 0 ? [y] : y >= 8 * F ? [y + TORSO_RISE * F] : newRows.get(y) || []);
          return rows;
        };
        // Each authored row copied whole into the rows it becomes, in a box from the lowest of them to the highest.
        let yLo = Infinity, yHi = -Infinity;
        for (let y = ob.y0; y < ob.y0 + ob.ny; y++) for (const n of rowsFor(y)) yLo = Math.min(yLo, n), yHi = Math.max(yHi, n);
        const tall = yHi - yLo + 1, slab = tall * ob.nz, raised = new Uint16Array(ob.nx * slab);
        for (let i = 0; i < ob.nx; i++) for (let j = 0; j < ob.ny; j++) {
          const x = i + ob.x0, y = j + ob.y0, rows = rowsFor(y), from = (i * ob.ny + j) * ob.nz, line = ob.cells.subarray(from, from + ob.nz);
          const flaps = y < 0 && y >= -3 * F && x >= 2 * F && x < 7 * F;
          for (let r = 0; r < rows.length; r++) {
            const to = i * slab + (rows[r] - yLo) * ob.nz;
            raised.set(line, to);
            // The authored flaps go; the wrap below takes their place.
            if (flaps) for (let q = 0; q < ob.nz; q++) {
              const z = q + ob.z0, c = line[q] - 1;
              if (line[q] && (z < F || z >= 5 * F) && (c === loinA || c === loinB)) raised[to + q] = 0;
            }
          }
        }
        let filled = 0;
        for (let i = 0; i < raised.length; i++) if (raised[i]) filled++;
        const v = makeFineVox({ box: () => ({ x0: ob.x0, y0: yLo, z0: ob.z0, nx: ob.nx, ny: tall, nz: ob.nz, cells: raised, count: filled }) });
        v.trim();
        // The hip band, refitted to the thighs and sloping in to the waist, and anything a hook built out past it kept
        // against it.
        const { xL, xR, zf, zb } = hips(), band = colourSource(v), bandRows = BAND_UNITS * F;
        const band0 = [];
        v.each((x, y, z) => { if (y >= 0 && y < bandRows) band0.push(x, y, z); });
        for (let i = 0; i < band0.length; i += 3) v.del(band0[i], band0[i + 1], band0[i + 2]);
        for (let y = 0; y < bandRows; y++) {
          profile(BAND_IN, (y + 0.5) / F, at);
          const inX = Math.round(at[0] * F), inZ = Math.round(at[1] * F);
          for (let x = xL + inX; x <= xR - inX; x++) for (let z = zb + inZ; z <= zf; z++) v.set(x, y, z, band(Math.max(0, Math.min(9 * F - 1, x)), y, Math.max(0, Math.min(6 * F - 1, z))));
        }
        old.each((x, y, z, c) => {
          if (x >= 0 && x < 9 * F && z >= 0 && z < 6 * F) return;
          x += x < 0 ? xL : x >= 9 * F ? xR - (9 * F - 1) : 0;
          z += z < 0 ? zb : z >= 6 * F ? zf - (6 * F - 1) : 0;
          const rows = rowsFor(y);
          for (let r = 0; r < rows.length; r++) if (rows[r] >= 0 && rows[r] < bandRows) v.set(x, rows[r], z, c);
        });
        // The chest deeper, the waist in and the chest out, and its sides into the shoulders.
        const reach = [Math.abs(parts.armR.position.x) / sx / fineU, Math.abs(parts.armL.position.x) / sx / fineU];
        // The chest deeper, the back shaped, the waist in and the chest out; the sides go out into the shoulders after
        // the rounding (below).
        for (let y = bandRows; y < top; y++) {
          const yc = (y + 0.5) / F;
          const front = Math.round(profile(DEEP, yc, at)[0] * F), back = Math.round(profile(BACK, yc, at)[0] * F);
          if (front || back) for (let x = 0; x < 9 * F; x++) {
            const run = runZ(v, x, y);
            if (!run || run[1] - run[0] < 2.5 * F) continue;
            const cf = v.get(x, y, run[1]), cb = v.get(x, y, run[0]);
            for (let n = 1; n <= front; n++) v.set(x, y, run[1] + n, cf);
            for (let n = 1; n <= back; n++) v.set(x, y, run[0] - n, cb);
          }
          const by = Math.round(profile(SIDE, yc, at)[0] * F);
          if (by) for (let z = -F; z < 7 * F; z++) {
            const run = runX(v, y, z);
            if (!run || run[1] - run[0] < 4.5 * F) continue;
            const [lo, hi] = run;
            if (by < 0) {
              for (let n = 0; n < -by; n++) { v.del(lo + n, y, z); v.del(hi - n, y, z); }
              continue;
            }
            const cl = v.get(lo, y, z), ch = v.get(hi, y, z);
            for (let n = 1; n <= by; n++) { v.set(lo - n, y, z, cl); v.set(hi + n, y, z, ch); }
          }
        }
        // The wrap: front and back panels clear of the band's rounded corners, the back a little longer over the seat, a
        // shorter one down each hip, each hem a little torn: teeth a grain wide, most a cell or two short, now and then
        // one nicked deeper (`WRAP`, each panel's length in units). Only an Ooga that wore loin flaps gets one: a
        // character whose own torso has trousers, shorts or a suit and no flaps keeps its clothes bare.
        let flapped = false;
        bake.v.each((x, y, z, c) => { if (y < 0 && (c === loinA || c === loinB)) flapped = true; });
        const wrap = (x, y, z) => { if (flapped) v.set(x, y, z, grainMix(x, y, z, 900) < 140 ? loinB : loinA); };
        const hem = (x, z, units) => {
          const m = grainMix(x, 0, z, 811);
          return Math.round(units * F) - (m > 965 ? 3 : m < 150 ? 2 : m < 450 ? 1 : 0);
        };
        for (let x = xL + F; x <= xR - F; x++) {
          for (let y = -1, n = hem(x, zf, WRAP[0]); y >= -n; y--) wrap(x, y, zf);
          for (let y = -1, n = hem(x, zb, WRAP[1]); y >= -n; y--) wrap(x, y, zb);
        }
        for (let z = zb + F; z <= zf - F; z++) for (const x of [xL, xR]) for (let y = -1, n = hem(z, x, WRAP[2]); y >= -n; y--) wrap(x, y, z);
        rounded(v, TORSO_EDGES);
        // Then the upper torso's sides carried out under each shoulder at every depth, so the back and chest meet each
        // deltoid square rather than rounding away before it, and only softened there.
        const reachFrom = Math.floor(REACH[0][0] * F);
        for (let y = reachFrom; y < top; y++) {
          const short = profile(REACH, (y + 0.5) / F, at)[0] * F;
          for (let z = -2 * F; z < 8 * F; z++) {
            const run = runX(v, y, z);
            if (!run || run[1] - run[0] < 4.5 * F) continue;
            const [lo, hi] = run, cl = v.get(lo, y, z), ch = v.get(hi, y, z);
            const toL = Math.ceil(CX - (reach[0] - short) - 0.5), toR = Math.floor(CX + (reach[1] - short) - 0.5);
            for (let x = lo - 1; x >= toL; x--) v.set(x, y, z, cl);
            for (let x = hi + 1; x <= toR; x++) v.set(x, y, z, ch);
          }
        }
        rounded(v, TORSO_SOFT, (x, y) => y < reachFrom);
        {
          v.trim();
          const { x0, y0, z0, nx, ny, nz, cells } = v.box(), skin = P.skin + 1, fur = P.fur + 1;
          for (let x = 0, i = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++, i++) {
            const stored = cells[i];
            if (stored !== skin && stored !== fur) continue;
            const m = grainMix(x + x0, y + y0, z + z0, 300);
            if (stored === skin && m < 30) cells[i] = P.skinDk + 1;
            else if (stored === fur && m < 25) cells[i] = P.spot + 1;
          }
        }
        fabric(v, 300, bake.emissive);
        if (dress.refine) dress.refine(k, "torso", v);
        return fineBake(v, bake.origin, bake.emissive);
      });
      // The arm about its axis, the fist a plain block as Kortik's is, its colours the authored part's.
      const arm = (geo) => once(geo, "arm", (bake) => {
        const src = colourSource(bake.v), v = makeFineVox(null, [-3 * F, 6 * F, -F, 12 * F, -3 * F, 6 * F]), knots = traits.slim ? SLIM_ARM_PROFILE : ARM_PROFILE, A = 1.5;
        for (let y = 0; y < ARM_TOP * F; y++) {
          const yc = (y + 0.5) / F, sy = armSourceY(yc);
          if (yc < FIST_TOP) at[0] = at[1] = FIST_HALF, at[2] = 0;
          else profile(knots, yc, at);
          const [hx, hz, rc] = at;
          // The authored cell under a run of fine ones answers them all.
          let srcX = NaN, srcZ = NaN, colour;
          for (let x = Math.floor((A - hx) * F) - 1; x <= Math.ceil((A + hx) * F); x++) for (let z = Math.floor((A - hz) * F) - 1; z <= Math.ceil((A + hz) * F); z++) {
            const xc = (x + 0.5) / F, zc = (z + 0.5) / F;
            if (!inRound(xc - A, zc - A, hx, hz, rc)) continue;
            const ax = Math.floor(xc), az = Math.floor(zc);
            if (ax !== srcX || az !== srcZ) srcX = ax, srcZ = az, colour = src(ax, sy, az);
            v.set(x, y, z, fineBody(colour, x, y, z, 0));
          }
        }
        layExtras(v, extrasOf(bake.v, PLAIN_ARM), ARM_ROWS_OF, 1.5 * F, 1.5 * F);
        fabric(v, 100, bake.emissive);
        if (dress.refine) dress.refine(k, "arm", v);
        return fineBake(v, bake.origin, bake.emissive);
      });
      // The fist is the hand, as Kortik's is: no fingers on it. The finger nodes stay for the poses and rigs that name
      // them, holding one cell inside the fist where nothing sees it.
      const fingers = (geo) => once(geo, "fingers", (bake) => {
        const v = makeFineVox();
        v.set(0, 0, 0, P.skin);
        if (dress.refine) dress.refine(k, "fingers", v);
        return fineBake(v, { x: -fineU / 2, y: -fineU / 2, z: -fineU / 2 }, bake.emissive);
      });
      // The leg about its axis over the foot, a plain block as Kortik's is, no toes.
      const leg = (geo, side) => once(geo, side < 0 ? "legR" : "legL", (bake) => {
        const old = bake.v, src = colourSource(old), v = makeFineVox(null, [-2 * F, 6 * F, -F, 8 * F, -2 * F, 7 * F]), salt = side < 0 ? 500 : 700, A = 2;
        for (let y = 0; y < LEG_UNITS * F; y++) {
          const yc = (y + 0.5) / F, sy = legSourceY(yc);
          if (yc < FOOT_UNITS) {
            for (let x = FOOT_BOX[0] * F; x < FOOT_BOX[1] * F; x++) for (let z = FOOT_BOX[2] * F; z < FOOT_BOX[3] * F; z++) {
              v.set(x, y, z, fineBody(src(Math.floor((x + 0.5) / F), sy, Math.min(5, Math.floor((z + 0.5) / F * 6 / 5))), x, y, z, salt));
            }
            continue;
          }
          const [hx, hz, rc] = profile(LEG_PROFILE, yc, at);
          let srcX = NaN, srcZ = NaN, colour;
          for (let x = Math.floor((A - hx) * F) - 1; x <= Math.ceil((A + hx) * F); x++) for (let z = Math.floor((A - hz) * F) - 1; z <= Math.ceil((A + hz) * F); z++) {
            const xc = (x + 0.5) / F, zc = (z + 0.5) / F;
            if (!inRound(xc - A, zc - A, hx, hz, rc)) continue;
            const ax = Math.floor(xc), az = Math.min(5, Math.floor(zc));
            if (ax !== srcX || az !== srcZ) srcX = ax, srcZ = az, colour = src(ax, sy, az);
            v.set(x, y, z, fineBody(colour, x, y, z, salt));
          }
        }
        layExtras(v, extrasOf(old, PLAIN_LEG), LEG_ROWS_OF, 2 * F, 2 * F);
        fabric(v, salt, bake.emissive);
        if (dress.refine) dress.refine(k, "leg", v, side);
        return fineBake(v, { x: bake.origin.x, y: -legH, z: bake.origin.z }, bake.emissive);
      });
      // Anything hung on a leg that is not an authored voxel leg keeps up with the longer leg: its foot drops and the
      // rest stretches with the shin.
      const stretched = new Map();
      const stretch = (geo, py = 0) => {
        let out = stretched.get(geo);
        if (!out) {
          if (bakeOf.has(geo)) fill(bakeOf.get(geo));
          out = { ...geo, verts: geo.verts.slice(), voxel: undefined };
          for (let i = 1; i < out.verts.length; i += 3) out.verts[i] = legHeight(out.verts[i] + py, u) - py;
          stretched.set(geo, out);
        }
        return out;
      };
      // The legs stand closer, so the hips need be no wider than the waist and chest carry them.
      parts.legR.position.x += LEGS_IN * u;
      parts.legL.position.x -= LEGS_IN * u;
      // The longer torso lifts the head and the arms, and what a hook hung on the torso or on the root over the hip
      // keeps its place on it: a piece beside an arm (a cub carried on it) rises with the arm, anything else by how far
      // its middle's height moved; one standing before the hip band comes back with the band's front.
      const rise = TORSO_RISE * u, oldFront = 3 * u * parts.torso.scale.z;
      const torsoY = (y) => {
        if (y <= 0) return y;
        for (let i = 1; i < TORSO_KNOTS.length; i++) {
          const [a0, b0] = TORSO_KNOTS[i - 1], [a1, b1] = TORSO_KNOTS[i];
          if (y <= a1 * u) return (b0 + (y / u - a0) * (b1 - b0) / (a1 - a0)) * u;
        }
        return y + rise;
      };
      const span = (node, x0, y0, z0, out) => {
        const px = x0 + node.position.x, py = y0 + node.position.y, pz = z0 + node.position.z;
        if (node.geometry && bakeOf.has(node.geometry)) fill(bakeOf.get(node.geometry));
        if (node.geometry && node.geometry.verts && node.geometry.verts.length) {
          const b = BL.scene.boundsOf(node.geometry), s = node.scale;
          out[0] = Math.min(out[0], px + b.min[0] * s.x); out[1] = Math.max(out[1], px + b.max[0] * s.x);
          out[2] = Math.min(out[2], py + b.min[1] * s.y); out[3] = Math.max(out[3], py + b.max[1] * s.y);
          out[4] = Math.min(out[4], pz + b.min[2] * s.z);
        }
        for (const child of node.children) span(child, px, py, pz, out);
        return out;
      };
      const { zf } = hips(), newFront = ((zf + 1) * fineU - 3 * u) * parts.torso.scale.z;
      const keepOn = (node, frame) => {
        const box = span(node, 0, 0, 0, [Infinity, -Infinity, Infinity, -Infinity, Infinity]);
        // Nothing to move, or a piece that stands on the ground beside its Ooga (a pet at k.legH): it stays there.
        if (box[2] > box[3] || frame === root && box[2] <= -legH + 1.5 * u) return;
        const armX = Math.abs(parts.armL.position.x), c = (box[2] + box[3]) / 2;
        const beside = frame === root && box[3] > 0 && (box[1] > -armX - 2.5 * u && box[0] < -armX + 2.5 * u || box[1] > armX - 2.5 * u && box[0] < armX + 2.5 * u);
        node.position.y += beside ? rise : torsoY(c) - c;
        if (beside || box[4] < oldFront - u) return;
        // One worn on the front keeps to it: over the hip band it comes back with the band's front, and on the chest (a
        // medallion) it comes out with the deeper chest, by as much as that stands out at its new height (`DEEP`).
        const y = torsoY(c) / u;
        if (y >= BAND_UNITS) node.position.z += Math.round(profile(DEEP, y, at)[0] * F) / F * u * (frame === parts.torso ? 1 : parts.torso.scale.z);
        else if (box[2] < 6 * u) node.position.z += newFront - oldFront;
      };
      for (const child of parts.torso.children) keepOn(child, parts.torso);
      for (const child of root.children) {
        if (child !== parts.legR && child !== parts.legL && child !== parts.torso && child !== parts.armR && child !== parts.armL && child !== parts.head && child !== parts.gun) keepOn(child, root);
      }
      parts.head.position.y += rise;
      parts.armR.position.y += rise;
      parts.armL.position.y += rise;
      const previousHead = headOpen;
      // The modelled look: a body modelled from scratch (see hero-body.js) stands in for the refined one: a
      // character's own (`dress.model`), or the regular or slim build wearing what its authored blocks wore. Its head
      // stays its authored blocks unless it models its own.
      if (STYLE === "R" && !dress.model) rewear = (colours) => traits.frame === 2 ? BL.bodyFrameV2.build(k) : BL.heroBody.wear(k, { ...authored, palette: colours, P, loin: k.loin, strap: !traits.slim });
      // The build a character's file draws for (its own), which a worn body (the wardrobe's Body slot) may have changed.
      const ownSlim = traits.wardrobeKey ? BL.characters?.get(traits.name)?.look?.build === "slim" : !!traits.slim, rebuilt = ownSlim !== !!traits.slim || !!traits.bodyShape;
      let wore = null;
      // A copy of what it was handed: a model may merge its own parts into that very object.
      if (STYLE === "R" && dress.model) wearing = () => { const body = BL.heroBody.wear(k, { ...authored, palette, P, loin: k.loin, strap: !traits.slim }); wore = { ...body }; return body; };
      // One with a second colourway is dressed again in it the same way, its own model hook handed the body worn in
      // that palette, so its parts pair one for one (see tint).
      if (STYLE === "R" && dress.model && dress.tint) rewear = (colours) => BL.heroBody.dressed(traits, () => dress.model(k, () => BL.heroBody.wear(k, { ...authored, palette: colours, P, loin: k.loin, strap: !traits.slim })));
      const model = STYLE !== "R" ? null : dress.model ? BL.heroBody.dressed(traits, () => dress.model(k, wearing)) : worn = rewear(palette);
      if (model && dress.model && rewear) worn = model;
      // What its model added to the limbs it was handed (midy-machete's boots and shorts' legs) was drawn for its own
      // build's limbs: it is fitted to the worn build's (`heroBody.refit`).
      // What a male model merged onto the legs it was handed below the knee (Heimdall's toe caps) goes down the longer
      // shin with the boot (hero-body.js `SHIN`); a rebuilt body's `refit` does the same as it fits them.
      if (model && wore && !rebuilt && !traits.slim) {
        const done = new Set();
        for (const key of ["leg", "legL"]) {
          const g = model[key], h = wore[key];
          if (!g || !h || g === h || done.has(g) || g.verts.length <= h.verts.length) continue;
          done.add(g);
          for (let i = h.verts.length + 1; i < g.verts.length; i += 3) if (g.verts[i] / u < BL.heroBody.SHIN_BELOW) g.verts[i] -= BL.heroBody.SHIN * u;
        }
      }
      if (model && wore && rebuilt) {
        const mine = { ...traits, slim: ownSlim, bodyShape: undefined };
        BL.heroBody.refit(model, wore, BL.heroBody.dressed(mine, () => BL.heroBody.wear({ ...k, traits: mine }, { ...authored, palette, P, loin: k.loin, strap: !ownSlim })), u, traits.slim ? 0 : BL.heroBody.SHIN);
      }
      // One that draws no head of its own gets the modelled body's head too.
      if (model && !model.headOpen && !(dress.skull || dress.hat || dress.crown || dress.eyes || dress.mark || dress.refine)) Object.assign(model, BL.heroBody.head(k, { palette, P }));
      if (model) {
        parts.torso.geometry = model.torso;
        parts.torso.scale.x = parts.torso.scale.z = 1;
        for (const [key, side] of [["armR", -1], ["armL", 1]]) {
          parts[key].geometry = side < 0 ? model.arm : model.armL || model.arm;
          parts[key].position.x = side * model.armX;
          parts[key].position.y -= model.armDrop || 0;
          // A shorter arm is the rig's arm scaled, with everything on it; what it holds is scaled back to size.
          parts[key].scale.x = parts[key].scale.y = parts[key].scale.z = model.armScale;
        }
        // Its hands are whole hands on the rig's finger nodes, which turn them in toward the body at rest. Each hangs
        // from a forearm of its own, jointed to the upper arm at the elbow (`elbow`: where, the forearm's length to the
        // hand, and its lean at rest), so the hand point stays where the rig has it while the arm bends.
        parts.fingersR.geometry = model.handR;
        parts.fingersL.geometry = model.handL;
        for (const [key, side] of [["armR", -1], ["armL", 1]]) {
          const fingers = parts[side < 0 ? "fingersR" : "fingersL"];
          // The left hand is empty at rest, and hangs by the body's relaxed bend where it has one.
          const bend = side > 0 && model.elbow.relaxed !== undefined ? model.elbow.relaxed : model.elbow.rest;
          const fore = createNode({ position: { x: 0, y: model.elbow.y, z: model.elbow.z }, rotation: { x: -bend, y: 0, z: 0 }, geometry: side < 0 ? model.forearm : model.forearmL || model.forearm });
          parts[side < 0 ? "forearmR" : "forearmL"] = fore;
          addChild(parts[key], fore);
          BL.scene.removeChild(parts[key], fingers);
          addChild(fore, fingers);
          fingers.position.x = fingers.position.z = 0;
          fingers.position.y = -model.elbow.length;
          // What a character hung on the arm to be worn on the forearm (`forearm`: how far down it, 0 at the elbow to
          // 1 at the wrist) rides the forearm from there: its own position is an offset in the forearm's frame.
          // What it hung there to be held in the hand (`hand`) rides the hand, placed in the hand's own frame.
          for (const worn of parts[key].children.slice()) {
            if (worn.forearm === undefined && !worn.hand) continue;
            BL.scene.removeChild(parts[key], worn);
            addChild(worn.hand ? fingers : fore, worn);
            if (!worn.hand) worn.position.y -= worn.forearm * model.elbow.length;
          }
        }
        // What a character stood on the front or the back of the authored trunk (three units out from its middle)
        // stands on the modelled trunk's own front or back at that height, so it lies on the surface. Worn on another
        // build (the wardrobe's Body slot), what it hung on the trunk goes to the same place on that build: its height
        // lined up by the hips, belt and shoulders (`trunk`'s `from`), and a piece at the side (midy-machete's bag) as
        // far out from that build's side as it stood from its own.
        {
          const surface = BL.heroBody.dressed(traits, () => BL.heroBody.trunk(ownSlim)), moved = rebuilt, mine = surface.own;
          for (const laid of parts.torso.children) {
            // The sculpt already fits both the pendant and the lap to its own trunk.
            if (laid.fittedStone || (traits.stoneIdentity && laid === parts.loin)) continue;
            // Where a piece is: its node, or the middle of its mesh where the mesh was drawn away from the node (SatsMason's
            // pockets), so it is moved by where it shows.
            const box = laid.geometry && laid.geometry.verts.length ? BL.scene.boundsOf(laid.geometry) : null, mid = (i) => box ? (box.min[i] + box.max[i]) / 2 * [laid.scale.x, laid.scale.y, laid.scale.z][i] : 0;
            const at = laid.position.y / u, y = moved ? surface.from(at) : at, x = laid.position.x / u, z = laid.position.z / u;
            if (moved) {
              const cA = at + mid(1) / u, cy = surface.from(cA), cx = x + mid(0) / u, cz = z + mid(2) / u;
              laid.position.y += (cy - cA) * u;
              // On the front or the back: within a little of its own build's front or back there.
              const way = cz >= 0 ? 1 : -1, face = (S, h) => way > 0 ? S.front(h) : -S.back(h), onFace = way * cz >= face(mine, cA) - 0.6;
              const out = Math.abs(cx) - mine.side(cA, cz);
              if (!onFace && out > -0.5) laid.position.x += (Math.sign(cx) * (surface.side(cy, cz) + out) - cx) * u;
              // One drawn out on the trunk's front or back in its mesh (the node left at the middle) stands as far past the
              // worn build's front or back, belt and all, as it did past its own.
              if (Math.abs(z) < 2.5 && onFace) laid.position.z += way * (face(surface, cy) + surface.beltOut(cy, way) - face(mine, cA) - mine.beltOut(cA, way)) * u;
            }
            if (Math.abs(z) >= 2.5 && !laid.surface) {
              // On the belt, a piece stands as far out past the worn build's belt as it did past its own.
              const way = Math.sign(z), belt = moved ? surface.beltOut(y, way) - mine.beltOut(at, way) : 0;
              laid.position.z = (z > 0 ? surface.front(y) + z - 3 + belt : surface.back(y) + z + 3 - belt) * u;
            }
          }
        }
        // At rest the right forearm comes up square to the club in its hand, which is gripped at the hand point. A
        // forearm that already leans further than that at rest stays there, and the club leans less to stay
        // square to it, so its butt does not come out of the side of the fist.
        {
          // A rest already turned a quarter about the haft (its `y`) carries its lean as z.
          const lean = clubRest.y ? clubRest.z : clubRest.x, flex = Math.max(model.elbow.rest, Math.min(1.5, Math.PI / 2 - lean));
          parts.forearmR.rotation.x = -flex;
          parts.club.rotation.x = Math.min(lean, Math.PI / 2 - flex);
          // An axe, or any stick held as one, is turned a quarter about its haft: its head ahead, never across.
          if (traits.stoneAxe || clubRest.y) { parts.club.rotation.z = parts.club.rotation.x; parts.club.rotation.x = 0; parts.club.rotation.y = Math.PI / 2; }
          parts.club.position.x = 0;
          parts.club.position.y = model.elbow.y - model.elbow.length * Math.cos(flex);
          parts.club.position.z = model.elbow.z + model.elbow.length * Math.sin(flex);
        }
        elbow = model.elbow;
        back = model.back;
        armScale = model.armScale;
        fist = model.fist;
        parts.club.scale.x = parts.club.scale.y = parts.club.scale.z = 1 / armScale;
        modelled = true;
        // An explicitly authored lower hip is metadata for pose/seat mechanics. The model
        // hook places the root and meshes; do not move any joints or change headOffset here.
        hipOverride = model.hipOverride;
        // Lift the standing root with the longer legs. Pets stay at floor level.
        if (model.frameV2 || !traits.slim) {
          longer = (model.frameV2 ? model.legExtra : BL.heroBody.SHIN) * u;
          root.position.y += longer;
          if (parts.dog && parts.dog.parent === root) parts.dog.position.y -= longer;
        }
        for (const key of ["legR", "legL"]) {
          parts[key].geometry = key === "legL" && model.legL || model.leg;
          // What a character hung on a leg goes down the longer leg with it.
          for (const child of parts[key].children) if (child.geometry) child.geometry = stretch(child.geometry, child.position.y);
        }
        if (model.legX) { parts.legR.position.x = -model.legX; parts.legL.position.x = model.legX; }
        if (model.frameV2) BL.bodyFrameV2.stride(k, model);
        if (model.headOpen) {
          headOpen = model.headOpen; headClosed = model.headClosed || model.headOpen; portraitHead = model.portrait || model.headOpen; parts.head.geometry = headOpen;
          facePending = faceMade(portraitHead);
        }
      }
      if (model && !model.headOpen) {
        // A modelled body that keeps its character's block head keeps it as it was authored, in blocks a unit across
        // (as w-s-bitcoin's apple is), not in the refined body's fine cells. Its face button is the authored one too,
        // whose bake the second colourway's twin is made from.
        facePending = faceMade(portraitHead, bakeOf.get(portraitHead));
      }
      if (!model) {
      headOpen = head(headOpen, "head");
      headClosed = head(headClosed, "closed");
      const authoredPortrait = portraitHead;
      if (bakeOf.has(authoredPortrait)) refinedSources.add(authoredPortrait);
      facePending = () => portrait(authoredPortrait);
      parts.head.geometry = parts.head.geometry === previousHead ? headOpen : head(parts.head.geometry, "head");
      }
      if (!model) {
      parts.torso.geometry = torso(parts.torso.geometry);
      for (const key of ["armR", "armL"]) parts[key].geometry = arm(parts[key].geometry);
      for (const key of ["fingersR", "fingersL"]) parts[key].geometry = fingers(parts[key].geometry);
      for (const [key, side] of [["legR", -1], ["legL", 1]]) {
        const node = parts[key], geo = node.geometry;
        node.geometry = bakeOf.has(geo) ? leg(geo, side) : stretch(geo);
        for (const child of node.children) if (child.geometry) child.geometry = stretch(child.geometry, child.position.y);
      }
      }
      // The rounded heads are not kept: the face button, when it comes, rounds its own again.
      roundedHeads.clear();
    }
    // Every authored bake still shown (a hook's badge, plate or keyboard, or a part the refined body did not draw again)
    // is meshed now; one the refined body replaced everywhere stays empty, since nothing draws it.
    {
      const shown = new Set([headOpen, headClosed]);
      const visit = (node) => {
        if (node.geometry) shown.add(node.geometry);
        for (const child of node.children) visit(child);
      };
      visit(root);
      for (const part of Object.values(parts)) if (part?.children) visit(part);
      for (const bake of bakes) {
        if (shown.has(bake.geo) || !refinedSources.has(bake.geo)) fill(bake);
        else bake.pending = false;
      }
    }
    // A second colourway bakes every voxel part still in use under the alternate
    // palette and pairs each geometry with its twin both ways, so swapping a
    // clone's geometry twice returns it to the colour it was built in.
    let tint = null, tintPalette = null;
    if (dress.tint) {
      const alt = tintPalette = dress.tint(k, palette), live = new Set([headClosed]);
      for (const [c, [dark, light]] of weaves) {
        alt[dark] = alt[c].map((value) => clamp255(value * 0.86));
        alt[light] = alt[c].map((value) => clamp255(value * 1.08));
      }
      const visit = (node) => {
        if (node.geometry) live.add(node.geometry);
        for (const child of node.children) visit(child);
      };
      visit(root);
      tint = new Map();
      for (const bake of bakes) {
        if (!live.has(bake.geo) || tint.has(bake.geo)) continue;
        const twin = voxelGeometry(bake.v, { unit: bake.unit, palette: alt, origin: bake.origin, emissive: bake.emissive, rects: bake.rects });
        tint.set(bake.geo, twin).set(twin, bake.geo);
      }
      // A mesh a hook built itself pairs with the twin it names as `tinted` (a pocket in the second colourway's cloth).
      for (const g of live) if (g.tinted && !tint.has(g)) tint.set(g, g.tinted).set(g.tinted, g);
      // A modelled body is no bake: it is dressed again from the second palette, and its parts paired one for one.
      if (worn) {
        const again = rewear(alt);
        for (const key of ["torso", "arm", "armL", "forearm", "forearmL", "leg", "legL", "handR", "handL"]) {
          const a = worn[key], b = again[key];
          if (a && b && live.has(a) && !tint.has(a)) tint.set(a, b).set(b, a);
        }
      }
    }
    // A reflection keeps characters whatever their size: the renderer's reduced capture otherwise drops small parts.
    const markCharacter = (node) => {
      if (node.geometry) characterGeometry(node.geometry);
      if (node.skins) for (const skin of Object.values(node.skins)) characterGeometry(skin);
      for (const child of node.children) markCharacter(child);
    };
    markCharacter(root);
    for (const weapon of Object.values(skins)) for (const skin of Object.values(weapon)) characterGeometry(skin);
    headOpen.characterPart = headClosed.characterPart = true;
    if (tint) for (const twin of tint.keys()) twin.characterPart = true;
    // Dress hooks and both colourways have finished with every mesh here: each is fixed from now on, and packed. Two
    // stay as they are: one that moves as it is drawn, and the arms each clone welds its own elbows from (ooga-rig.js).
    if (BL.compactGeometry?.enabled) {
      const live = new Set([headOpen, headClosed]);
      const visit = (node) => {
        if (node.geometry) live.add(node.geometry);
        if (node.skins) for (const skin of Object.values(node.skins)) live.add(skin);
        for (const child of node.children) visit(child);
      };
      visit(root);
      for (const weapon of Object.values(skins)) for (const skin of Object.values(weapon)) live.add(skin);
      if (BL.oogaRig?.jointed(parts)) for (const key of ["armR", "armL", "forearmR", "forearmL"]) live.delete(parts[key].geometry);
      if (tint) for (const geo of [...live]) if (tint.has(geo)) live.add(tint.get(geo));
      for (const geo of live) if (geo && geo.faces && !geo.dynamic) BL.compactGeometry.pack(geo, { immutable: true, renderOnly: true, precision: 64 });
    }
    // The fine maps the parts were baked from are done with; the face button bakes its own when it is first asked for,
    // with its twin in the second colourway.
    bakes.length = 0;
    // So are the authored blocks the body was dressed from, which these hold.
    worn = rewear = wearing = null;
    let face = null;
    const faceHead = () => {
      if (!face) {
        face = facePending();
        face.characterPart = true;
        let twin = null;
        if (tint) {
          const bake = bakes[bakes.length - 1];
          twin = voxelGeometry(bake.v, { unit: bake.unit, palette: tintPalette, origin: bake.origin, emissive: bake.emissive, rects: bake.rects });
          twin.characterPart = true;
          tint.set(face, twin).set(twin, face);
        }
        if (BL.compactGeometry?.enabled) for (const geo of twin ? [face, twin] : [face]) BL.compactGeometry.pack(geo, { immutable: true, renderOnly: true, precision: 64 });
        bakes.length = 0;
      }
      return face;
    };
    // A lower hip is only valid when the finished root already stands at that height.
    // Keep the default rig and head offset exactly as before when the hook does not opt in.
    const standardHip = legH + longer;
    if (hipOverride !== undefined && (!Number.isFinite(hipOverride) || hipOverride < 0.05
        || hipOverride > standardHip || !Number.isFinite(root.position.y)
        || Math.abs(root.position.y - hipOverride) > 1e-9)) throw new Error("model.hipOverride must match the authored standing root and be between 0.05 and the standard hip");
    return { root, parts, traits, modelled, elbow, back, armScale, fist, hip: hipOverride === undefined ? standardHip : hipOverride, headOffset: 1.1 * h + legH + longer + TORSO_RISE * u - 5 * u, headOpen, headClosed, get portraitHead() { return faceHead(); }, skins, clubRest, clubCarry, tint, gunHeadBounds: BL.scene.boundsOf(headOpen) };
  };
  // Traits hash from the handle, so one handle always builds the same voxels.
  // Callers get fresh nodes over shared geometry: one build per contributor, GPU records survive a scene swap.
  const cavemen = scopedMap();
  const bareHeads = scopedMap();
  const cloneNode = (node, copies) => {
    const copy = createNode({ ...node, position: { ...node.position }, rotation: { ...node.rotation }, scale: { ...node.scale }, parent: null, children: [], world: new Float32Array(node.world), local: new Float32Array(node.local) });
    if (node.quaternion) copy.quaternion = new Float32Array(node.quaternion);
    copies.set(node, copy);
    TEMPLATE_NODE.set(copy, node);
    for (const child of node.children) addChild(copy, cloneNode(child, copies));
    return copy;
  };
  // Each clone's node is known by the template node it was copied from, so a worn wardrobe (character-wardrobe.js) can
  // find the same node in another build of the same character.
  const TEMPLATE_NODE = new WeakMap();
  // Builds in a worn wardrobe are kept for the `WARDROBE_TEMPLATES` most recently asked for, the oldest let go first: a
  // body still showing one keeps its own meshes, and once nothing does the renderer frees them at housekeeping. Asking
  // again for one let go builds it again.
  const WARDROBE_TEMPLATES = 32, wardrobeRecent = new Set();
  // A smooth head can put glass first, then wax, ahead of matte details.
  // Both counts travel in the character's look, including on older bake readers.
  const headFinish = (body, { headGlossFaces: gloss, headGlassFaces: glass }) => {
    if (!gloss && !glass) return;
    const { headOpen, headClosed } = body;
    if (!headOpen.smooth || !headClosed.smooth) return;
    const limit = Math.min(headOpen.faces.length, headClosed.faces.length);
    if (Number.isInteger(gloss) && gloss > 0 && gloss <= limit) headOpen.glossFaces = headClosed.glossFaces = gloss;
    if (Number.isInteger(glass) && glass > 0 && glass <= limit) headOpen.glassFaces = headClosed.glassFaces = glass;
  };
  const templateFor = (traits, detached = false) => {
    const key = traits.name + (traits.stoneIdentity ? "\0sculpt" : "") + (traits.equipmentBare ? "\0bare-head" : "") + (traits.wardrobeKey ? "\0" + traits.wardrobeKey : "");
    // A baked character is restored, never built: its one template stands for every build of it and its bare heads come
    // with it. Only a worn wardrobe of one made from this page's own code of it (`reproducible`) is built, from that code.
    if (traits.baked && !(traits.wardrobeKey && BL.characterBaked.reproducible(traits))) {
      const name = traits.name + "\0baked";
      let baked = !detached && cavemen.get(name);
      if (!baked) {
        try {
          baked = BL.characterBaked.restore(traits.baked, { ...traits, wardrobeKey: undefined, equipmentBare: undefined });
        } catch (error) {
          if (detached || !BL.characterLive?.failBuild(traits)) throw error;
          return templateFor((BL.contributors || BL.characters).traitsFor(traits.name));
        }
        // Older files embed the shared prop. Refresh just the default once per template, leaving
        // hidden parts, character-specific meshes and alternate skins alone.
        const node = baked.parts.gunBody;
        if (node?.visible && node.geometry && node.geometry === baked.skins.gun.default && !traits.baked.hooks.includes("gear")) {
          node.geometry = baked.skins.gun.default = characterGeometry(gunGeometry(baked.traits.height, GUN_PALETTE));
          BL.compactGeometry?.pack(node.geometry, { immutable: true, renderOnly: true, precision: 64 });
        }
        const look = traits.baked.character.look;
        headFinish(baked, look);
        if (baked.bare) headFinish(baked.bare, look);
        if (!detached) cavemen.set(name, baked);
      }
      return baked;
    }
    let found = !detached && cavemen.get(key);
    if (!found) {
      found = buildCaveman(traits);
      headFinish(found, traits);
      if (detached) {
        found.detached = true;
        return found;
      }
      cavemen.set(key, found);
    }
    if (traits.wardrobeKey) {
      wardrobeRecent.delete(key); wardrobeRecent.add(key);
      for (const old of wardrobeRecent) {
        if (wardrobeRecent.size <= WARDROBE_TEMPLATES) break;
        wardrobeRecent.delete(old); cavemen.delete(old); bareHeads.delete(old.replace("\0bare-head", ""));
      }
    }
    return found;
  };
  // Everything built for a name, worn builds and bare heads too: a player met who has gone (character-live.js).
  const forgetCharacter = (name) => {
    for (const cache of [cavemen, bareHeads]) for (const key of [...cache.keys()]) if (key === name || key.startsWith(name + "\0")) {
      cache.delete(key); wardrobeRecent.delete(key);
    }
  };
  const cloneArticulated = (source, copies = new Map()) => {
    const root = cloneNode(source, copies);
    // A legged companion names its own limbs (`legs`, `tail`); the clone's must be its own nodes, not the template's.
    for (const [node, copy] of copies) {
      if (node.spine) copy.spine = node.spine.map((joint) => copies.get(joint));
      if (node.legs) copy.legs = node.legs.map((leg) => copies.get(leg));
      if (node.tail) copy.tail = copies.get(node.tail);
    }
    return root;
  };
  // Mark joints on the live clone, so a blink, wardrobe swap or bent knee keeps
  // the same fill light. Shared geometry can also appear as a prop elsewhere.
  const markBody = (node, parts) => {
    if (node === parts.club || node === parts.gun || node === parts.snack || node === parts.dog) return;
    node.oogaBody = true;
    for (const child of node.children) markBody(child, parts);
  };
  const caveman = (traits, template) => {
    if (!template) {
      template = templateFor(traits);
      if (traits.baked && !template.baked && !traits.wardrobeKey) traits = template.traits;
    }
    // A baked one is drawn at the height and build it was baked at (a worn height in its owner's repository).
    if (template.baked && (template.traits.height !== traits.height || !!template.traits.slim !== !!traits.slim)) traits = { ...traits, height: template.traits.height, slim: template.traits.slim };
    const copies = new Map(), root = cloneArticulated(template.root, copies), parts = {};
    for (const key of Object.keys(template.parts)) {
      const part = template.parts[key];
      parts[key] = Array.isArray(part) ? part.map((node) => copies.get(node)) : copies.get(part);
    }
    // Moving elbows and cloth belong to this copy, never to its cached template.
    if (parts.loin) BL.oogaRig?.fitSkirt(parts);
    markBody(parts.head, parts); markBody(parts.torso, parts);
    markBody(parts.armR, parts); markBody(parts.armL, parts);
    markBody(parts.legR, parts); markBody(parts.legL, parts);
    const skins = { club: { ...template.skins.club }, gun: { ...template.skins.gun } };
    // The face button's head is the template's, built when first read; a clone swapping colourways may set its own.
    let face;
    return { root, parts, traits, modelled: template.modelled, elbow: template.elbow, back: template.back, armScale: template.armScale, fist: template.fist, hip: template.hip, headOffset: template.headOffset, headOpen: template.headOpen, headClosed: template.headClosed,
      // `template` is the build this clone shows: its own, or the build a worn wardrobe swapped in (character-wardrobe.js).
      template, get portraitHead() { return face === undefined ? this.template.portraitHead : face; }, set portraitHead(geometry) { face = geometry; },
      skins, clubRest: template.clubRest, clubCarry: template.clubCarry, tint: template.tint, gunHeadBounds: template.gunHeadBounds,
      // Only the same character's approved builder runs here; borrowed hats are archived geometry, never hooks.
      // The bare head of the build this clone shows, a worn wardrobe's (its height, its hair) included.
      bareHead() {
        if (this.template.baked) return this.template.bare || { headOpen: this.template.headOpen, headClosed: this.template.headClosed, portraitHead: this.template.portraitHead };
        const worn = this.template.traits, key = traits.name + (worn.stoneIdentity ? "\0sculpt" : "") + (worn.wardrobeKey ? "\0" + worn.wardrobeKey : "");
        let bare = !this.template.detached && bareHeads.get(key);
        if (!bare) {
          // A fresh draw of the character's own hashes: the worn template's build has already spent its `rand`. The
          // roster's, or the cast's where a page has no roster.
          const fresh = (BL.contributors || BL.characters).traitsFor(traits.name);
          // A publication can replace the registry before the old wardrobe
          // comes off. Its hook names describe the new bake. Only the build
          // still on screen has the functions that drew this head.
          const draw = worn.wardrobeKey || fresh.baked !== worn.baked ? worn : fresh;
          const body = buildCaveman({ ...draw, stoneIdentity: worn.stoneIdentity, rand: fresh.rand, equipmentBare: true });
          bare = { headOpen: body.headOpen, headClosed: body.headClosed, portraitHead: body.portraitHead };
          if (!this.template.detached) bareHeads.set(key, bare);
        }
        return bare;
      } };
  };
  // The one plain body every Ooga away from a scene shares, under its own name and traits, so it costs no model until it
  // comes back and has its own built (crew.js `embody`). Never shown.
  const standIn = (traits) => caveman(traits, templateFor((BL.contributors || BL.characters).traitsFor("Ooga stand-in")));
  // A real die: opposite faces sum to seven. Round pip faces sit just above the
  // voxel shell so even the smallest die does not render them as square cells.
  const DIE_PIPS = [[], [[2, 2]], [[1, 1], [3, 3]], [[1, 1], [2, 2], [3, 3]],
    [[1, 1], [1, 3], [3, 1], [3, 3]], [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
    [[1, 1], [1, 2], [1, 3], [3, 1], [3, 2], [3, 3]]];
  // The same die turned six ways, +X, +Y, +Z. The lab's plain die has five up and three in front.
  const DIE_FACES = [[2, 3, 1], [1, 4, 2], [6, 5, 3], [5, 6, 4], [4, 1, 5], [3, 2, 6]];
  const dieFace = (variant, side) => {
    const value = DIE_FACES[(variant ?? 2) % 6][side >> 1];
    return side & 1 ? value : 7 - value;
  };
  const die = ({ size = 0.3, variant = null } = {}) => {
    const n = 5, u = size / n;
    const v = makeVox();
    v.fill(0, n - 1, 0, n - 1, 0, n - 1, 0);
    for (const cx of [0, n - 1]) for (const cy of [0, n - 1]) for (const cz of [0, n - 1]) v.del(cx, cy, cz);
    const dots = geometry(), ink = hexToRgb("#141414"), radius = u * 0.43;
    const pip = (axis, side, a, b) => {
      const ids = [], fixed = side * size * 0.506;
      const ca = (a + 0.5) * u - size / 2, cb = (b + 0.5) * u - size / 2;
      for (let i = 0; i < 12; i++) {
        const angle = i * Math.PI / 6, p = ca + Math.cos(angle) * radius, q = cb + Math.sin(angle) * radius;
        ids.push(axis === 0 ? pushVert(dots, fixed, p, q) : axis === 1 ? pushVert(dots, p, fixed, q) : pushVert(dots, p, q, fixed));
      }
      face(dots, (axis === 1 ? -side : side) < 0 ? ids.reverse() : ids, ink);
    };
    for (let axis = 0; axis < 3; axis++) for (let side = -1; side <= 1; side += 2) {
      const value = dieFace(variant, axis * 2 + (side > 0 ? 1 : 0));
      for (const [a, b] of DIE_PIPS[value]) pip(axis, side, a, b);
    }
    return merge(voxelGeometry(v, { unit: u, palette: [hexToRgb("#f3efe4")], origin: { x: -size / 2, y: -size / 2, z: -size / 2 } }), dots);
  };
  const dieRotationFor = (pips, spin) => ({
    5: { x: 0, y: spin, z: 0 },
    2: { x: Math.PI, y: spin, z: 0 },
    3: { x: -Math.PI / 2, y: 0, z: spin },
    4: { x: Math.PI / 2, y: 0, z: spin },
    6: { x: 0, y: spin, z: Math.PI / 2 },
    1: { x: 0, y: spin, z: -Math.PI / 2 }
  })[pips];
  const playingCard = ({ red = false } = {}) => merge(
    box({ w: 0.26, h: 0.014, d: 0.38, color: "#292929" }),
    box({ w: 0.05, h: 8e-3, d: 0.06, color: "#eeeeee", offset: { x: -0.08, y: 0.01, z: -0.12 } }),
    box({ w: 0.08, h: 8e-3, d: 0.09, color: red ? "#ef7468" : "#eeeeee", offset: { y: 0.01, z: 0.04 } }),
    box({ w: 0.2, h: 8e-3, d: 0.3, color: "#8f231b", offset: { y: -0.01 } })
  );
  const ABACUS_RODS = 3;
  const EARTH_BEADS = 4;
  const BEAD_PITCH = 0.13;
  const DIVIDER_X = 0.2;
  const abacus = () => {
    const frame = "#5c4425";
    const node = createNode();
    const frameGeo = merge(
      box({ w: 0.08, h: 1.3, d: 0.1, color: frame, offset: { x: -0.55, y: 0.65 } }),
      box({ w: 0.08, h: 1.3, d: 0.1, color: frame, offset: { x: 0.55, y: 0.65 } }),
      box({ w: 1.18, h: 0.08, d: 0.1, color: frame, offset: { y: 1.31 } }),
      box({ w: 1.18, h: 0.08, d: 0.1, color: frame, offset: { y: 0.04 } }),
      box({ w: 0.04, h: 1.22, d: 0.08, color: "#3f2e18", offset: { x: DIVIDER_X, y: 0.65 } }),
      ...Array.from({ length: ABACUS_RODS }, (_, rod) => box({ w: 1.02, h: 0.03, d: 0.03, color: "#3a3a3a", offset: { y: 0.34 + rod * 0.34 } }))
    );
    addChild(node, createNode({ geometry: frameGeo }));
    const beadColors = ["#d8892b", "#6f9fca", "#22c55e"];
    const beadGeos = beadColors.map((color) => box({ w: 0.1, h: 0.11, d: 0.09, color }));
    const rods = [];
    for (let rod = 0; rod < ABACUS_RODS; rod++) {
      const y = 0.34 + rod * 0.34;
      const earth = [];
      for (let b = 0; b < EARTH_BEADS; b++) {
        const bead = createNode({ position: { x: -0.46 + b * BEAD_PITCH, y, z: 0 }, geometry: beadGeos[rod] });
        bead.targetX = bead.position.x;
        earth.push(bead);
        addChild(node, bead);
      }
      const heaven = createNode({ position: { x: 0.46, y, z: 0 }, geometry: beadGeos[rod] });
      heaven.targetX = heaven.position.x;
      addChild(node, heaven);
      rods.push({ earth, heaven });
    }
    const setValue = (value) => {
      let v = Math.max(0, Math.min(999, Math.floor(value)));
      for (let rod = 0; rod < ABACUS_RODS; rod++) {
        const digit = v % 10;
        v = Math.floor(v / 10);
        const pushed = digit % 5;
        rods[rod].earth.forEach((bead, b) => {
          const againstDivider = b >= EARTH_BEADS - pushed;
          bead.targetX = againstDivider ? DIVIDER_X - 0.08 - (EARTH_BEADS - 1 - b) * BEAD_PITCH : -0.46 + b * BEAD_PITCH;
        });
        rods[rod].heaven.targetX = digit >= 5 ? DIVIDER_X + 0.09 : 0.46;
      }
    };
    const update = (dt) => {
      for (const { earth, heaven } of rods) {
        for (const bead of earth) bead.position.x = damp(bead.position.x, bead.targetX, 9, dt);
        heaven.position.x = damp(heaven.position.x, heaven.targetX, 9, dt);
      }
    };
    return { node, setValue, update };
  };
  const labRoom = ({ half = 8, wallH = 4.6, bedrollCount = 12 } = {}) => {
    const room = createNode();
    const leds = [];
    const equipment = { racks: [], flasks: [], dice: [], cards: [] };
    const floorGeo = panel({ w: half * 2, h: half * 2, tilesX: 10, tilesY: 10, color: "#26262a", altColor: "#202024" });
    addChild(room, createNode({ rotation: { x: -Math.PI / 2, y: 0, z: 0 }, geometry: floorGeo, depthBias: 1.2 }));
    const gridGeo = geometry();
    const gridRgb = hexToRgb("#2c2c2f");
    for (let i = -half; i <= half; i += 2) {
      const a = pushVert(gridGeo, i, 0.012, -half), b = pushVert(gridGeo, i, 0.012, half);
      gridGeo.lines.push({ i: [a, b], color: gridRgb, emissive: 0.15 });
      const c = pushVert(gridGeo, -half, 0.012, i), d = pushVert(gridGeo, half, 0.012, i);
      gridGeo.lines.push({ i: [c, d], color: gridRgb, emissive: 0.15 });
    }
    gridGeo.lineWidth = 1.2;
    addChild(room, createNode({ geometry: gridGeo, depthBias: 1 }));
    const wallGeo = panel({ w: half * 2, h: wallH, tilesX: 10, tilesY: 3, color: "#232326", altColor: "#212124" });
    const skirtGeo = box({ w: half * 2, h: 0.18, d: 0.06, color: "#2e2e32", offset: { y: 0.09, z: 0.03 } });
    const wallAt = (x, z, ry) => {
      const wall = createNode({ position: { x, y: 0, z }, rotation: { x: 0, y: ry, z: 0 } });
      addChild(wall, createNode({ position: { x: 0, y: wallH / 2, z: 0 }, geometry: wallGeo, depthBias: 1.1 }), createNode({ geometry: skirtGeo }));
      return wall;
    };
    addChild(room, wallAt(0, -half, 0), wallAt(-half, 0, Math.PI / 2), wallAt(half, 0, -Math.PI / 2), wallAt(0, half, Math.PI));
    const ceilingGeo = panel({ w: half * 2, h: half * 2, tilesX: 6, tilesY: 6, color: "#151517", altColor: "#131315" });
    ceilingGeo.castShadow = false;
    addChild(room, createNode({ position: { x: 0, y: wallH, z: 0 }, rotation: { x: Math.PI / 2, y: 0, z: 0 }, geometry: ceilingGeo }));
    const lampGeo = box({ w: 1.6, h: 0.06, d: 0.5, color: "#f1e6c8", emissive: 0.85 });
    lampGeo.castShadow = false;
    for (const [lx, lz] of [[-5, -4], [5, -4], [-5, 4], [5, 4]]) addChild(room, createNode({ position: { x: lx, y: wallH - 0.04, z: lz }, geometry: lampGeo }));
    const hatchFrameGeo = merge(
      box({ w: 1.7, h: 0.1, d: 0.12, color: "#3a3a3e", offset: { z: -0.79 } }),
      box({ w: 1.7, h: 0.1, d: 0.12, color: "#3a3a3e", offset: { z: 0.79 } }),
      box({ w: 0.12, h: 0.1, d: 1.7, color: "#3a3a3e", offset: { x: -0.79 } }),
      box({ w: 0.12, h: 0.1, d: 1.7, color: "#3a3a3e", offset: { x: 0.79 } })
    );
    hatchFrameGeo.castShadow = false;
    const flapGeo = box({ w: 0.72, h: 0.06, d: 1.46, color: "#2a2a2e", offset: { x: 0.36 } });
    flapGeo.castShadow = false;
    const hatch = createNode({ position: { x: 0, y: wallH - 0.06, z: 0 } });
    const flapL = createNode({ position: { x: -0.73, y: 0, z: 0 }, geometry: flapGeo, rotation: { x: 0, y: Math.PI, z: 0 } });
    const flapR = createNode({ position: { x: 0.73, y: 0, z: 0 }, geometry: flapGeo });
    addChild(hatch, createNode({ geometry: hatchFrameGeo }), flapL, flapR);
    addChild(room, hatch);
    const setHatch = (k) => {
      flapL.rotation.z = -k * 1.35;
      flapR.rotation.z = k * 1.35;
    };
    const ledColors = ["#22c55e", "#d8892b", "#6f9fca"];
    const rackGeo = cached(() => {
      const rackParts = [
        box({ w: 1.7, h: 3.1, d: 0.8, color: "#1b1d1f", offset: { y: 1.61 } }),
        box({ w: 1.8, h: 0.1, d: 0.9, color: "#2a2c2f", offset: { y: 3.21 } }),
        box({ w: 1.8, h: 0.12, d: 0.9, color: "#2a2c2f", offset: { y: 0.06 } }),
        box({ w: 0.08, h: 2.95, d: 0.06, color: "#35383b", offset: { x: -0.74, y: 1.61, z: 0.4 } }),
        box({ w: 0.08, h: 2.95, d: 0.06, color: "#35383b", offset: { x: 0.74, y: 1.61, z: 0.4 } })
      ];
      for (let unit = 0; unit < 8; unit++) {
        const uy = 0.42 + unit * 0.34;
        rackParts.push(
          box({ w: 1.36, h: 0.26, d: 0.06, color: unit % 2 ? "#26282b" : "#202224", offset: { y: uy, z: 0.41 } }),
          box({ w: 0.55, h: 0.1, d: 0.02, color: "#0d0e0e", offset: { x: -0.28, y: uy, z: 0.45 } })
        );
      }
      return merge(...rackParts);
    });
    const ledGeos = ledColors.map((color) => box({ w: 0.07, h: 0.05, d: 0.02, color, emissive: 1 }));
    for (let r = 0; r < 3; r++) {
      const rx = -3.4 + r * 3.4;
      const rack = createNode({ position: { x: rx, y: 0, z: -half + 0.6 }, geometry: rackGeo() });
      addChild(room, rack);
      const rackLeds = [];
      for (let unit = 0; unit < 8; unit++) {
        const led = createNode({ position: { x: rx + 0.44, y: 0.45 + unit * 0.34, z: -half + 1.07 }, geometry: ledGeos[(r + unit) % 3] });
        led.ledGeos = ledGeos;
        leds.push(led);
        rackLeds.push(led);
        addChild(room, led);
      }
      equipment.racks.push({ node: rack, leds: rackLeds, index: r });
    }
    const bench = createNode({ position: { x: half - 1.6, y: 0, z: 1.5 } });
    const slab = ({ w, d, h = 0.12, color, sx = 1, sz = 1 }) => merge(
      ...[].concat(...Array.from({ length: sx }, (_, ix) => Array.from({ length: sz }, (_2, iz) => box({
        w: w / sx,
        h,
        d: d / sz,
        color,
        offset: { x: (ix + 0.5) * (w / sx) - w / 2, z: (iz + 0.5) * (d / sz) - d / 2 }
      }))))
    );
    addChild(bench, createNode({ position: { y: 1.02, x: 0, z: 0 }, geometry: slab({ w: 1.3, d: 3.4, color: "#2a2a2d", sz: 6 }) }));
    for (const dz of [-1.5, 1.5]) addChild(bench, createNode({ position: { x: 0, y: 0.5, z: dz }, geometry: box({ w: 1.1, h: 1, d: 0.14, color: "#202022" }) }));
    ["#22c55e", "#6f9fca", "#d8892b"].forEach((liquid, i) => {
      const level = [0.10, 0.17, 0.13][i];
      const flask = createNode({
        position: { x: 0, y: 1.13, z: -0.8 + i * 0.8 },
        geometry: glassVessel({
          liquidProfile: [[0, 0], [0.19, 0.02], [0.20, level], [0, level]],
          glassProfile: [[0.21, 0.02], [0.24, 0.14], [0.23, 0.17], [0.1, 0.34], [0.06, 0.52],
            [0.08, 0.56], [0.055, 0.56], [0.045, 0.52], [0.085, 0.34], [0.205, 0.17], [0.19, 0.02]],
          liquid
        })
      });
      flask.color = liquid;
      attachGlassShell(flask);
      leds.push(flask);
      equipment.flasks.push(flask);
      addChild(bench, flask);
    });
    equipment.bench = bench;
    addChild(room, bench);
    const desk = createNode({ position: { x: -6.8, y: 0, z: -half + 0.75 } });
    addChild(desk, createNode({ position: { x: 0, y: 1, z: 0 }, geometry: slab({ w: 2.2, d: 1, h: 0.1, color: "#2a2a2d", sx: 4, sz: 2 }) }));
    for (const [lx, lz] of [[-1, -0.4], [1, -0.4], [-1, 0.4], [1, 0.4]]) addChild(desk, createNode({ geometry: box({ w: 0.12, h: 0.95, d: 0.12, color: "#1c1c1e", offset: { x: lx, y: 0.475, z: lz } }) }));
    const monitor = createNode({
      position: { x: -0.2, y: 1.05, z: -0.15 },
      geometry: merge(
        box({ w: 0.5, h: 0.05, d: 0.35, color: "#1e2320", offset: { y: 0.025 } }),
        box({ w: 0.08, h: 0.28, d: 0.08, color: "#1e2320", offset: { y: 0.19 } }),
        box({ w: 1.1, h: 0.72, d: 0.08, color: "#1e2320", offset: { y: 0.66 } }),
        box({ w: 0.96, h: 0.58, d: 0.02, color: "#1c4a2c", emissive: 0.9, offset: { y: 0.66, z: 0.045 } })
      )
    });
    leds.push(monitor);
    equipment.monitor = monitor;
    addChild(desk, monitor);
    addChild(desk, createNode({ geometry: box({ w: 0.8, h: 0.05, d: 0.3, color: "#252527", offset: { x: -0.1, y: 1.08, z: 0.28 } }) }));
    const tower = createNode({
      position: { x: 0.85, y: 0, z: 0 },
      geometry: merge(
        box({ w: 0.45, h: 0.85, d: 0.8, color: "#202022", offset: { y: 0.425 } }),
        box({ w: 0.05, h: 0.05, d: 0.02, color: "#22c55e", emissive: 1, offset: { x: 0.12, y: 0.7, z: 0.41 } })
      )
    });
    leds.push(tower);
    equipment.tower = tower;
    addChild(desk, tower);
    addChild(desk, createNode({
      position: { x: -0.2, y: 0, z: 1.1 },
      geometry: merge(box({ w: 0.5, h: 0.08, d: 0.5, color: "#2e2724", offset: { y: 0.55 } }), box({ w: 0.1, h: 0.55, d: 0.1, color: "#1c1c1e", offset: { y: 0.26 } }))
    }));
    equipment.desk = desk;
    addChild(room, desk);
    const cardTable = createNode({ position: { x: 5.2, y: 0, z: 4.4 }, rotation: { x: 0, y: 0.4, z: 0 } });
    addChild(
      cardTable,
      createNode({ position: { x: 0, y: 0.55, z: 0 }, geometry: slab({ w: 1.3, d: 0.9, h: 0.1, color: "#2a2a2d", sx: 3, sz: 2 }) }),
      createNode({ geometry: box({ w: 0.16, h: 0.5, d: 0.16, color: "#1c1c1e", offset: { y: 0.25 } }) })
    );
    const cardGeos = { red: playingCard({ red: true }), black: playingCard({ red: false }) };
    [[-0.35, 0.15, 0.3, false], [-0.05, -0.12, 0.9, true], [0.3, 0.1, 1.6, false]].forEach(([cx, cz, ry, red]) => {
      const card = createNode({ position: { x: cx, y: 0.61, z: cz }, rotation: { x: 0, y: ry, z: 0 }, geometry: cardGeos[red ? "red" : "black"] });
      equipment.cards.push(card);
      addChild(cardTable, card);
    });
    const dieGeos = { small: die({ size: 0.16 }), medium: die({ size: 0.26 }), large: die({ size: 0.4 }) };
    for (const [px, pz, ry] of [[0.42, -0.25, 0.9], [0.16, -0.3, 2.2]]) {
      const d = createNode({ position: { x: px, y: 0.61 + 0.08, z: pz }, rotation: { x: 0, y: ry, z: 0 }, geometry: dieGeos.small });
      d.dieSize = 0.16;
      equipment.dice.push(d);
      addChild(cardTable, d);
    }
    equipment.cardTable = cardTable;
    addChild(room, cardTable);
    const floorDice = [
      createNode({ position: { x: 3.4, y: 0.2, z: 5.3 }, rotation: { x: 0, y: 1.1, z: 0 }, geometry: dieGeos.large }),
      createNode({ position: { x: 4.5, y: 0.13, z: 5.8 }, rotation: { x: 0, y: 2.6, z: 0 }, geometry: dieGeos.medium })
    ];
    floorDice[0].dieSize = 0.4;
    floorDice[1].dieSize = 0.26;
    equipment.dice.push(...floorDice);
    const floorCard = createNode({ position: { x: 4.2, y: 0.02, z: 3.3 }, rotation: { x: 0, y: 2.3, z: 0 }, geometry: cardGeos.red, depthBias: 0.5 });
    equipment.cards.push(floorCard);
    const abacusModel = abacus();
    abacusModel.node.position = { x: half - 0.45, y: 0, z: -3.5 };
    abacusModel.node.rotation = { x: 0, y: -Math.PI / 2, z: 0 };
    equipment.abacus = abacusModel;
    addChild(room, ...floorDice, floorCard, abacusModel.node);
    const strokeFont = {
      O: [[[0.5, 0], [0.12, 0.35], [0.12, 1.05], [0.5, 1.4], [0.88, 1.05], [0.88, 0.35], [0.5, 0]]],
      G: [[[0.88, 1.1], [0.5, 1.4], [0.12, 1.05], [0.12, 0.35], [0.5, 0], [0.88, 0.3], [0.88, 0.65], [0.52, 0.65]]],
      A: [[[0.05, 0], [0.5, 1.4], [0.95, 0]], [[0.28, 0.5], [0.72, 0.5]]],
      B: [[[0.12, 0], [0.12, 1.4]], [[0.12, 1.4], [0.82, 1.12], [0.12, 0.72]], [[0.12, 0.72], [0.92, 0.34], [0.12, 0]]]
    };
    const wob = (n) => Math.sin(n * 12.9898) * 0.045;
    const caveText = "OOGA BOOGA";
    const ls = 0.72, letterW = 0.95, letterGap = 0.32, spaceW = 0.6;
    let cursor = 0;
    const strokes = [];
    let pointIdx = 0;
    for (const ch of caveText) {
      if (ch === " ") {
        cursor += spaceW;
        continue;
      }
      for (const stroke of strokeFont[ch]) {
        strokes.push(stroke.map(([px, py]) => ({ x: cursor + (px * letterW + wob(pointIdx)) * ls, y: (py + wob(pointIdx++ + 57)) * ls, z: 0 })));
      }
      cursor += (letterW + letterGap) * ls;
    }
    const signW = cursor - letterGap * ls;
    const signGeo = merge(...strokes.map((points) => polyline({ points, color: "#e8973a", emissive: 1 })));
    signGeo.lineWidth = 2.6;
    addChild(room, createNode({ position: { x: -signW / 2, y: 3.55, z: -half + 0.25 }, geometry: signGeo }));
    const bedrolls = [];
    const bedrollGeo = merge(box({ w: 1.9, h: 0.09, d: 0.85, color: "#2e2724" }), box({ w: 0.4, h: 0.16, d: 0.6, color: "#40342c", offset: { x: 0.65, y: 0.1 } }));
    for (let i = 0; i < bedrollCount; i++) {
      const x = -half + 1.3 + i % 2 * 2.3;
      const z = -7.6 + Math.floor(i / 2) * 1.6;
      addChild(room, createNode({ position: { x, y: 0.05, z }, geometry: bedrollGeo, depthBias: 0.3 }));
      bedrolls.push({ x, z });
    }
    return { room, leds, bedrolls, equipment, hatch: { node: hatch, set: setHatch } };
  };
  const buildableGeos = [
    cached(() => merge(
      box({ w: 0.8, h: 1.3, d: 0.5, color: "#1b1d1f", offset: { y: 0.65 } }),
      box({ w: 0.86, h: 0.06, d: 0.56, color: "#2a2c2f", offset: { y: 1.33 } }),
      box({ w: 0.6, h: 0.1, d: 0.03, color: "#202224", offset: { y: 0.9, z: 0.26 } }),
      box({ w: 0.6, h: 0.1, d: 0.03, color: "#202224", offset: { y: 0.6, z: 0.26 } }),
      box({ w: 0.06, h: 0.05, d: 0.02, color: "#22c55e", emissive: 1, offset: { x: 0.2, y: 1.05, z: 0.26 } })
    )),
    cached(() => merge(
      box({ w: 0.9, h: 0.7, d: 0.9, color: "#5c4425", offset: { y: 0.35 } }),
      box({ w: 0.96, h: 0.08, d: 0.96, color: "#4c3a20", offset: { y: 0.72 } }),
      box({ w: 0.9, h: 0.08, d: 0.1, color: "#4c3a20", offset: { y: 0.35, z: 0.41 } })
    )),
    cached(() => {
      const geometry = merge(
        box({ w: 0.12, h: 1.1, d: 0.12, color: "#35383b", offset: { y: 0.55 } }),
        box({ w: 0.5, h: 0.5, d: 0.06, color: "#3f4245", offset: { y: 1.2, z: 0.1 } }),
        box({ w: 0.08, h: 0.08, d: 0.06, color: "#d8892b", emissive: 1, offset: { y: 1.2, z: 0.16 } })
      );
      geometry.sightHidden = true;
      return geometry;
    })
  ];
  // ---- the interior kit ---------------------------------------------------------------------------------
  // Timber structure, turned parts, chains and lanterns shared by the cave interiors (the Lightning Factory, Ooga
  // Arcade), in the warm timber and black iron those caves are built of.
  const TAU = Math.PI * 2, mulberry32 = BL.math.mulberry32;
  const TIMBER = "#8a5a32", TIMBER_LT = "#a8703e", TIMBER_DK = "#5c3a1e", IRON_DK = "#2c2e33", STONE_DK = "#3a2f28";
  // A squared beam between two points: braces, rails, chains and cables.
  const beam = (ax, ay, az, bx, by, bz, w, color, emissive = 0) => {
    const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / len, uy = dy / len, uz = dz / len;
    let hx = 0, hy = 1, hz = 0;
    if (Math.abs(uy) > 0.9) { hx = 1; hy = 0; }
    let px = uy * hz - uz * hy, py = uz * hx - ux * hz, pz = ux * hy - uy * hx;
    const pl = Math.hypot(px, py, pz);
    px /= pl; py /= pl; pz /= pl;
    const qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px;
    const geo = geometry(), rgb = hexToRgb(color), r = w / 2, opts = { emissive };
    const ring = (x, y, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, t]) => pushVert(geo, x + (px * s + qx * t) * r, y + (py * s + qy * t) * r, z + (pz * s + qz * t) * r));
    const a = ring(ax, ay, az), b = ring(bx, by, bz);
    for (let i = 0; i < 4; i++) face(geo, [a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]], rgb, opts);
    face(geo, b, rgb, opts);
    face(geo, a.slice().reverse(), rgb, opts);
    return geo;
  };
  // A lathe laid on its side along +z, for pipes, lenses and wheels.
  const forwardLathe = (geo) => {
    const v = geo.verts;
    for (let i = 0; i < v.length; i += 3) { const y = v[i + 1]; v[i + 1] = v[i + 2]; v[i + 2] = y; }
    geo.faces.forEach((f) => f.i.reverse());
    return geo;
  };
  // ---- turned parts -------------------------------------------------------------------------------
  // The machines are turned, like the stethoscope: lathes and tubes shaded smooth, so a glass drum or a pipe
  // reads round instead of faceted. `turn` doubles the profile's sharp corners so rims and caps keep their crease;
  // `shaded` gathers turned parts into one smooth geometry and folds flat ones (boxes, signs) in unsmoothed.
  const turn = (profile, segments, color, emissive = 0) => {
    const points = [];
    profile.forEach((p, i) => {
      points.push(p);
      if (i === 0 || i === profile.length - 1) return;
      const a = profile[i - 1], b = profile[i + 1], ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
      if ((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1) < 0.75) points.push(p);
    });
    return lathe({ profile: points, segments, color, emissive });
  };
  const shadeParts = (g, flat) => {
    g.smooth = true;
    if (flat.length) BL.hubModels.flatInto(g, ...flat);
    return g;
  };
  const shaded = (round, flat = []) => shadeParts(merge(...round), flat);
  const shadedSteps = function* (round, flat, slice) {
    return shadeParts(yield* mergeSteps(round, slice), flat);
  };
  // A ring of round section: `R` to the middle of the tube, `r` its thickness, lying flat about +y.
  const torus = (R, r, color, emissive = 0, segments = 20, sides = 8) => lathe({
    profile: Array.from({ length: sides + 1 }, (_, k) => [R + Math.cos(k / sides * TAU) * r, Math.sin(k / sides * TAU) * r]),
    segments, color, emissive
  });
  // Stands a geometry built round +y at (x, y, z) with that axis turned onto the direction (dx, dy, dz).
  const along = (geo, x, y, z, dx, dy, dz) => {
    const l = Math.hypot(dx, dy, dz) || 1, tx = dx / l, ty = dy / l, tz = dz / l;
    const hx = Math.abs(ty) < 0.9 ? 0 : 1, hy = Math.abs(ty) < 0.9 ? 1 : 0;
    let nx = hy * tz, ny = -hx * tz, nz = hx * ty - hy * tx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx, v = geo.verts;
    for (let i = 0; i < v.length; i += 3) {
      const a = v[i], b = v[i + 1], c = v[i + 2];
      v[i] = x + nx * a + tx * b + bx * c; v[i + 1] = y + ny * a + ty * b + by * c; v[i + 2] = z + nz * a + tz * b + bz * c;
    }
    return geo;
  };
  // A chain from one point to another: oval links of round iron, each a quarter turn from the last.
  const chain = (ax, ay, az, bx, by, bz, size = 0.16, color = IRON_DK) => {
    const len = Math.hypot(bx - ax, by - ay, bz - az), pitch = size * 2.2, n = Math.max(1, Math.round(len / pitch)), out = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, link = forwardLathe(torus(size, size * 0.3, color, 0, 10, 6));
      for (let k = 1; k < link.verts.length; k += 3) link.verts[k] *= 1.55;
      if (i % 2) turnedY(link, Math.PI / 2);
      out.push(along(link, ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, bx - ax, by - ay, bz - az));
    }
    return out;
  };

  // A rail from one point to another on a deck whose top is at y 0, as the concept builds them: square posts with
  // caps every metre and a half, a broad handrail laid flat along the top, a bottom rail and a cross of braces in
  // each bay. `ends` leaves out a post at an end another rail already stands on.
  const railParts = (x0, z0, x1, z1, ends = [true, true]) => {
    const geos = [], len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 1.5)), a = Math.atan2(-(z1 - z0), x1 - x0);
    const at = (t) => [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
    for (let i = 0; i <= n; i++) {
      if (i === 0 && !ends[0] || i === n && !ends[1]) continue;
      const [x, z] = at(i / n);
      geos.push(bevelBox({ w: 0.17, h: 1.06, d: 0.17, color: TIMBER_DK, bevel: 0.03, offset: { x, y: 0.53, z } }));
      geos.push(bevelBox({ w: 0.25, h: 0.08, d: 0.25, color: TIMBER_LT, bevel: 0.02, offset: { x, y: 1.1, z } }));
    }
    geos.push(moved(turnedY(bevelBox({ w: len + 0.12, h: 0.09, d: 0.2, color: TIMBER_LT, bevel: 0.025 }), a), (x0 + x1) / 2, 1.02, (z0 + z1) / 2));
    geos.push(beam(x0, 0.2, z0, x1, 0.2, z1, 0.1, TIMBER));
    for (let i = 0; i < n; i++) {
      const [ax, az] = at(i / n), [bx, bz] = at((i + 1) / n);
      geos.push(beam(ax, 0.25, az, bx, 0.97, bz, 0.055, TIMBER), beam(ax, 0.97, az, bx, 0.25, bz, 0.055, TIMBER));
    }
    return geos;
  };
  // A support column, as the concept props its decks: a stone footing, a square timber post bound with iron straps,
  // and a cap block under the deck, from y0 up to y1 at (x, z).
  const columnParts = (x, z, y0, y1, w = 0.38) => {
    const geos = [
      bevelBox({ w: w + 0.3, h: 0.36, d: w + 0.3, color: STONE_DK, bevel: 0.07, offset: { x, y: y0 + 0.14, z } }),
      bevelBox({ w, h: y1 - y0 - 0.32, d: w, color: TIMBER_DK, bevel: 0.06, offset: { x, y: (y0 + 0.3 + y1 - 0.02) / 2, z } }),
      bevelBox({ w: w + 0.16, h: 0.16, d: w + 0.16, color: TIMBER_LT, bevel: 0.03, offset: { x, y: y1 - 0.08, z } })
    ];
    for (let y = y0 + 1.1; y < y1 - 0.5; y += 1.4) geos.push(bevelBox({ w: w + 0.06, h: 0.08, d: w + 0.06, color: IRON_DK, bevel: 0.015, offset: { x, y, z } }));
    return geos;
  };
  // Where a w by d deck's posts stand, in its frame: under its frame at the corners and every few metres round it.
  const deckGrid = (w, d) => {
    const cols = Math.max(2, Math.round(w / 3.2) + 1), rows = Math.max(2, Math.round(d / 3.2) + 1);
    return { cols, rows, at: (i, j) => [(i / (cols - 1) - 0.5) * (w - 0.4), (j / (rows - 1) - 0.5) * (d - 0.4)] };
  };
  const deckPosts = (w, d) => {
    const { cols, rows, at } = deckGrid(w, d), out = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (i === 0 || i === cols - 1 || j === 0 || j === rows - 1) out.push(at(i, j));
    return out;
  };
  // A plank deck with its top at y 0, a frame of joists round its edge under the planks, posts down to what stands
  // below, and a rail along the named edges ("n" is -z, "s" +z, "w" -x, "e" +x). Posts stand under the frame at the
  // corners and every few metres round it; `drop` is how far down each one reaches, a number or a function of its
  // (x, z) in the deck's frame, and 0 leaves the posts out.
  // The spans a deck's rails run along, in the deck's frame, as `deckParts` stands them: [x0, z0, x1, z1, from, to],
  // `from` and `to` whether a post stands at that end. A rail stands 0.1 in from each of the deck's `rails` edges ("n",
  // "s", "w", "e"), leaving a gap wherever a stair or a bridge lands on its edge, exactly as wide as what arrives, and
  // ending either side of it on a post that the arriving rails share: `cuts` are [x, z, half-width] in the deck's frame,
  // on the rail's line, and a stair's also the way its flight runs off the deck, so it opens only the rail it crosses
  // and as wide as it crosses it. A scene's floor stands its walkers off the same spans.
  const deckRailSpans = (w, d, rails = "", cuts = []) => {
    const spans = [];
    const rail = (x0, z0, x1, z1, ends = [true, true]) => {
      const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, keep = [[0, len]];
      const out = (x0 + x1) * uz - (z0 + z1) * ux > 0 ? 1 : -1, nx = uz * out, nz = -ux * out;
      for (const [cx, cz, width, dx, dz] of cuts) {
        if (Math.abs((cx - x0) * uz - (cz - z0) * ux) > 0.6) continue;
        // A stair's centre line where it crosses this rail's line, and its width along the rail at that slant.
        const along = dx === undefined ? 1 : dx * nx + dz * nz;
        if (along < 0.3) continue;
        const k = dx === undefined ? 0 : -((cx - x0) * nx + (cz - z0) * nz) / along, t = (cx + (dx || 0) * k - x0) * ux + (cz + (dz || 0) * k - z0) * uz, half = width / along;
        if (t < -half || t > len + half) continue;
        for (let i = keep.length - 1; i >= 0; i--) {
          const [a, b] = keep[i];
          if (t + half <= a || t - half >= b) continue;
          keep.splice(i, 1, ...[[a, t - half], [t + half, b]].filter(([p, q]) => q - p > 0.12));
        }
      }
      for (const [a, b] of keep) spans.push([x0 + ux * a, z0 + uz * a, x0 + ux * b, z0 + uz * b, a > 0 || ends[0], b < len || ends[1]]);
    };
    // Corners are shared: the side rails leave out the post the front or back rail already stands there.
    const hw = w / 2 - 0.1, hd = d / 2 - 0.1, north = rails.includes("n"), south = rails.includes("s");
    if (north) rail(-hw, -hd, hw, -hd);
    if (south) rail(-hw, hd, hw, hd);
    if (rails.includes("w")) rail(-hw, -hd, -hw, hd, [!north, !south]);
    if (rails.includes("e")) rail(hw, -hd, hw, hd, [!north, !south]);
    return spans;
  };
  const deckParts = (w, d, drop, rails = "", seed = 1, cuts = []) => {
    const rand = mulberry32(seed), geos = [], across = w >= d;
    const n = Math.max(2, Math.round((across ? d : w) / 0.9));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5, tone = [TIMBER, TIMBER_LT, "#946236"][Math.floor(rand() * 3)];
      geos.push(across
        ? bevelBox({ w: w - 0.04, h: 0.2, d: d / n - 0.05, color: tone, bevel: 0.04, offset: { y: -0.1, z: t * d } })
        : bevelBox({ w: w / n - 0.05, h: 0.2, d: d - 0.04, color: tone, bevel: 0.04, offset: { x: t * w, y: -0.1 } }));
    }
    for (const s of [-1, 1]) {
      geos.push(bevelBox({ w, h: 0.34, d: 0.28, color: TIMBER_DK, bevel: 0.05, offset: { y: -0.37, z: s * (d / 2 - 0.2) } }));
      geos.push(bevelBox({ w: 0.28, h: 0.34, d: d - 0.68, color: TIMBER_DK, bevel: 0.05, offset: { x: s * (w / 2 - 0.2), y: -0.37 } }));
    }
    const reach = typeof drop === "function" ? drop : () => drop;
    const { cols, rows, at } = deckGrid(w, d);
    for (const [x, z] of deckPosts(w, d)) {
      const down = reach(x, z);
      if (down < 0.4) continue;
      geos.push(...columnParts(x, z, -down, -0.54));
      // Knee braces from each column up into the frame, toward the deck's middle.
      if (down > 1.6) {
        if (x) geos.push(beam(x, -1.35, z, x - Math.sign(x) * 0.8, -0.56, z, 0.12, TIMBER));
        if (z) geos.push(beam(x, -1.35, z, x, -0.56, z - Math.sign(z) * 0.8, 0.12, TIMBER));
      }
    }
    // Cross braces on the long faces, for the scaffold look, between the corner posts and no deeper than the shorter.
    for (const s of [-1, 1]) {
      const [ax, az] = across ? at(0, s < 0 ? 0 : rows - 1) : at(s < 0 ? 0 : cols - 1, 0), [bx, bz] = across ? at(cols - 1, s < 0 ? 0 : rows - 1) : at(s < 0 ? 0 : cols - 1, rows - 1);
      const depth = Math.min(reach(ax, az), reach(bx, bz), 4.5);
      if (depth > 1.5) geos.push(beam(ax, -depth + 0.3, az, bx, -0.6, bz, 0.16, TIMBER), beam(ax, -0.6, az, bx, -depth + 0.3, bz, 0.16, TIMBER));
    }
    for (const [x0, z0, x1, z1, a, b] of deckRailSpans(w, d, rails, cuts)) geos.push(...railParts(x0, z0, x1, z1, [a, b]));
    return geos;
  };
  // A stepped flight's treads (`stairParts`' `stepped`): one fewer than its risers, each riser near STEP_RISER high.
  // Tread i (0 to n - 1) runs from i / n to (i + 1) / n of the way along, its top (i + 1) / (n + 1) of the way up, so a
  // scene's floor can stand walkers on the very treads drawn.
  const STEP_RISER = 0.3;
  const stairTreads = (rise) => Math.max(2, Math.round(rise / STEP_RISER) - 1);
  // A flight of steps from (ax, ay, az) up to (bx, by, bz), `w` wide. An end on a deck's rail leaves out its posts,
  // since the rail's own end posts stand there (`posts` [foot, head]). Its treads are rungs across it, or, `stepped`,
  // deep plank treads at `stairTreads`' heights with a riser board under each one's front.
  const stairParts = (ax, ay, az, bx, by, bz, w = 1.6, posts = [true, true], stepped = false) => {
    const geos = [], rise = by - ay, steps = Math.max(3, Math.round(rise / 0.32)), len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len, uz = (bz - az) / len, px = -uz, pz = ux;
    for (const s of [-1, 1]) geos.push(beam(ax + px * s * w / 2, ay, az + pz * s * w / 2, bx + px * s * w / 2, by, bz + pz * s * w / 2, 0.22, TIMBER_DK));
    if (stepped) {
      const n = stairTreads(rise), run = len / n, yaw = Math.atan2(ux, uz);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, top = ay + rise * (i + 1) / (n + 1), up = rise / (n + 1);
        geos.push(moved(turnedY(bevelBox({ w: w - 0.06, h: 0.08, d: run - 0.03, color: i % 2 ? TIMBER : TIMBER_LT, bevel: 0.02 }), yaw), x, top - 0.04, z));
        const fx = ax + (bx - ax) * i / n + ux * 0.03, fz = az + (bz - az) * i / n + uz * 0.03;
        geos.push(moved(turnedY(box({ w: w - 0.1, h: up - 0.08, d: 0.04, color: TIMBER_DK }), yaw), fx, top - 0.08 - (up - 0.08) / 2, fz));
      }
    } else for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ay + rise * t;
      geos.push(beam(x - px * w / 2, y + 0.06, z - pz * w / 2, x + px * w / 2, y + 0.06, z + pz * w / 2, 0.14, i % 2 ? TIMBER : TIMBER_LT));
    }
    // A handrail up each side on capped posts, and a middle rail.
    for (const s of [-1, 1]) {
      const sx = px * s * (w / 2 + 0.05), sz = pz * s * (w / 2 + 0.05), n = Math.max(2, Math.round(len / 1.6) + 1);
      for (let i = 0; i < n; i++) {
        if (i === 0 && !posts[0] || i === n - 1 && !posts[1]) continue;
        const t = i / (n - 1), x = ax + (bx - ax) * t + sx, z = az + (bz - az) * t + sz, y = ay + rise * t;
        geos.push(bevelBox({ w: 0.15, h: 1.02, d: 0.15, color: TIMBER_DK, bevel: 0.03, offset: { x, y: y + 0.5, z } }), bevelBox({ w: 0.22, h: 0.07, d: 0.22, color: TIMBER_LT, bevel: 0.02, offset: { x, y: y + 1.05, z } }));
      }
      geos.push(beam(ax + sx, ay + 1, az + sz, bx + sx, by + 1, bz + sz, 0.13, TIMBER_LT), beam(ax + sx, ay + 0.55, az + sz, bx + sx, by + 0.55, bz + sz, 0.08, TIMBER));
    }
    return geos;
  };

  // The concept's lanterns: a square lantern of warm glass in a black iron frame, iron posts at its corners and a
  // cross of glazing bars on each face, a flat foot, a peaked cap and a ring to hang it by, `s` times the size of one
  // 0.84 m tall with its foot at the origin. The glass is its own list, lit; `tint` colours it, and `grid` false
  // leaves the faces clear for a sign.
  const LANTERN_GLASS = "#ffc860";
  const lanternParts = (s, x, y, z, frame, glass, tint = LANTERN_GLASS, grid = true) => {
    const W = 0.34 * s, lo = 0.08 * s, hi = 0.52 * s, mid = y + (lo + hi) / 2, tall = hi - lo;
    frame.push(box({ w: W + 0.08 * s, h: 0.07 * s, d: W + 0.08 * s, color: IRON_DK, offset: { x, y: y + 0.035 * s, z } }));
    frame.push(moved(turnedY(lathe({ profile: [[0.3, 0.5], [0.3, 0.56], [0.14, 0.72], [0.05, 0.76], [0, 0.77]].map(([r, h]) => [r * s, h * s]), segments: 4, color: IRON_DK }), Math.PI / 4), x, y, z));
    frame.push(moved(forwardLathe(torus(0.06 * s, 0.014 * s, IRON_DK, 0, 10, 5)), x, y + 0.84 * s, z));
    for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) frame.push(box({ w: 0.05 * s, h: tall + 0.03 * s, d: 0.05 * s, color: IRON_DK, offset: { x: x + cx * W / 2, y: mid, z: z + cz * W / 2 } }));
    if (grid) for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const fx = x + nx * (W / 2 + 0.006), fz = z + nz * (W / 2 + 0.006), thin = 0.012;
      frame.push(box({ w: nz ? 0.03 * s : thin, h: tall, d: nx ? 0.03 * s : thin, color: IRON_DK, offset: { x: fx, y: mid, z: fz } }));
      frame.push(box({ w: nz ? W : thin, h: 0.03 * s, d: nx ? W : thin, color: IRON_DK, offset: { x: fx, y: mid, z: fz } }));
    }
    glass.push(box({ w: W, h: tall, d: W, color: tint, emissive: 1, offset: { x, y: mid, z } }));
  };
  // A base mesh owns its foliage alternatives. Collision and scene nodes keep the original mesh; only the
  // WebGL collector selects one of these render meshes. Canvas continues drawing that original source.
  // Flat distant silhouettes are optional for low, rounded plants that expose the crossed planes.
  const foliageLods = (high, coarse, flatFar = true) => {
    const medium = { ...high, ...coarse, collisionGeometry: high.collisionGeometry };
    let far = medium;
    if (flatFar) {
      const b = BL.scene.boundsOf(high), lo = Array.from(b.min), hi = Array.from(b.max), c = b.center;
      far = { verts: [], faces: [], lines: [], sway: high.sway, foliageVisibility: false, castShadow: high.castShadow };
      const planes = [
        [lo[0], lo[1], c[2], hi[0], lo[1], c[2], hi[0], hi[1], c[2], lo[0], hi[1], c[2]],
        [c[0], lo[1], lo[2], c[0], lo[1], hi[2], c[0], hi[1], hi[2], c[0], hi[1], lo[2]],
        [lo[0], c[1], lo[2], hi[0], c[1], lo[2], hi[0], c[1], hi[2], lo[0], c[1], hi[2]]
      ];
      for (const plane of planes) {
        const first = far.verts.length / 3;
        far.verts.push(...plane);
        far.faces.push({ i: [first, first + 1, first + 2, first + 3], color: [255, 255, 255], emissive: 0 },
          { i: [first, first + 3, first + 2, first + 1], color: [255, 255, 255], emissive: 0 });
      }
      // Three orthographic silhouettes share one small atlas; normal axes select their own UV rectangle.
      // Rasterization is deferred until a far record is first prepared, keeping geometry-only builders DOM-free.
      far.imageSurface = { canvas: null, version: 1, atlas: true, atlasMin: lo, atlasMax: hi, source: medium,
        rect: [lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1]], background: [0, 0, 0] };
    }
    high.foliageLods = { owner: high, medium, far };
    if (BL.compactGeometry?.enabled) {
      // These final render meshes are immutable; the separate walking shell stays in its original form.
      // Keep authored double coordinates exactly so averaged normals and outline planes stay identical.
      for (const geometry of [high, medium, far]) BL.compactGeometry.pack(geometry, { immutable: true, renderOnly: true, precision: 64 });
    }
    return high;
  };
  const paintFoliageAtlas = (surface) => {
    if (surface.canvas) return surface.canvas;
    const tile = 128, canvas = document.createElement("canvas"), geo = surface.source;
    canvas.width = tile * 3; canvas.height = tile;
    const ctx = canvas.getContext("2d"), order = new Uint32Array(geo.faces.length), depths = new Float32Array(geo.faces.length);
    const cursor = BL.compactGeometry?.storageOf(geo) ? BL.compactGeometry.createCursor(geo) : null;
    const faceAt = index => cursor ? BL.compactGeometry.readFace(geo, index, cursor) : geo.faces[index];
    const lo = surface.atlasMin, hi = surface.atlasMax, axes = [[0, 1, 2], [2, 1, 0], [0, 2, 1]];
    for (let view = 0; view < 3; view++) {
      const [u, v, depth] = axes[view], sx = (tile - 2) / Math.max(1e-6, hi[u] - lo[u]), sy = (tile - 2) / Math.max(1e-6, hi[v] - lo[v]);
      for (let i = 0; i < geo.faces.length; i++) {
        const ids = faceAt(i).i;
        let sum = 0; for (let k = 0; k < ids.length; k++) sum += geo.verts[ids[k] * 3 + depth];
        order[i] = i; depths[i] = sum / ids.length;
      }
      order.sort((a, b) => depths[a] - depths[b]);
      ctx.save(); ctx.beginPath(); ctx.rect(view * tile + 1, 1, tile - 2, tile - 2); ctx.clip();
      for (let n = 0; n < order.length; n++) {
        const face = faceAt(order[n]), color = face.color;
        ctx.beginPath();
        for (let i = 0; i < face.i.length; i++) {
          const at = face.i[i] * 3, x = view * tile + 1 + (geo.verts[at + u] - lo[u]) * sx, y = 1 + (hi[v] - geo.verts[at + v]) * sy;
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        }
        ctx.closePath(); ctx.fillStyle = `rgb(${color[0]},${color[1]},${color[2]})`; ctx.fill();
      }
      ctx.restore();
    }
    surface.canvas = canvas; surface.source = null;
    return canvas;
  };
  // Expand liveness once per ownership walk, including hidden alternatives and a retained hub's meshes.
  const addLods = (set) => {
    for (const geo of set) if (geo.foliageLods?.owner === geo) { set.add(geo.foliageLods.medium); set.add(geo.foliageLods.far); }
    return set;
  };
  // A body whose head is at least DEEP_BODY of its height deep, front to back, is mostly head, as a round fruit is:
  // seats sit it forward of their backs, lift it to the counters it eats at and pose its short arms to their handles.
  // The cast's deepest other head is 0.69 of its height. Measured once a build; a wardrobe swap is a new build.
  const DEEP_BODY = 0.8, deepBodies = new WeakMap();
  const deepBody = (cave) => {
    const t = cave.template;
    let deep = deepBodies.get(t);
    if (deep === undefined) {
      const b = cave.gunHeadBounds;
      deep = (b.max[2] - b.min[2]) * t.parts.head.scale.z >= DEEP_BODY * cave.traits.height;
      deepBodies.set(t, deep);
    }
    return deep;
  };
  BL.models = { packed, deepBody, cloneArticulated, STYLE, GUN_BANANA_SCALE, BODY, characterGeometry, foliageLods, paintFoliageAtlas, addLods, beam, forwardLathe, turn, shaded, shadedSteps, torus, along, chain, railParts, columnParts, deckGrid, deckPosts, deckParts, deckRailSpans, stairParts, stairTreads, lanternParts, LANTERN_GLASS, geometry, pushVert, face, cutCylinder, voxCoords, box, bevelBox, panel, lathe, glassVessel, attachGlassShell, tube, ring, polyline, merge, mergeSteps, forward, moved, turnedX, turnedY, turnedZ, prism, cached, cachedSteps, variants, scopedMap, painted, track, scope, setScope, withScope, release, assertReleased, noShadow, makeVox, voxelGeometry, voxelGeometrySteps, voxelFaces, banana, bananaGeometry, bananaTileGeometry, bananaPileCoreGeometry, bananaPileRadiusScale, bananaPileHeightOffset, BANANA_AMMO_SCALE, BANANA_PILE_PROFILE, particleGeometry, spareMagazine, caveman, standIn, QUAD_GAIT, poseQuadruped, templateFor, forgetBaked: (name) => cavemen.delete(name + "\0baked"), forgetCharacter, templateNode: (node) => TEMPLATE_NODE.get(node) || null, CLUB_PALETTE, GOLD_CLUB_PALETTE, labRoom, buildableGeos, die, dieFace, dieRotationFor };
})();

// Opt-in authoring primitives. The legacy held props and rounded hand geometry
// preserve their reviewed historical behavior; existing characters do not use
// them unless their own builder explicitly selects these hooks. Keep reusable
// authoring code in OBL and leave character-specific shape profiles in builders.
(() => {
  "use strict";
  const BL = window.BL;
  const props = (() => {
    "use strict";
    const BL = window.BL;
    const { box, lathe, merge } = BL.models;
    const { createNode, addChild } = BL.scene;
    const cigaretteGeometry = (h) => merge(
      box({ w: 0.035 * h, h: 0.035 * h, d: 0.26 * h, color: "#f3efe4", offset: { z: 0.13 * h } }),
      box({ w: 0.037 * h, h: 0.037 * h, d: 0.06 * h, color: "#c78b42", offset: { z: 0.29 * h } }),
      box({ w: 0.04 * h, h: 0.04 * h, d: 0.025 * h, color: "#e35b2d", emissive: 0.7, offset: { z: 0.34 * h } })
    );
    const energyCanCache = BL.models.scopedMap();
    const rememberCan = (key, geo) => {
      if (energyCanCache.size >= 32) energyCanCache.delete(energyCanCache.keys().next().value);
      energyCanCache.set(key, geo);
    };
    const energyCanGeometry = (h) => {
      const key = `${h}`;
      let geo = energyCanCache.get(key);
      if (!geo) {
        geo = merge(
          lathe({ profile: [[0.075 * h, -0.18 * h], [0.088 * h, -0.14 * h], [0.088 * h, 0.14 * h], [0.075 * h, 0.18 * h]], segments: 10, color: "#c9ccd2" }),
          box({ w: 0.12 * h, h: 0.3 * h, d: 0.014 * h, color: "#2458a6", offset: { z: 0.086 * h } }),
          box({ w: 0.014 * h, h: 0.3 * h, d: 0.12 * h, color: "#2458a6", offset: { x: 0.086 * h } }),
          box({ w: 0.11 * h, h: 0.028 * h, d: 0.018 * h, color: "#d32f2f", offset: { y: 0.035 * h, z: 0.096 * h } }),
          box({ w: 0.055 * h, h: 0.045 * h, d: 0.02 * h, color: "#e23d32", offset: { y: -0.045 * h, z: 0.098 * h } }),
          lathe({ profile: [[0.072 * h, 0.18 * h], [0.065 * h, 0.195 * h], [0, 0.195 * h]], segments: 10, color: "#c9ccd2" }),
          box({ w: 0.055 * h, h: 0.008 * h, d: 0.025 * h, color: "#5f6670", offset: { y: 0.202 * h } })
        );
        rememberCan(key, geo);
      }
      return geo;
    };
    const wrappedCanGeometry = (h) => {
      const key = `wrapped/${h}`;
      let geo = energyCanCache.get(key);
      if (geo) return geo;
      const H = BL.heroBody, N = 12, TAU = Math.PI * 2;
      const silver = "#c9ccd2", rim = "#a9adb5", blue = "#2458a6", navy = "#1b4585";
      const red = "#d32f2f", yellow = "#ffd23f";
      const IN = 0.034;
      const at = (i, r, y) => { const a = (i - 0.5) / N * TAU; return [(Math.sin(a) * r + IN) * h, y * h, Math.cos(a) * r * h]; };
      const near = (i) => Math.min(i, N - i);
      const LEVELS = [[-0.18, 0.074], [-0.15, 0.088], [-0.13, 0.088], [-0.075, 0.088], [-0.025, 0.088], [0.015, 0.088], [0.05, 0.088], [0.13, 0.088], [0.15, 0.088], [0.18, 0.074], [0.192, 0.066]];
      const PAINT = [() => rim, () => silver, () => blue, (i) => near(i) < 1 ? yellow : near(i) < 2 ? red : blue, () => navy, (i) => near(i) < 3 ? red : blue, () => blue, () => silver, () => rim, () => silver];
      geo = BL.models.geometry();
      for (let b = 0; b + 1 < LEVELS.length; b++) for (let i = 0; i < N; i++) {
        const [y0, r0] = LEVELS[b], [y1, r1] = LEVELS[b + 1], a = (i / N) * TAU;
        H.poly(geo, [at(i, r0, y0), at(i + 1, r0, y0), at(i + 1, r1, y1), at(i, r1, y1)], PAINT[b](i), [Math.sin(a), 0, Math.cos(a)]);
      }
      const last = LEVELS[LEVELS.length - 1], first = LEVELS[0];
      H.poly(geo, Array.from({ length: N }, (_, i) => at(i, last[1], last[0])), rim, [0, 1, 0]);
      H.poly(geo, Array.from({ length: N }, (_, i) => at(i, first[1], first[0])), rim, [0, -1, 0]);
      geo = merge(geo, box({ w: 0.05 * h, h: 0.008 * h, d: 0.024 * h, color: "#5f6670", offset: { x: IN * h, y: 0.196 * h, z: 0.02 * h } }));
      rememberCan(key, geo);
      return geo;
    };
    const modelled = () => BL.models.STYLE === "R";
    return Object.freeze({
      cigaretteGeometry, energyCanGeometry, wrappedCanGeometry,
      club: (k) => modelled() ? { default: wrappedCanGeometry(k.h), rest: { x: 0, z: 0 } }
        : { default: energyCanGeometry(k.h), rest: { x: 0, z: 0 } },
      gear(k) {
        const h = k.h, u = k.u;
        if (modelled()) {
          const held = createNode({ position: { x: 0.535 * u, y: -1.02 * u, z: -0.5 * u }, rotation: { x: 2.29, y: 0, z: 0 }, scale: { x: 0.7, y: 0.7, z: 0.7 }, geometry: cigaretteGeometry(h) });
          held.hand = true;
          addChild(k.parts.armL, held);
          return;
        }
        addChild(k.parts.armL, createNode({ position: { x: 0, y: -0.62 * h, z: 0.16 * h }, geometry: cigaretteGeometry(h) }));
      },
    });
  })();
  // Two rounded fingers and one opposed thumb; optional legacy grip offset.
  const roundedThreeDigitHands = (() => {
    "use strict";
    const BL = window.BL, M = BL.models, TAU = Math.PI * 2;
    const rgb = color => typeof color === "string" ? BL.math.hexToRgb(color) : color;
    const mix = (a, b, t) => a + (b - a) * t;
    const cat = (a, b, c, d, t) => .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);

    const skinMesh = () => {
      const g = M.geometry();
      g.smooth = true;
      g.characterPart = true;
      return g;
    };
    const joinRings = (g, rings, color, outward) => {
      for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i < rings[j].length; i++) {
        const next = (i + 1) % rings[j].length;
        const ids = [rings[j][i], rings[j][next], rings[j + 1][next], rings[j + 1][i]];
        const p = ids.map(id => g.verts.slice(id * 3, id * 3 + 3));
        const a = p[1].map((v, k) => v - p[0][k]), b = p[2].map((v, k) => v - p[0][k]);
        const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const middle = [0, 1, 2].map(k => p.reduce((sum, v) => sum + v[k], 0) / 4);
        const out = outward(j, middle);
        if (n.reduce((sum, v, k) => sum + v * out[k], 0) < 0) ids.reverse();
        M.face(g, ids, color);
      }
    };

    // The sleeve enters the original wrist opening. The palm rounds out below it without a cuff or a fourth digit.
    const palm = (g, wrist, color) => {
      const rows = [
        [1.88, wrist[0], wrist[1], 0], [1.22, wrist[0], wrist[1], 0],
        [.94, 1.50, 1.12, -.04], [.52, 1.65, 1.08, -.12],
        [.06, 1.68, .92, -.27], [-.36, 1.52, .66, -.57], [-.65, 1.29, .38, -.83]
      ];
      const rings = rows.map(([y, rx, rz, z]) => Array.from({ length: 20 }, (_, i) => {
        const a = TAU * i / 20, sx = Math.sin(a), sz = Math.cos(a);
        return M.pushVert(g, Math.sign(sx) * Math.pow(Math.abs(sx), .78) * rx, y,
          z + Math.sign(sz) * Math.pow(Math.abs(sz), .78) * rz);
      }));
      joinRings(g, rings, color, (j, p) => [p[0], 0, p[2] - (rows[j][3] + rows[j + 1][3]) / 2]);
      M.face(g, rings[0].slice(), color);
      M.face(g, rings.at(-1).slice().reverse(), color);
    };

    // Shared elliptical rings make each bent finger a single smooth, closed volume.
    const finger = (g, rows, color) => {
      const path = [];
      for (let j = 0; j + 1 < rows.length; j++) for (let step = 0; step < 2; step++) {
        const t = step / 2;
        path.push(rows[j].map((v, k) => cat(rows[Math.max(0, j - 1)][k], v,
          rows[j + 1][k], rows[Math.min(rows.length - 1, j + 2)][k], t)));
      }
      path.push(rows.at(-1));
      const rings = path.map(([x, y, z, rx, r], j) => {
        const p = path[Math.max(0, j - 1)], q = path[Math.min(path.length - 1, j + 1)];
        const dy = q[1] - p[1], dz = q[2] - p[2], length = Math.hypot(dy, dz) || 1;
        const ny = dz / length, nz = -dy / length;
        return Array.from({ length: 12 }, (_, i) => {
          const a = TAU * i / 12;
          return M.pushVert(g, x + Math.cos(a) * rx, y + Math.sin(a) * r * ny, z + Math.sin(a) * r * nz);
        });
      });
      joinRings(g, rings, color, (j, p) => p.map((v, k) => v - (path[j][k] + path[j + 1][k]) / 2));
      M.face(g, rings[0].slice().reverse(), color);
      M.face(g, rings.at(-1).slice(), color);
    };

    // Native thumb stations with rounded rather than bevelled sections. Their grip-side envelope stays native.
    const thumb = (g, side, color, wrist) => {
      const top = 1.18, full = Math.max(.01, top - (1.6 - wrist[0]) / .58);
      const wide = y => y >= top ? wrist[0] : y <= full ? 1.6 : mix(wrist[0], 1.6, (top - y) / (top - full));
      const rows = [
        [wide(1.25) - .4, 1.25, .55, 1, 0, .36, .55],
        [wide(.75) - .25, .75, .70, .95, .3, .58, .66],
        [wide(.2) - .18, .2, .85, .97, -.25, .60, .64],
        [1.52, -.25, 1.08, .8, -.6, .55, .58],
        [1.25, -.55, 1.36, .3, -.95, .50, .52],
        [.8, -.66, 1.46, 0, -1, .47, .47],
        [.25, -.68, 1.44, 0, -1, .44, .43],
        [-.1, -.68, 1.40, 0, -1, .30, .30],
        [-.28, -.68, 1.38, 0, -1, .08, .08]
      ];
      const path = [];
      for (let j = 0; j + 1 < rows.length; j++) for (let step = 0; step < 2; step++)
        path.push(rows[j].map((v, k) => mix(v, rows[j + 1][k], step / 2)));
      path.push(rows.at(-1));
      const rings = path.map(([x, y, z, nx, ny, t, w]) => Array.from({ length: 12 }, (_, i) => {
        const a = TAU * i / 12;
        return M.pushVert(g, side * (x + nx * t * Math.cos(a)), y + ny * t * Math.cos(a), z + w * Math.sin(a));
      }));
      joinRings(g, rings, color, (j, p) => [p[0] - side * (path[j][0] + path[j + 1][0]) / 2,
        p[1] - (path[j][1] + path[j + 1][1]) / 2, p[2] - (path[j][2] + path[j + 1][2]) / 2]);
      M.face(g, side < 0 ? rings[0].slice() : rings[0].slice().reverse(), color);
      M.face(g, side < 0 ? rings.at(-1).slice().reverse() : rings.at(-1).slice(), color);
    };

    const make = (k, baseBody, { cigaretteGripX = 0, fallbackSkin = "#c99a6d" } = {}) => {
      const old = baseBody.handR, verts = old && old.verts;
      if (!verts || !verts.length) throw new Error("Three-digit hands need the native base hand first");
      let top = -Infinity;
      for (let i = 1; i < verts.length; i += 3) top = Math.max(top, verts[i]);
      // Measure the native mesh, so an enclosing arm-scale adjustment cannot move the hand's attachment frame.
      const unit = top / 1.88;
      let wx = 0, wz = 0;
      for (let i = 0; i < verts.length; i += 3) if (Math.abs(verts[i + 1] - top) < unit * .001) {
        wx = Math.max(wx, Math.abs(verts[i] / unit)); wz = Math.max(wz, Math.abs(verts[i + 2] / unit));
      }
      const wrist = [wx || 1.35, wz || 1.30], color = rgb(k.traits.skin || fallbackSkin);
      const cigaretteX = cigaretteGripX * k.u / unit;
      const build = (side, point = false) => {
        const g = skinMesh();
        palm(g, wrist, color);
        for (const sign of [-1, 1]) {
          const x = sign * (side > 0 ? .9 : .82), width = side > 0 ? .64 : .74;
          const points = point && sign === side ? [
            [x, -.50, -.96, width, .34], [x, -.96, -.95, width, .36],
            [x, -1.65, -.89, width * .94, .36], [x, -2.35, -.86, width * .85, .34],
            [x, -2.62, -.86, width * .56, .26], [x, -2.79, -.86, .05, .04]
          ] : [
            [x, -.48, -.96, width, .34], [x, -.83, -.93, width, .34],
            [x, -1.17, -.44, width, .35], [x, -1.22, .13, width, .35],
            [x, -1.02, .58, width, .34], [x, -.72, .76, width, .34],
            [x, -.39, .74, width * .97, .32], [x, -.18, .68, width * .64, .23],
            [x, -.10, .62, .05, .04]
          ];
          // The left fingers part around the cigarette's EXISTING x coordinate. The cigarette itself is untouched.
          if (side > 0 && !point) points.forEach((p, i) => { p[0] += cigaretteX * [0, .35, 1, 1, 1, .9, .8, .7, .65][i]; });
          finger(g, points, color);
        }
        thumb(g, side, color, wrist);
        for (let i = 0; i < g.verts.length; i++) g.verts[i] *= unit;
        return g;
      };
      const handR = build(-1), handL = build(1);
      for (const [g, side] of [[handR, -1], [handL, 1]]) {
        let pointed;
        g.pointing = () => pointed || (pointed = build(side, true));
      }
      // Native palm/span/7-point thumb measurements keep held and slung equipment placement unchanged.
      return { handR, handL, fist: baseBody.fist };
    };
    return make;
  })();
  const primitive = (() => {
    "use strict";
    const BL = window.BL, M = BL.models;
    const TAU = Math.PI * 2;
    const rgb = BL.math.hexToRgb;
    const mix = (a, b, t) => a + (b - a) * t;
    const shade = (color, amount) => rgb(color).map(v => Math.max(0, Math.min(255, Math.round(v * amount))));
    const smooth = (...parts) => { const g = M.merge(...parts); g.smooth = true; return g; };

    // Shared rings produce continuous shading. A tiny deterministic surface variation suggests fleece
    // without alpha textures, external assets, or thousands of loose fur strands.
    function loft(rows, color, { segments = 48, fleece = 0, subdivisions = 3 } = {}) {
      const g = M.geometry(), rings = [], profile = [];
      const cat = (a, b, c, d, t) => .5 * ((2*b) + (-a+c)*t + (2*a-5*b+4*c-d)*t*t + (-a+3*b-3*c+d)*t*t*t);
      for (let j = 0; j < rows.length - 1; j++) for (let step = 0; step < subdivisions; step++) {
        const t = step / subdivisions;
        profile.push(rows[j].map((v, k) => k === 0 ? mix(v, rows[j+1][k], t)
          : cat(rows[Math.max(0,j-1)][k], v, rows[j+1][k], rows[Math.min(rows.length-1,j+2)][k], t)));
      }
      profile.push(rows[rows.length-1]);
      for (let j = 0; j < profile.length; j++) {
        const [y, rx, rz, cz = 0, cx = 0] = profile[j], ring = [];
        for (let i = 0; i < segments; i++) {
          const a = i / segments * TAU;
          const grain = fleece * Math.sin(i*2.39+j*4.13) * Math.sin(Math.PI*j/(profile.length-1));
          ring.push(M.pushVert(g, cx+Math.sin(a)*(Math.max(.0005,rx)+grain), y,
            cz+Math.cos(a)*(Math.max(.0005,rz)+grain)));
        }
        rings.push(ring);
      }
      for (let j = 0; j < rings.length-1; j++) for (let i = 0; i < segments; i++) {
        const next = (i+1)%segments, colorJitter = fleece ? 1 + .014*Math.sin(i*7.31+j*4.27) : 1;
        M.face(g, [rings[j][i],rings[j][next],rings[j+1][next],rings[j+1][i]], shade(color,colorJitter));
      }
      // At most 48 corners, within the baked format's per-face limit.
      M.face(g, rings[0].slice().reverse(), rgb(color));
      M.face(g, rings[rings.length-1].slice(), rgb(color));
      g.smooth = true; return g;
    }

    function ellipsoid(center, radius, color, { segments=28, rings=16, widthBias=0, flatness=1 } = {}) {
      const g = M.geometry(), levels = [];
      const bottom = M.pushVert(g, center[0], center[1]-radius[1], center[2]);
      for (let j=1; j<rings; j++) {
        const lat = -Math.PI/2 + Math.PI*j/rings, y = Math.sin(lat), r = Math.cos(lat), level=[];
        for(let i=0;i<segments;i++) {
          const a=TAU*i/segments;
          level.push(M.pushVert(g,center[0]+radius[0]*Math.sin(a)*r*(1+widthBias*y),
            center[1]+radius[1]*Math.sign(y)*Math.pow(Math.abs(y),flatness),center[2]+radius[2]*Math.cos(a)*r));
        }
        levels.push(level);
      }
      const top=M.pushVert(g,center[0],center[1]+radius[1],center[2]), c=rgb(color);
      for(let i=0;i<segments;i++) {
        const n=(i+1)%segments;
        M.face(g,[bottom,levels[0][n],levels[0][i]],c);
        M.face(g,[levels.at(-1)[i],levels.at(-1)[n],top],c);
      }
      for(let j=0;j<levels.length-1;j++) for(let i=0;i<segments;i++) {
        const n=(i+1)%segments;
        M.face(g,[levels[j][i],levels[j][n],levels[j+1][n],levels[j+1][i]],c);
      }
      g.smooth=true; return g;
    }

    function stroke(path, radius, color, rings=16, segments=10) {
      const tube=M.tube({path,radius:()=>radius,rings,segments,colorFn:()=>color});
      const a=path(0),b=path(1);
      return smooth(tube,
        ellipsoid([a.x,a.y,a.z],[radius,radius,radius],color,{segments:12,rings:8}),
        ellipsoid([b.x,b.y,b.z],[radius,radius,radius],color,{segments:12,rings:8}));
    }
    return Object.freeze({ puppetLoft: loft, puppetEllipsoid: ellipsoid, puppetStroke: stroke, mix, shade, smooth });
  })();
  BL.characterAuthoringHelpers = Object.freeze({
    legacyWrappedCanClub: props.club,
    legacyCigaretteGear: props.gear,
    roundedThreeDigitHands,
    ...primitive
  });
})();
