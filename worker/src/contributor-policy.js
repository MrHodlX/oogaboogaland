// Shared by the merge-time character generator and the Worker's sign-in fallback.
// Oogatron is the authority; never infer an identity from a display name or email.
import "../../src/js/contributor-identities.js";
export const STATS_URL = "https://oogatron.wickedsmartbitcoin.workers.dev/v2/stats";
export const MAX_CHARACTERS = 128;
export const LOGIN = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
// Oogatron currently includes AI author aliases as ordinary logins. Keep exact
// exclusions here (not substring guesses: a human may have "bot" in their name).
export const EXCLUDED = new Set(["claude", "codex", "copilot", "cursoragent", "github-actions", "dependabot", "renovate"]);
// Cursor Agent is a GitHub User rather than a GitHub Bot. The ID also covers account renames.
const CURSOR_AGENT_ID = 199161495;
export const excludedContributor = (login, id) => id === CURSOR_AGENT_ID || id === String(CURSOR_AGENT_ID)
  || typeof login === "string" && EXCLUDED.has(login.toLowerCase());
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const time = (value) => typeof value === "string" && ISO.test(value) ? Date.parse(value) : NaN;

export const contributorRows = (stats, now = Date.now()) => {
  const generated = time(stats?.meta?.generated_at);
  if (stats?.meta?.schema_version !== 3 || stats.meta.org?.toLowerCase() !== "oogaboogax"
    || !Number.isFinite(generated) || generated > now + 60000 || now - generated > 86400000
    || !Array.isArray(stats.contributors) || stats.contributors.length > 4096) throw new Error("Invalid or stale Oogatron contributor snapshot");
  stats = globalThis.BL.contributorIdentities.normalizeStats(stats, now);
  const rows = new Map();
  for (const row of stats.contributors) {
    if (!row || typeof row.login !== "string" || !LOGIN.test(row.login) || row.login.includes("--")) continue;
    const handle = row.login.toLowerCase();
    if (!(Number.isSafeInteger(row.counts?.commits) && row.counts.commits >= 1) && !globalThis.BL.contributorIdentities.CREDITED.has(handle)) continue;
    if (excludedContributor(handle) || row.is_bot === true || row.isBot === true
      || row.type !== undefined && row.type !== "User") continue;
    const first = time(row.first_seen_at), last = time(row.last_seen_at);
    if (!Number.isFinite(first) || !Number.isFinite(last) || first <= 0 || first > last || last > now) continue;
    const joined = Math.floor(first / 1000), lastCommit = Math.floor(last / 1000);
    const previous = rows.get(handle);
    if (previous) {
      previous.joined = Math.min(previous.joined, joined);
      previous.lastCommit = Math.max(previous.lastCommit, lastCommit);
    } else rows.set(handle, { handle, joined, lastCommit });
  }
  // Somebody credited by hand may have done nothing in public (a private security report): the day of it stands in.
  for (const [handle, day] of globalThis.BL.contributorIdentities.CREDITED) {
    const credited = time(day + "T00:00:00Z") / 1000;
    if (!excludedContributor(handle) && !rows.has(handle) && credited * 1000 <= now) rows.set(handle, { handle, joined: credited, lastCommit: credited });
  }
  return [...rows.values()].sort((a, b) => a.handle < b.handle ? -1 : a.handle > b.handle ? 1 : 0);
};

// A Worker cannot fetch another of its own account's workers.dev addresses, so the island reaches Oogatron through
// its `OOGATRON` service binding; without one (tests, the merge-time generator) a lookup keeps its own fetcher.
export const oogatron = (env) => env?.OOGATRON && typeof env.OOGATRON.fetch === "function"
  ? (input, init) => env.OOGATRON.fetch(input, init) : undefined;

export const readContributorSnapshot = async (fetcher = fetch) => {
  // (a timer cleared once read, not AbortSignal.timeout, whose own would keep a Durable Object awake the whole 4 s)
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 4000);
  try { return await readStats(await fetcher(STATS_URL, { headers: { accept: "application/json" }, signal: stop.signal })); }
  finally { clearTimeout(timer); }
};
const readStats = async (response) => {
  if (!response.ok) throw new Error(`Oogatron returned ${response.status}`);
  // Bound the body while reading it, not after allocating an arbitrarily large response.
  const reader = response.body.getReader(), chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2 * 1024 * 1024) throw new Error("Oogatron snapshot is too large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
};

// One bounded cache per Worker isolate. Signed-in operations and opted-in
// membership dates share the same owner check. The feed receives no identity.
// Failed refreshes retain verified rows only until their snapshot is 24 hours old.
// Unknown logins still fail closed; bundled owners never need this lookup.
// A refresh is one request's work that others wait on: cancelled with that request it never settles, so past
// `PENDING_MS` nobody waits for it and the next look starts another.
const PENDING_MS = 8000;
const within = (promise, ms) => {
  let timer;
  return Promise.race([promise, new Promise((resolve) => { timer = setTimeout(resolve, ms); })]).finally(() => clearTimeout(timer));
};
export const createContributorLookup = (fetcher = fetch, clock = Date.now, patience = PENDING_MS) => {
  let rows = new Map(), until = 0, expires = 0, pending = null, pendingAt = 0;
  const look = async (login, via) => {
    if (typeof login !== "string" || !LOGIN.test(login)) return null;
    if (pending && clock() - pendingAt >= patience) pending = null;
    if (clock() >= until && !pending) { pendingAt = clock(); pending = (async () => {
      try {
        const snapshot = await readContributorSnapshot(via || fetcher);
        rows = new Map(contributorRows(snapshot, clock()).map((row) => [row.handle, row]));
        expires = time(snapshot.meta.generated_at) + 86400000;
        until = clock() + 60000;
      } catch {
        if (clock() >= expires) rows.clear();
        until = clock() + 15000;
      } finally { pending = null; }
    })(); }
    if (pending) await within(pending, patience);
    return clock() < expires ? rows.get(login.toLowerCase()) || null : null;
  };
  // Whether a null from the last look means "not a contributor" (a verified snapshot is held) or "could not tell".
  look.fresh = () => clock() < expires;
  return look;
};

// The generated cast owns its handles, including aliases. A GitHub account with an
// alias's spelling cannot obtain a temporary character under somebody else's name.
export const createOwnedCharacterLookup = (cast, lookup = createContributorLookup()) => {
  const owners = new Map(), handles = new Set();
  for (const row of cast) {
    handles.add(row.handle.toLowerCase());
    owners.set(String(row.github_login || row.handle).toLowerCase(), {
      handle: row.handle, joined: Math.floor(Date.parse(row.joined_at) / 1000),
      lastCommit: Math.floor(Date.parse(row.last_commit_at) / 1000),
    });
  }
  // Only a valid login with no reserved name or pinned account can join as a newcomer.
  // A missing contribution snapshot leaves that decision open without denying a bundled owner.
  const check = async (login, id, via) => {
    if (typeof login !== "string" || !LOGIN.test(login) || login.includes("--") || excludedContributor(login, id))
      return { character: null, fresh: true };
    const account = globalThis.BL.accountIdentities.accountForId(id);
    if (account) return { character: owners.get(account.handle.toLowerCase()) || null, fresh: true };
    const key = login.toLowerCase(), own = owners.get(key);
    if (own) return { character: globalThis.BL.accountIdentities.accountForHandle(key) ? null : own, fresh: true };
    if (handles.has(key)) return { character: null, fresh: true };
    const character = await lookup(login, via);
    return character ? { character, fresh: true } : { character: null, fresh: owned.fresh(), open: true };
  };
  const owned = async (login, id, via) => (await check(login, id, via)).character;
  owned.check = check;
  // Ooga Chat's capability answer (worker/src/chat-capability.js) tells "ineligible" from "unknown" by this.
  owned.fresh = () => typeof lookup.fresh === "function" ? lookup.fresh() : true;
  return owned;
};
