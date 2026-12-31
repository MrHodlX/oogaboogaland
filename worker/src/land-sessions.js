// Private service binding on the OBL Worker. The isolated room can only
// refresh its own invited players with a current Core session reference.
import { WorkerEntrypoint } from "cloudflare:workers";
import { equipmentRecord } from "./equipment-model.js";
import { equipmentWardrobe } from "./equipment-wardrobe.js";
import { accountDecision } from "./open-joining.js";
import { landAppearance } from "./land-travel.js";
import { landPilot, visitConsent } from "./land/visits.js";

export class LandSessions extends WorkerEntrypoint {
  async look(release, owner, session, handle, digest, consent) {
    // This entrypoint is bound only to Breakwater. A caller cannot name a different land.
    const pilot = landPilot(this.env, "breakwater");
    if (!pilot?.info.sharing || pilot.digest !== release || !pilot.players.includes(owner) ||
        consent !== await visitConsent(pilot) ||
        typeof session !== "string" || !/^[a-f0-9]{64}$/.test(session)) return null;
    const row = await this.env.DB.prepare(`SELECT p.id, p.login, p.created_at, e.item, e.version, e.size,
        e.revision, e.declined, e.wardrobe, e.pet_trip FROM players p JOIN sessions s ON s.player_id = p.id
        LEFT JOIN player_equipment e ON e.player_id = p.id
        WHERE p.id = ? AND s.token_hash = ? AND s.expires_at > unixepoch() AND p.banned_at IS NULL`)
      .bind(owner, session).first();
    if (!row || (await accountDecision(this.env, row)).character?.handle !== handle) return null;
    const look = await landAppearance(this.env, row, handle, pilot);
    if (!look || look.digest !== digest) return null;
    const { selection, size, wardrobe, trip } = equipmentRecord(row.revision === null ? null : row);
    // Keep only the active companion and the three account-controlled slots.
    const worn = {};
    for (const key of ["mask", "pet", "weapon"]) if (wardrobe?.[key]) worn[key] = wardrobe[key];
    const pet = look.pets && equipmentWardrobe.repositoryPet(JSON.parse(look.pets));
    const active = pet?.item === "custom" ? pet.species || "original" : null;
    return { equipment: { selection, size, wardrobe: Object.keys(worn).length ? worn : null },
      pets: pet ? { format: 1, active, sizes: active ? { [active]: pet.size } : {} } : null,
      movements: look.movements ? JSON.parse(look.movements) : null, away: trip > 0, outfit: null };
  }
}
