// The terrain construction worker (run in the staged site where the hub is kept; ?terrainworker=1 or 0 forces it). Its complete content hash also keys persistent snapshots.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
const hash = source => createHash("sha256").update(source).digest("hex");
export const writeTerrainWorker = (root, out) => {
  const read = name => readFileSync(join(root, "src/js", name), "utf8");
  // Both startup paths use terrain.js. A change to the builder or snapshot
  // validation keys a new cache entry through the complete worker source hash.
  // The outlines' walls and the ground's tree are saved beside the island, so what builds them counts too.
  const adapter = ["terrain-snapshot.js", "slope-guides.js", "rock-guides.js", "terrain-cutaway.js", "character-visibility.js"].map(read).join("\n");
  // The Worker packs its snapshot with terrain-pack.js and stores it through terrain-cache.js, so both are part of it
  // (and of its hash).
  const names = ["math.js", "compact-geometry.js", "scene.js", "models.js", "convex.js", "terrain.js", "terrain-pack.js", "terrain-cache.js", "terrain-worker.js"];
  const source = `"use strict";\nconst window = self;\n// adapter ${hash(adapter)}\n${names.map(read).join("\n\n")}\n`;
  const build = hash(source), name = `terrain-worker-${build.slice(0, 16)}.js`;
  mkdirSync(join(out, "js"), { recursive: true }); writeFileSync(join(out, "js", name), source);
  return { build, url: `/js/${name}` };
};
// The hub pages' head start on that island (src/js/terrain-start.js), with the options every scene builds it by
// (`caves.islandOptions`), in one file of its own so the page's policy needs no further hash.
export const writeTerrainStart = (root, out, worker, pack = text => text) => {
  const read = name => readFileSync(join(root, "src/js", name), "utf8"), page = { window: {} };
  vm.runInNewContext(read("caves.js"), page);
  const descriptor = JSON.stringify({ ...worker, options: page.window.BL.caves.islandOptions() });
  const source = pack(`window.BL = window.BL || {};\nwindow.BL.terrainWorker = ${descriptor};\n${read("terrain-cache.js")}\n${read("terrain-start.js")}\n`, "js");
  const name = `terrain-start-${hash(source).slice(0, 16)}.js`;
  writeFileSync(join(out, "js", name), source);
  return `/js/${name}`;
};
