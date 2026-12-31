// Private movement service. All trusted callers in a world share one authority, including for two identical
// coordinate ranges. There is no public upgrade, socket, login or caller-chosen object name here.
import { DurableObject, WorkerEntrypoint } from "cloudflare:workers";
import { copyOnce } from "../crowd/copy.js";
import { acceptLink, answer } from "../crowd/link.js";
import { MovementReceipts } from "./movement-receipts.js";
import { MovementBook } from "./movement-book.js";
import { leaseAhead } from "./lease-clock.js";
import { SocketSeats } from "./socket-seats.js";
import { rpcValue } from "./socket-home.js";
import { Balance } from "./movement-balance.js";
import { HOMES, OWNERS, homeSeats } from "./partition-policy.js";
import { enabled, ownerName } from "./movement-owner.js";
import { outside } from "./movement-platform.js";
export { MovementOwner } from "./movement-owner.js";

const NAME = outside.directory;
// An idle object loses its memory after ten seconds.
const QUIET = 8000;
const disabled = () => ({ ok: false, code: "disabled" });
const recover = () => ({ ok: false, code: "recover" });
const missing = () => new Response("Not found", { status: 404 });

const renewalLabels = [
  ["depth", /depth limit exceeded/i], ["deploy", /code (?:was|has been) updated|upgraded/i], ["cpu", /cpu time limit/i],
  ["transient", /transient/i], ["reset", /reset/i], ["network", /network connection lost/i],
  ["subrequests", /subrequests/i], ["cancel", /cancel/i], ["never", /never (?:generate|complete)/i],
  ["dispose", /disposed/i], ["timeout", /timed out|timeout|deadline/i], ["memory", /memory/i],
  ["overload", /overloaded|queued|back off/i], ["disconnect", /disconnected/i],
  ["storage", /storage|sqlite|database/i], ["clone", /clone|serializ/i], ["internal", /internal error/i]
];
// A failed heartbeat still returns recover. The private counts reader can
// distinguish a rejected extension from a balance or storage failure.
function renewalFault(step, error) {
  const at = Date.now();
  try {
    const text = typeof error?.message === "string" ? error.message : "";
    const reason = renewalLabels.find(([, pattern]) => pattern.test(text))?.[0] ??
      (error?.overloaded ? "overload" : error?.disconnected ? "disconnect" :
        error instanceof TypeError ? "type" : error instanceof RangeError ? "range" : "other");
    return { at, step, reason, remote: error?.remote === true, retryable: error?.retryable === true };
  } catch {
    return { at, step, reason: "other", remote: false, retryable: false };
  }
}

export class MovementControl extends WorkerEntrypoint {
  command(request) {
    if (!enabled(this.env) || !this.env.MOVEMENT) return disabled();
    return rpcValue(this.env.MOVEMENT.getByName(NAME).command(request));
  }

  input(owner, moves, repeatable = false) {
    if (!enabled(this.env) || !this.env.MOVEMENT_OWNERS || !Number.isInteger(owner) || owner < 1 || owner > OWNERS) return disabled();
    return rpcValue(this.env.MOVEMENT_OWNERS.getByName(ownerName(owner)).input(owner, moves, repeatable));
  }

  baseline(owner, generations) {
    if (!enabled(this.env) || !this.env.MOVEMENT_OWNERS || !Number.isInteger(owner) || owner < 1 || owner > OWNERS) return disabled();
    return rpcValue(this.env.MOVEMENT_OWNERS.getByName(ownerName(owner)).baseline(owner, generations));
  }

  // A socket for the calls each side repeats (worker/crowd/link.js): a node's input to its owner, and the
  // revision check of a home or a node. It has no public route: only the motion and island Workers' private bindings reach it.
  fetch(request) {
    const owner = Number(request.headers.get("x-owner")), home = Number(request.headers.get("x-home"));
    const node = Number(request.headers.get("x-node"));
    if (!enabled(this.env) || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return missing();
    if (owner === 0) return home >= 1 && home <= HOMES || node >= 1 && node <= OWNERS ? this.env.MOVEMENT.getByName(NAME).fetch(request) : missing();
    return owner >= 1 && owner <= OWNERS && Number.isInteger(owner) && this.env.MOVEMENT_OWNERS ?
      this.env.MOVEMENT_OWNERS.getByName(ownerName(owner)).fetch(request) : missing();
  }
}

export class PlatformDirectory extends DurableObject {
  #book;
  #seats;
  #effects;
  #scheduled = 0;
  #renewStep;
  #receipts = new MovementReceipts();
  // The last change that runs alone, and each player's latest admission until it has ended.
  #turn = Promise.resolve();
  #arriving = new Map();
  // Seat calls that can end a membership and still wait for their turn.
  #leaving = 0;
  #until = 0;
  #ahead = 0;
  #called = 0;
  #quiet = null;
  // Bounded counters for the private operator. `since` changes when the object
  // restarts. No account, session or owner name is recorded.
  #health = { since: Date.now(), commands: 0, copies: 0, caught: 0, slowest: 0, schedule: 0, effects: 0, alarms: 0 };

  #init() {
    if (this.#book) return;
    const storage = this.ctx.storage, sql = storage.sql;
    this.#ahead = leaseAhead(this.env);
    this.#book = new MovementBook(storage, undefined, this.#ahead, this.constructor.platform);
    // Only the private fixture entrypoint can restrict one placement pool
    // for a capacity drill. Neither a client nor the island selects a pool.
    const drill = this.constructor.privateCrowd && this.env.ENVIRONMENT === "staging" ? this.env.CROWD_LAYOUT : null;
    this.#seats = new SocketSeats(storage, drill === "two-homes" ? 2 : undefined, this.#ahead, homeSeats(this.env));
    // The composed encounter service also needs its expiry alarm while draining.
    this.#effects = this.constructor.interactions?.(storage, this.#book, this.env);
    // Configuration changes may retire an owner while it still has writers
    // or prepared transfers. Keep serving them without placing new arrivals.
    const scale = this.constructor.platform.scaling?.(this.env);
    const auto = !scale && this.env.DENSITY_BALANCE === "1" && this.env.MOVEMENT_OWNERS;
    const limit = this.env.MOVEMENT_OWNER_LIMIT ?? "32";
    const capacity = scale ? scale.count : !auto ? 2 :
      /^\d{2}$/.test(limit) && +limit >= 32 && +limit <= OWNERS ? +limit : 32;
    if (scale) this.#book.place = scale.place;
    const target = drill === "two-owners" ? 2 : capacity;
    const high = sql.exec("select max(max(owner,coalesce(destination,0))) as n from member").one().n;
    this.#book.count = Math.max(capacity, high || 0);
    this.#book.drainAbove = target;
    if (auto) this.#book.balance = new Balance(sql, target, this.#book.count, !!this.#ahead, homeSeats(this.env));
  }

  // Stored deadlines run ahead of the true ones, which a new object can only guess at. With nobody calling, each
  // alarm would start one and give every vanished player another lease. So store the true ones before the memory
  // goes. Homes call every three seconds: this fires only once the last of them has gone.
  #watch() {
    this.#called = Date.now();
    if (!this.#ahead || this.#quiet !== null) return;
    const check = () => {
      const left = this.#called + QUIET - Date.now();
      this.#quiet = left > 0 ? setTimeout(check, left) : null;
      if (left <= 0) this.ctx.storage.transactionSync(() => {
        const now = Date.now();
        this.#book.leases.settle(now);
        this.#seats.leases.settle(now);
      });
    };
    this.#quiet = setTimeout(check, QUIET);
  }

  // Persist intent before asking another object to freeze or install. The alarm can reconstruct
  // the authoritative side even when the coordinator or original caller never returns.
  async #arm(id, stop = null, generation = null) {
    this.ctx.storage.transactionSync(() => {
      const rows = this.ctx.storage.sql.exec(`insert into repair values (?,?,0,?,?) on conflict(id) do update set
        stop=excluded.stop,generation=excluded.generation where excluded.stop is not null and
        (stop is not excluded.stop or generation is not excluded.generation) returning id`,
        id, Date.now() + 1000, stop, generation);
      if (rows.toArray().length && stop) this.#book.changed();
    });
    await this.#schedule();
  }

  #done(id) { this.ctx.storage.sql.exec("delete from repair where id=?", id); }

  // One at a time, in order of arrival. Only admissions name their player and run side by side:
  // each changes nobody else, and in a crowd that arrives at once every home would wait for the
  // owners of the others. They keep one player's order, and what runs alone waits for them all.
  // blockConcurrencyWhile would hold every other call back too. As there, a change that never
  // ends costs the object its memory.
  #inOrder(run, player) {
    const before = player === undefined ? this.#arriving.values() : [this.#arriving.get(player)];
    const turn = Promise.all([this.#turn, ...before]).then(async () => {
      const timer = setTimeout(() => this.ctx.abort("A movement transition waited too long and the directory was reset"), 30000);
      try { return await run(); }
      finally { clearTimeout(timer); }
    });
    const done = turn.catch(() => {});
    if (player === undefined) this.#turn = done;
    else {
      this.#arriving.set(player, done);
      done.then(() => { if (this.#arriving.get(player) === done) this.#arriving.delete(player); });
    }
    return turn;
  }

  fetch(request) {
    const home = request.headers.get("x-home");
    return acceptLink(this.ctx, home ? "home:" + home : "node:" + request.headers.get("x-node"));
  }

  webSocketMessage(ws, data) { return answer(ws, data, { revision: () => this.command({ op: "revision" }) }); }

  webSocketClose(ws) { ws.close(1000, "done"); }

  async command(request) {
    const platform = this.constructor.platform;
    if (!platform.enabled(this.env) || this.ctx.id.name !== platform.directory) return disabled();
    this.#init();
    this.#watch();
    // Movement nodes have the matching immutable snapshot and enforce its
    // earliest expiry. A revision fence needs no sweep, owner RPC or alarm.
    if (request?.op === "revision") return { ok: true, revision: this.#book.revision() };
    if (typeof request?.op === "string" && request.op.startsWith("socket")) {
      const run = async now => {
        const result = this.#seats.command(request, this.#book, now, this.env);
        await this.#schedule();
        return result;
      };
      // A seat call answers between the steps of a transition, unless it can end a membership.
      // That one takes its turn, and no later seat call overtakes it.
      const now = Date.now();
      if (!this.#leaving && !this.#seats.ends(request, now)) return run(now);
      this.#leaving++;
      return this.#inOrder(() => run(Date.now())).finally(() => { this.#leaving--; });
    }
    if (!this.env.MOVEMENT_OWNERS) return this.#local(request);
    // Order low-frequency control transitions, never the pose stream. Owner RPCs do
    // not call back into the directory. On an uncertain reply recover from SQLite.
    return this.#inOrder(async () => {
      const began = Date.now();
      this.#renewStep = "route";
      try {
        if (request?.request === undefined) return await this.#route(request);
        if (this.env.ENVIRONMENT !== "staging" || !["admit", "read", "recover", "resume", "hold", "release",
          "renew", "snapshot"].includes(request.op)) return disabled();
        const { request: token, ...body } = request;
        // A renewal can include a transfer. Give both sends the original
        // accepted list, move receipt and expiry, even if the owner changed.
        return await this.#receipts.run(this.ctx.storage.sql, token, body, () => this.#route(body, token.until));
      }
      catch (error) {
        this.#health.caught++;
        if (request?.op === "renew") this.#health.renewal ??= renewalFault(this.#renewStep, error);
        return recover();
      }
      finally {
        // A failure here must not cost the caller an answer it already has.
        // The next command or alarm schedules again.
        try { await this.#schedule(); }
        catch { this.#health.schedule++; }
        this.#health.commands++;
        this.#health.slowest = Math.max(this.#health.slowest, Date.now() - began);
      }
    }, request?.op === "admit" ? request.id : undefined);
  }

  async #local(q) {
    const answer = this.#book.command(q, Date.now());
    await this.#schedule();
    return answer;
  }

  #owner(n) { return this.env.MOVEMENT_OWNERS.getByName(this.constructor.platform.ownerName(n)); }

  // Each nested operation gets its own id but shares the original home deadline.
  #transition(until, owner, op, ...args) {
    if (!until) return rpcValue(this.#owner(owner)[op](...args));
    const request = { id: crypto.randomUUID(), until };
    return copyOnce(() => rpcValue(this.#owner(owner).transition(request, op, args)),
      until, () => this.#health.copies++);
  }

  async #install(a, session, until) {
    if (!a.ok || a.state !== "active") return a;
    await this.#arm(a.id);
    if (!await this.#transition(until, a.owner, "install", { ...a, session })) return recover();
    if (!a.awaiting) { this.#done(a.id); return a; }
    const confirmed = this.#book.command({ ...a, session, op: "confirm", transfer: a.committed }, Date.now());
    if (!confirmed.ok || !await this.#transition(until, a.owner, "install", { ...confirmed, session })) return recover();
    this.#done(a.id);
    return { ...confirmed, committed: a.committed };
  }

  async #route(q, until) {
    if (q?.op === "interaction") return this.env.INTERACTION_PILOT === "1" && this.#effects ?
      this.#effects.command(q) : disabled();
    const issue = request => this.#book.command(request, Date.now());
    if (q?.op === "counts") {
      const result = issue(q);
      result.health = { ...this.#health };
      if (!this.#book.balance) return result;
      const repairs = this.ctx.storage.sql.exec("select count(*) as n from repair").one().n;
      result.balancing = this.#book.balance.summary(Date.now(), repairs);
      return result;
    }
    if (q?.op === "snapshot") {
      const sql = this.ctx.storage.sql;
      this.ctx.storage.transactionSync(() => this.#seats.sweep(Date.now(), this.#book));
      const result = issue(q);
      const clients = new Map();
      for (const p of sql.exec("select id,home,token,login,display,until from socket_home")) clients.set(p.id, p);
      for (const m of result.members) if (clients.has(m.id)) {
        const p = clients.get(m.id), until = this.#seats.leases.until(p, Date.now());
        Object.assign(m, { home: p.home, login: p.login, display: p.display, expiresAt: Math.min(until, m.expiresAt) });
      }
      return result;
    }
    if (q?.op === "read") return issue(q);
    if (q?.op === "renew") {
      // Renewals run alone, so these stages cannot mix.
      this.#renewStep = "book";
      const answer = issue(q);
      if (!answer.ok || !answer.accepted.length) return answer;
      const rows = answer.accepted.map(id => this.#book.row(id));
      this.#renewStep = "extend";
      const kept = await this.#transition(until, q.owner, "extend", q.owner,
        rows.map(p => ({ id: p.id, generation: p.generation, session: p.session, until: p.until })), answer.expiresAt, true);
      // An owner from before POSE_RESEND answers with the bare list.
      answer.accepted = kept.accepted ?? kept;
      if (kept.lost?.length) answer.lost = kept.lost;
      if (this.#book.balance && (q.sample || q.occupancy === true)) {
        this.#renewStep = "balance";
        // The member a move would take. A split asks for its home, from an unexpired seat this directory issued.
        const mover = () => q.members.find(m => m?.movable === true && answer.accepted.includes(m.id) &&
          m.session === this.#book.row(m.id)?.session && m.generation === this.#book.row(m.id)?.generation);
        const plan = this.#book.balance.sample(this.#book.counted(), q.owner, q.sample, Date.now(), () => {
          const p = mover();
          return p && this.#seats.seat(p.id, Date.now())?.home;
        });
        answer.decision = plan?.decision || "unknown";
        if (plan?.destination) {
          const p = mover();
          if (p) {
            this.#renewStep = "transfer";
            const moved = await this.#route({ op: "move", id: p.id, session: p.session, generation: p.generation,
              owner: q.owner, destination: plan.destination, transfer: crypto.randomUUID() }, until);
            if (moved.ok) {
              this.#book.balance.moved(q.owner, moved.owner, Date.now(), plan.opening);
              answer.moved = moved;
            }
            if (moved.ok || moved.code === "recover") answer.accepted = answer.accepted.filter(id => id !== p.id);
            if (moved.code === "recover") answer.recover = p.id;
          }
        }
      }
      return answer;
    }
    if (!Number.isSafeInteger(q?.id) || q.id <= 0 || typeof q.session !== "string") return { ok: false, code: "identity" };
    // An authenticated single gateway orders its own replacements. With
    // multiple homes only the latest verified connection gets a retry fence.
    let latest = this.constructor.platform.singleGateway === true;
    if (q.op === "admit" && q.seat) {
      // Only a seat this directory issued may name a home for placement.
      const { home, key } = q.seat;
      const seat = this.#seats.held({ id: q.id, home, key, revision: q.seat.revision }, Date.now(), true);
      if (!seat) return { ok: false, code: "stale" };
      // Two copies of a home can hold the same seat for a while. Only the account's latest connection
      // may replace a membership, or is told which one a lost connection left behind.
      latest = seat.connection === q.seat.connection;
      if (q.replace && !latest) return { ok: false, code: "stale" };
      q = { ...q, near: home };
    } else if (q.op === "admit" && q.near !== undefined) q = { ...q, near: undefined };
    const prior = this.#book.row(q.id);
    const stopping = prior?.stopping && prior.until > Date.now();
    if (stopping && q.op !== prior.stopping && q.op !== "release") return recover();
    if (q.op === "admit") {
      if (prior && q.replace === prior.generation && prior.session !== q.session && prior.until > Date.now()) {
        await this.#arm(q.id);
        await this.#transition(until, prior.owner, "freeze", prior);
        const result = issue(q);
        if (!result.ok) await this.#install(issue({ op: "read", id: prior.id, session: prior.session }), prior.session, until);
        return this.#install(result, q.session, until);
      }
      const result = issue(q);
      // Return only the generation needed for this account, never a roster.
      if (result.code === "stale" && latest && q.replace === 0 && prior) return { ...result, generation: prior.generation };
      return this.#install(result, q.session, until);
    }
    if (q.op === "resume") return this.#install(issue(q), q.session, until);
    // A pending stop is hidden from ordinary reads. Only the matching session may
    // finish that operation (or escalate to release), still fenced by owner and generation.
    const a = stopping && q.session === prior.session ? this.#book.read(prior) : issue({ ...q, op: "read" });
    if (!a.ok) return a;
    if (q.op === "recover" || q.op === "move" && a.committed && a.committed === q.transfer) {
      if (a.pending) issue({ ...a, ...a.pending, session: q.session, op: "cancel" });
      return this.#install(issue({ ...q, op: "read" }), q.session, until);
    }
    if (a.generation !== q.generation || a.owner !== q.owner) return { ok: false, code: "stale" };
    if (["hold", "travel", "release"].includes(q.op)) {
      if (q.op !== "release" && (a.state !== "active" || a.awaiting)) return issue(q);
      await this.#arm(q.id, q.op, q.generation);
      await this.#transition(until, a.owner, "freeze", q);
      const result = issue(q);
      if (result.ok) { this.#done(q.id); await this.#transition(until, a.owner, "retire", q); }
      return result;
    }
    if (q.op !== "move") return { ok: false, code: "operation" };
    const reserved = issue({ ...q, op: "reserve" });
    if (!reserved.ok) return reserved;
    const prepared = issue({ ...q, op: "prepare", ticket: reserved.ticket });
    if (!prepared.ok) return recover();
    await this.#arm(q.id);
    const last = await this.#transition(until, a.owner, "freeze", q);
    const result = last && issue({ ...q, op: "commit", ready: prepared.ready, ...last, action: a.action });
    if (!result?.ok) {
      issue({ ...q, op: "cancel" });
      const restored = await this.#install(issue({ ...q, op: "read" }), q.session, until);
      return restored.ok ? result || { ok: false, code: "no-pose" } : recover();
    }
    const installed = await this.#install(result, q.session, until);
    await this.#transition(until, a.owner, "retire", q);
    return installed;
  }

  // A disable still permits cleanup. Each read enforces expiry even when delivery of an alarm was delayed.
  async alarm() {
    this.#init();
    this.#watch();
    let failed = null;
    const run = async () => {
      try {
        this.#scheduled = 0;
        const now = Date.now(), sql = this.ctx.storage.sql;
        this.ctx.storage.transactionSync(() => {
          this.#seats.sweep(now, this.#book);
          this.#book.sweep(now);
        });
        // Encounter cleanup must not be able to stop lease expiry or repairs.
        try { this.#effects?.sweep(now); }
        catch { this.#health.effects++; }
        sql.exec("delete from repair where id not in (select id from member)");
        if (!this.constructor.platform.enabled(this.env) || !this.env.MOVEMENT_OWNERS) {
          // Retain revocation fences through lease expiry, including disable/re-enable.
          sql.exec("delete from repair where stop is null");
          for (const { id } of sql.exec("select id from repair").toArray())
            sql.exec("update repair set due=? where id=?", this.#book.row(id).until, id);
        }
        for (const job of sql.exec("select * from repair where due<=? order by due limit 4", now).toArray()) {
          const p = this.#book.row(job.id);
          if (!p || p.state !== "active" && job.stop !== "release") { this.#done(job.id); continue; }
          sql.exec("update repair set attempts=attempts+1,due=? where id=?",
            now + Math.min(8000, 1000 * 2 ** Math.min(3, job.attempts)), job.id);
          const op = job.stop && p.generation === job.generation ? job.stop : "recover";
          try { await this.#route({ op, id: p.id, session: p.session, owner: p.owner, generation: p.generation }); }
          catch { /* Next alarm retries only while the lease remains valid. */ }
        }
        await this.#schedule();
      } catch (error) { failed = error; }
    };
    await (this.env.MOVEMENT_OWNERS ? this.#inOrder(run) : run());
    // Raise after its turn: the platform retries the alarm, and the object
    // keeps serving every home in the meantime.
    if (failed) {
      this.#health.alarms++;
      throw failed;
    }
  }

  async #schedule() {
    const storage = this.ctx.storage, now = Date.now();
    const other = storage.sql.exec(`select min(t) as due from
      (select min(deadline) as t from member where deadline is not null union all select min(due) as t from repair)`).one().due;
    const due = Math.min(this.#book.leases.due(now), this.#seats.leases.due(now), this.#seats.hubs.due(), other ?? Infinity, this.#effects?.deadline() ?? Infinity);
    if (!Number.isFinite(due) || this.#scheduled && this.#scheduled <= due) return;
    this.#scheduled = due;
    try { await storage.setAlarm(due); }
    catch (error) { this.#scheduled = 0; throw error; }
  }
}

export class MovementDirectory extends PlatformDirectory {
  static platform = outside;
}

export default { fetch: () => new Response("Not found", { status: 404 }) };
