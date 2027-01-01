// Boot each frozen Worker against the same disposable SQLite store. Expose
// fixture RPC only inside the local runtime, with no Core or network access.
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { check } from "../../scripts/land-package.mjs";
import { lands } from "../src/native/gateway.js";
const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.url)("miniflare");

const fixture = readFileSync(new URL("./native-land-fixture.mjs", import.meta.url), "utf8");
const entry = (moving, visits) => `
import { NativeGame as Game } from "./service.js";
import { probe, visitProbe, transferProbe } from "./fixture.js";
export class NativeGame extends ${moving ? "transferProbe" : visits ? "visitProbe" : "probe"}(Game) {}
export default { fetch() { return new Response(null, { status: 404 }); } };`;

export async function withGame(tmp, land, build, run, side, visits) {
  const modules = { "entry.js": entry(side, visits), "fixture.js": fixture, ...build.modules };
  const mf = new Miniflare(convertV4MiniflareOptions({
    host: "127.0.0.1", port: 0, cf: false, telemetry: { enabled: false },
    resourcePersistencePath: join(tmp, "storage"), compatibilityDate: build.date,
    outboundService: () => new Response("Offline", { status: 403 }),
    serviceBindings: visits ? { VISITS: visits } : {},
    bindings: { NATIVE_RELEASE: build.release, FIXTURE_SIDE: side || "" },
    durableObjects: { GAMES: { className: "NativeGame", useSQLite: true } },
    modulesRoot: tmp, modules: Object.entries(modules).map(([name, contents]) =>
      ({ type: "ESModule", path: join(tmp, name), contents }))
  }));
  try {
    const ns = await mf.getDurableObjectNamespace("GAMES");
    const game = ns.get(ns.idFromName(lands[land].name));
    return await run(game, ns);
  } finally {
    await mf.dispose();
  }
}

export function message(ws, type) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Missing " + type)), 5000);
    ws.addEventListener("error", () => reject(Error("Socket error during " + type)), { once: true });
    ws.addEventListener("message", function onMessage(event) {
      if (typeof event.data !== "string") return;
      const msg = JSON.parse(event.data);
      if (msg.t !== type) return;
      clearTimeout(timer);
      ws.removeEventListener("message", onMessage);
      resolve(msg);
    });
  });
}

export async function sample(tmp, land, build, step, side) {
  const result = JSON.parse(await withGame(tmp, land, build, game => game.sample(step), side));
  check(!result.error, land + " " + step + " failed: " + result.error);
  return result;
}

// A load can silently discard a ship or reset the rescue world. Require
// the expected players and deletions as well as equality across restarts.
export function populated(land, state, updated) {
  const ids = updated ? [81, 91] : [73, 81];
  if (land === "valhodl") {
    check(!state.accounts && state.sea?.length && isDeepStrictEqual(state.ships, ids.map(id => [id, "small", id, 10, 7])),
      "Unexpected ships or raiders");
  } else {
    check(state.accounts === 2 && state.owners.length === 3 && state.dogs.length === 3, "Unexpected rescue world");
    for (const [slot, [id, saved, dog, sequence, result]] of state.owners.entries()) {
      const [generation, breed, available] = state.dogs[slot];
      if (ids.includes(id)) {
        check(saved && dog?.id === "stray:" + slot + ":" + generation && dog.breed === breed &&
          !available && sequence === 1 && result?.ok, "Missing adoption");
      } else {
        check(!saved && !dog && !sequence && !result, "Unexpected adoption");
      }
    }
  }
}

export async function roundTrip(land, previous, active) {
  const tmp = mkdtempSync(join(realpathSync(tmpdir()), "obl-compatibility-"));
  try {
    const initial = await sample(tmp, land, previous, "seed");
    populated(land, initial.after, false);
    const update = await sample(tmp, land, active, "update");
    check(isDeepStrictEqual(update.before, initial.after), "Update changed the previous save");
    populated(land, update.after, true);
    if (land === "dsb") check(isDeepStrictEqual(update.before.owners[1], update.after.owners[1]),
      "Update changed another player's adoption");
    const rollback = await sample(tmp, land, previous, "rollback");
    check(isDeepStrictEqual(rollback.before, update.after), "Rollback changed the latest save");
    check(isDeepStrictEqual(rollback.after, update.after), "Rollback could not save the latest state");
    const restart = await sample(tmp, land, previous, "read");
    check(isDeepStrictEqual(restart.before, update.after), "Restart changed the latest save");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
