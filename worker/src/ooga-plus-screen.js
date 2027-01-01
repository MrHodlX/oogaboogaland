// A compatible study can show a screen regardless of its owner's membership.
// Only the server knows the limits, entitlement reader and reservation.
import { access, editing, interiors, privacy } from "./bedroom-features.js";
import { createHostingMeter } from "./ooga-plus-hosting.js";
import { meteredLive } from "./ooga-plus-voice.js";

const action = "screen.host";
// A roster-only Go Live has no reservation for the shared meter to see.
export const screenEnabled = env => env.OOGA_PLUS_SCREEN === "1" && meteredLive(env);
export const screenHosting = env => {
  const config = env.SCREEN_HOSTING;
  if (!screenEnabled(env) || config?.version !== 1 || !config.limits || config.limits.slots > 2 ||
      !editing(env) || !access(env) || !privacy(env) || !interiors(env)) return null;
  try {
    const { limits, team } = config;
    const meter = createHostingMeter({ version: 1, limits: { [action]: limits }, team, clock: () => Date.now() });
    return { meter, viewers: limits.viewers };
  } catch { return null; }
};
export const screenStudy = layout => layout?.study === true && !layout.interior && !!layout.palette &&
  Array.isArray(layout.shelf) && globalThis.BL.roomPlacement.simpleStudy(layout);

const context = (id, key, viewers) => ({ eligible: true, capacity: true, ownerId: id, roomKey: key, viewers });
export const previewScreen = (env, { meter, viewers }, id, key) =>
  meter.preview(env, { id, action, session: crypto.randomUUID() }, context(id, key, viewers));

// Pause the relay while sealing the previous totals. A close during either
// await retires the last reservation, including a late replacement.
export class ScreenDelivery {
  constructor(room, hosting, key) {
    this.room = room;
    this.meter = hosting.meter;
    this.viewers = hosting.viewers;
    this.key = key;
  }

  async reserve(ticket) {
    const { env } = this.room;
    const lease = await this.meter.reserve(env, ticket, context(ticket.id, this.key, this.viewers));
    if (lease.state !== "reserved") return false;
    this.lease = lease;
    this.last = Date.now();
    this.ms = this.bytes = 0;
    this.renewAt = Math.max(this.last + 1000, lease.stopAt - 5000);
    return this.last < lease.stopAt;
  }

  async report(final) {
    const { DB } = this.room.env, { meter, lease, ms, bytes } = this;
    if (!lease) return;
    if (!bytes) return !final || meter.close(DB, lease).catch(() => false);
    const send = () => meter.deliver(DB, lease, ms, bytes, final).catch(() => false);
    return await send() || send();
  }

  async renew() {
    this.busy = true;
    const ok = await this.report(false) && !this.closed && await this.reserve(this.lease);
    if (this.closed) await this.report(true);
    this.busy = false;
    return ok;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    if (!this.busy) this.room.background(this.report(true));
  }

  // Count successful outbound copies separately, overlapping playback once.
  // A gap longer than a picture interval is idle, not delivered time.
  forward(ws, data, now) {
    if (this.busy || this.closed || this.full || now >= this.lease.stopAt || now < this.last ||
        !this.ms && now === this.last) return;
    if (this.bytes + data.byteLength > this.lease.bytes) { this.full = true; return; }
    if (!this.room.send(ws, data)) return;
    this.bytes += data.byteLength;
    this.ms += Math.min(now - this.last, 100);
    this.last = now;
    if (this.bytes === this.lease.bytes) this.full = true;
  }
}
