// Studio can wear one earlier bake of the owner's primary handle. Keep
// publication, identity and the source for future imports separate.
import { revisionOf } from "./appearance-revisions.js";
import { createOogaPlusAccess } from "./ooga-plus-access.js";
import { readCopy } from "./ooga-design-storage.js";
import { validModel } from "./ooga-design-sources.js";
import { equipmentFitSize, equipmentRecord } from "./equipment-model.js";
import { equipmentWardrobe } from "./equipment-wardrobe.js";
import { sha256Hex } from "./crypto.js";

const pack = async text => new Uint8Array(await new Response(new Blob([text]).stream()
  .pipeThrough(new CompressionStream("gzip"))).arrayBuffer());

export const bodyChoices = async (env, player, catalog, items) => {
  const db = env.DB, owner = player.id;
  const source = catalog.sources.find(row => row.kind === "oogas" && row.source === "primary");
  if (!source) return null;
  const row = await db.prepare(`SELECT p.digest, p.handle, p.movements, p.pets, o.token, w.digest AS worn
    FROM character_published p JOIN appearance_owners o USING(player_id)
    LEFT JOIN ooga_body_worn w ON w.player_id = p.player_id AND w.handle = p.handle
    WHERE p.player_id = ? AND p.handle = ?`).bind(owner, source.name).first();
  // Never promote a moderation fallback to a new publication.
  if (!row || row.digest !== source.digest) return null;
  const equipment = equipmentRecord(await db.prepare(`SELECT item, version, size, revision, declined, wardrobe, pet_trip
    FROM player_equipment WHERE player_id = ?`).bind(owner).first());
  const active = row.worn || source.digest;
  const receipt = await sha256Hex(JSON.stringify([source.key, active, equipment.revision]));
  const saved = items.filter(item => item.kind === "oogas" && item.repo_id === catalog.repository &&
    item.source === "primary" && item.name === source.name);
  const same = saved.find(item => item.digest === source.digest);
  const choices = [{ ...source, id: null, label: same?.label, chosen: same?.chosen },
    ...saved.filter(item => item !== same)];
  const access = createOogaPlusAccess({ version: 1, enabled: ["library.oogas"], team: env.DESIGN_LIBRARY.team });
  const decision = await access(env, owner, "library.oogas", { ownerId: owner, eligible: true });
  const limit = decision.state === "allow" ? decision.limit : 0;
  const list = [];
  for (const choice of choices) {
    const revision = await revisionOf({ ...row, kind: "character", subject: row.handle, digest: choice.digest });
    const held = choice.blocked || await db.prepare("SELECT 1 FROM appearance_quarantine WHERE revision = ?").bind(revision).first();
    list.push({ id: choice.id, label: choice.label || choice.digest.slice(0, 8), active: choice.digest === active,
      available: !held });
  }
  // Count the linked body once. After expiry an owner can return to the
  // repository, but cannot switch to another saved copy.
  const order = new Set([active, source.digest]);
  for (const [i, choice] of choices.entries()) if (choice.chosen && list[i].available) order.add(choice.digest);
  for (const [i, choice] of choices.entries()) if (list[i].available) order.add(choice.digest);
  const allowed = [...order].slice(0, limit);
  for (const [i, choice] of choices.entries())
    if (!limit || i && !allowed.includes(choice.digest)) list[i].available = false;
  const menu = { receipt, source: same ? null : source.key, revision: equipment.revision, list };
  return { source, choices, row, menu, equipment };
};

export const tryBody = async (env, player, state, op) => {
  if (!state || state.menu.receipt !== op.receipt) return null;
  const { choices, menu, row, source, equipment } = state;
  const item = choices.find(c => c.id === op.id);
  if (!item || !menu.list.find(c => c.id === op.id).available) return null;
  const text = item.id ? await readCopy(env.DB, player.id, item) : source.text;
  if (!text || !validModel(env, player, item, text)) return null;
  const data = JSON.parse(text), base = JSON.parse(source.text);
  const pet = row.pets ? equipmentWardrobe.repositoryPet(JSON.parse(row.pets)) : equipment.wardrobe?.pet;
  // No older name, credits, body scale, signature or incompatible original companion.
  const a = data.character, b = base.character;
  if (["handle", "github", "display", "joined", "lastCommit"].some(key => a[key] !== b[key]) ||
      data.build.height !== base.build.height || data.build.slim !== base.build.slim ||
      JSON.stringify(a.look.power) !== JSON.stringify(b.look.power) ||
      equipmentFitSize(row.handle, equipment.selection, equipment.size) !== equipment.size ||
      (pet?.item === "custom" && !pet.species || !pet && Number.isInteger(base.parts.dog)) && !Number.isInteger(data.parts.dog)) return null;
  return { data, text, digest: item.digest };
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
      db.prepare(`INSERT OR REPLACE INTO appearance_previous(kind, subject, player_id, digest, body, movements, pets, data, expires, switched)
        SELECT 'character', handle, player_id, digest, body, movements, pets, COALESCE(?4,data), unixepoch() + 604800, 1
        FROM ooga_appearances WHERE player_id = ?1 AND handle = ?3 AND ${won}`).bind(owner, version, row.handle, original),
      db.prepare(`DELETE FROM ooga_body_worn WHERE player_id = ?1 AND ${won}`).bind(owner, version),
      db.prepare(`UPDATE character_repos SET publish_count = CASE WHEN publish_day = unixepoch() / 86400
        THEN publish_count + 1 ELSE 1 END, publish_day = unixepoch() / 86400
        WHERE player_id = ?1 AND ${won}`).bind(owner, version)
    ];
    if (packed) writes.push(db.prepare(`INSERT INTO ooga_body_worn(player_id, handle, digest, body, data)
      SELECT ?1, ?3, ?4, ?5, ?6 WHERE ${won}`).bind(owner, version, row.handle, target.digest, target.data.body, packed));
    return writes;
  };
};
