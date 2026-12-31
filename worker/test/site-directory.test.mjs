// Offline Room -> SiteRoster -> Room -> browser contract. No Cloudflare calls, accounts, or movement sockets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { Directory } from "../src/site-directory.js";
import { multiplayerRuntime } from "../src/multiplayer-runtime.js";
import { roomRoster, rosterEnabled, rosterSources, rosterReply, rosterPauses, SOURCES } from "../src/room-roster.js";
import { chatMembersRoom } from "../src/room-chat-members.js";
import "../../src/js/site-roster.js";

function fixture(settings = {}) {
  const byName = new Map(), rooms = { getByName: name => byName.get(name) };
  const sources = rosterSources(settings);
  let directory = new Directory(rooms, 1, sources);
  const env = { SITE_ROSTER_ENABLED: "1", OOGA_CHAT_FEATURES: "chats",
    ROSTER: { getByName: () => ({ changed: async name => directory.invalidate(name) }) } };
  Object.assign(env, settings);
  for (const name of sources) {
    const room = { env, ctx: { id: { name }, waitUntil() {} }, players: new Map(), sent: [], chatRosters: new Map(),
      send(ws, text) { this.sent.push(typeof text === "string" ? JSON.parse(text) : text); },
      rosterView() { return { ...this.roster.view(this.profile), chats: this.chatRosters.size > 0 }; },
      rosterUpdate(frame) { return this.roster.apply(frame); },
      rosterChatCount(ids) { return chatMembersRoom.siteCount(this, new Set(ids)); } };
    room.roster = roomRoster(room);
    byName.set(name, room);
  }
  const [up, down] = byName.values();
  const flush = async (...changed) => {
    for (const room of changed) directory.invalidate(room.ctx.id.name);
    assert.deepEqual(await directory.flush(), []);
  };
  return { up, down, rooms, flush, summary: at => directory.summary(at), wake() { directory = new Directory(rooms, 100000001, sources); } };
}
const player = (id, zone, joinedAt = 1) => ({ id, display: "Ooga " + id, zone, joinedAt, ws: {}, x: 123, body: "private", voice: { token: "secret" } });

test("contract: every staging partition and casino relay shares one panel without leaking private voice routes", async () => {
  const env = { ENVIRONMENT: "staging", MOVEMENT_HOST: "partitioned", DESTINATION_ADMISSION: "1", DESTINATION_CASINO: "1",
    DESTINATION_SPHERE: "1", DESTINATION_STUDIO: "1", DESTINATION_ARCADE: "1", SITE_VOICE: "1" };
  const names = rosterSources(env);
  assert.equal(names.length, 38);
  assert.deepEqual(names.slice(-4), ["emberden-casino", "timechain-sphere", "dsb-studio", "arcade"]);
  assert.deepEqual(rosterSources({ ...env, MOVEMENT_HOST: "drain" }), names);
  assert.deepEqual(rosterSources({ ...env, ENVIRONMENT: "production" }), SOURCES);
  const production = { ...env, ENVIRONMENT: "production" };
  const disabled = fixture(production);
  assert.equal(disabled.up.roster, null);
  assert.equal(disabled.down.roster, null);
  production.MULTIPLAYER_RELEASE = "partitioned-v1";
  assert.deepEqual(rosterSources(production), names);
  assert.ok(fixture(production).up.roster);
  assert.equal(fixture({ ...production, CROWD_RUN: "fixture" }).up.roster, null);
  const { rooms, flush, up } = fixture(env);
  let id = 0;
  for (const name of names) {
    const room = rooms.getByName(name);
    for (let i = 0; i < 32; i++) {
      id++;
      room.players.set(id, player(id, name === "emberden-casino" ? "emberden" : "outside"));
    }
  }
  const source = rooms.getByName("island:32"), peer = source.players.values().next().value;
  peer.login = "private-login";
  peer.equipmentReady = true;
  peer.equipment = { revision: 9, wardrobe: { item: "private-hat" } };
  source.profile = p => p === peer ? "public-handle" : null;
  let paused = true;
  source.siteVoiceSummary = p => p === peer ? { gen: 787, at: "outside", listener: true, audio: 3, paused, session: "secret" } : null;
  await flush();
  const panel = globalThis.BL.siteRoster.create(1, () => assert.fail(), () => {});
  panel.apply(up.sent.at(-1));
  assert.equal(panel.rows.size, id - 1);
  assert.equal(panel.rows.get(peer.id).audio, 3);
  assert.equal(panel.rows.get(peer.id).profile, "public-handle");
  assert.equal(panel.rows.get(peer.id).outfit, 9);
  assert.doesNotMatch(JSON.stringify(up.sent), /private-login|private-hat/);
  peer.equipment.revision++;
  await flush(source);
  assert.equal(up.sent.at(-1).changes.length, 1);
  panel.apply(up.sent.at(-1));
  assert.equal(panel.rows.get(peer.id).outfit, 10);
  assert.equal(up.roster.voices().get(peer.id).source, "island:32");
  assert.equal(up.roster.voices().get(peer.id).gen, 787);
  assert.equal(up.roster.voices().get(peer.id).paused, true);
  assert.doesNotMatch(JSON.stringify(up.sent), /"routes"|island:32|"gen"|"paused"|secret/);
  assert.doesNotMatch(JSON.stringify([...up.roster.voices()]), /secret/);
  const sent = up.sent.length, revision = up.roster.view().revision;
  let refreshes = 0;
  up.siteVoiceChanged = () => refreshes++;
  paused = false;
  await flush(source);
  assert.equal(up.roster.voices().get(peer.id).paused, false);
  assert.equal(refreshes, 1);
  assert.equal(up.sent.length, sent, "a private pause cannot identify the player to other pages");
  assert.equal(up.roster.view().revision, revision);
  paused = true;
  peer.equipment.revision++;
  await flush(source);
  panel.apply(up.sent.at(-1));
  assert.equal(panel.rows.get(peer.id).outfit, 11);
  assert.equal(up.roster.voices().get(peer.id).paused, true);
  peer.held = {};
  await flush(source);
  panel.apply(up.sent.at(-1));
  assert.equal(panel.rows.get(peer.id).audio, undefined);
  assert.equal(panel.rows.get(peer.id).profile, undefined);
  assert.equal(panel.rows.get(peer.id).outfit, undefined);
  assert.equal(up.roster.voices().has(peer.id), false);
  assert.equal(panel.rows.size, id - 1);
  const heldRevision = up.roster.view().revision;
  source.env.SITE_VOICE = "0";
  up.env.SITE_VOICE = "0";
  peer.linksPaused = true;
  await flush(source);
  assert.equal(up.roster.linkPaused(peer.id), true, "a private pause needs no route");
  assert.equal(up.roster.view().revision, heldRevision);
  source.players.delete(peer.id);
  source.roster.depart(peer, true);
  await flush(source);
  assert.equal(up.roster.linkPaused(peer.id), true, "the pause travels with the crossing hold");
  assert.doesNotMatch(JSON.stringify(up.sent), /"paused"|island:32/);
});

test("regression #1483: two rooms share a single arrival across a lift, suite entry and replacement", async () => {
  const { up, down, flush, wake } = fixture({ ENVIRONMENT: "staging" });
  const notifications = [], client = globalThis.BL.siteRoster.create(1, () => assert.fail("unexpected gap"), (p, on) => notifications.push([p.id, on]));
  up.players.set(1, player(1, "emberden"));
  up.players.set(2, player(2, "emberden"));
  down.players.set(3, player(3, "emberden-aquarium"));
  up.chatRosters.set("chat", { ids: ["gh:3", "gh:4"] });
  await flush();
  client.apply(up.sent.at(-1));
  assert.equal(client.rows.size, 2);
  assert.equal(client.chatOnline, 1);
  assert.equal(down.sent.at(-1).chatOnline, 1);
  const old = up.players.get(2);
  up.players.delete(2);
  up.roster.depart(old, true);
  const sent = up.sent.length;
  await flush(up);
  assert.equal(up.sent.length, sent, "no empty frame and no departure during the switch");
  const peer = player(2, "emberden-aquarium", 2);
  down.profile = p => p === peer ? "public-handle" : null;
  peer.suiteEntry = { index: 4, whitelist: [1] };
  down.players.set(2, peer);
  await flush(down);
  client.apply(up.sent.at(-1));
  assert.equal(client.rows.get(2).zone, "emberden-aquarium");
  assert.deepEqual(Object.keys(up.sent.at(-1).changes[0]).sort(), ["display", "generation", "id", "zone"]);
  assert.equal(down.roster.welcome(peer).changes.length, 3);
  for (let index = 0; index < 6; index++) {
    peer.suite = { index, generation: 123 };
    await flush(down);
    client.apply(up.sent.at(-1));
    assert.equal(client.rows.get(2).zone, "emberden-p" + (index + 1));
    assert.equal(client.rows.get(2).profile, undefined);
  }
  wake();
  await flush();
  client.apply(up.sent.at(-1));
  assert.deepEqual(notifications, []);
  down.players.delete(2);
  up.players.set(2, player(2, "emberden", 3));
  await flush(up, down);
  client.apply(up.sent.at(-1));
  assert.equal(client.rows.get(2).zone, "emberden");
  assert.deepEqual(notifications, []);
  up.players.delete(2);
  await flush(up);
  client.apply(up.sent.at(-1));
  assert.deepEqual(notifications, [[2, false]]);
});

test("contract: a failed crossing expires, a failed relay recovers by snapshot, copies never participate", async () => {
  const { up, down, flush } = fixture();
  assert.equal(roomRoster({ ...up, copy: { chat: "private" } }), null);
  assert.equal(roomRoster({ ...up, env: { ...up.env, SITE_ROSTER_ENABLED: "0" } }), null);
  down.players.set(4, player(4, "emberden-aquarium"));
  up.players.set(1, player(1, "outside"));
  await flush();
  const prior = up.sent.at(-1);
  up.roster.apply({ unavailable: true });
  await flush(up);
  assert.equal(up.sent.at(-1).full, true);
  assert.equal(up.sent.at(-1).revision, prior.revision);
  down.players.clear();
  down.rosterView = () => ({ active: false, rows: [{ id: 4, since: 1, until: Date.now() - 1 }] });
  await flush(down);
  const leave = up.sent.at(-1).changes;
  assert.equal(leave.length, 1);
  assert.equal(leave[0].id, 4);
  assert.equal(leave[0].left, true);
  up.roster.apply(prior);
  assert.equal(up.sent.at(-1).changes, leave);
});

test("a destination departure cannot resurrect the earlier cached owner after a missed source notification", async () => {
  const { up, down, flush, summary } = fixture();
  assert.equal(summary().status, "warming");
  up.players.set(1, player(1, "outside"));
  up.players.set(2, player(2, "emberden"));
  await flush();
  up.players.delete(2);
  down.players.set(2, player(2, "emberden-aquarium", 2));
  await flush(down);
  const live = summary();
  assert.equal(live.accounts, 2);
  assert.equal(live.revision, up.sent.at(-1).revision);
  assert.deepEqual(live.owners.map(o => o.connected), [1, 1]);
  assert.equal(summary(live.at + 61000).status, "stale");
  assert.doesNotMatch(JSON.stringify(live), /display|zone|login|secret|Ooga/);
  down.players.clear();
  await flush(down);
  assert.equal(summary().accounts, 1);
  assert.equal(up.sent.at(-1).changes[0].left, true);
});

test("operator counts separate held and travelling accounts without publishing those flags to players", async () => {
  const { up, down, flush, summary } = fixture();
  const traveller = player(1, "emberden");
  up.players.set(1, traveller);
  up.players.set(2, { ...player(2, "outside"), held: { detail: "private" } });
  down.players.set(3, player(3, "emberden-aquarium"));
  await flush();
  up.players.delete(1);
  up.roster.depart(traveller, true);
  await flush(up);
  assert.equal(summary().accounts, 3);
  assert.deepEqual(summary().owners.map(o => [o.connected, o.held, o.pending]), [[0, 1, 1], [1, 0, 0]]);
  assert.doesNotMatch(JSON.stringify(down.sent), /held|private|until/);
});

test("regression: a delayed rename sampled before the lift cannot release its transfer hold", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 100000 });
  const { up, down, flush, summary } = fixture();
  const peer = player(2, "emberden");
  up.players.set(1, player(1, "outside"));
  up.players.set(2, peer);
  await flush();
  const update = up.rosterUpdate.bind(up);
  let late;
  up.rosterUpdate = frame => { late = frame; return true; };
  peer.display = "New name";
  await flush(up);
  up.players.delete(2);
  up.roster.depart(peer, true);
  up.rosterUpdate = update;
  assert.equal(update(late), true);
  await flush(up);
  assert.equal(summary().accounts, 2);
  assert.equal(summary().owners[0].pending, 1);
  down.players.set(2, player(2, "emberden-aquarium", 2));
  await flush(down);
  assert.equal(up.roster.view().rows.length, 1);
  assert.ok(!up.sent.some(f => f.changes?.some(r => r.id === 2 && r.left)));
});

test("contract: a full destination can transfer 1,000 accounts in one batch without reintroducing old seats", async t => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 10000 });
  const { up, down, flush, summary } = fixture();
  down.capacity = 1000;
  // Keep the real relay and aggregate the identical socket sends in this fixture.
  let frame, sends = 0;
  down.send = (_, text) => { sends++; frame = text; };
  for (let id = 1; id <= 1000; id++) down.players.set(id, player(id, "emberden-aquarium"));
  await flush();
  assert.equal(sends, 1000);
  assert.equal(JSON.parse(frame).changes.length, 1000);
  // One encoding across all synchronized admissions and repairs. Neither
  // transfer holds nor private routing metadata belong on this wire.
  let encodes = 0;
  const stringify = JSON.stringify;
  const spy = t.mock.method(JSON, "stringify", (value, ...args) => {
    if (value?.t === "site-roster" && value.full) encodes++;
    return stringify(value, ...args);
  });
  for (const p of down.players.values()) {
    assert.deepEqual(down.roster.welcome(p), { pending: true });
    down.roster.welcomed(p);
  }
  down.roster.resync(down.players.get(1));
  assert.equal(encodes, 1);
  assert.equal(sends, 2001);
  assert.doesNotMatch(frame, /mailbox|secret|routes|pending|private/);
  down.players.get(1).display = "New display";
  await flush(down);
  down.roster.welcomed(down.players.get(2));
  assert.equal(encodes, 2);
  assert.equal(JSON.parse(frame).changes.find(row => row.id === 1).display, "New display");
  spy.mock.restore();
  for (const [id, p] of down.players) {
    down.players.delete(id);
    down.roster.depart(p, true);
  }
  await flush(down);
  assert.equal(summary().owners[1].pending, 1000);
  for (let id = 1; id <= 32; id++) up.players.set(id, player(id, "outside", 2));
  await flush(up);
  assert.equal(summary().accounts, 1000);
  assert.equal(summary().owners[1].pending, 968);
  t.mock.timers.tick(3000);
  await flush(down);
  assert.equal(summary().accounts, 32);
  assert.equal(down.roster.view().rows.length, 0);
});

test("contract: 1,000 accounts across 32 owners require only one changed source read and one delta per occupied relay", async () => {
  const sources = Array.from({ length: 32 }, (_, i) => "partition-" + i);
  let read = 0, sent = 0, last, revision = 0;
  const peers = sources.map((name, i) => ({
    rows: Array.from({ length: i < 31 ? 32 : 8 }, (_, k) => player(i * 32 + k + 1, "outside")),
    rosterView() { read++; return { active: true, rows: structuredClone(this.rows), revision }; },
    rosterUpdate(frame) { sent++; last = frame; revision = frame.revision; return true; }
  }));
  const directory = new Directory({ getByName: name => peers[sources.indexOf(name)] }, 1, sources);
  await directory.flush();
  assert.equal(sent, 32);
  assert.equal(last.changes.length, 1000);
  assert.equal(last.full, true);
  const bytes = Buffer.byteLength(JSON.stringify(last));
  read = sent = 0;
  peers[0].rows[1].display = "Renamed";
  directory.invalidate(sources[0]);
  await directory.flush();
  assert.equal(last.changes.length, 1);
  assert.equal(read, 1);
  assert.equal(sent, 32);
  assert.ok(!last.full);
  assert.ok(Buffer.byteLength(JSON.stringify(last)) < bytes / 100);
});

test("contract: late outage and snapshot replies cannot replace a repaired relay or a new Room incarnation", async () => {
  const { up, down } = fixture();
  up.players.set(1, player(1, "outside"));
  down.players.set(2, player(2, "emberden-aquarium"));
  const directory = new Directory({ getByName: name => name === "island" ? up : down }, 1, SOURCES, 20);
  const accept = up.rosterUpdate;
  let delayed, outage;
  up.rosterUpdate = frame => {
    if (frame.unavailable) { outage = frame; return true; }
    delayed = frame;
    return new Promise(() => {});
  };
  const failed = await directory.flush();
  assert.deepEqual(failed, ["island"]);
  assert.equal(down.sent.at(-1).changes.length, 2, "one stalled relay cannot strand the other");
  await directory.degrade(failed);
  up.rosterUpdate = accept;
  up.players.get(1).display = "Newer";
  directory.invalidate("emberden-aquarium");
  assert.deepEqual(await directory.flush(), []);
  assert.equal(up.sent.at(-1).changes.find(p => p.id === 1).display, "Newer");
  const count = up.sent.length;
  up.rosterUpdate(outage);
  up.rosterUpdate(delayed);
  assert.equal(up.sent.length, count);
  assert.doesNotMatch(JSON.stringify(up.sent), /epoch|batch/);
  up.roster = roomRoster(up);
  assert.equal(up.rosterUpdate(delayed), false);
  directory.invalidate("island");
  await directory.flush();
  assert.equal(up.sent.at(-1).full, true);
  assert.equal(up.sent.length, count + 1);
});

test("contract: a lost acknowledgement and late failure cannot undo an unchanged accepted revision", async () => {
  const { up, down } = fixture();
  up.players.set(1, player(1, "outside"));
  const directory = new Directory({ getByName: name => name === "island" ? up : down }, 1);
  const accept = up.rosterUpdate;
  let outage;
  up.rosterUpdate = frame => {
    if (frame.unavailable) { outage = frame; return true; }
    accept.call(up, frame);
    throw new Error("lost acknowledgement");
  };
  await directory.degrade(await directory.flush());
  assert.equal(up.sent.length, 1);
  up.rosterUpdate = accept;
  assert.deepEqual(await directory.flush(), []);
  up.rosterUpdate(outage);
  assert.equal(up.sent.length, 1, "duplicate delivery and delayed outage are silent");
  assert.equal(up.roster.view().revision, directory.revision);
});

test("contract: a lost last delta and a lost repair recover without another arrival or a second socket", async () => {
  const { up, down, flush } = fixture();
  let now = 100000, attempts = 0;
  up.roster = roomRoster(up, () => now);
  const p = player(1, "outside");
  up.players.set(p.id, p);
  const timers = new Map(), requests = {
    setTimeout(fn, delay) { timers.set(fn, delay); return fn; }, clearTimeout(fn) { timers.delete(fn); }
  };
  const page = globalThis.BL.siteRoster.create(1, () => { attempts++; up.roster.resync(p); }, () => assert.fail("repair rang the bell"), requests);
  await flush();
  page.apply(up.sent.at(-1));
  down.players.set(2, player(2, "emberden-aquarium"));
  await flush(down);
  const lost = up.sent.at(-1);
  assert.equal(page.rows.size, 0);
  now += 60000;
  await flush(up);
  const check = up.sent.at(-1);
  assert.deepEqual(check, { t: "site-roster", verify: true, revision: lost.revision });
  page.apply(check);
  assert.equal(attempts, 1);
  assert.ok(up.sent.at(-1).full);
  // Discard that first repair too. Let the client's retry through.
  const [[fn, delay]] = timers;
  timers.delete(fn);
  now += delay;
  fn();
  assert.equal(attempts, 2);
  page.apply(up.sent.at(-1));
  assert.equal(page.rows.get(2).zone, "emberden-aquarium");
  assert.equal(timers.size, 0);
  assert.equal(page.apply(check), false);
  assert.equal(attempts, 2);
  assert.deepEqual(up.roster.summary(), { revision: lost.revision, ready: true, checks: 1, repairs: 2, outages: 0 });
});

test("regression: one silent Room costs the other Rooms neither its players nor their own list, and is let go in time (#1993)", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  const env = { ENVIRONMENT: "staging", MOVEMENT_HOST: "partitioned", DESTINATION_ADMISSION: "1", DESTINATION_ARCADE: "1" };
  const { rooms } = fixture(env), directory = new Directory(rooms, 1, rosterSources(env), 20);
  const [one, two, arcade] = ["island:1", "island:2", "arcade"].map(name => rooms.getByName(name));
  for (const [room, id] of [[one, 1], [two, 2], [arcade, 3]]) {
    room.players.set(id, player(id, "outside"));
    room.siteVoiceSummary = () => ({ gen: id, at: "outside", listener: true, audio: 3 });
  }
  const pass = async (...names) => {
    for (const name of names) directory.invalidate(name);
    const failed = await directory.flush();
    await directory.degrade(failed);
    return failed;
  };
  assert.deepEqual(await pass(), []);
  const read = arcade.rosterView;
  arcade.rosterView = () => new Promise(() => {});
  one.players.get(1).display = "Renamed";
  assert.deepEqual(await pass("arcade", "island:1"), ["arcade"]);
  assert.deepEqual(two.sent.at(-1).changes.map(p => [p.id, p.display]), [[1, "Renamed"]], "the others' news still arrives");
  assert.deepEqual([...two.roster.voices().keys()].sort(), [1, 2, 3], "and the silent Room's voices stay");
  assert.ok(![...one.sent, ...two.sent].some(m => m.unavailable));
  assert.equal(arcade.sent.at(-1).unavailable, true);
  await pass("island:1");
  assert.equal(arcade.sent.filter(m => m.unavailable).length, 1, "its own pages are told once");
  t.mock.timers.setTime(120000);
  await pass("island:1");
  assert.deepEqual(two.sent.at(-1).changes.map(p => [p.id, p.left]), [[3, true]], "gone for good, its players leave the list");
  arcade.rosterView = read;
  arcade.roster.check();
  assert.deepEqual(await pass("island:1"), []);
  assert.equal(two.roster.voices().get(3).source, "arcade");
  assert.deepEqual([arcade.sent.at(-1).full, arcade.sent.at(-1).changes.length], [true, 3]);
});

test("contract: the directory coalesces invalidations, retries missing sources and advances after a wake", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 100000 });
  const { up, down } = fixture();
  up.players.set(1, player(1, "outside"));
  const timers = [], stored = new Map();
  let boot, work;
  const ctx = {
    storage: { get: key => stored.get(key), put: (key, value) => stored.set(key, value) },
    blockConcurrencyWhile(fn) { boot = fn(); }, waitUntil(promise) { work = promise; }
  };
  const src = readFileSync(new URL("../src/site-roster.js", import.meta.url), "utf8")
    .replace(/^import .*;$/gm, "").replace("export class SiteRoster", "class SiteRoster") + "\nglobalThis.SiteRoster = SiteRoster;";
  const context = { Directory, rosterEnabled, rosterSources, rosterReply, rosterPauses, multiplayerRuntime, clearTimeout() {}, setTimeout: (fn, delay) => timers.push({ fn, delay }),
    DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } } };
  runInNewContext(src, context);
  const env = { SITE_ROSTER_ENABLED: "1", ROOM: { getByName: name => name === "island" ? up : down } };
  const run = async delay => {
    assert.equal(timers.length, 1);
    const next = timers.shift();
    assert.equal(next.delay, delay);
    next.fn();
    await work;
  };
  const disabled = new context.SiteRoster(ctx, { ...env, ENVIRONMENT: "production" });
  disabled.changed("island");
  assert.equal(disabled.inspectorSummary().status, "disabled");
  assert.equal(timers.length, 0);
  assert.equal(stored.size, 0);
  const service = new context.SiteRoster(ctx, env);
  await boot;
  assert.equal(service.inspectorSummary().status, "warming");
  service.changed("chat:private");
  assert.equal(timers.length, 0);
  service.changed("island");
  service.changed("island");
  const read = down.rosterView;
  down.rosterView = () => { throw new Error("reset"); };
  await run(500);
  assert.equal(up.sent.length, 0, "a directory just awake holds its list back rather than drop the silent Room's players");
  assert.equal(service.inspectorSummary().status, "degraded");
  down.rosterView = read;
  await run(1000);
  assert.equal(service.inspectorSummary().status, "ready");
  const first = up.sent.at(-1);
  assert.ok(first.full && first.changes.length === 1);
  const accept = up.rosterUpdate;
  up.rosterUpdate = () => false;
  up.players.get(1).display = "Changed";
  service.changed("island");
  await run(500);
  assert.equal(service.inspectorSummary().status, "degraded");
  up.rosterUpdate = accept;
  await run(1000);
  assert.equal(service.inspectorSummary().status, "ready");
  assert.equal(up.sent.at(-1).changes[0].display, "Changed");
  assert.deepEqual([...stored.keys()], ["through"]);
  const next = new context.SiteRoster(ctx, env);
  await boot;
  next.changed("island");
  await run(500);
  assert.ok(up.sent.at(-1).revision > first.revision);
  assert.equal(timers.length, 0);
  down.rosterView = () => { throw new Error("unavailable"); };
  next.changed("emberden-aquarium");
  for (const delay of [500, 1000, 2000, 4000]) await run(delay);
  assert.equal(next.directory.rows.size, 1);
  t.mock.timers.setTime(120000);
  await run(20000);
  assert.equal(timers.length, 0, "no background polling after the retry budget, and one last to drop the rows it kept");
  down.rosterView = read;
  down.players.set(8, player(8, "emberden-aquarium"));
  next.changed("island");
  await run(500);
  assert.equal(next.inspectorSummary().accounts, 2, "an unrelated signal repairs an exhausted source");
  assert.equal(next.inspectorSummary().status, "ready");
  // One rebuild serves the first PM, an overlapping revocation and the host's Links panel.
  Object.assign(env, { ENVIRONMENT: "staging", SITE_VOICE: "1", SITE_PM: "1" });
  for (const r of [up, down]) {
    r.env.SITE_PM = "1";
    r.siteMailbox = p => "endpoint-" + p.id;
  }
  let refreshes = 0;
  down.siteLinkRefresh = () => { refreshes++; };
  down.siteVoiceSummary = () => ({ gen: 3, audio: 1, paused: true });
  const cold = new context.SiteRoster(ctx, env);
  await boot;
  const route = cold.privateRoute({ source: "island", id: 1, to: 8, mailbox: "endpoint-1" });
  const invalidate = cold.invalidateVoice();
  const pauses = cold.linkPauses();
  await run(0);
  assert.deepEqual(structuredClone(await pauses), new Map([[8, true]]), "the island's Links panel gets only pause flags from the same cold read");
  assert.deepEqual(await route, { source: "emberden-aquarium", mailbox: "endpoint-8" });
  await invalidate;
  assert.equal(refreshes, 1);
  assert.equal(timers.length, 0);
  assert.doesNotMatch(JSON.stringify(up.sent), /endpoint-/);
});
