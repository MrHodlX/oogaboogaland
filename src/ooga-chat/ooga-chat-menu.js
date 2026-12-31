// Ooga Chat's bar over its frame: the name or the way back from The Commons, shortcuts to The Commons and Sound,
// the visitor's own Ooga's face and the island's menu (game-menu.js) in its look and markup
// (`.game-menu-*`): Feed the Oogas, The Commons, Microphone, Sound, Open the island, My Ooga+, Install Ooga Chat where the browser
// offers it, and the account at its foot. `create({ root, ctx, shell, install })` wires the bar index.html holds and
// builds the menu; `update(state)` follows the app's state; `dispose` takes down everything it added. The face opens the
// visitor's own Character Profile (character-profile.js, through `ctx.profile`), the island's face button's pop-up; an
// account with no Ooga to show (an X account) gets the menu. Sound is a small dialog of its own, in
// the microphone dialog's frame: one level for everyone's voices (ooga-chat-media.js `setEveryone`).
// Wide screens keep the audio controls at the left instead, with a slot
// for the directory's filters, and can show the same Commons at the right without leaving the voice view.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const ISLAND = "https://oogabooga.land";
  // Line icons on the island menu's 24-unit grid.
  const ICONS = {
    radio: ["M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z", "M7.6 7.6a6.2 6.2 0 0 0 0 8.8m8.8-8.8a6.2 6.2 0 0 1 0 8.8M4.7 4.7a10.3 10.3 0 0 0 0 14.6m14.6-14.6a10.3 10.3 0 0 1 0 14.6"],
    messages: ["M5 4h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H9l-5 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7 9h5", "M20 8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2v3l-4-3h-5"],
    globe: ["M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0", "M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20"],
    sound: ["M4 9.5h4L13 5v14l-5-4.5H4z", "M16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"],
    plus: ["M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0", "M12 7v10M7 12h10"],
    install: ["M12 4v11", "M7 10l5 5 5-5", "M5 19h14"]
  };
  const SHARED = { feed: "bananas", commons: "chat", island: "obl", mic: "sliders" };
  const icon = (name) => ICONS[name] ? BL.nativeIcons.line(ICONS[name]) : BL.nativeIcons.svg(SHARED[name] || name);
  const make = (tag, className, ...children) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.append(...children);
    return el;
  };
  const set = (el, key, value) => { if (el[key] !== value) el[key] = value; };

  const create = ({ root, ctx, shell, install }) => {
    const listeners = new AbortController(), { signal } = listeners;
    const face = root.querySelector(".oc-face"), back = root.querySelector(".oc-back"), open = root.querySelector(".oc-menu-button");
    const brand = make("span", "oc-brand", BL.nativeIcons.svg("offbeat"), "Ooga Chat");
    brand.setAttribute("aria-hidden", "true");
    const commons = make("button", "oc-bar-button oc-shortcut", icon("commons"), make("span", "", "The Commons"));
    const soundKey = make("button", "oc-bar-button", icon("sound"));
    commons.type = soundKey.type = "button";
    commons.title = "The Commons";
    soundKey.title = "Sound";
    commons.setAttribute("aria-label", commons.title);
    soundKey.setAttribute("aria-label", soundKey.title);
    soundKey.setAttribute("aria-haspopup", "dialog");
    back.before(brand);
    face.before(commons, soundKey);
    const picture = make("canvas", "");
    picture.width = picture.height = 80;
    face.append(picture);
    const row = (name, title) => {
      const button = make("button", "", icon(name === "commons" ? "messages" : name), make("span", "", title), make("small", ""));
      button.type = "button";
      button.dataset.menu = name;
      return button;
    };
    const rows = { feed: row("feed", "Feed the Oogas"), commons: row("commons", "The Commons"), mic: row("mic", "Microphone"),
      sound: row("sound", "Sound"), island: row("island", "Open the island"), plus: row("plus", "My Ooga+"),
      install: row("install", "Install Ooga Chat") };
    rows.plus.hidden = true;
    const note = (name, text) => set(rows[name].querySelector("small"), "textContent", text);
    const close = make("button", "game-menu-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close menu");
    const place = make("h2", "game-menu-place", "Ooga Chat"), where = make("p", "game-menu-time");
    place.id = "oc-menu-title";
    const who = make("b", ""), whoLabel = make("small", "", "Signed in as"), account = make("button", "");
    account.type = "button";
    const menu = make("section", "game-menu oc-menu", make("div", "game-menu-head", make("div", "", place, where), close),
      make("div", "game-menu-list", ...Object.values(rows)), make("div", "game-menu-account", make("p", "", whoLabel, who), account));
    menu.id = "oc-menu";
    menu.setAttribute("role", "dialog");
    menu.setAttribute("aria-labelledby", place.id);
    menu.tabIndex = -1;
    menu.hidden = true;
    root.append(menu);
    // The microphone dialog (microphone-picker.js) opens from its own button: the menu keeps one, out of sight.
    const micPicker = BL.microphonePicker.create();
    let state = null, modal = null, opener = open;
    const wide = matchMedia("(min-width: 1060px)");
    const desktop = () => wide.matches && !document.documentElement.classList.contains("iv-full");
    const messagesTab = root.querySelector("#oc-tab-commons");
    let pinned = true, activeRoom = null;
    const sideButton = (name, label) => {
      const b = make("button", "oc-side-button", icon(name), label);
      b.type = "button";
      b.addEventListener("click", () => { shut(false); act[name](); }, { signal });
      return b;
    };
    const microphone = sideButton("mic", "Microphone");
    const island = sideButton("island", "Open the island"), feedKey = sideButton("feed", "Feed the Oogas");
    // Accounts that opted in before the switch retired can still undo that choice.
    const muteReset = (range) => {
      const reset = make("button", "oc-mute-reset", "Turn off automatic muting");
      reset.type = "button";
      reset.addEventListener("click", () => {
        ctx.media.setMuteDuels(false);
        reset.hidden = true;
        range.focus();
      });
      return reset;
    };
    const slider = make("input", ""), percent = make("output", "");
    Object.assign(slider, { type: "range", min: 0, max: ctx.media.VOLUME_MAX, step: 0.05, id: "oc-voices" });
    const volume = make("label", "", icon("sound"), "Voice volume");
    volume.htmlFor = percent.htmlFor = slider.id;
    const reset = muteReset(slider);
    let painted = -1;
    const paintVolume = () => {
      const value = ctx.media.everyone();
      if (painted === value) return;
      painted = value;
      slider.value = String(value);
      slider.style.setProperty("--fill", `${value / ctx.media.VOLUME_MAX * 100}%`);
      percent.textContent = Math.round(value * 100) + "%";
      slider.setAttribute("aria-valuetext", percent.textContent);
    };
    slider.addEventListener("input", () => { ctx.media.setEveryone(slider.value); paintVolume(); }, { signal });
    const rail = make("aside", "oc-rail",
      make("div", "oc-side-group", make("h2", "", "Ooga Booga Land"), island, feedKey),
      make("div", "oc-side-group oc-audio", make("div", "oc-level oc-sound", volume, percent, slider), reset, microphone));
    rail.setAttribute("aria-label", "Chat navigation and audio");
    root.querySelector(".oc-frame").prepend(rail);

    const shut = (focus = true) => {
      if (menu.hidden) return;
      menu.hidden = true;
      open.setAttribute("aria-expanded", "false");
      if (focus) opener.focus({ preventScroll: true });
    };
    const show = (keyboard, from = open) => {
      opener = from;
      menu.hidden = false;
      open.setAttribute("aria-expanded", "true");
      // A key opens it on its first row; a press, on the menu itself, with no ring drawn.
      if (keyboard) (menu.querySelector(".game-menu-list > button:not(:disabled):not([hidden])") || close).focus({ preventScroll: true });
      else menu.focus({ preventScroll: true });
    };
    open.addEventListener("click", (event) => menu.hidden ? show(!event.detail) : shut(), { signal });
    close.addEventListener("click", () => shut(), { signal });
    menu.addEventListener("keydown", (event) => { if (event.key === "Escape") { event.preventDefault(); shut(); } }, { signal });
    document.addEventListener("pointerdown", (event) => {
      if (!menu.hidden && !menu.contains(event.target) && !open.contains(event.target) && !face.contains(event.target)) shut(false);
    }, { signal });

    // The visitor's own Ooga: the one the island says they own, else a GitHub account's by its login (as a tile's is,
    // ooga-chat-views.js `profileOf`); an X account has none.
    const own = () => {
      const session = state?.mode === "live" && state.session;
      if (!session) return null;
      return ctx.profile?.mine() || (session.identity.provider === "github" ? session.identity.login : null);
    };
    // The face: that Ooga's Character Profile, else the menu.
    face.addEventListener("click", (event) => {
      const who = own();
      if (who && ctx.profile) { shut(false); ctx.profile.open(who); }
      else if (menu.hidden) show(!event.detail, face); else shut();
    }, { signal });
    const paintFace = () => {
      if (!state?.session) return;
      const sheet = BL.oogaChatPortraits?.canvas(own() || "");
      const g = picture.getContext("2d");
      g.clearRect(0, 0, 80, 80);
      if (sheet) g.drawImage(sheet, 0, 0, 80, 80);
    };
    const offFaces = BL.oogaChatPortraits?.onChange(paintFace) || (() => {});

    const chats = () => { shell.select("chat"); update(state); };
    const backToChats = () => { chats(); commons.focus({ preventScroll: true }); };
    back.addEventListener("click", backToChats, { signal });

    const showDialog = (title, id, ...content) => {
      if (modal) return;
      const dialog = make("dialog", "microphone-dialog oc-sound");
      const heading = make("h2", "voice-handoff-title", title);
      heading.id = id;
      dialog.setAttribute("aria-labelledby", id);
      const done = make("button", "foot-button foot-primary", "Done");
      done.type = "button";
      done.addEventListener("click", () => dialog.close());
      dialog.append(heading, make("div", "voice-handoff-body", ...content), make("div", "voice-handoff-actions", done));
      dialog.addEventListener("close", () => { dialog.remove(); modal = null; }, { once: true });
      document.body.append(dialog);
      modal = dialog;
      dialog.showModal();
    };
    const soundDialog = () => {
      const { media } = ctx;
      const level = make("input", "");
      level.type = "range";
      level.min = "0";
      level.max = String(media.VOLUME_MAX);
      level.step = "0.05";
      level.value = String(media.everyone ? media.everyone() : 1);
      level.id = "oc-sound-level";
      const readout = make("output", "oc-sound-value");
      readout.htmlFor = level.id;
      const paint = () => {
        readout.textContent = `${Math.round(Number(level.value) * 100)}%`;
        level.setAttribute("aria-valuetext", readout.textContent);
        level.style.setProperty("--fill", `${Number(level.value) / media.VOLUME_MAX * 100}%`);
      };
      paint();
      level.addEventListener("input", () => { media.setEveryone(level.value); paint(); paintVolume(); });
      const label = make("label", "oc-sound-row", make("span", "", "Everyone's voices"), readout);
      label.htmlFor = level.id;
      const help = make("p", "", "This changes what you hear. Your microphone and individual volume settings stay the same.");
      showDialog("Sound", "oc-sound-title", label, level, help, ...(media.state.muteDuels ? [muteReset(level)] : []));
    };

    const act = {
      feed: () => {
        const loading = BL.oogaChatChunks.load("bananas");
        if (loading) loading.then(() => ctx.feed(), () => {});
        else ctx.feed();
      },
      commons: () => {
        if (desktop()) pinned = !pinned;
        else if (shell.selected === "commons") return backToChats();
        else shell.select("commons");
        update(state);
        (desktop() ? commons : back).focus({ preventScroll: true });
      },
      mic: () => micPicker.button.click(),
      sound: soundDialog,
      island: () => window.open(ctx.island() || ISLAND, "_blank", "noopener,noreferrer"),
      plus: () => {
        if (!rows.plus.hidden && ctx.island()) window.open(ctx.island() + "/?oogaPlus=1", "_blank", "noopener,noreferrer");
      },
      install: () => {
        if (state.device.install === "prompt") install();
        else if (state.device.install === "ios") showDialog("Install Ooga Chat", "oc-install-title",
          "In Safari, tap Share, choose Add to Home Screen, then tap Add.");
      }
    };
    commons.addEventListener("click", () => { shut(false); act.commons(); }, { signal });
    soundKey.addEventListener("click", () => { shut(false); soundDialog(); }, { signal });
    // The menu gives the focus back to its button first, so a dialog a row opens hands it back there as it closes.
    for (const [name, button] of Object.entries(rows)) button.addEventListener("click", () => { shut(); act[name](); }, { signal });
    account.addEventListener("click", () => {
      shut(false);
      if (state?.mode === "live" && state.session) {
        const { actions } = ctx;
        // Host confirmations live in the anchor's panel. The menu itself is outside both panels.
        const destination = shell.selected === "commons" && root.querySelector('.oc-destinations [aria-pressed="true"]');
        if (!destination && shell.selected === "commons" && activeRoom) chats();
        if (actions.signOutFrom) actions.signOutFrom(destination || open, actions.signOut); else actions.signOut();
      } else {
        chats();
        root.querySelector(".oc-provider:enabled:not([hidden])")?.focus();
      }
    }, { signal });

    const update = (next) => {
      if (modal?.open && modal.querySelector("#oc-sound-level") &&
          (next?.mode !== "live" || next.session?.identity.participant !== state.session?.identity.participant)) modal.close();
      state = next;
      if (!state) return;
      const live = state.mode === "live", session = live && state.session, feed = live ? state.boot?.features.feed : "off";
      const contributor = live && BL.oogaChatAuth.gates(state, Date.now()).contributor;
      const room = session ? state.room : null, messages = !!room || contributor, split = desktop();
      if (room !== activeRoom) {
        const leaving = activeRoom && !room;
        activeRoom = room;
        // A room opens on its stage at every width: who is speaking first, its messages one press away.
        if (room) pinned = true;
        if (room || leaving) shell.select("chat");
        const title = room ? "Messages" : "The Commons";
        commons.lastElementChild.textContent = title;
        for (const button of [commons, messagesTab]) {
          button.title = title;
          button.setAttribute("aria-label", title);
        }
      }
      const docked = split && messages && pinned;
      if (split && shell.selected === "commons") shell.select("chat");
      shell.beside(docked ? "commons" : null);
      root.classList.toggle("oc-wide", split);
      root.classList.toggle("oc-docked", !!docked);
      set(rail, "hidden", !split || !session);
      set(reset, "hidden", !ctx.media.state.muteDuels);
      if (split && session) paintVolume();
      if (split) {
        if (commons.getAttribute("aria-expanded") !== String(docked)) commons.setAttribute("aria-expanded", String(docked));
      } else commons.removeAttribute("aria-expanded");
      const onChats = shell.selected !== "commons";
      const inRoom = room && root.querySelector('.oc-chat[data-space="on"]');
      set(back, "hidden", onChats);
      if (!onChats) set(back.lastChild, "textContent", inRoom ? " Room" : " Chats");
      set(brand, "hidden", !onChats);
      set(commons, "hidden", !onChats || !messages);
      set(soundKey, "hidden", !session || split);
      set(face, "hidden", !session);
      if (session) {
        const name = session.identity.display;
        const who = own();
        if (face.dataset.who !== `${name}:${who}`) {
          face.dataset.who = `${name}:${who}`;
          face.setAttribute("aria-label", who ? `${name}'s profile` : `Account menu for ${name}`);
          face.title = who ? `${name} · Profile` : `${name} · Menu`;
          paintFace();
        }
      }
      set(where, "textContent", room?.title || "");
      micPicker.update(ctx.media, !!session, !!state.room);
      const mic = ctx.media.microphone?.();
      const feedOpen = feed === "live" || feed === "demo" && ctx.demo;
      set(feedKey, "hidden", !feedOpen);
      set(microphone, "hidden", micPicker.button.disabled);
      set(rows.feed, "disabled", !feedOpen);
      note("feed", feedOpen ? "Send bananas to the island's Oogas" : "Not open right now");
      set(rows.commons, "disabled", !messages);
      set(rows.commons.querySelector("span"), "textContent", onChats ? commons.title : inRoom ? "Back to room" : "Back to chats");
      const hint = split ? docked ? "Hide the side panel" : "Show the side panel" : room ? "Room chat" : "The island's text chat";
      note("commons", !messages ? "For contributors signed in with GitHub" : onChats ? hint : "Close messages");
      set(rows.mic, "disabled", micPicker.button.disabled);
      note("mic", mic?.active ? `Using ${mic.label}` : micPicker.button.disabled ? "Join voice to choose one" : "Choose your input before joining");
      set(rows.sound, "disabled", !session);
      note("sound", session ? "Adjust everyone’s voice volume" : "Sign in to set");
      note("island", "Ooga Booga Land, in a new tab");
      set(rows.plus, "hidden", !session || session.identity.provider !== "github" || !state.boot.features.oogaPlus || !!state.busy);
      note("plus", "Open your island account in a new tab");
      const way = state.device?.install;
      set(rows.install, "hidden", !way);
      // The rail and the bar already hold these on desktop. Account actions stay in the menu.
      for (const name of ["feed", "commons", "mic", "sound", "island"]) set(rows[name], "hidden", !rail.hidden);
      note("install", way === "ios" ? "How to add it to your Home Screen" : "Keep it on your home screen");
      set(whoLabel, "textContent", session ? "Signed in as" : "Not signed in");
      set(who, "textContent", session ? session.identity.display : "");
      set(account, "textContent", session ? state.busy === "signout" ? "Signing out…" : "Sign out" : "Sign in");
      set(account, "disabled", !live || !!state.busy);
      account.dataset.primary = String(!session);
      account.closest(".game-menu-account").dataset.signed = String(!!session);
    };
    const layout = () => {
      if (!state) return;
      if (shell.selected === "commons") pinned = true;
      if (!wide.matches && root.querySelector("#oc-view-commons")?.contains(document.activeElement)) shell.select("commons");
      update(state);
    };
    wide.addEventListener("change", layout, { signal });
    const fullscreen = new MutationObserver(layout);
    fullscreen.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const dispose = () => {
      listeners.abort();
      fullscreen.disconnect();
      rail.remove();
      offFaces();
      micPicker.dispose();
      modal?.close();
      brand.remove();
      commons.remove();
      soundKey.remove();
      menu.remove();
      picture.remove();
    };
    return { update, dispose, close: shut };
  };
  BL.oogaChatMenu = { create, icon };
})();
