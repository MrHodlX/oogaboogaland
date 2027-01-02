// Contract: the sign-in callback, /api/me and travel agree on the owner.
// The identity provider, private land service, static page and limiter are local fixtures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { compileFunction } from "node:vm";
import { memoryD1 } from "./cloudflare-host.mjs";
import { routeFixture } from "./routes.mjs";
import { randomToken } from "../src/crypto.js";
import { appearances } from "../src/appearance-revisions.js";
import { staging, production, partSize, partName } from "../src/land/release.js";
import { Roster, VisitRooms } from "../src/land/room.js";

for (const target of [staging, production]) {
  test("contract: invited Breakwater " + target.environment + " binds the frame and room to its approved session and appearance",
    t => visitLand(t, target));
  test("contract: only a current single-use pass streams the isolated " + target.environment + " release",
    () => streamRelease(target));
}

async function visitLand(t, target) {
  const { parent: origin, release, environment } = target;
  const coast = { id: "breakwater", origin: target.origin,
    file: "land-breakwater-" + release + ".html", path: "/x/breakwater" };
  const verifier = randomToken(), challenge = createHash("sha256").update(verifier).digest("base64url");
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  t.after(() => DB.raw.close());
  const env = { DB, ENVIRONMENT: environment, SITE_ORIGIN: origin, GITHUB_CLIENT_ID: "local", LAND_TRAVEL: "1",
    BREAKWATER_PILOT: { digest: release, until: Math.floor(Date.now() / 1000) + 3600, players: [123] },
    LAND_TRAVEL_LIMITER: { limit: async () => ({ success: true }) } };
  let forwarded, online = true;
  env.LAND_BREAKWATER_ROOM = { getByName: key => ({
    ready: (version, until) => online && version === release && until === env.BREAKWATER_PILOT.until,
    frame: () => target.scenery ? { pass: randomToken(), scenery: randomToken() } : randomToken(),
    fetch: (url, init) => {
      forwarded = { key, headers: new Headers(init.headers) };
      return new Response("joined");
    }
  }) };
  const profile = { login: "ooga-dev", id: 123, type: "User" };
  const guest = { login: "coast-visitor", id: 125, type: "User" };
  let signingIn;
  const cast = [profile, guest].map(({ login }) => ({ handle: login, github_login: login,
    joined_at: "2026-09-01T00:00:00Z", last_commit_at: "2026-10-01T00:00:00Z" }));
  const { worker, LandSessions } = routeFixture({ cast, fetcher: async url => {
    if (url === "https://github.com/login/oauth/access_token") return Response.json({ access_token: "fixture" });
    assert.equal(url, "https://api.github.com/user");
    return Response.json(signingIn);
  } });
  const request = (p, opts) => worker.fetch(new Request(origin + p, opts), env);
  async function login(account = profile) {
    signingIn = account;
    const start = await request("/auth/login?next=%2Fx%2Fbreakwater");
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const finish = await request("/auth/callback?code=fixture&state=" + state,
      { headers: { cookie: start.headers.get("set-cookie").split(";")[0] } });
    assert.equal(finish.headers.get("location"), coast.path);
    return finish.headers.getSetCookie().find(s => s.startsWith("__Host-obl_session=")).split(";")[0];
  }
  const cookie = await login(), other = await login();
  env.ASSETS = { fetch: async req => {
    assert.equal(req.url, origin + "/bifrost");
    return new Response(`worker-src 'self';<meta name="referrer" content="no-referrer">`);
  } };
  assert.equal((await request(coast.path)).status, 302);
  const invited = await request(coast.path, { headers: { cookie } });
  assert.equal(invited.status, 200);
  const page = await invited.text();
  assert.ok(page.includes("frame-src " + coast.origin) && page.includes(release));
  assert.ok(page.includes('data-appearance="default"'));
  assert.ok(page.includes('data-origin="' + coast.origin + '"'));
  assert.ok(page.includes('data-scenery="' + (target.sceneryBytes || 0) + '"'));
  assert.ok(!page.includes("players") && !page.includes(profile.login));
  const terms = html => JSON.parse(decodeURIComponent(html.match(/data-visit="([^"]+)"/)[1]));
  const stamp = html => html.match(/data-consent="([a-f0-9]{64})"/)[1];
  assert.deepEqual(Object.keys(terms(page)).sort(), ["description", "disclosure", "id", "name", "sharing"]);
  assert.equal(terms(page).id, coast.id);
  assert.ok(terms(page).sharing);
  assert.ok(!page.includes("LAND_BREAKWATER_ROOM") && !page.includes("bundled"));
  coast.consent = stamp(page);
  for (const path of ["/x/unknown", "/x/constructor", "/x/breakwater/extra", "/x/breakwater/"]) {
    assert.equal((await request(path, { headers: { cookie } })).status, 404);
  }
  const me = await (await request("/api/me", { headers: { cookie } })).json();
  assert.equal(me.character.handle, profile.login);
  const post = (op, body, who = cookie) => request("/api/land-travel/" + op, {
    method: "POST", headers: { cookie: who, origin, "content-type": "application/json" }, body: JSON.stringify(body)
  });
  const ask = (revision = null, dest = coast) => post("request", { ...dest, challenge, revision });
  const visit = (code, who = cookie, dest = coast) => post("exchange", { ...dest, code, verifier }, who);
  const issue = async (revision, dest) => {
    const result = await ask(revision, dest);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("cache-control"), "no-store");
    return (await result.json()).code;
  };
  env.LAND_TRAVEL = "0";
  assert.equal((await ask()).status, 404);
  env.LAND_TRAVEL = "1";
  const config = env.BREAKWATER_PILOT;
  delete env.BREAKWATER_PILOT;
  assert.equal((await ask()).status, 404);
  assert.equal((await request(coast.path, { headers: { cookie } })).status, 404);
  for (const patch of [{ players: [] }, { players: [123, 124] }, { players: [1, 2, 3] }, { until: 1 },
    { rooms: "true" }, { digest: "unknown" }]) {
    env.BREAKWATER_PILOT = { ...config, ...patch };
    assert.equal((await ask()).status, 404);
  }
  env.BREAKWATER_PILOT = { ...config, players: [124] };
  assert.equal((await ask()).status, 403);
  assert.equal((await request(coast.path, { headers: { cookie } })).status, 403);
  // A missing invite never opts into the public audience. Old consent
  // cannot be used on the shared release, even with the same game bytes.
  const open = { access: "signed-in-voice-v1", digest: release, rooms: true, until: 0 };
  for (const change of [{ access: undefined }, { rooms: false }, { players: [123] }, { until: config.until }]) {
    env.BREAKWATER_PILOT = { ...open, ...change };
    assert.equal((await request(coast.path, { headers: { cookie } })).status, 404);
  }
  env.BREAKWATER_PILOT = open;
  assert.equal((await request(coast.path)).status, 302);
  const sharedPage = await (await request(coast.path, { headers: { cookie } })).text();
  assert.equal(terms(sharedPage).voice, true);
  assert.match(terms(sharedPage).sharing, /voice is optional/);
  assert.equal((await ask()).status, 403);
  const shared = { ...coast, consent: stamp(sharedPage) };
  assert.notEqual(shared.consent, coast.consent);
  const publicCode = await issue(null, shared);
  assert.equal((await visit(publicCode, cookie, shared)).status, 200);
  const visitor = await login(guest);
  const guestPage = await request(coast.path, { headers: { cookie: visitor } });
  assert.equal(guestPage.status, 200);
  assert.equal(stamp(await guestPage.text()), shared.consent);
  env.BREAKWATER_PILOT = config;
  assert.equal((await request(coast.path, { headers: { cookie: visitor } })).status, 403);
  env.ENVIRONMENT = target === production ? "staging" : "production";
  assert.equal((await ask()).status, 404);
  env.ENVIRONMENT = environment;
  env.SITE_ORIGIN = target === production ? staging.parent : production.parent;
  assert.equal((await ask()).status, 404);
  env.SITE_ORIGIN = origin;
  const check = () => post("check", { ...coast, revision: null });
  const active = await check();
  assert.equal(active.status, 200);
  assert.deepEqual(await active.json(), { active: true });
  online = false;
  assert.equal((await check()).status, 503);
  online = true;
  env.BREAKWATER_PILOT = { ...config, digest: target === production ? staging.release : production.release };
  assert.equal((await check()).status, 404);
  env.BREAKWATER_PILOT = config;
  const limiter = env.LAND_TRAVEL_LIMITER;
  env.LAND_TRAVEL_LIMITER = null;
  assert.equal((await ask()).status, 503);
  env.LAND_TRAVEL_LIMITER = { limit: async ({ key }) => ({ success: !key.startsWith("player:") }) };
  assert.equal((await ask()).status, 429);
  env.LAND_TRAVEL_LIMITER = limiter;
  assert.equal((await post("request", { ...coast, challenge, revision: null }, "ooga-last-github=ooga-dev")).status, 401);
  assert.equal((await ask(null, { ...coast, file: "other.html" })).status, 403);
  assert.equal((await ask(null, { ...coast, origin })).status, 403);
  assert.equal((await ask(null, { ...coast, handle: "someone" })).status, 403);
  assert.equal((await ask(null, { ...coast, id: "unknown" })).status, 404);
  assert.equal((await ask(null, { ...coast, path: "/x/other" })).status, 403);
  assert.equal((await ask(null, { ...coast, consent: undefined })).status, 403);
  assert.equal((await ask(null, { ...coast, consent: "f".repeat(64) })).status, 403);
  const previous = await issue(), code = await issue();
  assert.equal((await visit(previous)).status, 403);
  assert.equal((await post("exchange", { ...coast, code, verifier: randomToken() })).status, 403);
  assert.equal((await visit(code, other)).status, 403);
  assert.equal((await visit(code, cookie, { ...coast, origin: "https://elsewhere.test" })).status, 403);
  const results = await Promise.all([visit(code), visit(code)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 403]);
  const arrival = await results.find(r => r.ok).json();
  assert.equal(!!arrival.scenery, !!target.scenery);
  assert.match(arrival.subject, /^[\w-]{43}$/);
  assert.match(arrival.pass, /^[\w-]{43}$/);
  assert.deepEqual(arrival, { mode: "account", id: coast.id, handle: me.character.handle, revision: null,
    subject: arrival.subject, pass: arrival.pass, ...(target.scenery ? { scenery: arrival.scenery } : {}) });
  const expired = await issue();
  DB.raw.exec("UPDATE land_travel_grants SET expires_at = unixepoch()");
  assert.equal((await visit(expired)).status, 403);
  // Regression: an ordinary release removes the invitation and its limiter before daily cleanup.
  const fresh = await post("request", { ...coast, challenge, revision: null }, other);
  assert.equal(fresh.status, 200);
  const grants = DB.raw.prepare("SELECT count(*) AS n FROM land_travel_grants");
  assert.equal(grants.get().n, 2);
  const pending = [];
  // The daily jobs submit several D1 batches concurrently. SQLite has one transaction at a time.
  let queue = Promise.resolve();
  const daily = { ...DB, batch: statements => (queue = queue.then(() => DB.batch(statements))) };
  await worker.scheduled({ cron: "0 4 * * *" }, { DB: daily }, { waitUntil: task => pending.push(task) });
  await Promise.all(pending);
  assert.equal(grants.get().n, 1);
  assert.equal((await visit((await fresh.json()).code, other)).status, 200);
  // Contract: a fresh room grant is scoped to the approved release and login.
  const roomRequest = () => post("room-request", { ...coast, challenge, revision: null });
  const connect = (code, who = cookie, extra = "") => request("/api/land-travel/room/breakwater", { headers: {
    origin, cookie: who, upgrade: "websocket", "sec-websocket-protocol": "obl.land.v1, code."+code+", proof."+verifier+extra
  } });
  assert.equal((await connect(await issue())).status, 403);
  const ticket = (await (await roomRequest()).json()).code;
  assert.equal((await visit(ticket)).status, 403);
  assert.equal((await connect(ticket,other)).status, 403);
  assert.equal((await connect(ticket)).status, 200);
  assert.equal((await connect(ticket)).status, 403);
  assert.equal(forwarded.key, coast.id);
  assert.equal(forwarded.headers.get("x-land-release"), release);
  assert.equal(forwarded.headers.get("x-land-handle"), me.character.handle);
  assert.equal(forwarded.headers.has("cookie"), false);
  assert.equal(forwarded.headers.has("sec-websocket-protocol"), false);
  assert.equal(forwarded.headers.has("x-land-arena"), false);
  const sessions = new LandSessions({}, env);
  assert.equal(forwarded.headers.get("x-land-consent"), coast.consent);
  // Follow the private upgrade through the room and the real session lookup.
  // Stop before opening a Cloudflare socket in the Node fixture.
  const { BreakwaterRoom } = await import("../src/land/index.js");
  let resolved;
  const makeRoom = settings => new BreakwaterRoom({}, { ENVIRONMENT: environment, OPEN: "1", RELEASE: release,
    ...settings, LAND_SESSIONS: { async look(...args) {
      resolved = await sessions.look(...args);
      return null;
    } } });
  const privateRoom = makeRoom({ UNTIL: String(config.until) });
  const publicRoom = makeRoom({ UNTIL: "0", ACCESS: open.access });
  const refresh = async (room = privateRoom) => {
    resolved = undefined;
    const response = await room.fetch(new Request("https://land-room.internal/join", { headers: forwarded.headers }));
    assert.equal(response.status, 403);
    return resolved;
  };
  assert.equal((await refresh()).equipment.size, 100);
  DB.raw.prepare("INSERT INTO player_equipment(player_id, revision, size, updated_at) VALUES (?, 1, 110, unixepoch())")
    .run(profile.id);
  assert.equal((await refresh()).equipment.size, 110);
  const first = forwarded;
  assert.equal(await refresh(publicRoom), undefined);
  env.BREAKWATER_PILOT = open;
  assert.equal(await refresh(), null);
  const sharedRoom = await post("room-request", { ...shared, challenge, revision: null });
  assert.equal(sharedRoom.status, 200);
  assert.equal((await connect((await sharedRoom.json()).code)).status, 200);
  assert.equal(await refresh(), undefined);
  assert.equal((await refresh(publicRoom)).equipment.size, 110);
  const guestRoom = await post("room-request", { ...shared, challenge, revision: null }, visitor);
  assert.equal(guestRoom.status, 200);
  const guestCode = (await guestRoom.json()).code;
  assert.equal((await connect(guestCode, visitor)).status, 200);
  assert.equal(forwarded.headers.get("x-land-handle"), guest.login);
  assert.equal((await refresh(publicRoom)).equipment.size, 100);
  env.BREAKWATER_PILOT = config;
  assert.equal(await refresh(publicRoom), null);
  forwarded = first;
  // Same game bytes, different permissions. Reject stale pages, live
  // sockets and unspent proofs, even if the caller supplies the new stamp.
  const priorRoom = (await (await roomRequest()).json()).code;
  env.BREAKWATER_PILOT = { ...config, rooms: false };
  const soloPage = await (await request(coast.path, { headers: { cookie } })).text();
  assert.equal(terms(soloPage).sharing, null);
  const solo = { ...coast, consent: stamp(soloPage) };
  assert.notEqual(solo.consent, coast.consent);
  assert.equal((await connect(priorRoom)).status, 403);
  assert.equal((await check()).status, 403);
  assert.equal((await ask()).status, 403);
  assert.equal(await refresh(), null);
  assert.equal((await post("room-request", { ...solo, challenge, revision: null })).status, 403);
  const soloCode = await issue(null, solo);
  assert.equal((await visit(soloCode, cookie, solo)).status, 200);
  const unused = await issue(null, solo);
  env.BREAKWATER_PILOT = config;
  assert.equal((await visit(unused)).status, 403);
  env.BREAKWATER_PILOT = { ...config, until: config.until + 1 };
  assert.equal((await check()).status, 403);
  assert.equal(await refresh(), null);
  env.BREAKWATER_PILOT = config;
  env.LAND_TRAVEL = "0";
  assert.equal(await refresh(), null);
  env.LAND_TRAVEL = "1";
  const rooms = env.LAND_BREAKWATER_ROOM;
  env.LAND_BREAKWATER_ROOM = { getByName: () => ({ fetch: async () => { throw new Error("room offline"); } }) };
  const failed = await (await roomRequest()).json();
  assert.equal((await connect(failed.code)).status, 503);
  assert.equal((await request("/api/me", { headers: { cookie } })).status, 200);
  env.LAND_BREAKWATER_ROOM = rooms;
  const suspended = await issue();
  DB.raw.prepare("UPDATE players SET banned_at = unixepoch() WHERE id = ?").run(profile.id);
  assert.equal((await check()).status, 401);
  assert.equal(await refresh(), null);
  assert.equal((await visit(suspended)).status, 401);
  DB.raw.prepare("UPDATE players SET banned_at = NULL WHERE id = ?").run(profile.id);

  env.CHARACTER_REPOS = "1";
  const digest = "a".repeat(64);
  DB.raw.prepare(`INSERT INTO character_published (handle, player_id, digest, body, commit_sha, data, published_at)
    VALUES (?, ?, ?, 'hero-1', 'revision', x'00', unixepoch())`).run(profile.login, profile.id, digest);
  const hosted = await request(coast.path, { headers: { cookie } });
  assert.ok((await hosted.text()).includes('data-appearance="' + digest + '"'));
  assert.equal((await check()).status, 403);
  assert.equal((await ask()).status, 403);
  const current = await (await visit(await issue(digest))).json();
  assert.equal(current.revision, digest);
  assert.notEqual(current.subject, arrival.subject);
  // The public body is unchanged, but the publication's motion has changed.
  const changed = await issue(digest);
  DB.raw.exec("UPDATE character_published SET movements = '{}'");
  assert.equal((await visit(changed)).status, 403);
  const removed = await issue(digest);
  const [look] = await appearances(DB, "character", profile.login);
  DB.raw.prepare("INSERT INTO appearance_quarantine (revision,player_id,kind,subject,created_at) VALUES (?,?,'character',?,unixepoch())")
    .run(look.revision, profile.id, profile.login);
  assert.equal((await visit(removed)).status, 403);
  assert.equal((await ask(digest)).status, 403);
  DB.raw.exec("DELETE FROM character_published");
  assert.equal((await visit(removed)).status, 403);
  const last = await issue();
  assert.equal((await request("/auth/logout", { method: "POST", headers: { origin, cookie } })).status, 204);
  assert.equal(await refresh(), null);
  assert.equal((await visit(last)).status, 401);
  assert.equal((await check()).status, 401);
  assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM land_travel_grants").get().n, 0);
}

async function streamRelease(target) {
  const { parent: origin, release, environment } = target;
  const { default: service, BreakwaterRoom } = await import("../src/land/index.js");
  let { bytes } = target, digest = release;
  const until = Math.floor(Date.now() / 1000) + 300;
  const tx = new Map();
  tx.put = tx.set;
  tx.setAlarm = async at => { tx.alarm = at; };
  const env = { ENVIRONMENT: environment, OPEN: "1", RELEASE: release, UNTIL: String(until) };
  const room = new BreakwaterRoom({ storage: { transaction: fn => fn(tx) } }, env);
  env.ROOM = { getByName: () => room };
  let offset = 0;
  const zero = new Uint8Array(partSize);
  env.PACKAGE = { fetch: async url => {
    assert.equal(url, target.origin + "/" + partName(offset, digest));
    const data = zero.subarray(0, Math.min(bytes - offset, partSize));
    offset += data.length;
    return new Response(new ReadableStream({ start(c) { c.enqueue(data); c.close(); } }));
  } };
  const get = (path, dest, site = origin) => service.fetch(new Request(target.origin + path,
    { headers: { "sec-fetch-dest": dest, origin: site } }), env);
  assert.equal(await room.frame(release, until - 1), null);
  const grant = await room.frame(release, until);
  const path = "/frame/" + (grant.pass || grant);
  assert.equal(await room.ready(release, until), true);
  assert.equal(await room.ready(release, until + 1), false);
  assert.ok(tx.alarm);
  assert.equal((await get(path, "document")).status, 404);
  assert.equal((await get("/" + partName(0), "iframe")).status, 404);
  const response = await get(path, "iframe");
  assert.equal(response.status, 200);
  assert.ok(response.headers.get("content-security-policy").includes("frame-ancestors " + origin + ";"));
  let received = 0;
  for await (const chunk of response.body) received += chunk.length;
  assert.equal(received, bytes);
  assert.equal((await get(path, "iframe")).status, 403);
  if (target.scenery) {
    const assets = "/scenery/" + grant.scenery;
    assert.equal((await get(assets, "iframe")).status, 404);
    assert.equal((await get(assets, "empty", staging.parent)).status, 404);
    assert.equal((await get("/frame/" + grant.scenery, "iframe")).status, 403);
    offset = 0;
    digest = target.scenery;
    bytes = target.sceneryBytes;
    const response = await get(assets, "empty");
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), origin);
    let n = 0;
    for await (const chunk of response.body) n += chunk.length;
    assert.equal(n, bytes);
    assert.equal((await get(assets, "empty")).status, 403);
  }
  const next = await room.frame(release, until), pending = next.pass || next;
  env.OPEN = "0";
  assert.equal(await room.ready(release, until), false);
  assert.equal(await room.consume(pending), false);
  assert.equal((await get("/frame/" + pending, "iframe")).status, 404);
}

test("regression: a failed companion download recovers with the latest gear and stops on departure", async () => {
  const text = JSON.stringify({ character: { handle: "Apple" } });
  const hash = value => createHash("sha256").update(value).digest("hex");
  const BL = { lifehash: { hash }, characters: { get: () => null },
    characterBaked: { validate: () => null, LIMITS: { bytes: 1024 }, readText: response => response.text() } };
  const sent = [], port = { postMessage: data => sent.push(data) }, peer = { handle: "Apple" };
  const profile = { id: 1, digest: hash(text), appearance: { size: 100 } };
  let retry, attempts = 0;
  const source = readFileSync(new URL("../src/land/peer.js", import.meta.url), "utf8");
  // Browsers without AbortSignal.any still need both the individual
  // deadline and immediate cancellation when the visitor leaves.
  const deadline = compileFunction(source + "\nreturn landRequestSignal;", ["AbortSignal", "setTimeout"])(
    { timeout: AbortSignal.timeout }, fn => { retry = fn; });
  const visit = new AbortController();
  const check = deadline(visit.signal, 8000);
  assert.equal(check.aborted, false);
  retry();
  assert.equal(check.aborted, true);
  assert.equal(visit.signal.aborted, false);
  const body = deadline(visit.signal, 15000);
  visit.abort();
  assert.equal(body.aborted, true);
  retry = null;
  const receive = compileFunction(source + "\nreturn landPeerProfile;", ["fetch", "setTimeout", "clearTimeout"])(
    async () => ++attempts === 2 ? new Response(text) : new Response(null, { status: 503 }),
    fn => { retry = fn; }, () => { retry = null; });
  receive(BL, port, peer, profile, "/bodies/");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sent[0].bytes, null);
  receive(BL, port, peer, { ...profile, appearance: { size: 110 } }, "/bodies/");
  assert.equal(attempts, 1);
  await retry();
  assert.equal(new TextDecoder().decode(sent[1].bytes), text);
  assert.equal(sent[1].appearance.size, 110);
  receive(BL, port, peer, { ...profile, digest: hash("new revision") }, "/bodies/");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(typeof retry, "function");
  peer.body.controller.abort();
  assert.equal(retry, null);
});

test("contract: two invited Oogas share only public looks, motion and room switches across re-entry", () => {
  const socket = () => ({ frames: [], send(data) { this.frames.push(JSON.parse(data)); }, close(code) { this.code = code; } });
  const a = socket(), b = socket(), extra = socket(), replacement = socket(), room = new Roster();
  const apple = { owner: 1, session: "private", handle: "Apple", digest: null, look: { away: true } };
  room.join(a, apple, 0);
  room.join(b, { ...apple, owner: 2, handle: "Tidewalker" }, 0);
  assert.equal(a.frames.at(-1).appearance.away, true);
  assert.deepEqual(b.frames[0].players.map(p => p.handle), ["Apple", "Tidewalker"]);
  assert.ok(!JSON.stringify(b.frames).includes("private"));
  room.join(extra, { ...apple, owner: 3 }, 0);
  assert.equal(extra.code, 4002);
  const pose = Array(31).fill(0);
  pose[0] = 7;
  room.message(a, JSON.stringify(pose), 400);
  assert.deepEqual(b.frames.at(-1).data, pose);
  room.message(a, '{"key":0,"action":"activate"}', 700);
  room.join(replacement, apple, 800);
  assert.equal(a.code, 4001);
  assert.equal(replacement.frames[0].flags, 1);
  room.message(replacement, "ping", 91000);
  assert.equal(replacement.code, 4003);
  room.leave(b);
  assert.equal(room.flags, 0);
});

test("rule: nearby audio requires two current opt-ins and fresh positions in the same public room", () => {
  const land = new VisitRooms(null, true);
  const socket = () => ({ heard: [], send(data) {
    if (data instanceof ArrayBuffer) this.heard.push(new Uint8Array(data)[0]);
  }, close(code) { this.code = code; } });
  const sockets = [], seats = [];
  try {
    for (let owner = 1; owner <= 9; owner++) {
      const ws = socket();
      sockets.push(ws);
      seats.push(land.select(owner).join(ws, { owner, handle: "p" + owner }, 0));
    }
    const [room, overflow] = land.rooms;
    assert.equal(room.seats.size, 8);
    assert.equal(overflow.seats.size, 1);
    const [a, b, c] = sockets;
    const pose = (ws, x, t) => {
      const data = Array(31).fill(0);
      data[0] = x;
      room.message(ws, JSON.stringify(data), t);
    };
    const opt = (ws, voice, ...ids) => room.message(ws,
      JSON.stringify({ voice, radius: 12, peers: ids.map(s => s.id) }), 100);
    const sound = t => room.message(a, new Uint8Array(641).fill(128).buffer, t);
    pose(a, 0, 100);
    pose(b, 1, 100);
    pose(c, 2, 100);
    opt(a, "talk", seats[1], seats[2]);
    sound(140);
    assert.deepEqual(b.heard, []);
    opt(b, "listen", seats[0]);
    sound(180);
    assert.deepEqual(b.heard, [seats[0].slot]);
    assert.deepEqual(c.heard, []);
    pose(b, 12, 220);
    sound(240);
    pose(b, 1, 300);
    sound(3400);
    pose(a, 0, 3500);
    pose(b, 1, 3500);
    opt(b, "listen");
    sound(3550);
    assert.equal(b.heard.length, 1);
    room.leave(b);
    assert.equal(land.select(9), overflow);
    overflow.leave(sockets[8]);
    assert.equal(land.select(10), room);
    const returning = land.select(9);
    assert.equal(returning, overflow);
    const replacement = returning.join(socket(), { owner: 9, handle: "p9" }, 3590);
    assert.notEqual(replacement.id, seats[8].id);
    assert.equal(replacement.chat, undefined);
    assert.equal(land.recent.has(9), false);
    const newcomer = socket();
    room.join(newcomer, { owner: 10, handle: "p10" }, 3600);
    pose(newcomer, 0, 3620);
    opt(newcomer, "listen", seats[0]);
    sound(3660);
    assert.deepEqual(newcomer.heard, []);
    room.message(newcomer, new ArrayBuffer(641), 3720);
    assert.equal(newcomer.code, 4003);
  } finally {
    for (const room of land.rooms) for (const ws of room.seats.keys()) room.leave(ws);
  }
});

test("rule: a late session check cannot revoke the new visit after a reconnect", async () => {
  const socket = () => ({ send() {}, close(code) { this.code = code; } });
  const old = socket(), fresh = socket(), player = { owner: 1, handle: "Apple", look: {} };
  const check = Promise.withResolvers();
  const room = new Roster(() => check.promise);
  room.join(old, player, Date.now());
  const pending = room.recheck();
  try {
    room.join(fresh, player, Date.now());
    check.resolve(null);
    await pending;
    assert.equal(old.code, 4001);
    assert.ok(room.seats.has(fresh));
    await room.recheck();
    assert.equal(fresh.code, 4013);
  } finally { room.leave(fresh); }
});
