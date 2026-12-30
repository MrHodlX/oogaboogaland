// An explicit, one-account staging visit. Receive only immutable data from
// the builder. No scripts from a release run in the deploy job or the Worker.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { archive, bytes, parent, partSize, partName, policy, release } from "../worker/src/land/release.js";

const hash = data => createHash("sha256").update(data).digest("hex");
const json = path => JSON.parse(readFileSync(path, "utf8"));
const write = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + "\n", { flag: "wx" });
const { GITHUB_ACTOR, GITHUB_ACTOR_ID, GITHUB_REF, GITHUB_REPOSITORY } = process.env;
assert.equal(GITHUB_REF, "refs/heads/rock");
assert.equal(GITHUB_REPOSITORY, "OogaBoogaX/oogaboogaland");
assert.equal(GITHUB_ACTOR, "w-s-bitcoin");
const owner = Number(GITHUB_ACTOR_ID);
assert(Number.isSafeInteger(owner) && owner > 0);
const island = json(".multiplayer-island.json");
assert.equal(island.name, "oogaboogaland-staging");
assert.equal(island.vars.SITE_ORIGIN, parent);
assert.equal(island.vars.ENVIRONMENT, "staging");
assert(island.ratelimits.some(binding => binding.name === "LAND_TRAVEL_LIMITER"));

const packed = readFileSync(process.argv[2]);
assert.equal(hash(packed), archive);
const frame = gunzipSync(packed, { maxOutputLength: bytes });
assert.equal(frame.length, bytes);
assert.equal(hash(frame), release);
assert(frame.toString("utf8", 0, 2048).includes('<meta http-equiv="Content-Security-Policy" content="' + policy + '">'));
const directory = "./.breakwater-assets";
mkdirSync(directory);
for (let i = 0; i < frame.length; i += partSize)
  writeFileSync(directory + "/" + partName(i), frame.subarray(i, i + partSize), { flag: "wx" });

const name = "breakwater-staging", class_name = "BreakwaterRoom";
const until = Math.floor(Date.now() / 1000) + 3600;
const bake = json("src/characters-baked/w-s-bitcoin.json");
assert.equal(bake.character.handle, GITHUB_ACTOR);
island.vars.LAND_TRAVEL = "1";
island.vars.BREAKWATER_PILOT = { digest: release, players: [owner], until,
  bundled: { [GITHUB_ACTOR]: hash(JSON.stringify(bake)) } };
island.durable_objects.bindings.push({ name: "LAND_BREAKWATER_ROOM", class_name, script_name: name });
write(".breakwater-island.json", island);
write(".breakwater-land.json", {
  name, main: "worker/src/land/index.js", compatibility_date: island.compatibility_date,
  account_id: island.account_id, workers_dev: true, preview_urls: false, observability: { enabled: false },
  vars: { OPEN: "1", RELEASE: release, UNTIL: String(until) },
  assets: { directory, binding: "PACKAGE", run_worker_first: true, html_handling: "none" },
  services: [{ binding: "LAND_SESSIONS", service: island.name, entrypoint: "LandSessions" }],
  durable_objects: { bindings: [{ name: "ROOM", class_name }] },
  migrations: [{ tag: "v1", new_sqlite_classes: [class_name] }]
});
console.log("Verified Breakwater", release, "until", new Date(until * 1000).toISOString());
