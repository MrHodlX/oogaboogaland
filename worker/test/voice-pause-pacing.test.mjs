// Exercise the page's crossing filter and receive queue under a busy service.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("regression: a paused voice goes silent immediately through a paced crossing, then rejoins on a fresh plan", async () => {
  const page = readFileSync(new URL("../../src/js/voice.js", import.meta.url), "utf8");
  const net = readFileSync(new URL("../../src/js/net.js", import.meta.url), "utf8");
  const part = (a, b) => page.slice(page.indexOf(a), page.indexOf(b, page.indexOf(a)));
  const linked = new Set([1, 2]), paused = new Set(), calls = [], timers = [];
  const BL = { net: { state: { room: "live" }, remotes: new Map() }, bedroomSession: { paused: id => paused.has(id) } };
  let now = 0;
  const c = {
    BL, state: { linked }, peersHeard: [1, 2, 3], gensHeard: [1, 2, 3],
    desired: [], wantedGen: new Map(), subs: new Map(), subsByMid: new Map(), blockedSubs: new Set(),
    preferenceOwner: 9, preferences: new Map(), mutedByDuel: () => false, stats: {}, GAIN_PLAY: false,
    passive: false, suppress: false, lifecycle: 1, queue: Promise.resolve(), current() {}, up: () => true,
    syncPreferences() {}, emit() {}, gate() {}, reflectBlocked() {}, unplug() {}, setLevel() {},
    subPc: { connectionState: "connected", getTransceivers: () => [] }, Audio: class { pause() {} },
    nearness: () => 1, withinRange: () => 1, performance: { now: () => now },
    window: { setTimeout(fn, ms) { return timers.push({ fn, ms }); }, clearTimeout() {} },
    async api(op, payload) {
      calls.push([op, [...(payload.ids || payload.mids)]]);
      return { tracks: payload.ids?.map(id => ({ id, mid: "track-" + id })) };
    }
  };
  runInNewContext(part("  const micMuted =", "  const nearSub =") + part("  const silence =", "  const api = async") +
    part("  const setPeers =", "  // Whether a voice this page receives") +
    net.slice(net.indexOf("  const keepLinkedVoices ="), net.indexOf("  // The admission pilot requests")) +
    "\nBL.voice = { setPeers }; globalThis.cross = keepLinkedVoices; globalThis.roster = refreshMics;" +
    "\nglobalThis.busy = () => { for (let i = 0; i <= PASS_FREE; i++) asked.push(0); };", c);
  BL.voice.setPeers(c.peersHeard, c.gensHeard);
  await c.queue;
  const held = c.subs.get(1), kept = c.subs.get(2);
  assert.equal(held.el.muted, false);
  c.busy();
  c.cross();
  await Promise.resolve();
  assert.equal(c.subs.get(3).el.muted, true);
  assert.equal(held.el.muted, false);
  assert.ok(timers[0].ms > 0);
  paused.add(1);
  c.cross();
  assert.equal(held.el.muted, true);
  assert.equal(kept.el.muted, false);
  // A delayed mic unmute cannot reopen a paused track while the close waits.
  BL.net.remotes.set(1, { muted: true }); c.roster();
  BL.net.remotes.get(1).muted = false; c.roster();
  assert.equal(held.el.muted, true);
  assert.equal(calls.length, 1);
  now += timers[0].ms;
  timers[0].fn();
  await c.queue;
  assert.deepEqual(calls[1], ["close", ["track-1", "track-3"]]);
  assert.deepEqual([...c.subs.keys()], [2]);
  paused.clear();
  BL.voice.setPeers([1, 2], [4, 2]);
  await c.queue;
  assert.deepEqual(calls[2], ["pull", [1]]);
  assert.equal(c.subs.get(1).gen, 4);
  assert.equal(c.subs.get(1).el.muted, false);
  assert.equal(c.subs.get(2), kept);
});
