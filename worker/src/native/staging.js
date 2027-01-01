// Only the optional staging configuration uses this entry. All island
// requests, account operations and normal maintenance stay on the same Core.
import island from "../index.js";
import { lands } from "./gateway.js";
export * from "../index.js";

async function checkGame(env) {
  const { land, release, version, script, style } = env.NATIVE_STAGE;
  const game = env.NATIVE_CHECK.getByName(lands[land].name);
  const state = await game.operate({ land, release, action: "status" });
  if (state.land !== land || state.release !== release || state.version !== version ||
      state.script !== script || state.style !== style || state.open !== false || state.players !== 0)
    throw Error("Closed native staging check failed");
}

export default {
  ...island,
  scheduled(controller, env, ctx) {
    // Reuse the ten-minute tick for an hour. No new trigger or public probe.
    if (controller.cron === "3,13,23,33,43,53 * * * *" && controller.scheduledTime < env.NATIVE_STAGE.until)
      ctx.waitUntil(checkGame(env));
    return island.scheduled(controller, env, ctx);
  }
};
