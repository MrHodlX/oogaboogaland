// Exercise the same receipts and transitions as the SQLite rehearsal.
// Each store access boots a fresh Worker. For routing checks, keep both
// hosts available to the gateway, each with its own disposable storage.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { digest } from "../../scripts/land-package.mjs";
import { rehearsal } from "../../scripts/native-land-rehearsal.mjs";
import { lands } from "../src/native/gateway.js";
import { populated, sample, withGame } from "./native-land-compatibility.mjs";
import { drain } from "./native-land-drain.mjs";
import { checkRoutes } from "./native-land-route.mjs";

export function worker(tmp, land, build, side) {
  const dir = join(tmp, side);
  const boot = run => withGame(dir, land, build, run, side);
  return {
    async idle() {
      await boot(async game => {
        assert.equal(await game.drain("begin"), "waiting");
        assert.equal(await game.drain("finish"), "ready");
      });
    },
    sample: step => sample(dir, land, build, step, side),
    async read() {
      const state = JSON.parse(await boot(game => game.checkpoint()));
      assert.ok(!state.error, state.error);
      return state;
    },
    async write(state, expected) {
      const result = JSON.parse(await boot(game => game.checkpoint(JSON.stringify(expected), JSON.stringify(state))));
      assert.ok(result.ok, result.error);
    },
    async closed() {
      await boot(async game => {
        assert.equal(await game.save(Date.now()), false, side + " accepted a save");
        if (land === "dsb") assert.equal(await game.forgetAccount(lands[land].name, 81), false,
          side + " accepted an account deletion");
      });
    }
  };
}

// Pass only trusted builds, the requested operation and an independent
// reference to the record. Wait for exit even after a reply.
function invoke(command) {
  return new Promise((resolve, reject) => {
    const child = fork(new URL("./native-land-recovery.mjs", import.meta.url), [], {
      execArgv: [], serialization: "advanced", env: { PATH: process.env.PATH, HOME: command.tmp, CI: "1" }
    });
    let reply;
    child.once("error", reject);
    child.once("message", value => { reply = value; });
    child.once("close", (code, signal) => {
      if (code === 75 && command.interrupt && !reply) return resolve("interrupted");
      if (code || signal || !reply) return reject(Error("Unexpected operator exit " + (signal || code)));
      if (reply.error) return reject(Error(reply.error));
      resolve(reply.result);
    });
    child.send(command);
  });
}

export async function moveSaves(tmp, land, core, active, selection) {
  // Operator subprocesses need the store adapter alone.
  const { sessionRoutes } = await import("./native-land-session.mjs");
  for (const side of ["core", "land"]) mkdirSync(join(tmp, side));
  const stores = { core: worker(tmp, land, core, "core"), land: worker(tmp, land, active, "land") };
  const initial = (await stores.core.sample("seed")).after;
  populated(land, initial, false);
  await stores.land.closed();
  let latest = (await stores.core.read()).rows;
  const lab = rehearsal(land, latest, rows => assert.deepEqual(rows, latest), stores);
  const sessions = sessionRoutes(land);
  const { dir, run } = lab.session;
  const scope = (from, id) => ({ ...selection(), land, from, id, original: core.release, release: active.release });
  function record(from, id, expected) {
    const bytes = JSON.stringify({ run, scope: scope(from, id),
      rows: digest(JSON.stringify(latest)), view: digest(JSON.stringify(expected)) });
    const pin = digest(bytes);
    const file = join(dir, pin + ".move");
    writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
    const restart = (action, interrupt, changes) => invoke({ tmp, dir, pin, builds: { core, land: active },
      scope: { ...scope(from, id), ...changes }, action, interrupt });
    return { file, restart };
  }
  const closed = async () => {
    await stores.core.closed();
    await stores.land.closed();
  };

  async function move(from, to, expected, stale) {
    await assert.rejects(lab.backup(from), /Drain required/);
    const final = await drain(join(tmp, from), land, from === "core" ? core : active, from, expected);
    await stores[from].closed();
    latest = (await stores[from].read()).rows;
    const id = await lab.backup(from);
    const { restart } = record(from, id, final);
    await closed();
    assert.equal(await lab.backup(from), id);
    await assert.rejects(lab.prepare(from, stale), /Wrong checkpoint/);
    assert.equal(await restart("prepare", "prepared"), "interrupted");
    assert.equal(await restart("prepare"), "prepared");
    await closed();
    assert.equal(await restart("commit", "sealed"), "interrupted");
    await closed();
    await checkRoutes(tmp, land, core, active, sessions, from, id);
    await assert.rejects(restart("cancel"), /after sealing/);
    unlinkSync(lab.archive(id));
    assert.equal(await restart("commit", "retired"), "interrupted");
    await closed();
    assert.equal(await restart("commit", "open"), "interrupted");
    assert.equal(await restart("commit"), "complete");
    await stores[from].closed();
    assert.deepEqual((await stores[to].read()).rows, latest);
    const reconnected = await checkRoutes(tmp, land, core, active, sessions, from, id, final);
    return { id, restart, final: reconnected };
  }

  try {
    await sessions.start();
    // Simulate an interruption with a damaged backup before committing.
    await stores.core.idle();
    latest = (await stores.core.read()).rows;
    const cancelled = await lab.backup("core");
    const { file, restart } = record("core", cancelled, initial);
    assert.equal(await restart("prepare"), "prepared");
    const staged = await stores.land.read();
    const original = readFileSync(file);
    writeFileSync(file, "{}");
    await assert.rejects(restart("commit"), /Changed recovery record/);
    writeFileSync(file, original);
    for (const change of [{ land: land === "dsb" ? "valhodl" : "dsb" }, { from: "land" },
      { revision: selection().revision + 1 }, { active: "0".repeat(64) }, { core: "0".repeat(40) },
      { id: "0".repeat(64) }, { release: "0".repeat(64) }]) {
      await assert.rejects(restart("commit", null, change), /Wrong recovery scope/);
    }
    assert.deepEqual(await stores.land.read(), staged);
    writeFileSync(lab.archive(cancelled), "{}");
    await assert.rejects(restart("commit"), /Changed backup/);
    await closed();
    assert.equal(await restart("cancel", "empty"), "interrupted");
    await closed();
    assert.equal(await restart("cancel"), "cancelled");
    await assert.rejects(stores.land.write({ ...staged, phase: "sealed" }, staged), /Changed store/);
    await stores.land.closed();
    assert.deepEqual(await stores.land.read(), { phase: "empty" });
    assert.deepEqual((await stores.core.sample("rollback")).after, initial);
    latest = (await stores.core.read()).rows;

    const outward = await move("core", "land", initial, cancelled);
    const update = await stores.land.sample("update");
    assert.deepEqual(update.before, outward.final);
    populated(land, update.after, true);
    if (land === "dsb") assert.deepEqual(update.after.owners[1], initial.owners[1]);
    latest = (await stores.land.read()).rows;
    assert.equal(await outward.restart("commit"), "complete");
    const back = await move("land", "core", update.after, outward.id);
    await assert.rejects(outward.restart("commit"), /Expected frozen source/);
    const returned = await stores.core.sample("rollback");
    assert.deepEqual(returned.before, back.final);
    assert.deepEqual(returned.after, back.final);
    assert.deepEqual((await stores.core.sample("read")).before, back.final);
    await stores.land.closed();
  } finally {
    sessions.close();
    lab.close();
  }
}
