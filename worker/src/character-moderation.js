// POST /api/characters/report remains for older pages. GET /api/characters/moderation
// shows the team's overview or the synced reviewers' verified appearance reports and holds.
// POST actions (docs/open-joining.md): both can moderate individual revisions. TEAM_IDS
// controls character blocks, dismissal and pauses. Only synced OBL admins and maintainers
// can inspect a ban target, ban, list bans or reinstate an account.

import { appearances, visibleRevisions } from "./appearance-revisions.js";
import { roomKeys } from "./main-room.js";
import { announce, dropUnnamed, invalidateFiles, previewRepositoryCharacter, withdrawAll, withdrawalStatements } from "./character-repos.js";
import { revokeChats } from "./chat-revoke.js";
import { revokeHome } from "./socket-home.js";
import { allowed, fromSite, getSessionFromRequest, json, readBody } from "./http.js";
import { PAUSES } from "./open-joining.js";
import { teamMember } from "./poker-hosting.js";
import CAST_ROWS from "./characters.gen.json" with { type: "json" };

export const REASONS = Object.freeze(["look", "words", "behaviour", "impersonation", "other"]), REPORTS_PER_DAY = 20, REPORT_KEEP_S = 90 * 86400;
const HANDLE = /^[A-Za-z0-9-]{1,39}$/, LIST_MAX = 50;
const CAST = new Map(CAST_ROWS.map((row) => [row.handle.toLowerCase(), row.github_login || row.handle]));

// The account behind an Ooga: the cast's owner, else the login it is named by.
const accountOf = (env, handle) => env.DB.prepare("SELECT id, login, banned_at FROM players WHERE lower(login) = lower(?) ORDER BY last_login_at DESC LIMIT 1")
  .bind(CAST.get(handle.toLowerCase()) || handle).first();

const report = async (env, me, body, now) => {
  if (!REASONS.includes(body.reason)) return json({ error: "unknown reason" }, 400);
  const kind = body.room === undefined ? "character" : "room", subject = body.room ?? body.handle;
  if (kind === "room" && (!roomKeys.includes(subject) || !body.revision)) return json({ error: "which room?" }, 400);
  // A verified handle belongs to the publication's owner, even for a
  // secondary character whose name differs from the GitHub login.
  let seen = null;
  if (body.revision != null) {
    const rows = await appearances(env.DB, kind, subject, env);
    seen = rows.find(row => row.revision === body.revision);
    if (!seen) return json({ error: "That appearance changed. Check it again." }, 409);
  }
  // Room reports must also name the actual occupant. Leave older pages'
  // account reports unattributed to any particular appearance.
  const them = seen && kind === "character" ? { id: seen.player_id } : await accountOf(env, body.handle);
  if (!them) return json({ error: "not found" }, 404);
  if (seen && seen.player_id !== them.id) return json({ error: "That occupant changed. Check again." }, 409);
  if (them.id === me.id) return json({ error: "That is your own Ooga" }, 400);
  const { n } = await env.DB.prepare("SELECT count(*) AS n FROM appearance_report_feed WHERE reporter_id = ? AND created_at > ?").bind(me.id, now - 86400).first();
  if (n >= REPORTS_PER_DAY) return json({ error: "That is all the reports for today" }, 429, { "retry-after": "3600" });
  await env.DB.prepare(`INSERT INTO appearance_reports (player_id, reporter_id, reason, digest, created_at, kind, subject, revision)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(player_id, reporter_id, kind, subject) DO UPDATE SET reason = excluded.reason, digest = excluded.digest,
      created_at = excluded.created_at, revision = excluded.revision`)
    .bind(them.id, me.id, body.reason, seen?.digest ?? null, now, kind, subject, seen?.revision ?? null).run();
  return json({ ok: true });
};

const holds = db => db.prepare(`SELECT kind, subject, revision, replacement, created_at AS createdAt
  FROM appearance_quarantine ORDER BY created_at DESC LIMIT ${LIST_MAX}`);
const denied = () => json({ error: "not found" }, 404);
const eligible = db => db.prepare("SELECT 1 FROM active_revision_moderators WHERE github_id = ?");
export const canBan = async (env, id) => !!env.REVISION_MODERATORS_TOKEN && !!(await eligible(env.DB).bind(id).first());

// A separate projection also applies to the response after a write. No
// account-wide reports, logins, blocked players or global settings.
const revisionOverview = async (db, id) => {
  const [access, reports, quarantine] = await db.batch([
    eligible(db).bind(id),
    db.prepare(`SELECT kind, subject, revision, count(*) AS reporters, group_concat(DISTINCT reason) AS reasons, max(created_at) AS newest
      FROM appearance_reports WHERE revision IS NOT NULL AND reason <> 'behaviour'
      GROUP BY kind, subject, revision ORDER BY reporters DESC, newest DESC LIMIT ${LIST_MAX}`),
    holds(db),
  ]);
  return access.results.length ? json({ reports: reports.results, quarantine: quarantine.results }) : denied();
};

const overview = async (env) => {
  const [pauses, reports, blocks, quarantine] = await Promise.all([
    env.DB.prepare("SELECT name, paused_by AS pausedBy, paused_at AS pausedAt FROM island_pauses").all(),
    env.DB.prepare(`SELECT p.login, r.kind, r.subject, r.revision, count(*) AS reporters, group_concat(DISTINCT r.reason) AS reasons, max(r.created_at) AS newest
      FROM appearance_report_feed r JOIN players p ON p.id = r.player_id GROUP BY r.player_id, r.kind, r.subject, r.revision ORDER BY reporters DESC, newest DESC LIMIT ${LIST_MAX}`).all(),
    env.DB.prepare(`SELECT b.player_id AS id, p.login, b.reason, b.blocked_at AS blockedAt FROM character_blocks b
      LEFT JOIN players p ON p.id = b.player_id WHERE p.banned_at IS NULL ORDER BY b.blocked_at DESC LIMIT ${LIST_MAX}`).all(),
    holds(env.DB).all(),
  ]);
  return json({ pauses: pauses.results, reports: reports.results, blocks: blocks.results, quarantine: quarantine.results });
};

// A null reviewer is the existing manual team. For a synced reviewer,
// check again in the mutation itself in case a refresh revoked access.
const moderateAppearance = async (env, body, now, reviewer) => {
  const kind = body.room === undefined ? "character" : "room", subject = body.room ?? body.handle;
  if (typeof subject !== "string" || !(kind === "room" ? roomKeys.includes(subject) : HANDLE.test(subject)))
    return json({ error: "which appearance?" }, 400);
  const db = env.DB, [current, previous] = await appearances(db, kind, subject, env);
  if (body.action === "inspect") {
    if (reviewer !== null && !await eligible(db).bind(reviewer).first()) return denied();
    const describe = row => row && { revision: row.revision, digest: row.digest, expires: row.expires, available: row.available };
    return json({ current: describe(current), previous: describe(previous) });
  }
  const changed = () => json({ error: "Check the current and previous revisions again." }, 409);
  if (typeof body.revision !== "string" || !/^[a-f0-9]{64}$/.test(body.revision)) return changed();
  if (body.action === "release") {
    const result = await db.prepare(`DELETE FROM appearance_quarantine WHERE revision = ?1 AND kind = ?2 AND subject = ?3
      AND (?4 IS NULL OR EXISTS (SELECT 1 FROM active_revision_moderators WHERE github_id = ?4))`)
      .bind(body.revision, kind, subject, reviewer).run();
    if (!result.meta.changes) return changed();
  } else {
    const target = [current, previous].find(row => row && row.revision === body.revision);
    if (!target) return changed();
    const rollback = body.action === "rollback";
    if (rollback && (target !== current || !previous || previous.revision !== body.previous || !previous.available)) return changed();
    // Pin both sides. Even a concurrent publication or handoff can never
    // extend this decision to a new revision or another account.
    const result = await db.prepare(`INSERT INTO appearance_quarantine(revision, player_id, kind, subject, replacement, created_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM appearance_owners WHERE player_id = ?2 AND token = ?7)
        AND (?8 IS NULL OR EXISTS (SELECT 1 FROM active_revision_moderators WHERE github_id = ?8))
        AND NOT EXISTS (SELECT 1 FROM appearance_quarantine WHERE revision = ?5)
      ON CONFLICT(revision) DO UPDATE SET replacement = excluded.replacement, created_at = excluded.created_at`)
      .bind(target.revision, target.player_id, kind, target.subject, rollback ? previous.revision : null, now, target.token, reviewer).run();
    if (!result.meta.changes) return changed();
  }
  if (kind === "character" && current) {
    await invalidateFiles([current.digest, previous?.digest].filter(Boolean));
    // Existing clients understand withdrawal. Revision-aware pages also
    // refresh the decision to pick up a rollback or release.
    const [visible] = await visibleRevisions(db, [current]);
    await announce(env, [{ handle: current.subject, digest: visible.digest || null }]);
  }
  return reviewer === null ? overview(env) : revisionOverview(db, reviewer);
};

// A verified App installation can publish before the first island sign-in.
// A chat-only record with neither is not an island account.
const islandAccount = "(last_login_at > 0 OR EXISTS (SELECT 1 FROM character_installations WHERE player_id = players.id))";

// Logins can be reused. Confirm the account before banning, pin its id and
// login on the write, and lift only the ban actually shown in the list.
const moderateAccount = async (env, me, body, now) => {
  const db = env.DB, { action, id } = body;
  const changed = () => json({ error: "Account or access changed. Check again." }, 409);
  if (action === "bans") {
    const after = body.after ?? 0, search = body.search ?? "";
    if (!Number.isSafeInteger(after) || after < 0) return json({ error: "Invalid page." }, 400);
    if (typeof search !== "string" || search && !HANDLE.test(search)) return json({ error: "Enter a GitHub login or ID." }, 400);
    const [access, page] = await db.batch([
      eligible(db).bind(me.id),
      db.prepare(`SELECT p.id, p.login, p.banned_at AS bannedAt, p.ban_reason, m.login AS moderator
        FROM players p LEFT JOIN players m ON m.id = CAST(substr(p.ban_reason, instr(p.ban_reason, ' (by ') + length(' (by ')) AS INTEGER)
        WHERE p.banned_at IS NOT NULL AND p.id > ?1
          AND (?2 = '' OR instr(lower(p.login), lower(?2)) > 0 OR CAST(p.id AS TEXT) = ?2)
        ORDER BY p.id LIMIT ${LIST_MAX + 1}`).bind(after, search),
    ]);
    if (!access.results.length) return denied();
    // Older profile bans used the report category in place of "Account ban".
    // Never attribute an arbitrary operator note or expose the reason.
    const bans = page.results.slice(0, LIST_MAX).map(({ id, login, bannedAt, ban_reason, moderator }) => {
      const match = /^(Account ban|[a-z]+) \(by ([1-9]\d*)\)$/.exec(ban_reason);
      const actor = match && (match[1] === "Account ban" || REASONS.includes(match[1])) ? Number(match[2]) : null;
      return { id, login, bannedAt, bannedBy: Number.isSafeInteger(actor) ? { id: actor, login: moderator } : null };
    });
    return json({ bans, next: page.results.length > LIST_MAX ? bans.at(-1).id : null });
  }
  if (action === "account") {
    if (typeof body.handle !== "string" || !HANDLE.test(body.handle) ||
        (id !== undefined && (!Number.isSafeInteger(id) || id <= 0))) return json({ error: "Invalid player." }, 400);
    const [access, matches] = await db.batch([
      eligible(db).bind(me.id),
      db.prepare(`SELECT id, login, banned_at FROM players WHERE lower(login) = lower(?1)
        AND (?2 IS NULL OR id = ?2) AND ${islandAccount} LIMIT 2`)
        .bind(CAST.get(body.handle.toLowerCase()) || body.handle, id ?? null),
    ]);
    if (!access.results.length) return denied();
    if (matches.results.length !== 1) return json({ error: "Couldn’t identify one account. Check Online Oogas." }, 409);
    const account = matches.results[0];
    if (account.banned_at !== null) return json({ error: "Already banned." }, 409);
    if (teamMember(env, account.id) || await canBan(env, account.id)) return json({ error: "This account is protected." }, 403);
    return json({ id: account.id, login: account.login });
  }
  if (!Number.isSafeInteger(id) || id <= 0) return json({ error: "Select an account first." }, 400);
  // Each batch matches the same account and current grant until its final
  // statement changes banned_at. A revoked grant leaves no partial changes.
  const target = `id = ?1 AND EXISTS (SELECT 1 FROM active_revision_moderators WHERE github_id = ?2)`;
  if (action === "unban" || action === "banPreview") {
    if (!Number.isSafeInteger(body.bannedAt) || body.bannedAt <= 0) return json({ error: "Select a ban first." }, 400);
    const match = target + " AND banned_at = ?3";
    const args = [id, me.id, body.bannedAt];
    if (action === "banPreview") {
      const account = db.prepare(`SELECT id, (SELECT repo_id FROM character_repos WHERE player_id = ?1) AS repo_id
        FROM players WHERE ${match}`).bind(...args);
      const player = await account.first();
      if (!player) return changed();
      let preview;
      try { preview = await previewRepositoryCharacter(env, player); }
      catch (e) {
        if (!e.refusal) return json({ error: "Couldn’t reach the repository. Try again." }, 503);
      }
      // The ban or the reviewer's grant can change while GitHub answers.
      if (!await account.first()) return changed();
      return preview ? json(preview) : json({ error: "No valid Ooga is available in this player’s public repository." }, 422);
    }
    // Preserve a separate character removal, including one made before the ban.
    const [, , result] = await db.batch([
      // Never revive a session issued by a sign-in already in flight at ban time.
      db.prepare(`DELETE FROM sessions WHERE player_id = ?1 AND EXISTS (SELECT 1 FROM players WHERE ${match})`).bind(...args),
      db.prepare(`DELETE FROM character_blocks WHERE player_id = ?1 AND blocked_at = ?3
        AND EXISTS (SELECT 1 FROM players WHERE ${match} AND ban_reason = reason || ' (by ' || blocked_by || ')')`).bind(...args),
      db.prepare(`UPDATE players SET banned_at = NULL, ban_reason = NULL WHERE ${match}`).bind(...args),
    ]);
    return result.meta.changes ? json({ ok: true }) : changed();
  }
  if (id === me.id || teamMember(env, id)) return json({ error: "This account is protected." }, 403);
  if (typeof body.login !== "string" || !HANDLE.test(body.login)) return json({ error: "Check the login." }, 400);
  const match = target + ` AND login = ?3 AND ${islandAccount} AND banned_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM active_revision_moderators WHERE github_id = ?1)`;
  const args = [id, me.id, body.login];
  const confirmed = `EXISTS (SELECT 1 FROM players WHERE ${match})`;
  const results = await db.batch([
    db.prepare(`INSERT INTO character_blocks (player_id, reason, blocked_by, blocked_at)
      SELECT id, 'Account ban', ?2, ?4 FROM players WHERE ${match} ON CONFLICT(player_id) DO NOTHING`).bind(...args, now),
    db.prepare(`DELETE FROM sessions WHERE player_id = ?1 AND ${confirmed}`).bind(...args),
    ...withdrawalStatements(env, id, confirmed, [me.id, body.login]),
    db.prepare(`UPDATE players SET banned_at = ?4, ban_reason = ?5 WHERE ${match}`).bind(...args, now, `Account ban (by ${me.id})`),
  ]);
  if (!results.at(-1).meta.changes) return changed();
  const gone = results[2].results;
  // Evict immediately. A room that cannot be reached retries on its sweep.
  await Promise.allSettled([revokeHome(env, id), revokeChats(env, { id: `ob_${id}` }, "logout-all"),
    announce(env, gone.map(({ handle }) => ({ handle, digest: null }))),
    ...gone.map(r => dropUnnamed(env, r.digest)),
    ...["island", "emberden-aquarium"].map(async name => env.ROOM?.getByName(name).forgetEquipment(id))]);
  return json({ ok: true });
};

const act = async (env, me, body, now) => {
  const { action } = body;
  if (action === "pause" || action === "resume") {
    if (!PAUSES.includes(body.what)) return json({ error: "pause joining or publishing" }, 400);
    if (action === "pause") await env.DB.prepare("INSERT INTO island_pauses (name, paused_by, paused_at) VALUES (?, ?, ?) ON CONFLICT(name) DO NOTHING").bind(body.what, me.id, now).run();
    else await env.DB.prepare("DELETE FROM island_pauses WHERE name = ?").bind(body.what).run();
    return overview(env);
  }
  if (!["block", "unblock", "dismiss"].includes(action)) return json({ error: "unknown action" }, 400);
  if (typeof body.handle !== "string" || !HANDLE.test(body.handle)) return json({ error: "whose Ooga?" }, 400);
  const them = await accountOf(env, body.handle);
  if (!them) return json({ error: "not found" }, 404);
  if (teamMember(env, them.id)) return json({ error: "A team member's account" }, 403);
  const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 200) : "moderated";
  const dismiss = () => env.DB.batch([
    env.DB.prepare("DELETE FROM character_reports WHERE player_id = ?").bind(them.id),
    env.DB.prepare("DELETE FROM appearance_reports WHERE player_id = ?").bind(them.id),
  ]);
  if (action === "block") {
    await env.DB.prepare(`INSERT INTO character_blocks (player_id, reason, blocked_by, blocked_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(player_id) DO UPDATE SET reason = excluded.reason, blocked_by = excluded.blocked_by, blocked_at = excluded.blocked_at`).bind(them.id, reason, me.id, now).run();
    await announce(env, await withdrawAll(env, them.id));
    // Read anew, and refused, rather than taken as unchanged, should the block be lifted.
    await env.DB.prepare("UPDATE character_repos SET head = NULL WHERE player_id = ?").bind(them.id).run();
    await dismiss();
  }
  if (action === "unblock") await env.DB.prepare("DELETE FROM character_blocks WHERE player_id = ?").bind(them.id).run();
  if (action === "dismiss") await dismiss();
  return overview(env);
};

export const handleCharacterModeration = async (request, env, url) => {
  if (!env.DB) return json({ error: "unavailable" }, 503);
  let found;
  try { found = await getSessionFromRequest(request, env, true); } catch { return json({ error: "unavailable" }, 503, { "retry-after": "5" }); }
  if (!found) return json({ error: "unauthenticated" }, 401);
  const me = found.player, reporting = url.pathname === "/api/characters/report";
  const team = teamMember(env, me.id), synced = !reporting && await canBan(env, me.id);
  if (!reporting) {
    if (url.pathname !== "/api/characters/moderation" || !team && !synced) return denied();
    if (request.method === "GET") return team ? overview(env) : revisionOverview(env.DB, me.id);
  }
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405, { allow: reporting ? "POST" : "GET, POST" });
  if (!fromSite(request, env.SITE_ORIGIN)) return json({ error: "forbidden" }, 403);
  if (!(await allowed(env.EQUIPMENT_LIMITER, `${me.id}:moderation`))) return json({ error: "limited" }, 429, { "retry-after": "60" });
  let body;
  try { body = JSON.parse(await readBody(request, 2048) || "null"); } catch { body = null; }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "bad json" }, 400);
  const now = Math.floor(Date.now() / 1000);
  if (!reporting) {
    if (["account", "bans", "banPreview", "ban", "unban"].includes(body.action))
      return synced ? moderateAccount(env, me, body, now) : denied();
    if (["inspect", "quarantine", "rollback", "release"].includes(body.action))
      return moderateAppearance(env, body, now, team ? null : me.id);
    return team ? act(env, me, body, now) : denied();
  }
  return typeof body.handle === "string" && HANDLE.test(body.handle) ? report(env, me, body, now) : json({ error: "whose Ooga?" }, 400);
};

/** Daily (index.js): reports nobody acted on go after REPORT_KEEP_S. */
export const pruneCharacterReports = db => db.batch([
  db.prepare("DELETE FROM appearance_reports WHERE created_at < ?").bind(Math.floor(Date.now() / 1000) - REPORT_KEEP_S),
  db.prepare("DELETE FROM character_reports WHERE created_at < ?").bind(Math.floor(Date.now() / 1000) - REPORT_KEEP_S),
  db.prepare("DELETE FROM appearance_previous WHERE expires <= unixepoch()"),
  db.prepare("DELETE FROM revision_moderators WHERE checked_at <= unixepoch() - 1800"),
]);
