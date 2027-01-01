// Immutable CPU meshes, on by default; ?compactGeometry=0 keeps every mesh in its classic form. The compact copy
// remains available for context restoration and Canvas 2D; this does not change either renderer's GPU upload format.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const enabled = new URLSearchParams(window.location.search).get("compactGeometry") !== "0";
  const CORE = new Set(["i", "color"]);
  const own = Object.prototype.hasOwnProperty, INDEX = /^(0|[1-9][0-9]*)$/;
  const indexOf = (key) => typeof key === "string" && INDEX.test(key) ? Number(key) : -1;
  const storageOf = (geometry) => {
    const data = geometry.compactGeometry;
    // Some builders spread a template then replace its faces or vertices. A borrowed marker is not that mesh.
    if (data && data.owner === geometry) return data;
    return data && geometry.verts === data.positions && geometry.faces === data.faces ? data : null;
  };
  // Colours that are not three whole bytes, kept exactly in one list for the mesh: an entry is its length, then its
  // numbers, and faces in a row of one colour share theirs. `at` holds where each face's entry starts, 0 for a face
  // whose bytes say it all; it is null in a mesh without any. (An array of its own for each cost far more than it held.)
  const NO_EXTRAS = Object.freeze({ size: 0, at: null, values: new Float64Array(0) });
  const extrasWriter = () => {
    let at = null, values = null, used = 1, last = 0, size = 0;
    const grown = (data, length) => {
      if (length <= data.length) return data;
      const next = new data.constructor(Math.max(length, data.length * 2));
      next.set(data);
      return next;
    };
    const same = (data, start, length) => {
      if (!last || values[last] !== length) return false;
      for (let k = 0; k < length; k++) if (!Object.is(values[last + 1 + k], data[start + k])) return false;
      return true;
    };
    return {
      set(index, data, start = 0, length = data.length) {
        at = grown(at || new Uint32Array(1024), index + 1);
        if (!same(data, start, length)) {
          values = grown(values || new Float64Array(1024), used + 1 + length);
          last = used; values[used++] = length;
          for (let k = 0; k < length; k++) values[used++] = data[start + k];
        }
        at[index] = last; size++;
      },
      done(count) {
        if (!size) return NO_EXTRAS;
        const starts = new (indexType(used))(count);
        starts.set(at.subarray(0, count));
        return { size, at: starts, values: values.slice(0, used) };
      }
    };
  };
  const extraAt = (data, index) => { const { at } = data.colorExtras; return at ? at[index] : 0; };
  // Numeric getters share one high-water prototype. A cursor moves two windows into the typed storage;
  // it never creates an index/color subarray, resizes an array or copies a face's graph on a read.
  let windowSlots = 0;
  class ArrayWindow {
    constructor() { this.data = null; this.start = this.length = 0; }
    every(fn) { for (let i = 0; i < this.length; i++) if (!fn(this.data[this.start + i], i, this)) return false; return true; }
    *[Symbol.iterator]() { for (let i = 0; i < this.length; i++) yield this.data[this.start + i]; }
  }
  const reserveWindows = (count) => {
    while (windowSlots < count) {
      const index = windowSlots++;
      Object.defineProperty(ArrayWindow.prototype, index, { get() { return index < this.length ? this.data[this.start + index] : undefined; } });
    }
  };
  const readFace = (geometry, index, out) => {
    const data = storageOf(geometry);
    if (!data) return geometry.faces[index];
    if (index < 0 || index >= data.count) return undefined;
    const start = data.offsets[index], end = data.offsets[index + 1], ids = out.i, color = out.color;
    ids.data = data.indices; ids.start = start; ids.length = end - start;
    const extra = extraAt(data, index), { values } = data.colorExtras;
    color.data = extra ? values : data.colors; color.start = extra ? extra + 1 : index * 3; color.length = extra ? values[extra] : 3;
    const kind = data.kinds[index];
    for (let k = 0; k < data.columns.length; k++) {
      const column = data.columns[k], code = column.codes[kind];
      out[column.key] = code ? column.values[code - 1] : undefined;
    }
    return out;
  };
  // One cursor belongs to one synchronous reader, never to the geometry. Reading the next face overwrites it.
  const createCursor = (geometry) => {
    const out = { i: new ArrayWindow(), color: new ArrayWindow() }, data = storageOf(geometry);
    if (data) {
      reserveWindows(Math.max(data.maxCorners, data.maxColor));
      for (const column of data.columns) out[column.key] = undefined;
    }
    return out;
  };
  // One synchronous reader's way to any face of a mesh, packed or plain, for its corners and the `keys` it names. A
  // packed face comes in one record, overwritten by the next read.
  const reader = (geometry, keys = []) => {
    const data = storageOf(geometry);
    if (!data) return index => geometry.faces[index];
    // One corner list for each size, never resized, and a field is written only where its code moves on.
    const { offsets, indices } = data, fields = createFields(data, keys), out = fields.face;
    const lists = Array.from({ length: data.maxCorners + 1 }, (_, size) => new Array(size).fill(0));
    out.i = lists[0];
    return index => {
      const start = offsets[index], ids = lists[offsets[index + 1] - start];
      for (let k = 0; k < ids.length; k++) ids[k] = indices[start + k];
      out.i = ids;
      return readFields(index, fields);
    };
  };
  // A whole-mesh reader that takes corners and colours from the typed arrays itself reads the rest here: one plain
  // record of the `keys` it asks for, rewritten only where a face's kind differs from the last one read.
  const createFields = (data, keys) => {
    const columns = data.columns.filter(column => keys.includes(column.key)), face = {};
    for (const key of keys) face[key] = undefined;
    return { columns, kinds: data.kinds, kind: -1, codes: new Uint32Array(columns.length), face };
  };
  const readFields = (index, fields) => {
    const { columns, codes, face } = fields, kind = fields.kinds[index];
    if (kind === fields.kind) return face;
    fields.kind = kind;
    for (let k = 0; k < columns.length; k++) {
      const code = columns[k].codes[kind];
      if (code === codes[k]) continue;
      codes[k] = code;
      face[columns[k].key] = code ? columns[k].values[code - 1] : undefined;
    }
    return face;
  };
  const plainColor = (data, index) => {
    const extra = extraAt(data, index), { values } = data.colorExtras;
    return extra ? Array.from(values.subarray(extra + 1, extra + 1 + values[extra])) : Array.from(data.colors.subarray(index * 3, index * 3 + 3));
  };
  // The colour alone of any face of a mesh, packed or plain; `reader` leaves it out.
  const colorOf = (geometry, index) => { const data = storageOf(geometry); return data ? plainColor(data, index) : geometry.faces[index].color; };
  const plainFace = (data, index) => {
    const face = { i: Array.from(data.indices.subarray(data.offsets[index], data.offsets[index + 1])), color: plainColor(data, index) };
    for (const column of data.columns) {
      const code = column.codes[data.kinds[index]];
      if (code) face[column.key] = column.values[code - 1];
    }
    return face;
  };
  const legacyFace = (data, index) => {
    let face = data.legacy.get(index);
    if (face) return face;
    face = plainFace(data, index);
    Object.freeze(face.i); Object.freeze(face.color); Object.freeze(face);
    data.legacy.set(index, face);
    return face;
  };
  // A builder copying a packed mesh's faces into a new one (`merge`, a track's sector bake) takes fresh plain records,
  // which leave its legacy cache empty; an unpacked mesh's faces come back as they are.
  const copyFace = (geometry, index) => { const data = storageOf(geometry); return data ? plainFace(data, index) : geometry.faces[index]; };
  // Keep Array.isArray, numeric access and Array prototype readers during migration. Only an unsupported reader
  // asks for a persistent face view; each index materializes once, so repeated access creates nothing further.
  // Renderer and visibility readers use cursors and leave this bounded compatibility cache empty.
  // The array behind it stays empty and its length is answered here: an array of that length holds a slot a face.
  const legacyFaces = (data) => {
    const target = [];
    return new Proxy(target, {
      get: (array, key, receiver) => {
        if (key === "length") return data.count;
        const index = indexOf(key);
        return index >= 0 ? index < data.count ? legacyFace(data, index) : undefined : Reflect.get(array, key, receiver);
      },
      has: (array, key) => { const index = indexOf(key); return index >= 0 ? index < data.count : Reflect.has(array, key); },
      getOwnPropertyDescriptor: (array, key) => {
        if (key === "length") return { value: data.count, writable: true, enumerable: false, configurable: false };
        const index = indexOf(key);
        return index >= 0 && index < data.count ? { value: legacyFace(data, index), enumerable: true, configurable: true, writable: false } : Reflect.getOwnPropertyDescriptor(array, key);
      },
      ownKeys: () => {
        const keys = new Array(data.count + 1);
        for (let index = 0; index < data.count; index++) keys[index] = String(index);
        keys[data.count] = "length";
        return keys;
      },
      preventExtensions: () => { throw new TypeError("Compact geometry is immutable"); },
      set: () => { throw new TypeError("Compact geometry is immutable"); },
      defineProperty: () => { throw new TypeError("Compact geometry is immutable"); },
      deleteProperty: () => { throw new TypeError("Compact geometry is immutable"); }
    });
  };
  const indexType = max => max <= 0xff ? Uint8Array : max <= 0xffff ? Uint16Array : Uint32Array;
  const flagsOf = (face) => (face.visibility === false ? 1 : 0) | (face.road ? 2 : 0) | (face.water ? 4 : 0) | (face.lake ? 8 : 0)
    | (face.matrixCave || face.matrixLocalGlyphSurface || face.matrixWorldGlyphSurface || face.matrixPermanentFallback ? 16 : 0);
  const byteColor = (color) => {
    let bytes = color.length === 3;
    for (let k = 0; k < color.length; k++) if (!Number.isInteger(color[k]) || color[k] < 0 || color[k] > 255 || Object.is(color[k], -0)) bytes = false;
    return bytes;
  };
  const columnType = (values) => values.length < 256 ? Uint8Array : values.length < 65536 ? Uint16Array : Uint32Array;
  // What faces carry besides their corners and colour: few distinct sets of fields serve a whole mesh (the island's
  // 367,598 faces come in 28,433), so a face keeps one number, its kind, and each field a code for every kind.
  // `add` answers a face's kind, and `flags[kind]` holds its flags.
  const createKinds = () => {
    const columns = [], byKey = new Map(), byHash = new Map(), next = [], flags = [];
    let codes = [], count = 0, last = -1;
    const columnFor = (key, face) => {
      if (!own.call(Object.getOwnPropertyDescriptor(face, key), "value")) throw new TypeError("Compact geometry needs data face fields");
      const column = { key, at: columns.length, codes: new Array(count).fill(0), values: [], ids: new Map(), last: undefined, code: 0 };
      byKey.set(key, column); columns.push(column); codes.push(0);
      return column;
    };
    const same = (kind) => {
      for (let k = 0; k < columns.length; k++) if (columns[k].codes[kind] !== codes[k]) return false;
      return true;
    };
    const add = (face) => {
      codes.fill(0);
      let n = 0;
      // Its own fields alone: a packed face's prototype is Object's, which has none to list.
      for (const key in face) {
        if (key === "i" || key === "color") continue;
        // Faces of one builder name their fields in one order, and neighbours mostly share their values.
        let column = columns[n++];
        if (!column || column.key !== key) column = byKey.get(key) || columnFor(key, face);
        const value = face[key];
        if (!column.code || !Object.is(value, column.last)) {
          const valueKey = Object.is(value, -0) ? NEGATIVE_ZERO : value;
          let code = column.ids.get(valueKey);
          if (code === undefined) { code = column.values.length + 1; column.ids.set(valueKey, code); column.values.push(value); }
          column.last = value; column.code = code;
        }
        codes[column.at] = column.code;
      }
      if (last >= 0 && same(last)) return last;
      let hash = 0;
      for (let k = 0; k < codes.length; k++) if (codes[k]) hash = Math.imul(hash ^ codes[k] + k * 65599, 16777619);
      const first = byHash.get(hash);
      for (let kind = first; kind !== undefined; kind = next[kind]) if (same(kind)) return last = kind;
      for (let k = 0; k < codes.length; k++) columns[k].codes.push(codes[k]);
      next.push(first); flags.push(flagsOf(face)); byHash.set(hash, count);
      return last = count++;
    };
    const done = () => columns.map(({ key, codes, values }) => ({ key, codes: columnType(values).from(codes), values }));
    return { add, flags, done, get count() { return count; } };
  };
  // Publish atomically after validation, releasing the source face objects and double arrays. Lines, normals,
  // and every geometry-level sidecar stay with their owner. No closure here captures the old arrays.
  const bytesOf = ({ positions, offsets, indices, colors, flags, kinds, columns, colorExtras }) => {
    let byteLength = positions.byteLength + offsets.byteLength + indices.byteLength + colors.byteLength + flags.byteLength + kinds.byteLength;
    for (const column of columns) byteLength += column.codes.byteLength;
    if (colorExtras.at) byteLength += colorExtras.at.byteLength + colorExtras.values.byteLength;
    return byteLength;
  };
  // A packed list never changes, so meshes whose lists hold the same numbers hold one between them: an outfit on every
  // rig, a character's parts in other colours, a piece repeated about a room. `held` finds a list by a few of its words
  // and keeps it weakly; a list shorter than `LEAST_SHARED` bytes costs less than looking for its double.
  const LEAST_SHARED = 512, held = new Map();
  let sweepAt = 2048;
  const wordsOf = (list) => list.byteOffset % 4 ? null : new Uint32Array(list.buffer, list.byteOffset, list.byteLength >> 2);
  const sameList = (a, b, words) => {
    if (a.constructor !== b.constructor || a.length !== b.length) return false;
    const others = wordsOf(b);
    for (let i = 0; i < words.length; i++) if (words[i] !== others[i]) return false;
    // What is left past the last whole word is a few small whole numbers.
    for (let i = words.length * 4 / a.BYTES_PER_ELEMENT; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  const share = (list) => {
    const words = list.byteLength < LEAST_SHARED ? null : wordsOf(list);
    if (!words) return list;
    let key = list.length ^ list.BYTES_PER_ELEMENT;
    for (let i = 0, step = words.length / 61; i < words.length; i += step) key = Math.imul(key ^ words[i | 0], 16777619) ^ key >>> 15;
    for (let ref; (ref = held.get(key)); key = key + 1 | 0) {
      const other = ref.deref();
      if (!other) break;
      if (sameList(list, other, words)) return other;
    }
    held.set(key, new WeakRef(list));
    if (held.size > sweepAt) {
      for (const [at, ref] of held) if (!ref.deref()) held.delete(at);
      sweepAt = Math.max(2048, held.size * 2);
    }
    return list;
  };
  // Lists every mesh of plain quads repeats, each the start of one long one: `step` 1 counts its corners, 4 its faces'
  // first corners, 0 is a field no face carries. `room` is the longest the caller knows it will ask for; none is made
  // longer than its numbers can count. The meshes reading one keep it: it goes with the last of them.
  const runs = new Map();
  const run = (step, Type, length, room = length) => {
    const key = `${step} ${Type.name}`, buffer = runs.get(key)?.deref();
    let list = buffer && new Type(buffer);
    if (!list || list.length < length) {
      list = new Type(Math.max(length, Math.min(Math.max(room, list ? list.length * 2 : 4096), 256 ** Type.BYTES_PER_ELEMENT / step)));
      if (step) for (let i = 0; i < list.length; i++) list[i] = i * step;
      runs.set(key, new WeakRef(list.buffer));
    }
    return list.subarray(0, length);
  };
  const isRun = (list, step) => { for (let i = 0; i < list.length; i++) if (list[i] !== i * step) return false; return true; };
  const shareRun = (list, step) => list.byteLength >= LEAST_SHARED && isRun(list, step) ? run(step, list.constructor, list.length) : share(list);
  const sharedLists = (fields, moving = false) => ({ ...fields, positions: moving ? fields.positions : share(fields.positions), offsets: shareRun(fields.offsets, 4), indices: shareRun(fields.indices, 1),
    colors: share(fields.colors), flags: shareRun(fields.flags, 0), kinds: shareRun(fields.kinds, 0) });
  // Points that can be made again (`spread`) stand only while something reads them: `positions` are the first.
  const respread = (positions, spread) => {
    let last = new WeakRef(positions);
    return () => {
      let list = last.deref();
      if (!list) { list = spread(); last = new WeakRef(list); }
      return list;
    };
  };
  const publish = (geometry, fields, spread = null) => {
    const { positions, offsets, indices, colors, flags, kinds, columns, colorExtras, count, maxCorners, maxColor } = fields;
    const data = { version: 1, positions, offsets, indices, colors, flags, kinds, columns, colorExtras, count, maxCorners, maxColor, byteLength: bytesOf(fields), legacy: new Map(), fill: 0, owner: null };
    data.faces = legacyFaces(data);
    // Reassigning either throws (every module is strict); the typed positions themselves cannot refuse a write.
    if (spread) {
      const get = respread(positions, spread);
      Object.defineProperty(data, "positions", { get, enumerable: true });
      Object.defineProperty(geometry, "verts", { get, enumerable: true, configurable: false });
      // Neither can be reassigned, so the mesh is known without spreading its points to compare them.
      data.owner = geometry; data.byteLength += spread.byteLength - positions.byteLength;
    } else Object.defineProperty(geometry, "verts", { value: positions, enumerable: true, writable: false, configurable: false });
    Object.defineProperty(geometry, "faces", { value: data.faces, enumerable: true, writable: false, configurable: false });
    geometry.compactGeometry = data;
    return geometry;
  };
  // What `pack` makes of a mesh of quads, each on four vertices of its own in a row, without its faces ever standing
  // as objects (keep-snapshot.js). `kinds` are the distinct faces but for their corners, in the order they first come
  // up, `kind` each face's. The corners simply count up, so every such mesh reads them off one list, made at once as
  // long as the largest of them, of `most` faces, needs. With `spread` the mesh keeps no points of its own: it makes
  // the very same `positions` again, from `spread.byteLength` bytes, for whoever reads them next.
  const packQuads = (geometry, { positions, spread = null, kinds, kind, most }) => {
    const count = kind.length, corners = count * 4;
    const offsets = run(4, indexType(corners), count + 1, most + 1), indices = run(1, indexType(corners - 1), corners, most * 4);
    const colors = new Uint8Array(count * 3), flags = new Uint8Array(count), extras = extrasWriter(), fields = createKinds();
    const plain = kinds.map(({ color }) => byteColor(color)), of = kinds.map(fields.add), faceKinds = new (indexType(fields.count - 1))(count);
    for (let n = 0; n < count; n++) {
      const c = n * 3, at = kind[n], color = kinds[at].color;
      colors[c] = color[0]; colors[c + 1] = color[1]; colors[c + 2] = color[2];
      if (!plain[at]) extras.set(n, color);
      faceKinds[n] = of[at]; flags[n] = fields.flags[of[at]];
    }
    return publish(geometry, { positions, offsets, indices, colors: share(colors), flags: shareRun(flags, 0), kinds: shareRun(faceKinds, 0), columns: fields.done(),
      colorExtras: extras.done(count), count, maxCorners: 4, maxColor: kinds.reduce((widest, { color }) => Math.max(widest, color.length), 3) }, spread);
  };
  // Faces of a packed mesh as a mesh of their own on the same vertices: `picks` are its face numbers in order, and
  // `corners`, if any, holds the vertex list of any pick cut to another shape. No face stands as an object on the way,
  // and the two meshes share one list of kinds. A mesh already chosen from `source` is chosen again in place,
  // in the arrays it has while they are long enough, if it is marked `refilled`; its owner first releases what was read
  // from it, and each `fill` counts one, for a reader that keeps anything of its faces. Its own lists are written again,
  // so they are never shared.
  const select = (geometry, source, picks, corners = null) => {
    const from = storageOf(source), old = storageOf(geometry), count = picks.length;
    if (old && !geometry.refilled) throw new TypeError("Compact geometry is immutable");
    const { offsets: starts, indices: ids, colors: shades, flags: marks, kinds: sorts } = from;
    // Without cuts the source's largest face bounds every choice, so a cursor made for one reads the next.
    let total = 0, maxCorners = corners ? 0 : from.maxCorners;
    for (let n = 0; n < count; n++) {
      const cut = corners && corners.get(n), size = cut ? cut.length : starts[picks[n] + 1] - starts[picks[n]];
      total += size; maxCorners = Math.max(maxCorners, size);
    }
    const room = old && count < old.offsets.length && total <= old.indices.length ? old : null;
    const offsets = room ? room.offsets : new (indexType(total))(count + 1), indices = room ? room.indices : new from.indices.constructor(total);
    const colors = room ? room.colors : new Uint8Array(count * 3), flags = room ? room.flags : new Uint8Array(count);
    const kinds = room ? room.kinds : new from.kinds.constructor(count), extras = extrasWriter();
    for (let n = 0, at = 0; n < count; n++) {
      const face = picks[n], cut = corners && corners.get(n), start = starts[face], end = starts[face + 1];
      if (cut) for (let k = 0; k < cut.length; k++) indices[at++] = cut[k];
      else for (let k = start; k < end; k++) indices[at++] = ids[k];
      offsets[n + 1] = at;
      colors[n * 3] = shades[face * 3]; colors[n * 3 + 1] = shades[face * 3 + 1]; colors[n * 3 + 2] = shades[face * 3 + 2];
      flags[n] = marks[face]; kinds[n] = sorts[face];
      const extra = extraAt(from, face), { values } = from.colorExtras;
      if (extra) extras.set(n, values, extra + 1, values[extra]);
    }
    const fields = { positions: from.positions, offsets, indices, colors, flags, kinds, columns: from.columns, colorExtras: extras.done(count), count, maxCorners, maxColor: from.maxColor };
    if (!old) return publish(geometry, fields);
    Object.assign(old, fields, { byteLength: bytesOf(fields), fill: old.fill + 1 });
    old.legacy.clear();
    return geometry;
  };
  // A mesh too large to stand as objects while it is built. `verts.push` and `faces.push` copy what they are given into
  // growing typed columns, so a face record lives only until it is written; `publish` leaves what `pack` would.
  const createWriter = () => {
    const grown = (data, size) => {
      if (size <= data.length) return data;
      const next = new data.constructor(Math.max(size, data.length * 2));
      next.set(data);
      return next;
    };
    const extras = extrasWriter(), fields = createKinds();
    let indices = new Uint32Array(4096), offsets = new Uint32Array(1024), colors = new Uint8Array(3072), kinds = new Uint32Array(1024);
    let count = 0, corners = 0, maxCorners = 0, maxColor = 3;
    const verts = { data: new Float64Array(12288), length: 0, push(x, y, z) {
      const at = verts.length, data = verts.data = grown(verts.data, at + 3);
      data[at] = x; data[at + 1] = y; data[at + 2] = z;
      return verts.length = at + 3;
    } };
    const faces = { get length() { return count; }, push(face) {
      const { i, color } = face, index = count++;
      kinds = grown(kinds, count); colors = grown(colors, count * 3);
      offsets = grown(offsets, count + 1); indices = grown(indices, corners + i.length);
      for (let k = 0; k < i.length; k++) indices[corners++] = i[k];
      offsets[count] = corners; maxCorners = Math.max(maxCorners, i.length); maxColor = Math.max(maxColor, color.length);
      for (let k = 0; k < 3; k++) colors[index * 3 + k] = color[k];
      if (!byteColor(color)) extras.set(index, color);
      kinds[index] = fields.add(face);
      return count;
    } };
    // `positions` and `remap` are the welded vertices and each written vertex's number among them.
    const finish = (geometry, positions, remap) => {
      const Indices = indexType(positions.length / 3 - 1), packed = new Indices(corners);
      for (let k = 0; k < corners; k++) packed[k] = remap[indices[k]];
      return publish(geometry, sharedLists({ positions, offsets: indexType(corners).from(offsets.subarray(0, count + 1)), indices: packed,
        colors: colors.slice(0, count * 3), flags: Uint8Array.from({ length: count }, (_, index) => fields.flags[kinds[index]]),
        kinds: indexType(fields.count - 1).from(kinds.subarray(0, count)), columns: fields.done(), colorExtras: extras.done(count), count, maxCorners, maxColor }));
    };
    return { verts, faces, finish };
  };
  // The classic form again, for a reader that needs it: every distinct colour is one array, as a palette's is.
  const unpack = (geometry) => {
    const data = storageOf(geometry), colors = new Map(), { compactGeometry, ...rest } = geometry;
    return { ...rest, faces: Array.from({ length: data.count }, (_, index) => {
      const face = plainFace(data, index), key = face.color.join();
      if (!colors.has(key)) colors.set(key, face.color);
      face.color = colors.get(key);
      return face;
    }) };
  };
  const pack = (geometry, { immutable = false, renderOnly = false, precision = 32, moving = false } = {}) => {
    if (!enabled || storageOf(geometry)) return geometry;
    if (!immutable && !moving || !renderOnly) throw new TypeError("Compact geometry requires immutable render-only ownership");
    if (precision !== 32 && precision !== 64) throw new TypeError("Compact geometry needs 32-bit or 64-bit positions");
    const faces = geometry.faces, verts = geometry.verts, count = faces.length;
    if (!count) return geometry;
    const colors = new Uint8Array(count * 3), flags = new Uint8Array(count), fields = createKinds(), extras = extrasWriter();
    let kinds = new Uint8Array(count);
    let corners = 0, maxCorners = 0, maxColor = 3, color = null, bytes = true;
    for (let index = 0; index < count; index++) {
      const face = faces[index];
      if (Object.getPrototypeOf(face) !== Object.prototype) throw new TypeError("Compact geometry needs plain face records");
      corners += face.i.length; maxCorners = Math.max(maxCorners, face.i.length);
      // Runs of faces share their colour's array, and their fields' values below.
      if (face.color !== color) { color = face.color; bytes = byteColor(color); maxColor = Math.max(maxColor, color.length); }
      for (let k = 0; k < 3 && k < color.length; k++) colors[index * 3 + k] = color[k];
      // Some authored Matrix colours have a fourth, negative marker; preserve non-byte colours exactly.
      if (!bytes) extras.set(index, color);
      const kind = fields.add(face);
      if (kind > 0xff && kinds.BYTES_PER_ELEMENT < 2 || kind > 0xffff && kinds.BYTES_PER_ELEMENT < 4) kinds = indexType(kind).from(kinds);
      kinds[index] = kind; flags[index] = fields.flags[kind];
    }
    // Vertex IDs and offsets have independent ranges. The terminal offset is
    // the corner count itself, including when it lands exactly on a width boundary.
    const Offsets = indexType(corners), Indices = indexType(verts.length / 3 - 1);
    const offsets = new Offsets(count + 1), indices = new Indices(corners);
    let start = 0;
    for (let index = 0; index < count; index++) {
      const ids = faces[index].i;
      offsets[index] = start;
      for (let k = 0; k < ids.length; k++) {
        const vertex = ids[k];
        if (!Number.isInteger(vertex) || vertex < 0 || vertex * 3 + 2 >= verts.length) throw new RangeError("Compact geometry has an invalid vertex index");
        indices[start++] = vertex;
      }
    }
    offsets[count] = start;
    // Exact points another packed mesh already holds (bifrost-echo.js draws a character's in its own colours) are shared.
    const positions = moving ? verts : precision === 32 ? Float32Array.from(verts) : verts instanceof Float64Array ? verts : Float64Array.from(verts);
    return publish(geometry, sharedLists({ positions, offsets, indices, colors, flags, kinds, columns: fields.done(), colorExtras: extras.done(count), count, maxCorners, maxColor }, moving));
  };
  // A mesh whose points move (`dynamic`) has its faces packed alone: `verts` stays the one list its owner writes, never
  // copied nor shared with a mesh that happens to lie the same.
  const ownPoints = (geometry) => { if (!(geometry.verts instanceof Float64Array)) throw new TypeError("A moving mesh needs its points in 64 bits"); };
  const packMoving = (geometry) => { ownPoints(geometry); return pack(geometry, { renderOnly: true, moving: true }); };
  // The same for a copy of packed `source` with moving points of its own: the two hold one set of faces.
  const moving = (geometry, source) => {
    const data = storageOf(source);
    if (!data) return geometry;
    ownPoints(geometry);
    return publish(geometry, { ...fieldsOf(source), positions: geometry.verts });
  };
  // A packed mesh's own lists, and a mesh made of them again (terrain-pack.js saves the island so).
  const FIELDS = ["positions", "offsets", "indices", "colors", "flags", "kinds", "columns", "colorExtras", "count", "maxCorners", "maxColor"];
  const fieldsOf = (geometry) => { const data = storageOf(geometry); return Object.fromEntries(FIELDS.map(key => [key, data[key]])); };
  const restore = (geometry, fields) => publish(geometry, sharedLists(fields));
  const NEGATIVE_ZERO = Object.freeze({});
  BL.compactGeometry = { enabled, pack, packMoving, moving, packQuads, fieldsOf, restore, unpack, select, createWriter, storageOf, createCursor, readFace, reader, createFields, readFields, copyFace, colorOf };
})();
