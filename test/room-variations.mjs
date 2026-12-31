// Playthrough: publish two files to a disposable repository, then preview
// and confirm through the built My Room UI and authenticated Worker routes.
import assert from "node:assert/strict";
import { launch, dispose } from "./browser.mjs";
import { memoryD1 } from "../worker/test/cloudflare-host.mjs";
import { createSession } from "../worker/src/db.js";
import { handleBedroom } from "../worker/src/bedroom-access.js";
import { commit } from "../worker/src/bedroom-moves.js";
import { handleCharacterRepos, syncRepository } from "../worker/src/character-repos.js";

const owner = { id: 100, login: "w-s-bitcoin" }, origin = "http://localhost:8787";
const design = day => JSON.stringify({
  format: "obl-interior-1", name: "Panel", frame: { width: 7.5, depth: 9, height: 4.25 }, pictures: [], interactions: [],
  geometries: [{ verts: Buffer.from(new Float32Array([0,0,0, 1,0,0, 0,1,0]).buffer).toString("base64"),
    index: Buffer.from(new Uint32Array([0,1,2]).buffer).toString("base64"), sizes: "Aw==", colors: "AAAA", emissive: "AAAAAAAAAAA=" }],
  nodes: [{ name: "stone", geometry: 0, place: "room", position: [-3,0,1], rotation: [0,0,0], scale: [1,1,1], day, night: 0 }]
});

const play = async (room, phone) => {
  const page = await launch({ w: 1280, h: 860 });
  const DB = memoryD1(new URL("../worker/migrations/", import.meta.url));
  const env = { DB, ENVIRONMENT: "local", SITE_ORIGIN: origin, CHARACTER_REPOS: "1",
    BEDROOM_ACCESS: "1", BEDROOM_EDITOR: "1", BEDROOM_PRIVACY: "1", BEDROOM_INTERIORS: "1", PERSONAL_ROOM_ART: "1" };
  const island = { env, players: new Map() };
  env.ROOM = { getByName: () => ({ refreshBedrooms: async () => {}, commitBedroom: (id, body) => commit(island, id, body) }) };
  const fetch = globalThis.fetch;
  try {
    DB.raw.exec("INSERT INTO players(id,login,created_at,last_login_at) VALUES (100,'w-s-bitcoin',1,1),(200,'portlandhodl',1,1)");
    const headers = { origin, cookie: "obl_session=" + await createSession(DB, owner.id, "fixture") };
    const guest = { origin, cookie: "obl_session=" + await createSession(DB, 200, "fixture") };
    const sha = "a".repeat(40), full = owner.login + "/ooga";
    const layouts = [], files = { "ooga.json": { standard: 2, characters: [], mainRoom: true },
      "main-room/room.json": { format: 1, room, layouts } };
    globalThis.fetch = async url => {
      if (url === "https://api.github.com/repositories/555/commits/HEAD") return new Response(sha);
      if (url === "https://api.github.com/repos/" + full || url === "https://api.github.com/repositories/555")
        return Response.json({ id: 555, full_name: full, visibility: "public", owner: { ...owner, type: "User" } });
      const path = url.split("https://raw.githubusercontent.com/" + full + "/" + sha + "/")[1];
      return files[path] ? Response.json(files[path]) : new Response(null, { status: 404 });
    };
    const publish = async () => assert.equal((await syncRepository(env, owner, { force: true })).error, null);
    await publish();
    DB.raw.exec("INSERT INTO bedroom_guests VALUES(100,200)");
    layouts.push({ name: "Cabin", interior: "room-data.json" }, { name: "Fireplace", interior: "room-data-2.json" });
    files["main-room/room-data.json"] = JSON.parse(design(1));
    files["main-room/room-data-2.json"] = JSON.parse(design(.5));
    await publish();
    globalThis.fetch = fetch;

    const route = (path, init = {}, actor = headers) => {
      const url = new URL(path, origin);
      const request = new Request(url, { method: init.method, body: init.body, headers: { ...init.headers, ...actor } });
      return path === "/api/bedroom" ? handleBedroom(request, env) : handleCharacterRepos(request, env, url);
    };
    const account = "/api/characters/repo/room";
    const visitor = async () => (await (await route("/api/characters/published?rooms=1&revisions=1", {}, guest)).json()).rooms[0];
    assert.equal((await (await route(account + "?art=1", {}, guest)).json()).library, undefined);
    let writes = 0, failure;
    await page.send("Runtime.addBinding", { name: "roomRequest" });
    page.on("Runtime.bindingCalled", async ({ name, payload }) => {
      if (name !== "roomRequest") return;
      try {
        const [id, path, init] = JSON.parse(payload);
        if (init.method === "PUT") {
          writes++;
          assert.equal((await route(path, init, guest)).status, 409);
        }
        const reply = await route(path, init);
        assert.equal(reply.status, 200, path);
        await page.evaluate("window.answerRoom(" + id + "," + JSON.stringify(await reply.json()) + ")");
      } catch (e) { failure = e; }
    });
    if (phone) await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 640, deviceScaleFactor: 2, mobile: true });
    const url = new URL("../oogaboogaland.html", import.meta.url);
    url.search = "debug=1&net=0&solo=1&welcome=0&scene=hub&hour=12&day=80&character=" + owner.login;
    await page.open(url.href);
    const wait = async expression => {
      const start = Date.now();
      while (!await page.evaluate(expression)) {
        if (failure) throw failure;
        if (Date.now() - start > 30000) throw new Error("Waiting for " + expression + " " +
          await page.evaluate("document.querySelector('.room-editor')?.innerText || BL.bedroomAccess.panel.innerText"));
        await page.sleep(50);
      }
    };
    await wait("!!(window.__ooga?.renderedFrames && __ooga.headquarters?.mainRooms)");
    await page.evaluate(`(async () => {
      const saved = window.fetch, pending = new Map();
      let serial = 0;
      window.answerRoom = (id, body) => { pending.get(id)(Response.json(body)); pending.delete(id); };
      window.fetch = (path, init = {}) => /^\\/api\\/(bedroom|characters\\/)/.test(path) ?
        new Promise(resolve => { pending.set(++serial, resolve); roomRequest(JSON.stringify([serial, path, init])); }) : saved(path, init);
      Object.assign(BL.net.state, { characterRepos: true, bedroomAccess: true, me: ${JSON.stringify(owner)} });
      await BL.profileOpen(BL.net.state.me.login);
    })()`);
    for (const [index, name] of ["Cabin", "Fireplace", "Home"].entries()) {
      const before = await visitor();
      const button = 'document.querySelector(\'.bedroom-designs [aria-label="Preview ' + name + '"]\')';
      await wait(button + "?.offsetWidth > 0");
      await page.evaluate(button + ".click()");
      await wait("document.querySelector('.room-editor figcaption')?.textContent.startsWith('Private preview')");
      assert.equal(await page.evaluate("document.querySelector('.room-editor select').selectedOptions[0].text"), name);
      assert.equal(await page.evaluate("document.querySelector('.room-editor .room-slice').hidden"), name === "Home");
      const apply = "document.querySelector('.room-editor .room-apply')";
      assert.equal(await page.evaluate(apply + ".textContent"), "Use layout");
      await page.evaluate(apply + ".click()");
      assert.equal(await page.evaluate(apply + ".textContent"), "Confirm");
      assert.deepEqual(await visitor(), before);
      assert.equal(writes, index);
      await page.evaluate(apply + ".click()");
      await wait('document.querySelector(\'.bedroom-designs [aria-label="Preview ' + name + ' (active)"]\') != null');
      await page.evaluate('document.querySelector(\'.room-editor [aria-label="Close editor"]\').click()');
      const after = await visitor();
      assert.notEqual(after.revision, before.revision);
      if (name === "Home") assert.deepEqual(after.layout, { format: 1, room });
      else {
        const art = await route("/api/characters/published?rooms=1&interior=" + after.revision, {}, guest);
        assert.equal((await art.json()).art, design(index ? .5 : 1));
      }
    }
    assert.equal(writes, 3);
    if (failure) throw failure;
    assert.deepEqual(page.logs, []);
    console.log(room, phone ? "phone viewport" : "desktop", "passed");
  } finally {
    globalThis.fetch = fetch;
    page.close();
    DB.raw.close();
  }
};
try {
  await play("HQ-13", false);
  await play("B1-10", true);
} finally { await dispose(); }
