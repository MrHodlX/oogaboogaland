// Contract: an open visitor sees only the current nearby interior. Exercise
// the real room reader against a disposable feed in an offline browser.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readRoomFile } from "../scripts/room-format.mjs";
import { draw, withRoomPage } from "../scripts/room-canvas.mjs";

const visit = async (key, first, second) => {
  const hq = __ooga.headquarters, rooms = hq.mainRooms, state = BL.net.state;
  const room = hq.hangingSigns.find(d => d.room.roomKey === key).room;
  const owner = "pilot-room", visibility = BL.characters.visibility;
  const saved = window.fetch, enabled = state.characterRepos, step = rooms.step, load = BL.roomArt.load;
  const feed = { rooms: [], keys: [key], now: Date.now() / 1000 };
  const publish = version => {
    feed.rooms = version ? [{ key, owner, ownerKey: "e".repeat(32), portable: true,
      revision: version.revision, layout: { format: 1, room: key, interior: version.digest } }] : [];
  };
  const check = (ok, label) => { if (!ok) throw new Error(key + " " + label); };
  const point = { x: room.x, z: room.z }, actors = [];
  const frame = () => step(2, point, room.floor, 1 / 60, actors, null, 12);
  const refresh = async version => {
    publish(version);
    check(await rooms.refresh(), "room list");
  };
  const nearby = async version => {
    const site = rooms.sites.get(room);
    check(site?.revision === version.revision, "wrong revision");
    frame();
    for (let i = 0; !site.group && i < 120; i++) await new Promise(resolve => setTimeout(resolve, 16));
    check(site.group, "nearby art missing");
    const data = JSON.parse(version.art);
    check(site.group.children.length === data.nodes.length + (data.bed ? 1 : 0), "mesh count");
    if (data.lights?.length) {
      const focus = { x: room.x, y: room.floor + 1, z: room.z };
      site.group.visible = true;
      check(rooms.fireAt(focus)?.wanted() === data.lights.length, "nearby light count");
      site.group.visible = false;
      check(!rooms.fireAt(focus), "hidden lights");
    }
    site.group.sampleArt(1, true);
    check(site.group.children[0].glow === data.nodes[0].night, "night");
    site.group.sampleArt(2, false);
    check(site.group.children[0].glow === data.nodes[0].day, "stale day appearance");
    return site.group;
  };
  let defer = false, finish, pending, reads = 0;
  const path = "/api/characters/published?rooms=1";
  window.fetch = async (url, options) => {
    if (url === path + "&unified=1") return Response.json(feed);
    if (!String(url).startsWith(path + "&interior=")) return saved(url, options);
    reads++;
    const version = [first, second].find(v => url.endsWith("=" + v.revision));
    check(version && options.cache === "no-store", "invalid art request");
    const response = Response.json({ revision: version.revision, art: version.art });
    if (!defer) return response;
    pending = options.signal;
    return new Promise(resolve => { finish = () => resolve(response); });
  };
  try {
    state.characterRepos = true;
    await refresh(first);
    check(!reads, "download while away");
    rooms.step = frame;
    const original = await nearby(first);
    // Regression: the selector found the lamps, but the hub only asked for
    // them on a live socket. Check the lights the signed-out page draws.
    if (original.artLights) {
      check(!state.interiors && !state.me, "expected a signed-out page");
      __ooga.pilot.navigate({ position: { x: room.x, y: room.floor, z: room.z },
        yaw: original.rotation.y, pitch: .2, dist: 3 });
      __ooga.advance(.5, 1 / 30);
      const { lights, lightCount } = __ooga.renderOpts, expected = {};
      original.artLights.preview(expected);
      const start = (lightCount - expected.lightCount) * 8;
      check(original.visible && start >= 0 && expected.lights.every((v, i) => v === lights[start + i]),
        "signed-out hub light slots");
    }
    // A feed target is reachable at its anchor. Exercise the same prompt
    // dispatch as the hub on both floors, without moving a real account.
    const data = JSON.parse(first.art), bowl = data.interactions.find(a => a.kind === "feed");
    let stale, oldSpot;
    if (data.pet) {
      original.visible = true;
      const body = { root: { position: { ...point, y: room.floor + 1 } }, traits: { name: owner }, pet: { node: { legs: [] } } };
      const spot = rooms.petRug(body);
      check(spot && spot.cushion === data.pet.at[1], "owner's pet spot");
      body.traits.name = "guest";
      check(!rooms.petRug(body), "guest assigned the owner's spot");
      body.traits.name = owner;
      oldSpot = () => rooms.petRug(body);
    }
    if (bowl) {
      const [x, , z] = bowl.at, c = Math.cos(original.rotation.y), s = Math.sin(original.rotation.y);
      const position = { x: room.x + c * x + s * z, y: room.floor + 1, z: room.z - s * x + c * z };
      const crew = { player: { camp: {}, root: { position }, baseY: 1 } };
      const prompt = () => rooms.nearby(position.x, room.floor, position.z, 2);
      original.visible = true;
      const action = prompt();
      check(action?.kind === "bedroom" && action.label === "FEED" && action.hint === bowl.hint, "feed prompt");
      const site = rooms.sites.get(room), checked = site.checkedArt;
      site.checkedArt = 0;
      check(!action.use(crew), "stale feed");
      site.checkedArt = checked;
      check(action.use(crew) && !action.use(crew), "feed cooldown");
      const treat = original.children[data.nodes.findIndex(n => n.name === bowl.treats[0])];
      original.sampleArt(3, true, actors);
      check(treat.visible, "feed missing");
      original.sampleArt(4, true, actors);
      check(!treat.visible, "feed still visible");
      stale = () => action.use(crew);
    }
    await refresh(second);
    check(!original.parent && !stale?.() && !oldSpot?.(), "original survived new publication");
    const updated = await nearby(second);
    await refresh(first);
    check(!updated.parent, "quarantined art survived rollback");
    const restored = await nearby(first);
    check(visibility.hide(owner), "hide");
    frame();
    check(!restored.parent && !rooms.sites.get(room).group, "hidden room still drawn");
    visibility.restore(owner);
    const shown = await nearby(first);
    await refresh(null);
    check(!shown.parent && !rooms.sites.has(room), "withdrawal");
    defer = true;
    await refresh(second);
    const late = rooms.sites.get(room);
    // Wait for the actual reader, including JSON parsing and digest work.
    // The visitor's await is registered before the test observes settlement.
    let reading;
    BL.roomArt.load = (...args) => reading = load(...args);
    frame();
    check(finish, "delayed request missing");
    await refresh(null);
    check(pending.aborted, "withdrawal did not cancel the download");
    finish();
    await reading.catch(error => { check(error.name === "AbortError", "unexpected late response error"); });
    check(!late.group && !rooms.sites.has(room), "late response restored withdrawn art");
    return reads;
  } finally {
    finish?.();
    visibility.restore(owner);
    visibility.forget(owner);
    BL.roomArt.load = load;
    rooms.step = step;
    state.characterRepos = enabled;
    window.fetch = saved;
  }
};

// Measure CPU submission on a warmed-up editor canvas. Use the same
// room and viewport with and without art. Never treat this as device FPS.
const attach = (root, opts, text, key) => {
  // Check the walking surface before the artwork can cover it.
  const room = __ooga.headquarters.hangingSigns.find(d => d.room.roomKey === key).room;
  const rock = BL.math.hexToRgb("#3a302a");
  const level = root.children.some(({ geometry }) => geometry?.faces.some(({ i, color }) =>
    rock.every((v, n) => color[n] === v) && i.length === 4 && i.every(index => {
      const at = index * 3, v = geometry.verts;
      return v[at + 1] === 0 && Math.abs(v[at]) === room.width / 2 && Math.abs(v[at + 2]) === room.depth / 2;
    })));
  if (!level) throw new Error(key + " preview lacks the level HQ rock floor");
  const group = BL.scene.createNode();
  BL.roomArt.install(group, BL.roomData.forDisplay(text));
  BL.scene.addChild(root, group);
  return visible => {
    group.visible = visible;
    if (group.artLights) {
      if (visible) group.artLights.preview(opts);
      else opts.lightCount = 0;
    }
  };
};
const measure = async (canvas, show, render) => {
  const results = {};
  for (const mode of ["plain", "decorated"]) {
    show(mode === "decorated");
    const times = [];
    for (let i = 0; i < 35; i++) {
      await new Promise(requestAnimationFrame);
      const start = performance.now();
      if (!render()) throw new Error("Lost the pilot renderer");
      if (i >= 5) times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    results[mode] = { width: canvas.width, height: canvas.height, medianMs: (times[14] + times[15]) / 2, p95Ms: times[28] };
  }
  return results;
};

if (process.argv.length !== 3) throw new Error("Expected <portable room-data.json>");
const art = readRoomFile(process.argv[2]), data = globalThis.BL.roomData.publication(art);
if (!data.nodes.length) throw new Error("The pilot needs at least one node to compare");
const version = (text, id) => ({ art: text, digest: createHash("sha256").update(text).digest("hex"), revision: id.repeat(64) });
const first = version(art, "a");
// A visible change without adding any geometry or growing a full submission.
data.nodes[0].day = data.nodes[0].day === 0 ? 1 : 0;
const second = version(JSON.stringify(data), "b");
globalThis.BL.roomData.publication(second.art);
for (const [key, mobile] of [["HQ-13", false], ["B1-10", true]]) {
  await withRoomPage(async page => {
    if (mobile) await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 640, deviceScaleFactor: 2, mobile });
    const args = [key, first, second].map(value => JSON.stringify(value));
    const reads = await page.evaluate(`(${visit})(${args.join(",")})`);
    assert.equal(reads, 5);
    // A separate artwork editor would add its cutaway control and resize
    // the canvas. Toggle a single group on the same camera instead.
    const layout = JSON.stringify({ format: 1, room: key });
    const hook = `(root, opts) => (${attach})(root, opts, ${JSON.stringify(art)}, ${JSON.stringify(key)})`;
    const { plain, decorated } = await page.evaluate(`(${draw})("pilot-room", ${layout}, ${hook}, ${measure})`);
    assert.ok(plain.width && plain.height && plain.width === decorated.width && plain.height === decorated.height);
    assert.deepEqual(page.logs, []);
    console.log(key, "passed", reads, "art reads", { plain, decorated });
  });
}
