// The Worker in front of Ooga Booga Land: the built page from static assets, GitHub sign-in under
// /auth/*, the account API under /api/*, the totems' merge summaries under /api/totems/* and Repo Island's at /api/repo-totems, voice
// signalling under /api/voice/*, Tess's answers at /api/tess, GitHub's review webhook at /api/github/webhook and the notices it makes at /api/reviews (review-notices.js), GitHub pictures at /api/avatar/<id> (avatar.js), who stands where for the World Map at /api/world and, pushed, /api/world/live (world.js, world-watch.js), /room, the island's live socket, /game/*, the sockets
// of the games the Worker hosts itself (game-host.js), /donations/*, passed on to bananapayserver over the
// DONATIONS binding, /inspect and /topology with their feed /api/inspect/ws, the Durable Object inspector (inspect.js), and the lecture
// recordings under /media/lectures/* from R2 (lecture-audio.js), and the staged pictures under /art/*, kept a year (art-assets.js). Only those paths run this code (`run_worker_first` in wrangler.<env>.jsonc); every other path is
// served straight from _site.

import { multiplayerRuntime } from "./multiplayer-runtime.js";
import { handleAvatar } from "./avatar.js";
import * as hunts from "./hunt-matches.js";
import { handleConnectionReports, pruneConnectionReports } from "./connection-reports.js";
import { handleGithubWebhook, handleReviews, pruneReviewNotices } from "./review-notices.js";
import { handleApi } from "./api.js";
import { handleLandTravel } from "./land-travel.js";
import { handleCharacterRepos, scanInstallations } from "./character-repos.js";
import { handleCharacterModeration, pruneCharacterReports } from "./character-moderation.js";
import { handleChats } from "./chats.js";
import { syncRevisionModerators } from "./revision-moderators.js";
import { syncChatHosts } from "./chat-host-roster.js";
import { handleEquipment, handleEquipmentCatalog, handleEquipmentHat, handleWardrobeCatalog } from "./equipment.js";
import { handleKeepProgress } from "./keep-progress.js";
import { handleAchievements } from "./achievements.js";
import { handleShipWars } from "./shipwars.js";
import { handleAuth } from "./auth.js";
import { purgeExpiredSessions } from "./db.js";
import { handleDonations } from "./donations.js";
import { handleHighscores } from "./highscores.js";
import { handleArcadePlays } from "./arcade-plays.js";
import { handlePokerChips } from "./poker-chips.js";
import { handleCloudHopperReplays } from "./cloud-hopper-replays.js";
import { pruneCloudHopperReplays } from "./cloud-hopper-replay-store.js";
import { allowed, asPlayer, asWatcher, clientIp, fromSite, getSessionForRemoval, readBody, retiredCharacterAsset, serviceSession, text } from "./http.js";
import { handlePoker } from "./poker.js";
import { handleTess, pruneTess } from "./tess.js";
import { handleDsbTiming } from "./dsb-timing.js";
import { handleWorld, handleWorldLive } from "./world.js";
import { routeUpgrade, accountRoom, splitIsland, openVenues, voiceVenue } from "./socket-home.js";
import { handleTotems } from "./totems.js";
import { handleRepoTotems } from "./repo-totems.js";
import { GAME_KINDS, gameName } from "./games.js";
import { closedGame } from "./closed-game.js";
import { handleGameSummaries } from "./game-summaries.js";
import { gameObject } from "./native/gateway.js";
import { gamePageStatus } from "./native/page.js";
import { handleProfiles } from "./profiles.js";
import { handleXLink } from "./x-link.js";
import { handleInspect } from "./inspect.js";
import { handleKeepMusic, handleLectureAudio } from "./lecture-audio.js";
import { handleArt } from "./art-assets.js";
import { inspectEdge } from "./inspect-report.js";

export { Room } from "./room.js";
export { LandSessions } from "./land-sessions.js";
export { GameHost } from "./game-host.js";
export { Inspector } from "./inspector.js";
export { WorldWatch } from "./world-watch.js";
export { SiteRoster } from "./site-roster.js";
// Ooga Chat's private door (docs/ooga-chat-backend.md): reachable only through a service binding that names it.
export { ChatBridge } from "./chat-bridge.js";
// Ooga Chat's audience (#665): both outdoor zones' listeners and speakers, apart from the Room's 32 players.
export { Audience } from "./audience.js";
// Hosted chats (docs/ooga-chat-hosts.md): the directory of live chats; each chat is an Audience object of its own.
export { ChatDirectory } from "./chat-directory.js";

// Identity is decided here, once, from the session; the room trusts only the headers set below.
const handleRoom = async (request, env, ctx) => {
  if (request.headers.get("upgrade") !== "websocket") return text("Expected WebSocket", 426);
  if (!fromSite(request, env.SITE_ORIGIN)) return text("Forbidden", 403);
  const found = await serviceSession(request, env);
  if (found instanceof Response) return found;
  if (!found) return text("Sign in first", 401);
  if (!(await allowed(env.ROOM_LIMITER, String(found.player.id)))) {
    inspectEdge(env, ctx, "limited", found.player, { which: "room" });
    return text("Too many reconnects", 429);
  }
  // Only the authenticated account selects a stable socket home. A failed
  // placement must never create an independent connection on the legacy Room.
  if (splitIsland(env)) {
    const query = new URL(request.url).searchParams;
    const dest = query.get("room");
    if ((query.get("zone") === "emberden-aquarium" || dest) && (env.DESTINATION_ADMISSION !== "1" ||
        dest && !openVenues(env).includes(dest))) return text("Destination unavailable", 503);
  }
  const route = await routeUpgrade(env, found.player);
  if (!route.name) {
    const full = route.code === "full";
    inspectEdge(env, ctx, "move", found.player, { from: "unknown", to: "admission", ...(full ? { result: "full" } : { result: "failed", why: route.code }) });
    return text(full ? "Island full" : "Admission unavailable", 503);
  }
  if (env.EQUIPMENT_ENABLED === "1") route.headers["x-player-equipment-session"] = found.session.token_hash;
  return env.ROOM.getByName(route.name).fetch(asPlayer(request, found, route.headers));
};

// A hosted game's socket, `/game/<kind>/<venue>` (game-host.js): only a game and venue the registry names (games.js)
// reaches an object, so no page makes one; who the player is is decided here, as for the room. An object is made where
// `GAME_LOCATION_HINT` says (a region such as "enam"), else near whoever first connects, and stays there. A kind anyone
// may watch (`watchers`: Ember Den's tables) takes a page with no session as a watcher, limited by its address on a
// limiter of its own (`GAME_WATCH_LIMITER`), so watchers sharing an address never spend a player's reconnects.
const handleGame = async (request, env, url, ctx) => {
  if (request.headers.get("upgrade") !== "websocket") return text("Expected WebSocket", 426);
  if (!fromSite(request, env.SITE_ORIGIN)) return text("Forbidden", 403);
  const [, , kind = "", venue = "", rest] = url.pathname.split("/");
  const name = rest === undefined ? gameName(kind, venue, env) : "";
  if (!name && rest === undefined && GAME_KINDS.get(kind)?.closedVenues?.includes(venue)) return closedGame();
  if (!name || !env.GAMES) return text("No such game", 404);
  const found = await serviceSession(request, env);
  if (found instanceof Response) return found;
  const object = () => gameObject(env, name);
  if (!found || kind === "blackjack" && url.search === "?rail=1") {
    if (!GAME_KINDS.get(kind).watchers) return text("Sign in first", 401);
    if (!(await allowed(env.GAME_WATCH_LIMITER, `ip:${clientIp(request)}`))) return text("Too many reconnects", 429);
    return object().fetch(asWatcher(request, name));
  }
  if (!(await allowed(env.GAME_LIMITER, String(found.player.id)))) {
    inspectEdge(env, ctx, "limited", found.player, { which: "game" });
    return text("Too many reconnects", 429);
  }
  // A stale tab must stop retrying before GameHost could replace a newer socket.
  const page = gamePageStatus(env, name, url);
  if (page !== "current") return closedGame(page === "stale");
  const extra = { "x-game-name": name, "x-game-many": url.searchParams.get("many") === "1" ? "1" : "0" };
  if (kind === "ghost-hunt" && env.HUNT_MATCHES === "1" && hunts.enabled(env)) {
    const ticket = await env.ROOM.getByName("arcade").huntOffer(found.player.id, name);
    if (!ticket) return text("Enter the arena first", 403);
    extra["x-game-hunt"] = ticket.token;
    const match = gameObject(env, ticket.match);
    return match.fetch(asPlayer(request, found, extra));
  }
  if (GAME_KINDS.get(kind).admit) extra["x-game-session"] = found.session.token_hash;
  return object().fetch(asPlayer(request, found, extra));
};

// A voice call's body: a session description, however many tracks it carries.
const VOICE_BODY_MAX = 256 * 1024;
// Voice signalling: the room validates ownership and talks to the SFU with the secret.
const handleVoice = async (request, env, url, ctx) => {
  if (request.method !== "POST") return text("Method not allowed", 405);
  if (!fromSite(request, env.SITE_ORIGIN)) return text("Forbidden", 403);
  const op = url.pathname.slice("/api/voice/".length);
  // Cleanup needs the account session and Room connection token, never a new character grant.
  const cleanup = ["leave", "unpublish", "close"].includes(op);
  const found = cleanup ? await getSessionForRemoval(request, env) : await serviceSession(request, env);
  if (found instanceof Response) return found;
  if (!found) return text("Sign in first", 401);
  const ice = op === "ice";
  if (!(await allowed(ice ? env.VOICE_ICE_LIMITER : env.VOICE_LIMITER, String(found.player.id)))) {
    inspectEdge(env, ctx, "limited", found.player, { which: ice ? "voice-ice" : "voice" });
    return text("Too many voice requests", 429);
  }
  // Large receive answers carry one media section per negotiated track.
  const wide = op === "renegotiate" && multiplayerRuntime(env) && env.VOICE_WIDE === "1";
  const body = await readBody(request, wide ? 2 * 1024 * 1024 : VOICE_BODY_MAX);
  if (body === null) return text("Too large", 413);
  const headers = new Headers({ "content-type": "application/json", "x-player-id": String(found.player.id) });
  headers.set("x-room-token", request.headers.get("x-room-token") || "");
  // Keep delayed cleanup on the issuing object. It verifies the entire token against the signed-in player.
  const token = headers.get("x-room-token");
  const name = voiceVenue(env, token) || await accountRoom(env, found.player.id, false, true);
  if (!name) return text("Connection unavailable", 409);
  return env.ROOM.getByName(name).fetch(new Request(new URL(`/voice/${op}`, url), { method: "POST", headers, body }));
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/poker/")) return handlePoker(request, env);
    if (url.pathname.startsWith("/auth/x/")) return handleXLink(request, env, url, ctx);
    if (url.pathname.startsWith("/auth/")) return handleAuth(request, env, url);
    if (url.pathname.startsWith("/api/land-travel/") || url.pathname.startsWith("/x/"))
      return handleLandTravel(request, env, url);
    if (url.pathname.startsWith("/api/totems/")) return handleTotems(request, url, env, ctx);
    if (url.pathname === "/api/repo-totems") return handleRepoTotems(request, url, env, ctx);
    if (url.pathname.startsWith("/api/voice/")) return handleVoice(request, env, url, ctx);
    if (url.pathname === "/inspect" || url.pathname === "/topology" || url.pathname === "/api/inspect/ws") return handleInspect(request, env, url);
    if (url.pathname === "/api/tess") return handleTess(request, env);
    if (url.pathname.startsWith("/api/highscores/")) return handleHighscores(request, env, ctx);
    if (url.pathname === "/api/arcade-plays" || url.pathname.startsWith("/api/arcade-plays/")) return handleArcadePlays(request, env);
    if (url.pathname === "/api/poker-chips") return handlePokerChips(request, env);
    if (url.pathname.startsWith("/api/cloud-hopper-replays/")) return handleCloudHopperReplays(request, env, ctx);
    if (url.pathname === "/api/connection-reports") return handleConnectionReports(request, env);
    if (url.pathname === "/api/github/webhook") return handleGithubWebhook(request, env);
    if (url.pathname === "/api/reviews" || url.pathname.startsWith("/api/reviews/")) return handleReviews(request, env, url);
    if (url.pathname.startsWith("/api/avatar/")) return handleAvatar(request, env, url, ctx);
    if (url.pathname === "/api/equipment") return handleEquipment(request, env);
    if (url.pathname === "/api/keep/progress") return handleKeepProgress(request, env);
    if (url.pathname === "/api/achievements") return handleAchievements(request, env);
    if (url.pathname === "/api/shipwars") return handleShipWars(request, env, ctx);
    if (url.pathname === "/api/equipment/catalog") return handleEquipmentCatalog(request);
    if (url.pathname === "/api/equipment/wardrobe/catalog") return handleWardrobeCatalog(request);
    if (url.pathname.startsWith("/api/equipment/hats/")) return handleEquipmentHat(request, env, url);
    if (url.pathname === "/api/characters/catalog" || url.pathname.startsWith("/api/characters/portraits/")) return retiredCharacterAsset(request);
    if (url.pathname === "/api/characters/report" || url.pathname === "/api/characters/moderation") return handleCharacterModeration(request, env, url);
    if (url.pathname.startsWith("/api/characters/repo") || url.pathname.startsWith("/api/characters/published") || url.pathname === "/api/characters/push") return handleCharacterRepos(request, env, url, ctx);
    if (url.pathname === "/api/dsb/timing") return handleDsbTiming(request, env);
    if (url.pathname === "/api/world") return handleWorld(request, env, ctx);
    if (url.pathname === "/api/world/live") return handleWorldLive(request, env);
    if (url.pathname === "/api/chats" || url.pathname.startsWith("/api/chats/")) return handleChats(request, env, url);
    if (url.pathname.startsWith("/api/games/")) return handleGameSummaries(request, env, url, ctx);
    if (url.pathname === "/api/profile" || url.pathname.startsWith("/api/profile/") || url.pathname === "/api/profiles/sayings") return handleProfiles(request, env, url);
    if (url.pathname.startsWith("/api/")) return handleApi(request, env, url, ctx);
    if (url.pathname === "/room") return handleRoom(request, env, ctx);
    if (url.pathname.startsWith("/game/")) return handleGame(request, env, url, ctx);
    if (url.pathname.startsWith("/donations/")) return handleDonations(request, env, url);
    if (url.pathname.startsWith("/media/lectures/")) return handleLectureAudio(request, env, url, ctx);
    if (url.pathname.startsWith("/media/keep/")) return handleKeepMusic(request, env, url, ctx);
    if (url.pathname.startsWith("/art/")) return handleArt(request, env);
    return env.ASSETS.fetch(request);
  },

  // Daily: expired sessions are already refused on read; this keeps the table from growing. Tess's kept questions
  // go 90 days after they were last asked; review notices and dropout reports a week after they came.
  async scheduled(controller, env, ctx) {
    if (controller.cron === "3,13,23,33,43,53 * * * *") {
      ctx.waitUntil(syncChatHosts(env));
      ctx.waitUntil(syncRevisionModerators(env, controller.scheduledTime));
      return;
    }
    if (controller.cron === "*/2 * * * *") {
      ctx.waitUntil(scanInstallations(env));
      return;
    }
    // Expire private cooldowns even if the preview has since been turned off.
    if (env.DB) ctx.waitUntil(env.DB.prepare("DELETE FROM bedroom_knocks WHERE at <= unixepoch() - 300").run());
    if (env.DB && env.LAND_TRAVEL_LIMITER)
      ctx.waitUntil(env.DB.prepare("DELETE FROM land_travel_grants WHERE expires_at <= unixepoch()").run());
    ctx.waitUntil(purgeExpiredSessions(env.DB));
    ctx.waitUntil(pruneTess(env.DB));
    ctx.waitUntil(pruneCloudHopperReplays(env));
    ctx.waitUntil(pruneConnectionReports(env.DB));
    ctx.waitUntil(pruneReviewNotices(env.DB));
    ctx.waitUntil(pruneCharacterReports(env.DB));
  },
};
