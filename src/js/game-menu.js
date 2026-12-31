// The rail at the top right holds Sign in, chips, the microphone, notifications and Menu.
// The menu opens scene actions and windows. Map, Controls and Sound bind directly to their menu buttons.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const create = () => {
    const $ = (id) => document.getElementById(id);
    const button = $("rail-menu");
    const plus = BL.oogaPlus.create(button);
    const panel = $("game-menu"), place = $("game-menu-place"), time = $("game-menu-time");
    const account = $("game-menu-account"), accountLabel = $("game-menu-account-label");
    const accountName = $("game-menu-account-name"), accountButton = $("game-menu-account-button");
    const leaveItem = $("game-menu-leave"), hereList = $("game-menu-here");
    const sheetNode = $("sheet");
    const signIn = $("account-top");
    $("rail").hidden = false;
    const listeners = [];
    const on = (node, type, fn, options) => { node.addEventListener(type, fn, options); listeners.push(() => node.removeEventListener(type, fn, options)); };

    // Each menu row opens its panel or brings an existing window to the front.
    const panelList = $("game-menu-panels");
    const ABOUT = { bananas: "Donations and the top donors", roster: "Everyone who builds the island", players: "Who is online, and where",
      chat: "Message everyone on the island", poker: "The tables and your seat", cloud: "Ooga Chat's speakers and listeners" };
    const LOCKED = ["players", "chat", "cloud"], PLACE = ["poker"];
    const rows = new Map(), closers = [];
    // A panel wherever it stands: in the drawer, or in a window of its own beside it.
    const panelOf = (name) => document.querySelector(`.sheet .panel[data-panel="${name}"]`);
    const badge = (node, count) => {
      const text = count > 99 ? "99+" : String(count);
      if (node.hidden !== !count) node.hidden = !count;
      if (node.textContent !== text) node.textContent = text;
    };
    for (const node of panelList.children) {
      const name = node.dataset.panelName, target = panelOf(name);
      const title = document.createElement("span"), about = document.createElement("small"), count = document.createElement("b");
      title.textContent = target.querySelector(".panel-title h2 [data-sign]")?.getAttribute("aria-label") || target.getAttribute("aria-label");
      about.textContent = ABOUT[name];
      count.className = "tab-count"; count.hidden = true;
      node.append(title, about, count);
      rows.set(name, { node, count, about });
    }
    // The × on every panel's title, once.
    const addButtons = () => {
      for (const head of document.querySelectorAll(".sheet .sheet-content > .panel > .panel-title")) {
        if (head.querySelector(":scope > .people-close")) continue;
        const shut = document.createElement("button");
        shut.type = "button"; shut.className = "people-close"; shut.setAttribute("aria-label", "Close"); shut.title = "Close";
        shut.textContent = "\u00d7";
        head.append(shut);
        closers.push(shut);
      }
    };
    const showCounts = () => {
      if (panel.hidden) return;
      for (const name of BL.sheet.names()) badge(rows.get(name).count, BL.sheet.unread(name));
    };
    // The rows, as the menu opens and while it is up, under Map, Controls and Sound: the place's own (the Ember Den's) first.
    const listPanels = () => {
      if (document.body.dataset.activeScene === "studio") { panelList.hidden = true; return; }
      const open = BL.sheet.names(), signedIn = !!BL.net?.state.me;
      const names = signedIn ? open : BL.sheet.names(true).filter((name) => open.includes(name) || LOCKED.includes(name));
      const place = [], island = [];
      for (const name of names) {
        const { node, about } = rows.get(name), shut = !open.includes(name);
        node.disabled = shut;
        about.textContent = shut ? "Sign in to open" : ABOUT[name];
        const up = String(BL.sheet.visible(panelOf(name)));
        if (node.dataset.open !== up) node.dataset.open = up;
        (PLACE.includes(name) ? place : island).push(node);
      }
      panelList.replaceChildren(...place, ...island);
      panelList.hidden = !place.length && !island.length;
      showCounts();
    };
    const pick = (name) => {
      BL.sheet.selectTab(name, true);
      addButtons();
      const target = panelOf(name);
      if (!target.contains(document.activeElement)) target.querySelector(".people-close")?.focus({ preventScroll: true });
    };
    // The × closes its own panel's window, wherever it stands beside the drawer.
    on(sheetNode.parentElement, "click", (e) => {
      const shut = e.target.closest(".sheet .people-close");
      if (!shut) return;
      const name = shut.closest(".panel")?.dataset.panel;
      if (name) BL.sheet.closePanel(name);
      button.focus({ preventScroll: true });
    });
    const offNotices = BL.sheet.subscribeNotices(showCounts);
    on(document, "sheetchange", () => { addButtons(); if (!panel.hidden) listPanels(); });
    addButtons();

    // The director updates the scene names when the visitor changes zones.
    const visibleText = (selector) => {
      for (const node of document.querySelectorAll(selector)) if (!node.hidden && node.textContent.trim()) return node.textContent.trim();
      return "";
    };
    // The menu's title in the island's carved letters, as the panels' titles are, its words its label: ₿ and an accented
    // letter carved as the plain letter and a · as a dash. A name with any other letter the signs lack stays plain text.
    const carve = (node, name) => {
      if (node.getAttribute("aria-label") === name) return;
      const words = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u20bf/g, "B").replace(/\u00b7/g, "-");
      if ([...words].every((ch) => ch === " " || BL.signGlyphs.SIGN_GLYPHS[ch])) BL.signGlyphs.letter(node, words);
      else { node.removeAttribute("role"); node.textContent = name; }
      node.setAttribute("aria-label", name);
    };
    // The way out of where the visitor stands, back to its parent zone: the place's Leave button, named by its words or,
    // for a place's name alone ("Arcade", "Factory"), back to it, unless the scene says otherwise (`wayOut(banner)`,
    // `{ label, take }` or null: ₿IFRÖST, DSB Land, the Ember Den and Ooga Arcade, left only on foot).
    let way = null;
    const wayOut = (scene) => {
      const leave = scene && document.querySelector(`.topbar [data-scene="${scene}"] [data-action="leave"], .topbar [data-scene="${scene}"][data-action="leave"]`);
      const words = leave ? leave.textContent.trim() : "";
      const banner = leave ? { label: /^(leave|back|exit)\b/i.test(words) ? words : `Back to the ${words}`, take: () => leave.click() } : null;
      const own = BL.scenes[scene];
      return own && own.wayOut ? own.wayOut(banner) : banner;
    };
    // The place's own items over the menu's (the scene's `menuItems()`, a list of `{ label, pressed, pair, take }`, or
    // nothing): what a screen over the banner would otherwise show beside the rail, such as the Ember Den's 2D table's
    // buttons (scene-poker.js), each pressing its own button as the menu's other items do. Items in a row with the same
    // `pair` stand side by side in one row, as a switch between them (the 3D and 2D views).
    let here = [];
    const listHere = (scene, name) => {
      const own = BL.scenes[scene];
      here = (own && own.menuItems && own.menuItems()) || [];
      if (scene === "arcade" || BL.gameNet.offers(BL.arcadeProgram.kind)) {
        here = [...here, { label: "Ooga Arcade · Games & live play", take: () => BL.arcadeLive.open() }];
      }
      hereList.hidden = !here.length;
      hereList.setAttribute("aria-label", name);
      hereList.replaceChildren();
      let pairRow = null;
      here.forEach((item, i) => {
        const row = document.createElement("button");
        row.type = "button"; row.dataset.menu = "here"; row.dataset.index = String(i);
        row.textContent = item.label;
        if (item.pressed) row.setAttribute("aria-pressed", "true");
        if (!item.pair) { pairRow = null; hereList.append(row); return; }
        if (!pairRow || pairRow.dataset.pair !== item.pair) {
          pairRow = document.createElement("div");
          pairRow.className = "game-menu-pair"; pairRow.dataset.pair = item.pair; pairRow.setAttribute("role", "group");
          hereList.append(pairRow);
        }
        pairRow.append(row);
      });
    };
    const render = () => {
      const scene = document.body.dataset.activeScene || "", studio = scene === "studio";
      // A game without a scene label (Ooga Drop, Orbit, Mine, Block Frenzy) goes by its title card's name.
      const card = scene ? document.querySelector(`[data-intro="${scene}"][aria-label], #${CSS.escape(scene)}-intro[aria-label]`) : null;
      const name = visibleText(`.scene-names > p[data-scene="${scene}"]`) || card?.getAttribute("aria-label") || "Ooga Booga Land";
      carve(place, name);
      listHere(scene, name);
      time.hidden = studio;
      listPanels();
      way = wayOut(scene);
      leaveItem.hidden = !way;
      if (way) leaveItem.textContent = way.label;
      const net = BL.net && BL.net.state, me = net && net.me, accounts = !!(net && net.backend);
      account.hidden = studio && !accounts;
      accountLabel.textContent = me ? "Signed in as" : "Not signed in";
      accountName.textContent = me ? me.display : accounts ? "Sign in to play your own Ooga" : "Sign-in isn't available";
      accountButton.textContent = me ? "Sign out" : "Sign in with GitHub";
      accountButton.dataset.primary = String(!me && accounts);
      accountButton.disabled = !me && !accounts;
      $("game-menu-plus").hidden = !me || !net.oogaPlus;
    };
    const offNet = BL.net ? BL.net.subscribe(() => { plus.accountChanged(); if (!panel.hidden) render(); }) : null;

    // Under the menu button, its right edge on the button's, inside the window.
    const fit = () => {
      const r = button.getBoundingClientRect(), width = Math.min(320, window.innerWidth - 16);
      panel.style.setProperty("--game-menu-top", `${Math.round(r.bottom + 8)}px`);
      panel.style.setProperty("--game-menu-right", `${Math.round(Math.max(8, Math.min(window.innerWidth - r.right, window.innerWidth - width - 8)))}px`);
    };
    const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
    const focusables = () => [...panel.querySelectorAll(FOCUSABLE)].filter((el) => !el.hidden && el.getClientRects().length > 0);
    const onOutside = (e) => { if (!panel.contains(e.target) && !button.contains(e.target)) close(); };
    // Escape closes the menu alone; Tab stays inside the open menu dialog.
    const onKey = (e) => {
      if (panel.hidden) return;
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        close();
        return;
      }
      if (e.key !== "Tab") return;
      const list = focusables();
      if (!list.length) { e.preventDefault(); panel.focus({ preventScroll: true }); return; }
      const first = list[0], last = list[list.length - 1], active = document.activeElement;
      if (e.shiftKey && (active === first || active === panel || !panel.contains(active))) { e.preventDefault(); last.focus({ preventScroll: true }); }
      else if (!e.shiftKey && (active === last || !panel.contains(active))) { e.preventDefault(); first.focus({ preventScroll: true }); }
    };
    const open = () => {
      if (!panel.hidden) return;
      panel.hidden = false;
      render(); fit();
      button.setAttribute("aria-expanded", "true");
      window.addEventListener("resize", fit);
      window.addEventListener("keydown", onKey, true);
      document.addEventListener("pointerdown", onOutside, true);
      panel.focus({ preventScroll: true });
    };
    const close = (restore = true) => {
      if (panel.hidden) return;
      const returnFocus = restore && panel.contains(document.activeElement);
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
      window.removeEventListener("resize", fit);
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onOutside, true);
      if (returnFocus) button.focus({ preventScroll: true });
    };
    const items = {
      plus: plus.open,
      leave: () => { if (way) way.take(); },
      here: (row) => here[Number(row.dataset.index)]?.take(),
      panel: (row) => pick(row.dataset.panelName),
    };
    on(button, "click", () => { button.blur(); if (panel.hidden) open(); else close(); });
    on($("game-menu-close"), "click", () => close());
    on(accountButton, "click", () => { close(false); signIn.click(); });
    on(panel, "click", (e) => {
      const item = e.target.closest("[data-menu]");
      if (!item || item.disabled) return;
      // A scene action can open a dialog. Give it a visible place to return focus.
      const sceneAction = item.dataset.menu === "here" || item.dataset.menu === "plus";
      close(sceneAction);
      items[item.dataset.menu]?.(item);
      // Without a dialog, Space and Enter belong to the scene again.
      if (sceneAction && document.activeElement === button) button.blur();
    }, true);
    return {
      open,
      close() { close(); plus.close(); },
      dispose() {
        close();
        plus.dispose();
        if (offNet) offNet();
        offNotices();
        for (const shut of closers) shut.remove();
        closers.length = 0;
        for (const off of listeners) off();
        listeners.length = 0;
      },
    };
  };

  BL.gameMenu = { create };
})();
