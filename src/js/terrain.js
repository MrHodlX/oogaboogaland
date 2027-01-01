(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  // Construction checkpoints (see build-tasks.js). They reach it only when sliced, so an unsliced build runs without it.
  const due = (slice, mask) => !!slice && BL.buildTasks.due(slice, mask);
  const pause = function* (slice) { if (slice) yield* BL.buildTasks.pause(slice); };
  const { mulberry32, hexToRgb, clamp } = BL.math;
  // Compact completed terrain positions without rounding collision or sight boundaries.
  // Faces and lines retain their order and metadata; the first exact position owns each index.
  // Positions are matched on their exact 64-bit patterns (so -0 stays apart from 0) in an open-addressed table,
  // instead of a string key per vertex.
  // Builders can be exhausted synchronously or advanced between tasks; only the async path reads the slice clock.
  const finishBuild = (steps) => { let step; do { step = steps.next(); } while (!step.done); return step.value; };
  // Welds the first `count` vertices of `source` in place: the kept ones close up towards its front, never past the one
  // being read. Returns them, and each old vertex's number among them.
  const weldSteps = function* (source, count, slice) {
    if (slice && !slice.until) { slice.work = 0; slice.until = performance.now() + slice.budget; }
    const bits = new Uint32Array(source.buffer), indices = new Uint32Array(count);
    let kept = 0;
    let size = 1;
    while (size < count * 2) { size *= 2; }
    const table = new Int32Array(size).fill(-1), mask = size - 1;
    for (let v = 0; v < count; v++) { if (due(slice, 63)) yield* pause(slice);
      const at = v * 6;
      let hash = 0;
      for (let k = 0; k < 6; k++) { hash = Math.imul(hash ^ bits[at + k], 0x9e3779b1) >>> 0; }
      let slot = (hash ^ hash >>> 15) & mask, index = -1;
      for (;;) {
        const first = table[slot];
        if (first < 0) break;
        const other = first * 6;
        if (bits[other] === bits[at] && bits[other + 1] === bits[at + 1] && bits[other + 2] === bits[at + 2]
          && bits[other + 3] === bits[at + 3] && bits[other + 4] === bits[at + 4] && bits[other + 5] === bits[at + 5]) { index = first; break; }
        slot = slot + 1 & mask;
      }
      if (index < 0) {
        table[slot] = index = kept++;
        for (let k = 0; k < 3; k++) source[index * 3 + k] = source[v * 3 + k];
      }
      indices[v] = index;
    }
    return { positions: source.slice(0, kept * 3), indices };
  };
  const compactVerticesSteps = function* (geometry, slice = null) {
    const { positions, indices } = yield* weldSteps(Float64Array.from(geometry.verts), geometry.verts.length / 3, slice);
    for (const face of geometry.faces) { if (due(slice, 63)) yield* pause(slice); for (let i = 0; i < face.i.length; i++) { face.i[i] = indices[face.i[i]]; } }
    for (const line of geometry.lines) { if (due(slice, 63)) yield* pause(slice); for (let i = 0; i < line.i.length; i++) { line.i[i] = indices[line.i[i]]; } }
    geometry.verts = positions;
  };
  const compactVertices = (...args) => finishBuild(compactVerticesSteps(...args));
  // Dense voxel grid; value 0 and out-of-bounds are both empty.
  const makeGrid = (sx, sy, sz, data = new Uint8Array(sx * sy * sz)) => {
    const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz;
    const index = (x, y, z) => (x * sy + y) * sz + z;
    return {
      data,
      sx,
      sy,
      sz,
      index,
      get: (x, y, z) => inside(x, y, z) ? data[index(x, y, z)] : 0,
      set: (x, y, z, c) => {
        data[index(x, y, z)] = c;
      },
      has: (x, y, z) => inside(x, y, z) && data[index(x, y, z)] !== 0
    };
  };
  // A finished grid, for reading only: its cells in runs of 32, each different run kept once. The island is mostly air
  // and whole rock, so its 22 MB of cells stand in about 2, and `at` answers for the same flat index.
  const RUN_BITS = 5, RUN = 1 << RUN_BITS;
  const readGrid = (length, runs, cells) => ({ length, runs, cells, bytes: runs.byteLength + cells.byteLength,
    at: i => cells[runs[i >> RUN_BITS] << RUN_BITS | i & RUN - 1] });
  const packGridSteps = function* (data, slice) {
    const count = Math.ceil(data.length / RUN), runs = new Uint32Array(count), found = new Map();
    let cells = new Uint8Array(RUN * 4096), used = 0;
    const same = (run, from) => {
      for (let k = 0; k < RUN; k++) if (cells[run * RUN + k] !== (data[from + k] || 0)) return false;
      return true;
    };
    for (let n = 0; n < count; n++) {
      if (due(slice, 4095)) yield* pause(slice);
      const from = n * RUN;
      if (n && same(runs[n - 1], from)) { runs[n] = runs[n - 1]; continue; }
      let hash = 2166136261;
      for (let k = 0; k < RUN; k++) hash = Math.imul(hash ^ data[from + k], 16777619);
      let alike = found.get(hash), run = -1;
      if (!alike) found.set(hash, alike = []);
      for (let k = 0; run < 0 && k < alike.length; k++) if (same(alike[k], from)) run = alike[k];
      if (run < 0) {
        run = used++;
        if (used * RUN > cells.length) { const wider = new Uint8Array(cells.length * 2); wider.set(cells); cells = wider; }
        cells.set(data.subarray(from, from + RUN), run * RUN);
        alike.push(run);
      }
      runs[n] = run;
    }
    return readGrid(data.length, used <= 65536 ? Uint16Array.from(runs) : runs, cells.slice(0, used * RUN));
  };
  // The convex pieces left in the voxels the windows cut, every column's in a row: small codes over tables of the few
  // different coordinates, triangle layouts, cuts and colours. A record for each of the 46,000, with its own view of its
  // points, took about eight times the room. Plain data, so a saved island carries it as it is.
  const packWindowsSteps = function* (columns, pool, slice) {
    let count = 0, corners = 0;
    for (let n = 0; n < columns.length; n++) if (columns[n]) for (const piece of columns[n]) { count++; corners += piece.end - piece.start; }
    const codes = (max, length) => new (max < 256 ? Uint8Array : max < 65536 ? Uint16Array : Uint32Array)(length);
    const first = codes(count, columns.length + 1), minY = new Float32Array(count), cave = new Uint8Array(count), starts = new Uint32Array(count + 1);
    const sightOffset = new Uint32Array(count), sightCount = new Uint8Array(count), points = new Uint32Array(corners), coordinates = [], ids = new Map();
    const shared = () => ({ list: [], ids: new Map(), of: new Uint32Array(count) }), layouts = shared(), cuts = shared(), colors = shared();
    const share = (table, n, value) => {
      let id = table.ids.get(value);
      if (id === undefined) { table.ids.set(value, id = table.list.length); table.list.push(value); }
      table.of[n] = id;
    };
    for (let c = 0, n = 0, at = 0; c < columns.length; c++) {
      if (columns[c]) for (const piece of columns[c]) {
        if (due(slice, 63)) yield* pause(slice);
        for (let k = piece.start; k < piece.end; k++) {
          // A Map takes -0 for 0, and every coordinate comes back bit for bit.
          const value = pool[k], key = Object.is(value, -0) ? "-0" : value;
          let id = ids.get(key);
          if (id === undefined) { ids.set(key, id = coordinates.length); coordinates.push(value); }
          points[at++] = id;
        }
        minY[n] = piece.minY; cave[n] = piece.matrixCave; sightOffset[n] = piece.sightOffset; sightCount[n] = piece.sightCount;
        share(layouts, n, piece.triangles); share(cuts, n, piece.cuts); share(colors, n, piece.color);
        starts[++n] = at;
      }
      first[c + 1] = n;
    }
    const fitted = (of, max) => { const out = codes(max, of.length); out.set(of); return out; };
    return { first, minY, cave, starts, sightOffset, sightCount, points: fitted(points, coordinates.length), coordinates: Float64Array.from(coordinates),
      layouts: layouts.list, layoutOf: fitted(layouts.of, layouts.list.length), cuts: cuts.list, cutOf: fitted(cuts.of, cuts.list.length),
      colors: colors.list, colorOf: fitted(colors.of, colors.list.length) };
  };
  // A column's pieces are `first[column]` up to `first[column + 1]`, each one voxel tall from its `minY`. `vertices` writes
  // into one held array for each length: read it before asking for another piece's.
  const readWindows = ({ first, minY, cave, starts, sightOffset, sightCount, points, coordinates, layouts, layoutOf, cuts, cutOf, colors, colorOf }) => {
    const held = [];
    let last = -1, out = null;
    return { first, minY, cave, sightOffset, sightCount, triangles: n => layouts[layoutOf[n]], cuts: n => cuts[cutOf[n]], color: n => colors[colorOf[n]],
      vertices(n) {
        if (n === last) return out;
        const from = starts[n], length = starts[n + 1] - from;
        out = held[length] || (held[length] = new Float64Array(length)); last = n;
        for (let k = 0; k < length; k++) out[k] = coordinates[points[from + k]];
        return out;
      } };
  };
  // A compact read-only rendering source for cached sparse islets. Material 0
  // remains air; sparse voxel palettes start at 0, so their indices shift by one.
  const cutawaySourceFromVox = (vox, { unit, palette, origin = { x: 0, y: 0, z: 0 } }) => {
    const cell = [0, 0, 0], min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const key of vox.map.keys()) {
      BL.models.voxCoords(key, cell);
      for (let axis = 0; axis < 3; axis++) { min[axis] = Math.min(min[axis], cell[axis]); max[axis] = Math.max(max[axis], cell[axis]); }
    }
    if (!vox.map.size) return null;
    const sx = max[0] - min[0] + 1, sy = max[1] - min[1] + 1, sz = max[2] - min[2] + 1;
    const data = new Uint8Array(sx * sy * sz);
    for (const [key, material] of vox.map) {
      BL.models.voxCoords(key, cell);
      data[((cell[0] - min[0]) * sy + cell[1] - min[1]) * sz + cell[2] - min[2]] = material + 1;
    }
    return { grid: { at: i => data[i] }, sx, sy, sz, unit, origin: { x: origin.x + min[0] * unit, y: origin.y + min[1] * unit, z: origin.z + min[2] * unit }, palette: [null, ...palette.map((c) => typeof c === "string" ? hexToRgb(c) : c)] };
  };
  // Only the entrances and their chambers need ownership labels. Allocate short
  // runs of the same flat grid on first write instead of duplicating the whole cap.
  const caveLabel = (pages, index) => pages[index >>> 9]?.[index & 511] || 0;
  const markCave = (pages, index, cave) => {
    const page = pages[index >>> 9] ||= new Uint8Array(512);
    page[index & 511] = cave;
  };
  // Exposed grid faces, greedy-meshed one slice at a time.
  const DIR_BIT = 0x100, FLOOR_DETAIL_BIT = 0x4000;
  // The mesher's two long scans, over every cell between the solid ends of a row and over a slice's mask. On their own
  // because Safari's compiler never optimises them inside the sweep, which is too large and runs too seldom.
  const nextSurface = (data, at, last, step) => { while (at <= last && !data[at - step] === !data[at]) at++; return at; };
  // Every surface a row of cells crosses, by its place along the row: `lay` null counts them in `starts` (one ahead),
  // then writes the rows there, in order. A row's first and last solid cells always end in air.
  const rowSurfaces = (data, r, sz, lo, hi, starts, lay) => {
    const row = r * sz, last = row + hi;
    for (let at = row + lo; ; at = nextSurface(data, at + 1, last, 1)) {
      if (lay) lay[starts[at - row]++] = r; else starts[at - row + 1]++;
      if (at > last) return;
    }
  };
  const nextFace = (mask, at, last) => { while (at <= last && !mask[at]) at++; return at; };
  const gridGeometrySteps = function* (grid, { unit, palette, origin = { x: 0, y: 0, z: 0 }, matrixCaves = null, floorRooms = [], cutawayPathKeys = null, cutawayPathBottoms = null, cutawayWindowMask = null, cutawayWindowTops = null, cutawayWindowCeilings = null, into = null }, slice = null) {
    if (slice && !slice.until) { slice.work = 0; slice.until = performance.now() + slice.budget; }
    const { data, sx, sy, sz } = grid;
    const dims = [sx, sy, sz], strides = [sy * sz, sz, 1];
    // `into` takes the vertices and faces as they come, for a mesh written packed (compact-geometry.js).
    const { verts, faces } = into || { verts: [], faces: [] };
    const geo = { verts, faces, lines: [], voxel: new Float32Array([unit, origin.x, origin.y, origin.z]) };
    const mask = new Int16Array(Math.max(sx * sy, sy * sz, sz * sx));
    const pathMask = cutawayPathKeys ? new Uint32Array(mask.length) : null;
    const pathBottomMask = cutawayPathBottoms ? new Float32Array(mask.length) : null;
    const windowMask = cutawayWindowMask ? new Uint8Array(mask.length) : null;
    const windowColumnMask = cutawayWindowMask ? new Uint32Array(mask.length) : null;
    const floorDetails = floorRooms.map((room) => ({ ...room, cr: Math.cos(room.angle), sr: Math.sin(room.angle) }));
    // Rooms bucketed by the slice their floor lands on, so the y sweep never refilters the whole list.
    const floorsByRow = new Map();
    for (const room of floorDetails) {
      const row = Math.round((room.floor - origin.y) / unit);
      // Keep the 1e-7 tolerance: a floor landing between slices matched no slice and must not match the nearest.
      if (Math.abs(origin.y + row * unit - room.floor) > 1e-7) continue;
      let list = floorsByRow.get(row);
      if (!list) floorsByRow.set(row, list = []);
      list.push(room);
    }
    const NO_ROOMS = [];
    const corner = new Float64Array(3);
    const at = (d, k, u, i, v, j) => {
      corner[d] = k;
      corner[u] = i;
      corner[v] = j;
      geo.verts.push(origin.x + corner[0] * unit, origin.y + corner[1] * unit, origin.z + corner[2] * unit);
      return geo.verts.length / 3 - 1;
    };
    // rowLo/rowHi hold the first and last solid cell per z-row so a slice reads only rows that can show a face.
    const rowLo = new Int16Array(sx * sy).fill(sz), rowHi = new Int16Array(sx * sy).fill(-1);
    const bounds = (r) => {
      const base = r * sz;
      let lo = 0, hi = sz - 1;
      while (lo < sz && !data[base + lo]) { lo++; }
      if (lo === sz) return;
      while (!data[base + hi]) { hi--; }
      rowLo[r] = lo; rowHi[r] = hi;
    };
    for (let r = 0; r < sx * sy; r++) { if (due(slice, 63)) yield* pause(slice); bounds(r); }
    // Slices across the rows would touch the whole grid once each: `crossed[crossings[k]]` on lists slice k's rows instead.
    const crossings = new Uint32Array(sz + 2);
    let crossed = null;
    for (let pass = 0; pass < 2; pass++) {
      for (let r = 0; r < sx * sy; r++) { if (due(slice, 63)) yield* pause(slice); if (rowHi[r] >= 0) rowSurfaces(data, r, sz, rowLo[r], rowHi[r], crossings, crossed); }
      if (pass) crossings.copyWithin(1, 0).fill(0, 0, 1);
      else { for (let k = 0; k <= sz; k++) crossings[k + 1] += crossings[k]; crossed = new Uint32Array(crossings[sz + 1]); }
    }
    for (let d = 0; d < 3; d++) {
      const u = (d + 1) % 3, v = (d + 2) % 3;
      const nd = dims[d], nu = dims[u], nv = dims[v];
      const sd = strides[d];
      const sweep = (k) => {
        // Faces between cells k-1 and k along axis d.
        let i0 = nu, i1 = -1, j0 = nv, j1 = -1;
        const rooms = d === 1 ? floorsByRow.get(k) || NO_ROOMS : floorDetails;
        // Most adjacent voxels have no exposed face. Stay in the tight
        // row loop for those and only materialize the boundary cells.
        const cell = (i, j, base, a, b) => {
          const n = j * nu + i;
          if (pathMask || windowMask) {
            const solid = a && !b ? base - sd : base;
            const x = Math.floor(solid / (sy * sz)), z = solid % sz, column = x * sz + z;
            if (pathMask) pathMask[n] = cutawayPathKeys[column];
            if (pathBottomMask) pathBottomMask[n] = cutawayPathBottoms[column];
            if (windowMask) {
              let key = cutawayWindowMask[column];
              if (key && cutawayWindowTops && cutawayWindowCeilings) {
                const gy = Math.floor(solid / sz) % sy, bottom = origin.y + gy * unit, top = bottom + unit;
                for (let level = 0; level < cutawayWindowCeilings.length; level++) if (key & 1 << level) {
                  const openingTop = cutawayWindowTops[level * sx * sz + column];
                  if (!(top > openingTop + 1e-7 && bottom < cutawayWindowCeilings[level] - 1e-7)) key &= ~(1 << level);
                }
              }
              windowMask[n] = key;
              windowColumnMask[n] = key ? column + 1 : 0;
            }
          }
          const cave = matrixCaves && (a && !b && k < nd ? caveLabel(matrixCaves, base) : !a && b && k > 0 ? caveLabel(matrixCaves, base - sd) : 0);
          mask[n] = a && !b ? a | DIR_BIT | (cave << 9) : b | (cave << 9);
          if (i < i0) i0 = i;
          if (i > i1) i1 = i;
          if (j < j0) j0 = j;
          if (j > j1) j1 = j;
          if (d === 1 && a && !b) for (const room of rooms) {
            const dx = origin.x + (j + 0.5) * unit - room.x, dz = origin.z + (i + 0.5) * unit - room.z;
            if (Math.abs(dx * room.cr + dz * room.sr) < room.width / 2 + unit && Math.abs(dx * room.sr - dz * room.cr) < room.depth / 2 + unit) { mask[n] |= FLOOR_DETAIL_BIT; break; }
          }
        };
        if (d === 2) {
          // Rows run along z: one cell per row, in memory order.
          for (let n = crossings[k]; n < crossings[k + 1]; n++) {
            const r = crossed[n], y = r % sy, base = r * sz + k;
            cell((r - y) / sy, y, base, k ? data[base - 1] : 0, k < nd ? data[base] : 0);
          }
        } else {
          // The two rows either side of the slice, over their joint solid span.
          const count = d === 0 ? sy : sx;
          for (let m = 0; m < count; m++) {
            const near = d === 0 ? k * sy + m : m * sy + k, far = d === 0 ? near - sy : near - 1;
            const lo = Math.min(k < nd ? rowLo[near] : sz, k > 0 ? rowLo[far] : sz), hi = Math.max(k < nd ? rowHi[near] : -1, k > 0 ? rowHi[far] : -1);
            const row = near * sz, last = row + hi, inner = k > 0 && k < nd;
            for (let base = row + lo; base <= last; base++) {
              if (inner && (base = nextSurface(data, base, last, sd)) > last) break;
              const a = k ? data[base - sd] : 0, b = k < nd ? data[base] : 0;
              if (!a === !b) continue;
              if (d === 0) cell(m, base - row, base, a, b);
              else cell(base - row, m, base, a, b);
            }
          }
        }
        for (let j = j0; j <= j1; j++) {
          const last = j * nu + i1;
          for (let n = nextFace(mask, j * nu + i0, last); n <= last; n = nextFace(mask, n, last)) {
            const c = mask[n], i = n - j * nu;
            // Detail only furnished room floors; common areas keep the greedy mesh or Canvas floors paint over low beds.
            const pathKey = pathMask ? pathMask[n] : 0;
            const pathBottom = pathBottomMask ? pathBottomMask[n] : 0;
            const windowKey = windowMask ? windowMask[n] : 0;
            const windowColumn = windowKey ? windowColumnMask[n] - 1 : -1;
            // Ramp-roof faces stay on their authored voxel cells. The render
            // cutaway can then remove the true curved ceiling footprint in
            // either renderer instead of approximating it with a rectangle.
            const span = pathKey || windowKey ? 1 : c & FLOOR_DETAIL_BIT ? Math.max(1, Math.round(1 / unit)) : Infinity;
            let w = 1;
            while (w < span && i + w < nu && mask[n + w] === c && (!pathMask || pathMask[n + w] === pathKey)) { w++; }
            let h = 1;
            for (; h < span && j + h < nv; h++) {
              let same = true;
              for (let x = 0; x < w && same; x++) { same = mask[n + x + h * nu] === c && (!pathMask || pathMask[n + x + h * nu] === pathKey); }
              if (!same) break;
            }
            // (d, u, v) is cyclic, so this vertex order faces +d.
            const c0 = at(d, k, u, i, v, j), c1 = at(d, k, u, i + w, v, j), c2 = at(d, k, u, i + w, v, j + h), c3 = at(d, k, u, i, v, j + h);
            geo.faces.push({ i: c & DIR_BIT ? [c0, c1, c2, c3] : [c0, c3, c2, c1], color: palette[c & 0xff], emissive: 0, matrixCave: (c & ~FLOOR_DETAIL_BIT) >> 9, matrixLocalGlyphSurface: ((c & ~FLOOR_DETAIL_BIT) >> 9) !== 0, cutawayPathKey: pathKey, cutawayPathBottom: pathBottom, cutawayWindowMask: windowKey, cutawayWindowColumn: windowColumn });
            for (let y = 0; y < h; y++) {
              mask.fill(0, n + y * nu, n + y * nu + w);
              if (pathMask) pathMask.fill(0, n + y * nu, n + y * nu + w);
              if (windowMask) { windowMask.fill(0, n + y * nu, n + y * nu + w); windowColumnMask.fill(0, n + y * nu, n + y * nu + w); }
            }
            n += w;
          }
        }
      };
      for (let k = 0; k <= nd; k++) { if (due(slice)) yield* pause(slice); sweep(k); }
    }
    return geo;
  };
  const gridGeometry = (...args) => finishBuild(gridGeometrySteps(...args));
  // Keep only carved labels near cave-owned surfaces: the full construction grid must not survive in the
  // material-sampling closure.
  const compactCaveLabelsSteps = function* (labels, geometry, grid, unit, origin, slice = null) {
    if (slice && !slice.until) { slice.work = 0; slice.until = performance.now() + slice.budget; }
    const extents = new Int32Array(CLOCKS.length * 6), regions = [];
    for (let cave = 0; cave < CLOCKS.length; cave++) {
      const at = cave * 6;
      extents[at] = grid.sx; extents[at + 1] = grid.sy; extents[at + 2] = grid.sz;
      extents[at + 3] = extents[at + 4] = extents[at + 5] = -1;
    }
    const v = geometry.verts;
    const faceAt = BL.compactGeometry.reader(geometry, ["matrixCave"]);
    for (let index = 0, count = geometry.faces.length; index < count; index++) { if (due(slice, 63)) yield* pause(slice);
      const face = faceAt(index);
      const cave = face.matrixCave || 0;
      if (cave < 1 || cave > CLOCKS.length) continue;
      const at = (cave - 1) * 6;
      for (const vertex of face.i) {
        const n = vertex * 3, x = Math.floor((v[n] - origin.x) / unit), y = Math.floor((v[n + 1] - origin.y) / unit), z = Math.floor((v[n + 2] - origin.z) / unit);
        extents[at] = Math.min(extents[at], x); extents[at + 1] = Math.min(extents[at + 1], y); extents[at + 2] = Math.min(extents[at + 2], z);
        extents[at + 3] = Math.max(extents[at + 3], x); extents[at + 4] = Math.max(extents[at + 4], y); extents[at + 5] = Math.max(extents[at + 5], z);
      }
    }
    let bytes = 0;
    for (let cave = 0; cave < CLOCKS.length; cave++) {
      const at = cave * 6;
      if (extents[at + 3] < 0) continue;
      const x = Math.max(0, extents[at] - 1), y = Math.max(0, extents[at + 1] - 1), z = Math.max(0, extents[at + 2] - 1);
      const sx = Math.min(grid.sx, extents[at + 3] + 2) - x, sy = Math.min(grid.sy, extents[at + 4] + 2) - y, sz = Math.min(grid.sz, extents[at + 5] + 2) - z;
      const data = new Uint8Array(sx * sy * sz);
      for (let dx = 0; dx < sx; dx++) { yield* pause(slice); for (let dy = 0; dy < sy; dy++) {
        const source = ((x + dx) * grid.sy + y + dy) * grid.sz + z, target = (dx * sy + dy) * sz;
        for (let dz = 0; dz < sz; dz++) {
          const label = caveLabel(labels, source + dz);
          if (label > 0 && label <= CLOCKS.length) data[target + dz] = label;
        }
      } }
      regions.push({ x, y, z, sx, sy, sz, data }); bytes += data.byteLength;
    }
    return { regions, bytes };
  };
  const compactCaveLabels = (...args) => finishBuild(compactCaveLabelsSteps(...args));
  // Smooth value noise, three octaves, roughly 0..1.
  const LATTICE = 64;
  const valueNoise = (rand) => {
    const cells = new Float32Array(LATTICE * LATTICE);
    for (let i = 0; i < cells.length; i++) cells[i] = rand();
    const at = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = x - ix, fy = y - iy;
      const tx = fx * fx * (3 - 2 * fx), ty = fy * fy * (3 - 2 * fy);
      const x0 = ix & (LATTICE - 1), x1 = (ix + 1) & (LATTICE - 1);
      const y0 = (iy & (LATTICE - 1)) * LATTICE, y1 = ((iy + 1) & (LATTICE - 1)) * LATTICE;
      const a = cells[y0 + x0] + (cells[y0 + x1] - cells[y0 + x0]) * tx;
      const b = cells[y1 + x0] + (cells[y1 + x1] - cells[y1 + x0]) * tx;
      return a + (b - a) * ty;
    };
    return (x, y) => at(x, y) * 0.6 + at(x * 2.1 + 17.3, y * 2.1 + 5.7) * 0.3 + at(x * 4.3 + 3.1, y * 4.3 + 11.9) * 0.1;
  };
  const smooth = (t) => {
    const k = clamp(t, 0, 1);
    return k * k * (3 - 2 * k);
  };

  // Quarter-unit cells; clock positions run clockwise from -z.
  const UNIT = 0.25;
  const RADIUS = 45, MEADOW = 33, DEPTH = RADIUS / Math.SQRT2;
  // Leave a metre on the rim and below the cap, keeping the existing 30 m working depth on smaller islands.
  const SURFACE = Math.max(30 / UNIT, Math.ceil((DEPTH + 1) / UNIT));
  const SX = 2 * Math.ceil((RADIUS + 1) / UNIT), SY = SURFACE + 9 / UNIT, SZ = SX;
  const SNAPSHOT = Object.freeze({ version: 7, SX, SY, SZ, UNIT, SURFACE });
  // Paths use a grid twice as fine as the voxels, so their edges step at half a voxel.
  const PX = SX * 2, PZ = SZ * 2;
  const ORIGIN = { x: -SX / 2 * UNIT, y: -SURFACE * UNIT, z: -SZ / 2 * UNIT };
  const UNDER_SPHERE_RADIUS = DEPTH * 1.5;
  const UNDER_SPHERE_CENTER = DEPTH - UNDER_SPHERE_RADIUS;
  const MAX_HEIGHT = 8;
  // The four cells around a column that face a carved room's walls.
  const WALL_STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const BLUFF = 6;
  const MOUTH = { w: 5, h: 3, depth: 5, front: 0.5 };
  const ROOM = { w: 6, h: 4, from: 2.5, to: 6.5 };
  // The Arcade cave's extras (#554): the back runs on to `to` for the room behind its doors, and each long wall has a
  // shallow alcove (`depth` into the rock, `w` wide, `h` high) for each of its two cabinets (`arcadeCabinets.slots`),
  // just inside the mouth and well short of the doors.
  const ARCADE_CAVE = { id: "c3", to: 7, alcove: { along: [1.15, 2.65], w: 1.5, depth: 0.6, h: 2.75 } };
  const PATH_HALF = 0.75;
  const RING_HALF = PATH_HALF * 1.5;
  const PATH_UNIT = UNIT / 2;
  // Reserve room for the extra cave spokes as well as the larger loading ring.
  const PATH_CAPACITY = Math.ceil(32768 * (RADIUS / 30) ** 2);
  const PATH_LIFT = 0.006;
  const MASTER_PATH_CENTER = 2;
  const GATE_Z = -(RADIUS - 2), PASS_HALF = 2.5, PASS_TOP = 5, TRAIL_HALF = 1;
  const STAIR_TERRACE = { from: MEADOW, top: 2.5, halfWidth: 1.8, blend: 1.5 };
  // Both bridge heads sit at the Sphere's original landing, reflected across the north-south axis.
  // The stairs share a ten-metre run and a level last 60 cm. Keep quarter-metre risers for both heights.
  const TIMECHAIN = { ...STAIR_TERRACE, bearing: 8.25 / 12 * Math.PI * 2, halfWidth: 3, crest: RADIUS - 2, to: RADIUS - 1.4 };
  const POOL_APPROACH = { ...TIMECHAIN, bearing: 2 * Math.PI - TIMECHAIN.bearing, top: 6.25 };
  const TIMECHAIN_X = Math.sin(TIMECHAIN.bearing), TIMECHAIN_Z = -Math.cos(TIMECHAIN.bearing);
  const POOL_X = -TIMECHAIN_X, POOL_Z = TIMECHAIN_Z;
  const BLUFF_LEN = 8, SIDE_OUT = 2.5, APRON = 3, TRAIL_LEAN = 1.2;
  const P = { grass: 1, grassLight: 2, grassDark: 3, path: 4, stone: 5, stoneDark: 6, inner: 7, dirt: 8, floor: 9, whiteFloor: 10 };
  const PALETTE = [null, "#6f7d3e", "#7b8945", "#65733a", "#a3874f", "#877869", "#5e5449", "#2f2824", "#6a4e39", "#3a302a", "#f4f4f0"].map((hex) => hex && hexToRgb(hex));
  // EntropyLab's cave: the whole of its cut floor is white, out to the edge of the grass and the path.
  const WHITE_FLOOR_CAVE = "c11";
  const PATH_TILE = {
    verts: [-PATH_UNIT / 2, 0, -PATH_UNIT / 2, PATH_UNIT / 2, 0, -PATH_UNIT / 2, PATH_UNIT / 2, 0, PATH_UNIT / 2, -PATH_UNIT / 2, 0, PATH_UNIT / 2],
    faces: [{ i: [0, 3, 2, 1], color: PALETTE[P.path], emissive: 0 }],
    lines: [],
    depthOffset: true,
    surfaceOverlay: true
  };
  const UNDER_BANDS = [P.dirt, P.stoneDark, P.dirt, P.stone];
  const undersideDepthAt = (radius) => Math.max(0, UNDER_SPHERE_CENTER + Math.sqrt(Math.max(0, UNDER_SPHERE_RADIUS * UNDER_SPHERE_RADIUS - radius * radius)));
  const undersideRadiusAt = (floor) => {
    const reach = -floor - UNDER_SPHERE_CENTER;
    return Math.sqrt(Math.max(0, UNDER_SPHERE_RADIUS * UNDER_SPHERE_RADIUS - reach * reach));
  };
  // At the meadow rim the five mouths share six clear arcs between the
  // north pass and the side stairs. Measure all three widths on that rim.
  const passHalf = Math.asin(PASS_HALF / MEADOW), stairHalf = Math.asin(TIMECHAIN.halfWidth / MEADOW);
  const mouthHalf = Math.asin(MOUTH.w / (2 * MEADOW));
  const caveGap = (POOL_APPROACH.bearing - passHalf - stairHalf - 10 * mouthHalf) / 6;
  // Keep the slot order, original trail clocks and both HQ tunnel axes.
  // The signed index counts regular caves from the pass on each side.
  const CLOCKS = [["c11", 11, -1], ["c10", 10, -3], ["c9", 9, -5], ["c730", 7.25, 0, 10.25],
    ["c1", 1, 1], ["c2", 2, 3], ["c3", 3, 5], ["c5", 4.75, 0, 1.75],
    ["c930", 9.5, -4], ["c1030", 10.5, -2], ["c130", 1.5, 2], ["c230", 2.5, 4]];
  const caveClocks = {};
  for (const [id, clock, index] of CLOCKS) {
    const angle = passHalf - mouthHalf + Math.abs(index) * (2 * mouthHalf + caveGap);
    const hours = angle * 6 / Math.PI;
    caveClocks[id] = !index ? clock : index < 0 ? 12 - hours : hours;
  }
  const HEADQUARTERS_CAVE = CLOCKS.length + 1;
  const HEADQUARTERS_FLOOR = -12.5;
  const HEADQUARTERS_CEILING = -2.75;
  const HEADQUARTERS_HEIGHT = 4.25;
  const HEADQUARTERS_ROCK = 0.75;
  const HEADQUARTERS_ROOM = { x: 0, z: 0, radius: 24.5 };
  const HEADQUARTERS_RAMP_ENTRANCE = 1.75;
  const facing = (angle) => {
    const ry = (Math.PI * 2 - angle) % (Math.PI * 2);
    return ry > Math.PI ? ry - Math.PI * 2 : ry;
  };
  const segmentRectangle = (x, z, dx, dz, minX, maxX, minZ, maxZ, lo, hi) => {
    if (!dx) { if (x <= minX || x >= maxX) return false; }
    else {
      const a = (minX - x) / dx, b = (maxX - x) / dx;
      lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
    }
    if (!dz) { if (z <= minZ || z >= maxZ) return false; }
    else {
      const a = (minZ - z) / dz, b = (maxZ - z) / dz;
      lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
    }
    return lo < hi - 1e-9;
  };
  // Exact moving vertical cylinder vs box: footprint is the box's two expanded strips plus four round corners.
  // The typed entry reads caller-owned storage; the numeric adapter below retains the original API.
  const segmentBoxQueryClear = (q) => {
    let x = q[0], y = q[1], z = q[2], dx = q[3], dy = q[4], dz = q[5], radius = q[6], height = q[7];
    let minX = q[8], minY = q[9], minZ = q[10], maxX = q[11], maxY = q[12], maxZ = q[13];
    radius = Math.max(0, radius - 1e-7);
    minY += 1e-7 - height; maxY -= 1e-7;
    let lo = 0, hi = 1;
    if (!dy) { if (y <= minY || y >= maxY) return true; }
    else {
      const a = (minY - y) / dy, b = (maxY - y) / dy;
      lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
      if (lo >= hi - 1e-9) return true;
    }
    if (segmentRectangle(x, z, dx, dz, minX - radius, maxX + radius, minZ, maxZ, lo, hi) || segmentRectangle(x, z, dx, dz, minX, maxX, minZ - radius, maxZ + radius, lo, hi)) return false;
    const span2 = dx * dx + dz * dz;
    for (let corner = 0; corner < 4; corner++) {
      const cx = x - (corner & 1 ? maxX : minX), cz = z - (corner & 2 ? maxZ : minZ), c = cx * cx + cz * cz - radius * radius;
      if (!span2) { if (c < 0) return false; continue; }
      const b = cx * dx + cz * dz, discriminant = b * b - span2 * c;
      if (discriminant <= 0) continue;
      const root = Math.sqrt(discriminant);
      if (Math.max(lo, (-b - root) / span2) < Math.min(hi, (-b + root) / span2) - 1e-9) return false;
    }
    return true;
  };
  const BOX_SCALAR_QUERY = new Float64Array(14);
  // Scalar callers keep the original API; repeated query owners can pass one typed record to the same arithmetic.
  const segmentBoxClear = (x, y, z, dx, dy, dz, radius, height, minX, minY, minZ, maxX, maxY, maxZ) => {
    const q = BOX_SCALAR_QUERY;
    q[0] = x; q[1] = y; q[2] = z; q[3] = dx; q[4] = dy; q[5] = dz; q[6] = radius; q[7] = height;
    q[8] = minX; q[9] = minY; q[10] = minZ; q[11] = maxX; q[12] = maxY; q[13] = maxZ;
    return segmentBoxQueryClear(q);
  };
  // Build-time clipping keeps window stone inside the island shell; every remaining piece is convex and shares
  // one terrain mesh.
  const cutCube = (x, y, z, size) => {
    const p = [[x, y, z], [x + size, y, z], [x + size, y + size, z], [x, y + size, z], [x, y, z + size], [x + size, y, z + size], [x + size, y + size, z + size], [x, y + size, z + size]];
    return [[0, 3, 2, 1], [4, 5, 6, 7], [0, 4, 7, 3], [1, 2, 6, 5], [0, 1, 5, 4], [3, 7, 6, 2]].map((indices) => ({ points: indices.map((i) => p[i]), reveal: false }));
  };
  // Math.hypot is never below its largest component, so only near-coincident points reach it.
  const near = (points, p) => {
    for (let n = 0; n < points.length; n++) {
      const q = points[n], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
      if (Math.abs(dx) < 2e-7 && Math.abs(dy) < 2e-7 && Math.abs(dz) < 2e-7 && Math.hypot(dx, dy, dz) < 1e-7) return n;
    }
    return -1;
  };
  // Both the visible opening and the solid behind it use the same edge
  // intersections. Only the solid needs the rim to close the cut face.
  const clipPolygon = (points, nx, ny, nz, offset, rim = null) => {
    const result = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const da = nx * a[0] + ny * a[1] + nz * a[2] - offset, db = nx * b[0] + ny * b[1] + nz * b[2] - offset;
      if (da <= 1e-8) result.push(a);
      if (da < -1e-8 && db > 1e-8 || da > 1e-8 && db < -1e-8) {
        const k = da / (da - db), p = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
        result.push(p);
        if (rim && near(rim, p) < 0) rim.push(p);
      } else if (rim && Math.abs(da) <= 1e-8 && near(rim, a) < 0) rim.push(a);
    }
    return result.length >= 3 ? result : null;
  };
  const clipCut = (faces, plane, direction, windowIndex) => {
    const nx = plane[0] * direction, ny = plane[1] * direction, nz = plane[2] * direction, offset = plane[3] * direction;
    let inside = false, outside = false;
    for (const face of faces) for (const p of face.points) {
      const distance = nx * p[0] + ny * p[1] + nz * p[2] - offset;
      if (distance < -1e-8) inside = true;
      if (distance > 1e-8) outside = true;
    }
    if (!inside) return null;
    if (!outside) return faces;
    const clipped = [], rim = [];
    for (const face of faces) {
      const points = clipPolygon(face.points, nx, ny, nz, offset, rim);
      if (points) clipped.push({ points, reveal: face.reveal, windowIndex: face.windowIndex });
    }
    if (rim.length >= 3) {
      const center = [0, 0, 0];
      for (const p of rim) for (let i = 0; i < 3; i++) center[i] += p[i] / rim.length;
      const length = Math.hypot(nx, ny, nz), normal = [nx / length, ny / length, nz / length];
      const axis = Math.abs(normal[1]) < 0.9 ? [normal[2], 0, -normal[0]] : [0, -normal[2], normal[1]];
      const axisLength = Math.hypot(...axis); for (let i = 0; i < 3; i++) axis[i] /= axisLength;
      const tangent = [normal[1] * axis[2] - normal[2] * axis[1], normal[2] * axis[0] - normal[0] * axis[2], normal[0] * axis[1] - normal[1] * axis[0]];
      const angle = (p) => Math.atan2((p[0] - center[0]) * tangent[0] + (p[1] - center[1]) * tangent[1] + (p[2] - center[2]) * tangent[2], (p[0] - center[0]) * axis[0] + (p[1] - center[1]) * axis[1] + (p[2] - center[2]) * axis[2]);
      rim.sort((a, b) => angle(a) - angle(b));
      clipped.push({ points: rim, reveal: true, windowIndex });
    }
    return clipped;
  };
  // Underground columns all belong to HQ. Spend both bytes on grid rows so the same
  // interval works from a ramp mouth down to the bottom of the cap. Zero means solid.
  const hallFloor = interval => ((interval & 255) - SURFACE) * UNIT;
  const hallCeiling = interval => ((interval >>> 8) - SURFACE) * UNIT;
  const hallInterval = (floor, ceiling) => (SURFACE + Math.round(floor / UNIT)) | ((SURFACE + Math.round(ceiling / UNIT)) << 8);
  // Fresh and cached islands use the same ground and collision queries. Cutting the roof needs the ground
  // height before the mesh exists. Bind the collision queries once its final ramp faces are known.
  const islandQueries = ({ grid: { at: cellAt }, land, surface, height, cavities, lowerCavities, hqFloors, b1Floors, basementCavities, basementCells,
    basementHeights, basementCollision, basement: source, rampCells, rampHeights, rampCollision, frontageCells,
    headquartersRamps, windowPieces }) => {
    const windows = readWindows(windowPieces), { first: firstPiece, minY: pieceMinY } = windows;
    const paths = new Uint8Array(PX * PZ);
    const basement = { ...source, hole: { ...source.hole } }, basementHole = basement.hole;
    basementHole.contains = (x, z) => {
      const dx = (Math.floor((x - ORIGIN.x) / UNIT) + 0.5) * UNIT + ORIGIN.x - basementHole.x;
      const dz = (Math.floor((z - ORIGIN.z) / UNIT) + 0.5) * UNIT + ORIGIN.z - basementHole.z;
      return dx * dx + dz * dz < basementHole.radius * basementHole.radius;
    };
    const column = (x, z) => {
      const gx = Math.floor((x - ORIGIN.x) / UNIT), gz = Math.floor((z - ORIGIN.z) / UNIT);
      return gx >= 0 && gz >= 0 && gx < SX && gz < SZ ? gx * SZ + gz : -1;
    };
    const rampFloorAt = (x, z) => {
      const px = (x - ORIGIN.x) / UNIT, pz = (z - ORIGIN.z) / UNIT;
      const gx = Math.floor(px), gz = Math.floor(pz), tx = px - gx, tz = pz - gz, i = gx * (SZ + 1) + gz;
      const ramp = headquartersRamps[rampCells[gx * SZ + gz] - 1], along = (x - ramp.from.x) * ramp.axis.x + (z - ramp.from.z) * ramp.axis.z;
      if (along <= 0) return 0;
      const a = rampHeights[i], b = rampHeights[i + 1], c = rampHeights[i + SZ + 2], d = rampHeights[i + SZ + 1];
      return tz >= tx ? a * (1 - tz) + b * (tz - tx) + c * tx : a * (1 - tx) + c * tz + d * (tx - tz);
    };
    const basementFloorAt = (x, z) => {
      if (basementHole.contains(x, z)) return -Infinity;
      const px = (x - ORIGIN.x) / UNIT, pz = (z - ORIGIN.z) / UNIT, gx = Math.floor(px), gz = Math.floor(pz);
      const cell = gx * SZ + gz;
      if (!basementCells[cell]) return hallFloor(basementCavities[cell] || b1Floors[cell]);
      const i = gx * (SZ + 1) + gz, tx = px - gx, tz = pz - gz;
      const a = basementHeights[i], b = basementHeights[i + 1], c = basementHeights[i + SZ + 2], d = basementHeights[i + SZ + 1];
      return tz >= tx ? a * (1 - tz) + b * (tz - tx) + c * tx : a * (1 - tx) + c * tz + d * (tx - tz);
    };
    const heightAt = (x, z) => {
      const i = column(x, z);
      return i < 0 ? 0 : rampCells[i] ? rampFloorAt(x, z) : lowerCavities[i] ? hallFloor(lowerCavities[i]) : hqFloors[i] ? hallFloor(hqFloors[i]) : basementCavities[i] || b1Floors[i] ? basementFloorAt(x, z) : height[i];
    };
    const surfaceAt = (x, z) => {
      const i = column(x, z);
      return i < 0 ? 0 : rampCells[i] ? Math.max(surface[i], rampFloorAt(x, z)) : surface[i];
    };
    const forMesh = (geometry, rampFaces) => {
      // Pick the supporting run by height, shelves and window sills included; a rock column taller than maxStep
      // returns its own top so callers can reject it instead of falling back to the room below.
      const voxelSupportAt = (x, z, y = Infinity, maxStep = 0.6, emptyFloor = null) => {
        const i = column(x, z);
        if (i < 0 || !land[i]) return emptyFloor === null ? 0 : emptyFloor;
        if (y + maxStep < ORIGIN.y && emptyFloor !== null) return emptyFloor;
        if (y >= surface[i] - maxStep) return surfaceAt(x, z);
        const gx = Math.floor(i / SZ), gz = i % SZ, base = gx * SY * SZ + gz;
        let gy = clamp(Math.floor((y + maxStep - ORIGIN.y) / UNIT), 0, SY - 1);
        if (cellAt(base + gy * SZ)) {
          while (gy < SY && cellAt(base + gy * SZ)) gy++;
        } else {
          while (gy >= 0 && !cellAt(base + gy * SZ)) gy--;
          if (gy < 0 && emptyFloor !== null) return emptyFloor;
          gy++;
        }
        const floor = (gy - SURFACE) * UNIT;
        if (basementCells[i] && y + maxStep >= hallFloor(basementCavities[i]) && y < hallCeiling(basementCavities[i])) return Math.max(floor, basementFloorAt(x, z));
        const rampBase = hallFloor(lowerCavities[i]);
        return rampCells[i] && y + maxStep >= rampBase ? Math.max(floor, rampFloorAt(x, z)) : floor;
      };
      const windowPieceTop = (piece, x, z, radius, direction = 1) => {
        let top = -Infinity;
        const triangles = windows.triangles(piece), vertices = windows.vertices(piece);
        for (let i = 0; i < triangles.i.length; i += 3) top = Math.max(top, rampTriangleTop(triangles, x, z, radius, direction, vertices, i));
        return top;
      };
      const pointSupportAt = (x, z, y = Infinity, maxStep = 0.6, emptyFloor = null) => {
        let floor = voxelSupportAt(x, z, y, maxStep, emptyFloor);
        const at = column(x, z);
        for (let piece = firstPiece[at], end = firstPiece[at + 1]; piece < end; piece++) {
          if (pieceMinY[piece] > y + maxStep || pieceMinY[piece] + UNIT < floor) continue;
          const top = windowPieceTop(piece, x, z, 0), bottom = -windowPieceTop(piece, x, z, 0, -1);
          if (bottom <= y + maxStep + 1e-7) floor = Math.max(floor, top);
        }
        return floor;
      };
      // Exact circle/column overlap: corner-only contact is not a wall.
      const overlapsColumn = (x, z, radius2, gx, gz) => {
        const dx = Math.max(0, Math.abs((gx + 0.5) * UNIT + ORIGIN.x - x) - UNIT / 2);
        const dz = Math.max(0, Math.abs((gz + 0.5) * UNIT + ORIGIN.z - z) - UNIT / 2);
        return radius2 ? dx * dx + dz * dz < radius2 - 1e-12 : true;
      };
      // Keep feet on a discrete sill until the whole footprint clears its edge; ramps keep their continuous centre
      // height, only discrete rock and window sills raise the footprint above that slope.
      const supportAt = (x, z, y = Infinity, maxStep = 0.6, emptyFloor = null, radius = 0) => {
        let floor = pointSupportAt(x, z, y, maxStep, emptyFloor);
        if (!radius || floor > y + maxStep) return floor;
        const gx0 = Math.max(0, Math.floor((x - radius - ORIGIN.x) / UNIT)), gx1 = Math.min(SX - 1, Math.floor((x + radius - ORIGIN.x) / UNIT));
        const gz0 = Math.max(0, Math.floor((z - radius - ORIGIN.z) / UNIT)), gz1 = Math.min(SZ - 1, Math.floor((z + radius - ORIGIN.z) / UNIT));
        for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
          if (!overlapsColumn(x, z, radius * radius, gx, gz)) continue;
          const cell = gx * SZ + gz, px = (gx + 0.5) * UNIT + ORIGIN.x, pz = (gz + 0.5) * UNIT + ORIGIN.z;
          for (let piece = firstPiece[cell], end = firstPiece[cell + 1]; piece < end; piece++) {
            if (pieceMinY[piece] > y + maxStep || pieceMinY[piece] + UNIT < floor) continue;
            const top = windowPieceTop(piece, x, z, radius), bottom = -windowPieceTop(piece, x, z, radius, -1);
            if (bottom <= y + maxStep + 1e-7 && top <= y + maxStep + 1e-7) floor = Math.max(floor, top);
          }
          const support = voxelSupportAt(px, pz, y, maxStep, emptyFloor);
          if (support <= floor || support > y + maxStep) continue;
          if (rampCells[cell] && Math.abs(support - rampFloorAt(px, pz)) < 1e-7 || basementCells[cell] && Math.abs(support - basementFloorAt(px, pz)) < 1e-7) continue;
          floor = support;
        }
        return floor;
      };
      // Highest point of a rendered slope triangle under a circular footprint: the max lies on an edge or at the
      // disk's uphill point, so no samples or temp vectors are needed, even at clipped doorway triangles.
      const rampTriangleTop = (face, x, z, radius, direction = 1, verts = geometry.verts, triangle = 0) => {
        const indices = face.i;
        const a = indices[triangle] * 3, b = indices[triangle + 1] * 3, c = indices[triangle + 2] * 3;
        const ax = verts[a], ay = verts[a + 1] * direction, az = verts[a + 2];
        const bx = verts[b] - ax, by = verts[b + 1] * direction - ay, bz = verts[b + 2] - az;
        const cx = verts[c] - ax, cy = verts[c + 1] * direction - ay, cz = verts[c + 2] - az;
        const determinant = bx * cz - bz * cx;
        if (Math.abs(determinant) < 1e-12) return -Infinity;
        const gradientX = (by * cz - cy * bz) / determinant, gradientZ = (bx * cy - cx * by) / determinant;
        const length = Math.hypot(gradientX, gradientZ), scale = length ? radius / length : 0;
        const px = x + gradientX * scale - ax, pz = z + gradientZ * scale - az;
        const u = (px * cz - pz * cx) / determinant, v = (bx * pz - bz * px) / determinant;
        let top = u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9 ? ay + gradientX * px + gradientZ * pz : -Infinity;
        for (let edge = 0; edge < 3; edge++) {
          const p = indices[triangle + edge] * 3, q = indices[triangle + (edge + 1) % 3] * 3;
          const dx = verts[q] - verts[p], dz = verts[q + 2] - verts[p + 2], dy = (verts[q + 1] - verts[p + 1]) * direction;
          const ex = x - verts[p], ez = z - verts[p + 2], length2 = dx * dx + dz * dz;
          const middle = (ex * dx + ez * dz) / length2;
          const perpendicularX = ex - dx * middle, perpendicularZ = ez - dz * middle;
          const remaining = radius * radius - perpendicularX * perpendicularX - perpendicularZ * perpendicularZ;
          if (remaining < 0) continue;
          const half = Math.sqrt(remaining / length2), lo = Math.max(0, middle - half), hi = Math.min(1, middle + half);
          if (lo <= hi) top = Math.max(top, verts[p + 1] * direction + dy * (dy > 0 ? hi : lo));
        }
        return top;
      };
      // Exact voxel overlap for a vertical cylinder given bottom y and upward height; slopes fill the gap above
      // their voxel bases using the render mesh.
      const clearAt = (x, y, z, radius = 0, bodyHeight = 0) => {
        const epsilon = 1e-7, edge = radius ? epsilon : 0, cap = bodyHeight ? epsilon : 0;
        const gx0 = Math.max(0, Math.floor((x - radius - ORIGIN.x + edge) / UNIT)), gx1 = Math.min(SX - 1, Math.floor((x + radius - ORIGIN.x - edge) / UNIT));
        const gz0 = Math.max(0, Math.floor((z - radius - ORIGIN.z + edge) / UNIT)), gz1 = Math.min(SZ - 1, Math.floor((z + radius - ORIGIN.z - edge) / UNIT));
        const gy0 = Math.max(0, Math.floor((y - ORIGIN.y + cap) / UNIT)), gy1 = Math.min(SY - 1, Math.floor((y + bodyHeight - ORIGIN.y - cap) / UNIT));
        for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
          if (!overlapsColumn(x, z, radius * radius, gx, gz)) continue;
          const base = gx * SY * SZ + gz, i = gx * SZ + gz;
          for (let gy = gy0; gy <= gy1; gy++) if (cellAt(base + gy * SZ)) return false;
          for (let piece = firstPiece[i], end = firstPiece[i + 1]; piece < end; piece++) {
            if (y >= pieceMinY[piece] + UNIT - epsilon || y + bodyHeight <= pieceMinY[piece] + epsilon) continue;
            if (BL.convex.sweptCylinder(windows.vertices(piece), x, y, z, x, y, z, radius, bodyHeight)) return false;
          }
          for (let layer = 0; layer < 2; layer++) {
            const range = layer ? basementCollision[i] : rampCollision[i];
            const base = hallFloor(layer ? basementCavities[i] : lowerCavities[i]);
            if (!range || y + bodyHeight <= base + epsilon) continue;
            for (let n = 0; n < (range & 3); n++) {
              const face = rampFaces[(range >>> 2) + n], verts = geometry.verts;
              if (Math.max(verts[face.i[0] * 3 + 1], verts[face.i[1] * 3 + 1], verts[face.i[2] * 3 + 1]) <= y + epsilon) continue;
              if (rampTriangleTop(face, x, z, radius) > y + epsilon) return false;
            }
          }
        }
        return true;
      };
      // Camera substeps already test rendered ramp triangles with clearAt; this sweeps the volume between them
      // exactly against the solid voxel boxes.
      const boxQuery = new Float64Array(14);
      const voxelSegmentClearAt = (x, y, z, toX, toY, toZ, radius, height) => {
        const gx0 = Math.max(0, Math.floor((Math.min(x, toX) - radius - ORIGIN.x) / UNIT)), gx1 = Math.min(SX - 1, Math.floor((Math.max(x, toX) + radius - ORIGIN.x) / UNIT));
        const gz0 = Math.max(0, Math.floor((Math.min(z, toZ) - radius - ORIGIN.z) / UNIT)), gz1 = Math.min(SZ - 1, Math.floor((Math.max(z, toZ) + radius - ORIGIN.z) / UNIT));
        const gy0 = Math.max(0, Math.floor((Math.min(y, toY) - ORIGIN.y) / UNIT)), gy1 = Math.min(SY - 1, Math.floor((Math.max(y, toY) + height - ORIGIN.y) / UNIT));
        const dx = toX - x, dy = toY - y, dz = toZ - z;
        boxQuery[0] = x; boxQuery[1] = y; boxQuery[2] = z; boxQuery[3] = dx; boxQuery[4] = dy; boxQuery[5] = dz; boxQuery[6] = radius; boxQuery[7] = height;
        for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
          const base = gx * SY * SZ + gz, minX = gx * UNIT + ORIGIN.x, minZ = gz * UNIT + ORIGIN.z;
          for (let gy = gy0; gy <= gy1; gy++) {
            if (!cellAt(base + gy * SZ)) continue;
            const minY = gy * UNIT + ORIGIN.y;
            boxQuery[8] = minX; boxQuery[9] = minY; boxQuery[10] = minZ; boxQuery[11] = minX + UNIT; boxQuery[12] = minY + UNIT; boxQuery[13] = minZ + UNIT;
            if (!segmentBoxQueryClear(boxQuery)) return false;
          }
          const at = gx * SZ + gz;
          for (let piece = firstPiece[at], end = firstPiece[at + 1]; piece < end; piece++) {
            if (Math.min(y, toY) >= pieceMinY[piece] + UNIT - 1e-7 || Math.max(y, toY) + height <= pieceMinY[piece] + 1e-7) continue;
            if (BL.convex.sweptCylinder(windows.vertices(piece), x, y, z, toX, toY, toZ, radius, height)) return false;
          }
        }
        return true;
      };
      const hullBox = new Float64Array(24), hullRamp = new Float64Array(18);
      const hullClearAt = (vertices) => {
        let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let i = 0; i < vertices.length; i += 3) {
          minX = Math.min(minX, vertices[i]); maxX = Math.max(maxX, vertices[i]);
          minY = Math.min(minY, vertices[i + 1]); maxY = Math.max(maxY, vertices[i + 1]);
          minZ = Math.min(minZ, vertices[i + 2]); maxZ = Math.max(maxZ, vertices[i + 2]);
        }
        const gx0 = Math.max(0, Math.floor((minX - ORIGIN.x) / UNIT)), gx1 = Math.min(SX - 1, Math.floor((maxX - ORIGIN.x) / UNIT));
        const gz0 = Math.max(0, Math.floor((minZ - ORIGIN.z) / UNIT)), gz1 = Math.min(SZ - 1, Math.floor((maxZ - ORIGIN.z) / UNIT));
        const gy0 = Math.max(0, Math.floor((minY - ORIGIN.y) / UNIT)), gy1 = Math.min(SY - 1, Math.floor((maxY - ORIGIN.y) / UNIT));
        for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
          const cell = gx * SZ + gz, base = gx * SY * SZ + gz;
          for (let gy = gy0; gy <= gy1; gy++) if (cellAt(base + gy * SZ)) {
            for (let corner = 0; corner < 8; corner++) {
              const at = corner * 3;
              hullBox[at] = (gx + (corner & 1)) * UNIT + ORIGIN.x;
              hullBox[at + 1] = (gy + ((corner >> 1) & 1)) * UNIT + ORIGIN.y;
              hullBox[at + 2] = (gz + ((corner >> 2) & 1)) * UNIT + ORIGIN.z;
            }
            if (BL.convex.hullsOverlap(hullBox, vertices)) return false;
          }
          for (let piece = firstPiece[cell], end = firstPiece[cell + 1]; piece < end; piece++) if (minY < pieceMinY[piece] + UNIT && maxY > pieceMinY[piece]
            && BL.convex.hullsOverlap(windows.vertices(piece), vertices)) return false;
          for (let layer = 0; layer < 2; layer++) {
            const range = layer ? basementCollision[cell] : rampCollision[cell];
            const floor = hallFloor(layer ? basementCavities[cell] : lowerCavities[cell]);
            if (!range || maxY <= floor) continue;
            for (let n = 0; n < (range & 3); n++) {
              const face = rampFaces[(range >>> 2) + n], verts = geometry.verts;
              if (Math.max(verts[face.i[0] * 3 + 1], verts[face.i[1] * 3 + 1], verts[face.i[2] * 3 + 1]) <= minY) continue;
              for (let k = 0; k < 3; k++) {
                const at = k * 3, v = face.i[k] * 3;
                hullRamp[at] = hullRamp[at + 9] = verts[v];
                hullRamp[at + 1] = verts[v + 1]; hullRamp[at + 10] = floor;
                hullRamp[at + 2] = hullRamp[at + 11] = verts[v + 2];
              }
              if (BL.convex.hullsOverlap(hullRamp, vertices)) return false;
            }
          }
        }
        return true;
      };
      const ceilingAt = (x, y, z, radius = 0) => {
        const gx0 = Math.max(0, Math.floor((x - radius - ORIGIN.x) / UNIT)), gx1 = Math.min(SX - 1, Math.floor((x + radius - ORIGIN.x) / UNIT));
        const gz0 = Math.max(0, Math.floor((z - radius - ORIGIN.z) / UNIT)), gz1 = Math.min(SZ - 1, Math.floor((z + radius - ORIGIN.z) / UNIT));
        let ceiling = Infinity;
        for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
          if (!overlapsColumn(x, z, radius * radius, gx, gz)) continue;
          const base = gx * SY * SZ + gz;
          let gy = Math.max(0, Math.floor((y - ORIGIN.y + 1e-7) / UNIT));
          // The initial solid run is the floor at a slope's uphill edge.
          while (gy < SY && cellAt(base + gy * SZ)) gy++;
          while (gy < SY && !cellAt(base + gy * SZ)) gy++;
          if (gy < SY) ceiling = Math.min(ceiling, (gy - SURFACE) * UNIT);
          const at = gx * SZ + gz;
          for (let piece = firstPiece[at], end = firstPiece[at + 1]; piece < end; piece++) {
            if (pieceMinY[piece] + UNIT <= y + 1e-7 || pieceMinY[piece] >= ceiling) continue;
            const bottom = -windowPieceTop(piece, x, z, radius, -1);
            if (bottom > y + 1e-7) ceiling = Math.min(ceiling, bottom);
          }
        }
        return ceiling;
      };
      // Movement-only continuous support across neighbouring walkable voxel tops; rendering and collision keep
      // using the exact stepped arrays above.
      const upperFloorAt = (i, fallback, y, maxStep) => {
        for (let layer = 0; layer < 2; layer++) {
          const cavity = layer ? lowerCavities[i] : cavities[i], floor = layer ? hallFloor(cavity) : (((cavity >> 4) & 63) - 32) * UNIT;
          if (cavity && floor <= y + maxStep && floor > fallback) fallback = floor;
        }
        return fallback;
      };
      const smoothSupportAt = (x, z, y, maxStep, radius = 0) => {
        const center = column(x, z);
        if (center >= 0 && basementCells[center] && y + maxStep >= hallFloor(basementCavities[center]) && y < hallCeiling(basementCavities[center])) return basementFloorAt(x, z);
        if (center >= 0 && rampCells[center] && y + maxStep >= hallFloor(lowerCavities[center]) && (y < surface[center] - maxStep || surface[center] <= rampFloorAt(x, z))) return upperFloorAt(center, rampFloorAt(x, z), y, maxStep);
        if (center >= 0 && y < -2 && (hqFloors[center] || b1Floors[center] || basementCavities[center] || lowerCavities[center])) return voxelSupportAt(x, z, y, maxStep, -Infinity);
        const px = (x - ORIGIN.x) / UNIT - 0.5, pz = (z - ORIGIN.z) / UNIT - 0.5;
        const gx = Math.floor(px), gz = Math.floor(pz), tx = px - gx, tz = pz - gz;
        if (gx < 0 || gz < 0 || gx + 1 >= SX || gz + 1 >= SZ) return y;
        const i00 = gx * SZ + gz, i10 = i00 + SZ, i01 = i00 + 1, i11 = i10 + 1;
        let a = land[i00] ? y >= surface[i00] - maxStep ? surface[i00] : height[i00] : y;
        let b = land[i10] ? y >= surface[i10] - maxStep ? surface[i10] : height[i10] : y;
        let c = land[i01] ? y >= surface[i01] - maxStep ? surface[i01] : height[i01] : y;
        let d = land[i11] ? y >= surface[i11] - maxStep ? surface[i11] : height[i11] : y;
        if (radius) {
          // Interpolate the footprint that lands on a step's leading edge: centre-only samples lag that contact and
          // pin the visual lift.
          const x0 = (gx + 0.5) * UNIT + ORIGIN.x, z0 = (gz + 0.5) * UNIT + ORIGIN.z;
          if (land[i00]) a = supportAt(x0, z0, y, maxStep, null, radius);
          if (land[i10]) b = supportAt(x0 + UNIT, z0, y, maxStep, null, radius);
          if (land[i01]) c = supportAt(x0, z0 + UNIT, y, maxStep, null, radius);
          if (land[i11]) d = supportAt(x0 + UNIT, z0 + UNIT, y, maxStep, null, radius);
        }
        a = upperFloorAt(i00, a, y, maxStep);
        b = upperFloorAt(i10, b, y, maxStep);
        c = upperFloorAt(i01, c, y, maxStep);
        d = upperFloorAt(i11, d, y, maxStep);
        if (Math.abs(a - y) > maxStep) a = y;
        if (Math.abs(b - y) > maxStep) b = y;
        if (Math.abs(c - y) > maxStep) c = y;
        if (Math.abs(d - y) > maxStep) d = y;
        return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
      };
      const cavityAt = (x, z, out, caveIndex = 0, y = Infinity) => {
        if (Number.isFinite(y) && y < basementHole.bottom && basementHole.contains(x, z)) return false;
        const i = column(x, z);
        if (i < 0) return false;
        const surfaceCave = caveIndex === HEADQUARTERS_CAVE ? 0 : cavities[i];
        if (surfaceCave && y >= -2.75) {
          out.caveIndex = surfaceCave & 15;
          out.floor = (((surfaceCave >> 4) & 63) - 32) * UNIT;
          const ceiling = surfaceCave >> 10;
          out.ceiling = ceiling === 63 ? Infinity : (ceiling - 32) * UNIT;
          return true;
        }
        const top = lowerCavities[i], middle = hqFloors[i], bottom = basementCavities[i], base = b1Floors[i];
        let cavity = top;
        if (middle && (!cavity || y < hallCeiling(middle))) cavity = middle;
        if (bottom && (!cavity || y < hallCeiling(bottom))) cavity = bottom;
        if (base && (!cavity || y < hallCeiling(base))) cavity = base;
        if (!cavity) return false;
        out.caveIndex = HEADQUARTERS_CAVE;
        out.floor = cavity === top && rampCells[i] ? rampFloorAt(x, z)
          : cavity === bottom && basementCells[i] || cavity === base && basementHole.contains(x, z) ? basementFloorAt(x, z) : hallFloor(cavity);
        out.ceiling = hallCeiling(cavity);
        return true;
      };
      // Structural guides use the carved footprint to tell a tunnel's side wall from its stepped ceiling's risers.
      const rampColumnAt = (x, z, basement, out) => {
        const i = column(x, z), id = i < 0 ? 0 : basement ? basementCells[i] : rampCells[i];
        if (!id) return 0;
        const cavity = basement ? basementCavities[i] : lowerCavities[i];
        out.floor = hallFloor(cavity);
        out.ceiling = hallCeiling(cavity);
        return id;
      };
      const frontageColumnAt = (x, z) => { const i = column(x, z); return i < 0 ? 0 : frontageCells[i]; };
      const pathColumn = (x, z) => {
        const gx = Math.floor((x - ORIGIN.x) / PATH_UNIT), gz = Math.floor((z - ORIGIN.z) / PATH_UNIT);
        return gx >= 0 && gz >= 0 && gx < PX && gz < PZ ? gx * PZ + gz : -1;
      };
      const isPath = (x, z) => {
        const i = pathColumn(x, z);
        return i >= 0 && paths[i] === 1;
      };
      const isGrassAt = (x, z, y = surfaceAt(x, z)) => {
        const i = column(x, z);
        if (i < 0 || !land[i] || isPath(x, z) || Math.abs(y - surfaceAt(x, z)) > UNIT + 1e-7) return false;
        const gy = Math.round((surface[i] - ORIGIN.y) / UNIT) - 1;
        const material = cellAt((Math.floor(i / SZ) * SY + gy) * SZ + i % SZ);
        return material === P.grass || material === P.grassLight || material === P.grassDark;
      };
      const onLand = (x, z) => {
        const i = column(x, z);
        return i >= 0 && land[i] === 1;
      };
      return { supportAt, rampTriangleTop, clearAt, voxelSegmentClearAt, hullClearAt, ceilingAt, smoothSupportAt,
        cavityAt, rampColumnAt, frontageColumnAt, isPath, isGrassAt, onLand };
    };
    return { column, rampFloorAt, heightAt, surfaceAt, forMesh, paths, basement };
  };
  const ISLANDS = new Map();
  // Time spent building, without the waits between slices: a slice still running has not reached `buildTasks.cpu` yet.
  const buildClock = (slice) => performance.now() + (slice ? BL.buildTasks.cpu - slice.until + slice.budget : 0);
  const islandSteps = function* ({ seed = 1, roofHole = null } = {}, slice = { until: 0, budget: BL.buildTasks.SLICE_MS, work: 0 }, snapshotOnly = false) {
    if (slice && !slice.until) { slice.work = 0; slice.until = performance.now() + slice.budget; }
    const cacheKey = islandKey({ seed, roofHole });
    const hit = ISLANDS.get(cacheKey);
    if (hit && !snapshotOnly) { hit.scope.use(); return hit.value; }
    const began = BL.terrainWorker ? buildClock(slice) : 0;
    const rand = mulberry32(seed);
    const noise = valueNoise(rand);
    const spoke = (angle, axis = angle) => {
      const ox = Math.sin(axis), oz = -Math.cos(axis);
      const lean = Math.cos(angle) * ox + Math.sin(angle) * oz;
      const sign = rand() < 0.5 ? -1 : 1, amp = 0.8 + rand() * 0.7;
      const reach = MEADOW + (lean ? SIDE_OUT : 0);
      return { angle, axis, ox, oz, lean, x: Math.sin(angle) * reach, z: -Math.cos(angle) * reach, e: UNIT / 2 * (Math.abs(ox) + Math.abs(oz)) - 1e-6, wobble: (lean ? -Math.sign(lean) : sign) * amp };
    };
    const frames = CLOCKS.map(([id, trail, index, axis = caveClocks[id]]) => {
      const clock = caveClocks[id];
      return { id, clock, wide: Math.abs(index) === 5, trail: trail / 12 * Math.PI * 2, ...spoke(clock / 12 * Math.PI * 2, axis / 12 * Math.PI * 2) };
    });
    const pass = spoke(0);
    const spokes = [...frames.filter((frame) => frame.id !== "c730" && frame.id !== "c5"), pass, spoke(Math.PI)];
    const south = spokes[spokes.length - 1], stairStraight = RADIUS - 2;
    // Join the incoming trail at its existing angle, wind across the treads, then face the bridge head squarely.
    const stairCenter = (along, entrySlope, wind) => {
      const t = clamp((along - MEADOW) / (stairStraight - MEADOW), 0, 1), u = 1 - t;
      const wave = Math.sin(Math.PI * t);
      return entrySlope * (stairStraight - MEADOW) * t * u * u + wind * Math.sin(2 * Math.PI * t) * wave * wave;
    };
    const southEntrySlope = -south.wobble * 2 * Math.PI / (MEADOW - MASTER_PATH_CENTER);
    const southStairCenter = (along) => stairCenter(along, southEntrySlope, 1);
    const timechainStairCenter = (along) => stairCenter(along, 0, -1.1);
    const headquartersFrames = [frames.find((f) => f.id === "c730"), frames.find((f) => f.id === "c5")];
    const headquartersFronts = headquartersFrames.map((f) => ({
      id: f.id,
      center: { x: f.x - f.ox * 1.6, z: f.z - f.oz * 1.6 },
      tangent: { x: -f.oz, z: f.ox },
      halfLength: 4.75,
      halfWidth: 1
    }));
    const grid = makeGrid(SX, SY, SZ);
    // Ownership follows carved empty cells so merged exterior faces cannot inherit a cave's Matrix layer from a
    // shared bounding box.
    let matrixCaves = new Array(Math.ceil(grid.data.length / 512)).fill(null);
    // Surface cave floor/ceiling in quarter-unit cells, six bits each spanning -8..7.5; ceiling 63 is open sky.
    const cavities = new Uint16Array(SX * SZ);
    const hqFloors = new Uint16Array(SX * SZ), b1Floors = new Uint16Array(SX * SZ);
    const lowerCavities = new Uint16Array(SX * SZ);
    const basementCavities = new Uint16Array(SX * SZ);
    const basementCells = new Uint8Array(SX * SZ);
    const basementStations = new Float32Array(SX * SZ);
    const basementCollision = new Uint32Array(SX * SZ);
    const basementHeights = new Float32Array((SX + 1) * (SZ + 1));
    const rampCells = new Uint8Array(SX * SZ);
    const rampStations = new Float32Array(SX * SZ);
    const frontageCells = new Uint8Array(SX * SZ);
    const rampCollision = new Uint32Array(SX * SZ);
    const rampHeights = new Float32Array((SX + 1) * (SZ + 1));
    const height = new Float32Array(SX * SZ);
    const meadow = new Uint8Array(SX * SZ);
    // Per column: walkable top, colour and underside.
    const NONE = -SY;
    let tops = new Float32Array(SX * SZ).fill(NONE);
    let surfaces = new Uint8Array(SX * SZ);
    let bottoms = new Uint8Array(SX * SZ);
    // Colours sample a half-unit lattice so quads merge.
    const q = (w) => Math.floor(w * 2) / 2;
    // Seamless noise around the island, by sector.
    const around = (theta, k, c) => noise(Math.cos(theta) * k + c, Math.sin(theta) * k + c);
    const grassAt = (wx, wz) => {
      const g = noise(q(wx) / 3 + 120, q(wz) / 3 + 60);
      return g < 0.38 ? P.grassDark : g < 0.68 ? P.grass : P.grassLight;
    };
    // Rock strata in metre blocks and metre courses, so a cliff face shows big coloured stones, not speckle.
    // One noise sample a metre block: 0 not yet drawn.
    const STRATA = 128, strataCells = new Uint8Array(STRATA * STRATA * 64);
    const strata = (wx, wz, gy) => {
      const cell = ((Math.floor(wx) + 64) * STRATA + Math.floor(wz) + 64) * 64 + Math.floor(gy * UNIT);
      return strataCells[cell] || (strataCells[cell] = strataAt(wx, wz, gy));
    };
    const strataAt = (wx, wz, gy) => {
      const s = noise(Math.floor(wx) / 2 + Math.floor(gy * UNIT) * 1.8 + 400, Math.floor(wz) / 2 + 400);
      return s < 0.35 ? P.stoneDark : s < 0.7 ? P.stone : P.dirt;
    };
    const shapeColumn = (gx, gz, wx) => {
      const wz = (gz + 0.5) * UNIT + ORIGIN.z;
      const i = gx * SZ + gz;
      const r = Math.hypot(wx, wz);
      if (r >= RADIUS) return;
      let bluff = 0, apron = false, labRoof = false;
      for (const f of frames) {
        const dx = wx - f.x, dz = wz - f.z;
        const along = dx * f.ox + dz * f.oz, across = Math.abs(dz * f.ox - dx * f.oz);
        // A level ledge for the chalkboard, its rear braces and the writer.
        if (f.id === WHITE_FLOOR_CAVE && along > -f.e && along < 5 && across < 3) labRoof = true;
        // Use the recessed edge of diagonal cliff cells for the wall plane; the half-metre entrance rim projects from it.
        // The two wider chambers by the stairs need one extra cell of
        // shoulder to retain their full walls after turning off the grid.
        const shoulder = f.wide ? UNIT : 0;
        if (along > -f.e - shoulder / 2 && across < 5 + shoulder) bluff = Math.max(bluff, (1 - smooth((across - 3 - shoulder) / 2)) * (1 - smooth((along - BLUFF_LEN) / 2)));
        else if (f.lean && along > -APRON && across < 3.5) {
          apron = true;
          // The old cave apron and its extended frontage are one corridor; keep that union's identity through meshing.
          const frontage = headquartersFrames.indexOf(f);
          if (frontage >= 0) frontageCells[i] = frontage + 1;
        }
      }
      const theta = Math.atan2(wx, -wz);
      const rim = bluff > 0 ? r : r + (noise(wx / 6 + 40, wz / 6 + 40) - 0.5) * 2 + (around(theta, 3, 120) - 0.5) * 4;
      // Carry both decks across the jagged shoreline, including their diagonal edge cells.
      const side = wx < 0 ? TIMECHAIN : POOL_APPROACH;
      const along = Math.abs(wx) * POOL_X + wz * POOL_Z, across = Math.abs(Math.abs(wx) * POOL_Z - wz * POOL_X);
      if (rim >= RADIUS && !(along >= side.from && along <= side.to + UNIT && across <= side.halfWidth + UNIT)) return;
      let near = 0;
      for (const f of frames) near = Math.max(near, 1 - smooth((Math.hypot(wx - f.x, wz - f.z) - 5) / 5));
      const edge = MEADOW + (around(theta, 2.2, 30) - 0.5) * 7 * (1 - near);
      const ramp = 3 + around(theta, 1.7, 60) * 6;
      const plateau = 2.5 + around(theta, 1.4, 90) * 5;
      let top = 0, surface = grassAt(wx, wz);
      if (r < edge && bluff <= 0) {
        meadow[i] = 1;
      } else {
        // Big blocks: away from the mouths and the aprons the bluff takes its height from a block lattice, a metre
        // where the rock is massive and half a metre where it breaks up, and steps in half metres (still under a
        // walker's step), so cliffs read as big and small blocks instead of a quarter-metre grain.
        const coarse = bluff <= 0 && !apron, B = noise(wx / 9 + 900, wz / 9 + 900) > 0.45 ? 1 : 0.5;
        const sx = coarse ? (Math.floor(wx / B) + 0.5) * B : wx, sz = coarse ? (Math.floor(wz / B) + 0.5) * B : wz;
        const sr = coarse ? Math.hypot(sx, sz) : r, st = coarse ? Math.atan2(sx, -sz) : theta;
        let h = 0.4 + (plateau + noise(sx / 12 + 80, sz / 12 + 80) * 2.5) * smooth((sr - edge) / ramp) - 1.2 * smooth((sr - (RADIUS - 2)) / 2) + (noise(sx / 5 + 20, sz / 5 + 20) - 0.5) * 1.2;
        h *= 1 - 0.6 * smooth(1 - (Math.PI - Math.abs(st)) / 0.5);
        const crest = BLUFF + noise(wx / 4 + 500, wz / 4 + 500) * 1.5;
        if (h < crest) h += (crest - h) * bluff;
        const patch = noise(q(sx) / 4 + 700, q(sz) / 4 + 700);
        if (apron) h = 0;
        else if (patch <= 0.58) surface = patch < 0.3 ? P.stoneDark : P.stone;
        if (Math.abs(wx) < PASS_HALF && wz < 0) {
          h = Math.min(PASS_TOP, Math.floor((r - MEADOW) / UNIT) * UNIT);
          surface = grassAt(wx, wz);
        }
        const step = coarse && !(Math.abs(wx) < PASS_HALF && wz < 0) ? 0.5 : UNIT;
        top = labRoof ? BLUFF + 0.5 : clamp(Math.round(h / step) * step, 0, MAX_HEIGHT);
      }
      // Cut back to the actual meadow edge. The ridge can reach farther inland than the first
      // tread's level run, leaving a detached strip of rock across the walk to the stairs.
      if (along > 0 && across < side.halfWidth + side.blend && (along >= side.from || !meadow[i])) {
        const rise = clamp((along - side.from) / (side.crest - side.from), 0, 1) * side.top;
        const tread = Math.floor(rise / UNIT) * UNIT;
        const mix = smooth((across - side.halfWidth) / side.blend);
        top = Math.round((tread + (top - tread) * mix) / UNIT) * UNIT;
        surface = grassAt(wx, wz);
        meadow[i] = top === 0 ? 1 : 0;
      }
      // Match those treads on the south route where the Ooga Orbit bridge meets the rim.
      if (wz >= STAIR_TERRACE.from - 1 && Math.abs(wx) < STAIR_TERRACE.halfWidth + STAIR_TERRACE.blend) {
        const tread = Math.min(STAIR_TERRACE.top, Math.max(0, Math.floor((wz - STAIR_TERRACE.from) / 0.5) * UNIT));
        const mix = smooth((Math.abs(wx) - STAIR_TERRACE.halfWidth) / STAIR_TERRACE.blend);
        top = Math.round((tread + (top - tread) * mix) / UNIT) * UNIT;
        surface = grassAt(wx, wz);
        meadow[i] = top === 0 ? 1 : 0;
      }
      // Carry the ground-level frontage across the outer ridge without lowering a column behind the HQ doorway plane.
      for (let fi = 0; fi < headquartersFronts.length; fi++) {
        const front = headquartersFronts[fi];
        const dx = wx - front.center.x, dz = wz - front.center.z;
        const across = dx * front.tangent.x + dz * front.tangent.z, depth = dx * -front.tangent.z + dz * front.tangent.x;
        const padding = UNIT / 2 * (Math.abs(front.tangent.x) + Math.abs(front.tangent.z));
        if (Math.abs(across) < front.halfLength + padding && Math.abs(depth) < front.halfWidth + padding && depth > -1.1) {
          top = 0;
          surface = grassAt(wx, wz);
          meadow[i] = 1;
          frontageCells[i] = fi + 1;
          break;
        }
      }
      // Underside is a voxel-stepped bottom-third spherical cap; the playable surface above is unchanged.
      const depth = undersideDepthAt(r);
      tops[i] = top;
      surfaces[i] = surface;
      bottoms[i] = Math.max(0, SURFACE - 1 - Math.floor(depth / UNIT));
    };
    for (let gx = 0; gx < SX; gx++) {
      const wx = (gx + 0.5) * UNIT + ORIGIN.x;
      for (let gz = 0; gz < SZ; gz++) { if (due(slice, 63)) yield* pause(slice); shapeColumn(gx, gz, wx); }
    }
    const row = (j) => tops[j] === NONE ? -1 : SURFACE - 1 + Math.round(tops[j] / UNIT);
    const { data } = grid;
    // A slab at a time, its rows in memory order.
    const low = new Int16Array(SZ), high = new Int16Array(SZ), wall = new Int16Array(SZ), bandOf = new Uint8Array(SZ), edges = new Uint8Array(SZ);
    // Out of the generator: V8 leaves a loop that lives in one this large unoptimized.
    const fillSlab = (gx, wx, from, to) => {
      for (let gy = from; gy <= to; gy++) {
        const base = (gx * SY + gy) * SZ, under = gy < SURFACE;
        for (let gz = 0; gz < SZ; gz++) {
          if (gy < low[gz] || gy > high[gz]) continue;
          data[base + gz] = gy === high[gz] && !edges[gz] ? surfaces[gx * SZ + gz] : under ? UNDER_BANDS[Math.floor((SURFACE - 1 - gy + bandOf[gz] * 2) / 6) % 4] : gy <= wall[gz] && gy < high[gz] ? P.stone : strata(wx, (gz + 0.5) * UNIT + ORIGIN.z, gy);
        }
      }
    };
    for (let gx = 0; gx < SX; gx++) { if (due(slice)) yield* pause(slice);
      const wx = (gx + 0.5) * UNIT + ORIGIN.x;
      let from = SY, to = -1;
      for (let gz = 0; gz < SZ; gz++) {
        const i = gx * SZ + gz;
        const top = tops[i];
        low[gz] = SY; high[gz] = -1;
        if (top === NONE) continue;
        const wz = (gz + 0.5) * UNIT + ORIGIN.z;
        low[gz] = bottoms[i]; high[gz] = SURFACE - 1 + Math.round(top / UNIT);
        bandOf[gz] = Math.floor(noise(q(wx) / 6 + 300, q(wz) / 6 + 300) * 3);
        edges[gz] = top > 0 && top - Math.min(tops[i - SZ], tops[i + SZ], tops[i - 1], tops[i + 1]) >= 1 ? 1 : 0;
        wall[gz] = Math.min(row(i - SZ), row(i + SZ), row(i - 1), row(i + 1));
        if (low[gz] < from) from = low[gz];
        if (high[gz] > to) to = high[gz];
      }
      fillSlab(gx, wx, from, to);
    }
    const encodeCavity = (caveIndex, floor, ceiling) => {
      const floorCell = Math.round(floor / UNIT) + 32;
      const ceilingCell = Number.isFinite(ceiling) ? Math.round(ceiling / UNIT) + 32 : 63;
      return caveIndex | (floorCell << 4) | (ceilingCell << 10);
    };
    // Fit every surface chamber inside its existing mountain. Check
    // the same quarter-unit columns the carve removes, including their outer
    // corners; never raise a roof or break the island skin to gain floor space.
    const fitWorkRoom = (frame) => {
      const columns = [], roomEnd = frame.id === ARCADE_CAVE.id ? ARCADE_CAVE.to : 6.75;
      for (let gx = 2; gx < SX - 2; gx++) for (let gz = 2; gz < SZ - 2; gz++) {
        const x = (gx + 0.5) * UNIT + ORIGIN.x, z = (gz + 0.5) * UNIT + ORIGIN.z;
        const dx = x - frame.x, dz = z - frame.z;
        const along = dx * frame.ox + dz * frame.oz, across = Math.abs(dz * frame.ox - dx * frame.oz);
        if (along < 0.5 - frame.e || along > roomEnd + frame.e || across > 3.625 + frame.e) continue;
        let wallTop = Infinity;
        for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 2; iz++) wallTop = Math.min(wallTop, tops[(gx + ix) * SZ + gz + iz]);
        columns.push({ along, across, top: tops[gx * SZ + gz], wallTop, skin: RADIUS - Math.hypot(Math.abs(x) + UNIT / 2, Math.abs(z) + UNIT / 2) });
      }
      let area = 0;
      for (let w = 6; w <= 7; w += UNIT) for (let from = 0.5; from <= 2.5; from += UNIT) for (let to = 6.5; to <= roomEnd; to += UNIT) {
        const candidateArea = w * (to - from);
        if (candidateArea <= area) continue;
        let safe = true;
        for (const column of columns) if (column.along > from - frame.e && column.along < to + frame.e && column.across < w / 2 + frame.e
          && (column.top < ROOM.h + 0.5 || column.wallTop < ROOM.h || column.skin < 0.5)) { safe = false; break; }
        if (safe) { frame.room = { w, h: ROOM.h, from, to }; area = candidateArea; }
      }
    };
    for (const frame of frames) { yield* pause(slice); if (frame.id !== "c730" && frame.id !== "c5") fitWorkRoom(frame); }
    const carve = (f, caveIndex) => {
      const e = f.e, chamber = f.room || ROOM;
      const cx = f.x + f.ox * 4, cz = f.z + f.oz * 4;
      const gx0 = Math.max(0, Math.floor((cx - 7 - ORIGIN.x) / UNIT)), gx1 = Math.min(SX - 1, Math.ceil((cx + 7 - ORIGIN.x) / UNIT));
      const gz0 = Math.max(0, Math.floor((cz - 7 - ORIGIN.z) / UNIT)), gz1 = Math.min(SZ - 1, Math.ceil((cz + 7 - ORIGIN.z) / UNIT));
      const columns = [];
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = (gx + 0.5) * UNIT + ORIGIN.x;
        for (let gz = gz0; gz <= gz1; gz++) {
          const wz = (gz + 0.5) * UNIT + ORIGIN.z;
          const dx = wx - f.x, dz = wz - f.z;
          const along = dx * f.ox + dz * f.oz, across = Math.abs(dz * f.ox - dx * f.oz);
          const room = along > chamber.from - e && along < chamber.to + e && across < chamber.w / 2 + e;
          const alcove = !room && f.id === ARCADE_CAVE.id && across < chamber.w / 2 + ARCADE_CAVE.alcove.depth + e && ARCADE_CAVE.alcove.along.some((a) => Math.abs(along - a) < ARCADE_CAVE.alcove.w / 2 + e);
          if (!room && !alcove && !(along > -MOUTH.front && along < MOUTH.depth + e && across < MOUTH.w / 2 + e)) continue;
          const gyTop = SURFACE - 1 + Math.round((room ? chamber.h : alcove ? ARCADE_CAVE.alcove.h : MOUTH.h) / UNIT);
          for (let gy = SURFACE; gy <= gyTop; gy++) {
            grid.set(gx, gy, gz, 0);
            // The opening lies at local z=.5; the exterior rim stays in global coordinates.
            if (along > e - 0.48) markCave(matrixCaves, grid.index(gx, gy, gz), caveIndex);
          }
          if (grid.has(gx, SURFACE - 1, gz)) {
            const ceiling = grid.has(gx, gyTop + 1, gz) ? Math.round((gyTop + 1 - SURFACE) * UNIT) : 0;
            cavities[gx * SZ + gz] = encodeCavity(caveIndex, 0, ceiling || Infinity);
          }
          if (along > -e) columns.push(gx, gyTop, gz);
        }
      }
      for (let i = 0; i < columns.length; i += 3) {
        const gx = columns[i], gyTop = columns[i + 1], gz = columns[i + 2];
        if (grid.has(gx, SURFACE - 1, gz)) grid.set(gx, SURFACE - 1, gz, f.id === WHITE_FLOOR_CAVE ? P.whiteFloor : P.floor);
        if (grid.has(gx, gyTop + 1, gz)) grid.set(gx, gyTop + 1, gz, P.inner);
        for (let gy = SURFACE; gy <= gyTop; gy++) {
          if (grid.has(gx + 1, gy, gz)) grid.set(gx + 1, gy, gz, P.inner);
          if (grid.has(gx - 1, gy, gz)) grid.set(gx - 1, gy, gz, P.inner);
          if (grid.has(gx, gy, gz + 1)) grid.set(gx, gy, gz + 1, P.inner);
          if (grid.has(gx, gy, gz - 1)) grid.set(gx, gy, gz - 1, P.inner);
        }
      }
    };
    for (let i = 0; i < frames.length; i++) { yield* pause(slice);
      if (frames[i].id !== "c730" && frames[i].id !== "c5") carve(frames[i], i + 1);
    }
    // Two mirrored passages per descent. Sample at the window bearings as well
    // as the tangent points so the openings stay put as tessellation changes.
    const degree = Math.PI / 180;
    const passage = (frame, east, deep) => {
      const side = east ? 1 : -1, width = deep ? 3.7 : 4, R = deep ? 30 : 37.5, k = deep ? 4 : 6;
      const start = (deep ? 139 : 142.5) * degree, end = (deep ? 76.5 : 79) * degree;
      const delta = Math.asin(k / (R - k)), q = Math.sqrt(R * R - 2 * R * k);
      const samples = [], windowIndices = [], descentLength = deep ? 24 : 28;
      const append = (a, r, l = 0) => {
        const x = side * (r * Math.sin(a) + l * Math.cos(a)), z = -r * Math.cos(a) + l * Math.sin(a);
        const prev = samples[samples.length - 1], s = prev ? prev.s + Math.hypot(x - prev.x, z - prev.z) : 0;
        samples.push({ x, z, s });
      };
      const segment = (length, point) => {
        const count = Math.ceil(length / 0.25);
        for (let n = 1; n <= count; n++) point(n / count);
      };
      append(start, deep ? 24.5 : 35.5);
      if (deep) {
        segment(q - 24.5, t => append(start, 24.5 + (q - 24.5) * t));
        segment(k * (Math.PI / 2 + delta), t => {
          const a = Math.PI / 2 - t * (Math.PI / 2 + delta);
          append(start, q + k * Math.cos(a), k * (Math.sin(a) - 1));
        });
      }
      let angle = deep ? start - delta : start;
      for (const target of [...(deep ? [119, 104, 90] : [124, 109, 94]).map(a => a * degree), end + delta]) {
        segment(R * (angle - target), t => {
          const a = angle + (target - angle) * t;
          append(a, deep ? R : 35.5 + 2 * smooth((start - a) / (17 * degree)));
        });
        if (target > end + delta) windowIndices.push(samples.length - 1);
        angle = target;
      }
      segment(k * (Math.PI / 2 + delta), t => {
        const a = delta - t * (Math.PI / 2 + delta);
        append(end, q + k * Math.cos(a), k * (1 + Math.sin(a)));
      });
      const finish = deep ? 16 : 24.5;
      segment(q - finish, t => append(end, q + (finish - q) * t));
      // Integrate the shorter edge through both turns and ease the first
      // and last metre of grade. A constant crossfall would tilt the walker.
      const from = samples[0], to = samples[samples.length - 1], length = to.s;
      const run = [0];
      let heading = 0;
      for (let i = 1; i < samples.length; i++) {
        const a = samples[i - 1], b = samples[i], h = Math.atan2(b.z - a.z, b.x - a.x);
        const turn = i === 1 ? 0 : Math.abs(Math.atan2(Math.sin(h - heading), Math.cos(h - heading)));
        run.push(run[i - 1] + Math.min(b.s - a.s, Math.max(0, descentLength - a.s)) * (1 - turn * width / (2 * (b.s - a.s))));
        heading = h;
      }
      const limit = run[run.length - 1], slope = (deep ? 5.5 : 7) / (limit - 1);
      for (let i = 0; i < samples.length; i++) {
        const d = run[i], left = limit - d;
        const drop = d < 1 ? d * d / 2 : left < 1 ? limit - 1 - left * left / 2 : d - 0.5;
        samples[i].y = (deep ? HEADQUARTERS_FLOOR : 0) - slope * drop;
        samples[i].t = samples[i].s / length;
      }
      return { id: frame.id, mainId: frame.id, index: east ? 1 : 7, basement: deep, angle: side * start,
        startAngle: side * start, endAngle: side * end, direction: -side, width, length, from, to, entrance: from,
        axis: deep ? { x: side * Math.sin(start), z: -Math.cos(start) } : { x: frame.ox, z: frame.oz },
        entranceLength: HEADQUARTERS_RAMP_ENTRANCE, cutawayEntranceLength: ROOM.from, descentLength, slope, samples, windowIndices };
    };
    const headquartersRamps = headquartersFrames.map((f, i) => passage(f, i, false));
    const platforms = (start, end, floor) => [-1, 1].map(side => ({
      side, startAngle: (side < 0 ? -end : start) * degree, endAngle: (side < 0 ? -start : end) * degree,
      radius: undersideRadiusAt(floor), openingRadius: undersideRadiusAt(floor + HEADQUARTERS_HEIGHT),
      floor, ceiling: floor + HEADQUARTERS_HEIGHT
    }));
    // Angles run clockwise from north. The lower HQ bays widen past the B1 ramp bends.
    const outlooks = (floor, start, end, throat = start, turn = 0) => [-1, 1].map(side => ({
      floor, radius: undersideRadiusAt(floor), turn, throat: throat * degree,
      startAngle: (side < 0 ? -end : start) * degree, endAngle: (side < 0 ? -start : end) * degree
    }));
    const headquartersGallery = { floor: -7, startAngle: -15 * degree, endAngle: 15 * degree, radius: undersideRadiusAt(-7) };
    const headquartersOutlooks = [headquartersGallery, ...outlooks(-7, 146, 155.5), ...outlooks(HEADQUARTERS_FLOOR, 126, 153, 145.5, 33)];
    const headquartersBalconies = platforms(75, 88, -7);
    const basement = { floor: -23.5, ceiling: -13.75, balconyFloor: -18, innerRadius: 12.5, height: HEADQUARTERS_HEIGHT,
      rockCover: HEADQUARTERS_ROCK, room: { x: 0, z: 0, radius: 16 }, balconies: platforms(69.5, 83.5, -18),
      ramps: headquartersFrames.map((f, i) => passage(f, i, true)) };
    basement.outlooks = [...outlooks(basement.floor, 58.5, 74),
      ...outlooks(basement.floor, 106, 150), ...outlooks(basement.balconyFloor, 146, 159)];
    const basementHole = basement.hole = { x: 0, z: 0, radius: 4, mouthRadius: 4.5, rimDepth: 0.5, floor: basement.floor, bottom: -Math.ceil(undersideDepthAt(0) / UNIT) * UNIT };
    // Each bearing carries its permanent door number. A legacy coordinate is a key, never a position.
    const bedrooms = (deep, legacy, tiers) => {
      const width = 7.5, depth = 9;
      const rooms = [], walk = deep ? basement.room.radius : HEADQUARTERS_ROOM.radius;
      for (const [floor, radius, bearings] of tiers) {
        for (const [index, bearing] of bearings) {
          const angle = bearing * degree, at = r => ({ x: r * Math.sin(angle), z: -r * Math.cos(angle) });
          const old = legacy[index];
          rooms.push({ index, roomKey: old ?? (deep ? "B1-" : "HQ-") + index, legacy: !!old,
            basement: deep, balcony: floor === (deep ? basement.balconyFloor : -7), angle, radius, ...at(radius),
            width, depth, corridorWidth: 2.6, height: HEADQUARTERS_HEIGHT, window: true, floor,
            ceiling: floor + HEADQUARTERS_HEIGHT, approach: at(walk - 1.25), entrance: at(walk + 0.25), back: at(radius + depth / 2 - 0.2) });
        }
      }
      return rooms;
    };
    const headquartersRooms = bedrooms(false, {
      2: "10.915214,-7,20.528532", 3: "5.624684,-7,22.559376", 4: "0,-7,23.25", 6: "-10.915214,-7,20.528532",
      9: "-16.371673,-7,-14.043533", 10: "16.371673,-7,-14.043533"
    }, [
      [-12.5, 33, [[2, 90.97], [3, 163.25], [4, 180], [6, -163.25], [9, -41.35], [10, 41.35], [11, -90.97],
        [12, 8.27], [13, -8.27], [14, 24.81], [15, -24.81], [18, 57.89], [19, -57.89], [20, 74.43], [21, -74.43]]],
      [-7, 36.75, [[22, 23.04], [23, -23.04], [24, 37.68], [25, -37.68], [28, 52.32], [29, -52.32],
        [30, 66.96], [31, -66.96], [32, 164.5], [33, -164.5], [34, 180]]]
    ]);
    basement.rooms = bedrooms(true, {
      0: "-13.7888,-12.5,-11.570177", 1: "-9,-12.5,-15.588457", 2: "-3.125667,-12.5,-17.72654",
      3: "3.125667,-12.5,-17.72654", 4: "9,-12.5,-15.588457", 5: "13.7888,-12.5,-11.570177",
      6: "10.065472,-12.5,14.922676", 7: "3.434562,-12.5,17.669289",
      8: "-3.434562,-12.5,17.669289", 9: "-10.065472,-12.5,14.922676"
    }, [
      [-18, 28, [[0, -52.25], [1, -31.25], [2, -10.25], [3, 10.25], [4, 31.25], [5, 52.25]]],
      [-23.5, 21, [[6, 165.75], [7, 90], [8, -165.75], [9, -90], [10, 14.25], [11, -14.25], [12, 42.75], [13, -42.75]]],
      [-18, 28, [[16, 169.95], [17, -169.95]]]
    ]);
    const carveHeadquartersColumn = (gx, gz, floor, ceiling, deep = false, ceilingMaterial = P.inner) => {
      const floorGy = SURFACE - 1 + Math.round(floor / UNIT);
      const ceilingGy = SURFACE + Math.round(ceiling / UNIT);
      grid.set(gx, floorGy, gz, P.floor);
      for (let gy = floorGy + 1; gy < ceilingGy; gy++) grid.set(gx, gy, gz, 0);
      if (grid.has(gx, ceilingGy, gz)) grid.set(gx, ceilingGy, gz, ceilingMaterial);
      if (!deep) lowerCavities[gx * SZ + gz] = hallInterval(floor, ceiling);
      for (let gy = floorGy + 1; gy < ceilingGy; gy++) {
        if (grid.has(gx + 1, gy, gz)) grid.set(gx + 1, gy, gz, strata((gx + 1) * UNIT + ORIGIN.x, gz * UNIT + ORIGIN.z, gy));
        if (grid.has(gx - 1, gy, gz)) grid.set(gx - 1, gy, gz, strata((gx - 1) * UNIT + ORIGIN.x, gz * UNIT + ORIGIN.z, gy));
        if (grid.has(gx, gy, gz + 1)) grid.set(gx, gy, gz + 1, strata(gx * UNIT + ORIGIN.x, (gz + 1) * UNIT + ORIGIN.z, gy));
        if (grid.has(gx, gy, gz - 1)) grid.set(gx, gy, gz - 1, strata(gx * UNIT + ORIGIN.x, (gz - 1) * UNIT + ORIGIN.z, gy));
      }
    };
    const carveBalconyOpening = (balcony) => {
      const reach = balcony.openingRadius + UNIT, gx0 = Math.max(0, Math.floor((-reach - ORIGIN.x) / UNIT)), gx1 = Math.min(SX - 1, Math.ceil((reach - ORIGIN.x) / UNIT));
      const gz0 = Math.max(0, Math.floor((-reach - ORIGIN.z) / UNIT)), gz1 = Math.min(SZ - 1, Math.ceil((reach - ORIGIN.z) / UNIT));
      const floorGy = SURFACE - 1 + Math.round(balcony.floor / UNIT), ceilingGy = SURFACE + Math.round(balcony.ceiling / UNIT);
      for (let gx = gx0; gx <= gx1; gx++) {
        const x = (gx + 0.5) * UNIT + ORIGIN.x;
        for (let gz = gz0; gz <= gz1; gz++) {
          const z = (gz + 0.5) * UNIT + ORIGIN.z, radius = Math.hypot(x, z);
          if (radius < balcony.radius || radius >= balcony.openingRadius) continue;
          const angle = Math.atan2(x, -z);
          if (!insideBalcony(balcony, radius, angle)) continue;
          for (let gy = floorGy + 1; gy < ceilingGy; gy++) grid.set(gx, gy, gz, 0);
        }
      }
    };
    const insideBalcony = (balcony, radius, angle) => {
      let start = balcony.startAngle, end = balcony.endAngle;
      const join = balcony.roomJoin;
      if (join && radius < join.toRadius) {
        const t = clamp((radius - join.fromRadius) / (join.toRadius - join.fromRadius), 0, 1);
        const boundary = join.angle + ((balcony.side < 0 ? end : start) - join.angle) * t;
        if (balcony.side < 0) end = boundary;
        else start = boundary;
      }
      return angle > start && angle < end;
    };
    const rampProbe = { distance: 0, floor: 0 };
    const sampleRamp = (ramp, x, z, out) => {
      let distance = Infinity, floor = 0, station = 0;
      for (let i = 1; i < ramp.samples.length; i++) {
        const a = ramp.samples[i - 1], b = ramp.samples[i], dx = b.x - a.x, dz = b.z - a.z;
        const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
        const ex = x - a.x - dx * t, ez = z - a.z - dz * t, d = ex * ex + ez * ez;
        if (d < distance) { distance = d; floor = a.y + (b.y - a.y) * t; station = a.s + (b.s - a.s) * t; }
      }
      out.distance = Math.sqrt(distance);
      out.station = station;
      out.floor = floor;
    };
    const roomAxes = new Map();
    const insideRoom = (room, x, z) => {
      let axes = roomAxes.get(room);
      if (!axes) {
        // reach covers both room and corridor from the room's centre.
        const sx = Math.sin(room.angle), sz = -Math.cos(room.angle), approach = (room.approach.x - room.x) * sx + (room.approach.z - room.z) * sz;
        const reach = Math.hypot(Math.max(room.depth / 2, Math.abs(approach)), Math.max(room.width, room.corridorWidth ?? room.width - 1.3) / 2) + UNIT;
        roomAxes.set(room, axes = { sx, sz, reach2: reach * reach });
      }
      if ((x - room.x) * (x - room.x) + (z - room.z) * (z - room.z) > axes.reach2) return false;
      const sx = axes.sx, sz = axes.sz;
      const dx = x - room.x, dz = z - room.z, along = dx * sx + dz * sz, across = Math.abs(dx * -sz + dz * sx);
      const lateral = dx * -sz + dz * sx, depth = Math.abs(along), approach = (room.approach.x - room.x) * sx + (room.approach.z - room.z) * sz;
      // Break exact half-cell ties the same way at both cardinal walls.
      return lateral >= -room.width / 2 - 1e-8 && lateral < room.width / 2 - 1e-8 && depth < room.depth / 2 && across + depth < (room.width + room.depth) / 2 - 0.25 || along > approach && along < -room.depth / 2 + 1.15 && across < (room.corridorWidth ?? room.width - 1.3) / 2;
    };
    // Stone tunnel walls keep their voxels; their walking surfaces are continuous slopes.
    for (let ri = 0; ri < headquartersRamps.length; ri++) {
      const ramp = headquartersRamps[ri];
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const sample of ramp.samples) {
        minX = Math.min(minX, sample.x - ramp.width / 2);
        maxX = Math.max(maxX, sample.x + ramp.width / 2);
        minZ = Math.min(minZ, sample.z - ramp.width / 2);
        maxZ = Math.max(maxZ, sample.z + ramp.width / 2);
      }
      const gx0 = Math.max(0, Math.floor((minX - ORIGIN.x) / UNIT)), gx1 = Math.min(SX - 1, Math.ceil((maxX - ORIGIN.x) / UNIT));
      const gz0 = Math.max(0, Math.floor((minZ - ORIGIN.z) / UNIT)), gz1 = Math.min(SZ - 1, Math.ceil((maxZ - ORIGIN.z) / UNIT));
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = (gx + 0.5) * UNIT + ORIGIN.x;
        for (let gz = gz0; gz <= gz1; gz++) { if (due(slice, 63)) yield* pause(slice);
          const wz = (gz + 0.5) * UNIT + ORIGIN.z;
          sampleRamp(ramp, wx, wz, rampProbe);
          if (rampProbe.distance > ramp.width / 2 || (wx - ramp.from.x) * ramp.axis.x + (wz - ramp.from.z) * ramp.axis.z < -0.5) continue;
          const floor = rampProbe.floor;
          rampCells[gx * SZ + gz] = ri + 1;
          rampStations[gx * SZ + gz] = rampProbe.station;
          const frame = headquartersFrames[ri], dx = wx - frame.x, dz = wz - frame.z;
          const along = dx * frame.ox + dz * frame.oz, across = Math.abs(dz * frame.ox - dx * frame.oz);
          const ceiling = Math.ceil((floor + 3.5) / UNIT) * UNIT + (floor > -7 ? UNIT : 0);
          // The ramp ceiling begins as an exposed lintel and remains visible
          // down the open stairwell. Keep it in the cliff palette throughout
          // instead of introducing a black interior-material strip.
          const ceilingMaterial = strata(wx, wz, SURFACE + Math.round(ceiling / UNIT));
          carveHeadquartersColumn(gx, gz, Math.max(HEADQUARTERS_FLOOR - UNIT, Math.floor(floor / UNIT) * UNIT - UNIT), ceiling, false, ceilingMaterial);
          if (along > frame.e - 0.48 && along < ROOM.to && across < ROOM.w / 2) {
            const index = frames.indexOf(frame) + 1;
            for (let gy = SURFACE + Math.floor(floor / UNIT) - 1; gy < SURFACE + Math.ceil((floor + 3.5) / UNIT); gy++) {
              if (!grid.has(gx, gy, gz)) markCave(matrixCaves, grid.index(gx, gy, gz), index);
            }
          }
        }
      }
    }
    // Separate intervals on the perimeter, a single open volume in the middle.
    for (const deep of [false, true]) {
      const floor = deep ? basement.floor : HEADQUARTERS_FLOOR, balcony = floor + 5.5;
      const inner = deep ? basement.innerRadius : 21, outer = deep ? basement.room.radius : HEADQUARTERS_ROOM.radius;
      const rooms = deep ? basement.rooms : headquartersRooms, decks = deep ? basement.balconies : headquartersBalconies;
      const galleries = deep ? basement.outlooks : headquartersOutlooks;
      const bottom = deep ? b1Floors : hqFloors, upper = deep ? basementCavities : lowerCavities;
      for (let gx = 0; gx < SX; gx++) { yield* pause(slice);
        const x = (gx + 0.5) * UNIT + ORIGIN.x;
        for (let gz = 0; gz < SZ; gz++) {
          const i = gx * SZ + gz, z = (gz + 0.5) * UNIT + ORIGIN.z, radius = Math.hypot(x, z);
          if (tops[i] === NONE || radius > decks[0].radius + UNIT) continue;
          const angle = Math.atan2(x, -z);
          let low = radius < outer, high = low;
          for (const deck of decks) if (radius < deck.radius && insideBalcony(deck, radius, angle)) high = true;
          if (radius >= outer) for (const bay of galleries) {
            if (radius >= bay.radius || angle <= bay.startAngle || angle >= bay.endAngle) continue;
            if (radius < bay.turn && Math.abs(angle) < bay.throat) continue;
            if (bay.floor === balcony) high = true;
            else low = true;
          }
          if (radius >= outer) for (const room of rooms) {
            if (!insideRoom(room, x, z)) continue;
            if (room.balcony) high = true;
            else low = true;
          }
          if (low) {
            const ceiling = (radius < inner ? balcony : floor) + HEADQUARTERS_HEIGHT;
            carveHeadquartersColumn(gx, gz, floor, ceiling, true);
            bottom[i] = hallInterval(floor, ceiling);
          }
          if (high && radius >= inner) {
            carveHeadquartersColumn(gx, gz, balcony, balcony + HEADQUARTERS_HEIGHT, true);
            upper[i] = hallInterval(balcony, balcony + HEADQUARTERS_HEIGHT);
          }
        }
      }
    }
    for (const balcony of headquartersBalconies) carveBalconyOpening(balcony);
    let rampGeometry = { verts: [], faces: [], lines: [] };
    for (let gx = 0; gx <= SX; gx++) {
      for (let gz = 0; gz <= SZ; gz++) { if (due(slice, 63)) yield* pause(slice);
        const ri = (gx < SX && gz < SZ && rampCells[gx * SZ + gz]) || (gx > 0 && gz < SZ && rampCells[(gx - 1) * SZ + gz]) || (gx < SX && gz > 0 && rampCells[gx * SZ + gz - 1]) || (gx > 0 && gz > 0 && rampCells[(gx - 1) * SZ + gz - 1]);
        if (!ri) continue;
        sampleRamp(headquartersRamps[ri - 1], gx * UNIT + ORIGIN.x, gz * UNIT + ORIGIN.z, rampProbe);
        rampHeights[gx * (SZ + 1) + gz] = rampProbe.floor;
      }
    }
    for (let gx = 0; gx < SX; gx++) {
      for (let gz = 0; gz < SZ; gz++) { if (due(slice, 63)) yield* pause(slice);
        if (!rampCells[gx * SZ + gz]) continue;
        const wx = gx * UNIT + ORIGIN.x, wz = gz * UNIT + ORIGIN.z, i = gx * (SZ + 1) + gz;
        const ramp = headquartersRamps[rampCells[gx * SZ + gz] - 1];
        const corners = [[wx, rampHeights[i], wz], [wx, rampHeights[i + 1], wz + UNIT], [wx + UNIT, rampHeights[i + SZ + 2], wz + UNIT], [wx + UNIT, rampHeights[i + SZ + 1], wz]], clipped = [], apron = [];
        for (let n = 0; n < 4; n++) {
          const a = corners[n], b = corners[(n + 1) % 4];
          const da = (a[0] - ramp.from.x) * ramp.axis.x + (a[2] - ramp.from.z) * ramp.axis.z, db = (b[0] - ramp.from.x) * ramp.axis.x + (b[2] - ramp.from.z) * ramp.axis.z;
          if (da >= 0) clipped.push(a);
          else apron.push(a);
          if ((da < 0) !== (db < 0)) {
            const t = da / (da - db), join = [a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t];
            clipped.push(join);
            apron.push(join);
          }
        }
        // The carve crosses the doorway by half a metre. Keep its meadow
        // half at the same level as rampFloorAt, up to the exact cut line.
        if (apron.length >= 3) {
          const base = rampGeometry.verts.length / 3;
          for (const p of apron) rampGeometry.verts.push(p[0], 0, p[2]);
          for (let n = 1; n < apron.length - 1; n++) rampGeometry.faces.push({ i: [base, base + n, base + n + 1], color: PALETTE[P.path], emissive: 0 });
        }
        if (clipped.length < 3) continue;
        const v = rampGeometry.verts.length / 3;
        for (const p of clipped) { rampGeometry.verts.push(...p); }
        const frame = headquartersFrames[rampCells[gx * SZ + gz] - 1], dx = wx + UNIT / 2 - frame.x, dz = wz + UNIT / 2 - frame.z;
        const along = dx * frame.ox + dz * frame.oz, across = Math.abs(dz * frame.ox - dx * frame.oz);
        const cave = along > frame.e - 0.48 && along < ROOM.to && across < ROOM.w / 2 ? frames.indexOf(frame) + 1 : 0;
        // Curving slopes are not coplanar quads: glyphs and collision use the renderer's exact triangles, including
        // the clipped doorway boundary.
        rampCollision[gx * SZ + gz] = (rampGeometry.faces.length << 2) | (clipped.length - 2);
        for (let n = 1; n < clipped.length - 1; n++) { rampGeometry.faces.push({ i: [v, v + n, v + n + 1], color: PALETTE[(Math.floor(gx / 4) + Math.floor(gz / 4)) % 5 === 0 ? P.stoneDark : P.floor], emissive: 0, headquartersRamp: true, matrixCave: cave, matrixWorldGlyphSurface: cave !== 0 }); }
      }
    }
    // The curved ramp tops are separate from their stepped voxel supports.
    // Close exposed boundary edges so balcony cuts cannot reveal that seam.
    for (let gx = 0; gx < SX; gx++) { yield* pause(slice); for (let gz = 0; gz < SZ; gz++) {
      const cell = gx * SZ + gz, ri = rampCells[cell];
      if (!ri) continue;
      const x = gx * UNIT + ORIGIN.x, z = gz * UNIT + ORIGIN.z, i = gx * (SZ + 1) + gz;
      const corners = [[x, rampHeights[i], z], [x, rampHeights[i + 1], z + UNIT], [x + UNIT, rampHeights[i + SZ + 2], z + UNIT], [x + UNIT, rampHeights[i + SZ + 1], z]];
      const base = hallFloor(lowerCavities[cell]);
      const neighbors = [gx ? rampCells[cell - SZ] : 0, gz + 1 < SZ ? rampCells[cell + 1] : 0, gx + 1 < SX ? rampCells[cell + SZ] : 0, gz ? rampCells[cell - 1] : 0];
      for (let edge = 0; edge < 4; edge++) {
        if (neighbors[edge] === ri) continue;
        const a = corners[edge], b = corners[(edge + 1) % 4];
        if (a[1] <= base + 1e-7 && b[1] <= base + 1e-7) continue;
        const v = rampGeometry.verts.length / 3;
        rampGeometry.verts.push(a[0], a[1], a[2], a[0], base, a[2], b[0], base, b[2], b[0], b[1], b[2]);
        rampGeometry.faces.push({ i: [v, v + 1, v + 2, v + 3], color: PALETTE[P.stoneDark], emissive: 0, headquartersRampSkirt: ri });
      }
    } }
    const basementRoutes = basement.ramps;
    for (let ri = 0; ri < basementRoutes.length; ri++) {
      const ramp = basementRoutes[ri];
      for (let gx = 0; gx < SX; gx++) { yield* pause(slice);
        const x = (gx + 0.5) * UNIT + ORIGIN.x;
        if (x * ramp.axis.x < 0 || Math.abs(x) > 32) continue;
        for (let gz = 0; gz < SZ; gz++) {
          const z = (gz + 0.5) * UNIT + ORIGIN.z, i = gx * SZ + gz;
          if (z < -11 || z > 25) continue;
          sampleRamp(ramp, x, z, rampProbe);
          if (rampProbe.distance > ramp.width / 2 || rampProbe.station === 0 && Math.hypot(x, z) < HEADQUARTERS_ROOM.radius) continue;
          basementCells[i] = ri + 1;
          basementStations[i] = rampProbe.station;
        }
      }
    }
    // Slopes use the same two triangles per voxel as their support queries.
    for (let gx = 0; gx <= SX; gx++) { yield* pause(slice); for (let gz = 0; gz <= SZ; gz++) {
      let ri = 0;
      for (let dx = -1; dx <= 0; dx++) { for (let dz = -1; dz <= 0; dz++) {
        const x = gx + dx, z = gz + dz, cell = x >= 0 && z >= 0 && x < SX && z < SZ ? basementCells[x * SZ + z] : 0;
        if (cell) ri = cell;
      } }
      if (!ri) continue;
      sampleRamp(basementRoutes[ri - 1], gx * UNIT + ORIGIN.x, gz * UNIT + ORIGIN.z, rampProbe);
      basementHeights[gx * (SZ + 1) + gz] = rampProbe.floor;
    } }
    for (let gx = 0; gx < SX; gx++) { yield* pause(slice); for (let gz = 0; gz < SZ; gz++) {
      const cell = gx * SZ + gz, ri = basementCells[cell];
      if (!ri) continue;
      const x = gx * UNIT + ORIGIN.x, z = gz * UNIT + ORIGIN.z, i = gx * (SZ + 1) + gz;
      const a = basementHeights[i], b = basementHeights[i + 1], c = basementHeights[i + SZ + 2], d = basementHeights[i + SZ + 1];
      const low = Math.min(a, b, c, d), high = Math.max(a, b, c, d), sloped = high - low > 1e-9;
      const floor = sloped ? Math.floor(low / UNIT) * UNIT - UNIT : low, ceiling = Math.ceil((high + HEADQUARTERS_HEIGHT) / UNIT) * UNIT + (sloped ? UNIT : 0);
      carveHeadquartersColumn(gx, gz, floor, ceiling, true);
      basementCavities[cell] = hallInterval(floor, ceiling);
      if (!sloped) continue;
      const v = rampGeometry.verts.length / 3;
      const cutawayFloorChannel = ri + 1;
      const cutawayFloorStation = 1 + Math.round(clamp(basementStations[cell] / basementRoutes[ri - 1].length, 0, 1) * 254);
      rampGeometry.verts.push(x, a, z, x, b, z + UNIT, x + UNIT, c, z + UNIT, x + UNIT, d, z);
      basementCollision[cell] = (rampGeometry.faces.length << 2) | 2;
      rampGeometry.faces.push({ i: [v, v + 1, v + 2], color: PALETTE[P.floor], emissive: 0, headquartersBasementRamp: ri, cutawayFloorChannel, cutawayFloorStation },
        { i: [v, v + 2, v + 3], color: PALETTE[P.floor], emissive: 0, headquartersBasementRamp: ri, cutawayFloorChannel, cutawayFloorStation });
    } }
    // The wider openings expose the outer edge of each lower ramp. Continue
    // its visible sides down to the carved support instead of leaving slivers
    // of sky between the smooth ramp and its stepped voxel base.
    for (let gx = 0; gx < SX; gx++) { yield* pause(slice); for (let gz = 0; gz < SZ; gz++) {
      const cell = gx * SZ + gz, ri = basementCells[cell];
      if (!ri) continue;
      const x = gx * UNIT + ORIGIN.x, z = gz * UNIT + ORIGIN.z, i = gx * (SZ + 1) + gz;
      const corners = [[x, basementHeights[i], z], [x, basementHeights[i + 1], z + UNIT], [x + UNIT, basementHeights[i + SZ + 2], z + UNIT], [x + UNIT, basementHeights[i + SZ + 1], z]];
      const base = hallFloor(basementCavities[cell]);
      const cutawayFloorChannel = ri + 1;
      const cutawayFloorStation = 1 + Math.round(clamp(basementStations[cell] / basementRoutes[ri - 1].length, 0, 1) * 254);
      const neighbors = [gx ? basementCells[cell - SZ] : 0, gz + 1 < SZ ? basementCells[cell + 1] : 0, gx + 1 < SX ? basementCells[cell + SZ] : 0, gz ? basementCells[cell - 1] : 0];
      for (let edge = 0; edge < 4; edge++) {
        if (neighbors[edge] === ri) continue;
        const a = corners[edge], b = corners[(edge + 1) % 4];
        if (a[1] <= base + 1e-7 && b[1] <= base + 1e-7) continue;
        const v = rampGeometry.verts.length / 3;
        rampGeometry.verts.push(a[0], a[1], a[2], a[0], base, a[2], b[0], base, b[2], b[0], b[1], b[2]);
        rampGeometry.faces.push({ i: [v, v + 1, v + 2, v + 3], color: PALETTE[P.stoneDark], emissive: 0, headquartersBasementRampSkirt: ri, cutawayFloorChannel, cutawayFloorStation });
      }
    } }
    for (const balcony of basement.balconies) { carveBalconyOpening(balcony); }
    // Central shaft opens through the underside leaving a broad walking ring; two shallow voxel steps bevel its
    // mouth, and render faces and footing use those same cells, with no decorative collision lip.
    const holeGX0 = Math.floor((basementHole.x - basementHole.mouthRadius - UNIT - ORIGIN.x) / UNIT), holeGX1 = Math.ceil((basementHole.x + basementHole.mouthRadius + UNIT - ORIGIN.x) / UNIT);
    const holeGZ0 = Math.floor((basementHole.z - basementHole.mouthRadius - UNIT - ORIGIN.z) / UNIT), holeGZ1 = Math.ceil((basementHole.z + basementHole.mouthRadius + UNIT - ORIGIN.z) / UNIT);
    const basementFloorGy = SURFACE + Math.round(basement.floor / UNIT) - 1;
    for (let gx = holeGX0; gx <= holeGX1; gx++) { yield* pause(slice); for (let gz = holeGZ0; gz <= holeGZ1; gz++) {
      const x = (gx + 0.5) * UNIT + ORIGIN.x, z = (gz + 0.5) * UNIT + ORIGIN.z, radius = Math.hypot(x - basementHole.x, z - basementHole.z);
      if (radius >= basementHole.mouthRadius + UNIT) continue;
      if (radius >= basementHole.mouthRadius) { grid.set(gx, basementFloorGy, gz, P.stoneDark); continue; }
      const shaft = radius < basementHole.radius;
      const floor = basement.floor - Math.min(basementHole.rimDepth, Math.ceil((basementHole.mouthRadius - radius) / UNIT) * UNIT);
      const bottomGy = shaft ? 0 : SURFACE + Math.round(floor / UNIT);
      for (let gy = bottomGy; gy <= basementFloorGy; gy++) { grid.set(gx, gy, gz, 0); }
      if (!shaft) {
        grid.set(gx, bottomGy - 1, gz, P.stoneDark);
        b1Floors[gx * SZ + gz] = hallInterval(floor, basement.ceiling);
      }
    } }
    // Window openings cut through the cliff, with solid stone below each sill.
    const headquartersWindows = [];
    for (let rampIndex = 0; rampIndex < headquartersRamps.length; rampIndex++) {
      const ramp = headquartersRamps[rampIndex];
      for (const sampleIndex of ramp.windowIndices) {
        const sample = ramp.samples[sampleIndex], angle = Math.atan2(sample.x, -sample.z);
        headquartersWindows.push({ kind: "ramp", cutawayChannel: rampIndex, cutawayStation: sample.s,
          cutawayCeiling: Math.ceil((sample.y + 3.5) / UNIT) * UNIT,
          x: sample.x, z: sample.z, floor: sample.y, y: sample.y + 2, sill: Math.ceil((sample.y + 1.05) / UNIT) * UNIT, angle, width: 3, height: 1.75 });
      }
    }
    for (let routeIndex = 0; routeIndex < basement.ramps.length; routeIndex++) {
      const ramp = basement.ramps[routeIndex];
      for (const sampleIndex of ramp.windowIndices) {
        const sample = ramp.samples[sampleIndex], angle = Math.atan2(sample.x, -sample.z), sill = Math.ceil((sample.y + 1.15) / UNIT) * UNIT, height = 1.75;
        headquartersWindows.push({ kind: "ramp", basement: true, rampIndex: ramp.index, sampleIndex, station: sample.s,
          cutawayChannel: routeIndex + 2, cutawayStation: sample.s,
          cutawayCeiling: Math.ceil((sample.y + HEADQUARTERS_HEIGHT + UNIT) / UNIT) * UNIT,
          x: sample.x, z: sample.z, floor: sample.y, y: sill + height / 2, sill, angle, width: 3, height });
      }
    }
    for (const room of [...headquartersRooms, ...basement.rooms]) {
      if (!room.window) continue;
      const sill = room.floor + 1, height = 2, at = room.windowAt || room.back;
      headquartersWindows.push({ kind: "room", roomIndex: room.index, basement: !!room.basement, x: at.x, z: at.z, floor: room.floor, y: sill + height / 2, sill, angle: room.windowAngle ?? room.angle, width: 3.5, height });
    }
    // Continue past the floor lip through the full overhang, including the last rock cell.
    for (const bay of [...headquartersOutlooks, ...basement.outlooks]) {
      const ceiling = bay.floor + HEADQUARTERS_HEIGHT;
      carveBalconyOpening({ ...bay, ceiling, openingRadius: undersideRadiusAt(ceiling) + 1 });
    }
    const windowCuts = new Map(), windowColumns = new Array(SX * SZ), windowGeometry = { verts: [], faces: [], lines: [] };
    let windowCutawayChannels = new Uint8Array(SX * SZ), windowCutawayStations = new Float32Array(SX * SZ), windowCutawayBottoms = new Float32Array(SX * SZ);
    const birdseyeWindowMask = new Uint8Array(SX * SZ), birdseyeWindowTops = new Float32Array(SX * SZ * 4).fill(-Infinity);
    const windowSightIds = new Map(), windowSightExact = new Map(), windowSightValues = [], windowSightIndices = [];
    const windowFlareWidth = 1.1, windowFlareHeight = 0.75;
    for (const [index, window] of headquartersWindows.entries()) {
      const sx = Math.sin(window.angle), sz = -Math.cos(window.angle), start = Math.hypot(window.x, window.z);
      window.index = index;
      window.outer = { x: sx * (RADIUS + 1), z: sz * (RADIUS + 1) };
      let edge = start + UNIT;
      // Size the flare against this window's actual shell including top and bottom edges, not the island's nominal
      // maximum radius.
      for (let radius = start; radius <= RADIUS + 1; radius += UNIT / 2) { yield* pause(slice); for (let y = window.sill - windowFlareHeight; y <= window.sill + window.height + windowFlareHeight; y += UNIT) {
        if (grid.has(Math.floor((sx * radius - ORIGIN.x) / UNIT), Math.floor((y - ORIGIN.y) / UNIT), Math.floor((sz * radius - ORIGIN.z) / UNIT))) edge = radius + UNIT;
      } }
      let innerRadius = start;
      if (window.kind === "ramp") {
        // Window marker sits on the ramp centerline; keep its rectangular opening unchanged through the corridor,
        // then flare past the real voxel wall at every corner of that opening.
        for (let across = -window.width / 2; across <= window.width / 2 + 1e-7; across += UNIT / 2) { yield* pause(slice); for (const y of [window.sill + 0.025, window.y, window.sill + window.height - 0.025]) {
          for (let radius = start; radius <= edge; radius += UNIT / 4) {
            const x = sx * radius - sz * across, z = sz * radius + sx * across;
            if (!grid.has(Math.floor((x - ORIGIN.x) / UNIT), Math.floor((y - ORIGIN.y) / UNIT), Math.floor((z - ORIGIN.z) / UNIT))) continue;
            innerRadius = Math.max(innerRadius, radius + UNIT * Math.SQRT2 / 2);
            break;
          }
        } }
      }
      window.flare = { edge, innerRadius, horizontal: windowFlareWidth, vertical: windowFlareHeight, frusta: [] };
    }
    // Keep rock between neighbouring mouths and stacked levels: the inner frame is fixed, only the exterior
    // reveal widens.
    for (let i = 0; i < headquartersWindows.length; i++) { for (let j = i + 1; j < headquartersWindows.length; j++) {
      const a = headquartersWindows[i], b = headquartersWindows[j], radius = Math.min(a.flare.edge, b.flare.edge);
      const angle = Math.abs(Math.atan2(Math.sin(a.angle - b.angle), Math.cos(a.angle - b.angle)));
      const aw = a.kind === "panorama" ? radius * (a.endAngle - a.startAngle) : a.width;
      const bw = b.kind === "panorama" ? radius * (b.endAngle - b.startAngle) : b.width;
      const gap = angle * radius - (aw + bw) / 2, vertical = Math.max(b.sill - a.sill - a.height, a.sill - b.sill - b.height);
      if (vertical < 0.75 + a.flare.vertical + b.flare.vertical) {
        const room = Math.max(0, (gap - 0.75) / 2);
        a.flare.horizontal = Math.min(a.flare.horizontal, room); b.flare.horizontal = Math.min(b.flare.horizontal, room);
      }
      if (gap < 0.75 + a.flare.horizontal + b.flare.horizontal && vertical > 0) {
        const room = Math.max(0, (vertical - 0.75) / 2);
        a.flare.vertical = Math.min(a.flare.vertical, room); b.flare.vertical = Math.min(b.flare.vertical, room);
      }
    } }
    // Keep the exact columns each authored frustum touches. Ramp apertures join
    // their route reveal; room apertures remove only the fitted lintel band for
    // their own underground level instead of using a rectangular proxy cut.
    const recordWindowCutaway = (window, column) => {
      if (window.kind === "room" || window.kind === "panorama") {
        const level = (window.basement ? 2 : 0) + (window.floor === (window.basement ? basement.floor : HEADQUARTERS_FLOOR) ? 1 : 0);
        window.birdseyeCutawayLevel = level;
        window.birdseyeCutawayColumns = (window.birdseyeCutawayColumns || 0) + 1;
        birdseyeWindowMask[column] |= 1 << level;
        birdseyeWindowTops[level * SX * SZ + column] = Math.max(birdseyeWindowTops[level * SX * SZ + column], window.sill + window.height);
      }
      if (window.cutawayChannel === undefined) return;
      const channel = window.cutawayChannel, owner = windowCutawayChannels[column] - 1;
      const stronger = owner < 0 || channel < 2 && owner >= 2;
      if (!stronger && (owner !== channel || window.cutawayStation >= windowCutawayStations[column])) return;
      windowCutawayChannels[column] = channel + 1;
      windowCutawayStations[column] = window.cutawayStation;
      windowCutawayBottoms[column] = window.cutawayCeiling;
    };
    // Each fragment stays inside its original cube. Reuse the box test below
    // to skip planes that contain the entire cube, leaving room for roundoff.
    const crossing = [];
    const cutColumn = (window, planes, lower, upper, gx, gz, x, z, cx, cz) => {
      const column = gx * SZ + gz;
      let recorded = false;
      for (let gy = Math.max(0, Math.floor((lower - ORIGIN.y) / UNIT)); gy < Math.min(SY, Math.ceil((upper - ORIGIN.y) / UNIT)); gy++) {
        const id = grid.index(gx, gy, gz), prior = windowCuts.get(id), color = prior ? prior.color : data[id];
        if (!color) continue;
        const y = gy * UNIT + ORIGIN.y;
        let outside = false, whollyInside = true, count = 0;
        for (const p of planes) {
          const mid = p[0] * cx + p[1] * (y + UNIT / 2) + p[2] * cz - p[3], reach = (Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2])) * UNIT / 2;
          if (mid - reach >= -1e-8) { outside = true; break; }
          if (mid + reach > 1e-8) whollyInside = false;
          if (mid + reach >= -1e-8) crossing[count++] = p;
        }
        if (outside) continue;
        if (!recorded) { recordWindowCutaway(window, column); recorded = true; }
        if (whollyInside) { data[id] = 0; windowCuts.delete(id); continue; }
        const remaining = [];
        for (const fragment of prior ? prior.fragments : [cutCube(x, y, z, UNIT)]) {
          let inside = fragment;
          for (let i = 0; i < count; i++) {
            const plane = crossing[i];
            const piece = clipCut(inside, plane, -1, window.index);
            if (piece) remaining.push(piece);
            if (i + 1 === count) break; // The last plane leaves only the opening to discard.
            inside = clipCut(inside, plane, 1, window.index);
            if (!inside) break;
          }
        }
        data[id] = 0;
        if (remaining.length) {
          const cuts = prior ? prior.cuts : [];
          cuts.push(planes);
          const matrixCave = prior ? prior.matrixCave : caveLabel(matrixCaves, id)
            || caveLabel(matrixCaves, id + SZ) || caveLabel(matrixCaves, id - SZ)
            || caveLabel(matrixCaves, id + 1) || caveLabel(matrixCaves, id - 1)
            || caveLabel(matrixCaves, id + SY * SZ) || caveLabel(matrixCaves, id - SY * SZ);
          windowCuts.set(id, { color, fragments: remaining, cuts, gx, gz, minX: x, minY: y, minZ: z, matrixCave });
        }
        else windowCuts.delete(id);
      }
    };
    for (const window of headquartersWindows) {
      const segments = window.kind === "panorama" ? 12 : 2;
      for (let segment = 0; segment < segments; segment++) {
        const span = window.kind === "panorama" ? (window.endAngle - window.startAngle) / segments : 0;
        const inner = window.kind !== "panorama" && segment === 1;
        const angle = span ? window.startAngle + span * (segment + 0.5) : window.angle;
        const sx = Math.sin(angle), sz = -Math.cos(angle), tx = -sz, tz = sx;
        const marker = Math.hypot(window.x, window.z), frame = window.flare.innerRadius;
        const start = span ? window.radius * Math.cos(span / 2) : inner ? marker - (window.kind === "room" ? UNIT * Math.SQRT2 : 0) : frame, end = inner ? frame : RADIUS + 1;
        const half = span ? window.radius * Math.sin(span / 2) : window.width / 2;
        const horizontal = inner ? 0 : span ? Math.tan(span / 2) : window.flare.horizontal / Math.max(UNIT, window.flare.edge - start);
        const vertical = inner ? 0 : window.flare.vertical / Math.max(UNIT, window.flare.edge - start);
        // The constant-width inner throat overlaps the room by one voxel diagonal, removing thin strips at the
        // quantized wall edge.
        const planes = [[-sx, 0, -sz, -start], [sx, 0, sz, end], [tx - horizontal * sx, 0, tz - horizontal * sz, half - horizontal * start], [-tx - horizontal * sx, 0, -tz - horizontal * sz, half - horizontal * start], [-vertical * sx, -1, -vertical * sz, -window.sill - vertical * start], [-vertical * sx, 1, -vertical * sz, window.sill + window.height - vertical * start]];
        window.flare.frusta.push({ angle, start, end, half, horizontal, vertical, planes, inner });
        const lower = window.sill - vertical * (end - start);
        // Keep basement flares below the upper slab without shortening a ramp's
        // original aperture, whose sill can sit above the basement room floor.
        const upper = Math.min(window.sill + window.height + vertical * (end - start), window.basement ? Math.max(basement.ceiling, window.sill + window.height) : Infinity);
        // The footprint test below passes only inside this rectangle; one spare column absorbs rounding.
        const reach = half + horizontal * (end - start) + UNIT;
        const spanX = Math.abs(tx) * reach, spanZ = Math.abs(tz) * reach;
        const minX = Math.min((start - UNIT) * sx, (end + UNIT) * sx) - spanX, maxX = Math.max((start - UNIT) * sx, (end + UNIT) * sx) + spanX;
        const minZ = Math.min((start - UNIT) * sz, (end + UNIT) * sz) - spanZ, maxZ = Math.max((start - UNIT) * sz, (end + UNIT) * sz) + spanZ;
        const gx0 = Math.max(0, Math.floor((minX - ORIGIN.x) / UNIT) - 2), gx1 = Math.min(SX - 1, Math.ceil((maxX - ORIGIN.x) / UNIT) + 1);
        const gz0 = Math.max(0, Math.floor((minZ - ORIGIN.z) / UNIT) - 2), gz1 = Math.min(SZ - 1, Math.ceil((maxZ - ORIGIN.z) / UNIT) + 1);
        for (let gx = gx0; gx <= gx1; gx++) { yield* pause(slice); for (let gz = gz0; gz <= gz1; gz++) {
          const x = gx * UNIT + ORIGIN.x, z = gz * UNIT + ORIGIN.z, cx = x + UNIT / 2, cz = z + UNIT / 2;
          if (cx * sx + cz * sz < start - UNIT || cx * sx + cz * sz > end + UNIT || Math.abs(cx * tx + cz * tz) > half + horizontal * (end - start) + UNIT) continue;
          cutColumn(window, planes, lower, upper, gx, gz, x, z, cx, cz);
        } }
      }
    }
    const flatAt = (points, axis, value, offset) => {
      for (let n = 0; n < points.length; n++) if (!(Math.abs(points[n][axis] - value - offset) < 1e-7)) return false;
      return true;
    };
    let windowFragmentCount = 0;
    // Reveal mesh and fragment pool are arguments so no surviving closure retains them.
    // Clipped cells often have identical triangle lists even when no two vertices
    // coincide. Intern the local indices exactly, retaining full precision positions.
    const triangleLayouts = new Map(), singleCuts = new Map();
    const sharedTriangles = indices => {
      let hash = 0;
      for (const i of indices) hash = (Math.imul(hash, 31) + i) | 0;
      search: while (triangleLayouts.has(hash)) {
        const layout = triangleLayouts.get(hash++);
        if (layout.i.length !== indices.length) continue;
        for (let i = 0; i < indices.length; i++) if (layout.i[i] !== indices[i]) continue search;
        return layout;
      }
      const layout = { i: new Uint16Array(indices) };
      triangleLayouts.set(hash, layout);
      return layout;
    };
    const addFragment = (cut, polygons, column, windowGeometry, pool) => {
      const points = [], triangles = [], exposed = [];
      for (const polygon of polygons) {
        const indices = polygon.points.map((p) => {
          let index = near(points, p);
          if (index < 0) { index = points.length; points.push(p); }
          return index;
        });
        for (let i = 1; i < indices.length - 1; i++) triangles.push(indices[0], indices[i], indices[i + 1]);
        if (!polygon.reveal) {
          let neighbor = -1;
          if (flatAt(polygon.points, 0, cut.minX, 0)) neighbor = grid.index(cut.gx - 1, Math.round((cut.minY - ORIGIN.y) / UNIT), cut.gz);
          else if (flatAt(polygon.points, 0, cut.minX, UNIT)) neighbor = grid.index(cut.gx + 1, Math.round((cut.minY - ORIGIN.y) / UNIT), cut.gz);
          else if (flatAt(polygon.points, 1, cut.minY, 0)) neighbor = grid.index(cut.gx, Math.round((cut.minY - ORIGIN.y) / UNIT) - 1, cut.gz);
          else if (flatAt(polygon.points, 1, cut.minY, UNIT)) neighbor = grid.index(cut.gx, Math.round((cut.minY - ORIGIN.y) / UNIT) + 1, cut.gz);
          else if (flatAt(polygon.points, 2, cut.minZ, 0)) neighbor = grid.index(cut.gx, Math.round((cut.minY - ORIGIN.y) / UNIT), cut.gz - 1);
          else if (flatAt(polygon.points, 2, cut.minZ, UNIT)) neighbor = grid.index(cut.gx, Math.round((cut.minY - ORIGIN.y) / UNIT), cut.gz + 1);
          if (neighbor < 0 || !data[neighbor] && !windowCuts.has(neighbor)) exposed.push(polygon);
          continue;
        }
        const a = polygon.points[0], b = polygon.points[1], c = polygon.points[2];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const frustum of headquartersWindows[polygon.windowIndex].flare.frusta) {
          if (!frustum.planes.some((p) => nx * p[0] + ny * p[1] + nz * p[2] < -1e-10 && polygon.points.every((point) => Math.abs(point[0] * p[0] + point[1] * p[1] + point[2] * p[2] - p[3]) < 1e-7))) continue;
          let visible = polygon.points;
          for (const plane of frustum.planes) { visible = clipPolygon(visible, plane[0], plane[1], plane[2], plane[3]); if (!visible) break; }
          if (visible) exposed.push({ ...polygon, points: visible });
        }
      }
      if (points.length < 4) return;
      const origin = points[0];
      let volume = 0;
      for (let n = 0; n < triangles.length; n += 3) {
        const a = points[triangles[n]], b = points[triangles[n + 1]], c = points[triangles[n + 2]];
        const ax = a[0] - origin[0], ay = a[1] - origin[1], az = a[2] - origin[2], bx = b[0] - origin[0], by = b[1] - origin[1], bz = b[2] - origin[2], cx = c[0] - origin[0], cy = c[1] - origin[1], cz = c[2] - origin[2];
        volume += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
      }
      if (Math.abs(volume) < 1e-11) return;
      const vertexStart = pool.vertices.length;
      for (let n = 0; n < points.length; n++) { const p = points[n]; pool.vertices.push(p[0], p[1], p[2]); }
      const planeIds = [];
      for (const polygon of polygons) {
        const a = polygon.points[0];
        for (let i = 2; i < polygon.points.length; i++) {
          const b = polygon.points[i - 1], c = polygon.points[i], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, length = Math.hypot(nx, ny, nz);
          if (length < 1e-12) continue;
          const px = nx / length, py = ny / length, pz = nz / length, distance = (nx * a[0] + ny * a[1] + nz * a[2]) / length;
          // Many fragments share a voxel or window plane: merge coefficients only far below the collision tolerance,
          // keeping the Float64 plane in one construction-time pool; identical coefficients print identically.
          const kx = Math.abs(px) < 1e-12 ? 0 : px, ky = Math.abs(py) < 1e-12 ? 0 : py, kz = Math.abs(pz) < 1e-12 ? 0 : pz;
          let exact = windowSightExact, next = exact.get(kx);
          if (!next) exact.set(kx, next = new Map());
          exact = next; next = exact.get(ky);
          if (!next) exact.set(ky, next = new Map());
          exact = next; next = exact.get(kz);
          if (!next) exact.set(kz, next = new Map());
          let id = next.get(distance);
          if (id === undefined) {
            const key = `${kx.toPrecision(12)},${ky.toPrecision(12)},${kz.toPrecision(12)},${distance.toPrecision(12)}`;
            id = windowSightIds.get(key);
            if (id === undefined) { id = windowSightValues.length / 4; windowSightIds.set(key, id); windowSightValues.push(px, py, pz, distance); }
            next.set(distance, id);
          }
          planeIds.push(id);
          break;
        }
      }
      for (const polygon of exposed) {
        const offset = windowGeometry.verts.length / 3;
        for (const p of polygon.points) windowGeometry.verts.push(...p);
        // Keep coplanar cuts together for Canvas shading and sorting; seven vertices leave room for height/near clips,
        // GL emits the same fan, and physical fragments keep closed triangles.
        for (let i = 1; i < polygon.points.length - 1; i += 5) {
          const indices = [offset];
          for (let k = i; k < Math.min(i + 6, polygon.points.length); k++) indices.push(offset + k);
          windowGeometry.faces.push({ i: indices, color: PALETTE[cut.color], emissive: 0, headquartersWindowReveal: polygon.reveal,
            windowIndex: polygon.windowIndex, cutawayColumn: column, matrixCave: cut.matrixCave, matrixLocalGlyphSurface: cut.matrixCave !== 0 });
        }
      }
      const sightOffset = windowSightIndices.length;
      for (const id of planeIds) windowSightIndices.push(id);
      windowColumns[column].push({ start: vertexStart, end: pool.vertices.length, triangles: sharedTriangles(triangles), sightOffset, sightCount: planeIds.length, cuts: cut.cuts, color: PALETTE[cut.color], matrixCave: cut.matrixCave, minY: cut.minY });
      windowFragmentCount++;
    };
    const fragmentPool = { vertices: [] };
    for (const cut of windowCuts.values()) {
      const column = cut.gx * SZ + cut.gz;
      if (!windowColumns[column]) windowColumns[column] = [];
      // Clipping is over. Many cubes now refer to the same single frustum.
      if (cut.cuts.length === 1) {
        const planes = cut.cuts[0], shared = singleCuts.get(planes);
        if (shared) cut.cuts = shared;
        else singleCuts.set(planes, cut.cuts);
      }
      for (const polygons of cut.fragments) { yield* pause(slice); addFragment(cut, polygons, column, windowGeometry, fragmentPool); }
      // Later neighbours only check membership of windowCuts. Drop the clipped
      // polygons before allocating the final vertex buffer.
      cut.fragments = null;
    }
    singleCuts.clear();
    windowCuts.clear();
    const windowPieces = yield* packWindowsSteps(windowColumns, fragmentPool.vertices, slice);
    fragmentPool.vertices.length = windowColumns.length = 0;
    triangleLayouts.clear();
    roomAxes.clear();
    const windowSightPlanes = new Float64Array(windowSightValues), windowSightRefs = new Uint32Array(windowSightIndices);
    windowSightIds.clear(); windowSightExact.clear(); windowSightValues.length = windowSightIndices.length = 0;
    // Walkable height is the lowest run's top.
    const surface = new Float32Array(SX * SZ);
    const land = new Uint8Array(SX * SZ);
    // Whole rows in memory order: state 0 air below, 1 in the lowest run, 2 above it.
    const run = new Uint8Array(SZ);
    const scanSlab = (gx) => {
      run.fill(0);
      const at = gx * SZ;
      for (let gy = 0; gy < SY; gy++) {
        const row = (gx * SY + gy) * SZ;
        for (let gz = 0; gz < SZ; gz++) {
          if (data[row + gz]) {
            if (run[gz] === 0) { run[gz] = 1; land[at + gz] = 1; }
            surface[at + gz] = (gy + 1 - SURFACE) * UNIT;
          } else if (run[gz] === 1) { run[gz] = 2; height[at + gz] = (gy - SURFACE) * UNIT; }
        }
      }
      for (let gz = 0; gz < SZ; gz++) if (run[gz] === 1) height[at + gz] = (SY - SURFACE) * UNIT;
    };
    for (let gx = 0; gx < SX; gx++) { if (due(slice)) yield* pause(slice); scanSlab(gx); }
    // Nothing below changes a cell, so the queries and the finished island read the packed grid.
    const packedGrid = yield* packGridSteps(data, slice);
    const ground = islandQueries({
      grid: packedGrid, land, surface, height, cavities, lowerCavities, hqFloors, b1Floors, basementCavities, basementCells,
      basementHeights, basementCollision, basement, rampCells, rampHeights, rampCollision, frontageCells,
      headquartersRamps, windowPieces
    });
    // The new half-hour caves branch off the ten and two o'clock trails. Share the exact
    // bend through the fork, then ease onto the branch with no corner at either end.
    const west = frames.find(s => s.id === "c10"), east = frames.find(s => s.id === "c2");
    for (const s of spokes) {
      if (s.id === "c930" || s.id === "c1030") s.parent = west;
      if (s.id === "c130" || s.id === "c230") s.parent = east;
    }
    const bearingAt = (s, r, wave, t) => {
      if (s.id === "c1") wave *= 1 - smooth((t - 0.5) / 0.35);
      const angle = s.angle + (-s.lean * TRAIL_LEAN + s.wobble * (s.lean ? Math.abs(wave) : wave)) / r;
      if (!s.id || r >= 29) return angle;
      // Follow the original spoke at the pile and ease to the new mouth after the fork.
      const start = s.parent || s;
      const trunk = start.trail + start.wobble * wave / r;
      return trunk + (angle - trunk) * smooth((r - 12) / 17);
    };
    // Master spokes are banana-independent; ring changes only clip this fixed mask.
    let masterPaths = new Uint8Array(PX * PZ);
    const masterList = [];
    // Meet the nearer end of each frontage along its own tangent, keeping the doorway clear; rasterize these
    // fixed curves once, the ring only clips them.
    for (const front of headquartersFronts) {
      const side = front.center.x * front.tangent.x + front.center.z * front.tangent.z > 0 ? -1 : 1;
      const end = { x: front.center.x + front.tangent.x * side * (front.halfLength - 1), z: front.center.z + front.tangent.z * side * (front.halfLength - 1) };
      const radius = Math.hypot(end.x, end.z), start = { x: end.x * MASTER_PATH_CENTER / radius, z: end.z * MASTER_PATH_CENTER / radius };
      const bend = { x: end.x + front.tangent.x * side * 4, z: end.z + front.tangent.z * side * 4 };
      const control = { x: start.x + (bend.x - start.x) * 0.48 - end.z / radius * side * 0.9, z: start.z + (bend.z - start.z) * 0.48 + end.x / radius * side * 0.9 };
      const samples = front.connector = [];
      for (let n = 0; n <= 48; n++) {
        const t = n / 48, u = 1 - t;
        samples.push({ x: u * u * u * start.x + 3 * u * u * t * control.x + 3 * u * t * t * bend.x + t * t * t * end.x, z: u * u * u * start.z + 3 * u * u * t * control.z + 3 * u * t * t * bend.z + t * t * t * end.z });
      }
      for (let n = 1; n < samples.length; n++) {
        const a = samples[n - 1], b = samples[n], dx = b.x - a.x, dz = b.z - a.z, length2 = dx * dx + dz * dz;
        const gx0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - PATH_HALF - ORIGIN.x) / PATH_UNIT)), gx1 = Math.min(PX - 1, Math.floor((Math.max(a.x, b.x) + PATH_HALF - ORIGIN.x) / PATH_UNIT));
        const gz0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - PATH_HALF - ORIGIN.z) / PATH_UNIT)), gz1 = Math.min(PZ - 1, Math.floor((Math.max(a.z, b.z) + PATH_HALF - ORIGIN.z) / PATH_UNIT));
        for (let gx = gx0; gx <= gx1; gx++) { yield* pause(slice); for (let gz = gz0; gz <= gz1; gz++) {
          const x = (gx + 0.5) * PATH_UNIT + ORIGIN.x, z = (gz + 0.5) * PATH_UNIT + ORIGIN.z;
          const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / length2, 0, 1);
          if ((x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2 < PATH_HALF * PATH_HALF && Math.hypot(x, z) >= MASTER_PATH_CENTER) masterPaths[gx * PZ + gz] = 1;
        } }
      }
    }
    let masterPathCount = 0, masterHashValue = 2166136261;
    const masterCell = (gx, gz, wx) => {
      const i = gx * PZ + gz, c = (gx >> 1) * SZ + (gz >> 1);
      if (!land[c]) return;
      const wz = (gz + 0.5) * PATH_UNIT + ORIGIN.z, r = Math.hypot(wx, wz);
      let path = !!masterPaths[i], headquartersPath = false;
      if (!path && meadow[c] && r >= MASTER_PATH_CENTER) {
        const theta = Math.atan2(wx, -wz);
        const t = (r - MASTER_PATH_CENTER) / (MEADOW - MASTER_PATH_CENTER), wave = Math.sin(t * Math.PI * 2);
        for (const s of spokes) {
          if (s === south && r >= MEADOW || s.parent && r <= 12) continue;
          const d = theta - bearingAt(s, r, wave, t);
          if (Math.abs(r * Math.atan2(Math.sin(d), Math.cos(d))) < PATH_HALF) {
            path = true;
            break;
          }
        }
      }
      if (!path && !meadow[c]) {
        if (Math.abs(wx) < PASS_HALF && wz < 0) {
          path = Math.abs(wx - pass.wobble * Math.sin((r - MEADOW) / (-GATE_Z - MEADOW) * Math.PI * 2)) < TRAIL_HALF;
        }
      }
      if (wz >= MEADOW && Math.abs(wx - southStairCenter(wz)) < PATH_HALF) path = true;
      for (let n = 0; n < headquartersFronts.length && !headquartersPath; n++) {
        const front = headquartersFronts[n], dx = wx - front.center.x, dz = wz - front.center.z;
        const across = dx * front.tangent.x + dz * front.tangent.z;
        const depth = dx * -front.tangent.z + dz * front.tangent.x;
        // Carry the dirt tiles to the diagonal apron, including the last
        // partial row of uncarved columns in front of each entrance.
        const threshold = Math.abs(across) < headquartersRamps[n].width / 2 && depth < -front.halfWidth && depth > -1.5;
        headquartersPath = (threshold || Math.abs(across) < front.halfLength && Math.abs(depth) < front.halfWidth) && tops[c] === 0;
      }
      const timechainAlong = wx * TIMECHAIN_X + wz * TIMECHAIN_Z;
      if (timechainAlong >= MASTER_PATH_CENTER && Math.abs(wx * TIMECHAIN_Z - wz * TIMECHAIN_X - timechainStairCenter(timechainAlong)) < PATH_HALF) path = true;
      if (headquartersPath) {
        path = true;
      }
      if (!path) return;
      masterPaths[i] = 1;
      masterList.push(i);
      masterPathCount++;
      masterHashValue = Math.imul(masterHashValue ^ i, 16777619);
    };
    for (let gx = 0; gx < PX; gx++) {
      const wx = (gx + 0.5) * PATH_UNIT + ORIGIN.x;
      for (let gz = 0; gz < PZ; gz++) { if (due(slice, 63)) yield* pause(slice); masterCell(gx, gz, wx); }
    }
    // Column scaffolding is done: null it out so the closures the island hands out do not retain it.
    masterPaths = tops = surfaces = bottoms = null;
    const masterPathHash = (masterHashValue >>> 0).toString(16).padStart(8, "0");
    // Walking centerlines reuse the rendered path mask's bends; master curves stay fixed and navigation clips
    // them to the growing ring.
    const centerlines = spokes.map((s) => {
      const points = [];
      for (let r = MASTER_PATH_CENTER; r <= MEADOW; r += PATH_UNIT) {
        const t = (r - MASTER_PATH_CENTER) / (MEADOW - MASTER_PATH_CENTER);
        const angle = bearingAt(s, r, Math.sin(t * Math.PI * 2), t);
        points.push({ x: Math.sin(angle) * r, z: -Math.cos(angle) * r });
      }
      return points;
    });
    for (const north of [true, false]) {
      const points = [];
      for (let r = MEADOW; r <= RADIUS; r += PATH_UNIT) {
        const x = north ? pass.wobble * Math.sin((r - MEADOW) / (-GATE_Z - MEADOW) * Math.PI * 2) : southStairCenter(r);
        points.push({ x, z: (north ? -1 : 1) * Math.sqrt(r * r - x * x) });
      }
      centerlines.push(points);
    }
    const timechainPath = [];
    for (let r = MASTER_PATH_CENTER; r <= RADIUS; r += PATH_UNIT) {
      const across = timechainStairCenter(r);
      timechainPath.push({ x: TIMECHAIN_X * r + TIMECHAIN_Z * across, z: TIMECHAIN_Z * r - TIMECHAIN_X * across });
    }
    centerlines.push(timechainPath);
    for (const front of headquartersFronts) {
      centerlines.push(front.connector);
      const points = [];
      for (let n = -front.halfLength + PATH_HALF; n <= front.halfLength - PATH_HALF; n += PATH_UNIT) { points.push({ x: front.center.x + front.tangent.x * n, z: front.center.z + front.tangent.z * n }); }
      centerlines.push(points);
    }
    const mouths = frames.map((f) => {
      const room = f.room || ROOM, inside = (room.from + room.to) / 2;
      return { id: f.id, clock: f.clock, angle: f.angle, x: f.x, z: f.z, ry: facing(f.axis), floorY: 0, room,
        inside: { x: f.x + f.ox * inside, z: f.z + f.oz * inside }, apron: { x: f.x - f.ox * 1.6, z: f.z - f.oz * 1.6 } };
    });
    // One byte per authored route records progress along the exact carved
    // ceiling footprint. Main-ramp cells win at physical overlaps so cutting
    // the lower route can never erase the upper ramp drawn above it.
    const cutawayPathKeys = new Uint32Array(SX * SZ);
    const cutawayPathBottoms = new Float32Array(SX * SZ);
    const cutawayPathLengths = new Float32Array(4);
    const cutawayPathInitial = new Uint8Array(4);
    const cutawayPathBottomByStation = new Float32Array(4 * 256).fill(Infinity);
    for (let channel = 0; channel < 2; channel++) {
      const ramp = headquartersRamps[channel];
      cutawayPathLengths[channel] = ramp.length;
      // At rest expose the authored mouth depth, independently of the shorter
      // planar floor throat used by movement. The first side window
      // joins the opening as the player enters instead of already being
      // visible from the lawn. Travel can extend this endpoint but never
      // contract it below the same world-space length.
      const initial = Math.min(ramp.length, ramp.cutawayEntranceLength);
      cutawayPathInitial[channel] = 1 + Math.round(initial / ramp.length * 254);
    }
    for (let channel = 2; channel < 4; channel++) {
      const ramp = basement.ramps[channel - 2];
      cutawayPathLengths[channel] = ramp.length;
      // One ramp-width of opening exposes the label and complete downhill
      // arrow, with a short margin before the retained ceiling begins.
      cutawayPathInitial[channel] = 1 + Math.round(Math.min(ramp.length, ramp.width) / ramp.length * 254);
    }
    for (let cell = 0; cell < cutawayPathKeys.length; cell++) { if (due(slice, 63)) yield* pause(slice);
      let channel = -1, station = 0, cavity = 0;
      const upper = rampCells[cell];
      if (upper && upper <= 2) {
        channel = upper - 1; station = rampStations[cell]; cavity = lowerCavities[cell];
      } else {
        const lower = basementCells[cell];
        if (lower && lower < 3) { channel = lower + 1; station = basementStations[cell]; cavity = basementCavities[cell]; }
      }
      if (channel < 0 || !cavity) continue;
      const length = cutawayPathLengths[channel] || 1;
      const encoded = 1 + Math.round(clamp(station / length, 0, 1) * 254);
      const bottom = hallCeiling(cavity);
      cutawayPathKeys[cell] = (encoded << (channel * 8)) >>> 0;
      cutawayPathBottoms[cell] = bottom;
      cutawayPathBottomByStation[channel * 256 + encoded] = Math.min(cutawayPathBottomByStation[channel * 256 + encoded], bottom);
    }
    // A ramp window's throat and flare continue beyond the centre corridor.
    // Extend the same route through only those authored cut columns so removing
    // the roof reveals the real aperture. Existing upper-ramp ownership wins;
    // a main-level window likewise wins over a lower route at a stacked cell.
    for (let cell = 0; cell < windowCutawayChannels.length; cell++) { if (due(slice, 63)) yield* pause(slice);
      const owner = windowCutawayChannels[cell];
      if (!owner) continue;
      const channel = owner - 1, current = cutawayPathKeys[cell];
      let currentChannel = -1;
      for (let index = 0; index < 4; index++) { if (current >>> (index * 8) & 255) { currentChannel = index; break; } }
      if (currentChannel >= 0 && (currentChannel < 2 || channel >= 2)) continue;
      const length = cutawayPathLengths[channel] || 1;
      const encoded = 1 + Math.round(clamp(windowCutawayStations[cell] / length, 0, 1) * 254);
      const bottom = windowCutawayBottoms[cell];
      cutawayPathKeys[cell] = (encoded << (channel * 8)) >>> 0;
      cutawayPathBottoms[cell] = bottom;
      cutawayPathBottomByStation[channel * 256 + encoded] = Math.min(cutawayPathBottomByStation[channel * 256 + encoded], bottom);
    }
    windowCutawayChannels = windowCutawayStations = windowCutawayBottoms = null;
    // A ramp only descends, but several voxel columns can quantize into one
    // station while other station bytes have no cell centre. Carry the lowest
    // known ceiling forward so the global floor scan advances one continuous
    // prefix instead of reopening a small skipped band.
    for (let channel = 0; channel < 4; channel++) {
      let bottom = Infinity;
      for (let station = 1; station <= 255; station++) {
        const at = channel * 256 + station;
        if (Number.isFinite(cutawayPathBottomByStation[at])) bottom = Math.min(bottom, cutawayPathBottomByStation[at]);
        cutawayPathBottomByStation[at] = bottom;
      }
    }
    const cutawayPaths = { keys: cutawayPathKeys, bottoms: cutawayPathBottoms, lengths: cutawayPathLengths,
      initial: cutawayPathInitial, bottomByStation: cutawayPathBottomByStation, width: SX, height: SZ, unit: UNIT, origin: ORIGIN,
      ramps: [headquartersRamps[0], headquartersRamps[1], basement.ramps[0], basement.ramps[1]] };
    const birdseyeWindowCeilings = new Float32Array([HEADQUARTERS_CEILING, HEADQUARTERS_FLOOR + HEADQUARTERS_HEIGHT, basement.ceiling, basement.floor + HEADQUARTERS_HEIGHT]);
    // The ground is hundreds of thousands of faces: they go straight into typed columns and never stand as objects.
    const mesh = BL.compactGeometry.createWriter();
    let roofOpening = null;
    const append = (part) => {
      const base = mesh.verts.length / 3;
      for (let n = 0; n < part.verts.length; n += 3) mesh.verts.push(part.verts[n], part.verts[n + 1], part.verts[n + 2]);
      for (const face of part.faces) mesh.faces.push({ ...face, i: face.i.map((n) => n + base) });
    };
    const roofMouth = roofHole && mouths.find(m => m.id === roofHole.id);
    if (roofMouth) {
      const sr = Math.sin(roofMouth.ry), cr = Math.cos(roofMouth.ry);
      const x = roofMouth.x + cr * roofHole.x + sr * roofHole.z, z = roofMouth.z - sr * roofHole.x + cr * roofHole.z;
      const top = ground.surfaceAt(x, z);
      roofOpening = { x, z, radius: roofHole.radius, y: top - 0.4, bottom: top - 1.3 };
    }
    // A face the roof opening meets goes in as what the cut leaves of it.
    const pushCut = (face) => {
      // A centimetre of clearance hides the voxel edge behind the rotated iron liner.
      const { x, z, bottom } = roofOpening, radius = roofHole.radius + 0.01, v = mesh.verts.data;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, top = -Infinity;
      for (const n of face.i) {
        minX = Math.min(minX, v[n * 3]); maxX = Math.max(maxX, v[n * 3]); top = Math.max(top, v[n * 3 + 1]);
        minZ = Math.min(minZ, v[n * 3 + 2]); maxZ = Math.max(maxZ, v[n * 3 + 2]);
      }
      if (maxX <= x - radius || minX >= x + radius || maxZ <= z - radius || minZ >= z + radius || top < bottom) { mesh.faces.push(face); return; }
      const piece = { verts: [], faces: [{ ...face, i: face.i.map((_, n) => n) }], lines: [] };
      for (const n of face.i) piece.verts.push(v[n * 3], v[n * 3 + 1], v[n * 3 + 2]);
      append(BL.models.cutCylinder(piece, x, z, radius, bottom));
    };
    const { lines, voxel } = yield* gridGeometrySteps(grid, { unit: UNIT, palette: PALETTE, origin: ORIGIN, matrixCaves,
      floorRooms: [...headquartersRooms, ...basement.rooms], cutawayPathKeys, cutawayPathBottoms, cutawayWindowMask: birdseyeWindowMask,
      cutawayWindowTops: birdseyeWindowTops, cutawayWindowCeilings: birdseyeWindowCeilings, into: { verts: mesh.verts, faces: roofOpening ? { push: pushCut } : mesh.faces } }, slice);
    const rampFaceOffset = mesh.faces.length;
    append(rampGeometry);
    yield* pause(slice);
    const windowOffset = mesh.verts.length / 3;
    for (let n = 0; n < windowGeometry.verts.length; n += 3) { if (due(slice, 63)) yield* pause(slice); mesh.verts.push(windowGeometry.verts[n], windowGeometry.verts[n + 1], windowGeometry.verts[n + 2]); }
    for (const face of windowGeometry.faces) { if (due(slice, 63)) yield* pause(slice);
      const { i, color, emissive, headquartersWindowReveal, windowIndex, cutawayColumn, matrixCave, matrixLocalGlyphSurface } = face;
      const pathKey = cutawayPathKeys[cutawayColumn];
      // The staging mesh has no other reader. Adopt its index list in place.
      for (let k = 0; k < i.length; k++) i[k] += windowOffset;
      mesh.faces.push({ i, color, emissive, headquartersWindowReveal, windowIndex, matrixCave, matrixLocalGlyphSurface,
        cutawayPathKey: pathKey, cutawayPathBottom: pathKey ? cutawayPathBottoms[cutawayColumn] : undefined,
        cutawayWindowMask: birdseyeWindowMask[cutawayColumn], cutawayWindowColumn: birdseyeWindowMask[cutawayColumn] ? cutawayColumn : -1 });
    }
    windowGeometry.verts.length = 0;
    // Every ramp and window is written before the vertices are welded for the consumers below.
    const welded = yield* weldSteps(mesh.verts.data, mesh.verts.length / 3, slice);
    yield* pause(slice);
    const geometry = mesh.finish({ lines, voxel }, welded.positions, welded.indices);
    const rockCaves = yield* compactCaveLabelsSteps(matrixCaves, geometry, grid, UNIT, ORIGIN, slice);
    matrixCaves = null;
    // Four half-spaces give each continuous ramp's triangular footprint and sloping top; its column supplies the
    // fifth, horizontal bottom plane.
    const rampFaceCount = rampGeometry.faces.length;
    const rampSight = new Float64Array(rampFaceCount * 17);
    for (let i = 0; i < rampFaceCount; i++) { if (due(slice, 63)) yield* pause(slice);
      const face = BL.compactGeometry.copyFace(geometry, rampFaceOffset + i), v = geometry.verts, a = face.i[0] * 3, b = face.i[1] * 3, c = face.i[2] * 3, at = i * 17;
      const ax = v[a], ay = v[a + 1], az = v[a + 2], bx = v[b] - ax, by = v[b + 1] - ay, bz = v[b + 2] - az, cx = v[c] - ax, cy = v[c + 1] - ay, cz = v[c + 2] - az;
      const determinant = bx * cz - bz * cx;
      if (Math.abs(determinant) < 1e-12) { rampSight[at + 16] = -Infinity; continue; }
      const sign = Math.sign(determinant), gradientX = (by * cz - cy * bz) / determinant, gradientZ = (bx * cy - cx * by) / determinant;
      for (let edge = 0; edge < 3; edge++) {
        const p = face.i[edge] * 3, q = face.i[(edge + 1) % 3] * 3, nx = (v[q + 2] - v[p + 2]) * sign, nz = (v[p] - v[q]) * sign, length = Math.hypot(nx, nz), k = at + edge * 4;
        rampSight[k] = nx / length; rampSight[k + 2] = nz / length; rampSight[k + 3] = (nx * v[p] + nz * v[p + 2]) / length;
      }
      const length = Math.hypot(gradientX, 1, gradientZ);
      rampSight[at + 12] = -gradientX / length; rampSight[at + 13] = 1 / length; rampSight[at + 14] = -gradientZ / length; rampSight[at + 15] = (ay - gradientX * ax - gradientZ * az) / length;
      rampSight[at + 16] = Math.max(ay, v[b + 1], v[c + 1]);
    }
    // A point ray visits only the voxels it crosses, clipping window fragments and ramp prisms once per column;
    // most columns hold neither, so rays cross them on voxels alone.
    const sightColumnWork = new Uint8Array(SX * SZ);
    for (let i = 0; i < SX * SZ; i++) { if (due(slice, 63)) yield* pause(slice); if (windowPieces.first[i + 1] > windowPieces.first[i] || rampCollision[i] || basementCollision[i]) sightColumnWork[i] = 1; }
    // Only data crosses the Worker and IndexedDB boundary. The Worker never
    // needs to assemble the live paths or queries it would immediately discard.
    const state = { version: SNAPSHOT.version, options: { seed, roofHole }, gridData: data,
      constants: { UNIT, SX, SY, SZ, PX, PZ, SURFACE, ORIGIN, RADIUS, MEADOW, DEPTH, RING_HALF, PATH_UNIT, PATH_CAPACITY, PATH_LIFT, GATE_Z, PASS_HALF, STAIR_TERRACE, TIMECHAIN, TIMECHAIN_X, TIMECHAIN_Z, POOL_APPROACH, POOL_X, POOL_Z, P, PALETTE, PATH_TILE, UNDER_SPHERE_CENTER, UNDER_SPHERE_RADIUS, HEADQUARTERS_CAVE, HEADQUARTERS_FLOOR, HEADQUARTERS_CEILING, HEADQUARTERS_HEIGHT, HEADQUARTERS_ROCK, HEADQUARTERS_ROOM },
      cavities, lowerCavities, hqFloors, b1Floors, basementCavities, basementCells, basementHeights, basementCollision, rampCells, rampHeights, rampCollision, frontageCells, height, surface, land, meadow, windowPieces, windowSightPlanes, windowSightRefs, headquartersRamps, headquartersRooms, headquartersWindows, headquartersOutlooks, headquartersBalconies, headquartersFronts, cutawayPaths, birdseyeWindowMask, birdseyeWindowTops, birdseyeWindowCeilings, geometry, roofOpening, rampFaceOffset, rockCaves, rampSight, sightColumnWork, masterList, masterPathCount, masterPathHash, centerlines, mouths, windowFragmentCount,
      basement, windowFaceCount: windowGeometry.faces.length };
    // What a snapshot saves: the packed mesh as it stands, and the grid in its runs.
    const saved = { ...state, grid: packedGrid };
    if (snapshotOnly) return saved;
    // A page that asked for classic meshes takes the faces as plain records.
    if (!BL.compactGeometry.enabled) state.geometry = BL.compactGeometry.unpack(geometry);
    const built = rememberIsland(cacheKey, finishIsland(state, packedGrid, ground));
    // Where the staged site can save an island, this build waits for terrain-cache.js to take it, without its flat cells.
    if (BL.terrainWorker) ISLANDS.get(cacheKey).unsaved = { cpu: Math.max(1, buildClock(slice) - began), state: { ...saved, gridData: null } };
    return built;
  };
  // The data of an island this page built itself and the CPU its build took, once; null for a restored one or one already taken.
  const takeUnsaved = (options) => {
    const entry = ISLANDS.get(islandKey(options)), unsaved = entry?.unsaved || null;
    if (entry) entry.unsaved = null;
    return unsaved;
  };
  // Drop and Orbit use an unperforated island. The hub has the Factory roof opening.
  const rememberIsland = (cacheKey, built) => {
    const scope = BL.models.track(() => ISLANDS.delete(cacheKey));
    scope.use();
    ISLANDS.set(cacheKey, { value: built, scope });
    return built;
  };
  // Fresh rock and validated snapshots become playable through the same code.
  // The builder already has ground queries because it needed them to cut the roof.
  const finishIsland = (state, grid = state.grid, ground = islandQueries({ ...state, grid })) => {
    const { PALETTE, PATH_TILE, HEADQUARTERS_ROOM } = state.constants;
    const { cavities, lowerCavities, hqFloors, b1Floors, basementCavities, basementCollision, rampCells, rampCollision,
      surface, land, meadow, windowPieces, windowSightPlanes, windowSightRefs, headquartersRamps, headquartersRooms,
      headquartersWindows, headquartersOutlooks, headquartersBalconies, headquartersFronts, cutawayPaths, birdseyeWindowMask,
      birdseyeWindowTops, birdseyeWindowCeilings, geometry, roofOpening, rampFaceOffset, windowFaceCount, rockCaves, rampSight, sightColumnWork,
      masterList, masterPathCount, masterPathHash, centerlines, mouths, windowFragmentCount } = state;
    const windows = readWindows(windowPieces), { first: firstPiece, minY: pieceMinY } = windows;
    const cellAt = grid.at, cellIndex = (gx, gy, gz) => (gx * SY + gy) * SZ + gz;
    const materialIdAt = (gx, gy, gz) => gx >= 0 && gy >= 0 && gz >= 0 && gx < SX && gy < SY && gz < SZ ? cellAt(cellIndex(gx, gy, gz)) : 0;
    // Collision, the camera and the cutaway ask for single ramp triangles all the time, so those few stay records, of
    // what they are asked for: corners, a colour shared by all that wear it, and which ramp they pave.
    const rampFaceAt = BL.compactGeometry.reader(geometry, ["headquartersRamp", "headquartersBasementRamp"]), rampColors = new Map();
    const rampFaces = Array.from({ length: geometry.faces.length - windowFaceCount - rampFaceOffset }, (_, n) => {
      const { i, headquartersRamp, headquartersBasementRamp } = rampFaceAt(rampFaceOffset + n), color = BL.compactGeometry.colorOf(geometry, rampFaceOffset + n), key = color.join();
      if (!rampColors.has(key)) rampColors.set(key, color);
      return { i: i.slice(), color: rampColors.get(key), headquartersRamp, headquartersBasementRamp };
    });
    const { column, rampFloorAt, heightAt, surfaceAt, forMesh, paths, basement } = ground;
    const { supportAt, rampTriangleTop, clearAt, voxelSegmentClearAt, hullClearAt, ceilingAt, smoothSupportAt,
      cavityAt, rampColumnAt, frontageColumnAt, isPath, isGrassAt, onLand } = forMesh(geometry, rampFaces);
    // The road's cells, then the quads they join into: a quarter as many on the open meadow, so those grow by need.
    const pathCells = new Int32Array(PATH_CAPACITY);
    let pathData = new Float32Array(8192 * 20);
    let pathCount = 0, pathVersion = 0, pathReflows = 0, ringPathCount = 0, visibleSpokeCount = 0;
    let requestedInner = 0, ringInner = 0, ringCenter = 0, ringOuter = 0, pathVisible = false;
    const tileInnerRadius = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - PATH_UNIT / 2), Math.max(0, Math.abs(z) - PATH_UNIT / 2));
    const markPathTile = (i) => {
      if (pathCount >= PATH_CAPACITY) throw new Error("Dynamic path instance capacity exceeded");
      paths[i] = 1;
      pathCells[pathCount++] = i;
    };
    const at = (x, z) => x >= 0 && z >= 0 && x < PX && z < PZ && paths[x * PZ + z] === 1;
    // The ring scans only its own square of cells; the spokes only their master list.
    const setPathRadius = (platformRadius) => {
      requestedInner = platformRadius + PATH_UNIT;
      const quantized = Math.ceil((requestedInner - 1e-9) / PATH_UNIT) * PATH_UNIT;
      if (quantized === ringInner) return false;
      ringInner = quantized;
      // Keep loading beside the pile, with a separate passing lane outside it.
      ringCenter = ringInner + RING_HALF;
      ringOuter = ringCenter + RING_HALF;
      pathVisible = ringOuter <= MEADOW;
      pathCount = 0;
      ringPathCount = 0;
      visibleSpokeCount = 0;
      paths.fill(0);
      if (pathVisible) {
        const g0 = Math.max(0, Math.floor((-ringOuter - ORIGIN.x) / PATH_UNIT)), g1 = Math.min(PX - 1, Math.ceil((ringOuter - ORIGIN.x) / PATH_UNIT));
        for (let gx = g0; gx <= g1; gx++) {
          const wx = (gx + 0.5) * PATH_UNIT + ORIGIN.x;
          for (let gz = g0; gz <= g1; gz++) {
            const i = gx * PZ + gz, c = (gx >> 1) * SZ + (gz >> 1);
            if (!land[c] || !meadow[c]) continue;
            const wz = (gz + 0.5) * PATH_UNIT + ORIGIN.z;
            const innerRadius = tileInnerRadius(wx, wz);
            if (innerRadius < ringInner || innerRadius >= ringOuter) continue;
            markPathTile(i);
            ringPathCount++;
          }
        }
      }
      for (let n = 0; n < masterList.length; n++) {
        const i = masterList[n], gx = Math.floor(i / PZ), gz = i % PZ;
        const wx = (gx + 0.5) * PATH_UNIT + ORIGIN.x, wz = (gz + 0.5) * PATH_UNIT + ORIGIN.z;
        if (tileInnerRadius(wx, wz) < ringOuter) continue;
        markPathTile(i);
        visibleSpokeCount++;
      }
      // Each tile carries which of its eight neighbours are road (1 +x, 2 -x, 4 +z, 8 -z, then 16 +x+z, 32 -x+z,
      // 64 +x-z, 128 -x-z) in its first parameter, stored as 1 + mask (road tiles are never emissive, so the slot is
      // free); the road shader cuts each tile along the marching-squares half line of those neighbours, which turns
      // the tile staircase into straight diagonals and curves.
      // Dirt is shaded in world space. Only fully surrounded, level cells
      // can share a quad. Keep the local coordinates of every cut edge.
      const cells = pathCount;
      pathCount = 0;
      let last = -2, lastHeight = 0;
      for (let t = 0; t < cells; t++) {
        const i = pathCells[t], gx = Math.floor(i / PZ), gz = i % PZ;
        const x = (gx + 0.5) * PATH_UNIT + ORIGIN.x, z = (gz + 0.5) * PATH_UNIT + ORIGIN.z;
        const y = surfaceAt(x, z) + PATH_LIFT;
        const mask = (at(gx + 1, gz) ? 1 : 0) + (at(gx - 1, gz) ? 2 : 0) + (at(gx, gz + 1) ? 4 : 0) + (at(gx, gz - 1) ? 8 : 0)
          + (at(gx + 1, gz + 1) ? 16 : 0) + (at(gx - 1, gz + 1) ? 32 : 0) + (at(gx + 1, gz - 1) ? 64 : 0) + (at(gx - 1, gz - 1) ? 128 : 0);
        const o = pathCount * 20;
        if (mask === 255 && i === last + 1 && y === lastHeight) {
          pathData[o - 20 + 10]++;
          pathData[o - 20 + 14] += PATH_UNIT / 2;
        } else {
          if (o === pathData.length) { const grown = new Float32Array(o + o / 2); grown.set(pathData); pathData = grown; }
          pathData[o] = pathData[o + 5] = pathData[o + 10] = pathData[o + 15] = 1;
          pathData[o + 12] = x;
          pathData[o + 13] = y;
          pathData[o + 14] = z;
          pathData[o + 16] = 1 + mask;
          pathCount++;
        }
        last = mask === 255 ? i : -2;
        lastHeight = y;
      }
      pathVersion++;
      pathReflows++;
      return true;
    };
    const overlapsPath = (x, z, radius) => {
      const gx0 = Math.max(0, Math.floor((x - radius - ORIGIN.x) / PATH_UNIT));
      const gx1 = Math.min(PX - 1, Math.floor((x + radius - ORIGIN.x) / PATH_UNIT));
      const gz0 = Math.max(0, Math.floor((z - radius - ORIGIN.z) / PATH_UNIT));
      const gz1 = Math.min(PZ - 1, Math.floor((z + radius - ORIGIN.z) / PATH_UNIT));
      const half = PATH_UNIT / 2, radius2 = radius * radius;
      for (let gx = gx0; gx <= gx1; gx++) {
        const cx = (gx + 0.5) * PATH_UNIT + ORIGIN.x;
        const dx = Math.max(0, Math.abs(cx - x) - half);
        for (let gz = gz0; gz <= gz1; gz++) {
          const i = gx * PZ + gz;
          if (!paths[i]) continue;
          const cz = (gz + 0.5) * PATH_UNIT + ORIGIN.z;
          const dz = Math.max(0, Math.abs(cz - z) - half);
          if (dx * dx + dz * dz <= radius2) return true;
        }
      }
      return false;
    };
    // The rainforest approach has no painted path, but all three terrace cuts must stay clear of scenery.
    const onSideTerrace = (x, z, radius) => {
      const along = Math.abs(x) * POOL_X + z * POOL_Z;
      return along + radius >= TIMECHAIN.from - 1 && along - radius <= RADIUS
        && Math.abs(Math.abs(x) * POOL_Z - z * POOL_X) <= TIMECHAIN.halfWidth + TIMECHAIN.blend + radius;
    };
    const overlapsStairs = (x, z, radius) => {
      if (z + radius >= STAIR_TERRACE.from - 1 && Math.abs(x) <= STAIR_TERRACE.halfWidth + STAIR_TERRACE.blend + radius) return true;
      return onSideTerrace(x, z, radius);
    };
    const stairAt = (x, y, z) => {
      const i = column(x, z);
      if (i < 0) return false;
      if (rampCells[i] && Math.abs(rampFloorAt(x, z) - y) <= UNIT + 0.05) return true;
      if (Math.abs(surfaceAt(x, z) - y) > UNIT + 0.05) return false;
      if (Math.abs(x) < PASS_HALF && z < -MEADOW && z > -RADIUS) return true;
      if (z >= STAIR_TERRACE.from - 1 && z <= STAIR_TERRACE.from + STAIR_TERRACE.top * 2 + 1
        && Math.abs(x) < STAIR_TERRACE.halfWidth + STAIR_TERRACE.blend) return true;
      return onSideTerrace(x, z, 0);
    };
    const path = {
      geometry: PATH_TILE,
      get instanceData() { return pathData; },
      centerlines,
      get version() { return pathVersion; },
      setRadius: setPathRadius,
      overlaps: overlapsPath,
      apply(node) {
        node.instanceData = pathData;
        node.instanceCount = pathCount;
        node.instanceVersion = pathVersion;
        node.visible = pathCount > 0;
      },
      debug: {
        get active() { return pathVisible; },
        get requestedInnerRadius() { return requestedInner; },
        get ringInnerRadius() { return ringInner; },
        get ringCenterRadius() { return ringCenter; },
        get ringOuterRadius() { return ringOuter; },
        get ringLoadingRadius() { return ringInner + RING_HALF / 2; },
        get ringTrafficRadius() { return ringOuter - RING_HALF / 2; },
        get quantizedRadius() { return ringInner; },
        get visibleInstanceCount() { return pathCount; },
        masterSpokeCellCount: masterPathCount,
        get visibleSpokeCellCount() { return visibleSpokeCount; },
        get ringCellCount() { return ringPathCount; },
        get clippedSpokeCellCount() { return masterPathCount - visibleSpokeCount; },
        masterMaskBuildCount: 1,
        masterMaskHash: masterPathHash,
        bufferCapacity: PATH_CAPACITY,
        get reflowCount() { return pathReflows; }
      }
    };
    const windowPieceAt = (x, y, z) => {
      const at = column(x, z);
      for (let piece = firstPiece[at], end = firstPiece[at + 1]; piece < end; piece++) {
        if (y < pieceMinY[piece] || y >= pieceMinY[piece] + UNIT) continue;
        // Occupancy includes internal faces shared by adjacent fragments: a zero-size swept body treats each as a
        // harmless touch, else it reports an infinitesimal air seam through solid rock.
        const v = windows.vertices(piece), indices = windows.triangles(piece).i;
        let inside = true;
        for (let n = 0; n < indices.length; n += 3) {
          const a = indices[n] * 3, b = indices[n + 1] * 3, c = indices[n + 2] * 3;
          const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], vx = v[c] - v[a], vy = v[c + 1] - v[a + 1], vz = v[c + 2] - v[a + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const distance = nx * (x - v[a]) + ny * (y - v[a + 1]) + nz * (z - v[a + 2]);
          if (distance > 0 && distance * distance > 1e-18 * (nx * nx + ny * ny + nz * nz)) { inside = false; break; }
        }
        if (inside) return piece;
      }
      return -1;
    };
    const voxelMaterialAt = (x, y, z) => {
      const material = materialIdAt(Math.floor((x - ORIGIN.x) / UNIT), Math.floor((y - ORIGIN.y) / UNIT), Math.floor((z - ORIGIN.z) / UNIT));
      if (material) return PALETTE[material];
      const piece = windowPieceAt(x, y, z);
      return piece < 0 ? null : windows.color(piece);
    };
    const solidAt = (x, y, z) => voxelMaterialAt(x, y, z) !== null;
    const rockCaveCell = (gx, gy, gz) => {
      for (let n = 0; n < rockCaves.regions.length; n++) {
        const region = rockCaves.regions[n], x = gx - region.x, y = gy - region.y, z = gz - region.z;
        if (x < 0 || y < 0 || z < 0 || x >= region.sx || y >= region.sy || z >= region.sz) continue;
        const cave = region.data[(x * region.sy + y) * region.sz + z];
        if (cave) return cave;
      }
      return 0;
    };
    // Match the nearest actual voxel boundary, not the cave's bounding box; unowned exterior air competes too, so
    // a thin cave roof keeps radial material on top while its underside follows the carved wave.
    let caveCell = -1;
    const caveOpen = new Uint8Array(6), caveOwner = new Int32Array(6);
    const rockCaveAt = (x, y, z) => {
      const px = (x - ORIGIN.x) / UNIT, py = (y - ORIGIN.y) / UNIT, pz = (z - ORIGIN.z) / UNIT;
      const gx = Math.floor(px), gy = Math.floor(py), gz = Math.floor(pz);
      if (gx < 0 || gy < 0 || gz < 0 || gx >= SX || gy >= SY || gz >= SZ) return 0;
      if (!materialIdAt(gx, gy, gz)) {
        // Window cuts leave solid convex pieces in empty cells; ownership matches that of their rendered faces.
        const piece = windowPieceAt(x, y, z);
        return piece < 0 ? rockCaveCell(gx, gy, gz) : windows.cave[piece];
      }
      // A stone texture samples one voxel many times in a row; its open sides and owners never change, so cache
      // them for the last voxel.
      const cell = cellIndex(gx, gy, gz);
      if (cell !== caveCell) {
        caveCell = cell;
        for (let side = 0; side < 6; side++) {
          const axis = side >> 1, step = side & 1 ? 1 : -1;
          const nx = gx + (axis === 0 ? step : 0), ny = gy + (axis === 1 ? step : 0), nz = gz + (axis === 2 ? step : 0);
          caveOpen[side] = materialIdAt(nx, ny, nz) ? 0 : 1;
          caveOwner[side] = caveOpen[side] ? rockCaveCell(nx, ny, nz) : 0;
        }
      }
      let nearest = Infinity, owner = 0;
      for (let side = 0; side < 6; side++) {
        if (!caveOpen[side]) continue;
        const axis = side >> 1, positive = side & 1;
        const fraction = axis === 0 ? px - gx : axis === 1 ? py - gy : pz - gz, distance = positive ? 1 - fraction : fraction;
        if (distance > nearest) continue;
        const cave = caveOwner[side];
        if (distance < nearest || !cave) { nearest = distance; owner = cave; }
      }
      return owner;
    };
    // Returns shared palette RGB arrays (do not mutate); air and points outside the island return null.
    const rockMaterialAt = (x, y, z) => {
      const material = voxelMaterialAt(x, y, z);
      if (material) return material;
      const i = column(x, z);
      if (i < 0) return null;
      // Smooth ramps fill the gap between voxel base and rendered triangles: read the actual triangle colour,
      // including the main ramp's dark stone patches, instead of guessing from elevation.
      for (let layer = 0; layer < 2; layer++) {
        const range = layer ? basementCollision[i] : rampCollision[i];
        const base = hallFloor(layer ? basementCavities[i] : lowerCavities[i]);
        if (!range || y <= base + 1e-7) continue;
        for (let n = 0; n < (range & 3); n++) {
          const face = rampFaces[(range >>> 2) + n];
          if (rampTriangleTop(face, x, z, 0) > y + 1e-7) return face.color;
        }
      }
      return null;
    };
    const sightConvexHit = (planes, offset, count, x, y, z, dx, dy, dz, lo, hi, ids = null) => {
      let tangent = false;
      for (let i = 0; i < count; i++) {
        const n = ids ? ids[offset + i] * 4 : offset + i * 4;
        const nx = planes[n], ny = planes[n + 1], nz = planes[n + 2], distance = planes[n + 3] - nx * x - ny * y - nz * z, speed = nx * dx + ny * dy + nz * dz;
        if (Math.abs(speed) < 1e-12) { if (distance < -1e-9) return false; if (Math.abs(distance) <= 1e-9) tangent = true; }
        else {
          const t = distance / speed;
          if (speed > 0) hi = Math.min(hi, t); else lo = Math.max(lo, t);
          if (lo >= hi - 1e-12) return false;
        }
      }
      if (tangent) {
        const middle = (lo + hi) / 2, px = x + dx * middle, py = y + dy * middle, pz = z + dz * middle;
        for (let i = 0; i < count; i++) {
          const n = ids ? ids[offset + i] * 4 : offset + i * 4;
          const nx = planes[n], ny = planes[n + 1], nz = planes[n + 2];
          if (Math.abs(nx * dx + ny * dy + nz * dz) >= 1e-12 || Math.abs(planes[n + 3] - nx * x - ny * y - nz * z) > 1e-9) continue;
          // A tangent to an exposed face is clear; shared fragment/triangle planes inside the solid union must not
          // become transparent seams.
          if (!rockMaterialAt(px + nx * 1e-6, py + ny * 1e-6, pz + nz * 1e-6) || !rockMaterialAt(px - nx * 1e-6, py - ny * 1e-6, pz - nz * 1e-6)) return false;
        }
      }
      return lo < hi - 1e-12;
    };
    const sightCacheStats = { queries: 0, hits: 0 };
    const sightClearAt = (x, y, z, toX, toY, toZ, witness = null, slot = 0) => {
      const dx = toX - x, dy = toY - y, dz = toZ - z;
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-12) return rockMaterialAt(x, y, z) === null;
      if (witness) {
        sightCacheStats.queries++;
        const at = witness[slot];
        // Only actual, still-occupied voxels certify a hit. Shrink the cell and require a positive
        // interval well above the DDA tolerance: tangencies, tiny spans and partial rock fall through.
        // Rechecking occupancy and the current segment makes this independent of camera/terrain epochs.
        if (at >= 0 && at < grid.length && cellAt(at)) {
          const gz = at % SZ, gy = Math.floor(at / SZ) % SY, gx = Math.floor(at / (SY * SZ));
          let enter = 0, exit = 1;
          for (let axis = 0; axis < 3 && enter < exit; axis++) {
            const start = axis === 0 ? x : axis === 1 ? y : z, speed = axis === 0 ? dx : axis === 1 ? dy : dz;
            const min = (axis === 0 ? ORIGIN.x + gx * UNIT : axis === 1 ? ORIGIN.y + gy * UNIT : ORIGIN.z + gz * UNIT) + UNIT * 1e-7, max = min + UNIT * (1 - 2e-7);
            if (!speed) { if (start <= min || start >= max) exit = enter; }
            else {
              const a = (min - start) / speed, b = (max - start) / speed;
              enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b));
            }
          }
          if (exit - enter > 1e-7) { sightCacheStats.hits++; return false; }
        }
        witness[slot] = -1;
      }
      let lo = 0, hi = 1;
      for (let axis = 0; axis < 3; axis++) {
        const start = axis === 0 ? x : axis === 1 ? y : z, speed = axis === 0 ? dx : axis === 1 ? dy : dz, min = axis === 0 ? ORIGIN.x : axis === 1 ? ORIGIN.y : ORIGIN.z, max = min + (axis === 0 ? SX : axis === 1 ? SY : SZ) * UNIT;
        if (!speed) { if (start < min || start >= max) return true; }
        else {
          const a = (min - start) / speed, b = (max - start) / speed;
          lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
          if (lo >= hi - 1e-12) return true;
        }
      }
      let gx = clamp(Math.floor((x + dx * lo - ORIGIN.x) / UNIT), 0, SX - 1), gy = clamp(Math.floor((y + dy * lo - ORIGIN.y) / UNIT), 0, SY - 1), gz = clamp(Math.floor((z + dz * lo - ORIGIN.z) / UNIT), 0, SZ - 1);
      const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz), stepX = dx ? UNIT / Math.abs(dx) : Infinity, stepY = dy ? UNIT / Math.abs(dy) : Infinity, stepZ = dz ? UNIT / Math.abs(dz) : Infinity;
      let tx = dx ? (ORIGIN.x + (gx + (dx > 0 ? 1 : 0)) * UNIT - x) / dx : Infinity, ty = dy ? (ORIGIN.y + (gy + (dy > 0 ? 1 : 0)) * UNIT - y) / dy : Infinity, tz = dz ? (ORIGIN.z + (gz + (dz > 0 ? 1 : 0)) * UNIT - z) / dz : Infinity;
      let t = lo, previousColumn = -1;
      for (let step = 0; step < SX + SY + SZ + 3; step++) {
        const end = Math.min(tx, ty, tz, hi), column = gx * SZ + gz;
        if (end > t + 1e-12) {
          if (cellAt((gx * SY + gy) * SZ + gz)) {
            if (witness) witness[slot] = (gx * SY + gy) * SZ + gz;
            return false;
          }
          if (column !== previousColumn && sightColumnWork[column]) {
            const columnEnd = Math.min(tx, tz, hi), a = y + dy * t, b = y + dy * columnEnd, minY = Math.min(a, b), maxY = Math.max(a, b);
            for (let piece = firstPiece[column], end = firstPiece[column + 1]; piece < end; piece++) {
              if (minY > pieceMinY[piece] + UNIT || maxY < pieceMinY[piece]) continue;
              if (sightConvexHit(windowSightPlanes, windows.sightOffset[piece], windows.sightCount[piece], x, y, z, dx, dy, dz, t, columnEnd, windowSightRefs)) return false;
            }
            for (let layer = 0; layer < 2; layer++) {
              const range = layer ? basementCollision[column] : rampCollision[column];
              if (!range) continue;
              const base = hallFloor(layer ? basementCavities[column] : lowerCavities[column]);
              if (maxY <= base + 1e-9) continue;
              const bottom = dy ? (base - y) / dy : 0, start = dy > 0 ? Math.max(t, bottom) : t, finish = dy < 0 ? Math.min(columnEnd, bottom) : columnEnd;
              if (start >= finish - 1e-12) continue;
              for (let n = 0; n < (range & 3); n++) {
                const at = ((range >>> 2) + n) * 17;
                if (minY > rampSight[at + 16]) continue;
                if (sightConvexHit(rampSight, at, 4, x, y, z, dx, dy, dz, start, finish)) return false;
              }
            }
            previousColumn = column;
          }
        }
        if (end >= hi - 1e-12) break;
        if (tx <= end + 1e-12) { gx += sx; tx += stepX; if (gx < 0 || gx >= SX) break; }
        if (ty <= end + 1e-12) { gy += sy; ty += stepY; if (gy < 0 || gy >= SY) break; }
        if (tz <= end + 1e-12) { gz += sz; tz += stepZ; if (gz < 0 || gz >= SZ) break; }
        t = end;
      }
      return true;
    };
    // Conservative empty-volume certificate for batches of sight rays: partial window cells and sloping ramp
    // prisms keep their whole bounds, so uncertainty falls back to the exact ray query above.
    const sightBoxClearAt = (minX, minY, minZ, maxX, maxY, maxZ) => {
      const x0 = Math.max(0, Math.floor((minX - ORIGIN.x - 1e-7) / UNIT)), x1 = Math.min(SX - 1, Math.floor((maxX - ORIGIN.x + 1e-7) / UNIT));
      const y0 = Math.max(0, Math.floor((minY - ORIGIN.y - 1e-7) / UNIT)), y1 = Math.min(SY - 1, Math.floor((maxY - ORIGIN.y + 1e-7) / UNIT));
      const z0 = Math.max(0, Math.floor((minZ - ORIGIN.z - 1e-7) / UNIT)), z1 = Math.min(SZ - 1, Math.floor((maxZ - ORIGIN.z + 1e-7) / UNIT));
      if (x0 > x1 || y0 > y1 || z0 > z1) return true;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const column = x * SZ + z;
        for (let y = y0; y <= y1; y++) if (cellAt((x * SY + y) * SZ + z)) return false;
        for (let piece = firstPiece[column], end = firstPiece[column + 1]; piece < end; piece++) if (minY <= pieceMinY[piece] + UNIT && maxY >= pieceMinY[piece]) return false;
        for (let layer = 0; layer < 2; layer++) {
          const range = layer ? basementCollision[column] : rampCollision[column];
          if (!range) continue;
          const base = hallFloor(layer ? basementCavities[column] : lowerCavities[column]);
          if (maxY < base) continue;
          for (let n = 0; n < (range & 3); n++) if (minY <= rampSight[((range >>> 2) + n) * 17 + 16]) return false;
        }
      }
      return true;
    };
    const sightConvexBox = (planes, offset, count, minX, minY, minZ, maxX, maxY, maxZ, ids = null) => {
      for (let i = 0; i < count; i++) {
        const n = ids ? ids[offset + i] * 4 : offset + i * 4, nx = planes[n], ny = planes[n + 1], nz = planes[n + 2];
        if (nx * (nx < 0 ? minX : maxX) + ny * (ny < 0 ? minY : maxY) + nz * (nz < 0 ? minZ : maxZ) > planes[n + 3]) return false;
      }
      return true;
    };
    const sightCutBoxClear = (cuts, minX, minY, minZ, maxX, maxY, maxZ) => {
      for (let n = 0; n < cuts.length; n++) {
        const planes = cuts[n];
        let separate = false;
        for (let i = 0; i < planes.length; i++) {
          const p = planes[i], nearest = p[0] * (p[0] < 0 ? maxX : minX) + p[1] * (p[1] < 0 ? maxY : minY) + p[2] * (p[2] < 0 ? maxZ : minZ);
          if (nearest > p[3] + 1e-8) { separate = true; break; }
        }
        if (!separate) return false;
      }
      return true;
    };
    // Every part of a blocking cross-section must be rock: at a flared window certify the clipped cell volume
    // against one complete convex fragment, since sample points cannot rule out a narrow opening.
    const sightBoxSolidAt = (minX, minY, minZ, maxX, maxY, maxZ) => {
      minX -= 1e-7; minY -= 1e-7; minZ -= 1e-7; maxX += 1e-7; maxY += 1e-7; maxZ += 1e-7;
      const x0 = Math.floor((minX - ORIGIN.x) / UNIT), x1 = Math.floor((maxX - ORIGIN.x) / UNIT);
      const y0 = Math.floor((minY - ORIGIN.y) / UNIT), y1 = Math.floor((maxY - ORIGIN.y) / UNIT);
      const z0 = Math.floor((minZ - ORIGIN.z) / UNIT), z1 = Math.floor((maxZ - ORIGIN.z) / UNIT);
      if (x0 < 0 || y0 < 0 || z0 < 0 || x1 >= SX || y1 >= SY || z1 >= SZ) return false;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
        if (cellAt((x * SY + y) * SZ + z)) continue;
        const at = x * SZ + z;
        const ax = Math.max(minX, ORIGIN.x + x * UNIT), ay = Math.max(minY, ORIGIN.y + y * UNIT), az = Math.max(minZ, ORIGIN.z + z * UNIT);
        const bx = Math.min(maxX, ORIGIN.x + (x + 1) * UNIT), by = Math.min(maxY, ORIGIN.y + (y + 1) * UNIT), bz = Math.min(maxZ, ORIGIN.z + (z + 1) * UNIT);
        let covered = false;
        for (let piece = firstPiece[at], end = firstPiece[at + 1]; piece < end; piece++) {
          if (ay < pieceMinY[piece] || by > pieceMinY[piece] + UNIT) continue;
          // All fragments in one cut cell are panels of the same wall: prove the box misses every authored opening
          // before falling back to containment in one convex fragment, so their joins cannot flicker.
          if (sightCutBoxClear(windows.cuts(piece), ax, ay, az, bx, by, bz)) { covered = true; break; }
          if (sightConvexBox(windowSightPlanes, windows.sightOffset[piece], windows.sightCount[piece], ax, ay, az, bx, by, bz, windowSightRefs)) { covered = true; break; }
        }
        if (!covered) return false;
      }
      return true;
    };
    return {
      geometry,
      rampFaces,
      roofOpening,
      // Shared construction data is read-only to rendering. The cap builder
      // fills only actual solid cells and the continuous window/ramp remnants.
      cutawaySource: { grid, sx: SX, sy: SY, sz: SZ, unit: UNIT, origin: ORIGIN, palette: PALETTE, windows, cutawayPaths,
        birdseyeWindows: { mask: birdseyeWindowMask, tops: birdseyeWindowTops, ceilings: birdseyeWindowCeilings, levels: 4 },
        rampGeometry: geometry, rampFaces, rampLayers: [{ ranges: rampCollision, cavities: lowerCavities }, { ranges: basementCollision, cavities: basementCavities }] },
      path,
      cutawayPaths,
      heightAt,
      surfaceAt,
      supportAt,
      clearAt,
      voxelSegmentClearAt,
      hullClearAt,
      ceilingAt,
      smoothSupportAt,
      cavityAt,
      rampColumnAt,
      frontageColumnAt,
      cavityBytes: cavities.byteLength + lowerCavities.byteLength + hqFloors.byteLength + basementCavities.byteLength + b1Floors.byteLength,
      solidAt,
      rockMaterialAt,
      rockCaveAt,
      rockCaveBytes: rockCaves.bytes,
      sightClearAt,
      sightCacheStats,
      sightBoxClearAt,
      sightBoxSolidAt,
      sightGrid: new Float64Array([UNIT, ORIGIN.x, ORIGIN.y, ORIGIN.z]),
      sightBytes: rampSight.byteLength + windowSightPlanes.byteLength + windowSightRefs.byteLength,
      windowPiecesAt: (x, z) => {
        const at = column(x, z), pieces = [];
        for (let piece = firstPiece[at], end = firstPiece[at + 1]; piece < end; piece++) pieces.push({ vertices: windows.vertices(piece).slice() });
        return pieces;
      },
      isPath,
      overlapsStairs,
      stairAt,
      isGrassAt,
      onLand,
      mouths,
      disc: { floor: -37.5, radius: 16.16, innerRadius: basement.hole.radius },
      headquarters: { balconyFloor: -7, innerRadius: 21, caveIndex: HEADQUARTERS_CAVE, floor: HEADQUARTERS_FLOOR, ceiling: HEADQUARTERS_CEILING, rockCover: HEADQUARTERS_ROCK, room: HEADQUARTERS_ROOM, rooms: headquartersRooms, windows: headquartersWindows, windowFragments: windowFragmentCount, windowFaces: state.windowFaceCount, gallery: headquartersOutlooks[0], outlooks: headquartersOutlooks, balconies: headquartersBalconies, ramps: headquartersRamps, fronts: headquartersFronts, basement },
      gate: { x: 0, z: GATE_Z, ry: 0 },
      radius: RADIUS,
      undersideDepth: DEPTH,
      undersideDepthAt,
      meadowRadius: MEADOW,
      passHalf: PASS_HALF,
      unit: UNIT,
      pathUnit: PATH_UNIT
    };
  };
  const islandSnapshotSteps = (options, slice = null) => islandSteps(options, slice, true);
  const islandKey = ({ seed = 1, roofHole = null } = {}) => {
    let key = String(seed);
    if (roofHole) key += `:${roofHole.id}:${roofHole.x}:${roofHole.z}:${roofHole.radius}`;
    return key;
  };
  const hasIsland = options => ISLANDS.has(islandKey(options));
  const restoreIslandSnapshot = (snapshot, options) => {
    const cacheKey = islandKey(options), hit = ISLANDS.get(cacheKey);
    if (hit) { hit.scope.use(); return hit.value; }
    if (!snapshot.options || islandKey(snapshot.options) !== cacheKey) throw new Error("Terrain snapshot options differ");
    return rememberIsland(cacheKey, BL.terrainSnapshot.create(snapshot));
  };
  const island = (options) => finishBuild(islandSteps(options, null));
  BL.terrain = { RADIUS, MEADOW, caveClocks, SNAPSHOT, valueNoise, makeGrid, gridGeometry, gridGeometrySteps, compactVertices, compactVerticesSteps, island, islandSteps, islandSnapshotSteps, finishIsland, hasIsland, takeUnsaved, readGrid, restoreIslandSnapshot, segmentBoxClear, segmentBoxQueryClear, cutawaySourceFromVox, PALETTE, MAX_HEIGHT, TIMECHAIN, POOL_APPROACH };
})();
