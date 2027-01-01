// Private policy only. The caller authenticates the numeric GitHub ID on each operation.
// Never pass a request body as policy or context. No live action enables this policy yet.
import { readCoverage } from "./ooga-plus.js";
import { chatHostRules } from "./chat-host-roster.js";
import { mayHost } from "./poker-hosting.js";
import { canHost } from "./bedroom-features.js";

const LIBRARIES = new Map([
  ["library.oogas", 3], ["library.rooms", 3], ["library.pets", 3], ["library.outfits", 5],
]);
const ALLOW = Object.freeze({ state: "allow" }), DENY = Object.freeze({ state: "deny" });
const RETRY = Object.freeze({ state: "retry" }), EXISTING = Object.freeze({ state: "existing" });

// Either independent grant suffices. An unanswered check cannot establish the free tier.
const benefits = async (db, id, now, team) => {
  let paid;
  try { paid = (await readCoverage(db, id, now)).active; }
  catch { paid = null; }
  if (paid) return true;
  if (!team) return paid;
  const verified = await team(id, now);
  return verified === true ? true : verified === false ? paid : null;
};

// A private forecast uses one coverage decision for all four categories.
// It grants no action. Imports and selections still authorize at use.
const allowance = (plus, slots) => plus ? slots : 1;
export const designLimits = async (env, owner) => {
  const plus = await benefits(env.DB, owner, Date.now(), env.DESIGN_LIBRARY.team);
  if (plus === null) return null;
  const limits = {};
  for (const [name, slots] of LIBRARIES) limits[name.slice("library.".length)] = allowance(plus, slots);
  return limits;
};

/** Configure once on the server. "existing" delegates to today's rules and grants nothing by itself.
 * eligible covers the operation's ownership, location, admission and moderation checks. Hosts also
 * need current capacity. The caller still reserves and rechecks before committing the action. */
export const createOogaPlusAccess = ({ version, enabled = [], team, clock = Date.now } = {}) => {
  const features = new Set(version === 1 ? enabled : []);
  return async (env, id, action, context) => {
    const slots = LIBRARIES.get(action);
    const chat = action === "chat.host" || action === "stream.host";
    const screen = action === "screen.host";
    if (!slots && !chat && !screen && action !== "suite.host") return DENY;
    if (!features.has(action)) return EXISTING;
    if (!Number.isSafeInteger(id) || id <= 0 || context?.eligible !== true) return DENY;
    if (!slots && context.capacity !== true) return DENY;
    if ((slots || screen) && context.ownerId !== id) return DENY;
    if (screen && (typeof context.roomKey !== "string" || !context.roomKey)) return DENY;

    try {
      const now = clock();
      const player = await env.DB.prepare("SELECT banned_at FROM players WHERE id = ?1").bind(id).first();
      // Only the authenticated Chat bridge can have a principal without an island account.
      if (player && player.banned_at !== null) return DENY;
      if (!player && (!chat || context.bridge !== true)) return DENY;

      let missingRoster = false;
      if (chat) {
        const { manual, member } = await chatHostRules(env.DB, id, now);
        if (manual === 0) return DENY;
        if (manual === 1 || member === 1) return ALLOW;
        missingRoster = member === null;
      }
      if (!player) return missingRoster ? RETRY : DENY;
      if (action === "suite.host" && mayHost(env, id)) return ALLOW;
      if (screen && canHost(env, id, context.roomKey)) return ALLOW;

      const plus = await benefits(env.DB, id, now, team);
      if (plus === null || !plus && missingRoster) return RETRY;
      if (slots) return { state: "allow", limit: allowance(plus, slots) };
      return plus ? ALLOW : DENY;
    } catch {
      return RETRY;
    }
  };
};
