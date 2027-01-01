// One closed staging candidate, built only from the reviewed OBL checkout.
// Nothing from an owner repository, prior desk or build artifact is executed here.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { check, digest } from "./land-package.mjs";
import { releaseConfigs } from "./multiplayer-release.mjs";
import { pageVersion, planDesk } from "./native-land-plan.mjs";
import { releaseDesk } from "./native-land-release.mjs";
import { lands } from "../worker/src/native/gateway.js";

const root = fileURLToPath(new URL("../", import.meta.url));

export function stagingRequest(env, head) {
  const match = /^(valhodl|dsb)@([a-f0-9]{40})$/.exec(env.NATIVE_LAND);
  check(match && match[2] === env.GITHUB_SHA && head === env.GITHUB_SHA &&
    env.GITHUB_EVENT_NAME === "workflow_dispatch" && env.GITHUB_REF === "refs/heads/rock" &&
    env.GITHUB_REPOSITORY === "OogaBoogaX/oogaboogaland" && env.GITHUB_ACTOR === "w-s-bitcoin" &&
    env.GITHUB_TRIGGERING_ACTOR === env.GITHUB_ACTOR && env.GITHUB_RUN_ATTEMPT === "1" &&
    env.BASE_CONFIG === ".multiplayer-island.json" && env.OTHER_PILOT === "false",
    "Dispatch one closed land from the approved rock revision with a staging multiplayer profile");
  return match[1];
}

// Use the same first-release comparison, seat limit, bundle and page settings
// as the offline rehearsal. Do not trust a directory or a plan ID from dispatch.
function candidate(land, head) {
  const tmp = mkdtempSync(join(tmpdir(), "obl-staging-"));
  try {
    const desk = releaseDesk(land, tmp), plans = planDesk(land, tmp);
    const { archive } = desk.pack(root, head);
    const { id } = desk.stage(root, head, archive);
    desk.select(id);
    const receipt = plans.prepare(id, head);
    const pair = plans.pair(receipt.id);
    check(receipt.core === head && receipt.owner === head && receipt.source === id &&
      receipt.script === digest(pair.client.script) && receipt.style === digest(pair.client.style) &&
      receipt.release === digest(pair.build.modules["service.js"]), "Changed staging candidate");
    return pair;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export function stageNative(env, dir) {
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  const land = stagingRequest(env, head);
  const island = JSON.parse(readFileSync(join(dir, env.BASE_CONFIG), "utf8"));
  const expected = releaseConfigs("staging", JSON.parse(env.MULTIPLAYER_PROFILE), { sha: head }).island;
  check(isDeepStrictEqual(island, expected) && !island.vars.NATIVE_STAGE &&
    Object.values(lands).every(({ key }) => !(key + "_RELEASE" in island.vars) && !(key + "_PAGE" in island.vars)),
    "Expected the ordinary staging configuration");
  const { id, build, settings, client } = candidate(land, head);
  const { key } = lands[land], release = build.release, version = pageVersion(land, id);
  check(settings.pin[key + "_RELEASE"] === release &&
    settings.pin[key + "_PAGE"] === land + ":" + release + ":" + version, "Wrong staging pair");
  // Wrangler prints its bindings during dry runs and publication.
  if (env.GITHUB_ACTIONS === "true") console.log("::add-mask::" + release);
  const name = "obl-" + land + "-check-staging", class_name = settings.binding.class_name;
  const game = {
    name, account_id: island.account_id, main: ".native-game/service.js", no_bundle: true,
    compatibility_date: build.date, workers_dev: false, preview_urls: false,
    limits: { cpu_ms: 50 }, observability: { enabled: false },
    vars: { NATIVE_RELEASE: release, STAGE_PAGE: version },
    assets: { directory: "./.native-game/files", binding: "STAGE_FILES", run_worker_first: true, html_handling: "none" },
    durable_objects: { bindings: [{ name: "GAMES", class_name }], code_update_strategy: { mode: "immediate" } },
    migrations: [{ tag: "v1", new_sqlite_classes: [class_name] }]
  };
  // No callback to Core, credentials, routes or active ownership pins. An
  // ordinary deploy can drop the check binding even on a partial rollout.
  island.main = "worker/src/native/staging.js";
  island.durable_objects.bindings.push({ name: "NATIVE_CHECK", class_name, script_name: name });
  island.vars.NATIVE_STAGE = { land, release, version, script: digest(client.script), style: digest(client.style),
    until: Date.now() + 3600000 };
  const write = (path, data) => writeFileSync(join(dir, path), data, { flag: "wx", mode: 0o600 });
  mkdirSync(join(dir, ".native-game"), { mode: 0o700 });
  mkdirSync(join(dir, ".native-game/files"), { mode: 0o700 });
  write(".native-game/service.js", build.modules["service.js"]);
  write(".native-game/files/scene.js", client.script);
  write(".native-game/files/scene.css", client.style);
  write(".native-land.json", JSON.stringify(game, null, 2) + "\n");
  write(".native-island.json", JSON.stringify(island, null, 2) + "\n");
  return { land, head, version, until: island.vars.NATIVE_STAGE.until };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = stageNative(process.env, root);
  console.log("Prepared closed staging check", result.land, result.head, result.version, new Date(result.until).toISOString());
}
