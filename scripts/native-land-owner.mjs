// A private export plus uncommitted owner tooling. Never add a remote, tag or commit.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { exportHistory } from "./native-land-source.mjs";

export const ownerTemplates = {
  "package.mjs": "scripts/native-owner/package.mjs",
  ".github/workflows/native-release.yml": "scripts/native-owner/release.yml",
  LICENSE: "LICENSE", "CREDITS.md": "CREDITS.md"
};

export function ownerFiles(land, source, paths, copy, starter) {
  const files = {};
  for (const [name, path] of Object.entries(ownerTemplates)) files[name] = copy(path);
  files["native.json"] = JSON.stringify({ land, paths }, null, 2) + "\n";
  files["README.md"] = "# " + (land === "dsb" ? "DSB Land" : "Valhodl") + "\n\n" +
    (starter ? "Owner starter" : "Private review copy") +
    " from [Ooga Booga Land](https://github.com/OogaBoogaX/oogaboogaland/commit/" + source + "). " +
    (starter ? "Follow the [OBL starter guide](https://github.com/OogaBoogaX/oogaboogaland/blob/" + source +
      "/docs/native-land-rehearsal.md#prepare-and-verify-an-owner-starter) from your trusted OBL checkout. " +
      "Verify this directory before running tools or initializing Git. " +
      "Review the credits, rights and workflow with OBL before sharing.\n\n" :
      "Keep this history private. Use a verified starter for handoff.\n\n") +
    "Use Node 22 and Git. Run `node package.mjs check` here to check the declared sources. " +
    "Use an OBL checkout for gameplay. Keep the paths in `native.json` in order. Coordinate changes " +
    "to the file list or shared game rules with OBL.\n\n" +
    "Keep the first game files identical to OBL. " +
    "A stable tag such as `v1.0.0` triggers the owner workflow. To build the same archive locally, " +
    "run `node package.mjs pack` on a clean commit with no existing `obl-native.json.gz`. " +
    "Keep the archive out of Git. OBL verifies each release for review before any hosting changes.\n";
  return files;
}

export async function prepareOwner(land, directory) {
  const receipt = await exportHistory(land, directory);
  const repo = join(directory, land);
  const copy = path => readFileSync(new URL("../" + path, import.meta.url));
  const files = ownerFiles(land, receipt.source, receipt.paths, copy, false);
  mkdirSync(join(repo, ".github", "workflows"), { recursive: true });
  for (const [path, data] of Object.entries(files)) writeFileSync(join(repo, path), data, { flag: "wx" });
  return { land, repo, source: receipt.source, tip: receipt.tip };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [land, dir, ...extra] = process.argv.slice(2);
  if (!dir || extra.length) throw Error("Use <valhodl|dsb> <fresh private directory>");
  console.log(JSON.stringify(await prepareOwner(land, resolve(dir)), null, 2));
}
