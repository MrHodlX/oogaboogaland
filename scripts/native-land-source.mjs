// Export one native scene from a complete OBL checkout. Keep the rewritten
// history private. No remotes, refs, hooks or saved games from the source repo.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const plans = {
  valhodl: { group: "keep-scene", scene: "scene-keep", server: ["worker/src/games/keep.js", "src/js/keep-sea-sim.js"] },
  dsb: { group: "dsb", scene: "scene-dsb", server: [
    "worker/src/games/dsb-rescue.js", "worker/src/rescue-world.js", "worker/src/rescue-routes.js"
  ] }
};

// The committed page defines scene membership and order. Shared account,
// presence, progress storage and deployment code stay in OBL.
export function sceneFor(land, index) {
  if (!Object.hasOwn(plans, land)) throw Error("Choose valhodl or dsb");
  const { group, scene } = plans[land];
  const paths = [];
  for (const [, path, id] of index.matchAll(/(?:href|src)="([^"]+)" data-defer="([^"]+)"/g)) {
    if (id !== group) continue;
    if (!/^(js\/[a-z0-9-]+\.js|[a-z0-9-]+\.css)$/.test(path)) throw Error("Unexpected scene path");
    paths.push("src/" + path);
  }
  if (!paths.includes("src/js/" + scene + ".js") || !paths.some(path => path.endsWith(".css")))
    throw Error("Missing scene or styles");
  return { group, paths };
}

export function pathsFor(land, index) {
  const { paths } = sceneFor(land, index);
  // Some server inputs also live in src/js. Only the scene group goes to the browser.
  paths.push(...plans[land].server);
  if (new Set(paths).size !== paths.length) throw Error("Duplicate native source path");
  return paths;
}

export async function exportHistory(land, directory) {
  if (process.env.GIT_DIR || process.env.GIT_COMMON_DIR || process.env.GIT_WORK_TREE || process.env.GIT_INDEX_FILE ||
      process.env.GIT_OBJECT_DIRECTORY || process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES)
    throw Error("Use a plain checkout without Git path overrides");
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1" };
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }).trim();
  const source = (...args) => git(root, ...args);
  if (source("rev-parse", "--show-toplevel") !== realpathSync(root) ||
      source("rev-parse", "--is-shallow-repository") !== "false") throw Error("Use a complete OBL checkout");
  const branch = source("symbolic-ref", "HEAD"), commit = source("rev-parse", branch);
  const paths = pathsFor(land, source("show", commit + ":src/index.html"));
  if (source("status", "--porcelain", "--", "src/index.html", ...paths)) throw Error("Uncommitted land files");
  const tree = source("ls-tree", "-r", commit, "--", ...paths);
  const rows = tree.split("\n"), allowed = new Set(paths);
  if (rows.length !== paths.length || rows.some(row => !row.startsWith("100644 blob ") || !allowed.has(row.split("\t")[1])))
    throw Error("Expected regular tracked land files");

  mkdirSync(directory, { mode: 0o700 });
  const repo = join(directory, land);
  git(directory, "init", "--quiet", "--template=", "--initial-branch=rock", land);
  const out = spawn("git", ["fast-export", "--use-done-feature", "--signed-commits=strip", "--no-renames",
    "--refspec=" + branch + ":refs/heads/rock", branch, "--", ...paths], { cwd: root, env, stdio: ["ignore", "pipe", "inherit"] });
  const input = spawn("git", ["fast-import", "--quiet"], { cwd: repo, env, stdio: ["pipe", "ignore", "inherit"] });
  const [[sent], [received]] = await Promise.all([
    once(out, "close"), once(input, "close"), pipeline(out.stdout, input.stdin)
  ]);
  const local = (...args) => git(repo, ...args);
  if (sent !== 0 || received !== 0 || source("rev-parse", "HEAD") !== commit ||
      local("for-each-ref", "--format=%(refname)") !== "refs/heads/rock" || local("remote"))
    throw Error("Incomplete export or unexpected references");

  // Check every changed path, including deleted files and both sides of
  // merges. Compare all tip modes, paths and blob IDs to the original tree.
  const history = local("log", "--all", "--root", "-m", "--no-renames", "--format=", "--name-only", "-z");
  if (history.split("\0").some(name => name && !allowed.has(name)) || local("ls-tree", "-r", "HEAD") !== tree)
    throw Error("Export differs from the selected source");
  local("read-tree", "HEAD");
  local("-c", "core.autocrlf=false", "checkout-index", "--all");
  const files = rows.map(row => row.split("\t")[1]);
  const blobs = rows.map(row => row.split("\t")[0].split(" ")[2]);
  if (local("hash-object", "--no-filters", "--", ...files) !== blobs.join("\n") || local("status", "--porcelain"))
    throw Error("Exported checkout differs from committed bytes");
  const receipt = { land, source: commit, tip: local("rev-parse", "HEAD"),
    commits: Number(local("rev-list", "--count", "HEAD")), paths };
  writeFileSync(join(directory, "export.json"), JSON.stringify(receipt, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  return receipt;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [land, directory, ...extra] = process.argv.slice(2);
  if (!directory || extra.length) throw Error("Use <valhodl|dsb> <fresh private directory>");
  const result = await exportHistory(land, resolve(directory));
  console.log(JSON.stringify({ ...result, paths: result.paths.length }));
}
