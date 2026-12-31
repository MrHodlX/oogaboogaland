// A trusted host supplies a separate set of bindings per land. The room
// caps total admission, including reservations. Each pool places its own
// connections using the island's pressure threshold and placement rule.
import { place, SPLIT } from "../partition-policy.js";

export const homeSize = 8;
export const target = Math.ceil(homeSize * SPLIT) - 1;
export function enabled(env) {
  return env.LAND_MULTIPLAYER === "elastic-v1" && !!env.LAND_HOMES && !!env.MOVEMENT_OWNERS &&
    !!env.LAND_DIRECTORY && /^(?:[1-9]|[12][0-9]|3[0-2])$/.test(env.LAND_SEATS);
}
export function landScale(env) {
  if (!enabled(env)) throw Error("Invalid land scaling profile");
  const seats = Number(env.LAND_SEATS);
  return { seats, count: Math.ceil(seats / homeSize), place: assign };
}

function assign(pool, hints) {
  const active = pool.filter(p => p.seats);
  if (!active.some(p => p.seats < target)) {
    const spare = pool.find(p => !p.seats);
    if (spare) return spare.owner;
  }
  return place(active, hints, homeSize);
}
