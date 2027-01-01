// Explicit offline lane. Exercise a closed candidate with its own packaged
// files, real Durable Object and staging schedule. No tokens or Cloudflare calls.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { digest } from "../../scripts/land-package.mjs";
import { releaseConfigs } from "../../scripts/multiplayer-release.mjs";
import { stageNative } from "../../scripts/stage-native-land.mjs";
import { gameObject, lands } from "../src/native/gateway.js";
import { gamePageStatus } from "../src/native/page.js";

const { Miniflare, convertV4MiniflareOptions } = createRequire(import.meta.url)("miniflare");
const root = fileURLToPath(new URL("../../", import.meta.url));
const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const read = path => JSON.parse(readFileSync(path, "utf8"));
const mod = (path, contents) => ({ type: "ESModule", path, contents });

// Only the scheduled check runs. The fixture accounts for normal maintenance
// and keeps intentional RPC failures inside workerd.
const runner = `
import staging from "./native/staging.js";
import { lands } from "./native/gateway.js";
export default {
  async fetch(req, env) {
    const { land, release, until } = env.NATIVE_STAGE;
    if (new URL(req.url).pathname === "/start") {
      const game = env.NATIVE_CHECK.getByName(lands[land].name);
      try { await game.operate({ action: "start", land, release, revision: 0 }); }
      catch (error) { return new Response(error.message); }
      return new Response("opened");
    }
    const pending = [], end = new URL(req.url).pathname === "/expired";
    const changed = new URL(req.url).pathname.slice(1);
    if (changed === "release" || changed === "version")
      env = { ...env, NATIVE_STAGE: { ...env.NATIVE_STAGE, [changed]: "0".repeat(64) } };
    const tick = { cron: "3,13,23,33,43,53 * * * *", scheduledTime: until - (end ? 0 : 1) };
    await staging.scheduled(tick, env, { waitUntil: task => pending.push(task) });
    const result = await Promise.allSettled(pending);
    return Response.json([tick.normal, result.map(r => r.status)]);
  }
};`;

async function exercise(dir, island, game) {
  const { land } = island.vars.NATIVE_STAGE;
  const binding = island.durable_objects.bindings.find(b => b.name === "NATIVE_CHECK");
  assert.equal(binding.script_name, game.name);
  let change = "", missing = "";
  const source = file => mod(join(dir, file), readFileSync(join(root, "worker/src", file), "utf8"));
  const mf = new Miniflare(convertV4MiniflareOptions({
    host: "127.0.0.1", port: 0, cf: false, telemetry: { enabled: false }, resourcePersistencePath: join(dir, "storage"),
    workers: [
      { name: island.name, compatibilityDate: island.compatibility_date, modulesRoot: dir,
        modules: [mod(join(dir, "check.js"), runner), source("native/staging.js"), source("native/gateway.js"),
          mod(join(dir, "index.js"), "export default { scheduled(tick) { tick.normal = true; } };")],
        bindings: { NATIVE_STAGE: island.vars.NATIVE_STAGE },
        durableObjects: { NATIVE_CHECK: { className: binding.class_name, scriptName: binding.script_name, useSQLite: true } } },
      { name: game.name, compatibilityDate: game.compatibility_date, modulesRoot: dir,
        modules: [mod(join(dir, game.main), readFileSync(join(dir, game.main), "utf8"))],
        bindings: game.vars, durableObjects: { GAMES: { className: binding.class_name, useSQLite: true } },
        serviceBindings: { [game.assets.binding]: request => {
          const file = new URL(request.url).pathname;
          assert.ok(["/scene.js", "/scene.css"].includes(file));
          if (missing === file) return new Response(null, { status: 404 });
          return new Response(change === file ? "changed" : readFileSync(join(dir, game.assets.directory, file)));
        } } }
    ]
  }));
  try {
    await mf.ready;
    const tick = async path => (await mf.dispatchFetch("http://fixture.test" + path)).json();
    assert.deepEqual(await tick("/"), [true, ["fulfilled"]], land);
    assert.match(await (await mf.dispatchFetch("http://fixture.test/start")).text(), /closed staging game/);
    for (const field of ["release", "version"]) assert.deepEqual(await tick("/" + field), [true, ["rejected"]]);
    for (const file of ["/scene.js", "/scene.css"]) {
      change = file;
      assert.deepEqual(await tick("/"), [true, ["rejected"]]);
      change = "";
      missing = file;
      assert.deepEqual(await tick("/"), [true, ["rejected"]]);
      missing = "";
    }
    assert.deepEqual(await tick("/expired"), [true, []]);
    assert.deepEqual(await tick("/"), [true, ["fulfilled"]]);
  } finally { await mf.dispose(); }
}

test("contract: closed staging checks its own game and browser files without moving either game's players", async t => {
  const profile = { mode: "roster", sha: head };
  const base = releaseConfigs("staging", profile, { sha: head }).island;
  for (const land of Object.keys(lands)) {
    const dir = mkdtempSync(join(realpathSync(tmpdir()), "obl-stage-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const env = { NATIVE_LAND: land + "@" + head, GITHUB_SHA: head, GITHUB_REF: "refs/heads/rock",
      GITHUB_REPOSITORY: "OogaBoogaX/oogaboogaland", GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_RUN_ATTEMPT: "1",
      GITHUB_ACTOR: "w-s-bitcoin", GITHUB_TRIGGERING_ACTOR: "w-s-bitcoin", BASE_CONFIG: ".multiplayer-island.json",
      OTHER_PILOT: "false", MULTIPLAYER_PROFILE: JSON.stringify(profile) };
    const original = join(dir, env.BASE_CONFIG);
    writeFileSync(original, JSON.stringify({ ...base, name: "oogaboogaland-production" }));
    assert.throws(() => stageNative(env, dir), /ordinary staging/);
    assert.equal(existsSync(join(dir, ".native-land.json")), false);
    writeFileSync(original, JSON.stringify(base));
    const { version } = stageNative(env, dir);
    const game = read(join(dir, ".native-land.json")), island = read(join(dir, ".native-island.json"));
    assert.equal(game.name, "obl-" + land + "-check-staging");
    assert.equal(game.workers_dev, false);
    assert.equal(game.preview_urls, false);
    assert.equal(game.assets.run_worker_first, true);
    for (const key of ["routes", "route", "services", "d1_databases", "r2_buckets"]) assert.equal(game[key], undefined);
    assert.equal(game.vars.STAGE_PAGE, version);
    assert.equal(game.vars.NATIVE_RELEASE, digest(readFileSync(join(dir, game.main))));
    assert.equal(island.main, "worker/src/native/staging.js");
    for (const { name } of Object.values(lands)) {
      const core = { idFromName: n => n, get: n => n };
      assert.equal(gameObject({ ...island.vars, GAMES: core }, name), name);
      assert.equal(gamePageStatus(island.vars, name, new URL("https://fixture.test")), "current");
    }
    // Deploy exactly these configs to Wrangler's local packager, with no account credentials.
    symlinkSync(join(root, "worker"), join(dir, "worker"), "dir");
    mkdirSync(join(dir, "_site"));
    writeFileSync(join(dir, "_site/index.html"), "offline");
    for (const role of ["land", "island"]) {
      execFileSync(process.execPath, [join(root, "worker/node_modules/wrangler/bin/wrangler.js"),
        "deploy", "--dry-run", "--config", ".native-" + role + ".json", "--outdir", "check-" + role],
        { cwd: dir, env: { PATH: process.env.PATH, HOME: dir, WRANGLER_SEND_METRICS: "false", CI: "1" } });
    }
    await exercise(dir, island, game);
    // Reapplying the ordinary profile removes just the check.
    assert.deepEqual(read(original), base);
    delete island.vars.NATIVE_STAGE;
    island.durable_objects.bindings.pop();
    island.main = base.main;
    assert.deepEqual(island, base);
  }
});
