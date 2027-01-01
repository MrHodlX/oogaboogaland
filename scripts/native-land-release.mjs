// Offline native source releases. Keep the operator's reviewed commit separate
// from the incoming archive. No package code, checkout hooks or deploys run here.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath } from "node:url";
import { gzipSync, gunzipSync } from "node:zlib";
import { check, digest } from "./land-package.mjs";
import { limit, syntax } from "./native-owner/package.mjs";
import { ownerFiles, ownerTemplates } from "./native-land-owner.mjs";
import { pathsFor, sceneFor } from "./native-land-source.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const shared = {
  valhodl: ["src/js/keep-progress.js"],
  dsb: ["src/js/studio-catalogue.js", "src/js/studio-stage.js", "src/js/rescue-shared.js", "worker/src/rescue-routes.js"]
};

// Read committed blobs directly. Never follow a checkout symlink, use a
// working-tree filter, or ask a remote to supply missing objects.
function repository(dir) {
  const env = { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_NO_LAZY_FETCH: "1", GIT_NO_REPLACE_OBJECTS: "1", GIT_ALLOW_PROTOCOL: "" };
  const git = (args, input) => execFileSync("git", args, { cwd: dir, env, input, maxBuffer: limit });
  check(git(["rev-parse", "--show-toplevel"]).toString().trim() === realpathSync(dir), "Use a local repository root");
  return git;
}

function reviewedCommit(git, commit) {
  check(/^[0-9a-f]{40}$/.test(commit) && git(["cat-file", "-t", commit]).toString().trim() === "commit",
    "Expected a full reviewed commit");
}

function sources(git, commit, paths, binary = false) {
  reviewedCommit(git, commit);
  const tree = git(["ls-tree", "-r", commit, "--", ...paths]).toString().trimEnd().split("\n");
  const blobs = new Map();
  for (const row of tree) {
    const match = /^100644 blob ([a-f0-9]{40})\t(.+)$/.exec(row);
    check(match, "Expected regular committed files");
    blobs.set(match[2], match[1]);
  }
  check(blobs.size === paths.length && paths.every(path => blobs.has(path)), "Missing land source");
  const data = git(["cat-file", "--batch"], paths.map(path => blobs.get(path)).join("\n") + "\n");
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }), files = {};
  let offset = 0;
  for (const path of paths) {
    const start = data.indexOf(10, offset) + 1;
    const [id, type, size] = data.toString("ascii", offset, start - 1).split(" ");
    offset = start + Number(size);
    check(id === blobs.get(path) && type === "blob" && Number(size) > 0 && data[offset] === 10,
      "Incomplete committed source");
    const bytes = data.subarray(start, offset);
    files[path] = binary ? bytes : text.decode(bytes);
    offset++;
  }
  return files;
}

// The same baseline as the first-release desk, including committed tooling.
export function ownerSnapshot(land, commit, core = root) {
  const git = repository(core);
  reviewedCommit(git, commit);
  check(git(["rev-parse", "HEAD"]).toString().trim() === commit, "Check out the approved OBL commit");
  const paths = pathsFor(land, git(["cat-file", "blob", commit + ":src/index.html"]).toString());
  const templates = sources(git, commit, Object.values(ownerTemplates), true);
  return { ...sources(git, commit, paths, true), ...ownerFiles(land, commit, paths, path => templates[path], true) };
}

function treeEntries(tree) {
  check(tree?.truncated === false && Array.isArray(tree.tree), "Incomplete Git tree");
  const entries = new Map(tree.tree.map(row => [row.path, row]));
  check(entries.size === tree.tree.length, "Duplicate tree entry");
  return entries;
}

// Compare Git's blob identifier for the exact bytes, including the blob header.
function matchesBlob(entry, bytes) {
  return entry?.type === "blob" && entry.mode === "100644" &&
    entry.sha === createHash("sha1").update("blob " + Buffer.byteLength(bytes) + "\0").update(bytes).digest("hex");
}

function checkStarter(tree, files) {
  const entries = treeEntries(tree), dirs = new Set();
  for (const [path, bytes] of Object.entries(files)) {
    check(matchesBlob(entries.get(path), bytes), "Missing or changed starter file " + path);
    entries.delete(path);
    for (let dir = dirname(path); dir !== "."; dir = dirname(dir)) dirs.add(dir);
  }
  for (const dir of dirs) {
    const row = entries.get(dir);
    check(row?.type === "tree" && row.mode === "040000", "Missing or changed starter directory " + dir);
    entries.delete(dir);
  }
  check(!entries.size, "Unexpected starter entries");
}

// Read the same committed page and blobs as the source review, in page order.
export function snapshotScene(land, commit) {
  const git = repository(root);
  reviewedCommit(git, commit);
  const { group, paths } = sceneFor(land, git(["cat-file", "blob", commit + ":src/index.html"]).toString());
  return { group, files: sources(git, commit, paths) };
}

// Build from committed OBL modules only. The archive contributes neither
// paths nor code. Keep each batch below the Git reader's buffer limit.
export function snapshotWorker(commit, directory) {
  const git = repository(root);
  reviewedCommit(git, commit);
  // Contributor access imports the generated cast. Include the normal
  // generator and its reviewed inputs, including the fallback portraits.
  const inputs = ["worker/src", "src/js", "src/characters", "src/characters-baked", "src/character-fallbacks.json",
    "src/ooga-chat/ooga-chat-faces.js", "src/ooga-chat/art", "package.json", "worker/package.json",
    "scripts/characters.mjs", "scripts/character-bake.mjs", "scripts/character-fallbacks.mjs",
    "scripts/character-default.mjs", "scripts/character-identity.mjs", "scripts/character-helpers.mjs",
    "scripts/character-parts.js", "scripts/distribution-icons.mjs", "test/browser.mjs"];
  const rows = git(["ls-tree", "-rl", commit, "--", ...inputs]).toString().trimEnd().split("\n");
  const paths = [];
  let bytes = 0;
  function flush() {
    const files = sources(git, commit, paths, true);
    for (const path of paths) {
      const file = join(directory, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, files[path], { flag: "wx" });
    }
    paths.length = bytes = 0;
  }
  for (const row of rows) {
    const match = /^100644 blob [a-f0-9]{40} +(\d+)\t((?:[\w-]+\/)*[\w.-]+\.[\w-]+)$/.exec(row);
    check(match, "Unexpected OBL module");
    if (match[2].startsWith("src/ooga-chat/art/") && !match[2].endsWith(".png")) continue;
    const size = Number(match[1]) + 80;
    check(size <= limit, "Oversized OBL module");
    if (bytes + size > limit) flush();
    paths.push(match[2]);
    bytes += size;
  }
  flush();
}

// The SDK's api 1 package uses OBL's file order. An exact comparison of
// the uncompressed bytes also rejects duplicate keys and unlisted paths.
function encoded(land, commit, files) {
  const raw = Buffer.from(JSON.stringify({ api: 1, land, commit, files }));
  check(raw.length <= limit, "Oversized land source");
  return raw;
}

// Diff only known paths in a private directory. Keep Git out of the
// surrounding checkout and never use its index, filters or diff drivers.
function reviewPatch(dir, changes, original, files) {
  if (!changes.length) return null;
  const cwd = mkdtempSync(join(realpathSync(dir), "review-"));
  try {
    for (const [side, contents] of [["a", original], ["b", files]]) {
      for (const path of changes) {
        const file = join(cwd, side, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, contents[path], { flag: "wx", mode: 0o600 });
      }
    }
    const result = spawnSync("git", ["diff", "--no-index", "--no-prefix", "--binary", "--no-renames",
      "--no-textconv", "--no-ext-diff", "--no-color", "--", "a", "b"], { cwd, maxBuffer: limit * 4,
      env: { PATH: process.env.PATH, GIT_CEILING_DIRECTORIES: dirname(cwd), GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: "/dev/null", GIT_ALLOW_PROTOCOL: "" } });
    // --no-index exits 1 for a difference. Never publish partial output.
    check(!result.error && result.status === 1 && !result.stderr.length && result.stdout.length, "Cannot prepare review patch");
    const path = join(cwd, "update.patch");
    writeFileSync(path, result.stdout, { flag: "wx", mode: 0o600 });
    return { path, sha256: digest(result.stdout) };
  } finally {
    for (const side of ["a", "b"]) rmSync(join(cwd, side), { recursive: true, force: true });
  }
}

// Both tags have passed the stable release check.
function newer(tag, prior) {
  const a = tag.slice(1).split("."), b = prior.slice(1).split(".");
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return BigInt(a[i]) > BigInt(b[i]);
  return false;
}

export function releaseDesk(land, dir, core = root) {
  const stat = lstatSync(dir);
  check(stat.isDirectory() && stat.uid === process.getuid() && !(stat.mode & 0o077), "Use a private release directory");
  const git = repository(core), head = git(["rev-parse", "HEAD"]).toString().trim();
  const paths = pathsFor(land, git(["cat-file", "blob", head + ":src/index.html"]).toString());
  check(shared[land].every(path => paths.includes(path)), "Review changed shared paths with Core");
  const original = sources(git, head, paths), base = digest(JSON.stringify(original));
  const file = join(dir, land + ".sqlite");
  const receipt = (revision, data) => digest(JSON.stringify([land, base, revision, digest(data)]));

  // Every command reopens just this land. Retain the package and the
  // selection in one private database, entirely separate from game saves.
  function transaction(change) {
    const info = lstatSync(file, { throwIfNoEntry: false });
    check(!info || info.isFile(), "Invalid release store");
    const db = new DatabaseSync(file);
    try {
      db.exec("BEGIN IMMEDIATE");
      db.exec("CREATE TABLE IF NOT EXISTS packages (id TEXT PRIMARY KEY, revision TEXT NOT NULL, data BLOB NOT NULL) STRICT");
      db.exec("CREATE TABLE IF NOT EXISTS incoming (tag TEXT PRIMARY KEY, receipt TEXT NOT NULL, id TEXT NOT NULL) STRICT");
      db.exec("CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, baseline TEXT NOT NULL, core TEXT NOT NULL) STRICT");
      db.exec("CREATE TABLE IF NOT EXISTS selection (id INTEGER PRIMARY KEY CHECK(id=1), " +
        "land TEXT NOT NULL, base TEXT NOT NULL, revision TEXT NOT NULL, active TEXT, previous TEXT) STRICT");
      db.prepare("INSERT OR IGNORE INTO selection VALUES(1, ?, ?, 'initial', NULL, NULL)").run(land, base);
      const state = db.prepare("SELECT land, base, revision, active, previous FROM selection").get();
      check(state.land === land && state.base === base, "Different land or OBL baseline");
      const result = change(db, { ...state });
      db.exec("COMMIT");
      return result;
    } finally {
      db.close(); // An interrupted change rolls back.
    }
  }
  function stored(db, id) {
    const row = db.prepare("SELECT revision, data FROM packages WHERE id=?").get(id);
    check(row && receipt(row.revision, row.data) === id, "Missing or changed release");
    return row;
  }
  function switchTo(db, active, previous) {
    const revision = randomUUID();
    db.prepare("UPDATE selection SET revision=?, active=?, previous=? WHERE id=1").run(revision, active, previous);
    return { land, base, revision, active, previous };
  }
  function starter(db, pin, commit) {
    db.exec("CREATE TABLE IF NOT EXISTS starter (id INTEGER PRIMARY KEY CHECK(id=1), proof TEXT NOT NULL) STRICT");
    // Keep the original decision on a retry. A different baseline needs a fresh desk.
    if (commit) {
      const first = db.prepare("SELECT receipt FROM incoming ORDER BY rowid LIMIT 1").get();
      if (first) {
        const previous = JSON.parse(first.receipt);
        check(previous.commit === commit && isDeepStrictEqual(previous.pin, pin), "Different first owner release");
      }
      db.prepare("INSERT OR IGNORE INTO starter VALUES(1, ?)").run(JSON.stringify({ land, pin, source: head, commit }));
    }
    const row = db.prepare("SELECT proof FROM starter WHERE id=1").get();
    check(row, "Run owner preflight before release intake");
    const proof = JSON.parse(row.proof);
    check(proof.land === land && proof.source === head && /^[a-f0-9]{40}$/.test(proof.commit) &&
      isDeepStrictEqual(proof.pin, pin) && (!commit || proof.commit === commit),
      "Different verified starter, invitation or OBL commit");
    return proof.commit;
  }
  function pendingOwner(db, state, id, row) {
    const last = db.prepare("SELECT id, receipt FROM incoming ORDER BY rowid DESC LIMIT 1").get();
    if (!last) return false;
    check(last.id === id && row.revision === state.revision, "Stale owner candidate");
    const incoming = JSON.parse(last.receipt);
    starter(db, incoming.pin);
    check(digest(row.data) === incoming.sha256 && git(["rev-parse", "HEAD"]).toString().trim() === head,
      "Owner release or baseline changed");
    return true;
  }
  function matchSource(id, data, commit, exact) {
    reviewedCommit(git, commit);
    const index = git(["cat-file", "blob", commit + ":src/index.html"]).toString();
    check(pathsFor(land, index).join() === paths.join(), "Review changed OBL source list");
    const raw = gunzipSync(data, { maxOutputLength: limit }), owner = JSON.parse(raw).commit;
    check(/^[0-9a-f]{40}$/.test(owner) && raw.equals(encoded(land, owner, sources(git, commit, paths))),
      "Selection differs from reviewed OBL source");
    if (exact && commit !== head) {
      check(git(["show", "-s", "--format=%P", commit]).toString().trim() === head,
        "Review one commit directly on the OBL baseline");
      const changed = git(["diff-tree", "--no-commit-id", "--no-renames", "--ignore-submodules=none",
        "-r", "-z", "--name-only", head, commit, "--"]).toString().split("\0").filter(Boolean);
      check(changed.length && changed.every(path => paths.includes(path)), "Expected only land changes");
    }
    return { land, source: id, owner, core: commit };
  }
  function approval(db, id) {
    const row = db.prepare("SELECT baseline, core FROM reviews WHERE id=?").get(id);
    if (!row && !db.prepare("SELECT 1 FROM incoming WHERE id=?").get(id)) return null;
    check(row?.baseline === head && row.core, "Missing owner review or different baseline");
    return row.core;
  }
  function stage(commit, data, files, incoming, revision) {
    const changes = paths.filter(path => files[path] !== original[path]);
    check(!changes.some(path => shared[land].includes(path)), "Shared source needs Core review");
    return transaction((db, state) => {
      if (incoming) {
        check(state.revision === revision && git(["rev-parse", "HEAD"]).toString().trim() === head,
          "Selection or Core changed during inspection");
        const verified = starter(db, incoming.pin);
        const last = db.prepare("SELECT receipt, id FROM incoming ORDER BY rowid DESC LIMIT 1").get();
        check((last && state.active) || commit === verified, "First release must use the verified starter commit");
        if (last) {
          const prior = JSON.parse(last.receipt);
          check(isDeepStrictEqual(prior.pin, incoming.pin), "Different owner invitation");
          if (prior.tag === incoming.tag) {
            check(isDeepStrictEqual(prior, incoming), "Published tag or package changed");
            const row = stored(db, last.id);
            check(digest(row.data) === incoming.sha256, "Changed candidate");
            const status = last.id === state.active ? "current" : row.revision === revision ? "pending" : "held";
            return { land, tag: incoming.tag, id: last.id, changes, status };
          }
          check(newer(incoming.tag, prior.tag), "Expected a newer stable release");
        } else check(!changes.length, "First release must match OBL");
      }
      check(state.active || !changes.length, "First release must match OBL");
      const sha256 = digest(data);
      // Staging the selected package again must not use up the rollback slot.
      const same = state.active && digest(stored(db, state.active).data) === sha256;
      const id = same ? state.active : receipt(state.revision, data);
      if (!same) {
        db.prepare("INSERT OR IGNORE INTO packages VALUES(?, ?, ?)").run(id, state.revision, data);
        stored(db, id);
      }
      if (incoming) {
        db.prepare("INSERT INTO incoming VALUES(?, ?, ?)").run(incoming.tag, JSON.stringify(incoming), id);
        return { land, tag: incoming.tag, id, changes, status: same ? "current" : "pending" };
      }
      return { land, commit, base, changes, id, sha256 };
    });
  }
  return {
    source: head,
    verifyStarter(pin, commit, tree) {
      checkStarter(tree, ownerSnapshot(land, head, core));
      return transaction(db => {
        starter(db, pin, commit);
        return { land, source: head, commit, status: "verified" };
      });
    },
    ownerRevision: pin => transaction((db, state) => {
      starter(db, pin);
      return state.revision;
    }),
    pack(repo, commit) {
      const files = sources(repository(repo), commit, paths);
      const data = gzipSync(encoded(land, commit, files), { level: 9 });
      check(data.length <= limit, "Oversized archive");
      const archive = join(dir, land + "-" + commit + ".json.gz");
      writeFileSync(archive, data, { flag: "wx", mode: 0o600 });
      return { archive, sha256: digest(data) };
    },
    stage(repo, commit, archive) {
      const info = lstatSync(archive);
      check(info.isFile() && info.size > 0 && info.size <= limit, "Expected a bounded release file");
      const data = readFileSync(archive), files = sources(repository(repo), commit, paths);
      check(gunzipSync(data, { maxOutputLength: limit }).equals(encoded(land, commit, files)),
        "Package differs from reviewed source");
      return stage(commit, data, files);
    },
    receive(incoming, data, tree, revision) {
      const { commit, sha256 } = incoming;
      check(data.length <= limit && digest(data) === sha256, "Changed candidate");
      const blobs = treeEntries(tree);
      const raw = gunzipSync(data, { maxOutputLength: limit }), files = JSON.parse(raw).files;
      check(files && isDeepStrictEqual(Object.keys(files), paths) && raw.equals(encoded(land, commit, files)),
        "Unexpected native package");
      for (const path of paths) {
        const entry = blobs.get(path), text = files[path];
        check(typeof text === "string" && text.length && text.isWellFormed() && matchesBlob(entry, text),
          "Source differs from tagged file " + path);
        if (text !== original[path]) syntax(path, text);
      }
      return stage(commit, data, files, incoming, revision);
    },
    preview(id) {
      const data = transaction(db => stored(db, id).data);
      const { commit, files } = JSON.parse(gunzipSync(data, { maxOutputLength: limit }));
      const directory = mkdtempSync(join(dir, "preview-"));
      for (const path of paths) {
        const file = join(directory, path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, files[path], { flag: "wx" });
      }
      return { land, id, commit, directory, sha256: digest(data) };
    },
    status: () => transaction((db, state) => state),
    patch(id) {
      const data = transaction((db, state) => {
        const row = stored(db, id);
        check(pendingOwner(db, state, id, row), "Expected a verified owner release");
        return row.data;
      });
      const { commit, files } = JSON.parse(gunzipSync(data, { maxOutputLength: limit }));
      const changes = paths.filter(path => original[path] !== files[path]);
      return { land, id, owner: commit, baseline: head, changes, patch: reviewPatch(dir, changes, original, files) };
    },
    review(id, commit, previous = false) {
      return transaction((db, state) => {
        check(id && id === (previous ? state.previous : state.active), "Stale release selection");
        const approved = approval(db, id);
        check(!approved || approved === commit, "Expected the approved owner review commit");
        return matchSource(id, stored(db, id).data, commit, !!approved);
      });
    },
    select: (id, commit) => transaction((db, state) => {
      const next = stored(db, id);
      if (state.active === id) {
        check(approval(db, id) === (commit ?? null), "Expected the approved owner review commit");
        return state;
      }
      check(next.revision === state.revision, "Stale selection");
      if (pendingOwner(db, state, id, next)) {
        matchSource(id, next.data, commit, true);
        db.prepare("INSERT INTO reviews VALUES(?, ?, ?)").run(id, head, commit);
      } else check(commit === undefined, "Expected a verified owner release");
      if (state.active) stored(db, state.active);
      return switchTo(db, id, state.active);
    }),
    rollback: revision => transaction((db, state) => {
      check(state.previous && state.revision === revision, "No matching rollback");
      const previous = stored(db, state.previous), approved = approval(db, state.previous);
      if (approved) matchSource(state.previous, previous.data, approved, true);
      return switchTo(db, state.previous, null);
    }),
    copy() {
      const { id, data } = transaction((db, state) => {
        check(state.active, "No release selected");
        return { id: state.active, data: stored(db, state.active).data };
      });
      const archive = join(dir, id + ".json.gz");
      writeFileSync(archive, data, { flag: "wx", mode: 0o600 });
      return { archive, id, sha256: digest(data) };
    }
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action, land, dir, ...args] = process.argv.slice(2);
  const counts = { pack: 2, stage: 3, preview: 1, patch: 1, status: 0, select: 1, rollback: 1, copy: 0 };
  check(dir && Object.hasOwn(counts, action) && (args.length === counts[action] || action === "select" && args.length === 2),
    "Use <pack|stage|preview|patch|status|select|rollback|copy> <valhodl|dsb> <private directory> [arguments]");
  console.log(JSON.stringify(releaseDesk(land, dir)[action](...args), null, 2));
}
