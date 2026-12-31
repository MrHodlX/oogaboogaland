// Two service instances share one disposable D1 and a synthetic clock. No live hosts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryD1 } from "./cloudflare-host.mjs";
import { upsertPlayerFromGitHub, deletePlayer } from "../src/db.js";
import { bindTerm, recordTermEvent, readCoverage, readHostingUsage } from "../src/ooga-plus.js";
const { createHostingMeter } = await import("../src/ooga-plus-hosting.js");

const voice = "chat.host", stream = "stream.host", screen = "screen.host", poker = "suite.host";
const hour = 3600000, start = Date.UTC(2028, 0, 31, 12);
const rule = hours => ({ slots: 1, ms: hours * hour, bytes: 1000000000, windowBytes: 1000000, viewers: 4 });
const limits = { [voice]: rule(40), [stream]: rule(6), [screen]: rule(12), [poker]: { slots: 1 } };
const key = (id, action = voice, session = "first") => ({ id, action, session });
const context = (ownerId, viewers = 1) => ({ eligible: true, capacity: true, ownerId, roomKey: "study", viewers });
const setup = async (t, rules = limits) => {
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  let now = start;
  const env = { DB }, clock = () => now;
  const create = () => createHostingMeter({ version: 1, limits: rules, team: async id => id === 982, clock });
  for (const id of [981, 982, 983]) await upsertPlayerFromGitHub(DB, { id, login: "zz-host-" + id });
  DB.raw.prepare("INSERT INTO chat_host_roster VALUES (1, ?, ?)").run(start, "[]");
  const term = await bindTerm(DB, { playerId: 981, origin: "fixture", source: "gift", offer: "annual-v1" });
  await recordTermEvent(DB, term, "grant", start);
  const a = create(), b = create();
  const open = async (k, viewers = 1) => {
    const ctx = context(k.id, viewers);
    const p = await a.preview(env, k, ctx);
    return p.state === "preview" ? a.reserve(env, p, ctx) : p;
  };
  return { env, DB, term, a, b, open, set: at => { now = at; }, usage: async id => readHostingUsage(DB, id, now, (await readCoverage(DB, id, now)).since) };
};

test("rule: a single final slot across Workers, duplicate starts, reconnect, transfer and stale disconnect", async t => {
  const { a, b, env, DB, open, set, usage } = await setup(t);
  const ticket = await a.preview(env, key(981), context(981));
  assert.equal(ticket.ms, 40 * hour);
  assert.equal(ticket.resetAt, Date.UTC(2028, 1, 29, 12));
  assert.deepEqual(await usage(981), []);
  const second = await b.preview(env, key(982, voice, "other"), context(982));
  const starts = await Promise.all([a.reserve(env, ticket, context(981)), b.reserve(env, second, context(982))]);
  assert.deepEqual(starts.map(r => r.state).sort(), ["full", "reserved"]);
  const first = starts.find(r => r.state === "reserved"), id = first.id, ctx = context(id);
  const original = id === 981 ? ticket : second;
  assert.deepEqual(await b.reserve(env, original, ctx), first);
  assert.equal((await open(key(id, voice, "second-tab"))).state, "deny");
  const cohost = id === 981 ? 982 : 981;
  assert.equal((await open(key(cohost, voice, first.session))).state, "full");
  assert.equal((await b.reserve(env, { ...first, id: cohost }, context(cohost))).state, "retry");
  set(start + 10000);
  assert.equal(await a.deliver(DB, first, 10001, 12), false);
  assert.equal(await a.deliver(DB, first, 9000, first.bytes + 1), false);
  for (const meter of [a, b]) assert.equal(await meter.deliver(DB, first, 9000, 120), true);
  assert.equal(await b.deliver(DB, first, 8000, 150), false);
  const [snapshot] = await usage(id);
  assert.equal(snapshot.ms, 40 * hour - 9000);
  assert.equal(snapshot.bytes, 1000000000 - 120);
  assert.deepEqual(await usage(cohost), []);
  const next = await b.reserve(env, first, ctx);
  assert.equal(next.state, "reserved");
  assert.deepEqual(await a.reserve(env, first, ctx), next);
  assert.equal(await a.deliver(DB, first, 10000, 140), false);
  assert.equal(await a.close(DB, first), false);
  assert.equal(await b.close(DB, next), true);
  assert.equal(await b.close(DB, next), true);
  assert.equal((await a.reserve(env, original, ctx)).state, "retry");
  // A disconnect releases capacity but does not transfer the bill to a co-host.
  assert.equal((await open(key(cohost, voice, first.session))).state, "full");
  const reconnect = await b.preview(env, key(id, voice, first.session), ctx);
  assert.equal(reconnect.ms, snapshot.ms);
  assert.equal(reconnect.bytes, snapshot.bytes);
  const other = await a.preview(env, key(id, voice, first.session), ctx);
  const resumed = await a.reserve(env, reconnect, ctx);
  assert.equal(resumed.state, "reserved");
  assert.notEqual(resumed.lease, next.lease);
  assert.deepEqual(await b.reserve(env, reconnect, ctx), resumed);
  assert.equal((await a.reserve(env, next, ctx)).state, "retry", "a delayed renewal cannot acquire the reconnect");
  assert.equal((await b.reserve(env, other, ctx)).state, "retry", "a different preview cannot acquire it either");
  assert.equal(await b.close(DB, next), false);
  set(resumed.stopAt + 1);
  assert.equal(await a.deliver(DB, next, 10, 30, true), false);
  assert.equal(await a.deliver(DB, resumed, 30001, 30, true), false);
  assert.equal(await a.deliver(DB, resumed, 30000, 30, true), true);
  assert.equal(await b.deliver(DB, resumed, 30000, 30, true), true);
  assert.equal(await b.deliver(DB, resumed, 30000, 31, true), false);
  assert.equal((await usage(id))[0].ms, snapshot.ms - 30000);
  set(resumed.stopAt + 6000);
  assert.equal(await b.deliver(DB, resumed, 30000, 30, true), false);
  assert.equal(await a.close(DB, resumed), true);
  assert.equal((await open(key(cohost, voice, "new"))).state, "reserved");
});

test("rule: no media charge for empty rooms, no endless idle renewal and no slot leak on crash or account deletion", async t => {
  const { a, env, DB, open, set, usage } = await setup(t);
  const idle = await open(key(981, screen), 0);
  assert.equal(idle.bytes, 0);
  set(start + 20000);
  assert.equal(await a.deliver(DB, idle, 10, 20), false);
  const again = await a.reserve(env, idle, context(981, 0));
  set(start + 40000);
  const final = await a.reserve(env, again, context(981, 0));
  assert.equal(final.stopAt, start + 60000);
  set(final.stopAt);
  assert.equal((await a.reserve(env, final, context(981))).state, "deny");
  const [row] = await usage(981);
  assert.equal(row.stopAt, null);
  assert.equal(row.ms, 12 * hour);
  const team = await open(key(982, screen, "new"), 4);
  assert.equal(team.state, "reserved");
  assert.equal((await open(key(982, stream, "other"))).state, "full");
  set(team.stopAt + 1);
  assert.equal(await a.deliver(DB, team, 10, 10), false);
  const live = await open(key(982, stream, "other"));
  assert.equal(live.state, "reserved");
  await deletePlayer(DB, 982);
  assert.deepEqual(await usage(982), []);
  assert.equal(await a.close(DB, live), false);
  assert.equal((await open(key(981, stream, "reuse"))).state, "reserved");
});

test("rule: concurrent devices cannot reuse time or bytes, including in the last window and across monthly resets", async t => {
  const rules = { ...limits, [stream]: { ...rule(6), ms: 31000, bytes: 1000, slots: 2 } };
  const { a, b, env, open, DB, set, usage } = await setup(t, rules);
  const ctx = context(981), k = key(981, stream);
  const q = await a.preview(env, k, ctx);
  const results = await Promise.all([a.reserve(env, q, ctx), b.reserve(env, { ...q, session: "other" }, ctx)]);
  assert.equal(results.filter(r => r.state === "reserved").length, 1);
  const first = results.find(r => r.state === "reserved");
  set(start + 29000);
  assert.equal(await a.deliver(DB, first, 29000, 900), true);
  const last = await b.reserve(env, first, ctx);
  assert.equal(last.stopAt, start + 31000);
  assert.equal(last.bytes, 100);
  assert.equal((await usage(981))[0].low, true);
  set(last.stopAt);
  const third = key(981, stream, "third");
  assert.equal((await a.preview(env, third, ctx)).state, "retry");
  set(last.stopAt + 5000);
  assert.equal((await open(third)).state, "retry");
  assert.equal(await b.deliver(DB, last, 2000, 50, true), true);
  assert.equal((await open(key(981, stream, "third"))).state, "exhausted");
  set(Date.UTC(2028, 1, 29, 12) - 1);
  assert.equal((await open(key(981, stream, "fourth"))).state, "exhausted");
  const voiceLease = await open(key(981, voice, "voice"));
  assert.equal(voiceLease.stopAt, Date.UTC(2028, 1, 29, 12));
  set(voiceLease.stopAt);
  const fresh = await open(key(981, stream, "march"));
  assert.equal(fresh.bytes, 1000);
  const [march] = await usage(981);
  assert.equal(march.resetAt, Date.UTC(2028, 2, 31, 12));
  set(voiceLease.stopAt + 1000);
  assert.equal(await a.deliver(DB, fresh, 1000, 1000), true);
  assert.equal((await b.reserve(env, fresh, ctx)).state, "exhausted");
  assert.equal(await a.close(DB, fresh), true);
  assert.equal((await open(key(981, stream, "new-video"))).state, "exhausted");
  assert.equal((await open(key(981, voice, "separate"))).state, "retry");
  assert.equal(await b.close(DB, voiceLease), true);
  assert.equal((await open(key(981, voice, "separate"))).state, "reserved");
});

test("regression: exhausted calendar usage survives a gift and the old reset until the gift anniversary", async t => {
  const { a, DB, open, set, usage } = await setup(t, { [voice]: { ...rule(1), bytes: 100 } });
  const lease = await open(key(982));
  set(start + 1000);
  assert.equal(await a.deliver(DB, lease, 1000, 100), true);
  assert.equal(await a.close(DB, lease), true);
  const term = await bindTerm(DB, { playerId: 982, origin: "gift", source: "gift", offer: "annual-v1" });
  await recordTermEvent(DB, term, "grant", start + 1000);
  const anniversary = Date.UTC(2028, 1, 29, 12, 0, 1);
  for (const at of [start + 1000, Date.UTC(2028, 1, 1), anniversary - 1]) {
    set(at);
    assert.equal((await open(key(982))).state, "exhausted");
    const [summary] = await usage(982);
    assert.equal(summary.bytes, 0);
    assert.equal(summary.resetAt, anniversary);
  }
  set(anniversary);
  assert.deepEqual(await usage(982), []);
  assert.equal((await open(key(982))).bytes, 100);
});

test("regression: a reversed gift keeps one reset for the menu, preview and later reservations", async t => {
  const { a, env, DB, open, set, usage } = await setup(t, { [voice]: { ...rule(1), bytes: 100 }, [screen]: { ...rule(1), bytes: 100 } });
  const term = await bindTerm(DB, { playerId: 982, origin: "reversed", source: "gift", offer: "annual-v1" });
  await recordTermEvent(DB, term, "grant", start);
  const first = await open(key(982));
  const exhausted = await open(key(982, screen, "share"));
  set(start + 1000);
  assert.equal(await a.deliver(DB, exhausted, 1000, 100, true), true);
  assert.equal(await a.deliver(DB, first, 1000, 80, true), true);
  await recordTermEvent(DB, term, "reverse", start + 1000);
  const reset = Date.UTC(2028, 2, 1);
  const next = await a.preview(env, key(982, voice, "next"), context(982));
  assert.equal(next.bytes, 20);
  assert.equal(next.resetAt, reset);
  assert.equal((await usage(982))[0].resetAt, next.resetAt);
  const last = await a.reserve(env, next, context(982));
  set(start + 2000);
  assert.equal(await a.deliver(DB, last, 1000, 20, true), true);
  for (const at of [start + 2000, Date.UTC(2028, 1, 1), reset - 1]) {
    set(at);
    assert.equal((await open(key(982))).state, "exhausted");
    assert.equal((await open(key(982, screen, "again"))).state, "exhausted");
    assert.deepEqual((await usage(982)).map(r => r.resetAt), [reset, reset]);
  }
  set(reset);
  assert.deepEqual(await usage(982), []);
  assert.equal((await open(key(982))).bytes, 100);
});

test("rule: a missing final report delays only the same payer and action, never a platform slot", async t => {
  const { open, set, a, DB } = await setup(t);
  const first = await open(key(981));
  set(first.stopAt);
  assert.equal((await open(key(981, voice, "retry"))).state, "retry");
  const other = await open(key(982, voice, "other"));
  assert.equal(other.state, "reserved");
  assert.equal(await a.close(DB, other), true);
  set(first.stopAt + 5001);
  assert.equal((await open(key(981, voice, "retry"))).state, "reserved");
  assert.equal(await a.deliver(DB, first, 100, 20, true), false);
});

test("contract: action limits, account eligibility and capacity are checked again before admission and renewal", async t => {
  const { a, env, open, DB, term, set } = await setup(t);
  assert.equal((await createHostingMeter().preview(env, key(981), context(981))).state, "existing");
  for (const [action, bad] of [[stream, { slots: 3 }], [stream, { viewers: 26 }], [screen, { viewers: 5 }], [voice, { ms: 0 }]])
    assert.throws(() => createHostingMeter({ version: 1, limits: { [action]: { ...rule(1), ...bad } } }), TypeError);
  const ctx = context(981);
  assert.equal((await open(key(983))).state, "deny");
  assert.equal((await open(key(981, screen), 5)).state, "deny");
  const pre = await a.preview(env, key(981), ctx);
  assert.equal((await a.reserve(env, pre, { ...ctx, capacity: false })).state, "deny");
  const lease = await a.reserve(env, pre, ctx);
  DB.raw.exec("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (981, 0, 'deny')");
  assert.equal((await a.reserve(env, lease, ctx)).state, "deny");
  assert.equal(await a.close(DB, lease), true);
  const suite = await open(key(981, poker, "game"), 0);
  assert.equal(suite.state, "reserved");
  assert.equal((await open(key(982, poker, "other-game"), 0)).state, "full");
  set(start + 10);
  await recordTermEvent(DB, term, "reverse", start + 10);
  assert.equal((await a.reserve(env, suite, context(981, 0))).state, "deny");
  assert.equal(await a.close(DB, suite), true);
  DB.raw.exec("DROP TABLE ooga_plus_hosting");
  assert.equal((await open(key(982, screen))).state, "retry");
});

test("rule: a delayed Team check cannot revive a timed-out lease or outlive the monthly reset", async t => {
  const { env, open, DB, set, usage } = await setup(t);
  const share = await open(key(982, screen));
  assert.equal(share.state, "reserved");
  const [snapshot] = await usage(982);
  assert.equal(snapshot.resetAt, Date.UTC(2028, 1, 1));
  let at = share.stopAt - 1;
  const slow = createHostingMeter({ version: 1, limits, clock: () => at, team: async () => { at++; return true; } });
  assert.equal((await slow.reserve(env, share, context(982))).state, "deny");
  at = snapshot.resetAt - 1;
  assert.equal((await slow.preview(env, key(982, screen, "other"), context(982))).state, "retry");
  set(snapshot.resetAt);
  assert.deepEqual(await usage(982), []);
  assert.equal(await slow.deliver(DB, share, 1, 1), false);
});
