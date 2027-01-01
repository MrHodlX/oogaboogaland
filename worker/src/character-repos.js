// Characters read from contributors' own repositories (docs/character-repos.md), on while CHARACTER_REPOS is "1".
// New players publish in <login>/ooga. Existing ooga-characters repositories keep working.
// Nothing is linked by hand. Once found it is followed by GitHub's numeric id, so a rename keeps it and a transfer drops
// it. The Worker reads it at its default branch's head commit from a signed-in page's look at /api/me (a found one at
// most every READ_EVERY_S, one conditional request when nothing was pushed; an account with none looked for again at
// most every LOOK_EVERY_S), on Check now, from the island room's minute sweep while its owner is connected, and at once on
// a push its webhook reports (POST /api/characters/push, a nudge only). Each character the manifest names passes `character-baked.js`'s validator,
// the one the page and the bake tool run, and the ownership rule (its GitHub login is the repository owner's, and it is
// in the island's cast as that login's or, with open joining, is named by that login), then is kept gzipped by the
// SHA-256 of its JSON: in the CHARACTERS bucket where there is one, else in D1. An account publishes at most
// PUBLISH_PER_DAY revisions a UTC day, and none while a moderator pauses publishing or blocks it (open-joining.js).
// Main-room decorations follow the verified account and repository at a door assigned by OBL.
// Optional named outfits are cached on the owner's link for Studio previews only.
// Validated pet collections and free-arm loops travel with the public handle and can change without replacing its baked body.
// Nothing in a repository is run. A repository that goes away, turns private or changes hands withdraws everything it
// published. GET /api/characters/published lists what the cast's Oogas published, with ?handles=a,b the ones a page
// names (the players it meets: the whole list would grow with them), GET /api/characters/published/<digest> serves one
// as JSON or packed under /pack/<digest>. The digest names bytes. Permission to serve them is checked on each read.
// Live pages use ?revisions=1 to verify notices and the current decision, including an extras-only change.

import { bodyPilot, outfitPilot, publicBodies, transitionPilot, visibleFile, visibleRevisions } from "./appearance-revisions.js";
import { MAIN_ROOM_PATH, MAIN_ROOM_BYTES, parseMainRoom, publishRoom, reserveRoom, releaseRoom, inactiveRooms, roomKeys, roomRows, roomAccount, changeRoom, refreshBedroomAccess } from "./main-room.js";
import "../../src/js/math.js";
import "../../src/js/room-data.js";
import { bedroomHost, personalArt } from "./bedroom-features.js";
import { mediaDesk, pilot } from "./bedroom-laptop.js";
import { screenHosting, screenStudy } from "./ooga-plus-screen.js";
import { DEN_OWNER, originalBuild, editing, ownerLayouts, publication, parseDesigns, provision, detachArt } from "./bedroom-layouts.js";
import { equipmentWardrobe } from "./equipment-wardrobe.js";
import { OUTFITS_PATH, OUTFITS_BYTES, OUTFITS_MAX, parseOutfits } from "./repository-outfits.js";
import { MANIFEST_BYTES, CHARACTERS_PER_REPO, parseManifest, characterPath } from "./ooga-manifest.js";
import { characterNotice, pushNoticeToRoom, retainNoticeStatements } from "./review-notices.js";
import { occupiedRooms } from "./world-homes.js";
import "../../src/js/math.js";
import "../../src/js/character-baked.js";
import "../../src/js/character-movements.js";
import fallbackPins from "../../src/character-fallbacks.json" with { type: "json" };
import CAST_ROWS from "./characters.gen.json" with { type: "json" };
import { allowed, clientIp, fromSite, getSessionFromRequest, json, readBody } from "./http.js";
import { accountDecision, openJoining, paused, publishingBlocked } from "./open-joining.js";
import { excludedContributor } from "./contributor-policy.js";
import { appConfigured, appJwt, appRead, branchOf, installUrl, readFile, repositoryToken, writeFile, writeLook } from "./character-app.js";

const baked = globalThis.BL.characterBaked;
const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/, SHA = /^[a-f0-9]{40}$/, DIGEST = /^[a-f0-9]{64}$/;
export { MANIFEST_BYTES, CHARACTERS_PER_REPO, parseManifest } from "./ooga-manifest.js";
export const REPO_NAME = "ooga", READ_EVERY_S = 300, LOOK_EVERY_S = 86400, CHECK_EVERY_S = 15,
  SWEEP_EVERY_S = 55, SWEEP_MAX = 4, SWEEP_BUDGET_MS = 20000, NUDGE_GAP_S = 10, VERIFY_EVERY_S = 86400, PUSH_BYTES = 1024 * 1024, FETCH_MS = 8000, SAVE_EVERY_S = 10,
  PUBLISH_PER_DAY = 20, CHECKS_PER_DAY = 100, ASK_MAX = 40;
const LIST_KEY = "https://characters.invalid/published", LIST_S = 30;
const MOVEMENT_LIST = LIST_KEY + "?movements=1";
const CAST = new Map(CAST_ROWS.map((row) => [row.handle.toLowerCase(), row]));

export const characterReposEnabled = (env) => !!env.DB && env.CHARACTER_REPOS === "1";

const clearLists = () => typeof caches !== "undefined" && Promise.all([LIST_KEY, MOVEMENT_LIST, LIST_KEY + "?worn=1"].map(key => caches.default.delete(key).catch(() => false)));
export const invalidateFiles = async digests => {
  if (typeof caches === "undefined") return;
  await Promise.all(digests.flatMap(digest => ["json", "pack"].map(format =>
    caches.default.delete(new Request(LIST_KEY + "/" + format + "/" + digest)).catch(() => false))));
};
const refusal = (message) => Object.assign(new Error(message), { refusal: true });

// GitHub's limit on the island's one token is everyone's: once it says so, no read asks again until it lifts.
let quietUntil = 0;
const ask = async (url, init) => {
  if (Date.now() < quietUntil) throw new Error("GitHub asked for quiet");
  const reply = await fetch(url, init);
  if (reply.status === 429 || reply.status === 403 && (reply.headers.get("retry-after") || reply.headers.get("x-ratelimit-remaining") === "0")) {
    const wait = Number(reply.headers.get("retry-after")) * 1000 || Number(reply.headers.get("x-ratelimit-reset")) * 1000 - Date.now() || 60000;
    quietUntil = Date.now() + Math.min(3600000, Math.max(1000, wait));
  }
  return reply;
};

// Where a published file's bytes are: the bucket by digest, or the row itself (an older row, or no bucket bound).
const fileKey = (digest) => `published/${digest}.json.gz`, EMPTY = new Uint8Array(0);
const deleteFiles = async (env, digests) => {
  await invalidateFiles(digests);
  if (env.CHARACTERS && digests.length) await env.CHARACTERS.delete(digests.map(fileKey));
};
// One left behind by a replacement or a withdrawal is never served again, so a failure there is let be.
export const dropFiles = (env, digests) => deleteFiles(env, digests).catch(() => {});
// Uploads of identical bytes may overlap. Hold a short reservation from
// before put through commit. Removal is exclusive and starts only if D1
// names neither a current character nor an upload for this key.
const fileWork = async (db, digest, token, removing) => {
  const result = await db.prepare(`INSERT INTO character_file_work (digest, token, removing, expires_at)
    SELECT ?1, ?2, ?3, unixepoch() + 300
    WHERE NOT EXISTS (SELECT 1 FROM character_file_work WHERE digest = ?1 AND expires_at > unixepoch()
      AND (?3 OR removing))
    AND (NOT ?3 OR NOT EXISTS (SELECT 1 FROM character_published WHERE digest = ?1))`)
    .bind(digest, token, removing ? 1 : 0).run();
  return !!result.meta.changes;
};
const releaseFile = (db, digest, token) => db.prepare("DELETE FROM character_file_work WHERE digest = ? AND token = ?")
  .bind(digest, token);
export const dropUnnamed = async (env, digest) => {
  const token = crypto.randomUUID();
  if (!await fileWork(env.DB, digest, token, true)) return;
  try { await dropFiles(env, [digest]); }
  finally { await releaseFile(env.DB, digest, token).run(); }
};
/** The statement that lists an account's files' digests. */
export const publishedDigests = (env, playerId) => env.DB.prepare("SELECT handle, digest FROM character_published WHERE player_id = ?").bind(playerId);
/** An account's files, before its rows go with it (api.js): the rows are all that names them, so a failure throws and
 *  the account stays to be deleted again. */
export const forgetFiles = async (env, playerId) => {
  const { results } = await publishedDigests(env, playerId).all();
  await deleteFiles(env, results.map((r) => r.digest));
};

const github = async (env, path) => {
  const headers = { accept: "application/vnd.github+json", "user-agent": "oogaboogaland-character-repos", "x-github-api-version": "2022-11-28" };
  if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  const reply = await ask(`https://api.github.com/${path}`, { headers, redirect: "manual", signal: AbortSignal.timeout(FETCH_MS) });
  if (reply.status === 404) return { missing: true };
  if (!reply.ok) throw new Error(`GitHub answered ${reply.status}`);
  return { body: await reply.json() };
};

// A file at an exact commit from GitHub's raw host, read no further than `limit` bytes.
const file = async (full, sha, path, limit) => {
  const reply = await fetch(`https://raw.githubusercontent.com/${full}/${sha}/${path}`, { redirect: "manual", signal: AbortSignal.timeout(FETCH_MS) });
  if (reply.status === 404) throw refusal(`${path} is missing`);
  if (!reply.ok) throw new Error(`${path}: GitHub answered ${reply.status}`);
  const text = await readBody(reply, limit);
  if (text === null) throw refusal(`${path} is larger than ${limit} bytes`);
  return text;
};

// Only the fixed siblings at the verified commit can supply artwork.
// Studio needs a complete validation before writing. During sync retain
// failed references so a rejection cannot be mistaken for withdrawal.
const readDesigns = async (env, full, sha, claimed, errors) => {
  const text = await file(full, sha, MAIN_ROOM_PATH, MAIN_ROOM_BYTES);
  if (!editing(env)) return { primary: parseMainRoom(text) };
  const designs = parseDesigns(text, personalArt(env));
  for (const slot of designs.alternatives) if (slot.file) {
    if (!claimed) throw refusal(MAIN_ROOM_PATH + ": publish Home and claim your door before adding an interior.");
    const { MAX_ART, publication } = globalThis.BL.roomData;
    try {
      const art = await file(full, sha, "main-room/" + slot.file, MAX_ART);
      try { slot.art = JSON.stringify(publication(art)); }
      catch { throw refusal(MAIN_ROOM_PATH + ": check " + slot.file + " with the OBL interior preview and publication limits."); }
      slot.base.interior = await digestOf(slot.art);
    } catch (e) {
      if (!errors || !e.refusal) throw e;
      errors.push(e.message);
    }
  }
  return designs;
};

const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const digestOf = async (text) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
const gzip = async (data) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());

// The handle the cast has for a name in an account's repository: the name itself, or the owner's Ooga where it is the
// handle that Ooga had before (contributor-identities.js `FORMER`), so a rename never waits on the repository.
const castHandleOf = (login) => {
  for (const row of CAST.values()) if ((row.github_login || row.handle).toLowerCase() === login.toLowerCase()) return row.handle;
  return null;
};
const castName = (handle, login) => handle === globalThis.BL.contributorIdentities.formerOf(login) ? castHandleOf(login) || handle : handle;

// What an account published under its Ooga's other name, the former one or the new one a deploy has not brought the
// cast to yet, moves to the name the cast has now, so a rename never leaves a published look unworn.
const moveToCast = async (env, player, guard, args) => {
  const former = globalThis.BL.contributorIdentities.formerOf(player.login), now = former && castHandleOf(player.login);
  if (!now) return [];
  const changes = [];
  for (const other of [former, player.login]) if (other !== now) {
    const row = await env.DB.prepare("SELECT digest FROM character_published WHERE handle = ? AND player_id = ?").bind(other, player.id).first();
    if (!row) continue;
    const moved = await env.DB.prepare("UPDATE OR IGNORE character_published SET handle = ? WHERE handle = ? AND player_id = ? AND " + guard).bind(now, other, player.id, ...args).run();
    if (moved.meta?.changes) changes.push({ handle: now, digest: row.digest });
  }
  return changes;
};

// One character's file, checked: the validator, then whose it is. Returns the parsed model or throws a refusal.
// `open` (open joining) lets in an Ooga the cast does not have, under its owner's own login.
export const validatedCharacter = (text, handle, login, open) => {
  if (new TextEncoder().encode(text).length > baked.LIMITS.bytes) throw refusal(`${handle}: larger than ${baked.LIMITS.bytes} bytes`);
  let data;
  try { data = JSON.parse(text); } catch { throw refusal(`${handle}: not JSON`); }
  const name = castName(handle, login), row = CAST.get(name.toLowerCase()), budget = row || !open ? baked.LIMITS : baked.JOIN_LIMITS;
  const problem = baked.validate(data, budget);
  if (problem) throw refusal(`${handle}: ${problem}`);
  const c = data.character;
  if (c.handle !== handle) throw refusal(`${handle}: its file names ${c.handle}`);
  // A file under the Ooga's former handle, in its owner's own repository, may name the login they had then or none.
  if (handle !== globalThis.BL.contributorIdentities.formerOf(login) && (c.github || c.handle).toLowerCase() !== login.toLowerCase())
    throw refusal(`${handle}: belongs to ${c.github || c.handle}, not ${login}`);
  if (!row && open) {
    if (handle !== login.toLowerCase()) throw refusal(`${handle}: name it ${login.toLowerCase()}, your GitHub login in lower case`);
    if (new TextEncoder().encode(text).length > budget.bytes) throw refusal(`${handle}: larger than ${budget.bytes} bytes`);
    // Its name on the island is the account's, which the island's own rule checks, never the file's.
    if (c.display !== undefined && c.display.toLowerCase() !== handle) throw refusal(`${handle}: leave "display" out; set your display name on the island`);
    return data;
  }
  if (!row) throw refusal(`${handle}: not in the island's cast yet; a new Ooga joins with its joining pull request (docs/make-your-ooga.md, section 8)`);
  if (row.handle !== name || (row.github_login || row.handle).toLowerCase() !== login.toLowerCase()) throw refusal(`${handle}: the island's cast has it as someone else's`);
  return data;
};

export const checkCharacter = (text, handle, login, open = false) => {
  const data = validatedCharacter(text, handle, login, open);
  return { text: JSON.stringify(data), body: data.body };
};
const checkedPublication = async (raw, handle, login, open) => {
  const data = validatedCharacter(raw, handle, login, open);
  const text = JSON.stringify(data), digest = await digestOf(text);
  if (!baked.allowedRevision(data, digest)) throw refusal("Only Portland’s original Gigabrain has a size exception");
  return { text, body: data.body, digest };
};

const tellRoom = (env, changes) => {
  if (!changes.length || !env.ROOM) return Promise.resolve();
  return occupiedRooms(env).then(names => Promise.allSettled(names.map(async name =>
    env.ROOM.getByName(name).charactersPublished(changes)))).catch(() => []);
};

// Every published character of an account back to the island's own copy (a repository gone, private or no longer theirs).
// Account bans include these statements in the same transaction as the ban.
export const withdrawalStatements = (env, playerId, guard = "1", args = []) => {
  const where = " WHERE player_id = ?1 AND " + guard;
  const statement = sql => env.DB.prepare(sql + where).bind(playerId, ...args);
  return [
    statement("SELECT handle, digest FROM character_published"),
    statement("DELETE FROM main_room_backups"),
    statement(`UPDATE main_room_claims SET layout = CASE
      WHEN json_extract(layout,'$.builtIn') IS NOT NULL THEN layout
      WHEN player_id IN (185141343,85768073,289396684) THEN json_object('format',1,'room',room_key,'builtIn',
        CASE player_id WHEN 185141343 THEN 'den' WHEN 85768073 THEN 'office' ELSE 'bedroom' END)
      ELSE NULL END`),
    env.DB.prepare("DELETE FROM appearance_previous" + where + " AND kind = 'room'").bind(playerId, ...args),
    statement("UPDATE character_repos SET outfits = NULL, head = NULL"),
    statement("DELETE FROM character_published"),
  ];
};
export const withdrawAll = async (env, playerId, guard, args) => {
  const [gone] = await env.DB.batch(withdrawalStatements(env, playerId, guard, args));
  await Promise.all(gone.results.map(r => dropUnnamed(env, r.digest)));
  return gone.results.map(({ handle }) => ({ handle, digest: null }));
};

/** A signed-in account's characters under a login it no longer holds, withdrawn (auth.js): the cast's handles are kept
 *  through a rename, but any other was its old login, which someone else may take. */
export const dropRenamed = async (env, player) => {
  const { results } = await env.DB.prepare("SELECT handle, digest FROM character_published WHERE player_id = ?").bind(player.id).all();
  const gone = results.filter((r) => !CAST.has(r.handle.toLowerCase()) && r.handle.toLowerCase() !== player.login.toLowerCase());
  for (const { handle } of gone) await env.DB.prepare("DELETE FROM character_published WHERE handle = ? AND player_id = ?").bind(handle, player.id).run();
  await dropFiles(env, gone.map((r) => r.digest));
  await announce(env, gone.map(({ handle }) => ({ handle, digest: null })));
};

/** Tells the edge's list and the rooms of changes made outside a read. */
export const announce = async (env, changes) => {
  if (!changes.length) return;
  await clearLists();
  await tellRoom(env, changes);
};

// Why an account may publish nothing now, or null. Asked only when there is something new to read.
const today = () => Math.floor(Date.now() / 86400000), BLOCKED = "A moderator has stopped this account publishing characters";
const allowedNow = id => `NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id = ${id})
  AND NOT EXISTS (SELECT 1 FROM island_pauses WHERE name = 'publishing')`;
const belowDailyLimit = `(r.publish_day <> unixepoch() / 86400 OR r.publish_count < ${PUBLISH_PER_DAY})`;
// Check at the write, so a pause or another publication during fitting wins.
const dailyBudget = `${belowDailyLimit} AND (r.check_day <> unixepoch() / 86400 OR r.check_count < ${CHECKS_PER_DAY})`;
export const canWear = `${allowedNow("?1")} AND EXISTS (SELECT 1 FROM character_repos r
  WHERE r.player_id = ?1 AND ${dailyBudget})`;
export const wearProblem = async (env, id) => {
  if (await paused(env, "publishing")) return "paused";
  if (await env.DB.prepare(`SELECT 1 FROM character_repos r WHERE r.player_id = ? AND NOT (${dailyBudget})`).bind(id).first())
    return "daily limit";
};
const heldBack = async (env, playerId) => {
  if (await publishingBlocked(env, playerId)) return BLOCKED;
  if (await paused(env, "publishing")) return "Publishing is paused on the island for now; your newest is read once it resumes";
  const row = await env.DB.prepare("SELECT publish_day, publish_count, check_day, check_count FROM character_repos WHERE player_id = ?").bind(playerId).first();
  if (row && row.publish_day === today() && row.publish_count >= PUBLISH_PER_DAY)
    return `Published ${PUBLISH_PER_DAY} times today, the most a day; your newest is read after midnight UTC`;
  if (row && row.check_day === today() && row.check_count >= CHECKS_PER_DAY)
    return "Daily file check limit reached; trying again after midnight UTC";
  return null;
};

const PETS_PATH = "pets/pets.json";
const readPets = async (repo, sha) => {
  const text = await file(repo, sha, PETS_PATH, 512);
  try {
    const book = JSON.parse(text);
    equipmentWardrobe.repositoryPet(book);
    return equipmentWardrobe.encode(book);
  } catch { throw refusal(`${PETS_PATH}: check format 1, active and the saved sizes`); }
};

const readMovements = async (repo, sha, handle) => {
  const path = `movements/${handle}.json`, text = await file(repo, sha, path, 2048);
  let data;
  try { data = JSON.parse(text); } catch { throw refusal(`${path}: invalid JSON`); }
  if (!globalThis.BL.characterMovements.valid(data))
    throw refusal(`${path}: check format 1 or 2, idleSeconds and the idle, walk and run keys`);
  return JSON.stringify(data);
};

// A repository's head commit by its id: one request, and with `head` a conditional one that GitHub answers 304 (not
// counted against the token's limit) while nothing was pushed. `missing` for a repository gone or private.
const headOf = async (env, repoId, head) => {
  const headers = { accept: "application/vnd.github.sha", "user-agent": "oogaboogaland-character-repos", "x-github-api-version": "2022-11-28" };
  if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  if (head) headers["if-none-match"] = `"${head}"`;
  const reply = await ask(`https://api.github.com/repositories/${repoId}/commits/HEAD`, { headers, redirect: "manual", signal: AbortSignal.timeout(FETCH_MS) });
  if (reply.status === 304) return { unchanged: true };
  if (reply.status === 404) return { missing: true };
  if (reply.status === 409) throw refusal("The repository has no commits yet");
  if (!reply.ok) throw new Error(`GitHub answered ${reply.status}`);
  const sha = (await reply.text()).trim();
  if (!SHA.test(sha)) throw new Error("No head commit");
  return { sha };
};

const publicRepoOf = (info, id) => info && !info.private && info.visibility === "public" &&
  info.owner?.type === "User" && info.owner.id === id;

// A repository called ooga might be unrelated. Require a valid manifest
// before linking it. A linked repository is always followed by id instead.
const discover = async (env, player) => {
  const found = await github(env, `repos/${player.login}/${REPO_NAME}`);
  const info = found.body;
  if (publicRepoOf(info, player.id)) {
    try {
      const { sha } = await headOf(env, info.id, null);
      const manifest = parseManifest(await file(info.full_name, sha, "ooga.json", MANIFEST_BYTES));
      return { body: info, sha, manifest };
    } catch (e) {
      if (!e.refusal) throw e;
      const legacy = await github(env, `repos/${player.login}/ooga-characters`);
      if (!legacy.missing) return legacy;
      throw e;
    }
  }
  return github(env, `repos/${player.login}/ooga-characters`);
};

// A moderator's explicit preview reads the current public head without starting a
// sync, changing the link, or putting the banned player's files back on the island.
export const previewRepositoryCharacter = async (env, player) => {
  if (!characterReposEnabled(env)) return null;
  let found = player.repo_id && await github(env, `repositories/${player.repo_id}`);
  if (!publicRepoOf(found?.body, player.id)) {
    // A banned player can rename on GitHub without signing in again.
    const { body: owner } = await github(env, "user/" + player.id);
    if (owner?.id !== player.id || owner.type !== "User" || typeof owner.login !== "string" || !NAME.test(owner.login)) return null;
    found = await discover(env, owner);
  }
  const info = found.body;
  if (!publicRepoOf(info, player.id)) return null;
  const { sha } = found.sha ? found : await headOf(env, info.id, null);
  if (!sha) return null;
  const { standard, characters } = found.manifest || parseManifest(await file(info.full_name, sha, "ooga.json", MANIFEST_BYTES));
  const login = info.owner.login, primary = castHandleOf(login) || login.toLowerCase();
  const handle = characters.find(h => h === primary) || characters.find(h => castName(h, login) === primary)
    || characters.find(h => (CAST.get(h.toLowerCase())?.github_login || h).toLowerCase() === login.toLowerCase());
  if (!handle) return null;
  const text = await file(info.full_name, sha, characterPath(standard, handle), baked.LIMITS.bytes);
  return { repo: info.full_name, model: validatedCharacter(text, handle, login, openJoining(env)) };
};

// Reads an account's repository, finding it by name when none is known.
// A known one costs one conditional request for its head commit; who owns it and whether it is public is checked again
// when that moves, and at least every VERIFY_EVERY_S. `force` reads everything (Check now). `tell` hears what changed
// (the island room passes its own broadcast). Never throws for GitHub's sake: what went wrong is kept in `error`.
export const syncRepository = async (env, player, { force = false, tell = tellRoom, notify = pushNoticeToRoom, selected = null } = {}) => {
  const playerId = player.id, now = Math.floor(Date.now() / 1000);
  // Take a new generation before fetching GitHub. Compare the generation
  // observed before App discovery too, since it can supply a prefetched head.
  const grant = selected?.installation ?? null, sync = crypto.randomUUID();
  const owns = (id, app) => `EXISTS (SELECT 1 FROM players p WHERE p.id = ${id} AND p.banned_at IS NULL AND
    ((${app} IS NULL AND p.last_login_at > 0) OR EXISTS
      (SELECT 1 FROM character_installations WHERE player_id = p.id AND installation_id = ${app})))`;
  const [started, snapshot] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO character_repos (player_id, sync_id, forced_until)
      SELECT ?1, ?2, ?6 WHERE ${owns("?1", "?3")}
      ON CONFLICT(player_id) DO UPDATE SET sync_id = excluded.sync_id, forced_until = excluded.forced_until
      WHERE (?6 > 0 OR forced_until <= unixepoch())
        AND (?3 IS NULL OR ((repo_id IS NULL OR repo_id = ?4) AND sync_id IS ?5))`)
      .bind(playerId, sync, grant, selected?.body.id ?? null, selected?.generation ?? null, force ? now + 120 : 0),
    env.DB.prepare(`SELECT r.repo_id, r.repo, r.head, r.verified_at, r.error, m.room_key,
        EXISTS (SELECT 1 FROM bedroom_layouts l WHERE l.player_id = r.player_id) AS has_library
      FROM character_repos r LEFT JOIN main_room_claims m USING(player_id) WHERE r.player_id = ?`).bind(playerId),
  ]);
  if (!started.meta.changes) return { error: "Repository access changed", changes: [] };
  const link = snapshot.results[0];
  const current = (id, app, token, limit = false) => `${owns(id, app)} AND EXISTS
    (SELECT 1 FROM character_repos r WHERE r.player_id = ${id} AND r.sync_id = ${token}
      ${limit ? `AND ${belowDailyLimit}` : ""})`;
  const publish = (id, app, token) => `${current(id, app, token, true)} AND ${allowedNow(id)}`;
  let error = link.error ?? null, head = link.head ?? null, repo = link.repo ?? null, repoId = link.repo_id ?? null, verified = link.verified_at ?? 0;
  // A single-file Worker may already have cached the same rejected
  // commit. Re-read it once under the new grammar.
  if (error?.includes("An enabled room may use one standalone room-data.json variation.")) head = null;
  // undefined keeps the previous snapshot, null withdraws it.
  let outfits, decoration, alternatives, checkedFiles = false, checkedHead = null;
  const changes = await moveToCast(env, player, current("?3", "?4", "?5"), [grant, sync]), notices = [];
  // Record every committed step, even if a later step for this handle
  // never runs. A replacement or removal updates the one pending hint.
  const changed = (handle, digest) => {
    const pending = changes.find(row => row.handle === handle);
    if (pending) pending.digest = digest;
    else changes.push({ handle, digest });
  };
  const forget = async () => {
    const gone = await withdrawAll(env, playerId, current("?1", "?2", "?3"), [grant, sync]);
    for (const row of gone) changed(row.handle, null);
    repoId = repo = head = outfits = null;
    verified = 0;
  };
  try {
    let sha = null, missing = false, settled = false;
    if (repoId && !force && !selected && now - verified < (link.room_key ? ROOM_CHECK_S : VERIFY_EVERY_S)) {
      const h = await headOf(env, repoId, head);
      if (h.missing) missing = true;
      else if (h.unchanged || h.sha === head) settled = true;
      else sha = h.sha;
    }
    if (missing) { await forget(); error = null; }
    else if (!settled) {
      const found = selected || (repoId ? await github(env, `repositories/${repoId}`) : await discover(env, player));
      const info = found.body;
      if (found.missing) { await forget(); error = null; }
      else if (!publicRepoOf(info, playerId)) {
        await forget();
        error = `${info.full_name} must be public and belong to your own account`;
      } else {
        const taken = await env.DB.prepare("SELECT player_id FROM character_repos WHERE repo_id = ? AND player_id <> ?").bind(info.id, playerId).first();
        if (taken) throw refusal(`${info.full_name} is already read for another account`);
        if (info.id !== repoId) head = null;
        repoId = info.id; repo = info.full_name; verified = now;
        if (!sha) {
          const h = found.sha ? found : await headOf(env, info.id, selected && !force ? head : null);
          sha = h.unchanged ? head : h.sha;
        }
        if (!sha) throw refusal("The repository has no commits yet");
        if (force || sha !== head) {
          // A limit on publishing never keeps a withdrawn character up.
          // Only mark the head current once this pass can finish.
          let held = await heldBack(env, playerId);
          const { standard, characters: handles, wardrobe, mainRoom, movements, pets } = found.manifest || parseManifest(await file(info.full_name, sha, "ooga.json", MANIFEST_BYTES));
          head = null;
          const problems = [], artErrors = [], kept = new Set();
          let presets, layout, collection = null, skipped = false;
          // One bounded validation pass per changed manifest or forced
          // check, even if all its files are rejected. Keep removals free.
          if (!held && (handles.length || mainRoom)) {
            const counted = await env.DB.prepare(`UPDATE character_repos SET
              check_count = CASE WHEN check_day = ?2 THEN check_count + 1 ELSE 1 END, check_day = ?2
              WHERE player_id = ?1 AND ${current("?1", "?3", "?4")}
              AND (check_day <> ?2 OR check_count < ?5)`).bind(playerId, today(), grant, sync, CHECKS_PER_DAY).run();
            if (!counted.meta.changes) held = "Daily file check limit reached; trying again after midnight UTC";
          }
          // Opting out is a withdrawal even while a publication limit is in force.
          if (!movements || !pets) {
            const cleared = await env.DB.prepare(`UPDATE character_published SET
              movements = CASE WHEN ?2 THEN movements END, pets = CASE WHEN ?3 THEN pets END
              WHERE player_id = ?1 AND ${current("?1", "?4", "?5")} AND ((NOT ?2 AND movements IS NOT NULL) OR (NOT ?3 AND pets IS NOT NULL))
              RETURNING handle, digest`).bind(playerId, movements ? 1 : 0, pets ? 1 : 0, grant, sync).all();
            for (const row of cleared.results) changed(row.handle, row.digest);
          }
          if (pets && handles.length && !held) {
            try { collection = await readPets(info.full_name, sha); }
            catch (e) { if (!e.refusal) throw e; problems.push(e.message); }
          }
          if (!mainRoom) decoration = null;
          else if (!held) {
            try {
              // main_room_relink keeps this player's door across a repository
              // replacement. Read the same files Studio will see after relink.
              ({ primary: layout, alternatives } = await readDesigns(env, info.full_name, sha, link.room_key, artErrors));
            } catch (e) { if (!e.refusal) throw e; problems.push(e.message); }
          }
          if (!wardrobe || !handles.length) outfits = null;
          else if (!held) {
            try { presets = parseOutfits(await file(info.full_name, sha, OUTFITS_PATH, OUTFITS_BYTES)); }
            catch (e) { if (!e.refusal) throw e; problems.push(e.message); }
          }
          for (const named of handles) {
            const handle = castName(named, info.owner.login);
            // Named by its former handle and its own: its own is the one that counts.
            if (handle !== named && handles.some((h) => h.toLowerCase() === handle.toLowerCase())) continue;
            if (held || pets && !collection || wardrobe && !presets || mainRoom && !layout || artErrors.length) { skipped = true; kept.add(handle.toLowerCase()); continue; }
            try {
              const { text, body, digest } = await checkedPublication(await file(info.full_name, sha, characterPath(standard, named), baked.LIMITS.bytes), named, info.owner.login, openJoining(env));
              const old = await env.DB.prepare("SELECT player_id, digest, movements, pets FROM character_published WHERE handle = ?").bind(handle).first();
              if (old && old.player_id !== playerId) throw refusal(`${handle}: published by another account`);
              kept.add(handle.toLowerCase());
              const motion = movements ? await readMovements(info.full_name, sha, named) : null;
              if (old?.digest === digest) {
                if (old.movements === motion && old.pets === collection) continue;
                // Changing companions or loops leaves the immutable body, its receipt and its pet timestamp alone.
                const [written, , visible] = await env.DB.batch([
                  env.DB.prepare(`UPDATE character_published SET movements = ?1, pets = ?7 WHERE player_id = ?2 AND handle = ?3
                    AND digest = ?4 AND movements IS ?5 AND pets IS ?8 AND ${publish("?2", "?6", "?9")}`)
                    .bind(motion, playerId, handle, digest, old.movements, grant, collection, old.pets, sync),
                  env.DB.prepare(`UPDATE character_repos SET head = NULL, publish_count = CASE WHEN publish_day = ?2 THEN publish_count + 1 ELSE 1 END,
                    publish_day = ?2 WHERE player_id = ?1 AND changes() > 0`).bind(playerId, today()),
                  ...(bodyPilot(env) && env.OOGA_PLUS_PETS === "1" ? [
                    env.DB.prepare("SELECT digest FROM ooga_appearances WHERE handle = ?").bind(handle)
                  ] : []),
                ]);
                if (!written.meta.changes) held = await heldBack(env, playerId) || "Repository changed during publication";
                else changed(handle, visible?.results[0]?.digest || digest);
                continue;
              }
              // Record a receipt in the same transaction as the actual publication, not for a webhook or an
              // unchanged file. Recheck the row inside the write to handle a push and a sweep racing, and the block, which
              // a moderator may have set since `heldBack`.
              // The bucket still drops a replaced object. Keep just the prior
              // compressed copy in the bounded D1 slot, in this same batch.
              const packed = await gzip(text);
              const prior = old && env.CHARACTERS ? await env.CHARACTERS.get(fileKey(old.digest)) : null;
              const bytes = prior && new Uint8Array(await prior.arrayBuffer());
              if (env.CHARACTERS) {
                if (!await fileWork(env.DB, digest, sync, false)) throw new Error("File cleanup in progress");
                try { await env.CHARACTERS.put(fileKey(digest), packed); }
                catch (e) { await releaseFile(env.DB, digest, sync).run(); throw e; }
              }
              const url = `https://github.com/${repo.split("/").map(encodeURIComponent).join("/")}/commit/${sha}`;
              const stored = (key, token) => env.CHARACTERS ? `AND EXISTS (SELECT 1 FROM character_file_work
                WHERE digest = ${key} AND token = ${token} AND removing = 0 AND expires_at > unixepoch())` : "";
              const result = await env.DB.batch([
                env.DB.prepare(`INSERT OR IGNORE INTO character_update_notices (player_id, created_at, handle, commit_sha, digest, url)
                  SELECT ?1, ?2, ?3, ?4, ?5, ?6
                  WHERE EXISTS (SELECT 1 FROM players WHERE id = ?1 AND last_login_at > 0 AND banned_at IS NULL)
                    AND NOT EXISTS (SELECT 1 FROM character_published WHERE handle = ?3 AND (player_id <> ?1 OR digest = ?5))
                    AND ${publish("?1", "?7", "?8")} ${stored("?5", "?8")}`)
                  .bind(playerId, now, handle, sha, digest, url, grant, sync),
                env.DB.prepare(`INSERT INTO character_published (handle, player_id, digest, body, commit_sha, data, published_at, movements, pets) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?9, ?10
                  WHERE ${publish("?2", "?8", "?11")} ${stored("?3", "?11")}
                  ON CONFLICT(handle) DO UPDATE SET digest = excluded.digest, body = excluded.body, commit_sha = excluded.commit_sha, data = excluded.data, published_at = excluded.published_at, movements = excluded.movements, pets = excluded.pets
                  WHERE character_published.player_id = excluded.player_id AND character_published.digest <> excluded.digest`)
                  .bind(handle, playerId, digest, body, sha, env.CHARACTERS ? EMPTY : packed, now, grant, motion, collection, sync),
                env.DB.prepare(`INSERT INTO character_repos (player_id, publish_day, publish_count)
                  SELECT ?1, ?2, 1 WHERE changes() > 0 ON CONFLICT(player_id) DO UPDATE
                  SET head = NULL, publish_count = CASE WHEN publish_day = ?2 THEN publish_count + 1 ELSE 1 END, publish_day = ?2`).bind(playerId, today()),
                ...retainNoticeStatements(env.DB, playerId, now),
                ...(!bytes || bytes.length > 1900000 ? [] : [env.DB.prepare(`UPDATE appearance_previous SET data = ?1
                  WHERE kind = 'character' AND subject = ?2 AND player_id = ?3 AND digest = ?4 AND length(data) = 0`)
                  .bind(bytes, handle, playerId, old.digest)]),
                ...(env.CHARACTERS ? [releaseFile(env.DB, digest, sync)] : []),
              ]).catch(async e => {
                if (env.CHARACTERS) await releaseFile(env.DB, digest, sync).run().catch(() => {});
                await dropUnnamed(env, digest).catch(() => {});
                throw e;
              });
              if (result[1].meta.changes) {
                changed(handle, digest);
                if (old) await dropUnnamed(env, old.digest);
              } else {
                await dropUnnamed(env, digest);
                held = await heldBack(env, playerId) || "Repository changed during publication";
              }
              if (result[0].meta.changes) {
                const row = await env.DB.prepare(`SELECT id, handle, url, created_at FROM character_update_notices
                  WHERE player_id = ? AND handle = ? AND commit_sha = ? AND digest = ?`).bind(playerId, handle, sha, digest).first();
                if (row) notices.push(characterNotice(row));
              }
            } catch (e) {
              if (!e.refusal) throw e;
              problems.push(e.message);
              // An invalid file changes nothing: its last good revision stays published.
              const old = await env.DB.prepare("SELECT player_id FROM character_published WHERE handle = ?").bind(handle).first();
              if (old?.player_id === playerId) kept.add(handle.toLowerCase());
            }
          }
          // A character the manifest no longer names goes back to the island's own copy.
          const { results } = await env.DB.prepare("SELECT handle, digest FROM character_published WHERE player_id = ?").bind(playerId).all();
          for (const { handle, digest } of results) if (!kept.has(handle.toLowerCase())) {
            const removed = await env.DB.prepare(`DELETE FROM character_published WHERE handle = ?1 AND player_id = ?2
              AND digest = ?3 AND ${current("?2", "?4", "?5")}`).bind(handle, playerId, digest, grant, sync).run();
            if (!removed.meta.changes) continue;
            changed(handle, null);
            await dropUnnamed(env, digest);
          }
          if (layout && !held && !problems.length) decoration = layout;
          problems.push(...artErrors);
          if (presets && !held && !problems.length) outfits = JSON.stringify(presets);
          if (!held) {
            head = sha;
            checkedFiles = true;
            // Only this read can attest that the body pass ran. A rejected
            // body is repairable, a skipped one has not been compared.
            if (!skipped) checkedHead = sha;
          }
          error = held || (problems.length ? problems.join("; ").slice(0, 500) : null);
        }
      }
    }
  } catch (e) {
    error = e.refusal ? e.message.slice(0, 500) : "GitHub could not be read just now; trying again later";
  }
  // The final transaction can consume this generation only once. Pass
  // the new token to the door writes so a failed comparison authorizes
  // neither a claim nor a withdrawal. An intervening pause allows removals.
  // An unchanged response must not restore a cached head invalidated
  // by backup settlement while the request was in flight.
  const committed = crypto.randomUUID(), permitted = allowedNow("?1");
  const update = env.DB.prepare(`UPDATE character_repos SET repo_id = ?2, repo = ?3, forced_until = 0,
    head = CASE WHEN ${permitted} AND (?16 OR head IS NOT NULL) THEN ?4 END, verified_at = ?5, checked_at = ?6,
    error = CASE WHEN EXISTS (SELECT 1 FROM character_blocks WHERE player_id = ?1) THEN ?12
      WHEN NOT (${permitted}) AND ?7 IS NULL THEN ?13 ELSE ?7 END,
    outfits = CASE WHEN EXISTS (SELECT 1 FROM character_blocks WHERE player_id = ?1) THEN NULL
      WHEN ?10 AND (?8 IS NULL OR (${permitted})) THEN ?8 ELSE outfits END,
    sync_id = CASE WHEN ?14 OR (${permitted}) THEN ?15 ELSE sync_id END
    WHERE player_id = ?1 AND ${current("?1", "?9", "?11")}`)
    .bind(playerId, repoId, repo, head, verified, now, error, outfits ?? null, grant, outfits === undefined ? 0 : 1,
      sync, BLOCKED, "Publishing is paused on the island for now; your newest is read once it resumes", decoration ? 0 : 1, committed, checkedFiles ? 1 : 0);
  // Relinking clears the previous decor, but never changes the assigned door.
  if (editing(env) && decoration && link.room_key) decoration.room = link.room_key;
  const key = decoration?.room;
  const replacing = key && !link.room_key ? (await inactiveRooms(env, key, playerId)).get(key) : null;
  // An established assignment wins over the file's key. Recheck the
  // assignment in the same batch as the generation that read this file.
  const following = editing(env) && link.room_key && decoration && repoId === link.repo_id;
  const room = following ? await publication(env.DB, playerId, repoId, link.room_key, decoration, committed, alternatives) :
    decoration !== undefined && repoId ? publishRoom(env.DB, playerId, repoId, decoration, replacing?.id, committed) : [];
  // A library can outlive its door. A refused push (undefined) preserves
  // it intact unless the repository itself was detached. Only an accepted
  // replacement or withdrawal may retire the artwork outside publication.
  if (!following && link.has_library && (link.repo_id !== repoId || decoration !== undefined))
    room.push(...detachArt(env.DB, "SELECT player_id FROM character_repos WHERE player_id = ? AND sync_id = ?", playerId, committed));
  if (!following && decoration && alternatives?.length && repoId)
    room.push(...provision(env.DB, playerId, repoId, decoration, alternatives.filter(s => !s.file || s.art), committed));
  const result = await env.DB.batch([update, ...(room || []),
    env.DB.prepare("SELECT error, head FROM character_repos WHERE player_id = ?").bind(playerId)]);
  // Earlier handle transactions stand even when another read finished
  // the link. Still invalidate lists and send their revision hints.
  const superseded = !result[0].meta.changes;
  if (superseded) {
    error = "Repository changed during publication";
    // A newer read may already have restored a withdrawn handle. Do not
    // send a late removal over its current revision.
    for (const change of changes) {
      const latest = await env.DB.prepare(`SELECT digest FROM ${publicBodies(env)} WHERE handle = ?`).bind(change.handle).first();
      change.digest = latest?.digest ?? null;
    }
  } else ({ error, head } = result.at(-1).results[0]);
  // A per-file rejection can accompany an accepted sibling. Still retry
  // that sibling if an intervening owner edit won the library version.
  if (!superseded && decoration && (following ? !room || !result[1].meta.changes :
      !error && !result[2].meta.changes && !result[4].meta.changes)) {
    error = following ? "Room changed during publication. Check again." : "This door is taken or you already have a room or a pending claim.";
    await env.DB.prepare("UPDATE character_repos SET error = ?, head = CASE WHEN ? THEN NULL ELSE head END WHERE player_id = ? AND sync_id = ?")
      .bind(error, following ? 1 : 0, playerId, committed).run();
  }
  if (changes.length) await clearLists();
  // Room-driven sweeps use their in-object charactersPublished callback.
  if (tell === tellRoom && room?.length && !changes.length && result.slice(1, -1).some(r => r.meta.changes))
    await refreshBedroomAccess(env);
  await tell(env, changes);
  for (const notice of notices) await Promise.resolve().then(() => notify(env, playerId, notice)).catch(() => {});
  return { repo, head, error, checkedAt: now, changes, checkedHead: superseded ? null : checkedHead };
};

// Claims an account's next read: true when it was last read at or before `before`, so two callers at once read it once.
const claim = async (env, playerId, now, before) => !!(await env.DB.prepare(`INSERT INTO character_repos (player_id, checked_at) VALUES (?, ?)
  ON CONFLICT(player_id) DO UPDATE SET checked_at = excluded.checked_at WHERE character_repos.checked_at <= ?`).bind(playerId, now, before).run()).meta?.changes;

// The island room's one-minute sweep, while players are connected: each connected account with a repository is read
// again (one conditional request) at most every SWEEP_EVERY_S, so a push shows for its owner and the players around
// them within about a minute, with no timer of its own and nothing while the room is empty. A sweep reads at most
// SWEEP_MAX accounts, the longest unread first, and starts none past SWEEP_BUDGET_MS, so a slow GitHub never holds
// the room's alarm for long.
export const sweepRepositories = async (env, ids, tell, notify) => {
  if (!characterReposEnabled(env) || !ids.length) return 0;
  const started = Date.now(), now = Math.floor(started / 1000), list = ids.slice(0, 64);
  const { results } = await env.DB.prepare(`SELECT r.player_id AS id, p.login FROM character_repos r JOIN players p ON p.id = r.player_id
    WHERE r.repo_id IS NOT NULL AND r.checked_at <= ? AND r.player_id IN (${list.map(() => "?").join(",")})
    ORDER BY r.checked_at LIMIT ${SWEEP_MAX}`).bind(now - SWEEP_EVERY_S, ...list).all();
  let read = 0;
  for (const row of results) {
    if (Date.now() - started > SWEEP_BUDGET_MS) break;
    if (await claim(env, row.id, now, now - SWEEP_EVERY_S)) { await syncRepository(env, { id: row.id, login: row.login }, { tell, notify }); read++; }
  }
  return read;
};

// POST /api/characters/push: a repository webhook's or the island App's nudge (docs/make-your-ooga.md section 10).
// Only a GitHub-confirmed installation can introduce a player before sign-in.
// Never enumerate its repositories. Test only the personal names, or the
// owner's one existing link by id, including after a repository rename.
const positive = n => Number.isSafeInteger(n) && n > 0;
const PAGE_SIZE = 5;
const candidate = async (env, jwt, installation, repoId) => {
  const owner = installation.account;
  for (const path of repoId ? ["repositories/" + repoId] : ["repos/" + owner.login + "/ooga", "repos/" + owner.login + "/ooga-characters"]) {
    const { body } = await github(env, path);
    if (!positive(body?.id) || body.private !== false || body.visibility !== "public" || body.owner?.type !== "User" ||
      body.owner.id !== owner.id || body.owner.login.toLowerCase() !== owner.login.toLowerCase() ||
      !body.full_name.startsWith(body.owner.login + "/") || repoId && repoId !== body.id) continue;
    const selected = await appRead(jwt, "repos/" + body.full_name + "/installation");
    if (selected?.id !== installation.id || selected.suspended_at) continue;
    if (repoId) return { body, installation: installation.id };
    try {
      const { sha } = await headOf(env, body.id, null);
      if (!sha) continue;
      const manifest = parseManifest(await file(body.full_name, sha, "ooga.json", MANIFEST_BYTES));
      return { body, sha, manifest, installation: installation.id };
    } catch (e) { if (!e.refusal) throw e; }
  }
  return null;
};

// A login establishes its own public link. Losing App access only removes
// publications that depend on the App alone. Preserve any Commons name.
const stopWatching = async (env, id) => {
  const db = env.DB;
  const only = "SELECT p.id FROM character_installations w JOIN players p ON p.id = w.player_id WHERE w.installation_id = ? AND p.last_login_at = 0";
  const [door, gone] = await db.batch([
    db.prepare("SELECT room_key FROM main_room_claims WHERE player_id IN (" + only + ")").bind(id),
    db.prepare("SELECT handle, digest FROM character_published WHERE player_id IN (" + only + ")").bind(id),
    db.prepare("DELETE FROM character_published WHERE player_id IN (" + only + ")").bind(id),
    db.prepare(`INSERT OR REPLACE INTO character_detached_budget
      SELECT player_id, publish_day, publish_count FROM character_repos
      WHERE publish_day = unixepoch() / 86400 AND publish_count > 0 AND player_id IN (${only})`).bind(id),
    db.prepare(`INSERT OR REPLACE INTO character_detached_checks
      SELECT player_id, check_day, check_count FROM character_repos
      WHERE check_day = unixepoch() / 86400 AND check_count > 0 AND player_id IN (${only})`).bind(id),
    ...detachArt(db, only, id),
    db.prepare("DELETE FROM character_repos WHERE player_id IN (" + only + ")").bind(id),
    db.prepare(`DELETE FROM players WHERE banned_at IS NULL AND display IS NULL AND id IN (${only})
      AND NOT EXISTS (SELECT 1 FROM player_profiles WHERE player_id = players.id)
      AND NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id = players.id)`).bind(id),
    db.prepare("DELETE FROM character_installations WHERE installation_id = ?").bind(id),
  ]);
  if (gone.results.length) {
    await dropFiles(env, gone.results.map(row => row.digest));
    await announce(env, gone.results.map(row => ({ handle: row.handle, digest: null })));
  } else if (door.results.length) await refreshBedroomAccess(env);
};

const watchInstallation = async (env, jwt, id, installation) => {
  if (!positive(id)) return;
  const db = env.DB;
  const previous = await db.prepare("SELECT player_id FROM character_installations WHERE installation_id = ?").bind(id).first();
  if (installation === undefined) installation = await appRead(jwt, "app/installations/" + id);
  if (!installation) {
    if (previous) await stopWatching(env, id);
    return;
  }
  const owner = installation.account;
  if (installation.id !== id || !positive(owner?.id) || owner.type !== "User" || typeof owner.login !== "string" || !NAME.test(owner.login) ||
      excludedContributor(owner.login, owner.id) || previous?.player_id && previous.player_id !== owner.id) return;
  if (previous && !previous.player_id) {
    await db.prepare("UPDATE character_installations SET checked_at = unixepoch() WHERE installation_id = ?").bind(id).run();
    return;
  }
  const row = await db.prepare(`SELECT p.login, p.banned_at, p.last_login_at, r.repo_id, r.sync_id FROM players p
    LEFT JOIN character_repos r ON r.player_id = p.id
    WHERE p.id = ?`).bind(owner.id).first();
  if (row?.banned_at != null || await publishingBlocked(env, owner.id)) {
    if (previous) await stopWatching(env, id);
    return;
  }
  const found = !installation.suspended_at && await candidate(env, jwt, installation, row?.repo_id);
  if (!found) {
    if (previous) await stopWatching(env, id);
    return;
  }
  const decision = await accountDecision(env, owner);
  if (!decision.character || decision.joined && !row?.last_login_at && await paused(env, "joining")) {
    if (previous && decision.fresh && !decision.character) await stopWatching(env, id);
    return;
  }
  const { body } = found;
  // Old installations predate deletion tracking. Only an existing island
  // account can adopt one. Repeat this gate in the write in case of erasure.
  const installed = Math.floor(Date.parse(installation.created_at) / 1000) || 0;
  // Do not replace an existing link or recreate an erased player during
  // discovery. First island login upgrades the same row in place.
  const now = Math.floor(Date.now() / 1000);
  const result = await db.batch([
    db.prepare(`INSERT INTO players (id, login, created_at, last_login_at)
      SELECT ?1, ?2, ?3, 0 WHERE NOT EXISTS (SELECT 1 FROM character_installations WHERE installation_id = ?4 AND player_id IS NULL)
      AND NOT EXISTS (SELECT 1 FROM character_pending_erasure WHERE player_id = ?1)
      AND (?6 > (SELECT started_at FROM character_app_scan) OR EXISTS (SELECT 1 FROM players WHERE id = ?1 AND last_login_at > 0))
      AND NOT EXISTS (SELECT 1 FROM character_repos WHERE repo_id = ?5 AND player_id <> ?1)
      ON CONFLICT(id) DO UPDATE SET login = excluded.login WHERE players.banned_at IS NULL AND players.login <> excluded.login`)
      .bind(owner.id, owner.login, now, id, body.id, installed),
    db.prepare(`INSERT INTO character_installations (installation_id, player_id, checked_at)
      SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM players WHERE id = ?2 AND banned_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM character_pending_erasure WHERE player_id = ?2)
      AND (?5 > (SELECT started_at FROM character_app_scan) OR EXISTS (SELECT 1 FROM players WHERE id = ?2 AND last_login_at > 0))
      AND NOT EXISTS (SELECT 1 FROM character_repos WHERE player_id = ?2 AND repo_id <> ?4 OR repo_id = ?4 AND player_id <> ?2)
      AND NOT EXISTS (SELECT 1 FROM character_installations WHERE installation_id = ?1 AND player_id IS NULL)
      ON CONFLICT(player_id) DO UPDATE SET installation_id = excluded.installation_id, checked_at = excluded.checked_at`)
      .bind(id, owner.id, now, body.id, installed),
  ]);
  if (!result[1].meta.changes) return;
  if (row && row.login !== owner.login) await dropRenamed(env, owner);
  if (await claim(env, owner.id, now, now - NUDGE_GAP_S))
    await syncRepository(env, owner, { selected: { ...found, generation: row?.sync_id } });
};

// If an account was erased before its first scan, turn the temporary
// suppression into the same installation-only record a linked deletion leaves.
const settleErasure = async (env, jwt, row) => {
  const db = env.DB, { player_id: id, erased_at: at } = row;
  await db.prepare("UPDATE character_pending_erasure SET checked_at = unixepoch() WHERE player_id = ?").bind(id).run();
  const { body } = await github(env, "user/" + id);
  if (body && (body.id !== id || !NAME.test(body.login))) return;
  const grant = body && await appRead(jwt, "users/" + body.login + "/installation");
  if (grant && (grant.account?.id !== id || !positive(grant.id))) return;
  const writes = [];
  if (grant && !(Date.parse(grant.created_at) >= (at + 1) * 1000)) {
    writes.push(db.prepare(`INSERT OR IGNORE INTO character_installations (installation_id, checked_at)
      SELECT ?, unixepoch() FROM character_pending_erasure WHERE player_id = ? AND erased_at = ?`).bind(grant.id, id, at));
  }
  writes.push(db.prepare("DELETE FROM character_pending_erasure WHERE player_id = ? AND erased_at = ?").bind(id, at));
  await db.batch(writes);
};

// Bound the work even when a player has not visited in months. Recheck an
// old link separately so missed uninstall events cannot leave it behind.
export const scanInstallations = async env => {
  if (!characterReposEnabled(env) || !appConfigured(env)) return;
  const db = env.DB, jwt = await appJwt(env);
  const { page } = await db.prepare("SELECT page FROM character_app_scan").first();
  const list = await appRead(jwt, "app/installations?per_page=" + PAGE_SIZE + "&page=" + page);
  if (!Array.isArray(list) || list.length > PAGE_SIZE) throw new Error("Invalid installation list");
  const stale = await db.prepare("SELECT installation_id FROM character_installations WHERE checked_at < unixepoch() - 600 ORDER BY checked_at LIMIT 1").first();
  await db.prepare("DELETE FROM character_detached_budget WHERE publish_day < unixepoch() / 86400").run();
  await db.prepare("DELETE FROM character_file_work WHERE expires_at <= unixepoch()").run();
  await db.prepare("DELETE FROM character_detached_checks WHERE check_day < unixepoch() / 86400").run();
  await db.prepare("DELETE FROM character_app_deliveries WHERE received_at <= unixepoch() - 86400").run();
  const pending = await db.prepare("SELECT player_id, erased_at FROM character_pending_erasure ORDER BY checked_at LIMIT 1").first();
  const jobs = list.map(item => watchInstallation(env, jwt, item.id, item));
  if (pending) jobs.push(settleErasure(env, jwt, pending));
  // Rotate even when this page already checks the oldest grant. A paused
  // account or a failed lookup must not starve missed uninstalls behind it.
  if (stale) {
    await db.prepare("UPDATE character_installations SET checked_at = unixepoch() WHERE installation_id = ?").bind(stale.installation_id).run();
    if (!list.some(item => item.id === stale.installation_id)) jobs.push(watchInstallation(env, jwt, stale.installation_id));
  }
  const results = await Promise.allSettled(jobs);
  await db.prepare("UPDATE character_app_scan SET page = ?, scanned_at = unixepoch() WHERE page = ?")
    .bind(list.length === PAGE_SIZE ? page + 1 : 1, page).run();
  if (results.some(result => result.status === "rejected")) throw new Error("An installation check failed");
};

const nudgeInstallation = async (env, id) => {
  if (!positive(id) || !appConfigured(env)) return;
  const slot = await env.DB.prepare("UPDATE character_app_scan SET nudged_at = unixepoch() WHERE nudged_at <= unixepoch() - 10").run();
  if (slot.meta.changes) await watchInstallation(env, await appJwt(env), id);
};

// GitHub signs the payload, not the delivery or event headers. Deduplicate
// by authenticated content so a different header cannot replay the same work.
const appDelivery = async (env, request, payload) => {
  const signature = request.headers.get("x-hub-signature-256");
  if (payload === null || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const bytes = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", bytes.encode(env.CHARACTER_APP_WEBHOOK_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const mac = Uint8Array.from(signature.slice(7).match(/../g), pair => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", key, mac, payload);
};

const firstDelivery = async (db, payload) => {
  const [added] = await db.batch([
    db.prepare(`INSERT INTO character_app_deliveries (fingerprint) VALUES (?)
      ON CONFLICT(fingerprint) DO UPDATE SET received_at = unixepoch() WHERE received_at <= unixepoch() - 86400`)
      .bind(hex(await crypto.subtle.digest("SHA-256", payload))),
    db.prepare(`DELETE FROM character_app_deliveries WHERE rowid IN
      (SELECT rowid FROM character_app_deliveries ORDER BY received_at DESC, rowid DESC LIMIT -1 OFFSET 4096)`),
  ]);
  return added.meta.changes > 0;
};

// An unsigned nudge can request a fresh read, never supply a login, a
// repository path or a revision. Unknown App hints share one global limit.
const handlePush = async (request, env, ctx) => {
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405, { allow: "POST" });
  if (env.CHARACTER_PUSH_LIMITER) {
    const { success } = await env.CHARACTER_PUSH_LIMITER.limit({ key: request.headers.get("cf-connecting-ip") || "unknown" });
    if (!success) return json({ error: "Too many nudges" }, 429, { "retry-after": "60" });
  }
  const event = request.headers.get("x-github-event");
  if (event === "ping") return json({ ok: true });
  if (event !== "push" && event !== "installation" && event !== "installation_repositories") return json({ ignored: true }, 202);
  const target = Number(request.headers.get("x-github-hook-installation-target-id"));
  const signed = env.CHARACTER_APP_WEBHOOK_SECRET && (event !== "push" ||
    target === Number(env.CHARACTER_APP_ID) || request.headers.has("x-hub-signature-256"));
  let text;
  if (signed) {
    const payload = await readBody(request, PUSH_BYTES, true);
    if (!await appDelivery(env, request, payload)) return json({ error: "Invalid delivery" }, 401);
    if (!await firstDelivery(env.DB, payload)) return json({ ignored: true }, 202);
    text = new TextDecoder().decode(payload);
  }
  const known = id => positive(id) ? env.DB.prepare(`SELECT p.id, p.login, p.last_login_at, w.installation_id
    FROM character_repos r JOIN players p ON p.id = r.player_id LEFT JOIN character_installations w ON w.player_id = p.id
    WHERE r.repo_id = ?`).bind(id).first() : null;
  let row = !signed && event === "push" && target !== Number(env.CHARACTER_APP_ID) && await known(target), body;
  if (!row) {
    try { body = JSON.parse((text ?? await readBody(request, PUSH_BYTES)) || "null"); } catch { /* Ignore malformed hints. */ }
    if (event === "push") row = await known(body?.repository?.id);
  }
  if (row?.last_login_at) {
    const now = Math.floor(Date.now() / 1000);
    if (await claim(env, row.id, now, now - NUDGE_GAP_S)) ctx?.waitUntil(syncRepository(env, row).catch(() => {}));
  } else if (ctx && (signed || !env.CHARACTER_APP_WEBHOOK_SECRET)) ctx.waitUntil(nudgeInstallation(env, row?.installation_id || body?.installation?.id).catch(() => {}));
  return json({ ok: true }, 202);
};

// From /api/me: a found repository is read again at most every READ_EVERY_S, and an account without one is looked for
// at most every LOOK_EVERY_S, so a player who never makes one costs one GitHub request a day.
export const syncOnVisit = async (env, player) => {
  if (!characterReposEnabled(env)) return;
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare("SELECT repo_id, checked_at FROM character_repos WHERE player_id = ?").bind(player.id).first();
  if (row && now - row.checked_at < (row.repo_id ? READ_EVERY_S : LOOK_EVERY_S)) return;
  // Claimed first, so two pages at once read it once.
  const claimed = await env.DB.prepare(`INSERT INTO character_repos (player_id, checked_at) VALUES (?, ?)
    ON CONFLICT(player_id) DO UPDATE SET checked_at = excluded.checked_at WHERE character_repos.checked_at = ?`).bind(player.id, now, row ? row.checked_at : -1).run();
  if (claimed.meta?.changes) await syncRepository(env, player);
};

const status = async (env, playerId) => {
  const link = await env.DB.prepare("SELECT repo_id, repo, head, checked_at, error, outfits FROM character_repos WHERE player_id = ?").bind(playerId).first();
  const bodies = bodyPilot(env);
  const savedPets = bodies && env.OOGA_PLUS_PETS === "1";
  const worn = bodies ? `, studio_switched AS switched, movements,
    ${savedPets ? "EXISTS (SELECT 1 FROM ooga_body_worn w WHERE w.handle = c.handle AND w.player_id = c.player_id AND w.model_digest IS NOT NULL AND w.pet_digest IS NOT NULL) AS paired," : ""}
    (SELECT token FROM appearance_owners WHERE player_id = c.player_id) AS token,
    EXISTS (SELECT 1 FROM appearance_quarantine q WHERE q.kind = 'character'
      AND q.player_id = c.player_id AND q.subject = c.handle) AS restricted,
    (SELECT digest FROM ooga_body_worn WHERE player_id = c.player_id AND handle = c.handle) AS worn` : "";
  const { results } = await env.DB.prepare(`SELECT handle, digest, commit_sha, published_at, pets${worn}
    FROM character_published c WHERE player_id = ? ORDER BY handle`).bind(playerId).all();
  // Invalidate an open fitting when the active decision changes. An older
  // hold on this handle alone says nothing about the selected edition.
  const decisions = bodies && await visibleRevisions(env.DB, results.filter(r => r.restricted)
    .map(r => ({ ...r, kind: "character", subject: r.handle, digest: r.worn || r.digest })));
  return { repository: link?.repo || null, repositoryId: link?.repo_id || null, head: link?.head || null, checkedAt: link?.checked_at || null, error: link?.error || null,
    ...(bodies ? { bodies: true } : null), ...(savedPets ? { savedPets: true } : null),
    ...(outfitPilot(env) ? { savedOutfits: true } : null),
    ...(transitionPilot(env) ? { transitionReport: true } : null),
    characters: results.map((r) => ({ handle: r.handle, digest: r.digest, commit: r.commit_sha, publishedAt: r.published_at,
      ...(decisions && decisions.some(d => d.subject === r.handle && d.revoked) ? { held: true } : null),
      ...(r.paired && r.pets && !r.restricted ? { canEditPet: true } : null),
      ...(r.worn ? { worn: r.worn } : r.switched ? { returned: true } : null), ...(r.pets ? { pets: JSON.parse(r.pets) } : null) })),
    outfits: link?.outfits && results.length ? JSON.parse(link.outfits) : null, outfitLimit: OUTFITS_MAX,
    save: { available: appConfigured(env), install: installUrl(env) } };
};

// The bell alone asks about the layout. Use the last successful manifest head, which can be newer
// than an unchanged body's publication. Never download a builder or turn a failed read into a gap.
const presentAt = async (base, path, signal) => {
  try {
    const reply = await fetch(base + path, { method: "HEAD", redirect: "manual", signal });
    return reply.status === 200 ? true : reply.status === 404 ? false : null;
  } catch { return null; }
};

// Only confirm the publication that is actually visible, still under
// this owner at the checked head. A restored revision may share a digest.
// A reviewed OBL backup says nothing about the bytes behind repo headers.
const migrationProgress = async (env, player, handle, state) => {
  const body = state.characters.find(c => c.handle.toLowerCase() === handle.toLowerCase());
  if (!body || !state.migration?.named) return null;
  // Check the source against the synced head and the public appearance
  // against moderation. A saved edition can differ from the source.
  const row = await env.DB.prepare(`SELECT 'character' AS kind, c.handle AS subject, c.digest, c.movements, c.pets, o.token
    FROM character_published p JOIN ${publicBodies(env)} c USING(player_id, handle)
    JOIN appearance_owners o USING(player_id) JOIN character_repos r USING(player_id)
    WHERE p.player_id = ? AND p.handle = ? AND p.digest = ? AND r.repo_id = ? AND r.head = ? AND r.error IS NULL`)
    .bind(player.id, body.handle, body.digest, state.repositoryId, state.head).first();
  if (!row) return null;
  const [visible] = await visibleRevisions(env.DB, [row]);
  if (visible.revoked || visible.digest !== row.digest) return { live: false, reviewedBackup: false };
  const pin = fallbackPins.characters[handle] || fallbackPins.archives?.[handle];
  return { live: true, reviewedBackup: pin?.ownerId === player.id && pin.repositoryId === state.repositoryId };
};

const migrationStatus = async (env, player, handle, state) => {
  const { head, repository, repositoryId, error, characters } = state;
  if (!repositoryId || !repository || !SHA.test(head) || error) return null;
  let layout = null;
  try {
    if (!await allowed(env.CHARACTER_READ_LIMITER, "migration:" + player.id)) return null;
    const { standard, characters: names } = parseManifest(await file(repository, head, "ooga.json", MANIFEST_BYTES));
    const own = handle.toLowerCase();
    const named = names.find(h => h.toLowerCase() === own) ||
      names.find(h => castName(h, player.login).toLowerCase() === own);
    layout = { standard, named: named || null };
    if (named && state.canExport && characters.some(c => c.handle.toLowerCase() === own)) {
      const base = `https://raw.githubusercontent.com/${repository}/${head}/` + characterPath(standard, named).replace("character.json", "");
      const files = CAST.get(own).migration_files, signal = AbortSignal.timeout(3000);
      // At most five headers under one deadline. Keep source separate for older clients.
      const [source, ...assets] = await Promise.all(["src/" + named + ".js", ...files].map(path => presentAt(base, path, signal)));
      layout.source = source;
      layout.files = Object.fromEntries(files.map((path, i) => [path, assets[i]]));
    }
  } catch { /* The owner can still see their last sync and retry. */ }
  return layout;
};

// POST /api/characters/repo/save: the studio's Save for a character its owner publishes from their repository. The page
// bakes the Ooga as it is now dressed (character-baked.js, with `made` naming the island's code and the look it wears)
// and sends `{ handle, base, character }`, `base` the digest it was editing (null: none published yet). The Worker checks
// the file as it checks one read from the repository, reads the repository first if it has moved since (so a push the
// island has not read yet is never written over), refuses with 409 when the character is no longer at `base`, and
// commits it through the island's GitHub App. A collection edit also pins the branch head
// and can be saved on its own without baking or replacing the body. Then it reads the repository
// at once, so the new revision is published and every page around shows it without waiting for the webhook.
export const saveCharacter = async (request, env, player) => {
  if (!appConfigured(env)) return json({ error: "Saving to repositories is not set up here" }, 503);
  const now = Math.floor(Date.now() / 1000);
  // At most one save every SAVE_EVERY_S an account, claimed so two tabs at once save once. Its own timestamp, which
  // only the player's own saves move, so neither a check just before it nor anything anyone else sends keeps it refusing.
  const claimed = await env.DB.prepare(`INSERT INTO character_repos (player_id, checked_at, saved_at) VALUES (?, 0, ?)
    ON CONFLICT(player_id) DO UPDATE SET saved_at = excluded.saved_at WHERE character_repos.saved_at <= ?`).bind(player.id, now, now - SAVE_EVERY_S).run();
  if (!claimed.meta?.changes) return json({ error: "Saved a moment ago; try again shortly" }, 429, { "retry-after": String(SAVE_EVERY_S) });
  let body;
  try { body = JSON.parse(await readBody(request, baked.LIMITS.bytes + 4096) || "null"); } catch { body = null; }
  const preset = !!body && Object.hasOwn(body, "outfit"), petEdit = !!body && Object.hasOwn(body, "pet");
  if (petEdit && (preset || typeof body.head !== "string" || !SHA.test(body.head)
    || typeof body.base !== "string" || !DIGEST.test(body.base)))
    return json({ error: "Refresh your pet collection before saving" }, 400);
  if (!body || typeof body.handle !== "string" || !NAME.test(body.handle)
    || (preset ? typeof body.base !== "string" || !SHA.test(body.base) || Object.keys(body).length !== 3
      : !(body.base === null || DIGEST.test(body.base || "")) || (!body.character && !petEdit)))
    return json({ error: "Send a handle, base and either a character or an outfit" }, 400);
  let checked;
  try {
    checked = preset ? parseOutfits(JSON.stringify({ format: 1, outfits: [body.outfit] }))[0]
      : body.character ? await checkedPublication(JSON.stringify(body.character), body.handle, player.login, openJoining(env)) : null;
  }
  catch (e) { if (e.refusal) return json({ error: e.message }, 422); throw e; }
  const handle = body.handle, held = await heldBack(env, player.id);
  // Said before anything is committed to their repository.
  if (held) return json({ error: held }, 429, { "retry-after": "3600" });
  const linked = () => env.DB.prepare("SELECT repo_id, repo, head, error FROM character_repos WHERE player_id = ?").bind(player.id).first();
  let link = await linked();
  if (!link?.repo_id) { await syncRepository(env, player, { force: true }); link = await linked(); }
  if (!link?.repo_id) return json({ error: `Make ${player.login}/${REPO_NAME} first (public, on your own account)`, repository: null }, 409);
  let token;
  try {
    // A name-only change can leave the cached name stale until verification.
    // Resolve the installation by the current name of the linked repository.
    const { body: info } = await github(env, `repositories/${link.repo_id}`);
    if (!info || info.private || info.visibility !== "public" || info.owner?.type !== "User" || info.owner.id !== player.id)
      return json({ error: "Your repository must still be public and belong to your account" }, 409);
    link.repo = info.full_name;
    token = await repositoryToken(env, link.repo, link.repo_id);
  }
  catch { return json({ error: "GitHub could not be reached; try again" }, 502); }
  if (!token) return json({ error: `Install the island's GitHub App on ${link.repo} to save from here`, install: installUrl(env) }, 403);
  try {
    const { branch, full, owner, visible } = await branchOf(token, link.repo_id);
    if (!visible || owner !== player.id) return json({ error: "Your repository must still be public and belong to your account" }, 409);
    // A push the island has not read yet is read first, so what the page was editing is compared with the newest.
    const head = (await headOf(env, link.repo_id, null)).sha;
    // A refused room can leave the head recorded but the body unread.
    // Recheck it even at the same SHA after a feature or claim change.
    const refreshed = head !== link.head || link.error ? await syncRepository(env, player, { force: true }) : null;
    const verified = await env.DB.prepare(`SELECT r.head, c.digest, c.pets, m.room_key FROM character_repos r
      LEFT JOIN main_room_claims m ON m.player_id = r.player_id AND m.repo_id = r.repo_id
      LEFT JOIN character_published c ON c.player_id = r.player_id AND c.handle = ?1
      WHERE r.player_id = ?2 AND r.repo_id = ?3`).bind(handle, player.id, link.repo_id).first();
    if (!verified) return json({ error: "Your repository changed. Check it again before saving." }, 409);
    const current = verified.digest ? verified : null;
    const stopped = await heldBack(env, player.id);
    if (stopped) return json({ error: stopped }, 429, { "retry-after": "3600" });
    if (petEdit && (!current || head !== body.head)) return json({ error: "Your repository changed. Reload your pets before saving." }, 409);
    if (preset && (!current || head !== body.base)) return json({ error: "Your repository changed. Refresh the outfits and try again." }, 409);
    if (!preset && (current?.digest ?? null) !== body.base) return json({ error: "Your repository changed since you opened this; its newest look is shown now", digest: current?.digest ?? null }, 409);
    // Choose the path from this commit before writing either file. Never
    // repair a malformed or newer manifest by replacing the player's work.
    const manifest = await readFile(token, full, "ooga.json", head);
    // A README-only legacy repository has no manifest to sync. Its first
    // save creates both files exclusively. Never edit an unverified head.
    if (verified.head !== head && (manifest || current || body.base !== null || !full.toLowerCase().endsWith("/ooga-characters")))
      return json({ error: "Your repository changed. Check it again before saving." }, 409);
    let layout;
    if (manifest) {
      try { layout = parseManifest(manifest.text); }
      catch { return json({ error: "Check ooga.json before saving. No files changed." }, 409); }
    } else if (full.toLowerCase().endsWith("/ooga-characters")) layout = { standard: 1, characters: [] };
    else return json({ error: "Create ooga.json before saving to this repository" }, 409);
    if (manifest && refreshed && refreshed.checkedHead !== head)
      return json({ error: refreshed.error || "Check the latest repository files before saving." }, 409);
    const { standard, characters: handles } = layout;
    const others = handles.filter((h) => h.toLowerCase() !== handle.toLowerCase() && castName(h, player.login) !== handle);
    if (layout.movements) {
      // A body save names the current handle in the manifest. Validate
      // exactly the paths the next sync will read, including a renamed Ooga.
      const names = preset || !checked ? handles : [...others, handle];
      try { for (const named of names) await readMovements(full, head, named); }
      catch (e) { if (e.refusal) return json({ error: e.message }, 409); throw e; }
      if (!handles.some(h => castName(h, player.login) === handle))
        return json({ error: "Add movements for the new character in your repository before saving" }, 409);
    }
    let book;
    if (layout.pets) {
      try { book = JSON.parse(await readPets(full, head)); }
      catch (e) { if (e.refusal) return json({ error: e.message }, 409); throw e; }
    }
    if (layout.mainRoom) {
      try { await readDesigns(env, full, head, verified.room_key); }
      catch (e) { if (e.refusal) return json({ error: e.message }, 409); throw e; }
    }
    const author = { name: player.login, email: `${player.id}+${player.login}@users.noreply.github.com` };
    if (preset) {
      if (!layout.wardrobe || !handles.some(h => castName(h, player.login) === handle))
        return json({ error: "This Ooga has no repository wardrobe" }, 409);
      const previous = await readFile(token, full, OUTFITS_PATH, head);
      if (!previous?.sha || !previous.text) return json({ error: `Check ${OUTFITS_PATH} before saving` }, 409);
      // Append to the validated file at this commit. Never replace another
      // name or write back a cached list over a newer edit.
      let text;
      try {
        parseOutfits(previous.text);
        const book = JSON.parse(previous.text);
        book.outfits.push(checked);
        text = JSON.stringify(book, null, 2) + "\n";
        parseOutfits(text);
      } catch (e) { if (e.refusal) return json({ error: e.message }, 422); throw e; }
      const wrote = await writeFile(token, full, OUTFITS_PATH, branch, text, previous.sha, `Add an outfit for ${handle}`, author);
      if (wrote.conflict) return json({ error: "Your wardrobe changed. Refresh the outfits and try again." }, 409);
      const result = await syncRepository(env, player, { force: true });
      const latest = await status(env, player.id);
      if (result.error || !latest.outfits?.some(row => row.name === checked.name))
        return json({ error: "Committed on GitHub. Check your repository before trying again." }, 409);
      return json(latest);
    }
    // A broken wardrobe would prevent publication of this character too.
    // Refuse before writing over the owner's current file.
    if (layout.wardrobe) {
      try { parseOutfits(await file(full, head, OUTFITS_PATH, OUTFITS_BYTES)); }
      catch (e) { if (e.refusal) return json({ error: e.message }, 409); throw e; }
    }
    // Both kinds of body save must protect files outside the manifest and
    // name the new path when an owner still publishes under a former handle.
    let path, old, naming;
    if (checked) {
      if (others.length >= CHARACTERS_PER_REPO) return json({ error: `ooga.json already names ${CHARACTERS_PER_REPO} characters` }, 409);
      path = characterPath(standard, handle);
      if (!petEdit || !handles.includes(handle)) {
        old = await readFile(token, full, path, head);
        if (old?.directory) return json({ error: `${path} is a folder in your repository` }, 409);
        if (old && !handles.includes(handle)) return json({ error: `${path} exists outside the manifest. Check it before saving.` }, 409);
      }
      if (others.length !== handles.length - 1 || !handles.includes(handle))
        naming = JSON.stringify({ ...layout, characters: [...others, handle] }) + "\n";
    }
    if (petEdit) {
      if (!book || current.pets !== equipmentWardrobe.encode(book) || !handles.some(h => castName(h, player.login) === handle))
        return json({ error: "Check the published character and pets in ooga.json before saving." }, 409);
      // Keep the other companions exactly as the owner left them. The
      // client chooses only the active companion and that companion's size.
      try {
        if (body.pet === null) book.active = null;
        else {
          const pet = equipmentWardrobe.choice("pet", body.pet);
          book.active = pet.species || "original";
          book.sizes[book.active] = pet.size;
        }
        equipmentWardrobe.repositoryPet(book);
      } catch { return json({ error: "Invalid pet choice" }, 422); }
      const files = [{ path: PETS_PATH, text: JSON.stringify(book, null, 2) + "\n" }];
      if (checked) files.push({ path, text: checked.text });
      if (naming) files.push({ path: "ooga.json", text: naming });
      const commit = await writeLook(token, full, branch, head, files, `Update ${handle}'s companion in Ooga Booga Land`);
      if (!commit) return json({ error: "GitHub declined the update. Refresh your look and check the branch before trying again." }, 409);
      const result = await syncRepository(env, player, { force: true });
      const latest = await status(env, player.id), saved = checked ? checked.digest : current.digest;
      const shown = latest.characters.find(row => row.handle === handle);
      if (result.error || shown?.digest !== saved || !shown.pets || equipmentWardrobe.encode(shown.pets) !== equipmentWardrobe.encode(book))
        return json({ ...latest, error: "Saved on GitHub. Reload to check the latest published look." }, 409);
      return json({ ...latest, saved });
    }
    const wrote = await writeFile(token, full, path, branch, checked.text, old?.sha || null, `Dress ${handle} in the Ooga Booga Land studio`, author);
    if (wrote.conflict) return json({ error: "Your repository changed while saving; try again", digest: current?.digest ?? null }, 409);
    if (naming) {
      const named = await writeFile(token, full, "ooga.json", branch, naming, manifest?.sha || null, `Name ${handle} in ooga.json`, author);
      if (named.conflict) return json({ error: "Your manifest changed during saving. Check ooga.json before retrying." }, 409);
    }
  } catch (e) {
    // An empty repository has no branch to write to.
    if (e.refusal) return json({ error: `${e.message}. Add a README to it on GitHub, then save again` }, 409);
    return json({ error: "GitHub could not be written to just now; try again" }, 502);
  }
  const result = await syncRepository(env, player, { force: true });
  // The App already committed. Report a publication delay separately so Studio can still save equipment.
  return json({ ...await status(env, player.id), saved: await digestOf(checked.text), error: result.error });
};

// GET /api/characters/repo: what the island has read for the signed-in account. POST /api/characters/repo/sync: Check
// now, at most every CHECK_EVERY_S.
const handleRepo = async (request, env, url) => {
  let found;
  try { found = await getSessionFromRequest(request, env, true); }
  catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
  if (!found) return json({ error: "unauthenticated" }, 401);
  const player = found.player;
  const report = async () => {
    const state = await status(env, player.id);
    if (url.searchParams.get("migration") === "1") {
      const cast = CAST.get(found.character.handle.toLowerCase());
      state.ownerId = player.id;
      state.canExport = !!cast?.migration_files;
      state.migration = await migrationStatus(env, player, found.character.handle, state);
      if (state.canExport) state.migrationProgress = await migrationProgress(env, player, found.character.handle, state);
    }
    return json(state);
  };
  if (url.pathname === "/api/characters/repo") {
    if (request.method !== "GET") return json({ error: "method not allowed" }, 405, { allow: "GET" });
    return report();
  }
  const room = url.pathname === "/api/characters/repo/room";
  const custom = room && CAST.get(castHandleOf(player.login)?.toLowerCase())?.custom_character === true;
  if (room && request.method === "GET") {
    const account = await roomAccount(env.DB, player.id, custom);
    if (editing(env) && account.home) account.library = await ownerLayouts(env.DB, player.id, personalArt(env) && url.searchParams.get("art") === "1", env);
    return json(account);
  }
  if (!room && url.pathname !== "/api/characters/repo/sync" && url.pathname !== "/api/characters/repo/save") return json({ error: "not found" }, 404);
  const release = room && request.method === "DELETE";
  const changing = room && request.method === "PUT";
  if (!release && !changing && request.method !== "POST") return json({ error: "method not allowed" }, 405, { allow: room ? "GET, POST, PUT, DELETE" : "POST" });
  if (!fromSite(request, env.SITE_ORIGIN)) return json({ error: "forbidden" }, 403);
  if (room) {
    if (!await allowed(env.ROOM_LIMITER, "reserve:" + player.id)) return json({ error: "Try again in a minute." }, 429);
    let body;
    try {
      // Only a whole furniture draft needs more space than a single placement.
      const bytes = await readBody(request, changing ? editing(env) ? 2048 : 256 : 128, true);
      if (bytes) {
        body = JSON.parse(new TextDecoder().decode(bytes));
        if (bytes.length > 512 && (body?.action !== "layout" || body.operation !== "arrange")) body = null;
      }
    } catch { /* checked below */ }
    const key = body?.room;
    if (!roomKeys.includes(key)) return json({ error: "Choose an open bedroom." }, 400);
    if (changing) {
      if (editing(env) && body.action === "layout") {
        const library = await env.ROOM.getByName(bedroomHost(env)).commitBedroom(player.id, body);
        return library ? json({ library }) : json({ error: "Room changed or placement unavailable." }, 409);
      }
      const transfer = editing(env) && (body.action === "move" || body.action === "accept");
      if (!(transfer ? await env.ROOM.getByName(bedroomHost(env)).commitBedroom(player.id, body) : await changeRoom(env, player.id, body)))
        return json({ error: "Room or offer unavailable. Check both rooms and cooldowns, then try again." }, 409);
      return json({ changed: true });
    }
    if (release) {
      if (!Number.isSafeInteger(body.expiresAt)) return json({ error: "Choose a current reservation." }, 400);
      if (!await releaseRoom(env.DB, player.id, key, body.expiresAt))
        return json({ error: "This reservation is no longer yours to release." }, 409);
      await refreshBedroomAccess(env);
      return json({ released: true });
    }
    const held = await heldBack(env, player.id);
    if (held) return json({ error: held }, 403);
    const replacing = (await inactiveRooms(env, key, player.id)).get(key);
    if (!await reserveRoom(env.DB, player.id, key, custom, replacing?.id))
      return json({ error: "Only a custom Ooga can reserve one open room at a time." }, 409);
    await refreshBedroomAccess(env);
    return json({ reserved: true });
  }
  if (url.pathname === "/api/characters/repo/save") return saveCharacter(request, env, player);
  const now = Math.floor(Date.now() / 1000);
  const claimed = await env.DB.prepare(`INSERT INTO character_repos (player_id, checked_at, acted_at) VALUES (?, 0, ?)
    ON CONFLICT(player_id) DO UPDATE SET acted_at = excluded.acted_at WHERE character_repos.acted_at <= ?`).bind(player.id, now, now - CHECK_EVERY_S).run();
  if (!claimed.meta?.changes) return json({ error: "Checked a moment ago; try again shortly" }, 429, { "retry-after": String(CHECK_EVERY_S) });
  await syncRepository(env, player, { force: true });
  return report();
};

// Recover a missed webhook even while the owner is away. Only already
// assigned repositories can be checked, at most one per read, once per
// interval across visitors. Keep the last snapshot on a network error.
const ROOM_CHECK_S = 300;
// Public artwork follows the exact same visibility decision as the door.
// Only load it for this revision, never into the island-wide room feed.
const roomArt = async (db, row, shown, digest) => {
  const result = shown.revoked
    ? await db.prepare(`SELECT CAST(data AS TEXT) AS art FROM appearance_previous
        WHERE kind = 'room' AND subject = ? AND player_id = ? AND layout = ? AND expires > unixepoch()`)
        .bind(row.room_key, row.id, shown.layout).first()
    : await db.prepare(`SELECT json_extract(designs, '$.slots[' || json_extract(designs, '$.active') || '].art') AS art
        FROM bedroom_layouts JOIN main_room_claims USING(player_id)
        WHERE player_id = ? AND room_key = ? AND layout = ?`).bind(row.id, row.room_key, shown.layout).first();
  if (result?.art && await digestOf(result.art) === digest)
    return json({ revision: shown.revision, art: result.art }, 200, { "cache-control": "no-store" });
  return json({}, 404, { "cache-control": "no-store" });
};
const roomList = async (env, ctx, revisions, requested, unified) => {
  if (requested !== null && (!personalArt(env) || !DIGEST.test(requested)))
    return json({}, 404, { "cache-control": "no-store" });
  const results = await roomRows(env.DB, env);
  const now = Math.floor(Date.now() / 1000), first = results.find(row => row.login && row.checked_at !== null);
  if (ctx && first && first.checked_at <= now - ROOM_CHECK_S) {
    const refresh = async () => {
      if (await claim(env, first.id, now, now - ROOM_CHECK_S)) await syncRepository(env, first);
    };
    ctx.waitUntil(refresh().catch(() => {}));
  }
  const rooms = [];
  const layouts = await visibleRevisions(env.DB, results.filter(row => row.login && row.layout)
    .map(row => ({ kind: "room", subject: row.room_key, token: row.token, layout: row.layout })));
  const byDoor = new Map(layouts.map(row => [row.subject, row]));
  const screens = revisions && screenHosting(env);
  const builds = editing(env) && new Map((await env.DB.prepare("SELECT player_id, kind FROM bedroom_builds").all())
    .results.map(row => [row.player_id, row.kind]));
  const pending = new Set((await env.DB.prepare("SELECT room_key FROM bedroom_legacy").all()).results.map(row => row.room_key));
  const available = results.length + pending.size >= roomKeys.length ? await inactiveRooms(env) : null;
  for (const row of results) if (row.login) {
    const shown = byDoor.get(row.room_key);
    const entry = { key: row.room_key, owner: row.login, layout: shown?.layout ? JSON.parse(shown.layout) : null };
    const interior = entry.layout?.interior;
    if (interior) {
      if (!personalArt(env) || row.expires_at || available?.get(row.room_key)?.id === row.id) delete entry.layout.interior;
      else if (requested === shown.revision) return roomArt(env.DB, row, shown, interior);
      else if (!revisions) delete entry.layout.interior;
    }
    const original = entry.layout?.builtIn;
    if (original) delete entry.layout.builtIn;
    if (entry.layout?.placements) {
      entry.placements = entry.layout.placements;
      delete entry.layout.placements;
    }
    if (revisions && shown) {
      entry.revision = shown.revision;
      entry.ownerKey = shown.token;
      entry.revoked = shown.revoked;
    }
    const vacant = available?.get(row.room_key);
    if (row.expires_at) Object.assign(entry, { expiresAt: row.expires_at, waiting: !!row.waiting, occupant: row.occupant });
    else if (vacant?.id === row.id) entry.daysAway = vacant.days;
    if (builds) {
      entry.portable = true;
      if (!interior && entry.layout && !entry.expiresAt && !entry.daysAway && !shown.revoked) {
        // The local pilot supplies the editor default for every saved slot,
        // including while a different kind of furniture is on display.
        if (pilot(env, row.id)) entry.laptop = true;
        else if (mediaDesk(env, row.id, entry.key, entry.layout)) entry.screenShare = true;
        else if (screens && screenStudy(entry.layout)) entry.roomScreen = true;
      }
      if (!interior && entry.layout && !entry.layout.palette && !shown.revoked && !entry.expiresAt && !entry.daysAway) {
        if (original && originalBuild(row.id)?.kind === original) entry.builtIn = original;
        else if (builds.has(row.id)) entry.builtIn = builds.get(row.id);
      }
    }
    rooms.push(entry);
  }
  if (requested !== null) return json({}, 404, { "cache-control": "no-store" });
  const keys = roomKeys.filter(key => !pending.has(key) && (available?.has(key) || !results.some(row => row.room_key === key && !row.login)));
  // An unlisted incumbent may be eligible for replacement, but still owns the door.
  const vacant = keys.filter(key => !results.some(row => row.room_key === key));
  // Hide the original B1 set for the lifetime of the standard claim,
  // including a hold or detached repository. Never publish saved choices.
  const denReserved = builds && results.some(row => row.claimant === DEN_OWNER);
  // Older open tabs have only 39 door handles. Never send more rows to
  // their original feed; newer pages request the full 42-door shape.
  const compatible = !unified && rooms.length > 39 ? rooms.filter(row => !["0,-7,23.25", "10.065472,-12.5,14.922676", "-3.434562,-12.5,17.669289"].includes(row.key)) : rooms;
  return json({ rooms: compatible, now, keys, vacant, unifiedBedrooms: true, ...(denReserved ? { denReserved: true } : {}) }, 200, { "cache-control": "no-store" });
};

// Bytes at a digest are immutable, permission to serve them is rechecked.
const FILE_CACHE = "private, no-cache, must-revalidate, immutable";
// Chat has already charged its public limiter. Construct only these public
// reads here, never forward a caller's path, headers or account credentials.
export const chatAppearance = async (env, { handles, format, digest, decisions, revalidate }, ctx) => {
  if (!characterReposEnabled(env)) return null;
  const url = new URL("https://island.invalid/api/characters/published");
  if (decisions === true) url.search = "decisions=1";
  else if (typeof handles === "string") {
    url.search = "movements=1&revisions=1";
    url.searchParams.set("handles", handles);
  } else if ((format === "json" || format === "pack") && typeof digest === "string" && DIGEST.test(digest)) {
    url.pathname += "/" + format + "/" + digest;
  } else return null;
  const request = new Request(url);
  if (!url.search && revalidate === true) request.headers.set("if-none-match", '"' + digest + '"');
  const response = await handlePublished(request, env, url, ctx, () => true);
  return { status: response.status, packed: response.headers.get("content-type") === "application/octet-stream",
    bytes: await response.arrayBuffer() };
};

const handlePublished = async (request, env, url, ctx, spend = () => allowed(env.CHARACTER_READ_LIMITER, clientIp(request))) => {
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method not allowed" }, 405, { allow: "GET, HEAD" });
  const digest = url.pathname.slice("/api/characters/published/".length).replace(/^(?:json|pack)\//, ""), packed = url.pathname.startsWith("/api/characters/published/pack/");
  // A public file still needs authority on an edge hit.
  const revisions = url.searchParams.get("revisions") === "1";
  const decisions = () => env.DB.prepare("SELECT stamp FROM appearance_decisions WHERE id = 1").first();
  if (url.pathname === "/api/characters/published" && url.searchParams.get("decisions") === "1") {
    if (!(await spend())) return json({ error: "rate_limited" }, 429, { "retry-after": "60" });
    return json(await decisions(), 200, { "cache-control": "no-store" });
  }
  if (url.pathname === "/api/characters/published" && url.searchParams.get("rooms") === "1") {
    if (!(await spend())) return json({ error: "rate_limited" }, 429, { "retry-after": "60" });
    return roomList(env, ctx, revisions || request.headers.get("x-ooga-revisions") === "1", url.searchParams.get("interior"), url.searchParams.get("unified") === "1");
  }
  // Repository wardrobe owners opt in to showing the currently worn look
  // on the roster track too. Never return account IDs, choices declined or presets.
  if (url.pathname === "/api/characters/published" && url.searchParams.get("worn") === "1") {
    if (env.EQUIPMENT_ENABLED !== "1") return json({ worn: [] });
    const key = LIST_KEY + "?worn=1", hit = await caches.default.match(key);
    if (hit) return hit;
    if (!(await spend())) return json({ error: "rate_limited" }, 429, { "retry-after": "60" });
    const { results } = await env.DB.prepare(`SELECT c.handle, e.item, e.version, e.size, e.wardrobe
      FROM character_published c JOIN character_repos r USING(player_id) JOIN player_equipment e USING(player_id)
      JOIN players p ON p.id = c.player_id
      WHERE r.outfits IS NOT NULL AND r.repo_id IS NOT NULL AND p.banned_at IS NULL
        AND c.handle IN (SELECT value FROM json_each(?)) ORDER BY c.handle LIMIT 256`)
      .bind(JSON.stringify(CAST_ROWS.map(row => row.handle))).all();
    const worn = results.map(({ handle, item, version, size, wardrobe }) => ({
      handle, selection: item === null ? null : { item, version }, size, wardrobe: wardrobe ? JSON.parse(wardrobe) : null
    }));
    const reply = json({ worn }, 200, { "cache-control": "public, max-age=15" });
    ctx?.waitUntil(caches.default.put(key, reply.clone()).catch(() => {}));
    return reply;
  }
  // Older pages retain the small digest list. Opted-in pages can ask
  // for motion and companions with the same cast or bounded set of encountered players.
  const motion = url.searchParams.get("movements") === "1";
  // An older copy can still be visible after a failed or parked update.
  // Send one bounded fallback decision per subject even if the history
  // slot has since rotated. Never publish the moderation history.
  const columns = `handle, digest, body, movements, pets,
    (SELECT token FROM appearance_owners WHERE player_id = character_published.player_id) AS token,
    EXISTS (SELECT 1 FROM appearance_quarantine q WHERE q.kind = 'character'
      AND q.player_id = character_published.player_id AND q.subject = character_published.handle) AS restricted`;
  const listing = async results => {
    const characters = [], revoked = [];
    const rows = await visibleRevisions(env.DB, results.map(row => ({ ...row, kind: "character", subject: row.handle })));
    for (const row of rows) {
      const { subject: handle, digest, body, movements, pets, token, revision } = row;
      if (row.revoked) revoked.push({ handle, revision: row.revoked });
      if (!digest) continue;
      const entry = { handle, digest, body };
      if (motion) Object.assign(entry, { movements, pets });
      if (revisions) {
        Object.assign(entry, { revision, ownerKey: token });
        if (row.restricted && !row.revoked) entry.guardFallback = true;
      }
      characters.push(entry);
    }
    return { standard: baked.STANDARD, characters, ...(revisions ? { revoked } : null) };
  };
  if (url.pathname === "/api/characters/published" && url.searchParams.has("handles")) {
    const handles = [...new Set(url.searchParams.get("handles").toLowerCase().split(","))];
    if (handles.length > ASK_MAX || !handles.every((h) => NAME.test(h))) return json({ error: "bad handles" }, 400);
    if (!(await spend())) return json({ error: "rate_limited" }, 429, { "retry-after": "60" });
    const { results } = await env.DB.prepare(`SELECT ${columns} FROM ${publicBodies(env)} AS character_published
      WHERE handle IN (${handles.map(() => "?").join(",")})`).bind(...handles).all();
    return json(await listing(results), 200, { "cache-control": "no-store" });
  }
  if (url.pathname === "/api/characters/published") {
    const key = motion ? MOVEMENT_LIST : LIST_KEY;
    const uncached = revisions || bodyPilot(env);
    if (uncached && !(await spend())) return json({ error: "rate_limited" }, 429, { "retry-after": "60" });
    // Sample before assembling the list. A moderation change during the
    // read will therefore invalidate it on the next shared check.
    const stamp = revisions && await decisions();
    const hit = !uncached && await caches.default.match(key);
    if (hit) return hit;
    const { results } = await env.DB.prepare(`SELECT ${columns} FROM ${publicBodies(env)} AS character_published
      WHERE handle IN (SELECT value FROM json_each(?)) ORDER BY handle`).bind(JSON.stringify(CAST_ROWS.map((row) => row.handle))).all();
    if (uncached) return json({ ...stamp, ...await listing(results) }, 200, { "cache-control": "no-store" });
    const reply = json(await listing(results), 200, { "cache-control": `public, max-age=${LIST_S}` });
    ctx?.waitUntil(caches.default.put(key, reply.clone()).catch(() => {}));
    return reply;
  }
  if (!DIGEST.test(digest)) return json({ error: "not found" }, 404);
  if (!(await spend())) return json({ error: "rate_limited" }, 429, { "retry-after": "60" });
  const file = await visibleFile(env.DB, digest, env);
  if (!file) return json({ error: "not found" }, 404);
  // Permission comes before conditional requests, including on edge hits.
  const etag = '"' + digest + '"';
  const match = request.headers.get("if-none-match");
  if (match && match.split(",").some(tag => tag.trim() === "*" || tag.trim().replace(/^W\//, "") === etag))
    return new Response(null, { status: 304, headers: { etag, "cache-control": FILE_CACHE } });
  const cache = new Request(`https://characters.invalid/published/${packed ? "pack" : "json"}/${digest}`);
  const hit = await caches.default.match(cache);
  if (hit) {
    const response = new Response(hit.body, hit);
    response.headers.set("cache-control", FILE_CACHE);
    response.headers.set("etag", etag);
    return response;
  }
  const row = await file.first();
  if (!row) return json({ error: "not found" }, 404);
  let data = new Uint8Array(row.data);
  if (!data.length) {
    const kept = env.CHARACTERS ? await env.CHARACTERS.get(fileKey(digest)) : null;
    if (!kept) return json({ error: "not found" }, 404);
    data = new Uint8Array(await kept.arrayBuffer());
  }
  // Compressed at rest; serve JSON bytes and let the edge negotiate transport compression once.
  const jsonBody = new Blob([data]).stream().pipeThrough(new DecompressionStream("gzip"));
  // Packed from the JSON as asked for, kept only at the edge: gzipped here, since the edge compresses no binary. A file
  // that would not unpack to the same bytes has no packed copy, and its JSON answers there too.
  const whole = packed ? await new Response(jsonBody).json() : null, small = whole && baked.pack(whole);
  const reply = new Response(small ? await gzip(small) : whole ? JSON.stringify(whole) : jsonBody, { headers: { "content-type": small ? "application/octet-stream" : "application/json; charset=utf-8",
    etag, "cache-control": FILE_CACHE, "x-content-type-options": "nosniff" } });
  // A day at the edge, not for good, so one a moderator took off the island is soon nowhere on it.
  const held = new Response(reply.clone().body, reply);
  held.headers.set("cache-control", "public, max-age=86400");
  ctx?.waitUntil(caches.default.put(cache, held).catch(() => {}));
  return reply;
};

export const handleCharacterRepos = (request, env, url, ctx) => {
  if (!characterReposEnabled(env)) return json({ error: "not found" }, 404);
  if (url.pathname === "/api/characters/published" || url.pathname.startsWith("/api/characters/published/")) return handlePublished(request, env, url, ctx);
  if (url.pathname === "/api/characters/push") return handlePush(request, env, ctx);
  return handleRepo(request, env, url);
};
