// One account's private copies. Only the Worker chooses source bytes and limits.
// A primary is a preference. Only an explicit wear action changes a publication.
import { allowed, fromSite, getSessionFromRequest, json, readBody } from "./http.js";
import { randomToken } from "./crypto.js";
import { designConfig, readCopy } from "./ooga-design-storage.js";
import { acknowledgeTransition, transitionReport } from "./ooga-plus-transitions.js";
import { createOogaPlusAccess } from "./ooga-plus-access.js";
import { designSources, validModel } from "./ooga-design-sources.js";
import { bodyPilot, outfitPilot, transitionPilot } from "./appearance-revisions.js";
import { announce, canWear, wearProblem } from "./character-repos.js";
import { bodyChoices, bodyWrites, tryBody } from "./ooga-plus-bodies.js";

const PART = 256 * 1024;
const changed = () => json({ error: "refresh library" }, 409);
const unavailable = () => json({ error: "unavailable" }, 503);
const invalid = () => json({ error: "invalid choice" }, 400);

// Bind source reads to the same session, manifest, room and moderation decisions
// at commit. A relink, edit, ban or sign-out during validation loses the race.
const snapshot = `SELECT json_array(p.login, o.token, r.repo_id, r.head, r.sync_id, r.outfits,
    m.room_key, m.repo_id, m.layout, l.version, d.stamp, a.version,
    (SELECT revision FROM player_equipment WHERE player_id = p.id),
    EXISTS(SELECT 1 FROM main_room_holds WHERE room_key = m.room_key),
    (SELECT json_group_array(json_array(handle, digest, movements, pets))
      FROM character_published WHERE player_id = p.id)) AS stamp
  FROM players p JOIN sessions s ON s.player_id = p.id
  LEFT JOIN appearance_owners o ON o.player_id = p.id
  LEFT JOIN character_repos r ON r.player_id = p.id
  LEFT JOIN main_room_claims m ON m.player_id = p.id
  LEFT JOIN bedroom_layouts l ON l.player_id = p.id
  LEFT JOIN ooga_libraries a ON a.player_id = p.id
  JOIN appearance_decisions d ON d.id = 1
  WHERE p.id = ?1 AND p.login = ?2 AND p.banned_at IS NULL
    AND s.token_hash = ?3 AND s.expires_at > unixepoch()
    AND NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id = p.id)`;

// All statements run in one D1 batch. The fresh version is also the receipt
// for every dependent write, including each part and removal of an old copy.
const save = async (db, args, stamp, action, item, replace, bytes, writes) => {
  const id = args[0], version = randomToken();
  const batch = [db.prepare(`INSERT INTO ooga_libraries(player_id, version)
    SELECT ?1, ?5 WHERE (${snapshot}) = ?4 ${action === "wearBody" || action === "wearPet" ? "AND " + canWear : ""}
    ON CONFLICT(player_id) DO UPDATE SET version = excluded.version`).bind(...args, stamp, version)];
  const won = "EXISTS (SELECT 1 FROM ooga_libraries WHERE player_id = ?1 AND version = ?2)";
  const remove = action === "delete" ? item : replace;
  if (remove) batch.push(db.prepare(`DELETE FROM ooga_designs WHERE player_id = ?1 AND id = ?3 AND ${won}`)
    .bind(id, version, remove.id));
  if (action === "import") {
    batch.push(db.prepare(`INSERT INTO ooga_designs(player_id, id, kind, repo_id, source, name, revision, digest, bytes, chosen)
      SELECT ?1, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11 WHERE ${won}`)
      .bind(id, version, item.id, item.kind, item.repo, item.source, item.name, item.revision, item.digest,
        bytes.length, replace?.chosen || 0));
    for (let offset = 0; offset < bytes.length; offset += PART) {
      batch.push(db.prepare(`INSERT INTO ooga_design_parts(player_id, design, part, data)
        SELECT ?1, ?3, ?4, ?5 WHERE ${won}`).bind(id, version, item.id, offset / PART, bytes.slice(offset, offset + PART)));
    }
  } else if (action === "select") {
    batch.push(db.prepare(`UPDATE ooga_designs SET chosen = 0 WHERE player_id = ?1 AND kind = ?3 AND chosen = 1 AND ${won}`)
      .bind(id, version, item.kind));
    batch.push(db.prepare(`UPDATE ooga_designs SET chosen = 1 WHERE player_id = ?1 AND id = ?3 AND ${won}`)
      .bind(id, version, item.id));
  }
  if (writes) batch.push(...writes(db, id, version, won));
  const [commit] = await db.batch(batch);
  return commit.meta.changes === 1 ? json({ version, id: item.id }) : changed();
};

const command = async (request, bodies, pets, outfits, report) => {
  const raw = await readBody(request, 1024);
  if (raw === null) return json({ error: "too large" }, 413);
  let data;
  try { data = JSON.parse(raw); } catch { return invalid(); }
  const token = value => typeof value === "string" && /^[a-zA-Z0-9_-]{43}$/.test(value);
  if (!data || data.version !== null && !token(data.version)) return invalid();
  if (bodies && (data.action === "tryBody" || data.action === "wearBody" ||
      pets && (data.action === "tryPet" || data.action === "wearPet"))) {
    const reset = pets && data.reset === true && data.id === null && (data.action === "tryBody" || data.action === "wearBody");
    if (data.id !== null && !token(data.id) || typeof data.receipt !== "string" ||
        !/^[a-f0-9]{64}$/.test(data.receipt) || Object.keys(data).length !== (reset ? 5 : 4)) return invalid();
  } else if (outfits && data.action === "tryOutfit") {
    if (!token(data.id) || typeof data.head !== "string" || !/^[a-f0-9]{40}$/.test(data.head) ||
        !Number.isSafeInteger(data.revision) || data.revision < 0 || Object.keys(data).length !== 5) return invalid();
  } else if (report && (data.action === "acknowledge" || data.action === "exportSource")) {
    const key = data.action === "acknowledge" ? data.receipt : data.source;
    if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key) || Object.keys(data).length !== 3) return invalid();
  } else if (data.action === "import") {
    const named = Object.hasOwn(data, "label");
    if (named && (!bodies || typeof data.label !== "string" || data.label.length > 32 ||
        !/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._'’-]*$/u.test(data.label) || data.label !== data.label.trim())) return invalid();
    if (typeof data.source !== "string" || !/^[a-f0-9]{64}$/.test(data.source) ||
        (Object.hasOwn(data, "replace") && !token(data.replace)) ||
        Object.keys(data).length !== 3 + Number(!!data.replace) + Number(named)) return invalid();
  } else if (!["select", "preview", "export", "delete"].includes(data.action) ||
      !token(data.id) || Object.keys(data).length !== 3) return invalid();
  return data;
};

const download = text => new Response(text, { headers: { "content-disposition": 'attachment; filename="design.json"',
  "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });

const library = async (env, found, op, config, report) => {
  const db = env.DB, owner = found.player.id;
  const args = [owner, found.player.login, found.session.token_hash];
  const current = () => db.prepare(snapshot).bind(...args).first("stamp");
  const stamp = await current();
  if (!stamp) return json({ error: "forbidden" }, 403);
  const version = await db.prepare("SELECT version FROM ooga_libraries WHERE player_id = ?").bind(owner).first("version");
  if (op && op.version !== version) return changed();
  const bodies = bodyPilot(env), switchBody = op && ["tryBody", "wearBody", "tryPet", "wearPet"].includes(op.action);
  const { results: items } = await db.prepare(`SELECT id, kind, repo_id, source, name, revision, digest, bytes, chosen,
      ${bodies || report ? "label," : ""}
      EXISTS (SELECT 1 FROM appearance_quarantine q WHERE q.revision = c.revision) AS blocked
    FROM ooga_designs c WHERE player_id = ? ORDER BY kind, id`).bind(owner).all();
  const item = op && items.find(row => row.id === op.id);
  if (op && !switchBody && !["import", "exportSource", "acknowledge"].includes(op.action) && !item)
    return json({ error: "not found" }, 404);
  if (op?.action === "delete") return save(db, args, stamp, op.action, item);

  // A withdrawn source cannot be previewed or selected. The original
  // account can still download its own unblocked copy or remove it.
  if (op?.action === "export") {
    if (item.blocked) return changed();
    const text = await readCopy(db, owner, item);
    if (!text) return unavailable();
    if (await current() !== stamp) return changed();
    return download(text);
  }
  const catalog = await designSources(env, found);
  const { sources, repository } = catalog;
  const acknowledge = op?.action === "acknowledge";
  const state = bodies && (!op || switchBody || acknowledge) && await bodyChoices(env, found.player, catalog, items);
  if (switchBody) {
    const target = await tryBody(env, found.player, state, op);
    if (!target || await current() !== stamp) return changed();
    if (op.action === "tryBody" || op.action === "tryPet") return json({ model: target.data, digest: target.digest,
      ...(target.digest === (state.row.worn || state.source.digest) ? { unchanged: true } : null) });
    const writes = await bodyWrites(state, target);
    if (!writes) return changed();
    const reply = await save(db, args, stamp, op.action, op, null, null, writes);
    if (!reply.ok) {
      const error = await wearProblem(env, owner);
      return error ? json({ error }, 409) : reply;
    }
    await announce(env, [{ handle: state.row.handle, digest: target.digest }]);
    return reply;
  }
  const matches = (row, choice) => row.repo_id === repository && row.source === choice.source && row.kind === choice.kind;
  const model = row => row.kind === "oogas" || row.kind === "pets";
  const available = row => !row.blocked && sources.some(choice => matches(row, choice) &&
    (row.digest === choice.digest || model(row) && row.name === choice.name));
  if (op?.action === "exportSource") {
    const choice = sources.find(row => row.key === op.source);
    if (!choice || model(choice) && !validModel(env, found.player, choice, choice.text) || await current() !== stamp)
      return changed();
    return download(choice.text);
  }
  const copies = items.filter(available);
  const choices = copies.filter(row => row.kind === "outfits");
  const first = choices.findIndex(row => row.chosen);
  if (first > 0) choices.unshift(...choices.splice(first, 1));
  let transition;
  if (report && (!op || acknowledge)) {
    // An incomplete rehearsal cannot turn a member into a free player,
    // start retention or interrupt existing export and selection routes.
    try { transition = await transitionReport(env, owner, version, catalog, state, copies, choices); }
    catch { transition = null; }
    if (acknowledge) {
      if (!transition) return unavailable();
      if (op.receipt !== transition.receipt || await current() !== stamp) return changed();
      return await acknowledgeTransition(db, snapshot, args, stamp, transition) ? json({ reviewed: true }) : changed();
    }
  }
  // Only verified named copies are presets. An equipped look doesn't
  // identify a preset, since different names can have identical gear.
  let presets, selectable;
  if (op?.action === "tryOutfit" && item.kind !== "outfits") return invalid();
  if (outfitPilot(env) && (!op || item?.kind === "outfits" && ["preview", "tryOutfit"].includes(op.action))) {
    const { head, revision } = await db.prepare(`SELECT r.head, coalesce(e.revision, 0) AS revision
      FROM character_repos r LEFT JOIN player_equipment e USING (player_id) WHERE r.player_id = ?`)
      .bind(owner).first() || {};
    if (op?.action === "tryOutfit" && (op.head !== head || op.revision !== revision)) return changed();
    const action = "library.outfits";
    const access = createOogaPlusAccess({ version: 1, enabled: [action], team: config.team });
    const decision = await access(env, owner, action, { ownerId: owner, eligible: true });
    const limit = decision.state === "allow" ? decision.limit : 0;
    if (transition && limit !== transition.categories.outfits.limit) transition = null;
    selectable = choices.slice(0, limit);
    if (op && !selectable.includes(item)) return !limit ? unavailable() : changed();
    presets = { head, limit };
  }
  if (!op) {
    if (await current() !== stamp) return changed();
    return json({ version, presets, transition, ...(state ? { bodies: state.bodies.menu, pets: state.companions?.menu } : null),
      sources: sources.map(choice => {
        // An old moderation decision can hold a private copy even after
        // a move or republish makes its linked original independently valid.
        const copy = (presets || report) && items.find(row => matches(row, choice) && row.digest === choice.digest);
        return { key: choice.key, name: choice.name, kind: choice.kind,
          ...(presets || report ? { saved: !!copy } : null),
          ...(report && copy?.blocked ? { exportOnly: true } : null) };
      }),
      items: items.map(row => ({ id: row.id, kind: row.kind, name: row.name, bytes: row.bytes,
        ...(presets || report ? { label: row.label || (row.kind === "outfits" ? row.name : row.name + " · " + row.digest.slice(0, 8)),
          selectable: presets && row.kind === "outfits" ? selectable.includes(row) : undefined } : null),
        primary: !!row.chosen, available: copies.includes(row), exportable: !row.blocked })) });
  }
  const importing = op.action === "import";
  const choice = importing ? sources.find(row => row.key === op.source) : item;
  if (!choice || item && !available(item)) return changed();
  if (op.label && !(choice.kind === "oogas" && choice.source === "primary" ||
      env.OOGA_PLUS_PETS === "1" && choice.kind === "pets" && choice.source === "primary/original")) return invalid();
  const text = importing ? choice.text : await readCopy(db, owner, item);
  if (!text) return unavailable();
  if (model(choice) && !validModel(env, found.player, choice, text)) return changed();
  if (op.action === "preview" || op.action === "tryOutfit") {
    if (await current() !== stamp) return changed();
    return json(JSON.parse(text));
  }

  const { kind } = choice, action = "library." + kind;
  const access = createOogaPlusAccess({ version: 1, enabled: [action], team: config.team });
  const decision = await access(env, owner, action, { ownerId: owner, eligible: true });
  if (decision.state !== "allow") return decision.state === "retry" ? unavailable() : changed();
  const replace = op.replace && items.find(row => row.id === op.replace && row.kind === kind);
  if (op.replace && !replace) return changed();
  const count = items.filter(row => row.kind === kind && row !== replace).length;
  if (!importing) {
    if (count > decision.limit && !item.chosen) return json({ error: "limit" }, 409);
    return save(db, args, stamp, op.action, item);
  }
  if (items.some(row => matches(row, choice) && row.digest === choice.digest)) return changed();
  const bytes = new TextEncoder().encode(text);
  const total = items.reduce((sum, row) => sum + (row === replace ? 0 : row.bytes), 0);
  if (count >= decision.limit || total + bytes.length > config.bytes) return json({ error: "limit" }, 409);
  const copy = { ...choice, id: randomToken(), repo: repository };
  const name = op.label && ((db, id, version, won) => [
    db.prepare(`UPDATE ooga_designs SET label = ?4 WHERE player_id = ?1 AND id = ?3 AND ${won}`)
      .bind(id, version, copy.id, op.label)
  ]);
  return save(db, args, stamp, op.action, copy, replace, bytes, name);
};

export const handleDesigns = async (request, env, url) => {
  const config = designConfig(env);
  if (!config) return json({ error: "not found" }, 404);
  if (request.method !== "GET" && request.method !== "POST")
    return json({ error: "method not allowed" }, 405, { allow: "GET, POST" });
  if (url.search || !fromSite(request, env.SITE_ORIGIN)) return json({ error: "forbidden" }, 403);
  try {
    const found = await getSessionFromRequest(request, env, true);
    if (!found) return json({ error: "unauthenticated" }, 401);
    if (request.headers.get("x-obl-player") !== String(found.player.id)) return json({ error: "account changed" }, 409);
    if (!await allowed(env.CHARACTER_READ_LIMITER, "library:" + found.player.id)) return json({ error: "rate limited" }, 429);
    const report = transitionPilot(env) && request.headers.get("x-obl-transition") === "1";
    const op = request.method === "POST" ? await command(request, bodyPilot(env), env.OOGA_PLUS_PETS === "1", outfitPilot(env), report) : null;
    if (op instanceof Response) return op;
    return await library(env, found, op, config, report);
  } catch { return unavailable(); }
};
