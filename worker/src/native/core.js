// Scoped Core services for the private game rehearsal. The normal entry and both
// deployment profiles have no service exports or bindings for these games.
import { WorkerEntrypoint } from "cloudflare:workers";
import { savedProgress } from "../keep-progress.js";
import { record, board } from "../shipwars.js";
import { rescue } from "../games/dsb-rescue.js";

const account = id => Number.isSafeInteger(id) && id > 0;

export class ValhodlRecords extends WorkerEntrypoint {
  progress(id) {
    if (!account(id)) throw Error("Expected an account");
    return savedProgress(this.env.DB, id);
  }
  board() { return board(this.env.DB); }
  record(result) {
    if (!Array.isArray(result?.captains) || result.captains.length > 8 ||
        !result.captains.every(c => account(c?.id))) return false;
    return record(this.env.DB, result);
  }
}

export class RescueAdmission extends WorkerEntrypoint {
  admit(id, hash) {
    if (!account(id) || typeof hash !== "string" || !hash || hash.length > 128) return false;
    return rescue.admit(this.env, id, hash);
  }
}
