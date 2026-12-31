// Ember Den's hosted tables (games/poker.js on game-host.js, #962): the server deals and each page hears only what its
// seat may see, the deal follows poker-rules.js's order, NPCs play a whole hand on their own clocks, a table nobody
// follows keeps no timer, and each account's chips outlive a reload, a restart and nothing past the account's deletion.
// Also the Worker's side: a signed-out page watches, the lobby's summaries are cached, and DELETE /api/me reaches every
// table.
import { createPokerChipsHandler, readLeaders } from "../src/poker-chips.js";
import { test as check } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as protocol from "../src/protocol.js";
import { poker, VENUES, TABLE_COUNT, ACTION_MS, BANK_MS, HAND_GAP_MS, FIRST_DEAL_MS, AWAY_MS, EMPTY_MS } from "../src/games/poker.js";
import { blackjack } from "../src/games/blackjack.js";
import { ghostHunt } from "../src/games/ghost-hunt.js";
import { addPile as addTestPile } from "../src/rescue-world.js";
import { slots } from "../src/games/slots.js";
import { rescue } from "../src/games/dsb-rescue.js";
import { gameName } from "../src/games.js";
import { mayHost, teamMember } from "../src/poker-hosting.js";
import * as suiteHosting from "../src/ooga-plus-suites.js";
import { createHostingMeter } from "../src/ooga-plus-hosting.js";
import { bindTerm, readCoverage, recordTermEvent } from "../src/ooga-plus.js";
import { upsertPlayerFromGitHub } from "../src/db.js";
import { memoryD1 } from "./cloudflare-host.mjs";
import { createGameSummaries, forgetGameAccounts } from "../src/game-summaries.js";
import { equipmentAccount, equipmentDatabase } from "./equipment-fixture.mjs";
import { memoryBank, run } from "../src/games/poker-bank.js";
import { routeFixture } from "./routes.mjs";
import { PLAY, CARD_MS, LAND_MS } from "../src/games/poker-play.js";
import "../../src/js/game-wire.js";

const RULES = globalThis.BL.pokerRules, CARRY = globalThis.BL.pokerCarry;
// Every test plays the same deal, with the same NPC judgement, every run: each draw comes from a generator seeded as the
// test starts, whatever ran before it. A test that needs a hand to go a certain way scripts it (`fixedDraws`).
const test = (name, body) => check(name, async () => {
  const random = Math.random;
  Math.random = globalThis.BL.math.mulberry32(1);
  globalThis.crypto.getRandomValues = (a) => { for (let i = 0; i < a.length; i++) a[i] = Math.random() * 0x100000000; return a; };
  try { await body(); } finally { Math.random = random; delete globalThis.crypto.getRandomValues; }
});
// The first person to sit at a table chooses its rules before anything is dealt: this keeps them as they stand, which
// deals the first hand at once.
const keepRules = (s) => ({ t: "setup", blinds: s.blinds, act: s.act, bots: s.bots, stack: s.stack });
// The first host keeps the rules as they stand, so the table deals (it waits for its host's choice however long that takes).
const choose = async (h, sockets) => { for (const ws of sockets) { const s = last(ws); if (s && s.you && s.you.host && s.setup.awaiting) await h.send(ws, keepRules(s.setup)); } };
const chooseG = (g, people, now) => { for (const p of people) { const s = g.stateFor(p); if (s.you && s.you.host && s.setup.awaiting) g.message(p, keepRules(s.setup), now); } };
// A table whose players' chips a bank in memory keeps, answered at once, as the host would once the database had.
// `rich(ids)` is one whose players hold 100,000 chips each.
const rich = (...ids) => memoryBank(new Map(ids.map((id) => [id, { chips: 100000, play: {} }])));
const create = (now, env, name, bank = memoryBank()) => {
  const g = poker.create(now, env, name);
  const settle = (at) => { for (let jobs = g.jobs(); jobs.length; jobs = g.jobs()) for (const j of jobs) g.ran(j, bank.run(j, at), at); };
  for (const [k, at] of [["join", 1], ["message", 2], ["step", 0], ["forget", 1], ["restore", 1]]) {
    const real = g[k];
    g[k] = (...a) => { const r = real(...a); settle(a[at]); return r; };
  }
  return g;
};
const KINDS = new Map([[poker.id, poker], [blackjack.id, blackjack], [ghostHunt.id, ghostHunt], [rescue.id,rescue], [slots.id,slots]]);
const TABLE = "poker:table-1:v1";

// The host in a context of its own, as game-host.test.mjs builds it, with storage, timers and sockets stood in for.
// (`den`: whether the island room has anyone in the Ember Den, which a kept table nobody follows plays on for; nobody, by default)
const harness = ({ stored = new Map(), puts = [], failing = { put: false }, now = 1.7e12, bank = memoryBank(), db = database("fixture"), den = { on: false } } = {}) => {
  const clock = { now };
  const timers = [], accepted = [];
  const socket = () => ({
    sent: [], closed: null, store: null,
    send(m) { if (typeof m === "string") this.sent.push(JSON.parse(m)); },
    close(code, reason) { this.closed = { code, reason }; },
    serializeAttachment(v) { this.store = v === null ? null : JSON.parse(JSON.stringify(v)); },
    deserializeAttachment() { return this.store; }
  });
  class WebSocketPair { constructor() { this[0] = socket(); this[1] = socket(); } }
  class Response { constructor(body, init = {}) { this.body = body; this.status = init.status; this.webSocket = init.webSocket; } }
  class Clock extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } }
  const kindOf = (name) => {
    const [kind, venue, version] = String(name).split(":"), k = KINDS.get(kind);
    return k && k.venues.includes(venue) && version === `v${k.version}` ? { ...k, ...(k.run && { run: async (env, job) => { if (bank.down) throw new Error("no database"); return bank.run(job, clock.now); } }) } : null;
  };
  const source = readFileSync(new URL("../src/game-host.js", import.meta.url), "utf8")
    .replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "").replace(/import\s+"[^"]+";/g, "")
    .replace("export class GameHost", "class GameHost") + "\nglobalThis.GameHost = GameHost;";
  const context = { ...protocol, kindOf, mayHost, suiteHosting, BL: globalThis.BL, WebSocketPair, Response, WebSocketRequestResponsePair: class {}, Date: Clock,
    DurableObject: class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } },
    Map, Set, Object, JSON, Promise, ArrayBuffer, DataView, Math, String, Number,
    setTimeout: (fn, ms) => { timers.push({ fn, at: clock.now + ms }); return timers.length; }, clearTimeout: () => {} };
  runInNewContext(source, context);
  let ready = null;
  const alarm = { at: null };
  // A put of several keys lands whole or (with `failing.put`) not at all, as Durable Object storage's does; `puts` records each.
  const storage = { list: async ({ prefix }) => new Map([...stored].filter(([k]) => k.startsWith(prefix))), get: async (k) => structuredClone(stored.get(k)),
    put: async (k, v) => {
      const entries = typeof k === "string" ? { [k]: v } : k;
      puts.push(Object.keys(entries));
      if (failing.put) throw new Error("storage write failed");
      for (const [key, value] of Object.entries(entries)) stored.set(key, structuredClone(value));
    },
    delete: async (k) => { for (const key of [].concat(k)) stored.delete(key); }, getAlarm: async () => alarm.at, setAlarm: async (at) => { alarm.at = at; } };
  const aborts = [];
  const ctx = { abort: (reason) => aborts.push(reason), setWebSocketAutoResponse() {}, blockConcurrencyWhile: (fn) => (ready = fn()), acceptWebSocket: (ws) => accepted.push(ws),
    getWebSockets: () => accepted.filter((ws) => !ws.closed && ws.store), getWebSocketAutoResponseTimestamp: (ws) => ws.pinged ? new Date(ws.pinged) : null, storage };
  const host = new context.GameHost(ctx, { DB: db, TEAM_IDS: "1, 4", ROOM: { getByName: name => ({ denOccupied: () => name === "emberden-aquarium" ? den.downstairs : den.on }) } });
  const connect = async (headers) => {
    await ready;
    const before = accepted.length;
    const res = await host.fetch({ headers: new Headers({ upgrade: "websocket", "x-game-name": TABLE, ...headers }) });
    return { res, ws: accepted[before] };
  };
  const player = (id, name = TABLE) => connect({ "x-game-session":"fixture-hash", "x-player-id": String(id), "x-player-login": `p${id}`, "x-player-display": `Name${id}`, "x-player-contributor": "1", "x-game-name": name });
  const watcher = (name = TABLE) => connect({ "x-game-watcher": "1", "x-game-name": name });
  const send = (ws, m) => host.webSocketMessage(ws, JSON.stringify(m));
  // Runs every timer due by `ms` from now, in order, the clock moving to each; `each` after every one, stopping there
  // (the clock where that timer ran) if it returns true.
  const run = (ms, each = null) => {
    const until = clock.now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      if (!timers.length || timers[0].at > until) break;
      const t = timers.shift();
      clock.now = t.at;
      t.fn();
      if (each && each() === true) return;
    }
    clock.now = until;
  };
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  // The alarm as the runtime fires it: at its time, cleared as it runs, until `ms` from now.
  const alarms = async (ms) => {
    const until = clock.now + ms;
    while (alarm.at !== null && alarm.at <= until) {
      clock.now = Math.max(clock.now, alarm.at);
      alarm.at = null;
      await host.alarm();
      await settle();
    }
    clock.now = until;
  };
  return { host, bank, player, watcher, send, run, timers, stored, puts, failing, aborts, clock, alarm, alarms, settle, ready: () => ready };
};
const states = (ws) => ws.sent.filter((m) => m.t === "state").map((m) => m.s);
const last = (ws) => states(ws).at(-1);

test("B2 spectators see the same reels while a pull changes only its meter and the player's poker chips", async () => {
  const name = gameName("slots", "aquarium"), bank = rich(1, 2), h = harness({ bank });
  const a = (await h.player(1, name)).ws, b = (await h.player(2, name)).ws, rail = (await h.watcher(name)).ws;
  const spin = { t: "spin", id: "obituary", bet: 10, serial: 0 };
  const broke = (await h.player(3, name)).ws;
  await h.settle();
  await h.send(broke, spin);
  await h.send(broke, { t: "refill" });
  assert.equal(last(broke).chips, 0, "no free buy-in");
  await h.send(rail, spin);
  await h.send(b, { ...spin, bet: 2 });
  assert.deepEqual(last(a).rounds, {});
  await h.send(a, { ...spin, win: 999999, pool: 1 });
  const result = last(a).rounds.obituary;
  assert.equal(result.serial, 1);
  assert.deepEqual(last(rail).rounds.obituary, result);
  assert.equal(last(rail).chips, undefined);
  assert.equal(last(b).chips, 100000);
  assert.equal(last(a).chips, 99990 + result.win);
  assert.equal(bank.wallets.get(1).chips, last(a).chips);
  assert.deepEqual(bank.wallets.get(1).play, {});
  assert.ok(h.puts.some(keys => keys.includes("game") && keys.includes("account:1")));
  await h.send(b, { ...spin, serial: 1 });
  assert.equal(last(b).rounds.obituary.serial, 1);
  await h.send(b, { ...spin, id: "moon", bet: 5, path: 1 });
  await h.send(b, { ...spin, id: "deep", bet: 25, path: "1" });
  assert.equal(last(b).rounds.moon, undefined);
  assert.equal(last(b).rounds.deep, undefined);
  await h.send(b, { ...spin, id: "moon", bet: 5 });
  assert.deepEqual(last(rail).rounds.obituary, result);
  assert.equal(last(rail).rounds.moon.serial, 1);
  // Three seals unlock a free finish. Only the owner can start it
  // early. No extra debit or interruption from the rail.
  h.run(6000);
  let ticket = true;
  globalThis.crypto.getRandomValues = a => {
    a.fill(ticket ? 810000 : 1);
    ticket = false;
    return a;
  };
  const prior = last(b).chips;
  await h.send(b, { ...spin, id:"gas", pick:2, win:999 });
  const bonus = last(rail).rounds.gas;
  assert.deepEqual(bonus, last(b).rounds.gas);
  assert.ok(bonus.offer);
  assert.equal(bonus.finale, undefined);
  assert.equal(last(b).chips, prior-10);
  const nitro = {t:"advance", id:"gas", serial:1};
  await h.send(b, nitro);
  h.run(9400);
  await h.send(a, nitro);
  await h.send(rail, nitro);
  assert.deepEqual(last(rail).rounds.gas, bonus);
  await h.send(b, nitro);
  const race = last(rail).rounds.gas;
  assert.equal(race.route, 1);
  assert.equal(race.finale.count, 4);
  assert.equal(race.win, 420);
  assert.equal(last(b).chips, prior+410);
  assert.equal(bonus.pool, race.pool);
  assert.deepEqual(last(b).rounds.gas, race);
  assert.deepEqual(bank.wallets.get(2).play, {});
  const reload = harness({ stored: h.stored, now: h.clock.now + 60000, bank });
  const again = (await reload.player(1, name)).ws;
  await reload.settle();
  assert.deepEqual(last(again).rounds, last(rail).rounds);
  assert.equal(last(again).chips, last(a).chips);
  await reload.send(again, spin);
  assert.equal(last(again).rounds.obituary.serial, 1, "a delayed duplicate cannot spend twice");
  await reload.send(again, { ...spin, serial: 1 });
  assert.equal(last(again).rounds.obituary.serial, 2);
  assert.equal(await reload.host.forgetAccount(name, 1), true);
  assert.ok(!h.stored.has("account:1") && h.stored.has("game"));
});

test("B2 restarts after a debit or payout reuse the same poker-bank receipt", () => {
  const bank = rich(1), p = { id: 1 }, name = gameName("slots", "aquarium");
  const open = (saved) => {
    const g = slots.create(0, {}, name);
    if (saved) g.restore(structuredClone(saved));
    g.join(p, 0);
    return g;
  };
  let g = open();
  const [read] = g.jobs();
  assert.equal(read.t, "read");
  const spin = { t: "spin", id: "deep", path: 2, bet: 25, serial: 0 };
  assert.ok(g.message(p, spin, 1), "the first pull on wake can queue behind the join read");
  assert.equal(g.message(p, spin, 1), false, "only one debit may wait behind the read");
  g.ran(read, bank.run(read), 1);
  assert.equal(g.stateFor(p).pending, "stake");
  for (const type of ["stake", "cash"]) {
    const saved = g.save(), [job] = g.jobs();
    assert.equal(job.t, type);
    bank.run(job);
    g = open(saved);
    const [retry] = g.jobs();
    g.ran(retry, bank.run(retry), 2);
  }
  const state = g.stateFor(p);
  assert.equal(state.rounds.deep.path, 2);
  assert.equal(bank.wallets.get(1).chips, 99975 + state.rounds.deep.win);
  assert.equal(state.pending, undefined);
});

test("each B2 price tier returns 91% in ordinary prizes, 3% in seeds and funds the progressive with 2%", () => {
  const R = globalThis.BL.pokerSlotRules;
  assert.equal(R.byId.size, 18);
  for (const g of R.machines) {
    for (const [path, line] of g.paths.entries()) for (const bet of g.bets) {
      // Check both sides of every published prize boundary, including the jackpot reset.
      let first = 0, fixed = 0;
      const tickets = [...g.weights, g.tickets * bet];
      for (let k = 0; k <= tickets.length; k++) {
        const count = tickets[k] ?? 1000000 - first;
        for (const pick of [first, first + count - 1]) {
          const draw = n => n === 1000000 ? pick : 0;
          const r = R.spin(g, g.seed + 1000, bet, 1, 0, draw, path);
          const cells = new Uint8Array(3 * line.length);
          assert.equal(R.demo(g, path, draw, cells), k < 8 ? k : -1, "regulars match ordinary prizes only");
          assert.equal(line.every(i => cells[i] === cells[line[0]]), k < 8);
          assert.equal(r.symbol, k === 9 ? -1 : k);
          assert.equal(line.every(i => r.cells[i] === r.cells[line[0]]), k < 9);
          assert.equal(r.pool, k === 8 ? g.seed + (2 * bet) % 100 : g.seed + 1000 + 2 * bet);
          if (k === 8) assert.equal(r.win, Math.floor((g.seed + 1000 + 2 * bet) / 100));
          if (k === 9) assert.equal(r.win, 0);
          if (pick === first && k < 8) fixed += count * r.win;
        }
        first += count;
      }
      assert.equal(fixed, 910000 * bet);
      assert.equal(tickets[8] * g.seed, 30000 * bet * 100);
    }
  }
});
test("rule: B2 board choices have the published return and cannot alter the jackpot draw", () => {
  const R = globalThis.BL.pokerSlotRules;
  assert.equal(new Set(R.machines.map(g => g.board.kind)).size, 10);
  for (const g of R.machines) {
    const b = g.board;
    assert.ok(b.choices >= 1 && b.choices <= 3);
    const bet = g.bets[0], spin = { t:"spin", id:g.id, serial:0, bet };
    for (const pick of [-1, 1.5, 4096, "0", null]) assert.ok(!slots.parse({ ...spin, pick }));
    assert.ok(slots.parse({ ...spin, pick:b.start }));
    for (let pick = 0; pick < 4096; pick++) {
      assert.equal(!!slots.parse({ ...spin, pick }), pick < b.choices);
      if (pick >= b.choices) continue;
      const play = ticket => R.play(g, g.seed, bet, 1, 0, pick, n => n === 1000000 ? ticket : 0);
      const star = play(910000);
      assert.equal(star.symbol, 8);
      assert.equal(star.win, g.seed/100 + Math.floor(bet*2/100));
      const miss = play(910000 + g.tickets*bet);
      assert.equal(miss.win, 0);
      assert.ok(R.length(miss) > 1500);
      if (!b.strips) assert.ok(miss.value >= 0 && (b.steps || miss.value < b.size));
      if (b.steps) {
        const split = Math.ceil(b.steps.length/2), first = pick ? split : 0;
        const count = pick ? b.steps.length-split : split;
        assert.ok(count >= 2);
        assert.equal(miss.level >= split, !pick);
        for (let i = 0; i < count; i++) {
          const factor = b.steps.slice(0,first+i+1).reduce((x,y)=>x*y,1);
          let sum = 0;
          for (let j = 0; j < factor; j++) {
            const draws = [809999,0,i,j,0];
            const r = R.play(g,g.seed,bet,1,0,pick,n=>draws.shift()%n);
            assert.ok(!r.offer);
            assert.equal(r.level >= split, j ? !pick : !!pick);
            if (!j) assert.equal(r.level,first+i);
            sum += r.win;
          }
          assert.equal(sum, factor*bet);
        }
      } else if (b.strips) {
        // Read the actual paying lines off every stop, including the
        // second and third grids. A wild in the middle cannot pay twice.
        const n = g.line.length;
        const payout = (cells,mask=R.lineMask(b,pick,1)) => {
          let sum = 0;
          for (let j = 0; j < 3; j++) {
            if (!(mask>>j&1)) continue;
            const k = cells[j*n];
            let matched = k < 8;
            for (let i = 1; i < n; i++) {
              const v = cells[R.cell(n, pick, j, i)];
              if (v !== k && v !== R.WILD) matched = false;
            }
            if (matched) sum += R.pay[k]*bet;
          }
          return sum;
        };
        const extra = b.kind === "free" ? 2 : b.kind === "cascade" ? 1 : 0;
        let fixed = 0, first = b.kind === "free" ? 125000*8 : 0;
        for (const [k, weight] of g.lineWeights.entries()) {
          const end = first + weight*(8-extra);
          for (const stop of [first, end-1]) {
            let base = true;
            const r = R.play(g, g.seed, bet, 1, 0, pick, n => {
              if (n === 1000000 && base) { base = false; return Math.floor(stop/8); }
              return n === 8 ? stop%8 : 0;
            });
            assert.equal(r.symbol, k);
            let total = payout(r.cells);
            if (r.feature && b.kind === "cascade") total += payout(r.next,1);
            else if (r.feature) total = payout(r.next);
            assert.equal(total, r.win);
          }
          fixed += weight*R.pay[k];
          first = end;
        }
        assert.equal(fixed, 810000);
        const start = play(0);
        if (b.kind === "free") {
          assert.equal(start.cells.filter(k => k === R.BONUS).length, 3);
          assert.equal(start.win, payout(start.next)+payout(start.last));
        } else if (b.kind === "cascade") {
          assert.deepEqual(start.next.slice(n), start.cells.slice(0, 2*n));
        } else if (b.kind !== "news") {
          assert.equal(start.cells.filter(k => k === R.WILD).length, 1);
          assert.equal(start.next.filter(k => k === R.WILD).length, b.kind === "sticky" ? 1 : 3);
        }
        assert.equal(payout(miss.cells), 0);
        assert.ok(!slots.parse({...spin,pick,bet:bet*5}));
        let previous = 0;
        for (const lines of [1,2,3]) {
          const cost = lines*bet, mask = R.lineMask(b,pick,lines);
          assert.equal(R.count(mask),lines);
          assert.equal(mask & previous,previous);
          previous = mask;
          assert.ok(slots.parse({...spin,pick,bet:cost}));
          const roll = ticket => R.play(g,g.seed,cost,1,0,pick,n=>n===1000000?ticket:0);
          const r = roll(0);
          assert.equal(r.lines,lines);
          assert.equal(r.pool,g.seed+2*cost);
          const cascade = b.kind === "cascade", free = b.kind === "free";
          const final = r.feature && !cascade ? r.next : r.cells;
          assert.equal(free ? r.nextWins : r.wins, mask);
          const extraPay = cascade ? payout(r.next,1) : free ? payout(r.last,mask) : 0;
          assert.equal(r.win,payout(final,mask)+extraPay);
          assert.equal(r.win,cost+(cascade?bet:free?cost:0));
          const jackpot = roll(910000+g.tickets*cost-1);
          assert.equal(jackpot.win,Math.floor((g.seed+2*cost)/100));
          assert.equal(R.count(jackpot.wins),1);
          assert.equal(roll(910000+g.tickets*cost).win,0);
          // All-zero marks match every adjacent pair on the two pairing games.
          const multiplier = g.id==="rug" ? 20 : g.id==="quantum" ? 26 : 2;
          assert.equal(roll(810000).win,multiplier*cost);
        }
      } else {
        let total = 0, wins = 0;
        for (let v = 0; v < b.size; v++) {
          const r = R.play(g, g.seed, bet, 1, 0, pick, n => n === 1000000 ? 809999 : n === b.size ? v : 0);
          assert.equal(r.pool, g.seed + 2*bet);
          assert.equal(r.value, v);
          assert.equal(r.win, bet*R.award(b, pick, v));
          if (r.win) wins++;
          total += r.win;
        }
        assert.ok(wins > 1 && wins < b.size);
        assert.equal(total, b.size*bet, g.id + " " + pick);
        assert.ok(R.award(b, pick, star.value));
        assert.equal(R.award(b, pick, miss.value), 0);
      }
      assert.ok(!play(809999).baseMs && !play(830000).baseMs);
      for (const edge of [810000,829999]) {
        const r = play(edge);
        assert.equal(r.seals, 7);
        assert.equal(r.pool, g.seed+2*bet);
        assert.ok(r.win >= 2*bet);
        if (globalThis.BL.pokerSlotFeatures.stories[g.id].quick) {
          assert.equal(r.offer,0);
          assert.equal(r.win,bet*(2+6*r.opening.award));
        } else {
          assert.equal(r.offer,R.length(r)+3500);
          const final = R.advance(g,r,r.offer-1,()=>0);
          assert.equal(final.route, Number(r.opening.award>0));
          assert.equal(final.offer, 0);
          assert.equal(final.pool, r.pool);
          assert.equal(final.win, r.win+2*bet*final.finale.award);
          assert.ok(R.length(final)>2000);
        }
      }
    }
  }
});

// Exhaust the draws through the shared feature implementation. Collapse
// exchangeable misses for independent collections to keep the tree small.
test("rule: B2 openings and both free routes have the published value even after an upgrade", () => {
  const F = globalThis.BL.pokerSlotFeatures;
  const expected = (plan, opening, boost) => {
    const values = [], need = {};
    let at, sides;
    const random = n => {
      if (at === values.length) { sides = n; throw need; }
      return values[at++];
    };
    const visit = () => {
      at = 0;
      try { return F.draw(plan, opening, boost, random, {}).award; }
      catch (e) { if (e !== need) throw e; }
      const n = sides;
      let sum = 0;
      for (let j = 0; j < (plan.type === "collect" ? 2 : n); j++) {
        values.push(j);
        sum += visit()*(plan.type === "collect" && !j ? n-1 : 1);
        values.pop();
      }
      return sum/n;
    };
    return visit();
  };
  for (const [id, story] of Object.entries(F.stories)) {
    assert.ok(Math.abs(expected(story.first,true,false)-.5)<1e-10, id);
    for (const route of [story.left,story.right]) for (const boost of [true,false])
      assert.ok(Math.abs(expected(route,false,boost)-1)<1e-10, id+" "+route.name);
  }
});

test("contract: B2 free round belongs to one seat and pays once across a restart and timeout", async () => {
  const name = gameName("slots", "aquarium"), bank = rich(1, 2), h = harness({ bank });
  const a = (await h.player(1, name)).ws, b = (await h.player(2, name)).ws, rail = (await h.watcher(name)).ws;
  await h.settle();
  let ticket = true;
  globalThis.crypto.getRandomValues = a => {
    a.fill(ticket ? 810000 : 0);
    ticket = false;
    return a;
  };
  const spin = { t:"spin", id:"moon", serial:0, bet:5, pick:0 };
  await h.send(a, spin);
  const first = last(a).rounds.moon, advance = { t:"advance", id:"moon", serial:1 };
  assert.equal(first.win, 10);
  assert.equal(last(a).choice, "moon");
  assert.equal(last(rail).choice, undefined);
  await h.send(a, advance);
  h.run(first.duration+100);
  await h.send(b, advance);
  await h.send(b, { ...spin, serial:1 });
  await h.send(a, { ...spin, id:"gas", bet:10 });
  assert.deepEqual(last(rail).rounds, {moon:first});
  assert.equal(bank.wallets.get(1).chips, 99995);
  const restart = harness({ stored:h.stored, now:h.clock.now, bank });
  const again = (await restart.player(1, name)).ws;
  await restart.settle();
  assert.equal(last(again).choice, "moon");
  restart.run(6000);
  await restart.settle();
  const finish = last(again).rounds.moon;
  assert.equal(finish.serial,2);
  assert.equal(finish.route,0);
  assert.equal(finish.pool,first.pool);
  assert.equal(last(again).chips,100005);
  await restart.send(again, advance);
  await restart.send(again, { ...advance, serial:2 });
  assert.equal(bank.wallets.get(1).chips, 100005);
  assert.deepEqual(bank.wallets.get(1).play, {});

  // This time the last page closes during the opening, and a restart
  // discards all timers. Only the storage alarm can return the chips.
  restart.run(finish.duration);
  // The harness runs storage alarms separately from the connected ticks.
  await restart.alarms(0);
  ticket = true;
  await restart.send(again, { ...spin, serial:2 });
  const held = last(again).rounds.moon;
  assert.ok(held.offer);
  restart.host.webSocketClose(again, 1000, "", true);
  assert.equal(restart.alarm.at, held.offer);
  const empty = harness({ stored:h.stored, now:restart.clock.now, bank });
  await empty.ready();
  assert.equal(empty.timers.length, 0);
  await empty.alarms(held.offer - empty.clock.now - 1);
  assert.equal(bank.wallets.get(1).chips, 100000);
  await empty.alarms(1);
  assert.equal(bank.wallets.get(1).chips, 100010);
  assert.deepEqual(bank.wallets.get(1).play, {});

  // Rejoin the paid animation after another restart, before the reveal.
  const replay = harness({ stored:h.stored, now:empty.clock.now+100, bank });
  const owner = (await replay.player(1, name)).ws;
  await replay.settle();
  assert.equal(last(owner).choice, undefined);
  assert.equal(last(owner).mine, "moon");
  assert.ok(last(owner).until > replay.clock.now);
  assert.equal(last(owner).chips, 100010);
});

// Plays a seat's turn the moment its page hears it is up: calls, or checks.
const autoplay = (h, sockets) => () => {
  for (const ws of sockets) {
    const s = last(ws);
    if (s && s.you && s.you.seat >= 0 && s.game.turn === s.you.seat && s.game.legal && ws.played !== `${s.game.hand}:${s.game.version}`) {
      ws.played = `${s.game.hand}:${s.game.version}`;
      h.send(ws, { t: "act", a: s.game.legal.check ? "check" : "call", h: s.game.hand, v: s.game.version });
    }
  }
};
const totalChips = (game) => game.seats.reduce((n, s) => n + (s ? s.stack + s.totalBet : 0), 0);

// The NPCs as calling stations (every one checks or calls), so a scripted hand plays out the same whatever the bots'
// own judgement, and every draw 99, so the deal is fixed too.
const callingNpcs = () => {
  const real = RULES.botAction;
  RULES.botAction = (t, id) => { const l = t.snapshot(id).legal; if (l) t.act(id, l.check ? "check" : "call"); };
  globalThis.crypto.getRandomValues = (a) => { a[0] = 99; return a; };
  return () => { RULES.botAction = real; delete globalThis.crypto.getRandomValues; };
};
const fixedDraws = (body) => async () => {
  const undo = callingNpcs();
  try { await body(); } finally { undo(); }
};

test("each table is its own instance at venues the practice list names, and signed-out pages may only watch", async () => {
  assert.equal(TABLE_COUNT, CARRY.npcSeats.length, "the count comes from the practice tables' list");
  assert.deepEqual(VENUES.slice(0, 2), ["table-1", "table-2"]);
  assert.equal(gameName("poker", "table-1"), TABLE);
  assert.equal(gameName("poker", `table-${TABLE_COUNT + 1}`), "", "no table past the floor's");
  const h = harness();
  const w = await h.watcher();
  assert.equal(w.res.status, 101);
  assert.ok(w.ws.sent[0].t === "welcome" && w.ws.sent[0].you < 0, "a watcher's id is never an account's");
  const s = last(w.ws);
  assert.equal(s.you, null);
  assert.equal(s.game.seats.filter(Boolean).length, CARRY.NPC_COUNTS[0], "the practice table's NPCs, where it seats them");
  await h.send(w.ws, { t: "sit" });
  assert.equal(last(w.ws).game.seats.filter((x) => x && !x.bot).length, 0, "a watcher cannot sit");
  const other = harness();
  await other.ready();
  const refused = await other.host.fetch({ headers: new Headers({ upgrade: "websocket", "x-game-name": "ghost-hunt:arena:v1", "x-game-watcher": "1" }) });
  assert.equal(refused.status, 403, "a kind with no watchers refuses one");
});

test("deal privacy: before a showdown no page holds another seat's hole card, and nothing is logged", async () => {
  const quiet = ["log", "info", "warn", "error", "debug"].map((k) => [k, console[k]]);
  const logged = [];
  for (const [k] of quiet) console[k] = (...a) => logged.push(a);
  try {
    const h = harness();
    const a = (await h.player(1)).ws, b = (await h.player(2)).ws, w = (await h.watcher()).ws, c = (await h.player(3)).ws;
    await h.send(a, { t: "sit", seat: 2 });
    await h.send(b, { t: "sit", seat: 7 });
    await choose(h, [a, b]);
    h.run(20 * 60000, autoplay(h, [a, b]));
    const sockets = [[a, "u1"], [b, "u2"], [w, null], [c, null]];
    let checked = 0, showdowns = 0, revealed = 0;
    for (const [ws, me] of sockets) for (const s of states(ws)) {
      const g = s.game, open = g.phase === "showdown" && g.result && g.result.revealed;
      if (g.phase === "showdown") showdowns++;
      assert.equal(g.board.length, { waiting: 0, preflop: 0, flop: 3, turn: 4, river: 5, showdown: g.board.length }[g.phase], "only the board dealt so far");
      g.seats.forEach((seat) => {
        if (!seat) return;
        const shown = seat.cards.some((x) => x !== null);
        if (seat.id === me) return;
        if (shown) { revealed++; assert.ok(open && seat.inHand && !seat.folded, `seat ${seat.id} shown to ${me} only at a showdown, a contender's`); }
        checked++;
      });
    }
    assert.ok(checked > 1000 && showdowns > 10 && revealed > 0, `many hands looked at (${checked} seats, ${showdowns} showdowns)`);
    for (const s of states(a)) if (s.game.phase !== "waiting" && s.game.seats[2].inHand) assert.ok(s.game.seats[2].cards.every((x) => Number.isInteger(x)), "a player always sees their own two cards");
    assert.ok(states(w).every((s) => s.you === null && s.game.legal === null), "a watcher is offered no move");
    assert.deepEqual(logged, [], "nothing logged");
  } finally {
    for (const [k, f] of quiet) console[k] = f;
  }
});

test("the deal follows poker-rules.js: two rounds from the dealer's left, then a burn before the flop, the turn and the river", async () => {
  // Fisher-Yates swaps card i with randomInt(i + 1): answering each draw with i leaves the deck in order, so every card
  // dealt is its own position in the deck. Every later draw (the NPCs' rolls) is 99: they check or call.
  let queue = [];
  globalThis.crypto.getRandomValues = (a) => { a[0] = queue.length ? queue.shift() : 99; return a; };
  try {
    const g = create(1.7e12, {}, TABLE), rules = g.debug.rules, p1 = { id: 1, login: "p1", display: "One" }, p2 = { id: 2, login: "p2", display: "Two" };
    let now = 1.7e12;
    g.join(p1, now); g.join(p2, now);
    g.message(p1, { t: "sit", seat: 2 }, now);
    g.message(p2, { t: "sit", seat: 7 }, now);
    // Table 1's NPCs sit at 0 and 5 (poker-carry.js). The game's first hand draws for the button from a deck of its own,
    // shuffled after the hand's: both in order, seats 0, 2, 5 and 7 draw cards 0 to 3, and the highest (card 3, the 5 of
    // clubs) gives seat 7 the button, so the deal goes 0, 2, 5, 7, twice.
    assert.deepEqual(rules.snapshot(null).seats.map((s, i) => s ? i : -1).filter((i) => i >= 0), [0, 2, 5, 7]);
    queue = [...Array.from({ length: 51 }, (_, k) => 51 - k), ...Array.from({ length: 51 }, (_, k) => 51 - k)];
    g.message(p1, keepRules(g.stateFor(p1).setup), now);
    const hole = (id) => rules.snapshot(id).seats.find((s) => s && s.id === id).cards;
    assert.deepEqual(rules.snapshot(null).draw, [0, -1, 1, -1, -1, 2, -1, 3, -1]);
    assert.equal(rules.snapshot(null).dealer, 7);
    assert.deepEqual(rules.snapshot(null).sequence.slice(0, 15), [PLAY.DRAW, 0, 0, PLAY.DRAW, 2, 0, PLAY.DRAW, 5, 0, PLAY.DRAW, 7, 0, PLAY.DRAWN, 7, 0]);
    assert.deepEqual(hole(CARRY.botId(0, 0)), [0, 4]);
    assert.deepEqual(hole("u1"), [1, 5]);
    assert.deepEqual(hole(CARRY.botId(0, 5)), [2, 6]);
    assert.deepEqual(hole("u2"), [3, 7]);
    assert.deepEqual(g.stateFor(p1).game.seats[2].cards, [1, 5], "a page hears its own cards");
    assert.deepEqual(g.stateFor(p1).game.seats[7].cards, [null, null], "and nobody else's");
    for (let guard = 0; guard < 200 && rules.playing; guard++) {
      for (const p of [p1, p2]) {
        const s = g.stateFor(p).game;
        if (s.legal) g.message(p, { t: "act", a: s.legal.check ? "check" : "call", h: s.hand, v: s.version }, now);
      }
      now += 1000;
      g.step(now);
    }
    // Card 8 burnt, the flop 9 to 11, 12 burnt, the turn 13, 14 burnt, the river 15.
    assert.deepEqual(rules.snapshot(null).board, [9, 10, 11, 13, 15]);
  } finally {
    delete globalThis.crypto.getRandomValues;
  }
});

test("a whole hand with NPCs: they act on their own think times inside the clock, the hand settles, the next comes after the gap", async () => {
  const h = harness();
  const a = (await h.player(1)).ws, w = (await h.watcher()).ws;
  await h.send(a, { t: "sit", seat: 4 });
  const start = last(w).game, chips = totalChips(start);
  assert.equal(start.phase, "waiting");
  await choose(h, [a]);
  const moves = [];
  let seen = "";
  h.run(10 * 60000, () => {
    autoplay(h, [a])();
    const s = last(w);
    if (s.clock && `${s.game.hand}:${s.game.version}` !== seen) { seen = `${s.game.hand}:${s.game.version}`; moves.push({ seat: s.clock.seat, opened: h.clock.now, at: s.clock.startAt, until: s.clock.actionAt, hand: s.game.hand }); }
  });
  const all = states(w), hand1 = all.filter((s) => s.game.hand === 1), hand2 = all.find((s) => s.game.hand === 2);
  assert.ok(hand1.some((s) => s.game.phase === "showdown"), "hand 1 reached its end");
  const end = hand1.filter((s) => s.game.phase === "showdown").at(-1);
  assert.equal(totalChips(end.game), chips, "no chip made or lost");
  assert.ok(hand2, "and the next hand came");
  assert.ok(all.every((s) => !s.clock || s.clock.actionAt - s.clock.startAt === ACTION_MS), "every turn has its action clock");
  // An NPC's turn ends when the next opens: always after a think of 0.4 s or more, and inside its action clock.
  const npcs = new Set(start.seats.map((s, i) => s && s.bot ? i : -1).filter((i) => i >= 0));
  let thought = 0;
  for (let i = 0; i + 1 < moves.length; i++) if (npcs.has(moves[i].seat) && moves[i + 1].hand === moves[i].hand) {
    const took = moves[i + 1].opened - moves[i].at;
    assert.ok(took >= 400 && took <= ACTION_MS, `an NPC thought ${took} ms`);
    thought++;
  }
  assert.ok(thought > 5, "NPC turns were timed");
  // The gap: the showdown names when the next hand comes, HAND_GAP_MS on, and it comes then.
  const sent = w.sent.filter((m) => m.t === "state"), shown = sent.find((m) => m.s.game.hand === 1 && m.s.game.phase === "showdown");
  assert.equal(shown.s.nextHandAt - shown.now, HAND_GAP_MS);
  assert.ok(sent.find((m) => m.s.game.hand === 2).now >= shown.s.nextHandAt);
});

test("a seated player's clock runs out into their time bank, then checks or folds for them", async () => {
  const h = harness();
  const a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 4 });
  await choose(h, [a]);
  let turnAt = 0;
  h.run(10 * 60000, () => { const s = last(a); if (!turnAt && s.game.turn === 4 && s.clock) turnAt = s.clock.startAt; });
  assert.ok(turnAt > 0, "the player's turn came");
  const s = states(a).find((x) => x.clock && x.clock.seat === 4);
  assert.equal(s.clock.bankAt - s.clock.actionAt, BANK_MS, "a connected player's bank stands behind the clock");
  const after = states(a).find((x) => x.game.seats[4] && x.game.seats[4].lastAction && x.game.seats[4].lastAction !== "Small blind" && x.game.seats[4].lastAction !== "Big blind");
  assert.ok(["Check", "Fold"].includes(after.game.seats[4].lastAction), "the clock checked or folded");
  assert.ok(last(a).you.bank < BANK_MS, "and spent the bank");
});

test("a table nobody sits at deals nothing, and with nobody following it keeps no timer and no alarm", async () => {
  const h = harness();
  await h.ready();
  assert.ok((await h.host.summary(TABLE)).seats.some(Boolean), "a lobby read wakes it");
  assert.equal(h.timers.length, 0, "and starts nothing");
  const w = await h.watcher();
  h.run(5 * 60000);
  assert.equal(last(w.ws).game.hand, 0, "its NPCs alone deal nothing here: each page plays them for itself");
  assert.equal(last(w.ws).game.phase, "waiting");
  h.host.webSocketClose(w.ws, 1000, "", true);
  h.run(5000);
  assert.equal(h.timers.length, 0, "nobody left: no timer, so the object sleeps");
  assert.equal(h.alarm.at, null, "and no alarm");
  assert.equal(h.stored.has("game"), false, "and no game record");
});

test("an account's chips are kept: a reload keeps the seat, a restart keeps the stack, and deleting the account drops both", async () => {
  const stored = new Map();
  const h = harness({ stored });
  let a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await h.settle();
  const first = stored.get("account:1");
  assert.deepEqual([first.stack, first.op, first.at, typeof first.sid], [RULES.BUY_IN, 1, h.clock.now, "string"], "what the seat owes is kept as the player draws it");
  await choose(h, [a]);
  h.run(5 * 60000, autoplay(h, [a]));
  // A reload: the newer socket replaces the older, and the seat stays.
  a = (await h.player(1)).ws;
  assert.equal(last(a).you.seat, 3, "a reload keeps the seat");
  h.run(60000, autoplay(h, [a]));
  await h.settle();
  const between = last(a);
  assert.ok(between.game.hand > 1);
  const kept = stored.get("account:1").stack;
  assert.ok(Number.isSafeInteger(kept));
  // A page gone ten minutes stands, its stack kept.
  h.host.webSocketClose(a, 1000, "", true);
  const w = (await h.watcher()).ws;
  h.run(11 * 60000);
  await h.settle();
  assert.ok(last(w).game.seats.every((s) => !s || s.bot), "gone too long, the player stood");
  assert.equal(last(w).game.seats[3], null, "the last person gone: nobody to play on for, so no NPC takes the chair");
  assert.equal(stored.has("account:1"), false, "and paid back to the player's total");
  const stack = h.bank.wallets.get(1).chips;
  // A restart (a deploy): a fresh instance over the same storage seats the player with what was kept.
  const again = harness({ stored, bank: h.bank });
  const b = (await again.player(1)).ws;
  await again.send(b, { t: "sit", seat: 3 });
  assert.equal(last(b).game.seats[3].stack, RULES.BUY_IN, "seated with the table's starting stack");
  assert.equal(again.bank.wallets.get(1).chips, Math.max(0, stack - RULES.BUY_IN), "drawn from the total, which outlived the instance");
  // DELETE /api/me: the socket is closed, the seat goes and so does the record.
  assert.equal(await again.host.forgetAccount(TABLE, 1), true);
  assert.deepEqual(b.sent.at(-1), { t: "kick", reason: "deleted" });
  assert.equal(stored.has("account:1"), false, "the record is gone");
  const watcherWs = (await again.watcher()).ws;
  assert.ok(last(watcherWs).game.seats.every((s) => !s || s.bot), "and the seat");
  assert.equal(last(watcherWs).game.seats[3], null, "nor for the last person's deleted account");
  again.run(60000);
  await again.settle();
  assert.equal(stored.has("account:1"), false, "and nothing writes it again");
});

test("watchers have their own cap, and a signed-in player arriving at a full table takes a watcher's place, never refused for them", async () => {
  const h = harness(), { sockets, watchers } = poker.limits;
  assert.ok(watchers > 0 && watchers < sockets, "watchers leave room for players");
  const seen = [];
  for (let i = 0; i < watchers; i++) seen.push((await h.watcher()).ws);
  const extra = (await h.watcher()).ws;
  assert.deepEqual(extra.sent, [{ t: "kick", reason: "full" }], "past their cap a watcher is refused");
  const players = [];
  for (let id = 1; id <= sockets; id++) {
    const { ws } = await h.player(id);
    assert.equal(ws.sent[0].t, "welcome", `player ${id} was let in`);
    players.push(ws);
  }
  assert.equal(h.host.sockets.size, sockets);
  assert.ok(seen.every((ws) => ws.sent.at(-1).t === "kick" && ws.sent.at(-1).reason === "full"), "every watcher made room");
  assert.ok(players.every((ws) => !ws.closed), "and no player was put out");
  assert.deepEqual((await h.player(sockets + 1)).ws.sent, [{ t: "kick", reason: "full" }], "only a table full of players refuses one");
  assert.deepEqual((await h.watcher()).ws.sent, [{ t: "kick", reason: "full" }]);
});

test("chips left at a table whose player never comes back are paid into their total by its alarm, and a database that does not answer is asked again", async () => {
  const stored = new Map(), h = harness({ stored });
  const a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await h.settle();
  assert.equal(h.bank.wallets.get(1).chips, 0, "all 1,000 at the table");
  h.bank.down = true;
  h.host.webSocketClose(a, 1000, "", true);
  await h.alarms(11 * 60000);
  assert.equal(h.bank.wallets.get(1).chips, 0);
  assert.equal(stored.get("account:1").owed[0].stack, RULES.BUY_IN, "owed while the database is away");
  h.bank.down = false;
  await h.alarms(10000);
  assert.deepEqual([h.bank.wallets.get(1), stored.has("account:1")], [{ chips: RULES.BUY_IN, play: {}, free: 1000, unlocked: 0 }, false], "paid once it answers");
  // The object started again with only the account's record left: its alarm pays it, once.
  const gone = new Map([["account:2", { sid: "old", op: 1, stack: 640, name: TABLE, at: h.clock.now }]]);
  h.bank.wallets.set(2, { chips: 5, play: { [TABLE]: { sid: "old", chips: 1000, op: 1, got: 1000 } } });
  const again = harness({ stored: gone, bank: h.bank });
  await again.ready(); await again.host.alarm(); await again.settle();
  assert.deepEqual([h.bank.wallets.get(2), gone.has("account:2")], [{ chips: 645, play: {} }, false]);
});

test("a table that fails to let go of an account on deletion is asked again", async () => {
  const tries = new Map();
  const GAMES = { idFromName: (name) => ({ name }), get: (id) => ({ forgetAccount: async () => {
    const n = (tries.get(id.name) || 0) + 1;
    tries.set(id.name, n);
    if (id.name === TABLE && n === 1) throw new Error("overloaded");
    return true;
  } }) };
  assert.equal(await forgetGameAccounts({ GAMES }, 123, [0]), poker.venues.length + blackjack.venues.length + blackjack.retiredVenues.length + rescue.venues.length + slots.venues.length, "every table confirmed in the end");
  assert.equal(tries.get(TABLE), 2);
  assert.equal(tries.get("poker:table-2:v1"), 1);
});

test("the time bank is drawn on only by a page still connected", () => {
  // Gone when its action clock runs out, the player gets no bank: the clock checks or folds for them then.
  const g = create(1.7e12, {}, TABLE), p = { id: 9, login: "p9", display: "Nine" };
  let now = 1.7e12;
  g.join(p, now);
  g.message(p, { t: "sit", seat: 3 }, now);
  g.message(p, keepRules(g.stateFor(p).setup), now);
  for (let guard = 0; guard < 400 && !(g.stateFor(p).game.turn === 3 && g.stateFor(p).clock); guard++) { now += 250; g.step(now); }
  const clock = g.stateFor(p).clock;
  assert.equal(clock.seat, 3);
  g.leave(p, now);
  g.step(clock.actionAt - 1);
  assert.equal(g.stateFor(null).game.turn, 3, "the action clock still runs");
  g.step(clock.actionAt);
  const after = g.stateFor(null).clock;
  assert.ok(!after || after.startAt !== clock.startAt, "played when its action clock ran out, no bank");
});

test("standing mid-hand releases the chair and pays the uncommitted chips once", async () => {
  const stored = new Map();
  const h = harness({ stored });
  const a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await h.send(a, keepRules(last(a).setup));
  h.run(FIRST_DEAL_MS + 10);
  const before = last(a).game, seat = before.seats[3];
  assert.ok(seat.inHand && seat.stack > 0 && !before.result);
  await h.send(a, { t: "stand" });
  assert.equal(last(a).you.seat, -1);
  assert.equal(last(a).game.seats[3], null);
  assert.equal(last(a).game.pot, before.pot, "committed chips stay in the hand");
  await h.send(a, { t: "stand" });
  await h.settle();
  assert.equal(h.bank.wallets.get(1).chips, seat.stack + seat.rack);
  assert.ok(!stored.has("account:1"));
  const b = (await h.player(2)).ws;
  await h.send(b, { t: "sit", seat: 3, plan: "look" });
  assert.equal(last(b).you.seat, 3, "another player can take the chair during the same hand");
  assert.equal(last(b).game.hand, before.hand);
  h.run(3 * 60000);
  assert.equal(last(a).you.seat, -1);
  assert.equal(h.bank.wallets.get(1).chips, seat.stack + seat.rack);
});

test("a page's messages are read strictly and spend the POKER bucket", () => {
  assert.equal(poker.parse(null), false);
  assert.equal(poker.parse({ t: 1 }), false);
  assert.equal(poker.parse({ t: "dance" }), null);
  assert.deepEqual(poker.parse({ t: "sit", seat: 4 }), { t: "sit", seat: 4, plan: "post", style: -1 });
  assert.deepEqual(poker.parse({ t: "sit", seat: 99, plan: "wait", style: 2 }), { t: "sit", seat: -1, plan: "wait", style: 2 });
  assert.deepEqual(poker.parse({ t: "sit", plan: "later", style: 9 }), { t: "sit", seat: -1, plan: "post", style: -1 });
  // A chip style is one of the rules' STYLES; a table's rules are one of its BLINDS, ACT_CHOICES and 0 to NPC_MAX NPCs.
  assert.deepEqual(poker.parse({ t: "style", style: 1 }), { t: "style", style: 1 });
  assert.equal(poker.parse({ t: "style", style: RULES.STYLES }), null);
  assert.deepEqual(poker.parse({ t: "setup", blinds: 2, act: 30, bots: 0, stack: 10000, x: 1 }), { t: "setup", blinds: 2, act: 30, bots: 0, stack: 10000 });
  for (const bad of [{ blinds: RULES.BLINDS.length, act: 15, bots: 1, stack: 1000 }, { blinds: 0, act: 12, bots: 1, stack: 1000 }, { blinds: 0, act: 15, bots: CARRY.NPC_MAX + 1, stack: 1000 }, { blinds: 0, act: 15, bots: -1, stack: 1000 }, { blinds: 0, act: 15, bots: 1, stack: 2000 }])
    assert.equal(poker.parse({ t: "setup", ...bad }), null);
  assert.deepEqual(poker.parse({ t: "plan", plan: "wait" }), { t: "plan", plan: "wait", chips: 0 });
  assert.deepEqual(poker.parse({ t: "plan", plan: "post", chips: 400 }), { t: "plan", plan: "post", chips: 400 });
  for (const chips of [-5, 1.5, "900", 1e12]) assert.equal(poker.parse({ t: "plan", plan: "post", chips }).chips, 0);
  assert.equal(poker.parse({ t: "plan", plan: "later" }), null);
  assert.equal(poker.parse({ t: "act", a: "shove", h: 1 }), null);
  assert.equal(poker.parse({ t: "act", a: "raise", h: 1, v: 2 }), null, "a raise names its amount");
  assert.equal(poker.parse({ t: "act", a: "fold", h: 1 }), null, "an act names the version it was chosen at");
  assert.deepEqual(poker.parse({ t: "act", a: "raise", n: 40, h: 3, v: 7, extra: "x" }), { t: "act", a: "raise", n: 40, h: 3, v: 7 });
  assert.deepEqual(poker.parse({ t: "act", a: "fold", n: 40, h: 3, v: 7 }), { t: "act", a: "fold", n: 0, h: 3, v: 7 });
  for (const t of ["sit", "stand", "refill", "act"]) assert.equal(poker.bucketOf(t), "poker");
  assert.ok(poker.buckets.poker.rate > 0 && poker.buckets.poker.burst > 0);
});

// ---------- the Worker's side ----------
const SITE = "https://obl.ruleswithoutrulers.com";
const FAR = Math.floor(Date.now() / 1000) + 86400;
const database = (login, id = 123) => {
  const player = { id, login, banned_at: null, created_at: 1, token_hash: "h", expires_at: FAR, last_used_at: FAR };
  return { prepare: (sql) => ({ bind: (...values) => ({ sql, values, first: async () => player, run: async () => ({}) }) }), batch: async () => [] };
};
const CAST = [{ handle: "new-ooga", github_login: "new-ooga", joined_at: "2026-09-01T00:00:00Z", last_commit_at: "2026-10-01T00:00:00Z" }];

test("a signed-out page reaches a table as a watcher, with no identity of its own, limited by its address", async () => {
  const { worker } = routeFixture({ cast: CAST });
  let forwarded = null, limitedBy = null;
  const GAMES = { idFromName: (name) => ({ name }), get: () => ({ fetch: async (request) => { forwarded = request; return new Response("accepted"); } }) };
  const env = { SITE_ORIGIN: SITE, DB: database("visitor"), GAMES, GAME_WATCH_LIMITER: { limit: async ({ key }) => { limitedBy = key; return { success: true }; } },
    GAME_LIMITER: { limit: async () => assert.fail("a watcher never spends the players' limiter") } };
  const forged = { origin: SITE, upgrade: "websocket", "x-player-id": "999", "x-player-login": "victim", "x-player-contributor": "1", "x-game-name": "poker:table-2:v1", "cf-connecting-ip": "203.0.113.9" };
  assert.equal((await worker.fetch(new Request(`${SITE}/game/poker/table-1`, { headers: forged }), env)).status, 200);
  assert.equal(forwarded.headers.get("x-game-name"), TABLE);
  assert.equal(forwarded.headers.get("x-game-watcher"), "1");
  for (const k of ["x-player-id", "x-player-login", "x-player-contributor"]) assert.equal(forwarded.headers.get(k), null, k);
  assert.equal(limitedBy, "ip:203.0.113.9");
  forwarded = null;
  assert.equal((await worker.fetch(new Request(`${SITE}/game/ghost-hunt/arena`, { headers: forged }), env)).status, 401, "other games still need a sign-in");
  assert.equal(forwarded, null);
});

test("the lobby reads every table's public summary once, then serves it from the cache", async () => {
  const cached = new Map(), asked = [];
  const cache = { match: async (k) => cached.get(k.url)?.clone() || undefined, put: async (k, r) => { cached.set(k.url, r); } };
  const GAMES = { idFromName: (name) => ({ name }), get: (id) => ({ summary: async (name) => { asked.push(name); assert.equal(name, id.name); return { table: VENUES.indexOf(name.split(":")[1]) }; } }) };
  const handle = createGameSummaries(() => cache), waits = [], ctx = { waitUntil: (p) => waits.push(p) };
  const read = (path = "/api/games/poker") => handle(new Request(SITE + path), { GAMES }, new URL(SITE + path), ctx);
  const first = await read();
  await Promise.all(waits);
  assert.equal(first.status, 200);
  assert.match(first.headers.get("cache-control"), /public, max-age=\d+/);
  const body = await first.json();
  assert.deepEqual(Object.keys(body.venues), VENUES);
  assert.equal(body.venues["table-2"].table, 1);
  assert.equal(asked.length, TABLE_COUNT);
  assert.equal((await read()).status, 200);
  assert.equal(asked.length, TABLE_COUNT, "the second read came from the cache");
  assert.equal((await read("/api/games/ghost-hunt")).status, 404, "only a kind with a lobby");
  assert.equal((await read("/api/games/poker?x=1")).status, 404);
  // A table's own summary holds no card in anyone's hand.
  const g = create(1.7e12, {}, TABLE);
  g.join({ id: 1, login: "p1", display: "One" }, 1.7e12);
  g.message({ id: 1 }, { t: "sit" }, 1.7e12);
  g.message({ id: 1 }, keepRules(g.stateFor({ id: 1 }).setup), 1.7e12);
  g.step(1.7e12 + FIRST_DEAL_MS);
  const summary = g.summary(1.7e12);
  assert.ok(summary.hand === 1 && summary.seats.every((s) => !s || !("cards" in s)));
});

test("deleting an account reaches every table that keeps chips", async () => {
  const forgotten = [];
  const GAMES = { idFromName: (name) => ({ name }), get: (id) => ({ forgetAccount: async (name, who) => { assert.equal(name, id.name); forgotten.push([name, who]); return true; } }) };
  assert.equal(await forgetGameAccounts({ GAMES }, 123), poker.venues.length + blackjack.venues.length + blackjack.retiredVenues.length + rescue.venues.length + slots.venues.length);
  assert.deepEqual(forgotten.map(([name]) => name), [...poker.venues.map(v => gameName("poker", v)), ...blackjack.venues.map(v => gameName("blackjack", v)), "blackjack:hr-b3:v1", "blackjack:hr-b4:v1", gameName(rescue.id, "dsb"), gameName(slots.id, "aquarium")]);
  assert.ok(forgotten.every(([, who]) => who === 123));
  const { worker } = routeFixture({ cast: CAST });
  forgotten.length = 0;
  const response = await worker.fetch(new Request(`${SITE}/api/me`, { method: "DELETE", headers: { origin: SITE, cookie: "__Host-obl_session=held" } }), { SITE_ORIGIN: SITE, DB: database("new-ooga"), GAMES });
  assert.equal(response.status, 204);
  assert.equal(forgotten.length, poker.venues.length + blackjack.venues.length + blackjack.retiredVenues.length + rescue.venues.length + slots.venues.length, "DELETE /api/me asked every table");
});

// ---------- review findings (#967) ----------
// Runs the table until `until(state)` holds for the page's latest state, its seat calling or checking meanwhile unless
// `until` holds first. Returns that state.
const playUntil = (h, ws, until, ms = 10 * 60000) => {
  let hit = null;
  const play = autoplay(h, [ws]);
  h.run(ms, () => {
    const s = last(ws);
    if (s && until(s)) { hit = s; return true; }
    play();
    if (until(last(ws))) { hit = last(ws); return true; }
  });
  return hit;
};
const myTurn = (s) => s.you && s.you.seat >= 0 && s.game.turn === s.you.seat && !!s.game.legal;

test("a repeated or late act is refused once the table has moved on, even when its seat holds the next turn in the same hand", async () => {
  // NPCs check or call (every draw answers 99), so the same hand comes round to the player again on a later street.
  globalThis.crypto.getRandomValues = (a) => { a[0] = 99; return a; };
  try {
    const g = create(1.7e12, {}, TABLE), p = { id: 1, login: "p1", display: "One" };
    let now = 1.7e12;
    g.join(p, now);
    g.message(p, { t: "sit", seat: 3 }, now);
    chooseG(g, [p], now);
    const until = (test) => { for (let guard = 0; guard < 2000 && !test(g.stateFor(p)); guard++) { now += 250; g.step(now); } return g.stateFor(p); };
    const first = until(myTurn);
    const tap = { t: "act", a: first.game.legal.check ? "check" : "call", h: first.game.hand, v: first.game.version };
    assert.equal(g.message(p, tap, now), true);
    const street = first.game.phase;
    const again = until((s) => myTurn(s) && s.game.phase !== street);
    assert.equal(again.game.hand, first.game.hand, "the same hand, the player's turn on a later street");
    // The second tap (or the first delivered twice) arrives now: refused, and the page hears so.
    const before = g.debug.rules.version;
    assert.equal(g.message(p, tap, now), true, "the page is answered");
    assert.equal(g.debug.rules.version, before, "nothing played");
    assert.equal(g.stateFor(p).you.ack, tap.v, "the refusal names the version it refused");
    assert.ok(g.stateFor(p).game.legal, "and the turn is still the player's to choose");
    // Chosen at the version now, it plays.
    assert.equal(g.message(p, { ...tap, a: again.game.legal.check ? "check" : "call", v: again.game.version }, now), true);
    assert.notEqual(g.debug.rules.version, before);
  } finally {
    delete globalThis.crypto.getRandomValues;
  }
});

test("a host recreated mid-flop resumes the same hand: the same cards, pot and clocks, and no decision replayed or lost", fixedDraws(async () => {
  const stored = new Map();
  const h = harness({ stored });
  const a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await choose(h, [a]);
  const flop = playUntil(h, a, (s) => s.game.phase === "flop" && myTurn(s));
  assert.ok(flop && flop.game.pot > 0, "the player's turn on the flop, chips in the pot");
  await h.settle();
  const saved = stored.get("game");
  assert.ok(saved && saved.data, "the hand is in storage");
  assert.equal(JSON.stringify(saved).includes("Name1") ? "kept" : "", "kept", "the record is the table's own (it is never sent)");
  // A deploy: a fresh object over the same storage, a moment later, and the page comes back.
  const again = harness({ stored, now: h.clock.now + 2000 });
  const b = (await again.player(1)).ws;
  const back = last(b);
  for (const k of ["hand", "phase", "version", "pot", "turn", "dealer"]) assert.deepEqual(back.game[k], flop.game[k], k);
  assert.deepEqual(back.game.board, flop.game.board, "the same flop");
  assert.deepEqual(back.game.seats[3].cards, flop.game.seats[3].cards, "the same hole cards");
  assert.deepEqual(back.clock, flop.clock, "the turn's clock where it stood");
  assert.equal(back.you.seat, 3);
  assert.ok(flop.game.sequence.length > 0, "the hand's presentation sequence has events");
  assert.deepEqual(back.game.sequence, flop.game.sequence, "the same presentation sequence, so a page following it misses no event");
  // The preflop decisions were taken once: replaying a preflop act is refused.
  const preflop = states(a).find((s) => s.game.hand === flop.game.hand && s.game.phase === "preflop" && myTurn(s));
  await again.send(b, { t: "act", a: "call", h: flop.game.hand, v: preflop.game.version });
  assert.equal(last(b).game.version, flop.game.version, "a stale act replays nothing");
  // And the hand plays on to its end on the new object, its chips all there.
  const chips = totalChips(flop.game);
  const end = playUntil(again, b, (s) => s.game.hand === flop.game.hand && s.game.phase === "showdown");
  assert.ok(end, "the same hand reached its showdown");
  assert.equal(totalChips(end.game), chips, "no chip made or lost across the restart");
}));

test("a hand's settlement is written whole with the table's record, and a failed write leaves the hand to be settled again", fixedDraws(async () => {
  const stored = new Map(), puts = [], failing = { put: false };
  const h = harness({ stored, puts, failing });
  const a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await choose(h, [a]);
  await h.settle();
  const before = stored.get("account:1").stack;
  const river = playUntil(h, a, (s) => s.game.hand === 1 && s.game.phase === "river" && myTurn(s));
  assert.ok(river, "hand 1 at the player's river turn");
  await h.settle();
  const mid = structuredClone(stored.get("game"));
  // Storage fails as the hand settles: nothing of it lands, neither the stacks nor the table's record.
  failing.put = true;
  const end = playUntil(h, a, (s) => s.game.hand === 1 && s.game.phase === "showdown");
  assert.ok(end);
  await h.settle();
  assert.equal(stored.get("account:1").stack, before, "the failed settlement wrote no stack");
  assert.deepEqual(stored.get("game").data.rules.version, mid.data.rules.version, "nor the table past the last write");
  // The runtime resets an object whose confirmed write failed: the next comes up on the last record and settles it.
  failing.put = false;
  puts.length = 0;
  const again = harness({ stored, puts, now: h.clock.now + 1000 });
  const b = (await again.player(1)).ws;
  assert.equal(last(b).game.hand, 1);
  assert.equal(last(b).game.phase, "river", "the hand stands where storage last had it");
  const settled = playUntil(again, b, (s) => s.game.hand === 1 && s.game.phase === "showdown");
  await again.settle();
  assert.equal(stored.get("account:1").stack, settled.game.seats[3].stack, "settled once storage takes it");
  assert.ok(puts.some((keys) => keys.includes("account:1") && keys.includes("game")), "the stack and the table's record in one write");
}));

test("everyone gone mid-hand: the clocks keep their absolute deadlines, an alarm plays the hand out, and nothing moves forward", async () => {
  const h = harness();
  const a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await choose(h, [a]);
  const mine = playUntil(h, a, myTurn);
  assert.ok(mine);
  // Gone for ten seconds, inside the action clock: back, the deadlines are where they were.
  h.host.webSocketClose(a, 1000, "", true);
  assert.ok(h.alarm.at !== null && h.alarm.at <= mine.clock.actionAt, "an alarm for the turn's deadline");
  h.clock.now += 10000;
  let b = (await h.player(1)).ws;
  assert.deepEqual(last(b).clock, mine.clock, "neither the action clock nor the bank moved forward");
  // Gone for two minutes: the alarm checks or folds for them as the clock runs out, the NPCs act, and the hand ends.
  h.host.webSocketClose(b, 1000, "", true);
  await h.alarms(100000);
  b = (await h.player(1)).ws;
  const s = last(b);
  assert.ok(s.game.hand > mine.game.hand || s.game.phase === "showdown", "the hand played out while nobody was there");
  assert.ok(["Check", "Fold"].includes(s.game.seats[3].lastAction) || s.game.phase === "showdown", "the player's clock checked or folded");
  assert.ok(!s.clock || s.clock.startAt <= h.clock.now, "no clock pushed into the future");
});

test("a table someone opened stays as they left it, asleep while nobody watches, while anyone is in the Ember Den, and resets once nobody is", async () => {
  const den = { on: true }, h = harness({ den });
  const a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await choose(h, [a]);
  const opened = last(a);
  assert.deepEqual([opened.setup.kept, opened.setup.hosted], [true, true], "opened, the table is kept");
  // The player goes off to another table: nobody follows this one. Their own hand plays out on its clocks, and then the
  // table sleeps (every alarm it played NPC hands on was a billed wake), woken only to ask after the Ember Den.
  h.host.webSocketClose(a, 1000, "", true);
  await h.alarms(10 * 60000);
  const b = (await h.player(1)).ws, back = last(b);
  assert.ok(back.game.hand <= opened.game.hand + 1, `no hands dealt while nobody watched (${opened.game.hand} to ${back.game.hand})`);
  assert.equal(back.you.seat, -1, "the player stood while away, their chips paid back");
  assert.deepEqual([back.setup.kept, back.setup.hosted, back.setup.blinds, back.setup.bots], [true, true, opened.setup.blinds, opened.setup.bots], "the table as they made it");
  h.host.webSocketClose(b, 1000, "", true);
  Object.assign(h.host.env, { ENVIRONMENT: "staging", DESTINATION_ADMISSION: "1", DESTINATION_CASINO: "1" });
  const queried = new Set(), lookup = h.host.env.ROOM.getByName;
  h.host.env.ROOM.getByName = name => { queried.add(name); return lookup(name); };
  den.on = false;
  den.downstairs = true;
  await h.alarms(10 * 60000);
  assert.deepEqual(queried, new Set(["emberden-casino", "emberden-aquarium"]));
  const gallery = (await h.player(1)).ws;
  assert.equal(last(gallery).setup.kept, true, "the last visitor went downstairs");
  h.host.webSocketClose(gallery, 1000, "", true);
  // Nobody left in either room: the next check resets the table.
  den.downstairs = false;
  await h.alarms(10 * 60000);
  const c = (await h.player(1)).ws, reset = last(c);
  assert.deepEqual([reset.setup.kept, reset.setup.hosted, reset.setup.bots], [false, false, -1], "reset once nobody was in the Ember Den");
  assert.equal(h.alarm.at, null, "and nothing left to wake for");
});

test("watchers and the lobby see seat labels, never a signed-in player's name or account id", async () => {
  const h = harness();
  const a = (await h.player(1)).ws, b = (await h.player(2)).ws, w = (await h.watcher()).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await h.send(b, { t: "sit", seat: 6 });
  await choose(h, [a, b]);
  playUntil(h, a, (s) => s.game.phase === "showdown", 3 * 60000);
  const leaks = (text) => /Name[12]|\bu[12]\b|"p[12]"/.test(text);
  for (const msg of w.sent) assert.ok(!leaks(JSON.stringify(msg)), `a watcher heard no name or id: ${JSON.stringify(msg).slice(0, 120)}`);
  const seen = last(w).game.seats;
  assert.equal(seen[3].name, "Player 4");
  assert.equal(seen[3].id, "seat-3");
  const summary = JSON.stringify(await h.host.summary(TABLE));
  assert.ok(!leaks(summary), "nor does the lobby");
  // A signed-in page sees the names, and only its own account id.
  const theirs = last(b).game.seats;
  assert.equal(theirs[3].name, "Name1");
  assert.equal(theirs[3].id, "seat-3");
  assert.equal(theirs[6].id, "u2");
  assert.ok(last(b).game.history.some((line) => line.includes("Name1")), "the history names them too");
});

// A table played directly, one person in seat 3 among table 1's NPCs, every draw 99 (the NPCs check or call): stepped to
// the person's turn on `phase`.
const atTurn = (phase) => {
  const t = { g: create(1.7e12, {}, TABLE), p: { id: 1, login: "p1", display: "One" }, now: 1.7e12 };
  t.state = () => t.g.stateFor(t.p);
  t.g.join(t.p, t.now);
  t.g.message(t.p, { t: "sit", seat: 3 }, t.now);
  chooseG(t.g, [t.p], t.now);
  for (let guard = 0; guard < 4000; guard++) {
    const s = t.state();
    if (myTurn(s)) {
      if (s.game.phase === phase) return t;
      t.g.message(t.p, { t: "act", a: s.game.legal.check ? "check" : "call", h: s.game.hand, v: s.game.version }, t.now);
    }
    t.now += 250;
    t.g.step(t.now);
  }
  throw new Error(`no turn on the ${phase}`);
};
// The alarm's part: wakes the game as each moment comes due, `late` ms after it, until `until()` or nothing is due.
const wakes = (g, now, late = 0, until = () => !g.debug.rules.playing) => {
  for (let at = g.wakeAt(now), guard = 0; at && guard < 500 && !until(); at = g.wakeAt(now), guard++) { now = Math.max(now, at) + late; g.step(now); }
  return now;
};
const restarted = (data, at) => { const g = create(at, {}, TABLE); g.restore(JSON.parse(JSON.stringify(data)), at); return g; };

test("a return after a hand played out unwatched for 90 s deals HAND_GAP_MS later, not the hand's length later", fixedDraws(() => {
  const t = atTurn("flop"), left = t.now;
  t.g.leave(t.p, left);
  const end = wakes(t.g, left, 12000);
  assert.ok(end - left >= 90000, `the hand took ${end - left} ms to finish`);
  assert.equal(t.state().game.phase, "showdown");
  for (const away of [0, 5000, 600000]) {
    const g = restarted(t.g.save(), end);
    g.join(t.p, end + away);
    assert.equal(g.stateFor(t.p).nextHandAt, end + away + HAND_GAP_MS, `back ${away} ms after its end`);
  }
  t.g.join(t.p, end + 1000);
  assert.equal(t.state().nextHandAt, end + 1000 + HAND_GAP_MS, "and on the object that never slept");
  t.g.step(end + 999 + HAND_GAP_MS);
  assert.equal(t.state().game.hand, 1);
  t.g.step(end + 1000 + HAND_GAP_MS);
  assert.equal(t.state().game.hand, 2, "dealt then");
}));

test("a return to a restored table deals HAND_GAP_MS later, whether it was restarted with its pages there or after they left", fixedDraws(() => {
  for (const leaves of [false, true]) {
    const t = atTurn("flop");
    if (leaves) t.g.leave(t.p, t.now);
    const g = restarted(t.g.save(), t.now + 2000), end = wakes(g, t.now + 2000, 12000);
    assert.ok(end - t.now >= 90000);
    g.join(t.p, end + 4000);
    assert.equal(g.stateFor(t.p).game.phase, "showdown");
    assert.equal(g.stateFor(t.p).nextHandAt, end + 4000 + HAND_GAP_MS, leaves ? "left, then restarted" : "restarted with a page there");
  }
}));

test("an NPC-only remainder after the seat folds on its clock keeps its deadlines, and one that slept moves on only by its sleep", fixedDraws(() => {
  const t = atTurn("preflop"), left = t.now;
  t.g.leave(t.p, left); t.g.den(false, left);
  const folded = () => t.g.debug.rules.snapshot(null).seats[3].folded;
  let now = wakes(t.g, left, 0, folded);
  assert.ok(folded() && t.g.debug.rules.playing, "folded by the clock, the NPCs play on");
  const before = t.g.stateFor(null).clock;
  // Back mid-remainder (this object's, or a restored one's): the NPC's clock is where it was.
  for (const g of [restarted(t.g.save(), now + 500), t.g]) {
    g.join(t.p, now + 800);
    assert.deepEqual(g.stateFor(t.p).clock, before);
  }
  t.g.leave(t.p, now + 900); t.g.den(false, now + 900);
  now = wakes(t.g, now + 900, 9000);
  t.g.join(t.p, now + 2000);
  assert.equal(t.state().nextHandAt, now + 2000 + HAND_GAP_MS, "and the next deal is the gap after the return");
  // A hand nobody seated is dealt into sleeps: it wakes with what its clock had left when it went to sleep, restored too.
  const u = atTurn("preflop"), data = u.g.save();
  Object.assign(data.rules.seats[3], { inHand: false, folded: false, cards: [], stack: 0 });
  Object.assign(data, { pausedAt: u.now });
  const g = restarted(data, u.now + 30000);
  assert.equal(g.wakeAt(u.now + 30000), u.now + 30000 + EMPTY_MS, "nothing due while it sleeps but the seat's release");
  g.join(u.p, u.now + 50000);
  const c = g.stateFor(u.p).clock, was = u.state().clock;
  assert.deepEqual([c.startAt, c.actionAt], [was.startAt + 50000, was.actionAt + 50000]);
}));

// ---------- presentation timing (#955, #962) ----------
test("a decision's clock opens once its deal or street is on the felt, at the page's own timings, and gets its whole ACTION_MS", fixedDraws(() => {
  const t = atTurn("flop"), s = t.state(), ev = s.play;
  assert.ok(ev.every((e, i) => e[0] === 1 && e[1] === i), "each event's id is its hand and its place in it");
  const holes = ev.filter((e) => e[2] === PLAY.HOLE), dealt = s.game.seats.filter((x) => x && x.inHand).length;
  assert.equal(holes.length, 2 * dealt);
  holes.forEach((e, i) => assert.equal(e[5] - holes[0][5], i * CARD_MS[PLAY.HOLE], "0.24 s a hole card"));
  assert.deepEqual([CARD_MS[PLAY.HOLE], CARD_MS[PLAY.BURN], CARD_MS[PLAY.BOARD]], [240, 340, 280], "poker-deal.js's beats");
  const flop = ev.filter((e) => e[2] === PLAY.BURN || e[2] === PLAY.BOARD);
  assert.deepEqual(flop.map((e) => e[2]), [PLAY.BURN, PLAY.BOARD, PLAY.BOARD, PLAY.BOARD]);
  assert.deepEqual(flop.slice(1).map((e) => e[3]), [0, 1, 2]);
  // Every turn from a fresh table: open no sooner than the cards before it are down, whole, and no NPC acts before it.
  const g = create(1.7e12, {}, TABLE), p = t.p;
  let now = 1.7e12, seen = 0, streets = new Set();
  g.join(p, now);
  g.message(p, { t: "sit", seat: 3 }, now);
  chooseG(g, [p], now);
  for (let guard = 0; guard < 4000 && seen < 12; guard++) {
    const version = g.debug.rules.version, opened = g.debug.turn.startAt;
    now += 250;
    g.step(now);
    if (g.debug.rules.version !== version && opened) assert.ok(now >= opened, "nobody's clock played a turn before it opened");
    const st = g.stateFor(p);
    if (!st.clock || g.debug.rules.version === version) continue;
    seen++;
    const last = st.play.filter((e) => e[2] <= PLAY.BOARD).at(-1);
    assert.equal(st.clock.startAt, Math.max(now, last[5] + LAND_MS));
    assert.equal(st.clock.actionAt - st.clock.startAt, ACTION_MS);
    if (st.clock.startAt > now) streets.add(st.game.phase);
    if (st.clock.seat === 3) assert.equal(st.clock.bankAt - st.clock.actionAt, st.you.bank);
  }
  assert.ok(streets.has("preflop") && streets.has("flop"), `clocks waited for cards on ${[...streets]}`);
}));

test("a page that joins, reconnects or comes back to a restarted table mid-deal gets the same timeline and deadlines", async () => {
  const stored = new Map(), h = harness({ stored });
  const a = (await h.player(1)).ws, b = (await h.player(2)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await h.send(b, { t: "sit", seat: 6 });
  await choose(h, [a, b]);
  let dealt = null;
  h.run(60000, () => { const s = last(a); if (s.game.hand === 1) { dealt = s; return true; } });
  // (0.7 s into the hand's first event: a game's draw for the button waits first for the spread deck's gather and shuffle)
  h.clock.now = Math.max(h.clock.now, dealt.play.find((e) => e[0] === 1)[5]) + 700;
  assert.ok(dealt.clock.startAt > h.clock.now, "the deal is still under way");
  const w = (await h.watcher()).ws, again = (await h.player(1)).ws;
  for (const ws of [w, again, b]) {
    assert.deepEqual(last(ws).play, dealt.play, "one timeline for players, a spectator and a page back");
    assert.deepEqual(last(ws).clock, dealt.clock, "the clock neither restarts nor extends");
  }
  const welcomed = w.sent.find((m) => m.t === "state"), now = welcomed.now;
  assert.equal(welcomed.s.play.filter((e) => e[5] <= now && now < e[6]).length, 1, "the late page knows the one event playing now");
  await h.settle();
  const later = harness({ stored, now: h.clock.now + 300 }), back = (await later.player(1)).ws;
  assert.deepEqual(last(back).play, dealt.play, "restored with the hand");
  assert.deepEqual(last(back).clock, dealt.clock);
  // Everyone gone while the cards were still coming down: the absolute deadline holds.
  later.host.webSocketClose(back, 1000, "", true);
  later.clock.now += 400;
  assert.deepEqual(last((await later.player(1)).ws).clock, dealt.clock);
});

test("standing after going all in forfeits the committed chips and opens the chair", fixedDraws(() => {
  const t = atTurn("preflop"), before = t.state(), seat = before.you.seat;
  t.g.message(t.p, { t: "act", a: "raise", n: before.game.legal.max, h: before.game.hand, v: before.game.version }, t.now);
  const all = t.state().game;
  assert.equal(all.seats[seat].stack, 0);
  assert.ok(all.seats[seat].totalBet > 0 && !all.result);
  t.g.message(t.p, { t: "stand", h: all.hand - 1 }, t.now);
  assert.equal(t.state().you.seat, seat, "a late confirmation cannot fold a new hand");
  t.g.message(t.p, { t: "stand", h: all.hand }, t.now);
  assert.equal(t.state().game.seats[seat], null);
  assert.equal(t.state().game.pot, all.pot);
  for (let i = 0; i < 1600 && !t.state().game.result; i++) t.g.step(t.now += 250);
  const end = t.state().game;
  assert.ok(end.result && end.hand === all.hand);
  assert.equal(end.result.awards[seat], 0);
  assert.equal(end.result.awards.reduce((a, b) => a + b, 0), end.lastPot);
  assert.ok(end.lastPot >= all.pot);
}));

test("an all-in runout, its showdown, collect and shuffle are one ordered timeline every page shares, and the next deal queues behind it", fixedDraws(() => {
  const t = atTurn("preflop"), w = { id: -1, watcher: true }, all = t.state();
  t.g.join(w, t.now);
  // Everyone left calls the all in: one decision deals the whole board.
  t.g.message(t.p, { t: "act", a: "raise", n: all.game.legal.max, h: 1, v: all.game.version }, t.now);
  for (let guard = 0; guard < 600 && t.state().game.phase !== "showdown"; guard++) { t.now += 250; t.g.step(t.now); }
  const ended = t.now, s = t.state(), ev = s.play, tail = ev.slice(ev.findIndex((e) => e[2] === PLAY.REVEAL));
  const { BURN, BOARD, REVEAL, RESULT, COLLECT, SHUFFLE } = PLAY, live = s.game.seats.filter((x) => x && x.inHand && !x.folded).length;
  // Betting over, the hands are turned up first, then the board is run out.
  assert.deepEqual(tail.map((e) => e[2]), [...Array(live).fill(REVEAL), BURN, BOARD, BOARD, BOARD, BURN, BOARD, BURN, BOARD, RESULT, COLLECT, SHUFFLE]);
  assert.ok(ev.every((e, i) => !i || e[5] >= ev[i - 1][6]), "in order, none overlapping");
  assert.deepEqual(t.g.stateFor(w).play, ev, "the spectator's is the same");
  assert.equal(tail.at(-1)[6] - tail.at(-1)[5], 4530, "two 900 ms riffles with bridges, cut and return");
  // The dealer waits before the turn and the river and, half as long, before the result: it starts that much after the
  // runout's eight cards' own beats, and the next hand waits that much longer than the gap.
  const waits = 2.5 * globalThis.BL.pokerRules.DEAL.RUNOUT * 1000, cards = 3 * CARD_MS[BURN] + 5 * CARD_MS[BOARD];
  assert.equal(tail.find((e) => e[2] === RESULT)[5] - tail.find((e) => e[2] === BURN)[5], cards + waits, "the runout's streets each get their wait");
  t.g.step(ended + HAND_GAP_MS);
  assert.equal(t.state().game.hand, 1, "the gap alone would deal before the result is shown");
  // The deal is announced at the gap past those waits; its cards, and so its first clock, wait for the shuffle.
  t.g.step(ended + HAND_GAP_MS + waits);
  const next = t.state();
  assert.equal(next.game.hand, 2);
  const holes = next.play.filter((e) => e[0] === 2 && e[2] === PLAY.HOLE), shuffle = next.play.find((e) => e[0] === 1 && e[2] === SHUFFLE);
  assert.ok(shuffle, "the hand still clearing stays in the timeline");
  assert.equal(holes[0][5], shuffle[6]);
  assert.equal(next.clock.startAt, holes.at(-1)[5] + LAND_MS);
}));

// ---------- storage failures ----------
test("a durable write storage refuses is surfaced: the object resets, the alarm fails to be tried again, a deletion is not confirmed", async () => {
  // The NPCs check or call, so the hand is still under way when the player's clock folds them.
  const undo = callingNpcs();
  try {
    const stored = new Map(), puts = [], failing = { put: false }, h = harness({ stored, puts, failing });
    const a = (await h.player(1)).ws;
    await h.send(a, { t: "sit", seat: 3 });
    await choose(h, [a]);
    assert.ok(playUntil(h, a, myTurn));
    await h.settle();
    assert.equal(h.aborts.length, 0);
    h.host.webSocketClose(a, 1000, "", true);
    await h.settle();
    const before = structuredClone(stored.get("game"));
    failing.put = true;
    h.clock.now = h.alarm.at;
    await assert.rejects(() => h.host.alarm(), /not saved/);
    assert.ok(h.aborts.length > 0, "the object was reset to its last record");
    assert.deepEqual(stored.get("game"), before);
    assert.equal(await h.host.forgetAccount(TABLE, 1), false, "a deletion storage did not take is asked again");
  } finally {
    undo();
  }
});

test("a table record kept before the presentation sequence loads with an empty one", () => {
  const rules = RULES.create();
  for (let i = 0; i < 3; i++) rules.join(`u${i}`, `Name${i}`, i * 2);
  rules.start();
  const old = rules.dump();
  assert.ok(old.sequence.length > 0, "a dealt hand's record carries its sequence");
  delete old.sequence;
  const again = RULES.create();
  again.load(old);
  assert.deepEqual(again.snapshot().sequence, [], "an old record reads as a sequence with no events");
});

test("a table the page does not follow comes from its summary with no sequence, so the dealer places what it shows", async () => {
  const venue = { phase: "flop", hand: 4, pot: 60, board: [null, null, null],
    seats: Array.from({ length: 9 }, (_, k) => k === 2 || k === 5 ? { name: `Player ${k + 1}`, bot: false, stack: 970, roundBet: 0, totalBet: 30, inHand: true, folded: false } : null) };
  const window = { BL: { pokerRules: RULES, pokerCarry: CARRY, net: { state: { games: ["poker"], me: { id: 7 } } },
    gameNet: { open: () => ({ id: 0, state: "live", send: () => true, close() {} }) } } };
  runInNewContext(readFileSync(new URL("../../src/js/poker-live.js", import.meta.url), "utf8"), {
    window, URLSearchParams, setInterval, clearInterval, location: { search: "" },
    fetch: async () => ({ ok: true, json: async () => ({ venues: { "table-2": venue } }) }),
  });
  let changes = 0;
  const live = window.BL.pokerLive.create(() => changes++, () => {});
  try {
    await live.connect(0);
    await new Promise((r) => setImmediate(r));
    const shown = live.tables[1].snapshot();
    assert.equal(shown.phase, "flop", "the summary was read");
    assert.equal(shown.seats[2].cards.length, 2, "its hands in play, face down");
    assert.equal(shown.seats[2].totalBet + shown.seats[5].totalBet, 60, "its bets, which the chips draw the pot from");
    assert.equal("sequence" in shown, false, "no empty sequence for the dealer to play");
  } finally { live.dispose(); }
});

test("an account's kept chips are seated whole: computer opponents cash out to make room, and a seat they still would not fit is refused", () => {
  const MAX = RULES.TABLE_MAX, BUY = RULES.BUY_IN;
  const t = RULES.create();
  t.join("b0", "Bot 1", true, 0, undefined, MAX / 2);
  t.join("u1", "One", false, 1, undefined, MAX / 4);
  t.join("u2", "Two", false, 2, undefined, MAX / 2 - MAX / 4 - BUY);
  t.join("u3", "Three", false, 3, undefined, MAX / 4 + BUY);
  const seats = t.snapshot(null).seats;
  assert.equal(seats[3].stack, MAX / 4 + BUY, "the kept stack whole, not cut to the room left");
  assert.equal(seats[0].stack, BUY, "the computer opponent cashed out to a buy-in to make that room");
  const total = seats.reduce((n, s) => n + (s ? s.stack : 0), 0);
  assert.ok(total <= MAX, "the table's total stays within TABLE_MAX");
  assert.throws(() => t.join("u4", "Four", false, 4, undefined, MAX / 2), /No room/, "chips that cannot fit are refused, never cut");
  assert.equal(t.snapshot(null).seats[4], null, "and the seat stays empty");
  assert.equal(t.snapshot(null).seats[1].stack, MAX / 4, "no player's chips moved");
});

test("a table of NPCs alone deals nothing; the first person sits and hosts at once, and the first hand deals level on the rules they choose", () => {
  const g = create(1.7e12, {}, TABLE, rich(1, 2, 3)), rules = g.debug.rules;
  const p1 = { id: 1, login: "p1", display: "One" };
  let now = 1.7e12;
  g.join(p1, now);
  now += FIRST_DEAL_MS + HAND_GAP_MS; g.step(now);
  assert.equal(rules.playing, false, "the NPCs alone are played by each page, never here");
  const bots = rules.snapshot(null).seats.map((s, k) => s && s.bot ? k : -1).filter((k) => k >= 0);
  const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((k) => !rules.snapshot(null).seats[k]);
  assert.equal(g.message(p1, { t: "sit", seat: free }, now), true);
  assert.equal(g.stateFor(p1).you.seat, free, "the person sits at once");
  assert.equal(g.stateFor(p1).you.host, true);
  assert.equal(g.stateFor(p1).setup.awaiting, true);
  for (const k of bots) assert.equal(rules.snapshot(null).seats[k].stack, RULES.BUY_IN, "every NPC refunded to its buy-in");
  now += HAND_GAP_MS * 2; g.step(now);
  assert.equal(rules.playing, false, "nothing is dealt while the host chooses");
  assert.equal(g.message(p1, { t: "setup", blinds: 1, act: 30, bots: 4, stack: 2500 }, now), true);
  assert.equal(rules.playing, true, "the first hand deals at once on the rules chosen");
  const seats = rules.snapshot(null).seats.filter(Boolean);
  assert.equal(seats.filter((s) => s.bot).length, 4);
  for (const s of seats) assert.equal(s.stack + s.totalBet, 2500, `${s.name} starts with the stack chosen`);
  assert.equal(g.stateFor(p1).setup.awaiting, false);
});

test("the first hand deals level even when one seat is topped up after a big stack is racked: every cut comes before every top-up", () => {
  const g = create(1.7e12, {}, TABLE, rich(1, 2, 3)), rules = g.debug.rules;
  const p1 = { id: 1, login: "p1", display: "One" }, p2 = { id: 2, login: "p2", display: "Two" };
  let now = 1.7e12;
  g.join(p1, now); g.join(p2, now); now += FIRST_DEAL_MS; g.step(now);
  const open = () => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((k) => !rules.snapshot(null).seats[k]);
  g.message(p1, { t: "sit", seat: open()[open().length - 1] }, now);
  g.message(p2, { t: "sit", seat: open()[0] }, now);
  // An NPC has won a big stack; everyone else sits on the buy-in.
  const d = rules.dump(), host = g.stateFor(p1).you.seat, npc = d.seats.findIndex((x) => x && x.bot);
  assert.ok(g.stateFor(p2).you.seat >= 0 && host >= 0, "both people sit during the wait");
  d.seats[npc].stack = 16000; rules.load(d);
  assert.equal(g.message(p1, { t: "setup", blinds: 0, act: 15, bots: 2, stack: 2500 }, now), true);
  assert.equal(rules.playing, true);
  for (const s of rules.snapshot(null).seats.filter(Boolean)) if (s.bot || s.id === "u1") assert.equal(s.stack + s.totalBet, 2500, `${s.name} starts with the stack chosen`);
  assert.equal(rules.snapshot(null).seats.find((s) => s && s.id === "u2").stack + rules.snapshot(null).seats.find((s) => s && s.id === "u2").totalBet, RULES.BUY_IN, "another player keeps the chips they chose");
});

test("a first host's table deals only once they choose; others sit meanwhile, and a host gone AWAY_MS hands the choice on", () => {
  const g = create(1.7e12, {}, TABLE), rules = g.debug.rules;
  const p1 = { id: 1, login: "p1", display: "One" }, p2 = { id: 2, login: "p2", display: "Two" };
  let now = 1.7e12;
  g.join(p1, now); g.join(p2, now); now += FIRST_DEAL_MS; g.step(now);
  const open = () => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((k) => !rules.snapshot(null).seats[k]);
  const first = open()[0];
  g.message(p1, { t: "sit", seat: first }, now);
  g.message(p2, { t: "sit", seat: open()[0] }, now);
  assert.equal(g.stateFor(p2).you.host, false);
  assert.equal(g.stateFor(p2).setup.awaiting, true);
  assert.equal(g.stateFor(p2).setup.hostSeat, first, "the others see whose rules the table waits on");
  now += 10 * 60000; g.step(now);
  assert.equal(rules.playing, false, "never dealt on the rules as they stand");
  g.leave(p1, now);
  now += AWAY_MS - 1; g.step(now);
  assert.equal(g.stateFor(p2).you.host, false);
  now += 1; g.step(now);
  assert.equal(rules.snapshot(null).seats[first], null, "the host gone stands, their chair left empty");
  assert.equal(g.stateFor(p2).you.host, true, "the person seated longest chooses now");
  assert.equal(g.stateFor(p2).setup.awaiting, true);
  assert.equal(rules.playing, false);
  assert.equal(g.message(p2, keepRules(g.stateFor(p2).setup), now), true);
  assert.equal(rules.playing, true, "dealt as the new host chooses");
});

test("players sitting down at one empty table together: one host sets it up, and nobody else can, however the messages fall", () => {
  const person = (id) => ({ id, login: "p" + id, display: "P" + id }), [a, b, c] = [1, 2, 3].map(person), start = 1.7e12;
  const g = create(start, {}, TABLE), rules = g.debug.rules;
  let now = start;
  const look = (p, seat) => g.message(p, poker.parse({ t: "sit", seat, plan: "look" }), now);
  for (const p of [a, b, c]) g.join(p, now);
  const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((k) => !rules.snapshot(null).seats[k]);
  const hosts = () => [a, b, c].filter((p) => g.stateFor(p).you.host).map((p) => p.id), choice = (blinds) => ({ t: "setup", blinds, act: 15, bots: 2, stack: 1000 });
  // All at once: the first taken hosts, the next for the same chair stays standing, the third sits and waits.
  look(a, free[0]); look(b, free[0]); look(c, free[1]);
  assert.deepEqual([hosts(), g.stateFor(b).you.seat, g.stateFor(c).you.seat], [[1], -1, free[1]]);
  look(b, free[2]);
  // Anyone else's choice is refused.
  assert.equal(g.message(b, choice(3), now), false); assert.equal(g.message(c, choice(2), now), false);
  assert.deepEqual([rules.playing, g.stateFor(a).setup.blinds], [false, 0]);
  // Those waiting may choose their chips meanwhile, which starts nothing.
  g.message(c, { t: "plan", plan: "post", chips: 400 }, now);
  assert.deepEqual([rules.snapshot(null).seats[free[1]].stack, rules.playing], [400, false]);
  // A host who never chooses passes it on after a minute, to whoever has waited longest.
  g.step(now); assert.equal(g.stateFor(a).setup.waiting, true);
  now += 59000; g.step(now); assert.deepEqual(hosts(), [1]);
  now += 1001; g.step(now); assert.deepEqual(hosts(), [3]);
  // The old host's choice, sent as it passed, is refused; the new one's starts the game, and a second press starts no other.
  assert.equal(g.message(a, choice(3), now), false);
  assert.equal(g.message(c, choice(1), now), true);
  assert.deepEqual([rules.playing, rules.snapshot(null).blinds, rules.snapshot(null).hand], [true, [10, 20], 1]);
  g.message(c, choice(1), now); assert.equal(rules.snapshot(null).hand, 1);
  // The host stands just as they would start: the next player is handed the table, still to be set up.
  const t = create(start, {}, TABLE), sit = (p, seat) => t.message(p, poker.parse({ t: "sit", seat, plan: "look" }), start);
  t.join(a, start); t.join(b, start); sit(a, free[0]); sit(b, free[1]);
  t.message(a, { t: "stand" }, start);
  assert.equal(t.message(a, choice(0), start), false);
  assert.deepEqual([t.stateFor(b).you.host, t.stateFor(b).setup.awaiting, t.debug.rules.playing], [true, true, false]);
  t.message(b, choice(0), start); assert.equal(t.debug.rules.playing, true);
});

test("an NPC's chair asked for mid-hand is given once the only person seated stands, and its taker hosts the table as it stands", fixedDraws(() => {
  for (const when of ["between hands", "mid-hand"]) {
    const g = create(1.7e12, {}, TABLE), rules = g.debug.rules;
    const a = { id: 1, login: "a", display: "A" }, b = { id: 2, login: "b", display: "B" };
    let now = 1.7e12;
    g.join(a, now); g.join(b, now);
    const free = () => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((k) => !rules.snapshot(null).seats[k]);
    g.message(a, { t: "sit", seat: free()[0] }, now);
    chooseG(g, [a], now);
    assert.equal(rules.playing, true, `${when}: A's game is dealt`);
    g.message(b, { t: "sit", seat: rules.snapshot(null).seats.findIndex((s) => s && s.bot) }, now);
    assert.equal(g.stateFor(b).you.pending, true, `${when}: B's seat waits for the hand's end`);
    if (when === "mid-hand") { g.message(a, { t: "stand" }, now); assert.equal(g.stateFor(a).you.seat, -1); }
    // If A stays seated, they check or call until the hand ends.
    for (let guard = 0; guard < 400 && rules.playing; guard++) {
      const s = g.stateFor(a).game;
      if (s.legal && when === "between hands") g.message(a, { t: "act", a: s.legal.check ? "check" : "call", h: s.hand, v: s.version }, now);
      now += 500; g.step(now);
    }
    if (when === "between hands") {
      assert.equal(rules.playing, false, "the hand is over");
      g.message(a, { t: "stand" }, now);
      assert.equal(g.stateFor(a).you.seat, -1, "A stands at once between hands");
    }
    now += HAND_GAP_MS + FIRST_DEAL_MS; g.step(now);
    const s = g.stateFor(b);
    assert.ok(s.you.seat >= 0, `${when}: B is seated`);
    assert.equal(s.you.host, true, `${when}: and hosts`);
    // (A opened the table, so it is kept: handed to B as it is, A's rules standing and nothing to choose)
    assert.equal(s.setup.awaiting, false, `${when}: A's rules stand`);
  }
}));

test("the first person to sit hosts the table and sets its rules; alone with no NPCs the dealer waits; a style shows at once", () => {
  const g = create(1.7e12, {}, TABLE, rich(1, 2, 3)), rules = g.debug.rules;
  const p1 = { id: 1, login: "p1", display: "One" }, p2 = { id: 2, login: "p2", display: "Two" };
  let now = 1.7e12;
  g.join(p1, now); g.join(p2, now);
  const npcs = () => rules.snapshot(null).seats.filter((s) => s && s.bot).length, before = npcs();
  assert.ok(before > 0, "a table nobody sits at keeps the practice tables' NPCs");
  g.message(p1, { t: "sit", seat: 2, style: 2 }, now);
  assert.equal(g.stateFor(p1).you.host, true, "the first to sit hosts");
  assert.deepEqual(g.stateFor(p1).setup, { blinds: 0, act: 15, bots: before, stack: 1000, pace: 0, hosted: true, kept: false, awaiting: true, waiting: false, hostSeat: 2 }, "the dealer waits for the first host's rules");
  assert.equal(g.stateFor(p1).game.seats[2].style, 2, "the style chosen as they sit shows on their seat");
  // Only the host sets the rules; theirs apply between hands: blinds, clock and no NPCs at all.
  g.message(p2, { t: "sit", seat: 7 }, now);
  assert.equal(g.stateFor(p2).you.host, false);
  assert.equal(g.message(p2, { t: "setup", blinds: 3, act: 45, bots: 1, stack: 2500 }, now), false, "someone else's rules are refused");
  assert.equal(g.message(p1, { t: "setup", blinds: 3, act: 30, bots: 0, stack: 10000 }, now), true);
  assert.equal(npcs(), 0);
  assert.deepEqual(rules.snapshot(null).blinds, [50, 100]);
  assert.equal(rules.playing, true, "the first hand deals at once: two people heads up");
  assert.equal(rules.snapshot(null).pot, 150, "at the host's blinds");
  assert.equal(g.stateFor(p1).clock.actionAt - g.stateFor(p1).clock.startAt, 30000, "on the host's clock");
  // A style change bumps no version, so no move in flight is voided.
  const v = rules.version;
  assert.equal(g.message(p2, { t: "style", style: 1 }, now), true);
  assert.equal(rules.version, v);
  assert.equal(g.stateFor(p1).game.seats[7].style, 1, "another's style shows to everyone at once");
  // Someone with no chips kept here sits with the host's starting stack.
  const p3 = { id: 3, login: "p3", display: "Three" };
  g.join(p3, now); g.message(p3, { t: "sit", seat: 4 }, now);
  for (let guard = 0; guard < 400 && !rules.snapshot(null).seats[4]; guard++) { now += 1000; g.step(now); }
  const newcomer = rules.snapshot(null).seats[4];
  assert.equal(newcomer.stack + newcomer.totalBet, 10000, "a newcomer sits with the starting stack, 100 big blinds, all on the felt");
  g.message(p3, { t: "stand" }, now);
  // The host stands: the person seated longest hosts. Alone, with no NPCs, the dealer waits for another player.
  g.message(p1, { t: "stand" }, now);
  for (let guard = 0; guard < 400 && rules.playing; guard++) { now += 1000; g.step(now); }
  now += HAND_GAP_MS * 3; g.step(now);
  assert.equal(g.stateFor(p2).you.host, true, "the host passes on");
  assert.equal(rules.playing, false, "nobody to play: no hand is dealt");
  // The last person stands with nobody left in the Ember Den: the table goes back to its defaults and its NPCs.
  g.den(false, now);
  g.message(p2, { t: "stand" }, now);
  assert.deepEqual(g.stateFor(p2).setup, { blinds: 0, act: 15, bots: -1, stack: 1000, pace: 0, hosted: false, kept: false, awaiting: false, waiting: false, hostSeat: -1 });
  assert.deepEqual(rules.snapshot(null).blinds, [5, 10]);
  assert.ok(npcs() > 0);
});

test("a host's rules: a starting stack chosen mid-hand seats the next newcomer whole, and the last host gone leaves the practice tables' own NPCs", fixedDraws(() => {
  const g = create(1.7e12, {}, TABLE, rich(1, 2, 3)), rules = g.debug.rules;
  const person = (id) => ({ id, login: "p" + id, display: "P" + id }), [p1, p2, p3] = [person(1), person(2), person(3)];
  let now = 1.7e12;
  for (const q of [p1, p2, p3]) g.join(q, now);
  const bots = () => rules.snapshot(null).seats.map((s, k) => s && s.bot ? k : -1).filter((k) => k >= 0), own = bots();
  const playOut = () => { for (let guard = 0; guard < 400 && rules.playing; guard++) { now += 1000; g.step(now); } now += HAND_GAP_MS + 1; g.step(now); };
  g.message(p1, { t: "sit", seat: 2 }, now); g.message(p2, { t: "sit", seat: 7 }, now);
  g.message(p1, { t: "setup", blinds: 0, act: 15, bots: 5, stack: 2500 }, now);
  assert.equal(bots().length, 5, "the host's five opponents");
  now += FIRST_DEAL_MS; g.step(now);
  assert.equal(rules.playing, true);
  // Mid-hand the host raises the starting stack; someone asks to sit and is seated at the next deal.
  g.message(p1, { t: "setup", blinds: 0, act: 15, bots: 5, stack: 10000 }, now);
  g.message(p3, { t: "sit", seat: 4 }, now);
  playOut();
  const three = rules.snapshot(null).seats[4];
  assert.ok(three, "seated at the next deal");
  assert.equal(three.stack + three.totalBet, 10000, "the whole starting stack on the felt");
  assert.equal(three.rack, 0, "none of it racked under the old limit");
  // Everyone stands, with nobody left in the Ember Den: the host's opponents go, and the practice tables' own sit at a buy-in.
  g.den(false, now);
  for (const q of [p1, p2, p3]) g.message(q, { t: "stand" }, now);
  playOut();
  assert.equal(g.stateFor(p1).setup.hosted, false);
  assert.deepEqual(bots(), own, "the practice tables' own NPCs, in their own seats");
  for (const k of own) { const s = rules.snapshot(null).seats[k]; assert.equal(s.stack + s.totalBet + s.rack, RULES.BUY_IN, `the NPC in seat ${k} at a buy-in`); }
}));

test("a player who leaves or goes away leaves their chair open: no NPC takes it, whatever count the host asked for", () => {
  for (const gone of ["away", "stands", "deleted"]) {
    const g = create(1.7e12, {}, TABLE), rules = g.debug.rules;
    const person = (id) => ({ id, login: "p" + id, display: "P" + id }), [p1, p2, p3] = [person(1), person(2), person(3)];
    let now = 1.7e12;
    const next = () => { for (let guard = 0; guard < 900 && rules.playing; guard++) { now += 1000; g.step(now); } now += HAND_GAP_MS + 1; g.step(now); };
    for (const p of [p1, p2, p3]) g.join(p, now);
    g.message(p1, { t: "sit", seat: 2 }, now); g.message(p2, { t: "sit", seat: 7 }, now);
    // Every NPC a host may ask for, more than the seven free chairs.
    g.message(p1, { t: "setup", blinds: 0, act: 15, bots: CARRY.NPC_MAX, stack: 2500 }, now);
    assert.equal(g.stateFor(p1).setup.bots, RULES.SEATS - 2, "the count is those seated");
    if (gone === "away") g.leave(p2, now); else if (gone === "stands") g.message(p2, { t: "stand" }, now); else g.forget(2, now);
    now += AWAY_MS; next(); next(); next();
    // (one gone keeps the chair ten minutes first, their page perhaps on its way back)
    if (gone === "away") { assert.equal(rules.snapshot(null).seats[7].state, "sittingOut"); for (const until = now + 10 * 60000; now < until;) next(); }
    assert.equal(rules.snapshot(null).seats[7], null, `${gone}: the chair is open`);
    // The next player takes it at once, mid-hand or not.
    g.message(p3, poker.parse({ t: "sit", seat: 7, plan: "look" }), now);
    assert.equal(g.stateFor(p3).you.seat, 7, gone);
  }
});

test("the host's NPC count holds: fewer than sat there leave before the first deal, and one added or taken away later comes with the next hand", () => {
  for (const want of [0, 1, 2, 3]) {
    const g = create(1.7e12, {}, "poker:table-3"), rules = g.debug.rules, p = { id: 1, login: "p", display: "P" }, q = { id: 2, login: "q", display: "Q" };
    let now = 1.7e12;
    const npcs = () => rules.snapshot(null).seats.filter((s) => s && s.bot).length;
    g.join(p, now); g.join(q, now);
    assert.equal(npcs(), 5, "the table's own");
    g.message(p, poker.parse({ t: "sit", seat: rules.snapshot(null).seats.indexOf(null), plan: "look" }), now);
    g.message(q, { t: "sit", seat: rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now);
    g.message(p, { t: "setup", blinds: 0, act: 15, bots: want, stack: 1000 }, now);
    assert.equal(npcs(), want);
    const next = () => { const h = rules.snapshot(null).hand; for (let i = 0; i < 9000 && rules.snapshot(null).hand === h; i++) { now += 250; g.step(now); } };
    next(); assert.equal(npcs(), want, "and none comes back");
    g.message(p, { t: "setup", ...g.stateFor(p).setup, bots: want + 1 }, now); next(); assert.equal(npcs(), want + 1, "one more");
    g.message(p, { t: "setup", ...g.stateFor(p).setup, bots: want }, now); next(); assert.equal(npcs(), want, "one fewer");
  }
});

test("a table one player has won keeps dealing", () => {
  const MAX = RULES.TABLE_MAX, BUY = RULES.BUY_IN;
  // Every chip won by one player: the NPCs, busted, still refill (the winner racks some) and the table deals on.
  const t = RULES.create({ racks: true });
  t.join("u1", "One", false, 0, undefined, MAX);
  t.join("b1", "Bot 2", true, 1);
  assert.equal(t.snapshot(null).seats[1].stack, BUY, "a computer opponent sitting down gets its buy-in, the winner racking some");
  // The same table after a hand where the winner took every chip: the opponent busted, the winner's all on the felt.
  const d = t.dump();
  d.seats[0].stack = MAX; d.seats[0].rack = 0; d.seats[1].stack = 0;
  t.load(d);
  t.refill("b1");
  const after = t.snapshot(null).seats;
  assert.equal(after[1].stack, BUY, "the computer opponent refills");
  assert.equal(after[0].stack + after[0].rack, MAX, "the winner's chips all still theirs");
  t.start();
  assert.ok(t.playing, "and a hand is dealt");
});

test("a table the page does not follow shows its bets and pot from the summary", fixedDraws(async () => {
  const h = harness();
  const a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await choose(h, [a]);
  const mid = playUntil(h, a, (s) => s.game.phase === "flop" && myTurn(s));
  assert.ok(mid, "a hand under way");
  const seats = (await h.host.summary(TABLE)).seats;
  const bets = seats.reduce((n, x) => n + (x ? x.totalBet : 0), 0);
  assert.equal(bets, mid.game.pot, "the summary's bets add up to the pot");
}));

test("a newcomer at a hosted table that is dealing waits for the big blind when they ask to, and can change their mind", fixedDraws(async () => {
  const h = harness();
  const a = (await h.player(1)).ws, b = (await h.player(2)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await choose(h, [a]);
  const playing = playUntil(h, a, (s) => s.game.hand >= 1 && s.game.phase !== "waiting");
  assert.ok(playing, "a hand under way");
  // (a chair neither this deal's next big blind nor the one after falls to)
  await h.send(b, { t: "sit", seat: 7, plan: "wait" });
  await choose(h, [b]);
  assert.ok(playUntil(h, a, (s) => s.game.hand > playing.game.hand), "the next hand comes");
  const g = last(b).game, seat = g.seats[7];
  assert.ok(seat, "seated at the next hand");
  assert.ok(seat.state === "waitBB" && !seat.inHand, "waiting for the big blind, not dealt in");
  await h.send(b, { t: "plan", plan: "post" });
  assert.equal(last(b).game.seats[7].state, "waitBB", "a change of mind during a hand waits for it to end");
  assert.ok(playUntil(h, a, (s) => s.game.hand > g.hand && s.game.phase !== "waiting"), "the next hand is dealt");
  assert.equal(last(b).game.seats[7].inHand, true, "and the seat, now posting, is dealt into it");
  assert.notEqual(last(b).game.bigBlind, 7, "out of the big blind");
  assert.equal(await h.send(b, { t: "plan", plan: "maybe" }), undefined);
}));

test("a hosted table's page draws the server's clock, never the rules' own, and sends post or wait to the host", async () => {
  const sent = [];
  let state = null;
  const window = { BL: { pokerRules: RULES, pokerCarry: CARRY, net: { state: { games: ["poker"], me: { id: 7 } } },
    gameNet: { open: (kind, venue, opts) => { state = opts.state; return { id: 1, state: "live", serverNow: () => 5000, send: (m) => { sent.push(m); return true; }, close() {} }; } } } };
  runInNewContext(readFileSync(new URL("../../src/js/poker-live.js", import.meta.url), "utf8"), {
    window, URLSearchParams, setInterval, clearInterval, location: { search: "" },
    fetch: async () => ({ ok: true, json: async () => ({ venues: {} }) }),
  });
  // Every signed-in page where the Worker offers poker plays the hosted tables, with no flag; a signed-out one does not.
  window.BL.net.state.me = null;
  assert.equal(window.BL.pokerLive.hosted(), false);
  window.BL.net.state.me = { id: 7 };
  assert.equal(window.BL.pokerLive.hosted(), true);
  const live = window.BL.pokerLive.create(() => {}, () => {});
  try {
    await live.connect(0);
    const game = { ...RULES.create().snapshot(), table: 0, clock: { seat: 0, actEnd: 15, bankEnd: 45, bankLeft: 30 } };
    state({ s: { v: 1, table: 0, game, you: null } });
    assert.equal(live.tables[0].snapshot().clock, null, "the rules' clock, which the host never ticks, is left out");
    // The server's clock stands in its place, in seconds on the server's clock, with the table's own time to act.
    state({ s: { v: 1, table: 0, game, you: null, clock: { seat: 0, startAt: 1000, actionAt: 31000, bankAt: 61000 }, setup: { blinds: 0, act: 30, bots: 0, stack: 1000, hosted: true } } });
    assert.deepEqual({ ...live.tables[0].snapshot().clock }, { seat: 0, actEnd: 31, bankEnd: 61, bankLeft: 30, span: 30 });
    assert.equal(live.now(), 5, "the page reads it on the server's clock, s");
    assert.equal(live.plans, true);
    live.action("seat", { seat: 2, plan: "wait" }); live.action("join", { plan: "post" }); live.action("wait");
    assert.equal(JSON.stringify(sent.slice(-3)), JSON.stringify([{ t: "sit", seat: 2, plan: "wait" }, { t: "sit", plan: "post" }, { t: "plan", plan: "wait" }]));
  } finally { live.dispose(); }
});

test("a post or wait sent during a hand leaves the turn and its clock alone, and is applied before the next deal", async () => {
  const h = harness();
  const a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await choose(h, [a]);
  const turn = playUntil(h, a, (s) => myTurn(s));
  assert.ok(turn, "the player's turn");
  for (const plan of ["wait", "post", "wait"]) await h.send(a, { t: "plan", plan });
  const now = last(a);
  assert.equal(now.game.version, turn.game.version, "the table's version does not move");
  assert.deepEqual(now.clock, turn.clock, "nor does the turn's clock");
  const acted = { t: "act", a: turn.game.legal.check ? "check" : "call", h: turn.game.hand, v: turn.game.version };
  await h.send(a, acted);
  assert.ok(last(a).game.version > turn.game.version, "the act chosen before the change is still taken");
  assert.ok(playUntil(h, a, (s) => s.game.hand > turn.game.hand && s.game.phase !== "waiting"), "the next hand is dealt");
  assert.equal(last(a).game.seats[3].plan, "wait", "with the last choice applied");
});

test("an NPC's chair claimed mid-hand is one player's, shown to all, and theirs the moment the NPC folds or its result has been seen, the NPC playing on untouched", () => {
  for (const end of ["fold", "result"]) {
    const g = create(0, {}, TABLE), rules = g.debug.rules, [host, by, late] = [7, 8, 9].map((id) => ({ id, login: `p${id}`, display: `Name${id}` })), watcher = { id: -1, watcher: true };
    let now = 1000;
    for (const p of [host, by, late, watcher]) g.join(p, now);
    g.message(host, { t: "sit", seat: rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now);
    g.message(host, { t: "setup", ...g.stateFor(host).setup, bots: 4 }, now);
    const before = rules.snapshot(null), seat = [before.bigBlind, before.smallBlind].find((k) => before.seats[k].bot), npc = before.seats[seat], sit = (p) => g.message(p, poker.parse({ t: "sit", seat, plan: "look" }), now);
    assert.ok(rules.playing && npc.inHand && npc.stack > 0);
    // Nobody can send it away: a seat change is a seated player's own.
    assert.equal(g.message(by, poker.parse({ t: "move", seat }), now), false);
    sit(by); sit(late);
    assert.deepEqual([g.stateFor(by).you.pending, g.stateFor(late).you.pending, g.stateFor(by).you.seat], [true, false, -1], "the first to claim it");
    assert.deepEqual([host, late, watcher].map((p) => g.stateFor(p).game.seats[seat].claimed), ["Name8", "Name8", `Player ${seat + 1}`]);
    assert.deepEqual([rules.snapshot(null).seats[seat].stack, rules.snapshot(null).pot, rules.version], [npc.stack, before.pot, before.version], "the NPC plays on");
    // Let go, the next player may claim it.
    g.message(by, { t: "stand" }, now); sit(late);
    assert.equal(g.stateFor(host).game.seats[seat].claimed, "Name9");
    g.message(late, { t: "stand" }, now); sit(by);
    const there = () => g.stateFor(by).you.seat === seat;
    for (let i = 0; i < 4000 && !there() && rules.snapshot(null).hand === before.hand; i++) {
      const s = rules.snapshot(null), x = s.seats[seat];
      if (rules.playing) assert.ok(x && x.bot && !x.folded, "never out of it while its hand plays");
      // (its turn: folded, or checked or called to the end)
      if (s.turn === seat && g.debug.turn.npc) { g.debug.turn.act = end === "fold" ? "fold" : rules.snapshot(x.id).legal.check ? "check" : "call"; g.debug.turn.dueAt = now; }
      else if (s.turn >= 0 && s.seats[s.turn].bot) { const l = rules.snapshot(s.seats[s.turn].id).legal; g.debug.turn.act = l.check ? "check" : "call"; g.debug.turn.dueAt = now; }
      else if (s.turn >= 0) { const l = g.stateFor(host).game; if (l.legal) g.message(host, { t: "act", a: l.legal.check ? "check" : "call", h: l.hand, v: l.version }, now); }
      const playing = rules.playing;
      now += end === "result" && !playing ? g.nextTickIn(now) : 250; g.step(now);
      if (end === "fold" && playing && s.turn === seat) assert.ok(there(), "theirs as it folds");
    }
    assert.ok(there(), end);
    // (played this fast, its result is seen as the next hand is due: the chair changes hands before the cards do)
    const log = rules.snapshot(null).history, took = log.findLastIndex((x) => x.endsWith(`takes seat ${seat + 1}`)), dealt = log.findIndex((x) => x.startsWith(`Hand ${before.hand + 1} `));
    assert.ok(took >= 0 && (dealt < 0 || took < dealt), JSON.stringify(log.slice(-6)));
    assert.deepEqual([g.stateFor(by).you.pending, g.stateFor(by).you.look, rules.snapshot(null).seats[seat].stack, g.stateFor(host).setup.bots], [false, true, 0, 4], "the NPC moved to a free chair with its chips, the table as many NPCs as before");
  }
});
test("the next hand comes 10, 15 or 20 seconds after the last one ends, as the host chose, and the next hand comes now once half the players ask, never before the result is seen", () => {
  for (const pace of [0, 1, 2]) for (const ask of [0, 1, 2, 3]) {
    const g = create(0, {}, TABLE), rules = g.debug.rules, people = [7, 8, 9].map((id) => ({ id, login: `p${id}`, display: `Name${id}` })), idle = { id: 10, login: "p10", display: "Name10" };
    let now = 1000;
    for (const p of people) { g.join(p, now); g.message(p, { t: "sit", seat: -1, plan: "post", style: -1 }, now); }
    // (one only watching from a chair is not asked)
    g.join(idle, now); g.message(idle, poker.parse({ t: "sit", seat: -1, plan: "look" }), now);
    g.message(people[0], poker.parse({ t: "setup", ...g.stateFor(people[0]).setup, bots: 2, pace }), now);
    assert.equal(g.stateFor(people[1]).setup.pace, pace);
    assert.equal(g.message(people[0], { t: "deal" }, now), false, "not in a hand");
    while (rules.playing) g.step(now += 50);
    const ended = now, gap = g.stateFor(people[0]).nextHandAt - ended, hand = rules.snapshot(null).hand, seen = g.stateFor(people[0]).play.find((e) => e[0] === hand && e[2] === globalThis.BL.pokerRules.PLAY.RESULT)[6];
    assert.deepEqual(g.stateFor(people[0]).hurry, { votes: 0, need: 2 });
    assert.equal(g.message(idle, { t: "deal" }, now), false);
    for (let k = 0; k < ask; k++) { assert.equal(g.message(people[k], { t: "deal" }, now), true); assert.equal(g.message(people[k], { t: "deal" }, now), false, "once each"); }
    while (rules.snapshot(null).hand === hand) g.step(now += 50);
    if (ask < 2) { assert.ok(gap >= [10000, 15000, 20000][pace] && now - ended - gap < 100); assert.equal(g.stateFor(people[0]).cut, undefined); }
    else {
      assert.ok(now >= seen && now - seen <= 100, `dealt ${now - seen} ms after the result was seen`);
      assert.equal(g.stateFor(people[0]).cut, true);
      assert.ok(g.stateFor(people[0]).play[0][5] <= now, "its cards start at once");
    }
  }
});

test("a chair seen with its NPC out of the hand, dealt into the next one meanwhile, is claimed, its NPC playing on", () => {
  const g = create(0, {}, TABLE), rules = g.debug.rules, [host, guest] = [7, 8].map((id) => ({ id, login: `p${id}`, display: `Name${id}` }));
  let now = 1000;
  for (const p of [host, guest]) g.join(p, now);
  g.message(host, { t: "sit", seat: -1, plan: "post", style: -1 }, now);
  g.message(host, { t: "setup", ...g.stateFor(host).setup, bots: 6 }, now);
  const s = rules.snapshot(null), seat = s.seats.findIndex((x) => x && x.bot && x.inHand && !x.folded);
  g.message(guest, poker.parse({ t: "sit", seat, plan: "look", h: s.hand - 1 }), now);
  assert.deepEqual([g.stateFor(guest).you.seat, g.stateFor(guest).you.pending, rules.snapshot(null).seats[seat].bot], [-1, true, true]);
});
test("the votes to deal now are counted again as a player stands, sits out or goes", () => {
  for (const how of ["stand", "sitout", "leave"]) {
    const g = create(0, {}, TABLE), rules = g.debug.rules, [a, b, c] = [7, 8, 9].map((id) => ({ id, login: `p${id}`, display: `Name${id}` }));
    let now = 1000;
    for (const p of [a, b, c]) { g.join(p, now); g.message(p, { t: "sit", seat: -1, plan: "post", style: -1 }, now); }
    g.message(a, poker.parse({ t: "setup", ...g.stateFor(a).setup, bots: 3, pace: 2 }), now);
    while (rules.playing) g.step(now += 50);
    const hand = rules.snapshot(null).hand, ended = now, seen = g.stateFor(a).play.find((e) => e[0] === hand && e[2] === RULES.PLAY.RESULT)[6];
    g.message(a, { t: "deal" }, now);
    assert.ok(g.stateFor(a).nextHandAt >= ended + 20000, "one of three is not enough");
    if (how === "leave") g.leave(b, now); else g.message(b, { t: how }, now);
    assert.equal(g.stateFor(a).nextHandAt, Math.max(now, seen), how);
  }
});

test("the first player to sit at a table of NPCs alone takes an NPC's own chair, the NPC moving to a free one, and chooses the rules", () => {
  const g = create(0, {}, TABLE), p = { id: 7, login: "p7", display: "Name7" }, seats = () => g.debug.rules.snapshot(null).seats;
  g.join(p, 1000);
  const was = seats().filter((s) => s && s.bot).length, seat = seats().findIndex((s) => s && s.bot);
  g.message(p, poker.parse({ t: "sit", seat, plan: "look", h: 3 }), 1000);
  const s = g.stateFor(p);
  assert.deepEqual([s.you.seat, s.you.host, s.setup.awaiting, s.setup.bots, seats().filter((x) => x && x.bot).length], [seat, true, true, was, was]);
});

test("a player out of chips has no say in dealing now, nor counts toward it, until they top up", () => {
  const g = create(0, {}, TABLE), rules = g.debug.rules, people = [7, 8].map((id) => ({ id, login: `p${id}`, display: `Name${id}` }));
  let now = 1000;
  for (const p of people) { g.join(p, now); g.message(p, { t: "sit", seat: -1, plan: "post", style: -1 }, now); }
  g.message(people[0], { t: "setup", ...g.stateFor(people[0]).setup, bots: 0 }, now);
  const broke = () => rules.snapshot(null).seats.find((s) => s && s.stack === 0);
  for (let i = 0; i < 4000 && (rules.playing || !broke()); i++) {
    const s = rules.snapshot(null), who = rules.playing ? s.seats[s.turn].id : "", l = who && rules.snapshot(who).legal;
    if (l) rules.act(who, l.canRaise ? "raise" : l.check ? "check" : "call", l.max);
    g.step(now += 250);
  }
  const out = people.find((p) => `u${p.id}` === broke().id), other = people.find((p) => p !== out);
  assert.deepEqual(g.stateFor(other).hurry, { votes: 0, need: 1 });
  assert.equal(g.message(out, { t: "deal" }, now), false);
  g.message(out, { t: "refill" }, now);
  assert.deepEqual([g.stateFor(out).you.stack > 0, g.stateFor(other).hurry.need], [true, 1]);
  assert.equal(g.message(out, { t: "deal" }, now), true);
});

test("chips that come during a hand reach the table as it ends, not at the next deal, so their player has a say in it", () => {
  const g = create(0, {}, TABLE), rules = g.debug.rules, people = [7, 8].map((id) => ({ id, login: `p${id}`, display: `Name${id}` }));
  let now = 1000;
  for (const p of people) { g.join(p, now); g.message(p, { t: "sit", seat: -1, plan: "post", style: -1 }, now); }
  g.message(people[0], { t: "setup", ...g.stateFor(people[0]).setup, bots: 0 }, now);
  assert.equal(rules.playing, true);
  const q = g.debug.people.get(7), chips = () => rules.snapshot(null).seats.reduce((n, s) => n + (s ? s.stack + s.totalBet + s.rack : 0), 0), was = chips();
  q.due = 500;
  while (rules.playing) g.step(now += 250);
  assert.deepEqual([rules.snapshot(null).phase, q.due, chips()], ["showdown", 0, was + 500]);
});

test("a table says at once when a seated player's page goes or comes back, to signed-in pages alone", () => {
  const g = create(0, {}, TABLE), [a, b] = [7, 8].map((id) => ({ id, login: `p${id}`, display: `Name${id}` })), seat = g.debug.rules.snapshot(null).seats.indexOf(null);
  g.join(a, 1000); g.join(b, 1000);
  assert.equal(g.leave(b, 1000), undefined, "nobody seated went");
  g.join(b, 1000);
  g.message(a, poker.parse({ t: "sit", seat, plan: "look" }), 1000);
  const seen = (who) => { const s = g.stateFor(who).game.seats[seat]; return [s.login, s.leaving ? "leaving" : s.gone ? "gone" : ""]; };
  assert.deepEqual(seen(b), ["p7", ""]);
  assert.equal(g.leave(a, 1000), true);
  assert.deepEqual(seen(b), ["p7", "gone"]);
  assert.ok(!/"p7"/.test(JSON.stringify(g.save())), "the table's record keeps no login");
  assert.deepEqual(seen(null), [undefined, ""], "a signed-out watcher hears neither");
  assert.equal(g.join(a, 1000), true);
  assert.deepEqual(seen(b), ["p7", ""]);
  // Standing releases the seat for every watcher, including after disconnect.
  g.message(a, { t: "setup", ...g.stateFor(a).setup, bots: 3 }, 1000);
  g.message(a, { t: "plan", plan: "post" }, 1000);
  for (let now = 1000, i = 0; i < 4000 && !g.stateFor(a).game.seats[seat].inHand; i++) g.step(now += 250);
  g.message(a, { t: "stand" }, 1e7);
  assert.equal(g.stateFor(b).game.seats[seat], null);
  g.leave(a, 1e7);
  assert.equal(g.stateFor(b).game.seats[seat], null);
});

test("a player sits straight down in the chair of an NPC out of the hand, which gets up to sit again elsewhere next hand; one playing its hand keeps its chair until it ends", () => {
  const g = create(0, {}, TABLE), rules = g.debug.rules, [host, guest, late] = [7, 8, 9].map((id) => ({ id, login: `p${id}`, display: `Name${id}` }));
  let now = 1000;
  for (const p of [host, guest, late]) g.join(p, now);
  g.message(host, { t: "sit", seat: rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now);
  g.message(host, { t: "setup", ...g.stateFor(host).setup, bots: 6 }, now);
  const bots = () => rules.snapshot(null).seats.filter((s) => s && s.bot).length, was = bots(), first = rules.snapshot(null).seats[rules.snapshot(null).turn];
  if (!first.bot) rules.act(first.id, "call");
  const out = rules.snapshot(null).turn, hand = rules.snapshot(null).hand;
  rules.act(rules.snapshot(null).seats[out].id, "fold");
  const pot = rules.snapshot(null).pot, active = rules.snapshot(null).seats.findIndex((s) => s && s.bot && s.inHand && !s.folded);
  assert.ok(rules.playing && active >= 0);
  assert.equal(g.message(guest, poker.parse({ t: "sit", seat: out, plan: "look" }), now), true, "told to everyone at once");
  assert.deepEqual([g.stateFor(guest).you.seat, rules.playing, rules.snapshot(null).hand, rules.snapshot(null).pot, bots(), g.stateFor(host).setup.bots], [out, true, hand, pot, was - 1, was]);
  g.message(late, poker.parse({ t: "sit", seat: active, plan: "look" }), now);
  assert.deepEqual([g.stateFor(late).you.seat, g.stateFor(late).you.pending, bots()], [-1, true, was - 1]);
});

test("an NPC whose chair a player took is not replaced at a table whose host asked for more than the chairs hold, between hands or during one", () => {
  for (const playing of [false, true]) {
    const g = create(0, {}, TABLE), rules = g.debug.rules, people = [7, 8, 9, 10].map((id) => ({ id, login: `p${id}`, display: `Name${id}` }));
    let now = 1000;
    for (const p of people.slice(2)) g.join(p, now);
    for (const p of people.slice(0, 2)) { g.join(p, now); g.message(p, { t: "sit", seat: -1, plan: "post", style: -1 }, now); }
    const npcs = () => rules.snapshot(null).seats.flatMap((s, i) => s && s.bot ? [i] : []);
    g.message(people[0], { t: "setup", ...g.stateFor(people[0]).setup, bots: 8 }, now);
    assert.equal(npcs().length, 7);
    if (!playing) for (let i = 0; i < 4000 && rules.playing; i++) g.step(now += 250);
    assert.equal(rules.playing, playing);
    const [first, second] = npcs();
    for (const [p, seat] of [[people[2], first], [people[3], second]]) g.message(p, poker.parse({ t: "sit", seat, plan: "look" }), now);
    const hand = rules.snapshot(null).hand;
    for (let i = 0; i < 4000 && rules.snapshot(null).hand === hand; i++) g.step(now += 250);
    assert.equal(rules.snapshot(null).hand, hand + 1);
    assert.equal(npcs().length, 5);
    for (const p of people.slice(2)) g.message(p, { t: "stand" }, now);
    for (let i = 0; i < 4000 && rules.snapshot(null).hand === hand + 1; i++) g.step(now += 250);
    assert.ok(npcs().length === 5 && !npcs().includes(first) && !npcs().includes(second), "nor once they have left");
  }
});

test("an NPC whose chair is taken just after a player stands moves to the chair they left, and one taken after the host asks for more keeps the rest coming", () => {
  const g = create(0, {}, TABLE), rules = g.debug.rules, [host, guest, by] = [7, 8, 9].map((id) => ({ id, login: `p${id}`, display: `Name${id}` }));
  let now = 1000;
  g.join(by, now);
  for (const p of [host, guest]) { g.join(p, now); g.message(p, { t: "sit", seat: -1, plan: "post", style: -1 }, now); }
  const npcs = () => rules.snapshot(null).seats.filter((s) => s && s.bot).length, pick = () => g.message(by, poker.parse({ t: "sit", seat: rules.snapshot(null).seats.findIndex((s) => s && s.bot), plan: "look" }), now);
  const next = () => { const hand = rules.snapshot(null).hand; for (let i = 0; i < 4000 && rules.snapshot(null).hand === hand; i++) g.step(now += 250); assert.equal(rules.snapshot(null).hand, hand + 1); };
  const ask = (bots) => g.message(host, { t: "setup", ...g.stateFor(host).setup, bots }, now);
  ask(8);
  // Changing only the clock, or the count there and back, asks for nobody.
  g.message(host, { t: "setup", ...g.stateFor(host).setup, act: 30 }, now); ask(5); ask(8);
  for (let i = 0; i < 4000 && rules.playing; i++) g.step(now += 250);
  assert.equal(npcs(), 7);
  g.message(guest, { t: "stand" }, now);
  pick();
  next();
  assert.equal(npcs(), 7);
  g.message(by, { t: "stand" }, now);
  // During a hand: two more asked for and one picked up is one more in all.
  ask(8);
  pick();
  next();
  assert.equal(npcs(), 7);
});

test("hands with NPCs taken out at any moment always finish, every chip in the pot paid to someone still in it", () => {
  const R = globalThis.BL.pokerRules;
  let gone = 0, shown = 0;
  for (let n = 0; n < 4000; n++) {
    const t = R.create({ racks: true, draw: true });
    for (let k = 0; k < 6; k++) t.join(`s${k}`, `S${k}`, k > 1, k, undefined, 40 + Math.floor(Math.random() * 1200));
    t.start();
    const out = new Set();
    for (let guard = 0; guard < 300 && t.playing; guard++) {
      // (a leaver's chips in the pot stay there and every other chip on the table with them, its stack gone with it; a bet
      // the leaving leaves uncalled goes back to its owner as the betting closes)
      if (Math.random() < 0.12) { const id = `s${2 + Math.floor(Math.random() * 4)}`; if (!out.has(id)) { out.add(id); const on = (x) => x.seats.reduce((n, p) => n + (p ? p.stack : 0), 0) + (t.playing ? x.pot : 0), left = t.snapshot().seats.find((x) => x && x.id === id).stack, before = on(t.snapshot()); t.quit(id); gone++; assert.equal(on(t.snapshot()), before - left); continue; } }
      const s = t.snapshot(), who = s.seats[s.turn], l = t.snapshot(who.id).legal;
      assert.ok(who.inHand && !who.folded && who.stack > 0);
      const dice = Math.random();
      if (l.canRaise && dice < 0.35) t.act(who.id, "raise", dice < 0.2 ? l.max : Math.min(l.max, l.min)); else if (dice < 0.9) t.act(who.id, l.check ? "check" : "call"); else t.act(who.id, "fold");
    }
    const s = t.snapshot();
    assert.equal(s.phase, "showdown");
    assert.equal(s.result.awards.reduce((a, b) => a + b, 0), s.lastPot);
    if (s.result.revealed) shown++;
    for (const id of out) assert.deepEqual([s.seats[Number(id.slice(1))], s.result.awards[Number(id.slice(1))]], [null, 0]);
  }
  assert.ok(gone > 1000 && shown > 500, `${gone} gone, ${shown} shown`);
});

test("sitting down at a game under way: at once, watching, with the turn under way untouched; the chips come with post or wait, and ten minutes of neither lets the chair go", () => {
  const g = create(1.7e12, {}, TABLE), rules = g.debug.rules;
  const a = { id: 1, login: "a", display: "A" }, b = { id: 2, login: "b", display: "B" }, c = { id: 3, login: "c", display: "C" };
  let now = 1.7e12;
  for (const p of [a, b, c]) g.join(p, now);
  const free = () => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((k) => !rules.snapshot(null).seats[k]);
  g.message(a, { t: "sit", seat: free()[0], plan: "post", style: -1 }, now);
  chooseG(g, [a], now);
  for (let guard = 0; guard < 400 && !g.stateFor(a).game.legal; guard++) { now += 250; g.step(now); }
  const turn = g.stateFor(a), chair = free()[0];
  assert.ok(turn.game.legal, "A is on turn");
  // B takes the chair they chose mid-hand; C, a moment later, is not put in another.
  assert.equal(g.message(b, poker.parse({ t: "sit", seat: chair, plan: "look" }), now), true);
  g.message(c, poker.parse({ t: "sit", seat: chair, plan: "look" }), now);
  const seen = g.stateFor(b), mine = seen.game.seats[chair];
  assert.deepEqual([seen.you.seat, seen.you.look, seen.you.pending, mine.stack, mine.inHand, mine.state], [chair, true, false, 0, false, "sittingOut"]);
  assert.deepEqual([g.stateFor(c).you.seat, g.stateFor(c).you.pending], [-1, false]);
  assert.deepEqual(g.stateFor(a).clock, turn.clock, "A's clock stands");
  // A's move, chosen before B sat, still plays; a repeat of it does not.
  const move = { t: "act", a: turn.game.legal.check ? "check" : "call", n: 0, h: turn.game.hand, v: turn.game.version };
  const before = rules.version; g.message(a, move, now);
  assert.notEqual(rules.version, before, "taken");
  const after = rules.version; g.message(a, move, now); assert.equal(rules.version, after, "a repeat is refused");
  const playOn = (hands) => { for (let n = rules.snapshot(null).hand + hands, guard = 0; guard < 9000 && rules.snapshot(null).hand < n; guard++) { now += 250; g.step(now); } };
  playOn(2);
  assert.deepEqual([rules.snapshot(null).seats[chair].inHand, rules.snapshot(null).seats[chair].owe], [false, 0], "never dealt in, nothing owed");
  // Getting chips to post joins at the next deal, mid-hand or not.
  if (!rules.playing) { now += HAND_GAP_MS + FIRST_DEAL_MS; g.step(now); }
  assert.equal(rules.playing, true);
  g.message(b, { t: "plan", plan: "post" }, now);
  const joined = rules.snapshot(null).seats[chair];
  assert.deepEqual([joined.stack, joined.state, joined.plan, g.stateFor(b).you.look], [g.stateFor(b).setup.stack, "waiting", "post", false]);
  playOn(1);
  assert.equal(rules.snapshot(null).seats[chair].inHand, true, "dealt into the next hand");
  // C watches from a chair of their own and never joins: up to ten minutes, then they stand.
  const other = free()[0];
  g.message(c, poker.parse({ t: "sit", seat: other, plan: "look" }), now);
  const sat = now;
  assert.equal(g.stateFor(c).you.releaseAt, sat + 600000);
  while (now < sat + 599000) { now += 1000; g.step(now); }
  assert.equal(g.stateFor(c).you.seat, other, "still watching");
  now = sat + 600001; g.step(now);
  assert.equal(g.stateFor(c).you.seat, -1, "let go, hand or no hand");
  assert.equal(rules.snapshot(null).seats[other], null);
});

test("a table restarted before the database answered pays the last sitting whole, then the new one draws, and a balance not read yet is read", async () => {
  const bank = memoryBank(), p = { id: 1, login: "p1", display: "One" }, q = { id: 2, login: "p2", display: "Two" }, w = { id: 3, login: "p3", display: "Three" }, now = 1.7e12;
  // The database answers only as `settle` runs, as the host's queue would; `down` leaves the work undone.
  const settle = (g) => { for (let jobs = g.jobs(); jobs.length; jobs = g.jobs()) for (const j of jobs) g.ran(j, bank.run(j, now), now); };
  const g = poker.create(now, {}, TABLE), free = () => g.debug.rules.snapshot(null).seats.indexOf(null);
  const sit = (who) => g.message(who, poker.parse({ t: "sit", seat: free(), plan: "look" }), now), take = (who, chips) => g.message(who, poker.parse({ t: "plan", plan: "post", chips }), now);
  for (const who of [p, q, w]) g.join(who, now);
  sit(q); settle(g);
  sit(p); settle(g); take(p, 1000); settle(g);
  const d = g.debug.rules.dump(); d.seats.find((s) => s && s.id === "u1").stack = 1600; g.debug.rules.load(d);
  // Up with 1,600, then down and asking again (twice over), with nothing answered; a third player only sits.
  g.message(p, { t: "stand" }, now); sit(p); take(p, 600); g.message(p, { t: "stand" }, now); sit(p); take(p, 800); sit(w);
  g.jobs();
  const kept = new Map(g.accountWrites()), saved = JSON.parse(JSON.stringify(g.save()));
  assert.deepEqual(kept.get(1).owed.map((x) => x.stack), [1600, 0], "both sittings' debts kept");
  const again = poker.create(now, {}, TABLE);
  again.restore(saved, now);
  for (const who of [p, q, w]) again.join(who, now, kept.get(who.id) ?? null);
  settle(again);
  assert.deepEqual([again.stateFor(p).you.stack, bank.wallets.get(1).chips], [800, 800], "all 1,600 home, then 800 drawn");
  assert.equal(new Map(again.accountWrites()).get(1).owed.length, 0);
  assert.equal(again.stateFor(w).you.chips, 1000, "the balance is read after the restart");
  // The table's own record lost as well: the account's alone pays both in.
  const only = memoryBank(new Map([[1, { chips: 0, play: { [TABLE]: { sid: kept.get(1).owed[0].sid, chips: 1000, op: 1, got: 1000 } } }]])), bare = poker.create(now, {}, TABLE);
  assert.equal(bare.owes(1, kept.get(1)), true);
  for (const j of bare.jobs()) bare.ran(j, only.run(j), now);
  assert.deepEqual([only.wallets.get(1), new Map(bare.accountWrites()).get(1)], [{ chips: 1600, play: {} }, null]);
});

test("a player sitting down while the database is too far behind for another draw is told their chips once it answers", () => {
  const bank = memoryBank(), p = { id: 1, login: "p1", display: "One" }, now = 1.7e12, g = poker.create(now, {}, TABLE);
  g.join(p, now);
  const sit = () => g.message(p, { t: "sit", seat: g.debug.rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now);
  for (let i = 0; i < 6; i++) { sit(); g.message(p, { t: "stand" }, now); }
  sit();
  assert.deepEqual([g.stateFor(p).you.chips, g.stateFor(p).you.buying], [-1, false], "no draw made");
  for (let jobs = g.jobs(); jobs.length; jobs = g.jobs()) for (const j of jobs) g.ran(j, bank.run(j, now), now);
  assert.equal(g.stateFor(p).you.chips, 1000);
  g.message(p, poker.parse({ t: "plan", plan: "post", chips: 500 }), now);
  for (const j of g.jobs()) g.ran(j, bank.run(j, now), now);
  assert.equal(g.stateFor(p).you.stack, 500, "and they can sit with them");
});

test("a newcomer sits with no chips and draws as many as they ask for from their one total; standing pays them back", () => {
  const bank = memoryBank(new Map([[2, { chips: 1730, play: {} }]]));
  const g = create(1.7e12, {}, TABLE, bank), rules = g.debug.rules;
  const a = { id: 1, login: "a", display: "A" }, b = { id: 2, login: "b", display: "B" };
  const now = 1.7e12;
  g.join(a, now); g.join(b, now);
  const free = () => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((k) => !rules.snapshot(null).seats[k]);
  // The first person at a table has no chips until they choose its rules, and takes none for giving up the chair.
  g.message(a, poker.parse({ t: "sit", seat: free()[0], plan: "look" }), now);
  assert.deepEqual([g.stateFor(a).you.host, g.stateFor(a).you.stack, g.stateFor(a).you.chips], [true, 0, 1000]);
  g.message(a, { t: "stand" }, now);
  assert.deepEqual([g.stateFor(a).setup.hosted, bank.wallets.get(1)], [false, { chips: 0, play: {}, free: 0, unlocked: 0 }]);
  g.message(a, poker.parse({ t: "sit", seat: free()[0], plan: "look" }), now);
  chooseG(g, [a], now);
  assert.equal(rules.playing, true);
  const seat = () => rules.snapshot(null).seats[g.stateFor(b).you.seat], look = () => g.message(b, poker.parse({ t: "sit", seat: free()[0], plan: "look" }), now);
  const ask = (chips) => g.message(b, poker.parse({ t: "plan", plan: "wait", chips }), now);
  look();
  assert.deepEqual([seat().stack, g.stateFor(b).you.chips, g.stateFor(b).you.free], [0, 1730, 0], "seated with nothing, the total theirs to draw on");
  ask(600);
  assert.deepEqual([seat().stack, seat().plan, bank.wallets.get(2).chips], [600, "wait", 1130]);
  g.message(b, { t: "stand" }, now);
  assert.deepEqual(bank.wallets.get(2), { chips: 1730, play: {} });
  // Never more than the table's starting stack, nor fewer than its least.
  look(); ask(999999); assert.equal(seat().stack, 1000); g.message(b, { t: "stand" }, now);
  look(); ask(1); assert.equal(seat().stack, 200); g.message(b, { t: "stand" }, now);
  assert.deepEqual(bank.wallets.get(2), { chips: 1730, play: {} });
});

test("free chips only bring a total up to 1,000, however a player asks for them", () => {
  const now = 1.7e12, bank = memoryBank(), tables = ["table-1", "table-2"].map((v) => create(now, {}, `poker:${v}:v1`, bank));
  const p = { id: 1, login: "p", display: "P" }, total = () => { const w = bank.wallets.get(1); return w.chips + Object.values(w.play).reduce((n, x) => n + x.chips, 0); };
  const sit = (g, stack = 1000) => { g.join(p, now); g.message(p, poker.parse({ t: "sit", seat: g.debug.rules.snapshot(null).seats.indexOf(null), plan: "look" }), now); g.message(p, { t: "setup", blinds: 0, act: 15, bots: 3, stack }, now); };
  // Hosting a table of 10,000 stacks gives its host no more than 1,000, and a second table nothing.
  sit(tables[0], 10000); assert.equal(total(), 1000);
  sit(tables[1], 10000); assert.equal(total(), 1000);
  assert.deepEqual([tables[1].stateFor(p).you.stack, tables[1].stateFor(p).you.look], [0, true]);
  // Chips at another table are told apart in the total shown: they are as last drawn there.
  assert.deepEqual([tables[1].stateFor(p).you.rest, tables[1].stateFor(p).you.afar, tables[0].stateFor(p).you.afar], [1000, 1000, 0]);
  // Standing and sitting again, over and over, and topping up make none either.
  for (const g of tables) g.message(p, { t: "stand" }, now);
  assert.equal(total(), 1000);
  for (let i = 0; i < 5; i++) { sit(tables[1]); g2(tables[1]); }
  function g2(g) { g.message(p, { t: "refill" }, now); g.message(p, { t: "plan", plan: "post", chips: 1000 }, now); g.message(p, { t: "stand" }, now); for (let at = now, n = 0; n < 900 && g.stateFor(p).you.seat >= 0; n++) g.step(at += 1000); assert.ok(total() <= 1000); }
  // A draw asked for twice (a table that restarted) gives its chips once, and one paid back twice is paid once.
  const b = memoryBank(new Map([[3, { chips: 5000, play: {} }]])), w = b.wallets.get(3), op = { id: 3, venue: "t", sid: "s", op: 1, hold: 0 };
  assert.deepEqual([b.run({ ...op, t: "buy", want: 800 }).got, b.run({ ...op, t: "buy", want: 800 }).got, w.chips], [800, 800, 4200]);
  b.run({ ...op, t: "cash", stack: 700 }); b.run({ ...op, t: "cash", stack: 700 });
  assert.deepEqual(w, { chips: 4900, play: {} });
  // Nor does a table that never heard of a draw lose it.
  b.run({ ...op, t: "buy", sid: "s2", want: 900 }); b.run({ ...op, t: "cash", sid: "s2", op: 0, stack: 0 });
  assert.equal(w.chips, 4900);
  // Short of 1,000 with none at a table, the rest is free.
  const poor = memoryBank(new Map([[4, { chips: 300, play: {} }]]));
  assert.deepEqual([poor.run({ ...op, id: 4, t: "read" }).chips, poor.run({ ...op, id: 4, t: "buy", want: 1000 }).got, poor.wallets.get(4).chips], [300, 1000, 0]);
});

test("the cashier tops a player on their feet up to 1,000, and gives nobody else anything; settling up pays free chips back", () => {
  const bank = memoryBank(new Map([[1, { chips: 300, play: {} }], [2, { chips: 1200, play: {} }], [3, { chips: 10, play: { "poker:table-8:v1": { sid: "x", chips: 90, op: 1, got: 90 } } }]])), now = 1.7e12;
  const g = create(now, {}, TABLE, bank), person = (id) => ({ id, login: "p" + id, display: "P" + id }), ask = (p) => g.message(p, poker.parse({ t: "refill" }), now);
  for (const id of [1, 2, 3]) { const p = person(id); g.join(p, now); ask(p); ask(p); }
  assert.deepEqual([1, 2, 3].map((id) => bank.wallets.get(id).chips), [1000, 1200, 10], "short: topped up; over: as they were; with chips at a table: not yet");
  assert.equal(g.stateFor(person(1)).you.rest, 1000, "and the page hears the new total");
  // The page pays out what the bank gave, never a rise from elsewhere: here another table's winnings came home meanwhile.
  const p = person(5); bank.wallets.set(5, { chips: 200, play: {} }); g.join(p, now); bank.wallets.get(5).chips = 45000; ask(p);
  const you = g.stateFor(p).you; assert.deepEqual([you.rest, you.tops, you.topped], [45000, 1, 0], "answered, and given nothing");
  const q = person(6); bank.wallets.set(6, { chips: 200, play: {} }); g.join(q, now); ask(q);
  assert.equal(g.stateFor(q).you.topped, 800, "given what they were short");
  // Settling up on their feet pays back the free chips, and the page hears what was paid and what is still owed.
  const r = person(7); bank.wallets.set(7, { chips: 5000, play: {}, free: 1000, unlocked: 0 }); g.join(r, now); g.message(r, poker.parse({ t: "settle" }), now);
  const settled = g.stateFor(r).you; assert.deepEqual([settled.rest, settled.given, settled.settles, settled.settled], [4000, 0, 1, 1000]);
});

test("the database keeps one row a player: changes made at once both land, and an account that is gone gets nothing", async () => {
  const db = equipmentDatabase();
  for (const file of ["0016_poker_chips", "0017_poker_free_chips", "0018_poker_top_up"]) db.sql.exec(readFileSync(new URL(`../migrations/${file}.sql`, import.meta.url), "utf8"));
  await equipmentAccount(db, 1);
  const op = (venue, more) => ({ id: 1, venue, sid: venue, op: 1, hold: 0, ...more });
  assert.equal((await run(db, op("a", { t: "read" }))).chips, 0);
  assert.equal(db.sql.prepare("SELECT count(*) n FROM poker_chips").get().n, 0, "looking writes nothing");
  const both = await Promise.all(["a", "b"].map((v) => run(db, op(v, { t: "buy", want: 1000 }))));
  assert.deepEqual(both.map((r) => r.got).sort(), [0, 1000], "two tables at once: one gets the free chips");
  const at = both[0].got ? "a" : "b";
  await run(db, op(at, { t: "cash", stack: 2600 }));
  assert.equal(db.sql.prepare("SELECT chips FROM poker_chips WHERE player_id = 1").get().chips, 2600);
  // What the seats held over time is kept with the row until it is judged.
  const t0 = Date.now() + 1000;
  for (const [v, more] of [["a", { t: "buy", want: 500 }], ["b", { t: "buy", want: 500 }]]) await run(db, op(v, { sid: v + 2, ...more }), t0);
  assert.equal((await run(db, op("a", { sid: "a2", t: "read", ends: [[t0 + 5, 7900], [t0 + 9, 20]] }), t0 + 20)).full, 1000, "b has not been heard past it yet");
  assert.equal((await run(db, op("b", { sid: "b2", t: "hold", hold: 500, ends: [[t0 + 7, 500]] }), t0 + 30)).full, 10000, "7,900 with 1,600 and 500 elsewhere");
  assert.equal(db.sql.prepare("SELECT line FROM poker_chips WHERE player_id = 1").get().line, null);
  db.sql.exec("DELETE FROM players WHERE id = 1");
  assert.equal(db.sql.prepare("SELECT count(*) n FROM poker_chips").get().n, 0, "deleted with the account");
  assert.equal(await run(db, op("a", { t: "buy", want: 1000 })), null);
});

test("chips won at one live session are there at the next, and a player who has had 10,000 tops up to 10,000 from then on, between hands", async () => {
  const db = equipmentDatabase(), p = { id: 1, login: "owner1", display: "P" };
  for (const file of ["0016_poker_chips", "0017_poker_free_chips"]) db.sql.exec(readFileSync(new URL(`../migrations/${file}.sql`, import.meta.url), "utf8"));
  for (const id of [1, 2, 3, 4]) await equipmentAccount(db, id);
  db.sql.exec("UPDATE players SET login = 'mrhodlx' WHERE id = 4");
  // Chips at a table count toward the 10,000 a player holds as the rule arrives; one known to have had them needs none.
  db.sql.exec(`INSERT INTO poker_chips VALUES (2, 9500, '{"t":{"sid":"x","chips":500,"op":1,"got":500}}', 1, 1, 0), (3, 9999, '{}', 1, 1, 0), (4, 20, '{}', 1, 1, 0)`);
  db.sql.exec(readFileSync(new URL("../migrations/0018_poker_top_up.sql", import.meta.url), "utf8"));
  assert.deepEqual(db.sql.prepare("SELECT unlocked FROM poker_chips ORDER BY player_id").all().map((r) => r.unlocked), [1, 0, 1]);
  let now = 1.7e12;
  const settle = async (g) => { for (let jobs = g.jobs(); jobs.length; jobs = g.jobs()) for (const j of jobs) g.ran(j, await run(db, j, now), now); };
  // Each session is a table of its own, made anew: only the database carries anything over.
  const session = async (table) => {
    const g = poker.create(now, {}, `poker:table-${table}:v1`);
    g.join(p, now); await settle(g);
    return g;
  };
  const sit = async (g, stack) => { g.message(p, poker.parse({ t: "sit", seat: g.debug.rules.snapshot(null).seats.indexOf(null), plan: "look" }), now); await settle(g); g.message(p, poker.parse({ t: "setup", blinds: 0, act: 15, bots: 2, stack }), now); await settle(g); };
  const own = (g, stack) => { const d = g.debug.rules.dump(); d.seats.find((s) => s && s.id === "u1").stack = stack; g.debug.rules.load(d); };
  // On to the next hand's end, the time the dealer shows it, collects and shuffles.
  const between = async (g) => { for (let n = 0, hand = g.debug.rules.snapshot(null).hand; n < 4000 && (g.debug.rules.playing || g.debug.rules.snapshot(null).hand === hand); n++) { now += 250; g.step(now); await settle(g); } assert.equal(g.debug.rules.playing, false); };
  const stand = async (g) => { g.message(p, { t: "stand" }, now); for (let n = 0; n < 900 && g.stateFor(p).you.seat >= 0; n++) g.step(now += 250); await settle(g); };
  let g = await session(1);
  assert.equal(g.stateFor(p).you.full, 1000);
  await sit(g, 1000); await between(g); own(g, 4300); await stand(g);
  g = await session(2);
  assert.deepEqual([g.stateFor(p).you.rest, g.stateFor(p).you.full], [4300, 1000], "the last session's winnings, and no unlock yet");
  // Past 10,000 at the table, it is theirs as the next hand starts, and the page is told.
  await sit(g, 1000); own(g, 6800); await between(g);
  for (let n = 0; n < 200 && !g.debug.rules.playing; n++) { now += 250; g.step(now); await settle(g); }
  assert.equal(g.stateFor(p).you.full, 10000);
  await stand(g);
  db.sql.exec("UPDATE poker_chips SET chips = 300");
  // All but 300 lost since: the next session still tops them up to 10,000, between hands and never during one.
  g = await session(3);
  assert.deepEqual([g.stateFor(p).you.rest, g.stateFor(p).you.full], [300, 10000]);
  await sit(g, 10000);
  const stack = () => g.stateFor(p).you.stack;
  assert.equal(g.debug.rules.playing, true);
  await between(g); own(g, 120);
  g.message(p, poker.parse({ t: "refill" }), now); await settle(g);
  assert.deepEqual([g.debug.rules.playing, stack()], [false, 10000]);
  for (let n = 0; n < 200 && !g.debug.rules.playing; n++) { now += 250; g.step(now); await settle(g); }
  assert.equal(g.message(p, poker.parse({ t: "refill" }), now), false);
  // At the cashier too.
  await stand(g); db.sql.exec("UPDATE poker_chips SET chips = 0 WHERE player_id = 1");
  g = await session(4); g.message(p, poker.parse({ t: "refill" }), now); await settle(g);
  assert.deepEqual([g.stateFor(p).you.rest, g.stateFor(p).you.topped], [10000, 10000]);
});

test("a hand that brings a player to 10,000 unlocks it though the database is away, they lose chips after and the table restarts or is lost", async () => {
  for (const end of ["play on", "stand", "table lost"]) {
    const bank = memoryBank(new Map([[1, { chips: 5000, play: {}, free: 1000, unlocked: 0 }]])), p = { id: 1, login: "a", display: "A" };
    let now = 1.7e12, g = poker.create(now, {}, TABLE);
    const settle = () => { for (let jobs = g.jobs(); jobs.length; jobs = g.jobs()) for (const j of jobs) g.ran(j, bank.run(j, now), now); };
    g.join(p, now); g.message(p, { t: "sit", seat: g.debug.rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now); settle(); chooseG(g, [p], now); settle();
    const own = (stack) => { const d = g.debug.rules.dump(); d.seats.find((s) => s && s.id === "u1").stack = stack; g.debug.rules.load(d); };
    // A hand ended with about `stack` in front of them, its changes lost with the database away.
    const hand = (stack) => { own(stack); for (let n = 0; n < 4000 && g.debug.rules.playing; n++) g.step(now += 250); for (let n = 0; n < 4000 && !g.debug.rules.playing; n++) g.step(now += 250); g.jobs(); };
    hand(7500); hand(300);
    assert.equal(bank.wallets.get(1).unlocked, 0, end);
    if (end === "stand") { g.message(p, { t: "stand" }, now); for (let n = 0; n < 900 && g.stateFor(p).you.seat >= 0; n++) g.step(now += 250); g.jobs(); }
    const kept = JSON.parse(JSON.stringify(new Map(g.accountWrites()).get(1))), saved = JSON.parse(JSON.stringify(g.save()));
    g = poker.create(now, {}, TABLE);
    if (end === "table lost") g.owes(1, kept);
    else { if (saved) g.restore(saved, now); g.join(p, now, kept); }
    settle();
    if (end === "play on") { for (let n = 0, at = g.debug.rules.snapshot(null).hand; n < 4000 && g.debug.rules.snapshot(null).hand === at; n++) g.step(now += 250); settle(); }
    const w = bank.wallets.get(1);
    assert.equal(w.unlocked, 1, end);
    assert.ok(w.chips + Object.values(w.play).reduce((n, x) => n + x.chips, 0) < 10000, end);
    if (end === "play on") assert.deepEqual([g.stateFor(p).you.full, g.debug.people.get(1).ends], [10000, []]);
  }
});

test("a player at two tables unlocks 10,000 by what they had in all at once, however late and in whatever order each table is heard", () => {
  // `start`: their chips, 1,000 of them then at each table. `hands`: each a table's hand ending, what it leaves them with
  // there, and whether the database hears of it then; the last of each table's are heard.
  const play = (start, hands) => {
    const bank = memoryBank(new Map([[1, { chips: start, play: {}, free: 0, unlocked: 0 }]])), p = { id: 1, login: "a", display: "A" };
    let now = 1.7e12;
    const tables = Object.fromEntries(["A", "B"].map((k, i) => [k, poker.create(now, {}, `poker:table-${i + 1}:v1`)]));
    const settle = (g, jobs = g.jobs()) => { for (; jobs.length; jobs = g.jobs()) for (const j of jobs) g.ran(j, bank.run(j, now), now); };
    for (const g of Object.values(tables)) { g.join(p, now); g.message(p, { t: "sit", seat: g.debug.rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now); settle(g); chooseG(g, [p], now); settle(g); }
    for (const [k, stack, heard = true] of [...hands, ["A", 300], ["B", 290], ["A", 280]]) {
      const g = tables[k], d = g.debug.rules.dump(); d.seats.find((s) => s && s.id === "u1").stack = stack; g.debug.rules.load(d);
      for (let n = 0; n < 4000 && g.debug.rules.playing; n++) g.step(now += 250);
      for (let n = 0; n < 4000 && !g.debug.rules.playing; n++) g.step(now += 250);
      if (heard) settle(g); else for (const j of g.jobs()) g.ran(j, null, now);
    }
    return bank.wallets.get(1).unlocked;
  };
  const many = (n, stack) => Array.from({ length: n }, (_, i) => ["B", stack - i]);
  assert.equal(play(9500, [["A", 1800, false], ["B", 100]]), 1, "10,300 in all, though the other table has lost since");
  assert.equal(play(3000, [["A", 6000, false], ["B", 5000]]), 1, "11,000 at the two tables, as the second hand ended");
  assert.equal(play(3000, [["A", 6000, false], ["A", 300, false], ["B", 5000]]), 0, "the other table won only once these were lost");
  assert.equal(play(9500, [["B", 100], ["A", 1800, false], ["B", 90]]), 0, "the other table had lost already");
  assert.equal(play(9500, [["A", 1800, false], ["B", 100], ...many(12, 99)]), 1, "a dozen hands at the other table meanwhile");
  assert.equal(play(3000, [["A", 6000, false], ["A", 300, false], ["B", 5000], ...many(12, 4999)]), 0, "and a dozen after it won");
  assert.equal(play(9500, [["A", 1400, false], ["B", 1400], ["A", 1300, false]]), 1, "a smaller stack later, but more in all");
});

test("a table's silence is never taken for its chips, and a long one never loses the unlock", () => {
  const at = (hands, last) => {
    const bank = memoryBank(new Map([[1, { chips: 9500, play: {}, free: 0, unlocked: 0 }]])), w = bank.wallets.get(1);
    let now = 1.7e12;
    const op = (venue, more) => bank.run({ id: 1, venue, sid: venue, op: 1, hold: 0, ...more }, now);
    for (const venue of ["A", "B"]) op(venue, { t: "buy", want: 1000 });
    // A's hand, which the database does not hear of.
    const ends = [[now += 1000, last]];
    for (let i = 0; i < hands; i++) { now += 20000; op("B", { t: "hold", hold: 1000, ends: [[now, i ? 100 + i % 7 : 1800]] }); assert.equal(w.unlocked, 0, "A is yet to be heard"); }
    now += 1000; op("A", { t: "hold", hold: last, ends: [...ends, [now, last]] });
    return w.unlocked;
  };
  assert.equal(at(40, 200), 0, "a loss unheard for longer than IDLE_MS: 9,500 in all, never 10,300");
  assert.equal(at(700, 1000), 1, "10,300 in all, hundreds of hands before the table is heard");
  // Peaks at the two tables that never overlapped, 9,500 in all at most, with well over a thousand hands before A is heard.
  const bank = memoryBank(new Map([[1, { chips: 9500, play: {}, free: 0, unlocked: 0 }]])), w = bank.wallets.get(1);
  let now = 1.7e12;
  const op = (venue, more) => bank.run({ id: 1, venue, sid: venue, op: 1, hold: 0, ...more }, now);
  for (const venue of ["A", "B"]) op(venue, { t: "buy", want: 1000 });
  const b = (n) => { now += 1000; op("B", { t: "hold", hold: n, ends: [[now, n]] }); };
  b(100); const ends = [[now += 1000, 1600], [now += 1000, 200]]; b(1800);
  for (let i = 0; i < 1500; i++) b(100);
  now += 1000; op("A", { t: "hold", hold: 200, ends: [...ends, [now, 200]] });
  assert.equal(w.unlocked, 0, "1,600 at one and 1,800 at the other, never at once");
  assert.ok(JSON.stringify(w.line).length < 200, "and what is judged is let go");
});

test("an idle seat at blackjack or poker is told of, so the unlock at another table waits minutes at most", () => {
  const bank = memoryBank(), p = { id: 1, login: "a", display: "A" };
  let now = 1.7e12;
  const bj = blackjack.create(now, {}, "blackjack:blackjack-1:v1");
  const settle = (g, seen = []) => { for (let jobs = g.jobs(); jobs.length; jobs = g.jobs()) for (const j of jobs) { seen.push(j); g.ran(j, bank.run(j, now), now); } return seen; };
  bj.join(p, now); bj.message(p, { t: "sit", seat: 0 }, now); settle(bj);
  bj.message(p, { t: "setup", ...globalThis.BL.blackjackRules.DEFAULTS, bots: 2 }, now); settle(bj);
  assert.equal(bj.running(), false, "nothing ticks at an idle table");
  assert.ok(bj.wakeAt() - now <= 300000);
  now = bj.wakeAt(); assert.equal(bj.step(now), true);
  assert.deepEqual(settle(bj).map((j) => [j.t, j.ends]), [["hold", [[now, 1000]]]]);
  assert.equal(bj.wakeAt(), now + 300000);
  bank.wallets.get(1).unlocked = 1; now = bj.wakeAt(); bj.step(now); settle(bj);
  assert.equal(bj.wakeAt(), 0, "nothing more to tell of once unlocked");
  // A seat sitting out at a poker table, its chips unchanged and one change lost.
  const q = { id: 2, login: "b", display: "B" }, g = poker.create(now, {}, TABLE), heard = [];
  g.join(q, now); g.message(q, { t: "sit", seat: g.debug.rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now); settle(g); chooseG(g, [q], now); settle(g);
  for (let n = 0; n < 4000 && g.debug.rules.playing; n++) g.step(now += 250);
  g.message(q, { t: "sitout" }, now); settle(g);
  let last = now, gap = 0, lost = false;
  for (const end = now + 560000; now < end;) {
    g.step(now += 250);
    for (const j of g.jobs()) {
      if (j.t === "hold" && j.ends && !lost) { lost = true; g.ran(j, null, now); continue; }
      g.ran(j, bank.run(j, now), now);
      if (j.t === "hold" && j.ends) { heard.push(j); gap = Math.max(gap, now - last); last = now; }
    }
  }
  assert.ok(g.stateFor(q).you.seat >= 0 && lost && heard.length >= 1 && gap <= 320000, `${heard.length} heard, at most ${gap} ms apart`);
});

test("whatever order three tables' changes are heard in, the unlock is exactly whether the player ever had 10,000 in all", () => {
  let unlocked = 0;
  for (let seed = 1; seed <= 3000; seed++) {
    let x = seed * 2654435761 >>> 0, t = 1000, sat = 0;
    const rnd = (n) => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x % n; };
    const bank = memoryBank(new Map([[1, { chips: 3000 + rnd(6500), play: {}, free: 0, unlocked: 0 }]])), w = bank.wallets.get(1), seats = {};
    let most = w.chips;
    const send = (venue, s, more) => bank.run({ id: 1, venue, sid: s.sid, op: s.op, hold: s.stack, ends: s.ends.splice(0), ...more }, t);
    for (let i = 0; i < 60; i++) {
      t += 1 + rnd(50);
      const venue = "ABC"[rnd(3)], s = seats[venue];
      if (!s) { const q = { sid: `s${++sat}`, op: 1, stack: 0, ends: [] }; if ((q.stack = send(venue, q, { t: "buy", want: 1000 }).got)) seats[venue] = q; }
      else if (!rnd(12)) { send(venue, s, { t: "cash", stack: s.stack }); delete seats[venue]; }
      else if (!rnd(10)) { s.op++; s.stack += send(venue, s, { t: "buy", want: 500 }).got; }
      else { s.stack = Math.max(0, s.stack + rnd(1600) - 800); s.ends.push([t, s.stack]); if (rnd(3)) send(venue, s, { t: "hold" }); }
      most = Math.max(most, w.chips + Object.values(seats).reduce((n, q) => n + q.stack, 0));
    }
    t += 10;
    for (const [venue, s] of Object.entries(seats)) send(venue, s, { t: "cash", stack: s.stack });
    assert.equal(w.unlocked, most >= 10000 ? 1 : 0, `seed ${seed}, at most ${most}`);
    unlocked += w.unlocked;
  }
  assert.ok(unlocked > 300 && unlocked < 2700, String(unlocked));
});

test("the chip leaderboard takes off every free chip not paid back, so breaking even is 0, and lists everyone who has played", async () => {
  const db = equipmentDatabase();
  db.sql.exec(readFileSync(new URL("../migrations/0016_poker_chips.sql", import.meta.url), "utf8"));
  for (let id = 1; id <= 22; id++) await equipmentAccount(db, id);
  // Someone who played before the count began keeps their chips, at a table too, and starts level.
  db.sql.exec(`INSERT INTO poker_chips VALUES (3, 1500, '{"t":{"sid":"x","chips":300,"op":1,"got":300}}', 1, 1)`);
  db.sql.exec(readFileSync(new URL("../migrations/0017_poker_free_chips.sql", import.meta.url), "utf8"));
  db.sql.exec(readFileSync(new URL("../migrations/0018_poker_top_up.sql", import.meta.url), "utf8"));
  const op = (id, n, more) => run(db, { id, venue: "a", sid: "s" + n, op: 1, hold: 0, ...more });
  // One draws 200 of their first 1,000 and wins; two loses 1,000 and is topped up twice, at the cashier and at a table.
  await op(1, 1, { t: "buy", want: 200 }); await op(1, 1, { t: "cash", stack: 900 });
  await op(2, 1, { t: "buy", want: 1000 }); await op(2, 1, { t: "buy", want: 1000 }); await op(2, 1, { t: "cash", stack: 0 });
  await op(2, 2, { t: "top" }); await op(2, 2, { t: "buy", want: 1000 }); await op(2, 2, { t: "cash", stack: 0 });
  await op(2, 3, { t: "buy", want: 1000 });
  const row = (login, balance) => ({ login, name: login, balance });
  assert.deepEqual(await readLeaders(db), [row("owner1", 700), row("owner3", 0), row("owner2", -2000)], "chips at a table count, and chips lost stand below 0 however often they were topped up");
  for (let id = 4; id <= 22; id++) await op(id, 1, { t: "top" });
  const leaders = await readLeaders(db);
  assert.deepEqual([leaders.length, leaders.at(-1).login], [22, "owner2"], "everyone who has played is listed, those below 0 last");
  // Settling up pays back what free chips they can and moves nobody: one ahead ends with their score in chips, one behind
  // pays all they hold, one at a table pays nothing, and asked again it pays nothing more.
  await op(5, 1, { t: "buy", want: 1000 }); await op(5, 1, { t: "cash", stack: 1600 });
  const seated = (await op(2, 3, { t: "settle" })).got;
  await op(2, 3, { t: "cash", stack: 300 });
  const scores = async () => Object.fromEntries((await readLeaders(db)).map(p => [p.login, p.balance]));
  const wallet = (id) => db.prepare("SELECT chips, free FROM poker_chips WHERE player_id = ?1").bind(id).first();
  const before = await scores();
  const paid = [(await op(1, 4, { t: "settle" })).got, (await op(5, 2, { t: "settle" })).got, (await op(2, 4, { t: "settle" })).got, (await op(1, 4, { t: "settle" })).got];
  assert.deepEqual([seated, paid, await wallet(1), await wallet(5), await wallet(2)],
    [0, [200, 1000, 300, 0], { chips: 700, free: 0 }, { chips: 600, free: 0 }, { chips: 0, free: 2700 }]);
  assert.deepEqual([await scores(), before.owner2], [before, -2700], "nobody's score moves but by their play");
  db.sql.exec("UPDATE players SET banned_at = 1 WHERE id = 1");
  assert.equal((await readLeaders(db))[0].login, "owner5");
  // The public route: GET alone, one shared read.
  const handler = createPokerChipsHandler(() => null), ask = (method) => handler(new Request("https://ooga.test/api/poker-chips", { method }), { DB: db });
  assert.deepEqual([(await ask("POST")).status, (await (await ask("GET")).json()).leaders.length], [405, 21]);
});

test("a seat's chips follow the table after every hand, told as its result has been seen, and its total is never changed by it", () => {
  const bank = memoryBank(), g = create(1.7e12, {}, TABLE, bank), p = { id: 1, login: "a", display: "A" }, rules = g.debug.rules;
  let now = 1.7e12, hands = 0, moved = 0;
  g.join(p, now); g.message(p, { t: "sit", seat: rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now);
  chooseG(g, [p], now);
  const seat = () => rules.snapshot(null).seats[g.stateFor(p).you.seat], kept = () => bank.wallets.get(1).play[TABLE].chips;
  // (a called-down player: their stack changes most hands)
  for (let guard = 0, told = -1, before = kept(); guard < 6000 && hands < 4; guard++) {
    now += 250; g.step(now);
    const s = rules.snapshot(null);
    const over = !s.hand || g.debug.rules.playing ? null : g.stateFor(p).play.find((e) => e[0] === s.hand && e[2] === PLAY.RESULT);
    if (s.hand === told || !over || now < over[6]) { if (s.hand !== told) assert.equal(kept(), before, "nothing told while a hand plays or its result shows"); continue; }
    told = s.hand;
    assert.equal(kept(), seat().stack + (seat().rack || 0), "what the seat holds once the result has been seen, before the next hand");
    const { rest, given } = g.stateFor(p).you, w = bank.wallets.get(1);
    assert.equal(rest + kept() - given, w.chips + kept() - w.free, "the page counts the balance the leaderboard will show");
    if (kept() !== before) moved++;
    before = kept(); hands++;
  }
  assert.ok(hands === 4 && moved > 0, JSON.stringify({ hands, moved }));
  g.message(p, { t: "stand" }, now);
  for (let n = 0; n < 900 && g.stateFor(p).you.seat >= 0; n++) g.step(now += 250);
  assert.deepEqual(Object.keys(bank.wallets.get(1).play), []);
  // A draw the table has yet to hear of stays in the count, and a sitting that is over, or another's, is left alone.
  const b = memoryBank(new Map([[3, { chips: 5000, play: {} }]])), w = b.wallets.get(3), op = { id: 3, venue: "t", sid: "s", op: 1, hold: 0 };
  b.run({ ...op, t: "buy", want: 800 }); b.run({ ...op, t: "buy", op: 2, hold: 300, want: 500 });
  b.run({ ...op, t: "hold", op: 1, hold: 200 }); assert.equal(w.play.t.chips, 700);
  b.run({ ...op, t: "hold", op: 2, hold: 650, sid: "x" }); assert.equal(w.play.t.chips, 700);
  b.run({ ...op, t: "cash", op: 2, stack: 650 }); b.run({ ...op, t: "hold", op: 2, hold: 9000 });
  assert.deepEqual(w, { chips: 4350, play: {} });
});

test("the chair asked for is the only one given: a taken one is refused, and a chair held already is left for the one chosen", () => {
  const g = create(1.7e12, {}, TABLE), rules = g.debug.rules;
  const a = { id: 1, login: "a", display: "A" }, b = { id: 2, login: "b", display: "B" };
  let now = 1.7e12;
  g.join(a, now); g.join(b, now);
  const free = () => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((k) => !rules.snapshot(null).seats[k]);
  const seat = (p) => g.stateFor(p).you.seat, sit = (p, k, plan) => g.message(p, poker.parse({ t: "sit", seat: k, plan }), now);
  // The first person, the table waiting for their rules, moves before choosing them and still hosts.
  const [one, two] = free();
  sit(a, one, "look"); sit(a, two, "look");
  assert.deepEqual([seat(a), rules.snapshot(null).seats[one], g.stateFor(a).you.host], [two, null, true]);
  // Between hands or during one, A's chair is refused to B, who is put nowhere else, then or later.
  for (const plan of ["post", "wait", "look"]) { sit(b, two, plan); assert.deepEqual([seat(b), g.stateFor(b).you.pending], [-1, false], plan); }
  chooseG(g, [a], now);
  for (let guard = 0; guard < 400 && !rules.playing; guard++) { now += 250; g.step(now); }
  assert.equal(rules.playing, true);
  for (const plan of ["post", "wait", "look"]) { sit(b, two, plan); assert.deepEqual([seat(b), g.stateFor(b).you.pending], [-1, false], plan); }
  // B sits, then asks for another: there at once.
  const [three, four] = free();
  sit(b, three, "look"); sit(b, four, "look");
  assert.deepEqual([seat(b), rules.snapshot(null).seats[three]], [four, null]);
  // Someone in the hand under way keeps their chair.
  assert.equal(rules.snapshot(null).seats[two].inHand, true);
  sit(a, three, "look");
  assert.equal(seat(a), two);
});

test("a seat sitting out that asks back in during a hand keeps its chair past the ten minutes, and is dealt into the next one; taking it back lets the chair go", () => {
  for (const again of [false, true]) {
    const g = create(1.7e12, {}, TABLE), rules = g.debug.rules;
    const a = { id: 1, login: "a", display: "A" }, b = { id: 2, login: "b", display: "B" };
    let now = 1.7e12;
    for (const p of [a, b]) { g.join(p, now); g.message(p, { t: "sit", seat: rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now); }
    chooseG(g, [a], now);
    const chair = g.stateFor(b).you.seat;
    for (let guard = 0; guard < 4000 && !g.stateFor(b).you.releaseAt; guard++) { if (!g.stateFor(b).you.out && rules.playing) g.message(b, { t: "sitout" }, now); now += 250; g.step(now); }
    const due = g.stateFor(b).you.releaseAt;
    assert.ok(due > now, "sitting out, the chair theirs for ten minutes");
    for (let guard = 0; guard < 4000 && !g.stateFor(a).game.legal; guard++) { now += 250; g.step(now); }
    assert.ok(rules.playing && now < due, "a hand under way");
    g.message(b, { t: "back" }, now);
    assert.equal(g.stateFor(b).you.out, 2);
    if (again) g.message(b, { t: "back" }, now);
    // The ten minutes run out before the next deal brings them back.
    now = due + 1; g.step(now);
    assert.equal(g.stateFor(b).you.seat, again ? -1 : chair);
    if (again) continue;
    for (let guard = 0; guard < 4000 && !rules.snapshot(null).seats[chair].inHand; guard++) { now += 250; g.step(now); }
    assert.equal(rules.snapshot(null).seats[chair].inHand, true, "dealt in");
  }
});

test("a seated player changes chairs once every ten minutes, to an empty one or an NPC's, which takes theirs with its chips; asked during a hand, it is made as the next starts", () => {
  const g = create(1.7e12, {}, TABLE), rules = g.debug.rules, seats = () => rules.snapshot(null).seats;
  const a = { id: 1, login: "a", display: "A" }, b = { id: 2, login: "b", display: "B" };
  let now = 1.7e12;
  for (const p of [a, b]) { g.join(p, now); g.message(p, { t: "sit", seat: seats().indexOf(null), plan: "post", style: -1 }, now); }
  chooseG(g, [a], now);
  const between = () => { for (let guard = 0; guard < 4000 && rules.playing; guard++) { now += 250; g.step(now); } };
  between();
  const from = g.stateFor(b).you.seat, npc = seats().findIndex((x) => x && x.bot), held = (k) => seats()[k].stack + seats()[k].totalBet + (seats()[k].rack || 0), chips = held(npc), mine = held(from);
  // An NPC's chair, asked for while the last hand's result is still on show: made as the next hand starts, so the result
  // still names the players who played it. They swap, each with its own chips.
  assert.ok(g.stateFor(b).play.some((e) => e[2] === RULES.PLAY.RESULT) && !rules.playing);
  // (past the result's animation too: it stays on the table until the next deal)
  for (let i = 0; i < 24; i++) { now += 250; g.step(now); }
  assert.ok(rules.snapshot(null).result && !rules.playing);
  g.message(b, poker.parse({ t: "move", seat: npc }), now);
  assert.deepEqual([g.stateFor(b).you.seat, g.stateFor(b).you.moveTo], [from, npc], "waits for the result to be seen");
  const shown = rules.snapshot(null).hand;
  for (let guard = 0; guard < 4000 && rules.snapshot(null).hand === shown; guard++) { now += 250; g.step(now); }
  assert.equal(g.stateFor(b).you.seat, npc);
  assert.deepEqual([seats()[from].bot, held(from), held(npc)], [true, chips, mine]);
  between();
  // Their seat's name follows the chair, so a newcomer at the old one is never the same name.
  assert.deepEqual([seats()[npc].name, seats()[from].name], [`Player ${npc + 1}`, `Bot ${from + 1}`]);
  // Again within ten minutes: refused, a restart included.
  const empty = seats().indexOf(null);
  const again = restarted(g.save(), now);
  again.join(b, now);
  assert.equal(again.message(b, poker.parse({ t: "move", seat: empty }), now), false);
  assert.equal(g.message(b, poker.parse({ t: "move", seat: empty }), now), false);
  assert.ok(g.stateFor(b).you.moveAt > now);
  // Past them, asked during a hand: made as the next starts.
  now = g.stateFor(b).you.moveAt;
  for (let guard = 0; guard < 4000 && !rules.playing; guard++) { now += 250; g.step(now); }
  assert.equal(g.message(b, poker.parse({ t: "move", seat: empty }), now), true);
  assert.equal(g.stateFor(b).you.moveTo, empty);
  const hand = rules.snapshot(null).hand;
  for (let guard = 0; guard < 4000 && rules.snapshot(null).hand === hand; guard++) { now += 250; g.step(now); }
  assert.equal(g.stateFor(b).you.seat, empty);
  // Another person's chair: never.
  assert.equal(g.message(b, poker.parse({ t: "move", seat: g.stateFor(a).you.seat }), now), false);
});

test("a seat change takes the last result off the table, even when the next deal cannot start", () => {
  const g = create(1.7e12, {}, TABLE), rules = g.debug.rules, seats = () => rules.snapshot(null).seats;
  const a = { id: 1, login: "a", display: "A" };
  let now = 1.7e12;
  g.join(a, now);
  g.message(a, { t: "sit", seat: seats().indexOf(null), plan: "post", style: -1 }, now);
  g.message(a, { t: "setup", ...g.stateFor(a).setup, bots: 1 }, now);
  for (let guard = 0; guard < 4000 && rules.playing; guard++) { now += 250; g.step(now); }
  assert.ok(rules.snapshot(null).result && !rules.playing);
  // Heads-up, sitting out: the only other player is the NPC, so the next deal fails.
  g.message(a, poker.parse({ t: "walk" }), now);
  const npc = seats().findIndex((x) => x && x.bot);
  g.message(a, poker.parse({ t: "move", seat: npc }), now);
  for (let i = 0; i < 400; i++) { now += 250; g.step(now); }
  assert.equal(rules.playing, false, "no hand could be dealt");
  assert.equal(g.stateFor(a).you.seat, npc, "moved");
  assert.equal(rules.snapshot(null).result, null, "the old result is gone with the chairs that held it");
});

test("an NPC waiting to sit again after its chair was taken leaves with the rest when the host asks for no NPCs", () => {
  const g = create(1.7e12, {}, TABLE), rules = g.debug.rules, seats = () => rules.snapshot(null).seats;
  const a = { id: 1, login: "a", display: "A" }, c = { id: 3, login: "c", display: "C" };
  let now = 1.7e12;
  g.join(a, now); g.join(c, now);
  g.message(a, { t: "sit", seat: seats().indexOf(null), plan: "post", style: -1 }, now);
  g.message(a, { t: "setup", ...g.stateFor(a).setup, bots: 2 }, now);
  for (let guard = 0; guard < 4000 && rules.playing; guard++) { now += 250; g.step(now); }
  const npc = seats().findIndex((x) => x && x.bot);
  g.message(c, poker.parse({ t: "sit", seat: npc, plan: "look" }), now);
  for (let i = 0; i < 4000 && g.stateFor(c).you.seat < 0; i++) { now += 50; g.step(now); }
  assert.equal(g.stateFor(c).you.seat, npc);
  g.message(a, { t: "setup", ...g.stateFor(a).setup, bots: 0 }, now);
  assert.equal(g.stateFor(a).setup.bots, 0);
  const dealt = rules.snapshot(null).hand;
  for (let i = 0; i < 4000 && rules.snapshot(null).hand === dealt; i++) { now += 250; g.step(now); }
  assert.equal(seats().filter((x) => x && x.bot).length, 0, "none came back");
});

test("an NPC whose chair a person takes at a full table sits in the chair of the NPC with the fewest chips, which leaves", () => {
  const g = create(1.7e12, {}, TABLE), rules = g.debug.rules, seats = () => rules.snapshot(null).seats;
  const a = { id: 1, login: "a", display: "A" }, c = { id: 3, login: "c", display: "C" };
  let now = 1.7e12;
  g.join(a, now); g.join(c, now);
  g.message(a, { t: "sit", seat: seats().indexOf(null), plan: "post", style: -1 }, now);
  g.message(a, { t: "setup", ...g.stateFor(a).setup, bots: 8 }, now);
  for (let guard = 0; guard < 4000 && rules.playing; guard++) { now += 250; g.step(now); }
  assert.equal(seats().filter((x) => x && x.bot).length, 8, "full");
  const chips = (k) => seats()[k].stack + (seats()[k].rack || 0), bots = () => seats().flatMap((x, k) => x && x.bot ? [k] : []);
  // Hands played until the NPCs hold different amounts.
  for (let guard = 0; guard < 200 && new Set(bots().map(chips)).size < 2; guard++) {
    const hand = rules.snapshot(null).hand;
    for (let i = 0; i < 4000 && rules.snapshot(null).hand === hand; i++) { now += 250; g.step(now); }
    for (let i = 0; i < 4000 && rules.playing; i++) { now += 250; g.step(now); }
  }
  const taken = bots().reduce((m, k) => chips(k) > chips(m) ? k : m), rich = chips(taken);
  const poorest = bots().filter((k) => k !== taken).reduce((m, k) => chips(k) < chips(m) ? k : m);
  assert.ok(rich > chips(poorest));
  g.message(c, poker.parse({ t: "sit", seat: taken, plan: "look" }), now);
  // (given once the last hand's result has been seen)
  for (let i = 0; i < 4000 && g.stateFor(c).you.seat < 0; i++) { now += 50; g.step(now); }
  assert.equal(g.stateFor(c).you.seat, taken);
  // The NPC sits again as the next hand is dealt, while the last one's result is no longer on the table.
  const dealt = rules.snapshot(null).hand;
  for (let i = 0; i < 4000 && rules.snapshot(null).hand === dealt; i++) { now += 50; g.step(now); }
  assert.deepEqual([seats()[poorest].bot, chips(poorest) + seats()[poorest].totalBet], [true, rich], "moved into the poorest NPC's chair");
  assert.equal(seats().filter((x) => x && x.bot).length, 7);
  assert.equal(g.stateFor(a).setup.bots, 7);
});

test("a kept table with nobody seated keeps nobody's id or name in its record", () => {
  const g = create(1.7e12, {}, TABLE), rules = g.debug.rules, a = { id: 1, login: "a", display: "A" };
  let now = 1.7e12;
  g.join(a, now); g.message(a, { t: "sit", seat: rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now);
  chooseG(g, [a], now);
  g.message(a, { t: "stand" }, now);
  for (let guard = 0; guard < 4000 && rules.snapshot(null).seats.some((x) => x && !x.bot); guard++) { now += 250; g.step(now); }
  const data = g.save();
  assert.ok(data, "kept");
  assert.deepEqual(data.people, []);
  assert.ok(!JSON.stringify(data).includes('"A"'));
});

test("a player who sits out to walk keeps their chair its whole ten minutes though their page goes, giving up the hand under way; then it is let go", () => {
  for (const mid of [false, true]) {
    const g = create(1.7e12, {}, TABLE), rules = g.debug.rules;
    const a = { id: 1, login: "a", display: "A" }, b = { id: 2, login: "b", display: "B" };
    let now = 1.7e12;
    for (const p of [a, b]) { g.join(p, now); g.message(p, { t: "sit", seat: rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now); }
    chooseG(g, [a], now);
    const chair = g.stateFor(b).you.seat;
    // In the hand at their turn, or between hands.
    if (mid) for (let guard = 0; guard < 4000 && !g.stateFor(b).game.legal; guard++) { now += 250; g.step(now); }
    else for (let guard = 0; guard < 4000 && rules.playing; guard++) { now += 250; g.step(now); }
    assert.equal(!!g.stateFor(b).game.legal, mid);
    assert.equal(g.message(b, poker.parse({ t: "walk" }), now), true);
    g.leave(b, now);
    if (mid) { g.step(now); assert.equal(rules.snapshot(null).seats[chair].inHand && !rules.snapshot(null).seats[chair].folded && rules.snapshot(null).turn === chair, false, "the turn passes at once"); }
    for (let guard = 0; guard < 4000 && rules.snapshot(null).seats[chair]?.state !== "sittingOut"; guard++) { now += 250; g.step(now); }
    const start = now;
    // Long past AWAY_MS and EMPTY_MS, hands dealt meanwhile: the chair is still theirs, sitting out.
    for (; now < start + 9 * 60000; now += 1000) g.step(now);
    assert.equal(rules.snapshot(null).seats[chair]?.state, "sittingOut", "held");
    for (; now < start + 11 * 60000; now += 1000) g.step(now);
    assert.equal(rules.snapshot(null).seats[chair], null, "let go after ten minutes");
  }
});

test("rule: a player whose page goes keeps the chair ten minutes, sitting out with the time left shown, and is dealt in again once back", () => {
  for (const mid of [false, true]) for (const back of [true, false]) {
    const at = `${mid ? "in a hand" : "between hands"}, ${back ? "back" : "gone"}`;
    const bank = memoryBank(), g = create(1.7e12, {}, TABLE, bank), rules = g.debug.rules;
    const a = { id: 1, login: "a", display: "A" }, b = { id: 2, login: "b", display: "B" };
    let now = 1.7e12;
    for (const p of [a, b]) { g.join(p, now); g.message(p, { t: "sit", seat: rules.snapshot(null).seats.indexOf(null), plan: "post", style: -1 }, now); }
    chooseG(g, [a], now);
    const chair = g.stateFor(a).you.seat, seat = () => rules.snapshot(null).seats[chair], seen = () => g.stateFor(b).game.seats[chair];
    const until = (done) => { for (let guard = 0; guard < 6000 && !done(); guard++) { now += 250; g.step(now); } assert.ok(done(), at); };
    until(() => mid ? !!g.stateFor(a).game.legal : !rules.playing);
    assert.equal(g.stateFor(a).you.host, true);
    const gone = now;
    g.leave(a, now);
    if (mid) { g.step(now); assert.equal(rules.snapshot(null).turn, chair, "the turn keeps its clock"); }
    now += AWAY_MS - 1; g.step(now);
    assert.equal(seen()?.heldUntil, undefined, "not held yet: a reload is back by now");
    until(() => seat()?.state === "sittingOut" && !seat().inHand);
    assert.deepEqual([seen().heldUntil, seen().login, g.stateFor(null).game.seats[chair].heldUntil], [gone + 10 * 60000, "a", undefined], "shown to signed-in pages alone");
    assert.deepEqual([g.stateFor(b).you.host, g.seatKept(1), g.seatKept(2) > 0], [true, gone + 10 * 60000, true], "the table goes to whoever is still at it");
    const stack = seat().stack + (seat().rack || 0);
    if (back) {
      for (; now < gone + 9 * 60000; now += 1000) g.step(now);
      g.join(a, now);
      assert.equal(seen().heldUntil, undefined);
      until(() => seat().inHand);
      assert.deepEqual([g.stateFor(a).you.seat, g.stateFor(b).you.host], [chair, true]);
      for (const end = now + 11 * 60000; now < end; now += 1000) g.step(now);
      assert.ok(seat() && !seat().bot || g.stateFor(a).you.seat < 0 && !stack, "and is not let go after");
    } else {
      for (; now < gone + 10 * 60000; now += 1000) { assert.ok(seat(), at); g.step(now); }
      now += 1000; g.step(now);
      assert.equal(seat(), null, "let go ten minutes after the page went");
      assert.deepEqual([g.seatKept(1), bank.wallets.get(1).chips], [0, stack], "its chips back with the player");
    }
  }
});

test("rule: a chair held for a page that went outlives a restart, and one with no chips or alone in a private room is let go as before", async () => {
  const stored = new Map(), h = harness({ stored });
  const a = (await h.player(1)).ws;
  await h.send(a, { t: "sit", seat: 3 });
  await h.settle(); await choose(h, [a]);
  // Someone looking on sees the chair held, then goes too.
  const w = (await h.player(9)).ws, left = h.clock.now;
  h.host.webSocketClose(a, 1006, "", false);
  for (let i = 0; i < 240 && last(w).game.seats[3].state !== "sittingOut"; i++) h.run(1000);
  assert.equal(last(w).game.seats[3].state, "sittingOut");
  h.host.webSocketClose(w, 1000, "", true);
  await h.alarms(left + 9 * 60000 - h.clock.now);
  // The object put to sleep meanwhile, and another made from its record as the page asks (/api/me), then joins.
  const again = harness({ stored, bank: h.bank, now: h.clock.now });
  await again.ready();
  assert.equal(again.host.seatKept(TABLE, 1), left + 10 * 60000);
  const b = (await again.player(1)).ws;
  assert.equal(last(b).you.seat, 3);
  again.run(60000);
  assert.notEqual(last(b).game.seats[3].state, "sittingOut", "dealt in again");
  // While a page is at the table no other is sent there: a second tab leaves the first in its chair.
  b.pinged = again.clock.now - 9000;
  assert.equal(again.host.seatKept(TABLE, 1), 0);
  b.pinged = null; again.clock.now += 26000;
  assert.ok(again.host.seatKept(TABLE, 1) > again.clock.now, "but one that has gone silent is a lost one");
  await again.send(b, { t: "walk" });
  again.clock.now += 26000;
  assert.equal(again.host.seatKept(TABLE, 1), 0, "nor one who walked off: their page keeps its own card");

  const g = create(1.7e12, {}, "poker:suite-p1:v1"), rules = g.debug.rules, p = { id: 2, login: "b", display: "B", mayHost: true };
  let now = 1.7e12;
  g.join(p, now); g.message(p, { t: "sit", seat: 7, plan: "post", style: -1 }, now); g.message(p, keepRules(g.stateFor(p).setup), now);
  g.leave(p, now);
  assert.equal(g.seatKept(2), 0);
  now += EMPTY_MS + 1000; g.step(now);
  assert.equal(rules.snapshot(null).seats[7], null, "an empty private room closes as it did");
});

test("a walk during a hand at a table that is not kept, by the last page there, holds the seat its ten minutes", () => {
  const g = create(1.7e12, {}, "poker:suite-p1:v1"), rules = g.debug.rules;
  const b = { id: 2, login: "b", display: "B", mayHost: true }, guest = { id: 3, login: "c", display: "C" };
  let now = 1.7e12;
  g.join(b, now); g.join(guest, now);
  assert.ok(rules.snapshot(null).seats.every(s => !s), "private tables open empty");
  const sit = (seat, p = b) => g.message(p, { t: "sit", seat, plan: "post", style: -1 }, now);
  assert.equal(sit(9), false, "nine chairs, as at the public tables");
  sit(0, guest);
  assert.equal(g.stateFor(guest).you.seat, -1, "only someone who may host opens the game");
  assert.deepEqual([g.stateFor(guest).you.mayHost, g.stateFor(b).you.mayHost], [false, true]);
  sit(7);
  // Computer opponents asked for anyway are never seated: only the live guest gives a hand to walk away from.
  g.message(b, { ...keepRules(g.stateFor(b).setup), bots: 5 }, now);
  assert.equal(g.stateFor(b).setup.bots, 0);
  assert.ok(rules.snapshot(null).seats.every(s => !s?.bot), "live players only");
  sit(0, guest);
  for (let guard = 0; guard < 4000 && !g.stateFor(b).game.legal; guard++) { now += 250; g.step(now); }
  assert.ok(g.stateFor(b).game.legal, "in the hand, on turn");
  const chair = g.stateFor(b).you.seat;
  g.leave(guest, now);
  g.message(b, poker.parse({ t: "walk" }), now); g.leave(b, now);
  const start = now;
  for (; now < start + 9 * 60000; now += 1000) g.step(now);
  assert.ok(rules.snapshot(null).seats[chair] && !rules.snapshot(null).seats[chair].bot, "held past EMPTY_MS");
  for (; now < start + 11 * 60000; now += 1000) g.step(now);
  assert.equal(rules.snapshot(null).seats[chair], null, "let go after ten minutes");
});

test("DSB rescue commits contested actions with ownership, survives long idle, and never publishes companion tracks to guests", async () => {
  const name = gameName("dsb-rescue","dsb"), h = harness();
  const a = (await h.player(1,name)).ws, b = (await h.player(2,name)).ws;
  const initial = last(a).frame, dog = initial.dogs[0];
  assert.equal(initial.dogs.length,300);
  assert.deepEqual(initial,last(b).frame);
  assert.equal((await h.watcher(name)).res.status,403);
  const adopt = {t:"adopt",sequence:1,stray:dog.slice(0,2),breed:dog[2],name:"Buddy"};
  h.send(a,adopt); h.send(b,adopt); h.run(1000);
  assert.deepEqual(h.puts[0].sort(),["account:1","game"]);
  assert.equal(last(a).owner.result.ok,true);
  assert.equal(last(b).owner.result.reason,"stray unavailable");
  assert.deepEqual(last(b).delta.dogs[1],[dog[0]]);
  const next=globalThis.BL.rescueShared.applyDelta(initial,last(b).delta);
  assert.deepEqual(next,await h.host.summary(name));
  assert.equal(globalThis.BL.rescueShared.applyDelta(next,last(b).delta),null);
  const kept = last(a).owner.dog;
  const pose={t:"pose",dog:kept.id,zone:"dsb-outside",pose:{sequence:1,x:1,y:0,z:2,yaw:0,activity:"follow"}};
  h.send(a,pose);
  h.run(1000);
  const row = last(b).companions.companions[0];
  assert.equal(row.dog.name,"Buddy");
  assert.equal(row.bodyId,last(a).context.bodyId);
  assert.equal(row.bodyId,globalThis.BL.rescueShared.companionBody(last(b).context.epoch,row.generation,"p1"));
  assert.deepEqual(last(b).fuel,[null]);
  for(const fuel of [-2,101,0.5,"50",null])assert.equal(rescue.parse({...pose,fuel}),false);
  for(const fuel of [65,0,-1]){
    pose.pose.sequence++;
    h.send(a,{...pose,fuel});h.run(1000);
    assert.deepEqual(last(b).fuel,[fuel]);
    assert.deepEqual(last(a).fuel,[]);
  }
  assert.doesNotMatch(JSON.stringify(await h.host.summary(name)),/Buddy|companions|accountId|player:1|fuel/);
  h.send(b,{t:"zone",zone:"dsb-studio"});h.run(1000);
  assert.deepEqual(last(b).companions.companions,[]);
  assert.deepEqual(last(b).fuel,[]);
  const sim=h.host.game.save().sim;
  for(let i=0;i<513;i++)addTestPile(sim,[i,0,0]);
  assert.equal(sim.piles.length,512);
  const pile=sim.piles[0][0];
  const scoop={t:"scoop",sequence:2,pile};
  h.send(a,scoop);h.send(b,scoop);h.run(1000);h.send(a,scoop);
  assert.equal(last(a).owner.scooped,1);assert.equal(last(b).owner.scooped,0);
  for(const ws of [a,b])h.host.webSocketClose(ws,1000,"",true);
  h.run(1000);assert.equal(h.timers.length,0);
  const saved=h.stored.get("game").data.sim;
  const restart=harness({stored:h.stored,now:h.clock.now+90*86400000});await restart.ready();await restart.host.alarm();
  const again=(await restart.player(1,name)).ws;
  assert.deepEqual(last(again).owner.dog,kept);
  assert.equal(last(again).owner.scooped,1);
  assert.equal(restart.host.game.save().sim.clock,saved.clock);
  assert.deepEqual(last(again).frame.piles,saved.piles);
  assert.ok(!saved.piles.some(row=>row[0]===pile));
  assert.equal(restart.alarm.at,null);
  restart.send(again,{t:"release",sequence:3,dog:kept.id});restart.run(1000);
  restart.send(again,{t:"import",sequence:4,name:"Old copy",breed:2,stray:null});restart.run(1000);
  assert.equal(last(again).owner.dog,null);
  assert.equal(last(again).owner.result.reason,"already migrated");
  await restart.host.forgetAccount(name,1);assert.equal(restart.stored.has("account:1"),false);
});

test("DSB forwards session-scoped companion ids for both existing and new desk adoptions", async () => {
  const name=gameName(rescue.id,"dsb"), h=harness(), id=728115;
  const legacy={id:"adopted:"+id+":1:1",name:"Buddy",breed:1};
  h.stored.set("account:"+id,{dog:legacy,sequence:1,scooped:0,migrated:true});
  const a=(await h.player(id,name)).ws, b=(await h.player(938514,name)).ws;
  for (const sequence of [1,3]) {
    const dog=last(a).owner.dog;
    h.send(a,{t:"pose",dog:dog.id,zone:"dsb-outside",pose:{sequence,x:1,y:0,z:2,yaw:0,activity:"follow"}});
    h.run(1000);
    const row=last(b).companions.companions[0];
    assert.equal(row.dog.name,"Buddy");assert.match(row.dog.id,/^adopted:[0-9a-f-]{36}$/);
    assert.equal(JSON.stringify(row).includes(String(id)),false);
    if(sequence===1){
      h.send(a,{t:"release",sequence:2,dog:dog.id});h.run(1000);
      h.send(a,{t:"adopt",stray:null,sequence:3,name:"Buddy",breed:1});h.run(1000);
    }
  }
});

test("account deletion fences rescue joins before erasure, including an earlier session after a fresh sign-in", async () => {
  const DB=equipmentDatabase(), env={DB,SITE_ORIGIN:SITE};
  try {
    DB.sql.exec(readFileSync(new URL("../migrations/0019_rescue_deletion.sql",import.meta.url),"utf8"));
    const {token,session}=await equipmentAccount(DB,42);
    assert.equal(await rescue.admit(env,42,session.token_hash),true);
    let fenced=false;
    env.GAMES={idFromName:name=>({name}),get:()=>({forgetAccount:async(name)=>{
      if(name===gameName(rescue.id,"dsb"))fenced=!await rescue.admit(env,42,session.token_hash);
      return true;
    }})};
    const {worker}=routeFixture();
    const r=await worker.fetch(new Request(SITE+"/api/me",{method:"DELETE",headers:{origin:SITE,cookie:"__Host-obl_session="+token}}),env);
    assert.equal(r.status,204);assert.equal(fenced,true);
    const fresh=await equipmentAccount(DB,42);
    assert.equal(await rescue.admit(env,42,session.token_hash),false);
    assert.equal(await rescue.admit(env,42,fresh.session.token_hash),true);
  } finally {DB.sql.close();}
});

test("a rescue reconnect reads ownership after its session check completes", async () => {
  const name=gameName(rescue.id,"dsb"), db=database("fixture"), h=harness({db});
  const a=(await h.player(42,name)).ws;
  let complete, started;
  const waiting=new Promise(resolve=>{started=resolve;});
  db.prepare=()=>({bind:()=>({first:()=>{started();return new Promise(resolve=>{complete=resolve;});}})});
  const joining=h.player(42,name);await waiting;
  h.send(a,{t:"adopt",sequence:1,stray:null,breed:1,name:"Buddy"});
  await h.settle();complete({});
  const b=(await joining).ws;
  assert.equal(last(b).owner.dog.name,"Buddy");assert.equal(last(b).owner.sequence,1);
});

test("permanent rescue admission honors account removal during a session check", async () => {
  let complete, started;
  const waiting=new Promise(resolve=>{started=resolve;});
  const db={prepare:()=>({bind:()=>({first:()=>{started();return new Promise(resolve=>{complete=resolve;});}})})};
  const h=harness({db}), name=gameName(rescue.id,"dsb");
  const joining=h.player(42,name);await waiting;
  assert.equal(await h.host.forgetAccount(name,42),true);
  complete({});assert.equal((await joining).res.status,503);
  db.prepare=()=>({bind:()=>({first:async()=>null})});
  assert.equal((await h.player(42,name)).res.status,403);
  assert.equal(h.host.sockets.size,0);assert.equal(h.stored.has("account:42"),false);
});

test("DSB rescue write failure withholds the receipt and cannot commit half an adoption", async () => {
  const name=gameName("dsb-rescue","dsb"), h=harness();
  const ws=(await h.player(1,name)).ws, d=last(ws).frame.dogs[0];
  h.failing.put=true;
  h.send(ws,{t:"adopt",sequence:1,name:"Pip",breed:d[2],stray:d.slice(0,2)});
  await h.settle();
  assert.equal(h.aborts.length,1);
  assert.equal(last(ws).owner.dog,null);
  assert.equal(h.stored.size,0);
});

test("rescue is offered and routed only on an enabled Worker; guests stay local", async () => {
  const {worker}=routeFixture({cast:CAST}), env={SITE_ORIGIN:SITE,GAMES:{}};
  const offerings=async e=>(await (await worker.fetch(new Request(SITE+"/api/me"),e)).json()).games;
  assert.equal((await offerings(env)).includes(rescue.id),false);
  assert.equal((await offerings({...env,DSB_RESCUE:"1"})).includes(rescue.id),true);
  const req=new Request(SITE+"/game/dsb-rescue/dsb",{headers:{origin:SITE,upgrade:"websocket"}});
  assert.equal((await worker.fetch(req,env)).status,404);
  assert.equal((await worker.fetch(req,{...env,DSB_RESCUE:"1"})).status,401);
  assert.equal((await worker.fetch(new Request(SITE+"/api/games/dsb-rescue"),{...env,DSB_RESCUE:"1"})).status,404);
});

test("legacy adoption imports once, and the host creates a single pile for a companion squat", async () => {
  const name=gameName(rescue.id,"dsb"), h=harness(), a=(await h.player(1,name)).ws;
  const migrate={t:"import",name:"Legacy pup",breed:3,stray:null,sequence:1};
  h.send(a,migrate);h.run(1000);
  const dog=last(a).owner.dog;
  assert.equal(dog.name,"Legacy pup");
  const before=h.host.game.save().sim.nextPile;
  const pose={sequence:1,x:12.5,y:1,z:0,yaw:0,activity:"poop"};
  h.send(a,{t:"pose",dog:dog.id,zone:"dsb-outside",pose});
  h.send(a,{t:"pose",dog:dog.id,zone:"dsb-outside",pose:{...pose,sequence:2}});
  assert.equal(h.host.game.save().sim.nextPile,before+1);
  assert.deepEqual(h.stored.get("game").data.sim.piles.at(-1),[before,1250,100,0]);
  assert.equal(h.stored.get("account:1").dog.id,dog.id);
});

// The aquarium Room's own suite methods over a table's harness, in place of the object they run in: `cross` is a crossing
// or an invitation as that Room makes it, `calls` what reached the table's object for one, `views` each view it took.
const suiteRoom = (h) => {
  const source = readFileSync(new URL("../src/room.js", import.meta.url), "utf8").replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "").replace("export class Room", "class Room") + "\nglobalThis.Room = Room;";
  const context = { ...protocol, suiteHosting, DurableObject: class {}, CAST_ROWS: [], Date: class extends Date { static now() { return h.clock.now; } }, Map, Set, Promise, setTimeout, clearTimeout, console };
  runInNewContext(source, context);
  const room = Object.create(context.Room.prototype), calls = [], views = [], down = { on: false };
  const table = { changeSuite: async (...a) => { calls.push(["change", a[3], a[1]]); return structuredClone(await h.host.changeSuite(...a)); }, suiteLeft: async (...a) => { calls.push(["left", a[2], a[1]]); return h.host.suiteLeft(...a); } };
  Object.assign(room, { suiteViews: [], players: new Map(), updateVoice() {}, scheduleAlarm: async () => {}, env: { TEAM_IDS: "1, 4", GAMES: { idFromName: (n) => n, get: () => table } },
    ctx: { waitUntil() {}, storage: { put: async () => {} } } });
  const rpc = (method) => async (...a) => { if (down.on) throw new Error("unreachable"); return structuredClone(await room[method](...structuredClone(a))); };
  const told = rpc("suiteChanged");
  h.host.env.ROOM = { getByName: () => ({ suitePresent: async (id, index) => { const o = room.suiteViews[index]?.occupants?.find((q) => q.id === id); if (o) o.table = true; return true; },
    suiteChanged: async (v) => { await told(v); views.push(structuredClone(v)); }, suiteGoverned: rpc("suiteGoverned") }) };
  return { room, calls, views, down, cross: (index, id, op, arg = null, generation = 1) => room.changeSuite(index, id, generation, op, arg) };
};

// Both doors and tables use the real membership tables. The game still deals with
// the same in-memory chip bank and clock as the other Ember Den checks.
const suitePilot = async (t, nearExpiry = false) => {
  const db = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => db.raw.close());
  const h = harness({ db, bank: rich(1, 2, 3, 4) }), name = gameName("poker", "suite-p1");
  t.mock.method(Date, "now", () => h.clock.now);
  await h.ready();
  const r = suiteRoom(h);
  h.host.env.OOGA_PLUS_POKER = "1";
  Object.assign(r.room.env, { DB: db, OOGA_PLUS_POKER: "1" });
  for (let id = 1; id <= RULES.SUITE_SEATS + 1; id++)
    await upsertPlayerFromGitHub(db, { id, login: "p" + id });
  const term = await bindTerm(db, { playerId: 2, origin: "suite-pilot", source: "payment", offer: "monthly-v1" });
  const grant = new Date(h.clock.now);
  if (nearExpiry) grant.setUTCMonth(grant.getUTCMonth() - 1);
  await recordTermEvent(db, term, "grant", grant.getTime() + (nearExpiry ? 15000 : 0));
  const enter = async id => {
    const view = await r.cross(0, id, "enter", null, r.room.suiteViews[0]?.generation || 0);
    assert.ok(view.ok);
    return (await h.player(id, name)).ws;
  };
  const sit = (ws, seat) => h.send(ws, { t: "sit", seat, plan: "look", mayHost: true, id: 1 });
  const start = (ws, locked = true) => h.send(ws, { ...keepRules(last(ws).setup), private: locked });
  const expire = () => recordTermEvent(db, term, "reverse", h.clock.now);
  return { db, h, r, name, enter, sit, start, expire };
};

check("contract: a paid suite host can open a private game without becoming Team, then free guests keep the game after lapse", async t => {
  const { db, h, r, name, enter, sit, expire } = await suitePilot(t);
  const host = await enter(2), guest = await enter(3);
  const room = r.room, messages = [];
  const visitor = { id: 2, ws: {}, body: "ooga", zone: "emberden-aquarium", x: -27, y: -7.8, z: 0,
    suite: { index: 0, generation: room.suiteViews[0].generation } };
  room.players.set(2, visitor);
  room.send = (_, msg) => messages.push(msg);
  room.sendSuite(visitor, room.suiteViews[0]);
  await h.settle();
  assert.equal(messages.at(-1).mayHost, true);
  assert.equal(messages.at(-1).table, false);
  const generation = visitor.suite.generation;
  room.suiteViews[1] = { index: 1, host: 2 };
  assert.equal(room.suitePresent(2, 0, generation), true);
  assert.equal(room.suitePresent(2, 0, generation, true), false);
  room.suiteViews.pop();
  assert.equal(room.suitePresent(2, 0, generation, true), true);
  room.players.clear();
  assert.equal(teamMember(h.host.env, 2), false);
  assert.equal(last(guest).you.mayHost, false);
  await sit(guest, 0);
  assert.equal(last(guest).you.seat, -1);
  // Walk the hosted page's chair and rules actions through the game socket.
  let state, pending, received = 0;
  const window = { BL: { pokerRules: RULES, pokerCarry: CARRY, net: { state: { me: { id: 2 }, games: ["poker"] } },
    gameNet: { open(kind, venue, opts) {
      assert.equal(kind, "poker");
      assert.equal(venue, "suite-p1");
      state = opts.state;
      return { id: 2, state: "live", send(m) { pending = h.send(host, m); return true; }, close() {} };
    } } } };
  runInNewContext(readFileSync(new URL("../../src/js/poker-live.js", import.meta.url), "utf8"), {
    window, URLSearchParams, setInterval, clearInterval, location: { search: "" },
    fetch: async () => ({ ok: true, json: async () => ({ venues: {} }) }),
  });
  const notices = [], retry = [], refused = [];
  const live = window.BL.pokerLive.create(again => { if (again) retry.push(live.setup.awaiting); }, (text, chair) => { notices.push(text); refused.push(chair); }, null, undefined,
    () => false, () => 0, () => messages.at(-1));
  t.after(() => live.dispose());
  const flush = async () => {
    await pending;
    while (received < host.sent.length) {
      const msg = host.sent[received++];
      if (msg.t === "state") state(msg);
    }
  };
  await live.connect(live.tables.length - 1);
  assert.equal(live.mayHost, true);
  live.openRoom(true);
  await flush();
  const roomBinding = h.host.env.ROOM;
  const unavailable = { getByName() { throw Error("offline"); } };
  h.host.env.ROOM = unavailable;
  live.action("seat", { seat: 1, plan: "look" });
  await flush();
  assert.deepEqual(refused, [true], "a refused first chair clears the pending claim");
  assert.match(notices[0], /Try again/);
  h.host.env.ROOM = roomBinding;
  live.action("seat", { seat: 1, plan: "look" });
  await flush();
  assert.ok(live.host && live.setup.awaiting);
  await sit(guest, 0);
  // A temporary outage leaves the choice open and the notice private.
  h.host.env.ROOM = unavailable;
  live.action("setup", { ...live.setup, private: true });
  await flush();
  assert.ok(live.setup.awaiting && !live.setup.private);
  assert.match(notices[1], /Try again/);
  assert.deepEqual(retry, [true], "the scene reopens the initial draft");
  assert.deepEqual(refused, [true, false], "a setup retry keeps the chair");
  // The guest saw only the denial for their own earlier attempt at the first chair.
  assert.deepEqual(guest.sent.filter(m => m.suiteStart).map(m => m.suiteStart), ["denied"]);
  h.host.env.ROOM = roomBinding;
  live.action("setup", { ...live.setup, private: true });
  await flush();
  assert.equal(live.setup.private, true);
  assert.equal(notices.length, 2);
  await h.settle();
  assert.ok(last(guest).setup.private && !last(guest).setup.awaiting);
  assert.equal((await r.cross(0, 5, "enter")).ok, false);
  const row = db.raw.prepare("SELECT * FROM ooga_plus_hosting").get();
  assert.deepEqual([row.player_id, row.action, row.closed, row.used_ms, row.used_bytes], [2, "suite.host", 1, 0, 0]);
  assert.doesNotMatch(JSON.stringify([messages, guest.sent, host.sent]), /paidThrough|suite\.host|payment|moderator|request_key|reserved_bytes/);
  await expire();
  h.host.webSocketClose(host);
  const back = (await h.player(2, name)).ws;
  assert.equal(last(back).you.mayHost, false);
  assert.equal(last(back).you.seat, 1);
  await h.send(back, { t: "stand" });
  await h.settle();
  assert.ok(last(guest).you.host && last(guest).setup.private);
  await h.send(guest, { t: "stand" });
  await h.settle();
  assert.equal(last(guest).setup.hosted, false);
  assert.equal(r.room.suiteViews[0].locked, false);
  assert.equal(h.bank.wallets.get(2).chips, 100000);
  await sit(back, 1);
  assert.equal(last(back).you.seat, -1);
});

check("playthrough: expiry in a suite tournament leaves the winner and the original chip totals intact", async t => {
  const { h, enter, sit, db } = await suitePilot(t, true);
  const host = await enter(2), guest = await enter(3);
  await sit(host, 0);
  await h.send(host, { ...keepRules(last(host).setup), stack: 1000, start: 0, every: 5, rebuys: false });
  await h.send(guest, { t: "sit", seat: 1, plan: "post" });
  await h.settle();
  h.run(10000);
  assert.ok(last(host).setup.tourney.started);
  assert.ok((await readCoverage(db, 2, h.clock.now)).active);
  h.run(5000);
  assert.equal((await readCoverage(db, 2, h.clock.now)).active, false);
  // No metering read or write is needed even if the entire admission table is unavailable.
  db.raw.exec("DROP TABLE ooga_plus_hosting");
  for (let i = 0; i < 1200 && !last(host).setup.last; i++) {
    for (const ws of [host, guest]) {
      ws.pinged = h.clock.now;
      const { game } = last(ws), legal = game.legal;
      if (legal) await h.send(ws, { t: "act", a: legal.max > game.currentBet ? "raise" : "call",
        n: legal.max, h: game.hand, v: game.version });
    }
    h.run(250);
  }
  assert.equal(last(host).setup.last?.chips, 2000);
  assert.equal(last(host).setup.scores.reduce((sum, score) => sum + score.out, 0), 2000);
  assert.deepEqual([2, 3].map(id => h.bank.wallets.get(id).chips), [100000, 100000]);
});

check("rule: a stale seat offer, a lapsed setup and a suspended Team member cannot open a suite", async t => {
  const { db, h, r, enter, sit, start, expire } = await suitePilot(t);
  const host = await enter(2), team = await enter(1), other = await enter(4);
  await sit(host, 1);
  await sit(team, 0);
  await expire();
  await start(host);
  assert.equal(last(host).you.seat, -1);
  assert.ok(last(team).you.host && last(team).setup.awaiting);
  db.raw.exec("UPDATE players SET banned_at=1 WHERE id IN (1,4)");
  await start(team);
  await sit(other, 1);
  assert.equal(last(other).you.seat, -1);
  assert.equal(last(team).setup.hosted, false);
  assert.equal(r.room.suiteViews[0].locked, false);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM ooga_plus_hosting").get().n, 0);
});

check("regression: an unavailable suite hint allows another chair check and a lost close retains the setup", async t => {
  const { db, h, r, enter, sit, start } = await suitePilot(t);
  const prepare = db.prepare.bind(db);
  const read = t.mock.method(db, "prepare", sql => {
    if (sql.includes("ooga_plus_")) throw Error("temporary outage");
    return prepare(sql);
  });
  const ws = await enter(2);
  assert.equal(last(ws).you.retryHost, true);
  assert.equal(last(ws).you.mayHost, false);
  const room = r.room, visitor = { id: 2, ws: {}, zone: "emberden-aquarium" }, messages = [];
  room.players.set(2, visitor);
  room.send = (_, msg) => messages.push(msg);
  room.sendSuite(visitor, room.suiteViews[0]);
  await h.settle();
  assert.equal(messages.at(-1).retryHost, true);
  assert.equal(messages.at(-1).mayHost, false);
  room.players.clear();
  read.mock.restore();
  await sit(ws, 0);
  assert.ok(last(ws).you.host && !last(ws).you.retryHost);
  const hold = await suiteHosting.reserve(h.host.env, 2);
  assert.equal(hold.state, "reserved");
  await start(ws);
  assert.equal(ws.sent.at(-1).suiteStart, "retry");
  assert.ok(last(ws).you.host && last(ws).setup.awaiting);
  h.clock.now = hold.stopAt + 1;
  await start(ws);
  assert.ok(last(ws).setup.private && !last(ws).setup.awaiting);
});

check("regression: a returning eligible suite guest can choose the first rules if the host stood during reconnect", async t => {
  const { db, h, name, enter, sit, start } = await suitePilot(t);
  const host = await enter(1), guest = await enter(2);
  await sit(host, 0);
  await sit(guest, 1);
  h.host.webSocketClose(guest);
  await h.send(host, { t: "stand" });
  await h.settle();
  const back = (await h.player(2, name)).ws;
  assert.equal(last(back).you.seat, 1);
  assert.ok(last(back).you.host && last(back).setup.awaiting);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM ooga_plus_hosting").get().n, 0);
  await start(back);
  assert.ok(last(back).setup.private && !last(back).setup.awaiting);
  assert.equal(db.raw.prepare("SELECT player_id FROM ooga_plus_hosting").get().player_id, 2);
});

check("regression: two simultaneous first suite chairs seat a host and a guest", async t => {
  const { h, enter, sit } = await suitePilot(t);
  const one = await enter(1), two = await enter(2);
  const held = Promise.withResolvers(), original = h.host.env.ROOM;
  h.host.env.ROOM = { getByName: () => ({ suitePresent: () => held.promise }) };
  const second = sit(two, 1);
  h.host.env.ROOM = original;
  await sit(one, 0);
  held.resolve(true);
  await second;
  assert.ok(last(one).you.host && last(one).setup.awaiting);
  assert.equal(last(two).you.host, false);
  assert.equal(last(two).you.seat, 1);
});

check("rule: Team uses the same admission slots and full suite as a subscriber, and failed checks leave no game", async t => {
  const { db, h, enter, sit, start } = await suitePilot(t);
  const team = await enter(1);
  await sit(team, 0);
  const sockets = [];
  for (let i = 1; i <= RULES.SUITE_SEATS; i++) {
    const ws = await enter(i + 1);
    await sit(ws, i < RULES.SUITE_SEATS ? i : -1);
    sockets.push(ws);
  }
  assert.equal(last(sockets.at(-1)).you.seat, -1);
  const slots = protocol.pokerSuites.SUITE_COUNT, busy = [];
  const meter = createHostingMeter({ version: 1, limits: { "suite.host": { slots } } });
  const ctx = { eligible: true, capacity: true, viewers: 0 };
  for (let id = 3; id < slots + 3; id++) {
    const env = { DB: db, TEAM_IDS: String(id) };
    const ticket = await meter.preview(env, { id, action: "suite.host", session: "busy-" + id }, ctx);
    const slot = await meter.reserve(env, ticket, ctx);
    assert.equal(slot.state, "reserved");
    busy.push(slot);
  }
  await start(team);
  assert.ok(last(team).setup.awaiting && !last(team).setup.private);
  assert.equal(team.sent.at(-1).suiteStart, "retry");
  assert.ok(!sockets.some(ws => ws.sent.some(m => m.suiteStart)));
  await meter.close(db, busy[0]);
  await start(team, false);
  await h.settle();
  assert.equal(last(team).setup.awaiting, false);
  assert.equal(db.raw.prepare("SELECT closed FROM ooga_plus_hosting WHERE player_id=1").get().closed, 1);
  assert.equal(last(sockets[0]).you.seat, 1);
});

check("rule: rollback ignores a suite offer retained before the first rules", async t => {
  const { h, name, enter, sit } = await suitePilot(t);
  const host = await enter(2);
  await sit(host, 0);
  assert.ok(last(host).setup.awaiting && last(host).you.mayHost);
  const legacy = harness({ stored: h.stored, bank: h.bank, now: h.clock.now });
  await legacy.ready();
  suiteRoom(legacy);
  const back = (await legacy.player(2, name)).ws;
  assert.equal(last(back).you.mayHost, false);
  await legacy.send(back, { ...keepRules(last(back).setup), private: true });
  await legacy.settle();
  assert.ok(!last(back).setup.hosted && !last(back).setup.private);
  assert.equal(last(back).you.seat, -1);
});

check("rule: a delayed suite choice is stale even if the turn to set rules comes back to its sender", async t => {
  const { h, db, enter, sit, start } = await suitePilot(t);
  const host = await enter(2), team = await enter(1);
  await sit(host, 0);
  await sit(team, 1);
  await h.settle();
  const held = Promise.withResolvers(), original = h.host.env.ROOM;
  h.host.env.ROOM = { getByName: () => ({ suitePresent: () => held.promise }) };
  const pending = start(host);
  h.host.env.ROOM = original;
  const keep = () => { host.pinged = team.pinged = h.clock.now; };
  h.run(62000, keep);
  assert.ok(last(team).you.host);
  h.run(60000, keep);
  assert.ok(last(host).you.host);
  held.resolve(true);
  await pending;
  assert.ok(last(host).setup.awaiting && !last(host).setup.private);
  assert.equal(db.raw.prepare("SELECT COUNT(*) AS n FROM ooga_plus_hosting").get().n, 0);
  await start(host);
  assert.equal(last(host).setup.private, true);
});

check("rule: a delayed suite setup cannot lock the door after its host stands or a replacement socket arrives", async t => {
  const { h, name, enter, sit, start } = await suitePilot(t);
  const host = await enter(2);
  await sit(host, 1);
  const held = Promise.withResolvers(), original = h.host.env.ROOM;
  h.host.env.ROOM = { getByName: () => ({ suitePresent: () => held.promise }) };
  const pending = start(host);
  await h.send(host, { t: "stand" });
  h.host.env.ROOM = original;
  const next = (await h.player(2, name)).ws;
  await sit(next, 1);
  held.resolve(true);
  await pending;
  assert.ok(last(next).setup.awaiting && !last(next).setup.private);
  await start(next);
  assert.equal(last(next).setup.private, true);
});

test("an unlocked suite stays the aquarium room's: its table is untouched until someone opens a game, and takes the door only as a private game locks it", async () => {
  const h = harness({ bank: rich(1, 2, 3) }), name = gameName("poker", "suite-p1");
  await h.ready();
  const r = suiteRoom(h), view = () => r.room.suiteViews[0];
  for (const id of [1, 2, 3]) assert.ok((await r.cross(0, id, "enter", null, 0)).ok);
  assert.ok((await r.cross(0, 3, "leave")).ok);
  assert.deepEqual([r.calls, h.stored.size, h.host.name], [[], 0, ""], "walking in and out wakes no other object");
  assert.deepEqual([view().members, view().locked, view().played], [[1, 2], false, false]);
  const a = (await h.player(1, name)).ws, b = (await h.player(2, name)).ws;
  await h.send(a, { t: "sit", seat: 1, plan: "look" });
  await h.settle();
  assert.deepEqual([view().host, view().locked, view().played], [1, false, true], "a game being set up is the room's to know, its door still its own");
  assert.deepEqual(h.stored.get("privateSuite").state.occupants, []);
  assert.ok((await r.cross(0, 3, "enter")).ok);
  assert.ok((await r.cross(0, 2, "leave")).ok);
  await h.settle();
  assert.deepEqual(r.calls, [["left", "leave", 2]], "only someone who was at the table is told to it");
  assert.equal(b.closed.reason, "suite closed");
  // The lock: the session moves over whole, and from then on the table answers for the door.
  await h.send(a, { ...keepRules(last(a).setup), private: true });
  await h.settle();
  assert.deepEqual([view().locked, view().guests, h.host.suite.locked], [true, [1, 3], true]);
  assert.equal((await r.cross(0, 2, "enter")).ok, false);
  assert.deepEqual(r.calls.at(-1), ["change", "enter", 2]);
  // And back, once the game is over.
  await r.room.suiteChanged(await r.cross(0, 3, "leave"));
  await r.room.suiteChanged(await r.cross(0, 1, "leave"));
  await h.settle();
  assert.deepEqual([view().locked, view().host, view().members], [false, 0, []]);
  const before = r.calls.length;
  assert.ok((await r.cross(0, 2, "enter", null, 0)).ok);
  assert.deepEqual([r.calls.length, view().generation], [before, 2]);
});

test("regression: a guest who came in through a locked door still gives up their seat by walking out once the room is public again", async () => {
  const h = harness({ bank: rich(1, 2) }), name = gameName("poker", "suite-p6");
  await h.ready();
  const r = suiteRoom(h), cross = async (id, op, arg, generation) => { const said = await r.cross(5, id, op, arg, generation); await r.room.suiteChanged(said); return said; };
  await cross(1, "enter", null, 0);
  const a = (await h.player(1, name)).ws;
  await h.send(a, { t: "sit", seat: 1, plan: "look" });
  await h.send(a, { ...keepRules(last(a).setup), private: true });
  await h.settle();
  await cross(1, "allow", 2);
  assert.ok((await cross(2, "enter")).ok);
  const b = (await h.player(2, name)).ws;
  await h.send(b, { t: "sit", seat: 0, plan: "look" });
  assert.equal(last(b).you.seat, 0);
  await h.send(a, { ...keepRules(last(a).setup), private: false });
  await h.settle();
  assert.deepEqual([r.room.suiteViews[5].locked, r.room.suiteViews[5].occupants.map((o) => !!o.table)], [false, [true, true]]);
  await cross(2, "leave");
  await h.settle();
  assert.deepEqual(r.calls.at(-1), ["left", "leave", 2]);
  assert.equal(b.closed.reason, "suite closed");
  assert.equal(last(a).game.seats[0], null, "and the others are told at once");
});

test("a suite's lock that cannot reach the aquarium room is asked for again, and lets nobody past meanwhile", async () => {
  const h = harness({ bank: rich(1, 2) }), name = gameName("poker", "suite-p5");
  await h.ready();
  const r = suiteRoom(h);
  for (const id of [1, 2]) await r.cross(4, id, "enter", null, 0);
  const a = (await h.player(1, name)).ws;
  await h.send(a, { t: "sit", seat: 1, plan: "look" });
  await h.settle();
  r.down.on = true;
  await h.send(a, { ...keepRules(last(a).setup), private: true });
  await h.settle();
  assert.deepEqual([r.room.suiteViews[4].locked, h.host.suite.locked, h.host.suite.due], [false, false, "open"]);
  r.down.on = false;
  // The room took the lock but its answer was lost: the table asks again and is handed the same session.
  await r.room.suiteGoverned(4, 1, true);
  h.clock.now += 6000;
  assert.equal((await r.cross(4, 3, "enter")).ok, false);
  await h.settle();
  assert.deepEqual([h.host.suite.locked, h.host.suite.due, h.host.suite.whitelist.slice().sort()], [true, "", [1, 2]]);
});

test("whoever drops out of an unlocked suite keeps their place a minute, then is forgotten", () => {
  const S = protocol.pokerSuites, at = 1e6;
  let v = S.openDoor(undefined, 2, 7, 0, "enter", at).view;
  v = S.openDoor(v, 2, 7, 1, "disconnect", at + 10).view;
  assert.deepEqual([v.members, v.occupants.length, S.openDeadline(v)], [[], 1, at + 10 + S.HOST_GRACE]);
  assert.deepEqual(S.expireOpen(v, 2, S.openDeadline(v)).occupants, []);
  assert.equal(S.openDoor(v, 2, 7, 1, "allow", at).ok, false, "nobody administers an unlocked room");
});

test("an unlocked suite admits anyone, a private game locks it to its guest list, and it unlocks as the game ends", async () => {
  const h=harness({bank:rich(1,2,3,4,5)}),name=gameName("poker","suite-p1");
  await h.ready();
  const r=suiteRoom(h),present=h.host.env.ROOM;
  const command=async(id,op,arg,generation=1)=>{const said=await r.cross(0,id,op,arg,generation);await r.room.suiteChanged(said);return said;};
  assert.equal((await h.watcher(name)).res.status,403);
  h.host.env.ROOM={getByName:()=>({suitePresent:async()=>false})};
  assert.equal((await h.player(2,name)).res.status,403,"no table without walking in");
  h.host.env.ROOM=present;
  // Two walk in on the view of the empty room: both join the one session.
  const [first,second]=await Promise.all([command(2,"enter",null,0),command(1,"enter",null,0)]);
  assert.ok(first.ok && second.ok);
  assert.deepEqual([second.generation,second.locked,second.host],[1,false,0]);
  assert.equal((await command(2,"invite","c".repeat(64))).ok,false,"nobody administers an unhosted room");
  const a=(await h.player(1,name)).ws,b=(await h.player(2,name)).ws;
  await h.send(b,{t:"sit",seat:0,plan:"look"});
  assert.equal(last(b).you.seat,-1);assert.equal(last(b).you.mayHost,false);
  await h.send(a,{t:"sit",seat:1,plan:"look"});
  assert.ok(last(a).you.host && last(a).setup.awaiting && last(a).you.mayHost);
  await h.send(b,{t:"sit",seat:0,plan:"look"});
  assert.equal(last(b).you.seat,0,"anyone sits once a host has");
  await h.send(a,{...keepRules(last(a).setup),private:true});
  await h.settle();
  assert.equal(last(b).setup.private,true);
  assert.deepEqual([r.room.suiteViews[0].locked,r.room.suiteViews[0].host],[true,1]);
  assert.equal((await command(3,"enter")).ok,false,"invite only");
  assert.ok((await command(2,"leave")).ok);
  assert.ok((await command(2,"enter")).ok,"whoever was in the room as it locked may come back");
  const token="d".repeat(64);
  assert.equal((await command(2,"invite",token)).ok,false);
  assert.equal((await command(1,"invite",token)).ok,true);
  assert.equal((await command(3,"redeem",token)).ok,true);
  assert.equal((await command(5,"redeem",token)).ok,false,"an invitation is one account's");
  assert.ok((await command(3,"enter")).ok);
  const c=(await h.player(3,name)).ws;
  assert.equal((await command(1,"revoke",token)).ok,true);
  assert.equal(c.closed.reason,"suite closed");
  assert.equal((await command(3,"enter")).ok,false);
  assert.equal(await h.host.summary(name),null);
  assert.equal(h.host.inspectState().game,undefined);
  const left=await command(1,"leave");
  assert.deepEqual([left.locked,left.host],[false,0],"its only player gone, the room unlocks");
  assert.deepEqual(h.stored.get("privateSuite").state.invites,[]);
  assert.ok((await command(5,"enter",null,0)).ok);
});

test("the choice of a suite's rules passes only to someone who may host, and a game under way to whoever sat longest", async () => {
  const bank=rich(1,2,4),h=harness({bank}),name=gameName("poker","suite-p3");
  await h.ready();
  const r=suiteRoom(h);
  const ws={};
  for(const id of [1,2,4]){await r.cross(2,id,"enter");ws[id]=(await h.player(id,name)).ws;}
  for(const id of [1,2,4])await h.send(ws[id],{t:"sit",seat:id,plan:"look"});
  await h.send(ws[1],{t:"stand"});
  assert.equal(last(ws[4]).you.host,true);assert.equal(last(ws[2]).you.host,false);
  await h.send(ws[4],{...keepRules(last(ws[4]).setup),private:true});
  await h.send(ws[4],{t:"stand"});
  await h.settle();
  assert.equal(last(ws[2]).you.host,true);
  assert.deepEqual([h.host.suite.host,h.host.suite.locked],[2,true]);
  const resumed=harness({stored:h.stored,now:h.clock.now});
  await resumed.ready();
  assert.equal(protocol.pokerSuites.suiteAdmin(resumed.host.suite,2),true);
  assert.equal(protocol.pokerSuites.suiteAdmin(resumed.host.suite,1),false);
  assert.deepEqual(Object.keys(protocol.pokerSuites.summary(h.host.suite,2)).sort(),["generation","index","locked","opened","revision"]);
});

test("the team is the accounts TEAM_IDS names, and nobody without it",()=>{
  assert.ok(teamMember({TEAM_IDS:"7, 12"},12) && mayHost({TEAM_IDS:"7, 12"},7));
  for(const [env,id] of [[{},7],[{TEAM_IDS:""},0],[{TEAM_IDS:"7,12"},1],[{TEAM_IDS:"7,,"},0]])assert.equal(mayHost(env,id),false);
});

test("private voice stays inside an admitted generation, but for voice links, which pass its door both ways", () => {
  const players=[1,2,3,4].map(id=>({id,body:"p"+id,zone:"emberden-aquarium",voice:{track:"mic",sub:"sub"},
    suite:id===4?null:{index:0,generation:id===3?2:1}}));
  const links=new Map([[1,new Set([4])],[4,new Set([1])]]);
  const apart=protocol.voicePeers(players),peers=protocol.voicePeers(players,null,links);
  assert.deepEqual([1,2,3,4].map(id=>apart.get(id)),[[2],[1],[],[]]);
  assert.deepEqual([1,2,3,4].map(id=>peers.get(id)),[[2,4],[1],[],[1]],"linked, 1 and 4 hear each other; nobody else gains either");
  links.get(4).delete(1);
  assert.deepEqual(protocol.voicePeers(players,null,links).get(1),[2],"one ask is no link");
});

test("six High Rollers venues require the current visit for admission and again when taking a seat",async()=>{
  for(const [kind,count] of [["poker",4],["blackjack",2]])for(let i=1;i<=count;i++){
    const h=harness({bank:rich(1)}),name=gameName(kind,"hr-"+(kind==="poker"?"p":"b")+i);
    await h.ready();
    let allowed=false;
    const split = i % 2 === 0;
    if (split) Object.assign(h.host.env, { ENVIRONMENT: "staging", DESTINATION_ADMISSION: "1", DESTINATION_CASINO: "1" });
    h.host.env.ROOM={getByName:owner=>{
      assert.equal(owner,split?"emberden-casino":"island");
      return {deckGuest:id=>Promise.resolve(allowed && id===1)};
    }};
    assert.equal((await h.watcher(name)).res.status,403);
    assert.equal((await h.player(1,name)).res.status,403);
    allowed=true;
    const {ws}=await h.player(1,name);
    assert.ok(ws);assert.equal(await h.host.summary(name),null);
    if(kind==="poker")assert.equal(last(ws).table,TABLE_COUNT+3+i);
    allowed=false;await h.send(ws,{t:"sit",seat:0});
    assert.equal(ws.closed.reason,"visit ended");
  }
  for(const venue of ["hr-b3","hr-b4"])assert.equal(gameName("blackjack",venue),"");
});

test("a private hand plays with the room's own chips, hides hole cards from admitted spectators and settles a revoked seat",async()=>{
  const bank=rich(1,2,3),h=harness({bank}),name=gameName("poker","suite-p4");
  await h.ready();
  const r=suiteRoom(h),views=r.views;
  const change=async(id,op,arg)=>{const said=await r.cross(3,id,op,arg);await r.room.suiteChanged(said);return said;};
  for(const id of [1,2,3])await change(id,"enter");
  const a=(await h.player(1,name)).ws,b=(await h.player(2,name)).ws,c=(await h.player(3,name)).ws;
  await h.send(a,{t:"sit",plan:"post"});
  await h.send(a,{t:"setup",blinds:0,act:30,bots:0,stack:1000,private:true});
  await h.settle();
  await h.send(b,{t:"sit",plan:"post"});
  h.run(25000,()=>last(a).game.phase==="preflop");
  const spectated=last(c).game;
  assert.equal(spectated.phase,"preflop");
  assert.ok(spectated.seats.filter(s=>s && !s.bot).every(s=>s.cards.length===2 && s.cards.every(v=>v===null)));
  assert.equal((await change(1,"revoke",2)).ok,true);
  assert.equal(b.closed.reason,"suite closed");
  const revoked=last(a).game.seats[last(b).you.seat];
  assert.ok(revoked?.inHand && !revoked.folded,"revocation alone does not forfeit the guest’s hand");
  await change(1,"leave");await change(3,"leave");
  await h.alarms(180000);
  await h.settle();
  assert.equal(views.at(-1).locked,false);assert.deepEqual(views.at(-1).members,[]);
  const wallets=[...bank.wallets.values()];
  assert.ok(wallets.every(w=>w.chips===100000 && !Object.keys(w.play).length),"no player's total is drawn on or paid");
});

test("forgetAccount erases suite grants and redeemed invitations, and publishes the next host",async()=>{
  const h=harness({bank:rich(1,2,3)}),name=gameName("poker","suite-p2");
  await h.ready();
  const r=suiteRoom(h),views=r.views;
  const change=async(id,op,arg)=>{const said=await r.cross(1,id,op,arg);await r.room.suiteChanged(said);return said;};
  const digest="a".repeat(64);
  await change(1,"enter");await change(3,"enter");
  const a=(await h.player(1,name)).ws,c=(await h.player(3,name)).ws;
  await h.send(a,{t:"sit",seat:0,plan:"look"});
  await h.send(a,{...keepRules(last(a).setup),private:true});
  await h.settle();
  await h.send(c,{t:"sit",seat:1,plan:"look"});
  await change(1,"invite",digest);await change(2,"redeem",digest);
  await change(1,"allow",2);await change(2,"enter");
  assert.equal(await h.host.forgetAccount(name,2),true);
  const saved=h.stored.get("privateSuite").state;
  assert.deepEqual(saved.whitelist,[1,3]);
  assert.deepEqual(saved.invites,[]);
  assert.deepEqual(views.at(-1).members,[1,3]);
  assert.equal((await change(2,"enter")).ok,false);
  assert.equal(await h.host.forgetAccount(name,1),true);
  assert.equal(views.at(-1).host,3);
  assert.deepEqual(views.at(-1).members,[3]);
  assert.equal(h.stored.get("privateSuite").state.host,3);
  assert.equal(await h.host.forgetAccount(name,3),true);
  assert.deepEqual([views.at(-1).locked,views.at(-1).host,views.at(-1).members.length],[false,0,0]);
});

test("a high roller table's NPCs play from its own memory, which goes into its record and comes back after a restart; other tables keep none", () => {
  const HIGH = "poker:hr-p1:v1";
  const g = create(1.7e12, {}, HIGH, rich(1)), rules = g.debug.rules;
  const p1 = { id: 1, login: "p1", display: "One" };
  let now = 1.7e12;
  g.join(p1, now);
  const free = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((k) => !rules.snapshot(null).seats[k]);
  g.message(p1, { t: "sit", seat: free }, now);
  assert.equal(g.message(p1, { t: "setup", blinds: 0, act: 30, bots: 4, stack: RULES.HIGH_STACKS[0] }, now), true);
  assert.equal(rules.playing, true);
  for (let n = 0; n < 2000 && rules.snapshot(null).hand < 4; n++) { now += 1000; g.step(now); }
  assert.ok(rules.snapshot(null).hand >= 4, "hands are played");
  const kept = g.save().mind;
  assert.ok(kept && kept.people.some(([id]) => id === "u1"), "the person is remembered by their account");
  assert.equal(kept.people.length, 5, "and every NPC dealt in");
  const again = create(now, {}, HIGH, rich(1));
  again.restore(g.save(), now);
  assert.deepEqual(again.save().mind, kept, "a restarted table remembers");
  const plain = create(1.7e12, {}, TABLE, rich(2));
  plain.join({ id: 2, login: "p2", display: "Two" }, 1.7e12);
  plain.message({ id: 2, login: "p2", display: "Two" }, { t: "sit", seat: [0, 1, 2, 3, 4, 5, 6, 7, 8].find((k) => !plain.debug.rules.snapshot(null).seats[k]) }, 1.7e12);
  assert.equal("mind" in (plain.save() || {}), false, "a table downstairs keeps no mind");
});

test("a high roller table's mind keeps a person in its record only while they sit there, and an account deleted is erased from it at once", () => {
  const HIGH = "poker:hr-p1:v1";
  const g = create(1.7e12, {}, HIGH, rich(1, 2)), rules = g.debug.rules, mind = g.debug.mind;
  const p1 = { id: 1, login: "p1", display: "One" }, p2 = { id: 2, login: "p2", display: "Two" };
  const freeSeat = () => [0, 1, 2, 3, 4, 5, 6, 7, 8].find((k) => !rules.snapshot(null).seats[k]);
  const seated = (id) => rules.snapshot(null).seats.some((s) => s && s.id === id);
  const kept = () => g.save().mind.people.map(([id]) => id);
  let now = 1.7e12;
  const until = (done) => { for (let n = 0; n < 3000 && !done(); n++) { now += 1000; g.step(now); } assert.ok(done()); };
  g.join(p1, now); g.join(p2, now);
  g.message(p1, { t: "sit", seat: freeSeat() }, now);
  g.message(p1, { t: "setup", blinds: 0, act: 30, bots: 3, stack: RULES.HIGH_STACKS[0] }, now);
  g.message(p2, { t: "sit", seat: freeSeat() }, now);
  until(() => rules.snapshot(null).hand >= 4 && mind.read("u2").hands > 0);
  assert.ok(kept().includes("u1") && kept().includes("u2"), "both seated players are kept");
  g.message(p2, { t: "stand" }, now);
  until(() => !seated("u2"));
  assert.ok(!kept().includes("u2"), "one who stood is left out of the record");
  assert.ok(!JSON.stringify(g.save().mind.hand || {}).includes('"u2"'), "and out of the hand it holds");
  g.forget(2, now);
  assert.equal(mind.read("u2").hands, 0, "a deleted account is forgotten by the object too");
  until(() => rules.playing && rules.snapshot(null).seats.some((s) => s && s.id === "u1" && s.inHand));
  g.forget(1, now);
  assert.equal(mind.read("u1").hands, 0);
  assert.ok(!JSON.stringify(mind.dump()).includes('"u1"'), "a deleted account dealt into the hand under way leaves no trace in the mind");
  const record = g.save();
  assert.ok(!record || !JSON.stringify(record.mind).includes('"u1"'), "nor in the record");
});

test("a private room's chips are its own, and a sitting from before they were is paid back only what it held", () => {
  const bank = memoryBank(), op = { id: 1, venue: "suite-p1", sid: "s", house: true };
  assert.equal(bank.run({ ...op, t: "buy", op: 1, want: 10000, hold: 0 }).got, 10000, "nobody needs chips to play");
  bank.run({ ...op, t: "cash", op: 1, hold: 0, stack: 25000 });
  assert.deepEqual([bank.wallets.get(1).chips, bank.wallets.get(1).free], [0, 0], "nothing won there leaves it");
  bank.wallets.set(2, { chips: 0, play: { "suite-p1": { sid: "old", chips: 700, op: 1, got: 1000 } }, free: 1000, unlocked: 0 });
  bank.run({ ...op, id: 2, sid: "old", t: "cash", op: 1, hold: 0, stack: 5000 });
  assert.deepEqual([bank.wallets.get(2).chips, bank.wallets.get(2).play], [700, {}]);
});

test("a private tournament waits for its start, raises its blinds on time, and its last player takes every chip", () => {
  const g = create(1.7e12, {}, "poker:suite-p1:v1"), a = { id: 1, login: "a", display: "A", mayHost: true }, b = { id: 2, login: "b", display: "B" }, c = { id: 3, login: "c", display: "C" };
  let now = 1.7e12;
  const start = now + 120000, to = (end) => { for (; now < end; now += 250) g.step(now); }, setup = () => g.stateFor(a).setup;
  for (const p of [a, b, c]) g.join(p, now);
  g.message(a, { t: "sit", seat: 0, plan: "look", style: -1 }, now);
  g.message(a, { t: "setup", blinds: 0, act: 10, bots: 0, stack: 1000, pace: 0, private: true, rebuys: false, start: 120000, every: 5 }, now);
  g.message(b, { t: "sit", seat: 4, plan: "post", style: -1 }, now);
  to(start - 1000);
  assert.deepEqual([setup().tourney.started, setup().tourney.pool, g.stateFor(a).game.phase], [false, 2000, "waiting"], "nobody is dealt in early");
  to(start + 20000);
  assert.equal(setup().tourney.started, true);
  assert.notEqual(g.stateFor(a).game.hand, 0, "the first hand is dealt");
  g.message(c, { t: "sit", seat: 2, plan: "post", style: -1 }, now);
  assert.equal(g.stateFor(c).you.seat, -1, "nobody joins it late");
  const first = [...g.stateFor(a).game.blinds];
  to(start + 5 * 60000 + 90000);
  assert.equal(setup().tourney.level, 2);
  assert.ok(g.stateFor(a).game.blinds[1] > first[1], "the blinds went up");
  // Everyone all in until one has it all: without rebuys that ends it.
  for (const end = now + 60 * 60000; now < end && !setup().last; now += 250) {
    g.step(now);
    for (const p of [a, b]) {
      const legal = g.stateFor(p).game.legal;
      if (!legal) continue;
      const s = g.stateFor(p);
      g.message(p, { t: "act", a: legal.max > s.game.currentBet ? "raise" : "call", n: legal.max, h: s.game.hand, v: s.game.version }, now);
    }
  }
  assert.equal(setup().last?.chips, 2000);
  const scores = setup().scores;
  assert.deepEqual(scores.map((x) => [x.name, x.in, x.out]).sort((x, y) => y[2] - x[2]).map((x) => x.slice(1)), [[1000, 2000], [1000, 0]], "its final standings");
  assert.deepEqual(g.stateFor(c).setup.scores, [], "for those who played in it");
});

test("nobody buys in to a private room before its rules are chosen, and saving them again keeps a tournament's start", () => {
  const g = create(1.7e12, {}, "poker:suite-p1:v1"), a = { id: 1, login: "a", display: "A", mayHost: true }, b = { id: 2, login: "b", display: "B" };
  let now = 1.7e12;
  const stacks = () => g.stateFor(a).game.seats.filter(Boolean).map((s) => s.stack);
  const rules = { t: "setup", blinds: 0, act: 10, bots: 0, stack: 5000, pace: 0, private: false, rebuys: true };
  for (const p of [a, b]) g.join(p, now);
  g.message(a, { t: "sit", seat: 0, plan: "post", style: -1 }, now);
  g.message(b, { t: "sit", seat: 4, plan: "post", style: -1 }, now);
  g.message(b, { t: "plan", plan: "post", chips: 400 }, now); g.message(b, { t: "refill" }, now); g.step(now);
  assert.deepEqual([stacks(), g.stateFor(b).you.buys], [[0, 0], false]);
  // Nor once the host who was choosing has stood up, until another has chosen.
  g.message(a, { t: "stand" }, now); g.message(b, { t: "plan", plan: "post", chips: 400 }, now); g.step(now);
  assert.deepEqual([stacks(), g.stateFor(b).setup.hosted, g.stateFor(b).you.buys], [[0], false, false]);
  g.message(a, { t: "sit", seat: 0, plan: "look", style: -1 }, now);
  g.message(a, { ...rules, start: 0, every: 5 }, now); g.step(now);
  g.message(b, { t: "plan", plan: "post" }, now); g.step(now);
  assert.deepEqual(stacks(), [5000, 5000], "everyone starts with the one buy-in");
  const startAt = g.stateFor(a).setup.tourney.startAt;
  now += 500; g.message(a, { ...rules, private: true }, now);
  assert.deepEqual([g.stateFor(a).setup.private, g.stateFor(a).setup.tourney.startAt], [true, startAt]);
});

test("rule: B2 regulars change banks, pause in transit and never hit a jackpot", () => {
  const F = protocol.pokerSlotFloor, R = globalThis.BL.pokerSlotRules;
  const visited = new Set(), banks = Array.from({ length: F.count }, () => new Set());
  for (let turn = 0; turn < F.cycle; turn++) {
    const walk = F.move(turn), guest = turn % F.count;
    assert.equal(walk.from, F.move(turn - F.count).to);
    assert.ok(walk.seconds > 10 && walk.seconds * 1000 < F.interval);
    for (let j = 1; j <= F.count; j++) assert.notEqual(walk.to >> 1, F.move(turn - j).to >> 1, "a free pair, even at wrap");
    visited.add(walk.to);
    banks[guest].add(walk.to >> 1);
    const first = turn * F.interval / F.beatMs + guest;
    assert.equal(F.pull(first), -1);
    assert.equal(F.pull(first + 6 * F.count), walk.to);
  }
  assert.equal(visited.size, R.machines.length);
  for (const stops of banks) assert.equal(stops.size, 9, "each guest visits every pair");
  for (const game of R.machines) {
    const jackpot = n => 910000 % n;
    const guest = R.play(game, game.seed, game.bets[0], 1, 0, game.board.start, jackpot, { demo: true });
    assert.notEqual(guest.symbol, 8);
    assert.equal(guest.pool, game.seed);
    assert.equal(R.play(game, game.seed, game.bets[0], 1, 0, game.board.start, jackpot).symbol, 8);
  }
});

test("contract: B2 regulars grow only their cabinet once per pull across a restart and the next player can win it", async () => {
  const F = protocol.pokerSlotFloor, R = globalThis.BL.pokerSlotRules, bank = rich(1);
  assert.equal(F.host, gameName("slots", "aquarium"));
  let beat = Math.floor(1.7e12 / F.beatMs);
  while (F.pull(beat) < 0 || F.pull(beat + F.count) !== F.pull(beat)) beat++;
  const game = R.machines[F.pull(beat)], id = game.id, bet = game.bets[0];
  const h = harness({ bank, now: beat * F.beatMs + 1 });
  const player = (await h.player(1, F.host)).ws, rail = (await h.watcher(F.host)).ws;
  await h.settle();
  assert.equal(slots.parse({ t: "guestPull", beat }), null);
  assert.equal(await h.host.guestPull(beat + 1), false);
  assert.equal(await h.host.guestPull(beat - 1), false);
  assert.equal(await h.host.guestPull(beat), true);
  assert.deepEqual(last(rail).meters, { [id]: game.seed + 2 * bet });
  assert.deepEqual(last(player).meters, last(rail).meters);
  assert.deepEqual(last(player).rounds, {});
  assert.equal(last(player).chips, 100000);
  const wake = harness({ bank, stored: h.stored, now: h.clock.now });
  const seat = (await wake.player(1, F.host)).ws;
  await wake.settle();
  assert.equal(await wake.host.guestPull(beat), false);
  wake.run(F.count * F.beatMs);
  assert.equal(await wake.host.guestPull(beat + F.count), true);
  assert.equal(last(seat).meters[id], game.seed + 4 * bet);
  globalThis.crypto.getRandomValues = a => a.fill(910000);
  await wake.send(seat, { t: "spin", id, bet, serial: 0, pick: game.board.start });
  const paid = last(seat).rounds[id];
  assert.equal(paid.before, game.seed + 4 * bet);
  assert.equal(paid.symbol, 8);
  assert.equal(paid.win, Math.floor((game.seed + 6 * bet) / 100));
  assert.equal(paid.pool, game.seed + 6 * bet % 100);
  assert.equal(last(seat).meters[id], undefined);
  assert.equal(bank.wallets.get(1).chips, 100000 - bet + paid.win);
});
