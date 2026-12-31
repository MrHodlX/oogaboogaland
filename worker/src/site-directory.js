// One directory for all movement owners. Membership changes dirty a source, never a position, pose or voice frame.
// A single pass reads only dirty owners and writes a single ordered batch per populated Room. A wake reads all
// registered sources again. The host supplies a fresh range of revisions at wake. No player data goes to storage.
import { rosterReply, SOURCES } from "./room-roster.js";

// A venue uses the same account's numbered island admission. Count unique
// accounts once, with headroom for short departure holds and mixed drains.
const MAX_ROWS = 2560, MAX_SAMPLE_MS = 60000;
// A Room that stops answering keeps its last rows this long, and holds up each later batch no longer than SUSPECT_MS.
const KEEP_MS = 20000, SUSPECT_MS = 1000;
export class Directory {
  constructor(rooms, base, sources = SOURCES, timeout = 3000) {
    this.rooms = rooms;
    this.sources = sources;
    this.timeout = timeout;
    this.batch = base;
    this.repair = new Map(); // Rooms whose last read or delivery failed, and since when.
    this.revision = base;
    this.views = new Map();
    this.rows = new Map();
    this.chatOnline = 0;
    this.lastBatch = null;
    this.dirty = new Set(sources);
    this.blocks = new Map();
  }

  // Return only the current recipient's Room and a private socket incarnation.
  // The caller supplies its own incarnation, never a name chosen by a page.
  privateRoute(q) {
    const a = this.rows.get(q?.id), b = this.rows.get(q?.to);
    if (!a?.mailbox || a.mailbox !== q.mailbox || a.source !== q.source || this.repair.has(a.source) ||
        !Number.isSafeInteger(q.to) || q.to <= 0 || q.id === q.to) return null;
    if (q.block) {
      if (!this.blocks.has(q.id) && this.blocks.size >= MAX_ROWS) {
        for (const id of this.blocks.keys()) if (!this.rows.has(id)) { this.blocks.delete(id); break; }
      }
      const list = this.blocks.get(q.id) || new Set();
      list.delete(q.to);
      if (list.size >= 32) list.delete(list.values().next().value);
      list.add(q.to);
      this.blocks.set(q.id, list);
      return null;
    }
    if (!b?.mailbox || this.repair.has(b.source) || this.blocks.get(q.id)?.has(q.to) ||
        this.blocks.get(q.to)?.has(q.id)) return null;
    return { source: b.source, mailbox: b.mailbox };
  }

  suspect(name) { if (!this.repair.has(name)) this.repair.set(name, Date.now()); }
  wait(name) { return this.repair.has(name) ? Math.min(this.timeout, SUSPECT_MS) : this.timeout; }

  // How long until the last of the silent Rooms' kept rows are due to go, or 0.
  keeping(now = Date.now()) {
    let left = 0;
    for (const [name, since] of this.repair) if (this.views.has(name)) left = Math.max(left, since + KEEP_MS - now);
    return left;
  }

  invalidate(name) {
    if (!this.sources.includes(name)) return false;
    this.dirty.add(name);
    return true;
  }

  async degrade(names) {
    // A failed read stays suspect even after automatic retries stop. On the
    // next ordinary signal read every suspect source, including empty ones.
    await Promise.allSettled(names.map(async name => {
      this.suspect(name);
      const failed = { unavailable: true, batch: this.batch, epoch: this.views.get(name)?.epoch };
      await rosterReply(this.rooms.getByName(name).rosterUpdate(failed), this.timeout);
    }));
  }

  // Private operator counts only. Keep the last *completed* batch while a read or relay is in flight.
  // The public roster never gets owner names, held flags or transfer markers.
  summary(now = Date.now()) {
    const batch = this.lastBatch;
    if (!batch) return { status: "warming" };
    const old = batch.owners.some(o => (o.connected || o.held || o.pending) && now - o.sampled >= MAX_SAMPLE_MS);
    return { ...batch, status: old ? "stale" : "ready" };
  }

  async flush() {
    const batch = ++this.batch;
    for (const name of this.repair.keys()) this.dirty.add(name);
    // A last disconnect can lose its dirty signal. Recheck old nonempty samples on the next ordinary sweep,
    // even if the old owner has no sockets left to trigger a sweep of its own.
    const at = Date.now(), cold = !this.lastBatch;
    for (const [name, view] of this.views) {
      if ((view.rows.length || view.chats) && at - view.at >= MAX_SAMPLE_MS) this.dirty.add(name);
    }
    const dirty = [...this.dirty];
    this.dirty.clear();
    const samples = await Promise.allSettled(dirty.map(async name => rosterReply(this.rooms.getByName(name).rosterView(), this.wait(name))));
    // One silent Room keeps its last rows for a while and costs the others nothing.
    const missed = new Set();
    let hold = false;
    for (let i = 0; i < dirty.length; i++) {
      const name = dirty[i];
      if (samples[i].status === "fulfilled") { this.views.set(name, { ...samples[i].value, at }); continue; }
      missed.add(name);
      // A directory just awake has no last rows for it. Its first miss leaves every Room with the list it already has.
      if (cold && !this.repair.has(name)) hold = true;
      this.suspect(name);
      if (Date.now() - this.repair.get(name) >= KEEP_MS) this.views.delete(name);
    }
    if (hold) return [...missed];
    const now = Date.now(), owners = new Map(), targets = [];
    for (const [name, view] of this.views) {
      if (view.active && !missed.has(name)) targets.push(name);
      for (const p of view.rows) {
        const old = this.rows.get(p.id);
        // A pending transfer can extend only its own row. It cannot reintroduce a departed destination.
        if (p.until && (p.until <= now || !cold && (old?.source !== name || old.since !== p.since))) continue;
        const was = owners.get(p.id);
        if (was && !was.until && p.until) continue;
        if (was && !!was.until === !!p.until && was.since >= p.since) continue;
        owners.set(p.id, { ...p, source: name });
      }
    }
    if (owners.size > MAX_ROWS) throw new Error("Roster capacity exceeded");
    // A chat identity may appear in several hosted chats. Only the island sees that list, and returns a count.
    let chatOnline = 0;
    if (targets.length && this.views.get("island")?.chats) {
      chatOnline = this.chatOnline;
      if (!missed.has("island")) try {
        chatOnline = await rosterReply(this.rooms.getByName("island").rosterChatCount([...owners.keys()]), this.timeout);
      } catch { /* The last count stands. */ }
    }
    const changes = [], next = new Map(), pending = [], totals = new Map(), routes = [], lifts = new Map();
    const paused = [];
    let pausesChanged = false;
    for (const [name, view] of this.views) {
      totals.set(name, { name, sampled: view.at, connected: 0, held: 0, pending: 0 });
      // Destination arrived first. A subsequent disconnect there must not resurrect the old
      // Room's cached copy while we wait for that Room's delayed departure signal.
      if (view.rows.some(p => owners.get(p.id)?.source !== name)) {
        view.rows = view.rows.filter(p => owners.get(p.id)?.source === name);
      }
    }
    for (const [id, p] of owners) {
      const old = this.rows.get(id);
      const same = old && old.source === p.source && old.since === p.since;
      if (p.until) pending.push(id);
      const total = totals.get(p.source);
      if (p.until) total.pending++;
      else if (p.held) total.held++;
      else total.connected++;
      const generation = same ? old.row.generation : this.revision + 1;
      const row = { id, display: p.display, zone: p.zone, generation };
      if (!p.until && !p.held && typeof p.profile === "string" && /^[A-Za-z0-9-]{1,39}$/.test(p.profile)) {
        row.profile = p.profile;
        if (Number.isSafeInteger(p.outfit) && p.outfit >= 0) row.outfit = p.outfit;
      }
      // Project each field explicitly. Authorization and provider references never enter this directory.
      const v = !p.until && !p.held && p.voice;
      // Deliver a travel hold only to the opposite floor, with the private
      // withdrawal of a matching route. On wake we have no previous row.
      // The other floor still checks its own route and subscription.
      if (p.held && p.lift?.until > now && (!old || same && old.route?.gen === p.lift.gen && !old.route.paused)) {
        const { to, gen, until } = p.lift;
        if (!lifts.has(to)) lifts.set(to, []);
        lifts.get(to).push({ id, from: p.source, to, gen, until });
      }
      const route = v ? { id, source: p.source, zone: p.zone, gen: v.gen, listener: v.listener, at: v.at, paused: v.paused } : null;
      if (route) row.audio = v.audio;
      // A private room or a crossing has no audio route. Keep a pause independent
      // of that route, and suppress invitations from a source that stopped answering.
      const quiet = route || p.paused !== undefined ? missed.has(p.source) || !!(p.paused || route?.paused) : undefined;
      if (quiet) paused.push(id);
      if (!!quiet !== !!old?.quiet) pausesChanged = true;
      const publish = !same || old.row.display !== row.display || old.row.zone !== row.zone ||
        old.row.audio !== row.audio || old.row.profile !== row.profile || old.row.outfit !== row.outfit;
      if (publish) changes.push(row);
      // A public row replaces its route. A route alone, including a link
      // pause, travels on the private batch without a public revision.
      if (route && (publish || old.route?.gen !== route.gen || old.route?.listener !== route.listener ||
          old.route?.at !== route.at || old.route?.paused !== route.paused)) routes.push(route);
      next.set(id, { source: p.source, since: p.since, row, route, quiet, mailbox: !p.until && !p.held && p.mailbox });
    }
    for (const [id, old] of this.rows) if (!next.has(id)) {
      if (old.quiet) pausesChanged = true;
      changes.push({ id, generation: old.row.generation, left: true });
    }
    const changed = changes.length || chatOnline !== this.chatOnline;
    this.rows = next;
    this.chatOnline = chatOnline;
    if (changed) this.revision++;
    const revision = this.revision, delta = { revision, chatOnline, pending, changes, ...(routes.length ? { routes } : {}) };
    if (pausesChanged) delta.paused = paused;
    let snapshot;
    const full = () => snapshot ||= { ...delta, paused, full: true, changes: [...next.values()].map(p => p.row),
      routes: [...next.values()].filter(p => p.route).map(p => p.route) };
    // One slow or resetting relay cannot prevent the others receiving this batch. A missing base takes a snapshot.
    const delivery = await Promise.allSettled(targets.map(async name => {
      const view = this.views.get(name);
      if (view.revision === revision && !routes.length && !pausesChanged && !this.repair.has(name)) return;
      const room = this.rooms.getByName(name);
      const send = frame => rosterReply(room.rosterUpdate({ ...frame, batch, epoch: view.epoch, sample: view.sample,
        ...(lifts.has(name) ? { lifts: lifts.get(name) } : {}) }), this.wait(name));
      const incremental = !this.repair.has(name) && changes.length <= MAX_ROWS &&
        view.revision === (changed ? revision - 1 : revision);
      if (!incremental || !await send(delta)) {
        if (!await send(full())) throw new Error("Roster relay declined snapshot");
      }
      view.revision = revision;
    }));
    const failed = [...missed, ...targets.filter((name, i) => delivery[i].status === "rejected")];
    for (const name of this.repair.keys()) if (!failed.includes(name)) this.repair.delete(name);
    for (const name of failed) this.suspect(name);
    this.lastBatch = { revision, at: Date.now(), accounts: next.size, chatOnline, owners: [...totals.values()] };
    return failed;
  }
}
