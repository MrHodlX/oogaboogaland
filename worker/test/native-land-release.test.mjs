// Run the release desk against disconnected Git trees and simulated App
// replies. Use synthetic sources and never run a downloaded package.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import "./cloudflare-host.mjs";
import { pathsFor } from "../../scripts/native-land-source.mjs";
import { githubRelease, pin } from "./land-github.mjs";
import { asset } from "../../scripts/native-owner/package.mjs";
const { preflightOwner, scanOwner, scanOwners } = await import("../../scripts/native-land-intake.mjs");
const { releaseDesk } = await import("../../scripts/native-land-release.mjs");
const { handoff } = await import("../../scripts/native-land-handoff.mjs");
const { DatabaseSync } = await import("node:sqlite");

const page = readFileSync(new URL("../../src/index.html", import.meta.url), "utf8");
const scenes = { valhodl: "src/js/scene-keep.js", dsb: "src/js/scene-dsb.js" };
function checkout(dir) {
  const env = { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_AUTHOR_NAME: "Local fixture", GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "Local fixture", GIT_COMMITTER_EMAIL: "fixture@example.invalid" };
  const git = (...args) => execFileSync("git", args, { cwd: dir, env, encoding: "utf8" }).trim();
  const node = (...args) => execFileSync(process.execPath, args, { cwd: dir, env, encoding: "utf8", stdio: "pipe" });
  function write(path, data) {
    const file = join(dir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, data);
  }
  function commit() {
    git("add", ".");
    git("commit", "--quiet", "-m", "Synthetic sources");
    return git("rev-parse", "HEAD");
  }
  return { dir, git, node, write, commit };
}
function repository(dir, lands) {
  mkdirSync(dir);
  const local = checkout(dir), { git, write } = local;
  git("init", "--quiet", "--template=", "--initial-branch=rock");
  if (lands.length === 2) write("src/index.html", page);
  for (const land of lands) for (const path of pathsFor(land, page)) write(path, "/* " + path + " */\n");
  return { ...local, first: local.commit() };
}

function editStore(root, land, edit) {
  const db = new DatabaseSync(join(root, land + ".sqlite"));
  try { edit(db); } finally { db.close(); }
}

test("contract: native packages match reviewed Git bytes and each land can interrupt, retry and roll back alone", t => {
  const dir = mkdtempSync(join(tmpdir(), "obl-release-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const lands = Object.keys(scenes), core = repository(join(dir, "core"), lands);
  const desk = land => releaseDesk(land, dir, core.dir);
  const ready = {};
  for (const land of lands) {
    const source = repository(join(dir, land), [land]), first = source.first;
    const release = desk(land), scene = scenes[land];
    const server = land === "dsb" ? "worker/src/games/dsb-rescue.js" : "worker/src/games/keep.js";
    const shared = land === "dsb" ? "src/js/studio-stage.js" : "src/js/keep-progress.js";
    source.write(scene, 'throw Error("Offline rehearsal · never execute");\n');
    source.write(server, "// Updated game\n");
    const second = source.commit();
    source.write(shared, "// Requires Core\n");
    const coordinated = source.commit();
    source.write(scene, "// Uncommitted work must never ship\n");
    const pack = commit => release.pack(source.dir, commit).archive;
    const a = pack(first), b = pack(second), c = pack(coordinated);
    const stage = (commit, archive) => release.stage(source.dir, commit, archive);
    assert.throws(() => stage(second, b), /First release/);
    assert.throws(() => stage(first, b), /differs/);
    assert.throws(() => release.copy(), /No release/);
    const firstReview = stage(first, a);
    assert.deepEqual(firstReview.changes, []);
    assert.equal(release.status().active, null);
    const initial = release.select(firstReview.id);
    assert.deepEqual(release.review(initial.active, core.first),
      { land, source: initial.active, owner: first, core: core.first });
    assert.throws(() => stage(coordinated, c), /Core review/);
    const altered = join(dir, "altered.gz");
    for (const change of [
      files => { files[scene] += " "; },
      files => { delete files[server]; },
      files => { files["../unlisted"] = "extra"; }
    ]) {
      const payload = JSON.parse(gunzipSync(readFileSync(b)));
      change(payload.files);
      writeFileSync(altered, gzipSync(JSON.stringify(payload)));
      assert.throws(() => stage(second, altered), /differs/);
    }
    const review = stage(second, b);
    assert.deepEqual(review.changes, [scene, server]);
    assert.deepEqual(stage(second, b), review);
    assert.deepEqual(release.status(), initial);

    // Fail after the pointer write but before commit. A fresh desk should
    // still see the complete old selection and accept the same receipt.
    editStore(dir, land, db => db.exec("CREATE TRIGGER interrupt AFTER UPDATE ON selection " +
      "BEGIN SELECT RAISE(ABORT, 'interrupted'); END"));
    assert.throws(() => release.select(review.id), /interrupted/);
    assert.deepEqual(desk(land).status(), initial);
    editStore(dir, land, db => db.exec("DROP TRIGGER interrupt"));
    const current = release.select(review.id);
    assert.throws(() => release.review(initial.active, core.first), /Stale release/);
    assert.throws(() => release.review(current.active, core.first), /differs from reviewed OBL/);
    assert.equal(release.review(initial.active, core.first, true).owner, first);
    assert.equal(current.previous, initial.active);
    assert.equal(current.active, review.id);
    assert.deepEqual(release.select(stage(second, b).id), current);
    assert.throws(() => release.select(initial.active), /Stale/);
    assert.throws(() => release.rollback(initial.revision), /matching rollback/);
    assert.deepEqual(readFileSync(release.copy().archive), readFileSync(b));
    ready[land] = { initial, current, second, server, backup: readFileSync(a) };
    unlinkSync(a);
    unlinkSync(b);
  }

  // Pin a separate Core review containing the exact update for each game.
  // The desks keep their original baseline while the review branch advances.
  const fixed = Object.fromEntries(lands.map(land => [land, desk(land)]));
  for (const land of lands) {
    core.write(scenes[land], 'throw Error("Offline rehearsal · never execute");\n');
    core.write(ready[land].server, "// Updated game\n");
  }
  const approved = core.commit();
  for (const land of lands) {
    const { current, second } = ready[land];
    assert.equal(fixed[land].review(current.active, approved).owner, second);
    core.write(scenes[land], "/* " + scenes[land] + " */\n");
    core.write(ready[land].server, "/* " + ready[land].server + " */\n");
  }
  core.commit();

  for (const land of lands) {
    const other = land === "dsb" ? "valhodl" : "dsb";
    const release = desk(land), untouched = desk(other).status();
    const { initial, current, backup } = ready[land];
    assert.throws(() => release.select(untouched.active), /Missing/);
    const replace = data => editStore(dir, land, db =>
      db.prepare("UPDATE packages SET data=? WHERE id=?").run(data, initial.active));
    replace(Buffer.from("damaged"));
    assert.throws(() => release.review(initial.active, core.first, true), /changed release/);
    assert.throws(() => release.rollback(current.revision), /changed release/);
    assert.deepEqual(release.status(), current);
    replace(backup);
    const restored = release.rollback(current.revision);
    assert.equal(restored.active, initial.active);
    assert.equal(restored.previous, null);
    assert.deepEqual(readFileSync(release.copy().archive), backup);
    assert.throws(() => release.select(current.active), /Stale/);
    assert.deepEqual(desk(other).status(), untouched);
  }
  core.write(scenes.dsb, "// Changed baseline\n");
  core.commit();
  assert.throws(() => desk("dsb").status(), /baseline/);
  assert.equal(desk("valhodl").status().active, ready.valhodl.initial.active);
});

function published(source, repository, tag) {
  const commit = source.git("rev-parse", "HEAD");
  source.node("package.mjs", "pack");
  const bytes = readFileSync(join(source.dir, asset));
  unlinkSync(join(source.dir, asset));
  const tree = source.git("ls-tree", "-rt", commit).split("\n").map(row => {
    const [mode, type, sha, path] = row.split(/\s+/);
    return { mode, type, sha, path };
  });
  const parents = source.git("show", "-s", "--format=%P", commit).split(" ").filter(Boolean).map(sha => ({ sha }));
  return { repository, asset, commit, tag, bytes, parents,
    tree: { sha: source.git("rev-parse", commit + "^{tree}"), truncated: false, tree } };
}

function ownerFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "obl-owner-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const core = repository(join(dir, "core"), Object.keys(scenes));
  // Exercise the real history command even in CI's shallow OBL checkout.
  for (const path of ["scripts/native-land-source.mjs", "scripts/native-land-owner.mjs",
    "scripts/native-owner/package.mjs", "scripts/native-owner/release.yml", "LICENSE", "CREDITS.md"])
    core.write(path, readFileSync(new URL("../../" + path, import.meta.url)));
  return { dir, core, start: core.commit() };
}

test("contract: each history-free starter verifies against the approved commit and stages an unchanged first release", async t => {
  const { dir, core, start } = ownerFixture(t);
  core.write("scripts/native-owner/package.mjs", "throw Error('uncommitted tool')");
  core.write("src/index.html", "uncommitted page");
  for (const [land, login] of [["valhodl", "rules-without-rulers"], ["dsb", "YellowBrokeIt"]]) {
    core.write(scenes[land], "uncommitted scene");
    const owner = checkout(join(dir, land));
    const prepare = () => handoff("prepare", land, start, owner.dir, core.dir);
    const verify = (commit = start) => handoff("verify", land, commit, owner.dir, core.dir);
    const receipt = prepare();
    assert.deepEqual(verify(), receipt);
    assert.throws(prepare, /EEXIST/);
    assert.throws(() => verify("HEAD"), /full reviewed commit/);
    assert.throws(() => verify(core.first), /approved OBL commit/);
    assert.throws(() => handoff("verify", land === "dsb" ? "valhodl" : "dsb", start, owner.dir, core.dir), /starter/);
    for (const path of [scenes[land], "native.json", ".github/workflows/native-release.yml"]) {
      const original = readFileSync(join(owner.dir, path));
      const changed = Buffer.from(original);
      changed[0] ^= 1;
      owner.write(path, changed);
      assert.throws(verify, /Changed starter file/);
      owner.write(path, original);
    }
    const credits = join(owner.dir, "CREDITS.md");
    unlinkSync(credits);
    assert.throws(verify, /missing starter/);
    symlinkSync(join(core.dir, "CREDITS.md"), credits);
    assert.throws(verify, /Changed starter file/);
    unlinkSync(credits);
    owner.write("CREDITS.md", readFileSync(join(core.dir, "CREDITS.md")));
    const src = join(owner.dir, "src"), moved = join(dir, land + "-src");
    renameSync(src, moved);
    symlinkSync(moved, src, "dir");
    assert.throws(verify, /Expected starter directory/);
    unlinkSync(src);
    renameSync(moved, src);
    owner.write("src/js/.local", "extra");
    assert.throws(verify, /Unexpected or missing/);
    unlinkSync(join(src, "js/.local"));
    assert.deepEqual(verify(), receipt);
    owner.node("package.mjs", "check");
    owner.git("init", "--quiet", "--template=", "--initial-branch=rock");
    assert.throws(verify, /Unexpected or missing/);
    owner.commit();
    assert.equal(owner.git("rev-list", "--count", "HEAD"), "1");
    assert.equal(owner.git("remote"), "");
    const expected = [...pathsFor(land, page), "package.mjs", "LICENSE", "CREDITS.md", "native.json",
      "README.md", ".github/workflows/native-release.yml"];
    assert.deepEqual(owner.git("ls-files").split("\n"), expected.sort());
    const repository = login + "/fixture";
    const invite = name => writeFileSync(join(dir, land + ".owner.json"), JSON.stringify({ ...pin, repository: name }));
    invite(repository);
    const first = published(owner, repository, "v1.0.0");
    const offline = changes => ({ core: core.dir, ...githubRelease({ ...first, ...changes }) });
    const verifyRepo = changes => preflightOwner(dir, land, start, offline(changes));
    await assert.rejects(preflightOwner(dir, land, core.first, offline()), /approved OBL commit/);
    await assert.rejects(verifyRepo({ install: { id: 31 } }), /installation/);
    await assert.rejects(verifyRepo({ access: { permissions: { contents: "write" } } }), /read-only/);
    await assert.rejects(verifyRepo({ repo: { id: 41 } }), /invited public repository/);
    await assert.rejects(verifyRepo({ move: true }), /changed during inspection/);
    const rows = first.tree.tree;
    const verifyTree = tree => verifyRepo({ tree: { ...first.tree, tree } });
    await assert.rejects(verifyRepo({ tree: { ...first.tree, truncated: true } }), /Incomplete/);
    await assert.rejects(verifyTree([...rows, rows[0]]), /Duplicate/);
    await assert.rejects(verifyTree([...rows, { ...rows[0], path: "extra" }]), /Unexpected starter/);
    await assert.rejects(verifyTree(rows.filter(row => row.path !== "CREDITS.md")), /CREDITS.md/);
    await assert.rejects(verifyTree(rows.map(row => row.path === "package.mjs" ?
      { ...row, mode: "100755" } : row)), /package.mjs/);
    await assert.rejects(verifyTree(rows.map(row => row.path.endsWith(".yml") ?
      { ...row, sha: "b".repeat(40) } : row)), /native-release.yml/);
    await assert.rejects(verifyRepo({ onTree: () => invite(repository + "-new") }), /Invitation changed/);
    invite(repository);
    await assert.rejects(scanOwner(dir, land, offline()), /Run owner preflight/);
    const verified = { land, source: start, commit: first.commit, status: "verified" };
    assert.deepEqual(await verifyRepo(), verified);
    assert.deepEqual(await scanOwners(dir, land, { ...offline(), source: start }), [verified]);
    await assert.rejects(verifyRepo({ commit: "a".repeat(40) }), /Different verified starter/);
    invite(repository + "-new");
    await assert.rejects(scanOwner(dir, land, offline()), /Different verified starter/);
    invite(repository);
    owner.write("README.md", "Another commit with the same game\n");
    owner.commit();
    const other = published(owner, repository, "v1.0.1");
    await assert.rejects(scanOwner(dir, land, offline(other)), /verified starter commit/);
    const review = await scanOwner(dir, land, offline());
    assert.equal(review.status, "pending");
    assert.deepEqual(review.changes, []);
    await assert.rejects(scanOwner(dir, land, offline(other)), /verified starter commit/);
    assert.deepEqual(await verifyRepo(), verified);
    assert.equal(releaseDesk(land, dir, core.dir).status().active, null);
  }
});

test("contract: owner exports package stable releases for separate review without activating a game", async t => {
  const { dir, core, start } = ownerFixture(t);
  const desk = land => releaseDesk(land, dir, core.dir);
  const offline = options => ({ core: core.dir, ...githubRelease(options) });
  const invite = (land, repo) => writeFileSync(join(dir, land + ".owner.json"), JSON.stringify({ ...pin, repository: repo }));
  const ready = {};
  for (const [land, login] of [["valhodl", "rules-without-rulers"], ["dsb", "YellowBrokeIt"]]) {
    const repo = login + "/fixture", scene = scenes[land];
    const receipt = JSON.parse(core.node("scripts/native-land-owner.mjs", land, join(dir, land)));
    const history = checkout(receipt.repo);
    assert.equal(receipt.source, start);
    assert.equal(history.git("remote"), "");
    assert.deepEqual(history.git("ls-files").split("\n"), pathsFor(land, page).sort());
    assert.match(readFileSync(join(history.dir, ".github/workflows/native-release.yml"), "utf8"), /node package.mjs pack/);
    history.node("package.mjs", "check");
    history.commit();
    const archived = published(history, repo, "v1.9.0");
    const owner = checkout(join(dir, land + "-starter"));
    handoff("prepare", land, start, owner.dir, core.dir);
    owner.git("init", "--quiet", "--template=", "--initial-branch=rock");
    owner.commit();
    const first = published(owner, repo, "v1.9.0");
    owner.write("README.md", "Release notes\n");
    owner.commit();
    const notes = published(owner, repo, "v1.9.1");
    owner.write(scene, 'throw Error("Review only · never execute");\n');
    assert.throws(() => owner.node("package.mjs", "pack"), /Commit the manifest/);
    owner.commit();
    const second = published(owner, repo, "v1.10.0");
    const scan = candidate => scanOwner(dir, land, offline(candidate));
    assert.equal((await scan(first)).status, "disabled");
    invite(land, "other/fixture");
    await assert.rejects(scan(first), /Invalid owner/);
    invite(land, repo);
    await assert.rejects(preflightOwner(dir, land, start, offline(archived)), /single initial/);
    await preflightOwner(dir, land, start, offline(first));
    await assert.rejects(scan(second), /First release/);
    await assert.rejects(scan({ ...first, move: true }), /changed during inspection/);
    await assert.rejects(scan({ ...first, tree: { ...first.tree, truncated: true } }), /Incomplete/);
    await assert.rejects(scan({ ...first, tree: second.tree }), /tagged file/);
    await assert.rejects(scan({ ...first, onDownload: () => invite(land, repo + "-changed") }), /Invitation changed/);
    invite(land, repo);
    const initial = await scan(first);
    assert.equal(initial.status, "pending");
    assert.deepEqual(await scan(first), initial);
    assert.equal(desk(land).status().active, null);
    await assert.rejects(scan({ ...first, file: { id: 51 } }), /Published tag/);
    assert.equal(desk(land).patch(initial.id).patch, null);
    assert.throws(() => desk(land).select(initial.id), /full reviewed commit/);
    const state = desk(land).select(initial.id, start);
    assert.equal((await scan(first)).status, "current");
    assert.equal(desk(land).review(state.active, start).owner, first.commit);
    const superseded = await scan(notes);
    assert.equal(desk(land).patch(superseded.id).patch, null);
    const next = await scan(second);
    assert.throws(() => desk(land).patch(superseded.id), /Stale owner candidate/);
    assert.throws(() => desk(land).select(superseded.id, start), /Stale owner candidate/);
    assert.deepEqual(next.changes, [scene]);
    assert.equal(next.status, "pending");
    assert.deepEqual(desk(land).status(), state);
    const preview = desk(land).preview(next.id);
    assert.equal(preview.commit, second.commit);
    assert.deepEqual(readFileSync(join(preview.directory, scene)), readFileSync(join(owner.dir, scene)));
    await assert.rejects(scan(first), /newer stable/);
    const review = desk(land).patch(next.id);
    assert.equal(review.baseline, start);
    assert.equal(review.owner, second.commit);
    assert.deepEqual(review.changes, [scene]);
    assert.equal(desk(land).patch(next.id).patch.sha256, review.patch.sha256);
    assert.equal(core.git("status", "--porcelain"), "");
    const worktree = name => {
      const local = checkout(join(dir, land + "-" + name));
      core.git("worktree", "add", "--quiet", "--detach", local.dir, start);
      return local;
    };
    const changed = worktree("changed");
    const altered = join(dir, land + ".patch");
    writeFileSync(altered, readFileSync(review.patch.path, "utf8").replace("Review only", "Edited text"));
    changed.git("apply", altered);
    const wrong = changed.commit();
    assert.throws(() => desk(land).select(next.id, wrong), /differs from reviewed/);
    changed.write(scene, readFileSync(join(owner.dir, scene)));
    const nested = changed.commit();
    assert.throws(() => desk(land).select(next.id, nested), /directly on the OBL baseline/);
    const mixed = worktree("mixed");
    mixed.git("apply", review.patch.path);
    mixed.write("other.js", "// Not part of this game\n");
    const extra = mixed.commit();
    assert.throws(() => desk(land).select(next.id, extra), /only land changes/);
    assert.deepEqual(desk(land).status(), state);
    const local = worktree("reviewed");
    local.git("apply", "--check", review.patch.path);
    local.git("apply", "--index", review.patch.path);
    const approved = local.commit();
    assert.deepEqual(readFileSync(join(local.dir, scene)), readFileSync(join(owner.dir, scene)));
    ready[land] = { next, second, approved, extra };
  }
  // One invalid invitation leaves the other scan and both selections intact.
  invite("valhodl", "wrong/fixture");
  const both = await scanOwners(dir, undefined, offline(ready.dsb.second));
  assert.equal(both[0].status, "blocked");
  assert.deepEqual(both[1], ready.dsb.next);
  invite("valhodl", ready.valhodl.second.repository);
  for (const [land, { next, second, approved, extra }] of Object.entries(ready)) {
    const other = desk(land === "valhodl" ? "dsb" : "valhodl").status();
    const switched = desk(land).select(next.id, approved);
    assert.deepEqual(desk(land).select(next.id, approved), switched);
    assert.equal(desk(land).review(next.id, approved).owner, second.commit);
    assert.throws(() => desk(land).review(next.id, extra), /approved owner review/);
    assert.throws(() => desk(land).select(next.id, extra), /approved owner review/);
    assert.equal(desk(land).review(switched.previous, start, true).core, start);
    const previousReview = sha => editStore(dir, land, db =>
      db.prepare("UPDATE reviews SET core=? WHERE id=?").run(sha, switched.previous));
    previousReview(approved);
    assert.throws(() => desk(land).rollback(switched.revision), /differs from reviewed/);
    assert.deepEqual(desk(land).status(), switched);
    previousReview(start);
    const restored = desk(land).rollback(switched.revision);
    assert.equal(desk(land).review(restored.active, start).core, start);
    assert.throws(() => desk(land).select(next.id, approved), /Stale/);
    assert.throws(() => desk(land).patch(next.id), /Stale/);
    assert.equal((await scanOwner(dir, land, offline(second))).status, "held");
    assert.deepEqual(desk(land).status(), restored);
    assert.deepEqual(desk(other.land).status(), other);
  }
});
