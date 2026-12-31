// Shared operator release reader. Every scan requests read-only access to
// one pinned repository. Never send credentials to the download host.
import { lstatSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { signAppJwt } from "../worker/src/character-app.js";
import { asset, check, digest, inspectPackage, invitation, maxDownload, positive,
  ReleaseError, restore, stage, version } from "./land-package.mjs";

const readOnly = permissions => permissions?.contents === "read" && Object.entries(permissions)
  .every(([key, value]) => (key === "contents" || key === "metadata") && value === "read");
const commitId = value => typeof value === "string" && /^[a-f0-9]{40}$/.test(value);

async function read(response, limit) {
  check(response.status === 200 && response.body, "GitHub read failed (" + response.status + ")");
  let total = 0;
  const data = Buffer.alloc(limit);
  for await (const chunk of response.body) {
    check(total + chunk.length <= limit, "Oversized GitHub response");
    data.set(chunk, total);
    total += chunk.length;
  }
  return data.subarray(0, total);
}

async function github(request, jwt, pin) {
  const { repository } = pin, base = "/repos/" + repository;
  async function api(path, token, body, accept = "application/vnd.github+json") {
    const headers = { accept, authorization: "Bearer " + token, "user-agent": "obl-land-release" };
    if (body) headers["content-type"] = "application/json";
    return request("https://api.github.com" + path, { method: body ? "POST" : "GET", redirect: "manual",
      headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(accept === "application/octet-stream" ? 120000 : 20000) });
  }
  const json = async response => JSON.parse(await read(response, 2 * 1024 * 1024));
  const app = await json(await api("/app", jwt));
  check(app.id === pin.appId && app.slug === "obl-lands" && readOnly(app.permissions), "Expected read-only OBL Lands");
  const install = await json(await api(base + "/installation", jwt));
  check(install.id === pin.installationId && install.app_id === pin.appId && !install.suspended_at &&
    install.repository_selection === "selected" && readOnly(install.permissions) &&
    install.account?.type === "User" && install.account.id === pin.ownerId &&
    install.account.login === repository.split("/")[0], "Unexpected App installation");
  const access = await json(await api("/app/installations/" + pin.installationId + "/access_tokens", jwt,
    { repository_ids: [pin.repositoryId], permissions: { contents: "read" } }));
  check(access.token && readOnly(access.permissions), "Expected a read-only token");
  const { total_count, repositories } = await json(await api("/installation/repositories", access.token));
  const repo = repositories?.[0];
  check(total_count === 1 && repositories.length === 1 && repo?.id === pin.repositoryId &&
    repo.owner?.id === pin.ownerId && repo.full_name === repository && repo.private === false &&
    !repo.archived && !repo.disabled, "Expected the invited public repository");

  return {
    get: async path => {
      const response = await api(base + path, access.token);
      check(path !== "/releases/latest" || response.status !== 404,
        "No stable release found. Specify a published tag to inspect a prerelease.");
      return json(response);
    },
    source: async (file, commit) => json(await api(base + "/contents/" + file + "?ref=" + commit,
      access.token, null, "application/vnd.github.raw+json")),
    async download(file) {
      let response = await api(base + "/releases/assets/" + file.id, access.token, null, "application/octet-stream");
      if (response.status === 302) {
        const url = new URL(response.headers.get("location"));
        check(url.protocol === "https:" && url.host === "release-assets.githubusercontent.com" && !url.username && !url.password,
          "Unexpected download host");
        response = await request(url, { redirect: "error", signal: AbortSignal.timeout(120000) });
      }
      const data = await read(response, file.size);
      check(data.length === file.size && "sha256:" + digest(data) === file.digest, "Release download changed");
      return data;
    }
  };
}

// A starter has no release yet. Read the default branch on each side
// of the tree fetch. Only the invited installation can supply these reads.
export async function readStarter(pin, sign, request) {
  const { get } = await github(request, await sign(pin.appId), pin);
  async function tip() {
    const repo = await get(""), name = repo.default_branch;
    check(repo.id === pin.repositoryId && repo.full_name === pin.repository && repo.owner?.id === pin.ownerId &&
      repo.private === false && !repo.archived && !repo.disabled && typeof name === "string" && name &&
      name !== "." && name !== "..", "Unexpected starter repository");
    const branch = await get("/branches/" + encodeURIComponent(name));
    const commit = branch.commit;
    check(branch.name === name && commitId(commit?.sha) && commitId(commit.commit?.tree?.sha) &&
      Array.isArray(commit.parents) && !commit.parents.length, "Expected a single initial starter commit");
    return { name, commit: commit.sha, tree: commit.commit.tree.sha };
  }
  const start = await tip();
  const tree = await get("/git/trees/" + start.tree + "?recursive=1");
  const end = await tip();
  check(start.name === end.name && start.commit === end.commit && start.tree === end.tree &&
    tree.sha === start.tree, "Starter changed during inspection");
  return { commit: start.commit, tree };
}

async function target(get, tag) {
  const ref = await get("/git/ref/tags/" + tag);
  check(ref.ref === "refs/tags/" + tag && commitId(ref.object?.sha), "Unexpected tag");
  const object = ref.object.type === "tag" ? (await get("/git/tags/" + ref.object.sha)).object : ref.object;
  check(object?.type === "commit" && commitId(object.sha), "Expected a tagged commit");
  return { ref: ref.object.sha, commit: object.sha };
}

function releaseAsset(release, tag, asset, maxDownload) {
  check(positive(release.id) && release.draft === false && release.published_at &&
    release.tag_name === tag && typeof release.prerelease === "boolean", "Expected a published release");
  const found = release.assets.filter(row => row.name === asset);
  const file = found[0];
  check(found.length === 1 && positive(file.id) && file.state === "uploaded" && positive(file.size) &&
    file.size <= maxDownload && /^sha256:[a-f0-9]{64}$/.test(file.digest), "Expected one checksummed land package");
  return file;
}

export async function readRelease(pin, requested, credentials, request, format) {
  check(requested === undefined || version(requested), "Expected a release tag");
  const api = await github(request, await credentials(pin.appId), pin);
  const { get, download } = api;
  const release = await get(requested ? "/releases/tags/" + requested : "/releases/latest");
  const tag = requested ?? release.tag_name;
  check(version(tag) && (requested || (!tag.includes("-") && release.prerelease === false)), "Expected a stable tag");
  const file = releaseAsset(release, tag, format.asset, format.maxDownload);
  const { ref, commit } = await target(get, tag);
  const verified = await format.source(api, commit);
  const data = await download(file);

  // A published release or its tag can move during a large download.
  const final = await get("/releases/tags/" + tag);
  const current = releaseAsset(final, tag, format.asset, format.maxDownload);
  const end = await target(get, tag);
  check(final.id === release.id && final.prerelease === release.prerelease && file.id === current.id &&
    file.size === current.size && file.digest === current.digest && ref === end.ref && commit === end.commit,
    "Release changed during inspection");
  const receipt = { pin, tag, ref, commit, releaseId: release.id, prerelease: release.prerelease,
    assetId: file.id, sha256: file.digest.slice(7) };
  return { receipt, data, verified };
}

export async function scan(root, requested, credentials, request = fetch) {
  const { pin } = invitation(root);
  const { receipt, data, verified } = await readRelease(pin, requested, credentials, request, {
    asset, maxDownload,
    async source({ source }, commit) {
      const manifest = await source("land.json", commit);
      const coast = await source("coast-assets.json", commit);
      check(manifest && coast && typeof coast === "object" && !Array.isArray(coast), "Missing tagged source");
      return { manifest, coast };
    }
  });
  inspectPackage(data, receipt.commit, verified.manifest, verified.coast);
  return stage(root, receipt, data);
}

export async function credentials(id) {
  const file = process.env.OBL_LANDS_KEY_FILE;
  check(file, "Set OBL_LANDS_KEY_FILE");
  const stat = lstatSync(file);
  check(stat.isFile() && stat.uid === process.getuid() && !(stat.mode & 0o077), "Use an owner-only App key file");
  return signAppJwt(id, readFileSync(file, "utf8"));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [root, command, tag, id, ...extra] = process.argv.slice(2);
  try {
    check(root && !extra.length && (command === "scan" && id === undefined || command === "restore" && id),
      "Use <private directory> scan [tag] or <private directory> restore <tag> <reviewed ID>");
    const result = command === "scan" ? await scan(root, tag, credentials) : restore(root, tag, id);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    // Never print a remote response, temporary download URL or key contents.
    console.error(error instanceof ReleaseError ? error.message : "Cannot verify the release or private files");
    process.exitCode = 1;
  }
}
