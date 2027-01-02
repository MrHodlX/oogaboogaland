// Only the OBL chamber can redeem a grant. The reviewed frame sees the
// public look and a per-visit pseudonym, never an account or room credential.
import { allowed, clientIp, fromSite, getSessionFromRequest, json, readBody } from "./http.js";
import { randomToken, sha256Hex, toBase64Url } from "./crypto.js";
import { publicBodies, visibleRevisions } from "./appearance-revisions.js";
import { landPilot, visitConsent } from "./land/visits.js";

const TOKEN = /^[A-Za-z0-9_-]{43}$/, DIGEST = /^[a-f0-9]{64}$/;
const token = value => typeof value === "string" && TOKEN.test(value);
const encode = text => new TextEncoder().encode(text);
const denied = () => json({ error: "visit_unavailable" }, 403);

// Resolve from the owner's publication and the same moderation decision used
// by the public roster. A missing publication may use a pinned island bake
// or the default Ooga. A held or foreign publication must never fall through.
export const landAppearance = async (env, player, handle, pilot) => {
  const row = await env.DB.prepare(`SELECT d.stamp, c.player_id, c.digest, c.movements, c.pets, o.token,
      EXISTS(SELECT 1 FROM character_blocks WHERE player_id = ?2) AS blocked
    FROM appearance_decisions d LEFT JOIN ${publicBodies(env)} c ON c.handle = ?1
    LEFT JOIN appearance_owners o ON o.player_id = c.player_id WHERE d.id = 1`).bind(handle, player.id).first();
  if (!row || row.blocked) return null;
  if (row.player_id === null) {
    const bundled = pilot.bundled;
    const digest = bundled && Object.hasOwn(bundled, handle) ? bundled[handle] : null;
    if (digest !== null && (typeof digest !== "string" || !DIGEST.test(digest))) return null;
    return { stamp: row.stamp, digest, revision: digest || "default" };
  }
  if (env.CHARACTER_REPOS !== "1" || row.player_id !== player.id || !row.token) return null;
  const [visible] = await visibleRevisions(env.DB, [{ ...row, kind: "character", subject: handle }]);
  if (!visible.digest) return null;
  return { stamp: row.stamp, digest: visible.digest, revision: visible.revision,
    pets: visible.pets, movements: visible.movements };
};

// Recheck the session and the publication decision in the write itself.
// Numbered parameters 1–8 are identical for issue and exchange.
const current = `EXISTS (SELECT 1 FROM sessions s JOIN players p ON s.player_id = p.id
  WHERE s.token_hash = ?1 AND p.id = ?6 AND p.login = ?7 AND p.banned_at IS NULL
    AND s.expires_at > unixepoch() AND NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id = p.id))
  AND (SELECT stamp FROM appearance_decisions WHERE id = 1) = ?8`;

export const handleLandTravel = async (request, env, url) => {
  const route = /^\/api\/land-travel\/(request|exchange|check|room-request|room\/([a-z0-9-]{1,48}))$/.exec(url.pathname);
  const page = /^\/x\/([a-z0-9-]{1,48})$/.exec(url.pathname);
  const missing = () => json({ error: "not_found" }, 404);
  if (env.LAND_TRAVEL !== "1" || url.origin !== env.SITE_ORIGIN || (!route && !page)) return missing();
  if (page) {
    const pilot = landPilot(env, page[1]);
    return pilot ? chamber(request, env, url, pilot) : missing();
  }
  const parent = env.SITE_ORIGIN, check = route[1] === "check";
  const socket = !!route[2], room = socket || route[1] === "room-request";
  const method = socket ? "GET" : "POST";
  if (request.method !== method) return json({ error: "method_not_allowed" }, 405, { allow: method });
  if (!fromSite(request, parent) || url.search) return denied();
  if (socket ? request.headers.get("origin") !== parent || request.headers.get("upgrade") !== "websocket" :
      request.headers.get("content-type") !== "application/json") return denied();

  const unavailable = () => json({ error: "unavailable" }, 503);
  if (!env.DB || !env.LAND_TRAVEL_LIMITER) return unavailable();
  try {
    if (!await allowed(env.LAND_TRAVEL_LIMITER, "ip:" + clientIp(request))) return json({ error: "rate_limited" }, 429);
    let data;
    if (!socket) {
      try { data = JSON.parse(await readBody(request, 2048)); } catch { return denied(); }
    }
    const id = socket ? route[2] : data?.id;
    const pilot = landPilot(env, id);
    if (!pilot) return missing();
    if (!pilot.service) return unavailable();
    if (room && !pilot.info.sharing) return denied();
    const found = await getSessionFromRequest(request, env, true);
    if (!found) return json({ error: "sign_in_required" }, 401);
    const { player, session, character } = found;
    if (!pilot.admits(player.id) || !character) return denied();
    const { handle } = character;
    if (!await allowed(env.LAND_TRAVEL_LIMITER, "player:" + player.id)) return json({ error: "rate_limited" }, 429);
    const issue = route[1] === "request" || route[1] === "room-request";
    const consent = await visitConsent(pilot);
    if (socket) {
      const parts = request.headers.get("sec-websocket-protocol")?.split(/,\s*/);
      if (!parts || parts[0] !== "obl.land.v1" || !(parts.length === 3 || parts.length === 4 && parts[3] === "roster.32") ||
          !parts[1].startsWith("code.") || !parts[2].startsWith("proof.")) return denied();
      data = { code: parts[1].slice(5), verifier: parts[2].slice(6) };
    } else {
      if (data.path !== pilot.path || data.origin !== pilot.profile.origin || data.consent !== consent ||
          data.file !== pilot.file || Object.keys(data).length !== (check ? 6 : 7)) return denied();
    }
    // Solo visits have no room socket to signal withdrawal. Recheck the same
    // public body and service window without issuing a grant or listing peers.
    if (check) {
      const look = await landAppearance(env, player, handle, pilot);
      if (!look || look.digest !== data.revision) return denied();
      const ready = await pilot.service.getByName(id).ready(pilot.digest, pilot.until);
      return ready ? json({ active: true }) : unavailable();
    }
    if (issue ? !token(data.challenge) || !Object.hasOwn(data, "revision") :
        !token(data.code) || !token(data.verifier)) return denied();
    const look = await landAppearance(env, player, handle, pilot);
    if (!look || issue && data.revision !== look.digest) return denied();
    const destination = JSON.stringify([consent, room ? "room-v1" : "visit-v1"]);
    const revision = JSON.stringify([handle, look.revision]);
    const code = issue ? randomToken() : data.code;
    const args = [session.token_hash, id, await sha256Hex(code), destination, revision,
      player.id, player.login, look.stamp];
    if (issue) {
      const result = await env.DB.prepare(`INSERT INTO land_travel_grants
        (session_hash, land_id, code_hash, destination, appearance, challenge, expires_at)
        SELECT ?1, ?2, ?3, ?4, ?5, ?9, unixepoch() + 30 WHERE ${current}
        ON CONFLICT(session_hash, land_id) DO UPDATE SET code_hash = excluded.code_hash,
          destination = excluded.destination, appearance = excluded.appearance,
          challenge = excluded.challenge, expires_at = excluded.expires_at`)
        .bind(...args, data.challenge).run();
      return result.meta.changes === 1 ? json({ code }) : denied();
    }
    const proof = toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encode(data.verifier))));
    // A competing exchange must win this same deletion. No isolate-local state.
    const result = await env.DB.prepare(`DELETE FROM land_travel_grants WHERE session_hash = ?1
      AND land_id = ?2 AND code_hash = ?3 AND destination = ?4 AND appearance = ?5
      AND challenge = ?9 AND expires_at > unixepoch() AND ${current}`).bind(...args, proof).run();
    if (result.meta.changes !== 1) return denied();
    const currentPilot = landPilot(env, id);
    if (!currentPilot?.admits(player.id) || consent !== await visitConsent(currentPilot)) return denied();
    if (socket) {
      // Construct a private upgrade. Cookies and the proof stay with Core.
      return await currentPilot.service.getByName(id).fetch("https://land-room.internal/join", {
        headers: { upgrade: "websocket", "x-land-release": pilot.digest, "x-land-owner": String(player.id),
          "x-land-session": session.token_hash, "x-land-handle": handle, "x-land-digest": look.digest || "",
          "x-land-consent": consent, "x-land-until": String(pilot.until) }
      });
    }
    // The frame pass is independent of the grant and is never sent to game code.
    const frame = await currentPilot.service.getByName(id).frame(pilot.digest, pilot.until);
    const pass = pilot.profile.scenery ? frame?.pass : frame;
    if (!token(pass) || (pilot.profile.scenery && !token(frame.scenery))) return unavailable();
    return json({ mode: "account", id, subject: randomToken(), handle, revision: look.digest, pass,
      ...(pilot.profile.scenery ? { scenery: frame.scenery } : {}) });
  } catch { return unavailable(); }
};

// Only the reviewed page can frame this release. Start from the normal hosted
// chamber so the same renderer, wardrobe, sign-in and menu code stay in charge.
async function chamber(request, env, url, pilot) {
  if (request.method !== "GET" || url.search) return denied();
  const unavailable = () => json({ error: "unavailable" }, 503);
  if (!pilot.service || !env.LAND_TRAVEL_LIMITER || !env.ASSETS) return unavailable();
  try {
    if (!await allowed(env.LAND_TRAVEL_LIMITER, "ip:" + clientIp(request))) return json({ error: "rate_limited" }, 429);
    const found = await getSessionFromRequest(request, env, true);
    if (!found) return new Response(null, { status: 302, headers: {
      location: "/auth/login?next=" + encodeURIComponent(pilot.path), "cache-control": "no-store" } });
    if (!pilot.admits(found.player.id) || !found.character) return denied();
    const look = await landAppearance(env, found.player, found.character.handle, pilot);
    if (!look || look.digest !== null && !DIGEST.test(look.digest)) return denied();
    const { parent, origin, sceneryBytes } = pilot.profile;
    const asset = await env.ASSETS.fetch(new Request(parent + "/bifrost"));
    if (asset.status !== 200) return unavailable();
    const html = await asset.text(), policy = "worker-src 'self';";
    const marker = '<meta name="referrer" content="no-referrer">';
    if (!html.includes(policy) || !html.includes(marker) || html.includes("frame-src ")) return unavailable();
    const start = '<script src="/land-visit.js" data-appearance="' + (look.digest || "default") +
      '" data-visit="' + encodeURIComponent(JSON.stringify(pilot.info)) + '" data-consent="' + await visitConsent(pilot) +
      '" data-origin="' + origin + '" data-scenery="' + (sceneryBytes || 0) +
      '" data-release="' + pilot.digest + '" data-until="' + pilot.until +
      '"></script><link rel="stylesheet" href="/land-visit.css">';
    return new Response(html.replace(policy, policy + " frame-src " + origin + ";").replace(marker, marker + start),
      { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
        "referrer-policy": "no-referrer", "x-frame-options": "DENY", "x-content-type-options": "nosniff",
        "permissions-policy": "microphone=(self), camera=(), geolocation=()", "x-robots-tag": "noindex" } });
  } catch { return unavailable(); }
}
