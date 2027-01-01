// The island saved in IndexedDB, where `npm run site` packaged the Worker, whose description names this build. Every
// device reads it at boot and when a released hub comes back (`prepare`), and stores the island it had to build itself
// (`save`, at idle). What else a visit works out from the island alone is in records beside it, read and stored the same way
// (`BESIDE`): the walls of its outlines (rock-guides.js) and the tree of its drawn ground (character-visibility.js).
// Where the hub is kept, a cold WebGL hub boot has the same-origin Worker build and store the island instead (`fill`),
// posted back while that boot waits; once it stops waiting, any held snapshot is dropped. Bounded to six records of this
// build, and skipped when storage is missing or throws. The Worker loads this file too, for `write`.
// On the hub's own pages the head loads it first, inside js/terrain-start-<hash>.js, whose `start` reads the cache, and
// starts the Worker where one may, while the game's script still downloads; the copy in the page's terrain-cache chunk
// then leaves that one standing.
(() => {
  "use strict";
  const BL = window.BL;
  if (BL.terrainCache) return;
  // Storage copies a record several times over as it takes it: an island of 39 MB cost Safari 205 MB, in the second a phone
  // opens the hub and has least to spare. So a record's lists of `LIST` bytes and more go ahead of it, end to end, in
  // pieces of `PIECE` bytes, and the record goes last, with their places in it: until then there is nothing to read.
  const PIECE = 2 ** 21, LIST = 512;
  const DB = "ooga-terrain-v1", STORE = "snapshots", LIMIT = 6, DB_TIMEOUT = 1500, READ_TIMEOUT = 4000, WRITE_TIMEOUT = 20000, FILL_TIMEOUT = 30000;
  // `credit` is what the director's `bootCPU` adds for a restored island: the build CPU the Worker measured when it
  // stored the snapshot, less the restore's own, so a cached boot reports the same work as a direct one.
  const stats = { attempts: 0, hits: 0, misses: 0, workers: 0, stored: 0, failures: 0, cacheFailures: 0, lastSource: "", credit: 0 };
  let pending = null, delivered = null, waiting = false, saving = Promise.resolve();
  let cancelDelivery = null, early = null;
  // Lets go of an island nobody is waiting for, the head start of a page that opened another scene included.
  const discard = () => {
    waiting = false;
    delivered = null;
    early?.controller.abort(); early = null;
    cancelDelivery?.();
  };
  const aborted = signal => { if (signal?.aborted) throw signal.reason || new DOMException("Terrain cancelled", "AbortError"); };
  const normalize = ({ seed = 1, roofHole = null } = {}) => {
    if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error("Invalid terrain seed");
    if (!roofHole) return { seed, roofHole: null };
    const { id, x, z, radius } = roofHole;
    if (!/^c(?:11|10|9|730|1|2|3|5)$/.test(id) || ![x, z, radius].every(Number.isFinite)
      || Math.abs(x) > 100 || Math.abs(z) > 100 || radius <= 0 || radius > 16) throw new Error("Invalid terrain roof");
    return { seed, roofHole: { id, x, z, radius } };
  };
  const open = () => new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error("No terrain storage")); return; }
    let settled = false;
    const finish = (error, db) => {
      if (settled) { db?.close(); return; }
      settled = true; clearTimeout(timer);
      if (error) reject(error); else resolve(db);
    };
    const timer = setTimeout(() => finish(new Error("Terrain storage timed out")), DB_TIMEOUT);
    let request;
    try { request = window.indexedDB.open(DB, 1); } catch (error) { finish(error); return; }
    request.onupgradeneeded = () => {
      try {
        const store = request.result.createObjectStore(STORE, { keyPath: "key" });
        store.createIndex("used", "used");
      } catch (error) { try { request.transaction.abort(); } catch {} finish(error); }
    };
    request.onsuccess = () => finish(null, request.result);
    request.onerror = request.onblocked = () => finish(new Error("Terrain storage unavailable"));
  });
  // Rejects when storage is missing, blocked or fails; callers decide what a failure means.
  const storage = async (mode, action) => {
    let db;
    try {
      db = await open();
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE, mode), store = transaction.objectStore(STORE);
        let result = null, finished = false;
        const finish = error => {
          if (finished) return;
          finished = true; clearTimeout(timer);
          if (error) reject(error); else resolve(result);
        };
        const timer = setTimeout(() => { try { transaction.abort(); } catch {} finish(new Error("Terrain transaction timed out")); }, mode === "readonly" ? READ_TIMEOUT : WRITE_TIMEOUT);
        transaction.oncomplete = () => finish(null);
        transaction.onerror = transaction.onabort = () => finish(new Error("Terrain transaction unavailable"));
        try { action(store, value => { result = value; }); } catch (error) { try { transaction.abort(); } catch {} finish(error); }
      });
    } finally { db?.close(); }
  };
  const LISTS = { Float64Array, Float32Array, Int32Array, Uint32Array, Int16Array, Uint16Array, Int8Array, Uint8Array };
  const nameOf = value => Object.prototype.toString.call(value).slice(8, -1);
  // The value with what `swap` gives for each of its lists; whatever holds no changed list stays the same object.
  const relist = (value, swap, done = new Map()) => {
    if (!value || typeof value !== "object") return value;
    if (done.has(value)) return done.get(value);
    let made = swap(value);
    if (made === value && (Array.isArray(value) || nameOf(value) === "Object")) for (const key of Object.keys(value)) {
      const part = relist(value[key], swap, done);
      if (part === value[key]) continue;
      if (made === value) made = Array.isArray(value) ? Object.assign([], value) : { ...value };
      made[key] = part;
    }
    done.set(value, made);
    return made;
  };
  const cut = snapshot => {
    const lists = [];
    let bytes = 0;
    const rest = relist(snapshot, value => {
      const name = nameOf(value);
      if (!LISTS[name] || value.byteLength < LIST) return value;
      const place = { cutList: name, length: value.length, at: bytes };
      lists.push({ at: bytes, list: new Uint8Array(value.buffer, value.byteOffset, value.byteLength) }); bytes += value.byteLength;
      return place;
    });
    return { rest, lists, bytes };
  };
  // Copies between lists laid end to end and the piece that starts at `from`.
  const overlap = (lists, from, piece, copy) => {
    for (const { at, list } of lists) {
      const start = Math.max(at, from), end = Math.min(at + list.length, from + piece.length);
      if (start < end) copy(list.subarray(start - at, end - at), piece.subarray(start - from, end - from));
    }
  };
  const join = rest => {
    const lists = [];
    const snapshot = relist(rest, value => {
      if (!LISTS[value.cutList]) return value;
      const list = new LISTS[value.cutList](value.length);
      lists.push({ at: value.at, list: new Uint8Array(list.buffer) });
      return list;
    });
    return { snapshot, take: (from, piece) => overlap(lists, from, piece, (list, part) => list.set(part)) };
  };
  const read = key => storage("readonly", (store, set) => {
    const request = store.get(key);
    request.onsuccess = () => {
      const record = request.result || null;
      if (!record?.pieces) { set(record); return; }
      const { snapshot, take } = join(record.snapshot);
      const next = n => {
        const got = store.get(`${key}#${n}`);
        got.onsuccess = () => {
          const piece = got.result;
          // A piece of another save: the record is as good as damaged, and its reader drops it.
          if (piece?.stamp !== record.stamp) { set({ key, build: record.build, cpu: 0, snapshot: null }); return; }
          take(n * PIECE, piece.bytes);
          if (n + 1 < record.pieces) next(n + 1); else set({ ...record, snapshot });
        };
      };
      next(0);
    };
  });
  const remove = key => storage("readwrite", store => store.delete(key)).catch(() => { stats.cacheFailures++; });
  const breath = () => new Promise(resolve => { if (typeof requestIdleCallback === "function") requestIdleCallback(() => resolve(), { timeout: 500 }); else setTimeout(resolve, 30); });
  const write = async (key, build, cpu, snapshot) => {
    const { rest, lists, bytes } = cut(snapshot), pieces = bytes > PIECE ? Math.ceil(bytes / PIECE) : 0, stamp = pieces ? `${Date.now()}:${Math.random()}` : "";
    for (let n = 0; n < pieces; n++) {
      const piece = new Uint8Array(Math.min(PIECE, bytes - n * PIECE));
      overlap(lists, n * PIECE, piece, (list, part) => part.set(list));
      await storage("readwrite", store => store.put({ key: `${key}#${n}`, build, stamp, used: Date.now(), bytes: piece }));
      await breath();
    }
    await finish(key, build, pieces ? { key, build, cpu, used: Date.now(), snapshot: rest, pieces, stamp } : { key, build, cpu, used: Date.now(), snapshot });
  };
  const finish = (key, build, record) => storage("readwrite", store => {
    store.put(record);
    const kept = new Set();
    // An index key cursor reads no snapshot bodies while dropping old builds and excess variants.
    const request = store.index("used").openKeyCursor(null, "prev");
    request.onsuccess = () => {
      const cursor = request.result; if (!cursor) return;
      const current = String(cursor.primaryKey), whole = current.replace(/#\d+$/, "");
      if (!current.startsWith(`${build}:`) || !kept.has(whole) && kept.size >= LIMIT) store.delete(cursor.primaryKey);
      else kept.add(whole);
      cursor.continue();
    };
  });
  const construct = (descriptor, key, options, signal, deliver = false) => new Promise((resolve, reject) => {
    aborted(signal);
    const url = new URL(descriptor.url, location.origin);
    if (url.origin !== location.origin || !/^\/js\/terrain-worker-[0-9a-f]{16}\.js$/.test(url.pathname) || url.search || url.hash) throw new Error("Invalid terrain worker");
    const worker = new Worker(url), timer = setTimeout(() => finish(new Error("Terrain build timed out")), FILL_TIMEOUT);
    stats.workers++;
    const cancel = () => { worker.postMessage({ cancelDelivery: key }); };
    if (deliver) cancelDelivery = cancel;
    let finished = false, built = false;
    const onAbort = () => finish(signal.reason || new DOMException("Terrain cancelled", "AbortError"));
    const finish = (error, value) => {
      if (finished) return;
      finished = true; clearTimeout(timer); signal?.removeEventListener("abort", onAbort);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      if (cancelDelivery === cancel) cancelDelivery = null;
      worker.terminate();
      if (error) reject(error); else resolve(value);
    };
    worker.onmessage = event => {
      const message = event.data;
      if (message?.key !== key) return;
      if (message.type === "built") {
        // The island comes ahead of its saving: the boot goes on with it, and the Worker lives until it answers for the store.
        if (deliver && waiting && message.snapshot && Number.isFinite(message.cpu)) delivered = { key, build: descriptor.build, cpu: message.cpu, snapshot: message.snapshot };
        built = true; resolve(true);
        return;
      }
      if (message.type === "stored") stats.stored++;
      else if (built) stats.cacheFailures++;
      if (message.type !== "stored") { finish(new Error("Terrain worker failed")); return; }
      finish(null, true);
    };
    worker.onerror = event => { event.preventDefault(); finish(new Error("Terrain worker unavailable")); };
    worker.onmessageerror = () => finish(new Error("Terrain worker unavailable"));
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
    else { try { worker.postMessage({ key, build: descriptor.build, options, deliver: !!deliver }); } catch (error) { finish(error); } }
  });
  const valid = descriptor => !!descriptor && /^[0-9a-f]{64}$/.test(descriptor.build);
  const usable = descriptor => valid(descriptor) && typeof Worker === "function";
  const keyOf = (descriptor, options) => `${descriptor.build}:${JSON.stringify(options)}`;
  // Each maker hands over what it built (`takeUnsaved`) and takes it back for a restored island (`adopt`, which throws at
  // a damaged one). A record that is missing is built by the page as ever.
  const BESIDE = { walls: () => BL.rockGuides, tree: () => BL.characterVisibility.ground };
  const readBeside = key => Promise.all(Object.keys(BESIDE).map(name => read(`${key}:${name}`).catch(() => null)));
  // From the page's head: reads the saved island or, on a miss where the device `builds` in the background, starts the
  // Worker. `prepare` takes the read and `fill` the Worker; a boot that wants another island ends both.
  const start = (options, builds) => {
    const descriptor = BL.terrainWorker;
    if (early || stats.attempts || !valid(descriptor)) return;
    options = normalize(options);
    const key = keyOf(descriptor, options), controller = new AbortController(), entry = { key, controller, saved: null, beside: readBeside(key), filling: null };
    early = entry;
    entry.saved = read(key).then(saved => {
      if (saved || !builds || !usable(descriptor) || controller.signal.aborted) return saved;
      waiting = true;
      entry.filling = construct(descriptor, key, options, controller.signal, true);
      // `fill` answers for a failure; until it is asked there is nobody to tell.
      entry.filling.catch(() => {});
      return null;
    });
    entry.saved.catch(() => {});
  };
  // True when the island is in place. A boot's miss leaves the director a pending fill.
  const prepare = async (options, scope, signal = null) => {
    const descriptor = BL.terrainWorker;
    stats.credit = 0; pending = null;
    if (!valid(descriptor)) return false;
    stats.attempts++;
    let begun = early;
    early = null;
    try {
      aborted(signal); options = normalize(options);
      if (BL.terrain.hasIsland(options)) {
        begun?.controller.abort();
        BL.buildTasks.measure(() => BL.models.withScope(scope, () => BL.terrain.island(options))); stats.lastSource = "memory"; return true;
      }
      const key = keyOf(descriptor, options);
      if (begun && begun.key !== key) { begun.controller.abort(); begun = null; }
      let cached, beside = [];
      if (delivered && delivered.key === key && delivered.build === descriptor.build) {
        cached = delivered; discard();
      } else {
        if (!begun) discard();
        try { [cached, beside] = await Promise.all([begun ? begun.saved : read(key), begun ? begun.beside : readBeside(key)]); } catch { stats.cacheFailures++; stats.lastSource = "unavailable"; return false; }
      }
      aborted(signal);
      if (cached?.build === descriptor.build && Number.isFinite(cached.cpu) && cached.cpu > 0 && cached.cpu < 60000) {
        const cpu = BL.buildTasks.cpu;
        try {
          const island = BL.buildTasks.measure(() => BL.models.withScope(scope, () => BL.terrain.restoreIslandSnapshot(cached.snapshot, options)));
          for (const record of beside) if (record?.build === descriptor.build) {
            try { BL.buildTasks.measure(() => BESIDE[record.key.slice(key.length + 1)]().adopt(island, record.snapshot)); } catch { await remove(record.key); }
          }
          stats.credit = Math.max(0, cached.cpu - (BL.buildTasks.cpu - cpu));
          stats.hits++; stats.lastSource = "indexeddb"; return true;
        } catch { await remove(key); }
      } else if (cached) await remove(key);
      stats.misses++; stats.lastSource = "miss"; pending = { descriptor, key, options, begun };
      return false;
    } catch (error) {
      begun?.controller.abort();
      if (signal?.aborted) throw error;
      stats.failures++; stats.lastSource = "fallback"; return false;
    }
  };
  // After a boot miss, once: the Worker builds the island the boot waits for and stores it. Null when there is nothing
  // to fill or no Worker to do it.
  const fill = (signal = null) => {
    if (!pending || !usable(pending.descriptor)) return null;
    const { descriptor, key, options, begun } = pending;
    pending = null; waiting = true;
    const abort = () => begun.controller.abort(signal.reason);
    if (begun) { if (signal?.aborted) abort(); else signal?.addEventListener("abort", abort, { once: true }); }
    return (begun?.filling || construct(descriptor, key, options, signal, true)).then(() => { stats.lastSource = "built"; }, error => {
      discard();
      if (!signal?.aborted) stats.failures++;
      throw error;
    });
  };
  // The island this page built itself, stored as the Worker would have: nobody builds it a second time for that; and the
  // what it worked out from it. Null when there is nothing to store: it was restored, or its scene has gone.
  const save = options => {
    const descriptor = BL.terrainWorker;
    if (!valid(descriptor) || typeof BL.terrainPack?.pack !== "function") return null;
    options = normalize(options);
    const key = keyOf(descriptor, options), unsaved = BL.terrain.takeUnsaved(options), writes = [];
    if (unsaved) writes.push([key, unsaved.cpu, BL.terrainPack.pack(unsaved.state)]);
    for (const [name, maker] of Object.entries(BESIDE)) {
      const built = maker().takeUnsaved();
      if (built) writes.push([`${key}:${name}`, 1, built]);
    }
    if (!writes.length) return null;
    // One at a time, and after whatever an earlier call still writes.
    return saving = saving.catch(() => {}).then(async () => {
      try {
        for (const [name, cpu, snapshot] of writes) { await write(name, descriptor.build, cpu, snapshot); stats.stored++; }
        stats.lastSource = "stored";
      } catch (error) { stats.cacheFailures++; throw error; }
    });
  };
  BL.terrainCache = { start, prepare, fill, save, discard, normalize, write, stats };
})();
