// /api/*: who is signed in, their display name, and deleting the account.
// Signed out, /api/me answers 200 with `player: null`, so a signed-out page logs nothing. Its `donations` says
// whether this Worker reaches bananapayserver (the `DONATIONS` binding), which turns the page's real donations on
// through its own address; without the binding the page stays simulated. Its `tess` says whether the Worker has the key
// for Tess's answers (/api/tess); without it the page answers only what it knows by itself. Its `games` lists the games
// this Worker hosts itself (games.js, over the GAMES binding), each a page then follows over its own socket. Deleting the
// account also deletes what those games keep for it (game-summaries.js `forgetGameAccounts`: Ember Den's chips). Its `reviews`
// says this Worker keeps review notices (review-notices.js) for the banner's bell; deleting the account deletes them too.
// Its `xLink`, for a signed-in player, says the Worker can link an X account to their profile (x-link.js), and its `seat` which
// table keeps their chair since their page went (game-summaries.js `keptSeat`), for the page to load back into.

import { access as bedroomsEnabled } from "./bedroom-features.js";
import { refreshBedroomAccess } from "./main-room.js";
import { handleBedroom } from "./bedroom-access.js";
import { handleMerchant } from "./merchants.js";
import { revokeHome } from "./socket-home.js";
import { cookieNames, isSecureOrigin, serializeCookie } from "./cookies.js";
import { deletePlayer, getPlayer, publicPlayer, sanitizeDisplay, updateDisplay } from "./db.js";
import { fromSite, getSessionForRemoval, getSessionFromRequest, json, readBody, text } from "./http.js";
import { turnConfigured } from "./sfu.js";
import { GAME_KINDS } from "./games.js";
import { equipmentEnabled } from "./equipment-model.js";
import { revokeChats } from "./chat-revoke.js";
import { announceRename } from "./renames.js";
import { forgetGameAccounts, keptSeat } from "./game-summaries.js";
import { announce, characterReposEnabled, dropFiles, forgetFiles, publishedDigests, syncOnVisit } from "./character-repos.js";
import { openJoining } from "./open-joining.js";
import { canBan } from "./character-moderation.js";
import { teamMember } from "./poker-hosting.js";
import { profileDatesEnabled, readCoverage, readHostingUsage, readVisibility, saveVisibility } from "./ooga-plus.js";
import { handleDesigns } from "./ooga-design-library.js";

const BODY_MAX = 1024;

// Compare the page's account with the fresh session before reading dates or changing consent.
// A tab can still show the previous player after a sign-in in another tab.
const plusAccount = async (request, env, url) => {
  if (env.OOGA_PLUS_ACCOUNT !== "1" || !env.DB) return json({ error: "not found" }, 404);
  const dates = profileDatesEnabled(env), write = dates && request.method === "PUT";
  if (request.method !== "GET" && !write) return json({ error: "method not allowed" }, 405, { allow: dates ? "GET, PUT" : "GET" });
  if (url.search || !fromSite(request, env.SITE_ORIGIN)) return json({ error: "forbidden" }, 403);
  let choice;
  if (write) {
    const body = await readBody(request, BODY_MAX);
    if (body === null) return json({ error: "too large" }, 413);
    try { choice = JSON.parse(body); } catch { return json({ error: "invalid choice" }, 400); }
    if (typeof choice?.visible !== "boolean" || !Number.isSafeInteger(choice.revision) || choice.revision < 0 ||
        Object.keys(choice).length !== 2) return json({ error: "invalid choice" }, 400);
  }
  try {
    const found = await getSessionFromRequest(request, env, true);
    if (!found) return json({ error: "unauthenticated" }, 401);
    const id = found.player.id;
    if (request.headers.get("x-obl-player") !== String(id)) return json({ error: "account changed" }, 409);
    const checkedAt = Date.now();
    if (write) {
      if (choice.visible && !(await readCoverage(env.DB, id, checkedAt)).active) return json({ error: "inactive" }, 403);
      if (!await saveVisibility(env.DB, id, choice.visible, choice.revision)) return json({ error: "choice changed" }, 412);
      return json({ visible: choice.visible, revision: choice.revision + 1 });
    }
    const { active, since, paidThrough } = await readCoverage(env.DB, id, checkedAt);
    const visibility = dates ? await readVisibility(env.DB, id) : null;
    const result = { version: 1, id, checkedAt, active, since, paidThrough };
    if (visibility) result.visibility = visibility;
    if (env.OOGA_PLUS_USAGE === "1") {
      try { result.hosting = await readHostingUsage(env.DB, id, checkedAt, since); }
      catch { result.hosting = null; }
    }
    return json(result, 200,
      { "cache-control": "private, no-store", "cross-origin-resource-policy": "same-origin" });
  } catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
};

const me = async (request, env, ctx) => {
  let found;
  try { found = await (request.method === "DELETE" ? getSessionForRemoval : getSessionFromRequest)(request, env, true); }
  catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
  // A linked character repository is read again in the background, at most every few minutes (character-repos.js).
  if (request.method === "GET" && found && ctx && characterReposEnabled(env)) ctx.waitUntil(syncOnVisit(env, found.player).catch(() => {}));
  // (a table out of reach costs a sign-in nothing but the chair)
  const seat = request.method === "GET" && found ? await keptSeat(env, found.player.id).catch(() => null) : null;
  if (request.method === "GET") return json({ player: found ? publicPlayer(found.player) : null,
    character: found ? found.character : null, donations: !!env.DONATIONS, tess: !!env.ANTHROPIC_API_KEY, highscores: !!env.DB, highscoreSnapshots: !!env.DB, arcadePlays: !!env.DB, connectionReports: !!env.DB && !!env.CONNECTION_REPORT_LIMITER, reviews: !!env.DB,
    games: env.GAMES ? [...GAME_KINDS.values()].filter(k => !k.enabled || k.enabled(env)).map(k => k.id) : [], equipment: equipmentEnabled(env), characterRepos: characterReposEnabled(env),
    ...(found && bedroomsEnabled(env) ? { bedroomAccess: true } : {}),
    ...(found && env.OOGA_PLUS_ACCOUNT === "1" ? { oogaPlus: true } : {}),
    ...(seat ? { seat } : {}),
    ...(openJoining(env) ? { openJoining: true } : {}),
    ...(found && teamMember(env, found.player.id) ? { moderator: true } : {}),
    ...(found && await canBan(env, found.player.id).catch(() => false) ? { canBan: true } : {}),
    ...(found && env.DB && env.X_CLIENT_ID && env.X_CLIENT_SECRET ? { xLink: true } : {}),
    ...(found && turnConfigured(env) ? { voiceTurn: true } : {}) });
  if (!fromSite(request, env.SITE_ORIGIN)) return json({ error: "forbidden" }, 403);
  if (!found) return json({ error: "unauthenticated" }, 401);

  if (request.method === "PATCH") {
    const raw = await request.text();
    if (raw.length > BODY_MAX) return json({ error: "too large" }, 413);
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ error: "bad json" }, 400);
    }
    const display = sanitizeDisplay(body && body.display);
    if (!display) return json({ error: "display must be 3-24 letters, digits, punctuation or symbols" }, 400);
    await updateDisplay(env.DB, found.player.id, display);
    // Every live page and Ooga Chat connection showing this account takes the new name now (renames.js).
    await announceRename(env, found.player.id, display);
    return json({ player: publicPlayer(await getPlayer(env.DB, found.player.id)) });
  }

  if (request.method === "DELETE") {
    // Rescue ownership outlives an empty world. Confirm its erasure while the caller
    // still has a session with which to retry an unavailable object.
    try {
      if (env.GAMES) await env.DB.prepare("UPDATE players SET rescue_deleting = 1 WHERE id = ?1").bind(found.player.id).run();
      await forgetGameAccounts(env, found.player.id, undefined, true);
      // Its published characters' files are found by its rows alone, so they go first or the deletion waits.
      if (characterReposEnabled(env)) await forgetFiles(env, found.player.id);
    }
    catch { return json({ error: "account cleanup unavailable" }, 503, { "retry-after": "5" }); }
    // What a read under way published since is named by the rows still, which are read as they go.
    const repos = characterReposEnabled(env), first = repos ? [publishedDigests(env, found.player.id)] : [];
    // If a ban preserves this account, leave Rescue usable after reinstatement.
    if (env.GAMES) first.push(env.DB.prepare("UPDATE players SET rescue_deleting = 0 WHERE id = ?1 AND banned_at IS NOT NULL").bind(found.player.id));
    const changes = await deletePlayer(env.DB, found.player.id, first);
    if (changes.at(-1)?.meta.changes === 0) return json({ error: "Account unavailable" }, 403);
    // The account is already gone. An unavailable island must not stop the remaining cleanup.
    await refreshBedroomAccess(env).catch(() => {});
    if (repos) {
      const [published] = changes;
      await dropFiles(env, published.results.map((r) => r.digest));
      await announce(env, published.results.map(({ handle }) => ({ handle, digest: null })));
    }
    await revokeHome(env, found.player.id, true);
    // The room's voice links are by account; one that cannot be reached now must not undo the deletion.
    await Promise.allSettled(["island", "emberden-aquarium"].map(async name => env.ROOM.getByName(name).forgetVoiceLinks(found.player.id)));
    // Its hosted chat sockets from the island close; one that cannot be reached now must not undo the deletion.
    await revokeChats(env, { id: `ob_${found.player.id}` }, "deleted").catch(() => 0);
    if (equipmentEnabled(env)) await Promise.allSettled(["island", "emberden-aquarium"].map(async name => env.ROOM.getByName(name).forgetEquipment(found.player.id)));
    // Its chips at Ember Den's hosted tables (game-summaries.js): a table that fails is asked again, and one that still
    // cannot be reached sweeps the record itself within game-host.js's ACCOUNT_KEEP_MS.
    await forgetGameAccounts(env, found.player.id, undefined, false).catch(() => 0);
    const clear = serializeCookie(cookieNames(env.SITE_ORIGIN).session, "", { maxAge: 0, secure: isSecureOrigin(env.SITE_ORIGIN) });
    return new Response(null, { status: 204, headers: { "set-cookie": clear, "cache-control": "no-store" } });
  }

  return json({ error: "method not allowed" }, 405, { allow: "GET, PATCH, DELETE" });
};

export const handleApi = (request, env, url, ctx) => {
  if (url.pathname.startsWith("/api/merchants/")) return handleMerchant(request, env, url);
  if (url.pathname === "/api/bedroom") return handleBedroom(request, env, ctx);
  if (url.pathname === "/api/me/ooga-plus") return plusAccount(request, env, url);
  if (url.pathname === "/api/me/designs") return handleDesigns(request, env, url);
  if (url.pathname === "/api/me") return me(request, env, ctx);
  if (url.pathname === "/api/health") return text("ok", 200);
  return json({ error: "not found" }, 404);
};
