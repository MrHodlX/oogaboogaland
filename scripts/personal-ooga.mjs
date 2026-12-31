// Local handoff from a reviewed cast file to its owner's standard 2 checkout.
// Never load a personal builder, update a checkout, reserve a door or push.
// Run npm run build:worker-data first for the Worker's current cast.
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { sourceOf } from "./character-bake.mjs";
import { expandCast, expandHelpers, HelperReferenceError, helperKeys, personalSource, rebuildCast, sharedHelpers } from "./character-helpers.mjs";
import { digest, outside, read, stageMirror } from "./character-archive.mjs";
import { archiveTile, checkArchiveOrigin } from "./character-fallbacks.mjs";
import { compareCast } from "./character-migration.mjs";
import { auditCast, ownerGuide } from "./character-audit.mjs";
import fallbackPins from "../src/character-fallbacks.json" with { type: "json" };
import offlineSources from "../src/characters-baked/sources.json" with { type: "json" };
import { checkCharacter, digestOf } from "../worker/src/character-repos.js";
import { MANIFEST_BYTES, characterPath, parseManifest } from "../worker/src/ooga-manifest.js";
import { MAIN_ROOM_BYTES, MAIN_ROOM_PATH } from "../worker/src/main-room.js";
import { ART_FILES, parseDesigns } from "../worker/src/bedroom-layouts.js";
import { LOGIN } from "../worker/src/contributor-policy.js";
import rows from "../worker/src/characters.gen.json" with { type: "json" };

export { outside };

const cast = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "characters");
const json = value => JSON.stringify(value, null, 2) + "\n";
const castSource = handle => expandCast(read(join(cast, handle + ".js"), 1024 * 1024));
// Match the Worker's UTF-8 decoder for JSON. Fingerprint the original bytes separately.
const readJson = (path, limit) => read(path, limit).replace(/^\uFEFF/, "");
const readBake = file => readJson(file, globalThis.BL.characterBaked.LIMITS.bytes);
const manifestAt = repo => parseManifest(readJson(join(repo, "ooga.json"), MANIFEST_BYTES));
const castHelpers = () => sharedHelpers(readdirSync(cast).filter(f => f.endsWith(".js")).map(f => castSource(f.slice(0, -3))));

// Only fixed paths and handles checked against the cast can reach here.
// Write the manifest last so a partial export is never a usable checkout.
const stage = (out, manifest, files) => {
  const text = json(manifest);
  if (Buffer.byteLength(text) > MANIFEST_BYTES) throw new Error("Manifest too large");
  parseManifest(text);
  mkdirSync(out);
  for (const [name, data] of files) {
    const path = join(out, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data, { flag: "wx" });
  }
  writeFileSync(join(out, "ooga.json"), text, { flag: "wx" });
};

const checkout = repo => {
  const manifest = manifestAt(repo);
  if (manifest.standard !== 2) throw new Error("Upgrade the repository to standard 2 first");
  return manifest;
};

// An existing body, even under a former handle or in an undeclared folder,
// belongs to the owner. Never supply a replacement from the island snapshot.
const matchesOwner = (login, handle) => {
  const names = [handle, login, globalThis.BL.contributorIdentities.formerOf(login)].filter(Boolean).map(h => h.toLowerCase());
  return h => names.includes(h.toLowerCase());
};
const addition = (repo, out, login, handle) => {
  outside(repo, out);
  const manifest = checkout(repo), taken = matchesOwner(login, handle);
  if (manifest.characters.some(taken))
    throw new Error("Preserve the existing character and compare the owner's version separately");
  for (const name of ["character", "characters"]) {
    const dir = join(repo, name), stat = lstatSync(dir, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw new Error("Expected a character directory");
    if (stat && readdirSync(dir).some(taken)) throw new Error("Preserve the existing character folder");
  }
  if (manifest.movements) {
    const moves = join(repo, "movements");
    if (!lstatSync(moves).isDirectory() || !globalThis.BL.characterMovements.valid(JSON.parse(read(join(moves, handle + ".json"), 2048))))
      throw new Error("Expected valid personal movements for " + handle);
  }
  return { ...manifest, characters: [...manifest.characters, handle] };
};

const hasAppearance = row => row.has_look_code || Object.keys(row.look).length;
const castRow = handle => {
  const row = rows.find(c => c.handle === handle);
  if (!row?.custom_character || !hasAppearance(row))
    throw new Error("No custom cast appearance to export for " + handle);
  return { ...row, source: sourceOf(castSource(handle)) };
};

const builderFor = (source, helpers = castHelpers()) => {
  const builder = personalSource(source, helpers);
  if (expandHelpers(builder, source) !== source) throw new Error("Shared helpers changed the reviewed source");
  return builder;
};

const png = url => Buffer.from(url.split(",")[1], "base64");

// A historical archive is independent of the editable builder and the
// freshly rendered portrait. No review flags, item rules or identity grants.
const legacyFiles = (handle, builder, archived) => {
  const files = [["voxel.js", builder]];
  const fit = fallbackPins.legacy[handle]?.fit;
  if (fit) files.push(["fit.json", json(fit)]);
  if (archived) files.push(["portrait.png", png(archived)]);
  return files;
};

// Older archives kept suit limbs, head shells and shoe soles inline. Accept
// only that exact earlier spelling, reconstructed from the reviewed builder.
const matchesFile = (path, actual, expected) => {
  if (actual.equals(Buffer.from(expected))) return true;
  if (path !== "legacy/voxel.js") return false;
  const keys = helperKeys(expected), prior = keys.filter(key => !/^(?:suitLimbs|headShell|shoeSole) /.test(key));
  return prior.length !== keys.length && actual.equals(Buffer.from(rebuildCast(expected, prior)));
};

export const exportCast = (login, handle, bake, out, repo, compared, portrait, archived) => {
  if (!LOGIN.test(login) || !LOGIN.test(handle)) throw new Error("Expected a GitHub login and cast handle");
  castRow(handle);
  const source = castSource(handle);
  const text = bake === "--fresh" ? compared : readBake(bake);
  const checked = checkCharacter(text, handle, login);
  const { made } = JSON.parse(checked.text);
  if (!made || made.source !== sourceOf(source) || Object.keys(made.worn).length)
    throw new Error("Use a fresh, unequipped bake of this exact cast file");
  if (checked.text !== compared) throw new Error("The supplied bake differs from the compared body");
  const path = characterPath(2, handle);
  const manifest = repo ? addition(repo, out, login, handle) : { standard: 2, characters: [handle] };
  const builder = builderFor(source);
  const files = [[path, checked.text], [join(dirname(path), "src", handle + ".js"), builder]];
  if (!Object.hasOwn(offlineSources, handle))
    for (const [file, bytes] of legacyFiles(handle, builder, archived)) files.push([join(dirname(path), "legacy", file), bytes]);
  if (portrait) files.push([join(dirname(path), "portrait.png"), png(portrait)]);
  stage(out, manifest, files);
};

// A login selects the cast entry. Only the Worker can verify the actual
// GitHub account and repository. Never infer an empty repo from a read error.
export const ownerCast = (login, repo) => {
  if (!LOGIN.test(login)) throw new Error("Expected a GitHub login");
  const owner = rows.find(c => (c.github_login || c.handle).toLowerCase() === login.toLowerCase());
  if (!owner) throw new Error("No reviewed cast entry for " + login);
  const row = castRow(owner.handle);
  if (!repo) return row;
  const manifest = manifestAt(repo);
  const names = manifest.characters.filter(matchesOwner(login, row.handle));
  if (names.length > 1) throw new Error("Resolve multiple current or former character entries first");
  if (!names.length) {
    if (manifest.characters.length) throw new Error("Check the owner. This manifest names a different character");
    return row;
  }
  const named = names[0], path = join(repo, characterPath(manifest.standard, named));
  for (const dir of [dirname(dirname(path)), dirname(path)])
    if (!lstatSync(dir).isDirectory()) throw new Error("Expected a character directory");
  const personal = checkCharacter(readBake(path), named, login).text;
  return { ...row, personal, named, standard: manifest.standard };
};

// Re-open the checkout after rendering. A previous handle keeps its own directory and current body.
const checkedParent = (login, repo, row, allowPinned = false) => {
  const { handle, named, source, personal, standard } = ownerCast(login, repo);
  if (!personal || handle !== row.handle || named !== row.named || source !== row.source || personal !== row.personal || standard !== row.standard)
    throw new Error("Expected the same declared character and checkout");
  if (!allowPinned && Object.hasOwn(offlineSources, handle)) throw new Error("Use the reviewed offline importer for " + handle);
  return dirname(characterPath(standard, named));
};

export const checkLegacy = (login, repo, row, archived, out) => {
  if (out) outside(repo, out);
  const { handle } = row, parent = checkedParent(login, repo, row), dir = join(repo, parent, "legacy");
  const builder = builderFor(castSource(handle)), files = legacyFiles(handle, builder, archived);
  if (out) {
    if (readdirSync(join(repo, parent)).some(name => name.toLowerCase() === "legacy"))
      throw new Error("Preserve the existing legacy folder and verify it separately");
    mkdirSync(out);
    const target = join(out, parent, "legacy");
    mkdirSync(target, { recursive: true });
    for (const [file, bytes] of files) writeFileSync(join(target, file), bytes, { flag: "wx" });
    return;
  }
  if (!lstatSync(dir).isDirectory()) throw new Error("Expected a legacy directory");
  if (readdirSync(dir).length !== files.length) throw new Error("Review the legacy file list for " + handle);
  const verified = new Map();
  for (const [file, bytes] of files) {
    const actual = read(join(dir, file), 1024 * 1024, null);
    if (!matchesFile("legacy/" + file, actual, bytes)) throw new Error("Review legacy/" + file + " for " + handle);
    verified.set(file, actual);
  }
  return verified;
};

// A partial checkout may have independent artwork or an unpublished builder.
// Check every path component, including case aliases, before offering additions.
const present = (dir, name) => {
  const matches = readdirSync(dir).filter(entry => entry.toLowerCase() === name.toLowerCase());
  if (matches.length && (matches.length !== 1 || matches[0] !== name)) throw new Error("Resolve spelling of " + name + " first");
  return matches.length ? lstatSync(join(dir, name)) : null;
};
// A folder move must carry the owner's files intact, even a builder or
// artwork the island knows nothing about. Hash only, with no followed links.
const folderStamp = dir => {
  const hash = createHash("sha256");
  let entries = 0, remaining = 32 * 1024 * 1024;
  const walk = (base, prefix, depth) => {
    const seen = new Set();
    for (const name of readdirSync(base).sort()) {
      if (++entries > 2048 || depth > 16) throw new Error("Review the character folder size before upgrading");
      const key = name.normalize().toLowerCase();
      if (seen.has(key) || key === ".git") throw new Error("Resolve conflicting character paths before upgrading");
      seen.add(key);
      const path = join(base, name), stat = lstatSync(path);
      if (stat.isDirectory()) walk(path, prefix + name + "/", depth + 1);
      else {
        const bytes = read(path, remaining, null);
        remaining -= bytes.length;
        hash.update(JSON.stringify([prefix + name, !!(stat.mode & 0o100), bytes.length]));
        hash.update(bytes);
      }
    }
  };
  walk(dir, "", 0);
  return hash.digest("hex");
};

// Read only the checkout. The local plan contains no player code or file
// contents and is never used to select paths in the verification pass.
export const upgrade = (login, repo, plan, verify = false) => {
  if (!LOGIN.test(login)) throw new Error("Expected a GitHub login");
  outside(repo, plan);
  if (!present(repo, "ooga.json")?.isFile()) throw new Error("Expected ooga.json");
  const manifest = manifestAt(repo);
  if (manifest.standard !== (verify ? 2 : 1)) throw new Error("Check the current repository standard");
  const [handle] = manifest.characters;
  if (manifest.characters.length > 1) throw new Error("Resolve multiple declared characters with the owner first");
  const record = { login: login.toLowerCase(), handle: handle ?? null };
  if (handle) {
    const from = verify ? "character" : "characters", to = verify ? "characters" : "character";
    const target = present(repo, to);
    if (target && (!target.isDirectory() || present(join(repo, to), handle)))
      throw new Error("Resolve conflicting character folders before upgrading");
    const parent = join(repo, from), dir = join(parent, handle);
    if (!present(repo, from)?.isDirectory() || !present(parent, handle)?.isDirectory() || !present(dir, "character.json")?.isFile())
      throw new Error("Expected the declared character folder and body");
    checkCharacter(readBake(join(dir, "character.json")), handle, login, true);
    record.files = folderStamp(dir);
  }
  const proposed = { standard: 2, characters: manifest.characters };
  if (verify) {
    if (Object.keys(manifest).length !== 2 || read(join(plan, "move.json"), MANIFEST_BYTES) !== json(record))
      throw new Error("The owner, declared folder, files or settings differ from the move plan");
    return "Standard 2 move verified. Check any external build paths before publishing.";
  }
  stage(plan, proposed, [["move.json", json(record)]]);
  return (handle ? "Move characters/" + handle + " to character/" + handle + " without editing any files. " : "") +
    "Review the proposed ooga.json and apply it with the move in one commit. Keep move.json local. Run verify-upgrade before publishing.";
};

const existingFile = (dir, path) => {
  const parts = path.split("/");
  if (parts.length === 2) {
    const folder = present(dir, parts[0]);
    if (!folder) return false;
    if (!folder.isDirectory()) throw new Error("Expected a directory for " + parts[0]);
    dir = join(dir, parts[0]);
  }
  const file = present(dir, parts.at(-1));
  if (file && !file.isFile()) throw new Error("Expected a regular file for " + path);
  return !!file;
};

const expectedFiles = (row, files) => {
  if (files.size !== row.migration_files.length || row.migration_files.some(path => !files.has(path)))
    throw new Error("Archive requirements changed. Rebuild Worker data and the game first.");
  return files;
};
const migrationFiles = (row, builder, archived, portrait) => {
  const files = new Map([["portrait.png", png(portrait)]]);
  for (const [name, bytes] of legacyFiles(row.handle, builder, archived)) files.set("legacy/" + name, bytes);
  return expectedFiles(row, files);
};

// Existing bodies are never staged. Their own rendered portrait is the candidate.
// Only an exact fresh export can use the island builder as its editable source.
export const completion = (login, repo, row, text, archived, portrait) => {
  const parent = checkedParent(login, repo, row), dir = join(repo, parent);
  const builder = builderFor(castSource(row.handle)), source = "src/" + row.named + ".js";
  const files = migrationFiles(row, builder, archived, portrait);
  const additions = [], notes = [];
  if (existingFile(dir, source)) notes.push("Keep your existing " + source + ". Check your authoring workflow separately.");
  else if (row.personal === text && row.handle === row.named) files.set(source, builder);
  else notes.push("Missing " + source + ". The island source is a reference only. Locate your original builder or reconcile your edits with the owner.");
  for (const [path, bytes] of files) {
    if (!existingFile(dir, path)) {
      additions.push([join(parent, path), bytes]);
      notes.push("Proposed addition to " + path);
    } else if (path.startsWith("legacy/")) {
      const same = matchesFile(path, read(join(dir, path), 1024 * 1024, null), bytes);
      notes.push((same ? "Verified " : "Review separately. Your file differs at ") + path);
    } else notes.push("Keep your existing " + path);
  }
  return { additions, notes };
};

// Reproduce a reviewed historical fallback in an empty staging directory.
// Never use today's editable source, body or portrait to repair the archive.
export const stageArchive = (login, repo, row, archived, origin, out) => {
  outside(repo, out);
  const { handle } = row;
  if (row.standard !== 2) throw new Error("Upgrade the repository to standard 2 first");
  const provenance = checkArchiveOrigin(handle, row.github_login || handle, origin);
  const files = checkLegacy(login, repo, row, archived);
  const raw = read(join(cast, handle + ".js"), 1024 * 1024);
  const expanded = expandHelpers(files.get("voxel.js").toString("utf8"), expandCast(raw));
  if (expanded !== expandCast(raw)) throw new Error("Archive does not reproduce " + handle);
  const pin = { ...provenance, folder: row.named, compact: helperKeys(raw), helpers: helperKeys(files.get("voxel.js").toString("utf8")),
    builder: digest(raw), expanded: digest(expanded), voxel: digest(files.get("voxel.js")),
    fit: digest(files.get("fit.json")), portrait: digest(files.get("portrait.png")), tile: archiveTile(handle) };
  if (!!pin.tile !== !!pin.portrait) throw new Error("Check the historical Chat tile for " + handle);
  const prior = fallbackPins.archives?.[handle];
  if (prior && (prior.ownerId !== pin.ownerId || prior.repositoryId !== pin.repositoryId))
    throw new Error("Archive owner or repository changed for " + handle);
  stageMirror(out, handle, files, pin);
};

const legacy = async (login, repo, out, origin) => {
  const row = ownerCast(login, repo);
  if (!row.personal) throw new Error("Use migrate for a new character");
  // Compare only the reviewed cast. A later personal design may legitimately
  // differ from this historical copy and is never a source for it.
  await compareCast([{ ...row, personal: undefined }], (handle, differences, text, result) => {
    if (!differences) throw new Error("Use the reviewed offline importer for " + handle);
    if (differences.length) throw new Error(handle + " needs review: " + differences.join(", "));
    if (origin) {
      stageArchive(login, repo, row, result.archived, JSON.parse(readJson(origin, 4096)), out);
      console.log(handle, "review archive and independently verify GitHub provenance in", out);
      return;
    }
    checkLegacy(login, repo, row, result.archived, out);
    console.log(handle, out ? "review the proposed legacy folder in " + out : "legacy files match the reviewed cast");
  });
};

// Compare a downloaded public list to the exact checked JSON, including
// the Worker's mapping of a former name onto the current cast handle.
const published = async ({ handle, personal }, list) => {
  if (!personal) throw new Error("No personal character declared for " + handle);
  const snapshot = JSON.parse(read(list, 1024 * 1024));
  const found = snapshot?.standard === 1 && Array.isArray(snapshot.characters)
    ? snapshot.characters.filter(c => c?.handle === handle) : [];
  if (found.length !== 1 || found[0].digest !== await digestOf(personal))
    throw new Error(handle + " is missing or differs in the supplied publication list");
  return handle + " body matches the supplied publication list";
};
export const verifyBody = async (login, repo, list) => published(ownerCast(login, repo), list);

const sourceMatches = (bytes, fallback, stamp) => {
  try {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return sourceOf(expandHelpers(source, fallback)) === stamp;
  } catch (error) {
    if (error instanceof HelperReferenceError || error.code === "ERR_ENCODING_INVALID_ENCODED_DATA") return false;
    throw error;
  }
};

// The owner supplies a candidate from their history. Never search other
// repositories, evaluate the file or infer a builder from a similar body.
export const recoverSource = async (login, repo, list, file, out, fresh) => {
  outside(repo, out);
  const row = ownerCast(login, repo);
  await published(row, list);
  if (row.standard !== 2) throw new Error("Upgrade the repository to standard 2 first");
  const live = JSON.parse(row.personal);
  let stamp = live.made?.source;
  if (!stamp) {
    // For an older publication the owner can supply an independent bake.
    // Only its provenance may differ. Never apply its stamp to the live file.
    if (!fresh) throw new Error("No published stamp. Supply a separate fresh bake from the original author.");
    const { made, ...body } = JSON.parse(checkCharacter(readBake(fresh), row.named, login).text);
    if (!made || Object.keys(made.worn).length || !isDeepStrictEqual(live, body))
      throw new Error("Expected the same body with only a fresh, unequipped source stamp");
    stamp = made.source;
  } else if (fresh) throw new Error("Use the published stamp without a second bake");
  const bytes = read(file, 1024 * 1024, null);
  if (!sourceMatches(bytes, castSource(row.handle), stamp))
    throw new Error("The source does not match the bake stamp. Keep looking in your own history.");
  const parent = checkedParent(login, repo, row, true), name = row.named + ".js";
  if (existingFile(join(repo, parent), "src/" + name)) throw new Error("Preserve your existing source");
  mkdirSync(out, { mode: 0o700 });
  const dir = join(out, parent, "src");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), bytes, { flag: "wx", mode: 0o600 });
  return (fresh ? "Only the separate bake has a stamp. The original source remains unverified." : "Source stamp matches.") +
    " Review " + join(parent, "src", name) + " locally before copying. Never run unfamiliar code.";
};

// Compare text and bytes only. A source stamp can detect a stale builder,
// but cannot certify what an owner's code would do if run.
export const verifyFiles = (login, repo, row, archived, portrait) => {
  const dir = join(repo, checkedParent(login, repo, row, true));
  const pin = fallbackPins.characters[row.handle], fallback = castSource(row.handle);
  const expected = pin ? expectedFiles(row, new Map([["portrait.png", pin.portrait], ["legacy/voxel.js", pin.voxel],
    ["legacy/fit.json", pin.crown], ["legacy/shell.json", pin.shell]]))
    : migrationFiles(row, builderFor(fallback), archived, portrait);
  const source = "src/" + row.named + ".js", checks = [];
  for (const path of [source, ...expected.keys()]) {
    if (!existingFile(dir, path)) {
      checks.push({ path, status: "missing" });
      continue;
    }
    const bytes = read(join(dir, path), 1024 * 1024, null);
    let same;
    if (path === source) same = sourceMatches(bytes, fallback, JSON.parse(row.personal).made?.source);
    else same = pin ? createHash("sha256").update(bytes).digest("hex") === expected.get(path)
      : matchesFile(path, bytes, expected.get(path));
    checks.push({ path, status: same ? "match" : "review" });
  }
  if (present(dir, "legacy")) {
    for (const file of readdirSync(join(dir, "legacy")))
      if (!expected.has("legacy/" + file)) throw new Error("Review unexpected files in legacy/");
  }
  return checks;
};

// Explicit local inputs only. A public listing by itself cannot prove
// anything about optional files. Never compare against a different body.
export const auditCheckout = (root, row, archived, portrait) => {
  const login = row.github_login || row.handle;
  const dir = present(root, login);
  if (!dir) return { status: "not supplied" };
  if (!dir.isDirectory()) throw new Error("Expected a checkout directory for " + login);
  const repo = join(root, login), owner = ownerCast(login, repo);
  if (!owner.personal || owner.personal !== row.personal) return { status: "check publication" };
  const checks = verifyFiles(login, repo, owner, archived, portrait);
  const missing = checks.filter(c => c.status === "missing").map(c => c.path);
  const review = checks.filter(c => c.status === "review").map(c => c.path);
  const status = owner.standard === 1 ? "upgrade layout" : review.length ? "review files" : missing.length ? "optional files" : "files match";
  return { status, standard: owner.standard, named: owner.named, missing, review };
};

// Keep each handoff self-contained. Never copy a checkout, offer an
// editable builder or substitute an island portrait for a published one.
export const ownerPackage = (root, out, { row, record, archived, portrait, candidate, published }) => {
  const { handle, checkout } = record, login = row.github_login || handle;
  const repo = join(root, login), dest = join(out, handle);
  outside(root, dest);
  if (!checkout?.standard || !isDeepStrictEqual(checkout, auditCheckout(root, row, archived, portrait)))
    throw new Error("Recheck the current publication and checkout for " + handle);
  const notes = ["## Private review", ""];
  mkdirSync(dest, { mode: 0o700 });
  const write = (path, data) => writeFileSync(join(dest, path), data, { flag: "wx", mode: 0o600 });
  write(handle + "-" + record.kind + ".png", png(candidate));
  write(handle + "-published.png", png(published));
  if (checkout.review.length || row.offline) {
    notes.push("Review only. No additions or layout changes prepared. Preserve the existing files.");
    if (checkout.review.includes("portrait.png"))
      notes.push("", "Compare the portrait in your checkout with the published sheet above. Keep your drawing unless you choose to update it.");
    if (checkout.standard === 1) notes.push("", "Resolve the differences before planning a move to standard 2.");
  } else {
    if (checkout.standard === 1) {
      const move = upgrade(login, repo, join(dest, "move"));
      notes.push("Start with the plan in `move/`. " + move, "",
        "Check external build paths and verify the move before considering additions.", "",
        "```sh", 'node scripts/personal-ooga.mjs verify-upgrade ' + login + ' "$checkout" "$package/move"', "```", "");
    }
    const files = migrationFiles(row, builderFor(castSource(handle)), archived, portrait);
    const parent = dirname(characterPath(2, checkout.named));
    for (const [name, bytes] of files) {
      if (!checkout.missing.includes(name)) continue;
      const path = join("additions", parent, name);
      mkdirSync(join(dest, dirname(path)), { recursive: true });
      write(path, bytes);
      notes.push("- Proposed `" + path + "`");
    }
    if (checkout.missing.some(name => files.has(name)))
      notes.push("", "Check alternate locations first. Copy only approved missing files from `additions/` to the same paths under your checkout.",
        "Never overwrite a file. Rebuild the package if anything changed.");
  }
  write("README.md", ownerGuide(row, record, notes));
};

// The live body, historical backup and editable files have different
// references. Never mark a backup verified from a publication alone.
export const migrationReview = (handle, standard, checks) => {
  const archive = checks.filter(c => c.path.startsWith("legacy/"));
  const portrait = !Object.hasOwn(fallbackPins.characters, handle) || checks.some(c => c.path === "portrait.png" && c.status === "match");
  const backup = portrait && archive.some(c => c.path === "legacy/voxel.js") && archive.every(c => c.status === "match");
  const complete = standard === 2 && backup && checks.every(c => c.status === "match");
  return { backup, complete };
};

const offlineBody = async handle => {
  const text = readBake(join(cast, "..", "characters-baked", handle + ".json"));
  if (await digestOf(JSON.stringify(JSON.parse(text))) !== fallbackPins.characters[handle]?.digest)
    throw new Error("Offline body differs from the reviewed digest for " + handle);
  return text;
};

// Only compare known paths from the fresh check. An older report is a
// private progress note, never a source of files or a verification input.
export const migrationProgress = (row, checks, prior) => {
  const results = new Map(), changes = [];
  const folder = standard => dirname(characterPath(standard, row.named));
  if (prior !== undefined) {
    if (prior?.handle !== row.handle || ![1, 2].includes(prior.standard) || prior.folder !== folder(prior.standard)
      || !Array.isArray(prior.checks) || typeof prior.publication !== "string" || !/^[a-f0-9]{64}$/.test(prior.publication))
      throw new Error("Expected a previous report for this character and declared name");
    for (const c of prior.checks) {
      if (typeof c?.path !== "string" || results.has(c.path) || !["match", "missing", "review"].includes(c.status))
        throw new Error("Invalid previous migration checks");
      results.set(c.path, c.status);
    }
    if (prior.standard !== row.standard) changes.push("Layout moved to standard " + row.standard);
    for (const { path, status } of checks) {
      const before = results.get(path);
      if (before !== status) changes.push(path + " · " + (before || "new check") + " → " + status);
    }
  }
  const matched = checks.filter(c => c.status === "match").length;
  return { matched, total: checks.length, changes };
};

const verifyMigration = async (login, repo, list, out, previous) => {
  if (out) outside(repo, out);
  const row = ownerCast(login, repo);
  console.log(await published(row, list));
  const report = (archived, portrait, candidate, publication) => {
    const checks = verifyFiles(login, repo, row, archived, portrait);
    const { backup, complete } = migrationReview(row.handle, row.standard, checks);
    const folder = dirname(characterPath(row.standard, row.named));
    const prior = previous ? JSON.parse(read(previous, 1024 * 1024)) : undefined;
    const progress = migrationProgress(row, checks, prior);
    console.log(folder);
    console.log(progress.matched + "/" + progress.total + " files match · standard " + row.standard);
    for (const { path, status } of checks) console.log(status, path);
    if (out) {
      const lines = ["# " + row.handle + " migration", "", "The body matches the supplied publication list.",
        backup ? "The historical backup matches OBL." : "The historical backup needs review.",
        complete ? "All checked files and the layout match." : "There are steps left to review.", "",
        "![Bundled above, published below](comparison.png)", "",
        "Compare the bundled look above with your publication below. A later design may differ intentionally.",
        publication.differences.length ? "Review the changed samples in report.json." : "The sampled views and poses match.", ""];
      lines.push("## Your progress", "", progress.matched + " of " + progress.total + " files match. Repository standard " + row.standard + ".", "");
      if (prior) {
        if (prior.publication !== publication.digest) lines.push("The published body changed since your last report. Review the current comparison.", "");
        lines.push(...(progress.changes.length ? progress.changes.map(item => "- " + item) : ["No layout or file status changes."]), "");
      }
      const tool = "node scripts/personal-ooga.mjs ";
      const missing = checks.filter(c => c.status === "missing");
      if (row.standard === 1) lines.push("Upgrade the layout before adding files. Preserve the existing folder contents.", "",
        "~~~sh", tool + "upgrade " + login + ' "$checkout" untracked/move', "# After reviewing and applying the move",
        tool + "verify-upgrade " + login + ' "$checkout" untracked/move', "~~~", "");
      else if (!complete && Object.hasOwn(offlineSources, row.handle))
        lines.push("Recover your original files from the reviewed checkout. Keep the offline pins unchanged.", "");
      else if (!complete) {
        if (checks.some(c => c.status === "review")) lines.push("Review your existing edits first. A different portrait or builder may be intentional.", "");
        if (missing.some(c => c.path.startsWith("src/"))) {
          const stamped = !!JSON.parse(row.personal).made;
          if (!stamped) lines.push("No published source stamp. Set `fresh` to a separate stamped export supplied by the owner. Keep the original live file.", "");
          lines.push("To check an original builder from your history, set `source` to its path and `list` to the fresh publication list.", "",
            "~~~sh", tool + "recover-source " + login + ' "$checkout" "$list" "$source" untracked/recovered' + (stamped ? "" : ' "$fresh"'), "~~~", "");
        }
        const fresh = publication.digest === candidate.digest && row.handle === row.named;
        if (missing.some(c => fresh || !c.path.startsWith("src/"))) lines.push(
          "Review only missing additions. Keep all current files and use a new output folder.", "",
          "~~~sh", tool + "complete " + login + ' "$checkout" untracked/additions', "~~~", "");
      }
      const comparePortrait = !row.offline && checks.some(c => c.path === "portrait.png" && c.status === "review");
      if (comparePortrait) lines.push("Compare your portrait with this rendering of the published body. Keep intentional differences.", "",
        "![Published portrait](published-portrait.png)", "");
      for (const { path, status } of checks) {
        const action = status === "match" ? "Matches" : status === "review" ? "Keep and review your version"
          : path.startsWith("src/") ? "Find the original editable source in your history" : "Check your history for this missing backup";
        lines.push("- " + action + " — `" + folder + "/" + path + "`");
      }
      lines.push("", "Keep this report local. It does not establish ownership or approve any changes.", "");
      mkdirSync(out, { mode: 0o700 });
      const save = (name, body) => writeFileSync(join(out, name), body, { flag: "wx", mode: 0o600 });
      save("comparison.png", png(publication.sheet));
      if (comparePortrait) save("published-portrait.png", png(portrait));
      save("report.json", json({ handle: row.handle, folder, standard: row.standard, publication: publication.digest,
        fallback: candidate.digest, differences: publication.differences, backup, complete, checks, progress }));
      save("README.md", lines.join("\n"));
      console.log(join(out, "README.md"));
      if (!complete) process.exitCode = 1;
    }
    if (checks.some(check => check.status !== "match")) {
      console.log("Keep existing files. Check other source locations, custom artwork and unpublished edits with the owner.");
      process.exitCode = 1;
    }
  };
  if (Object.hasOwn(fallbackPins.characters, row.handle)) {
    if (!out) return report();
    row.offline = await offlineBody(row.handle);
  }
  await compareCast([row], (handle, differences, text, result, existing) => {
    if (!existing || differences.length) throw new Error(handle + " needs a fresh cast comparison");
    report(result.archived, existing.portrait, result, existing);
  });
};

const migrate = async (login, target, out, complete = false) => {
  if (!target || !out) throw new Error("Specify --new or a checkout and a new output directory");
  const repo = target === "--new" ? null : target;
  if (repo) outside(repo, out);
  const row = ownerCast(login, repo);
  if (complete && !row.personal) throw new Error("Use migrate for a new character");
  if (complete && Object.hasOwn(offlineSources, row.handle)) throw new Error("Use the reviewed offline importer for " + row.handle);
  await compareCast([row], (handle, differences, text, result, existing) => {
    if (!differences) throw new Error(handle + " already has an offline bake");
    if (!result) throw new Error(handle + " needs review: " + differences.join(", "));
    if (complete && !existing) throw new Error("No comparison of the owner's body");
    const ready = !existing && !differences.length;
    const write = (name, data) => writeFileSync(join(out, name), data, { flag: "wx" });
    const sheet = (file, sample) => {
      write(file, png(sample.sheet));
      return [
        "![Cast above, comparison below](" + file + ")",
        sample.differences.length ? "Review these differences\n\n- " + sample.differences.join("\n- ") : "All sampled images, poses, equipment checks and voice matched.",
        "Body digest `" + sample.digest + "`."
      ];
    };
    const plan = complete && !differences.length && existing
      ? completion(login, repo, row, text, result.archived, existing.portrait) : null;
    mkdirSync(out);
    const notes = [
      "# " + handle + " · migration for @" + login,
      "The top row is the reviewed island character. Compare the portrait, standing, walking, sitting, aiming and reloading below it.",
      "## Fresh export", ...sheet("export.png", result)
    ];
    if (existing) {
      notes.push("## Your checkout · " + row.named, ...sheet("checkout.png", existing),
        existing.digest === result.digest ? "The bodies are identical." : "The body data differs. Keep your edits even if the pictures match.",
        "No replacement prepared. Keep your current files. The island builder in reference is for comparison only.");
      const source = castSource(handle);
      if (sourceOf(source) !== row.source) throw new Error("The cast changed during comparison");
      mkdirSync(join(out, "reference"));
      write(join("reference", handle + ".js"), builderFor(source));
      write(join("reference", "portrait.png"), png(result.portrait));
      if (plan) {
        notes.push("## Your files", plan.notes.map(note => "- " + note).join("\n"));
        for (const [path, bytes] of plan.additions) {
          mkdirSync(join(out, "additions", dirname(path)), { recursive: true });
          write(join("additions", path), bytes);
        }
        notes.push(plan.additions.length
          ? "Check alternate locations and any edits first. Review only the files under additions. Regenerate if your checkout changes. Never overwrite a file. Ask before publishing."
          : "No files staged. Keep your existing files.");
        notes.push("Verify the offline archive with verify-legacy. Independently check the live body with verify and a current publication list.");
      }
    } else if (ready) {
      notes.push("## Before publishing", repo
        ? "Check your repository and default branch. If your checkout changed, regenerate this comparison. Review the manifest diff and add only the files from publish. Preserve every other file."
        : "Confirm you have no existing or linked repository or unpublished edits. Only for a new repository, use the contents of publish at the root of " + login + "/ooga on rock.",
        "Keep legacy separate from the editable builder. It records the reviewed fallback and any archived Chat tile. These files do not change live equipment permissions.",
        "Keep this report and the previews local. Save your prior revision. Only publish if you approve the result. A public default branch can go live automatically.",
        "After sync compare the public body digest for " + handle + " with the fresh export. To undo, revert the migration or remove just this newly added handle from the manifest and check sync again.");
    } else notes.push("Stop and review the differences. No files prepared for publication.");
    notes.push("Samples cover the body only. Check personal outfits, movement clips, pets and any other custom actions separately. See docs/character-repos.md in OBL.");
    if (ready) exportCast(login, handle, "--fresh", join(out, "publish"), repo, text, result.portrait, result.archived);
    if (existing && !complete && !differences.length) notes.push("Use complete to review missing files without replacing your body or portrait.");
    write("README.md", notes.join("\n\n") + "\n");
    const differs = differences.length || existing?.differences.length;
    if (differs) process.exitCode = 1;
    console.log(handle, differs ? "review differences" : existing ? "preserved existing character" : "prepared for review", join(out, "README.md"));
  });
};

// A snapshot is optional. Read only bodies named by a matching cast row,
// with the same owner, former-name and size checks as an individual export.
export const auditRows = async dir => {
  const published = new Map(), helpers = castHelpers(), selected = [];
  if (dir) {
    const snapshot = JSON.parse(read(join(dir, "published.json"), 1024 * 1024));
    if (snapshot?.standard !== 1 || !Array.isArray(snapshot.characters)) throw new Error("Expected a publication list");
    for (const item of snapshot.characters) {
      if (typeof item?.handle !== "string" || !LOGIN.test(item.handle) || typeof item.digest !== "string"
        || !/^[a-f0-9]{64}$/.test(item.digest) || published.has(item.handle.toLowerCase()))
        throw new Error("Invalid or duplicate publication");
      published.set(item.handle.toLowerCase(), item);
    }
  }
  for (const entry of rows) {
    if (!entry.custom_character || !hasAppearance(entry)) continue;
    const { handle } = entry, row = castRow(handle), login = row.github_login || handle;
    const builder = builderFor(castSource(handle), helpers);
    row.helpers = helperKeys(builder).map(key => key.split(" ")[0]);
    if (Object.hasOwn(fallbackPins.characters, handle)) row.offline = await offlineBody(handle);
    const item = published.get(handle.toLowerCase());
    if (item) {
      const body = readBake(join(dir, item.digest + ".json"));
      const named = JSON.parse(body)?.character?.handle;
      if (item.handle !== handle || typeof named !== "string" || (named !== handle && named !== globalThis.BL.contributorIdentities.formerOf(login)))
        throw new Error("Unexpected publication name for " + handle);
      row.personal = checkCharacter(body, named, login).text;
      if (await digestOf(row.personal) !== item.digest) throw new Error("Publication digest mismatch for " + handle);
    }
    selected.push(row);
  }
  return selected;
};

// Keep overrides and effective settings from the same bounded read.
// A checkout cannot tell us who holds a door or which layout is active.
const artwork = path => {
  const { MAX_ART, publication } = globalThis.BL.roomData;
  const bytes = read(path, MAX_ART, null);
  const art = JSON.stringify(publication(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  return { bytes, art };
};
const attach = (slot, asset) => {
  slot.art = asset.art;
  slot.base.interior = digest(asset.art);
};
const readDesigns = repo => {
  const text = read(join(repo, MAIN_ROOM_PATH), MAIN_ROOM_BYTES);
  const designs = parseDesigns(text, true), assets = new Map();
  for (const slot of designs.alternatives) if (slot.file) {
    const path = "main-room/" + slot.file;
    if (!existingFile(repo, path)) throw new Error("Missing " + path);
    const asset = artwork(join(repo, path));
    assets.set(slot.file, asset);
    attach(slot, asset);
  }
  return { designs, file: JSON.parse(text), assets };
};
export const roomSource = repo => {
  const manifest = checkout(repo);
  if (!manifest.mainRoom) throw new Error("No mainRoom declared in ooga.json");
  if (!existingFile(repo, MAIN_ROOM_PATH)) throw new Error("Missing " + MAIN_ROOM_PATH);
  return { manifest, ...readDesigns(repo) };
};
export const verifyRoom = repo => roomSource(repo).designs;

// Keep the exact artwork bytes in the overlay. Only the canonical digest
// belongs in a resolved design. Neither goes into the owner's room.json.
const stageDesigns = (out, manifest, input, assets, designs = parseDesigns(input, true)) => {
  const files = [[MAIN_ROOM_PATH, input]];
  for (const slot of designs.alternatives) if (slot.file) {
    const asset = assets.get(slot.file);
    attach(slot, asset);
    files.push(["main-room/" + slot.file, asset.bytes]);
  }
  stage(out, { ...manifest, mainRoom: true }, files);
  return designs;
};
const roomText = file => {
  const pretty = json(file);
  return Buffer.byteLength(pretty) <= MAIN_ROOM_BYTES ? pretty : JSON.stringify(file);
};
export const stageRoom = (repo, layout, out) => {
  const manifest = checkout(repo);
  const input = read(layout, MAIN_ROOM_BYTES);
  const designs = parseDesigns(input, true);
  outside(repo, out);
  const assets = new Map();
  for (const slot of designs.alternatives) if (slot.file)
    assets.set(slot.file, artwork(join(dirname(layout), slot.file)));
  return stageDesigns(out, manifest, input, assets, designs);
};

// A proposal for an established Home only. Never replace an existing
// variation or an owner's unreferenced file during an import.
export const addInterior = (repo, name, path, out) => {
  outside(repo, out);
  const { manifest, file, assets } = roomSource(repo);
  const interior = ART_FILES.find(file => !assets.has(file));
  if (!interior || file.layouts?.length === 2) throw new Error("Review the existing interiors and layouts before adding another");
  const art = artwork(path), target = "main-room/" + interior;
  if (existingFile(repo, target) && !art.bytes.equals(read(join(repo, target), globalThis.BL.roomData.MAX_ART, null)))
    throw new Error("Review the existing " + target + " before replacing it");
  (file.layouts ||= []).push({ name, interior });
  assets.set(interior, art);
  return stageDesigns(out, manifest, roomText(file), assets);
};

// Edit only the owner's declared overrides. Resolved layouts include inherited
// properties, and saving those would silently stop future changes to Home.
export const designRoom = (repo, room, out, ...options) => {
  if (!out) throw new Error("Expected room-design <checkout | --new> <door> <new-dir> [key=value ...]");
  const fresh = repo === "--new";
  const manifest = fresh ? { standard: 2, characters: [] } : checkout(repo);
  let file = { format: 1, room }, assets;
  if (!fresh) {
    outside(repo, out);
    if (existingFile(repo, MAIN_ROOM_PATH)) {
      if (!manifest.mainRoom) throw new Error("Review the undeclared room file before editing");
      const source = readDesigns(repo);
      if (source.designs.primary.room !== room)
        throw new Error("Door differs. Confirm any move in My Room and review the file before editing");
      file = source.file;
      assets = source.assets;
    } else if (manifest.mainRoom) throw new Error("Missing " + MAIN_ROOM_PATH);
  }
  const changes = {};
  for (const option of options) {
    const pair = /^(layout|palette|lighting|furniture|art|rug|welcome|shelf|study)=(.+)$/.exec(option);
    if (!pair || Object.hasOwn(changes, pair[1])) throw new Error("Use each supported room setting once as key=value");
    const [, key, value] = pair;
    if (key === "study" && value !== "true" && value !== "false") throw new Error("Use study=true or study=false");
    changes[key] = key === "shelf" ? value.split(",") : key === "study" ? value === "true" : value;
  }
  const { layout = "Home", ...settings } = changes;
  let target = file;
  if (layout !== "Home") {
    const layouts = file.layouts ||= [];
    target = layouts.find(slot => slot.name === layout);
    if (!target) {
      target = { name: layout };
      layouts.push(target);
    }
  }
  // A claim alone stays empty. Supply a complete preset on its first decor edit.
  if (!file.palette && !target.palette && Object.keys(settings).length)
    Object.assign(target, { palette: "cedar", lighting: "amber", furniture: "writing-desk", art: "none",
      rug: "diamond", shelf: ["none", "none", "none"], welcome: "Welcome" });
  Object.assign(target, settings);
  return stageDesigns(out, manifest, roomText(file), assets);
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  if (command === "room" || command === "room-design" || command === "room-interior") {
    if (command === "room-interior" && args.length !== 4) throw new Error("Expected room-interior <checkout> <name> <room-data.json> <new-dir>");
    if (command === "room" && args.length !== 1 && args.length !== 3) throw new Error("Expected room <checkout> [<layout.json> <new-dir>]");
    const { primary, alternatives } = command === "room-interior" ? addInterior(...args) : command === "room-design" ? designRoom(...args) :
      args.length === 1 ? verifyRoom(args[0]) : stageRoom(...args);
    console.log(JSON.stringify({ room: primary.room, layouts: ["Home", ...alternatives.map(slot => slot.name)] }));
    if (alternatives.some(slot => slot.art)) console.log("Check that the island supports these artwork files before publishing.");
    console.log("Local file check only. Confirm the current door and active design on the island.");
  }
  else if ((command === "upgrade" || command === "verify-upgrade") && args.length === 3)
    console.log(upgrade(...args, command === "verify-upgrade"));
  else if (command === "migrate" && args.length === 3) await migrate(...args);
  else if (command === "complete" && args.length === 3) await migrate(...args, true);
  else if (command === "archive" && args.length === 4 && args.every(Boolean)) await legacy(...args);
  else if ((command === "legacy" && args.length === 3 && args[2]) || (command === "verify-legacy" && args.length === 2))
    await legacy(...args);
  else if (command === "recover-source" && (args.length === 5 || args.length === 6) && args.every(Boolean)) console.log(await recoverSource(...args));
  else if (command === "verify" && args.length === 3) console.log(await verifyBody(...args));
  else if (command === "verify-migration" && args.length >= 3 && args.length <= 5 && args.every(Boolean)) await verifyMigration(...args);
  else if (command === "audit") {
    const packages = args.at(-1) === "--packages";
    if (packages) args.pop();
    if (args.length < 1 || args.length > 3 || packages && args.length !== 3 || args.some(a => !a || a === "--packages"))
      throw new Error("Expected audit <new-dir> [snapshot-dir [checkouts-dir [--packages]]]");
    const [out, snapshot, root] = args;
    if (root) outside(root, out);
    await auditCast(await auditRows(snapshot), out, !!snapshot, root && auditCheckout.bind(null, root),
      packages && ownerPackage.bind(null, root));
  }
  else if (command === "check" && args.length) {
    const all = args.length === 1 && args[0] === "--all";
    const selected = all ? [] : [...new Set(args)].map(castRow);
    if (all) for (const row of rows) {
      if (!row.custom_character) continue;
      if (hasAppearance(row)) selected.push(castRow(row.handle));
      else console.log(row.handle, "skip identity only");
    }
    await compareCast(selected, (handle, differences) => {
      if (!differences) {
        console.log(handle, "skip existing offline bake");
        if (!all) process.exitCode = 1;
        return;
      }
      console.log(handle, differences.length ? "review " + differences.join(", ") : "matches");
      if (differences.length) process.exitCode = 1;
    });
  } else if ((command === "export" && args.length === 4) || (command === "add" && args.length === 5 && args[3])) {
    const [login, handle, bake] = args;
    // A previously staged copy may already use coordinate tables. The
    // input selects only the encoding. Recheck the entire file at export.
    const exact = bake === "--fresh" || JSON.parse(checkCharacter(readBake(bake), handle, login).text)
      .geometries.some(mesh => mesh.coordinates !== undefined);
    await compareCast([castRow(handle)], (name, differences, text, result) => {
      if (!differences) throw new Error(name + " already has an offline bake");
      if (differences.length) throw new Error(name + " needs review: " + differences.join(", "));
      exportCast(login, handle, bake, args.at(-1), command === "add" ? args[3] : null, text, result.portrait, result.archived);
    }, exact);
  } else throw new Error("Expected archive <login> <checkout> <new-dir> <origin.json>, upgrade <login> <checkout> <new-plan>, verify-upgrade <login> <checkout> <plan>, complete <login> <checkout> <new-dir>, legacy <login> <checkout> <new-dir>, verify-legacy <login> <checkout>, audit <new-dir> [snapshot-dir [checkouts-dir [--packages]]], migrate <login> <--new | checkout> <new-dir>, recover-source <login> <checkout> <published.json> <source.js> <new-dir> [fresh.json], verify <login> <checkout> <published.json>, check <handle ... | --all>, export <login> <handle> <--fresh | bake.json> <new-dir>, add <login> <handle> <--fresh | bake.json> <checkout> <new-dir>, verify-migration <login> <checkout> <published.json> [new-dir [previous-report.json]], room <checkout> [<layout.json> <new-dir>], room-interior <checkout> <name> <room-data.json> <new-dir> or room-design <checkout | --new> <door> <new-dir> [key=value ...]");
}
