// Keep Core's synthetic accounts alive across Worker and operator restarts.
// Exercise the real game and deletion handlers with in-memory D1 and no OAuth.
import assert from "node:assert/strict";
import { memoryD1 } from "./cloudflare-host.mjs";
import { routeFixture } from "./routes.mjs";
import { createSession, getSession } from "../src/db.js";
import { lands } from "../src/native/gateway.js";
const { RescueAdmission } = await import("../src/native/core.js");

// The local proxy accepts both loopback origins. Core must distinguish them.
const origin = "https://localhost";

export function sessionRoutes(land, sockets) {
  const ids = land === "dsb" ? [73, 81, 91, 99, 100] : [73, 81, 91];
  const { worker } = routeFixture({ sockets, cast: ids.map(id => ({ handle: "test" + id })) });
  const DB = memoryD1(new URL("../migrations/", import.meta.url));
  const admission = new RescueAdmission({}, { DB });
  const tokens = new Map();
  const url = origin + (land === "dsb" ? "/game/dsb-rescue/dsb" : "/game/keep/keep");
  const account = id => DB.raw.prepare("SELECT rescue_deleting FROM players WHERE id = ?").get(id);
  const cookie = token => "__Host-obl_session=" + token;
  const env = { DB, SITE_ORIGIN: origin, DSB_RESCUE: "1" };

  const join = (bindings, token, site = origin, search = "") => worker.fetch(new Request(url + search, { headers: {
    upgrade: "websocket", origin: site, cookie: cookie(token)
  } }), { ...env, ...bindings });
  const connect = (bindings, id, search) => join(bindings, tokens.get(id), origin, search);

  // Only Rescue has permanent accounts. Keep unrelated table cleanup out
  // of the two game stores while routing Rescue through the real gateway.
  const remove = (bindings, id) => worker.fetch(new Request(origin + "/api/me", {
    method: "DELETE", headers: { origin, cookie: cookie(tokens.get(id)) }
  }), { ...env, ...bindings, GAMES: {
    idFromName: name => name,
    get: name => name === lands.dsb.name ? bindings.GAMES.getByName(name) : { forgetAccount: async () => true }
  } });

  return {
    async start() {
      const insert = DB.raw.prepare("INSERT INTO players (id, login, created_at, last_login_at) VALUES (?, ?, 0, 1)");
      for (const id of ids) {
        insert.run(id, "test" + id);
        tokens.set(id, await createSession(DB, id, "local"));
      }
    },
    close: () => DB.raw.close(),
    async admit(request) {
      const { id, proof } = await request.json();
      return new Response(null, { status: await admission.admit(id, proof) ? 200 : 403 });
    },
    connect,
    async checkEntry(bindings) {
      assert.equal((await join(bindings, tokens.get(81), "https://127.0.0.1")).status, 403);
      // Expire a second session without disturbing the returning player's cookie.
      const expired = await createSession(DB, 81, "expired");
      DB.raw.exec("UPDATE sessions SET expires_at = 0 WHERE user_agent = 'expired'");
      assert.equal((await join(bindings, expired)).status, 401);
    },
    async pending(bindings, id) {
      const response = await remove(bindings, id);
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("retry-after"), "5");
      assert.deepEqual(await response.json(), { error: "account cleanup unavailable" });
      assert.equal(account(id).rescue_deleting, 1);
      assert.equal((await getSession(DB, tokens.get(id))).player.id, id);
    },
    async retry(bindings, id) {
      assert.equal(account(id).rescue_deleting, 1);
      const response = await remove(bindings, id);
      assert.equal(response.status, 204);
      assert.match(response.headers.get("set-cookie"), /Max-Age=0/i);
      assert.equal(account(id), undefined);
      assert.equal(await getSession(DB, tokens.get(id)), null);
      assert.equal((await connect(bindings, id)).status, 401);
      assert.equal(account(81).rescue_deleting, 0);
      assert.equal((await getSession(DB, tokens.get(81))).player.id, 81);
    }
  };
}
