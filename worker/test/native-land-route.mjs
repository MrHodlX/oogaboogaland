// Reconnect through Core's game gateway with both disposable stores
// present. Choosing the wrong host must be observable even after reversal.
import assert from "node:assert/strict";
import { join } from "node:path";
import { gameObject, lands } from "../src/native/gateway.js";
import { message, withGame } from "./native-land-compatibility.mjs";
import { waitFor } from "./native-land-drain.mjs";

export async function checkRoutes(tmp, land, core, active, sessions, from, id, final) {
  const { name, key } = lands[land], to = from === "core" ? "land" : "core";
  const boot = (side, build, run) => withGame(join(tmp, side), land, build, run, side, sessions.admit);
  return boot("core", core, (original, local) => boot("land", active, async (remote, service) => {
    const hosts = { core: original, land: remote };
    const previous = JSON.parse(await hosts[from].checkpoint());
    const next = JSON.parse(await hosts[to].checkpoint());
    const binding = key + "_GAMES", pin = key + "_RELEASE";
    // The service stays bound in both configurations. Only the pin changes.
    const bindings = { GAMES: local, [binding]: service };
    const routes = { core: bindings, land: { ...bindings, [pin]: active.release } };
    const { connect } = sessions;
    const changed = from === "core" ? 73 : 91;
    // A separate account requests deletion mid-transfer. Both returning
    // players must still be able to reconnect and inspect their saves.
    const waiting = from === "core" ? 99 : 100;
    const forget = env => gameObject(env, name).forgetAccount(name, changed);
    const refused = async env => {
      assert.equal((await connect(env, changed)).status, 503);
      if (land === "dsb") assert.equal(await forget(env), false);
    };

    if (!final) {
      assert.equal(previous.phase, "frozen");
      assert.equal(next.phase, "sealed");
      await refused(routes.core);
      await refused(routes.land);
      if (land === "dsb") await sessions.pending(routes[from], waiting);
      return;
    }

    // Check both durable receipts before starting the selected host.
    assert.deepEqual(previous, { phase: "retired", id });
    assert.equal(next.phase, "open");
    assert.equal(next.id, id);
    const target = hosts[to], selected = routes[to];
    assert.equal(await target.admission(land, "start"), true);
    const sockets = [];
    try {
      await sessions.checkEntry(selected);
      await refused(routes[from]);
      // A lost private binding must fail even when Core is accepting play.
      const lost = { ...routes.land, [binding]: undefined };
      assert.equal((await connect(lost, changed)).status, 503);
      if (land === "dsb") await assert.rejects(async () => forget(lost));
      assert.equal((await connect({ ...routes.land, [pin]: "0".repeat(64) }, changed)).status, 503);
      if (land === "dsb") {
        assert.equal((await connect(selected, waiting)).status, 403);
        await sessions.retry(selected, waiting);
        if (to === "core") assert.equal((await connect(selected, 73)).status, 401);
      }
      for (const player of [81, changed]) {
        const response = await connect(selected, player);
        assert.equal(response.status, 101, land + " reconnect to " + to);
        const socket = response.webSocket;
        const messages = Promise.all([message(socket, "welcome"), message(socket, "state")]);
        socket.accept();
        sockets.push(socket);
        const [welcome, { s }] = await messages;
        assert.equal(welcome.you, player);
        assert.equal(welcome.kind, lands[land].game);
        if (land === "dsb") {
          assert.deepEqual([player, true, s.owner.dog, s.owner.sequence, s.owner.result],
            final.owners.find(row => row[0] === player));
        } else {
          const ships = s.ships.map(row => [row[0], row[1], row[2], row[3], row[6]]);
          assert.deepEqual(ships.sort((a, b) => a[0] - b[0]), final.ships);
        }
      }
      assert.deepEqual(await hosts[from].visits(), []);
    } finally {
      for (const socket of sockets) socket.close(1000, "finished");
    }
    await waitFor(target, []);
    if (land === "dsb") {
      // An obsolete owner cannot confirm deletion of a populated record.
      await sessions.pending(routes[from], changed);
      assert.equal((await connect(selected, changed)).status, 403);
    }
    assert.equal(await target.admission(land, "stop"), true);
    if (land !== "dsb") return final;

    // The private admission switch can stop play without suspending
    // erasure. Only the current save owner can confirm this retry.
    assert.deepEqual(JSON.parse(await target.checkpoint()).rows.accounts, next.rows.accounts);
    await sessions.retry(selected, changed);
    const after = JSON.parse(await target.checkpoint());
    assert.deepEqual(after.rows.accounts, next.rows.accounts.filter(([player]) => player !== changed));
    assert.deepEqual(JSON.parse(await hosts[from].checkpoint()), previous);
    const cleared = structuredClone(final);
    cleared.accounts--;
    cleared.owners = cleared.owners.map(row => row[0] === changed ? [changed, false, null, 0, null] : row);
    return cleared;
  }));
}
