import { tessQueue } from "./tess-queue.js";
export { tessQueue };
export { islandShared } from "./island-shared.js";
export { multiplayerRuntime } from "./multiplayer-runtime.js";
import { parseLaptop } from "./bedroom-laptop.js";
export { BedroomLaptop, laptopEnabled, VIDEO, AUDIO } from "./bedroom-laptop.js";
import * as outlook from "./outlook.js";
export { outlook };
export { hqPrivate } from "./hq-fence.js";
import { roomKeys } from "./main-room.js";
export { closedBedroomGates } from "./main-room.js";
export { bedroomHost, access as bedroomsEnabled, privacy as bedroomPrivacy } from "./bedroom-features.js";
export * as interiors from "./bedroom-interiors.js";
import * as pokerSuites from "./poker-suites.js";
export {pokerSuites};
import * as rollers from "./high-rollers.js";
export {rollers};
import "../../src/js/arcade-cabinets.js";
export const CABINETS = globalThis.BL.arcadeCabinets;
export { hockey } from "./hockey.js";
import "../../src/js/poker-service.js";
export const pokerService=globalThis.BL.pokerService;
import "../../src/js/poker-slot-floor.js";
export const pokerSlotFloor=globalThis.BL.pokerSlotFloor;
import "../../src/js/poker-treasury-layout.js";
export const TREASURY=globalThis.BL.pokerTreasuryLayout;
import "../../src/js/broadcast-wire.js";
export const broadcastWire = globalThis.BL.broadcastWire;
import "../../src/js/hockey-wire.js";
export const HOCKEY = globalThis.BL.hockeyWire;
export { block } from "./block.js";
export { duel } from "./duel.js";
import "../../src/js/duel-rules.js";
export const DUEL = globalThis.BL.duelRules;
import { audienceRoom, overhearing } from "./room-audience.js";
export { audienceRoom, overhearing };
import { commonsRoom } from "./room-commons.js";
export { commonsRoom };
export { chatMembersRoom } from "./room-chat-members.js";
export { equipmentRoom } from "./equipment-room.js";
export * as lighting from "./bedroom-lighting.js";
import * as roomFeeds from "./room-feeds.js";
export { roomFeeds };
// The island's bridge switches, for the Room's `call-v1` (hosted chats, docs/ooga-chat-hosts.md).
import { bridgeFeatures } from "./chat-bridge-protocol.js";
// The Durable Object inspector's reporter (inspect-report.js), here so the room and game host take it with the rest.
export { inspectReporter, INSPECT_FEATURE } from "./inspect-report.js";
// The World Map's reporter (world-report.js), likewise.
export { worldReporter } from "./world-report.js";
export { roomRoster, ROSTER_FEATURE } from "./room-roster.js";
import { BACK_WHY } from "./inspect-report.js";
// The voice cleanup queue's rules (sfu.js), here so the room takes them with the rest.
export { sessionGone, cleanupPass, CLEANUP_BUDGET_MS } from "./sfu.js";
import "../../src/js/block-wire.js";
export const BLOCK = globalThis.BL.blockWire;
import { parseStudioCommand, studioCanSpeak, STUDIO_ZONE } from "./studio-policy.js";
import "../../src/js/chat-policy.js";
import "../../src/js/contributor-identities.js";
import "../../src/js/chalk-board.js";
import "../../src/js/voice-blend.js";
import "../../src/js/emoji-data.js";
import "../../src/js/reaction-policy.js";
// The room's wire format and the limits it enforces, as pure functions the tests can reach.
//
// Client → room:  { t: "pose", x, y, z, yaw }   the driven body's feet and heading, at most MOVE_HZ
//                 { t: "body", name }            Ooga handle, `gorilla:<handle>` for its companion, or null
//                 { t: "zone", name }            where that body is (see Zones below)
//                 { t: "poker-voice", table, near? }   0-14 in the hall or 16-21 on the terrace while seated at a casino table, null for the Ember Den floor, where
//                                                `near` is the table stood by or watched, whose players are heard, or a
//                                                list of up to POKER_NEAR_MAX such tables (the page fades each by distance)
//                 { t: "blend", to, k }          crossing toward voice group `to`, k of BLEND.STEPS along (null, 0: none)
//                 { t: "hub", on, props?, crew? } this page shows the island and is visible (host candidates); `props`: it reads prop
//                                                frames; `crew`: it follows the host's crew (`?islandworld=0`), and gets the NPC frames
//                 { t: "here" }                  this page means to stay, though it may have nothing else to say (IDLE_MS)
//                 { t: "feed", k }               this page's copy of shared reading `k` has grown old (room-feeds.js)
//                 { t: "outlook", i, mode }     claim a lounge chair to sit or drag, or drop the claim
//                 { t: "prop", k, a }            a follower's round, blow or poke at a loose prop, for the host
//                 { t: "visible", on }           this page is visible (Block Frenzy's host candidates, block.js)
//                 { t: "mute", on }              this page muted its own microphone, for everyone's roster
//                 { t: "call", on }              this page is in a hosted chat's voice, its island voice paused (call-v1)
//                                                room keeps its seat while it is away and others beam it out
//                 { t: "hp", v, ko }             the driven body's health (normalized 0-100) and knockout flag
//                 pose.g                         optional gorilla locomotion: [flags, speed, stride, climb, side, swim]
//                 pose.gx                        optional, with g, the new gorilla body's climbing and dragging, whole
//                                                numbers: [rise into a climb walking up to a wall (0-100), lean into
//                                                the rock (0-30 degrees), the haul over a top (0-100, -1 none), the
//                                                top over the feet (cm, -400 to 400), 1 + the throw (0-100) while
//                                                dragging an Ooga (0 not)]; a page sending none, or anything else, has
//                                                none, and an older page ignores it (GORILLA_EXTRA)
//                 pose.j                         optional jetpack request: 1 while an Ooga wears one, plus its
//                                                flame's power (0-3) times 2; absent is none
//                 pose.w                         optional weapons, for drawing only: the one in an Ooga's hand (1 its
//                                                primary, 2 the gun), 4 while aiming, plus the gun's rounds (0-31) times 8
//                 pose.sg                        optional signature, for drawing only (crew.js `signatureFlags`, 0-255):
//                                                the colourway worn or the form powered up (1), a count of mask
//                                                puffs (0-63) times 2, and a foot rocket burning (128); absent is 0
//                 { t: "shot", a }               a banana the driven Ooga fired: [from x, y, z, to x, y, z]
//                 { t: "swing" }                 the driven Ooga's melee strike
//                 { t: "duel", op, to?, kind?, hit? }  a duel (duel-rules.js, duel.js): `challenge` (`hit` true when made by
//                                                landing a blow), `accept` or `decline` player `to`, `cancel` this page's
//                                                challenge, `forfeit`, or a `hit` of `kind`
//                 { t: "chat", text, clientId? }            a line for Ooga Chat (see Chat below)
//                 { t: "pm", op, to, d?, n? }   a private conversation with player `to` (see Private below): `invite`,
//                                               `accept`, `decline`, `block`, `end`, or `data` with a sealed frame `d`
//                 { t: "studio", action, playback?, commandId?, ... }  a DSB Studio seat or host command; transport
//                                checks `playback` against the state's playbackRevision
//                                (`parseStudioCommand` in studio-policy.js; see docs/dsb-studio-session.md)
//                 { t: "react", e }              an emoji over the driven body for a moment (see Reactions below)
//                 { t: "hand", on, tone?, e? }   the persistent slot up or down; e omitted/empty means the hand in tone 0 to 5
//                 { t: "link", to, on }          ask player `to` for a voice link, or take this player's ask back (see Voice links below)
//                 { t: "link-all" }              link with everyone here who has asked this player, or with nobody waiting take back all its asks
//                 { t: "chalk", v, k, ... }     the EntropyLab chalkboard: `take` or `drop` the board, or an edit by
//                                                whoever holds it, on board layout `v` (chalk-board.js VERSION) and the
//                                                board numbered `b`, the `n` of the last one sent to this page (see
//                                                CHALK_HZ below)
//                 { t: "wallet", k, u, ... }   DSB Land: one of the driven Ooga's free hardware wallets taken, set
//                                                down, picked up, thrown or blown (see WALLET_CAP below)
//                 binary                         the NPC host's frame of every Ooga's pose, relayed as is (HALLOWEEN: one
//                                                led by GHOST_MAGIC, from a page loaded before the ghost hunt ran on
//                                                the server, game-host.js, is dropped)
// Room → client:  welcome { you, players, tickHz, now, loopEpoch, connectionToken }, join { p }, leave { id, reason },
//                 body { id, name }, state { now, ps: [id, x, y, z, yaw, ...], gs?, js? }, kick { reason },
//                 state.gs                       gorilla locomotion in [id, ...g] runs; welcome/join carry g too
//                 state.gxs                      the same for gx in [id, ...gx] runs; welcome/join carry gx too
//                 state.js                       [id, j] pairs for every player with a jetpack; anyone else in ps has
//                                                none; welcome/join carry j too
//                 outlook { seat } or { refused }  chair update for everyone or refused index for the requester
//                 state.ws                       [id, w] pairs for every player holding a weapon, the same way
//                 shot { id, a }, swing { id }   another player's shot or strike, to the players in their zone
//                 duel { op, ... }           duels (duel.js): to everyone start { id, a, b, x, z, at, hp, now }, hp { id, hp, by,
//                                            kind } and end { id, winner, loser, reason }; list { duels } after welcome; to
//                                            one page challenged { from, exp, hit? }, challenging { to, exp }, refused { to, reason },
//                                            declined { from }, withdrawn { from }, and end { id: 0, reason: "lost" }
//                 release { name, reason }   the Ooga this socket claimed is not, or no longer, its to drive
//                 host { id, followers, crew } who runs the loose props now (0 for nobody), how many pages follow, and how
//                                            many of them follow its crew too: with none, it sends no NPC frames
//                                            them (a host with none sends nothing); binary NPC frames from them
//                 call { id, on }            a player went into or out of a hosted chat's voice (call-v1); welcome and
//                                            join carry `call: true` on a player who is in one
//                 chat-summary { chat, title, speakers, listeners, app }  a hosted chat's title and counts now: how
//                                            many speak, how many listen, and how many of them are there through
//                                            Ooga Chat's app rather than the island; all zero as it ends
//                                            (chat-summary-v1, room-chat-members.js); welcome carries every chat's as
//                                            `chatSummaries`
//                 vstate { id, voice, muted }  a player's microphone went live or off, or they muted it; welcome
//                                            and join carry the same two fields on every player, and hp and ko
//                 hp { id, v, ko }           a player's driven Ooga's health changed
//                 blend { id, to, k }        a player's crossing changed; welcome and join carry blendTo and blendK
//                 voice { peers, gens }      whom to hear, and each one's publication count (a new count is a
//                                            microphone published again, to be pulled again); in the Studio also
//                                            `listeners`, the other receive sessions there and linked partners'
//                                            anywhere; `ears` elsewhere, how many can hear this page without
//                                            publishing, or hear it without its hearing them; `rail`, at a poker
//                                            table, which of the peers are spectators on the floor round it, and
//                                            `near`, how many people there hear the table; on the
//                                            floor, `table`, which of the peers play at a table stood by or watched,
//                                            and `tables`, the table each of those plays at, in the same order
//                 studio-state { state }     the Studio's host, mode, program anchor, seats and this page's own
//                                            rights; studio-result { action, commandId, ok, error, revision }
//                                            answers a command; studio-mic-revoked: drop the microphone now
//                 chat { id, at, login, name, text }  a line someone said, to everyone, the sender too
//                 chat-ack { clientId }     the sender's line was accepted, including a recognized retry
//                 chat-rejected { clientId?, reason }  refused; rate retries keep the same id
//                 chat-history { messages }  after welcome: the lines the room still holds, oldest first
//                 pm { op, ... }            a private conversation: invite { from }, inviting { to }, open { with },
//                                            declined { from, reason? }, withdrawn { from, reason? } (reason "left"
//                                            when the other page left), closed { from, reason },
//                                            data { from, d }, and to its sender ok { n, to } or refused { to, n?, reason }
//                 chalk-board { marks, editor, n, from?, open? }  after welcome: the chalkboard as the room holds it, and who holds it
//                 chalk-lock { id, from? }   who holds the chalkboard now (0 for nobody), to everyone
//                 chalk { id, k, ... }       the holder's edit, to everyone else; chalk-refused { why, name? } to a
//                                            page whose take was refused (`away`, `busy` with the holder's name)
//                 wallet { k, w }            another player's wallet event, to their zone: `w` is the wallet as
//                                            [id, u, look, state, x, y, z, vx, vy, vz, at, end], state "c" carried,
//                                            "d" set down or "f" thrown, at and end on the room's clock;
//                                            wallet { k: "blast", id, u } their wallets that went off together.
//                                            wallets { list } on entering a DSB zone: the live wallets there, each a w
//                 react { id, e }            player `id` reacted with emoji `e`, to the players in their zone
//                 hand { id, on, tone, e }   player `id` toggled or changed their slot; welcome and join carry `hand`
//                                            `handTone` and `handEmoji`. To the sender alone: a change it was refused
//                 links { wants, linked, incoming?, refused?, all?, n? }  own asks, mutual links and (game only) unanswered
//                                            asks from others, after welcome and on change. Missing incoming means none.
//                                            `refused: "full"` when an ask did not fit;
//                                            in answer to link-all, `all` ("linked", "unlinked" or "none") and how many it changed, `n`
// Zones: `<group>` or `<group>.<place>`. Voice is shared within a group; who is shown is matched on the whole
// name, since a place inside a group can have coordinates of its own. The exception is the main world, every zone the
// island scene reports (`BLEND.WORLD`): its players are all shown to each other (`seenTogether`) and its voice goes by
// height, not zone (voice-blend.js). `none` is nowhere, between scenes; it shares voice with nobody.
// Chat: one conversation for the whole island. The room names the speaker from the session (`login`, and
// `name`, their display name), never from the frame, keeps the last CHAT_KEEP lines in memory alone (never
// storage: a room that sleeps, restarts or is redeployed has forgotten them) and hands them to each socket
// that joins. A line is CHAT_MAX UTF-16 units at most under the shared chat policy. A chat frame gets its own size
// limit: one that starts with CHAT_PREFIX, as the page sends it, may run to CHAT_FRAME_MAX and is ignored past
// it, so a long line is dropped rather than closing the socket. Only a validated camera suffix may extend a pose.
// Private (#188): two players agree to talk (an invite, then its accept) and the room relays each `data` frame from
// one to the other while both still hold the conversation, answering `ok` once it went. A frame is base64 the room
// cannot read, sealed and opened with a one-time pad the two swapped outside Ooga (src/js/one-time-pad.js); it is
// never kept, stored or logged. One conversation at a time and PM_INVITES invites out at most. Blocks (PM_BLOCKS ids)
// and the rate limits stay with the account across its reconnects while the room is awake, as chat's do. The
// conversation ends when either page leaves. A pm frame may run to CHAT_FRAME_MAX as a chat frame does, with
// PM_DATA_MAX characters of frame.
// Reactions: a room that takes them lists REACT_FEATURE in welcome's `features`. A reaction is one emoji the shared
// policy accepts (reaction-policy.js over emoji-data.js: plain or in a skin tone, never text), taken from a player
// driving a body and relayed as `react { id, e }` to the other players in its zone, never kept. The raised hand is a
// flag on the player's record, in its attachment and every view, sent to everyone on a change only. Both spend one
// per-record bucket of REACT_HZ a second bursting to REACT_BURST (the page mirrors it, a little short); over it a
// reaction is dropped without a word, and a hand change is refused with the sender's own `hand { id, on, tone }` as
// the room holds it, so the sender's page puts it back. HAND_EMOJI_FEATURE allows the same slot to carry `e`, one
// policy-valid emoji, or "" for the original hand. Old pages omit it and still see the hand; old rooms never receive it.
// Voice links: a room that keeps them lists LINK_FEATURE in welcome's `features`. Each player holds a set of asks by
// account id. Mutual asks outlive a move between rooms. `voicePeers` can carry a link only within one presence
// room, through the doors of the private suites in it too, locked or not. Only the two participants see a request.
// Breaking a link withdraws the breaker's ask and leaves the other's visible as an incoming request.
// The sender can cancel it. `link-all` answers every ask waiting on the sender from a player in the room or, with none
// waiting, takes back all of the sender's asks. The asks go to the room's storage (`voiceLinks`, LINK_WANTS an account,
// LINK_ACCOUNTS accounts by default, paged on partitioned staging) on each change and last until taken back or the account is deleted
// (`forgetVoiceLinks`). A Studio audience member still loses their microphone there: a link carries voices, it grants
// no microphone.
// "ping" answers "pong" without waking the room (setWebSocketAutoResponse).

export const TICK_HZ = 15;
export const MOVE_HZ = 20;
export const MAX_PLAYERS = 32;
// The most tables a spectator on the Ember Den's floor hears at once (`poker-voice`'s `near`): tables stand 15 m apart in
// a column and 22 m across, so from anywhere at most two are in reach, and a third covers a blackjack table beside them.
export const POKER_NEAR_MAX = 3;
export const MESSAGE_MAX = 256;
// A loaded avatar can use the full pose budget. Only allow the exact additional
// bounded camera array, never spare padding, a repeated type or another payload.
const CAMERA_MAX = 84, POSE_PREFIX = '{"t":"pose",';
// The sweep only catches half-open sockets (a clean disconnect closes at once), and every alarm wakes the
// room, so it runs once a minute; three missed 10 s pings make a socket stale.
export const STALE_MS = 90000;
export const SWEEP_MS = 60000;
// A page says it means to stay (`here`, net.js) every few minutes while its own idle rules keep it in the room. One that
// has said nothing at all for this long is put out as stale at the sweep: pings alone never hold one of the room's places.
export const IDLE_MS = 15 * 60000;
// With only Ooga Chat's Commons members connected (no island players), whose sweep checks only a dead socket, a ban and
// the hourly re-authentication, it runs every four minutes: one idle chat tab no longer wakes the room every minute.
// Kept under the Inspector's STALE_MS and RECENT_MS (five minutes), since the room's report rides its sweep.
export const MEMBER_SWEEP_MS = 240000;
// Voice cleanup the SFU keeps refusing is given up after an hour, so a room nobody is in stops waking for it.
export const CLEANUP_MS = 3600000;
// Generous bounds around the hub: jetpack flight reaches about 140 out and 72 up, falls end at -120. Across the plane they
// reach 360 because the Ember Den's floating chapel island stands out to about 333 m from the room's middle.
export const BOUND_XZ = 360;
export const BOUND_Y_MIN = -130;
export const BOUND_Y_MAX = 100;
export const BODY_NAME = /^(?:gorilla:)?[A-Za-z0-9_.-]{1,40}$/;
export const bodyName = (body) => typeof body === "string" && body.startsWith("gorilla:") ? body.slice(8) : body;
export const ZONE_NAME = /^[a-z0-9-]{1,24}(\.[a-z0-9-]{1,16})?$/;
export const OUTSIDE = "outside";
export const NOWHERE = "none";
// Health reports: a fight sends a few a second at most; at full health nothing is sent.
export const HP_HZ = 4;
// Voice across a crossing (#392, src/js/voice-blend.js): a page sends its step along one a few times a second at most.
export const BLEND = globalThis.BL.voiceBlend;
export const BLEND_HZ = 8;
// Close codes: 4000 follows a `kick` (replaced, stale, full, flood); 4400 is a message the room cannot read; 1011 is a message
// whose handling threw, which ends that socket alone and leaves the page free to reconnect.
export const CLOSE_KICK = 4000;
export const CLOSE_ERROR = 1011;
// A page that closes its own socket to come straight back (net.js: a heartbeat or a network change) says so with 4001.
// That, or a socket lost without a close frame (1006: a network blip, an edge restart), holds the player's record
// HOLD_MS, standing and heard as they were, for the same page to take back with the `resume` key its welcome gave, so
// nobody else sees them leave and come back. A clean close (1000, 1001) is a leave, at once.
export const CLOSE_RECONNECT = 4001;
export const HOLD_MS = 10000;
// NPC frames: the host sends about 4 a second, only while a page follows; a frame of every Ooga's pose is a few kilobytes.
// Up to 128 bundled Oogas (112 floats each), plus the bounded event tail.
// The former 16 KiB cap could not carry the org-wide roster after reconciliation.
export const NPC_FRAME_MAX = 128 * 112 * 4 + 131072;
export const NPC_HZ = 20;
// The island's loose props (src/js/prop-sync.js): the same host's frames of the props that move, by their magic word,
// at most 64 bodies of 14 bytes after a 10-byte header and about 15 a second, relayed to the pages that asked for
// them (`hub`'s `props`); and a follower's own round ("s"), blow ("b"), poke ("k") or reset ("r") at one, or its asking
// for a frame of everything ("f"), six numbers, relayed to the host alone as { t: "prop", k, a }.
export const PROP_MAGIC = 0x31504f52;
export const PROP_FEATURE = "props-v1";
export const PROP_FRAME_MAX = 10 + 64 * 14;
export const PROP_HZ = 20;
export const PROP_KINDS = new Set(["s", "b", "k", "r", "f"]);
export const PROP_RANGE = 4096;
// A pose's fields are saved to its socket's attachment at most this often (room.js): every pose re-serialized the whole
// attachment, the room's largest cost per inbound message. A woken room may find a player up to this far behind.
export const POSE_SAVE_MS = 1000;
export const CLOSE_PROTOCOL = 4400;
export const CHAT_MAX = globalThis.BL.chatPolicy.MAX;
export const CHAT_FEATURE = globalThis.BL.chatPolicy.FEATURE;
export const CHAT_KEEP = 100;
// Accepted retry ids survive reconnects while this room instance holds them; oldest ids expire at the cap.
export const CHAT_RETRY_KEEP = CHAT_KEEP * MAX_PLAYERS;
// About one line a second per player, three in a burst.
export const CHAT_HZ = 1;
export const CHAT_BURST = 3;
// Active accounts plus bounded reconnect debt, held only while the room is awake.
export const CHAT_BUCKET_KEEP = MAX_PLAYERS * 2;
export const REACT_FEATURE = "react-v1";
export const HAND_EMOJI_FEATURE = "hand-emoji-v1";
export const REACT_HZ = 3;
export const REACT_BURST = 6;
// The page sends `{"t":"chat","text":…}` with its text already sanitized, under MESSAGE_MAX; the margin is
// for a page that sends it raw (every character escaped as \uXXXX is six).
export const CHAT_PREFIX = '{"t":"chat",';
export const CHAT_FRAME_MAX = 1024;
// Private conversations (see Private above).
export const PM_FEATURE = "pm-v1";
export const PM_PREFIX = '{"t":"pm",';
// The page's largest frame: a 29-byte header, a 480-byte body (a 4-byte line number and the line) and a 32-byte tag,
// 541 bytes, is 724 base64 characters.
export const PM_DATA_MAX = 724;
export const PM_HZ = 2;
export const PM_BURST = 6;
export const PM_INVITE_HZ = 0.2;
export const PM_INVITE_BURST = 3;
// Accept, decline, block and end: a rate of their own, so a flood of them writes nothing past the burst.
export const PM_CONTROL_HZ = 1;
export const PM_CONTROL_BURST = 6;
export const PM_INVITES = 4;
export const PM_BLOCKS = 32;
// Accounts whose blocks and rate limits the room keeps across their reconnects while it is awake, as chat's buckets.
export const PM_ACCOUNT_KEEP = MAX_PLAYERS * 2;
export const LINK_FEATURE = "vlink-v1";
export const LINK_HZ = 2;
export const LINK_BURST = 6;
export const LINK_WANTS = globalThis.BL.chatPolicy.LINK_MAX;
export const LINK_ACCOUNTS = 512;
const PM_OPS = ["invite", "accept", "decline", "block", "end"];
const PM_DATA = /^[A-Za-z0-9+/]+={0,2}$/;
// The Sphere's one exterior doorway is a short, server-leased FIFO. Room door transits are independent
// announcements inside exactly one numbered room. Alarms, rather than timers, expire both while idle.
export const DOOR_ZONE = "sphere";
export const DOOR_ROOM = /^sphere-([0-9])$/;
// Of the Sphere's rooms (0–9) only room 0, the Conference Room, has a lock (src/js/timechain-rooms.js `lockable`).
export const LOCKABLE_ROOMS = [0];
const sphereRoom = (room) => Number.isInteger(room) && room >= 0 && room <= 9;
export const DOOR_CYCLE = /^[A-Za-z0-9_-]{1,64}$/;
export const DOOR_GRANT_MS = 5000;
export const DOOR_TRANSIT_MS = 12000;
export const DOOR_PASS_MS = 8000;
export const DOOR_HZ = 4;
export const DOOR_BURST = 6;
// A numbered room can be locked from inside with a 4-digit PIN (ROOM_LOCK_FEATURE in welcome's `features`). A right PIN
// from outside, or a socket dropped inside, holds the way in for PIN_PASS_MS. A socket gets PIN_TRIES wrong tries before
// it waits PIN_WAIT_MS, so a PIN cannot be walked through at the door's rate.
export const ROOM_LOCK_FEATURE = "room-lock-v1";
export const ROOM_PIN = /^[0-9]{4}$/;
export const PIN_PASS_MS = 60000;
export const PIN_TRIES = 5;
export const PIN_WAIT_MS = 60000;
// An Ooga's dance number (the Block Party's, src/js/timechain-party-dance.js: 0 standing still, 1 to 9 a move each),
// 0 to DANCE_MAX, on its pose as `d` from pages the welcome's DANCE_FEATURE tells to send it; relayed as `ds`, drawing
// only.
export const DANCE_FEATURE = "dance-v1";
export const DANCE_MAX = 9;
// pose.gx, the new gorilla body's climbing and dragging: each place's least and most (see the header).
export const GORILLA_EXTRA = Object.freeze([[0, 100], [0, 30], [-1, 100], [-400, 400], [0, 101]].map(Object.freeze));
// A driven Ooga's own shots and strikes, relayed for drawing only (nothing is hit and nothing is kept): a burst is
// three bananas 0.09 s apart, every 0.44 s at most, and a shot never flies past SHOT_RANGE.
export const SHOT_HZ = 12;
export const SHOT_BURST = 6;
export const SHOT_RANGE = 120;
export const SWING_HZ = 4;
export const SWING_BURST = 4;
// The frames that change who sees and hears whom, each fanned out to the whole room: well over anything a page sends,
// and low enough that one account cannot saturate the island's only room.
export const CONTROL_FRAMES = new Set(["interior", "lift", "gallery-lift", "site-roster-resync", "suite", "hub", "visible", "zone", "poker-voice", "mute", "call", "body", "audience-view", "audience-resync"]);
// A page in a hosted chat's voice (docs/ooga-chat-hosts.md) says so, and its Ooga carries the mark on every page.
export const CALL_FEATURE = "call-v1";
export const callOn = (env) => bridgeFeatures(env || {}).chats;
export const callFeatures = (env) => callOn(env) ? [CALL_FEATURE] : [];
export const CONTROL_HZ = 8;
export const CONTROL_BURST = 20;
// Chalkboard: the EntropyLab board on the island, kept for good. One page at a time holds it, and only while its
// Ooga stands at the board in the island's `outside` zone (chalk-board.js `near`, against the last pose it sent);
// moving off, changing zone or body, or leaving lets it go. A holder silent for CHALK_IDLE_MS can be taken over by the
// next Ooga to ask, so nobody holds it for good, with no timer. Edits arrive batched (a line's points, typed
// characters) at most CHALK_HZ a second. An edit over the rate is dropped unanswered; one that does not apply, or one
// from a holder whose earlier edits were dropped, sends the holder the board as the room has it instead (CHALK_TELL_MS),
// and so does letting go after a drop. The board goes to storage at most every CHALK_SAVE_MS while someone writes, at
// once on a wipe, and when the holder lets go, never for each point.
export const CHALK_HZ = 30;
export const CHALK_BURST = 30;
export const CHALK_IDLE_MS = 60000;
export const CHALK_SAVE_MS = 5000;
// A board sent back to correct a page (an edit that did not apply, or one from a page without the board) reaches that
// page at most once every CHALK_TELL_MS, so no stream of edit frames makes the room send a full board for each.
export const CHALK_TELL_MS = 2000;
export const CHALK = globalThis.BL.chalkBoard;
export const CHALK_FEATURE = CHALK.FEATURE;
// DSB Land's free hardware wallets (wallet-bombs.js): every page runs its own visitor's devices, and the room passes
// their events to the pages in the same zone, keeping each player's live ones (WALLET_CAP at most) for whoever joins
// or walks into that zone later. A device is `u` (1-65535, the page's own number for it), its look `l`, and with
// every event the owner's seconds left on its fuse `f`, which the room turns into `end` on its own clock, so every
// page counts it down together. `take` (carried), `down` at x, y, z, `up` (carried again), `throw` from x, y, z at
// vx, vy, vz, and `blast` (the owner's devices that went off together, `u` a list). Nothing is hit or kept past a
// device's end; drawing only.
export const WALLET_CAP = 8;
export const WALLET_HZ = 8;
export const WALLET_BURST = 8;
export const WALLET_FUSE_MAX = 60;
const walletId = (u) => Number.isInteger(u) && u >= 1 && u <= 65535;
// HALLOWEEN: the arcade's ghost arena (zone `ghost-arena`, Ghost Hunter's Arena, a voice region of its own (#422)
// whether a hunt runs or not; `arcade-hunt` and `arcade.arena` from pages loaded before #422) and its hallway, both
// halves (`arcade.haunt` toward the hall, `ghost-arena.haunt` toward the arena). Its hunt runs on the server
// (game-host.js, games/ghost-hunt.js), which pages there follow over their own socket; the room only hands a shot fired
// in the arena to the hallway's pages too, so a spectator sees and hears the hunt through the fence. A binary frame
// led by GHOST_MAGIC ("GHST") is a page from before that still sending its hunt as a host: dropped.
export const GHOST_ARENA_ZONES = ["ghost-arena", "arcade-hunt", "arcade.arena"];
export const GHOST_WATCH_ZONES = [...GHOST_ARENA_ZONES, "arcade.haunt", "ghost-arena.haunt"];
export const inGhostArena = (p) => GHOST_ARENA_ZONES.includes(p.zone);
export const watchesGhost = (p) => GHOST_WATCH_ZONES.includes(p.zone);
export const GHOST_MAGIC = 0x54534847;
// Compatibility name: invalid chat is refused, never stripped or truncated. Same policy as the page.
export const sanitizeChat = (text) => globalThis.BL.chatPolicy.error(text) ? "" : globalThis.BL.chatPolicy.text(text);

const finite = (v) => typeof v === "number" && Number.isFinite(v);
const round = (v) => Math.round(v * 1000) / 1000;
// pose.v: centiradian head/aim angles, ownership/action flags and millisecond animation phases, then the body's own
// pose (its gait, the peek's lean, a close walk's step sideways and back, the shoulder's turn, how far onto a ladder),
// each between its low and high. A page from before the body's pose sends the first VISUAL_BODY numbers alone.
export const VISUAL_LOWS = [-157, -157, -314, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -50, -100, 0, -157, 0];
export const VISUAL_LIMITS = [157, 157, 314, 16383, 240, 1200, 560, 440, 320, 1240, 100, 750, 1300, 280, 2000, 31, 31, 2628, 50, 100, 1, 157, 100];
export const VISUAL_BODY = 17;
export const validVisual = (v) => Array.isArray(v) && (v.length === VISUAL_LIMITS.length || v.length === VISUAL_BODY)
  && v.every((n, i) => Number.isInteger(n) && n >= VISUAL_LOWS[i] && n <= VISUAL_LIMITS[i]);

// pose.r: no rest (0), or seat, phase (entry/rest/exit), progress byte and the body's
// signed quaternion xyz at 1/1000; nonnegative w is reconstructed by the renderer.
// Seat 0 is the hammock. Seats 1 to BEDS_MAX are the headquarters beds: phase lying down or at rest, then the side
// lain on (0 left, 1 stomach, 2 back, 3 right) and three zeros.
export const BEDS_MAX = 101;
export const validRest = r => r === 0 || Array.isArray(r) && r.length === 6 && r.every(Number.isInteger) && (r[0] === 0 ? validHammock(r)
  : r[0] >= 1 && r[0] <= BEDS_MAX && (r[1] === 1 || r[1] === 2) && r[2] >= 0 && r[2] <= 3 && r[3] === 0 && r[4] === 0 && r[5] === 0);
const validHammock = r => r[1] >= 1 && r[1] <= 3 && r[2] >= 0 && r[2] <= 255
  && Math.abs(r[3]) <= 1000 && Math.abs(r[4]) <= 1000 && Math.abs(r[5]) <= 1000
  && r[3] ** 2 + r[4] ** 2 + r[5] ** 2 <= 1002001;

/** A parsed client message, `null` for one to ignore, or `false` for one that should close the socket. */
export const parseClientMessage = (text) => {
  if (typeof text !== "string") return false;
  const extendedPose = text.length > MESSAGE_MAX && text.startsWith(POSE_PREFIX);
  if (extendedPose) {
    if (text.length > MESSAGE_MAX + CAMERA_MAX) return false;
  } else if (text.length > MESSAGE_MAX) {
    if (!text.startsWith(CHAT_PREFIX) && !text.startsWith(PM_PREFIX) && !text.startsWith('{"t":"bedroom","op":"say",')) return false;
    if (text.length > CHAT_FRAME_MAX) return null;
  }
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    return false;
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return false;
  if (extendedPose) {
    if (msg.t !== "pose" || !broadcastWire.valid(msg.bc)) return false;
    const suffix = ',"bc":[' + msg.bc.join(",") + ']}';
    if (!text.endsWith(suffix) || text.length - suffix.length + 1 > MESSAGE_MAX) return false;
  } else if (text.length > MESSAGE_MAX && msg.t !== "chat" && msg.t !== "pm" &&
      !(msg.t === "bedroom" && msg.op === "say")) return false;
  if (msg.t === "site-roster-resync") return { t: msg.t };
  if (msg.t === "cabinet") {
    const seat = CABINETS.get(msg.id);
    if (!seat || (msg.op !== "take" && msg.op !== "leave") || !Number.isSafeInteger(msg.q) || msg.q <= 0) return null;
    // A seat in the island's cave names the spot it stands at; a hall cabinet's is its own.
    if (!seat.outdoor) return { t: "cabinet", op: msg.op, id: msg.id, q: msg.q };
    return Number.isInteger(msg.slot) && CABINETS.slot(msg.slot) ? { t: "cabinet", op: msg.op, id: msg.id, q: msg.q, slot: msg.slot } : null;
  }
  if (msg.t === "action-reply") return typeof msg.batch === "string" && /^[a-f0-9-]{36}$/.test(msg.batch) &&
    (msg.op === "ack" || msg.op === "grab" || msg.op === "release") ? { t: msg.t, batch: msg.batch, op: msg.op } : null;
  if (msg.t === "tess-guide") return tessQueue.parse(msg);
  // Ooga Chat's panel (#665, room-audience.js): a zone to see, or a fresh snapshot of it.
  if (msg.t === "audience-view" || msg.t === "audience-resync") return audienceRoom.parse(msg);
  // Ooga Chat's outdoor handshake (#667): `enter` and `leave`, an epoch each.
  if (msg.t === "outdoor") return audienceRoom.parseOutdoor(msg);
  if (msg.t === "hockey") return HOCKEY.parse(msg);
  if (msg.t === "bf") return BLOCK.parse(msg);
  if (msg.t === "interior") {
    if (Array.isArray(msg.npc)) return msg.npc.length <= roomKeys.length && msg.npc.every(id => Number.isInteger(id) && id > 0 && id <= BEDS_MAX)
      ? { t: msg.t, npc: msg.npc, ...(Number.isSafeInteger(msg.beds) ? { beds: msg.beds } : {}) } : null;
    const { t, key, revision, seq, i, slot, version, on } = msg;
    if (typeof key !== "string" || key.length > 40) return null;
    if (i === -2) return { t, key, i };
    if (typeof revision !== "string" || !/^[a-f0-9]{64}$/.test(revision) || !Number.isSafeInteger(seq) || seq < 1
      || !Number.isInteger(i) || i < -1 || i > 21 || !Number.isInteger(slot) || slot < 0 || slot > 2
      || !Number.isSafeInteger(version) || version < 0 || typeof on !== "boolean") return null;
    return { t, key, revision, seq, i, slot, version, on };
  }
  if (msg.t === "laptop") return parseLaptop(msg);
  if (msg.t === "outlook") return outlook.parse(msg);
  if (msg.t === "lighting") {
    const { watch, key, revision, index, on, version } = msg;
    if (!Number.isSafeInteger(watch) || watch <= 0) return null;
    if (index === undefined) return typeof key === "string" && key.length <= 64 &&
      typeof revision === "string" && /^[0-9a-f]{64}$/.test(revision) ? { t: "lighting", watch, key, revision } : null;
    return Number.isInteger(index) && index >= 0 && index <= 3 && typeof on === "boolean" &&
      Number.isSafeInteger(version) && version >= 0 ? { t: "lighting", watch, index, on, version } : null;
  }
  if (msg.t === "chair-invite") {
    const { to, table, seat, friend, min } = msg;
    if (!Number.isSafeInteger(to) || to <= 0 || !Number.isInteger(table) || table < 0 || table >= 9 ||
        !Number.isInteger(seat) || seat < 0 || seat >= 7 || !(table < 7 ? [10, 20, 50, 100] : [500, 1000, 2500, 5000]).includes(min) ||
        typeof friend !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(friend)) return null;
    return { t: msg.t, to, table, seat, friend, min };
  }
  if (msg.t === "duel") return DUEL.parse(msg);
  if (msg.t === "studio") return parseStudioCommand(msg);
  if (msg.t === "pose") {
    const { x, y, z, yaw } = msg;
    if (!finite(x) || !finite(y) || !finite(z) || !finite(yaw)) return null;
    if (Math.abs(x) > BOUND_XZ || Math.abs(z) > BOUND_XZ || y < BOUND_Y_MIN || y > BOUND_Y_MAX) return null;
    const pose = { t: "pose", x: round(x), y: round(y), z: round(z), yaw: round(Math.atan2(Math.sin(yaw), Math.cos(yaw))) };
    if (typeof msg.landmark === "string" && /^(?:[a-z]{3,10}|leave-(?:sphere|rainforest|bifrost|repos|hq))$/.test(msg.landmark)) pose.landmark = msg.landmark;
    // Presentation only. The player's feet still govern every interaction.
    if (msg.pet !== undefined) {
      const a = msg.pet;
      if (!Array.isArray(a) || a.length !== 5 || !a.every(finite)
        || Math.abs(a[0]) > BOUND_XZ || Math.abs(a[2]) > BOUND_XZ || a[1] < BOUND_Y_MIN || a[1] > BOUND_Y_MAX
        || Math.abs(a[3]) > 3.142 || Math.abs(a[4]) > 1.571) return null;
      pose.pet = a.map(round);
    }
    if (msg.g !== undefined) {
      const g = msg.g;
      // Bits: airborne, biped, climbing, running, lab stance, office stance, sleeping. These
      // are visual locomotion only; no client may transmit a captive or hit here.
      if (!Array.isArray(g) || g.length !== 6 || !g.every(finite) || !Number.isInteger(g[0]) || g[0] < 0 || g[0] > 127) return null;
      pose.g = [g[0], round(Math.max(-20, Math.min(20, g[1]))), round(Math.max(-1e6, Math.min(1e6, g[2]))),
        round(Math.max(-1, Math.min(1, g[3]))), round(Math.max(-1, Math.min(1, g[4]))), round(Math.max(0, Math.min(1, g[5])))];
      // The new body's extra: bounded whole numbers, or dropped without dropping the pose, so a later page's longer
      // list never costs it its locomotion.
      const gx = msg.gx;
      if (Array.isArray(gx) && gx.length === GORILLA_EXTRA.length && gx.every(Number.isInteger))
        pose.gx = gx.map((v, i) => Math.max(GORILLA_EXTRA[i][0], Math.min(GORILLA_EXTRA[i][1], v)));
    }
    if (msg.j !== undefined) {
      if (!Number.isInteger(msg.j) || msg.j < 0 || msg.j > 7) return null;
      if (msg.j) pose.j = msg.j;
    }
    if (msg.f !== undefined) {
      if (!Number.isInteger(msg.f) || msg.f < 0 || msg.f > 100) return null;
      if (pose.j && msg.f < 100) pose.f = msg.f;
    }
    if (msg.w !== undefined) {
      if (!Number.isInteger(msg.w) || msg.w < 0 || msg.w > 255) return null;
      if (msg.w) pose.w = msg.w;
    }
    if (msg.v !== undefined) {
      if (!validVisual(msg.v)) return null;
      pose.v = msg.v;
    }
    if (msg.r !== undefined) {
      if (!validRest(msg.r)) return null;
      pose.r = msg.r;
    }
    if (msg.d !== undefined) {
      if (!Number.isInteger(msg.d) || msg.d < 0 || msg.d > DANCE_MAX) return null;
      pose.d = msg.d;
    }
    if (msg.sg !== undefined) {
      if (!Number.isInteger(msg.sg) || msg.sg < 0 || msg.sg > 255) return null;
      if (msg.sg) pose.sg = msg.sg;
    }
    if (broadcastWire.valid(msg.bc)) pose.bc = msg.bc;
    return pose;
  }
  if (msg.t === "body") {
    if (msg.name === null) return { t: "body", name: null };
    return typeof msg.name === "string" && BODY_NAME.test(msg.name) ? { t: "body", name: msg.name } : null;
  }
  if (msg.t === "here") return { t: "here" };
  // A shared reading this page's copy of has grown old (room-feeds.js).
  if (msg.t === "feed") return roomFeeds.parse(msg);
  if (msg.t === "hub") {
    // Older tabs can still send the roster digest. Validate and discard it.
    if (typeof msg.on !== "boolean" || msg.roster !== undefined && (typeof msg.roster !== "string" || !/^[a-f0-9]{64}$/.test(msg.roster))) return null;
    return { t: "hub", on: msg.on, ...(msg.props === true ? { props: true } : {}), ...(msg.crew === true ? { crew: true } : {}) };
  }
  if (msg.t === "gallery-lift") {
    const { car, to, start } = msg;
    if (car === undefined && to === undefined && start === undefined) return msg.service === true ? { t: msg.t, service: true } : { t: msg.t };
    if ((car !== 0 && car !== 1) || (to !== 0 && to !== 1 && to !== 2) || !Number.isSafeInteger(start) || start < 0) return null;
    if (msg.service === true) return null;
    return { t: msg.t, car, to, start };
  }
  if(msg.t==="lift"){
    if(msg.exit!==undefined)return Number.isSafeInteger(msg.exit) && msg.exit>=0?{t:"lift",exit:msg.exit}:null;
    if(msg.floor!==0 && msg.floor!==rollers.HEIGHT)return null;
    if(msg.check===true)return msg.floor===0?{t:"lift",floor:0,check:true}:null;
    return {t:"lift",floor:msg.floor};
  }
  if (msg.t === "bedroom") {
    const { op, key, on, token } = msg;
    if (op === "pause" || op === "auto") return typeof on === "boolean" ? { t: msg.t, op, on } : null;
    if (op === "say") {
      if (typeof token !== "string" || token.length !== 36 || typeof msg.text !== "string") return null;
      const line = sanitizeChat(msg.text);
      return line && line.length <= CHAT_MAX ? { t: msg.t, op, token, text: line } : null;
    }
    if (!["locked", "dnd", "suspend", "away", "held", "pane"].includes(op) ||
        typeof key !== "string" || key.length > 48 || typeof on !== "boolean") return null;
    return { t: msg.t, op, key, on };
  }
  if (msg.t === "suite")return pokerSuites.parse(msg);
  if (msg.t === "treasury") return Number.isInteger(msg.index) && msg.index>=0 && msg.index<TREASURY.stations.length ? {t:msg.t,index:msg.index} : null;
  if (msg.t === "prop") return PROP_KINDS.has(msg.k) && Array.isArray(msg.a) && msg.a.length === 6 && msg.a.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= PROP_RANGE) ? { t: "prop", k: msg.k, a: msg.a } : null;
  if (msg.t === "visible") return typeof msg.on === "boolean" ? { t: "visible", on: msg.on } : null;
  if (msg.t === "mute") return typeof msg.on === "boolean" ? { t: "mute", on: msg.on } : null;
  if (msg.t === "call") return typeof msg.on === "boolean" ? { t: "call", on: msg.on } : null;
  if (msg.t === "hp") return finite(msg.v) && typeof msg.ko === "boolean" ? { t: "hp", v: Math.max(0, Math.min(100, Math.round(msg.v))), ko: msg.ko } : null;
  if (msg.t === "zone") return typeof msg.name === "string" && ZONE_NAME.test(msg.name) ? { t: "zone", name: msg.name } : null;
  if (msg.t === "blend") return msg.to === null && msg.k === 0 ? { t: "blend", to: null, k: 0 }
    : typeof msg.to === "string" && ZONE_NAME.test(msg.to) && !msg.to.includes(".") && Number.isInteger(msg.k) && msg.k > 0 && msg.k <= BLEND.STEPS ? { t: "blend", to: msg.to, k: msg.k } : null;
  if (msg.t === "chat") {
    if (typeof msg.text !== "string") return null;
    const line = sanitizeChat(msg.text);
    if (!line || line.length > CHAT_MAX) return null;
    const chat = { t: "chat", text: line };
    if (msg.clientId !== undefined) {
      if (typeof msg.clientId !== "string" || !msg.clientId.length || msg.clientId.length > 64 || /[^\w-]/.test(msg.clientId)) return null;
      chat.clientId = msg.clientId;
    }
    if (msg.suite !== undefined) {
      const { index, generation } = msg.suite || {};
      if (!Number.isInteger(index) || index < 0 || index >= pokerSuites.SUITE_COUNT || !Number.isSafeInteger(generation) || generation < 1) return null;
      chat.suite = { index, generation };
    }
    return chat;
  }
  if (msg.t === "chalk") {
    // A page on an older board layout sends thousandths of a smaller board: none of it is taken.
    if (msg.v !== CHALK.VERSION) return null;
    if (msg.k === "take" || msg.k === "drop") return { t: "chalk", k: msg.k };
    const op = CHALK.parse(msg);
    return op ? { t: "chalk", ...op, ...(Number.isSafeInteger(msg.b) ? { b: msg.b } : {}) } : null;
  }
  if (msg.t === "door") {
    if (msg.op === "ask") return (msg.dir === "in" || msg.dir === "out") && sphereRoom(msg.room)
      ? { t: "door", op: "ask", dir: msg.dir, room: msg.room } : null;
    if (msg.op === "go" || msg.op === "done") return typeof msg.cycle === "string" && DOOR_CYCLE.test(msg.cycle)
      ? { t: "door", op: msg.op, cycle: msg.cycle } : null;
    if (msg.op === "cancel") return { t: "door", op: "cancel" };
    if (msg.op === "pass") return typeof msg.door === "string" && DOOR_ROOM.test(msg.door) && (msg.dir === "in" || msg.dir === "out")
      ? { t: "door", op: "pass", door: msg.door, dir: msg.dir } : null;
    if (msg.op === "lock" || msg.op === "try") return LOCKABLE_ROOMS.includes(msg.room) && typeof msg.pin === "string" && ROOM_PIN.test(msg.pin)
      ? { t: "door", op: msg.op, room: msg.room, pin: msg.pin } : null;
    if (msg.op === "unlock") return LOCKABLE_ROOMS.includes(msg.room) ? { t: "door", op: "unlock", room: msg.room } : null;
    return null;
  }
  if (msg.t === "wallet") {
    const { k, u } = msg;
    if (k === "blast") return Array.isArray(u) && u.length >= 1 && u.length <= 16 && u.every(walletId) ? { t: "wallet", k, u: u.slice() } : null;
    if (!walletId(u) || !finite(msg.f) || msg.f < 0 || msg.f > WALLET_FUSE_MAX) return null;
    const f = round(msg.f);
    if (k === "take") return Number.isInteger(msg.l) && msg.l >= 0 && msg.l < 16 ? { t: "wallet", k, u, l: msg.l, f } : null;
    if (k === "up") return { t: "wallet", k, u, f };
    if (k !== "down" && k !== "throw") return null;
    const { x, y, z } = msg;
    if (!finite(x) || !finite(y) || !finite(z) || Math.abs(x) > BOUND_XZ || Math.abs(z) > BOUND_XZ || y < BOUND_Y_MIN || y > BOUND_Y_MAX) return null;
    if (k === "down") return { t: "wallet", k, u, f, x: round(x), y: round(y), z: round(z) };
    const { vx, vy, vz } = msg;
    if (![vx, vy, vz].every(v => finite(v) && Math.abs(v) <= 20)) return null;
    return { t: "wallet", k, u, f, x: round(x), y: round(y), z: round(z), vx: round(vx), vy: round(vy), vz: round(vz) };
  }
  if (msg.t === "react") return globalThis.BL.reactionPolicy.valid(msg.e) ? { t: "react", e: msg.e } : null;
  if (msg.t === "hand") {
    const tone = msg.tone === undefined ? 0 : msg.tone;
    const e = msg.e === undefined ? "" : msg.e;
    return typeof msg.on === "boolean" && globalThis.BL.reactionPolicy.tone(tone) && (e === "" || globalThis.BL.reactionPolicy.valid(e))
      ? { t: "hand", on: msg.on, tone, e } : null;
  }
  if (msg.t === "link") return Number.isSafeInteger(msg.to) && msg.to > 0 && typeof msg.on === "boolean" ? { t: "link", to: msg.to, on: msg.on } : null;
  if (msg.t === "link-all") return { t: "link-all" };
  if (msg.t === "shot") {
    if (msg.aim !== undefined) {
      const aim = msg.aim;
      if (!Array.isArray(aim) || aim.length !== 2 || !aim.every(finite) ||
          Math.abs(aim[0]) > 3.142 || Math.abs(aim[1]) > 1.571) return null;
      return { t: "shot", aim };
    }
    const a = msg.a;
    if (!Array.isArray(a) || a.length !== 6 || !a.every(finite)) return null;
    for (let i = 0; i < 6; i += 3) {
      if (Math.abs(a[i]) > BOUND_XZ || Math.abs(a[i + 2]) > BOUND_XZ || a[i + 1] < BOUND_Y_MIN || a[i + 1] > BOUND_Y_MAX) return null;
    }
    if (Math.hypot(a[3] - a[0], a[4] - a[1], a[5] - a[2]) > SHOT_RANGE) return null;
    return { t: "shot", a: a.map(round) };
  }
  if (msg.t === "swing") return msg.bash === true ? { t: "swing", bash: true } : { t: "swing" };
  if (msg.t === "pm") {
    const { op, to } = msg;
    if (!Number.isSafeInteger(to) || to <= 0) return null;
    if (op === "data") {
      const { d, n } = msg;
      return typeof d === "string" && d.length <= PM_DATA_MAX && d.length % 4 === 0 && PM_DATA.test(d) && Number.isSafeInteger(n) && n > 0
        ? { t: "pm", op, to, d, n } : null;
    }
    return PM_OPS.includes(op) ? { t: "pm", op, to } : null;
  }
  // After a rejoin, while the inspector is on (INSPECT_FEATURE): why the page's last socket ended, the close code its
  // browser saw (0 when there was none) and how long it was out of the room.
  if (msg.t === "back") return BACK_WHY.includes(msg.why) && Number.isInteger(msg.code) && msg.code >= 0 && msg.code <= 4999 && typeof msg.clean === "boolean"
    && Number.isInteger(msg.down) && msg.down >= 0 && msg.down <= 86400000 ? { t: "back", why: msg.why, code: msg.code, clean: msg.clean, down: msg.down } : null;
  if (msg.t === "poker-voice") {
    const table = (v) => Number.isInteger(v) && v >= 0 && v !== 15 && v < 22;
    if (msg.table !== null) return table(msg.table) ? { t: "poker-voice", table: msg.table } : null;
    // A list of tables in reach, nearest first: kept to the first POKER_NEAR_MAX valid, distinct ones, sorted so the same
    // set always reads the same; one alone stays the single number an older page sends.
    if (Array.isArray(msg.near)) {
      const near = [...new Set(msg.near.filter(table))].slice(0, POKER_NEAR_MAX).sort((a, b) => a - b);
      return near.length > 1 ? { t: "poker-voice", table: null, near } : near.length ? { t: "poker-voice", table: null, near: near[0] } : { t: "poker-voice", table: null };
    }
    return table(msg.near) ? { t: "poker-voice", table: null, near: msg.near } : { t: "poker-voice", table: null };
  }
  return null;
};

/** A token bucket per player: `rate` a second, bursting to `burst`. Mutates and answers whether one is spent. */
export const takeToken = (bucket, rate, now, burst = rate) => {
  bucket.tokens = Math.min(burst, bucket.tokens + (now - bucket.at) * rate / 1000);
  bucket.at = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
};

// A flood. Every kind of message has a rate of its own, and one over it is dropped; a socket sending far more than any
// page does in all is closed, since each message still costs the object its time. A message costs one, and one more for
// each FLOOD_BYTES of it (the crew host's frames are the only long ones). A page sends well under 100 a second at its
// busiest, and FLOOD_BURST holds what a browser queued over a stalled connection. The account may connect to that object
// again after FLOOD_WAIT_MS. One following a game signed out has nothing to say, and gets a tenth.
export const FLOOD_HZ = 150;
export const FLOOD_BURST = 1500;
export const FLOOD_BYTES = 8192;
export const FLOOD_WAIT_MS = 60000;
const FLOODS_KEPT = 256;
/** Whether this message takes `p` past what a page may send. `share`: the part of the allowance `p` has. */
export const flooding = (p, message, now, share = 1) => {
  const burst = FLOOD_BURST * share, b = p.flood || (p.flood = { tokens: burst, at: now });
  b.tokens = Math.min(burst, b.tokens + Math.max(0, now - b.at) * FLOOD_HZ * share / 1000) - 1
    - Math.floor((typeof message === "string" ? message.length : message.byteLength || 0) / FLOOD_BYTES);
  b.at = now;
  return b.tokens < 0;
};
/** Accounts put out for flooding and when each may come back, kept while the object is awake. */
export const floodList = () => {
  const until = new Map();
  // Oldest first, so the ones whose wait is over are all at the front: forgotten at the next look, whoever it is for.
  const forget = (now) => { for (const [id, at] of until) { if (at > now) return; until.delete(id); } };
  return {
    add(id, now) {
      forget(now);
      until.delete(id);
      if (until.size >= FLOODS_KEPT) until.delete(until.keys().next().value);
      until.set(id, now + FLOOD_WAIT_MS);
    },
    has(id, now) {
      forget(now);
      return until.has(id);
    },
    get size() { return until.size; }
  };
};

/** The chat's last `keep` lines in a fixed ring: `push` is constant time, `list` copies them out oldest first. */
export const chatLog = (keep = CHAT_KEEP) => {
  const slots = new Array(keep);
  let start = 0, size = 0;
  return {
    push(line) {
      slots[(start + size) % keep] = line;
      if (size < keep) size++;
      else start = (start + 1) % keep;
    },
    list() {
      const out = new Array(size);
      for (let i = 0; i < size; i++) out[i] = slots[(start + i) % keep];
      return out;
    },
    get size() { return size; },
  };
};

/** Eight spawn slots on a ring round the pile, so arrivals do not stand in one another. */
export const spawnPoint = (slot) => {
  const a = (slot % 8) * Math.PI / 4;
  return { x: round(Math.sin(a) * 3.5), z: round(Math.cos(a) * 3.5), yaw: round(Math.atan2(-Math.sin(a), -Math.cos(a))) };
};

/** The identity the Worker vouched for, read from its headers; null when any part is missing. */
export const playerFromHeaders = (headers) => {
  const id = Number(headers.get("x-player-id"));
  const login = headers.get("x-player-login");
  if (!Number.isSafeInteger(id) || id <= 0 || !login) return null;
  return { id, login, display: headers.get("x-player-display") || login, contributor: headers.get("x-player-contributor") === "1" };
};

// Who may drive which Ooga or companion. `cast` is the character rows the build writes from src/characters/
// (`npm run characters:json`): every Ooga is a contributor's, keyed by handle, owned by its handle and
// its GitHub login alone: a handle that differs from the login is a name, and some other GitHub account
// may hold it. Only owners join the room, and they drive only their own Ooga or gorilla.
// Signed-out local play never claims a room body.
export const castIndex = (cast) => {
  const owners = new Map(), handleOf = new Map();
  const tanks = new Map();
  for (const row of cast) {
    const handle = row.handle.toLowerCase();
    const login = String(row.github_login || row.handle).toLowerCase();
    owners.set(handle, login);
    handleOf.set(login, handle);
    const capacity = row.look?.jetTank;
    if (Number.isFinite(capacity) && capacity > 0 && capacity < 1) tanks.set(handle, capacity);
  }
  return { owners, handleOf, tanks };
};

export const ownedBody = (index, login, contributor = false, id) => {
  if (typeof login !== "string") return null;
  const account = globalThis.BL.accountIdentities.accountForId(id);
  if (account) return index.handleOf.get(account.handle.toLowerCase()) || null;
  const me = login.toLowerCase();
  const own = index.handleOf.get(me);
  if (own && globalThis.BL.accountIdentities.accountForHandle(me)) return null;
  // Only the Worker can vouch for this fallback. Never shadow a curated alias,
  // never grant another visitor an unbundled body, and never mutate the shared cast.
  return own || (contributor && !index.owners.has(me) ? me : null);
};

/** null when `login` owns `body`; otherwise the refusal reason. */
export const claimRefusal = (index, login, body, _players, contributor = false, id) => {
  if (body === null) return null;
  const own = ownedBody(index, login, contributor, id);
  return own && own === bodyName(body).toLowerCase() ? null : "not-yours";
};

// Voice: who hears whom. Players driving an Ooga or gorilla hear each other at one volume in the same
// zone group (one hall or portal; see Zones above). A listener with a receiving session hears every other player in
// its group with a published microphone; nobody hears anyone `none`. In the main world (`BLEND.WORLD`) groups give way
// to levels: the surface, HQ, HQ's basement and the rainforest's underground, by height (voice-blend.js).
// On a crossing (#392) a player is in two places, by its step along it (`blendTo`, `blendK`), and hears whoever shares
// a place with it (`BLEND.shares`), between the world's levels or across a pair `BLEND.PAIRS` names; the page sets the volumes.
// Ooga Arcade (`arcade`) and Ghost Hunter's Arena (`ghost-arena`) are two groups joined by the haunted hallway, each
// a place as a whole (`BLEND.place`), so its crossing reaches nothing else. The arena is one region with or without a
// hunt; its older names (`arcade-hunt`, `arcade.arena`) are that region (`BLEND.ALIASES`), never the Arcade's.
// The room decides and re-checks it on every pull.
export const VOICE_TRACK = "mic";

/** The voice group of a zone name: its alias's (`BLEND.ALIASES`), else the part before its `.place`. */
export const zoneGroup = BLEND.group;

/** Whether two zones' players are shown to each other, for what the room relays of them: the same zone, two of the
 *  main world, all in the island scene's coordinates, or two areas of one Valhodl scene (zone-map.js `FRAME_SETS`: each
 *  reports from its own middle, but its players see each other across an area's edge; `BLEND.place` folds them).
 *  `sightOf` names the one place all such zones share. */
export const sightOf = (zone) => BLEND.world(zone) || typeof zone === "string" && zone.startsWith("byzantine-keep") ? BLEND.place(zone) : zone;
export const seenTogether = (a, b) => a === b || sightOf(a) === sightOf(b);

/** Whether listener `p` (in voice group `group`) and speaker `q` share a place. With neither crossing nor in the main
 * world, a group; else by place, so a crossing's far end never reaches into another place of its group. */
const sharesPlace = (p, group, q) => p.blendTo || q.blendTo || BLEND.world(p.zone) || BLEND.world(q.zone)
  ? BLEND.shares(p.zone, p.blendTo || null, p.blendK || 0, q.zone, q.blendTo || null, q.blendK || 0)
  : zoneGroup(q.zone) === group;
/** Every place `p` is heard in, as one name to send between Rooms: two on a crossing, with a space between. Players share
 *  a place (`sharesPlace`) exactly when theirs overlap. */
export const voicePlaces = (p) => {
  const to = p.blendTo || null, k = p.blendK || 0;
  if (!to && !BLEND.world(p.zone)) return zoneGroup(p.zone);
  if (!to || k <= 0) return BLEND.near(p.zone, to);
  return k >= BLEND.STEPS ? BLEND.far(p.zone, to) : BLEND.near(p.zone, to) + " " + BLEND.far(p.zone, to);
};
export const placesOverlap = (a, b) => !!a && !!b && (a === b || (a.includes(" ") || b.includes(" ")) &&
  a.split(" ").some((place) => b.split(" ").includes(place)));
// The three halves of who hears whom, for `voicePeers`. Both restrictions hold together: a
// bodiless listener counts only inside the Studio, a Studio speaker only while permitted, and Ember Den voice only
// between players at the same poker table, who also hear the spectators on the floor (`fromRail`; the page keeps to the
// near ones). A spectator hears the players of the tables they stand by or watch (`pokerNear`: one table, or a list of
// up to POKER_NEAR_MAX the page keeps in reach and fades by distance), and no other.
/** Whether `p` is a voice participant who can hear anyone: a receive session, driving (or in the Studio), not `none`. */
export const voiceListener = (p, studio = null) => !!((p.body || (studio && p.zone === STUDIO_ZONE)) && p.voice && p.voice.sub && zoneGroup(p.zone) !== NOWHERE);
/** Whether `q` may be heard where they are, microphone aside. */
export const voiceAudible = (q, studio = null) => !!((q.body || (studio && q.zone === STUDIO_ZONE)) && (!studio || q.zone !== STUDIO_ZONE || studioCanSpeak(studio, q)));
/** Whether listener `p` shares a voice place with `q` (`sharesPlace`, crossings included), and in the Ember Den one
 *  table. Read from the listener's side: a crossing need not share both ways. */
export const voiceTogether = (p, q) => {
  const group = zoneGroup(p.zone);
  return sharesPlace(p, group, q) && (group !== "emberden" || (p.pokerVoice ?? null) === (q.pokerVoice ?? null) || fromRail(p, q) || toRail(p, q));
};
/** Whether `p`, at a poker table, hears `q` as a spectator on the Ember Den's floor. */
export const fromRail = (p, q) => zoneGroup(p.zone) === "emberden" && zoneGroup(q.zone) === "emberden" && (p.pokerVoice ?? null) !== null && (q.pokerVoice ?? null) === null;
/** Whether `near` (a `pokerNear`: a table, a list of them, or null) holds table `t`. */
export const nearTable = (near, t) => Array.isArray(near) ? near.includes(t) : near === t;
/** Whether `p`, on the Ember Den's floor, stands by or watches the table `q` plays at. */
export const toRail = (p, q) => zoneGroup(p.zone) === "emberden" && zoneGroup(q.zone) === "emberden" && (p.pokerVoice ?? null) === null && (q.pokerVoice ?? null) !== null && nearTable(p.pokerNear ?? null, q.pokerVoice);

/** Whether `p` hears `q` across an Ember Den table without having joined voice: at that table, or standing by it. */
const tableHeard = (p, q) => !!p.body && zoneGroup(p.zone) === "emberden" && zoneGroup(q.zone) === "emberden" && (q.pokerVoice ?? null) !== null && (p.pokerVoice === q.pokerVoice || toRail(p, q));
/** How many people on the floor hear the table `p` plays at. */
export const tableListeners = (players, p) => {
  let n = 0;
  if ((p.pokerVoice ?? null) !== null) for (const q of players) if (q !== p && q.body && q.voice && q.voice.sub && toRail(q, p)) n++;
  return n;
};

// Movement by distance (#1025): the room's snapshot sends each player's pose to everyone, which grows with the square of
// the crowd. In a tiered group (`TIERED_GROUPS`, the Ember Den for now; the plaza can join once it is measured) what a
// listener `r` gets of player `p` goes by `poseTier`:
//   POSE_FULL     every snapshot: anyone near (NEAR_POSE_M, measured on the floor), anyone seated at a table `r` sits at,
//                 stands by or watches, and `r` itself if it has no position yet
//   POSE_REDUCED  every POSE_EVERY-th snapshot: walkers further off
//   POSE_HELD     only when its spot changes: anyone seated at another table, whose chair is the spot. A player who
//                 sits down is sent the chair it settles on; one who stands up is a walker again, so its first steps
//                 off the chair arrive and the page clears that chair from the movement itself
// Outside a tiered group, and between groups, everything stays as it was: every snapshot to everyone.
export const TIERED_GROUPS = new Set(["emberden"]);
export const NEAR_POSE_M = 12, POSE_EVERY = 3;
export const POSE_FULL = 2, POSE_REDUCED = 1, POSE_HELD = 0;
/** What listener `r` gets of player `p`'s pose: POSE_FULL, POSE_REDUCED or POSE_HELD. */
export const poseTier = (r, p) => {
  if (r === p || !TIERED_GROUPS.has(zoneGroup(r.zone)) || zoneGroup(p.zone) !== zoneGroup(r.zone)) return POSE_FULL;
  const seat = p.pokerVoice ?? null;
  if (seat !== null) return seat === (r.pokerVoice ?? null) || nearTable(r.pokerNear ?? null, seat) ? POSE_FULL : POSE_HELD;
  if (!Number.isFinite(r.x) || !Number.isFinite(p.x)) return POSE_FULL;
  const dx = p.x - r.x, dz = p.z - r.z;
  return dx * dx + dz * dz <= NEAR_POSE_M * NEAR_POSE_M ? POSE_FULL : POSE_REDUCED;
};

/** Whether accounts `a` and `b` have each asked for a voice link with the other. */
export const voiceLinked = (links, a, b) => !!links && !!links.get(a)?.has(b) && !!links.get(b)?.has(a);

/** In voice as every roster shows it: a live microphone, or back from an earlier session hearing others, microphone closed and muted. */
export const inVoice = (p) => !!p.voice.track || !!p.voice.sub && p.muted === true;

/** The asks as they load from storage, bounded and checked; anything malformed is dropped. */
export const restoreLinks = (stored, limit = LINK_ACCOUNTS) => {
  const links = new Map();
  if (!Array.isArray(stored)) return links;
  for (const row of stored.slice(0, limit)) {
    if (!Array.isArray(row) || !Number.isSafeInteger(row[0]) || row[0] <= 0 || !Array.isArray(row[1])) continue;
    const wants = new Set(row[1].filter((id) => Number.isSafeInteger(id) && id > 0 && id !== row[0]).slice(0, LINK_WANTS));
    if (wants.size) links.set(row[0], wants);
  }
  return links;
};

/** The asks as they go to storage. */
export const storedLinks = (links) => [...links].map(([id, wants]) => [id, [...wants]]);

/** The shared part of account `id`'s view. Room.sendLinks adds incoming requests for the game. */
export const linkView = (links, id) => {
  const wants = [...(links.get(id) || [])];
  return { wants, linked: wants.filter((other) => voiceLinked(links, id, other)) };
};

/** Map of player id → sorted ids that player should hear. A voice link needs only a receive session and a live microphone.
 *  A player overhearing (room-audience.js `overhearing`) hears no place: only what `addSources` lists, a linked partner, and
 *  in the Ember Den the table they sit at or stand by. */
export const voicePeers = (players, studio = null, links = null, listener = null) => {
  const out = new Map();
  for (const p of listener ? [listener] : players) {
    const ids = [];
    if (p.voice && p.voice.sub) {
      const passive = overhearing(p), listens = voiceListener(p, studio) && !passive;
      for (const q of players) {
        if (q === p || !q.voice || !q.voice.track) continue;
        if(p.suite || q.suite){
          if(voiceLinked(links,p.id,q.id) || p.suite && q.suite && p.suite.index===q.suite.index && p.suite.generation===q.suite.generation && p.body && q.body && p.zone==="emberden-aquarium" && q.zone==="emberden-aquarium")ids.push(q.id);
          continue;
        }
        if (voiceLinked(links, p.id, q.id) || listens && voiceAudible(q, studio) && voiceTogether(p, q) || passive && voiceAudible(q, studio) && tableHeard(p, q)) ids.push(q.id);
      }
      ids.sort((a, b) => a - b);
    }
    out.set(p.id, ids);
  }
  return out;
};

// NPC host: one page runs the Ooga crew (and the hub's events) for everyone and streams them; the others
// follow. The sitting host (`incumbent`) keeps the role while it still shows the island (`inHub`: in the hub
// scene and visible); otherwise it goes to the page longest in the room among those that do. So a page that
// hides and comes back returns as a follower and catches up from the host's frames, never taking hosting
// back with its own stale state. 0 when no page qualifies. `on` says who qualifies.
const showsIsland = (p) => p.inHub;
export const electHost = (players, incumbent = 0, on = showsIsland) => {
  let best = null;
  for (const p of players) {
    if (!on(p)) continue;
    if (p.id === incumbent) return p.id;
    if (!best || p.joinedAt < best.joinedAt || (p.joinedAt === best.joinedAt && p.id < best.id)) best = p;
  }
  return best ? best.id : 0;
};

/** How many pages follow the NPC host: every other page showing the island (or as `on` says). 0 with no host. */
export const npcFollowers = (players, hostId, on = showsIsland) => {
  if (!hostId) return 0;
  let count = 0;
  for (const p of players) if (on(p) && p.id !== hostId) count++;
  return count;
};
