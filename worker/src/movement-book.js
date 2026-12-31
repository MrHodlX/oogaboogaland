// Shared movement authority. One book per world, one account row, one committed owner.
// A pending destination costs another seat but never another writer. All commands run synchronously in one SQLite
// transaction. Only the private service calls this module. A session is a connection identity, never a login secret.
import { LeaseClock } from "./lease-clock.js";
import { outside } from "./movement-platform.js";
import { place, OWNERS, SEATS } from "./partition-policy.js";

const LIVE = 45000, HOLD = 10000, TRAVEL = 60000, RESERVE = 5000;
const positive = n => Number.isSafeInteger(n) && n > 0;
const serial = n => Number.isSafeInteger(n) && n >= 0;
const token = s => typeof s === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(s);
const body = s => typeof s === "string" && /^(?:gorilla:)?[A-Za-z0-9_.-]{1,40}$/.test(s);
const fail = code => ({ ok: false, code });
const same = (p, q) => p && p.session === q.session && p.owner === q.owner && p.generation === q.generation;
const ongoing = (p, q) => p.transfer && p.transfer === q.transfer && p.destination === q.destination;

// Do not keep arbitrary caller fields, even on the private boundary.
const checkpoint = (p, q, platform) => {
  const m = q.motion;
  if (!m || !platform.position(m) || !serial(q.sequence) || q.sequence < p.sequence ||
      !serial(q.action) || q.action < p.action) return null;
  return JSON.stringify({ x: m.x, y: m.y, z: m.z, yaw: m.yaw });
};

export class MovementBook {
  #counted = null;

  assignment(p) {
    return { ok: true, id: p.id, owner: p.owner, generation: p.generation, zone: this.platform.zone, body: p.body,
      state: p.state, expiresAt: p.until, sequence: p.sequence, action: p.action, awaiting: !!p.checkpoint };
  }

  constructor(storage, count = 2, ahead = 0, platform = outside) {
    this.platform = platform;
    this.place = place;
    if (!Number.isInteger(count) || count < 2 || count > OWNERS) throw new Error("Invalid movement owner count");
    this.count = count;
    this.storage = storage;
    const sql = storage.sql;
    sql.exec("create table if not exists revision (k integer primary key, value integer not null)");
    sql.exec("insert or ignore into revision values (1,0),(2,1)");
    sql.exec(`create table if not exists member (
      id integer primary key, session text not null, body text not null, claim text unique not null,
      owner integer not null, generation integer not null, state text not null, until integer not null,
      destination integer, transfer text, ticket text, deadline integer, ready text,
      sequence integer not null default 0, action integer not null default 0,
      prior integer, previous_owner integer, receipt text, checkpoint text)`);
    sql.exec("create table if not exists repair (id integer primary key, due integer not null, attempts integer not null, stop text, generation integer)");
    // A sweep reads this table only when a lease may have ended, so the index would cost a row per renewal for nothing.
    sql.exec(ahead ? "drop index if exists due" : "create index if not exists due on member(until)");
    sql.exec("create index if not exists pending on member(deadline) where deadline is not null");
    // A hold or a return is never renewed, so its stored deadline is the true one.
    this.leases = new LeaseClock(sql, "member", "generation", LIVE, ahead, p => p.state !== "active");
  }

  // Keep the raw assignment for the one stop operation that still has to finish.
  // Readers, actions and renewals lose authority before the first remote freeze.
  row(id, now = Date.now()) {
    const p = this.storage.sql.exec(`select m.*,r.stop as stopping from member m
      left join repair r on r.id=m.id and r.generation=m.generation where m.id=?`, id).toArray()[0];
    if (p) p.until = this.leases.until(p, now);
    return p;
  }
  // Synchronous fence for colocated encounter decisions. No handoff tickets leave the book.
  current(id) {
    const p = this.row(id);
    return p && !p.stopping ? { ...this.assignment(p), session: p.session } : undefined;
  }

  // Called inside the same transaction as the receipt. The next transfer inherits this action.
  advance(q) {
    const result = this.storage.sql.exec(`update member set action=? where id=? and generation=? and owner=? and session=?
      and state='active' and checkpoint is null and action<?
      and not exists (select 1 from repair where id=member.id and generation=member.generation and stop is not null)
      returning id`, q.action, q.id, q.generation, q.owner, q.session, q.action);
    if (!result.toArray().length) throw new Error("Action lost its movement owner");
  }
  next() { return this.storage.sql.exec("update revision set value=value+1 where k=1 returning value").one().value; }

  // k=1 allocates unique generations and snapshot epochs. k=2 fences delivery plans
  // across membership changes. Advance it in the same transaction as the change.
  revision() { return this.storage.sql.exec("select value from revision where k=2").one().value; }
  changed() {
    this.#counted = null;
    this.storage.sql.exec("update revision set value=value+1 where k=2 and value<9007199254740991 returning value").one();
  }

  // The alarm bounds physical retention. Every command also checks deadlines so a delayed alarm grants nothing.
  sweep(now) {
    const sql = this.storage.sql;
    const ended = this.leases.ended(now);
    for (const id of ended) {
      sql.exec("delete from repair where id=?", id);
      sql.exec("delete from member where id=?", id);
    }
    if (ended.length) this.changed();
    if (sql.exec("update member set destination=null,transfer=null,ticket=null,deadline=null,ready=null where deadline<=? returning id", now)
      .toArray().length) this.#counted = null;
  }

  pool() {
    const pool = Array.from({ length: this.count }, (_, i) => ({ owner: i + 1, active: 0, held: 0, returning: 0, pending: 0, seats: 0 }));
    for (const row of this.storage.sql.exec("select owner,state,count(*) as n from member group by owner,state")) {
      const p = pool[row.owner - 1];
      p[row.state] = row.n;
      p.seats += row.n;
    }
    for (const row of this.storage.sql.exec("select destination,count(*) as n from member where deadline is not null and destination is not null group by destination")) {
      const p = pool[row.destination - 1];
      p.pending = row.n;
      p.seats += row.n;
    }
    return pool;
  }

  // The same, for the heartbeats, which mostly find what the last one did. Every write that moves a count drops it.
  // Call it outside a transaction, so that it never holds a count that was rolled back.
  counted() { return this.#counted ||= this.pool(); }

  command(q, now) {
    return this.storage.transactionSync(() => {
      this.sweep(now);
      if (q?.op === "counts") return { ok: true, owners: this.pool() };
      if (q?.op === "snapshot") {
        const members = [], held = [];
        for (const p of this.storage.sql.exec(`select * from member where state in ('active','held') and checkpoint is null
          and not exists (select 1 from repair where id=member.id and generation=member.generation and stop is not null)
          order by id`)) {
          p.until = this.leases.until(p, now);
          (p.state === "held" ? held : members).push({ ...this.assignment(p), session: p.session });
        }
        return { ok: true, epoch: this.next(), revision: this.revision(), members, held };
      }
      if (q?.op === "renew") return this.renew(q, now);
      if (!positive(q?.id) || !token(q.session)) return fail("identity");
      const p = this.row(q.id, now);
      if (p?.stopping && q.op !== p.stopping && q.op !== "release") return fail("recover");
      if (q.op === "admit") return this.admit(q, p, now);
      if (!p || q.session !== p.session) return fail("stale");
      // Recovery is scoped to the original authenticated connection. A lost commit reply returns the same receipt.
      if (q.op === "read") return { ...this.read(p), revision: this.revision() };
      if (q.op === "commit" && p.state === "active" && p.receipt && p.receipt === q.transfer && p.prior === q.generation &&
          p.previous_owner === q.owner && p.owner === q.destination) return this.read(p);
      if (!same(p, q)) return fail("stale");
      const sql = this.storage.sql;
      if (q.op === "release") {
        sql.exec("delete from member where id=?", p.id);
        this.changed();
        return { ok: true };
      }
      if (q.op === "resume" && p.state !== "active") {
        sql.exec("update member set state='active',prior=null,generation=?,until=? where id=?", this.next(), now + LIVE, p.id);
        this.changed();
        return this.read(this.row(p.id, now));
      }
      if (p.state !== "active") return fail("inactive");
      if (q.op === "confirm") {
        if (!p.receipt || p.receipt !== q.transfer) return fail("receipt");
        sql.exec("update member set checkpoint=null where id=?", p.id);
        if (p.checkpoint) this.changed();
        return this.assignment(this.row(p.id, now));
      }
      if (p.checkpoint) return fail("confirm-first");
      if (q.op === "hold" || q.op === "travel") {
        const away = q.op === "travel", until = now + (away ? TRAVEL : HOLD);
        sql.exec(`update member set state=?,until=?,destination=null,transfer=null,ticket=null,
          deadline=null,ready=null where id=?`, away ? "returning" : "held", until, p.id);
        this.leases.wrote(p.id, p.generation, until);
        sql.exec("delete from repair where id=? and generation=?", p.id, p.generation);
        this.changed();
        return this.assignment(this.row(p.id, now));
      }
      if (q.op === "reserve") return this.reserve(q, p, now);
      if (!ongoing(p, q)) return fail("missing");
      if (q.op === "cancel") {
        sql.exec("update member set destination=null,transfer=null,ticket=null,deadline=null,ready=null where id=?", p.id);
        this.#counted = null;
        return this.assignment(p);
      }
      if (q.op === "prepare") {
        if (!p.ticket || p.ticket !== q.ticket) return fail("ticket");
        const ready = crypto.randomUUID();
        sql.exec("update member set ready=?,ticket=null where id=?", ready, p.id);
        return { ok: true, ready, deadline: p.deadline };
      }
      if (q.op !== "commit" || !p.ready || p.ready !== q.ready) return fail("unprepared");
      const motion = checkpoint(p, q, this.platform);
      if (!motion) return fail("checkpoint");
      // The source has stopped accepting input at this barrier. Both capacity changes and the new fencing
      // generation become visible together. An uncertain source must read the assignment before resuming.
      sql.exec(`update member set prior=generation,previous_owner=owner,receipt=transfer,owner=destination,generation=?,until=?,
        sequence=?,action=?,checkpoint=?,destination=null,transfer=null,ticket=null,deadline=null,ready=null
        where id=? and generation=?`, this.next(), now + LIVE, q.sequence, q.action, motion, p.id, p.generation);
      this.changed();
      return this.read(this.row(p.id, now));
    });
  }

  read(p) {
    const answer = this.assignment(p);
    if (p.transfer) answer.pending = { transfer: p.transfer, destination: p.destination, deadline: p.deadline, prepared: !!p.ready };
    if (p.receipt) answer.committed = p.receipt;
    if (p.checkpoint) answer.motion = JSON.parse(p.checkpoint);
    return answer;
  }

  admit(q, p, now) {
    if (q.zone !== this.platform.zone || !body(q.body)) return fail("ineligible");
    if (p && p.session === q.session) return p.body === q.body ? this.read(p) : fail("claim");
    // A replacement tab must name the exact generation that trusted sign-in authorized it to replace.
    if ((p?.generation || 0) !== q.replace) return fail("stale");
    const sql = this.storage.sql, claim = q.body.replace(/^gorilla:/, "").toLowerCase();
    if (sql.exec("select id from member where claim=? and id<>?", claim, q.id).toArray().length) return fail("claimed");
    const party = positive(q.party) ? this.row(q.party) : null;
    const hints = { party: party?.state === "active" ? party.owner : 0, last: q.last, near: q.near };
    const owner = p?.owner || (this.balance ? this.balance.admit(this.pool(), hints, now) :
      this.place(this.pool().slice(0, this.drainAbove ?? this.count), hints));
    if (!owner) return fail("full");
    sql.exec(`insert or replace into member (id,session,body,claim,owner,generation,state,until)
      values(?,?,?,?,?,?,'active',?)`, q.id, q.session, q.body, claim, owner, this.next(), now + LIVE);
    this.changed();
    return this.assignment(this.row(q.id, now));
  }

  reserve(q, p, now) {
    if (!token(q.transfer) || q.transfer === p.receipt) return fail("transfer");
    if (p.transfer && !ongoing(p, q)) return fail("busy");
    if (!p.transfer) {
      const to = this.pool().find(o => o.owner === q.destination);
      if (!to || to.owner === p.owner || to.owner > (this.drainAbove ?? this.count)) return fail("destination");
      if (to.seats >= SEATS) return fail("full");
      this.storage.sql.exec("update member set destination=?,transfer=?,ticket=?,deadline=? where id=?",
        to.owner, q.transfer, crypto.randomUUID(), Math.min(now + RESERVE, p.until), p.id);
      this.#counted = null;
      p = this.row(q.id, now);
    }
    return { ok: true, transfer: p.transfer, destination: p.destination, ticket: p.ticket, deadline: p.deadline };
  }

  // One call per partition, never per pose. A late heartbeat cannot renew a transferred or revoked writer.
  renew(q, now) {
    if (!Array.isArray(q.members) || q.members.length > SEATS) return fail("batch");
    const accepted = [];
    let expiresAt = now + LIVE;
    for (const m of q.members) {
      if (!positive(m?.id)) continue;
      const p = this.row(m.id, now);
      if (p && !p.stopping && p.state === "active" && !p.checkpoint && p.owner === q.owner && same(p, m)) {
        // Check pressure and authority every heartbeat. A young lease
        // already covers the next 30 seconds, even across a cold start.
        if (p.until <= now + 30000) this.leases.extend(p.id, now);
        else expiresAt = Math.min(expiresAt, p.until);
        accepted.push(p.id);
      }
    }
    return { ok: true, accepted, expiresAt };
  }
}
