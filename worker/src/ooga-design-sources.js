// Only materialize choices accepted by the existing repository readers.
// The caller sends back a receipt from this catalog, never a file or path.
import { creationInventory } from "./ooga-plus-inventory.js";
import { revisionOf } from "./appearance-revisions.js";
import { parseDesigns } from "./bedroom-layouts.js";
import { sha256Hex } from "./crypto.js";
import { sourceKey } from "./ooga-design-storage.js";
import { validatedCharacter } from "./character-repos.js";
import { openJoining } from "./open-joining.js";
import "../../src/js/room-data.js";

// A handle can have several saved bakes. Recheck an earlier one against
// today's cast, account, budget and revision rules before it can be used.
export const validModel = (env, player, item, text) => {
  const account = globalThis.BL.accountIdentities.accountForId(player.id)?.handle || player.login;
  try {
    const handle = JSON.parse(text).character.handle;
    if (handle !== item.name && handle !== globalThis.BL.contributorIdentities.formerOf(account)) return false;
    const data = validatedCharacter(text, handle, account, openJoining(env));
    return globalThis.BL.characterBaked.allowedRevision(data, item.digest) &&
      (item.kind !== "pets" || Number.isInteger(data.parts.dog)) && data;
  } catch { return false; }
};

export const designSources = async (env, found) => {
  const inputs = new Map();
  const inventory = await creationInventory(env, found, undefined, inputs);
  const sources = [], repository = inventory?.repository;
  if (!repository) return { sources, repository, inventory };
  const add = async (kind, source, name, text, revision = null, digest = null) => {
    digest ||= await sha256Hex(text);
    const key = await sourceKey(repository, kind, source, name, digest, revision);
    sources.push({ key, kind, source, name, text, revision, digest });
  };
  for (const body of inventory.bodies) {
    const model = inputs.get(body.id);
    if (!model) continue;
    await add("oogas", body.id, body.handle, model.text, model.revision, body.digest);
    // Embedded pets use the validated parent bake and its moderation decision.
    // The body and pet still have independent choices and storage allowances.
    if (body.original) await add("pets", body.id + "/original", body.handle, model.text, model.revision, body.digest);
  }
  // Inventory occurrence numbers change when identical looks move. The
  // reader guarantees unique names and the digest covers the entire preset.
  for (const outfit of inventory.outfits)
    await add("outfits", "outfit/" + outfit.name, outfit.name, JSON.stringify(inputs.get(outfit.id)));

  const db = env.DB;
  let token;
  for (const choice of inventory.rooms) {
    const input = inputs.get(choice.id);
    if (!input) continue;
    const { room, slot } = input;
    const layout = JSON.stringify({ ...slot.base, room });
    token ||= await db.prepare("SELECT token FROM appearance_owners WHERE player_id = ?").bind(inventory.owner).first("token");
    const revision = await revisionOf({ kind: "room", subject: room, token, layout });
    if (await db.prepare("SELECT 1 FROM appearance_quarantine WHERE revision = ?").bind(revision).first()) continue;
    let text;
    try {
      if (slot.base.interior) {
        text = JSON.stringify(globalThis.BL.roomData.publication(slot.art));
        if (await sha256Hex(text) !== slot.base.interior) continue;
      } else {
        const { primary } = parseDesigns(layout);
        text = JSON.stringify({ ...primary, room: null });
      }
    } catch { continue; }
    await add("rooms", choice.id, choice.name, text, revision);
  }
  return { repository, sources, inventory };
};
