// Offline OBL Lands replies shared by the Breakwater and native release tests.
import assert from "node:assert/strict";
import { digest } from "../../scripts/land-package.mjs";

export const pin = { appId: 10, ownerId: 20, installationId: 30, repositoryId: 40 };
export const permissions = { contents: "read", metadata: "read" };

export function githubRelease(options) {
  const { repository, asset, commit, tag: name, bytes: data } = options;
  const base = "/repos/" + repository;
  const file = { id: 50, state: "uploaded", name: asset, size: data.length, digest: "sha256:" + digest(data), ...options.file };
  let reads = 0, refs = 0, tips = 0;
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
      account: { type: "User", id: 20, login: repository.split("/")[0] }, permissions, ...options.install });
    if (path === "/installation/repositories") return Response.json({ total_count: 1, repositories: [
      { id: 40, full_name: repository, owner: { id: 20 }, private: false, ...options.repo }
    ] });
    if (path === base) return Response.json({ id: 40, full_name: repository, owner: { id: 20 },
      private: false, default_branch: "rock", ...options.repo });
    if (path === base + "/branches/rock") return Response.json({ name: "rock", commit: {
      sha: tips++ && options.move ? "c".repeat(40) : commit, parents: options.parents,
      commit: { tree: { sha: options.tree.sha } }
    } });
    if (options.tree?.sha && path === base + "/git/trees/" + options.tree.sha) {
      assert.equal(url.search, "?recursive=1");
      options.onTree?.();
      return Response.json(options.tree);
    }
    if (path === base + "/releases/latest" && options.onlyPreviews) return new Response(null, { status: 404 });
    if (path === base + "/releases/latest" || path === base + "/releases/tags/" + name)
      return Response.json({ id: 60, draft: false, tag_name: name, prerelease: name.includes("-"),
        published_at: "2026-12-01", assets: [file], ...options.release, ...(reads++ ? options.changed : {}) });
    if (path === base + "/git/ref/tags/" + name) return Response.json({ ref: "refs/tags/" + name,
      object: refs++ && options.move ? { type: "commit", sha: "c".repeat(40) } :
        options.annotated ? { type: "tag", sha: "b".repeat(40) } : { type: "commit", sha: commit } });
    if (path === base + "/git/tags/" + "b".repeat(40)) return Response.json({ object: { type: "commit", sha: commit } });
    if (path === base + "/git/trees/" + commit) {
      assert.equal(url.search, "?recursive=1");
      return Response.json(options.tree);
    }
    if (path.startsWith(base + "/contents/")) {
      assert.equal(url.search, "?ref=" + commit);
      assert.equal(init.headers.accept, "application/vnd.github.raw+json");
      return Response.json(path.endsWith("/land.json") ? options.manifest : options.coast);
    }
    assert.equal(path, base + "/releases/assets/" + file.id);
    options.onDownload?.();
    return options.location ? Response.redirect(options.location) : new Response(data);
  };
  return { request, sign: id => {
    assert.equal(id, 10);
    return "app-secret";
  } };
}
