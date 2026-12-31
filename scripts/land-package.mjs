// Private release desk. A package is data for a reviewer. Never unpack
// builder paths onto disk, import game code or change a Worker release pin.
import { createHash } from "node:crypto";
import { lstatSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { gunzipSync } from "node:zlib";

export const repository = "w-s-bitcoin/breakwater";
export const asset = "obl-land.json.gz", maxDownload = 160 * 1024 * 1024;
export const digest = data => createHash("sha256").update(data).digest("hex");
export const positive = n => Number.isSafeInteger(n) && n > 0;
export const version = tag => typeof tag === "string" && tag.length <= 100 &&
  /^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[a-z0-9-]+(?:\.[a-z0-9-]+)*)?$/.test(tag);
export class ReleaseError extends Error {}
export function check(ok, message) {
  if (!ok) throw new ReleaseError(message);
}

// Format 1 from the SDK's owner packager. Check the manifest and every
// declared asset against the tag. Generated markup, CSS and JS still need review.
export function inspectPackage(data, commit, manifest, coast) {
  check(data.length <= maxDownload && /^[a-f0-9]{40}$/.test(commit), "Invalid release");
  const raw = gunzipSync(data, { maxOutputLength: 224 * 1024 * 1024 });
  const pkg = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
  check(pkg?.format === 1 && pkg.commit === commit && Object.keys(pkg).length === 3 &&
    pkg.files && typeof pkg.files === "object" && !Array.isArray(pkg.files), "Unexpected package or commit");
  const remaining = new Set(Object.keys(pkg.files));
  function text(name, limit) {
    const value = pkg.files[name];
    check(remaining.delete(name) && typeof value === "string" && value.length &&
      Buffer.byteLength(value) <= limit, "Missing or oversized file");
    return value;
  }
  const land = JSON.parse(text("land.json", 4096));
  check(land?.protocol === 1 && land.id === "breakwater" && land.repository === repository &&
    (!manifest || isDeepStrictEqual(land, manifest)), "Unexpected land manifest");
  text("body.html", 1024 * 1024);
  text("style.css", 256 * 1024);
  text("game.js", 16 * 1024 * 1024);
  const hashes = JSON.parse(text("assets.json", 32 * 1024));
  check(hashes && typeof hashes === "object" && !Array.isArray(hashes), "Invalid asset list");
  if (coast) check(Object.keys(coast).length === Object.keys(hashes).length, "Asset list changed");
  let left = 128 * 1024 * 1024;
  for (const [name, hash] of Object.entries(hashes)) {
    check(/^[a-zA-Z0-9_][-a-zA-Z0-9_.]*\.[a-z0-9]+$/.test(name) && (!coast || coast[name]?.sha256 === hash),
      "Unexpected asset");
    const encoded = text(name, Math.ceil(left / 3) * 4);
    const bytes = Buffer.from(encoded, "base64");
    left -= bytes.length;
    check(bytes.length && left >= 0 && bytes.toString("base64") === encoded && digest(bytes) === hash,
      "Asset checksum mismatch");
  }
  check(!remaining.size, "Undeclared land files");
}

function read(file, limit) {
  const stat = lstatSync(file);
  check(stat.isFile() && stat.size > 0 && stat.size <= limit, "Invalid review file");
  return readFileSync(file);
}

export function invitation(root) {
  const stat = lstatSync(root);
  check(stat.isDirectory() && stat.uid === process.getuid() && !(stat.mode & 0o077), "Use a private directory");
  const { appId, ownerId, installationId, repositoryId, reviewed } =
    JSON.parse(read(join(root, "invitation.json"), 65536));
  check([appId, ownerId, installationId, repositoryId].every(positive) &&
    Array.isArray(reviewed) && reviewed.every(id => typeof id === "string" && /^[a-f0-9]{64}$/.test(id)),
    "Invalid operator invitation");
  return { pin: { repository, appId, ownerId, installationId, repositoryId }, reviewed };
}

// A tag is write-once. Publish both files together and verify repeat scans
// against the first receipt, including the tag target and GitHub asset ID.
function stored(root, tag, id, pin) {
  check(version(tag), "Invalid tag");
  const dir = join(root, tag);
  check(lstatSync(dir).isDirectory(), "Invalid review directory");
  const raw = read(join(dir, "receipt.json"), 4096);
  check(digest(raw) === id, "Release identity changed");
  const receipt = JSON.parse(raw);
  const data = read(join(dir, asset), maxDownload);
  check(receipt.tag === tag && isDeepStrictEqual(pin, receipt.pin) && digest(data) === receipt.sha256,
    "Stored package or invitation changed");
  return { receipt, data };
}

export function stage(root, receipt, data) {
  const { tag, pin } = receipt;
  check(version(tag) && receipt.sha256 === digest(data), "Invalid candidate");
  check(isDeepStrictEqual(invitation(root).pin, pin), "Invitation changed during inspection");
  const raw = JSON.stringify(receipt, null, 2) + "\n", id = digest(raw);
  const dir = join(root, tag);
  if (lstatSync(dir, { throwIfNoEntry: false })) {
    stored(root, tag, id, pin);
  } else {
    const tmp = mkdtempSync(join(root, ".scan-"));
    try {
      writeFileSync(join(tmp, asset), data, { mode: 0o600, flag: "wx" });
      writeFileSync(join(tmp, "receipt.json"), raw, { mode: 0o600, flag: "wx" });
      renameSync(tmp, dir);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  return { tag, id, commit: receipt.commit, sha256: receipt.sha256 };
}

// The operator's separate list of reviewed IDs is the only authority here.
// Restore from the local copy even when GitHub or the App is unavailable.
export function restore(root, tag, id) {
  const { pin, reviewed } = invitation(root);
  check(reviewed.includes(id), "Expected a reviewed receipt");
  const { receipt, data } = stored(root, tag, id, pin);
  inspectPackage(data, receipt.commit);
  const tmp = mkdtempSync(join(root, ".restore-"));
  try {
    writeFileSync(join(tmp, asset), data, { mode: 0o600, flag: "wx" });
    renameSync(join(tmp, asset), join(root, "candidate.json.gz"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return { tag, id, commit: receipt.commit, sha256: receipt.sha256 };
}
