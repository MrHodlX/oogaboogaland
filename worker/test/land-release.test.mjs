// Offline App, tagged source and data-only packages. No keys or network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { scan } from "../../scripts/land-release.mjs";
import { asset, digest, maxDownload, restore } from "../../scripts/land-package.mjs";

const pin = { appId: 10, ownerId: 20, installationId: 30, repositoryId: 40 };
const repository = "w-s-bitcoin/breakwater", base = "/repos/" + repository;
const manifest = { protocol: 1, id: "breakwater", name: "Breakwater", description: "The pier", repository };
const permissions = { contents: "read", metadata: "read" };
const commit = "a".repeat(40), tag = "v1.2.0";
const coast = { "pier.bin": { sha256: digest("pier") } };
function pack(files = {}, source = commit) {
  return gzipSync(JSON.stringify({ format: 1, commit: source, files: {
    "land.json": JSON.stringify(manifest), "body.html": "<main></main>", "style.css": "main{}",
    "game.js": "throw Error('Builder code must never run')",
    "assets.json": JSON.stringify({ "pier.bin": coast["pier.bin"].sha256 }), "pier.bin": "cGllcg==", ...files
  } }));
}

function desk(t) {
  const root = mkdtempSync(join(tmpdir(), "land-review-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const invite = (reviewed, change) =>
    writeFileSync(join(root, "invitation.json"), JSON.stringify({ ...pin, reviewed, ...change }));
  invite([]);
  return { root, invite, candidate: () => readFileSync(join(root, "candidate.json.gz")) };
}

function github(root, options = {}) {
  const data = options.bytes ?? pack(), name = options.tag ?? tag;
  const file = { id: 50, state: "uploaded", name: asset, size: data.length, digest: "sha256:" + digest(data), ...options.file };
  let reads = 0, refs = 0;
  const request = async (input, init) => {
    const url = new URL(input), path = url.pathname;
    if (url.hostname === "release-assets.githubusercontent.com") {
      assert.equal(init.headers, undefined);
      assert.equal(init.redirect, "error");
      return new Response(data);
    }
    assert.equal(url.origin, "https://api.github.com");
    assert.equal(init.redirect, "manual");
    const token = "/app/installations/30/access_tokens";
    const app = [token, "/app", base + "/installation"].includes(path);
    assert.equal(init.headers.authorization, app ? "Bearer app-secret" : "Bearer installation-secret");
    assert.equal(init.method, path === token ? "POST" : "GET");
    if (path === token) {
      assert.deepEqual(JSON.parse(init.body), { repository_ids: [40], permissions: { contents: "read" } });
      return Response.json({ permissions, token: "installation-secret", ...options.access });
    }
    if (path === "/app") return Response.json({ id: 10, slug: "obl-lands", permissions, ...options.app });
    if (path === base + "/installation") return Response.json({ id: 30, app_id: 10, repository_selection: "selected",
      account: { type: "User", id: 20, login: "w-s-bitcoin" }, permissions, ...options.install });
    if (path === "/installation/repositories") return Response.json({ total_count: 1, repositories: [
      { id: 40, full_name: repository, owner: { id: 20 }, private: false, ...options.repo }
    ] });
    if (path === base + "/releases/latest" && options.onlyPreviews) return new Response(null, { status: 404 });
    if (path === base + "/releases/latest" || path === base + "/releases/tags/" + name)
      return Response.json({ id: 60, draft: false, tag_name: name, prerelease: name.includes("-"),
        published_at: "2026-12-01", assets: [file], ...options.release, ...(reads++ ? options.changed : {}) });
    if (path === base + "/git/ref/tags/" + name) return Response.json({ ref: "refs/tags/" + name,
      object: refs++ && options.move ? { type: "commit", sha: "c".repeat(40) } :
        options.annotated ? { type: "tag", sha: "b".repeat(40) } : { type: "commit", sha: commit } });
    if (path === base + "/git/tags/" + "b".repeat(40)) return Response.json({ object: { type: "commit", sha: commit } });
    if (path.startsWith(base + "/contents/")) {
      assert.equal(url.search, "?ref=" + commit);
      assert.equal(init.headers.accept, "application/vnd.github.raw+json");
      return Response.json(path.endsWith("/land.json") ? options.manifest ?? manifest : options.coast ?? coast);
    }
    assert.equal(path, base + "/releases/assets/" + file.id);
    options.onDownload?.();
    return options.location ? Response.redirect(options.location) : new Response(data);
  };
  return scan(root, options.requested, id => {
    assert.equal(id, 10);
    return "app-secret";
  }, request);
}

test("contract: the App stages immutable packages and restores only the selected reviewed bytes offline", async t => {
  const { root, candidate, invite } = desk(t);
  const old = "v0.2.0-pilot.1", bytes = pack({ "game.js": "throw Error('old')" });
  const pilot = { tag: old, requested: old, annotated: true, bytes, location: "https://release-assets.githubusercontent.com/file" };
  const first = await github(root, pilot);
  assert.deepEqual(await github(root, pilot), first);
  const next = await github(root);
  assert.equal(next.tag, tag);
  assert.throws(candidate, { code: "ENOENT" });
  assert.throws(() => restore(root, tag, next.id), /reviewed/);
  const record = readFileSync(join(root, old, "receipt.json"), "utf8");
  assert.doesNotMatch(record, /secret|https:/);
  assert.equal(first.id, digest(record));
  invite([first.id, next.id]);
  restore(root, tag, next.id);
  assert.deepEqual(candidate(), pack());
  assert.deepEqual(restore(root, old, first.id), first);
  assert.deepEqual(candidate(), bytes);

  await assert.rejects(github(root, { annotated: true }), /identity changed/);
  await assert.rejects(github(root, { file: { id: 51 } }), /identity changed/);
  assert.throws(() => restore(root, old, next.id), /identity changed/);
  invite([next.id], { installationId: 31 });
  assert.throws(() => restore(root, tag, next.id), /invitation changed/);
  invite([next.id]);
  assert.throws(() => restore(root, old, first.id), /reviewed/);
  writeFileSync(join(root, tag, asset), bytes);
  assert.throws(() => restore(root, tag, next.id), /package or invitation changed/);
  assert.deepEqual(candidate(), bytes);
});

test("rule: wrong ownership, unsafe downloads and changed sources never enter the review directory", async t => {
  const { root, invite } = desk(t);
  for (const [options, reason] of [
    [{ requested: "../escape" }, /release tag/],
    [{ app: { permissions: { contents: "write" } } }, /read-only/],
    [{ install: { id: 31 } }, /installation/],
    [{ install: { suspended_at: "yesterday" } }, /installation/],
    [{ access: { permissions: { ...permissions, issues: "write" } } }, /read-only/],
    [{ repo: { owner: { id: 21 } } }, /public repository/],
    [{ repo: { id: 41 } }, /public repository/],
    [{ onlyPreviews: true }, /No stable release/],
    [{ release: { prerelease: true } }, /stable tag/],
    [{ release: { draft: true } }, /published/],
    [{ file: { size: maxDownload + 1 } }, /checksummed/],
    [{ location: "https://example.org/file" }, /download host/],
    [{ file: { digest: "sha256:" + "0".repeat(64) } }, /download changed/],
    [{ file: { size: 1 } }, /Oversized/],
    [{ changed: { id: 61 } }, /during inspection/],
    [{ move: true }, /during inspection/],
    [{ bytes: pack({}, "d".repeat(40)) }, /commit/],
    [{ manifest: { ...manifest, name: "Different" } }, /manifest/],
    [{ coast: {} }, /list changed/],
    [{ bytes: pack({ "pier.bin": "bm8=" }) }, /checksum/],
    [{ bytes: pack({ "../file": "extra" }) }, /Undeclared/]
  ]) await assert.rejects(github(root, options), reason);
  await assert.rejects(github(root, { onDownload: () => invite([], { ownerId: 21 }) }), /Invitation changed/);
  assert.deepEqual(readdirSync(root), ["invitation.json"]);
});
