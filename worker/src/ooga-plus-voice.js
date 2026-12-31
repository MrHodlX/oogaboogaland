// Voice Only pilot. The private sender must enforce each window even if the chat object
// sleeps. Only offline fixtures supply it. Directory and audience IDs never reach the sender.
import { createHostingMeter } from "./ooga-plus-hosting.js";
import { createOogaPlusAccess } from "./ooga-plus-access.js";

const action = "chat.host";
const access = createOogaPlusAccess({ version: 1, enabled: [action], clock: () => Date.now() });
const context = { eligible: true, capacity: true };
const meterFor = rule => createHostingMeter({ version: 1, limits: { [action]: rule } });
const unavailable = { ok: false, code: "unavailable", retryable: true };
const refused = state => state === "deny" ? { ok: false, code: "capability_required" }
  : state === "exhausted" ? { ok: false, code: "voice_exhausted" }
  : state === "full" ? { ok: false, code: "chats_full", retryable: true } : unavailable;

// Run inside the directory's rate limit. A first press quotes the remaining allowance.
// The reset echoed by the second press only acknowledges the quote. Check everything again.
export const offerVoice = async (env, id, reset) => {
  const sender = env.VOICE_HOSTING;
  const rule = await sender.limits(), meter = meterFor(rule);
  const key = { id, action, session: crypto.randomUUID() };
  const ctx = { ...context, viewers: rule.viewers };
  const ticket = await meter.preview(env, key, ctx);
  if (ticket.state !== "preview") return refused(ticket.state);
  const { ms, bytes, resetAt, low } = ticket;
  if (reset !== resetAt) return { ok: true, allowance: { ms, bytes, resetAt, low } };
  const voice = await meter.reserve(env, ticket, ctx);
  return voice.state === "reserved" ? { ok: true, voice } : refused(voice.state);
};

export const stillEligible = async (env, voice) => env.OOGA_PLUS_CHAT === "1" && !!env.VOICE_HOSTING &&
  voice.stopAt > Date.now() && (await access(env, voice.id, action, context)).state === "allow" &&
  voice.stopAt > Date.now();

// Leave enough time to seal the current counters before the sender's hard stop.
// Never replace the payer or the opaque session on a reconnect or change of host.
export const activateVoice = async (env, voice) => {
  const { session, lease, viewers, bytes, stopAt } = voice;
  voice.renewAt = stopAt - Date.now() > 6000 ? stopAt - 5000 : stopAt;
  return env.OOGA_PLUS_CHAT === "1" && stopAt > Date.now() &&
    await env.VOICE_HOSTING.activate({ session, lease, viewers, bytes, stopAt }) === true && stopAt > Date.now();
};

const meter = createHostingMeter({ clock: () => Date.now() });
export const releaseVoice = (env, voice) => meter.close(env.DB, voice).catch(() => false);

// finish stops this lease at the sender and returns its final cumulative delivery.
// An absent or inconsistent report cannot extend a chat or mint a replacement.
export const finishVoice = async (env, voice, renew) => {
  try {
    const { ms, bytes } = await env.VOICE_HOSTING.finish(voice.session, voice.lease);
    let final = !renew || env.OOGA_PLUS_CHAT !== "1" || Date.now() >= voice.stopAt;
    if (ms !== 0 || bytes !== 0) {
      // A lost acknowledgement may follow a committed debit. Retry the same sealed
      // totals once, using only the meter's final reporting grace past the deadline.
      let recorded;
      try { recorded = await meter.deliver(env.DB, voice, ms, bytes, final); }
      catch {
        final = final || Date.now() >= voice.stopAt;
        recorded = await meter.deliver(env.DB, voice, ms, bytes, final);
      }
      if (!recorded) return null;
    }
    if (!final) {
      const rule = await env.VOICE_HOSTING.limits();
      const next = await meterFor(rule).reserve(env, voice, { ...context, viewers: rule.viewers });
      if (next.state === "reserved") {
        if (await activateVoice(env, next)) return next;
        await releaseVoice(env, next);
        return null;
      }
    }
    await releaseVoice(env, voice);
  } catch { /* With no confirmation, keep the reservation until its hard stop. */ }
  return null;
};
