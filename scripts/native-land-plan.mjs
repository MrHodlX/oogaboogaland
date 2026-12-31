// Offline provisioning for one selected native release. Keep the expected
// plan ID outside the build directory. There is no apply or deploy command.
import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync,
  rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { check, digest } from "./land-package.mjs";
import { prepare } from "./native-land-host.mjs";
import { releaseDesk, snapshotWorker } from "./native-land-release.mjs";

const modulePath = "bundle/service.js";

function read(dir, path) {
  const file = join(dir, path), stat = lstatSync(file);
  check(stat.isFile() && stat.size > 0 && stat.size <= (path === modulePath ? 32 * 1024 * 1024 : 16384),
    "Invalid plan file");
  return readFileSync(file);
}

function contents(dir, expected) {
  check(lstatSync(dir).isDirectory() && isDeepStrictEqual(readdirSync(dir).sort(), expected), "Unexpected plan contents");
}

export function planDesk(land, directory) {
  const desk = releaseDesk(land, directory);
  const dir = realpathSync(directory);
  const path = id => join(dir, land + "-plan-" + id);

  // Only accept an operator-retained ID. Check the complete frozen output
  // and the selected source again, including when restoring a previous plan.
  function verify(id, previous) {
    check(/^[0-9a-f]{64}$/.test(id), "Expected a plan ID");
    const target = path(id);
    contents(target, ["bundle", "core.json", "receipt.json", "wrangler.json"]);
    contents(join(target, "bundle"), ["service.js"]);
    const bytes = read(target, "receipt.json");
    check(digest(bytes) === id, "Changed plan receipt");
    const receipt = JSON.parse(bytes);
    check(receipt.api === 1 && receipt.land === land &&
      digest(read(target, modulePath)) === receipt.release &&
      digest(read(target, "wrangler.json")) === receipt.worker &&
      digest(read(target, "core.json")) === receipt.binding, "Changed Worker plan");
    const review = desk.review(receipt.source, receipt.core, previous);
    check(review.owner === receipt.owner, "Changed source commit");
    return { ...receipt, id, directory: target };
  }

  return {
    prepare(source, core, seats = 2) {
      const review = desk.review(source, core);
      const tmp = mkdtempSync(join(realpathSync(tmpdir()), "obl-plan-"));
      try {
        const checkout = join(tmp, "source");
        snapshotWorker(core, checkout);
        const cast = execFileSync(process.execPath, ["scripts/characters.mjs", "--json"],
          { cwd: checkout, env: { PATH: process.env.PATH, HOME: tmp, CI: "1" }, maxBuffer: 32 * 1024 * 1024 });
        writeFileSync(join(checkout, "worker/src/characters.gen.json"), cast, { flag: "wx" });
        const build = prepare(land, join(tmp, "build"), seats, checkout);
        const service = read(build.directory, modulePath);
        const worker = read(build.directory, "wrangler.json"), binding = read(build.directory, "core.json");
        check(digest(service) === build.release, "Build changed during preparation");
        const bytes = JSON.stringify({ api: 1, ...review, seats, release: build.release,
          worker: digest(worker), binding: digest(binding) }, null, 2) + "\n";
        const id = digest(bytes);
        // Publish only the four final files in a single rename. An interrupted
        // build cannot overwrite a retained plan or change either selection.
        if (!lstatSync(path(id), { throwIfNoEntry: false })) {
          const pending = mkdtempSync(join(dir, ".pending-"));
          try {
            mkdirSync(join(pending, "bundle"));
            const write = (name, data) => writeFileSync(join(pending, name), data, { flag: "wx", mode: 0o600 });
            write(modulePath, service);
            write("wrangler.json", worker);
            write("core.json", binding);
            write("receipt.json", bytes);
            renameSync(pending, path(id));
          } finally {
            rmSync(pending, { recursive: true, force: true });
          }
        }
        return verify(id, false);
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },
    verify: id => verify(id, false),
    rollback(id, revision) {
      const plan = verify(id, true);
      const state = desk.rollback(revision);
      return { plan, state };
    }
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action, land, dir, ...args] = process.argv.slice(2);
  const counts = { prepare: 2, verify: 1, rollback: 2 };
  check(dir && Object.hasOwn(counts, action) && args.length === counts[action],
    "Use <prepare|verify|rollback> <valhodl|dsb> <private directory> [arguments]");
  console.log(JSON.stringify(planDesk(land, dir)[action](...args), null, 2));
}
