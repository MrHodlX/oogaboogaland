// Fit one body and optionally an independent Original for the same
// primary handle. Keep the published bake separate from both sources.
import { revisionOf } from "./appearance-revisions.js";
import { createOogaPlusAccess } from "./ooga-plus-access.js";
import { readCopy } from "./ooga-design-storage.js";
import { validModel } from "./ooga-design-sources.js";
import { equipmentFitSize, equipmentRecord } from "./equipment-model.js";
import { equipmentWardrobe } from "./equipment-wardrobe.js";
import { sha256Hex } from "./crypto.js";
import { withCompanion } from "./ooga-plus-pets.js";

const pack = async text => new Uint8Array(await new Response(new Blob([text]).stream()
  .pipeThrough(new CompressionStream("gzip"))).arrayBuffer());

const held = async (db, row, digest) => {
  const revision = await revisionOf({ ...row, kind: "character", subject: row.handle, digest });
  return db.prepare("SELECT 1 FROM appearance_quarantine WHERE revision = ?").bind(revision).first();
};

const slot = async (env, owner, catalog, items, row, source, active, receipt, equipment) => {
  const saved = items.filter(item => item.kind === source.kind && item.repo_id === catalog.repository &&
    item.source === source.source && item.name === source.name);
  const same = saved.find(item => item.digest === source.digest);
  const choices = [{ ...source, id: null, label: same?.label, chosen: same?.chosen },
    ...saved.filter(item => item !== same)];
  const action = "library." + source.kind;
  const access = createOogaPlusAccess({ version: 1, enabled: [action], team: env.DESIGN_LIBRARY.team });
  const decision = await access(env, owner, action, { ownerId: owner, eligible: true });
  const limit = decision.state === "allow" ? decision.limit : 0;
  const list = [];
  for (const choice of choices) {
    const blocked = choice.blocked || await held(env.DB, row, choice.digest);
    list.push({ id: choice.id, label: choice.label || choice.digest.slice(0, 8), active: choice.digest === active,
      available: !blocked });
  }
  // The active choice and linked file each count once. An expired
  // owner can always return to the linked file.
  const order = new Set([active, source.digest]);
  for (const [i, choice] of choices.entries()) if (choice.chosen && list[i].available) order.add(choice.digest);
  for (const [i, choice] of choices.entries()) if (list[i].available) order.add(choice.digest);
  const ranked = [...order], allowed = ranked.slice(0, limit);
  for (const [i, choice] of choices.entries())
    if (!limit || i && !allowed.includes(choice.digest)) list[i].available = false;
  const menu = { receipt, source: same ? null : source.key, revision: equipment.revision, list };
  return { choices, menu, allowed: limit > 0, order: ranked, limit };
};

export const bodyChoices = async (env, player, catalog, items) => {
  const db = env.DB, owner = player.id, pets = env.OOGA_PLUS_PETS === "1";
  const source = catalog.sources.find(row => row.kind === "oogas" && row.source === "primary");
  if (!source) return null;
  const row = await db.prepare(`SELECT p.digest, p.handle, p.movements, p.pets, o.token, w.digest AS worn
    ${pets ? ", w.model_digest, w.pet_digest" : ""}
    FROM character_published p JOIN appearance_owners o USING(player_id)
    LEFT JOIN ooga_body_worn w ON w.player_id = p.player_id AND w.handle = p.handle
    WHERE p.player_id = ? AND p.handle = ?`).bind(owner, source.name).first();
  // Never promote a moderation fallback to a new publication.
  if (!row || row.digest !== source.digest) return null;
  const equipment = equipmentRecord(await db.prepare(`SELECT item, version, size, revision, declined, wardrobe, pet_trip
    FROM player_equipment WHERE player_id = ?`).bind(owner).first());
  const receipt = await sha256Hex(JSON.stringify([source.key, row.worn, equipment.revision, pets, row.model_digest, row.pet_digest]));
  const choices = (file, digest) => slot(env, owner, catalog, items, row, file, digest || source.digest, receipt, equipment);
  const bodies = await choices(source, row.model_digest || row.worn);
  const original = pets && catalog.sources.find(c => c.kind === "pets" && c.source === "primary/original");
  const companions = original && await choices(original, row.pet_digest);
  // A held combination or deleted component need not be reconstructible.
  // Preserve a direct route back to the verified, unmodified linked file.
  if (pets && row.worn && bodies.allowed && (!companions || companions.allowed)) {
    const blocked = !row.model_digest || await held(db, row, row.worn);
    if (blocked || [bodies, companions].some(s => s && !s.menu.list.some(c => c.active && c.available))) {
      for (const s of [bodies, companions]) if (s) for (const c of s.menu.list) c.available = false;
    }
    if (!bodies.menu.list[0].available || row.pet_digest && row.pet_digest !== source.digest)
      bodies.menu.list.push({ id: null, reset: true, label: "Restore Ooga and pet", active: false, available: true });
  }
  return { source, bodies, companions, row, equipment };
};

const read = async (env, player, slot, id) => {
  const index = slot.choices.findIndex(c => c.id === id);
  if (!slot.menu.list[index]?.available) return null;
  const item = slot.choices[index];
  const text = item.id ? await readCopy(env.DB, player.id, item) : item.text;
  const data = text && validModel(env, player, item, text);
  return data ? { data, text, digest: item.digest } : null;
};

const compatible = (data, base) => {
  const a = data.character, b = base.character;
  return ["handle", "github", "display", "joined", "lastCommit"].every(key => a[key] === b[key]) &&
    data.build.height === base.build.height && data.build.slim === base.build.slim && a.look.power === b.look.power;
};

export const tryBody = async (env, player, state, op) => {
  if (!state || state.bodies.menu.receipt !== op.receipt) return null;
  const { bodies, companions, row, source, equipment } = state;
  const pets = env.OOGA_PLUS_PETS === "1", selectingPet = op.action === "tryPet" || op.action === "wearPet";
  if (selectingPet && !companions || equipmentFitSize(row.handle, equipment.selection, equipment.size) !== equipment.size) return null;
  const base = validModel(env, player, source, source.text);
  if (!base) return null;
  if (op.reset) {
    if (!bodies.menu.list.some(c => c.reset) || await held(env.DB, row, source.digest)) return null;
    return { data: base, text: source.text, digest: source.digest };
  }
  const active = slot => slot.menu.list.find(c => c.active)?.id;
  const model = await read(env, player, bodies, selectingPet ? active(bodies) : op.id);
  if (!model || !compatible(model.data, base)) return null;
  const pet = row.pets ? equipmentWardrobe.repositoryPet(JSON.parse(row.pets)) : equipment.wardrobe?.pet;
  if ((pet?.item === "custom" && !pet.species || !pet && Number.isInteger(base.parts.dog)) && !Number.isInteger(model.data.parts.dog)) return null;
  if (!pets) return model;
  // A body cannot introduce its own extra Original, even when hidden
  // under a shared species or No pet. Require matching companion slots.
  if (!!companions !== Number.isInteger(model.data.parts.dog)) return null;
  const donor = companions && await read(env, player, companions, selectingPet ? op.id : active(companions));
  if (companions && (!donor || !compatible(donor.data, base))) return null;
  const parts = { model: model.digest, companion: donor?.digest || null };
  if (!donor || model.digest === donor.digest) return { ...model, ...parts };
  const data = withCompanion(model.data, donor.data);
  if (!data) return null;
  const text = JSON.stringify(data), digest = await sha256Hex(text);
  if (!validModel(env, player, { ...source, digest }, text) || await held(env.DB, row, digest)) return null;
  return { data, text, digest, ...parts };
};

// The same version receipt guards history, removal and insertion. Capture
// bucket-backed originals too, so a moderator can restore a reported look.
export const bodyWrites = async (state, target) => {
  const { source, row } = state;
  if (target.digest === (row.worn || source.digest)) return null;
  const original = row.worn ? null : await pack(source.text);
  const packed = target.digest === source.digest ? null : await pack(target.text);
  if (original?.length > 1900000 || packed?.length > 1900000) return null;
  return (db, owner, version, won) => {
    const writes = [
      db.prepare(`INSERT OR REPLACE INTO appearance_previous(kind, subject, player_id, digest, body, movements, pets, data, expires)
        SELECT 'character', handle, player_id, digest, body, movements, pets, COALESCE(?4,data), unixepoch() + 604800
        FROM ooga_appearances WHERE player_id = ?1 AND handle = ?3 AND ${won}`).bind(owner, version, row.handle, original),
      db.prepare(`DELETE FROM ooga_body_worn WHERE player_id = ?1 AND ${won}`).bind(owner, version),
      db.prepare(`UPDATE character_repos SET publish_count = CASE WHEN publish_day = unixepoch() / 86400
        THEN publish_count + 1 ELSE 1 END, publish_day = unixepoch() / 86400
        WHERE player_id = ?1 AND ${won}`).bind(owner, version)
    ];
    if (packed && target.model) writes.push(db.prepare(`INSERT INTO ooga_body_worn(player_id, handle, digest, body, data, model_digest, pet_digest)
      SELECT ?1, ?3, ?4, ?5, ?6, ?7, ?8 WHERE ${won}`).bind(owner, version, row.handle, target.digest, target.data.body, packed, target.model, target.companion));
    else if (packed) writes.push(db.prepare(`INSERT INTO ooga_body_worn(player_id, handle, digest, body, data)
      SELECT ?1, ?3, ?4, ?5, ?6 WHERE ${won}`).bind(owner, version, row.handle, target.digest, target.data.body, packed));
    return writes;
  };
};
