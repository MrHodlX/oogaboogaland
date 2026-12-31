// Each Room instance holds the sockets for one place, including the island and Ember Den Aquarium. The Worker is its
// only door (`/room`), and it hands over who the player is in x-player-* headers after checking the
// session; nothing a client sends can change its identity. Ported from the OBL-Audio prototype:
// hibernatable sockets with attachments, a snapshot at most 15 times a second while anything moves, an
// alarm sweeping silent sockets once a minute, and one socket per player, where a newer one kicks the older with `replaced`.
// Every claim on an Ooga or gorilla passes `claimRefusal` against this Room's embedded cast.
// Voice: the room alone talks to the Realtime SFU (the secret stays here), decides who hears whom
// (`voicePeers`: both driving a body in the same place) and re-checks it on every pull, so a page never
// learns another player's session and cannot pull a voice it may not hear.
// NPCs: the room elects one page as host (`electHost`), relays its binary pose frames to every other
// page showing the island, and keeps the latest frame for pages that arrive or come back.
// Cost: the room hibernates whenever nothing is happening, so no timer runs while idle: a snapshot is a
// one-shot flush scheduled by a pose, voice lists are sent when who hears whom can change, and the host
// is told how many pages follow it (`host { id, followers }`) so a lone host sends no frames, and who is
// in voice or muted goes out (`vstate`) only when it changes, as health does (`hp`). The last voice list
// each player was sent lives in its attachment (`sent`), so a woken room still knows what every page holds.
// Voice the room closed and the SFU has not confirmed retries from the alarm, after the last player left too,
// until it succeeds or CLEANUP_MS passes; without an SFU, nothing wakes for it.
// Chat: each line is named from the session, rate limited per account across awake-room reconnects, sent to every socket and kept in a
// ring of the last CHAT_KEEP in memory alone, which a joiner gets after `welcome`. No durable chat storage: a room
// that hibernates, restarts or is redeployed wakes with an empty ring, and the lines are gone.
// Private conversations (#188): who invited whom, who talks to whom and whom each blocked live in the attachments
// (`pm`), so a woken room keeps them, and each account's blocks and rate limits outlive its reconnects while the room is
// awake (`pmAccounts`); the frames pass straight through and are never kept.
// Reactions: an emoji goes to the sender's zone and is never kept; the raised hand lives on the record and its
// attachment, so a woken room still shows it, and goes to everyone on a change. One bucket a record limits both.
// Voice links: each account's asks live in the room's storage, so a link outlives reconnects, sleep and deploys (see
// Voice links in protocol.js). Nothing runs for them while idle.
// The inspector (inspect-report.js): while INSPECTOR_IDS names an account, the room reports joins, drops with what
// caused them, zone and host changes and voice failures as they happen, and its state with the time since its last
// report, riding snapshots and the sweep; it adds no timer. Off, every call returns at once.

import { BedroomPrivacy } from "./bedroom-privacy.js";
import * as suiteHosting from "./ooga-plus-suites.js";
import * as protocol from "./protocol.js";
import { multiplayerRuntime } from "./multiplayer-runtime.js";
import { DurableObject } from "cloudflare:workers";
import { roomVoiceReceiver, receiverOffer, answerReceiver, cancelReceiverOffer } from "./room-voice-receiver.js";
import { wideAttachment, retireReceiver, restoreReceivers, saveVoiceJobs, loadVoiceJobs } from "./receiver-state.js";
import {
  LOCKABLE_ROOMS,
  bedroomHost, bedroomsEnabled, bedroomPrivacy, closedBedroomGates, interiors, outlook, rollers, pokerSuites, pokerService, pokerSlotFloor, TREASURY, CABINETS, hockey, block, BLOCK, duel, tessQueue, CLOSE_KICK, CLOSE_PROTOCOL, CLOSE_ERROR, CLOSE_RECONNECT, HOLD_MS, MAX_PLAYERS, MOVE_HZ, STALE_MS, SWEEP_MS, MEMBER_SWEEP_MS, CLEANUP_MS, TICK_HZ,
  NPC_FRAME_MAX, NPC_HZ, PROP_MAGIC, PROP_FEATURE, PROP_FRAME_MAX, PROP_HZ, POSE_SAVE_MS, OUTSIDE, HP_HZ, VOICE_TRACK, CHAT_HZ, CHAT_BURST, CHAT_BUCKET_KEEP, CHAT_RETRY_KEEP, CHAT_FEATURE,
  DOOR_ZONE, DOOR_ROOM, DOOR_GRANT_MS, DOOR_TRANSIT_MS, DOOR_PASS_MS, DOOR_HZ, DOOR_BURST, ROOM_LOCK_FEATURE, PIN_PASS_MS, PIN_TRIES, PIN_WAIT_MS, CONTROL_FRAMES, CONTROL_HZ, CONTROL_BURST, SHOT_HZ, SHOT_BURST, SWING_HZ, SWING_BURST, REACT_FEATURE, HAND_EMOJI_FEATURE, REACT_HZ, REACT_BURST,
  GHOST_MAGIC, inGhostArena, watchesGhost, DANCE_FEATURE, lighting,
  CHALK, CHALK_HZ, CHALK_BURST, CHALK_IDLE_MS, CHALK_SAVE_MS, CHALK_TELL_MS, CHALK_FEATURE,
  WALLET_CAP, WALLET_HZ, WALLET_BURST,
  PM_FEATURE, PM_HZ, PM_BURST, PM_INVITE_HZ, PM_INVITE_BURST, PM_CONTROL_HZ, PM_CONTROL_BURST, PM_INVITES, PM_BLOCKS, PM_ACCOUNT_KEEP,
  callFeatures, callOn, LINK_FEATURE, LINK_HZ, LINK_BURST, LINK_WANTS, LINK_ACCOUNTS, voiceLinked, restoreLinks, storedLinks, linkView, inVoice,
  chatLog, flooding, floodList, IDLE_MS, castIndex, bodyName, ownedBody, electHost, npcFollowers, claimRefusal, fromRail, toRail, tableListeners, parseClientMessage, playerFromHeaders, spawnPoint, takeToken, voicePeers,
  broadcastWire, BLEND, BLEND_HZ, seenTogether, sightOf, poseTier, TIERED_GROUPS, POSE_FULL, POSE_REDUCED, POSE_HELD, POSE_EVERY, inspectReporter, INSPECT_FEATURE, worldReporter, audienceRoom, commonsRoom, chatMembersRoom, islandShared, equipmentRoom, roomFeeds, sessionGone, cleanupPass, CLEANUP_BUDGET_MS,
  roomRoster, ROSTER_FEATURE, BedroomLaptop, laptopEnabled, VIDEO, AUDIO,
} from "./protocol.js";
import { randomToken, sha256Hex } from "./crypto.js";
import { actionBatch, recoverInteractions, interactionMessage } from "./interaction-recovery.js";
import { shareOutside, receiveOutside } from "./outside-events.js";
import { routeDuel, duelPose, duelDelivery, rememberDuelPose, admitDuelShot, admitDuelSwing } from "./outside-duels.js";
import { ground, clear, arrival } from "./prop-ground.js";
import { sweep, rockClear } from "./duel-sight.js";
import { getPlayer } from "./db.js";
import { venueRoster } from "./venue-roster.js";
import * as hunts from "./hunt-matches.js";
import { deliverHighscores } from "./highscore-store.js";
import { sitePrivate } from "./site-private.js";
import { sfuClient, turnCredentials } from "./sfu.js";
import { islandMotion } from "./island-motion.js";
import { fenced } from "./linked-zones.js";
import { movementAuthority } from "./movement-authority.js";
import { placeNotes } from "./place-note.js";
import { socketHome, splitIsland, venueName } from "./socket-home.js";
import { hubRelay } from "./hub-relay.js";
import { MOST, homeSeats } from "./partition-policy.js";
import { propWorld, propHome, PROP_ROOM } from "./prop-world.js";
import { relayHome, relayHub } from "../crowd/island-relay.js";
import { occupiedRooms } from "./world-homes.js";
import { publicCommons } from "./public-commons.js";
import { STUDIO_TRANSPORT, STUDIO_ZONE, STUDIO_OWNER, studioStage, studioState, studioHostAllowed, studioCanSpeak, studioPosition, studioSeatAllowed, studioSource } from "./studio-policy.js";
import CAST_ROWS from "./characters.gen.json";
import { venueMotion } from "./venue-motion.js";
import { knockRoom } from "./bedroom-access.js";
import { sweepRepositories } from "./character-repos.js";
import { forgetRoomVoice, roomVoice } from "./room-voice.js";
import { siteVoice } from "./site-voice.js";
import { readLinkPages, writeLinkPages } from "./voice-link-pages.js";
import { venueAudience, sendVenueAudience } from "./room-venue-voice.js";
import * as transferVoice from "./voice-transfer.js";
import * as voiceStage from "./voice-stage.js";
import { readFeed } from "./feed-sources.js";
import * as bedroomMoves from "./bedroom-moves.js";

const CLEANUP_JOBS_MAX = 64;
// A missed wake cannot wait for a minute-long sweep. A seat has 25 seconds left when its renewal falls due.
const SEAT_ALARM_GRACE_MS = 2500, HOME_BACKUP_MS = 20000, PASS_LOST_MS = 45000;
// A held player's socket while its page is away (`hold`): anything written to it goes nowhere, as to a socket closing,
// so every path that sends to a player or saves its attachment needs no word about holds.
const GONE = Object.freeze({ readyState: 3, send() { throw new Error("held"); }, serializeAttachment() {}, deserializeAttachment() { return null; }, close() {} });

// Only explicit validation failures may discard a stored value; I/O and handler faults never do.
class InvalidStoredValue extends TypeError {}
// A stored voice cleanup job as queueClose writes it; any other shape could never run.
const cleanupJob = (job) => !!job && typeof job === "object" && typeof job.session === "string" && job.session.length > 0
  && Array.isArray(job.mids) && job.mids.every((mid) => typeof mid === "string")
  && (job.midVersions === undefined || (!!job.midVersions && typeof job.midVersions === "object" && !Array.isArray(job.midVersions)))
  && (job.at == null || Number.isFinite(job.at)) && (job.revision === undefined || Number.isFinite(job.revision))
  && (job.inspectUntil === undefined || Number.isFinite(job.inspectUntil));

// How long each of the World Map's two load windows runs (`countLoad`), short enough that the map's CPU follows a
// change within a refresh or two, and the name its counts give Ooga Chat's community members, who report no zone.
const LOAD_MS = 2000, LOAD_CHAT = "ooga-chat";

// These deadlines stop the visitor waiting. A delayed release can still reach
// the other Room, so it also needs a short-lived, single-use departure ticket.
const ADMISSION_MS = 3000;
// The page can request only a named entrance. It cannot choose a numbered
// island, a private Sphere room, a Studio seat or an Arcade role this way.
const VENUES = new Map([
  ["timechain-sphere", ["DESTINATION_SPHERE", "sphere:"]],
  ["dsb-studio", ["DESTINATION_STUDIO", "studio:"]],
  ["arcade", ["DESTINATION_ARCADE", "arcade:"]],
  ["island-hq", ["DESTINATION_HQ", "hq:"]]
]);
const venueZone = zone => {
  if (zone === "hq" || zone === "hq-basement") return "island-hq";
  if (zone === DOOR_ZONE || DOOR_ROOM.test(zone)) return "timechain-sphere";
  if (zone === STUDIO_ZONE) return "dsb-studio";
  const group = BLEND.group(zone);
  return group === "arcade" || group === "ghost-arena" || group === "block-frenzy" ? "arcade" : null;
};
const VENUE_MESSAGES = new Set(["site-roster-resync", "back", "body", "zone", "pose", "hp", "visible", "mute", "call",
  "chat", "pm", "react", "hand", "link", "link-all", "shot", "swing"]);
const HQ_MESSAGES = new Set(["bedroom", "interior", "blend", "outlook"]);
const ARCADE_MESSAGES = new Set(["cabinet", "hockey", "bf", "blend"]);
async function admissionReply(call, wait = ADMISSION_MS) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Admission timed out")), wait);
  });
  try { return await Promise.race([call, deadline]); }
  finally { clearTimeout(timer); }
}

const CASINO_MESSAGES = new Set(["site-roster-resync", "back", "body", "pose", "hp", "visible", "mute", "call", "chat", "pm", "react", "hand", "link", "link-all",
  "gallery-lift", "lift", "poker-voice", "chair-invite", "treasury"]);
const AQUARIUM_LOCAL = new Set(["hand", "hp", "vstate", "call", "body"]);
const AQUARIUM_MESSAGES = new Set(["site-roster-resync", "gallery-lift", "back", "body", "pose", "hp", "visible", "suite", "mute", "call", "chat", "pm", "react", "hand", "link", "link-all"]);

export class Room extends DurableObject {
  static get propSurface() { return { ground, clear, sweep, ray: rockClear, arrival }; }

  constructor(ctx, env) {
    super(ctx, env);
    // Retire only the old per-chat namespace. Never restore its players as island visitors.
    this.retiredChat = /^chat:[A-Za-z0-9_-]{16}$/.test(ctx?.id?.name);
    if (this.retiredChat) {
      ctx.blockConcurrencyWhile(async () => {
        for (const ws of ctx.getWebSockets()) {
          try { ws.close(4404, "chat-ended"); } catch { /* already closing */ }
        }
        await ctx.storage.deleteAlarm();
        await ctx.storage.deleteAll();
      });
      return;
    }
    this.aquarium = ctx?.id?.name === "emberden-aquarium";
    this.casino = ctx?.id?.name === "emberden-casino";
    this.hq = ctx?.id?.name === "island-hq";
    if ((ctx?.id?.name === "island" || this.hq) && laptopEnabled(env) && bedroomPrivacy(env, ctx.id.name))
      this.laptop = new BedroomLaptop(this);
    this.suiteViews=[];this.rollers=rollers.fresh();
    if (this.aquarium) this.galleryTrips = [null, null];
    this.cast = castIndex(new.target.initialCast(ctx));
    this.inspect = inspectReporter(ctx, env, "Room", () => ctx.id.name, (detail) => this.inspectState(detail));
    // The World Map's live layer (world-report.js): who stands where, told to WorldWatch as it changes.
    this.world = worldReporter(ctx, env, () => this.worldView());
    this.pressure = this.inspect.islandPressure(env, ctx?.id?.name, Date.now());
    this.venueWire = this.inspect.venueWire(env, ctx?.id?.name);
    this.flushDue = 0;
    this.players = new Map();
    // An empty island in drain offers no bedrooms. Surviving sockets still need their old doors.
    const waking = ctx.getWebSockets();
    if ((ctx.id?.name === "island" || this.hq) && bedroomPrivacy(env, ctx.id.name) &&
        (waking.length || env.MOVEMENT_HOST !== "drain" || this.hq))
      this.bedrooms = new BedroomPrivacy(this, protocol);
    this.roster = roomRoster(this);
    // Accounts on a hosted chat's stage (docs/ooga-chat-hosts.md), GitHub id -> chat id: their island voice gives way.
    this.chatVoices = new Map();
    // Each live hosted chat's title and counts, as the chat last said (room-chat-members.js), for every page's Online Oogas.
    this.chatRosters = new Map();
    // Each player socket to its record, so a message finds its sender without reading the socket's attachment. Rebuilt
    // from the sockets on every wake, as `players` is; a record leaves both together (`drop`).
    this.sockets = new Map();
    if (env?.SITE_COMMONS === "1" && env.ROOM && splitIsland(env))
      this.publicChat = publicCommons(this);
    if (env?.MOVEMENT_CONTROL && env.MOTION_CONTROL && ctx.id?.name !== "island" && splitIsland(env)) {
      if (/^island:([1-9]|[12][0-9]|3[0-2])$/.test(ctx.id.name)) {
        this.islandName = ctx.id.name;
        this.homeTimer = env.HOME_TIMER === "1";
        this.motion = islandMotion(this);
        if (env.MOVEMENT_AUTHORITY === "1") {
          this.authority = movementAuthority(this, this.constructor.propSurface);
          this.placeNotes = placeNotes(this);
        }
        if (env.ROOM) this.hubRelay = hubRelay(this);
        if (env.ROOM && env.SERVER_PROPS === "1" && this.constructor.propSurface) {
          this.serverProps = propHome(this);
          this.islandRelay = relayHome(this);
        }
      }
      // Its own number: `capacity` is a venue's, and more than MAX_PLAYERS there means venue rules.
      if (this.islandName) this.homeSeats = MOST;
      if (this.islandName || venueName(ctx.id.name)) this.socketHome = socketHome(this);
      if (env.ROOM && env.SERVER_PROPS === "1") this.homeLinks = relayHub(this);
    }
    if (ctx.id?.name === "island" && multiplayerRuntime(env) && env.MOVEMENT_CONTROL && env.MOTION_CONTROL &&
        (env.MOVEMENT_HOST === "shadow" || env.MOVEMENT_HOST === "live")) this.motion = islandMotion(this);
    this.poseTimer = 0;
    this.highscoreRevisions = new Map();
    this.studio = studioState();
    this.cleanupJobs = [];
    // The EntropyLab chalkboard (chalk-board.js), who holds it ({ id, session, at }) and when it last went to storage.
    this.chalk = CHALK.board();
    this.chalkEditor = null;
    // The number of the last whole board sent. A woken Room counts on from the clock, so no number comes twice.
    this.chalkBoards = Date.now();
    this.chalkTimer = 0;
    this.chalkLate = 0;
    this.chalkDirty = false;
    this.chalkStored = false;
    this.spawnSlot = 0;
    this.dirty = false;
    this.flushTimer = 0;
    this.sfu = sfuClient(env, (ms, failed) => {
      this.inspect.count("sfu");
      this.inspect.count("sfuMs", ms);
      this.inspect.peak("sfuMax", ms);
      if (failed) this.inspect.count("sfuFail");
    });
    this.hostId = 0;
    this.followers = 0;
    this.lastNpc = null;
    this.crewFollowers = 0;
    this.floods = floodList();
    this.joins = new Map();
    // Staging pilot only. One pending seat per incoming account, scoped to the
    // upgrade itself.
    this.arrivals = env.ROOM && multiplayerRuntime(env) && env.DESTINATION_ADMISSION === "1" ? new Set() : null;
    this.splitCasino = !!this.arrivals && rollers.floorRoom(env) === "emberden-casino";
    // Never seat one casino per numbered island if the venue pilot is missing.
    this.partitionedIsland = multiplayerRuntime(env) &&
      (env.MOVEMENT_HOST === "partitioned" || env.MOVEMENT_HOST === "drain");
    this.venueUnavailable = this.partitionedIsland && !this.splitCasino;
    this.venue = VENUES.has(ctx?.id?.name) ? ctx.id.name : null;
    this.venues = this.partitionedIsland && this.arrivals
      ? [...VENUES.keys()].filter(name => env[VENUES.get(name)[0]] === "1") : [];
    // A venue keeps one door, game and permission authority. Island socket
    // homes cannot grow through the destination switch.
    const enabled = this.partitionedIsland && this.arrivals &&
      ((this.casino || this.aquarium) && this.splitCasino || this.venues.includes(this.venue));
    const limit = env.DESTINATION_CAPACITY;
    this.capacity = enabled && typeof limit === "string" && /^[1-9]\d{1,3}$/.test(limit) &&
      +limit > MAX_PLAYERS && +limit <= 1000 ? this.hq ? Math.min(128, +limit) : +limit : MAX_PLAYERS;
    this.departures = this.arrivals ? new Map() : null;
    // Pending entrants without a player record. The same account may
    // temporarily lose its record during replacement, but keeps its seat.
    this.pendingSeats = this.capacity > MAX_PLAYERS ? new Set() : null;
    if (this.capacity > MAX_PLAYERS) this.venueRoster = venueRoster(this, bodyName);
    // The chalkboard, cabinet seats, Tess's queue and hosted chats, one of each for every home (island-shared.js).
    this.shared = islandShared(this, { CHALK, CABINETS, OUTSIDE, tess: tessQueue, chats: chatMembersRoom });
    this.crossings = this.arrivals ? { attempts: 0, recovered: 0, reconciled: 0, conflicts: 0, failed: 0 } : null;
    this.chat = chatLog();
    this.chatId = 0;
    this.chatAccepted = new Map();
    this.chatBuckets = new Map();
    this.pmAccounts = new Map();
    this.links = new Map();
    // Consent remains intact. Pause only removes the extra hearing it grants.
    this.audibleLinks = this.bedrooms?.audibleLinks ||
      { get: id => this.players.get(id)?.linksPaused ? undefined : this.streamMasks?.get(id) || this.links.get(id) };
    this.linkRead = 0;
    // Until the stored voice links load, the island's word to the Audience waits (room-audience.js `world`): sent sooner,
    // it would name no linked partner and close every pull a partner in Ooga Chat holds.
    this.linksReady = false;
    // Until the stored receivers load, a woken socket names its checkpoint without the MIDs in it (receiver-state.js).
    this.receiversReady = false;
    this.doorQueue = [];
    this.doorActive = null;
    this.doorPasses = new Map();
    this.doorId = 0;
    // Locked Sphere rooms by number: { pin, passes: id -> ms the way in stays open }. Every page hears which rooms are
    // locked; only the players inside one hear its PIN. Every occupant's socket attachment carries its room's lock so
    // hibernation keeps it.
    this.roomLocks = new Map();
    this.pinTries = new Map();
    this.sweepAt = 0;
    this.cleanupAt = 0;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    // The pile's sound loop started once, for good: every page plays it at (now - loopEpoch), so all
    // hear the same crackle at the same moment. Stored, so a woken or redeployed room keeps the phase.
    this.loopEpoch = 0;
    // Each stored key is restored on its own (`restoring`): a throw inside this block resets the object, and the same
    // stored value would then fail every wake and every connect after it.
    ctx.blockConcurrencyWhile(async () => {
      if (ctx.id?.name === "island" && await ctx.storage.get("away") !== undefined) await ctx.storage.delete("away");
      await this.restoring("hockeyLimitsV1", (saved) => {
        if (saved !== undefined && !hockey.validLimits(saved)) throw new InvalidStoredValue("hockey limits are not their shape");
        return hockey.loadLimits(this, saved);
      });
      await this.restoring(null, () => hockey.restore(this), () => { this.hockeyTables = [null, null, null]; });
      await this.restoring(null, () => block.restore(this), () => { this.blockMatch = null; this.blockSeen = new Map(); });
      if (this.shared?.owner) await this.restoring("farSeats", (seats) => this.shared.restore(seats), () => {});
      // A numbered home copies the queue and the board from `island`. What it stored before is not theirs.
      if (!this.shared?.whole) await this.restoring("tessQueue", (stored) => tessQueue.restore(this, stored), () => { this.tessQueue = { entries: [], pose: null }; });
      await this.restoring("studio", async (studio) => {
        if (studio !== undefined && (!studio || typeof studio !== "object" || Array.isArray(studio))) throw new InvalidStoredValue("studio is not an object");
        this.studio = studio || studioState();
        if (!studioSource(this.studio.source)) { this.studio.source = studioState().source; this.studio.position = 0; this.studio.playing = false; this.studio.at = Date.now(); this.studio.revision++; this.studio.playbackRevision = (this.studio.playbackRevision || 0) + 1; await ctx.storage.put("studio", this.studio); }
        this.studio.position = studioPosition(this.studio, this.studio.at);
        const seated = id => { const p = this.players.get(id); return !!p && p.zone === STUDIO_ZONE && !!p.body && Number.isInteger(p.studioSeat) && !p.studioRevoked && !(this.studio.restrictedIds || []).includes(id); };
        this.studio.hands = [...new Set((Array.isArray(this.studio.hands) ? this.studio.hands : []).filter(seated))].slice(0, this.capacity);
        this.studio.invited = this.studio.mode === "qa" ? [...new Set((Array.isArray(this.studio.invited) ? this.studio.invited : []).filter(seated))].slice(0, this.capacity) : [];
      }, () => { this.studio = studioState(); });
      // Reading the records is part of the storage read, as the links' pages are below. A partial list must never reach
      // saveVoiceJobs, which would drop every job left out of it.
      let records;
      await this.restoring("voiceCleanup", (jobs) => {
        if (jobs?.individual === true) records = "individual";
        else if (Number.isSafeInteger(jobs?.slots) && jobs.slots > 0 && jobs.slots <= CLEANUP_JOBS_MAX + 2 * MAX_PLAYERS) records = jobs.slots;
        else if (jobs !== undefined && (!Array.isArray(jobs) || !jobs.every(cleanupJob))) throw new InvalidStoredValue("voiceCleanup is not a list of jobs");
        this.cleanupJobs = !records && jobs || [];
      });
      if (records) this.cleanupJobs = (await loadVoiceJobs(this, records)).filter(cleanupJob);
      if (this.wideReceiver() || multiplayerRuntime(this.env) && this.env.VOICE_WIDE === "drain" ||
          [...this.players.values()].some(p => p.voice?.wide))
        await restoreReceivers(this);
      this.receiversReady = true;
      // Ooga Chat's speakers the island's open outdoor grants hear (#666), as the Audience last sent them.
      await this.restoring("chatVoices", (stored) => {
        this.chatVoices = new Map((Array.isArray(stored) ? stored : []).filter((e) => Array.isArray(e) && Number.isSafeInteger(e[0]) && typeof e[1] === "string"));
      }, () => { this.chatVoices = new Map(); });
      if (this.shared?.home) await this.restoring("chatIds", (ids) => chatMembersRoom.restoreIds(this, ids), () => { this.chatRosters = new Map(); });
      else await this.restoring("chatMembers", (stored) => chatMembersRoom.restore(this, stored), () => { this.chatRosters = new Map(); });
      await this.restoring("chatSources", (sources) => { this.chatSources = audienceRoom.cleanSources(sources); },
        () => { this.chatSources = []; });
      // The clouds Ooga Chat speakers sit on (#668), as the Audience last sent them, at their revision.
      await this.restoring("clouds", (clouds) => {
        this.clouds = audienceRoom.cleanClouds(this, clouds && clouds.list);
        this.cloudsRev = clouds && Number.isSafeInteger(clouds.revision) ? clouds.revision : 0;
      }, () => { this.clouds = []; this.cloudsRev = 0; });
      await this.restoring("rollers",state=>{
        if(!state || state.layout!==rollers.LAYOUT)return;
        this.rollers=state;
        for(const g of state.grants.slice())if(!this.players.has(g.id) && !g.until)rollers.disconnect(state,g.id,Date.now());
        if(state.catch && !this.players.has(state.catch.id))rollers.disconnect(state,state.catch.id,Date.now());
        if(state.shaft && !this.players.has(state.shaft.id))state.shaft=null;
        state.chase=state.chase.filter(a=>this.players.has(a.id));
        this.advanceRollers();
      });
      if (this.aquarium) await this.restoring("galleryTrips", trips => {
        if (Array.isArray(trips) && trips.length === 2) this.galleryTrips = trips;
      });
      // Before the split, the island held these suites. Retire its roster
      // against the original generation before admitting any new visitors.
      if (!this.aquarium && env.GAMES) await this.restoring("suiteViews", async views => {
        if (!Array.isArray(views)) return;
        await Promise.all(views.map(async view => {
          if (!view) return;
          const name = "poker:" + pokerSuites.privateVenues[view.index] + ":v1";
          const host = env.GAMES.get(env.GAMES.idFromName(name));
          for (const id of view.members) await host.changeSuite(name, id, view.generation, "disconnect");
        }));
        await ctx.storage.delete("suiteViews");
      });
      if (this.aquarium) await this.restoring("suiteViews",views=>{
        if(!Array.isArray(views))return;
        this.suiteViews=views;
        for(const view of views)if(view)for(const id of view.members){
          const p=this.players.get(id);
          if(p?.suite?.index===view.index || p?.suiteEntry?.index===view.index)continue;
          this.background(this.suiteCommand({id},{op:"disconnect",index:view.index,generation:view.generation}));
        }
      });
      if ((this.aquarium || this.casino) && env.ROOM) {
        if (this.players.size) await this.refreshCommons();
      } else {
        // Reading the pages is part of the storage read. A partial graph must never reach saveLinks.
        let manifest;
        await this.restoring("voiceLinks", links => {
          if (links && Object.hasOwn(links, "pages")) manifest = links;
          else this.links = restoreLinks(links);
        });
        if (manifest) this.links = await readLinkPages(this, manifest);
      }
      // The links are here, and the players (rebuilt from their sockets below, which ran at the first await above): outdoor
      // grants held over a wake or a redeploy are checked again, taken back if the switch is now off, and the island's
      // word, held back until now, goes with every linked partner in it.
      // Rebuild pauses before the first partner list can reach Ooga Chat.
      if (this.bedrooms) await this.bedrooms.refresh();
      chatMembersRoom.syncLinks(this);
      this.linksReady = true;
      audienceRoom.restore(this);
      // A rollback must reach even a quiet receiver that survived a deployment.
      if ([...this.players.values()].some(p => p.voice?.suppress)) this.updateVoice();
      if (!this.shared?.whole) await this.restoring("chalk", async (chalk) => {
        const marks = chalk && CHALK.restore(chalk.marks);
        // A board stored before the board grew (no `v`) is widened as it loads; the next save stores it widened.
        if (marks) this.chalk = CHALK.board(chalk.v === CHALK.VERSION ? marks : CHALK.widen(marks));
        this.chalkStored = chalk !== undefined;
        // Older versions stored the original drawing too; it can always be rebuilt locally.
        if (this.chalkStored && CHALK.preset(this.chalk) === "original") {
          await ctx.storage.delete("chalk");
          this.chalkStored = false;
        }
      }, () => { this.chalk = CHALK.board(); this.chalkStored = false; });
      // Restore without rewriting unchanged values on every hibernation wake. The alarm persists
      // a new sweep deadline when it actually advances; the pile loop's phase is initialized once.
      for (const key of ["loopEpoch", "sweepAt"]) {
        await this.restoring(key, async (value) => {
          if (value !== undefined && !Number.isFinite(value)) throw new InvalidStoredValue(key + " is not a number");
          this[key] = value || (key === "loopEpoch" ? Date.now() : Date.now() + SWEEP_MS);
          if (!value) await ctx.storage.put(key, this[key]);
        }, () => { this[key] = key === "loopEpoch" ? Date.now() : Date.now() + SWEEP_MS; });
      }
      await this.restoring(null, () => {
        if (this.studio.onAir) {
          const owner = this.players.get(STUDIO_OWNER);
          if (owner?.zone !== STUDIO_ZONE || !owner.body || owner.held) {
            this.studio.onAir = false;
            this.studio.revision++;
            this.persistStudio();
          } else this.clearStudioStage();
        }
        if (this.studio.hostId && (!this.players.has(this.studio.hostId) || this.players.get(this.studio.hostId).zone !== STUDIO_ZONE || !studioHostAllowed(env, this.studio.hostId))) this.suspendStudio();
      });
      if (multiplayerRuntime(env) && env.VOICE_TRANSFER) await transferVoice.recoverTransfers(this);
      if (env.EQUIPMENT_ENABLED === "1") await this.restoring(null, () => equipmentRoom.refreshAll(this, true));
      if (this.players.size) this.roster?.changed();
      // Stored cleanup retries from an alarm due now, never inside this block: several bounded SFU calls can accumulate, and a
      // block past 30 s resets the island's only room, presence and voice with it.
      if (this.sfu && this.cleanupJobs.length) {
        this.cleanupAt = Date.now();
        await this.restoring(null, () => this.scheduleAlarm());
      }
      // Woken with players: read again what `island` keeps, now that this Room's own records are back.
      if (this.shared?.home && this.players.size) this.shared.arrived();
      // The island already restored its own chat snapshot. Replace any invitation
      // still on a surviving page, including while a remote pause check is pending.
      else if (this.shared) for (const p of this.players.values()) {
        if (!p.held && this.links.has(p.id)) this.sendLinks(p);
      }
    });
    // A woken room rebuilds its roster from the attachments its sockets carry. The runtime still lists a socket that is
    // closing, newest first, and a half-open one can stay closing for minutes: it must never take a player's record from
    // the socket that replaced it, or bring back a player evicted.
    for (const ws of waking) {
      if (ws.readyState > 1) continue;
      const a = ws.deserializeAttachment();
      // Ooga Chat's community members (room-commons.js) have no player record.
      if (a && a.community) { commonsRoom.restore(this, ws, a, Date.now()); continue; }
      if (a) { const p = this.record(ws, a, true); this.players.set(a.id, p); this.sockets.set(ws, p); }
    }
    if (this.venueRoster) for (const p of this.players.values()) this.venueRoster.index(p);
    outlook.restore(this, Date.now());
    // Old guest sockets can survive a deployment in hibernated attachments.
    // Use the ordinary departure path so peers drop their presence and voice.
    for (const p of this.players.values()) if (!ownedBody(this.cast, p.login, p.contributor, p.id)) this.evict(p, "revoked");
    // An upgrade may wake a socket inside the previous island's private room.
    // Retire its presence and media before rebuilding locks or replaying passes.
    if (this.partitionedIsland) for (const p of this.players.values()) {
      const privatePose = this.islandName && this.partitionedIsland &&
        (fenced(p.zone, p.x, p.y, p.z) || p.pet && fenced(p.zone, p.pet[0], p.pet[1], p.pet[2]) ||
          p.camera && fenced(p.zone, p.camera[0] / 100, p.camera[1] / 100, p.camera[2] / 100));
      if (privatePose || this.privateDoorClosed(this.roomOf(p.zone)) || this.wrongVenue(p.zone)) this.evict(p, "venue-unavailable");
      else if (p.door && p.door.dir === "in" && this.privateDoorClosed(p.door.room)) {
        p.door = null;
        this.send(p.ws, { t: "door", op: "denied", reason: "unavailable" });
      }
    }
    // A conversation stands only while both ends are here and hold each other; an invite only to someone here.
    for (const p of this.players.values()) {
      const pm = p.pm && typeof p.pm === "object" ? p.pm : {};
      const here = (id) => Number.isSafeInteger(id) && id !== p.id && this.players.has(id);
      p.pm = { inv: Array.isArray(pm.inv) ? pm.inv.filter(here).slice(-PM_INVITES) : [], open: here(pm.open) ? pm.open : 0,
        blocked: Array.isArray(pm.blocked) ? pm.blocked.filter((id) => Number.isSafeInteger(id)).slice(-PM_BLOCKS) : [] };
    }
    for (const p of this.players.values()) if (p.pm.open && this.players.get(p.pm.open).pm.open !== p.id) p.pm.open = 0;
    this.restoreDoor();
    this.hostId = this.hubRelay ? 0 : electHost(this.players.values(), 0, (p) => this.npcEligible(p));
    this.followers = npcFollowers(this.players.values(), this.hostId, (p) => this.npcEligible(p));
    this.crewFollowers = npcFollowers(this.players.values(), this.hostId, (p) => this.npcEligible(p) && p.crew);
    if (this.hq) {
      this.electBedReporter();
      // The previous reporter may still have its page open across a wake.
      for (const p of this.players.values()) if (p !== this.bedReporter)
        this.send(p.ws, { t: "bed-reporter", on: false });
    }
    this.inspect.woke(this.players.size);
    if (this.motion) for (const p of this.players.values()) this.motion.changed(p);
    if (this.socketHome) for (const p of this.players.values()) {
      // A lapsed or missing seat is not a newer tab. Close with a reason the page retries.
      if (!p.seat || p.seat.until <= Date.now()) this.evict(p, "stale");
      else this.socketHome.changed(p);
    }
    if (this.hubRelay && this.players.size) this.hubRelay.changed();
    if (this.publicChat && !this.publicChat.central && this.players.size) this.background(this.publicChat.seed(true));
    if(this.aquarium)this.scheduleSlotPull();
  }

  // A synthetic Room can supply its own cast before any socket attachment is restored.
  static initialCast() { return CAST_ROWS; }

  record(ws, a, restored = false) {
    // Restored sockets already had their welcome, even if the first equipment read failed.
    if (this.env?.EQUIPMENT_ENABLED === "1") a = { ...a, equipment: equipmentRoom.saved(this, a.equipment, a.login, a.id), equipmentReady: restored };
    return { ws, linksPaused: !!(a.manualPause || a.bedroomPending), voice: { pub: null, sub: null, track: null, gen: 0, mids: {}, pubMid: null }, muted: false, hand: false, handTone: 0, handEmoji: "", hp: 100, ko: false, g: null, gx: null, j: 0, w: 0, v: null, va: 0, sent: null, zone: this.aquarium ? "emberden-aquarium" : OUTSIDE, pokerVoice: null, pokerNear: null, inHub: false, visible: true, joinedAt: Date.now(), door: null, passes: [], roomLock: null, blendTo: null, blendK: 0, pm: { inv: [], open: 0, blocked: [] }, savedAt: 0, posePending: false, hereAt: Date.now(), ...a, bucket: { tokens: MOVE_HZ, at: Date.now() }, npcBucket: { tokens: NPC_HZ, at: Date.now() }, hpBucket: { tokens: HP_HZ, at: Date.now() }, blendBucket: { tokens: BLEND_HZ, at: Date.now() }, doorBucket: { tokens: DOOR_BURST, at: Date.now() }, chatBucket: this.chatBucketFor(a.id, Date.now()), seenAt: a.joinedAt || Date.now() };
  }

  // Read once, then restore that snapshot. Only a value rejected by explicit validation is deleted; a failed write or an
  // unexpected handler error keeps it. A read that fails is rethrown: the object resets and the next request tries again,
  // since running on a default would save that default over the stored value at the key's next write.
  async restoring(key, step, reset = null) {
    let stored;
    if (key) {
      try { stored = await this.ctx.storage.get(key); } catch (unread) {
        this.failed("restore", null, unread, { key, dropped: false, unread: true });
        throw unread;
      }
    }
    try { await step(stored); return; } catch (error) {
      let dropped = false;
      if (key && error instanceof InvalidStoredValue) {
        try { await this.ctx.storage.delete(key); dropped = true; }
        catch (again) { this.failed("restore", null, again, { key, dropped: false }); }
      }
      this.failed("restore", null, error, { key: key || "", dropped });
      if (dropped) {
        try { await step(undefined); return; } catch (again) { this.failed("restore", null, again, { key, dropped: false }); }
      }
      if (reset) reset();
    }
  }

  // A fault, counted and on the inspector each time, and in the Worker's log once per kind of fault for the object's life.
  // Only where it failed is logged (the error's name and stack frames), never its message, which can carry what a player sent.
  failed(where, p, error, fields) {
    const name = (error && error.name) || "Error";
    this.inspect.count("errors");
    this.inspect.event("error", p, { where, name, ...fields });
    const kind = where + ":" + (fields.t || fields.key) + ":" + name;
    this.logged ||= new Set();
    if (this.logged.has(kind) || this.logged.size >= 64) return;
    this.logged.add(kind);
    const frames = String((error && error.stack) || "").split("\n").slice(1, 5).map((line) => line.trim()).join(" | ");
    console.error("room: " + kind + (fields.dropped ? " (stored value dropped)" : fields.unread ? " (unread, room reset)" : "") + " at " + frames);
  }

  // Retain account debt across socket records, only while awake. Reclaim fully replenished
  // inactive accounts on demand; at capacity refuse new debt rather than evict depleted buckets.
  chatBucketFor(id, now) {
    const limit = this.publicChat?.central ? 1000 + CHAT_BUCKET_KEEP : Math.max(CHAT_BUCKET_KEEP, (this.homeSeats || this.capacity || 0) * 2);
    if (this.chatBuckets.size >= limit) for (const [account, bucket] of this.chatBuckets) {
      if (!this.players.has(account) && !commonsRoom.has(this, account) && bucket.tokens + (now - bucket.at) * CHAT_HZ / 1000 >= CHAT_BURST) this.chatBuckets.delete(account);
    }
    let bucket = this.chatBuckets.get(id);
    if (!bucket && this.chatBuckets.size < limit) {
      bucket = { tokens: CHAT_BURST, at: now };
      this.chatBuckets.set(id, bucket);
    }
    return bucket || null;
  }

  attachment(p) {
    const data = this.playerAttachment(p);
    this.attachmentSession?.(p, data);
    this.attachmentReceiver?.(p, data);
    return data;
  }

  playerAttachment(p) {
    const equipment = this.env?.EQUIPMENT_ENABLED === "1" ? { equipment: p.equipment || null, equipmentSession: p.equipmentSession || null, bedroomPose: !!p.bedroomPose } : {};
    const use = interiors.enabled(this.env) ? { interior: p.interior || null, bedroomPose: !!p.bedroomPose, homeBeds: p.homeBeds } : {};
    return { ...use, ...(p.manualPause || p.autoPause ? { manualPause: !!p.manualPause, autoPause: !!p.autoPause } : {}),
      ...(p.returnKey ? { returnKey: p.returnKey } : {}),
      ...(p.bedroomPending ? { bedroomPending: true } : {}),
      ...(p.outlook ? { outlook: p.outlook } : {}), ...(p.huntSeat ? { huntSeat: p.huntSeat } : {}), ...(p.suiteEntry ? {suiteEntry:p.suiteEntry} : {}), ...(p.suite ? {suite:p.suite, suiteResumed:!!p.suiteResumed} : {}), ...(p.exhibit ? {exhibit:p.exhibit} : {}), cabinet: p.cabinet || null, cabinetBucket: p.cabinetBucket || null, hockey: p.hockey || null, hockeyBuckets: p.hockeyBuckets || null, block: p.block || null, id: p.id, login: p.login, display: p.display, contributor: p.contributor, body: p.body, connectionToken: p.connectionToken, resumeKey: p.resumeKey, ...(p.nextArrival ? { nextArrival: p.nextArrival } : {}), studioSeat: p.studioSeat, studioRevoked: !!p.studioRevoked, x: p.x, y: p.y, z: p.z, yaw: p.yaw, g: p.g, gx: p.gx, j: p.j, f: p.f, pet: p.pet, w: p.w, sg: p.sg, v: p.v, va: p.va, r: p.r, d: p.d, voice: p.voice, muted: p.muted, call: !!p.call, hand: p.hand, handTone: p.handTone, handEmoji: p.handEmoji, hp: p.hp, ko: p.ko, sent: p.sent, zone: p.zone, pokerVoice: p.pokerVoice, pokerNear: p.pokerNear, inHub: p.inHub, props: !!p.props, crew: !!p.crew, hereAt: p.hereAt, visible: p.visible, joinedAt: p.joinedAt, door: p.door, passes: p.passes, roomLock: p.roomLock, pinTries: this.pinTries.get(p.id) || null, blendTo: p.blendTo, blendK: p.blendK, pm: p.pm, audienceZone: p.audienceZone || null, outdoor: p.outdoor || null, ...equipment, ...duel.saved(p) };
  }

  playerStatus(p) {
    return { voice: inVoice(p), muted: p.muted, hand: p.hand, handTone: p.handTone, handEmoji: p.handEmoji, hp: p.hp, ko: p.ko,
      ...(this.inCall(p) ? { call: true } : {}) };
  }

  cameraVisible(p, scope) {
    return !!(scope && p.camera && !p.held && p.body && p.zone === p.cameraZone &&
      broadcastWire.scope(p.zone) === scope && Date.now()-p.cameraAt < 800 && !p.suite && !p.suiteEntry &&
      this.chatRosters?.get(p.cameraChat)?.publisher === "gh:" + p.id);
  }

  view(p, scope = null) {
    return { ...(this.cameraVisible(p, scope) ? { bc:p.camera, cameraAt:p.cameraAt } : {}), id: p.id, login: p.login, display: p.display, body: p.body, zone: pokerSuites.zoneOf(p), x: p.x, y: p.y, z: p.z, yaw: p.yaw, g: p.g, gx: p.gx, j: p.j, f: p.f, pet: p.pet, w: p.w, sg: p.sg, v: p.v, va: p.va, r: p.r, d: p.d, ...this.playerStatus(p), blendTo: p.blendTo, blendK: p.blendK };
  }

  // Every message the room sends goes through here, players' and Ooga Chat members' alike, so the inspector's `out` and
  // `outBytes` are the room's whole outbound traffic (text counted by its length, a binary frame by its bytes).
  // The one place the room writes to a socket; a test scans the room's files for any other.
  send(ws, msg, snapshot = false) {
    let data;
    try {
      data = typeof msg === "string" || msg instanceof ArrayBuffer ? msg : JSON.stringify(msg);
      ws.send(data);
    } catch {
      // A socket closing under us is dropped by its close event.
      if (ws !== GONE) {
        this.inspect.meter?.failed();
        this.venueWire?.failed();
      }
      return false;
    }
    this.pressure?.sent(data);
    this.venueWire?.sent(data);
    this.inspect.meter?.sent(data, snapshot);
    this.inspect.count("out");
    this.inspect.count("outBytes", typeof data === "string" ? data.length : data.byteLength);
    const to = this.sockets.get(ws);
    this.countLoad(to ? pokerSuites.zoneOf(to) : LOAD_CHAT, false);
    return true;
  }

  // One message in from, or one send out to, a socket in `zone`, for the World Map's CPU estimate (world.js). Two
  // windows of LOAD_MS turn over as they are counted or read, so nothing runs on a timer and an idle room sleeps.
  countLoad(zone, inbound, now = Date.now()) {
    const load = this.turnLoad(now);
    let row = load.now.get(zone);
    if (!row) { row = { in: 0, out: 0 }; load.now.set(zone, row); }
    if (inbound) row.in++; else row.out++;
  }

  // The load's windows, the current one turned over once it has run LOAD_MS; the one before is kept with how long it
  // ran, however long a quiet room left it open, so a rate is always the true average over the span it reports.
  // The windows are made at their first count (`this.load`, memory only, gone with hibernation like the rest).
  turnLoad(now) {
    const load = this.load || (this.load = { at: now, now: new Map(), was: new Map(), wasMs: 0 });
    if (now - load.at >= LOAD_MS) {
      const was = load.was;
      load.was = load.now;
      load.wasMs = now - load.at;
      was.clear();
      load.now = was;
      load.at = now;
    }
    return load;
  }

  broadcast(msg, except = null) {
    const text = JSON.stringify(msg);
    const source = this.aquarium && AQUARIUM_LOCAL.has(msg.t) && this.players.get(msg.id);
    for (const p of this.players.values()) {
      if (p.ws !== except && (!source || pokerSuites.together(source, p))) this.send(p.ws, text, msg.t === "state");
    }
    if (source) return;
    if (msg.t === "chat" && this.publicChat?.central) {
      commonsRoom.relay(this, msg);
      this.publicChat.changed();
      return;
    }
    // The Commons and Online Oogas for Ooga Chat's contributors, without positions (room-commons.js).
    commonsRoom.relay(this, msg);
    if (msg.t === "chat" && !this.aquarium && !this.casino && !this.venue && this.env?.ROOM) {
      this.background(this.env.ROOM.getByName("emberden-aquarium").publicLine(msg));
      if (this.splitCasino) this.background(this.env.ROOM.getByName("emberden-casino").publicLine(msg));
    }
  }

  // Whether this Room's own cast and contributor rule give the account an Ooga (an Ooga Chat member is vouched for).
  memberOwns(login, id) {
    return !!ownedBody(this.cast, login, true, id);
  }

  broadcastZone(zone, msg) {
    const text = JSON.stringify(msg);
    for (const p of this.players.values()) if (p.zone === zone) this.send(p.ws, text);
  }

  // Whether anyone signed in is in the Ember Den (blackjack and the poker floor alike): a kept poker table plays on until nobody is.
  denOccupied() {
    for (const p of this.players.values()) if (p.zone === "emberden" || p.zone === "emberden-aquarium" || p.zone === "ember-den" || typeof p.zone === "string" && p.zone.startsWith("emberden.")) return true;
    return false;
  }

  // Only this Room sees the live B2 bodies. One shared timer while
  // occupied, no player ids, coordinates or client pull messages sent.
  scheduleSlotPull(beat) {
    if(this.slotTimer || !this.env.GAMES)return;
    const now=Date.now(),F=pokerSlotFloor;
    const index=beat===undefined?-1:F.pull(beat);
    const seat=index<0?null:F.seats[index].chair;
    let live=false,blocked=false;
    for(const p of this.players.values()){
      if(!p.body || p.held || p.suite || p.zone!=="emberden-aquarium" || !F.downstairs(p.y))continue;
      live=true;
      if(seat && Math.abs(p.y+27.6)<1 && (p.x-seat.x)**2+(p.z-seat.z)**2<.45**2)blocked=true;
    }
    if(!live)return;
    const next=Math.floor(now/F.beatMs)+1;
    this.slotTimer=setTimeout(()=>{
      this.slotTimer=0;
      this.scheduleSlotPull(next);
    },next*F.beatMs-now);
    if(seat && !blocked && beat===next-1){
      const games=this.env.GAMES;
      this.background(games.get(games.idFromName(F.host)).guestPull(beat));
    }
  }

  deckGuest(id) {
    const p=this.players.get(id),s=this.rollers;
    return !!p && !!p.body && !p.held && p.zone==="emberden" && rollers.deck(p) &&
      !!rollers.guest(s,id) && !rollers.controlled(s,id);
  }

  // The aquarium serializes both cars. One timestamp covers the closing doors,
  // travel and reopening, so a parked car needs neither a timer nor a driver.
  // Only the two trip records cross the room boundary, never the passengers.
  galleryFree() {
    const zone = this.aquarium ? "emberden-aquarium" : "emberden";
    let free = 3;
    for (const p of this.players.values()) {
      if (p.zone !== zone || !p.body || p.z >= -35.5) continue;
      if (Math.abs(p.x - 34.15) < 4.1) free &= ~1;
      if (Math.abs(p.x - 41.65) < 4.1) free &= ~2;
    }
    return free;
  }
  async galleryCars(order) {
    const snapshot = () => ({ trips: this.galleryTrips });
    if (!order) return snapshot();
    const { aboard, floor } = order, now = Date.now();
    let { car, to } = order, start = now;
    if (order.service) {
      const slot = pokerService.windowAt(now);
      if (!slot || this.galleryHint === slot) return snapshot();
      this.galleryHint = slot;
      // Ask the island about the other ends of the same two cars. Read the
      // trips again afterwards so any passenger call in flight wins.
      let free = await this.env.ROOM.getByName(this.splitCasino ? "emberden-casino" : "island").galleryFree() & this.galleryFree();
      if (pokerService.windowAt(Date.now()) !== slot) return snapshot();
      for (let i = 0; i < 2; i++) {
        const last = this.galleryTrips[i];
        if (last?.waiter === slot) return snapshot();
        if (last && now < last.start + 12000) free &= ~(1 << i);
      }
      const plan = pokerService.choose(slot, free, this.galleryTrips[0]?.to ?? 0, this.galleryTrips[1]?.to ?? 0);
      if (!plan) return snapshot();
      ({ car, to, start } = plan);
    }
    const previous = this.galleryTrips[car], from = previous?.to ?? 0;
    if ((!order.service && (previous?.start ?? 0) !== order.start) || from === to || (aboard && from !== floor) ||
        (previous && now < previous.start + previous.travel + 1300)) return snapshot();
    const heights = [.04, -14.4, -27.6];
    const trips = this.galleryTrips.slice();
    trips[car] = { from, to, start, travel: 2200 + 85 * Math.abs(heights[to] - heights[from]) };
    if (order.service) trips[car].waiter = this.galleryHint;
    else if (previous?.waiter > now - 16000) trips[car].waiter = previous.waiter;
    this.galleryTrips = trips;
    await this.ctx.storage.put("galleryTrips", trips);
    this.galleryChanged(trips);
    // A request from the island returns the same state to that Room directly.
    if (floor !== 0) this.background(this.env.ROOM.getByName(this.splitCasino ? "emberden-casino" : "island").galleryChanged(trips));
    return { trips, changed: true };
  }

  galleryChanged(trips) {
    const zone = this.aquarium ? "emberden-aquarium" : "emberden";
    for (const p of this.players.values()) if (p.zone === zone && !p.held) this.send(p.ws, { t: "gallery-lifts", trips });
  }

  async galleryCommand(p, msg) {
    if (p.held || p.zone !== (this.aquarium ? "emberden-aquarium" : "emberden")) return;
    let order = null;
    if (msg.service) {
      if (!p.body || p.suite || p.cabinet) return;
      order = { ...msg, floor: this.aquarium ? 2 : 0 };
    } else if (msg.car !== undefined) {
      // Upper Gallery feet still use the P1/P2 door elevation on the wire.
      const floor = this.aquarium ? (p.y < -15 ? 2 : 1) : 0, aboard = p.z < -40;
      const dx = Math.abs(p.x - (34.15 + msg.car * 7.5));
      if (!p.body || p.suite || p.cabinet || Math.abs(p.y - [.04, -7.8, -27.6][floor]) > .48 ||
          (aboard ? dx > 3.32 || p.z < -46.2 : dx > 6.5 || p.z > -34.5 || msg.to !== floor)) {
        this.send(p.ws, { t: "gallery-lifts", refused: msg.car }); return;
      }
      order = { ...msg, floor, aboard };
    }
    const ws = p.ws;
    try {
      const owner = this.aquarium ? this : this.env.ROOM.getByName("emberden-aquarium");
      const { trips, changed } = await owner.galleryCars(order);
      if (changed) {
        if (!this.aquarium) this.galleryChanged(trips);
      } else if (!msg.service && p.ws === ws) this.send(ws, { t: "gallery-lifts", trips, reply: msg.car });
    } catch {
      if (!msg.service && p.ws === ws) this.send(ws, { t: "gallery-lifts", refused: msg.car });
    }
  }

  showRollers(p) {
    if(!this.rollers || p.zone!=="emberden")return;
    const {revision,floor,trip,calls,guards,catch:held,shaft,pane}=this.rollers;
    this.send(p.ws,{t:"rollers",revision,floor,trip,lowerCallAt:calls.find(c=>c.floor===0)?.at,guards,held,shaft,pane,warningUntil:rollers.warningUntil(this.rollers,p.id),admitted:!!rollers.guest(this.rollers,p.id)});
  }

  advanceRollers() {
    const s=this.rollers,now=Date.now();
    clearTimeout(this.rollerTimer);
    const prior=s.catch,shaft=s.shaft,trip=s.trip;
    rollers.advance(s,this.players,now);
    s.revision++;
    for(const p of this.players.values()){
      if(p.zone!=="emberden")continue;
      if(shaft && !s.shaft && p.shaftFall)this.background(this.checkShaftFall(p));
      if(shaft && !s.shaft && shaft.id===p.id || prior && !s.catch && prior.id===p.id || trip && trip!==s.trip && trip.riders.some(r=>r.id===p.id)){
        this.saveAttachment(p);this.dirty=true;this.scheduleFlush();
      }
      this.showRollers(p);
    }
    // A pursuit can be reconstructed from saved poses. Commit phase transitions and trips,
    // never write storage for each step along a patrol route.
    if(!s.chase.length || s.catch!==prior || s.shaft!==this.rollerSavedShaft || trip!==s.trip || !this.rollerSaved || now-this.rollerSaved>=1000){
      this.rollerSaved=now;this.rollerSavedShaft=s.shaft;this.background(this.ctx.storage.put("rollers",s));
    }
    const wait=rollers.delay(s,now);
    if(Number.isFinite(wait))this.rollerTimer=setTimeout(()=>this.advanceRollers(),wait);
  }

  async rollerEntry(p,floor,check=false) {
    const s=this.rollers,token=p.connectionToken;
    if(!s || p.suite || p.suiteEntry || p.rollerCheck || p.held || !p.body || p.zone!=="emberden" || p.cabinet ||
      rollers.controlled(s,p.id) || (floor==null?!rollers.over(p):!rollers.near(p,floor)))return;
    p.rollerCheck=true;
    try{
      const qualified=floor===rollers.HEIGHT && !s.trip && s.floor===floor || !!rollers.guest(s,p.id) || await rollers.qualifies(this.env,p.id);
      if(this.players.get(p.id)!==p || p.connectionToken!==token || !p.body || p.held || p.zone!=="emberden")return;
      if(check){
        this.send(p.ws,{t:"rollers",eligible:qualified});return;
      }
      if(floor==null){
        if(!rollers.over(p))return;
        rollers.visit(s,p,qualified,Date.now());
      }else{
        const error=rollers.request(s,p,floor,qualified,Date.now());
        if(error)this.send(p.ws,{t:"rollers",error});
      }
      this.advanceRollers();
    }catch{
      this.send(p.ws,{t:"rollers",error:"Chip account unavailable. Please try again."});
    }finally{p.rollerCheck=false;}
  }

  async checkShaftFall(p) {
    const s=this.rollers,fall=p.shaftFall;
    if(p.suite || p.suiteEntry || p.cabinet || !fall || fall.checking || fall.retry>Date.now() || s.shaft || !rollers.atShaftBottom(p) || !p.body || p.held || p.zone!=="emberden" || rollers.controlled(s,p.id))return;
    fall.checking=true;
    try {
      const qualified=await rollers.qualifies(this.env,p.id);
      if(this.players.get(p.id)!==p || p.shaftFall!==fall || p.suite || p.suiteEntry || p.cabinet || p.zone!=="emberden" || !p.body || p.held ||
        !rollers.atShaftBottom(p) || rollers.controlled(s,p.id) || s.shaft)return;
      p.shaftFall=null;
      if(qualified)return;
      rollers.leave(s,p.id);
      s.shaft=rollers.shaftCatch(p.id,p.x,p.y,p.z,Date.now());
      this.advanceRollers();
    } catch {fall.retry=Date.now()+1000;}
    finally {fall.checking=false;}
  }

  rollerPose(p,msg) {
    if(!this.rollers || p.zone!=="emberden")return true;
    const s=this.rollers;
    const rider=rollers.passenger(s,p.id);
    if(rider){p.shaftFall=null;return rollers.walkPose(s,rider,msg,Date.now());}
    if(s.shaft?.id===p.id || s.catch?.id===p.id || rollers.vacantEntry(s,p,msg,Date.now()))return false;
    if(rollers.shaftFall(!!p.shaftFall,p.y,msg.x,msg.y,msg.z)){
      p.shaftFall??={};
      if(rollers.atShaftBottom(msg) && !s.shaft && !p.shaftFall.checking)this.background(Promise.resolve().then(()=>this.checkShaftFall(p)));
    }else p.shaftFall=null;
    const grant=rollers.guest(s,p.id),chasing=s.chase.some(a=>a.id===p.id);
    if(rollers.over(msg)){
      if(grant)grant.until=0;
      else if(!chasing && !p.rollerCheck)this.background(Promise.resolve().then(()=>this.rollerEntry(p,null)));
    }else if(chasing || grant && !rollers.withinVisit(msg)){
      rollers.leave(s,p.id);this.advanceRollers();
    }
    return true;
  }

  exitRollers(p,lost) {
    p.shaftFall=null;
    const s=this.rollers;
    if(!s || !rollers.guest(s,p.id) && !s.chase.some(a=>a.id===p.id) && !rollers.controlled(s,p.id))return;
    if(lost)rollers.disconnect(s,p.id,Date.now());
    else rollers.leave(s,p.id);
    this.advanceRollers();
  }

  // Asked by a suite's table for someone connecting to it: whether they are in the room, in session `generation` (null:
  // an unlocked room's, whichever it is).
  suitePresent(id,index,generation,opening=false) {
    if(opening && this.suiteViews.some(view=>view && view.index!==index && view.host===id))return false;
    const p=this.players.get(id);
    if(!(p && p.body && !p.held && p.zone==="emberden-aquarium" && p.suite?.index===index &&
      (generation===null || p.suite.generation===generation) && pokerSuites.atSuite(p,p.suite)===index))return false;
    // An unlocked suite's table hears nothing of its door, only of someone it has seen leaving (`changeSuite`).
    const view=this.suiteViews?.[index],o=view && !view.locked && view.occupants?.find(q=>q.id===id);
    if(o && !o.table){o.table=true;this.background(this.ctx.storage.put("suiteViews",this.suiteViews));}
    return true;
  }

  sendSuite(p,view) {
    const {index,generation,revision,locked,opened}=view;
    const admitted=view.members.includes(p.id),table=!!(view.host || view.played);
    let mayHost=pokerSuites.mayHost(this.env,p.id);
    if(this.env.OOGA_PLUS_POKER==="1"){
      // Only the admitted visitor needs an empty table's offer. Never wait on it to
      // open a door or wake a table. Once connected, the table supplies its own hint.
      if(!admitted && p.suiteOffer?.index===index)p.suiteOffer=null;
      if(admitted && !table && (p.suiteOffer?.index!==index || p.suiteOffer.generation!==generation)){
        const offer=p.suiteOffer={index,generation,allowed:false};
        this.background(suiteHosting.offer(this.env,p.id).then(allowed=>{
          if(allowed===false || p.suiteOffer!==offer || this.players.get(p.id)!==p || p.zone!=="emberden-aquarium")return;
          // A chair press can ask the table again after an unavailable hint.
          offer.allowed=allowed;
          this.sendSuite(p,this.suiteViews[index]);
        }));
      }
      mayHost=admitted && p.suiteOffer?.index===index && p.suiteOffer.generation===generation && p.suiteOffer.allowed;
    }
    this.send(p.ws,{t:"suite",index,generation,revision,locked,opened,host:view.host===p.id,guest:!!view.guests?.includes(p.id),
      admitted,table,mayHost:mayHost===true,...(mayHost===null?{retryHost:true}:{})});
  }

  showSuites(p) {
    if(p.zone!=="emberden-aquarium")return;
    for(const view of this.suiteViews || [])if(view)this.sendSuite(p,view);
  }

  // A suite's door, changed where its session is kept (poker-suites.js): here while it is unlocked, at its table's object
  // while a private game has it locked. The table's `{ moved }` is a session it has just handed back, whole, so the
  // crossing is made here after all.
  async changeSuite(index,id,generation,op,arg) {
    const name="poker:"+pokerSuites.privateVenues[index]+":v1", table=()=>this.env.GAMES.get(this.env.GAMES.idFromName(name));
    for(let asked=false;;asked=true){
      const view=this.suiteViews[index];
      if(!view?.locked){
        const done=pokerSuites.openDoor(view,index,id,generation,op,Date.now());
        // (taken at once, so the next crossing starts from it; `suiteChanged` runs to its storage write without a wait)
        this.background(this.suiteChanged(done.view));
        // Whoever was at the table leaves it too. One out of reach finds their socket closed by their own page.
        if(done.table)this.background(Promise.resolve(table().suiteLeft(name,id,op)).catch(()=>{}));
        return {ok:done.ok,...done.view};
      }
      if(asked)throw new Error("The suite is changing hands");
      const result=await table().changeSuite(name,id,generation,op,arg);
      if(!result?.moved)return result;
    }
  }

  // The table's word on its suite while the Room keeps the session: who hosts, and whether a private game locks the
  // door. Locking answers with the session, which is the table's from then on.
  async suiteGoverned(index,host,locked) {
    const said=pokerSuites.governOpen(this.suiteViews[index],index,host,locked,Date.now());
    if(!said)return null;
    await this.suiteChanged(said.view);
    return said.session;
  }

  expireSuites(now) {
    for(const view of this.suiteViews || [])if(pokerSuites.openDeadline(view)<=now){
      const next=pokerSuites.expireOpen(view,view.index,now);
      if(next)this.background(this.suiteChanged(next));
    }
  }

  // An account deleted: the unlocked suites forget it (a private game's table forgets its own, game-host.js).
  forgetSuites(id) {
    for(const view of this.suiteViews || [])if(view && !view.locked && view.occupants?.some(p=>p.id===id))
      this.background(this.suiteChanged({...view,revision:view.revision+1,members:view.members.filter(m=>m!==id),occupants:view.occupants.filter(p=>p.id!==id)}));
  }

  async suiteChanged(view) {
    const i=view.index,prior=this.suiteViews[i];
    if(prior && prior.revision>=view.revision)return;
    this.suiteViews[i]=view;
    let changed=false;
    for(const p of this.players.values()){
      if(p.zone!=="emberden-aquarium")continue;
      const grant=p.suite || p.suiteEntry;
      if(grant?.index===i && (grant.generation!==view.generation || !view.members.includes(p.id))){
        if(p.suite){
          pokerSuites.outside(p,i);
          this.switchSuite(p,null);
        }
        p.suiteEntry=null;changed=true;this.roster?.changed();this.saveAttachment(p);
      }
      this.sendSuite(p,view);
    }
    if(changed){this.updateVoice();this.dirty=true;this.scheduleFlush();}
    await this.ctx.storage.put("suiteViews",this.suiteViews);
    if(Number.isFinite(pokerSuites.openDeadline(view)))await this.scheduleAlarm();
  }

  async suiteCommand(p,msg) {
    const {op,index,generation}=msg, token=p.connectionToken;
    const internal=op==="disconnect" || op==="leave";
    if(!this.env.GAMES)return;
    if(!internal && (p.zone!=="emberden-aquarium" || !p.body || p.held || p.cabinet))return;
    const crossing=op==="enter";
    if(crossing && (p.suiteEntry && p.suiteEntry.index!==index || p.suite && p.suite.index!==index || !pokerSuites.atDoor(p,index) || p.pokerVoice!=null)){
      this.send(p.ws,{t:"suite",error:"Stand at the suite entrance with a free Ooga."});return;
    }
    if(crossing)p.suitePending=true;
    try{
      const link=op==="invite"?randomToken():typeof msg.arg==="string"?msg.arg:null;
      const arg=link?await sha256Hex(link):msg.arg;
      const result=await this.changeSuite(index,p.id,generation,op,arg);
      if(!result)return;
      const {ok,...view}=result;
      if(crossing && ok && (this.players.get(p.id)!==p || p.held || !p.body || p.connectionToken!==token || p.zone!=="emberden-aquarium" || !pokerSuites.atDoor(p,index))){
        const cancelled=await this.changeSuite(index,p.id,view.generation,"disconnect");
        if(cancelled)await this.suiteChanged(cancelled);
        return;
      }
      if(crossing && ok && !p.suite){p.suiteEntry={index,generation:view.generation};this.roster?.changed();this.saveAttachment(p);}
      await this.suiteChanged(view);
      if(internal || p.connectionToken!==token || p.held || this.players.get(p.id)!==p)return;
      if(!ok)this.send(p.ws,{t:"suite",error:op==="enter"?"This game is private. Ask its host for an invitation.":"Suite access was declined or the session changed."});
      else if(op==="invite")this.send(p.ws,{t:"suite",index,generation,link});
      else if(!crossing)this.send(p.ws,{t:"suite",confirmed:op,index,generation});
    } catch(error){
      if(internal)throw error;
      if(this.players.get(p.id)===p)this.send(p.ws,{t:"suite",error:"Suite unavailable. Try again."});
    } finally {if(crossing)p.suitePending=false;}
  }

  releaseSuite(p,op) {
    const old=p.suite || p.suiteEntry;
    if(!old)return;
    if(p.suite && op==="leave"){
      // Body changes may release a suite without a new public pose.
      pokerSuites.outside(p,old.index);
      this.switchSuite(p,null);
    }
    p.suite=p.suiteEntry=null;
    this.roster?.changed();
    if(op==="leave")this.saveAttachment(p);
    this.background(this.suiteCommand(p,{op,index:old.index,generation:old.generation}));
  }

  // The roster still supports lookup by login. Withdraw each body from
  // its old audience and introduce it only to peers in the new session.
  switchSuite(p,next) {
    const before={suite:p.suite};
    p.suite=next;
    p.suiteResumed=false;
    if (this.venueRoster && this.env.EQUIPMENT_ENABLED === "1") equipmentRoom.moved(this, p, p.zone);
    p.sent=null;
    const status=this.playerStatus(p);
    const location={t:"zone",id:p.id,name:pokerSuites.zoneOf(p)};
    for(const q of this.players.values()){
      if(q===p)continue;
      this.send(q.ws,location);
      const together=pokerSuites.together(p,q);
      if(!together && !pokerSuites.together(before,q))continue;
      this.send(q.ws,{t:"body",id:p.id,name:together?p.body:null,status:together?status:undefined});
      this.send(p.ws,{t:"body",id:q.id,name:together?q.body:null,status:together?this.playerStatus(q):undefined});
      if (this.env.EQUIPMENT_ENABLED === "1" && together !== pokerSuites.together(before, q)) {
        equipmentRoom.peer(this, p, q, together);
        equipmentRoom.peer(this, q, p, together);
      }
    }
    this.world.changed();
    this.roster?.changed();
    // Revoke existing SFU subscriptions as well as changing future pulls.
    this.enforceStudio();
  }

  suitePose(p,msg) {
    if(p.zone!=="emberden-aquarium")return true;
    const index=pokerSuites.atSuite(msg,p.suite || p.suiteEntry), view=this.suiteViews?.[index];
    if(p.suiteEntry && index!==p.suiteEntry.index && !pokerSuites.atDoor(msg,p.suiteEntry.index))this.releaseSuite(p,"leave");
    if(index>=0 && (!view || !view.members.includes(p.id) || p.suite && p.suite.generation!==view.generation))return false;
    // A player may have walked through the exit during the socket hold.
    // Only the first outside pose on resume can skip the door check.
    const leftOffline=p.suiteResumed && index<0;
    if(p.suiteResumed)p.suiteResumed=false;
    if(p.suite && p.suite.index!==index){
      if(!leftOffline && !pokerSuites.atDoor(msg,p.suite.index))return false;
      this.releaseSuite(p,"leave");
    }
    if(index>=0 && !p.suite){
      if(!pokerSuites.atDoor(p,index) || !pokerSuites.atDoor(msg,index) || p.suiteEntry?.generation!==view.generation || p.suiteEntry.index!==index || msg.j)return false;
      p.suiteEntry=null;this.switchSuite(p,{index,generation:view.generation});
      this.saveAttachment(p);
    }
    return true;
  }

  exhibitInReach(p,index) {
    return p.zone==="emberden" && p.body && !p.cabinet && p.pokerVoice==null && Math.abs(p.y)<.36 &&
      TREASURY.near(p.x,p.z)===index;
  }

  startExhibit(p,index) {
    const now=p.seenAt, duration=TREASURY.duration;
    if(!this.exhibitInReach(p,index) || p.exhibit && now-p.exhibit.at<duration) return;
    for(const q of this.players.values()) {
      if(q.exhibit?.index===index && now-q.exhibit.at<duration) return;
    }
    p.exhibit={index,at:now};
    this.saveAttachment(p);
    this.broadcastZone("emberden",{t:"treasury",index,at:now,on:true});
  }

  finishExhibit(p) {
    if(!p.exhibit) return;
    const {index,at}=p.exhibit;
    p.exhibit=null;
    if(Date.now()-at<TREASURY.duration) this.broadcastZone("emberden",{t:"treasury",index,at,on:false});
    this.saveAttachment(p);
  }

  showExhibits(p) {
    if(p.zone!=="emberden") return;
    const now=Date.now();
    for(const q of this.players.values()) {
      const e=q.exhibit;
      if(e && now-e.at<TREASURY.duration) this.send(p.ws,{t:"treasury",index:e.index,at:e.at,on:true});
    }
  }

  restoreDoor() {
    const now = Date.now(), queued = [], active = [];
    for (const p of this.players.values()) {
      if (p.door && p.body && p.zone === DOOR_ZONE && p.door.exp > now) {
        if (p.door.phase === "queued") queued.push(p);
        else if (p.door.phase === "grant" || p.door.phase === "active") active.push(p);
        else p.door = null;
      } else p.door = null;
      p.passes = Array.isArray(p.passes) ? p.passes.filter((x) => x && DOOR_ROOM.test(x.door) && x.exp > now && p.body && p.zone === x.door) : [];
      for (const pass of p.passes) this.doorPasses.set(pass.cycle, { ...pass, id: p.id });
      if (p.roomLock && this.roomOf(p.zone) === p.roomLock.room) this.roomLocks.set(p.roomLock.room, { pin: p.roomLock.pin, passes: new Map() });
      else p.roomLock = null;
      if (p.pinTries && (p.pinTries.until > now || now - p.pinTries.at <= PIN_WAIT_MS)) this.pinTries.set(p.id, p.pinTries);
      p.pinTries = undefined;
    }
    queued.sort((a, b) => a.door.at - b.door.at || a.id - b.id);
    active.sort((a, b) => a.door.at - b.door.at || a.id - b.id);
    this.doorQueue = queued.map((p) => p.id);
    if (active.length) {
      const p = active.shift();
      this.doorActive = { ...p.door, id: p.id };
      for (const extra of active) {
        extra.door = { phase: "queued", dir: extra.door.dir, room: extra.door.room, at: extra.door.at, exp: Number.MAX_SAFE_INTEGER };
        this.doorQueue.push(extra.id);
      }
    }
    for (const p of this.players.values()) {
      p.ws.serializeAttachment(this.attachment(p));
      this.replayDoor(p);
    }
    // A lease that ran out while the room slept has no alarm left to pass the doors on.
    if (!this.doorActive) this.grantDoor(now);
  }

  doorCycle(p) {
    this.doorId = (this.doorId + 1) % 0x100000;
    return `${Date.now().toString(36)}_${p.id.toString(36)}_${this.doorId.toString(36)}`;
  }

  replayDoor(p) {
    const now = Date.now();
    if (p.zone === DOOR_ZONE && this.doorActive && this.doorActive.phase === "active" && this.doorActive.exp > now && this.doorActive.id !== p.id) {
      const a = this.doorActive;
      this.send(p.ws, { t: "transit", cycle: a.cycle, actor: a.id, door: DOOR_ZONE, dir: a.dir, at: a.startedAt, exp: a.exp });
    }
    if (DOOR_ROOM.test(p.zone)) for (const pass of this.doorPasses.values()) {
      if (pass.door === p.zone && pass.exp > now && pass.id !== p.id) this.send(p.ws, { t: "transit", cycle: pass.cycle, actor: pass.id, door: pass.door, dir: pass.dir, at: pass.at, exp: pass.exp });
    }
  }

  // A numbered room's zone's number (0–9), or -1.
  roomOf(zone) {
    const match = DOOR_ROOM.exec(zone);
    return match ? Number(match[1]) : -1;
  }

  lockedRooms() {
    if (this.partitionedIsland && !this.venues.includes("timechain-sphere")) return LOCKABLE_ROOMS;
    return [...this.roomLocks.keys()].sort((a, b) => a - b);
  }

  // A PIN or attempt budget in one island home cannot protect a second home.
  privateDoorClosed(room) {
    return this.partitionedIsland && this.venue !== "timechain-sphere" && LOCKABLE_ROOMS.includes(room);
  }

  wrongVenue(zone) {
    if (zone === "none") return false;
    const name = venueZone(zone);
    if (this.bedrooms && !this.hq && name === "island-hq") return false;
    if (this.venue) return this.venue !== name || !this.venues.includes(name);
    if (this.partitionedIsland && name === "island-hq") return true;
    return !!name && this.venues.includes(name);
  }

  // A locked room lets in whoever is holding a pass; everyone else needs the PIN.
  mayEnter(p, room, now) {
    if (this.privateDoorClosed(room)) return false;
    const lock = this.roomLocks.get(room);
    return !lock || (lock.passes.get(p.id) || 0) > now;
  }

  // Every occupant carries the lock, so whichever socket a hibernated room wakes with still has it.
  shareRoomLock(room, lock) {
    this.roster?.changed();
    for (const o of this.players.values()) if (this.roomOf(o.zone) === room) {
      o.roomLock = lock ? { room, pin: lock.pin } : null;
      o.ws.serializeAttachment(this.attachment(o));
      if (lock) this.send(o.ws, { t: "door", op: "room-pin", room, pin: lock.pin });
    }
  }

  // Nobody left inside: the room opens by itself.
  freeEmptyRoom(room) {
    if (room < 0 || !this.roomLocks.has(room)) return;
    for (const o of this.players.values()) if (this.roomOf(o.zone) === room) return;
    this.roomLocks.delete(room);
    this.broadcast({ t: "door", op: "locks", rooms: this.lockedRooms() });
  }


  // A pass is spent on walking in; the new occupant holds the lock with everyone else inside.
  roomZoneChanged(p, from) {
    if (p.huntSeat) hunts.leave(this, p, false);
    const entered = this.roomOf(p.zone), left = this.roomOf(from), lock = entered >= 0 ? this.roomLocks.get(entered) : null;
    if (lock) {
      lock.passes.delete(p.id); p.roomLock = { room: entered, pin: lock.pin };
      this.send(p.ws, { t: "door", op: "room-pin", room: entered, pin: lock.pin });
    } else p.roomLock = null;
    if (left !== entered) this.freeEmptyRoom(left);
  }

  // Whether this player has run out of tries; a wrong PIN counts one, a right one forgives them. The tally is the
  // player's, not the socket's: it outlives a reconnect, and rides the socket's attachment through hibernation. A tally
  // is forgotten a wait's length after its last wrong try, so the map holds only the players trying lately.
  pinRefused(p, now) {
    const tries = this.pinTries.get(p.id);
    return !!tries && tries.until > now;
  }

  pinWrong(p, now) {
    for (const [id, old] of this.pinTries) if (old.until <= now && now - old.at > PIN_WAIT_MS) this.pinTries.delete(id);
    const tries = this.pinTries.get(p.id) || { count: 0, until: 0, at: 0 };
    tries.count++; tries.at = now;
    if (tries.count >= PIN_TRIES) { tries.count = 0; tries.until = now + PIN_WAIT_MS; }
    this.pinTries.set(p.id, tries);
    p.ws.serializeAttachment(this.attachment(p));
  }

  pinRight(p) {
    if (this.pinTries.delete(p.id)) p.ws.serializeAttachment(this.attachment(p));
  }

  roomLockMessage(p, msg, now) {
    const reply = (ok, reason = "") => this.send(p.ws, { t: "door", op: "lock-result", action: msg.op, room: msg.room, ok, reason });
    if (this.privateDoorClosed(msg.room)) return reply(false, "unavailable");
    const lock = this.roomLocks.get(msg.room);
    if (msg.op === "lock") {
      if (!p.body || this.roomOf(p.zone) !== msg.room) return reply(false, "wrong-room");
      if (lock) return reply(false, "already-locked");
      const made = { pin: msg.pin, passes: new Map() };
      this.roomLocks.set(msg.room, made);
      this.shareRoomLock(msg.room, made);
      this.broadcast({ t: "door", op: "locks", rooms: this.lockedRooms() });
      return reply(true);
    }
    if (msg.op === "unlock") {
      // Anyone inside may open it.
      if (!p.body || this.roomOf(p.zone) !== msg.room) return reply(false, "wrong-room");
      if (!lock) return reply(true);
      this.roomLocks.delete(msg.room);
      this.shareRoomLock(msg.room, null);
      this.broadcast({ t: "door", op: "locks", rooms: this.lockedRooms() });
      return reply(true);
    }
    if (this.pinRefused(p, now)) return reply(false, "wait");
    if (!p.body || p.zone !== DOOR_ZONE) return reply(false, "not-at-door");
    if (!lock) return reply(true);
    if (lock.pin !== msg.pin) { this.pinWrong(p, now); return reply(false, "wrong"); }
    this.pinRight(p);
    lock.passes.set(p.id, now + PIN_PASS_MS);
    return reply(true);
  }

  async doorMessage(p, msg) {
    const now = Date.now();
    if (!takeToken(p.doorBucket, DOOR_HZ, now, DOOR_BURST)) {
      this.send(p.ws, { t: "door", op: "denied", reason: "rate" });
      return;
    }
    if (msg.op === "lock" || msg.op === "unlock" || msg.op === "try") {
      this.roomLockMessage(p, msg, now);
      return;
    }
    if (msg.op === "ask") {
      if (!p.body || p.zone !== DOOR_ZONE) { this.send(p.ws, { t: "door", op: "denied", reason: "not-at-door" }); return; }
      if (msg.dir === "in" && !this.mayEnter(p, msg.room, now)) { this.send(p.ws, { t: "door", op: "denied", reason: "locked" }); return; }
      if (p.door) { this.send(p.ws, { t: "door", op: "denied", reason: "already-waiting" }); return; }
      if (this.doorQueue.length >= this.capacity) { this.send(p.ws, { t: "door", op: "denied", reason: "full" }); return; }
      p.door = { phase: "queued", dir: msg.dir, room: msg.room, at: now, exp: Number.MAX_SAFE_INTEGER };
      this.doorQueue.push(p.id);
      p.ws.serializeAttachment(this.attachment(p));
      if (!this.doorActive) this.grantDoor(now);
      else this.send(p.ws, { t: "door", op: "wait", ahead: Math.max(0, this.doorQueue.indexOf(p.id)) });
    } else if (msg.op === "go") {
      const a = this.doorActive;
      if (!a || a.id !== p.id || a.cycle !== msg.cycle || a.phase !== "grant" || a.exp <= now || !p.body || p.zone !== DOOR_ZONE) {
        this.send(p.ws, { t: "door", op: "denied", reason: "stale-grant" });
        return;
      }
      if (this.venue === "timechain-sphere" && a.dir === "in" && !this.mayEnter(p, a.room, now)) {
        this.finishDoor(now);
        this.send(p.ws, { t: "door", op: "denied", reason: "locked" });
        return;
      }
      a.phase = p.door.phase = "active";
      a.startedAt = p.door.startedAt = now;
      a.exp = p.door.exp = now + DOOR_TRANSIT_MS;
      p.ws.serializeAttachment(this.attachment(p));
      this.send(p.ws, { t: "door", op: "started", cycle: a.cycle, exp: a.exp });
      this.broadcastZone(DOOR_ZONE, { t: "transit", cycle: a.cycle, actor: p.id, door: DOOR_ZONE, dir: a.dir, at: now, exp: a.exp });
    } else if (msg.op === "done") {
      if (this.doorActive && this.doorActive.id === p.id && this.doorActive.cycle === msg.cycle) this.finishDoor(now);
    } else if (msg.op === "cancel") {
      this.cancelDoor(p, now);
    } else if (msg.op === "pass") {
      if (!p.body || p.zone !== msg.door) { this.send(p.ws, { t: "door", op: "denied", reason: "wrong-room" }); return; }
      for (const pass of p.passes) this.doorPasses.delete(pass.cycle);
      const pass = { cycle: this.doorCycle(p), door: msg.door, dir: msg.dir, at: now, exp: now + DOOR_PASS_MS };
      p.passes = [pass];
      this.doorPasses.set(pass.cycle, { ...pass, id: p.id });
      p.ws.serializeAttachment(this.attachment(p));
      this.broadcastZone(msg.door, { t: "transit", cycle: pass.cycle, actor: p.id, door: pass.door, dir: pass.dir, at: pass.at, exp: pass.exp });
    }
    await this.scheduleAlarm();
  }

  grantDoor(now = Date.now()) {
    while (!this.doorActive && this.doorQueue.length) {
      const p = this.players.get(this.doorQueue.shift());
      if (!p || !p.body || p.zone !== DOOR_ZONE || !p.door || p.door.phase !== "queued") continue;
      if (this.venue === "timechain-sphere" && p.door.dir === "in" && !this.mayEnter(p, p.door.room, now)) {
        p.door = null;
        p.ws.serializeAttachment(this.attachment(p));
        this.send(p.ws, { t: "door", op: "denied", reason: "locked" });
        continue;
      }
      const cycle = this.doorCycle(p), exp = now + DOOR_GRANT_MS;
      p.door = { ...p.door, phase: "grant", cycle, exp };
      this.doorActive = { ...p.door, id: p.id };
      p.ws.serializeAttachment(this.attachment(p));
      this.send(p.ws, { t: "door", op: "grant", cycle, exp });
    }
    for (let i = 0; i < this.doorQueue.length; i++) {
      const p = this.players.get(this.doorQueue[i]);
      if (p) this.send(p.ws, { t: "door", op: "wait", ahead: i });
    }
  }

  finishDoor(now = Date.now()) {
    const a = this.doorActive;
    if (!a) return;
    if (a.phase === "active") this.broadcastZone(DOOR_ZONE, { t: "transit-end", cycle: a.cycle });
    const p = this.players.get(a.id);
    if (p) { p.door = null; p.ws.serializeAttachment(this.attachment(p)); }
    this.doorActive = null;
    this.grantDoor(now);
  }

  cancelDoor(p, now = Date.now()) {
    if (!p.door) return;
    if (this.doorActive && this.doorActive.id === p.id) this.finishDoor(now);
    else {
      this.doorQueue = this.doorQueue.filter((id) => id !== p.id);
      p.door = null;
      p.ws.serializeAttachment(this.attachment(p));
      this.grantDoor(now);
    }
  }

  clearPasses(p) {
    for (const pass of p.passes || []) {
      this.doorPasses.delete(pass.cycle);
      this.broadcastZone(pass.door, { t: "transit-end", cycle: pass.cycle });
    }
    p.passes = [];
  }

  // Binding-only notification. No new timers, sockets or storage writes in the room.
  publishBoard(board) {
    if (!this.players.size) return false;
    if (board.revision > (this.highscoreRevisions.get(board.game) ?? -1)) {
      this.broadcast({ t: "highscore", board });
      this.highscoreRevisions.set(board.game, board.revision);
    }
    return true;
  }

  async refreshHighscores(game = null) {
    if (!this.env.DB) return;
    if (this.env.MOVEMENT_HOST && splitIsland(this.env)) {
      // The existing D1 receipt covers all homes. Do not acknowledge it
      // after only the first Room receives the board. A retry is idempotent.
      if (!this.players.size && !game) return;
      await deliverHighscores(this.env.DB, async board => {
        const names = await occupiedRooms(this.env);
        const sent = await Promise.all(names.map(name => name === this.ctx.id.name ?
          this.publishBoard(board) : this.env.ROOM.getByName(name).publishBoard(board)));
        return sent.some(Boolean);
      }, game);
    } else if (this.players.size) await deliverHighscores(this.env.DB, board => this.publishBoard(board), game);
  }

  // Binding-only notification from character-repos.js: characters published (a digest) or withdrawn (null) from a
  // contributor's repository. Every live page fetches the file once and swaps that Ooga in place (character-live.js).
  // The editor and furniture hosts use these on the island binding only.
  bedroomVoiceChanged(synced = false) {
    if (!synced) {
      if (this.partitionedIsland || this.env.SITE_VOICE === "1") this.roster?.changed();
      if (this.streamMasks?.size) chatMembersRoom.syncLinks(this);
    }
    audienceRoom.world(this);
  }
  bedroomRecipients(key) { return this.bedrooms?.occupants(key) || []; }
  relocateBedroom(key, ids = null) { return this.bedrooms?.evacuate(key, ids) || 0; }

  // Binding only. A roster writer must await this before acknowledging a change.
  refreshBedrooms(effect) {
    if (this.bedrooms) return this.ctx.blockConcurrencyWhile(async () => {
      if (effect) return bedroomMoves.applyEdit(this, effect);
      await this.bedrooms.refresh();
      this.refreshBedroomLighting?.();
    });
  }

  async charactersPublished(changes) {
    if (this.bedrooms) await this.refreshBedrooms();
    if (!this.players.size || !Array.isArray(changes)) return;
    const list = changes.filter((c) => c && typeof c.handle === "string" && (c.digest === null || /^[a-f0-9]{64}$/.test(c.digest))).slice(0, 8)
      .map((c) => ({ handle: c.handle, digest: c.digest }));
    if (list.length) this.broadcast({ t: "characters", list });
  }

  // Binding only. The account comes from the authenticated Worker route.
  commitBedroom(id, body) {
    if (this.ctx.id.name !== bedroomHost(this.env)) return null;
    return bedroomMoves.commitAndRefresh(this, id, body);
  }

  // Binding-only account API. Saving in the hosted Studio never opens or replaces a room socket.
  equipmentFor(id, tokenHash, command = null) { return equipmentRoom.request(this, id, tokenHash, command); }
  equipmentCharacter(login, id) {
    return ownedBody(this.cast, login, true, id);
  }
  // The island owns the write. The aquarium checks the session of its own socket
  // and reads the committed revision without accepting a second command.
  async petTrip(id, trip) {
    const p = this.players.get(id);
    if (this.aquarium && p && this.env.EQUIPMENT_ENABLED === "1") await equipmentRoom.refresh(this, p, true, trip);
  }
  equipmentVisible(a, b, from = b.zone) {
    // The Arcade hall, haunted hallway and arena also draw one another's players.
    return (seenTogether(a.zone, from) || BLEND.sameFrame(a.zone, from)) && (!this.aquarium || pokerSuites.together(a, b));
  }
  equipmentRoster() {
    return this.rosterAccounts ||= JSON.stringify(CAST_ROWS.map(row => (row.github_login || row.handle).toLowerCase()));
  }
  async forgetEquipment(id) {
    // Deletion committed first. Even if the account was immediately recreated, its old socket
    // must not keep the deleted choice. A newer socket caught by delayed cleanup reconnects.
    const p = this.players.get(id);
    if (p) this.evict(p, "revoked");
  }

  // Only the account authenticated by the bedroom API can read or
  // change its own switches. No gate, position or visit token travels.
  async bedroomSettings(id, key, change) {
    if (!this.hq || !this.bedrooms) return null;
    if (change) {
      const saved = await this.bedrooms.setOwner(id, key, change.op, change.on, true);
      if (!saved || saved.refreshPending) return saved;
    }
    return this.bedrooms.ownerSettings(id, key);
  }

  // Only the door authority checks proximity. Delivery runs separately
  // so the knock result never reveals whether the owner is online.
  knockBedroom(visitor, key) {
    return !this.aquarium && bedroomsEnabled(this.env, this.ctx.id.name) && knockRoom(this, visitor, key);
  }

  bedroomRequest(owner, notice) {
    const p = this.players.get(owner);
    if (p && !p.held && !p.pm.blocked.includes(notice.visitor)) this.send(p.ws, notice);
  }

  // A private bell receipt, already stored: their page hears it now if it is
  // here, and reads the rest from /api/reviews. Binding-only, as refreshHighscores is; no page can send it.
  notifyReview(id, notice) {
    const p = this.players.get(id);
    if (!p || p.held) return false;
    this.send(p.ws, { t: "review", notice });
    return true;
  }

  // Compatibility acknowledgment only. The constructor has drained this obsolete Room before RPC.
  copyEnd() { return { ok: this.retiredChat }; }

  async fetch(request) {
    if (this.retiredChat) return new Response("Gone", { status: 410 });
    const path = new URL(request.url).pathname;
    if (this.homeLinks) return path === "/link" ? this.homeLinks.accept(request) : new Response("Not found", { status: 404 });
    if (path.startsWith("/voice/")) return this.voiceRequest(path.slice("/voice/".length), request);
    // Ooga Chat's contributors, through the private bridge alone: the public `/room` never has this path.
    if (path === "/community") return commonsRoom.connect(this, request, (login, id) => this.memberOwns(login, id), Date.now());
    if (request.headers.get("upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const who = playerFromHeaders(request.headers);
    if (!who || !ownedBody(this.cast, who.login, who.contributor, who.id)) return new Response("Contributors with an Ooga only", { status: 403 });
    if (this.socketHome && !await this.socketHome.verify(who, request.headers)) return new Response("Admission expired", { status: 503 });
    if (this.placeNotes) await this.placeNotes.take(who, new URL(request.url).searchParams.get("place"));
    if (this.publicChat && !this.publicChat.central) await this.publicChat.seed();
    if (this.env.EQUIPMENT_ENABLED === "1") {
      const session = request.headers.get("x-player-equipment-session");
      if (!/^[a-f0-9]{64}$/.test(session || "")) return new Response("Session required", { status: 403 });
      who.equipmentSession = session;
    }

    if (this.bedrooms) await this.ctx.blockConcurrencyWhile(() => this.bedrooms.refresh());
    if (this.casino && !this.splitCasino || this.aquarium && this.venueUnavailable)
      return new Response("Casino unavailable", { status: 503 });
    if (this.venue && (!this.venues.includes(this.venue) || this.hq && !this.bedrooms)) return new Response("Venue unavailable", { status: 503 });
    if (this.aquarium || this.casino || this.venue || !this.env.ROOM)
      return this.inspect.crossing(this, request, who, () => this.acceptPlayer(request, who));

    // Serialize upgrades for this account only, including the peer's admission.
    // No seat or resume token survives in the other room. The destination owns
    // the socket directly, so poses and voice never pass through this queue.
    const prior = this.joins.get(who.id);
    const join = this.inspect.crossing(this, request, who, () => this.joinRoom(request, who, prior));
    this.joins.set(who.id, join);
    try { return await join; }
    finally { if (this.joins.get(who.id) === join) this.joins.delete(who.id); }
  }

  async joinRoom(request, who, prior) {
    if (prior) try { await prior; } catch { /* the next upgrade can still proceed */ }
    const params = new URL(request.url).searchParams;
    if (prior && this.socketHome) {
      // Whatever the seat said before the wait no longer holds: an expired one names no Room.
      who.from = "unknown";
      if (!await this.socketHome.verify(who, request.headers)) return new Response("Admission expired", { status: 503 });
      who.from = who.seat.source;
    }
    if (who.seat?.source) {
      const headers = new Headers(request.headers);
      headers.set("x-transfer-revision", String(who.seat.revision));
      request = new Request(request.url, { headers });
    }
    // A fresh page has no venue list yet. Let an existing HQ seat reconnect
    // before moving it home would turn a reload into a new, refused entrance.
    const reloadHQ = this.env.MOVEMENT_HOST === "drain" && who.seat?.source === "island-hq" &&
      this.venues.includes("island-hq") && !params.has("room") && !params.has("zone") && !params.has("arrival");
    const name = reloadHQ ? "island-hq" : params.get("room");
    if (reloadHQ) who.to = name;
    if (VENUES.has(name)) {
      if (!reloadHQ && (params.has("zone") || params.getAll("room").length !== 1)) return new Response("Ambiguous venue", { status: 400 });
      if (!this.venues.includes(name) || !who.seat?.source) return new Response("Venue unavailable", { status: 503 });
      const destination = this.env.ROOM.getByName(name);
      if (!await admissionReply(destination.destinationReady(name))) return new Response("Venue unavailable", { status: 503 });
      return admissionReply(destination.fetch(request), 12000);
    }
    if (this.venueUnavailable && (params.get("room") === "emberden-casino" || params.get("zone") === "emberden-aquarium"))
      return new Response("Casino unavailable", { status: 503 });
    if (this.splitCasino && params.get("room") === "emberden-casino") {
      if (params.get("zone") === "emberden-aquarium") return new Response("Ambiguous destination", { status: 400 });
      const casino = this.env.ROOM.getByName("emberden-casino");
      if (!await admissionReply(casino.destinationReady("casino"))) return new Response("Admission unavailable", { status: 503 });
      return admissionReply(casino.fetch(request), 12000);
    }
    const aquarium = this.env.ROOM.getByName("emberden-aquarium");
    if (params.get("zone") === "emberden-aquarium") {
      // With the pilot on, only the destination can release the old owner.
      // Refuse an unmatched peer instead of accidentally opening two seats.
      if (!this.arrivals) await this.replacePlayer(who.id);
      else if (!await admissionReply(aquarium.destinationReady(this.splitCasino ? "split" : "aquarium"))) return new Response("Admission unavailable", { status: 503 });
      return this.arrivals ? admissionReply(aquarium.fetch(request), 12000) : aquarium.fetch(request);
    }
    if (!this.arrivals) await aquarium.replacePlayer(who.id);
    return this.acceptPlayer(request, who);
  }

  destinationReady(kind = "aquarium") {
    if (VENUES.has(kind)) return this.venue === kind && (!this.hq || !!this.bedrooms) && this.venues.includes(kind) && !!this.socketHome;
    if (kind === "casino") return this.casino && this.splitCasino;
    return this.aquarium && !!this.arrivals && this.splitCasino === (kind === "split");
  }

  // Internal only. The public upgrade can ask for its own seat, never
  // nominate a match or invite another person.
  reserveHuntParty(players, watchers = []) { return hunts.reserve(this, players, watchers); }
  huntOffer(id, game) { return hunts.offer(this, id, game); }
  consumeHunt(id, game, match, token) { return hunts.consume(this, id, game, match, token); }
  huntVisitors(match, seats) { return hunts.visitors(this, match, seats); }

  // Binding only. A ticket lives on this incarnation of this record. An
  // attachment restored after restart has none, and a resume rotates the
  // connection token. The token itself never leaves its owner in these calls.
  async departureOffer(id, arrival) {
    if (!this.arrivals || this.arrivals.has(id) || this.departures.has(id)) return false;
    const p = this.players.get(id);
    if (!p) {
      await audienceRoom.settled(this, id);
      return !this.players.has(id) && !this.arrivals.has(id) && !this.departures.has(id) ? null : false;
    }
    if (arrival && p.nextArrival && p.nextArrival !== arrival) return "replaced";
    const ticket = crypto.randomUUID();
    p.departure = { ticket, connection: p.connectionToken, until: Date.now() + ADMISSION_MS };
    return ticket;
  }

  async releaseDeparture(id, ticket, arrival, destination) {
    const p = this.players.get(id), offer = p?.departure;
    const current = () => this.arrivals && offer && this.players.get(id) === p && p.departure === offer &&
      offer.ticket === ticket && offer.connection === p.connectionToken && offer.until > Date.now() &&
      !this.arrivals.has(id) && this.departures.size < this.capacity;
    if (!current()) return false;
    // A concurrent resume, cancellation or superseding offer wins while
    // the directory is saving the old island position.
    if (this.authority && (!await this.authority.depart(p) || !current())) return false;
    if (this.hq && p.body && (p.zone === "hq" || p.zone === "hq-basement") && destination === "island:" + p.seat?.home &&
        (!await this.socketHome.exitHq(p) || !current())) return false;
    p.departure = null;
    this.reserveVoiceTransfer?.(p, arrival, destination);
    if (this.world.on && destination && destination !== this.ctx.id.name)
      this.world.depart(p, pokerSuites.zoneOf(p), this.capacity, ADMISSION_MS);
    const release = this.replacePlayer(id);
    this.departures.set(id, release);
    try { await release; }
    finally { this.departures.delete(id); }
    return !this.players.has(id) && !this.arrivals.has(id);
  }

  async confirmDeparture(id, ticket) {
    if (!this.arrivals || typeof ticket !== "string") return false;
    // Cancel a release still on the wire. If already evicted, wait for the
    // same grant retirement before confirming the account is absent.
    const p = this.players.get(id);
    if (p?.departure?.ticket === ticket) p.departure = null;
    const pending = this.departures.get(id);
    if (pending) await pending;
    return !this.players.has(id) && !this.arrivals.has(id) && !this.departures.has(id);
  }

  async leaveSource(id, arrival, home, sourceName, destination) {
    // The authenticated lease identifies the only possible source. Older
    // aquarium and casino pilots without a directory retain their peer checks.
    const peers = [];
    if (sourceName) {
      if (sourceName === destination) return true;
      if (sourceName !== home && sourceName !== "emberden-aquarium" && sourceName !== "emberden-casino" && !VENUES.has(sourceName)) return false;
      peers.push(sourceName);
    } else {
      if (this.aquarium || this.casino) peers.push(home);
      if (!this.aquarium) peers.push("emberden-aquarium");
      if (this.splitCasino && !this.casino) peers.push("emberden-casino");
    }
    const offers = await Promise.all(peers.map(name => admissionReply(this.env.ROOM.getByName(name).departureOffer(id, arrival))));
    if (offers.includes("replaced")) return "replaced";
    const index = offers.findIndex(offer => offer !== null);
    if (index < 0) return true;
    if (offers.some((offer, i) => i !== index && offer !== null)) return false;
    const ticket = offers[index], name = peers[index];
    if (typeof ticket !== "string") return false;
    if (arrival && name === sourceName && this.voiceBridge && transferVoice.enabled(this))
      this.voiceBridge.beginMove(id, name, destination);
    const source = this.env.ROOM.getByName(name);
    try {
      return await admissionReply(source.releaseDeparture(id, ticket, arrival, destination)) === true;
    } catch (error) {
      // An RPC failure can invalidate its stub. Re-read through a fresh one,
      // never repeat an eviction against an unknown or replacement socket.
      const fresh = this.env.ROOM.getByName(name);
      if (await admissionReply(fresh.confirmDeparture(id, ticket)) !== true) throw error;
      this.crossings.reconciled++;
      return true;
    }
  }

  async replacePlayer(id) {
    const p = this.players.get(id);
    if (p) this.evict(p, "replaced");
    await audienceRoom.settled(this, id);
  }

  // Exclude the requesting account at both checks. A held player remains in
  // players, a traveller keeps a seat in away, and an arrival can overlap
  // either while a lease move or equipment refresh is outstanding.
  occupiedSeats(id = 0) {
    let used = this.players.size - (this.players.has(id) ? 1 : 0);
    if (this.pendingSeats)
      return used + this.pendingSeats.size - (this.pendingSeats.has(id) ? 1 : 0);
    if (this.arrivals) for (const other of this.arrivals)
      if (other !== id && !this.players.has(other)) used++;
    return used;
  }

  async acceptPlayer(request, who) {
    // Put out for flooding (protocol.js): back once it has waited.
    if (this.floods.has(who.id, Date.now())) return new Response("Too many messages", { status: 429 });
    if ((this.aquarium || this.casino) && this.env.ROOM) {
      if (this.arrivals) await admissionReply(this.refreshCommons());
      else await this.refreshCommons();
    }
    if (!this.arrivals) return this.openPlayer(request, who);
    let home = "island";
    if (this.env.MOVEMENT_HOST === "partitioned" || this.env.MOVEMENT_HOST === "drain") {
      // socketHome.verify has checked the edge lease. The URL cannot choose a source.
      const n = who.seat?.home;
      if (!Number.isInteger(n) || n < 1 || n > 32 || !(who.seat.until > Date.now()))
        return new Response("Admission expired", { status: 503 });
      home += ":" + n;
      if (!this.casino && !this.aquarium && !this.venue && this.islandName !== home) return new Response("Wrong home", { status: 409 });
    }
    const destination = this.venue || (this.aquarium ? "emberden-aquarium" : this.casino ? "emberden-casino" : home);
    const source = who.seat?.source;
    if (this.venues.length && !source) return new Response("Missing admission authority", { status: 503 });
    if (source) {
      if (destination !== home && request.headers.get("x-transfer-revision") !== String(who.seat.revision))
        return new Response("Stale upgrade", { status: 409 });
      if (!this.socketHome?.canEnter(who, destination)) return new Response("Venue draining", { status: 503 });
    }
    // The crossing's first resume key is known to the page before it dials.
    // A lost welcome can then reclaim a half-open or restored destination.
    const arrival = new URL(request.url).searchParams.get("arrival");
    if (arrival !== null && !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(arrival))
      return new Response("Invalid crossing", { status: 400 });
    if (arrival) {
      this.crossings.attempts++;
      const older = this.players.get(who.id);
      if (older && older.resumeKey !== arrival) {
        this.crossings.conflicts++;
        return this.openPlayer(request, who, "replaced");
      }
    }

    // Reserve without yielding. A held connection and a traveller's return
    // already occupy a seat, including while that account is being replaced.
    if (this.arrivals.has(who.id)) return new Response("Upgrade pending", { status: 409 });
    const used = this.occupiedSeats(who.id);
    // A lower limit on wake drains excess seats. Existing accounts may still
    // reconnect or reclaim their own return without adding a seat.
    const reserved = this.players.has(who.id);
    if (!reserved && used >= (this.homeSeats || this.capacity)) return this.openPlayer(request, who, "full");
    this.arrivals.add(who.id);
    if (this.pendingSeats && !this.players.has(who.id)) this.pendingSeats.add(who.id);
    try {
      const released = await this.leaveSource(who.id, arrival, home, source, destination);
      if (released !== true) {
        this.crossings.conflicts++;
        if (released === "replaced") return this.openPlayer(request, who, "replaced");
        return new Response("Source changed", { status: 409 });
      }
      if (source && !await admissionReply(this.socketHome.move(who, destination)))
        return new Response("Stale admission", { status: 409 });
      return await this.openPlayer(request, who, null, arrival, reserved, source);
    } catch (error) {
      this.crossings.failed++;
      throw error;
    } finally {
      if (source !== destination) this.voiceBridge?.finishMove(who.id);
      this.pendingSeats?.delete(who.id);
      this.arrivals.delete(who.id);
    }
  }

  refuseUpgrade(who, upgrade, server, reason) {
    who.refused = reason;
    if (reason === "full") this.inspect.event("full", who);
    this.send(server, { t: "kick", reason });
    server.close(CLOSE_KICK, reason);
    return upgrade;
  }

  async openPlayer(request, who, refusal = null, arrival = null, reserved = false, source = null) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [String(who.id)]);
    // The page can request stricter link privacy before transfer, publication
    // or welcome. Only echo the known offers, never arbitrary request data.
    const offer = request.headers?.get("sec-websocket-protocol");
    const flags = /^ooga-links-v1-[12367]$/.test(offer) ? Number(offer.at(-1)) : 0;
    const upgrade = new Response(null, { status: 101, webSocket: client,
      headers: flags ? { "sec-websocket-protocol": offer } : {} });
    if (refusal) return this.refuseUpgrade(who, upgrade, server, refusal);

    // The same page back with the key its last welcome gave (`hold`) takes its record again; any other connection of the
    // account replaces it. The key is no credential: the session already lets this account replace its record.
    const older = this.players.get(who.id), key = arrival || new URL(request.url).searchParams.get("resume");
    const back = !!older && !!key && key === older.resumeKey;
    if (back) this.reclaim(older);
    else if (older) {
      if (older.outsideAnchor) who.outsideAnchor = older.outsideAnchor;
      this.evict(older, "replaced");
    }
    // The account's last connection's outdoor grants are taken back before this one's welcome (#667).
    await audienceRoom.settled(this, who.id);
    if (back && this.players.get(who.id) === older) {
      if (this.env.EQUIPMENT_ENABLED === "1") {
        try { if (!await equipmentRoom.refresh(this, older)) { who.refused = "refused"; server.close(CLOSE_KICK, "revoked"); return upgrade; } }
        catch { who.refused = "failed"; server.close(CLOSE_ERROR, "equipment-unavailable"); return upgrade; }
        if (this.players.get(who.id) !== older) { server.close(CLOSE_KICK, "replaced"); return upgrade; }
      }
      if (this.socketHome && this.env.SITE_VOICE === "1" && this.refreshVoiceStage) {
        await this.refreshVoiceStage(older, who.seat);
        if (this.players.get(who.id) !== older) {
          server.close(CLOSE_KICK, "replaced");
          return upgrade;
        }
      }
      if (this.siteBridge()) {
        await this.siteBridge().arrive(older);
        if (this.players.get(who.id) !== older) { server.close(CLOSE_KICK, "replaced"); return upgrade; }
      }
      // A held body keeps its accepted position or its pending pose.
      // A drop before body selection has no such position to resume.
      if (flags) this.restoreLinkPause(older, older.body ? flags & 3 : flags);
      if (this.hq) older.bedroomPending = older.linksPaused = true;
      this.resume(older, server, who, arrival);
      if ((flags || this.hq) && older.linksPaused) {
        this.bedroomVoiceChanged();
        // A pause lost with the old socket also changes the distance
        // rule on a stationary partner's page. Don't wait for a pose.
        if (this.bedrooms) this.bedrooms.sync();
        else this.enforceStudio();
      }
      if (arrival) this.crossings.recovered++;
      await this.ensureSweep();
      return upgrade;
    }
    if (!reserved && this.occupiedSeats(who.id) >= (this.homeSeats || this.capacity)) return this.refuseUpgrade(who, upgrade, server, "full");

    const spawn = spawnPoint(this.spawnSlot++);
    const p = this.record(server, { ...who, connectionToken: this.connectionToken(), resumeKey: arrival || crypto.randomUUID(), body: null, x: this.aquarium ? 34.15 : spawn.x, y: this.aquarium ? -7.8 : 0, z: this.aquarium ? -36.5 : spawn.z, yaw: spawn.yaw });
    if (flags) this.restoreLinkPause(p, flags);
    if (this.casino) p.zone = "emberden";
    if (this.hq) {
      // Both floors use this socket. Silence starts before the first roster publication.
      p.zone = "hq";
      p.bedroomPending = p.linksPaused = true;
    } else if (this.venue) p.zone = this.venue === "timechain-sphere" ? DOOR_ZONE : "none";
    if (this.arrivals) p.nextArrival = crypto.randomUUID();
    // A roster refresh can flush voice while admission is awaiting a
    // transfer. An empty plan before welcome would silence the carried MIDs.
    if (arrival && source && source !== this.ctx.id.name) p.awaitingWelcome = true;
    const kept = this.pmAccounts.get(p.id);
    if (kept) p.pm.blocked = kept.blocked.slice();
    if (this.authority) {
      this.authority.anchor(p, spawn);
      this.authority.restore(p);
    }
    server.serializeAttachment(this.attachment(p));
    // An owner arriving takes either body back from whoever holds it.
    const own = ownedBody(this.cast, p.login, p.contributor, p.id);
    if (own) for (const o of this.venueRoster?.owners(own) || this.players.values())
      if (o.body && bodyName(o.body).toLowerCase() === own) this.release(o, "owner-here");
    this.pendingSeats?.delete(p.id);
    this.players.set(p.id, p);
    this.socketHome?.changed(p);
    this.sockets.set(server, p);
    if (this.world.on) this.world.arrive(p, source && source !== this.ctx.id.name, this.capacity, ADMISSION_MS);
    if (this.env.EQUIPMENT_ENABLED === "1") {
      // A read that fails admits the player in their own look: a fresh record has no saved choice to protect, and the
      // sweep reads it again. A cosmetic read never keeps anyone off the island.
      try { if (!await equipmentRoom.refresh(this, p, false)) return upgrade; }
      catch { /* retried at the next sweep */ }
      if (this.players.get(p.id) !== p) { server.close(CLOSE_KICK, "replaced"); return upgrade; }
    }
    // A stage can change while the page is between Rooms. Reconcile
    // before restoring a microphone or describing this visit to the page.
    if (this.socketHome && this.env.SITE_VOICE === "1" && this.refreshVoiceStage) {
      await this.refreshVoiceStage(p);
      if (this.players.get(p.id) !== p || p.ws !== server) {
        server.close(CLOSE_KICK, "replaced");
        return upgrade;
      }
    }
    if (this.siteBridge()) {
      const waiting = p.awaitingWelcome;
      p.awaitingWelcome = true;
      await this.siteBridge().arrive(p);
      p.awaitingWelcome = waiting;
      if (this.players.get(p.id) !== p || p.ws !== server) { server.close(CLOSE_KICK, "replaced"); return upgrade; }
    }
    if (arrival && source && source !== this.ctx.id.name && this.acceptVoiceTransfer) {
      await this.acceptVoiceTransfer(p, arrival, source);
      this.voiceBridge?.finishMove(p.id);
      if (this.players.get(p.id) !== p || p.ws !== server) {
        server.close(CLOSE_KICK, "replaced");
        return upgrade;
      }
    }
    this.world.changed();
    if (this.inspect.on) this.inspect.event("join", p, { replaced: !!older });
    this.welcome(p, false);
    if (!this.venueRoster) {
      const join={ t: "join", p: this.view(p) };
      if(this.aquarium){
        for(const q of this.players.values())if(q!==p)this.send(q.ws,q.suite?
          {t:"join",p:{id:p.id,login:p.login,display:p.display,zone:p.zone,body:null}}:join);
      }else this.broadcast(join,server);
    }
    chatMembersRoom.players(this);
    if (this.shared?.home) this.shared.arrived();
    if (this.env.EQUIPMENT_ENABLED === "1") equipmentRoom.changed(this, p);
    else this.sendStudio(p);
    this.updateVoice();
    await this.ensureSweep();
    return upgrade;
  }

  restoreLinkPause(p, flags) {
    // A held record can already be paused. Only an explicit command may lift it.
    if (flags & 1) p.manualPause = true;
    if (flags & 2) p.autoPause = true;
    if (flags & 4 && this.bedrooms) p.bedroomPending = true;
    if (p.manualPause || p.bedroomPending) p.linksPaused = true;
  }

  // The local partner needs the same distance rule before and after travel.
  tellPausePartners(p) {
    for (const id of this.links.get(p.id) || []) {
      const other = this.players.get(id);
      if (other && !other.held && this.links.get(id)?.has(p.id)) this.sendGameLinks(other);
    }
  }

  connectionToken() {
    if (this.venue) return VENUES.get(this.venue)[1] + crypto.randomUUID();
    return (this.aquarium ? "aquarium:" : this.casino ? "casino:" : "") + crypto.randomUUID();
  }

  refreshBedroomLighting(key, replacing) { lighting.refresh(this, key, replacing); }

  // Everything a page hears as its socket opens, a new record's or a resumed one's (`resumed`, its voice kept).
  welcome(p, resumed) {
    // A fresh socket can carry a stricter pause than the last roster entry.
    // This page gets its links in order below, after its welcome.
    if (this.streamMasks?.size && this.links.has(p.id)) chatMembersRoom.syncLinks(this, p.id);
    p.awaitingWelcome = false;
    p.lighting = null;
    const server = p.ws, others = [];
    if (this.venueRoster) this.venueRoster.welcome(p);
    else for (const o of this.players.values()) if (o !== p) {
      others.push(pokerSuites.together(p,o)?this.view(o,broadcastWire.scope(p.zone)):
        {id:o.id,login:o.login,display:o.display,zone:pokerSuites.zoneOf(o),body:null});
    }
    const shared = [...(this.env?.EQUIPMENT_ENABLED === "1" ? ["equipment-v1"] : []), ...(this.inspect.on ? [INSPECT_FEATURE] : []), ...(this.env?.ROOM_FEEDS === "1" ? [roomFeeds.FEATURE] : [])];
    if (this.serverProps) shared.push("server-props-v1");
    if (this.authority) shared.push("movement-authority-v1");
    if (this.roster) shared.push(ROSTER_FEATURE);
    const localVenue = this.venue && [DANCE_FEATURE, CHAT_FEATURE, ...callFeatures(this.env), ...chatMembersRoom.features(this), PM_FEATURE, REACT_FEATURE,
      HAND_EMOJI_FEATURE, LINK_FEATURE, ...shared, ...(this.venue === "timechain-sphere" ? ["door", ROOM_LOCK_FEATURE] :
        this.venue === "arcade" ? [CABINETS.FEATURE, "hockey-v4", BLOCK.FEATURE] : [])];
    this.send(server, { t: "welcome", you: this.view(p), players: others, connectionToken: p.connectionToken, resume: p.resumeKey, ...(resumed ? { resumed: true } : {}), tickHz: TICK_HZ, now: Date.now(), loopEpoch: this.loopEpoch, host: this.hostId, ...(this.hq && this.bedReporter === p ? { bedReporter: this.bedRevision } : {}), followers: this.followers, crew: this.crewFollowers, locks: this.lockedRooms(),
      ...(interiors.enabled(this.env) && !this.aquarium && !this.casino && (this.bedrooms || !this.partitionedIsland && !this.venue) ? { interiors: true } : {}),
      ...(this.laptop && this.bedrooms ? { laptop: true } : {}),
      ...(this.chairs ? { outlook: this.chairs } : {}),
      ...(lighting.enabled(this.env) && !this.aquarium && this.bedrooms ? { lighting: true } : {}),
      ...(this.aquarium || this.casino ? { features: [DANCE_FEATURE, CHAT_FEATURE, ...callFeatures(this.env), ...chatMembersRoom.features(this), PM_FEATURE, REACT_FEATURE, HAND_EMOJI_FEATURE, LINK_FEATURE, ...shared] }
        : { features: ["broadcast-v1", PROP_FEATURE, tessQueue.FEATURE, CABINETS.FEATURE, CABINETS.OUTDOOR_FEATURE, "door", ROOM_LOCK_FEATURE, DANCE_FEATURE, CHAT_FEATURE, ...callFeatures(this.env), ...chatMembersRoom.features(this), PM_FEATURE, CHALK_FEATURE, "hockey-v4", BLOCK.FEATURE, duel.FEATURE, REACT_FEATURE, HAND_EMOJI_FEATURE, LINK_FEATURE, ...audienceRoom.features(this), ...shared] }),
      ...(!this.copy && this.wideReceiver() ? { wideVoice: true } : {}),
      // How many of the voices it may hear a page plays at once, the nearest (voice-nearest.js). Linked partners come on top.
      ...(Number(this.env?.VOICE_NEAREST) > 0 ? { voiceNearest: Number(this.env.VOICE_NEAREST) } : {}),
      // The account speaks from Ooga Chat on another device: this page's own voice waits for the visitor's word.
      ...(this.roster ? { siteRoster: this.roster.welcome(p) } : {}),
      ...(audienceRoom.elsewhere(this, p.id) || this.onChatStage(p.id) && !p.call ? { voiceElsewhere: true } : {}),
      ...(this.arrivals ? { nextArrival: p.nextArrival } : {}),
      ...this.transferVoiceWelcome?.(p),
      ...(this.splitCasino ? { splitCasino: true } : {}),
      ...(localVenue ? { features: localVenue } : {}),
      ...(this.venues?.length ? { venues: this.venues, destination: this.venue } : {}),
      ...(this.islandName && this.partitionedIsland ? { hqFence: true } : {}),
      ...(this.venues?.includes("island-hq") && !this.hq && (this.islandDraining() ||
        this.env.DESTINATION_DRAIN?.split(",").some(s => s.trim() === "island-hq")) ? { hqDraining: true } : {}),
      ...(this.partitionedIsland && !this.venues.includes("timechain-sphere") ? { privateDoorClosed: true } : {}),
      ...chatMembersRoom.welcome(this) });
    if (this.bedrooms) {
      p.bedroomSent = null;
      this.bedrooms.publish(p);
      if (p.returnKey) this.bedrooms.sendReturn(p);
    }
    if (this.islandName && bedroomsEnabled(this.env)) {
      // Even a page predating HQ transfers gets closed gates on a public home.
      this.send(server, { t: "bedrooms", gates: closedBedroomGates, manual: !!p.manualPause,
        auto: !!p.autoPause, quiet: !!p.linksPaused, paused: [] });
    }
    this.roster?.welcomed(p);
    // A message of its own after welcome, so a page that does not know chat ignores it; empty after the room slept.
    const lines = p.suite ? [] : this.chat.list();
    // After a wake the ring can hold a line that the others here have yet to be sent (public-commons.js).
    if (this.publicChat && lines.length) p.chatFrom = lines.at(-1).id;
    this.send(server, { t: "chat-history", messages: lines });
    p.pauseSent = null;
    this.sendLinks(p);
    if (!this.bedrooms && p.linksPaused) this.tellPausePartners(p);
    if (this.aquarium) {
      if (!resumed) this.showSuites(p);
    } else if (this.casino) {
      this.showRollers(p);
      this.showExhibits(p);
    } else if (this.venue) {
      if (this.venue === "arcade") this.sendCabinets(server);
      if (this.venue === "dsb-studio" && p.zone === STUDIO_ZONE) this.sendStudio(p);
    } else {
      this.sendCabinets(server);
      this.chalkShow(p);
      audienceRoom.welcome(this, p);
      duel.welcome(this, p);
    }
    if (this.env.EQUIPMENT_ENABLED === "1") equipmentRoom.welcome(this, p);
  }

  // A socket lost without a word, or closed by its page to come straight back (CLOSE_RECONNECT): the player stays HOLD_MS,
  // standing where they were and heard as they were, so nobody else sees them leave and come back. Their page, coming
  // back with its welcome's key, takes the record again (`resume`); anything else, or nobody by then, ends it (`expire`).
  // What only this connection held goes now, as the page lets go of it at its own close: a cabinet, a match, a duel, the
  // doorway, the chalk, the Studio, a private conversation, the Tess queue's turn and an outdoor grant (#667: no public
  // grant outlives its connection). They host no NPCs while away. `detail` is the close's, for the inspector.
  hold(p, detail) {
    if (this.players.get(p.id) !== p || p.held) return;
    p.lighting = null;
    const step = (t, fn) => { try { fn(); } catch (error) { this.failed("hold", p, error, { t }); } };
    this.finishExhibit(p);
    this.laptop?.leave(p);
    // The resume key carries the same body and voice through HOLD_MS. Keep its suite
    // partition too. A revocation still reaches the held record, and expiry calls drop.
    this.exitRollers(p,true);
    interiors.hold(this, p);
    outlook.leave(this, p, true);
    this.sockets.delete(p.ws);
    // A wake never rebuilds the player from the socket it lost (the constructor reads attachments).
    try { p.ws.serializeAttachment(null); } catch { /* already closed */ }
    if (p.camera) { p.camera = null; this.dirty = true; this.scheduleFlush(); }
    p.ws = GONE;
    p.held = { at: Date.now(), detail, timer: setTimeout(() => this.expire(p), HOLD_MS) };
    if (detail?.said === "travel" && this.voiceBridge && transferVoice.enabled(this)) this.voiceBridge.holdSpeaker(p);
    this.bedrooms?.leave(p, true);
    step("roster", () => this.roster?.changed());
    if (this.inspect.on) step("inspect", () => this.inspect.event("hold", p, { ...detail, zone: p.zone, on: Date.now() - p.joinedAt, voice: inVoice(p) }));
    step("cabinet", () => this.releaseCabinet(p));
    step("motion", () => this.motion?.changed(p));
    step("hockey", () => hockey.leave(this, p.id));
    step("block", () => block.leave(this, p.id));
    step("duel", () => duel.leave(this, p));
    step("door", () => this.cancelDoor(p));
    step("passes", () => this.clearPasses(p));
    step("studio", () => this.leaveStudio(p));
    step("chalk", () => this.chalkLetGo(p));
    step("pm", () => this.privateLeave(p));
    step("tess", () => tessQueue.presence(this, p, true));
    step("audience", () => audienceRoom.hold(this, p));
    step("host", () => this.electHost());
    step("world", () => this.world.changed());
  }

  // Its page is back for the record: a hold goes on until `resume`; a socket still open (half-open, or the page's own
  // close not here yet) is ended quietly, its close finding no record, and held as a lost one would be.
  reclaim(p) {
    if (p.held) return;
    const was = p.ws;
    this.hold(p, { code: 0, said: "resumed", clean: false });
    try { was.close(CLOSE_KICK, "resumed"); } catch { /* already closed */ }
  }

  // The held record on its page's new socket: the same Ooga, place and voice sessions, a new connection token, and a new
  // key for the next time. Nobody else hears anything; the page hears a welcome that says so.
  resume(p, server, who, arrival = null) {
    this.voiceBridge?.forgetMove(p.id);
    clearTimeout(p.held.timer);
    const away = Date.now() - p.held.at;
    p.held = null;
    // Its page may have changed place meanwhile. It sends its pose and its zone again, as a new connection does.
    p.zoneTold = false;
    p.ws = server;
    if (this.socketHome) {
      p.seat = who.seat;
      this.socketHome.changed(p);
    }
    p.login = who.login; p.display = who.display; p.contributor = who.contributor;
    if (this.env.EQUIPMENT_ENABLED === "1") p.equipmentSession = who.equipmentSession;
    p.connectionToken = this.connectionToken();
    p.resumeKey = arrival || crypto.randomUUID();
    if (this.arrivals) p.nextArrival = crypto.randomUUID();
    p.seenAt = p.hereAt = Date.now();
    // Its voice list is sent again whatever it was; its outdoor grants went with the hold, and it asks again as a new
    // connection does.
    p.sent = null;
    p.suiteResumed = !!p.suite;
    p.outdoor = null;
    server.serializeAttachment(this.attachment(p));
    this.sockets.set(server, p);
    if (this.inspect.on) this.inspect.event("resume", p, { away });
    this.welcome(p, true);
    this.motion?.changed(p);
    if(this.aquarium)this.scheduleSlotPull();
    if (this.env.EQUIPMENT_ENABLED === "1") equipmentRoom.changed(this, p);
      this.rearrive(p);
      if (this.shared?.home) this.shared.arrived();
      tessQueue.presence(this, p);
      this.sendStudio(p);
    this.electHost();
    this.updateVoice();
    this.world.changed();
  }

  // What arriving in its zone sends (the `zone` handler's), sent again to a resumed page: its own close forgot it all,
  // and its `zone` repeats the zone the record already has, which the room takes as no change. The locked room's PIN
  // while the room is still locked, the air hockey tables, a Block Frenzy match, and a doorway crossing under way.
  rearrive(p) {
    this.showExhibits(p);
    this.showSuites(p);this.showRollers(p);
    const lock = p.roomLock && this.roomOf(p.zone) === p.roomLock.room ? this.roomLocks.get(p.roomLock.room) : null;
    if (lock) this.send(p.ws, { t: "door", op: "room-pin", room: p.roomLock.room, pin: lock.pin });
    hockey.arrive(this, p);
    block.arrive(this, p);
    this.replayDoor(p);
  }

  // Not back in time: the leave everyone else would have heard at the close.
  expire(p) {
    if (this.players.get(p.id) !== p || !p.held) return;
    const detail = p.held.detail;
    this.drop(p, "closed", { ...detail, held: true });
  }

  // The map first; a socket it does not hold (an Ooga Chat member's) is looked up by its attachment, as before the map,
  // and a player found that way is kept in the map.
  byWs(ws) {
    const known = this.sockets.get(ws);
    if (known) return this.players.get(known.id) === known ? known : null;
    const a = ws.deserializeAttachment();
    const p = a && this.players.get(a.id);
    if (!p || p.ws !== ws) return null;
    this.sockets.set(ws, p);
    return p;
  }

  // A message whose handling throws, at once or in the promise it returns, ends the socket that sent it and nothing else:
  // uncaught, it would reach the runtime, which may reset the object and drop every player and Ooga Chat member with it.
  webSocketMessage(ws, message) {
    if (this.retiredChat) return;
    // The props room has no players. Its sockets are the island homes' own.
    if (this.homeLinks) return this.homeLinks.message(ws, message);
    let out;
    try { out = this.handleMessage(ws, message); } catch (error) { this.messageFailed(ws, message, error); return; }
    if (out && typeof out.then === "function") return out.catch((error) => this.messageFailed(ws, message, error));
    return out;
  }

  messageFailed(ws, message, error, type = null) {
    let p = null, member = false, t = type || (typeof message === "string" ? "text" : "binary");
    try { p = this.byWs(ws); member = !p && commonsRoom.closed(this, ws); } catch { /* an attachment that cannot be read */ }
    if (typeof message === "string") try { const msg = parseClientMessage(message); if (msg && msg.t) t = msg.t; } catch { /* named "text" */ }
    this.failed("message", p, error, { t, member });
    if (p) {
      // drop runs each of its steps alone, so a helper's fault cannot stop it; this is the last resort should drop itself fail.
      try { this.drop(p, "failed", { code: CLOSE_ERROR }); } catch (again) {
        this.failed("message", p, again, { t: "drop" });
        if (this.players.get(p.id) === p) {
          this.players.delete(p.id);
          if (this.pendingSeats && this.arrivals.has(p.id)) this.pendingSeats.add(p.id);
          this.venueRoster?.leave(p);
        }
        this.sockets.delete(ws);
        this.motion?.changed(p);
      }
    }
    try { ws.serializeAttachment(null); } catch { /* a failed attachment must not prevent the close */ }
    try { ws.close(CLOSE_ERROR, "server error"); } catch { /* already closed */ }
  }

  // A socket sending far more than a page does (protocol.js `flooding`) is put out, and its account waits to come back.
  flooded(p, message) {
    const now = Date.now();
    if (!flooding(p, message, now)) return false;
    this.floods.add(p.id, now);
    this.evict(p, "flood");
    return true;
  }

  handleMessage(ws, message) {
    this.pressure?.incoming(message);
    const p = this.byWs(ws);
    const meter = this.inspect.meter;
    if (!p) {
      const a = ws.deserializeAttachment();
      meter?.incoming(a && a.community ? "community" : "unknown", message);
      if (a && a.community) { this.countLoad(LOAD_CHAT, true); return commonsRoom.message(this, ws, parseClientMessage(typeof message === "string" ? message : ""), Date.now(), message); }
      return;
    }
    this.countLoad(pokerSuites.zoneOf(p), true);
    if (this.socketHome && !(p.seat?.until > Date.now())) { this.evict(p, "stale"); return; }
    this.inspect.count("in");
    this.inspect.count("inBytes", typeof message === "string" ? message.length : message.byteLength);
    if (this.flooded(p, message)) { meter?.incoming("rejected", message); return; }
    if (!ownedBody(this.cast, p.login, p.contributor, p.id)) { meter?.incoming("rejected", message); this.evict(p, "revoked"); return; }
    if (typeof message !== "string") {
      meter?.incoming("binary", message);
      // Copies and the aquarium relay no NPC, prop or game frames.
      if (this.aquarium || this.casino) return;
      if (this.laptop && message instanceof ArrayBuffer && message.byteLength >= 4) {
        const magic = new DataView(message).getUint32(0, true);
        if (magic === VIDEO || magic === AUDIO) return this.laptop.frame(p, message, magic);
      }
      if (this.venue && (this.venue !== "arcade" || !(message instanceof ArrayBuffer) ||
          message.byteLength < 4 || new DataView(message).getUint32(0, true) !== BLOCK.MAGIC)) return;
      if (message instanceof ArrayBuffer && message.byteLength >= 4 && new DataView(message).getUint32(0, true) === BLOCK.MAGIC) block.frame(this, p, message);
      else if (message instanceof ArrayBuffer && message.byteLength >= 4 && new DataView(message).getUint32(0, true) === GHOST_MAGIC) return; // HALLOWEEN: a page from before the hunt ran on the server (game-host.js)
      else if (message instanceof ArrayBuffer && message.byteLength >= 4 && new DataView(message).getUint32(0, true) === PROP_MAGIC) this.propFrame(p, message);
      else this.npcFrame(p, message);
      return;
    }
    const msg = parseClientMessage(typeof message === "string" ? message : "");
    meter?.incoming(msg ? msg.t : "rejected", message);
    if (msg === false) {
      this.drop(p, "protocol", { code: CLOSE_PROTOCOL });
      ws.close(CLOSE_PROTOCOL, "unreadable message");
      return;
    }
    // The page's own timer sends it, so it is no sign of anyone there (`hereAt`).
    if (msg && msg.t === "laptop") {
      p.seenAt = Date.now();
      return this.laptop?.command(p, msg);
    }
    if (msg && msg.t === "feed") { p.seenAt = Date.now(); return roomFeeds.message(this, p, msg.k, readFeed); }
    if (msg?.t === "lighting" && !this.aquarium) {
      p.seenAt = Date.now();
      if (msg.index !== undefined) p.hereAt = p.seenAt;
      return lighting.command(this, p, msg);
    }
    p.seenAt = Date.now();
    if (msg?.t !== "interior" || msg.i >= 0) p.hereAt = p.seenAt;
    if (!msg) return;
    // If the wake never arrived, service the same due batch from a live socket. tick takes its
    // busy flag before yielding, so neither a second message nor a late alarm can duplicate the call.
    if (this.socketHome && p.seenAt > this.socketHome.deadline() + SEAT_ALARM_GRACE_MS)
      this.background(this.socketHome.tick().then(() => this.scheduleAlarm()));
    // Kept now, so a room that sleeps until its next sweep still knows it.
    if (msg.t === "here") { ws.serializeAttachment(this.attachment(p)); return; }
    // Only the two link settings travel. All other bedroom commands stay
    // behind the island's ordinary message and access checks.
    if (!this.bedrooms && msg.t === "bedroom" && (msg.op === "pause" || msg.op === "auto")) {
      const field = msg.op === "pause" ? "manualPause" : "autoPause";
      if (p.held || !!p[field] === msg.on || !msg.on && p.nextPause > p.seenAt) return;
      p.nextPause = p.seenAt + 300;
      p[field] = msg.on;
      p.linksPaused = !!p.manualPause;
      this.saveAttachment(p);
      this.sendGameLinks(p);
      if (msg.op === "pause") {
        this.tellPausePartners(p);
        this.bedroomVoiceChanged();
        this.enforceStudio();
      }
      return;
    }
    // Crossing sea level requires a new socket. A zone message cannot move a player between objects.
    if (this.aquarium && !AQUARIUM_MESSAGES.has(msg.t)) return;
    if (this.casino && !CASINO_MESSAGES.has(msg.t)) return;
    // Furniture and laptop use require a live hub visit, never NPC or prop authority.
    if (this.hq && msg.t === "hub") {
      p.inHub = msg.on;
      this.electBedReporter();
      if (!msg.on) { interiors.presence(this, p); outlook.leave(this, p); }
      return;
    }
    if (this.venue && !(this.hq && HQ_MESSAGES.has(msg.t)) && !VENUE_MESSAGES.has(msg.t) && !(this.venue === "timechain-sphere" && msg.t === "door") &&
        !(this.venue === "dsb-studio" && msg.t === "studio") && !(this.venue === "arcade" && ARCADE_MESSAGES.has(msg.t))) return;
    if (this.partitionedIsland && !this.bedrooms && msg.t === "interior") return;
    if (this.partitionedIsland && msg.t === "zone" && this.wrongVenue(msg.name)) return;
    if (this.venues?.length) {
      if (msg.t === "door" && this.venues.includes("timechain-sphere") && this.venue !== "timechain-sphere") return;
      if (msg.t === "studio" && this.venues.includes("dsb-studio") && this.venue !== "dsb-studio") return;
      if ((msg.t === "bf" || msg.t === "hockey") && this.venues.includes("arcade") && this.venue !== "arcade") return;
    }
    if ((this.splitCasino || this.venueUnavailable) && msg.t === "zone" && BLEND.group(msg.name) === "emberden") return;
    if (msg.t === "zone" && /^emberden-(?:aquarium|p[1-6])$/.test(msg.name)) return;
    // Once a connection, after a rejoin: why the page's last socket ended, as the page saw it (net.js).
    if (msg.t === "back") {
      if (!p.backSaid) { p.backSaid = true; this.inspect.event("back", p, { why: msg.why, code: msg.code, clean: msg.clean, down: msg.down }); }
      return;
    }
    if (msg.t === "action-reply") {
      if (multiplayerRuntime(this.env) && this.env.INTERACTION_PILOT === "1") interactionMessage(this, p, msg);
      return;
    }
    if (msg.t === "bedroom") return this.bedrooms?.command(p, msg);
    if (msg.t === "outlook") return outlook.command(this, p, msg);
    if (msg.t === "cabinet") { this.cabinetMessage(p, msg); return; }
    // While playing, the room owns the floor pose and body, regardless of game-scene reports.
    if (p.cabinet && ["pose", "zone", "body", "blend", "hp", "shot", "swing", "prop", "hockey", "bf", "duel"].includes(msg.t)) return;
    if (msg.t === "tess-guide") { tessQueue.message(this, p, msg); return; }
    if (msg.t === "bf") { block.message(this, p, msg); return; }
    // Duels save their own attachments as they change (duel.js).
    if (msg.t === "chair-invite") {
      const q = this.players.get(msg.to);
      const ok = q && q !== p && BLEND.group(p.zone) === "emberden" && p.pokerVoice === (msg.table < 7 ? 8 + msg.table : 20 + msg.table - 7) &&
        (msg.table < 7 || this.deckGuest(p.id)) &&
        !p.pm.blocked.includes(q.id) && !q.pm.blocked.includes(p.id) &&
        takeToken(this.pmAccount(p).invite, PM_INVITE_HZ, p.seenAt, PM_INVITE_BURST);
      if (ok) this.send(q.ws, { t: msg.t, from: p.login, name: p.display || p.login, table: msg.table, seat: msg.seat, friend: msg.friend, min: msg.min });
      this.send(p.ws, { t: msg.t, sent: !!ok });
      return;
    }
    if (msg.t === "treasury") { this.startExhibit(p,msg.index); return; }
    if (msg.t === "duel") {
      if (this.islandName && routeDuel(this, p, msg)) return;
      if (msg.op === "wind" || msg.op === "relax") return;
      duel.message(this, p, msg);
      return;
    }
    if (msg.t === "hockey") { hockey.message(this, p, msg); ws.serializeAttachment(this.attachment(p)); return; }
    if (CONTROL_FRAMES.has(msg.t)) {
      if (!p.controlBucket) p.controlBucket = { tokens: CONTROL_BURST, at: p.seenAt };
      if (!takeToken(p.controlBucket, CONTROL_HZ, p.seenAt, CONTROL_BURST)) return;
    }
    if (msg.t === "interior" && !this.aquarium) return interiors.command(this, p, msg);
    if (msg.t === "site-roster-resync") return this.roster?.resync(p);
    if (msg.t === "gallery-lift") return this.galleryCommand(p, msg);
    if(msg.t==="lift"){
      if(msg.exit!==undefined){
        if(this.rollers && rollers.exitTrip(this.rollers,p,msg.exit,Date.now())){
          this.saveAttachment(p);this.dirty=true;this.advanceRollers();this.scheduleFlush();
        }
        return;
      }
      return this.rollerEntry(p,msg.floor,msg.check);
    }
    if(msg.t==="suite"){if(!p.suitePending)return this.suiteCommand(p,msg);return;}
    if (msg.t === "studio") {
      this.studioMessage(p, msg);
    } else if (msg.t === "pose") {
      if (!takeToken(p.bucket, MOVE_HZ, p.seenAt) || !this.rollerPose(p,msg) || !this.suitePose(p,msg)
          || this.bedrooms && !this.bedrooms.admit(p, msg)) { meter?.refusedPose(); return; }
      // A new connection's pose comes before its zone, which may not be the mainland the checks below take it for.
      if (this.motion && !p.zoneTold) p.firstPose = { x: msg.x, y: msg.y, z: msg.z, yaw: msg.yaw };
      // No home can decide if the body, its pet or its broadcast eye may enter HQ.
      if (this.islandName && this.partitionedIsland) {
        if (fenced(p.zone, msg.x, msg.y, msg.z)) { meter?.refusedPose(); return; }
        if (msg.pet && fenced(p.zone, msg.pet[0], msg.pet[1], msg.pet[2])) msg.pet = undefined;
        if (msg.bc && fenced(p.zone, msg.bc[0] / 100, msg.bc[1] / 100, msg.bc[2] / 100)) msg.bc = undefined;
      }
      this.pressure?.pose(p, p.seenAt);
      meter?.pose(p, p.seenAt);
      p.x = msg.x; p.y = msg.y; p.z = msg.z; p.yaw = msg.yaw;
      // All four bridges and the air off the rim share mainland coordinates.
      // Keep validating each step so returning inland isn't one long move.
      if (this.authority && (p.zone === "outside" || p.zone === "between")) this.authority.pose(p, msg);
      if (p.zone === STUDIO_ZONE && this.studio.onAir) this.returnFromStage(p);
      if(this.aquarium && !this.slotTimer && pokerSlotFloor.downstairs(p.y))this.scheduleSlotPull();
      if(p.exhibit && !this.exhibitInReach(p,p.exhibit.index)) this.finishExhibit(p);
      if (msg.g && p.body && p.body.startsWith("gorilla:")) { p.g = msg.g; p.gx = msg.gx || null; }
      // Only an Ooga wears a jetpack or holds a weapon; a pose without one says it has none.
      const ooga = !!p.body && !p.body.startsWith("gorilla:");
      p.j = ooga && msg.j ? msg.j : 0;
      p.f = p.j ? msg.f : undefined;
      p.pet = ooga && !msg.r && !(p.equipment?.trip > 0) ? msg.pet : undefined;
      p.w = ooga && msg.w ? msg.w : 0;
      p.sg = ooga && msg.sg ? msg.sg : 0;
      p.camera = null;
      const cameraScope = msg.bc && broadcastWire.scope(p.zone);
      if (cameraScope && p.body && (ooga || msg.bc.length === 7) && !p.suite && !p.suiteEntry && this.chatRosters) {
        for (const [id, chat] of this.chatRosters) if (chat.publisher === "gh:" + p.id) {
          const a = msg.bc;
          // A hovering drone can stay anywhere in its public exterior while the
          // host walks away. Keep the old reach check for legacy mounts.
          const drone = a[5] === 0 && (cameraScope === "main" || cameraScope === "dsb");
          if (a[5] === 4 || drone || Math.hypot(a[0]/100-p.x,a[1]/100-p.y,a[2]/100-p.z) <= 55.02) {
            p.camera = a; p.cameraAt = p.seenAt; p.cameraZone = p.zone; p.cameraChat = id;
          }
          break;
        }
      }
      p.v = ooga && msg.v ? msg.v : null; p.va = p.v ? p.seenAt : 0;
      p.r = p.pet ? 0 : ooga ? msg.r : undefined;
      p.d = ooga ? msg.d : undefined;
      p.bedroomPose = !!p.body && (p.zone === "hq" || p.zone === "hq-basement");
      this.bedrooms?.pose(p);
      if (this.petHomes) equipmentRoom.pose(this, p);
      if (p.duelRec) duel.pose(this, p);
      if (p.sharedFight) rememberDuelPose(this, p);
      outlook.pose(this, p);
      if (p.interior) interiors.pose(this, p);
      p.poseSeq = (p.poseSeq || 0) + 1;
      this.serverProps?.walk(p);
      const seatLost = Number.isInteger(p.studioSeat) && !studioSeatAllowed(p, p.studioSeat, this.players.values());
      if (seatLost) { delete p.studioSeat; this.removeStudioSpeaker(p.id); this.studio.revision++; this.persistStudio(); this.enforceStudio(); }
      if (this.chalkEditor && this.chalkEditor.id === p.id && this.chalkRefusal(p)) this.chalkLetGo(p);
      this.dirty = true;
      this.scheduleFlush();
      // The room's busiest message: its fields reach the attachment at most once a second, or with any other change, and
      // never later than a second after the last pose (`savePoses`), so a woken room still knows where everyone stands.
      // Nothing else a pose changes is in the attachment unless it took away a Studio seat, which is saved at once.
      if (!seatLost && p.seenAt - p.savedAt < POSE_SAVE_MS) { this.saveLater(p); return; }
    } else if (msg.t === "prop") {
      if (this.serverProps) {
        if (takeToken(p.propInBucket || (p.propInBucket = { tokens: SHOT_BURST, at: p.seenAt }), SHOT_HZ, p.seenAt, SHOT_BURST))
          this.serverProps.input(p, msg);
        return;
      }
      // A follower's own round, blow or poke at a loose prop, for the island's host alone, which simulates the props
      // (src/js/prop-sync.js); nothing says who sent it and nothing is kept.
      const host = this.players.get(this.hostId);
      if (this.hubRelay && !host && this.hostId && p.props && this.npcEligible(p)) {
        if (takeToken(p.propInBucket || (p.propInBucket = { tokens: SHOT_BURST, at: p.seenAt }), SHOT_HZ, p.seenAt, SHOT_BURST))
          this.hubRelay.offer(p, msg);
        return;
      }
      if (this.hubRelay && !this.hubRelay.leader(host)) return;
      if (!this.npcEligible(p) || !p.props || !host || host === p || !this.npcEligible(host) || !host.props) return;
      if (!takeToken(p.propInBucket || (p.propInBucket = { tokens: SHOT_BURST, at: p.seenAt }), SHOT_HZ, p.seenAt, SHOT_BURST)) return;
      this.send(host.ws, JSON.stringify({ t: "prop", k: msg.k, a: msg.a }));
      return;
    } else if (msg.t === "hub") {
      const crew = msg.on && msg.crew === true, sameCrew = crew === !!p.crew && (msg.on && msg.props === true) === !!p.props;
      p.props = msg.on && msg.props === true;
      p.crew = crew;
      if (msg.on === p.inHub && sameCrew) return;
      p.inHub = msg.on;
      if (!msg.on) { interiors.presence(this, p); outlook.leave(this, p); }
      tessQueue.presence(this, p);
      this.electHost();
      // A page arriving on the island catches up with the NPCs at once rather than at the next frame.
      if (this.npcEligible(p) && p.crew && p.id !== this.hostId && this.lastNpc && this.send(p.ws, this.lastNpc)) { this.inspect.count("npcOut"); this.inspect.count("npcBytes", this.lastNpc.byteLength); }
    } else if (msg.t === "visible") {
      // A page hidden in a Block Frenzy match hands its hosting on; shown again, it comes back a guest (block.js).
      if (msg.on === p.visible) return;
      p.visible = msg.on;
      if (this.hq) this.electBedReporter();
      if (this.petHomes) equipmentRoom.pose(this, p);
      interiors.presence(this, p);
      if (!msg.on) outlook.leave(this, p);
      tessQueue.presence(this, p);
      this.inspect.event("visible", p, { visible: msg.on });
      block.visibility(this, p);
    } else if (msg.t === "zone") {
      const first = !p.zoneTold, spot = p.firstPose;
      p.zoneTold = true;
      p.firstPose = null;
      if (msg.name === p.zone) return;
      const room = this.roomOf(msg.name);
      if (room >= 0 && !this.mayEnter(p, room, Date.now())) { this.send(p.ws, { t: "door", op: "denied", reason: "locked" }); return; }
      if (msg.name !== DOOR_ZONE) this.cancelDoor(p);
      if (msg.name !== p.zone) this.clearPasses(p);
      const leavingStudio = p.zone === STUDIO_ZONE, from = p.zone;
      if (msg.name !== "arcade.hall") hockey.leave(this, p.id);
      if (msg.name !== BLOCK.ZONE) block.leave(this, p.id);
      this.finishExhibit(p);
      this.releaseSuite(p,"leave");this.exitRollers(p,false);
      p.pet = undefined;
      interiors.leave(this, p);
      p.bedroomPose = false;
      p.camera = null;
      if (this.islandName) {
        p.g = p.gx = null;
        p.j = p.w = p.sg = p.va = 0;
        p.f = p.r = p.d = undefined;
        p.v = null;
      }
      p.zone = msg.name;
      this.laptop?.zone(p);
      // Until its next pose, a player who changed coordinates still has the ones they left (island-motion.js). A fresh
      // connection sends its pose first, then its first zone.
      if (!first && !BLEND.sameFrame(from, p.zone)) p.zoneSeq = p.poseSeq || 0;
      if (p.zone === "outside" || p.zone === "between") this.authority?.restore(p, from);
      else {
        if (from === "outside" || from === "between") this.authority?.leave(p, p.zone);
        // Another land's coordinates were never the mainland's to correct: they stand where their page has them.
        if (first && spot && !fenced(p.zone, spot.x, spot.y, spot.z)) Object.assign(p, spot);
      }
      if (this.bedrooms) p.outsidePose = false;
      // A fresh connection sends its cached pose before its zone.
      if (p.bedroom) {
        if (p.bedroom.zone === p.zone) this.bedrooms.pose(p);
        else this.bedrooms.leave(p, false);
      }
      if (p.zone === STUDIO_ZONE && this.studio.onAir) this.returnFromStage(p);
      this.showExhibits(p);
      this.showSuites(p);this.showRollers(p);
      duel.check(this, p);
      tessQueue.presence(this, p);
      this.inspect.event("zone", p, { from, to: p.zone });
      this.world.changed();
      this.roster?.changed();
      this.roomZoneChanged(p, from);
      hockey.arrive(this, p);
      block.arrive(this, p);
      p.pokerVoice = p.pokerNear = null;
      if (this.chalkEditor && this.chalkEditor.id === p.id && this.chalkRefusal(p)) this.chalkLetGo(p);
      // A crossing belongs to the zone it started from (everyone resets theirs on this broadcast). A zone that is the
      // place being crossed into turns it round, so the same places stay heard: off a crossing's far end that is none,
      // and across the arcade hallway's midpoint (#422) the same crossing seen from its other end. Else the page reports
      // its next one after its zone.
      // Between two zones of the main world it stands as it is: there a crossing is a level, whatever the zone.
      if (!BLEND.world(from) || !BLEND.world(p.zone)) {
        const across = p.blendTo && BLEND.place(p.zone) === BLEND.place(p.blendTo) && BLEND.STEPS - p.blendK > 0;
        p.blendTo = across ? BLEND.place(from) : null; p.blendK = across ? BLEND.STEPS - p.blendK : 0;
      }
      if (leavingStudio) this.leaveStudio(p);
      this.walletsArrive(p);
      if (p.zone === STUDIO_ZONE) { this.enforceStudio(); this.sendStudio(p); }
      if (this.venueRoster) this.venueRoster.zone(p, BLEND.sameFrame(from, p.zone));
      else this.broadcast({ t: "zone", id: p.id, name: p.zone });
      if (this.env.EQUIPMENT_ENABLED === "1") equipmentRoom.moved(this, p, from);
      if (p.blendTo) this.broadcast({ t: "blend", id: p.id, to: p.blendTo, k: p.blendK }, p.ws);
      // A page that moved groups let go of every voice, so it always hears where it is now, changed list or not.
      p.sent = null;
      this.enforceStudio(); this.updateVoice();
      this.replayDoor(p);
    } else if (msg.t === "blend") {
      // Only a crossing the player's zone has (#392, `BLEND.crossable`); a step anywhere else is no crossing.
      const to = msg.to && BLEND.crossable(p.zone, msg.to) ? msg.to : null, k = to ? msg.k : 0;
      if (to === p.blendTo && k === p.blendK) return;
      if (!takeToken(p.blendBucket, BLEND_HZ, p.seenAt)) return;
      // Who may hear whom changes only when a place is gained or lost: starting or ending a crossing, or reaching an end.
      const places = (t, step) => !t ? 0 : step >= BLEND.STEPS ? 1 : 2;
      const replan = to !== p.blendTo || places(to, k) !== places(p.blendTo, p.blendK);
      p.blendTo = to; p.blendK = k;
      this.broadcast({ t: "blend", id: p.id, to, k }, p.ws);
      this.motion?.tick();
      if (replan) this.updateVoice();
    } else if (msg.t === "poker-voice") {
      const near = msg.near ?? null;
      if (BLEND.group(p.zone) !== "emberden" || msg.table === p.pokerVoice && String(near) === String(p.pokerNear ?? null)) return;
      if ((msg.table >= 16 || (Array.isArray(near) ? near.some(id => id >= 16) : near >= 16)) && !this.deckGuest(p.id)) return;
      p.pokerVoice = msg.table; p.pokerNear = near;
      p.sent = null;
      // Also closes the receiver's tracks for players at the table it left.
      this.enforceStudio(); this.updateVoice();
    } else if (msg.t === "hp") {
      if (msg.v === p.hp && msg.ko === p.ko) return;
      if (!takeToken(p.hpBucket, HP_HZ, p.seenAt)) return;
      p.hp = msg.v;
      p.ko = msg.ko;
      this.broadcast({ t: "hp", id: p.id, v: p.hp, ko: p.ko }, p.ws);
      this.motion?.tick();
    } else if (msg.t === "mute") {
      if (msg.on === p.muted) return;
      p.muted = msg.on;
      this.voiceState(p);
    } else if (msg.t === "call") {
      // In a hosted chat's voice (docs/ooga-chat-hosts.md): the page has paused its island voice; others show the mark.
      if (!callOn(this.env) || msg.on === !!p.call) return;
      p.call = msg.on;
      this.siteBridge()?.observe(p);
      if (this.env?.VOICE_ROOM_PILOT === "1") this.voiceMovement(p, this.motion?.assignment(p));
      this.broadcast({ t: "call", id: p.id, on: this.inCall(p) }, p.ws);
    } else if (msg.t === "chat") {
      // Nothing in the attachment changes.
      return this.say(p, msg.text, msg.clientId, msg.suite);
    } else if (msg.t === "pm") {
      // Saves each attachment it changes itself.
      return this.privateMessage(p, msg);
    } else if (msg.t === "react") {
      // A reaction over a driven body, for the players who can see it to draw; nothing is kept.
      if (!p.body || !this.reactToken(p)) return;
      if (this.islandName && this.env.INTERACTION_PILOT === "1") shareOutside(this, p, msg);
      const out = JSON.stringify({ t: "react", id: p.id, e: msg.e });
      for (const other of this.players.values()) if (other !== p && pokerSuites.together(p,other) && seenTogether(other.zone, p.zone)) this.send(other.ws, out);
      // Speaking outdoors, Ooga Chat's audience sees it too (#668).
      audienceRoom.islandReaction(this, p, msg.e);
      return;
    } else if (msg.t === "hand") {
      if (msg.on === p.hand && (!msg.on || msg.tone === p.handTone && msg.e === p.handEmoji)) return;
      // Over the bucket the change is refused, and the sender hears the hand the room still holds, so its page never
      // shows one nobody else sees.
      if (!this.reactToken(p)) {
        this.send(p.ws, { t: "hand", id: p.id, on: p.hand, tone: p.handTone, e: p.handEmoji });
        return;
      }
      p.hand = msg.on;
      p.handTone = msg.tone;
      p.handEmoji = msg.e;
      this.broadcast({ t: "hand", id: p.id, on: p.hand, tone: p.handTone, e: p.handEmoji }, p.ws);
      this.motion?.tick();
      // An outdoor speaker's hand is in Ooga Chat's roster too (#668).
      audienceRoom.world(this);
    } else if (msg.t === "outdoor") {
      // Ooga Chat's outdoor handshake (room-audience.js): each frame in order, the grant saved on the attachment there.
      return audienceRoom.outdoor(this, p, msg);
    } else if (msg.t === "audience-view" || msg.t === "audience-resync") {
      // Ooga Chat's panel (room-audience.js): its zone rides the attachment, saved there.
      return audienceRoom.view(this, p, msg.zone, msg.t === "audience-resync");
    } else if ((msg.t === "link" || msg.t === "link-all") && this.siteBridge()) {
      return this.siteBridge().link(p, msg);
    } else if (this.aquarium && (msg.t === "link" || msg.t === "link-all")) {
      return this.aquariumLink(p, msg);
    } else if (msg.t === "link") {
      if (this.casino) return this.aquariumLink(p, msg);
      // Nothing in the attachment changes: asks live in storage, by account.
      return this.linkMessage(p, msg);
    } else if (msg.t === "link-all") {
      if (this.casino) return this.aquariumLink(p, msg);
      return this.linkAllMessage(p);
    } else if (msg.t === "door") {
      return this.doorMessage(p, msg);
    } else if (msg.t === "chalk") {
      return this.chalkMessage(p, msg);
    } else if (msg.t === "wallet") {
      // Nothing in the attachment changes: a room that sleeps forgets the wallets, which end within a minute anyway.
      return this.walletMessage(p, msg);
    } else if (msg.t === "shot" || msg.t === "swing") {
      // Cosmetic by default. In the staging pilot the same rate-admitted
      // attack drives physics, duel resolution and the relayed visual.
      if (!p.body || p.body.startsWith("gorilla:")) return;
      if (msg.aim && (!this.authority || p.zone !== "outside")) return;
      const shot = msg.t === "shot", burst = shot ? SHOT_BURST : SWING_BURST;
      const bucket = shot ? p.shotBucket || (p.shotBucket = { tokens: burst, at: p.seenAt })
        : p.swingBucket || (p.swingBucket = { tokens: burst, at: p.seenAt });
      if (!takeToken(bucket, shot ? SHOT_HZ : SWING_HZ, p.seenAt, burst)) {
        if (shot) p.duelShotIntent = null;
        else p.duelSwing = p.duelWind = null;
        return;
      }
      if (this.authority && p.zone === "outside" && !this.authority.weapon(p, msg)) return;
      if (shot && (p.duelShotIntent || this.authority && p.sharedFight)) admitDuelShot(this, p, msg.a);
      if (!shot && p.sharedFight) admitDuelSwing(this, p, msg.bash);
      if (this.islandName && this.env.INTERACTION_PILOT === "1") shareOutside(this, p, msg);
      const out = JSON.stringify(shot ? { t: "shot", id: p.id, a: msg.a } : { t: "swing", id: p.id });
      // HALLOWEEN (#422): one fired in the ghost arena also reaches its hallway's spectators (`watchesGhost`), who see and
      // hear the hunt; one from the hallway stays there.
      const arena = inGhostArena(p);
      for (const other of this.players.values()) {
        if (other === p || !(arena ? watchesGhost(other) : seenTogether(other.zone, p.zone))) continue;
        if (arena && (p.huntSeat?.role === "watch" || p.huntSeat?.match !== other.huntSeat?.match)) continue;
        this.send(other.ws, out);
      }
      return;
    } else if (msg.t === "body") {
      if (msg.name === p.body) return;
      interiors.leave(this, p);
      outlook.leave(this, p);
      this.releaseSuite(p,"leave");this.exitRollers(p,false);
      this.finishExhibit(p);
      hockey.leave(this, p.id);
      block.leave(this, p.id);
      duel.leave(this, p);
      const refusal = claimRefusal(this.cast, p.login, msg.name, this.players.values(), p.contributor, p.id);
      if (refusal) {
        this.send(ws, { t: "release", name: msg.name, reason: refusal });
        if (p.body === null) return;
        p.body = null;
      } else {
        p.body = msg.name;
      }
      if (!p.body) this.bedrooms?.leave(p, false);
      if (!p.body) { this.cancelDoor(p); this.clearPasses(p); }
      if (!p.body && p.huntSeat) hunts.leave(this, p, true);
      this.chalkLetGo(p);
      p.bedroomPose = false;
      p.camera = null;
      // Another body, or none: its normalized health is reported afresh.
      p.hp = 100;
      p.ko = false;
      p.g = p.gx = null;
      p.j = p.w = p.sg = 0; p.pet = p.f = undefined; p.v = null; p.va = 0; p.r = undefined; p.d = undefined;
      if (!p.body) this.leaveStudio(p);
      const body={ t: "body", id: p.id, name: p.body };
      if (this.aquarium) this.scheduleSlotPull();
      if (this.venueRoster) this.venueRoster.body(p);
      else if(this.aquarium){
        for(const q of this.players.values())if(pokerSuites.together(p,q))this.send(q.ws,body);
      }else this.broadcast(body);
      if (this.env.EQUIPMENT_ENABLED === "1") equipmentRoom.changed(this, p);
      this.enforceStudio(); this.updateVoice();
    }
    // A zone, body or crossing that no longer matches an open outdoor grant takes it back (#667).
    if (this.motion && (msg.t === "body" || msg.t === "zone")) {
      if (msg.t === "body") p.motionSession = null;
      this.motion.changed(p);
    }
    audienceRoom.check(this, p);
    ws.serializeAttachment(this.attachment(p));
    p.savedAt = p.seenAt;
    p.posePending = false;
    if (this.placeNotes) this.background(this.placeNotes.give(p));
  }

  // One timer for the room, armed by the first pose held back and gone once it fires: every player still holding one
  // is saved then. The room cannot hibernate while it is pending, a second at most after the last pose.
  saveLater(p) {
    p.posePending = true;
    if (this.poseTimer) return;
    this.poseTimer = setTimeout(() => this.savePoses(), POSE_SAVE_MS);
  }

  savePoses() {
    this.poseTimer = 0;
    const now = Date.now();
    for (const p of this.players.values()) {
      if (!p.posePending) continue;
      p.posePending = false;
      try {
        p.ws.serializeAttachment(this.attachment(p));
        p.savedAt = now;
        if (this.placeNotes) this.background(this.placeNotes.give(p));
      } catch (error) {
        // A deferred save has the same socket-local failure policy as an immediate message save.
        // Keep flushing the other players, even if this socket's attachment can no longer be written.
        this.messageFailed(p.ws, null, error, "pose");
      }
    }
  }

  // The prototype's note stands: on this compatibility date close handlers must not call ws.close().
  // A clean close is a leave; one without a close frame, or the page's own CLOSE_RECONNECT, is held for its page (`hold`).
  webSocketClose(ws, code, reason, wasClean) {
    if (this.retiredChat) return;
    if (this.homeLinks) return;
    if (commonsRoom.closed(this, ws)) return;
    const p = this.byWs(ws);
    if (!p) return;
    if (code === CLOSE_RECONNECT || wasClean === false) this.hold(p, { code, said: reason, clean: wasClean });
    else this.drop(p, "closed", { code, said: reason, clean: wasClean });
  }

  webSocketError(ws, error) {
    if (this.retiredChat) return;
    if (commonsRoom.closed(this, ws)) return;
    const p = this.byWs(ws);
    const detail = { error: String((error && error.message) || error || "") };
    if (p) this.hold(p, detail);
  }

  sendCabinets(ws = null) {
    const seats = [];
    for (const p of this.players.values()) if (p.cabinet) seats.push({ id: p.cabinet.id, player: p.id, name: p.display || p.login });
    if (this.farSeats) for (const { id, player, name } of this.farSeats.values()) if (!seats.some(s => s.id === id)) seats.push({ id, player, name });
    const message = { t: "cabinets", seats };
    if (ws) { this.send(ws, message); return; }
    this.broadcast(message);
    if (this.shared?.owner) this.shared.seatsSent();
  }

  releaseCabinet(p) {
    p.cabinetAsk = null;
    if (!p.cabinet) return;
    const outdoor = CABINETS.get(p.cabinet.id)?.outdoor;
    p.cabinet = null;
    p.ws.serializeAttachment(this.attachment(p));
    this.sendCabinets();
    if (outdoor && this.shared?.whole) this.shared.pushSeats();
  }

  cabinetMessage(p, msg) {
    if (msg.op === "leave") {
      if (p.cabinetAsk?.id === msg.id && p.cabinetAsk.q === msg.q) p.cabinetAsk = null;
      if (p.cabinet?.id === msg.id && p.cabinet.q === msg.q) this.releaseCabinet(p);
      return;
    }
    const reply = reason => this.send(p.ws, { t: "cabinet", id: msg.id, q: msg.q, slot: msg.slot, ok: !reason, reason });
    p.cabinetBucket ||= { tokens: 3, at: Date.now() };
    if (!takeToken(p.cabinetBucket, 2, Date.now(), 3)) { reply("Please wait before trying again"); return; }
    const seat = CABINETS.get(msg.id);
    const away = () => !p.body || p.zone !== (seat.outdoor ? OUTSIDE : "arcade.hall") || p.ko;
    if (away()) { reply("Stand in the arcade with your Ooga first"); return; }
    if (p.cabinet) { reply(p.cabinet.id === msg.id && p.cabinet.q === msg.q ? null : "You already have a cabinet open"); return; }
    for (const other of this.players.values()) if (other.cabinet?.id === msg.id) { reply("This cabinet is occupied"); return; }
    if (seat.outdoor && this.shared?.whole) {
      if (p.cabinetAsk) { reply("Please wait before trying again"); return; }
      const ask = p.cabinetAsk = { id: msg.id, q: msg.q };
      this.shared.seat(p, msg.id, ok => {
        // Left the seat, the island or this connection while `island` was asked.
        if (this.players.get(p.id) !== p || p.held || p.cabinetAsk !== ask) return false;
        p.cabinetAsk = null;
        const why = ok === null ? "The arcade did not answer. Please try again" : !ok ? "This cabinet is occupied"
          : away() ? "Stand in the arcade with your Ooga first" : null;
        if (why) reply(why); else this.seatAt(p, msg, seat, reply);
        return !why;
      });
      return;
    }
    if (seat.outdoor && this.farSeats?.has(msg.id)) { reply("This cabinet is occupied"); return; }
    this.seatAt(p, msg, seat, reply);
  }

  seatAt(p, msg, seat, reply) {
    // No await between checking and assigning: concurrent requests have exactly one winner.
    const at = seat.outdoor ? CABINETS.slot(msg.slot) : seat;
    p.cabinet = { id: msg.id, q: msg.q };
    p.x = at.x; p.y = at.y; p.z = at.z; p.yaw = at.yaw; p.g = p.gx = null; p.j = p.w = p.sg = 0; p.pet = p.f = undefined; p.v = null; p.va = 0; p.r = undefined; p.d = undefined;
    p.blendTo = null; p.blendK = 0;
    audienceRoom.check(this, p);
    // A seat drops the player's duel frames and poses (above), so a duel or challenge under way ends here.
    duel.leave(this, p);
    p.ws.serializeAttachment(this.attachment(p));
    this.dirty = true;
    this.scheduleFlush();
    this.sendCabinets();
    reply(null);
  }

  // `detail`: what the close said, for the inspector's line (a close code, its reason, whether it was clean).
  // Each step runs alone (`step`): one that throws is counted and logged and the rest still run, so the record always goes
  // and the others always hear the leave, a new NPC host and their voice lists. A message whose handler failed ends here,
  // often in the same helper that failed it, and so do a close and a socket error.
  drop(p, reason, detail = null) {
    if (this.players.get(p.id) !== p) return;
    if (!this.voiceTransfers?.has(p.id)) this.voiceBridge?.forgetMove(p.id);
    interiors.leave(this, p);
    this.laptop?.leave(p);
    outlook.leave(this, p, true);
    p.seen = null;
    this.venueMotion?.drop(p);
    if (!(this.capacity > MAX_PLAYERS)) for (const r of this.players.values()) r.seen?.delete(p.id);
    this.finishExhibit(p);
    this.releaseSuite(p,"disconnect");this.exitRollers(p,true);
    if (p.held) { clearTimeout(p.held.timer); p.held = null; }
    const step = (t, fn) => { try { fn(); } catch (error) { this.failed("drop", p, error, { t }); } };
    if (this.inspect.on) step("inspect", () => this.inspect.event("leave", p, { reason, ...detail, zone: p.zone, on: Date.now() - p.joinedAt, heard: Date.now() - this.heardAt(p), voice: inVoice(p) }));
    step("cabinet", () => this.releaseCabinet(p));
    step("hockey", () => hockey.leave(this, p.id));
    step("block", () => block.leave(this, p.id));
    if (p.huntSeat) step("hunt", () => hunts.leave(this, p, true));
    step("duel", () => duel.leave(this, p));
    step("door", () => this.cancelDoor(p));
    step("passes", () => this.clearPasses(p));
    step("studio", () => this.leaveStudio(p));
    step("chalk", () => this.chalkLetGo(p));
    step("voice", () => this.background(this.clearVoice(p)));
    step("pm", () => this.privateLeave(p));
    if (this.pendingSeats && this.arrivals.has(p.id)) this.pendingSeats.add(p.id);
    this.players.delete(p.id);
    if (this.streamMasks?.has(p.id)) chatMembersRoom.syncLinks(this);
    this.motion?.changed(p);
    this.sockets.delete(p.ws);
    step("bedroom", () => this.bedrooms?.leave(p, false));
    if (!this.bedrooms && p.linksPaused) step("link-pause", () => this.tellPausePartners(p));
    step("roster", () => this.roster?.depart(p, reason === "replaced" || reason === "closed" && detail?.said === "travel"));
    if (this.env?.EQUIPMENT_ENABLED === "1") step("equipment", () => equipmentRoom.left(this, p));
    step("world", () => this.world.changed());
    step("audience", () => audienceRoom.leave(this, p));
    step("tess", () => tessQueue.presence(this, p, true, reason === "revoked"));
    // A dropped socket can come straight back in; the last one out frees the room.
    step("lock", () => {
      const lockedIn = this.roomOf(p.zone), held = this.roomLocks.get(lockedIn);
      if (held) held.passes.set(p.id, Date.now() + PIN_PASS_MS);
      this.freeEmptyRoom(lockedIn);
    });
    step("leave", () => {
      if (this.venueRoster) this.venueRoster.leave(p);
      else this.broadcast({ t: "leave", id: p.id, reason });
      chatMembersRoom.players(this);
      if (this.shared?.home && !this.players.size) this.shared.emptied();
    });
    step("host", () => this.electHost());
    step("voices", () => this.updateVoice());
    if (!this.players.size && this.flushTimer) {
      this.pressure?.cancel();
      this.inspect.meter?.cancel();
      clearTimeout(this.flushTimer);
      this.flushTimer = 0;
    }
    if (!this.players.size && this.poseTimer) {
      clearTimeout(this.poseTimer);
      this.poseTimer = 0;
    }
  }

  release(p, reason) {
    interiors.leave(this, p);
    outlook.leave(this, p);
    this.releaseCabinet(p);
    hockey.leave(this, p.id);
    block.leave(this, p.id);
    duel.leave(this, p);
    this.cancelDoor(p);
    this.clearPasses(p);
    this.send(p.ws, { t: "release", name: p.body, reason });
    p.body = null;
    this.motion?.changed(p);
    this.bedrooms?.leave(p, false);
    p.camera = null;
    p.g = p.gx = null;
    p.j = p.w = p.sg = 0; p.pet = p.f = undefined; p.v = null; p.va = 0; p.r = undefined; p.d = undefined;
    this.leaveStudio(p);
    this.chalkLetGo(p);
    audienceRoom.check(this, p);
    p.ws.serializeAttachment(this.attachment(p));
    if (this.venueRoster) this.venueRoster.body(p);
    else this.broadcast({ t: "body", id: p.id, name: null });
    if (this.env?.EQUIPMENT_ENABLED === "1") equipmentRoom.changed(this, p);
    this.updateVoice();
  }

  // An explicit kick before the close: a server-initiated close alone can leave the client in CLOSING.
  evict(p, reason) {
    this.drop(p, reason, { code: CLOSE_KICK });
    this.send(p.ws, { t: "kick", reason });
    try {
      p.ws.serializeAttachment(null);
      p.ws.close(CLOSE_KICK, reason);
    } catch {
      // Already closed.
    }
  }

  // One snapshot at most every 1/TICK_HZ while poses arrive, and nothing pending once they stop, so the
  // room can hibernate between bursts (a running interval would keep it awake, and billed, for good).
  scheduleFlush() {
    if (this.flushTimer) return;
    this.flushDue = Date.now() + 1000 / TICK_HZ;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = 0;
      // How late the timer fired: the room's one sign of being too busy to keep its own pace.
      const at = Date.now();
      this.inspect.peak("late", at - this.flushDue);
      this.pressure?.tick(at, this.flushDue);
      this.inspect.meter?.tick(at, this.flushDue);
      this.snapshot();
      this.inspect.tick();
      this.world.tick();
    }, 1000 / TICK_HZ);
  }

  snapshot() {
    if (!this.dirty) return;
    this.dirty = false;
    this.inspect.count("snapshots");
    this.motion?.tick();
    const all = [...this.players.values()];
    if (this.authority) {
      const now = Date.now();
      for (const p of all) if (p.outsideAnchor?.turnTarget != null) this.authority.finishTurn(p, now);
    }
    if (this.capacity > MAX_PLAYERS) {
      (this.venueMotion ??= venueMotion(this)).deliver(all);
      return;
    }
    if(this.aquarium && all.some(p=>p.suite)){
      // One encoding per occupied table (plus the public gallery). Never
      // send a pose, jetpack, pet or animation across these boundaries.
      const groups=new Map();
      for(const p of all){
        const key=p.suite?p.suite.index+"/"+p.suite.generation:"gallery";
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(p);
      }
      for(const group of groups.values()){
        const data=JSON.stringify(this.stateOf(group));
        for(const p of group)this.send(p.ws,data,true);
      }
      return;
    }
    let tiered = false;
    for (const r of all) if (TIERED_GROUPS.has(BLEND.group(r.zone))) { tiered = true; break; }
    // Ordinary poses keep their existing audience. A camera belongs only to
    // its public scene, independently of joining or watching the chat.
    const scoped = all.some(p => p.camera);
    if (tiered) this.tieredSnapshot(all, scoped);
    else if (!scoped) {
      if (!this.motion?.deliver(all)) this.broadcast(this.stateOf(all));
    }
    else {
      const frames = new Map();
      for (const r of all) this.send(r.ws, this.sceneFrame(all, frames, broadcastWire.scope(r.zone)), true);
    }
  }

  sceneFrame(players, frames, scope) {
    if (!frames.has(scope)) frames.set(scope, JSON.stringify(this.stateOf(players,scope)));
    return frames.get(scope);
  }

  // With anyone in a tiered group (`poseTier`, #1025), a snapshot of its own for each of them: everyone near, the ones
  // further off every POSE_EVERY-th snapshot and the ones seated at other tables only when their chair changes. Each
  // listener's `seen` keeps what it last got of each player, so a far walker's last step is still sent (`owed` keeps
  // the snapshots coming until it is) and nothing is sent again once everyone stands still. An entry carries the key of
  // the record it was for (`snapKey`, one a record, never the record itself), so a player's new record is never mistaken
  // for its old one; a player's leaving clears its own map and its entry in everyone else's.
  tieredSnapshot(all, scoped) {
    const tick = this.snapTick = (this.snapTick || 0) + 1, pick = [];
    const full = new Map();
    let owed = false;
    for (const r of all) {
      if (!TIERED_GROUPS.has(BLEND.group(r.zone))) {
        this.send(r.ws, this.sceneFrame(all,full,scoped ? broadcastWire.scope(r.zone) : null), true);
        continue;
      }
      const seen = r.seen ??= new Map();
      if (seen.size > all.length * 2) for (const id of seen.keys()) if (!this.players.has(id)) seen.delete(id);
      pick.length = 0;
      for (const p of all) {
        // What this listener last got of this record: a player's new record (a reconnect, a replacing tab) starts fresh,
        // so its first pose is always sent, even to the same chair.
        const key = p.snapKey ??= this.snapKeys = (this.snapKeys || 0) + 1;
        const tier = poseTier(r, p), was = seen.get(p.id), s = was && was.key === key ? was : null, seq = p.poseSeq || 0;
        let take = tier === POSE_FULL || !s;
        if (!take && tier === POSE_REDUCED && s.seq !== seq) {
          if (tick % POSE_EVERY === 0) take = true;
          else owed = true;
        }
        if (!take && tier === POSE_HELD) take = s.x !== p.x || s.y !== p.y || s.z !== p.z;
        if (!take) continue;
        pick.push(p);
        if (s) { s.seq = seq; s.x = p.x; s.y = p.y; s.z = p.z; } else seen.set(p.id, { key, seq, x: p.x, y: p.y, z: p.z });
      }
      if (pick.length) this.send(r.ws, JSON.stringify(this.stateOf(pick,broadcastWire.scope(r.zone))), true);
    }
    this.inspect.count("tieredSnapshots");
    if (owed) { this.dirty = true; this.scheduleFlush(); }
  }

  // The `state` frame for these players: each one's pose and what it carries (see the wire format in protocol.js).
  stateOf(players, scope = null) {
    let cameras;
    const ps = [], gs = [], gxs = [], js = [], fuel = [], pets = [], weapons = [], signatures = [], visuals = [], rests = [], dances = [];
    for (const p of players) {
      ps.push(p.id, p.x, p.y, p.z, p.yaw);
      if (p.g) gs.push(p.id, ...p.g);
      if (p.g && p.gx) gxs.push(p.id, ...p.gx);
      if (p.j) js.push(p.id, p.j);
      if (p.j && p.f !== undefined) fuel.push(p.id, p.f);
      if (p.pet) pets.push(p.id, ...p.pet);
      if (p.w) weapons.push(p.id, p.w);
      if (p.sg) signatures.push(p.id, p.sg);
      if (p.camera && this.cameraVisible(p,scope)) {
        (cameras ||= []).push([p.id,p.cameraAt,p.camera]);
      }
      if (p.v) visuals.push([p.id, p.va, ...p.v]);
      if (p.r !== undefined) rests.push(p.r === 0 ? [p.id, 0] : [p.id, ...p.r]);
      if (p.d !== undefined) dances.push(p.id, p.d);
    }
    const state = { t: "state", now: Date.now(), ps };
    if (gs.length) state.gs = gs;
    if (gxs.length) state.gxs = gxs;
    if (js.length) state.js = js;
    if (fuel.length) state.fuel = fuel;
    if (pets.length) state.pets = pets;
    if (weapons.length) state.ws = weapons;
    if (cameras) state.cameras = cameras;
    if (signatures.length) state.sgs = signatures;
    if (visuals.length) state.vs = visuals;
    if (rests.length) state.rs = rests;
    if (dances.length) state.ds = dances;
    return state;
  }

  // The island owns the public ring, its retry ids and rate buckets. An
  // aquarium wake or new arrival catches up before the ordinary welcome.
  commonsSnapshot() { return { lines: this.chat.list(), links: storedLinks(this.links) }; }
  publicHistory() { return this.publicChat?.central ? this.chat.list() : []; }
  commonsLines(prior, lines) { return this.publicChat?.receive(prior, lines); }

  async refreshCommons() {
    const revision = ++this.linkRead;
    const snapshot = await this.env.ROOM.getByName("island").commonsSnapshot();
    const { lines, links } = snapshot;
    snapshot[Symbol.dispose]?.();
    if (!this.publicChat) {
      this.chat = chatLog();
      for (const line of lines) this.chat.push(line);
    }
    if (revision !== this.linkRead) return;
    this.links = restoreLinks(links, this.linkLimit());
    if (this.streamMasks?.size) chatMembersRoom.syncLinks(this);
    this.enforceStudio();
  }

  // A private table alone does not change chat. When suites provide a
  // conversation boundary, use it for both sides of the Commons relay.
  inCommons(p) {
    return !p.suite || !pokerSuites.together;
  }

  publicLine(message) {
    for (const p of this.players.values()) if (!p.suiteEntry && this.inCommons(p) && !(message.id <= p.chatFrom)) this.send(p.ws, message);
  }

  retryLine(key, fingerprint, clientId) {
    return this.chatAccepted.get(key) === fingerprint
      ? { t: "chat-ack", clientId } : { t: "chat-rejected", clientId, reason: "conflict" };
  }

  newLine(p, text) {
    // Never acknowledge a public line that displaces an unpublished one.
    if (this.publicChat?.backlogged()) return null;
    const now = p.seenAt ?? Date.now();
    if (!p.chatBucket) p.chatBucket = this.chatBucketFor(p.id, now);
    if (!p.chatBucket || !takeToken(p.chatBucket, CHAT_HZ, now, CHAT_BURST)) {
      return null;
    }
    const at = Date.now();
    // Ids follow the clock and only grow, so a restarted room does not reuse one, as voice counts do not.
    // Distinct numeric IDs for messages accepted on different homes in the same millisecond.
    this.chatId = this.islandName ? Math.max(at * 32 + Number(this.islandName.slice(7)) - 1, this.chatId + 32) :
      Math.max(at, this.chatId + 1);
    return { id: this.chatId, at, login: p.login, name: p.display, text };
  }

  rememberLine(key, fingerprint) {
    this.chatAccepted.set(key, fingerprint);
    const accounts = this.publicChat?.central ? 1000 : this.homeSeats || this.capacity || MAX_PLAYERS;
    if (this.chatAccepted.size > CHAT_RETRY_KEEP / MAX_PLAYERS * accounts) this.chatAccepted.delete(this.chatAccepted.keys().next().value);
  }

  // An authenticated public line from downstairs. No private conversation,
  // player record or socket crosses this boundary.
  aquariumLine(author, text, clientId, key, fingerprint) {
    if (key && this.chatAccepted.has(key)) return this.retryLine(key, fingerprint, clientId);
    const line = this.newLine(author, text);
    if (!line) return { t: "chat-rejected", clientId, reason: "rate" };
    if (key) {
      this.rememberLine(key, fingerprint);
    }
    this.chat.push(line);
    this.broadcast({ t: "chat", ...line });
    if (key) return { t: "chat-ack", clientId };
  }

  // A line from a player, named by the session's login and display name; over the rate its sender is told.
  async say(p, text, clientId, suite) {
    // A revocation can reach the room before a line already on the wire.
    if (!pokerSuites.together(p, { suite })) {
      this.send(p.ws, { t: "chat-rejected", clientId, reason: "conflict" });
      return;
    }
    // Scope retry ids to the authenticated account, never to a socket or client-supplied identity.
    const key = clientId === undefined ? null : `${p.id}:${clientId}`;
    // Only the fingerprint outlives the visible ring. After the async hash, the identity check,
    // dedup lookup and acceptance run synchronously, so simultaneous retries cannot both accept.
    const audience=p.suite;
    const fingerprint = key ? await sha256Hex(text) : null;
    // A player, or an Ooga Chat member (room-commons.js), still here after the hash.
    if (this.players.get(p.id) !== p && !commonsRoom.live(this, p)) return;
    // Never deliver a private line to the gallery if its author crossed
    // the threshold while the digest was being computed.
    if(p.suite!==audience){
      this.send(p.ws,{t:"chat-rejected",clientId,reason:"conflict"});
      return;
    }
    if (this.publicChat && !this.publicChat.central && this.inCommons(p)) {
      if (p.suiteEntry || p.held || p.travel || !(p.seat?.until > Date.now()))
        return this.send(p.ws, { t: "chat-rejected", clientId, reason: "conflict" });
      return this.publicChat.say(p, text, clientId, key, fingerprint);
    }
    if (key && this.chatAccepted.has(key)) {
      this.send(p.ws, this.retryLine(key, fingerprint, clientId));
      return;
    }
    if ((this.aquarium || this.casino) && this.inCommons(p) && this.env?.ROOM) {
      const author = { id: p.id, login: p.login, display: p.display };
      const reply = await this.env.ROOM.getByName("island").aquariumLine(author, text, clientId, key, fingerprint);
      if (reply && this.players.get(p.id) === p) this.send(p.ws, reply);
      return;
    }
    const line = this.newLine(p, text);
    if (!line) {
      this.send(p.ws, { t: "chat-rejected", ...(clientId === undefined ? {} : { clientId }), reason: "rate" });
      return;
    }
    if (key) {
      this.rememberLine(key, fingerprint);
    }
    if(!p.suite)this.chat.push(line);
    const message={ t: "chat", ...line };
    if (this.islandName && this.env.INTERACTION_PILOT === "1") shareOutside(this, p, message);
    if(this.aquarium){
      for(const q of this.players.values())if(pokerSuites.together(p,q))this.send(q.ws,message);
    }else this.broadcast(message);
    if (key) this.send(p.ws, { t: "chat-ack", clientId });
  }

  privateBridge() {
    if (!multiplayerRuntime(this.env) || this.env.SITE_PM !== "1" || !this.roster || this.copy) return null;
    return this.privateRelay ||= sitePrivate(this);
  }
  siteMailbox(p) { return this.privateBridge()?.mailbox(p); }
  sitePrivateReceive(q) { return this.privateBridge()?.receive(q) || null; }

  // A private conversation (#188): invites, the conversation itself, and its sealed frames relayed as they come. The
  // room never reads a frame; it checks only that both ends still hold the conversation and the sender's rate.
  privateMessage(p, msg) {
    if (this.privateBridge()) return this.privateRelay.dispatch(p, msg);
    const now = p.seenAt, q = this.players.get(msg.to), to = msg.to;
    const tell = (x, m) => this.send(x.ws, { t: "pm", ...m });
    const account = this.pmAccount(p);
    if (msg.op === "data") {
      if (!q || p.pm.open !== q.id || q.pm.open !== p.id) return tell(p, { op: "refused", to, n: msg.n, reason: "closed" });
      if (!takeToken(account.data, PM_HZ, now, PM_BURST)) return tell(p, { op: "refused", to, n: msg.n, reason: "rate" });
      tell(q, { op: "data", from: p.id, d: msg.d });
      return tell(p, { op: "ok", to, n: msg.n });
    }
    if (msg.op === "invite") {
      if (!q || q === p) return tell(p, { op: "refused", to, reason: "offline" });
      if (q.pm.blocked.includes(p.id) || p.pm.blocked.includes(q.id)) return tell(p, { op: "refused", to, reason: "unavailable" });
      if (p.pm.open || q.pm.open) return tell(p, { op: "refused", to, reason: "busy" });
      if (!takeToken(account.invite, PM_INVITE_HZ, now, PM_INVITE_BURST)) return tell(p, { op: "refused", to, reason: "rate" });
      // Two who invited each other are talking.
      if (q.pm.inv.includes(p.id)) return this.privateOpen(p, q);
      p.pm.inv = [...p.pm.inv.filter((id) => id !== q.id), q.id].slice(-PM_INVITES);
      this.saveAttachment(p);
      tell(q, { op: "invite", from: p.id });
      return tell(p, { op: "inviting", to });
    }
    // The rest are held to their own rate: past it, an accept is refused and the others do nothing.
    if (!takeToken(account.control, PM_CONTROL_HZ, now, PM_CONTROL_BURST)) return msg.op === "accept" ? tell(p, { op: "refused", to, reason: "rate" }) : undefined;
    if (msg.op === "accept") {
      if (!q) return tell(p, { op: "refused", to, reason: "offline" });
      if (!q.pm.inv.includes(p.id)) return tell(p, { op: "refused", to, reason: "withdrawn" });
      if (p.pm.open || q.pm.open) return tell(p, { op: "refused", to, reason: "busy" });
      return this.privateOpen(q, p);
    }
    if (msg.op === "decline" || msg.op === "block") {
      if (q && q.pm.inv.includes(p.id)) {
        q.pm.inv = q.pm.inv.filter((id) => id !== p.id);
        this.saveAttachment(q);
        tell(q, { op: "declined", from: p.id });
      }
      if (msg.op === "block") {
        if (p.pm.open === to) this.privateClose(p, "ended");
        // Someone blocked already, with no invite out to them, changes nothing, and nothing is written.
        if (p.pm.blocked.includes(to) && !p.pm.inv.includes(to)) return;
        p.pm.inv = p.pm.inv.filter((id) => id !== to);
        p.pm.blocked = [...p.pm.blocked.filter((id) => id !== to), to].slice(-PM_BLOCKS);
        account.blocked = p.pm.blocked.slice();
        this.saveAttachment(p);
      }
      return;
    }
    // end: the conversation, or an invite not yet answered.
    if (p.pm.open === to) return this.privateClose(p, "ended");
    if (p.pm.inv.includes(to)) {
      p.pm.inv = p.pm.inv.filter((id) => id !== to);
      this.saveAttachment(p);
      if (q) tell(q, { op: "withdrawn", from: p.id });
    }
  }

  // An account's blocks and rate limits, kept across its reconnects while the room is awake. At twice capacity the
  // oldest account no longer here makes room; a woken room starts afresh, with each socket's blocks in its attachment.
  pmAccount(p) {
    let a = this.pmAccounts.get(p.id);
    if (!a) {
      if (this.pmAccounts.size >= Math.max(PM_ACCOUNT_KEEP, 2 * (this.homeSeats || this.capacity || MAX_PLAYERS))) for (const id of this.pmAccounts.keys()) if (!this.players.has(id)) { this.pmAccounts.delete(id); break; }
      a = { blocked: p.pm.blocked.slice(), data: { tokens: PM_BURST, at: p.seenAt }, invite: { tokens: PM_INVITE_BURST, at: p.seenAt },
        control: { tokens: PM_CONTROL_BURST, at: p.seenAt } };
      this.pmAccounts.set(p.id, a);
    }
    return a;
  }

  privateOpen(a, b) {
    a.pm.inv = a.pm.inv.filter((id) => id !== b.id);
    b.pm.inv = b.pm.inv.filter((id) => id !== a.id);
    a.pm.open = b.id; b.pm.open = a.id;
    this.saveAttachment(a); this.saveAttachment(b);
    this.send(a.ws, { t: "pm", op: "open", with: b.id });
    this.send(b.ws, { t: "pm", op: "open", with: a.id });
  }

  // Ends `p`'s conversation at both ends.
  privateClose(p, reason) {
    const q = this.players.get(p.pm.open);
    if (q && q.pm.open === p.id) {
      q.pm.open = 0;
      this.saveAttachment(q);
      this.send(q.ws, { t: "pm", op: "closed", from: p.id, reason });
    }
    this.send(p.ws, { t: "pm", op: "closed", from: p.pm.open, reason });
    p.pm.open = 0;
    this.saveAttachment(p);
  }

  // A player leaving ends their conversation and every invite to or from them, each told it was a leave, not a no.
  privateLeave(p) {
    this.privateRelay?.leave(p);
    for (const q of this.players.values()) {
      if (q === p) continue;
      let changed = false;
      if (q.pm.open === p.id) { q.pm.open = 0; changed = true; this.send(q.ws, { t: "pm", op: "closed", from: p.id, reason: "left" }); }
      if (q.pm.inv.includes(p.id)) { q.pm.inv = q.pm.inv.filter((id) => id !== p.id); changed = true; this.send(q.ws, { t: "pm", op: "declined", from: p.id, reason: "left" }); }
      if (p.pm.inv.includes(q.id)) this.send(q.ws, { t: "pm", op: "withdrawn", from: p.id, reason: "left" });
      if (changed) this.saveAttachment(q);
    }
  }

  saveAttachment(p) { p.ws.serializeAttachment(this.attachment(p)); }

  // A single player's unanswered invitations. A whole room refresh groups these in one pass below.
  incomingLinks(id) {
    const incoming = [], wants = this.links.get(id);
    for (const [from, asks] of this.links) if (asks.has(id) && !wants?.has(from)) incoming.push(from);
    return incoming;
  }

  // Without a new link view, only publish a change in the distance rule.
  // Older pages only know "linked". Keep the complete mutual list for
  // current pages without changing the stored asks or the Commons view.
  sendGameLinks(p, view, incoming, reply) {
    let paused;
    if (!this.bedrooms && !p.held) {
      paused = [];
      for (const id of this.links.get(p.id) || []) {
        if (!this.links.get(id)?.has(p.id)) continue;
        const local = this.players.get(id);
        if (local ? local.linksPaused : this.roster?.linkPaused?.(id) ?? this.roster?.voices?.().get(id)?.paused) paused.push(id);
      }
      const packet = JSON.stringify({ t: "link-pause", paused, manual: !!p.manualPause,
        auto: !!p.autoPause, quiet: !!p.linksPaused });
      if (packet !== p.pauseSent) {
        if (this.send(p.ws, packet)) p.pauseSent = packet;
      } else if (!view) return;
    }
    view ??= linkView(this.links, p.id);
    const game = { t: "links", ...view, ...(!p.linksPaused && this.liveInvites?.has(p.id) ? { invites: this.liveInvites.get(p.id) } : {}), app: audienceRoom.partners(this, p.id), ...reply };
    if (paused?.length) {
      game.mutual = view.linked;
      game.linked = view.linked.filter(id => !paused.includes(id));
    }
    incoming ??= this.incomingLinks(p.id);
    if (incoming.length) game.incoming = incoming;
    this.send(p.ws, game);
  }

  // The asker's own socket hears why (`refused`, `all`); the account's other sockets, its island player and its Ooga
  // Chat members (room-commons.js), hear the same asks and links without it. An island socket also hears `app`, its
  // linked partners in Ooga Chat, who can hear it wherever it is, so Online Oogas shows each of them with the link.
  sendLinks(p, refused, all, n, incoming) {
    const view = this.linkViewOf(p.id), q = this.players.get(p.id);
    const reply = refused || all ? { ...(refused ? { refused } : {}), ...(all ? { all, n } : {}) } : null;
    if (p.peers) p.reply = { refused, all, n };
    else if (p !== q) this.send(p.ws, { t: "links", ...view, ...reply });
    if (q) this.sendGameLinks(q, view, incoming, q === p ? reply : null);
    commonsRoom.links(this, p.id, { t: "links", ...view }, p);
  }
  // Account `id`'s asks and links, to every socket it has here: on the island, in Ooga Chat, or both.
  tellLinks(id) {
    const q = this.players.get(id);
    if (q) this.sendLinks(q);
    else commonsRoom.links(this, id, { t: "links", ...this.linkViewOf(id) });
  }
  // Controls show the saved relationship. Cross-room audio must also respect temporary pauses.
  linkViewOf(id, audible = false) { return linkView(audible ? this.audibleLinks || this.links : this.links, id); }
  // Private Audience RPC. Null means no socket here or a scene still loading.
  // Only an existing publication can wait through travel or run a background
  // drone. The island page checks the lens and masks each frame before capture.
  broadcastReady(id, live = false) {
    const p = this.players.get(id);
    if (!p) return null;
    if (p.held) return live && p.held.detail?.said === "travel";
    if (!p.visible) {
      const scope = broadcastWire.scope(p.zone);
      return live && !!p.body && (scope === "main" || scope === "dsb");
    }
    if (p.suite) {
      const view = this.suiteViews[p.suite.index];
      return !!p.body && p.zone === "emberden-aquarium" && view?.generation === p.suite.generation && view.members.includes(id);
    }
    if (p.suiteEntry || p.bedroomPending || p.zone === "scene-transition" || p.zone === "dsb-transit" || p.zone === "none")
      return live;
    // A cabinet or a standalone game can run without a walking avatar.
    if (p.body || p.cabinet || p.zone === BLOCK.ZONE || p.zone.startsWith("scene-")) return true;
    // The director announces the destination before its sliced build restores
    // the avatar. Wait within a live lease, without granting new viewers.
    return live && !p.bedroom && !DOOR_ROOM.test(p.zone) && p.zone !== "emberden-aquarium" ? null : false;
  }

  // Private Audience RPC. Only mutual partners are eligible for a host's stream controls.
  async streamPartners(host) {
    // With numbered homes the island owns the links but has no players or route feed.
    // Read the shared pause flags before checking which partners are still mutual.
    const central = this.ctx.id?.name === "island" && !this.players.size;
    const pauses = central && (this.partitionedIsland || this.env.SITE_VOICE === "1") ? await this.roster?.linkPauses() : null;
    const partners = new Map(), routes = this.roster?.voices?.();
    for (const id of linkView(this.links, host).linked) {
      const p = this.players.get(id);
      const quiet = p ? !!p.linksPaused : this.roster?.linkPaused?.(id) ?? routes?.get(id)?.paused ?? pauses?.get(id) ?? null;
      partners.set(id, { id: "gh:" + id, login: p?.login || "", display: p?.display || p?.login || "", quiet });
    }
    for (const m of this.community?.values() || []) {
      const partner = partners.get(m.id);
      if (partner && !partner.login) {
        partner.login = m.login;
        partner.display ||= m.display || m.login;
      }
    }
    return [...partners.values()];
  }

  // One durable set of asks, on the island. Only account ids are needed
  // to check that an aquarium request names someone in the same room.
  async aquariumLink(p, msg) {
    if (!this.linkToken(p)) return;
    const peers = msg.t === "link-all" ? [...this.players.keys()] : this.players.has(msg.to) ? [msg.to] : [];
    const reply = await this.env.ROOM.getByName("island").applyLink(p.id, msg, peers);
    if (!reply) return;
    await this.refreshLinks();
    if (this.players.get(p.id) === p) this.sendLinks(p, reply.refused, reply.all, reply.n);
  }

  applyLink(id, msg, peers) {
    const p = { id, peers };
    if (msg.t === "link") this.linkMessage(p, msg);
    else this.linkAllMessage(p);
    return p.reply;
  }

  linkToken(p) {
    if (p.peers) return true; // Spent by the sending room.
    if (!p.linkBucket) p.linkBucket = { tokens: LINK_BURST, at: p.seenAt };
    return takeToken(p.linkBucket, LINK_HZ, p.seenAt, LINK_BURST);
  }

  linkLimit() {
    return multiplayerRuntime(this.env) && this.env.SITE_VOICE === "1" &&
      ["partitioned", "drain"].includes(this.env.MOVEMENT_HOST) ? 2048 : LINK_ACCOUNTS;
  }

  writeLinks(id) {
    this.linkVersion = null;
    if (this.linkPages || this.linkLimit() > LINK_ACCOUNTS && this.links.size > 64) return writeLinkPages(this, id);
    return this.ctx.storage.put("voiceLinks", storedLinks(this.links));
  }

  linkRevision() { return this.linkVersion ||= crypto.randomUUID(); }
  linkSnapshot() { return storedLinks(this.links); }

  async refreshLinks() {
    if (!this.players.size) return;
    const revision = ++this.linkRead;
    const links = await this.env.ROOM.getByName("island").linkSnapshot();
    links[Symbol.dispose]?.();
    if (revision !== this.linkRead) return;
    this.links = restoreLinks(links, this.linkLimit());
    if (this.streamMasks?.size) chatMembersRoom.syncLinks(this);
    this.enforceStudio();
    const incoming = new Map();
    for (const id of this.players.keys()) incoming.set(id, []);
    for (const [from, asks] of this.links) for (const to of asks) {
      if (incoming.has(to) && !this.links.get(to)?.has(from)) incoming.get(to).push(from);
    }
    // Someone still being admitted hears them with their welcome.
    for (const player of this.players.values()) if (!player.awaitingWelcome) this.sendLinks(player, null, null, 0, incoming.get(player.id));
  }

  saveLinks(p) {
    if (this.streamMasks?.size) chatMembersRoom.syncLinks(this);
    this.linkVersion = null;
    if (this.linkPages || this.linkLimit() > LINK_ACCOUNTS) {
      this.background(this.writeLinks(p?.id));
      if (!p?.peers) this.siteBridge()?.invalidate();
      return;
    }
    if (this.ctx && this.ctx.storage) this.background(this.ctx.storage.put("voiceLinks", storedLinks(this.links)));
    if (this.splitCasino) {
      this.background(this.env.ROOM.getByName("emberden-casino").refreshLinks());
      this.background(this.env.ROOM.getByName("emberden-aquarium").refreshLinks());
      return;
    }
    if (!p?.peers && this.env?.ROOM) this.background(this.env.ROOM.getByName("emberden-aquarium").refreshLinks());
  }

  // Notify both ends on an ask or withdrawal. Only a change in mutual consent can change who hears whom.
  linkMessage(p, msg) {
    if (msg.to === p.id) return;
    if (!this.linkToken(p)) return;
    const wants = this.links.get(p.id);
    if (!!wants?.has(msg.to) === msg.on) return;
    if (msg.on && !(p.peers ? p.peers.includes(msg.to) : this.players.has(msg.to))) return;
    if (msg.on && (wants ? wants.size >= LINK_WANTS : this.links.size >= this.linkLimit())) return this.sendLinks(p, "full");
    const was = voiceLinked(this.links, p.id, msg.to);
    if (!msg.on) {
      wants.delete(msg.to);
      if (!wants.size) this.links.delete(p.id);
    } else if (wants) wants.add(msg.to);
    else this.links.set(p.id, new Set([msg.to]));
    this.saveLinks(p);
    this.sendLinks(p);
    this.tellLinks(msg.to);
    if (was === voiceLinked(this.links, p.id, msg.to)) return;
    if (this.bedrooms) this.bedrooms.sync();
    this.enforceStudio();
    audienceRoom.world(this);
  }

  // The L key: link with everyone in the room who has asked this player and has not been asked back, as far as the
  // limits allow, or with nobody waiting take back every ask of this player's. One token, however many it changes.
  linkAllMessage(p) {
    if (!this.linkToken(p)) return;
    let wants = this.links.get(p.id);
    const waiting = [];
    for (const id of p.peers || this.players.keys()) if (id !== p.id && this.links.get(id)?.has(p.id) && !wants?.has(id)) waiting.push(id);
    if (waiting.length) {
      if (!wants && this.links.size >= this.linkLimit()) return this.sendLinks(p, "full");
      if (!wants) this.links.set(p.id, wants = new Set());
      const fits = waiting.slice(0, LINK_WANTS - wants.size);
      for (const id of fits) wants.add(id);
      if (!fits.length) return this.sendLinks(p, "full");
      this.saveLinks(p);
      this.sendLinks(p, fits.length < waiting.length ? "full" : undefined, "linked", fits.length);
      for (const id of fits) this.tellLinks(id);
    } else if (wants) {
      this.links.delete(p.id);
      this.saveLinks(p);
      this.sendLinks(p, undefined, "unlinked", wants.size);
      for (const id of wants) this.tellLinks(id);
    } else return this.sendLinks(p, undefined, "none", 0);
    if (this.bedrooms) this.bedrooms.sync();
    this.enforceStudio();
    audienceRoom.world(this);
  }

  // An account deleted (`DELETE /api/me`, through the Worker's binding alone): its asks, and every ask of it, go.
  async forgetVoiceLinks(id) {
    if (this.voiceTransfers?.has(id)) await transferVoice.cancelTransfer(this, id);
    this.forgetSuites(id);
    const authority = this.ctx?.id?.name === "island";
    // Only the canonical Room controls the service. Also delete accounts with
    // no current island socket, asks or movement assignment.
    const forgetting = authority && this.env?.ENVIRONMENT === "staging" && this.env.VOICE_CONTROL &&
      forgetRoomVoice(this.env.VOICE_CONTROL, id);
    const told = this.links.get(id) || new Set();
    let changed = this.links.delete(id);
    for (const [other, wants] of this.links) {
      if (!wants.delete(id)) continue;
      changed = true;
      told.add(other);
      if (!wants.size) this.links.delete(other);
    }
    if (!changed) return forgetting;
    if (this.streamMasks?.size) chatMembersRoom.syncLinks(this);
    if (!this.aquarium && (!this.siteBridge() || authority)) {
      await this.writeLinks();
      if (this.siteBridge()) this.voiceBridge.invalidate();
      else if (this.env?.ROOM) this.background(this.env.ROOM.getByName("emberden-aquarium").refreshLinks());
    }
    for (const other of told) this.tellLinks(other);
    this.enforceStudio();
    audienceRoom.world(this);
    return forgetting;
  }

  // One bucket a record for reactions and the hand, made full on first use.
  reactToken(p) {
    if (!p.reactBucket) p.reactBucket = { tokens: REACT_BURST, at: p.seenAt };
    return takeToken(p.reactBucket, REACT_HZ, p.seenAt, REACT_BURST);
  }

  // Also after any page's `hub` flag changes: the host sends frames only while someone follows.
  // A player held over a lost socket (`hold`) neither hosts nor follows until its page is back.
  npcEligible(p) {
    return !this.hq && p.inHub && !p.held;
  }

  // HQ has no NPC or prop host. Give one visible page the narrower job
  // of reporting which lower bunks its local sleepers currently occupy.
  electBedReporter() {
    const old = this.bedReporter;
    const id = electHost(this.players.values(), old?.id, p => p.inHub && p.visible && !p.held);
    const next = this.players.get(id);
    if (next === old) return;
    this.bedReporter = next;
    if (old && !old.held && this.players.get(old.id) === old) this.send(old.ws, { t: "bed-reporter", on: false });
    if (next) {
      next.homeBeds = null;
      this.bedRevision = Math.max(Date.now(), (this.bedRevision || 0) + 1);
      this.send(next.ws, { t: "bed-reporter", on: true, beds: this.bedRevision });
    }
  }

  electHost() {
    if (this.hq) return this.electBedReporter();
    if (this.hubRelay) return this.hubRelay.changed();
    const here = [...this.players.values()];
    const eligible = (p) => this.npcEligible(p);
    const id = electHost(here, this.hostId, eligible);
    const followers = npcFollowers(here, id, eligible), crew = npcFollowers(here, id, (p) => eligible(p) && p.crew);
    if (id === this.hostId && followers === this.followers && crew === this.crewFollowers) return;
    if (this.inspect.on && id !== this.hostId) this.inspect.event("host", null, { login: id ? this.players.get(id).login : "", followers });
    if (id !== this.hostId) { this.lastNpc = null; if (id) this.players.get(id).homeBeds = null; }
    this.hostId = id;
    this.followers = followers;
    this.crewFollowers = crew;
    this.broadcast({ t: "host", id, followers, crew });
  }

  actionBatch(open) {
    if (multiplayerRuntime(this.env) && this.env.INTERACTION_PILOT === "1")
      actionBatch(this, open);
  }

  actionMovement(p, assignment) {
    if (multiplayerRuntime(this.env) && this.env.INTERACTION_PILOT === "1")
      recoverInteractions(this, p, p.zone === "outside" ? assignment : null);
  }

  outsideEvents(events) { return receiveOutside(this, events); }
  duelPose(id, actor, generation, exit) { return duelPose(this, id, actor, generation, exit); }
  duelDelivery(target, actor, revision, frames) { duelDelivery(this, target, actor, revision, frames); }

  // The host's frame of the island's loose props that move (src/js/prop-sync.js): taken only from the current host,
  // capped in size and rate, and relayed unchanged to the other pages showing the island that read them. Nothing is
  // kept: the host says where everything is whenever its followers change.
  propFrame(p, data) {
    if (this.serverProps) return;
    if (this.hubRelay && !this.hubRelay.leader(p)) return;
    if (p.id !== this.hostId || !this.npcEligible(p) || data.byteLength > PROP_FRAME_MAX) return;
    const now = Date.now();
    if (!takeToken(p.propBucket || (p.propBucket = { tokens: PROP_HZ, at: now }), PROP_HZ, now)) return;
    p.seenAt = now;
    for (const q of this.players.values()) if (q !== p && this.npcEligible(q) && q.props) this.send(q.ws, data);
    this.hubRelay?.publish(p, "props", data);
  }

  // A binary frame is the NPC host's poses: taken only from the current host, capped in size and rate,
  // and relayed unchanged to the pages that asked for its crew (`hub`'s `crew`): the others follow the server's island
  // world, or their own, so no visitor's page has a say in what they see the Oogas do.
  npcFrame(p, data) {
    if (this.hubRelay && !this.hubRelay.leader(p)) return;
    if (p.id !== this.hostId || !this.crewFollowers || !this.npcEligible(p)) return;
    if (!(data instanceof ArrayBuffer) || data.byteLength > NPC_FRAME_MAX) return;
    if (!takeToken(p.npcBucket, NPC_HZ, Date.now())) return;
    p.seenAt = Date.now();
    this.lastNpc = data;
    this.hubRelay?.publish(p, "crew", data);
    // The largest outbound stream at a full room, so its frames and bytes are also counted on their own.
    this.inspect.count("npc");
    let relayed = 0;
    for (const q of this.players.values()) if (q !== p && q.crew && this.npcEligible(q) && this.send(q.ws, data)) relayed++;
    this.inspect.count("npcOut", relayed);
    this.inspect.count("npcBytes", relayed * data.byteLength);
  }

  siteBridge() {
    if (!multiplayerRuntime(this.env) || this.env.SITE_VOICE !== "1" || !this.roster?.voices || this.copy) return null;
    return this.voiceBridge ||= siteVoice(this);
  }
  siteVoiceSummary(p) { return this.siteBridge()?.summary(p); }
  siteVoiceChanged() {
    // Private pause updates also reach numbered homes with local-only voice.
    if (this.streamMasks?.size) chatMembersRoom.syncLinks(this);
    const bridge = this.siteBridge();
    if (!bridge) return;
    // A private route can change while both outside players stay put.
    for (const p of this.players.values()) if (!p.held && this.links.has(p.id)) {
      if (this.bedrooms) this.bedrooms.publish(p);
      else this.sendGameLinks(p);
    }
    bridge.changed();
  }
  siteLinkRefresh() { return this.siteBridge()?.refresh(); }
  siteVersions(listenerRoom) { return this.siteBridge()?.versions(listenerRoom) || []; }
  sitePublications(id, owner, requests, at) { return this.siteBridge()?.publications(id, owner, requests, at) || []; }

  transferVoiceWelcome(p) {
    if (this.env?.VOICE_TRANSFER !== "1" || !transferVoice.enabled(this)) return;
    const v = p.voice;
    if (!p.voiceTransferred || !v.carry || !v.sub) return { voiceTransfer: true, voiceTransferred: false };
    // Only this listener's own retained tracks. A moving speaker may
    // keep the same publication even when their listener lost its MID.
    return { voiceTransfer: true, voiceTransferred: true, voiceMids: Object.keys(v.mids),
      voicePublishing: !!(v.pub && v.track) };
  }
  reserveVoiceTransfer(p, arrival, destination) {
    this.voiceBridge?.forgetMove(p.id);
    if (this.env?.VOICE_TRANSFER === "1") transferVoice.reserveTransfer(this, p, arrival, destination);
  }
  claimVoiceTransfer(...args) { return transferVoice.claimTransfer(this, ...args); }
  finishVoiceTransfer(...args) { return transferVoice.finishTransfer(this, ...args); }
  acceptVoiceTransfer(p, arrival, source) {
    if (this.env?.VOICE_TRANSFER === "1") return transferVoice.acceptTransfer(this, p, arrival, source);
  }

  voiceMovement(p, assignment) {
    if (this.env?.ENVIRONMENT === "staging" && this.env.VOICE_ROOM_PILOT === "1") roomVoice(this, p, assignment);
  }

  // Tells each player whom to hear, with each one's publication (`gens`: a microphone published again is
  // pulled again), only when that changed since the list the player last got (`sent`, kept through a
  // hibernation; null sends regardless). Called wherever it can change: a join or leave, a body or zone, a
  // voice session opened, announced or left.
  updateVoice(authorized) {
    if (!this.sfu) return;
    if (this.bedrooms || !(this.capacity > 32)) return this.sendVoicePlan(authorized || this.voicePlan());
    // A burst of arrivals can change every listener's list. Only the announcement
    // waits. Pulls, answers and revocation always consult live state synchronously.
    if (!this.players.size) {
      if (this.voiceTimer) clearTimeout(this.voiceTimer);
      this.commonVoices = null;
      this.voiceTimer = null;
    } else if (!this.voiceTimer) {
      this.voiceTimer = setTimeout(() => {
        this.voiceTimer = null;
        if (this.players.size && this.sfu) this.flushVoice();
      }, 100);
    }
  }

  flushVoice() {
    const shared = venueAudience(this);
    if (shared) return sendVenueAudience(this, shared);
    this.commonVoices = null;
    for (const p of this.players.values()) p.commonVoice = null;
    this.sendVoicePlan(this.voicePlan());
  }

  sendVoicePlan(desired) {
    // Who hears a speaker the speaker does not hear (they publish nothing, or sit at a poker table it stands by) is on no
    // list of the speaker's own, so count them for it.
    const quiet = new Map(), audiences = new Map();
    for (const [id, peers] of desired) if (peers.length > 32) audiences.set(id, new Set(peers));
    for (const q of this.players.values()) if (q.voice.sub) for (const id of desired.get(q.id) || []) {
      if (!q.voice.track || !(audiences.get(id)?.has(q.id) ?? desired.get(id)?.includes(q.id)))
        quiet.set(id, (quiet.get(id) || 0) + 1);
    }
    for (const p of this.players.values()) {
      if (this.env?.VOICE_ROOM_PILOT === "1") this.voiceMovement(p, this.motion?.assignment(p));
      this.siteBridge()?.observe(p);
      if (p.awaitingWelcome) continue;
      const peers = desired.get(p.id) || [];
      this.voiceBridge?.keepPlaying(p, peers);
      const reopened = p.voice.reopened || {}, gens = peers.map((id) => { const gen = this.voiceSource(id)?.gen || this.voiceBridge?.movingGen(id) || 0;
        return gen < 0 ? gen - (reopened[id] || 0) : gen + (reopened[id] || 0); });
      // Receiving attendees do not publish tracks. Their receive sessions, rather
      // than the list of speakers this player hears, keep a Studio microphone live.
      // A linked partner's does too, wherever that partner is, since it hears from anywhere.
      let listeners;
      if (p.zone === STUDIO_ZONE) {
        listeners = 0;
        for (const q of this.players.values()) if (q !== p && q.voice && q.voice.sub && (q.zone === STUDIO_ZONE || voiceLinked(this.audibleLinks || this.links, p.id, q.id))) listeners++;
        listeners += audienceRoom.ears(this, p.id) + (this.siteBridge()?.listeners(p) || 0);
      }
      // Someone back from an earlier session with the microphone closed, or a linked partner in a Studio audience.
      // Linked partners hearing it from Ooga Chat count too.
      const ears = p.zone === STUDIO_ZONE ? 0 : (quiet.get(p.id) || 0) + audienceRoom.ears(this, p.id) + (this.siteBridge()?.listeners(p) || 0);
      const rail = peers.filter((id) => { const q = this.players.get(id); return !!q && fromRail(p, q) && !voiceLinked(this.audibleLinks || this.links, p.id, id); });
      // (and from the floor, which of the peers play at the table stood by or watched)
      const table = peers.filter((id) => { const q = this.players.get(id); return !!q && toRail(p, q); });
      // Which table each of those plays at, for the page's fade by distance; only with more than one table in reach.
      const tables = Array.isArray(p.pokerNear) && table.length ? table.map((id) => this.players.get(id).pokerVoice) : [];
      const near = tableListeners(this.players.values(), p);
      const sig = peers.map((id, i) => `${id}:${gens[i]}`).join(",") + (listeners === undefined ? "" : `|${listeners}`) + (ears ? `+${ears}` : "") + (rail.length ? `r${rail.join()}` : "") + (near ? `n${near}` : "") + (table.length ? `t${table.join()}` : "") + (tables.length ? `T${tables.join()}` : "");
      const suppress = multiplayerRuntime(this.env) && this.env.VOICE_SUPPRESS === "1" &&
        !!p.voice.sub && !p.voice.passive && p.zone === "outside" && !p.call && !this.copy && !this.aquarium;
      if (p.sent === sig && !!p.voice.suppress === suppress) continue;
      if (suppress) p.voice.suppress = true;
      else delete p.voice.suppress;
      p.sent = sig;
      p.ws.serializeAttachment(this.attachment(p));
      this.send(p.ws, { t: "voice", peers, gens, ...(suppress ? { suppress: true } : {}), ...(this.aquarium ? { zone: pokerSuites.zoneOf(p) } : {}), ...(listeners === undefined ? {} : { listeners }), ...(ears ? { ears } : {}), ...(rail.length ? { rail } : {}), ...(near ? { near } : {}), ...(table.length ? { table } : {}), ...(tables.length ? { tables } : {}) });
    }
  }

  // Ooga Chat speakers join the plan for island players with an open outdoor grant (room-audience.js).
  voicePlan(listener, candidates) {
    // Pull and answer checks need only this batch's sources. Keep all
    // socket, place and speaker checks even when the shared list is fresh.
    let participants;
    if (candidates && listener) {
      participants = [];
      for (const id of candidates) {
        const source = this.players.get(id);
        if (source) participants.push(source);
      }
    } else participants = [...this.players.values()];
    if (this.socketHome) {
      const now = Date.now(), name = this.ctx.id.name;
      const seated = p => !p.held && !p.travel && p.seat?.until > now && p.seat.source === name;
      if (listener && !seated(listener)) return new Map([[listener.id, []]]);
      participants = participants.filter(seated);
    }
    const audible = this.audibleLinks || this.links;
    const plan = audienceRoom.addSources(this, voicePeers(participants, this.studio, audible, listener), listener);
    const result = this.siteBridge()?.plan(plan, listener, candidates) || plan;
    return this.bedrooms ? this.bedrooms.filter(result, voiceLinked) : result;
  }

  // Presence is not a microphone: an account may stand on the island while speaking from Ooga Chat. Only a live
  // island publication wins. Negative chat generations distinguish handoffs even when both clocks issued the same count.
  voiceSource(id) {
    const v = this.players.get(id)?.voice;
    if (v && v.pub && v.track) return { session: v.pub, track: v.track, gen: v.gen || 0 };
    const s = audienceRoom.sourceOf(this, id);
    if (s) return { session: s.session, track: s.track, gen: -(s.gen || 0) - 1 };
    const route = this.siteBridge() && !this.players.has(id) && this.roster.voices().get(id);
    return route?.gen ? { gen: route.gen, remote: true } : null;
  }

  // Every other page's roster shows who is in voice (a live microphone) and who muted it: sent on a change only.
  voiceState(p) {
    this.siteBridge()?.observe(p);
    this.broadcast({ t: "vstate", id: p.id, voice: inVoice(p), muted: p.muted }, p.ws);
    audienceRoom.world(this);
    // Back in island voice while a chat holds the account's stage (Switch here): the chat gives it up.
    if (inVoice(p) && this.onChatStage(p.id)) this.later(this.takeVoiceBack(p));
  }

  /**
   * Back in island voice while a chat holds the account's stage (Switch here): the chat gives it up, and only once it
   * has is the account's entry dropped, so a call that fails is tried again by the sweep.
   */
  async takeVoiceBack(p) {
    const chat = this.chatVoices.get(p.id);
    if (!chat || !this.env || !this.env.AUDIENCE) return;
    try { await this.env.AUDIENCE.getByName(`chat:${chat}`).yieldVoice(`gh:${p.id}`); } catch { return; }
    if (this.chatVoices.get(p.id) !== chat) return;
    this.chatVoices.delete(p.id);
    this.keepChatVoices();
    if (this.players.get(p.id) !== p) return;
    if (!audienceRoom.elsewhere(this, p.id)) this.send(p.ws, { t: "voice-elsewhere", on: false });
    this.siteBridge()?.observe(p);
    this.broadcast({ t: "call", id: p.id, on: this.inCall(p) });
  }

  /** In a hosted chat: this page said so (`call`), or the account holds a chat's stage from another device. */
  inCall(p) { return !!p.call || !p.stageUnknown && this.onChatStage(p.id); }
  onChatStage(id) {
    const p = this.players.get(id);
    if (p?.stageRead) return p.stageActive || p.stageUnknown;
    return !!this.chatVoices?.has(id);
  }
  refreshVoiceStage(p, seat) {
    if (this.env.SITE_VOICE === "1" && callOn(this.env)) return voiceStage.refreshStage(this, p, seat);
    return true;
  }
  stageFor(...args) { return voiceStage.stageFor(this, ...args); }
  async stageChanged(id) {
    if (!this.socketHome || !voiceStage.splitStage(this)) return false;
    if (this.voiceTransfers?.has(id)) await transferVoice.cancelTransfer(this, id);
    const p = this.players.get(id);
    return !!p && voiceStage.refreshStage(this, p, p.seat, true);
  }
  keepChatVoices() { this.later(this.ctx.storage.put("chatVoices", [...this.chatVoices])); }
  later(task) { if (this.ctx.waitUntil) this.ctx.waitUntil(task); else task.catch(() => {}); }

  /**
   * A hosted chat says GitHub account `id` took (`on`) or left its stage (docs/ooga-chat-hosts.md). One voice an account:
   * its island voice ends as Ooga Chat's took it (`voice-moved`), every page shows its Ooga in a call, and its own page
   * hears that its voice is elsewhere (`voice-elsewhere`), whose Switch here takes it back (`voiceState`).
   */
  async chatVoice(id, chat, on) {
    if (!Number.isSafeInteger(id) || typeof chat !== "string" || !callOn(this.env)) return { ok: false };
    const relay = this.ctx?.id?.name === "island" && this.env.SITE_VOICE === "1" && voiceStage.splitStage(this);
    if (on) this.chatVoices.set(id, chat);
    else if (this.chatVoices.get(id) === chat) this.chatVoices.delete(id);
    else return relay ? voiceStage.relayStage(this, id) : { ok: true };
    this.keepChatVoices();
    if (relay) return voiceStage.relayStage(this, id);
    const p = this.players.get(id);
    if (!p) return { ok: true };
    if (on && inVoice(p)) {
      await this.clearVoice(p);
      p.muted = false;
      this.saveAttachment(p);
      this.send(p.ws, { t: "voice-moved" });
      this.broadcast({ t: "vstate", id: p.id, voice: false, muted: false }, p.ws);
      this.updateVoice();
    }
    // A page that is itself in the chat has paused its own voice already: it needs no Switch here.
    if (!p.call) this.send(p.ws, { t: "voice-elsewhere", on });
    this.siteBridge()?.observe(p);
    this.broadcast({ t: "call", id: p.id, on: this.inCall(p) });
    return { ok: true };
  }


  // A hosted chat's members now (audience.js `reportMembers`), an empty list as it ends: every page's Online Oogas hears.
  chatMembers(chat, title, speakers, listeners, ids, people, publisher, stream) { return chatMembersRoom.update(this, chat, title, speakers, listeners, ids, people, publisher, stream); }

  // Ooga Chat's audience (audience.js) sends each change of a zone a panel here watches, and its speakers' publications.
  audienceDelta(delta) { audienceRoom.delta(this, delta); }
  audienceSources(list) { return audienceRoom.sources(this, list); }
  // Ooga Chat took an account's voice on the visitor's word: the island's page leaves voice first.
  audienceHandoff(id) { return audienceRoom.handoff(this, id); }
  // The outdoor handshake's answers from the Audience (#667): confirmed retirements, and each zone's listeners.
  audienceConfirmed(ids) { audienceRoom.confirmed(this, ids); }
  // Ooga Chat's reactions and clouds (#668).
  audienceReaction(event) { audienceRoom.reaction(this, event); }
  audienceClouds(list) { return audienceRoom.clouds(this, list); }
  // An Ooga Chat account's access ended (#670): its community sockets close.
  communityRevoke(id, reason) { return commonsRoom.revoke(this, id, reason); }
  // An account renamed (renames.js, from the island's account API or Ooga Chat's Commons name field): its records here and
  // its Commons members take the new name, every page and member is told (`renamed`), and Ooga Chat's audience hears the
  // island's speakers again with it. Lines already said keep the name they were said under.
  renamed(id, display) {
    id = Number(id);
    if (!Number.isSafeInteger(id) || id <= 0 || typeof display !== "string" || !display || display.length > 50) return { renamed: 0 };
    let n = 0;
    for (const p of this.players.values()) {
      if (p.id !== id || p.display === display) continue;
      p.display = display;
      try { p.ws.serializeAttachment(this.attachment(p)); } catch { /* held or closing: the next join reads the account */ }
      n++;
    }
    commonsRoom.rename(this, id, display);
    if (n) this.roster?.changed();
    this.broadcast({ t: "renamed", id, display });
    audienceRoom.world(this);
    return { renamed: n };
  }
  audienceListeners(counts) { audienceRoom.listeners(this, counts); }

  // /voice/<op> from the Worker, which checked the session and set x-player-id. Ops: session (a publish
  // or receive session), publish (the mic's offer), live (the publishing connection is up: only now is the
  // mic announced, since pulling a publication before it connects fails), pull (peers the room allows),
  // renegotiate, close (dropped peers' tracks), unpublish (give up the microphone and keep hearing), leave (forget
  // this player's sessions). Each call carries the socket's `x-room-token`, so a replaced connection's calls are
  // refused, and one player's calls run one at a time.
  async voiceRequest(op, request) {
    const p = this.players.get(Number(request.headers.get("x-player-id")));
    if (this.socketHome && !(p?.seat?.until > Date.now())) return new Response("Admission expired", { status: 409 });
    if (!p) return new Response(JSON.stringify({ error: "join the island first" }), { status: 409, headers: { "content-type": "application/json" } });
    if (p.bedroomPending && p.held || !p.connectionToken || request.headers.get("x-room-token") !== p.connectionToken) return new Response(JSON.stringify({ error: "connection replaced" }), { status: 409, headers: { "content-type": "application/json" } });
    if (op === "ice") {
      if (!ownedBody(this.cast, p.login, p.contributor, p.id)) {
        this.evict(p, "revoked");
        return new Response(JSON.stringify({ error: "contributors with an Ooga only" }), { status: 403, headers: { "cache-control": "no-store", "content-type": "application/json" } });
      }
      // Authenticated and rate-limited at the Worker, then bound to the current room connection.
      // Keep minting out of the SFU operation queue so a relay outage cannot hold up voice signalling.
      const data = await turnCredentials(this.env).catch(() => null);
      if (this.players.get(p.id) !== p || p.connectionToken !== request.headers.get("x-room-token"))
        return new Response(null, { status: 409, headers: { "cache-control": "no-store" } });
      if (!ownedBody(this.cast, p.login, p.contributor, p.id))
        return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
      return new Response(JSON.stringify(data || {}), { headers: {
        "cache-control": "no-store", "content-type": "application/json", "x-content-type-options": "nosniff",
      } });
    }
    p.voiceBusy = (p.voiceBusy || 0) + 1;
    const result = (p.voiceQueue || Promise.resolve()).catch(() => {}).then(() => this.voiceOperation(op, request, p))
      .finally(() => { p.voiceBusy--; });
    if (this.inspect.on) result.then((res) => {
      this.inspect.count("voiceOps");
      // A failed SFU call has its own line (`voice-fail`); refusals by the room are counted and logged here.
      if (res.status >= 400 && res.status !== 502) {
        this.inspect.count("voiceRefused");
        if (res.status !== 409) res.clone().json().then((data) => this.inspect.event("voice-refused", p, { op, status: res.status, error: String(data.error || "") })).catch(() => {});
      }
    }, () => {});
    p.voiceQueue = result.then(() => {}, () => {});
    // A browser timeout must not cancel the work that later requests are queued behind.
    this.background(p.voiceQueue);
    return result;
  }

  wideReceiver() { return multiplayerRuntime(this.env) && this.env.VOICE_WIDE === "1"; }
  cleanupCapacity() { return this.homeSeats ? 2 * this.homeSeats : this.capacity > 32 ? 2 * this.capacity : CLEANUP_JOBS_MAX; }

  receiverSignalling() {
    const env = this.env;
    return multiplayerRuntime(env) && (env.VOICE_WIDE === "1" || env.VOICE_VERIFY_ROOM === "1" ||
      env.VOICE_SUPPRESS === "1" || env.SITE_VOICE === "1");
  }

  attachmentReceiver(p, data) {
    // Neither the complete live MID map nor the peer signature fits a busy socket.
    if (this.wideReceiver() || p.voice?.wide) wideAttachment(this, p, data);
  }

  receiverChanged(p) {
    if (p.voice.wide) p.voice.wideRevision = (p.voice.wideRevision || 0) + 1;
  }

  async voiceOperation(op, request, expected) {
    const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    const started = Date.now();
    if (!this.sfu) return json({ error: "voice is not configured" }, 503);
    const p = this.players.get(Number(request.headers.get("x-player-id")));
    if (!p || p !== expected) return json({ error: "connection replaced" }, 409);
    const cleanup = ["leave", "unpublish", "close"].includes(op);
    if (!ownedBody(this.cast, p.login, p.contributor, p.id)) {
      this.evict(p, "revoked");
      return json({ error: "contributors with an Ooga only" }, 403);
    }
    let body = {};
    try {
      body = await request.json();
    } catch {
      // No body.
    }
    if (this.players.get(p.id) !== p || (p.connectionToken && request.headers.get("x-room-token") !== p.connectionToken)) return json({ error: "connection replaced" }, 409);
    if (!cleanup && !(await this.shedCleanup())) return json({ error: "media cleanup backlog; try later" }, 503);
    const was = inVoice(p);
    const voice = p.voice;
    let generation = voice.version || 0;
    const current = () => {
      return this.players.get(p.id) === p && p.voice === voice && (voice.version || 0) === generation
        && (cleanup || !this.socketHome || p.seat?.until > Date.now() && p.seat.source === this.ctx.id.name)
        && (cleanup || !!ownedBody(this.cast, p.login, p.contributor, p.id));
    };
    if (this.studio && this.studio.hostId && !studioHostAllowed(this.env, this.studio.hostId)) this.suspendStudio();
    const mayPublish = () => p.zone !== STUDIO_ZONE || studioCanSpeak(this.studio, p);
    try {
      if (op === "session") {
        const kind = body.kind === "pub" ? "pub" : "sub";
        if (kind === "pub" && !mayPublish()) return json({ error: "Studio speaking is not permitted" }, 403);
        if (this.socketHome && this.env.SITE_VOICE === "1" && callOn(this.env) && (kind === "pub" || body.passive !== true)) {
          const take = body.takeover === true && kind === "pub" && p.stageActive;
          const valid = await voiceStage.refreshStage(this, p, p.seat, take, take);
          if (!valid || !current() || p.stageActive) return json({ error: "voice stage changed" }, 409);
        }
        await this.clearVoiceKind(p, kind);
        generation = voice.version || 0;
        const { sessionId } = await this.sfu.newSession();
        if (!current() || (kind === "pub" && !mayPublish())) {
          // Nobody will hold it: swept, as any session given up, rather than left open at the SFU.
          await this.queueClose(sessionId, [], true, true);
          return json({ error: "connection or permission changed" }, 409);
        }
        p.voice[kind] = sessionId;
        if (kind === "pub") p.voice.track = p.voice.pending = null;
        // A receive session the page opened by itself to overhear the public conversation (voice.js `overhear`), until a
        // session of the visitor's own replaces it or a microphone is published over it.
        p.voice.passive = kind === "sub" ? body.passive === true && !p.voice.pub : false;
        if (kind === "sub") {
          p.voice.delta = body.delta === true;
          p.voice.carry = p.voice.delta && body.carry === true && this.env?.VOICE_TRANSFER === "1";
          p.voiceTransferred = false;
        }
        // A restarted client cleared its local list, even if the room's list
        // and audience count have not changed since its previous receiver.
        if (kind === "sub") p.sent = null;
        p.ws.serializeAttachment(this.attachment(p));
        this.updateVoice();
        if (was !== inVoice(p)) this.voiceState(p);
        return json({ ok: true });
      }
      if (op === "publish") {
        if (!mayPublish()) return json({ error: "Studio speaking is not permitted" }, 403);
        if (!p.voice.pub || typeof body.sdp !== "string" || typeof body.mid !== "string") return json({ error: "bad publish" }, 400);
        const publishingSession = p.voice.pub;
        p.voice.pubMid = body.mid;
        p.ws.serializeAttachment(this.attachment(p));
        let res;
        try { res = await this.sfu.newTracks(publishingSession, {
          sessionDescription: { type: "offer", sdp: body.sdp },
          tracks: [{ location: "local", mid: body.mid, trackName: VOICE_TRACK }],
        }); } catch (err) { if (p.voice.pub === publishingSession) { p.voice.pub = p.voice.pubMid = p.voice.track = p.voice.pending = null; p.ws.serializeAttachment(this.attachment(p)); }
          await this.queueClose(publishingSession, [body.mid], true, true); throw err; }
        const t = res.tracks && res.tracks[0];
        if (!t || t.errorCode) return json({ error: (t && t.errorDescription) || "publish failed" }, 502);
        const mid = t.mid || body.mid;
        if (!current() || !mayPublish()) { await this.queueClose(publishingSession, [mid]); return json({ error: "connection or permission changed" }, 409); }
        p.voice.pubMid = mid;
        p.voice.pending = VOICE_TRACK;
        p.ws.serializeAttachment(this.attachment(p));
        // VOICE_DTX=1 asks the page to send almost nothing while its microphone hears nothing (voice-quiet.js).
        return json({ sessionDescription: res.sessionDescription, ...(this.env.VOICE_DTX === "1" ? { dtx: true } : {}) });
      }
      if (op === "live") {
        if (!mayPublish()) return json({ error: "Studio speaking is not permitted" }, 403);
        if (!p.voice.pub || !p.voice.pending) return json({ error: "nothing published" }, 400);
        p.voice.track = p.voice.pending;
        p.voice.pending = null;
        // A new count for every microphone that goes live, never reused: whoever heard an older one pulls this one.
        p.voice.gen = Math.max(Date.now(), (p.voice.gen || 0) + 1);
        p.ws.serializeAttachment(this.attachment(p));
        this.updateVoice();
        if (was !== inVoice(p)) this.voiceState(p);
        return json({ ok: true });
      }
      if (op === "pull") {
        if (!p.voice.sub || !Array.isArray(body.ids)) return json({ error: "bad pull" }, 400);
        if (p.receiverOffer) return json({ error: "answer pending" }, 409);
        const verify = this.env?.ENVIRONMENT === "staging" && this.env.VOICE_VERIFY_ROOM === "1";
        const capacity = this.wideReceiver() ? 1200 : 64;
        if ((verify || capacity > 64) && body.ids.length > 64) return json({ error: "too many subscriptions" }, 409);
        const batch = new Set(body.ids.slice(0, 64));
        const allowed = new Set(this.voicePlan(p, batch).get(p.id) || []);
        if (Object.keys(p.voice.mids || {}).length >= capacity) return json({ error: "close old subscriptions first" }, 409);
        const tracks = [], requested = new Map();
        const ids = new Set(body.ids.slice(0, 64));
        const bridge = this.siteBridge();
        const pending = bridge && new Set([...ids].filter(id => allowed.has(id) && this.voiceSource(id)?.remote));
        const remote = pending?.size ? await bridge.resolve(p, pending) : null;
        if (remote && (!current() || !p.voice.sub)) return json({ error: "voice membership changed" }, 409);
        const audible = remote ? new Set(this.voicePlan(p, ids).get(p.id) || []) : allowed;
        for (const id of ids) {
          const src = remote?.get(id) || this.voiceSource(id);
          // An Ooga Chat speaker the plan allows is pulled by the Audience's reference, never by anything the page sent.
          const pub = src && src.session, track = src && src.track;
          if (!allowed.has(id) || !audible.has(id) || !pub || !track) continue;
          tracks.push({ location: "remote", sessionId: pub, trackName: track });
          requested.set(pub, { id, track, gen: src.gen, remote: remote?.has(id), proof: src.proof });
        }
        // Named, so the page does not take a refused voice for a failure of the whole receiver.
        // Noted as they happen, since the provider's answer can outlast the short hold on them.
        const gone = new Set();
        const note = () => { if (bridge) for (const id of ids) if (bridge.turnedAway(p, id)) gone.add(id); };
        const refused = () => { note(); return gone.size ? { refused: [...gone] } : {}; };
        note();
        if (!tracks.length) return json({ tracks: [], requiresImmediateRenegotiation: false, ...refused() });
        if (Object.keys(p.voice.mids || {}).length + tracks.length > capacity) return json({ error: "close old subscriptions first" }, 409);
        const receivingSession = p.voice.sub;
        const check = verify && roomVoiceReceiver(this, p, requested);
        if (check && (!await check() || !current() || p.voice.sub !== receivingSession))
          return json({ error: "voice membership changed" }, 409);
        let res;
        try { res = await this.sfu.newTracks(receivingSession, { tracks }); } catch (err) {
          // Unknown MIDs after timeout: abandon this receiver and inspect its server allocations.
          if (p.voice.sub === receivingSession) {
            if (p.voice.wide) retireReceiver(this, p.voice);
            p.voice.sub = null; p.voice.mids = {}; delete p.voice.reopened;
            p.voice.answerPending = false; p.sent = null;
            p.ws.serializeAttachment(this.attachment(p));
          }
          await this.queueClose(receivingSession, [], true, true); throw err;
        }
        // The serialized operation ends before the page answers. Keep the offer with its receiver across sleep.
        if (res.requiresImmediateRenegotiation && p.voice === voice && voice.sub === receivingSession) {
          voice.answerPending = true;
          p.ws.serializeAttachment(this.attachment(p));
        }
        const confirmed = remote?.size ? await bridge.resolve(p, new Set(remote.keys())) : null;
        note();
        // A zone, body, socket, permission or publication can change while the SFU request is in flight. Keep
        // only the tracks still eligible (same publisher session and track) and close every other one, through
        // the retried cleanup queue, before its descriptor reaches the page.
        const live = (!check || await check()) && current() && p.voice.sub === receivingSession;
        const allowedNow = live ? new Set(this.voicePlan(p, batch).get(p.id) || []) : new Set();
        const kept = [], close = [];
        for (const t of res.tracks || []) {
          const asked = requested.get(t.sessionId);
          const src = asked && (asked.remote ? confirmed?.get(asked.id) : this.voiceSource(asked.id));
          const still = !!src && src.session === t.sessionId && src.track === asked.track && src.gen === asked.gen;
          if (live && asked && allowedNow.has(asked.id) && still) {
            kept.push({ id: asked.id, mid: t.mid, errorCode: t.errorCode });
          } else if (typeof t.mid === "string" && !t.errorCode) close.push(t.mid);
        }
        if (bridge && live) bridge.allocated(p, kept, confirmed);
        // Kept MIDs take their receiver slots before any await, so a change during cleanup still closes them.
        if (live) {
          p.voice.mids = p.voice.mids || {};
          for (const t of kept) if (!t.errorCode && typeof t.mid === "string") p.voice.mids[t.mid] = t.id;
          this.receiverChanged(p);
          p.ws.serializeAttachment(this.attachment(p));
        }
        if (close.length) await this.queueClose(receivingSession, close);
        if (!live) return json({ error: "voice membership changed" }, 409);
        let offer;
        if (this.receiverSignalling() && res.requiresImmediateRenegotiation) {
          if (!current() || p.voice.sub !== receivingSession) return json({ error: "voice membership changed" }, 409);
          offer = receiverOffer(this, p, requested, kept);
        }
        return json({
          ...(offer ? { offer } : {}),
          tracks: kept,
          ...refused(),
          sessionDescription: res.sessionDescription,
          requiresImmediateRenegotiation: !!res.requiresImmediateRenegotiation,
        });
      }
      if (op === "renegotiate") {
        if (!p.voice.sub || typeof body.sdp !== "string") return json({ error: "bad renegotiate" }, 400);
        const session = voice.sub;
        if (this.receiverSignalling() || p.receiverOffer || body.offer !== undefined) {
          if (!await answerReceiver(this, p, body, current)) return json({ error: "voice offer expired" }, 409);
        } else await this.sfu.renegotiate(session, body.sdp);
        if (p.voice === voice && voice.sub === session && voice.answerPending) {
          voice.answerPending = false;
          p.ws.serializeAttachment(this.attachment(p));
        }
        return json({ ok: true });
      }
      if (op === "close") {
        if (!p.voice.sub || !Array.isArray(body.mids)) return json({ error: "bad close" }, 400);
        const mids = body.mids.filter((m) => typeof m === "string" && Object.hasOwn(p.voice.mids || {}, m)).slice(0, 64);
        if (mids.length) await this.queueClose(p.voice.sub, mids);
        for (const mid of mids) delete p.voice.mids[mid];
        this.receiverChanged(p);
        p.ws.serializeAttachment(this.attachment(p));
        return json({ ok: true });
      }
      if (op === "unpublish") {
        await this.clearVoiceKind(p, "pub");
        p.ws.serializeAttachment(this.attachment(p));
        this.enforceStudio(); this.updateVoice();
        if (was !== inVoice(p)) this.voiceState(p);
        return json({ ok: true });
      }
      if (op === "leave") {
        // A page restarting its voice says why (voice.js), so a dropped connection is told from someone leaving voice.
        if (body.why === "failed" || body.why === "disconnected") this.inspect.event("voice-restart", p, { why: body.why });
        await this.clearVoice(p);
        p.ws.serializeAttachment(this.attachment(p));
        this.updateVoice();
        if (was !== inVoice(p)) this.voiceState(p);
        return json({ ok: true });
      }
      return json({ error: "unknown voice op" }, 404);
    } catch (err) {
      // Return a bounded public error; SDP and upstream session identifiers never enter logs, nor the inspector's line,
      // which keeps the SFU's status and error code alone.
      if (this.inspect.on) this.inspect.event("voice-fail", p, { op, status: Number.isInteger(err && err.status) ? err.status : 0, code: String((err && err.code) || (err && err.name) || ""), ms: Date.now() - started });
      return json({ error: "the voice service did not answer" }, 502);
    }
  }

  returnFromStage(p) {
    if (p.id === STUDIO_OWNER || !studioStage.restricted(p.x, p.y, p.z)) return false;
    Object.assign(p, studioStage.landing(p.id, this.players));
    p.yaw = Math.PI;
    return true;
  }

  clearStudioStage() {
    let moved = false;
    for (const p of this.players.values()) {
      if (p.zone !== STUDIO_ZONE || p.id === STUDIO_OWNER) continue;
      const seated = p.studioSeat >= 36;
      if (!this.returnFromStage(p) && !seated) continue;
      if (Number.isInteger(p.studioSeat)) { delete p.studioSeat; this.removeStudioSpeaker(p.id); }
      p.ws.serializeAttachment(this.attachment(p));
      moved = true;
    }
    if (moved) { this.dirty = true; this.scheduleFlush(); }
  }

  sendStudio(p) {
    if (!this.studio) return;
    const seats = [...this.players.values()].filter(q => q.zone === STUDIO_ZONE && Number.isInteger(q.studioSeat)).map(q => ({ id: q.id, seat: q.studioSeat }));
    this.send(p.ws, { t: "studio-state", state: { ...this.studio, stageOwner: p.id === STUDIO_OWNER, duration: (studioSource(this.studio.source) || {}).duration || 0, cleanupPending: !!(this.cleanupJobs && this.cleanupJobs.length), seats, allowedHost: studioHostAllowed(this.env, p.id), canSpeak: studioCanSpeak(this.studio, p) } });
  }

  // The chalkboard (chalk-board.js, CHALK_HZ in protocol.js): why this player may not write on it now, or null.
  chalkRefusal(p) {
    // A numbered home checked where its own player stands before asking (island-shared.js).
    if (p.guest) return null;
    if (!p.body || p.body.startsWith("gorilla:") || p.zone !== OUTSIDE) return "away";
    return CHALK.near(p.x, p.y, p.z) ? null : "away";
  }

  chalkMessage(p, msg) {
    const C = CHALK, now = p.seenAt, editor = this.chalkEditor, holding = !!editor && editor.id === p.id && editor.guest === p.guest;
    const home = this.shared?.whole;
    if (msg.k === "drop") {
      // A home may not have heard yet that the take it passed on was granted.
      if (holding || home) this.chalkLetGo(p);
      return;
    }
    // Made before the page had the last board it was sent, which does not have it and is what everyone sees.
    if (msg.b !== undefined && p.chalkBoard !== undefined && msg.b !== p.chalkBoard) return;
    if (!p.chalkBucket) p.chalkBucket = { tokens: CHALK_BURST, at: now };
    const paced = takeToken(p.chalkBucket, CHALK_HZ, now, CHALK_BURST), refusal = this.chalkRefusal(p);
    if (home) {
      if (msg.k === "take" ? refusal || !paced : !paced) {
        if (msg.k === "take") this.send(p.ws, { t: "chalk-refused", why: refusal || "wait" });
        else if (holding) p.chalkBehind = true;
        return;
      }
      if (refusal) {
        if (holding) this.chalkLetGo(p);
        else if (this.shared.ready()) this.chalkTell(p, editor ? editor.id : 0, now);
        return;
      }
      // Until `island` says who holds it. A page that is already writing waits for nothing.
      p.chalkAsked = msg.k === "take" || !holding || !!editor.dropped;
      if (holding && msg.k === "take") editor.dropped = false;
      if (!this.shared.chalk(p, msg) && msg.k === "take") {
        p.chalkAsked = false;
        this.send(p.ws, { t: "chalk-refused", why: "wait" });
      }
      return;
    }
    const other = editor && editor.id !== p.id ? editor.guest ? editor : this.players.get(editor.id) : null, taken = !!other && now - editor.at < CHALK_IDLE_MS;
    if (msg.k === "take") {
      if (refusal || taken || !paced) return this.send(p.ws, { t: "chalk-refused", why: refusal || (taken ? "busy" : "wait"), ...(taken && !refusal ? { name: other.display || other.login } : {}) });
      if (holding) {
        editor.at = now;
        // Their home may have missed the grant, and with it others' marks (island-shared.js `ask`).
        if (p.guest) p.holds = true;
        else this.send(p.ws, { t: "chalk-lock", id: p.id });
        return;
      }
      this.chalkGrant(p, now);
      return;
    }
    // An edit over the rate is dropped unanswered, and a holder's page is then behind the room: its next edit gets the
    // board back instead of being applied.
    if (!paced) {
      if (holding) p.chalkBehind = true;
      return;
    }
    // An edit from a page that does not hold the board: the room slept and forgot the holder, or the page lost it and
    // has not heard yet. A free board goes back to an Ooga still standing at it; otherwise the page gets the board
    // as it is and who holds it. So does one on another home: that home hands its writer back itself (island-shared.js
    // `sync`), and otherwise others may have written since, which this page has not seen.
    if (!holding) {
      if (refusal || taken || p.guest) return this.chalkTell(p, editor && other ? editor.id : 0, now);
      this.chalkGrant(p, now);
    } else if (refusal) return this.chalkLetGo(p);
    const held = this.chalkEditor;
    held.at = now;
    if (p.chalkBehind) return this.chalkResync(p, now);
    // Older pages may still send repeated wipes. They need no relay, save or timer.
    if (msg.k === "wipe" && C.preset(this.chalk) === msg.to) return;
    if (C.apply(this.chalk, msg, held.session)) return this.chalkResync(p, now);
    this.broadcast({ ...msg, id: p.id }, p.ws);
    if (this.shared?.owner) this.shared.cast("chalk", { ...msg, id: p.id });
    this.chalkDirty = true;
    if (msg.k === "wipe") this.chalkSave();
    else if (!this.chalkTimer) this.chalkTimer = setTimeout(() => { this.chalkTimer = 0; this.chalkSave(); }, CHALK_SAVE_MS);
  }

  chalkGrant(p, now) {
    if (this.chalkEditor) this.chalkSave();
    this.chalkEditor = { id: p.id, session: CHALK.session(this.chalk), at: now, ...(p.guest ? { guest: p.guest, display: p.display } : {}) };
    this.broadcast({ t: "chalk-lock", id: p.id });
    if (this.shared?.owner) this.shared.cast("chalk", { t: "chalk-lock", id: p.id, home: p.guest });
  }

  // The board as the room has it, to one page, at most once every CHALK_TELL_MS; whether it went.
  chalkTell(p, editor, now) {
    // Their home has the same board, and paces how often it sends it.
    if (p.guest) { p.told = true; this.shared.cast("tell", { home: p.guest, id: p.id }); return true; }
    if (now - (p.chalkToldAt || 0) < CHALK_TELL_MS) return false;
    p.chalkToldAt = now;
    this.chalkShow(p, editor);
    return true;
  }

  // A page whose last edits were dropped, with no edit after them to be answered with the board. As seldom as any other
  // corrective board (`chalkTell`): one that is not due yet goes when it is.
  chalkCatchUp() {
    const now = Date.now();
    for (const p of this.players.values()) if (p.chalkBehind && !p.held) {
      if (now - (p.chalkToldAt || 0) >= CHALK_TELL_MS) { p.chalkToldAt = now; this.chalkShow(p); }
      else if (!this.chalkLate) this.chalkLate = setTimeout(() => { this.chalkLate = 0; this.chalkCatchUp(); }, CHALK_TELL_MS);
    }
  }

  // The whole board to one page, or to all of them, and its number (`chalkMessage`). `open`: someone else is part way
  // through its last line, and the page draws the rest as it comes.
  chalkShow(p = null, editor = this.chalkEditor ? this.chalkEditor.id : 0) {
    const e = this.chalkEditor, open = !!p && !!e && e.id !== p.id && e.session.open >= 0 && e.session.open === this.chalk.marks.length - 1;
    const board = { t: "chalk-board", marks: this.chalk.marks, editor, n: ++this.chalkBoards, from: e?.session.from, ...(open ? { open } : {}) };
    for (const q of p ? [p] : this.players.values()) { q.chalkBoard = board.n; q.chalkBehind = false; }
    if (p) this.send(p.ws, board); else this.broadcast(board);
  }

  // The holder's page and the room disagree: the room's board wins, and the holder starts a fresh line. Until it can
  // be told, the holder stays behind and its edits are not applied.
  chalkResync(p, now) {
    p.chalkBehind = !this.chalkTell(p, p.id, now);
    if (!p.chalkBehind) this.chalkEditor.session.open = -1;
  }

  chalkLetGo(p) {
    if (!this.chalkEditor || this.chalkEditor.id !== p.id || this.chalkEditor.guest !== p.guest) {
      // Gone or walked off before `island` answered: whatever it grants is handed back.
      if (this.shared?.whole && p.chalkAsked) { p.chalkAsked = false; this.shared.chalk(p, { t: "chalk", k: "drop" }); }
      return;
    }
    if (this.shared?.whole) {
      if (!this.chalkEditor.dropped) this.chalkEditor.dropped = this.shared.chalk(p, { t: "chalk", k: "drop" });
      return;
    }
    this.chalkEditor = null;
    this.chalkSave();
    this.broadcast({ t: "chalk-lock", id: 0 });
    this.chalkCatchUp();
    if (this.shared?.owner) this.shared.cast("chalk", { t: "chalk-lock", id: 0 });
  }

  // At most one write every CHALK_SAVE_MS while someone writes (a short timer after an edit, which also keeps the
  // room awake until its last edit is stored), and one at once on a wipe or when the holder lets go.
  chalkSave() {
    if (this.chalkTimer) { clearTimeout(this.chalkTimer); this.chalkTimer = 0; }
    if (!this.chalkDirty) return;
    this.chalkDirty = false;
    if (!this.ctx || !this.ctx.storage) return;
    if (CHALK.preset(this.chalk) === "original") {
      if (this.chalkStored) this.background(this.ctx.storage.delete("chalk"));
      this.chalkStored = false;
    } else {
      // An empty marks array is the blank marker; absence means the original board.
      this.background(this.ctx.storage.put("chalk", { marks: this.chalk.marks, v: CHALK.VERSION }));
      this.chalkStored = true;
    }
  }

  // DSB Land's free hardware wallets (WALLET_CAP in protocol.js). A player's live ones, a little past their end so a
  // late blast still finds them; where one is (its carrier's zone while carried); and the state other pages draw.
  liveWallets(p, now) { return (p.wallets || []).filter(w => w.end > now - 5000); }
  walletZone(p, w) { return w.s === "c" ? p.zone : w.zone; }
  walletView(p, w) { return [p.id, w.u, w.l, w.s, w.x, w.y, w.z, w.vx, w.vy, w.vz, w.at, w.end]; }
  // To the other homes' players in that zone too, with this player's live wallets for whoever walks in there later.
  walletShare(p, zone = null, msg = null) {
    if (!this.shared?.whole && !this.shared?.owner) return;
    this.shared.wallet(p, zone, msg, this.liveWallets(p, Date.now()).map(w => ({ end: w.end, zone: this.walletZone(p, w), view: this.walletView(p, w) })));
  }
  walletSend(zone, msg, except) {
    const text = JSON.stringify(msg);
    for (const o of this.players.values()) if (o !== except && o.zone === zone) this.send(o.ws, text);
  }

  walletMessage(p, msg) {
    if (!p.body || p.body.startsWith("gorilla:") || !p.zone.startsWith("dsb-")) return;
    if (!p.walletBucket) p.walletBucket = { tokens: WALLET_BURST, at: p.seenAt };
    if (!takeToken(p.walletBucket, WALLET_HZ, p.seenAt, WALLET_BURST)) return;
    const now = p.seenAt, list = this.liveWallets(p, now);
    p.wallets = list;
    if (msg.k === "blast") {
      const gone = list.filter(w => msg.u.includes(w.u));
      if (!gone.length) return;
      p.wallets = list.filter(w => !msg.u.includes(w.u));
      const zone = this.walletZone(p, gone[0]), blast = { t: "wallet", k: "blast", id: p.id, u: gone.map(w => w.u) };
      this.walletShare(p, zone, blast);
      return this.walletSend(zone, blast, p);
    }
    let w = list.find(v => v.u === msg.u);
    const carrying = list.some(v => v.s === "c" && v !== w);
    if (msg.k === "take") {
      if (w || carrying || list.length >= WALLET_CAP) return;
      w = { u: msg.u, l: msg.l, s: "c", x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, at: now, end: 0, zone: null };
      list.push(w);
    } else if (!w || msg.k === "up" && carrying) return;
    w.at = now;
    w.end = now + msg.f * 1000;
    if (msg.k === "up" || msg.k === "take") { w.s = "c"; w.zone = null; }
    else {
      w.s = msg.k === "down" ? "d" : "f"; w.zone = p.zone;
      w.x = msg.x; w.y = msg.y; w.z = msg.z; w.vx = msg.vx || 0; w.vy = msg.vy || 0; w.vz = msg.vz || 0;
    }
    const zone = this.walletZone(p, w), told = { t: "wallet", k: msg.k, w: this.walletView(p, w) };
    this.walletShare(p, zone, told);
    this.walletSend(zone, told, p);
  }

  // A page arriving in a DSB zone gets the live wallets there, and the one it carries in reaches the pages there.
  walletsArrive(p) {
    if (!p.zone.startsWith("dsb-")) {
      // One carried out of DSB Land is in no zone there any more.
      if (p.wallets?.length) this.walletShare(p);
      return;
    }
    const now = Date.now(), list = [];
    for (const o of this.players.values()) if (o !== p) for (const w of this.liveWallets(o, now)) if (w.end > now && this.walletZone(o, w) === p.zone) list.push(this.walletView(o, w));
    if (this.farWallets) for (const [id, far] of this.farWallets) if (!this.players.has(id)) for (const w of far.list) if (w.end > now && w.zone === p.zone) list.push(w.view);
    if (list.length) this.send(p.ws, { t: "wallets", list });
    const carried = this.liveWallets(p, now).find(w => w.s === "c" && w.end > now);
    if (!carried) return;
    const told = { t: "wallet", k: "take", w: this.walletView(p, carried) };
    this.walletShare(p, p.zone, told);
    this.walletSend(p.zone, told, p);
  }

  persistStudio() {
    if (this.ctx && this.ctx.storage) this.ctx.waitUntil(this.ctx.storage.put("studio", this.studio));
    // Only the Studio needs it; entering the zone sends the current state.
    for (const p of this.players.values()) if (p.zone === STUDIO_ZONE) this.sendStudio(p);
  }

  suspendStudio() {
    this.studio.position = studioPosition(this.studio, Date.now());
    this.studio.at = Date.now(); this.studio.playing = false; this.studio.playbackRevision = (this.studio.playbackRevision || 0) + 1;
    this.studio.hostId = 0; this.studio.mode = "suspended";
    this.studio.hands = []; this.studio.invited = [];
    this.studio.epoch++; this.studio.revision++;
    this.persistStudio();
    this.enforceStudio();
  }

  leaveStudio(p) {
    const ending = this.studio?.onAir && p.id === STUDIO_OWNER;
    if (ending) this.studio.onAir = false;
    if (!this.studio || (!ending && !Number.isInteger(p.studioSeat) && !p.studioRevoked && this.studio.hostId !== p.id && !(this.studio.hands || []).includes(p.id) && !(this.studio.invited || []).includes(p.id))) return;
    delete p.studioSeat; p.studioRevoked = false; this.removeStudioSpeaker(p.id);
    if (this.studio.hostId === p.id) this.suspendStudio();
    else { this.studio.revision++; this.persistStudio(); this.enforceStudio(); }
  }

  removeStudioSpeaker(id) {
    this.studio.hands = (this.studio.hands || []).filter(value => value !== id);
    this.studio.invited = (this.studio.invited || []).filter(value => value !== id);
  }

  // The command's token is taken before its account read, so commands past the limit cost no D1 read.
  studioMessage(p, msg) {
    if (!p.studioBucket) p.studioBucket = { tokens: 8, at: Date.now() };
    if (!takeToken(p.studioBucket, 8, Date.now())) return this.studioCommand(p, msg, "Please wait before another Studio command");
    this.background(this.checkAccount(p).then(active => { if (active && this.players.get(p.id) === p) this.studioCommand(p, msg); }));
  }

  studioCommand(p, msg, refused = "") {
    if (!this.studio) this.studio = studioState();
    const s = this.studio;
    const reply = error => {
      // The id only names the command in its result: nothing resends a command, so none is replayed.
      this.send(p.ws, { t: "studio-result", action: msg.action, commandId: msg.commandId, ok: !error, error, revision: s.revision });
      this.sendStudio(p);
    };
    if (refused) return reply(refused);
    if (p.zone !== STUDIO_ZONE) return reply("Enter the Studio first");
    // Only transport acts on what the program was doing, so only it checks a view, and against the playback's own
    // revision: seats, stands and hands never refuse it, and seat and hand commands keep their own checks.
    const transport = STUDIO_TRANSPORT.includes(msg.action);
    if (transport && msg.playback !== undefined && msg.playback !== (s.playbackRevision || 0)) return reply("The program changed; try again");
    const host = p.id === s.hostId;
    if (host && !studioHostAllowed(this.env, p.id)) { this.suspendStudio(); return reply("Studio hosting is disabled for this account"); }
    if (msg.action === "air") {
      if (p.id !== STUDIO_OWNER || p.held || !p.body || typeof msg.on !== "boolean") return reply("Only Yellow can switch ON AIR from inside the Studio");
      if (s.onAir === msg.on) return reply();
      s.onAir = msg.on;
      if (s.onAir) this.clearStudioStage();
    } else if (msg.action === "seat") {
      if (s.onAir && p.id !== STUDIO_OWNER && msg.seat >= 36) return reply("ON AIR · Stage reserved for Yellow");
      if (!studioSeatAllowed(p, msg.seat, this.players.values())) return reply("Seat unavailable or too far away");
      p.studioSeat = msg.seat;
    } else if (msg.action === "stand") { delete p.studioSeat; this.removeStudioSpeaker(p.id); }
    else if (msg.action === "raise") {
      if (s.mode !== "qa" || !p.body || !Number.isInteger(p.studioSeat) || p.studioRevoked || (s.restrictedIds || []).includes(p.id) || host) return reply("Only an unrestricted seated attendee may raise a hand during Q&A");
      if (!(s.invited || []).includes(p.id)) s.hands = [...new Set((s.hands || []).concat(p.id))];
    } else if (msg.action === "lower") this.removeStudioSpeaker(p.id);
    else if (msg.action === "claim") {
      if (!studioHostAllowed(this.env, p.id) || (s.hostId && !host)) return reply("An approved host must claim an available session");
      if (host) return reply(); // already the host: a repeated claim (a double click) changes nothing
      s.hostId = p.id; s.mode = "discussion"; s.epoch++; s.restrictedIds = []; s.hands = []; s.invited = []; p.studioRevoked = false;
    } else {
      if (!host) return reply("Only the Studio host may do that");
      s.position = studioPosition(s, Date.now()); s.at = Date.now();
      if (msg.action === "release") { this.suspendStudio(); return reply(); }
      if (msg.action === "mode") { s.mode = msg.mode; s.hands = []; s.invited = []; }
      if (msg.action === "play") { const source = studioSource(s.source); if (!source) return reply("Select a reviewed Studio video first"); s.playing = true; if (s.position >= source.duration) s.position = 0; }
      if (msg.action === "pause") s.playing = false;
      if (msg.action === "seek") { const source = studioSource(s.source); if (!source || msg.position > source.duration) return reply("Position exceeds the selected video"); s.position = msg.position; }
      if (msg.action === "volume") s.volume = msg.volume;
      if (msg.action === "source") { if (!studioSource(msg.source)) return reply("Choose a reviewed Studio video"); s.source = msg.source; s.position = 0; s.playing = false; }
      if (transport) s.playbackRevision = (s.playbackRevision || 0) + 1;
      if (msg.action === "transfer") {
        const q = this.players.get(msg.id);
        if (!q || q.zone !== STUDIO_ZONE || !studioHostAllowed(this.env, q.id) || q.studioRevoked || (s.restrictedIds || []).includes(q.id)) return reply("Choose an unrestricted approved host inside the Studio; restore speaking first if needed");
        this.background(this.clearVoiceKind(p, "pub")); this.background(this.clearVoiceKind(q, "pub"));
        this.send(p.ws, { t: "studio-mic-revoked" }); this.send(q.ws, { t: "studio-mic-revoked" });
        s.hostId = q.id; q.studioRevoked = false; s.epoch++; s.playing = false; s.playbackRevision = (s.playbackRevision || 0) + 1; s.hands = []; s.invited = [];
      }
      if (msg.action === "invite") {
        const q = this.players.get(msg.id);
        if (s.mode !== "qa" || !q || q === p || q.zone !== STUDIO_ZONE || !q.body || !Number.isInteger(q.studioSeat) || q.studioRevoked || (s.restrictedIds || []).includes(q.id) || !(s.hands || []).includes(q.id)) return reply("Invite an unrestricted seated attendee from the Q&A queue");
        s.hands = s.hands.filter(id => id !== q.id); s.invited = [...new Set((s.invited || []).concat(q.id))];
      }
      if (msg.action === "restore") {
        const q = this.players.get(msg.id);
        if (!q || q === p || q.zone !== STUDIO_ZONE) return reply("Choose an attendee inside the Studio");
        s.restrictedIds = (s.restrictedIds || []).filter(id => id !== q.id); q.studioRevoked = false; q.ws.serializeAttachment(this.attachment(q));
      }
      if (msg.action === "revoke") {
        const q = this.players.get(msg.id);
        if (!q || q === p || q.zone !== STUDIO_ZONE) return reply("Choose an attendee inside the Studio");
        if ((s.restrictedIds || []).length >= 64 && !s.restrictedIds.includes(q.id)) return reply("Session moderation limit reached; release and reclaim to start a new session");
        s.restrictedIds = [...new Set((s.restrictedIds || []).concat(q.id))];
        this.removeStudioSpeaker(q.id); q.studioRevoked = true; q.ws.serializeAttachment(this.attachment(q));
      }
    }
    s.revision++;
    p.ws.serializeAttachment(this.attachment(p));
    this.persistStudio(); this.enforceStudio(); reply();
  }

  enforceStudio() {
    if (!this.studio || !this.sfu) return;
    for (const p of this.players.values()) {
      if (p.zone === STUDIO_ZONE && !studioCanSpeak(this.studio, p) && (p.voice.pub || p.voice.pending || p.voice.track)) {
        // Invalidate immediately. An in-flight operation rechecks the same voice object and policy.
        const old = p.voice;
        p.voice = { ...old, pub: null, pubMid: null, track: null, pending: null };
        this.background(this.queueClose(old.pub, old.pubMid ? [old.pubMid] : [], !!old.pub && !old.pubMid));
        p.ws.serializeAttachment(this.attachment(p)); this.voiceState(p);
        this.send(p.ws, { t: "studio-mic-revoked" });
      }
    }
    // Skip the full permission graph during join bursts until there is a
    // subscription to revoke. Never postpone closing an existing track.
    let desired, shared;
    for (const p of this.players.values()) {
      const active = Object.keys(p.voice.mids || {});
      if (!active.length) continue;
      if (!desired && !shared) {
        shared = !this.bedrooms && this.capacity > 32 && venueAudience(this);
        if (!shared) desired = this.voicePlan();
      }
      const allowed = new Set(shared ? shared.extra(p) : desired.get(p.id));
      const mids = active.filter(mid => {
        const id = p.voice.mids[mid];
        return !allowed.has(id) && !this.voiceBridge?.continuing(p, id, mid) &&
          !(shared && p.voice.sub && id !== p.id && shared.byId.get(p.id).speakers.has(id));
      });
      if (mids.length) {
        this.background(this.queueClose(p.voice.sub, mids));
        // The page cannot see this close: a speaker back in its list with the same publication must still read as new, or it is never pulled again.
        const reopened = p.voice.reopened ||= {};
        for (const id of Object.keys(reopened)) if (!this.players.has(Number(id))) delete reopened[id];
        for (const mid of mids) { reopened[p.voice.mids[mid]] = (reopened[p.voice.mids[mid]] || 0) + 1; delete p.voice.mids[mid]; }
        this.receiverChanged(p);
        p.ws.serializeAttachment(this.attachment(p));
      }
    }
    this.updateVoice(desired);
  }

  background(task) { if (this.ctx && this.ctx.waitUntil) this.ctx.waitUntil(task); else task.catch(() => {}); }

  async clearVoiceKind(p, kind) {
    if (kind === "sub" && p.receiverOffer) cancelReceiverOffer(p);
    const v = p.voice;
    v.version = (v.version || 0) + 1;
    const mids = kind === "pub" ? (v.pubMid ? [v.pubMid] : []) : Object.keys(v.mids || {});
    const session = v[kind]; v[kind] = null;
    if (kind === "pub") { v.track = v.pending = v.pubMid = null; }
    // Generation bumps belong to this receiver. Abandonment saves the
    // socket before cleanup finishes, with no checkpoint for these maps.
    else { v.mids = {}; delete v.reopened; v.answerPending = false; }
    if (p.roomVoice) this.voiceMovement(p, this.motion?.assignment(p));
    await this.queueClose(session, mids, !!session && !mids.length, true);
    if (kind === "sub" && v.wide) retireReceiver(this, v);
  }

  async clearVoice(p) {
    if (p.receiverOffer) cancelReceiverOffer(p);
    const old = p.voice;
    if (p.roomVoice) this.voiceMovement(p, null);
    p.voice = { pub: null, sub: null, track: null, pending: null, gen: old.gen || 0, mids: {}, pubMid: null };
    await Promise.all([this.queueClose(old.pub, old.pubMid ? [old.pubMid] : [], !!old.pub && !old.pubMid, true), this.queueClose(old.sub, Object.keys(old.mids || {}), !!old.sub && !Object.keys(old.mids || {}).length, true)]);
    if (old.wide) retireReceiver(this, old);
  }

  saveCleanup() {
    if (this.wideReceiver() || this.voiceSlots || this.voiceLedger || this.capacity > 32) return saveVoiceJobs(this);
    return this.ctx.storage.put("voiceCleanup", this.cleanupJobs);
  }

  async queueClose(session, mids, inspect = false, deferred = false) {
    if (!this.sfu || !session || (!mids.length && !inspect)) return;
    if (!this.cleanupJobs) this.cleanupJobs = [];
    const existing = this.cleanupJobs.find(job => job.session === session);
    // A merge keeps the job's `at`, when it was first queued: refreshed on every merge, a busy session's job that the SFU
    // kept refusing never reached CLEANUP_MS.
    if (existing) { existing.revision = (existing.revision || 0) + 1; existing.mids = [...new Set(existing.mids.concat(mids))]; existing.midVersions = existing.midVersions || {}; for (const mid of mids) existing.midVersions[mid] = existing.revision; existing.inspect = existing.inspect || inspect; if (inspect) existing.inspectUntil = Date.now() + 20000; }
    else this.cleanupJobs.push({ session, at: Date.now(), revision: 0, mids: [...new Set(mids)], midVersions: Object.fromEntries(mids.map(mid => [mid, 0])), inspect, inspectUntil: inspect ? Date.now() + 20000 : 0 });
    const queued = existing || this.cleanupJobs.at(-1);
    if (this.ctx && this.ctx.storage) await this.saveCleanup();
    for (const p of this.players.values()) if (p.zone === STUDIO_ZONE) this.sendStudio(p);
    // Persist and arm the retry before upstream I/O. Retired sessions never hold up a new one.
    if (!this.cleanupAt) this.cleanupAt = Date.now() + SWEEP_MS;
    if (this.ctx && this.ctx.storage) await this.ensureSweep();
    if (deferred) return this.background(this.retryCleanup(session, true));
    await this.retryCleanup(session);
    // Expiry or a missing session removes a job without confirming its
    // tracks. Only a provider receipt takes the MIDs off the job itself.
    // Someone else's track may have joined the same job meanwhile.
    return !mids.some(mid => queued.mids.includes(mid));
  }

  // A full queue lets go of its oldest jobs for sessions no player holds any more, rather than refuse everyone's voice
  // while the SFU stops answering. The page closed those connections (a restart or a leave tears both down), so nothing
  // flows on them, and the SFU ends them in time. A session still held, or one a cleanup run has in hand, is kept: only
  // a queue full of those refuses. True when there is room.
  async shedCleanup() {
    const jobs = this.cleanupJobs || [];
    const limit = this.cleanupCapacity();
    if (jobs.length < limit) return true;
    const held = new Set();
    for (const p of this.players.values()) { if (p.voice.pub) held.add(p.voice.pub); if (p.voice.sub) held.add(p.voice.sub); }
    const busy = this.cleanupTasks || new Map();
    const free = jobs.filter(job => !held.has(job.session) && !busy.has(job.session)).sort((a, b) => (a.at || 0) - (b.at || 0));
    const shed = free.slice(0, jobs.length - limit + 1);
    if (!shed.length) return false;
    // In place: a cleanup run walking the queue checks each job is still in it before taking it.
    for (const job of shed) jobs.splice(jobs.indexOf(job), 1);
    if (this.ctx && this.ctx.storage) await this.saveCleanup();
    return true;
  }

  // An SFU call closes 64 tracks, and a wide receiver can lose hundreds of sources at once: take the next batches in the
  // same run, within one pass's budget, not one a sweep. Each is a task of its own, so a request for this session waits for
  // one batch, closes one, and leaves the rest to follow it.
  async cleanupBatches(job, background) {
    const tried = new Set(), until = Date.now() + CLEANUP_BUDGET_MS;
    while (await this.cleanupOne(job, background, tried) && Date.now() < until)
      if (!background) return this.background(this.retryCleanup(job.session, true));
  }

  // One job: inspect the session if asked, close its next mids, and leave the queue once the SFU confirms. Never throws.
  // True when it was answered and mids beyond this call's 64 are still to be tried.
  async cleanupOne(job, background, tried) {
    const tasks = this.cleanupTasks ||= new Map();
    // Taken out only while still in the queue: a shed (`shedCleanup`) or another run may have taken it already.
    const done = () => { const i = this.cleanupJobs.indexOf(job); if (i >= 0) this.cleanupJobs.splice(i, 1); };
    if (!this.cleanupJobs.includes(job)) return;
    // Only the same SFU session waits: another player's cleanup cannot stall this request.
    while (tasks.has(job.session)) await tasks.get(job.session);
    if (!this.cleanupJobs.includes(job)) return;
    // A job the SFU has refused for CLEANUP_MS since it was first queued is given up, so a room nobody is in stops
    // waking for it.
    if (Date.now() - (job.at ??= Date.now()) > CLEANUP_MS) { done(); return; }
    let finished;
    tasks.set(job.session, new Promise(resolve => { finished = resolve; }));
    this.cleanupAttempt = { at: Date.now(), operation: job.inspect ? "inspect" : "close", finished: 0, status: 0 };
    const attempt = this.cleanupAttempt;
    try {
      const revision = job.revision || 0;
      let inspected = !job.inspect;
      if (job.inspect) {
        const priorVersions = { ...(job.midVersions || {}) };
        try {
          const state = await this.sfu.getSession(job.session, background);
          const inactive = new Set((state.tracks || []).filter(t => t.status === "inactive").map(t => t.mid));
          job.mids = job.mids.filter(mid => !inactive.has(mid) || (job.midVersions || {})[mid] !== priorVersions[mid]);
          // Only a session nobody holds any more is swept for what is left. On a live one that would close every voice
          // it still receives, with no page any the wiser: one listener gone deaf to everybody.
          const held = [...this.players.values()].some(p => p.voice.sub === job.session || p.voice.pub === job.session);
          if (!held) job.mids = [...new Set(job.mids.concat((state.tracks || []).filter(t => t.status !== "inactive" && typeof t.mid === "string").map(t => t.mid)))];
          inspected = true;
        } catch (err) {
          attempt.status = Number(err.status) || 0;
          if (sessionGone(err)) throw err;
          // An inspection timeout must not prevent closing MIDs we already own. Keep the inspection pending,
          // even if those closes succeed: the timed-out allocation may still have left other tracks behind.
        }
      }
      const due = job.mids.filter(mid => !tried.has(mid)), mids = due.slice(0, 64);
      for (const mid of mids) tried.add(mid);
      const versions = { ...(job.midVersions || {}) };
      if (mids.length) attempt.operation = "close";
      const res = mids.length ? await this.sfu.closeTracks(job.session, mids, background) : { tracks: [] };
      // Cloudflare's close_track_error confirms an absent/already-closed track. Other errors and missing rows retry.
      const succeeded = new Set((Array.isArray(res.tracks) ? res.tracks : []).filter(t => t && typeof t.mid === "string" && (!t.errorCode || t.errorCode === "close_track_error")).map(t => t.mid));
      job.mids = job.mids.filter(mid => !succeeded.has(mid) || (job.midVersions || {})[mid] !== versions[mid]);
      for (const mid of succeeded) if (!job.mids.includes(mid) && job.midVersions) delete job.midVersions[mid];
      // A close this pass sent that the SFU did not confirm; a mid queued while it was on its way is simply next.
      if (mids.some(mid => job.mids.includes(mid))) job.inspect = true;
      // A concurrent queue may have appended/reallocated owned MIDs while upstream was pending.
      if (!inspected || (job.revision || 0) !== revision || job.mids.length || (job.inspect && Date.now() < job.inspectUntil)) return due.length > 64;
      done();
    } catch (err) {
      attempt.status = Number(err.status) || 0;
      // A session the SFU says is gone owns no tracks and needs no further retry.
      if (sessionGone(err)) done();
      // Other failures retain ownership for the existing room alarm.
    } finally { attempt.finished = Date.now(); tasks.delete(job.session); finished(); }
  }

  async retryCleanup(session = null, background = !session) {
    if (!this.sfu || !this.cleanupJobs || !this.cleanupJobs.length) return;
    if (!session && this.cleanupRunning) return this.cleanupRunning;
    const running = (async () => {
      // A request waits for its own session's job alone; a wake's pass is bounded in time and runs a few jobs at once
      // (`cleanupPass`), what is left waiting for the next wake, which starts with the jobs this one never reached.
      if (session) for (const job of this.cleanupJobs.filter(job => job.session === session)) await this.cleanupBatches(job, background);
      else {
        // A large simultaneous departure can take several bounded passes.
        // Visit the untouched tail promptly, then give failed jobs their
        // normal sweep interval. The queue order already survives a wake.
        // A foreground close can remove any job between passes.
        const tail = this.cleanupTail || new Set(this.cleanupJobs);
        await cleanupPass(this.cleanupJobs, job => {
          tail.delete(job);
          return this.cleanupBatches(job, background);
        }, Date.now, tail);
        this.cleanupTail = this.cleanupJobs.some(job => tail.has(job)) ? tail : null;
      }
      if (!this.cleanupJobs.length) { this.cleanupAt = 0; this.cleanupTail = null; }
      else if (!session && this.cleanupTail) this.cleanupAt = Date.now() + 2000;
      else if (!this.cleanupAt || this.cleanupAt <= Date.now()) this.cleanupAt = Date.now() + SWEEP_MS;
      if (this.ctx && this.ctx.storage) {
        await this.saveCleanup();
        if (this.cleanupJobs.length) await this.ensureSweep();
      }
      for (const p of this.players.values()) if (p.zone === STUDIO_ZONE) this.sendStudio(p);
    })();
    if (!session) this.cleanupRunning = running;
    try { await running; } finally { if (this.cleanupRunning === running) this.cleanupRunning = null; }
  }

  async checkAccount(p) {
    if (!this.env || !this.env.DB) return true;
    try {
      const row = await this.env.DB.prepare("SELECT id, banned_at FROM players WHERE id = ?1").bind(p.id).first();
      if (!row || row.banned_at) { if (this.players.get(p.id) === p) this.evict(p, "revoked"); return false; }
      return true;
    } catch { return false; }
  }

  hubFrame(frame) { return this.hubRelay?.receive(frame) ?? false; }
  propsFrame(token, seq, data) { return this.serverProps?.receive(token, seq, data) ?? false; }
  propsUpdate(q) {
    if (this.ctx.id.name !== PROP_ROOM || !splitIsland(this.env) || this.env.SERVER_PROPS !== "1" ||
        !this.constructor.propSurface) return false;
    return (this.pieces ??= propWorld(this, this.constructor.propSurface)).update(q);
  }
  hubProp(input) { return this.hubRelay?.input(input) ?? false; }

  attachmentSession(p, data) {
    if (this.authority) data.outsideAnchor = this.authority.anchor(p);
    if (this.motion && p.motionSession) data.motionSession = p.motionSession;
    if (this.motion && p.zoneTold) data.zoneTold = true;
    if (this.socketHome && p.seat) data.seat = p.seat;
  }

  motionReady(epoch) {
    if (this.islandName && Number.isSafeInteger(epoch) && epoch > 0) this.motion.ready(epoch);
  }

  islandDraining() { return this.env.MOVEMENT_HOST === "drain"; }

  async ensureSweep() {
    // A player arriving while only Commons members were here brings the five-minute sweep back to one a minute.
    const due = Date.now() + SWEEP_MS;
    if (!this.sweepAt || this.players.size && this.sweepAt > due) {
      this.sweepAt = due;
      await this.ctx.storage.put("sweepAt", this.sweepAt);
    }
    await this.scheduleAlarm();
  }

  nextDoorExpiry() {
    let at = this.doorActive ? this.doorActive.exp : Infinity;
    for (const pass of this.doorPasses.values()) at = Math.min(at, pass.exp);
    return at;
  }

  // The earliest wake the room needs: the next sweep and door expiry while anyone is here, and the next
  // retry of pending media cleanup, which still runs after the last player left, but only with an SFU to run
  // it and for at most CLEANUP_MS. An unlocked suite forgets whoever dropped out of it on time too. null: nothing to wake for.
  nextAlarm(now = Date.now()) {
    const here = this.players.size > 0 || commonsRoom.size(this) > 0;
    let cleanup = this.sfu && this.cleanupJobs && this.cleanupJobs.length ? (this.cleanupAt || now + SWEEP_MS) : Infinity;
    if (this.voiceTransfers) for (const item of this.voiceTransfers.values()) cleanup = Math.min(cleanup, item.until);
    const next = Math.min(here ? this.sweepAt || now + SWEEP_MS : Infinity, here ? this.nextDoorExpiry() : Infinity, cleanup, outlook.deadline(this), tessQueue.deadline(this),
      this.shared?.owner ? this.shared.deadline() : Infinity,
      this.motion?.deadline() ?? Infinity,
      this.socketHome?.deadline() ?? Infinity,
      this.hubRelay?.deadline() ?? Infinity,
      audienceRoom.retryDue(this), ...(this.suiteViews || []).map(pokerSuites.openDeadline));
    return Number.isFinite(next) ? next : null;
  }

  // HOME_TIMER=1: a timer starts an island home's next pass, and the alarm is only its backup. A home with players is
  // awake anyway and always has something due within three seconds, and each alarm is a billed write and request. An
  // object that loses its memory loses the timer, and wakes by the alarm well inside every lease.
  startNext(next) {
    if (!this.homeTimer || !this.players.size) return next;
    clearTimeout(this.nextTimer);
    this.nextTimer = setTimeout(() => this.background(this.alarm()), Math.max(0, next - Date.now()));
    return Math.max(next, Date.now() + HOME_BACKUP_MS);
  }

  // `own` is for the end of this home's own work. Anything another object's call set off has to go by the alarm: a
  // timer would carry that call's depth into every call it leads to.
  async scheduleAlarm(own = false) {
    let next = this.nextAlarm();
    if (next === null) return;
    if (own) next = this.startNext(next);
    const set = await this.ctx.storage.getAlarm();
    this.alarmRegisteredAt = set;
    const now = Date.now();
    // An old registered deadline is not proof that its callback will run: platform retries are finite. A wake or
    // new cleanup job repairs it after a sweep interval, sooner in rooms that must renew seats.
    if (set === null || set > next || set < now - (this.socketHome ? SEAT_ALARM_GRACE_MS : SWEEP_MS)) {
      this.alarmRegisteredAt = Math.max(next, now);
      await this.ctx.storage.setAlarm(this.alarmRegisteredAt);
    }
  }

  expireDoors(now) {
    if (this.doorActive && this.doorActive.exp <= now) this.finishDoor(now);
    for (const [cycle, pass] of [...this.doorPasses]) if (pass.exp <= now) {
      this.doorPasses.delete(cycle);
      const p = this.players.get(pass.id);
      if (p) {
        p.passes = p.passes.filter((x) => x.cycle !== cycle);
        p.ws.serializeAttachment(this.attachment(p));
      }
      this.broadcastZone(pass.door, { t: "transit-end", cycle });
    }
  }

  // The platform runs one alarm at a time, and so must the timer. A pass arms the next before its slow reads, so one
  // due meanwhile is turned away and starts as this one ends. The platform stops an alarm that hangs but not a pass
  // from a timer, so after a whole lease that one is given up and the next wake runs.
  async alarm() {
    if (this.retiredChat) return;
    const now = Date.now(), running = this.passing;
    if (running && now - running.at < PASS_LOST_MS) {
      running.missed = true;
      return this.ctx.storage.setAlarm(now + HOME_BACKUP_MS);
    }
    const pass = this.passing = this.homeTimer ? { at: now, missed: false } : null;
    try { await this.alarmPass(); } finally {
      if (pass && this.passing === pass) {
        this.passing = null;
        if (pass.missed) await this.scheduleAlarm(true);
      }
    }
  }

  // Sockets silent past STALE_MS, auto-answered pings included, are evicted as stale.
  async alarmPass() {
    this.alarmStarted = Date.now();
    if (this.socketHome) await this.socketHome.tick();
    this.hubRelay?.tick();
    if (this.motion && this.motion.deadline() <= this.alarmStarted) this.motion.tick();
    hockey.sweep(this);
    block.sweep(this);
    duel.sweep(this);
    tessQueue.sweep(this);
    if (this.shared?.owner) await this.shared.tick();
    if (this.voiceTransfers) for (const [id, item] of this.voiceTransfers)
      if (item.until <= Date.now()) await transferVoice.cancelTransfer(this, id);
    // Ooga Chat's audience told again what it missed, and grants still closing asked about again (#667).
    await audienceRoom.retry(this);
    // A chat that did not give an account's voice back when its island voice went live is asked again.
    if (this.chatVoices) for (const p of [...this.players.values()]) if (inVoice(p) && this.onChatStage(p.id)) await this.takeVoiceBack(p);
    const now = Date.now();
    const sweepDue = !this.sweepAt || now >= this.sweepAt;
    this.expireDoors(now);
    outlook.settle(this, now);
    for (const p of this.players.values()) {
      if (interiors.expired(p.interior, now)) interiors.leave(this, p);
      // The mainland motion publisher doesn't visit idle players off the rim.
      if (p.zone === "between") this.authority?.settle(p, now);
    }
    this.expireSuites(now);
    // A cancelled lease can leave its earlier alarm in place. Before the recorded sweep deadline that wake only
    // expires door state and reschedules; it must not turn account reads and stale checks into a high-frequency poll.
    if (sweepDue) {
      this.inspect.meter?.sweep();
      this.roster?.check();
      // A block or room quarantine need not publish a character change.
      // The hidden page has stopped sending its own renewal reads.
      try { await interiors.refreshBags(this, true); } catch { /* Retry with the next account sweep. */ }
      try { await this.refreshHighscores(); } catch { /* Pending D1 revisions survive until the next sweep. */ }
      if (this.env.EQUIPMENT_ENABLED === "1") {
        try { await equipmentRoom.refreshAll(this); } catch { /* Durable choices survive a failed read; retry at the next sweep. */ }
      }
      for (const p of [...this.players.values()]) {
        if (!ownedBody(this.cast, p.login, p.contributor, p.id)) { this.evict(p, "revoked"); continue; }
        // The existing operator D1 ban also ends active presence at the next successful sweep.
        // Retry on a later alarm if D1 is unavailable; never infer a ban from a failed read.
        if (this.env.DB) {
          let player;
          const meter = this.inspect.meter;
          meter?.read();
          try { player = await getPlayer(this.env.DB, p.id); } catch { meter?.readFailed(); /* Retry next sweep. */ }
          if (this.players.get(p.id) !== p) continue;
          if (player !== undefined && (!player || player.banned_at)) { this.evict(p, "revoked"); continue; }
        }
        // A held player has no socket to go stale: its hold ends it.
        if (p.held) continue;
        // Silent, or only ever pinging (protocol.js IDLE_MS). A page reconnects after either.
        if (now - this.heardAt(p) > STALE_MS || now - p.hereAt > IDLE_MS) this.evict(p, "stale");
      }
      await commonsRoom.sweep(this, now, (login, id) => !!ownedBody(this.cast, login, true, id), STALE_MS);
        // A chat that ended without its last word reaching here leaves every page's Online Oogas.
        if (this.streamMasks?.size) this.shared?.readPauses?.();
        if (this.shared?.home) this.shared.sweep();
        else if (this.players.size) await chatMembersRoom.sweep(this);
    }
    // Cleanup retries run on every wake, not only at sweep time, and last: a pass is bounded (`cleanupPass`), and the
    // sweep's account and stale checks never wait behind an SFU slow to answer.
    await this.retryCleanup();
    // The next sweep is counted from this wake's completion, so a pass that ran long never leaves it overdue.
    if (sweepDue) {
      this.sweepAt = Date.now() + (this.players.size || !commonsRoom.size(this) ? SWEEP_MS : MEMBER_SWEEP_MS);
      if (this.players.size) this.roster?.changed();
      await this.ctx.storage.put("sweepAt", this.sweepAt);
    }
    const next = this.nextAlarm();
    if (this.homeTimer) await this.scheduleAlarm(true);
    else if (next !== null) { await this.ctx.storage.setAlarm(next); this.alarmRegisteredAt = next; }
    // Connected players' character repositories, a few conditional requests at most (character-repos.js), last of all:
    // evictions, the other sweeps and the next alarm never wait behind a GitHub slow to answer.
    if (sweepDue && this.players.size) try {
      await sweepRepositories(this.env, [...this.players.keys()], async (_env, changes) => {
        await this.charactersPublished(changes);
        if (this.socketHome) {
          const names = await occupiedRooms(this.env);
          await Promise.allSettled(names.filter(name => name !== this.ctx.id.name).map(async name =>
            this.env.ROOM.getByName(name).charactersPublished(changes)));
        } else await this.env.ROOM.getByName(this.aquarium ? "island" : "emberden-aquarium").charactersPublished(changes);
      }, (_env, id, notice) => this.notifyReview(id, notice));
    } catch { /* Read again at the next sweep. */ }
    this.alarmFinished = Date.now();
    this.inspect.tick();
    this.world.tick();
  }

  // When the room last heard from a player: a message, or a ping the runtime answered without waking it.
  heardAt(p) {
    const pinged = p.ws === GONE ? null : this.ctx.getWebSocketAutoResponseTimestamp(p.ws);
    return Math.max(p.seenAt, pinged ? pinged.getTime() : 0);
  }

  // Private staging control surface. Physical sockets can stay behind when their movement
  // lease changes owner. Never attach these measurements to the new logical owner.
  motionPressure(owner) {
    return this.pressure?.sample(owner, Date.now());
  }

  reportIslandCpu(reading) {
    return this.pressure?.ingest(reading, Date.now()) ?? false;
  }

  // A reconnect can already own a seat. Count only extra seats and never mutate admission state.
  pendingAdmissions() {
    if (this.occupiedSeats) return this.occupiedSeats() - this.players.size;
    let pending = 0;
    if (this.arrivals) for (const id of this.arrivals) if (!this.players.has(id)) pending++;
    return pending;
  }

  islandOperations() {
    const env = this.env, name = this.ctx.id.name;
    const home = /^island:([1-9]|[12]\d|3[0-2])$/.test(name) ? Number(name.slice(7)) : 0;
    const venue = env.DESTINATION_ADMISSION === "1" && (name === "emberden-aquarium" ||
      name === "emberden-casino" && env.DESTINATION_CASINO === "1" ||
      name === "timechain-sphere" && env.DESTINATION_SPHERE === "1" ||
      name === "dsb-studio" && env.DESTINATION_STUDIO === "1" ||
      name === "arcade" && env.DESTINATION_ARCADE === "1" ||
      name === "island-hq" && env.DESTINATION_HQ === "1");
    if (!multiplayerRuntime(env) || !["partitioned", "drain"].includes(env.MOVEMENT_HOST)
        || !home && !venue) return { ok: false };
    const at = Date.now();
    let held = 0;
    for (const player of this.players.values()) if (player.held) held++;
    const writes = home ? this.motion?.stats?.() : null;
    const capacity = home ? this.homeSeats || MAX_PLAYERS : this.capacity ?? MAX_PLAYERS;
    const pending = this.pendingAdmissions(), occupied = this.players.size + pending;
    const delivery = venue ? this.venueMotion?.stats() : null;
    let venueMotion;
    if (delivery) {
      const { ticks, receivers, rows, deferred, bytes, failures } = delivery;
      venueMotion = { ticks, receivers, rows, deferred, bytes, failures };
    } else if (this.venueWire && !this.venueMotion) {
      // The scheduler is lazy. Start the observation before the first
      // admission without creating the scheduler or discarding early joins.
      venueMotion = { ticks: 0, receivers: 0, rows: 0, deferred: 0, bytes: 0, failures: 0 };
    }
    return { ok: true, at, since: this.inspect.startedAt, home, venue: venue ? name : null,
      capacity, occupied, venueMotion, wire: this.venueWire?.read(),
      doors: this.doorQueue.length + (this.doorActive ? 1 : 0), locks: this.roomLocks.size,
      inputBatches: writes?.inputBatches, frameWrites: writes?.frameWrites,
      draining: env.MOVEMENT_HOST === "drain" || !!(venue && env.DESTINATION_DRAIN?.split(",").some(s => s.trim() === name)),
      sockets: this.ctx.getWebSockets().length, connected: this.players.size - held, held, reserved: 0, pending,
      joining: this.joins.size, releasing: this.departures?.size ?? 0, upgrading: this.arrivals?.size ?? 0,
      cleanup: this.cleanupJobs.length, busy: this.cleanupTasks?.size ?? 0, pressure: this.pressure?.read(at) };
  }

  // The room as the inspector shows it; `detail` adds a row per player while someone watches. No positions, chat,
  // tokens, session descriptions or SFU ids.
  inspectState(detail) {
    // The seats the directory fills, even if a drain has left more existing accounts than new admissions would
    // permit. A home itself takes more (`homeSeats`), so that a lowered limit never turns its own players away.
    const MAX_PLAYERS = this.islandName ? homeSeats(this.env) : this.capacity;
    const zones = {}, rows = detail ? [] : undefined;
    const meter = detail && this.inspect.meter;
    const bodies = new Map();
    let held = 0, activeBodies = 0;
    let hub = 0, hidden = 0, driving = 0, speaking = 0, listening = 0, pulled = 0, maxPulled = 0, attachMax = 0;
    for (const p of this.players.values()) {
      const zone = pokerSuites.zoneOf(p);
      zones[zone] = (zones[zone] || 0) + 1;
      if (p.inHub) hub++;
      if (!p.visible) hidden++;
      if (p.body) { driving++; bodies.set(zone, (bodies.get(zone) || 0) + 1); }
      if (p.held) held++;
      else if (p.body) activeBodies++;
      const hears = Object.keys(p.voice.mids || {}).length, voice = p.voice.track ? "speaking" : p.voice.sub ? "listening" : "off";
      if (voice === "speaking") speaking++; else if (voice === "listening") listening++;
      pulled += hears;
      maxPulled = Math.max(maxPulled, hears);
      if (!detail) continue;
      if (meter && !p.held) attachMax = Math.max(attachMax, meter.payloadBytes(JSON.stringify(this.attachment(p))));
      rows.push({ id: p.id, login: p.login, zone, place: sightOf(zone), held: !!p.held, body: p.body || null, hub: p.inHub, visible: p.visible, since: p.joinedAt,
        heard: this.heardAt(p), voice, muted: p.muted, pulled: hears, host: p.id === this.hostId,
        // Who they are being sent, as counts: bodies on this Room by the zone rule, and players of other homes that
        // the movement link has put on their page. Nothing is sent to a held row.
        home: p.seat ? "island:" + p.seat.home : null, linked: !!this.motion?.assignment?.(p), here: 0, across: !p.held && this.motion?.across?.(p) || 0 });
    }
    if (detail) {
      const others = this.inspect.othersHere(bodies, seenTogether);
      for (const row of rows) if (!row.held) row.here = others(row.zone, !!row.body);
    }
    const host = this.players.get(this.hostId);
    const sockets = this.ctx.getWebSockets().length, commons = commonsRoom.size(this), connected = this.players.size - held;
    const pending = this.pendingAdmissions();
    // As in worldView, the remainder includes sockets still closing. It can also include an upgrade awaiting admission.
    const seats = { connected, held, activeBodies, commons, otherSockets: Math.max(0, sockets - connected - commons),
      reserved: 0, expired: 0, occupied: this.players.size + pending, joiningAccounts: this.joins.size };
    // Recovery counters survive a new watch but reset on wake. Sample only
    // existing memory. A roster view would itself trigger a revision check.
    let crossing, relay, draining;
    if (multiplayerRuntime(this.env)) {
      const ops = this.islandOperations();
      draining = ops.draining;
      if (ops.venue) {
        seats.venue = ops.venue;
        seats.occupied = ops.occupied;
        seats.locks = ops.locks;
        seats.motion = ops.venueMotion;
        seats.wire = ops.wire;
      }
      if (this.crossings) {
        const { attempts, recovered, reconciled, conflicts, failed } = this.crossings;
        crossing = { attempts, recovered, reconciled, conflicts, failed, pending,
          upgrading: this.arrivals.size, releasing: this.departures.size };
      }
      if (this.roster?.summary) {
        const { revision, ready, checks, repairs, outages } = this.roster.summary();
        relay = { revision, ready, checks, repairs, outages };
      }
    }
    return { status: this.players.size || commons ? "live" : "empty", players: this.players.size, maxPlayers: MAX_PLAYERS, sockets, seats,
      crossing, relay, draining, pressure: this.pressure?.read(Date.now()),
      zones, hub, hidden, driving, host: host ? host.login : null, followers: this.followers, speaking, listening, pulled, maxPulled, pullCap: this.wideReceiver?.() ? 1200 : 64,
      cleanup: this.cleanupJobs.length, cleanupCap: this.cleanupCapacity?.() || CLEANUP_JOBS_MAX, doors: this.doorQueue.length + (this.doorActive ? 1 : 0), tickHz: TICK_HZ,
      cleanupAttempt: this.cleanupAttempt || null, cleanupBusy: this.cleanupTasks ? this.cleanupTasks.size : 0,
      alarmStarted: this.alarmStarted || 0, alarmFinished: this.alarmFinished || 0,
      alarmRegisteredAt: this.alarmRegisteredAt || 0,
      flushPending: !!this.flushTimer, alarmAt: this.nextAlarm(), attachMax: meter ? attachMax : undefined, rows,
      sample: meter ? meter.report() : undefined };
  }

  // The Inspector, when a viewer connects: report now, with the rows.
  inspectWatch(until) {
    this.inspect.watch(until);
  }

  // Private calls from SiteRoster. Never relay these frames to the Commons or hosted chats.
  rosterView() {
    if (!this.roster) throw new Error("Directory disabled");
    const view = this.roster.view(p => ownedBody(this.cast, p.login, p.contributor, p.id));
    return { ...view, chats: !this.aquarium && !this.shared?.home && this.chatRosters.size > 0 };
  }
  rosterUpdate(frame) { return this.roster?.apply(frame) ?? false; }
  rosterChatCount(ids) { return this.roster && !this.aquarium ? chatMembersRoom.siteCount(this, new Set(ids)) : 0; }

  // Private calls between `island` and the other Rooms (island-shared.js).
  occupied() { return occupiedRooms(this.env); }
  sharedSync(home, held) { return this.shared.sync(home, held); }
  sharedHostPauses() { return this.shared?.localPauses?.(); }
  refreshHostPauses() { this.shared?.readPauses?.(); }
  sharedAsk(home, asks, known) { return this.shared.ask(home, asks, known); }
  sharedSeat(home, seat) { return this.shared.seat(home, seat); }
  sharedSeats(home, seats) { return this.shared.seatsOf(home, seats); }
  sharedSeated(id, player) { return this.shared?.whole ? this.shared.seated(id, player) : false; }
  sharedCast(batch) { return this.shared?.home ? this.shared.receive(batch) : false; }

  // WorldWatch asking as a map viewer connects (world-report.js `watch`): the view now, and reports from now on.
  worldWatch() {
    return this.world.watch();
  }

  // The World Map's live layer (/api/world, world.js): who stands in which zone, by the names the players tab shows,
  // the room's sockets, and each zone's messages in and sends out a second over the span `load.seconds` says (the
  // current load window and the one before it). From memory alone: no storage, D1 or positions.
  worldView() {
    const zones = {}, now = Date.now();
    let held = 0;
    for (const p of this.players.values()) {
      const zone = pokerSuites.zoneOf(p);
      (zones[zone] || (zones[zone] = [])).push({ display: p.display || p.login, login: p.login });
      if (p.held) held++;
    }
    const L = this.turnLoad(now);
    const ms = Math.max(1, now - L.at + L.wasMs), rate = (n) => Math.round(n * 100000 / ms) / 100, rates = {};
    for (const [zone, counts] of [...L.was, ...L.now]) {
      const sum = rates[zone] || (rates[zone] = { in: 0, out: 0 });
      sum.in += counts.in;
      sum.out += counts.out;
    }
    for (const sum of Object.values(rates)) { sum.in = rate(sum.in); sum.out = rate(sum.out); }
    // Every socket the runtime still holds is counted, and `closing` is what is neither a connected player nor a
    // member: a connection the room has let go of (replaced by the account's newer one, kicked, refused, or reclaimed
    // by its page coming back) whose close the page has not finished, usually because the page itself is gone. A
    // player `held` over a lost socket (`hold`) is still a player, standing where they were, with no socket at all.
    const sockets = this.ctx.getWebSockets().length, commons = commonsRoom.size(this);
    return { name: this.ctx.id.name || "", sockets, players: this.players.size, held, maxPlayers: this.homeSeats || this.capacity, commons,
      ...(this.world?.on ? this.world.transfers(now) : {}),
      closing: Math.max(0, sockets - (this.players.size - held) - commons), zones, load: { seconds: Math.round(ms) / 1000, zones: rates } };
  }
}
