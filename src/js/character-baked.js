// A baked character: an Ooga as plain data, its builder's output written down once, so the game can show it without
// running the code that made it (docs/character-repos.md). Shared unchanged by the classic page and the Worker:
// `validate` checks the model, `allowedRevision` pins the one exception. `restore` (page only) turns one back into the template
// `models.templateFor` would have built, and `bake` (page only, from a build made with compactGeometry off) writes one.
// `pack`, `unpack` and `read` carry one to the page small and exact to the byte.
(() => {
  "use strict";
  const scope = typeof window === "undefined" ? globalThis : window;
  const BL = scope.BL = scope.BL || {};
  const STANDARD = 1, BODY = "hero-1";
  const LIMITS = Object.freeze({ bytes: 2 * 1024 * 1024, nodes: 96, geometries: 96, verts: 120000, faces: 80000, faceVerts: 64,
    reach: 6, extent: 12, measure: 3, drop: 0.5, scale: 50, number: 1e4, text: 200, idle: 24, look: 64, object: 24, depth: 3 });
  const HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/, KEY = /^[A-Za-z][A-Za-z0-9]{0,31}$/;
  const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;
  // The builder's hooks a character may have been baked from: kept by name only, so the equipment and the wardrobe
  // know what kind of head and body it has. A baked character never runs one.
  const HOOKS = Object.freeze(["torso", "club", "gear", "skull", "hat", "crown", "eyes", "mark", "hatNodes", "headgear", "extras", "refine", "model", "tint"]);
  // What a node may carry beyond its transform, by kind: numbers, flags, small objects of numbers, and references.
  const NODE_NUMBERS = Object.freeze(["glow", "highlight", "scorch", "ember", "poseYaw", "poseLean", "poseLeanY", "poseTip", "ammoPopAt", "swing", "forearm", "hang", "flatDrop", "depthBias", "smokeOpacity"]);
  const NODE_FLAGS = Object.freeze(["visible", "cameraHidden", "ammoReloading", "hand", "portraitHidden", "surface", "flat", "sightHidden", "reptile", "hop"]);
  const NODE_OBJECTS = Object.freeze(["ride", "packAt"]);
  const GEO_NUMBERS = Object.freeze(["weaponLength", "slingTurn", "combatTurn"]);
  const GEO_FLAGS = Object.freeze(["characterPart", "stoneAxe", "castShadow", "slingHiltUp", "depthOffset", "smooth"]);

  // ---- bytes: base64 of typed arrays, by hand, so every runtime that loads this file reads it alike ----
  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", CODES = new Int16Array(128).fill(-1);
  for (let i = 0; i < 64; i++) CODES[ALPHABET.charCodeAt(i)] = i;
  const toBase64 = (array) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength), out = [];
    for (let i = 0; i < bytes.length; i += 3) {
      const n = bytes[i] << 16 | (bytes[i + 1] || 0) << 8 | (bytes[i + 2] || 0);
      out.push(ALPHABET[n >> 18 & 63] + ALPHABET[n >> 12 & 63] + (i + 1 < bytes.length ? ALPHABET[n >> 6 & 63] : "=") + (i + 2 < bytes.length ? ALPHABET[n & 63] : "="));
    }
    return out.join("");
  };
  const fromBase64 = (text, Type) => {
    if (typeof text !== "string" || text.length > LIMITS.bytes * 2 || text.length % 4) return null;
    const pad = text.endsWith("==") ? 2 : text.endsWith("=") ? 1 : 0, length = text.length / 4 * 3 - pad;
    if (length % Type.BYTES_PER_ELEMENT) return null;
    const bytes = new Uint8Array(length);
    for (let i = 0, o = 0; i < text.length; i += 4) {
      let n = 0;
      for (let k = 0; k < 4; k++) {
        const c = text.charCodeAt(i + k), v = c === 61 && i + k >= text.length - pad ? 0 : c < 128 ? CODES[c] : -1;
        if (v < 0) return null;
        n = n << 6 | v;
      }
      if (o < length) bytes[o++] = n >> 16 & 255;
      if (o < length) bytes[o++] = n >> 8 & 255;
      if (o < length) bytes[o++] = n & 255;
    }
    return new Type(bytes.buffer);
  };

  // The icon renderer projects the builder's doubles. Rounding them to
  // Float32 can change both the portrait bounds and which face wins a tie.
  // For migration only, keep distinct coordinates once. Their indices fit
  // exactly in the existing Float32 stream (at most 3 * LIMITS.verts).
  const writePositions = (out, verts, exact) => {
    if (!exact || verts.every(v => v === Math.fround(v))) {
      out.verts = toBase64(Float32Array.from(verts));
      return;
    }
    const values = [], ids = new Map();
    const indices = Float32Array.from(verts, v => {
      const key = Object.is(v, -0) ? "-0" : v;
      let id = ids.get(key);
      if (id === undefined) {
        id = values.length;
        ids.set(key, id);
        values.push(v);
      }
      return id;
    });
    out.verts = toBase64(indices);
    out.coordinates = toBase64(Float64Array.from(values));
  };
  const positionsOf = x => {
    const v = fromBase64(x.verts, Float32Array);
    if (!v || x.coordinates === undefined) return v;
    if (v.length > LIMITS.verts * 3 || v.length % 3) return null;
    const values = fromBase64(x.coordinates, Float64Array);
    if (!values || !values.length || values.length > v.length
      || !values.every(n => Math.abs(n) <= LIMITS.reach)) return null;
    let count = 0;
    for (const id of v) {
      if (!Number.isInteger(id) || id < 0 || id > count || id >= values.length) return null;
      if (id === count) count++;
    }
    return count === values.length ? Float64Array.from(v, id => values[id]) : null;
  };

  // ---- packing: the same file in a tenth of the bytes, for the wire only (docs/character-repos.md, The packed copy) ----
  // Exact: `unpack(pack(data))` is `data` to the byte, or `pack` answers null and the JSON is served as it is. The JSON
  // stays the record: what owners publish, what is checked and what a digest names. Layout: a varint length, the file as
  // JSON with each mesh array replaced by 0, then the arrays in the order the file lists them.
  const ARRAYS = Object.freeze({ verts: Float32Array, sizes: Uint8Array, index: Uint32Array, colors: Uint8Array, emissive: Float64Array, normals: Float32Array });
  const bytesOf = (array) => new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  const writer = () => {
    const out = [];
    const uint = (n) => { while (n > 127) { out.push(n % 128 | 128); n = Math.floor(n / 128); } out.push(n); };
    const raw = (bytes) => { for (const b of bytes) out.push(b); };
    // Each as its difference from the one before it, small numbers of either sign in one byte.
    const deltas = (list) => { let last = 0; for (const n of list) { const d = n - last; last = n; uint(d < 0 ? -2 * d - 1 : 2 * d); } };
    // Along each axis, the distinct values in the order they first come, like bytes together, then each corner's as how
    // many first came since: a shape repeats its coordinates far more than its corners.
    const floats = (v) => {
      const bits = new Uint32Array(v.buffer, v.byteOffset, v.length);
      for (let k = 0; k < 3; k++) {
        const seen = new Map(), back = [];
        for (let i = k; i < bits.length; i += 3) {
          const n = seen.get(bits[i]);
          back.push(n === undefined ? 0 : seen.size - n);
          if (n === undefined) seen.set(bits[i], seen.size);
        }
        const b = bytesOf(Uint32Array.from(seen.keys()));
        uint(seen.size); for (let j = 0; j < 4; j++) for (let i = j; i < b.length; i += 4) out.push(b[i]);
        back.forEach(uint);
      }
    };
    // Records of `size` bytes (a colour, a glow) by number from a list of the distinct ones.
    const palette = (b, size) => {
      const seen = new Map(), used = [];
      for (let i = 0; i < b.length; i += size) { const key = b.subarray(i, i + size).join(); if (!seen.has(key)) seen.set(key, [seen.size, i]); used.push(seen.get(key)[0]); }
      uint(seen.size); for (const [, i] of seen.values()) raw(b.subarray(i, i + size)); used.forEach(uint);
    };
    return { out, uint, raw, deltas, floats, palette };
  };
  // Bound every count before allocating, including shared prefixes. Room
  // submissions use the same codec with smaller mesh budgets.
  const PACK_BYTES = 2 * LIMITS.bytes;
  const invalidPack = () => { throw new Error("character: invalid pack"); };
  const reader = (b) => {
    let at = 0;
    const uint = (max) => {
      let n = 0;
      for (let shift = 0; shift <= 21 && at < b.length; shift += 7) {
        const c = b[at++];
        n += (c & 127) << shift;
        if (n > max) invalidPack();
        if (c < 128) {
          if (shift && !c) invalidPack();
          return n;
        }
      }
      invalidPack();
    };
    const raw = (n) => { if (n > b.length - at) invalidPack(); return b.subarray(at, at += n); };
    const deltas = (list, vertices) => {
      for (let i = 0, last = 0; i < list.length; i++) {
        const z = uint(vertices * 2);
        last += z % 2 ? -(z + 1) / 2 : z / 2;
        if (last < 0 || last >= vertices) invalidPack();
        list[i] = last;
      }
    };
    const floats = (v) => {
      for (let k = 0; k < 3; k++) {
        const count = uint(v.length / 3), bytes = raw(count * 4);
        const list = new Float32Array(count), o = bytesOf(list);
        for (let j = 0, p = 0; j < 4; j++) for (let i = j; i < o.length; i += 4) o[i] = bytes[p++];
        let n = 0;
        for (let i = k; i < v.length; i += 3) {
          const d = uint(n);
          if (!d && n === count) invalidPack();
          v[i] = list[d ? n - d : n++];
        }
        if (n !== count) invalidPack();
      }
    };
    const palette = (o, size) => {
      const count = uint(o.length / size), list = raw(count * size);
      for (let i = 0; i < o.length; i += size) {
        const k = uint(count - 1) * size;
        o.set(list.subarray(k, k + size), i);
      }
    };
    return { uint, raw, deltas, floats, palette, done: () => at === b.length };
  };
  const pack = (data) => {
    const w = writer(), meshes = data.geometries.map((x) => Object.fromEntries(Object.entries(ARRAYS).filter(([k]) => x[k] !== undefined).map(([k, Type]) => [k, fromBase64(x[k], Type)])));
    const head = new TextEncoder().encode(JSON.stringify({ ...data, geometries: data.geometries.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, ARRAYS[k] ? 0 : v]))) }));
    w.uint(head.length); w.raw(head);
    meshes.forEach((m, g) => {
      // The earlier mesh this one starts the same as (a closed head after its open one), and for how many corners and faces.
      let from = 0, verts = 0, faces = 0, index = 0;
      for (let e = 0; e < g; e++) {
        const o = meshes[e];
        let v = 0, f = 0, i = 0;
        while (v < m.verts.length && v < o.verts.length && Object.is(m.verts[v], o.verts[v])) v++;
        v -= v % 3;
        for (; f < m.sizes.length && f < o.sizes.length && m.sizes[f] === o.sizes[f]; i += m.sizes[f++]) {
          let same = [0, 1, 2].every((k) => m.colors[f * 3 + k] === o.colors[f * 3 + k]);
          for (let k = i; same && k < i + m.sizes[f]; k++) same = m.index[k] === o.index[k];
          if (!same) break;
        }
        if (v + f > verts + faces) { from = e + 1; verts = v; faces = f; index = i; }
      }
      w.uint(from);
      if (from) { w.uint(verts); w.uint(faces); w.uint(index); }
      w.uint(m.verts.length); w.uint(m.sizes.length); w.uint(m.index.length);
      w.floats(m.verts.subarray(verts)); w.raw(m.sizes.subarray(faces)); w.deltas(m.index.subarray(index)); w.palette(m.colors.subarray(faces * 3), 3);
      if (m.emissive) w.palette(bytesOf(m.emissive), 8);
      if (m.normals) w.floats(m.normals);
    });
    const packed = Uint8Array.from(w.out);
    return JSON.stringify(unpack(packed)) === JSON.stringify(data) ? packed : null;
  };
  const unpack = (packed, limits = LIMITS) => {
    if (packed.length > PACK_BYTES) invalidPack();
    const r = reader(packed), header = r.raw(r.uint(limits.bytes)), meshes = [];
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(header));
    if (!Array.isArray(data?.geometries) || data.geometries.length > limits.geometries) invalidPack();
    let points = 0, surfaces = 0, bytes = header.length;
    // A zero placeholder becomes a quoted base64 string.
    const encoded = size => 1 + 4 * Math.ceil(size / 3);
    for (const x of data.geometries) {
      if (!plain(x) || x.verts !== 0 || x.sizes !== 0 || x.index !== 0 || x.colors !== 0
        || x.emissive !== undefined && x.emissive !== 0 || x.normals !== undefined && x.normals !== 0) invalidPack();
      const from = r.uint(meshes.length), o = meshes[from - 1];
      const verts = from && r.uint(o.verts.length), faces = from && r.uint(o.sizes.length), index = from && r.uint(o.index.length);
      const v = r.uint((limits.verts - points) * 3), f = r.uint(limits.faces - surfaces), i = r.uint(f * LIMITS.faceVerts);
      if (v % 3 || verts % 3 || verts > v || faces > f || index > i || i < 3 * f) invalidPack();
      points += v / 3; surfaces += f;
      bytes += encoded(v * 4) + encoded(f) + encoded(i * 4) + encoded(f * 3);
      if (x.emissive !== undefined) bytes += encoded(f * 8);
      if (x.normals !== undefined) bytes += encoded(v * 4);
      if (bytes > limits.bytes) invalidPack();
      const m = { verts: new Float32Array(v), sizes: new Uint8Array(f), index: new Uint32Array(i), colors: new Uint8Array(f * 3) };
      if (from) {
        m.verts.set(o.verts.subarray(0, verts)); m.sizes.set(o.sizes.subarray(0, faces));
        m.index.set(o.index.subarray(0, index)); m.colors.set(o.colors.subarray(0, faces * 3));
      }
      r.floats(m.verts.subarray(verts)); m.sizes.set(r.raw(f - faces), faces);
      let corners = 0;
      for (let j = 0; j < f; j++) {
        if (j === faces && corners !== index || m.sizes[j] < 3 || m.sizes[j] > LIMITS.faceVerts) invalidPack();
        corners += m.sizes[j];
      }
      if (corners !== i || faces === f && index !== i) invalidPack();
      r.deltas(m.index.subarray(index), v / 3); r.palette(m.colors.subarray(faces * 3), 3);
      if (x.emissive !== undefined) { m.emissive = new Float64Array(f); r.palette(bytesOf(m.emissive), 8); }
      if (x.normals !== undefined) { m.normals = new Float32Array(v); r.floats(m.normals); }
      for (const k of Object.keys(ARRAYS)) if (x[k] !== undefined) x[k] = toBase64(m[k]);
      meshes.push(m);
    }
    if (!r.done()) invalidPack();
    return data;
  };
  // Count actual bytes even for chunked replies. Keep one growing buffer, cancel on overflow.
  const bounded = async (stream, limit) => {
    const reader = stream.getReader();
    let bytes = new Uint8Array(Math.min(limit, 16384)), used = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return bytes.subarray(0, used);
        if (used + value.length > limit) {
          await reader.cancel();
          throw new Error("character: oversized response");
        }
        if (used + value.length > bytes.length) {
          const larger = new Uint8Array(Math.min(limit, Math.max(used + value.length, bytes.length * 2)));
          larger.set(bytes); bytes = larger;
        }
        bytes.set(value, used); used += value.length;
      }
    } finally { reader.releaseLock(); }
  };
  const readText = async (reply, limit) => new TextDecoder("utf-8", { fatal: true }).decode(await bounded(reply.body, limit));
  const sha256 = async (json) => {
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(json)));
    let result = "";
    for (const byte of bytes) result += byte.toString(16).padStart(2, "0");
    return result;
  };
  // The Worker hashes the canonical JSON, never its gzip or wire representation.
  // A former handle belongs here only with its confirmed old or current login.
  const verified = async (data, expected, digest) => {
    const cost = {};
    if (validate(data, LIMITS, cost) || !allowedRevision(data, digest)) return null;
    const c = data.character, login = (expected.github || expected.handle).toLowerCase(), owner = (c.github || c.handle).toLowerCase();
    if (c.handle === expected.handle) {
      if (owner !== login) return null;
    } else {
      const former = BL.contributorIdentities.formerOf(login);
      if (!former || c.handle !== former || owner !== login && owner !== former.toLowerCase()) return null;
    }
    const json = JSON.stringify(data);
    if (await sha256(json) !== digest) return null;
    cost.bytes = new TextEncoder().encode(json).byteLength;
    BL.characterLoads?.measure(data, cost);
    return data;
  };
  // Keep the timeout per transfer. Timing out the pack must not cancel
  // the job's JSON fallback or the live reader's later retries.
  const readSignal = signal => {
    const timeout = AbortSignal.timeout(15000);
    if (!signal) return timeout;
    if (signal.aborted) return signal;
    if (AbortSignal.any) return AbortSignal.any([signal, timeout]);
    const transfer = new AbortController();
    const abort = () => transfer.abort();
    const options = { once: true, signal: transfer.signal };
    signal.addEventListener("abort", abort, options);
    timeout.addEventListener("abort", abort, options);
    return transfer.signal;
  };
  // A missing or unreadable pack can fall back to JSON. Verify either form before publication.
  const read = async (packedUrl, url, expected, digest, job) => {
    const get = (from, accept) => fetch(from, { credentials: "same-origin", headers: { accept }, signal: readSignal(job?.signal) });
    const ready = async () => {
      await BL.characterLoads.turn(job);
      if (job.signal.aborted) throw job.signal.reason;
    };
    let reply = typeof DecompressionStream === "function" ? await get(packedUrl, "application/octet-stream, application/json") : null;
    if (reply && reply.ok && !/json/.test(reply.headers.get("content-type"))) {
      try {
        const gzip = await bounded(reply.body, PACK_BYTES + 65536);
        const stream = new Blob([gzip]).stream().pipeThrough(new DecompressionStream("gzip"), job ? { signal: job.signal } : undefined);
        const bytes = await bounded(stream, PACK_BYTES);
        if (job) await ready();
        const data = unpack(bytes);
        return await verified(data, expected, digest);
      } catch { if (job?.signal.aborted) return null; reply = null; }
    }
    if (!reply || reply.status === 404) reply = await get(url, "application/json");
    if (!reply.ok) throw new Error(`${url}: ${reply.status}`);
    const text = await readText(reply, LIMITS.bytes);
    if (job) await ready();
    try { return await verified(JSON.parse(text), expected, digest); } catch { return null; }
  };

  // ---- validation: one linear pass, nothing run ----
  const finite = (n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= LIMITS.number;
  const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
  const text = (v, max = LIMITS.text) => typeof v === "string" && v.trim().length > 0 && v.length <= max && !CONTROL.test(v);
  const numbers = (v, n) => Array.isArray(v) && v.length === n && v.every(finite);
  // A small object of numbers and flags, nested a little (a ride's rest, a fist's measures).
  const measures = (v, depth = 0) => plain(v) && depth < LIMITS.depth && Object.keys(v).length <= LIMITS.object
    && Object.entries(v).every(([k, x]) => KEY.test(k) && (finite(x) || typeof x === "boolean" || (Array.isArray(x) && x.length <= 64 && x.every(finite)) || measures(x, depth + 1)));
  // Whether every number in a file's own measures, nested or not, is one the page may place a part by.
  const near = (v) => typeof v === "number" ? Math.abs(v) <= LIMITS.measure : !v || typeof v !== "object" || Object.values(v).every(near);
  const only = (v, allowed) => Object.keys(v).every((k) => allowed.includes(k));

  // A rigid shell carries the shoulders and the head as one. These measurements
  // affect the poses, never the signature's timing, target height or hit shapes.
  const range = (x, lo, hi) => finite(x) && x >= lo && x <= hi;
  const offset = (v, n, limit) => numbers(v, n) && v.every(x => Math.abs(x) <= limit);
  const boundedFields = (v, names, limit) => has(v, names) && only(v, names) && Object.values(v).every(x => Math.abs(x) <= limit);
  const curls = (v, outer, middle, index, thumb) => plain(v) && only(v, ["outer", "middle", "index", "thumb"])
    && offset(v.outer, outer, 1.6) && offset(v.middle, middle, 1.6) && offset(v.index, index, 1.6) && offset(v.thumb, thumb, 1.6);
  // Opposite points define each joint. Four disjoint runs end at the palm-side ring of the thumb.
  const gloveFit = g => {
    if (!plain(g) || !only(g, ["sides", "rings", "hinge", "starts", "rootWeight", "hingeWeight"])
      || !Number.isInteger(g.sides) || g.sides % 2 || !range(g.sides, 6, 24)
      || !Number.isInteger(g.rings) || !range(g.rings, 4, 12) || !Number.isInteger(g.hinge) || !range(g.hinge, 1, g.rings - 2)
      || !range(g.rootWeight, 0, 1) || !range(g.hingeWeight, 0, 1) || !numbers(g.starts, 4)) return false;
    const span = g.sides * g.rings;
    return g.starts.every((x, i) => Number.isInteger(x) && x >= (i ? g.starts[i - 1] + span : 0) && x + span <= 2048);
  };
  const shellFit = (s) => {
    if (!plain(s) || !only(s, ["version", "eye", "extend", "seatHip", "seatHand", "pack", "palmTurn", "perch", "legs", "glove", "cup", "riffle", "signal", "portrait", "stance", "controls", "table", "handling", "rifle", "axe", "sleep"])
      || s.version !== 1 || !range(s.eye, 1, 6) || typeof s.extend !== "boolean"
      || !range(s.seatHip, 0, 0.15) || !range(s.seatHand, -0.05, 0.05) || !range(s.pack, -0.1, 0.1) || !range(s.palmTurn, -1.6, 1.6)) return false;
    const { portrait: p, rifle: r, axe: a, sleep, stance, controls: c, table: t, handling: h } = s;
    const l = s.legs;
    if ((s.perch !== -1 && s.perch !== 1) || !gloveFit(s.glove) || !curls(s.cup, 3, 4, 3, 5)
      || !curls(s.riffle, 6, 7, 7, 7) || !curls(s.signal, 6, 4, 5, 4)
      || !boundedFields(l, ["thigh", "seated", "knee", "calfStart", "calfEnd", "sweep", "roll", "stride", "lift"], 1)
      || !range(l.thigh, 0.1, 0.9) || !range(l.seated, 0, 0.4) || !range(l.knee, 0.1, 1)
      || !range(l.calfStart, 0, 0.9) || l.calfEnd - l.calfStart < 0.05 || !range(l.sweep, -0.5, 0.5)
      || !range(l.roll, 0, 0.6) || !range(l.stride, 0, 0.4) || !range(l.lift, 0, 0.3)) return false;
    if (!boundedFields(stance, ["shoulder", "lean", "spread", "elbow", "fold", "walk", "run", "closed", "roll"], Math.PI)
      || !boundedFields(c, ["seatForward", "seatLift", "wheelShift", "wheelPole", "wheelTilt", "barSpan", "barPole", "crank", "rowWidth", "rowReach", "rowTravel", "camera"], 2)
      || !range(c.seatForward, 0, 0.8) || !range(c.seatLift, 0, 0.4) || !range(c.barSpan, 0.1, 0.5)
      || !range(c.rowWidth, 0.5, 2) || !range(c.rowReach, 0.2, 0.8) || !range(c.rowTravel, 0, 0.15)
      || !range(c.crank, 0.1, 0.8) || !range(c.camera, 0, 1) || Math.abs(c.wheelShift) > 0.1) return false;
    if (!plain(t) || !only(t, ["fingers", "lean", "forward", "span", "near", "far", "wrist", "clearance", "rise", "shuffle", "tap", "tapDrop", "tapTurn", "sweep", "sweepTurn"])
      || !offset(t.tapTurn, 2, 1.6) || !offset(t.sweepTurn, 2, 1.6)
      || !offset(t.fingers, 12, 1.6) || !offset(t.tap, 3, 0.9) || !offset(t.sweep, 2, 0.8)
      || ![t.lean, t.span, t.clearance, t.rise, t.shuffle, t.tapDrop].every(x => range(x, 0, 0.8))
      || ![t.forward, t.near, t.far, t.wrist].every(x => range(x, -0.3, 0.3))) return false;
    if (!plain(h) || !only(h, ["magazine", "arm", "spare", "tuck", "pole", "arc", "handArc", "snack", "scale", "reach", "drop", "turns"])
      || !offset(h.magazine, 3, 1.6) || Math.abs(h.magazine[2]) > 0.2 || ![h.arm, h.pole].every(x => range(x, -1.6, 1.6))
      || ![h.spare, h.tuck, h.handArc, h.turns].every(v => offset(v, 3, 0.8)) || !offset(h.arc, 2, 0.8)
      || !offset(h.snack, 2, 0.2) || !range(h.scale, 0.1, 1) || !range(h.reach, 0, 0.4) || !range(h.drop, -0.2, 0.2)) return false;
    return plain(p) && only(p, ["width", "spread", "drop", "center", "light"])
      && [p.width, p.spread, p.drop].every(x => range(x, 0.5, 1.5)) && range(p.center, 0.25, 0.75) && range(p.light, 0.5, 2)
      && plain(r) && only(r, ["stock", "guard", "carry", "sling", "pitch", "yaw", "bash", "floor", "aimSide", "aimDrop", "reach", "sight", "grip", "tuck", "swapCarry", "swapAim", "reload", "support", "swap", "belt", "spare", "reloadTurn", "swapTurn", "reloadPole"])
      && offset(r.reloadTurn, 3, Math.PI) && offset(r.swapTurn, 3, Math.PI) && range(r.reloadPole, -1, 1)
      && range(r.pitch, -1, 1) && range(r.yaw, -Math.PI, Math.PI) && offset(r.bash, 2, 0.4) && range(r.floor, 0, 0.3)
      // The remaining forward reach is sqrt(1 - side² - drop²), including at full thrust.
      && offset(r.aimSide, 3, 0.35) && offset(r.aimDrop, 2, 0.6)
      && [r.reach, r.sight].every(v => numbers(v, 2) && v.every(x => range(x, 0.7, 1)))
      && range(r.stock, -0.6, 0) && range(r.guard, 0, 0.6) && offset(r.sling, 2, 0.15)
      && [r.carry, r.grip, r.tuck, r.swapCarry, r.swapAim, r.reload, r.support, r.swap, r.belt, r.spare].every(v => offset(v, 3, 0.75))
      && plain(a) && only(a, ["sling", "hang", "pitch", "grip", "lift", "seated", "shoulder", "lean", "chop", "tilt"]) && offset(a.sling, 2, 0.15)
      && range(a.shoulder, 0, 0.6) && range(a.lean, 0, 1.6) && range(a.chop, 0, 1.6) && range(a.tilt, 0, 0.6)
      && range(a.hang, 0, 1.6) && range(a.pitch, 0, 1.55) && range(a.grip, 0.1, 0.5) && range(a.lift, 0, 0.05)
      && range(a.seated, 0, 0.3) && boundedFields(sleep, ["back", "lower", "upper", "spread", "fold", "elbow", "bend", "sidePitch", "backPitch", "offset"], 1.5)
      && range(sleep.offset, -0.25, 0.25);
  };

  // What a bake was made from, where the island can make it again (`reproducible`): `source`, the SHA-256 of the
  // character's file in the island's cast (scripts/character-bake.mjs `sourceOf`), and `worn`, the wardrobe it wore
  // (equipment-wardrobe.js's choices, by slot; {} its own look). Only checked for shape here: the page checks each choice
  // against the wardrobe before wearing it, and a claim that is not true only builds its owner's own Ooga from its code.
  const SOURCE = /^[a-f0-9]{64}$/, ITEM = /^[a-z0-9][a-z0-9-]{0,79}$/, HEX = /^#[0-9a-f]{6}$/;
  const choice = (c) => plain(c) && only(c, ["item", "version", "color", "size", "height"])
    && (c.item === "none" || c.item === "custom" || ITEM.test(c.item || "")) && (c.version === undefined || c.version === null || SOURCE.test(c.version))
    && (c.color === undefined || HEX.test(c.color)) && [c.size, c.height].every((n) => n === undefined || Number.isInteger(n) && n >= 0 && n <= 1000);
  const made = (m) => plain(m) && only(m, ["source", "worn"]) && SOURCE.test(m.source || "") && plain(m.worn)
    && Object.keys(m.worn).length <= LIMITS.object && Object.entries(m.worn).every(([k, c]) => KEY.test(k) && choice(c));
  // (A file renamed with its Ooga and not changed since is the same code: contributor-identities.js `SOURCES`.)
  const reproducible = (traits) => !!(traits && traits.baked && traits.baked.made && traits.source
    && (traits.baked.made.source === traits.source || BL.contributorIdentities.sameSource(traits.source, traits.baked.made.source)));

  // The rig every page poses and draws each frame without asking again what it holds, as the builder makes it
  // (models.js `buildCaveman`): each part's parent by name (null the root), and whether it has a mesh of its own.
  const RIG = Object.freeze({ head: [null, true], torso: [null, true], legR: [null, true], legL: [null, true], armR: [null, true], armL: [null, true],
    forearmR: ["armR", true], forearmL: ["armL", true], fingersR: ["forearmR", true], fingersL: ["forearmL", true], club: ["armR", true], snack: ["armL", true],
    gun: [null, false], gunBody: ["gun", true], face: ["head", false] });
  // Parts only some have: one node, with its parent where the page counts on it, or a list of nodes.
  const EXTRA = Object.freeze({ dog: [null, true], jetpack: [null, false], jetFlame: ["jetpack", true], board: [null, true], shield: ["forearmL", true], chuk: ["club", true] });
  const SINGLE = Object.freeze(["sigil", "shinR", "shinL", "footR", "footL", "toesR", "toesL", "fringeR", "fringeL", "fringeBack", "loin"]);
  const LISTS = Object.freeze(["gunBananas", "nativeHat", "nativeHeadgear", "chukTrail", "boardWheels", "hangers", "torch", "sigilVeil", "gills", "kneeR", "kneeL"]);
  // The parts whose rotation the page writes as a quaternion in place, where any other node is given one when it needs it.
  const TURNED = Object.freeze(["gun", "fingersR", "fingersL"]);
  // The smallest a part may be drawn: the page divides by a part's scale (a pet's stride, what an arm holds). The cast's
  // are 0.08 at the least.
  const PART_SCALE = 0.02;
  const has = (v, keys) => plain(v) && keys.every((k) => finite(v[k]));
  // Whether `P` names a rig the page can pose, or the first part that is wrong.
  const rigProblem = (P, N, look) => {
    // Each part is a node of its own and never the root: the page moves some to another parent as they are used.
    const used = new Set([0]);
    for (const [k, v] of Object.entries(P)) {
      for (const id of Array.isArray(v) ? v : [v]) {
        if (used.has(id) || !N[id].scale.every((s) => s >= PART_SCALE && s <= 1 / PART_SCALE)) return k;
        used.add(id);
      }
      const at = RIG[k] || EXTRA[k];
      if (LISTS.includes(k) ? !Array.isArray(v) : Array.isArray(v) || !at && !SINGLE.includes(k)) return k;
      if (at && (N[v].parent !== (at[0] === null ? 0 : P[at[0]]) || at[1] && N[v].geometry === undefined)) return k;
    }
    for (const k of [...Object.keys(RIG), "gunBananas"]) if (P[k] === undefined) return k;
    for (const k of TURNED) if (N[P[k]].quaternion === undefined) return k;
    // The page turns gills by their rotation, which a node with a quaternion does not draw.
    if (P.gills?.some((id) => N[id].quaternion !== undefined)) return "gills has a node with a quaternion: give it a rotation instead";
    // What one part, or a trait read beside it, needs of another.
    if ((P.jetpack === undefined) !== (P.jetFlame === undefined) || look.footRockets && P.jetpack === undefined) return "jetFlame";
    if (look.nunchaku && P.chuk === undefined || (P.chuk === undefined) !== (P.chukTrail === undefined) || P.chukTrail && !(P.chukTrail.length && P.chukTrail.every((id) => N[id].parent === P.armR))) return "chukTrail";
    if (P.hangers && !P.hangers.every((id) => N[id].hang > 0 && N.some((n) => n.parent === id))) return "hangers";
    for (const k of ["legR", "legL"]) if (N[P[k]].skins && !["stand", "seated", "ground"].every((pose) => N[P[k]].skins[pose] !== undefined)) return k;
    return null;
  };

  // What an Ooga may cost everyone who meets it when its account is not in the island's cast (open joining): about four
  // times a median Ooga, so a full island of them stays drawable. `validate`'s second argument; the cast keeps LIMITS.
  const JOIN_LIMITS = Object.freeze({ bytes: 1024 * 1024, verts: 40000, faces: 30000 });
  // Whether a checked file stays within reach and budget however the page shows it. The page changes the meshes a node
  // draws (its poses' skins, a colourway's twins, the heads, the weapons' own) and the scales of some parts, so each
  // node is measured as the heaviest and largest it can become, never only as the file has it.
  // How far the stock jetpack and its flame reach from the pack's middle (hub-models.js `jetpack`, `jetFlame`), and the size
  // a large reptile's is drawn at least.
  const PACK_REACH = 0.6, PACK_LARGE = 1.5;
  // The most a player may enlarge their pet (equipment-wardrobe.js `PET`), and how far the stock rifle the page puts on
  // a body baked without its own (models.js, the `gear` hook) reaches from its origin, of the body's height (0.4 drawn).
  const PET_MOST = 1.5, STOCK_RIFLE = 0.7;
  const drawnProblem = (data, budget, radius, corners, detail, cost) => {
    const { geometries: G, nodes: N, parts: P, build: b } = data, kin = G.map((_, g) => g);
    const of = (g) => { while (kin[g] !== g) g = kin[g]; return g; };
    const join = (g, other) => { if (other !== undefined) kin[of(g)] = of(other); };
    // Meshes the page swaps for one another, by any number of steps, count as one: the worst of them.
    for (const [g, twin] of b.tint || []) join(g, twin);
    G.forEach((x, g) => { join(g, x.pointing); join(g, x.tinted); });
    for (let g = 0; g < G.length; g++) {
      const k = of(g);
      radius[k] = Math.max(radius[k], radius[g]); corners[k] = Math.max(corners[k], corners[g]); detail[k] = Math.max(detail[k], detail[g]);
    }
    // Bound the work after mesh swaps too. Shoes scan the mesh once per outline corner,
    // leg transitions cache 24 lengths and the moving glove redraws its own surface.
    if (data.character.look.shell) for (const side of ["L", "R"]) {
      const leg = N[P["leg" + side]].skins, shin = N[P["shin" + side]].skins, open = N[P["fingers" + side]].skins.open;
      const shoe = N[P["foot" + side]].geometry, toes = N[P["toes" + side]].geometry;
      if (corners[of(shoe)] > 1024 || corners[of(toes)] > 1024 || detail[of(open)] > 4096
        || corners[of(leg.stand)] + corners[of(leg.thigh)] + corners[of(shin.calf)] > 4096) return "character: shell mesh " + side;
    }
    const worn = new Map([[P.head, [b.headOpen, b.headClosed, b.portraitHead, ...Object.values(data.bare || {})]],
      [P.club, Object.values(b.skins.club)], [P.gunBody, Object.values(b.skins.gun)]]);
    // The scale the page may give each part whatever the file's: its own size, the body's height for a jetpack, and for
    // the weapon the arm's scale taken back out. A weapon and its trail go to either hand, or the back.
    const least = new Map(Object.values(P).flat().map((id) => [id, 1])), held = new Set([P.club, ...P.chukTrail || []]);
    if (P.jetpack !== undefined) least.set(P.jetpack, 2);
    least.set(P.club, Math.max(1, 1 / b.armScale));
    // How far each node may be from the Ooga's root, and how large it is drawn there, its parents' scales in it: the most
    // either can be however the parts are turned. (The cast's reach 3.2 at the most.)
    const away = new Float64Array(N.length), size = new Float64Array(N.length), late = [];
    let verts = 0, faces = 0;
    const place = (n) => {
      const x = N[n], from = held.has(n) ? [0, P.armR, P.armL] : n ? [x.parent] : [];
      const scale = Math.max(1 * !n, ...from.map((id) => size[id]));
      // A head is counted at the size its second form takes it to (character-power.js `look.power`).
      size[n] = scale * Math.max(least.get(n) || 0, ...x.scale.map(Math.abs)) * (n === P.dog ? PET_MOST : n === P.head ? Math.max(1, data.character.look.power || 1) : 1);
      away[n] = n ? Math.max(...from.map((id) => away[id])) + scale * Math.hypot(...x.position) : 0;
      let far = 0, most = 0, heavy = 0;
      for (const g of [x.geometry, ...Object.values(x.skins || {}), ...worn.get(n) || []]) if (g !== undefined) {
        const k = of(g);
        far = Math.max(far, radius[k]); most = Math.max(most, corners[k]); heavy = Math.max(heavy, detail[k]);
      }
      if (n === P.gunBody && !data.hooks.includes("gear")) far = Math.max(far, STOCK_RIFLE * b.height);
      verts += most; faces += heavy;
      // A pet wears the page's own jetpack in its frame, where `packAt` puts it or on its back, as large as `packAt.scale`
      // (a large reptile's at least PACK_LARGE), its middle moved back by up to as much again (crew.js `fitPetPack`).
      if (n === P.dog) {
        const at = x.packAt, pack = Math.max(at ? at.scale : 0.25, x.reptile ? PACK_LARGE : 0);
        if (away[n] + size[n] * ((at ? Math.hypot(at.y, at.z) : far) + 2 * pack * PACK_REACH) > LIMITS.extent) return false;
      }
      return away[n] + size[n] * far <= LIMITS.extent;
    };
    // Both arms before what either may hold, wherever the file lists them.
    const waits = (n) => held.has(n) || n > 0 && late.includes(N[n].parent);
    for (let n = 0; n < N.length; n++) if (waits(n)) late.push(n); else if (!place(n)) return "character: node " + n + " reaches too far";
    for (const n of late) if (!place(n)) return "character: node " + n + " reaches too far";
    if (cost) {
      cost.verts = Math.max(cost.verts, verts);
      cost.faces = Math.max(cost.faces, faces);
    }
    return verts > budget.verts || faces > budget.faces ? "character: too detailed" : null;
  };
  // Actual metres in an unarmed, upright pose. Never price a stride, gesture, companion or weapon as
  // body bulk. The same vertex walk runs at intake and on a newly dressed template, never on a frame.
  const PHYSICAL = Object.freeze({
    body: Object.freeze([2.05, 1.25, 1]), minimum: Object.freeze([0.90, 0.35, 0.25]),
    standing: Object.freeze([2.40, 1.50, 1.75, 1.35, 1.75]),
    carried: Object.freeze([2.45, 1.50, 2.20, 1.35, 2.05]),
    swing: Object.freeze([2.45, 2.20, 2.20, 1.65]),
    temporary: Object.freeze([3, 2, 2]), seconds: 5, cooldown: 30
  });
  const DIMENSIONS = ["height", "width", "depth", "radius", "footprint"];
  const envelope = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, 0];
  const extend = (bounds, extra) => {
    for (let i = 0; i < 3; i++) bounds[i] = Math.min(bounds[i], extra[i]);
    for (let i = 3; i < 7; i++) bounds[i] = Math.max(bounds[i], extra[i]);
  };
  const dimensions = a => {
    const w = a[3] - a[0], d = a[5] - a[2];
    return [a[4] - a[1], w, d, Math.sqrt(a[6]), w * d];
  };
  const include = (a, v, m) => {
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i], y = v[i + 1], z = v[i + 2];
      const u = m[0]*x + m[4]*y + m[8]*z + m[12], h = m[1]*x + m[5]*y + m[9]*z + m[13], w = m[2]*x + m[6]*y + m[10]*z + m[14];
      a[0] = Math.min(a[0], u); a[1] = Math.min(a[1], h); a[2] = Math.min(a[2], w);
      a[3] = Math.max(a[3], u); a[4] = Math.max(a[4], h); a[5] = Math.max(a[5], w);
      a[6] = Math.max(a[6], u*u + w*w);
    }
  };
  const outside = (label, values, caps, minima, base = values) => {
    for (let i = 0; i < caps.length; i++) {
      const min = minima?.[i] ?? 0, v = base[i] < min - 1e-5 ? base[i] : values[i];
      if (!(v >= min - 1e-5 && v <= caps[i] + 1e-5))
        return "character: " + label + " " + DIMENSIONS[i] + " " + v.toFixed(3) + " outside " + min + "–" + caps[i] + (i === 4 ? " m²" : " m");
    }
    return null;
  };
  const vector = a => ({ x: a[0], y: a[1], z: a[2] });
  const standing = (data, vertices, power = 1, tint = false, closed = false) => {
    const { nodes, parts: p, build: b } = data, M = BL.math.mat4;
    const body = envelope(), full = envelope(), sigil = envelope(), weapon = envelope(), carried = envelope();
    const bodySkins = envelope(), fullSkins = envelope();
    const transforms = [], carry = [], group = [], twins = tint ? new Map(b.tint) : null;
    const gear = new Set([p.club, p.gun, p.snack, p.shield, p.jetpack, p.chuk, ...p.chukTrail || []]);
    const head = closed ? "headClosed" : "headOpen";
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i], parent = n.parent, m = M.create(), scale = vector(n.scale);
      let kind = i ? group[parent] : "full";
      if (kind === "skip" || i === p.dog) { group[i] = "skip"; continue; }
      if (i === p.torso || i === p.legL || i === p.legR) kind = "body";
      if (gear.has(i)) kind = "weapon";
      // The rig undoes arm scale in the hand and restores unit scale on the back.
      if (b.modelled && (i === p.club || p.chukTrail?.includes(i))) {
        const least = Math.max(1, 1 / b.armScale);
        scale.x = Math.max(least, Math.abs(scale.x));
        scale.y = Math.max(least, Math.abs(scale.y));
        scale.z = Math.max(least, Math.abs(scale.z));
      }
      if (i === p.sigil) { kind = "sigil"; scale.x = scale.z = 1; }
      if (i === p.head) { scale.x *= power; scale.y *= power; scale.z *= power; }
      if (n.visible === false && (kind === "full" || kind === "body") && i !== p.board) { group[i] = "skip"; continue; }
      group[i] = kind;
      const pos = vector(n.position), rot = vector(n.rotation);
      if (!i) { pos.x = pos.z = 0; rot.x = rot.y = rot.z = 0; }
      if (i === p.armR || i === p.armL) { rot.x = rot.y = 0; rot.z = i === p.armR ? -0.12 : 0.12; }
      if (b.modelled && (i === p.forearmR || i === p.forearmL)) rot.x = -b.elbow.rest;
      if (n.quaternion) {
        const length = Math.hypot(...n.quaternion);
        M.fromTQS(m, pos, Float32Array.from(n.quaternion, x => x / length), scale);
      } else M.fromTRS(m, pos, rot, scale);
      // The gun is baked at the origin and the axe in the hand. Price their resting silhouette
      // with the rifle slung behind the back and the axe planted upright beside the right foot.
      // Keep the unplanted geometry for the separate motion check.
      if (kind === "weapon" && power === 1) {
        if (i === p.gun) {
          const q = BL.math.quat, turn = q.create(), grip = q.create(), h = b.height;
          q.fromEuler(turn, 0, 0, -0.45);
          q.fromEuler(grip, -Math.PI / 2, Math.PI, -Math.PI / 2);
          q.multiply(turn, turn, grip);
          const size = nodes[p.gunBody].visible === false ? 1 : 0.8;
          const at = { x: 0.06 * h, y: 0.24 * h, z: b.modelled ? -b.back - 0.047 * h * size : -0.245 * h };
          const sling = carry[i] = M.create();
          M.fromTQS(sling, at, turn, { x: size, y: size, z: size });
          M.multiply(sling, transforms[0], sling);
        } else if (i === p.club && data.character.look.stoneAxe) {
          const arm = nodes[p.armR], plant = carry[i] = M.create();
          const e = b.elbow, forward = b.modelled ? b.armScale * (e.z * Math.cos(0.3) - e.y * Math.sin(0.3) + e.length) : 0.4 * b.height;
          const at = { x: arm.position[0], y: 3 / 16 * b.height - b.hip, z: arm.position[2] + forward };
          M.fromTRS(plant, at, { x: 0, y: Math.PI / 2, z: 0 }, { x: 1, y: 1, z: 1 });
          M.multiply(plant, transforms[0], plant);
        } else if (carry[parent]) {
          M.multiply(carry[i] = M.create(), carry[parent], m);
        } else if (i === p.club && b.modelled) {
          const c = b.clubCarry, e = b.elbow, lean = c.y ? c.z : c.x;
          const flex = Math.max(e.rest, Math.min(Math.PI / 2 - lean, 1.5)), angle = Math.min(lean, Math.PI / 2 - flex);
          const at = { x: 0, y: e.y - e.length * Math.cos(flex), z: e.z + e.length * Math.sin(flex) };
          const hand = carry[i] = M.create(), arm = nodes[p.armR], raised = M.create();
          M.fromTRS(raised, vector(arm.position), { x: e.walk === undefined ? -0.2 : 0.31, y: 0, z: -0.1 }, vector(arm.scale));
          M.fromTRS(hand, at, { x: c.y ? 0 : angle, y: c.y || 0, z: c.y ? angle : c.z }, scale);
          M.multiply(hand, raised, hand);
          M.multiply(hand, transforms[0], hand);
        } else if (group[parent] !== "weapon" && i !== p.snack && !p.chukTrail?.includes(i)) {
          M.multiply(carry[i] = M.create(), transforms[parent], m);
        }
      }
      if (i) M.multiply(m, transforms[parent], m);
      transforms[i] = m;
      // A skin never replaces the drawn mesh for measurement. Count alternatives towards
      // the maximum only, so an unused skin cannot make a tiny body meet the minimum.
      const base = i === p.head ? b[head] : n.geometry;
      const skins = i === p.club ? b.skins.club : i === p.gunBody ? b.skins.gun : null;
      const variants = [base];
      if (n.skins && i !== p.head) variants.push(...Object.values(n.skins));
      if (skins) variants.push(...Object.values(skins));
      if (i === p.head && data.geometries) variants.push(n.geometry);
      // Seated legs point forward (body-frame-v2.js). Their toes count towards the
      // whole silhouette, without adding a seated stride to the upright body's height.
      let seated;
      if ((i === p.legR || i === p.legL) && n.skins) {
        seated = M.create();
        rot.x = -Math.PI / 2;
        M.fromTRS(seated, pos, rot, scale);
        M.multiply(seated, transforms[parent], seated);
      }
      const count = variants.length;
      for (let j = 0; j < variants.length; j++) {
        const id = variants[j];
        if (id === undefined || variants.indexOf(id) !== j) continue;
        const g = twins?.get(id) ?? id, v = vertices[g];
        const pointing = data.geometries?.[g].pointing;
        if (j < count && pointing !== undefined) variants.push(pointing);
        if (seated && (id === n.skins.ground || id === n.skins.seated)) {
          include(fullSkins, v, seated);
          if (j && id !== n.skins.stand && id !== n.skins.thigh) continue;
        }
        if (kind === "sigil") { include(sigil, v, m); continue; }
        if (kind === "weapon") {
          include(weapon, v, m);
          if (carry[i]) include(carried, v, carry[i]);
          continue;
        }
        include(j ? fullSkins : full, v, m);
        if (kind === "body" || i === p.head) {
          const bare = i === p.head && data.bare ? data.bare[head] : id;
          include(j ? bodySkins : body, vertices[twins?.get(bare) ?? bare], m);
        }
      }
    }
    const baseBody = dimensions(body), baseFull = dimensions(full);
    extend(body, bodySkins);
    extend(full, fullSkins);
    // Both gear checks include the wearer, so a narrow attachment sticking out on one side
    // still counts against the width of the complete silhouette.
    extend(carried, full);
    extend(weapon, full);
    return { baseBody, baseFull, body: dimensions(body), full: dimensions(full), sigil, weapon: dimensions(weapon), carried: dimensions(carried) };
  };
  const fits = s => outside("body", s.body, PHYSICAL.body, PHYSICAL.minimum, s.baseBody) ||
    outside("standing", s.full, PHYSICAL.standing, PHYSICAL.minimum, s.baseFull);
  const profiles = new WeakMap();
  // The exception travels with this one published file. Ownership and the digest of the bytes
  // are checked independently by both the reader and publisher.
  const GIGABRAIN = "197ae029ca029dd8e39c1cba7691d14093d5446126e48c95b15bd56d44219458";
  const allowedRevision = (data, digest) => !profiles.get(data)?.giant || digest === GIGABRAIN;
  const physicalProblem = (data, vertices) => {
    const look = data.character.look, power = look.power || 1;
    const giant = data.character.handle === "portlandhodl" && power === 20;
    let temporary = false;
    for (let t = 0; t <= (data.build.tint?.length ? 1 : 0); t++) for (let closed = 0; closed <= 1; closed++) {
      const s = standing(data, vertices, 1, t, closed);
      const issue = fits(s) || outside("carried gear", s.carried, PHYSICAL.carried) || outside("weapon motion", s.weapon, PHYSICAL.swing);
      if (issue) return issue;
      if (look.shell?.extend && !look.power) {
        const lift = Math.max(0, 1.71 - data.build.hip - data.nodes[data.parts.head].position[1] - look.shell.eye * data.build.height / 16);
        // A shell can have leaves and other headwear in the same mesh. Count the entire lifted silhouette.
        if (s.full[0] + lift > PHYSICAL.standing[0] + 1e-5) return "character: extended legs exceed 2.40 m";
      }
      if (s.sigil[6] > 1.00001 || s.sigil[4] > 0.50001 || s.sigil[1] < -0.01) return "character: ground aura must fit a 1 m radius and 0.5 m height";
      if (power === 1) continue;
      const form = standing(data, vertices, power, t, closed);
      const problem = outside("power", form.full, giant ? [9.80, 12.88, 10.02, 7.63] : PHYSICAL.temporary, PHYSICAL.minimum, form.baseFull) ||
        outside("powered body", form.body, giant ? [9.80, 12.88, 10.02] : PHYSICAL.temporary, PHYSICAL.minimum, form.baseBody);
      if (problem) return problem;
      if (!giant && fits(form)) temporary = true;
    }
    profiles.set(data, { temporary, giant });
    return null;
  };
  const powerProfile = data => profiles.get(data);
  const validate = (data, budget = LIMITS, cost = null) => {
    profiles.delete(data);
    const fail = (where) => "character: " + where;
    if (!plain(data) || !only(data, ["standard", "body", "character", "hooks", "geometries", "nodes", "parts", "build", "bare", "made"])) return fail("fields");
    if (data.standard !== STANDARD) return fail("standard");
    if (data.body !== BODY) return fail("body version");
    if (data.made !== undefined && !made(data.made)) return fail("made");
    const c = data.character;
    if (!plain(c) || !only(c, ["handle", "github", "display", "joined", "lastCommit", "look", "voice"])) return fail("character fields");
    if (!HANDLE.test(c.handle || "") || (c.github !== undefined && !HANDLE.test(c.github))) return fail("handle");
    if (c.display !== undefined && !text(c.display, 39)) return fail("display");
    if (!finite(c.joined / 1e6) || !finite(c.lastCommit / 1e6)) return fail("dates");
    if (!plain(c.look) || Object.keys(c.look).length > LIMITS.look) return fail("look");
    for (const [k, v] of Object.entries(c.look)) if (!KEY.test(k) || !(finite(v) || typeof v === "boolean" || text(v, 64) || measures(v))) return fail("look." + k);
    // The look the page reads as a size, a colour or a pair of corners, whatever the build beside it says.
    if (c.look.height !== undefined && !(finite(c.look.height) && c.look.height > 0.5 && c.look.height < 2)) return fail("look.height");
    if (c.look.shell !== undefined && (c.look.frame !== 2 || !shellFit(c.look.shell))) return fail("look.shell");
    if (c.look.power !== undefined && !(finite(c.look.power) && c.look.power >= 0.25 && c.look.power <= LIMITS.scale)) return fail("look.power");
    for (const k of ["skin", "hair", "fur", "eyeColor"]) if (c.look[k] !== undefined && !(typeof c.look[k] === "string" && /^#[0-9a-f]{6}$/i.test(c.look[k]))) return fail("look." + k);
    if (c.look.portrait !== undefined && !(plain(c.look.portrait) && ["min", "max"].every((k) => numbers(c.look.portrait[k], 3)))) return fail("look.portrait");
    if (c.voice !== undefined) {
      const v = c.voice;
      if (!plain(v) || !only(v, ["poke", "idle"]) || (v.poke !== undefined && !text(v.poke)) || (v.idle !== undefined
        && (!Array.isArray(v.idle) || v.idle.length > LIMITS.idle || !v.idle.every((line) => text(line))))) return fail("voice");
    }
    if (!Array.isArray(data.hooks) || data.hooks.length > HOOKS.length || !data.hooks.every((h) => HOOKS.includes(h)) || new Set(data.hooks).size !== data.hooks.length) return fail("hooks");
    const G = data.geometries, N = data.nodes;
    if (!Array.isArray(G) || G.length > LIMITS.geometries || !Array.isArray(N) || N.length < 1 || N.length > LIMITS.nodes) return fail("counts");
    const geo = (i) => Number.isInteger(i) && i >= 0 && i < G.length, node = (i) => Number.isInteger(i) && i >= 0 && i < N.length;
    // Each mesh's furthest corner from its own origin.
    const radius = new Float64Array(G.length), corners = new Uint32Array(G.length), detail = new Uint32Array(G.length), vertices = [];
    let verts = 0, faces = 0;
    for (let g = 0; g < G.length; g++) {
      const x = G[g], where = "geometry " + g;
      if (!plain(x) || !only(x, ["verts", "coordinates", "sizes", "index", "colors", "emissive", "normals", "voxel", "pointing", "tinted", ...GEO_NUMBERS, ...GEO_FLAGS])) return fail(where + " fields");
      const v = positionsOf(x), sizes = fromBase64(x.sizes, Uint8Array), index = fromBase64(x.index, Uint32Array), colors = fromBase64(x.colors, Uint8Array);
      if (!v || v.length % 3 || !sizes || !index || !colors || colors.length !== sizes.length * 3) return fail(where + " arrays");
      for (let i = 0; i < v.length; i++) if (!(Math.abs(v[i]) <= LIMITS.reach)) return fail(where + " reaches too far");
      for (let i = 0; i < v.length; i += 3) radius[g] = Math.max(radius[g], Math.hypot(v[i], v[i + 1], v[i + 2]));
      let at = 0;
      for (let f = 0; f < sizes.length; f++) {
        if (sizes[f] < 3 || sizes[f] > LIMITS.faceVerts) return fail(where + " face size");
        at += sizes[f];
      }
      if (at !== index.length) return fail(where + " index length");
      // Spare vertices in a mesh cannot prop up a tiny body's minimum dimensions. Keep the
      // original counts for the resource budget and the full radius for the existing reach check.
      const used = new Uint8Array(v.length / 3);
      for (let i = 0; i < index.length; i++) {
        if (index[i] >= used.length) return fail(where + " index range");
        used[index[i]] = 1;
      }
      let end = 0;
      for (let i = 0; i < used.length; i++) if (used[i]) {
        if (end !== 3 * i) v.copyWithin(end, 3 * i, 3 * i + 3);
        end += 3;
      }
      vertices.push(v.subarray(0, end));
      if (x.emissive !== undefined) {
        const e = fromBase64(x.emissive, Float64Array);
        if (!e || e.length !== sizes.length || !e.every((n) => n === -1 || (n >= 0 && n <= 4))) return fail(where + " emissive");
      }
      if (x.normals !== undefined) { const n = fromBase64(x.normals, Float32Array); if (!n || n.length !== v.length || !n.every((k) => Math.abs(k) <= 2)) return fail(where + " normals"); }
      if (x.voxel !== undefined && !numbers(x.voxel, 4)) return fail(where + " voxel");
      for (const k of ["pointing", "tinted"]) if (x[k] !== undefined && (!geo(x[k]) || x[k] === g)) return fail(where + " " + k);
      for (const k of GEO_NUMBERS) if (x[k] !== undefined && !finite(x[k])) return fail(where + " " + k);
      for (const k of GEO_FLAGS) if (x[k] !== undefined && typeof x[k] !== "boolean") return fail(where + " " + k);
      verts += v.length / 3; faces += sizes.length; corners[g] = v.length / 3; detail[g] = sizes.length;
    }
    if (verts > budget.verts || faces > budget.faces) return fail("too detailed");
    for (let n = 0; n < N.length; n++) {
      const x = N[n], where = "node " + n;
      if (!plain(x) || !only(x, ["parent", "position", "rotation", "scale", "quaternion", "geometry", "legs", "tail", "spine", "skins", ...NODE_NUMBERS, ...NODE_FLAGS, ...NODE_OBJECTS])) return fail(where + " fields");
      if (n === 0 ? x.parent !== -1 : !(Number.isInteger(x.parent) && x.parent >= 0 && x.parent < n)) return fail(where + " parent");
      if (!numbers(x.position, 3) || !numbers(x.rotation, 3) || !numbers(x.scale, 3)) return fail(where + " transform");
      if (!x.position.every((p) => Math.abs(p) <= LIMITS.reach) || !x.scale.every((s) => Math.abs(s) <= LIMITS.scale)) return fail(where + " transform range");
      if (x.quaternion !== undefined && !(numbers(x.quaternion, 4) && Math.abs(Math.hypot(...x.quaternion) - 1) < 0.01)) return fail(where + " quaternion");
      if (x.geometry !== undefined && !geo(x.geometry)) return fail(where + " geometry");
      if (x.legs !== undefined && (!Array.isArray(x.legs) || x.legs.length !== 4 || !x.legs.every(node))) return fail(where + " legs");
      if (x.spine !== undefined && (!x.reptile || !Array.isArray(x.spine) || x.spine.length !== 3 ||
        !x.spine.every(node) || new Set(x.spine).size !== 3)) return fail(where + " spine");
      if (x.tail !== undefined && !node(x.tail)) return fail(where + " tail");
      if (x.skins !== undefined && (!plain(x.skins) || Object.keys(x.skins).length > 8 || !Object.entries(x.skins).every(([k, g]) => KEY.test(k) && geo(g)))) return fail(where + " skins");
      for (const k of NODE_NUMBERS) if (x[k] !== undefined && !finite(x[k])) return fail(where + " " + k);
      for (const k of NODE_FLAGS) if (x[k] !== undefined && typeof x[k] !== "boolean") return fail(where + " " + k);
      for (const k of NODE_OBJECTS) if (x[k] !== undefined && !measures(x[k])) return fail(where + " " + k);
      if (x.ride !== undefined && !(has(x.ride, ["deck", "under", "wheel"]) && x.ride.wheel > 0 && has(x.ride.rest, ["x", "y", "z", "turn"])) || x.packAt !== undefined && !has(x.packAt, ["y", "z", "scale"]) || x.packAt !== undefined && !(x.packAt.scale > 0)) return fail(where + " measures");
      // A hanging piece laid flat drops by `flatDrop` over the little it is squeezed to (crew.js HANG_LAID).
      if (![x.hang, x.ride, x.packAt].every(near) || Math.abs(x.flatDrop || 0) > LIMITS.drop) return fail(where + " measures");
    }
    const P = data.parts;
    if (!plain(P) || Object.keys(P).length > 64) return fail("parts");
    for (const [k, v] of Object.entries(P)) if (!KEY.test(k) || !(node(v) || (Array.isArray(v) && v.length <= 32 && v.every(node)))) return fail("parts." + k);
    const wrong = rigProblem(P, N, c.look);
    if (wrong) return fail("parts." + wrong);
    // The animated frame is opt-in. Never enter its pose code with partial or aliased joints.
    if (P.shinR !== undefined || P.shinL !== undefined || c.look.frame === 2) {
      const used = new Set();
      const joint = (id, parent, ...skins) => {
        if (!node(id) || used.has(id) || N[id].parent !== parent) return false;
        used.add(id);
        return skins.every(k => geo(N[id].skins?.[k]));
      };
      if (!joint(P.torso, 0, "rest", "moving") || !joint(P.fringeBack, P.torso) ||
        !joint(P.loin, P.torso, "moving", "seated", "ground")) return fail("frame torso");
      for (const side of ["L", "R"]) {
        const leg = P["leg" + side], knee = P["knee" + side], shin = P["shin" + side], foot = P["foot" + side];
        if (!joint(leg, 0, "stand", "seated", "ground", "thigh") || !joint(shin, leg, "calf") ||
          !joint(foot, shin) || !joint(P["toes" + side], foot) ||
          !Array.isArray(knee) || knee.length !== 3 || !knee.every(id => joint(id, leg, "band")) ||
          !joint(P["fringe" + side], P.torso, "moving", "seated", "ground")) return fail("frame leg " + side);
      }
    }
    if (c.look.shell) for (const side of ["L", "R"]) {
      const hand = N[P["fingers" + side]], shin = N[P["shin" + side]], foot = N[P["foot" + side]];
      const g = c.look.shell.glove, toes = N[P["toes" + side]];
      if (!geo(hand.skins?.closed) || !geo(hand.skins?.open) || !geo(hand.skins?.fist)
        || hand.skins.table !== hand.skins.open || corners[hand.skins.open] !== g.starts[3] + g.sides * g.rings
        || !geo(foot.geometry) || !geo(toes.geometry) || !corners[foot.geometry] || !corners[toes.geometry]
        || shin.position[1] >= -0.01 || foot.position[1] >= -0.01) return fail("shell joints " + side);
    }
    // The reptile selector describes a bounded rig using the same parent/leg references as any baked pet.
    for (let i = 0; i < N.length; i++) if (N[i].reptile) {
      const pet = N[i], children = (id) => N.filter((n) => n.parent === id);
      if (P.dog !== i || pet.legs?.length !== 4 || new Set(pet.legs).size !== 4 ||
        pet.scale.some((s) => s <= 0) || pet.quaternion || pet.rotation[0] || pet.rotation[2]) return fail("reptile root");
      const joint = (n) => n && !n.quaternion && n.rotation.every((r) => r === 0) && n.scale.every((s) => s === 1);
      const spine = pet.spine;
      if (spine && (!spine.every((id) => joint(N[id]) && !pet.legs.includes(id) && pet.tail !== id) ||
        N[spine[0]].parent !== i || N[spine[1]].parent !== i || N[spine[2]].parent !== spine[1])) return fail("reptile spine");
      for (const [index, id] of pet.legs.entries()) {
        const hip = N[id], knees = children(id), knee = knees[0], feet = knee && children(N.indexOf(knee)), foot = feet?.[0];
        if (hip.parent !== (spine ? spine[index < 2 ? 1 : 0] : i) || !joint(hip) || knees.length !== 1 || !joint(knee) || feet.length !== 1 || !joint(foot) ||
          !knee.position[2] || Math.min(Math.hypot(...knee.position), Math.hypot(...foot.position)) < 0.025) return fail("reptile limb");
      }
      if (pet.tail !== undefined) {
        if (N[pet.tail].parent !== (spine ? spine[0] : i) || pet.legs.includes(pet.tail)) return fail("reptile tail");
        let segment = N[pet.tail], count = 0;
        while (segment) {
          const next = children(N.indexOf(segment));
          if (!joint(segment) || ++count > 8 || next.length > 1) return fail("reptile tail");
          segment = next[0];
        }
      }
    }
    const b = data.build;
    if (!plain(b) || !only(b, ["modelled", "elbow", "back", "armScale", "fist", "hip", "headOffset", "headOpen", "headClosed", "portraitHead", "skins", "clubRest", "clubCarry", "tint", "gunHeadBounds", "height", "slim"])) return fail("build fields");
    if (c.look.shell && (!b.modelled || !finite(b.elbow?.walk) || !finite(b.elbow?.rest)
      || b.elbow.walk === b.elbow.rest || !range(b.hip, 0.05, 2))) return fail("shell build");
    if (typeof b.modelled !== "boolean" || !finite(b.hip) || !finite(b.headOffset)) return fail("build numbers");
    if (!(finite(b.height) && b.height > 0.5 && b.height < 2) || typeof b.slim !== "boolean") return fail("build height");
    if (!finite(b.back) || !(finite(b.armScale) && b.armScale > 0.1 && b.armScale < 10)) return fail("build.back or armScale");
    for (const k of ["elbow", "fist", "clubRest", "clubCarry", "gunHeadBounds"]) if (b[k] !== undefined && b[k] !== null && !measures(b[k])) return fail("build." + k);
    if (!has(b.elbow, ["y", "z", "length", "rest", "clear", "deltoid"])) return fail("build.elbow");
    if (!has(b.fist, ["palm", "span"]) || !numbers(b.fist.tip, 14)) return fail("build.fist");
    for (const k of ["clubRest", "clubCarry"]) if (!has(b[k], ["x", "z"]) || b[k].y !== undefined && !finite(b[k].y)) return fail("build." + k);
    if (!geo(b.headOpen) || !geo(b.headClosed) || !geo(b.portraitHead)) return fail("build heads");
    if (![b.hip, b.headOffset, b.back, b.elbow, b.fist, b.clubRest, b.clubCarry].every(near)) return fail("build measures");
    if (!plain(b.skins) || !only(b.skins, ["club", "gun"])) return fail("build.skins");
    for (const s of Object.values(b.skins)) if (!plain(s) || Object.keys(s).length > 16 || !Object.entries(s).every(([k, g]) => KEY.test(k) && geo(g))) return fail("build.skins");
    if (!geo(b.skins.club?.default) || !geo(b.skins.gun?.default)) return fail("build.skins");
    if (b.tint !== null && (!Array.isArray(b.tint) || b.tint.length > G.length || !b.tint.every((p) => Array.isArray(p) && p.length === 2 && geo(p[0]) && geo(p[1])))) return fail("build.tint");
    if (data.bare !== null && (!plain(data.bare) || !only(data.bare, ["headOpen", "headClosed", "portraitHead"]) || !["headOpen", "headClosed", "portraitHead"].every((k) => geo(data.bare[k])))) return fail("bare heads");
    if (cost) { cost.verts = verts; cost.faces = faces; }
    return drawnProblem(data, budget, radius, corners, detail, cost) || physicalProblem(data, vertices);
  };

  // ---- baking (page only) ----
  const bake = (template, bare, character, worn, exact = false, trial = null) => {
    const geos = new Map(), G = [], nodes = new Map(), N = [];
    const geoId = (g) => {
      if (!g) return undefined;
      let id = geos.get(g);
      if (id !== undefined) return id;
      if (trial) {
        id = G.length; geos.set(g, id);
        G.push(BL.compactGeometry?.storageOf(g)?.verts || g.verts);
        return id;
      }
      if (!Array.isArray(g.verts) && !ArrayBuffer.isView(g.verts)) throw new Error("bake: no vertices");
      id = G.length; geos.set(g, id);
      const out = {}; G.push(out);
      // A packed mesh (compact-geometry.js) gives its faces as fresh plain records, which leave its own cache empty.
      const packed = BL.compactGeometry?.storageOf(g), faces = packed ? Array.from({ length: packed.count }, (_, i) => BL.compactGeometry.copyFace(g, i)) : g.faces, sizes = new Uint8Array(faces.length), colors = new Uint8Array(faces.length * 3), emissive = new Float64Array(faces.length);
      let count = 0, glow = false;
      faces.forEach((f, i) => { sizes[i] = f.i.length; count += f.i.length; colors.set(f.color, i * 3); emissive[i] = f.emissive === undefined ? -1 : f.emissive; if (f.emissive !== undefined) glow = true; });
      const index = new Uint32Array(count);
      let at = 0;
      for (const f of faces) for (const k of f.i) index[at++] = k;
      writePositions(out, g.verts, exact);
      out.sizes = toBase64(sizes); out.index = toBase64(index); out.colors = toBase64(colors);
      if (glow) out.emissive = toBase64(emissive);
      if (g.normals) out.normals = toBase64(Float32Array.from(g.normals));
      if (g.voxel) out.voxel = Array.from(g.voxel);
      for (const k of [...GEO_NUMBERS, ...GEO_FLAGS]) if (g[k] !== undefined) out[k] = g[k];
      if (typeof g.pointing === "function") out.pointing = geoId(g.pointing());
      if (g.tinted) out.tinted = geoId(g.tinted);
      if (g.lines && g.lines.length) throw new Error("bake: line geometry is not part of the standard");
      return id;
    };
    const visit = (n, parent) => {
      const id = N.length, out = { parent, position: [n.position.x, n.position.y, n.position.z], rotation: [n.rotation.x, n.rotation.y, n.rotation.z], scale: [n.scale.x, n.scale.y, n.scale.z] };
      nodes.set(n, id); N.push(out);
      if (n.quaternion) out.quaternion = Array.from(n.quaternion);
      if (n.geometry) out.geometry = geoId(n.geometry);
      if (trial) {
        out.visible = n.visible && !(trial.hat && template.parts.nativeHat?.includes(n)) && !(trial.mask && template.parts.nativeHeadgear?.includes(n));
        if (n === template.parts.head) {
          if (trial.hat) visit(trial.hat, id);
          if (trial.mask) visit(trial.mask, id);
        }
      }
      if (!trial) {
        const defaults = BL.scene.createNode();
        // A number the builder leaves infinite (a magazine banana's pop time) is a starting value the restore puts back.
        for (const k of NODE_NUMBERS) if (Number.isFinite(n[k]) && n[k] !== defaults[k]) out[k] = n[k];
        for (const k of NODE_FLAGS) if (n[k] !== undefined && n[k] !== defaults[k]) out[k] = n[k];
        for (const k of NODE_OBJECTS) if (n[k] !== undefined) out[k] = JSON.parse(JSON.stringify(n[k]));
      }
      if (n.skins) out.skins = Object.fromEntries(Object.entries(n.skins).map(([k, g]) => [k, geoId(g)]));
      for (const child of n.children) visit(child, id);
    };
    visit(template.root, -1);
    // References to other nodes, once every node has its number.
    for (const [n, id] of nodes) {
      if (n.spine) N[id].spine = n.spine.map((joint) => nodes.get(joint));
      if (n.legs) N[id].legs = n.legs.map((leg) => nodes.get(leg));
      if (n.tail) N[id].tail = nodes.get(n.tail);
    }
    const parts = {};
    for (const [k, v] of Object.entries(template.parts)) parts[k] = Array.isArray(v) ? v.map((n) => nodes.get(n)) : nodes.get(v);
    const copy = (v) => v === undefined || v === null ? v : JSON.parse(JSON.stringify(v, (k, x) => ArrayBuffer.isView(x) ? Array.from(x) : x));
    const skins = {};
    for (const [kind, set] of Object.entries(template.skins)) skins[kind] = Object.fromEntries(Object.entries(set).map(([k, g]) => [k, geoId(g)]));
    const build = { modelled: !!template.modelled, elbow: copy(template.elbow), back: template.back, armScale: template.armScale, fist: copy(template.fist),
      hip: template.hip, headOffset: template.headOffset, headOpen: geoId(template.headOpen), headClosed: geoId(template.headClosed),
      portraitHead: geoId(template.portraitHead), skins, clubRest: copy(template.clubRest), clubCarry: copy(template.clubCarry),
      tint: template.tint ? [...template.tint].map(([a, b]) => [geoId(a), geoId(b)]) : null, gunHeadBounds: copy(template.gunHeadBounds),
      // The height and build it was drawn at, which a worn height or body changes: what reads an Ooga's height (its hat,
      // its eyes, its seat) reads this one.
      height: template.traits.height, slim: !!template.traits.slim };
    for (const k of Object.keys(build)) if (build[k] === undefined) delete build[k];
    if (trial) {
      if (trial.hat) { build.headOpen = geoId(trial.open); build.headClosed = geoId(trial.closed); }
      const body = bare && { headOpen: geoId(bare.headOpen), headClosed: geoId(bare.headClosed) };
      const data = { nodes: N, parts, build, bare: body, character };
      const issue = physicalProblem(data, G);
      if (issue) return issue;
      if (profiles.get(data).temporary && !profiles.get(template.traits.baked)?.temporary) return "character: outfit makes a persistent power oversized";
      return null;
    }
    // A bare head the same as the ordinary one is the ordinary one's mesh, not a second copy.
    const same = (a, b) => a === b || (!!a && !!b && a.verts.length === b.verts.length && a.faces.length === b.faces.length
      && a.verts.every((v, i) => v === b.verts[i]) && a.faces.every((f, i) => f.emissive === b.faces[i].emissive && f.color.join() === b.faces[i].color.join() && f.i.join() === b.faces[i].i.join()));
    const bareOf = (k) => same(bare[k], template[k]) ? geoId(template[k]) : geoId(bare[k]);
    const bareHeads = bare ? { headOpen: bareOf("headOpen"), headClosed: bareOf("headClosed"), portraitHead: bareOf("portraitHead") } : null;
    const who = { handle: character.handle, joined: character.joined, lastCommit: character.lastCommit, look: copy(character.look || {}) };
    if (character.github) who.github = character.github;
    if (character.display) who.display = character.display;
    if (character.voice) who.voice = copy(character.voice);
    const out = { standard: STANDARD, body: BODY, character: who, hooks: HOOKS.filter((h) => character.dress && character.dress[h]),
      geometries: G, nodes: N, parts, build, bare: bareHeads };
    // Made from the cast's own file: what to make it again from (`reproducible`).
    if (character.source) out.made = { source: character.source, worn: copy(worn || {}) };
    return out;
  };

  // ---- restoring (page only): the template, as models.buildCaveman returns it ----
  const restore = (data, traits) => {
    const { createNode, addChild } = BL.scene;
    const owner = BL.characterLive?.owner?.(traits.name, data);
    const G = data.geometries.map((x) => {
      const v = positionsOf(x), sizes = fromBase64(x.sizes, Uint8Array), index = fromBase64(x.index, Uint32Array), colors = fromBase64(x.colors, Uint8Array);
      const emissive = x.emissive ? fromBase64(x.emissive, Float64Array) : null, faces = new Array(sizes.length);
      let at = 0;
      for (let f = 0; f < sizes.length; f++) {
        const face = { i: Array.from(index.subarray(at, at + sizes[f])), color: [colors[f * 3], colors[f * 3 + 1], colors[f * 3 + 2]] };
        if (emissive && emissive[f] !== -1) face.emissive = emissive[f];
        faces[f] = face; at += sizes[f];
      }
      const g = { verts: Array.from(v), faces, lines: [] };
      // Keep this runtime tag out of mesh signatures, batching keys and bakes.
      if (owner) Object.defineProperty(g, "personalBody", { value: owner });
      if (x.normals) g.normals = Array.from(fromBase64(x.normals, Float32Array));
      if (x.voxel) g.voxel = Float32Array.from(x.voxel);
      for (const k of [...GEO_NUMBERS, ...GEO_FLAGS]) if (x[k] !== undefined) g[k] = x[k];
      return g;
    });
    data.geometries.forEach((x, i) => {
      if (x.pointing !== undefined) { const hand = G[x.pointing]; G[i].pointing = () => hand; }
      if (x.tinted !== undefined) G[i].tinted = G[x.tinted];
      // Nothing edits a restored mesh, so each is held packed, at the exact points the file has.
      if (!G[i].dynamic) BL.compactGeometry?.pack(G[i], { immutable: true, renderOnly: true, precision: 32 });
    });
    const N = data.nodes.map((x) => {
      const n = createNode({ position: { x: x.position[0], y: x.position[1], z: x.position[2] }, rotation: { x: x.rotation[0], y: x.rotation[1], z: x.rotation[2] },
        scale: { x: x.scale[0], y: x.scale[1], z: x.scale[2] }, geometry: x.geometry === undefined ? null : G[x.geometry] });
      // Checked to be near unit length; made exactly so, since a longer one would stretch what it turns.
      if (x.quaternion) { const l = Math.hypot(...x.quaternion); n.quaternion = Float32Array.from(x.quaternion, (q) => q / l); }
      for (const k of [...NODE_NUMBERS, ...NODE_FLAGS]) if (x[k] !== undefined) n[k] = x[k];
      for (const k of NODE_OBJECTS) if (x[k] !== undefined) n[k] = JSON.parse(JSON.stringify(x[k]));
      if (x.skins) n.skins = Object.fromEntries(Object.entries(x.skins).map(([k, g]) => [k, G[g]]));
      return n;
    });
    data.nodes.forEach((x, i) => {
      if (x.parent >= 0) addChild(N[x.parent], N[i]);
      if (x.spine) N[i].spine = x.spine.map((id) => N[id]);
      if (x.legs) N[i].legs = x.legs.map((l) => N[l]);
      if (x.tail !== undefined) N[i].tail = N[x.tail];
    });
    const parts = {};
    for (const [k, v] of Object.entries(data.parts)) parts[k] = Array.isArray(v) ? v.map((i) => N[i]) : N[v];
    for (const round of parts.gunBananas || []) if (round.ammoPopAt === undefined) round.ammoPopAt = -Infinity;
    const b = data.build, skins = { club: {}, gun: {} };
    for (const kind of ["club", "gun"]) for (const [k, g] of Object.entries(b.skins[kind] || {})) skins[kind][k] = G[g];
    let tint = null;
    if (b.tint) { tint = new Map(); for (const [x, y] of b.tint) tint.set(G[x], G[y]); }
    const fist = b.fist ? { ...b.fist, ...(b.fist.tip ? { tip: Float64Array.from(b.fist.tip) } : null) } : b.fist;
    const bare = data.bare ? { headOpen: G[data.bare.headOpen], headClosed: G[data.bare.headClosed], portraitHead: G[data.bare.portraitHead] } : null;
    if (b.height !== undefined) traits = { ...traits, height: b.height, slim: b.slim };
    return { root: N[0], parts, traits, modelled: b.modelled, elbow: b.elbow, back: b.back, armScale: b.armScale, fist, hip: b.hip, headOffset: b.headOffset,
      headOpen: G[b.headOpen], headClosed: G[b.headClosed], portraitHead: G[b.portraitHead], skins, clubRest: b.clubRest, clubCarry: b.clubCarry, tint,
      // The head's bounds come from the scene's own cache, as the builder takes them.
      gunHeadBounds: BL.scene.boundsOf(G[b.headOpen]), baked: true, bare };
  };

  // Project a validated file onto the visual vocabulary of its version.
  // Preserve the original bytes for identity, packing and older authoring tools.
  // In particular, never spread an open-ended look into the runtime registry.
  const HERO_FLAGS = ["bald", "cleanShaven", "hairless", "noBrow", "noPupils", "wideEyes", "cigarette", "gasMask",
    "stoneAxe", "skater", "pumpkin", "noFlaps", "petRidesHat", "pixieDust", "snout", "noTeeth", "recipe"];
  const heroLook = data => {
    const look = {}, raw = data.character.look;
    for (const key of HERO_FLAGS) if (typeof raw[key] === "boolean") look[key] = raw[key];
    // These fields have their own type and range checks in validate().
    for (const key of ["skin", "hair", "fur", "eyeColor", "height", "power", "shell"]) if (raw[key] !== undefined) look[key] = raw[key];
    if (raw.portrait) look.portrait = { min: raw.portrait.min, max: raw.portrait.max };
    if (raw.frame === 2) look.frame = 2;
    if (["normal", "slim"].includes(raw.build)) look.build = raw.build;
    if (["none", "nose", "beard", "smirk"].includes(raw.face)) look.face = raw.face;
    if (["lean", "big", "beer-belly"].includes(raw.bodyShape)) look.bodyShape = raw.bodyShape;
    if (["b", "c", "k", "o", "u", "z"].includes(raw.signatureKey)) look.signatureKey = raw.signatureKey;
    if (finite(raw.eyeGlow) && raw.eyeGlow >= 0 && raw.eyeGlow <= 1) look.eyeGlow = raw.eyeGlow;
    if (finite(raw.noseShade) && raw.noseShade >= 0 && raw.noseShade <= 2) look.noseShade = raw.noseShade;
    for (const key of ["headGlossFaces", "headGlassFaces"]) if (Number.isInteger(raw[key]) && raw[key] > 0) look[key] = raw[key];
    return look;
  };
  const visualLook = data => {
    if (data.standard === 1 && data.body === "hero-1") return heroLook(data);
    throw new Error("Unsupported character look version");
  };

  // The registry row a baked file stands for: its character with the hooks it was baked from, by name only.
  // `digest`, the SHA-256 of its JSON, is what the Worker publishes it under (character-live.js compares it).
  const entry = (data, digest) => {
    // Inline bakes have already passed the build check, but still need their runtime timing profile.
    if (data.character.look?.power && !profiles.has(data)) {
      const problem = validate(data);
      if (problem) throw new Error(problem);
    }
    if (!allowedRevision(data, digest)) throw new Error("Gigabrain requires the original published revision");
    return { ...data.character, look: visualLook(data), dress: Object.freeze(Object.fromEntries(data.hooks.map((h) => [h, true]))), baked: data, ...(digest ? { digest } : null) };
  };

  // Hosted pages stage baked revisions under /art/ so main.js stays lean: keep the coded rig ready for frame 1,
  // record the digest only once the data is validated and applied, ask character-live to retry on failure,
  // and drop replies that were withdrawn or superseded while in flight.
  const publishDeferred = (handle, url, digest) => {
    const c = BL.characters && BL.characters.get(handle);
    if (!c || BL.characters.visibility?.blocked(handle) || typeof fetch !== "function") return;
    const retry = () => {
      const live = BL.characters.get(handle);
      if (live && live.digest !== digest && BL.characterLive && BL.characterLive.started && BL.characterLive.accepts(handle, digest)) {
        BL.characterLive.retryDeferred(handle, digest);
      }
    };
    return BL.characterLoads.request(url.replace(/json$/, "pack"), url, c, digest)
      .then((data) => {
        if (!data || data.character.handle !== handle) { retry(); return; }
        const live = BL.characters.get(handle);
        if (!live || live.digest === digest) return;
        if (BL.characterLive && !BL.characterLive.accepts(handle, digest)) return;
        if (BL.characterLive?.hosted) return BL.characterLive.hosted(live, data, digest);
        if (!BL.characterLoads.admit(handle, data)) return;
        BL.characters.publish(entry(data, digest));
        if (BL.models && BL.models.forgetBaked) BL.models.forgetBaked(live.handle);
        if (BL.characterLive && BL.characterLive.notify) BL.characterLive.notify(live.handle);
      })
      .catch(retry);
  };

  // Inspect a proposed outfit once, without serialising it or mutating the actor's current pose.
  const outfitProblem = (template, bare, trial) => bake(template, bare, { handle: template.traits.name, look: template.traits }, null, false, trial);
  BL.characterBaked = Object.freeze({ STANDARD, BODY, LIMITS, PHYSICAL, powerProfile, allowedRevision, outfitProblem, JOIN_LIMITS, HOOKS, validate, bake, restore, pack, unpack, read, readText, sha256, entry, visualLook, reproducible, publishDeferred });
})();
