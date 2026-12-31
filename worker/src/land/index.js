// Invited Breakwater visits. This Worker has no account database or sign-in
// credentials. The only public response is the reviewed, isolated game.
import { DurableObject } from "cloudflare:workers";
import { randomToken, sha256Hex } from "../crypto.js";
import { Roster } from "./room.js";
import { breakwaterRelease, partName, partSize } from "./release.js";

const deny = status => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
const open = env => env.OPEN === "1" && !!env.RELEASE && env.RELEASE === breakwaterRelease(env.ENVIRONMENT)?.release &&
  Number.isSafeInteger(Number(env.UNTIL)) && Date.now() < Number(env.UNTIL) * 1000;

// Pull one part at a time so a slow client never buffers the entire coast
// on the Worker. The release and its assets deploy as a single version.
function coast(env, profile, scenery) {
  const { origin } = profile, bytes = scenery ? profile.sceneryBytes : profile.bytes;
  const digest = scenery ? profile.scenery : profile.release;
  let offset = 0, reader, remaining, cancelled = false;
  return new ReadableStream({
    async pull(controller) {
      if (!open(env)) throw Error("Visit expired");
      for (;;) {
        if (!reader) {
          if (offset >= bytes) return controller.close();
          const part = await env.PACKAGE.fetch(origin + "/" + partName(offset, digest));
          if (cancelled) return part.body?.cancel();
          if (part.status !== 200) throw Error("Missing part");
          remaining = Math.min(partSize, bytes - offset);
          reader = part.body.getReader();
        }
        const { done, value } = await reader.read();
        if (cancelled) return;
        if (!done) {
          remaining -= value.byteLength;
          if (remaining < 0) throw Error("Invalid part");
          return controller.enqueue(value);
        }
        if (remaining !== 0) throw Error("Incomplete part");
        reader = null;
        offset += partSize;
      }
    },
    cancel() { cancelled = true; return reader?.cancel(); }
  });
}

// Only the OBL Worker has the private room binding. No public websocket route.
export class BreakwaterRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = new Roster();
  }
  async ready(release, until) {
    return open(this.env) && this.env.RELEASE === release && Number(this.env.UNTIL) === until;
  }
  async frame(release, until) {
    if (!await this.ready(release, until)) return null;
    const pass = randomToken(), hash = await sha256Hex(pass);
    const scenery = breakwaterRelease(this.env.ENVIRONMENT).scenery ? randomToken() : null;
    const assets = scenery && await sha256Hex(scenery);
    // At most two outstanding visits. Each grant buys one frame and,
    // for a split package, a separate chamber-only scenery response.
    return this.ctx.storage.transaction(async tx => {
      let state = await tx.get("window");
      if (state?.until !== until) state = { until, pending: [] };
      state.pending = state.pending.filter(p => p.expires > Date.now());
      if (state.pending.length >= 2) return null;
      state.pending.push({ hash, assets, release, expires: Date.now() + 30000 });
      await tx.put("window", state);
      await tx.setAlarm(Math.max(...state.pending.map(p => p.expires)));
      return scenery ? { pass, scenery } : pass;
    });
  }
  async alarm() {
    await this.ctx.storage.transaction(async tx => {
      const state = await tx.get("window");
      if (state && state.pending.every(p => p.expires <= Date.now())) await tx.delete("window");
    });
  }
  async consume(pass, scenery = false) {
    if (!open(this.env)) return false;
    const hash = await sha256Hex(pass);
    return this.ctx.storage.transaction(async tx => {
      const state = await tx.get("window");
      if (state?.until !== Number(this.env.UNTIL)) return false;
      const key = scenery ? "assets" : "hash";
      const index = state.pending.findIndex(p => p[key] === hash && p.release === this.env.RELEASE && p.expires > Date.now());
      if (index < 0) return false;
      const visit = state.pending[index];
      visit[key] = null;
      if (!visit.hash && !visit.assets) state.pending.splice(index, 1);
      if (state.pending.length) await tx.put("window", state);
      else await tx.delete("window");
      return true;
    });
  }
  async refresh(seat) {
    if (!open(this.env)) return null;
    try {
      return await this.env.LAND_SESSIONS.look(this.env.RELEASE, seat.owner, seat.session, seat.handle, seat.digest);
    } catch { return null; }
  }
  async fetch(request) {
    const h = request.headers;
    if (request.url !== "https://land-room.internal/join" || h.get("upgrade") !== "websocket" ||
        h.get("x-land-release") !== this.env.RELEASE) return deny(403);
    const who = { owner: Number(h.get("x-land-owner")), session: h.get("x-land-session"),
      handle: h.get("x-land-handle"), digest: h.get("x-land-digest") || null };
    who.look = await this.refresh(who);
    if (!who.look || !open(this.env)) return deny(403);
    // An invited visit deliberately ends on service restart. Re-entry
    // requires a fresh grant, and no player or pose is written to storage.
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const room = this.room;
    ws.addEventListener("message", event => {
      if (!open(this.env)) room.leave(ws, 4013);
      else room.message(ws, event.data, Date.now());
    });
    ws.addEventListener("close", () => room.leave(ws));
    ws.addEventListener("error", () => room.leave(ws, 1011));
    if (room.join(ws, who, Date.now()) && !this.checking) this.schedule();
    return new Response(null, { status: 101, webSocket: client, headers: { "Sec-WebSocket-Protocol": "obl.land.v1" } });
  }
  schedule() {
    this.checking = true;
    setTimeout(async () => {
      const room = this.room;
      await Promise.all(Array.from(room.seats, async ([ws, seat]) => {
        const look = await this.refresh(seat);
        if (room.seats.get(ws) !== seat) return;
        if (!look || Date.now() - seat.seen >= 90000) return room.leave(ws, 4013);
        if (JSON.stringify(look) !== JSON.stringify(seat.look)) {
          seat.look = look;
          room.profilePeer(ws, seat);
        }
      }));
      this.checking = false;
      if (room.seats.size) this.schedule();
    }, 10000);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), profile = breakwaterRelease(env.ENVIRONMENT);
    const scenery = url.pathname.startsWith("/scenery/");
    const headers = request.headers;
    if (!open(env) || url.origin !== profile.origin || request.method !== "GET" || url.search ||
        headers.has("cookie") || headers.has("authorization") ||
        !/^\/(frame|scenery)\/[A-Za-z0-9_-]{43}$/.test(url.pathname)) return deny(404);
    if (scenery ? !profile.scenery || headers.get("origin") !== profile.parent || headers.get("sec-fetch-dest") !== "empty" :
        headers.get("sec-fetch-dest") !== "iframe") return deny(404);
    try {
      const pass = url.pathname.slice(url.pathname.lastIndexOf("/") + 1);
      if (!await env.ROOM.getByName("breakwater").consume(pass, scenery)) return deny(403);
      if (scenery) return new Response(coast(env, profile, true), { headers: {
        "Content-Type": "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
        "Access-Control-Allow-Origin": profile.parent, "Vary": "Origin"
      } });
      return new Response(coast(env, profile, false), { headers: {
        "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff", "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), fullscreen=()",
        "Content-Security-Policy": "sandbox allow-scripts allow-pointer-lock; frame-ancestors " + profile.parent + "; " + profile.policy
      } });
    } catch { return deny(503); }
  }
};
