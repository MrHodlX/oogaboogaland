// Prepare one private Worker from trusted OBL code only. No release archive,
// owner checkout, credentials or live configuration enters this local build.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { check, digest } from "./land-package.mjs";
import { lands } from "../worker/src/native/gateway.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const wrangler = join(root, "worker/node_modules/wrangler/bin/wrangler.js");
const serviceName = land => "obl-local-" + land;

// A standalone Worker has no page. A reviewed plan also pins the page
// paired with this particular Worker, even on a server-only update.
export function coreFile(land, release, version) {
  const { key } = lands[land];
  const binding = { name: key + "_GAMES", class_name: "NativeGame", script_name: serviceName(land) };
  const pin = { [key + "_RELEASE"]: release };
  if (version !== undefined) pin[key + "_PAGE"] = land + ":" + release + ":" + version;
  return JSON.stringify({ binding, pin }, null, 2) + "\n";
}

export function bundleWorker(dir) {
  execFileSync(process.execPath, [wrangler, "deploy", "--dry-run", "--config", "build.json", "--outdir", "bundle"],
    { cwd: dir, env: { PATH: process.env.PATH, HOME: dir, CI: "1", WRANGLER_SEND_METRICS: "false" } });
}

export function prepare(land, directory, seats = 2, checkout = root) {
  check(Object.hasOwn(lands, land), "Choose valhodl or dsb");
  check(Number.isSafeInteger(seats) && seats > 0, "Invalid seat limit");
  // The template imports its service names from Core. Do not silently pair
  // them with a snapshot that expects different bindings or game versions.
  const gateway = "worker/src/native/gateway.js";
  if (checkout !== root) check(readFileSync(join(checkout, gateway)).equals(readFileSync(join(root, gateway))),
    "Review changed native gateway with Core");
  mkdirSync(directory, { mode: 0o700 });
  // Wrangler resolves the working directory physically, including macOS /var.
  const spec = lands[land], dir = realpathSync(directory);
  const write = (path, value) => {
    const file = join(dir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
  };

  // Give the unmodified host a single-kind registry without copying any game
  // rules into the SDK. All other imports use the same modules as Core.
  const path = "worker/src/";
  const link = file => JSON.stringify(relative(join(dir, path), join(checkout, file)).replaceAll("\\", "/"));
  write(path + "game-host.js", readFileSync(join(checkout, path, "game-host.js"), "utf8"));
  for (const name of ["protocol", "hunt-matches", "poker-hosting", "ooga-plus-suites"]) {
    write(path + name + ".js", "export * from " + link(path + name + ".js") + ";\n");
  }
  write("src/js/game-wire.js", "import " + link("src/js/game-wire.js") + ";\n");
  const host = link(path + "native/host.js");
  write(path + "games.js", [
    "import { " + spec.kind + " } from " + link(path + "games/" + spec.game + ".js") + ";",
    "import { privateKind } from " + host + ";",
    "const game = privateKind(" + JSON.stringify(land) + ", " + spec.kind + ", " + seats + ");",
    "export const kindOf = name => name === " + JSON.stringify(spec.name) + " ? game : null;", ""
  ].join("\n"));
  write(path + "service.js", [
    'import { GameHost } from "./game-host.js";',
    "import { privateHost } from " + host + ";",
    "export class NativeGame extends privateHost(GameHost, " + JSON.stringify(land) + ") {}",
    "export default { fetch() { return new Response(null, { status: 404 }); } };", ""
  ].join("\n"));

  const config = {
    name: serviceName(land), main: path + "service.js", compatibility_date: "2026-10-02",
    workers_dev: false, preview_urls: false, limits: { cpu_ms: 50 },
    services: [{ binding: spec.binding, service: "obl-local-core", entrypoint: spec.service }],
    durable_objects: { bindings: [{ name: "GAMES", class_name: "NativeGame" }] },
    migrations: [{ tag: "v1", new_sqlite_classes: ["NativeGame"] }]
  };
  write("build.json", config);
  bundleWorker(dir);
  // Pin the exact bundle and use that file again on rollback. Never resolve
  // imports against a later checkout when starting a retained release.
  const bundle = join(dir, "bundle");
  check(readdirSync(bundle).filter(name => name.endsWith(".js")).join() === "service.js", "Expected one game module");
  const release = digest(readFileSync(join(bundle, "service.js")));
  write("wrangler.json", { ...config, main: "bundle/service.js", no_bundle: true, vars: { NATIVE_RELEASE: release } });
  write("core.json", coreFile(land, release));
  return { land, release, directory: dir };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  check(process.argv.length === 4, "Use <valhodl|dsb> <new private directory>");
  console.log(JSON.stringify(prepare(process.argv[2], process.argv[3])));
}
