// Deployment policy, selected by the trusted Worker class, never by a packet.
// Each service owns its directory and owner namespaces. The same position
// rule gates both the hot input path and the durable handoff checkpoint.
import { multiplayerRuntime } from "./multiplayer-runtime.js";

export const outside = Object.freeze({
  zone: "outside",
  directory: "outside-v1",
  ownerName: n => "outside-owner-" + n,
  enabled: env => multiplayerRuntime(env) && env.MOVEMENT_PILOT === "1",
  position: p => Number.isFinite(p.x) && Math.abs(p.x) <= 360 && Number.isFinite(p.z) && Math.abs(p.z) <= 360 &&
    Number.isFinite(p.y) && p.y >= -130 && p.y <= 100 && Number.isFinite(p.yaw)
});
