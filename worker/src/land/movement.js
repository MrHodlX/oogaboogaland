// The operator supplies both namespaces. No land script or browser selects
// a directory, owner, account, lease, generation or input sequence.
import { PlatformDirectory } from "../movement-directory.js";
import { PlatformOwner } from "../movement-owner.js";
import { rpcValue } from "../socket-home.js";
import { landCoordinates } from "./wire.js";
import { enabled, landScale, target } from "./scaling.js";

const managed = Object.freeze({
  zone: "land",
  directory: "land-v1",
  singleGateway: true,
  ownerName: n => "land-owner-" + n,
  // A disabled directory must still be able to boot for its expiry alarm.
  scaling: env => enabled(env) ? landScale(env) : null,
  enabled,
  position: p => landCoordinates(p.x, p.y, p.z, p.yaw)
});

export class LandDirectory extends PlatformDirectory {
  static platform = managed;
  async command(q) {
    if (!["admit", "read", "move", "renew", "release", "counts"].includes(q?.op) ||
        q.seat !== undefined || q.request !== undefined)
      return { ok: false, code: "disabled" };
    return super.command(q);
  }
}
export class LandMovementOwner extends PlatformOwner {
  static platform = managed;
}

const lease = (a, session) => ({ id: a.id, session, owner: a.owner, generation: a.generation,
  expiresAt: a.expiresAt, sequence: a.sequence });
const unavailable = () => new Response(null, { status: 503 });
const live = a => a.ok && a.state === "active" && !a.awaiting && a.expiresAt > Date.now();

export class LandMotion {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.batches = new Map();
    this.quiet = 0;
  }
  async command(q) {
    return rpcValue(this.env.LAND_DIRECTORY.getByName(managed.directory).command(q));
  }

  // Only one authenticated gateway admits players to this namespace. On a
  // replacement, fence even an orphan left by a failed upgrade or lost reply.
  async join(id, accept, replace = 0) {
    if (!managed.enabled(this.env)) return unavailable();
    this.quiet = 0;
    let pending;
    try {
      const session = crypto.randomUUID();
      const q = { op: "admit", id, session, zone: managed.zone, body: "visitor-" + id, replace };
      let a = await this.command(q);
      if (a.code === "stale" && replace) a = await this.command({ ...q, replace: 0 });
      if (a.code === "stale" && a.generation) a = await this.command({ ...q, replace: a.generation });
      if (!live(a)) return unavailable();
      pending = lease(a, session);
      const response = await accept(pending);
      if (response.status === 101) pending = null;
      return response;
    } finally {
      if (pending) this.release(pending);
    }
  }

  release(m) {
    const batch = this.batches.get(m.owner);
    if (batch?.get(m.id)?.seat.motion === m) batch.delete(m.id);
    // A handoff can finish just before the socket closes. Only a read for
    // this exact connection can recover that new generation for release.
    this.ctx.waitUntil(this.command({ ...m, op: "release" }).then(async result => {
      if (result.code !== "stale") return;
      const a = await this.command({ op: "read", id: m.id, session: m.session });
      if (live(a)) await this.command({ ...lease(a, m.session), op: "release" });
    }).catch(() => {})); // A lost release expires in the directory and owner.
  }

  // One latest sample per seat, one in-flight batch per owner. A slow
  // partition cannot build a backlog or stall another partition's inputs.
  submit(room, ws, seat, value) {
    const { owner, id } = seat.motion;
    const active = this.batches.get(owner);
    const batch = active || new Map();
    batch.set(id, { room, ws, seat, value });
    if (active) return;
    this.batches.set(owner, batch);
    this.ctx.waitUntil(this.flush(owner, batch));
  }

  async flush(owner, batch) {
    try {
      while (batch.size) {
        await new Promise(resolve => setTimeout(resolve, 8));
        const frames = [...batch.values()];
        batch.clear();
        const moves = [];
        for (const f of frames) {
          const { room, ws, seat, value } = f;
          if (room.seats.get(ws) !== seat || seat.motion.owner !== owner) continue;
          // Losing the coordinator closes the sockets. A new connection
          // always starts a fresh generation, even after a lost reply.
          const m = f.motion = seat.motion;
          f.sequence = ++m.sequence;
          moves.push({ id: m.id, owner, generation: m.generation, session: m.session, zone: managed.zone,
            sequence: f.sequence, x: value[0], y: value[1], z: value[2], yaw: value[3] });
        }
        if (!moves.length) continue;
        let reply;
        try {
          const writer = this.env.MOVEMENT_OWNERS.getByName(managed.ownerName(owner));
          reply = await rpcValue(writer.input(owner, moves));
        } catch { /* Fail closed below. */ }
        for (const f of frames) {
          const { room, ws, seat, motion: m, value } = f;
          if (!m || room.seats.get(ws) !== seat || seat.motion !== m) continue;
          if (!reply?.ok) { this.end(room, ws); continue; }
          const row = reply.accepted.find(p => p.id === m.id && p.owner === owner && p.session === m.session &&
            p.generation === m.generation && p.sequence === f.sequence);
          if (row) {
            if (Date.now() < m.expiresAt) room.pose(ws, seat, value);
          } else await this.refresh(room, ws, m);
        }
      }
    } finally {
      this.batches.delete(owner);
    }
  }

  end(room, ws) {
    room.leave(ws, 4012);
  }

  async refresh(room, ws, prior) {
    const a = await this.command({ op: "read", id: prior.id, session: prior.session }).catch(() => null);
    const seat = room.seats.get(ws);
    if (seat?.motion !== prior) return;
    if (!a || !live(a) || a.generation === prior.generation) return this.end(room, ws);
    // A sample may already be in flight to the previous writer. Replay
    // the latest input even if the old queue is empty when the move lands.
    this.batches.get(prior.owner)?.delete(prior.id);
    seat.motion = lease(a, prior.session);
    if (seat.last) this.submit(room, ws, seat, seat.last);
  }

  async renew(room) {
    const groups = new Map();
    for (const [ws, seat] of room.seats) {
      const m = seat.motion;
      if (!groups.has(m.owner)) groups.set(m.owner, []);
      groups.get(m.owner).push({ ws, m });
    }
    await Promise.all(Array.from(groups, async ([owner, group]) => {
      const result = await this.command({ op: "renew", owner, members: group.map(p => p.m) }).catch(() => null);
      for (const { ws, m } of group) {
        const seat = room.seats.get(ws);
        if (seat?.motion !== m) continue;
        if (!result?.ok) this.end(room, ws);
        else if (!result.accepted.includes(m.id)) await this.refresh(room, ws, m);
        else {
          m.expiresAt = result.expiresAt;
          if (result.lost?.includes(m.id) && seat.last) this.submit(room, ws, seat, seat.last);
        }
      }
    }));
    await this.compact(room);
  }

  // Two quiet renewal windows before reclaiming a sparse owner. Leave a
  // spare seat below the split threshold. Only the directory can move it.
  async compact(room) {
    const load = new Map();
    for (const [ws, seat] of room.seats) {
      const n = seat.motion.owner;
      if (!load.has(n)) load.set(n, []);
      load.get(n).push(ws);
    }
    const owners = [...load.keys()].sort((a,b) => load.get(a).length - load.get(b).length || b-a);
    const source = load.get(owners[0]);
    const destination = owners.slice(1).find(n => source.length + load.get(n).length < target);
    if (!destination || room.platform.pending.size || source.some(ws => !room.seats.get(ws)?.pose)) {
      this.quiet = 0;
      return;
    }
    if (++this.quiet < 2) return;
    for (const ws of source) {
      const m = room.seats.get(ws)?.motion;
      if (!m || !this.quiet || room.platform.pending.size) break;
      const result = await this.command({ ...m, op: "move", destination, transfer: crypto.randomUUID() }).catch(() => null);
      // A missing receipt may mean the move committed. Reconcile just
      // this seat instead of disconnecting everyone in the room.
      if (!result || result.ok || result.code === "recover") await this.refresh(room, ws, m);
    }
    this.quiet = 0;
  }
}
