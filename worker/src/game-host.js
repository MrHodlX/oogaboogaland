// One instance of a game the Worker hosts (games.js): a Durable Object per kind and venue, named only by the Worker
// (index.js `handleGame`, which also decides who each player is), holding the sockets of the pages that follow it and
// running the kind's rules on the server's clock. Restricted Ember Den tables verify admission with the room.
// A private suite's door is the aquarium Room's until a private game locks it, and this object's while it does.
// Each game's ticks and dealing stay local to its instance.
//
// From the room's patterns (room.js): hibernatable sockets with attachments, one socket per account (a newer one kicks
// the older with `replaced`), a cap on sockets (`full`), per-socket token buckets (protocol.js `takeToken`), and the
// false/null convention for unreadable and unwanted messages. Pages send JSON text; nothing else is read.
//
// The tick: a setTimeout chain that runs only while the kind says it runs (`running`), each call a `step` the kind
// keeps to its own fixed steps, so an idle instance has no timer and can hibernate (billed only while awake). It comes
// every `tickMs`, unless the game asks for its next one itself (`nextTickIn(now)`, ms, at most two ticks away): a
// poker table does; the ghost hunt does not. Every tick
// it sends the kind's motion (game-wire.js bytes, when the kind writes one) to every socket; every `stateEvery` ticks,
// and at once whenever something changed, its state as JSON text (`{ t: "state", now, s }`), which a page joining gets
// at once too. While the game runs it saves the kind's record every `SAVE_MS` and on every change, so an instance
// started again (a deploy drops every socket and restarts every object) picks the game up where it stopped; a game that
// runs down deletes its own, and an alarm set with the first save deletes one left older than `RESUME_MS` (or the
// kind's own `keepMs`: the Keep's ships outlast their players an hour), so no record (it names its players' accounts)
// outlives its game, even when nobody comes back to wake the object. A kind's `restore(data, now, at)` hears when its
// record was saved.
//
// Optional, per kind: `stateFor(p)` gives each page a state of its own (a poker table's hole cards go only to their
// owner), in place of one `state()` for everyone; `watchers` lets a page with no sign-in follow (the Worker vouches for
// nobody: it gets a negative id of its own, never an account's, and can only watch), at most `limits.watchers` of them,
// and a signed-in player arriving at a full instance takes the oldest watcher's place rather than being refused;
// `accounts` keeps a record per account apart from the game's record (`account:<id>`), read as a player joins
// (`join(p, now, kept)`), written as the game hands them over (`accountWrites()`), deleted with the account
// (`forgetAccount`, DELETE /api/me), and swept by the alarm `ACCOUNT_KEEP_MS` after it was last written or its
// account last joined, so none outlives its account for long even if the deletion never reached it; `summary(now)` is
// a short public read for the Worker (`summary`), which wakes the object but starts nothing; `durable` writes the game's
// record and the accounts' records in one put, confirmed (no `allowUnconfirmed`) before the state that follows goes out,
// so a page never hears of a change storage lost (a failed write resets the object to its last record); `wakeAt(now)`
// names a moment the game must reach while it is not running (a poker hand a person is dealt into with nobody connected;
// the island's world, which never runs, so its object sleeps between updates with its pages connected), and the alarm
// wakes the object then to `step` it, and again for the next, until nothing is due; `run(env, job)` does the work outside the
// object a game asks for (`jobs()`: a poker table's changes to its players' chips), one at a time in order, each answer
// handed back (`ran(job, result, now)`) and the game saved before the next. One that fails is run again, at the next message
// or RETRY_MS on; an account's record of work left undone is offered back to the game by the alarm (`owes`).
import { DurableObject } from "cloudflare:workers";
import { CLOSE_KICK, CLOSE_PROTOCOL, pokerSuites, pokerSlotFloor, rollers, inspectReporter, playerFromHeaders, flooding, floodList, takeToken } from "./protocol.js";
import { kindOf } from "./games.js";
import * as hunts from "./hunt-matches.js";
import { mayHost } from "./poker-hosting.js";
import * as suiteHosting from "./ooga-plus-suites.js";
import "../../src/js/game-wire.js";

const WIRE = globalThis.BL.gameWire;
const SAVE_MS = 5000, RESUME_MS = 10 * 60000, ACCOUNT = "account:", ACCOUNT_KEEP_MS = 30 * 86400000, RETRY_MS = 5000;
// A socket whose page (game-net.js pings every 10 s) has said nothing this long is a lost one.
const SILENT_MS = 25000;
// The least time between two batches of what pages said (`relay`). The first after a pause goes at once.
const SAY_MS = 100;

export class GameHost extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // What the inspector hears (inspect-report.js): joins, drops and kicks, and the game's state riding its ticks.
    this.inspect = inspectReporter(ctx, env, "GameHost", () => this.name, () => this.inspectState());
    this.tickDue = 0;
    // Account id → { ws, id, login, display, debug, buckets }.
    this.sockets = new Map();
    // What pages said that the others are still to be sent, and when they last were.
    this.said = [];
    this.saidAt = 0;
    this.sayTimer = 0;
    this.floods = floodList();
    this.kind = null;
    // A private suite's session (poker-suites.js), whole only while its private game keeps it here: an unlocked suite's
    // is the aquarium Room's, and this holds only what that Room was last told. `due`: what it is still to hear ("open" who
    // hosts an unlocked room or that it locks, "door" a change in a locked one, "back" the session handed back).
    this.suite=null;this.suiteIndex=-1;this.suiteWork=null;this.suiteLefts=0;this.suiteRetry=0;
    this.game = null;
    this.queue = [];
    this.working = null;
    this.name = "";
    this.timer = 0;
    this.ticks = 0;
    this.forgetGeneration = 0;
    this.savedAt = 0;
    this.stored = false;
    this.sweeping = false;
    this.alarmAt = 0;
    this.frame = WIRE.frame();
    this.bytes = new ArrayBuffer(WIRE.size(WIRE.MAX_ROWS, WIRE.MAX_CONFIRMS));
    const debug = String(env.GAME_DEBUG_IDS || "").split(",").map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
    this.debugIds = new Set(debug);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      for (const ws of ctx.getWebSockets()) {
        const a = ws.deserializeAttachment();
        if (!a || !Number.isSafeInteger(a.id) || !this.bind(a.name)) continue;
        this.sockets.set(a.id, this.record(ws, a));
      }
      const suite=await ctx.storage.get("privateSuite");
      if(suite && this.bind(suite.name) && this.suiteIndex>=0)this.suite=suite.state;
      const saved = await ctx.storage.get("game");
      this.stored = !!saved;
      const alarmAt = await ctx.storage.getAlarm();
      this.sweeping = alarmAt !== null;
      this.alarmAt = alarmAt || 0;
      if (saved && typeof saved === "object" && this.bind(saved.name) && Date.now() - saved.at < this.keepMs()) this.game.restore(saved.data, Date.now(), saved.at);
      else if (saved) await ctx.storage.delete("game");
      // The sockets that slept with the object join its game again, so a kind that counts who follows it (a poker
      // table, the island's world) runs for them, each account with its record.
      for (const p of this.sockets.values()) {
        const kept = this.kind.accounts && !p.watcher ? (await ctx.storage.get(ACCOUNT + p.id)) ?? null : null;
        if(this.suite?.locked && !pokerSuites.insideSuite(this.suite,p.id)){
          this.sockets.delete(p.id);p.ws.serializeAttachment(null);p.ws.close(CLOSE_KICK,"suite closed");continue;
        }
        this.game.join(p, Date.now(), kept);
      }
      if (this.hunt) await this.checkHunt();
      // (not waited on: nothing reaches the object before this returns)
      this.work();
      this.schedule();
      this.wake();
      this.inspect.woke(this.sockets.size);
    });
  }

  // How long a record outlasts its last save: the kind's own, else `RESUME_MS`.
  keepMs() {
    return this.kind && this.kind.keepMs > 0 ? this.kind.keepMs : RESUME_MS;
  }

  // The records' sweep: the game's left `keepMs()` after its last save goes, and each account's left `ACCOUNT_KEEP_MS`
  // (or one with no stamp); the alarm is set again for the next to come due.
  async alarm() {
    this.sweeping = false;
    const now = Date.now();
    let next = Infinity;
    // A game due to move while it is not running moves now, and its record (and any settlement) is written first.
    if (this.game && this.game.wakeAt && !this.game.running(now)) {
      // (a kept poker table with nobody following it plays on only while anyone is in the Ember Den: both rooms count)
      if (this.game.kept && this.game.kept()) {
        let there = true;
        try {
          const occupied = await Promise.all([rollers.floorRoom(this.env), "emberden-aquarium"].map(name => this.env.ROOM.getByName(name).denOccupied()));
          there = occupied.some(Boolean);
        } catch { /* the room unreachable: play on, and ask again next time */ }
        if (this.game.den(there, now) && !await this.save(now)) throw new Error("The game's record was not saved");
      }
      const due = this.game.wakeAt(now);
      if (due && due <= now && this.game.step(now) && !await this.save(now)) throw new Error("The game's record was not saved");
      const again = this.game.wakeAt(now);
      if (again) next = again;
    }
    const saved = await this.ctx.storage.get("game");
    if (saved) {
      if (saved.name && !this.kind) this.bind(saved.name);
      const keep = this.keepMs();
      if (now - saved.at >= keep) await this.ctx.storage.delete("game");
      else next = Math.min(next, saved.at + keep);
    }
    for (const [key, kept] of await this.ctx.storage.list({ prefix: ACCOUNT })) {
      const at = kept && Number.isFinite(kept.at) ? kept.at : 0;
      if (kept && kept.name && this.bind(kept.name) && this.game.owes && this.game.owes(Number(key.slice(ACCOUNT.length)), kept)) { next = Math.min(next, now + RETRY_MS); continue; }
      const keep = this.kind?.accountKeepMs ?? ACCOUNT_KEEP_MS;
      if (now - at >= keep) await this.ctx.storage.delete(key);
      else next = Math.min(next, at + keep);
    }
    if(this.suite){
      this.settleSuite(now);
      if(this.suiteUnsaid())try { await this.publishSuite(); } catch { next=Math.min(next,now+RETRY_MS); }
      next=Math.min(next,this.suiteDeadline(now));
    }
    if (next < Infinity) this.sweep(next);
    await this.work();
  }

  // The game's work outside the object, run in order (see `run` above). Resolves once there is none left, or one failed.
  work() {
    if (!this.game || !this.game.jobs) return null;
    this.queue.push(...this.game.jobs());
    if (!this.working && this.queue.length) this.working = this.runJobs();
    return this.working;
  }

  async runJobs() {
    try {
      while (this.queue.length) {
        const job = this.queue[0];
        let result;
        try { result = await this.kind.run(this.env, job); } catch { this.sweep(Date.now() + RETRY_MS); return; }
        this.queue.shift();
        const now = Date.now(), changed = this.game.ran(job, result, now);
        this.queue.push(...this.game.jobs());
        this.save(now);
        if (changed) this.broadcastState(now);
        this.schedule();
      }
    } finally {
      // (as the queue is found empty, not a moment later: a job handed over in between would wait for the next one)
      this.working = null;
    }
  }

  // The alarm at `at`, unless one is already set as soon.
  sweep(at) {
    if (this.sweeping && this.alarmAt <= at) return;
    this.sweeping = true;
    this.alarmAt = at;
    Promise.resolve(this.ctx.storage.setAlarm(at)).catch(() => { this.sweeping = false; });
  }

  // The kind this object is, from its name (the Worker's `x-game-name`, kept in every socket's attachment and the saved
  // record): true once bound, and only ever to one name.
  bind(name) {
    if (this.kind) return name === this.name;
    const kind = kindOf(name);
    if (!kind) return false;
    this.name = name;
    this.kind = kind;
    this.highRoller=/^(poker:hr-p|blackjack:hr-b)[1-4]:v1$/.test(name);
    this.suiteIndex=pokerSuites.suiteIndex(name);
    if(this.suiteIndex>=0)this.suite=pokerSuites.emptySuite();
    this.game = kind.create(Date.now(), this.env, name);
    return true;
  }

  record(ws, a) {
    if (a.hunt) this.hunt = true;
    // Keep the private hint with this socket. A wake or a hand in progress must not depend on D1.
    const host = this.suiteIndex >= 0 && (this.env.OOGA_PLUS_POKER === "1" ? a.suiteOffer === true : mayHost(this.env, a.id));
    return { ws, at: Date.now(), id: a.id, login: a.login, display: a.display, hunt: a.hunt, many: !!a.many, watcher: !!a.watcher, debug: this.debugIds.has(a.id), mayHost: host,
      retryHost: this.env.OOGA_PLUS_POKER === "1" && a.suiteOffer === null, buckets: Object.create(null) };
  }

  endHuntVisit(id, key) {
    this.huntRevision = (this.huntRevision || 0) + 1;
    const p = this.sockets.get(id);
    if (p?.hunt && p.hunt.key === key) this.evict(p, "visit ended");
  }

  // Repair a lost departure in one batch per occupied match. A stale
  // response may remove only the actual socket checked, never its successor.
  async checkHunt() {
    this.checkingHunt = true;
    const pages = [...this.sockets.values()].filter(p => p.hunt);
    const seats = pages.map(p => [p.id, p.hunt.key]);
    let present = [];
    try {
      present = await this.env.ROOM.getByName("arcade").huntVisitors(this.ctx.id.name, seats);
    } catch { /* close on a lost membership authority */ }
    for (const p of pages) {
      if (this.sockets.get(p.id) === p && !present.includes(p.id)) this.evict(p, "visit ended");
    }
    this.huntTimer = null;
    this.checkingHunt = false;
    this.watchHunt();
  }

  watchHunt() {
    if (!this.checkingHunt && !this.huntTimer && this.sockets.size) this.huntTimer = setTimeout(() => this.checkHunt(), 5000);
  }

  async fetch(request) {
    if (request.headers.get("upgrade") !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const who = playerFromHeaders(request.headers), name = request.headers.get("x-game-name") || "";
    const watching = !who && request.headers.get("x-game-watcher") === "1";
    if (who ? !who.contributor : !watching) return new Response("Contributors with an Ooga only", { status: 403 });
    // Put out for flooding (protocol.js): back once it has waited.
    if (who && this.floods.has(who.id, Date.now())) return new Response("Too many messages", { status: 429 });
    if (!this.bind(name)) return new Response("No such game", { status: 404 });
    if (watching && !this.kind.watchers) return new Response("Sign in first", { status: 403 });
    let hunt;
    if (this.kind.id === "ghost-hunt" && this.env.HUNT_MATCHES === "1" && hunts.enabled(this.env)) {
      const revision = this.huntRevision, token = request.headers.get("x-game-hunt");
      if (token) hunt = await this.env.ROOM.getByName("arcade").consumeHunt(who.id, name, this.ctx.id.name, token);
      if (!hunt || revision !== this.huntRevision) return new Response("Retry entry", { status: 403 });
    }
    if(this.suite && (!who || this.suite.locked && !pokerSuites.insideSuite(this.suite,who.id)))return new Response("Private suite",{status:403});
    if(this.highRoller && (!who || !await this.env.ROOM.getByName(rollers.floorRoom(this.env)).deckGuest(who.id)))return new Response("High Rollers guests only",{status:403});
    // (a session on its way between this object and the Room settles first, so one of them marks who is at the table)
    if(this.suite && (this.suiteWork || this.suite.due))try { await this.publishSuite(); } catch { return new Response("Retry connection",{status:503}); }
    const generation = this.forgetGeneration, suiteLefts=this.suiteLefts, suiteGeneration=this.suite?.locked?this.suite.generation:null;
    if(this.suite){
      const room=this.env.ROOM.getByName("emberden-aquarium");
      if(!await room.suitePresent(who.id,this.suiteIndex,suiteGeneration))return new Response("Enter the suite first",{status:403});
    }
    if (who && this.kind.admit) {
      try {
        if (!await this.kind.admit(this.env, who.id, request.headers.get("x-game-session"))) return new Response("Session expired", {status:403});
      } catch { return new Response("Account check unavailable", {status:503}); }
    }
    const offer = this.suite && this.env.OOGA_PLUS_POKER === "1" ? await suiteHosting.offer(this.env, who.id) : null;
    const kept = who && this.kind.accounts ? (await this.ctx.storage.get(ACCOUNT + who.id)) ?? null : null;
    // Reload the latest owner after admission, then fence deletion across both reads.
    if (this.kind.admit && generation !== this.forgetGeneration) return new Response("Retry connection", {status:503});
    // A record's account came back: its sweep starts over.
    if(this.suite?.locked && (suiteGeneration!==null && this.suite.generation!==suiteGeneration || !pokerSuites.insideSuite(this.suite,who.id)))return new Response("Private suite",{status:403});
    // (someone left the room meanwhile, or it unlocked: asked again, in case it was them, or for the Room to mark them)
    if(this.suiteLefts!==suiteLefts || suiteGeneration!==null && !this.suite.locked)return new Response("Retry connection",{status:503});
    // At the table, as the Room marks those of an unlocked room (`suitePresent`): the mark goes back with the session, so
    // leaving after the room has unlocked still stands them up.
    const seen=this.suite?.locked && this.suite.occupants.find(q=>q.id===who.id);
    if(seen && !seen.table){seen.table=true;Promise.resolve(this.ctx.storage.put("privateSuite",{name,state:this.suite})).catch(()=>{});}
    if (kept && this.kind.accountKeepMs !== Infinity) this.keepAccount(who.id, kept, Date.now());

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const id = who ? who.id : this.watcherId();
    this.ctx.acceptWebSocket(server, [String(id)]);
    const older = who && this.sockets.get(id);
    if (older) this.evict(older, "replaced");
    // A signed-in player is never refused for watchers: the oldest makes room. Watchers have their own cap.
    if (who && this.sockets.size >= this.kind.limits.sockets) {
      for (const w of this.sockets.values()) if (w.watcher) { this.evict(w, "full"); break; }
    }
    if (this.sockets.size >= this.kind.limits.sockets || !who && this.watcherCount() >= this.kind.limits.watchers) {
      this.inspect.event("full", who || { id, login: "" });
      this.send(server, { t: "kick", reason: "full" });
      server.close(CLOSE_KICK, "full");
      return new Response(null, { status: 101, webSocket: client });
    }
    const a = who ? { id, login: who.login, display: who.display, name } : { id, login: "", display: "", name, watcher: true };
    if (hunt) a.hunt = hunt;
    if (request.headers.get("x-game-many") === "1") a.many = true;
    if (this.suite && this.env.OOGA_PLUS_POKER === "1") a.suiteOffer = offer;
    server.serializeAttachment(a);
    const p = this.record(server, a), now = Date.now();
    // What was said before they came is in the state they are about to get.
    this.tellSaid(now);
    this.sockets.set(id, p);
    if (hunt) this.watchHunt();
    this.inspect.event("join", p, { replaced: !!older });
    // (`true` from a game's `join` or `leave`: the others are told at once too)
    const told = this.game.join(p, now, kept) === true;
    this.flush();
    this.send(server, { t: "welcome", you: id, kind: this.kind.id, now, tickMs: this.kind.tickMs });
    if (told) this.broadcastState(now); else this.send(server, this.stateMessage(now, p));
    this.schedule();
    this.work();
    this.wake();
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, message) {
    const p = this.byWs(ws);
    if (!p) return;
    this.inspect.count("in");
    if (flooding(p, message, Date.now(), p.watcher ? 0.1 : 1)) {
      if (!p.watcher) this.floods.add(p.id, Date.now());
      this.evict(p, "flood");
      return;
    }
    if (typeof message !== "string" || message.length > this.kind.limits.chars) { this.close(p, "unreadable message"); return; }
    let raw;
    try { raw = JSON.parse(message); } catch { this.close(p, "unreadable message"); return; }
    const msg = this.kind.parse(raw, this.highRoller);
    if (msg === false) { this.close(p, "unreadable message"); return; }
    if (!msg) return;
    const now = Date.now(), name = this.kind.bucketOf(msg.t), b = this.kind.buckets[name];
    const bucket = p.buckets[name] || (p.buckets[name] = { tokens: b.burst, at: now });
    if (!takeToken(bucket, b.rate, now, b.burst)) return;
    if (p.hunt?.role === "watch") return;
    if(this.highRoller && msg.t==="sit"){
      return this.env.ROOM.getByName(rollers.floorRoom(this.env)).deckGuest(p.id).then(ok=>{
        if(this.byWs(ws)!==p)return;
        if(ok)return this.applyMessage(p,msg,Date.now());
        else this.evict(p,"visit ended");
      });
    }
    if (this.suite) {
      const pilot = this.env.OOGA_PLUS_POKER === "1";
      if (msg.t === "stand") p.suiteCheck = null;
      if (pilot && msg.t === "sit" && !this.game.suiteTable().host) return this.checkSuiteStart(p, msg, null);
      if (msg.t === "setup") {
        const choice = this.game.suiteChoice(p.id);
        if (pilot && choice !== null) return choice ? this.checkSuiteStart(p, msg, choice) : undefined;
        // After a rollback the retained choice still needs the legacy grant.
        if (choice && !p.mayHost) return this.applyMessage(p, { t: "stand" }, now);
      }
    }
    return this.applyMessage(p,msg,now);
  }

  // A hint can go stale while the visitor walks to a chair or chooses rules.
  // A seat in an existing game and changes to its rules never require another grant.
  async checkSuiteStart(p, msg, choice) {
    if (p.suiteCheck) return;
    p.suiteCheck = msg;
    let slot;
    try {
      const current = () => this.sockets.get(p.id) === p && p.suiteCheck === msg &&
        (!choice || this.game.suiteChoice(p.id) === choice);
      let present = false;
      try {
        const room = this.env.ROOM.getByName("emberden-aquarium");
        present = await room.suitePresent(p.id, this.suiteIndex, this.suite.locked ? this.suite.generation : null, true);
      } catch { /* A room that cannot confirm this visit cannot open a game. */ }
      if (!current()) return;
      if (present && (choice || !this.game.suiteTable().host))
        slot = choice ? await suiteHosting.reserve(this.env, p.id) : await suiteHosting.check(this.env, p.id);
      if (!current()) return;
      // Another first chair may have won during the account read. The same
      // visitor can still join that game under the usual guest rules.
      if (present && !choice && this.game.suiteTable().host) return this.applyMessage(p, msg, Date.now());
      const now = Date.now(), allowed = choice ? slot?.state === "reserved" && now < slot.stopAt : slot?.state === "allow";
      const denied = slot?.state === "deny";
      if (allowed || denied) {
        this.game.suiteOffer(p.id, allowed);
        if (p.retryHost || p.mayHost !== allowed) {
          p.retryHost = false;
          p.mayHost = allowed;
          p.ws.serializeAttachment({ ...p.ws.deserializeAttachment(), suiteOffer: allowed });
        }
      }
      if (allowed) return this.applyMessage(p, msg, now);
      // A lapsed host gives the choice back. A temporary failure leaves it available for retry.
      if (choice && denied) this.applyMessage(p, { t: "stand" }, now);
      this.send(p.ws, { t: "state", now, s: this.game.stateFor(p, now), suiteStart: denied ? "denied" : "retry" });
    } finally {
      if (p.suiteCheck === msg) p.suiteCheck = null;
      if (slot?.state === "reserved") await suiteHosting.release(this.env, slot);
    }
  }

  applyMessage(p,msg,now) {
    // Saved before the state goes out, so a durable kind's page hears only what storage holds.
    // `{ relay }` hands what one page said on to the others (`relay`), nothing kept and no state sent.
    const said = this.game.message(p, msg, now), changed = !!said && !said.relay;
    if (changed) this.save(now);
    this.flush();
    if (changed) { if (!this.kind.stateOnTick) this.broadcastState(now, said.recipients); }
    else if (said && said.relay) this.relay(p, said.relay, said.recipients);
    this.schedule();
    return this.work();
  }

  // On this compatibility date close handlers must not call ws.close() (room.js).
  webSocketClose(ws, code, reason, wasClean) {
    const p = this.byWs(ws);
    if (p) this.drop(p, "closed", { code, said: reason, clean: wasClean });
  }

  webSocketError(ws, error) {
    const p = this.byWs(ws);
    if (p) this.drop(p, "error", { error: String((error && error.message) || error || "") });
  }

  byWs(ws) {
    const a = ws.deserializeAttachment();
    const p = a && this.sockets.get(a.id);
    return p && p.ws === ws ? p : null;
  }

  drop(p, reason = "closed", detail = null) {
    if (this.sockets.get(p.id) !== p) return;
    this.inspect.event("leave", p, { reason, ...detail });
    this.sockets.delete(p.id);
    if (p.hunt && !this.sockets.size) { clearTimeout(this.huntTimer); this.huntTimer = null; }
    const now = Date.now();
    const told = this.game.leave(p, now) === true;
    if (this.kind.durable) this.save(now);
    else this.flush();
    if (told) this.broadcastState(now);
    this.work();
    this.wake();
  }

  // The alarm set for the game's next due moment while it is not running (`wakeAt`).
  wake() {
    this.tellSuite();
    if (!this.game || !this.game.wakeAt || this.game.running(Date.now())) return;
    const at = this.game.wakeAt(Date.now());
    if (at) this.sweep(at);
  }

  close(p, reason) {
    this.drop(p, "protocol", { code: CLOSE_PROTOCOL });
    try { p.ws.close(CLOSE_PROTOCOL, reason); } catch { /* already closed */ }
  }

  evict(p, reason) {
    this.drop(p, reason, { code: CLOSE_KICK });
    this.send(p.ws, { t: "kick", reason });
    try {
      p.ws.serializeAttachment(null);
      p.ws.close(CLOSE_KICK, reason);
    } catch { /* already closed */ }
  }

  send(ws, msg) {
    try { ws.send(typeof msg === "string" || msg instanceof ArrayBuffer ? msg : JSON.stringify(msg)); } catch { /* closing */ }
  }

  broadcast(msg) {
    for (const p of this.sockets.values()) this.send(p.ws, msg);
  }

  stateMessage(now, p) {
    return JSON.stringify({ t: "state", now, s: this.game.stateFor ? this.game.stateFor(p, now) : this.game.state() });
  }

  // One message for all, or private states. A game changing only private
  // fields can name the affected players, as for arcade viewer counts.
  broadcastState(now, recipients) {
    this.tellSuite();
    // What was said before this state goes ahead of it, or an old row would follow a newer one.
    this.tellSaid(now);
    if (!this.game.stateFor) { this.broadcast(this.stateMessage(now)); return; }
    if (recipients) {
      for (const id of recipients) {
        const p = this.sockets.get(id);
        if (p) this.send(p.ws, this.stateMessage(now, p));
      }
      return;
    }
    for (const p of this.sockets.values()) this.send(p.ws, this.stateMessage(now, p));
  }

  watcherCount() {
    let n = 0;
    for (const p of this.sockets.values()) if (p.watcher) n++;
    return n;
  }

  // An account's record, stamped now, and the sweep set for it. Not waited on, as `save`.
  keepAccount(id, data, now) {
    Promise.resolve(this.ctx.storage.put(ACCOUNT + id, { ...data, at: now })).catch(() => {});
    this.sweep(now + ACCOUNT_KEEP_MS);
  }

  // A watcher's id: negative, so never an account's, and not one a socket here holds.
  watcherId() {
    let id;
    do id = -1 - Math.floor(Math.random() * 0x7fffffff); while (this.sockets.has(id));
    return id;
  }

  // The accounts' records the game has changed, written (or deleted, for null) in order. Not waited on, as `save`.
  flush() {
    if (!this.game || !this.game.accountWrites) return;
    const now = Date.now(), writes = this.game.accountWrites();
    // A durable kind's go with its record, in one write.
    if (this.kind.durable) { if (writes.length) this.save(now, writes); return; }
    for (const [id, data] of writes) {
      if (data === null) Promise.resolve(this.ctx.storage.delete(ACCOUNT + id)).catch(() => {});
      else this.keepAccount(id, data, now);
    }
  }

  // Called by the Worker (DELETE /api/me, api.js): the account's socket is closed, the game lets go of it, and its record
  // goes. `name` is this object's, as the Worker named it; true once done.
  async forgetAccount(name, id) {
    if (!this.bind(name) || !this.kind.accounts || !Number.isSafeInteger(id) || id <= 0) return false;
    this.forgetGeneration++;
    const p = this.sockets.get(id);
    if (p) this.evict(p, "deleted");
    const now = Date.now(), changed = this.game.forget ? this.game.forget(id, now) : false;
    if(this.suite?.locked){
      const {host,locked}=this.game.suiteTable(),s=this.suite;
      pokerSuites.govern(s,host,locked);
      pokerSuites.forget(s,id,now,this.game.suiteSettled());
      s.due=s.locked?"door":"back";
    }
    if (!this.kind.durable) this.flush();
    else if ((this.stored || changed || this.kind.keepMs !== Infinity) && !await this.save(now)) return false;
    await this.ctx.storage.delete(ACCOUNT + id);
    if(this.suite && this.suiteUnsaid()){
      const deadline=this.suiteDeadline(now);
      if(Number.isFinite(deadline))this.sweep(deadline);
      // (`due` is kept, so a publication that failed is made again even when the id has already gone)
      await this.publishSuite();
    }
    if (changed) this.broadcastState(now);
    this.schedule();
    return true;
  }

  // Trusted RPC from the island room. Occupancy gates the socket at the same object that sends cards.
  // Only the room gets member ids. Its hallway broadcast uses the public fields alone.
  ownedStack(name,id,sid) {
    if(!this.bind(name) || !this.game.ownedStack || !Number.isSafeInteger(id) || !sid)return null;
    return this.game.ownedStack(id,sid);
  }

  // Called by the Worker for /api/me (game-summaries.js `keptSeat`): until when this table keeps account `id`'s chair with
  // their page gone, 0 for none. A page that has pinged within SILENT_MS is still there: another tab or device plays on.
  seatKept(name, id) {
    if (!this.bind(name) || !this.game.seatKept || !Number.isSafeInteger(id)) return 0;
    const p = this.sockets.get(id), heard = p && this.ctx.getWebSocketAutoResponseTimestamp(p.ws);
    return p && Date.now() - Math.max(p.at, heard ? +heard : 0) < SILENT_MS ? 0 : this.game.seatKept(id);
  }

  // (with the session itself once the room has unlocked: the aquarium Room keeps it again)
  suiteView() { return pokerSuites.viewOf(this.suite,this.suiteIndex,!this.suite.locked); }

  suiteDeadline(now) { return this.suite.locked?pokerSuites.nextDeadline(this.suite,now,this.game.suiteWaits()?300000:5000):Infinity; }

  // Whether the aquarium Room is still to hear something of this suite: the table says who hosts and whether the game is
  // private, and the door follows it.
  suiteUnsaid() {
    const s=this.suite,{host,locked}=this.game.suiteTable();
    return !!s.due || s.host!==host || !!s.locked!==!!locked;
  }

  // A locked room as its table has it now: its host and its door, and the whole session over once it is empty and settled.
  settleSuite(now) {
    const s=this.suite;
    if(!s.locked)return;
    const {host,locked}=this.game.suiteTable(),governed=pokerSuites.govern(s,host,locked);
    if(pokerSuites.reconcile(s,now,this.game.suiteSettled()) || governed)s.due=s.locked?"door":"back";
  }

  // Not waited on by the table. A room out of reach is told again by the alarm.
  tellSuite() {
    if(!this.suite || this.suiteWork || Date.now()<this.suiteRetry || !this.suiteUnsaid())return;
    this.publishSuite().catch(()=>{this.suiteRetry=Date.now()+RETRY_MS;this.sweep(this.suiteRetry);});
  }

  // One telling at a time, until the Room has heard all of it.
  publishSuite() {
    return this.suiteWork ||= this.sayAll().finally(()=>{this.suiteWork=null;});
  }

  async sayAll() {
    const room=this.env.ROOM.getByName("emberden-aquarium"),s=this.suite;
    const put=()=>this.ctx.storage.put("privateSuite",{name:this.name,state:s});
    while(this.suiteUnsaid()) {
      const {host,locked}=this.game.suiteTable();
      if(s.locked || s.due==="back") {
        // This object's session: a change in it, or the whole of it handed back as the room unlocks.
        if(s.locked){pokerSuites.govern(s,host,locked);s.due=s.locked?"door":"back";}
        await put();
        const told=s.revision;
        await room.suiteChanged(this.suiteView());
        if(s.revision===told)s.due="";
      } else {
        // The Room's session: it hears who hosts, and hands the session over once a private game locks the door.
        s.due="open";
        await put();
        const session=await room.suiteGoverned(this.suiteIndex,host,locked);
        if(!session)throw new Error("The suite's session is not the Room's");
        Object.assign(s,session,{due:""});
        if(s.locked)for(const p of this.sockets.values())if(!pokerSuites.insideSuite(s,p.id))this.evict(p,"suite closed");
      }
      // (an unlocked room's occupants are the Room's to keep)
      if(!s.locked && !s.due)s.occupants=[];
      await put();
    }
    const deadline=this.suiteDeadline(Date.now());
    if(Number.isFinite(deadline))this.sweep(deadline);
  }

  // Trusted RPC from the aquarium Room: someone who had this table open has left its unlocked room.
  async suiteLeft(name,id,op) {
    if(!this.bind(name) || !this.suite)return;
    this.suiteLefts++;
    const p=this.sockets.get(id);
    if(!p)return;
    const now=Date.now(),changed=op!=="disconnect" && this.game.message(p,{t:"suite-leave"},now);
    this.evict(p,"suite closed");
    if(changed)this.broadcastState(now);
    this.work();this.schedule();
  }

  async changeSuite(name,id,generation,op,arg) {
    if(!this.bind(name) || !this.suite || !Number.isSafeInteger(id) || id<1)return null;
    if(this.suiteWork || this.suite.due)await this.publishSuite();
    // An unlocked room's door is the Room's own.
    if(!this.suite.locked)return {moved:true};
    const now=Date.now(),s=this.suite;
    const ok=pokerSuites.apply(s,id,generation,op,arg,now);
    if(ok) {
      for(const p of this.sockets.values()){
        if(pokerSuites.insideSuite(s,p.id))continue;
        if(op!=="disconnect")this.game.message(p,{t:op==="leave" && p.id===id?"suite-leave":"suite-evict"},now);
        this.evict(p,"suite closed");
      }
      this.work();this.schedule();
    }
    this.settleSuite(now);
    // (the Room hears this by the answer, and again in case the answer is lost)
    if(ok)s.due=s.locked?"door":"back";
    await this.ctx.storage.put("privateSuite",{name,state:s});
    const deadline=this.suiteDeadline(now);
    if(Number.isFinite(deadline))this.sweep(deadline);
    const view=this.suiteView();
    this.tellSuite();
    return {ok,...view};
  }

  // Only the aquarium Room calls this. Never accept a meter amount or
  // cabinet from a page. Checkpoint before telling players and the rail.
  async guestPull(beat) {
    const now=Date.now();
    if(!this.bind(pokerSlotFloor.host) || !this.game.guestPull(beat,now))return false;
    if(!await this.save(now))return false;
    this.broadcastState(Date.now());
    return true;
  }

  // Called by the Worker for the lobby (game-summaries.js): the game's short public summary, or null.
  async summary(name, named = false, terrace = false) {
    if (!this.bind(name) || this.highRoller && !(terrace && named) || this.suite || !this.game.summary) return null;
    return this.game.summary(Date.now(), named);
  }

  /** What one page said, handed on to the other pages of the instance: nothing kept. A page that reads several at once
   *  (`many`) is sent `{ t: "rs", a: [[id, m], ...] }` at most every `SAY_MS`, without what the game says it is too far
   *  off to show (`hears(id, m)`); any other, each at once as `{ t: "r", id, m }`. */
  relay(from, m, recipients) {
    // A game may route a frame straight to its subscribers. Keep large cabinet
    // pictures out of the shared batch and resolve the audience at send time.
    if (recipients) {
      const msg = JSON.stringify({ t: "r", id: from.id, m });
      for (const id of recipients) {
        const p = this.sockets.get(id);
        if (p && p !== from) this.send(p.ws, msg);
      }
      return;
    }
    let single = null, many = false;
    for (const p of this.sockets.values()) if (p !== from) {
      if (p.many) many = true;
      else this.send(p.ws, single ||= JSON.stringify({ t: "r", id: from.id, m }));
    }
    if (!many) return;
    this.said.push({ from, m, text: JSON.stringify([from.id, m]) });
    if (this.sayTimer) return;
    const now = Date.now(), wait = this.saidAt + SAY_MS - now;
    if (wait <= 0) this.tellSaid(now);
    else this.sayTimer = setTimeout(() => this.tellSaid(Date.now()), wait);
  }

  tellSaid(now) {
    clearTimeout(this.sayTimer);
    this.sayTimer = 0;
    if (!this.said.length) return;
    const said = this.said;
    this.said = [];
    this.saidAt = now;
    for (const p of this.sockets.values()) {
      if (!p.many) continue;
      let text = "";
      for (const q of said) if (q.from.id !== p.id && (!this.game.hears || this.game.hears(p.id, q.m, now))) text += (text && ",") + q.text;
      if (text) this.send(p.ws, `{"t":"rs","a":[${text}]}`);
    }
  }

  schedule() {
    if (this.timer || !this.game || !this.game.running(Date.now())) return;
    const asked = this.game.nextTickIn ? this.game.nextTickIn(Date.now()) : NaN;
    const ms = asked > 0 ? Math.min(asked, 2 * this.kind.tickMs) : this.kind.tickMs;
    this.tickDue = Date.now() + ms;
    this.timer = setTimeout(() => this.tick(), ms);
  }

  tick() {
    this.timer = 0;
    const now = Date.now(), changed = this.game.step(now);
    this.ticks++;
    this.inspect.count("ticks");
    this.inspect.peak("late", now - this.tickDue);
    if (changed || now - this.savedAt >= (this.kind.saveMs ?? SAVE_MS)) this.save(now);
    this.flush();
    if (this.sockets.size) {
      if (this.game.motion(this.frame, now)) this.broadcast(this.bytes.slice(0, WIRE.encode(this.frame, this.bytes)));
      if (changed || this.ticks % this.kind.stateEvery === 0) this.broadcastState(now);
    }
    this.schedule();
    this.work();
    this.wake();
    this.inspect.tick();
  }

  inspectState() {
    const running = !!this.game && this.game.running(Date.now());
    return { status: running ? "running" : this.sockets.size ? "open" : "idle", sockets: this.sockets.size, maxSockets: this.kind ? this.kind.limits.sockets : 0,
      running, savedAt: this.savedAt || null, ...(!this.suite && this.game && this.game.inspect ? { game: this.game.inspect() } : {}) };
  }

  // The Inspector, when a viewer connects: report now.
  inspectWatch(until) {
    this.inspect.watch(until);
  }

  // The kind's record while its game runs, deleted once it has run down. Not waited on: a lost save costs only a
  // restart's resume, and holding the frames back for it would cost every player. A durable kind's goes in one put with
  // the accounts' records the game hands over (or `writes`, already taken), confirmed: the output gate holds whatever
  // the object sends after it until storage has it, and a write that fails resets the object to its last record, so
  // nothing is reported done that storage lost. Any rejection at all (a value storage will not take rejects without
  // breaking the gate) is reported and resets the object the same way. The returned promise says whether storage has
  // it, for the alarm (which fails, so the runtime tries it again) and an account's deletion (which the Worker retries).
  save(now, writes = this.kind.durable && this.game.accountWrites ? this.game.accountWrites() : []) {
    this.savedAt = now;
    const data = this.game.save(), put = {}, gone = [];
    for (const [id, kept] of writes) {
      if (kept === null) gone.push(ACCOUNT + id);
      else { put[ACCOUNT + id] = { ...kept, name: this.name, at: now }; if (this.kind.accountKeepMs !== Infinity) this.sweep(now + (this.kind.accountKeepMs ?? ACCOUNT_KEEP_MS)); }
    }
    if (data !== null) put.game = { name: this.name, at: now, data };
    else if (this.stored) gone.push("game");
    this.stored = data !== null;
    const jobs = [];
    if (this.kind.durable) { if (Object.keys(put).length) jobs.push(this.ctx.storage.put(put)); }
    else if (data !== null) jobs.push(this.ctx.storage.put("game", put.game, { allowUnconfirmed: true }));
    if (gone.length) jobs.push(this.ctx.storage.delete(gone.length === 1 ? gone[0] : gone));
    if (data !== null && this.keepMs() !== Infinity) this.sweep(now + this.keepMs());
    return Promise.all(jobs).then(() => true, (error) => {
      if (!this.kind.durable) return false;
      this.inspect.event("save failed", null, { error: String((error && error.message) || error || "") });
      this.ctx.abort("The game's record was not saved");
      return false;
    });
  }
}
