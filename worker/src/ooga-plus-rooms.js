// A saved edition follows a still-linked art file. Publish a checked copy in
// that file's existing slot so older readers, seats and rollback all agree.
// Keep the linked edition underneath it until the owner switches again.
import { personalArt } from "./bedroom-features.js";
import { revisionOf } from "./appearance-revisions.js";
import { createOogaPlusAccess } from "./ooga-plus-access.js";
import { designConfig, readCopy, sourceKey } from "./ooga-design-storage.js";
import { sha256Hex } from "./crypto.js";
import "../../src/js/math.js";
import "../../src/js/room-data.js";

export const roomPilot = env => env?.OOGA_PLUS_ROOMS === "1" && personalArt(env) && !!designConfig(env);

export const unpin = slot => {
  if (!slot?.latest) return;
  Object.assign(slot, slot.latest);
  delete slot.latest;
  delete slot.pinned;
};

const version = `SELECT a.version, d.stamp FROM appearance_decisions d
  LEFT JOIN ooga_libraries a ON a.player_id = ?1 WHERE d.id = 1`;
export const roomGuard = ` AND EXISTS (SELECT 1 FROM (${version}) WHERE version IS ?11 AND stamp = ?12)`;

const revision = (row, base) => revisionOf({ kind: "room", subject: row.room_key, token: row.token,
  layout: JSON.stringify({ ...base, room: row.room_key }) });
const held = (db, key) => db.prepare("SELECT 1 FROM appearance_quarantine WHERE revision = ?").bind(key).first();

// Check a saved primary even for a descriptor or another selection so an
// unusable copy cannot displace a linked file. Never send art on a list read.
export const roomChoices = async (env, row, art, selecting, report = false) => {
  const db = env.DB, owner = row.player_id, library = row.library;
  const receipt = await db.prepare(version).bind(owner).first();
  const { results } = await db.prepare(`SELECT id, source, digest, name, bytes, revision, chosen
    FROM ooga_designs WHERE player_id = ? AND repo_id = ? AND kind = 'rooms'
    ORDER BY chosen DESC, id`).bind(owner, row.repo_id).all();
  const slots = library.slots.map(slot => {
    const linked = { ...slot };
    unpin(linked);
    return linked;
  });
  const state = { slots, active: library.active, stored: receipt.version, slotCount: slots.length,
    version: (row.version || row.revision) + "." + (receipt.version || "-") };
  const custom = [], saved = [];
  let primary = -1;
  for (let index = 0; index < state.slotCount; index++) {
    const slot = slots[index], shown = library.slots[index];
    if (slot.repository !== "" && !slot.base.builtIn) custom.push(index);
    if (!slot.art) {
      // A preset's catalog key follows its repository name, not a private
      // rename. The published base already has the permanent door removed.
      if (slot.repository && !slot.pending && !library.retained) {
        const preset = results.find(item => item.chosen && item.source === "preset/" + slot.repository);
        if (preset && preset.digest === await sha256Hex(JSON.stringify(slot.base)) &&
            !await held(db, preset.revision) && !await held(db, await revision(row, slot.base))) primary = index;
      }
      continue;
    }
    const source = "art/" + (slot.file || "room-data.json");
    const key = await revision(row, slot.base);
    const blocked = await held(db, key);
    const copies = results.filter(item => item.source === source);
    const match = copies.find(item => item.digest === slot.base.interior);
    if (!blocked && !library.retained) {
      if (match?.chosen && !await held(db, match.revision)) primary = index;
      if (match) slot.savedId = match.id;
      else slot.receipt = await sourceKey(row.repo_id, "rooms", source, slot.name, slot.base.interior, key);
    }
    if (!art || blocked) delete slot.art;
    if (library.retained) continue;
    // Removing a private copy leaves an already published edition intact.
    // It ceases to be a choice as soon as the owner switches away.
    if (shown.pinned && !copies.some(item => item.digest === shown.base.interior))
      copies.unshift({ ...shown.pinned, published: true, digest: shown.base.interior, name: slot.name });
    for (const item of copies) {
      if (item.digest === slot.base.interior) continue;
      const current = shown.pinned && shown.base.interior === item.digest;
      const base = { ...slot.base, interior: item.digest };
      const copy = { name: item.name + " · " + item.digest.slice(0, 6), base, placements: {}, linked: index };
      if (!item.published) copy.savedId = item.id;
      if (current) state.active = slots.length;
      saved.push(slots.length);
      const requested = art && (selecting === undefined || selecting === slots.length);
      if ((requested || item.chosen) && !blocked &&
          !await held(db, item.revision) && !await held(db, await revision(row, base))) {
        const text = current && item.published ? shown.art : await readCopy(db, owner, item);
        if (text && await globalThis.BL.roomData.digest(text) === item.digest) {
          try {
            globalThis.BL.roomData.publication(text);
            if (item.chosen) primary = slots.length;
            if (requested) copy.art = text;
          } catch { /* An older edition may no longer fit. */ }
        }
      }
      slots.push(copy);
    }
  }
  // Preserve the active choice and primary first. Fill remaining places
  // with linked files before extra versions of the same file.
  custom.push(...saved);
  for (const preferred of [primary, library.retained ? -1 : state.active]) {
    const place = custom.indexOf(preferred);
    if (place > 0) custom.unshift(...custom.splice(place, 1));
  }
  // A return to the underlying file is a recovery action, not another
  // slot. Read the same order for the rehearsal before allowing recovery.
  if (report) return { slots, custom, version: state.version };
  const access = createOogaPlusAccess({ version: 1, enabled: ["library.rooms"], team: env.DESIGN_LIBRARY.team });
  const decision = await access(env, owner, "library.rooms", { ownerId: owner, eligible: true });
  const limit = decision.state === "allow" ? decision.limit : 0;
  for (const index of custom.slice(limit)) slots[index].locked = true;
  // A room created without Home must still have a way out after coverage
  // lapses. Revert only the edition already occupying this physical slot.
  const linked = slots[state.active]?.linked;
  if (limit && linked !== undefined) delete slots[linked].locked;
  row.guard = [receipt.version, receipt.stamp];
  return state;
};

export const activate = async (row, state, index) => {
  const choice = state.slots[index];
  if (!choice || choice.locked || choice.base.interior && !choice.art) return false;
  if (choice.art && choice.linked === undefined) {
    if (await globalThis.BL.roomData.digest(choice.art) !== choice.base.interior) return false;
    // Publication checks every standard shell, including the shortest B1
    // entrance, seating and the pet cushion. No owner-provided dimensions.
    try { globalThis.BL.roomData.publication(choice.art); } catch { return false; }
  }
  const { slots, active } = row.library;
  unpin(slots[active]);
  if (choice.linked !== undefined) {
    if (!choice.savedId) return false;
    const target = slots[choice.linked];
    target.latest = { base: target.base, art: target.art };
    target.pinned = { id: choice.savedId, revision: await revision(row, choice.base) };
    target.base = choice.base;
    target.art = choice.art;
  }
  return true;
};
