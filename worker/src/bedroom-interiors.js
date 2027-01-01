// The island serializes occupancy at the point of assignment. A study seat
// may follow a held player. Neither a pose nor a door key grants access.
import { interiors as enabled, privacy, editing, personalArt } from "./bedroom-features.js";
import { bedroomFrame, insideBedroom, roomKeys } from "./main-room.js";
import { pilot } from "./bedroom-laptop.js";
import { revisionOf } from "./appearance-revisions.js";
import "../../src/js/room-data.js";

export { enabled };

// Permanent lower rest IDs in main-room terrain order. Upper beds follow.
const lower = [1,3,8,10,12,32,34,36,38,40,46,48,50,52,54,56,58,60,66,68,70,72,74,76,78,
  14,16,18,20,22,24,27,30,82,84,86,88,94,96,5,26,29];
const bedId = key => lower[roomKeys.indexOf(key)];
// Appended upper IDs preserve every existing lower and retired ID.
const upperId = key => ({5:99,26:100,29:101})[bedId(key)] ?? bedId(key) + 1;
const atHome = (room, key) => {
  const reporter = room.hq ? room.bedReporter : room.players.get(room.hostId);
  // Unknown holds the bunk for new reservations and edits. A poll must
  // never announce a sleeper until a current report confirms one.
  if (room.hq && (!reporter?.homeBeds || Date.now() - reporter.homeBedsAt > 15000)) return undefined;
  return !!reporter?.homeBeds?.includes(bedId(key));
};
const defaults = (1 << 11) | (1 << 12); // candle and torch
const admitted = (room, p, key) => !privacy(room.env, room.ctx?.id?.name) ||
  !!room.bedrooms && p.bedroom?.key === key && room.bedrooms.rooms.get(key) === p.bedroom;
const chair = i => i >= 16 && i < 20;
const USE_MS = 20000;
const lowerBed = seat => seat?.i === 20 || seat?.i === 18 && seat.bagSeat;
export const expired = (seat, now) => seat?.until != null && seat.until <= now;
const present = (p, background = false) => !p.cabinet && (p.visible && p.inHub || background && !p.visible) &&
  !p.held && p.bedroomPose && p.body && !p.body.startsWith("gorilla:");
const nearby = (p, key, background = false) => {
  if (!present(p, background)) return false;
  const f = bedroomFrame(key);
  return f && f.zone === p.zone && p.y >= f.floor - .9 && p.y < f.floor + 4.25 &&
    Math.abs(p.x * f.cos + p.z * f.sin) < 5 &&
    Math.abs(p.x * f.sin - p.z * f.cos - f.radius) < 15;
};

// Inverse of the editor's room-local yaw. Handles retain the same offsets
// from their parent on either side of the socket, including both cushions.
const furniture = i => i < 6 || i === 16 ? "worktop" : i < 8 || i >= 13 && i <= 15 ? "cabinet" :
  i === 10 || i === 11 ? "fireplace" : i === 17 || i === 18 ? "sofa" : i === 19 ? "rocker" : i >= 20 ? "bed" : null;
const anchors = {
  worktop: { x: -3.12, z: 1.5, yaw: 0 }, cabinet: { x: -3.5, z: -1.55, yaw: 0 },
  fireplace: { x: 3.12, z: -1.05, yaw: 0 }, sofa: { x: -2.42, z: -3.75, yaw: 0 },
  rocker: { x: 1.89, z: -3.57, yaw: .36 * 180 / Math.PI }, bed: { x: 2.375, z: 2.625, yaw: 0 }
};
const placement = (layout, key, id, simple) => layout.placements?.[id] ||
  globalThis.BL?.roomPlacement?.defaults?.(layout, key, simple)?.[id] || anchors[id];
const reachable = (p, key, layout, i, simple, anchor) => {
  // Seat 18 and rest 20 share the rust beanbag in the study.
  if (simple && i !== 10 && i !== 17 && i !== 18 && i !== 20) return false;
  if (!present(p) || !insideBedroom(key, p)) return false;
  const f = bedroomFrame(key), y = p.y - f.floor;
  let x = -p.x * f.cos - p.z * f.sin, z = p.x * f.sin - p.z * f.cos - f.radius;
  if (layout.interior) return !!anchor && y <= .35 && Math.hypot(x - anchor.x, z - anchor.z) <= 1.5;
  const id = simple && i === 18 ? "bed" : furniture(i);
  if (id) {
    const point = placement(layout, key, id, simple), a = point.yaw * Math.PI / 180;
    const c = Math.cos(a), s = Math.sin(a), dx = x - point.x, dz = z - point.z;
    x = dx * c - dz * s;
    z = dx * s + dz * c;
  }
  if (i === 21) return Math.abs(y - 1.745) < .13 && Math.abs(x) < .8 && Math.abs(z) < 1.3;
  if (y > .35) return false;
  if (simple && i === 20) return Math.hypot(x - .87, z - 1.16) < .7;
  if (simple && chair(i)) return Math.hypot(x, z - .05) <= 2.3;
  if (i === 20) return Math.hypot(x + 1.225, z) < 1.1;
  if (simple) return Math.hypot(x + .105, z) <= 2.3;
  if (id === "worktop") {
    const writing = layout.furniture === "writing-desk";
    if (layout.furniture === "none" || (i === 16 ? !writing : writing && i < 3)) return false;
    return Math.hypot(x - (i === 16 ? 1.12 : .35), z - (i === 16 ? -.27 : i < 3 ? -.73 : .73)) <= 2.3;
  }
  if ((i === 8 || i === 9) && layout.architecture?.window) {
    const { material, cover } = layout.architecture.window;
    if (material === "wall" || !cover || (i === 9) !== (cover === "blinds")) return false;
  }
  if (i >= 13 && i <= 15 && layout.shelf[i - 13] !== "books") return false;
  const [tx, tz] = positions[i];
  return Math.hypot(tx - x, tz - z) <= 2.3;
};
const positions = {
  6: [.48,-.37], 7: [.48,.37], 8: [-1.52,4.03], 9: [.65,4.03],
  10: [-.25,0], 11: [-.28,.88], 12: [3.12,-3.26],
  13: [.22,-.8], 14: [.22,0], 15: [.22,.8],
  17: [-.49,.07], 18: [.49,.07], 19: [0,0]
};

// Pin the same live publication, grant, layout slot and moderation status
// again in the conditional write. Stage 1 excludes held rooms from its view.
const query = (env, i) => {
  const editor = editing(env);
  const allowed = privacy(env) ? " AND NOT EXISTS (SELECT 1 FROM bedroom_privacy WHERE player_id = b.player_id AND dnd AND suspend)" : "";
  const slot = editor ? "coalesce(json_extract(d.designs, '$.active'), 0)" : "0";
  // Only a chair request needs the published bytes. Renewals pin the same
  // active digest without reading geometry into the island every five seconds.
  const art = (i === -1 || chair(i)) && personalArt(env);
  const path = field => `'$.slots[' || ${slot} || '].${field}'`;
  const selected = art ? ` OR json_extract(d.designs, ${path("base.interior")}) = json_extract(m.layout, '$.interior')` : "";
  return `SELECT b.player_id AS owner, m.layout, o.token, ${slot} AS slot,
    ${art && chair(i) ? `json_extract(d.designs, ${path("art")}) AS art,` : ""}
    a.id = b.player_id OR EXISTS (SELECT 1 FROM bedroom_guests WHERE owner = b.player_id AND guest = a.id${allowed}) AS operate,
    coalesce(s.bits, ${defaults}) AS bits, coalesce(s.version, 0) AS version
    FROM bedroom_owners b JOIN main_room_claims m USING(room_key, player_id)
    JOIN appearance_owners o USING(player_id)
    JOIN players h ON h.id = b.player_id JOIN players a ON a.id = ?1
    ${editor ? "LEFT JOIN bedroom_layouts d ON d.player_id = b.player_id" : ""}
    LEFT JOIN bedroom_interiors s ON s.owner = b.player_id AND s.slot = ${slot}
    WHERE b.room_key = ?2 ${editor ? "AND coalesce(json_extract(d.designs, '$.retained'), 0) = 0" : ""}
      AND (json_extract(m.layout, '$.palette') IS NOT NULL${selected})
      AND a.banned_at IS NULL AND h.banned_at IS NULL AND a.last_login_at > 0
      AND NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id IN (a.id,h.id))
      AND NOT EXISTS (SELECT 1 FROM appearance_quarantine WHERE revision = ?3)`;
};
const read = (env, id, m) => env.DB.prepare(query(env, m.i)).bind(id, m.key, m.revision).first();
const roomRevision = (row, key) => row && revisionOf({ ...row, subject: key, kind: "room" });
const write = (env, p, m, row) => env.DB.prepare(`INSERT INTO bedroom_interiors (owner,slot,bits,version)
  SELECT owner, slot, (bits & ~?4) | ?5, version + 1 FROM (${query(env)})
  WHERE operate AND version = ?6 AND slot = ?7 AND owner = ?8 AND token = ?9 AND layout = ?10
  ON CONFLICT(owner,slot) DO UPDATE SET bits = excluded.bits, version = excluded.version
  RETURNING bits, version`).bind(p.id, m.key, m.revision, 1 << m.i, m.on ? 1 << m.i : 0,
    m.version, m.slot, row.owner, row.token, row.layout).first();

const affected = (id, i) => !id || furniture(i) === id;
export const usingMovedItem = (p, key, items) => {
  const seat = p.interior, pending = p.interiorBusy;
  return seat?.key === key && !expired(seat, Date.now()) && items.includes(furniture(lowerBed(seat) ? 20 : seat.i)) ||
    pending?.key === key && pending.i >= 13 && (items.includes(furniture(pending.i)) || pending.i === 18 && items.includes("bed"));
};
export const occupied = (room, key, id) => {
  if ((!id || id === "bed") && atHome(room, key) !== false) return true;
  for (const p of room.players.values()) {
    const seat = p.interior, pending = p.interiorBusy;
    if (seat?.key === key && !expired(seat, Date.now()) && affected(id, lowerBed(seat) ? 20 : seat.i)) return true;
    if (pending?.key === key && pending.i >= 13 && (affected(id, pending.i) || id === "bed" && pending.i === 18)) return true;
  }
  return false;
};
// Stage 5 calls this inside the island, wrapping its owner-checked D1
// operation. A separate availability RPC followed by a write would race.
export const withLayoutEdit = async (room, key, id, write) => {
  if (!roomKeys.includes(key) || room.interiorEdits?.has(key)) return null;
  const items = Array.isArray(id) ? id : [id];
  if (items.some(item => occupied(room, key, item))) return null;
  room.interiorEdits ||= new Set();
  room.interiorEdits.add(key);
  try { return await write(); }
  finally { room.interiorEdits.delete(key); }
};
const occupancy = (room, key, revision) => {
  const taken = [];
  for (const peer of room.players.values()) {
    const seat = peer.interior;
    if (seat?.key === key && seat.revision === revision) taken.push([seat.i, peer.id]);
  }
  return taken;
};
const publish = (room, key, revision, changes) => {
  const frame = { t: "interior", key, revision, taken: occupancy(room, key, revision), ...changes };
  for (const p of room.players.values()) if (nearby(p, key)) {
    if (admitted(room, p, key)) room.send(p.ws, frame);
    else if (changes?.bits !== undefined) room.send(p.ws, { ...frame, taken: [] });
  }
};
export const leave = (room, p) => {
  if (p.interiorBusy) p.interiorBusy = null;
  const seat = p.interior;
  if (!seat) return;
  p.interior = null;
  if (seat.i >= 20) {
    p.r = 0;
    room.dirty = true;
    room.scheduleFlush();
  }
  if (p.ws.readyState === 1) room.saveAttachment(p);
  publish(room, seat.key, seat.revision);
};
// Preserve only a confirmed study seat on the short server-held record.
// An old page which never checks back in cannot leave a hidden claim behind.
export const hold = (room, p) => {
  p.interiorBusy = null;
  const seat = p.interior, now = Date.now();
  if (!seat?.bagSeat || expired(seat, now)) return leave(room, p);
  seat.until = Math.min(seat.until ?? Infinity, now + 12000);
  seat.reconnecting = true;
};
// The hub stops stepping in a hidden tab. Pause only a live study seat's
// renewal deadline until the page returns. The socket, admission and NPC
// checks still own the seat, and no hidden page can request a new one.
export const presence = (room, p) => {
  const seat = p.interior;
  if (p.visible && p.inHub) {
    if (seat?.until === null) seat.until = Date.now() + USE_MS;
  } else if (!p.visible && seat?.bagSeat && !expired(seat, Date.now())) {
    if (!seat.reconnecting || p.interiorBusy?.i !== -1) p.interiorBusy = null;
    if (!seat.reconnecting) seat.until = null;
  } else leave(room, p);
};
// A renewal can beat the roster refresh when an earlier slot goes away.
// Only the same public revision can carry a claim to the lower slot.
const checkUse = (room, p, row, revision) => {
  const seat = p.interior;
  if (!row || seat.revision !== revision || !admitted(room, p, seat.key) ||
      seat.slot < row.slot || !chair(seat.i) && !row.operate) leave(room, p);
  else if (seat.slot > row.slot) {
    seat.slot = row.slot;
    room.saveAttachment(p);
  }
};
// Use the renewal query for both the sitter and the publication, even on
// wake. Batch the occupied bags only. A sweep can race a new reservation.
export const refreshBags = async (room, hiddenOnly = false) => {
  if (!enabled(room.env)) return;
  const bags = [];
  for (const p of room.players.values()) {
    const seat = p.interior;
    // Admission is deliberately empty between hold and the restored pose.
    // The returning sitter has a bounded deadline and its own fresh read.
    if (seat?.bagSeat && !seat.reconnecting && (!hiddenOnly || seat.until === null)) bags.push({ p, seat });
  }
  if (!bags.length) return;
  const readSeat = room.env.DB.prepare(query(room.env, -1));
  const rows = await room.env.DB.batch(bags.map(({ p, seat }) => readSeat.bind(p.id, seat.key, seat.revision)));
  for (let i = 0; i < bags.length; i++) {
    const { p, seat } = bags[i], row = rows[i].results[0];
    const revision = await roomRevision(row, seat.key);
    if (room.players.get(p.id) === p && p.interior === seat && !seat.reconnecting) checkUse(room, p, row, revision);
  }
};
// Admission can survive a grant change at a public door. Release a book
// or bunk at the roster refresh, before the next renewal or layout edit.
export const refreshAccess = room => {
  if (!enabled(room.env)) return;
  for (const p of room.players.values()) {
    const use = p.interior || p.interiorBusy;
    if (!use || use.i < 13 || chair(use.i)) continue;
    const r = room.bedrooms.rooms.get(use.key);
    if (r && p.bedroom === r && (r.owner === p.id || !(r.dnd && r.suspend) && r.guests.has(p.id))) continue;
    leave(room, p);
    if (nearby(p, use.key)) room.send(p.ws, { t: "interior", key: use.key, refresh: true });
  }
};
// Stage 5 calls after commit, including after evacuation. Deleting a slot
// below the active one renumbers the same furniture under its occupants.
export const refreshLayout = (room, key, activeSlot) => {
  if (activeSlot !== undefined) room.laptop?.renumber(key, activeSlot);
  if (!enabled(room.env)) return;
  const frame = { t: "interior", key, refresh: true };
  for (const p of room.players.values()) {
    if (p.interiorBusy?.key === key) p.interiorBusy = null;
    if (p.interior?.key === key) {
      if (activeSlot === undefined) leave(room, p);
      else {
        p.interior.slot = activeSlot;
        room.saveAttachment(p);
      }
    }
    if (nearby(p, key)) room.send(p.ws, frame);
  }
};
export const pose = (room, p) => {
  const seat = p.interior;
  if (!seat) return;
  if (!admitted(room, p, seat.key) || !nearby(p, seat.key, seat.bagSeat) || Math.hypot(p.x - seat.x, p.z - seat.z) > (seat.i >= 20 ? 2.3 : 2.4))
    leave(room, p);
  else if (p.r && p.r[0] !== seat.rest) p.r = 0;
};

export const command = async (room, p, m) => {
  if (!enabled(room.env) || room.players.get(p.id) !== p) return;
  if (m.npc) {
    if ((room.hq ? room.bedReporter !== p || room.bedRevision !== m.beds : room.hostId !== p.id) || !p.visible || !p.inHub || p.held) return;
    // Only the elected page can report the roster's occupied home beds.
    // It cannot grant a player a place or evict anyone from an upper bunk.
    const previous = p.homeBeds;
    p.homeBeds = m.npc;
    if (room.hq) p.homeBedsAt = Date.now();
    // Puppets on other pages don't own a local bed reservation. Send only
    // the changed room's lower-bunk availability, including when it frees up.
    for (let j = 0; j < lower.length; j++) {
      const home = m.npc.includes(lower[j]);
      if ((!room.hq || previous) && home === !!previous?.includes(lower[j])) continue;
      const key = roomKeys[j];
      for (const peer of room.players.values()) if (admitted(room, peer, key) && nearby(peer, key))
        room.send(peer.ws, { t: "interior", key, home });
    }
    for (const peer of room.players.values()) {
      const seat = peer.interior;
      if (lowerBed(seat) && m.npc.includes(bedId(seat.key))) leave(room, peer);
    }
    return;
  }
  if (m.i === -2) {
    if (p.interiorBusy?.key === m.key) p.interiorBusy = null;
    if (p.interior?.key === m.key) leave(room, p);
    return;
  }
  // The source tab can still be in front on resume. Allow only a read
  // of that player's existing bag, never a new action from a hidden tab.
  const renewal = m.i === -1 && m.on && p.interior?.bagSeat && p.interior.key === m.key &&
    p.interior.revision === m.revision && p.interior.reconnecting;
  const live = () => room.players.get(p.id) === p && nearby(p, m.key, renewal) && p.interiorBusy === m;
  if (p.interiorBusy || !nearby(p, m.key, renewal) || room.interiorEdits?.has(m.key) && m.i >= 0) return;
  for (const peer of room.players.values()) if (expired(peer.interior, Date.now())) leave(room, peer);
  const reply = fields => room.send(p.ws, { t: "interior", key: m.key, revision: m.revision, seq: m.seq, ...fields });
  p.interiorBusy = m;
  try {
    const row = await read(room.env, p.id, m);
    const revision = await roomRevision(row, m.key);
    const i = m.i, layout = i >= 0 && row && JSON.parse(row.layout);
    let anchor = null;
    if (layout?.interior && revision === m.revision && row.slot === m.slot && admitted(room, p, m.key) &&
        row.art && await globalThis.BL.roomData.digest(row.art) === layout.interior) {
      // Publication already validated this exact document. A client supplies
      // just the chair number, never coordinates or a furniture definition.
      const seat = globalThis.BL.roomData.chairs(JSON.parse(row.art))[i - 16];
      if (seat) anchor = { x: seat.at[0], z: seat.at[2] };
    }
    if (!live()) return;
    const seat = p.interior;
    if (seat?.key === m.key) {
      // A normal read (including an older page's) means the page never
      // kept this seat. A grant could have been lost along with the socket.
      if (expired(seat, Date.now()) || seat.reconnecting && !renewal) leave(room, p);
      else checkUse(room, p, row, revision);
    }
    if (revision !== m.revision) return reply({ denied: true });
    if (p.interior?.key === m.key) {
      seat.reconnecting = false;
      seat.until = p.visible ? Date.now() + USE_MS : null;
      room.saveAttachment(p);
    }
    const laptop = i >= 0 && pilot(room.env, row.owner);
    const bag = i >= 0 && globalThis.BL.roomPlacement.simpleStudy(layout, laptop);
    if (bag) layout.placements = globalThis.BL.roomPlacement.studyPlacements(layout, layout.placements, m.key);
    const granted = (!bag || i !== 20 || p.id === row.owner) && i >= 0 && !room.interiorEdits?.has(m.key) && admitted(room, p, m.key) && !p.interior && row.slot === m.slot && (row.operate || chair(i)) &&
      reachable(p, m.key, layout, i, bag, anchor);
    let ok = false;
    if (granted && i < 13) {
      const result = await write(room.env, p, m, row);
      if (result) {
        // A departure cancels the reply, not a committed change. A layout
        // refresh can also cancel the request, even on a same-revision restore.
        if (!live()) {
          const current = await read(room.env, row.owner, m);
          if (current?.owner !== row.owner || current.token !== row.token || current.layout !== row.layout ||
            current.slot !== row.slot || current.version !== result.version || current.bits !== result.bits) return;
        }
        Object.assign(row, result);
        publish(room, m.key, revision, { ...result, slot: row.slot, cue: i });
        ok = true;
      }
      if (!live()) return;
    } else if (granted) {
      const rest = i === 21 ? upperId(m.key) : i === 20 ? bedId(m.key) : 0;
      const rust = bag && i === 18;
      const shared = bag && (i === 20 || rust);
      const reserved = (i === 20 || rust) && atHome(room, m.key) !== false;
      if (!reserved && !occupancy(room, m.key, revision).some(([index]) => index === i || shared && (index === 18 || index === 20))) {
        // No await between the vacancy check and this socket's reservation.
        const f = bedroomFrame(m.key);
        // Both beanbags settle the player behind the interaction point.
        // Pin the reservation to the furniture, not the approach position.
        if (rest || rust) anchor = placement(layout, m.key, "bed", bag);
        else if (bag && i === 17) anchor = placement(layout, m.key, "sofa", true);
        const x = anchor ? -anchor.x * f.cos + (f.radius + anchor.z) * f.sin : p.x;
        const z = anchor ? -anchor.x * f.sin - (f.radius + anchor.z) * f.cos : p.z;
        p.interior = { key: m.key, revision, slot: row.slot, i, rest, x, z, until: Date.now() + USE_MS };
        if (bag && chair(i)) p.interior.bagSeat = true;
        // A host can rest as a guest elsewhere. Revoke the watched study,
        // including a start still awaiting publication.
        if (rest) room.laptop?.stop(p);
        room.saveAttachment(p);
        publish(room, m.key, revision, { cue: i });
        ok = true;
      }
    }
    if (room.players.get(p.id) === p && nearby(p, m.key, renewal)) {
      const inside = admitted(room, p, m.key);
      reply({ ok, operate: inside && !!row.operate, bits: row.bits, version: row.version, slot: row.slot,
        home: inside && atHome(room, m.key), taken: inside ? occupancy(room, m.key, revision) : [] });
    }
  } catch {
    if (live()) reply({ denied: true });
  } finally { if (p.interiorBusy === m) p.interiorBusy = null; }
};
