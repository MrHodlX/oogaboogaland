// During a drain only the local source accepts visits. Run in both
// directions against the stores the operator reopens after the last save.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { lands } from "../src/native/gateway.js";
import { withGame } from "./native-land-compatibility.mjs";

export async function waitFor(game, expected) {
  const until = Date.now() + 5000;
  for (;;) {
    const visits = await game.visits();
    if (isDeepStrictEqual(visits, expected) && (expected.length || !await game.busy())) return;
    if (Date.now() >= until) {
      assert.deepEqual(visits, expected);
      assert.fail("Game remained busy after the last player left");
    }
    await delay(10);
  }
}

export async function drain(dir, land, build, side, expected) {
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  const boot = run => withGame(dir, land, build, run, side, async request => {
    const { proof } = await request.json();
    if (proof !== "hold") return new Response(null, { status: proof === "fixture" ? 200 : 403 });
    entered.resolve();
    await release.promise;
    return new Response("OK");
  });
  const join = (game, id, proof = "fixture") => game.fetch("https://fixture.test/game", { headers: {
    upgrade: "websocket", "x-game-name": lands[land].name, "x-native-release": build.release,
    "x-player-id": String(id), "x-player-login": "test" + id, "x-player-contributor": "1", "x-game-session": proof
  } });

  // No connected sockets here. Each outstanding activity must block
  // completion by itself, including a session check that succeeds late.
  await boot(async game => {
    assert.equal(await game.admission(land, "start"), true);
    if (land === "dsb") {
      const pending = join(game, 99, "hold");
      const timer = setTimeout(() => entered.reject(Error("Session check never started")), 5000);
      try {
        await Promise.race([entered.promise, pending.then(() => assert.fail("Join did not wait"))]);
        assert.equal(await game.drain("begin"), "waiting");
        assert.equal(await game.drain("finish"), "busy");
      } finally {
        clearTimeout(timer);
        release.resolve();
      }
      const response = await pending;
      assert.equal(response.status, 503);
      assert.equal(await response.text(), "Retry connection");
    } else {
      assert.equal(await game.shipWars("lobby"), true);
      assert.equal(await game.drain("begin"), "waiting");
      assert.equal(await game.drain("finish"), "busy");
      assert.equal(await game.shipWars("battle"), true);
      assert.equal(await game.drain("finish"), "busy");
    }
    assert.deepEqual(await game.visits(), []);
  });

  const last = structuredClone(expected);
  await boot(async game => {
    assert.equal((await join(game, 99)).status, 503);
    assert.equal(await game.drain("finish"), "restart");
    assert.equal(await game.drain("cancel"), "open");
    const id = side === "core" ? 73 : 91;
    const sockets = [];
    try {
      for (const player of [81, id]) {
        const response = await join(game, player);
        assert.equal(response.status, 101, land + " " + side + " join for " + player);
        response.webSocket.accept();
        sockets.push(response.webSocket);
      }
      assert.equal(await game.drain("begin"), "waiting");
      assert.equal((await join(game, 99)).status, 503);
      assert.equal(await game.drain("finish"), "busy");
      const dsb = land === "dsb";
      if (dsb) assert.equal(await game.forgetAccount(lands[land].name, id), false);
      await waitFor(game, [[81, dsb ? 1 : 81], [id, dsb ? 1 : id]]);
      sockets.shift().close(1000, "finished");
      await waitFor(game, [[id, dsb ? 1 : id]]);
      assert.equal(await game.drain("finish"), "busy");

      // The last player's action must be present on the other side.
      if (dsb) {
        const owner = last.owners.find(row => row[0] === id);
        sockets[0].send(JSON.stringify({ t: "release", dog: owner[2].id, sequence: 2 }));
        owner[2] = null;
        owner[3] = 2;
        owner[4] = { ok: true, reason: "released", dog: null };
      } else {
        sockets[0].send(JSON.stringify({ t: "ship", k: "small", x: id + 1, z: 10,
          yaw: 0, v: 0, hp: 7, sink: -1, helm: true }));
        last.ships.find(row => row[0] === id)[2] = id + 1;
      }
      await waitFor(game, [[id, dsb ? 2 : id + 1]]);
    } finally {
      for (const socket of sockets) socket.close(1000, "finished");
    }
    await waitFor(game, []);
    assert.equal(await game.admission(land, "stop"), true);
    assert.equal(await game.drain("finish"), "ready");
  });
  return last;
}
