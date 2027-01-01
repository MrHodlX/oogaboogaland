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
import { pageVersion, planDesk } from "../../scripts/native-land-plan.mjs";
import { buildPreviewSite, previewSite } from "../../scripts/native-land-preview.mjs";
import { releaseDesk } from "../../scripts/native-land-release.mjs";
import { launch } from "../../test/browser.mjs";
import { KEEP_MUSIC_FILE } from "../src/lecture-audio.js";
import { lands } from "../src/native/gateway.js";
import { message, withGame } from "./native-land-compatibility.mjs";
import { sessionRoutes } from "./native-land-session.mjs";

const { Miniflare, Response: LocalResponse, WebSocketPair, convertV4MiniflareOptions } = createRequire(import.meta.url)("miniflare");
const root = fileURLToPath(new URL("../../", import.meta.url));

// Opening the second tab activates Web Audio. The static site excludes
// Valhodl's R2 tracks, so supply silent mono PCM for its catalogue only.
function silentTrack() {
  const rate = 8000, size = rate * 2 * 8, wav = Buffer.alloc(44 + size);
  wav.write("RIFF");
  wav.writeUInt32LE(size + 36, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(size, 40);
  return wav;
}

async function until(why, check) {
  const limit = Date.now() + 20000;
  while (!await check()) {
    if (Date.now() >= limit) assert.fail(why);
    await delay(100);
  }
}

// Each account's tabs share a loopback origin. The bridge only supplies the
// synthetic session. The page sends its version and Core decides admission.
async function visitor(id, mobile, site, room) {
  let origin, address;
  const tracks = new Set();
  const path = "/bifrost?debug=1&net=0&nosim=1&pos=0";
  const visit = async request => {
    const url = new URL(request.url);
    if (url.host !== address || !["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 403 });
    if (request.headers.get("upgrade") === "websocket") {
      if (request.headers.get("origin") !== origin || url.pathname !== room.route) return new Response(null, { status: 403 });
      if (!room.active) return new Response(null, { status: 503 });
      const response = await room.active.join(id, url.search);
      // The inner connection has already negotiated compression. Let the
      // browser negotiate its own upgrade without inheriting those headers.
      return response.status === 101
        ? new LocalResponse(null, { status: 101, webSocket: response.webSocket }) : response;
    }
    if (tracks.has(url.pathname)) return new Response(request.method === "HEAD" ? null : silentTrack(),
      { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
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
    let welcome, state, socket, kick, query, version;
    page.on("Network.webSocketCreated", ({ url }) => {
      const target = new URL(url);
      if (target.pathname === room.route) query = target.searchParams;
    });
    page.on("Network.webSocketFrameReceived", ({ requestId, response }) => {
      if (response.opcode !== 1 || !response.payloadData.startsWith("{")) return;
      const msg = JSON.parse(response.payloadData);
      if (msg.t === "welcome") { welcome = msg; socket = requestId; state = null; }
      if (msg.t === "state" && requestId === socket) state = msg.s;
      if (msg.t === "kick") kick = msg;
    });
    const connected = async before => {
      await until("Missing game state for player " + id, () => {
        assert.deepEqual(page.logs, []);
        return socket !== before && state;
      });
      assert.equal(welcome.you, id);
      assert.equal(welcome.kind, room.spec.game);
      assert.equal(await page.evaluate('document.getElementById("reload-notice").hidden'), true);
      assert.deepEqual(query.getAll("gameVersion"), [version]);
      if (room.land === "valhodl") assert.equal(query.get("many"), "1");
      if (room.land === "dsb") assert.ok(state.owner);
      else assert.ok(Array.isArray(state.ships));
    };
    const pressNotice = async selector => {
      let point;
      await until("Cannot reach " + selector, async () => {
        point = await page.evaluate(`(() => {
          const button = document.querySelector("#reload-notice ${selector}");
          if (!button) return null;
          const rect = button.getBoundingClientRect(), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
          return document.elementFromPoint(x, y) === button ? { x, y } : null;
        })()`);
        return point;
      });
      if (!mobile) return page.click(point.x, point.y);
      await page.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await page.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    return {
      get socket() { return socket; },
      connected,
      async pause() {
        // A sleeping tab has no socket but still owns its original game link.
        kick = null;
        query = null;
        await page.evaluate("window.gameIdle(true)");
      },
      async openTab() {
        if (room.land === "valhodl") {
          tracks.clear();
          for (const file of await page.evaluate("Object.values(BL.keepMusicData)")) {
            assert.match(file, KEEP_MUSIC_FILE);
            tracks.add("/media/keep/" + file);
          }
        }
        const result = await page.send("Runtime.evaluate", { userGesture: true,
          expression: `!!(window.fresh = window.open("${path}"))` });
        assert.equal(result.result.result.value, true);
        await until("New tab did not load", () => page.evaluate('window.fresh.__ooga?.scene === "bifrost"'));
        const [kind, venue] = room.spec.name.split(":");
        await page.evaluate(`(() => {
          const tab = window.fresh;
          Object.assign(tab.BL.net.state, { me: { id: ${id}, login: "test${id}" }, selfId: ${id}, games: ["${kind}"] });
          tab.link = tab.BL.gameNet.open("${kind}", "${venue}", { state: msg => { tab.seen = !!msg.s; } });
        })()`);
        await until("New tab missing game state", () => page.evaluate(
          `window.fresh.seen && window.fresh.link.state === "live" && window.fresh.link.id === ${id}`));
      },
      async checkExpired() {
        await page.send("Page.bringToFront");
        await until("Old tab did not wake", () => page.evaluate("!document.hidden"));
        if (room.land === "valhodl") await until("Silent track did not decode", () => page.evaluate("!!BL.keepAudio.music.song"));
        await page.evaluate("window.gameIdle(false)");
        await until("Stale retry did not receive a final refusal", () => {
          assert.deepEqual(page.logs, []);
          return kick;
        });
        assert.deepEqual(query.getAll("gameVersion"), [version]);
        if (room.land === "valhodl") assert.equal(query.get("many"), "1");
        assert.deepEqual(kick, { t: "kick", reason: "closed", reload: true });
        const title = room.land === "dsb" ? "DSB Land" : "Valhodl";
        const notice = () => page.evaluate(`(() => {
          const box = document.getElementById("reload-notice");
          return !box.hidden && box.textContent.includes("${title} was updated") && box.querySelector(".link")?.textContent === "Reload";
        })()`);
        await until("Missing stale page notice", notice);
        if (room.land === "dsb" && mobile) {
          await pressNotice(".reload-line-close");
          await until("Notice did not close", () => page.evaluate('document.getElementById("reload-notice").hidden'));
          assert.equal(await page.evaluate("__ooga.dsb.rescue.open()"), true);
          await until("Rescue did not offer a reload again", notice);
        }
        assert.equal(await page.evaluate('window.fresh.link.state'), "live");
        assert.equal(await page.evaluate('window.fresh.document.getElementById("reload-notice").hidden'), true);
        await page.evaluate("window.fresh.link.close(); window.fresh.close()");
        const next = pageVersion(room.land, room.active.plan.id);
        await pressNotice(".link");
        await until("Reload did not pick up the active version", () => page.evaluate(`
          performance.getEntriesByType("navigation")[0].type === "reload" &&
          window.BL?.nativeGameVersions?.["${room.spec.game}"] === "${next}" &&
          document.getElementById("reload-notice").hidden`).catch(() => false));
      },
      async enter() {
        const before = socket;
        version = pageVersion(room.land, room.active.plan.id);
        await page.open(origin + path);
        await until("Missing offline gateway", () => page.evaluate(
          'window.__ooga?.scene === "bifrost" && !__ooga.transitioning').catch(() => false));
        assert.equal(await page.evaluate("document.documentElement.dataset.workerPage"), "1");
        assert.equal(await page.evaluate("BL.dsbAudioData.external"), true);
        // Offer only this game. The scene itself must open and maintain its socket.
        const scene = room.land === "dsb" ? "dsb" : "keep";
        assert.equal(await page.evaluate(`(() => {
          // Drive the usual idle notification without waiting for the idle timer.
          const subscribe = BL.net.subscribeIdle;
          BL.net.subscribeIdle = fn => { window.gameIdle = fn; return subscribe(fn); };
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
  return { land, spec, dir, sessions: sessionRoutes(land, { WebSocketPair, Response: LocalResponse }), plans, first, next,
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
    let contacts = 0;
    const games = { getByName(name, options) { contacts++; return service.getByName(name, options); } };
    const { binding, pin } = pair.settings;
    const services = { GAMES: core, [binding.name]: games };
    const wrong = { ...services, [spec.key + "_RELEASE"]: "0".repeat(64) };
    assert.equal((await sessions.connect(wrong, 91)).status, 503);
    const bindings = { ...services, ...pin };
    const join = (id, search) => sessions.connect(bindings, id, search);
    // A malformed marker still gets the ordinary terminal refusal.
    const before = contacts, invalid = await join(91, "?gameVersion=invalid");
    assert.equal(invalid.status, 101);
    const refused = message(invalid.webSocket, "kick");
    invalid.webSocket.accept();
    try { assert.deepEqual(await refused, { t: "kick", reason: "closed" }); }
    finally { invalid.webSocket.close(1000, "finished"); }
    assert.equal(contacts, before);
    room.active = { plan, join, get contacts() { return contacts; } };
    try { await play(host); }
    finally {
      room.active = null;
      assert.equal(await host.admission(land, "stop"), true);
    }
  }, null, sessions.admit);
}

async function exercise(room, peer, preview, site) {
  await run(peer, peer.first, async other => {
    const connection = await peer.active.join(91, "?gameVersion=" + pageVersion(peer.land, peer.first.id));
    assert.equal(connection.status, 101);
    const socket = connection.webSocket, welcome = message(socket, "welcome");
    const visitors = [];
    let heartbeat;
    try {
      socket.accept();
      assert.equal((await welcome).you, 91);
      heartbeat = setInterval(() => { if (socket.readyState === 1) socket.send("ping"); }, 10000);
      for (const [id, mobile] of [[73, false], [81, true]]) visitors.push(await visitor(id, mobile, site, room));
      const plans = [room.first, room.next, room.first];
      for (const [index, plan] of plans.entries()) {
        preview.use(room.land, plan.id);
        await run(room, plan, async host => {
          if (index) {
            await Promise.all(visitors.map(v => v.openTab()));
            assert.deepEqual(await host.connected(), [73, 81]);
            const contacts = room.active.contacts;
            await Promise.all(visitors.map(v => v.checkExpired()));
            assert.equal(room.active.contacts, contacts);
            await Promise.all(visitors.map(v => v.leave()));
            await until("New tabs left connections behind", async () => !(await host.connected()).length);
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
          if (index + 1 < plans.length) await Promise.all(visitors.map(v => v.pause()));
          else await Promise.all(visitors.map(v => v.leave()));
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
  buildPreviewSite(site);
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
