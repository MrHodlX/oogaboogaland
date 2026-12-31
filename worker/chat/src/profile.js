// Character Profiles from Ooga Chat (src/js/character-profile.js, worker/src/profiles.js): reading any Ooga's profile,
// and its owner saving their own, both through the island's private bridge (`profile`, `profileSave`), which keeps them
// beside the island's own display name. Anyone may read; only a GitHub principal may save, and the island decides again
// that it owns an Ooga. A saved display name is also this account's chosen name here (`chooseDisplay`), as the
// Commons name field's is (commons.js).
//   GET /api/chat/profile/<handle>   `{ profile }`
//   PUT /api/chat/profile            `{ revision, display?, bio?, ... }` in, `{ profile }` out; 400 `{ errors }`, 409 `{ profile }`

import { bridgeCall } from "./bridge.js";
import { allowed, clientIp, fromSite, json, readBody, refusal } from "./http.js";
import { assertion, chooseDisplay, readSession } from "./session.js";

const HANDLE = /^[A-Za-z0-9-]{1,39}$/, BODY_MAX = 8192;

export const handleProfile = async (request, env, url) => {
  const path = url.pathname;
  if (path.startsWith("/api/chat/profile/")) {
    if (request.method !== "GET") return refusal("method_not_allowed", 405);
    if (!(await allowed(env.CHAT_PUBLIC_LIMITER, clientIp(request)))) return refusal("rate_limited", 429, { retryable: true, retryAfter: 60 });
    let handle = "";
    try { handle = decodeURIComponent(path.slice("/api/chat/profile/".length)); } catch { handle = ""; }
    if (!HANDLE.test(handle)) return refusal("not_found", 404);
    // A signed-in GitHub visitor is named, so the island can answer their own Ooga before they have an account there.
    let reader = null;
    try { reader = await readSession(request, env); } catch { reader = null; }
    const reply = await bridgeCall(env, "profile", { handle }, reader && reader.principal && reader.principal.provider === "github" ? assertion(reader.principal) : undefined);
    if (reply.ok && reply.result?.profile) {
      const { profile, profileDates } = reply.result;
      return json(profileDates === true ? { profile, profileDates } : { profile });
    }
    if (!reply.ok && reply.error.code === "not_found") return refusal("not_found", 404);
    return refusal("unavailable", 503, { retryable: true, retryAfter: 5 });
  }
  if (path !== "/api/chat/profile") return refusal("not_found", 404);
  if (request.method !== "PUT") return refusal("method_not_allowed", 405);
  if (!fromSite(request, env.SITE_ORIGIN)) return refusal("forbidden", 403);
  let found;
  try { found = await readSession(request, env); } catch { return refusal("unavailable", 503, { retryable: true, retryAfter: 5 }); }
  if (!found) return refusal("auth_required", 401);
  if (found.principal.provider !== "github") return refusal("capability_required", 403);
  if (!(await allowed(env.CHAT_AUTH_LIMITER, found.principal.id))) return refusal("rate_limited", 429, { retryable: true, retryAfter: 60 });
  const raw = await readBody(request, BODY_MAX);
  if (raw === null) return refusal("too_large", 413);
  let profile;
  try { profile = JSON.parse(raw); } catch { return refusal("malformed", 400); }
  const reply = await bridgeCall(env, "profileSave", { profile }, assertion(found.principal));
  if (!reply.ok) {
    if (reply.error.code === "capability_required") return refusal("capability_required", 403);
    return refusal("unavailable", 503, { retryable: true, retryAfter: 5 });
  }
  const { status, ...answer } = reply.result || {};
  if (status === 200 && answer.profile && typeof answer.profile.display === "string") await chooseDisplay(env.DB, found.principal.id, answer.profile.display);
  return json(answer, Number.isInteger(status) ? status : 503);
};
