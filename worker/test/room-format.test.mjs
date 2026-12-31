// Personal rooms are local proposals. A successful review must never grant access or publish a layout.
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { roomActions } from "../../scripts/room-actions.mjs";
import { inspectInterior, migrationReview } from "../../scripts/room-geometry.mjs";
import { packRoom, reviewRoom } from "../../scripts/room-format.mjs";
import { parseMainRoom } from "../src/main-room.js";

const encode = (Type, values) => Buffer.from(new Type(values).buffer).toString("base64");
const node = name => ({ name, geometry: 0, place: "room", position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], day: 1, night: 0.3 });
const room = () => ({
  format: "obl-interior-1", name: "Study", frame: { width: 7.5, depth: 9, height: 4.25 },
  pictures: [{ width: 1, height: 1, channels: 3, pixels: "AAAA" }],
  geometries: [{
    verts: encode(Float32Array, [0, 0, 0, 1, 0, 0, 0, 1, 0]), index: encode(Uint32Array, [0, 1, 2]),
    sizes: "Aw==", colors: "AAAA", emissive: encode(Float64Array, [-1]), picture: { image: 0, rect: [0, 0, 1, 1] }
  }],
  nodes: [node("couch"), node("chair"), node("screen")], bed: { geometry: 0, mattress: "plain" },
  interactions: [...[0, 1, 2, 3].map(i => ({ id: "place-" + i, kind: "seat", at: [i, 0.5, 0], yaw: 0 })),
    { kind: "turn", id: "picture", node: "screen", at: [0, 1, 1], yaw: 1 }]
});
const check = data => reviewRoom(JSON.stringify(data));

test("contract: four seat anchors and a turning picture stay outside the live bedroom manifest", () => {
  const data = room(), report = check(data);
  assert.deepEqual(report.interactions, ["seat", "seat", "seat", "seat", "turn"]);
  assert.equal(report.triangles, 4);
  assert.equal(report.activation, false);
  assert.throws(() => parseMainRoom(JSON.stringify(data)), /format 1/);
});

test("rule: pilot input needs explicit review and cannot install a passage, collision mesh or motion", () => {
  const data = room();
  delete data.format;
  data.draft = 0;
  data.stand = { geometry: 0 };
  data.nodes.push(node("treat"), { ...node("stone"), place: "passage" });
  data.suggested = { motions: [] };
  data.geometries[0].picture.add = 1.2;
  data.interactions = [{ id: "bowl", kind: "feed", at: [0, 1, 0], seenBy: "self", label: "FEED",
    hint: "Feed a fish", eaters: ["chair"], treats: ["treat"], reach: 1 }];
  assert.throws(() => check(data), /document/);
  const report = reviewRoom(JSON.stringify(data), true);
  assert.equal(report.activation, false);
  for (const field of ["stone", "collision", "Motion", "brightness"]) assert.ok(report.review.some(item => item.includes(field)));
  data.interactions[0].seenBy = "everyone";
  assert.throws(() => reviewRoom(JSON.stringify(data), true), /feed/);
});

test("rule: reject unsupported room capabilities, malformed arrays and excessive repeated geometry", () => {
  for (const edit of [
    d => d.nodes = [], d => d.owner = "someone", d => d.frame.width++, d => d.nodes[0].place = "passage",
    d => d.nodes[0].script = "run", d => d.pictures[0].url = "https://example.org",
    d => d.pictures[0].pixels = "AA==", d => d.geometries[0].index = encode(Uint32Array, [0, 1, 3]),
    d => d.geometries[0].emissive = encode(Float64Array, [NaN]), d => d.nodes[0].geometry = 1,
    d => d.nodes[0].name = "screen", d => d.interactions[4].node = "missing",
    d => d.interactions[4].kind = "play", d => d.interactions[1].at[1] = -1,
    d => d.interactions[0].occupant = "player", d => d.bed.mattress = "large"
  ]) {
    const data = room();
    edit(data);
    assert.throws(() => check(data), /Invalid room/, String(edit));
  }
  const data = room(), mesh = data.geometries[0], faces = 16000;
  mesh.sizes = Buffer.alloc(faces, 3).toString("base64");
  mesh.index = Buffer.from(mesh.index, "base64").toString("base64").repeat(faces);
  mesh.emissive = Buffer.alloc(8 * faces).toString("base64");
  mesh.colors = Buffer.alloc(3 * faces).toString("base64");
  assert.throws(() => check(data), /triangle budget/);
});

const door = { roomKey: "HQ-13", x: 0, z: -33, floor: -12.5, radius: 33, entrance: { x: 0, z: -24.75 },
  width: 7.5, depth: 9, height: 4.25, corridorWidth: 2.6 };
const screen = () => {
  const data = room(), panel = data.nodes[2];
  delete data.bed;
  panel.position = [3.1, 0, -1.5];
  panel.rotation[1] = -Math.PI / 2;
  data.nodes = [panel];
  data.interactions = [];
  return data;
};
const inspect = data => inspectInterior(JSON.stringify(data), door);

test("contract: a walking pet spot survives packing and must clear protected areas, seats and moving parts", () => {
  const data = screen(), pet = { at: [2.5, .27, -2.68], yaw: -2.5 };
  const publish = () => globalThis.BL.roomData.publication(JSON.stringify(data));
  assert.equal(publish().pet, undefined);
  data.pet = pet;
  assert.deepEqual(publish().pet, pet);
  assert.deepEqual(globalThis.BL.roomData.forDisplay(packRoom(JSON.stringify(data))).pet, pet);
  for (const bad of [null, [pet], { ...pet, owner: "visitor" }, { at: pet.at }, { ...pet, yaw: 3.15 },
    { ...pet, at: [2, 0] }, { ...pet, at: [2, -.1, 0] }, { ...pet, at: [2, .46, 0] }]) {
    data.pet = bad;
    assert.throws(publish, /pet/);
  }
  for (const [at, issue] of [[[3.7, 0, -2], /outside/], [[1, 0, -4], /entrance/],
    [[0, 0, 0], /walking path/], [[2, 0, 2.6], /bed/]]) {
    data.pet = { at, yaw: 0 };
    assert.throws(publish, issue);
  }
  data.pet = { at: [2.9, 0, -1.25], yaw: Math.PI };
  assert.ok(publish());
  data.interactions.push({ id: "chair", kind: "seat", at: [2.9, .4, -1.25], yaw: 0 });
  assert.throws(publish, /overlapping seat/);
  data.interactions = [];
  data.motions = [{ kind: "sway", node: "screen", move: [-.1, 0, 0], period: 4 }];
  assert.throws(publish, /moving through the pet spot/);
});

test("rule: turns must fit for the full arc, even if both ends fit", () => {
  const data = screen(), panel = data.nodes[0];
  assert.equal(inspect(data).preview, true);
  panel.rotation[1] = Math.PI / 2;
  assert.equal(inspect(data).preview, true);
  panel.rotation[1] = -Math.PI / 2;
  const pivot = { kind: "turn", id: "picture", node: "screen", at: panel.position, yaw: Math.PI };
  data.interactions.push(pivot);
  assert.deepEqual(inspect(data).issues, ["screen: outside bedroom"]);
  pivot.yaw = -Math.PI;
  assert.equal(inspect(data).preview, true);
  data.interactions.push({ ...pivot, id: "again" });
  assert.equal(inspect(data).preview, false);
});

test("contract: a turn can describe its target in plain text but cannot rename the action", () => {
  const data = screen(), turn = { kind: "turn", id: "tv", node: "screen", at: [2, 1, -1], yaw: -.7 };
  data.interactions = [turn];
  const publish = () => globalThis.BL.roomData.publication(JSON.stringify(data));
  assert.deepEqual(publish(), data);
  for (const hint of ["T", "Turn the TV", "📺".repeat(40)]) {
    turn.hint = hint;
    assert.equal(publish().interactions[0].hint, hint);
    assert.equal(globalThis.BL.roomData.forDisplay(packRoom(JSON.stringify(data))).interactions[0].hint, hint);
  }
  for (const hint of [null, false, 1, {}, ["TV"], "", "   ", "a".repeat(81), "TV\nTurn", "TV\u0000", "\u202eTV", "\u2066TV"]) {
    turn.hint = hint;
    assert.throws(publish, /turn hint/);
  }
  data.interactions = [{ ...turn, hint: "Turn", label: "OPEN" }];
  assert.throws(publish, /interaction.label/);
  data.interactions = [{ kind: "seat", id: "chair", at: [2, .5, -1], yaw: 0, hint: "Turn" }];
  assert.throws(publish, /interaction.hint/);
});

test("contract: a picture and frame share one reversible pivot and clear the whole arc together", () => {
  const data = screen();
  const part = (name, x, z) => ({ ...node(name), position: [x, 1, z], scale: [0.1, 0.1, 0.1] });
  const group = { kind: "turn", id: "picture", nodes: ["screen", "frame"], pivot: [2, 1, -1], at: [2, 1, -2], yaw: -Math.PI };
  data.nodes = [part("screen", 2, -1), part("frame", 3, -1)];
  data.interactions = [group];
  assert.deepEqual(globalThis.BL.roomData.publication(JSON.stringify(data)), data);
  group.hint = "Turn the picture";
  assert.deepEqual(globalThis.BL.roomData.publication(JSON.stringify(data)), data);
  const local = reduced => {
    const nodes = new Map(data.nodes.map(n => [n.name, { position: { y: 1 }, rotation: {} }]));
    const control = roomActions(data, nodes, reduced);
    control.use("picture", 0, 1);
    control.sample(0.3);
    return { control, frame: nodes.get("frame"), panel: nodes.get("screen") };
  };
  const { control, frame, panel } = local(false);
  assert.equal(frame.rotation.y, -Math.PI / 2);
  assert.equal(panel.rotation.y, frame.rotation.y);
  assert.deepEqual(frame.position, { x: 2, y: 1, z: 0 });
  assert.deepEqual(panel.position, { x: 2, y: 1, z: -1 });
  control.use("picture", 0.3, 1);
  control.sample(0.3);
  assert.equal(frame.position.z, 0);
  control.sample(1);
  assert.deepEqual(frame.position, { x: 3, y: 1, z: -1 });
  assert.equal(local(true).frame.position.x, 1);

  data.nodes.push({ ...part("post", 2, 0), visible: false });
  assert.ok(inspect(data).issues.includes("frame: turn blocked by post"));
  data.nodes.pop();
  data.interactions.push({ kind: "seat", id: "seat", at: [2, 0.5, 0], yaw: 0 });
  assert.ok(inspect(data).issues.includes("frame: moving through a seat"));
  data.interactions.pop();
  data.motions = [{ kind: "sway", node: "frame", move: [0.1, 0, 0], period: 4 }];
  assert.throws(() => check(data), /turn group/);
  delete data.motions;
  for (const patch of [{ hint: null }, { node: "screen" }, { nodes: ["frame", "frame"] }, { nodes: ["screen", "unknown"] },
    { nodes: ["screen"] }, { pivot: [0, 1, 5] }, { pivot: undefined }]) {
    data.interactions = [{ ...group, ...patch }];
    assert.throws(() => check(data), /Invalid room/);
  }
  data.nodes = [part("screen", 3, -1), part("frame", 3, 0)];
  data.interactions = [{ ...group, pivot: [3, 1, -1], yaw: Math.PI }];
  assert.ok(inspect(data).issues.includes("frame: outside bedroom"));
});

test("rule: reject stale destinations, hidden obstructions, spanning faces and seats across a bed exit", () => {
  const data = screen(), panel = data.nodes[0];
  for (const patch of [{ roomKey: "HQ-4" }, { floor: -7 }, { depth: 10 }, { entrance: null }])
    assert.throws(() => inspectInterior(JSON.stringify(data), { ...door, ...patch }), /destination/);
  const reserved = { ...door, roomKey: "0,-7,23.25" }, text = JSON.stringify(data);
  assert.equal(inspectInterior(text, reserved).preview, true);
  assert.deepEqual(parseMainRoom(JSON.stringify({ format: 1, room: reserved.roomKey })), { format: 1, room: reserved.roomKey });
  const result = migrationReview(text, reserved, false, door);
  assert.equal(result.reserved, false);
  assert.equal(result.portable, true);
  assert.equal(result.comparison.reserved, false);
  assert.equal(result.preview, true);
  assert.throws(() => migrationReview(text, door, false, door), /different doors/);
  assert.throws(() => migrationReview(text, door, false, { ...reserved, radius: 21 }), /destination/);
  panel.position = [1, 0, -3.5];
  const short = { ...door, roomKey: "B1-10", radius: 21, floor: -23.5, z: -21, entrance: { x: 0, z: -16.25 } };
  const paired = migrationReview(JSON.stringify(data), door, false, short);
  assert.equal(paired.preview, true);
  assert.equal(paired.portable, false);
  assert.deepEqual(paired.comparison.otherOnly, ["screen: entrance"]);
  assert.deepEqual(paired.comparison.primaryOnly, []);
  assert.equal(paired.comparison.examples[0].issue, "screen: entrance");
  assert.equal(result.activation, false);
  assert.deepEqual(result.blockers, []);
  assert.deepEqual(migrationReview(text, door).blockers, []);
  assert.throws(() => migrationReview(text, { ...reserved, floor: -7 }), /destination/);
  panel.visible = false;
  panel.rotation[1] = 0;
  panel.position = [-2, 0, 0];
  panel.scale[0] = 4;
  assert.deepEqual(inspect(data).issues, ["screen: walking path"]);
  const blocked = migrationReview(JSON.stringify(data), door, false, short);
  assert.deepEqual(blocked.comparison.shared, ["screen: walking path"]);
  assert.deepEqual(blocked.examples, [{ issue: "screen: walking path", mesh: 0, face: 0, bounds: [-2, 0, 0, 2, 1, 0] }]);
  assert.ok(!("examples" in inspect(data)));
  panel.scale[0] = 1;
  assert.equal(inspect(data).preview, true);
  panel.scale[1] = 5;
  assert.equal(inspect(data).preview, false);
  panel.scale[1] = 1;
  data.interactions.push({ id: "chair", kind: "seat", at: [1.15, 0.5, 2.625], yaw: 0 });
  assert.ok(inspect(data).issues.includes("chair: bed exit"));
  data.interactions = [];
  for (const [position, zone] of [[[0, 0, -4.3], "entrance"], [[-3.5, 0, 0], "switch near"],
    [[-0.5, 0, 4.3], "window"], [[2, 0, 2.6], "bed"]]) {
    panel.position = position;
    assert.ok(inspect(data).issues.includes("screen: " + zone));
  }
});

test("rule: only the installed switches reserve space, following the partition and compact desk", () => {
  const data = screen(), panel = data.nodes[0];
  const architecture = { master: "entry", lights: [
    { kind: "ceiling", at: "centre", switch: "side", color: "#ffeedd", brightness: 1 }
  ] };
  const layout = { format: 1, room: door.roomKey, architecture };
  const review = () => inspectInterior(JSON.stringify(data), { ...door, layout });
  panel.position = [-3.3, 0, 0];
  assert.ok(inspect(data).issues.includes("screen: switch near"));
  assert.ok(review().preview);
  panel.position[2] = -3.26;
  assert.ok(review().issues.includes("screen: switch entry"));
  architecture.partition = { material: "stone" };
  assert.ok(review().preview);
  panel.position = [1.56, 0, -3.44];
  assert.ok(review().issues.includes("screen: switch entry"));
  panel.position = [-3.3, 0, 1.94];
  const compact = { ...door, entrance: { x: 0, z: -28.25 }, layout };
  assert.ok(inspectInterior(JSON.stringify(data), compact).issues.includes("screen: switch side"));
  data.layout = {};
  assert.throws(review, /document/);
});

test("rule: floor paint stays flat, static and bounded across the walking path", () => {
  const data = screen(), panel = data.nodes[0], g = data.geometries[0];
  panel.place = "floor";
  panel.position = [0, 0.003, 0];
  assert.throws(() => check(data), /floor/);
  g.verts = encode(Float32Array, [0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const publish = () => globalThis.BL.roomData.publication(JSON.stringify(data));
  assert.ok(inspect(data).preview);
  assert.deepEqual(publish(), data);
  for (const patch of [{ position: [0, 0.1, 0] }, { rotation: [0.01, 0, 0] }, { position: [3.7, 0.003, 0], rotation: [0, 0, 0] }]) {
    data.nodes = [{ ...panel, ...patch }];
    assert.throws(publish, /floor|outside/);
  }
  data.nodes = [panel];
  data.interactions.push({ kind: "turn", id: "picture", at: [0, 0, 0], node: panel.name, yaw: 1 });
  assert.throws(publish, /interaction/);
  data.interactions = [];
  data.motions = [{ kind: "sway", node: panel.name, move: [0, 0.25, 0], period: 4 }];
  assert.throws(publish, /sway/);
});

test("rule: instance work includes unused vertices even on a mesh with only one face", () => {
  const data = screen();
  data.geometries[0].verts = encode(Float32Array, new Float32Array(3 * 10000));
  data.nodes = Array.from({ length: 41 }, (_, i) => ({ ...data.nodes[0], name: "panel-" + i }));
  assert.throws(() => inspect(data), /instanced bedroom geometry/);
});

test("rule: a decoration must clear occupied seats, the aisle and walls throughout its travel", () => {
  const data = screen(), motion = { kind: "sway", node: "screen", move: [0.5, 0, 0], period: 4 };
  data.motions = [motion];
  assert.equal(inspect(data).preview, true);
  const panel = data.nodes[0];
  panel.position[0] = 3.5;
  assert.ok(inspect(data).issues.includes("screen: outside bedroom"));
  panel.position[0] = 1;
  assert.ok(inspect(data).issues.includes("screen: walking path"));
  panel.position[0] = 2;
  const seat = { id: "chair", kind: "seat", at: [2.8, 0.4, -1.3], yaw: 0 };
  data.interactions.push(seat);
  assert.ok(inspect(data).issues.includes("screen: moving through a seat"));
  data.interactions.push({ ...seat, id: "other" });
  assert.ok(inspect(data).issues.includes("other: overlapping seats"));
  for (const patch of [{ kind: "path" }, { period: 0 }, { node: "unknown" }, { move: [1, 0, 0] }, { script: "move()" }]) {
    data.motions = [{ ...motion, ...patch }];
    assert.throws(() => check(data), /Invalid room/);
  }
  data.motions = [motion, motion];
  assert.throws(() => check(data), /sway/);
});

test("contract: local previews toggle seats, reverse a turn in place and feed only within reach", () => {
  const data = room();
  data.nodes[1].visible = false;
  data.motions = [{ kind: "sway", node: "couch", move: [0, 0.25, 0], period: 4 }];
  const feed = { id: "bowl", kind: "feed", at: [2, 1, 0], reach: 1, label: "FEED", hint: "Feed",
    seenBy: "self", eaters: ["couch"], treats: ["chair"] };
  data.interactions.push(feed);
  check(data);
  const local = reduced => {
    const nodes = new Map(data.nodes.map(n => [n.name, { visible: n.visible !== false, glow: 0.4,
      rotation: { y: 0 }, position: { x: 0, y: 0, z: 0 } }]));
    return { nodes, control: roomActions(data, nodes, reduced) };
  };
  const { nodes, control } = local(false), second = local(true);
  assert.equal(control.use("place-0", 0, 2), false);
  assert.ok(control.use("place-0", 0, 1));
  assert.equal(control.seat.id, "place-0");
  control.use("place-0", 0, 1);
  assert.equal(control.seat, null);
  assert.equal(control.use("bowl", 0, 1.01), false);
  assert.ok(control.use("bowl", 0, 1));
  assert.equal(control.use("bowl", 1, 1), false);
  control.use("picture", 0, 1);
  control.sample(0.3);
  const half = nodes.get("screen").rotation.y;
  assert.ok(half > 0 && half < 1);
  control.use("picture", 0.3, 1);
  control.sample(0.3);
  assert.equal(nodes.get("screen").rotation.y, half);
  control.sample(1);
  assert.equal(nodes.get("screen").rotation.y, 0);
  assert.equal(nodes.get("couch").position.y, 0.25);
  assert.ok(nodes.get("chair").visible);
  assert.equal(nodes.get("couch").glow, 1);
  second.control.use("picture", 1, 1);
  second.control.sample(1);
  assert.equal(second.nodes.get("screen").rotation.y, 1);
  assert.equal(second.nodes.get("couch").position.y, 0);
  assert.equal(second.nodes.get("chair").visible, false);
  control.sample(2);
  assert.equal(nodes.get("chair").visible, false);
  assert.equal(nodes.get("couch").glow, 0.4);
  assert.ok(control.use("bowl", 2, 1));
  control.sample(3, true);
  assert.equal(nodes.get("couch").glow, 1);
  control.sample(4, true);
  assert.equal(nodes.get("couch").glow, data.nodes[0].night);
  control.sample(5, false);
  assert.equal(nodes.get("couch").glow, data.nodes[0].day);
  data.interactions.push({ ...feed, id: "second" });
  assert.throws(() => check(data), /shared target/);
  data.interactions.pop();
  data.nodes[1].visible = true;
  assert.throws(() => check(data), /visibility/);
});

test("contract: a chair waits for the island and ignores late grants after departure or replacement", () => {
  const data = screen();
  data.interactions.push({ kind: "seat", id: "chair", at: [-2, .5, -2], yaw: 1 });
  const art = globalThis.BL.roomData.publication(JSON.stringify(data));
  const sent = [], BL = { roomData: globalThis.BL.roomData,
    net: { state: { interiors: true, selfId: 3 }, interior: m => sent.push(m) } };
  const context = { BL, window: { BL }, document: { hidden: false } };
  for (const file of ["bedroom-use", "room-art"])
    runInNewContext(readFileSync(new URL("../../src/js/" + file + ".js", import.meta.url), "utf8"), context);
  const site = { key: door.roomKey, revision: "a".repeat(64) };
  let admitted = true, blocked = false;
  const walkable = (x, z, targetX, targetZ, floor, height, actor) => {
    assert.equal(actor, player);
    assert.deepEqual([x, z, targetX, targetZ, floor, height], [-1, door.z - 2, -2, door.z - 2, door.floor, 1.7]);
    return !blocked;
  };
  const visit = () => BL.roomArt.visitor(door, 0, art, BL.roomArt.actionsFor(art, new Map(), false),
    [], () => admitted, false, site, walkable);
  const position = { x: -1, y: door.floor + 1, z: door.z - 2 };
  const player = { camp: { seat: null }, root: { position }, baseY: 1, bodyHeight: 1.7 };
  const crew = { player, sitPlayer(seat) { player.camp.seat = seat; seat.sitter = player; return true; },
    standPlayer() { player.camp.seat.sitter = null; player.camp.seat = null; } };
  const target = () => current.nearby(position.x, door.floor, position.z, 2);
  const next = i => {
    const m = sent.shift();
    assert.equal(m.i, i);
    return m;
  };
  const reply = (request, taken) => BL.bedroomUse.receive({ ...request, ok: true, slot: 1, version: 0, taken });
  let current = visit();
  current.sync(0);
  assert.equal(target(), null);
  reply(next(-1), [[16, 2]]);
  assert.equal(target(), null);
  BL.bedroomUse.receive({ ...site, taken: [] });
  const sit = target();
  assert.ok(sit.use(crew));
  assert.equal(player.camp.seat, null);
  position.x = 1;
  reply(next(16), [[16, 3]]);
  next(-2);
  assert.equal(player.camp.seat, null);
  position.x = -1;
  assert.ok(sit.use(crew));
  blocked = true;
  reply(next(16), [[16, 3]]);
  next(-2);
  assert.equal(player.camp.seat, null);
  blocked = false;
  assert.ok(sit.use(crew));
  const delayed = next(16);
  current.dispose();
  next(-2);
  current = visit();
  current.sync(0);
  reply(delayed, [[16, 3]]);
  assert.equal(player.camp.seat, null);
  assert.equal(sit.use(crew), false);
  reply(next(-1), []);
  const reserve = () => {
    assert.ok(target().use(crew));
    reply(next(16), [[16, 3]]);
    assert.equal(player.camp.seat.ry, 1);
  };
  reserve();
  const held = player.camp.seat;
  BL.bedroomUse.receive({ key: site.key, refresh: true });
  current.sync(.1);
  const refresh = next(-1);
  assert.equal(player.camp.seat, held);
  BL.bedroomUse.receive({ ...refresh, slot: 0, version: 0, taken: [[16, 3]] });
  assert.equal(player.camp.seat, held);
  assert.equal(sent.length, 0);
  crew.standPlayer();
  current.sync(.1);
  next(-2);
  reserve();
  admitted = false;
  current.sync(.1);
  next(-2);
  assert.equal(player.camp.seat, null);
  admitted = true;
  current.sync(.1);
  reply(next(-1), []);
  reserve();
  BL.bedroomUse.reset();
  next(-2);
  assert.equal(player.camp.seat, null);
  assert.equal(target(), null);
  current.dispose();
  assert.equal(sent.length, 0);
});

test("contract: a visitor must still be admitted, within reach and clear of the entire turn when acting", () => {
  const data = screen(), part = data.nodes[0];
  part.position = [2, 1, -2];
  part.scale = [.1, .1, .1];
  data.interactions = [
    { kind: "turn", id: "picture", at: [2, 1, -2], node: "screen", yaw: 1 },
    { kind: "seat", id: "chair", at: [-2, .5, -2], yaw: 1 }
  ];
  const sweeps = [], art = globalThis.BL.roomData.publication(JSON.stringify(data), sweeps);
  const panel = { rotation: {}, position: {} };
  const control = roomActions(art, new Map([["screen", panel]]), true);
  let admitted = true;
  const visit = solo => globalThis.BL.roomArt.visitor(door, 0, art, control, sweeps, () => admitted, solo);
  const online = visit(false), floor = door.floor, z = door.z - 2;
  const target = (x, y = floor) => online.nearby(x, y, z, 2);
  const position = { x: 1, y: floor + 1, z };
  const player = { camp: {}, root: { position }, baseY: 1 };
  const crew = { player, sitPlayer(seat) { player.camp.seat = seat; seat.sitter = player; return true; },
    standPlayer(actor) { assert.equal(actor, player); actor.camp.seat = null; } };
  assert.equal(target(-2), null);
  assert.equal(target(2), null);
  assert.equal(target(1, floor + 1), null);
  const turn = target(1);
  assert.equal(turn.label, "TURN");
  assert.equal(turn.hint, "Turn decoration");
  admitted = false;
  assert.equal(target(1), null);
  assert.equal(turn.use(crew), false);
  admitted = true;
  position.x = 0;
  assert.equal(turn.use(crew), false);
  position.x = 1;
  online.step(1, [{ x: 2, y: floor, z }]);
  assert.equal(turn.use(crew), false);
  online.step(2, []);
  assert.ok(turn.use(crew));
  panel.rotation.y = part.rotation[1];
  const actor = { x: 2, y: floor, z };
  online.step(2, [actor], position, floor);
  control.sample(2, false, online.obstructed);
  assert.equal(panel.rotation.y, part.rotation[1]);
  online.step(3, [], position, floor);
  control.sample(3, false, online.obstructed);
  assert.equal(panel.rotation.y, part.rotation[1] + 1);
  online.dispose();
  assert.equal(turn.use(crew), false);
  art.interactions[0].hint = "Turn the TV";
  const animated = roomActions(art, new Map([["screen", panel]]), false);
  const moving = globalThis.BL.roomArt.visitor(door, 0, art, animated, sweeps, () => admitted, false);
  const draw = (now, others) => {
    moving.step(now, others, position, floor);
    animated.sample(now, false, moving.obstructed);
  };
  draw(0, []);
  const custom = moving.nearby(1, floor, z, 2);
  assert.equal(custom.label, "TURN");
  assert.equal(custom.hint, "Turn the TV");
  assert.ok(custom.use(crew));
  draw(.25, []);
  const partial = panel.rotation.y;
  assert.ok(partial > part.rotation[1] && partial < part.rotation[1] + 1);
  draw(.5, [actor]);
  assert.equal(panel.rotation.y, partial);
  position.x = 2;
  draw(5, []);
  assert.equal(panel.rotation.y, partial);
  position.x = 1;
  draw(8, []);
  assert.equal(panel.rotation.y, partial);
  draw(9, []);
  assert.equal(panel.rotation.y, part.rotation[1] + 1);
  moving.dispose();

  const local = visit(true);
  position.x = -1;
  const sit = local.nearby(-1, floor, z, 2);
  assert.equal(sit.label, "SIT");
  local.step(3, [{ x: -2, y: floor, z }]);
  assert.equal(sit.use(crew), false);
  local.step(4, []);
  assert.ok(sit.use(crew));
  assert.deepEqual(player.camp.seat.walkAt, { x: -1, z });
  assert.equal(player.camp.seat.ry, 1);
  local.dispose();
  assert.equal(player.camp.seat, null);
});

test("rule: a portable interior must clear every eligible approach and fit the smaller publication budget", () => {
  const data = screen();
  const publish = () => globalThis.BL.roomData.publication(JSON.stringify(data));
  assert.deepEqual(publish(), data);
  data.nodes[0].position = [1, 0, -3.5];
  assert.throws(publish, /entrance/);
  for (const position of [[1.65, 1.5, 3.35], [-1.65, 1.5, 3.35], [0.9, 2.85, 3.35]]) {
    data.nodes[0].position = position;
    assert.throws(publish, /window/);
  }
  data.nodes[0].position = [-1.65, 1.5, 3.2];
  assert.deepEqual(publish(), data);
  data.motions = [{ kind: "sway", node: "screen", move: [0, 0, 0.15], period: 4 }];
  assert.throws(publish, /window/);
  delete data.motions;
  data.nodes[0].position = [3.1, 0, -1.5];
  data.nodes = Array.from({ length: 48 }, (_, i) => ({ ...data.nodes[0], name: "part-" + i }));
  assert.deepEqual(publish(), data);
  data.nodes.push({ ...data.nodes[0], name: "extra" });
  assert.equal(check(data).nodes, 49);
  assert.throws(publish, /publication budget/);
  const result = migrationReview(JSON.stringify(data), door);
  assert.equal(result.over.nodes, data.nodes.length - result.limits.nodes);
  assert.ok(result.blockers.length);
});

test("rule: both submitted and normalized room JSON must fit 128 KiB", () => {
  const { publication } = globalThis.BL.roomData;
  const data = screen();
  data.name = "Study panel";
  data.nodes[0].day = 1e-6;
  data.pictures = [{ width: 222, height: 147, channels: 3, pixels: Buffer.alloc(222 * 147 * 3).toString("base64") }];
  const text = JSON.stringify(data);
  assert.equal(Buffer.byteLength(text), 128 * 1024);
  assert.deepEqual(publication(text), data);
  assert.throws(() => publication(text + " "), /publication size/);
  // The shorter number fits on input but expands to 0.000001 when normalized.
  const short = text.replace("Study panel", "Study panels").replace("0.000001", "1e-6");
  assert.throws(() => publication(short), /normalized publication size/);
});

test("contract: packed publication keeps the small revision and checks the expanded mesh at every visit", () => {
  const { publication, forDisplay, MAX_ART } = globalThis.BL.roomData;
  const data = screen(), mesh = data.geometries[0];
  // The editable file exceeds the publication limit even without whitespace.
  mesh.verts = encode(Float32Array, [0, 0, 0, 1, 0, 0, 0, 1, 0, ...Array(27000).fill(0)]);
  const source = JSON.stringify(data), packed = packRoom(source);
  assert.ok(source.length > MAX_ART && packed.length < MAX_ART);
  assert.throws(() => publication(source), /publication size/);
  assert.equal(JSON.stringify(publication(packed)), packed);
  assert.deepEqual(forDisplay(packed), data);
  assert.deepEqual(inspectInterior(packed, door), inspect(data));
  const file = JSON.parse(packed);
  file.nodes[0].position = [1, 0, -3.5];
  assert.throws(() => publication(JSON.stringify(file)), /entrance/);
  file.nodes = data.nodes;
  const block = Buffer.from(file.geometries, "base64");
  for (const bytes of [block.subarray(0, -1), Buffer.concat([block, Buffer.of(0)])]) {
    file.geometries = bytes.toString("base64");
    assert.throws(() => publication(JSON.stringify(file)), /invalid pack/);
  }
  const excessive = globalThis.BL.characterBaked.pack({ geometries: Array(6).fill(mesh) });
  file.geometries = Buffer.from(excessive).toString("base64");
  assert.throws(() => publication(JSON.stringify(file)), /invalid pack/);
});

test("contract: room finishes and lights survive packing, follow the room and respect reduced motion", () => {
  const data = screen(), mesh = data.geometries[0];
  data.pictures = [];
  delete mesh.picture;
  mesh.materials = encode(Uint8Array, [7]);
  const lamp = { position: [1, 2, 3], color: "#ff8030", reach: 3, strength: 1.5, flicker: true };
  data.lights = [lamp, lamp, lamp];
  const art = globalThis.BL.roomData.forDisplay(packRoom(JSON.stringify(data)));
  assert.deepEqual(art, data);
  const BL = { math: globalThis.BL.math, roomData: globalThis.BL.roomData };
  const context = { BL, window: { BL } };
  for (const file of ["scene", "room-art"])
    runInNewContext(readFileSync(new URL("../../src/js/" + file + ".js", import.meta.url), "utf8"), context);
  const root = BL.scene.createNode({ position: { x: 10, y: -12, z: 4 }, rotation: { x: 0, y: Math.PI / 2, z: 0 } });
  const nodes = BL.roomArt.install(root, art);
  assert.equal(nodes.get("screen").geometry.faces[0].roomMaterial, 7);
  const rig = root.artLights, opts = { lights: new Float32Array(24), lightCount: 1 };
  assert.equal(rig.wanted(), 3);
  rig.light(opts, 1);
  assert.equal(opts.lightCount, 2);
  assert.deepEqual(Array.from(opts.lights.slice(8, 13)), [13, -10, 3, 3, 1.5]);
  assert.equal(opts.lights[20], 0);
  rig.sample(1, false);
  rig.preview(opts);
  assert.ok(opts.lights[4] < 1.5);
  rig.sample(1, true);
  rig.preview(opts);
  assert.equal(opts.lights[4], 1.5);
  for (const bad of [{ position: [4, 1, 0] }, { reach: 4.5 }, { strength: 3 }, { color: "red" }, { flicker: 1 }, { period: 1 }]) {
    data.lights = [{ ...lamp, ...bad }];
    assert.throws(() => check(data), /light/);
  }
  data.lights = Array(4).fill(lamp);
  assert.throws(() => check(data), /lights/);
  delete data.lights;
  for (const ids of [[], [8], [1, 2]]) {
    mesh.materials = encode(Uint8Array, ids);
    assert.throws(() => check(data), /materials/);
  }
});

test("rule: a live room never builds meshes for a stale revision, mismatched file or invalid document", async t => {
  const art = JSON.stringify(screen()), revision = "a".repeat(64);
  const hash = async text => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).toString("hex");
  const site = { revision, layout: { interior: await hash(art) } };
  let reply = { art, revision: "b".repeat(64) };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/characters/published?rooms=1&interior=" + revision);
    assert.equal(options.cache, "no-store");
    return Response.json(reply);
  });
  const load = () => globalThis.BL.roomArt.load(site, new AbortController().signal);
  await assert.rejects(load, /Stale interior/);
  reply = { art: "{}", revision };
  await assert.rejects(load, /Interior changed/);
  site.layout.interior = await hash(reply.art);
  await assert.rejects(load, /Invalid room version/);
});
