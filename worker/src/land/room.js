// One bounded SDK v1 room. No user code runs here. Core owns admission and
// current looks. Occupancy and the last pose disappear with the connections.
import { validLandAction, validLandPose } from "./wire.js";

const send = (ws, packet) => {
  try { ws.send(packet); } catch { ws.close(1011, "Delivery failed"); }
};

export class Roster {
  constructor() {
    this.seats = new Map();
    this.flags = 0;
  }
  join(ws, who, now) {
    for (const [previous, seat] of this.seats) {
      if (who.owner !== seat.owner) continue;
      this.seats.delete(previous);
      previous.close(4001, "Joined elsewhere");
    }
    if (this.seats.size >= 2) {
      ws.close(4002, "Room full");
      return;
    }
    const slot = this.seats.values().next().value?.slot === 0 ? 1 : 0;
    const seat = { ...who, slot, id: crypto.randomUUID(), seen: now, next: now, pulse: now };
    this.seats.set(ws, seat);
    this.publish();
    for (const [other, peer] of this.seats) {
      if (ws !== other) this.profile(ws, peer);
      if (peer.pose) send(ws, peer.pose);
    }
    this.profilePeer(ws, seat);
    return seat;
  }
  profile(ws, seat) {
    send(ws, JSON.stringify({ type: "profile", id: seat.id, digest: seat.digest, appearance: seat.look }));
  }
  profilePeer(ws, seat) {
    for (const other of this.seats.keys()) if (other !== ws) this.profile(other, seat);
  }
  publish() {
    if (!this.seats.size) this.flags = 0;
    const players = Array.from(this.seats.values(), ({ id, handle }) => ({ id, handle }));
    for (const [ws, seat] of this.seats) {
      send(ws, JSON.stringify({ type: "roster", self: seat.id, slot: seat.slot, flags: this.flags, players }));
    }
  }
  leave(ws, code) {
    if (!this.seats.delete(ws)) return;
    if (code) ws.close(code, "Visit ended");
    this.publish();
  }
  message(ws, data, now) {
    const seat = this.seats.get(ws);
    if (!seat) return;
    if (now - seat.seen >= 90000 || typeof data !== "string" || data.length > 512)
      return this.leave(ws, 4003);
    if (data === "ping") {
      if (now - seat.seen < 5000) return this.leave(ws, 4003);
      seat.seen = now;
      send(ws, "pong");
      return;
    }
    let value;
    try { value = JSON.parse(data); } catch { return this.leave(ws, 4003); }
    let packet;
    if (validLandPose(value)) {
      if (seat.next > now + 100) return;
      seat.next = Math.max(now, seat.next) + 50;
      packet = seat.pose = JSON.stringify({ type: "pose", id: seat.id, data: value });
    } else if (validLandAction(value)) {
      if (value.action === "activate") {
        const bit = 1 << value.key;
        if (!(this.flags & bit)) { this.flags |= bit; this.publish(); }
        return;
      }
      if (now < seat.pulse) return;
      seat.pulse = now + 100;
      packet = JSON.stringify({ type: "pulse", id: seat.id, key: value.key, value: value.value });
    } else return this.leave(ws, 4003);
    for (const other of this.seats.keys())
      if (ws !== other && !(other.bufferedAmount > 32768)) send(other, packet);
  }
}
