// The signed-in owner reads the library. Only the selected design (without
// slot names, conflicts or history) reaches the existing moderated room feed.
import "../../src/js/bedroom-design.js";
import "../../src/js/room-placement.js";
import { parseMainRoom, MAIN_ROOM_BYTES, MAIN_ROOM_PATH } from "./main-room.js";
import { revisionOf } from "./appearance-revisions.js";
import { roomPilot, roomChoices, activate, roomGuard, unpin } from "./ooga-plus-rooms.js";
import { editing, personalArt } from "./bedroom-features.js";

const { present, arrange, conflict } = globalThis.BL.roomPlacement;
export { editing };
// Original code-built interiors are owner-specific choices in the ordinary
// library. They are never inherited by the next owner of the original door.
export const DEN_OWNER = 185141343;
export const originalBuild = id => ({
  [DEN_OWNER]: { kind: "den", name: "The Den" },
  85768073: { kind: "office", name: "The Office" },
  289396684: { kind: "bedroom", name: "Original bedroom" }
})[id];
const addOriginal = (library, id) => {
  const original = originalBuild(id);
  if (!original || library.slots.length === 3 || library.slots.some(slot => slot.base.builtIn === original.kind)) return;
  const name = [library.originalName, original.name, original.name + " · original", original.name + " · saved"]
    .find(n => n && !library.slots.some(slot => slot.name === n));
  if (!name) return;
  library.slots.push({ name, base: { format: 1, room: null, builtIn: original.kind }, placements: {} });
  delete library.originalName;
};
const split = layout => {
  const { placements = {}, ...base } = layout;
  // Keep the field's position for byte-identical republication of a copy.
  // Only the current assignment may supply the value.
  base.room = null;
  return { base, placements };
};
const initial = layout => {
  const slot = split(layout);
  return { source: slot.base, active: 0, slots: [{ name: "Home", repository: "", ...slot }] };
};
export const ART_FILES = ["room-data.json", "room-data-2.json"];
// Existing slots without a filename predate a second source.
const artFile = slot => slot.file || ART_FILES[0];

// Parse extensions only with editing enabled. Validate every derived
// preset with the normal room grammar. A preset never gets its own key.
export const parseDesigns = (text, allowArt = false) => {
  const invalid = reason => {
    throw Object.assign(new Error("main-room/room.json: invalid bedroom layouts. " + reason), { refusal: true });
  };
  if (typeof text !== "string" || new TextEncoder().encode(text).length > MAIN_ROOM_BYTES) invalid("Keep all designs together within 2 KiB.");
  let file;
  try { file = JSON.parse(text); } catch { invalid("Check the JSON syntax."); }
  if (!file || typeof file !== "object" || Array.isArray(file)) invalid("Use one room object.");
  const { layouts = [], ...base } = file;
  if (!Array.isArray(layouts) || layouts.length > 2) invalid("Use at most two named variations.");
  const design = ({ architecture, study, ...settings }, where) => {
    const parsed = parseMainRoom(JSON.stringify(settings));
    if (architecture !== undefined) {
      if (!globalThis.BL.bedroomDesign.valid(architecture)) invalid(where + " needs supported architecture.");
      parsed.architecture = architecture;
    }
    if (study !== undefined) {
      if (typeof study !== "boolean" || !parsed.palette) invalid(where + " needs a furnished preset and a boolean study setting.");
      parsed.study = study;
      if (study && !globalThis.BL.roomPlacement.simpleStudy(parsed))
        invalid(where + " needs a writing desk, empty shelves, no partition or cover and no side or near lights or switches.");
    }
    return parsed;
  };
  const primary = design(base, "Home"), names = new Set(["Home"]);
  const referenced = new Set();
  const alternatives = layouts.map((entry, index) => {
    const where = "Variation " + (index + 1);
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) invalid(where + " must be an object.");
    const { name, ...settings } = entry;
    if (!named(name) || names.has(name)) invalid(where + " needs a unique name of 1 to 32 characters.");
    if ("room" in settings || "format" in settings) invalid(where + " must inherit room and format from Home.");
    names.add(name);
    if ("interior" in settings) {
      const file = settings.interior;
      if (!allowArt || !ART_FILES.includes(file) || referenced.has(file) || Object.keys(settings).length !== 1)
        invalid("Use room-data.json and room-data-2.json at most once each as standalone variations.");
      referenced.add(file);
      return { name, repository: name, file, base: { format: 1, room: null, interior: true }, placements: {} };
    }
    const { base: preset } = split(design({ ...base, ...settings }, where));
    return { name, repository: name, base: preset, placements: {} };
  });
  return { primary, alternatives };
};

// A detached library keeps private designs, never the previous repository's
// art. Read the slot inside the winning batch, after the relink trigger and
// before provisioning. Owner edits can move it while GitHub is being read.
export const detachArt = (db, owners, ...args) => {
  // Remove the highest artwork index for each account first. Re-evaluate
  // after compaction so neither the second removal nor a switch row drifts.
  const index = `SELECT l.player_id AS account, max(item.key) AS idx
    FROM bedroom_layouts l, json_each(l.designs, '$.slots') item
    WHERE l.player_id IN (${owners}) AND json_extract(item.value, '$.art') IS NOT NULL GROUP BY l.player_id`;
  const batch = [];
  for (const table of ["bedroom_lighting", "bedroom_interiors"]) {
    batch.push(db.prepare(`DELETE FROM ${table} WHERE (owner, slot) IN (${index})`).bind(...args));
    for (let slot = 1; slot <= 2; slot++) batch.push(db.prepare(`UPDATE ${table} SET slot = slot - 1, version = version + 1
      FROM (${index}) WHERE owner = account AND slot = ? AND slot > idx`).bind(...args, slot));
  }
  // The claim triggers already discard the rollback. If Home had been
  // deleted and only the artwork remained, restore the private source.
  batch.push(db.prepare(`UPDATE bedroom_layouts SET version = lower(hex(randomblob(16))), designs = json_set(
      CASE WHEN json_array_length(designs, '$.slots') = 1 THEN
        json_set(designs, '$.slots[0]', json_object('name','Home','repository','','base',json_extract(designs,'$.source'),'placements',json('{}')))
      ELSE json_remove(designs, '$.slots[' || idx || ']') END,
      '$.retained', 1, '$.active', max(0, json_extract(designs, '$.active') - (idx <= json_extract(designs, '$.active'))))
    FROM (${index}) WHERE player_id = account`).bind(...args));
  return [...batch, ...batch];
};

// Keep the checked head for a persistent conflict. Only an owner edit
// that can free a slot or name, a new push or Check now needs a retry.
const slotConflict = MAIN_ROOM_PATH + ": check the current claim, keep the interior name and leave a free layout slot.";

// Provision private alternatives only when the same publication won the
// permanent claim. Never write slot names or alternatives into the room feed.
export const provision = (db, id, repo, layout, alternatives, generation) => {
  const library = initial(layout);
  const pair = alternatives.length === 2 && alternatives.every(slot => slot.art);
  if (!pair) addOriginal(library, id);
  for (const slot of alternatives)
    if (library.slots.length < 3 && !library.slots.some(other => other.name === slot.name)) library.slots.push(slot);
  const winner = `SELECT m.player_id FROM main_room_claims m JOIN character_repos r USING(player_id)
    WHERE m.player_id = ?1 AND m.room_key = ?2 AND m.layout = ?3 AND m.repo_id = ?4
      AND r.repo_id = ?4 AND r.sync_id = ?5`;
  const args = [id, layout.room, JSON.stringify(layout), repo, generation, crypto.randomUUID()];
  const batch = [db.prepare(`INSERT OR IGNORE INTO bedroom_layouts(player_id, version, designs)
    SELECT player_id, ?6, ?7 FROM (${winner})`).bind(...args, JSON.stringify(library))];
  // A relink can retain the library earlier in this same transaction.
  // Append only new names in free slots without replacing a saved design.
  for (const slot of alternatives) batch.push(db.prepare(`UPDATE bedroom_layouts SET version = ?6,
      designs = json_insert(designs, '$.slots[#]', json(?7))
    WHERE player_id IN (${winner}) AND json_extract(designs, '$.retained')
      AND json_array_length(designs, '$.slots') < 3
      AND json_extract(designs, '$.originalName') IS NOT ?8
      AND NOT EXISTS (SELECT 1 FROM json_each(designs, '$.slots')
        WHERE json_extract(value, '$.name') = ?8 OR json_extract(value, '$.repository') = ?8)`)
    .bind(...args, JSON.stringify(slot), slot.name));
  // A replacement repository can supply the pair in its first read.
  // A retained Home and original leave one free slot above. Use the
  // original's index for the other file, just as on a normal update.
  if (pair && originalBuild(id)) batch.push(db.prepare(`UPDATE bedroom_layouts SET version = ?6,
      designs = json_set(designs, '$.originalName', label, '$.slots[' || idx || ']', json(?7))
    FROM (SELECT l.player_id AS owner, item.key AS idx, json_extract(item.value, '$.name') AS label
      FROM bedroom_layouts l, json_each(l.designs, '$.slots') item
      WHERE json_extract(item.value, '$.base.builtIn') IS NOT NULL AND l.player_id = ?1)
    WHERE player_id = owner AND player_id IN (${winner}) AND json_extract(designs, '$.retained')
      AND EXISTS (SELECT 1 FROM json_each(designs, '$.slots') WHERE json_extract(value, '$.repository') = '')
      AND EXISTS (SELECT 1 FROM json_each(designs, '$.slots') WHERE json_extract(value, '$.file') = ?8)
      AND NOT EXISTS (SELECT 1 FROM json_each(designs, '$.slots')
        WHERE json_extract(value, '$.name') = ?9 OR json_extract(value, '$.repository') = ?9)`)
    .bind(...args, JSON.stringify(alternatives[1]), alternatives[0].file, alternatives[1].name));
  for (const art of alternatives) if (art.art) batch.push(db.prepare(`UPDATE character_repos SET error = ?6
    WHERE player_id IN (${winner}) AND NOT EXISTS (
      SELECT 1 FROM bedroom_layouts l, json_each(l.designs, '$.slots') item
      WHERE l.player_id = ?1 AND json_extract(item.value, '$.repository') = ?7
        AND json_extract(item.value, '$.base.interior') = ?8)`)
    .bind(...args.slice(0, 5), slotConflict, art.repository, art.base.interior));
  return batch;
};

const displayed = (library, room) => {
  const { base, placements } = library.slots[library.active];
  return JSON.stringify({ ...base, room, ...(Object.keys(placements).length ? { placements } : {}) });
};
const read = async (db, id) => {
  const row = await db.prepare(`SELECT m.player_id, m.room_key, m.layout, m.repo_id, o.token, l.version, l.designs, b.kind
    FROM main_room_claims m JOIN appearance_owners o USING(player_id)
    JOIN players p ON p.id = m.player_id LEFT JOIN bedroom_layouts l USING(player_id)
    LEFT JOIN bedroom_builds b USING(player_id)
    WHERE m.player_id = ? AND p.banned_at IS NULL AND m.repo_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM main_room_holds WHERE room_key = m.room_key)
      AND NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id = m.player_id)`).bind(id).first();
  if (!row) return null;
  row.revision = row.layout && await revisionOf({ ...row, kind: "room", subject: row.room_key });
  row.library = row.designs ? JSON.parse(row.designs) : row.layout && initial(JSON.parse(row.layout));
  if (row.library) addOriginal(row.library, id);
  return row;
};
// Only the active design has to fit before a move. Derive any repairs to
// private copies from the current door, so moving back clears the warning.
const adjustment = ({ library, room_key }) => {
  if (!library.retained && library.conflict) return library.conflict;
  for (const [index, slot] of library.slots.entries()) {
    if (!library.retained && index === library.active) continue;
    const item = conflict(slot.base, slot.placements, room_key);
    if (item) return { item, index, relocation: true, base: slot.base, placements: slot.placements };
  }
};
const privateView = row => ({ ...row.library, conflict: adjustment(row), room: row.room_key, version: row.version || row.revision,
  ...(row.player_id === DEN_OWNER ? { denOwner: true } : {}),
  ...(originalBuild(row.player_id) ? { original: originalBuild(row.player_id) } : {}),
  ...(row.kind ? { builtIn: row.kind } : {}) });
const quarantined = (db, revision) => db.prepare("SELECT 1 FROM appearance_quarantine WHERE revision = ?").bind(revision).first();
// Forecast the same editions as My Room without enabling its selection pilot.
export const transitionRooms = async (env, id) => {
  if (!editing(env)) return null;
  const row = await read(env.DB, id);
  if (!row?.layout || row.library.retained || await quarantined(env.DB, row.revision)) return null;
  const { slots, custom } = await roomChoices(env, row, personalArt(env), undefined, true);
  const choices = [];
  for (const index of custom) {
    const slot = slots[index];
    // A conflicting push leaves the accepted base and furniture selectable
    // while the replacement waits for the owner to resolve it.
    const layout = displayed({ slots, active: index }, row.room_key);
    const unavailable = slot.base.interior && !slot.art || conflict(slot.base, slot.placements, row.room_key) ||
      !slot.base.interior && await quarantined(env.DB, await revisionOf({ ...row, kind: "room", subject: row.room_key, layout }));
    choices.push(unavailable ? null : slot.name);
  }
  return choices;
};
export const ownerLayouts = async (db, id, art = false, env, sources = false) => {
  const row = await read(db, id);
  if (!row?.layout || await quarantined(db, row.revision)) return null;
  if (!sources && roomPilot(env)) return { ...privateView(row), ...await roomChoices(env, row, art) };
  for (const slot of row.library.slots) if (slot.art) {
    // The import catalog follows the linked edition even while another
    // version is showing. Never include nested source bytes in a descriptor.
    if (sources) unpin(slot);
    delete slot.pinned;
    delete slot.latest;
    const layout = JSON.stringify({ ...slot.base, room: row.room_key });
    if (!art || await quarantined(db, await revisionOf({ kind: "room", subject: row.room_key, token: row.token, layout })))
      delete slot.art;
  }
  return privateView(row);
};

// Guard both writes with the same receipt, including the first edit from a
// newly opened tab. The second statement runs only for this batch's winner.
const writes = async (db, id, row, generation = null, edit = null) => {
  const version = crypto.randomUUID();
  for (const [index, slot] of row.library.slots.entries())
    if (row.library.retained || index !== row.library.active) unpin(slot);
  let layout = !row.library.retained ? displayed(row.library, row.room_key) :
    edit ? row.layout : JSON.stringify({ ...row.library.source, room: row.room_key });
  // The original room file can put the door key anywhere. Moving that
  // field to the end alone must not mint a new moderation revision.
  if (row.layout && JSON.stringify({ room: null, ...JSON.parse(row.layout) }) === JSON.stringify({ room: null, ...JSON.parse(layout) }))
    layout = row.layout;
  const old = row.layout && JSON.parse(row.layout).interior;
  // A held Home must stay hidden by visibleRevisions, but it cannot
  // veto removal of art, including a rollback behind a held Home.
  // Owner edits still need a visible start and a permitted destination.
  const previous = old && layout !== row.layout && row.designs ? JSON.parse(row.designs) : null;
  const prior = previous?.slots[previous.active];
  // One moderation snapshot per door. An inactive withdrawal must not
  // destroy the other file's rollback, even after its bytes have changed.
  if (layout !== row.layout) {
    if (prior?.art && prior.base.interior === old) row.library.rollback = { file: artFile(prior), interior: old };
    else delete row.library.rollback;
  }
  if (row.withdrawn?.includes(row.library.rollback?.file)) delete row.library.rollback;
  const withdrawing = generation && row.withdrawn && (layout === row.layout || !JSON.parse(layout).interior);
  const next = withdrawing ? null : await revisionOf({ kind: "room", subject: row.room_key, token: row.token, layout });
  const batch = [db.prepare(`INSERT INTO bedroom_layouts(player_id, version, designs)
    SELECT ?1, ?2, ?3 FROM main_room_claims m JOIN players p ON p.id = m.player_id
    JOIN character_repos r ON r.player_id = m.player_id AND r.repo_id = m.repo_id
    WHERE m.player_id = ?1 AND m.room_key = ?4 AND m.layout IS ?5 AND m.repo_id = ?6
      AND p.banned_at IS NULL AND (?7 IS NULL OR r.sync_id = ?7)
      AND (SELECT version FROM bedroom_layouts WHERE player_id = ?1) IS ?8
      AND NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id = ?1)
      AND NOT EXISTS (SELECT 1 FROM island_pauses WHERE name = 'publishing')
      AND NOT EXISTS (SELECT 1 FROM main_room_holds WHERE room_key = ?4)
      AND NOT EXISTS (SELECT 1 FROM appearance_quarantine WHERE revision IN (?9, ?10))
      ${row.guard ? roomGuard : ""}
    ON CONFLICT(player_id) DO UPDATE SET version = excluded.version, designs = excluded.designs`)
    .bind(id, version, JSON.stringify(row.library), row.room_key, row.layout, row.repo_id, generation, row.version, edit ? row.revision : null, next,
      ...(row.guard || [])),
    db.prepare(`UPDATE main_room_claims SET layout = ?3 WHERE player_id = ?1
      AND EXISTS (SELECT 1 FROM bedroom_layouts WHERE player_id = ?1 AND version = ?2)`).bind(id, version, layout)];
  // The trigger kept the previous descriptor. Attach exactly its bytes
  // in the same winning batch, for the lifetime of that one rollback.
  if (layout !== row.layout && row.library.rollback) {
    batch.push(db.prepare(`UPDATE appearance_previous SET data = CAST(?1 AS BLOB)
      WHERE kind = 'room' AND player_id = ?2 AND subject = ?3 AND layout = ?4
        AND EXISTS (SELECT 1 FROM bedroom_layouts WHERE player_id = ?2 AND version = ?5)`)
      .bind(prior.art, id, row.room_key, row.layout, version));
  }
  // A previous Worker can replace the snapshot without recording its
  // source. On withdrawal keep only a proven rollback of the other file.
  if (row.withdrawn) batch.push(db.prepare(`DELETE FROM appearance_previous
    WHERE kind = 'room' AND player_id = ?1 AND json_extract(layout, '$.interior') IS NOT NULL
      AND json_extract(layout, '$.interior') IS NOT ?3
      AND EXISTS (SELECT 1 FROM bedroom_layouts WHERE player_id = ?1 AND version = ?2)`)
    .bind(id, version, row.library.rollback?.interior || null));
  // A later read failure can replace the conflict message. Retry any
  // failed publication once the owner frees a name or a slot.
  if (edit?.action === "delete" || edit?.action === "rename" || edit?.action === "select" && originalBuild(id))
    batch.push(db.prepare(`UPDATE character_repos SET head = NULL WHERE player_id = ?1 AND error IS NOT NULL
      AND EXISTS (SELECT 1 FROM bedroom_layouts WHERE player_id = ?1 AND version = ?2)`).bind(id, version));
  // Switches and mechanisms use the slot index, not the layout name.
  // Keep their rows in the same winning transaction as the library.
  const edits = row.removed || (edit && ["duplicate", "delete", "restore"].includes(edit.action) ? [edit] : []);
  if (edits.length) {
    const tables = ["bedroom_lighting", "bedroom_interiors"];
    const { results } = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (?, ?)").bind(...tables).all();
    for (const edit of edits) for (const table of tables) if (results.some(row => row.name === table)) {
      const guard = "EXISTS (SELECT 1 FROM bedroom_layouts WHERE player_id = ?1 AND version = ?2)";
      const last = row.removed ? edit.last : row.library.slots.length - 1;
      const index = edit.action === "duplicate" ? last : edit.index;
      batch.push(db.prepare(`DELETE FROM ${table} WHERE owner = ?1 AND slot = ?3 AND ${guard}`).bind(id, version, index));
      if (edit.action === "duplicate")
        batch.push(db.prepare(`INSERT INTO ${table}(owner, slot, bits, version)
          SELECT owner, ?3, bits, version + 1 FROM ${table} WHERE owner = ?1 AND slot = ?4 AND ${guard}`)
          .bind(id, version, last, edit.index));
      if (edit.action === "delete") for (let i = index; i <= last; i++)
        batch.push(db.prepare(`UPDATE ${table} SET slot = ?3, version = version + 1
          WHERE owner = ?1 AND slot = ?4 AND ${guard}`).bind(id, version, i, i + 1));
    }
  }
  return batch;
};

// Reconcile the repository-linked design by stable item ID. Duplicates are
// snapshots. A changed footprint never evicts an existing valid design.
export const publication = async (db, id, repo, key, layout, generation, alternatives = []) => {
  const row = await read(db, id);
  if (!row || row.room_key !== key || row.repo_id !== repo) return null;
  const source = split(layout).base;
  const library = row.library ||= initial(layout);
  addOriginal(library, id);
  library.source = source;
  const { slots } = library;
  const update = (slot, base) => {
    const placements = {};
    for (const [item, p] of Object.entries(slot.placements)) if (present(base, item)) placements[item] = p;
    const item = conflict(base, placements, row.room_key);
    if (item) slot.pending = { item, base, placements };
    else {
      Object.assign(slot, { base, placements });
      delete slot.pending;
    }
  };
  // Keep snapshots and renamed slots attached to their source. Never
  // evict a locally saved layout to make room for an imported alternative.
  const active = slots[library.active];
  let home = slots.find(slot => slot.repository === "");
  if (home && !library.retained) update(home, source);
  // Only an omitted reference withdraws a design. Failed reads still
  // carry their file and repository name, never replacement bytes.
  for (let index = slots.length - 1; index >= 0; index--) {
    const slot = slots[index];
    if (!slot.art || alternatives.some(s => s.base.interior &&
        (s.repository === slot.repository || artFile(s) === artFile(slot)))) continue;
    (row.withdrawn ||= []).push(artFile(slot));
    slots.splice(index, 1);
    (row.removed ||= []).push({ action: "delete", index, last: slots.length - 1 });
  }
  if (row.removed) {
    if (!slots.length) {
      home = { name: "Home", repository: "", base: source, placements: {} };
      slots.push(home);
    }
    library.active = slots.indexOf(active);
    if (library.active < 0) {
      library.active = home ? slots.indexOf(home) : 0;
      if (!home || home.pending) library.retained = true;
    }
  }
  let refusal;
  for (const candidate of alternatives) {
    const existing = slots.find(slot => slot.repository === candidate.repository);
    if (candidate.base.interior) {
      if (!candidate.art) continue;
      const linked = slots.find(slot => slot.art && artFile(slot) === artFile(candidate));
      if (linked !== existing || !existing && (candidate.name === library.originalName || slots.some(s => s.name === candidate.name))) {
        refusal = slotConflict;
      } else if (existing) {
        Object.assign(existing.latest || existing, { base: candidate.base, art: candidate.art });
        existing.file = artFile(candidate);
      } else if (slots.length < 3) slots.push(candidate);
      else {
        // The protected build is generated by account, never private
        // furniture. Keep its label and offer it again on the next free
        // slot. Never change an active build to make room for a push.
        const index = slots.findIndex(s => s.base.builtIn);
        if (home && index >= 0 && slots.some(s => s.art) && (library.retained || index !== library.active)) {
          library.originalName = slots[index].name;
          slots[index] = candidate;
        } else refusal = index >= 0 && index === library.active ?
          MAIN_ROOM_PATH + ": select Home or another layout before publishing both interiors." : slotConflict;
      }
    } else if (existing) {
      if (existing.art) refusal = slotConflict;
      else if (!library.retained) update(existing, candidate.base);
    } else if (slots.length < 3 && candidate.name !== library.originalName && !slots.some(slot => slot.name === candidate.name))
      slots.push(candidate);
  }
  // An owner cannot switch away from a quarantined copy in the editor.
  // Publish the corrected primary, keeping the copy private. If Home was
  // deleted or needs repair, retain all slots and use the raw preset.
  if (!library.retained && row.revision && await quarantined(db, row.revision)) {
    if (home && !home.pending) library.active = slots.indexOf(home);
    else library.retained = true;
  }
  review(library);
  const batch = await writes(db, id, row, generation);
  if (refusal) batch.push(db.prepare(`UPDATE character_repos SET error = ?1
    WHERE player_id = ?2 AND sync_id = ?3 AND repo_id = ?4`).bind(refusal, id, generation, repo));
  return batch;
};

const review = library => {
  const index = library.slots.findIndex(slot => slot.pending);
  if (index < 0) delete library.conflict;
  else library.conflict = { ...library.slots[index].pending, index };
};

const named = name => typeof name === "string" && name.trim() === name && name.length > 0 &&
  name.length <= 32 && !/[\u0000-\u001f\u007f]/.test(name);
export const editLayout = async (db, id, body, laptop = false, art = false, env) => {
  const row = await read(db, id);
  if (!row?.layout || row.room_key !== body.room || !Number.isInteger(body.index)) return null;
  const library = row.library, { slots } = library, { action, name, item, position } = body;
  let index = body.index;
  if (roomPilot(env)) {
    const state = await roomChoices(env, row, action === "select", index);
    if (state.version !== body.version) return null;
    if (action === "select") {
      if (!await activate(row, state, index)) return null;
      index = state.slots[index].linked ?? index;
    }
    if (action === "delete" && (slots[index]?.pinned || slots[index]?.repository === "")) return null;
  } else if ((row.version || row.revision) !== body.version) return null;
  if (!slots[index]) return null;
  if (library.retained && action !== "select" && action !== "resolve") return null;
  const slot = slots[index];
  if (slot.art && (!art || !["select", "rename", "delete"].includes(action))) return null;
  if (slot.base.builtIn && action !== "select" && action !== "rename") return null;
  if (originalBuild(id) && slot.repository === "" && action === "delete") return null;
  if (action === "duplicate" || action === "rename") {
    if (!named(name) || name === library.originalName || slots.some(entry => entry.name === name)) return null;
    if (action === "rename") slot.name = name;
    else {
      if (slots.length >= 3) return null;
      slots.push({ name, base: slot.base, placements: slot.placements });
    }
  } else if (action === "delete") {
    if (index === library.active || slots.length === 1) return null;
    if (slot.art) row.withdrawn = [artFile(slot)];
    slots.splice(index, 1);
    if (index < library.active) library.active--;
    review(library);
  } else if (action === "select") {
    if (conflict(slot.base, slot.placements, row.room_key)) return null;
    if (library.retained) {
      const current = split(JSON.parse(row.layout)).base;
      if (!current.builtIn) library.source = current;
      delete library.retained;
      review(library);
    }
    library.active = index;
  } else if (action === "restore") {
    if (index !== library.active) return null;
    const base = slot.repository ? slot.pending?.base || slot.base : library.source;
    Object.assign(slot, { base, placements: {} });
    delete slot.pending;
    review(library);
  } else if (action === "place" || action === "arrange" || action === "resolve") {
    const resolving = action === "resolve", target = resolving ? adjustment(row) : slot;
    if (resolving ? index !== (target?.index ?? 0) || target?.item !== item : index !== library.active) return null;
    if (!resolving && (slot.pending || library.conflict && (library.conflict.index ?? 0) === index)) return null;
    if (!target) return null;
    // Publication and relocation conflicts name ordinary furnishings,
    // including items hidden by the study. Match the editor's repair view.
    const simple = !resolving && globalThis.BL.roomPlacement.simpleStudy(target.base, laptop);
    if (action !== "arrange" && typeof item !== "string") return null;
    const changes = action === "arrange" ? body.changes : { [item]: { position, stored: body.stored } };
    if (!changes || typeof changes !== "object" || Array.isArray(changes) || !Object.keys(changes).length) return null;
    const result = arrange(target.base, target.placements, row.room_key, simple, changes);
    if (result.reason) return null;
    if (target.relocation) slot.placements = result.placements;
    else target.placements = result.placements;
    // A relocation repairs only the private slot. A repository update
    // may still have another conflict to review.
    if (resolving && !target.relocation) {
      const next = conflict(target.base, target.placements, row.room_key);
      if (next) slot.pending = { item: next, base: target.base, placements: target.placements };
      else {
        Object.assign(slot, { base: target.base, placements: target.placements });
        delete slot.pending;
      }
      review(library);
    }
  } else return null;
  const statements = await writes(db, id, row, null, body);
  const [result] = await db.batch(statements);
  if (!result.meta.changes) return null;
  return ownerLayouts(db, id, art, env);
};
