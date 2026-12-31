// Child process of the local rehearsal only. The parent supplies the
// verified modules and the expected receipt independently of the stores.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { check, digest } from "../../scripts/land-package.mjs";
import { resume } from "../../scripts/native-land-rehearsal.mjs";

async function recover({ tmp, dir, builds, scope, pin, action, interrupt }) {
  const bytes = readFileSync(join(dir, pin + ".move"));
  check(digest(bytes) === pin, "Changed recovery record");
  const record = JSON.parse(bytes);
  check(isDeepStrictEqual(record.scope, scope) && builds.core.release === scope.original &&
    builds.land.release === scope.release, "Wrong recovery scope");
  const { run, rows, view } = record;
  const { id, land, from } = scope, to = from === "core" ? "land" : "core";
  const { worker } = await import("./native-land-transfer.mjs");
  const stores = {};
  for (const side of ["core", "land"]) {
    const store = worker(tmp, land, builds[side], side);
    stores[side] = { ...store, async write(next, expected) {
      await store.write(next, expected);
      // Simulate a lost acknowledgement. The Worker has committed and
      // closed, but the operator never returns the result to its caller.
      if (interrupt === next.phase) process.exit(75);
    } };
  }
  const lab = resume(land, stores, { dir, run }, data => {
    check(digest(JSON.stringify(data)) === rows, "Changed checkpoint rows");
  });
  if (action === "cancel") {
    await lab.cancel(from, id);
    return "cancelled";
  }
  if (action === "prepare") {
    await lab.prepare(from, id);
    return "prepared";
  }
  check(action === "commit", "Unknown recovery action");
  // The two durable phases decide what is left. An already open game
  // may have new saves. Never restore the old snapshot over those writes.
  const destination = await stores[to].read();
  if (destination.phase === "prepared") {
    await lab.prepare(from, id);
    const restored = await stores[to].sample("read");
    check(digest(JSON.stringify(restored.before)) === view, "Destination changed the save");
  }
  let phase;
  do { phase = await lab.advance(from, id); } while (phase !== "complete");
  return phase;
}

if (process.send) process.once("message", async command => {
  try { process.send({ result: await recover(command) }); }
  catch (error) { process.send({ error: error.message }); }
});
