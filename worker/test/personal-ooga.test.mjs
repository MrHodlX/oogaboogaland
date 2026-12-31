// Offline only. A source stamp detects stale local inputs, never ownership.
import { test } from "node:test";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditCheckout, auditRows, checkLegacy, completion, exportCast, migrationProgress, migrationReview, ownerCast, ownerPackage, recoverSource, stageArchive, stageRoom, upgrade, verifyBody, verifyFiles } from "../../scripts/personal-ooga.mjs";
import { restoreArchive } from "../../scripts/character-archive.mjs";
import { verifyFallbacks } from "../../scripts/character-fallbacks.mjs";
import { digestOf } from "../src/character-repos.js";
import { sourceOf } from "../../scripts/character-bake.mjs";
import { ownerGuide } from "../../scripts/character-audit.mjs";
import { compareAudits } from "../../scripts/compare-cast-audits.mjs";
import { expandCast, expandHelpers, helperKeys, personalSource, rebuildCast, sharedHelpers } from "../../scripts/character-helpers.mjs";
import { parseMainRoom } from "../src/main-room.js";

const scratch = t => {
  const root = mkdtempSync(join(tmpdir(), "personal-ooga-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
};
const text = path => readFileSync(path, "utf8");

test("contract: cast comparisons distinguish publication updates from changed offline or same-body evidence", t => {
  const before = scratch(t), after = scratch(t), handle = "example";
  const body = { handle, differences: [], digest: "a".repeat(64), samples: "b".repeat(64) };
  const row = { handle, source: "c".repeat(64), kind: "fresh", artwork: "separate", helpers: [], references: [],
    differences: [], candidate: body, publication: { ...body }, status: "identical body" };
  const write = (dir, rows = [row]) => writeFileSync(join(dir, "audit.json"), JSON.stringify(rows));
  for (const dir of [before, after]) {
    write(dir);
    for (const label of ["fresh", "fresh-portrait", "chat", "published", "published-portrait"])
      writeFileSync(join(dir, handle + "-" + label + ".png"), label);
  }
  const compare = () => compareAudits(before, after, [handle]);
  assert.deepEqual(compare(), { cast: 1, images: 5, review: [], publications: [], maintenance: [] });
  const list = () => compareAudits(before, after, [handle], true).followUp;
  const check = { standard: 2, named: handle, missing: ["portrait.png", "legacy/voxel.js"], review: [], status: "optional files" };
  const checkout = patch => write(after, [{ ...row, checkout: { ...check, ...patch } }]);
  const owner = step => list().groups[step][0];
  assert.equal(owner("inspect checkout").guide, "example-review.md");
  write(before, [{ ...row, checkout: check }]);
  checkout({ missing: ["legacy/voxel.js"] });
  assert.deepEqual(owner("offer missing backups").files, [{ path: "portrait.png", from: "missing", to: "clear" }]);
  assert.equal(list().changed, 1);
  checkout({ missing: ["src/example.js"] });
  assert.equal(owner("locate original source").previous, "offer missing backups");
  checkout({ status: "upgrade layout", standard: 1 });
  assert.equal(owner("upgrade to standard 2").handle, handle);
  checkout({ status: "review files", missing: [], review: ["portrait.png"] });
  assert.deepEqual(owner("review existing files with owner").review, ["portrait.png"]);
  checkout({ status: "files match", missing: [] });
  assert.equal(owner("checked files match").handle, handle);
  checkout({ missing: ["../untrusted"] });
  assert.throws(list, /Invalid checkout/);
  checkout({ status: "files match" });
  assert.throws(list, /Inconsistent checkout/);
  write(after, [{ ...row, status: "unlisted", publication: null }]);
  assert.equal(owner("confirm intent with owner").publication, "no longer listed");
  assert.equal(list().listed, 0);
  write(after, [{ ...row, status: "unchecked", publication: null }]);
  assert.equal(owner("supply a public snapshot").publication, "no snapshot");
  assert.equal(list().unchecked, 1);
  write(before);
  write(after);
  writeFileSync(join(after, "example-published.png"), "new owner design");
  assert.deepEqual(compare().review[0].fields, ["sheet"]);
  assert.equal(list(), undefined);
  row.status = "review differences";
  row.publication.digest = "d".repeat(64);
  row.helpers.push("b");
  write(after);
  assert.deepEqual(compare().review, []);
  assert.deepEqual(compare().publications[0].images, ["sheet"]);
  assert.deepEqual(compare().maintenance[0].fields, ["helpers"]);
  body.samples = "e".repeat(64);
  write(after);
  writeFileSync(join(after, "example-chat.png"), "changed tile");
  assert.deepEqual(compare().review.map(r => r.reason), ["island", "offline Chat artwork"]);
  assert.equal(compareAudits(before, before, [handle, "missing"]).review[0].reason, "missing baseline");
  write(after, [row, row]);
  assert.throws(compare, /duplicate/);
  write(after, [{ ...row, handle: "../outside" }]);
  assert.throws(compare, /Invalid/);
  write(after);
  rmSync(join(after, "example-chat.png"));
  symlinkSync(join(before, "example-chat.png"), join(after, "example-chat.png"));
  assert.throws(compare, /regular file/);
});

test("contract: shared helpers stay in OBL and restore the exact authoring source for wardrobe fits", () => {
  const first = "  const CROWN = [1, 2];\n  const arms = k => k.arms;\n  const legs = k => k.boots;\n";
  const other = first.replace("k.boots", "k.feet");
  const shared = sharedHelpers([first, other]);
  const personal = personalSource(first, shared);
  assert.ok(!personal.includes("[1, 2]") && !personal.includes("k.arms") && personal.includes("k.boots"));
  assert.equal(expandHelpers(personal, first), first);
  assert.equal(expandHelpers(personal.replace("k.boots", "k.shoes"), first), first.replace("k.boots", "k.shoes"));
  assert.throws(() => expandHelpers(personal, first.replace("k.arms", "k.paws")), /changed OBL helper/);
  assert.throws(() => expandHelpers(personal + personal, first), /changed OBL helper/);

  const ref = "  // OBL helper b 993be0e9537ab419805ae65003777ac0afdd4325b6540b87ef3181885bccb0b2";
  const reviewed = expandCast(ref + "\n" + first);
  assert.equal(sourceOf(reviewed.split("\n")[0]), ref.split(" ").at(-1));
  assert.equal(expandHelpers(ref + "\n" + personal, reviewed), reviewed);
  assert.throws(() => expandHelpers(ref, first), /changed OBL helper/);
  assert.throws(() => expandCast(ref.slice(0, -1) + "0"), /changed OBL helper/);
  assert.throws(() => expandCast(ref + "\n" + ref), /changed OBL helper/);

  const library = text(new URL("../../scripts/character-parts.js", import.meta.url));
  const dress = library.split("  const dress = {\n")[1].split("\n  };")[0];
  const cast = "  BL.characters.add({\n    dress: {\n" + dress.replace("      tint:", "      skull(k) { return k.face; },\n      tint:") + "\n    }\n  });\n";
  const peer = cast.replace("k.face", "k.eyes");
  const compact = personalSource(cast, sharedHelpers([cast, peer]));
  const keys = helperKeys(compact);
  assert.deepEqual(keys.map(key => key.split(" ")[0]), ["gear", "club", "tint", "extras"]);
  assert.equal(expandCast(compact), cast);
  assert.equal(expandHelpers(compact.replace("k.face", "k.eyes"), peer), peer);
  assert.throws(() => expandHelpers(compact, peer.replace("k.loin =", "k.belt =")), /changed OBL helper/);
  assert.equal(rebuildCast(compact, keys), compact);
  assert.equal(rebuildCast(compact, []), cast);

  // Every reference generated for a personal archive must be recoverable
  // from OBL alone, even if both builders sharing a declaration are gone.
  const dir = new URL("../../src/characters/", import.meta.url);
  const originals = readdirSync(dir).filter(file => file.endsWith(".js")).map(file => text(new URL(file, dir)));
  const expanded = originals.map(expandCast), common = sharedHelpers(expanded);
  for (const [i, original] of originals.entries()) {
    const archive = personalSource(expanded[i], common);
    assert.equal(rebuildCast(archive, helperKeys(original)), original);
  }
});

test("regression: the shared suit preserves existing inline backups, custom sleeves and exact source stamps", t => {
  const data = JSON.parse(text(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url)));
  const picture = "data:image/png;base64,cGljdHVyZQ==";
  const keys = new Set();
  const suits = [
    ["stacktoshi", "fe895aef54409a67666d51b9aed03af099d44c7ef1ed1cdcf117663365956523"],
    ["jcarlasare2186", "31700474555975b42f9ac41d91a84eae2ce99b10d7e1ebd759ee88ed61b83b3d"]
  ].map(([handle, hash]) => ({
    handle, hash, original: expandCast(text(new URL("../../src/characters/" + handle + ".js", import.meta.url)))
  }));
  const shared = sharedHelpers(suits.map(suit => suit.original));
  for (const { handle, hash, original } of suits) {
    const repo = scratch(t), dir = join(repo, "character", handle);
    const file = join(dir, "legacy", "voxel.js");
    mkdirSync(join(dir, "legacy"), { recursive: true });
    data.character.github = data.character.handle = handle;
    writeFileSync(join(dir, "character.json"), JSON.stringify(data));
    writeFileSync(join(repo, "ooga.json"), JSON.stringify({ standard: 2, characters: [handle] }));
    const row = ownerCast(handle, repo);
    const archived = row.migration_files.includes("legacy/portrait.png") ? picture : null;
    if (archived) writeFileSync(join(dir, "legacy", "portrait.png"), "picture");
    const compact = personalSource(original, shared);
    assert.equal(expandCast(compact), original);
    assert.equal(createHash("sha256").update(original).digest("hex"), hash);
    const [key] = helperKeys(compact);
    assert.match(key, /^suitLimbs /);
    keys.add(key);
    const legacy = () => checkLegacy(handle, repo, row, archived);
    const inspect = () => verifyFiles(handle, repo, row, archived, picture).find(c => c.path === "legacy/voxel.js").status;
    for (const version of [original, compact]) {
      writeFileSync(file, version);
      assert.equal(legacy().get("voxel.js").toString(), version);
      assert.equal(inspect(), "match");
      assert.ok(completion(handle, repo, row, "", archived, picture).notes.includes("Verified legacy/voxel.js"));
    }
    writeFileSync(file, original.replace("trouserDk : trouser", "shoe : trouser"));
    assert.throws(legacy, /Review legacy/);
    assert.equal(inspect(), "review");
  }
  assert.equal(keys.size, 1);
});

test("contract: shared head shells and soles preserve exact inline backups and source stamps", t => {
  const data = JSON.parse(text(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url)));
  const picture = "data:image/png;base64,cGljdHVyZQ==";
  const references = new Set();
  for (const [handle, hash, part] of [
    ["2140data", "823c7a6ac902c770547dee11ae113744ee5eea718c5106890c8c2312bee7c64f", "headShell"],
    ["ibrihamturay-coder", "864d1c3d80aa49103ca18137207aaf3dbb320d797ad11294c7e3945391f3b605", "headShell"],
    ["LiranCohen", "2bc657db4bb1593430b5f9103472130c4441e5539dbb77b77469201c1639ff2a", "shoeSole"],
    ["midy-machete", "fa55c8a6e12c86f8c1b5808da5785f68a4fac4be4230f85dec53e04189bf69b9", "shoeSole"],
    ["SVRNSociety", "f81ea437e39a33f53e15a9506758cc5e4b9ad5f5d1b8099b357bc0a81999b5e7", "shoeSole"]
  ]) {
    const repo = scratch(t), dir = join(repo, "character", handle);
    mkdirSync(dir, { recursive: true });
    data.character.github = data.character.handle = handle;
    writeFileSync(join(dir, "character.json"), JSON.stringify(data));
    writeFileSync(join(repo, "ooga.json"), JSON.stringify({ standard: 2, characters: [handle] }));
    const row = ownerCast(handle, repo);
    const out = join(scratch(t), "archive");
    checkLegacy(handle, repo, row, picture, out);
    cpSync(join(out, "character", handle, "legacy"), join(dir, "legacy"), { recursive: true });
    const file = join(dir, "legacy", "voxel.js"), compact = text(file), keys = helperKeys(compact);
    const selected = keys.filter(key => key.startsWith(part + " "));
    assert.equal(selected.length, 1);
    references.add(selected[0]);
    const original = expandCast(compact);
    assert.equal(createHash("sha256").update(original).digest("hex"), hash);
    // Even if another builder repeats the entire leg, keep the upper local.
    if (part === "shoeSole")
      assert.deepEqual([...sharedHelpers([original, original])].filter(key => key.startsWith("shoeSole ")), selected);
    const prior = rebuildCast(compact, keys.filter(key => key !== selected[0]));
    assert.equal(expandHelpers(compact, original), expandCast(prior));
    for (const version of [compact, prior]) {
      writeFileSync(file, version);
      assert.equal(checkLegacy(handle, repo, row, picture).get("voxel.js").toString(), version);
    }
    writeFileSync(file, part === "headShell"
      ? prior.replace("v.set(5, 2, 6, C.shell)", "v.set(4, 2, 6, C.shell)")
      : prior.replace("v.fill(0, 3, 0, 0, 0, 5, sole)", "v.fill(0, 3, 0, 0, 0, 4, sole)"));
    assert.throws(() => checkLegacy(handle, repo, row, picture), /Review legacy/);
  }
  assert.equal(references.size, 2);
});

test("contract: a personal export requires a matching owner, source and empty destination", t => {
  const root = scratch(t), file = join(root, "bake.json"), out = join(root, "out");
  const handle = "w-s-bitcoin", source = text(new URL("../../src/characters/w-s-bitcoin.js", import.meta.url));
  const fixture = JSON.parse(text(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url)));
  fixture.made = { source: "0".repeat(64), worn: {} };
  writeFileSync(file, JSON.stringify(fixture));
  assert.throws(() => exportCast(handle, handle, file, out), /fresh/);
  assert.throws(() => exportCast("somebody-else", handle, file, out), /belongs/);
  assert.throws(() => exportCast(handle, "../outside", file, out), /handle/);
  assert.ok(!existsSync(out));
  fixture.made.source = sourceOf(source);
  const compared = JSON.stringify(fixture);
  writeFileSync(file, compared);
  assert.throws(() => exportCast(handle, handle, file, out, null, compared + " "), /compared body/);
  assert.ok(!existsSync(out));
  const portrait = readFileSync(new URL("../../src/ooga-chat/art/w-s-bitcoin.png", import.meta.url));
  exportCast(handle, handle, file, out, null, compared, "data:image/png;base64," + portrait.toString("base64"));
  assert.deepEqual(readFileSync(join(out, "character", handle, "portrait.png")), portrait);
  assert.deepEqual(JSON.parse(text(join(out, "ooga.json"))), { standard: 2, characters: [handle] });
  assert.equal(text(join(out, "character", handle, "character.json")), text(file));
  assert.equal(text(join(out, "character", handle, "src", handle + ".js")), source);
  const pins = verifyFiles(handle, out, ownerCast(handle, out));
  assert.deepEqual(migrationReview(handle, 2, pins), { backup: false, complete: false });
  const matches = pins.map(({ path }) => ({ path, status: "match" }));
  assert.deepEqual(migrationReview(handle, 1, matches), { backup: true, complete: false });
  assert.deepEqual(migrationReview(handle, 2, matches), { backup: true, complete: true });
  for (const status of ["missing", "review"]) {
    const changed = matches.map(c => c.path === "portrait.png" ? { ...c, status } : c);
    assert.deepEqual(migrationReview(handle, 2, changed), { backup: false, complete: false });
  }
  assert.deepEqual(pins.filter(c => c.status === "match").map(c => c.path), ["src/w-s-bitcoin.js", "portrait.png"]);
  assert.deepEqual(pins.filter(c => c.status === "missing").map(c => c.path), ["legacy/voxel.js", "legacy/fit.json", "legacy/shell.json"]);
  assert.throws(() => exportCast(handle, handle, file, out, null, compared), { code: "EEXIST" });

  const overlay = join(root, "overlay"), path = join(out, "ooga.json");
  const add = () => exportCast(handle, handle, file, overlay, out, compared);
  assert.throws(add, /existing character/);
  const original = { standard: 2, characters: ["another"], wardrobe: true, pets: true, mainRoom: true, movements: true };
  writeFileSync(path, JSON.stringify(original));
  assert.throws(add, /existing character/); // The undeclared source still belongs to the owner.
  const repo = join(root, "repo");
  mkdirSync(repo);
  writeFileSync(join(repo, "ooga.json"), JSON.stringify(original));
  const stage = () => exportCast(handle, handle, file, overlay, repo, compared);
  assert.throws(() => exportCast(handle, handle, file, join(repo, "nested"), repo, compared), /outside/);
  const linked = join(root, "linked");
  symlinkSync(repo, linked, "dir");
  assert.throws(() => exportCast(handle, handle, file, join(linked, "nested"), repo, compared), /outside/);
  mkdirSync(join(repo, "movements"));
  const moves = join(repo, "movements", handle + ".json");
  writeFileSync(moves, "{}");
  assert.throws(stage, /movements/);
  const clip = Array(4).fill([0, 0, 0, 0]);
  writeFileSync(moves, JSON.stringify({ format: 1, idleSeconds: 5, idle: clip, walk: clip, run: clip }));
  stage();
  assert.deepEqual(JSON.parse(text(join(overlay, "ooga.json"))), { ...original, characters: ["another", handle] });
  assert.equal(text(join(repo, "ooga.json")), JSON.stringify(original));
  assert.ok(!existsSync(join(repo, "character")));
  assert.ok(!existsSync(join(overlay, "movements")));

  const renamed = "Bitclank-Bill";
  fixture.character.handle = renamed;
  fixture.character.github = renamed;
  fixture.made.source = sourceOf(text(new URL("../../src/characters/Bitclank-Bill.js", import.meta.url)));
  const body = JSON.stringify(fixture);
  writeFileSync(file, body);
  writeFileSync(join(repo, "ooga.json"), JSON.stringify({ standard: 2, characters: ["bitcoin-bill"] }));
  assert.throws(() => exportCast(renamed, renamed, file, join(root, "new"), repo, body), /existing character/);
  writeFileSync(join(repo, "ooga.json"), '{"standard":2,"characters":[]}');
  mkdirSync(join(repo, "characters", "BITCOIN-BILL"), { recursive: true });
  assert.throws(() => exportCast(renamed, renamed, file, join(root, "new"), repo, body), /existing character/);
});

test("contract: stage only a missing source matching the published stamp, keeping the former folder and original bytes", async t => {
  const root = scratch(t), out = scratch(t), handle = "Bitclank-Bill", named = "Bitcoin-Bill";
  const dir = join(root, "character", named), source = join(out, "my-original.js"), list = join(out, "published.json");
  const data = JSON.parse(text(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url)));
  data.character.handle = data.character.github = named;
  const original = "throw new Error('never run');\r\n";
  data.made.source = sourceOf(original);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(root, "ooga.json"), JSON.stringify({ standard: 2, characters: [named] }));
  writeFileSync(join(dir, "character.json"), JSON.stringify(data));
  const digest = await digestOf(ownerCast(handle, root).personal);
  const declare = digest => writeFileSync(list, JSON.stringify({ standard: 1, characters: [{ handle, digest }] }));
  const check = dest => recoverSource(handle, root, list, source, dest);
  const staged = join(out, "recovered");
  declare("0".repeat(64));
  await assert.rejects(check(staged), /differs/);
  declare(digest);
  writeFileSync(source, "older version");
  await assert.rejects(check(staged), /stamp/);
  assert.ok(!existsSync(staged));
  writeFileSync(source, original);
  await assert.rejects(check(join(root, "bad")), /outside/);
  await check(staged);
  assert.equal(text(join(staged, "character", named, "src", named + ".js")), original);
  assert.ok(!existsSync(join(dir, "src")));
  await assert.rejects(check(staged), /EEXIST/);
  const fresh = join(out, "fresh.json"), current = join(dir, "character.json");
  writeFileSync(fresh, JSON.stringify(data));
  const recover = () => recoverSource(handle, root, list, source, join(out, "older"), fresh);
  await assert.rejects(recover(), /published stamp/);
  const { made, ...unstamped } = data;
  writeFileSync(current, JSON.stringify(unstamped));
  declare(await digestOf(ownerCast(handle, root).personal));
  await assert.rejects(check(join(out, "without")), /No published stamp/);
  writeFileSync(fresh, JSON.stringify({ ...data, character: { ...data.character, lastCommit: 1234 } }));
  await assert.rejects(recover(), /same body/);
  writeFileSync(fresh, JSON.stringify({ ...unstamped, made }));
  assert.match(await recover(), /remains unverified/);
  assert.equal(JSON.parse(text(current)).made, undefined);
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", named + ".js"), "unpublished");
  await assert.rejects(recover(), /existing source/);
  assert.equal(text(join(dir, "src", named + ".js")), "unpublished");
});

test("contract: a renamed owner's checked-out body must match the current handle and digest in the saved list", async t => {
  const root = scratch(t), handle = "Bitclank-Bill", former = "Bitcoin-Bill";
  const path = join(root, "ooga.json"), list = join(root, "published.json");
  const declare = (...characters) => writeFileSync(path, JSON.stringify({ standard: 1, characters }));
  const dir = join(root, "characters", former);
  mkdirSync(dir, { recursive: true });
  const data = JSON.parse(text(new URL("../../src/characters-baked/w-s-bitcoin.json", import.meta.url)));
  data.character.handle = former;
  data.character.github = former;
  const body = join(dir, "character.json"), original = JSON.stringify(data, null, 2);
  writeFileSync(body, original);
  declare(former);
  const row = ownerCast(handle.toLowerCase(), root);
  assert.equal(row.handle, handle);
  assert.equal(row.personal, JSON.stringify(data));
  // This former-name checkout has a different body. Archive the reviewed
  // cast and preserve the owner's actual builder, body and manifest.
  const out = scratch(t), target = join(out, "proposal");
  const picture = readFileSync(new URL("../../src/ooga-chat/art/w-s-bitcoin.png", import.meta.url));
  const archived = "data:image/png;base64," + picture.toString("base64");
  const legacy = dest => checkLegacy(handle, root, row, archived, dest);
  assert.throws(() => legacy(join(root, "nested")), /outside/);
  legacy(target);
  const folder = join(target, "characters", former, "legacy");
  assert.ok(!existsSync(join(target, "ooga.json")) && !existsSync(join(target, "characters", former, "character.json")));
  assert.equal(text(body), original);
  assert.deepEqual(readFileSync(join(folder, "portrait.png")), picture);
  const fit = JSON.parse(text(join(folder, "fit.json")));
  assert.deepEqual(Object.keys(fit), ["hat"]);
  assert.equal(fit.hat.except, "bitcoin-bill-mail-helm");
  const reviewed = text(new URL("../../src/characters/Bitclank-Bill.js", import.meta.url));
  assert.equal(expandHelpers(text(join(folder, "voxel.js")), reviewed), reviewed);
  const installed = join(dir, "legacy");
  assert.ok(!existsSync(installed));
  cpSync(folder, installed, { recursive: true });
  legacy();
  const ownerArt = "data:image/png;base64," + Buffer.from("owner portrait").toString("base64");
  const checks = verifyFiles(handle, root, row, archived, ownerArt);
  const prior = { handle, standard: 1, folder: "characters/" + former, publication: "a".repeat(64), checks };
  const next = checks.map(c => c.path === "portrait.png" ? { ...c, status: "match" } : c);
  const progress = migrationProgress({ ...row, standard: 2 }, next, prior);
  assert.deepEqual(progress.changes, ["Layout moved to standard 2", "portrait.png · missing → match"]);
  assert.equal(progress.matched, progress.total - 1);
  assert.deepEqual(migrationProgress(row, checks, prior).changes, []);
  for (const patch of [{ handle: former }, { folder: "characters/" + handle }, { checks: [...checks, checks[0]] }])
    assert.throws(() => migrationProgress(row, checks, { ...prior, ...patch }), /previous/);
  const fill = () => completion(handle, root, row, "different body", archived, ownerArt);
  assert.deepEqual(fill().additions, [[join("characters", former, "portrait.png"), Buffer.from("owner portrait")]]);
  assert.ok(fill().notes.some(n => n.includes("reference only")), "never propose a fallback as the owner's edited source");
  writeFileSync(join(dir, "portrait.png"), "my drawing");
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src", former + ".js"), "throw new Error('never load');");
  assert.deepEqual(fill().additions, []);
  const inspect = () => Object.fromEntries(verifyFiles(handle, root, row, archived, ownerArt).map(c => [c.path, c.status]));
  assert.deepEqual(inspect(), { "src/Bitcoin-Bill.js": "review", "portrait.png": "review", "legacy/voxel.js": "match",
    "legacy/fit.json": "match", "legacy/portrait.png": "match" });
  assert.deepEqual(migrationReview(handle, 2, verifyFiles(handle, root, row, archived, ownerArt)), { backup: true, complete: false });
  rmSync(join(installed, "fit.json"));
  writeFileSync(join(dir, "src", former + ".js"), "  // OBL helper arms stale");
  const stale = inspect();
  assert.equal(stale["src/Bitcoin-Bill.js"], "review");
  assert.equal(stale["legacy/fit.json"], "missing");
  assert.deepEqual(fill().additions, [[join("characters", former, "legacy/fit.json"), text(join(folder, "fit.json"))]]);
  assert.equal(text(join(dir, "portrait.png")), "my drawing");
  assert.equal(text(body), original);
  cpSync(join(folder, "fit.json"), join(installed, "fit.json"));
  assert.throws(() => legacy(join(out, "duplicate")), /existing legacy/);
  writeFileSync(join(installed, "fit.json"), JSON.stringify({ ...fit, reviewedBody: true }));
  assert.equal(inspect()["legacy/fit.json"], "review");
  assert.throws(() => legacy(), /fit.json/);
  cpSync(join(folder, "fit.json"), join(installed, "fit.json"));
  writeFileSync(join(installed, "voxel.js"), "throw new Error('never load');");
  assert.throws(() => legacy(), /voxel.js/);
  assert.deepEqual(fill().additions, []);
  assert.ok(fill().notes.some(n => n.includes("differs at legacy/voxel.js")));
  rmSync(installed, { recursive: true });
  symlinkSync(folder, installed, "dir");
  assert.throws(() => legacy(), /legacy directory/);
  assert.throws(fill, /directory for legacy/);
  assert.throws(inspect, /directory for legacy/);
  const plan = join(out, "move"), moved = scratch(t);
  assert.throws(() => upgrade(handle, root, plan), /regular file/, "do not follow a linked legacy folder");
  rmSync(installed);
  cpSync(folder, installed, { recursive: true });
  writeFileSync(path, "\uFEFF" + text(path));
  assert.throws(() => upgrade(handle, root, join(root, "plan")), /outside/);
  assert.throws(() => upgrade("other", root, plan), /belongs|someone else/);
  assert.match(upgrade(handle, root, plan), /characters\/Bitcoin-Bill to character\/Bitcoin-Bill/);
  assert.equal(text(body), original);
  assert.ok(!existsSync(join(plan, "character")));
  const newer = join(moved, "character", former);
  cpSync(dir, newer, { recursive: true });
  cpSync(join(plan, "ooga.json"), join(moved, "ooga.json"));
  const verify = () => upgrade(handle, moved, plan, true);
  assert.match(verify(), /verified/);
  // The historical files can be approved and restored on their own. No
  // equipment permissions, current drawing or editable builder are imported.
  const origin = { ownerId: 185141343, repositoryId: 12, repository: handle + "/ooga", commit: "f".repeat(40) };
  const staged = join(out, "offline"), restore = join(out, "restored");
  const archive = source => stageArchive(handle, moved, ownerCast(handle, moved), archived, source, staged);
  assert.throws(() => archive({ ...origin, ownerId: 123 }), /origin/);
  assert.throws(() => archive({ ...origin, repository: "other/ooga" }), /origin/);
  assert.throws(() => stageArchive(handle, root, row, archived, origin, staged), /standard 2/);
  archive(origin);
  const archives = JSON.parse(text(join(staged, "archive.json")));
  assert.equal(archives[handle].folder, former);
  assert.equal(text(join(staged, "characters", handle + ".js")), reviewed);
  assert.deepEqual(readFileSync(join(staged, "portrait.png")), picture);
  assert.equal(text(join(newer, "portrait.png")), "my drawing");
  assert.throws(() => restoreArchive(handle, moved, restore, {}), /No approved/);
  assert.throws(() => restoreArchive(handle, moved, join(moved, "out"), { archives }), /outside/);
  restoreArchive(handle, moved, restore, { archives });
  assert.equal(text(join(restore, "characters", handle + ".js")), reviewed);
  const bad = join(newer, "legacy", "voxel.js");
  writeFileSync(bad, "throw new Error('never load');");
  assert.throws(() => restoreArchive(handle, moved, join(out, "bad"), { archives }), /Unreviewed archive file/);
  cpSync(join(folder, "voxel.js"), bad);
  const mirror = scratch(t);
  for (const file of ["characters-baked/sources.json", "js/character-fits.js", "ooga-chat/ooga-chat-faces.js",
    "ooga-chat/art/ooga-faces.png", "ooga-chat/art/w-s-bitcoin.png", "characters/w-s-bitcoin.js"])
    cpSync(new URL("../../src/" + file, import.meta.url), join(mirror, file));
  cpSync(join(restore, "characters"), join(mirror, "characters"), { recursive: true });
  const policy = JSON.parse(text(new URL("../../src/character-fallbacks.json", import.meta.url)));
  const build = changes => {
    const pin = { ...archives[handle], ...changes };
    writeFileSync(join(mirror, "character-fallbacks.json"), JSON.stringify({ ...policy, archives: { [handle]: pin } }));
    return verifyFallbacks(mirror);
  };
  assert.equal(build({}).get(handle + ".js"), expandCast(reviewed));
  for (const key of ["expanded", "voxel", "fit", "tile"]) assert.throws(() => build({ [key]: "0".repeat(64) }), /Stale reviewed/);
  assert.throws(() => build({ builder: "0".repeat(64) }), /needs review/);
  writeFileSync(join(newer, "character.json"), row.personal);
  assert.throws(verify, /differ/, "even a whitespace-only body rewrite needs review");
  writeFileSync(join(newer, "character.json"), original);
  writeFileSync(join(newer, "src", former + ".js"), "changed");
  assert.throws(verify, /differ/);
  mkdirSync(join(root, "character", former), { recursive: true });
  assert.throws(() => upgrade(handle, root, join(out, "occupied")), /conflicting/);
  const digest = await digestOf(row.personal);
  const snapshot = (...characters) => writeFileSync(list, JSON.stringify({ standard: 1, characters }));
  snapshot({ handle, digest });
  assert.match(await verifyBody(handle, root, list), /matches/);
  const saved = join(root, digest + ".json");
  writeFileSync(saved, original);
  const cast = await auditRows(root);
  assert.equal(cast.find(c => c.handle === handle).personal, row.personal);
  assert.equal(cast.filter(c => c.personal).length, 1);
  assert.ok(cast.find(c => c.handle === "w-s-bitcoin").offline);
  for (const c of cast) {
    assert.ok(c.migration_files.includes("legacy/voxel.js") && c.migration_files.includes("portrait.png"));
    assert.ok(c.migration_files.length <= 4);
    assert.equal(c.migration_files.includes("legacy/shell.json"), !!c.offline);
  }
  assert.deepEqual(cast.find(c => c.handle === "Nobyar").migration_files, ["portrait.png", "legacy/voxel.js"]);
  const guide = (name, status, publication, differences = []) => ownerGuide(cast.find(c => c.handle === name),
    { handle: name, status, candidate: {}, kind: "fresh", differences, publication });
  const checkouts = scratch(t), published = cast.find(c => c.handle === handle);
  const check = () => auditCheckout(checkouts, published, archived, ownerArt);
  assert.equal(check().status, "not supplied");
  const checkout = join(checkouts, handle);
  mkdirSync(checkout);
  cpSync(path, join(checkout, "ooga.json"));
  cpSync(dir, join(checkout, "characters", former), { recursive: true });
  const partial = join(checkout, "characters", former, "legacy");
  rmSync(join(partial, "fit.json"));
  writeFileSync(join(partial, "voxel.js"), "throw new Error('never load');");
  const report = check();
  assert.deepEqual(report, { standard: 1, named: former, status: "upgrade layout",
    missing: ["legacy/fit.json"], review: ["src/Bitcoin-Bill.js", "portrait.png", "legacy/voxel.js"] });
  const handoff = ownerGuide(published, { handle, checkout: report, candidate: {}, differences: [],
    publication: { handle: former, digest, differences: [] }, status: "review differences" });
  assert.match(handoff, /verify-upgrade Bitclank-Bill[\s\S]*legacy\/fit.json[\s\S]*complete Bitclank-Bill/);
  // Package only this owner's evidence. A review flag withholds even
  // missing files. An approved move keeps the former folder spelling.
  const prepare = (dest, checkout) => ownerPackage(checkouts, dest, {
    row: published, archived, portrait: ownerArt, candidate: archived, published: ownerArt,
    record: { handle, checkout, kind: "fresh", candidate: {}, differences: [],
      publication: { handle: former, digest, differences: [] }, status: "review differences" }
  });
  const review = scratch(t);
  prepare(review, report);
  assert.deepEqual(readdirSync(join(review, handle)).sort(), [handle + "-fresh.png", handle + "-published.png", "README.md"]);
  assert.match(text(join(review, handle, "README.md")), /Review only/);
  assert.throws(() => prepare(checkouts, report), /outside/);
  cpSync(join(folder, "voxel.js"), join(partial, "voxel.js"));
  rmSync(join(checkout, "characters", former, "src"), { recursive: true });
  rmSync(join(checkout, "characters", former, "portrait.png"));
  const packages = scratch(t), dest = join(packages, handle);
  assert.throws(() => prepare(packages, report), /Recheck/);
  assert.ok(!existsSync(dest));
  const current = check();
  prepare(packages, current);
  assert.match(text(join(dest, "README.md")), /verify-upgrade Bitclank-Bill.*"\$package\/move"/);
  const additions = join(dest, "additions", "character", former);
  assert.deepEqual(readdirSync(additions).sort(), ["legacy", "portrait.png"]);
  assert.deepEqual(readdirSync(join(additions, "legacy")), ["fit.json"]);
  assert.equal(text(join(additions, "portrait.png")), "owner portrait");
  assert.equal(text(join(checkout, "characters", former, "character.json")), original);
  assert.throws(() => prepare(packages, current), /EEXIST/);
  writeFileSync(join(checkout, "characters", former, "character.json"), JSON.stringify({ ...data, made: { ...data.made, source: "1".repeat(64) } }));
  assert.deepEqual(check(), { status: "check publication" });
  const renamed = guide(handle, "review differences", { handle: former, digest, differences: ["voice"] });
  assert.match(renamed, /src\/Bitcoin-Bill\.js/);
  assert.match(renamed, /verify-migration Bitclank-Bill/);
  assert.doesNotMatch(renamed, /migrate Bitclank-Bill/);
  assert.match(guide("w-s-bitcoin", "unlisted"), /pinned offline/);
  assert.doesNotMatch(guide("Nobyar", "unlisted"), /legacy\/(fit|portrait)/);
  assert.match(guide("Nobyar", "unlisted"), /migrate Nobyar/);
  assert.doesNotMatch(guide("Nobyar", "unchecked"), /migrate Nobyar/);
  assert.doesNotMatch(guide("Nobyar", "unlisted", null, ["voice"]), /migrate Nobyar/);
  assert.ok(cast.some(c => c.helpers.length));
  writeFileSync(saved, JSON.stringify({ ...data, made: { ...data.made, source: "1".repeat(64) } }));
  await assert.rejects(auditRows(root), /digest mismatch/);
  snapshot({ handle: "w-s-bitcoin", digest });
  await assert.rejects(auditRows(root), /publication name/);
  snapshot({ handle, digest }, { handle: handle.toLowerCase(), digest });
  await assert.rejects(auditRows(root), /duplicate/);
  snapshot({ handle, digest: "../outside" });
  await assert.rejects(auditRows(root), /Invalid/);
  for (const entries of [[], [{ handle: former, digest }], [{ handle, digest: "0".repeat(64) }], [{ handle, digest }, { handle, digest }]]) {
    snapshot(...entries);
    await assert.rejects(verifyBody(handle, root, list), /missing or differs/);
  }
  assert.equal(text(body), original);
  assert.throws(() => ownerCast("w-s-bitcoin", root), /different character/);
  declare(former, handle);
  assert.throws(() => ownerCast(handle, root), /multiple/);
  declare(handle);
  symlinkSync(dir, join(root, "characters", handle), "dir");
  assert.throws(() => ownerCast(handle, root), /character directory/);
  declare();
  await assert.rejects(verifyBody(handle, root, list), /No personal character/);
});

test("rule: a room overlay preserves the personal manifest, leaves the checkout alone and accepts only approved decor", async t => {
  const { designRoom, verifyRoom } = await import("../../scripts/personal-ooga.mjs");
  const root = scratch(t), path = join(root, "ooga.json"), layout = join(root, "layout.json"), out = join(scratch(t), "out");
  const original = { standard: 2, characters: ["w-s-bitcoin"], wardrobe: true, pets: true };
  writeFileSync(path, JSON.stringify(original));
  writeFileSync(layout, JSON.stringify({ format: 1, room: "HQ-13", script: "owner.js" }));
  assert.throws(() => stageRoom(root, layout, out), /format 1/);
  symlinkSync(layout, join(root, "link"));
  assert.throws(() => stageRoom(root, join(root, "link"), out), /regular file/);
  assert.ok(!existsSync(out));
  const room = { format: 1, room: "HQ-13", palette: "cedar", lighting: "amber", art: "orchard", rug: "diamond",
    furniture: "writing-desk", shelf: ["apple", "books", "plant"], welcome: "Welcome!" };
  writeFileSync(layout, JSON.stringify(room));
  assert.throws(() => stageRoom(root, layout, join(root, "out")), /outside/);
  assert.ok(!existsSync(join(root, "out")));
  stageRoom(root, layout, out);
  assert.deepEqual(parseMainRoom(text(join(out, "main-room", "room.json"))), room);
  assert.deepEqual(JSON.parse(text(join(out, "ooga.json"))), { ...original, mainRoom: true });
  assert.equal(text(path), JSON.stringify(original));
  assert.ok(!existsSync(join(root, "main-room")));
  assert.throws(() => verifyRoom(root), /No mainRoom/);
  assert.deepEqual(verifyRoom(out), { primary: room, alternatives: [] });

  const architecture = { window: { material: "stained", cover: "curtains" }, master: "side",
    lights: [{ kind: "wall", at: "window", switch: "window", color: "#ffb752", brightness: 1 }],
    door: { material: "timber", pattern: "bands" },
    partition: { material: "stone", door: { material: "bronze", studs: true }, airlock: true } };
  const custom = { ...room, architecture, layouts: [
    { name: "Library", palette: "midnight", architecture: { ...architecture, window: { material: "wall" } } },
    { name: "Study", lighting: "ice", architecture }
  ] };
  const dest = join(scratch(t), "next");
  const prepare = value => {
    writeFileSync(layout, JSON.stringify(value));
    return stageRoom(out, layout, dest);
  };
  for (const change of [{ name: "Home" }, { name: "Other", room: "HQ-14" },
    { name: "Other", architecture: { door: { material: "timber", script: "owner.js" } } },
    { name: "Other", placements: {} }])
    assert.throws(() => prepare({ ...room, layouts: [change] }), /main-room/);
  assert.ok(!existsSync(dest));
  const proposal = prepare(custom), staged = join(dest, "main-room", "room.json");
  assert.deepEqual(verifyRoom(dest), proposal);
  assert.equal(text(staged), text(layout), "the owner's file survives byte for byte");
  assert.deepEqual(JSON.parse(text(staged)), custom, "preserve overrides without expanding inherited values");
  assert.ok(Buffer.byteLength(JSON.stringify(custom, null, 2)) > 2048 && Buffer.byteLength(text(staged)) <= 2048);
  assert.equal(proposal.alternatives[0].base.furniture, room.furniture);
  assert.equal(proposal.alternatives[0].base.architecture.window.material, "wall");
  assert.deepEqual(verifyRoom(out).primary, room, "the existing layout stays unchanged");
  assert.throws(() => prepare(custom), { code: "EEXIST" });
  const proposalDir = name => join(scratch(t), name);
  const empty = proposalDir("claim"), key = "HQ-13";
  assert.deepEqual(designRoom("--new", key, empty).primary, { format: 1, room: key });
  assert.deepEqual(JSON.parse(text(join(empty, "ooga.json"))), { standard: 2, characters: [], mainRoom: true });
  const derived = proposalDir("derived");
  const first = designRoom(empty, key, derived, "layout=Reading", "study=true");
  assert.deepEqual(first.primary, { format: 1, room: key });
  assert.equal(first.alternatives[0].base.study, true);
  const decorated = proposalDir("decor");
  const home = designRoom(root, key, decorated, "shelf=books,plant,none", "welcome=Come in!");
  assert.equal(home.primary.welcome, "Come in!");
  assert.deepEqual(home.primary.shelf, ["books", "plant", "none"]);
  assert.deepEqual(JSON.parse(text(join(decorated, "ooga.json"))), { ...original, mainRoom: true });
  const revised = proposalDir("revised");
  designRoom(dest, key, revised, "layout=Library", "art=none");
  const copy = JSON.parse(text(join(revised, "main-room", "room.json")));
  assert.deepEqual(copy.layouts[0], { ...custom.layouts[0], art: "none" });
  assert.deepEqual(copy.layouts[1], custom.layouts[1]);
  assert.deepEqual(verifyRoom(revised).primary, proposal.primary);
  assert.deepEqual(JSON.parse(text(staged)), custom);
  const bad = proposalDir("bad");
  for (const args of [["room=HQ-14"], ["script=bad"], ["layout=Full"], ["study=yes"], ["study=true"],
    ["palette=cedar", "palette=lagoon"], ["shelf=apple"], ["layout=Home", "lighting=bright"]])
    assert.throws(() => designRoom(dest, key, bad, ...args));
  assert.throws(() => designRoom(dest, "HQ-14", bad), /Door differs/);
  assert.throws(() => designRoom(dest, key, join(dest, "nested")), /outside/);
  assert.throws(() => designRoom(root, key, revised), { code: "EEXIST" });
  assert.ok(!existsSync(bad));
  const { comparisonPage, previewPlan } = await import("../../scripts/room-comparison.mjs");
  const compare = (checkout, door) => previewPlan(checkout, bad, { compare: dest, door });
  const { comparison, pictures } = compare(revised);
  assert.deepEqual(comparison.layouts.map(row => row.status), ["Unchanged", "Changed", "Unchanged"]);
  assert.deepEqual(comparison.layouts[1].edits, [{ field: "art", from: { value: "orchard", inherited: true },
    to: { value: "none", inherited: false } }]);
  assert.equal(pictures.length, 6);
  assert.throws(() => previewPlan(revised, join(dest, "nested"), { compare: dest }), /outside/);
  assert.throws(() => compare(revised, "HQ-99"), /eligible/);
  const moved = proposalDir("moved");
  const name = "Rain & <snow>";
  writeFileSync(layout, JSON.stringify({ ...custom, room: "B1-10", lighting: "off",
    layouts: [{ name }, { ...custom.layouts[0], art: room.art }] }));
  stageRoom(dest, layout, moved);
  assert.throws(() => compare(moved), /different doors/);
  const atDoor = compare(moved, key);
  assert.ok(atDoor.pictures.every(p => p.layout.room === key));
  assert.equal(atDoor.comparison.proposedDoor, "B1-10");
  const rows = atDoor.comparison.layouts;
  assert.deepEqual(rows.map(row => row.status), ["Changed", "Added", "Changed", "Removed"]);
  assert.equal(rows[1].proposed, "room-1.png");
  assert.equal(rows[2].current, "current-1.png");
  assert.equal(rows[2].proposed, "room-2.png");
  assert.deepEqual(rows[2].edits.map(edit => edit.field).sort(), ["art", "lighting"]);
  assert.equal(rows[2].edits.find(edit => edit.field === "art").from.inherited, true);
  const page = comparisonPage(atDoor.comparison, "HQ 13");
  assert.ok(page.includes("Rain &amp; &lt;snow&gt;") && !page.includes(name));
  assert.match(page, /Check your assignment/);
  assert.match(page, /From Home/);
  assert.equal(verifyRoom(moved).primary.room, "B1-10");
  assert.ok(!existsSync(bad));
  rmSync(staged);
  assert.throws(() => designRoom(dest, key, bad), /Missing/);
  assert.throws(() => verifyRoom(dest), /Missing/);
  symlinkSync(layout, staged);
  assert.throws(() => verifyRoom(dest), /regular file/);
  assert.throws(() => designRoom(dest, key, bad), /regular file/);
});

test("contract: an interior stages with Home and compares using its validated content digest", async t => {
  const { addInterior, designRoom, verifyRoom } = await import("../../scripts/personal-ooga.mjs");
  const { previewPlan } = await import("../../scripts/room-comparison.mjs");
  const root = scratch(t), dir = name => join(root, name), home = dir("home"), out = dir("proposal");
  const file = dir("art.json"), key = "HQ-13", path = repo => join(repo, "main-room", "room-data.json");
  const data = {
    format: "obl-interior-1", name: "Panel", frame: { width: 7.5, depth: 9, height: 4.25 }, pictures: [], interactions: [],
    geometries: [{ verts: Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer).toString("base64"),
      index: Buffer.from(new Uint32Array([0, 1, 2]).buffer).toString("base64"), sizes: "Aw==", colors: "AAAA", emissive: "AAAAAAAAAAA=" }],
    nodes: [{ name: "stone", geometry: 0, place: "room", position: [-3, 0, 1], rotation: [0, 0, 0], scale: [1, 1, 1], day: 1, night: 0 }]
  };
  designRoom("--new", key, home, "layout=Saved", "palette=cedar");
  const before = verifyRoom(home);
  writeFileSync(file, JSON.stringify({ ...data, script: "no" }));
  assert.throws(() => addInterior(home, "Gallery", file, out));
  writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  assert.throws(() => addInterior(home, "Saved", file, out), /unique name/);
  assert.throws(() => addInterior(home, "Gallery", file, join(home, "proposal")), /outside/);
  assert.ok(!existsSync(out));
  const proposed = addInterior(home, "Gallery", file, out);
  assert.deepEqual(verifyRoom(home), before);
  assert.deepEqual(verifyRoom(out), proposed);
  assert.equal(proposed.alternatives[1].base.interior, await digestOf(JSON.stringify(data)));
  assert.equal(text(path(out)), text(file));
  assert.throws(() => addInterior(out, "More", file, dir("bad")), /existing interior/);
  assert.throws(() => designRoom(out, key, dir("bad"), "layout=Gallery", "rug=stripe"), /standalone/);
  const revised = dir("revised");
  designRoom(out, key, revised, "palette=midnight");
  assert.equal(text(path(revised)), text(file));
  assert.deepEqual(verifyRoom(revised).alternatives[1], proposed.alternatives[1]);
  const staged = dir("copy");
  stageRoom(home, join(out, "main-room", "room.json"), staged);
  assert.equal(text(path(staged)), text(file));
  data.nodes[0].day = 0.25;
  writeFileSync(path(staged), JSON.stringify(data));
  const { comparison, pictures } = previewPlan(staged, dir("pictures"), { compare: out });
  assert.deepEqual(comparison.layouts.map(row => row.status), ["Unchanged", "Unchanged", "Changed"]);
  assert.equal(pictures.at(-1).art, JSON.stringify(data));
  assert.ok(!JSON.stringify(comparison).includes("geometries"));
  const empty = dir("empty"), one = dir("one"), pair = dir("pair"), both = dir("both");
  designRoom("--new", key, empty);
  addInterior(empty, "First", file, one);
  const other = repo => join(repo, "main-room", "room-data-2.json");
  const two = addInterior(one, "Second", path(staged), pair);
  assert.deepEqual(verifyRoom(pair), two);
  assert.equal(text(path(pair)), text(file));
  assert.equal(text(other(pair)), text(path(staged)));
  assert.throws(() => addInterior(pair, "Third", file, dir("bad")), /existing interior/);
  assert.deepEqual(stageRoom(empty, join(pair, "main-room", "room.json"), both), two);
  const edited = dir("edited");
  designRoom(both, key, edited, "palette=midnight");
  assert.deepEqual(verifyRoom(edited).alternatives, two.alternatives);
  assert.equal(text(other(edited)), text(other(pair)));
  assert.deepEqual(previewPlan(edited, dir("views"), { compare: one }).comparison.layouts.map(r => r.status),
    ["Changed", "Unchanged", "Added"]);
  writeFileSync(other(one), "unreferenced");
  assert.throws(() => addInterior(one, "Second", file, dir("bad")), /room-data-2.json/);
  symlinkSync(file, path(home));
  assert.throws(() => addInterior(home, "Gallery", file, dir("bad")), /regular file/);
});
