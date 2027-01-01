// Forecast from the last accepted publications and private versions. No
// request can supply a plan, a selection, a player ID or an activation date.
import { sha256Hex } from "./crypto.js";
import { transitionRooms } from "./bedroom-layouts.js";
import { designLimits } from "./ooga-plus-access.js";

// A saved copy that still matches its source occupies just one slot.
// Until the selector pilot is enabled the linked model remains active.
const models = (kind, slot, limit, sources, items) => {
  if (slot) {
    if (slot.limit !== limit) throw new Error("Refresh choices");
    return slot.order.map((digest, i) => {
      const index = slot.choices.findIndex(choice => choice.digest === digest);
      if (index < 0) return "Current version";
      const entry = slot.menu.list[index];
      return i < limit && !entry.available ? null : entry.label;
    });
  }
  const source = sources.find(row => row.kind === kind && row.source === (kind === "pets" ? "primary/original" : "primary"));
  if (!source) return [];
  const versions = items.filter(row => row.kind === kind && row.source === source.source && row.digest !== source.digest);
  const primary = versions.findIndex(row => row.chosen);
  if (primary > 0) versions.unshift(...versions.splice(primary, 1));
  return [source.name, ...versions.map(row => row.label || row.digest.slice(0, 8))];
};

export const transitionReport = async (env, owner, version, catalog, state, copies, outfits) => {
  const { inventory, sources, repository } = catalog;
  if (!inventory || inventory.retained || inventory.bodies.some(b => b.source === "repository" && b.original === null)) return null;
  const limits = await designLimits(env, owner);
  if (!limits) return null;
  const rooms = await transitionRooms(env, owner);
  const names = outfits.map(row => row.name);
  // A legacy owner may not have saved any copies yet. Existing saved
  // choices come first, then the remaining originals in file order.
  for (const row of sources) if (row.kind === "outfits" && !names.includes(row.name)) names.push(row.name);
  const order = {
    oogas: models("oogas", state?.bodies, limits.oogas, sources, copies),
    pets: models("pets", state?.companions, limits.pets, sources, copies),
    rooms: rooms || [],
    outfits: names
  };
  const categories = {};
  for (const [kind, rows] of Object.entries(order)) {
    const limit = limits[kind];
    // Follow the selector's ranking. A held slot is unavailable and
    // cannot unlock a later choice outside the owner's allowance.
    categories[kind] = { limit, total: rows.length, kept: rows.slice(0, limit).filter(Boolean) };
  }
  // Exclude checks, sessions and sync generations. Refreshing an unchanged
  // repository or signing in again must not repeat the same notice.
  const receipt = await sha256Hex(JSON.stringify([1, owner, repository, version, categories,
    sources.map(row => row.key), rooms, state?.row?.worn]));
  const last = await env.DB.prepare("SELECT receipt, expanded FROM ooga_transition WHERE player_id = ?").bind(owner).first();
  const expanded = limits.outfits > 1;
  return { receipt, categories, expanded, reviewed: last?.receipt === receipt,
    restored: expanded && last?.expanded === 0 };
};

// The acknowledgement is only a record of the preview. Never use it for
// access or retention. A retry after a lost response preserves the first time.
export const acknowledgeTransition = async (db, snapshot, args, stamp, report) => {
  if (report.reviewed) return true;
  const row = await db.prepare(`INSERT INTO ooga_transition(player_id, receipt, expanded, reviewed_at)
    SELECT ?1, ?5, ?6, unixepoch() WHERE (${snapshot}) = ?4
    ON CONFLICT(player_id) DO UPDATE SET receipt = excluded.receipt, expanded = excluded.expanded,
      reviewed_at = CASE WHEN receipt = excluded.receipt THEN reviewed_at ELSE excluded.reviewed_at END
    RETURNING receipt`).bind(...args, stamp, report.receipt, Number(report.expanded)).first();
  return row?.receipt === report.receipt;
};
