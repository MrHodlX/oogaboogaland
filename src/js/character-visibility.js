// Character-attached UI shares one geometric visibility result per frame, held briefly between exact checks.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {}, { mat4, outward, outwardBoxes } = BL.math, { boundsOf } = BL.scene;
  const UP = { x: 0, y: 1, z: 0 }, VERTICES = 64, FRAGMENTS = 1024, EPS = 1e-10;
  // Whether scenery hides a character holds for HOLD seconds while its head keeps placing the anchor every frame.
  // The answers past half of that are renewed with the first one due, sharing its pass over the scene's blockers. A view
  // that moves farther than HOLD_MOVE or turns past HOLD_TURN (a cosine) since the answer asks again at once.
  // One hidden behind rock is asked about ray by ray over its whole body: past RAYS in a frame the rest of the scan
  // waits for the next, the last answer standing meanwhile (hidden, for one never answered). Every speaker gets
  // RAYS_EACH of its own, enough to find one in plain view.
  const HOLD = 0.1, HOLD_MOVE = 1, HOLD_TURN = 0.99, RAYS = 400, RAYS_EACH = 40;
  const meshes = new WeakMap(), sourceVertices = new WeakMap(), builds = new WeakMap();
  // A witness can lazily bake another actor sharing its source mesh. Keep that bake's cursor separate from
  // the visible-face cursor held across exposed(), so nested blocker queries cannot overwrite its polygon.
  const bakeCursors = new WeakMap(), visibleCursors = new WeakMap();
  const readFace = (geometry, index, cursors = bakeCursors) => {
    if (!geometry.compactGeometry) return geometry.faces[index];
    let cursor = cursors.get(geometry);
    if (!cursor) { cursor = BL.compactGeometry.createCursor(geometry); cursors.set(geometry, cursor); }
    return BL.compactGeometry.readFace(geometry, index, cursor);
  };
  // A packed mesh's tree names its triangles by where they stand in the mesh's own corner list, one number each, in the
  // order the leaves read them: a corner's place, shifted past the steps back to the first corner of its fan. A plain
  // mesh's faces are objects, so its tree keeps three `indices` a triangle and their `order`, as does the tree of a
  // packed mesh that is `refilled` in place, whose corner list moves on under it.
  const treeOf = (geometry, trackSource = false) => {
    let mesh = meshes.get(geometry);
    // A direct bake can precede the first wrapper alias attempt. Record the
    // snapshot lazily so a later wrapper can still share this source's bake.
    if (mesh) {
      if (trackSource && !sourceVertices.has(geometry)) sourceVertices.set(geometry, new Float64Array(mesh.vertices));
      return mesh;
    }
    // Cave ownership changes material tags, not triangle topology. Reuse the
    // immutable source bake across visits only when every index array agrees.
    const source = geometry.matrixSourceGeometry;
    if (source && !source.matrixSourceGeometry && source !== geometry && source.verts === geometry.verts && source.faces.length === geometry.faces.length) {
      let same = true;
      const compact = BL.compactGeometry?.storageOf(source);
      if (!compact || BL.compactGeometry.storageOf(geometry) !== compact) for (let i = 0; i < source.faces.length; i++) {
        const original = readFace(source, i), wrapped = readFace(geometry, i);
        if (original.i !== wrapped.i || original.visibility !== wrapped.visibility) { same = false; break; }
      }
      if (same) {
        mesh = treeOf(source, true);
        const snapshot = sourceVertices.get(source);
        same = !!snapshot && snapshot.length === source.verts.length;
        for (let i = 0; same && i < snapshot.length; i++) if (snapshot[i] !== source.verts[i]) same = false;
        // A source's faces can be replaced between visits. Do not alias an old
        // bake merely because the new wrapper agrees with the new source.
        let at = 0;
        // Packed faces never change: the storage the tree was baked from says it all.
        if (mesh.fans) { if (same && mesh.data === compact) { meshes.set(geometry, mesh); return mesh; } same = false; }
        for (let f = 0; same && f < source.faces.length; f++) {
          const face = readFace(source, f);
          if (face.visibility === false) continue;
          const indices = face.i;
          for (let i = 1; same && i + 1 < indices.length; i++) {
            same = mesh.indices[at++] === indices[0] * 3
              && mesh.indices[at++] === indices[i] * 3 && mesh.indices[at++] === indices[i + 1] * 3;
          }
        }
        if (same && !mesh.fans && at === mesh.indices.length && mesh.vertices === source.verts) { meshes.set(geometry, mesh); return mesh; }
      }
    }
    const pending = startMesh(geometry);
    pending.slice.until = Infinity;
    let next;
    do { next = pending.steps.next(); } while (!next.done);
    mesh = next.value;
    builds.delete(geometry);
    if (trackSource) sourceVertices.set(geometry, new Float64Array(mesh.vertices));
    return keep(geometry, mesh);
  };
  const keep = (geometry, mesh) => {
    meshes.set(geometry, mesh);
    if (geometry === awaited) { awaited = null; if (ground.onBuilt?.()) unsaved = mesh; }
    return mesh;
  };
  // The ground an island draws has the one tree worth saving (terrain-cache.js): half a million triangles, the same on
  // every visit. The hub names that mesh (`of`): it takes the tree saved with its island, or its own is kept for saving
  // once it is built, where `onBuilt` answers that it will be.
  const GROUNDS = new WeakMap();
  let awaited = null, unsaved = null;
  const ground = {
    onBuilt: null,
    of: (island, geometry) => {
      const tree = GROUNDS.get(island), data = BL.compactGeometry?.storageOf(geometry);
      GROUNDS.delete(island); awaited = null;
      if (meshes.has(geometry) || !data || geometry.refilled) return;
      if (tree && fits(tree, data)) meshes.set(geometry, { vertices: geometry.verts, indices: null, order: null, data, ...tree });
      else awaited = geometry;
    },
    // A discarded hub may leave idle warming unfinished; do not keep its mesh alive.
    release: geometry => { if (awaited === geometry) awaited = null; },
    takeUnsaved: () => {
      if (!unsaved?.fans) return unsaved = null;
      const { fans, shift, bounds, left, right, starts, counts } = unsaved;
      unsaved = null;
      return { fans, shift, bounds, left, right, starts, counts };
    },
    adopt: (island, tree) => {
      if (!sound(tree)) throw new Error("Invalid saved tree");
      GROUNDS.set(island, tree);
    }
  };
  // A saved tree is used only if a walk of it ends and stays inside its own lists, and every triangle it names is one of
  // the mesh's.
  const sound = (tree) => {
    const size = tree?.left?.length, { fans, bounds, left, right, starts, counts } = tree || {};
    if (!(size > 0) || ![fans, bounds, left, right, starts, counts].every(ArrayBuffer.isView) || bounds.length !== size * 6 || [right, starts, counts].some(list => list.length !== size)) return false;
    for (let id = 0; id < size; id++) {
      const a = left[id], b = right[id];
      if (starts[id] + counts[id] > fans.length || (a < 0 ? a !== -1 || b !== -1 : !(a > id && b > id && a < size && b < size))) return false;
    }
    return true;
  };
  const fits = ({ fans, shift }, { offsets, indices, flags, count, maxCorners }) => {
    if (shift !== 32 - Math.clz32(Math.max(0, maxCorners - 3))) return false;
    let triangles = 0;
    for (let f = 0; f < count; f++) if (!(flags[f] & 1)) triangles += Math.max(0, offsets[f + 1] - offsets[f] - 2);
    return fans.length === triangles && fans.every(fan => { const i = fan >>> shift; return i + 1 < indices.length && i > (fan & (1 << shift) - 1); });
  };
  // The tree with its `indices` and `order` written out, as the outlines read it (object-guides.js).
  const meshOf = (geometry) => {
    const mesh = treeOf(geometry), { fans, data, shift } = mesh;
    if (!fans) return mesh;
    const count = fans.length, { offsets, indices: ids, flags } = data;
    const indices = new (offsetsFor(mesh.vertices.length))(count * 3), order = new (rangesFor(count))(count), slots = new Uint32Array(ids.length << shift);
    for (let f = 0, n = 0; f < data.count; f++) {
      if (flags[f] & 1) continue;
      for (let first = offsets[f], i = first + 1; i + 1 < offsets[f + 1]; i++) {
        slots[i << shift | i - first - 1] = n;
        indices[n * 3] = ids[first] * 3; indices[n * 3 + 1] = ids[i] * 3; indices[n * 3 + 2] = ids[i + 1] * 3; n++;
      }
    }
    for (let k = 0; k < count; k++) order[k] = slots[fans[k]];
    mesh.indices = indices; mesh.order = order; mesh.fans = null;
    return mesh;
  };
  // Idle warming can pause a large bake; a query finishes that same exact
  // builder synchronously if it is needed before warming completes.
  const startMesh = geometry => {
    let pending = builds.get(geometry);
    const fill = BL.compactGeometry?.storageOf(geometry)?.fill;
    // A mesh refilled since the build began starts over.
    if (!pending || pending.fill !== fill) {
      const slice = { until: Infinity };
      pending = { slice, fill, steps: buildMesh(geometry, slice) };
      builds.set(geometry, pending);
    }
    return pending;
  };
  // Keep the long loops in ordinary functions. Only the outer traversal needs
  // to suspend when an idle callback runs out of time.
  const fillTriangles = (geometry, from, to, n, indices, fans, shift, boxes, order) => {
    const vertices = geometry.verts, data = BL.compactGeometry?.storageOf(geometry);
    for (let index = from; index < to; index++) {
      const face = data ? null : geometry.faces[index];
      if (data ? data.flags[index] & 1 : face.visibility === false) continue;
      // A packed face's corners run on in one array from its offset.
      const ids = data ? data.indices : face.i, first = data ? data.offsets[index] : 0, end = data ? data.offsets[index + 1] : ids.length;
      for (let i = first + 1; i + 1 < end; i++) {
        const a = ids[first] * 3, b = ids[i] * 3, c = ids[i + 1] * 3;
        if (fans) fans[n] = i << shift | i - first - 1;
        else { indices[n * 3] = a; indices[n * 3 + 1] = b; indices[n * 3 + 2] = c; }
        order[n] = n;
        for (let axis = 0; axis < 3; axis++) {
          const va = vertices[a + axis], vb = vertices[b + axis], vc = vertices[c + axis];
          boxes[n * 6 + axis] = outward(Math.min(va, vb, vc), true); boxes[n * 6 + axis + 3] = outward(Math.max(va, vb, vc), false);
        }
        n++;
      }
    }
    return n;
  };
  // Triangles are split by the middle of their boxes, twice over.
  const middleOf = (boxes, id, axis) => boxes[id * 6 + axis] + boxes[id * 6 + axis + 3];
  const partition = (order, boxes, axis, pivot, split, slice) => {
    let { left, right } = split;
    // Check only after making progress. A resumed scan may already be out of idle time.
    let nextCheck = right - left - 512;
    while (left <= right) {
      while (middleOf(boxes, order[left], axis) < pivot) left++;
      while (middleOf(boxes, order[right], axis) > pivot) right--;
      if (left <= right) { const id = order[left]; order[left++] = order[right]; order[right--] = id; }
      if (slice.until !== Infinity && right - left <= nextCheck) {
        if (performance.now() >= slice.until) break;
        nextCheck = right - left - 512;
      }
    }
    split.left = left; split.right = right;
    return left > right;
  };
  const growBox = (boxes, order, from, to, box) => {
    let x0 = box[0], y0 = box[1], z0 = box[2], x1 = box[3], y1 = box[4], z1 = box[5];
    for (let i = from; i < to; i++) {
      const o = order[i] * 6;
      x0 = Math.min(x0, boxes[o]); y0 = Math.min(y0, boxes[o + 1]); z0 = Math.min(z0, boxes[o + 2]);
      x1 = Math.max(x1, boxes[o + 3]); y1 = Math.max(y1, boxes[o + 4]); z1 = Math.max(z1, boxes[o + 5]);
    }
    box[0] = x0; box[1] = y0; box[2] = z0; box[3] = x1; box[4] = y1; box[5] = z1;
  };
  // Triangle corners store component offsets (three times the vertex ID).
  // Node counts include the complete subtree, and child IDs need a signed -1.
  const offsetsFor = length => length <= 65536 ? Uint16Array : Uint32Array;
  const rangesFor = count => count <= 65535 ? Uint16Array : Uint32Array;
  const childrenFor = size => size <= 32768 ? Int16Array : Int32Array;
  // How many nodes halving a range down to leaves of twelve makes. A level's ranges are of two sizes at most.
  const nodesFor = (count, known = new Map()) => {
    if (count <= 12) return count ? 1 : 0;
    if (!known.has(count)) known.set(count, 1 + nodesFor(count >>> 1, known) + nodesFor(count - (count >>> 1), known));
    return known.get(count);
  };
  // The gallery walls already run in spatial order. Keep neighbouring
  // triangles together and union their bounds bottom up. A first speech
  // bubble then needs neither a median sort nor per-triangle scratch.
  const orderedMesh = function* (vertices, data, slice) {
    const { offsets, flags } = data;
    let count = 0;
    for (let f = 0; f < data.count; f++) {
      if (!(f & 511) && slice.until !== Infinity && performance.now() >= slice.until) yield;
      if (!(flags[f] & 1)) count += Math.max(0, offsets[f + 1] - offsets[f] - 2);
    }
    const Offset = offsetsFor(vertices.length), Range = rangesFor(count);
    const indices = new Offset(count * 3), order = new Range(count);
    // A complete tree stores each level contiguously. Split the original
    // range evenly across the leaves, retaining the usual twelve-triangle cap.
    let leaves = count ? 1 : 0;
    while (leaves * 12 < count) leaves *= 2;
    const size = Math.max(0, 2 * leaves - 1);
    const Child = childrenFor(size), bounds = new Float64Array(size * 6), left = new Child(size), right = new Child(size);
    const starts = new Range(size), counts = new Range(size);
    let n = 0;
    for (let f = 0; f < data.count; f++) {
      if (!(f & 511) && slice.until !== Infinity && performance.now() >= slice.until) yield;
      if (flags[f] & 1) continue;
      const start = offsets[f];
      for (let i = start + 2; i < offsets[f + 1]; i++) {
        indices[3*n] = 3 * data.indices[start];
        indices[3*n+1] = 3 * data.indices[i-1];
        indices[3*n+2] = 3 * data.indices[i];
        order[n] = n; n++;
      }
    }
    for (let id = size - 1; id >= 0; id--) {
      if (!(id & 63) && slice.until !== Infinity && performance.now() >= slice.until) yield;
      const at = id * 6;
      if (id >= leaves - 1) {
        left[id] = right[id] = -1;
        const leaf = id - leaves + 1;
        const from = starts[id] = Math.floor(leaf * count / leaves);
        const end = Math.floor((leaf + 1) * count / leaves);
        counts[id] = end - from;
        for (let axis = 0; axis < 3; axis++) {
          let lo = Infinity, hi = -Infinity;
          for (let j = from * 3; j < end * 3; j++) {
            const v = vertices[indices[j] + axis];
            lo = Math.min(lo, v); hi = Math.max(hi, v);
          }
          bounds[at + axis] = lo; bounds[at + axis + 3] = hi;
        }
      } else {
        const a = left[id] = 2 * id + 1, b = right[id] = a + 1;
        for (let axis = 0; axis < 3; axis++) {
          bounds[at + axis] = Math.min(bounds[a*6 + axis], bounds[b*6 + axis]);
          bounds[at + axis + 3] = Math.max(bounds[a*6 + axis + 3], bounds[b*6 + axis + 3]);
        }
        starts[id] = starts[a];
        counts[id] = counts[a] + counts[b];
      }
    }
    return { vertices, indices, order, bounds: outwardBoxes(bounds), left, right, starts, counts };
  };
  const buildMesh = function* (geometry, slice) {
    const orderedData = geometry.visibilityOrdered && BL.compactGeometry?.storageOf(geometry);
    if (orderedData) return yield* orderedMesh(geometry.verts, orderedData, slice);
    const vertices = geometry.verts;
    // An immediate query drains the range. Idle work stops at 512-item boundaries.
    const chunkEnd = (i, end) => slice.until === Infinity ? end : Math.min(end, i + 512 - i % 512);
    const data = BL.compactGeometry?.storageOf(geometry), faceCount = geometry.faces.length;
    let count = 0;
    for (let index = 0; index < faceCount; index++) {
      if (!(index & 511) && slice.until !== Infinity && performance.now() >= slice.until) yield;
      const face = data ? null : geometry.faces[index], size = data ? data.offsets[index + 1] - data.offsets[index] : face.i.length;
      if (size > 2 && !(data ? data.flags[index] & 1 : face.visibility === false)) count += size - 2;
    }
    const Offset = offsetsFor(vertices.length), Range = rangesFor(count);
    const fanned = data && !geometry.refilled, shift = fanned ? 32 - Math.clz32(Math.max(0, data.maxCorners - 3)) : 0, Fan = fanned && data.indices.length << shift <= 65536 ? Uint16Array : Uint32Array;
    const fans = fanned ? new Fan(count) : null, indices = fanned ? null : new Offset(count * 3), order = new Range(count);
    // The boxes are rounded outward as the tree's own are, one of half a million triangles being 12 MB even so.
    const boxes = new Float32Array(count * 6), split = { left: 0, right: 0 };
    let n = 0;
    for (let i = 0; i < faceCount;) {
      if (slice.until !== Infinity && performance.now() >= slice.until) yield;
      const end = chunkEnd(i, faceCount);
      n = fillTriangles(geometry, i, end, n, indices, fans, shift, boxes, order);
      i = end;
    }
    const ordered = !boxes.includes(NaN);
    let scratch = null, keys = null;
    // Kept for both character visibility and object outlines.
    const size = nodesFor(count), bounds = new Float32Array(size * 6);
    const Child = childrenFor(size), left = new Child(size).fill(-1), right = new Child(size).fill(-1), starts = new Range(size), counts = new Range(size);
    // A single resumable traversal. Save the right half while visiting the left,
    // keeping the original node order without a generator per branch.
    const pending = [];
    let from = 0, to = count, made = 0;
    while (from < to) {
      const node = made++, box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = from; i < to;) {
        if (!(i & 511) && slice.until !== Infinity && performance.now() >= slice.until) yield;
        const end = chunkEnd(i, to);
        growBox(boxes, order, i, end, box);
        i = end;
      }
      bounds.set(box, node * 6);
      starts[node] = from; counts[node] = to - from;
      if (to - from <= 12) {
        if (!pending.length) break;
        const parent = pending.pop();
        right[parent] = made;
        to = starts[parent] + counts[parent];
        from = (starts[parent] + to) >>> 1;
        continue;
      }
      let axis = 0;
      if (box[4] - box[1] > box[3] - box[0]) axis = 1;
      if (box[5] - box[2] > box[axis + 3] - box[axis]) axis = 2;
      const middle = (from + to) >>> 1;
      // Split at the median without sorting both halves. Bound selection work on unusual inputs.
      let lo = from, hi = to - 1, budget = 2 * Math.ceil(Math.log2(to - from));
      while (lo < hi) {
        if (slice.until !== Infinity && performance.now() >= slice.until) yield;
        if (!ordered || --budget < 0) {
          if (!scratch) {
            scratch = BL.math.sortScratch(count); keys = new Float64Array(count * 3);
            for (let i = 0; i < keys.length; i++) keys[i] = middleOf(boxes, Math.floor(i / 3), i % 3);
          }
          BL.math.sortByKey(order, lo, hi + 1, keys, 3, axis, scratch);
          break;
        }
        const a = middleOf(boxes, order[lo], axis), b = middleOf(boxes, order[(lo + hi) >>> 1], axis), c = middleOf(boxes, order[hi], axis);
        const pivot = a < b ? b < c ? b : Math.max(a, c) : a < c ? a : Math.max(b, c);
        split.left = lo; split.right = hi;
        while (!partition(order, boxes, axis, pivot, split, slice)) yield;
        if (middle <= split.right) hi = split.right;
        else if (middle >= split.left) lo = split.left;
        else break;
      }
      pending.push(node);
      left[node] = made;
      to = middle;
    }
    const leaves = fanned ? new Fan(count) : null;
    if (leaves) for (let i = 0; i < count; i++) {
      if (!(i & 511) && slice.until !== Infinity && performance.now() >= slice.until) yield;
      leaves[i] = fans[order[i]];
    }
    return { vertices, indices, order: leaves ? null : order, fans: leaves, data, shift, bounds, left, right, starts, counts };
  };
  const create = ({ root, renderer, camera, occluded = null, renderOpts = null }) => {
    let records = new WeakMap(), memo = new WeakMap();
    const active = [], candidates = [], view = mat4.create(), nextView = mat4.create(), stack = new Int32Array(64);
    const clipA = new Float64Array(VERTICES * 4), clipB = new Float64Array(VERTICES * 4), projected = new Float64Array(VERTICES * 2);
    const insideA = new Float64Array(VERTICES * 2), insideB = new Float64Array(VERTICES * 2), outside = new Float64Array(VERTICES * 2);
    const fragments = new Float64Array(FRAGMENTS * VERTICES * 2), counts = new Uint8Array(FRAGMENTS);
    let clock = 0, rays = 0, rayBudget = Infinity, rayLimit = Infinity, scanFrom = 0, scanned = 0, paused = false;
    let frame = 0, viewVersion = 0, candidateCount = 0, prepared = false, width = 1, height = 1, tanX = 1, tanY = 1, invTanX = 1, invTanY = 1, sideX = 1, sideY = 1, near = 0.1, far = 1000;
    let orthoMix = 0, perspective = 1, projectionOffset = 0;
    const ray = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 };
    const projectionDepth = depth => perspective * depth + projectionOffset;
    let planeA = 0, planeB = 0, planeC = 0, witnessX = 0, witnessY = 0, hitEntry = null, hitA = 0, hitB = 0, hitC = 0, hitDepth = 0;
    let hitX = 0, hitY = 0, hitZ = 0;
    const retained = (geometry, x, y, z) => {
      if (!renderOpts || geometry.cutawayPreserve) return true;
      if (y > (renderOpts.cutawayMaxY ?? Infinity)) return false;
      const regions = renderOpts.cutawayRegions, count = Math.min(8, renderOpts.cutawayRegionCount || 0);
      for (let i = 0; i < count; i++) {
        const r = regions[i], dx = x - r.x, dz = z - r.z;
        if (y > r.y && Math.abs(dx * r.cos - dz * r.sin) < r.halfWidth && Math.abs(dx * r.sin + dz * r.cos) < r.halfDepth) return false;
      }
      return true;
    };
    const belongs = (node, owner) => {
      for (let parent = node; parent; parent = parent.parent) if (parent === owner) return true;
      return false;
    };
    const present = (node) => {
      for (let parent = node; parent; parent = parent.parent) {
        if (!parent.visible || parent.cameraHidden) return false;
        if (parent === root) return true;
      }
      return false;
    };
    const add = (node, world, offset = 0, instance = -1) => {
      let list = records.get(node);
      if (!list) { list = []; records.set(node, list); }
      const index = instance + 1;
      let entry = list[index];
      if (!entry) { entry = { node, inverse: null, camera: null, world: mat4.create(), bounds: null, geometry: null, instanceData: null, instanceVersion: -1, frame: -1, viewVersion: -1, minX: -Infinity, minY: -Infinity, maxX: Infinity, maxY: Infinity, minDepth: 0, maxDepth: Infinity, inFrustum: false, orientation: 1, radius: 0, x: 0, y: 0, z: 0, inverseDirty: true, projectionDirty: true, localMinY: -Infinity }; list[index] = entry; }
      const geometry = node.geometry, w = entry.world;
      const cloudOffset = node.matrixCloud && renderOpts ? Math.min(0, (renderOpts.cutawayCloudY || 0) - world[offset + 13]) * (renderOpts.cutawayCloudMix || 0) : 0;
      let changed = entry.geometry !== geometry || entry.cloudOffset !== cloudOffset;
      // Instanced batches publish the same version used by GPU uploads. An
      // unchanged batch needs no repeated matrix comparison for each banana.
      const batchUnchanged = instance >= 0 && node.instanceVersion !== undefined && entry.instanceData === world && entry.instanceVersion === node.instanceVersion;
      if (!batchUnchanged) for (let i = 0; !changed && i < 16; i++) changed = w[i] !== (i === 13 && cloudOffset ? Math.fround(world[offset + i] + cloudOffset) : world[offset + i]);
      if (instance >= 0) { entry.instanceData = world; entry.instanceVersion = node.instanceVersion; }
      if (changed) {
        for (let i = 0; i < 16; i++) w[i] = world[offset + i];
        w[13] += cloudOffset; entry.cloudOffset = cloudOffset;
        entry.geometry = geometry; entry.bounds = boundsOf(geometry); entry.inverseDirty = true;
        const determinant = w[0] * (w[5] * w[10] - w[6] * w[9]) - w[4] * (w[1] * w[10] - w[2] * w[9]) + w[8] * (w[1] * w[6] - w[2] * w[5]);
        entry.orientation = Math.abs(determinant) < 1e-12 ? 0 : Math.sign(determinant);
        entry.radius = entry.bounds.radius * Math.hypot(w[0], w[1], w[2], w[4], w[5], w[6], w[8], w[9], w[10]);
        const b = entry.bounds.center;
        entry.x = w[0] * b[0] + w[4] * b[1] + w[8] * b[2] + w[12];
        entry.y = w[1] * b[0] + w[5] * b[1] + w[9] * b[2] + w[13];
        entry.z = w[2] * b[0] + w[6] * b[1] + w[10] * b[2] + w[14];
      }
      if (!entry.orientation) return;
      const bounds = entry.bounds;
      if (changed || entry.viewVersion !== viewVersion) {
        const wx = entry.x, wy = entry.y, wz = entry.z;
        const x = view[0] * wx + view[4] * wy + view[8] * wz + view[12];
        const y = view[1] * wx + view[5] * wy + view[9] * wz + view[13];
        const z = -(view[2] * wx + view[6] * wy + view[10] * wz + view[14]);
        // The transform's Frobenius norm encloses shear as well as scaling.
        // This loose sphere rejects unrelated scenery before the full camera
        // transform and exact eight-corner projection are needed.
        const radius = entry.radius + 1e-6 * Math.max(1, Math.abs(x), Math.abs(y), Math.abs(z));
        const span = projectionDepth(z);
        entry.inFrustum = !(z + radius < near || z - radius > far || Math.abs(x) > span * tanX + radius * sideX || Math.abs(y) > span * tanY + radius * sideY);
        if (entry.inFrustum) {
          const front = z - radius, back = z + radius, invFront = 1 / projectionDepth(front), invBack = 1 / projectionDepth(back);
          entry.minX = front > near ? Math.min((x - radius) * invFront, (x - radius) * invBack) * invTanX : -Infinity;
          entry.maxX = front > near ? Math.max((x + radius) * invFront, (x + radius) * invBack) * invTanX : Infinity;
          entry.minY = front > near ? Math.min((y - radius) * invFront, (y - radius) * invBack) * invTanY : -Infinity;
          entry.maxY = front > near ? Math.max((y + radius) * invFront, (y + radius) * invBack) * invTanY : Infinity;
          entry.minDepth = front;
        }
        entry.projectionDirty = true;
        entry.viewVersion = viewVersion;
      }
      if (!entry.inFrustum) return;
      entry.frame = frame;
      entry.localMinY = node.mirror ? bounds.min[1] + (bounds.max[1] - bounds.min[1]) * Math.max(0, Math.min(1, node.mirrorReveal || 0)) : -Infinity;
      active.push(entry);
    };
    const projectEntry = (entry) => {
      if (!entry.projectionDirty) return;
      entry.projectionDirty = false;
      // Only a projected candidate needs camera storage. Only a ray that
      // reaches its bounds below needs the inverse. Both survive future frames.
      if (!entry.camera) entry.camera = mat4.create();
      mat4.multiply(entry.camera, view, entry.world);
      const m = entry.camera, bounds = entry.bounds;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, minDepth = Infinity, maxDepth = -Infinity;
      let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
      for (let i = 0; i < 8; i++) {
        const bx = i & 1 ? bounds.max[0] : bounds.min[0], by = i & 2 ? bounds.max[1] : bounds.min[1], bz = i & 4 ? bounds.max[2] : bounds.min[2];
        const depth = -(m[2] * bx + m[6] * by + m[10] * bz + m[14]);
        minDepth = Math.min(minDepth, depth); maxDepth = Math.max(maxDepth, depth);
        const x = m[0] * bx + m[4] * by + m[8] * bz + m[12], y = m[1] * bx + m[5] * by + m[9] * bz + m[13];
        left = Math.min(left, x); right = Math.max(right, x); bottom = Math.min(bottom, y); top = Math.max(top, y);
        if (depth <= near) continue;
        const span = projectionDepth(depth);
        const px = x / (span * tanX), py = y / (span * tanY);
        minX = Math.min(minX, px); minY = Math.min(minY, py); maxX = Math.max(maxX, px); maxY = Math.max(maxY, py);
      }
      // A near-plane cut adds vertices between corners. Enclose their
      // projection with the full camera-space extents at the cut depth.
      if (minDepth <= near) {
        const span = projectionDepth(near);
        minX = Math.min(minX, left / (span * tanX)); maxX = Math.max(maxX, right / (span * tanX));
        minY = Math.min(minY, bottom / (span * tanY)); maxY = Math.max(maxY, top / (span * tanY));
      }
      // Allow Float32 transform rounding before the exact local ray test.
      const margin = 1e-6 * Math.max(1, Math.abs(minX), Math.abs(minY), Math.abs(maxX), Math.abs(maxY));
      entry.minX = minX - margin; entry.minY = minY - margin;
      entry.maxX = maxX + margin; entry.maxY = maxY + margin;
      entry.minDepth = minDepth - 1e-6 * Math.max(1, Math.abs(minDepth));
      entry.maxDepth = maxDepth + 1e-6 * Math.max(1, Math.abs(maxDepth));
    };
    // Smoke and phase fields are translucent; their effects do not cover UI. Surface overlays (`surfaceOverlay`: the
    // path's 25k tiles, banner marks, totem paint) lie on a backing that already covers whatever they would. Not every
    // `depthOffset` geometry is one: the ₿IFRÖST arch's stone takes the offset only to win its joins with the ridge.
    const blockerGeometry = (node) => {
      const geometry = node.geometry;
      return geometry && geometry.faces && geometry.faces.length && !geometry.matrixGlyph && !geometry.surfaceOverlay
        && !geometry.mirrorRippleOnly && !node.mirrorRippleOnly && !node.mirrorPortal
        && !(renderOpts?.streaming?.has(geometry) && !renderer.geometryReady(geometry))
        && !(node.smokeOpacity < 1) && !(renderOpts?.birdsEyeCutaway && geometry.cutawayHide);
    };
    // A near speaker cannot be hidden by scenery behind its farthest
    // vertex. Reject whole transformed boxes before caching individual
    // instance poses. A second speaker gets the complete list below.
    const behind = (b, m, i, limit) => {
      if (m[i+3] || m[i+7] || m[i+11] || m[i+15] !== 1) return false;
      const x = view[2], y = view[6], z = view[10];
      const a = x*m[i] + y*m[i+1] + z*m[i+2];
      const c = x*m[i+4] + y*m[i+5] + z*m[i+6];
      const d = x*m[i+8] + y*m[i+9] + z*m[i+10];
      const nearZ = -(x*m[i+12] + y*m[i+13] + z*m[i+14] + view[14])
        - a*(a > 0 ? b.max[0] : b.min[0]) - c*(c > 0 ? b.max[1] : b.min[1]) - d*(d > 0 ? b.max[2] : b.min[2]);
      return nearZ > limit;
    };
    let limited = false;
    const visit = (node, limit = Infinity) => {
      if (!node.visible || node.cameraHidden) return;
      if (blockerGeometry(node)) {
        if (node.instanceData) {
          const data = node.instanceData, count = node.drawInstanceCount === undefined ? node.instanceCount : Math.min(node.instanceCount, node.drawInstanceCount);
          const bounds = limit < Infinity && !node.matrixCloud && count ? boundsOf(node.geometry) : null;
          for (let i = 0; i < count; i++) if (data[i * 20 + 18] >= -1 &&
            (!bounds || !behind(bounds, data, i * 20, limit))) add(node, data, i * 20, i);
        } else if (limit === Infinity || node.matrixCloud || !behind(boundsOf(node.geometry), node.world, 0, limit)) add(node, node.world);
      }
      for (const child of node.children) visit(child, limit);
    };
    let viewFrame = -1;
    const updateView = () => {
      if (viewFrame === frame) return;
      viewFrame = frame;
      const size = renderer.size, tangent = Math.tan(camera.fov / 2);
      const mix = camera.orthoHeight > 0 ? Math.max(0, Math.min(1, camera.orthoMix || 0)) : 0;
      const offset = mat4.projectionDepth(0, camera.fov, mix, camera.orthoHeight || 0);
      let changed = width !== size.width || height !== size.height || near !== camera.near || far !== camera.far || tanY !== tangent || orthoMix !== mix || projectionOffset !== offset;
      mat4.lookAt(nextView, camera.position, camera.target, camera.up || UP);
      for (let i = 0; !changed && i < 16; i++) changed = view[i] !== nextView[i];
      if (changed) {
        width = size.width; height = size.height; near = camera.near; far = camera.far;
        orthoMix = mix; perspective = 1 - mix; projectionOffset = offset;
        tanY = tangent; tanX = tanY * width / height; invTanX = 1 / tanX; invTanY = 1 / tanY;
        sideX = Math.hypot(1, perspective * tanX); sideY = Math.hypot(1, perspective * tanY);
        view.set(nextView); viewVersion++;
      }
    };
    const prepare = owner => {
      if (prepared) {
        if (limited) {
          active.length = 0;
          visit(root);
          limited = false;
        }
        return true;
      }
      active.length = 0;
      updateView();
      // A line from outside the view needs no blocker list. Use the very
      // same conservative part bounds as the full visit, then restore its order.
      visit(owner);
      if (!active.length) return false;
      actorBack = -Infinity;
      boundActor(owner);
      active.length = 0;
      limited = actorBack < 16 && actorBack > 0;
      visit(root, limited ? actorBack + 0.1 : Infinity);
      prepared = true;
      return true;
    };
    const rayBox = (box, x, y, z, dx, dy, dz, limit, at = 0, min = box.min, max = box.max) => {
      let low = near, high = limit;
      for (let axis = 0; axis < 3; axis++) {
        const p = axis === 0 ? x : axis === 1 ? y : z, d = axis === 0 ? dx : axis === 1 ? dy : dz;
        const a = min ? min[axis] : box[at + axis], b = max ? max[axis] : box[at + axis + 3];
        if (Math.abs(d) < 1e-15) { if (p < a || p > b) return false; }
        else { const u = (a - p) / d, v = (b - p) / d; low = Math.max(low, Math.min(u, v)); high = Math.min(high, Math.max(u, v)); if (high < low) return false; }
      }
      return true;
    };
    const nearest = (sx, sy, depth, owner) => {
      rays++;
      let dx, dy, dz;
      if (orthoMix) {
        mat4.rayFromView(ray, view, width, height, camera.fov, camera.position, (sx + 1) * width / 2, (1 - sy) * height / 2, orthoMix, camera.orthoHeight);
        // BVH distances use camera depth, while the shared picking ray is unit
        // length. Its shifted origin remains on the camera's zero-depth plane.
        const scale = -1 / (view[2] * ray.dx + view[6] * ray.dy + view[10] * ray.dz);
        dx = ray.dx * scale; dy = ray.dy * scale; dz = ray.dz * scale;
      } else {
        const vx = sx * tanX, vy = sy * tanY;
        dx = view[0] * vx + view[1] * vy - view[2]; dy = view[4] * vx + view[5] * vy - view[6]; dz = view[8] * vx + view[9] * vy - view[10];
        ray.ox = camera.position.x; ray.oy = camera.position.y; ray.oz = camera.position.z;
      }
      hitEntry = null; hitDepth = depth - Math.max(1e-6, depth * 1e-7);
      for (let candidate = 0; candidate < candidateCount; candidate++) {
        const entry = candidates[candidate];
        if (sx < entry.minX || sx > entry.maxX || sy < entry.minY || sy > entry.maxY || entry.minDepth >= hitDepth) continue;
        if (entry.inverseDirty) {
          if (!entry.inverse) entry.inverse = mat4.create();
          mat4.invert(entry.inverse, entry.world);
          entry.inverseDirty = false;
        }
        const m = entry.inverse;
        const x = m[0] * ray.ox + m[4] * ray.oy + m[8] * ray.oz + m[12], y = m[1] * ray.ox + m[5] * ray.oy + m[9] * ray.oz + m[13], z = m[2] * ray.ox + m[6] * ray.oy + m[10] * ray.oz + m[14];
        const ux = m[0] * dx + m[4] * dy + m[8] * dz, uy = m[1] * dx + m[5] * dy + m[9] * dz, uz = m[2] * dx + m[6] * dy + m[10] * dz;
        if (!rayBox(entry.bounds, x, y, z, ux, uy, uz, hitDepth)) continue;
        const mesh = treeOf(entry.geometry), v = mesh.vertices, { indices, order, fans, shift } = mesh, ids = fans && mesh.data.indices, steps = (1 << shift) - 1;
        let top = mesh.counts.length ? 1 : 0; stack[0] = 0;
        while (top) {
          const id = stack[--top];
          if (!rayBox(mesh.bounds, x, y, z, ux, uy, uz, hitDepth, id * 6)) continue;
          if (mesh.left[id] >= 0) { stack[top++] = mesh.left[id]; stack[top++] = mesh.right[id]; continue; }
          for (let i = mesh.starts[id], end = i + mesh.counts[id]; i < end; i++) {
            let a, b, c;
            if (fans) { const fan = fans[i], at = fan >>> shift; a = ids[at - (fan & steps) - 1] * 3; b = ids[at] * 3; c = ids[at + 1] * 3; }
            else { const at = order[i] * 3; a = indices[at]; b = indices[at + 1]; c = indices[at + 2]; }
            const abx = v[b] - v[a], aby = v[b + 1] - v[a + 1], abz = v[b + 2] - v[a + 2], acx = v[c] - v[a], acy = v[c + 1] - v[a + 1], acz = v[c + 2] - v[a + 2];
            const px = uy * acz - uz * acy, py = uz * acx - ux * acz, pz = ux * acy - uy * acx, determinant = abx * px + aby * py + abz * pz;
            if (determinant * entry.orientation <= 1e-12) continue;
            const tx = x - v[a], ty = y - v[a + 1], tz = z - v[a + 2], beta = (tx * px + ty * py + tz * pz) / determinant;
            if (beta < -EPS || beta > 1 + EPS) continue;
            const qx = ty * abz - tz * aby, qy = tz * abx - tx * abz, qz = tx * aby - ty * abx, gamma = (ux * qx + uy * qy + uz * qz) / determinant;
            if (gamma < -EPS || beta + gamma > 1 + EPS) continue;
            const t = (acx * qx + acy * qy + acz * qz) / determinant, worldY = ray.oy + dy * t;
            if (t <= near || t >= hitDepth || y + uy * t < entry.localMinY || worldY < (entry.geometry.clipMinY ?? -Infinity) || worldY > (entry.geometry.clipMaxY ?? Infinity)) continue;
            const worldX = ray.ox + dx * t, worldZ = ray.oz + dz * t;
            if (!retained(entry.geometry, worldX, worldY, worldZ)) continue;
            hitEntry = entry; hitA = a; hitB = b; hitC = c; hitDepth = t;
            hitX = worldX; hitY = worldY; hitZ = worldZ;
          }
        }
      }
      return hitEntry !== null;
    };
    const clip = (src, count, dst, stride, a, b, c, d = 0, constant = 0) => {
      let written = 0, previous = (count - 1) * stride;
      for (let i = 0; i < count; i++) {
        const at = i * stride, av = a * src[previous] + b * src[previous + 1] + (stride === 4 ? c * src[previous + 2] + d * src[previous + 3] + constant : c);
        const bv = a * src[at] + b * src[at + 1] + (stride === 4 ? c * src[at + 2] + d * src[at + 3] + constant : c);
        if ((av >= 0) !== (bv >= 0)) {
          const t = av / (av - bv);
          for (let axis = 0; axis < stride; axis++) dst[written * stride + axis] = src[previous + axis] + (src[at + axis] - src[previous + axis]) * t;
          written++;
        }
        if (bv >= 0) { for (let axis = 0; axis < stride; axis++) dst[written * stride + axis] = src[at + axis]; written++; }
        previous = at;
      }
      return written;
    };
    const projectTriangle = (entry, a, b, c, blocker = false) => {
      const m = entry.camera, v = entry.geometry.verts;
      for (let i = 0; i < 3; i++) {
        const at = i === 0 ? a : i === 1 ? b : c, o = i * 4, x = v[at], y = v[at + 1], z = v[at + 2];
        clipA[o] = m[0] * x + m[4] * y + m[8] * z + m[12]; clipA[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        clipA[o + 2] = -(m[2] * x + m[6] * y + m[10] * z + m[14]); clipA[o + 3] = y;
      }
      const ax = clipA[4] - clipA[0], ay = clipA[5] - clipA[1], az = clipA[6] - clipA[2], bx = clipA[8] - clipA[0], by = clipA[9] - clipA[1], bz = clipA[10] - clipA[2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, plane = nx * clipA[0] + ny * clipA[1] + nz * clipA[2];
      const denominator = perspective * plane + projectionOffset * nz;
      if (denominator <= 1e-12) return 0;
      // (1 - mix * depth) / projectedDepth is affine over a screen-space
      // triangle and decreases with depth in both camera modes. At mix zero
      // this is the original inverse-depth plane used by polygon subtraction.
      const gain = perspective + orthoMix * projectionOffset;
      planeA = gain * nx * tanX / denominator; planeB = gain * ny * tanY / denominator; planeC = (nz - orthoMix * plane) / denominator;
      let src = clipA, dst = clipB, count = 3;
      for (let side = 0; side < 9 && count >= 3; side++) {
        let a = 0, b = 0, c = 0, d = 0, constant = 0;
        if (side === 0) { c = 1; constant = -near; }
        else if (side === 1) { c = -1; constant = far; }
        else if (side < 4) { a = side === 2 ? 1 : -1; c = perspective * tanX; constant = projectionOffset * tanX; }
        else if (side < 6) { b = side === 4 ? 1 : -1; c = perspective * tanY; constant = projectionOffset * tanY; }
        else if (side === 6) { if (entry.localMinY === -Infinity) continue; d = 1; constant = -entry.localMinY; }
        else {
          const cut = !entry.geometry.cutawayPreserve && renderOpts?.cutawayMaxY < 1e6 ? renderOpts.cutawayMaxY : Infinity;
          const bound = side === 7 ? entry.geometry.clipMinY : Math.min(entry.geometry.clipMaxY ?? Infinity, cut);
          if (!Number.isFinite(bound)) continue;
          const sign = side === 7 ? 1 : -1;
          a = view[4] * sign; b = view[5] * sign; c = -view[6] * sign; constant = (camera.position.y - bound) * sign;
        }
        count = clip(src, count, dst, 4, a, b, c, d, constant); const swap = src; src = dst; dst = swap;
      }
      if (blocker && renderOpts && !entry.geometry.cutawayPreserve) for (let i = 0; i < Math.min(8, renderOpts.cutawayRegionCount || 0) && count >= 3; i++) {
        const r = renderOpts.cutawayRegions[i], dx = hitX - r.x, dz = hitZ - r.z;
        const u = dx * r.cos - dz * r.sin, v = dx * r.sin + dz * r.cos;
        let nx = 0, ny = 0, nz = 0, offset = 0;
        if (hitY <= r.y) { ny = -1; offset = r.y; }
        else if (u >= r.halfWidth) { nx = r.cos; nz = -r.sin; offset = -r.halfWidth - nx * r.x - nz * r.z; }
        else if (u <= -r.halfWidth) { nx = -r.cos; nz = r.sin; offset = -r.halfWidth - nx * r.x - nz * r.z; }
        else if (v >= r.halfDepth) { nx = r.sin; nz = r.cos; offset = -r.halfDepth - nx * r.x - nz * r.z; }
        else { nx = -r.sin; nz = -r.cos; offset = -r.halfDepth - nx * r.x - nz * r.z; }
        // Subtract only the retained convex piece containing this witness.
        // Other pieces get their own rays; a roof's cut-out can never be
        // accidentally covered by subtracting its original whole triangle.
        count = clip(src, count, dst, 4, nx * view[0] + ny * view[4] + nz * view[8], nx * view[1] + ny * view[5] + nz * view[9],
          -nx * view[2] - ny * view[6] - nz * view[10], 0, offset + nx * camera.position.x + ny * camera.position.y + nz * camera.position.z);
        const swap = src; src = dst; dst = swap;
      }
      for (let i = 0; i < count; i++) { const depth = projectionDepth(src[i * 4 + 2]); projected[i * 2] = src[i * 4] / (depth * tanX); projected[i * 2 + 1] = src[i * 4 + 1] / (depth * tanY); }
      return count;
    };
    const area = (p, count) => {
      let sum = 0;
      for (let i = 1; i + 1 < count; i++) sum += (p[i * 2] - p[0]) * (p[i * 2 + 3] - p[1]) - (p[i * 2 + 1] - p[1]) * (p[i * 2 + 2] - p[0]);
      return Math.abs(sum);
    };
    const exposed = (count, owner) => {
      const targetA = planeA, targetB = planeB, targetC = planeC;
      let top = 1; counts[0] = count;
      for (let i = 0; i < count * 2; i++) fragments[i] = projected[i];
      while (top) {
        count = counts[--top]; const offset = top * VERTICES * 2;
        let x = 0, y = 0;
        for (let i = 0; i < count; i++) { x += insideA[i * 2] = fragments[offset + i * 2]; y += insideA[i * 2 + 1] = fragments[offset + i * 2 + 1]; }
        const originalArea = area(insideA, count);
        if (count < 3 || originalArea < 1e-14) continue;
        x /= count; y /= count;
        const metric = targetA * x + targetB * y + targetC, depth = (1 - projectionOffset * metric) / (perspective * metric + orthoMix);
        if (!nearest(x, y, depth, owner)) { witnessX = x; witnessY = y; return true; }
        const covered = projectTriangle(hitEntry, hitA, hitB, hitC, true);
        if (covered < 3) { witnessX = x; witnessY = y; return true; }
        let src = insideA, dst = insideB, remainingArea = 0;
        // Subtract the blocker only where its plane lies in front of this
        // surface. Every outside fragment remains eligible, however narrow.
        for (let edge = 0; edge <= covered && count >= 3; edge++) {
          if (count >= VERTICES - 1) { witnessX = x; witnessY = y; return true; }
          const j = edge * 2, k = ((edge + 1) % covered) * 2;
          const a = edge === covered ? planeA - targetA : projected[j + 1] - projected[k + 1];
          const b = edge === covered ? planeB - targetB : projected[k] - projected[j];
          const c = edge === covered ? planeC - targetC : -a * projected[j] - b * projected[j + 1];
          const n = clip(src, count, outside, 2, -a, -b, -c);
          if (n >= 3 && area(outside, n) >= 1e-14) {
            remainingArea += area(outside, n);
            // Keep uncertainty visible if pathological geometry exhausts the
            // fixed scratch budget; it must never erase a visible sliver.
            if (top >= FRAGMENTS || n >= VERTICES - 1) { witnessX = x; witnessY = y; return true; }
            counts[top] = n;
            for (let i = 0; i < n * 2; i++) fragments[top * VERTICES * 2 + i] = outside[i];
            top++;
          }
          count = clip(src, count, dst, 2, a, b, c); const swap = src; src = dst; dst = swap;
        }
        // A ray grazing a seam can be inside by rounding while the polygon
        // remains outside. Do not revisit an unchanged fragment indefinitely.
        if (remainingArea >= originalArea * (1 - 1e-12)) { witnessX = x; witnessY = y; return true; }
      }
      return false;
    };
    // Counts the faces it passes in `scanned`, starts at the `scanFrom`th and stops, `paused`, once the frame's rays are spent.
    const visiblePart = (node, owner, skip) => {
      if (node === skip || !node.visible || node.cameraHidden) return false;
      const entry = records.get(node)?.[0], geometry = node.geometry;
      if (entry && entry.frame === frame && geometry) for (let index = Math.min(geometry.faces.length, Math.max(0, scanFrom - scanned)), before = (scanned += geometry.faces.length) - geometry.faces.length; index < geometry.faces.length; index++) {
        if (rays >= rayLimit) { scanned = before + index; paused = true; return false; }
        const face = readFace(geometry, index, visibleCursors);
        for (let i = 1; i + 1 < face.i.length; i++) {
          const count = projectTriangle(entry, face.i[0] * 3, face.i[i] * 3, face.i[i + 1] * 3);
          if (count >= 3 && area(projected, count) >= 1e-14 && exposed(count, owner)) return true;
        }
      }
      for (const child of node.children) { if (visiblePart(child, owner, skip)) return true; if (paused) return false; }
      return false;
    };
    let headMinX = Infinity, headMaxX = -Infinity, headTop = Infinity;
    // The head's own vertices, not its bounding-box corners: seen from above, a box's far top corner (pushed back by
    // the nose, beard and hair) projects well above the skull and left a gap under the name and speech.
    const projectHead = (node) => {
      if (!node.visible || node.cameraHidden) return;
      const entry = records.get(node)?.[0];
      if (entry && entry.frame === frame) {
        projectEntry(entry);
        const v = entry.geometry.verts, m = entry.camera;
        for (let i = 0; i < v.length; i += 3) {
          const x = v[i], y = v[i + 1], z = v[i + 2];
          const depth = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
          if (depth < near) continue;
          const span = projectionDepth(depth);
          const px = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / (span * tanX) + 1) * width / 2;
          headMinX = Math.min(headMinX, px); headMaxX = Math.max(headMaxX, px);
          headTop = Math.min(headTop, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / (span * tanY)) * height / 2);
        }
      }
      for (const child of node.children) projectHead(child);
    };
    let actorMinX = Infinity, actorMinY = Infinity, actorMaxX = -Infinity, actorMaxY = -Infinity, actorBack = -Infinity;
    const boundActor = (node) => {
      if (!node.visible || node.cameraHidden) return;
      const entry = records.get(node)?.[0];
      if (entry && entry.frame === frame) {
        projectEntry(entry);
        actorBack = Math.max(actorBack, entry.maxDepth);
        actorMinX = Math.min(actorMinX, entry.minX); actorMinY = Math.min(actorMinY, entry.minY);
        actorMaxX = Math.max(actorMaxX, entry.maxX); actorMaxY = Math.max(actorMaxY, entry.maxY);
      }
      for (const child of node.children) boundActor(child);
    };
    const selectCandidates = (owner) => {
      actorMinX = actorMinY = Infinity; actorMaxX = actorMaxY = actorBack = -Infinity;
      boundActor(owner);
      const previous = candidateCount; candidateCount = 0;
      // One conservative character bound excludes unrelated scenery before
      // thousands of exact witness rays, preserving the active entry order.
      for (const entry of active) {
        if (entry.minDepth > actorBack || entry.maxX < actorMinX || entry.minX > actorMaxX || entry.maxY < actorMinY || entry.minY > actorMaxY || belongs(entry.node, owner)) continue;
        projectEntry(entry);
        if (entry.minDepth <= actorBack && entry.maxDepth >= near && entry.maxX >= actorMinX && entry.minX <= actorMaxX && entry.maxY >= actorMinY && entry.minY <= actorMaxY) candidates[candidateCount++] = entry;
      }
      for (let i = candidateCount; i < previous; i++) candidates[i] = null;
    };
    // Only an answer the head can place holds: with no head in view the anchor is the witness itself, found anew.
    const held = (result) => {
      if (!(clock - result.at < (prepared ? HOLD / 2 : HOLD))) return false;
      const p = camera.position, dx = p.x - result.eyeX, dy = p.y - result.eyeY, dz = p.z - result.eyeZ;
      return dx * dx + dy * dy + dz * dz < HOLD_MOVE * HOLD_MOVE
        && view[2] * result.backX + view[6] * result.backY + view[10] * result.backZ > HOLD_TURN;
    };
    const placeByHead = (result, head) => {
      headMinX = Infinity; headMaxX = -Infinity; headTop = Infinity;
      projectHead(head);
      if (headTop === Infinity) return false;
      result.x = (headMinX + headMaxX) / 2; result.y = headTop;
      return true;
    };
    const forget = (result) => { result.at = -Infinity; result.seen = false; result.scan = 0; return result; };
    const query = (cave) => {
      let result = memo.get(cave);
      if (!result) { result = { frame: -1, visible: false, x: 0, y: 0, at: -Infinity, seen: false, scan: 0, eyeX: 0, eyeY: 0, eyeZ: 0, backX: 0, backY: 0, backZ: 0 }; memo.set(cave, result); }
      if (result.frame === frame) return result;
      result.frame = frame; result.visible = false;
      if (!present(cave.root) || occluded && occluded(cave)) return forget(result);
      updateView();
      const head = cave.visualHead || cave.parts?.head, shown = present(head);
      const first = shown && belongs(head, cave.root) ? head : null;
      if (first && held(result)) {
        if (!result.seen) return result;
        const count = active.length;
        visit(head);
        result.visible = placeByHead(result, head);
        active.length = count;
      }
      if (!result.visible) {
        if (!prepare(cave.root)) return forget(result);
        selectCandidates(cave.root);
        // A head in view gives both the anchor and a witness. Try it before scanning the body behind a wall.
        scanFrom = first ? result.scan : 0; scanned = 0; paused = false;
        rayLimit = first ? Math.max(rayBudget, rays + RAYS_EACH) : Infinity;
        const seen = first && visiblePart(first, cave.root) || !paused && visiblePart(cave.root, cave.root, first);
        if (paused) result.scan = scanned;
        else {
          const p = camera.position;
          result.scan = 0; result.at = first ? clock : -Infinity; result.seen = seen;
          result.eyeX = p.x; result.eyeY = p.y; result.eyeZ = p.z;
          result.backX = view[2]; result.backY = view[6]; result.backZ = view[10];
        }
        if (seen) { result.visible = true; result.x = (witnessX + 1) * width / 2; result.y = (1 - witnessY) * height / 2; if (shown) placeByHead(result, head); }
        else if (paused && result.seen) result.visible = placeByHead(result, head);
      }
      result.x = Math.max(0, Math.min(width, result.x)); result.y = Math.max(0, Math.min(height, result.y));
      return result;
    };
    // Optional warming shares the frame with input and rendering. Cap each
    // callback's budget at two milliseconds; larger trees yield at checkpoints.
    let warming = 0, msPerTriangle = 0.01;
    const warm = () => {
      if (warming || typeof requestIdleCallback === "undefined") return;
      const pending = new Set();
      const collect = (node) => {
        if (!node.visible || node.cameraHidden) return;
        const geometry = node.geometry;
        if (blockerGeometry(node) && !meshes.has(geometry)) pending.add(geometry);
        for (const child of node.children) collect(child);
      };
      collect(root);
      const slice = (deadline) => {
        warming = 0;
        const until = performance.now() + Math.min(2, deadline.timeRemaining());
        while (pending.size) {
          const remaining = Math.min(deadline.timeRemaining(), until - performance.now());
          if (remaining <= 0) break;
          const geometry = pending.values().next().value;
          if (meshes.has(geometry)) { pending.delete(geometry); continue; }
          const existing = builds.get(geometry);
          let triangles = existing?.triangles ?? 0;
          if (!existing) {
            for (let index = 0; index < geometry.faces.length; index++) {
              const face = readFace(geometry, index);
              if (face.visibility !== false && face.i.length > 2) triangles += face.i.length - 2;
            }
          }
          const estimated = triangles * msPerTriangle + 1;
          if (estimated > remaining || existing) {
            // Ownership wrappers retain treeOf's exact source-sharing checks.
            if (geometry.matrixSourceGeometry) { pending.delete(geometry); continue; }
            const work = startMesh(geometry);
            work.triangles = triangles;
            work.slice.until = until;
            const next = work.steps.next();
            if (next.done) { keep(geometry, next.value); builds.delete(geometry); pending.delete(geometry); }
            else break;
            continue;
          }
          const start = performance.now();
          treeOf(geometry);
          pending.delete(geometry);
          if (triangles) { const rate = (performance.now() - start) / triangles; msPerTriangle = msPerTriangle ? msPerTriangle * 0.8 + rate * 0.2 : rate; }
        }
        if (pending.size) warming = requestIdleCallback(slice);
      };
      warming = requestIdleCallback(slice);
    };
    return {
      warm,
      // `dt` advances the hold; without it nothing is held or put off and every answer is found whole.
      begin: (dt) => {
        frame++; prepared = false; rays = 0;
        if (dt === undefined) { clock = 0; rayBudget = Infinity; memo = new WeakMap(); }
        else { clock += dt; rayBudget = RAYS; }
      },
      visible: (cave) => query(cave).visible,
      anchor: (cave, out) => { const result = query(cave); if (!result.visible) return false; out.x = result.x; out.y = result.y; return true; },
      dispose: () => { if (warming) cancelIdleCallback(warming); warming = 0; active.length = candidates.length = candidateCount = 0; records = new WeakMap(); memo = new WeakMap(); hitEntry = null; }
    };
  };
  BL.characterVisibility = { create, meshOf, ground };
})();
