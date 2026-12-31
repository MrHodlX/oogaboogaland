// Hosted chat owns the stage. Only the canonical island keeps its chat ID.
// Resolve the current authenticated socket lease privately. A stale directory
// or a newer callback may invalidate a reply even after a successful lookup.
import { multiplayerRuntime } from "./multiplayer-runtime.js";
import { callOn } from "./protocol.js";
import { cancelTransfer } from "./voice-transfer.js";

export const splitStage = room => multiplayerRuntime(room.env) && room.env.SITE_VOICE === "1" &&
  (room.env.MOVEMENT_HOST === "partitioned" || room.env.MOVEMENT_HOST === "drain") && callOn(room.env);

async function within(call, ms = 750) {
  let timer;
  try {
    const result = Promise.resolve().then(call).then(value => { value?.[Symbol.dispose]?.(); return value; });
    return await Promise.race([result, new Promise(resolve => { timer = setTimeout(() => resolve(null), ms); })]);
  } catch { return null; }
  finally { clearTimeout(timer); }
}

export async function relayStage(room, id) {
  const route = await within(() => room.env.MOVEMENT_CONTROL.command({ op: "socketLookup", id }));
  if (!route?.ok) return { ok: route?.code === "stale" };
  const source = route.source;
  if (source !== "island:" + route.home && !["emberden-aquarium", "emberden-casino", "timechain-sphere", "dsb-studio", "arcade", "island-hq"].includes(source))
    return { ok: false };
  // Only invalidate. The receiving Room must prove its current lease before
  // obtaining even the boolean. A failure leaves the Audience's retry armed.
  const ok = await within(() => room.env.ROOM.getByName(source).stageChanged(id), 2600);
  return { ok: ok === true };
}

export async function stageFor(room, id, owner, seat, take) {
  if (!splitStage(room) || room.ctx.id.name !== "island" || !seat || seat.id !== id || seat.source !== owner) return null;
  const lease = await within(() => room.env.MOVEMENT_CONTROL.command({
    op: "socketVerify", id, key: seat.key, home: seat.home
  }));
  if (!lease?.ok || lease.source !== owner || lease.revision !== seat.revision || !(lease.expiresAt > Date.now())) return null;
  const chat = room.chatVoices.get(id);
  if (chat && take) {
    const reply = await within(() => room.env.AUDIENCE.getByName("chat:" + chat).yieldVoice("gh:" + id));
    if (!reply?.ok) return null;
    if (room.chatVoices.get(id) === chat) {
      room.chatVoices.delete(id);
      room.keepChatVoices();
    }
  }
  return { active: room.chatVoices.has(id) };
}

export async function refreshStage(room, p, seat = p.seat, notify = false, take = false) {
  if (!room.socketHome || !splitStage(room)) return true;
  const socket = p.ws, revision = p.stageRead = (p.stageRead || 0) + 1;
  const current = () => room.players.get(p.id) === p && p.ws === socket && revision === p.stageRead;
  const reply = await within(() => room.env.ROOM.getByName("island").stageFor(p.id, room.ctx.id.name, seat, take), 1800);
  if (!current()) return false;
  // A resume is entitled to its verified replacement seat, not the old
  // socket's revision. No in-flight stage reply can revive a departed voice.
  const verified = typeof reply?.active === "boolean" && seat?.until > Date.now() &&
    seat.source === room.ctx.id.name && (p.held || p.seat === seat);
  p.stageUnknown = !verified;
  p.stageActive = verified && reply.active;
  const stop = p.stageActive || p.stageUnknown;
  if (stop && room.voiceTransfers?.has(p.id)) await cancelTransfer(room, p.id);
  if (!current()) return false;
  if (stop && (p.voice.pub || p.voice.sub || p.voiceBusy)) {
    await room.clearVoice(p);
    if (!current()) return false;
    p.muted = false;
    room.saveAttachment(p);
    if (notify && !p.held && verified) room.send(p.ws, { t: "voice-moved" });
    room.broadcast({ t: "vstate", id: p.id, voice: false, muted: false }, p.ws);
    room.updateVoice();
  }
  if (notify && !p.held) room.siteBridge()?.observe(p);
  if (verified && notify && !p.held) {
    if (!p.call) room.send(p.ws, { t: "voice-elsewhere", on: p.stageActive });
    room.broadcast({ t: "call", id: p.id, on: room.inCall(p) });
  }
  return verified;
}
