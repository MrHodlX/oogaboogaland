// Explicit local integration lane. Uses the Worker's Wrangler installation,
// which the dependency-free CI lane omits. Only this loopback Core invents players.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { digest } from "../../scripts/land-package.mjs";
import { prepare } from "../../scripts/native-land-host.mjs";
import { lands } from "../src/native/gateway.js";
const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.url)("miniflare");

const fixture = `
import { WorkerEntrypoint } from "cloudflare:workers";
import { gameObject, lands } from "./gateway.js";
export class RescueAdmission extends WorkerEntrypoint {
  admit(id, proof) { return id > 0 && proof === "fixture"; }
}
export class ValhodlRecords extends WorkerEntrypoint {
  board() { return { factions: {} }; }
}
export default {
  fetch(request, env) {
    const url = new URL(request.url), id = url.searchParams.get("id");
    const game = Object.values(lands).find(spec => url.pathname === "/game/" + spec.name.split(":").slice(0, 2).join("/"));
    if (!game || !id) return new Response(null, { status: 404 });
    if (url.searchParams.has("mismatch")) env = { ...env, [game.key + "_RELEASE"]: "0".repeat(64) };
    return gameObject(env, game.name).fetch(new Request(request, { headers: {
      "x-player-id": id, "x-player-login": "local" + id, "x-player-contributor": "1",
      "x-game-session": url.searchParams.get("proof") || "fixture"
    } }));
  }
};`;

const json = file => JSON.parse(readFileSync(file));
const mod = (path, contents) => ({ type: "ESModule", path, contents });
const gateway = readFileSync(new URL("../src/native/gateway.js", import.meta.url), "utf8");
// Keep rejected RPCs inside workerd. The Node proxy can replace a thrown
// exception with its own transport error before we see the game's reason.
const probe = `
import { NativeGame as Game } from "./service.js";
export { default } from "./service.js";
export class NativeGame extends Game {
  async command(input) {
    try { return JSON.stringify(await this.operate(input)); }
    catch (error) { return JSON.stringify({ error: error.message }); }
  }
}`;

async function start(tmp, builds) {
  const core = { name: "obl-local-core", bindings: {}, durableObjects: {}, modulesRoot: tmp,
    modules: [mod(join(tmp, "core.js"), fixture), mod(join(tmp, "gateway.js"), gateway)] };
  const workers = [core];
  for (const { directory, release } of builds) {
    const config = json(join(directory, "wrangler.json")), { binding, pin } = json(join(directory, "core.json"));
    const file = join(directory, config.main), contents = readFileSync(file, "utf8");
    assert.equal(digest(contents), release);
    assert.equal(config.vars.NATIVE_RELEASE, release);
    assert.equal(config.workers_dev || config.preview_urls, false);
    assert.equal(config.limits.cpu_ms, 50);
    assert.equal(config.d1_databases, undefined);
    const [service] = config.services;
    assert.equal(service.service, core.name);
    Object.assign(core.bindings, pin);
    core.durableObjects[binding.name] = { className: binding.class_name, scriptName: binding.script_name, useSQLite: true };
    core.compatibilityDate = config.compatibility_date;
    workers.push({ name: config.name, compatibilityDate: config.compatibility_date, bindings: config.vars,
      serviceBindings: { [service.binding]: { name: core.name, entrypoint: service.entrypoint } },
      durableObjects: { GAMES: { className: binding.class_name, useSQLite: true } }, modulesRoot: tmp,
      modules: [mod(join(directory, "bundle/probe.js"), probe), mod(file, contents)] });
  }
  const mf = new Miniflare(convertV4MiniflareOptions({ host: "127.0.0.1", port: 0, cf: false,
    telemetry: { enabled: false }, resourcePersistencePath: join(tmp, "storage"), workers }));
  try {
    const origin = await mf.ready, games = {};
    for (const { land, release, directory } of builds) {
      const ns = await mf.getDurableObjectNamespace("GAMES", json(join(directory, "wrangler.json")).name);
      const spec = lands[land], game = ns.get(ns.idFromName(spec.name));
      const command = async (action = "status", revision) => {
        const result = JSON.parse(await game.command({ action, land, release, revision }));
        if (result.error) throw Error(result.error);
        return result;
      };
      const route = "/game/" + spec.name.split(":").slice(0, 2).join("/");
      games[land] = { command, forget: id => game.forgetAccount(spec.name, id),
        join: id => new WebSocket("ws://" + origin.host + route + "?id=" + id),
        attempt: query => mf.dispatchFetch("http://fixture.test" + route + "?" + query, { headers: { upgrade: "websocket" } }) };
    }
    return { mf, games };
  } catch (error) { await mf.dispose(); throw error; }
}

function message(ws, type) {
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

test("contract: independent game admissions, emergency stops, retained releases and recovery", async t => {
  const tmp = mkdtempSync(join(realpathSync(tmpdir()), "native-workers-"));
  t.after(() => rmSync(tmp, { force: true, recursive: true }));
  const initial = Object.keys(lands).map(land => prepare(land, join(tmp, land)));
  let lab = await start(tmp, initial);
  try {
    const { games } = lab;
    assert.equal((await games.dsb.attempt("id=1")).status, 503);
    const players = {};
    for (const [land, game] of Object.entries(games)) {
      assert.equal((await game.command()).open, false);
      assert.equal((await game.command("start", 0)).open, true);
      assert.equal((await game.attempt("id=1&mismatch=1")).status, 503);
      if (land === "dsb") assert.equal((await game.attempt("id=1&proof=invalid")).status, 403);
      players[land] = [game.join(1), game.join(2)];
      const welcomes = await Promise.all(players[land].map(ws => message(ws, "welcome")));
      assert.deepEqual(welcomes.map(w => w.you), [1, 2]);
      assert.ok(welcomes.every(w => w.kind === lands[land].game));
      assert.equal((await message(game.join(3), "kick")).reason, "full");
    }
    for (const [land, game] of Object.entries(games)) {
      const kicks = Promise.all(players[land].map(ws => message(ws, "kick")));
      const stopped = await game.command("stop", 1);
      assert.equal(stopped.open, false);
      assert.equal(stopped.players, 0);
      assert.deepEqual((await kicks).map(m => m.reason), ["shutdown", "shutdown"]);
      assert.equal((await game.attempt("id=1")).status, 503);
      await assert.rejects(game.command("start", 1), /stale/);
      assert.deepEqual(await game.command(), stopped);
      if (land === "dsb") assert.equal(await game.forget(1), true);
      if (land === "valhodl") assert.equal((await games.dsb.command()).players, 2);
      assert.equal((await game.command("start", stopped.revision)).open, true);
      assert.equal((await message(game.join(1), "welcome")).you, 1);
      if (land === "dsb") assert.equal((await games.valhodl.command()).players, 1);
    }
  } finally { await lab.mf.dispose(); }

  // Change one compiled seat limit at a time. Recreate the local runtime
  // against the same storage, including when returning to the old bytes.
  for (const old of initial) {
    const update = prepare(old.land, join(tmp, old.land + "-update"), 3);
    assert.notEqual(update.release, old.release);
    for (const next of [update, old]) {
      lab = await start(tmp, initial.map(build => build === old ? next : build));
      try {
        const current = lab.games[old.land], other = lab.games[old.land === "dsb" ? "valhodl" : "dsb"];
        const state = await current.command();
        assert.equal(state.open, false);
        assert.equal((await other.command()).open, true);
        assert.equal((await current.command("start", state.revision)).open, true);
        assert.equal((await message(current.join(1), "welcome")).you, 1);
      } finally { await lab.mf.dispose(); }
    }
  }
});
