// One page-wide lane for hosted and live personal bodies. A read owns its slot
// through verification, including the JSON fallback. Only the current ticket
// for a handle may hand its result to the registry.
(() => {
  "use strict";
  const BL = window.BL;
  const memory = window.navigator?.deviceMemory;
  const small = memory > 0 ? memory < 8 : !!window.matchMedia?.("(pointer: coarse)").matches;
  const READS = small ? 1 : 2, MAX_WAITING = 384; // startup cast plus players met
  const waiting = [], jobs = new Map(), turns = [];
  let active = 0, frame = false;
  // A view is a short-lived hint, never a retained reference to a scene or a body.
  const views = new Map();
  const view = (handle, visible, position, eye) => {
    const item = views.get(handle);
    if (!item) return;
    const now = Date.now(), entered = visible && item.until <= now;
    item.until = visible ? now + 500 : 0;
    item.distance = eye ? Math.hypot(position.x - eye.x, position.z - eye.z) : 0;
    if (entered && parked.delete(handle)) BL.characterLive.revisit(handle);
  };
  // A mounted portrait has explicit enter and leave events, independent
  // of frame hints. It can be visible before its first read even starts.
  let displayed = null;
  const display = next => {
    const previous = displayed;
    displayed = next;
    // Closing a profile can free a slot for a tile that never moved.
    // A hand or mic update with the same visible handles cannot.
    if (!parked.size) return;
    let demoted = false;
    if (previous) for (const [handle, rank] of previous) {
      if (resident.has(handle) && rank < (next.get(handle) ?? Infinity)) { demoted = true; break; }
    }
    for (const [handle, rank] of next) {
      if ((demoted || rank < (previous?.get(handle) ?? Infinity)) && parked.delete(handle)) BL.characterLive.revisit(handle);
    }
  };
  const priority = (handle, now, own) => {
    if (handle === own) return -1;
    if (displayed?.has(handle)) return displayed.get(handle);
    const item = views.get(handle);
    return item?.until > now ? item.distance : Infinity;
  };
  const next = queue => {
    const now = Date.now(), own = BL.net?.ownCharacter?.()?.handle;
    let best = 0, score = Infinity;
    for (let i = 0; i < queue.length; i++) {
      const p = priority(queue[i].handle, now, own);
      if (p < score) { best = i; score = p; }
    }
    return queue.splice(best, 1)[0];
  };

  // A burst of completed fetches must not unpack and rebuild the whole cast
  // in the same frame. Waiting for a turn also backpressures the downloads.
  const step = () => {
    frame = false;
    if (turns.length) next(turns).resume();
    if (turns.length) tick();
  };
  const tick = () => {
    if (!frame) { frame = true; window.requestAnimationFrame(step); }
  };
  const turn = job => {
    if (job.signal.aborted) throw job.signal.reason;
    if (!window.requestAnimationFrame) return;
    return new Promise(resolve => { job.resume = resolve; turns.push(job); tick(); });
  };
  const cancel = (handle, keep) => {
    const job = jobs.get(handle);
    if (!job || job.digest === keep) return;
    jobs.delete(handle);
    job.controller.abort();
    const i = waiting.indexOf(job), t = turns.indexOf(job);
    if (i >= 0) waiting.splice(i, 1);
    if (t >= 0) { turns.splice(t, 1); job.resume(); }
    job.resolve(null);
  };
  const run = async job => {
    active++;
    try {
      const data = await BL.characterBaked.read(job.pack, job.json, job.expected, job.digest, job);
      if (data && !job.signal.aborted) await turn(job);
      job.resolve(job.signal.aborted ? null : data);
    } catch (error) {
      if (!job.signal.aborted) job.reject(error);
    } finally {
      if (jobs.get(job.handle) === job) jobs.delete(job.handle);
      active--;
      pump();
    }
  };
  const pump = () => {
    while (active < READS && waiting.length) run(next(waiting));
  };
  const request = (pack, json, expected, digest) => {
    const handle = expected.handle;
    cancel(handle, digest);
    if (jobs.has(handle)) return jobs.get(handle).promise;
    if (waiting.length >= MAX_WAITING) return Promise.resolve(null);
    if (!views.has(handle)) views.set(handle, { until: 0, distance: 0 });
    const controller = new AbortController();
    const job = { handle, digest, pack, json, expected, controller, signal: controller.signal };
    job.promise = new Promise((resolve, reject) => { job.resolve = resolve; job.reject = reject; });
    jobs.set(handle, job);
    waiting.push(job);
    pump();
    return job.promise;
  };
  // Count each downloaded template once, including invisible skins and the
  // largest version of each drawn part. Keep the portable cast independent.
  const MiB = 1024 * 1024;
  const limits = Object.freeze({ bodies: small ? 24 : 64, bytes: (small ? 8 : 24) * MiB,
    verts: small ? 320000 : 960000, faces: small ? 240000 : 720000 });
  const costs = new WeakMap(), resident = new Map(), parked = new Set(), hidden = new Map();
  const measure = (data, cost) => costs.set(data, cost);
  const totals = except => {
    const sum = { bodies: 0, bytes: 0, verts: 0, faces: 0 };
    for (const [handle, cost] of resident) if (handle !== except) {
      sum.bodies++; sum.bytes += cost.bytes; sum.verts += cost.verts; sum.faces += cost.faces;
    }
    return sum;
  };
  const fits = (sum, cost) => sum.bodies < limits.bodies && sum.bytes + cost.bytes <= limits.bytes
    && sum.verts + cost.verts <= limits.verts && sum.faces + cost.faces <= limits.faces;
  // A locally hidden download can stay in its existing slot for an instant
  // undo. It still counts against every limit and yields to any visible or
  // offscreen request before we displace a character in use.
  const release = (handle, keep) => {
    parked.delete(handle);
    if (keep && resident.has(handle)) hidden.set(handle, keep);
    else { resident.delete(handle); hidden.delete(handle); }
  };
  // Do not evict anybody until the entire replacement fits. After hidden
  // copies, prefer off-screen bodies, then the farthest visible one.
  // Bodies in use never displace one another on a tie.
  const admit = (handle, data, build) => {
    const cost = costs.get(data);
    if (!cost) { // baked into the page
      if (build && !build()) return false;
      release(handle);
      return true;
    }
    const victims = [];
    const sum = totals(handle);
    if (!fits(sum, cost)) {
      const now = Date.now(), own = BL.net?.ownCharacter?.()?.handle, score = priority(handle, now, own);
      while (!fits(sum, cost)) {
        let worst = score, victim = null;
        for (const name of resident.keys()) {
          if (name === handle || victims.includes(name)) continue;
          if (hidden.has(name)) { victim = name; break; }
          const rank = priority(name, now, own);
          if (rank > worst) { worst = rank; victim = name; }
        }
        if (!victim) { parked.add(handle); return false; }
        const old = resident.get(victim);
        sum.bodies--; sum.bytes -= old.bytes; sum.verts -= old.verts; sum.faces -= old.faces;
        victims.push(victim);
      }
    }
    if (build && !build()) return false;
    for (const name of victims) {
      if (hidden.has(name)) release(name);
      else { BL.characterLive.retire(name); parked.add(name); }
    }
    hidden.delete(handle);
    parked.delete(handle);
    resident.set(handle, cost);
    return true;
  };

  // Multiple instances (a ghost and its owner, for example) can share a
  // template. Bound their swaps too, independently of new downloads.
  let rebuilt = 0;
  const reset = () => { rebuilt = 0; };
  const full = () => rebuilt >= (small ? 1 : 2);
  const rebuild = () => {
    if (!window.requestAnimationFrame) return true;
    if (full()) return false;
    if (rebuilt++ === 0) window.requestAnimationFrame(reset);
    return true;
  };

  const forget = handle => { cancel(handle); views.delete(handle); release(handle); };
  const stats = () => ({ active, waiting: waiting.length, turns: turns.length, reads: READS, limits, ...totals() });
  BL.characterLoads = { retained: handle => hidden.get(handle), isParked: handle => parked.has(handle), request, cancel, turn, forget, view, display, stats, measure, admit, release, rebuild, full };
})();
