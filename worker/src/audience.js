// Ooga Chat's audience (#665): one Durable Object, `audience`, apart from the island's Room and its 32 players, that
// owns who listens and who speaks in each outdoor zone (`main`, `dsb`). It holds Ooga Chat's sockets, which reach it only
// through the private bridge (ChatBridge.fetch, with the principal the edge wrote from its own session), and hears the
// island's own players from the Room (`world`): who publishes outdoors where, and who is in the island's voice at all.
// The roster itself is audience-model.js; this file is its host: sockets, messages, leases' clocks, persistence, fanout.
//
// One object serves both zones, so one identity's sources and leases are serialized in one place: the island's voice
// always wins over a chat speaker of the same identity, and one identity holds one speaker lease across zones and tabs.
// Sockets hibernate (their state rides their attachments); the epoch, each zone's revision and the island's last word
// are stored, so a woken object carries on from the same revision and clients never resync for a nap. Nothing runs on a
// timer while idle: the alarm is set only for a pending lease's expiry or a connection's re-authentication deadline.
//
// The app's protocol (audience protocol 1, docs/ooga-chat-app.md and docs/ooga-chat-backend.md):
//   page:   { type: "join", zone, protocol: 1 }   { type: "resync", zone }
//           { type: "setRole", requestId, role: "speaker" | "listener", takeover?, replaces? }   { type: "setMic", requestId, muted }
//   server: { type: "snapshot", zone, epoch, revision, participants, you, limits, features }
//           { type: "delta", zone, epoch, base, revision, upsert, remove: [{ id, generation }] }
//           { type: "you", zone, you }   { type: "result", requestId, ok, error?, you? }
// Close codes: 4401 the session ended or needs checking again, 4426 another protocol revision, 4429 full or too many
// tabs, 4400 an unreadable frame. The Room relays the same roster to the island's panel in its own shape (room-audience.js).

import { multiplayerRuntime } from "./multiplayer-runtime.js";
import { rpcValue, splitIsland } from "./socket-home.js";
import { occupiedRooms, worldNames } from "./world-homes.js";
import { rosterReply } from "./room-roster.js";
import { createGameplay } from "./chat-gameplay.js";
import { DurableObject } from "cloudflare:workers";
import { appRow, createAudience, DEFAULT_LIMITS, FANOUT_DEFAULT, ID, isZone, ZONES, zoneReactHz } from "./audience-model.js";
import { decideCapability } from "./chat-capability.js";
import { activateMedia, finishMedia, gameplayView, releaseMedia, stillEligible } from "./ooga-plus-voice.js";
import { contributorForEnv } from "./contributor-access.js";
import { oogatron, readContributorSnapshot } from "./contributor-policy.js";
import { bridgeFeatures } from "./chat-bridge-protocol.js";
import { flooding, floodList, chatMembersRoom } from "./protocol.js";
import { COPY_REVISION, freeCopySeat, SEAT_REVISION } from "./cloud-seats.js";
import "../../src/js/equipment-wardrobe.js";
import "../../src/js/chat-policy.js";
import "../../src/js/emoji-data.js";
import "../../src/js/reaction-policy.js";
import { createThrows } from "./chat-throws.js";
import { CLEANUP_BACKLOG_MAX, createMediaBroker, MEDIA_BODY_MAX } from "./audience-media.js";
import { inspectReporter } from "./inspect-report.js";
import { createRoles, HOST_HOLD_MS, STAGE_HOLD_MS } from "./chat-roles.js";
import { PEOPLE_MAX, STREAM_OVERRIDES_MAX } from "./room-chat-members.js";
// The one directory of live chats (chat-directory.js), named here so neither file imports the other.
export const DIRECTORY_NAME = "chats";
const NO_STANDING = Object.freeze({ rank: "", request: "", askedAt: 0, rankSince: 0 });

export const AUDIENCE_NAME = "audience";
export const AUDIENCE_PROTOCOL = 1;
// A hosted chat (docs/ooga-chat-hosts.md) is this class too, one object a chat, named `chat:<id>`, speaking protocol 2:
// the same roster, leases and media, with roles in place of the capability rule. CHAT_OPS are its host and request
// messages, each with a `requestId`; CHAT_ID is a chat's id.
export const CHAT_PROTOCOL = 2;
export const CHAT_ID = /^[A-Za-z0-9_-]{16}$/;
export const CHAT_TITLE_MAX = 60;
// How soon a word the island room missed (a chat's stage taken or left) is sent again.
export const ISLAND_RETRY_MS = 30 * 1000;
// A chat as the island's Online Oogas shows it (`reportMembers`): its title and counts, reports at least MEMBERS_GAP_MS apart.
export const MEMBERS_GAP_MS = 2000;
const MEMBERS_RETRY_MS = 5000;
// A chat speaker's, host's or co-host's drop shorter than this shows nobody anything; longer, their tile shows them
// reconnecting, in place, while their place is held (audience-model.js, quiet hold).
export const QUIET_MS = 5 * 1000;
// A chat connection that has sent nothing, not even a ping (which the runtime answers without waking the object), for
// SILENT_MS is taken for gone, as its close would have said: a phone put in airplane mode sends no close, and the
// runtime may take minutes to notice. While anyone holds the stage (a lease or a rank) the alarm wakes every SWEEP_MS
// to look. Pages ping every 10 s; SILENT_MS allows for pages from before that still pinging every 30 s, and can come
// down to 25 s once those are gone. A drop noticed later than LATE_MS after the connection was last heard counts from
// then: a host's hold, a held place and the reconnecting mark run from the last ping, not from the moment it was seen.
export const SILENT_MS = 45 * 1000, SWEEP_MS = 15 * 1000, LATE_MS = 20 * 1000;
export const chatName = (id) => `chat:${id}`;
// Hosted chat modes share one roster namespace. Never revive a legacy land on restore.
export const CHAT_LANDS = ["none", "live"];
export const isChatLand = (mode) => CHAT_LANDS.includes(mode);
export const restoredMode = (mode) => mode === "live" ? "live" : "none";
export const rosterZone = () => "main";
const CHAT_CLOUD_SPEAKERS = false;
export const CHAT_OPS = new Set(["streamLinks", "ask", "cancel", "invite", "answer", "decline", "mute", "demote", "cohost", "cohostAnswer", "handover", "remove", "allow", "open", "end"]);
const TARGETED = new Set(["invite", "answer", "mute", "demote", "cohost", "handover", "remove", "allow"]);
export const AUDIENCE_FEATURES = ["roles-v1", "reactions-v1", "hand-emoji-v1"];
// A transient reaction's life on every client (players.js shows the island's for the same time), and the limits on
// sending them: per identity across its tabs (as the island's room has it) and per zone, which bounds any zone's fanout.
export const REACTION_MS = 2600;
export const REACT_HZ = 3, REACT_BURST = 6;
export const FRAME_MAX = 4096;
export const PENDING_MS = 30 * 1000;
// How many of its own earlier connections a page may name in `setRole`'s `replaces`.
export const REPLACES_MAX = 4;
export const REAUTH_MS = 60 * 60 * 1000;
export const CLOSE = { bad: 4400, auth: 4401, removed: 4403, ended: 4404, silent: 4408, replaced: 4409, protocol: 4426, full: 4429, off: 4503 };
const MSG_HZ = 10, MSG_BURST = 20;
const REPLIES_KEPT = 16;
const CONTRIBUTIONS_MS = 10 * 60 * 1000;
// Readiness (#669): the SFU reads `degraded` after this many failures within the window with no success since, and the
// cleanup queue `backlog` once a job has waited this long.
const SFU_FAILS_KEPT = 16, SFU_WINDOW_MS = 5 * 60 * 1000, SFU_DEGRADED = 3, CLEANUP_STUCK_MS = 10 * 60 * 1000;
// An Ooga Chat principal, or an island account joining a chat from the island (`ob_<GitHub id>`, chats.js).
const PRINCIPAL = /^(pr_[A-Za-z0-9_-]{22}|ob_[1-9][0-9]{0,19})$/;
const LOGIN = /^[\w.-]{1,39}$/;
const PATH = /^\/api\/chat\/avatar\/pr_[A-Za-z0-9_-]{22}\/[0-9a-f]{16}$/;

const positive = (value, fallback, max) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n <= max ? n : fallback;
};
export const CHAT_SPEAKERS_DEFAULT = 32;
export const limitsOf = (env, chat = false) => ({ ...DEFAULT_LIMITS,
  listeners: positive(env.AUDIENCE_LISTENERS, DEFAULT_LIMITS.listeners, 5000),
  chatSpeakers: chat ? positive(env.CHAT_SPEAKERS, CHAT_SPEAKERS_DEFAULT, CHAT_SPEAKERS_DEFAULT) : positive(env.AUDIENCE_SPEAKERS, DEFAULT_LIMITS.chatSpeakers, 64) });

/** The principal ChatBridge handed on, checked again here: anything malformed is no connection. */
export const readPrincipal = (raw, now = Date.now()) => {
  let who;
  try { who = JSON.parse(raw || ""); } catch { return null; }
  if (!who || !PRINCIPAL.test(who.principal) || (who.provider !== "github" && who.provider !== "x")) return null;
  const id = `${who.provider === "github" ? "gh" : "x"}:${who.providerUserId}`;
  if (!ID.test(id) || typeof who.login !== "string" || !LOGIN.test(who.login)) return null;
  if (!Number.isSafeInteger(who.sessionExpiresAt) || who.sessionExpiresAt <= now) return null;
  const display = typeof who.display === "string" && who.display.length <= 50 ? who.display : who.login;
  return {
    id, principal: who.principal, provider: who.provider, providerUserId: who.providerUserId, login: who.login, display,
    avatar: typeof who.avatar === "string" && PATH.test(who.avatar) ? who.avatar : null,
    character: typeof who.character === "string" && /^[\w.-]{1,40}$/.test(who.character) ? who.character : null,
    eligible: who.provider === "github" && who.eligible === true,
    authUntil: Math.min(who.sessionExpiresAt, now + REAUTH_MS),
  };
};

const take = (bucket, now) => {
  bucket.tokens = Math.min(MSG_BURST, bucket.tokens + (now - bucket.at) * MSG_HZ / 1000);
  bucket.at = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
};

export class Audience extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sockets = new Map();
    this.replies = new Map();
    this.buckets = new Map();
    this.floods = floodList();
    // When each connection last sent a frame (pings the runtime answers are read from it, `heardOf`); memory only.
    this.heard = new Map();
    this.watching = new Set();
    this.island = { seq: 0, speakers: [], active: [], linked: [] };
    this.roomQueue = Promise.resolve();
    this.genAt = 0;
    this.contributions = { at: 0, map: null, pending: null };
    // The island's contributor lookup (contributor-access.js), on the instance so a check can stand in its own.
    this.contributorFor = contributorForEnv(env);
    // The owner's private Inspector (#669): aggregate counts and this object's state, nothing per person. Off, every call
    // returns at once, unless INSPECTOR_IDS names an account; it rides the calls the object already makes, no timer.
    this.inspect = inspectReporter(ctx, env, "Audience", () => this.chat ? chatName(this.chat.id) : AUDIENCE_NAME, () => this.inspectState());
    // A hosted chat's own word (null for the old public object): its id, title, zone and host, and its roles.
    this.chat = null;
    this.renewing = null;
    this.checking = { voice: null, video: null };
    this.roles = null;
    this.listedSig = "";
    // Words for the island room it has not yet taken (`tellIsland`), account -> { on, chat }: kept past the chat's end, so
    // a word lost as it ended still reaches the Room.
    this.islandWords = new Map();
    if (CHAT_CLOUD_SPEAKERS) this.cloudSeats = new Map();
    // What the island room was last told of this chat's counts (`reportMembers`): its signature, when, the one-shot
    // timer for a burst's last change, the one report in flight, and the chat whose end it has not yet heard (`gone`,
    // stored, so the alarm says it again even after the chat is gone).
    this.members = { sent: "", at: 0, timer: 0, busy: false, due: false, failed: false, queue: Promise.resolve(), gone: null };
    this.sfuFails = [];
    this.sfuOkAt = 0;
    this.throws = createThrows(this);
    this.media = createMediaBroker(this);
    this.gameplay = createGameplay(this);
    this.sourcesSig = "";
    // #667: retirements the Room waits on, and whether each zone had listeners when the Room was last told.
    this.pendingWas = new Set();
    this.listenersSig = "";
    // Which connection holds each identity's lease, as its other connections were last told (`tellElsewhere`).
    this.holders = new Map();
    // #668: reaction buckets by identity and by zone, the event counter, and the clouds the Room was last told.
    this.reactBuckets = new Map();
    this.zoneBuckets = new Map();
    this.reactSeq = 0;
    this.textBuckets = new Map();
    this.textReceipts = new Map();
    this.textSeq = 0;
    this.cloudsSig = null;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      let meta = await ctx.storage.get("meta");
      if (!meta) { meta = { epoch: Date.now(), revs: null }; await ctx.storage.put("meta", meta); }
      const chat = await ctx.storage.get("chat");
      if (chat) {
        this.chat = { ...chat, zone: restoredMode(chat.zone) };
        this.roles = createRoles({ saved: await ctx.storage.get("roles") });
        this.members.failed = await ctx.storage.get("membersPending") === true;
        await this.throws.restore();
      }
      // Retire pre-pilot attachments on wake. Persist the retry before forgetting the original room.
      const pending = await ctx.storage.get("copyGone");
      this.retiring = typeof pending === "string" && CHAT_ID.test(pending) ? pending : null;
      if (chat && !isChatLand(chat.zone) && CHAT_ID.test(chat.id)) {
        this.retiring = chat.id;
        await ctx.storage.put({ chat: this.chat, copyGone: chat.id });
      }
      if (this.retiring || await ctx.storage.get("copy") !== undefined || await ctx.storage.get("looks") !== undefined)
        await ctx.storage.delete(["copy", "looks"]);
      // An older save's words are a bare `on` for the chat it held.
      this.islandWords = new Map(((await ctx.storage.get("islandWords")) || []).map(([id, w]) => [id, typeof w === "boolean" ? { on: w, chat: chat && chat.id } : w])
        .filter(([, w]) => w && CHAT_ID.test(w.chat || "")));
      const directory = await ctx.storage.get("directoryGone");
      this.directoryGone = typeof directory === "string" && CHAT_ID.test(directory) ? directory : null;
      const gone = await ctx.storage.get("membersGone");
      this.members.gone = typeof gone === "string" && CHAT_ID.test(gone) ? gone : null;
      // The model reads these limits as it goes: a chat opened later raises them to a chat's own (`open`).
      this.limits = limitsOf(env, !!chat);
      this.model = createAudience({ epoch: meta.epoch, limits: this.limits, revs: meta.revs,
        standing: (id) => this.standingOf(id), may: (c) => this.mayOf(c), seats: () => !this.chat,
        reserved: () => this.roles ? this.roles.held(Date.now()) : [] });
      this.island = (await ctx.storage.get("world")) || this.island;
      if (!Array.isArray(this.island.linked)) this.island = { ...this.island, linked: [] };
      this.watching = new Set((await ctx.storage.get("watch")) || []);
      // A woken object rebuilds its roster from its sockets' attachments and the island's last word, at the stored
      // revision: what clients already hold is still true, so nothing is sent. A socket already closing is restored too,
      // so the close event that woke the object drops its row with a delta; skipped, its row would vanish here without
      // one and every other client would keep a departed person at an unchanged revision.
      for (const ws of ctx.getWebSockets()) {
        const a = ws.deserializeAttachment();
        if (!a || !a.conn) continue;
        if (this.model.connect(a.conn, a.info, true).ok) this.sockets.set(a.conn.connId, ws);
      }
      for (const c of this.model.conns.values()) if (c.lease) this.holders.set(c.id, c.connId);
      // Quiet holds of a chat, as they stood when the object last stopped: their rows are what clients hold.
      if (this.chat) this.model.restoreQuiet((await ctx.storage.get("quiet")) || []);
      this.model.setWorld(this.island.speakers, this.island.active);
      this.model.commit();
      for (const zone of ZONES) this.model.zones[zone].rev = meta.revs && Number.isSafeInteger(meta.revs[zone]) ? meta.revs[zone] : 0;
      await this.media.restore();
      await this.gameplay.restore();
      // What the listeners already heard: a word from the Room that changes nothing tells nobody to sync.
      this.media.settle();
      // The list the Room was last told, kept: a wake sends only what changed meanwhile (a deployment that dropped every
      // socket empties it), so the Room's own stored copy never stays stale.
      this.sourcesSig = (await ctx.storage.get("sourcesSig")) ?? null;
      // The island's `outdoor` switch off (the kill switch, deployed): no island publication stays pullable.
      if (!bridgeFeatures(env).outdoor && (this.island.speakers.length || this.island.linked.length)) {
        this.island = { ...this.island, speakers: [], linked: [] };
        await ctx.storage.put("world", this.island);
        this.model.setWorld([], this.island.active);
        this.model.commit();
        for (const zone of ZONES) this.model.zones[zone].rev = meta.revs && Number.isSafeInteger(meta.revs[zone]) ? meta.revs[zone] : 0;
        await this.media.prune();
      }
      this.pendingWas = this.media.pending();
      // The whole bridge off (the kill switch, deployed): no socket that survived the restart keeps the audience or its
      // media (#669's rollback). Each closes as unavailable and its sessions join the cleanup queue.
      if (!bridgeFeatures(env).bridge && this.sockets.size) {
        for (const connId of [...this.sockets.keys()]) this.close(connId, CLOSE.off, "unavailable");
        await this.flush();
      }
      this.sourcesChanged();
      // The clouds the Room was last told, kept as the sources are: a wake sends only a change. Never told, the Room has
      // none, as an empty list.
      this.cloudsSig = (await ctx.storage.get("cloudsSig")) ?? "[]";
      this.cloudsChanged();
      this.inspect.woke(this.sockets.size);
      // Retry from the restored sockets, moderation and camera, never a saved copy of an old roster.
      if (this.members.failed && !this.members.busy) this.reportMembers(true);
      if (this.retiring || this.directoryGone) await this.scheduleAlarm();
    });
  }

  /** An SFU call's outcome (sfu.js `measured`): counted by status class, and remembered for `readiness`. */
  sfuMeasured(ms, failed, status) {
    this.inspect.count("sfu");
    this.inspect.count("sfuMs", ms);
    this.inspect.peak("sfuMsMax", ms);
    if (!failed) { this.sfuOkAt = Date.now(); return; }
    this.inspect.count(status === 429 ? "sfu429" : status >= 500 ? "sfu5xx" : status ? "sfu4xx" : "sfuTimeout");
    this.sfuFails.push(Date.now());
    if (this.sfuFails.length > SFU_FAILS_KEPT) this.sfuFails.shift();
  }

  /**
   * What the public health view may say of media (#669), since this object last woke: `sfu` is `degraded` after
   * SFU_DEGRADED failures within SFU_WINDOW_MS with none succeeding since the last, `off` with no SFU configured; `cleanup`
   * is `backlog` while the queue is half full or a job has waited CLEANUP_STUCK_MS. No count, id or setting beyond that.
   */
  readiness(now = Date.now()) {
    const recent = this.sfuFails.filter((at) => now - at < SFU_WINDOW_MS);
    const configured = !!(this.env.REALTIME_APP_ID && this.env.REALTIME_SECRET);
    const sfu = !configured ? "off" : recent.length >= SFU_DEGRADED && recent[recent.length - 1] > this.sfuOkAt ? "degraded" : "ok";
    const { jobs, oldestMs } = this.media.backlog(now);
    return { sfu, cleanup: jobs >= CLEANUP_BACKLOG_MAX / 2 || oldestMs >= CLEANUP_STUCK_MS ? "backlog" : "ok" };
  }

  /** This object's state for the owner's Inspector: counts, caps, flags and the cleanup queue; never a person. */
  inspectState() {
    const zones = {};
    for (const zone of ZONES) {
      const counts = this.model.counts(zone);
      zones[zone] = { listeners: counts.listeners, chatSpeakers: counts.chatSpeakers, worldSpeakers: this.island.speakers.filter((s) => s.zone === zone).length,
        rows: this.model.zones[zone].rows.size, rev: this.model.zones[zone].rev };
    }
    const limits = this.limits;
    return { status: this.sockets.size ? "serving" : "idle", sockets: this.sockets.size, connections: this.model.conns.size, zones,
      limits: { listeners: limits.listeners, chatSpeakers: limits.chatSpeakers, connections: limits.connections },
      flags: bridgeFeatures(this.env), cleanup: this.media.backlog(), media: this.readiness(), panels: this.watching.size };
  }

  background(task) { if (this.ctx.waitUntil) this.ctx.waitUntil(task); else task.catch(() => {}); }
  nextGeneration() { this.genAt = Math.max(Date.now(), this.genAt + 1); return this.genAt; }

  send(ws, msg) {
    try { ws.send(typeof msg === "string" ? msg : JSON.stringify(msg)); } catch { /* closing: its close event drops it */ }
  }

  save(connId) {
    const ws = this.sockets.get(connId), c = this.model.conns.get(connId);
    if (!ws || !c) return;
    const p = this.model.people.get(c.id);
    ws.serializeAttachment({ conn: { connId: c.connId, id: c.id, principal: c.principal, providerUserId: c.providerUserId, zone: c.zone, lease: c.lease,
      mic: c.mic, hand: c.hand, eligible: c.eligible, authUntil: c.authUntil, forced: c.forced, joinedAt: c.joinedAt }, info: p.info });
  }

  /** Commit what changed, store the revisions, and send every zone's delta to its clients and to a watching Room. */
  async flush() {
    this.tellElsewhere();
    const deltas = this.model.commit();
    // A quiet hold a return to the stage ended goes from storage too, or a wake would bring the old row back.
    if (this.model.quietChanged()) await this.saveQuiet();
    if (this.chat) this.listed();
    if (this.chat && (deltas.length || this.members.failed && !this.members.busy)) this.reportMembers();
    if (!deltas.length) return deltas;
    await this.ctx.storage.put("meta", { epoch: this.model.epoch, revs: this.model.revs() });
    for (const delta of deltas) {
      const upsert = delta.upsert.map((row) => appRow(row));
      const common = JSON.stringify({ type: "delta", zone: delta.zone, epoch: delta.epoch, base: delta.base, revision: delta.rev, upsert, remove: delta.remove });
      const own = new Set(delta.upsert.map((row) => row.id));
      for (const c of this.model.conns.values()) {
        if (c.zone !== delta.zone) continue;
        const ws = this.sockets.get(c.connId);
        if (!ws) continue;
        this.inspect.count("deltaFrames");
        if (!own.has(c.id)) { this.send(ws, common); continue; }
        this.send(ws, { type: "delta", zone: delta.zone, epoch: delta.epoch, base: delta.base, revision: delta.rev,
          upsert: delta.upsert.map((row) => appRow(row, c.id)), remove: delta.remove });
      }
      this.listenersChanged();
      this.cloudsChanged();
      if (this.watching.has(delta.zone) && this.env.ROOM) {
        // In order, one at a time: the Room relays each to the island's panels, which apply a delta only on its base.
        this.roomQueue = this.roomQueue.then(() => this.env.ROOM.getByName("island").audienceDelta(delta)).catch(() => {});
        this.background(this.roomQueue);
      }
    }
    return deltas;
  }

  // Speakers receive too, including while their microphone is opening. The island must not gate its microphone
  // as alone merely because everybody in Ooga Chat pressed Join voice.
  // `ears`: for each island player the Room listed as linked, its partners here now, by name, so the island shows them.
  hearingCounts() {
    const main = this.model.counts("main"), dsb = this.model.counts("dsb"), ears = {};
    for (const l of this.island.linked) {
      const here = [];
      for (const id of l.to) {
        const p = this.model.people.get(id);
        if (p && p.conns.size) here.push({ id, login: p.info.login, display: p.info.display || p.info.login });
      }
      if (here.length) ears[l.id] = here;
    }
    const counts = { main: main.listeners + main.chatSpeakers, dsb: dsb.listeners + dsb.chatSpeakers };
    return Object.keys(ears).length ? { ...counts, ears } : counts;
  }

  /** Each zone's receivers for the Room's open grants (#667), sent when a zone gains or loses its last receiver. */
  listenersChanged() {
    if (this.chat) return;
    const counts = this.hearingCounts();
    const sig = `${counts.main > 0}|${counts.dsb > 0}|${JSON.stringify(counts.ears || {})}`;
    if (sig === this.listenersSig || !this.env.ROOM) return;
    this.listenersSig = sig;
    this.roomQueue = this.roomQueue.then(() => this.env.ROOM.getByName("island").audienceListeners(counts)).catch(() => {
      // Not delivered: the next check sends it again rather than counting it as told. A Room left believing nobody
      // listens tells its outdoor speakers so, and a speaker with no island peers then holds its microphone as alone.
      if (this.listenersSig === sig) this.listenersSig = null;
    });
    this.background(this.roomQueue);
  }

  /**
   * Ooga Chat speakers on clouds (#668), for the Room's world (`audienceClouds`): one entry an active speaker, its seat
   * from the zone's catalog, its canonical character, mic and hand, and the login and display name the island shows
   * over it. Nothing while the island's `cloud` switch is off.
   */
  clouds() {
    if (this.chat) return CHAT_CLOUD_SPEAKERS ? this.chatClouds() : [];
    if (!bridgeFeatures(this.env).cloud) return [];
    const out = [];
    for (const c of this.model.conns.values()) {
      if (!c.zone || !c.lease || c.lease.state !== "active" || !c.lease.seat || !c.id.startsWith("gh:")) continue;
      const p = this.model.people.get(c.id);
      out.push({ id: c.id, character: c.lease.character || p.info.character || null, zone: c.zone, seat: c.lease.seat, seatRevision: SEAT_REVISION,
        lease: c.lease.generation, mic: c.mic, hand: c.hand || "", login: p.info.login, display: p.info.display || p.info.login });
    }
    return out.sort((a, b) => (a.seat < b.seat ? -1 : 1));
  }

  cloudsChanged() {
    if (this.chat) return;
    const list = this.clouds(), sig = JSON.stringify(list);
    if (sig === this.cloudsSig || !this.env.ROOM) return;
    this.cloudsSig = sig;
    this.roomQueue = this.roomQueue.then(async () => {
      try {
        await this.env.ROOM.getByName("island").audienceClouds(list);
        await this.ctx.storage.put("cloudsSig", sig);
      } catch {
        // Not delivered: the next check sends it again rather than counting it as told.
        if (this.cloudsSig === sig) this.cloudsSig = null;
      }
    });
    this.background(this.roomQueue);
  }

  // Retain the speaker seating algorithm, disconnected from gameplay in the pilot.
  chatClouds() {
    const speakers = new Map();
    for (const c of this.model.conns.values()) if (c.lease && c.lease.state === "active") speakers.set(c.id, c);
    for (const id of [...this.cloudSeats.keys()]) if (!speakers.has(id)) { this.cloudSeats.delete(id); }
    const taken = new Set(this.cloudSeats.values());
    for (const id of speakers.keys()) {
      if (this.cloudSeats.has(id)) continue;
      const seat = freeCopySeat(taken);
      if (!seat) continue;
      this.cloudSeats.set(id, seat); taken.add(seat);
    }
    const out = [];
    for (const [id, c] of speakers) {
      const seat = this.cloudSeats.get(id);
      if (!seat) continue;
      const p = this.model.people.get(id);
      out.push({ id, character: c.lease.character || p.info.character || `guest/${p.info.provider}-${p.info.login}`.toLowerCase(), zone: c.zone, seat,
        seatRevision: COPY_REVISION, lease: c.lease.generation, mic: c.mic, hand: c.hand || "", login: p.info.login, display: p.info.display || p.info.login });
    }
    return out.sort((a, b) => (a.seat < b.seat ? -1 : 1));
  }

  /** One reaction event to every Ooga Chat client in its zone, and to the Room when anything there shows it. */
  fanReaction(event) {
    const text = JSON.stringify(event);
    for (const c of this.model.conns.values()) {
      if (c.zone !== event.zone) continue;
      const ws = this.sockets.get(c.connId);
      if (ws) this.send(ws, text);
    }
    const shown = this.watching.has(event.zone) || this.island.speakers.some((s) => s.zone === event.zone);
    if (shown && this.env.ROOM) {
      this.roomQueue = this.roomQueue.then(() => this.env.ROOM.getByName("island").audienceReaction(event)).catch(() => {});
      this.background(this.roomQueue);
    }
  }

  /** A token from the zone's reaction bucket, at the rate its fan-out budget allows for the people in it now. */
  zoneReaction(zone, now) {
    const hz = zoneReactHz(this.model.zones[zone].rows.size, positive(this.env.AUDIENCE_FANOUT, FANOUT_DEFAULT, 50000));
    return this.bucket(this.zoneBuckets, zone, hz, Math.max(2, Math.round(2 * hz)), now);
  }

  bucket(map, key, hz, burst, now) {
    for (const [k, b] of map) if (map.size > 4096 && b.tokens + (now - b.at) * hz / 1000 >= burst) map.delete(k);
    let b = map.get(key);
    if (!b) map.set(key, b = { tokens: burst, at: now });
    b.tokens = Math.min(burst, b.tokens + (now - b.at) * hz / 1000);
    b.at = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  // Hosted chat only. Anyone joined can speak in text. Keep only a bounded retry window in memory,
  // never a transcript in the snapshot, socket attachments or storage.
  roomText(c, msg) {
    if (this.roles.ended || c.zone !== this.zoneOf() || this.roles.isRemoved(c.id) || msg.chatId !== this.chat.id)
      return { ok: false, code: "not_allowed" };
    const policy = globalThis.BL.chatPolicy;
    if (typeof msg.clientId !== "string" || !/^[\w-]{1,64}$/.test(msg.clientId) || policy.error(msg.text))
      return { ok: false, code: "malformed" };
    const key = c.id + "/" + msg.clientId, text = policy.text(msg.text), previous = this.textReceipts.get(key);
    if (previous) return previous === text ? { ok: true } : { ok: false, code: "conflict" };
    const now = Date.now();
    if (this.textBuckets.size >= 4096 && !this.textBuckets.has(c.id)) this.textBuckets.delete(this.textBuckets.keys().next().value);
    if (!this.bucket(this.textBuckets, c.id, 0.5, 3, now) || !this.zoneReaction(c.zone, now))
      return { ok: false, code: "rate_limited", retryable: true };
    this.textReceipts.set(key, text);
    if (this.textReceipts.size > 100) this.textReceipts.delete(this.textReceipts.keys().next().value);
    this.textSeq = Math.max(now, this.textSeq + 1);
    this.broadcastChat({ type: "roomText", chatId: this.chat.id, id: this.textSeq, participantId: c.id, at: now, text });
    return { ok: true };
  }

  // Room messages and live volleys share the same audience. Check again when a batch actually leaves.
  broadcastChat(event) {
    const frame = JSON.stringify(event), zone = this.zoneOf(), now = Date.now();
    for (const who of this.model.conns.values()) {
      if (who.zone !== zone || who.authUntil <= now || this.roles.isRemoved(who.id)) continue;
      const ws = this.sockets.get(who.connId);
      if (ws) this.send(ws, frame);
    }
  }

  /** A transient reaction (#668): anyone in a zone, listener or speaker; the native policy's emoji; never kept. */
  react(c, emoji) {
    if (!c.zone) return { ok: false, code: "zone_required" };
    if (!globalThis.BL.reactionPolicy.valid(emoji)) return { ok: false, code: "malformed" };
    const now = Date.now();
    if (!this.bucket(this.reactBuckets, c.id, REACT_HZ, REACT_BURST, now) || !this.zoneReaction(c.zone, now)) {
      this.inspect.count("reactionsLimited");
      return { ok: false, code: "rate_limited", retryable: true };
    }
    this.inspect.count("reactions");
    this.reactSeq = Math.max(now, this.reactSeq + 1);
    this.fanReaction({ type: "reaction", eventId: `r${this.reactSeq}`, participantId: c.id, zone: c.zone, epoch: this.model.epoch, emoji, at: now, expiresAt: now + REACTION_MS });
    return { ok: true };
  }

  /** A speaker's hand (#668): `on` with its pinned emoji, or the hand in its tone; down is always allowed. */
  hand(c, msg) {
    const P = globalThis.BL.reactionPolicy;
    if (msg.on !== true) return this.model.setHand(c.connId, "");
    const tone = msg.tone === undefined ? 0 : msg.tone, emoji = msg.emoji === undefined ? "" : msg.emoji;
    if (!P.tone(tone) || emoji !== "" && !P.valid(emoji)) return { ok: false, code: "malformed" };
    return this.model.setHand(c.connId, emoji || P.toned(P.HAND, tone));
  }

  snapshotFor(c) {
    const snap = this.model.snapshot(c.zone);
    return { type: "snapshot", zone: c.zone, epoch: snap.epoch, revision: snap.rev, participants: snap.rows.map((row) => appRow(row, c.id)),
      ...(this.chat ? { chat: this.chatInfo(), roomText: true, throws: this.throws.snapshot(c.id) } : {}), you: this.youFor(c.connId), connection: c.connId, limits: { listeners: this.limits.listeners, chatSpeakers: this.limits.chatSpeakers },
      features: AUDIENCE_FEATURES };
  }

  /** A connection's own standing; `reason` says why a lease it held ended ("moved": the visitor took voice elsewhere). */
  tellYou(connId, reason = "") {
    const c = this.model.conns.get(connId), ws = this.sockets.get(connId);
    if (c && ws && c.zone) this.send(ws, { type: "you", zone: c.zone, you: this.youFor(connId), ...(reason ? { reason } : {}) });
  }

  /** An identity's other connections hear when one of them takes or gives up the microphone (`you.elsewhere`). */
  tellElsewhere() {
    const now = new Map();
    for (const c of this.model.conns.values()) if (c.lease) now.set(c.id, c.connId);
    for (const id of new Set([...now.keys(), ...this.holders.keys()])) {
      if (now.get(id) === this.holders.get(id)) continue;
      const p = this.model.people.get(id);
      if (p) for (const o of p.conns.values()) if (!o.lease) this.tellYou(o.connId);
    }
    this.holders = now;
  }

  async scheduleAlarm() {
    let next = Infinity;
    for (const c of this.model.conns.values()) {
      if (c.lease && c.lease.state === "pending") next = Math.min(next, c.lease.until);
      next = Math.min(next, c.authUntil);
    }
    // Media cleanup retries even after every client has gone; a chat wakes for a lapsing invite or its held host.
    next = Math.min(next, this.media.nextCleanup(), this.gameplay.next());
    if (this.roles) next = Math.min(next, this.roles.nextAt(), this.model.quietUntil(), this.throws.next(Date.now()));
    // Someone on the stage: look for a silent connection every SWEEP_MS (`sweepSilent`).
    if (this.chat?.voice && !this.roles.ended) {
      for (const kind of ["voice", "video"]) {
        const budget = this.chat[kind];
        if (budget) next = Math.min(next, this.checking[kind] === budget ? budget.stopAt : budget.renewAt);
      }
    }
    if (this.chat && this.roles && !this.roles.ended && this.stageHeld()) next = Math.min(next, Date.now() + SWEEP_MS);
    if (this.members.failed && !this.roles.ended) next = Math.min(next, Date.now() + MEMBERS_RETRY_MS);
    if (this.islandWords.size || this.members.gone || this.retiring || this.directoryGone) next = Math.min(next, Date.now() + ISLAND_RETRY_MS);
    if (next === Infinity) return;
    const current = await this.ctx.storage.getAlarm();
    if (!current || current > next) await this.ctx.storage.setAlarm(next);
  }

  async chatListed() {
    try { return await this.env.CHATS.getByName(DIRECTORY_NAME).has(this.chat.id); }
    catch { return null; }
  }

  // Each sender can take longer than the other has left. Guard the whole
  // check, including the directory and Room calls, and wake at its hard stop
  // if it never returns. Never replace a newer reservation on a late reply.
  async checkLease(kind, budget, listing) {
    this.checking[kind] = budget;
    try {
      const listed = await listing;
      if (this.roles.ended || this.chat[kind] !== budget) return;
      if (listed === false || Date.now() >= this.chat.voice.stopAt) await this.endVoice();
      else if (Date.now() >= budget.stopAt) await this.endGameplay();
      else if (!listed) {
        budget.renewAt = Math.min(budget.stopAt, Date.now() + 1000);
        await this.ctx.storage.put("chat", this.chat);
      } else if (kind === "voice") await this.renewVoice();
      else await this.renewVideo(budget);
    } finally {
      if (this.checking[kind] === budget) this.checking[kind] = null;
      await this.scheduleAlarm();
    }
  }

  async alarm() {
    const now = Date.now();
    if (this.directoryGone) await this.unlist();
    if (this.chat?.voice && !this.roles.ended) {
      let listing;
      for (const kind of ["voice", "video"]) {
        const budget = this.chat[kind];
        if (!budget || budget.renewAt > now || this.roles.ended) continue;
        if (this.checking[kind] === budget) {
          if (now >= budget.stopAt) this.background(kind === "voice" ? this.endVoice() : this.endGameplay());
          continue;
        }
        listing ||= this.chatListed();
        const check = this.checkLease(kind, budget, listing);
        if (this.chat.video) this.background(check);
        else await check;
      }
    }
    this.gameplay.sweep(now);
    if (this.chat) { this.throws.sweep(now); this.media.announce(); }
    this.sweepSilent(now);
    if (this.roles && !this.roles.ended) await this.rolesTick(now);
    if (this.model.expire(now).length) await this.saveQuiet();
    for (const [id, w] of [...this.islandWords]) await this.sendIsland(id, w);
    await this.sendGone();
    await this.retireWorld();
    for (const c of [...this.model.conns.values()]) {
      if (c.authUntil <= now) { this.close(c.connId, CLOSE.auth, "auth_required"); continue; }
      if (c.lease && c.lease.state === "pending" && c.lease.until <= now) {
        const lease = this.model.endLease(c.connId, c.lease.generation);
        this.save(c.connId);
        this.leaseEnded(c.connId, lease, "media_timeout");
        this.tellYou(c.connId);
      }
    }
    await this.flush();
    // A word the Room missed while it was unreachable goes again (each is sent only when it differs from what was told).
    this.sourcesChanged();
    this.listenersChanged();
    this.cloudsChanged();
    if (this.media.cleanup.length && !this.cleaning) {
      // A slow SFU close must not hold the next metered alarm. The cleanup
      // queue persists independently and still contributes a retry deadline.
      if (this.chat?.voice && !this.roles.ended) {
        this.cleaning = this.media.runCleanup().finally(() => { this.cleaning = null; });
        this.background(this.cleaning);
      } else await this.media.runCleanup();
    }
    this.confirmRetired();
    this.inspect.peak("cleanupJobs", this.media.cleanup.length);
    this.inspect.tick();
    await this.scheduleAlarm();
  }

  /** Tell the Room which speakers' outdoor subscriptions are now confirmed closed, so it can send `closed` (#667). */
  confirmRetired() {
    if (this.chat) return;
    const now = this.media.pending();
    const done = [...this.pendingWas].filter((id) => !now.has(id));
    this.pendingWas = now;
    if (!done.length || !this.env.ROOM) return;
    this.roomQueue = this.roomQueue.then(() => this.env.ROOM.getByName("island").audienceConfirmed(done)).catch(() => {
      // Not delivered: kept as pending-then-done, so the next check reports them again (the Room also asks each sweep).
      for (const id of done) if (!this.media.pending().has(id)) this.pendingWas.add(id);
    });
    this.background(this.roomQueue);
  }

  /** A lease ended: its publication leaves the catalog and is closed, with every subscription to it (#666). */
  leaseEnded(connId, lease = null, reason = "") {
    this.background(this.media.retirePublication(connId));
    // A chat keeps a speaker's place on the stage a while unless they went back to listening themselves.
    const c = this.model.conns.get(connId);
    // Gone to another chat's stage (`moved`) is the speaker's own word too: their place here goes.
    if (!this.roles || !lease || !c) return;
    // The same account taking its own voice to another of its connections in this chat (`handoff`: Switch here
    // from Ooga Chat): its place, and a co-host's rank, stay with it; the place is held as for a drop until the new
    // lease, granted at once, takes it. Its island and directory words are the new lease's to say.
    if (reason === "handoff") { if (this.roles.leaseEnded(c.id, false, Date.now()).changed) this.background(this.rolesChanged()); return; }
    this.stageLeft(c.id, reason === "listener" || reason === "moved");
  }

  /** Ooga Chat speakers' publications changed: the Room's island players with an open outdoor grant hear them. */
  sourcesChanged() {
    if (this.chat) return;
    const list = this.media.chatSources(), sig = JSON.stringify(list);
    if (sig === this.sourcesSig || !this.env.ROOM) return;
    this.sourcesSig = sig;
    this.roomQueue = this.roomQueue.then(async () => {
      try {
        await this.env.ROOM.getByName("island").audienceSources(list);
        await this.ctx.storage.put("sourcesSig", sig);
      } catch {
        // Not delivered: the next check sends it again rather than counting it as told.
        if (this.sourcesSig === sig) this.sourcesSig = null;
      }
    });
    this.background(this.roomQueue);
  }

  close(connId, code, reason, since = Date.now()) {
    const ws = this.sockets.get(connId);
    this.inspect.count(code === CLOSE.auth ? "closeAuth" : code === CLOSE.full ? "closeFull" : code === CLOSE.protocol ? "closeProtocol" : code === CLOSE.off ? "closeOff"
      // A connection its own page replaced is a socket that went, not a bad one.
      : code === CLOSE.replaced ? "gone" : code === CLOSE.silent ? "silent" : "closeBad");
    // A page back from a dropped socket replacing its old one: what everyone sees stands while it speaks again.
    this.drop(connId, code === CLOSE.replaced || code === CLOSE.silent, since);
    if (ws) { try { ws.serializeAttachment(null); ws.close(code, reason); } catch { /* already closed */ } }
  }

  /**
   * A connection goes. `quiet`: it dropped rather than left, so a chat speaker's or manager's row stands a while.
   * `since`: when it went (its last frame, for a drop noticed late), which its holds count from.
   */
  drop(connId, quiet = false, since = Date.now()) {
    this.gameplay.drop(connId);
    const was = this.model.conns.get(connId), R = this.roles;
    const hold = quiet && was && R && !R.ended && !R.isRemoved(was.id) && (was.lease && was.lease.state === "active" || !!R.rankOf(was.id));
    // Reconnecting for as long as their place is held: a minute on the stage, the host's role its own hold.
    const now = since, c = this.model.disconnect(connId, hold ? { quietUntil: now + QUIET_MS, until: now + (R.host === was.id ? HOST_HOLD_MS : STAGE_HOLD_MS) } : null);
    if (hold) this.background(this.saveQuiet());
    if (c && this.roles) {
      if (c.lease) this.stageLeft(c.id, false, now);
      if (!this.present(c.id)) {
        // Gone altogether: their request goes (hosts could not answer it), and a host's hold starts.
        const cancelled = this.roles.cancel(c.id).changed, away = this.roles.presence(c.id, false, now).changed;
        // Gone from the chat, an open co-host offer frees its slot.
        const freed = this.roles.dropOffer(c.id).changed;
        if (freed) this.sendChatInfo();
        if (cancelled || away || freed) this.background(this.rolesChanged());
      }
    }
    this.sockets.delete(connId);
    this.heard.delete(connId);
    this.replies.delete(connId);
    this.buckets.delete(connId);
    // Every session of the connection goes, its publication with every subscription to it.
    if (c) this.background(this.media.releaseAll(connId));
    return c;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/media/")) return this.mediaRequest(url.pathname.slice(7), request);
    if (url.pathname !== "/connect") return new Response("Not found", { status: 404 });
    if (request.headers.get("upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const who = readPrincipal(request.headers.get("x-audience-principal"));
    if (!who) { this.inspect.count("refusePrincipal"); return new Response("Forbidden", { status: 403 }); }
    const voice = this.chat?.voice;
    if (voice && !this.roles.ended && this.roles.host === who.id && !await stillEligible(this.env, voice))
      return new Response("Unavailable", { status: 503 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    // A chat that has ended, or someone its hosts removed or who was put out for flooding and has not waited, gets a
    // socket that says so and closes.
    const stopped = this.chat?.voice?.stopped || this.chat?.voice?.stopAt <= Date.now();
    const shut = stopped || !this.chat && url.searchParams.get("chat") || this.roles?.ended ? [CLOSE.ended, "ended"]
      : this.roles && this.roles.isRemoved(who.id) ? [CLOSE.removed, "removed"]
      : this.floods.has(who.id, Date.now()) ? [CLOSE.full, "flood"] : null;
    if (shut) { server.accept(); server.close(shut[0], shut[1]); return new Response(null, { status: 101, webSocket: client }); }
    const connId = crypto.randomUUID();
    this.ctx.acceptWebSocket(server, [connId, who.id]);
    const { id, principal, providerUserId, eligible, authUntil, provider, login, display, avatar, character } = who;
    const res = this.model.connect({ connId, id, principal, providerUserId, eligible, authUntil }, { provider, login, display, avatar, character });
    if (!res.ok) {
      this.inspect.count(res.code === "audience_full" ? "refuseFull" : "refuseIdentity");
      this.inspect.tick();
      server.close(CLOSE.full, res.code);
      return new Response(null, { status: 101, webSocket: client });
    }
    this.sockets.set(connId, server);
    this.heard.set(connId, Date.now());
    this.save(connId);
    if (this.roles && this.roles.presence(id, true, Date.now()).changed) await this.rolesChanged();
    this.inspect.count(who.provider === "x" ? "admitX" : "admitGithub");
    this.inspect.peak("connections", this.model.conns.size);
    this.inspect.tick();
    await this.scheduleAlarm();
    return new Response(null, { status: 101, webSocket: client });
  }

  /** A media call (audience-media.js), only for the caller's own connection: never another's session or track. */
  async mediaRequest(op, request) {
    const json = (code, status) => new Response(JSON.stringify({ error: { code, retryable: status >= 500 } }), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
    if (request.method !== "POST") return json("method_not_allowed", 405);
    const who = readPrincipal(request.headers.get("x-audience-principal"));
    if (!who) return json("auth_required", 401);
    const text = await request.text();
    if (text.length > MEDIA_BODY_MAX) return json("too_large", 413);
    let body;
    try { body = JSON.parse(text || "{}"); } catch { return json("malformed", 400); }
    const conn = body && typeof body.connection === "string" ? this.model.conns.get(body.connection) : null;
    if (!conn || conn.principal !== who.principal) return json("stale_epoch", 409);
    // The edge read the session and its eligibility again for this call, as strong a check as a reconnect: while it still
    // says eligible, the connection's authorisation runs on from it, so the hourly re-authentication never closes a
    // speaker's socket (and takes its lease) that keeps calling. Not eligible, nothing runs on, and the hourly check
    // stays the backstop for a revocation that was missed.
    if (who.eligible && who.authUntil > conn.authUntil) { conn.authUntil = who.authUntil; this.save(conn.connId); }
    const res = op === "gameplay" ? await this.gameplay.request(conn, body) : await this.media.request(op, conn, body);
    this.inspect.count(res.status < 400 ? "media" : res.status === 429 || res.status === 503 ? "mediaBusy" : "mediaRefused");
    this.inspect.tick();
    await this.scheduleAlarm();
    return res;
  }

  async webSocketMessage(ws, message) {
    const a = ws.deserializeAttachment();
    const c = a && a.conn && this.model.conns.get(a.conn.connId);
    if (!c || this.sockets.get(c.connId) !== ws) return;
    const now = Date.now();
    this.heard.set(c.connId, now);
    let bucket = this.buckets.get(c.connId);
    if (!bucket) this.buckets.set(c.connId, bucket = { tokens: MSG_BURST, at: now });
    // Whatever it sent, read or not: one that keeps on far past its allowance is put out, and waits (protocol.js).
    if (flooding(bucket, message, now, 0.2)) { this.floods.add(c.id, now); this.close(c.connId, CLOSE.full, "flood"); return; }
    if (typeof message !== "string" || message.length > FRAME_MAX) { this.close(c.connId, CLOSE.bad, "unreadable"); return; }
    let msg;
    try { msg = JSON.parse(message); } catch { this.close(c.connId, CLOSE.bad, "unreadable"); return; }
    if (!msg || typeof msg !== "object" || typeof msg.type !== "string") return;
    if (c.authUntil <= now) { this.close(c.connId, CLOSE.auth, "auth_required"); return; }
    this.inspect.tick();
    if (!take(bucket, now)) { this.inspect.count("rateLimited"); if (msg.requestId !== undefined) this.result(c.connId, msg.requestId, { ok: false, code: "rate_limited", retryable: true }); return; }
    if (msg.type === "join") return this.onJoin(c, msg);
    // A client that saw a revision gap asks again: counted, the one sign of a gap the server can see.
    if (msg.type === "resync") { if (c.zone && msg.zone === c.zone) { this.inspect.count("resync"); this.sendSnapshot(ws, c); } return; }
    if (msg.type === "setRole" || msg.type === "setMic" || msg.type === "reaction" || msg.type === "hand" || this.roles && CHAT_OPS.has(msg.type)
      || this.chat && (msg.type === "roomText" || msg.type === "throw" || msg.type === "throwSettings")) return this.onRequest(c, msg);
  }

  async onJoin(c, msg) {
    // A chat speaks protocol 2 and has one zone, its own; the old public object, protocol 1 and either zone.
    const protocol = this.chat ? CHAT_PROTOCOL : AUDIENCE_PROTOCOL;
    if (this.chat ? msg.protocol !== protocol : msg.protocol !== undefined && msg.protocol !== protocol) { this.close(c.connId, CLOSE.protocol, "protocol_unsupported"); return; }
    if (this.chat && msg.zone !== undefined && msg.zone !== this.chat.zone && msg.zone !== this.zoneOf()) { this.send(this.sockets.get(c.connId), { type: "error", code: "zone_unavailable" }); return; }
    const r = this.model.join(c.connId, this.chat ? this.zoneOf() : msg.zone);
    if (!r.ok) {
      if (r.code === "audience_full") this.close(c.connId, CLOSE.full, "audience_full");
      else this.send(this.sockets.get(c.connId), { type: "error", code: r.code });
      return;
    }
    if (r.endedLease) this.leaseEnded(c.connId, r.endedLease, "zone");
    this.save(c.connId);
    await this.flush();
    // The old zone's voices are no longer this connection's to hear: closed now, not at its next sync.
    if (r.changed) await this.media.prune();
    const ws = this.sockets.get(c.connId);
    if (ws) this.sendSnapshot(ws, c);
  }

  /** A zone's snapshot to one connection, its size counted for the owner (the largest frame the audience sends). */
  sendSnapshot(ws, c) {
    const text = JSON.stringify(this.snapshotFor(c));
    if (this.roles && this.roles.manages(c.id)) this.send(ws, { type: "removed", list: this.roles.removedList() });
    this.inspect.count("snapshots");
    this.inspect.count("snapshotBytes", text.length);
    this.inspect.peak("snapshotBytesMax", text.length);
    this.send(ws, text);
  }

  result(connId, requestId, outcome) {
    const reply = { type: "result", requestId, ok: outcome.ok, ...(outcome.ok ? outcome.reply || {} : { error: { code: outcome.code, retryable: !!outcome.retryable, ...(outcome.retryAfter ? { retryAfter: outcome.retryAfter } : {}) } }), you: this.youFor(connId) };
    let kept = this.replies.get(connId);
    if (!kept) this.replies.set(connId, kept = new Map());
    kept.set(requestId, reply);
    if (kept.size > REPLIES_KEPT) kept.delete(kept.keys().next().value);
    const ws = this.sockets.get(connId);
    if (ws) this.send(ws, reply);
  }

  async onRequest(c, msg) {
    if (!Number.isSafeInteger(msg.requestId) || msg.requestId < 0) return;
    // A retried request gets its first answer again, whatever has happened since.
    const kept = this.replies.get(c.connId);
    if (kept && kept.has(msg.requestId)) { this.send(this.sockets.get(c.connId), kept.get(msg.requestId)); return; }
    if (msg.type === "throw" || msg.type === "throwSettings") {
      const outcome = this.throws.request(c, msg);
      this.result(c.connId, msg.requestId, outcome);
      if (outcome.ok) await this.scheduleAlarm();
      return;
    }
    if (msg.type === "roomText") return this.result(c.connId, msg.requestId, this.roomText(c, msg));
    let outcome;
    if (msg.type === "setMic") {
      outcome = this.model.setMic(c.connId, msg.muted === true);
      // Unmuting themselves after a host's mute: their voice is pulled again.
      if (outcome.released) this.media.announce();
    } else if (this.roles && CHAT_OPS.has(msg.type)) outcome = await this.chatOp(c, msg);
    else if (msg.type === "reaction") outcome = typeof msg.emoji === "string" && msg.emoji.length <= 32 ? this.react(c, msg.emoji) : { ok: false, code: "malformed" };
    else if (msg.type === "hand") outcome = this.hand(c, msg);
    else if (msg.role === "listener") { const lease = this.model.endLease(c.connId); if (lease) this.leaseEnded(c.connId, lease, "listener"); outcome = { ok: true }; }
    else if (msg.role === "speaker") { outcome = await this.requestSpeaker(c, msg); this.inspect.count(outcome.ok ? "speakerGranted" : "speakerRefused"); }
    else outcome = { ok: false, code: "malformed" };
    if (this.model.conns.get(c.connId) !== c) return;
    this.save(c.connId);
    await this.flush();
    this.result(c.connId, msg.requestId, outcome);
    await this.scheduleAlarm();
  }

  /** The island decides afresh, now, whatever the edge's cached answer said; the connection must still be the same. */
  async requestSpeaker(c, msg = {}) {
    // In a chat a host's leave decides (docs/ooga-chat-hosts.md); in the old public object, the island's contributor rule.
    const chat = !!this.roles;
    if (!this.mayOf(c)) return { ok: false, code: chat ? "not_allowed" : "capability_required" };
    if (!c.zone) return { ok: false, code: "zone_required" };
    const zone = c.zone;
    let answer;
    // A GitHub account is asked about again now, whatever the edge's cached answer said; in a chat only a ban or another
    // account holding its login refuses (anyone signed in may speak there), and an X account is never asked.
    if (chat && !c.id.startsWith("gh:")) answer = { state: "eligible", character: null };
    else {
      try {
        answer = await decideCapability(this.env, { provider: "github", providerUserId: c.providerUserId, login: this.model.people.get(c.id).info.login }, this.contributorFor);
      } catch { answer = { state: "unknown" }; }
    }
    if (this.model.conns.get(c.connId) !== c || c.zone !== zone) return { ok: false, code: "stale_epoch" };
    // In a chat only the contributor rule is waived: a ban, a collision, or a ban that could not be read still refuses.
    if (chat && (answer.state === "unknown" && answer.reason !== "ban-unread" || answer.state === "ineligible" && answer.reason === "not-contributor")) answer = { state: "eligible", character: null };
    if (answer.state !== "eligible") {
      if (answer.state === "ineligible") c.eligible = false;
      return { ok: false, code: answer.state === "unknown" ? "capability_unavailable" : "capability_required", retryable: answer.state === "unknown" };
    }
    // A lease the same identity holds on another connection gives way in two cases only: the visitor's own word to
    // move their voice here (`takeover`), or this page naming the connections it has just come back from (`replaces`,
    // one or up to REPLACES_MAX: a socket that dropped, whose lease the server has not yet seen end), which are closed.
    const takeover = msg.takeover === true;
    const replaces = typeof msg.replaces === "string" ? [msg.replaces]
      : Array.isArray(msg.replaces) ? msg.replaces.filter((id) => typeof id === "string").slice(0, REPLACES_MAX) : [];
    // The island's voice gives way the same way: its page leaves voice, and the island's word comes back without the
    // identity before the Room answers. Unreachable or refused, the model's own refusal stands.
    const held = this.model.people.get(c.id);
    if (takeover && (held.active || held.world) && this.env.ROOM) {
      try { await this.env.ROOM.getByName("island").audienceHandoff(Number(c.providerUserId)); } catch { /* the refusal below says so */ }
      if (this.model.conns.get(c.connId) !== c || c.zone !== zone) return { ok: false, code: "stale_epoch" };
    }
    for (const o of [...this.model.people.get(c.id).conns.values()]) {
      if (o === c || !o.lease || !takeover && !replaces.includes(o.connId)) continue;
      if (!takeover) { this.close(o.connId, CLOSE.replaced, "replaced"); continue; }
      const lease = this.model.endLease(o.connId);
      this.save(o.connId);
      this.leaseEnded(o.connId, lease, "handoff");
      this.tellYou(o.connId, "moved");
    }
    // Leave is asked again after every wait above: an invite may have lapsed, or a host moved them, meanwhile.
    if (chat && !this.mayOf(c)) return { ok: false, code: "not_allowed" };
    const granted = this.model.requestSpeaker(c.connId, { eligible: true, generation: this.nextGeneration(), until: Date.now() + PENDING_MS,
      character: typeof answer.character === "string" ? answer.character : null });
    if (chat && granted.ok && granted.changed) {
      // An invite becomes a place on the stage; the request on their row goes.
      if (this.roles.granted(c.id, Date.now()).changed) { this.touchId(c.id); await this.rolesChanged(); }
      this.claimVoice(c.id);
    }
    return granted;
  }

  async webSocketClose(ws) { return this.closed(ws); }
  async webSocketError(ws) { return this.closed(ws); }
  async closed(ws) {
    const a = ws.deserializeAttachment();
    const connId = a && a.conn && a.conn.connId;
    if (!connId || this.sockets.get(connId) !== ws) return;
    this.inspect.count("gone");
    // Noticed late (a connection that went without a word): it went when it was last heard.
    const now = Date.now(), heard = this.heardOf(connId);
    this.drop(connId, true, now - heard > LATE_MS ? heard : now);
    await this.flush();
    // A host who left starts the hold, which only the alarm can end.
    await this.scheduleAlarm();
    this.inspect.tick();
  }

  // --- a hosted chat (docs/ooga-chat-hosts.md) ---

  /** A row's rank and request, for the roster's commit; nothing for the old public object. */
  standingOf(id) {
    const R = this.roles;
    if (!R) return NO_STANDING;
    const request = R.requestOf(id, Date.now());
    return { rank: R.rankOf(id), request, askedAt: request === "asked" ? R.askedAt(id) : 0, rankSince: R.rankSince(id) };
  }

  mayOf(c) { return this.roles ? this.roles.mayLease(c.id, Date.now()) : !!c.eligible; }

  // The Room supplies only mutual partners. Fill gaps in the live names with one private read,
  // keyed by account ID so a rename never changes which link the host controls.
  async #streamPartnerNames(partners) {
    const missing = new Map();
    for (const p of partners) {
      const here = this.model.people.get(p.id)?.info;
      p.login ||= here?.login;
      p.display ||= here?.display;
      if (!p.login) missing.set(Number(p.id.slice(3)), p);
    }
    if (!missing.size || !this.env.DB) return;
    let rows;
    try {
      rows = await rosterReply(this.env.DB.prepare(`SELECT id, login, display FROM players
        WHERE id IN (SELECT value FROM json_each(?1)) AND banned_at IS NULL`)
        .bind(JSON.stringify([...missing.keys()])).all(), 1000);
    } catch { return; } // Names are optional. Keep the controls usable on a slow or unavailable D1.
    for (const { id, login, display } of rows.results) {
      const p = missing.get(id);
      p.login = login;
      p.display ||= display;
    }
  }

  // Only the host can inspect the private mutual list. Recheck after the island lookup, including the
  // broadcast key, so a delayed button press never changes a subsequent stream in the same chat.
  async streamLinks(c, msg) {
    const own = () => this.chat.stream?.host === c.id && this.roles.host === c.id && !this.roles.ended &&
      c.zone && this.model.conns.get(c.connId) === c;
    if (!own()) return { ok: false, code: "not_host" };
    const key = this.chat.stream.key;
    const write = msg.on !== undefined || msg.id !== undefined;
    if (msg.key !== key || write && (typeof msg.on !== "boolean" || typeof msg.id !== "string")) return { ok: false, code: "malformed" };
    const host = Number(c.id.slice(3)), before = this.chat.stream, all = msg.id === "all";
    // The global choice needs no partner lookup. Apply it even during a Room outage.
    if (all) this.changeLinks({ ...before, linked: msg.on, exceptions: [] });
    const partners = new Map();
    let partial = false, owners = ["island"];
    if (splitIsland(this.env) && this.env.SITE_VOICE !== "1") {
      // With local audio, a partner can receive a card from a different home than
      // the host's. The aquarium and casino both use the island's saved links.
      try { owners = await occupiedRooms(this.env); }
      catch {
        partial = true;
        owners = worldNames(this.env).filter(name => !name.startsWith("island:"));
      }
      owners = owners.filter(name => name !== "emberden-aquarium" && name !== "emberden-casino");
      if (!own() || this.chat.stream.key !== key) return { ok: false, code: "not_host" };
    }
    // Allow the island's own roster read to time out and return unknown statuses.
    const groups = await Promise.allSettled(owners.map(async name =>
      rosterReply(this.env.ROOM.getByName(name).streamPartners(host), name === "island" ? 5000 : 3000)));
    for (const group of groups) {
      if (group.status === "rejected") { partial = true; continue; }
      for (const p of group.value) {
        const prior = partners.get(p.id);
        if (!prior) partners.set(p.id, p);
        else {
          if (!prior.login) prior.login = p.login;
          if (!prior.display) prior.display = p.display;
          if (p.quiet || prior.quiet == null) prior.quiet = p.quiet;
        }
      }
    }
    if (!own() || this.chat.stream.key !== key) return { ok: false, code: "not_host" };
    let s = this.chat.stream;
    if (write && !all) {
      // A delayed individual edit must not undo a newer global choice in either host tab.
      if (s !== before || partial && !partners.has(msg.id)) return { ok: false, code: "unavailable" };
      if (!partners.has(msg.id) || s.paused.includes(msg.id)) return { ok: false, code: "not_allowed" };
      // A home that emptied during the stream can become occupied again.
      const exceptions = (s.exceptions || []).filter(id => id !== msg.id);
      if (msg.on !== s.linked) {
        if (exceptions.length >= STREAM_OVERRIDES_MAX) return { ok: false, code: "full" };
        exceptions.push(msg.id);
      }
      s = { ...s, exceptions };
      this.changeLinks(s);
    }
    await this.#streamPartnerNames(partners.values());
    if (!own() || this.chat.stream.key !== key) return { ok: false, code: "not_host" };
    s = this.chat.stream;
    return { ok: true, reply: { streamLinks: { key, partial, linked: s.linked, overrides: !!s.exceptions?.length, revision: s.revision || 0,
      partners: Array.from(partners.values(), ({ id, login, display, quiet }) => ({ id, login, display: display || login || "GitHub #" + id.slice(3),
        on: chatMembersRoom.allows(s, id), paused: s.paused.includes(id) || !!quiet, unknown: quiet === null, removed: this.roles.isRemoved(id) })) } } };
  }

  changeLinks(s) {
    s.revision = (s.revision || 0) + 1;
    this.chat.stream = s;
    this.background(this.ctx.storage.put("chat", this.chat));
    this.tellYouId(s.host);
    this.reportMembers(true);
  }

  endStreamLinks() {
    delete this.chat.pauseLinksFor;
    if (!this.chat.stream) return;
    const host = this.chat.stream.host;
    delete this.chat.stream;
    this.tellYouId(host);
  }

  /** The visitor's own standing: the roster's, and in a chat their rank, request and an invite's expiry. */
  youFor(connId) {
    const you = this.model.youOf(connId);
    const c = this.model.conns.get(connId);
    if (!this.roles || !c) return you;
    const now = Date.now(), invite = this.roles.inviteUntil(c.id, now);
    if (this.roles.host === c.id && this.stopEndsChat()) you.stopEndsChat = true;
    const s = this.chat.stream;
    if (s?.host === c.id && this.roles.host === c.id) { you.streamKey = s.key; you.linkRevision = s.revision || 0; }
    return { ...you, rank: this.roles.rankOf(c.id), request: this.roles.requestOf(c.id, now), ...(invite ? { inviteUntil: invite } : {}) };
  }

  chatInfo() {
    const { id, title, zone, startedAt } = this.chat;
    return { id, title, zone, startedAt, ...(zone === "live" ? { gameplay: this.gameplay.info() } : {}), host: this.roles.host, cohosts: this.roles.cohosts, offers: this.roles.offers, throws: this.throws.settings(), open: this.roles.open };
  }

  /** The chat's own word changed (its host, co-hosts, an open stage): everyone in it hears `{ type: "chat", chat }`. */
  sendChatInfo() {
    this.reportMembers();
    const text = JSON.stringify({ type: "chat", chat: this.chatInfo() });
    for (const c of this.model.conns.values()) { const ws = this.sockets.get(c.connId); if (ws && c.zone) this.send(ws, text); }
  }

  /**
   * What the Chats list's preview shows before anyone joins: the chat, its stage (the host, co-hosts and speakers, in the
   * chat's own order) and how many listen and wait. Public to anyone signed in, as the chat itself is; never a socket.
   */
  preview() {
    if (!this.chat || this.roles.ended) return null;
    const snap = this.model.snapshot(this.zoneOf()), stage = [];
    let listeners = 0;
    for (const row of snap.rows) {
      if (row.rank || row.role === "speaker") { const r = appRow(row); delete r.request; delete r.askedAt; stage.push(r); }
      else listeners++;
    }
    return { chat: this.chatInfo(), stage, listeners, requests: this.roles.queue().length };
  }

  // Online Oogas can find an island listener or an active speaker. A held row, an unjoined
  // socket and a listener in the standalone app alone never identify a room.
  playerCall(player) {
    if (!this.chat || this.roles.ended || this.roles.isRemoved(`gh:${player}`)) return null;
    const p = this.model.people.get(`gh:${player}`);
    if (!p) return null;
    const now = Date.now();
    let joinedAt = 0;
    for (const c of p.conns.values()) {
      if (c.zone !== this.zoneOf() || c.authUntil <= now || this.sockets.get(c.connId)?.readyState !== 1 ||
          now - this.heardOf(c.connId) >= SILENT_MS) continue;
      if (c.lease?.state === "active") return { stage: true, joinedAt: c.lease.since };
      if (c.principal === `ob_${player}`) joinedAt = Math.max(joinedAt, c.joinedAt);
    }
    return joinedAt ? { stage: false, joinedAt } : null;
  }

  present(id) { const p = this.model.people.get(id); return !!p && p.conns.size > 0; }
  /**
   * When a connection was last heard: its last frame here, or the last ping the runtime answered for it, whichever is
   * later. One with no word at all yet (a woken object's socket before its first ping) counts from the first look.
   */
  heardOf(connId) {
    const ws = this.sockets.get(connId), pinged = ws && this.ctx.getWebSocketAutoResponseTimestamp ? this.ctx.getWebSocketAutoResponseTimestamp(ws) : null;
    const at = Math.max(this.heard.get(connId) || 0, pinged ? pinged.getTime() : 0);
    if (at) return at;
    const now = Date.now();
    this.heard.set(connId, now);
    return now;
  }
  /** Whether anyone holds the stage in this chat: a lease, or a host's or co-host's rank. */
  stageHeld() {
    for (const c of this.model.conns.values()) if (c.lease || this.roles.rankOf(c.id)) return true;
    return false;
  }
  /** A chat's connections silent past SILENT_MS go as if they had closed, counted from when they were last heard. */
  sweepSilent(now) {
    if (!this.chat) return;
    for (const c of [...this.model.conns.values()]) {
      const heard = this.heardOf(c.connId);
      if (now - heard < SILENT_MS) continue;
      this.close(c.connId, CLOSE.silent, "silent", heard);
    }
  }
  touchId(id) { if (this.chat && this.model.people.has(id)) this.model.touch(id, this.zoneOf()); }
  /** The model zone a chat's roster lives in (`rosterZone`). */
  zoneOf() { return rosterZone(this.chat.zone); }
  tellYouId(id, reason = "") { const p = this.model.people.get(id); if (p) for (const connId of p.conns.keys()) this.tellYou(connId, reason); }

  async rolesChanged() {
    if (this.chat.video && this.roles.host !== "gh:" + this.chat.video.id) await this.endGameplay();
    // Setup choices belong only to the host who made them, even before the camera is ready.
    if ((this.chat.pauseLinksFor && this.chat.pauseLinksFor !== this.roles.host) ||
        (this.chat.stream && this.chat.stream.host !== this.roles.host)) {
      this.endStreamLinks();
      this.background(this.ctx.storage.put("chat", this.chat));
      this.reportMembers(true);
    }
    this.gameplay.sweep(Date.now());
    await this.ctx.storage.put("roles", this.roles.save());
    this.listed();
  }

  /** A lease ended: the speaker's place on the stage goes, or is held, and their voice is free for another chat. */
  stageLeft(id, voluntary, at = Date.now()) {
    // Going back to listening on their own word: a quiet hold of their row ends with the place it stood for.
    if (voluntary) this.unquiet(id);
    // A place held for a drop counts from when it went (`at`, the last ping for a drop noticed late).
    const ended = this.roles.leaseEnded(id, voluntary, at);
    if (ended.changed) this.background(this.rolesChanged());
    // A co-host who left the stage is a listener with the offer back (their slot kept): they and everyone hear so.
    if (ended.reinstated) this.cohostReinstated(id);
    if (this.chat && this.env.CHATS) this.background(this.env.CHATS.getByName(DIRECTORY_NAME).release(id, this.chat.id).catch(() => {}));
    this.tellIsland(id, false);
  }



  /**
   * Both presence rooms hear when a GitHub account takes or leaves this chat's stage (room.js). A
   * word the Room did not take is kept (`islandWords`, stored) and sent again from the alarm until it does.
   */
  tellIsland(id, on) {
    if (!this.chat || !this.env.ROOM || !id.startsWith("gh:")) return;
    const word = { on, chat: this.chat.id };
    this.islandWords.set(id, word);
    this.background(this.sendIsland(id, word));
  }

  async sendIsland(id, word) {
    if (!word || !word.chat || !this.env.ROOM) return;
    let told = false;
    try {
      const split = multiplayerRuntime(this.env) && this.env.SITE_VOICE === "1" &&
        (this.env.MOVEMENT_HOST === "partitioned" || this.env.MOVEMENT_HOST === "drain");
      const replies = await Promise.all((split ? ["island"] : ["island", "emberden-aquarium"]).map(async name =>
        this.env.ROOM.getByName(name).chatVoice(Number(id.slice(3)), word.chat, word.on)));
      told = replies.every(reply => reply.ok === true);
    } catch { told = false; }
    if (told && this.islandWords.get(id) === word) this.islandWords.delete(id);
    await this.ctx.storage.put("islandWords", [...this.islandWords]);
    if (!told) await this.scheduleAlarm();
  }

  /**
   * This chat for the island's Online Oogas, from everyone with a row here (a quiet hold's too): its title, how many
   * speak and listen, and who of them through Ooga Chat's app (`via`), whom the island's "N online" adds and its Online
   * Oogas names in its Ooga Chat group (`people`: their logins and names, speakers first, at most PEOPLE_MAX).
   */
  summaryOf() {
    const { speakers, listeners } = this.tally(), ids = [], people = [];
    // Every account here through Ooga Chat's app, for the island's "N online" (each once there, players left out); as many
    // as the chat's own limits let in.
    for (const r of this.model.zones[this.zoneOf()].rows.values()) {
      if (r.via !== "app") continue;
      ids.push(r.id);
      people.push({ id: r.id, login: r.login, display: r.display, speaking: !!(r.rank || r.role === "speaker") });
    }
    people.sort((a, b) => b.speaking - a.speaking);
    // During handover the previous camera can still be draining. A new host needs their own ready publication.
    const publisher = this.chat.stream?.host === this.roles.host && this.gameplay.info().phase === "live" ? this.roles.host : null;
    // Use the room's original public start time, even after a camera pause or a switch from Voice Only.
    const stream = this.chat.stream && { ...this.chat.stream, startedAt: this.chat.startedAt,
      removed: chatMembersRoom.exclusions(this.roles.removedIds()) };
    return { ...(publisher ? { publisher } : {}), ...(stream ? { stream } : {}), title: this.chat.title, speakers, listeners, ids, people: people.slice(0, PEOPLE_MAX) };
  }

  /**
   * Who speaks and who listens, as everyone sees the chat: its host and co-hosts are speakers whether or not they are on
   * the stage now (as its preview shows them), everyone else by their row.
   */
  tally() {
    let speakers = 0, listeners = 0;
    for (const r of this.model.zones[this.zoneOf()].rows.values()) if (r.rank || r.role === "speaker") speakers++; else listeners++;
    return { speakers, listeners };
  }

  /**
   * The island room hears this chat's title and counts as they change (room-chat-members.js): one report in flight, at
   * least MEMBERS_GAP_MS apart, a one-shot timer sending a burst's last change, and nothing while they are what it was
   * told. Explicit link changes queue immediately so a quick pause and resume deliver both transitions.
   * The alarm or a wake retries a missed report, even in a quiet chat. The end's zeros are `sendGone`'s.
   */
  reportMembers(immediate = false) {
    const M = this.members;
    if (!this.chat || !this.roles || this.roles.ended || !this.env.ROOM) return;
    M.due = true;
    if (!immediate && (M.timer || M.busy)) return;
    if (M.timer) { clearTimeout(M.timer); M.timer = 0; }
    const wait = immediate ? 0 : M.at + MEMBERS_GAP_MS - Date.now();
    if (wait > 0) { M.timer = setTimeout(() => { M.timer = 0; this.reportMembers(); }, wait); return; }
    M.due = false;
    const report = this.summaryOf(), sig = JSON.stringify(report), id = this.chat.id;
    if (!immediate && !M.failed && sig === M.sent) return;
    M.at = Date.now(); M.busy = true;
    const queued = M.queue = M.queue.then(async () => {
      let told = false;
      try {
        const reply = await rpcValue(this.env.ROOM.getByName("island").chatMembers(id, report.title, report.speakers,
          report.listeners, report.ids, report.people, ...(report.stream ? [report.publisher || null, report.stream] : report.publisher ? [report.publisher] : [])));
        told = reply?.ok === true;
      } catch { /* the alarm retries the latest state */ }
      if (told) {
        M.sent = sig;
        if (M.failed) {
          M.failed = false;
          await this.ctx.storage.delete("membersPending");
        }
      } else if (!this.roles.ended) {
        if (!M.failed) {
          M.failed = true;
          await this.ctx.storage.put("membersPending", true);
        }
        await this.scheduleAlarm();
      }
    }).then(() => { if (M.queue === queued) { M.busy = false; if (M.due) this.reportMembers(); } });
    this.background(M.queue);
  }

  // The former Room may still be on the prior version during rollout. Keep retrying until it confirms.
  async retireWorld() {
    if (!this.retiring || !this.env.ROOM) return;
    try {
      if (!(await this.env.ROOM.getByName(chatName(this.retiring)).copyEnd())?.ok) return;
    } catch { return; }
    await this.ctx.storage.delete("copyGone");
    this.retiring = null;
  }

  /** The chat ended: the island room drops it. Not taken, the word is kept and the alarm sends it again. */
  async sendGone() {
    const chat = this.members.gone;
    if (!chat || !this.env.ROOM) return;
    let told = false;
    try { told = (await this.env.ROOM.getByName("island").chatMembers(chat, "", 0, 0, [], [])).ok === true; } catch { told = false; }
    if (!told || this.members.gone !== chat) return;
    this.members.gone = null;
    await this.ctx.storage.delete("membersGone");
  }

  /** The quiet holds as they stand, stored so a wake keeps the rows clients hold. */
  async saveQuiet() {
    const list = this.model.quietList();
    if (list.length) await this.ctx.storage.put("quiet", list);
    else await this.ctx.storage.delete("quiet");
  }

  /** A speaker publishing again after a failure: their row stands while they do (`publish/close` with `recover`). */
  holdQuiet(connId) {
    // As long as their place on the stage is held: a slow recovery never shows them as a listener or moves their tile.
    if (this.roles && !this.roles.ended && this.model.hold(connId, Date.now() + STAGE_HOLD_MS)) this.background(this.saveQuiet());
  }

  /** Someone held quietly whom a host moved, removed, or another chat took: their row shows what is true now. */
  unquiet(id) {
    if (this.model.expire(0, id).length) this.background(this.saveQuiet());
  }

  /** One voice an account across every chat: taking the stage here ends its lease in the chat it last spoke in. */
  claimVoice(id) {
    this.tellIsland(id, true);
    if (!this.env.CHATS) return;
    const here = this.chat.id;
    this.background((async () => {
      const before = await this.env.CHATS.getByName(DIRECTORY_NAME).claim(id, here);
      if (before && before !== here) await this.env.AUDIENCE.getByName(chatName(before)).yieldVoice(id);
    })().catch(() => {}));
  }

  /** Another chat took this account's voice: its lease here ends, as a move. */
  async yieldVoice(id) {
    this.unquiet(id);
    const p = this.model.people.get(id);
    if (!p) { await this.flush(); return { ok: true }; }
    for (const c of [...p.conns.values()]) {
      if (!c.lease) continue;
      const lease = this.model.endLease(c.connId);
      this.save(c.connId);
      this.leaseEnded(c.connId, lease, "moved");
      this.tellYou(c.connId, "moved");
    }
    await this.flush();
    return { ok: true };
  }

  /** A notice to every connection of `ids` (null: everyone in the chat). */
  notify(ids, notice) {
    const text = JSON.stringify({ type: "notice", ...notice });
    for (const c of this.model.conns.values()) {
      if (ids && !ids.includes(c.id)) continue;
      const ws = this.sockets.get(c.connId);
      if (ws) this.send(ws, text);
    }
  }

  managers() { const R = this.roles; return [R.host, ...R.cohosts]; }

  cohostReinstated(id) {
    this.touchId(id);
    this.tellYouId(id);
    if (this.roles.offers.includes(id)) this.notify([id], { kind: "cohost_offer", again: true });
    this.sendChatInfo();
  }

  /**
   * Who is removed, for hosts and co-hosts alone (`{ type: "removed", list: [{ id, at, login, display }] }`, earliest
   * first): the list Allow back works from, since a removed person has no row. `ids`: only these (a new manager).
   */
  sendRemoved(ids = null) {
    if (!this.roles) return;
    const managers = this.managers().filter((id) => !ids || ids.includes(id));
    this.notifyRaw(managers, { type: "removed", list: this.roles.removedList() });
  }

  notifyRaw(ids, msg) {
    const text = JSON.stringify(msg);
    for (const c of this.model.conns.values()) {
      if (!ids.includes(c.id)) continue;
      const ws = this.sockets.get(c.connId);
      if (ws) this.send(ws, text);
    }
  }

  /** A host's or a listener's message in a chat (CHAT_OPS), checked whole: an unknown or malformed one is refused. */
  async chatOp(c, msg) {
    const R = this.roles, me = c.id, now = Date.now();
    const target = typeof msg.id === "string" && ID.test(msg.id) ? msg.id : null;
    if (TARGETED.has(msg.type) && !target) return { ok: false, code: "malformed" };
    if ((msg.type === "answer" || msg.type === "cohost" || msg.type === "open") && typeof (msg.type === "answer" ? msg.approve : msg.on) !== "boolean") return { ok: false, code: "malformed" };
    if (msg.type === "cohostAnswer" && typeof msg.accept !== "boolean") return { ok: false, code: "malformed" };
    const conns = (id) => { const p = this.model.people.get(id); return p ? [...p.conns.values()] : []; };
    const speaking = (id) => conns(id).some((o) => o.lease && o.lease.state === "active");
    let res;
    switch (msg.type) {
      case "streamLinks": return this.streamLinks(c, msg);
      case "ask":
        res = R.ask(me, now, conns(me).some((o) => o.lease));
        // On an open stage an ask is approved at once: the asker is invited, and hosts hear nothing to answer.
        if (res.ok && res.invited) { this.touchId(me); this.notify([me], { kind: "invited", by: R.host, until: R.inviteUntil(me, now), open: true }); this.tellYouId(me); }
        else if (res.ok && res.changed) { this.touchId(me); this.notify(this.managers(), { kind: "asked", id: me }); }
        break;
      case "open":
        res = R.setOpen(me, msg.on, now);
        if (res.ok && res.changed) {
          for (const id of res.invited) { this.touchId(id); this.notify([id], { kind: "invited", by: me, until: R.inviteUntil(id, now), open: true }); this.tellYouId(id); }
          this.sendChatInfo();
        }
        break;
      case "cancel": res = R.cancel(me); if (res.changed) this.touchId(me); break;
      case "decline": res = R.decline(me); if (res.changed) { this.touchId(me); this.notify(this.managers(), { kind: "not_now", id: me }); } break;
      case "invite":
      case "answer":
        res = msg.type === "invite" ? R.invite(me, target, now) : R.answer(me, target, msg.approve, now);
        if (res.ok && res.changed) {
          this.touchId(target);
          const invited = msg.type === "invite" || msg.approve;
          this.notify([target], invited ? { kind: "invited", by: me, until: R.inviteUntil(target, now) } : { kind: "declined", by: me });
          this.tellYouId(target);
        }
        break;
      case "mute":
        res = R.mute(me, target);
        if (res.ok && !speaking(target)) res = { ok: false, code: "not_speaking" };
        if (res.ok) {
          for (const o of conns(target)) if (o.lease && o.lease.state === "active") { this.model.setMic(o.connId, true, true); this.save(o.connId); }
          await this.media.prune();
          this.notify([target], { kind: "muted", by: me });
        }
        break;
      case "demote":
        res = R.demote(me, target);
        if (res.ok) {
          for (const o of conns(target)) {
            const lease = this.model.endLease(o.connId);
            if (!lease) continue;
            this.save(o.connId);
            this.leaseEnded(o.connId, lease, "demoted");
            this.tellYou(o.connId, "demoted");
          }
          this.unquiet(target);
          this.touchId(target);
          this.notify([target], { kind: "demoted", by: me });
        }
        break;
      case "cohost":
        // On: an offer the person answers. Off: an offer withdrawn, or a co-host made a plain speaker.
        res = R.setCohost(me, target, msg.on, now);
        if (res.ok && res.changed) {
          this.touchId(target);
          this.notify([target], { kind: res.offered ? "cohost_offer" : res.retracted ? "cohost_retracted" : "uncohost", by: me });
          this.tellYouId(target);
          this.sendChatInfo();
        }
        break;
      case "cohostAnswer":
        // Accepting makes them a co-host, free to take the stage at once (their page joins voice on that press).
        res = R.answerCohost(me, msg.accept, now);
        if (res.ok) {
          this.touchId(me);
          this.tellYouId(me);
          if (msg.accept) { this.notify(this.managers(), { kind: "cohost", id: me }); this.sendRemoved([me]); }
          else this.notify([R.host], { kind: "cohost_declined", id: me });
          this.sendChatInfo();
        }
        break;
      case "handover":
        if (this.chat.voice && me === R.host && (!await stillEligible(this.env, this.chat.voice) ||
            this.model.conns.get(c.connId) !== c)) return { ok: false, code: "unavailable", retryable: true };
        res = R.handover(me, target, now);
        if (res.ok) { this.touchId(me); this.touchId(target); this.notify(null, { kind: "host", id: target, by: me }); this.tellYouId(me); this.tellYouId(target); this.sendRemoved([target]); this.sendChatInfo(); }
        break;
      case "remove":
        res = R.remove(me, target, now, this.model.people.get(target)?.info);
        if (res.ok) {
          this.sendRemoved();
          this.notify([target], { kind: "removed", by: me });
          for (const o of conns(target)) this.close(o.connId, CLOSE.removed, "removed");
          this.unquiet(target);
        }
        break;
      case "allow":
        res = R.allowBack(me, target);
        if (res.ok) this.sendRemoved();
        break;
      case "end":
        res = R.end(me);
        if (res.ok && res.changed) { await this.rolesChanged(); await this.endChat("ended"); return res; }
        break;
      default: res = { ok: false, code: "malformed" };
    }
    if (res.ok && res.changed !== false) {
      if (this.chat.stream && (msg.type === "remove" || msg.type === "allow")) this.changeLinks(this.chat.stream);
      await this.rolesChanged();
    }
    return res;
  }

  /** What the clock changed in a chat: lapsed invites, the held host's hold run out (a new host, or the end). */
  async rolesTick(now) {
    if (this.chat.voice && this.roles.hostAway && this.roles.hostAway <= now &&
        !await stillEligible(this.env, this.chat.voice)) return this.endVoice();
    const t = this.roles.tick(now, (id) => this.present(id));
    for (const id of t.expired) { this.touchId(id); this.tellYouId(id); this.notify([id], { kind: "expired" }); }
    if (t.host) { this.touchId(t.host); this.notify(null, { kind: "host", id: t.host }); this.tellYouId(t.host); this.sendRemoved([t.host]); this.sendChatInfo(); }
    for (const id of t.reinstated) this.cohostReinstated(id);
    if (t.expired.length || t.host || t.ended || t.reinstated.length) await this.rolesChanged();
    if (t.ended) await this.endChat("host_left");
  }

  // Only the original payer can fund this chat. The sender seals one window before
  // accepting another. A simultaneous End waits for the replacement and closes it too.
  async renewVoice() {
    const voice = this.chat.voice;
    if (this.roles.ended) return;
    if (this.renewing) return this.renewing;
    // An upgrade can start just before voice's idle cutoff. A playing viewer
    // keeps the chat active even before the first video window settles.
    const active = this.chat.videoDelivered || this.chat.videoWatched ||
      this.chat.video?.stopAt > Date.now() && this.gameplay.watched();
    delete this.chat.videoDelivered;
    delete this.chat.videoWatched;
    this.renewing = finishMedia(this.env, voice, true, active).then(async next => {
      if (next) {
        this.chat.voice = next;
        await this.ctx.storage.put("chat", this.chat);
      } else voice.stopped = true;
    });
    try { await this.renewing; } finally { this.renewing = null; }
    if (voice.stopped) await this.endVoice();
  }

  async endVoice() {
    if (this.roles.ended) return;
    this.roles.end(this.roles.host);
    await this.rolesChanged();
    await this.endChat("ended");
  }

  // An older stream without a voice reservation cannot fall back to unmetered voice.
  stopEndsChat() {
    return this.chat.zone === "live" && !this.chat.voice && this.env.OOGA_PLUS_CHAT === "1" && !!this.env.VOICE_HOSTING;
  }

  async unlist() {
    try {
      if (!(await this.env.CHATS.getByName(DIRECTORY_NAME).end(this.directoryGone))?.ok) return;
    } catch { return; }
    await this.ctx.storage.delete("directoryGone");
    this.directoryGone = null;
  }

  /** The chat ends: everyone hears so, every socket closes, and it leaves the directory. */
  async endChat(reason) {
    const stopping = this.chat.video ? this.endGameplay() : this.gameplay.stop();
    const voice = this.finishVoice();
    this.throws.stop();
    this.textReceipts.clear();
    this.textBuckets.clear();
    this.notify(null, { kind: "ended", reason });
    for (const connId of [...this.sockets.keys()]) this.close(connId, CLOSE.ended, "ended");
    this.model.expire(Infinity);
    await this.flush();
    await Promise.all([stopping, voice]);
    if (this.env.CHATS) {
      this.directoryGone = this.chat.id;
      await this.ctx.storage.put("directoryGone", this.directoryGone);
      await this.scheduleAlarm();
      await this.unlist();
    }
    // The speakers' last words to the island (their island voice free again) go now; any the Room did not take stay,
    // with the chat they name, and the alarm sends them again even after the chat is gone.
    for (const [id, w] of [...this.islandWords]) await this.sendIsland(id, w);
    // The island's Online Oogas drop its members, after any report still on its way; kept until the Room takes it.
    const M = this.members;
    if (M.timer) { clearTimeout(M.timer); M.timer = 0; }
    if (this.env.ROOM) {
      M.gone = this.chat.id;
      await this.ctx.storage.put("membersGone", M.gone);
      await M.queue;
      await this.sendGone();
    }
    // Nothing else of an ended chat is kept: its title, host and every account id its roles named go (media cleanup's own
    // bookkeeping stays until it drains). Woken again, the object has no chat and refuses every socket as ended.
    await this.ctx.storage.delete(["chat", "roles", "meta", "world", "watch", "sourcesSig", "cloudsSig", "copy", "looks", "quiet", "handoffs", "throwSettings", "membersPending", ...(this.islandWords.size ? [] : ["islandWords"])]);
    await this.scheduleAlarm();
  }

  // Settle each sender within its own grace period, including when the other
  // sender is still finishing a renewal.
  async finishVoice() {
    if (this.renewing) await this.renewing;
    if (this.chat.voice && !this.chat.voice.stopped) await finishMedia(this.env, this.chat.voice, false);
  }

  // Only a fresh, confirmed upgrade can put a new host on air. Stop peers
  // synchronously before awaiting the sender or directory.
  async endGameplay() {
    const video = this.chat.video;
    delete this.chat.video;
    this.chat.zone = "none";
    this.endStreamLinks();
    this.gameplay.stop();
    if (!this.roles.ended) {
      await this.ctx.storage.put("chat", this.chat);
      this.listed();
      this.reportMembers(true);
    }
    if (!video) return;
    if (this.renewingVideo) await this.renewingVideo;
    if (!video.stopped) await finishMedia(this.env, video, false);
    // Stop, handover and a racing renewal all settle through this path.
    if (video.delivered && !this.roles.ended) {
      this.chat.videoDelivered = true;
      await this.ctx.storage.put("chat", this.chat);
    }
  }

  async renewVideo(video) {
    if (this.renewingVideo) return this.renewingVideo;
    const live = this.gameplay.info().phase === "live";
    const ready = await gameplayView(this.env, video.id, live);
    if (this.chat.video !== video || this.roles.ended || this.renewingVideo) return;
    // Neither Room may own the socket in the middle of a transfer. Retry
    // within the existing reservation, without extending the sender deadline.
    if (live && ready === null && Date.now() < video.stopAt) {
      video.renewAt = Math.min(video.stopAt, Date.now() + 1000);
      return;
    }
    if (ready !== true) return this.endGameplay();
    this.renewingVideo = finishMedia(this.env, video, true).then(async next => {
      video.stopped = true;
      if (this.chat.video !== video || this.roles.ended) {
        if (next) {
          await finishMedia(this.env, next, false);
          if (next.delivered) video.delivered = true;
        }
        return;
      }
      if (next) {
        if (video.delivered) this.chat.videoDelivered = true;
        this.chat.video = next;
        await this.ctx.storage.put("chat", this.chat);
      }
    });
    try { await this.renewingVideo; } finally { this.renewingVideo = null; }
    if (this.chat.video === video) await this.endGameplay();
  }

  // Order the reservation with listing updates. A counts change queued while we wait must not
  // put the room back in Voice Only. Check the socket and host again before committing the change.
  async beginGameplay(c, linkSpeakers = true, streamReset) {
    const current = () => !this.roles.ended && this.roles.host === c.id && this.model.conns.get(c.connId) === c && c.zone;
    const reserve = async () => {
      if (!current()) return "host_required";
      if (this.chat.zone !== "none") return "already_connected";
      const result = await this.env.CHATS.getByName(DIRECTORY_NAME).reserveLive(this.chat.id, c.id, this.chat.voice,
        Number.isSafeInteger(streamReset) ? streamReset : null);
      if (!result.ok) return result.code;
      if (result.allowance) return { allowance: result.allowance };
      if (!current()) {
        if (result.video) await releaseMedia(this.env, result.video);
        return "host_required";
      }
      if (result.video) {
        if (!await stillEligible(this.env, result.video) || !current() || !await activateMedia(this.env, result.video)) {
          await releaseMedia(this.env, result.video);
          return "unavailable";
        }
        if (!current() || this.chat.voice.stopAt <= Date.now()) {
          await finishMedia(this.env, result.video, false);
          return "host_required";
        }
        this.chat.video = result.video;
      }
      this.chat.zone = "live";
      this.chat.pauseLinksFor = linkSpeakers ? null : c.id;
      await this.ctx.storage.put("chat", this.chat);
      this.sendChatInfo();
      return "";
    };
    const pending = this.roomQueue.then(reserve).catch(() => "unavailable");
    this.roomQueue = pending;
    const error = await pending;
    // Release a reservation whose caller went away, including an unanswered directory call.
    this.listedSig = "";
    this.listed();
    if (this.chat.video) await this.scheduleAlarm();
    return error;
  }

  /** What the directory lists of this chat, sent whenever it differs from what it was last told. */
  listed() {
    if (!this.chat || !this.env.CHATS || this.roles.ended) return;
    const counts = this.tally(), host = this.model.people.get(this.roles.host);
    if (host) this.chat.hostInfo = { login: host.info.login, display: host.info.display || host.info.login, character: host.info.character || null };
    const entry = { zone: this.chat.zone, speakers: counts.speakers, listeners: counts.listeners, host: this.chat.hostInfo, hostId: this.roles.host, open: this.roles.open };
    const sig = JSON.stringify(entry);
    if (sig === this.listedSig) return;
    this.listedSig = sig;
    this.roomQueue = this.roomQueue.then(() => {
      entry.zone = this.chat.zone;
      return this.env.CHATS.getByName(DIRECTORY_NAME).update(this.chat.id, entry);
    }).catch(() => {
      if (this.listedSig === sig) this.listedSig = "";
    });
    this.background(this.roomQueue);
  }

  /**
   * A new chat, from chats.js once the directory has taken it: its id, title, zone and host, the host holding its two
   * minutes to connect. Opening the same chat again changes nothing; a different one is refused.
   */
  async open(meta) {
    if (this.chat) return { ok: !!meta && this.chat.id === meta.id };
    if (!meta || !CHAT_ID.test(meta.id) || typeof meta.title !== "string" || meta.title.length > CHAT_TITLE_MAX || !isChatLand(meta.zone) || !ID.test(meta.host)
      || !meta.hostInfo || typeof meta.hostInfo.login !== "string") return { ok: false };
    const now = Date.now();
    if (meta.zone === "live" && this.env.OOGA_PLUS_LIVE === "1" && !meta.video) return { ok: false };
    if (meta.video && (meta.zone !== "live" || !meta.voice || meta.video.session !== meta.voice.session ||
        meta.host !== "gh:" + meta.video.id || !await stillEligible(this.env, meta.video))) return { ok: false };
    if (meta.voice && (meta.zone === "live" && !meta.video || meta.host !== "gh:" + meta.voice.id ||
        !await activateMedia(this.env, meta.voice))) return { ok: false };
    if (meta.video && !await activateMedia(this.env, meta.video)) {
      await finishMedia(this.env, meta.voice, false);
      return { ok: false };
    }
    this.chat = { id: meta.id, title: meta.title, zone: meta.zone, startedAt: now,
      ...(meta.voice ? { voice: meta.voice } : {}), ...(meta.video ? { video: meta.video } : {}),
      pauseLinksFor: meta.zone === "live" && meta.linkSpeakers === false ? meta.host : null,
      hostInfo: { login: meta.hostInfo.login.slice(0, 39), display: String(meta.hostInfo.display || meta.hostInfo.login).slice(0, 50), character: meta.hostInfo.character || null } };
    this.roles = createRoles({ host: meta.host, now });
    if (meta.open === true) this.roles.setOpen(meta.host, true, now);
    Object.assign(this.limits, limitsOf(this.env, true));
    await this.ctx.storage.put({ chat: this.chat, roles: this.roles.save() });
    await this.scheduleAlarm();
    return { ok: true };
  }

  // --- the Room's and the bridge's calls (RPC) ---

  /**
   * The island's whole word on its players, newest `seq` wins: who publishes outdoors where, who is in its voice, and
   * `linked`, the island publications only each one's voice-link partners (`to`) may pull, wherever its player stands.
   */
  async world(seq, speakers, active, linked = []) {
    if (!Number.isSafeInteger(seq) || seq <= this.island.seq || !Array.isArray(speakers) || !Array.isArray(active)) return { ok: false };
    // With the island's `outdoor` switch off, no island publication is listed or pullable, whatever the Room sends.
    const allowed = bridgeFeatures(this.env).outdoor ? speakers : [];
    const clean = allowed.slice(0, 64).filter((s) => s && ID.test(s.id) && isZone(s.zone)).map((s) => ({
      id: s.id, zone: s.zone, mic: s.mic === "on" ? "on" : "muted", character: typeof s.character === "string" ? s.character.slice(0, 40) : null,
      hand: typeof s.hand === "string" ? s.hand.slice(0, 32) : "", speaking: s.speaking === true,
      // The publication to pull, by reference: kept here and given to no client.
      pub: s.pub && typeof s.pub.session === "string" && typeof s.pub.track === "string"
        ? { session: s.pub.session.slice(0, 64), track: s.pub.track.slice(0, 64), gen: Number.isSafeInteger(s.pub.gen) ? s.pub.gen : 0 } : null,
      info: { provider: "github", login: String(s.login || "").slice(0, 39), display: String(s.display || s.login || "").slice(0, 50), character: s.character || null,
        contributions: this.contributionOf(s.login) },
    }));
    // Linked island players and their partners; a publication by reference too, never listed in a roster and pulled
    // only by a partner's own connections. One in voice without a publication is named so its partners here are told
    // back (`hearingCounts`' `ears`).
    const links = (bridgeFeatures(this.env).outdoor && Array.isArray(linked) ? linked : []).slice(0, 64)
      .filter((l) => l && ID.test(l.id) && Array.isArray(l.to))
      .map((l) => ({ id: l.id, to: l.to.slice(0, 64).filter((to) => typeof to === "string" && /^gh:[1-9][0-9]{0,19}$/.test(to) && to !== l.id),
        pub: l.pub && typeof l.pub.session === "string" && typeof l.pub.track === "string"
          ? { session: l.pub.session.slice(0, 64), track: l.pub.track.slice(0, 64), gen: Number.isSafeInteger(l.pub.gen) ? l.pub.gen : 0 } : null }))
      .filter((l) => l.to.length);
    this.island = { seq, speakers: clean, active: active.slice(0, 64).filter((id) => ID.test(id)), linked: links };
    await this.ctx.storage.put("world", this.island);
    // Whether each identity holds an island source, before and after: one that gained or lost it is `denied` or
    // `eligible` again in every Ooga Chat tab it has open, which hears it now rather than at its next lease change.
    const held = (p) => !!(p.active || p.world), before = new Map();
    for (const p of this.model.people.values()) before.set(p.id, held(p));
    const ended = this.model.setWorld(this.island.speakers, this.island.active);
    const told = new Set();
    // A chat lease the island's own voice ended: the visitor joined voice there, so it moved.
    for (const { connId, lease } of ended) { this.save(connId); this.leaseEnded(connId, lease, "source_in_use"); this.tellYou(connId, "moved"); told.add(connId); }
    for (const p of this.model.people.values()) {
      if ((before.get(p.id) || false) === held(p)) continue;
      for (const connId of p.conns.keys()) if (!told.has(connId)) this.tellYou(connId);
    }
    await this.flush();
    // The Room's own word is when it can hear: anything it was not told before (a lost call) goes again now.
    this.sourcesChanged();
    this.listenersChanged();
    // A world publication gone or replaced: every subscription to the old one is closed at once. The answer names the
    // speakers whose subscriptions the SFU has not yet confirmed closed: the Room's `closed` for them waits (#667).
    await this.media.prune();
    this.media.announce();
    const pending = this.media.pending();
    // Report every retirement that finished meanwhile, by any path, before the pending list moves on.
    this.confirmRetired();
    await this.scheduleAlarm();
    if (clean.length) this.refreshContributions();
    return { ok: true, pending: [...pending], listeners: this.hearingCounts() };
  }

  /** An island world speaker's reaction (the Room's `react`), to Ooga Chat's clients in its zone (#668). */
  islandReaction(event) {
    if (!event || !ID.test(event.participantId) || !isZone(event.zone) || !globalThis.BL.reactionPolicy.valid(event.emoji)) return { ok: false };
    const now = Date.now();
    if (!this.zoneReaction(event.zone, now)) return { ok: false };
    const text = JSON.stringify({ type: "reaction", eventId: String(event.eventId).slice(0, 64), participantId: event.participantId, zone: event.zone,
      epoch: this.model.epoch, emoji: event.emoji, at: now, expiresAt: now + REACTION_MS });
    for (const c of this.model.conns.values()) if (c.zone === event.zone) { const ws = this.sockets.get(c.connId); if (ws) this.send(ws, text); }
    return { ok: true };
  }

  /** A canonical snapshot of a zone, for the Room's panels. */
  snapshot(zone) {
    if (!isZone(zone)) return null;
    return this.model.snapshot(zone);
  }

  /** Which zones the Room has panels open on; deltas go to it for those alone. */
  async watch(zones) {
    const next = new Set((Array.isArray(zones) ? zones : []).filter(isZone));
    this.watching = next;
    await this.ctx.storage.put("watch", [...next]);
    return { epoch: this.model.epoch };
  }

  /**
   * A principal's access ends (`logout`, `logout-all`, `deleted`) or narrows (`eligibility`): every socket of that
   * principal closes (4401) or, for eligibility, drops its lease and its right to ask again. Safe to repeat.
   */
  /**
   * An account renamed (renames.js): its rows take the new name in a delta, as any change does, so every roster, tile,
   * cloud and chat card shows it at once, and its sockets keep it through hibernation. `identity` is `gh:<id>`.
   */
  async renamed(identity, display) {
    const p = typeof identity === "string" ? this.model.people.get(identity) : null;
    if (!p || typeof display !== "string" || !display || display.length > 50 || p.info.display === display) return { renamed: 0 };
    this.model.setInfo(identity, { display });
    for (const connId of p.conns.keys()) this.save(connId);
    // A hosted chat's held speaker (disconnected, their place kept) lives in the stored quiet holds: written again, or a
    // wake would bring the old name back at the new revision.
    if (p.held) await this.saveQuiet();
    await this.flush();
    if (this.chat) this.listed();
    return { renamed: 1 };
  }

  async revoke(principal, reason) {
    if (!principal || !PRINCIPAL.test(principal.id)) return { revoked: 0 };
    let revoked = 0;
    for (const c of [...this.model.conns.values()]) {
      if (c.principal !== principal.id) continue;
      revoked++;
      if (reason === "eligibility") {
        c.eligible = false;
        const lease = this.model.endLease(c.connId);
        if (lease) this.leaseEnded(c.connId, lease, "revoked");
        this.save(c.connId);
        this.tellYou(c.connId);
      } else this.close(c.connId, CLOSE.auth, reason === "deleted" ? "account_deleted" : "signed_out");
    }
    await this.flush();
    // A host signed out starts the hold, which only the alarm ends.
    if (revoked) await this.scheduleAlarm();
    return { revoked };
  }

  stats() {
    const zones = {};
    for (const zone of ZONES) zones[zone] = { ...this.model.counts(zone), rows: this.model.zones[zone].rows.size, rev: this.model.zones[zone].rev };
    return { epoch: this.model.epoch, connections: this.model.conns.size, zones, watching: [...this.watching] };
  }

  // The Inspector, when a viewer connects: report now, as the Room does.
  inspectWatch(until) {
    this.inspect.watch(until);
  }

  // A world speaker's contribution total, for ordering only: Oogatron's counts, read at most every ten minutes.
  contributionOf(login) {
    const map = this.contributions.map;
    return map && typeof login === "string" ? map.get(login.toLowerCase()) ?? null : null;
  }

  refreshContributions() {
    if (this.contributions.pending || Date.now() - this.contributions.at < CONTRIBUTIONS_MS) return;
    this.contributions.at = Date.now();
    this.contributions.pending = (async () => {
      try {
        const snapshot = await readContributorSnapshot(oogatron(this.env));
        const map = new Map();
        for (const row of Array.isArray(snapshot.contributors) ? snapshot.contributors : []) {
          if (!row || typeof row.login !== "string" || !row.counts) continue;
          let total = 0;
          for (const value of Object.values(row.counts)) if (Number.isSafeInteger(value) && value > 0) total += value;
          map.set(row.login.toLowerCase(), total);
        }
        this.contributions.map = map;
        for (const s of this.island.speakers) this.model.setInfo(s.id, { contributions: this.contributionOf(s.info.login) });
        await this.flush();
      } catch { /* ordering only: unknown totals sort last */ } finally { this.contributions.pending = null; }
    })();
    this.background(this.contributions.pending);
  }
}
