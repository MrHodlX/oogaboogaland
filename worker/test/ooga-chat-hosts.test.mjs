// Hosted chats (docs/ooga-chat-hosts.md) through their objects on a fake host: starting one in the directory, a chat's
// socket (protocol 2), a request answered, an invite taken up, a host's mute, removal, co-hosts' limits, the host's hold
// and succession, the end, one voice an account across chats, and the bridge reaching only a live chat.
// The voice and gameplay pilots exercise both signed routes with an in-memory meter and simulated senders.
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryD1, readJsonc } from "./cloudflare-host.mjs";
import { readFileSync } from "node:fs";
import { generateKeyPairSync, verify } from "node:crypto";

const NodeResponse = globalThis.Response;
globalThis.Response = class extends NodeResponse {
  constructor(body, init = {}) {
    if (init && init.status === 101) { super(null, { status: 200 }); Object.defineProperty(this, "status", { value: 101 }); this.webSocket = init.webSocket; }
    else super(body, init);
  }
};
const socket = () => ({
  sent: [], readyState: 1, attachment: null, closed: null,
  send(text) { this.sent.push(JSON.parse(text)); },
  close(code, reason) { this.readyState = 3; this.closed = { code, reason }; },
  serializeAttachment(value) { this.attachment = value === null ? null : structuredClone(value); },
  deserializeAttachment() { return this.attachment; },
  accept() {},
});
// Closing the server's half closes the page's, as the runtime does, so a refusal's code reaches the check.
globalThis.WebSocketPair = class { constructor() { const client = socket(), server = socket(); const close = server.close; server.close = (code, reason) => { close.call(server, code, reason); client.close(code, reason); }; this[0] = client; this[1] = server; } };
globalThis.WebSocketRequestResponsePair = class {};

const { Audience, CHAT_PROTOCOL, QUIET_MS, SILENT_MS, SWEEP_MS, LATE_MS, CLOSE, chatName } = await import("../src/audience.js");
const { ChatDirectory, startChat, chatTitle, CHATS_MAX, START_GAP_MS } = await import("../src/chat-directory.js");
const { syncChatHosts, hostAccess, ROSTER_MAX_AGE_MS } = await import("../src/chat-host-roster.js");
const { HOST_HOLD_MS, INVITE_MS, STAGE_HOLD_MS } = await import("../src/chat-roles.js");
const { bridgeFetch } = await import("../src/chat-bridge.js");
const { BRIDGE_VERSION } = await import("../src/chat-bridge-protocol.js");

let now = 1_000_000;
const realNow = Date.now;
Date.now = () => now;

const fakeCtx = () => {
  const storage = new Map(), sockets = [], tasks = [];
  let alarm = null;
  return {
    storage: { get: async (key) => structuredClone(storage.get(key)),
      put: async (key, value) => { if (typeof key === "object") for (const [k, v] of Object.entries(key)) storage.set(k, structuredClone(v)); else storage.set(key, structuredClone(value)); },
      delete: async (key) => Array.isArray(key) ? key.filter((k) => storage.delete(k)).length : storage.delete(key),
      list: async ({ prefix }) => new Map([...storage].filter(([key]) => key.startsWith(prefix)).map(([key, value]) => [key, structuredClone(value)])),
      getAlarm: async () => alarm, setAlarm: async (at) => { alarm = at; } },
    setWebSocketAutoResponse() {}, waitUntil: (task) => tasks.push(task),
    blockConcurrencyWhile(fn) { this.ready = fn(); return this.ready; },
    acceptWebSocket: (ws, tags) => { ws.tags = tags; sockets.push(ws); },
    getWebSockets: () => sockets.filter((ws) => ws.readyState <= 2),
    // Every open page pings as the clock runs (the runtime answers for the object), unless a check stops one (`silentAt`).
    getWebSocketAutoResponseTimestamp: (ws) => ws.readyState === 1 ? new Date(ws.silentAt ?? now) : null,
    tasks, get alarm() { return alarm; },
  };
};

// One world: a directory and as many chat objects as are asked for, wired to each other by name.
const islandDb = () => memoryD1(new URL("../migrations/", import.meta.url));
const fixtures = islandDb();
for (const id of [1, 2, 3, 4, ...Array.from({ length: CHATS_MAX }, (_, i) => 100 + i)])
  fixtures.raw.prepare("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (?, 1, 'fixture')").run(id);
const world = async (DB = fixtures, pilot) => {
  const objects = new Map();
  const env = { OOGA_CHAT_FEATURES: "bridge,chats", ENVIRONMENT: "staging", ...pilot };
  const dirCtx = fakeCtx();
  const directory = new ChatDirectory(dirCtx, { ...env, DB });
  await dirCtx.ready;
  env.CHATS = { getByName: () => directory };
  env.AUDIENCE = { getByName: (name) => {
    if (!objects.has(name)) {
      const ctx = fakeCtx();
      const a = new Audience(ctx, env);
      a.contributorFor = Object.assign(async (login) => (["amy", "bea"].includes(login) ? { handle: login } : null), { fresh: () => true });
      // As the runtime holds every call until the constructor's blockConcurrencyWhile has finished.
      const held = new Proxy(a, { get: (t, k) => typeof t[k] === "function" ? async (...args) => { await ctx.ready; return t[k](...args); } : t[k] });
      objects.set(name, { a, ctx, held });
    }
    return objects.get(name).held;
  } };
  const settle = async () => { for (const { ctx } of objects.values()) { await ctx.ready; while (ctx.tasks.length) await ctx.tasks.shift(); } };
  return { env, directory, objects, settle };
};

const who = (n, extra = {}) => ({ principal: `pr_${String(n).padStart(22, "a")}`, provider: n >= 9 ? "x" : "github", providerUserId: String(n),
  login: ["", "amy", "bea", "cyd", "dot"][n] || `p${n}`, display: `P${n}`, avatar: null, eligible: n <= 2, sessionExpiresAt: now + 3600000, ...extra });
const idOf = (n) => `${n >= 9 ? "x" : "gh"}:${n}`;
const host = (n) => ({ id: idOf(n), login: who(n).login, display: who(n).display, character: null });

const connect = async (w, chat, n, extra = {}) => {
  const a = w.env.AUDIENCE.getByName(chatName(chat));
  await w.objects.get(chatName(chat)).ctx.ready;
  const before = new Set(a.sockets.keys());
  const res = await a.fetch(new Request(`https://audience.invalid/connect?chat=${chat}`, { headers: { upgrade: "websocket", "x-audience-principal": JSON.stringify(who(n, extra)) } }));
  const connId = [...a.sockets.keys()].find((k) => !before.has(k));
  const ws = connId ? a.sockets.get(connId) : res.webSocket;
  if (connId) await a.webSocketMessage(ws, JSON.stringify({ type: "join", protocol: CHAT_PROTOCOL }));
  return { a, ws, connId };
};
let rid = 1;
const ask = async (p, msg) => { const requestId = rid++; await p.a.webSocketMessage(p.ws, JSON.stringify({ requestId, ...msg })); return p.ws.sent.find((m) => m.type === "result" && m.requestId === requestId); };
const notices = (p, kind) => p.ws.sent.filter((m) => m.type === "notice" && m.kind === kind);
const you = (p) => p.ws.sent.filter((m) => m.you).at(-1).you;
const rowOf = (p, id) => {
  let rows = new Map();
  for (const m of p.ws.sent) {
    if (m.type === "snapshot") rows = new Map(m.participants.map((r) => [r.id, r]));
    if (m.type === "delta") { for (const r of m.remove) rows.delete(r.id); for (const r of m.upsert) rows.set(r.id, r); }
  }
  return rows.get(id);
};

test("a title through the island's chat policy, at most 60 characters", () => {
  assert.equal(chatTitle("  Lightning dev call  "), "Lightning dev call");
  assert.equal(chatTitle(""), null);
  assert.equal(chatTitle("a‮b"), null, "no bidi overrides");
  assert.equal(chatTitle("x".repeat(61)), null);
  assert.equal(chatTitle(42), null);
});

// Only the scheduled Worker gets the credential. The authenticated account is always in a complete roster.
const refresh = (DB, ids, state = "active") => syncChatHosts({ DB, CHAT_MEMBERS_TOKEN: "fixture" }, async (url, init) => {
  assert.equal(init.redirect, "error");
  assert.equal(init.headers.authorization, "Bearer fixture");
  if (url === "https://api.github.com/user/memberships/orgs/OogaBoogaX")
    return Response.json({ state, organization: { login: "OogaBoogaX" }, user: { id: 42 } });
  assert.equal(url, "https://api.github.com/graphql");
  const { variables: { after } } = JSON.parse(init.body);
  const start = after === null ? 0 : Number(after), end = start + 100;
  const membersWithRole = { totalCount: ids.length, nodes: ids.slice(start, end).map(databaseId => ({ databaseId })),
    pageInfo: { hasNextPage: end < ids.length, endCursor: String(end) } };
  return Response.json({ data: { organization: { viewerIsAMember: true, membersWithRole } } });
});

// GitHub App fixture for both environments. Public members are the first visible entries.
// Never send a real credential to this fixture. Its clock is the same one the directory sees.
const appFixture = (DB, environment = "staging") => {
  const key = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const appId = environment === "production" ? 91 : 90, installationId = appId + 10;
  const config = { environment, appId, installationId, privateKey: key.privateKey.export({ type: "pkcs1", format: "pem" }) };
  const env = { DB, ENVIRONMENT: environment, CHAT_MEMBERS_APP: JSON.stringify(config), CHAT_MEMBERS_TOKEN: "legacy" };
  const permissions = { members: "read", metadata: "read" };
  const installation = { id: installationId, app_id: appId, account: { login: "OogaBoogaX" },
    target_type: "Organization", suspended_at: null, permissions };
  const app = { env, installation, ids: [42, 51], visible: 1, issued: 0, pages: [], access: permissions };
  const fetcher = async (url, init) => {
    assert.equal(init.redirect, "error");
    const u = new URL(url);
    assert.equal(u.origin, "https://api.github.com");
    const token = init.headers.authorization.slice(7);
    const path = "/app/installations/" + installationId;
    if (u.pathname.startsWith(path)) {
      const [head, body, sig] = token.split(".");
      assert.ok(verify("RSA-SHA256", Buffer.from(head + "." + body), key.publicKey, Buffer.from(sig, "base64url")));
      assert.equal(JSON.parse(Buffer.from(body, "base64url")).iss, String(appId));
      if (u.pathname === path) return Response.json(app.installation);
      assert.equal(u.pathname, path + "/access_tokens");
      assert.equal(init.method, "POST");
      assert.deepEqual(JSON.parse(init.body), { permissions: { members: "read" } });
      app.issued++;
      if (app.failMint) return new Response(null, { status: 503 });
      return Response.json({ permissions: app.access, token: "fixture-" + app.issued,
        expires_at: new Date(now + (app.ttl ?? 3600000)).toISOString() }, { status: 201 });
    }
    assert.equal(token, "fixture-" + app.issued);
    assert.ok(["/orgs/OogaBoogaX/members", "/orgs/OogaBoogaX/public_members"].includes(u.pathname));
    const ids = u.pathname.endsWith("public_members") ? app.ids.slice(0, app.visible) : app.ids;
    const page = Number(u.searchParams.get("page")), size = Number(u.searchParams.get("per_page"));
    const last = Math.ceil(ids.length / size);
    if (size === 100) {
      app.pages.push(page);
      const error = app.onPage?.(page);
      if (error) return error;
    }
    const rows = ids.slice((page - 1) * size, page * size).map(id => ({ id }));
    const link = n => "<https://api.github.com" + u.pathname + "?per_page=" + size + "&page=" + n + ">";
    const headers = page < last ? { link: link(page + 1) + '; rel="next", ' + link(last) + '; rel="last"' } : {};
    return Response.json(rows, { headers });
  };
  app.sync = () => syncChatHosts(env, fetcher);
  return app;
};

test("contract: a warm Worker renews before expiry and restarts a rejected paginated read with a fresh token", async t => {
  const DB = islandDb(), start = now;
  t.after(() => { DB.raw.close(); now = start; });
  const app = appFixture(DB);
  app.ids = Array.from({ length: 101 }, (_, i) => i + 1);
  app.visible = 10;
  await app.sync();
  now += 40 * 60000;
  await app.sync();
  assert.equal(app.issued, 1);
  now += 10 * 60000;
  await app.sync();
  assert.equal(app.issued, 2);
  now += 61 * 60000;
  await app.sync();
  assert.equal(app.issued, 3);
  now++;
  app.pages.length = 0;
  app.onPage = page => {
    if (page === 2 && app.issued === 3) {
      app.ids[0] = 102;
      return new Response(null, { status: 401 });
    }
  };
  await app.sync();
  assert.equal(app.issued, 4);
  assert.deepEqual(app.pages, [1, 2, 1, 2]);
  assert.equal(await hostAccess(DB, 1, now), 0);
  assert.equal(await hostAccess(DB, 102, now), 1);
  assert.equal(await hostAccess(DB, 101, now), 1);
  const prod = appFixture(DB, "production");
  now++;
  await prod.sync();
  assert.equal(prod.issued, 1);
  assert.equal(await hostAccess(DB, 102, now), 0);
});

test("rule: invalid App grants and incomplete or public-only reads cannot replace a private snapshot or refresh its age", async t => {
  const DB = islandDb(), start = now;
  t.after(() => { DB.raw.close(); now = start; });
  const app = appFixture(DB);
  await app.sync();
  const snapshot = () => DB.raw.prepare("SELECT checked_at, github_ids FROM chat_host_roster").get();
  const saved = snapshot();
  const fails = async () => {
    now++;
    await assert.rejects(app.sync(), { message: "Chat host roster refresh failed" });
    assert.deepEqual(snapshot(), saved);
  };
  const secret = app.env.CHAT_MEMBERS_APP;
  app.env.CHAT_MEMBERS_APP = "";
  let calls = 0;
  await assert.rejects(syncChatHosts(app.env, async () => { calls++; }), /refresh failed/);
  assert.equal(calls, 0, "a broken App binding must never try the personal token");
  app.env.CHAT_MEMBERS_APP = secret;
  app.env.ENVIRONMENT = "production";
  await fails();
  app.env.ENVIRONMENT = "staging";
  const original = app.installation;
  for (const change of [{ id: 123 }, { app_id: 125 }, { account: { login: "elsewhere" } },
    { suspended_at: "2026-01-01" }, { permissions: {} }, { permissions: { members: "write" } }]) {
    app.installation = { ...original, ...change };
    await fails();
  }
  app.installation = original;
  app.visible = app.ids.length;
  await fails();
  app.ids = Array.from({ length: 101 }, (_, i) => i + 1);
  app.onPage = page => page === 2 && new Response(null, { status: 502 });
  await fails();
  app.onPage = page => page === 2 && Response.json([{ id: 1 }]);
  await fails();
  app.onPage = page => {
    if (page === 2) {
      app.ids.pop();
      return Response.json([{ id: 101 }]);
    }
  };
  await fails();
  app.ids.push(101);
  app.onPage = () => new Response(null, { status: 401 });
  await fails();
  assert.equal(app.issued, 2, "only one retry");
  app.onPage = null;
  app.access = {};
  await fails();
  app.access = original.permissions;
  app.ttl = -1;
  await fails();
  app.ttl = 3600000;
  app.failMint = true;
  await fails();
  assert.equal(await hostAccess(DB, 51, start + ROSTER_MAX_AGE_MS), null);
  app.failMint = false;
  now++;
  await app.sync();
  assert.equal(await hostAccess(DB, 101, now), 1);
});

const signedRoutes = async (t, pilot) => {
  const island = await import("../src/chats.js"), edge = await import("../chat/src/chats.js");
  const { handleEnvelope, OPS } = await import("../src/chat-bridge.js");
  const db = await import("../src/db.js"), auth = await import("../chat/src/session.js");
  const config = (suffix) => readJsonc(new URL("../../wrangler." + suffix + "production.jsonc", import.meta.url));
  const production = config(""), DB = islandDb(), w = await world(DB, pilot);
  const staging = readJsonc(new URL("../../wrangler.staging.jsonc", import.meta.url));
  for (const worker of [staging, production]) assert.ok(worker.compatibility_flags.includes("fetch_redirect_error"));
  assert.ok(production.d1_databases.some((d) => d.binding === "DB" && d.migrations_dir === "worker/migrations"));
  Object.assign(w.env, production.vars, { DB, REALTIME_SECRET: "fixture", OOGATRON: { fetch: async () => Response.json({ contributors: [] }) } });
  const oc = { ...config("ooga-chat.").vars, DB: memoryD1(new URL("../chat/migrations/", import.meta.url)),
    GITHUB_CLIENT_SECRET: "fixture", OBL: { call: (envelope) => handleEnvelope(w.env, envelope, OPS) } };
  t.after(() => { DB.raw.close(); oc.DB.raw.close(); });
  const post = (url, cookie, zone, voiceReset, streamReset) => new Request(url, { method: "POST", headers: { origin: new URL(url).origin, cookie },
    body: JSON.stringify({ title: "Team", zone, voiceReset, streamReset, open: !pilot, id: "gh:95375789", login: "w-s-bitcoin",
      plus: true, team: true, enabled: ["chat.host", "stream.host"] }) });
  const startIsland = async (id, login, zone = "live", reset, streamReset) => {
    await db.upsertPlayerFromGitHub(DB, { id, login });
    const token = await db.createSession(DB, id, "test");
    const req = post(w.env.SITE_ORIGIN + "/api/chats", "__Host-obl_session=" + token, zone, reset, streamReset);
    return island.handleChats(req, w.env, new URL(req.url));
  };
  const startChatApp = async (id, login, provider = "github", reset) => {
    const p = await auth.upsertPrincipal(oc.DB, { provider, providerUserId: String(id), login, display: login, avatarUrl: null });
    const token = await auth.createSession(oc.DB, p.id, "test");
    return edge.handleChats(post(oc.SITE_ORIGIN + "/api/chat/chats", "__Host-ooga_chat_session=" + token, "none", reset), oc, {});
  };
  return { DB, db, w, startIsland, startChatApp };
};

test("contract: both signed-in start routes use the private roster and respect explicit decisions without calling GitHub", async (t) => {
  const { DB, db, w, startIsland, startChatApp } = await signedRoutes(t);
  const seed = readFileSync(new URL("../migrations/0038_chat_hosts.sql", import.meta.url), "utf8");
  DB.raw.exec(seed);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM chat_host_access").get().n, 10);
  assert.equal((await startIsland(95375789, "w-s-bitcoin")).status, 503, "no fallback to the seed before first sync");
  const app = appFixture(DB, "production");
  app.ids = [42, 95375789, 3104223];
  await app.sync();
  assert.equal((await startChatApp(42, "zz-plus-host", "x")).status, 403, "a matching numeric ID from X grants nothing");
  const live = await startIsland(95375789, "w-s-bitcoin");
  assert.equal(live.status, 201);
  const { chat } = await live.json();
  assert.equal(chat.zone, "live");
  const voice = await startChatApp(3104223, "portlandhodl");
  assert.equal(voice.status, 201);
  const voiceId = (await voice.json()).chat.id;
  for (const id of [chat.id, voiceId]) {
    assert.equal(w.directory.list().find(c => c.id === id).open, true, "open mic is listed before the host connects");
    const a = w.env.AUDIENCE.getByName(chatName(id));
    assert.equal((await a.preview()).chat.open, true, "the first preview agrees with setup");
    assert.equal((await w.objects.get(chatName(id)).ctx.storage.get("roles")).open, true, "the opening decision survives a wake");
  }
  await w.directory.end(voiceId);
  // Even real coverage cannot turn on a benefit before its separate release.
  const { bindTerm, recordTermEvent } = await import("../src/ooga-plus.js");
  await db.upsertPlayerFromGitHub(DB, { id: 51, login: "test-guest" });
  const term = await bindTerm(DB, { playerId: 51, origin: "chat-disabled", source: "payment", offer: "monthly-v1" });
  await recordTermEvent(DB, term, "grant", now);
  assert.equal((await startIsland(51, "test-guest")).status, 403);
  assert.equal((await startChatApp(51, "test-guest")).status, 403);
  DB.raw.exec("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (95375789, 0, 'revoke')");
  now += START_GAP_MS;
  app.ids = [42, 95375789, 51, 52];
  await app.sync();
  DB.raw.exec(seed);
  assert.equal((await startChatApp(3104223, "portlandhodl")).status, 403, "departed member stays out after seed replay");
  assert.equal((await startChatApp(51, "test-guest")).status, 201, "new member can start Voice Only");
  assert.equal((await startIsland(52, "test-member")).status, 201, "new member can start Go Live");
  const ctx = w.directory.ctx;
  await ctx.storage.put("members", [[95375789, now]]);
  const again = new ChatDirectory(ctx, w.env);
  await ctx.ready;
  assert.equal(await ctx.storage.get("members"), undefined);
  w.env.CHATS.getByName = () => again;
  assert.ok(again.has(chat.id));
  assert.equal((await startChatApp(95375789, "w-s-bitcoin")).status, 409);
  await again.end(chat.id);
  now += START_GAP_MS;
  assert.equal((await startIsland(95375789, "w-s-bitcoin")).status, 403);
  assert.equal((await startChatApp(95375789, "w-s-bitcoin")).status, 403);
  DB.raw.exec("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (53, 1, 'grant')");
  assert.equal((await startChatApp(53, "test-grant")).status, 201, "explicit grant for a nonmember");
  DB.raw.exec("DROP TABLE chat_host_access");
  assert.equal((await startIsland(95375789, "w-s-bitcoin")).status, 503);
  assert.equal((await startChatApp(95375789, "w-s-bitcoin")).status, 503);
});

// Only this local sender issues metered SFU sessions and reports final delivery.
const pilotRoutes = async t => {
  now += START_GAP_MS;
  const { upsertPlayerFromGitHub } = await import("../src/db.js");
  const { bindTerm, recordTermEvent, readCoverage, readHostingUsage } = await import("../src/ooga-plus.js");
  const sender = {
    active: null, sessions: 0, ms: 0, bytes: 0,
    async limits() { return { slots: 1, viewers: 6, ms: 120000, bytes: 10000000, windowBytes: 1000000 }; },
    async activate(window) {
      assert.equal(this.active, null);
      assert.deepEqual(Object.keys(window).sort(), ["bytes", "lease", "session", "stopAt", "viewers"]);
      this.active = window;
      return true;
    },
    async newSession(session, lease) {
      assert.equal(this.active.session, session);
      assert.equal(this.active.lease, lease);
      return { sessionId: "synthetic-" + ++this.sessions };
    },
    async finish(session, lease) {
      assert.equal(this.active.session, session);
      assert.equal(this.active.lease, lease);
      this.active = null;
      const { ms, bytes } = this;
      this.ms = this.bytes = 0;
      return { ms, bytes };
    },
  };
  const routes = await signedRoutes(t, { OOGA_PLUS_CHAT: "1", VOICE_HOSTING: sender });
  const { DB, startIsland, startChatApp } = routes;
  await upsertPlayerFromGitHub(DB, { id: 1, login: "amy" });
  const term = await bindTerm(DB, { playerId: 1, origin: "pilot", source: "gift", offer: "monthly-v1" });
  await recordTermEvent(DB, term, "grant", now);
  const start = (island, reset) => island ? startIsland(1, "amy", "none", reset) : startChatApp(1, "amy", "github", reset);
  const quote = async island => {
    const r = await start(island);
    assert.equal(r.status, 200);
    assert.match(r.headers.get("cache-control"), /no-store/);
    const result = await r.json();
    assert.deepEqual(Object.keys(result), ["allowance"]);
    assert.deepEqual(Object.keys(result.allowance).sort(), ["bytes", "low", "ms", "resetAt"]);
    return result.allowance;
  };
  return { ...routes, sender, start, quote, usage: async id => readHostingUsage(DB, id, now, (await readCoverage(DB, id, now)).since),
    expire: () => recordTermEvent(DB, term, "reverse", now) };
};

const liveRoutes = async t => {
  const routes = await pilotRoutes(t);
  const { sender, w, startIsland } = routes;
  await refresh(routes.DB, [42, 101]);
  const video = { ...sender, async limits() { return { slots: 2, viewers: 1, ms: 120000, bytes: 3000, windowBytes: 1000 }; } };
  const room = { ready: true, async broadcastReady(id) { return id === 1 && this.ready; },
    async chatMembers() { return { ok: true }; }, async chatVoice() { return { ok: true }; } };
  const pilot = { OOGA_PLUS_LIVE: "1", STREAM_HOSTING: video, ROOM: { getByName: () => room } };
  Object.assign(w.env, pilot, { REALTIME_APP_ID: "fixture" });
  Object.assign(w.directory.env, pilot);
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const { tracks = [] } = init.body ? JSON.parse(init.body) : {};
    return Response.json({ tracks: tracks.map((track, i) => ({ ...track, mid: String(i) })),
      sessionDescription: { type: tracks[0]?.location === "local" ? "answer" : "offer", sdp: "v=0" } });
  });
  const direct = (offer, reset = offer?.resetAt) => startIsland(1, "amy", "live", offer?.voice.resetAt, reset);
  const join = async response => {
    assert.equal(response.status, 201);
    const { chat } = await response.json();
    const host = await connect(w, chat.id, 1, { principal: "ob_1" });
    const { a, ctx } = w.objects.get(chatName(chat.id));
    const call = (p, action, extra = {}) => a.mediaRequest("gameplay", new Request("https://audience.invalid/media/gameplay", {
      method: "POST", headers: { "x-audience-principal": JSON.stringify(p === host ? who(1, { principal: "ob_1" }) : who(3)) },
      body: JSON.stringify({ connection: p.connId, action, token: "token123", sdp: "v=0", mids: ["0", "1"], playable: true, mbps: 2, ...extra }),
    }));
    return { chat, a, ctx, host, call };
  };
  const open = async () => join(await direct((await (await direct()).json()).allowance));
  return { ...routes, room, video, direct, join, open };
};

test("contract: Go Live confirms both limits, binds the publisher and free viewer and stops only exhausted gameplay", async t => {
  const { w, video, sender, direct, join, usage } = await liveRoutes(t);
  const q = await direct();
  assert.equal(q.status, 200);
  assert.match(q.headers.get("cache-control"), /no-store/);
  const { allowance } = await q.json();
  assert.equal(allowance.bytes, 3000);
  assert.equal(allowance.voice.bytes, 10000000);
  assert.equal((await direct(allowance, allowance.resetAt - 1)).status, 200);
  assert.deepEqual(await usage(1), []);
  assert.equal(w.directory.list().length, 0);
  const { a, host, call, chat } = await join(await direct(allowance));
  assert.equal(sender.active.session, video.active.session);
  assert.notEqual(sender.active.lease, video.active.lease);
  assert.doesNotMatch(JSON.stringify([w.directory.list(), a.chatInfo(), a.summaryOf(), host.ws.sent]), /stream\.host|resetAt|stopAt|windowBytes/);
  const guest = await connect(w, chat.id, 3), other = await connect(w, chat.id, 3);
  assert.equal((await call(guest, "publish")).status, 403);
  assert.ok((await call(host, "publish")).ok);
  assert.ok((await call(host, "ready")).ok);
  const attempts = await Promise.all([call(guest, "watch"), call(other, "watch")]);
  assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409]);
  const watcher = attempts[0].ok ? guest : other;
  assert.equal(a.gameplay.info().full, true);
  assert.ok((await call(watcher, "answer")).ok);
  assert.ok((await call(watcher, "ready")).ok);
  assert.equal(video.sessions, 2);
  assert.equal(sender.sessions, 0);
  for (let i = 0; i < 3; i++) {
    video.ms = 5000;
    video.bytes = 1000;
    now += 25000;
    await a.alarm();
    await w.settle();
    assert.equal(a.roles.ended, false);
  }
  await w.settle();
  assert.equal(video.active, null);
  assert.equal(a.chat.zone, "none");
  assert.equal(a.summaryOf().stream, undefined);
  assert.equal(a.gameplay.info().full, false);
  const [voice, stream] = await usage(1);
  assert.equal(voice.ms, allowance.voice.ms, "mute does not consume voice or close a watched broadcast");
  assert.equal(stream.bytes, 0);
  assert.equal(stream.stopAt, null);
  assert.deepEqual(await usage(3), []);
  assert.equal((await (await call(host, "start")).json()).error.code, "stream_exhausted");
});

test("rule: a Go Live upgrade quotes only gameplay, keeps the voice lease and ends publication on handover", async t => {
  const { w, video, sender, quote, start, join } = await liveRoutes(t);
  const { a, host, call, chat } = await join(await start(false, (await quote(false)).resetAt));
  const first = sender.active;
  const q = await call(host, "start");
  assert.equal(q.status, 200);
  assert.match(q.headers.get("cache-control"), /no-store/);
  const { allowance } = await q.json();
  assert.equal(allowance.voice, undefined);
  assert.equal(video.active, null);
  assert.ok((await call(host, "start", { streamReset: allowance.resetAt, linkSpeakers: false })).ok);
  assert.equal(sender.active, first);
  assert.equal(video.active.session, first.session);
  assert.ok((await call(host, "publish")).ok);
  assert.ok((await call(host, "ready")).ok);
  assert.equal(a.summaryOf().stream.linked, false);
  const next = await connect(w, chat.id, 2, { principal: "ob_2" });
  assert.ok((await ask(host, { type: "cohost", id: "gh:2", on: true })).ok);
  assert.ok((await ask(next, { type: "cohostAnswer", accept: true })).ok);
  assert.ok((await ask(host, { type: "handover", id: "gh:2" })).ok);
  await w.settle();
  assert.equal(a.roles.host, "gh:2");
  assert.equal(video.active, null);
  assert.equal(sender.active, first);
  assert.equal(a.chat.zone, "none");
  assert.equal(a.summaryOf().stream, undefined);
  assert.equal((await call(host, "publish")).status, 403);
  const upgrade = await a.gameplay.request(a.model.conns.get(next.connId), { action: "start" });
  assert.equal((await upgrade.json()).error.code, "starter_required", "handover cannot spend or disclose another host's allowance");
  assert.equal(sender.active, first);
});

for (const playback of ["watching", "closed", "disconnected"]) test("regression: a watched upgrade keeps muted voice open before settlement, viewer " + playback, async t => {
  const { w, video, sender, quote, start, join, usage } = await liveRoutes(t);
  const voice = await quote(false);
  const { a, host, call, chat, ctx } = await join(await start(false, voice.resetAt));
  now += 25000;
  await a.alarm();
  now += 15000;
  const { allowance } = await (await call(host, "start")).json();
  assert.ok((await call(host, "start", { streamReset: allowance.resetAt })).ok);
  assert.ok((await call(host, "publish")).ok);
  assert.ok((await call(host, "ready")).ok);
  const guest = await connect(w, chat.id, 3);
  assert.ok((await call(guest, "watch")).ok);
  assert.ok((await call(guest, "answer")).ok);
  assert.equal(a.gameplay.watched(), false, "a pending seat cannot extend voice");
  assert.equal((await ctx.storage.get("chat")).videoWatched, undefined);
  now += 1000;
  assert.ok((await call(guest, "ready")).ok);
  const first = video.active;
  now += 8000;
  if (playback === "closed") assert.ok((await call(guest, "close")).ok);
  if (playback === "disconnected") await a.webSocketClose(guest.ws);
  await w.settle();
  assert.equal(a.gameplay.watched(), playback === "watching");
  assert.equal((await ctx.storage.get("chat")).videoWatched, true);
  now += 1000;
  await a.alarm();
  await w.settle();
  assert.equal(video.active, first);
  assert.ok(sender.active.stopAt > first.stopAt);
  assert.equal((await ctx.storage.get("chat")).videoWatched, undefined);
  now += 15000;
  video.ms = playback === "watching" ? 15000 : 8000;
  video.bytes = 500;
  await a.alarm();
  await w.settle();
  assert.equal(a.roles.ended, false);
  assert.notEqual(video.active, first);
  assert.equal((await usage(1))[0].ms, voice.ms);
});

test("regression: a late upgrade stopped before renewal still counts its final delivery for silent voice", async t => {
  const { w, video, sender, quote, start, join, usage } = await liveRoutes(t);
  const voice = await quote(false);
  const { a, host, call, chat, ctx } = await join(await start(false, voice.resetAt));
  now += 25000;
  await a.alarm();
  now += 15000;
  const { allowance } = await (await call(host, "start")).json();
  assert.ok((await call(host, "start", { streamReset: allowance.resetAt })).ok);
  assert.ok((await call(host, "publish")).ok);
  assert.ok((await call(host, "ready")).ok);
  const guest = await connect(w, chat.id, 3);
  for (const action of ["watch", "answer", "ready"]) assert.ok((await call(guest, action)).ok);
  now += 9000;
  video.ms = 8000;
  video.bytes = 400;
  assert.ok((await call(host, "stop")).ok);
  await w.settle();
  assert.equal((await ctx.storage.get("chat")).videoDelivered, true);
  now += 1000;
  await a.alarm();
  assert.ok(sender.active.stopAt > now + 10000);
  assert.equal((await usage(1))[0].ms, voice.ms);
  assert.equal((await ctx.storage.get("chat")).videoDelivered, undefined);
});

test("regression: voice renews one second after a stalled video renewal and only the expired stream closes", async t => {
  const { w, video, sender, quote, start, join } = await liveRoutes(t);
  const { a, host, call, ctx } = await join(await start(true, (await quote(true)).resetAt));
  now += 24000;
  const { allowance } = await (await call(host, "start")).json();
  assert.ok((await call(host, "start", { streamReset: allowance.resetAt })).ok);
  assert.ok((await call(host, "publish")).ok);
  assert.ok((await call(host, "ready")).ok);
  const tick = async at => {
    now = at;
    await ctx.storage.setAlarm(null);
    await a.alarm();
  };
  await tick(now + 1000);
  await w.settle();
  const waiting = Promise.withResolvers(), release = Promise.withResolvers();
  const seal = video.finish.bind(video);
  let calls = 0;
  video.finish = async (...args) => { calls++; waiting.resolve(); await release.promise; return seal(...args); };
  await tick(now + 24000);
  await waiting.promise;
  assert.equal(ctx.alarm, now + 1000);
  await tick(ctx.alarm);
  await a.renewing;
  assert.ok(sender.active.stopAt > now + 7000);
  await tick(video.active.stopAt);
  assert.equal(a.gameplay.info().phase, "paused");
  now += 3000;
  release.resolve();
  await w.settle();
  assert.equal(calls, 1);
  assert.equal(video.active, null);
  assert.equal(a.roles.ended, false);
  assert.equal(a.chat.zone, "none");
  assert.ok(sender.active.stopAt > now);
});

test("rule: a slow cleanup and a late final video report cannot delay the voice settlement", async t => {
  const { w, video, sender, open, usage } = await liveRoutes(t);
  const { a } = await open();
  const cleanup = Promise.withResolvers(), release = Promise.withResolvers();
  let runs = 0;
  a.media.cleanup.push({ at: now, session: "retired" });
  a.media.runCleanup = async () => { runs++; await cleanup.promise; a.media.cleanup.length = 0; };
  await a.alarm();
  await a.alarm();
  assert.equal(runs, 1);
  cleanup.resolve();
  await w.settle();
  const seal = video.finish.bind(video);
  video.finish = async (...args) => { await release.promise; return seal(...args); };
  sender.ms = 4000;
  sender.bytes = 400;
  now = sender.active.stopAt;
  w.env.CHATS = { getByName() { throw Error("directory offline"); } };
  await a.alarm();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sender.active, null);
  assert.equal((await usage(1))[0].ms, 116000);
  now += 8000;
  release.resolve();
  await w.settle();
  assert.equal(video.active, null);
});

test("rule: Go Live with missing enforcement never opens through the ordinary roster or leaves voice running", async t => {
  const { w, DB, video, sender, direct, usage } = await liveRoutes(t);
  DB.raw.exec("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (1, 1, 'fixture')");
  delete w.directory.env.STREAM_HOSTING;
  assert.equal((await direct()).status, 503);
  w.directory.env.STREAM_HOSTING = video;
  const offer = (await (await direct()).json()).allowance;
  video.activate = async () => false;
  assert.equal((await direct(offer)).status, 503);
  assert.equal(sender.active, null);
  assert.equal(w.directory.list().length, 0);
  assert.deepEqual((await usage(1)).map(x => x.stopAt), [null, null]);
});

test("rule: Go Live rechecks publication after negotiation and never advertises a revoked camera", async t => {
  const { open, DB, sender, video } = await liveRoutes(t);
  const { a, call, host } = await open();
  assert.ok((await call(host, "publish")).ok);
  DB.raw.exec("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (1, 0, 'fixture')");
  assert.equal((await call(host, "ready")).status, 403);
  assert.equal(a.summaryOf().publisher, undefined);
  assert.equal(video.active, null);
  assert.equal(a.chat.zone, "none");
  now += 25000;
  await a.alarm();
  assert.equal(sender.active, null);
  assert.equal(a.roles.ended, true);
});

test("rule: Go Live requires admission on start and resume but preserves a live shot through travel and renewal", async t => {
  const { w, room, direct, sender, video, open, startIsland } = await liveRoutes(t);
  room.ready = false;
  assert.equal((await (await direct()).json()).error.code, "gameplay_required");
  const casino = { async broadcastReady(id) { return id === 1; } };
  const sphere = { async broadcastReady() { return null; } };
  room.broadcastReady = async id => id === 3 ? true : null;
  for (const env of [w.env, w.directory.env]) {
    Object.assign(env, { ENVIRONMENT: "staging", MOVEMENT_HOST: "off", DESTINATION_CASINO: "1", DESTINATION_SPHERE: "1",
      ROOM: { getByName: name => name === "emberden-casino" ? casino : name === "timechain-sphere" ? sphere : room } });
  }
  assert.equal((await (await startIsland(3, "cyd")).json()).error.code, "capability_required");
  const { a, host, call, chat } = await open();
  assert.ok((await call(host, "publish")).ok);
  assert.ok((await call(host, "ready")).ok);
  const first = video.active;
  const guest = await connect(w, chat.id, 3);
  casino.broadcastReady = async () => { throw Error("temporary outage"); };
  assert.equal((await call(guest, "watch")).status, 403);
  assert.equal(a.gameplay.info().phase, "live");
  casino.broadcastReady = async () => null;
  assert.equal((await call(guest, "watch")).status, 403);
  now += 25000;
  await a.alarm();
  await w.settle();
  assert.equal(video.active, first, "a missing Room cannot grant a new reservation");
  assert.equal(a.gameplay.info().phase, "live");
  sphere.broadcastReady = async (id, live) => id === 1 && live;
  video.ms = 5000;
  video.bytes = 100;
  now += 1000;
  await a.alarm();
  await w.settle();
  assert.equal(video.active.session, first.session);
  assert.notEqual(video.active.lease, first.lease);
  assert.equal(a.gameplay.info().phase, "live");
  assert.ok((await call(guest, "watch")).ok);
  assert.ok((await call(host, "pause")).ok);
  assert.equal(a.gameplay.info().phase, "paused");
  assert.equal((await call(host, "publish")).status, 403);
  assert.equal(video.sessions, 2, "only the original publisher and its viewer opened media");
  assert.equal(video.active, null);
  assert.ok(sender.active);
  assert.equal(a.chat.zone, "none");
});

test("rule: Go Live gives up both holds when the last gameplay slot is taken before confirmation", async t => {
  const { w, direct, sender, video, usage, DB, quote } = await liveRoutes(t);
  const { allowance } = await (await direct()).json();
  // Fill the single sender slot after the quote, independently of the directory.
  const { createHostingMeter } = await import("../src/ooga-plus-hosting.js");
  video.limits = async () => ({ slots: 1, viewers: 1, ms: 120000, bytes: 3000, windowBytes: 1000 });
  const meter = createHostingMeter({ version: 1, limits: { "stream.host": await video.limits() } });
  const { upsertPlayerFromGitHub } = await import("../src/db.js");
  await upsertPlayerFromGitHub(DB, { id: 42, login: "member" });
  const ctx = { eligible: true, capacity: true, viewers: 1 };
  const ticket = await meter.preview(w.env, { id: 42, action: "stream.host", session: "other-stream" }, ctx);
  assert.equal((await meter.reserve(w.env, ticket, ctx)).state, "reserved");
  const result = await direct(allowance);
  assert.equal((await result.json()).error.code, "streams_full");
  assert.equal(sender.active, null);
  assert.equal(video.active, null);
  assert.equal(w.directory.list().length, 0);
  assert.equal((await usage(1))[0].stopAt, null);
  assert.equal((await quote(true)).ms, allowance.voice.ms);
});

test("rule: Go Live viewer reconnect and a pending watch cannot outlive a host stop", async t => {
  const { w, video, sender, open } = await liveRoutes(t);
  const { a, host, call, chat } = await open();
  assert.ok((await call(host, "publish")).ok);
  assert.ok((await call(host, "ready")).ok);
  const first = await connect(w, chat.id, 3);
  assert.ok((await call(first, "watch")).ok);
  assert.ok((await call(first, "answer")).ok);
  assert.ok((await call(first, "ready")).ok);
  await a.webSocketClose(first.ws);
  assert.equal(a.gameplay.info().full, false);
  const back = await connect(w, chat.id, 3);
  const waiting = Promise.withResolvers(), release = Promise.withResolvers();
  video.newSession = async () => { waiting.resolve(); return release.promise; };
  const pending = call(back, "watch");
  await waiting.promise;
  assert.ok((await call(host, "stop")).ok);
  release.resolve({ sessionId: "stale-viewer" });
  assert.equal((await pending).status, 409);
  await w.settle();
  assert.equal(a.chat.zone, "none");
  assert.equal(a.gameplay.info().full, false);
  assert.equal(video.active, null);
  assert.ok(sender.active);
});

test("rule: Go Live never hands an active camera to a second client, even at renewal", async t => {
  const { w, sender, video, open } = await liveRoutes(t);
  const { a, host, call, chat } = await open();
  assert.ok((await call(host, "publish")).ok);
  assert.ok((await call(host, "ready")).ok);
  const other = await connect(w, chat.id, 1);
  assert.equal((await a.gameplay.request(a.model.conns.get(other.connId), { action: "publish" })).status, 403);
  video.ms = 5000;
  video.bytes = 100;
  const waiting = Promise.withResolvers(), release = Promise.withResolvers();
  const seal = video.finish.bind(video);
  video.finish = async (...args) => { waiting.resolve(); await release.promise; return seal(...args); };
  now += 25000;
  const renewing = a.alarm();
  await waiting.promise;
  await a.renewing;
  now += 6000;
  assert.ok(sender.active.stopAt > now, "a delayed video sender cannot run voice past its hard stop");
  const closing = a.gameplay.request(a.model.conns.get(other.connId), { action: "stop" });
  release.resolve();
  await renewing;
  assert.ok((await closing).ok);
  await w.settle();
  assert.equal(a.chat.videoDelivered, true, "stopping during renewal preserves the sealed delivery");
  assert.equal(video.active, null);
  assert.ok(sender.active);
  assert.equal(a.chat.zone, "none");
  assert.equal(a.summaryOf().publisher, undefined);
});

test("rule: an expired Go Live publisher cannot resume after sleep or renew voice", async t => {
  const { w, open, expire, sender, video } = await liveRoutes(t);
  const { ctx, host, call } = await open();
  assert.ok((await call(host, "publish")).ok);
  assert.ok((await call(host, "ready")).ok);
  await w.settle();
  await expire();
  const wake = new Audience(ctx, w.env);
  await w.settle();
  assert.equal(wake.chat.zone, "none");
  assert.equal(video.active, null);
  now += 25000;
  await wake.alarm();
  assert.equal(sender.active, null);
  assert.equal(wake.roles.ended, true);
});

test("contract: both signed routes quote and start Voice Only with independent coverage, never Go Live", async t => {
  const { w, DB, quote, start, sender, usage, startIsland, startChatApp } = await pilotRoutes(t);
  assert.equal((await startChatApp(1, "amy", "x")).status, 403);
  assert.equal((await startIsland(1, "amy")).status, 503, "a subscription cannot replace a missing Go Live roster");
  now += 60000; // Give each surface its own four directory attempts, including the upgrade.
  for (const island of [false, true]) {
    const { resetAt } = await quote(island);
    assert.equal(w.directory.list().length, 0);
    assert.equal(sender.active, null);
    assert.equal((await start(island, resetAt - 1)).status, 200);
    const response = await start(island, resetAt);
    assert.equal(response.status, 201);
    const { chat } = await response.json();
    assert.deepEqual(Object.keys(chat).sort(), ["id", "title", "zone"]);
    assert.equal(chat.zone, "none");
    const room = await connect(w, chat.id, 1);
    const first = sender.active;
    assert.ok(first && first.session !== chat.id);
    assert.equal((await start(!island, resetAt)).status, 409);
    assert.equal((await w.directory.reserveLive(chat.id, "gh:1")).code, "unavailable");
    assert.doesNotMatch(JSON.stringify([w.directory.list(), room.ws.sent, await room.a.preview()]), /allowance|stopAt|voiceReset|used_bytes|starter|reserved/);
    await ask(room, { type: "end" });
    assert.equal(room.ws.closed.code, CLOSE.ended);
    assert.equal((await usage(1))[0].stopAt, null);
    assert.equal(sender.active, null);
    now += START_GAP_MS;
  }
  const { resetAt } = await quote(true);
  DB.raw.exec("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (1, 0, 'deny')");
  assert.equal((await start(false, resetAt)).status, 403, "a quote grants nothing");
  assert.equal(w.directory.list().length, 0);
});

test("rule: free listeners, co-host consent, reconnect and handover retain the original voice budget until expiry", async t => {
  const { w, DB, sender, usage, start, quote, expire, startChatApp } = await pilotRoutes(t);
  await refresh(DB, [42, 101]);
  w.env.REALTIME_APP_ID = "fixture";
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    const { tracks = [] } = init.body ? JSON.parse(init.body) : {};
    return Response.json({ tracks: tracks.map(track => ({ ...track, mid: "0" })),
      sessionDescription: { type: "answer", sdp: "v=0" } });
  });
  const { resetAt } = await quote(false);
  const { chat } = await (await start(false, resetAt)).json();
  const host = await connect(w, chat.id, 1), guest = await connect(w, chat.id, 3);
  const a = w.objects.get(chatName(chat.id)).a;
  const media = async (p, op, extra = {}) => {
    const c = a.model.conns.get(p.connId);
    const r = await a.media.request(op, c, { generation: c.lease?.generation, ...extra });
    assert.equal(r.status, 200);
    return r.json();
  };
  const speakTo = async (speaker, listener) => {
    assert.equal((await ask(speaker, { type: "setRole", role: "speaker" })).ok, true);
    await media(speaker, "publish/open");
    await media(speaker, "publish/offer", { mid: "0", sdp: "v=0" });
    await media(speaker, "publish/ready");
    await media(listener, "receive/open");
    const { tracks } = await media(listener, "receive/sync");
    assert.deepEqual(tracks.map(t => t.participant), [a.model.conns.get(speaker.connId).id]);
  };
  await speakTo(host, guest);
  assert.equal(you(guest).speak, "none");
  assert.equal((await ask(guest, { type: "ask" })).ok, true);
  assert.equal((await ask(host, { type: "answer", id: "gh:3", approve: true })).ok, true);
  await speakTo(guest, host);
  assert.equal(sender.sessions, 4);
  assert.equal((await ask(host, { type: "cohost", id: "gh:3", on: true })).ok, true);
  assert.equal(you(guest).rank, "");
  assert.equal((await ask(guest, { type: "cohostAnswer", accept: true })).ok, true);
  const visitor = await connect(w, chat.id, 4);
  assert.equal((await ask(host, { type: "remove", id: "gh:4" })).ok, true);
  assert.equal(visitor.ws.closed.code, CLOSE.removed);
  const first = sender.active;
  await a.webSocketClose(host.ws);
  const back = await connect(w, chat.id, 1);
  assert.equal(you(back).rank, "host");
  assert.equal((await ask(back, { type: "handover", id: "gh:3" })).ok, true);
  await w.settle();
  assert.equal(a.roles.host, "gh:3");
  assert.equal((await w.directory.reserveLive(chat.id, "gh:3")).code, "capability_required");
  assert.equal((await start(true, resetAt)).status, 409);
  assert.equal((await startChatApp(3, "cyd")).status, 409);
  sender.ms = 9000;
  sender.bytes = 72000;
  now += 25000;
  await a.alarm();
  assert.equal(sender.active.session, first.session);
  assert.notEqual(sender.active.lease, first.lease);
  assert.equal((await usage(1))[0].ms, 111000);
  assert.deepEqual(await usage(3), []);
  await expire();
  now += 25000;
  await a.alarm();
  assert.equal(sender.active, null);
  await w.settle();
  assert.equal(guest.ws.closed.code, CLOSE.ended);
  assert.equal(w.directory.has(chat.id), false);
  assert.equal((await usage(1))[0].stopAt, null);
  now += START_GAP_MS;
  assert.equal((await startChatApp(3, "cyd")).status, 403);
});

test("rule: a quiet pilot ends at the idle limit without consuming the starter's allowance", async t => {
  const { w, sender, quote, start, usage } = await pilotRoutes(t);
  const before = await quote(true);
  const { chat } = await (await start(true, before.resetAt)).json();
  const { a, ctx } = w.objects.get(chatName(chat.id));
  const at = now;
  await connect(w, chat.id, 1);
  while (now < at + 60000) {
    assert.equal(w.directory.has(chat.id), true);
    assert.ok(ctx.alarm > now && ctx.alarm <= at + 60000);
    now = ctx.alarm;
    await ctx.storage.setAlarm(null);
    await a.alarm();
  }
  await w.settle();
  assert.equal(w.directory.has(chat.id), false);
  assert.equal(sender.active, null);
  const [left] = await usage(1);
  assert.equal(left.ms, before.ms);
  assert.equal(left.bytes, before.bytes);
});

test("regression: a direct stream cannot become unmetered Voice Only after exhausting the allowance", async t => {
  const { w, DB, startIsland, start, quote, sender } = await pilotRoutes(t);
  await refresh(DB, [42, 1]);
  const limits = await sender.limits();
  sender.limits = async () => ({ ...limits, bytes: 100 });
  const { chat } = await (await start(true, (await quote(true)).resetAt)).json();
  const { a } = w.objects.get(chatName(chat.id));
  const host = await connect(w, chat.id, 1, { principal: "ob_1" });
  const c = a.model.conns.get(host.connId), first = sender.active;
  assert.equal(await a.beginGameplay(c), "");
  assert.equal(a.youFor(host.connId).stopEndsChat, undefined);
  assert.ok((await a.gameplay.request(c, { action: "stop" })).ok);
  assert.equal(a.chat.zone, "none");
  assert.equal(sender.active, first);
  sender.ms = 1000;
  sender.bytes = 100;
  now += 25000;
  await a.alarm();
  now += START_GAP_MS;
  assert.equal((await (await start(true)).json()).error.code, "voice_exhausted");
  const direct = await (await startIsland(1, "amy")).json();
  assert.equal(direct.chat.zone, "live");
  const island = await connect(w, direct.chat.id, 1, { principal: "ob_1" });
  const room = w.objects.get(chatName(direct.chat.id)).a;
  assert.equal(room.youFor(island.connId).stopEndsChat, true);
  assert.ok((await room.gameplay.request(room.model.conns.get(island.connId), { action: "stop" })).ok);
  await w.settle();
  assert.equal(room.roles.ended, true);
  assert.equal(w.directory.has(direct.chat.id), false);
});

test("regression: retry the directory within the lease and remember an unanswered removal across wake", async t => {
  const { w, start, quote, sender } = await pilotRoutes(t);
  const { chat } = await (await start(false, (await quote(false)).resetAt)).json();
  const { a, ctx } = w.objects.get(chatName(chat.id));
  const directory = w.env.CHATS, first = sender.active;
  const down = { getByName() { throw Error("offline"); } };
  const tick = async (room, at) => {
    now = at;
    await ctx.storage.setAlarm(null);
    await room.alarm();
  };
  w.env.CHATS = down;
  await tick(a, first.stopAt - 5000);
  assert.equal(sender.active, first);
  assert.ok(ctx.alarm > now && ctx.alarm < first.stopAt);
  w.env.CHATS = directory;
  sender.ms = 1200;
  sender.bytes = 100;
  await tick(a, ctx.alarm);
  assert.notEqual(sender.active.lease, first.lease);
  w.env.CHATS = down;
  await tick(a, sender.active.stopAt);
  await w.settle();
  assert.equal(sender.active, null);
  assert.equal(await ctx.storage.get("chat"), undefined);
  assert.equal(await ctx.storage.get("directoryGone"), chat.id);
  assert.equal(w.directory.has(chat.id), true);
  const awake = new Audience(ctx, w.env);
  await ctx.ready;
  assert.ok(ctx.alarm > now);
  w.env.CHATS = directory;
  await tick(awake, ctx.alarm);
  assert.equal(await ctx.storage.get("directoryGone"), undefined);
  assert.equal(w.directory.has(chat.id), false);
  now += START_GAP_MS;
  await quote(false);
});

test("contract: lost delivery acknowledgement retries the sealed totals once inside final grace", async t => {
  const { w, start, quote, sender, DB, usage } = await pilotRoutes(t);
  const before = await quote(false);
  const { chat } = await (await start(false, before.resetAt)).json();
  const { a } = w.objects.get(chatName(chat.id));
  const prepare = DB.prepare.bind(DB);
  let writes = 0;
  t.mock.method(DB, "prepare", sql => {
    const stmt = prepare(sql);
    if (!sql.includes("SET used_ms = used_ms +")) return stmt;
    return { bind: (...values) => ({ run: async () => {
      const result = await stmt.bind(...values).run();
      if (++writes === 1) {
        now += 6000;
        throw Error("lost reply");
      }
      return result;
    } }) };
  });
  sender.ms = 8000;
  sender.bytes = 900;
  now += 25000;
  await a.alarm();
  assert.equal(writes, 2);
  assert.equal(w.directory.has(chat.id), false);
  const [left] = await usage(1);
  assert.equal(left.ms, before.ms - 8000);
  assert.equal(left.bytes, before.bytes - 900);
});

test("rule: a metered chat wakes with the same payer and a suspension overrides a manual grant", async t => {
  const { w, sender, usage, start, quote, DB } = await pilotRoutes(t);
  const { resetAt } = await quote(true);
  const { chat } = await (await start(true, resetAt)).json();
  const original = sender.active;
  sender.ms = 10000;
  sender.bytes = 1000000;
  now += 25000;
  const { ctx } = w.objects.get(chatName(chat.id));
  const awake = new Audience(ctx, w.env);
  await ctx.ready;
  await awake.alarm();
  assert.equal(sender.active.session, original.session);
  assert.notEqual(sender.active.lease, original.lease);
  assert.equal((await usage(1))[0].bytes, 9000000);
  // A manual grant does not override a suspension or let a socket outlast this window.
  DB.raw.exec("INSERT INTO chat_host_access (github_id, allowed, change_ref) VALUES (1, 1, 'manual')");
  DB.raw.exec("UPDATE players SET banned_at = 1 WHERE id = 1");
  now += 25000;
  await awake.alarm();
  assert.equal(w.directory.has(chat.id), false);
  assert.equal(sender.active, null);
  now += START_GAP_MS;
  assert.equal((await start(false, resetAt)).status, 403);
});

test("contract: an exhausted Voice Only allowance blocks a new start without disclosing usage to a guest", async t => {
  const { w, sender, start, quote, usage, startChatApp } = await pilotRoutes(t);
  const limits = await sender.limits();
  sender.limits = async () => ({ ...limits, bytes: 100 });
  const { resetAt } = await quote(false);
  const { chat } = await (await start(false, resetAt)).json();
  const guest = await connect(w, chat.id, 3);
  sender.ms = 2000;
  sender.bytes = 100;
  now += 25000;
  await guest.a.alarm();
  assert.equal(w.directory.has(chat.id), false);
  assert.equal((await usage(1))[0].bytes, 0);
  assert.doesNotMatch(JSON.stringify(guest.ws.sent), /allowance|[Ee]xhausted|resetAt|stopAt/);
  now += START_GAP_MS;
  const result = await startChatApp(1, "amy");
  assert.equal(result.status, 403);
  assert.equal((await result.json()).error.code, "voice_exhausted");
});

test("rule: failed sender admission and missing delivery reports cannot leave an unmetered voice chat", async t => {
  const { w, sender, quote, start, usage } = await pilotRoutes(t);
  const activate = sender.activate;
  sender.activate = async () => false;
  const { resetAt } = await quote(true);
  assert.equal((await start(true, resetAt)).status, 503);
  assert.equal(w.directory.list().length, 0);
  assert.equal((await usage(1))[0].stopAt, null);
  sender.activate = activate;
  now += START_GAP_MS;
  const { chat } = await (await start(true, resetAt)).json();
  const host = await connect(w, chat.id, 1);
  sender.finish = async () => { throw Error("unreachable"); };
  now += 25000;
  await host.a.alarm();
  assert.equal(w.directory.has(chat.id), false);
  assert.equal(host.ws.closed.code, CLOSE.ended);
  assert.equal((await usage(1))[0].stopAt, sender.active.stopAt);
  now = sender.active.stopAt;
  assert.equal((await usage(1))[0].stopAt, null);
});

test("rule: incomplete, unauthorized and late refreshes cannot replace a verified roster or extend its lifetime", async (t) => {
  const DB = islandDb(), at = now;
  t.after(() => DB.raw.close());
  const ids = Array.from({ length: 101 }, (_, i) => i + 1);
  await refresh(DB, ids);
  assert.equal(await hostAccess(DB, 101, now), 1, "second page");
  now++;
  await assert.rejects(syncChatHosts({ DB }), /refresh failed/);
  await assert.rejects(refresh(DB, [42, 102], "pending"), /refresh failed/);
  await assert.rejects(refresh(DB, [102]), /refresh failed/);
  await assert.rejects(refresh(DB, [42, 102, 102]), /refresh failed/);
  await assert.rejects(refresh(DB, [...ids.slice(0, 99), 102, null]), /refresh failed/);
  assert.equal(await hostAccess(DB, 102, now), 0);
  assert.equal(await hostAccess(DB, 101, now), 1);
  assert.equal(await hostAccess(DB, 101, at + ROSTER_MAX_AGE_MS), null);
  await refresh(DB, [42, 102]);
  now = at;
  await refresh(DB, ids);
  now++;
  assert.equal(await hostAccess(DB, 101, now), 0, "older write cannot restore a departed member");
  assert.equal(await hostAccess(DB, 102, now), 1);
});

test("hosting follows only a numeric GitHub session ID, never a login or a different provider", async () => {
  await refresh(fixtures, [42]);
  const w = await world(), body = { title: "Pilot", zone: "none" };
  assert.equal((await startChat(w.env, { ...host(1), id: "gh:01" }, body)).code, "malformed");
  for (const id of ["x:1", "gh:51", "gh:9007199254740992"])
    assert.equal((await startChat(w.env, { ...host(1), id }, body)).code, "capability_required");
  assert.ok((await startChat(w.env, { ...host(1), login: "renamed" }, body)).ok);
});

test("refused host access reads spend the same bounded budget across both surfaces and a directory wake", async (t) => {
  const source = islandDb();
  await refresh(source, [42]);
  t.after(() => source.raw.close());
  let calls = 0;
  const DB = { prepare(sql) { calls++; return source.prepare(sql); } };
  const w = await world(DB), body = { title: "Budget", zone: "none" };
  const start = (n, island) => startChat(w.env, host(n), body, island);
  for (let i = 0; i < 4; i++) assert.equal((await start(1, i % 2 === 0)).code, "capability_required");
  const ctx = w.directory.ctx, again = new ChatDirectory(ctx, { ...w.env, DB });
  await ctx.ready;
  w.env.CHATS.getByName = () => again;
  assert.equal((await start(1, true)).code, "rate_limited");
  assert.equal(calls, 4);
  for (let i = 0; i < 56; i++) {
    const h = { ...host(2), id: "gh:" + (100 + i) };
    assert.equal((await startChat(w.env, h, body)).code, "capability_required");
  }
  assert.equal((await start(3, false)).code, "rate_limited");
  assert.equal(calls, 60);
  now += 60000;
  assert.equal((await start(1, false)).code, "capability_required");
  assert.equal(calls, 61);
});

test("the directory: one chat a host, a start every five minutes, at most twenty, listed busiest first", async () => {
  const w = await world();
  const first = await startChat(w.env, host(1), { title: "Amy's", zone: "none", open: "false" });
  assert.equal(first.ok, true);
  assert.equal(w.directory.list()[0].open, false, "only boolean true can open a stage");
  assert.equal((await startChat(w.env, host(1), { title: "Again", zone: "none" })).code, "already_hosting");
  assert.equal((await startChat(w.env, host(2), { title: "", zone: "none" })).code, "bad_title");
  assert.equal((await startChat(w.env, host(2), { title: "Ok", zone: "moon" })).code, "zone_unavailable");
  await w.directory.end(first.chat.id);
  const soon = await startChat(w.env, host(1), { title: "Again", zone: "none" });
  assert.equal(soon.code, "rate_limited");
  assert.ok(soon.retryAfter > 0 && soon.retryAfter <= START_GAP_MS / 1000);
  now += START_GAP_MS;
  for (let i = 0; i < CHATS_MAX; i++) assert.equal((await startChat(w.env, { ...host(100 + i), id: "gh:" + (100 + i) }, { title: `Chat ${i}`, zone: "none" })).ok, true);
  assert.equal((await startChat(w.env, host(1), { title: "One more", zone: "none" })).code, "chats_full");
  const list = w.directory.list();
  assert.equal(list.length, CHATS_MAX);
  assert.ok(list.every((c) => !("hostId" in c) && !("host" in c && "id" in c.host)), "no account ids in the list");
});

test("contract: room text reaches only the joined chat, once per sender and retry id", async () => {
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Dev call", zone: "none" });
  const { chat: other } = await startChat(w.env, host(2), { title: "Other", zone: "none" });
  const amy = await connect(w, chat.id, 1), listener = await connect(w, chat.id, 9), bea = await connect(w, other.id, 2);
  const lines = (p) => p.ws.sent.filter((m) => m.type === "roomText");
  const post = { type: "roomText", chatId: chat.id, clientId: "first", text: "  Hi 🍌  ", participantId: "gh:1" };
  assert.equal(listener.ws.sent.find((m) => m.type === "snapshot").roomText, true);
  assert.equal((await ask(listener, post)).ok, true);
  assert.equal((await ask(listener, post)).ok, true);
  assert.equal((await ask(listener, { ...post, text: "changed" })).error.code, "conflict");
  assert.equal((await ask(listener, { ...post, text: "bad\nline" })).error.code, "malformed");
  assert.equal((await ask(bea, post)).error.code, "not_allowed");
  assert.deepEqual(lines(amy).map((m) => [m.chatId, m.participantId, m.text]), [[chat.id, "x:9", "Hi 🍌"]]);
  assert.equal((await ask(amy, { ...post, text: "Welcome" })).ok, true);
  assert.deepEqual(lines(listener).map((m) => m.text), ["Hi 🍌", "Welcome"]);
  assert.deepEqual(lines(bea), []);
  assert.deepEqual(lines(await connect(w, chat.id, 3)), [], "no replay for a late arrival");
});

test("a chat: the host may speak, a listener asks, the host approves, the invite is taken up, and the queue empties", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Dev call", zone: "none" });
  const amy = await connect(w, chat.id, 1);
  const snap = amy.ws.sent.find((m) => m.type === "snapshot");
  assert.deepEqual({ id: snap.chat.id, title: snap.chat.title, zone: snap.zone, host: snap.chat.host }, { id: chat.id, title: "Dev call", zone: "main", host: "gh:1" });
  assert.deepEqual([you(amy).rank, you(amy).speak], ["host", "eligible"]);
  assert.equal(rowOf(amy, "gh:1").rank, "host");
  const cyd = await connect(w, chat.id, 3);
  assert.deepEqual([you(cyd).rank, you(cyd).speak, you(cyd).request], ["", "none", ""], "joining is listening, not speaking");
  assert.equal((await ask(cyd, { type: "setRole", role: "speaker" })).error.code, "not_allowed");
  assert.equal((await ask(cyd, { type: "ask" })).ok, true);
  assert.deepEqual(notices(amy, "asked").map((n) => n.id), ["gh:3"]);
  assert.equal(rowOf(amy, "gh:3").request, "asked");
  assert.equal((await ask(cyd, { type: "invite", id: "gh:1" })).error.code, "not_host", "a listener manages nobody");
  assert.equal((await ask(amy, { type: "answer", id: "gh:3", approve: "yes" })).error.code, "malformed", "approve is a boolean");
  assert.equal((await ask(amy, { type: "answer", id: "gh:3", approve: true })).ok, true);
  assert.equal(notices(cyd, "invited").length, 1);
  assert.equal(notices(cyd, "invited")[0].until, now + INVITE_MS);
  assert.deepEqual([you(cyd).speak, you(cyd).request], ["eligible", "invited"]);
  const lease = await ask(cyd, { type: "setRole", role: "speaker" });
  assert.equal(lease.ok, true, "a non-contributor may speak once invited");
  assert.equal(lease.you.speak, "pending");
  await w.settle();
  assert.equal(rowOf(amy, "gh:3").request, undefined, "a speaker has no request");
  assert.equal(w.directory.voices.get("gh:3"), chat.id, "the account's voice is in this chat");
});

const speakerOn = async (w, chat, p) => {
  const c = p.a.model.conns.get(p.connId);
  p.a.model.activate(p.connId, c.lease.generation);
  p.a.model.setMic(p.connId, false);
  p.a.save(p.connId);
  await p.a.flush();
};

test("a host mutes a speaker: muted for everyone and not pulled until they unmute themselves; a co-host never touches the host", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Mute", zone: "none" });
  const amy = await connect(w, chat.id, 1), bea = await connect(w, chat.id, 2), dot = await connect(w, chat.id, 4);
  assert.equal((await ask(amy, { type: "mute", id: "gh:2" })).error.code, "not_speaking");
  assert.equal((await ask(amy, { type: "cohost", id: "gh:2", on: true })).ok, true);
  assert.equal(you(bea).request, "cohost", "an offer, until they accept");
  assert.equal((await ask(bea, { type: "cohostAnswer", accept: true })).ok, true);
  assert.equal(you(bea).rank, "cohost");
  assert.equal(notices(bea, "cohost").length, 1);
  assert.equal((await ask(bea, { type: "remove", id: "gh:1" })).error.code, "not_allowed");
  assert.equal((await ask(bea, { type: "end" })).error.code, "not_host");
  assert.equal((await ask(bea, { type: "invite", id: "gh:4" })).ok, true, "a co-host invites");
  await ask(dot, { type: "setRole", role: "speaker" });
  await speakerOn(w, chat, dot);
  assert.equal(rowOf(amy, "gh:4").mic, "on");
  assert.equal((await ask(bea, { type: "mute", id: "gh:4" })).ok, true);
  assert.equal(rowOf(amy, "gh:4").mic, "muted");
  assert.equal(notices(dot, "muted").length, 1);
  const c = dot.a.model.conns.get(dot.connId);
  assert.equal(c.forced, true);
  assert.equal(dot.a.media.authorizedFor(dot.a.model.conns.get(amy.connId)).has("gh:4"), false, "a host-muted voice is not pulled");
  assert.equal((await ask(dot, { type: "setMic", muted: false })).ok, true, "only they unmute themselves");
  assert.equal(c.forced, false);
  assert.equal(rowOf(amy, "gh:4").mic, "on");
  assert.equal((await ask(bea, { type: "demote", id: "gh:4" })).ok, true);
  assert.equal(rowOf(amy, "gh:4").role, "listener");
  assert.equal(you(dot).speak, "none", "moved to listening, they must ask again");
});

test("rule: hosted throws drain one at a time, with account cooldowns and a separate, non-extending voice mute", async () => {
  now += START_GAP_MS;
  const w = await world(), { chat } = await startChat(w.env, host(1), { title: "Volley", zone: "none" });
  const amy = await connect(w, chat.id, 1), bea = await connect(w, chat.id, 2), dot = await connect(w, chat.id, 4);
  const a = w.objects.get(chatName(chat.id)).a, listener = a.model.conns.get(bea.connId);
  const lob = (p, to = "gh:4") => ask(p, { type: "throw", item: "poop", to, from: "gh:42" });
  const settings = (p, threshold, enabled = true) => ask(p, { type: "throwSettings", threshold, enabled });
  const meter = () => a.throws.snapshot("gh:1").meters.find(([id]) => id === "gh:4")?.[1];
  assert.deepEqual(a.chatInfo().throws, { enabled: true, threshold: 5, gap: 10000, fade: 1000, duration: 10000, recovery: 10000 });
  assert.equal((await lob(amy, "gh:1")).error.code, "not_allowed");
  assert.equal((await lob(amy)).error.code, "not_speaking");
  assert.equal((await lob(amy, "gh:333")).error.code, "not_speaking");
  assert.equal((await ask(amy, { type: "throw", item: "rocket", to: "gh:4" })).error.code, "malformed");
  assert.equal((await settings(amy, 1)).error.code, "malformed");
  await ask(amy, { type: "cohost", id: "gh:2", on: true });
  await ask(bea, { type: "cohostAnswer", accept: true });
  assert.equal((await settings(bea, 3)).error.code, "not_host");
  await ask(amy, { type: "invite", id: "gh:4" });
  await ask(dot, { type: "setRole", role: "speaker" });
  await speakerOn(w, chat, dot);
  a.media.states.set(dot.connId, { pub: "sample", track: "mic", gen: 1 });
  const audible = () => a.media.authorizedFor(listener).has("gh:4");
  assert.ok(audible());
  const group = [];
  for (let i = 9; i < 20; i++) group.push(await connect(w, chat.id, i));
  const again = await connect(w, chat.id, 9);
  assert.ok((await lob(group[0])).ok);
  assert.ok((await lob(group[1])).ok);
  const until = meter().drain;
  assert.equal(until, now + 2000);
  now += 1400;
  assert.ok((await lob(group[2])).ok);
  assert.equal(meter().drain, until + 1000, "the first expired, the second still fades on schedule");
  assert.equal((await lob(again, "gh:1")).error.retryAfter, 9);
  a.throws.flush();
  const hits = (p) => p.ws.sent.filter((m) => m.type === "throws").flatMap((m) => m.hits);
  assert.deepEqual(hits(amy).map(([id]) => id), ["x:9", "x:10", "x:11"]);
  assert.deepEqual(hits(dot), hits(amy));
  assert.ok((await settings(amy, 3)).ok);
  assert.equal(meter(), undefined);
  assert.equal((await lob(again)).error.code, "cooldown");
  for (const p of group.slice(3)) assert.ok((await lob(p)).ok);
  assert.equal(audible(), false);
  const release = now + 10000;
  assert.equal(meter().mute, release);
  assert.equal(a.model.conns.get(dot.connId).mic, "on", "temporary mute does not change the speaker's mic");
  a.throws.flush();
  const late = await connect(w, chat.id, 20);
  assert.deepEqual(hits(late), []);
  assert.equal(late.ws.sent.find((m) => m.type === "snapshot").throws.meters[0][1].mute, release);
  const ctx = w.objects.get(chatName(chat.id)).ctx, wake = new Audience(ctx, w.env);
  await ctx.ready;
  assert.ok(wake.throws.muted("gh:4"));
  assert.equal(wake.throws.snapshot("x:9").ready, until + 8000);
  now += 9000;
  assert.ok((await lob(again)).ok);
  assert.ok((await settings(amy, 0, false)).ok);
  assert.equal((await lob(late)).error.code, "not_allowed");
  assert.ok(!audible());
  now = release;
  await a.alarm();
  assert.ok(audible());
  await settings(amy, 3);
  assert.ok((await lob(late)).ok);
  assert.equal(meter().mute, release, "recovery does not extend the mute");
  now += 10000;
  await a.alarm();
  assert.equal(meter(), undefined);
  for (const p of group.slice(0, 3)) assert.ok((await lob(p)).ok);
  await ask(amy, { type: "mute", id: "gh:4" });
  now += 20000;
  await a.alarm();
  assert.equal(audible(), false, "the host's mute remains after recovery");
  await settings(amy, 0);
  assert.ok((await lob(group[3], "gh:2")).ok);
  assert.ok((await lob(group[4], "gh:1")).ok);
  assert.deepEqual(a.throws.snapshot("gh:1").meters, []);
  const custom = { enabled: true, threshold: 3, gap: 5000, fade: 2000, duration: 15000, recovery: 30000 };
  const change = (p, opts) => ask(p, { type: "throwSettings", ...custom, ...opts });
  assert.equal((await change(bea)).error.code, "not_host");
  for (const key of ["gap", "fade", "duration", "recovery"]) assert.equal((await change(amy, { [key]: 1 })).error.code, "malformed");
  assert.ok((await change(amy)).ok);
  assert.deepEqual(a.chatInfo().throws, custom);
  assert.ok((await lob(group[0])).ok);
  assert.equal(meter().drain, now + 2000);
  assert.equal((await lob(again)).error.retryAfter, 5);
  for (const p of group.slice(1, 3)) assert.ok((await lob(p)).ok);
  assert.equal(meter().mute, now + 15000);
  assert.ok((await change(amy, { duration: 3000, recovery: 5000 })).ok);
  now += 15000;
  await a.alarm();
  assert.equal(meter().mute, now);
  now += 30000;
  await a.alarm();
  assert.equal(meter(), undefined);
  await ask(amy, { type: "end" });
  await w.settle();
  for (const prefix of ["meter:", "throw:"]) assert.equal((await ctx.storage.list({ prefix })).size, 0);
});

test("removed from a chat: their sockets close, and they stay out until it ends", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Remove", zone: "none" });
  const amy = await connect(w, chat.id, 1), zed = await connect(w, chat.id, 9);
  assert.equal(you(zed).speak, "none");
  assert.equal((await ask(amy, { type: "remove", id: "x:9" })).ok, true);
  assert.equal(notices(zed, "removed").length, 1);
  assert.equal(zed.ws.closed.code, 4403);
  assert.equal(rowOf(amy, "x:9"), undefined);
  const again = await connect(w, chat.id, 9);
  assert.equal(again.connId, undefined);
  assert.equal(again.ws.closed.code, 4403);
});

test("the host's hold: a minute, then a co-host takes over; with none the chat ends for everyone and leaves the list", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Hold", zone: "none" });
  const amy = await connect(w, chat.id, 1), bea = await connect(w, chat.id, 2);
  await ask(amy, { type: "cohost", id: "gh:2", on: true });
  await ask(bea, { type: "cohostAnswer", accept: true });
  const { a, ctx } = w.objects.get(chatName(chat.id));
  const left = now;
  await a.webSocketClose(amy.ws);
  await w.settle();
  assert.equal(ctx.alarm, left + QUIET_MS, "the host's leaving sets the alarm itself: first for the quiet hold");
  assert.equal(rowOf(bea, "gh:1").rank, "host", "a host's drop shows nobody anything yet");
  now = left + QUIET_MS;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  await w.settle();
  assert.deepEqual([rowOf(bea, "gh:1").rank, rowOf(bea, "gh:1").reconnecting], ["host", true], "past the quiet moments: reconnecting, in place");
  assert.equal(ctx.alarm, left + QUIET_MS + SWEEP_MS, "then every SWEEP_MS while someone holds the stage, to look for a silent connection");
  now = left + HOST_HOLD_MS;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  assert.deepEqual(notices(bea, "host").map((n) => n.id), ["gh:2"]);
  assert.equal(you(bea).rank, "host");
  assert.equal(rowOf(bea, "gh:2").rank, "host");
  await a.webSocketClose(bea.ws);
  await w.settle();
  now += HOST_HOLD_MS;
  await a.alarm();
  await w.settle();
  assert.equal(w.directory.has(chat.id), false, "an ended chat leaves the list");
  const late = await connect(w, chat.id, 3);
  assert.equal(late.ws.closed.code, 4404);
});

test("a host gone silent (airplane mode: no close, no pings): found by the alarm's sweep, and the hold counts from the last ping", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Silent", zone: "none" });
  const amy = await connect(w, chat.id, 1), bea = await connect(w, chat.id, 2);
  await ask(amy, { type: "cohost", id: "gh:2", on: true });
  await ask(bea, { type: "cohostAnswer", accept: true });
  await w.settle();
  const { a, ctx } = w.objects.get(chatName(chat.id));
  assert.ok(ctx.alarm <= now + SWEEP_MS, "someone on the stage: the alarm looks every SWEEP_MS");
  const quiet = now;
  amy.ws.silentAt = quiet;
  // The sweeps before SILENT_MS change nothing; the first one past it closes the host's socket as silent.
  for (let t = SWEEP_MS; t < SILENT_MS; t += SWEEP_MS) {
    now = quiet + t;
    await ctx.storage.setAlarm(null);
    await a.alarm();
    await w.settle();
    assert.equal(amy.ws.closed, null, "not yet silent long enough");
  }
  now = quiet + SILENT_MS;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  await w.settle();
  assert.equal(amy.ws.closed.code, CLOSE.silent);
  assert.deepEqual([rowOf(bea, "gh:1").rank, rowOf(bea, "gh:1").reconnecting], ["host", true], "reconnecting at once: the quiet moments counted from the last ping");
  // Two minutes after the last ping, not after the sweep found it, the co-host hosts.
  now = quiet + HOST_HOLD_MS - 1;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  assert.equal(you(bea).rank, "cohost", "not before the minute");
  now = quiet + HOST_HOLD_MS;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  await w.settle();
  assert.deepEqual(notices(bea, "host").map((n) => n.id), ["gh:2"]);
  assert.equal(you(bea).rank, "host");
});

test("a drop the runtime reports late counts from the last ping too; one reported at once counts from then", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Late", zone: "none" });
  const amy = await connect(w, chat.id, 1), bea = await connect(w, chat.id, 2);
  await ask(amy, { type: "cohost", id: "gh:2", on: true });
  await ask(bea, { type: "cohostAnswer", accept: true });
  await w.settle();
  const { a, ctx } = w.objects.get(chatName(chat.id));
  const quiet = now;
  amy.ws.silentAt = quiet;
  // The runtime notices the dead connection 30 s later, before the sweep would have.
  now = quiet + LATE_MS + 10000;
  await a.webSocketClose(amy.ws);
  await w.settle();
  now = quiet + HOST_HOLD_MS;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  await w.settle();
  assert.equal(you(bea).rank, "host", "a minute from the last ping");
  // A clean close counts from the moment it came: the old host back, made a co-host by the new one, who then leaves.
  const cyd = await connect(w, chat.id, 1);
  await ask(bea, { type: "cohost", id: "gh:1", on: true });
  await ask(cyd, { type: "cohostAnswer", accept: true });
  await w.settle();
  assert.equal(you(cyd).rank, "cohost");
  const left = now;
  await a.webSocketClose(bea.ws);
  await w.settle();
  now = left + HOST_HOLD_MS - 1;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  assert.equal(you(cyd).rank, "cohost", "a close reported at once holds the full minute");
});

test("Switch here: the same account taking its own voice to the island's page keeps a co-host's rank and the stage", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Handoff", zone: "none" });
  const amy = await connect(w, chat.id, 1), bea = await connect(w, chat.id, 2);
  const a = w.objects.get(chatName(chat.id)).a;
  await ask(amy, { type: "cohost", id: "gh:2", on: true });
  await ask(bea, { type: "cohostAnswer", accept: true });
  assert.equal((await ask(bea, { type: "setRole", role: "speaker" })).ok, true);
  await speakerOn(w, chat.id, bea);
  const offers = notices(bea, "cohost_offer").length;
  // Bea's island page (its `ob_` principal) takes her voice on her word.
  const island = await connect(w, chat.id, 2, { principal: "ob_2" });
  const taken = await ask(island, { type: "setRole", role: "speaker", takeover: true });
  await w.settle();
  assert.equal(taken.ok, true);
  assert.equal(a.roles.rankOf("gh:2"), "cohost", "still a co-host");
  assert.equal(notices(bea, "cohost_offer").length, offers, "no offer card: she did not leave the stage");
  assert.ok(bea.ws.sent.some((m) => m.type === "you" && m.reason === "moved"), "Ooga Chat's page hears its voice moved");
  assert.equal(a.model.conns.get(island.connId).lease.state, "pending", "the island page holds the lease");
});

test("a speaker found silent holds their place on the stage from the last ping, not from when the sweep found them", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Held", zone: "none" });
  const amy = await connect(w, chat.id, 1), bea = await connect(w, chat.id, 2);
  const { a, ctx } = w.objects.get(chatName(chat.id));
  await ask(amy, { type: "invite", id: "gh:2" });
  assert.equal((await ask(bea, { type: "setRole", role: "speaker" })).ok, true);
  await speakerOn(w, chat.id, bea);
  const quiet = now;
  bea.ws.silentAt = quiet;
  now = quiet + SILENT_MS;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  await w.settle();
  assert.equal(bea.ws.closed.code, CLOSE.silent);
  assert.deepEqual(a.roles.held(quiet + STAGE_HOLD_MS - 1), ["gh:2"], "held until a minute after the last ping");
  assert.deepEqual(a.roles.held(quiet + STAGE_HOLD_MS), [], "and no longer");
});

test("End chat: everyone hears it, every socket closes, and the list forgets it", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "End", zone: "none" });
  const amy = await connect(w, chat.id, 1), cyd = await connect(w, chat.id, 3);
  assert.equal(cyd.ws.sent.find((m) => m.type === "snapshot").zone, "main", "hosted voice uses the main roster");
  await ask(amy, { type: "end" });
  assert.equal(notices(cyd, "ended").length, 1);
  assert.equal(cyd.ws.closed.code, 4404);
  assert.equal(amy.ws.closed.code, 4404);
  await w.settle();
  assert.equal(w.directory.has(chat.id), false);
});

test("one voice an account: taking the stage in a second chat ends the lease in the first", async () => {
  now += START_GAP_MS;
  const w = await world();
  const one = (await startChat(w.env, host(1), { title: "One", zone: "none" })).chat;
  const two = (await startChat(w.env, host(2), { title: "Two", zone: "none" })).chat;
  const amy = await connect(w, one.id, 1);
  await ask(amy, { type: "setRole", role: "speaker" });
  await w.settle();
  assert.equal(w.directory.voices.get("gh:1"), one.id);
  await connect(w, two.id, 2);
  const amyThere = await connect(w, two.id, 1);
  await ask(amyThere, { type: "ask" });
  const bea = { a: w.env.AUDIENCE.getByName(chatName(two.id)), ws: [...w.env.AUDIENCE.getByName(chatName(two.id)).sockets.values()][0] };
  await ask(bea, { type: "invite", id: "gh:1" });
  await ask(amyThere, { type: "setRole", role: "speaker" });
  await w.settle();
  assert.equal(w.directory.voices.get("gh:1"), two.id);
  assert.equal(amy.a.model.conns.get(amy.connId).lease, null, "the first chat's lease ended");
  assert.ok(amy.ws.sent.some((m) => m.type === "you" && m.reason === "moved"), "and says it moved");
});

test("the bridge reaches a chat only while the directory lists it", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Bridge", zone: "none" });
  const p = who(1);
  const assertion = JSON.stringify({ v: BRIDGE_VERSION, env: "staging", principal: { id: p.principal, provider: "github", providerUserId: "1", login: "amy", display: "Amy" },
    eligible: true, sessionExpiresAt: now + 3600000 });
  const req = (id) => new Request("https://chat-bridge.invalid/audience", { headers: { upgrade: "websocket", "x-ooga-chat-assertion": assertion, "x-chat-id": id } });
  assert.equal((await bridgeFetch(w.env, req(chat.id))).status, 101);
  assert.equal((await bridgeFetch(w.env, req("AAAAAAAAAAAAAAAA"))).status, 404, "an unknown chat makes no object");
  assert.equal((await bridgeFetch(w.env, req("bad"))).status, 404);
  assert.equal((await bridgeFetch({ ...w.env, OOGA_CHAT_FEATURES: "bridge" }, req(chat.id))).status, 503, "chats switched off");
});



test("the island's call mark: a page says it is in a chat's voice, only as a boolean, and the room offers it only with chats on", async () => {
  const { parseClientMessage, callFeatures } = await import("../src/protocol.js");
  assert.deepEqual(parseClientMessage(JSON.stringify({ t: "call", on: true })), { t: "call", on: true });
  assert.equal(parseClientMessage(JSON.stringify({ t: "call", on: "yes" })), null);
  assert.deepEqual(callFeatures({ OOGA_CHAT_FEATURES: "chats" }), ["call-v1"]);
  assert.deepEqual(callFeatures({ OOGA_CHAT_FEATURES: "bridge" }), []);
});

test("a chat seats thirty-two speakers by default, none of whom needs one of the zone's eight cloud seats", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Big stage", zone: "live" }, true);
  const amy = await connect(w, chat.id, 1);
  assert.equal(amy.ws.sent.find((m) => m.type === "snapshot").limits.chatSpeakers, 32);
  const people = [amy];
  for (let n = 20; n < 31; n++) {
    const p = await connect(w, chat.id, n);
    await ask(amy, { type: "invite", id: idOf(n) });
    people.push(p);
  }
  await ask(amy, { type: "setRole", role: "speaker" });
  for (const p of people.slice(1)) await ask(p, { type: "setRole", role: "speaker" });
  for (const p of people) {
    const c = p.a.model.conns.get(p.connId);
    assert.equal(p.a.model.activate(p.connId, c.lease.generation).ok, true, "a ninth speaker and beyond still speaks");
    assert.equal(c.lease.seat, null, "no cloud seat over the real island");
    assert.deepEqual(await p.a.clouds(), [], "a chat-only speaker never appears on a Mainland cloud");
    assert.equal(p.a.model.people.has(c.id), true, "stage and audio lease remain");
  }
});

test("allow back: the removed list reaches hosts and co-hosts alone, and an allowed account joins again as a listener", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Allow", zone: "none" });
  const amy = await connect(w, chat.id, 1), cyd = await connect(w, chat.id, 3), zed = await connect(w, chat.id, 9);
  await ask(amy, { type: "remove", id: "x:9" });
  const list = amy.ws.sent.filter((m) => m.type === "removed").at(-1).list;
  assert.deepEqual(list.map((r) => [r.id, r.login]), [["x:9", "p9"]]);
  assert.equal(cyd.ws.sent.some((m) => m.type === "removed"), false, "a listener never sees who was removed");
  assert.equal((await ask(cyd, { type: "allow", id: "x:9" })).error.code, "not_host");
  await ask(amy, { type: "cohost", id: "gh:3", on: true });
  await ask(cyd, { type: "cohostAnswer", accept: true });
  assert.equal(cyd.ws.sent.filter((m) => m.type === "removed").at(-1).list.length, 1, "a new co-host is told who is removed");
  assert.equal((await ask(cyd, { type: "allow", id: "x:9" })).ok, true);
  assert.deepEqual(amy.ws.sent.filter((m) => m.type === "removed").at(-1).list, []);
  const back = await connect(w, chat.id, 9);
  assert.ok(back.connId, "allowed back in");
  assert.deepEqual([you(back).speak, you(back).request, rowOf(amy, "x:9").role], ["none", "", "listener"]);
  assert.equal(zed.ws.closed.code, 4403);
});

test("rows say how long each has held their place and which app they came from, so a roster can put the longest first", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Order", zone: "none" });
  const amy = await connect(w, chat.id, 1);
  now += 1000;
  const cyd = await connect(w, chat.id, 3);
  now += 1000;
  await ask(amy, { type: "cohost", id: "gh:3", on: true });
  await ask(cyd, { type: "cohostAnswer", accept: true });
  const a = w.env.AUDIENCE.getByName(chatName(chat.id));
  const islandIn = await a.fetch(new Request(`https://audience.invalid/connect?chat=${chat.id}`, { headers: { upgrade: "websocket",
    "x-audience-principal": JSON.stringify({ ...who(4), principal: "ob_4", avatar: null }) } }));
  assert.equal(islandIn.status, 101);
  const ws = [...a.sockets.values()].at(-1);
  await a.webSocketMessage(ws, JSON.stringify({ type: "join", protocol: CHAT_PROTOCOL }));
  const row = (id) => rowOf(amy, id);
  assert.ok(row("gh:1").since < row("gh:3").since, "joined earlier, listed earlier");
  assert.equal(row("gh:3").rankSince, now, "a co-host since they were made one");
  assert.deepEqual([row("gh:1").via, row("gh:4").via], ["app", "island"], "an island page's connection is the island's");
  await ask(amy, { type: "setRole", role: "speaker" });
  const c = amy.a.model.conns.get(amy.connId);
  now += 1000;
  amy.a.model.activate(amy.connId, c.lease.generation);
  await amy.a.flush();
  assert.equal(row("gh:1").since, now, "a speaker since they took the stage");
});



test("one voice an account with the island: a chat tells the island room when a GitHub account takes and leaves its stage", async () => {
  now += START_GAP_MS;
  const w = await world();
  const told = [];
  w.env.ROOM = { getByName: name => ({ chatVoice: async (id, chat, on) => { told.push([name, id, chat, on]); return { ok: true }; } }) };
  const { chat } = await startChat(w.env, host(1), { title: "Island", zone: "none" });
  const amy = await connect(w, chat.id, 1), zed = await connect(w, chat.id, 9);
  await ask(amy, { type: "setRole", role: "speaker" });
  await w.settle();
  assert.deepEqual(told, [["island", 1, chat.id, true], ["emberden-aquarium", 1, chat.id, true]], "both rooms hear the account took the stage");
  await ask(amy, { type: "invite", id: "x:9" });
  await ask(zed, { type: "setRole", role: "speaker" });
  await w.settle();
  assert.equal(told.length, 2, "an X account has no island voice to end");
  await ask(amy, { type: "setRole", role: "listener" });
  await w.settle();
  assert.deepEqual(told.slice(2), [["island", 1, chat.id, false], ["emberden-aquarium", 1, chat.id, false]], "and that it left it");
  Object.assign(w.env, { ENVIRONMENT: "staging", SITE_VOICE: "1", MOVEMENT_HOST: "partitioned" });
  await ask(amy, { type: "setRole", role: "speaker" });
  await w.settle();
  assert.deepEqual(told.slice(4), [["island", 1, chat.id, true]], "the canonical island resolves the current seat privately");
});



test("the island room: an account on a chat's stage leaves island voice, shows in a call everywhere, and taking voice back ends the chat's lease", async () => {
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const protocol = await import("../src/protocol.js");
  const studio = await import("../src/studio-policy.js");
  const { getPlayer } = await import("../src/db.js");
  const source = readFileSync(new URL("../src/room.js", import.meta.url), "utf8").replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "")
    .replace("export class Room", "class Room") + "\nglobalThis.Room = Room;";
  const context = { ...protocol, ...studio, getPlayer, DurableObject: class {}, WebSocketRequestResponsePair: class {}, sfuClient: () => null, CAST_ROWS: [], Date, Map, Set, Response, Promise };
  runInNewContext(source, context);
  context.Room.prototype.inspect = protocol.inspectReporter(null, {}, "Room", () => "", () => null);
  context.Room.prototype.world = protocol.worldReporter(null, {}, () => null);
  context.Room.prototype.cast = protocol.castIndex([]);
  const room = Object.create(context.Room.prototype);
  const stored = new Map(), yielded = [];
  room.ctx = { storage: { put: async (k, v) => { stored.set(k, v); } }, waitUntil: (task) => task };
  room.env = { OOGA_CHAT_FEATURES: "chats", AUDIENCE: { getByName: (name) => ({ yieldVoice: async (id) => { yielded.push([name, id]); } }) } };
  room.sockets = new Map(); room.players = new Map(); room.chatBuckets = new Map(); room.pinTries = new Map(); room.chat = protocol.chatLog(); room.chatVoices = new Map();
  room.studio = studio.studioState(0);
  room.clearVoice = async (p) => { p.voice.track = null; p.voice.pub = null; };
  room.updateVoice = () => {};
  const join = (id) => {
    const ws = { sent: [], deserializeAttachment: () => ({ id }), serializeAttachment() {}, send: (text) => ws.sent.push(JSON.parse(text)) };
    const p = room.record(ws, { id, login: `p${id}`, display: `P${id}`, contributor: true, body: `p${id}`, x: 0, y: 0, z: 0, yaw: 0 });
    room.players.set(id, p);
    return { ws, p };
  };
  const amy = join(1), bea = join(2);
  amy.p.voice.track = "mic"; amy.p.voice.pub = "s1";
  assert.equal((await room.chatVoice(1, "AAAAAAAAAAAAAAAA", true)).ok, true);
  assert.equal(protocol.inVoice(amy.p), false, "island voice ended");
  assert.ok(amy.ws.sent.some((m) => m.t === "voice-moved"));
  assert.ok(amy.ws.sent.some((m) => m.t === "voice-elsewhere" && m.on === true), "her page can offer Switch here");
  assert.ok(bea.ws.sent.some((m) => m.t === "call" && m.id === 1 && m.on === true), "everyone sees her in a call");
  assert.equal(room.view(amy.p).call, true);
  assert.equal(JSON.stringify(stored.get("chatVoices")), '[[1,"AAAAAAAAAAAAAAAA"]]', "kept across a nap");
  amy.p.voice.track = "mic";
  let refuse = true;
  room.env.AUDIENCE = { getByName: (name) => ({ yieldVoice: async (id) => { if (refuse) throw new Error("unreachable"); yielded.push([name, id]); } }) };
  room.voiceState(amy.p);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(room.chatVoices.get(1), "AAAAAAAAAAAAAAAA", "a chat that could not be reached keeps the entry, to be asked again");
  refuse = false;
  await room.takeVoiceBack(amy.p);
  assert.deepEqual(yielded, [["chat:AAAAAAAAAAAAAAAA", "gh:1"]], "taking island voice back ends the chat's lease");
  assert.equal(room.view(amy.p).call, undefined);
  assert.ok(amy.ws.sent.some((m) => m.t === "voice-elsewhere" && m.on === false), "and her page hears its voice is here again");
  assert.equal((await room.chatVoice(1, "AAAAAAAAAAAAAAAA", false)).ok, true, "the chat's own word after is harmless");
  await room.chatVoice(1, "BBBBBBBBBBBBBBBB", true);
  await room.chatVoice(1, "CCCCCCCCCCCCCCCC", false);
  assert.equal(room.chatVoices.get(1), "BBBBBBBBBBBBBBBB", "a stale chat never clears a newer one");
});



test("contract: a player waveform resolves one live public chat without exposing app listeners or held seats", async t => {
  now += START_GAP_MS;
  const w = await world(), db = await import("../src/db.js"), { handleChats } = await import("../src/chats.js");
  const DB = islandDb();
  t.after(() => DB.raw.close());
  const config = readJsonc(new URL("../../wrangler.production.jsonc", import.meta.url));
  const env = { ...w.env, ...config.vars, DB, OOGATRON: { fetch: async () => Response.json({ contributors: [] }) } };
  await db.upsertPlayerFromGitHub(DB, { id: 95375789, login: "w-s-bitcoin" });
  const cookie = "__Host-obl_session=" + await db.createSession(DB, 95375789, "test");
  const lookup = (player, headers = {}) => {
    const req = new Request(env.SITE_ORIGIN + "/api/chats/player", { method: "POST",
      headers: { cookie, origin: env.SITE_ORIGIN, ...headers }, body: JSON.stringify({ player }) });
    return handleChats(req, env, new URL(req.url));
  };
  assert.equal((await lookup(2, { cookie: "" })).status, 401);
  assert.equal((await lookup(2, { origin: "https://elsewhere.invalid" })).status, 403);
  assert.equal((await lookup("gh:2")).status, 400);
  const first = (await startChat(w.env, host(1), { title: "Room", zone: "none" })).chat;
  const other = (await startChat(w.env, host(2), { title: "Room", zone: "live" }, true)).chat;
  const bea = await connect(w, other.id, 2);
  await connect(w, first.id, 3);
  assert.deepEqual(await (await lookup(3)).json(), { chat: null }, "standalone listener");
  const island = await connect(w, first.id, 2, { principal: "ob_2" });
  await w.settle();
  const result = await lookup(2);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.deepEqual(await result.json(), { chat: w.directory.list().find(c => c.id === first.id) });
  assert.equal((await ask(bea, { type: "setRole", role: "speaker" })).ok, true);
  await speakerOn(w, other.id, bea);
  assert.equal((await (await lookup(2)).json()).chat.id, other.id, "the active stage wins across devices");
  await bea.a.webSocketClose(bea.ws);
  assert.equal((await (await lookup(2)).json()).chat.id, first.id, "a held stage is not a call");
  await island.a.webSocketClose(island.ws);
  assert.deepEqual(await (await lookup(2)).json(), { chat: null });
  await connect(w, first.id, 4, { principal: "ob_4" });
  await w.settle();
  await w.directory.end(first.id);
  assert.deepEqual(await (await lookup(4)).json(), { chat: null }, "an unlisted chat cannot be opened");
  env.ROOM_LIMITER = { limit: async () => ({ success: false }) };
  assert.equal((await lookup(2)).status, 429);
  await w.settle();
});

test("the preview: a chat's stage and counts, before joining; an open stage invites an asker at once and everyone hears it opened", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Preview", zone: "none" });
  const amy = await connect(w, chat.id, 1), cyd = await connect(w, chat.id, 3);
  await connect(w, chat.id, 4);
  await ask(cyd, { type: "ask" });
  const { previewChat } = await import("../src/chat-directory.js");
  const look = await previewChat(w.env, chat.id);
  assert.deepEqual({ title: look.chat.title, open: look.chat.open, stage: look.stage.map((r) => [r.id, r.rank]), listeners: look.listeners, requests: look.requests },
    { title: "Preview", open: false, stage: [["gh:1", "host"]], listeners: 2, requests: 1 });
  assert.equal(look.stage.some((r) => "self" in r), false);
  assert.equal(await previewChat(w.env, "AAAAAAAAAAAAAAAA"), null, "an unknown chat makes no object");
  assert.equal((await ask(cyd, { type: "open", on: true })).error.code, "not_host");
  assert.equal((await ask(amy, { type: "open", on: true })).ok, true);
  assert.deepEqual(cyd.ws.sent.filter((m) => m.type === "chat").at(-1).chat.open, true, "everyone hears the stage opened");
  assert.equal(notices(cyd, "invited").at(-1).open, true, "the waiting asker is approved");
  assert.equal(you(cyd).speak, "eligible");
  const dot = { a: cyd.a, ws: [...cyd.a.sockets.values()].at(-1) };
  assert.equal((await ask(dot, { type: "ask" })).ok, true);
  assert.equal(notices(dot, "invited").length, 1, "an ask on an open stage is an invite");
  assert.equal(notices(amy, "asked").length, 1, "and asks no host");
  await w.settle();
  assert.equal(w.directory.list()[0].open, true, "the list shows an open stage");
  assert.equal((await ask(amy, { type: "open", on: false })).ok, true);
  const newcomer = await connect(w, chat.id, 5);
  assert.equal((await ask(newcomer, { type: "ask" })).ok, true);
  const closed = await previewChat(w.env, chat.id);
  assert.equal(closed.chat.open, false);
  assert.equal(closed.requests, 1, "new requests wait again after the host switches open mic off");
});



test("leave is asked again after the waits; a ban that can't be read refuses; Leave voice gives the stage up; leaving drops a request; an ended chat keeps nothing", async () => {
  now += START_GAP_MS;
  const w = await world();
  Object.assign(w.env, { REALTIME_APP_ID: "app", REALTIME_SECRET: "secret" });
  const { chat } = await startChat(w.env, host(1), { title: "Fixes", zone: "none" });
  const amy = await connect(w, chat.id, 1), cyd = await connect(w, chat.id, 3), dot = await connect(w, chat.id, 4);
  const a = w.objects.get(chatName(chat.id)).a;
  // An invite that lapses while the island is asked about the account is no lease.
  await ask(amy, { type: "invite", id: "gh:3" });
  const contributorFor = a.contributorFor;
  a.contributorFor = Object.assign(async (login) => { now += INVITE_MS; return contributorFor(login); }, { fresh: () => true });
  assert.equal((await ask(cyd, { type: "setRole", role: "speaker" })).error.code, "not_allowed");
  a.contributorFor = contributorFor;
  // A ban that could not be read refuses, even in a chat.
  a.env.DB = { prepare: () => ({ bind: () => ({ first: async () => { throw new Error("d1 down"); } }) }) };
  await ask(amy, { type: "invite", id: "gh:3" });
  const refused = await ask(cyd, { type: "setRole", role: "speaker" });
  assert.deepEqual([refused.error.code, refused.error.retryable], ["capability_unavailable", true]);
  delete a.env.DB;
  // Leave voice (publish/close) gives the place on the stage up.
  assert.equal((await ask(cyd, { type: "setRole", role: "speaker" })).ok, true);
  assert.equal(a.roles.mayLease("gh:3", now), true);
  const res = await a.mediaRequest("publish/close", new Request("https://audience.invalid/media/publish/close", { method: "POST",
    headers: { "x-audience-principal": JSON.stringify(who(3)) }, body: JSON.stringify({ connection: cyd.connId }) }));
  assert.equal(res.status, 200);
  assert.equal(new Map(a.roles.save().stage).has("gh:3"), false, "going back to listening on their own word gives the place up");
  assert.equal(a.roles.mayLease("gh:3", now), true, "but, once let on, they come back with Join voice and no approval");
  // A listener who leaves takes their request with them.
  await ask(dot, { type: "ask" });
  assert.deepEqual(a.roles.queue().map((q) => q.id), ["gh:4"]);
  await a.webSocketClose(dot.ws);
  assert.deepEqual(a.roles.queue(), []);
  // An ended chat keeps nothing but media cleanup's bookkeeping.
  await ask(amy, { type: "end" });
  for (const key of ["chat", "roles", "meta"]) assert.equal(await w.objects.get(chatName(chat.id)).ctx.storage.get(key), undefined, key);
});

test("a word the island room missed is kept and sent again from the alarm", async () => {
  now += START_GAP_MS;
  const w = await world();
  let up = false;
  const told = [];
  w.env.ROOM = { getByName: () => ({ chatVoice: async (id, chat, on) => { if (!up) throw new Error("room away"); told.push([id, on]); return { ok: true }; } }) };
  const { chat } = await startChat(w.env, host(1), { title: "Retry", zone: "none" });
  const amy = await connect(w, chat.id, 1);
  await ask(amy, { type: "setRole", role: "speaker" });
  await w.settle();
  const { a, ctx } = w.objects.get(chatName(chat.id));
  assert.deepEqual([...a.islandWords], [["gh:1", { on: true, chat: chat.id }]], "kept, with the chat it names");
  assert.ok(ctx.alarm <= now + 30000, "and the alarm will try again");
  up = true;
  await a.alarm();
  assert.deepEqual(told, [[1, true], [1, true]]);
  assert.equal(a.islandWords.size, 0);
});



test("legacy land starts and standalone broadcasts are refused, two live sessions leave voice available", async () => {
  now += START_GAP_MS;
  const w = await world();
  const start = (n, zone, island = true) => startChat(w.env, host(n), { title: "Pilot", zone }, island);
  for (const zone of ["dsb", "main"]) assert.equal((await start(1, zone)).code, "zone_unavailable");
  assert.equal((await start(1, "live", false)).code, "zone_unavailable");
  const replies = await Promise.all([1, 2, 3].map((n) => start(n, "live")));
  assert.equal(replies.filter((r) => r.ok).length, 2);
  assert.equal(replies[2].code, "streams_full");
  const voice = await start(3, "none", false);
  assert.ok(voice.ok);
  assert.equal((await w.directory.reserveLive(voice.chat.id, host(3).id)).code, "streams_full");
  await w.directory.end(replies[0].chat.id);
  assert.ok((await start(4, "live")).ok);
});

test("legacy chat wakes as Voice Only, discards travel data and retries isolated Room retirement even after ending", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Before upgrade", zone: "none" });
  const { ctx } = w.objects.get(chatName(chat.id));
  await w.settle();
  await ctx.storage.put({ chat: { ...await ctx.storage.get("chat"), zone: "main" }, copy: { opened: true, walkers: ["gh:1"] }, looks: "old" });
  let tries = 0;
  w.env.ROOM = { getByName: (name) => name === "island" ? { chatMembers: async () => ({ ok: true }) } : {
    async copyEnd() {
      if (name !== chatName(chat.id)) throw Error("wrong target");
      if (!tries++) throw Error("unreachable");
      return { ok: true };
    }
  } };
  const a = new Audience(ctx, w.env);
  await ctx.ready;
  assert.equal(a.chat.zone, "none");
  assert.equal(a.roles.host, "gh:1");
  assert.equal((await ctx.storage.get("chat")).zone, "none");
  for (const key of ["copy", "looks"]) assert.equal(await ctx.storage.get(key), undefined);
  await a.alarm();
  assert.equal(await ctx.storage.get("copyGone"), chat.id);
  await a.endChat("ended");
  const after = new Audience(ctx, w.env);
  await ctx.ready;
  await after.alarm();
  assert.equal(tries, 2);
  assert.equal(await ctx.storage.get("copyGone"), undefined);
  assert.equal(await ctx.storage.get("chat"), undefined);
});

test("a rename reaches a held host: their tile changes for everyone, and a wake keeps the new name", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Renamed", zone: "none" });
  const amy = await connect(w, chat.id, 1), bea = await connect(w, chat.id, 2);
  const { a, ctx } = w.objects.get(chatName(chat.id));
  await a.webSocketClose(amy.ws);
  await w.settle();
  assert.ok(a.model.people.get("gh:1").held, "the host's drop holds their place");
  assert.equal((await a.renamed("gh:1", "Amy Bold")).renamed, 1);
  assert.equal(rowOf(bea, "gh:1").display, "Amy Bold", "everyone in the chat sees it at once");
  const again = new Audience(ctx, w.env);
  await ctx.ready;
  assert.equal(again.model.people.get("gh:1").info.display, "Amy Bold", "a wake brings back the new name, not the old");
});

test("a chat with no land: Ooga Chat voice alone, its roster in the main zone's frames, its land none in the list and the chat", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Just talk", zone: "none" });
  assert.equal(chat.zone, "none");
  assert.equal(w.directory.list().find((c) => c.id === chat.id).zone, "none");
  const amy = await connect(w, chat.id, 1);
  const snap = amy.ws.sent.find((m) => m.type === "snapshot");
  assert.deepEqual([snap.zone, snap.chat.zone], ["main", "none"], "the frames name the roster's zone; the chat names its land");
  await ask(amy, { type: "setRole", role: "speaker" });
  assert.equal((await ask(amy, { type: "setRole", role: "speaker" })).ok, true, "people speak as in any chat");
  assert.equal((await startChat(w.env, host(2), { title: "Moon", zone: "moon" })).code, "zone_unavailable");
});



test("a co-host offer through the chat: the person hears it, accepting puts them on stage, Leave voice brings the offer back", async () => {
  now += START_GAP_MS;
  const w = await world();
  Object.assign(w.env, { REALTIME_APP_ID: "app", REALTIME_SECRET: "secret" });
  const { chat } = await startChat(w.env, host(1), { title: "Offer", zone: "none" });
  const amy = await connect(w, chat.id, 1), cyd = await connect(w, chat.id, 3);
  const a = w.objects.get(chatName(chat.id)).a;
  await ask(amy, { type: "cohost", id: "gh:3", on: true });
  assert.equal(notices(cyd, "cohost_offer").length, 1);
  assert.deepEqual(cyd.ws.sent.filter((m) => m.type === "chat").at(-1).chat.offers, ["gh:3"], "everyone's chat says who holds an offer");
  assert.equal((await ask(cyd, { type: "cohostAnswer", accept: "yes" })).error.code, "malformed");
  assert.equal((await ask(cyd, { type: "cohostAnswer", accept: true })).ok, true);
  assert.equal(notices(amy, "cohost").at(-1).id, "gh:3", "the host hears it accepted");
  assert.equal(you(cyd).speak, "eligible", "a co-host may take the stage at once");
  assert.equal((await ask(cyd, { type: "setRole", role: "speaker" })).ok, true);
  await a.mediaRequest("publish/close", new Request("https://audience.invalid/media/publish/close", { method: "POST",
    headers: { "x-audience-principal": JSON.stringify(who(3)) }, body: JSON.stringify({ connection: cyd.connId }) }));
  await w.settle();
  assert.deepEqual([you(cyd).rank, you(cyd).request], ["", "cohost"], "Leave voice: a listener with the offer back");
  assert.ok(notices(cyd, "cohost_offer").at(-1).again, "and told so");
  await ask(amy, { type: "cohost", id: "gh:3", on: false });
  assert.equal(notices(cyd, "cohost_retracted").length, 1, "the host withdraws it");
});

test.after(() => { Date.now = realNow; });

test("a short drop shows nobody anything: the speaker's tile stands, their place is kept for the cap, and back on stage they keep their place in the order", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Quiet", zone: "none" });
  const amy = await connect(w, chat.id, 1), bea = await connect(w, chat.id, 2);
  const { a, ctx } = w.objects.get(chatName(chat.id));
  await ask(amy, { type: "invite", id: "gh:2" });
  assert.equal((await ask(bea, { type: "setRole", role: "speaker" })).ok, true);
  await speakerOn(w, chat.id, bea);
  const since = rowOf(amy, "gh:2").since;
  const naming = () => amy.ws.sent.filter((m) => m.type === "delta" && [...m.upsert, ...m.remove].some((r) => r.id === "gh:2")).length;
  const before = naming();
  now += 1000;
  await a.webSocketClose(bea.ws);
  await w.settle();
  assert.equal(naming(), before, "nothing about them reaches anyone");
  assert.equal(rowOf(amy, "gh:2").role, "speaker");
  assert.equal(a.model.counts("main").chatSpeakers, 1, "their place counts against the speaker cap");
  now += 5000;
  const back = await connect(w, chat.id, 2);
  assert.equal(naming(), before, "back as a listener first: still nothing shows");
  now += 25000;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  await w.settle();
  assert.deepEqual([rowOf(amy, "gh:2").role, rowOf(amy, "gh:2").reconnecting], ["speaker", undefined], "a slow way back to the stage still stands in place, not reconnecting");
  assert.equal((await ask(back, { type: "setRole", role: "speaker" })).ok, true, "and on stage again with no approval");
  await speakerOn(w, chat.id, back);
  assert.equal(rowOf(amy, "gh:2").since, since, "where they stood in the order");
  await w.settle();
  assert.equal(await ctx.storage.get("quiet"), undefined, "and the hold it ended is gone from storage, so a wake can't bring it back");
  // A drop that lasts: the roster says so once the quiet hold passes, and Join voice still needs no approval.
  const left = now;
  await a.webSocketClose(back.ws);
  await w.settle();
  assert.equal(rowOf(amy, "gh:2").role, "speaker");
  now = left + QUIET_MS - 1;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  assert.equal(rowOf(amy, "gh:2").reconnecting, undefined, "nothing for the first moments");
  now = left + QUIET_MS;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  await w.settle();
  assert.deepEqual([rowOf(amy, "gh:2").role, rowOf(amy, "gh:2").reconnecting, rowOf(amy, "gh:2").since], ["speaker", true, since], "then reconnecting, in place");
  assert.equal(ctx.alarm, Math.min(left + STAGE_HOLD_MS, now + SWEEP_MS), "for the held place, or sooner for the host's sweep");
  now = left + STAGE_HOLD_MS;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  await w.settle();
  assert.equal(rowOf(amy, "gh:2"), undefined, "gone from the roster once their place lapses");
  now += HOST_HOLD_MS;
  const later = await connect(w, chat.id, 2);
  assert.equal(you(later).speak, "eligible", "once let on, they come back without asking");
  // Moved to listening by a host: they ask again.
  assert.equal((await ask(later, { type: "setRole", role: "speaker" })).ok, true);
  await ask(amy, { type: "demote", id: "gh:2" });
  assert.equal(you(later).speak, "none", "Request to speak again");
});

test("a microphone publishing again keeps a co-host's rank and tile; Leave voice gives them up for the offer card", async () => {
  now += START_GAP_MS;
  const w = await world();
  Object.assign(w.env, { REALTIME_APP_ID: "app", REALTIME_SECRET: "secret" });
  const { chat } = await startChat(w.env, host(1), { title: "Recover", zone: "none" });
  const amy = await connect(w, chat.id, 1), bea = await connect(w, chat.id, 2);
  const a = w.objects.get(chatName(chat.id)).a;
  await ask(amy, { type: "cohost", id: "gh:2", on: true });
  await ask(bea, { type: "cohostAnswer", accept: true });
  assert.equal((await ask(bea, { type: "setRole", role: "speaker" })).ok, true);
  await speakerOn(w, chat.id, bea);
  const offers = notices(bea, "cohost_offer").length;
  const close = (body) => a.mediaRequest("publish/close", new Request("https://audience.invalid/media/publish/close", { method: "POST",
    headers: { "x-audience-principal": JSON.stringify(who(2)) }, body: JSON.stringify({ connection: bea.connId, ...body }) }));
  assert.equal((await close({ recover: true })).status, 200);
  await w.settle();
  assert.equal(a.roles.rankOf("gh:2"), "cohost", "publishing again is not leaving");
  assert.equal(notices(bea, "cohost_offer").length, offers, "no offer card");
  assert.deepEqual([rowOf(amy, "gh:2").role, rowOf(amy, "gh:2").rank], ["speaker", "cohost"], "and the tile stands meanwhile");
  const { ctx } = w.objects.get(chatName(chat.id));
  now += QUIET_MS * 4;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  await w.settle();
  assert.equal(rowOf(amy, "gh:2").role, "speaker", "a slow recovery is still a speaker in place");
  assert.equal((await ask(bea, { type: "setRole", role: "speaker" })).ok, true);
  await speakerOn(w, chat.id, bea);
  assert.equal((await close({})).status, 200);
  assert.equal(a.roles.rankOf("gh:2"), "");
  assert.equal(notices(bea, "cohost_offer").at(-1).again, true, "Leave voice: a listener with the offer back");
});

test("a host signed out everywhere starts the hold, and the alarm is set for it", async () => {
  now += START_GAP_MS;
  const w = await world();
  const { chat } = await startChat(w.env, host(1), { title: "Signed out", zone: "none" });
  await connect(w, chat.id, 1);
  const { a, ctx } = w.objects.get(chatName(chat.id));
  await ctx.storage.setAlarm(null);
  assert.equal((await a.revoke({ id: who(1).principal }, "logout-all")).revoked, 1);
  assert.equal(ctx.alarm, now + HOST_HOLD_MS);
});

test("a chat ending while the island room is away still frees its speakers' island voice, from the alarm", async () => {
  now += START_GAP_MS;
  const w = await world();
  let up = false;
  const told = [];
  w.env.ROOM = { getByName: () => ({ chatVoice: async (id, chat, on) => { if (!up) throw new Error("room away"); told.push([id, chat, on]); return { ok: true }; } }) };
  const { chat } = await startChat(w.env, host(1), { title: "Away", zone: "none" });
  const amy = await connect(w, chat.id, 1);
  await ask(amy, { type: "setRole", role: "speaker" });
  await speakerOn(w, chat.id, amy);
  await ask(amy, { type: "end" });
  await w.settle();
  const { a, ctx } = w.objects.get(chatName(chat.id));
  assert.deepEqual([...a.islandWords], [["gh:1", { on: false, chat: chat.id }]], "the last word is kept");
  assert.equal(await ctx.storage.get("chat"), undefined, "nothing else of the chat");
  assert.ok((await ctx.storage.get("islandWords")).length);
  up = true;
  await ctx.storage.setAlarm(null);
  await a.alarm();
  assert.deepEqual(told, [[1, chat.id, false], [1, chat.id, false]]);
  assert.equal(a.islandWords.size, 0);
});

test("the island's Online Oogas: a chat reports its title and counts (speaking, listening, and who through Ooga Chat's app, by name) as they change, at most every 2 s, and its end's zeros are kept until the Room takes them", async () => {
  now += START_GAP_MS;
  const { MEMBERS_GAP_MS } = await import("../src/audience.js");
  const w = await world();
  let up = true, lastIds = null, lastPeople = null;
  const reports = [];
  w.env.ROOM = { getByName: () => ({ chatVoice: async () => ({ ok: true }),
    chatMembers: async (...args) => { if (!up) throw new Error("room away"); const [chat, title, speakers, listeners, ids, people] = args; reports.push({ chat, title, speakers, listeners, app: Array.isArray(ids) ? ids.length : -1, args: args.length }); lastIds = ids; lastPeople = people; return { ok: true }; } }) };
  const { chat } = await startChat(w.env, host(1), { title: "Members", zone: "none" });
  const amy = await connect(w, chat.id, 1);
  await w.settle();
  const { a, ctx } = w.objects.get(chatName(chat.id));
  assert.deepEqual(reports, [{ chat: chat.id, title: "Members", speakers: 1, listeners: 0, app: 1, args: 6 }], "the first change goes at once, six plain values: the host speaks, on stage or not");
  await connect(w, chat.id, 3);
  await connect(w, chat.id, 9);
  // Dot joins from the island's page (its `ob_` principal): counted, but not as Ooga Chat's.
  await connect(w, chat.id, 4, { principal: "ob_4" });
  await w.settle();
  assert.equal(reports.length, 1, "a burst waits out the gap");
  assert.ok(a.members.timer, "with one timer for its last change");
  // The timer's turn, without waiting for it.
  const fire = async () => { clearTimeout(a.members.timer); a.members.timer = 0; now += MEMBERS_GAP_MS; a.reportMembers(); await w.settle(); };
  await fire();
  assert.deepEqual(reports.at(-1), { chat: chat.id, title: "Members", speakers: 1, listeners: 3, app: 3, args: 6 }, "the whole burst in one report, the island's own not in `app`");
  assert.deepEqual([...lastIds].sort(), ["gh:1", "gh:3", "x:9"], "the app's accounts by id, for the Room to count each once");
  assert.deepEqual(lastPeople.map((p) => [p.id, p.login, p.display, p.speaking]), [["gh:1", "amy", "P1", true], ["gh:3", "cyd", "P3", false], ["x:9", "p9", "P9", false]],
    "and by name for Online Oogas, speakers first; the island page's own account (Dot) is not among them");
  assert.deepEqual([w.directory.list().find((c) => c.id === chat.id).speakers, w.directory.list().find((c) => c.id === chat.id).listeners], [1, 3], "the Chats list counts the same way");
  await ask(amy, { type: "setRole", role: "speaker" });
  await speakerOn(w, chat.id, amy);
  await w.settle();
  await fire();
  assert.deepEqual([reports.at(-1).speakers, reports.at(-1).listeners, reports.at(-1).app], [1, 3, 3], "the host taking the stage changes no count");
  const told = reports.length;
  // A microphone muted changes no count: nothing is sent.
  await ask(amy, { type: "setMic", muted: true });
  await w.settle();
  now += MEMBERS_GAP_MS;
  a.reportMembers();
  await w.settle();
  assert.equal(reports.length, told, "nothing while the counts are what the Room was told");
  // A report the Room misses goes again with the next change.
  up = false;
  await connect(w, chat.id, 5);
  await w.settle();
  if (a.members.timer) await fire();
  assert.equal(a.members.failed, true);
  up = true;
  now += MEMBERS_GAP_MS;
  await a.flush();
  await w.settle();
  assert.equal(reports.at(-1).listeners, 4, "the missed report is sent again");
  // The end, with the Room away: the zeros are kept and the alarm says them again.
  up = false;
  await ask(amy, { type: "end" });
  await w.settle();
  assert.equal(a.members.gone, chat.id);
  assert.equal(await ctx.storage.get("membersGone"), chat.id, "kept across a nap");
  assert.ok(ctx.alarm && ctx.alarm <= now + 30000, "and the alarm will try again");
  up = true;
  await a.alarm();
  assert.deepEqual(reports.at(-1), { chat: chat.id, title: "", speakers: 0, listeners: 0, app: 0, args: 6 }, "the Room hears the chat is over");
  assert.deepEqual(lastIds, []);
  assert.deepEqual(lastPeople, []);
  assert.equal(a.members.gone, null);
  assert.equal(await ctx.storage.get("membersGone"), undefined);
});


test("the island room keeps each chat's title, counts and app accounts for Online Oogas: stored, in the welcome only with the feature, every change broadcast, gone with nobody in it, kept over a wake, and dropped at the sweep once the directory no longer lists the chat", async () => {
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const protocol = await import("../src/protocol.js");
  const studio = await import("../src/studio-policy.js");
  const { getPlayer } = await import("../src/db.js");
  const source = readFileSync(new URL("../src/room.js", import.meta.url), "utf8").replace(/import\s+[\s\S]*?from\s+"[^"]+";/g, "")
    .replace("export class Room", "class Room") + "\nglobalThis.Room = Room;";
  const context = { ...protocol, ...studio, getPlayer, DurableObject: class {}, WebSocketRequestResponsePair: class {}, sfuClient: () => null, CAST_ROWS: [], Date, Map, Set, Response, Promise };
  runInNewContext(source, context);
  context.Room.prototype.inspect = protocol.inspectReporter(null, {}, "Room", () => "", () => null);
  context.Room.prototype.world = protocol.worldReporter(null, {}, () => null);
  context.Room.prototype.cast = protocol.castIndex([]);
  const { chatMembersRoom, CHATS_KEPT } = await import("../src/room-chat-members.js");
  const stored = new Map();
  let listed = ["AAAAAAAAAAAAAAAA", "BBBBBBBBBBBBBBBB"], readable = true;
  const make = (features) => {
    const room = Object.create(context.Room.prototype);
    room.ctx = { storage: { put: async (k, v) => { stored.set(k, structuredClone(v)); } }, waitUntil: (task) => task };
    room.env = { OOGA_CHAT_FEATURES: features, CHATS: { getByName: () => ({ list: async () => { if (!readable) throw new Error("away"); return listed.map((id) => ({ id })); } }) } };
    room.sockets = new Map(); room.players = new Map(); room.chatBuckets = new Map(); room.pinTries = new Map(); room.chat = protocol.chatLog(); room.chatVoices = new Map(); room.chatRosters = new Map();
    room.studio = studio.studioState(0);
    return room;
  };
  const room = make("chats");
  const join = (id) => {
    const ws = { sent: [], deserializeAttachment: () => ({ id }), serializeAttachment() {}, send: (text) => ws.sent.push(JSON.parse(text)) };
    const p = room.record(ws, { id, login: `p${id}`, display: `P${id}`, contributor: true, body: `p${id}`, x: 0, y: 0, z: 0, yaw: 0 });
    room.players.set(id, p);
    return { ws, p };
  };
  const bea = join(2);
  const heard = () => bea.ws.sent.filter((m) => m.t === "chat-summary");
  const online = () => bea.ws.sent.filter((m) => m.t === "chat-online").map((m) => m.n);
  assert.equal((await room.chatMembers("AAAAAAAAAAAAAAAA", "Dev call", 3, 12, ["gh:5", "gh:2", "x:9", "gh:5", "Amy"])).ok, true);
  assert.deepEqual(heard().at(-1), { t: "chat-summary", chat: "AAAAAAAAAAAAAAAA", title: "Dev call", speakers: 3, listeners: 12 }, "every page hears its title and counts, never an id");
  assert.deepEqual(online(), [2], "one number for N online: each app account once, the island's own player (Bea) left out, nothing that is not an id");
  await room.chatMembers("BBBBBBBBBBBBBBBB", "Crowd\u0007", -1, 2.5e6, ["x:9", "gh:7"]);
  assert.deepEqual(heard().at(-1), { t: "chat-summary", chat: "BBBBBBBBBBBBBBBB", title: "", speakers: 0, listeners: 1e6 }, "each value checked");
  assert.deepEqual(online(), [2, 3], "an account in two chats counted once");
  const count = heard().length;
  await room.chatMembers("BBBBBBBBBBBBBBBB", "Crowd\u0007", -1, 2.5e6, ["x:9", "gh:7"]);
  assert.equal(heard().length, count, "the same again tells nobody");
  const gh5 = join(5);
  chatMembersRoom.players(room);
  assert.deepEqual(online().at(-1), 2, "one of them come to the island is a player, no longer counted twice");
  room.players.delete(5);
  chatMembersRoom.players(room);
  assert.deepEqual(online().at(-1), 3);
  void gh5;
  assert.equal((await room.chatMembers("not a chat", "", 0, 0, [])).ok, false);
  assert.deepEqual(stored.get("chatMembers").map(([id, e]) => [id, Object.keys(e).sort().join()]), [["AAAAAAAAAAAAAAAA", "ids,listeners,people,speakers,title"], ["BBBBBBBBBBBBBBBB", "ids,listeners,people,speakers,title"]],
    "kept in storage: a title, counts, the app's account ids and their names");
  // Who they are, for Online Oogas: each app account once across chats, speaking if anywhere, the island's players left
  // out, anything malformed dropped, by name.
  const people = () => bea.ws.sent.filter((m) => m.t === "chat-people").map((m) => m.people);
  await room.chatMembers("BBBBBBBBBBBBBBBB", "Crowd", 1, 2, ["x:9", "gh:7", "gh:2"], [{ id: "x:9", login: "zed", display: "Zed", speaking: false },
    { id: "gh:7", login: "gus", display: "Gus\u0007", speaking: true }, { id: "gh:2", login: "p2", display: "P2" }, { id: "gh:8", login: "nobody", display: "Not in ids" }, { id: "Amy", login: "amy" }]);
  assert.deepEqual(people().at(-1), [{ id: "gh:7", login: "gus", display: "gus", speaking: true }, { id: "x:9", login: "zed", display: "Zed", speaking: false }],
    "by name, a name with a control character shown as the login, nobody outside the chat's ids, the island's own player (Bea) left out");
  const shown = people().length;
  await room.chatMembers("BBBBBBBBBBBBBBBB", "Crowd", 1, 2, ["x:9", "gh:7", "gh:2"], [{ id: "x:9", login: "zed", display: "Zed" }, { id: "gh:7", login: "gus", display: "Gus\u0007", speaking: true }]);
  assert.equal(people().length, shown, "the same list again tells nobody");
  assert.deepEqual(chatMembersRoom.welcome(room).chatPeople.map((p) => p.id), ["gh:7", "x:9"], "and the welcome carries it");
  await room.chatMembers("BBBBBBBBBBBBBBBB", "Crowd\u0007", -1, 2.5e6, ["x:9", "gh:7"]);
  assert.deepEqual(people().at(-1), [], "a chat whose report names nobody lists nobody");
  // The welcome carries every chat's, only with the feature.
  assert.ok(protocol.chatMembersRoom === chatMembersRoom || protocol.chatMembersRoom.FEATURE === chatMembersRoom.FEATURE);
  assert.deepEqual(chatMembersRoom.features(room), ["chat-summary-v1"]);
  room.chalk = protocol.CHALK.board(); room.loopEpoch = 0; room.roomLocks = new Map(); room.links = new Map(); room.cabinetSeats = new Map();
  room.welcome(bea.p, false);
  const welcome = bea.ws.sent.findLast((m) => m.t === "welcome");
  assert.ok(welcome.features.includes("chat-summary-v1") && welcome.features.includes("call-v1"), "the feature beside call-v1");
  assert.deepEqual(welcome.chatSummaries.map((c) => [c.chat, c.title, c.speakers, c.listeners, c.app]), [["AAAAAAAAAAAAAAAA", "Dev call", 3, 12, undefined], ["BBBBBBBBBBBBBBBB", "", 0, 1e6, undefined]], "a page's welcome carries every chat's");
  assert.equal(welcome.chatOnline, 3, "and the number in chats");
  const off = make("");
  chatMembersRoom.restore(off, stored.get("chatMembers"));
  assert.deepEqual([chatMembersRoom.features(off), chatMembersRoom.welcome(off)], [[], {}], "with the chats switch off, no feature and nothing in the welcome");
  // A wake: the stored entries come back as they were; one stored with names before keeps only its counts.
  const woke = make("chats");
  chatMembersRoom.restore(woke, [...structuredClone(stored.get("chatMembers")),
    ["CCCCCCCCCCCCCCCC", { title: "Old", members: [{ id: "gh:1", login: "amy", display: "Amy", role: "speaker" }, { id: "x:9", login: "zed", display: "Zed", role: "listener" }], more: 3 }]]);
  assert.deepEqual([...woke.chatRosters.keys()], ["AAAAAAAAAAAAAAAA", "BBBBBBBBBBBBBBBB", "CCCCCCCCCCCCCCCC"]);
  assert.deepEqual(woke.chatRosters.get("CCCCCCCCCCCCCCCC"), { title: "Old", speakers: 1, listeners: 4, ids: [], people: [] }, "an older entry's names are let go");
  assert.ok(CHATS_KEPT >= CHATS_MAX && CHATS_KEPT >= 2, "the room can track the whole directory");
  // Only mutual, audible links get a private stream invitation. Pauses never rewrite the asks.
  const stream = { key: "episode-1", host: "gh:1", linked: true, paused: [], startedAt: now - 1000 };
  room.links = new Map([[1, new Set([2, 3, 4])], [2, new Set([1])], [4, new Set([1])]]);
  const invited = n => room.liveInvites.get(n)?.some(s => s.id === "AAAAAAAAAAAAAAAA" && s.key === stream.key) === true;
  const broadcast = () => room.chatMembers("AAAAAAAAAAAAAAAA", "Dev call", 3, 12, ["gh:5", "gh:2", "x:9"], [], "gh:1", stream);
  await broadcast();
  assert.equal(invited(2), true);
  assert.equal(invited(3), false);
  const packet = () => bea.ws.sent.findLast(m => m.t === "links");
  assert.deepEqual(packet().invites, [{ id: "AAAAAAAAAAAAAAAA", title: "Dev call", host: "gh:1", key: stream.key }]);
  assert.equal(packet().live, undefined, "an older page cannot auto-join from an invitation");
  assert.equal(room.linkViewOf(2).invites, undefined, "the separate app doesn't receive the island's invitation");
  assert.ok(!JSON.stringify(chatMembersRoom.welcome(room)).includes(stream.key));
  // A route update from a remote host must refresh the invitation even with the same link graph.
  const env = room.env;
  room.env = { ...env, ENVIRONMENT: "staging", SITE_VOICE: "1", SITE_ROSTER_ENABLED: "1", MOVEMENT_HOST: "partitioned", ROSTER: {} };
  room.ctx.id = { name: "island:2" };
  room.roster = protocol.roomRoster(room);
  room.siteBridge = () => ({ changed() {} });
  const roster = (revision, routes, paused = []) => room.roster.apply({ full: true, revision, changes: [{ id: 1 }], routes, paused });
  roster(1, [{ id: 1, paused: true }]);
  assert.equal(packet().invites, undefined);
  assert.equal((await room.streamPartners(2))[0].quiet, true);
  room.roster.apply({ unavailable: true });
  assert.equal(packet().invites, undefined, "a roster outage cannot cancel the host's pause");
  assert.equal((await room.streamPartners(2))[0].quiet, null);
  roster(2, [{ id: 1, paused: false }]);
  assert.equal(packet().invites[0].key, stream.key);
  roster(3, []);
  assert.equal(packet().invites[0].key, stream.key, "travel or a private room does not revoke the invite");
  room.roster.apply({ unavailable: true });
  assert.equal(packet().invites, undefined, "an outage still matters when the previous list had no routes");
  roster(4, []);
  assert.equal(packet().invites[0].key, stream.key, "a healthy roster restores it even without a voice route");
  roster(4, [], [1]);
  assert.equal(packet().invites, undefined, "a host's personal pause survives a route-less room");
  assert.equal((await room.streamPartners(2))[0].quiet, true);
  room.roster.apply({ revision: 5, changes: [{ id: 1, left: true }], paused: [] });
  assert.equal(packet().invites, undefined, "a paused host leaving every home is not a resume");
  room.roster.apply({ revision: 6, changes: [{ id: 1 }] });
  assert.equal(packet().invites[0].key, stream.key, "an unpaused host returned without a voice route");
  delete room.env.SITE_VOICE;
  room.env.MOVEMENT_HOST = "off";
  assert.equal((await room.streamPartners(2))[0].quiet, null, "roster presence alone does not prove a partner resumed");
  delete room.siteBridge;
  delete room.roster;
  delete room.ctx.id;
  room.env = env;
  const central = make("chats");
  central.links = room.links;
  central.ctx.id = { name: "island" };
  const flags = new Map([[2, true], [3, false], [4, false]]);
  Object.assign(central.env, { ENVIRONMENT: "staging", SITE_VOICE: "1", MOVEMENT_HOST: "partitioned",
    SITE_ROSTER_ENABLED: "1", ROSTER: { getByName: () => ({ linkPauses: async () => flags }) } });
  central.roster = protocol.roomRoster(central);
  assert.deepEqual(Array.from(await central.streamPartners(1), p => [p.id, p.quiet]), [["gh:2", true], ["gh:4", false]],
    "the empty island matches private pause flags only to mutual partners");
  flags.clear();
  assert.equal((await central.streamPartners(1))[0].quiet, null, "missing status is unknown");
  // The same player can choose between two linked streams. Ending one keeps the other's identity.
  room.links.get(2).add(4);
  room.links.get(4).add(2);
  const second = { key: "episode-2", host: "gh:4", linked: true, paused: [], startedAt: now };
  await room.chatMembers("DDDDDDDDDDDDDDDD", "Second stream", 1, 0, [], [], "gh:4", second);
  assert.deepEqual(packet().invites.map(s => [s.host, s.key]), [["gh:4", second.key], ["gh:1", stream.key]], "newest chat first");
  assert.ok(!("startedAt" in packet().invites[0]), "sorting does not add fields to a private invitation");
  const restored = make("chats");
  chatMembersRoom.restore(restored, structuredClone(stored.get("chatMembers")));
  restored.links = room.links;
  restored.linksReady = false;
  chatMembersRoom.syncLinks(restored);
  assert.deepEqual(restored.liveInvites.get(2), packet().invites, "waking keeps the newest chat first");
  // Exercise the delivery path independently of the current Go Live admission limit.
  const extra = [];
  for (let n = 10; n < 24; n++) {
    const host = "gh:" + n, id = String(n).padStart(16, "E"), key = "episode-" + n;
    room.links.get(2).add(n);
    room.links.set(n, new Set([2]));
    await room.chatMembers(id, "Stream " + n, 1, 0, [], [], host, { ...stream, key, host, startedAt: now - 5000 + n });
    extra.unshift({ id, title: "Stream " + n, host, key });
  }
  assert.equal(packet().invites[0].key, second.key, "a delayed report from an older room does not take priority");
  assert.deepEqual(packet().invites.slice(2), extra, "all other hosts are ordered by chat start");
  const middle = extra.splice(5, 1)[0];
  await room.chatMembers(middle.id, "", 0, 0, []);
  assert.deepEqual(packet().invites.slice(2), extra, "a departure leaves every other invitation intact");
  for (const link of extra) await room.chatMembers(link.id, "", 0, 0, []);
  await room.chatMembers("DDDDDDDDDDDDDDDD", "", 0, 0, []);
  assert.deepEqual(packet().invites, [{ id: "AAAAAAAAAAAAAAAA", title: "Dev call", host: "gh:1", key: stream.key }]);
  bea.p.linksPaused = true;
  chatMembersRoom.syncLinks(room);
  assert.equal(invited(2), false);
  assert.equal(packet().invites, undefined, "pausing withdraws the invitation");
  bea.p.linksPaused = false;
  stream.exceptions = [...Array.from({ length: 64 }, (_, i) => "gh:" + (200 + i)), "gh:2"];
  await broadcast();
  assert.equal(invited(2), false, "choices across multiple homes can exceed a single link list");
  assert.equal(invited(4), true);
  delete stream.exceptions;
  stream.paused.push("gh:2");
  await broadcast();
  assert.equal(invited(2), false);
  assert.equal(invited(4), true);
  stream.linked = false;
  await broadcast();
  assert.equal(room.streamMasks.get(1).size, 0);
  assert.deepEqual(Array.from(await room.streamPartners(1), p => [p.id, p.login]), [["gh:2", "p2"], ["gh:4", ""]]);
  stream.exceptions = ["gh:2", "gh:4"];
  await broadcast();
  assert.equal(invited(2), false, "a personal pause overrides a host resume");
  assert.equal(invited(4), true);
  stream.linked = true;
  await broadcast();
  assert.equal(invited(4), false, "a host can pause one link");
  assert.deepEqual([...room.links.get(1)], [2, 3, 4]);
  // Nobody in it drops the chat, and every page hears it.
  await room.chatMembers("AAAAAAAAAAAAAAAA", "", 0, 0, []);
  assert.deepEqual(heard().at(-1), { t: "chat-summary", chat: "AAAAAAAAAAAAAAAA", title: "", speakers: 0, listeners: 0 });
  assert.equal(online().at(-1), 2, "its accounts no longer counted");
  assert.equal(room.chatRosters.has("AAAAAAAAAAAAAAAA"), false);
  assert.equal(room.streamMasks.size, 0);
  assert.deepEqual(stored.get("chatMembers").map(([id]) => id), ["BBBBBBBBBBBBBBBB"]);
  // The sweep drops a chat the directory no longer lists, and never one it could not read.
  listed = [];
  readable = false;
  await chatMembersRoom.sweep(room);
  assert.equal(room.chatRosters.has("BBBBBBBBBBBBBBBB"), true, "a directory that can't be read drops nothing");
  readable = true;
  await chatMembersRoom.sweep(room);
  assert.equal(room.chatRosters.size, 0);
  assert.deepEqual(heard().at(-1), { t: "chat-summary", chat: "BBBBBBBBBBBBBBBB", title: "", speakers: 0, listeners: 0 });
  assert.equal(online().at(-1), 0);
  // A big chat: every app account counts, past 500.
  const many = Array.from({ length: 600 }, (_, i) => `x:${i + 1}`);
  await room.chatMembers("CCCCCCCCCCCCCCCC", "Big", 1, 599, many);
  assert.equal(online().at(-1), 600);
  // After a wake the number is worked out afresh at the next change, never from before the players came back.
  const later = make("chats");
  chatMembersRoom.restore(later, structuredClone(stored.get("chatMembers")));
  later.players.set(77, {});
  const sent = [];
  later.broadcast = (m) => sent.push(m);
  chatMembersRoom.players(later);
  assert.deepEqual(sent, [{ t: "chat-online", n: 600 }], "the first change after a wake tells every page");
});



test("the bridge's /catalog: only Ooga Chat's edge of the same environment, answered as the island's own catalog route", async () => {
  const env = { ENVIRONMENT: "staging" };
  assert.equal((await bridgeFetch(env, new Request("https://chat-bridge.invalid/catalog"))).status, 403, "no environment header");
  assert.equal((await bridgeFetch(env, new Request("https://chat-bridge.invalid/catalog", { headers: { "x-ooga-chat-environment": "production" } }))).status, 403);
  const off = await bridgeFetch(env, new Request("https://chat-bridge.invalid/catalog", { headers: { "x-ooga-chat-environment": "staging" } }));
  assert.equal(off.status, 404, "no catalog bound: the island's own catalog_disabled");
  assert.equal((await off.json()).error, "catalog_disabled");
});

test("gameplay reserves the last seat once, releases failed peers and pauses without ending stage voice", async t => {
  now += START_GAP_MS;
  const w = await world(), { chat } = await startChat(w.env, host(1), { title: "Watch", zone: "live" }, true);
  const island = await connect(w, chat.id, 1, { principal: "ob_1" }), a = w.objects.get(chatName(chat.id)).a;
  const app = await connect(w, chat.id, 1), viewers = [];
  for (let n = 10; n < 36; n++) viewers.push(await connect(w, chat.id, n));
  const { createGameplay } = await import("../src/chat-gameplay.js");
  let sessions = 0, uploads = 0, refuse = false;
  const sdp = "v=0\r\n", sfu = {
    async newSession() { return { sessionId: String(++sessions) }; },
    async newTracks(session, { tracks }) {
      if (refuse) throw Error("SFU unavailable");
      const upload = tracks[0].location === "local";
      if (upload) uploads++;
      else assert.ok(tracks.every((t) => t.sessionId === "1"));
      return { tracks: tracks.map((t, i) => ({ ...t, mid: String(i) })), sessionDescription: { type: upload ? "answer" : "offer", sdp } };
    },
    async renegotiate() {},
  };
  a.gameplay = createGameplay(a, sfu);
  const call = (p, action, extra = {}) => a.gameplay.request(a.model.conns.get(p.connId),
    { action, token: "token123", sdp, mids: ["0", "1"], playable: true, mbps: 2, ...extra });
  assert.equal((await call(app, "publish")).status, 403);
  assert.equal((await call(island, "publish")).status, 200);
  assert.equal(a.summaryOf().publisher, undefined);
  await call(island, "ready");
  assert.equal(a.summaryOf().publisher, host(1).id);
  assert.equal(a.summaryOf().stream.linked, true, "new live rooms default to inviting linked players");
  assert.equal(a.summaryOf().stream.startedAt, a.chat.startedAt);
  assert.equal((await call(viewers[0], "watch", { mbps: 0.1 })).status, 409);
  assert.equal((await call(viewers[0], "watch", { playable: false })).status, 409);
  assert.equal(sessions, 1);
  refuse = true;
  assert.equal((await call(viewers[0], "watch")).status, 503);
  refuse = false;
  const answers = await Promise.all(viewers.map((p) => call(p, "watch")));
  assert.equal(answers.filter((r) => r.ok).length, 25);
  assert.equal((await answers[25].json()).error.code, "viewers_full");
  for (const p of viewers.slice(0, 25)) {
    assert.ok((await call(p, "answer")).ok);
    assert.ok((await call(p, "ready")).ok);
  }
  // A broadcast opened before link controls has playing peers but no stream record.
  delete a.chat.stream;
  await a.ctx.storage.put("chat", a.chat);
  a.gameplay = createGameplay(a, sfu);
  await a.gameplay.restore();
  assert.equal(a.gameplay.info().full, true);
  assert.equal(a.summaryOf().publisher, "gh:1");
  const restored = (await a.ctx.storage.get("chat")).stream;
  assert.equal(restored.linked, true);
  assert.equal(you(app).streamKey, restored.key);
  a.gameplay = createGameplay(a, sfu);
  await a.gameplay.restore();
  assert.equal(a.summaryOf().stream.key, restored.key, "another wake keeps the broadcast and its settings");
  assert.ok((await call(viewers[0], "close")).ok);
  assert.ok((await call(viewers[25], "watch", { mbps: null })).ok);
  a.gameplay.sweep(now + 31000);
  assert.equal(a.gameplay.info().full, false);
  assert.equal(uploads, 1);
  await ask(island, { type: "setRole", role: "speaker" });
  const lease = a.model.conns.get(island.connId).lease;
  assert.ok(lease);
  await call(island, "pause");
  assert.equal(a.chatInfo().gameplay.phase, "paused");
  assert.equal(a.summaryOf().publisher, undefined);
  assert.equal((await call(viewers[1], "watch")).status, 409);
  await call(island, "stop");
  assert.equal(a.chatInfo().zone, "none");
  assert.equal(a.model.conns.get(island.connId).lease, lease);
  assert.equal(a.roles.ended, false);
  assert.equal((await call(app, "start")).status, 403);
  assert.equal((await call(viewers[0], "start")).status, 403);
  assert.ok((await call(island, "start")).ok);
  await w.settle();
  assert.equal((await w.directory.list()).find(c => c.id === chat.id).zone, "live");
  assert.ok((await call(island, "publish")).ok);
  assert.ok((await call(island, "ready")).ok);
  const key = a.summaryOf().stream.key;
  assert.equal(a.summaryOf().stream.linked, true);
  assert.equal(you(app).streamKey, key);
  const linked = await connect(w, chat.id, 2), other = await connect(w, chat.id, 3);
  // Regression: offline mutual partners used to have only GitHub numbers.
  const DB = islandDb();
  t.after(() => DB.raw.close());
  DB.raw.exec(`INSERT INTO players (id, login, display, created_at, last_login_at) VALUES
    (2, 'old-bea', 'Old Bea', 1, 1), (3, 'cyd', NULL, 1, 1), (4, 'dot', 'Dot Com', 1, 1)`);
  w.env.DB = DB;
  let lastStream, acceptReports = true;
  const graphs = [], unavailable = new Set();
  w.env.ROOM = { getByName: name => ({
    streamPartners: async n => {
      graphs.push(name);
      if (unavailable.has(name)) throw Error("Room unavailable");
      if (n !== 1) return [];
      if (name === "island:3") return [{ id: "gh:6" }, { id: "gh:2", quiet: false }];
      if (name === "island:4") return [{ id: "gh:7" }, { id: "gh:4", quiet: null }];
      return [{ id: "gh:2", display: "Bea", quiet: null }, { id: "gh:4", display: "", quiet: true }];
    },
    chatMembers: async (...args) => {
      if (!acceptReports) throw Error("island away");
      lastStream = args[7];
      return { ok: true };
    }, chatVoice: async () => ({ ok: true }) }) };
  const manage = (fields = {}, p = app) => ask(p, { type: "streamLinks", key, ...fields });
  assert.equal(you(other).streamKey, undefined);
  assert.equal((await manage({}, other)).error.code, "not_host");
  assert.equal((await manage({ key: "previous", id: "all", on: false })).error.code, "malformed");
  assert.equal((await manage({ id: "gh:3", on: false })).error.code, "not_allowed");
  const partners = (await manage()).streamLinks.partners;
  assert.deepEqual(partners.map(p => p.on), [true, true]);
  assert.deepEqual(partners.map(p => [p.id, p.login, p.display]),
    [["gh:2", "bea", "Bea"], ["gh:4", "dot", "Dot Com"]]);
  assert.ok(!other.ws.sent.some(m => m.streamLinks));
  DB.raw.exec("UPDATE players SET login = 'new-dot', display = NULL WHERE id = 4");
  assert.equal((await manage()).streamLinks.partners[1].display, "new-dot", "refresh follows the account ID");
  assert.equal(partners[1].paused, true, "a partner's own pause is visible separately from the host setting");
  assert.equal(graphs.at(-1), "island");
  graphs.length = 0;
  const homes = [{ home: 3, seats: 1 }, { home: 4, seats: 1 }];
  Object.assign(w.env, { MOVEMENT_HOST: "partitioned", SITE_VOICE: "0", DESTINATION_ADMISSION: "1", DESTINATION_CASINO: "1",
    MOVEMENT_CONTROL: { command: async q => ({ ok: q.op === "socketCounts", homes }) } });
  const combined = (await manage({ id: "gh:6", on: false })).streamLinks;
  assert.deepEqual(graphs, ["island", "island:3", "island:4"], "both floors share one list alongside each occupied home");
  assert.deepEqual(combined.partners.map(p => p.id), ["gh:2", "gh:4", "gh:6", "gh:7"]);
  assert.equal(combined.partners[0].unknown, false);
  assert.equal(combined.partners[1].paused, true);
  homes[0].seats = 0;
  const away = (await manage({ id: "gh:2", on: false })).streamLinks;
  assert.deepEqual(away.partners.map(p => p.on), [false, true, true], "a partner from the shared island list can be paused separately");
  homes[0].seats = 1;
  assert.deepEqual((await manage()).streamLinks.partners.map(p => p.on), [false, true, false, true], "the earlier pause survives an empty home");
  assert.equal((await manage({ id: "all", on: true })).streamLinks.overrides, false);
  now += 1000;
  unavailable.add("island:4");
  const subset = (await manage({ id: "gh:6", on: false })).streamLinks;
  assert.equal(subset.partial, true);
  assert.deepEqual(subset.partners.map(p => [p.id, p.on]), [["gh:2", true], ["gh:4", true], ["gh:6", false]]);
  assert.equal((await manage({ id: "gh:7", on: false })).error.code, "unavailable");
  // Keep an older individual request in flight while the other tab pauses everyone.
  const seats = w.env.MOVEMENT_CONTROL.command;
  const pending = [];
  w.env.MOVEMENT_CONTROL.command = () => new Promise(resolve => pending.push(resolve));
  unavailable.add("island");
  const late = manage({ id: "gh:6", on: true });
  const pausedAll = manage({ id: "all", on: false }, island);
  // Let both socket calls through the fake host's startup gate. Neither discovery can finish yet.
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(pending.length, 2);
  assert.equal(a.summaryOf().stream.linked, false, "the global pause applies before discovery finishes");
  pending[0]({ ok: true, homes });
  pending[1]({ ok: false });
  assert.equal((await late).error.code, "unavailable");
  const empty = (await pausedAll).streamLinks;
  assert.equal(empty.partial, true);
  assert.deepEqual(empty.partners, []);
  assert.equal(empty.linked, false, "a directory outage still permits Pause all");
  assert.deepEqual(a.summaryOf().stream.exceptions, [], "the older resume cannot undo it");
  unavailable.clear();
  w.env.MOVEMENT_CONTROL.command = seats;
  assert.equal((await manage({ id: "all", on: true })).streamLinks.partial, false);
  w.env.MOVEMENT_HOST = "off";
  // A link never grants a lease or reserves a seat, even to an older client that tries to claim one.
  const listeners = () => {
    for (const id of ["gh:2", "gh:4"]) {
      const row = a.model.zones.main.rows.get(id);
      assert.equal(row.role, "listener");
      assert.equal(row.mic, "off");
      assert.ok(!a.roles.isCleared(id));
    }
  };
  assert.equal(await ask(linked, { type: "linkStage", key }), undefined);
  assert.equal(you(linked).speak, "none");
  assert.equal((await ask(linked, { type: "setRole", role: "speaker" })).error.code, "not_allowed");
  assert.equal(a.model.conns.get(linked.connId).lease, null);
  w.env.DB = { prepare() { throw new Error("D1 unavailable"); } };
  const one = await manage({ id: "gh:4", on: false });
  assert.equal(one.streamLinks.partners[1].display, "GitHub #4", "a missing name leaves the link usable");
  assert.equal(one.streamLinks.partners[1].on, false);
  w.env.DB = DB;
  const listener = await connect(w, chat.id, 4);
  listeners();
  assert.ok((await ask(linked, { type: "ask" })).ok);
  assert.equal(you(linked).request, "asked");
  assert.ok((await manage({ id: "all", on: false })).ok);
  const resumed = await manage({ id: "gh:4", on: true }, island);
  assert.equal(resumed.streamLinks.linked, false);
  assert.equal(resumed.streamLinks.partners[1].on, true);
  listeners();
  assert.deepEqual((await manage({ id: "all", on: true })).streamLinks.partners.map(p => p.on), [true, true]);
  assert.equal(you(linked).request, "asked", "changing invite preferences leaves normal moderation intact");
  assert.equal(you(listener).speak, "none");
  listeners();
  assert.ok((await call(app, "stop")).ok);
  assert.equal(a.model.zones.main.rows.get("gh:4").role, "listener");
  assert.equal(you(listener).speak, "none");
  await w.settle();
  assert.equal((await w.directory.list()).find(c => c.id === chat.id).zone, "none");
  assert.equal(a.model.conns.get(island.connId).lease, lease);
  assert.equal(a.summaryOf().stream, undefined);
  assert.equal(you(app).streamKey, undefined);
  assert.ok((await ask(app, { type: "remove", id: "gh:2" })).ok);
  assert.ok((await call(island, "start", { linkSpeakers: false })).ok);
  assert.ok((await call(island, "publish")).ok);
  assert.ok((await call(island, "ready")).ok);
  assert.equal(a.summaryOf().stream.linked, false);
  assert.equal((await manage({ id: "all", on: true })).error.code, "malformed");
  assert.deepEqual(a.summaryOf().stream.removed, ["gh:2"], "removal before going live blocks invitations");
  assert.ok((await ask(app, { type: "allow", id: "gh:2" })).ok);
  await w.settle();
  assert.deepEqual(lastStream.removed, []);
  assert.ok((await ask(app, { type: "remove", id: "gh:4" })).ok);
  await w.settle();
  assert.deepEqual(lastStream.removed, ["gh:4"], "moderation reaches the island immediately");
  assert.equal((await manage({ key: lastStream.key })).streamLinks.partners[1].removed, true);
  const successor = await connect(w, chat.id, 2, { principal: "ob_2" });
  assert.ok((await ask(app, { type: "cohost", id: "gh:2", on: true })).ok);
  assert.ok((await ask(successor, { type: "cohostAnswer", accept: true })).ok);
  assert.ok((await ask(app, { type: "handover", id: "gh:2" })).ok);
  assert.equal(a.summaryOf().stream, undefined);
  assert.ok((await call(successor, "publish")).ok);
  assert.ok((await call(successor, "ready")).ok);
  assert.equal(a.summaryOf().stream.host, "gh:2");
  assert.equal(a.summaryOf().stream.linked, true, "a successor never inherits Pause all");
  assert.deepEqual(a.summaryOf().stream.removed, ["gh:4"], "chat moderation survives a handover");
  // An idle chat can hibernate between a failed pause report and the next alarm.
  const manageNext = on => manage({ key: a.summaryOf().stream.key, id: "all", on }, successor);
  assert.ok((await manageNext(true)).ok);
  await w.settle();
  assert.equal(lastStream.linked, true);
  acceptReports = false;
  assert.ok((await manageNext(false)).ok);
  await w.settle();
  assert.equal(lastStream.linked, true, "the island missed the pause");
  assert.equal(await a.ctx.storage.get("membersPending"), true);
  assert.ok(a.ctx.alarm && a.ctx.alarm < now + SWEEP_MS, "retry before the normal silence check");
  acceptReports = true;
  const woke = new Audience(a.ctx, w.env);
  await w.settle();
  assert.equal(lastStream.linked, false, "wake delivers the pause without a new roster change");
  assert.equal(lastStream.key, a.summaryOf().stream.key);
  assert.equal(await a.ctx.storage.get("membersPending"), undefined);
  assert.ok((await woke.gameplay.request(woke.model.conns.get(successor.connId), { action: "stop" })).ok);
});
