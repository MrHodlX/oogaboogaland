// Offline, single-operator rehearsal. Only the fixture can create a world.
// Two fresh SQLite stores or local Worker fixtures. No player endpoint or live database.
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const names = { valhodl: "keep:keep:v1", dsb: "dsb-rescue:dsb:v1" };
const hash = raw => createHash("sha256").update(raw).digest("hex");
const check = (ok, reason) => { if (!ok) throw Error(reason); };
const target = from => {
  check(from === "core" || from === "land", "Unknown store");
  return from === "core" ? "land" : "core";
};

// Each operation reopens the store. A phase and its game and account rows
// change in one statement. There is no transaction across the two hosts.
function store(file, initial) {
  // Restarted operators use the Worker stores and never open a Node database.
  const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite");
  function access(fn) {
    const db = new DatabaseSync(file);
    try { return fn(db); } finally { db.close(); }
  }
  access(db => {
    db.exec("CREATE TABLE checkpoint (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL) STRICT");
    db.prepare("INSERT INTO checkpoint VALUES(1, ?)").run(JSON.stringify(initial));
  });
  return {
    read: () => access(db => JSON.parse(db.prepare("SELECT value FROM checkpoint WHERE id=1").get().value)),
    write: value => access(db => db.prepare("UPDATE checkpoint SET value=? WHERE id=1").run(JSON.stringify(value)))
  };
}

function verifier(land, decode) {
  check(Object.hasOwn(names, land), "Unknown native land");
  const name = names[land];
  return rows => {
    check(rows.game.name === name && Array.isArray(rows.accounts) &&
      rows.accounts.every(([id, row]) => Number.isSafeInteger(id) && id > 0 && row.name === name) &&
      new Set(rows.accounts.map(([id]) => id)).size === rows.accounts.length, "Mismatched native rows");
    // A game may advance its clock or normalise a save while loading it.
    // Verify a detached copy so the receipt always covers the original.
    decode(structuredClone(rows));
    return rows;
  };
}

// Restart the operator without creating, seeding or owning either store.
// Only the original rehearsal owns cleanup of the temporary archive.
export function resume(land, stores, { run, dir }, decode) {
  const verify = verifier(land, decode), name = names[land];
  const archive = id => {
    check(typeof id === "string" && /^[a-f0-9]{64}$/.test(id), "Invalid receipt");
    return join(dir, id + ".json");
  };
  function inspect(snapshot, from, id) {
    check(hash(JSON.stringify(snapshot)) === id && snapshot.run === run && snapshot.name === name &&
      snapshot.from === from && snapshot.version === 1, "Wrong checkpoint");
    return verify(snapshot.rows);
  }
  function recover(from, id) {
    const raw = readFileSync(archive(id));
    check(hash(raw) === id, "Changed backup");
    return inspect(JSON.parse(raw), from, id);
  }
  async function backup(from) {
    const other = await stores[target(from)].read();
    let source = await stores[from].read();
    check(other.phase === "empty" || other.phase === "retired", "Destination occupied");
    if (source.phase === "open") {
      const snapshot = { version: 1, run, name, from, move: randomUUID(), rows: verify(source.rows) };
      await stores[from].write({ phase: "frozen", snapshot }, source);
      source = await stores[from].read();
    }
    check(source.phase === "frozen", "Source unavailable");
    const raw = JSON.stringify(source.snapshot), id = hash(raw);
    try { writeFileSync(archive(id), raw, { flag: "wx", mode: 0o600 }); }
    catch (error) { if (error.code !== "EEXIST") throw error; }
    recover(from, id);
    return id;
  }
  async function prepare(from, id) {
    const to = target(from), source = await stores[from].read(), destination = await stores[to].read();
    check(source.phase === "frozen", "Expected frozen source");
    inspect(source.snapshot, from, id);
    const rows = recover(from, id);
    if (destination.phase === "prepared") return inspect(destination.snapshot, from, id);
    check(destination.phase === "empty" || destination.phase === "retired", "Destination occupied");
    await stores[to].write({ phase: "prepared", snapshot: { ...source.snapshot, rows } }, destination);
    return inspect((await stores[to].read()).snapshot, from, id);
  }
  async function cancel(from, id) {
    const to = target(from), source = await stores[from].read(), destination = await stores[to].read();
    check(source.phase === "frozen" && ["empty", "retired", "prepared"].includes(destination.phase),
      "Cannot cancel after sealing");
    const rows = inspect(source.snapshot, from, id);
    if (destination.phase === "prepared") {
      inspect(destination.snapshot, from, id);
      await stores[to].write({ phase: "empty" }, destination);
    }
    await stores[from].write({ phase: "open", rows }, source);
  }
  // One durable step per call. After sealing, resume with the same receipt
  // even without the archive. Never open the target until the source retires.
  async function advance(from, id) {
    const to = target(from), source = await stores[from].read(), destination = await stores[to].read();
    if (source.phase === "retired") {
      check(source.id === id, "Wrong retired receipt");
      if (destination.phase === "open" && destination.id === id) return "complete";
      check(destination.phase === "sealed", "Expected sealed target");
      const rows = inspect(destination.snapshot, from, id);
      await stores[to].write({ phase: "open", rows, id }, destination);
      return "complete";
    }
    check(source.phase === "frozen", "Expected frozen source");
    inspect(source.snapshot, from, id);
    check(["prepared", "sealed"].includes(destination.phase), "Target unprepared");
    inspect(destination.snapshot, from, id);
    if (destination.phase === "prepared") {
      recover(from, id);
      await stores[to].write({ ...destination, phase: "sealed" }, destination);
      return "sealed";
    }
    await stores[from].write({ phase: "retired", id }, source);
    return "retired";
  }
  return { backup, prepare, cancel, advance, recover, archive };
}

export function rehearsal(land, initial, decode, workers) {
  const verify = verifier(land, decode);
  verify(initial);
  const dir = mkdtempSync(join(tmpdir(), "obl-native-"));
  const session = { dir, run: randomUUID() };
  const stores = workers || {
    core: store(join(dir, "core.sqlite"), { phase: "open", rows: initial }),
    land: store(join(dir, "land.sqlite"), { phase: "empty" })
  };
  const moves = { ...resume(land, stores, session, decode), close: () => rmSync(dir, { recursive: true, force: true }) };
  // Worker fixtures read and change the world through GameHost itself.
  if (workers) return { ...moves, session };
  function writable(host) {
    const state = stores[host].read();
    check(state.phase === "open", "Store closed");
    return state;
  }
  return {
    ...moves,
    read: host => writable(host).rows,
    update(host, change) {
      const state = writable(host);
      stores[host].write({ ...state, rows: verify(change(state.rows)) });
    },
    phases: () => [stores.core.read().phase, stores.land.read().phase]
  };
}
