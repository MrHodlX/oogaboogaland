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

// Keep the real GameHost upgrade, account read and socket handlers with
// synthetic Core sessions in both browser and transfer checks.
export const visitProbe = Host => class extends probe(Host) {
  // The incompatible-restore test uses a private build on both sides.
  // Only the real Core registry has no separate admission switch.
  async admission(land, action) {
    if (!this.operate) return this.env.FIXTURE_SIDE === "core";
    const input = { land, release: this.env.NATIVE_RELEASE };
    const { revision } = await this.operate({ ...input, action: "status" });
    const result = await this.operate({ ...input, action, revision });
    return result.open === (action === "start") && result.players === 0;
  }

  bind(name) {
    if (!super.bind(name)) return false;
    if (this.env.VISITS && this.kind.accounts) {
      this.kind = { ...this.kind, admit: async (env, id, proof) => {
        const request = { method: "POST", body: JSON.stringify({ id, proof }) };
        return (await env.VISITS.fetch("https://fixture.test/admit", request)).ok;
      } };
    }
    return true;
  }

  // A dropped transport should trigger the page's retry, unlike a kick.
  interrupt(id) {
    const player = this.sockets.get(id);
    if (!player) throw Error("Missing fixture player");
    player.ws.close(1000, "local interruption");
  }

  connected() {
    return [...this.sockets.keys()].sort((a, b) => a - b);
  }
};

export const transferProbe = Host => class extends visitProbe(Host) {
  joining = 0;
  writing = 0;
  schedule() {}
  sweep() {}

  async fetch(request) {
    this.joining++;
    try {
      const generation = this.forgetGeneration;
      const state = await this.ctx.storage.get("transfer");
      if (!this.env.VISITS || state?.phase !== "open" || state.drain || generation !== this.forgetGeneration)
        return new Response("Unavailable", { status: 503 });
      return await super.fetch(request);
    } finally { this.joining--; }
  }

  busy() {
    return !!(this.joining || this.writing || this.working || this.sockets.size || this.ctx.getWebSockets().length ||
      this.kind?.id === "keep" && this.game.debug.sw.phase !== globalThis.BL.keepShipWars.PHASE.idle);
  }

  // Waiting survives a restart. A new instance cannot certify a vanished
  // in-memory match. Cancel that wait and start a fresh drain instead.
  async drain(action) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const store = this.ctx.storage, state = await store.get("transfer");
      if (state?.phase !== "open") return "inactive";
      if (action === "begin" && !state.drain) {
        this.forgetGeneration++; // fence a DSB join awaiting its session or account
        this.draining = true;
        state.drain = "waiting";
      } else if (action === "cancel" && state.drain === "waiting") {
        this.draining = false;
        delete state.drain;
      } else if (action === "finish" && state.drain === "waiting") {
        if (!this.draining) return "restart";
        if (this.busy()) return "busy";
        if (this.open()) return "admitting";
        if (!await this.save(Date.now())) return "save failed";
        await store.sync();
        state.drain = "ready";
      } else return "invalid";
      await store.put("transfer", state);
      return state.drain || "open";
    });
  }

  // Check continued play through the game's own state, without a tick loop.
  visits() {
    return [...this.sockets.values()].map(p => [p.id, this.kind.accounts ?
      this.game.stateFor(p, Date.now()).owner.sequence : this.game.debug.ships.get(p.id + ":small")?.x]);
  }

  shipWars(action) {
    const sw = this.game.debug.sw, { PHASE, T } = globalThis.BL.keepShipWars;
    if (action === "lobby") sw.join(42, -1, "Local");
    if (action === "battle") {
      sw.ready(42, true);
      sw.step(0.1);
      sw.step(T.countdown);
    }
    return sw.phase === PHASE[action];
  }

  async sample(step) {
    const store = this.ctx.storage;
    if (step === "seed" && this.env.FIXTURE_SIDE === "core" && !await store.get("transfer"))
      await store.put("transfer", { phase: "open" });
    return super.sample(step);
  }

  async save(...args) {
    this.writing++;
    try {
      const state = await this.ctx.storage.get("transfer");
      if (state?.phase !== "open" || state.drain === "ready") return false;
      return await super.save(...args);
    } finally { this.writing--; }
  }

  async forgetAccount(...args) {
    this.writing++;
    try {
      const state = await this.ctx.storage.get("transfer");
      if (state?.phase !== "open" || state.drain) return false;
      return await super.forgetAccount(...args);
    } finally { this.writing--; }
  }

  async checkpoint(expected, replacement) {
    try {
      const store = this.ctx.storage;
      if (expected === undefined) return JSON.stringify(await checkpoint(store));
      await store.transaction(async tx => {
        const current = await checkpoint(tx);
        if (JSON.stringify(current) !== expected) throw Error("Changed store");
        const next = JSON.parse(replacement), source = next.snapshot || next;
        if (next.phase === "frozen" && (current.drain !== "ready" || this.open() || this.busy()))
          throw Error("Drain required before freezing");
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
