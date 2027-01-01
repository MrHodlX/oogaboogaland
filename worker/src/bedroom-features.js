// Hosted bedrooms ship together. A partial set of local preview switches
// must never expose guest controls without island admission and privacy.
// Both floors share a single door authority. Numbered homes cannot
// grant access. Legacy sockets still need their doors during a drain.
import { splitIsland } from "./socket-home.js";

const hosted = env => env?.ENVIRONMENT === "staging" || env?.ENVIRONMENT === "production";
export const bedroomHost = env => !splitIsland(env) ? "island" :
  env.DESTINATION_HQ === "1" && env.DESTINATION_ADMISSION === "1" ? "island-hq" : null;
// Both may still hold sockets during rollback. Call only after releasing
// the local input gate. Simultaneous writes must never wait on one another.
export const refreshOtherDoors = async (room, effect) => {
  const env = room.env;
  if (env.MOVEMENT_HOST !== "drain" || bedroomHost(env) !== "island-hq") return;
  const host = room.ctx.id.name;
  if (host !== "island" && host !== "island-hq") return;
  const peer = host === "island" ? "island-hq" : "island";
  // A retiring stub may fail during the rollout. Retry only the refresh
  // on a fresh stub, never the write, and never acknowledge a stale door.
  try { await env.ROOM.getByName(peer).refreshBedrooms(effect); }
  catch (e) {
    if (!e.retryable || e.overloaded) throw e;
    await env.ROOM.getByName(peer).refreshBedrooms(effect);
  }
};
const live = (env, name) => {
  if (env.PERSONAL_BEDROOMS !== "1" || env.CHARACTER_REPOS !== "1") return false;
  if (name === "island" && env.MOVEMENT_HOST === "drain") return true;
  const host = bedroomHost(env);
  return !!host && (!name || name === host);
};
const loopback = env => /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.SITE_ORIGIN);

export const access = (env, name) => hosted(env) ? live(env, name) : env?.BEDROOM_ACCESS === "1";
export const privacy = (env, name) => hosted(env) ? live(env, name) :
  env?.ENVIRONMENT === "local" && env.BEDROOM_PRIVACY === "1";
export const editing = (env, name) => hosted(env) ? live(env, name) : env?.BEDROOM_EDITOR === "1" && loopback(env);
export const lighting = env => hosted(env) ? live(env) :
  env?.BEDROOM_LIGHTING === "1" && privacy(env) && access(env) && editing(env);
export const interiors = env => hosted(env) ? live(env) :
  env?.BEDROOM_INTERIORS === "1" && access(env) && loopback(env);
// Separate rollout. A standalone editor or a partial set of switches
// cannot publish assets to visitors.
export const personalArt = env => env?.PERSONAL_ROOM_ART === "1" && editing(env) && privacy(env) && interiors(env);

// The legacy laptop grant belongs to both the account and the door.
// It remains independent of the private Ooga+ decision.
export const pilot = (env, id) => env.ENVIRONMENT === "local" && editing(env) &&
  !!id && String(id) === env.BEDROOM_LAPTOP_OWNER;
export const hq2 = env => env.ENVIRONMENT === "production" && env.BEDROOM_HQ2_MEDIA === "1" && editing(env);
export const canHost = (env, id, key) => pilot(env, id) ||
  hq2(env) && id === 95375789 && key === "10.915214,-7,20.528532";
