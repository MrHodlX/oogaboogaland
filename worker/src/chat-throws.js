// One hosted Audience owns the cooldowns and decay clocks. Only deadlines survive a wake. A short batch shares
// one socket frame across a volley, with one final meter per target. No throw history goes into a snapshot.
import "../../src/js/chat-throw-policy.js";

const P = globalThis.BL.chatThrowPolicy;
const KEY = "throw:", TARGET = "meter:", BATCH = 64;
export const createThrows = (aud) => {
  const storage = aud.ctx.storage, ready = new Map(), meters = new Map(), pending = [];
  let timer = 0, serial = Date.now() * 1000, rules = P.defaults;
  const settings = () => rules;
  const restore = async () => {
    const saved = await storage.get("throwSettings");
    if (saved) rules = P.read(saved) || P.defaults;
    for (const [k, at] of await storage.list({ prefix: KEY })) ready.set(k.slice(KEY.length), at);
    for (const [k, m] of await storage.list({ prefix: TARGET })) meters.set(k.slice(TARGET.length), m);
  };
  const muted = (id, restoring = false) => meters.get(id)?.mute > (restoring ? 0 : Date.now());
  const snapshot = (id) => ({ at: Date.now(), ready: ready.get(id) || 0, meters: [...meters], serial });
  const flush = () => {
    clearTimeout(timer);
    timer = 0;
    if (!pending.length) return;
    const targets = new Map();
    for (const [, to] of pending) targets.set(to, meters.get(to) || null);
    aud.broadcastChat({ type: "throws", at: Date.now(), serial, hits: pending, meters: [...targets] });
    pending.length = 0;
  };
  // Storage deletes accept at most 128 keys. Never let a late cleanup erase a new cooldown for the same account.
  const remove = (keys) => {
    for (let i = 0; i < keys.length; i += 128) aud.background(storage.delete(keys.slice(i, i + 128)));
  };
  const sweep = (now) => {
    const keys = [];
    for (const [id, at] of ready) if (at <= now) { ready.delete(id); keys.push(KEY + id); }
    for (const [id, m] of meters) if (P.expires(m) <= now) { meters.delete(id); keys.push(TARGET + id); }
    remove(keys);
  };
  const next = (now) => {
    let at = Infinity;
    for (const time of ready.values()) at = Math.min(at, time);
    for (const m of meters.values()) at = Math.min(at, m.mute > now ? m.mute : P.expires(m));
    return at;
  };
  const request = (c, msg) => {
    if (aud.roles.ended || c.zone !== aud.zoneOf() || aud.roles.isRemoved(c.id)) return { ok: false, code: "not_allowed" };
    if (msg.type === "throwSettings") {
      if (aud.roles.host !== c.id) return { ok: false, code: "not_host" };
      const next = P.read(msg, rules);
      if (!next) return { ok: false, code: "malformed" };
      if (P.same(rules, next)) return { ok: true };
      flush();
      rules = next;
      const keys = [];
      for (const [id, m] of meters) if (!m.mute) { meters.delete(id); keys.push(TARGET + id); }
      remove(keys);
      aud.background(storage.put("throwSettings", settings()));
      aud.sendChatInfo();
      return { ok: true };
    }
    const to = msg.to, now = Date.now();
    if (!rules.enabled || to === c.id) return { ok: false, code: "not_allowed" };
    if (typeof to !== "string" || msg.item !== "poop") return { ok: false, code: "malformed" };
    const row = aud.model.zones[c.zone].rows.get(to);
    if (!P.eligible(row) || !aud.present(to) || aud.roles.isRemoved(to)) return { ok: false, code: "not_speaking" };
    const wait = (ready.get(c.id) || 0) - now;
    if (wait > 0) return { ok: false, code: "cooldown", retryAfter: Math.ceil(wait / 1000), retryable: true };
    const old = meters.get(to), m = P.hit(old, rules, now);
    ready.set(c.id, now + rules.gap);
    const write = { [KEY + c.id]: now + rules.gap };
    if (m && old !== m) {
      meters.set(to, m);
      write[TARGET + to] = m;
      if (m.mute) {
        // Withhold the track independently of the microphone, including on a new lease. Never open a mic here.
        aud.media.announce();
        aud.background(aud.media.prune());
      }
    }
    aud.background(storage.put(write));
    pending.push([c.id, to, now]);
    serial++;
    if (pending.length === BATCH) flush();
    else if (!timer) timer = setTimeout(flush, 40);
    return { ok: true };
  };
  const stop = () => {
    clearTimeout(timer);
    pending.length = 0;
    sweep(Infinity);
  };
  return { settings, restore, muted, snapshot, request, flush, sweep, next, stop };
};
