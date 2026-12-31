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
      const now = Date.now(), name = this.ctx.id.name;
      if (this.open()) throw Error("Expected closed admission");
      if (step === "seed") {
        if (this.stored || !this.bind(name)) throw Error("Expected empty fixture");
        for (const [slot, player] of players.entries()) addPlayer(this.kind, this.game, player, slot, now);
      } else if (!this.stored || !this.game) throw Error("Missing saved game");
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
        addPlayer(this.kind, this.game, newcomer, players.length, now);
      }
      if (step === "read") return JSON.stringify({ before });
      if (!await this.save(now)) throw Error("Checkpoint failed");
      await this.ctx.storage.sync();
      return JSON.stringify({ before, after: await observe(this, now) });
    } catch (error) {
      // Keep the game error intact across the local RPC proxy.
      return JSON.stringify({ error: error.message });
    }
  }
};
