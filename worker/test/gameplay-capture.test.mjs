// Exercise the actual admission and capture controllers together. No router event accompanies a table lock.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("admitted hosts can stream locked suites, missing admission hides both tracks before another frame", () => {
  let heard, frames = 0, audio = 0, video = 0, paused = 0, tick;
  const track = { stop() { video++; } };
  const canvas = { getContext: () => ({ drawImage() { frames++; } }),
    captureStream: () => ({ getVideoTracks: () => [track], addTrack() {} }) };
  const dialog = { querySelector() { return this; }, addEventListener() {}, removeEventListener() {}, replaceChildren() {} };
  const net = { state: { room: "live" }, subscribeSuites(fn) { heard = fn; return () => {}; } };
  const sound = { enabled: true };
  const BL = { net, outdoorScope: { state: {} }, sound: { soundscape: () => ({ track: sound, close() { audio++; } }) },
    pokerBasement: { suites: Array.from({ length: 6 }, () => ({ x0: -40, x1: 32, y: -14, px: -22, pz: 0, dx: 1, dz: 0 })) },
    pokerGalleryLifts: { top: -2 }, pokerSuiteArt: { width: 3 } };
  let now = 100;
  const document = { getElementById: () => dialog, body: { append() {} }, createElement: tag => tag === "canvas" ? canvas : { remove() {} } };
  const scope = { window: { BL }, BL, document, location: { hash: "" }, performance: { now: () => now },
    setInterval(fn) { tick = fn; return 1; }, clearInterval() { tick = undefined; } };
  for (const file of ["math","scene","broadcast-flight","broadcast-camera","gameplay-capture", "poker-suites"])
    runInNewContext(readFileSync(new URL("../../src/js/" + file + ".js", import.meta.url), "utf8"), scope);
  BL.broadcastGear = {release() {},stop() {},track() {}};
  const visit = BL.pokerSuites.create({ suiteDoors: [{}] }, {}, () => assert.fail("unexpected ejection"));
  const scene = { id: "poker", get gameplayReady() { return visit.gameplayReady; } };
  BL.scenes = { poker: scene };
  const capture = BL.gameplayCapture, frame = () => {
    const view = { width:900, height:1600 };
    capture.prepare(scene,view,{},false,.016);
    capture.frame(scene,view,true);
  };
  heard({ index: 0, revision: 1, admitted: true, locked: false });
  visit.update(-22, -14, 0);
  assert.equal(visit.index, 0);
  frame();
  assert.equal(capture.safe, false);
  now += 1000;
  frame();
  capture.open(() => paused++);
  frame();
  assert.equal(frames, 1);
  // A frame that started too early to draw a cover must not become eligible
  // halfway through the overlay pass, even if the sampling deadline passes.
  const source = { width:900, height:1600 };
  capture.prepare(scene,source,{},false,.016);
  now += 40;
  capture.frame(scene,source,true);
  assert.equal(frames, 1);
  heard({ index: 0, revision: 2, admitted: false, locked: true });
  assert.deepEqual([paused, video, audio], [1, 1, 1]);
  frame();
  assert.equal(capture.safe, false);
  heard({ index: 0, revision: 3, admitted: true });
  frame();
  assert.equal(capture.safe, false);
  heard({ index: 0, revision: 4, admitted: true, locked: true });
  now += 1000;
  frame();
  assert.equal(frames, 1);
  capture.open(() => paused++);
  frame();
  assert.equal(frames, 2);
  BL.broadcastCamera.publish();
  heard({ index: 0, revision: 5, admitted: true, locked: true });
  assert.equal(capture.safe, true);
  heard({ index: 0, revision: 6, admitted: false, locked: true });
  assert.deepEqual([track.enabled, sound.enabled, capture.held], [false, false, true]);
  now += 1000;
  frame();
  assert.equal(frames, 2);
  heard({ index: 0, revision: 7, admitted: true, locked: true });
  frame();
  assert.deepEqual([track.enabled, sound.enabled, frames, tick], [true, true, 3, undefined]);
  heard(null);
  assert.deepEqual([paused, video, audio], [2, 2, 2]);
  visit.dispose();
});

test("regression: a hidden live drone keeps its shot and My View follows the host across gameplay zones on one peer", () => {
  let now = 0, frames = 0, renders = 0, requested = 0, stopped = 0, paused = 0, done, tick, last, slate;
  const picture = { enabled: true, requestFrame() { requested++; }, stop() { stopped++; } };
  const audio = { enabled: true };
  const canvas = { getContext: () => ({ drawImage(source) { last = source; frames++; }, fillRect() {}, fillText(text) { slate = text; } }),
    captureStream: () => ({ getVideoTracks: () => [picture], addTrack() {} }) };
  const button = () => ({ setAttribute() {}, prepend() {}, remove() {} });
  const document = { hidden: false, body: { append() {} }, createElement: tag => tag === "canvas" ? canvas : button() };
  const BL = { net: { state: { room: "live", me: { login: "host" }, roomLocks: true, lockedRooms: new Uint8Array(10) } },
    chatCall: { fixture: false }, outdoorScope: { state: { scope: "main" } },
    sound: { soundscape: () => ({ track: audio, close() { stopped++; } }) },
    broadcastGear: { release() {}, stop() {}, track() {} }, nativeIcons: { svg() {} }, sheet: { closePanel() {} },
    broadcastControls: { create(leave) { done = leave; return { show() {}, hide() {}, dispose() {} }; } } };
  const scope = { window: { BL, addEventListener() {} }, BL, document, performance: { now: () => now },
    setInterval(fn) { assert.equal(tick, undefined); tick = fn; return 1; },
    clearInterval() { tick = undefined; } };
  document.addEventListener = () => {};
  for (const file of ["math","scene","broadcast-wire","broadcast-flight","broadcast-camera","gameplay-capture","timechain-rooms","scene-timechain"])
    runInNewContext(readFileSync(new URL("../../src/js/" + file + ".js", import.meta.url), "utf8"), scope);
  const player = { root: { position: { x: 0, y: 0, z: 0 } }, baseY: 0 };
  const hub = { id: "hub", camera: BL.scene.createCamera({}), input: { reset() {} },
    debug: { pilot: { player, syncHeadVisibility() {} } }, broadcast: { ready: () => BL.outdoorScope.state.scope === "main" && !hub.broadcast.leftMainland, clear: () => true } };
  const dsb = { ...hub, id: "dsb", broadcast: { ready: () => BL.outdoorScope.state.scope === "dsb", clear: () => true } };
  const lab = { id: "lab" }, cabinet = { id: "retro", arcadeScreen: { width: 240, height: 320 } };
  Object.assign(BL.scenes, { hub, dsb, lab, retro: cabinet });
  const source = { width: 900, height: 600 }, renderer = { render() { renders++; return true; } };
  const capture = BL.gameplayCapture, camera = BL.broadcastCamera;
  const frame = (scene = hub) => {
    now += 50;
    capture.prepare(scene, source, renderer, null, .05);
    capture.frame(scene, source, true);
  };
  const buttons = [];
  const menu = camera.menu(button, () => { const b = button(); buttons.push(b); return b; });
  const park = () => { buttons[1].onclick(); done(); };
  frame();
  park();
  const peer = capture.open(() => paused++);
  assert.equal(capture.liveDrone, false, "a private shot or pending publication cannot run hidden");
  camera.publish();
  document.hidden = true;
  frame();
  frame();
  assert.deepEqual([frames, renders, requested, stopped], [2, 2, 2, 0]);
  document.hidden = false;
  hub.broadcast.leftMainland = true;
  frame();
  assert.deepEqual([camera.active, camera.detached, frames, renders, paused], [true, false, 3, 2, 0]);
  hub.broadcast.leftMainland = false;
  frame();
  park();
  peer.mute(true);
  capture.crossing();
  peer.mute(false);
  assert.deepEqual([picture.enabled, audio.enabled], [false, false]);
  peer.mute(true);
  BL.outdoorScope.state.scope = "dsb";
  frame(dsb);
  assert.deepEqual([picture.enabled, audio.enabled, camera.detached, frames, stopped], [true, false, false, 5, 0]);
  park();
  BL.outdoorScope.state.scope = null;
  frame(dsb);
  assert.deepEqual([camera.detached, frames, paused], [false, 6, 0], "an indoor DSB view replaces the exterior lens");
  peer.mute(false);
  capture.crossing();
  const net = BL.net.state;
  net.room = "connecting"; net.changingZone = true;
  frame(lab);
  assert.deepEqual([picture.enabled, audio.enabled, frames, paused], [false, false, 6, 0]);
  net.room = "live"; net.changingZone = false;
  frame(lab);
  assert.deepEqual([picture.enabled, audio.enabled, frames, tick], [true, true, 7, undefined]);
  capture.crossing();
  frame(cabinet);
  assert.equal(last, cabinet.arcadeScreen, "only the isolated cabinet game goes to viewers");
  capture.crossing();
  const sphere = BL.scenes.timechain;
  BL.deferred = { load: () => null };
  let usingPad = false;
  const pad = { visible: true };
  BL.timechainInterior = { create: () => ({
    maskGameplay(hide) { if (usingPad) hide(pad); }, leave() {}
  }) };
  const ctx = { world: { sphereVisit: { mode: "shared", room: 0, login: "host" } } };
  assert.equal(sphere.prepare("0", ctx), null);
  sphere.enter(ctx);
  frame(sphere);
  assert.equal(frames, 9);
  net.lockedRooms[0] = 1;
  frame(sphere);
  tick();
  frame(sphere);
  assert.deepEqual([capture.safe, capture.held, audio.enabled, frames, slate], [false, true, false, 9, "Gameplay hidden"]);
  net.roomPinRoom = 0;
  const clean = {}, create = document.createElement;
  BL.pilot = { settle() {} };
  usingPad = true;
  document.createElement = () => ({ getContext: () => ({ canvas: clean, drawImage() { assert.equal(pad.visible, false); } }) });
  frame(sphere);
  document.createElement = create;
  assert.equal(last, clean, "viewers receive the pass with the keypad hidden");
  assert.equal(pad.visible, true, "the host's keypad is restored before the local render");
  assert.deepEqual([capture.held, audio.enabled, tick, frames, stopped], [false, true, undefined, 10, 0], "admission confirms the locked room");
  capture.crossing();
  sphere.leave();
  BL.outdoorScope.state.scope = "dsb";
  frame(dsb);
  park();
  document.hidden = true;
  BL.outdoorScope.state.scope = null;
  frame(dsb);
  assert.deepEqual([paused, stopped, frames, capture.liveDrone], [1, 2, 11, false], "a hidden tab cannot cut to My View");
  document.hidden = false;
  frame(lab);
  assert.equal(capture.safe, true, "a stream can start in a public interior");
  capture.open(() => paused++);
  camera.publish();
  capture.crossing();
  net.room = "connecting";
  frame(lab);
  assert.deepEqual([paused, stopped, tick], [2, 4, undefined], "an unplanned disconnect ends capture even during travel");
  menu.show(false);
});
