// Private land control and delivery. No service bindings or signed-in players.
import { test } from "node:test";
import assert from "node:assert/strict";
import "./cloudflare-host.mjs";
const { HostedRoom } = await import("../src/land/host.js");
const { LandMotion } = await import("../src/land/movement.js");

const profile = { LAND_MULTIPLAYER: "elastic-v1", LAND_SEATS: "16",
  LAND_HOMES: {}, LAND_DIRECTORY: {}, MOVEMENT_OWNERS: {} };
const pose = x => [x, ...Array(30).fill(0)];
const socket = () => ({ frames: [], send(data) { this.frames.push(JSON.parse(data)); }, close(code) { this.code = code; } });

test("rule: a pending upgrade takes one place and a failed session check returns it", async () => {
  const check = Promise.withResolvers();
  const host = seats => new HostedRoom({}, { ...profile, LAND_SEATS: seats }, () => true, () => check.promise);
  for (const invalid of ["", "0", "33", "2.5"]) assert.throws(() => host(invalid));
  const coast = host("1"), other = host("2");
  const first = coast.join({ owner: 1 });
  assert.equal((await coast.join({ owner: 1 })).status, 409);
  assert.equal((await coast.join({ owner: 2 })).status, 429);
  assert.equal(other.pending.size, 0);
  const ws = socket();
  other.room.join(ws, { owner: 1 }, Date.now());
  other.room.message(ws, '{"action":"activate","key":0}', Date.now());
  assert.equal(other.room.flags, 1);
  const unrelated = other.join({ owner: 2 });
  other.room.leave(ws);
  assert.equal(other.room.flags, 0);
  check.resolve(null);
  assert.equal((await unrelated).status, 403);
  assert.equal((await first).status, 403);
  assert.equal(coast.pending.size, 0);
  assert.equal(coast.homes.homes.size, 0);
});

test("regression: replacing every occupied seat fences each writer before closing the old socket", async t => {
  const tasks = [], commands = [];
  let generation = 0;
  const env = { ...profile, LAND_SEATS: "8", LAND_DIRECTORY: { getByName: () => ({
    command(q) {
      commands.push(q);
      if (q.op === "release") return { ok: true };
      return { ok: true, id: q.id, state: "active", owner: 1, generation: ++generation,
        sequence: 0, expiresAt: Date.now()+45000 };
    }
  }) } };
  const host = new HostedRoom({ waitUntil: p => tasks.push(p) }, env, () => true, () => ({}));
  const room = host.room;
  t.after(() => { for (const ws of room.seats.keys()) room.leave(ws); });
  host.homes.open = accept => accept({ ...socket(), readyState: 1 }, { status: 101 });
  const visitors = Array.from({ length: room.capacity }, (_, i) => ({ owner: i+1, session: "private" }));
  const wave = () => Promise.all(visitors.map(who => host.join(who)));
  await wave();
  const old = [...room.seats];
  assert.equal(old.length, room.capacity);
  room.message(old[0][0], '{"action":"activate","key":0}', Date.now());
  commands.length = 0;
  const joined = await wave();
  await Promise.all(tasks);
  assert.ok(joined.every(r => r.status === 101));
  assert.equal(room.flags, 1);
  assert.equal(room.seats.size, room.capacity);
  for (const [ws, seat] of old) {
    const first = commands.find(q => q.id === seat.owner);
    assert.equal(first.op, "admit");
    assert.equal(first.replace, seat.motion.generation);
    assert.notEqual(first.session, seat.session);
    assert.equal(ws.code, 4001);
  }
});

test("regression: an in-flight final step survives a writer move and its late receipt cannot rewind the player", async () => {
  const tasks = [], pending = Promise.withResolvers(), started = Promise.withResolvers();
  const prior = { id: 1, session: crypto.randomUUID(), generation: 1, owner: 1, sequence: 0, expiresAt: Date.now()+45000 };
  const next = { ...prior, ok: true, state: "active", owner: 2, generation: 2 };
  const service = new LandMotion({ waitUntil: p => tasks.push(p) }, {
    LAND_DIRECTORY: { getByName: () => ({ command: () => next }) },
    MOVEMENT_OWNERS: { getByName: () => ({ input(owner, moves) {
      if (owner === 1) { started.resolve(moves); return pending.promise; }
      return { ok: true, accepted: moves };
    } }) }
  });
  const ws = socket(), published = [], seat = { motion: prior, last: pose(1) };
  const room = { seats: new Map([[ws, seat]]), pose: (socket, player, value) => published.push(value[0]) };
  service.submit(room, ws, seat, seat.last);
  const old = await started.promise;
  await service.refresh(room, ws, prior);
  await tasks[1];
  assert.deepEqual(published, [1]);
  service.submit(room, ws, seat, seat.last = pose(2));
  await tasks[2];
  pending.resolve({ ok: true, accepted: old });
  await Promise.all(tasks);
  assert.deepEqual(published, [1, 2]);
  assert.equal(service.batches.size, 0);
});

test("contract: mixed land clients see the final distant step and a reused slot always starts fresh", t => {
  const { room } = new HostedRoom({}, profile, () => true, seat => seat.look);
  const views = room.views;
  const listener = socket(), legacy = socket(), mover = socket();
  t.after(() => { for (const ws of room.seats.keys()) room.leave(ws); });
  const watch = room.join(listener, { owner: 1 }, 0);
  room.join(legacy, { owner: 2 }, 0);
  const visit = room.join(mover, { owner: 3 }, 0);
  room.message(listener, '{"poses":1}', 0);
  room.pose(listener, watch, pose(0));
  const now = Date.now();
  room.pose(mover, visit, pose(99));
  views.flush(room, now);
  room.pose(mover, visit, pose(100));
  views.flush(room, now+60);
  assert.deepEqual(legacy.frames.at(-1), { type: "pose", id: visit.id, data: pose(100) });
  assert.deepEqual(listener.frames.at(-1).rows, [[visit.id, pose(99)]]);
  views.flush(room, now+501);
  assert.deepEqual(listener.frames.at(-1).rows, [[visit.id, pose(100)]]);
  room.pose(mover, visit, pose(1));
  views.flush(room, now+502);
  assert.deepEqual(listener.frames.at(-1).rows, [[visit.id, pose(1)]]);
  room.leave(mover);
  const other = room.join(mover, { owner: 4 }, 0);
  room.pose(mover, other, pose(101));
  views.flush(room, now+503);
  assert.deepEqual(listener.frames.at(-1).rows, [[other.id, pose(101)]]);
});
