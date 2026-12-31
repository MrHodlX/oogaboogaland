// One island authority. No D1 reads on movement. Private decisions never
// come from a character, a displayed login, or a door's animation.
import { access as bedroomsEnabled, editing, refreshOtherDoors } from "./bedroom-features.js";
import "../../src/js/bedroom-window.js";
import { bedroomBoundary, inactiveRooms } from "./main-room.js";
import { visibleRevisions } from "./appearance-revisions.js";

const { outside, crosses } = globalThis.BL.bedroomWindow;
const along = (room, p) => p.x * room.sin - p.z * room.cos;
const across = (room, p) => p.x * room.cos + p.z * room.sin;
const contains = (room, p) => {
  if (p.y < room.floor - 0.01 || p.y >= room.floor + 4.25) return false;
  const distance = along(room, p), x = Math.abs(across(room, p));
  if (distance < room.door || distance > room.radius + 4.5) return false;
  // The glass sits 20 cm forward of the rear wall. Only the actual
  // aperture is outdoors in that strip, never the solid rock beside it.
  if (room.window && outside(room.sin, room.cos, room.back, room.floor, p)) return false;
  return x <= (distance < room.radius - 4.5 ? 1.3 : 3.75);
};
const publicDoor = r => !r.dnd && (!r.locked || r.held);
const publicPane = r => !r.dnd && r.pane && r.window;
const secured = r => !publicDoor(r) && !publicPane(r);
const guest = (r, p) => !(r.dnd && r.suspend) && r.guests.has(p.id);
const admits = (r, p) => publicDoor(r) || r.owner === p.id || guest(r, p) && (r.away || r.present);
const stays = (r, p) => admits(r, p) || publicPane(r) || guest(r, p) && p.grace > Date.now();

// A deliberate public window grants a crossing of the aperture from
// outside, never a teleport anywhere in the room or a pass at the door.
const throughWindow = (r, from, to) => publicPane(r) && crosses(r.sin, r.cos, r.back, r.floor, from, to);

// Gates move at 2.7 strokes/s opening and 1.9 closing. The first part
// of the outer stroke still covers the jamb (3.2 m travel, 0.3 m lap).
// Track only reversals and the instant a voice path crosses that edge.
const aperture = (leaf, now) => Math.min(1, Math.max(0, leaf.from +
  Math.max(0, now - leaf.at) * (leaf.open ? 0.0027 : -0.0019)));
const claims = "(SELECT player_id, room_key FROM main_room_claims WHERE room_key NOT IN (SELECT room_key FROM main_room_holds))";
// Match the editor feed. A suppressed build or a replacement occupant
// must not inherit the painted window's sound and passage restrictions.
const paintedWindow = async (env, editor) => {
  const db = env.DB;
  const portable = editor &&
    await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='bedroom_builds'").first();
  const build = portable ? "EXISTS (SELECT 1 FROM bedroom_builds WHERE player_id = p.id AND kind = 'stone')" :
    "m.room_key = 'HQ-33' AND p.login = 'rules-without-rulers'";
  const row = await db.prepare(`SELECT 'room' AS kind, m.room_key AS subject, m.layout, o.token
    FROM main_room_claims m JOIN appearance_owners o USING(player_id) JOIN character_repos r USING(player_id, repo_id)
    JOIN players p ON p.id = m.player_id
    WHERE ${build} AND m.layout IS NOT NULL AND p.banned_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id = p.id)
      AND NOT EXISTS (SELECT 1 FROM main_room_holds WHERE room_key = m.room_key)`).first();
  if (!row || (await inactiveRooms(env)).has(row.subject)) return null;
  const [shown] = await visibleRevisions(db, [row]);
  return shown.revoked || JSON.parse(shown.layout).interior ? null : row.subject;
};
export class BedroomPrivacy {
  constructor(room, protocol = {}) {
    this.protocol = protocol;
    this.room = room;
    this.rooms = new Map();
    this.petFrom = { x: 0, y: 0, z: 0 };
    this.petTo = { x: 0, y: 0, z: 0 };
    // Never edit the relationship graph. A paused account contributes
    // no outgoing edge to either island or Ooga Chat authorization.
    this.audibleLinks = { get: id => room.players.get(id)?.linksPaused ? undefined : room.streamMasks?.get(id) || room.links?.get(id) };
    this.owners = bedroomsEnabled(room.env, room.ctx?.id?.name) ? "bedroom_owners" : claims;
  }

  // Called under the island input gate on wake, roster changes and writes.
  async refresh() {
    const db = this.room.env.DB;
    const editor = editing(this.room.env, this.room.ctx?.id?.name);
    const painted = await paintedWindow(this.room.env, editor);
    const slot = editor ? "(SELECT json_extract(designs, '$.active') FROM bedroom_layouts WHERE player_id = b.player_id)" : "NULL";
    const grants = this.owners === claims ? "NULL AS guest" : "g.guest";
    const join = this.owners === claims ? "" : "LEFT JOIN bedroom_guests g ON g.owner = b.player_id";
    const { results } = await db.prepare(`SELECT b.room_key, b.player_id AS owner, p.login, m.layout, ${slot} AS active,
      CASE WHEN json_valid(m.layout) THEN json_extract(m.layout, '$.palette') END AS palette,
      CASE WHEN json_valid(m.layout) THEN json_extract(m.layout, '$.architecture') END AS architecture,
      v.locked, v.dnd, v.suspend, coalesce(v.away, 1) AS away, v.pane, v.hold_revision, ${grants}
      FROM ${this.owners} b JOIN players p ON p.id = b.player_id
      LEFT JOIN main_room_claims m ON m.room_key = b.room_key AND m.player_id = b.player_id
      LEFT JOIN bedroom_privacy v ON v.player_id = b.player_id ${join}`).all();
    const rooms = new Map();
    let changed = false;
    for (const row of results) {
      const key = row.room_key, frame = bedroomBoundary(key);
      if (!frame) continue;
      if (!rooms.has(key)) {
        const old = this.rooms.get(key);
        if (old?.owner !== row.owner || old.layout !== row.layout) changed = true;
        const r = old?.owner === row.owner ? old : { ...frame, key, owner: row.owner, held: false, present: false,
          door: frame.zone === "hq" ? 25.12 : 16.62, back: frame.radius + 4.3, mask: 0 };
        // Repository withdrawal can delete a lower slot without changing
        // the displayed layout. Remap seats under the same island input gate.
        if (r.layout === row.layout && row.active !== null && r.active > row.active)
          this.protocol.interiors?.refreshLayout?.(this.room, key, row.active);
        // A lock or quiet period ends a physical hold even if we missed
        // an intervening refresh. Preserve deliberate holds made since.
        if (row.dnd || row.locked && !r.locked || row.hold_revision !== r.holdRevision) r.held = false;
        r.holdRevision = row.hold_revision;
        Object.assign(r, { layout: row.layout, active: row.active, login: row.login, locked: !!row.locked, dnd: !!row.dnd, suspend: !!row.suspend,
          away: !!row.away, pane: !!row.pane, guests: new Set() });
        const design = row.architecture && JSON.parse(row.architecture);
        r.window = (key !== painted || !!row.palette) && design?.window?.material !== "wall";
        // Same minimum vestibule as bedroomDesign.partitionDepth in Stage 3.
        r.inner = design?.partition?.door ? Math.max(r.radius - 4.02, r.door + 2.8) : 0;
        r.paired = !!(r.inner && design.partition.airlock);
        rooms.set(key, r);
      }
      if (row.guest) rooms.get(key).guests.add(row.guest);
    }
    for (const old of this.rooms.values()) if (rooms.get(old.key) !== old && old.leaves)
      for (const leaf of old.leaves.values()) clearTimeout(leaf.timer);
    const announce = this.loaded && (changed || rooms.size !== this.rooms.size);
    this.loaded = true;
    this.rooms = rooms;
    for (const r of rooms.values()) {
      const p = this.room.players.get(r.owner);
      r.present = !!p && !!p.body && !p.held && !p.bedroomPending && p.zone === r.zone && contains(r, p);
      if (!r.present) r.held = false;
    }
    for (const p of this.room.players.values()) {
      const r = this.at(p);
      if (p.held || p.bedroomPending) { p.gate = null; p.bedroom = null; continue; }
      if (p.bedroom !== r || r && (r.present || r.away || !guest(r, p))) this.cancelGrace(p);
      // A newly claimed or reassigned room can overlap an old pose. An
      // open window lets an admitted visitor stay, never grants that pose.
      if (r && (!p.body || p.zone !== r.zone || !(p.bedroom === r ? stays(r, p) : admits(r, p)))) this.relocate(p, r);
      else p.bedroom = r;
      if (p.camera && (r || this.cameraInside(p.camera))) p.camera = null;
      this.updateApproach(p);
    }
    this.sync();
    // A single hint covers both doors of a swap. Never send private layout
    // names, guest lists or a design through the socket.
    if (announce) {
      this.room.feeds?.delete("rooms");
      this.room.feeds?.delete("rooms-v2");
      // A page at the ramp top can be responsible for the entire floor.
      // Invalidate its list before the new claims become usable.
      const reporter = this.room.bedReporter;
      if (reporter) {
        reporter.homeBeds = null;
        this.room.bedRevision = Math.max(Date.now(), this.room.bedRevision + 1);
        this.room.send(reporter.ws, { t: "bedroom-changed", beds: this.room.bedRevision });
      }
      for (const p of this.room.players.values()) if (p !== reporter && (p.y < -4 || p.id === this.room.hostId))
        this.room.send(p.ws, { t: "bedroom-changed" });
    }
    // A public entrance can keep a former guest inside after their
    // permission to hold the bed or a book has ended.
    this.protocol.interiors?.refreshAccess?.(this.room);
    await this.protocol.interiors?.refreshBags?.(this.room);
  }

  at(p) {
    if (p.y > -2.75 || p.y < -23.51) return null;
    for (const r of this.rooms.values()) if (contains(r, p)) return r;
    return null;
  }

  cameraInside(camera) {
    return this.at({ x: camera[0] / 100, y: camera[1] / 100, z: camera[2] / 100 });
  }

  petDenied(p, pose, bodyRoom) {
    const from = this.petFrom, to = this.petTo;
    to.x = pose[0]; to.y = pose[1]; to.z = pose[2];
    const r = this.at(to), visit = p.petWindow;
    p.petWindow = null;
    if (!r) return false;
    if (p.held || p.bedroomPending || !p.body) return true;
    if (r === bodyRoom || admits(r, p)) return false;
    // A pet can fly through a deliberately open window on its own.
    // Its passage belongs only to that pet trajectory and that claim.
    if (!publicPane(r) || !p.pet) return true;
    if (visit !== r) {
      from.x = p.pet[0]; from.y = p.pet[1]; from.z = p.pet[2];
      if (this.at(from) || !throughWindow(r, from, to)) return true;
    }
    p.petWindow = r;
    return false;
  }

  // Binding callers receive account IDs, never the socket or the grant list.
  occupants(key) {
    const r = this.rooms.get(key), ids = [];
    if (r) for (const p of this.room.players.values())
      if (p.bedroom === r && !p.held && p.body && p.zone === r.zone && stays(r, p)) ids.push(p.id);
    return ids;
  }

  evacuate(key, ids) {
    const r = this.rooms.get(key);
    if (!r) return 0;
    let moved = 0;
    for (const p of this.room.players.values()) if ((p.bedroom === r || contains(r, p)) && (!ids || ids.includes(p.id))) {
      this.depart(p, false);
      this.relocate(p, r);
      this.updateApproach(p);
      moved++;
    }
    if (moved) this.sync();
    return moved;
  }

  relocate(p, r, notify = true) {
    // Use the common walkway on this floor. Try the normal approach, then
    // alternate sides along the same ring. Equipment and pet trips stay put.
    const radius = r.door - 1.87;
    for (let i = 0; i < 13; i++) {
      const a = Math.atan2(r.sin, r.cos) + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.1 / radius;
      const x = Math.sin(a) * radius, z = -Math.cos(a) * radius;
      let clear = true;
      for (const q of this.room.players.values()) if (q !== p && q.body && Math.abs(q.y - r.floor) < 2 &&
        (q.x - x) ** 2 + (q.z - z) ** 2 < 1) { clear = false; break; }
      p.x = x; p.z = z;
      if (clear) break;
    }
    if (p.interior) this.protocol.interiors?.leave(this.room, p);
    p.y = r.floor;
    p.returnKey = notify ? r.key : null;
    p.bedroom = null;
    p.outsidePose = false;
    p.petWindow = null;
    p.r = p.pet = p.d = undefined;
    p.camera = null;
    this.cancelGrace(p);
    if (notify && !p.held) {
      this.sendReturn(p);
      this.room.saveAttachment(p);
    }
    this.room.dirty = true;
    this.room.scheduleFlush();
  }

  // A socket can disappear between the correction and the first hall pose.
  sendReturn(p) {
    this.room.send(p.ws, { t: "bedroom-return", x: p.x, y: p.y, z: p.z, key: p.returnKey });
  }

  // Check coordinates before committing any pose, even with a false zone.
  admit(p, msg) {
    const r = this.at(msg);
    if (r && p.returnKey === r.key) return false;
    if (!r) p.returnKey = null;
    if (r && !(p.body && (admits(r, p) || p.bedroom === r && stays(r, p) || p.outsidePose && throughWindow(r, p, msg)))) {
      if (p.bedroom) this.depart(p, false);
      this.relocate(p, r);
      this.updateApproach(p);
      this.sync();
      return false;
    }
    p.windowEntry = !!r && !admits(r, p) && p.bedroom !== r;
    // Go Live uses its own eye in centimetres. A public zone name or a
    // remote mount cannot put either end of the broadcast inside HQ rooms.
    if (msg.bc && (r || this.cameraInside(msg.bc))) msg.bc = undefined;
    if (!msg.pet) p.petWindow = null;
    else if (this.petDenied(p, msg.pet, r)) msg.pet = undefined;
    return true;
  }

  pose(p) {
    const r = this.at(p);
    if (r && (!p.body || !admits(r, p) && !(p.bedroom === r && stays(r, p)) && !p.windowEntry)) {
      this.relocate(p, r);
      this.updateApproach(p);
      this.sync();
      return;
    }
    p.windowEntry = false;
    p.outsidePose = !r;
    const changed = p.bedroomPending || p.bedroom !== r || p.bedroomZone !== p.zone;
    p.bedroomPending = false;
    if (changed) {
      if (p.bedroom !== r) this.depart(p, false);
      p.bedroom = r;
      p.bedroomZone = p.zone;
      if (r && p.id === r.owner && p.zone === r.zone) r.present = true;
    }
    if (this.updateApproach(p) || changed) this.sync();
  }

  updateApproach(p) {
    let room = null, mask = 0;
    if (!p.held && p.body && p.y < -2 && p.y > -25) for (const r of this.rooms.values()) {
      if (p.y < r.floor - 0.5 || p.y >= r.floor + 4.25 || !admits(r, p) && p.bedroom !== r) continue;
      const x = Math.abs(across(r, p)), z = along(r, p);
      if (x < 1.6) {
        const outer = Math.abs(z - r.door), inner = r.inner ? Math.abs(z - r.inner) : Infinity;
        if (outer < 2.46) mask |= 1;
        if (inner < 2.46) mask |= 4;
        if (r.inner && mask) {
          if (p.threshold !== r || z <= r.door || z >= r.inner) p.retreat = false;
          else if (z !== p.along) p.retreat = z < p.along;
          p.threshold = r;
          p.along = z;
          if (r.paired && p.retreat) mask = 1 | 8;
          else if (r.paired && mask === 5) mask = 4;
          if (outer < 0.72) mask |= 16;
          if (inner < 0.72) mask |= 32;
        }
      }
      if (r.window && x < 2.05 && Math.abs(z - r.back) < 2.46) mask = 2;
      if (mask) { room = r; break; }
    }
    if (!room) p.threshold = null;
    const behind = !!p.bedroom?.inner && along(p.bedroom, p) >= p.bedroom.inner;
    if (room === p.gate && mask === p.gateMask && p.behind === behind) return false;
    p.behind = behind;
    p.gate = room; p.gateMask = mask;
    return true;
  }

  cancelGrace(p) {
    clearTimeout(p.graceTimer);
    p.graceTimer = null;
    p.grace = 0;
  }

  depart(p, lost) {
    const r = p.bedroom;
    this.cancelGrace(p);
    p.bedroom = null;
    if (!r || p.id !== r.owner || !r.present) return;
    r.present = r.held = false;
    if (r.away || publicDoor(r) || publicPane(r)) return;
    for (const q of this.room.players.values()) if (q.bedroom === r && guest(r, q)) {
      this.cancelGrace(q);
      const seconds = lost ? 300 : 60;
      q.grace = Date.now() + seconds * 1000;
      this.room.send(q.ws, { t: "bedroom-away", seconds });
      q.graceTimer = setTimeout(() => {
        this.cancelGrace(q);
        if (this.room.players.get(q.id) === q && q.bedroom === r) this.sync();
      }, seconds * 1000);
    }
  }

  leave(p, lost) {
    // A held socket keeps live media. Dropping membership must never turn
    // that microphone into a hallway source. Wait for a new accepted pose.
    const r = p.bedroom || this.at(p);
    if (lost && r) p.bedroomPending = true;
    if (!p.body) p.bedroomPending = false;
    p.privateRoom = p.privateToken = null;
    this.depart(p, lost);
    // Changing zones or relinquishing a body revokes the last position
    // too. A replacement body must not spawn there before its first pose.
    if (!lost) p.returnKey = null;
    if (!lost && r && this.room.players.get(p.id) === p) this.relocate(p, r, false);
    p.petWindow = null;
    p.gate = null; p.gateMask = 0; p.outsidePose = p.windowEntry = false;
    this.sync();
  }

  sound(r, now) {
    const leaves = r.leaves ||= new Map();
    for (const bit of [1, 2, 4]) {
      let leaf = leaves.get(bit);
      const open = !!(r.next & bit);
      if (!leaf && !open) continue;
      if (!leaf) {
        leaf = { at: now, from: 0, open: false };
        leaves.set(bit, leaf);
      }
      if (bit === 2 && !r.window || bit === 4 && !r.inner) {
        clearTimeout(leaf.timer);
        leaves.delete(bit);
        r.audible &= ~bit;
        continue;
      }
      if (leaf.open === open) continue;
      clearTimeout(leaf.timer);
      leaf.from = aperture(leaf, now);
      leaf.open = open;
      leaf.at = now;
      if (open && r.paired && !r.held && bit !== 2 && !(r.next & 48)) {
        const opposite = leaves.get(bit === 1 ? 4 : 1);
        if (opposite) leaf.at += aperture(opposite, now) / 0.0019;
      }
      const edge = bit === 1 ? 0.19 : 0;
      const delay = leaf.at - now + Math.max(0, open ? (edge - leaf.from) / 0.0027 : (leaf.from - edge) / 0.0019);
      if (delay > 0) {
        leaf.timer = setTimeout(() => {
          if (open) r.audible |= bit;
          else r.audible &= ~bit;
          this.room.enforceStudio();
        }, Math.ceil(delay));
      } else if (open) r.audible |= bit;
      else r.audible &= ~bit;
    }
  }

  sync() {
    const room = this.room;
    for (const r of this.rooms.values()) r.next = (r.held ? 1 : 0) | (publicPane(r) ? 2 : 0);
    for (const p of room.players.values()) {
      const r = p.bedroom;
      if (r && !stays(r, p)) { this.relocate(p, r); this.updateApproach(p); }
      // The driver can stand still in the hall while the pet is inside.
      // Revoke its last pose even when no new movement arrives.
      if (p.pet && this.petDenied(p, p.pet, p.bedroom)) {
        p.pet = undefined;
        p.snapKey = null;
        if (!p.held) room.saveAttachment(p);
        room.dirty = true;
        room.scheduleFlush();
      }
      // A previous approach may no longer be authorized when an owner
      // shuts the door or leaves. Never carry its request into the next mask.
      if (p.gate && (p.bedroom === p.gate || admits(p.gate, p))) p.gate.next |= p.gateMask;
    }
    for (const r of this.rooms.values()) {
      if (r.held && r.inner) r.next |= 4;
      else if (r.paired) {
        // One authorized request wins, except that an occupied threshold
        // always stays clear. The page interlocks the moving leaves.
        const occupied = r.next & 48;
        if (occupied) r.next = (r.next & ~5) | (occupied & 16 ? 1 : 0) | (occupied & 32 ? 4 : 0);
        else if (r.next & 8 || (r.next & 5) === 5) r.next = (r.next & ~5) | (r.next & 8 || !(r.mask & 4) ? 1 : 4);
      }
      if ((r.mask ^ r.next) & 7) this.sound(r, Date.now());
      r.mask = r.next;
    }
    let changed = false;
    for (const p of room.players.values()) {
      const paused = !!(p.bedroomPending || p.manualPause || p.autoPause && p.bedroom && secured(p.bedroom));
      if (paused !== !!p.linksPaused) { p.linksPaused = paused; changed = true; }
    }
    for (const p of room.players.values()) if (!p.held) this.publish(p);
    if (changed) room.bedroomVoiceChanged();
    room.enforceStudio();
  }

  ownerSettings(id, key) {
    const r = this.rooms.get(key);
    if (r?.owner !== id) return null;
    return { key, locked: r.locked, dnd: r.dnd, suspend: r.suspend, away: r.away, pane: r.pane, window: r.window };
  }

  publish(p) {
    const gates = [];
    let own;
    for (const r of this.rooms.values()) {
      // No public lock indicator, guest identities or owner presence.
      gates.push([r.key, r.mask, !!admits(r, p), !!publicPane(r), r.held]);
      if (p.id === r.owner) own = { ...this.ownerSettings(p.id, r.key), held: r.held, inside: r.present };
    }
    const r = p.bedroom;
    const channel = r && secured(r) && p.body && p.zone === r.zone ? r : null;
    if (p.privateRoom !== channel) {
      p.privateRoom = channel;
      p.privateToken = channel ? crypto.randomUUID() : null;
    }
    const paused = [];
    const links = this.room.links;
    if (links?.has(p.id)) for (const id of links.get(p.id)) {
      const other = this.room.players.get(id);
      if (!links.get(id)?.has(p.id)) continue;
      if (other ? other.linksPaused : this.room.roster?.linkPaused?.(id) ?? this.room.roster?.voices?.().get(id)?.paused) paused.push(id);
    }
    const packet = JSON.stringify({ t: "bedrooms", gates, own, token: p.privateToken,
      manual: !!p.manualPause, auto: !!p.autoPause, quiet: !!p.linksPaused, paused,
      name: channel?.login, inside: r?.key });
    if (p.bedroomSent !== packet) { p.bedroomSent = packet; this.room.send(p.ws, packet); }
  }

  command(p, msg) {
    const room = this.room;
    if (p.held || room.players.get(p.id) !== p) return;
    if (msg.op === "say") {
      const r = p.privateRoom;
      if (!r || msg.token !== p.privateToken || !secured(r) || !stays(r, p)) return;
      const line = room.newLine(p, msg.text);
      if (line) for (const q of room.players.values()) if (!q.held && q.privateRoom === r && stays(r, q))
        room.send(q.ws, { t: "bedroom-line", token: q.privateToken, line });
      return;
    }
    if (msg.op === "pause" || msg.op === "auto") {
      // A new restriction takes effect even immediately after Resume.
      const field = msg.op === "pause" ? "manualPause" : "autoPause";
      if (!!p[field] === msg.on || !msg.on && p.nextPause > Date.now()) return;
      p.nextPause = Date.now() + 300;
      p[field] = msg.on;
      room.saveAttachment(p);
      this.sync();
      return;
    }
    const r = this.rooms.get(msg.key);
    if (!r || r.owner !== p.id || p.nextBedroom > Date.now()) return;
    p.nextBedroom = Date.now() + 400;
    if (msg.op === "held") {
      if (msg.on && (r.dnd || !r.present || p.bedroom !== r)) return;
      r.held = msg.on;
      this.sync();
      return;
    }
    return this.setOwner(p.id, r.key, msg.op, msg.on);
  }

  // Only persistent settings can travel from an owner's profile. Holding
  // the physical door open still requires a live occupant above.
  setOwner(id, key, field, on, fromProfile = false) {
    const room = this.room, r = this.rooms.get(key);
    if (!r || r.owner !== id || typeof on !== "boolean" || !["locked", "dnd", "suspend", "away", "pane"].includes(field)) return false;
    if (r.dnd && (field === "locked" || field === "pane") || field === "pane" && !r.window) return false;
    const lock = field === "locked" && on;
    return room.ctx.blockConcurrencyWhile(async () => {
      const result = await room.env.DB.prepare(`INSERT INTO bedroom_privacy(player_id, ${field})
        SELECT player_id, ?1 FROM ${this.owners} WHERE player_id = ?2 AND room_key = ?3
        ON CONFLICT(player_id) DO UPDATE SET ${field} = excluded.${field}${lock ? ", pane = 0" : ""}`)
        .bind(+on, id, key).run();
      if (result.meta.changes && (lock || field === "dnd" && on)) r.held = false;
      await this.refresh();
      if (result.meta.changes) room.refreshBedroomLighting?.(r.key);
      return !!result.meta.changes;
    }).then(async changed => {
      // A repeated setting also repairs an earlier missed refresh.
      try { await refreshOtherDoors(room); }
      catch {
        // A stale owner after a swap cannot write or confirm a new door.
        if (!changed) return false;
        // The write committed. A missed refresh must not drop the live
        // owner or send the warning to any other visitor.
        if (!fromProfile) {
          const owner = room.players.get(id);
          if (owner && !owner.held) room.send(owner.ws, { t: "bedroom-sync", key });
        }
        return { refreshPending: true };
      }
      return changed;
    });
  }

  // Applied after the ordinary voice plan, including pull and answer
  // rechecks. Mutual links are independently authorized by the island.
  filter(plan, linked) {
    for (const [id, peers] of plan) {
      const listener = this.room.players.get(id);
      plan.set(id, peers.filter(source => {
        const speaker = this.room.players.get(source);
        if (listener?.bedroomPending || speaker?.bedroomPending) return false;
        if (!listener || !speaker || linked(this.audibleLinks, id, source)) return true;
        if (!listener.bedroom && !speaker.bedroom) return true;
        if (listener.bedroom === speaker.bedroom)
          return !listener.bedroom?.inner || listener.behind === speaker.behind || listener.bedroom.audible & 4;
        const room = listener.bedroom || speaker.bedroom;
        const other = listener.bedroom ? speaker : listener;
        if (other.bedroom || other.y < room.floor || other.y >= room.floor + 4.25) return false;
        const z = along(room, other);
        const inside = listener.bedroom ? listener : speaker;
        if (room.inner && inside.behind !== (z >= room.inner) && !(room.audible & 4)) return false;
        return z >= room.back ? room.window && room.audible & 2 : z <= room.door && room.audible & 1;
      }));
    }
    return plan;
  }
}
