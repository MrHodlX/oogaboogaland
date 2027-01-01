// One appearance names everything a viewer can report together. A room and
// its occupant have independent revisions. Never take an owner from a client.
import { designConfig } from "./ooga-design-storage.js";

// Repository sync and private source validation always read the original.
// Public readers, including moderation, must all agree on the displayed bake.
export const bodyPilot = env => env?.OOGA_PLUS_BODIES === "1" && !!designConfig(env);
export const outfitPilot = env => bodyPilot(env) && env.OOGA_PLUS_PETS === "1" && env.OOGA_PLUS_OUTFITS === "1";
export const transitionPilot = env => env?.OOGA_PLUS_TRANSITIONS === "report" && !!designConfig(env);
export const publicBodies = env => bodyPilot(env) ? "ooga_appearances" : "character_published";

const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
export const revisionOf = async row => {
  const parts = [row.kind, row.subject.toLowerCase(), row.token];
  if (row.kind === "room") parts.push(row.layout);
  else parts.push(row.digest, row.movements, row.pets);
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts))));
};

const previous = (db, kind, subject) => db.prepare(`SELECT h.kind, h.subject, h.player_id, h.digest, h.body, h.movements, h.pets, h.layout, h.expires, o.token,
    (h.kind = 'room' OR length(h.data) > 0 OR h.digest = (SELECT digest FROM character_published WHERE handle = h.subject)) AS available FROM appearance_previous h JOIN appearance_owners o USING(player_id)
  WHERE kind = ? AND subject = ? AND expires > unixepoch()`).bind(kind, subject).first();

// A report can arrive just after a replacement. Only attribute it when
// we can still verify the exact revision and the same owner holds the slot.
export const appearances = async (db, kind, subject, env) => {
  const current = kind === "room"
    ? db.prepare(`SELECT 'room' AS kind, room_key AS subject, player_id, layout, token
        FROM main_room_claims JOIN appearance_owners USING(player_id) WHERE room_key = ? AND layout IS NOT NULL`)
    : db.prepare(`SELECT 'character' AS kind, handle AS subject, player_id, digest, body, movements, pets, token
        FROM ${publicBodies(env)} JOIN appearance_owners USING(player_id) WHERE handle = ?`);
  const [live, prior] = await Promise.all([current.bind(subject).first(), previous(db, kind, subject)]);
  if (!live) return [];
  const rows = prior && live.player_id === prior.player_id ? [live, prior] : [live];
  for (const row of rows) row.revision = await revisionOf(row);
  return rows;
};

// Resolve a whole public response in two reads regardless of cast size.
// A rollback is a temporary view of exactly the approved prior revision.
// Never let it follow a changing history slot, another occupant or a hold.
export const visibleRevisions = async (db, candidates) => {
  if (!candidates.length) return [];
  const keys = await Promise.all(candidates.map(revisionOf));
  const { results } = await db.prepare(`SELECT q.revision, q.replacement, h.digest, h.body, h.movements, h.pets, h.layout
    FROM appearance_quarantine q LEFT JOIN appearance_previous h
      ON h.player_id = q.player_id AND h.kind = q.kind AND h.subject = q.subject
      AND h.expires > unixepoch() AND NOT EXISTS (SELECT 1 FROM appearance_quarantine WHERE revision = q.replacement)
    WHERE q.revision IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(keys)).all();
  const held = new Map(results.map(row => [row.revision, row]));
  return Promise.all(candidates.map(async (row, i) => {
    const revision = keys[i], prior = held.get(revision);
    if (!prior) return { ...row, revision };
    if (prior.replacement && (prior.digest || prior.layout)) {
      const fallback = { ...row, ...prior };
      if (await revisionOf(fallback) === prior.replacement) return { ...fallback, revision: prior.replacement, revoked: revision };
    }
    return { subject: row.subject, token: row.token, revoked: revision };
  }));
};

// Only current publications and explicitly restored snapshots serve bytes.
// Look up the current decision before using the edge, even on a cache hit.
export const visibleFile = async (db, digest, env) => {
  const table = publicBodies(env);
  const { results } = await db.prepare(`SELECT 'character' AS kind, c.handle AS subject, c.digest, c.movements, c.pets, o.token
    FROM ${table} c JOIN appearance_owners o USING(player_id)
    WHERE c.handle IN (SELECT handle FROM character_published WHERE digest = ?1
      ${bodyPilot(env) ? "UNION ALL SELECT handle FROM ooga_body_worn WHERE digest = ?1" : ""}
      UNION ALL SELECT subject FROM appearance_previous
        WHERE kind = 'character' AND digest = ?1 AND expires > unixepoch())`).bind(digest).all();
  const visible = await visibleRevisions(db, results);
  const row = results.find((_, i) => visible[i].digest === digest);
  if (!row) return null;
  return row.digest === digest
    ? db.prepare(`SELECT data FROM ${table} WHERE handle = ? AND digest = ?`).bind(row.subject, digest)
    : db.prepare("SELECT data FROM appearance_previous WHERE kind = 'character' AND subject = ? AND digest = ? AND expires > unixepoch()").bind(row.subject, digest);
};
