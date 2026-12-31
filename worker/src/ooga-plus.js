// Private Ooga+ terms. No routes or authorization decisions. Times are UTC milliseconds.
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
  let since = null, paidThrough = null, months = 0;
  const end = new Date(0);
  for (const term of results) {
    if (paidThrough === null || term.granted_at > paidThrough) {
      since = term.granted_at;
      months = 0;
    }
    months += term.months;
    end.setTime(since);
    const day = end.getUTCDate();
    end.setUTCMonth(end.getUTCMonth() + months + 1, 0);
    paidThrough = end.setUTCDate(Math.min(day, end.getUTCDate()));
    if (!timestamp(paidThrough)) throw new RangeError("Ooga+ term out of range");
  }
  const active = paidThrough !== null && now < paidThrough;
  return { active, since: active ? since : null, paidThrough };
};
