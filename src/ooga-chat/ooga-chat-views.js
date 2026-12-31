// Ooga Chat's views, each `view(ctx)` returning `{ node, update(state), dispose() }` for ooga-chat-shell.js. `ctx`
// carries `actions` (`signIn(provider)`, `signOut()`, `retry()`, `joinVoice()`, `leaveVoice()`, `mute()`, `retryVoice()`,
// `zone(id)`) and `media`, the voice controller (ooga-chat-media.js); `state` is `{ mode, boot, session, auth, notice, busy, zone, voice, audience, commons }`
// (docs/ooga-chat-app.md), where `mode` is loading, live, unavailable or stale and `auth` is ooga-chat-auth.js's. Every
// tab is the island's own panel (#656), in its markup and its rules: `chat` is the Ooga Chat tab, sign-in or the island's
// Ooga Chat panel with its footer. Bananas (ooga-chat-bananas.js), and Contributing Oogas, The Commons and Online Oogas
// (ooga-chat-panels.js) come in chunks of their own and register `bananas`,
// `roster`, `commons` and `online` here; `deferred` stands in for each until its chunk is here. `pending(title)` stands
// in for a panel not built yet; it says so instead of showing invented data.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { letter } = BL.signGlyphs;
  // A small builder: tag, class, then text or child nodes.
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
  const STATUS = {
    loading: "Opening Ooga Chat…",
    unavailable: "Ooga Chat can't reach its service from here right now.",
    stale: "This page is older than Ooga Chat's service."
  };
  const OFFLINE = "You're offline. Ooga Chat reconnects when you're back.";
  // Join voice while not speaking (ooga-chat-media.js's state): its words while joining or leaving, whether it can be
  // pressed, and why not, or what the last attempt said (a blocked microphone, a full zone).
  const joining = (state, allowed, media) => {
    const voice = state.voice, why = !state.device.online ? OFFLINE : allowed.why || (media.available ? voice.notice : media.why || "Voice opens here soon.");
    return { words: voice.phase === "leaving" ? "Leaving…" : voice.busy ? "Joining…" : "",
      disabled: !allowed.joinVoice || !media.available || !!state.busy || voice.busy || !state.device.online, why };
  };
  const PROVIDERS = { github: ["Continue with GitHub", "Opening GitHub…", "GitHub sign-in is unavailable"], x: ["Continue with X", "Opening X…", "X sign-in is unavailable"] };
  const { gates } = BL.oogaChatAuth;
  // A visually hidden explanation a control names with aria-describedby.
  let described = 0;
  const explain = (control) => {
    const note = make("span", "oc-sr");
    note.id = `oc-why-${++described}`;
    control.setAttribute("aria-describedby", note.id);
    return note;
  };
  // The notice line: an expired sign-in, a failed check or sign-in, an unconfirmed sign-out, with its retry.
  const notice = (actions, signal) => {
    const text = make("span", ""), retry = button("link", "");
    retry.addEventListener("click", () => actions.retry(), { signal });
    const el = make("p", "oc-notice", text, retry);
    el.setAttribute("role", "alert");
    const update = (value, busy) => {
      el.hidden = !value;
      if (!value) return;
      if (text.textContent !== value.text) text.textContent = value.text;
      retry.textContent = value.action || "";
      retry.hidden = !value.action;
      retry.disabled = !!busy;
    };
    return { el, update };
  };
  // Writes a property or an attribute only when it changes, as the island's panels do.
  const set = (el, key, value) => { if (el[key] !== value) el[key] = value; };
  const attr = (el, key, value) => { if (el.getAttribute(key) !== value) el.setAttribute(key, value); };
  // Only the standalone directory has a search field. The shared list replaces its rows on refresh (and when
  // portraits arrive), so keep the field outside that list and reapply an active filter after a replacement.
  const directory = (node, signal) => {
    const head = node.querySelector(".hc-chats-head"), rows = node.querySelector(".hc-chats-list");
    const title = head.querySelector(".section-head");
    title.setAttribute("role", "heading");
    title.setAttribute("aria-level", "2");
    const art = make("img", "oc-island");
    art.alt = "";
    art.loading = "lazy";
    art.src = "art/sign-in-island-520.webp";
    // The island stands over the empty list's words, not over a list of chats (ooga-chat.css `data-empty`).
    const note = node.querySelector(".hc-chats-note"), unread = note.parentElement.querySelector(".link");
    note.parentElement.before(art);
    const field = make("input", "");
    field.type = "search";
    field.placeholder = "Search by chat or host";
    field.setAttribute("aria-label", field.placeholder);
    field.autocomplete = "off";
    const result = make("p", "oc-results");
    result.setAttribute("role", "status");
    const reset = button("oc-reset-search", "Show all chats");
    reset.hidden = true;
    head.after(make("label", "oc-search", field), result, reset);
    // The same filters sit under search on phones and in the rail on desktop. From a room they take the same route
    // as Back to chats, keeping voice connected. Never hide the row that takes a listener back to that room.
    const rail = node.closest(".oc-frame").querySelector(".oc-rail");
    const browse = make("nav", "oc-side-group oc-browse", make("h2", "", "Browse chats"));
    browse.setAttribute("aria-label", "Browse chats");
    const { OC_MODES } = BL.chatHosts;
    const { icon } = BL.oogaChatMenu;
    const choices = [
      ["", "All chats", icon("radio")],
      ["live", OC_MODES.live, icon("stream")],
      ["none", OC_MODES.none, icon("wave")]
    ];
    let query = "", mode = "";
    const filters = choices.map(([id, name, icon]) => {
      const pick = button("oc-side-button", icon), count = make("span", "oc-total");
      count.setAttribute("aria-hidden", "true");
      pick.append(name, count);
      pick.addEventListener("click", () => {
        mode = id;
        if (node.dataset.space === "on") node.querySelector(".hc-room-back").click();
        filter();
        head.parentElement.scrollTop = 0;
      }, { signal });
      browse.append(pick);
      return { id, pick, count, total: 0 };
    });
    const filter = () => {
      if (rail.hidden && browse.parentNode !== result.parentNode) result.before(browse);
      if (!rail.hidden && browse.parentNode !== rail) rail.prepend(browse);
      for (const f of filters) f.total = 0;
      let matches = 0, pinned = false;
      for (const row of rows.children) {
        const pick = row.firstElementChild, zone = pick.dataset.zone;
        for (const f of filters) if (!f.id || f.id === zone) f.total++;
        const hit = (!mode || mode === zone) && (!query || pick.querySelector(".hc-chat-row-title").textContent.toLowerCase().includes(query)
          || pick.dataset.host.toLowerCase().includes(query));
        const here = pick.classList.contains("hc-chat-here");
        row.hidden = !hit && !here;
        if (hit) matches++;
        else if (here) pinned = true;
      }
      for (const f of filters) {
        attr(f.pick, "aria-pressed", String(f.id === mode));
        set(f.count, "textContent", f.total ? String(f.total) : "");
      }
      const empty = !matches && rows.childElementCount > 0;
      const none = query ? "No matching chats." : mode === "live" ? "No OBL live streams right now." : "No voice-only chats right now.";
      set(result, "textContent", empty ? none + (pinned ? " Your current chat stays pinned." : "") : "");
      set(reset, "hidden", !empty);
      const bare = String(!rows.childElementCount && !!note.textContent && unread.hidden);
      if (head.parentElement.dataset.empty !== bare) head.parentElement.dataset.empty = bare;
    };
    const changes = new MutationObserver(filter);
    changes.observe(rows, { childList: true });
    changes.observe(note, { childList: true });
    changes.observe(unread, { attributes: true, attributeFilter: ["hidden"] });
    changes.observe(rail, { attributes: true, attributeFilter: ["hidden"] });
    field.addEventListener("input", () => { query = field.value.trim().toLowerCase(); filter(); }, { signal });
    signal.addEventListener("abort", () => { changes.disconnect(); browse.remove(); }, { once: true });
    filter();
    const clear = () => { field.value = query = mode = ""; filter(); };
    reset.addEventListener("click", () => { clear(); filters[0].pick.focus(); }, { signal });
    return clear;
  };
  // The Ooga Chat tab, laid out as the island's Ooga Chat panel (cloud-panel.js) in its markup and its own rules
  // (scripts/ooga-chat.mjs ISLAND_RULES): the carved title, then sign-in while signed out, or the space while signed in.
  // Every sign-in lands here as a listener.
  const chat = (ctx) => {
    const { actions } = ctx;
    const listeners = new AbortController(), { signal } = listeners;
    const art = make("img", "oc-art");
    art.src = "art/sign-in-island.webp";
    // Smaller copies for a screen that shows it smaller or at a lower density: up to 420px wide it spans the page less
    // 86px, then less 114px, up to 506px (ooga-chat.css; scripts/ooga-chat.mjs ALTERNATE_ART).
    art.srcset = "art/sign-in-island-520.webp 520w, art/sign-in-island-680.webp 680w, art/sign-in-island.webp 1005w";
    art.sizes = "(max-width: 420px) calc(100vw - 86px), (max-width: 620px) calc(100vw - 114px), 506px";
    art.width = 1005;
    art.height = 670;
    art.alt = "Cavemen on clouds above a floating island, round a pile of bananas";
    art.decoding = "async";
    // Lazy and hidden until the session answers. The directory uses its own small copy.
    art.loading = "lazy";
    const status = make("span", "oc-status");
    status.setAttribute("role", "status");
    const reload = button("oc-reload link", "Reload");
    reload.addEventListener("click", () => location.reload(), { signal });
    const again = button("oc-retry link", "Try again");
    again.addEventListener("click", () => actions.retry(), { signal });
    const line = make("p", "help oc-status-line", status, reload, again);
    const alert = notice(actions, signal);
    const providers = Object.fromEntries(Object.keys(PROVIDERS).map((provider) => {
      const el = button("oc-provider", PROVIDERS[provider][0]);
      el.dataset.provider = provider;
      el.addEventListener("click", () => actions.signIn(provider), { signal });
      return [provider, el];
    }));
    // Its words follow the service: with hosted chats anyone signed in may ask to speak and approved hosts start chats.
    const ledeOne = make("span", ""), ledeTwo = make("span", ""), lede = make("p", "oc-lede", ledeOne, make("br"), ledeTwo);
    const noteText = make("span", ""), foot = make("p", "oc-foot");
    const signedOut = make("div", "slab oc-slab oc-signin",
      art, lede,
      make("div", "oc-providers", providers.github, providers.x),
      make("div", "oc-note", make("strong", "", "Everyone can listen."), noteText), foot);
    let wordsFor = null;
    const sayWelcome = (chats) => {
      if (wordsFor === chats) return;
      wordsFor = chats;
      ledeOne.textContent = chats ? "Voice chats and live streams" : "Listen to the island.";
      ledeTwo.textContent = chats ? "Listen in or watch live gameplay from Ooga Booga Land." : "Speak from the clouds.";
      noteText.textContent = chats ? "Anyone signed in can ask to speak. Approved hosts can start a chat with their GitHub account."
        : "Team Ooga Booga contributors signed in with GitHub can also speak from a cloud.";
      foot.textContent = chats ? "" : "X accounts join as listeners.";
      foot.hidden = chats;
    };
    sayWelcome(false);
    const space = audience(ctx);
    // The tag in the title's corner names the one zone the space shows for now, as the island's panel does.
    const head = panelHead("Ooga Chat");
    // Hosted chats (ooga-chat-hosts.js), once here.
    let hosts = null, hostsAsked = false, last = null, clearSearch = null;
    const hostsHere = () => {
      if (hosts || !BL.oogaChatHosts || listeners.signal.aborted) return;
      hosts = BL.oogaChatHosts.create(ctx, { node, head: head.header, space });
      clearSearch = directory(node, signal);
      if (last) update(last);
    };
    const node = make("section", "panel oc-panel oc-chat", head.header, line, alert.el, signedOut, ...space.nodes);
    node.dataset.panel = "cloud";
    node.dataset.space = "off";
    let principal = null, refocus = false;
    const update = (state) => {
      last = state;
      const { mode, boot, session, auth, notice: shown, busy } = state;
      const live = mode === "live", who = live && session, chats = !!who && boot.features.chats;
      if (chats && !hosts && !hostsAsked) {
        hostsAsked = true;
        BL.oogaChatChunks.ready("hosts", hostsHere);
        BL.oogaChatChunks.load("hosts")?.catch(() => setTimeout(() => { hostsAsked = false; }, 30000));
      }
      // Sign-in shows once signed out is known: loading and the session check show only the title and status. Signing
      // out keeps the space's footer, which says so, until the server confirms.
      signedOut.hidden = !!who || mode === "loading" || live && auth === "checking";
      node.dataset.space = who ? chats && !state.room ? "list" : "on" : busy === "signout" ? "foot" : "off";
      // In a chat its land; on the chats list none (no zone is shown there), even before the chats' views have loaded.
      if (who && state.room && BL.chatHosts) BL.chatHosts.tagged(head.chip, state.room.zone, BL.chatHosts.OC_MODES);
      else { set(head.chip, "textContent", who && !chats ? ZONE_NAMES[state.zone] : ""); head.chip.title = ""; }
      if (live) sayWelcome(!!boot.features.chats);
      let words = STATUS[mode] || "";
      if (live && auth === "checking") words = "Checking your sign-in…";
      if (chats && !hosts) words = "Opening chats…";
      if (live && boot.newer) words = "A newer Ooga Chat is out.";
      if (!state.device.online) words = OFFLINE;
      set(status, "textContent", words);
      line.hidden = !words;
      reload.hidden = mode !== "stale" && !(live && boot.newer);
      again.hidden = mode !== "unavailable";
      alert.update(live ? shown : null, busy);
      // A provider that is off is not offered, while another is on; with none on, each says it is unavailable.
      const anyOn = live && Object.keys(providers).some((p) => boot.features[p]);
      for (const [provider, el] of Object.entries(providers)) {
        const on = live && boot.features[provider], [label, opening, off] = PROVIDERS[provider];
        el.hidden = anyOn && !on;
        el.disabled = !on || auth === "checking" || !!busy || !state.device.online;
        el.textContent = busy === provider ? opening : on || !live ? label : off;
        el.setAttribute("aria-busy", String(busy === provider));
      }
      space.update(state);
      hosts?.update(state);
      // Focus follows the account: into the space on signing in, onto the first way back in on leaving it, and only
      // when the control that held it went away.
      const lost = !node.ownerDocument.activeElement || node.ownerDocument.activeElement === node.ownerDocument.body;
      const was = principal;
      if (was && (!who || was !== session.identity.principal)) clearSearch?.();
      if (!who) {
        if (was) refocus = true;
        principal = null;
        const first = Object.values(providers).find((el) => !el.disabled);
        if (refocus && first) {
          refocus = false;
          if (lost) first.focus();
        }
        return;
      }
      refocus = false;
      principal = session.identity.principal;
      // The directory loads after sign-in. Leave Tab at the start of the page instead of focusing Sign out
      // while the footer is the only part of the panel available.
      if (was !== principal && lost && !chats) space.focus();
    };
    const dispose = () => {
      listeners.abort();
      hosts?.dispose();
      space.dispose();
      node.remove();
    };
    return { node, update, dispose };
  };
  // The space a signed-in account listens in, as the island's panel draws it: a status line only
  // when the list is not simply live (or is empty), one roster of circles of everyone the server reports there,
  // speakers first (ooga-chat-roster.js orders it; audience-tiles.js draws it, as on the island), scrolling in its slab,
  // the reactions slot (#655 fills it) and the footer. A tile's portrait is the server's same-origin picture, else the
  // island's Ooga face; the visitor's own microphone mutes them while they speak.
  const ZONE_NAMES = { main: "Main Island", dsb: "DSB Land" };
  const HEARD = {
    connecting: () => "Connecting…",
    joining: (zone, chat) => chat ? "Joining the chat…" : `Joining ${ZONE_NAMES[zone]}…`,
    reconnecting: () => "Reconnecting… this list may be out of date.",
    full: (zone, chat) => `${chat ? "This chat" : ZONE_NAMES[zone]} is full right now. Ooga Chat will try again.`,
    closed: () => "Listening is off right now. Ooga Chat will try again in a few minutes.",
    unavailable: () => "Live audio is unavailable here.",
    stale: () => "This page is older than Ooga Chat's service. Reload to keep listening."
  };
  const VOICE_WORDS = { on: "In voice", speaking: "Speaking", muted: "Muted their microphone" };
  // All three player panels share the island's mic semantics and words. A remote mark changes only what this
  // listener hears; the own mark controls only a microphone held here, never one on another device.
  const describeMic = (ctx, p, self, t) => {
    const voice = ctx.media.state, speaker = p.role === "speaker", own = self && voice.role === "speaker";
    const muted = own ? voice.muted : p.muted;
    t.look = !speaker ? "" : muted ? "muted" : (own ? voice.speaking : voice.talking.includes(p.id)) ? "speaking" : "on";
    t.micPressed = speaker && !self && ctx.media.mutedLocally(p.id);
    t.micDisabled = self && !own;
    const words = own ? muted ? "Your microphone is muted: click to unmute" : "Your microphone: click to mute"
      : self ? "Your microphone is on another device" : `${VOICE_WORDS[t.look]}${t.micPressed ? ". Muted for you: click to unmute" : ". Click to mute for you"}`;
    t.micWords = speaker ? `${p.display}: ${words}${!self && ctx.media.mutedByDuel(p.id) ? ". Temporarily muted for you" : ""}` : "";
  };
  const pressMic = (ctx, id, self) => {
    if (self) ctx.actions.mute();
    else ctx.media.muteLocal(id, !ctx.media.mutedLocally(id));
  };
  const { volumeControl, smileButton } = BL.audienceTiles;
  // The visitor stands in the zone they picked: their own circle, a listener, while the server's list doesn't hold them
  // (listening off, connecting, or no snapshot yet), first among the listeners as the roster orders them. The server's
  // own row for them, keyed by the same participant id, takes its place once it comes.
  const withSelf = (list, identity) => {
    if (!identity.participant || list.some((p) => p.id === identity.participant)) return list;
    const me = { id: identity.participant, role: "listener", source: "app", login: identity.login, display: identity.display || identity.login, face: identity.avatar,
      muted: false, hand: "" };
    const at = list.findIndex((p) => p.role === "listener");
    return at < 0 ? [...list, me] : [...list.slice(0, at), me, ...list.slice(at)];
  };
  const audience = (ctx) => {
    const { actions } = ctx;
    const listeners = new AbortController(), { signal } = listeners;
    // A receiver that gave up offers its own retry here, beside what the line says.
    const retryVoice = button("link", "Try again");
    retryVoice.hidden = true;
    retryVoice.addEventListener("click", () => actions.retryVoice(), { signal });
    const statusText = make("span", ""), heard = make("p", "help cloud-status", statusText, retryVoice);
    heard.setAttribute("role", "status");
    heard.setAttribute("aria-live", "polite");
    heard.hidden = true;
    const list = make("ul", "cloud-roster slab");
    list.setAttribute("aria-label", "Speakers and listeners");
    // The whole island bar folds away, including the speaker's persistent hand.
    const reactions = make("div", "reactions");
    const toggleBar = smileButton("oc-reaction-toggle", "Reactions");
    reactions.id = "oc-reactions";
    toggleBar.setAttribute("aria-controls", reactions.id);
    const foot = cloudFoot(ctx), footRow = make("div", "panel-foot oc-chat-foot", toggleBar, reactions, foot.node);
    ctx.reactions.bars.mount(reactions, { handAllowed: () => !!voice && voice.role === "speaker" });
    const showBar = BL.audienceTiles.reactionToggle(toggleBar, reactions, signal);
    const offPop = ctx.reactions.onPop((id, emoji) => tiles.pop(id, emoji));
    let version = -1, frame = 0, self = null, voice = null, room = null, people = [];
    // Outside hosted chats a speaker's name opens Volume below the grid. Inside, it goes in the tile menu.
    const volume = volumeControl(ctx), volumeName = make("span", "oc-volume-name"), closeVolume = button("link", "Close");
    const volumeBox = make("div", "oc-volume", make("div", "oc-volume-head", volumeName, closeVolume), volume.node);
    volumeBox.id = `${volume.node.id}-box`;
    volumeBox.hidden = true;
    const volumeButtons = new Map();
    let selected = null;
    const chooseVolume = (p, focus = false) => {
      if (selected) volumeButtons.get(selected)?.setAttribute("aria-expanded", "false");
      selected = p ? p.id : null;
      volumeBox.hidden = !p;
      if (!p) return;
      volumeButtons.get(selected)?.setAttribute("aria-expanded", "true");
      set(volumeName, "textContent", `${p.display} · Volume for you`);
      set(volumeName, "title", p.display);
      volume.select(p);
      if (focus) volume.slider.focus();
    };
    const dismissVolume = () => {
      const toggle = volumeButtons.get(selected);
      chooseVolume(null);
      if (toggle) toggle.focus();
      else focus();
    };
    closeVolume.addEventListener("click", dismissVolume, { signal });
    volumeBox.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation(); dismissVolume();
    }, { signal });
    list.addEventListener("click", (event) => {
      const toggle = event.target.closest(".oc-volume-toggle");
      if (!toggle) return;
      const p = people.find((p) => p.id === toggle.closest(".cloud-tile").dataset.id);
      if (p && p.role === "speaker" && p.id !== self) chooseVolume(selected === p.id ? null : p, !event.detail);
    }, { signal });
    // An Ooga's face from the face sheet (art/ooga-faces.png, ooga-chat-faces.js), cut once a handle and kept as a
    // data URL, for anyone the server names a character for and gives no picture: an island speaker's own Ooga. The
    // tiles draw again once the sheet has loaded.
    const sheetFaces = new Map();
    const changedFaces = BL.oogaChatPortraits.onChange(() => {
      sheetFaces.clear();
      if (!frame) frame = requestAnimationFrame(render);
    });
    listeners.signal.addEventListener("abort", changedFaces, { once: true });
    const sheetFace = (handle) => {
      if (!handle) return "";
      const key = handle.toLowerCase();
      if (sheetFaces.has(key)) return sheetFaces.get(key);
      const canvas = BL.oogaChatPortraits.canvas(key);
      if (!canvas) return "";
      const url = canvas.toDataURL("image/png");
      sheetFaces.set(key, url); return url;
    };
    const describe = (p, t) => {
      // A speaker's mark lights while this page hears them speak, as Online Oogas does on the island: the visitor's own
      // from their microphone's meter (ooga-chat-media.js `speaking`, alone or not), anyone else's from their voice's
      // (`talking`).
      const speaker = p.role === "speaker", you = p.id === self;
      t.id = p.id; t.display = p.display; t.role = p.role; t.source = !speaker ? "" : p.source === "world" && !p.via ? "world" : "chat";
      t.face = BL.oogaChatPortraits.participantImage(p) || p.face || sheetFace(p.character); t.hand = p.hand || ""; t.self = you; t.rank = p.rank || ""; t.request = p.request || ""; t.chat = !!p.via; t.reconnecting = !!p.reconnecting;
      t.lower = you && ctx.media.state.role === "speaker";
      describeMic(ctx, p, you, t);
    };
    let menu = null, menuVolume = null;
    const participant = (row, anchor) => {
      const adjust = row.role === "speaker" && row.id !== self;
      if (adjust) menuVolume ||= volumeControl(ctx, "Volume for you");
      return BL.audienceTiles.participant(row, anchor, list, adjust ? menuVolume : null);
    };
    // A portrait opens that person's Character Profile, outside a hosted chat (whose tile menu offers it beside its own
    // actions, chat-hosts.js): their Ooga, or a GitHub account's by its login. An X account has none.
    const profileOf = (id) => { const p = people.find((p) => p.id === id); return p ? p.character || (p.id.startsWith("gh:") ? p.login : null) : null; };
    const tiles = BL.audienceTiles.create(list, { mic: (id) => pressMic(ctx, id, id === self), lower: () => ctx.reactions.lower(), menu: (id, tile) => {
      if (menu) return menu(id, tile, profileOf(id));
      const who = profileOf(id);
      if (who && ctx.profile) ctx.profile.open(who);
    } });
    // The speakers' marks fill with their voices' levels on each meter read (ooga-chat-media.js `subscribeLevels`).
    const offLevels = ctx.media.subscribeLevels(() => tiles.levels((id) => id === self ? ctx.media.ownLevel() : ctx.media.level(id)));
    // Let a parked Ooga compete for a model slot when scrolled into view.
    // Observe the tile, not the picture that a publication replaces.
    const subjects = new Map(), onScreen = new Map();
    const visible = window.IntersectionObserver && new window.IntersectionObserver(entries => {
      if (listeners.signal.aborted) return;
      for (const { target, isIntersecting } of entries) {
        const name = subjects.get(target);
        if (name && isIntersecting && list.contains(target)) onScreen.set(target, name);
        else onScreen.delete(target);
      }
      BL.oogaChatPortraits.visible(list, onScreen);
    });
    // Roster versions also change for hands and microphones. Keep the
    // existing intersections until the tile or its subject really changes.
    const syncVisible = () => {
      let changed = false, index = 0;
      for (const target of subjects.keys()) if (!list.contains(target)) {
        visible.unobserve(target);
        subjects.delete(target);
        if (onScreen.delete(target)) changed = true;
      }
      for (const li of list.children) {
        const p = people[index++];
        const name = p.character || (p.id.startsWith("gh:") && p.login);
        if (subjects.get(li) === name) continue;
        if (subjects.has(li)) {
          visible.unobserve(li);
          if (onScreen.delete(li)) changed = true;
        }
        subjects.set(li, name);
        if (name) visible.observe(li);
      }
      if (changed) BL.oogaChatPortraits.visible(list, onScreen);
    };
    const render = () => {
      frame = 0;
      tiles.draw(people, describe);
      if (visible) syncVisible();
      for (const [id, toggle] of volumeButtons) if (!list.contains(toggle)) volumeButtons.delete(id);
      for (const li of list.children) {
        li.classList.toggle("oc-self", li.dataset.id === self);
        const enabled = !menu && li.dataset.role === "speaker" && li.dataset.id !== self;
        let toggle = volumeButtons.get(li.dataset.id);
        if (!enabled) {
          if (toggle) {
            toggle.replaceWith(toggle.firstChild);
            volumeButtons.delete(li.dataset.id);
          }
          continue;
        }
        if (!toggle) {
          const text = li.querySelector(".cloud-name-text");
          toggle = button("oc-volume-toggle", "");
          text.replaceWith(toggle);
          toggle.append(text);
          attr(toggle, "aria-controls", volumeBox.id);
          volumeButtons.set(li.dataset.id, toggle);
        }
        attr(toggle, "aria-expanded", String(selected === li.dataset.id));
        set(toggle, "title", `Volume for ${toggle.textContent}`);
        attr(toggle, "aria-label", toggle.title);
      }
      if (selected) {
        const p = people.find((p) => p.id === selected && p.role === "speaker" && p.id !== self);
        if (!p && volumeBox.contains(document.activeElement)) dismissVolume();
        else chooseVolume(p || null);
      }
    };
    const update = (state) => {
      foot.update(state);
      if (!state.session || state.room !== room || state.session.identity.participant !== self) showBar(false);
      room = state.room;
      const stage = !!room;
      footRow.classList.toggle("hc-stage-actions", stage);
      footRow.classList.toggle("oc-idle", !!state.session && !!state.boot?.features.chats && !stage);
      if (!state.session) { footRow.hidden = false; chooseVolume(null); return; }
      const { audience: now, zone } = state;
      // The feed's state first; then voice's (playback the browser held back, a receiver that gave up, what the last try
      // to speak said, which in a Main Island chat floats over the island view instead, chat-hosts.js); then an empty zone.
      const failed = now.status === "live" && state.voice.phase === "failed";
      const place = state.room ? "chat" : "zone";
      const words = HEARD[now.status]?.(zone, !!state.room) || (now.status !== "live" ? "" : state.voice.blocked ? `Tap anywhere to hear this ${place}.`
        : failed ? `Can't hear this ${place} right now. ` : (state.room && state.room.zone === "live" ? "" : state.voice.notice) || (!now.list.length ? "Nobody is here yet." : ""));
      // Only offer a writable conversation. A failed receiver still has its own retry.
      const unavailable = now.status === "unavailable" && !room && state.voice.role !== "speaker";
      const text = unavailable && state.device.online && gates(state, Date.now()).contributor &&
        state.commons.status === "live" && ctx.commons.model.state.send;
      const moveFocus = unavailable && !footRow.hidden && footRow.contains(document.activeElement);
      set(footRow, "hidden", unavailable);
      set(statusText, "textContent", text ? words + " You can still write in The Commons." : words);
      set(retryVoice, "hidden", !failed);
      set(heard, "hidden", !words);
      if (moveFocus) focus();
      const who = state.session.identity.participant, moved = who !== self, mics = moved || state.voice !== voice, role = voice && voice.role;
      self = who;
      voice = state.voice;
      if (moved) chooseVolume(null);
      if (mics && selected) volume.refresh();
      if (mics && menuVolume?.node.isConnected) menuVolume.refresh();
      if (voice.role !== role) ctx.reactions.bars.refresh();
      if (now.version !== version || moved) {
        version = now.version;
        people = withSelf(now.list, state.session.identity);
        if (!frame) frame = requestAnimationFrame(render);
      } else if (mics && !frame) tiles.repaint(describe);
    };
    const focus = () => {
      if (footRow.hidden) { heard.tabIndex = -1; heard.focus(); }
      else if (toggleBar.getClientRects().length) toggleBar.focus();
      else foot.focus();
    };
    const dispose = () => {
      listeners.abort();
      cancelAnimationFrame(frame);
      offPop();
      offLevels();
      visible?.disconnect();
      subjects.clear();
      onScreen.clear();
      BL.oogaChatPortraits.visible(list, null);
      tiles.dispose();
      volumeButtons.clear();
      foot.dispose();
    };
    const setMenu = (fn) => {
      menu = fn;
      if (fn) ctx.actions.roomMenu = fn;
      else delete ctx.actions.roomMenu;
    };
    return { nodes: [heard, list, volumeBox, footRow], update, focus, dispose, parts: { list, footRow, foot: foot.parts, participant }, setMenu };
  };
  // The footer keeps the voice controls together. Account actions live in the menu.
  // A microphone button's colour (style.css `data-mic`): green on Mute while the microphone is live, red on an enabled
  // Unmute, none while it is disabled or not a microphone button.
  const micLook = (el, on, muted) => {
    const look = on ? muted ? "muted" : "live" : "";
    if (el.dataset.mic !== look) el.dataset.mic = look;
  };
  const cloudFoot = (ctx) => {
    const { actions, media } = ctx;
    const listeners = new AbortController(), { signal } = listeners;
    // The visitor's name opens their own Character Profile, where its owner finds Edit.
    const name = button("cloud-foot-name profile-open", "");
    name.addEventListener("click", () => { const mine = ctx.profile && ctx.profile.mine(); if (mine) ctx.profile.open(mine); }, { signal });
    const mute = button("foot-button cloud-mute", "Unmute"), join = button("foot-button cloud-voice", "Join voice"), out = button("link", "Sign out");
    const muteWhy = explain(mute), joinWhy = explain(join);
    mute.setAttribute("aria-pressed", "false");
    mute.addEventListener("click", (event) => {
      if (event.detail) mute.blur();
      actions.mute();
    }, { signal });
    join.addEventListener("click", (event) => {
      if (event.detail) join.blur();
      if (join.dataset.voice === "speaker") actions.leaveVoice();
      else actions.joinVoice();
    }, { signal });
    out.addEventListener("click", () => actions.signOutFrom ? actions.signOutFrom(out, actions.signOut) : actions.signOut(), { signal });
    // The menu owns the account controls. Keep the footer's signing-out status.
    const micPicker = BL.microphonePicker.create();
    const footActions = make("span", "cloud-foot-actions", mute, micPicker.button, join);
    const node = make("div", "cloud-foot", footActions, muteWhy, joinWhy, make("span", "cloud-foot-who", name, out));
    const update = (state) => {
      set(out, "textContent", state.busy === "signout" ? "Signing out…" : "Sign out");
      set(out, "disabled", !!state.busy);
      const who = state.mode === "live" && state.session;
      micPicker.update(media, !!who, !!state.room);
      if (!who) return;
      set(name, "textContent", who.identity.display);
      const mine = !!(ctx.profile && ctx.profile.mine());
      set(name, "disabled", !mine);
      set(name, "title", mine ? "Your profile" : "");
      const speaker = state.voice.role === "speaker", allowed = state.room ? { joinVoice: state.room.you?.speak === "eligible" || !!state.voice.elsewhere, why: null } : gates(state, Date.now());
      const source = "chat";
      if (name.dataset.source !== source) name.dataset.source = source;
      set(mute, "disabled", !speaker || !!state.busy || state.voice.busy);
      BL.nativeIcons.label(mute, speaker && !state.voice.muted ? "Mute" : "Unmute");
      attr(mute, "aria-pressed", String(speaker && state.voice.muted));
      micLook(mute, !mute.disabled && speaker, state.voice.muted);
      set(muteWhy, "textContent", speaker ? "" : "Join voice first to unmute.");
      const going = joining(state, allowed, media);
      join.dataset.voice = speaker ? "speaker" : "listener";
      set(join, "textContent", speaker ? state.room ? "Listen only" : "Leave voice" : going.words || "Join voice");
      set(join, "disabled", speaker ? !!state.busy || state.voice.busy : going.disabled || state.room?.you?.request === "invited");
      const why = speaker ? "" : going.why;
      set(joinWhy, "textContent", why);
      set(join, "title", why);
    };
    const dispose = () => { micPicker.dispose(); listeners.abort(); };
    // Where focus lands on signing in: the first of the footer's buttons that can be pressed.
    const focus = () => [mute, join, out].find((el) => !el.disabled && !el.hidden).focus();
    return { node, update, focus, dispose, parts: { mute, join, actions: footActions } };
  };
  // Under the frame: install help the browser actually offers (its own prompt, or Safari's Share menu), and a waiting
  // update, which never reloads by itself and waits while the visitor speaks. Each line has its own × to hide it: the
  // install offer for good in this browser (localStorage `ooga-chat-install-hidden`; the browser's own menu still
  // installs), the update until this page loads again.
  const INSTALL_HIDDEN = "ooga-chat-install-hidden";
  const device = ({ install, reload }) => {
    const listeners = new AbortController(), { signal } = listeners;
    const offer = button("link", "Install Ooga Chat"), hint = make("span", "", "To install Ooga Chat, tap Share, then Add to Home Screen.");
    const fresh = make("span", ""), take = button("link", "Reload");
    const closer = (words) => { const b = button("oc-device-close", "×"); b.setAttribute("aria-label", words); b.title = words; return b; };
    const hideInstall = closer("Hide the install offer"), hideUpdate = closer("Hide this until the page reloads");
    let installHidden = false, updateHidden = false, last = null;
    try { installHidden = localStorage.getItem(INSTALL_HIDDEN) === "1"; } catch { /* shown */ }
    offer.addEventListener("click", () => install(), { signal });
    take.addEventListener("click", () => reload(), { signal });
    hideInstall.addEventListener("click", () => {
      installHidden = true;
      try { localStorage.setItem(INSTALL_HIDDEN, "1"); } catch { /* hidden for this page */ }
      if (last) update(last);
    }, { signal });
    hideUpdate.addEventListener("click", () => { updateHidden = true; if (last) update(last); }, { signal });
    const installLine = make("p", "oc-device-line", offer, hint, hideInstall), updateLine = make("p", "oc-device-line", fresh, take, hideUpdate);
    updateLine.setAttribute("role", "status");
    const node = make("div", "oc-device", updateLine, installLine);
    const update = (state) => {
      last = state;
      const { install: way, update: waiting } = state.device, speaking = state.voice.role === "speaker";
      offer.hidden = way !== "prompt";
      hint.hidden = way !== "ios";
      installLine.hidden = !way || installHidden;
      updateLine.hidden = !waiting || updateHidden;
      const words = speaking ? "A newer Ooga Chat is ready. Reload once you've left voice." : "A newer Ooga Chat is ready.";
      if (fresh.textContent !== words) fresh.textContent = words;
      take.disabled = speaking;
      node.hidden = installLine.hidden && updateLine.hidden;
    };
    const dispose = () => {
      listeners.abort();
      node.remove();
    };
    return { node, update, dispose };
  };
  const panelHead = (title) => {
    const heading = make("span", "", title), chip = make("span", "panel-chip");
    heading.dataset.sign = "";
    letter(heading, title);
    return { header: make("header", "panel-title", make("h2", "", heading), chip), chip };
  };
  const pending = (title, note) => () => {
    const heading = make("span", "", title);
    heading.dataset.sign = "";
    letter(heading, title);
    const node = make("div", "panel oc-panel",
      make("header", "panel-title", make("h2", "", heading)),
      make("div", "slab oc-slab oc-pending", make("p", "", note)));
    return { node, update() {}, dispose() { node.remove(); } };
  };
  // A tab whose view comes in a chunk of its own (ooga-chat-chunks.js): `deferred(title, group, name)` is the view
  // `BL.oogaChatViews[name]` registers once `group` is here, standing in under its title while the chunk loads (most
  // often already prefetched), then replaced in place by the real view, given the last state. A chunk that can't be had
  // offers Try again, or Reload once Ooga Chat was deployed since this page loaded.
  const deferred = (title, group, name) => (ctx) => {
    const listeners = new AbortController(), { signal } = listeners;
    const heading = make("span", "", title);
    heading.dataset.sign = "";
    letter(heading, title);
    const text = make("span", ""), again = button("link", "");
    const line = make("p", "", text, " ", again);
    line.setAttribute("role", "status");
    const node = make("div", "panel oc-panel", make("header", "panel-title", make("h2", "", heading)), make("div", "slab oc-slab oc-pending", line));
    let view = null, last = null, disposed = false;
    const show = () => {
      if (disposed || view) return;
      view = BL.oogaChatViews[name](ctx);
      node.replaceWith(view.node);
      if (last) view.update(last);
    };
    const failed = () => {
      if (disposed) return;
      const stale = BL.oogaChatChunks.stale;
      text.textContent = stale ? "A newer Ooga Chat is out." : "This panel couldn't load.";
      again.textContent = stale ? "Reload" : "Try again";
      again.hidden = false;
      // A copy that was only slow may still land: the view then takes this message's place.
      if (!stale) BL.oogaChatChunks.ready(group, show);
    };
    const open = () => {
      text.textContent = "Opening…";
      again.hidden = true;
      const loading = BL.oogaChatChunks.load(group);
      if (loading) loading.then(show, failed);
      else show();
    };
    again.addEventListener("click", () => BL.oogaChatChunks.stale ? location.reload() : open(), { signal });
    open();
    const update = (state) => {
      last = state;
      view?.update(state);
    };
    const dispose = () => {
      disposed = true;
      listeners.abort();
      if (view) view.dispose();
      node.remove();
    };
    return { get node() { return view ? view.node : node; }, update, dispose };
  };
  // What the views in their own chunks (ooga-chat-bananas.js, ooga-chat-panels.js) build with.
  const kit = { make, button, smileButton, set, attr, explain, joining, PROVIDERS, micLook, describeMic, pressMic, panelHead };
  BL.oogaChatViews = { chat, device, deferred, pending, make, kit };
})();
