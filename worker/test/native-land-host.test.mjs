// The browser-free lane exercises Core ownership with no developer tools or network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryD1 } from "./cloudflare-host.mjs";
import { gameObject, lands } from "../src/native/gateway.js";
import { gamePageStatus } from "../src/native/page.js";
import { privateHost, privateKind } from "../src/native/host.js";
import { forgetGameAccounts } from "../src/game-summaries.js";
import { keep } from "../src/games/keep.js";
import { rescue } from "../src/games/dsb-rescue.js";
const { ValhodlRecords, RescueAdmission } = await import("../src/native/core.js");

const pin = "a".repeat(64);
const request = new Request("https://example.test/game/keep/keep?private=1", { headers: {
  "x-player-id": "19", "x-player-login": "test19", "x-player-contributor": "1", "x-game-session": "fixture",
  "x-native-release": "ignore", "x-transfer-secret": "private", cookie: "private", authorization: "private"
} });

test("rule: a stale tab cannot replace a player after a native release switch", () => {
  const version = "b".repeat(64), updated = "c".repeat(64);
  for (const [land, { name, key }] of Object.entries(lands)) {
    const env = {}, entry = key + "_PAGE", worker = key + "_RELEASE";
    const status = (...values) => {
      const url = new URL("https://example.test/game?many=1");
      for (const value of values) url.searchParams.append("gameVersion", value);
      return gamePageStatus(env, name, url);
    };
    assert.equal(status(), "current");
    assert.equal(status(version), "stale");
    assert.equal(status(""), "invalid");
    env[worker] = pin;
    assert.equal(status(), "current");
    env[entry] = land + ":" + pin + ":" + version;
    assert.equal(status(version), "current");
    assert.equal(status(), "stale");
    assert.equal(status(updated), "stale");
    for (const query of [[""], [version, version], [updated, version]])
      assert.equal(status(...query), "invalid");
    env[worker] = updated;
    assert.equal(status(version), "invalid");
    env[entry] = land + ":" + updated + ":" + updated;
    assert.equal(status(version), "stale");
    assert.equal(status(updated), "current");
    env[entry] = "other:" + updated + ":" + updated;
    assert.equal(status(updated), "invalid");
    env[entry] = land + ":" + updated + ":wrong";
    assert.equal(status("wrong"), "invalid");
    assert.equal(status(updated), "invalid");
    delete env[worker];
    assert.equal(status(updated), "invalid");
    assert.equal(gamePageStatus(env, "other:table:v1", new URL(request.url)), "current");
  }
});

test("contract: only a pinned game changes owners and only the rescue service sees the session proof", async () => {
  const original = { idFromName: name => name, get: name => name };
  for (const spec of Object.values(lands)) {
    const env = { GAMES: original, [spec.key + "_GAMES"]: {
      getByName(name) {
        assert.equal(name, spec.name);
        return { fetch(url, { headers }) { return Response.json({ url, fields: Object.fromEntries(headers) }); } };
      }
    } };
    assert.equal(gameObject(env, spec.name), spec.name);
    env[spec.key + "_RELEASE"] = pin;
    const { url, fields } = await (await gameObject(env, spec.name).fetch(request)).json();
    assert.equal(new URL(url).search, "");
    assert.deepEqual(fields, {
      "x-player-id": "19", "x-player-login": "test19", "x-player-contributor": "1",
      "x-native-release": pin, "x-game-name": spec.name, upgrade: "websocket",
      ...(spec === lands.dsb ? { "x-game-session": "fixture" } : {})
    });
    assert.equal(gameObject(env, "island:hub:v1"), "island:hub:v1");
    assert.equal((await gameObject(env, spec.name + "0").fetch(request)).status, 503);
    env[spec.key + "_RELEASE"] = "";
    assert.equal((await gameObject(env, spec.name).fetch(request)).status, 503);
  }
});

test("rule: a lost DSB binding cannot create a second world or confirm a permanent deletion", async () => {
  const env = { GAMES: { idFromName: name => name, get: () => ({ forgetAccount: () => true }) }, DSB_RELEASE: pin };
  assert.equal((await gameObject(env, lands.dsb.name).fetch(request)).status, 503);
  await assert.rejects(forgetGameAccounts(env, 19, [], true), /Permanent game/);
  let removed;
  env.DSB_GAMES = { getByName: () => ({ forgetAccount: (name, id) => (removed = [name, id], true) }) };
  await forgetGameAccounts(env, 19, [], true);
  assert.deepEqual(removed, [lands.dsb.name, 19]);
});

test("rule: private games cannot expand their seat limits or obtain generic database access", async () => {
  for (const [land, game] of [["valhodl", keep], ["dsb", rescue]]) {
    assert.throws(() => privateKind(land, game, game.limits.sockets + 1), /seat limit/);
    assert.throws(() => privateKind(land, { ...game, version: 2 }, 2), /version/);
    const kind = privateKind(land, game, 2);
    assert.equal(kind.limits.sockets, 2);
    assert.equal(kind.limits.chars, game.limits.chars);
    assert.equal(kind.buckets, game.buckets);
  }
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  DB.raw.exec("INSERT INTO players (id, login, created_at, last_login_at) VALUES (19, 'local19', 0, 1);" +
    "INSERT INTO sessions (token_hash, player_id, created_at, expires_at) VALUES ('fixture', 19, 0, 4102444800)");
  const records = new ValhodlRecords({}, { DB });
  assert.throws(() => records.progress(-1), /account/);
  assert.equal(records.record({ captains: [{ id: 0 }] }), false);
  assert.ok(await records.progress(19));
  assert.ok(await records.record({ winner: "fiat", loser: "bitcoin", captains: [{ id: 19 }] }));
  assert.equal((await records.board()).factions.fiat.wins, 1);
  const admission = new RescueAdmission({}, { DB });
  assert.equal(admission.admit(19, ""), false);
  assert.equal(admission.admit(0, "fixture"), false);
  assert.equal(await admission.admit(19, "fixture"), true);
  DB.raw.exec("UPDATE players SET rescue_deleting = 1 WHERE id = 19");
  assert.equal(await admission.admit(19, "fixture"), false);
  DB.raw.close();
});

test("regression: a failed checkpoint cannot reopen a stopped game after restart", async () => {
  for (const [land, spec] of Object.entries(lands)) {
    let durable = { active: pin, revision: 1 }, pending, ready;
    const ctx = {
      id: { name: spec.name }, blockConcurrencyWhile: fn => ready = fn(),
      // SQLite put can resolve before the write survives an object abort.
      storage: {
        get: () => durable,
        put: (key, value) => { assert.equal(key, "admission"); pending = value; },
        sync: () => { durable = pending; }
      }
    };
    class Host {
      constructor() { this.ctx = ctx; this.game = {}; this.sockets = new Map([[1, {}]]); this.forgetGeneration = 0; }
      schedule() {}
      evict() { if (land === "dsb") throw Error("Account save aborted"); }
      save() { return false; }
    }
    const Game = privateHost(Host, land), start = async () => {
      const instance = new Game(ctx, { NATIVE_RELEASE: pin });
      await ready;
      return instance;
    };
    const game = await start(), ref = { land, release: pin };
    await assert.rejects(game.operate({ ...ref, action: "stop", revision: 1 }),
      land === "dsb" ? /Account save aborted/ : /checkpoint failed/);
    pending = null;
    const restored = await start(), state = await restored.operate({ ...ref, action: "status" });
    assert.equal(state.open, false);
    assert.equal(state.revision, 2);
    assert.equal(restored.fetch(request).status, 503);
  }
});
