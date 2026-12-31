// Exercise the same receipts and transitions as the SQLite rehearsal.
// Each access boots a new Worker against only that side's local storage.
import assert from "node:assert/strict";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { rehearsal } from "../../scripts/native-land-rehearsal.mjs";
import { lands } from "../src/native/gateway.js";
import { populated, sample, withGame } from "./native-land-compatibility.mjs";

function worker(tmp, land, build, side) {
  const dir = join(tmp, side);
  mkdirSync(dir);
  const boot = run => withGame(dir, land, build, run, side);
  return {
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

export async function moveSaves(tmp, land, core, active) {
  const stores = { core: worker(tmp, land, core, "core"), land: worker(tmp, land, active, "land") };
  const initial = (await stores.core.sample("seed")).after;
  populated(land, initial, false);
  await stores.land.closed();
  let latest = (await stores.core.read()).rows;
  const lab = rehearsal(land, latest, rows => assert.deepEqual(rows, latest), stores);
  const closed = async () => {
    await stores.core.closed();
    await stores.land.closed();
  };

  async function move(from, to, expected, stale) {
    const id = await lab.backup(from);
    await closed();
    assert.equal(await lab.backup(from), id);
    await assert.rejects(lab.prepare(from, stale), /Wrong checkpoint/);
    await lab.prepare(from, id);
    await closed();
    // The destination must restore the staged rows through its own game
    // before the original can be retired, including on return to Core.
    assert.deepEqual((await stores[to].sample("read")).before, expected, "Destination changed the save");
    assert.equal(await lab.advance(from, id), "sealed");
    await closed();
    await assert.rejects(lab.cancel(from, id), /after sealing/);
    unlinkSync(lab.archive(id));
    assert.equal(await lab.advance(from, id), "retired");
    await closed();
    assert.equal(await lab.advance(from, id), "complete");
    await stores[from].closed();
    assert.deepEqual((await stores[to].read()).rows, latest);
    return id;
  }

  try {
    // Simulate an interruption with a damaged backup before committing.
    const cancelled = await lab.backup("core");
    await lab.prepare("core", cancelled);
    const staged = await stores.land.read();
    writeFileSync(lab.archive(cancelled), "{}");
    await assert.rejects(lab.advance("core", cancelled), /Changed backup/);
    await closed();
    await lab.cancel("core", cancelled);
    await assert.rejects(stores.land.write({ ...staged, phase: "sealed" }, staged), /Changed store/);
    await stores.land.closed();
    assert.deepEqual(await stores.land.read(), { phase: "empty" });
    assert.deepEqual((await stores.core.sample("rollback")).after, initial);
    latest = (await stores.core.read()).rows;

    const outward = await move("core", "land", initial, cancelled);
    const update = await stores.land.sample("update");
    assert.deepEqual(update.before, initial);
    populated(land, update.after, true);
    if (land === "dsb") assert.deepEqual(update.after.owners[1], initial.owners[1]);
    latest = (await stores.land.read()).rows;
    assert.equal(await lab.advance("core", outward), "complete");
    await move("land", "core", update.after, outward);
    const returned = await stores.core.sample("rollback");
    assert.deepEqual(returned.before, update.after);
    assert.deepEqual(returned.after, update.after);
    assert.deepEqual((await stores.core.sample("read")).before, update.after);
    await stores.land.closed();
  } finally {
    lab.close();
  }
}
