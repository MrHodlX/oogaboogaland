// Hosted chats' views (docs/ooga-chat-hosts.md), Ooga Chat's and the island's alike, so the two apps never drift:
// Ooga Chat's Ooga Chat tab (ooga-chat-hosts.js, in its deferred `hosts` chunk) and the island's cloud tab
// (cloud-panel.js) each hand `create` their panel and what only they know. Reads nothing at load but window.BL.
// `create({ node, head, space, chats, joinVoice, faceOf, startZone, toast, shown, rowFace })`: `node` the
// panel, `head` its title, after which the chat's bar, notice line and list go; `space` the panel's roster
// (`parts.list`, `parts.footRow`, and the footer's `parts.foot.join`, `.mute` and `.actions`) and `setMenu(fn)`, the
// tiles' menu hook. Both pages supply `parts.participant(row, tile)` for the portrait, icons and personal volume.
// `chats` the page's `{ voice, list(), start(body), preview(id), open(entry), leave(), request(type,
// fields), hear(fn) }`; `joinVoice()` its Join voice, called inside Start speaking's press; `faceOf(character)` a
// portrait's address; `startZone()` the zone Start a chat chooses first; `toast(text)` the page's own announced toast,
// if it has one; `shown()` whether the panel can be seen now; `rowFace(row)` a preview tile's portrait;
// `pageVoice`, true where the page has a voice
// of its own outside a chat (the island's), whose Unmute and Join voice the page paints in the footer until a chat is
// chosen (cloud-panel.js); `mute()` the page's own mute toggle for the chat's microphone. `update(state)` takes the page's state in Ooga Chat's
// shape: `session.identity` (`provider`, `display`, `login`, `participant`), `room` (the chat chosen, with its
// `you`), `voice` (`role`, `busy`, `elsewhere`), `device.online` and `audience.list` (the chat's rows in order);
// `preview(entry, from)` opens a chat's preview from elsewhere on the page (an entry as `parseList` gives it). It adds:
// - the Chats list (shown while signed in and no chat is chosen; signing out also closes a preview or Start a chat and
//   forgets the chats read): the live chats as the server orders them, busiest first, a list of
//   buttons, each its title, zone, host and counts; read when shown and every LIST_MS at most while it stays shown and
//   the page is visible (no timer otherwise). A chat pressed opens its preview, a modal pop-up: its title, zone and an
//   Open stage tag, its stage as the chat's circles (`rowFace(row)` their portraits) to look at only, and how many listen
//   and wait, read as it opens and every PREVIEW_MS while it stays open; a chat gone closes it, saying so. Join as
//   listener (the amber one) or Ask to speak (Join as speaker on an open stage), which asks once the chat's snapshot is here: on an open stage the
//   invite that answers it goes straight on to Join voice (the visitor's own press), the invite card showing only if that
//   could not start; Start a chat for a GitHub account, one dialog (`startDialog`): a title
//   prefilled "<name>'s chat", two chat modes, Voice Only first (`startZone()` chosen first), Open mic, Start chat and Cancel, with
//   the server's refusal in words; from inside a chat (`browsing`), that chat leads the list in purple, "You're in this
//   chat · <role>", and brings it back, and another chat's preview says what joining does there by the visitor's role
//   (a host makes a co-host host or ends it first, `hostGo`) and leaves it as it joins (`moveTo`), Stay changing nothing;
// - in a chat: Back to chats (to the list, the chat playing on: `browse`) and its title; for a host or co-host the Requests button, in the panel's title right of the
//   zone tag, and its pop-up: the queue, then who was removed with Allow back (`allow`, the server's `removed` list); the footer's
//   Ask to speak, Cancel request or Speak now. Speakers can switch to Listen only. Hosts stay on stage until
//   they end the chat or hand it over. The Requests button has no badge while none wait, an Open stage tag beside the title and one host switch
//   shared by Room settings and Requests (`open`);
//   the invite card, focused unless editing or in another dialog, Start speaking being Join voice inside its press; the co-host offer card
//   (Accept, then Join voice off stage; Not now), again when a co-host left the stage; and a tile's menu, opened by
//   a press on its portrait or Enter or Space on the focused tile, offering what the viewer's rank allows over that
//   participant (`actionsFor`);
// - one polite live region (`.hc-chat-notice`, or the page's toast) for every notice and refused request, in words
//   (`noticeText`), a burst of requests joined into one line at most every ASKED_MS, nothing said twice.
// Pop-ups (a tile's menu, the queue, a confirmation) are one wood-framed box, a sheet at the screen's foot under 400px;
// the look is chat-hosts.css. The pure parts (`parseList`, `actionsFor`, `noticeText`, `joinNames`) need no document.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  // A small builder (tag, class, then text or nodes), a button, and writes made only on a change, as the panels do.
  const make = (tag, className, ...children) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    for (const child of children) el.append(child);
    return el;
  };
  const button = (className, text) => { const el = make("button", className, text); el.type = "button"; return el; };
  // A line icon on a 24-unit grid, drawn in the button's own colour (chat-hosts.css sizes and strokes it).
  const icon = (d) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    el.setAttribute("viewBox", "0 0 24 24");
    el.setAttribute("aria-hidden", "true");
    path.setAttribute("d", d);
    el.append(path);
    return el;
  };
  const set = (el, key, value) => { if (el[key] !== value) el[key] = value; };
  const attr = (el, key, value) => { if (el.getAttribute(key) !== value) el.setAttribute(key, value); };
  // Text a person chose, without control or direction-override characters, bounded (ooga-chat-config.js `clean`).
  const clean = (text, max) => typeof text === "string" ? text.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, max) : "";
  const ZONES = ["none", "live"];
  const ZONE_NAMES = { none: "Voice Only", live: "Go Live" };
  const STAGING_CHAT = "https://ooga-chat-staging.wickedsmartbitcoin.workers.dev";
  const shareUrl = (id, origin = window.location.origin) => {
    const staging = origin === STAGING_CHAT || origin === "https://oogaboogaland-staging.wickedsmartbitcoin.workers.dev";
    return (staging ? STAGING_CHAT : "https://ooga.chat") + "/" + id;
  };
  const rosterZone = () => "main";
  // Both directories use the full mode names. The island keeps compact tags in the preview and room bar.
  const ZONE_TAGS = { none: "Voice", live: "Live" };
  const OC_MODES = { none: ZONE_NAMES.none, live: "OBL Live Stream" };
  const tagged = (el, zone, labels = ZONE_TAGS) => {
    set(el, "textContent", labels[zone] || "");
    set(el, "title", labels === OC_MODES && zone === "live" ? "Live gameplay from Ooga Booga Land" : ZONE_NAMES[zone] || "");
    return el;
  };
  const LIST_MS = 10000, PREVIEW_MS = 5000, ASKED_MS = 5000, SHOWN_MS = 6000, TITLE_MAX = 60;
  const LEVEL = { host: 2, cohost: 1 };
  // Co-hosts and open co-host offers share these slots (docs/ooga-chat-hosts.md, Roles).
  const COHOST_SLOTS = 3, SLOTS_FULL = "All 3 co-host slots are taken";
  const count = (n) => Number.isSafeInteger(n) && n >= 0 ? n : 0;
  // One list entry as the server sends it (worker/src/chat-directory.js `list`), or null.
  const parseEntry = (raw) => {
    // Cached directory rows from before the migration can still open their original chat for voice.
    const host = raw?.host;
    const zone = raw?.zone === "main" || raw?.zone === "dsb" ? "none" : raw?.zone;
    if (!raw || typeof raw.id !== "string" || !/^[\w-]{16}$/.test(raw.id) || !ZONES.includes(zone)) return null;
    if (!host || typeof host.login !== "string" || !/^[\w.-]{1,39}$/.test(host.login)) return null;
    return { id: raw.id, title: clean(raw.title, TITLE_MAX) || "Untitled chat", zone, startedAt: count(raw.startedAt),
      host: { login: host.login, display: clean(host.display, 50) || host.login, character: typeof host.character === "string" && /^[\w.-]{1,64}$/.test(host.character) ? host.character : null },
      speakers: count(raw.speakers), listeners: count(raw.listeners), open: raw.open === true };
  };
  // A chat's preview (`{ chat, stage, listeners, requests }`): its stage as roster rows (ooga-chat-roster.js) in the
  // chat's order, how many listen and wait, and whether its stage is open; null when it isn't one.
  const parsePreview = (raw) => {
    if (!raw || typeof raw !== "object" || !raw.chat || typeof raw.chat !== "object" || !Array.isArray(raw.stage)) return null;
    const rows = raw.stage.slice(0, 64).map((r) => BL.oogaChatRoster.parseParticipant(r)).filter(Boolean);
    const game = raw.chat.gameplay;
    return { open: raw.chat.open === true, stage: order(rows), listeners: count(raw.listeners), requests: count(raw.requests),
      zone: raw.chat.zone, full: game?.full === true, paused: game?.phase === "paused", reconnecting: game?.phase === "reconnecting" || game?.phase === "connecting" };
  };
  const parseList = (raw) => Array.isArray(raw) ? raw.slice(0, Math.max(50, BL.chatPolicy.CHATS_KEPT)).map(parseEntry).filter(Boolean) : null;
  // What the viewer (`{ id, rank, slots }`, `slots` the co-hosts and open offers the chat holds) may do to a participant
  // row: only over someone they outrank, never themselves. The host offers co-hosting (an item `disabled` with its
  // `reason` while every slot is held), withdraws an offer, or makes a co-host a plain speaker (a plain listener if off stage).
  const canModerate = (rank, id, row) => !!row && row.id !== id && (LEVEL[rank] || 0) > (LEVEL[row.rank] || 0);
  // Personal volume stays available even when the host switches off throws.
  const hasControls = (row, me, enabled) => row.id !== me &&
    (row.role === "speaker" || (enabled && BL.chatThrowPolicy.eligible(row)));
  // A Room chat byline follows the live roster, even for messages sent before a role or settings change.
  const authorMenus = (menus, rank, enabled, me, people) => {
    menus.clear();
    if (rank === null) return;
    for (const row of people) {
      if (canModerate(rank, me, row)) menus.set(row.id, "Manage");
      else if (hasControls(row, me, enabled)) menus.set(row.id, "Actions for");
    }
  };
  const actionsFor = (viewer, row) => {
    const out = [];
    if (!canModerate(viewer.rank, viewer.id, row)) return out;
    const speaker = row.role === "speaker";
    // Someone who asked is answered, as the Requests list answers them; anyone else is invited.
    if (!speaker && row.request === "asked") out.push({ type: "answer", approve: true, label: "Approve request to speak" }, { type: "answer", approve: false, label: "Decline request" });
    else if (!speaker && row.request !== "invited" && row.request !== "cohost") out.push({ type: "invite", label: "Invite to speak" });
    if (speaker && !row.muted) out.push({ type: "mute", label: "Mute" });
    if (speaker) out.push({ type: "demote", label: "Move to listener" });
    if (viewer.rank === "host") {
      if (row.rank === "cohost") out.push({ type: "cohost", on: false, label: "Remove co-host privileges" }, { type: "handover", label: "Make host" });
      else if (row.request === "cohost") out.push({ type: "cohost", on: false, label: "Withdraw co-host invitation" });
      else out.push({ type: "cohost", on: true, label: "Make co-host", ...(viewer.slots >= COHOST_SLOTS ? { disabled: true, reason: SLOTS_FULL } : {}) });
    }
    out.push({ type: "remove", label: "Remove from chat", confirm: `Remove ${row.display} from this chat? A host or co-host will need to let them back in.` });
    return out;
  };
  // The server's list of who its hosts removed, `{ id, at, login, display }` each, earliest first; anything else dropped.
  const parseRemoved = (raw) => Array.isArray(raw) ? raw.slice(0, 500).filter((r) => r && typeof r.id === "string" && /^(gh|x):[1-9][0-9]{0,19}$/.test(r.id)
    && typeof r.login === "string" && /^[\w.-]{1,39}$/.test(r.login)).map((r) => ({ id: r.id, at: count(r.at), login: r.login, display: clean(r.display, 50) || r.login })) : [];
  // A chat's order (docs/ooga-chat-hosts.md), which the roster asks for (ooga-chat-roster.js `list`): the host, then
  // co-hosts by how long they have been one (`rankSince`), speakers by how long they have been on the stage (`since`),
  // listeners with an open request by how long it has waited (`askedAt`; an invite keeps its request's place), an invited
  // listener with no request's time, then the other listeners by how long they have been here (`since`); ties by name,
  // then id. Only a change to one of these moves a tile.
  const GROUP = (p) => p.rank === "host" ? 0 : p.rank === "cohost" ? 1 : p.role === "speaker" ? 2 : p.request && p.askedAt ? 3 : p.request === "invited" ? 4 : 5;
  const AT = [() => 0, (p) => p.rankSince, (p) => p.since, (p) => p.askedAt, (p) => p.since, (p) => p.since];
  const order = (participants) => [...participants].map((p) => [GROUP(p), p]).sort(([ga, a], [gb, b]) => ga - gb || AT[ga](a) - AT[ga](b)
    || (a.login.toLowerCase() < b.login.toLowerCase() ? -1 : a.login.toLowerCase() > b.login.toLowerCase() ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map(([, p]) => p);
  const joinNames = (names) => names.length === 1 ? `${names[0]} asked to speak` : `${names[0]} and ${names.length - 1} other${names.length > 2 ? "s" : ""} asked to speak`;
  // A notice in words, for whoever it concerns (`me` the visitor's id, `nameOf(id)` a participant's name); "" says nothing.
  const noticeText = (n, me, nameOf) => ({
    not_now: () => `${nameOf(n.id)} said not now`,
    declined: () => "Your request wasn't accepted",
    expired: () => "The invite to speak lapsed",
    muted: () => "A host muted you",
    demoted: () => "A host moved you to listening",
    cohost: () => n.id === me ? "You're a co-host now" : `${nameOf(n.id)} is co-host now`,
    cohost_declined: () => `${nameOf(n.id)} said not now to co-hosting`,
    cohost_retracted: () => "The host withdrew the co-host invitation",
    uncohost: () => "You're no longer a co-host",
    host: () => n.id === me ? "You're the host now" : `${nameOf(n.id)} is the host now`,
    removed: () => "A host removed you from this chat",
    island: () => "Your chat moved to Ooga Booga Land",
    ended: () => "The chat ended"
  })[n.kind]?.() || "";
  const REFUSED = { cooldown: (s) => `You can ask again in ${s || 60} s`, rate_limited: (s) => s ? `Wait ${s} s, then try again` : "Wait a moment, then try again",
    queue_full: () => "Too many people are asking. Try again soon.", cohosts_full: () => SLOTS_FULL, not_offered: () => "That invitation has gone", not_asked: () => "That request is gone",
    not_speaking: () => "They aren't speaking now", already_allowed: () => "You may speak already: Join voice", ended: () => "The chat ended",
    not_host: () => "Only a host can do that", not_allowed: () => "You can't do that here", not_removed: () => "They can join already" };
  const STARTS = { streams_full: () => "All gameplay streams are busy. Voice Only is still available.", bad_title: () => "Give it a title of 1–60 characters.", zone_unavailable: () => "Open the island to start gameplay.",
    already_hosting: () => "You're hosting a chat already.", rate_limited: (s) => `You started one a moment ago. Try again in ${s || 300} s.`,
    chats_full: () => "Every chat spot is taken. Try again soon.", capability_required: () => "This GitHub account doesn’t have permission to host chats.",
    starter_required: () => "Only the person who started this chat can add gameplay while hosting it. Voice chat is still open.",
    stream_exhausted: () => "Your gameplay allowance has run out. Voice Only is still available.",
    gameplay_required: () => "Wait for the game to connect before going live.",
    voice_exhausted: () => "Your Voice Only allowance has run out. You can still join other chats.",
    auth_required: () => "Sign in again to start a chat." };

  const allowanceText = ({ ms, bytes, resetAt, low }, name) => {
    if (![ms, bytes, resetAt].every(n => Number.isSafeInteger(n) && n > 0) ||
        resetAt > 8640000000000000 || typeof low !== "boolean") return "";
    const time = ms < 60000 ? "under 1 min" : Math.floor(ms / 60000) + " min";
    const data = bytes < 1000000 ? "under 1 MB" : Math.floor(bytes / 1000000).toLocaleString() + " MB";
    const reset = new Date(resetAt).toLocaleString(undefined, { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" });
    return (low ? "Running low. " : "") + name + " has " + time + " and " + data + " left. Resets " + reset + " UTC. ";
  };

  // Open mic changes stage access. Each listener still chooses whether to speak.
  const stageSwitch = (id, help) => {
    const input = make("input"), note = make("small", "", help);
    input.type = "checkbox";
    input.setAttribute("role", "switch");
    input.setAttribute("aria-label", "Open mic");
    note.id = id;
    input.setAttribute("aria-describedby", id);
    const words = make("span", "", make("strong", "", "Open mic"), note);
    return { input, label: make("label", "hc-open-switch", words, input) };
  };

  // The Start a chat dialog: `open(name)` prefills the title, `close()`; `submit({ title, zone, open })` resolves to "" when the
  // chat started, else the words for why not. The zone cards are one radio group: a press or the arrow keys choose.
  // A button of several parts.
  const tap = (className, ...parts) => {
    const el = make("button", className, ...parts);
    el.type = "button";
    return el;
  };
  const streamWarning = "Viewers can see your gameplay in private rooms and your cards at the table. Voice chat stays separate.";
  const startDialog = ({ zone: first = "none", openIsland, submit }) => {
    const dialog = make("dialog", "hc-start"), heading = make("h2", "", "Start a chat");
    heading.id = "hc-start-head";
    dialog.setAttribute("aria-labelledby", heading.id);
    const title = make("input", "hc-start-title"), label = make("label", "hc-start-label", "Title", title);
    Object.assign(title, { type: "text", maxLength: TITLE_MAX, autocomplete: "off", spellcheck: false });
    const cards = make("div", "hc-start-zones");
    cards.setAttribute("role", "radiogroup");
    cards.setAttribute("aria-label", "Chat mode");
    const zones = Object.entries(openIsland ? OC_MODES : ZONE_NAMES).map(([value, words]) => {
      const art = BL.nativeIcons.svg(value === "live" ? "stream" : "wave");
      const card = tap("hc-zone-card", make("span", "hc-zone-art", art), make("span", "hc-zone-name", words));
      card.setAttribute("role", "radio");
      card.dataset.zone = value;
      cards.append(card);
      return card;
    });
    const stage = stageSwitch("hc-start-mic", "Let listeners speak without waiting for approval.");
    const setup = make("p", "help");
    const links = make("select", "hc-start-title",
      make("option", "", "Invite linked players"), make("option", "", "Pause all links"));
    links.options[0].value = "add";
    links.options[1].value = "pause";
    const detail = make("p", "help");
    const linkChoice = make("div", "hc-link-choice", make("label", "hc-start-label", "Voice links during this stream", links), detail);
    const explain = () => {
      detail.textContent = links.value === "add" ? "Linked players in island voice can join as listeners."
        : "Resume any link while live. Pauses end with the stream.";
    };
    links.addEventListener("change", explain);
    let zone = first, existing = null, voiceReset = 0, streamReset = 0, revision = 0;
    const choose = (value, focus = false) => {
      revision++;
      voiceReset = streamReset = 0;
      why.textContent = "";
      zone = value;
      linkChoice.hidden = value !== "live";
      if (camera) {
        camera.show(value === "live");
        if (value !== "live") BL.broadcastCamera.reset();
      }
      // The island confirms the new chat's settings before starting a stream.
      setup.hidden = value !== "live";
      setup.textContent = !openIsland ? streamWarning
        : existing ? "Open Ooga Booga Land in a new tab and choose Go live there. Your microphone and room stay here."
        : "Choose your camera and start streaming in Ooga Booga Land.";
      go.textContent = value !== "live" ? "Start chat" : !openIsland ? "Start stream"
        : existing ? "Open island" : "Open Ooga Booga Land";
      for (const card of zones) {
        const on = card.dataset.zone === value;
        card.setAttribute("aria-checked", String(on));
        card.tabIndex = on ? 0 : -1;
        if (on && focus) card.focus();
      }
    };
    cards.addEventListener("click", (event) => { const card = event.target.closest(".hc-zone-card"); if (card) choose(card.dataset.zone); });
    cards.addEventListener("keydown", (event) => {
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const at = zones.findIndex((card) => card.dataset.zone === zone);
      choose(zones[(at + step + zones.length) % zones.length].dataset.zone, true);
    });
    const go = button("foot-button foot-primary", "Start chat"), cancel = button("foot-button", "Cancel"), why = make("p", "hc-start-why");
    why.setAttribute("role", "alert");
    go.type = "submit";
    const camera = !openIsland && BL.broadcastCamera?.menu(make, button, true);
    const view = make("div", "hc-start-view", label, cards);
    const access = make("div", "hc-start-access", stage.label, setup, linkChoice, why, make("div", "hc-start-go", go, cancel));
    const form = make("form", "slab hc-start-slab", view, access);
    if (camera) {
      view.append(camera.box, setup);
      dialog.addEventListener("close", () => { camera.show(false); if (!started) BL.broadcastCamera.reset(); });
    }
    let started = false;
    dialog.append(heading, form);
    dialog.addEventListener("close", () => { if (!dialog.open) { existing = null; revision++; } });
    const clearOffer = () => {
      voiceReset = streamReset = 0;
      why.textContent = "";
      go.textContent = zone === "live" ? "Start stream" : "Start chat";
    };
    form.addEventListener("input", () => {
      revision++;
      if (voiceReset || streamReset) clearOffer();
    });
    // Keep the confirmed view while Start is in flight. Escape and backdrop
    // clicks reach the dialog even when the form itself is inert.
    dialog.addEventListener("cancel", (event) => { if (form.inert) event.preventDefault(); });
    cancel.addEventListener("click", () => { if (!form.inert) dialog.close(); });
    dialog.addEventListener("click", (event) => { if (event.target === dialog && !form.inert) dialog.close(); });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const text = title.value.trim();
      if (!text || text.length > TITLE_MAX) { why.textContent = STARTS.bad_title(); title.focus(); return; }
      if (go.disabled) return;
      go.disabled = true;
      form.inert = !!camera && zone === "live";
      why.textContent = form.inert ? "Starting…" : "";
      let words;
      const sent = revision;
      const body = { title: text, zone };
      if (voiceReset) body.voiceReset = voiceReset;
      if (streamReset) body.streamReset = streamReset;
      if (!existing) body.open = stage.input.checked;
      if (zone === "live") body.linkSpeakers = links.value === "add";
      try { words = await submit(body, existing); }
      finally { go.disabled = form.inert = false; }
      if (!dialog.open) return;
      if (words?.allowance) {
        if (sent !== revision || zone !== body.zone) return;
        clearOffer();
        const live = zone === "live", offer = words.allowance;
        const note = allowanceText(offer, live ? "Gameplay" : "Voice Only");
        const voice = live && !existing && allowanceText(offer.voice || {}, "Voice");
        if (!note || live && !existing && !voice) { why.textContent = "Couldn’t check your allowance. Try again."; return; }
        if (live) streamReset = offer.resetAt;
        if (!existing) voiceReset = live ? offer.voice.resetAt : offer.resetAt;
        why.textContent = live ? note + (voice || "") +
          "Video stops at either limit or after about a minute without viewers. Voice can continue within its limits. No extra charges."
          : note + "Hosting stops at either limit or after about a minute without voice reaching anyone. No extra charges.";
        go.textContent = live ? "Confirm stream" : "Confirm start";
        go.focus();
        return;
      }
      if (words) {
        if (voiceReset || streamReset) clearOffer();
        why.textContent = words;
      }
      else { started = true; dialog.close(); }
    });
    const open = (name, zone = first, called = "", current = null, linked = true, openMic = false) => {
      if (form.inert) return;
      existing = current;
      links.value = (current?.linkSpeakers ?? linked) ? "add" : "pause";
      explain();
      heading.textContent = existing ? "Go live in this chat?" : "Start a chat";
      label.hidden = cards.hidden = stage.label.hidden = !!existing;
      stage.input.checked = openMic;
      started = false;
      title.value = (called.trim() || `${name}'s chat`).slice(0, TITLE_MAX);
      why.textContent = "";
      choose(ZONES.includes(zone) ? zone : first);
      dialog.showModal();
      if (existing) return go.focus();
      title.focus();
      title.select();
    };
    const sync = (room, rank) => {
      if (dialog.open && existing && (room !== existing || rank !== "host" || room.zone !== "none" && !form.inert)) dialog.close();
    };
    return { node: dialog, open, close: () => dialog.close(), sync, get zone() { return zone; } };
  };

  // An island voice link advertises a live room. No chat connection, lease or change to
  // island audio until Join chat. Keep dismissal local to this page and broadcast.
  const streamInvite = ({ current, hostName, open, voice, signal }) => {
    const name = make("strong"), status = make("span");
    const words = make("span", "hc-linked-words", name, status);
    words.setAttribute("aria-live", "polite");
    words.setAttribute("aria-atomic", "true");
    const fold = tap("foot-button hc-linked-fold", BL.nativeIcons.svg("offbeat"), words, icon("M6 9l6 6 6-6"));
    const prev = tap("foot-button hc-linked-step", icon("M15 6l-6 6 6 6"));
    const next = tap("foot-button hc-linked-step", icon("M9 6l6 6-6 6"));
    prev.setAttribute("aria-label", "Previous invitation");
    next.setAttribute("aria-label", "Next invitation");
    const join = button("foot-button foot-primary hc-linked-join", "Join");
    const bar = make("div", "hc-linked-bar", prev, fold, next, join);
    const title = make("strong"), dismiss = button("foot-button", "Not now");
    const hint = make("span", "", "Joining pauses island voice. You’ll listen with your mic off.");
    const detail = make("div", "hc-linked-detail", make("div", "", title, hint), dismiss);
    detail.id = "hc-invite-detail";
    fold.setAttribute("aria-controls", detail.id);
    const banner = make("aside", "hc-linked", bar, detail);
    banner.setAttribute("aria-label", "Live chat invitation");
    banner.hidden = detail.hidden = true;
    document.body.append(banner);

    // The island sends newest chats first. One card serves the whole list, including
    // late arrivals. A roster refresh keeps the player's choice until a new chat leads.
    const pending = [], dismissed = new Set();
    let index = 0;
    const forget = (key, invites) => {
      if (dismissed.has(key)) return;
      if (dismissed.size >= BL.chatPolicy.LINK_MAX) {
        for (const old of dismissed) {
          if (!invites.some(s => s.key === old)) { dismissed.delete(old); break; }
        }
      }
      dismissed.add(key);
    };
    const paint = () => {
      const item = pending[index], count = pending.length, multiple = count > 1;
      const topic = clean(item.title, TITLE_MAX), host = hostName(item) || topic || "Linked player";
      const label = (detail.hidden ? "Expand" : "Minimize") + " invitation from " + host;
      const position = multiple ? " · " + (index + 1) + " of " + count : "";
      set(name, "textContent", host);
      set(status, "textContent", "Live" + position);
      set(title, "textContent", topic);
      set(prev, "hidden", !multiple);
      set(next, "hidden", !multiple);
      banner.classList.toggle("hc-linked-many", multiple);
      banner.toggleAttribute("data-own-escape", !detail.hidden);
      attr(fold, "aria-expanded", String(!detail.hidden));
      attr(fold, "aria-label", label + position);
      set(fold, "title", label + " · " + topic);
      attr(join, "aria-label", "Join " + host + " as a listener");
      set(join, "title", "Pause island voice and listen to " + host + " with your mic off");
      attr(dismiss, "aria-label", "Dismiss invitation from " + host);
    };
    const update = () => {
      const invites = current(), v = voice.stats, room = BL.chatCall.room;
      const shown = pending[index]?.key;
      const newest = invites?.length && invites.find(s => !dismissed.has(s.key));
      const incoming = newest && newest.key !== pending[0]?.key && !pending.some(s => s.key === newest.key);
      pending.length = 0;
      index = 0;
      if (invites?.length) {
        if (room) {
          const here = invites.find(s => s.id === room.id);
          if (here) forget(here.key, invites);
        } else if (v.enabled && !v.passive && !v.joining && !v.reconnecting) {
          for (const invite of invites) {
            if (dismissed.has(invite.key)) continue;
            if (invite.key === shown) index = pending.length;
            pending.push(invite);
          }
        }
      }
      if (!pending.length) {
        if (!banner.hidden) banner.hidden = detail.hidden = true;
        return;
      }
      if (banner.hidden && document.getElementById("curtain")) BL.sheet.deferRestore("cloud");
      if (incoming) index = 0;
      const refocus = pending.length === 1 && (document.activeElement === prev || document.activeElement === next);
      set(banner, "hidden", false);
      paint();
      if (refocus) fold.focus({ preventScroll: true });
    };
    const step = delta => {
      index = (index + delta + pending.length) % pending.length;
      paint();
    };
    banner.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey || !pending.length) return;
      if (event.key === "Escape" && !detail.hidden) {
        detail.hidden = true;
        paint();
        fold.focus({ preventScroll: true });
      } else if (pending.length > 1 && event.key === "ArrowRight") step(1);
      else if (pending.length > 1 && event.key === "ArrowLeft") step(-1);
      else if (event.key === "Home") step(-index);
      else if (event.key === "End") step(-index - 1);
      else return;
      event.preventDefault();
      event.stopPropagation();
    }, { signal });

    // A swipe across the name changes only the displayed invitation. A new arrival
    // between pointer down and release must never redirect Join or Not now.
    let pressed = null, pointer = -1, x = 0, y = 0;
    banner.addEventListener("pointerdown", event => {
      if (pointer !== -1) { pressed = null; return; }
      pressed = pending[index]?.key;
      if (event.button !== 0 || pending.length < 2 || !fold.contains(event.target)) return;
      pointer = event.pointerId;
      x = event.clientX;
      y = event.clientY;
      fold.setPointerCapture(pointer);
    }, { signal });
    fold.addEventListener("pointerup", event => {
      if (event.pointerId !== pointer) return;
      pointer = -1;
      const dx = event.clientX - x, dy = event.clientY - y;
      if (Math.hypot(dx, dy) < 10) return;
      if (pressed && pressed === pending[index]?.key && Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
      pressed = null;
    }, { signal });
    const cancel = event => {
      if (event.pointerId === pointer) { pointer = -1; pressed = null; }
    };
    banner.addEventListener("pointercancel", cancel, { signal });
    fold.addEventListener("lostpointercapture", cancel, { signal });
    banner.addEventListener("click", event => {
      const target = event.target.closest("button");
      if (!target) return;
      const key = event.detail ? pressed : pending[index]?.key;
      pressed = null;
      update();
      const item = pending[index];
      if (!item || key !== item.key) return;
      if (target === fold) {
        detail.hidden = !detail.hidden;
        paint();
      } else if (target === prev || target === next) {
        step(target === next ? 1 : -1);
      } else if (target === dismiss) {
        forget(key, current());
        update();
      } else if (target === join) {
        forget(key, current());
        banner.hidden = detail.hidden = true;
        open({ id: item.id, title: title.textContent, zone: "live", listener: true });
      }
    }, { signal });
    signal.addEventListener("abort", () => banner.remove(), { once: true });
    return update;
  };

  const create = ({ node, head, space, chats, joinVoice, faceOf: portrait = () => "", startZone = () => "none", toast = null, shown = () => !node.closest("[hidden]"),
    rowFace = (p) => p.face || (p.character ? portrait(p.character) : ""), openIsland = null, pageVoice = false, mute = null }) => {
    const listeners = new AbortController(), { signal } = listeners;
    let state = null, room = null, me = null, rank = "", people = [], timer = 0, shownTimer = 0, askedTimer = 0, askedAt = -Infinity;
    // `asked` the burst's ids, `askedNames` each one's name as it asked (they may have gone by the time it is said).
    const asked = [], askedNames = new Map(), said = new Map(), mine = new Map();
    const nameOf = (id) => people.find((p) => p.id === id)?.display || "Someone";

    // --- the one live region ---
    const notice = make("p", "help hc-chat-notice");
    // Where it floats: over the top of the roster (`noticeHost`, taking no room).
    const noticeHost = make("div", "hc-notice-host", notice);
    // Never hidden, so what is written into it is announced; empty, it takes no room (chat-hosts.css). Where the page
    // has a toast that is announced already (the island's `hud.toast`), the words go there instead, said once.
    notice.setAttribute("role", "status");
    const say = (text) => {
      if (!text) return;
      said.set(text, Date.now());
      if (toast) return toast(text);
      notice.textContent = text;
      notice.classList.remove("hc-flash");
      void notice.offsetWidth;
      notice.classList.add("hc-flash");
      clearTimeout(shownTimer);
      shownTimer = setTimeout(() => { notice.textContent = ""; }, SHOWN_MS);
    };
    // What voice last said (ooga-chat-media.js `notice`: "Voice reconnected. Your microphone is on."), said once a change
    // here where it would otherwise hold a line over the roster: in a Go Live chat without a page toast.
    let voiceSaid = "";
    const flushAsked = () => {
      askedTimer = 0;
      if (!asked.length) return;
      askedAt = Date.now();
      say(joinNames(asked.splice(0).map((id) => askedNames.get(id) || nameOf(id))));
      askedNames.clear();
    };

    // --- the Chats list ---
    const labels = openIsland ? OC_MODES : ZONE_TAGS;
    const startOpen = button("foot-button foot-primary", "Start a chat");
    const listHead = make("div", "hc-chats-head", make("span", "section-head", "Active chats"), startOpen);
    const rows = make("ul", "hc-chats-list"), listNote = make("p", "hc-chats-note"), again = button("link", "Try again");
    again.hidden = true;
    const listStatus = make("p", "hc-chats-status", listNote, " ", again);
    listStatus.setAttribute("role", "status");
    const list = make("div", "slab hc-chats", listHead, rows, listStatus);
    let entries = null, reading = false, readAt = -Infinity;
    // The host's face: the page's own portrait of their Ooga (`faceOf`), else the native Ooga face.
    const subjects = new WeakMap();
    const paintFace = (face, p, host) => {
      const url = host ? p.character && portrait(p.character) : rowFace(p);
      if (url) {
        const img = make("img"); img.alt = ""; img.src = url; face.replaceChildren(img);
      } else if (host) face.replaceChildren(BL.nativeIcons.svg("roster"));
      else face.textContent = (p.display || "?").slice(0, 1).toUpperCase();
      subjects.set(face, p);
    };
    const redraw = () => {
      for (const face of rows.querySelectorAll(".cloud-portrait")) paintFace(face, subjects.get(face), true);
      if (popKind === "queue") for (const face of pop.querySelectorAll(".hc-queue-face")) paintFace(face, subjects.get(face), false);
      if (menuRow) for (const face of pop.querySelectorAll(".hc-pop-head .cloud-portrait")) paintFace(face, menuRow, false);
      if (preview.open) previewTiles.repaint(previewDescribe, true);
    };
    const drawList = () => {
      const github = state?.session?.identity.provider === "github";
      // Hosting one already, the visitor's way back is its row; there is no second chat to start.
      startOpen.hidden = !github || !!entries && entries.some(hosting);
      const here = room && browsing ? room : null;
      if (!entries && !here) { rows.replaceChildren(); return; }
      // The chat the visitor is in leads, as the list has it or, not listed yet, as the visitor knows it.
      let shownRows = entries || [];
      if (here) shownRows = [shownRows.find((c) => c.id === here.id) || { id: here.id, title: here.title, zone: here.zone, host: { login: "", display: "", character: null }, speakers: 0, listeners: 0, open: false, bare: true },
        ...shownRows.filter((c) => c.id !== here.id)];
      // A refresh can reorder the chats while someone is tabbing through them.
      const focused = rows.contains(document.activeElement) && document.activeElement.dataset.chat;
      let restore = null;
      rows.replaceChildren(...shownRows.map((c) => {
        const face = make("span", "cloud-portrait"), own = hosting(c), inIt = !!here && c.id === here.id;
        paintFace(face, c.host, true);
        const hostLine = inIt ? `You're in this chat · ${roleIn()}` : own ? "Hosted by you" : `Hosted by ${c.host.display}`;
        const action = "Tap to go back";
        const counts = c.bare ? action : `${c.speakers} speaking · ${c.listeners} listening` + (inIt ? " · " + action.toLowerCase() : "");
        const text = make("span", "hc-chat-row-text", Object.assign(make("span", "hc-chat-row-title", c.title), { title: c.title }),
          make("span", "hc-chat-row-host", hostLine), make("span", "hc-chat-row-count", counts));
        const mode = inIt ? here.zone : c.zone;
        const pick = tap("hc-chat-row", face, text, tagged(make("span", "panel-chip"), mode, OC_MODES));
        pick.dataset.chat = c.id;
        pick.dataset.zone = mode;
        pick.dataset.host = c.host.display;
        if (focused === c.id) restore = pick;
        if (inIt) {
          pick.classList.add("hc-chat-here");
          pick.setAttribute("aria-current", "true");
          pick.addEventListener("click", () => browse(false));
          return make("li", "", pick);
        }
        if (own) pick.classList.add("hc-chat-mine");
        pick.addEventListener("click", () => showPreview(c, pick));
        // A row drawn again while its preview is open (a portrait arriving) is where Cancel hands the focus back.
        if (previewing && previewing.id === c.id && previewFrom && rows.contains(previewFrom)) previewFrom = pick;
        return make("li", "", pick);
      }));
      restore?.focus({ preventScroll: true });
      // A failed refresh keeps the last rows and the warning together until a successful read.
      if (again.hidden) set(listNote, "textContent", shownRows.length ? "" : "Nobody is chatting right now. When a host starts a chat, you can join and ask to speak.");
    };
    const read = async (force = false) => {
      if (reading || !force && Date.now() - readAt < LIST_MS) return;
      reading = true;
      readAt = Date.now();
      const answer = await chats.list().catch(() => ({ chats: null }));
      reading = false;
      // Signed out while it was asked: the answer was for the account that left, so it is not kept.
      if (listeners.signal.aborted || !state?.session) return;
      const parsed = parseList(answer.chats);
      // The visitor's own chat first, the rest in the server's order.
      if (parsed) entries = parsed.filter(hosting).concat(parsed.filter((c) => !hosting(c)));
      again.hidden = !!parsed;
      if (!parsed) set(listNote, "textContent", entries?.length ? "Couldn’t refresh chats. This list may be out of date." : "Couldn’t load chats.");
      drawList();
    };
    again.addEventListener("click", () => read(true), { signal });
    // Read while the list shows, the panel is the visible tab and the page is visible; nothing runs otherwise.
    const watching = () => !document.hidden && !!state && (!room || browsing) && !!state.session && shown();
    const watch = () => {
      if (!watching()) { clearInterval(timer); timer = 0; return; }
      if (!timer) { read(); timer = setInterval(() => read(), LIST_MS); }
    };
    document.addEventListener("visibilitychange", watch, { signal });
    const observer = new MutationObserver(watch);
    const move = button("foot-button hc-open-island", "Open Ooga Booga Land");
    const transfer = openIsland && BL.chatTransfer.source(chats.island(), () => state, () => { gameplay.close(); chats.leave(); }, say);
    if (transfer) {
      move.hidden = true;
      move.addEventListener("click", transfer.open, { signal });
      space.parts.list.before(move);
    }
    const gameplay = BL.chatGameplay.create(chats, space.parts.list, make, button, !openIsland, signal, say,
      (at, resume) => confirm(at, streamWarning, "Resume gameplay", resume));
    const goLive = tap("foot-button foot-primary", BL.nativeIcons.svg("stream"), "Go live");
    goLive.setAttribute("aria-haspopup", "dialog");
    const voiceBar = make("section", "hc-gameplay hc-voice-mode", make("div", "hc-live-controls",
      make("strong", "hc-mode", BL.nativeIcons.svg("wave"), "Voice Only"), goLive));
    voiceBar.hidden = true;
    space.parts.list.before(voiceBar);
    goLive.addEventListener("click", () => starter.open("", "live", room.title, room), { signal });
    const starter = startDialog({ openIsland, submit: async (body, existing) => {
      if (!openIsland && body.zone === "live" && !BL.gameplayCapture.safe) return "Wait for the game to connect before going live.";
      if (existing) {
        if (room !== existing || rank !== "host" || room.zone !== "none") return "This room has changed.";
        if (openIsland && !chats.fixture) {
          transfer.studio(body.linkSpeakers);
          return "";
        }
        const key = room.connection, placed = !!BL.broadcastCamera?.detached;
        try {
          const answer = await chats.media(room.id).call("gameplay", { connection: key, action: "start",
            linkSpeakers: body.linkSpeakers, streamReset: body.streamReset });
          if (answer?.allowance) return answer;
        }
        catch (error) {
          if (error.code === "rate_limited") return "Too many attempts. Wait a minute and try again.";
          return STARTS[error.code]?.() || "Couldn’t start the stream. Voice chat is still open.";
        }
        if (!openIsland && room === existing && rank === "host" && room.connection === key && starter.node.open)
          gameplay.start(room.id, placed, key);
        return "";
      }
      if (body.zone === "live" && openIsland) return openIsland(body.title, body.linkSpeakers, body.open);
      const placed = body.zone === "live" && BL.broadcastCamera.detached;
      const answer = await chats.start(body);
      if (listeners.signal.aborted || !starter.node.open) return "";
      if (answer.allowance) return { allowance: answer.allowance };
      if (!answer.chat) return (STARTS[answer.code] || (() => "The chat couldn't start. Try again."))(answer.retryAfter);
      const entry = parseEntry({ ...answer.chat, host: { login: state.session.identity.login } });
      // The host is on stage from the start, muted, as in X Spaces: once the snapshot is here they speak (`update`),
      // the microphone asked for on the press that opens the chat.
      if (entry) { if (entry.zone === "live") gameplay.start(entry.id, placed); wantSpeak = entry.id; chats.open(entry); }
      return "";
    } });
    startOpen.addEventListener("click", () => starter.open(state.session.identity.display, startZone()), { signal });
    starter.node.addEventListener("close", () => { if (!room && startOpen.isConnected && !startOpen.hidden) startOpen.focus(); }, { signal });

    // --- a chat's preview, from the list: its stage, how many listen and wait, and the two ways in ---
    const preview = make("dialog", "hc-preview"), previewTitle = make("h2", ""), previewZone = make("span", "panel-chip"), previewOpen = make("span", "panel-chip hc-open-tag", "Open stage");
    previewTitle.id = "hc-preview-head";
    preview.setAttribute("aria-labelledby", previewTitle.id);
    const previewStage = make("ul", "cloud-roster hc-preview-stage"), previewCount = make("p", "hc-preview-count");
    previewStage.setAttribute("aria-label", "On the stage");
    const joinListener = button("foot-button foot-primary hc-join-listener", "Join as listener"), joinSpeaker = button("foot-button hc-join-speaker", "Ask to speak"), previewCancel = button("foot-button hc-stay", "Cancel");
    // From inside another chat (`switching`): what joining this one does there, by the visitor's role in it, and for its
    // host the ways to step down first (`hostGo`: a co-host made host, or the chat ended), in place of the two ways in.
    const switchLine = make("p", "hc-switch-line"), hostGo = make("div", "hc-start-go hc-switch-host");
    switchLine.hidden = hostGo.hidden = true;
    preview.append(make("div", "hc-preview-head", previewTitle, previewZone, previewOpen),
      make("div", "slab hc-start-slab", previewStage, previewCount, switchLine, hostGo, make("div", "hc-start-go", joinListener, joinSpeaker, previewCancel)));
    const viewing = make("p", "help");
    previewCount.after(viewing);
    // A host may pause or stop streaming while the preview is open. Voice stays available.
    const previewMode = (entry, shown) => {
      if (ZONES.includes(shown?.zone)) entry.zone = shown.zone;
      tagged(previewZone, entry.zone, labels);
      viewing.hidden = entry.zone !== "live";
      if (!viewing.hidden) set(viewing, "textContent", shown?.paused ? "Gameplay is paused. You can still join the voice chat."
        : shown?.reconnecting ? "The stream is reconnecting. You can still join the voice chat."
          : shown?.full ? "All viewing spots are taken. You can still join the voice chat."
            : BL.chatGameplay.reason() || "Join with voice only. Choose Watch gameplay when you’re ready for video.");
    };
    // The stage drawn as the chat draws it, to look at only: no menu, no volume, no microphone to press.
    const previewTiles = BL.audienceTiles.create(previewStage);
    const previewDescribe = (p, t) => {
      const speaker = p.role === "speaker", look = speaker ? p.muted ? "muted" : "on" : "";
      t.id = p.id; t.display = p.display; t.role = p.role; t.source = "chat"; t.chat = true; t.self = p.id === me;
      t.face = rowFace(p); t.hand = p.hand || ""; t.look = look; t.micPressed = false; t.micDisabled = true;
      t.micWords = speaker ? `${p.display}: ${p.muted ? "Muted their microphone" : "In voice"}` : ""; t.rank = p.rank || ""; t.request = ""; t.reconnecting = !!p.reconnecting;
    };
    let previewing = null, previewFrom = null, previewTimer = 0, wantSpeak = "";
    // Back to chats in a chat (`browsing`): the list over the chat, which goes on playing; its row leads the list and
    // brings it back (`browse(false)`). Nothing leaves the chat but Leave chat, End chat or choosing another.
    let browsing = false, switchHost = false;
    // A chat to join once the one its host ended has gone (`{ from, entry }`).
    let joinAfter = null;
    const browse = (on) => {
      browsing = on && !!room;
      closePop(false);
      if (state) update(state);
      if (!browsing && room) bar.querySelector(".hc-room-back")?.focus();
    };
    // The visitor's part in the chat they are in, as the list's row and a switch say it.
    const roleIn = () => rank === "host" ? "hosting" : rank === "cohost" ? "co-hosting" : state?.voice?.role === "speaker" ? "speaking" : "listening";
    // Choosing a chat marked Hosted by you goes straight back to its stage. A player's waveform
    // never implies that choice, even when it leads to the visitor's own chat on another device.
    // Only a GitHub account hosts (the list names the host by login alone), so an X handle that spells the same is not them.
    const hosting = (entry) => state?.session?.identity.provider === "github" && entry.host.login.toLowerCase() === state.session.identity.login.toLowerCase();
    const rejoin = (entry) => { wantSpeak = entry.id; chats.open(entry); };
    const readPreview = async () => {
      const entry = previewing;
      if (!entry) return;
      const answer = await chats.preview(entry.id).catch(() => ({}));
      if (previewing !== entry) return;
      if (answer && answer.code === "ended") { previewFrom = null; preview.close(); say("That chat has ended"); read(true); return; }
      const shown = parsePreview(answer);
      if (!shown) return;
      previewMode(entry, shown);
      previewOpen.hidden = !shown.open;
      // A co-host (or the host, under another name) on its stage goes back as what they are: one button, no listening.
      const mine = answer.chat.host === me ? "host" : shown.stage.find(p => p.id === me && p.rank)?.rank;
      joinListener.hidden = !!mine || switchHost;
      joinSpeaker.hidden = switchHost;
      joinSpeaker.classList.toggle("foot-primary", !!mine);
      set(joinSpeaker, "textContent", mine ? (mine === "host" ? "Back to your chat" : "Rejoin as co-host") : shown.open ? "Join as speaker" : "Ask to speak");
      if (mine && document.activeElement === joinListener) joinSpeaker.focus();
      previewTiles.draw(shown.stage, previewDescribe);
      set(previewCount, "textContent", `${shown.listeners} listening · ${shown.requests} waiting to speak`);
    };
    // Read when it opens and every PREVIEW_MS while it stays open; nothing runs once it closes. Opened from elsewhere on
    // the page (the island's Online Oogas, `preview`) while the panel is hidden, it stands in the page's body until it closes.
    const showPreview = (entry, from = null, confirmHost = false) => {
      if (room && entry.id === room.id) return browse(false);
      const own = hosting(entry);
      if (own && !confirmHost) return rejoin(entry);
      joinSpeaker.classList.toggle("foot-primary", own);
      // From inside another chat: what joining does there. Its host first hands it on or ends it.
      const switching = !!room, host = switchHost = switching && rank === "host";
      switchLine.hidden = !switching;
      previewCancel.textContent = switching ? "Stay" : "Cancel";
      if (switching) {
        const here = room.title, cohosts = host ? cohostsOf() : [];
        switchLine.textContent = host ? (cohosts.length ? `You host ${here}. Hand it to a co-host or end it first.` : `You host ${here}. End it first, or add a co-host to hand it to.`)
          : rank === "cohost" ? `You co-host ${here}. Joining ends that.`
          : state.voice.role === "speaker" ? `You're on stage in ${here}. Joining leaves it.` : `Joining leaves ${here}.`;
        hostGo.replaceChildren(...(host ? [...cohosts.map((p) => {
          const b = button("foot-button", `Make ${p.display} host and join`);
          b.disabled = !!p.reconnecting;
          if (p.reconnecting) b.title = "Reconnecting…";
          b.addEventListener("click", () => send("handover", { id: p.id }, (msg) => { if (msg && msg.ok) moveTo(entry, false); }), { signal });
          return b;
        }), (() => {
          const b = button("foot-button hc-danger", "End chat and join");
          // The server closes the chat before it answers, so the join waits for the chat to go (`update`, `joinAfter`).
          b.addEventListener("click", () => {
            const from = room.id;
            if (!send("end", {}, (msg) => { if (msg && !msg.ok && joinAfter && joinAfter.from === from) joinAfter = null; })) return;
            joinAfter = { from, entry };
            previewFrom = null;
            preview.close();
          }, { signal });
          return b;
        })()] : []));
      }
      hostGo.hidden = !host;
      joinListener.hidden = host || own;
      joinSpeaker.hidden = host;
      // A closed floating panel retains its layout box while sliding away, but its body is already inert.
      if ((!shown() || !node.offsetParent) && preview.parentNode !== node.ownerDocument.body) node.ownerDocument.body.append(preview);
      previewing = entry;
      previewFrom = from;
      set(previewTitle, "textContent", entry.title);
      previewMode(entry);
      previewOpen.hidden = !entry.open;
      // On an open stage joining as a speaker speaks at once; otherwise it joins and asks.
      set(joinSpeaker, "textContent", own ? "Back to your chat" : entry.open ? "Join as speaker" : "Ask to speak");
      previewTiles.clear();
      set(previewCount, "textContent", `${entry.listeners} listening`);
      preview.showModal();
      (host ? previewCancel : own ? joinSpeaker : joinListener).focus();
      clearInterval(previewTimer);
      previewTimer = setInterval(readPreview, PREVIEW_MS);
      readPreview();
    };
    // A close event comes a task after its close, so one that lands after the preview opened again is not for it.
    preview.addEventListener("close", () => {
      if (preview.open) return;
      if (preview.parentNode !== node) node.append(preview);
      clearInterval(previewTimer);
      previewTimer = 0;
      previewing = null;
      previewTiles.clear();
      if (previewFrom && previewFrom.isConnected) previewFrom.focus();
      previewFrom = null;
    }, { signal });
    preview.addEventListener("click", (event) => { if (event.target === preview) preview.close(); }, { signal });
    previewCancel.addEventListener("click", () => preview.close(), { signal });
    // Into `entry`, out of the chat the visitor is in first, if any.
    const moveTo = (entry, asSpeaker) => {
      if (previewing === entry) { previewFrom = null; preview.close(); }
      if (room && room.id !== entry.id) chats.leave();
      // Joining as a speaker asks once the chat's snapshot is here (`update`). Joining as a listener is the visitor's word:
      // a voice return waiting from a sign-out (below) is forgotten, so their microphone stays shut.
      wantSpeak = asSpeaker ? entry.id : "";
      if (!asSpeaker) { returning = null; keep(null); }
      chats.open(entry);
    };
    const join = (asSpeaker) => { if (previewing) moveTo(previewing, asSpeaker); };
    joinListener.addEventListener("click", () => join(false), { signal });
    joinSpeaker.addEventListener("click", () => join(true), { signal });

    // --- in a chat: its bar, the invite card and the footer's own buttons ---
    const back = button("link hc-room-back", "Back to chats"), roomTitle = make("span", "hc-room-title"), requests = button("hc-requests", "");
    const openTag = make("span", "hc-open-tag", "Open stage");
    // Leaving, for everyone but the host, who hands the chat over first (`leaveAsHost`).
    const goOut = (at) => rank === "host" ? leaveAsHost(at) : chats.leave();
    back.addEventListener("click", () => browse(true), { signal });
    // Requests, a host's or co-host's: a hand with a badge counting who waits, its words beside it for assistive
    // technology and the tooltip ("Requests 2"); the pop-up holds the queue and who was removed (`openQueue`).
    const requestsWord = make("span", "hc-requests-word", "Requests"), requestsBadge = make("span", "hc-badge");
    requestsBadge.hidden = true;
    requests.append(requestsWord, requestsBadge);
    requests.setAttribute("aria-haspopup", "dialog");
    // Under the title, how many speak and listen, so the roster needs no headings of its own.
    const speakers = make("span", "hc-total"), listenersTotal = make("span", "hc-total");
    const roomCount = make("span", "hc-room-count", speakers, make("span", "hc-count-words", " speaking · "),
      listenersTotal, make("span", "hc-count-words", " listening"));
    const titles = make("span", "hc-room-titles", roomTitle, make("span", "hc-room-stats", openTag, roomCount));
    const bar = make("div", "hc-room-bar", back, titles);
    // Both surfaces share a standalone room address, including the empty stage’s Share link.
    // Its icon is the platform's own, as the share sheet it opens is: the arrow over a wide, shallow tray on Apple's devices (iPadOS
    // says Macintosh), the three joined dots elsewhere.
    const share = button("hc-share", "");
    share.append(icon(/iP(hone|ad|od)|Macintosh/.test(navigator.userAgent)
      ? "M12 3.5v12M7.5 8 12 3.5 16.5 8M3.5 15.5V18a2.5 2.5 0 0 0 2.5 2.5h12a2.5 2.5 0 0 0 2.5-2.5v-2.5"
      : "M20.5 5a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0zM8.5 12a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0zM20.5 19a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0zM8.2 13.2l7.6 4.6M15.8 6.2l-7.6 4.6"));
    share.setAttribute("aria-label", "Share this chat");
    share.title = "Share this chat";
    const shareChat = () => {
      if (!room) return;
      const link = shareUrl(room.id), copy = () => {
        if (!navigator.clipboard) return say(`Share this link: ${link}`);
        navigator.clipboard.writeText(link).then(() => say("Link copied"), () => say(`Share this link: ${link}`));
      };
      if (!navigator.share) return copy();
      navigator.share({ title: room.title, text: `Join ${room.title}`, url: link }).catch((err) => { if (!err || err.name !== "AbortError") copy(); });
    };
    share.addEventListener("click", (e) => { if (e.detail) share.blur(); shareChat(); }, { signal });
    const aloneShare = button("foot-button foot-primary hc-alone-share", "Share link");
    aloneShare.addEventListener("click", (e) => { if (e.detail) aloneShare.blur(); shareChat(); }, { signal });
    const alone = make("div", "slab hc-alone", make("p", "hc-alone-head", "Just you so far"), make("p", "hc-alone-note", "Share the link to bring people in."), aloneShare);
    alone.hidden = true;
    // Requests and Room settings share one live switch, independent of the throw draft.
    const { input: openSwitch, label: openLabel } = stageSwitch("hc-room-mic", "Instantly approve new and pending requests to speak.");
    openSwitch.addEventListener("change", () => {
      if (!send("open", { on: openSwitch.checked }, paint)) paint();
    }, { signal });
    const inviteHead = make("strong", "", "A host invited you to speak"), startSpeaking = button("foot-button foot-primary", "Start speaking"), notNow = button("foot-button", "Not now");
    inviteHead.id = "hc-invite-head";
    const inviteNote = make("span", "hc-invite-note");
    inviteNote.setAttribute("role", "status");
    const invite = make("div", "slab hc-invite", inviteHead, inviteNote, make("span", "hc-invite-go", startSpeaking, notNow));
    Object.assign(invite, { hidden: true, tabIndex: -1 });
    invite.setAttribute("role", "dialog");
    invite.setAttribute("aria-labelledby", inviteHead.id);
    let inviteShown = false, inviteTimer = 0, triedInvite = false;
    // The stage has its own voice notice. In Messages keep the reason for a failed attempt on the card.
    const updateInviteNote = () => {
      const reason = triedInvite && invite.parentElement !== node && state.voice.notice;
      set(inviteNote, "textContent", reason || "You'll join muted. Unmute when you're ready.");
    };
    const send = (type, fields = {}, after = null) => {
      const id = chats.request(type, fields);
      if (!id) { say("Not connected. Try again in a moment."); return 0; }
      mine.set(id, after);
      return id;
    };
    const throws = BL.chatThrows.create({ list: space.parts.list, send, say, nameOf, signal });
    const settings = button("hc-room-settings", "");
    settings.setAttribute("aria-label", "Room settings");
    settings.title = "Room settings";
    settings.setAttribute("aria-haspopup", "dialog");
    settings.setAttribute("aria-expanded", "false");
    settings.append(icon("M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0"));
    settings.addEventListener("click", () => {
      if (popKind === "settings") return closePop();
      const body = make("div", "hc-room-options", openLabel);
      const items = [{ node: body }];
      if (room.chat.throws) {
        body.append(throws.settings);
        items.push({ node: throws.actions });
      }
      openPop("settings", settings, "Room settings", items, "dialog", false);
      if (room.chat.throws) throws.open(() => { if (pop.contains(body)) closePop(); });
      settings.setAttribute("aria-expanded", "true");
      openSwitch.focus({ preventScroll: true });
    }, { signal });
    startSpeaking.addEventListener("click", () => { triedInvite = true; joinVoice(); }, { signal });
    notNow.addEventListener("click", () => send("decline"), { signal });
    invite.addEventListener("keydown", (event) => { if (event.key === "Escape") { event.preventDefault(); send("decline"); } }, { signal });
    // The co-host offer card, while the visitor holds an offer (`you.request` "cohost"), on stage or not; `again` when it
    // came back as they left the stage. Accept makes them a co-host and, off stage, goes straight on to Join voice once the
    // server says they may (`autoSpeak`, as an open stage's invite does); a microphone that fails leaves them co-host,
    // and Join voice asks again. Not now frees the slot.
    const offerHead = make("strong", ""), offerNote = make("span", "hc-invite-note"), accept = button("foot-button foot-primary", "Accept"), offerNotNow = button("foot-button", "Not now");
    offerHead.id = "hc-offer-head";
    const offer = make("div", "slab hc-invite hc-offer", offerHead, offerNote, make("span", "hc-invite-go", accept, offerNotNow));
    Object.assign(offer, { hidden: true, tabIndex: -1 });
    offer.setAttribute("role", "dialog");
    offer.setAttribute("aria-labelledby", offerHead.id);
    let offerShown = false, offerAgain = false, offered = false, answering = 0;
    const answerOffer = (yes) => {
      if (answering) return;
      const onStage = state.voice.role === "speaker" || state.voice.busy;
      answering = send("cohostAnswer", { accept: yes }, (msg) => {
        answering = 0;
        if (!msg.ok && autoFor === "cohost") autoSpeak = "";
        paint();
      });
      if (!answering) return;
      if (yes && !onStage) { autoSpeak = "invited"; autoFor = "cohost"; autoTries = 0; }
      paint();
    };
    accept.addEventListener("click", () => answerOffer(true), { signal });
    offerNotNow.addEventListener("click", () => answerOffer(false), { signal });
    offer.addEventListener("keydown", (event) => { if (event.key === "Escape") { event.preventDefault(); answerOffer(false); } }, { signal });
    const foot = space.parts.foot;
    const ask = button("foot-button cloud-voice hc-ask", "Ask to speak"), end = button("foot-button hc-end hc-danger", "End chat"), leave = button("link hc-leave", "Leave chat");
    let asking = 0;
    // A request to speak the visitor pressed for: on an open stage its invite goes straight on to Start speaking
    // (`autoSpeak`: "asked" until the invite, "starting" as voice is joined, "joining" while it is, "done" after), and
    // the invite card shows only if that join could not start.
    // `autoFor`: what it waits on, an open stage's invite ("invite") or an accepted co-host offer ("cohost").
    let autoSpeak = "", autoTries = 0, autoFor = "invite";
    const askToSpeak = () => {
      autoSpeak = "asked";
      autoFor = "invite";
      autoTries = 0;
      return send("ask", {}, () => { asking = 0; paint(); });
    };
    ask.addEventListener("click", () => {
      if (asking) return;
      if (room?.you?.request === "asked") asking = send("cancel", {}, () => { asking = 0; paint(); });
      else asking = askToSpeak();
      paint();
    }, { signal });
    leave.addEventListener("click", () => goOut(leave), { signal });
    foot.join.after(ask, end, leave);

    // --- pop-ups: a tile's menu, the queue, a confirmation ---
    const pop = make("div", "hc-pop");
    pop.hidden = true;
    // The island HUD captures Escape before the focused control. Let each chat layer handle it first.
    for (const layer of [pop, invite, offer]) layer.setAttribute("data-own-escape", "");
    // The Requests panel opens in the panel's own flow, under the chat's bar, so it moves the roster down rather than
    // covering it; a tile's menu and a confirmation float by what opened them.
    const dock = make("div", "hc-dock");
    let linkPanel = null;
    let anchor = null, popKind = "", whys = 0, menuRow = null, menuRank = "";
    const closePop = (refocus = true) => {
      if (pop.hidden) return;
      pop.hidden = true;
      pop.replaceChildren();
      if (popKind === "queue") requests.setAttribute("aria-expanded", "false");
      if (popKind === "settings") settings.setAttribute("aria-expanded", "false");
      if (popKind === "links") { gameplay.links.setAttribute("aria-expanded", "false"); linkPanel = null; }
      popKind = "";
      menuRow = null;
      const to = anchor;
      anchor = null;
      if (refocus && to && to.isConnected) to.focus();
    };
    const place = () => {
      if (pop.hidden || !anchor || pop.parentNode === dock) return;
      if (!anchor.isConnected) return closePop(false);
      const participant = popKind === "settings" || popKind === "links" || pop.classList.contains("hc-participant") || (popKind === "handover" && !!space.parts.participant);
      if (matchMedia(participant ? "(max-width: 680px)" : "(max-width: 399px)").matches) { pop.style.removeProperty("top"); pop.style.removeProperty("left"); return; }
      const a = (anchor.closest(".chat-row") || anchor).getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
      if (participant) {
        const right = anchor.closest(".panel").getBoundingClientRect().right;
        const left = a.right + w + 16 <= right || a.left < w + 16 ? a.right + 8 : a.left - w - 8;
        pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, left))}px`;
        pop.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, a.top + (a.height - h) / 2))}px`;
        return;
      }
      pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, a.left + a.width / 2 - w / 2))}px`;
      pop.style.top = `${a.bottom + h + 8 > innerHeight ? Math.max(8, a.top - h - 6) : a.bottom + 6}px`;
    };
    // `items`: `{ label, run, primary, danger, cancel }` (danger: red, for what removes or ends; cancel: the menu's own way
    // out, at its foot); `heading` names it, `role` menu or dialog.
    const openPop = (kind, at, heading, items, role = "menu", focus = true, participant = null) => {
      closePop(false);
      anchor = at;
      popKind = kind;
      pop.classList.toggle("hc-participant", !!participant);
      pop.classList.toggle("hc-handover", kind === "handover");
      pop.classList.toggle("hc-settings", kind === "settings" || kind === "links");
      pop.classList.toggle("hc-confirm", kind === "confirm");
      pop.classList.toggle("hc-leave-options", kind === "leave");
      pop.setAttribute("role", participant ? "dialog" : role);
      pop.setAttribute("aria-label", heading);
      const slab = make("div", "slab hc-pop-slab");
      let group = slab;
      if (kind === "queue" || kind === "settings" || kind === "links" || participant) {
        const close = button(participant ? "hc-pop-close hc-pop-cancel" : "hc-pop-close", "×");
        close.setAttribute("aria-label", participant ? "Close participant menu" : kind === "settings" ? "Close room settings" : kind === "links" ? "Close voice links" : "Close requests");
        close.addEventListener("click", () => closePop());
        slab.append(make("div", "hc-pop-top", participant ? participant.head : make("p", "hc-pop-head", heading), close));
        if (participant) {
          if (participant.lob) slab.append(participant.lob);
          if (participant.volume) slab.append(participant.volume);
          if (items.some((item) => !item.cancel)) {
            group = make("div", "hc-participant-actions");
            group.setAttribute("role", "menu");
            group.setAttribute("aria-label", heading);
            slab.append(group);
          }
        }
      } else slab.append(make("p", "hc-pop-head", heading));
      for (const item of items) {
        if (participant && item.cancel) continue;
        if (item.node) { slab.append(item.node); continue; }
        const el = button(`foot-button${item.primary ? " foot-primary" : ""}${item.danger ? " hc-danger" : ""}${item.cancel ? " hc-pop-cancel" : ""}`, item.label);
        if (item.action?.type === "cohost" || item.action?.type === "handover") el.classList.add("hc-host-action");
        if (participant) el.prepend(participant.icon(item.action));
        if (role === "menu") el.setAttribute("role", "menuitem");
        if (item.name) el.setAttribute("aria-label", item.name);
        group.append(el);
        // Not open to the viewer now: kept in the menu, focusable, with the reason under it.
        if (item.disabled) {
          const why = make("p", "hc-pop-note hc-pop-why", item.reason);
          why.id = `hc-why-${++whys}`;
          el.setAttribute("aria-disabled", "true");
          el.setAttribute("aria-describedby", why.id);
          group.append(why);
          continue;
        }
        el.addEventListener("click", item.run);
      }
      pop.replaceChildren(slab);
      const docked = kind === "queue";
      pop.classList.toggle("hc-docked", docked);
      // Messages can own the stage controls. Keep confirmations with the triggering button.
      const home = !docked && at && at.closest && at.closest(".panel") || node;
      if (docked && pop.parentNode !== dock) dock.append(pop);
      else if (!docked && pop.parentNode !== home) home.append(pop);
      pop.hidden = false;
      place();
      if (focus) {
        const first = kind === "leave" ? ".hc-pop-cancel" : participant ? "button:not(.hc-pop-close, :disabled, [hidden] *), input[type=range]" : "button:not(.hc-pop-close, .hc-danger)";
        (pop.querySelector(first) || pop.querySelector("button"))?.focus({ preventScroll: true });
      }
    };
    // The private list lives only for this opening. The island camera and the chat tab can both
    // manage it, so a new host or moderation decision refreshes an open list. Refresh also reads personal pauses.
    gameplay.links.addEventListener("click", () => {
      if (popKind === "links") return closePop();
      const key = room?.you?.streamKey, connection = room?.connection;
      if (!key || !connection || rank !== "host") return;
      const status = make("p", "help", "Checking voice links…");
      status.setAttribute("role", "status");
      const refresh = button("foot-button", "Refresh");
      const list = make("div", "hc-link-list");
      const body = make("div", "hc-link-body", make("div", "hc-link-summary", status, refresh), list,
        make("p", "help", "Pausing stops invitations. People already in the chat stay. Manual joining is still available."));
      const pauseAll = button("foot-button", "Pause all"), resumeAll = button("foot-button foot-primary", "Resume all");
      const actions = make("div", "hc-settings-actions", pauseAll, resumeAll);
      openPop("links", gameplay.links, "Voice links", [{ node: body }, { node: actions }], "dialog", false);
      gameplay.links.setAttribute("aria-expanded", "true");
      pop.querySelector(".hc-pop-close").focus({ preventScroll: true });
      let busy = false, revision = -1, latest = 0;
      const render = data => {
        revision = data.revision;
        const focus = document.activeElement?.dataset.linkId, scroll = body.scrollTop;
        list.replaceChildren();
        let active = 0, paused = 0;
        for (const p of data.partners) {
          const display = clean(p.display, 50), login = clean(p.login, 39);
          const name = !login ? display : display && display.toLowerCase() !== login.toLowerCase()
            ? `${display} (@${login})` : "@" + login;
          const note = make("span", "help", p.removed ? "Removed from chat" : p.paused ? "Voice link paused" :
            !p.on ? "Paused by you" : p.unknown ? "Link status unknown" : "Invites on");
          const row = make("div", "hc-link-row", make("div", "", make("strong", "", name), note));
          if (!p.paused && !p.removed) {
            if (p.on) active++; else paused++;
            const action = button("foot-button", p.on ? "Pause" : "Resume");
            action.setAttribute("aria-label", action.textContent + " link with " + name);
            action.dataset.linkId = p.id;
            action.addEventListener("click", () => request({ id: p.id, on: !p.on }));
            row.append(action);
          }
          list.append(row);
        }
        const count = data.partners.length ? active + " of " + data.partners.length + " enabled" : "No mutual links";
        status.textContent = (data.partial ? "Some links unavailable. Try Refresh." : count) +
          (data.linked ? " · New links invited" : " · New links paused");
        // An individual choice can belong to a partner on a temporarily empty home.
        pauseAll.disabled = !active && !data.linked && !data.overrides;
        resumeAll.disabled = !paused && data.linked && !data.overrides;
        if (focus) ([...list.querySelectorAll("button")].find(b => b.dataset.linkId === focus) || refresh).focus({ preventScroll: true });
        body.scrollTop = scroll;
        place();
      };
      const request = (fields = {}) => {
        const all = fields.id === "all";
        if (linkPanel !== panel || busy && !all) return;
        const ticket = ++latest;
        busy = true;
        if (all) {
          pauseAll.disabled = resumeAll.disabled = true;
          status.textContent = fields.on ? "Resuming all links…" : "Pausing all links…";
        }
        body.setAttribute("aria-busy", "true");
        const done = answer => {
          if (linkPanel !== panel || ticket !== latest) return;
          busy = false;
          body.removeAttribute("aria-busy");
          const data = answer?.streamLinks;
          if (!answer?.ok || data?.key !== key || !Array.isArray(data.partners)) {
            pauseAll.disabled = resumeAll.disabled = false;
            status.textContent = "Couldn’t update links. Try Refresh.";
            revision = room.you?.linkRevision;
            return;
          }
          render(data);
        };
        if (!send("streamLinks", { key, ...fields }, done)) done(null);
      };
      const panel = linkPanel = () => {
        if (rank !== "host" || room?.zone !== "live" || room.you?.streamKey !== key || room.connection !== connection || state.audience.status !== "live" || gameplay.links.hidden)
          return closePop(false);
        if (revision !== room.you.linkRevision) request();
      };
      refresh.onclick = () => request();
      pauseAll.onclick = () => request({ id: "all", on: false });
      resumeAll.onclick = () => request({ id: "all", on: true });
      request();
    }, { signal });
    // On a phone the participant sheet's backdrop catches the tap before it can press a room control.
    pop.addEventListener("click", (event) => {
      if (event.target === pop && (menuRow || popKind === "settings" || popKind === "links")) closePop();
    }, { signal });
    // Keyboard users can switch from Room chat to The Commons without an outside pointer press.
    pop.addEventListener("focusout", (event) => {
      if (event.relatedTarget && !pop.contains(event.relatedTarget) && (menuRow || anchor?.closest(".chat-row"))) closePop(false);
    }, { signal });
    pop.addEventListener("keydown", (event) => {
      if (event.target.matches("option, select:is(:open)")) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); return closePop(); }
      if (event.target.tagName === "SELECT" || event.target.type === "range" || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
      const all = [...pop.querySelectorAll("button:not(:disabled, [hidden] *)")], at = all.indexOf(document.activeElement);
      if (!all.length) return;
      event.preventDefault();
      all[(at + (event.key === "ArrowDown" ? 1 : -1) + all.length) % all.length].focus();
    }, { signal });
    document.addEventListener("pointerdown", (event) => { if (!pop.hidden && !pop.contains(event.target) && !anchor?.contains(event.target)) closePop(false); }, { signal, capture: true });
    addEventListener("resize", place, { signal });
    // The chat's co-hosts here, longest-serving first (the chat's own order).
    const cohostsOf = () => people.filter((p) => p.rank === "cohost");
    let leaveAway = "";
    // A host's way out: they choose the co-host who hosts next, the chat is handed over (the server's `handover`), and
    // only once that is done do they leave. With no co-host there is no way out but End chat.
    // A co-host whose connection dropped is listed but not offered: handed the chat, they would leave it without a host
    // there until they came back. Connected co-hosts come first; with none, waiting or End chat is the way out.
    const leaveAsHost = (at, focus = true) => {
      const all = cohostsOf();
      if (!all.length) return;
      const next = [...all.filter((p) => !p.reconnecting), ...all.filter((p) => p.reconnecting)], any = !next[0].reconnecting;
      leaveAway = all.map((p) => p.id + (p.reconnecting ? "~" : "")).join();
      openPop("leave", at, any ? "Choose who hosts the chat after you leave."
        : next.length === 1 ? `${next[0].display} is reconnecting. Wait for them to come back, or end the chat.` : "Your co-hosts are reconnecting. Wait for one to come back, or end the chat.",
        [...next.map((p, i) => ({ label: `Make ${p.display} host and leave`, primary: any && i === 0, disabled: !!p.reconnecting, reason: "Reconnecting…",
          run: () => { closePop(); send("handover", { id: p.id }, (msg) => { if (msg && msg.ok) chats.leave(); }); } })),
        { label: "Cancel", cancel: true, run: () => closePop() }], "dialog", focus);
    };
    const confirm = (at, words, label, run, danger = false) => openPop("confirm", at, words, [{ label, primary: true, danger, run: () => { closePop(); run(); } }, { label: "Cancel", run: () => closePop() }], "dialog");
    const menu = (id, tile, given = null) => {
      const row = people.find((p) => p.id === id);
      if (!room || !row) return;
      // Ooga Chat's tiles name the Ooga; the island's pass only the id, so it is worked out the same way from the row:
      // its character, else a GitHub account's login (an unbundled contributor's Ooga is their login).
      const profile = given || row.character || (typeof row.id === "string" && row.id.startsWith("gh:") ? row.login : null) || null;
      const chat = room.chat || {}, slots = (Array.isArray(chat.cohosts) ? chat.cohosts.length : 0) + (Array.isArray(chat.offers) ? chat.offers.length : 0);
      const items = actionsFor({ id: me, rank, slots }, row);
      // Their Character Profile (character-profile.js), first, wherever the page offers profiles.
      const view = profile && BL.profileOpen ? [{ label: "View profile", run: () => { closePop(); BL.profileOpen(profile, { participantId: id }); } }] : [];
      if (!items.length && !hasControls(row, me, chat.throws?.enabled)) return view[0]?.run();
      const participant = space.parts.participant?.(row, tile);
      if (participant) participant.lob = throws.menu(row, closePop);
      if (!items.length && !participant?.volume && participant?.lob?.hidden !== false) return;
      openPop(`menu:${id}`, tile, row.display, [...view, ...items.map((a) => ({ action: a, label: a.label, disabled: a.disabled, reason: a.reason, danger: a.type === "remove", run: () => {
        const fields = { id, ...(a.on === undefined ? {} : { on: a.on }), ...(a.approve === undefined ? {} : { approve: a.approve }) };
        if (a.type === "handover") {
          // Cancel takes focus so a second Enter cannot transfer the room. Keep watching both ranks.
          openPop("handover", tile, `Make ${row.display} the host?`, [
            { node: make("p", "hc-pop-note", "You'll stay in the room as a co-host and can no longer manage other co-hosts.") },
            { label: "Cancel", run: () => closePop() },
            { label: a.label, primary: true, run: () => { closePop(); send(a.type, fields); } }
          ], "dialog");
          menuRow = row;
          menuRank = rank;
          return;
        }
        if (a.confirm) return confirm(tile, a.confirm, a.label, () => send(a.type, fields), a.type === "remove");
        closePop();
        send(a.type, fields);
      } })), { label: "Cancel", cancel: true, run: () => closePop() }], "menu", true, participant);
      menuRow = row;
      menuRank = rank;
    };
    space.setMenu(menu);
    const queue = () => people.filter((p) => p.request === "asked").sort((a, b) => a.askedAt - b.askedAt);
    // Who its hosts removed, for a host or co-host (the server's `removed` list, earliest first): Allow back lets them in.
    let removed = [], queued = "";
    // Drawn again only when who waits changes; the focus moves only on opening, or when the row that held it went.
    const openQueue = (opening = true) => {
      const waiting = queue(), now = [rank, ...waiting, ...removed].map((p) => p.id ? `${p.id} ${p.display}` : p).join();
      if (!opening && now === queued) return;
      queued = now;
      const held = !opening && pop.contains(document.activeElement), heldSwitch = document.activeElement === openSwitch;
      // A row: the person's face (their portrait, else their initial), their name, then its buttons.
      const rowOf = (p, ...buttons) => {
        const face = make("span", "hc-queue-face"), name = make("span", "hc-queue-name", p.display);
        paintFace(face, p, false);
        name.title = p.display;
        return make("div", "hc-queue-row", face, name, ...buttons);
      };
      // Keep the name in the accessible label as well as in the row.
      const decision = (p, approve) => {
        const label = approve ? "Approve" : "Decline", words = label + " " + p.display;
        const b = button(approve ? "foot-button hc-approve" : "foot-button hc-decline", label);
        b.setAttribute("aria-label", words);
        b.title = words;
        b.addEventListener("click", () => send("answer", { id: p.id, approve }));
        return b;
      };
      const back = removed.length ? [{ node: make("p", "hc-pop-section", `Removed · ${removed.length}`) }, ...removed.map((p) => {
        const allow = button("foot-button hc-allow", "Allow back");
        allow.setAttribute("aria-label", `Allow ${p.display} back`);
        allow.addEventListener("click", () => send("allow", { id: p.id }, (msg) => { if (msg.ok) say(`${p.display} can join again`); }));
        const row = rowOf(p, allow);
        row.classList.add("hc-queue-removed");
        return { node: row };
      })] : [];
      openPop("queue", requests, "Requests to speak", [...rank === "host" ? [{ node: openLabel }] : [], ...waiting.length
        ? waiting.map((p) => ({ node: rowOf(p, decision(p, true), decision(p, false)) }))
        : [{ node: make("p", "hc-pop-note", "No requests right now.") }], ...back], "dialog", opening);
      requests.setAttribute("aria-expanded", "true");
      if (heldSwitch && rank === "host") openSwitch.focus({ preventScroll: true });
      else if (held && !pop.contains(document.activeElement)) (pop.querySelector("button:not(.hc-pop-close)") || requests).focus();
    };
    requests.addEventListener("click", () => popKind === "queue" ? closePop() : openQueue(true), { signal });
    end.addEventListener("click", () => confirm(end, "End this chat for everyone?", "End chat", () => send("end"), true), { signal });

    // What the chat says: notices, answers to this page's own requests, and changes of role.
    const off = chats.hear((msg) => {
      if (msg.type === "throws") return throws.receive(msg);
      if (msg.type === "result") {
        if (!mine.has(msg.requestId)) return;
        const after = mine.get(msg.requestId);
        mine.delete(msg.requestId);
        if (!msg.ok) say((REFUSED[msg.error?.code] || (() => "That didn't work. Try again."))(msg.error?.retryAfter));
        after?.(msg);
        return;
      }
      if (msg.type === "removed") {
        removed = parseRemoved(msg.list);
        return paint();
      }
      // An invite from an open stage to a request the visitor pressed for: voice is joined as soon as `you` says it may.
      if (msg.kind === "invited" && msg.open && autoSpeak === "asked") { autoSpeak = "invited"; return paint(); }
      // A co-host offer: the card says so; `again` when it came back as they left the stage.
      if (msg.kind === "cohost_offer") { offerAgain = msg.again === true; return paint(); }
      if (msg.kind === "asked") {
        if (!asked.includes(msg.id)) asked.push(msg.id);
        if (people.some((p) => p.id === msg.id)) askedNames.set(msg.id, nameOf(msg.id));
        if (!askedTimer) askedTimer = setTimeout(flushAsked, Math.max(0, askedAt + ASKED_MS - Date.now()));
        return;
      }
      const text = noticeText(msg, me, nameOf);
      // A chat that ended or removed the visitor says so once: its notice, then its socket's close.
      if (msg.left && Date.now() - (said.get(text) || -Infinity) < SHOWN_MS) return;
      say(text);
    });

    // Where everything stands, from the app's state.
    const paint = () => {
      const r = room, you = r?.you || {}, speaker = state.voice.role === "speaker" || state.voice.busy;
      const may = you.speak === "eligible" || you.speak === "pending" || you.speak === "active" || !!state.voice.elsewhere;
      // The host stays on the stage while hosting. A host and co-hosts always count as
      // speakers, and handing the chat over or ending it is how a host steps down.
      const hosting = you.rank === "host";
      if (r || !pageVoice) {
        // Joining or recovering keeps its progress action. A host can retry a failed microphone
        // but cannot leave the stage while hosting.
        foot.join.hidden = !r || !speaker && !may || hosting && state.voice.role === "speaker";
        foot.mute.hidden = !r || state.voice.role !== "speaker";
      }
      ask.hidden = !r || speaker || may;
      const open = !!r?.chat?.open;
      set(ask, "textContent", you.request === "asked" ? "Cancel request" : open ? "Speak now" : "Ask to speak");
      openTag.hidden = !open;
      set(openSwitch, "checked", open);
      set(ask, "disabled", !!asking || !state.device.online || !r?.you);
      attr(ask, "aria-pressed", String(you.request === "asked"));
      end.hidden = !r || you.rank !== "host";
      // A host leaves only by handing the chat to a co-host (`leaveAsHost`); with none, End chat is the way out.
      const stuck = hosting && !cohostsOf().length;
      leave.hidden = !r || stuck;
      if (popKind === "leave" && (!hosting || stuck)) closePop(false);
      // The picker follows its co-hosts: one reconnecting, back or gone is offered or not as it stands now.
      else if (popKind === "leave" && cohostsOf().map((p) => p.id + (p.reconnecting ? "~" : "")).join() !== leaveAway) leaveAsHost(anchor, false);
      const manager = !!LEVEL[you.rank];
      settings.hidden = !hosting || browsing || !r?.chat;
      if (settings.hidden && popKind === "settings") closePop(false);
      requests.hidden = !r || !manager;
      if (manager) {
        const n = queue().length;
        set(requestsWord, "textContent", n ? "Requests " : "Requests");
        set(requestsBadge, "textContent", n ? String(n) : "");
        set(requestsBadge, "hidden", !n);
        set(requests, "title", n ? `Requests to speak: ${n} waiting` : "Requests to speak");
      }
      if (!manager && popKind === "queue") closePop(false);
      if (popKind === "queue") openQueue(false);
      if (menuRow) {
        const row = people.find((p) => p.id === menuRow.id);
        if (!row || row.reconnecting !== menuRow.reconnecting || rank !== menuRank || row.role !== menuRow.role || row.rank !== menuRow.rank ||
            row.request !== menuRow.request || row.muted !== menuRow.muted) closePop(false);
      }
      // The invite card, while invited, until its time runs out (the server says so too).
      set(startSpeaking, "disabled", state.voice.busy || you.speak !== "eligible");
      const invited = !!r && you.request === "invited" && !speaker && (you.inviteUntil || Infinity) > Date.now();
      // What an automatic join waits on: an open stage's invite, or the co-hosting just accepted off stage.
      const waited = autoFor === "cohost" ? you.rank === "cohost" && !speaker : invited;
      if (autoSpeak === "invited" && waited && you.speak === "eligible") {
        autoSpeak = "starting";
        // After this paint: joining voice paints again on its own. A join that could not start yet (the voice controller
        // hears `you` a moment after the request's answer) is tried again on the next paint, a few times at most.
        Promise.resolve().then(() => {
          joinVoice();
          if (autoSpeak !== "starting") return;
          autoSpeak = ++autoTries < 3 ? "invited" : "done";
          if (autoSpeak === "done") paint();
        });
      } else if (autoSpeak === "starting" && state.voice.busy) autoSpeak = "joining";
      else if (autoSpeak === "joining" && !state.voice.busy) autoSpeak = "done";
      invite.hidden = !invited || autoSpeak === "invited" || autoSpeak === "starting" || autoSpeak === "joining";
      if (!invite.hidden) foot.join.hidden = true; // Start speaking is the only way to accept.
      if (you.request !== "invited") triedInvite = false;
      if (!invite.hidden) updateInviteNote();
      clearTimeout(inviteTimer);
      if (invited && you.inviteUntil) inviteTimer = setTimeout(paint, you.inviteUntil - Date.now() + 50);
      if (!invite.hidden && !inviteShown) focusInvitation(startSpeaking, invite);
      inviteShown = !invite.hidden;
      // The co-host offer card, while the offer stands.
      const holding = !!r && you.request === "cohost";
      if (offered && !holding) offerAgain = false;
      offered = holding;
      offer.hidden = !holding;
      set(offerHead, "textContent", offerAgain ? "You left the stage. Rejoin as co-host?" : "Become a co-host?");
      set(offerNote, "textContent", speaker ? "You can manage speakers and requests. You stay on stage." : "You can manage speakers and requests. You’ll join muted.");
      set(accept, "disabled", !!answering || !state.device.online);
      set(offerNotNow, "disabled", !!answering);
      if (!offer.hidden && !offerShown) focusInvitation(accept, offer);
      offerShown = !offer.hidden;
    };
    // Back on the stage after a sign-out (or a reload): while the visitor speaks in a chat this tab keeps which chat,
    // the account and whether the microphone was muted (sessionStorage, which a sign-in's redirect keeps); signed out,
    // it stays BACK_MS, the server's hold on a host's or speaker's place (HOST_HOLD_MS, STAGE_HOLD_MS in
    // worker/src/chat-roles.js), and rejoining that chat as that account within it joins voice by itself, muted or live
    // as it was. Leave voice, Leave chat, End chat, another chat, being moved to listener, removed or the chat ending
    // forget it. `returning` is a return under way: its step ("join", "joining") and whether it was live.
    const BACK_KEY = "ooga-chat-voice-back", BACK_MS = 60 * 1000, BACK_FRESH_MS = 10 * 1000;
    // `signingOut`: a Sign out under way (`signOutFrom`), whose leaving the chat on its way out keeps the return.
    let returning = null, kept = null, signingOut = 0;
    const keep = (value) => {
      kept = value;
      try { if (value) sessionStorage.setItem(BACK_KEY, JSON.stringify(value)); else sessionStorage.removeItem(BACK_KEY); } catch { /* storage off: no return */ }
    };
    const keptBack = () => {
      if (kept) return kept;
      try { kept = JSON.parse(sessionStorage.getItem(BACK_KEY) || "null"); } catch { kept = null; }
      return kept;
    };
    // Speaking as the page goes (signed out, which takes the panel away on the island, or a reload): the hold starts now.
    const stamp = () => {
      const k = keptBack();
      if (k && (!state?.room || state.room.id === k.chat)) keep({ ...k, at: Date.now() });
    };
    const rememberVoice = (next, was) => {
      const v = next.voice || {}, who = next.session?.identity.participant || null, now = Date.now();
      if (next.room && next.session && v.role === "speaker" && !v.busy) {
        const k = keptBack();
        if (!k || k.chat !== next.room.id || k.who !== who || k.muted !== !!v.muted || now - k.at >= BACK_FRESH_MS) keep({ chat: next.room.id, who, muted: !!v.muted, at: now });
        return;
      }
      const k = keptBack();
      if (!k || returning) return;
      if (!next.session) signingOut = 0;
      // A Sign out stops the microphone before it leaves the chat: nothing it does on its way out forgets the return.
      if (signingOut && Date.now() < signingOut) { if (!next.room) stamp(); return; }
      // Signed out with the chat: the hold starts now. Anything else that ends speaking forgets it.
      if (!next.session && was && was.id === k.chat) stamp();
      // Left that chat (Leave chat, End chat, removed, ended, another chat), or stopped speaking in it (Leave voice, moved
      // to listener): the return is forgotten. The list after signing back in leaves it be.
      else if (next.session && was && was.id === k.chat && (!next.room || next.room.id !== k.chat || v.role !== "speaker" && !v.busy)) keep(null);
    };
    addEventListener("pagehide", () => { if (state?.room && state.voice?.role === "speaker") stamp(); }, { signal });
    const update = (next) => {
      const before = room;
      if (me && me !== next.session?.identity.participant && starter.node.open) starter.close();
      state = next;
      const voiceNotice = !toast && next.room && next.room.zone === "live" && next.voice ? next.voice.notice || "" : "";
      if (voiceNotice !== voiceSaid) { voiceSaid = voiceNotice; say(voiceNotice); }
      const was = room;
      room = next.room && next.session ? next.room : null;
      if (!room || !was || room.id !== was.id) browsing = false;
      if (joinAfter && (!room || room.id !== joinAfter.from)) {
        const { entry } = joinAfter;
        joinAfter = null;
        if (!room && next.session) Promise.resolve().then(() => chats.open(entry));
      }
      // Signed out: the list, a preview and Start a chat go with the account, and the chats it was shown are forgotten.
      if (!next.session) {
        entries = null; readAt = -Infinity;
        again.hidden = true;
        set(listNote, "textContent", "");
        starter.close();
        if (preview.open) { previewFrom = null; preview.close(); }
      }
      if (room !== was) { closePop(false); asked.length = 0; askedNames.clear(); clearTimeout(askedTimer); askedTimer = 0; mine.clear(); asking = 0; removed = []; autoSpeak = ""; autoFor = "invite"; offerAgain = false; offered = false; answering = 0; }
      if (!was && room) { readAt = -Infinity; }
      me = next.session?.identity.participant || null;
      rank = room?.you?.rank || "";
      voiceBar.hidden = !room || rank !== "host" || room.zone !== "none" || browsing;
      goLive.disabled = !room?.connection || next.audience.status !== "live";
      if (room?.zone === "live" && room.linkSpeakers !== undefined) delete room.linkSpeakers;
      starter.sync(room, rank);
      gameplay.update(next.voice.playbackHeld && !room?.studio ? null : room, rank);
      linkPanel?.();
      if (transfer) {
        move.hidden = !room || browsing || next.voice.role !== "listener" || rank === "host";
        if (was !== room || (transfer.hosting ? rank !== "host" : next.voice.role !== "listener")) transfer.cancel();
      }
      people = next.audience.list;
      throws.update(room, me);
      // Rejoined the chat it was speaking in within the hold: voice comes back by itself, as it was.
      if (room && room !== was && !room.listener && !returning && !next.voice.playbackHeld) {
        const k = keptBack();
        if (k && k.chat === room.id && k.who === me && Date.now() - k.at < BACK_MS) returning = { step: "join", live: !k.muted, chat: room.id };
      }
      if (returning && (!room || room.id !== returning.chat)) returning = null;
      if (returning && room.you) {
        const v = next.voice;
        if (returning.step === "join") {
          // Speaking already, or on its way (the voice coming back by itself): wait for it to settle before unmuting.
          if (v.busy) returning.step = "busy";
          else if (v.role === "speaker") returning.step = "joined";
          else if (room.you.speak === "eligible" && !v.busy) { returning.step = "joining"; returning.until = Date.now() + 10 * 1000; if (room.id !== wantSpeak) Promise.resolve().then(joinVoice); }
          else if (room.you.speak !== "eligible" && room.you.speak !== "pending") { returning = null; keep(null); }
        // A join starts a moment after it is asked for: refused, it never does, and the return gives up.
        } else if (returning.step === "joining") returning.step = v.busy ? "busy" : v.role === "speaker" ? "joined" : Date.now() > returning.until ? "failed" : "joining";
        else if (returning.step === "busy" && !v.busy) returning.step = v.role === "speaker" ? "joined" : "failed";
        if (returning && returning.step === "joined") {
          const live = returning.live;
          returning = null;
          if (live && v.muted && mute) Promise.resolve().then(mute);
        } else if (returning && returning.step === "failed") returning = null;
      }
      rememberVoice(next, before);
      // Joined as a speaker: once the chat's snapshot says where the visitor stands, they ask (or, allowed already, speak).
      if (room?.listener && room !== was) wantSpeak = "";
      if (room && room.id === wantSpeak && room.you) {
        wantSpeak = "";
        if (room.you.speak === "eligible") Promise.resolve().then(joinVoice);
        else asking = askToSpeak();
      }
      set(roomTitle, "textContent", room ? room.title : "");
      set(roomTitle, "title", room ? room.title : "");
      const speaking = people.reduce((n, p) => n + (p.role === "speaker" ? 1 : 0), 0);
      set(speakers, "textContent", String(speaking));
      set(listenersTotal, "textContent", String(people.length - speaking));
      bar.hidden = !room || browsing;
      set(share, "hidden", !room || browsing);
      // Alone in the chat (only the visitor's own tile): an invitation to share it, in the roster's empty room.
      set(alone, "hidden", !room || browsing || people.length > 1);
      // In a chat its bar (Back to chats, its title) takes the panel title's own line in place of the carved name.
      if (room && bar.parentNode !== head) (head.querySelector(":scope > h2, :scope > h3") || head.firstChild).after(bar);
      list.hidden = !!room && !browsing || !next.session;
      // The app says the panel is in a chat; browsing, the list stands over it, the chat's land off its title.
      if (room) {
        node.dataset.space = browsing ? "list" : "on";
        if (zoneTag) { if (browsing) { zoneTag.textContent = ""; zoneTag.title = ""; } else tagged(zoneTag, room.zone, labels); }
      }
      paint();
      if (!room || browsing) drawList();
      watch();
    };
    let observing = false;
    const attach = () => {
      if (observing || !node.parentElement) return;
      observing = true;
      observer.observe(node.parentElement, { attributes: true, attributeFilter: ["hidden"] });
    };
    head.after(bar, dock, noticeHost, list);
    // The Requests button stands in the panel's title, right of the zone tag.
    const zoneTag = head.querySelector(".panel-chip");
    if (zoneTag) zoneTag.after(requests); else head.append(requests);
    // Share right of Requests, for everyone in the chat.
    share.hidden = true;
    settings.hidden = true;
    requests.after(settings, share);
    space.parts.list.after(alone);
    node.append(starter.node, preview);
    // Messages replaces the stage on phones. Move the same cards with their current timers and actions.
    const invitationsBefore = (before = space.parts.footRow) => {
      if (offer.nextSibling === before) return;
      before.before(invite, offer);
      if (!invite.hidden) updateInviteNote();
    };
    const focusInvitation = (action, card) => {
      const active = document.activeElement;
      if (active?.closest("[role=dialog], dialog")) return;
      if (active?.matches("input, textarea")) {
        // In a short drawer the card can land below the field. Reveal it without taking the cursor.
        if (card.parentElement.contains(active)) card.scrollIntoView({ block: "nearest" });
        return;
      }
      (action.disabled ? card : action).focus();
    };
    invitationsBefore();
    node.append(pop);
    const dispose = () => {
      if (state?.room && state.voice?.role === "speaker") stamp();
      if (transfer) { transfer.cancel(); move.remove(); }
      listeners.abort();
      observer.disconnect();
      clearInterval(timer);
      clearTimeout(shownTimer);
      clearTimeout(askedTimer);
      clearTimeout(inviteTimer);
      clearInterval(previewTimer);
      throws.dispose();
      previewTiles.dispose();
      off();
      space.setMenu(null);
      for (const el of [bar, dock, noticeHost, list, invite, offer, pop, ask, end, leave, requests, settings, share, alone, voiceBar, starter.node, preview]) el.remove();
    };
    // Sign out from any footer (`go` signs out): a host is asked first, in the panel pressed from, since signing out leaves
    // the chat with them gone, a co-host taking it over after HOST_HOLD_MS (worker/src/chat-roles.js) or, with none, the
    // chat ending then unless they come back; anyone else signs out at once.
    const signOutFrom = (at, go) => {
      const out = () => { signingOut = Date.now() + 15 * 1000; if (state?.room && state.voice?.role === "speaker") stamp(); go(); };
      if (!room || rank !== "host") return out();
      confirm(at, cohostsOf().length ? "Sign out? You'll leave your chat, and a co-host takes it over in about a minute."
        : "Sign out? Your chat ends in about a minute unless you sign back in.", "Sign out", out, true);
    };
    return { setupLive: (called, linked, openMic) => starter.open(state.session.identity.display, "live", called, null, linked, openMic), update: (next) => { attach(); update(next); }, redraw, preview: showPreview, showRoom() { if (browsing) browse(false); }, invitationsBefore, signOutFrom, dispose };
  };
  BL.chatHosts = { shareUrl, create, streamInvite, startDialog, icon, ZONE_NAMES, ZONE_TAGS, OC_MODES, tagged, rosterZone, order, parseRemoved, parsePreview, parseEntry, parseList, canModerate, authorMenus, actionsFor, noticeText, joinNames, REFUSED, STARTS, LIST_MS, ASKED_MS, COHOST_SLOTS };
})();
