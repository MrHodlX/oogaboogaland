// One private, trusted game per Worker. Host is the ordinary GameHost built
// with just this game's registry. Only Core holds the cross-script binding.
import { lands } from "./gateway.js";

// Check exactly the files attached to the closed Worker. Its fetch handler
// always returns 404, and no browser or request supplies either path.
async function fileHash(files, path) {
  const response = await files.fetch("https://game.internal/" + path);
  if (response.status !== 200) throw Error("Missing staged game file");
  const hash = await crypto.subtle.digest("SHA-256", await response.arrayBuffer());
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function privateKind(land, game, seats) {
  const { name } = lands[land];
  if (game.venues.length !== 1 || game.id + ":" + game.venues[0] + ":v" + game.version !== name)
    throw Error("Review the native game version");
  if (!Number.isSafeInteger(seats) || seats < 1 || seats > game.limits.sockets) throw Error("Invalid seat limit");
  const kind = { ...game, limits: { ...game.limits, sockets: seats } };
  if (land === "dsb") kind.admit = (env, id, hash) => env.DSB_ADMISSION.admit(id, hash);
  return kind;
}

export const privateHost = (Host, land) => class extends Host {
  constructor(ctx, env) {
    super(ctx, env);
    if (ctx.id.name !== lands[land].name || !/^[a-f0-9]{64}$/.test(env.NATIVE_RELEASE))
      throw Error("Incorrect native game");
    this.release = env.NATIVE_RELEASE;
    this.staged = env.STAGE_PAGE !== undefined || env.STAGE_FILES !== undefined;
    ctx.blockConcurrencyWhile(async () => {
      this.gate = await ctx.storage.get("admission") || { revision: 0, active: null };
      if (this.gate.active && !this.open()) await this.#switchAdmission(false);
      if (this.open()) this.schedule();
    });
  }

  open() { return !this.staged && this.gate?.active === this.release && !!this.release; }
  schedule() { if (this.open()) super.schedule(); }

  fetch(request) {
    if (!this.open() || request.headers.get("x-native-release") !== this.release)
      return new Response("Game unavailable", { status: 503 });
    if (request.headers.get("x-game-name") !== lands[land].name) return new Response(null, { status: 404 });
    return super.fetch(request);
  }

  webSocketMessage(ws, message) {
    if (this.open()) super.webSocketMessage(ws, message);
  }

  // Use the existing kick protocol so even a client that misses the close
  // frame stops reconnecting. Keep account deletion and expiry available.
  async #switchAdmission(start) {
    this.gate = { revision: this.gate.revision + 1, active: start ? this.release : null };
    if (!start) {
      // Invalidate any DSB join sleeping in the session or account read.
      this.forgetGeneration++;
      clearTimeout(this.timer);
      this.timer = 0;
      // Even evict() can save a DSB account and abort the object. Commit
      // the stop separately before the first possible checkpoint failure.
      await this.ctx.storage.put("admission", this.gate);
      await this.ctx.storage.sync();
      for (const p of this.sockets.values()) this.evict(p, "shutdown");
      if (this.game && !await this.save(Date.now())) throw Error("Game checkpoint failed");
    } else {
      await this.ctx.storage.put("admission", this.gate);
      this.schedule();
    }
  }

  // Private RPC only. A delayed command cannot restart a stopped game or
  // authorize a new build. The revision survives rollback in the same store.
  async operate(input) {
    if (input?.land !== land || input.release !== this.release) throw Error("Wrong game release");
    if (this.staged) {
      if (input.action !== "status" || this.gate.active || this.sockets.size) throw Error("Expected closed staging game");
      return { land, release: this.release, open: false, players: 0, version: this.env.STAGE_PAGE,
        script: await fileHash(this.env.STAGE_FILES, "scene.js"), style: await fileHash(this.env.STAGE_FILES, "scene.css") };
    }
    if (input.action !== "status") {
      if (!["start", "stop"].includes(input.action) || input.revision !== this.gate.revision)
        throw Error("Invalid or stale command");
      await this.ctx.blockConcurrencyWhile(() => this.#switchAdmission(input.action === "start"));
    }
    return { land, release: this.release, revision: this.gate.revision, open: this.open(), players: this.sockets.size };
  }
};
