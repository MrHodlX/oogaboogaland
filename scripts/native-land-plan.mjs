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
import { pack } from "./distribution-minify.mjs";
import { sceneBundle, scriptBlock, styleText } from "./distribution-scene.mjs";
import { bundleWorker, coreFile, prepare } from "./native-land-host.mjs";
import { releaseDesk, snapshotScene, snapshotWorker } from "./native-land-release.mjs";

const bundleLimit = 32 * 1024 * 1024;
const modulePath = "bundle/service.js";
const scriptPath = "client/scene.js", stylePath = "client/scene.css";

// The public label covers the whole reviewed plan, including server-only
// updates. Never put the operator's plan ID or Worker pin in a page.
export const pageVersion = (land, id) => digest("obl-game-page:" + land + ":" + id);

// Match the site build with embedded media. Do not link to a separate
// image or audio directory from a different build.
function client(land, commit) {
  const { group, files } = snapshotScene(land, commit);
  const scripts = [], styles = [];
  for (const [path, source] of Object.entries(files)) {
    if (path.endsWith(".css")) styles.push(styleText(source));
    else scripts.push(scriptBlock(path.slice(4), source.trim()));
  }
  const script = Buffer.from(sceneBundle(group, scripts, pack)), style = Buffer.from(pack(styles.join("\n\n"), "css"));
  check(script.length && style.length && script.length <= bundleLimit && style.length <= bundleLimit,
    "Invalid scene bundle size");
  return { script, style };
}

function read(dir, path) {
  const file = join(dir, path), stat = lstatSync(file);
  const large = path === modulePath || path === scriptPath || path === stylePath;
  check(stat.isFile() && stat.size > 0 && stat.size <= (large ? bundleLimit : 16384), "Invalid plan file");
  return readFileSync(file);
}

function contents(dir, expected) {
  check(lstatSync(dir).isDirectory() && isDeepStrictEqual(readdirSync(dir).sort(), expected), "Unexpected plan contents");
}

function snapshot(core, tmp) {
  const checkout = join(tmp, "source");
  snapshotWorker(core, checkout);
  const cast = execFileSync(process.execPath, ["scripts/characters.mjs", "--json"],
    { cwd: checkout, env: { PATH: process.env.PATH, HOME: tmp, CI: "1" }, maxBuffer: 32 * 1024 * 1024 });
  writeFileSync(join(checkout, "worker/src/characters.gen.json"), cast, { flag: "wx" });
  return checkout;
}

// Use Core's own GameHost and full game registry, without its public
// endpoints or service bindings. Only the operator supplies this commit.
function coreWorker(core, tmp, date) {
  snapshot(core, tmp);
  writeFileSync(join(tmp, "service.js"), `
import { GameHost } from "./source/worker/src/game-host.js";
export class NativeGame extends GameHost { open() { return false; } }
export default { fetch() { return new Response(null, { status: 404 }); } };`);
  writeFileSync(join(tmp, "build.json"), JSON.stringify({
    name: "obl-local-core", main: "service.js", compatibility_date: date, workers_dev: false, preview_urls: false,
    durable_objects: { bindings: [{ name: "GAMES", class_name: "NativeGame" }] },
    migrations: [{ tag: "v1", new_sqlite_classes: ["NativeGame"] }]
  }));
  bundleWorker(tmp);
  const bytes = read(tmp, modulePath);
  return { date, release: digest(bytes), modules: { "service.js": bytes.toString("utf8") } };
}

export function planDesk(land, directory) {
  const desk = releaseDesk(land, directory);
  const dir = realpathSync(directory);
  const path = id => join(dir, land + "-plan-" + id);

  // Only accept an operator-retained ID. Check the complete frozen output
  // and the selected source again, including when restoring a previous plan.
  function verify(id, previous, output) {
    check(/^[0-9a-f]{64}$/.test(id), "Expected a plan ID");
    const target = path(id);
    contents(target, ["bundle", "client", "core.json", "receipt.json", "wrangler.json"]);
    contents(join(target, "bundle"), ["service.js"]);
    contents(join(target, "client"), ["scene.css", "scene.js"]);
    const bytes = read(target, "receipt.json");
    check(digest(bytes) === id, "Changed plan receipt");
    const receipt = JSON.parse(bytes), service = read(target, modulePath), worker = read(target, "wrangler.json");
    const script = read(target, scriptPath), style = read(target, stylePath);
    // The page label needs the receipt ID. Hash the Worker-only template
    // in the receipt, then check the complete derived file byte for byte.
    // Older paired plans stored the template alone. Never rewrite them.
    const template = coreFile(land, receipt.release);
    const settings = coreFile(land, receipt.release, pageVersion(land, id));
    check((receipt.api === 2 || receipt.api === 3) && receipt.land === land &&
      digest(script) === receipt.script && digest(style) === receipt.style &&
      digest(service) === receipt.release && digest(worker) === receipt.worker &&
      digest(template) === receipt.binding &&
      read(target, "core.json").equals(Buffer.from(receipt.api === 2 ? template : settings)), "Changed Worker plan");
    const review = desk.review(receipt.source, receipt.core, previous);
    check(review.owner === receipt.owner, "Changed source commit");
    // Give the local runtime only verified bytes and the expected settings.
    // Never follow a path from a retained configuration.
    if (output === "browser") return { script, style };
    if (output === "settings") return JSON.parse(settings);
    if (output === "worker" || output === "pair") {
      const build = { release: receipt.release, date: JSON.parse(worker).compatibility_date,
        modules: { "service.js": service.toString("utf8") } };
      if (output === "worker") return build;
      return { land, id, client: { script, style }, build, settings: JSON.parse(settings) };
    }
    return { ...receipt, id, directory: target };
  }

  return {
    prepare(source, core, seats = 2) {
      const review = desk.review(source, core);
      const tmp = mkdtempSync(join(realpathSync(tmpdir()), "obl-plan-"));
      try {
        const checkout = snapshot(core, tmp);
        const build = prepare(land, join(tmp, "build"), seats, checkout);
        const service = read(build.directory, modulePath);
        const worker = read(build.directory, "wrangler.json"), binding = read(build.directory, "core.json");
        check(digest(service) === build.release, "Build changed during preparation");
        const { script, style } = client(land, core);
        const bytes = JSON.stringify({ api: 3, ...review, seats, release: build.release,
          script: digest(script), style: digest(style),
          worker: digest(worker), binding: digest(binding) }, null, 2) + "\n";
        const id = digest(bytes);
        // Publish the complete client and Worker in a single rename. An interrupted
        // build cannot overwrite a retained plan or change either selection.
        if (!lstatSync(path(id), { throwIfNoEntry: false })) {
          const pending = mkdtempSync(join(dir, ".pending-"));
          try {
            mkdirSync(join(pending, "bundle"));
            mkdirSync(join(pending, "client"));
            const write = (name, data) => writeFileSync(join(pending, name), data, { flag: "wx", mode: 0o600 });
            write(modulePath, service);
            write(scriptPath, script);
            write(stylePath, style);
            write("wrangler.json", worker);
            write("core.json", coreFile(land, build.release, pageVersion(land, id)));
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
    settings: id => verify(id, false, "settings"),
    browser: id => verify(id, false, "browser"),
    pair: id => verify(id, false, "pair"),
    async compatibility(previous, active) {
      const revision = desk.status().revision;
      const before = verify(previous, true, "worker"), after = verify(active, false, "worker");
      check(desk.status().revision === revision, "Changed release selection");
      const { roundTrip } = await import("../worker/test/native-land-compatibility.mjs");
      await roundTrip(land, before, after);
      verify(previous, true);
      verify(active, false);
      check(desk.status().revision === revision, "Changed release selection");
      return { land, revision, previous, active, compatible: true };
    },
    async transfer(active, core) {
      const { revision, active: source } = desk.status();
      const build = verify(active, false, "worker");
      const { moveSaves } = await import("../worker/test/native-land-transfer.mjs");
      const tmp = mkdtempSync(join(realpathSync(tmpdir()), "obl-transfer-"));
      try {
        const original = coreWorker(core, tmp, build.date);
        const selection = () => {
          const current = desk.status();
          check(current.revision === revision && current.active === source, "Changed release selection");
          return { active, revision, core };
        };
        selection();
        await moveSaves(tmp, land, original, build, selection);
        verify(active, false);
        check(desk.status().revision === revision, "Changed release selection");
        return { land, revision, active, core, returned: true };
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },
    rollback(id, revision) {
      const plan = verify(id, true);
      const state = desk.rollback(revision);
      return { plan, state };
    }
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action, land, dir, ...args] = process.argv.slice(2);
  const counts = { prepare: 2, verify: 1, settings: 1, compatibility: 2, transfer: 2, rollback: 2 };
  check(dir && Object.hasOwn(counts, action) && args.length === counts[action],
    "Use <prepare|verify|settings|compatibility|transfer|rollback> <valhodl|dsb> <private directory> [arguments]");
  console.log(JSON.stringify(await planDesk(land, dir)[action](...args), null, 2));
}
