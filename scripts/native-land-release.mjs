// Offline native source releases. Keep the operator's reviewed commit separate
// from the incoming archive. No package code, checkout hooks or deploys run here.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { gzipSync, gunzipSync } from "node:zlib";
import { check, digest } from "./land-package.mjs";
import { pathsFor } from "./native-land-source.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const limit = 32 * 1024 * 1024;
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

function sources(git, commit, paths) {
  check(/^[0-9a-f]{40}$/.test(commit) && git(["cat-file", "-t", commit]).toString().trim() === "commit",
    "Expected a full reviewed commit");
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
    files[path] = text.decode(data.subarray(start, offset));
    offset++;
  }
  return files;
}

// The SDK's api 1 package uses OBL's file order. An exact comparison of
// the uncompressed bytes also rejects duplicate keys and unlisted paths.
function encoded(land, commit, files) {
  const raw = Buffer.from(JSON.stringify({ api: 1, land, commit, files }));
  check(raw.length <= limit, "Oversized land source");
  return raw;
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
  return {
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
      const changes = paths.filter(path => files[path] !== original[path]);
      check(!changes.some(path => shared[land].includes(path)), "Shared source needs Core review");
      return transaction((db, state) => {
        check(state.active || !changes.length, "First release must match OBL");
        const sha256 = digest(data);
        // Staging the selected package again must not use up the rollback slot.
        const same = state.active && digest(stored(db, state.active).data) === sha256;
        const id = same ? state.active : receipt(state.revision, data);
        if (!same) {
          db.prepare("INSERT OR IGNORE INTO packages VALUES(?, ?, ?)").run(id, state.revision, data);
          stored(db, id);
        }
        return { land, commit, base, changes, id, sha256 };
      });
    },
    status: () => transaction((db, state) => state),
    select: id => transaction((db, state) => {
      const next = stored(db, id);
      if (state.active === id) return state;
      check(next.revision === state.revision, "Stale selection");
      if (state.active) stored(db, state.active);
      return switchTo(db, id, state.active);
    }),
    rollback: revision => transaction((db, state) => {
      check(state.previous && state.revision === revision, "No matching rollback");
      stored(db, state.previous);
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
  const counts = { pack: 2, stage: 3, status: 0, select: 1, rollback: 1, copy: 0 };
  check(dir && Object.hasOwn(counts, action) && args.length === counts[action],
    "Use <pack|stage|status|select|rollback|copy> <valhodl|dsb> <private directory> [arguments]");
  console.log(JSON.stringify(releaseDesk(land, dir)[action](...args), null, 2));
}
