// A scheduled island job reads the private OogaBoogaX membership for both kinds of chat.
// Only a complete, newer snapshot replaces the previous one. Never put the token, the
// response or an account in an error. See docs/ooga-chat-operations.md for provisioning.
import { readAppRoster } from "./chat-members-app.js";

const QUERY = `query ChatHosts($after: String) {
  organization(login: "OogaBoogaX") {
    viewerIsAMember
    membersWithRole(first: 100, after: $after) {
      totalCount nodes { databaseId } pageInfo { hasNextPage endCursor }
    }
  }
}`;
const MAX_PAGES = 20;
export const ROSTER_MAX_AGE_MS = 60 * 60 * 1000;

const readPersonalRoster = async (token, fetcher) => {
  const headers = { authorization: "Bearer " + token, "user-agent": "OogaBoogaLand", accept: "application/vnd.github+json" };
  const signal = AbortSignal.timeout(30000);
  const read = async (path, options) => {
    const res = await fetcher("https://api.github.com" + path, { headers, signal, redirect: "error", ...options });
    if (res.status !== 200) throw new Error("GitHub membership unavailable");
    return res.json();
  };
  // A public-only list can look complete. Require the member-only API and the same
  // active account in the result. Invited accounts are outside membersWithRole.
  const self = await read("/user/memberships/orgs/OogaBoogaX");
  if (self?.state !== "active" || self.organization?.login !== "OogaBoogaX") return null;
  const ids = new Set();
  let after = null, count;
  for (let page = 0; page < MAX_PAGES; page++) {
    const reply = await read("/graphql", { method: "POST", headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ query: QUERY, variables: { after } }) });
    const org = reply?.data?.organization, members = org?.membersWithRole;
    if (reply?.errors || org?.viewerIsAMember !== true || !Array.isArray(members?.nodes)) return null;
    if (!page) count = members.totalCount;
    if (!Number.isSafeInteger(count) || count < 1 || count > MAX_PAGES * 100 || members.totalCount !== count ||
      !members.nodes.length || members.nodes.length > 100) return null;
    for (const node of members.nodes) {
      const id = node?.databaseId;
      if (!Number.isSafeInteger(id) || id <= 0 || ids.has(id)) return null;
      ids.add(id);
    }
    const info = members.pageInfo;
    if (info?.hasNextPage === false) return ids.size === count && ids.has(self.user?.id) ? [...ids] : null;
    if (info?.hasNextPage !== true || ids.size >= count || typeof info.endCursor !== "string" || !info.endCursor || info.endCursor === after) return null;
    after = info.endCursor;
  }
  return null;
};

export const syncChatHosts = async (env, fetcher = fetch) => {
  const at = Date.now();
  try {
    // Roll out independently. Once the App binding exists, no failure can fall back to a personal token.
    const ids = env.CHAT_MEMBERS_APP !== undefined ? await readAppRoster(env, fetcher)
      : env.CHAT_MEMBERS_TOKEN && await readPersonalRoster(env.CHAT_MEMBERS_TOKEN, fetcher);
    if (!ids) throw new Error("Unverified roster");
    await env.DB.prepare(`INSERT INTO chat_host_roster (singleton, checked_at, github_ids) VALUES (1, ?, ?)
      ON CONFLICT (singleton) DO UPDATE SET checked_at = excluded.checked_at, github_ids = excluded.github_ids
      WHERE excluded.checked_at > chat_host_roster.checked_at`).bind(at, JSON.stringify(ids)).run();
  } catch {
    // A stable, redacted scheduled exception for the per-Worker failure monitor.
    throw new Error("Chat host roster refresh failed");
  }
};

// Manual grants and revocations win. The public cards seeded by 0038 are history only,
// even on replay. A missing or expired roster means unavailable, distinct from a refusal.
const MANUAL = `(SELECT allowed FROM chat_host_access WHERE github_id = ?1 AND change_ref <> 'public-team-2026-12-20'
  ORDER BY decision DESC LIMIT 1)`;
const ROSTER = `(SELECT EXISTS (SELECT 1 FROM json_each(github_ids) WHERE value = ?1)
  FROM chat_host_roster WHERE singleton = 1 AND checked_at > ?2 AND checked_at <= ?3)`;
export const hostAccess = (db, id, at) => db.prepare(`SELECT COALESCE(${MANUAL}, ${ROSTER}) AS allowed`)
  .bind(id, at - ROSTER_MAX_AGE_MS, at).first("allowed");

// A separate grant can replace a missing roster match, never an explicit revocation.
export const chatHostRules = (db, id, at) => db.prepare(`SELECT manual,
  CASE WHEN manual IS NULL THEN ${ROSTER} END AS member FROM (SELECT ${MANUAL} AS manual)`)
  .bind(id, at - ROSTER_MAX_AGE_MS, at).first();
