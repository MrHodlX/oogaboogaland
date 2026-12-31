// Schedule confirmed poses across owners. An older chamber continues
// receiving single poses until it explicitly requests batches.
import { motionRank } from "../motion-rank.js";

const FRONT = 12, WINDOW = 12;
const FULL_HZ = 20, CROWD_HZ = 8, MID_HZ = 5, FAR_HZ = 2;
const ROWS_PER_SECOND = 400;
const prefix = '{"type":"poses","rows":[';
const suffix = ']}';

export class LandViews {
  listeners = new Map();
  due = Infinity;
  sequence = 0;

  constructor(capacity) {
    this.capacity = capacity;
    this.scratch = motionRank(capacity, FRONT);
    this.rows = new Array(capacity);
  }

  enable(ws) {
    if (this.listeners.has(ws)) return;
    // The join snapshot and any single poses up to the opt-in already
    // covered the current occupants. Each new occupant starts a fresh row.
    const sent = new Float64Array(this.capacity);
    for (const row of this.rows) if (row) sent[row.slot] = row.sequence;
    this.listeners.set(ws, { sent, next: new Float64Array(this.capacity), period: new Uint16Array(this.capacity) });
  }

  forget(ws, slot) {
    this.listeners.delete(ws);
    this.rows[slot] = null;
    for (const view of this.listeners.values()) view.sent[slot] = view.next[slot] = view.period[slot] = 0;
    if (!this.listeners.size) this.cancel();
  }

  cancel() {
    clearTimeout(this.timer);
    this.due = Infinity;
  }

  offer(room, seat, data) {
    const slot = seat.slot;
    const row = this.rows[slot] ??= { slot, id: seat.id };
    row.sequence = ++this.sequence;
    row.data = data;
    row.wire = JSON.stringify([seat.id, data]);
    if (this.listeners.size) this.schedule(room, Date.now() + WINDOW);
  }

  schedule(room, at) {
    if (at >= this.due) return;
    this.cancel();
    this.due = at;
    this.timer = setTimeout(() => this.flush(room, Date.now()), Math.max(0, at - Date.now()));
  }

  flush(room, now) {
    this.cancel();
    let due = Infinity;
    const { order, cost, ids, rank } = this.scratch;
    for (const [ws, view] of this.listeners) {
      const seat = room.seats.get(ws);
      const origin = this.rows[seat.slot]?.data;
      let count = 0, near = 0, reserved = 0;
      for (const row of this.rows) {
        if (!row || row.slot === seat.slot) continue;
        const slot = row.slot, data = row.data;
        const dx = origin ? data[0]-origin[0] : Infinity;
        const dy = origin ? data[1]-origin[1] : 0;
        const dz = origin ? data[2]-origin[2] : 0;
        cost[slot] = dx*dx + dy*dy + dz*dz;
        if (cost[slot] <= 12*12) near++;
        else reserved += cost[slot] <= 48*48 ? MID_HZ : FAR_HZ;
        ids[slot] = order[count++] = slot;
      }
      // Reserve the slower rate for every bystander, then spend the spare
      // rows on the nearest players. Only a dense view needs a partial sort.
      const spare = ROWS_PER_SECOND - reserved - near*CROWD_HZ;
      const full = Math.max(1, Math.min(FRONT, Math.floor(spare / (FULL_HZ-CROWD_HZ))));
      if (near > full) rank(count);
      let wire = prefix;
      for (let i = 0; i < count; i++) {
        const slot = order[i], row = this.rows[slot];
        if (view.sent[slot] === row.sequence) continue;
        const d = cost[slot];
        const period = d > 48*48 ? 1000/FAR_HZ : d > 12*12 ? 1000/MID_HZ :
          near > full && i >= full ? 1000/CROWD_HZ : 0;
        // An approaching player gets the latest position immediately.
        // Always schedule a trailing sample if a mover stops.
        if (period >= view.period[slot] && now < view.next[slot]) {
          due = Math.min(due, view.next[slot]);
          continue;
        }
        if (wire.length + 1 + row.wire.length + suffix.length > 16384) {
          ws.send(wire + suffix);
          if (!this.listeners.has(ws)) { wire = prefix; break; }
          wire = prefix;
        }
        if (wire !== prefix) wire += ",";
        wire += row.wire;
        view.sent[slot] = row.sequence;
        view.next[slot] = now + period;
        view.period[slot] = period;
      }
      if (wire !== prefix) ws.send(wire + suffix);
    }
    if (due < Infinity) this.schedule(room, due);
  }
}
