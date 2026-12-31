// Run the release desk against disconnected Git trees and simulated App
// replies. Use synthetic sources and never run a downloaded package.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import "./cloudflare-host.mjs";
import { pathsFor } from "../../scripts/native-land-source.mjs";
import { githubRelease, pin } from "./land-github.mjs";
import { asset } from "../../scripts/native-owner/package.mjs";
const { scanOwner, scanOwners } = await import("../../scripts/native-land-intake.mjs");
const { releaseDesk } = await import("../../scripts/native-land-release.mjs");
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
  const tree = source.git("ls-tree", "-r", commit).split("\n").map(row => {
    const [mode, type, sha, path] = row.split(/\s+/);
    return { mode, type, sha, path };
  });
  return { repository, asset, commit, tag, bytes, tree: { truncated: false, tree } };
}

test("contract: owner exports package stable releases for separate review without activating a game", async t => {
  const dir = mkdtempSync(join(tmpdir(), "obl-owner-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const core = repository(join(dir, "core"), Object.keys(scenes));
  // Exercise the real history command even in CI's shallow OBL checkout.
  for (const path of ["scripts/native-land-source.mjs", "scripts/native-land-owner.mjs",
    "scripts/native-owner/package.mjs", "scripts/native-owner/release.yml", "LICENSE", "CREDITS.md"])
    core.write(path, readFileSync(new URL("../../" + path, import.meta.url)));
  const start = core.commit();
  const desk = land => releaseDesk(land, dir, core.dir);
  const offline = options => ({ core: core.dir, ...githubRelease(options) });
  const invite = (land, repo) => writeFileSync(join(dir, land + ".owner.json"), JSON.stringify({ ...pin, repository: repo }));
  const ready = {};
  for (const [land, login] of [["valhodl", "rules-without-rulers"], ["dsb", "YellowBrokeIt"]]) {
    const repo = login + "/fixture", scene = scenes[land];
    const receipt = JSON.parse(core.node("scripts/native-land-owner.mjs", land, join(dir, land)));
    const owner = checkout(receipt.repo);
    assert.equal(receipt.source, start);
    assert.equal(owner.git("remote"), "");
    assert.deepEqual(owner.git("ls-files").split("\n"), pathsFor(land, page).sort());
    assert.match(readFileSync(join(owner.dir, ".github/workflows/native-release.yml"), "utf8"), /node package.mjs pack/);
    owner.node("package.mjs", "check");
    owner.commit();
    const first = published(owner, repo, "v1.9.0");
    owner.write(scene, 'throw Error("Review only · never execute");\n');
    assert.throws(() => owner.node("package.mjs", "pack"), /Commit the manifest/);
    owner.commit();
    const second = published(owner, repo, "v1.10.0");
    const scan = candidate => scanOwner(dir, land, offline(candidate));
    assert.equal((await scan(first)).status, "disabled");
    invite(land, "other/fixture");
    await assert.rejects(scan(first), /Invalid owner/);
    invite(land, repo);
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
    const state = desk(land).select(initial.id);
    assert.equal((await scan(first)).status, "current");
    assert.equal(desk(land).review(state.active, start).owner, first.commit);
    const next = await scan(second);
    assert.deepEqual(next.changes, [scene]);
    assert.equal(next.status, "pending");
    assert.deepEqual(desk(land).status(), state);
    const preview = desk(land).preview(next.id);
    assert.equal(preview.commit, second.commit);
    assert.deepEqual(readFileSync(join(preview.directory, scene)), readFileSync(join(owner.dir, scene)));
    await assert.rejects(scan(first), /newer stable/);
    ready[land] = { next, second };
  }
  // One invalid invitation leaves the other scan and both selections intact.
  invite("valhodl", "wrong/fixture");
  const both = await scanOwners(dir, undefined, offline(ready.dsb.second));
  assert.equal(both[0].status, "blocked");
  assert.deepEqual(both[1], ready.dsb.next);
  invite("valhodl", ready.valhodl.second.repository);
  for (const [land, { next, second }] of Object.entries(ready)) {
    const other = desk(land === "valhodl" ? "dsb" : "valhodl").status();
    const switched = desk(land).select(next.id);
    const restored = desk(land).rollback(switched.revision);
    assert.equal((await scanOwner(dir, land, offline(second))).status, "held");
    assert.deepEqual(desk(land).status(), restored);
    assert.deepEqual(desk(other.land).status(), other);
  }
});
