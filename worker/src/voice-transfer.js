// Move existing WebRTC sessions only after a validated public departure and
// the next revision of the same private socket lease. No browser-supplied SFU
// identifiers. A failed or ambiguous transfer retires the sessions.
import { multiplayerRuntime } from "./multiplayer-runtime.js";
import { voiceLinked, audienceRoom } from "./protocol.js";

const PREFIX = "voiceTransit:", LIFE = 6000;
export const enabled = room => multiplayerRuntime(room.env) && room.env.VOICE_TRANSFER === "1" &&
  room.env.SITE_VOICE === "1" && room.env.MOVEMENT_HOST === "partitioned" && room.env.DESTINATION_ADMISSION === "1" &&
  !!room.sfu && !!room.socketHome && !!room.siteBridge() && !room.copy;
const elsewhere = (room, p) => p.call || room.onChatStage(p.id) || audienceRoom.elsewhere(room, p.id);
const refs = v => ({ pub: v.pub || null, sub: v.sub });
const journal = (room, key, v) => room.ctx.storage.put(key, refs(v));

async function discard(room, key, v) {
  await Promise.all([v.pub, v.sub].filter(Boolean).map(session => room.queueClose(session, [], true, true)));
  await room.ctx.storage.delete(key);
}

// A cold instance cannot reconstruct a live offer. Even a switch to drain
// must inspect and retire any interrupted handoff before reusing a session.
export async function recoverTransfers(room) {
  if (!room.sfu) return;
  for (;;) {
    const rows = await room.ctx.storage.list({ prefix: PREFIX, limit: 32 });
    for (const [key, v] of rows) await discard(room, key, v);
    if (rows.size < 32) return;
  }
}

async function bounded(task) {
  let timer;
  try {
    return await Promise.race([Promise.resolve(task).then(value => {
      value?.[Symbol.dispose]?.();
      return value;
    }), new Promise(resolve => { timer = setTimeout(() => resolve(null), 1200); })]);
  } catch { return null; }
  finally { clearTimeout(timer); }
}

export function cancelTransfer(room, id) {
  const item = room.voiceTransfers?.get(id);
  if (!item) return;
  room.voiceTransfers.delete(id);
  room.voiceBridge?.forgetMove(id, true);
  clearTimeout(item.timer);
  return discard(room, item.key, item.voice);
}

export function reserveTransfer(room, p, arrival, destination) {
  if (!enabled(room) || !arrival || p.nextArrival !== arrival || !destination || destination === room.ctx.id.name ||
      destination === "island-hq" || room.ctx.id.name === "island-hq" ||
      destination === "dsb-studio" || room.ctx.id.name === "dsb-studio" || elsewhere(room, p) ||
      !p.seat || p.seat.source !== room.ctx.id.name || p.seat.until <= Date.now()) return;
  const v = p.voice;
  if (!v.sub || !v.carry || v.passive || p.voiceBusy || p.receiverOffer || v.answerPending || v.pending ||
      v.pub && (!v.track || !v.pubMid) || room.cleanupJobs?.some(j => j.session === v.sub || j.session === v.pub)) return;
  const transfers = room.voiceTransfers ||= new Map();
  if (transfers.has(p.id) || transfers.size >= room.capacity) return;
  const keep = [], drop = [];
  for (const [mid, id] of Object.entries(v.mids || {})) {
    const gen = !p.linksPaused && voiceLinked(room.audibleLinks || room.links, p.id, id) && room.voiceSource(id)?.gen;
    const owner = room.players.has(id) ? room.ctx.id.name : room.roster.voices().get(id)?.source;
    if (gen > 0 && owner) keep.push({ mid, id, gen, owner });
    else drop.push(mid);
  }
  const key = PREFIX + crypto.randomUUID();
  const voice = { ...refs(v), pubMid: v.pubMid, track: v.track, gen: v.gen, delta: true, carry: true, mids: {}, reopened: {} };
  for (const row of keep) {
    voice.mids[row.mid] = row.id;
    if (v.reopened?.[row.id]) voice.reopened[row.id] = v.reopened[row.id];
  }
  const item = { key, arrival, destination, seat: p.seat.key, revision: p.seat.revision + 1,
    voice, keep, muted: !!p.muted, until: Date.now() + LIFE };
  // Detach synchronously before drop(). Its normal retirement removes the
  // old Room's wide-receiver checkpoint, never the moving provider sessions.
  const saved = journal(room, key, voice);
  room.voiceBridge?.holdSpeaker(p, destination, item);
  p.voice = { pub: null, sub: null, mids: {}, gen: v.gen, wide: v.wide };
  transfers.set(p.id, item);
  const id = p.id;
  item.timer = setTimeout(() => {
    if (transfers.get(id) === item) room.background(cancelTransfer(room, id));
  }, LIFE);
  item.ready = Promise.all([saved, room.scheduleAlarm(), drop.length && room.queueClose(v.sub, drop)]).then(() =>
    !room.cleanupJobs?.some(j => j.session === v.sub || j.session === v.pub), () => false);
}

export async function claimTransfer(room, id, arrival, destination, key, revision) {
  const row = room.voiceTransfers?.get(id);
  if (!row || !enabled(room) || row.claimed || row.arrival !== arrival || row.destination !== destination ||
      row.seat !== key || row.revision !== revision || row.until <= Date.now()) return null;
  row.claimed = crypto.randomUUID();
  if (!await row.ready || room.voiceTransfers.get(id) !== row || row.until <= Date.now()) return null;
  return { ticket: row.claimed, until: row.until, voice: row.voice, muted: row.muted, keep: row.keep };
}

export async function finishTransfer(room, id, ticket) {
  const row = room.voiceTransfers?.get(id);
  if (!row || !ticket || ticket !== row.claimed || row.until <= Date.now() || !enabled(room)) return false;
  room.voiceTransfers.delete(id);
  clearTimeout(row.timer);
  await room.ctx.storage.delete(row.key);
  row.finished = true;
  return true;
}

export async function acceptTransfer(room, p, arrival, source) {
  if (!enabled(room) || !arrival || !source || !p.seat || room.ctx.id.name === "dsb-studio" ||
      source === "island-hq" || room.ctx.id.name === "island-hq") return;
  const seat = p.seat, ws = p.ws, name = room.ctx.id.name;
  const live = () => room.players.get(p.id) === p && p.ws === ws && !p.held && !p.travel && !elsewhere(room, p) &&
    p.seat === seat && seat.source === name && seat.until > Date.now() && !p.voice.sub && !p.voice.pub;
  if (!live()) return;
  const from = room.env.ROOM.getByName(source);
  const claim = await bounded(from.claimVoiceTransfer(p.id, arrival, name, seat.key, seat.revision));
  if (!claim || !live()) return;
  const key = PREFIX + crypto.randomUUID(), v = claim.voice, remote = new Map();
  // Before acknowledging the old owner, journal a recovery reference here.
  await journal(room, key, v);
  let adopted = false;
  try {
    if (!live() || !await bounded(from.finishVoiceTransfer(p.id, claim.ticket))) return;
    // Both floors read the Commons links before admission. Only wait for
    // a listener count without a receive MID if a mutual link exists.
    if (!claim.keep.length && v.pub && (room.casino || room.aquarium) && !p.linksPaused) {
      for (const id of room.links.get(p.id) || []) if (voiceLinked(room.audibleLinks || room.links, p.id, id)) {
        await room.siteBridge().prepareTransfer(p);
        break;
      }
    }
    if (claim.keep.length) {
      if (p.linksPaused || !await room.siteBridge().prepareTransfer(p) || !live() || p.linksPaused) return;
      const sources = new Map();
      for (const row of claim.keep) {
        const route = room.roster.voices().get(row.id);
        if (route?.paused || route?.gen !== row.gen || route.source !== row.owner) return;
        if (!sources.has(route.source)) sources.set(route.source, []);
        sources.get(route.source).push(row);
        if (route.source !== name) remote.set(row.id, row);
      }
      // Roster entries are hints. Verify actual publications with their
      // owners, and verify consent with the sole writer after the last await.
      const verified = await Promise.all([...sources].map(async ([owner, rows]) => {
        const versions = owner === name ? room.siteVersions() : await bounded(room.env.ROOM.getByName(owner).siteVersions());
        const live = new Map(versions?.filter(row => !row.paused).map(row => [row.id, row.gen]));
        return rows.every(row => live.get(row.id) === row.gen);
      }));
      if (!verified.every(Boolean)) return;
      const view = await bounded(room.env.ROOM.getByName("island").linkViewOf(p.id, true));
      for (const [owner, rows] of sources) for (const row of rows) {
        const route = room.roster.voices().get(row.id);
        if (!view?.linked.includes(row.id) || route?.paused || route?.source !== owner || route.gen !== row.gen) return;
      }
    }
    if (!live() || Date.now() >= claim.until ||
        claim.keep.length && (p.linksPaused || room.roster.voices().get(p.id)?.source !== name)) return;
    p.voice = v;
    p.muted = claim.muted;
    p.voiceTransferred = true;
    p.sent = null;
    room.siteBridge().allocated(p, claim.keep, remote);
    room.saveAttachment(p);
    adopted = true;
  } finally {
    if (adopted) await room.ctx.storage.delete(key);
    else await discard(room, key, v);
  }
}
