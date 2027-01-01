// The live hosted chats (docs/ooga-chat-hosts.md): one Durable Object, `ChatDirectory`, named `chats`, that lists every
// chat a host has started and not ended, and remembers which chat each account last took the stage in, so an account
// speaks in one chat at a time. Each chat is its own Audience object (`chat:<id>`, audience.js), which tells this one when
// it opens, how many speak and listen in it as that changes, and when it ends. Nothing runs on a timer: the directory
// only answers. It stores its list, so a woken object lists the same chats.
// `startChat` is the one way a chat begins, shared by the island's route and the bridge (chats.js): the title through
// the island's own chat policy, a free place in the directory (at most CHATS_MAX, one a host, a start a host every
// START_GAP_MS), then the chat's own object opened. A chat that cannot open is taken back out of the list.
// The pilots quote separate voice and gameplay allowances and remember the starter across changes of host.

import { DurableObject } from "cloudflare:workers";
import { CHAT_ID, CHAT_TITLE_MAX, chatName, DIRECTORY_NAME, isChatLand, restoredMode } from "./audience.js";
import { ID } from "./audience-model.js";
import { hostAccess } from "./chat-host-roster.js";
import { offerMedia, releaseMedia } from "./ooga-plus-voice.js";
import "../../src/js/chat-policy.js";

export const { CHATS_MAX } = globalThis.BL.chatPolicy;
export const STREAMS_MAX = 2;
export const START_GAP_MS = 5 * 60 * 1000;
const STARTS_KEPT = 256;
const WINDOW_MS = 60000, PER_ACCOUNT = 4, LOOKUPS = 60;
const streamsFull = (chats) => {
  let live = 0;
  for (const c of chats.values()) if (c.zone === "live" && ++live >= STREAMS_MAX) return true;
  return false;
};

const refuse = (code, extra = {}) => ({ ok: false, code, ...extra });
const count = (n) => Number.isSafeInteger(n) && n >= 0 ? n : 0;
const hostInfo = (info) => info && typeof info.login === "string" && /^[\w.-]{1,39}$/.test(info.login)
  ? { login: info.login, display: String(info.display || info.login).slice(0, 50), character: typeof info.character === "string" && /^[\w.-]{1,40}$/.test(info.character) ? info.character : null }
  : null;

/** A title as the island's chat policy reads it, trimmed, at most CHAT_TITLE_MAX characters; null when refused. */
export const chatTitle = (value) => {
  const P = globalThis.BL.chatPolicy;
  if (P.error(value)) return null;
  const title = P.text(value);
  return title.length <= CHAT_TITLE_MAX ? title : null;
};

/** A new chat id: 16 characters of base64url, from 12 random bytes. */
export const newChatId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))).replaceAll("+", "-").replaceAll("/", "_");

export class ChatDirectory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.checking = new Set();
    this.chats = new Map();
    this.starts = new Map();
    this.voices = new Map();
    ctx.blockConcurrencyWhile(async () => {
      this.chats = new Map((await ctx.storage.get("chats")) || []);
      for (const chat of this.chats.values()) chat.zone = restoredMode(chat.zone);
      this.attempts = (await ctx.storage.get("attempts")) || [];
      if (await ctx.storage.get("members") !== undefined) await ctx.storage.delete("members");
      this.starts = new Map((await ctx.storage.get("starts")) || []);
      this.voices = new Map((await ctx.storage.get("voices")) || []);
    });
  }

  async keep() {
    await this.ctx.storage.put({ chats: [...this.chats], starts: [...this.starts], voices: [...this.voices] });
  }

  // Both apps use the validated session's numeric GitHub ID. Read the latest decision for each new start.
  async authorize(host, entry, existing = null) {
    const id = Number(host.slice(3));
    if (!Number.isSafeInteger(id) || id <= 0 || host !== "gh:" + id) return refuse("capability_required");
    if (this.checking.has(id) || this.checking.size >= 32) return refuse("rate_limited", { retryable: true });
    // Bound D1 reads across both entry points, including failed attempts and directory wakes.
    const at = Date.now();
    this.attempts = this.attempts.filter(([, when]) => at - when < WINDOW_MS);
    if (this.attempts.length >= LOOKUPS || this.attempts.filter(([who]) => who === id).length >= PER_ACCOUNT)
      return refuse("rate_limited", { retryable: true, retryAfter: WINDOW_MS / 1000 });
    this.attempts.push([id, at]);
    this.checking.add(id);
    try {
      await this.ctx.storage.put("attempts", this.attempts);
      if (entry?.zone === "live" && this.env.OOGA_PLUS_LIVE === "1")
        return await offerMedia(this.env, id, entry, existing);
      // A Chat-only principal without an island player retains the private roster path.
      if (entry?.zone === "none" && this.env.OOGA_PLUS_CHAT === "1" && this.env.VOICE_HOSTING) {
        const player = await this.env.DB.prepare("SELECT 1 FROM players WHERE id = ?").bind(id).first();
        if (player) return await offerMedia(this.env, id, entry);
        if (!entry.bridge) return refuse("capability_required");
      }
      const allowed = await hostAccess(this.env.DB, id, Date.now());
      if (allowed === null) return refuse("unavailable", { retryable: true });
      return allowed === 1 ? null : refuse("capability_required");
    } catch {
      return refuse("unavailable", { retryable: true });
    } finally { this.checking.delete(id); }
  }

  /** Room for a new chat: `{ id, title, zone, host, hostInfo, open }`, already checked by `startChat`. */
  async start(entry, now = Date.now()) {
    if (!entry || !CHAT_ID.test(entry.id) || !isChatLand(entry.zone) || !ID.test(entry.host) || typeof entry.title !== "string") return refuse("malformed");
    const info = hostInfo(entry.hostInfo);
    if (!info) return refuse("malformed");
    // Check again after D1 answers. Another account may have claimed the last stream meanwhile.
    const unavailable = () => {
      for (const c of this.chats.values()) if (c.host === entry.host || c.starter === entry.host) return refuse("already_hosting");
      if (entry.zone === "live" && streamsFull(this.chats)) return refuse("streams_full");
      if (this.chats.size >= CHATS_MAX) return refuse("chats_full", { retryable: true });
      const last = this.starts.get(entry.host) || 0;
      if (now - last < START_GAP_MS) return refuse("rate_limited", { retryable: true, retryAfter: Math.ceil((last + START_GAP_MS - now) / 1000) });
    };
    const decision = unavailable() || await this.authorize(entry.host, entry);
    if (decision && !decision.voice) return decision;
    const voice = decision?.voice, denied = unavailable();
    if (denied) {
      if (voice) await releaseMedia(this.env, voice);
      if (decision?.video) await releaseMedia(this.env, decision.video);
      return denied;
    }
    this.starts.set(entry.host, now);
    for (const [id, at] of this.starts) if (now - at >= START_GAP_MS || this.starts.size > STARTS_KEPT) this.starts.delete(id);
    this.chats.set(entry.id, { id: entry.id, title: entry.title, zone: entry.zone, host: entry.host, hostInfo: info, open: entry.open === true, startedAt: now, speakers: 0, listeners: 0 });
    if (voice) this.chats.get(entry.id).starter = entry.host;
    await this.keep();
    return decision || { ok: true };
  }

  // An existing chat needs a stream slot, never a new chat or another start cooldown.
  async reserveLive(id, host, voice, streamReset) {
    const chat = this.chats.get(id);
    const check = () => {
      if (!chat || this.chats.get(id) !== chat || chat.host !== host) return refuse("host_required");
      if (chat.zone !== "none") return refuse("already_connected");
      if (streamsFull(this.chats)) return refuse("streams_full");
    };
    // A role handover cannot authorize use of another account's allowance.
    // An existing session has one payer across both actions.
    if (this.env.OOGA_PLUS_LIVE === "1") {
      if (!voice) return refuse("unavailable");
      if (host !== "gh:" + voice.id) return refuse("starter_required");
    }
    const decision = check() || await this.authorize(host, { zone: "live", streamReset }, voice);
    if (decision && !decision.video) return decision;
    const denied = check();
    if (denied) {
      if (decision?.video) await releaseMedia(this.env, decision.video);
      return denied;
    }
    chat.zone = "live";
    await this.keep();
    return decision || { ok: true };
  }

  /** A chat's counts and its host now (the host may have changed); a chat not listed is not added back. */
  async update(id, entry) {
    const c = this.chats.get(id);
    if (!c || !entry) return { ok: false };
    if (entry.zone === "none") c.zone = "none";
    c.speakers = count(entry.speakers);
    c.listeners = count(entry.listeners);
    const info = hostInfo(entry.host);
    if (info) c.hostInfo = info;
    if (typeof entry.hostId === "string" && ID.test(entry.hostId)) c.host = entry.hostId;
    c.open = entry.open === true;
    await this.keep();
    return { ok: true };
  }

  async end(id) {
    if (!this.chats.delete(id)) return { ok: true };
    for (const [who, chat] of this.voices) if (chat === id) this.voices.delete(who);
    await this.keep();
    return { ok: true };
  }

  has(id) { return typeof id === "string" && this.chats.has(id); }

  /** Every live chat, the busiest first, then the newest: what the Chats list shows. Never a host's account id. */
  list() {
    return [...this.chats.values()].sort((a, b) => b.speakers + b.listeners - a.speakers - a.listeners || b.startedAt - a.startedAt)
      .map(({ id, title, zone, hostInfo: host, startedAt, speakers, listeners, open }) => ({ id, title, zone, host, startedAt, speakers, listeners, open: open === true }));
  }

  /** An account takes the stage in `chat`: the chat it last spoke in, if another, to end its lease there. */
  async claim(who, chat) {
    if (!ID.test(who) || !this.chats.has(chat)) return null;
    const before = this.voices.get(who) || null;
    if (before === chat) return before;
    this.voices.set(who, chat);
    await this.keep();
    return before && this.chats.has(before) ? before : null;
  }

  async release(who, chat) {
    if (this.voices.get(who) !== chat) return;
    this.voices.delete(who);
    await this.keep();
  }

  /** Every live chat's id, for a principal's revocation to reach each one. */
  ids() { return [...this.chats.keys()]; }
}

/**
 * Start a chat for `host` (`{ id, login, display, character }`, the signed-in account): the title and
 * zone checked, a place in the directory, then the chat's own object opened. `{ ok, allowance }`, `{ ok, chat }` or `{ ok: false, code }`.
 */
export const startChat = async (env, host, body, island = false) => {
  if (!env.CHATS || !env.AUDIENCE) return refuse("unavailable", { retryable: true });
  const title = body && chatTitle(body.title);
  if (!title) return refuse("bad_title");
  // `none`: a chat with no land, Ooga Chat voice alone.
  if (!body || !isChatLand(body.zone) || body.zone === "live" && !island) return refuse("zone_unavailable");
  const id = newChatId();
  const info = { login: host.login, display: host.display || host.login, character: host.character || null };
  const directory = env.CHATS.getByName(DIRECTORY_NAME);
  const entry = { id, title, zone: body.zone, host: host.id, hostInfo: info, open: body.open === true };
  const placed = await directory.start({ ...entry, bridge: !island,
    streamReset: Number.isSafeInteger(body.streamReset) ? body.streamReset : null,
    voiceReset: Number.isSafeInteger(body.voiceReset) ? body.voiceReset : null });
  if (!placed.ok || placed.allowance) return placed;
  let opened;
  try { opened = await env.AUDIENCE.getByName(chatName(id)).open({ ...entry, voice: placed.voice, video: placed.video, linkSpeakers: body.linkSpeakers !== false }); } catch { opened = null; }
  if (!opened || !opened.ok) {
    // An unanswered open could have reached the sender. Keep that window bounded
    // by its deadline. Only an explicit refusal permits immediate reuse.
    if (placed.voice && opened?.ok === false) await releaseMedia(env, placed.voice);
    if (placed.video && opened?.ok === false) await releaseMedia(env, placed.video);
    await directory.end(id);
    return refuse("unavailable", { retryable: true });
  }
  return { ok: true, chat: { id, title, zone: body.zone } };
};

/** A chat's preview (audience.js `preview`), only for a chat the directory lists, so no id makes an object. */
export const previewChat = async (env, id) => {
  if (!env.CHATS || !env.AUDIENCE || !CHAT_ID.test(id) || !(await env.CHATS.getByName(DIRECTORY_NAME).has(id))) return null;
  try { return await env.AUDIENCE.getByName(chatName(id)).preview(); } catch { return null; }
};

export { revokeChats } from "./chat-revoke.js";
