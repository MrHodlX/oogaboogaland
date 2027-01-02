// Shared SDK v1 membership. Core supplies the approved look and identity.
// The private visit keeps its two seats. Public rooms have a bounded voice
// relay. Only a private host can supply socket homes and movement owners.
import { landInEarshot, landSeats, landVoiceBytes, landVoiceRange, validLandAction, validLandPose } from "./wire.js";

export const PROTOCOL = "obl.land.v1";
const send = (ws, packet) => {
  try { ws.send(packet); } catch { ws.close(1011, "Delivery failed"); }
};

// The chamber closes a lost socket before retrying. Prefer its group during
// the bounded retry window, without reserving a seat or retaining the look.
export class VisitRooms {
  rooms = [];
  recent = new Map();
  constructor(refresh, shared) {
    this.refresh = refresh;
    this.shared = shared;
  }
  forget(owner) {
    const entry = this.recent.get(owner);
    if (entry) {
      clearTimeout(entry.timer);
      this.recent.delete(owner);
    }
    return entry?.room;
  }
  remember(owner, room) {
    this.forget(owner);
    if (this.recent.size === 128) this.forget(this.recent.keys().next().value);
    const timer = setTimeout(() => this.recent.delete(owner), 120000);
    timer.unref?.();
    this.recent.set(owner, { room, timer });
  }
  select(owner) {
    for (const room of this.rooms) {
      for (const seat of room.seats.values()) if (seat.owner === owner) return room;
    }
    const last = this.forget(owner);
    if (last && last.seats.size < last.capacity) return last;
    const free = this.rooms.find(room => room.seats.size < room.capacity);
    if (free) return free;
    if (this.rooms.length >= (this.shared ? 128 / landSeats : 1)) return null;
    const room = new Roster(this.refresh, null, this.shared);
    if (this.shared) room.onDeparture = owner => this.remember(owner, room);
    this.rooms.push(room);
    return room;
  }
}

export class Roster {
  constructor(refresh, platform, voice = false) {
    this.refresh = refresh;
    this.platform = platform;
    this.voice = voice;
    this.capacity = platform?.homes.scale.seats ?? (voice ? landSeats : 2);
    this.views = platform?.homes.views;
    this.seats = new Map();
    this.flags = 0;
  }
  join(ws, who, now) {
    for (const [previous, seat] of this.seats) {
      if (who.owner !== seat.owner) continue;
      this.forget(previous);
      previous.close(4001, "Joined elsewhere");
    }
    if (this.seats.size >= this.capacity) {
      ws.close(4002, "Room full");
      return;
    }
    let used = 0, slot = 0;
    for (const peer of this.seats.values()) used |= 1 << peer.slot;
    while (used & (1 << slot)) slot++;
    const seat = { ...who, slot, id: crypto.randomUUID(), seen: now, next: now, pulse: now };
    this.seats.set(ws, seat);
    if (this.refresh && !this.checking) this.schedule();
    this.publish();
    for (const [other, peer] of this.seats) {
      if (ws !== other) this.profile(ws, peer);
      if (peer.pose) send(ws, peer.pose);
    }
    this.profilePeer(ws, seat);
    return seat;
  }
  schedule() {
    this.checking = true;
    this.timer = setTimeout(async () => {
      this.timer = null;
      try {
        await this.recheck();
      } catch {
        for (const ws of this.seats.keys()) this.leave(ws, 4012);
      } finally {
        this.checking = false;
        if (this.seats.size) this.schedule();
      }
    }, 10000);
  }
  async recheck() {
    await Promise.all(Array.from(this.seats, async ([ws, seat]) => {
      let look;
      try { look = await this.refresh(seat); } catch { /* Access could not be confirmed. */ }
      if (this.seats.get(ws) !== seat) return;
      if (!look || Date.now() - seat.seen >= 90000) return this.leave(ws, 4013);
      if (JSON.stringify(look) !== JSON.stringify(seat.look)) {
        seat.look = look;
        this.profilePeer(ws, seat);
      }
    }));
    if (this.seats.size) await this.platform?.motion.renew(this);
  }
  profile(ws, seat) {
    send(ws, JSON.stringify({ type: "profile", id: seat.id, digest: seat.digest, appearance: seat.look }));
  }
  profilePeer(ws, seat) {
    for (const other of this.seats.keys()) if (other !== ws) this.profile(other, seat);
  }
  publish() {
    if (!this.seats.size) {
      // Only an authenticated replacement bridges an empty roster.
      if (!this.platform?.handoffs) this.flags = 0;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
        this.checking = false;
      }
      return;
    }
    const players = Array.from(this.seats.values(), ({ id, handle, slot, chat }) =>
      this.voice ? { id, handle, slot, listening: !!chat } : { id, handle });
    for (const [ws, seat] of this.seats) {
      send(ws, JSON.stringify({ type: "roster", self: seat.id, slot: seat.slot, flags: this.flags, players,
        poses: this.views ? 1 : undefined }));
    }
  }
  forget(ws) {
    const seat = this.seats.get(ws);
    if (!seat) return false;
    this.seats.delete(ws);
    this.views?.forget(ws, seat.slot);
    if (seat.motion) this.platform.motion.release(seat.motion);
    return true;
  }
  // A private link can take several sockets down together. Remove them
  // synchronously, then publish a single replacement roster.
  lost(ws) {
    if (!this.forget(ws) || this.notifying) return;
    this.notifying = true;
    queueMicrotask(() => {
      this.notifying = false;
      this.publish();
    });
  }
  leave(ws, code) {
    const seat = this.seats.get(ws);
    if (!this.forget(ws)) return;
    if (!code || code === 1011) this.onDeparture?.(seat.owner);
    if (code) ws.close(code, "Visit ended");
    this.publish();
  }
  // Both ends must select the current visit IDs. A replacement in the same slot
  // never inherits the previous listener's permission or microphone state.
  voiceControl(ws, seat, value, now) {
    if (seat.controlNext > now + 2000) return this.leave(ws, 4003);
    seat.controlNext = Math.max(now, seat.controlNext || 0) + 100;
    const before = !!seat.chat;
    if (value.voice === "leave" && Object.keys(value).length === 1) seat.chat = null;
    else {
      const { voice, radius, peers } = value;
      if ((voice !== "listen" && voice !== "talk") || Object.keys(value).length !== 3 ||
          !Number.isFinite(radius) || radius < 1 || radius > landVoiceRange ||
          !Array.isArray(peers) || peers.length >= this.capacity ||
          !peers.every(id => typeof id === "string" && /^[0-9a-f-]{36}$/.test(id))) return this.leave(ws, 4003);
      seat.chat = { talk: voice === "talk", radius, peers };
    }
    if (before !== !!seat.chat) this.publish();
  }
  audio(ws, seat, data, now) {
    if (data.byteLength !== landVoiceBytes || !seat.chat?.talk) return this.leave(ws, 4003);
    if (seat.audioNext > now + 80) return;
    seat.audioNext = Math.max(now, seat.audioNext || 0) + 40;
    new Uint8Array(data)[0] = seat.slot;
    for (const [other, peer] of this.seats) {
      if (ws === other || !peer.chat || other.bufferedAmount > 8192 || now - peer.seen >= 90000 ||
          !peer.chat.peers.includes(seat.id) || !seat.chat.peers.includes(peer.id)) continue;
      if (landInEarshot(seat, peer, now, peer.chat.radius)) send(other, data);
    }
  }
  message(ws, data, now) {
    const seat = this.seats.get(ws);
    if (!seat) return;
    if (now - seat.seen >= 90000) return this.leave(ws, 4003);
    if (this.voice && data instanceof ArrayBuffer) return this.audio(ws, seat, data, now);
    if (typeof data !== "string" || data.length > 512) return this.leave(ws, 4003);
    if (data === "ping") {
      if (now - seat.seen < 5000) return this.leave(ws, 4003);
      seat.seen = now;
      send(ws, "pong");
      return;
    }
    let value;
    try { value = JSON.parse(data); } catch { return this.leave(ws, 4003); }
    if (this.voice && value?.voice !== undefined) return this.voiceControl(ws, seat, value, now);
    if (this.views && value?.poses === 1 && Object.keys(value).length === 1) return this.views.enable(ws);
    let packet;
    if (validLandPose(value)) {
      if (seat.next > now + 100) return;
      seat.next = Math.max(now, seat.next) + 50;
      if (this.voice) { seat.feet = value; seat.at = now; }
      if (!this.platform) return this.pose(ws, seat, value);
      seat.last = value;
      return this.platform.motion.submit(this, ws, seat, value);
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
  // Publish and replay only the pose accepted by this seat's current owner.
  pose(ws, seat, value) {
    seat.pose = JSON.stringify({ type: "pose", id: seat.id, data: value });
    this.views?.offer(this, seat, value);
    for (const other of this.seats.keys())
      if (other !== ws && !this.views?.listeners.has(other) && !(other.bufferedAmount > 32768)) send(other, seat.pose);
  }
}
