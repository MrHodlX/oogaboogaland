// One private WebSocket per occupied home. The coordinator holds the
// roster and each home owns the real player sockets.
// Each key includes a slot and a monotonically increasing generation.
import { DurableObject } from "cloudflare:workers";
import { homeSize, landScale, enabled } from "./scaling.js";
import { LandViews } from "./views.js";
import { PROTOCOL } from "./room.js";

const name = n => "land-home-" + n;
const denied = status => new Response(null, { status });
const upgrade = (socket, publicLink) => new Response(null, { status: 101, webSocket: socket,
  headers: publicLink ? { "Sec-WebSocket-Protocol": PROTOCOL } : {} });

// No service binding from Core and no public entrypoint. A replacement
// coordinator starts a new link. Old clients must obtain fresh grants.
export class LandSocketHome extends DurableObject {
  clients = new Map();
  link = null;
  fetch(request) {
    const h = request.headers, epoch = h.get("x-epoch");
    const index = Number(h.get("x-home"));
    if (!enabled(this.env) || !Number.isInteger(index) || index < 1 || index > landScale(this.env).count ||
        h.get("upgrade") !== "websocket" || !epoch || this.ctx.id.name !== name(index))
      return denied(403);
    const [client, server] = Object.values(new WebSocketPair());
    if (request.url === "https://internal/link") {
      this.shutdown();
      this.epoch = epoch;
      this.link = server;
      server.accept();
      server.addEventListener("message", e => {
        if (server !== this.link) return;
        const [keys, data, code, reason] = JSON.parse(e.data);
        for (const k of keys) {
          const ws = this.clients.get(k);
          if (!ws) continue;
          if (data === null) {
            this.clients.delete(k);
            ws.close(code, reason);
          } else if (ws.readyState === 1) {
            try {
              if (!(ws.bufferedAmount > 262144)) { ws.send(data); continue; }
            } catch { /* Drop only this client. */ }
            this.clients.delete(k);
            this.forward(k, null);
            ws.close(4012, "Slow connection");
          }
        }
      });
      const end = () => { if (server === this.link) this.shutdown(); };
      server.addEventListener("close", end);
      server.addEventListener("error", end);
      return upgrade(client, false);
    }

    const key = Number(h.get("x-key")), link = this.link;
    if (request.url !== "https://internal/join" || epoch !== this.epoch || link?.readyState !== 1 ||
        !Number.isInteger(key) || key <= 0 || key > 0xffffffff) return denied(503);
    // Upgrades and close messages use different transports. A replacement
    // may arrive first. Never let a delayed close take its successor down.
    for (const [old, ws] of this.clients) {
      if (old % homeSize !== key % homeSize) continue;
      if (old >= key) return denied(503);
      this.clients.delete(old);
      ws.close(4001, "Replaced");
      break;
    }
    this.clients.set(key, server);
    server.accept();
    const gone = () => {
      if (link !== this.link || this.clients.get(key) !== server) return;
      this.clients.delete(key);
      this.forward(key, null);
    };
    server.addEventListener("close", gone);
    server.addEventListener("error", gone);
    server.addEventListener("message", e => {
      if (this.clients.get(key) !== server || link.readyState !== 1) return;
      if (typeof e.data !== "string" || e.data.length > 512) {
        gone();
        server.close(4003, "Invalid room message");
        return;
      }
      if (link.bufferedAmount > 1048576) {
        gone();
        server.close(4012, "Land overloaded");
      } else this.forward(key, e.data);
    });
    return upgrade(client, true);
  }
  forward(key, data) {
    try { this.link.send(JSON.stringify([[key], data])); }
    catch { this.shutdown(); }
  }
  shutdown() {
    const link = this.link;
    this.link = null;
    if (link?.readyState === 1) link.close(1000);
    for (const ws of this.clients.values()) if (ws.readyState === 1) ws.close(4012, "Home disconnected");
    this.clients.clear();
  }
}

class Home {
  clients = new Map();
  next = 0;
  pending = null;
  constructor(pool, index) {
    this.pool = pool;
    this.index = index;
    this.epoch = crypto.randomUUID();
    this.ready = this.connect();
  }
  request(op, key) {
    const stub = this.pool.env.LAND_HOMES.getByName(name(this.index));
    return stub.fetch("https://internal/" + op, { headers: { upgrade: "websocket",
      "x-home": String(this.index), "x-epoch": this.epoch, "x-key": String(key) } });
  }
  async connect() {
    const response = await this.request("link", 0);
    if (!response.webSocket) throw Error("Land home unavailable");
    const ws = this.link = response.webSocket;
    ws.accept();
    ws.addEventListener("message", e => {
      const [[key], data] = JSON.parse(e.data);
      const socket = this.clients.get(key);
      if (!socket) return;
      if (data === null) this.drop(key);
      else this.pool.host.message(socket, data);
    });
    ws.addEventListener("close", () => this.end());
    ws.addEventListener("error", () => this.end());
  }
  end() {
    if (this.pool.homes.get(this.index) !== this) return;
    this.pool.homes.delete(this.index);
    this.pending = null;
    if (this.link?.readyState === 1) this.link.close(1000);
    for (const socket of this.clients.values()) {
      socket.readyState = 3;
      this.pool.host.room.lost(socket);
    }
    this.clients.clear();
  }
  drop(key, code, reason) {
    const socket = this.clients.get(key);
    if (!socket) return;
    this.clients.delete(key);
    socket.readyState = 3;
    if (code && this.link?.readyState === 1) {
      try { this.link.send(JSON.stringify([[key], null, code, reason])); }
      catch { this.end(); }
    }
    // The roster may already be closing this seat as part of a broadcast.
    queueMicrotask(() => {
      this.pool.host.room.leave(socket);
      if (!this.clients.size) this.end();
    });
  }
  send(key, data) {
    if (!this.clients.has(key)) return;
    if (this.pending?.data !== data) {
      this.flush();
      if (!this.clients.has(key)) return;
      this.pending = { keys: [], data };
      queueMicrotask(() => this.flush());
    }
    this.pending.keys.push(key);
  }
  flush() {
    const p = this.pending;
    if (!p) return;
    this.pending = null;
    if (this.link.readyState !== 1 || this.link.bufferedAmount > 1048576) return this.end();
    try { this.link.send(JSON.stringify([p.keys, p.data])); }
    catch { this.end(); }
  }
  async open(accept) {
    let used = 0, slot = 0;
    for (const k of this.clients.keys()) used |= 1 << (k % homeSize);
    while (used & (1 << slot)) slot++;
    if (slot >= homeSize) return denied(429);
    const key = ++this.next * homeSize + slot;
    if (key > 0xffffffff) return denied(503);
    const socket = { readyState: 1, send: data => this.send(key, data),
      close: (code, reason) => this.drop(key, code, reason) };
    // Reserve synchronously so concurrent upgrades count against this home.
    this.clients.set(key, socket);
    let joined = false;
    try {
      await this.ready;
      if (!this.clients.has(key)) return denied(503);
      const response = await this.request("join", key);
      if (!response.webSocket || !this.clients.has(key)) return denied(503);
      const accepted = accept(socket, response);
      joined = accepted.status === 101;
      return accepted;
    } finally {
      if (!joined) this.drop(key, 4012, "Visit unavailable");
    }
  }
}

export class LandHomes {
  homes = new Map();
  constructor(host, env) {
    this.host = host;
    this.env = env;
    this.scale = landScale(env);
    this.views = new LandViews(this.scale.seats);
  }
  open(accept) {
    const pool = Array.from({ length: this.scale.count }, (_, i) =>
      ({ owner: i+1, seats: this.homes.get(i+1)?.clients.size || 0 }));
    const n = this.scale.place(pool, {});
    if (!n) return denied(429);
    if (!this.homes.has(n)) this.homes.set(n, new Home(this, n));
    return this.homes.get(n).open(accept);
  }
  status() {
    const owners = new Set();
    for (const seat of this.host.room.seats.values()) owners.add(seat.motion.owner);
    return { homes: this.homes.size, owners: owners.size, maximum: this.scale.count };
  }
}
