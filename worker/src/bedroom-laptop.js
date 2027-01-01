// Each verified study has its own transient session. Media is
// delivered on the existing island socket. Never keep it in an attachment.
import { visibleRevisions } from "./appearance-revisions.js";
import { canHost, hq2, pilot } from "./bedroom-features.js";
import { previewScreen, screenEnabled, screenHosting, screenStudy, ScreenDelivery } from "./ooga-plus-screen.js";
import { insideBedroom } from "./main-room.js";
import { relayScreenFrame } from "./screen-share.js";
export { canHost, pilot };
export { VIDEO, AUDIO } from "./screen-share.js";

export const parseLaptop = msg => {
  const { op, key, id, start, visit, seq, revision } = msg;
  if (!Number.isSafeInteger(visit) || visit < 1 || !Number.isSafeInteger(seq) || seq < 1) return null;
  if (typeof key !== "string" || !key.length || key.length > 48) return null;
  if (op === "youtube" && typeof id === "string" && /^[\w-]{11}$/.test(id) &&
      Number.isInteger(start) && start >= 0 && start <= 604800) return { t: "laptop", op, key, visit, seq, id, start };
  if (op === "project" && typeof msg.on === "boolean") return { t: "laptop", op, key, visit, seq, on: msg.on };
  if (op === "tab" && typeof msg.audio === "boolean") {
    if (msg.quote === undefined) return { t: "laptop", op, key, visit, seq, audio: msg.audio };
    if (Number.isSafeInteger(msg.quote) && msg.quote > 0 && msg.quote < seq)
      return { t: "laptop", op, key, visit, seq, audio: msg.audio, quote: msg.quote };
  }
  if ((op === "watch" || op === "roomWatch") && typeof revision === "string" && /^[a-f0-9]{64}$/.test(revision))
    return { t: "laptop", op, key, visit, seq, revision };
  if (op === "leave" || op === "stop" || op === "quote") return { t: "laptop", op, key, visit, seq };
  return null;
};

export const laptopEnabled = env => hq2(env) || pilot(env, env.BEDROOM_LAPTOP_OWNER) || !!screenHosting(env);
const desk = (env, layout) =>
  layout?.furniture === "writing-desk" && (env.ENVIRONMENT === "local" || layout.study === true);

export const mediaDesk = (env, id, key, layout) => canHost(env, id, key) && desk(env, layout);

// The implicit Home and the first saved Home are the same active design.
const activeSlot = gate => gate.active ?? 0;

// Check the live publication, including moderation, before starting or
// replacing a source. No database read on a frame or movement update.
const published = async (env, { host, gate, restricted, layout: expected }) => {
  const id = host.id, key = gate.key;
  const db = env.DB;
  const row = await db.prepare(`SELECT 'room' AS kind, m.room_key AS subject, m.layout, m.repo_id, o.token
    FROM main_room_claims m JOIN character_repos r USING(player_id, repo_id)
    JOIN appearance_owners o USING(player_id) JOIN players p ON p.id = m.player_id
    WHERE m.player_id = ?1 AND m.room_key = ?2 AND m.layout IS NOT NULL AND p.banned_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM main_room_holds WHERE room_key = ?2)
      AND NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id = ?1)`).bind(id, key).first();
  if (!row) return false;
  const layout = JSON.parse(row.layout);
  if (restricted ? row.layout !== expected || !screenStudy(layout) : !desk(env, layout)) return false;
  const [check] = await visibleRevisions(db, [row]);
  return !check.revoked && { revision: check.revision, repo: row.repo_id };
};

// Switching to the capture source clears inHub. Publishing still requires
// the same live player, accepted HQ pose and watch lease. Only the legacy
// host can walk away, and still needs admission while inside the study.
// Vacant bunks report a bed ID in the pose alone. ID zero is a hammock.
const present = (room, p) => !p.held && !!p.body &&
  !p.cabinet && !p.bedroomPending && room.players.get(p.id) === p;
const live = (room, p) => present(room, p) && p.bedroomPose;
const inHQ = p => p.zone === "hq" || p.zone === "hq-basement";
const owns = (room, p, r, crossing = false) => r && r.owner === p.id && inHQ(p) && present(room, p) &&
  (p.bedroomPose || crossing) && (p.bedroom === r || !insideBedroom(r.key, p)) &&
  !p.r?.[0] && !(p.interior?.i >= 20);
const atDesk = (p, r) => p.bedroom === r && p.zone === r.zone && p.bedroomPose && insideBedroom(r.key, p);

// Each opening carries audio only on its own side. Outside the glass a
// jetpack rider can leave the HQ zone. Require a fresh accepted outdoor pose.
const audience = (room, p, r, audio) => {
  if (!p.inHub || !present(room, p) || p.bedroom && p.bedroom !== r) return 0;
  const here = p.zone === r.zone && p.bedroomPose;
  const along = p.x * r.sin - p.z * r.cos;
  if (here && p.bedroom === r && insideBedroom(r.key, p)) {
    // The rectangular bedroom boundary includes the inner vestibule.
    if (!r.inner || along >= r.inner) return 2;
    return audio && (r.audible & 4) ? 1 : 0;
  }
  if (!audio || p.y < r.floor || p.y >= r.floor + 4.25) return 0;
  const across = p.x * r.cos + p.z * r.sin;
  if (along >= r.back) {
    const outdoor = p.outsidePose && (p.zone === "outside" || p.zone === "between");
    return !p.bedroom && (here || outdoor) && r.window && (r.audible & 2) &&
      Math.hypot(along - r.back, across) < 8 ? 1 : 0;
  }
  if (!here || r.inner && !(r.audible & 4)) return 0;
  // An admitted listener in the entrance passage is still inside the outer door.
  if (p.bedroom === r) return along >= r.door && along <= r.radius - 4.5 ? 1 : 0;
  if (along > r.door || !(r.audible & 1)) return 0;
  return Math.hypot(r.door - along, across) < 8 ? 1 : 0;
};

const eligible = (room, q, source, now) => q.watchKey === source.gate.key && q.roomWatch === source.restricted &&
  q.watchRevision === source.revision && q.watchUntil >= now ?
  audience(room, q, source.gate, !source.restricted && source.msg.audio) : 0;

// Recheck live admission even between audience updates.
const receives = (room, q, source, audio, now) => {
  const required = audio ? 1 : 2;
  return q !== source.host && q.laptopSource === source &&
    q.laptopLevel >= required && eligible(room, q, source, now) >= required;
};

// Count pending grants too. Capacity never grants a second door in production.
const MAX_SESSIONS = 2;
export class BedroomLaptop {
  constructor(room, grant = canHost) {
    this.room = room;
    this.grant = grant;
    this.screens = screenHosting(room.env);
    this.sessions = new Map();
    this.generation = crypto.getRandomValues(new Uint32Array(1))[0];
  }

  command(p, msg) {
    const room = this.room, { key, visit, seq, op } = msg, now = Date.now();
    // A resumed socket may belong to a reloaded page. Comparisons are
    // local to that connection, including late stops from the prior visit.
    const same = p.laptopConnection === p.connectionToken;
    if (room.players.get(p.id) !== p || same &&
        (visit < p.laptopVisit || visit === p.laptopVisit && seq <= p.laptopSeq)) return;
    const r = room.bedrooms?.rooms.get(key);
    if (op === "watch" || op === "roomWatch") {
      if (!r) return;
      const restricted = op === "roomWatch";
      const legacy = this.grant(room.env, r.owner, key);
      if (restricted ? legacy || !this.screens : !legacy) return;
      if (same && p.laptopWatchAt > now) return;
      if (restricted && (!atDesk(p, r) || !r.layout || !screenStudy(JSON.parse(r.layout)))) return;
      if (same && visit === p.laptopVisit && p.watchKey) {
        if (p.watchKey !== key || p.watchRevision !== msg.revision || p.roomWatch !== restricted) return;
        if (p.watchUntil < now) this.leave(p);
      } else if (p.watchKey) this.leave(p);
      p.laptopConnection = p.connectionToken;
      p.laptopVisit = visit;
      p.laptopSeq = seq;
      p.laptopWatchAt = now + 350;
      p.watchKey = key;
      p.roomWatch = restricted;
      p.watchRevision = msg.revision;
      p.watchUntil = now + 12000;
      this.sync(p);
      return;
    }
    if (!same || p.watchKey !== key || p.laptopVisit !== visit) return;
    p.laptopSeq = seq;
    if (op === "leave") return this.leave(p);
    if (op === "stop") return this.stop(p);
    if (!this.owner(p, r, now)) return;
    let session = this.sessions.get(key);
    if (session && !this.valid(session, now)) {
      this.close(key);
      session = null;
    }
    let ticket;
    if (p.roomWatch) {
      if (op === "quote" && !session) {
        if (p.quoteAt > now) return this.refuse(p);
        p.quoteAt = now + 1000;
        return this.quote(p, r, seq, now);
      }
      if (op === "tab" && !session) {
        const offer = p.screenOffer;
        p.screenOffer = null;
        if (!offer?.ticket || offer.seq !== msg.quote || now >= offer.verifyBy) return this.refuse(p, "expired");
        if (!this.valid(offer, now)) return this.refuse(p);
        ticket = offer.ticket;
      } else if (op !== "project" || !session?.source) return this.refuse(p);
    } else if (op === "quote" || msg.quote !== undefined || op === "youtube" && room.env.ENVIRONMENT !== "local") return;
    if (op === "project") {
      if (p.laptopProjectAt > now) return;
      p.laptopProjectAt = now + 300;
      if (session?.source) {
        if (!msg.on && session.source.msg.op === "project") return this.stop(p);
        session.source.projecting = msg.on;
        this.sync(p);
        return;
      }
      if (!msg.on) return this.stop(p);
    } else {
      if (p.laptopStartAt > now) return;
      p.laptopStartAt = now + 500;
    }
    if (!session) {
      if (this.sessions.size >= MAX_SESSIONS) return this.refuse(p);
      session = this.snapshot(p, r, now);
      this.sessions.set(key, session);
      this.timer ||= setInterval(() => this.sync(), 250);
    }
    session.pending = msg;
    return this.start(session, msg, ticket);
  }

  snapshot(p, r, now) {
    return { host: p, gate: r, visit: p.laptopVisit, revision: p.watchRevision, layout: r.layout, slot: activeSlot(r),
      restricted: p.roomWatch, connection: p.connectionToken, verifyBy: now + 10000 };
  }

  owner(p, r, now, crossing = false) {
    return !!owns(this.room, p, r, crossing) && p.watchUntil >= now &&
      (p.roomWatch ? screenEnabled(this.room.env) && atDesk(p, r) : this.grant(this.room.env, p.id, r.key));
  }

  async quote(p, gate, seq, now) {
    const room = this.room, key = gate.key;
    if (this.sessions.size >= MAX_SESSIONS) return this.refuse(p);
    const offer = p.screenOffer = this.snapshot(p, gate, now);
    const claim = await published(room.env, offer).catch(() => false);
    if (p.screenOffer !== offer) return;
    const ticket = claim && claim.revision === offer.revision && this.valid(offer, Date.now()) &&
      await previewScreen(room.env, this.screens, p.id, key);
    if (p.screenOffer !== offer) return;
    if (ticket.state !== "preview" || !this.valid(offer, Date.now())) {
      p.screenOffer = null;
      return this.refuse(p, ticket.state);
    }
    offer.ticket = ticket;
    offer.seq = seq;
    offer.verifyBy = ticket.validUntil;
    const { ms, bytes, resetAt, low } = ticket;
    room.send(p.ws, { t: "laptop", key, visit: offer.visit, seq, allowance: { ms, bytes, resetAt, low } });
  }

  refuse(p, reason) {
    if (live(this.room, p)) this.room.send(p.ws, { t: "laptop", key: p.watchKey, visit: p.laptopVisit, seq: p.laptopSeq, error: true, reason });
  }

  valid(session, now, crossing = false) {
    const { gate, host, layout, slot, revision, visit } = session;
    return now < session.verifyBy && this.room.bedrooms.rooms.get(gate.key) === gate && gate.layout === layout && activeSlot(gate) === slot &&
      host.watchKey === gate.key && host.watchRevision === revision && host.laptopVisit === visit && host.watchUntil >= now &&
      session.connection === host.connectionToken && session.restricted === host.roomWatch &&
      this.owner(host, gate, now, crossing);
  }

  async start(session, msg, ticket) {
    const { host, gate, revision, restricted } = session;
    const claim = await published(this.room.env, session).catch(() => false);
    if (this.sessions.get(gate.key) !== session || session.pending !== msg) return;
    let delivery, ready = claim && claim.revision === revision && this.valid(session, Date.now());
    if (restricted && ready) {
      delivery = new ScreenDelivery(this.room, this.screens, gate.key);
      ready = ticket && await delivery.reserve(ticket);
      if (this.sessions.get(gate.key) !== session) return delivery.close();
    }
    const now = Date.now();
    if (!ready || !this.valid(session, now)) {
      delivery?.close();
      this.close(gate.key);
      this.refuse(host);
      return;
    }
    session.pending = null;
    session.verifyBy = now + 10000;
    const projecting = msg.op === "project" || !!session.source?.projecting;
    this.generation = (this.generation + 1) >>> 0 || 1;
    // Control ordering belongs only to the publishing connection.
    const { visit, seq, quote, ...media } = msg;
    session.source = { host, gate, revision, restricted, delivery, at: now, msg: media, projecting, generation: this.generation,
      nextPicture: 0, nextSound: 0, verifyAt: now + 5000, repo: claim.repo };
    this.sync();
  }

  // A lower slot disappeared under the same study. The editor and the
  // repository refresh both remap its seats here under the door input gate.
  // Selecting another design closes the session even with identical decor.
  renumber(key, slot) {
    const gate = this.room.bedrooms.rooms.get(key);
    if (!gate || activeSlot(gate) <= slot) return;
    const session = this.sessions.get(key);
    if (session?.gate === gate && session.layout === gate.layout && session.slot === activeSlot(gate)) session.slot = slot;
    gate.active = slot;
  }

  zone(p) {
    const session = this.sessions.get(p.watchKey);
    if (session?.host !== p) return;
    if (p.roomWatch || !inHQ(p)) this.stop(p);
    // A floor change clears bedroomPose. Keep the session only through
    // the prior watch. No frames pass before the next accepted pose.
    else session.crossingUntil ??= p.watchUntil;
  }

  sync(reply) {
    const room = this.room, now = Date.now();
    for (const [key, session] of this.sessions) {
      const { host, source } = session;
      if (host.bedroomPose) session.crossingUntil = null;
      const delivery = source?.delivery;
      if (!this.valid(session, now, session.crossingUntil >= now) ||
          delivery && (delivery.full || now >= delivery.lease.stopAt)) {
        this.sessions.delete(key);
        delivery?.close();
        if (session.pending) this.refuse(host);
        host.laptopLevel = null;
        continue;
      }
      if (delivery && !delivery.busy && now >= delivery.renewAt) {
        room.background(delivery.renew().then(ok => {
          if (!ok && this.sessions.get(key) === session) this.close(key);
        }));
      }
      if (source && now >= source.verifyAt) {
        source.verifyAt = Infinity;
        const verifying = published(room.env, session).catch(() => false).then(current => {
          if (this.sessions.get(key)?.source !== source) return;
          if (!current || current.repo !== source.repo || current.revision !== source.revision) this.close(key);
          else {
            source.verifyAt = Date.now() + 5000;
            session.verifyBy = source.verifyAt + 5000;
          }
        });
        if (delivery) room.background(verifying);
      }
    }
    if (!this.sessions.size && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const session of this.sessions.values()) {
      const s = session.source;
      if (s) s.videoCount = s.audioCount = 0;
    }
    // Give existing recipients first refusal on their current side of the door.
    const production = room.env.ENVIRONMENT === "production";
    if (production || this.screens) for (const q of room.players.values()) {
      const s = q.laptopSource;
      if (s?.msg.op !== "tab" || !production && !s.restricted ||
          s !== this.sessions.get(q.watchKey)?.source || q.laptopLevel !== eligible(room, q, s, now)) continue;
      if (q.laptopLevel === 2) s.videoCount++;
      if (q.laptopLevel === 1) s.audioCount++;
    }
    for (const q of room.players.values()) {
      const key = q.watchKey;
      if (!key) continue;
      const s = this.sessions.get(key)?.source;
      if (s?.host === q) continue;
      const r = room.bedrooms.rooms.get(key);
      const limited = s?.msg.op === "tab" && (production || s.restricted);
      let level = s ? eligible(room, q, s, now) : 0;
      const reserved = limited && q.laptopSource === s && q.laptopLevel === level;
      const waiting = limited && !reserved && level === 2 && s.videoCount >= (s.delivery?.viewers ?? 4);
      if (!reserved) {
        if (waiting || limited && level === 1 && s.audioCount >= 4) level = 0;
        if (level === 2) s.videoCount++;
        if (level === 1) s.audioCount++;
      }
      const owner = this.owner(q, r, now);
      if (!owner) q.screenOffer = null;
      const projecting = !!(level && s.projecting);
      if (reply === q || q.laptopWaiting !== waiting || q.laptopProjecting !== projecting ||
          q.laptopLevel !== level || q.laptopOwner !== owner || q.laptopSource !== (level ? s : null)) {
        q.laptopWaiting = waiting;
        q.laptopProjecting = projecting;
        q.laptopLevel = level;
        q.laptopSource = level ? s : null;
        q.laptopOwner = owner;
        if (!q.held) room.send(q.ws, { t: "laptop", key, visit: q.laptopVisit, seq: q.laptopSeq, owner, level, projecting,
          ...(level ? { at: s.at, generation: s.generation, media: s.msg.op === "project" ? null : s.msg } : waiting ? { waiting } : {}) });
      }
      if (q.watchUntil < now) q.watchKey = null;
    }
    for (const { source: s } of this.sessions.values()) {
      if (!s || reply !== s.host && s.viewers === s.videoCount && s.listeners === s.audioCount) continue;
      s.viewers = s.videoCount; s.listeners = s.audioCount;
      room.send(s.host.ws, { t: "laptop", key: s.gate.key, visit: s.host.laptopVisit, seq: s.host.laptopSeq, level: 2, owner: true,
        viewers: s.viewers, listeners: s.listeners, at: s.at, generation: s.generation,
        media: s.msg.op === "project" ? null : s.msg, projecting: s.projecting });
    }
  }

  frame(p, data, magic) {
    const session = this.sessions.get(p.watchKey), s = session?.source, now = Date.now();
    if (!s || s.host !== p || s.msg.op !== "tab" || !this.valid(session, now)) return;
    relayScreenFrame(this.room, s, data, magic, now, receives);
  }

  leave(p) {
    const key = p.watchKey;
    p.screenOffer = null;
    p.watchKey = p.laptopSource = null;
    if (this.sessions.get(key)?.host === p) this.close(key);
    else if (key) this.sync();
  }

  stop(p) {
    p.screenOffer = null;
    if (this.sessions.get(p.watchKey)?.host === p) this.close(p.watchKey);
  }

  close(key) {
    const session = this.sessions.get(key);
    if (!session) return;
    this.sessions.delete(key);
    session.source?.delivery?.close();
    this.sync(session.host);
  }
}
