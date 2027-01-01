// Read-only transition report. The private library can collect the verified
// sources from the same reads. No synchronization, fit repair or writes.
import CAST from "./characters.gen.json" with { type: "json" };
import { outfitPilot, transitionPilot, visibleFile, visibleRevisions } from "./appearance-revisions.js";
import { editing, personalArt } from "./bedroom-features.js";
import { ART_FILES, originalBuild, ownerLayouts } from "./bedroom-layouts.js";
import { sha256Hex } from "./crypto.js";
import { equipmentRecord } from "./equipment-model.js";
import { equipmentWardrobe } from "./equipment-wardrobe.js";
import { readBody } from "./http.js";
import { CHARACTERS_PER_REPO } from "./ooga-manifest.js";
import { parseOutfits } from "./repository-outfits.js";
import "../../src/js/math.js";
import "../../src/js/character-baked.js";

// Only the visible, validated bake knows whether there is an original
// companion. A saved size or a choice of "original" proves nothing.
const verifiedModel = async (env, { subject, digest }, login) => {
  const file = await visibleFile(env.DB, digest);
  const row = await file?.first();
  if (!row) return null;
  const bytes = new Uint8Array(row.data);
  const stored = bytes.length ? new Blob([bytes]).stream() :
    (await env.CHARACTERS?.get("published/" + digest + ".json.gz"))?.body;
  if (!stored) return null;
  const baked = globalThis.BL.characterBaked;
  let data, text;
  try {
    const stream = stored.pipeThrough(new DecompressionStream("gzip"));
    text = await readBody(new Response(stream), baked.LIMITS.bytes);
    if (!text || await sha256Hex(text) !== digest) return null;
    data = JSON.parse(text);
  } catch { return null; }
  if (baked.validate(data) || !baked.allowedRevision(data, digest)) return null;
  const { handle, github } = data.character;
  const author = (github || handle).toLowerCase();
  if (handle !== subject || author !== login) {
    const former = globalThis.BL.contributorIdentities.formerOf(login);
    if (handle !== former || subject.toLowerCase() !== login || author !== login && author !== former.toLowerCase()) return null;
  }
  return { text, original: Number.isInteger(data.parts.dog) };
};

const companions = (body, original, book, worn) => {
  const choice = book ? equipmentWardrobe.repositoryPet(book) : worn;
  const active = choice?.item === "none" ? null : choice?.species || "original";
  const pets = [];
  if (original) pets.push({ id: body + "/original", source: "embedded", key: "original" });
  for (const key of Object.keys(equipmentWardrobe.PET_SPECIES))
    pets.push({ id: "shared/" + key, source: "shared", key });
  for (const pet of pets)
    pet.size = pet.key === active ? choice?.size || 100 : book?.sizes[pet.key] || 100;
  return { pets, activePet: pets.find(p => p.key === active)?.id ?? null,
    controlledBy: book ? "repository" : "account", original };
};

// Keep Home and protected builds outside the custom count. An owner can
// rename any slot. Only the repository key survives a rename in My Room.
const roomInventory = (library, id) => {
  const rooms = [];
  let copy = 0, selected = null;
  for (const [index, slot] of (library?.slots || []).entries()) {
    const original = slot.base.builtIn;
    const source = original ? "protected" : slot.repository === "" ? "home" : slot.linked !== undefined ? "saved" :
      slot.base.interior ? "art" : slot.repository ? "preset" : "private";
    const key = source === "art" ? slot.file || ART_FILES[0] : source === "private" ? ++copy :
      source === "saved" ? slot.linked + "/" + slot.base.interior : original || slot.repository;
    const room = { id: key ? source + "/" + key : source, source, name: slot.name };
    if (slot.base.interior && !slot.art) room.unavailable = true;
    rooms.push(room);
    if (!library.retained && index === library.active) selected = room.id;
  }
  const original = originalBuild(id);
  if (original && !rooms.some(r => r.source === "protected"))
    rooms.push({ id: "protected/" + original.kind, source: "protected", name: library?.originalName || original.name, unavailable: true });
  return { rooms, selected, retained: !!library?.retained };
};

// A saved outfit has no primary pointer. Two named copies of the same
// validated choices are still two presets, even when both match the look.
const wardrobe = async (text, inputs, skipRetired) => {
  if (!text) return [];
  const copies = new Map(), outfits = [];
  const checked = parseOutfits('{"format":1,"outfits":' + text + '}', { skipRetired });
  for (const { name, ...look } of checked) {
    const key = await sha256Hex(JSON.stringify(look)), n = (copies.get(key) || 0) + 1;
    copies.set(key, n);
    const id = "outfit/" + key + "/" + n;
    outfits.push({ id, name, source: "repository" });
    if (inputs) inputs.set(id, { name, ...look });
  }
  return outfits;
};

export const creationInventory = async (env, session, cast = CAST, inputs = null) => {
  if (!session?.character || env.CHARACTER_REPOS !== "1") return null;
  const { player: { id, login }, character } = session, db = env.DB;
  const owner = await db.prepare(`SELECT r.repo_id, r.outfits, m.repo_id AS claim, json_extract(m.layout, '$.builtIn') AS displayed
    FROM players p LEFT JOIN character_repos r ON r.player_id = p.id
    LEFT JOIN main_room_claims m ON m.player_id = p.id
    WHERE p.id = ?1 AND p.login = ?2 AND p.banned_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id = ?1)`).bind(id, login).first();
  if (!owner) return null;
  const handle = character.handle.toLowerCase();
  const pinned = globalThis.BL.accountIdentities.accountForId(id);
  const account = pinned?.handle.toLowerCase() || login.toLowerCase();
  if (!pinned && globalThis.BL.accountIdentities.accountForHandle(account)) return null;
  const owned = cast.filter(row => (row.github_login || row.handle).toLowerCase() === account);
  if (owned.length > CHARACTERS_PER_REPO) throw new Error("Incomplete cast inventory");
  const handles = new Map(owned.map(row => [row.handle.toLowerCase(), row]));
  if (!handles.has(handle)) {
    if (owned.length || handle !== account) return null;
    handles.set(handle, { handle: character.handle });
  }
  const { results } = await db.prepare(`SELECT 'character' AS kind, c.handle AS subject,
    c.digest, c.movements, c.pets, o.token FROM character_published c
    JOIN appearance_owners o USING(player_id) JOIN character_repos r USING(player_id)
    WHERE c.player_id = ? AND r.repo_id = ? ORDER BY c.handle LIMIT ?`)
    .bind(id, owner.repo_id, CHARACTERS_PER_REPO + 1).all();
  if (results.length > CHARACTERS_PER_REPO) throw new Error("Incomplete creation inventory");
  const visible = await visibleRevisions(db, results);
  const equipment = equipmentRecord(await db.prepare(`SELECT item, version, size, revision, declined, wardrobe, pet_trip
    FROM player_equipment WHERE player_id = ?`).bind(id).first());
  const bodies = [];
  for (const [key, row] of handles) {
    const current = visible.find(r => r.subject.toLowerCase() === key && r.digest);
    const source = current ? "repository" : row.custom_character ? "cast" : "default";
    const body = key === handle ? "primary" : "cast/" + key;
    const model = current && await verifiedModel(env, current, account);
    if (inputs && model) inputs.set(body, { text: model.text, revision: current.revision });
    const original = current ? model?.original ?? null :
      source === "cast" ? row.originalPet ?? null : false;
    bodies.push({ id: body, handle: row.handle, source, digest: current?.digest,
      ...companions(body, original, current?.pets && JSON.parse(current.pets), equipment.wardrobe?.pet) });
  }
  const library = editing(env) && owner.claim != null ?
    await ownerLayouts(db, id, personalArt(env), env, !!inputs) : null;
  // Studio lists the owner's wardrobe independently of whether their
  // published body can be displayed. A held model must not erase presets.
  const outfits = results.some(r => handles.has(r.subject.toLowerCase()))
    ? await wardrobe(owner.outfits, inputs, inputs && (outfitPilot(env) || transitionPilot(env))) : [];
  const { rooms, selected, retained } = roomInventory(library, id);
  if (inputs && library && !retained && owner.claim === owner.repo_id) {
    for (const [i, slot] of library.slots.entries()) {
      if (slot.repository && !slot.pending && !rooms[i].unavailable)
        inputs.set(rooms[i].id, { slot, room: library.room });
    }
  }
  // After a relink no private slot is selected, but a protected build
  // can still be displayed on the permanent claim.
  const room = retained && owner.displayed ? "protected/" + owner.displayed : selected;
  return { owner: id, repository: owner.repo_id, bodies, rooms, outfits, retained,
    current: { body: "primary", room, selection: equipment.selection, size: equipment.size, wardrobe: equipment.wardrobe } };
};

// Count only identifiable custom sources. An unresolved model is never
// evidence that a player has no original pet. No names or IDs leave here.
export const creationCounts = ({ bodies, rooms, outfits }) => ({
  oogas: bodies.filter(b => b.source === "repository").length,
  pets: bodies.filter(b => b.source === "repository" && b.original).length,
  unresolved: bodies.filter(b => b.original === null).length,
  rooms: rooms.filter(r => r.source !== "home" && r.source !== "protected").length,
  outfits: outfits.length
});
