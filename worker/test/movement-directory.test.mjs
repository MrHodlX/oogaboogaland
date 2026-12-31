// Exercise the staging authority over real SQLite in memory. The stub supplies only the Workers host surface.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readJsonc } from "./cloudflare-host.mjs";
import { MovementBook } from "../src/movement-book.js";
import { routeUpgrade, socketHome, accountRoom, voiceVenue } from "../src/socket-home.js";
import { movementAuthority } from "../src/movement-authority.js";
import { asPlayer } from "../src/http.js";
import { hubRelay } from "../src/hub-relay.js";
import { outsideMembership } from "../src/outside-membership.js";
import { outsidePeers } from "../src/outside-peers.js";
const { DatabaseSync } = await import("node:sqlite");
const { default: worker, MovementControl, MovementDirectory, MovementOwner } = await import("../src/movement-directory.js");

function storage() {
  const db = new DatabaseSync(":memory:");
  return {
    db, sql: { exec(text, ...args) {
      const rows = db.prepare(text).all(...args);
      return { [Symbol.iterator]: () => rows.values(), toArray: () => rows, one() { assert.equal(rows.length, 1); return rows[0]; } };
    } },
    transactionSync(fn) {
      db.exec("begin");
      try { const answer = fn(); db.exec("commit"); return answer; }
      catch (e) { db.exec("rollback"); throw e; }
    },
    async getAlarm() { return this.alarm ?? null; },
    async setAlarm(at) { this.alarm = at; }
  };
}
const admit = id => ({ op: "admit", id, session: "test-connection-" + id, body: "fixture-" + id, replace: 0, zone: "outside" });

test("contract: independent movement namespaces fence an old writer without changing island admission or bounds", async t => {
  const { LandDirectory, LandMovementOwner } = await import("../src/land/movement.js");
  const ctx = name => {
    const store = storage();
    t.after(() => store.db.close());
    return { id: { name }, storage: store, blockConcurrencyWhile: fn => fn() };
  };
  function land() {
    const owners = new Map();
    const env = { LAND_MULTIPLAYER: "elastic-v1", LAND_SEATS: "16", LAND_HOMES: {}, LAND_DIRECTORY: {},
      MOVEMENT_OWNERS: { getByName(name) {
        if (!owners.has(name)) owners.set(name, new LandMovementOwner(ctx(name), env));
        return owners.get(name);
      } } };
    const directory = new LandDirectory(ctx("land-v1"), env);
    return { env, command: q => directory.command(q), writer: n => env.MOVEMENT_OWNERS.getByName("land-owner-" + n) };
  }
  const a = land(), b = land(), join = { ...admit(7), zone: "land" };
  assert.equal((await new LandDirectory(ctx("outside-v1"), a.env).command(join)).code, "disabled");
  assert.equal((await new MovementDirectory(ctx("outside-v1"), a.env).command(admit(7))).code, "disabled");
  assert.equal((await a.command(admit(7))).code, "ineligible");
  assert.equal((await a.command({ op: "snapshot" })).code, "disabled");
  const session = crypto.randomUUID();
  const first = await a.command(join), separate = await b.command({ ...join, session });
  assert.ok(first.ok && separate.ok);
  const pose = { id: join.id, session: join.session, zone: join.zone, owner: first.owner,
    generation: first.generation, sequence: 1, x: 4000, y: 110, z: 0, yaw: 0 };
  const input = (world, change) => world.writer(pose.owner).input(pose.owner, [{ ...pose, ...change }]).accepted.length;
  assert.equal(input(b), 0);
  assert.equal(input(a, { zone: "outside" }), 0);
  assert.equal(input(a, { x: 10001 }), 0);
  assert.equal(input(a), 1);
  const moved = await a.command({ ...pose, op: "move", destination: 2, transfer: crypto.randomUUID() });
  assert.ok(moved.ok && moved.owner === 2 && moved.generation !== first.generation);
  assert.equal(input(a, { sequence: 2 }), 0);
  const second = { ...join, session: crypto.randomUUID() };
  const stale = await a.command(second);
  assert.equal(stale.generation, moved.generation);
  const current = await a.command({ ...second, replace: stale.generation });
  assert.ok(current.ok && current.generation > moved.generation);
  assert.equal((await a.command({ ...moved, session: join.session, op: "release" })).code, "stale");
  assert.ok((await a.command({ ...current, session: second.session, op: "release" })).ok);
  assert.equal(input(b, { session }), 1);
  assert.equal((await b.command({ op: "counts" })).owners[0].seats, 1);
});

test("rule: renew a thousand travellers in bounded batches and ignore stale seat replies", async t => {
  let now = 1000, running = 0, high = 0;
  t.mock.method(Date, "now", () => now);
  const calls = [], evictions = [], players = new Map(), saved = new Set();
  const home = socketHome({ players, saveAttachment(p) { saved.add(p.id); }, evict(p) { evictions.push(p.id); },
    env: { MOVEMENT_CONTROL: { async command({ seats }) {
      calls.push(seats.length);
      high = Math.max(high, ++running);
      await Promise.resolve();
      running--;
      if (seats[0].id === 33 && now === 1000) return { ok: false };
      return { ok: true, accepted: seats.map(s => s.id).filter(id => id !== 65), expiresAt: now + 45000 };
    } } } });
  for (let id = 1; id <= 1000; id++) {
    const p = { id, seat: { id, until: now + 25000 } };
    players.set(id, p);
    home.changed(p);
  }
  const pending = home.tick();
  players.get(1).seat = { id: 1, until: now + 40000 };
  home.changed(players.get(1));
  players.get(2).held = true;
  await pending;
  assert.equal(players.get(1).seat.until, 41000);
  assert.equal(saved.size, 965);
  assert.deepEqual(evictions, [65]);
  players.delete(65);
  assert.equal(high, 4);
  assert.equal(calls.length, 32);
  assert.equal(Math.max(...calls), 32);
  assert.equal(home.deadline(), 3000);
  now = 3000;
  await home.tick();
  assert.equal(saved.size, 997);
  assert.equal(calls.length, 33);
  assert.equal(home.deadline(), 16000);
});
const move = p => ({ ...p, session: admit(p.id).session, transfer: crypto.randomUUID(), destination: p.owner === 1 ? 2 : 1 });
const final = { sequence: 107, action: 23, motion: { x: 3, y: 1, z: 2, yaw: 0 } };
const book = (count = 2) => {
  const disk = storage();
  let now = 100000, b = new MovementBook(disk, count);
  const send = q => b.command(q, now);
  return { disk, send, counts: () => send({ op: "counts" }).owners, wait(ms) { now += ms; }, wake() { b = new MovementBook(disk, count); } };
};

test("contract: outside only, one character claim across owners and one authoritative generation per tab", () => {
  const { send, counts } = book();
  assert.equal(send({ ...admit(1), zone: "emberden-p1" }).code, "ineligible");
  const a = send(admit(1));
  assert.ok(a.ok);
  assert.deepEqual(send(admit(1)), a);
  assert.equal(send({ ...admit(2), body: "gorilla:FIXTURE-1" }).code, "claimed");
  const m = move(a);
  assert.ok(send({ ...m, op: "reserve" }).ok);
  const replace = { ...admit(1), session: "another-session-1", replace: a.generation };
  const next = send(replace);
  assert.ok(next.generation > a.generation);
  assert.equal(send({ ...m, op: "release" }).code, "stale");
  assert.equal(send(admit(1)).code, "stale");
  assert.deepEqual(counts().map(o => o.pending), [0, 0]);
  assert.equal(send({ op: "read", id: 1, session: m.session }).code, "stale");
});

test("rule: one final seat, even with holds, travellers and duplicate reservations", () => {
  const { send, counts, wait } = book();
  const players = Array.from({ length: 62 }, (_, i) => send(admit(i + 1)));
  const [a, b] = players.filter(p => p.owner === 1).map(move);
  const [c, d] = players.filter(p => p.owner === 2).map(move);
  send({ ...c, op: "hold" });
  send({ ...d, op: "travel" });
  const ask = { ...a, op: "reserve" }, ticket = send(ask);
  assert.ok(ticket.ok);
  assert.deepEqual(send(ask), ticket);
  assert.equal(send({ ...b, op: "reserve" }).code, "full");
  assert.deepEqual(counts()[1], { owner: 2, seats: 32, active: 29, held: 1, returning: 1, pending: 1 });
  assert.equal(send(admit(63)).owner, 1);
  assert.equal(send(admit(64)).code, "full");
  wait(5000);
  assert.equal(send({ ...ask, ...ticket, op: "prepare" }).code, "missing");
  assert.equal(send({ ...ask, op: "read" }).owner, 1);
  assert.equal(send(admit(64)).owner, 2);
  const back = send({ ...c, op: "resume" });
  assert.ok(back.generation > c.generation);
  assert.equal(send({ ...c, op: "release" }).code, "stale");
  wait(55000);
  assert.deepEqual(counts().map(o => o.seats), [0, 0]);
});

test("contract: consume a place grant once, survive a lost commit reply and reject delayed source writes", () => {
  const { send, wake, counts } = book();
  const q = move(send(admit(1)));
  const { ticket } = send({ ...q, op: "reserve" });
  wake();
  const prepare = { ...q, op: "prepare", ticket };
  assert.equal(send({ ...prepare, destination: 1 }).code, "missing");
  assert.equal(send({ ...prepare, session: admit(2).session }).code, "stale");
  assert.equal(send({ ...prepare, ticket: "bogus" }).code, "ticket");
  const { ready } = send(prepare);
  assert.ok(ready);
  assert.equal(send(prepare).code, "ticket");
  wake();
  const commit = { ...q, op: "commit", ready, ...final };
  assert.equal(send({ ...commit, ready: null }).code, "unprepared");
  assert.equal(send({ ...commit, motion: { ...final.motion, x: 1000 } }).code, "checkpoint");
  assert.equal(send({ ...q, op: "read" }).owner, q.owner);
  const result = send(commit);
  assert.ok(result.ok && result.awaiting && result.generation > q.generation);
  assert.equal(result.owner, q.destination);
  wake();
  assert.deepEqual(send(commit), result);
  assert.equal(send({ ...commit, owner: result.owner }).code, "stale");
  assert.deepEqual(send({ ...q, op: "read" }).motion, final.motion);
  assert.deepEqual(counts().map(o => o.seats), [0, 1]);
  assert.equal(send({ ...q, op: "cancel" }).code, "stale");
  assert.deepEqual(send({ op: "renew", owner: 1, members: [q] }).accepted, []);
  const target = { ...result, session: q.session, transfer: q.transfer };
  assert.equal(send({ ...target, op: "reserve" }).code, "confirm-first");
  assert.ok(send({ ...target, op: "confirm" }).ok);
  wake();
  assert.equal(send({ ...target, op: "read" }).motion, undefined);
  assert.ok(send({ ...target, op: "confirm" }).ok);
  assert.deepEqual(send({ op: "renew", owner: 2, members: [target] }).accepted, [1]);
});

test("rule: cancellation keeps the old writer and a failed transaction rolls back both the ticket and the revision", () => {
  const { send, disk, wake, counts } = book();
  const q = move(send(admit(1)));
  const ask = { ...q, op: "reserve" };
  const ticket = send(ask).ticket;
  assert.ok(send({ ...q, op: "cancel" }).ok);
  const retry = send(ask);
  assert.notEqual(retry.ticket, ticket);
  assert.equal(send({ ...q, op: "prepare", ticket }).code, "ticket");
  const { ready } = send({ ...q, op: "prepare", ticket: retry.ticket });
  disk.db.exec("create trigger reject_move before update of owner on member begin select raise(abort, 'disk failure'); end");
  const commit = { ...q, op: "commit", ready, ...final };
  assert.throws(() => send(commit), /disk failure/);
  disk.db.exec("drop trigger reject_move");
  wake();
  assert.deepEqual(counts().map(o => o.seats), [1, 1]);
  assert.equal(send({ ...q, op: "read" }).owner, q.owner);
  assert.equal(send(commit).generation, q.generation + 1);
});

test("contract: a packed crowd shares one place across several bounded owners", () => {
  for (const [n, owners] of [[200, 7], [500, 16], [1000, 32]]) {
    const { send, counts } = book(owners);
    for (let i = 1; i <= n; i++) assert.equal(send(admit(i)).zone, "outside");
    const list = counts();
    assert.ok(list.every(o => o.seats > 0 && o.seats <= 32));
    assert.equal(list.reduce((sum, o) => sum + o.active, 0), n);
  }
});

test("rule: an unconfirmed transfer cannot renew or become a permanent seat, even across a restart", () => {
  const { send, wait, wake, counts } = book();
  const q = move(send(admit(4)));
  const { ticket } = send({ ...q, op: "reserve" });
  const { ready } = send({ ...q, op: "prepare", ticket });
  const after = send({ ...q, op: "commit", ready, ...final });
  const target = { ...after, session: q.session };
  wait(30000);
  assert.deepEqual(send({ op: "renew", owner: after.owner, members: [target] }).accepted, []);
  assert.equal(send({ ...target, op: "hold" }).code, "confirm-first");
  wake();
  wait(15000);
  assert.equal(send({ ...q, op: "read" }).code, "stale");
  assert.deepEqual(counts().map(o => o.seats), [0, 0]);
  const again = send(admit(4));
  assert.ok(again.generation > after.generation);
  assert.equal(send({ ...target, op: "release" }).code, "stale");
});

test("contract: isolated staging binding is off by default, production and alternate authority names fail closed", async () => {
  const config = readJsonc(new URL("../../wrangler.movement.staging.jsonc", import.meta.url));
  assert.equal(config.workers_dev, false);
  assert.equal((await worker.fetch()).status, 404);
  const ctx = { id: { name: "outside-v1" }, storage: storage() };
  const env = { ...config.vars, MOVEMENT: { getByName(name) { assert.equal(name, ctx.id.name); return new MovementDirectory(ctx, env); } } };
  const service = new MovementControl(ctx, env);
  assert.equal((await service.command(admit(1))).code, "disabled");
  env.MOVEMENT_PILOT = "1";
  const active = await service.command(admit(1));
  assert.ok(active.ok && ctx.storage.alarm === active.expiresAt);
  assert.deepEqual(await service.command(admit(1)), active);
  ctx.id.name = "other";
  assert.equal((await new MovementDirectory(ctx, env).command(admit(2))).code, "disabled");
  env.ENVIRONMENT = "production";
  assert.equal((await service.command(admit(1))).code, "disabled");
});

// Recreate the objects on each call, sharing only their separate SQLite databases.
function pilot(auto = false, drill) {
  // Only the crowd fixture's own directory class may restrict a pool for a drill.
  const Directory = drill ? class extends MovementDirectory { static privateCrowd = true; } : MovementDirectory;
  const contexts = new Map();
  const ctx = name => {
    if (!contexts.has(name)) contexts.set(name, { id: { name }, storage: storage(), blockConcurrencyWhile: fn => fn() });
    return contexts.get(name);
  };
  let lose = "";
  const env = { ENVIRONMENT: "staging", MOVEMENT_PILOT: "1",
    MOVEMENT: { getByName: name => new Directory(ctx(name), env) },
    MOVEMENT_OWNERS: { getByName(name) {
      const obj = new MovementOwner(ctx(name), env);
      for (const op of ["freeze", "install"]) {
        const call = obj[op].bind(obj);
        obj[op] = async q => {
          if (lose === "before-" + op) { lose = ""; throw new Error("simulated missed request"); }
          const r = await call(q);
          if (lose === op) { lose = ""; throw new Error("simulated lost response"); }
          return r;
        };
      }
      return obj;
    } }
  };
  const service = new MovementControl({}, env);
  if (auto) env.DENSITY_BALANCE = "1";
  if (drill) env.CROWD_LAYOUT = drill;
  return { service, env, send: q => service.command(q), drop(op) { lose = op; },
    configure(limit) { env.MOVEMENT_OWNER_LIMIT = limit; }, homeSeats(n) { env.HOME_SEATS = n; },
    book: () => new MovementBook(ctx("outside-v1").storage),
    pilotEnabled(on) { env.MOVEMENT_PILOT = on ? "1" : "0"; },
    alarm: () => env.MOVEMENT.getByName("outside-v1").alarm(), disable() { env.DENSITY_BALANCE = "0"; } };
}

test("contract: split admission reserves one trusted home per account across retries, drain and revocation", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { service, send } = pilot(true);
  const env = { ENVIRONMENT: "staging", MOVEMENT_HOST: "partitioned", MOVEMENT_CONTROL: service, MOTION_CONTROL: {} };
  const player = { id: 1, login: "one" };
  assert.equal((await routeUpgrade({ ...env, ENVIRONMENT: "production" }, player)).name, "island");
  const [a, b] = await Promise.all([routeUpgrade(env, player), routeUpgrade(env, player)]);
  assert.deepEqual(a, b);
  const hdr = asPlayer(new Request("https://game.example", { headers: {
    "x-player-home": "99", "x-player-home-key": "fake", "x-transfer-revision": "7" } }), { player }, a.headers).headers;
  assert.equal(hdr.has("x-transfer-revision"), false);
  assert.equal(a.name, "island:" + hdr.get("x-player-home"));
  const home = socketHome({ env, islandName: a.name, players: new Map() });
  const who = { id: 1 };
  assert.ok(await home.verify(who, hdr));
  hdr.set("x-player-home-key", "fake");
  assert.equal(await home.verify(who, hdr), false);
  assert.equal((await send({ ...admit(1), seat: { ...who.seat, key: "fake" } })).code, "stale");
  assert.ok((await send({ ...admit(1), seat: who.seat })).ok);
  const snap = await send({ op: "snapshot" });
  assert.equal(snap.members[0].login, "one");
  assert.equal((await send({ op: "revision" })).revision, snap.revision);
  assert.ok(snap.members[0].expiresAt <= who.seat.until);
  assert.ok(!JSON.stringify(snap).includes(who.seat.key));
  const drain = { ...env, MOVEMENT_HOST: "drain" };
  assert.deepEqual(await routeUpgrade(drain, player), a);
  assert.equal((await routeUpgrade(drain, { ...player, id: 2 })).code, "drain");
  assert.ok((await send({ op: "socketRevoke", id: 1 })).ok);
  assert.deepEqual((await send({ op: "snapshot" })).members, []);
  const gone = await send({ op: "socketRenew", seats: [who.seat] });
  assert.deepEqual([gone.accepted, gone.elsewhere], [[], []]);
  const fresh = await routeUpgrade(env, player);
  assert.notEqual(fresh.headers["x-player-home-key"], who.seat.key);
  now += 15001;
  assert.equal((await send({ op: "socketCounts" })).total, 0);
});

test("regression: a failed page send cannot acknowledge remote membership or a final position", () => {
  const p = { id: 1, zone: "outside" }, frames = [];
  let writable = true;
  const peers = outsidePeers({ players: new Map([[1, p]]), islandName: "island:1",
    send(_, frame) { if (writable) frames.push(frame); return writable; } });
  const q = { id: 2, home: 2, generation: 5, owner: 3, body: "two", display: "two", login: "two" };
  peers.install({ profiles: [q] });
  assert.equal(peers.receive(p, [q], 1), 1);
  assert.equal(peers.cursor(p), 1);
  writable = false;
  assert.equal(peers.receive(p, [q], 2), 0);
  assert.equal(peers.cursor(p), 0);
  assert.equal(peers.sees(p, 2, 5), false);
  writable = true;
  assert.equal(peers.receive(p, [q], 3), 1);
  assert.ok(frames.at(-1).outside.reset);
  assert.equal(frames.at(-1).outside.add[0].id, 2);
  peers.clear(p);
  assert.equal(peers.cursor(p), 0);
});

test("contract: a returning body survives a lost welcome with only the private island anchor and a fresh lease invalidates it", async () => {
  const { service, send } = pilot(true);
  const env = { ENVIRONMENT: "staging", MOVEMENT_HOST: "partitioned", MOVEMENT_CONTROL: service,
    MOTION_CONTROL: {}, DESTINATION_ARCADE: "1" };
  const p = { id: 1, login: "one" }, route = await routeUpgrade(env, p), headers = new Headers(route.headers);
  const room = { env, islandName: route.name, players: new Map([[p.id, p]]), saveAttachment() {} };
  room.authority = movementAuthority(room, { sweep: () => true, ray: () => true });
  const home = socketHome(room);
  assert.ok(await home.verify(p, headers));
  room.authority.anchor(p, { x: 1.25, y: 3, z: -5.5, yaw: -.3 });
  Object.assign(p.outsideAnchor, { fuel: .1, recovering: true, nextTravel: 1234 });
  const stale = { ...p.seat, op: "socketAnchor", anchor: [8, 0, 8, 0] };
  assert.ok(await room.authority.depart(p));
  const door = { id: 1, seat: p.seat };
  assert.ok(await home.move(door, "arcade"));
  assert.equal(door.outsideAnchor, undefined);
  assert.equal((await send(stale)).code, "stale");
  assert.equal((await send({ ...stale, revision: door.seat.revision })).code, "stale");
  assert.ok(await home.move(door, route.name));
  const retry = { id: 1 };
  assert.ok(await home.verify(retry, headers));
  assert.equal(retry.outsideAnchor, undefined);
  assert.ok(await home.move(retry, route.name));
  room.authority.restore(retry);
  assert.deepEqual([retry.outsideAnchor.fuel, retry.outsideAnchor.recovering, retry.outsideAnchor.nextTravel], [.1, true, 1234]);
  assert.deepEqual([retry.x, retry.y, retry.z, retry.yaw], [1.25, 3, -5.5, -.3]);
  assert.equal((await send({ op: "socketLookup", id: 1 })).anchor, undefined);
  assert.ok((await send({ op: "socketRevoke", id: 1 })).ok);
  const fresh = { id: 1 };
  const next = await routeUpgrade(env, p);
  assert.ok(await home.verify(fresh, new Headers(next.headers)));
  assert.ok(await home.move(fresh, next.name));
  assert.equal(fresh.outsideAnchor, undefined);
});

test("contract: one travel revision wins and the next home can recover after a lost welcome", async () => {
  const { service, send } = pilot(true);
  const env = { ENVIRONMENT: "staging", MOVEMENT_HOST: "partitioned", MOVEMENT_CONTROL: service,
    MOTION_CONTROL: {}, DESTINATION_SPHERE: "1", DESTINATION_ARCADE: "1", DESTINATION_STUDIO: "1" };
  const a = await routeUpgrade(env, { id: 1, login: "one" }), headers = new Headers(a.headers);
  const home = socketHome({ env, islandName: a.name, players: new Map() }), who = { id: 1 };
  assert.ok(await home.verify(who, headers));
  const stale = { ...who };
  assert.equal(who.seat.source, a.name);
  assert.ok((await send({ ...admit(1), seat: who.seat })).ok);
  assert.equal(await home.move(who, "chat:private"), false);
  assert.equal(await home.move(who, "emberden-casino"), false);
  assert.ok(await home.move(who, "timechain-sphere"));
  assert.equal(await home.move(stale, "arcade"), false);
  const refused = await send({ op: "socketRenew", seats: [stale.seat] });
  assert.deepEqual([refused.accepted, refused.elsewhere], [[], [1]]);
  assert.deepEqual((await send({ op: "snapshot" })).members, []);
  for (const seat of [stale.seat, who.seat]) assert.equal((await send({ ...admit(1), seat })).code, "stale");
  assert.ok(await home.verify(stale, headers));
  assert.equal(stale.seat.source, "timechain-sphere");
  assert.equal(voiceVenue(env, "sphere:old"), "timechain-sphere");
  assert.equal(voiceVenue(env, "casino:off"), undefined);
  env.DESTINATION_DRAIN = "arcade, dsb-studio";
  assert.equal(home.canEnter(stale, "arcade"), false);
  assert.equal(await home.move(stale, "dsb-studio"), false);
  assert.equal(home.canEnter(stale, "emberden-aquarium"), true);
  delete env.DESTINATION_DRAIN;
  env.MOVEMENT_HOST = "drain";
  assert.equal(home.canEnter(stale, "emberden-aquarium"), false);
  assert.ok(home.canEnter(stale, a.name));
  assert.ok(await home.move(stale, stale.seat.source));
  env.MOVEMENT_HOST = "partitioned";
  for (const dst of ["dsb-studio", "arcade", "emberden-aquarium", a.name]) {
    assert.ok(await home.move(stale, dst));
    assert.equal(await accountRoom(env, 1), dst);
    assert.equal(await accountRoom(env, 1, false, true), a.name);
  }
  assert.equal(await home.move(who, a.name), false);
  assert.equal((await send({ op: "socketCounts" })).total, 1);
});

test("rule: one final site seat across homes, reconnect holds, pending upgrades and aquarium returns", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { send, env } = pilot(true);
  Object.assign(env, { ENVIRONMENT: "production", MULTIPLAYER_RELEASE: "partitioned-v1", SITE_PLAYER_LIMIT: "64" });
  const route = (id, drain = false) => send({ op: "socketRoute", id, login: "u" + id, display: "U", drain, siteLimit: 1000 });
  const first = await route(1), other = await route(2);
  const seat = { id: 1, home: first.home, key: first.key };
  const joined = await send({ op: "socketVerify", ...seat, connecting: true });
  const member = await send({ ...admit(1), seat: { ...seat, connection: joined.connection } });
  assert.ok((await send({ ...member, session: admit(1).session, op: "hold" })).ok);
  const travel = { op: "socketMove", id: 2, home: other.home, key: other.key };
  const source = "island:" + other.home;
  const away = await send({ ...travel, source, revision: 0, destination: "emberden-aquarium" });
  assert.ok(away.ok);
  for (let id = 3; id <= 63; id++) assert.ok((await route(id)).ok);
  const race = await Promise.all([route(64), route(65)]);
  assert.deepEqual(race.map(r => r.ok ? "joined" : r.code).sort(), ["full", "joined"]);
  const counts = await send({ op: "socketCounts" });
  assert.equal(counts.total, 64);
  assert.ok(counts.homes.every(h => h.seats <= 32));
  assert.deepEqual(await route(1), first);
  assert.equal((await send({ op: "socketVerify", ...seat, connecting: true })).connection, joined.connection + 1);
  env.SITE_PLAYER_LIMIT = "32";
  assert.equal((await route(66)).code, "full");
  assert.equal((await route(66, true)).code, "drain");
  assert.deepEqual(await route(2, true), other);
  assert.ok((await send({ ...travel, source: away.source, revision: away.revision, destination: source })).ok);
  assert.equal((await send({ op: "socketCounts" })).total, 64);
  now += 15001;
  assert.equal((await send({ op: "socketCounts" })).total, 2);
  for (const value of [undefined, null, 64, "", "31", "064", "64.5", "64x", "1001"]) {
    env.SITE_PLAYER_LIMIT = value;
    assert.equal((await route(66)).code, "full");
    assert.deepEqual((await send({ op: "socketRenew", seats: [seat] })).accepted, [1]);
  }
  env.SITE_PLAYER_LIMIT = "32";
  assert.ok((await route(66)).ok);
});

test("rule: 1000 socket reservations fit without overfilling any Room and expired leases free seats", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { send } = pilot(true);
  const route = id => send({ op: "socketRoute", id, login: "u" + id, display: "u" + id });
  const first = await route(1);
  const seat = { id: 1, home: first.home, key: first.key };
  assert.deepEqual((await send({ op: "socketRenew", seats: [seat] })).accepted, [1]);
  for (let i = 2; i <= 1000; i++) assert.ok((await route(i)).ok);
  const counts = await send({ op: "socketCounts" });
  assert.equal(counts.total, 1000);
  assert.equal(counts.homes.length, 32);
  assert.ok(counts.homes.every(p => p.seats <= 32 && p.seats >= 28));
  assert.equal((await route(1001)).code, "full");
  assert.deepEqual(await route(1), first);
  now += 15001;
  assert.equal((await send({ op: "socketCounts" })).total, 1);
  now += 30000;
  assert.deepEqual((await send({ op: "socketRenew", seats: [seat] })).accepted, []);
  assert.equal((await send({ op: "socketCounts" })).total, 0);
});

test("rule: with HOME_SEATS=64 a thousand players fill 16 homes, and a home over a lowered limit keeps its players, takes them back and gets no more", async t => {
  t.mock.method(Date, "now", () => 100000);
  const { send, homeSeats } = pilot(true);
  homeSeats("64");
  const route = id => send({ op: "socketRoute", id, login: "u" + id, display: "u" + id }), seats = [];
  const used = async () => (await send({ op: "socketCounts" })).homes.filter(h => h.seats);
  for (let id = 1; id <= 1000; id++) {
    seats[id] = { id, ...await route(id) };
    if (id === 112) assert.deepEqual((await used()).map(h => h.seats), [56, 56], "A third home would be awake for nothing");
  }
  const full = await used();
  assert.equal(full.length, 16);
  assert.ok(full.every(h => h.home <= 16 && h.seats >= 56 && h.seats <= 64));
  // One home reports everybody it holds, and renews them 32 at a time.
  const mine = seats.filter(s => s?.home === 1), [{ id, key }] = mine;
  for (const part of [mine.slice(0, 32), mine.slice(32)]) assert.equal((await send({ op: "socketRenew", seats: part })).accepted.length, part.length);
  const report = { op: "socketHub", home: 1, id, key, term: "t".repeat(36), roster: "", followsCrew: true, viewers: mine.length, crew: 1, props: 1 };
  assert.ok((await send(report)).ok);
  assert.equal((await send({ ...report, viewers: 65 })).code, "candidate");
  // Back to 32.
  for (let id = 901; id <= 1000; id++) assert.ok((await send({ op: "socketRevoke", id })).ok);
  homeSeats(undefined);
  const before = await used();
  assert.ok((await send(report)).ok, "It still speaks for all of them");
  for (const s of mine) if (s.id <= 900) assert.equal((await route(s.id)).home, 1);
  for (let id = 1001; id <= 1040; id++) assert.ok((await route(id)).home > 16);
  assert.deepEqual((await used()).filter(h => h.home <= 16), before);
});

test("contract: one hub host serves both socket homes, fences old frames on wake and hands over on expiry", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { service, send } = pilot(true);
  const calls = [], homes = new Map(), frames = [];
  const env = { MOVEMENT_CONTROL: service, ROOM: { getByName: name => homes.get(name) } };
  const settle = async () => { while (calls.length) await calls.shift(); };
  async function add(id) {
    const login = "player" + id;
    const seat = { id, ...await send({ op: "socketRoute", id, login, display: login }) };
    seat.until = (await send({ op: "socketRenew", seats: [seat] })).expiresAt;
    const p = { id, seat, props: true, crew: true, ws: id };
    const room = { env, islandName: "island:" + seat.home, players: new Map([[id, p]]), p,
      npcEligible: q => !q.held, inspect: { count() {} },
      scheduleAlarm() {}, background: fn => calls.push(fn), broadcast() {},
      hubFrame(frame) { this.lastFrame = frame; return this.relay.receive(frame); },
      async hubProp(input) { return this.relay.input(input); },
      send(ws, data) { frames.push([ws, data]); return true; } };
    homes.set(room.islandName, room);
    room.relay = hubRelay(room);
    room.relay.changed();
    await settle();
    return room;
  }
  const a = await add(1), b = await add(2);
  assert.notEqual(a.islandName, b.islandName);
  const refresh = async r => { r.relay.changed(); await settle(); };
  await refresh(a);
  assert.equal(a.hostId, 1);
  assert.equal(b.hostId, 1);
  assert.equal(a.crewFollowers, 1);
  assert.equal(b.crewFollowers, 1);
  const props = new ArrayBuffer(24), crew = new ArrayBuffer(40);
  a.relay.publish(a.p, "props", props);
  a.relay.publish(a.p, "crew", crew);
  b.relay.publish(b.p, "crew", crew);
  b.relay.offer(b.p, { k: "f", a: [] });
  await settle();
  assert.deepEqual(frames, [[2, props], [2, crew], [1, JSON.stringify({ t: "prop", k: "f", a: [] })]]);
  const old = b.lastFrame;
  assert.equal(b.hubFrame(old), false);
  a.relay = hubRelay(a);
  await refresh(a);
  await refresh(b);
  assert.equal(b.hubFrame({ ...old, seq: 100 }), false);
  now += 9001;
  assert.ok(!a.relay.leader(a.p));
  await refresh(b);
  await refresh(a);
  assert.equal(a.hostId, 2);
  assert.equal(b.hostId, 2);
  // Its socket to the props room stays only while a player here follows the pieces.
  const relay = [];
  b.islandRelay = { open() { relay.push("open"); }, close() { relay.push("close"); } };
  await refresh(b);
  b.p.held = true;
  await refresh(b);
  assert.deepEqual(relay, ["open", "close"]);
  assert.equal(b.hostId, 0);
  await refresh(a);
  assert.equal(a.hostId, 1);
});

test("rule: one durable write covers a full input batch and a cold owner keeps only live poses", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const env = { ENVIRONMENT: "staging", MOVEMENT_PILOT: "1" };
  const ctx = { storage: storage(), id: { name: "outside-owner-1" } };
  const wake = () => new MovementOwner(ctx, env);
  const moves = [];
  for (let id = 1; id <= 32; id++) {
    const q = { ...admit(id), owner: 1, generation: id, expiresAt: now + 45000, sequence: 0 };
    assert.ok(await wake().install(q));
    moves.push({ ...q, ...final.motion, x: id + .625, sequence: 1 });
  }
  const writes = () => ctx.storage.db.prepare("select total_changes() as n").get().n;
  const before = writes();
  assert.equal(wake().extend(1, moves, now + 45000).length, 32);
  assert.equal(writes(), before);
  const full = wake().input(1, moves), stale = wake().input(1, moves);
  assert.equal(full.accepted.length, 32);
  assert.equal(full.frameWrites, 1);
  assert.equal(stale.accepted.length, 0);
  assert.equal(stale.frameWrites, 0);
  // A redundant dispatch can read back the exact current frame without rewriting it.
  const repeat = wake().input(1, moves, true);
  assert.deepEqual(repeat.accepted, full.accepted);
  assert.equal(repeat.frameWrites, 0);
  assert.equal(repeat.confirmedPriorWrite, true);
  assert.equal(full.confirmedPriorWrite, false);
  assert.equal(stale.confirmedPriorWrite, false);
  for (const patch of [{ session: "another" }, { generation: 2 }, { sequence: 0 }, { yaw: 0.1 }, { x: 7 }])
    assert.deepEqual(wake().input(1, [{ ...moves[0], ...patch }], true).accepted, []);
  assert.equal(writes() - before, 1);
  assert.deepEqual(wake().baseline(1).accepted.map(p => p.x), moves.map(p => p.x));
  // A departed seat can still have a leased pose. It cannot displace its
  // replacement from the 32 that seed a new graph.
  const replacement = { ...moves[0], id: 33, generation: 33, sequence: 0 };
  assert.ok(await wake().install(replacement));
  assert.equal(wake().input(1, [{ ...replacement, sequence: 1 }]).accepted.length, 1);
  const current = moves.map(p => p.generation + 1);
  assert.deepEqual(wake().baseline(1, current).accepted.map(p => p.generation), current);
  wake().retire(replacement);
  wake().retire(moves[0]);
  assert.equal(wake().baseline(1).accepted.length, 31);
  now += 45001;
  await wake().alarm();
  assert.deepEqual(wake().baseline(1).accepted, []);
  assert.equal(ctx.storage.sql.exec("select poses from motion_frame").one().poses, "{}");
});

test("rule: a moving crowd writes one frame every five seconds and its last step is saved without another input", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const ctx = { storage: storage(), id: { name: "outside-owner-1" } };
  const wake = () => new MovementOwner(ctx, { ENVIRONMENT: "staging", MOVEMENT_PILOT: "1" });
  const alarms = [], setAlarm = ctx.storage.setAlarm;
  ctx.storage.setAlarm = function (at, options) { alarms.push([at, !!options?.allowUnconfirmed]); return setAlarm.call(this, at); };
  let owner = wake();
  const seat = { ...admit(1), owner: 1, generation: 1, expiresAt: now + 45000, sequence: 0 };
  assert.ok(await owner.install(seat));
  const saves = () => ctx.storage.db.prepare("select total_changes() as n").get().n;
  const step = (sequence, repeatable) => owner.input(1, [{ ...seat, ...final.motion, x: sequence / 100, sequence }], repeatable);
  const saved = () => wake().baseline(1).accepted[0].sequence;
  const before = saves();
  let written = 0;
  for (let i = 1; i <= 240; i++) {
    const { accepted, frameWrites } = step(i);
    assert.equal(accepted.length, 1);
    assert.equal(owner.baseline(1).accepted[0].sequence, i, "Readers never wait for a save");
    written += frameWrites;
    now += 125;
    if (now >= ctx.storage.alarm) { ctx.storage.alarm = null; await owner.alarm(); }
  }
  // Thirty seconds of input: one save as it starts, then one for each interval.
  assert.ok(saves() - before <= 7, saves() - before + " writes");
  // Only the first of these waits for nothing already named, and none holds a reply.
  assert.ok(alarms.length <= 8);
  assert.ok(alarms.slice(1).every(([, unconfirmed]) => unconfirmed));
  // The first copy of an unsaved input cannot claim a durable write. After the save it can.
  written += step(241).frameWrites;
  assert.equal(written, saves() - before, "Receipts name every save, including an alarm's");
  assert.equal(step(241, true).confirmedPriorWrite, false);
  assert.ok(saved() < 241);
  now = ctx.storage.alarm;
  ctx.storage.alarm = null;
  await owner.alarm();
  assert.equal(step(241, true).confirmedPriorWrite, true);
  assert.equal(saved(), 241);
  // At rest the save alarm gives way to the lease's.
  now = ctx.storage.alarm;
  ctx.storage.alarm = null;
  const rest = saves();
  await owner.alarm();
  assert.equal(ctx.storage.alarm, seat.expiresAt);
  assert.equal(saves(), rest);
  // An alarm that never arrives leaves the next input to save.
  assert.equal(owner.extend(1, [{ ...seat, until: now + 45000 }]).length, 1);
  now += 100;
  step(242);
  now += 100;
  step(243);
  now += 6000;
  assert.equal(step(244).frameWrites, 1);
  assert.equal(saved(), 244);
  // A cancelled transfer restores this owner. Freezing keeps the exact pose for it.
  step(245);
  assert.equal(saved(), 244);
  assert.equal(owner.freeze(seat).sequence, 245);
  owner = wake();
  assert.ok(await owner.install({ ...seat, expiresAt: now + 45000 }));
  assert.equal(owner.baseline(1).accepted[0].sequence, 245);
});

test("contract: a link reaches one owner's input or the directory's revision and nothing else", async () => {
  const env = { ENVIRONMENT: "staging", MOVEMENT_PILOT: "1" }, reached = [];
  const names = { getByName: name => ({ fetch: () => reached.push(name) }) };
  const control = new MovementControl({}, { ...env, MOVEMENT: names, MOVEMENT_OWNERS: names });
  const open = (owner, home, upgrade = "websocket", node = "") => control.fetch(new Request("https://motion.internal/link",
    { headers: { Upgrade: upgrade, "x-owner": String(owner), "x-home": String(home), "x-node": String(node) } }));
  open(0, 1);
  open(0, 32);
  open(64, "");
  open(0, "", "websocket", 64);
  assert.deepEqual(reached, ["outside-v1", "outside-v1", "outside-owner-64", "outside-v1"]);
  for (const args of [[0, 0], [0, 33], [0, ""], [65, 1], [1.5, 1], [-1, 1], ["x", 1], [1, 1, "none"], [0, "", "websocket", 65]])
    assert.equal(open(...args).status, 404);
  assert.equal(new MovementControl({}, { ...env, MOVEMENT_PILOT: "0", MOVEMENT: names }).fetch(new Request("https://motion.internal/link",
    { headers: { Upgrade: "websocket", "x-owner": "0", "x-home": "1" } })).status, 404);
  assert.equal(reached.length, 4);

  const call = async (object, ...message) => {
    const ws = { readyState: 1, send(data) { this.value = JSON.parse(data)[1]; }, close(code) { this.value = code; } };
    await object.webSocketMessage(ws, JSON.stringify([1, ...message]));
    return ws.value;
  };
  const owner = new MovementOwner({ storage: storage(), id: { name: "outside-owner-1" } }, env);
  const seat = { ...admit(1), owner: 1, generation: 1, expiresAt: Date.now() + 45000, sequence: 0 };
  assert.ok(await owner.install(seat));
  const step = { ...seat, ...final.motion, sequence: 1 };
  assert.equal((await call(owner, "input", 1, [step])).accepted.length, 1);
  assert.equal((await call(owner, "input", 1, [step])).accepted.length, 1, "An exact repeat gets its receipt");
  assert.deepEqual((await call(owner, "input", 1, [{ ...step, sequence: 2, session: "another-connection-1" }])).accepted, []);
  assert.equal((await call(owner, "input", 2, [step])).code, "batch");
  const directory = new MovementDirectory({ storage: storage(), id: { name: "outside-v1" } }, env);
  assert.deepEqual(await call(directory, "revision"), await directory.command({ op: "revision" }));
  for (const [object, op] of [[owner, "install"], [owner, "retire"], [owner, "baseline"], [directory, "command"], [directory, "input"]])
    assert.equal(await call(object, op, seat), 1011);
});

test("regression: naming the save alarm while a lease alarm is read keeps the earlier one", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const ctx = { storage: storage(), id: { name: "outside-owner-1" } };
  const owner = new MovementOwner(ctx, { ENVIRONMENT: "staging", MOVEMENT_PILOT: "1" });
  const seat = { ...admit(1), owner: 1, generation: 1, expiresAt: now + 45000, sequence: 0 };
  assert.ok(await owner.install(seat));
  ctx.storage.alarm = null;
  await owner.alarm();
  owner.input(1, [{ ...seat, ...final.motion, sequence: 1 }]);
  now += 45000;
  ctx.storage.alarm = null;
  const reads = [];
  ctx.storage.getAlarm = () => new Promise(resolve => reads.push(resolve));
  const next = { ...admit(2), owner: 1, generation: 2, expiresAt: now + 45000, sequence: 0 };
  const firing = owner.alarm();
  const joining = owner.install(next);
  owner.input(1, [{ ...next, ...final.motion, sequence: 1 }]);
  now += 100;
  owner.input(1, [{ ...next, ...final.motion, sequence: 2 }]);
  assert.equal(reads.length, 2);
  for (const answer of reads) answer(null);
  await Promise.all([firing, joining]);
  assert.equal(ctx.storage.alarm, now + 4900);
});

test("contract: two private owners transfer the last accepted pose, fence stale input and survive restart", async () => {
  const { service, send } = pilot();
  const a = move(await send(admit(1)));
  const input = { ...a, ...final.motion, sequence: 7 };
  const received = await service.input(a.owner, [input, { ...input, sequence: 8, x: 9 }, { ...input, sequence: 9, y: Infinity }]);
  assert.equal(received.accepted.length, 1);
  assert.equal(received.accepted[0].x, 9);
  assert.equal((await send({ ...a, op: "commit" })).code, "operation");
  const q = { ...a, op: "move", ...final };
  const b = await send(q);
  assert.ok(b.ok && !b.awaiting && b.owner === a.destination && b.generation > a.generation);
  assert.equal(b.sequence, 8);
  assert.deepEqual((await service.baseline(a.owner)).accepted, []);
  const [rest] = (await service.baseline(b.owner)).accepted;
  assert.equal(rest.x, 9);
  assert.equal(rest.generation, b.generation);
  const snap = await send({ op: "snapshot" });
  assert.equal(snap.members.length, 1);
  assert.equal(snap.members[0].generation, b.generation);
  assert.equal(snap.members[0].session, a.session);
  assert.equal("committed" in snap.members[0], false);
  assert.deepEqual((await send({ op: "renew", owner: b.owner, members: snap.members })).accepted, [a.id]);
  assert.equal((await send(q)).generation, b.generation);
  assert.deepEqual((await service.input(a.owner, [{ ...input, sequence: 9 }])).accepted, []);
  const live = { ...input, ...b, sequence: 9 };
  assert.equal((await service.input(b.owner, [live])).accepted.length, 1);
  assert.equal((await service.input(b.owner, [live])).accepted.length, 0);
  assert.ok((await send({ ...live, op: "release" })).ok);
  assert.equal((await service.input(b.owner, [{ ...live, sequence: 10 }])).accepted.length, 0);
});

test("regression: a restarted home can replace the membership its lost connection left", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { service, send, drop } = pilot(true);
  const { home, key } = await send({ op: "socketRoute", id: 1, login: "one", display: "One" });
  // A home's own admission of the account, as every copy of a home would make it.
  const saved = [];
  async function connect(players = new Map()) {
    const who = { id: 1 };
    assert.ok(await socketHome({ islandName: "island:" + home, players, env: { MOVEMENT_CONTROL: service },
      saveAttachment(p) { saved.push(p.seat.connection); } })
      .verify(who, new Headers({ "x-player-home": home, "x-player-home-key": key })));
    return who.seat;
  }
  const lost = await connect(), first = await send({ ...admit(1), seat: lost });
  assert.ok(first.ok);
  // The home restarts, and the page is back two seconds later on a new connection.
  now += 2000;
  const seat = await connect(), back = { ...admit(1), session: "test-connection-back", seat };
  const refused = await send(back);
  assert.deepEqual([refused.ok, refused.code, refused.generation], [false, "stale", first.generation]);
  // Only this directory's own current seat, on the account's latest connection, is told anything.
  for (const other of [undefined, lost, { ...seat, key: "another-key" }, { ...seat, home: home + 1 },
    { ...seat, revision: seat.revision + 1 }, { ...seat, connection: undefined }]) {
    const a = await send({ ...back, seat: other });
    assert.deepEqual([a.ok, a.generation], [false, undefined]);
  }
  // The replacement stands, but the owner never heard of it. Asking again with the same seat finishes it.
  drop("before-install");
  assert.equal((await send({ ...back, replace: refused.generation })).code, "recover");
  const again = await send(back);
  assert.ok(again.ok && again.generation > first.generation);
  assert.equal((await service.input(again.owner, [{ ...back, ...again, ...final.motion, sequence: 1 }])).accepted.length, 1);
  // The replaced copy of the home still runs. Whatever it asks for its own connection, it cannot take the player back.
  for (const replace of [0, first.generation, again.generation]) {
    const late = await send({ ...admit(1), seat: lost, replace });
    assert.deepEqual([late.code, late.generation], ["stale", undefined]);
  }
  // Nor can the latest connection with a generation that has passed.
  const passed = await send({ ...back, session: "test-connection-next", replace: first.generation });
  assert.deepEqual([passed.code, passed.generation], ["stale", undefined]);
  assert.equal((await send({ ...back, op: "read" })).generation, again.generation);
  // A check of the seat for a player who is already there is no new connection.
  await send({ op: "socketVerify", id: 1, home, key });
  // Named to one copy, then a newer connection is verified at the next one: the first copy's replacement comes too late.
  assert.equal((await send({ ...back, session: "test-connection-next" })).generation, again.generation);
  const newer = await connect();
  assert.equal((await send({ ...back, session: "test-connection-next", replace: again.generation })).code, "stale");
  assert.equal((await send({ ...back, op: "read" })).generation, again.generation);
  const last = { ...admit(1), session: "test-connection-last", seat: newer }, named = await send(last);
  assert.equal(named.generation, again.generation);
  assert.ok((await send({ ...last, replace: named.generation })).ok);
  // A second connection that its home then refuses leaves the one it has as the latest, after a restart too.
  const there = { id: 1, seat: { ...newer } }, other = await connect(new Map([[1, there]]));
  assert.ok(other.connection > newer.connection);
  assert.deepEqual(saved, [other.connection]);
  assert.equal((await send({ ...last, session: "test-connection-kept", seat: newer })).generation, undefined);
  assert.ok((await send({ ...last, session: "test-connection-kept", seat: there.seat })).generation > named.generation);
  // A visit to a venue ends the outdoor membership and the seat's old revision with it.
  const away = await send({ ...there.seat, op: "socketMove", destination: "emberden-casino" });
  const returned = await send({ ...there.seat, op: "socketMove", revision: away.revision, source: away.source, destination: seat.source });
  assert.ok((await send({ ...back, seat: { ...there.seat, revision: returned.revision } })).ok);
  assert.equal((await send({ ...admit(1), seat: there.seat })).generation, undefined);
});

test("contract: mixed-age renewals preserve individual expiry across directory and owner wakes", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { service, send } = pilot();
  const a = move(await send(admit(1)));
  now += 6000;
  const b = move(await send(admit(2))), c = move(await send(admit(3)));
  const young = b.owner === a.owner ? b : c;
  assert.equal(young.owner, a.owner);
  assert.equal((await service.input(a.owner, [a, young].map(p => ({ ...p, ...final.motion, sequence: 1 })))).accepted.length, 2);
  now += 9000;
  const answer = await send({ op: "renew", owner: a.owner, members: [a, young] });
  assert.deepEqual(answer.accepted, [a.id, young.id]);
  assert.equal(answer.expiresAt, young.expiresAt);
  now = young.expiresAt + 1;
  assert.deepEqual((await service.baseline(a.owner)).accepted.map(p => p.id), [a.id]);
  assert.deepEqual((await send({ op: "renew", owner: a.owner, members: [young] })).accepted, []);
});

test("rule: uncertain source or destination RPC blocks both writers until recovery", async () => {
  for (const phase of ["freeze", "install"]) {
    const { service, send, drop } = pilot();
    const a = move(await send(admit(1)));
    const q = { ...a, ...final.motion, sequence: 1 };
    assert.equal((await send({ ...a, op: "move" })).code, "no-pose");
    assert.equal((await service.input(a.owner, [q])).accepted.length, 1);
    drop(phase);
    assert.equal((await send({ ...a, op: "move" })).code, "recover");
    const current = await send({ ...a, op: "read" });
    assert.equal(current.owner, phase === "freeze" ? a.owner : a.destination);
    if (current.awaiting) assert.deepEqual(current.motion, final.motion);
    const next = { ...q, ...current, sequence: 2 };
    assert.deepEqual((await service.input(current.owner, [next])).accepted, []);
    const restored = await send({ ...a, op: "recover" });
    assert.ok(restored.ok && !restored.awaiting && !restored.pending);
    assert.equal((await service.input(current.owner, [next])).accepted.length, 1);
    assert.equal((await send({ op: "counts" })).owners.reduce((n, p) => n + p.seats, 0), 1);
  }
});

test("contract: outside roster and voice follow one epoch while a hold retains only the public row", async () => {
  const { send } = pilot();
  let now = Date.now(), optIn = false;
  const view = outsideMembership((id, session) => session === admit(id).session &&
    { display: "fixture", since: 1, eligible: optIn, canPublish: true }, () => now);
  const member = move(await send(admit(1)));
  const first = await send({ op: "snapshot" });
  assert.deepEqual(view.replace(first), [1]);
  assert.equal(view.committed(1).canPublish, false);
  optIn = true;
  assert.deepEqual(view.replace(await send({ op: "snapshot" })), [1]);
  assert.equal(view.committed(1).eligible, true);
  const hold = await send({ ...member, op: "hold" });
  const held = await send({ op: "snapshot" });
  assert.equal(held.members.length, 0);
  assert.deepEqual(view.replace(held), [1]);
  assert.equal(view.replace(first), null);
  assert.equal(view.committed(1), null);
  assert.deepEqual(view.rosterView().rows, [{ id: 1, display: "fixture", zone: "outside", since: 1, held: true }]);
  assert.equal(view.replace({ ...held, epoch: held.epoch + 1, held: [{ ...held.held[0], zone: "private" }] }), null);
  now = hold.expiresAt;
  assert.deepEqual(view.rosterView().rows, []);
});

test("rule: a crowded movement owner can split without attributing another socket home's CPU to it", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { service, send } = pilot(true);
  const members = [], others = [];
  for (let id = 1; id <= 52; id++) {
    const q = admit(id), a = await send(q);
    (a.owner === 1 ? members : others).push({ ...a, session: q.session });
  }
  assert.equal(members.length, 26);
  const candidate = members[1];
  candidate.movable = true;
  await service.input(1, [{ ...candidate, sequence: 1, ...final.motion }]);
  others[0].movable = true;
  await service.input(2, [{ ...others[0], sequence: 1, ...final.motion }]);
  const renew = (owner = 1) => send({ op: "renew", owner, members: owner === 1 ? members : others, occupancy: true });
  for (let i = 0; i < 4; i++, now += 3000) {
    assert.equal((await renew()).moved, undefined);
    assert.equal((await renew(2)).moved, undefined);
  }
  const before = (await send({ op: "counts" })).balancing.owners[0];
  assert.equal(before.occupancyOnly, true);
  const result = await renew();
  assert.equal(result.decision, "split");
  assert.equal(result.moved.id, candidate.id);
  assert.equal(result.moved.owner, 3);
  assert.equal((await renew(2)).moved.owner, 3);
  assert.equal((await send({ op: "counts" })).owners.filter(p => p.seats).length, 3);
});

test("contract: real owner heartbeats trigger a safe split only after sustained pressure", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { send, service } = pilot(true);
  const people = [];
  for (let id = 1; id <= 6; id++) people.push({ ...await send(admit(id)), session: admit(id).session });
  const members = people.filter(p => p.owner === 1);
  const first = members[0];
  first.movable = true;
  await service.input(1, [{ ...first, sequence: 1, ...final.motion }]);
  const renew = at => send({ op: "renew", owner: 1, members,
    sample: { at, cpu: 0.94, incoming: 0, outgoing: 0, tickLate: 0, snapshotAge: 0, backlog: 0 } });
  assert.equal((await renew(now)).decision, "stay");
  assert.equal((await renew(now)).decision, "unknown");
  now += 5000;
  assert.equal((await renew(now)).moved, undefined);
  now += 5000;
  const split = await renew(now);
  assert.equal(split.decision, "divert");
  assert.equal(split.moved.owner, 3);
  assert.equal(split.accepted.includes(first.id), false);
  assert.equal((await service.baseline(3)).accepted[0].sequence, 1);
  assert.equal((await send({ op: "counts" })).balancing.moves, 1);
  assert.equal((await send({ ...first, op: "release" })).code, "stale");
});

test("contract: a full thousand-account island still splits and a reduced pool preserves existing writers", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { service, send, configure } = pilot(true);
  configure("48");
  const members = [];
  for (let id = 1; id <= 1000; id++) {
    const q = admit(id), a = await send(q);
    assert.ok(a.ok);
    if (a.owner === 1) members.push({ ...a, session: q.session });
  }
  const { owners, balancing } = await send({ op: "counts" });
  assert.equal(balancing.limit, 48);
  assert.equal(owners.filter(p => p.seats).length, 36);
  assert.ok(owners.every(p => p.seats <= 28));
  assert.equal((await send(admit(1001))).code, "full");
  members[0].movable = true;
  await service.input(1, [{ ...members[0], sequence: 1, ...final.motion }]);
  const renew = () => send({ op: "renew", owner: 1, members, occupancy: true });
  for (let i = 0; i < 4; i++, now += 3000) assert.equal((await renew()).moved, undefined);
  const { moved } = await renew();
  assert.equal(moved.owner, 37);
  configure("32");
  const key = { ...moved, session: members[0].session };
  assert.deepEqual((await send({ op: "renew", owner: 37, members: [key] })).accepted, [key.id]);
  assert.equal((await send({ op: "counts" })).owners[36].active, 1);
  assert.equal((await send({ ...key, op: "move", destination: 36, transfer: crypto.randomUUID() })).code, "destination");
});

test("rule: co-located admissions add capacity, and switching balancing off drains without losing owners", async () => {
  const { send, disable } = pilot(true);
  for (let i = 1; i <= 200; i++) assert.ok((await send(admit(i))).ok);
  const { owners, balancing } = await send({ op: "counts" });
  assert.equal(owners.filter(p => p.seats).length, 8);
  assert.ok(owners.every(p => p.seats <= 28));
  assert.equal(balancing.overflows, 6);
  disable();
  assert.ok((await send(admit(201))).owner <= 2);
  assert.equal((await send({ op: "snapshot" })).members.length, 201);
});

// Seat a crowd the way the edge does. Each socket claims movement through its own home: as it is seated,
// once all are seated and in reverse, or when the test calls claim.
async function seated(send, players, claims) {
  const seats = [], members = [];
  const claim = async (id, hints) => {
    const q = { ...admit(id), seat: seats[id], ...hints }, a = await send(q);
    assert.ok(a.ok);
    members.push({ ...a, session: q.session, home: seats[id].home, movable: true });
  };
  for (let id = 1; id <= players; id++) {
    const r = await send({ op: "socketRoute", id, login: "u" + id, display: "u" + id });
    seats[id] = { id, home: r.home, key: r.key };
    if (claims === "seated") await claim(id);
  }
  if (claims === "delayed") for (let id = players; id >= 1; id--) await claim(id);
  return { seats, members, claim };
}
// One list per input stream: the players of one socket home on one movement owner.
function streams(members) {
  const groups = new Map();
  for (const m of members) {
    const key = m.home + ":" + m.owner;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  return [...groups.values()];
}
const ownersOf = (members, home) => new Set(members.filter(m => m.home === home).map(m => m.owner));

test("regression: every Phase B crowd keeps a socket home to two movement owners, in either claim order", async () => {
  for (const [players, drill] of [[16], [32], [48], [64], [80], [100], [64, "two-homes"], [64, "two-owners"]]) for (const claims of ["seated", "delayed"]) {
    const { send, configure } = pilot(true, drill);
    configure("48");
    const { members } = await seated(send, players, claims);
    for (const home of new Set(members.map(m => m.home)))
      assert.ok(ownersOf(members, home).size <= 2, players + " players" + (drill ? ", " + drill : "") + ", claims " + claims + ": home " + home);
  }
});

test("rule: a home of 64 keeps to three movement owners of its own, in either claim order", async () => {
  for (const [players, limit] of [[64, "48"], [200, "48"], [1000, "48"], [200, "64"]]) for (const claims of ["seated", "delayed"]) {
    const { send, configure, homeSeats } = pilot(true);
    configure(limit);
    homeSeats("64");
    const { members } = await seated(send, players, claims);
    for (const home of new Set(members.map(m => m.home))) for (const owner of ownersOf(members, home))
      assert.ok([home, home + 16, home + 32].includes(owner), players + " players, claims " + claims + ": home " + home + " on owner " + owner);
  }
});

test("regression: fifteen minutes of occupancy heartbeats move nobody in the largest Phase B crowd", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { service, send, configure } = pilot(true);
  configure("48");
  const { seats, members } = await seated(send, 100, "seated");
  const homes = new Set(members.map(m => m.home)), groups = streams(members);
  // Every player is free to move and holds a pose to move with.
  for (const list of groups) await service.input(list[0].owner, list.map(m => ({ ...m, sequence: 1, ...final.motion })));
  for (let round = 0; round < 300; round++, now += 3000) {
    for (const home of homes)
      await send({ op: "socketRenew", seats: members.filter(m => m.home === home).map(m => seats[m.id]) });
    for (const list of groups) {
      const a = await send({ op: "renew", owner: list[0].owner, members: list, occupancy: true });
      assert.equal(a.accepted.length, list.length);
      assert.equal(a.moved, undefined, "moved at " + round * 3 + " s");
    }
  }
  assert.equal((await send({ op: "counts" })).balancing.moves, 0);
});

// Home 1's 28 players on owner 1, three of them by a prior owner: that outranks the pair, and is how an
// owner comes to stand in the split band. Then a heartbeat every 3 s, with reading() choosing what each
// owner's stream reports.
async function shed(clock, reading) {
  const { service, send, configure } = pilot(true);
  configure("48");
  const { seats, members, claim } = await seated(send, 56);
  const first = [];
  for (let id = 1; id <= 56; id++) if (seats[id].home === 1) first.push(id);
  for (const [i, id] of first.entries()) await claim(id, i < 25 ? {} : { last: 1 });
  assert.deepEqual(members.map(m => m.owner), Array(28).fill(1));
  await service.input(1, members.map(m => ({ ...m, sequence: 1, ...final.motion })));
  const moves = [];
  for (let round = 0; round < 60; round++, clock.now += 3000) {
    await send({ op: "socketRenew", seats: members.map(m => seats[m.id]) });
    for (const list of streams(members)) {
      const a = await send({ op: "renew", owner: list[0].owner, members: list, ...reading(list[0].owner) });
      if (!a.moved) continue;
      moves.push(a.moved.owner);
      Object.assign(members.find(m => m.id === a.moved.id), a.moved);
    }
  }
  return { moves, seats: (await send({ op: "counts" })).owners.filter(p => p.seats).map(p => [p.owner, p.seats]) };
}
const calm = at => ({ sample: { at, cpu: .05, incoming: .1, outgoing: .1, tickLate: 0, snapshotAge: 0, backlog: 0 } });

test("regression: a split moves a player to its home's other owner before it opens a third", async t => {
  const clock = { now: 100000 };
  t.mock.method(Date, "now", () => clock.now);
  // The first move opens owner 33 on seats alone. The next two need its current resource reading.
  const { moves, seats } = await shed(clock, owner => owner === 33 ? calm(clock.now) : { occupancy: true });
  assert.deepEqual(moves, [33, 33, 33]);
  assert.deepEqual(seats, [[1, 25], [33, 3]]);
});

test("rule: an occupied owner of the pair takes a split only on a current resource reading", async t => {
  const clock = { now: 100000 };
  t.mock.method(Date, "now", () => clock.now);
  // On seats alone, and on one reading left to age, the later moves open owners as they always did.
  assert.deepEqual((await shed(clock, () => ({ occupancy: true }))).moves, [33, 2, 3]);
  let fed = false;
  const once = owner => owner === 33 && !fed ? (fed = true, calm(clock.now)) : { occupancy: true };
  assert.deepEqual((await shed(clock, once)).moves, [33, 2, 3]);
});

test("rule: the pair a split tries first is its mover's, not the first member's", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { service, send, configure } = pilot(true);
  configure("48");
  const { seats, members, claim } = await seated(send, 100);
  // Owner 1 holds 25 of home 1 and, by a prior owner, three of home 4. Only those three may move.
  const of = home => seats.filter(s => s?.home === home).map(s => s.id);
  for (const id of of(1).slice(0, 25)) await claim(id);
  for (const id of of(4).slice(0, 3)) await claim(id, { last: 1 });
  assert.deepEqual(members.map(m => m.owner), Array(28).fill(1));
  await service.input(1, members.map(m => ({ ...m, sequence: 1, ...final.motion })));
  const list = members.map(m => ({ ...m, movable: m.home === 4 }));
  let moved;
  for (let round = 0; round < 20 && !moved; round++, now += 3000) {
    for (const home of [1, 4]) await send({ op: "socketRenew", seats: list.filter(m => m.home === home).map(m => seats[m.id]) });
    moved = (await send({ op: "renew", owner: 1, members: list, occupancy: true })).moved;
  }
  // Home 4 keeps to owners 4 and 34. The first member's home would say 33, and pool order 2.
  assert.deepEqual([moved.id, moved.owner], [list[25].id, 4]);
});

test("rule: a home's pair needs a seat this directory issued, and yields to a party, a prior owner and a pool without overflow owners", async () => {
  const { send, configure } = pilot(true);
  configure("48");
  assert.equal((await send({ ...admit(900), near: 7 })).owner, 1);
  const { seats, members, claim } = await seated(send, 4, "seated");
  assert.deepEqual(members.map(m => [m.home, m.owner]), [[1, 1], [2, 2], [1, 1], [2, 2]]);
  const two = [];
  for (let id = 5; id <= 12; id++) {
    const r = await send({ op: "socketRoute", id, login: "u" + id, display: "u" + id });
    seats[id] = { id, home: r.home, key: r.key };
    if (r.home === 2) two.push(id);
  }
  await claim(two[0], { party: 1 });
  await claim(two[1], { last: 1 });
  await claim(two[2]);
  assert.deepEqual(members.slice(4).map(m => m.owner), [1, 1, 2]);

  // The default pool has no owner above the homes. A third home still starts on its own owner.
  const small = pilot(true);
  const crowd = await seated(small.send, 64, "delayed");
  assert.deepEqual((await small.send({ op: "counts" })).owners.filter(p => p.seats).map(p => [p.owner, p.seats]),
    [[1, 28], [2, 28], [3, 8]]);
  assert.deepEqual([...ownersOf(crowd.members, 3)], [3]);
});

test("contract: alarm recovers abandoned moves but never revives a revoked owner", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  for (const failure of ["freeze", "install", "release"]) {
    const { send, service, drop, alarm } = pilot(true);
    const a = move(await send(admit(1)));
    await service.input(1, [{ ...a, sequence: 1, ...final.motion }]);
    drop(failure === "release" ? "freeze" : failure);
    assert.equal((await send({ ...a, op: failure === "release" ? "release" : "move" })).code, "recover");
    assert.equal((await send({ op: "counts" })).balancing.repairs, 1);
    now += 1001;
    await alarm();
    assert.equal((await send({ op: "counts" })).balancing.repairs, 0);
    const seats = (await service.baseline(1)).accepted.concat((await service.baseline(2)).accepted);
    assert.equal(seats.length, failure === "release" ? 0 : 1);
    if (seats.length) assert.equal(seats[0].owner, failure === "freeze" ? 1 : 2);
  }
});

test("regression: a pending stop fences directory and encounter access before the owner acknowledges", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  for (const op of ["hold", "travel", "release"]) {
    const h = pilot(true), a = move(await h.send(admit(1)));
    await h.service.input(a.owner, [{ ...a, sequence: 1, ...final.motion }]);
    h.drop("before-freeze");
    assert.equal((await h.send({ ...a, op })).code, "recover");
    h.drop("freeze");
    for (let attempt = 0; attempt < 2; attempt++) {
      const book = h.book();
      assert.equal(book.current(a.id), undefined);
      assert.throws(() => book.advance({ ...a, action: 1 }), /lost its movement owner/);
      for (const blocked of ["read", "move", "recover", "resume", "admit"])
        assert.equal((await h.send({ ...a, op: blocked })).code, "recover", blocked);
      assert.deepEqual((await h.send({ op: "snapshot" })).members, []);
      const renewed = await h.send({ op: "renew", owner: a.owner, members: [a] });
      assert.deepEqual(renewed.accepted, []);
      assert.equal(book.row(a.id).until, a.expiresAt);
      assert.equal((await h.send({ op: "counts" })).owners[0].seats, 1);
      now += 1001;
      await h.alarm();
    }
    assert.equal((await h.send({ op: "counts" })).balancing.repairs, 0);
    const read = await h.send({ ...a, op: "read" });
    if (op === "release") assert.equal(read.code, "stale");
    else assert.equal(read.state, op === "hold" ? "held" : "returning");
    assert.deepEqual((await h.service.baseline(a.owner)).accepted, []);
  }
});

test("rule: release supersedes an uncertain hold and cannot be forgotten by a pilot disable", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const h = pilot(true), a = move(await h.send(admit(1)));
  for (const op of ["hold", "release"]) {
    h.drop("freeze");
    assert.equal((await h.send({ ...a, op })).code, "recover");
  }
  h.pilotEnabled(false);
  now += 1001;
  await h.alarm();
  h.pilotEnabled(true);
  assert.equal((await h.send({ ...a, op: "hold" })).code, "recover");
  assert.equal((await h.send({ ...a, op: "read" })).code, "recover");
  assert.equal((await h.send({ ...a, op: "release", session: "different-session" })).ok, false);
  now = a.expiresAt;
  const fresh = await h.send(admit(1));
  assert.ok(fresh.ok && fresh.generation > a.generation);
  assert.equal((await h.send({ ...a, op: "release" })).code, "stale");
  assert.equal((await h.send({ op: "counts" })).balancing.repairs, 0);
});

test("contract: an idle overflow owner merges only after both owners sustain three quiet minutes", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const { send, service } = pilot(true);
  const first = move(await send(admit(1))), second = move(await send(admit(2)));
  await service.input(second.owner, [{ ...second, ...final.motion, sequence: 1 }]);
  const placed = await send({ ...second, op: "move", destination: 3 });
  assert.equal(placed.owner, 3);
  const overflow = { ...placed, session: second.session, movable: true };
  const renew = p => send({ op: "renew", owner: p.owner, members: [p],
    sample: { at: now, cpu: .05, incoming: .1, outgoing: .1, tickLate: 0, snapshotAge: 0, backlog: 0 } });
  for (let i = 0; i <= 36; i++, now += 5000) {
    await renew(first);
    const reply = await renew(overflow);
    if (i < 36) assert.equal(reply.moved, undefined);
    else {
      assert.equal(reply.decision, "merge");
      assert.equal(reply.moved.owner, first.owner);
      assert.ok(reply.moved.generation > placed.generation);
      assert.deepEqual(reply.accepted, []);
    }
  }
  assert.equal((await send({ op: "counts" })).owners[2].seats, 0);
  assert.deepEqual((await service.baseline(3)).accepted, []);
  assert.equal((await service.baseline(1)).accepted[0].sequence, 1);
});

test("contract: delivery revision follows membership, not snapshot reads, reservations or lease extensions", () => {
  const { send, wake, wait } = book();
  const snap = () => send({ op: "snapshot" });
  const empty = snap(), a = move(send(admit(1))), initial = snap();
  assert.ok(empty.revision > 0 && initial.revision > empty.revision);
  wait(1000);
  const renew = () => send({ op: "renew", owner: a.owner, members: [a] });
  assert.equal(renew().expiresAt, initial.members[0].expiresAt);
  wake();
  wait(14000);
  assert.equal(renew().expiresAt, initial.members[0].expiresAt + 15000);
  const again = snap();
  assert.ok(again.epoch > initial.epoch);
  assert.equal(again.revision, initial.revision);
  const read = () => send({ ...a, op: "read" });
  const { ticket } = send({ ...a, op: "reserve" });
  const { ready } = send({ ...a, op: "prepare", ticket });
  assert.equal(read().revision, initial.revision);
  const next = send({ ...a, op: "commit", ready, ...final });
  const committed = read().revision;
  assert.ok(committed > initial.revision);
  assert.equal(snap().members.length, 0);
  const b = { ...a, ...next, op: "confirm" };
  send(b);
  const confirmed = snap().revision;
  assert.ok(confirmed > committed);
  send(b);
  assert.equal(read().revision, confirmed);
  send({ ...b, op: "hold" });
  const held = snap().revision;
  assert.ok(held > confirmed);
  send({ ...b, op: "resume" });
  const resumed = read().revision;
  assert.ok(resumed > held);
  wait(45000);
  assert.ok(snap().revision > resumed);
});

test("regression: losing the freeze request still invalidates every old delivery plan before alarm recovery", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const h = pilot(true), a = move(await h.send(admit(1))), b = move(await h.send(admit(2)));
  const before = await h.send({ op: "snapshot" });
  const check = () => h.send({ ...b, op: "read" });
  assert.equal((await check()).revision, before.revision);
  h.drop("before-freeze");
  assert.equal((await h.send({ ...a, op: "release" })).code, "recover");
  const during = await check();
  assert.ok(during.revision > before.revision);
  assert.equal((await h.send({ op: "snapshot" })).revision, during.revision);
  now += 1001;
  await h.alarm();
  const after = await h.send({ op: "snapshot" });
  assert.equal(after.members.length, 1);
  assert.equal((await check()).revision, after.revision);
  now = b.expiresAt;
  await h.alarm();
  assert.ok((await h.send({ op: "snapshot" })).revision > after.revision);
});

// The page stops reconnecting on `replaced` and dials again on `stale` (src/js/net.js).
test("regression: a seat that lapses, unanswered or while its home was held up, closes with a reason the page retries", async t => {
  let now = 1000, directory = "down", elsewhere = [];
  t.mock.method(Date, "now", () => now);
  const evictions = [], players = new Map();
  const home = socketHome({
    players,
    saveAttachment() {},
    evict(p, reason) { evictions.push([p.id, reason]); players.delete(p.id); },
    env: { MOVEMENT_CONTROL: { async command({ seats }) {
      if (directory === "down") throw new Error("simulated directory outage");
      return { ok: true, accepted: directory === "refuse" ? [] : seats.map(s => s.id), elsewhere, expiresAt: now + 45000 };
    } } }
  });
  const seat = id => {
    const p = { id, seat: { id, until: now + 25000 } };
    players.set(id, p);
    home.changed(p);
    return p;
  };
  seat(1);
  seat(2);

  // The directory is away and both seats are still alive: nobody leaves, and the home asks again in 2 s.
  await home.tick();
  assert.deepEqual(evictions, []);
  assert.equal(home.deadline(), 3000);

  // Twenty-five seconds without one answer. Both seats have lapsed. The sockets close, as today.
  now = 26001;
  await home.tick();
  assert.deepEqual(evictions.map(([id]) => id), [1, 2]);
  // The defect: this reads "replaced" today, which the page never recovers from.
  assert.deepEqual(evictions, [[1, "stale"], [2, "stale"]]);

  // An explicit refusal is still a replacement. This half passes before and after the patch.
  directory = "refuse";
  seat(3);
  await home.tick();
  assert.deepEqual(evictions.at(-1), [3, "replaced"]);

  // The home itself was held up past the end of both seats. The directory has let one go. The other
  // account has a newer seat by now, and its old page must not dial again and take that one's place.
  seat(4);
  seat(6);
  elsewhere = [6];
  now += 25001;
  await home.tick();
  assert.deepEqual(evictions.slice(-2), [[4, "stale"], [6, "replaced"]]);

  // A healthy answer evicts nobody.
  directory = "up";
  const kept = seat(5);
  await home.tick();
  assert.equal(evictions.length, 5);
  assert.equal(kept.seat.until, now + 45000);
});

// The cases above build a new directory for every command, so they cannot see anything the object keeps
// between commands, or one call that waits for another.
// One long-lived directory. `send` delivers as the runtime does: in order, and nothing while a callback of
// blockConcurrencyWhile runs. An error that leaves such a callback resets the object, and so does an abort.
function guarded(effects) {
  let refuseAlarm = false, block = null, last = Promise.resolve();
  const contexts = new Map(), resets = [];
  const ctx = name => {
    if (!contexts.has(name)) contexts.set(name, { id: { name }, storage: storage(),
      abort(reason) { resets.push(reason); },
      async blockConcurrencyWhile(fn) {
        let open;
        block = new Promise(resolve => { open = resolve; });
        try { return await fn(); }
        catch (error) { resets.push(error.message); throw error; }
        finally { block = null; open(); }
      } });
    return contexts.get(name);
  };
  const env = { ENVIRONMENT: "staging", MOVEMENT_PILOT: "1", DENSITY_BALANCE: "1",
    MOVEMENT_OWNERS: { getByName: name => new MovementOwner(ctx(name), env) } };
  const c = ctx("outside-v1"), set = c.storage.setAlarm.bind(c.storage);
  c.storage.setAlarm = async at => {
    if (refuseAlarm) throw new Error("simulated storage failure");
    return set(at);
  };
  class Directory extends MovementDirectory { static interactions = effects; }
  const open = () => new Directory(c, env), directory = open();
  function send(q) {
    const delivered = last.then(async () => {
      while (block) await block;
      return { answer: q === "alarm" ? directory.alarm() : directory.command(q) };
    });
    last = delivered;
    return delivered.then(({ answer }) => answer);
  }
  return { directory, open, send, resets, refuseAlarm(on) { refuseAlarm = on; } };
}
// What a call has come to once everything that needs no owner is done.
const soon = answer => Promise.race([answer, new Promise(resolve => setImmediate(resolve, "waiting"))]);
// Every installation waits until the test lets it through or fails it, as behind a slow or a lost reply.
function holdOwners(t) {
  const held = [], install = MovementOwner.prototype.install;
  t.mock.method(MovementOwner.prototype, "install", async function (q) {
    await new Promise((resolve, reject) => held.push(error => error ? reject(error) : resolve()));
    return install.call(this, q);
  });
  return held;
}

test("regression: a crowd that arrives together joins while one admission waits for its owner", async t => {
  const h = guarded(), held = holdOwners(t);
  const first = h.send(admit(1));
  assert.equal(await soon(first), "waiting");
  const { home, key } = await soon(h.send({ op: "socketRoute", id: 2, login: "two", display: "Two" }));
  assert.equal(home, 1);
  const seat = { id: 2, home, key }, own = "island:" + home;
  const joined = await soon(h.send({ op: "socketVerify", ...seat, connecting: true }));
  assert.deepEqual([joined.source, joined.revision, joined.connection], [own, 0, 1]);
  // A home that serves venues too also claims each arrival for itself.
  const claimed = await soon(h.send({ op: "socketMove", ...seat, source: own, revision: 0, destination: own }));
  assert.equal(claimed.revision, 1);
  // The others keep moving: every view they get asks for the revision first.
  assert.ok((await soon(h.send({ op: "revision" }))).ok);
  // The next admission waits for nobody else's owner. A roster asked for now waits for both, and
  // whoever comes after the roster is admitted after it.
  const second = h.send({ ...admit(2), seat: { ...seat, revision: 1, connection: 1 } });
  const roster = h.send({ op: "snapshot" }), third = h.send(admit(3));
  const waiting = async (...calls) => { for (const call of calls) assert.equal(await soon(call), "waiting"); };
  await waiting(second, roster, third);
  assert.equal(held.length, 2);
  held.pop()();
  assert.ok((await second).ok);
  await waiting(first, roster, third);
  assert.equal(held.length, 1);
  held.pop()();
  assert.ok((await first).ok);
  assert.deepEqual((await roster).members.map(m => m.id), [1, 2]);
  await waiting(third);
  held.pop()();
  assert.ok((await third).ok);
  assert.deepEqual(h.resets, []);
});

test("rule: admissions side by side keep each home's own deadline, one installation per request and one claim per character", async t => {
  const now = 100000, deadlines = [], transition = MovementOwner.prototype.transition;
  t.mock.method(Date, "now", () => now);
  t.mock.method(MovementOwner.prototype, "transition", function (request, ...rest) {
    deadlines.push(request.until);
    return transition.call(this, request, ...rest);
  });
  const h = guarded(), held = holdOwners(t);
  const ask = (id, until) => ({ ...admit(id), request: { id: crypto.randomUUID(), until: now + until } });
  const one = ask(1, 1500), first = h.send(one), second = h.send(ask(2, 2000)), copy = h.send(one);
  // Another account asks for the first one's character while its admission is under way.
  assert.equal((await soon(h.send({ ...admit(3), body: admit(1).body }))).code, "claimed");
  for (const call of [first, second, copy]) assert.equal(await soon(call), "waiting");
  assert.deepEqual([held.length, deadlines], [2, [now + 1500, now + 2000]]);
  held.pop()();
  assert.ok((await second).ok);
  // An owner that loses its request costs that player alone a recovery.
  const lost = h.send(ask(4, 2000));
  assert.equal(await soon(lost), "waiting");
  held.pop()(new Error("Network connection lost"));
  assert.equal((await lost).code, "recover");
  assert.equal(await soon(first), "waiting");
  held.pop()();
  assert.ok((await first).ok);
  assert.deepEqual(await copy, await first);
  const repairs = h.directory.ctx.storage.sql.exec("select id from repair").toArray().map(r => r.id);
  assert.deepEqual(repairs, [4]);
});

test("rule: a call that ends a membership waits for the admission before it, and no seat call overtakes it", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const h = guarded(), route = { op: "socketRoute", id: 1, login: "one", display: "One" };
  const { home, key } = await h.send(route), seat = { id: 1, home, key }, own = "island:" + home;
  assert.ok((await h.send({ op: "socketVerify", ...seat })).ok);
  let member = await h.send({ ...admit(1), seat: { ...seat, connection: 0 } });
  assert.ok(member.ok);
  const held = holdOwners(t);
  async function pass(waiting) {
    for (const call of waiting) assert.equal(await soon(call), "waiting");
    held.shift()();
  }
  // Whatever is not an admission itself runs alone, even a look at somebody else's place.
  const other = h.send(admit(2)), look = h.send({ op: "read", id: 1, session: admit(1).session });
  // Off to a venue: the check behind it reads the seat as the departure leaves it.
  const left = h.send({ op: "socketMove", ...seat, source: own, revision: 0, destination: "arcade" });
  const check = h.send({ op: "socketVerify", ...seat });
  await pass([other, look, left, check]);
  assert.equal((await look).generation, member.generation);
  assert.deepEqual([(await left).ok, (await check).source, (await check).revision], [true, "arcade", 1]);
  // Revoked: the account's next connection cannot come back in on the old seat.
  const third = h.send(admit(3)), revoked = h.send({ op: "socketRevoke", id: 1 }), again = h.send(route);
  await pass([third, revoked, again]);
  assert.ok((await revoked).ok);
  assert.notEqual((await again).key, key);
  // Lapsed: the sweep takes the membership along, so whichever call comes first takes its turn.
  now += 15001;
  const fourth = h.send(admit(4)), counts = h.send({ op: "socketCounts" });
  await pass([fourth, counts]);
  assert.equal((await counts).total, 0);
  // With all of them done, a seat call answers at once again.
  const fifth = h.send(admit(5));
  assert.ok((await soon(h.send(route))).ok);
  await pass([fifth]);
  assert.deepEqual((await h.send({ op: "snapshot" })).members.map(m => m.id), [2, 3, 4, 5]);
});

test("rule: a second connection that joins during an admission takes the player over afterwards", async t => {
  const h = guarded(), { home, key } = await h.send({ op: "socketRoute", id: 1, login: "one", display: "One" });
  const seat = { id: 1, home, key }, join = async () => {
    const r = await soon(h.send({ op: "socketVerify", ...seat, connecting: true }));
    return { ...seat, revision: r.revision, connection: r.connection };
  };
  const older = await join(), held = holdOwners(t);
  const first = h.send({ ...admit(1), seat: older });
  assert.equal(await soon(first), "waiting");
  const newer = await join(), back = { ...admit(1), session: "test-connection-back", seat: newer };
  assert.equal(newer.connection, older.connection + 1);
  const refused = h.send(back);
  assert.equal(await soon(refused), "waiting");
  held.shift()();
  assert.deepEqual([(await first).ok, (await refused).generation], [true, (await first).generation]);
  const replaced = h.send({ ...back, replace: (await first).generation });
  assert.equal(await soon(replaced), "waiting");
  held.shift()();
  assert.ok((await replaced).generation > (await first).generation);
  // The older connection has lost the player for good.
  assert.equal((await h.send({ ...admit(1), seat: older, replace: (await replaced).generation })).code, "stale");
});

test("rule: a transition without an end resets the directory after thirty seconds, and a failed call holds up nobody", async t => {
  const h = guarded(), route = id => ({ op: "socketRoute", id, login: "test-" + id, display: "Test " + id });
  // A departure that fails in its turn, and an alarm that fails in its own, leave the queue running.
  h.refuseAlarm(true);
  await assert.rejects(h.send(route(1)), /simulated/);
  t.mock.method(MovementBook.prototype, "sweep", () => { throw new Error("simulated sweep failure"); }, { times: 1 });
  await assert.rejects(h.send("alarm"), /simulated/);
  h.refuseAlarm(false);
  const revoke = t.mock.method(h.directory.ctx.storage, "transactionSync", () => { throw new Error("simulated write failure"); }, { times: 1 });
  await assert.rejects(h.send({ op: "socketRevoke", id: 1 }), /simulated/);
  revoke.mock.restore();
  assert.ok((await h.send(admit(2))).ok);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const held = holdOwners(t), stuck = h.send(admit(3));
  assert.equal(await soon(stuck), "waiting");
  assert.ok((await soon(h.send(route(4)))).ok);
  // The alarm repairs members too. It cannot begin in the middle of one's admission.
  const alarm = h.send("alarm");
  assert.equal(await soon(alarm), "waiting");
  t.mock.timers.tick(29999);
  assert.deepEqual(h.resets, []);
  t.mock.timers.tick(1);
  assert.match(h.resets.join(), /^A movement .* was reset$/);
  held.shift()();
  await Promise.all([stuck, alarm]);
  assert.ok((await h.send({ op: "counts" })).ok);
  t.mock.timers.tick(30000);
  assert.equal(h.resets.length, 1);
});

test("regression: a failed alarm write after a command never leaves the directory's block", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const h = guarded();
  h.refuseAlarm(true);
  // The command may answer `recover`. It must answer, and the object must survive.
  const answer = await h.directory.command(admit(1));
  assert.equal(typeof answer.ok, "boolean");
  assert.deepEqual(h.resets, []);
  h.refuseAlarm(false);
  const counts = await h.directory.command({ op: "counts" });
  assert.ok(counts.health.schedule >= 1, "and the failure is counted for the operator");
  assert.deepEqual(h.resets, []);
});

test("regression: a throwing encounter sweep cannot stop lease expiry or reset the directory", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const h = guarded(() => ({ command: () => ({ ok: false }), deadline: () => Infinity,
    sweep() { throw new Error("simulated encounter failure"); } }));
  const a = await h.directory.command(admit(1));
  assert.equal(a.state, "active");
  now += 46000;
  await h.directory.alarm();
  assert.deepEqual(h.resets, []);
  assert.equal((await h.directory.command({ ...a, session: admit(1).session, op: "read" })).code, "stale");
  const counts = await h.directory.command({ op: "counts" });
  assert.deepEqual([counts.health.effects, counts.health.alarms], [1, 0]);
});

test("regression: a lost owner extension stays uncertain and leaves a bounded renewal diagnosis", async t => {
  const h = guarded();
  const a = await h.directory.command(admit(1));
  const request = { op: "renew", owner: a.owner, members: [{ ...a, session: admit(1).session }] };
  const extend = MovementOwner.prototype.extend;
  const mock = t.mock.method(MovementOwner.prototype, "extend", async function (...args) {
    await extend.apply(this, args);
    throw Object.assign(new Error("Network connection lost: synthetic-private-detail"), { retryable: true });
  });
  assert.deepEqual(await h.directory.command(request), { ok: false, code: "recover" });
  assert.equal(mock.mock.callCount(), 1);
  const counts = () => h.directory.command({ op: "counts" });
  const fault = (await counts()).health.renewal;
  assert.equal((await counts()).health.caught, 1);
  assert.ok(fault.at > 0);
  assert.deepEqual(fault, { at: fault.at, step: "extend", reason: "network", remote: false, retryable: true });
  mock.mock.restore();
  assert.deepEqual((await h.directory.command(request)).accepted, [a.id]);
  assert.deepEqual((await counts()).health.renewal, fault);
  assert.deepEqual(h.resets, []);
});

test("regression: a directory rejection retains its fixed reason and never borrows the previous renewal step", async t => {
  const h = guarded();
  const a = await h.directory.command(admit(1));
  const q = { op: "renew", owner: a.owner, members: [{ ...a, session: admit(1).session }] };
  let failure;
  const renew = MovementBook.prototype.renew;
  t.mock.method(MovementBook.prototype, "renew", function (...args) {
    if (failure) throw failure;
    return renew.apply(this, args);
  });
  for (const [message, reason] of [["Loop depth limit exceeded", "depth"], ["code has been updated", "deploy"], ["transient issue", "transient"],
    ["canceled", "cancel"], ["will never generate", "never"], ["disposed", "dispose"], ["timed out", "timeout"],
    ["memory limit", "memory"], ["storage timeout", "timeout"], ["SQLite", "storage"], ["serialize", "clone"],
    ["queued", "overload"], ["disconnected", "disconnect"], [null, "range"]]) {
    const directory = h.open();
    failure = null;
    assert.deepEqual((await directory.command(q)).accepted, [a.id]);
    failure = message ? new Error(message) : new RangeError();
    assert.equal((await directory.command(q)).code, "recover");
    const { renewal } = (await directory.command({ op: "counts" })).health;
    assert.deepEqual([renewal.step, renewal.reason], ["book", reason]);
  }
  assert.deepEqual(h.resets, []);
});

test("contract: counts tells a restarted directory from a clean one", async t => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const h = guarded();
  await h.directory.command(admit(1));
  const first = (await h.directory.command({ op: "counts" })).health;
  assert.deepEqual([first.since, first.commands], [100000, 1]);
  // The same storage under a new object: memory is gone, and the start time says so.
  now += 5000;
  const second = (await h.open().command({ op: "counts" })).health;
  assert.deepEqual([second.since, second.commands], [105000, 0]);
});
