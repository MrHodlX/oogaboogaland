// Private Ooga+ terms and profile consent. Times are UTC milliseconds.
// The issuer keeps the returned binding with the order. Event delivery can only update it.
const identifier = value => Number.isSafeInteger(value) && value > 0;
const timestamp = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
const reference = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);

/** Bind a trusted, opaque order or redemption reference once. A conflicting retry cannot retarget it. */
export const bindTerm = async (db, { playerId, origin, source, offer }) => {
  const months = offer === "monthly-v1" ? 1 : offer === "annual-v1" ? 12 : 0;
  if (!identifier(playerId) || !reference(origin) || !months || source !== "payment" && source !== "gift")
    throw new TypeError("Invalid Ooga+ term");
  // An identical retry returns the original ID in the same statement, without touching either event.
  const id = await db.prepare(`INSERT INTO ooga_plus_terms (player_id, origin, source, offer, months)
    VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(origin) DO UPDATE SET origin = excluded.origin
    WHERE player_id = ?1 AND source = ?3 AND offer = ?4 AND months = ?5 RETURNING id`)
    .bind(playerId, origin, source, offer, months).first("id");
  if (!identifier(id)) throw new Error("Conflicting Ooga+ term");
  return { id, playerId, origin };
};

/** Each fact is write-once. A reversal can arrive before the grant. An identical retry succeeds. */
export const recordTermEvent = async (db, { id, playerId, origin }, kind, at) => {
  if (!identifier(id) || !identifier(playerId) || !reference(origin) || !timestamp(at)
      || kind !== "grant" && kind !== "reverse") throw new TypeError("Invalid Ooga+ event");
  const sql = kind === "grant"
    ? `UPDATE ooga_plus_terms SET granted_at = ?4 WHERE id = ?1 AND player_id = ?2 AND origin = ?3
        AND (granted_at IS NULL OR granted_at = ?4) AND (reversed_at IS NULL OR reversed_at >= ?4)`
    : `UPDATE ooga_plus_terms SET reversed_at = ?4 WHERE id = ?1 AND player_id = ?2 AND origin = ?3
        AND (reversed_at IS NULL OR reversed_at = ?4) AND (granted_at IS NULL OR granted_at <= ?4)`;
  const result = await db.prepare(sql).bind(id, playerId, origin, at).run();
  if (result.meta.changes !== 1) throw new Error("Missing or conflicting Ooga+ event");
};

// Bound the single database snapshot. Never interpret an incomplete history as a lapse.
const MAX_TERMS = 1200;

/** Replay effective grants in settlement order. Only a gap moves the original day and time. */
export const readCoverage = async (db, playerId, now = Date.now()) => {
  if (!identifier(playerId) || !timestamp(now)) throw new TypeError("Invalid Ooga+ lookup");
  const { results } = await db.prepare(`SELECT granted_at, months FROM ooga_plus_terms
    WHERE player_id = ?1 AND granted_at <= ?2 AND (reversed_at IS NULL OR reversed_at > ?2)
    ORDER BY granted_at, id LIMIT ?3`).bind(playerId, now, MAX_TERMS + 1).all();
  if (results.length > MAX_TERMS) throw new RangeError("Ooga+ history exceeds snapshot limit");
  return coverageOf(results, now);
};

// Always add to the original day, even after a short month.
const anniversary = (date, since, months) => {
  date.setTime(since);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
  const at = date.setUTCDate(Math.min(day, date.getUTCDate()));
  if (!timestamp(at)) throw new RangeError("Ooga+ term out of range");
  return at;
};

// Paid and gift terms reset on the coverage anniversary, including annual terms.
// Independently eligible hosts without coverage use UTC calendar months.
export const hostingMonth = (since, now) => {
  const date = new Date(now);
  if (since === null) {
    date.setUTCDate(1);
    since = date.setUTCHours(0, 0, 0, 0);
  }
  const anchor = new Date(since);
  let n = (date.getUTCFullYear() - anchor.getUTCFullYear()) * 12 + date.getUTCMonth() - anchor.getUTCMonth();
  if (anniversary(date, since, n) > now) n--;
  return { start: anniversary(date, since, n), reset: anniversary(date, since, n + 1) };
};

// A change of grant can move the next boundary earlier. Carried usage clears at
// the first new boundary at or after its original reset, even if no one starts again.
export const hostingReset = (since, reset, row) => row?.reset_at > reset
  ? hostingMonth(since, row.reset_at - 1).reset : reset;

// The private menu can read a snapshot, never the reservation or its identifiers.
export const readHostingUsage = async (db, id, now, since) => {
  const { start, reset } = hostingMonth(since, now);
  const { results } = await db.prepare(`SELECT action, limit_ms, limit_bytes, used_ms, used_bytes, reset_at,
      CASE WHEN closed = 0 AND stop_at > ?2 THEN stop_at END AS stop
    FROM ooga_plus_hosting WHERE player_id = ?1 AND period_start <= ?2 AND reset_at > ?3
      AND action <> 'suite.host' ORDER BY action`).bind(id, now, start).all();
  return results.map(row => {
    const ms = row.limit_ms - row.used_ms, bytes = row.limit_bytes - row.used_bytes;
    return { action: row.action, ms, bytes, resetAt: hostingReset(since, reset, row), stopAt: row.stop,
      low: ms <= row.limit_ms / 10 || bytes <= row.limit_bytes / 10 };
  });
};

const coverageOf = (results, now) => {
  let since = null, paidThrough = null, months = 0;
  const end = new Date(0);
  for (const term of results) {
    if (paidThrough === null || term.granted_at > paidThrough) {
      since = term.granted_at;
      months = 0;
    }
    months += term.months;
    paidThrough = anniversary(end, since, months);
  }
  const active = paidThrough !== null && now < paidThrough;
  return { active, since: active ? since : null, paidThrough };
};

// The public switch also needs the private control so owners can withdraw consent.
export const profileDatesEnabled = env => env.OOGA_PLUS_ACCOUNT === "1" && env.OOGA_PLUS_PROFILE === "1";

export const readVisibility = async (db, id) => {
  const row = await db.prepare("SELECT visible, revision FROM ooga_plus_visibility WHERE player_id = ?").bind(id).first();
  return { visible: row?.visible === 1, revision: row?.revision ?? 0 };
};

// The first writer must still find an absent row. An old revision never overwrites a newer choice.
export const saveVisibility = async (db, id, visible, revision) => {
  const result = revision === 0
    ? await db.prepare("INSERT INTO ooga_plus_visibility (player_id, visible, revision) VALUES (?, ?, 1) ON CONFLICT DO NOTHING")
      .bind(id, +visible).run()
    : await db.prepare("UPDATE ooga_plus_visibility SET visible = ?, revision = revision + 1 WHERE player_id = ? AND revision = ?")
      .bind(+visible, id, revision).run();
  return result.meta.changes === 1;
};

// Recheck the profile's owner, consent and grants together. Never expose the
// lookup result itself or let a missing migration break a public profile.
export const publicMemberSince = async (db, id, login, now = Date.now()) => {
  const { results } = await db.prepare(`SELECT t.granted_at, t.months
    FROM ooga_plus_visibility v JOIN players p ON p.id = v.player_id
    JOIN ooga_plus_terms t ON t.player_id = v.player_id
    WHERE v.player_id = ?1 AND v.visible = 1 AND p.banned_at IS NULL AND p.login = ?2
      AND t.granted_at <= ?3 AND (t.reversed_at IS NULL OR t.reversed_at > ?3)
    ORDER BY t.granted_at, t.id LIMIT ?4`).bind(id, login, now, MAX_TERMS + 1).all();
  if (!results.length || results.length > MAX_TERMS) return null;
  const { since } = coverageOf(results, now);
  return since === null ? null : new Date(since).toISOString().slice(0, 7);
};
