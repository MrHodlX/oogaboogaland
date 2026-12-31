// One trusted coordinator per isolated Worker. Its caller verifies the
// single-use grant and provides the admission and session policy. This
// module has no HTTP route or default bindings in the Breakwater pilot.
import { Roster } from "./room.js";
import { LandMotion } from "./movement.js";
import { LandHomes } from "./homes.js";

const refuse = status => new Response(null, { status });

export class HostedRoom {
  pending = new Set();
  handoffs = 0;
  constructor(ctx, env, active, refresh) {
    this.active = active;
    this.motion = new LandMotion(ctx, env);
    this.homes = new LandHomes(this, env);
    this.room = new Roster(seat => active() ? refresh(seat) : null, this);
  }
  async join({ owner, session, handle, digest }) {
    const room = this.room;
    if (!Number.isSafeInteger(owner) || owner <= 0 || !this.active()) return refuse(403);
    if (this.pending.has(owner)) return refuse(409);
    let prior;
    for (const [ws, seat] of room.seats) if (seat.owner === owner) prior = ws;
    if (!prior && room.seats.size + this.pending.size >= room.capacity) return refuse(429);
    // Reserve before the first await. A stale refresh must never evict
    // the current occupant. Give a verified replacement its old capacity.
    this.pending.add(owner);
    let replacing = false;
    try {
      const who = { owner, session, handle, digest };
      const look = await room.refresh(who);
      if (!look || !this.active()) return refuse(403);
      // Let the directory fence the old writer before dropping its socket.
      // Racing a separate release against an admission can lose the seat.
      return await this.motion.join(owner, motion => {
        if (room.seats.has(prior)) {
          replacing = true;
          this.handoffs++;
          room.leave(prior, 4001);
        }
        return this.homes.open((socket, response) => {
          if (!this.active() || socket.readyState !== 1 || motion.expiresAt <= Date.now()) return refuse(503);
          return room.join(socket, { ...who, look, motion }, Date.now()) ? response : refuse(429);
        });
      }, room.seats.get(prior)?.motion.generation);
    } catch { return refuse(503); }
    finally {
      if (replacing) this.handoffs--;
      this.pending.delete(owner);
      if (!room.seats.size) room.publish();
    }
  }
  message(ws, data) {
    if (!this.active()) return this.room.leave(ws, 4013);
    this.room.message(ws, data, Date.now());
  }
}
