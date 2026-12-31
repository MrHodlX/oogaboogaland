// Character Profiles (src/js/character-profile.js): what an Ooga's owner chose to show about it, read by anyone and
// written by the owner alone. The rules for every field are src/js/profile-policy.js, shared with the pages.
//   GET /api/profile/<handle>   the profile of the Ooga with that handle: its display name (the island's own, `players`),
//                               bio, sayings, links and tipping details, and the outfit its owner wears now (for the
//                               preview), public awards and the optional Ooga+ start month. No account id.
//                               An Ooga whose owner has no account here answers its name alone.
//   PUT /api/profile            the signed-in owner's own Ooga: `{ revision, display?, bio?, sayings?, npub?, links?,
//                               lnurl?, onchain?, silent? }`. `revision` is the one read (0 for none yet), so a save from
//                               a stale editor is refused (409, with the current profile) rather than overwriting.
//                               A display name sent and changed is saved exactly as `PATCH /api/me` saves it.
//   GET /api/profiles/sayings   every Ooga's own sayings, `{ sayings: { <handle>: [...] } }`, for the island's idle lines.
// The profile's `x` is the X account its owner signed in with (x-link.js, `player_x_links`), never a typed handle: a
// save carries none and leaves it be.
// Ooga Chat reaches the same through the bridge (`profile`, `profileSave`, chat-bridge.js), its principal checked by the
// island's contributor rule as the Commons name is (chat-display.js). The account's GitHub login, the character's
// ownership and its contributions are never changed here.

import "../../src/js/profile-policy.js";
import { collectionOf, EARNED } from "./achievements.js";
import { profileDatesEnabled, publicMemberSince, readVisibility } from "./ooga-plus.js";
import { accountDecision } from "./open-joining.js";
import { BridgeRefusal } from "./chat-bridge-protocol.js";
import { decideCapability, githubAccount } from "./chat-capability.js";
import CAST_ROWS from "./characters.gen.json" with { type: "json" };
import { ensureChatPlayer, updateDisplay } from "./db.js";
import { equipmentRecord } from "./equipment-model.js";
import { allowed, fromSite, getSessionFromRequest, json, readBody } from "./http.js";
import { announceRename } from "./renames.js";

const P = globalThis.BL.profilePolicy;
const HANDLE = /^[A-Za-z0-9-]{1,39}$/, BODY_MAX = 8192;
const KEYS = ["bio", "sayings", "npub", "links", "lnurl", "onchain", "silent"];

const parse = (text) => { try { const v = JSON.parse(text); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; } };
const outfit = (row) => {
  if (!row || row.revision === null || row.revision === undefined) return null;
  try { const r = equipmentRecord(row); return { selection: r.selection, size: r.size, wardrobe: r.wardrobe }; } catch { return null; }
};

// The Ooga's owner as the cast names it (its row's GitHub login), found by the Ooga's handle or its owner's login; null
// for an unbundled contributor, whose Ooga is their login.
const ownerLogin = (handle) => {
  const key = handle.toLowerCase();
  const row = CAST_ROWS.find((r) => r.handle.toLowerCase() === key) || CAST_ROWS.find((r) => (r.github_login || "").toLowerCase() === key);
  return row ? { login: row.github_login || row.handle, handle: row.handle, display: row.display || row.handle } : null;
};

const EQUIPMENT = `LEFT JOIN player_equipment e ON e.player_id = p.id`;
const COLUMNS = `p.id, p.login, p.display, e.item, e.version, e.size, e.revision, e.declined, e.wardrobe`;

// The account that owns the Ooga now, found by its owner's GitHub login as `players` holds it today (a renamed login is
// updated there at its next sign-in), with that account's profile: a profile belongs to an account, never to a handle
// it once held, so a login given up and taken by someone else shows nothing of the old owner's.
// The account's login as GitHub vouches for it now, for an account only Ooga Chat keeps up to date (the island's own
// sign-in rewrites it, `upsertPlayerFromGitHub`): a renamed contributor's profile follows them, and their old login, once
// given up, no longer leads to it. A login another account holds is refused by `players_identity_update` and left be.
const refreshLogin = async (env, principal) => {
  if (!principal || principal.provider !== "github") return;
  let account;
  try { account = githubAccount(principal); } catch { return; }
  try { await env.DB.prepare("UPDATE players SET login = ?2 WHERE id = ?1 AND login <> ?2").bind(account.id, account.login).run(); } catch { /* identity collision */ }
};

const accountOf = (env, login) => env.DB.prepare(`SELECT ${COLUMNS}, pr.body, pr.revision AS profile_revision, x.username AS x_username, ${EARNED}
  FROM players p ${EQUIPMENT} LEFT JOIN player_profiles pr ON pr.player_id = p.id LEFT JOIN player_x_links x ON x.player_id = p.id
  WHERE lower(p.login) = lower(?1) AND p.banned_at IS NULL ORDER BY p.last_login_at DESC LIMIT 1`).bind(login).first();

/** The public profile of the Ooga with `handle` (or whose owner's login it is), or null when there is no such Ooga. */
export const readProfile = async (env, handle) => {
  if (typeof handle !== "string" || !HANDLE.test(handle)) return null;
  const owner = ownerLogin(handle);
  // An unbundled contributor's Ooga is their login.
  const row = await accountOf(env, owner ? owner.login : handle);
  // An Ooga in the cast whose owner has not been here yet answers its name alone; an unbundled one with no account here
  // is no one the island can name (Ooga Chat's own owner is answered by the bridge, `profileOps`).
  if (!row) return owner ? { handle: owner.handle, display: owner.display, revision: 0, equipment: null } : null;
  const profile = { handle: owner ? owner.handle : row.login, display: row.display || (owner && owner.display) || row.login, revision: row.profile_revision || 0 };
  if (row.body) { const body = parse(row.body); for (const key of KEYS) if (body[key] !== undefined) profile[key] = body[key]; }
  if (row.x_username) profile.x = row.x_username;
  if (profileDatesEnabled(env)) {
    try {
      // Only check character eligibility for opt-ins. The owner must still be able
      // to reach the control. Recheck consent and ownership after any feed wait.
      if ((await readVisibility(env.DB, row.id)).visible && (await accountDecision(env, row)).character) {
        const month = await publicMemberSince(env.DB, row.id, row.login);
        if (month) profile.memberSince = month;
      }
    } catch { /* Unverified dates stay private. The rest of the profile still works. */ }
  }
  return { ...profile, equipment: outfit(row), collection: collectionOf(row.achievements) };
};

// Advertise refresh support uniformly, even on profiles without a date.
const publicReply = (env, profile) => profileDatesEnabled(env) ? { profile, profileDates: true } : { profile };

/** Saves the owner's profile. `character` is the handle their account owns now (the caller decided it). */
export const saveProfile = async (env, { id, login, character }, value) => {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Number.isSafeInteger(value.revision) || value.revision < 0)
    return { status: 400, error: "invalid_profile", errors: { profile: "Not a profile." } };
  const { profile, errors } = P.clean(value);
  if (Object.keys(errors).length) return { status: 400, error: "invalid_profile", errors };
  const body = {};
  for (const key of KEYS) if (profile[key] !== undefined) body[key] = profile[key];
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(`INSERT INTO player_profiles (player_id, character, body, revision, updated_at)
    SELECT ?1, ?2, ?3, 1, ?4 WHERE ?5 = 0 AND NOT EXISTS (SELECT 1 FROM player_profiles WHERE player_id = ?1)
    ON CONFLICT(player_id) DO NOTHING RETURNING revision`).bind(id, character, JSON.stringify(body), now, value.revision).first()
    || await env.DB.prepare(`UPDATE player_profiles SET character = ?2, body = ?3, revision = revision + 1, updated_at = ?4
      WHERE player_id = ?1 AND revision = ?5 RETURNING revision`).bind(id, character, JSON.stringify(body), now, value.revision).first();
  if (!row) return { status: 409, error: "conflict", profile: await readProfile(env, character) };
  if (profile.display) {
    const current = await env.DB.prepare("SELECT display FROM players WHERE id = ?1").bind(id).first();
    if (!current || current.display !== profile.display) {
      await updateDisplay(env.DB, id, profile.display);
      await announceRename(env, id, profile.display);
    }
  }
  return { status: 200, profile: await readProfile(env, character) };
};

/** Every saved list of sayings by the handle of the Ooga its account owns now. The cast's alone: those are the Oogas
 *  that speak by themselves, and the list must not grow with the players. */
export const readSayings = async (env) => {
  const handles = new Map(CAST_ROWS.map((r) => [(r.github_login || r.handle).toLowerCase(), r.handle.toLowerCase()]));
  if (!handles.size) return {};
  // One bound list, as the cast can outgrow the parameters a query may have.
  const { results } = await env.DB.prepare(`SELECT pr.body, p.login FROM player_profiles pr JOIN players p ON p.id = pr.player_id
    WHERE lower(p.login) IN (SELECT value FROM json_each(?)) AND p.banned_at IS NULL AND json_extract(pr.body, '$.sayings') IS NOT NULL
    ORDER BY p.last_login_at`).bind(JSON.stringify([...handles.keys()])).all();
  const sayings = {};
  for (const row of results || []) {
    const login = row.login.toLowerCase(), list = parse(row.body).sayings;
    if (Array.isArray(list) && handles.has(login)) sayings[handles.get(login)] = list;
  }
  return sayings;
};

export const handleProfiles = async (request, env, url) => {
  if (!env.DB) return json({ error: "unavailable" }, 503);
  if (url.pathname === "/api/profiles/sayings") {
    if (request.method !== "GET") return json({ error: "method not allowed" }, 405, { allow: "GET" });
    try { return json({ sayings: await readSayings(env) }); } catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
  }
  if (url.pathname.startsWith("/api/profile/")) {
    if (request.method !== "GET") return json({ error: "method not allowed" }, 405, { allow: "GET" });
    let profile;
    try { profile = await readProfile(env, decodeURIComponent(url.pathname.slice("/api/profile/".length))); }
    catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
    return profile ? json(publicReply(env, profile)) : json({ error: "not found" }, 404);
  }
  if (url.pathname !== "/api/profile") return json({ error: "not found" }, 404);
  if (request.method !== "PUT") return json({ error: "method not allowed" }, 405, { allow: "PUT" });
  if (!fromSite(request, env.SITE_ORIGIN)) return json({ error: "forbidden" }, 403);
  let found;
  try { found = await getSessionFromRequest(request, env, true); } catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
  if (!found) return json({ error: "unauthenticated" }, 401);
  const character = found.character && typeof found.character.handle === "string" ? found.character.handle : null;
  if (!character) return json({ error: "no_ooga" }, 403);
  if (!(await allowed(env.EQUIPMENT_LIMITER, `${found.player.id}:profile`))) return json({ error: "limited" }, 429, { "retry-after": "60" });
  const raw = await readBody(request, BODY_MAX);
  if (raw === null) return json({ error: "too large" }, 413);
  let value;
  try { value = JSON.parse(raw); } catch { return json({ error: "bad json" }, 400); }
  const { status, ...answer } = await saveProfile(env, { id: found.player.id, login: found.player.login, character }, value);
  return json(answer, status);
};

// Ooga Chat's side, over the private bridge: reading for anyone, saving for a GitHub principal the island's contributor
// rule says owns an Ooga now (whatever the edge's cached answer said).
export const profileOps = ({ contributorForEnv }) => ({
  profile: { run: async (env, envelope) => {
    if (!env.DB) throw new BridgeRefusal("unavailable", true);
    const handle = envelope.payload && envelope.payload.handle;
    if (env.DB) await refreshLogin(env, envelope.principal);
    const profile = await readProfile(env, handle);
    if (profile) return publicReply(env, profile);
    // A contributor who has used only Ooga Chat has no account here yet: their own Ooga still answers, empty, so they can
    // make its profile (a save makes the account, `ensureChatPlayer`).
    const principal = envelope.principal;
    if (principal && principal.provider === "github" && typeof handle === "string" && typeof principal.login === "string"
      && principal.login.toLowerCase() === handle.toLowerCase()) {
      const decision = await decideCapability(env, principal, contributorForEnv(env));
      if (decision.state === "eligible" && decision.character && decision.character.toLowerCase() === handle.toLowerCase())
        return publicReply(env, { handle: decision.character, display: principal.login, revision: 0, equipment: null });
    }
    throw new BridgeRefusal("not_found");
  } },
  profileSave: { run: async (env, envelope) => {
    if (!env.DB) throw new BridgeRefusal("unavailable", true);
    const { id, login } = githubAccount(envelope.principal);
    const decision = await decideCapability(env, envelope.principal, contributorForEnv(env));
    if (decision.state === "unknown") throw new BridgeRefusal("unavailable", true);
    if (decision.state !== "eligible" || !decision.character) throw new BridgeRefusal("capability_required");
    await ensureChatPlayer(env.DB, { id, login });
    await refreshLogin(env, envelope.principal);
    const { status, ...answer } = await saveProfile(env, { id, login, character: decision.character }, envelope.payload && envelope.payload.profile);
    return { status, ...answer };
  } },
});
