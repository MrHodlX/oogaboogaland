// Ooga Chat's roster as circles, the island's (cloud-panel.js) and Ooga Chat's alike (#656): everyone in an outdoor zone,
// as many to a row as fit at 76 px or more a column, in the order the caller hands them (speakers first), the whole list scrolling in its slab. A tile is a
// portrait (a picture, or the native Ooga face when there is none or it fails, asked for once) carrying a speaker's
// source ring (green from the island, purple from Ooga Chat) and a raised hand or reaction, then
// the name on one line, cut short with its whole self in the title; then
// the role, a speaker's voice mark first. Reads nothing at load but window.BL, so Ooga Chat shares it.
// `create(list, { mic(id), menu(id, tile), lower() })` takes the <ul>, what a press on a voice mark does and, optionally,
// on a portrait or Enter or Space on a focused tile (a hosted chat's tile menu) and on a raised hand whose tile says
// `lower`, the visitor's own (it returns whether the hand comes down); any other hand's press is its portrait's. Returns:
//   draw(items, describe)  one pass in the list's order: `describe(item, tile)` writes each item into one scratch tile
//                          ({ id, display, role, source, face, look, hand, lower, self, micDisabled, micPressed, micWords, and
//                          and a hosted chat's `rank` and `request` as `data-` attributes, `chat` saying "speaking",
//                          and `reconnecting`: a dropped one's tile dimmed in its place, Reconnecting… for its role).
//                          A tile's nodes are kept by id, only changed fields are written, a tile moves only when out
//                          of place, and one whose item has gone is dropped with its picture cancelled
//   repaint(describe)      the speakers' tiles again, from the items they were drawn from (a microphone's state changes
//                          far more often than the list, and only speakers have one)
//   prune(keep)            drops every tile whose id `keep(id)` refuses, cancelling its picture (for a list that changed
//                          while hidden, which is drawn again only once shown)
//   pop(id, emoji)         a reaction over that tile's centre, as Online Oogas' rows show one (reaction-bar.js `pop`): the
//                          newest replaces the one before
//   clear()                every tile gone (a sign-out)
//   count                  the tiles kept
//   dispose()
// The list has one tab stop: the arrow keys, Home and End move through the tiles, up and down a row of the grid at a
// time; a speaker's voice mark is a button of its own. No timers, no frame work.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const set = (el, key, value) => { if (el[key] !== value) el[key] = value; };
  const attr = (el, key, value) => { if (el.getAttribute(key) !== value) el.setAttribute(key, value); };
  const make = (tag, className, ...children) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    for (const child of children) el.append(child);
    return el;
  };
  const button = (className, text) => {
    const el = make("button", className, text);
    el.type = "button";
    return el;
  };
  const create = (list, { mic = () => {}, menu = null, lower = () => false } = {}) => {
    const tiles = new Map();
    const tile = { id: "", display: "", role: "listener", source: "", face: "", look: "", hand: "", lower: false, self: false, micDisabled: true, micPressed: false, micWords: "", rank: "", request: "", chat: false, reconnecting: false };
    let mark = 0, current = null;
    const build = (id) => {
      const li = make("li", "cloud-tile"), face = make("span", "cloud-face"), portrait = make("span", "cloud-portrait");
      const react = make("span", "cloud-react"), hand = make("button", "cloud-hand"), name = make("span", "cloud-name");
      const popped = make("span", "cloud-pop");
      const text = make("span", "cloud-name-text"), role = make("span", "cloud-role");
      const voice = make("button", "roster-voice cloud-mic"), word = make("span", "");
      voice.type = hand.type = "button";
      voice.append(BL.nativeIcons.voice());
      popped.hidden = true;
      popped.setAttribute("aria-hidden", "true");
      react.append(hand, popped);
      // An open request's badge (chat-hosts.css `.cloud-badge`, shown by the tile's `data-request`): an outlined microphone
      // for one who asked or was invited to speak, an outlined star for a co-host offer. The tile's label says it in words.
      const badge = make("span", "cloud-badge");
      badge.setAttribute("aria-hidden", "true");
      badge.innerHTML = '<svg viewBox="0 0 24 24"><path class="badge-mic" d="M12 3.5a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0V6A2.5 2.5 0 0 1 12 3.5zM7 11a5 5 0 0 0 10 0M12 16v3.5"/><path class="badge-star" d="M12 3.8l2.4 5 5.4.6-4 3.7 1.1 5.4L12 15.8l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/></svg>';
      face.append(portrait, react, badge);
      name.append(text);
      role.append(voice, word);
      li.dataset.id = id;
      li.tabIndex = -1;
      li.append(face, name, role);
      return { li, portrait, react, hand, text, voice, word, item: null, img: null, url: null, popped, reacting: null, mark: 0, lv: -1 };
    };
    const ooga = (entry) => entry.portrait.replaceChildren(BL.nativeIcons.svg("roster"));
    const cancel = (entry) => {
      if (!entry.img) return;
      entry.img.onerror = null;
      entry.img.removeAttribute("src");
      entry.img = null;
    };
    const picture = (entry, url) => {
      if (entry.url === url) return;
      entry.url = url;
      cancel(entry);
      if (!url) return ooga(entry);
      const img = make("img", "");
      img.alt = "";
      img.decoding = "async";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => {
        if (entry.img !== img) return;
        entry.img = null;
        ooga(entry);
      };
      img.src = url;
      entry.img = img;
      entry.portrait.replaceChildren(img);
    };
    const paint = (entry) => {
      const t = tile, speaker = t.role === "speaker", source = speaker ? t.source : "";
      if (entry.li.dataset.self !== String(t.self)) entry.li.dataset.self = String(t.self);
      if (entry.li.dataset.role !== t.role) entry.li.dataset.role = t.role;
      if (entry.li.dataset.source !== source) entry.li.dataset.source = source;
      set(entry.text, "textContent", t.display);
      set(entry.text, "title", t.display);
      // A host's or co-host's rank is its label, on stage or not (docs/ooga-chat-hosts.md); everyone else's, their role.
      set(entry.word, "textContent", t.reconnecting ? "Reconnecting…" : t.rank === "host" ? "Host" : t.rank === "cohost" ? "Co-host" : speaker ? "Speaker" : "Listener");
      if ((entry.li.dataset.reconnecting || "") !== (t.reconnecting ? "true" : "")) { if (t.reconnecting) entry.li.dataset.reconnecting = "true"; else delete entry.li.dataset.reconnecting; }
      picture(entry, t.face);
      BL.reactionPolicy.show(entry.hand, t.hand);
      const up = !t.hand ? "" : t.lower ? BL.reactionPolicy.lowerWords(t.hand) : `${t.display} has ${BL.reactionPolicy.name(t.hand)} up`;
      set(entry.hand, "hidden", !t.hand);
      set(entry.hand, "disabled", !t.lower);
      set(entry.hand, "title", up);
      attr(entry.hand, "aria-label", up);
      set(entry.voice, "hidden", !speaker || t.reconnecting);
      if (speaker) {
        BL.nativeIcons.setVoiceLook(entry.voice, t.look);
        attr(entry.voice, "aria-pressed", String(t.micPressed));
        set(entry.voice, "disabled", t.micDisabled);
        attr(entry.voice, "aria-label", t.micWords);
        set(entry.voice, "title", t.micWords);
      }
      if ((entry.li.dataset.rank || "") !== t.rank) entry.li.dataset.rank = t.rank;
      if ((entry.li.dataset.request || "") !== t.request) entry.li.dataset.request = t.request;
      const where = speaker ? t.chat ? "speaking" : source === "world" ? "speaking from the island" : "speaking from Ooga Chat" : "listening";
      attr(entry.li, "aria-label", `${t.display}${t.self ? " (you)" : ""}${t.rank ? `, ${t.rank === "cohost" ? "co-host" : t.rank}` : ""}, ${where}${t.reconnecting ? ", reconnecting" : speaker && t.look === "muted" ? ", muted" : ""}${t.request === "cohost" ? ", invited to co-host" : t.request ? `, ${t.request} to speak` : ""}`);
    };
    const drop = (id, entry) => {
      cancel(entry);
      if (entry.reacting) { entry.reacting.cancel(); entry.reacting = null; }
      entry.li.remove();
      tiles.delete(id);
    };
    const draw = (items, describe) => {
      mark++;
      const active = document.activeElement, held = active && active.parentElement === list ? active : null;
      let i = 0;
      for (const item of items) {
        tile.lower = false;
        describe(item, tile);
        let entry = tiles.get(tile.id);
        if (!entry) tiles.set(tile.id, entry = build(tile.id));
        entry.mark = mark;
        entry.item = item;
        paint(entry);
        const at = list.children[i];
        if (at !== entry.li) list.insertBefore(entry.li, at || null);
        i++;
      }
      for (const [id, entry] of tiles) if (entry.mark !== mark) drop(id, entry);
      if (!tiles.has(current)) current = list.children.length ? list.children[0].dataset.id : null;
      for (const [id, entry] of tiles) set(entry.li, "tabIndex", id === current ? 0 : -1);
      if (held && held.parentElement === list && document.activeElement !== held) held.focus({ preventScroll: true });
    };
    const repaint = (describe, portraits = false) => {
      for (const entry of tiles.values()) if (portraits || entry.li.dataset.role === "speaker") {
        tile.lower = false;
        describe(entry.item, tile);
        paint(entry);
      }
    };
    // The speakers' voice marks' levels (style.css `--lv`), from the page's meter read (`level(id)`, 0 to 1), each written
    // only when it moves by a step a tile can show.
    const levels = (level) => {
      for (const [id, entry] of tiles) {
        if (entry.voice.hidden) continue;
        const v = Math.round(level(id) * 20) / 20;
        if (entry.lv !== v) { entry.lv = v; entry.voice.style.setProperty("--lv", String(v)); }
      }
    };
    const prune = (keep) => {
      for (const [id, entry] of tiles) if (!keep(id)) drop(id, entry);
    };
    const pop = (id, emoji) => {
      const entry = tiles.get(id);
      if (!entry || !entry.li.isConnected) return;
      if (entry.reacting) entry.reacting.cancel();
      BL.reactionPolicy.show(entry.popped, emoji); entry.popped.hidden = false;
      const run = entry.reacting = BL.reactionBar.pop(entry.popped);
      run.onfinish = () => {
        if (entry.reacting !== run) return;
        entry.reacting = null; entry.popped.hidden = true;
      };
    };
    const clear = () => {
      for (const [id, entry] of tiles) drop(id, entry);
      current = null;
    };
    // A row of the grid is as many tiles as it lays out across.
    const columns = () => Math.max(1, getComputedStyle(list).gridTemplateColumns.split(" ").length);
    const onKey = (event) => {
      const from = event.target;
      if (from.parentElement !== list) return;
      if (menu && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); return menu(from.dataset.id, from); }
      const items = list.children, at = Array.prototype.indexOf.call(items, from);
      const step = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" ? -columns() : event.key === "ArrowDown" ? columns() : 0;
      const to = step ? items[Math.max(0, Math.min(items.length - 1, at + step))] : event.key === "Home" ? items[0] : event.key === "End" ? items[items.length - 1] : null;
      if (!to) return;
      event.preventDefault();
      from.tabIndex = -1;
      to.tabIndex = 0;
      current = to.dataset.id;
      to.focus();
    };
    const onFocus = (event) => {
      if (event.target.parentElement === list) current = event.target.dataset.id;
    };
    const onClick = (event) => {
      const button = event.target.closest(".cloud-mic"), li = button && button.closest(".cloud-tile");
      if (li && !button.disabled) mic(li.dataset.id);
      // Only the visitor's own hand takes a press (style.css). From the keyboard the focus goes to the tile, as the hand goes.
      const hand = event.target.closest(".cloud-hand");
      if (hand) {
        if (lower() && !event.detail) hand.closest(".cloud-tile").focus({ preventScroll: true });
        return;
      }
      if (event.target.closest(".oc-volume-toggle")) return;
      const face = menu && (event.target.closest(".cloud-face") || event.target.closest('[data-space="on"] .cloud-name'));
      if (face && list.contains(face)) menu(face.parentElement.dataset.id, face.parentElement);
    };
    list.addEventListener("click", onClick);
    list.addEventListener("keydown", onKey);
    list.addEventListener("focusin", onFocus);
    const dispose = () => {
      list.removeEventListener("click", onClick);
      list.removeEventListener("keydown", onKey);
      list.removeEventListener("focusin", onFocus);
      clear();
    };
    return { draw, repaint, levels, prune, pop, clear, dispose, get count() { return tiles.size; } };
  };
  // The stage, moderation menu and profile use these same controls on both pages.
  let described = 0;
  const actionPaths = {
    sound: "M4 9.5h4L13 5v14l-5-4.5H4zM16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11",
    profile: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v1",
    mute: "M3 3l18 18M9 9v2a3 3 0 0 0 5 2M15 9V5a3 3 0 0 0-6 0M5 10v1a7 7 0 0 0 12 5M19 12v-2M12 18v4M9 22h6",
    invite: "M15 11a3 3 0 0 1-6 0V5a3 3 0 0 1 6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6",
    demote: "M12 3v13m-6-6 6 6 6-6M4 21h16",
    cohost: "M12 2l3 6.3 7 1-5 4.9 1.2 7L12 18l-6.2 3.2L7 14.2l-5-4.9 7-1z",
    handover: "M3 6l5 5 4-8 4 8 5-5-2 12H5zM6 21h12",
    listen: "M3 15v-3a9 9 0 0 1 18 0v3M3 14h4v7H5a2 2 0 0 1-2-2zM21 14h-4v7h2a2 2 0 0 0 2-2z",
    answer: "M4 12l5 5L20 6", decline: "M6 6l12 12M18 6 6 18",
    remove: "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M17 8l5 5m0-5-5 5"
  };
  const actionIcon = (action) => {
    const name = !action ? "profile" : action.approve === false ? "decline" : action.on === false ? "demote" : action.type;
    const icon = make("span", "oc-action-icon");
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = `<svg viewBox="0 0 24 24"><path d="${actionPaths[name]}"/></svg>`;
    return icon;
  };
  const roleNames = { host: "Host", cohost: "Co-host", speaker: "Speaker", listener: "Listener" };
  const roleIcons = { host: "handover", cohost: "cohost", speaker: "invite", listener: "listen" };
  const roleBadge = () => {
    const node = make("span", "oc-profile-role");
    node.setAttribute("aria-live", "polite");
    const select = (row) => {
      const role = row ? row.rank || row.role : "";
      if (node.dataset.role === role) return;
      node.dataset.role = role;
      node.hidden = !role;
      if (role) node.replaceChildren(actionIcon({ type: roleIcons[role] }), roleNames[role]);
      else node.replaceChildren();
    };
    return { node, select };
  };
  // The island's per-player Volume row, with the same range, steps and accessible percentage. Mute stays separate.
  const volumeControl = (ctx, title = "Volume") => {
    const id = `oc-volume-${++described}`, label = make("label", "players-hearing-label", title);
    const slider = make("input", "players-volume-range"), value = make("output", "players-volume-value");
    Object.assign(slider, { id, type: "range", min: "0", max: String(ctx.media.VOLUME_MAX * 100), step: "5" });
    label.htmlFor = value.htmlFor = id;
    const node = make("div", "players-volume", label, slider, value);
    node.id = `${id}-row`;
    let participant = null;
    const refresh = () => {
      const level = participant ? ctx.media.volumeOf(participant.id) : 1, words = `${Math.round(level * 100)}%`;
      set(slider, "value", String(level * 100));
      set(value, "textContent", words);
      attr(slider, "aria-valuetext", words);
    };
    slider.addEventListener("input", () => {
      if (participant) ctx.media.setVolume(participant.id, Number(slider.value) / 100);
      refresh();
    });
    const select = (p) => {
      participant = p;
      attr(slider, "aria-label", `Volume for ${p.display}`);
      refresh();
    };
    return { node, slider, select, refresh };
  };
  // Use the current roster even for a profile opened from an old message. The island creates
  // its media controller on demand, so opening an unrelated profile must never start it.
  const profileControls = () => {
    const badge = roleBadge(), volume = make("div", "oc-profile-volume");
    let level = null;
    const update = (ctx, row, self) => {
      badge.select(row);
      volume.hidden = !row || row.role !== "speaker" || row.id === self;
      if (volume.hidden) return;
      if (!level) {
        const label = make("span", "oc-profile-volume-title", actionIcon({ type: "sound" }), "Volume for you");
        level = volumeControl(ctx, label);
        volume.append(level.node);
      }
      level.select(row);
    };
    return { badge: badge.node, volume, update };
  };
  // The poker player rail's line smiley, shared by Reactions and Insert emoji.
  const smileButton = (className, label) => {
    const svg = "http://www.w3.org/2000/svg", face = document.createElementNS(svg, "svg");
    face.setAttribute("viewBox", "0 0 24 24");
    face.setAttribute("aria-hidden", "true");
    const ring = document.createElementNS(svg, "circle"), smile = document.createElementNS(svg, "path");
    ring.setAttribute("cx", "12");
    ring.setAttribute("cy", "12");
    ring.setAttribute("r", "9.25");
    smile.setAttribute("d", "M8.2 14.2q3.8 3.6 7.6 0M9 9.4v.9M15 9.4v.9");
    face.append(ring, smile);
    const toggle = button(className, face);
    toggle.title = label;
    toggle.setAttribute("aria-label", label);
    toggle.setAttribute("aria-expanded", "false");
    return toggle;
  };
  const participant = (row, anchor, list, volume) => {
    const role = roleNames[row.rank || row.role];
    // A Room chat byline anchors the same menu, with the speaker's current stage portrait and ring.
    const tile = anchor.matches(".cloud-tile") ? anchor : list.querySelector(`.cloud-tile[data-id="${CSS.escape(row.id)}"]`);
    const face = tile ? tile.querySelector(".cloud-portrait").cloneNode(true) : make("span", "cloud-portrait", BL.nativeIcons.svg("roster"));
    face.setAttribute("aria-hidden", "true");
    const head = make("div", "hc-pop-head", face, make("strong", "", row.display), make("span", "oc-participant-role", role));
    head.dataset.source = tile?.dataset.source || "";
    if (volume) volume.select(row);
    return { head, icon: actionIcon, volume: volume ? volume.node : null };
  };
  const reactionToggle = (toggleBar, reactions, signal) => {
    let expanded = false;
    const showBar = (on) => {
      if (expanded === on) return;
      expanded = on;
      toggleBar.setAttribute("aria-expanded", String(on));
      toggleBar.toggleAttribute("data-own-escape", on);
      reactions.toggleAttribute("data-own-escape", on);
    };
    toggleBar.addEventListener("click", (event) => {
      showBar(!expanded);
      if (expanded && !event.detail) reactions.querySelector(".reaction-grid button:enabled")?.focus({ preventScroll: true });
    }, { signal });
    // The slot editor lives outside the footer. It owns Escape until it returns focus to the slot.
    const outside = (event) => {
      if (expanded && !toggleBar.contains(event.target) && !reactions.contains(event.target) && !event.target.closest(".reaction-picker")) showBar(false);
    };
    document.addEventListener("pointerdown", outside, { capture: true, signal });
    document.addEventListener("focusin", outside, { signal });
    window.addEventListener("resize", () => {
      if (expanded && !toggleBar.getClientRects().length) showBar(false);
    }, { signal });
    document.addEventListener("keydown", (event) => {
      if (!expanded || event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      showBar(false);
      toggleBar.focus({ preventScroll: true });
    }, { signal });
    return showBar;
  };
  // A listener has no world body. Only the matching GitHub login can
  // supply a portrait, never a display name or an X namesake.
  const portraitHandle = (p) => {
    if (p.character) return typeof p.character === "string" ? p.character.toLowerCase() : "";
    if (!p.id?.startsWith("gh:") || typeof p.login !== "string") return "";
    const handle = p.login.toLowerCase();
    if (BL.characterFits.get(handle)?.portrait || BL.characters?.visibility?.hidden(handle)) return handle;
    const own = BL.characters?.ownedBy?.(handle);
    return own && (own.filtered || BL.characterLive?.observedRevision(own.handle)) ? own.handle : "";
  };
  BL.audienceTiles = { create, reactionToggle, volumeControl, profileControls, smileButton, participant, portraitHandle };
})();
