// Ooga Chat's hosted chats (docs/ooga-chat-hosts.md), in a chunk of its own (`hosts`, ooga-chat-chunks.js), asked for
// once a signed-in account's service offers them: the island's shared views (chat-hosts.js, which the island's cloud tab
// draws with too) over the Ooga Chat tab (ooga-chat-views.js `chat`), with what only the app knows: its chats and
// voice (`ctx.chats`, `ctx.actions.joinVoice`), its hosts' current portraits (ooga-chat-portraits.js) and the
// `{ chats }` (null when it can't be read), and `startChat(ask, json, boot, body)` starts one, `{ chat }` or the
// refusal's `{ code, retryable, retryAfter }` (none when there is no answer), and `chatPreview(ask, json, boot, id)` a
// chat's preview, each through that adapter's bounded `ask`.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const style = BL.oogaChatScripts && BL.oogaChatScripts["hosts.css"];
  if (style && typeof document !== "undefined" && !document.querySelector(`link[href="${style}"]`)) {
    const link = document.createElement("link");
    Object.assign(link, { rel: "stylesheet", href: style });
    document.head.append(link);
  }
  const faces = new Map();
  const faceOf = (character) => {
    if (faces.has(character)) return faces.get(character);
    const canvas = BL.oogaChatPortraits.canvas(character.toLowerCase());
    if (!canvas) return "";
    const url = canvas.toDataURL("image/png");
    faces.set(character, url);
    return url;
  };
  const create = (ctx, { node, head, space }) => {
    const c = ctx.chats, chats = { media: (id) => c.call("media", id), list: () => c.call("chats"), start: (body) => c.call("startChat", body), preview: (id) => c.call("chatPreview", id),
      island: ctx.island, fixture: !!ctx.demo, open: c.open, leave: c.leave, request: c.request, hear: c.hear };
    let last = null;
    // Keep the new chat setup in the fragment until the island confirms it (cloud-panel.js).
    const openIsland = (title, linked, openMic) => {
      const island = ctx.island();
      if (!island) return "The island can't be reached from here.";
      const setup = new URLSearchParams({ title, links: linked ? "add" : "pause", open: openMic ? "1" : "0" });
      location.assign(new URL("/?goLive=1#" + setup, island));
      return "";
    };
    const view = BL.chatHosts.create({ node, head, space, chats, joinVoice: () => ctx.actions.joinVoice(), mute: () => ctx.actions.mute(), faceOf, openIsland,
      rowFace: p => BL.oogaChatPortraits.participantImage(p) || p.face || (p.character ? faceOf(p.character) : "") });
    // Playing along on the island: beside Share in the room's bar, its words folding to an icon on a narrow screen.
    const toIsland = node.querySelector(".hc-open-island"), words = document.createElement("span");
    words.textContent = toIsland.title = toIsland.textContent;
    toIsland.replaceChildren(BL.oogaChatMenu.icon("island"), words);
    head.querySelector(".hc-share").before(toIsland);
    // One live toolbar, even while the Messages tab replaces the stage. Mark its original
    // position so a resize can restore it without re-creating listeners or reaction state.
    const footer = space.parts.footRow, home = document.createComment("Stage controls");
    footer.after(home);
    ctx.actions.messageControls = (before, after) => {
      if (before && footer.parentNode !== after.parentNode) after.after(footer);
      else if (!before && footer.parentNode !== node) home.before(footer);
      view.invitationsBefore(before || footer);
    };
    // Every Sign out asks a chat's host first (chat-hosts.js `signOutFrom`).
    ctx.actions.signOutFrom = (at, go) => view.signOutFrom(at, go);
    // A shared chat's address (ooga-chat-app.js keeps its id in this tab): once signed in and in no chat, that chat's
    // preview opens from the live list, where the visitor chooses to join; one no longer listed is let go. Kept an hour.
    const OPEN_KEY = "ooga-chat-open", OPEN_MS = 60 * 60 * 1000;
    let opening = false;
    const openShared = (state) => {
      if (opening || state.mode !== "live" || !state.session || state.room) return;
      let kept = null;
      try { kept = JSON.parse(sessionStorage.getItem(OPEN_KEY) || "null"); sessionStorage.removeItem(OPEN_KEY); } catch { return; }
      if (!kept || typeof kept.id !== "string" || !(Date.now() - kept.at < OPEN_MS)) return;
      opening = true;
      chats.list().then(({ chats: raw }) => {
        const entry = (BL.chatHosts.parseList(raw) || []).find((e) => e.id === kept.id);
        if (entry && last && !last.room) view.preview(entry);
      }, () => {}).finally(() => { opening = false; });
    };
    const update = (state) => {
      last = state;
      openShared(state);
      view.update(state);
    };
    const off = BL.oogaChatPortraits.onChange(() => { faces.clear(); view.redraw(); });
    return { update, dispose() { last = null; off(); ctx.actions.messageControls(null); delete ctx.actions.messageControls; home.remove(); delete ctx.actions.signOutFrom; view.dispose(); } };
  };
  const call = (ask, json, boot, init, query = "") => ask(boot.paths.chats + query, { ...init, headers: { "content-type": "application/json", accept: "application/json" } }, undefined, json)
    .then(({ response, data }) => response.ok ? data : data?.error || {}, () => ({}));
  const chats = async (ask, json, boot) => { const data = await call(ask, json, boot); return { chats: Array.isArray(data?.chats) ? data.chats : null }; };
  const startChat = async (ask, json, boot, body) => { const data = await call(ask, json, boot, { method: "POST", body: JSON.stringify(body) }); return data?.chat?.id ? { chat: data.chat } : data; };
  // A chat's preview: `{ chat, stage, listeners, requests }`, or `{ code }` (`ended` once it is gone), `{}` unanswered.
  const chatPreview = (ask, json, boot, id) => call(ask, json, boot, {}, `?chat=${encodeURIComponent(id)}`);
  BL.oogaChatHosts = { create, chats, startChat, chatPreview };
})();
