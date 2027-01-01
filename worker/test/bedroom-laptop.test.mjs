// The real room publication and parser with local sockets on both sides of the room.
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { memoryD1 } from "./cloudflare-host.mjs";
import { bedroomFrame, publishRoom } from "../src/main-room.js";
import { handleCharacterRepos } from "../src/character-repos.js";
import { BedroomLaptop, laptopEnabled, interiors, VIDEO, AUDIO } from "../src/protocol.js";
import { BedroomPrivacy } from "../src/bedroom-privacy.js";
import { refreshOtherDoors } from "../src/bedroom-features.js";
import { parseLaptop } from "../src/bedroom-laptop.js";
import { appearances } from "../src/appearance-revisions.js";
import { applyEdit } from "../src/bedroom-moves.js";
import { editLayout, ownerLayouts } from "../src/bedroom-layouts.js";
import { bindTerm, recordTermEvent } from "../src/ooga-plus.js";
import { createHostingMeter } from "../src/ooga-plus-hosting.js";

const session = (laptop, key) => laptop.sessions.get(key)?.source || null;
const packet = (s, magic, size = magic === AUDIO ? 16392 : 128) => {
  const data = new ArrayBuffer(size), header = new DataView(data);
  header.setUint32(0, magic, true);
  header.setUint32(4, s.generation, true);
  return data;
};
const controls = async (laptop, key, visit = 1) => {
  const [{ revision }] = await appearances(laptop.room.env.DB, "room", key);
  let seq = 0;
  return (p, msg) => laptop.command(p, parseLaptop({ key, revision, visit, seq: ++seq, ...msg }));
};

test("rule: only the approved HQ 2 study can host in production, with separate picture and nearby sound limits", async t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  const key = "10.915214,-7,20.528532", id = 95375789;
  const env = { DB, ENVIRONMENT: "production", PERSONAL_BEDROOMS: "1", CHARACTER_REPOS: "1", BEDROOM_HQ2_MEDIA: "1" };
  const url = new URL("https://oogabooga.land/api/characters/published?rooms=1");
  const list = async config => (await (await handleCharacterRepos(new Request(url), config, url)).json()).rooms;
  DB.raw.exec(`INSERT INTO players(id,login,created_at,last_login_at) VALUES(${id},'One',1,1),(2,'Two',1,1);
    INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES(${id},101,1),(2,102,1)`);
  const layout = { format: 1, room: key, palette: "cedar", lighting: "amber", furniture: "writing-desk",
    art: "none", rug: "diamond", shelf: ["none", "none", "none"], welcome: "Home", study: true };
  await DB.batch(publishRoom(DB, id, 101, layout));
  await DB.batch(publishRoom(DB, 2, 102, { ...layout, room: "HQ-22" }));
  assert.ok(laptopEnabled(env));
  const rooms = await list(env);
  assert.deepEqual(rooms.filter(row => row.screenShare).map(row => row.key), [key]);
  assert.ok(rooms.every(row => !row.laptop), "the local editor default must never follow a production grant");
  for (const config of [{ ...env, ENVIRONMENT: "staging" }, { ...env, BEDROOM_HQ2_MEDIA: "0" }]) {
    assert.equal(laptopEnabled(config), false);
    assert.ok((await list(config)).every(row => !row.laptop && !row.screenShare));
  }
  const f = bedroomFrame(key), gate = { ...f, key, owner: id, door: 22, audible: 1 };
  const players = new Map(), sent = [];
  const laptop = new BedroomLaptop({ env, players, bedrooms: { rooms: new Map([[key, gate]]) },
    send: (ws, msg) => sent.push({ ws, msg }) });
  t.after(() => laptop.close(key));
  const send = await controls(laptop, key), current = () => session(laptop, key);
  const join = (n, inside) => {
    const distance = inside ? f.radius : gate.door - 2;
    const p = { id: n, ws: n, body: "One", bedroom: inside ? gate : null, zone: f.zone, inHub: true,
      bedroomPose: true, x: f.sin * distance, z: -f.cos * distance, y: f.floor };
    players.set(n, p);
    send(p, { op: "watch", key });
    return p;
  };
  const owner = join(id, true);
  // These two joined the island first but arrive at the room last.
  const lateViewer = join(14, true), lateListener = join(19, false);
  lateViewer.inHub = lateListener.inHub = false;
  for (let n = 10; n < 19; n++) if (n !== 14) join(n, n < 15);
  await send(owner, { op: "youtube", key, id: "abcdefghijk", start: 0 });
  assert.equal(current(), null);
  await send(owner, { op: "project", key, on: true });
  assert.ok(current().projecting);
  lateViewer.inHub = true;
  laptop.sync();
  laptop.sync();
  assert.equal(current().viewers, 5, "the idle screen is visible to every admitted viewer");
  assert.ok(lateViewer.laptopProjecting && !lateViewer.laptopWaiting);
  lateViewer.inHub = false;
  await send(owner, { op: "tab", key, audio: true });
  lateViewer.inHub = lateListener.inHub = true;
  laptop.sync();
  assert.equal(current().viewers, 4);
  assert.equal(current().listeners, 4);
  assert.deepEqual(sent.filter(s => s.msg.waiting).map(s => s.ws), [14]);
  assert.equal(sent.find(s => s.msg.waiting).msg.media, undefined);
  const sound = packet(current(), AUDIO), picture = packet(current(), VIDEO);
  sent.length = 0;
  laptop.frame(owner, picture, VIDEO);
  laptop.frame(owner, sound, AUDIO);
  assert.deepEqual(sent.filter(s => s.msg === picture).map(s => s.ws), [10, 11, 12, 13]);
  assert.deepEqual(sent.filter(s => s.msg === sound).map(s => s.ws), [10, 11, 12, 13, 15, 16, 17, 18]);
  players.get(15).inHub = false;
  laptop.sync();
  assert.equal(lateListener.laptopLevel, 1);
  assert.equal(lateViewer.laptopLevel, 0);
  assert.equal(current().listeners, 4);
  gate.audible = 0;
  players.get(10).bedroom = null;
  sent.length = 0;
  current().nextSound = 0;
  laptop.frame(owner, sound, AUDIO);
  assert.deepEqual(sent.map(s => s.ws), [11, 12, 13]);
  laptop.sync();
  assert.equal(players.get(14).laptopLevel, 2);
  assert.equal(players.get(14).laptopWaiting, false);
  assert.equal(current().listeners, 0);
  // The screen stays in HQ 2 when the host goes down the stairs. A zone
  // message precedes the first accepted pose on the new floor.
  const source = current(), basement = bedroomFrame("B1-10");
  Object.assign(owner, { bedroom: null, x: 0, z: 0 });
  laptop.sync();
  assert.equal(current(), source);
  const zone = name => {
    owner.zone = name;
    owner.bedroomPose = false;
    laptop.zone(owner);
    laptop.sync();
  };
  for (const name of ["hq-basement", "hq"]) {
    zone(name);
    assert.equal(current(), source);
    sent.length = 0;
    current().nextPicture = 0;
    laptop.frame(owner, picture, VIDEO);
    assert.equal(sent.length, 0, "no delivery before the new pose");
    owner.y = name === "hq" ? f.floor : basement.floor;
    owner.bedroomPose = true;
    laptop.sync();
    assert.equal(current(), source);
    assert.equal(source.projecting, true);
    laptop.frame(owner, picture, VIDEO);
    assert.deepEqual(sent.filter(s => s.msg === picture).map(s => s.ws), [14, 11, 12, 13]);
  }
  for (const exit of ["outside", "disc", "rainforest"]) {
    zone(exit);
    assert.equal(current(), null);
    assert.equal(players.get(11).laptopLevel, 0);
    owner.laptopStartAt = 0;
    await send(owner, { op: "tab", key, audio: true });
    assert.equal(current(), null);
    zone("hq-basement");
    await send(owner, { op: "tab", key, audio: true });
    assert.equal(current(), null);
    owner.y = basement.floor;
    owner.bedroomPose = true;
    await send(owner, { op: "tab", key, audio: true });
    assert.equal(current().host, owner);
  }
  // A quick return cannot revive a start awaiting the publication read.
  laptop.stop(owner);
  owner.laptopStartAt = 0;
  const pending = send(owner, { op: "tab", key, audio: true });
  zone("outside");
  zone("hq");
  owner.bedroomPose = true;
  owner.y = f.floor;
  await pending;
  assert.equal(current(), null);
  await DB.batch(publishRoom(DB, id, 101, { ...layout, study: false }));
  assert.ok((await list(env)).every(row => !row.laptop && !row.screenShare));
  owner.laptopStartAt = 0;
  await send(owner, { op: "tab", key, audio: true });
  assert.equal(current(), null);
  const local = { ...env, ENVIRONMENT: "local", BEDROOM_EDITOR: "1", SITE_ORIGIN: "http://localhost:8787",
    BEDROOM_LAPTOP_OWNER: String(id) };
  await DB.batch(publishRoom(DB, id, 101, { ...layout, furniture: "console", study: false }));
  const preview = (await list(local)).find(row => row.key === key);
  assert.equal(preview.layout.furniture, "console");
  assert.ok(preview.laptop && !preview.screenShare, "saved desk slots retain the local pilot default");
  assert.ok((await list(env)).every(row => !row.laptop && !row.screenShare));
  DB.raw.exec("UPDATE main_room_claims SET room_key='HQ-23' WHERE repo_id=101");
  await DB.batch(publishRoom(DB, id, 101, { ...layout, room: "HQ-23" }));
  assert.ok((await list(env)).every(row => !row.laptop && !row.screenShare));
});

test("contract: a guest cannot publish and each opening carries only nearby audio on its side", async t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  DB.raw.exec(`INSERT INTO players(id,login,created_at,last_login_at) VALUES(1,'One',1,1);
    INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES(1,101,1)`);
  const key = "HQ-22", angle = 23.04 * Math.PI / 180;
  await DB.batch(publishRoom(DB, 1, 101, { format: 1, room: key, palette: "cedar", lighting: "amber",
    furniture: "writing-desk", art: "none", rug: "none", shelf: ["none", "none", "none"], welcome: "Home" }));
  const gate = { key, owner: 1, zone: "hq", floor: -7, door: 25.12, radius: 36.75, back: 41.05, window: true,
    sin: Math.sin(angle), cos: Math.cos(angle), audible: 1 };
  const player = (id, distance, bedroom) => ({ id, bedroom, zone: "hq", body: "One", login: "One", ws: id,
    x: gate.sin * distance, z: -gate.cos * distance, y: -7, inHub: true, bedroomPose: true });
  const owner = player(1, gate.radius, gate), guest = player(2, gate.radius, gate), hall = player(3, 24, null);
  const outside = distance => ({ ...player(4, gate.back + distance, null), zone: "outside", bedroomPose: false, outsidePose: true });
  const rider = outside(3);
  const players = new Map([[1, owner], [2, guest], [3, hall], [4, rider]]), sent = [];
  const laptop = new BedroomLaptop({ players, env: { DB, BEDROOM_EDITOR: "1", ENVIRONMENT: "local",
    SITE_ORIGIN: "http://localhost:8787", BEDROOM_LAPTOP_OWNER: "1" },
    bedrooms: { rooms: new Map([[key, gate]]) }, send: (ws, msg) => sent.push({ ws, msg }) });
  t.after(() => laptop.close(key));
  const send = await controls(laptop, key), current = () => session(laptop, key);
  const command = (p, op, args) => send(p, { op, ...args });
  for (const p of players.values()) command(p, "watch");
  assert.deepEqual(sent.filter(row => row.msg.owner).map(row => row.ws), [1]);
  assert.equal(parseLaptop({ key, visit: 1, seq: 1, op: "youtube", id: "https://example.com", start: 0 }), null);
  assert.equal(parseLaptop({ key, visit: 1, seq: 1, op: "project", on: 1 }), null);
  await command(guest, "project", { on: true });
  await command(guest, "tab", { audio: true });
  assert.equal(current(), null);
  await command(owner, "project", { on: true });
  assert.ok(sent.some(row => row.ws === 2 && row.msg.projecting && !row.msg.media));
  await command(owner, "tab", { audio: true });
  const start = current().at;
  command(guest, "project", { on: false });
  assert.equal(current().projecting, true);
  sent.length = 0;
  owner.laptopProjectAt = 0;
  command(owner, "project", { on: false });
  for (const id of [1, 2, 3]) assert.ok(sent.some(row => row.ws === id && row.msg.projecting === false &&
    row.msg.media.op === "tab" && row.msg.at === start));
  command(guest, "stop");
  const picture = packet(current(), VIDEO), sound = packet(current(), AUDIO);
  sent.length = 0;
  // The host visits the shared tab to scrub while its watch stays current.
  owner.inHub = false;
  laptop.sync();
  assert.equal(current().at, start);
  laptop.frame(guest, picture, VIDEO);
  laptop.frame(owner, picture, VIDEO);
  assert.deepEqual(sent.map(row => row.ws), [2]);
  sent.length = 0;
  laptop.frame(owner, packet(current(), AUDIO, 4104), AUDIO);
  assert.equal(sent.length, 0, "a legacy mono packet never reaches stereo listeners");
  laptop.frame(owner, sound, AUDIO);
  assert.deepEqual(sent.map(row => row.ws), [2, 3]);
  gate.audible = 0;
  laptop.sync();
  assert.ok(sent.some(row => row.ws === 3 && row.msg.level === 0 && !row.msg.media));
  Object.assign(hall, player(3, gate.door + 1, gate));
  laptop.sync();
  assert.equal(hall.laptopLevel, 1);
  Object.assign(hall, player(3, 24, null));
  gate.audible = 2;
  laptop.sync();
  assert.equal(hall.laptopLevel, 0);
  assert.ok(sent.some(row => row.ws === 4 && row.msg.level === 1));
  sent.length = 0;
  current().nextSound = current().nextPicture = 0;
  laptop.frame(owner, picture, VIDEO);
  assert.deepEqual(sent.map(row => row.ws), [2]);
  sent.length = 0;
  laptop.frame(owner, sound, AUDIO);
  assert.deepEqual(sent.map(row => row.ws), [2, 4]);
  // Packet checks must revoke the route even before the subscription tick.
  for (const change of [{ outsidePose: false }, { y: -12.5 }, outside(8.1), { bedroom: {} }]) {
    Object.assign(rider, outside(3), change);
    sent.length = 0;
    current().nextSound = 0;
    laptop.frame(owner, sound, AUDIO);
    assert.deepEqual(sent.map(row => row.ws), [2]);
  }
  Object.assign(rider, outside(3));
  gate.audible = 0;
  sent.length = 0;
  current().nextSound = 0;
  laptop.frame(owner, sound, AUDIO);
  assert.deepEqual(sent.map(row => row.ws), [2]);
  laptop.sync();
  assert.ok(sent.some(row => row.ws === 4 && row.msg.level === 0 && !row.msg.media));
  // Just inside the room boundary, the inner door still separates a
  // listener from the picture. Check packets before the next sync too.
  gate.inner = gate.radius - 4.02;
  Object.assign(guest, player(2, gate.inner - .2, gate));
  sent.length = 0;
  current().nextSound = current().nextPicture = 0;
  laptop.frame(owner, picture, VIDEO);
  laptop.frame(owner, sound, AUDIO);
  assert.equal(sent.length, 0);
  laptop.sync();
  assert.equal(guest.laptopLevel, 0);
  gate.audible = 4;
  laptop.sync();
  assert.equal(guest.laptopLevel, 1);
  sent.length = 0;
  current().nextSound = current().nextPicture = 0;
  laptop.frame(owner, picture, VIDEO);
  laptop.frame(owner, sound, AUDIO);
  assert.deepEqual(sent, [{ ws: guest.ws, msg: sound }]);
  Object.assign(guest, player(2, gate.radius, gate));
  laptop.sync();
  assert.equal(guest.laptopLevel, 2);
  // Either bunk, even at another door, cuts off packets before the next sync, and
  // the host receives the same revocation that releases the capture.
  owner.inHub = true;
  for (const seat of [{ key, i: 20 }, { key, i: 21 }, { key: "HQ-12", i: 20 }, null]) {
    const picture = packet(current(), VIDEO), sound = packet(current(), AUDIO);
    owner.interior = seat;
    owner.r = seat ? 0 : [34, 2, 0, 0, 0, 0]; // A vacant bunk has no interior controller.
    sent.length = 0;
    current().nextSound = current().nextPicture = 0;
    laptop.frame(owner, picture, VIDEO);
    laptop.frame(owner, sound, AUDIO);
    assert.equal(sent.length, 0);
    laptop.sync();
    assert.equal(current(), null);
    assert.ok(sent.some(row => row.ws === owner.ws && !row.msg.owner && !row.msg.media));
    assert.ok(sent.some(row => row.ws === guest.ws && row.msg.level === 0 && !row.msg.media));
    owner.laptopStartAt = 0;
    await command(owner, "tab", { audio: true });
    assert.equal(current(), null);
    owner.interior = null;
    owner.r = 0;
    await command(owner, "tab", { audio: true });
    assert.equal(current().host, owner);
  }
  sent.length = 0;
  owner.bedroom = null;
  laptop.sync();
  assert.equal(current(), null);
  assert.ok(sent.some(row => row.ws === 2 && row.msg.level === 0 && !row.msg.media));
});


test("contract: Room controls quote a private allowance, then meter only admitted delivery on a live study", async t => {
  let now = Date.UTC(2026, 8, 1), team = true, checking;
  t.mock.method(Date, "now", () => now);
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  const limits = { slots: 2, viewers: 2, ms: 90000, bytes: 50000, windowBytes: 34000 };
  const env = { DB, ENVIRONMENT: "staging", PERSONAL_BEDROOMS: "1", CHARACTER_REPOS: "1", OOGA_PLUS_SCREEN: "1",
    OOGA_PLUS_CHAT: "1", VOICE_HOSTING: {}, OOGA_PLUS_LIVE: "1", STREAM_HOSTING: {},
    SCREEN_HOSTING: { version: 1, limits, team: async id => { checking?.(); return id === 2 && team; } } };
  const rooms = new Map(), players = new Map(), sent = [], tasks = [];
  const laptop = new BedroomLaptop({ env, players, bedrooms: { rooms }, background: task => tasks.push(task),
    send: (ws, msg) => { if (ws.failed) return false; sent.push({ id: ws.id, msg }); return true; } });
  const settle = async () => { while (tasks.length) await Promise.all(tasks.splice(0)); };
  t.after(async () => {
    for (const key of rooms.keys()) laptop.close(key);
    await settle();
    DB.raw.close();
  });
  const seat = async (id, key) => {
    DB.raw.exec(`INSERT INTO players(id,login,created_at,last_login_at) VALUES(${id},'P${id}',1,1);
      INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES(${id},${100 + id},1)`);
    const layout = { format: 1, room: key, palette: "cedar", lighting: "amber", furniture: "writing-desk",
      art: "none", rug: "none", shelf: ["none","none","none"], welcome: "Home", study: true };
    await DB.batch(publishRoom(DB, id, 100 + id, layout));
    const gate = { ...bedroomFrame(key), key, owner: id, active: 0, layout: JSON.stringify(layout), audible: 7 };
    rooms.set(key, gate);
    const send = await controls(laptop, key);
    const join = (n, op = "roomWatch") => {
      const p = { id: n, ws: { id: n }, body: "A", bedroom: gate, zone: gate.zone, inHub: true,
        bedroomPose: true, x: gate.sin * gate.radius, z: -gate.cos * gate.radius, y: gate.floor };
      players.set(n, p);
      send(p, { op });
      return p;
    };
    const host = join(id);
    const quote = async () => {
      await send(host, { op: "quote" });
      return sent.filter(row => row.id === id).at(-1).msg;
    };
    const start = offer => send(host, { op: "tab", audio: true, quote: offer.seq });
    return { send, join, key, gate, host, quote, start, current: () => session(laptop, key) };
  };
  const a = await seat(1, "HQ-22"), b = await seat(2, "HQ-23"), free = await seat(3, "HQ-24");
  const term = await bindTerm(DB, { playerId: 1, origin: "study", source: "gift", offer: "monthly-v1" });
  await recordTermEvent(DB, term, "grant", now);
  const url = new URL("https://oogabooga.land/api/characters/published?rooms=1&unified=1&revisions=1");
  const list = async config => (await (await handleCharacterRepos(new Request(url), config, url)).json()).rooms;
  assert.deepEqual((await list(env)).filter(r => r.roomScreen).map(r => r.key).sort(), [a.key, b.key, free.key]);
  for (const config of [{ ...env, OOGA_PLUS_SCREEN: "0" }, { ...env, SCREEN_HOSTING: null },
    { ...env, OOGA_PLUS_LIVE: "0" }, { ...env, STREAM_HOSTING: null },
    { ...env, OOGA_PLUS_CHAT: "0" }, { ...env, VOICE_HOSTING: null },
    { ...env, SCREEN_HOSTING: { version: 1, limits: { ...limits, viewers: 5 } } }]) {
    assert.equal(laptopEnabled(config), false);
    assert.ok((await list(config)).every(r => !r.roomScreen));
  }
  const usage = id => DB.raw.prepare("SELECT * FROM ooga_plus_hosting WHERE player_id=? AND action='screen.host'").get(id);
  assert.equal((await free.quote()).reason, "deny");
  assert.equal(free.join(99, "watch").watchKey, undefined);
  const saved = free.gate.layout;
  free.gate.layout = JSON.stringify({ ...JSON.parse(saved), interior: "art" });
  assert.equal(free.join(98).watchKey, undefined);
  free.gate.layout = saved;
  await a.send(a.host, { op: "tab", audio: true });
  await a.send(a.host, { op: "project", on: true });
  const first = await a.quote();
  assert.deepEqual(Object.keys(first.allowance).sort(), ["bytes", "low", "ms", "resetAt"]);
  assert.ok(!a.current() && !usage(1));
  a.gate.active++;
  await a.start(first);
  assert.ok(!a.current() && !usage(1), "a changed slot invalidates the picker");
  now += 1100;
  const expired = await a.quote();
  for (let i = 0; i < 6; i++) {
    now += 5000;
    await a.send(a.host, { op: "roomWatch" });
    await b.send(b.host, { op: "roomWatch" });
  }
  await a.start(expired);
  assert.equal(sent.at(-1).msg.reason, "expired");
  assert.ok(!a.current() && !usage(1), "leaving the picker open cannot reserve a stale offer");
  now += 1100;
  const preview = await a.quote(), stream = createHostingMeter({ version: 1, limits: { "stream.host": limits }, clock: () => now });
  const ctx = { eligible: true, capacity: true, viewers: 1 };
  const live = await stream.reserve(env, await stream.preview(env, { id: 1, action: "stream.host", session: "game" }, ctx), ctx);
  assert.equal(live.state, "reserved");
  await a.start(preview);
  assert.ok(!a.current() && !usage(1), "Go Live won the race with the picker");
  await stream.close(DB, live);
  now += 1100;
  const guest = a.join(10), second = a.join(11), wait = a.join(12), hall = a.join(13);
  hall.bedroom = null;
  hall.x = a.gate.sin * (a.gate.radius - 7);
  hall.z = -a.gate.cos * (a.gate.radius - 7);
  await a.send(guest, { op: "quote" });
  await a.start(await a.quote());
  await b.start(await b.quote());
  assert.equal(a.current().viewers, 2);
  const competing = await stream.preview(env, { id: 1, action: "stream.host", session: "another" }, ctx);
  assert.notEqual((await stream.reserve(env, competing, ctx)).state, "reserved");
  assert.ok(wait.laptopWaiting && !hall.laptopLevel && !a.current().listeners);
  assert.ok(!sent.some(({ id, msg }) => id >= 10 && (msg.allowance || msg.media?.quote)));
  const frame = (magic, size) => laptop.frame(a.host, packet(a.current(), magic, size), magic);
  now += 100;
  sent.length = 0;
  frame(VIDEO);
  frame(AUDIO);
  assert.deepEqual(sent.map(row => row.id), [10, 11, 10, 11]);
  guest.bedroom = null;
  second.ws.failed = true;
  now += 100;
  frame(VIDEO);
  assert.equal(sent.length, 4, "admission is rechecked before the next tick");
  second.ws.failed = false;
  laptop.sync();
  assert.equal(wait.laptopLevel, 2);
  now += 100;
  frame(VIDEO, 600);
  laptop.sync();
  await settle();
  assert.equal(a.current(), null);
  assert.equal(usage(1).used_bytes, 2 * (128 + 16392) + 600);
  assert.equal(usage(1).used_ms, 200);
  assert.equal(usage(1).closed, 1);
  assert.ok(b.current());
  team = false;
  for (let i = 0; i < 5; i++) {
    now += 5000;
    await b.send(b.host, { op: "roomWatch" });
    await settle();
    if (i < 4) assert.ok(b.current(), "the current window runs until its renewal check");
  }
  assert.equal(b.current(), null, "a lost Team grant stops renewal");
  assert.equal(usage(2).closed, 1);
  assert.equal(usage(2).used_bytes, 0);
  // Disconnect between the coverage check and the reservation write.
  team = true;
  now += 1100;
  const delayed = await b.quote();
  let resume;
  const pending = new Promise(resolve => { checking = resolve; });
  team = new Promise(resolve => { resume = resolve; });
  const starting = b.start(delayed);
  await pending;
  checking = null;
  laptop.leave(b.host);
  resume(true);
  await starting;
  await settle();
  assert.ok(!b.current() && usage(2).closed);
  team = false;
  await a.send(a.host, { op: "roomWatch" });
  const remaining = await a.quote();
  assert.equal(remaining.allowance.bytes, limits.bytes - usage(1).used_bytes);
  await a.start(remaining);
  assert.ok(a.current());
  const watcher = a.join(20);
  const lease = usage(1).lease;
  for (let i = 0; i < 5; i++) {
    now += 5000;
    await a.send(a.host, { op: "roomWatch" });
    await a.send(watcher, { op: "roomWatch" });
    if (i < 4) frame(VIDEO);
    await settle();
    assert.ok(a.current(), "each publication check must finish before advancing the clock");
  }
  assert.notEqual(usage(1).lease, lease);
  assert.equal(usage(1).used_bytes, 2 * (128 + 16392) + 600 + 4 * 128);
  await a.send(a.host, { op: "project", on: true });
  assert.ok(a.current().projecting);
  now = usage(1).stop_at;
  sent.length = 0;
  frame(VIDEO);
  assert.equal(sent.length, 0);
  laptop.sync();
  await settle();
  assert.ok(!a.current() && !watcher.laptopLevel && usage(1).closed);
  await a.send(a.host, { op: "roomWatch" });
  await a.start(await a.quote());
  assert.ok(a.current());
  laptop.leave(a.host);
  await settle();
  assert.equal(usage(1).closed, 1);
  await recordTermEvent(DB, term, "reverse", now);
  now += 1200;
  await a.send(a.host, { op: "roomWatch" });
  assert.equal((await a.quote()).reason, "deny");
});

test("regression: during a drain a moved beanbag returns its island sitter before the laptop refresh releases the seat", async t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url)), key = "HQ-12";
  t.after(() => DB.raw.close());
  const env = { DB, ENVIRONMENT: "staging", PERSONAL_BEDROOMS: "1", CHARACTER_REPOS: "1",
    MOVEMENT_HOST: "drain", DESTINATION_HQ: "1", DESTINATION_ADMISSION: "1" };
  DB.raw.exec(`INSERT INTO players(id,login,created_at,last_login_at) VALUES(1,'One',1,1),(2,'Two',1,1);
    INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES(1,101,1)`);
  const layout = { format: 1, room: key, palette: "cedar", lighting: "amber", furniture: "writing-desk",
    art: "none", rug: "none", shelf: ["none","none","none"], welcome: "Home", study: true };
  await DB.batch(publishRoom(DB, 1, 101, layout));
  const [{ revision }] = await appearances(DB, "room", key);
  const f = bedroomFrame(key), sent = [];
  const guest = { id: 2, body: "Guest", zone: f.zone, inHub: true, visible: true, bedroomPose: true, ws: { readyState: 1 },
    x: (f.radius - .4) * f.sin - 2.65 * f.cos, z: -(f.radius - .4) * f.cos - 2.65 * f.sin, y: f.floor };
  const island = { env, ctx: { id: { name: "island" } }, players: new Map([[2, guest]]),
    saveAttachment() {}, enforceStudio() {}, scheduleFlush() {}, send(ws, msg) { sent.push(msg); },
    refreshBedrooms: effect => applyEdit(island, effect) };
  island.laptop = new BedroomLaptop(island);
  island.bedrooms = new BedroomPrivacy(island, { interiors });
  await island.bedrooms.refresh();
  await interiors.command(island, guest, { key, revision, seq: 1, i: 17, slot: 0, on: true });
  assert.ok(guest.interior?.bagSeat);
  const sofa = { x: -2, z: -2, yaw: 0 };
  const parts = globalThis.BL.roomPlacement.footprint("sofa", sofa, layout, true);
  await DB.batch(publishRoom(DB, 1, 101, { ...layout, placements: { sofa } }));
  const writer = { ctx: { id: { name: "island-hq" } },
    env: { ...env, ROOM: { getByName(name) { assert.equal(name, "island"); return island; } } } };
  await refreshOtherDoors(writer, { key, parts, items: ["sofa"] });
  assert.equal(guest.interior, null);
  assert.equal(guest.bedroom, null);
  assert.ok(sent.some(m => m.t === "bedroom-return" && m.key === key));
  assert.deepEqual(JSON.parse(island.bedrooms.rooms.get(key).layout).placements, { sofa });
});

test("contract: simultaneous bedroom shares keep grants, clocks, counts and cancellation per publication", async t => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  const rooms = new Map(), players = new Map(), sent = [];
  const room = { env: { DB, ENVIRONMENT: "local" }, players, send: (ws, msg) => sent.push({ ws, msg }),
    bedrooms: { rooms, occupants: () => [], evacuate() {}, async refresh() {} } };
  // The two additional grants exist only in this fixture. The relay still
  // has to verify the current publication, admission and live player.
  const laptop = room.laptop = new BedroomLaptop(room, (_, id, key) => rooms.get(key)?.owner === id);
  t.after(() => {
    for (const key of rooms.keys()) laptop.close(key);
    DB.raw.close();
  });
  const study = async (id, key) => {
    DB.raw.exec(`INSERT INTO players(id,login,created_at,last_login_at) VALUES(${id},'P${id}',1,1);
      INSERT INTO character_repos(player_id,repo_id,checked_at) VALUES(${id},${100 + id},1)`);
    const layout = { format: 1, room: key, palette: "cedar", lighting: "amber", furniture: "writing-desk",
      art: "none", rug: "none", shelf: ["none","none","none"], welcome: "Home", study: true };
    await DB.batch(publishRoom(DB, id, 100 + id, layout));
    const gate = { ...bedroomFrame(key), key, owner: id, active: null, layout: JSON.stringify(layout), door: 25.12, audible: 2, window: true };
    gate.back = gate.radius + 4.3;
    rooms.set(key, gate);
    const send = await controls(laptop, key);
    const join = (n, outside = false) => {
      const d = outside ? gate.back + 2 : gate.radius;
      const p = { id: n, ws: n, body: "A", bedroom: outside ? null : gate,
        zone: outside ? "outside" : gate.zone, inHub: true, bedroomPose: !outside, outsidePose: outside,
        x: gate.sin * d, z: -gate.cos * d, y: gate.floor };
      players.set(n, p);
      send(p, { op: "watch" });
      return p;
    };
    const host = join(id), guest = join(id + 10), listener = join(id + 20, true);
    const start = () => {
      host.laptopStartAt = 0;
      return send(host, { op: "tab", audio: true });
    };
    return { gate, host, guest, listener, key, send, start, current: () => session(laptop, key) };
  };
  const a = await study(1, "HQ-22"), b = await study(2, "HQ-23"), c = await study(3, "HQ-24");
  assert.equal(parseLaptop({ op: "watch", key: a.key }), null);
  assert.equal(parseLaptop({ op: "watch", key: a.key, seq: 1, visit: 1, revision: "wrong" }), null);
  await Promise.all([a.start(), b.start(), c.start()]);
  assert.equal(c.current(), null);
  assert.ok(sent.some(({ ws, msg }) => ws === c.host.ws && msg.error), "pending grants count toward capacity");
  const first = a.current(), other = b.current();
  assert.notEqual(first.generation, other.generation);
  // The first private edit materializes the implicit Home slot in D1.
  const home = await ownerLayouts(DB, 1);
  const saved = await editLayout(DB, 1, { room: a.key, version: home.version, action: "duplicate", index: 0, name: "Copy" });
  assert.equal(saved.active, 0);
  a.gate.active = saved.active;
  a.gate.layout = DB.raw.prepare("SELECT layout FROM main_room_claims WHERE player_id = 1").get().layout;
  laptop.sync();
  assert.equal(a.current(), first, "saving the first copy keeps Home and its active share");
  // Use the actual audio worklet on both ends. Renew midway through a
  // packet so samples from the previous share cannot enter the next one.
  let Processor;
  runInNewContext(readFileSync(new URL("../../src/js/screen-share-pcm.js", import.meta.url), "utf8"), {
    AudioWorkletProcessor: class { port = {}; },
    registerProcessor(name, ctor) { Processor = ctor; }
  });
  const encoder = new Processor({ processorOptions: { sender: true, generation: first.generation } });
  const decoder = new Processor({ processorOptions: { sender: false } });
  const packets = [], channels = [new Float32Array(128), new Float32Array(128)];
  encoder.port.postMessage = data => packets.push(data);
  const encode = n => { for (let i = 0; i < n; i++) encoder.process([channels]); };
  channels[0].fill(1);
  channels[1].fill(-1);
  encode(33);
  const picture = packet(first, VIDEO), [sound] = packets;
  const deliver = (p, data, magic) => {
    sent.length = 0;
    laptop.frame(p, data, magic);
    return sent.map(row => row.ws);
  };
  assert.deepEqual(deliver(b.host, picture, VIDEO), []);
  assert.deepEqual(deliver(b.host, sound, AUDIO), []);
  assert.deepEqual(deliver(a.host, picture, VIDEO), [11]);
  assert.deepEqual(deliver(a.host, sound, AUDIO), [11, 21]);
  assert.deepEqual(deliver(b.host, packet(other, VIDEO), VIDEO), [12]);
  assert.deepEqual(deliver(b.host, packet(other, AUDIO), AUDIO), [12, 22]);
  a.gate.audible = 0;
  a.guest.bedroom = null;
  first.nextSound = first.nextPicture = 0;
  assert.deepEqual(deliver(a.host, sound, AUDIO), []);
  assert.deepEqual(deliver(a.host, picture, VIDEO), []);
  laptop.sync();
  assert.deepEqual([first.viewers, first.listeners, other.viewers, other.listeners], [0, 0, 1, 1]);
  a.guest.bedroom = a.gate;
  a.gate.audible = 2;
  const delayed = a.start();
  const stop = { key: a.key, op: "stop", visit: 1, seq: a.host.laptopSeq + 1 };
  a.send(a.host, stop);
  await a.start();
  await delayed;
  const second = a.current();
  assert.notEqual(first.generation, second.generation);
  laptop.command(a.host, stop);
  assert.equal(a.current(), second);
  assert.deepEqual(deliver(a.host, picture, VIDEO), []);
  assert.deepEqual(deliver(a.host, sound, AUDIO), []);
  assert.deepEqual(deliver(a.host, packet(second, VIDEO), VIDEO), [11]);
  encoder.port.onmessage({ data: second.generation });
  channels[0].fill(-1);
  channels[1].fill(1);
  encode(64);
  for (const data of packets.slice(1)) {
    second.nextSound = 0;
    assert.deepEqual(deliver(a.host, data, AUDIO), [11, 21]);
    decoder.port.onmessage({ data });
  }
  const output = [new Float32Array(128), new Float32Array(128)];
  decoder.process([], [output]);
  assert.ok(output[0].every(v => v < -.99) && output[1].every(v => v > .99));
  const edit = a.start();
  await applyEdit(room, { key: a.key, parts: [], items: [] });
  await edit;
  assert.equal(a.current(), null, "an edit also cancels a pending start");
  await a.start();
  a.gate.active++;
  assert.deepEqual(deliver(a.host, packet(a.current(), VIDEO), VIDEO), []);
  laptop.sync();
  assert.equal(a.current(), null, "identical decor in another slot is a new grant");
  await a.start();
  const unchanged = a.current();
  await applyEdit(room, { key: a.key, slot: 0 });
  assert.equal(a.gate.active, 0, "deleting the earlier slot moves the cached gate with the study");
  laptop.sync();
  assert.equal(a.current(), unchanged, "renumbering alone keeps the same publication");
  await a.start();
  const restarted = a.current();
  a.gate.active = 0;
  laptop.sync();
  assert.ok(restarted && a.current() === restarted, "a later refresh keeps a new share in the renumbered slot");
  await applyEdit(room, { replacedKeys: [a.key, c.key] });
  assert.equal(a.current(), null);
  await a.start();
  laptop.leave(a.host);
  assert.equal(a.current(), null);
  const replacement = { ...a.host, ws: 31, connectionToken: "rejoined", laptopStartAt: 0 };
  players.set(a.host.id, replacement);
  const next = await controls(laptop, a.key, 2);
  next(replacement, { op: "watch" });
  await next(replacement, { op: "tab", audio: true });
  laptop.leave(a.host);
  laptop.command(replacement, { ...stop, seq: 1000 });
  assert.equal(a.current().host, replacement);
  assert.deepEqual(deliver(a.host, packet(a.current(), VIDEO), VIDEO), []);
  const layout = DB.raw.prepare("SELECT layout FROM main_room_claims WHERE player_id = 1");
  room.bedrooms.refresh = async () => { a.gate.layout = layout.get().layout; };
  await room.bedrooms.refresh();
  DB.raw.exec("UPDATE main_room_claims SET layout=json_set(layout, '$.placements.rug.x', -2) WHERE player_id=1");
  await applyEdit(room, { key: a.key, parts: [], items: ["rug"] });
  replacement.laptopStartAt = replacement.laptopWatchAt = 0;
  const restart = await controls(laptop, a.key, 3);
  await restart(replacement, { op: "watch" });
  await restart(replacement, { op: "tab", audio: true });
  await room.bedrooms.refresh();
  laptop.sync();
  assert.equal(a.current().host, replacement, "the next door refresh keeps a restarted share");
  DB.raw.exec("DELETE FROM main_room_claims WHERE player_id = 1");
  a.current().verifyAt = 0;
  laptop.sync();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(a.current(), null, "losing a claim stops its published session");
  assert.equal(b.current(), other);
  other.nextSound = 0;
  assert.deepEqual(deliver(b.host, packet(other, AUDIO), AUDIO), [12, 22]);
  b.host.watchUntil = 0;
  laptop.sync();
  assert.equal(laptop.sessions.size, 0);
  assert.equal(laptop.timer, null);
  assert.equal(b.guest.laptopSource, null);
});
