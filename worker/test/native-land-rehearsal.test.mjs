// Only synthetic GameHost records. Both games use the same cold-start
// transfer protocol. No application routes, accounts or cloud bindings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import "./cloudflare-host.mjs";
import { keep } from "../src/games/keep.js";
import { rescue } from "../src/games/dsb-rescue.js";
import { pathsFor } from "../../scripts/native-land-source.mjs";
const { rehearsal } = await import("../../scripts/native-land-rehearsal.mjs");

const players = [{ id: 73, login: "test73" }, { id: 81, login: "test81" }];
const now = Date.now();

test("rule: native export scopes are disjoint and stop at the shared island boundary", () => {
  const page = readFileSync(new URL("../../src/index.html", import.meta.url), "utf8");
  const a = pathsFor("valhodl", page), b = pathsFor("dsb", page);
  assert.ok(a.includes("worker/src/games/keep.js") && a.includes("src/js/keep-progress.js"));
  assert.ok(b.includes("worker/src/games/dsb-rescue.js") && b.includes("src/js/rescue-shared.js"));
  assert.equal(a.some(path => b.includes(path)), false);
  for (const path of [...a, ...b]) assert.doesNotMatch(path, /\/(director|net|hud|game-host|index)\.js$/);
  assert.throws(() => pathsFor("other", page), /Choose/);
  assert.throws(() => pathsFor("dsb", page.replace("js/scene-dsb.js", "../outside.js")), /Unexpected/);
});

function fixture(kind) {
  const name = [kind.id, kind.venues[0], "v" + kind.version].join(":");
  const game = kind.create(now, {}, name);
  for (const [slot, player] of players.entries()) {
    game.join(player, now);
    if (kind === keep) {
      game.message(player, keep.parse({ t: "ship", k: "small", x: player.id, z: 10,
        yaw: 0, v: 0, hp: 7, sink: -1, helm: true }), now);
      game.message(player, keep.parse({ t: "hit", r: 0, n: 1, mine: true }), now);
    } else {
      const stray = game.save().sim.dogs[slot];
      game.message(player, rescue.parse({ t: "adopt", name: slot ? "Rain" : "Sun", sequence: 1,
        breed: stray[2], stray: [slot, stray[0]] }), now);
      assert.ok(game.stateFor(player, now).owner.result.ok);
    }
    game.leave(player, now);
  }
  const accounts = (game.accountWrites?.() ?? []).map(([id, row]) => [id, { ...row, name, at: now }]);
  return { game: { name, at: now, data: game.save() }, accounts };
}

// Exercise the actual game restore and returning-player paths. The Keep can
// discard expired ships on load, so check the objects the player would see.
function load(kind, rows) {
  const game = kind.create(now, {}, rows.game.name);
  assert.notEqual(game.restore(rows.game.data, now), false);
  if (kind === keep) {
    assert.deepEqual(rows.accounts, []);
    const saved = JSON.parse(rows.game.data);
    assert.ok(saved.sea?.length);
    assert.deepEqual(JSON.parse(game.save()).sea, saved.sea);
    assert.deepEqual(game.state().ships.map(s => [s[0], s[1], s[6]]),
      saved.ships.map(s => [s.owner, s.k, s.hp]));
  } else {
    const accounts = new Map(rows.accounts);
    for (const player of players) {
      const record = accounts.get(player.id);
      game.join(player, now, record);
      const owner = game.stateFor(player, now).owner;
      assert.deepEqual(owner.dog, record?.dog ?? null);
      assert.equal(owner.sequence, record?.sequence ?? 0);
      assert.deepEqual(owner.result, record?.result ?? null);
      game.leave(player, now);
    }
  }
  return game;
}

for (const [land, kind] of [["valhodl", keep], ["dsb", rescue]]) {
  test("contract: " + land + " resumes a sealed transfer and returns the latest saves after a reversal", t => {
    const initial = fixture(kind);
    const lab = rehearsal(land, initial, rows => load(kind, rows));
    t.after(lab.close);
    const closed = () => {
      for (const side of ["core", "land"]) {
        assert.throws(() => lab.read(side), /closed/);
        assert.throws(() => lab.update(side, rows => rows), /closed/);
      }
    };
    const id = lab.backup("core");
    closed();
    assert.equal(lab.backup("core"), id);
    assert.throws(() => lab.prepare("core", "0".repeat(64)), /Wrong checkpoint/);
    assert.throws(() => lab.recover("land", id), /Wrong checkpoint/);
    const backup = lab.archive(id);
    writeFileSync(backup, "{}");
    assert.throws(() => lab.prepare("core", id), /Changed backup/);
    assert.deepEqual(lab.phases(), ["frozen", "empty"]);
    lab.cancel("core", id);
    assert.deepEqual(lab.read("core"), initial);

    const cancelled = lab.backup("core");
    assert.deepEqual(lab.prepare("core", cancelled), initial);
    const copy = readFileSync(lab.archive(cancelled));
    writeFileSync(lab.archive(cancelled), "{}");
    assert.throws(() => lab.advance("core", cancelled), /Changed backup/);
    writeFileSync(lab.archive(cancelled), copy);
    closed();
    lab.cancel("core", cancelled);
    assert.deepEqual(lab.phases(), ["open", "empty"]);
    const move = lab.backup("core");
    assert.notEqual(move, cancelled);
    assert.throws(() => lab.prepare("core", cancelled), /Wrong checkpoint/);
    assert.deepEqual(lab.prepare("core", move), initial);
    assert.deepEqual(lab.prepare("core", move), initial);
    assert.equal(lab.advance("core", move), "sealed");
    assert.throws(() => lab.cancel("core", move), /after sealing/);
    unlinkSync(lab.archive(move));
    closed();
    assert.equal(lab.advance("core", move), "retired");
    closed();
    assert.throws(() => lab.advance("core", cancelled), /retired receipt/);
    assert.equal(lab.advance("core", move), "complete");
    assert.equal(lab.advance("core", move), "complete");
    assert.deepEqual(lab.read("land"), initial);

    lab.update("land", rows => {
      if (kind === keep) {
        const game = load(kind, rows), player = players[0];
        game.join(player, now);
        game.message(player, keep.parse({ t: "ship", k: "small", off: 1 }), now);
        game.leave(player, now);
        rows.game.data = game.save();
      } else {
        rows.accounts = rows.accounts.filter(([id]) => id !== players[0].id);
      }
      return rows;
    });
    const latest = lab.read("land");
    if (kind === keep) {
      assert.equal(JSON.parse(initial.game.data).ships.length, 2);
      assert.deepEqual(JSON.parse(latest.game.data).ships.map(s => s.owner), [81]);
    } else {
      assert.equal(initial.accounts.length, 2);
      assert.deepEqual(latest.accounts.map(([id]) => id), [81]);
    }
    assert.equal(lab.advance("core", move), "complete");
    assert.deepEqual(lab.read("land"), latest);
    const reverse = lab.backup("land");
    assert.deepEqual(lab.recover("land", reverse), latest);
    assert.throws(() => lab.prepare("land", move), /Wrong checkpoint/);
    lab.prepare("land", reverse);
    assert.equal(lab.advance("land", reverse), "sealed");
    assert.equal(lab.advance("land", reverse), "retired");
    assert.equal(lab.advance("land", reverse), "complete");
    assert.deepEqual(lab.phases(), ["open", "retired"]);
    assert.deepEqual(lab.read("core"), latest);
    assert.deepEqual(lab.recover("core", cancelled), initial);
    assert.deepEqual(lab.read("core"), latest);
  });
}
