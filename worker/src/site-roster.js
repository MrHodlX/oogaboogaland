// Internal RPC only. No HTTP route and no player sockets. The only durable value is a revision range reservation.
// After a wake an old relay can therefore recognize a fresh full snapshot, even if it missed the last update.
import { multiplayerRuntime } from "./multiplayer-runtime.js";
import { DurableObject } from "cloudflare:workers";
import { Directory } from "./site-directory.js";
import { rosterEnabled, rosterSources, rosterReply, rosterPauses } from "./room-roster.js";

const BATCH_MS = 500, RANGE = 100000000;
export class SiteRoster extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.busy = false;
    this.failures = 0;
    if (!rosterEnabled(env)) return;
    ctx.blockConcurrencyWhile(async () => {
      const base = (await ctx.storage.get("through")) || 1;
      await ctx.storage.put("through", base + RANGE);
      this.directory = new Directory(env.ROOM, base, rosterSources(env));
    });
  }

  async privateRoute(q) {
    if (!multiplayerRuntime(this.env) || this.env.SITE_PM !== "1" ||
        this.env.SITE_ROSTER_ENABLED !== "1") return null;
    // The directory may have hibernated between invite and accept. Wait for
    // the same bounded sample as any simultaneous join, never replay a frame.
    const old = this.directory.rows.get(q?.id);
    if (!this.directory.lastBatch || old && old.source === q.source && old.mailbox !== q.mailbox) {
      if (old) this.directory.invalidate(old.source);
      if (!await this.schedule(true)) return null;
    }
    return this.directory.privateRoute(q);
  }

  // The island's host controls can read the same private pause flags even when
  // no socket is there. The directory learns neither the host nor their partners.
  async linkPauses() {
    if (!this.directory || !multiplayerRuntime(this.env) || !rosterPauses(this.env)) return null;
    if (!this.directory.lastBatch && !await this.schedule(true)) return null;
    const pauses = new Map();
    for (const [id, p] of this.directory.rows) {
      if (p.quiet !== undefined && !this.directory.repair.has(p.source)) pauses.set(id, p.quiet);
    }
    return pauses;
  }

  // The canonical island can have zero sockets. A link deletion must still reach
  // the populated Rooms. No partner IDs or link graph cross the directory.
  async invalidateVoice() {
    if (!multiplayerRuntime(this.env) || this.env.SITE_VOICE !== "1" ||
        this.env.SITE_ROSTER_ENABLED !== "1") return;
    if (!this.directory.lastBatch) await this.schedule(true);
    const names = this.directory.sources.filter(name => name !== "island" &&
      (this.directory.repair.has(name) || this.directory.views.get(name)?.active));
    await Promise.allSettled(names.map(async name =>
      rosterReply(this.env.ROOM.getByName(name).siteLinkRefresh())));
  }

  changed(name) {
    if (!this.directory || !this.directory.invalidate(name)) return;
    this.schedule();
  }

  // Called by the private Inspector only. A cold read never polls Rooms or opens a watch.
  inspectorSummary() {
    if (!this.directory) return { status: "disabled" };
    const summary = this.directory.summary();
    if (this.failures) summary.status = "degraded";
    else if (this.busy) summary.status = "updating";
    return summary;
  }

  schedule(immediate = false) {
    if (!this.directory) return false;
    if (this.busy) return this.cycle;
    const run = this.begin();
    setTimeout(run, immediate ? 0 : BATCH_MS);
    return this.cycle;
  }

  // The cycle settles once the batch is out: whether the directory has a list to answer from.
  begin() {
    this.busy = true;
    clearTimeout(this.retry);
    let finish;
    this.cycle = new Promise(resolve => { finish = resolve; });
    return () => this.ctx.waitUntil(this.publish(finish));
  }

  async publish(finish) {
    let failed, whole = false;
    try {
      failed = await this.directory.flush();
    } catch {
      // No list at all. Drop to local-only mode and rebuild from all sources.
      failed = this.directory.sources;
      whole = true;
    }
    // Only the Rooms that failed are told, and nobody waits for them to hear it.
    const told = this.directory.degrade(failed);
    this.failures = failed.length ? Math.min(this.failures + 1, 4) : 0;
    this.busy = false;
    finish(!whole && !!this.directory.lastBatch);
    // The next ordinary change goes out at its usual pace, and tries the failed Rooms again itself.
    if (this.directory.dirty.size) this.schedule();
    else if (this.failures) {
      // Three retries, then one last to let go of the rows kept for a Room that is still silent.
      const wait = this.failures <= 3 ? BATCH_MS << this.failures : this.directory.keeping();
      if (wait) this.retry = setTimeout(() => this.begin()(), wait);
    }
    await told;
  }
}
