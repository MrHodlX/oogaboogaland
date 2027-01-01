// Only reviewed island code can associate a route with a release, a private
// invitation and a room namespace. A request can select an entry by ID only.
import { sha256Hex } from "../crypto.js";
import { breakwaterRelease } from "./release.js";

const reviewed = new Map([
  ["breakwater", {
    name: "Breakwater",
    description: "A private visit by w-s-bitcoin. Explore the coast, ring the pier bell and fly to the islands.",
    rooms: true,
    release: breakwaterRelease,
    invitation: env => env.BREAKWATER_PILOT,
    room: env => env.LAND_BREAKWATER_ROOM
  }]
]);

export function landPilot(env, id) {
  if (env.LAND_TRAVEL !== "1") return null;
  const entry = reviewed.get(id);
  const profile = entry?.release(env.ENVIRONMENT);
  if (!profile || env.SITE_ORIGIN !== profile.parent) return null;
  const pilot = entry.invitation(env);
  if (!pilot || pilot.digest !== profile.release) return null;
  // Only the separately configured, reviewed public release can omit the invitation.
  const shared = pilot.access === "signed-in-voice-v1";
  if (shared) {
    if (pilot.players !== undefined || pilot.rooms !== true || pilot.until !== 0) return null;
  } else if (pilot.access !== undefined || !Number.isSafeInteger(pilot.until) || pilot.until <= Date.now() / 1000 ||
      !Array.isArray(pilot.players) || pilot.players.length !== 1 ||
      !Number.isSafeInteger(pilot.players[0]) || pilot.players[0] <= 0 ||
      (pilot.rooms !== undefined && typeof pilot.rooms !== "boolean")) return null;
  // This is the entire public description. Keep the account list, binding
  // names and fallback body index out of the page and the frame.
  const info = { id, name: entry.name, description: shared ?
    "Explore the coast, ring the pier bell and fly to the islands. Built by w-s-bitcoin." : entry.description,
    disclosure: "Share your public Ooga, name, gear, active pet and a temporary visitor ID with " +
      entry.name + ". Your look updates as you play.",
    sharing: entry.rooms && pilot.rooms !== false ?
      "Join the shared room. Others in the room can see your Ooga, movement and actions." : null };
  if (shared) {
    info.voice = true;
    info.sharing += " Nearby voice is optional. You join muted. Players within 12 m can hear you when you turn on your mic.";
  }
  return { ...pilot, profile, info, path: "/x/" + id, service: entry.room(env),
    admits: owner => Number.isSafeInteger(owner) && owner > 0 && (shared || pilot.players[0] === owner),
    file: "land-" + id + "-" + profile.release + ".html" };
}

// The same frame can be offered with different permissions. Bind the
// displayed terms, artifacts and window to every one-use proof and recheck.
export function visitConsent({ info, path, file, profile, until }) {
  return sha256Hex(JSON.stringify(["visit-v1", info, path, file, profile.parent, profile.origin,
    profile.scenery, profile.sceneryBytes, profile.policy, until]));
}
