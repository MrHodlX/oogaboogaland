// Exercise the migrated database through the private term writer, reader and existing player operations.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryD1 } from "./cloudflare-host.mjs";
import { membershipFixture } from "./ooga-plus-fixture.mjs";
import { bindTerm, recordTermEvent, readCoverage } from "../src/ooga-plus.js";
import { deletePlayer, publicPlayer, upsertPlayerFromGitHub } from "../src/db.js";

const database = t => {
  const db = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => db.raw.close());
  return db;
};
const player = (db, id, login = "zz-plus-" + id) => upsertPlayerFromGitHub(db, { id, login });
const order = (playerId, origin, offer = "monthly-v1") => ({ playerId, origin, offer, source: "payment" });
const empty = { active: false, since: null, paidThrough: null };

test("contract: the membership examples return only paid or redeemed time at the exact boundary", async t => {
  const db = database(t), { accounts, clock } = membershipFixture();
  for (const account of accounts) {
    const { id, login, grants, name } = account;
    if (!account.deleted) await player(db, id, login);
    for (const [i, grant] of grants.entries()) {
      const term = await bindTerm(db, { ...order(id, name + "-" + i, grant.offer), source: grant.source });
      await recordTermEvent(db, term, "grant", grant.start);
    }
    const coverage = await readCoverage(db, id, clock());
    const current = grants.find(g => g.start <= clock() && clock() < g.end);
    assert.equal(coverage.active, !!current, name);
    assert.equal(coverage.paidThrough, grants.at(-1)?.end ?? null, name);
    assert.equal(coverage.since, name === "paid" ? grants[0].start : current?.start ?? null, name);
  }
});

test("rule: concurrent retries and delayed credits keep a January 31 anchor through February and early renewal", async t => {
  const db = database(t), id = 801;
  await player(db, id);
  const jan = Date.UTC(2027, 0, 31, 23, 59, 59, 999), feb = Date.UTC(2027, 1, 28, 23, 59, 59, 999);
  const mar = Date.UTC(2027, 2, 31, 23, 59, 59, 999);
  const first = order(id, "start");
  const [a, same, b] = await Promise.all([bindTerm(db, first), bindTerm(db, first), bindTerm(db, order(id, "early"))]);
  assert.deepEqual(a, same);
  assert.deepEqual(await readCoverage(db, id, jan), empty);
  await Promise.all([recordTermEvent(db, b, "grant", jan + 1), recordTermEvent(db, a, "grant", jan),
    recordTermEvent(db, same, "grant", jan)]);
  assert.deepEqual(await readCoverage(db, id, jan - 1), empty);
  assert.deepEqual(await readCoverage(db, id, jan), { active: true, since: jan, paidThrough: feb });
  assert.deepEqual(await readCoverage(db, id, feb), { active: true, since: jan, paidThrough: mar });
  assert.deepEqual(await readCoverage(db, id, mar), { ...empty, paidThrough: mar });
  await recordTermEvent(db, b, "reverse", feb);
  assert.equal((await readCoverage(db, id, feb - 1)).paidThrough, mar);
  assert.deepEqual(await readCoverage(db, id, feb), { ...empty, paidThrough: feb });
});

test("rule: annual terms return to leap day, and a reversal can reveal a real gap", async t => {
  const db = database(t), id = 802;
  await player(db, id);
  const leap = Date.UTC(2024, 1, 29, 12), next = Date.UTC(2025, 1, 28, 12);
  const terms = [];
  for (let i = 0; i < 4; i++) {
    const term = await bindTerm(db, order(id, "year-" + i, "annual-v1"));
    terms.push(term);
    await recordTermEvent(db, term, "grant", i === 0 ? leap : Date.UTC(2024 + i, 1, 28, 12));
  }
  const now = Date.UTC(2027, 1, 28, 12);
  assert.equal((await readCoverage(db, id, leap)).paidThrough, next);
  assert.deepEqual(await readCoverage(db, id, now), { active: true, since: leap, paidThrough: Date.UTC(2028, 1, 29, 12) });
  await recordTermEvent(db, terms[1], "reverse", now);
  assert.deepEqual(await readCoverage(db, id, now),
    { active: true, since: Date.UTC(2026, 1, 28, 12), paidThrough: Date.UTC(2028, 1, 28, 12) });
});

test("contract: a reversal arriving first cannot be undone by conflicting or repeated events", async t => {
  const db = database(t), id = 803, other = 804, at = Date.UTC(2027, 4, 3);
  await player(db, id);
  await player(db, other);
  const original = order(id, "one"), term = await bindTerm(db, original);
  for (const changed of [{ playerId: other }, { source: "gift" }, { offer: "annual-v1" }])
    await assert.rejects(bindTerm(db, { ...original, ...changed }), /Conflicting/);
  for (const invalid of [{ playerId: "803" }, { origin: "" }, { source: "profile" }, { offer: "monthly-v2" }])
    await assert.rejects(bindTerm(db, { ...original, ...invalid }), TypeError);
  await recordTermEvent(db, term, "reverse", at + 1);
  await assert.rejects(recordTermEvent(db, term, "grant", at + 2), /conflicting/);
  await recordTermEvent(db, term, "grant", at);
  await recordTermEvent(db, term, "reverse", at + 1);
  await recordTermEvent(db, term, "grant", at);
  await assert.rejects(recordTermEvent(db, term, "grant", at - 1), /conflicting/);
  await assert.rejects(recordTermEvent(db, term, "reverse", at + 2), /conflicting/);
  await assert.rejects(recordTermEvent(db, term, "grant", NaN), TypeError);
  await assert.rejects(recordTermEvent(db, term, "unknown", at), TypeError);
  await assert.rejects(recordTermEvent(db, { ...term, playerId: other }, "grant", at), /conflicting/);
  assert.equal((await readCoverage(db, id, at)).active, true);
  assert.deepEqual(await readCoverage(db, id, at + 1), empty);
  assert.deepEqual(await readCoverage(db, other, at), empty);
});

test("contract: existing player reads, rename and deletion work after migration and old deliveries stay deleted", async t => {
  const db = database(t), id = 805, now = Date.UTC(2027, 3, 1);
  const before = publicPlayer(await player(db, id));
  const original = order(id, "original"), term = await bindTerm(db, original);
  const pending = await bindTerm(db, order(id, "pending"));
  await recordTermEvent(db, term, "grant", now);
  assert.deepEqual(publicPlayer(await player(db, id, "zz-renamed")), { ...before, login: "zz-renamed", display: "zz-renamed" });
  assert.equal((await readCoverage(db, id, now)).active, true);
  await deletePlayer(db, id);
  assert.equal(db.raw.prepare("SELECT count(*) AS n FROM ooga_plus_terms").get().n, 0);
  await player(db, id);
  const fresh = await bindTerm(db, original);
  assert.notEqual(fresh.id, term.id);
  for (const stale of [term, pending]) await assert.rejects(recordTermEvent(db, stale, "grant", now), /Missing/);
  assert.deepEqual(await readCoverage(db, id, now), empty);
  await recordTermEvent(db, fresh, "grant", now);
  assert.equal((await readCoverage(db, id, now)).active, true);
});

test("rule: a missing or incomplete membership history cannot be reported as a lapse", async t => {
  const db = database(t), id = 806, now = Date.UTC(2027, 3, 1);
  await player(db, id);
  await assert.rejects(readCoverage(db, id, NaN), TypeError);
  db.raw.prepare(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i + 1 FROM n WHERE i < 1201)
    INSERT INTO ooga_plus_terms (player_id, origin, source, offer, months, granted_at)
    SELECT ?, 'test-' || i, 'gift', 'monthly-v1', 1, ? FROM n`).run(id, now);
  await assert.rejects(readCoverage(db, id, now), /snapshot limit/);
  db.raw.exec("DROP TABLE ooga_plus_terms");
  await assert.rejects(readCoverage(db, id, now), /no such table/);
});
