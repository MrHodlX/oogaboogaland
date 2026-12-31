// Cross-system contracts for docs/destination-ownership.md (#1488). The real Worker dispatcher
// hands upgrades to recording bindings, never a live Room or GameHost. Venue-specific playthroughs
// and admission checks stay with those hosts' own suites.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { routeFixture } from "./routes.mjs";
import { GAME_KINDS, gameName, kindOf } from "../src/games.js";
import { BLEND, BLOCK, HOCKEY, MAX_PLAYERS, DOOR_ROOM, LOCKABLE_ROOMS, parseClientMessage,
  pokerSlotFloor, pokerSuites, seenTogether, zoneGroup, voiceTogether } from "../src/protocol.js";
import { STUDIO_ZONE, studioSeats, studioCanSpeak } from "../src/studio-policy.js";
import { scopeOf } from "../src/outdoor-policy.js";

const page = {};
for (const file of ["zone-map", "routes"]) {
  runInNewContext(readFileSync(new URL(`../../src/js/${file}.js`, import.meta.url), "utf8"), { window: page });
}
const zones = page.BL.zoneMap;
const entries = new Map(page.BL.routes.list.map(route => [route.path, route]));
const series = (name, n) => Array.from({ length: n }, (_, i) => name + (i + 1));
const floor = series("table-", 8), privateTables = series("suite-p", 6), roof = series("hr-p", 4);
const blackjack = series("blackjack-", 4), roofBlackjack = series("hr-b", 2);

// [socket limit, anonymous watcher sublimit, every allowed endpoint]. A socket never promises a chair.
const games = {
  island: [160, 0, ["crew"]],
  keep: [128, 0, ["keep"]],
  "arcade-live": [128, 0, ["hall"]],
  "ghost-hunt": [32, 0, ["arena"]],
  poker: [48, 24, [...floor, ...privateTables, ...roof]],
  blackjack: [48, 24, [...series("blackjack-", 7), ...roofBlackjack]],
  slots: [64, 32, ["aquarium"]],
  "dsb-rescue": [64, 0, ["dsb"]]
};

const site = "https://destination.test";
const edge = () => {
  const { worker } = routeFixture();
  const account = { id: 73, login: "ooga-dev", banned_at: null, token_hash: "fixture",
    created_at: 1, expires_at: 4102444800, last_used_at: 4102444800 };
  const calls = [];
  const record = name => async request => {
    calls.push({ name, request });
    return new Response("forwarded");
  };
  const env = {
    SITE_ORIGIN: site,
    DB: { prepare: () => ({ bind: () => ({ first: async () => account }) }) },
    ROOM: { getByName: name => ({ fetch: record(name), deckGuest: async () => false }) },
    GAMES: { idFromName: name => name, get: name => ({
      fetch: record(name), summary: async (key, named, high) => { calls.push({ name, key, named, high }); return {}; }
    }) }
  };
  const send = (path, { signed = true, method = "GET", upgrade = true, headers = {} } = {}) =>
    worker.fetch(new Request(site + path, { method, headers: { origin: site,
      ...(signed ? { cookie: "__Host-obl_session=fixture" } : {}), ...(upgrade ? { upgrade: "websocket" } : {}), ...headers }
    }), env);
  return { calls, env, send };
};

test("contract: game routes reach exactly the registered v1 owners with independent watcher ceilings", async () => {
  const { calls, send, env } = edge();
  assert.deepEqual([...GAME_KINDS.keys()].sort(), Object.keys(games).sort());
  assert.equal((await send("/game/dsb-rescue/dsb")).status, 404);
  env.DSB_RESCUE = "1";
  for (const [kind, [sockets, watchers, venues]] of Object.entries(games)) {
    const actual = GAME_KINDS.get(kind);
    assert.equal(actual.limits.sockets, sockets);
    assert.equal(actual.limits.watchers || 0, watchers);
    assert.equal(!!actual.watchers, watchers > 0);
    assert.deepEqual([...actual.venues].sort(), [...venues].sort());
    for (const venue of venues) {
      const name = kind + ":" + venue + ":v1";
      assert.equal(kindOf(name), actual);
      assert.equal((await send("/game/" + kind + "/" + venue, { headers: { "x-game-name": "other" } })).status, 200);
      const call = calls.pop();
      assert.equal(call.name, name);
      assert.equal(call.request.headers.get("x-game-name"), name);
      assert.equal(call.request.headers.has("x-game-session"), kind === "dsb-rescue");
    }
  }
  assert.equal(gameName("island", "main", env), "");
  assert.deepEqual(GAME_KINDS.get("island").closedVenues, ["main"]);
  for (const path of ["poker/table-9", "poker/suite-p7", "blackjack/hr-b3", "ghost-hunt/arena-2",
    "keep/keep/extra", "hockey/1", "block-frenzy/arena", "poker/__proto__"]) {
    assert.equal((await send("/game/" + path)).status, 404, path);
  }
  assert.equal(calls.length, 0);
});

test("contract: zone labels do not allocate Rooms and delayed voice cleanup follows the original token", async () => {
  const { calls, send } = edge();
  for (const zone of ["emberden-aquarium", "emberden-p1", "sphere-0", "byzantine-keep", "dsb-studio", "outside"]) {
    assert.equal((await send("/room?zone=" + zone)).status, 200);
    const call = calls.pop();
    assert.equal(call.name, "island", "the island serializes even the aquarium upgrade");
    assert.equal(new URL(call.request.url).searchParams.get("zone"), zone);
  }
  for (const [token, owner] of [["aquarium:fixture", "emberden-aquarium"], ["fixture", "island"]]) {
    const response = await send("/api/voice/leave", { method: "POST", upgrade: false, headers: { "x-room-token": token } });
    assert.equal(response.status, 200);
    const call = calls.pop();
    assert.equal(call.name, owner);
    assert.equal(call.request.headers.get("x-room-token"), token);
    assert.equal(new URL(call.request.url).pathname, "/voice/leave");
  }
});

test("rule: only the current casino authority can admit a signed-in rooftop summary", async () => {
  const { calls, send, env } = edge();
  Object.assign(env, { ENVIRONMENT: "staging", DESTINATION_ADMISSION: "1", DESTINATION_CASINO: "1" });
  for (const kind of ["poker", "blackjack"]) {
    const path = "/api/games/" + kind + "?seating=high-rollers";
    env.ROOM.getByName = name => ({ deckGuest: async () => name === "island" });
    assert.equal((await send(path, { upgrade: false })).status, 403);
    assert.equal(calls.length, 0);
    env.ROOM.getByName = name => ({ deckGuest: async id => name === "emberden-casino" && id === 73 });
    assert.equal((await send(path, { upgrade: false })).status, 200);
    calls.length = 0;
    env.ENVIRONMENT = "production";
    assert.equal((await send(path, { upgrade: false })).status, 403);
    env.ENVIRONMENT = "staging";
  }
});

test("rule: public, named and rooftop summaries query distinct approved lists and never a suite", async () => {
  const { calls, send, env } = edge();
  for (const [kind, publicVenues, guests] of [["poker", floor, roof], ["blackjack", blackjack, roofBlackjack]]) {
    const path = "/api/games/" + kind;
    for (const suffix of ["", "?seating=1", "?seating=high-rollers"]) {
      const named = !!suffix, high = suffix.endsWith("high-rollers");
      if (named) assert.equal((await send(path + suffix, { signed: false, upgrade: false })).status, 401);
      if (high) {
        env.ROOM.getByName = () => ({ deckGuest: async () => false });
        assert.equal((await send(path + suffix, { upgrade: false })).status, 403);
        env.ROOM.getByName = name => ({ deckGuest: async id => name === "island" && id === 73 });
      }
      assert.equal(calls.length, 0);
      const answer = await send(path + suffix, { signed: named, upgrade: false });
      assert.equal(answer.status, 200);
      if (named) assert.equal(answer.headers.get("cache-control"), "private, no-store");
      const visible = high ? guests : publicVenues;
      assert.deepEqual(Object.keys((await answer.json()).venues), visible);
      assert.deepEqual(calls.splice(0), visible.map(venue => {
        const name = gameName(kind, venue);
        return { name, key: name, named, high };
      }));
    }
  }
  assert.equal((await send("/api/games/poker?seating=suite-p1", { upgrade: false })).status, 404);
  assert.equal(calls.length, 0);
});

test("contract: casino addresses, table owners and game seats remain distinct from movement slots", () => {
  assert.equal(MAX_PLAYERS, 32);
  assert.equal(globalThis.BL.pokerRules.SEATS * floor.length, 72);
  assert.equal(globalThis.BL.blackjackRules.SEATS, 7);
  assert.equal(zones.next("outside", "emberden"), "bifrost");
  assert.equal(zones.next("bifrost.chamber", "emberden-aquarium"), "emberden");
  assert.deepEqual(pokerSuites.privateVenues, privateTables);
  for (const [index, venue] of privateTables.entries()) {
    const zone = pokerSuites.zoneOf({ zone: "emberden-aquarium", suite: { index, generation: 1 } });
    assert.equal(entries.get(zone).place, "p" + (index + 1));
    assert.equal(entries.get(zone).zone, zone);
    assert.equal(zones.parentOf(zone), "emberden-aquarium");
    assert.equal(zones.next("emberden", zone), "emberden-aquarium");
    assert.equal(pokerSuites.suiteIndex(gameName("poker", venue)), index);
    assert.equal(scopeOf({ zone, body: "fixture" }).scope, null);
  }
  assert.equal(pokerSlotFloor.host, gameName("slots", "aquarium"));
  assert.equal(pokerSlotFloor.seats.length, 18);
});

test("rule: all ten Sphere doors keep one keypad authority and only room 0 accepts a lock", () => {
  for (let room = 0; room < 10; room++) {
    const zone = "sphere-" + room;
    assert.equal(entries.get(zone).zone, zone);
    assert.equal(entries.get(zone).place, String(room));
    assert.equal(zones.parentOf(zone), "sphere");
    assert.equal(DOOR_ROOM.exec(zone)[1], String(room));
    assert.equal(scopeOf({ zone, body: "fixture" }).scope, null);
    assert.equal(zoneGroup(zone), zone);
    const lock = parseClientMessage(JSON.stringify({ t: "door", op: "lock", room, pin: "0123" }));
    assert.equal(Boolean(lock), room === 0);
  }
  assert.deepEqual(LOCKABLE_ROOMS, [0]);
});

test("contract: all Valhodl origins map to a shared scene within each side of the portal only", () => {
  for (const [set, group] of [["keep-yard", "byzantine-keep"], ["keep-halls", "byzantine-keep.halls"]]) {
    for (const f of zones.FRAME_SETS[set]) {
      assert.equal(zones.frameZone(set, f.x, f.z, null), f.zone);
      assert.equal(zones.sharedFrame(group, f.zone), true);
      assert.equal(seenTogether(group, f.zone), true);
      assert.equal(BLEND.place(f.zone), group);
      assert.equal(scopeOf({ zone: f.zone, body: "fixture" }).scope, null);
    }
  }
  assert.equal(seenTogether("byzantine-keep", "byzantine-keep.halls"), false);
});

test("rule: arcade and Studio roles are local to their venues even when the movement room is shared", () => {
  const body = { id: 7, body: "fixture", zone: "arcade.hall" };
  assert.equal(HOCKEY.TABLES.length, 3);
  assert.equal(HOCKEY.eligible(body), true);
  assert.equal(BLOCK.eligible(body), false);
  assert.equal(BLOCK.eligible({ ...body, zone: BLOCK.ZONE }), true);
  assert.equal(BLOCK.MAX_PLAYERS, 8);
  assert.equal(BLOCK.MAX_VIEWERS, 5);
  assert.equal(globalThis.BL.ghostSim.CONFIG.MAX_PLAYERS, 16);
  assert.equal(zones.next("arcade.hall", "ghost-arena"), "arcade.haunt");
  assert.equal(BLEND.crossable(body.zone, "ghost-arena"), true);
  assert.equal(BLEND.crossable(body.zone, BLOCK.ZONE), true);
  const studio = { hostId: 7, invited: [], mode: "qa" };
  assert.equal(studioSeats.length, 39);
  assert.equal(studioCanSpeak(studio, body), false);
  assert.equal(studioCanSpeak(studio, { ...body, zone: STUDIO_ZONE }), true);
  assert.equal(scopeOf({ ...body, zone: STUDIO_ZONE }).scope, null);
});

test("rule: each outdoor presence scope stays confined to its zones across the entire navigation inventory", () => {
  for (const scope of ["main", "dsb"]) {
    const visible = zones.zones.filter(zone => scopeOf({ zone, body: "fixture" }).scope === scope);
    const expected = scope === "main" ? ["outside", "between", "sphere", "rainforest", "bifrost", "repos"] : ["dsb-outside"];
    assert.deepEqual([...visible].sort(), expected.sort());
  }
});

test("contract: page addresses keep continuous surfaces, separate interiors and shared voice groups distinct", () => {
  const routes = {
    "": "outside", entropylab: "outside", bca: "outside", hq: "hq", basement: "hq-basement",
    rainforest: "rainforest", mempool: "rainforest-under", repos: "repos", sphere: "sphere",
    "bifrost-isle": "bifrost", bifrost: "bifrost.chamber", "entropylab-lab": "lab.cleanroom",
    lightning: "factory.hall", jet: "factory.hangar", dsb: "dsb-outside", "dsb-studio": STUDIO_ZONE,
    valhodl: "byzantine-keep", "valhodl-keep": "byzantine-keep.halls", emberden: "emberden",
    "emberden-aquarium": "emberden-aquarium"
  };
  for (const [path, zone] of Object.entries(routes)) assert.equal(entries.get(path)?.zone, zone, path);
  for (const [from, to] of [["outside", "hq"], ["hq", "hq-basement"], ["rainforest", "rainforest-under"]]) {
    assert.ok(seenTogether(from, to));
    assert.ok(BLEND.crossable(from, to));
    assert.equal(scopeOf({ zone: from, blendTo: to, body: "fixture" }).scope, null);
    assert.equal(scopeOf({ zone: to, body: "fixture" }).scope, null);
  }
  for (const [a, b] of [["factory.hall", "factory.hangar"], ["bifrost", "bifrost.chamber"]]) {
    assert.equal(seenTogether(a, b), false);
    assert.equal(zoneGroup(a), zoneGroup(b));
    assert.equal(voiceTogether({ zone: a }, { zone: b }), a === "factory.hall");
  }
});
