// Voice and Go Live share an opaque session. Each trusted sender enforces its own
// window even if the chat sleeps. Only offline fixtures provide these senders.
import { createHostingMeter } from "./ooga-plus-hosting.js";
import { createOogaPlusAccess } from "./ooga-plus-access.js";
import { accountRoom, openVenues, splitIsland } from "./socket-home.js";

const voice = "chat.host", video = "stream.host";
const access = createOogaPlusAccess({ version: 1, enabled: [voice, video], clock: () => Date.now() });
const context = { eligible: true, capacity: true };
const meterFor = (action, rule) => createHostingMeter({ version: 1, limits: { [action]: rule } });
const senderFor = (env, action) => action === voice ? env.VOICE_HOSTING : env.STREAM_HOSTING;
const enabled = (env, action) => env.OOGA_PLUS_CHAT === "1" && !!env.VOICE_HOSTING &&
  (action === voice || env.OOGA_PLUS_LIVE === "1" && !!env.STREAM_HOSTING);
export const meteredLive = env => enabled(env, video);
const unavailable = { ok: false, code: "unavailable", retryable: true };
const refused = (state, action) => state === "deny" ? { ok: false, code: "capability_required" }
  : state === "exhausted" ? { ok: false, code: action === video ? "stream_exhausted" : "voice_exhausted" }
  : state === "full" ? { ok: false, code: action === video ? "streams_full" : "chats_full", retryable: true } : unavailable;

// Only a live publisher can keep its lease through a crossing. A missing
// owner may mean a socket transfer. Never issue new media on that result.
export const gameplayView = async (env, id, live = false) => {
  try {
    const room = await accountRoom(env, id);
    if (!room) return null;
    const ready = await env.ROOM.getByName(room).broadcastReady(id, live);
    if (ready !== null || splitIsland(env)) return ready;
    // Without a seat directory, a destination can own the socket itself.
    for (const name of ["emberden-aquarium", ...openVenues(env)]) {
      const there = await env.ROOM.getByName(name).broadcastReady(id, live);
      if (there !== null) return there;
    }
  } catch { /* Refuse new media. Live renewals can retry until the hard stop. */ }
  return null;
};

const meter = createHostingMeter({ clock: () => Date.now() });
export const releaseMedia = (env, budget) => meter.close(env.DB, budget).catch(() => false);

// Only the directory calls this, inside its rate limit. An upgrade inherits the
// existing session from Audience and never reserves voice a second time.
export const offerMedia = async (env, id, entry, existing) => {
  const live = entry.zone === "live";
  if (live && (!meteredLive(env) || existing && existing.stopAt <= Date.now())) return unavailable;
  if (live && await gameplayView(env, id) !== true) return { ok: false, code: "gameplay_required" };
  const session = existing ? existing.session : crypto.randomUUID();
  const requests = [], result = { ok: true };
  let confirmed = true;
  for (const action of !live ? [voice] : existing ? [video] : [voice, video]) {
    const rule = await senderFor(env, action).limits(), meter = meterFor(action, rule);
    const ctx = { ...context, viewers: rule.viewers };
    const ticket = await meter.preview(env, { id, action, session }, ctx);
    if (ticket.state !== "preview") return refused(ticket.state, action);
    const { ms, bytes, resetAt, low } = ticket;
    const streaming = action === video;
    if ((streaming ? entry.streamReset : entry.voiceReset) !== resetAt) confirmed = false;
    requests.push({ action, meter, ticket, ctx, allowance: { ms, bytes, resetAt, low } });
  }
  if (!confirmed) {
    const allowance = requests.at(-1).allowance;
    if (live && !existing) allowance.voice = requests[0].allowance;
    return { ok: true, allowance };
  }
  // No sender is active yet. Undo the first hold if the last stream slot was taken.
  for (const { action, meter, ticket, ctx } of requests) {
    const budget = await meter.reserve(env, ticket, ctx);
    if (budget.state !== "reserved") {
      if (result.voice) await releaseMedia(env, result.voice);
      return refused(budget.state, action);
    }
    result[action === voice ? "voice" : "video"] = budget;
  }
  return result;
};

export const stillEligible = async (env, budget, live = false) => {
  if (!enabled(env, budget.action) || budget.stopAt <= Date.now()) return false;
  const { state } = await access(env, budget.id, budget.action, context);
  if (state !== "allow") return live && state === "retry" && budget.stopAt > Date.now() ? null : false;
  const ready = budget.action === voice || await gameplayView(env, budget.id, live);
  if (budget.stopAt <= Date.now()) return false;
  return live && ready === null ? null : ready === true;
};

// Leave enough time to seal the current counters before the sender's hard stop.
// Never replace the payer or the opaque session on a reconnect or change of host.
export const activateMedia = async (env, budget) => {
  const { session, lease, viewers, bytes, stopAt } = budget;
  budget.renewAt = stopAt - Date.now() > 6000 ? stopAt - 5000 : stopAt;
  return enabled(env, budget.action) && stopAt > Date.now() &&
    await senderFor(env, budget.action).activate({ session, lease, viewers, bytes, stopAt }) === true && stopAt > Date.now();
};

// finish stops this lease at the sender and returns its final cumulative delivery.
// An absent or inconsistent report cannot extend a chat or mint a replacement.
export const finishMedia = async (env, budget, renew, videoActive = false) => {
  try {
    const sender = senderFor(env, budget.action);
    const { ms, bytes } = await sender.finish(budget.session, budget.lease);
    let final = !renew || !enabled(env, budget.action) || Date.now() >= budget.stopAt;
    if (ms !== 0 || bytes !== 0) {
      // A lost acknowledgement may follow a committed debit. Retry the same sealed
      // totals once, using only the meter's final reporting grace past the deadline.
      let recorded;
      try { recorded = await meter.deliver(env.DB, budget, ms, bytes, final); }
      catch {
        final = final || Date.now() >= budget.stopAt;
        recorded = await meter.deliver(env.DB, budget, ms, bytes, final);
      }
      if (!recorded) return null;
      if (budget.action === video) budget.delivered = true;
    }
    if (!final) {
      const rule = await sender.limits();
      const next = await meterFor(budget.action, rule).reserve(env, budget, { ...context, videoActive, viewers: rule.viewers });
      if (next.state === "reserved") {
        if (await activateMedia(env, next)) return next;
        await releaseMedia(env, next);
        return null;
      }
    }
    await releaseMedia(env, budget);
  } catch { /* With no confirmation, keep the reservation until its hard stop. */ }
  return null;
};
