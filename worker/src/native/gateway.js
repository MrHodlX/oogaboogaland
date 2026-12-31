// Core chooses the owner for authenticated socket upgrades and account deletion together.
// A binding alone never switches traffic. Once selected, never fall back to a second writer.
export const lands = {
  valhodl: { name: "keep:keep:v1", key: "VALHODL", game: "keep", kind: "keep",
    binding: "VALHODL_RECORDS", service: "ValhodlRecords" },
  dsb: { name: "dsb-rescue:dsb:v1", key: "DSB", game: "dsb-rescue", kind: "rescue",
    binding: "DSB_ADMISSION", service: "RescueAdmission" }
};

const byGame = new Map(Object.values(lands).map(spec => [spec.game, spec]));
const player = ["x-player-id", "x-player-login", "x-player-display", "x-player-contributor", "x-game-many"];

export function gameObject(env, name) {
  const spec = byGame.get(name.slice(0, name.indexOf(":"))), pin = spec && env[spec.key + "_RELEASE"];
  const hint = env.GAME_LOCATION_HINT, options = hint ? { locationHint: hint } : undefined;
  if (pin === undefined) return env.GAMES.get(env.GAMES.idFromName(name), options);
  const stub = () => {
    if (spec.name !== name || typeof pin !== "string" || !/^[a-f0-9]{64}$/.test(pin)) throw Error("Invalid native game pin");
    return env[spec.key + "_GAMES"].getByName(name, options);
  };
  return {
    // DSB's permanent account removal must still be possible during a stop.
    forgetAccount: (venue, id) => venue === name && stub().forgetAccount(name, id),
    async fetch(request) {
      // Copy only Core's game headers. No cookie, query string or authorization header.
      const headers = new Headers({ upgrade: "websocket", "x-game-name": name });
      for (const key of player) if (request.headers.has(key)) headers.set(key, request.headers.get(key));
      if (spec === lands.dsb) headers.set("x-game-session", request.headers.get("x-game-session") || "");
      let timer;
      try {
        const controller = new AbortController();
        const target = stub();
        headers.set("x-native-release", pin);
        const join = target.fetch("https://game.internal/join", { headers, signal: controller.signal });
        return await Promise.race([join, new Promise((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(Error("Game timeout")); }, 5000);
        })]);
      } catch {
        return new Response("Game unavailable", { status: 503 });
      } finally { clearTimeout(timer); }
    }
  };
}
