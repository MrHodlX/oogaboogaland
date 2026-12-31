// Shared movement owners. Control comes only from the world's directory. Input bypasses
// that directory and is accepted only under a live, unfrozen lease. Keep one absolute pose per seat.
import { MovementReceipts } from "./movement-receipts.js";
import { outside } from "./movement-platform.js";
import { DurableObject } from "cloudflare:workers";
import { acceptLink, answer } from "../crowd/link.js";
import { SEATS, OWNERS, SAVE_MS } from "./partition-policy.js";
import { leaseAhead } from "./lease-clock.js";
import { readLook } from "./outside-look.js";

export const { enabled, ownerName } = outside;
// The least of a renewed lease that storage may hold, so a new object has time to be renewed again.
const KEEP = 30000;
// With POSE_RESEND=1 no pose is stored. A new object has none, says so at the next renewal, and each home sends
// its players' again.
const resend = env => env.POSE_RESEND === "1";
const same = (p, q) => p && p.generation === q.generation && p.session === q.session;
const snapshot = p => ({ sequence: p.sequence, motion: { x: p.x, y: p.y, z: p.z, yaw: p.yaw } });

// Generations are unique across the directory. A frame has no identity,
// session or authority of its own. The pose table supplies those and the
// starting checkpoint for a new arrival or a pre-frame installation. With
// LEASE_AHEAD_MS set, renewed deadlines by generation go under its "until".
function latest(p, frame) {
  const row = frame[p.generation];
  if (row && row[0] > p.sequence) [p.sequence, p.x, p.y, p.z, p.yaw] = row;
  return p;
}

export class PlatformOwner extends DurableObject {
  #receipts = new MovementReceipts();
  // The latest accepted poses, ahead of the saved row by at most SAVE_MS. A reset can lose that much.
  // A home sends a resting player's pose once more after that, which repairs it.
  #poses = null;
  #dirty = false;
  #saved = 0;
  #armed = 0;
  // Frames saved since the last receipt, by an input or outside one.
  #writes = 0;
  // The renewed deadlines in the saved row.
  #stored = {};
  // A generation is present while we hold its live frame. Keep the public
  // drawing sample here too: null before the first, undefined for one with nothing to say. It never enters SQL
  // or a transfer checkpoint.
  #known = new Map();

  // A second freeze after rollback or install after retirement would silently
  // change the writer. Join the in-flight operation even across later changes.
  transition(request, op, args) {
    if (this.env.ENVIRONMENT !== "staging" || !["install", "freeze", "retire", "extend"].includes(op))
      throw new Error("Private movement operation required");
    return this.#receipts.run(this.ctx.storage.sql, request, [op, args], () => this[op](...args));
  }

  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec(`create table if not exists pose (
      id integer primary key, session text not null, generation integer not null, until integer not null,
      live integer not null, sequence integer not null, x real, y real, z real, yaw real)`);
    ctx.storage.sql.exec("create table if not exists motion_frame (k integer primary key, poses text not null)");
  }

  #frame() {
    if (this.#poses) return this.#poses;
    const value = this.ctx.storage.sql.exec("select poses from motion_frame where k=1").toArray()[0];
    this.#poses = value ? JSON.parse(value.poses) : {};
    this.#stored = { ...this.#poses.until };
    return this.#poses;
  }

  // The directory only ever moves one generation's deadline later, so the later copy is the last one it gave.
  #until(p) { return Math.max(p.until, this.#frame().until?.[p.generation] ?? 0); }

  #save() {
    this.ctx.storage.sql.exec("insert into motion_frame values(1,?) on conflict(k) do update set poses=excluded.poses",
      JSON.stringify(resend(this.env) ? { until: this.#frame().until } : this.#frame()));
    this.#stored = { ...this.#frame().until };
    this.#dirty = false;
    this.#saved = Date.now();
    this.#writes++;
  }

  // An overdue frame is saved by the next input too, so no reply waits for this alarm to be confirmed.
  // It may replace a lease expiry a few seconds earlier. Every read checks the expiry itself.
  #arm(due) {
    if (this.#armed > Date.now() && this.#armed <= due) return;
    this.#armed = due;
    this.ctx.storage.setAlarm(due, { allowUnconfirmed: true }).catch(() => { this.#armed = 0; });
  }

  #forget(retired) {
    if (!retired.length) return;
    const frame = this.#frame();
    let changed = false;
    for (const p of retired) {
      this.#known.delete(p.generation);
      if (!frame[p.generation] && !frame.until?.[p.generation]) continue;
      delete frame[p.generation];
      delete frame.until?.[p.generation];
      if (!resend(this.env) || this.#stored[p.generation]) changed = true;
    }
    if (changed) this.#save();
  }

  #sweep() {
    const sql = this.ctx.storage.sql, now = Date.now();
    const ended = sql.exec("select id,generation,until from pose where until<=?", now).toArray().filter(p => this.#until(p) <= now);
    for (const p of ended) sql.exec("delete from pose where id=?", p.id);
    this.#forget(ended);
  }

  #allowed(owner) {
    const platform = this.constructor.platform;
    return platform.enabled(this.env) && Number.isInteger(owner) && owner >= 1 && owner <= OWNERS &&
      this.ctx.id.name === platform.ownerName(owner);
  }

  // A repeat after losing an RPC reply must preserve any newer input. An unconfirmed arrival
  // is written with live=0, then activated only after the directory confirms the checkpoint.
  async install(q) {
    if (!this.#allowed(q.owner) || q.expiresAt <= Date.now()) return false;
    const { sql } = this.ctx.storage;
    this.#sweep();
    const p = sql.exec("select * from pose where id=?", q.id).toArray()[0];
    if (p && (p.generation > q.generation || p.generation === q.generation && p.session !== q.session)) return false;
    if (same(p, q)) {
      sql.exec("update pose set until=?,live=? where id=?", q.expiresAt, q.awaiting ? 0 : 1, q.id);
    } else {
      const m = q.motion;
      if (m && !this.constructor.platform.position(m)) return false;
      if (p) this.#forget([p]);
      sql.exec("insert or replace into pose values (?,?,?,?,?,?,?,?,?,?)", q.id, q.session, q.generation, q.expiresAt,
        q.awaiting ? 0 : 1, q.sequence, m?.x ?? null, m?.y ?? null, m?.z ?? null, m?.yaw ?? null);
      this.#known.set(q.generation, null);
    }
    await this.#schedule();
    return true;
  }

  freeze(q) {
    if (!this.#allowed(q.owner)) return null;
    const sql = this.ctx.storage.sql;
    const p = sql.exec("select * from pose where id=?", q.id).toArray()[0];
    if (!same(p, q) || this.#until(p) <= Date.now()) return null;
    sql.exec("update pose set live=0,until=? where id=?", this.#until(p), q.id);
    latest(p, this.#frame());
    if (resend(this.env)) return p.x === null || !this.#known.has(p.generation) ? null : snapshot(p);
    // A cancelled transfer returns to this copy, even after a restart.
    if (this.#dirty) this.#save();
    return p.x === null ? null : snapshot(p);
  }

  retire(q) {
    if (this.#allowed(q.owner)) this.#forget(this.ctx.storage.sql.exec(
      "delete from pose where id=? and session=? and generation=? returning generation",
      q.id, q.session, q.generation).toArray());
  }

  // `poses` asks for the members whose pose was lost too, in an object. A directory from before that gets the bare list.
  extend(owner, members, until, poses = false) {
    if (!this.#allowed(owner)) return poses ? { accepted: [], lost: [] } : [];
    const now = Date.now(), ahead = leaseAhead(this.env);
    let late = false;
    const accepted = this.ctx.storage.transactionSync(() => {
      const accepted = [];
      for (const q of members) {
        const sql = this.ctx.storage.sql;
        const p = sql.exec("select generation,until from pose where id=? and generation=? and session=? and live=1",
          q.id, q.generation, q.session).toArray()[0];
        const held = p ? this.#until(p) : 0;
        if (held <= now) continue;
        // The group deadline is the earliest member expiry. A late
        // heartbeat cannot shorten or revive the installed generation.
        const deadline = q.until ?? until;
        if (deadline > held) {
          if (ahead) (this.#frame().until ??= {})[q.generation] = deadline;
          else sql.exec("update pose set until=? where id=?", deadline, q.id);
        }
        // The next frame carries it. A crowd at rest has none coming.
        if (ahead && Math.max(p.until, this.#stored[q.generation] ?? 0) < Math.min(this.#until(p), now + KEEP)) late = true;
        accepted.push(q.id);
      }
      return accepted;
    });
    // Outside the transaction, so a rollback cannot leave #stored naming a row that was never kept.
    if (late) this.#save();
    if (!poses) return accepted;
    // Even with a durable position, the drawing sample needs refreshing
    // after a restart. Ask once at renewal, never on each topology change.
    return { accepted, lost: members.filter(q => !this.#known.has(q.generation) && accepted.includes(q.id)).map(q => q.id) };
  }

  // The owner's own motion node repeats this one call. Every check is input()'s.
  fetch() { return acceptLink(this.ctx, "node"); }

  webSocketMessage(ws, data) { return answer(ws, data, { input: (owner, moves) => this.input(owner, moves, true) }); }

  webSocketClose(ws) { ws.close(1000, "done"); }

  // Private validated input, never a client-supplied owner or session. A stale entry cannot
  // overwrite a newer one even when two batches race. Return only the latest accepted row per id.
  input(owner, moves, repeatable = false) {
    if (!this.#allowed(owner) || !Array.isArray(moves) || moves.length > SEATS) return { ok: false, code: "batch" };
    const sql = this.ctx.storage.sql, now = Date.now();
    return this.ctx.storage.transactionSync(() => {
      const accepted = new Map(), frame = this.#frame();
      let changed = false;
      for (const q of moves) {
        if (!q || q.owner !== owner || q.zone !== this.constructor.platform.zone || !Number.isSafeInteger(q.id) || !Number.isSafeInteger(q.generation) ||
            typeof q.session !== "string" || !Number.isSafeInteger(q.sequence) || !this.constructor.platform.position(q) ||
            q.look !== undefined && !readLook(q.look)) continue;
        const p = sql.exec("select generation,until,sequence from pose where id=? and generation=? and session=? and live=1",
          q.id, q.generation, q.session).toArray()[0];
        if (!p || this.#until(p) <= now || q.sequence <= p.sequence) continue;
        const prior = frame[q.generation];
        if (prior && q.sequence <= prior[0]) {
          // A slow call and its copy can arrive in either order. Only the exact
          // live frame earns a second receipt. Never acknowledge a checkpoint.
          if (repeatable === true && q.sequence === prior[0] && q.x === prior[1] &&
              q.y === prior[2] && q.z === prior[3] && q.yaw === prior[4] && q.look === this.#known.get(q.generation))
            accepted.set(q.id, this.#row(q, owner));
          continue;
        }
        changed = true;
        frame[q.generation] = [q.sequence, q.x, q.y, q.z, q.yaw];
        this.#known.set(q.generation, q.look);
        accepted.set(q.id, this.#row(q, owner));
      }
      if (changed && !resend(this.env)) {
        this.#dirty = true;
        if (now >= this.#saved + SAVE_MS) this.#save();
        else this.#arm(this.#saved + SAVE_MS);
      }
      const frameWrites = this.#writes;
      this.#writes = 0;
      return { ok: true, accepted: [...accepted.values()], frameWrites,
        confirmedPriorWrite: !changed && accepted.size > 0 && !this.#dirty && !resend(this.env) };
    });
  }

  #row(p, owner) {
    const row = { id: p.id, owner, session: p.session, generation: p.generation, zone: this.constructor.platform.zone,
      sequence: p.sequence, x: p.x, y: p.y, z: p.z, yaw: p.yaw };
    const look = this.#known.get(p.generation);
    if (look) row.look = look;
    return row;
  }

  // Seed a new delivery epoch even if a transferred player has stopped moving. A pose lost to a restart is left
  // out until its home sends it, like that of a player who has not sent one yet. A position without its drawing
  // sample is marked `bare`: the sample names the player's land, so nobody can be shown it until the home sends both.
  baseline(owner, generations) {
    if (!this.#allowed(owner)) return { ok: false, code: "disabled" };
    const frame = this.#frame();
    const now = Date.now();
    // Older motion Workers ask for every live seat. A current plan names
    // the directory's unique generations before any seat limit is applied.
    const wanted = generations === undefined ? null : new Set(generations);
    const poses = this.ctx.storage.sql.exec("select * from pose where live=1 order by id").toArray()
      .filter(p => (!wanted || wanted.has(p.generation)) && this.#until(p) > now &&
        (!resend(this.env) || this.#known.has(p.generation))).slice(0, SEATS);
    const accepted = [];
    for (const p of poses) if (latest(p, frame).x !== null) {
      const row = this.#row(p, owner);
      if ((this.#known.has(p.generation) ? this.#known.get(p.generation) : null) === null) row.bare = true;
      accepted.push(row);
    }
    return { ok: true, accepted };
  }

  async alarm() {
    this.#armed = 0;
    const moving = this.#dirty;
    this.#sweep();
    if (this.#dirty) this.#save();
    // A crowd on the move needs the next save. Naming it now spares its inputs an earlier alarm.
    if (moving) this.#arm(Date.now() + SAVE_MS);
    else await this.#schedule();
  }

  async #schedule() {
    const storage = this.ctx.storage;
    const alarm = this.#armed || await storage.getAlarm();
    // An input can name a closing save while the alarm is read. That one stands.
    this.#armed ||= alarm || 0;
    let due = Infinity;
    for (const p of storage.sql.exec("select generation,until from pose")) due = Math.min(due, this.#until(p));
    if (due === Infinity || this.#armed && this.#armed <= due) return;
    this.#armed = due;
    try { await storage.setAlarm(due); }
    catch (error) { this.#armed = 0; throw error; }
  }
}

export class MovementOwner extends PlatformOwner {
  static platform = outside;
}
