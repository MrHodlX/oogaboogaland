// Synthetic players shared by the save-transfer and Worker rehearsals.
// Only the temporary local test entry imports the probe below.
export const players = [{ id: 73, login: "test73" }, { id: 81, login: "test81" }];
const newcomer = { id: 91, login: "test91" };

export function addPlayer(kind, game, player, slot, now) {
  game.join(player, now);
  if (kind.id === "keep") {
    game.message(player, kind.parse({ t: "ship", k: "small", x: player.id, z: 10,
      yaw: 0, v: 0, hp: 7, sink: -1, helm: true }), now);
    game.message(player, kind.parse({ t: "hit", r: 0, n: 1, mine: true }), now);
  } else {
    const stray = game.save().sim.dogs[slot];
    game.message(player, kind.parse({ t: "adopt", name: ["Sun", "Rain", "Mist"][slot], sequence: 1,
      breed: stray[2], stray: [slot, stray[0]] }), now);
    if (!game.stateFor(player, now).owner.result.ok) throw Error("Synthetic adoption failed");
  }
  game.leave(player, now);
}

// Compare what a returning player sees. Ignore connection, movement and
// clock fields that the games intentionally reset on a cold start.
async function observe(host, now) {
  const { game, kind } = host;
  const accounts = await host.ctx.storage.list({ prefix: "account:" });
  if (kind.id === "keep") {
    const ships = game.state().ships.map(s => [s[0], s[1], s[2], s[3], s[6]]).sort((a, b) => a[0] - b[0]);
    return { ships, sea: JSON.parse(game.save())?.sea, accounts: accounts.size };
  }
  const owners = [];
  for (const player of [...players, newcomer]) {
    const record = accounts.get("account:" + player.id);
    game.join(player, now, record);
    const { dog, sequence, result } = game.stateFor(player, now).owner;
    owners.push([player.id, !!record, dog, sequence, result]);
    game.leave(player, now);
  }
  const dogs = game.save().sim.dogs.slice(0, 3).map(d => [d[0], d[2], d[3]]);
  return { owners, dogs, accounts: accounts.size };
}

export const probe = Host => class extends Host {
  async sample(step) {
    // Keep admission closed. Each fresh process must have restored the
    // last checkpoint through GameHost before we issue any new commands.
    try {
      const name = this.ctx.id.name;
      if (this.open()) throw Error("Expected closed admission");
      if (step === "seed") {
        if (this.stored || !this.bind(name)) throw Error("Expected empty fixture");
      } else if (!this.stored || !this.game) throw Error("Missing saved game");
      // bind creates Rescue's world at the host clock. A join timestamp
      // sampled before it can predate the world by a millisecond.
      const now = Date.now();
      if (step === "seed") {
        for (const [slot, player] of players.entries()) addPlayer(this.kind, this.game, player, slot, now);
      }
      const before = step === "seed" ? null : await observe(this, now);
      if (step === "update") {
        const player = players[0];
        if (this.kind.accounts) {
          if (!await this.forgetAccount(name, player.id)) throw Error("Deletion failed");
        } else {
          this.game.join(player, now);
          this.game.message(player, this.kind.parse({ t: "ship", k: "small", off: 1 }), now);
          this.game.leave(player, now);
        }
        addPlayer(this.kind, this.game, newcomer, players.length, Date.now());
      }
      if (step === "read") return JSON.stringify({ before });
      if (!await this.save(Date.now())) throw Error("Checkpoint failed");
      await this.ctx.storage.sync();
      return JSON.stringify({ before, after: await observe(this, Date.now()) });
    } catch (error) {
      // Keep the game error intact across the local RPC proxy.
      return JSON.stringify({ error: error.message });
    }
  }
};

// Keep the receipt metadata beside the actual GameHost keys. Reconstruct
// the snapshot from those keys on every boot, never a second saved copy.
async function checkpoint(store) {
  const state = await store.get("transfer") || { phase: "empty" };
  const game = await store.get("game"), records = await store.list({ prefix: "account:" });
  if (state.phase === "empty" || state.phase === "retired") {
    if (game || records.size) throw Error("Unexpected inactive save");
  } else {
    if (!game) throw Error("Missing game checkpoint");
    const accounts = Array.from(records, ([key, row]) => [Number(key.slice("account:".length)), row]);
    (state.snapshot || state).rows = { game, accounts };
  }
  return state;
}

// One offline operator, no sockets or background ticks. Check ownership
// at the actual save and account deletion paths, even after a restart.
export const transferProbe = Host => class extends probe(Host) {
  schedule() {}
  sweep() {}
  fetch() { return new Response(null, { status: 503 }); }

  async sample(step) {
    const store = this.ctx.storage;
    if (step === "seed" && this.env.FIXTURE_SIDE === "core" && !await store.get("transfer"))
      await store.put("transfer", { phase: "open" });
    return super.sample(step);
  }

  async save(...args) {
    if ((await this.ctx.storage.get("transfer"))?.phase !== "open") return false;
    return super.save(...args);
  }

  async forgetAccount(...args) {
    if ((await this.ctx.storage.get("transfer"))?.phase !== "open") return false;
    return super.forgetAccount(...args);
  }

  async checkpoint(expected, replacement) {
    try {
      const store = this.ctx.storage;
      if (expected === undefined) return JSON.stringify(await checkpoint(store));
      await store.transaction(async tx => {
        const current = await checkpoint(tx);
        if (JSON.stringify(current) !== expected) throw Error("Changed store");
        const next = JSON.parse(replacement), source = next.snapshot || next;
        // Only preparation imports rows. Freezing, sealing and reopening
        // must preserve exactly what the game wrote or read back.
        if (next.phase === "prepared") {
          await tx.put("game", source.rows.game);
          for (const [id, record] of source.rows.accounts) await tx.put("account:" + id, record);
        } else if (next.phase === "empty" || next.phase === "retired") {
          await tx.delete("game");
          for (const [id] of current.snapshot.rows.accounts) await tx.delete("account:" + id);
        }
        delete source.rows;
        await tx.put("transfer", next);
      });
      return JSON.stringify({ ok: true });
    } catch (error) {
      return JSON.stringify({ error: error.message });
    }
  }
};
