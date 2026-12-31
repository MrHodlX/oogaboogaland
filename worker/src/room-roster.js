// Site membership (#1483) on the Room side. Only authenticated player sockets hear the directory.
// The directory pulls the latest rows after a change. No queued diff from a previous Room incarnation can win.
import { multiplayerRuntime } from "./multiplayer-runtime.js";
import { zoneOf } from "./poker-suites.js";

export const ROSTER_FEATURE = "site-roster-v1", ROSTER_NAME = "site";
export const SOURCES = ["island", "emberden-aquarium"];
export const rosterEnabled = env => env?.SITE_ROSTER_ENABLED === "1" &&
  (env.ENVIRONMENT !== "production" || multiplayerRuntime(env));
const partitions = Array.from({ length: 32 }, (_, i) => "island:" + (i + 1));
const destinations = [
  ["DESTINATION_CASINO", "emberden-casino"], ["DESTINATION_SPHERE", "timechain-sphere"],
  ["DESTINATION_STUDIO", "dsb-studio"], ["DESTINATION_ARCADE", "arcade"],
  ["DESTINATION_HQ", "island-hq"],
];
export function rosterSources(env) {
  if (!multiplayerRuntime(env)) return SOURCES;
  const names = env.MOVEMENT_HOST === "partitioned" || env.MOVEMENT_HOST === "drain" ? SOURCES.concat(partitions) : SOURCES;
  if (env.DESTINATION_ADMISSION !== "1") return names;
  return names.concat(destinations.filter(([flag]) => env[flag] === "1").map(([, name]) => name));
}
const TRANSFER_MS = 3000, RESYNC_MS = 2000;
// The split profiles carry private link pauses even with local-only audio.
export const rosterPauses = env => env.SITE_VOICE === "1" || multiplayerRuntime(env) &&
  (env.MOVEMENT_HOST === "partitioned" || env.MOVEMENT_HOST === "drain");
const rowOf = (p, env) => ({ id: p.id, display: p.display || p.login, zone: zoneOf(p), since: p.joinedAt, held: !!p.held,
  ...(rosterPauses(env) ? { paused: !!p.linksPaused } : {}) });

// A lost reply must not block subsequent batches. This bounds the wait only.
// The receiver still fences late deliveries by its wake identity and the directory's batch number.
export async function rosterReply(call, timeout = 3000) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Roster reply timed out")), timeout);
  });
  // All roster replies are data. Dispose their RPC wrapper even if the
  // timeout won and the original requester no longer needs this sample.
  const reply = Promise.resolve(call).then(value => {
    value?.[Symbol.dispose]?.();
    return value;
  });
  try { return await Promise.race([reply, limit]); }
  finally { clearTimeout(timer); }
}

export function roomRoster(room, clock = Date.now) {
  const name = room.ctx?.id?.name;
  if (room.copy || !rosterEnabled(room.env) || !room.env.ROSTER || !rosterSources(room.env).includes(name)) return null;
  const routes = new Map();
  let paused = new Set();
  let encoded = null;
  const separate = () => room.capacity > 32 || name.startsWith("island:");
  // Full repair and welcome share one immutable public frame for a revision.
  // Never include the private mailbox or receiver routes from the directory.
  const baseline = p => {
    if (!current) return;
    encoded ??= JSON.stringify({ t: "site-roster", full: true, revision, changes: [...current.values()], chatOnline });
    room.send(p.ws, encoded);
  };
  const clear = () => {
    const lost = current && room.streamMasks?.size;
    paused.clear();
    encoded = null;
    current = null;
    silent = false;
    if (routes.size || lost) {
      routes.clear();
      room.siteVoiceChanged?.();
    }
  };
  const epoch = crypto.randomUUID();
  let verifyAt = 0;
  let checks = 0, repairs = 0, outages = 0;
  let batch = 0, revision = 0, scheduled = false, again = false, failures = 0, current = null, chatOnline = 0;
  const pending = new Map();
  let expiry, sample = 0, silent = false; // `silent`: the pages have been told there is no site list.
  const send = frame => {
    const text = JSON.stringify({ t: "site-roster", ...frame });
    for (const p of room.players.values()) if (!p.held) room.send(p.ws, text);
  };
  const unavailable = () => {
    if (silent) return;
    outages++;
    clear();
    silent = true;
    send({ unavailable: true });
  };
  // Collapse all the local changes in a burst into one dirty signal. Failure never interrupts a room admission.
  const notify = async () => {
    const before = batch;
    try {
      await rosterReply(room.env.ROSTER.getByName(ROSTER_NAME).changed(name));
      failures = 0;
    } catch {
      if (batch === before) unavailable();
      if (++failures <= 3) again = true;
    } finally {
      scheduled = false;
      if (again) changed();
    }
  };
  const changed = () => {
    if (scheduled) { again = true; return; }
    scheduled = true;
    setTimeout(() => {
      // Changes before dispatch share one signal. During the RPC they need one more pass, never
      // an overlapping call whose late failure could erase a newer successful synchronization.
      again = false;
      room.ctx.waitUntil(notify());
    }, failures ? 500 * (1 << Math.min(3, failures)) : 100);
  };
  // One deadline for the Room, even if a whole venue leaves together. Renewing
  // a hold moves it to the back, so an early wake only reads the next deadline.
  function expire() {
    expiry = null;
    const now = clock(), before = pending.size;
    for (const [id, row] of pending) {
      if (row.until > now) { expiry = setTimeout(expire, row.until - now); break; }
      pending.delete(id);
    }
    if (pending.size !== before) changed();
  }
  function cancel(id) {
    if (pending.delete(id) && !pending.size) { clearTimeout(expiry); expiry = null; }
  }
  return {
    changed,
    // The directory's own retries end. A Room that has still heard nothing asks again at each sweep.
    check() { if (!current && room.players.size) changed(); },
    voices: () => routes,
    linkPaused: id => rosterPauses(room.env) && current?.has(id) ? paused.has(id) || routes.get(id)?.paused === true : undefined,
    async linkPauses() {
      try { return await rosterReply(room.env.ROSTER.getByName(ROSTER_NAME).linkPauses()); }
      catch { return null; }
    },
    depart(p, transfer) {
      cancel(p.id);
      if (transfer) {
        // The old heading covers only the socket switch. This holds no admission slot, body or audio.
        if (pending.size >= (room.capacity || 32)) cancel(pending.keys().next().value);
        const id = p.id, until = clock() + TRANSFER_MS;
        pending.set(id, { ...rowOf(p, room.env), until, after: sample });
        if (!expiry) expiry = setTimeout(expire, TRANSFER_MS);
      }
      if (!room.players.size) clear();
      changed();
    },
    // Private, read-only aggregate for Inspector. Never call view() to
    // inspect a relay, since view() may also notify its sockets.
    summary() {
      return { revision, ready: !!current, checks, repairs, outages };
    },
    view(profile) {
      // Piggyback on the directory's ordinary source read. If the last
      // socket send failed, a quiet room may have no following delta.
      const now = clock();
      if (current && room.players.size && now >= verifyAt) {
        checks++;
        verifyAt = now + 60000;
        send({ verify: true, revision });
      }
      const rows = [];
      for (const p of room.players.values()) {
        const row = rowOf(p, room.env);
        // Use the authenticated owner of the public profile. No body,
        // wardrobe or account login is copied from the player record.
        if (profile && multiplayerRuntime(room.env) && !p.held && !p.travel && !p.suite && !p.suiteEntry && !p.roomLock) {
          const handle = profile(p);
          if (handle) {
            row.profile = handle;
            if (p.equipmentReady && p.equipment) row.outfit = p.equipment.revision;
          }
        }
        if (p.held) {
          const lift = room.voiceBridge?.liftNotice(p);
          if (lift) row.lift = lift;
        } else if (!p.suite && !p.suiteEntry && room.siteVoiceSummary) row.voice = room.siteVoiceSummary(p);
        if (room.env.SITE_PM === "1") row.mailbox = room.siteMailbox?.(p);
        rows.push(row);
      }
      for (const row of pending.values()) if (row.until > now && !room.players.has(row.id)) rows.push(row);
      return { rows, epoch, sample: ++sample, active: room.players.size > 0, revision: current ? revision : 0 };
    },
    welcome(p) {
      cancel(p.id);
      changed();
      return current && !separate() ? { full: true, revision, changes: [...current.values()], chatOnline } : { pending: true };
    },
    welcomed(p) { if (separate()) baseline(p); },
    apply(frame) {
      if (frame.epoch && frame.epoch !== epoch) return false;
      // Changing a heading advances the public revision. A retry with no changes
      // still advances the private batch, superseding a late outage or snapshot.
      if (frame.batch && frame.batch <= batch) return true;
      if (!room.players.size || frame.unavailable) {
        if (frame.batch) batch = frame.batch;
        if (room.players.size) unavailable();
        else clear();
        return true;
      }
      if (frame.revision < revision) return true;
      if (current && frame.revision === revision) {
        if (frame.batch) batch = frame.batch;
        // A private route can change without any public membership change.
        // A repair at this same revision replaces the entire private map.
        if (frame.paused) paused = new Set(frame.paused);
        if (frame.routes) {
          if (frame.full) routes.clear();
          for (const route of frame.routes) routes.set(route.id, route);
        }
        if (frame.routes || frame.paused) room.siteVoiceChanged?.();
        return true;
      }
      if (!frame.full && (!current || frame.revision !== revision + 1)) return false;
      if (frame.batch) batch = frame.batch;
      // Snapshot the existing MID before this same batch removes its route.
      if (frame.lifts) for (const lift of frame.lifts) room.voiceBridge?.beforeDeparture(lift);
      const hadRoutes = routes.size;
      silent = false;
      if (frame.full) { current = new Map(); routes.clear(); }
      const transferring = pending.size ? new Set(frame.pending) : null;
      for (const row of frame.changes) {
        routes.delete(row.id);
        if (row.left) current.delete(row.id);
        else {
          current.set(row.id, row);
          // The batch can be newer while our own source read predates
          // the departure. Only a read after the hold can retire it.
          if (transferring && !transferring.has(row.id) && frame.sample > pending.get(row.id)?.after) cancel(row.id);
        }
      }
      revision = frame.revision;
      encoded = null;
      verifyAt = clock() + 60000;
      chatOnline = frame.chatOnline;
      if (frame.routes) for (const route of frame.routes) routes.set(route.id, route);
      if (frame.paused || frame.full) paused = new Set(frame.paused);
      if (hadRoutes || routes.size || (frame.full || frame.paused || frame.changes.length) && room.streamMasks?.size) room.siteVoiceChanged?.();
      send({ revision, full: frame.full, reconcile: frame.full, changes: frame.changes, chatOnline: frame.chatOnline });
      return true;
    },
    resync(p) {
      const now = clock();
      if (p.rosterAt && now - p.rosterAt < RESYNC_MS) return;
      p.rosterAt = now;
      repairs++;
      if (!current) { changed(); return; }
      baseline(p);
    },
  };
}
