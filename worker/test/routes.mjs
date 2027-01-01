// Exercise the actual route modules with a fixture cast, without generating build
// artifacts or importing the Cloudflare host. Only their module boundaries are replaced.
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import * as cookies from "../src/cookies.js";
import * as crypto from "../src/crypto.js";
import * as db from "../src/db.js";
import * as socketRoutes from "../src/socket-home.js";
import * as worldHomes from "../src/world-homes.js";
import * as revisions from "../src/appearance-revisions.js";
import { landPilot, visitConsent } from "../src/land/visits.js";
import * as mainRoom from "../src/main-room.js";
import { bedroomHost, access as bedroomsEnabled, personalArt } from "../src/bedroom-features.js";
import * as bedroomLayouts from "../src/bedroom-layouts.js";
import { mediaDesk, pilot } from "../src/bedroom-laptop.js";
import { screenHosting, screenStudy } from "../src/ooga-plus-screen.js";
import * as outfits from "../src/repository-outfits.js";
import * as manifest from "../src/ooga-manifest.js";
import * as highscoreStore from "../src/highscore-store.js";
import { createOwnedCharacterLookup, excludedContributor, oogatron } from "../src/contributor-policy.js";
import { turnConfigured } from "../src/sfu.js";
import { RULES } from "../src/tess-rules.js";
import "../../src/js/highscore-rules.js";
import "../../src/js/arcade-cabinets.js";
import "../../src/js/cloud-hopper-replay-codec.js";
import "../../src/js/math.js";
import "../../src/js/character-baked.js";
import "../../src/js/character-movements.js";
import { GAME_KINDS, gameName } from "../src/games.js";
import { gameObject } from "../src/native/gateway.js";
import { gamePageMatches } from "../src/native/page.js";
import * as inspectReport from "../src/inspect-report.js";
import * as cpuModel from "../src/cpu-model.js";
import { PAGE } from "../src/inspect-page.js";
import { TOPOLOGY_PAGE } from "../src/topology-page.js";
import * as equipmentModel from "../src/equipment-model.js";
import { equipmentHatArchive, equipmentHats } from "../src/equipment-hats.js";
import { equipmentWardrobe } from "../src/equipment-wardrobe.js";
import { revokeChats } from "../src/chat-revoke.js";
import { announceRename } from "../src/renames.js";
import { syncChatHosts } from "../src/chat-host-roster.js";
import { syncRevisionModerators } from "../src/revision-moderators.js";
import { teamMember } from "../src/poker-hosting.js";
import * as oogaPlus from "../src/ooga-plus.js";
import { floorRoom } from "../src/high-rollers.js";

const load = (name, dependencies, exports) => {
  const url = new URL(`../src/${name}.js`, import.meta.url);
  const source = readFileSync(url, "utf8")
    .replace(/import\s+[\s\S]*?from\s+"[^"]+"(?:\s+with\s*\{[^}]*\})?;/g, "")
    .replace(/import\s+"[^"]+";/g, "")
    .replace(/export\s+\{[^}]*\}\s+from\s+"[^"]+";/g, "")
    .replace(/export default /g, "const worker = ").replace(/export const /g, "const ").replace(/export class /g, "class ");
  return compileFunction(`"use strict";\n${source}\nreturn { ${exports.join(", ")} };`, Object.keys(dependencies), { filename: url.pathname })(...Object.values(dependencies));
};

// A fact sheet in the shape scripts/tess-facts.mjs writes.
export const TESS_FACTS = { places: ["pile", "factory", "arcade"],
  titles: { pile: "The pile", factory: "Lightning Factory", arcade: "Ooga Arcade" }, text: "# Places\n- pile (The pile): bananas." };

export const routeFixture = ({ cast = [{ handle: "ooga-dev", github_login: "ooga-dev",
  joined_at: "2026-09-01T00:00:00Z", last_commit_at: "2026-10-01T00:00:00Z" }],
lookup = async () => null, fetcher = async () => { throw new Error("Unexpected network request"); }, sockets = {},
anthropic = class { constructor() { throw new Error("Unexpected Claude call"); } }, facts = TESS_FACTS } = {}) => {
  const access = load("contributor-access", { CAST_ROWS: cast,
    createOwnedCharacterLookup: (rows) => createOwnedCharacterLookup(rows, lookup) }, ["contributorForEnv", "contributorDecision"]);
  const joining = load("open-joining", { ...access, oogatron }, ["openJoining", "accountDecision", "PAUSES", "paused", "publishingBlocked"]);
  const http = load("http", { ...cookies, ...db, ...joining }, ["json", "text", "redirect", "fromSite", "safeNext",
    "clientIp", "allowed", "sessionToken", "getSessionFromRequest", "getSessionForRemoval", "readBody", "retiredCharacterAsset", "serviceSession", "asPlayer", "asWatcher"]);
  Object.assign(http, socketRoutes, worldHomes);
  const app = load("character-app", {}, ["appConfigured", "appJwt", "appRead", "branchOf", "installUrl", "readFile", "repositoryToken", "writeFile"]);
  const repos = load("character-repos", { ...revisions, ...http, ...app, excludedContributor, ...manifest, ...outfits, ...mainRoom, ...bedroomLayouts, bedroomHost, personalArt, mediaDesk, pilot,
    screenHosting, screenStudy, ...joining, CAST_ROWS: cast }, ["handleCharacterRepos", "characterReposEnabled", "syncOnVisit", "dropRenamed", "dropFiles", "dropUnnamed", "publishedDigests", "forgetFiles", "invalidateFiles", "announce", "withdrawAll", "withdrawalStatements", "previewRepositoryCharacter"]);
  const auth = load("auth", { ...cookies, ...crypto, ...db, ...http, ...joining, ...repos, revokeChats, fetch: fetcher }, ["handleAuth"]);
  const moderation = load("character-moderation", { ...revisions, ...mainRoom, ...http, ...db, ...repos, ...joining, teamMember, revokeChats, CAST_ROWS: cast }, ["canBan", "handleCharacterModeration", "pruneCharacterReports"]);
  const summaries = load("game-summaries", { ...http, GAME_KINDS, gameName, floorRoom, stubOf: gameObject }, ["handleGameSummaries", "createGameSummaries", "forgetGameAccounts", "keptSeat", "SUMMARY_MAX_AGE"]);
  const reviewNotices = load("review-notices", http, ["handleGithubWebhook", "handleReviews", "createWebhookHandler", "createReviewsHandler", "pruneReviewNotices", "storeNotice", "noticeFrom", "mergedFrom", "signedBy", "RETAIN", "CAP", "MERGED_BASE", "retainNoticeStatements", "bedroomNotice", "pushNoticeToRoom"]);
  const bedrooms = load("bedroom-access", { bedroomHost, bedroomsEnabled, ...socketRoutes, ...mainRoom, ...bedroomLayouts, ...http, ...reviewNotices }, ["handleBedroom", "bedroomAccess", "bedroomOf", "knockRoom"]);
  // Only the library fixtures need the real generated cast for source checks.
  const handleDesigns = async (...args) => (await import("../src/ooga-design-library.js")).handleDesigns(...args);
  const api = load("api", { handleDesigns, bedroomsEnabled, refreshBedroomAccess: mainRoom.refreshBedroomAccess, ...bedrooms, ...cookies, ...db, ...http, ...equipmentModel, ...repos, ...joining, canBan: moderation.canBan, teamMember, ...oogaPlus, announceRename, turnConfigured, GAME_KINDS, revokeChats, ...summaries }, ["handleApi"]);
  const equipment = load("equipment", { ...http, ...crypto, ...equipmentModel, equipmentHatArchive, equipmentHats, equipmentWardrobe }, ["handleEquipment", "handleEquipmentCatalog", "handleEquipmentHat", "handleWardrobeCatalog", "createEquipmentHandler"]);
  const donations = load("donations", http, ["handleDonations"]);
  const tess = load("tess", { ...http, Anthropic: anthropic, FACTS: facts, RULES }, ["handleTess", "pruneTess", "ask", "RESERVE"]);
  const replayStore = load("cloud-hopper-replay-store", {}, ["winnerSQL", "liveSQL", "winnerReplay", "pruneCloudHopperReplays"]);
  const highscores = load("highscores", { ...http, ...highscoreStore, ...replayStore }, ["handleHighscores", "createHighscoreHandler", "readScores", "improve"]);
  const replays = load("cloud-hopper-replays", { ...http, ...replayStore, ...highscores }, ["handleCloudHopperReplays", "createReplayHandler"]);
  const plays = load("arcade-plays", http, ["handleArcadePlays", "createPlaysHandler", "countPlay", "readPlays"]);
  const reports = load("connection-reports", http, ["handleConnectionReports", "createConnectionReportHandler", "validConnectionReport", "pruneConnectionReports"]);
  const inspect = load("inspect", { ...http, ...inspectReport, PAGE, TOPOLOGY_PAGE }, ["handleInspect"]);
  const worldReport = load("world-report", {}, ["WORLD_NAME", "worldReporter"]);
  const world = load("world", { ...http, ...inspectReport, ...cpuModel, ...worldReport }, ["handleWorld", "createWorldHandler", "handleWorldLive", "createWorldLiveHandler",
    "answerFor", "REFRESH_MS", "LIVE_MS", "EMPTY_MS", "RETRY_S"]);
  const travel = load("land-travel", { ...http, ...crypto, ...revisions, landPilot, visitConsent }, ["handleLandTravel", "landAppearance"]);
  const { LandSessions } = load("land-sessions", { ...travel, ...joining, ...equipmentModel, equipmentWardrobe, landPilot, visitConsent,
    WorkerEntrypoint: class { constructor(ctx, env) { this.env = env; } } }, ["LandSessions"]);
  const { closedGame } = load("closed-game", sockets, ["closedGame"]);
  const main = load("index", {
    ...travel, gameObject, gamePageMatches, closedGame,
    syncChatHosts: env => syncChatHosts(env, fetcher),
    syncRevisionModerators: (env, at) => syncRevisionModerators(env, at, fetcher),
    ...http, ...db, ...auth, ...api, ...repos, ...moderation, ...equipment, ...donations, ...tess, ...highscores, ...replays, ...replayStore, ...plays, ...reports, ...reviewNotices, ...inspect, ...world, ...summaries, inspectEdge: inspectReport.inspectEdge, gameName, GAME_KINDS }, ["worker"]);
  return { LandSessions, ...bedrooms, ...http, ...summaries, ...auth, ...api, ...equipment, ...donations, ...tess, ...highscores, ...replays, ...replayStore, ...plays, ...reports, ...reviewNotices, ...inspect, ...worldReport, ...world, ...main };
};
