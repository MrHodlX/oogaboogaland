// Explicit local integration lane. Uses the Worker's Wrangler installation,
// which the dependency-free CI lane omits. Only this loopback Core invents players.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { digest } from "../../scripts/land-package.mjs";
import { prepare } from "../../scripts/native-land-host.mjs";
import { pageVersion, planDesk } from "../../scripts/native-land-plan.mjs";
import { releaseDesk } from "../../scripts/native-land-release.mjs";
import { pathsFor } from "../../scripts/native-land-source.mjs";
import { lands } from "../src/native/gateway.js";
import { gamePageStatus } from "../src/native/page.js";
import { message, roundTrip } from "./native-land-compatibility.mjs";
import { moveSaves } from "./native-land-transfer.mjs";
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

// Give the same reviewed game two different source receipts. Only the
// compiled seat ceiling changes, so the running Worker proves which won.
const root = fileURLToPath(new URL("../../", import.meta.url));
function selection(tmp, land, core) {
  const desk = releaseDesk(land, tmp), plans = planDesk(land, tmp);
  const { archive } = desk.pack(root, core);
  const first = desk.select(desk.stage(root, core, archive).id);
  const old = plans.prepare(first.active, core);
  const repo = join(tmp, land);
  mkdirSync(repo);
  const env = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const git = (...args) => execFileSync("git", args, { cwd: repo, env, encoding: "utf8" }).trim();
  git("init", "--quiet", "--template=", "--initial-branch=rock");
  const files = JSON.parse(gunzipSync(readFileSync(archive))).files;
  const page = execFileSync("git", ["show", core + ":src/index.html"], { cwd: root, encoding: "utf8" });
  for (const path of pathsFor(land, page)) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), files[path]);
  }
  git("add", ".");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Local game");
  const owner = git("rev-parse", "HEAD");
  const staged = desk.stage(repo, owner, desk.pack(repo, owner).archive);
  return { land, desk, plans, first, old, staged };
}

// Incompatible versions confined to the simulator. Keep both retained
// plans intact and change only the local test entry.
function version(plan, fault) {
  const source = readFileSync(join(plan.directory, "bundle/service.js"), "utf8");
  const date = json(join(plan.directory, "wrangler.json")).compatibility_date;
  const broken = `
import { NativeGame as Game } from "./real.js";
export class NativeGame extends Game {
  ${fault}
}`;
  return { release: plan.release, date, modules: fault ?
    { "service.js": broken, "real.js": source } : { "service.js": source } };
}

async function checkCompatibility(tmp, game, update, current) {
  const { land, plans, desk, old } = game;
  await assert.rejects(plans.compatibility(update.id, old.id), /Stale release/);
  const args = ["scripts/native-land-plan.mjs", "compatibility", land, tmp, old.id, update.id];
  const result = JSON.parse(execFileSync(process.execPath, args, { cwd: root, encoding: "utf8" }));
  assert.deepEqual(result, { land, revision: current.revision, previous: old.id, active: update.id, compatible: true });
  const drop = version(update, `bind(name) {
    if (!super.bind(name)) return false;
    this.game.restore = () => false;
    return true;
  }`);
  await assert.rejects(roundTrip(land, version(old), drop), /Update changed the previous save/);
  const separate = mkdtempSync(join(tmp, "incompatible-save-"));
  const selection = () => ({ active: update.id, revision: current.revision, core: old.core });
  await assert.rejects(moveSaves(separate, land, version(old), drop, selection), /Destination changed the save/);
  const lose = version(update, `async save(...args) {
    const ok = await super.save(...args);
    await this.ctx.storage.delete("game");
    return ok;
  }`);
  await assert.rejects(roundTrip(land, version(old), lose), /rollback failed: Missing saved game/);
  // The old version can still read the latest world but writes its
  // original copy back. Only a second cold start reveals that stale write.
  const stale = version(old, `async save(...args) {
    const ok = await super.save(...args);
    const store = this.ctx.storage, first = await store.get("first");
    if (first) await store.put("game", first);
    else await store.put("first", await store.get("game"));
    return ok;
  }`);
  await assert.rejects(roundTrip(land, stale, version(update)), /Restart changed the latest save/);
  assert.deepEqual(desk.status(), current);
}

// A complete Worker must not make a partial client, or another game's client,
// usable. Keep the selection intact so the operator can restore the files.
function checkClient(game, peer) {
  const { plans, old, desk, first } = game;
  const client = plans.browser(old.id);
  assert.deepEqual(Object.keys(client), ["script", "style"]);
  assert.equal(digest(client.script), old.script);
  assert.equal(digest(client.style), old.style);
  for (const [name, hash] of [["scene.js", old.script], ["scene.css", old.style]]) {
    const path = join(old.directory, "client", name), bytes = readFileSync(path);
    assert.equal(digest(bytes), hash);
    renameSync(path, path + ".partial");
    assert.throws(() => plans.verify(old.id), /Unexpected plan contents/);
    renameSync(path + ".partial", path);
    writeFileSync(path, readFileSync(join(peer.old.directory, "client", name)));
    assert.throws(() => plans.verify(old.id), /Changed Worker plan/);
    assert.throws(() => plans.browser(old.id), /Changed Worker plan/);
    writeFileSync(path, bytes);
  }
  assert.deepEqual(desk.status(), first);
}

// The operator, the frozen directory and the browser bridge must agree.
// Even a valid binding for the other land cannot fill a missing setting.
function checkSettings(tmp, { land, old, plans }, peer) {
  const path = join(old.directory, "core.json"), bytes = readFileSync(path);
  const { key, name } = lands[land], page = key + "_PAGE";
  const args = ["scripts/native-land-plan.mjs", "settings", land, tmp, old.id];
  const settings = JSON.parse(execFileSync(process.execPath, args, { cwd: root }));
  assert.deepEqual(settings, JSON.parse(bytes));
  assert.deepEqual(plans.pair(old.id).settings, settings);
  const { binding, pin } = settings;
  assert.equal(binding.name, key + "_GAMES");
  assert.equal(binding.script_name, json(join(old.directory, "wrangler.json")).name);
  const accepts = (pins, id) => gamePageStatus(pins, name,
    new URL("https://example.test/game?gameVersion=" + pageVersion(land, id))) === "current";
  assert.ok(accepts(pin, old.id));
  const other = peer.plans.settings(peer.old.id);
  const template = { binding, pin: { [key + "_RELEASE"]: old.release } };
  const encode = value => JSON.stringify(value, null, 2) + "\n";
  for (const changed of [template, { binding: other.binding, pin }, { binding, pin: { [page]: pin[page] } },
    { binding, pin: { ...pin, [page]: other.pin[lands[peer.land].key + "_PAGE"] } }]) {
    writeFileSync(path, encode(changed));
    assert.throws(() => plans.settings(old.id), /Changed Worker plan/);
    assert.throws(() => plans.pair(old.id), /Changed Worker plan/);
  }
  writeFileSync(path, bytes);

  // A retained v2 plan contains only the Worker binding. Its derived label
  // belongs to the old receipt, even though the game bytes are identical.
  const receipt = encode({ ...json(join(old.directory, "receipt.json")), api: 2 });
  const id = digest(receipt), dir = join(tmp, land + "-plan-" + id);
  cpSync(old.directory, dir, { recursive: true });
  writeFileSync(join(dir, "receipt.json"), receipt);
  writeFileSync(join(dir, "core.json"), encode(template));
  const legacy = plans.settings(id);
  assert.ok(accepts(legacy.pin, id));
  assert.equal(accepts(legacy.pin, old.id), false);
  assert.deepEqual(plans.pair(id).settings, legacy);
  assert.deepEqual(json(join(dir, "core.json")), template);
  writeFileSync(path, encode(legacy));
  assert.throws(() => plans.verify(old.id), /Changed Worker plan/);
  writeFileSync(path, bytes);
}

function rollback(tmp, game, current) {
  const { land, desk, plans, first, old } = game;
  assert.throws(() => plans.rollback(old.id, first.revision), /matching rollback/);
  for (const file of ["client/scene.js", "client/scene.css", "bundle/service.js", "wrangler.json", "core.json", "receipt.json"]) {
    const path = join(old.directory, file), bytes = readFileSync(path);
    writeFileSync(path, Buffer.concat([bytes, Buffer.from(" ")]));
    assert.throws(() => plans.rollback(old.id, current.revision), /Changed/);
    assert.deepEqual(desk.status(), current);
    writeFileSync(path, bytes);
  }
  const db = new DatabaseSync(join(tmp, land + ".sqlite"));
  try {
    db.exec("CREATE TRIGGER interrupt AFTER UPDATE ON selection BEGIN SELECT RAISE(ABORT, 'interrupted'); END");
    assert.throws(() => plans.rollback(old.id, current.revision), /interrupted/);
    assert.deepEqual(desk.status(), current);
    db.exec("DROP TRIGGER interrupt");
  } finally { db.close(); }
  const { plan, state } = planDesk(land, tmp).rollback(old.id, current.revision);
  assert.deepEqual(plan, old);
  assert.equal(state.active, first.active);
  assert.deepEqual(plans.verify(old.id), old);
  return plan;
}

test("contract: independent game admissions, emergency stops, retained releases and recovery", async t => {
  const tmp = mkdtempSync(join(realpathSync(tmpdir()), "native-workers-"));
  t.after(() => rmSync(tmp, { force: true, recursive: true }));
  mkdirSync(join(tmp, "worker/src/native"), { recursive: true });
  writeFileSync(join(tmp, "worker/src/native/gateway.js"), "// Incompatible service names\n");
  assert.throws(() => prepare("dsb", join(tmp, "incompatible"), 2, tmp), /changed native gateway/);
  const core = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  const selections = Object.keys(lands).map(land => selection(tmp, land, core));
  for (const game of selections) {
    const peer = selections.find(other => other !== game);
    checkClient(game, peer);
    checkSettings(tmp, game, peer);
  }
  const initial = selections.map(({ plans, old }) => plans.verify(old.id));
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
  for (const game of selections) {
    const { plans, desk, staged, old } = game;
    const peer = selections.find(item => item !== game), untouched = peer.desk.status();
    const selected = desk.select(staged.id);
    assert.throws(() => plans.verify(old.id), /Stale release/);
    assert.throws(() => plans.browser(old.id), /Stale release/);
    assert.throws(() => plans.settings(old.id), /Stale release/);
    assert.throws(() => plans.prepare(peer.old.source, core), /Stale release/);
    const update = plans.prepare(selected.active, core, 3);
    assert.notEqual(update.release, old.release);
    assert.equal(update.script, old.script);
    assert.equal(update.style, old.style);
    await checkCompatibility(tmp, game, update, selected);
    await assert.rejects(plans.transfer(old.id, core), /Stale release/);
    await assert.rejects(plans.transfer(update.id, "HEAD"), /full reviewed commit/);
    const args = ["scripts/native-land-plan.mjs", "transfer", game.land, tmp, update.id, core];
    const result = JSON.parse(execFileSync(process.execPath, args, { cwd: root, encoding: "utf8" }));
    assert.deepEqual(result, { land: game.land, revision: selected.revision, active: update.id, core, returned: true });
    assert.deepEqual(desk.status(), selected);
    for (const restore of [false, true]) {
      const next = restore ? rollback(tmp, game, selected) : plans.verify(update.id);
      assert.deepEqual(peer.desk.status(), untouched);
      assert.deepEqual(peer.plans.verify(peer.old.id), peer.old);
      lab = await start(tmp, initial.map(build => build.land === old.land ? next : build));
      try {
        const current = lab.games[old.land], other = lab.games[old.land === "dsb" ? "valhodl" : "dsb"];
        const state = await current.command();
        assert.equal(state.open, false);
        assert.equal((await other.command()).open, true);
        assert.equal((await current.command("start", state.revision)).open, true);
        assert.equal((await message(current.join(1), "welcome")).you, 1);
        assert.equal((await message(current.join(2), "welcome")).you, 2);
        if (restore) assert.equal((await message(current.join(3), "kick")).reason, "full");
        else assert.equal((await message(current.join(3), "welcome")).you, 3);
      } finally { await lab.mf.dispose(); }
    }
  }
});
