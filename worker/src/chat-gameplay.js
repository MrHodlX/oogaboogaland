// One island publisher per hosted chat. The browser never supplies a provider session or a remote track name.
// A pending seat counts toward admission until playback starts or negotiation expires. Voice has its own sessions.
import { stillEligible } from "./ooga-plus-voice.js";
import { sfuClient } from "./sfu.js";

const MAX = 25, PENDING = 30000, TRACKS = ["picture", "soundscape"];
const reply = (data = {}, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
const fail = (code, status = 409) => reply({ error: { code, retryable: status !== 403 } }, status);
const sdp = (value) => typeof value === "string" && value.startsWith("v=0");

export const createGameplay = (aud, sfu = sfuClient(aud.env, (...args) => aud.sfuMeasured(...args))) => {
  const peers = new Map(), storage = aud.ctx.storage;
  let source = null, phase = "paused", muted = false, starting = false;
  const full = () => peers.size > (aud.chat?.video?.viewers ?? MAX);
  const info = () => ({ phase, muted, full: full() });
  const watched = () => {
    if (phase === "live") for (const peer of peers.values())
      if (!peer.publisher && peer.state === "playing") return true;
    return false;
  };
  const save = () => peers.size ? storage.put("gameplay", { peers: [...peers], phase, muted }) : storage.delete("gameplay");
  const changed = () => {
    aud.background(save());
    if (aud.chat && !aud.roles.ended) aud.sendChatInfo();
  };
  const host = (c) => c && c.id === aud.roles.host && c.principal === "ob_" + c.id.slice(3);
  const allowed = async video => {
    if (!video) return aud.env.OOGA_PLUS_LIVE !== "1";
    const eligible = await stillEligible(aud.env, video, phase === "live");
    return aud.roles.host === "gh:" + video.id && !aud.roles.ended && aud.chat.video === video &&
      aud.chat.voice.stopAt > Date.now() && eligible;
  };
  const end = () => aud.stopEndsChat() ? aud.endVoice() : aud.endGameplay();
  const drain = (peer) => {
    if (peer.session) aud.background(aud.media.queueClose(peer.session, [], true).then(() => aud.scheduleAlarm()));
  };
  const stop = (next = "paused") => {
    for (const peer of peers.values()) drain(peer);
    source = null;
    peers.clear();
    phase = next;
    changed();
  };
  const drop = (key) => {
    const peer = peers.get(key);
    if (!peer) return;
    if (peer === source) return stop("reconnecting");
    drain(peer);
    peers.delete(key);
    changed();
  };
  const sweep = (now) => {
    if (source && !host(aud.model.conns.get(source.key))) return stop();
    for (const [key, peer] of peers) if (!aud.model.conns.has(key) || peer.until <= now) drop(key);
  };
  // A camera pause or reconnect keeps the same key. An on-air publisher from
  // before stream controls existed gets its first record on upgrade.
  const ensureStream = id => {
    if (aud.chat.stream) return false;
    aud.chat.stream = { host: id, key: crypto.randomUUID(), linked: aud.chat.pauseLinksFor !== id, paused: [] };
    aud.background(storage.put("chat", aud.chat));
    aud.tellYouId(id);
    return true;
  };
  const restore = async () => {
    const data = await storage.get("gameplay");
    if (!data && aud.chat?.zone !== "live") return;
    phase = data?.phase || "paused";
    muted = data?.muted || false;
    for (const [key, peer] of data?.peers || []) {
      peers.set(key, peer);
      if (peer.publisher) source = peer;
    }
    if (aud.chat?.zone === "live" && await allowed(aud.chat.video) === false) await end();
    else if (aud.chat?.zone !== "live" || !source) stop();
    else {
      sweep(Date.now());
      if (source?.state === "playing" && phase === "live" && ensureStream(aud.roles.host)) aud.reportMembers(true);
    }
  };
  const request = async (c, body) => {
    const { action, token } = body, key = c.connId;
    if (!aud.chat || !c.zone || aud.roles.ended || aud.roles.isRemoved(c.id)) return fail("unavailable", 403);
    if (action === "start") {
      if (!host(c)) return fail("host_required", 403);
      if (!sfu) return fail("gameplay_unavailable", 503);
      if (starting || aud.chat.zone !== "none") return fail("already_connected");
      starting = true;
      try {
        const error = await aud.beginGameplay(c, body.linkSpeakers !== false, body.streamReset);
        if (error?.allowance) return reply(error);
        if (!error) return reply();
        if (["host_required", "starter_required", "capability_required", "gameplay_required", "stream_exhausted"].includes(error)) return fail(error, 403);
        return fail(error, error === "unavailable" ? 503 : error === "rate_limited" ? 429 : 409);
      } finally { starting = false; }
    }
    if (aud.chat.zone !== "live") return fail("unavailable", 403);
    // The host can stop from either page. Only the publishing island socket controls the camera and audio.
    if (action === "stop") {
      if (c.id !== aud.roles.host) return fail("host_required", 403);
      await end();
      return reply();
    }
    const publishing = action === "publish";
    if (["publish", "mute", "pause", "retry"].includes(action)) {
      if (!host(c) || source && source.key !== key) return fail("host_required", 403);
      if (action === "pause" || action === "retry") {
        stop(action === "retry" ? "reconnecting" : "paused");
        return reply();
      }
      if (action === "mute") { muted = body.muted === true; changed(); return reply(); }
    }
    if (!sfu) return fail("gameplay_unavailable", 503);
    if (typeof token !== "string" || !/^[\w-]{8,64}$/.test(token)) return fail("malformed", 400);
    let peer = peers.get(key);
    const current = () => peers.get(key) === peer && aud.model.conns.get(key) === c && !aud.roles.ended;
    const admit = async () => {
      const video = aud.chat.video;
      const eligible = await allowed(video);
      if (!eligible) {
        // During a socket transfer refuse a new viewer without ending the live publisher.
        if (eligible === false && current() && aud.chat.video === video) await end();
        else if (current()) drop(key);
        return false;
      }
      return current() && (!peer.publisher || host(c));
    };
    try {
      if (publishing || action === "watch") {
        if (peer || publishing && source) return fail("already_connected");
        if (publishing) {
          if (!sdp(body.sdp) || !Array.isArray(body.mids) || body.mids.length !== 2 ||
            body.mids[0] === body.mids[1] || !body.mids.every((m) => typeof m === "string" && /^\d{1,6}$/.test(m))) return fail("malformed", 400);
        } else {
          if (!source || phase !== "live") return fail("not_live");
          if (body.playable !== true || body.mbps !== null && (!Number.isFinite(body.mbps) || body.mbps < 0.6)) return fail("connection_weak");
          if (full()) return fail("viewers_full");
        }
        // Reserve before the first await so two requests cannot both win the last place.
        peer = { key, publisher: publishing, token, until: Date.now() + PENDING, state: "opening" };
        peers.set(key, peer);
        if (publishing) { source = peer; phase = "connecting"; }
        changed();
        await aud.scheduleAlarm();
        const video = aud.chat.video;
        if (!await admit()) return fail("unavailable", 403);
        if (!current() || aud.chat.video !== video) {
          if (current()) drop(key);
          return fail("stale_epoch");
        }
        const { sessionId } = video ? await aud.env.STREAM_HOSTING.newSession(video.session, video.lease) : await sfu.newSession();
        if (typeof sessionId !== "string" || !sessionId) throw Error("session unavailable");
        peer.session = sessionId;
        if (!current()) { drain(peer); return fail("stale_epoch"); }
        await save();
        if (!current()) return fail("stale_epoch");
        const tracks = TRACKS.map((trackName, i) => publishing ? { location: "local", trackName, mid: body.mids[i] }
          : { location: "remote", trackName, sessionId: source.session });
        const result = await sfu.newTracks(sessionId, publishing ? { tracks, sessionDescription: { type: "offer", sdp: body.sdp } } : { tracks });
        if (!current()) { drain(peer); return fail("stale_epoch"); }
        if (result.tracks?.length !== 2 || result.tracks.some((t) => t.errorCode || typeof t.mid !== "string") ||
          !sdp(result.sessionDescription?.sdp)) throw Error("tracks unavailable");
        peer.state = publishing ? "connecting" : "answer";
        await save();
        if (!current()) return fail("stale_epoch");
        return reply({ sessionDescription: result.sessionDescription });
      }
      if (!peer || token !== peer.token) return fail("stale_epoch");
      if (action === "close") { drop(key); return reply(); }
      if (action === "answer" && peer.state === "answer" && sdp(body.sdp)) {
        peer.state = "answering";
        await sfu.renegotiate(peer.session, body.sdp);
        if (!current()) return fail("stale_epoch");
        peer.state = "connecting";
        await save();
        return reply();
      }
      if (action === "ready" && peer.state === "connecting") {
        if (peer === source && !await admit()) return fail("unavailable", 403);
        if (!current()) return fail("stale_epoch");
        if (peer.until <= Date.now()) { drop(key); return fail("stale_epoch"); }
        peer.until = Infinity;
        peer.state = "playing";
        if (peer === source) {
          phase = "live";
          ensureStream(c.id);
        } else if (aud.chat.video?.stopAt > Date.now() && !aud.chat.videoWatched) {
          // A viewer may leave before either sender settles. Remember only
          // that playback began, even across a pause, disconnect or wake.
          aud.chat.videoWatched = true;
          aud.background(storage.put("chat", aud.chat));
        }
        changed();
        return reply();
      }
      return fail("malformed", 400);
    } catch {
      if (peer && current()) drop(key);
      return fail("gameplay_unavailable", 503);
    }
  };
  const next = () => {
    let at = Infinity;
    for (const peer of peers.values()) at = Math.min(at, peer.until);
    return at;
  };
  return { info, watched, request, restore, stop, drop, sweep, next };
};
