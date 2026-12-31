// Operator command to verify an invited starter or stage releases for review.
// Run from the trusted OBL checkout, never from an owner repository.
import { lstatSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { check, positive, ReleaseError } from "./land-package.mjs";
import { credentials, readRelease, readStarter } from "./land-release.mjs";
import { releaseDesk } from "./native-land-release.mjs";
import { asset, limit } from "./native-owner/package.mjs";

const owners = { valhodl: "rules-without-rulers", dsb: "YellowBrokeIt" };

function invitation(dir, land) {
  const file = join(dir, land + ".owner.json");
  const info = lstatSync(file, { throwIfNoEntry: false });
  if (!info) return null;
  check(info.isFile() && info.size <= 4096, "Expected a local owner invitation");
  const { repository, ownerId, repositoryId, appId, installationId } = JSON.parse(readFileSync(file));
  const [login, name, extra] = typeof repository === "string" ? repository.split("/") : [];
  check(login === owners[land] && name && /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,99}$/.test(name) &&
    extra === undefined && [ownerId, repositoryId, appId, installationId].every(positive), "Invalid owner invitation");
  return { repository, ownerId, repositoryId, appId, installationId };
}

export async function preflightOwner(dir, land, source, { core, request = fetch, sign = credentials } = {}) {
  check(Object.hasOwn(owners, land), "Choose valhodl or dsb");
  const desk = releaseDesk(land, dir, core);
  check(source === desk.source, "Check out the approved OBL commit");
  const pin = invitation(dir, land);
  check(pin, "Expected an owner invitation");
  const { commit, tree } = await readStarter(pin, sign, request);
  check(isDeepStrictEqual(pin, invitation(dir, land)), "Invitation changed during inspection");
  return desk.verifyStarter(pin, commit, tree);
}

export async function scanOwner(dir, land, { core, request = fetch, sign = credentials } = {}) {
  check(Object.hasOwn(owners, land), "Choose valhodl or dsb");
  const desk = releaseDesk(land, dir, core);
  const pin = invitation(dir, land);
  if (!pin) return { land, status: "disabled" };
  const revision = desk.ownerRevision(pin);
  const { receipt, data, verified } = await readRelease(pin, undefined, sign, request, {
    asset, maxDownload: limit,
    source: ({ get }, commit) => get("/git/trees/" + commit + "?recursive=1")
  });
  check(isDeepStrictEqual(pin, invitation(dir, land)), "Invitation changed during inspection");
  return desk.receive(receipt, data, verified, revision);
}

export async function scanOwners(dir, land, options = {}) {
  const results = [];
  for (const id of land === undefined ? Object.keys(owners) : [land]) {
    try {
      results.push(options.source === undefined ? await scanOwner(dir, id, options) :
        await preflightOwner(dir, id, options.source, options));
    } catch (error) {
      // Never log a GitHub response, signed URL, source text or private key.
      results.push({ land: id, status: "blocked", reason: error instanceof ReleaseError ?
        error.message : "Check the invitation, permissions, connection and release files" });
    }
  }
  return results;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, land, action, source, ...extra] = process.argv.slice(2);
  check(dir && !extra.length && (land === undefined || Object.hasOwn(owners, land)) &&
    (action === undefined || (action === "preflight" && source)),
    "Use <private directory> [valhodl|dsb [preflight <approved OBL commit>]]");
  const results = await scanOwners(dir, land, { source });
  console.log(JSON.stringify(results, null, 2));
  if (results.some(row => row.status === "blocked")) process.exitCode = 1;
}
