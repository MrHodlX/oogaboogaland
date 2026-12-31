// Sign-in helpers and real routes with fixture D1 and identity responses: no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { cookieNames, parseCookies, serializeCookie } from "../src/cookies.js";
import { randomToken, sameString, sha256Hex } from "../src/crypto.js";
import { isExpired, needsTouch, publicPlayer, sanitizeDisplay, TOUCH_SECONDS } from "../src/db.js";
import { routeFixture } from "./routes.mjs";

const { fromSite, safeNext, handleApi } = routeFixture();
const DOT_NEXT = ["/.//evil.example", "/%2e//evil.example", "/a/..//evil.example", "/a/%2E%2e//evil.example",
  "/a/b/../..//evil.example", "/.//evil.example?next=/lightning#room"];

test("tokens are 32 random bytes in base64url and never repeat", () => {
  const a = randomToken(), b = randomToken();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, b);
});

test("session hashes are stable SHA-256 hex", async () => {
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("state comparison needs an exact string", () => {
  assert.ok(sameString("abc", "abc"));
  assert.ok(!sameString("abc", "abd"));
  assert.ok(!sameString("abc", "abcd"));
  assert.ok(!sameString(null, "abc"));
});

test("next accepts only same-site paths", () => {
  assert.equal(safeNext("/"), "/");
  assert.equal(safeNext("/?scene=lab&debug=1"), "/?scene=lab&debug=1");
  assert.equal(safeNext("/a/../lightning?view=hall#room"), "/a/../lightning?view=hall#room");
  for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com", "javascript:alert(1)", "evil", "/a\nb", "/a\\b", null, "/" + "x".repeat(600), ...DOT_NEXT]) {
    assert.equal(safeNext(bad), "/", String(bad));
  }
});

test("cookies: parsed by name, first wins, __Host- only on https", () => {
  const jar = parseCookies("a=1; obl_session=tok; a=2; broken; =x");
  assert.equal(jar.get("a"), "1");
  assert.equal(jar.get("obl_session"), "tok");
  assert.equal(cookieNames("https://obl.ruleswithoutrulers.com").session, "__Host-obl_session");
  assert.equal(cookieNames("http://localhost:8787").session, "obl_session");
  assert.equal(serializeCookie("n", "v", { maxAge: 60, secure: true }), "n=v; Path=/; HttpOnly; SameSite=Lax; Max-Age=60; Secure");
  assert.ok(!serializeCookie("n", "", { maxAge: 0, secure: false }).includes("Secure"));
});

test("state-changing requests must come from the site", () => {
  const site = "https://obl.ruleswithoutrulers.com";
  const req = (headers) => new Request(`${site}/auth/logout`, { method: "POST", headers });
  assert.ok(fromSite(req({ origin: site }), site));
  assert.ok(!fromSite(req({ origin: "https://evil.com" }), site));
  assert.ok(fromSite(req({ "sec-fetch-site": "same-origin" }), site));
  assert.ok(!fromSite(req({ "sec-fetch-site": "cross-site" }), site));
  assert.ok(!fromSite(req({}), site));
});

test("sessions expire at their time and are touched at most every ten minutes", () => {
  assert.ok(isExpired({ expires_at: 100 }, 100));
  assert.ok(!isExpired({ expires_at: 101 }, 100));
  assert.ok(needsTouch({ last_used_at: null }, 100));
  assert.ok(!needsTouch({ last_used_at: 100 }, 100 + TOUCH_SECONDS - 1));
  assert.ok(needsTouch({ last_used_at: 100 }, 100 + TOUCH_SECONDS));
});

test("display names take Unicode letters and symbols, 3-24 UTF-16 units, never angle brackets or controls", () => {
  assert.equal(sanitizeDisplay("  Ooga   Booga!  "), "Ooga Booga!");
  assert.equal(sanitizeDisplay("<script>x</script>"), "scriptx/script");
  assert.equal(sanitizeDisplay("₿itcoin Ooga"), "₿itcoin Ooga");
  assert.equal(sanitizeDisplay("Zoë 🍌 Ünal"), "Zoë 🍌 Ünal");
  assert.equal(sanitizeDisplay("Zoe\u0308"), "Zoë", "kept in NFC");
  assert.equal(sanitizeDisplay("a\u202eb\u200bc"), "abc", "direction and invisible characters dropped");
  assert.equal(sanitizeDisplay("\u3164\u3164\u3164"), null, "Hangul fillers are blank, not letters");
  assert.equal(sanitizeDisplay("Oo\u2800\u034f\u115f\u1160\uffa0ga"), "Ooga", "blank symbols and fillers dropped");
  assert.equal(sanitizeDisplay("Oo\u200dga"), "Ooga", "a joiner inside a word is dropped");
  assert.equal(sanitizeDisplay("\ufe0f\ufe0f\ufe0f"), null, "variation selectors alone are blank");
  assert.equal(sanitizeDisplay("Oo\ufe0f\ufe00\u17b4\u180b\u{e0100}ga"), "Ooga", "invisible marks inside a word are dropped");
  assert.equal(sanitizeDisplay("\u2764\ufe0f Ooga 1\ufe0f\u20e3"), "\u2764\ufe0f Ooga 1\ufe0f\u20e3", "an emoji keeps its U+FE0F");
  assert.equal(sanitizeDisplay("Zoë \u{1f469}\u200d\u{1f4bb} \u{1f3f3}\ufe0f\u200d\u{1f308} \u{1f469}\u{1f3fd}\u200d\u{1f680}"), "Zoë \u{1f469}\u200d\u{1f4bb} \u{1f3f3}\ufe0f\u200d\u{1f308} \u{1f469}\u{1f3fd}\u200d\u{1f680}", "joined emoji stay whole");
  assert.equal(sanitizeDisplay("x".repeat(23) + "🍌"), "x".repeat(23), "a cut never splits a surrogate pair");
  assert.equal(sanitizeDisplay("ab"), null);
  assert.equal(sanitizeDisplay(null), null);
  assert.equal(sanitizeDisplay("x".repeat(40)).length, 24);
});

test("the page never receives the avatar url or ban fields", () => {
  const p = publicPlayer({ id: 1, login: "ooga", display: null, avatar_url: "https://x", look: "{\"bald\":true}", created_at: 5, banned_at: null });
  assert.deepEqual(p, { id: 1, login: "ooga", display: "ooga", look: { bald: true }, createdAt: 5 });
  assert.equal(publicPlayer({ id: 1, login: "o", look: "[1]" }).look, null);
  assert.equal(publicPlayer({ id: 1, login: "o", look: "{bad" }).look, null);
});

test("the page takes real donations only from a Worker with the bananapayserver binding, asks Tess's questions only of one with her key, and follows hosted games only on one with GAMES", async () => {
  const me = async (env) => (await handleApi(new Request("https://site.test/api/me"), { SITE_ORIGIN: "https://site.test", ...env }, new URL("https://site.test/api/me"))).json();
  assert.deepEqual(await me({}), { player: null, character: null, donations: false, tess: false, highscores: false, highscoreSnapshots: false, arcadePlays: false, connectionReports: false, reviews: false, games: [], equipment: false, characterRepos: false });
  assert.deepEqual(await me({ DONATIONS: {} }), { player: null, character: null, donations: true, tess: false, highscores: false, highscoreSnapshots: false, arcadePlays: false, connectionReports: false, reviews: false, games: [], equipment: false, characterRepos: false });
  assert.deepEqual(await me({ ANTHROPIC_API_KEY: "sk-test" }), { player: null, character: null, donations: false, tess: true, highscores: false, highscoreSnapshots: false, arcadePlays: false, connectionReports: false, reviews: false, games: [], equipment: false, characterRepos: false });
  assert.equal((await me({ DB: {} })).highscores, true);
  assert.equal((await me({ EQUIPMENT_ENABLED: "1" })).equipment, true, "only explicit rollout advertises equipment");
  assert.equal((await me({ DB: {}, CONNECTION_REPORT_LIMITER: {} })).connectionReports, true, "reports require both storage and a limiter");
  assert.equal((await me({ DB: {} })).connectionReports, false, "reports fail closed without a limiter");
  assert.equal((await me({ DB: {} })).reviews, true, "review notices need storage alone");
  assert.deepEqual((await me({ GAMES: {} })).games, ["island", "keep", "poker", "blackjack", "slots", "ghost-hunt", "arcade-live"], "a Worker with the GAMES binding names the games it hosts");
});

test("a D1 failure is never reported as signed out, and a failed session stamp is no failure at all", async () => {
  const token = "session-token", cookie = `${cookieNames("https://site.test").session}=${token}`;
  const request = () => new Request("https://site.test/api/me", { headers: { cookie } }), url = new URL("https://site.test/api/me");
  const failing = { prepare: () => ({ bind: () => ({ first: async () => { throw new Error("D1_ERROR"); } }) }) };
  const down = await handleApi(request(), { SITE_ORIGIN: "https://site.test", DB: failing }, url);
  assert.equal(down.status, 503, "the page asks again rather than believing it is signed out");
  const player = { id: 7, login: "ooga-dev", banned_at: null, created_at: 1, token_hash: "h", expires_at: 4102444800, last_used_at: 1 };
  let stamps = 0;
  const unstamped = { prepare: () => ({ bind: () => ({ first: async () => player }) }), batch: async () => { stamps++; throw new Error("D1_ERROR"); } };
  const body = await (await handleApi(request(), { SITE_ORIGIN: "https://site.test", DB: unstamped }, url)).json();
  assert.equal(stamps, 1);
  assert.equal(body.player && body.player.login, "ooga-dev", "only the last-used stamp failed");
});

const SITE = "https://site.test", FAR = 4102444800;
const CAST = [{ handle: "Cave-Name", github_login: "real-owner",
  joined_at: "2026-09-01T00:00:00Z", last_commit_at: "2026-10-01T00:00:00Z" }];
const database = (login, id = 123) => {
  const writes = [], player = { id, login, banned_at: null, created_at: 1,
    token_hash: "h", expires_at: FAR, last_used_at: FAR };
  return { writes, prepare: (sql) => ({ bind: (...values) => ({ sql, values,
    first: async () => player, run: async () => { writes.push({ sql, values }); return {}; } }) }),
  batch: async (statements) => { writes.push(...statements); return []; } };
};
const requestFor = (path, method = "GET", extra = {}) => new Request(SITE + path, {
  method, headers: { origin: SITE, cookie: "__Host-obl_session=held", ...extra },
});
const callbackFor = (next = "/") => new Request(`${SITE}/auth/callback?code=code&state=held`, {
  headers: { cookie: `__Host-obl_oauth=held.${btoa(encodeURIComponent(next))}` },
});
const github = (login, id = 123) => async (url) => {
  if (url === "https://github.com/login/oauth/access_token") return Response.json({ access_token: "token" });
  assert.equal(url, "https://api.github.com/user");
  return Response.json({ id, login, type: "User" });
};

test("OAuth rejects nonowners without account writes and returns only to same-site destinations after URL normalization", async () => {
  for (const login of ["visitor", "cave-name"]) for (const next of ["/", ...DOT_NEXT, "/a/../lightning?view=hall&signin=old#room"]) {
    let lookups = 0, dbCalls = 0;
    const routes = routeFixture({ cast: CAST, fetcher: github(login), lookup: async (name) => {
      lookups++;
      return name === "cave-name" ? { handle: name, joined: 1, lastCommit: 2 } : null;
    } });
    const request = callbackFor(next), response = await routes.handleAuth(request, { SITE_ORIGIN: SITE,
      DB: { prepare: () => { dbCalls++; throw new Error("Rejected sign-in reached D1"); } } }, new URL(request.url));
    assert.equal(response.status, 302);
    const location = response.headers.get("location");
    assert.equal(location, next.startsWith("/a/../lightning") ? "/lightning?view=hall&signin=contributor-required#room" : "/?signin=contributor-required");
    assert.equal(new URL(location, SITE).origin, SITE, next);
    assert.match(response.headers.get("set-cookie"), /__Host-obl_oauth=;.*Max-Age=0/);
    assert.ok(!response.headers.get("set-cookie").includes("__Host-obl_session="));
    assert.equal(dbCalls, 0);
    assert.equal(lookups, login === "visitor" ? 1 : 0);
  }
});

test("OAuth admits bundled owners during an upstream outage and verified temporary owners", async () => {
  for (const login of ["REAL-OWNER", "new-ooga"]) {
    let lookups = 0;
    const routes = routeFixture({ cast: CAST, fetcher: github(login), lookup: async (name) => {
      lookups++;
      if (name !== "new-ooga") throw new Error("Bundled owner consulted unavailable Oogatron");
      return { handle: "new-ooga", joined: 1, lastCommit: 2 };
    } });
    const DB = database(login), request = callbackFor();
    const response = await routes.handleAuth(request, { SITE_ORIGIN: SITE, DB }, new URL(request.url));
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "/");
    assert.match(response.headers.get("set-cookie"), /__Host-obl_session=[A-Za-z0-9_-]{43}/);
    assert.equal(DB.writes.length, 2);
    assert.match(DB.writes[0].sql, /INSERT INTO players/);
    assert.match(DB.writes[1].sql, /INSERT INTO sessions/);
    assert.equal(lookups, login === "new-ooga" ? 1 : 0);
  }
});

test("old nonowner sessions receive no identity and cannot reach account, room or voice operations", async () => {
  const { worker } = routeFixture({ cast: CAST });
  for (const login of ["visitor", "cave-name"]) {
    const DB = database(login), env = { SITE_ORIGIN: SITE, DB,
      ROOM: { getByName: () => { throw new Error("Ineligible session reached the room binding"); } } };
    assert.deepEqual(await (await worker.fetch(requestFor("/api/me"), env)).json(), { player: null, character: null, donations: false, tess: false, highscores: true, highscoreSnapshots: true, arcadePlays: true, connectionReports: false, reviews: true, games: [], equipment: false, characterRepos: false });
    assert.equal((await worker.fetch(requestFor("/api/me", "PATCH"), env)).status, 401);
    assert.equal((await worker.fetch(requestFor("/room", "GET", { upgrade: "websocket", "x-player-contributor": "1" }), env)).status, 401);
    assert.equal((await worker.fetch(requestFor("/api/voice/publish", "POST"), env)).status, 401);
    assert.equal(DB.writes.length, 0);
  }
});

test("TURN capability and the dedicated mint limit apply only to eligible sessions", async () => {
  const { worker } = routeFixture({ cast: CAST });
  const keys = [];
  const env = { SITE_ORIGIN: SITE, DB: database("real-owner"), REALTIME_APP_ID: "app", REALTIME_SECRET: "fixture",
    REALTIME_TURN_KEY_ID: "key", REALTIME_TURN_TOKEN: "fixture",
    VOICE_LIMITER: { limit: () => { throw new Error("Used the signalling limiter"); } },
    VOICE_ICE_LIMITER: { limit: async ({ key }) => { keys.push(key); return { success: false }; } },
    ROOM: { getByName: () => { throw new Error("A limited request reached the room"); } } };
  const me = async (current) => (await worker.fetch(requestFor("/api/me"), current)).json();
  assert.equal((await me(env)).voiceTurn, true);
  assert.equal((await me({ ...env, REALTIME_TURN_TOKEN: "" })).voiceTurn, undefined);
  assert.equal((await me({ ...env, DB: database("visitor") })).voiceTurn, undefined);
  assert.equal((await worker.fetch(requestFor("/api/voice/ice", "POST"), env)).status, 429);
  assert.deepEqual(keys, ["123"]);
});

test("regression: no two rate limiters share a namespace, in a Worker or across the account's Workers", () => {
  // Limiters with one namespace_id share counters: the TURN mint limiter once took CONNECTION_REPORT_LIMITER's.
  const root = new URL("../../", import.meta.url), owner = new Map();
  const files = readdirSync(root).filter((f) => /^wrangler\..+\.jsonc$/.test(f));
  assert.ok(files.includes("wrangler.staging.jsonc") && files.includes("wrangler.production.jsonc"));
  for (const file of files) {
    const config = JSON.parse(readFileSync(new URL(file, root), "utf8").replace(/^\s*\/\/.*$/gm, ""));
    for (const { name, namespace_id: id } of config.ratelimits || []) {
      assert.ok(!owner.has(id), `${file} ${name} reuses namespace ${id} of ${owner.get(id)}`);
      owner.set(id, `${file} ${name}`);
    }
  }
});

test("eligible sessions share one character check with the API and strip forged room identity headers", async () => {
  let lookups = 0, forwarded = null;
  const row = { handle: "new-ooga", joined: 1, lastCommit: 2 };
  const { worker } = routeFixture({ cast: CAST, lookup: async () => { lookups++; return row; } });
  const env = { SITE_ORIGIN: SITE, DB: database("new-ooga"), ROOM: { getByName: () => ({ fetch: async (request) => {
    forwarded = request;
    return new Response("accepted");
  } }) } };
  const me = await (await worker.fetch(requestFor("/api/me"), env)).json();
  assert.equal(me.player.login, "new-ooga");
  assert.deepEqual(me.character, row);
  assert.equal(lookups, 1, "/api/me reuses the session's verified character");
  assert.equal((await worker.fetch(requestFor("/room", "GET", { upgrade: "websocket", "x-player-login": "victim",
    "x-player-id": "999", "x-player-extra": "spoof", "x-player-contributor": "0" }), env)).status, 200);
  assert.equal(lookups, 2, "/room performs only its central session check");
  assert.equal(forwarded.headers.get("x-player-login"), "new-ooga");
  assert.equal(forwarded.headers.get("x-player-id"), "123");
  assert.equal(forwarded.headers.get("x-player-contributor"), "1");
  assert.equal(forwarded.headers.get("x-player-extra"), null);
});

test("formerly eligible visitors can clear their own sessions or delete their account, with same-site checks", async () => {
  const { worker } = routeFixture({ cast: CAST });
  for (const [path, method] of [["/auth/logout?all=1", "POST"], ["/api/me", "DELETE"]]) {
    const DB = database("visitor"), env = { SITE_ORIGIN: SITE, DB };
    assert.equal((await worker.fetch(requestFor(path, method, { origin: "https://elsewhere.test" }), env)).status, 403);
    assert.equal(DB.writes.length, 0);
    const response = await worker.fetch(requestFor(path, method), env);
    assert.equal(response.status, 204);
    assert.match(response.headers.get("set-cookie"), /__Host-obl_session=;.*Max-Age=0/);
    assert.match(DB.writes[0].sql, /DELETE FROM sessions WHERE player_id/);
    assert.equal(DB.writes[0].values[0], 123);
    if (method === "DELETE") assert.match(DB.writes[1].sql, /DELETE FROM players WHERE id/);
  }
});


test("OAuth and existing sessions use the verified account ID across the rename", async () => {
  const cast = [{ ...CAST[0], handle: "Bitclank-Bill", github_login: "Bitclank-Bill" }];
  for (const login of ["Bitcoin-Bill", "Bitclank-Bill"]) {
    const routes = routeFixture({ cast, fetcher: github(login,185141343) });
    const DB = database(login,185141343), env = { SITE_ORIGIN: SITE, DB };
    const request = callbackFor();
    assert.equal((await routes.handleAuth(request,env,new URL(request.url))).status,302);
    const me = await (await routes.worker.fetch(requestFor("/api/me"),env)).json();
    assert.equal(me.player.id,185141343);
    assert.equal(me.character.handle,"Bitclank-Bill");
  }
  const routes = routeFixture({ cast, fetcher: github("Bitcoin-Bill",99) });
  const request = callbackFor(), DB = database("Bitcoin-Bill",99);
  assert.match((await routes.handleAuth(request,{ SITE_ORIGIN:SITE,DB },new URL(request.url))).headers.get("location"),/contributor-required/);
  assert.equal(DB.writes.length,0);
});

test("a database identity collision returns a recoverable response without creating a session", async () => {
  const routes = routeFixture({ cast:CAST,fetcher:github("real-owner") });
  let calls=0;
  const DB = { prepare: () => { calls++; return { bind: () => ({ run: async () => { throw new Error("D1_ERROR: identity collision"); } }) }; } };
  const request=callbackFor(),response=await routes.handleAuth(request,{ SITE_ORIGIN:SITE,DB },new URL(request.url));
  assert.equal(response.status,409); assert.equal(calls,1);
  assert.ok(!response.headers.get("set-cookie").includes("__Host-obl_session="));
});

test("a hosted game's socket reaches only a game and venue the Worker names, as the session's player", async () => {
  let named = null, forwarded = null, options;
  const { worker } = routeFixture({ cast: CAST, lookup: async (name) => name === "new-ooga" ? { handle: "new-ooga", joined: 1, lastCommit: 2 } : null });
  const GAMES = { idFromName: (name) => { named = name; return { name }; },
    get: (id, opts) => { options = opts; return { fetch: async (request) => { forwarded = request; return new Response("accepted"); } }; } };
  const env = { SITE_ORIGIN: SITE, DB: database("new-ooga"), GAMES }, ws = { upgrade: "websocket" };
  assert.equal((await worker.fetch(requestFor("/game/ghost-hunt/arena"), env)).status, 426, "a socket only");
  for (const path of ["/game/ghost-hunt/lobby", "/game/rally/arena", "/game/ghost-hunt/arena/more", "/game/ghost-hunt"]) {
    assert.equal((await worker.fetch(requestFor(path, "GET", ws), env)).status, 404, path);
  }
  assert.equal((await worker.fetch(requestFor("/game/ghost-hunt/arena", "GET", ws), { ...env, GAMES: undefined })).status, 404, "nor without the binding");
  assert.equal((await worker.fetch(requestFor("/game/ghost-hunt/arena", "GET", ws), { ...env, DB: database("visitor") })).status, 401, "signed in with an Ooga only");
  assert.equal((await worker.fetch(requestFor("/game/ghost-hunt/arena", "GET", ws), { ...env, GAME_LIMITER: { limit: async () => ({ success: false }) } })).status, 429);
  assert.equal(named, null, "none of those reached an object");
  const forged = { ...ws, "x-player-id": "999", "x-player-login": "victim", "x-game-name": "ghost-hunt:other:v1" };
  assert.equal((await worker.fetch(requestFor("/game/ghost-hunt/arena", "GET", forged), { ...env, GAME_LOCATION_HINT: "enam" })).status, 200);
  assert.equal(named, "ghost-hunt:arena:v1", "one object for the game and venue, by the registry's name");
  assert.deepEqual(options, { locationHint: "enam" });
  assert.equal(forwarded.headers.get("x-game-name"), "ghost-hunt:arena:v1");
  assert.equal(forwarded.headers.get("x-player-id"), "123");
  assert.equal(forwarded.headers.get("x-player-login"), "new-ooga");
});
