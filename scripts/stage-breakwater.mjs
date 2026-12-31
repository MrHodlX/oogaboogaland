// Prepare a matched pair of Worker configurations only. This command cannot
// publish either one. The existing staging job has no production switch.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { hash, productionFrame, reviewedFrame } from "./breakwater-frame.mjs";
import { partName, partSize, production, staging } from "../worker/src/land/release.js";

const json = path => JSON.parse(readFileSync(path, "utf8"));
const write = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
const { GITHUB_ACTOR, GITHUB_ACTOR_ID, GITHUB_TRIGGERING_ACTOR, GITHUB_REF, GITHUB_REPOSITORY } = process.env;
assert.equal(GITHUB_REF, "refs/heads/rock");
assert.equal(GITHUB_REPOSITORY, "OogaBoogaX/oogaboogaland");
assert.equal(GITHUB_ACTOR, "w-s-bitcoin");
assert.equal(GITHUB_TRIGGERING_ACTOR, GITHUB_ACTOR);
const owner = Number(GITHUB_ACTOR_ID);
assert(Number.isSafeInteger(owner) && owner > 0);
const [, , path, mode] = process.argv;
assert(process.argv.length <= 4 && [undefined, "--production-closed", "--production-invite"].includes(mode));
const target = mode ? production : staging;
const { environment, parent, release } = target;
const island = json(".multiplayer-island.json");
assert.equal(island.name, "oogaboogaland-" + environment);
assert.equal(island.vars.SITE_ORIGIN, parent);
assert.equal(island.vars.ENVIRONMENT, environment);
assert(!island.vars.LAND_TRAVEL && !island.vars.BREAKWATER_PILOT);
assert(!island.durable_objects.bindings.some(b => b.name === "LAND_BREAKWATER_ROOM"));
if (mode) {
  assert(!island.ratelimits.some(b => b.name === "LAND_TRAVEL_LIMITER" || String(b.namespace_id) === "1023"));
  island.ratelimits.push({ name: "LAND_TRAVEL_LIMITER", namespace_id: "1023", simple: { limit: 30, period: 60 } });
  island.assets.run_worker_first.push("/x/breakwater");
}
assert(island.ratelimits.some(b => b.name === "LAND_TRAVEL_LIMITER" && b.namespace_id === (mode ? "1023" : "2023")));
const frame = reviewedFrame(readFileSync(path));
const directory = "./.breakwater-assets";
mkdirSync(directory);
function split(data, digest, length) {
  assert.equal(data.length, length);
  assert.equal(hash(data), digest);
  for (let i = 0; i < data.length; i += partSize)
    writeFileSync(directory + "/" + partName(i, digest), data.subarray(i, i + partSize), { flag: "wx" });
}
if (mode) {
  const { document, scenery, csp } = productionFrame(frame);
  assert.equal(csp, target.policy);
  split(document, release, target.bytes);
  split(scenery, target.scenery, target.sceneryBytes);
} else split(frame, release, target.bytes);

const name = "breakwater-" + environment, class_name = "BreakwaterRoom";
const invited = mode !== "--production-closed";
const until = invited ? Math.floor(Date.now() / 1000) + 3600 : 0;
if (invited) {
  const bake = json("src/characters-baked/w-s-bitcoin.json");
  assert.equal(bake.character.handle, GITHUB_ACTOR);
  island.vars.LAND_TRAVEL = "1";
  island.vars.BREAKWATER_PILOT = { digest: release, players: [owner], until,
    bundled: { [GITHUB_ACTOR]: hash(JSON.stringify(bake)) } };
}
island.durable_objects.bindings.push({ name: "LAND_BREAKWATER_ROOM", class_name, script_name: name });
write(".breakwater-island.json", island);
const land = {
  name, main: "worker/src/land/index.js", compatibility_date: island.compatibility_date,
  account_id: island.account_id, workers_dev: true, preview_urls: false, observability: { enabled: false },
  vars: { ENVIRONMENT: environment, OPEN: invited ? "1" : "0", RELEASE: release, UNTIL: String(until) },
  assets: { directory, binding: "PACKAGE", run_worker_first: true, html_handling: "none" },
  services: [{ binding: "LAND_SESSIONS", service: island.name, entrypoint: "LandSessions" }],
  // An occupied room must pick up a stop even if it never goes idle.
  durable_objects: { bindings: [{ name: "ROOM", class_name }], code_update_strategy: { mode: "immediate" } },
  migrations: [{ tag: "v1", new_sqlite_classes: [class_name] }]
};
write(".breakwater-land.json", land);
// Reuse the exact assets, service and room namespace on emergency close.
write(".breakwater-stop.json", { ...land, vars: { ...land.vars, OPEN: "0", UNTIL: "0" } });
console.log("Verified Breakwater", environment, release, invited ? "until " + new Date(until * 1000).toISOString() : "closed");
