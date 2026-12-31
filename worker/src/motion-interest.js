// Rank every authorized source together. A recipient has one budget across owners. The timebase
// is 30 ticks/second so 15, 10, 5, 2 and 1 Hz are exact; no timer or simulation clock is installed.
import { poseTier, POSE_FULL, POSE_HELD, POSE_REDUCED, OUTSIDE, TIERED_GROUPS, sightOf, zoneGroup } from "./protocol.js";
import { offsetOf } from "./linked-zones.js";
import { lookZone } from "./outside-look.js";
import { receiver, MAX_BODIES } from "./motion-batches.js";
import { motionRank } from "./motion-rank.js";

const NEAR = 132;
const interval = rank => rank < 12 ? 2 : rank < 32 ? 3 : rank < 72 ? 6 : rank < NEAR ? 15 : 30;

// One pick's working columns, by slot. A pick never waits, so every listener of a node shares them.
const { order, cost, ids, rank } = motionRank(MAX_BODIES, NEAR);
const important = new Uint8Array(MAX_BODIES), reduced = new Uint8Array(MAX_BODIES), here = new Uint8Array(MAX_BODIES);

// Every row's place in columns, written once as it arrives. Each listener reads all of them on every pick.
export function poseTable(sources) {
  const rows = [...sources.values()].flatMap(source => source.rows), column = () => new Float64Array(rows.length);
  const table = { rows, x: column(), y: column(), z: column(), sequence: column().fill(-1),
    id: Float64Array.from(rows, p => p.id), voiced: Uint8Array.from(rows, p => p.pokerVoice === null ? 0 : 1),
    index: new Map(rows.map((p, i) => [p.id, i])), zone: rows.map(p => p.zone), place: rows.map(p => sightOf(p.zone)),
    take(source) {
      for (const p of source.changed) {
        const i = table.index.get(p.id);
        // The link's own rows are all `outside`. Where the player is comes with the pose.
        const zone = p.zone === OUTSIDE ? lookZone(p.look) : p.zone;
        if (zone !== table.zone[i]) { table.zone[i] = zone; table.place[i] = sightOf(zone); }
        const o = offsetOf(zone);
        table.x[i] = p.x + o.x; table.y[i] = p.y; table.z[i] = p.z + o.z; table.sequence[i] = p.sequence;
      }
    } };
  return table;
}

export const motionView = (subscription, shared = null, table = null) => {
  const listener = { ...subscription.listener }, label = listener.zone, plain = !TIERED_GROUPS.has(zoneGroup(listener.zone));
  const sources = new Map(), own = [], selected = [];
  for (const owner of subscription.owners.keys()) {
    const source = shared ? shared.get(owner) : receiver(subscription, owner);
    if (!shared) sources.set(owner, source);
    for (const p of source.rows) {
      // The socket Room already supplies these bodies, even after a move
      // to another motion owner. Only the directory can assert this fact.
      if (p.id === listener.id || listener.home && listener.home === subscription.members?.get(p.id)?.home) continue;
      own.push(p.id);
    }
  }
  table ??= poseTable(sources);
  const { rows, x: xs, y: ys, z: zs, sequence, id, voiced, place: places } = table, at = Uint16Array.from(own, id => table.index.get(id));
  // What this listener was last sent of each row, in columns: a plaza has a million such pairs.
  const sent = new Float64Array(at.length).fill(-1), sentAt = new Float64Array(at.length).fill(-Infinity);
  const rate = new Uint8Array(at.length).fill(30), chairs = new Map();
  // Rows with no sample yet when a view was replayed whole: the first one each gets is still part of that replay.
  const owed = new Uint8Array(at.length);
  function offer(slot, usual, tick, replay) {
    const i = at[slot], every = reduced[slot] && !important[slot] ? Math.max(usual, 6) : usual;
    const promoted = every < rate[slot];
    rate[slot] = every;
    if (!replay && sent[slot] === sequence[i]) return;
    if (!replay && !promoted && tick < sentAt[slot] + every) {
      due = Math.min(due, sentAt[slot] + every);
      return;
    }
    sentAt[slot] = tick;
    sent[slot] = sequence[i];
    selected.push(rows[i]);
  }
  // `cut` guesses how far the NEAR-th row is, from the last pick.
  let closed = false, cut = Infinity, due = Infinity, cursor = 0, lastRevision, lastTarget;
  return {
    get cursor() { return cursor; },
    receive(owner, bytes) {
      const source = sources.get(owner), reply = source?.receive(bytes) ?? null;
      if (reply) table.take(source);
      return reply;
    },
    // On interest, authority, session or seat change retire the old view before making a new epoch.
    close() {
      for (const source of sources.values()) source.close();
      sources.clear();
      chairs.clear();
      closed = true;
      selected.length = 0;
      due = Infinity;
    },
    get due() { return due; },
    // A borrowed list for immediate serialization, nearest NEAR first. Call on new data, a listener change or a pending
    // final step at 'due'. A quiet view has no outstanding tick. Priority is a trusted set of ids.
    pick(tick, position, priority = null, acknowledged = cursor, revision) {
      if (!Number.isSafeInteger(tick) || tick < 0 || !Number.isFinite(position.x)
          || !Number.isFinite(position.y) || !Number.isFinite(position.z)) throw new RangeError("Invalid motion tick");
      // Shared sources advance a local counter only after committing a new
      // pose. An unchanged view still runs when its last tiered step is due.
      selected.length = 0;
      const zone = position.zone ?? label;
      if (revision !== undefined && revision === lastRevision && tick < due && acknowledged === cursor &&
          (priority === null || typeof priority === "number") && priority === lastTarget &&
          listener.x === position.x && listener.y === position.y && listener.z === position.z &&
          listener.zone === zone) return selected;
      lastRevision = revision;
      lastTarget = priority;
      listener.x = position.x; listener.y = position.y; listener.z = position.z; listener.zone = zone;
      const place = sightOf(zone), o = offsetOf(zone), px = position.x + o.x, pz = position.z + o.z;
      // A group RPC may fail after this listener was read. Rebuild from
      // the current authorized poses, never from an old response buffer.
      const replay = acknowledged !== cursor, target = typeof priority === "number" ? priority : 0;
      const wanted = target ? null : priority;
      due = Infinity;
      let n = 0, all = 0;
      for (let slot = closed ? at.length : 0; slot < at.length; slot++) {
        const i = at[slot];
        if (sequence[i] < 0) {
          if (replay) owed[slot] = 1;
          continue;
        }
        const late = owed[slot];
        owed[slot] = 0;
        if (places[i] !== place) {
          // Once more to a listener who had them, so their page lets them go. A new view cannot know who that was.
          here[slot] = 0;
          if (replay || late || sent[slot] >= 0) selected.push(rows[i]);
          sent[slot] = -1; sentAt[slot] = -Infinity; rate[slot] = 30;
          chairs.delete(slot);
          continue;
        }
        const tier = plain ? POSE_FULL : poseTier(listener, rows[i]);
        here[slot] = tier === POSE_HELD ? 0 : 1;
        if (tier === POSE_HELD) {
          const p = rows[i];
          // Another table's chair gets only changes of spot, including its first placement.
          const chair = chairs.get(slot);
          if (replay || !chair || chair.x !== p.x || chair.y !== p.y || chair.z !== p.z) {
            chairs.set(slot, { x: p.x, y: p.y, z: p.z });
            sent[slot] = p.sequence;
            selected.push(p);
          }
          continue;
        }
        const x = xs[i] - px, y = ys[i] - position.y, z = zs[i] - pz;
        // Slightly favour a current higher tier at its edge. A new target wins immediately.
        const distance = (x * x + y * y + z * z) * (0.9 + rate[slot] / 300);
        const first = voiced[i] === 1 || target === id[i] || wanted !== null && wanted.has(id[i]);
        // Every important row ranks ahead of the rest, and by distance among themselves.
        cost[slot] = first ? -1 / (1 + distance) : distance;
        ids[slot] = id[i];
        important[slot] = first ? 1 : 0;
        reduced[slot] = tier === POSE_REDUCED ? 1 : 0;
        all++;
        if (cost[slot] <= cut) order[n++] = slot;
      }
      if (n < NEAR && n < all) {
        n = 0;
        for (let slot = 0; slot < at.length; slot++) if (here[slot] && sequence[at[slot]] >= 0) order[n++] = slot;
      }
      rank(n);
      const front = Math.min(n, NEAR);
      cut = n > NEAR ? Math.max(0, cost[order[NEAR - 1]]) * 1.3 : Infinity;
      for (let i = 0; i < front; i++) {
        here[order[i]] = 0;
        offer(order[i], interval(i), tick, replay);
      }
      if (all > front) for (let slot = 0; slot < at.length; slot++)
        if (here[slot] && sequence[at[slot]] >= 0) offer(slot, 30, tick, replay);
      // After a wake the home can still acknowledge the old view. Never
      // issue that same cursor for a reply the home might lose.
      if (selected.length) {
        cursor++;
        if (cursor === acknowledged) cursor++;
      }
      return selected;
    }
  };
};
