// Binding-only commits run on the island. The privacy controller owns the
// admitted set and the safe return to the hall. Never trust a client list.
import { changeRoom, insideBedroom } from "./main-room.js";
import { editing, editLayout } from "./bedroom-layouts.js";
import { personalArt, refreshOtherDoors } from "./bedroom-features.js";
import { pilot } from "./bedroom-laptop.js";
import * as protocol from "./protocol.js";

const { interiors } = protocol;
const occupied = (room, key, item) => {
  if (interiors?.occupied(room, key, item)) return true;
  // A seat decision started before the input gate may still be awaiting D1.
  for (const p of room.players.values())
    if (p.interiorBusy?.key === key && item === "worktop" && p.interiorBusy.i === 16) return true;
  return false;
};
const admitted = (room, p, key) => p && p.body && p.inHub && !p.held && p.visible &&
  insideBedroom(key, p) && room.bedrooms?.rooms.get(key)?.owner === p.id && room.bedrooms.occupants(key).includes(p.id);

const intersects = (r, p, parts) => {
  const x = -p.x * r.cos - p.z * r.sin;
  const z = p.x * r.sin - p.z * r.cos - r.radius;
  return parts.some(b => !b.access && globalThis.BL.roomPlacement.covers(b, x, z, 0.38));
};
const clear = (room, key, ids) => {
  for (const p of room.players.values()) {
    if (ids && !ids.includes(p.id)) continue;
    if (p.interior?.key === key || p.interiorBusy?.key === key) interiors?.leave(room, p);
  }
  room.bedrooms?.evacuate(key, ids);
};
const changed = (room, key) => {
  // Announce a committed change, never the editor's draft or slot names.
  for (const id of room.bedrooms?.occupants(key) || [])
    room.send(room.players.get(id).ws, { t: "bedroom-changed", key });
  room.feeds?.delete("rooms");
  room.feeds?.delete("rooms-v2");
};
// A different design can have identical public decor. Refresh its circuits
// and mechanisms even after evacuation has emptied the admitted set.
const replaced = (room, key) => {
  room.refreshBedroomLighting?.(key, true);
  interiors?.refreshLayout?.(room, key);
  changed(room, key);
};

// A successful edit carries only its public effect across the rollback.
// Resolve each Room's affected players under its own gate, never by sending
// the owner's slots or either Room's admitted set across the boundary.
export const applyEdit = async (room, effect) => {
  const { replacedKeys, key, parts, items, slot } = effect;
  const gates = room.bedrooms;
  if (replacedKeys) {
    for (const key of replacedKeys) {
      room.laptop?.close(key);
      clear(room, key);
    }
    await gates?.refresh();
    for (const key of replacedKeys) replaced(room, key);
    return;
  }
  if (parts) room.laptop?.close(key);
  if (parts && gates) {
    const r = gates.rooms.get(key);
    if (r) {
      const affected = gates.occupants(key).filter(id => {
        const p = room.players.get(id);
        return intersects(r, p, parts) || interiors?.usingMovedItem(p, key, items);
      });
      if (affected.length) clear(room, key, affected);
    }
    // A refresh releases seats on the old revision. Move the affected
    // sitters first, then pin the next share to the committed layout.
    if (room.laptop) await gates.refresh();
  }
  // Even deleting an inactive slot changes the circuit's version.
  room.refreshBedroomLighting?.(key, false);
  if (slot !== undefined) interiors?.refreshLayout?.(room, key, slot);
  if (parts) {
    // Even moving the rug can change the public revision. A hidden sitter
    // (or one who hides before the next renewal) won't discover that change.
    for (const p of room.players.values())
      if (p.interior?.key === key && p.interior.bagSeat) interiors.leave(room, p);
    changed(room, key);
  }
};

export const commitAndRefresh = async (room, id, body) => {
  const effect = {};
  const result = await room.ctx.blockConcurrencyWhile(() => commit(room, id, body, effect));
  if (result) await refreshOtherDoors(room, effect);
  return result;
};

// The input gate covers the occupancy decision, conditional D1 commit,
// relocation and admission refresh. A losing write never expels anyone.
export const commit = async (room, id, body, effect = {}) => {
  if (!editing(room.env)) return null;
  const { action, item, room: key, source, operation } = body;
  const gates = room.bedrooms;
  // The standalone loopback editor has no privacy or relocation service.
  // It can save in isolation, never while another player could be affected.
  if (!gates && room.players.size > (room.players.has(id) ? 1 : 0)) return null;
  if (action === "move" || action === "accept") {
    // Already inside the island input gate. Stage 1's external caller
    // refreshes by RPC, but waiting on ourselves would stall this transfer.
    if (!await changeRoom(room.env, id, body, false)) return null;
    effect.replacedKeys = [source, key];
    await applyEdit(room, effect);
    return true;
  }
  if (action !== "layout") return null;
  const placing = operation === "place" || operation === "resolve" || operation === "arrange";
  const items = operation === "arrange" ? Object.keys(body.changes || {}) : [item];
  if (placing) {
    const p = room.players.get(id);
    if (gates && !admitted(room, p, key) || !items.length) return null;
    for (const id of items) if (typeof id !== "string" || !Object.hasOwn(globalThis.BL.roomPlacement.home, id) ||
        occupied(room, key, id)) return null;
  }
  const laptop = pilot(room.env, id);
  const write = () => editLayout(room.env.DB, id, { ...body, action: operation }, laptop, personalArt(room.env), room.env);
  const state = placing && interiors ? await interiors.withLayoutEdit(room, key, items, write) : await write();
  if (!state) return null;
  // An earlier edition shares its file's physical circuit and seat index.
  const active = state.slots[state.active].linked ?? state.active;
  const live = !state.retained && active === body.index;
  const replacing = operation === "select" || operation === "restore" || operation === "resolve" && live;
  effect.key = key;
  if (replacing) effect.replacedKeys = [key];
  else if (placing && gates && live) {
    const slot = state.slots[state.active];
    const { footprint, defaults, simpleStudy, studyPlacements } = globalThis.BL.roomPlacement;
    const simple = simpleStudy(slot.base, laptop);
    const placed = simple ? studyPlacements(slot.base, slot.placements, key) : slot.placements;
    const parts = [], initial = defaults(slot.base, key, simple);
    for (const id of items) if (id !== "rug")
      parts.push(...footprint(id, placed[id] || initial[id], slot.base, simple));
    effect.parts = parts;
    effect.items = items;
  } else if (operation === "delete" && body.index <= active) effect.slot = active;
  await applyEdit(room, effect);
  return state;
};
