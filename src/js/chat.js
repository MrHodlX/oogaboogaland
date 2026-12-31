// The Commons, a shared conversation for signed-in players. The room names each speaker and holds
// the last CHAT_KEEP lines in its memory alone, not persisted to the database: a reload fetches the room history, and a
// room that slept forgets it; an open page keeps what it saw until reload or explicit logout.
// The conversation (the log, its drawing and following, the composer, sending, its receipt and retry) is
// commons-log.js's, shared with Ooga Chat's Commons; this file is the island's glue: the room's socket and its words,
// the unread count and the sheet. Escape leaves the input with the sheet open. Keys typed in the
// sheet never reach a scene (controls.js, director.js). On a phone the sheet rises above the keyboard while the input
// has focus.
// Unread lines (#430): a line from someone else that this page had not had, heard while the visitor is not in the
// panel, counts in Menu and the bell until they open the panel or bell (`sheet.watchViews`). The first lines the room hands over on arrival
// do not count; on a rejoin (a reconnect, a tab back from the background), only lines newer than any this page had.
// While the panel shows Private or Room, the island's lines are out of sight and still count.
// On a phone the title's full-screen button turns the whole screen over to the conversation (sheet `data-chat-full`). It
// lets go when the panel leaves the screen, the scene changes (the director's `body[data-active-scene]`) or the screen
// stops being a phone's.
// Exports account (fed `BL.net.state`), heard (fed the room's lines) and stats.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const net = BL.net;
  const { CHAT_KEEP } = net;
  const ROOM_WORDS = { off: "Not connected.", connecting: "Joining the island…", paused: "Paused while the tab was hidden.", replaced: "Open in another tab.", full: "The island is full. You'll join as soon as there's room.", revoked: "Your account access was revoked. Sign in again if access is restored." };
  const $ = (id) => document.getElementById(id);
  const sheet = $("sheet"), panel = $("chat-panel"), log = $("chat-log");
  const input = $("chat-input"), roomChip = $("chat-room");
  const viewport = window.visualViewport, fine = window.matchMedia("(pointer: fine)");
  const fullButton = $("chat-full");
  const phone = window.matchMedia("(pointer: coarse) and (max-width: 720px), (pointer: coarse) and (max-height: 500px)");
  let showing = false, logoutEpoch = 0, unread = 0, full = false;
  const setUnread = (count) => { unread = count; BL.sheet.setBadge("chat", count); };
  // The conversation itself, the log and the composer, is commons-log.js's, shared with Ooga Chat; this page's socket
  // carries the lines.
  const paintFace = (face) => {
    const url = BL.cloudPanel.faceUrl(face.dataset.handle);
    if (!url) return face.replaceChildren(BL.nativeIcons.svg("roster"));
    const img = document.createElement("img");
    img.alt = "";
    img.src = url;
    face.replaceChildren(img);
  };
  log.addEventListener("click", (event) => {
    const author = event.target.closest(".oc-author-profile");
    if (author?.dataset.handle) BL.profileOpen(author.dataset.handle, { commons: true });
  });
  const conversation = BL.commonsLog.create({ log, form: $("chat-form"), input, left: $("chat-left"), send: $("chat-send"),
    status: $("chat-status"), statusText: $("chat-status-text"), announcement: $("chat-announcement") },
  { keep: CHAT_KEEP, send: (text, clientId) => net.sendChat(text, clientId), unicode: () => net.state.chatUnicode,
    decorate: (row, line) => BL.commonsLog.decorate(row, line, null, paintFace),
    escape: () => (full ? fullButton : $("rail-menu")).focus({ preventScroll: true }) });

  // The emoji button between the input and Send opens the reaction picker (reaction-bar.js `insert`) to put an emoji in
  // the draft at the caret, as typing it would; it works while the input does.
  const emojiButton = $("chat-emoji");
  const syncEmoji = () => {
    emojiButton.disabled = input.disabled;
    if (input.disabled && emojiButton.getAttribute("aria-expanded") === "true") BL.reactions.close();
  };
  new MutationObserver(syncEmoji).observe(input, { attributes: true, attributeFilter: ["disabled"] });
  syncEmoji();
  const putEmoji = (emoji) => {
    if (input.disabled) return;
    const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start;
    if (input.value.length - (end - start) + emoji.length > input.maxLength) { input.focus({ preventScroll: true }); return; }
    input.setRangeText(emoji, start, end, "end");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus({ preventScroll: true });
  };
  emojiButton.addEventListener("click", () => {
    if (emojiButton.getAttribute("aria-expanded") === "true") BL.reactions.close(true);
    else BL.reactions.insert(putEmoji, input, emojiButton);
  });

  // From the room: one new line, or (joined) everything it holds on a join. The panel's private view (private-chat.js)
  // hides the island's lines, so they still count there.
  const heard = (list, joined, receipt) => {
    const fresh = conversation.heard(list, joined, receipt);
    if (fresh && (!BL.sheet.attending(panel) || panel.dataset.view)) setUnread(unread + fresh);
  };

  // The phone's full-screen chat: the drawer that holds the panel covers the screen, with no tabs, sticks or scene
  // controls left over it (style.css), until the button, the panel's × or a scene change gives the screen back.
  let fullSheet = null;
  const setFull = (on) => {
    on = !!on && phone.matches && showing;
    if (on === full) return;
    full = on;
    if (fullSheet) delete fullSheet.dataset.chatFull;
    fullSheet = on ? panel.closest(".sheet") : null;
    if (fullSheet) fullSheet.dataset.chatFull = "true";
    const label = on ? "Exit full screen" : "Chat full screen";
    fullButton.setAttribute("aria-pressed", String(on));
    fullButton.setAttribute("aria-label", label); fullButton.title = label;
    if (viewport && keyboardSheet) fit();
  };
  const updateShowing = () => {
    showing = BL.sheet.visible(panel);
    conversation.show(showing && !panel.dataset.view);
    if (!showing) {
      if (emojiButton.getAttribute("aria-expanded") === "true") BL.reactions.close(false);
      setFull(false);
    }
  };
  const watch = new MutationObserver(updateShowing);
  watch.observe(panel, { attributes: true, attributeFilter: ["hidden", "data-view"] });
  watch.observe(sheet, { attributes: true, attributeFilter: ["data-open", "hidden"] });

  const account = ({ me: player, room, online = 0, logoutEpoch: epoch = logoutEpoch }) => {
    if (epoch !== logoutEpoch) {
      logoutEpoch = epoch;
      conversation.clear();
      // The Commons' lines in the page's message list go too (hud.js `clearChat`).
      if (BL.hud && BL.hud.clearChat) BL.hud.clearChat();
      setUnread(0);
      conversation.announce("Signed out. Local chat and draft cleared.");
    }
    const live = !!player && room === "live";
    const chip = live ? `${BL.cloudPanel ? BL.cloudPanel.online({ online, room }) : online} online` : "Offline";
    if (roomChip.textContent !== chip) {
      roomChip.textContent = chip;
    }
    roomChip.dataset.tone = live ? "live" : "idle";
    roomChip.disabled = !live;
    conversation.setLive({ live, me: player ? player.login : "", words: room === "revoked" ? ROOM_WORDS.revoked
      : !player ? (logoutEpoch ? "Signed out. Local chat and draft cleared. Sign in to chat." : "Sign in to chat with everyone on the island.")
      : room === "paused" && net.state.pauseReason === "idle" ? "Paused while idle." : ROOM_WORDS[room] || "" });
    if (live) input.placeholder = "Say something to everyone";
  };

  // Acknowledging notices in the bell must leave focus there. On a phone, wait for a tap on the composer.
  panel.addEventListener("sheetview", (e) => {
    if (!e.detail?.opened) return;
    updateShowing();
    if (showing && conversation.stats.live && fine.matches) {
      const field = panel.dataset.view === "room" ? $("bedroom-input") : panel.dataset.view === "private" ? $("pm-input") : input;
      field.focus({ preventScroll: true });
    }
  });
  roomChip.addEventListener("click", () => {
    setFull(false);
    BL.sheet.selectTab("players", true);
    $("players-list").focus({ preventScroll: true });
  });
  fullButton.addEventListener("click", () => { setFull(!full); fullButton.blur(); });
  phone.addEventListener("change", () => { if (!phone.matches) setFull(false); });
  // The sheet outlives a scene with its panel still up, so a new scene would arrive under the full-screen chat.
  new MutationObserver(() => setFull(false)).observe(document.body, { attributes: true, attributeFilter: ["data-active-scene"] });
  // The phone's keyboard covers the drawer's foot: lift the sheet by what it hides while the input has focus.
  let keyboardSheet = null;
  const clearFit = () => {
    if (!keyboardSheet) return;
    keyboardSheet.style.removeProperty("--chat-keyboard");
    keyboardSheet.style.removeProperty("--chat-viewport");
    keyboardSheet.style.removeProperty("--chat-offset");
    delete keyboardSheet.dataset.keyboard;
    keyboardSheet = null;
  };
  const fit = () => {
    const field = document.activeElement;
    const owner = field.closest(".sheet");
    if (keyboardSheet !== owner) { clearFit(); keyboardSheet = owner; }
    if (!owner) return;
    const keyboard = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
    owner.style.setProperty("--chat-keyboard", `${keyboard}px`);
    if (keyboard > 0) owner.dataset.keyboard = "true";
    else delete owner.dataset.keyboard;
    owner.style.setProperty("--chat-viewport", `${Math.floor(viewport.height)}px`);
    // The full-screen chat stands in the visible part of the page, which a phone may scroll under its keyboard.
    owner.style.setProperty("--chat-offset", `${Math.max(0, Math.round(viewport.offsetTop))}px`);
    // A short landscape viewport scrolls the panel rather than hiding the focused editor.
    field.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  const fitInput = (field) => {
    field.addEventListener("focus", () => {
      if (!viewport) return;
      fit();
      viewport.addEventListener("resize", fit);
      viewport.addEventListener("scroll", fit);
    });
    field.addEventListener("blur", () => {
      if (!viewport) return;
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
      clearFit();
    });
  };
  fitInput(input);
  document.addEventListener("sheetchange", () => {
    updateShowing();
    if (viewport && keyboardSheet) fit();
  });

  BL.sheet.watchViews(panel, () => { if (unread && !panel.dataset.view) setUnread(0); });
  // Turning back from another conversation to the island's lines, with the panel up, is looking at them.
  new MutationObserver(() => { if (unread && !panel.dataset.view && BL.sheet.visible(panel)) setUnread(0); })
    .observe(panel, { attributes: true, attributeFilter: ["data-view"] });
  net.subscribe(account);
  net.subscribeChat(heard);
  // Each line said while this page is in the room also shows in the page's message list (hud.js `chat`), the
  // Commons keeping it as ever; the lines held for a join are not shown there again.
  // Another player's lines in a colour of their own, from their login (never white or black); the visitor's own white.
  const colorOf = (login) => {
    let h = 2166136261;
    for (let i = 0; i < login.length; i++) { h ^= login.charCodeAt(i); h = Math.imul(h, 16777619); }
    return `hsla(${(h >>> 0) % 360}, 85%, 70%, 0.92)`;
  };
  net.subscribeChat((list, joined, receipt) => {
    if (joined || receipt || !list || !BL.hud || !BL.hud.chat) return;
    const me = net.state.me && net.state.me.login;
    for (const line of list) BL.hud.chat(line.name || line.login, line.text, line.login && line.login !== me ? colorOf(String(line.login)) : "");
  });
  BL.chat = { account, heard, setFull, paintFace, refreshFaces: key => BL.commonsLog.repaint(log, paintFace, key), fitInput, get full() { return full; }, get stats() { return { ...conversation.stats, unread, full }; } };
})();
