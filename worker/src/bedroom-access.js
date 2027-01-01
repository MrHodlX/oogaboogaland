// Private bedroom permissions. No client-supplied owner, role or door can
// authorize a change. A standing grant alone never changes a door or voice.
import { accountRoom, splitIsland } from "./socket-home.js";
import { bedroomHost, access as bedroomsEnabled } from "./bedroom-features.js";
import { allowed, fromSite, json, readBody, serviceSession } from "./http.js";
import { nearBedroomDoor, refreshBedroomAccess } from "./main-room.js";
import { editing, ownerLayouts } from "./bedroom-layouts.js";
import { bedroomNotice, pushNoticeToRoom, retainNoticeStatements, RETAIN } from "./review-notices.js";

const LIMIT = 64;
const ringing = "NOT EXISTS (SELECT 1 FROM bedroom_settings WHERE player_id = b.player_id AND (knocks = 0 OR dnd = 1))";
const eligible = `p.banned_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM character_blocks WHERE player_id = p.id)`;
const active = `${eligible} AND p.last_login_at > 0`;
const homes = `SELECT b.room_key, b.player_id, p.login, p.display
  FROM bedroom_owners b JOIN players p ON p.id = b.player_id WHERE ${eligible}`;
// Detached claims keep private ownership. Every published door uses the same
// verified repository relationship. A pending import cannot publish a room.
const doors = `${homes} AND EXISTS (SELECT 1 FROM main_room_claims m JOIN character_repos r USING(player_id, repo_id)
    WHERE m.player_id = b.player_id AND m.room_key = b.room_key)`;
export const bedroomOf = (db, id) => db.prepare(`${homes} AND b.player_id = ?`).bind(id).first();

// The common server-side read for doors, interiors and editing. Never send
// other guests along with the requesting player's relation to a room.
export const bedroomAccess = (db, key, id) => db.prepare(`SELECT h.player_id AS owner,
    EXISTS (SELECT 1 FROM bedroom_guests g JOIN players p ON p.id = g.guest
      WHERE g.owner = h.player_id AND g.guest = ?2 AND ${active}) AS guest
  FROM (${homes}) h WHERE h.room_key = ?1`).bind(key, id).first();

const accounts = `SELECT p.id, p.login, p.display, g.owner IS NOT NULL AS granted
  FROM players p LEFT JOIN bedroom_guests g ON g.guest = p.id AND g.owner = ?1
  WHERE p.id <> ?1 AND EXISTS (SELECT 1 FROM (${homes}) WHERE player_id = ?1)`;

// One transient hint for the current owner. Do not settle holds on a bell
// read, echo repository errors or expose private slot names and placements.
const guide = async (db, id) => {
  const row = await db.prepare(`SELECT r.error, m.room_key AS home, l.player_id AS saved,
      h.room_key AS held, b.room_key AS backup, h.expires_at - unixepoch() AS remaining
    FROM players p LEFT JOIN character_repos r ON r.player_id = p.id
    LEFT JOIN main_room_claims m ON m.player_id = p.id AND m.repo_id = r.repo_id
    LEFT JOIN bedroom_layouts l ON l.player_id = m.player_id
    LEFT JOIN main_room_backups b ON b.player_id = p.id AND b.repo_id = r.repo_id
    LEFT JOIN main_room_holds h ON (h.player_id = p.id OR h.room_key = b.room_key) AND h.expires_at > unixepoch()
    WHERE p.id = ? AND ${eligible}`).bind(id).first();
  if (!row) return {};
  const { error, held, backup, remaining, home, saved } = row;
  if (held && backup) return { kind: "backup", room: held, remaining };
  const room = held || home;
  if (error?.includes("main-room/room.json"))
    return { kind: error.includes("main-room/room.json is missing") ? "missing" : "invalid", room, remaining };
  if (error?.startsWith("This door is taken")) return { kind: "door", room, remaining };
  if (error?.startsWith("Room changed during publication")) return { kind: "retry", room };
  if (held) return { kind: "hold", room, remaining };
  if (saved) {
    const library = await ownerLayouts(db, id);
    if (library?.room === home) {
      if (library.conflict) return { kind: library.conflict.relocation ? "fit" : "update", room };
      if (library.retained) return { kind: "retained", room };
    }
  }
  return {};
};

const profile = async (env, id, body) => {
  const db = env.DB;
  const home = await bedroomOf(db, id);
  if (!home) return json({ room: null });
  if (body.login !== undefined) {
    if (typeof body.login !== "string" || !/^[a-z0-9-]{1,39}$/i.test(body.login)) return json({}, 400);
    const target = await db.prepare(`${accounts} AND ${active} AND p.login = ?2 COLLATE NOCASE
      AND (SELECT count(*) FROM players WHERE login = ?2 COLLATE NOCASE) = 1`)
      .bind(id, body.login).first();
    return json({ room: home.room_key, target });
  }
  const query = body.search;
  if (query !== undefined && (typeof query !== "string" || !query.trim() || query.length > 50)) return json({}, 400);
  const rows = query === undefined
    ? db.prepare(`${accounts} AND g.owner = ?1 ORDER BY p.login COLLATE NOCASE LIMIT ${LIMIT}`).bind(id)
    : db.prepare(`${accounts} AND ${active}
        AND (instr(lower(p.login), lower(?2)) OR instr(lower(p.display), lower(?2)))
        ORDER BY lower(p.login) = lower(?2) DESC, p.login COLLATE NOCASE LIMIT 10`).bind(id, query.trim());
  const settings = query === undefined && await db.prepare("SELECT knocks, dnd FROM bedroom_settings WHERE player_id = ?").bind(id).first();
  const result = { room: home.room_key, guests: (await rows.all()).results, knocks: settings?.knocks !== 0 };
  if (query === undefined && bedroomHost(env) === "island-hq") {
    // Opening My Room during a drain also covers a new page or an owner
    // who travelled before a live warning arrived. Never poll both rooms.
    if (env.MOVEMENT_HOST === "drain" && body.checkDoors === true) {
      try { await refreshBedroomAccess(env); }
      catch { result.refreshPending = true; }
    }
    // Missing live switches must not hide the owner's guest list or layouts.
    try { result.privacy = await env.ROOM.getByName("island-hq").bedroomSettings(id, home.room_key); }
    catch { /* Leave controls hidden until the next profile refresh. */ }
  }
  if (settings?.dnd) result.dnd = true;
  if (query === undefined && editing(env)) {
    const library = await ownerLayouts(db, id, false, env);
    if (library?.room === home.room_key) result.saved = {
      names: library.slots.map(slot => slot.name), active: library.retained ? -1 : library.active
    };
  }
  return json(result);
};

// Invoked only on the door authority. The page never names a sender or
// supplies a position. No owner-presence result is returned to the visitor.
export const knockRoom = async (room, visitor, key) => {
  const p = room.players.get(visitor);
  if (!nearBedroomDoor(key, p) || p.ko) return false;
  const db = room.env.DB;
  const [, write, answer] = await db.batch([
    db.prepare("DELETE FROM bedroom_knocks WHERE at <= unixepoch() - 300"),
    db.prepare(`INSERT OR IGNORE INTO bedroom_knocks(visitor, room_key, owner)
      SELECT ?1, ?2, b.player_id FROM (${doors}) b WHERE b.room_key = ?2 AND b.player_id <> ?1 AND ${ringing}
        AND NOT EXISTS (SELECT 1 FROM bedroom_guests WHERE owner = b.player_id AND guest = ?1)
        AND (SELECT count(*) FROM bedroom_knocks WHERE at > unixepoch() - 60 AND owner = b.player_id) < 16`).bind(visitor, key),
    db.prepare("SELECT owner, token, at FROM bedroom_knocks WHERE visitor = ? AND room_key = ?").bind(visitor, key)
  ]);
  if (!write.meta.changes || room.players.get(visitor) !== p || p.ko || !nearBedroomDoor(key, p)) return false;
  const { owner, token, at } = answer.results[0];
  const cue = { t: "bedroom-knock", key, visitor, at };
  for (const q of room.players.values()) if (nearBedroomDoor(key, q, true)) room.send(q.ws, cue);
  const notice = { t: "bedroom-request", key, visitor, at, token, login: p.login };
  if (splitIsland(room.env)) {
    room.background(accountRoom(room.env, owner, room.env.MOVEMENT_HOST === "drain").then(name => {
      if (name && name === room.ctx.id.name) return room.bedroomRequest(owner, notice);
      if (name) return room.env.ROOM.getByName(name).bedroomRequest(owner, notice);
    }).catch(() => {}));
  } else {
    room.bedroomRequest(owner, notice);
    room.background(room.env.ROOM.getByName("emberden-aquarium").bedroomRequest(owner, notice).catch(() => {}));
  }
  return true;
};

const door = async (db, key, id) => {
  const row = await db.prepare(`SELECT b.login, b.player_id = ?2 AS mine, ${ringing}
    AND NOT EXISTS (SELECT 1 FROM bedroom_guests WHERE owner = b.player_id AND guest = ?2) AS knock,
    EXISTS (SELECT 1 FROM bedroom_knocks WHERE visitor = ?2 AND room_key = ?1 AND at > unixepoch() - 300) AS cooling,
    NOT EXISTS (SELECT 1 FROM bedroom_settings WHERE player_id = b.player_id AND dnd = 1) AS swap
    FROM (${doors}) b WHERE b.room_key = ?1`).bind(key, id).first();
  return json({ door: row });
};

export const changeGuest = async (db, id, guest, grant, token = null) => {
  const statement = grant
    ? db.prepare(`INSERT OR IGNORE INTO bedroom_guests(owner, guest)
        SELECT ?1, p.id FROM players p WHERE p.id = ?2 AND p.id <> ?1 AND ${active}
          AND EXISTS (SELECT 1 FROM (${homes}) WHERE player_id = ?1)
          AND (?3 IS NULL OR EXISTS (SELECT 1 FROM bedroom_knocks k JOIN bedroom_owners b
            ON b.room_key = k.room_key AND b.player_id = k.owner WHERE k.owner = ?1 AND k.visitor = ?2
            AND k.token = ?3 AND k.at > unixepoch() - 60 AND ${ringing}))
          AND (SELECT count(*) FROM bedroom_guests WHERE owner = ?1) < ${LIMIT}`)
    : db.prepare(`DELETE FROM bedroom_guests WHERE owner = ?1 AND guest = ?2
        AND EXISTS (SELECT 1 FROM (${homes}) WHERE player_id = ?1)`);
  const write = grant ? statement.bind(id, guest, token) : statement.bind(id, guest);
  if (!grant) return !!(await write.run()).meta.changes;
  const [result] = await db.batch([write, ...retainNoticeStatements(db, guest, Math.floor(Date.now() / 1000))]);
  return !!result.meta.changes;
};

// A surviving original socket has no directory seat. Only a confirmed
// absence during drain can route it to the old proximity check.
export const ringDoor = async (env, visitor, key) => {
  const name = env.MOVEMENT_HOST === "drain" && splitIsland(env) ? await accountRoom(env, visitor, true) : bedroomHost(env);
  if (name !== "island" && name !== "island-hq") return false;
  return env.ROOM.getByName(name).knockBedroom(visitor, key);
};

export const handleBedroom = async (request, env, ctx) => {
  if (!bedroomsEnabled(env) || !env.DB) return json({}, 404);
  if (request.method !== "POST") return json({}, 405, { allow: "POST" });
  if (!fromSite(request, env.SITE_ORIGIN)) return json({}, 403);
  const found = await serviceSession(request, env);
  if (found instanceof Response) return found;
  if (!found) return json({}, 401);
  const id = found.player.id;
  if (!await allowed(env.EQUIPMENT_LIMITER, id + ":bedroom")) return json({}, 429);
  const raw = await readBody(request, 512);
  if (raw === null) return json({}, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({}, 400); }
  // Reject a stale tab after a different player signs in.
  if (body?.account !== id) return json({}, 403);
  try {
    if (body.action === "knocks" && typeof body.enabled === "boolean") {
      const result = await env.DB.prepare(`INSERT INTO bedroom_settings(player_id, knocks)
        SELECT ?1, ?2 WHERE EXISTS (SELECT 1 FROM (${homes}) WHERE player_id = ?1)
        ON CONFLICT(player_id) DO UPDATE SET knocks = excluded.knocks`).bind(id, +body.enabled).run();
      return json({}, result.meta.changes ? 200 : 403);
    }
    if (typeof body.key === "string" && body.key.length <= 40) {
      if (body.action === "privacy-sync" || body.action === "privacy" && bedroomHost(env) === "island-hq") {
        if ((await bedroomOf(env.DB, id))?.room_key !== body.key) return json({}, 403);
        if (body.action === "privacy-sync") {
          // Reload committed settings on both authorities. Never replay a toggle.
          await refreshBedroomAccess(env);
          return json({});
        }
        const { op, on } = body;
        const saved = await env.ROOM.getByName("island-hq").bedroomSettings(id, body.key, { op, on });
        if (saved?.refreshPending) return json({ refreshPending: true }, 503);
        return json({}, saved ? 200 : 409);
      }
      if (body.action === "door") return await door(env.DB, body.key, id);
      if (body.action === "knock") {
        const rang = await ringDoor(env, id, body.key);
        return json({ rang });
      }
    }
    if (body.action === "home") return json({ room: (await bedroomOf(env.DB, id))?.room_key || null });
    if (body.action === "locate" && Number.isSafeInteger(body.notice) && body.notice < -(2 ** 52)) {
      const row = await env.DB.prepare(`SELECT h.room_key AS room FROM bedroom_notices n
        JOIN (${homes}) h ON h.player_id = n.owner WHERE n.id = ?1 AND n.player_id = ?2 AND n.created_at >= ?3`)
        .bind(-(2 ** 52) - body.notice, id, Math.floor(Date.now() / 1000) - RETAIN).first();
      return json({ room: row?.room || null });
    }
    if (body.action === "guide") return json(editing(env) ? await guide(env.DB, id) : {});
    if (body.action === "profile") return await profile(env, id, body);
    const answer = body.action === "accept" || body.action === "decline";
    if (answer && (typeof body.token !== "string" || !/^[a-f0-9]{32}$/.test(body.token))) return json({}, 400);
    if ((answer || body.action === "grant" || body.action === "remove") && Number.isSafeInteger(body.guest) && body.guest > 0) {
      if (body.action === "decline") {
        await env.DB.prepare("UPDATE bedroom_knocks SET token = NULL WHERE owner = ? AND visitor = ? AND token = ?")
          .bind(id, body.guest, body.token).run();
        return json({});
      }
      const grant = body.action !== "remove";
      const changed = await changeGuest(env.DB, id, body.guest, grant, answer ? body.token : null);
      // A retry after a lost RPC also repairs a stale admission snapshot.
      if (changed || body.action === "remove") {
        try { await refreshBedroomAccess(env); }
        catch { return json({ refreshPending: changed }, 503); }
      }
      if (changed && grant && env.ROOM) {
        ctx.waitUntil(bedroomNotice(env.DB, body.guest, id)
          .then(n => n && pushNoticeToRoom(env, body.guest, n)).catch(() => {}));
      }
      return json({ changed }, changed ? 200 : 409);
    }
    return json({}, 400);
  } catch { return json({}, 503); }
};
