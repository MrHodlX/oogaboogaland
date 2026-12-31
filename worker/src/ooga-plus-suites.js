// Private poker admission. The door and seat hints spend nothing. Only the first
// accepted rules start a game. There is no running meter on play or settlement.
import { createOogaPlusAccess } from "./ooga-plus-access.js";
import { createHostingMeter } from "./ooga-plus-hosting.js";
import { SUITE_COUNT } from "./poker-suites.js";

const action = "suite.host";
const clock = () => Date.now();
const access = createOogaPlusAccess({ version: 1, enabled: [action], clock });
const meter = createHostingMeter({ version: 1, limits: { [action]: { slots: SUITE_COUNT } }, clock });
const context = { eligible: true, capacity: true, viewers: 0 };

export const check = (env, id) => access(env, id, action, context);
export const offer = async (env, id) => {
  const { state } = await check(env, id);
  return state === "retry" ? null : state === "allow";
};

export const reserve = async (env, id) => {
  const ticket = await meter.preview(env, { id, action, session: crypto.randomUUID() }, context);
  const result = ticket.state === "preview" ? await meter.reserve(env, ticket, context) : ticket;
  // A lost acknowledgement or close can leave this payer's row busy until
  // its deadline. Only a fresh access denial should give up their chair.
  if (result.state === "deny" && (await check(env, id)).state !== "deny") return { state: "retry" };
  return result;
};

// A lost close releases at the reservation deadline. A later game has a different lease.
export const release = (env, seat) => meter.close(env.DB, seat).catch(() => false);
