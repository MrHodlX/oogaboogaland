// The island's side of Character Profiles (character-profile.js, worker/src/profiles.js): the one dialog, opened on the
// driven Ooga by its face button (hud.js), from a stats strip in Contributing Oogas (roster-panel.js) or by anything
// else through `BL.profileOpen(handle)`, and the sayings owners saved, which the world's Oogas say in place of their
// files' idle lines (contributors.js `voiceFor`, read from `BL.profileSayings`). Behind the Worker the profile is read
// from and saved to it; served anywhere else, or when it can't be reached, the dialog shows the Ooga with its file's
// name and lines and nothing to edit. Sayings are read once the account's look has answered, and again after a save.
// Opened on another player in the room (`options.player`, their room id, from Online Oogas' names in players.js), the
// profile carries their voice for this visitor: Mute, a volume slider (voice.js `muteLocal`, `setVolume`, kept per
// listener as the roster's were) and, while the island can hold one, a duel (duel.js). They follow the player while the
// profile shows them. A synchronized public row can keep voice controls across a door.
// Local duel eligibility always requires a matching local player.
// The owner connects an X account by signing in with it (worker/src/x-link.js): the page leaves for X and comes back with
// `?xlink=<result>`, which the director passes to `xReturned` after the loading curtain lifts, to show over their profile.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const net = BL.net;
  BL.profileSayings = new Map();
  const HANDLE = /^[A-Za-z0-9-]{1,39}$/;
  const readSayings = async () => {
    try {
      const res = await fetch("/api/profiles/sayings", { credentials: "same-origin", cache: "no-store" });
      const data = res.ok ? await res.json() : null;
      if (!data || !data.sayings || typeof data.sayings !== "object") return;
      const next = new Map(), P = BL.profilePolicy;
      for (const [handle, list] of Object.entries(data.sayings)) {
        if (!HANDLE.test(handle) || !Array.isArray(list) || list.length > P.SAYINGS_MAX || list.some((line) => P.sayingError(line))) continue;
        next.set(handle.toLowerCase(), Object.freeze(list.map((line) => line.trim())));
      }
      BL.profileSayings = next;
    } catch { /* the files' own lines stay */ }
  };
  // Only a page served over http(s) has a Worker to ask: one opened from disk has none.
  const served = /^https?:$/.test(location.protocol);
  let asked = false;
  net.subscribe(() => { if (!asked && served && net.state.backend) { asked = true; readSayings(); } });

  const mine = () => { const own = net.state.me && net.ownCharacter(); return own ? own.handle : null; };
  const local = (handle) => {
    const c = BL.characters.get(handle);
    return c ? { handle: c.handle, display: c.display || c.handle, revision: 0, equipment: null } : null;
  };
  const load = async (handle, update = false, signal) => {
    if (!served || !net.state.backend) return update ? null : local(handle);
    try {
      const res = await fetch(`/api/profile/${encodeURIComponent(handle)}`, { credentials: "same-origin", cache: "no-store", signal });
      const data = res.ok ? await res.json() : null;
      if (data?.profile) return data.profileDates === true ? { ...data.profile, profileDates: true } : data.profile;
      return update ? null : local(handle);
    } catch { return update ? null : local(handle); }
  };
  // The selected player's shortcut uses only an exact public profile match. Never infer a tip from
  // a display name, the body being driven or a local character file.
  const tipAddresses = async (handle, signal) => {
    if (!HANDLE.test(handle)) return null;
    const profile = await load(handle, true, signal);
    if (typeof profile?.handle !== "string" || profile.handle.toLowerCase() !== handle.toLowerCase()) return null;
    const P = BL.profilePolicy;
    const lnurl = P.lnurl(profile.lnurl), onchain = P.onchain(profile.onchain), silent = P.silentPayment(profile.silent);
    return lnurl || onchain || silent ? { handle: profile.handle, lnurl, onchain, silent } : null;
  };
  const askX = (method) => fetch("/auth/x/link", { method, credentials: "same-origin", cache: "no-store", headers: { accept: "application/json" } });
  const X = {
    connect: async (ready) => {
      try {
        const res = await askX("POST"), data = await res.json().catch(() => ({}));
        if (res.ok && typeof data.url === "string" && data.url.startsWith("https://x.com/")) { if (ready()) location.assign(data.url); return ""; }
        return res.status === 401 ? "Sign in again to connect X." : res.status === 429 ? "Too many tries. Wait a minute and try again." : "Couldn't reach X. Try again.";
      } catch { return "Couldn't reach X. Try again."; }
    },
    disconnect: async () => {
      try { const res = await askX("DELETE"); return res.ok ? (await res.json()).profile || null : null; } catch { return null; }
    }
  };
  // Only the two chat panels pass a chat identity. Island proximity audio has its own controls.
  const controls = BL.audienceTiles.profileControls();
  let participant = "";
  const updateChat = () => {
    const call = BL.chatCall;
    const audience = participant && call.room && call.state.audience;
    const row = audience && audience.status === "live" && audience.list.find((p) => p.id === participant);
    controls.update(call, row, row && call.identity()?.participant);
  };
  const petBox = document.createElement("section"), appearance = document.createElement("div"), moderationPanel = document.createElement("div");
  petBox.className = "profile-section profile-pet";
  petBox.hidden = true;
  appearance.className = "profile-collection slab";
  moderationPanel.className = "profile-moderation slab";
  const dialog = BL.characterProfile.create({
    pet: petBox, bedroom: BL.bedroomAccess?.panel, home: BL.bedroomAccess?.home, appearance, moderation: moderationPanel,
    closed: () => { clearModeration(); BL.bedroomAccess?.clear(); },
    badge: controls.badge, volume: controls.volume, accountMarks: true,
    load,
    save: async (body) => {
      try {
        const res = await fetch("/api/profile", { method: "PUT", credentials: "same-origin", cache: "no-store",
          headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
        const data = await res.json().catch(() => ({}));
        return { status: res.status, profile: data.profile || null, errors: data.errors || null };
      } catch { return { status: 0 }; }
    },
    mine: () => net.state.backend ? mine() : null,
    lines: (handle) => BL.characters.get(handle)?.voice?.idle || null,
    preview: async () => { await BL.deferred.load("character-preview"); return !!BL.characterPreview; },
    saved: () => { readSayings(); },
    x: () => net.state.xLink ? X : null,
  });
  // Signed out, the face button's own Ooga (net.js `preferredCharacter`): a returning visitor whose account has an Ooga
  // sees its profile as everyone does, with a way back in to edit it; anyone else (a first visit's default Ooga, or a
  // remembered login with no Ooga yet) gets the default Ooga and how to get one of their own.
  const signIn = () => net.login();
  const makeOoga = () => { if (BL.hud && BL.hud.openRecipe) BL.hud.openRecipe(false); };
  const signedOutOwn = (handle) => {
    if (!net.state.backend || net.state.me) return null;
    const own = net.preferredCharacter();
    if (!own || own.handle.toLowerCase() !== String(handle).toLowerCase()) return null;
    if (BL.characters.get(own.handle)) return { title: "Your Ooga", note: { lead: "You're signed out. Your profile shows as everyone sees it.",
      steps: [{ text: "Sign in to edit it.", actions: [{ label: "Sign in with GitHub", primary: true, run: signIn }] }] } };
    const returning = own.handle !== "Ooga" && own.handle;
    return {
      title: returning ? `Welcome back, ${returning}` : "Welcome to Ooga Booga Land",
      bare: true,
      profile: { handle: own.handle, display: own.display || own.handle, revision: 0, equipment: null, sayings: [] },
      note: net.state.openJoining ? {
        lead: "This is the island's default Ooga. Sign in and you get your own right away.",
        steps: [
          { text: "Sign in with GitHub. No account yet? Making one is free.",
            actions: [{ label: "Sign in with GitHub", primary: true, run: signIn }, { label: "Create a GitHub account", href: "https://github.com/signup" }] },
          { text: "Want it to look like you? Design your own, and a pet if you like. It shows on the island within about a minute.",
            actions: [{ label: "Make my Ooga", run: makeOoga }] }
        ]
      } : {
        lead: returning ? "There's no Ooga for your GitHub account yet. This is the island's default Ooga until yours arrives."
          : "This is the island's default Ooga. Here's how to get one of your own.",
        steps: [
          { text: "Sign in with GitHub. No account yet? Making one is free.",
            actions: [{ label: "Sign in with GitHub", primary: true, run: signIn }, { label: "Create a GitHub account", href: "https://github.com/signup" }] },
          { text: "Make your Ooga. An AI assistant helps you design it, and a pet if you like. It joins the island once it's added.",
            actions: [{ label: "Make my Ooga", run: makeOoga }] },
          { text: "Then sign in to drive it and fill in this profile." }
        ]
      }
    };
  };
  // Another player's voice, built once a page and filled for whoever's profile carries it.
  const V = BL.voice;
  let voice = null, voiceFor = 0;
  // Keep listener preferences keyed by account. Never bind a visible
  // profile to a namesake or promote a directory row into a local actor.
  const member = (id, handle) => {
    const local = net.remotes.get(id), row = net.state.siteRoster?.rows?.get(id);
    if (local && (!row || row.zone === local.zone)) return local;
    return row?.profile && row.profile.toLowerCase() === handle.toLowerCase() && row.audio & 1 ? row : null;
  };
  const target = () => voiceFor && member(voiceFor, dialog.handle);
  const localTarget = () => !!voiceFor && net.remotes.has(voiceFor) && target() === net.remotes.get(voiceFor);
  const canLink = () => net.state.voiceLinks && target() &&
    (localTarget() || !!(net.state.siteRoster?.rows?.get(voiceFor)?.audio & 1));
  const buildVoice = () => {
    const el = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; };
    const box = el("section", "profile-section profile-voice");
    const mute = el("button", "profile-voice-mute"), label = el("label", "profile-voice-label", "Voice for you");
    const slider = el("input", "profile-voice-range"), value = el("output", "profile-voice-value"), away = el("p", "profile-voice-away", "Not on the island right now.");
    const duel = el("button", "menu-button profile-duel", "Challenge to a duel");
    const link = el("button", "profile-voice-mute profile-link");
    mute.type = duel.type = link.type = "button";
    slider.type = "range"; slider.id = "profile-voice-range"; label.htmlFor = slider.id; value.htmlFor = slider.id;
    slider.min = "0"; slider.max = String(V.VOLUME_MAX * 100); slider.step = "5";
    const row = el("div", "profile-voice-row");
    row.append(mute, label, slider, value);
    box.append(row, link, away, duel);
    mute.addEventListener("click", () => { if (target()) V.muteLocal(voiceFor, !V.mutedLocally(voiceFor)); });
    slider.addEventListener("input", () => { if (target()) V.setVolume(voiceFor, Number(slider.value) / 100); });
    link.addEventListener("click", () => { if (canLink()) net.toggleVoiceLink(voiceFor); });
    duel.addEventListener("click", () => { if (localTarget() && BL.duel && BL.duel.challenge(voiceFor)) dialog.close(); });
    voice = { box, mute, slider, value, away, link, duel };
  };
  // Drawn again on every change of voice, room or duel while the profile shows the box; nothing otherwise.
  const paintVoice = () => {
    if (!voice || !voice.box.isConnected) return;
    const rec = target(), here = !!rec, muted = here && V.mutedLocally(voiceFor);
    const level = here ? V.volumeOf(voiceFor) : 1, words = `${Math.round(level * 100)}%`, who = rec ? rec.display : "this player";
    voice.mute.disabled = voice.slider.disabled = !here;
    voice.mute.setAttribute("aria-pressed", String(muted));
    voice.mute.textContent = muted ? "Unmute" : "Mute";
    voice.mute.setAttribute("aria-label", muted ? `Unmute ${who}` : `Mute ${who}`);
    if (document.activeElement !== voice.slider) voice.slider.value = String(Math.round(level * 100));
    voice.slider.setAttribute("aria-label", `Volume for ${who}`); voice.slider.setAttribute("aria-valuetext", words);
    voice.value.textContent = words;
    voice.away.hidden = here;
    voice.link.hidden = !canLink();
    if (!voice.link.hidden) {
      const state = net.voiceLink(voiceFor);
      voice.link.textContent = state === "linked" ? "Break voice link" : state === "asked" ? "Cancel voice link request"
        : state === "incoming" ? "Accept voice link" : "Request voice link";
    }
    voice.duel.hidden = !(localTarget() && BL.duel && BL.duel.offered(voiceFor));
  };
  // A private list belongs to one visit to the moderator's own profile.
  // Only the server decides access and resolves a handle to a GitHub account.
  let moderation = null;
  const clearModeration = () => {
    moderation?.preview?.close();
    moderation?.panel?.close();
    moderationPanel.hidden = true;
    moderation?.box.remove();
    moderation = null;
  };
  net.subscribe(() => { if (moderation && !moderation.current()) clearModeration(); });
  const moderationControls = (handle, self, player) => {
    clearModeration();
    const { me, canBan, moderator, characterRepos } = net.state;
    const canRemove = !self && moderator && characterRepos;
    if (!me || !(canBan || canRemove)) return;
    const el = (tag, cls, text) => { const n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; return n; };
    const button = (label, run) => {
      const b = el("button", "menu-button", label);
      b.type = "button"; b.addEventListener("click", run);
      return b;
    };
    const box = el("section", "profile-section profile-care"), status = el("p", "profile-status");
    const current = () => moderation?.box === box && net.state.me?.id === me.id &&
      (!canBan || net.state.canBan) && (!canRemove || net.state.moderator);
    moderation = { box, current, panel: null, preview: null };
    status.setAttribute("role", "status");
    box.append(el("h3", "profile-section-head", "Moderation"));
    const post = (body, signal) => fetch("/api/characters/moderation", { method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
    const lostAccess = () => {
      moderation.preview?.close();
      moderation.panel?.close();
      box.replaceChildren(status);
      status.textContent = "Moderation access unavailable. Reload to check your account.";
    };
    let busy = false;
    const request = async (body, waiting, feedback = status) => {
      if (!current() || !box.isConnected || busy) return null;
      busy = true;
      feedback.className = "profile-status";
      feedback.textContent = waiting;
      const buttons = box.querySelectorAll("button:enabled:not(.profile-close)");
      for (const b of buttons) b.disabled = true;
      try {
        const res = await post(body, AbortSignal.timeout(15000));
        const data = await res.json();
        if (!current() || !box.isConnected) return null;
        if (res.ok) { feedback.textContent = ""; return data; }
        if (res.status === 401 || res.status === 404) lostAccess();
        else feedback.textContent = res.status === 429 ? "Wait a minute and try again." : data.error || "Couldn’t complete that action.";
      } catch {
        feedback.textContent = "Couldn’t confirm the result. Check again.";
      } finally {
        busy = false;
        for (const b of buttons) b.disabled = false;
      }
      return null;
    };
    if (canBan && self) {
      // Keep the profile draft and scroll position behind the private list.
      const panel = el("dialog", "profile-dialog profile-bans");
      moderation.panel = panel;
      panel.setAttribute("aria-label", "Banned players");
      const head = el("header", "profile-head"), close = button("×", () => panel.close());
      close.className = "profile-close";
      close.setAttribute("aria-label", "Close banned players");
      head.append(el("h2", "profile-title", "Banned players"), close);
      const form = el("form", "profile-ban-search"), search = el("input", "profile-input");
      search.type = "search"; search.autocomplete = "off"; search.maxLength = 40;
      search.placeholder = "GitHub login or ID";
      search.setAttribute("aria-label", "Search banned players by GitHub login or ID");
      const submit = el("button", "menu-button", "Search");
      submit.type = "submit";
      form.append(search, submit);
      const summary = el("div", "profile-ban-summary"), count = el("span", "profile-help");
      count.setAttribute("role", "status");
      const reset = button("Show all", () => loadPage(0, ""));
      summary.append(count, reset);
      const list = el("ul", "profile-ban-list"), pages = el("div", "profile-ban-pages");
      const results = el("div", "profile-ban-results");
      results.append(summary, list, pages);
      panel.append(head, form, status, results);
      // A separate viewer leaves the moderator's draft, filter and place in the list intact.
      const inspect = async ({ id, login, bannedAt }, byline, date, reinstate) => {
        if (!current() || !panel.open || busy || moderation.preview?.open) return;
        const view = el("dialog", "profile-dialog profile-ban-preview");
        moderation.preview = view;
        view.setAttribute("aria-label", `Current Ooga for @${login}`);
        const header = el("header", "profile-head"), dismiss = button("×", () => view.close());
        dismiss.className = "profile-close";
        dismiss.setAttribute("aria-label", "Close Ooga preview");
        header.append(el("h2", "profile-title", "@" + login), dismiss);
        const body = el("div", "profile-ban-body"), source = el("p", "profile-help", "Current repository Ooga");
        const stage = el("div", "profile-stage-wrap"), canvas = el("canvas", "profile-stage");
        canvas.tabIndex = 0;
        canvas.setAttribute("role", "img");
        canvas.setAttribute("aria-label", `@${login}’s Ooga. Drag or use arrow keys to rotate. Scroll or use + and − to zoom.`);
        const note = el("p", "profile-stage-note", "Loading current Ooga…");
        note.setAttribute("role", "status");
        stage.append(canvas, note, el("p", "profile-hint", "Drag to rotate · Scroll or pinch to zoom"));
        const feedback = el("p", "profile-status");
        feedback.setAttribute("role", "status");
        const restore = button("Reinstate", () => reinstate(feedback));
        restore.setAttribute("aria-label", "Reinstate @" + login);
        body.append(source, stage, el("p", "profile-help", `${byline} · ${date}`), feedback, restore);
        view.append(header, body);
        const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 30000);
        let preview, observer;
        view.addEventListener("click", event => { if (event.target === view) view.close(); });
        view.addEventListener("close", () => {
          controller.abort();
          observer?.disconnect();
          preview?.dispose();
          view.remove();
          if (moderation?.preview === view) moderation.preview = null;
        }, { once: true });
        panel.append(view);
        view.showModal();
        const visible = () => current() && panel.open && view.open;
        try {
          const res = await post({ action: "banPreview", id, bannedAt }, controller.signal);
          const data = await res.json();
          if (!visible()) return;
          if (res.status === 401 || res.status === 404) return lostAccess();
          if (!res.ok) {
            note.textContent = res.status === 429 ? "Wait a minute and try again." : data.error || "Current Ooga unavailable.";
            return;
          }
          source.textContent = "Current Ooga · " + data.repo;
          await BL.deferred.load("character-preview");
          if (!visible()) return;
          preview = BL.characterPreview.create(canvas);
          preview.resize();
          preview.showBaked(data.model);
          stage.dataset.state = "ready";
          note.textContent = "";
          if (typeof ResizeObserver === "function") {
            observer = new ResizeObserver(() => preview.resize());
            observer.observe(canvas);
          }
        } catch {
          if (visible()) note.textContent = "Couldn’t display the current Ooga. Try again.";
        } finally { clearTimeout(timer); }
      };
      const loadPage = async (after, query) => {
        if (busy) return;
        search.value = query;
        search.readOnly = true;
        status.textContent = "";
        const page = await request({ action: "bans", after, search: query }, "Loading banned players…", count);
        search.readOnly = false;
        if (!panel.open) return;
        list.replaceChildren(); pages.replaceChildren();
        reset.hidden = !query;
        if (!page) return;
        const describe = () => {
          const n = list.childElementCount;
          if (after || page.next) count.textContent = `${n} on this page`;
          else if (query) count.textContent = n ? `${n} match${n === 1 ? "" : "es"}` : "No matching players.";
          else count.textContent = n ? `${n} active ban${n === 1 ? "" : "s"}` : "No banned players.";
        };
        const dates = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric",
          hour: "numeric", minute: "2-digit", timeZoneName: "short" });
        for (const ban of page.bans) {
          const { id, login, bannedAt, bannedBy } = ban;
          const row = el("li", "profile-ban"), who = el("div", "profile-section");
          const date = dates.format(bannedAt * 1000);
          const byline = bannedBy ? "Banned by " + (bannedBy.login ? "@" + bannedBy.login : "GitHub ID " + bannedBy.id) : "Moderator unknown";
          const name = button("@" + login, () => inspect(ban, byline, date, reinstate));
          name.className = "profile-ban-name";
          name.setAttribute("aria-haspopup", "dialog");
          name.setAttribute("aria-label", `View @${login}’s current Ooga`);
          const identity = el("div", "profile-identity");
          identity.append(name, el("span", "profile-help", "ID " + id));
          const when = el("time", "profile-help", date);
          when.dateTime = new Date(bannedAt * 1000).toISOString();
          who.append(identity, el("span", "profile-help", byline), when);
          const reinstate = feedback => {
            dialog.confirmAction(`Reinstate @${login}?`, `GitHub account #${id} will be able to sign in to OBL again.`, "Reinstate", "Cancel", async () => {
              if (!row.isConnected || !await request({ action: "unban", id, bannedAt }, "Reinstating…", feedback) || !panel.open) return;
              moderation.preview?.close();
              const next = row.nextElementSibling || row.previousElementSibling;
              row.remove();
              describe();
              status.className = "profile-saved";
              status.textContent = `@${login} can sign in again.`;
              (next?.querySelector("button") || search).focus();
            }, { positive: true });
          };
          const restore = button("Reinstate", () => reinstate(status));
          restore.setAttribute("aria-label", "Reinstate @" + login);
          row.append(who, restore);
          list.append(row);
        }
        describe();
        if (after) pages.append(button("First page", () => loadPage(0, query)));
        if (page.next) pages.append(button("Next page", () => loadPage(page.next, query)));
        results.scrollTop = 0;
        if (document.activeElement !== search) close.focus({ preventScroll: true });
      };
      form.onsubmit = event => {
        event.preventDefault();
        loadPage(0, search.value.trim().replace(/^[@#]/, ""));
      };
      const open = button("Banned players", () => {
        panel.showModal();
        loadPage(0, "");
      });
      open.setAttribute("aria-haspopup", "dialog");
      panel.addEventListener("click", event => { if (event.target === panel) panel.close(); });
      panel.addEventListener("close", () => {
        if (panel.open) return;
        if (current()) moderation.preview?.close();
        search.value = count.textContent = "";
        if (status.parentNode === panel) status.textContent = "";
        reset.hidden = true;
        list.replaceChildren(); pages.replaceChildren();
      });
      reset.hidden = true;
      box.append(open, panel);
    }
    if (canRemove) {
      const c = BL.characters.get(handle), bundled = c && !c.temporary && !c.met;
      const remove = button("Remove character", () => {
        const words = bundled ? "They’ll use the island’s built-in copy of this Ooga. They can still play."
          : "They can still play as a default Ooga. This stops them publishing characters.";
        dialog.confirmAction(`Remove @${handle}’s character?`, words, "Remove character", "Cancel", async () => {
          if (await request({ action: "block", handle }, "Removing character…")) status.textContent = "Character removed.";
        });
      });
      box.append(remove);
    }
    if (canBan && !self) {
      const ban = button("Ban account", async () => {
        const account = await request({ action: "account", handle, id: player || undefined }, "Checking account…");
        if (!account) return;
        const { id, login } = account;
        dialog.confirmAction(`Ban @${login} from OBL?`, `GitHub account #${id} will be signed out and its published characters removed. This ban lasts until an admin or maintainer reinstates the account.`,
          "Ban account", "Cancel", async () => {
            if (!await request({ action: "ban", id, login }, "Banning account…")) return;
            box.replaceChildren(status);
            status.textContent = `@${login} is banned.`;
          });
      });
      box.append(ban);
    }
    if (!self) box.append(status);
    moderationPanel.append(box);
    moderationPanel.hidden = false;
  };
  V.subscribe(paintVoice); net.subscribe(paintVoice); net.subscribeRoster(paintVoice); net.subscribeDuel(paintVoice);
  // Re-check the live player on click, including after a model refresh or an account change.
  const petButton = document.createElement("button"), petHint = document.createElement("p");
  petButton.className = "menu-button"; petButton.type = "button";
  petButton.setAttribute("aria-live", "polite");
  petHint.className = "profile-voice-away"; petHint.setAttribute("role", "status");
  petBox.append(petButton, petHint);
  const petOwner = () => {
    if (voiceFor || !BL.equipment?.state.supported) return null;
    const c = BL.petPresence.player, name = mine()?.toLowerCase();
    return name && name === dialog.handle.toLowerCase() && c?.traits.name.toLowerCase() === name ? c : null;
  };
  const paintPet = () => {
    if (!dialog.node?.open) return;
    const c = petOwner();
    petBox.hidden = !c;
    if (!c) return;
    const s = BL.equipment.state;
    petButton.disabled = !c.pet || !s.loaded || s.busy;
    const label = s.busy ? "Saving…" : s.record.trip > 0 ? "Show pet" : "Hide pet";
    if (petButton.textContent !== label) petButton.textContent = label;
    petHint.textContent = s.error || (!c.pet ? "No pet selected" : "");
    petHint.hidden = !petHint.textContent;
  };
  petButton.addEventListener("click", async () => {
    const c = petOwner(), pet = c?.pet;
    if (!pet || !dialog.node?.open) return;
    const away = BL.equipment.state.record.trip > 0;
    const hint = pet.mount ? "Land and dismount first" : pet.solo ? "Return to Ooga first"
      : c.hop || c.hopV || c.jet?.thrust ? "Land first"
      : c.camp?.seat || c.grabbedBy || c.ladder?.plane || pet.hold || !away && (!pet.warm || !pet.node.visible || pet.mode) ? "Stand on open ground first" : "";
    if (hint) { petHint.textContent = hint; petHint.hidden = false; return; }
    await BL.equipment.setAway(!away);
    paintPet();
  });
  BL.equipment?.subscribe(paintPet);
  net.subscribe(paintPet);
  // This visitor alone sees these choices. Keep restore available on
  // their own profile after a player goes offline or changes their login.
  const looks = document.createElement("section");
  const lookControls = (handle, self) => {
    looks.replaceChildren();
    looks.className = self ? "profile-section profile-care" : "profile-section";
    const visibility = BL.characters.visibility;
    if (!visibility || !BL.characterLive) return null;
    const button = (text, run) => {
      const b = document.createElement("button");
      b.className = self ? "profile-voice-mute" : "menu-button"; b.type = "button"; b.textContent = text;
      b.addEventListener("click", run);
      looks.append(b);
    };
    if (self) {
      for (const [id, name] of visibility.entries()) button("Restore @" + name + " on this device", () => {
        BL.characterLive.setHidden(name, false, id);
        lookControls(handle, true);
      });
    } else {
      const heading = document.createElement("h3");
      heading.className = "profile-section-head"; heading.textContent = "On this device";
      looks.append(heading);
      const hide = !visibility.hidden(handle);
      button((hide ? "Hide" : "Restore") + " custom look & actions", () => {
        if (BL.characterLive.setHidden(handle, hide)) {
          if (!BL.characters.get(handle)) dialog.refresh(handle);
          lookControls(handle, false);
          looks.querySelector("button").focus({ preventScroll: true });
        } else looks.append("Restore another look first. This device can hide 256 players.");
      });
    }
    return looks.childElementCount ? looks : null;
  };
  const personal = document.createElement("div");
  personal.className = "profile-interactions";
  BL.profileOpen = (handle, options) => {
    participant = options?.participantId || "";
    if (options?.commons && BL.chatCall.room) {
      const login = handle.toLowerCase();
      participant = BL.chatCall.state.audience.list.find((p) => p.id.startsWith("gh:") && p.login.toLowerCase() === login)?.id || "";
    }
    updateChat();
    const own = signedOutOwn(handle);
    const player = options && Number.isSafeInteger(options.player) && typeof handle === "string" &&
      member(options.player, handle) ? options.player : 0;
    if (player && !voice) buildVoice();
    const name = BL.characters.get(handle)?.handle || handle;
    const self = !!own || name.toLowerCase() === (mine() || net.state.me?.login)?.toLowerCase();
    const controls = lookControls(name, self);
    moderationControls(name, self, options?.player);
    voiceFor = player;
    const viewed = watching = watchProfile(options?.player, handle);
    // Keep local appearance preferences separate from live voice and duel actions.
    appearance.hidden = self || !controls;
    appearance.replaceChildren(...(appearance.hidden ? [] : [controls]));
    const guest = !self && BL.bedroomAccess?.guest;
    personal.replaceChildren(...[player && voice.box, self && controls, guest].filter(Boolean));
    const aside = player || (self && controls) || guest ? personal : null;
    BL.bedroomAccess?.show(name, self, player, options?.guests);
    const opened = dialog.open(own ? own.profile ? own.profile.handle : handle : handle, { ...options, ...own, aside, showHome: !self });
    paintPet();
    paintVoice();
    if (!viewed) return opened;
    return Promise.resolve(opened).then(result => {
      if (watching === viewed) { viewed.busy = false; refreshOutfit(); }
      return result;
    });
  };
  // Changes during an open or a refresh collapse into one further read.
  // Check the public binding again after the response, including travel,
  // a closed dialog or a second visit to the same profile.
  let watching = null;
  function watchProfile(id, handle) {
    if (!Number.isSafeInteger(id) || typeof handle !== "string") return null;
    const row = net.state.siteRoster?.rows?.get(id);
    return { id, handle: handle.toLowerCase(), revision: row?.outfit, generation: row?.generation, busy: true };
  }
  function publicRow(view) {
    if (view !== watching || !dialog.node?.open || dialog.handle.toLowerCase() !== view.handle) return null;
    const row = net.state.siteRoster?.rows?.get(view.id);
    return row?.profile?.toLowerCase() === view.handle && Number.isSafeInteger(row.outfit) ? row : null;
  }
  function refreshOutfit() {
    const view = watching;
    if (!view || view.busy) return;
    const row = publicRow(view);
    if (!row || row.outfit === view.revision && row.generation === view.generation) return;
    view.busy = true;
    view.generation = row.generation;
    view.revision = row.outfit;
    load(view.handle, true).then(profile => {
      if (watching !== view) return;
      view.busy = false;
      const current = publicRow(view);
      if (!current) { view.revision = undefined; return; }
      if (current.generation !== view.generation || current.outfit !== view.revision) { refreshOutfit(); return; }
      if (profile?.handle?.toLowerCase() === view.handle) dialog.refresh(view.handle, profile.equipment || null);
    });
  }
  net.subscribeRoster(refreshOutfit);
  // Redraw an open profile on a published revision and reapply the visitor's outfit after a save on another page.
  if (BL.characterLive) BL.characterLive.subscribe((handle) => dialog.refresh(handle));
  let outfitRevision = -1;
  if (BL.equipment) BL.equipment.subscribe(async (state) => {
    const revision = state.record.revision, own = mine();
    if (state.busy || revision === outfitRevision) return;
    const first = outfitRevision < 0;
    outfitRevision = revision;
    if (first || !own || !dialog.node || !dialog.node.open || dialog.handle.toLowerCase() !== own.toLowerCase()) return;
    const p = await load(own);
    if (p && outfitRevision === revision) dialog.refresh(own, p.equipment || null);
  });
  const X_WORDS = { linked: "Your X account is connected.", denied: "X wasn't connected.", failed: "Couldn't connect X. Try again.",
    unavailable: "X isn't answering right now. Try again later.", "rate-limited": "X is busy right now. Try again in a few minutes." };
  // Back from X: the owner's profile with how it went over it, once the account has answered.
  const xReturned = (result) => {
    const lead = X_WORDS[result];
    let stop = null, shown = false;
    const show = () => {
      const own = mine();
      if (!lead || shown || !own) return;
      shown = true;
      if (stop) stop();
      BL.profileOpen(own, { note: { lead } });
    };
    show();
    if (lead && !shown && !net.state.resolved) stop = net.subscribe(show);
  };
  BL.profileIsland = { dialog, tipAddresses, readSayings, xReturned, updateChat };
})();
