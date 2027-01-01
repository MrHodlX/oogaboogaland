// Optional standard 2 wardrobe. A preset is a set of choices from the island's
// existing catalogs. Importing one never writes the player's equipped look.
import { equipmentCommand } from "./equipment-model.js";

export const OUTFITS_PATH = "wardrobe/outfits.json", OUTFITS_BYTES = 48 * 1024, OUTFITS_MAX = 12;
const invalid = detail => Object.assign(new Error(`${OUTFITS_PATH}: ${detail}`), { refusal: true });
const exact = (row, keys) => row && typeof row === "object" && !Array.isArray(row)
  && Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key));

export const parseOutfits = (text, { skipRetired = false } = {}) => {
  if (typeof text !== "string" || new TextEncoder().encode(text).length > OUTFITS_BYTES) throw invalid("expected up to 48 KiB of JSON");
  let data;
  try { data = JSON.parse(text); } catch { throw invalid("invalid JSON"); }
  if (!exact(data, ["format", "outfits"]) || data.format !== 1 || !Array.isArray(data.outfits) || data.outfits.length > OUTFITS_MAX)
    throw invalid(`expected format 1 and at most ${OUTFITS_MAX} outfits`);
  const names = new Set();
  const outfits = [];
  data.outfits.forEach((row, index) => {
    if (!exact(row, ["name", "selection", "size", "wardrobe"]) || typeof row.name !== "string"
      || !/^[\p{L}\p{N}][\p{L}\p{N}\p{M} '.-]{0,31}$/u.test(row.name) || row.name !== row.name.trim()
      || names.has(row.name.normalize().toLowerCase())) throw invalid(`check outfit ${index + 1} and give it a unique name of 1–32 characters`);
    names.add(row.name.normalize().toLowerCase());
    const { name, ...look } = row;
    try {
      const { selection, size, wardrobe } = equipmentCommand({ revision: 0, ...look });
      outfits.push({ name, selection, size, wardrobe });
    } catch {
      // Only the private shelf reading a previously accepted cache can
      // skip an outfit whose pinned equipment is no longer offered.
      if (!skipRetired) throw invalid(`check the hat, size and wardrobe choices in outfit ${index + 1}`);
    }
  });
  return outfits;
};
