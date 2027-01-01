// Menu opens the island panels. Each desktop window remembers its own position and size.
// A phone shows one bottom drawer without overwriting the saved desktop windows.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const KEY = "oogaboogaland.sheet.v1", NAMES = ["bananas", "roster", "players", "chat", "cloud", "poker"], DOCKS = ["left", "right", "bottom", "free"];
  // A touch drawer's sticks need this much of the screen left over it.
  const STICK_ROOM = 320;
  // Whether a sheet has a box, as a ResizeObserver last reported it: its answers come after layout, so asking forces
  // none, where `getClientRects` after the HUD's writes forces one each frame. A sheet with no box (display: none above
  // it) reports 0x0. Until it has reported, or while it reports none, the exact read decides, so only a sheet coming
  // back into view pays for a layout.
  const boxed = new WeakMap();
  let boxWatch = null;
  const hasBox = (owner) => {
    const known = boxed.get(owner);
    if (known) return true;
    if (known === undefined) {
      if (!boxWatch) boxWatch = new ResizeObserver((entries) => {
        for (const entry of entries) { const size = entry.borderBoxSize[0]; boxed.set(entry.target, size.inlineSize > 0 || size.blockSize > 0); }
      });
      boxWatch.observe(owner);
      boxed.set(owner, false);
    }
    return !!owner.getClientRects().length;
  };
  const visible = (panel) => {
    const owner = panel.closest(".sheet");
    return !!owner && !panel.hidden && !owner.hidden && owner.dataset.open === "true" && hasBox(owner);
  };
  // The visual viewport, read again only after it or the window changed: its reads force a layout once the HUD has
  // written. These listeners are the page's first, so the sheet's own `layout` on the same events reads it fresh.
  const view = { x: 0, y: 0, width: 0, height: 0 };
  let viewStale = true;
  const staleView = () => { viewStale = true; };
  window.addEventListener("resize", staleView);
  if (window.visualViewport) { window.visualViewport.addEventListener("resize", staleView); window.visualViewport.addEventListener("scroll", staleView); }
  // A touch drawer's default height in percent of the screen, from native.css's :root, read once a page when first needed.
  let drawerShare = NaN;
  // Unread counts belong to the page. The menu and the bell subscribe to their changes.
  const badges = { players: 0, chat: 0, cloud: 0 };
  // What the counts are of, oldest first, for the banner's bell (notification-bell.js): a line for each sign-in and sign-out (`note`, its `kind`
  // "in" or "out" choosing the line's mark), and for The Commons a line a run of messages, "3 new messages": lines
  // heard one after another with no other notice between them share one. At most NOTICES_KEPT lines; older ones are
  // only counted (`earlier`). A tab's lines go with its count. Each line keeps `at`, the second its latest event was heard.
  const NOTICES_KEPT = 8;
  const notices = [], earlier = { players: 0, chat: 0, cloud: 0 };
  const noticeSubscribers = new Set();
  // A line as the bell words it: a run of messages counted, any other line its own text.
  const worded = (n) => ({ name: n.name, kind: n.kind, at: n.at, text: n.kind === "chat" ? `${n.count > 99 ? "99+" : n.count} new ${n.count === 1 ? "message" : "messages"} in The Commons` : n.text });
  // Subscribers hear the line a change added or grew (the bell's pop-ups), or null for any other change.
  const changed = (added = null) => {
    const line = added && worded(added);
    for (const fn of noticeSubscribers) fn(line);
  };
  // Runs of messages left side by side, once the line between them has gone, are one run.
  const mend = () => {
    for (let i = notices.length - 1; i > 0; i--) if (notices[i].kind === "chat" && notices[i - 1].kind === "chat") {
      notices[i - 1].count += notices[i].count;
      notices[i - 1].at = Math.max(notices[i - 1].at, notices[i].at);
      notices.splice(i, 1);
    }
  };
  const forget = (name) => {
    for (let i = notices.length - 1; i >= 0; i--) if (notices[i].name === name) notices.splice(i, 1);
    earlier[name] = 0;
    mend();
  };
  const trim = () => { if (notices.length > NOTICES_KEPT) earlier[notices.shift().name]++; };
  const setBadge = (name, count) => {
    const more = count - badges[name];
    if (!more) return;
    badges[name] = count;
    let added = null;
    if (!count) forget(name);
    else if (name === "chat" && more > 0) {
      added = notices[notices.length - 1];
      const at = Math.floor(Date.now() / 1000);
      if (added && added.name === "chat") { added.count += more; added.at = at; }
      else { added = { name, key: null, kind: "chat", text: "", count: more, at }; notices.push(added); trim(); }
    }
    changed(added);
  };
  // One event on a tab, counted and listed. `key` names a line that `unnote` may take back, count and all.
  const note = (name, text, key = null, kind = "") => {
    const n = { name, key, kind, text, count: 1, at: Math.floor(Date.now() / 1000) };
    notices.push(n);
    badges[name]++;
    trim();
    changed(n);
  };
  const unnote = (name, key) => {
    let i = notices.length - 1;
    while (i >= 0 && (notices[i].name !== name || notices[i].key !== key)) i--;
    if (i >= 0) { notices.splice(i, 1); mend(); }
    else if (earlier[name]) earlier[name]--;
    else return;
    badges[name]--;
    changed();
  };
  // Menu and the bell both mark notices read. Only a panel opened from Menu may take focus.
  const watchViews = (panel, fn) => panel.addEventListener("sheetview", fn);
  const attending = (panel) => visible(panel) && document.hasFocus() && panel.contains(document.activeElement);
  const COUNTED = ["players", "chat", "cloud"];
  // The bell's view of them: the lines newest first (a run of messages worded), how many earlier ones there were and the
  // three counts' sum. `subscribeNotices` hears every change, with the line it added or grew (`changed`).
  const noticeList = () => {
    const lines = [];
    for (let i = notices.length - 1; i >= 0; i--) lines.push(worded(notices[i]));
    return { lines, earlier: earlier.players + earlier.chat + earlier.cloud, unread: badges.players + badges.chat + badges.cloud };
  };
  const subscribeNotices = (fn) => { noticeSubscribers.add(fn); return () => noticeSubscribers.delete(fn); };
  // The visitor read them in the bell: each counted tab hears what opening it says (`sheetview`), so the file that keeps
  // its count clears it, as it does when the tab opens.
  const acknowledge = () => {
    for (const name of COUNTED) if (badges[name]) document.querySelector(`.panel[data-panel="${name}"]`)?.dispatchEvent(new Event("sheetview"));
  };
  const readRect = (rect) => rect && [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite)
    && Math.abs(rect.x) <= 100000 && Math.abs(rect.y) <= 100000 && rect.width > 0 && rect.width <= 10000
    && rect.height > 0 && rect.height <= 10000 ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
  // Scene HUDs come and go, but the latest choice belongs to this page even when
  // storage is blocked. Only explicit panel changes update it; game hiding does not.
  let shared = null, live = null;
  // An invitation at startup can defer a restored chat window without changing its saved layout.
  let deferredPanel = null;
  const deferRestore = (name) => {
    if (deferredPanel === name) return;
    deferredPanel = name;
    live?.refresh();
  };
  // Tabs a scene offers while it needs them (`offer`): the Ember Den's seat (`poker`) while seated in 3D.
  const offered = new Set();
  // Whether each offered tab was showing when last seen (`offers` in the saved layout): the next offer opens it, or
  // leaves it in Menu, as the visitor left it, and only a tab never seen before follows the scene's `open`.
  let offerShown = null;
  const create = ({ signal }) => {
    const root = document.getElementById("sheet"), parent = root.parentElement;
    const content = root.querySelector(".sheet-content");
    const panels = [...content.children];
    const windows = [], listeners = [], bottom = window.matchMedia("(width < 1140px)"), coarse = window.matchMedia("(pointer: coarse)");
    const phone = window.matchMedia("(pointer: coarse) and (max-width: 720px), (pointer: coarse) and (max-height: 500px)");
    // A touch drawer's default height, from style.css: it can be dragged back to this, and the sticks always fit over it.
    const drawerHeight = (b) => {
      if (Number.isNaN(drawerShare)) drawerShare = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--drawer-share")) / 100;
      return Math.ceil(b.height * drawerShare);
    };
    // A phone on its side leaves too short a drawer to stack the Bananas panel's title, a row of its slab and its 44px
    // Feed the Oogas, so while that panel shows there its drawer stands at least BANANA_DRAWER tall (style.css gives
    // the untouched drawer the same), its saved size untouched for the other tabs.
    const BANANA_DRAWER = 200, shortLandscape = window.matchMedia("(pointer: coarse) and (orientation: landscape) and (max-height: 500px)");
    const bananaTall = (w) => w.node === root && w.tab === "bananas" && shortLandscape.matches;
    let serial = 0, gesture = null, suppressClick = false, hidden = false, folded = false, disposed = false, saveTimer = 0;
    if (!shared) {
      try { shared = JSON.parse(localStorage.getItem(KEY)); } catch { /* Storage may be unavailable. */ }
    }
    const saved = shared;
    folded = saved?.folded === true;
    if (!offerShown) {
      offerShown = {};
      const kept = saved?.offers;
      if (kept && typeof kept === "object") for (const name of NAMES) if (typeof kept[name] === "boolean") offerShown[name] = kept[name];
    }
    // Online Oogas and The Commons (`chat`) are for signed-in visitors only; Ooga Chat (`cloud`) only
    // where the room speaks its audience protocol (cloud-panel.js), so an older backend keeps the panels it had.
    const available = (name) => NAMES.includes(name) && (name === "cloud" ? !!BL.cloudPanel && BL.cloudPanel.available()
      : name === "poker" ? offered.has(name) : name !== "players" && name !== "chat" || !!BL.net.state.me);
    const isOpen = (w) => !folded && w.open && w.tab !== deferredPanel && available(w.tab);
    // On a phone the drawer owns the selected panel. Desktop windows keep their saved positions.
    const apart = () => !phone.matches;
    const ownerOf = (name) => windows.find((w) => (w === main || apart()) && w.tab === name && (w.open || w.rect || w.kept));
    // Ooga Chat gets the footer whenever visible. Otherwise compare the people lists' clipped bottom edges,
    // independent of their scrolling contents. The frontmost list wins a tie.
    const footer = document.getElementById("account");
    const hosts = panels.filter((p) => ["players", "roster", "cloud"].includes(p.dataset.panel));
    const placeFooter = () => {
      let best = null, bottom = -Infinity, layer = -1;
      const b = viewport();
      for (const panel of hosts) {
        if (panel.hidden) continue;
        const w = ownerOf(panel.dataset.panel);
        if (!w || w.body.inert) continue;
        // A single drawer owns its controls from the start of its opening slide, even while still offscreen.
        if (!apart()) { best = panel; break; }
        const r = w.body.getBoundingClientRect(), edge = Math.min(r.bottom, b.y + b.height);
        if (edge <= Math.max(r.top, b.y) || r.right <= b.x || r.left >= b.x + b.width || !r.width) continue;
        if (w.tab === "cloud") { best = panel; break; }
        const z = windows.indexOf(w);
        if (edge > bottom || edge === bottom && z > layer) { best = panel; bottom = edge; layer = z; }
      }
      if (best ? best === footer.parentElement && !footer.hidden : footer.hidden) return;
      footer.hidden = !best;
      if (best && best !== footer.parentElement) {
        if (best.moveBefore) best.moveBefore(footer, null);
        else {
          const focus = document.activeElement;
          best.append(footer);
          if (footer.contains(focus)) focus.focus({ preventScroll: true });
        }
      }
      BL.cloudPanel.footerChanged();
    };
    const notify = () => {
      placeFooter();
      document.dispatchEvent(new Event("sheetchange"));
    };
    const on = (target, type, fn, options) => {
      target.addEventListener(type, fn, { ...options, signal });
      listeners.push(() => target.removeEventListener(type, fn, options));
    };
    let playing = null, offerBefore = null;
    const save = () => {
      window.clearTimeout(saveTimer); saveTimer = 0;
      if (disposed || playing) return;
      for (const name of offered) { const w = ownerOf(name); offerShown[name] = !!w && isOpen(w); }
      shared = { open: main.open, tab: main.tab, folded, drawer: 2, offers: offerShown,
        height: savedHeight, rect: main.rect, dock: main.dock };
      shared.windows = windows.filter((w) => w !== main).map((w) => ({ open: w.open, tab: w.tab, rect: w.rect, dock: w.dock }));
      try { localStorage.setItem(KEY, JSON.stringify(shared)); } catch { /* Storage may be unavailable. */ }
    };
    const scheduleSave = () => {
      if (!disposed && !saveTimer) saveTimer = window.setTimeout(save, 100);
    };
    // The one viewport box (`view`), refreshed when stale; nothing here writes into it.
    const viewport = () => {
      if (viewStale) {
        const v = window.visualViewport;
        view.x = v?.offsetLeft || 0; view.y = v?.offsetTop || 0; view.width = v?.width || window.innerWidth; view.height = v?.height || window.innerHeight;
        viewStale = false;
      }
      return view;
    };
    // No panel stands over the top banner: `foot` is as high as one may reach under its controls (hud.js, fitBanner), and
    // `corner` under the smaller buttons at its right end, for one wholly right of `edge`.
    const banner = { foot: 0, corner: 0, edge: 0 };
    const ceiling = (b, dock, x) => Math.max(b.y, dock !== "bottom" && x > banner.edge ? banner.corner : banner.foot);
    const nearestDock = (r) => {
      const b = viewport(), left = Math.abs(r.x - b.x), right = Math.abs(b.x + b.width - r.x - r.width);
      const bottom = Math.abs(b.y + b.height - r.y - r.height);
      return bottom < left && bottom < right ? "bottom" : left < right ? "left" : "right";
    };
    const titleBar = (target) => !phone.matches && !target.closest("button, a, input, select, textarea, label, [contenteditable]")
      ? target.closest(".sheet-content > .panel > .panel-title") : null;
    // A closed window's body stops painting once its slide or fade is over: it stays shown while closing
    // (style.css `[data-sliding]`), a timer where a visibility transition was, which no compositor can run. Reduced
    // motion has no slide to wait for. `w.wasOpen` is the state last fitted, so only a window that was open slides.
    const SLIDE_MS = 280, still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const unslide = (w) => {
      window.clearTimeout(w.shutTimer); w.shutTimer = 0;
      if (w.node.dataset.sliding !== undefined) delete w.node.dataset.sliding;
    };
    const settle = (w) => {
      const open = w.node.dataset.open === "true", was = w.wasOpen;
      w.wasOpen = open;
      if (open) { unslide(w); return; }
      if (!was || still.matches) return;
      unslide(w);
      w.node.dataset.sliding = "";
      w.shutTimer = window.setTimeout(() => unslide(w), SLIDE_MS);
    };
    const fit = (w) => {
      w.node.dataset.open = String(isOpen(w));
      settle(w);
      // Only the untouched launcher and a folded panel use the default edge.
      // Keep the open rectangle; CSS slides the whole panel to its edge.
      if (!w.rect || w.node === root && folded) {
        for (const name of ["left", "top", "width", "height"]) w.node.style.removeProperty(name);
        w.node.dataset.sized = "false";
        w.node.dataset.dock = bottom.matches ? "bottom" : "right";
        // The sticks need room over the drawer, which the Bananas panel's taller one leaves them too little of.
        if (w.node === root) { root.dataset.sticks = String(!(bottom.matches && bananaTall(w))); parent.style.removeProperty("--drawer-height"); }
        return;
      }
      const b = viewport(), preferred = w.rect, r = w.bounds || (w.bounds = { ...preferred });
      if (!w.dock) w.dock = nearestDock(preferred);
      // A phone's panels stay a full-width drawer at the foot of the screen: only their height moves. The dock stays saved.
      const dock = phone.matches ? "bottom" : w.dock, atBottom = dock === "bottom", width = b.width, foot = b.y + b.height;
      // Fitting a keyboard-reduced viewport must not overwrite the saved size.
      // Minimum sizes belong to explicit resizing, not closing a short default drawer.
      r.width = phone.matches ? width : Math.min(width, Math.max(1, preferred.width));
      r.x = dock === "left" || phone.matches ? b.x : dock === "right" ? b.x + b.width - r.width : Math.max(b.x, Math.min(b.x + b.width - r.width, preferred.x));
      const top = ceiling(b, dock, r.x);
      r.height = Math.min(Math.max(1, foot - top), Math.max(1, preferred.height, atBottom && bananaTall(w) ? BANANA_DRAWER : 0));
      r.y = atBottom ? foot - r.height : Math.max(top, Math.min(foot - r.height, preferred.y));
      w.node.dataset.sized = "true"; w.node.dataset.dock = dock;
      w.node.style.left = `${r.x}px`; w.node.style.top = `${r.y}px`;
      w.node.style.width = `${r.width}px`; w.node.style.height = `${r.height}px`;
      if (w.node === root) {
        const lift = atBottom && r.height <= Math.max(b.height - STICK_ROOM, drawerHeight(b));
        root.dataset.sticks = String(lift);
        if (lift) parent.style.setProperty("--drawer-height", `${r.height}px`);
        else parent.style.removeProperty("--drawer-height");
      }
    };
    // The window last pressed or opened stands over the others.
    const front = (w) => {
      if (w) { windows.splice(windows.indexOf(w), 1); windows.push(w); placeFooter(); }
      for (let j = 0; j < windows.length; j++) windows[j].node.style.zIndex = String((playing ? 90 : 13) + j);
    };
    const observe = new MutationObserver(notify);
    const sizes = new ResizeObserver(placeFooter);
    on(window, "scroll", placeFooter);
    on(parent, "transitionend", (e) => { if (e.target.classList.contains("sheet")) placeFooter(); });
    const makeWindow = (node, tab, rect, dock) => {
      const chrome = document.getElementById("sheet-chrome").content.cloneNode(true);
      if (node === root) chrome.querySelector('[data-corner="se"]').id = "sheet-resize";
      node.append(...chrome.children);
      const w = { node, tab, rect, shutTimer: 0, wasOpen: node.dataset.open === "true", dock: DOCKS.includes(dock) ? dock : null, open: node.dataset.open === "true", body: node.querySelector(".sheet-body"), content: node.querySelector(".sheet-content") };
      windows.push(w);
      sizes.observe(w.body);
      observe.observe(node, { attributes: true, attributeFilter: ["data-open", "hidden"] });
      BL.shown.watch("sheet", node);
      fit(w);
      return w;
    };
    let savedHeight = Number.isFinite(saved?.height) && saved.height > 0 && saved.height <= 10000 ? saved.height : null;
    if (savedHeight) root.style.setProperty("--sheet-height", `${savedHeight}px`);
    else root.style.removeProperty("--sheet-height");
    root.dataset.open = String(saved?.open === true);
    // A phone's closed drawer used to save its size as if the visitor had chosen it; those saves count for nothing.
    const staleDrawer = coarse.matches && saved?.dock === "bottom" && saved?.drawer !== 2;
    const main = makeWindow(root, NAMES.includes(saved?.tab) ? saved.tab : "roster", staleDrawer ? null : readRect(saved?.rect), staleDrawer ? null : saved?.dock);
    const addWindow = (tab, rect, dock, open) => {
      const node = document.createElement("aside"), body = document.createElement("div"), holder = document.createElement("div");
      node.className = "sheet"; node.dataset.open = String(open);
      node.id = `sheet-window-${++serial}`;
      body.className = "sheet-body"; holder.className = "sheet-content";
      body.append(holder); node.append(body); root.after(node);
      return makeWindow(node, tab, rect, dock);
    };
    if (Array.isArray(saved?.windows)) for (const entry of saved.windows.slice(0, NAMES.length)) {
      const rect = readRect(entry?.rect);
      // Availability can arrive after /api/me, or change between scenes: a saved window keeps its place meanwhile.
      if (rect && NAMES.includes(entry.tab) && !ownerOf(entry.tab)) addWindow(entry.tab, rect, entry.dock, entry.open !== false);
    }
    const refresh = () => {
      // Retain the selected content during the closing slide. The closed body
      // becomes inert immediately and CSS hides it when the slide finishes.
      for (const panel of panels) {
        const owner = available(panel.dataset.panel) && ownerOf(panel.dataset.panel), target = owner || main;
        if (panel.parentElement !== target.content) target.content.append(panel);
        panel.hidden = !owner;
      }
      for (const w of windows) {
        fit(w);
        w.node.hidden = hidden || w !== main && (folded || !apart() || !available(w.tab));
        w.body.inert = !isOpen(w) || w.node.hidden;
        w.body.setAttribute("aria-hidden", String(w.body.inert));
      }
      notify();
    };
    const close = (w) => {
      if (w.node.contains(document.activeElement)) document.activeElement.blur();
      // A phone's untouched drawer stays untouched, so the sticks keep riding above it.
      if (!coarse.matches || w.node.dataset.dock !== "bottom") measure(w);
      else w.kept = true;
      w.open = false;
      refresh(); save();
    };
    const remove = (w) => {
      if (w.node.contains(document.activeElement)) document.activeElement.blur();
      for (const panel of [...w.content.children]) content.append(panel);
      sizes.unobserve(w.body);
      windows.splice(windows.indexOf(w), 1); w.node.remove();
      window.clearTimeout(w.shutTimer);
      if (boxWatch) boxWatch.unobserve(w.node);
      // Reconnect the bounded set, so a removed window is not kept by the observer.
      observe.disconnect();
      for (const current of windows) observe.observe(current.node, { attributes: true, attributeFilter: ["data-open", "hidden"] });
    };
    const select = (w, name, viewed = false) => {
      if (!available(name)) return;
      if (name === deferredPanel) deferredPanel = null;
      w = ownerOf(name) || w; folded = false;
      w.tab = name; w.open = true; w.node.dataset.open = "true";
      refresh(); front(w); save();
      if (viewed) panels.find((panel) => panel.dataset.panel === name)?.dispatchEvent(new CustomEvent("sheetview", { detail: { opened: true } }));
    };
    // A panel asked for: its own window where it has one, else the drawer, unless the drawer up on
    // another panel, when it opens in a window of its own, a step down and left of the window in front, the same size.
    const STEP = 28;
    const show = (name, viewed = false) => {
      if (!available(name)) return;
      const owner = ownerOf(name);
      if (owner || !apart() || !isOpen(main)) { select(owner || main, name, viewed); return; }
      const from = [...windows].reverse().find((w) => isOpen(w) && !w.node.hidden) || main, r = from.node.getBoundingClientRect();
      const w = addWindow(name, { x: r.left - STEP, y: r.top + STEP, width: r.width, height: r.height }, "free", false);
      // Laid out closed first, so it fades in as the drawer does.
      void w.node.offsetWidth;
      select(w, name, viewed);
    };
    const measure = (w) => {
      if (w.rect) return;
      const r = w.node.getBoundingClientRect();
      const transform = getComputedStyle(w.node).transform;
      const offset = transform === "none" ? null : new DOMMatrixReadOnly(transform);
      w.rect = { x: r.left - (offset?.m41 || 0), y: r.top - (offset?.m42 || 0), width: r.width, height: r.height };
      w.dock = w.node.dataset.dock;
      fit(w);
    };
    const finish = () => {
      if (!gesture) return;
      const g = gesture; gesture = null;
      suppressClick = g.moved;
      if (g.handle.hasPointerCapture(g.id)) g.handle.releasePointerCapture(g.id);
      g.w.node.classList.remove("sheet-moving");
      if (g.moved) { refresh(); save(); }
    };
    const findWindow = (target) => windows.find((w) => w.node === target.closest?.(".sheet"));
    // A panel's × (game-menu.js) wins over a grip lying over it, its own window's or another's: pointed at, the grip lets
    // the pointer through to the × until the pointer leaves it (`data-yield`), and pressed with no pointing first, as a
    // touch is, it presses the × instead. Content over the × keeps it covered.
    const closeUnder = (grip, x, y) => {
      for (const hit of document.elementsFromPoint(x, y)) {
        if (hit === grip || hit.matches(".sheet, .sheet-edge, .sheet-corner")) continue;
        const shut = hit.closest(".people-close");
        if (shut) return shut;
        if (hit.closest(".sheet-body")) return null;
      }
      return null;
    };
    let yielded = null;
    const unyield = () => { if (yielded) { delete yielded.grip.dataset.yield; yielded = null; } };
    on(window, "pointermove", (e) => {
      if (yielded && !yielded.shut.contains(e.target)) unyield();
      if (gesture || yielded || e.pointerType === "touch") return;
      const grip = e.target.closest?.(".sheet-edge, .sheet-corner"), shut = grip && closeUnder(grip, e.clientX, e.clientY);
      if (shut) { yielded = { grip, shut }; grip.dataset.yield = ""; }
    });
    on(parent, "pointerdown", (e) => {
      const w = findWindow(e.target);
      if (!w || hidden || e.button !== 0 || !e.isPrimary || gesture) return;
      const grip = e.target.closest(".sheet-edge, .sheet-corner"), shut = grip && closeUnder(grip, e.clientX, e.clientY);
      if (shut) { e.preventDefault(); e.stopPropagation(); shut.click(); return; }
      front(w); suppressClick = false;
      const handle = e.target.closest(".sheet-drag, .sheet-corner, .sheet-edge") || titleBar(e.target);
      if (!handle) return;
      e.preventDefault(); e.stopPropagation();
      handle.focus({ preventScroll: true });
      const r = w.node.getBoundingClientRect();
      gesture = { id: e.pointerId, handle, w, corner: handle.dataset.corner || handle.dataset.edge,
        x: e.clientX, y: e.clientY, rect: { x: r.left, y: r.top, width: r.width, height: r.height }, moved: false };
      // The locked virtual cursor captures its synthetic pointers itself.
      if (e.isTrusted) handle.setPointerCapture(e.pointerId);
    });
    const resize = (w, r, corner, dx, dy) => {
      const dock = w.node.dataset.dock, b = viewport(), minLeft = b.x, maxRight = b.x + b.width;
      const minTop = ceiling(b, dock, r.x), minWidth = Math.min(300, Math.max(1, maxRight - minLeft)), minHeight = Math.min(coarse.matches && dock === "bottom" ? drawerHeight(b) : 263, Math.max(1, b.y + b.height - minTop));
      let left = r.x, top = r.y, right = r.x + r.width, foot = r.y + r.height;
      if (corner.includes("w")) left = Math.max(minLeft, Math.min(right - minWidth, left + dx));
      else if (corner.includes("e")) right = Math.min(maxRight, Math.max(left + minWidth, right + dx));
      if (corner.includes("n")) top = Math.max(minTop, Math.min(foot - minHeight, top + dy));
      else if (corner.includes("s")) foot = Math.min(b.y + b.height, Math.max(top + minHeight, foot + dy));
      Object.assign(w.rect, { x: left, y: top, width: right - left, height: foot - top });
      fit(w);
    };
    on(window, "pointermove", (e) => {
      const g = gesture;
      if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.moved && dx * dx + dy * dy < 36) return;
      e.preventDefault(); e.stopPropagation();
      if (!g.moved) {
        g.moved = true;
        if (folded) { folded = false; refresh(); }
        g.w.node.classList.add("sheet-moving");
        g.w.open = true; g.w.node.dataset.open = "true";
        measure(g.w); refresh(); g.rect = { ...g.w.bounds };
      }
      if (g.corner) resize(g.w, g.rect, g.corner, dx, dy);
      else {
        g.w.rect.x = g.rect.x + dx; g.w.rect.y = g.rect.y + dy;
        g.w.bounds.x = g.w.rect.x; g.w.bounds.y = g.w.rect.y;
        if (!phone.matches) g.w.dock = "free";
        fit(g.w);
      }
      placeFooter();
    });
    const end = (e) => {
      if (!gesture || e.pointerId !== gesture.id) return;
      e.preventDefault(); e.stopPropagation();
      // A grip let go is still under the pointer, which followed it: it stays unlit until the pointer leaves it.
      const grip = gesture.handle;
      if (grip.matches(".sheet-edge, .sheet-corner") && !("letGo" in grip.dataset)) {
        grip.dataset.letGo = "";
        grip.addEventListener("pointerleave", () => { delete grip.dataset.letGo; }, { once: true });
      }
      finish();
      if (e.type !== "pointerup") suppressClick = false;
    };
    on(window, "pointerup", end); on(window, "pointercancel", end); on(window, "lostpointercapture", end);
    on(window, "blur", () => { finish(); suppressClick = false; });
    on(parent, "click", (e) => {
      const w = findWindow(e.target);
      if (!w) return;
      if (suppressClick && e.detail !== 0) { suppressClick = false; e.preventDefault(); e.stopImmediatePropagation(); return; }
    });
    on(parent, "keydown", (e) => {
      const w = findWindow(e.target);
      if (!w) return;
      const handle = e.target.closest(".sheet-drag, .sheet-corner, .sheet-edge");
      const arrows = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
      if (handle && arrows.includes(e.key)) {
        e.preventDefault(); e.stopPropagation(); measure(w);
        const step = e.shiftKey ? 32 : 10, dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        if (handle.dataset.corner || handle.dataset.edge) resize(w, w.bounds, handle.dataset.corner || handle.dataset.edge, dx, dy);
        else { w.bounds.x += dx; w.bounds.y += dy; w.rect.x = w.bounds.x; w.rect.y = w.bounds.y; if (!phone.matches) w.dock = "free"; fit(w); }
        refresh(); save();
      }
    });
    on(parent, "dblclick", (e) => {
      const w = findWindow(e.target);
      if (!w || (!e.target.closest(".sheet-drag") && !titleBar(e.target))) return;
      finish();
      if (w === main) {
        w.rect = null; w.dock = null; savedHeight = null;
        root.style.removeProperty("--sheet-height");
      } else { w.rect.width = 380; w.rect.height = 520; }
      fit(w); refresh(); save();
    });
    const layout = () => { finish(); refresh(); scheduleSave(); };
    on(window, "resize", layout); on(bottom, "change", layout); on(phone, "change", layout);
    if (window.visualViewport) { on(window.visualViewport, "resize", layout); on(window.visualViewport, "scroll", layout); }
    on(window, "pagehide", () => { finish(); save(); });
    let signedIn = !!BL.net.state.me, cloud = available("cloud");
    const unsubscribe = BL.net.subscribe(() => {
      if (signedIn === !!BL.net.state.me && cloud === available("cloud")) return;
      signedIn = !!BL.net.state.me; cloud = available("cloud");
      finish();
      refresh(); save();
    });
    refresh();
    front(null);
    // Games start folded without overwriting the visitor's ordinary panel choices.
    const setPlaying = (on) => {
      if (!!playing === !!on) return;
      finish();
      if (on) {
        playing = { folded, windows: windows.map((w) => ({ node: w.node, open: w.open, tab: w.tab })) };
        for (const w of windows) w.open = false;
        folded = true;
        if (document.activeElement?.closest(".sheet")) document.activeElement.blur();
      } else {
        folded = playing.folded;
        for (const w of windows) {
          const was = playing.windows.find((p) => p.node === w.node);
          w.open = was?.open || false;
          if (was) w.tab = was.tab;
        }
        playing = null;
      }
      front(null);
      refresh();
    };
    const api = {
      setPlaying, refresh,
      windowTop(x) { return ceiling(viewport(), "free", x); },
      setBanner(foot, corner, edge) {
        if (foot === banner.foot && corner === banner.corner && edge === banner.edge) return false;
        banner.foot = foot; banner.corner = corner; banner.edge = edge;
        refresh();
        return true;
      },
      // `viewed`, on a menu press, says the visitor opened it, so its count clears (`sheetview`).
      selectTab(name, viewed = false) { finish(); show(name, viewed); },
      // The panels this sheet offers now, in NAMES order (game-menu.js lists them so, Ooga Chat above the Ember Den).
      names: (every = false) => every ? [...NAMES] : NAMES.filter(available),
      // Closes the window a panel stands in (the × on its title, game-menu.js).
      closePanel(name) {
        const w = ownerOf(name);
        if (w && isOpen(w)) { finish(); close(w); }
      },
      // A scene's tab comes and goes with what it needs: offered, it shows in Menu and, with `open`, opens at once on
      // the panel that holds it; taken back, that panel goes back to the tab and the open or closed state it had before.
      offer(name, on, open = false) {
        if (offered.has(name) === !!on) return;
        finish();
        if (on) {
          if (typeof offerShown[name] === "boolean") open = offerShown[name];
          offered.add(name);
          offerBefore = open ? { tab: main.tab, open: main.open, folded } : null;
          if (open) show(name); else { refresh(); save(); }
        } else {
          offered.delete(name);
          const before = offerBefore; offerBefore = null;
          // A window of its own goes with its tab. The drawer goes back to the tab it had, or one no window holds.
          for (const w of [...windows]) if (w !== main && w.tab === name) remove(w);
          if (main.tab === name) {
            const free = (tab) => available(tab) && (!ownerOf(tab) || ownerOf(tab) === main);
            main.tab = before && free(before.tab) ? before.tab : NAMES.find(free) || "roster";
            if (before) { main.open = before.open; folded = before.folded; }
          }
          refresh(); save();
        }
      },
      fold() { finish(); folded = true; if (document.activeElement?.closest(".sheet")) document.activeElement.blur(); refresh(); save(); },
      escape() {
        const w = [...windows].reverse().find((w) => !w.node.hidden && w.node.dataset.open === "true" && w.node.getClientRects().length);
        if (!w) return false;
        finish(); close(w); return true;
      },
      setHidden(on) { if (hidden === !!on) return; finish(); hidden = !!on; if (hidden && document.activeElement?.closest(".sheet")) document.activeElement.blur(); refresh(); },
      dispose() {
        setPlaying(false); finish(); unyield(); save(); disposed = true; sizes.disconnect(); observe.disconnect(); unsubscribe();
        for (const w of windows) unslide(w);
        for (const off of listeners) off();
        listeners.length = 0;
        for (const panel of panels) { content.append(panel); panel.hidden = !available(panel.dataset.panel) || panel.dataset.panel !== main.tab; }
        for (const w of windows) if (w !== main) { if (boxWatch) boxWatch.unobserve(w.node); w.node.remove(); }
        main.body.inert = false; main.body.removeAttribute("aria-hidden");
        root.querySelector(".sheet-drag").remove();
        for (const handle of root.querySelectorAll(".sheet-corner, .sheet-edge")) handle.remove();
        root.hidden = false;
        if (live === api) live = null;
        footer.hidden = true;
        BL.cloudPanel.footerChanged();
        document.dispatchEvent(new Event("sheetchange"));
      }
    };
    live = api;
    return api;
  };
  // Opens a tab on the live sheet (cloud-panel.js asks a chat's host there before the banner's Sign out).
  const selectTab = (name, viewed) => { if (live) live.selectTab(name, viewed); };
  // Available panels and unread counts for the menu (game-menu.js).
  const names = (every) => live ? live.names(every) : [];
  const unread = (name) => badges[name] || 0;
  // The × on a panel's title (game-menu.js) closes that panel's window.
  const closePanel = (name) => { if (live) live.closePanel(name); };
  // Offers or takes back a scene's own tab on the live sheet (poker-seated.js's `poker`).
  const offer = (name, on, open) => { if (live) live.offer(name, on, open); else if (on) offered.add(name); else offered.delete(name); };
  BL.sheet = { create, visible, setBadge, note, unnote, watchViews, attending, selectTab, names, unread, closePanel, deferRestore, offer, notices: noticeList, subscribeNotices, acknowledge };
})();
