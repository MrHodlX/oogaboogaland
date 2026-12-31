// The live floor directory routes cabinet pixels or moving parts to nearby machines.
// No named viewer seats and no player-camera subscriptions.
import "../../../src/js/arcade-program.js";

const program = globalThis.BL.arcadeProgram;
const lease = 12000;

// Only a small, single baseline JPEG from the playfield encoder. Reject metadata other than
// JFIF, other image types, oversize dimensions, additional scans and trailing payloads.
const picture = data => {
  if (typeof data !== "string" || data.length > program.maxBytes * 4 / 3 || data.length % 4 || !data.startsWith("/9j/")) return false;
  let bytes;
  try { bytes = atob(data); } catch { return false; }
  const byte = i => bytes.charCodeAt(i), word = i => byte(i) * 256 + byte(i + 1);
  let frame = false;
  for (let i = 2; i < bytes.length - 3;) {
    if (byte(i++) !== 255) return false;
    const code = byte(i++), n = word(i);
    if (n < 2 || i + n >= bytes.length) return false;
    if (code === 192) {
      if (frame || n !== 17 || byte(i + 2) !== 8 || byte(i + 7) !== 3) return false;
      const h = word(i + 3), w = word(i + 5);
      if (!w || !h || w > 480 || h > 480 || w * h > 480 * 270) return false;
      frame = true;
    } else if (code === 218) {
      if (!frame || n !== 12) return false;
      for (let j = i + n; j < bytes.length - 2; j++) {
        if (byte(j) !== 255) continue;
        const b = byte(++j);
        if (b !== 0 && (b < 208 || b > 215)) return false;
      }
      return word(bytes.length - 2) === 0xffd9;
    } else if (code === 224) {
      if (n !== 16 || bytes.slice(i + 2, i + 7) !== "JFIF\0") return false;
    } else if (code !== 219 && code !== 196 && code !== 221) return false;
    i += n;
  }
  return false;
};

const parse = m => {
  if (!m || typeof m !== "object") return null;
  if (m.t === "play" && program.byId.has(m.game) && Number.isInteger(m.slot) &&
      m.slot >= 0 && m.slot < program.byId.get(m.game).copies) return { t: "play", game: m.game, slot: m.slot };
  if (m.t === "glass" && Array.isArray(m.runs) && m.runs.length <= program.displays &&
      m.runs.every(n => Number.isSafeInteger(n) && n > 0)) return { t: "glass", runs: m.runs };
  if (m.t === "stop") return { t: "stop" };
  if (m.t === "pieces" && Number.isSafeInteger(m.run) && program.validPieces(m.pieces))
    return { t: "pieces", run: m.run, pieces: m.pieces };
  if (m.t === "picture" && typeof m.data === "string" && Number.isSafeInteger(m.run) &&
      Number.isSafeInteger(m.score) && m.score >= -1 && m.score <= 1e10) {
    return { t: "picture", run: m.run, score: m.score, data: m.data };
  }
  return null;
};

const create = () => {
  const shows = new Map();
  let serial = 0;
  const glass = (id, runs, now) => {
    // A visitor turning around changes only the affected players' counts.
    // The public list stays the same, even when a whole row comes into view.
    let recipients = null;
    for (const s of shows.values()) {
      const wants = !!s.feed && id !== s.id && s.until > now && runs.includes(s.run);
      if (wants === s.glass.has(id)) continue;
      if (wants) s.glass.add(id);
      else s.glass.delete(id);
      (recipients ||= []).push(s.id);
    }
    return recipients && { recipients };
  };
  const message = (p, m, now) => {
    if (m.t === "glass") return glass(p.id, m.runs, now);
    const show = shows.get(p.id);
    if (m.t === "stop") return shows.delete(p.id);
    if (m.t === "play") {
      if (show && show.game === m.game && show.slot === m.slot) { show.until = now + lease; return false; }
      shows.delete(p.id);
      shows.set(p.id, { id: p.id, name: p.display || p.login, game: m.game, slot: m.slot,
        run: ++serial, feed: program.byId.get(m.game).feed, glass: new Set(), until: now + lease });
      return true;
    }
    if (show && show.run === m.run && show.until > now && show.glass.size && show.feed === m.t &&
        (m.t === "pieces" || picture(m.data))) {
      show.until = now + lease;
      return { relay: m, recipients: show.glass };
    }
    return false;
  };
  const stateFor = p => {
    const list = [];
    for (const s of shows.values()) list.push({ id: s.id, game: s.game, name: s.name, slot: s.slot, run: s.run });
    return { list, screens: shows.get(p.id)?.glass.size || 0 };
  };
  return {
    join: () => false,
    leave(p) { const removed = glass(p.id, [], 0); return shows.delete(p.id) || !!removed; },
    message, stateFor,
    running: () => shows.size > 0,
    step(now) {
      let changed = false;
      for (const s of shows.values()) if (s.until <= now) changed = shows.delete(s.id) || changed;
      return changed;
    },
    motion: () => false, save: () => null, restore() {}
  };
};

export const arcadeLive = {
  id: program.kind, version: 1, venues: [program.venue], tickMs: 2000, stateEvery: 5,
  limits: { sockets: 128, chars: program.maxBytes * 4 / 3 + 2048 },
  buckets: { controls: { rate: 3, burst: 6 }, pictures: { rate: 10, burst: 3 }, displays: { rate: 4, burst: 4 } },
  bucketOf: t => t === "picture" || t === "pieces" ? "pictures" : t === "glass" ? "displays" : "controls", parse, create
};
