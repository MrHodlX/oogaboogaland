// Shared by the private catalog and the owner-only My Room preview.
import { sha256Hex } from "./crypto.js";

export const designConfig = env => {
  const config = env.DESIGN_LIBRARY;
  if (env.OOGA_PLUS_LIBRARY === "1" && env.CHARACTER_REPOS === "1" && env.DB && config?.version === 1 &&
      Number.isSafeInteger(config.bytes) && config.bytes > 0 && config.bytes <= 16 * 1024 * 1024) return config;
};

export const sourceKey = (repository, kind, source, name, digest, revision) =>
  sha256Hex(JSON.stringify([repository, kind, source, name, digest, revision]));

export const readCopy = async (db, owner, item) => {
  const { results } = await db.prepare(`SELECT part, data FROM ooga_design_parts
    WHERE player_id = ? AND design = ? ORDER BY part`).bind(owner, item.id).all();
  const bytes = new Uint8Array(item.bytes);
  let offset = 0;
  for (const [i, row] of results.entries()) {
    const part = new Uint8Array(row.data);
    if (i !== row.part || part.length > bytes.length - offset) return null;
    bytes.set(part, offset);
    offset += part.length;
  }
  if (offset !== bytes.length) return null;
  const text = new TextDecoder().decode(bytes);
  return await sha256Hex(text) === item.digest ? text : null;
};
