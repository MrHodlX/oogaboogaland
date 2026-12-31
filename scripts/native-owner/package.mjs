// Standalone owner tool. Only the listed scene and game files enter the archive.
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";
import { gzipSync } from "node:zlib";

export const asset = "obl-native.json.gz";
export const limit = 32 * 1024 * 1024;

// Parse only. The operator imports this function from the trusted OBL checkout.
export function syntax(path, text) {
  if (!path.endsWith(".js")) return;
  if (path.startsWith("worker/"))
    execFileSync(process.execPath, ["--check", "--input-type=module"], { input: text, env: {}, stdio: ["pipe", "ignore", "ignore"] });
  else new Script(text, { filename: path });
}

function run(dir, action) {
  if (action !== "check" && action !== "pack") throw Error("Use node package.mjs check or pack");
  const { land, paths } = JSON.parse(readFileSync(join(dir, "native.json")));
  if (!["valhodl", "dsb"].includes(land) || !Array.isArray(paths) || !paths.length ||
      new Set(paths).size !== paths.length) throw Error("Invalid native manifest");
  const files = {};
  let size = 0;
  for (const path of paths) {
    if (typeof path !== "string" || !/^(?:src|worker\/src)\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(js|css)$/.test(path))
      throw Error("Invalid source path");
    const file = join(dir, path), stat = lstatSync(file);
    size += stat.size;
    if (!stat.isFile() || realpathSync(file) !== file || !stat.size || size > limit)
      throw Error("Expected bounded regular source files");
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(file));
    syntax(path, text);
    files[path] = text;
  }
  if (action === "check") return;
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
  const commit = git("rev-parse", "HEAD");
  if (!/^[a-f0-9]{40}$/.test(commit) || git("status", "--porcelain", "--", "native.json", ...paths))
    throw Error("Commit the manifest and land files before packaging");
  const raw = Buffer.from(JSON.stringify({ api: 1, land, commit, files }));
  if (raw.length > limit) throw Error("Oversized land source");
  writeFileSync(join(dir, asset), gzipSync(raw, { level: 9 }), { flag: "wx" });
}

const here = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === here) run(dirname(here), process.argv[2]);
