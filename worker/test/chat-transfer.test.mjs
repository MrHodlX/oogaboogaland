// Two independent window scopes. Deliver only to the requested origin, as browser postMessage does.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = (name) => readFileSync(new URL("../../src/js/" + name + ".js", import.meta.url), "utf8");
const room = { id: "fixtureChatOak01", zone: "live" }, participant = "gh:23";
const tick = () => new Promise((resolve) => setImmediate(resolve));
const pair = async ({ account = participant, play = async () => {}, listed = true, studio = false, rank = "host", linked } = {}) => {
  const events = [], tabs = [], focus = [];
  const tab = (origin) => {
    const handlers = new Map(), BL = {};
    const window = { BL, origin, addEventListener: (k, fn) => handlers.set(k, fn), removeEventListener: (k) => handlers.delete(k),
      receive: (msg) => handlers.get("message")?.(msg),
      postMessage(data, to) {
        if (to !== origin) return;
        const source = tabs.find((t) => t !== window);
        queueMicrotask(() => window.receive({ data, source, origin: source.origin }));
      } };
    tabs.push(window);
    runInNewContext(script("chat-transfer"), { window, document: { body: { append() {} }, activeElement: { isConnected: true, getClientRects: () => [{}], focus: () => focus.push("return") } }, setTimeout, clearTimeout });
    return window;
  };
  const app = tab("https://ooga.chat"), game = tab("https://oogabooga.land");
  app.open = (url, target) => {
    assert.equal(url, "https://oogabooga.land/?listenChat=1");
    assert.equal(target, "_blank");
    return game;
  };
  const state = { room: studio ? { ...room, you: { rank: "host" } } : room, voice: { role: studio ? "speaker" : "listener" }, session: { identity: { participant } } };
  const source = app.BL.chatTransfer.source(game.origin, () => state, () => events.push("release source"), () => {});
  if (studio) source.studio(linked); else source.open();
  let prompt;
  game.BL.voiceHandoff = { build(handlers) {
    prompt = handlers;
    return { node: { querySelector: () => ({ focus: () => focus.push("move") }), classList: { add() {} },
      contains: () => true, setAttribute(name) { assert.equal(name, "data-own-escape"); }, remove() {} }, open() { events.push("ask"); } };
  } };
  game.BL.chatHosts = { parseList: (list) => list };
  game.BL.cloudPanel = { preview: (id) => events.push(id) };
  const calls = { available: () => true, identity: () => ({ participant: account }), subscribe: () => () => {},
    list: async () => ({ chats: listed ? [room] : [] }),
    media: { state: { phase: "listening" }, holdPlayback: (held) => events.push(held ? "hold" : "unhold"),
      playbackReady: () => true, preparePlayback: play },
    open(entry, studio) { this.room = { ...entry, studio, you: { rank }, connection: "here" }; },
    leave() { this.room = null; events.push("leave island"); } };
  game.BL.chatTransfer.destination(calls, app.origin, app);
  await tick();
  return { app, game, prompt, events, calls, state, focus };
};

test("only the invited tab can move a listener, after a gesture and successful playback, with source stopped first", async () => {
  let resolve;
  const pending = new Promise((ok) => { resolve = ok; });
  const { app, game, prompt, events, calls, focus } = await pair({ play: () => pending });
  assert.deepEqual(events, ["hold", room.id, "ask"]);
  const data = { type: "ooga-listener", step: "ready", room: room.id, participant };
  app.receive({ data, origin: game.origin, source: {} });
  app.receive({ data, origin: "https://example.com", source: game });
  app.receive({ data: { ...data, participant: "gh:24" }, origin: game.origin, source: game });
  const moved = prompt.onSwitch();
  await tick();
  assert.equal(events.at(-1), "ask");
  resolve();
  await moved;
  await tick();
  assert.deepEqual(events.slice(3), ["release source", "unhold"]);
  assert.equal(calls.room.id, room.id);
  assert.deepEqual(focus, ["move", "return"]);
});

test("cancel, denied playback, mismatched identity, missing room and speaker changes keep original audio and video", async () => {
  for (const opts of [{}, { play: async () => { throw Error("blocked"); } }, { account: "gh:99" }, { listed: false }, { speaker: true }]) {
    const { prompt, events, state, calls } = await pair(opts);
    if (opts.speaker) state.voice.role = "speaker";
    if (opts.speaker || opts.play) await prompt.onSwitch();
    else prompt?.onDismiss();
    await tick();
    assert.ok(!events.includes("release source"));
    assert.ok(!calls.room);
    if (opts.account || opts.listed === false) assert.deepEqual(events, []);
  }
});

test("a host opens a silent camera without moving voice and must still be host on the island", async () => {
  const ok = await pair({ studio: true });
  assert.deepEqual(ok.events, ["hold", room.id]);
  assert.equal(ok.calls.room.linkSpeakers, true);
  assert.equal((await pair({ studio: true, linked: false })).calls.room.linkSpeakers, false);
  const changed = await pair({ studio: true, rank: "" });
  assert.deepEqual(changed.events, ["hold", room.id, "leave island", "unhold"]);
  assert.equal(changed.calls.room, null);
});

test("a new island tab takes the visitor's own saved position once, ignoring invalid saves", () => {
  const load = (value, search) => {
    const window = { BL: {}, localStorage: { getItem: () => JSON.stringify(value) }, addEventListener() {} };
    runInNewContext(script("visit-spot"), { window, location: { search }, URLSearchParams, document: { addEventListener() {} } });
    return window.BL.visitSpot;
  };
  const saved = { scene: "dsb", place: "", x: 17, y: 2, z: -4, yaw: 0 };
  for (const search of ["?listenChat=1", "?goLive=1"]) {
    const spot = load(saved, search);
    assert.equal(spot.resume().scene, "dsb");
    assert.equal(spot.take("dsb").x, 17);
    assert.equal(spot.resume(), null);
    assert.equal(load({ ...saved, x: 100000 }, search).resume(), null);
    assert.equal(load(null, search).resume(), null);
  }
  assert.equal(load(saved, "").resume(), null);
});

test("both production surfaces share standalone links, and both staging surfaces keep staging room codes there", () => {
  const window = { BL: {} };
  runInNewContext(script("chat-hosts"), { window });
  const staging = "https://ooga-chat-staging.wickedsmartbitcoin.workers.dev";
  for (const origin of ["https://ooga.chat", "https://oogabooga.land", "https://example.org"])
    assert.equal(window.BL.chatHosts.shareUrl(room.id, origin), "https://ooga.chat/" + room.id);
  for (const origin of [staging, "https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev"])
    assert.equal(window.BL.chatHosts.shareUrl(room.id, origin), staging + "/" + room.id);
});
