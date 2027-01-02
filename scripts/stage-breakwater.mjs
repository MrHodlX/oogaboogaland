// Prepare a matched pair of Worker configurations only. This command cannot
// publish either one. The existing staging job has no production switch.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { hash, productionFrame, reviewedFrame } from "./breakwater-frame.mjs";
import { closedService } from "./breakwater-production.mjs";
import { partName, partSize, production, staging } from "../worker/src/land/release.js";

const json = path => JSON.parse(readFileSync(path, "utf8"));
const write = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
const { GITHUB_ACTOR, GITHUB_ACTOR_ID, GITHUB_TRIGGERING_ACTOR, GITHUB_REF, GITHUB_REPOSITORY } = process.env;
assert.equal(GITHUB_REF, "refs/heads/rock");
assert.equal(GITHUB_REPOSITORY, "OogaBoogaX/oogaboogaland");
const [, , path, mode] = process.argv;
const carry = mode === "--retain-shared";
if (carry) {
  // Only the island half of an already published pair. No download, room
  // update or activation of the separate Worker on an ordinary release.
  assert.equal(process.env.BREAKWATER_PUBLIC_RELEASE, production.release);
  assert.equal(path, "-");
  assert.equal(process.env.GITHUB_EVENT_NAME, "workflow_dispatch");
  const profile = JSON.parse(process.env.MULTIPLAYER_PROFILE);
  assert(profile.sha === process.env.GITHUB_SHA && profile.mode === "partitioned" && !profile.drainVenues?.length);
} else {
  assert.equal(GITHUB_ACTOR, "w-s-bitcoin");
  assert.equal(GITHUB_TRIGGERING_ACTOR, GITHUB_ACTOR);
}
const owner = Number(GITHUB_ACTOR_ID);
assert(Number.isSafeInteger(owner) && owner > 0);
assert(process.argv.length <= 4 && [undefined, "--production-closed", "--production-invite",
  "--staging-shared", "--production-shared", "--retain-shared"].includes(mode));
const shared = carry || mode === "--staging-shared" || mode === "--production-shared";
const target = mode && mode !== "--staging-shared" ? production : staging;
const { environment, parent, release } = target;
const island = json(".multiplayer-island.json");
assert.equal(island.name, "oogaboogaland-" + environment);
assert.equal(island.vars.SITE_ORIGIN, parent);
assert.equal(island.vars.ENVIRONMENT, environment);
assert(!island.vars.LAND_TRAVEL && !island.vars.BREAKWATER_PILOT);
assert(!island.durable_objects.bindings.some(b => b.name === "LAND_BREAKWATER_ROOM"));
if (target === production) {
  assert(!island.ratelimits.some(b => b.name === "LAND_TRAVEL_LIMITER" || String(b.namespace_id) === "1023"));
  island.ratelimits.push({ name: "LAND_TRAVEL_LIMITER", namespace_id: "1023", simple: { limit: 30, period: 60 } });
  island.assets.run_worker_first.push("/x/breakwater");
}
assert(island.ratelimits.some(b => b.name === "LAND_TRAVEL_LIMITER" && b.namespace_id === (target === production ? "1023" : "2023")));
const directory = "./.breakwater-assets";
function split(data, digest, length) {
  assert.equal(data.length, length);
  assert.equal(hash(data), digest);
  for (let i = 0; i < data.length; i += partSize)
    writeFileSync(directory + "/" + partName(i, digest), data.subarray(i, i + partSize), { flag: "wx" });
}
if (!carry) {
  const frame = reviewedFrame(readFileSync(path));
  mkdirSync(directory);
  if (target === production) {
    const { document, scenery, csp } = productionFrame(frame);
    assert.equal(csp, target.policy);
    split(document, release, target.bytes);
    split(scenery, target.scenery, target.sceneryBytes);
  } else split(frame, release, target.bytes);
}

const closed = closedService(island, target);
const { name } = closed;
const { class_name } = closed.durable_objects.bindings[0];
const invited = mode !== "--production-closed";
const until = invited && !shared ? Math.floor(Date.now() / 1000) + 3600 : 0;
const access = "signed-in-voice-v1";
if (invited) {
  const bake = json("src/characters-baked/w-s-bitcoin.json");
  assert.equal(bake.character.handle, "w-s-bitcoin");
  island.vars.LAND_TRAVEL = "1";
  island.vars.BREAKWATER_PILOT = { digest: release, ...(shared ? { access, rooms: true } : { players: [owner] }), until,
    bundled: { [bake.character.handle]: hash(JSON.stringify(bake)) } };
}
island.durable_objects.bindings.push({ name: "LAND_BREAKWATER_ROOM", class_name, script_name: name });
write(".breakwater-island.json", island);
if (carry) {
  console.log("Retained the approved Breakwater island binding", release);
  process.exit(0);
}
const land = {
  ...closed,
  vars: { ...closed.vars, OPEN: invited ? "1" : "0", UNTIL: String(until), ...(shared ? { ACCESS: access } : {}) },
  assets: { directory, binding: "PACKAGE", run_worker_first: true, html_handling: "none" },
  services: [{ binding: "LAND_SESSIONS", service: island.name, entrypoint: "LandSessions" }]
};
write(".breakwater-land.json", land);
// Reuse the exact assets, service and room namespace on emergency close.
write(".breakwater-stop.json", { ...land, vars: { ...land.vars, OPEN: "0", UNTIL: "0" } });
console.log("Verified Breakwater", environment, release, shared ? access :
  invited ? "until " + new Date(until * 1000).toISOString() : "closed");
