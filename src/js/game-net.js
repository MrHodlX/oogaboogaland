// A page's socket to one instance of a server-hosted game (worker/src/game-host.js, `/game/<kind>/<venue>`), opened by
// a game's own code while its player needs it (ghost-entry.js, in the ghost arena or its hallway), only signed in and
// offered the kind (`offers`: /api/me's `games`, net.js `state.games`). `open` returns its link: it reconnects with
// net.js's backoff, lets go of the instance once net.js finds the tab idle, shown or hidden (not while `keep()` is
// true, a player in a live game, asked again each minute) and comes back when it is looked at or touched again, keeps its own clock
// from the server's stamps (the fastest trip's, as net.js does; `serverNow`, good once `synced`), hands each state
// message to `state`, each message another page's sent on (game-host.js's relay, `{ t: "r", id, m }`, or several as
// `{ t: "rs", a: [[id, m], ...] }`, which a page with a `relay` asks for by `?many=1`) to `relay`, and
// each motion frame (game-wire.js) to `motion`, read into one frame it keeps, and sends JSON
// text (`send`, false while not open). A kick (`replaced` by a newer tab, the instance `full`) stops it for good and
// says why (`refused`). `close` lets it go, as the page being left does, so the server hears of it at once.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};

  const BACKOFF_MS = 500, BACKOFF_MAX_MS = 15000, PING_MS = 10000, KEPT_MS = 60000;
  // Every open link closes as the page is left. The browser may keep the page, its sockets open with it, and its player would
  // seem to be at the table still. Listened for as this file loads, ahead of director.js, so the scene closing after it
  // stands nobody up: a table keeps the chair of a player who reloads (worker/src/games/blackjack.js `held`). A kept page
  // shown again comes back as after any lost socket.
  const leaving = new Set();
  window.addEventListener("pagehide", () => { for (const go of leaving) go(); });
  /** Whether this page may follow a game of `kind` on the server: signed in, and the Worker offers it. */
  const offers = (kind) => !!BL.net && !!BL.net.state.me && BL.net.state.games.includes(kind);
  const open = (kind, venue, { state: onState = null, motion: onMotion = null, keep = null, rail = false, relay: onRelay = null } = {}) => {
    const W = BL.gameWire, frame = W.frame();
    // A reconnect belongs to the page that opened this link. A second tab
    // may already have a different version of the very same game.
    const version = BL.nativeGameVersions?.[kind];
    const query = rail ? "?rail=1" : onRelay ? "?many=1" : "";
    const suffix = version === undefined ? query : query + (query ? "&" : "?") + "gameVersion=" + encodeURIComponent(version);
    let ws = null, retry = 0, retryTimer = 0, pingTimer = 0, keptTimer = 0, stopped = false, offset = 0, synced = false;
    const link = {
      state: "connecting", refused: "", reloadMessage: "", id: 0, heardAt: 0,
      get buffered() { return ws ? ws.bufferedAmount : 0; },
      get synced() { return synced; },
      serverNow: () => Date.now() + offset,
      send: (msg) => {
        if (!ws || ws.readyState !== WebSocket.OPEN || link.state !== "live") return false;
        ws.send(JSON.stringify(msg));
        return true;
      },
      close: () => {
        leaving.delete(onLeave);
        stopped = true;
        clearTimeout(keptTimer);
        if (offIdle) offIdle();
        teardown("closed");
      }
    };
    // The server's clock as this page's plus `offset`: the largest sample is the fastest trip, the least delayed.
    const sample = (serverMs) => {
      const s = serverMs - Date.now();
      if (!synced || s > offset) offset = s;
      synced = true;
    };
    const teardown = (state) => {
      clearTimeout(retryTimer); clearInterval(pingTimer);
      retryTimer = pingTimer = 0;
      if (ws) {
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) ws.close(1000);
        ws = null;
      }
      link.state = state;
    };
    const schedule = () => {
      if (stopped || retryTimer) return;
      const wait = Math.min(BACKOFF_MAX_MS, BACKOFF_MS * 1.7 ** retry++) * (0.75 + Math.random() * 0.5);
      retryTimer = setTimeout(() => { retryTimer = 0; connect(); }, wait);
    };
    const relayed = (id, m) => { if (onRelay && Number.isSafeInteger(id) && m && typeof m === "object") onRelay(id, m); };
    const onMessage = (e) => {
      if (typeof e.data !== "string") {
        if (!W.decode(e.data, frame)) return;
        sample(frame.serverMs);
        link.heardAt = Date.now();
        if (onMotion) onMotion(frame);
        return;
      }
      let msg = null;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (!msg || typeof msg !== "object") return;
      if (Number.isFinite(msg.now)) sample(msg.now);
      if (msg.t === "welcome") {
        link.id = Number.isSafeInteger(msg.you) ? msg.you : 0;
        link.state = "live";
        retry = 0;
      } else if (msg.t === "state") {
        link.heardAt = Date.now();
        if (onState) onState(msg);
      } else if (msg.t === "r") {
        relayed(msg.id, msg.m);
      } else if (msg.t === "rs") {
        if (Array.isArray(msg.a)) for (const q of msg.a) if (Array.isArray(q)) relayed(q[0], q[1]);
      } else if (msg.t === "kick") {
        // Put out for sending too much: back in a while, as after any lost socket, which the server may refuse till then.
        if (msg.reason === "flood") { teardown("connecting"); schedule(); return; }
        link.refused = typeof msg.reason === "string" ? msg.reason : "closed";
        stopped = true;
        teardown("refused");
        // A closed venue, shutdown or replacement cannot be fixed with a reload.
        if (msg.reason === "closed" && msg.reload === true && (kind === "keep" || kind === "dsb-rescue")) {
          link.reloadMessage = kind === "keep" ? "Valhodl was updated" : "DSB Land was updated";
          BL.hud.offerReload(link.reloadMessage, true);
        }
      }
    };
    const connect = () => {
      if (stopped || ws) return;
      synced = false;
      link.state = "connecting";
      ws = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/game/${kind}/${venue}${suffix}`);
      ws.binaryType = "arraybuffer";
      ws.onopen = () => { pingTimer = setInterval(() => { if (ws && ws.readyState === WebSocket.OPEN) ws.send("ping"); }, PING_MS); };
      ws.onmessage = onMessage;
      ws.onclose = () => { teardown(stopped ? link.state : "connecting"); schedule(); };
      ws.onerror = () => {};
    };
    // A tab gone idle (net.js `subscribeIdle`) lets go, keep() permitting, and comes back at its next input or when it
    // is looked at again: an instance a page follows keeps ticking, billed, for as long as the page stays. One kept
    // is asked again each minute: a player sat out or done while nobody touches the page lets go then.
    const rest = () => {
      if (stopped) return;
      if (keep && keep()) keptTimer = setTimeout(rest, KEPT_MS);
      else teardown("paused");
    };
    const offIdle = BL.net && BL.net.subscribeIdle ? BL.net.subscribeIdle((on) => {
      clearTimeout(keptTimer);
      if (stopped) return;
      if (on) rest();
      else if (link.state === "paused" && !document.hidden) connect();
    }) : null;
    const onLeave = () => { if (ws) ws.close(1000); };
    leaving.add(onLeave);
    connect();
    return link;
  };

  BL.gameNet = { open, offers };
})();
