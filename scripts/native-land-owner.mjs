// A private export plus uncommitted owner tooling. Never add a remote, tag or commit.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { exportHistory } from "./native-land-source.mjs";

export async function prepareOwner(land, directory) {
  const receipt = await exportHistory(land, directory);
  const repo = join(directory, land);
  const copy = path => readFileSync(new URL(path, import.meta.url));
  const write = (path, data) => writeFileSync(join(repo, path), data, { flag: "wx" });
  mkdirSync(join(repo, ".github", "workflows"), { recursive: true });
  write("native.json", JSON.stringify({ land, paths: receipt.paths }, null, 2) + "\n");
  write("package.mjs", copy("./native-owner/package.mjs"));
  write(".github/workflows/native-release.yml", copy("./native-owner/release.yml"));
  for (const file of ["LICENSE", "CREDITS.md"]) write(file, copy("../" + file));
  write("README.md", "# " + (land === "dsb" ? "DSB Land" : "Valhodl") + "\n\n" +
    "Private review copy from [Ooga Booga Land](https://github.com/OogaBoogaX/oogaboogaland/commit/" +
    receipt.source + "). Review the history, credits, rights and workflow with OBL before sharing.\n\n" +
    "Use Node 22 and Git. Run `node package.mjs check` here to check the declared sources. " +
    "Use an OBL checkout for gameplay. Keep the paths in `native.json` in order. Coordinate changes " +
    "to the file list or shared game rules with OBL.\n\n" +
    "After handoff, commit the reviewed tooling. Keep the first game files identical to OBL. " +
    "A stable tag such as `v1.0.0` triggers the owner workflow. To build the same archive locally, " +
    "run `node package.mjs pack` on a clean commit with no existing `obl-native.json.gz`. " +
    "Keep the archive out of Git. OBL verifies each release for review before any hosting changes.\n");
  return { land, repo, source: receipt.source, tip: receipt.tip };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [land, dir, ...extra] = process.argv.slice(2);
  if (!dir || extra.length) throw Error("Use <valhodl|dsb> <fresh private directory>");
  console.log(JSON.stringify(await prepareOwner(land, resolve(dir)), null, 2));
}
