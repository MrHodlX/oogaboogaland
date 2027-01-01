// Explicit offline lane. Two disposable Chrome profiles visit the verified scene
// through the real game client, Core's synthetic sessions and a private Worker.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { digest } from "../../scripts/land-package.mjs";
import { planDesk } from "../../scripts/native-land-plan.mjs";
import { previewSite } from "../../scripts/native-land-preview.mjs";
import { releaseDesk } from "../../scripts/native-land-release.mjs";
import { launch } from "../../test/browser.mjs";
import { lands } from "../src/native/gateway.js";
import { message, withGame } from "./native-land-compatibility.mjs";
import { sessionRoutes } from "./native-land-session.mjs";

const { Miniflare, Response: LocalResponse, convertV4MiniflareOptions } = createRequire(import.meta.url)("miniflare");
const root = fileURLToPath(new URL("../../", import.meta.url));

async function until(why, check) {
  const limit = Date.now() + 20000;
  while (!await check()) {
    if (Date.now() >= limit) assert.fail(why);
    await delay(100);
  }
}

// Only this process holds the synthetic account, the full plan ID and the binding.
// Keep a separate loopback origin per player. Each origin serves one document
// at a time. A reconnect uses that document's pin until the next visit.
async function visitor(id, mobile, site, room) {
  let origin, address, pin;
  const visit = async request => {
    const url = new URL(request.url);
    if (url.host !== address || !["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 403 });
    if (request.headers.get("upgrade") === "websocket") {
      if (request.headers.get("origin") !== origin || url.pathname !== room.route) return new Response(null, { status: 403 });
      if (!pin || pin !== room.active?.plan.id) return new Response(null, { status: 409 });
      const response = await room.active.join(id, url.search);
      // The inner connection has already negotiated compression. Let the
      // browser negotiate its own upgrade without inheriting those headers.
      return response.status === 101
        ? new LocalResponse(null, { status: 101, webSocket: response.webSocket }) : response;
    }
    return fetch(site + url.pathname + url.search, { method: request.method, redirect: "error" });
  };
  const front = new Miniflare(convertV4MiniflareOptions({
    host: "127.0.0.1", port: 0, cf: false, telemetry: { enabled: false },
    outboundService: () => new Response(null, { status: 403 }),
    resourcePersistencePath: join(room.dir, "profile-" + id), compatibilityDate: room.shown.build.date,
    modules: [{ type: "ESModule", path: join(room.dir, "visit.js"),
      contents: "export default { fetch(req, env) { return env.VISIT.fetch(req); } };" }],
    modulesRoot: room.dir,
    serviceBindings: { VISIT: visit }
  }));
  let page;
  try {
    const local = await front.ready;
    origin = local.origin;
    address = local.host;
    page = await launch(mobile ? { w: 390, h: 844, mobile: true } : { w: 1280, h: 800 });
    await page.send("Network.enable");
    await page.send("Network.setBlockedURLs", { urls: ["https://*", "wss://*"] });
    let welcome, state, socket;
    page.on("Network.webSocketFrameReceived", ({ requestId, response }) => {
      if (response.opcode !== 1 || !response.payloadData.startsWith("{")) return;
      const msg = JSON.parse(response.payloadData);
      if (msg.t === "welcome") { welcome = msg; socket = requestId; state = null; }
      if (msg.t === "state" && requestId === socket) state = msg.s;
    });
    const connected = async before => {
      await until("Missing game state for player " + id, () => {
        assert.deepEqual(page.logs, []);
        return socket !== before && state;
      });
      assert.equal(welcome.you, id);
      assert.equal(welcome.kind, room.spec.game);
      if (room.land === "dsb") assert.ok(state.owner);
      else assert.ok(Array.isArray(state.ships));
    };
    return {
      get socket() { return socket; },
      connected,
      async checkExpired() {
        // Send the old upgrade to the same handler before issuing a new visit.
        const request = new Request(origin + room.route, { headers: { origin, upgrade: "websocket" } });
        assert.equal((await visit(request)).status, 409);
      },
      async enter() {
        const before = socket;
        pin = room.shown.id;
        await page.open(origin + "/bifrost?debug=1&net=0&nosim=1&pos=0");
        await until("Missing offline gateway", () => page.evaluate(
          'window.__ooga?.scene === "bifrost" && !__ooga.transitioning').catch(() => false));
        // Offer only this game. The scene itself must open and maintain its socket.
        const scene = room.land === "dsb" ? "dsb" : "keep";
        assert.equal(await page.evaluate(`(() => {
          Object.assign(BL.net.state, { me: { id: ${id}, login: "test${id}" }, selfId: ${id}, games: ["${room.spec.game}"] });
          return __ooga.go("${scene}", null, true);
        })()`), true);
        await connected(before);
        await until("Scene did not finish entering", () => page.evaluate(
          `__ooga.scene === "${scene}" && !__ooga.transitioning`));
        const paths = await page.evaluate(`(() => {
          const key = "${room.land === "dsb" ? "dsb" : "keep-scene"}";
          return [BL.deferredScripts[key], BL.deferredStyles[key], BL.deferred.present(key)];
        })()`);
        assert.equal(paths[2], true);
        const { script, style } = room.active.plan;
        const prefix = "/native-preview/" + room.land + "/" + digest(script + style);
        assert.equal(paths[0], prefix + "/scene.js");
        assert.equal(paths[1], prefix + "/scene.css");
        assert.deepEqual(page.logs, []);
      },
      async leave() {
        await page.open("about:blank");
        await until("Page did not close", () => page.evaluate('location.href === "about:blank"').catch(() => false));
        assert.deepEqual(page.logs, []);
      },
      async close() {
        try { await page.close(); } finally { await front.dispose(); }
      }
    };
  } catch (error) {
    try { await page?.close(); } finally { await front.dispose(); }
    throw error;
  }
}

function prepare(tmp, land, core) {
  const desk = releaseDesk(land, tmp), plans = planDesk(land, tmp);
  const archive = desk.pack(root, core).archive, { active } = desk.select(desk.stage(root, core, archive).id);
  const first = plans.prepare(active, core), next = plans.prepare(active, core, 3);
  // The hardest switch to detect from the page is a server-only change.
  assert.equal(first.script, next.script);
  assert.equal(first.style, next.style);
  assert.notEqual(first.release, next.release);
  const spec = lands[land], dir = join(tmp, land);
  mkdirSync(dir);
  return { land, spec, dir, sessions: sessionRoutes(land), plans, first, next,
    route: "/game/" + spec.name.split(":").slice(0, 2).join("/") };
}

async function run(room, plan, play) {
  const { sessions, spec, land } = room;
  const pair = room.shown;
  assert.equal(pair.id, plan.id);
  assert.equal(pair.land, land);
  await withGame(room.dir, land, pair.build, async (host, service) => {
    assert.equal(await host.admission(land, "start"), true);
    // Core requires its game namespace before checking the session. A
    // selected native release must never actually consult that namespace.
    const core = { idFromName() { assert.fail("Unexpected fallback to Core"); } };
    const join = (id, search, release = pair.build.release) => sessions.connect({
      GAMES: core, [spec.key + "_GAMES"]: service, [spec.key + "_RELEASE"]: release
    }, id, search);
    assert.equal((await join(91, "", "0".repeat(64))).status, 503);
    room.active = { plan, join };
    try { await play(host); }
    finally {
      room.active = null;
      assert.equal(await host.admission(land, "stop"), true);
    }
  }, null, sessions.admit);
}

async function exercise(room, peer, preview, site) {
  await run(peer, peer.first, async other => {
    const connection = await peer.active.join(91);
    assert.equal(connection.status, 101);
    const socket = connection.webSocket, welcome = message(socket, "welcome");
    const visitors = [];
    let heartbeat;
    try {
      socket.accept();
      assert.equal((await welcome).you, 91);
      heartbeat = setInterval(() => { if (socket.readyState === 1) socket.send("ping"); }, 10000);
      for (const [id, mobile] of [[73, false], [81, true]]) visitors.push(await visitor(id, mobile, site, room));
      for (const plan of [room.first, room.next, room.first]) {
        preview.use(room.land, plan.id);
        await run(room, plan, async host => {
          if (visitors[0].socket) {
            for (const v of visitors) await v.checkExpired();
            assert.deepEqual(await host.connected(), []);
          }
          await Promise.all(visitors.map(v => v.enter()));
          assert.deepEqual(await host.connected(), [73, 81]);
          const [desktop, phone] = visitors, before = desktop.socket, stayed = phone.socket;
          await host.interrupt(73);
          await desktop.connected(before);
          assert.equal(phone.socket, stayed);
          const returned = desktop.socket;
          await host.interrupt(81);
          await phone.connected(stayed);
          assert.equal(desktop.socket, returned);
          assert.deepEqual(await host.connected(), [73, 81]);
          assert.deepEqual(await other.connected(), [91]);
          await Promise.all(visitors.map(v => v.leave()));
          await until("Connections left behind", async () => !(await host.connected()).length);
        });
      }
    } catch (error) {
      throw new Error(room.land + ": " + error.message, { cause: error });
    } finally {
      clearInterval(heartbeat);
      socket.close(1000, "finished");
      await Promise.all(visitors.map(v => v.close()));
    }
  });
}

test("contract: two players reconnect only to the Worker paired with their local scene", async t => {
  const tmp = mkdtempSync(join(realpathSync(tmpdir()), "obl-browser-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const core = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  const site = join(tmp, "site");
  execFileSync(process.execPath, ["scripts/site.mjs", site, "--page-assets"], { cwd: root });
  const rooms = {};
  for (const land of Object.keys(lands)) {
    const room = rooms[land] = prepare(tmp, land, core);
    t.after(() => room.sessions.close());
    await room.sessions.start();
  }
  // The page gets only the verified client. Start the matching Worker from
  // the same read, never by reopening a path named by the browser.
  const preview = previewSite(site, (land, id) => {
    const room = rooms[land];
    room.shown = room.plans.pair(id);
    return room.shown.client;
  });
  t.after(() => preview.close());
  for (const room of Object.values(rooms)) preview.use(room.land, room.first.id);
  const origin = await preview.listen();
  for (const room of Object.values(rooms)) {
    const peer = room === rooms.dsb ? rooms.valhodl : rooms.dsb;
    await exercise(room, peer, preview, origin);
  }
});
