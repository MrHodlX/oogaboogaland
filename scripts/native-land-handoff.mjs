// Prepare or check a history-free owner starter. Only the trusted OBL
// checkout supplies paths, templates and source bytes. Never run the copy.
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { check, digest } from "./land-package.mjs";
import { ownerSnapshot } from "./native-land-release.mjs";

export function handoff(action, land, source, directory, core) {
  check(action === "prepare" || action === "verify", "Choose prepare or verify");
  const files = ownerSnapshot(land, source, core);
  const paths = Object.keys(files).sort();
  // Parents precede children. Inspect only expected directories, even if
  // the copy has extra files, links, or a completely different manifest.
  const dirs = new Map([["", new Set()]]);
  for (const path of paths) {
    const names = path.split("/"), file = names.pop();
    let parent = "";
    for (const name of names) {
      dirs.get(parent).add(name);
      parent = parent ? parent + "/" + name : name;
      if (!dirs.has(parent)) dirs.set(parent, new Set());
    }
    dirs.get(parent).add(file);
  }
  if (action === "prepare") {
    for (const dir of dirs.keys()) mkdirSync(join(directory, dir), { mode: 0o700 });
    for (const path of paths) writeFileSync(join(directory, path), files[path], { flag: "wx", mode: 0o600 });
  }
  for (const [dir, expected] of dirs) {
    const folder = join(directory, dir);
    check(lstatSync(folder).isDirectory(), "Expected starter directory " + dir);
    const names = readdirSync(folder);
    check(names.length === expected.size && names.every(name => expected.has(name)),
      "Unexpected or missing starter entries in " + (dir || "root"));
  }
  const hashes = paths.map(path => {
    const file = join(directory, path), stat = lstatSync(file);
    const expected = typeof files[path] === "string" ? Buffer.from(files[path]) : files[path];
    check(stat.isFile() && stat.nlink === 1 && !(stat.mode & 0o111) &&
      stat.size === expected.length && readFileSync(file).equals(expected),
      "Changed starter file " + path);
    return [path, digest(expected)];
  });
  return { land, source, files: paths.length, sha256: digest(JSON.stringify(hashes)) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action, land, source, dir, ...extra] = process.argv.slice(2);
  check(dir && !extra.length, "Use <prepare|verify> <valhodl|dsb> <approved OBL commit> <directory>");
  console.log(JSON.stringify(handoff(action, land, source, resolve(dir)), null, 2));
}
