// Server-only. A host service supplies its authenticated payer, opaque session and measured
// delivery. Never accept a ticket, limit, viewer count or usage report from a client.
import { createOogaPlusAccess } from "./ooga-plus-access.js";
import { hostingMonth, hostingReset, readCoverage } from "./ooga-plus.js";
import "../../src/js/chat-policy.js";

const WINDOW = 30000, IDLE = 60000, SETTLE = 5000;
const positive = n => Number.isSafeInteger(n) && n > 0;
const host = key => positive(key?.id) && typeof key.session === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(key.session);
const actions = new Set(["chat.host", "stream.host", "screen.host", "suite.host"]);
const deny = Object.freeze({ state: "deny" }), retry = Object.freeze({ state: "retry" });
const full = Object.freeze({ state: "full" }), spent = Object.freeze({ state: "exhausted" });

// Limits are deployment inputs. The pilot cannot raise the existing directory ceilings.
const valid = (action, rule) => {
  if (!positive(rule.slots)) return false;
  if (action === "suite.host") return true;
  if (![rule.ms, rule.bytes, rule.windowBytes, rule.viewers].every(positive)) return false;
  if (action === "chat.host") return rule.slots <= globalThis.BL.chatPolicy.CHATS_MAX;
  if (action === "stream.host") return rule.slots <= 2 && rule.viewers <= 25;
  return action === "screen.host" && rule.viewers <= 4;
};
const lookup = (db, key) => db.prepare("SELECT * FROM ooga_plus_hosting WHERE player_id = ? AND action = ?")
  .bind(key.id, key.action).first();

// Check capacity and replace the expected window together in one D1 statement. A delivery
// or close racing this write changes the snapshot. A losing writer must reread it.
const reserveSQL = `INSERT INTO ooga_plus_hosting
  (player_id, action, session, lease, request_key, started_at, stop_at, viewers, idle_since,
   period_start, reset_at, limit_ms, limit_bytes, used_ms, used_bytes, reserved_bytes, sent_ms, sent_bytes, closed)
  SELECT ?1, ?2, ?3, ?4, ?21, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, 0, 0, 0
  WHERE EXISTS (SELECT 1 FROM players WHERE id = ?1 AND banned_at IS NULL)
    AND (?5 IS NULL OR EXISTS (SELECT 1 FROM ooga_plus_hosting WHERE player_id = ?1 AND action = ?2 AND lease = ?5
      AND closed = ?17 AND used_ms = ?18 AND used_bytes = ?19))
    AND (SELECT COUNT(*) FROM ooga_plus_hosting WHERE closed = 0 AND stop_at > ?6 AND action = ?2 AND player_id <> ?1) < ?20
    AND NOT EXISTS (SELECT 1 FROM ooga_plus_hosting WHERE session = ?3 AND player_id <> ?1)
    AND NOT EXISTS (SELECT 1 FROM ooga_plus_hosting WHERE player_id = ?1 AND action <> ?2 AND closed = 0 AND stop_at > ?6
      AND ((action IN ('stream.host','screen.host') AND ?2 IN ('stream.host','screen.host'))
        OR (action IN ('chat.host','stream.host') AND ?2 IN ('chat.host','stream.host') AND session <> ?3)))
  ON CONFLICT(player_id, action) DO UPDATE SET session = excluded.session, lease = excluded.lease,
    request_key = excluded.request_key, started_at = excluded.started_at, stop_at = excluded.stop_at,
    viewers = excluded.viewers, idle_since = excluded.idle_since,
    period_start = excluded.period_start, reset_at = excluded.reset_at,
    limit_ms = excluded.limit_ms, limit_bytes = excluded.limit_bytes,
    used_ms = excluded.used_ms, used_bytes = excluded.used_bytes, reserved_bytes = excluded.reserved_bytes,
    sent_ms = 0, sent_bytes = 0, closed = 0
  WHERE ooga_plus_hosting.lease = ?5 RETURNING *`;

const granted = row => ({
  state: "reserved", id: row.player_id, action: row.action, session: row.session, lease: row.lease,
  stopAt: row.stop_at, viewers: row.viewers, bytes: row.reserved_bytes - row.sent_bytes,
  sentMs: row.sent_ms, sentBytes: row.sent_bytes,
});

export const createHostingMeter = ({ version, limits = {}, team, clock = Date.now } = {}) => {
  const rules = new Map();
  if (version === 1) for (const [action, rule] of Object.entries(limits)) {
    if (!actions.has(action) || !rule || !valid(action, rule)) throw new TypeError("Invalid hosting limits");
    rules.set(action, { ...rule });
  }
  const access = createOogaPlusAccess({ version, enabled: rules.keys(), team, clock });

  // Preview does not consume anything. An admission must present this exact snapshot.
  // Subsequent windows use the preceding reservation as their ticket.
  const check = async (env, key, context, start) => {
    if (!host(key) || !actions.has(key.action)) return deny;
    const { id, action, session } = key, rule = rules.get(action);
    if (!rule) return { state: "existing" };
    const media = action !== "suite.host", viewers = context?.viewers;
    if (!Number.isSafeInteger(viewers) || viewers < 0 || viewers > (media ? rule.viewers : 0)) return deny;
    const now = clock(), db = env.DB;
    const { since, paidThrough } = await readCoverage(db, id, now);
    const { start: period, reset } = hostingMonth(since, now);
    const permission = await access(env, id, action, context);
    if (permission.state !== "allow") return permission;
    const row = await lookup(db, key);
    // A delayed permission check cannot bring back an expired reservation.
    const checked = clock();
    if (checked < now || checked >= reset || row && now < row.started_at) return retry;
    const live = row && !row.closed && row.stop_at > checked;
    const previous = row?.lease ?? null;
    const renew = start && key.state === "reserved";
    // The prior lease guards the write. Two fresh admissions after disconnect
    // can observe the same lease as a delayed renewal, so each needs a distinct retry key.
    const request = renew ? "renew:" + key.lease : "open:" + key.request;
    if (start) {
      if (!renew && (key.state !== "preview" || !key.request || !positive(key.validUntil) || key.validUntil <= checked)) return deny;
      if (row && row.session === session && row.request_key === request) {
        if (!live || row.viewers !== viewers) return deny;
        return granted(row);
      }
      if (previous !== key.lease) return retry;
    }
    if (renew) {
      if (!live || row.session !== session) return deny;
    } else if (live) return deny;
    // A change of grant while this period is open must not mint a second allowance.
    const carry = row && row.reset_at > period;
    const ms = carry ? row.used_ms : 0, bytes = carry ? row.used_bytes : 0;
    const left = media ? rule.ms - ms : WINDOW, data = media ? rule.bytes - bytes : 0;
    if (media && (left <= 0 || data <= 0)) return spent;
    // The platform slot is already free. Keep this payer's row until the sender
    // seals its last counters or its final reporting deadline has passed.
    if (!renew && row && !row.closed && row.viewers && checked <= row.stop_at + SETTLE) return retry;
    const resetAt = hostingReset(since, reset, row);
    if (!start) return { state: "preview", id, action, session, request: crypto.randomUUID(), lease: previous, validUntil: Math.min(now + WINDOW, reset),
      ms: media ? left : null, bytes: media ? data : null, resetAt,
      low: media && (left <= rule.ms / 10 || data <= rule.bytes / 10) };
    // A muted host may be delivering gameplay to the same chat. Only the
    // server's settled video window can keep idle voice open, without a debit.
    const active = row?.sent_ms || action === "chat.host" && context.videoDelivered === true;
    const idle = renew && !active ? row.idle_since : checked;
    const stop = Math.min(checked + Math.min(WINDOW, left), reset, since === null ? reset : paidThrough, media ? idle + IDLE : Infinity);
    if (stop <= checked) return deny;
    const result = await db.prepare(reserveSQL).bind(id, action, session, crypto.randomUUID(), previous, checked, stop,
      viewers, idle, period, resetAt, media ? rule.ms : 0, media ? rule.bytes : 0, ms, bytes,
      media && viewers ? Math.min(rule.windowBytes, data) : 0, row?.closed ?? 0,
      row?.used_ms ?? 0, row?.used_bytes ?? 0, rule.slots, request).first();
    if (!result) return full;
    return clock() < stop ? granted(result) : retry;
  };
  const run = async (env, key, context, start) => {
    try { return await check(env, key, context, start); } catch { return retry; }
  };

  // Each trusted sender commits cumulative delivered wall time and total outbound bytes
  // for this window. Retries add zero. A late report can never debit a replacement.
  // A final report closes delivery. Only its arrival may be late, never the media.
  const deliver = async (db, key, ms, bytes, final = false) => {
    if (key?.state !== "reserved" || !positive(ms) || !positive(bytes)) return false;
    const now = clock();
    const result = await db.prepare(`UPDATE ooga_plus_hosting SET used_ms = used_ms + (?5 - sent_ms),
        used_bytes = used_bytes + (?6 - sent_bytes), sent_ms = ?5, sent_bytes = ?6, closed = ?8
      WHERE player_id = ?1 AND action = ?2 AND session = ?3 AND lease = ?4 AND viewers > 0
        AND (closed = 0 OR (?8 = 1 AND sent_ms = ?5 AND sent_bytes = ?6))
        AND ?7 >= started_at AND ?7 <= stop_at + ?9 AND ?5 BETWEEN sent_ms AND MIN(?7, stop_at) - started_at
        AND ?6 BETWEEN sent_bytes AND reserved_bytes`)
      .bind(key.id, key.action, key.session, key.lease, ms, bytes, now, final ? 1 : 0, final ? SETTLE : 0).run();
    return result.meta.changes === 1;
  };
  // Stop/disconnect needs no fresh grant. Timeouts free the slot without a timer.
  const close = async (db, key) => {
    if (key?.state !== "reserved") return false;
    const result = await db.prepare(`UPDATE ooga_plus_hosting SET closed = 1
      WHERE player_id = ? AND action = ? AND session = ? AND lease = ?`)
      .bind(key.id, key.action, key.session, key.lease).run();
    return result.meta.changes === 1;
  };
  return { preview: (env, key, context) => run(env, key, context, false),
    reserve: (env, ticket, context) => run(env, ticket, context, true), deliver, close };
};
