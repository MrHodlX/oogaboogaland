// The Ember Den's seated game in 3D (#959 parts 9 and 14): the visitor plays from their Ooga's own view in the chair,
// first person, with the 2D table panel one button away. This module is the screen-edge HUD for it (the
// table's facts, the visitor's stack, pot and price, the inset of their own hand in either view, the view switch, and
// the betting actions, which act on their turn and while they wait choose the move to make in turn, between hands a
// card with who took the pot and how long until the next deal, and the board's cards in 2D in the middle of the screen while the pointer is over
// them on the felt), the small per-seat labels and the turn marker's countdown drawn on the overlay,
// and the one rule for which hole cards a page may draw face up (`faceCards`). The scene owns the camera, the poses,
// the cards on the felt and the turn marker's node; it hands this module a table snapshot only on a change (`update`)
// and the marker's place each frame (`frame`). `update` writes the DOM only where a line changed; `frame` and `draw`
// allocate nothing.
//
// The rules' snapshot may carry `clock` (null when nobody acts, else `{ seat, actEnd, bankEnd, bankLeft }` in the
// table's own timer time base, milliseconds) and each seat a `state`; without `clock` the turn marker shows with no
// countdown.
(() => {
  "use strict";
  const BL = window.BL;
  const VIEW_KEY = "ooga-poker-seat-view", VIEWS = Object.freeze(["first", "2d"]);
  // The view a visitor last chose, used when they next sit; first person for a first sit. Storage may be refused.
  const savedView = () => { try { const v = localStorage.getItem(VIEW_KEY); return VIEWS.includes(v) ? v : "first"; } catch { return "first"; } };
  const saveView = v => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* storage refused: the choice lasts the visit */ } };
  // The voice mark to the right of a seat's name, as Online Oogas' rows and Ooga Chat's tiles show it (native-icons.js `voice`): the
  // state and level of whoever's own Ooga sits there (`personAt(j)`: their id in the room, 0 the visitor, -1 nobody in
  // it), hidden out of voice. A press mutes the visitor's own microphone, or anyone else for this visitor alone. Poker's
  // seated panel and blackjack's share it: each row its `li` and `who`, `live()` whether the panel shows.
  const voiceMarks = (rows, personAt, live, changed, done) => {
    const V = BL.voice;
    rows.forEach((row, j) => {
      const b = row.voice = document.createElement("button");
      b.type = "button"; b.className = "roster-voice poker-players-voice"; b.hidden = true; b.dataset.railVoice = String(j); b.append(BL.nativeIcons.voice());
      row.who.append(b); Object.assign(row, { look: "", person: -1, blocked: false, far: false, lv: -1 });
    });
    const paint = () => {
      if (!live()) return;
      for (let j = 0; j < rows.length; j++) {
        const row = rows[j], id = row.li.hidden ? -1 : personAt(j), self = id === 0, rec = id > 0 ? BL.net.remotes.get(id) : null;
        const far = !!rec && !V.inEarshot(id), in_ = self ? V.stats.enabled || V.stats.returning : !!rec && rec.voice;
        const look = !in_ ? "" : (self ? V.stats.muted : rec.muted) ? "muted" : (self ? V.stats.speaking : !far && V.speaking(id)) ? "speaking" : "on";
        const blocked = !!rec && V.mutedLocally(id);
        if (look === row.look && id === row.person && blocked === row.blocked && far === row.far) continue;
        if (changed) changed();
        row.look = look; row.person = id; row.blocked = blocked; row.far = far;
        const b = row.voice, words = BL.hud.voiceWords(look, self, blocked, rec ? rec.login : "");
        b.hidden = !look; BL.nativeIcons.setVoiceLook(b, look); b.dataset.far = String(far);
        b.setAttribute("aria-pressed", String(blocked)); b.title = words; b.setAttribute("aria-label", words);
      }
    };
    const levels = () => {
      if (!live()) return;
      for (const row of rows) {
        if (!row.look) continue;
        const v = Math.round((row.person === 0 ? V.ownLevel() : V.level(row.person)) * 20) / 20;
        if (row.lv !== v) { row.lv = v; row.voice.style.setProperty("--lv", String(v)); }
      }
    };
    const voiced = () => { paint(); if (done) done(); };
    const off = [V.subscribe(voiced), V.subscribeLevels(levels), BL.net.subscribeRoster(voiced)];
    return { paint,
      press(b) { const row = rows[Number(b.dataset.railVoice)]; if (row.person === 0) V.toggle(); else if (row.person > 0) V.muteLocal(row.person, !row.blocked); },
      dispose() { for (const f of off) f(); } };
  };
  const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const chips = n => number.format(n);
  const STREET = { waiting: "Between hands", preflop: "Pre-flop", flop: "Flop", turn: "Turn", river: "River", reveal: "Showdown", showdown: "Hand complete" };
  // The hole cards a page may draw face up at seat j: the visitor's own (`own`) only while they peek, anyone's the
  // snapshot shows at showdown (turned over there, or shown by their player after a hand won by folds), never any other. A spectator's and another player's snapshot carry nulls for every
  // hidden card, so even a wrong caller could draw nothing private; this is the page's own second guard.
  const faceCards = (s, j, own, peeking) => {
    const p = s && s.seats[j];
    if (!p || !p.inHand || p.cards.length !== 2 || !p.cards.every(Number.isInteger)) return null;
    const shown = s.phase === "showdown" && s.result && (s.result.revealed && !p.folded || p.shown);
    if (j === own) return peeking || shown ? p.cards : null;
    return shown ? p.cards : null;
  };
  // A turn clock's colour, wherever it shows (the rail's ring, the gold line's disc, the marker over the acting head and
  // its seconds): the visitor's own turn green to yellow to red as `fraction` (1 to 0) drains, another seat's violet,
  // the time bank blue.
  const CLOCK_COLOURS = Object.freeze({ green: "#4fd08f", yellow: "#f2c14e", red: "#ff6a4a", other: "#b48cff", bank: "#8cdcf9" });
  const stageOf = (mine, bank, fraction) => bank ? "bank" : !mine ? "other" : fraction > 0.5 ? "green" : fraction > 0.25 ? "yellow" : "red";
  // Countdown numbers drawn on the overlay, made once.
  const DIGITS = Array.from({ length: 100 }, (_, i) => String(i)), SECONDS = DIGITS.map(d => d + "s");
  // Each clock stage's place, for the line timer's numeric repaint key (`paintTimer`).
  const STAGE_INDEX = Object.freeze({ green: 0, yellow: 1, red: 2, other: 3, bank: 4 });
  // The marker's seconds stand over its gem (0.2 tall), their foot MARK_TEXT over its point.
  const LABEL_Y = 1.05, MARK_TEXT = 0.27;
  // The board on the felt counts as pointed at BOARD_PAD (metres) outside its cards' edges.
  const BOARD_PAD = 0.06;

  // `act(name, value, version)` runs a table action ("fold", "call", "raise", "auto", "sitout"); `stand()` asks to stand;
  // `emote(id)` sends an emote and answers whether it went; `shuffle()` starts or stops the visitor's chip shuffle
  // (poker-chip-shuffle.js) from the emote row's first button; `setView(mode)` asks the scene for a view; `peek(on)` sets
  // the visitor's peek; `canvas` is the 3D canvas, where a press on the visitor's own cards peeks while it is held.
  // `seat(on)` hears the visitor sit down and stand up (the Ember Den tab turns to their seat).
  // The emote row's scrolling, wired on the first visit and kept with the row for the page life.
  let rowScroll = null;
  const create = ({ act, emote, shuffle, setView, peek, stand, seat, tools, canvas, hud, places = BL.pokerModels.TABLES, faceFor = null, personAt = null }) => {
    const el = document.querySelector('[data-seated="root"]');
    // What is glanced at now and then lives in the side sheet's Ember Den tab (index.html `#poker-panel`, which sheet.js
    // offers while this shows): the table's facts, the views and the table options, moved there once for the page life.
    // What every turn needs stays over the view: the visitor's hand and numbers, with whose turn it is at their head, and
    // the betting actions, always shown, with the emotes along their panel's top in one row that scrolls as the emoji bars' do
    // (reaction-bar.js `scrolling`: a chevron at each end with more past it, a drag, a wheel); so do the board's strip
    // and the between-hands card.
    const tab = document.getElementById("poker-panel"), pane = tab && tab.querySelector('[data-poker-tab="body"]'), emoteRow = el.querySelector('[data-seated="emote-row"]');
    if (pane) {
      const own = el.querySelector(".poker-seated-own"), turnLine = el.querySelector('[data-seated="turn"]');
      if (own && turnLine) own.prepend(turnLine);
      for (const part of ["info", "corner"]) { const n = el.querySelector(".poker-seated-" + part); if (n) pane.appendChild(n); }
      // Under the seat's own controls, the hand history and the table's options (poker-hud.js `dockTools`).
      const stand = pane.querySelector('[data-seated-act="stand"]'), group = pane.querySelector(".poker-seated-tools"), sitout = group && group.querySelector('[data-seated-act="sitout"]');
      if (stand && sitout) sitout.after(stand);
      // The tab outlives a visit, so what goes into it is made on the first visit and found again after.
      if (!pane.querySelector(".poker-tab-tools")) {
        const view = document.createElement("div"); view.className = "poker-tab-tools"; view.hidden = true;
        view.innerHTML = '<div class="poker-tab-tools-body"></div>';
        pane.appendChild(view);
      }
    }
    // The practice table's bot counter, as the 2D panel's: "Computer opponents − N +", with why an end is shut on its
    // buttons. Made for each visit and kept off the page but while Options is open, where it stands under the facts.
    for (const old of document.querySelectorAll('[data-seated="bots"]')) old.remove();
    const botsEl = document.createElement("div"); botsEl.className = "poker-bots"; botsEl.dataset.seated = "bots"; botsEl.setAttribute("role", "group"); botsEl.setAttribute("aria-label", "Computer opponents");
    botsEl.innerHTML = '<span class="poker-bots-label">Computer opponents</span><button type="button" data-seated-act="bot-remove" aria-label="Remove a computer opponent">\u2212</button><output data-seated="bots-count" aria-live="polite">0</output><button type="button" data-seated-act="bot-add" aria-label="Add a computer opponent">+</button><p class="poker-bots-note" data-seated="bots-note"></p>';
    const toolsView = pane && pane.querySelector(".poker-tab-tools"), toolsBody = toolsView && toolsView.querySelector(".poker-tab-tools-body");
    const placeBots = on => {
      const options = on && toolsBody.querySelector('[data-table-pane="options"]');
      if (options) (options.querySelector(".poker-table-facts") || options.firstChild).after(botsEl); else botsEl.remove();
    };
    // (the 2D view has them in a dialog of its own)
    const showTools = on => {
      if (!toolsView || toolsView.hidden === !on) return;
      toolsView.hidden = !on;
      if (tools) tools(on ? toolsBody : null, "history");
      placeBots(on);
    };
    const find = sel => el.querySelector(sel) || (tab && tab.querySelector(sel));
    const findAll = sel => [...el.querySelectorAll(sel), ...(tab ? tab.querySelectorAll(sel) : [])];
    const by = name => find(`[data-seated="${name}"]`);
    // A private room's tournament in a line over the visitor's hand: its level, the time to the next, who is left and the pool.
    el.querySelector('[data-seated="tourney"]')?.remove();
    const tourneyEl = document.createElement("p"); tourneyEl.className = "poker-seated-tourney"; tourneyEl.dataset.seated = "tourney"; tourneyEl.hidden = true;
    el.querySelector(".poker-seated-own").prepend(tourneyEl);
    let event = null, eventNow = null, eventShown = -2;
    const tourneyLine = () => {
      const at = event.started ? event.nextAt : event.startAt, left = at ? Math.max(0, Math.ceil(at / 1000 - eventNow())) : -1;
      if (left === eventShown) return;
      eventShown = left;
      const time = left >= 3600 ? Math.floor(left / 3600) + ":" + String(Math.floor(left / 60) % 60).padStart(2, "0") + ":" + String(left % 60).padStart(2, "0") : Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
      tourneyEl.textContent = (!event.started ? left ? "Tournament starts in " + time : "Tournament starts with two players in" :
        "Level " + event.level + (left < 0 ? " · last level" : " · " + chips(event.next[0]) + "/" + chips(event.next[1]) + (left ? " in " + time : " next hand"))) +
        " · " + event.left + (event.started ? " left" : " in") + " · pool " + chips(event.pool);
    };
    const clockEl = by("clock"), clockBar = by("clock-bar"), clockNum = by("clock-num"), handName = by("hand-name");
    clockEl.hidden = false; clockEl.setAttribute("data-off", "");
    // The same clock, wide across the top of the betting buttons, on the visitor's own turn.
    const table = by("table"), street = by("street"), blinds = by("blinds"), turn = by("turn"), stack = by("stack"), pot = by("pot"), call = by("call");
    const hand = by("hand"), result = by("result"), actions = by("actions"), slider = by("slider"), amount = by("amount"), emotes = emoteRow || by("emotes");
    // The betting panel's height for a sheet open at the right to stop above it (style.css `--poker-actions-h`), kept
    // as it changes size, never read a frame.
    const actionsSize = typeof ResizeObserver === "function" ? new ResizeObserver(() => { if (actions.offsetHeight) document.documentElement.style.setProperty("--poker-actions-h", actions.offsetHeight + "px"); }) : null;
    if (actionsSize) actionsSize.observe(actions);
    const foldB = find('[data-seated-act="fold"]'), callB = find('[data-seated-act="call"]'), raiseB = find('[data-seated-act="raise"]');
    // Auto deal is in Options (poker-hud.js), A its shortcut here at a practice table (`autoDeal`, `practice`).
    let autoDeal = false, practice = true;
    const peekB = find('[data-seated-act="peek"]'), sitB = find('[data-seated-act="sitout"]');
    const plan = by("plan"), planNote = by("plan-note"), postB = find('[data-seated-act="post"]'), waitB = find('[data-seated-act="wait"]'), backB = find('[data-seated-act="back"]'), refillB = find('[data-seated-act="refill"]'), topB = find('[data-seated-act="topup"]');
    // Sit out lives in the seat's row at the panel's foot (moved there once for the page life, out of the side tab's options).
    // and Stand up to its right, sharing the row (alone, it takes the row).
    { const row = plan.querySelector("div"), standB = find('[data-seated-act="stand"]'); if (sitB && row && sitB.parentNode !== row) row.prepend(sitB); if (sitB && standB && sitB.nextElementSibling !== standB) sitB.after(standB);
      if (topB && standB) standB.before(topB);
      // Deal me in (back from sitting out) stands where Sit out does (one or the other shows), not on a line of its own under the row.
      if (sitB && backB && backB.previousElementSibling !== sitB) sitB.after(backB); }
    // Watching from a chair at a live table: how to get chips and join, in the moves' place (made once for the page life).
    let enterPost = find('[data-seated-act="enter-post"]'), enterWait = find('[data-seated-act="enter-wait"]');
    if (!enterPost && foldB) {
      const make = act => { const b = document.createElement("button"); b.type = "button"; b.dataset.seatedAct = act; b.hidden = true; foldB.parentNode.appendChild(b); return b; };
      enterPost = make("enter-post"); enterWait = make("enter-wait"); enterPost.className = "poker-primary";
    }
    // The refill lives in the moves' row, taking it while the seat is out of chips (moved there once for the page life).
    if (refillB && foldB && refillB.parentNode !== foldB.parentNode) foldB.parentNode.appendChild(refillB);
    // The visitor's turn with its clock, their numbers and the seat's buttons stand at the foot of the betting panel,
    // under its moves, moved there once for the page life; the panel at the bottom left keeps the players and the board.
    let mineEl = actions.querySelector(".poker-seated-mine");
    if (!mineEl) { mineEl = document.createElement("div"); mineEl.className = "poker-seated-mine"; actions.append(mineEl); }
    for (const n of [turn, clockEl, el.querySelector(".poker-seated-own > dl, .poker-seated-mine > dl"), result, plan]) if (n) mineEl.appendChild(n);
    const botsCount = botsEl.querySelector('[data-seated="bots-count"]'), botsNote = botsEl.querySelector('[data-seated="bots-note"]'), botAddB = botsEl.querySelector('[data-seated-act="bot-add"]'), botRemoveB = botsEl.querySelector('[data-seated-act="bot-remove"]');
    const emoteB = find('[data-seated-act="emote"]'), viewBs = findAll("[data-seated-view]");
    const sizeBs = findAll("[data-seated-size]");
    // The emote button stands left of Sit out in the seat's row; pressed, the emotes open in that row in place of its
    // other buttons (Sit out or Deal me in, and Stand up), growing out from the button, and pressed again (or the visitor
    // leaving the seat) they fold away and the buttons come back (`planRow`'s data-emotes).
    const emoteBox = emoteRow && emoteRow.closest(".poker-seated-emote-row"), planRow = plan.querySelector("div");
    if (emoteBox) {
      if (planRow && sitB && emoteB.nextElementSibling !== sitB) sitB.before(emoteB);
      if (planRow && emoteB.nextElementSibling !== emoteBox) emoteB.after(emoteBox);
      emoteB.hidden = false; emoteBox.hidden = true; emoteB.setAttribute("aria-expanded", "false");
    }
    const lines = Object.create(null);
    // Amounts in play as the visitor likes to read them (poker-prefs.js), in chips or in this table's big blinds.
    const bigBlind = () => (snap && snap.blinds || [BL.pokerRules.SMALL, BL.pokerRules.BIG])[1], money = n => BL.pokerPrefs.amount(n, bigBlind());
    const write = (node, key, text) => { if (lines[key] !== text) { lines[key] = text; node.textContent = text; } };
    // The player rail, broadcast style, at the top of the panel at the bottom left: a row a seated player in seat order,
    // each its place (D, SB, BB or its seat), face, name, two card slots (backs while in the hand; faces for the
    // visitor's own and, as `faceCards` allows, anyone's shown at showdown), stack and this round's bet, with the turn,
    // folds, all-ins and the winners marked. Built once a visit; `rail` writes a row only when what it shows changed.
    // Folded away to its header by a press on it, this browser's choice (localStorage RAIL_KEY).
    const RAIL_KEY = "ooga-poker-players", ownPanel = el.querySelector(".poker-seated-own"), railEl = document.createElement("section"), railRows = [];
    railEl.className = "poker-players"; railEl.setAttribute("aria-label", "Players at the table");
    railEl.innerHTML = '<button type="button" class="poker-players-head" data-seated-act="rail" aria-expanded="true"><span>Players</span><b></b><i aria-hidden="true"></i></button><ol class="poker-players-list"></ol>';
    const railHead = railEl.querySelector(".poker-players-head"), railCount = railHead.querySelector("b"), railList = railEl.querySelector("ol");
    for (let j = 0; j < BL.pokerRules.SEATS; j++) {
      const li = document.createElement("li"); li.className = "poker-players-row"; li.hidden = true;
      li.innerHTML = '<span class="poker-players-pos"></span><span class="poker-players-pfp" aria-hidden="true"><canvas class="poker-players-face" width="96" height="96"></canvas><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16.5" pathLength="100"/></svg><b></b><span class="poker-players-pop" hidden></span></span><span class="poker-players-who"><b></b><small></small></span><span class="poker-players-cards"><span class="poker-seated-card"></span><span class="poker-seated-card"></span></span><span class="poker-players-chips"><b></b><small></small></span>';
      const [pos, pfp, who, cards, chipsBox] = li.children;
      railRows.push({ li, pos, pfp, face: pfp.firstChild, ring: pfp.querySelector("circle"), num: pfp.querySelector("b"), popped: pfp.lastChild, popping: null, blind: "", who, name: who.children[0], note: who.children[1], slots: [...cards.children], stack: chipsBox.children[0], bet: chipsBox.children[1], key: "", cardKey: "-", faceKey: "-" });
      railList.appendChild(li);
    }
    let railOpen = true;
    try { railOpen = localStorage.getItem(RAIL_KEY) !== "0"; } catch { /* storage refused: open */ }
    // Folded (its header pressed), the list keeps only the visitor's own row; the panel stays the rail's either way.
    const setRail = on => { railOpen = on; railEl.toggleAttribute("data-closed", !on); railHead.setAttribute("aria-expanded", String(on)); };
    if (ownPanel) { ownPanel.prepend(railEl); ownPanel.setAttribute("data-rail", ""); setRail(railOpen); }
    // The panel's top edge is a grip: dragged up or down (or the arrow keys on it) it gives the rail's list more or less
    // of the screen, a row's height at a time from the keys, kept for this browser (localStorage GRIP_KEY); a double
    // press puts it back. It may go past the rows, which share the spare room; the style sheet holds the panel under the banner.
    // Never less than one row (the first shown, which grows with the cards on a widened panel), by the height it needs,
    // not the one it is stretched to.
    const GRIP_KEY = "ooga-poker-rail-h", GRIP_MIN = 46, grip = document.createElement("div");
    const rowMin = () => { const r = railRows.find(x => !x.li.hidden); return Math.max(GRIP_MIN, r ? Math.ceil(parseFloat(getComputedStyle(r.li).minHeight)) : 0); };
    grip.className = "poker-players-grip"; grip.tabIndex = 0; grip.setAttribute("role", "separator"); grip.setAttribute("aria-orientation", "horizontal");
    grip.setAttribute("aria-label", "Players list height: drag, or use the up and down arrow keys"); grip.title = "Drag to resize";
    const setRailH = h => {
      if (!(h > 0)) { ownPanel.style.removeProperty("--poker-rail-h"); try { localStorage.removeItem(GRIP_KEY); } catch { /* storage refused */ } return; }
      ownPanel.style.setProperty("--poker-rail-h", Math.round(Math.max(rowMin(), h)) + "px");
      // (kept as the height it came to, so a drag back down moves it at once)
      h = railList.offsetHeight; ownPanel.style.setProperty("--poker-rail-h", h + "px");
      try { localStorage.setItem(GRIP_KEY, String(h)); } catch { /* storage refused: this page only */ }
    };
    // The height the rows need, whatever the list was given.
    const rowsH = () => {
      const was = ownPanel.style.getPropertyValue("--poker-rail-h");
      ownPanel.style.setProperty("--poker-rail-h", "auto"); const h = railList.scrollHeight;
      if (was) ownPanel.style.setProperty("--poker-rail-h", was); else ownPanel.style.removeProperty("--poker-rail-h");
      return h;
    };
    let gripY = -1, gripH = 0;
    grip.addEventListener("pointerdown", e => { if (e.button !== 0) return; e.preventDefault(); gripY = e.clientY; gripH = railList.offsetHeight; grip.setPointerCapture(e.pointerId); grip.dataset.drag = ""; });
    // (a drag or key past the floor stops at one row; only the double press puts the height back)
    grip.addEventListener("pointermove", e => { if (gripY >= 0) setRailH(Math.max(1, gripH + gripY - e.clientY)); });
    const letGo = n => { n.dataset.letGo = ""; n.addEventListener("pointerleave", () => { delete n.dataset.letGo; }, { once: true }); };
    const gripUp = () => { if (gripY >= 0) letGo(grip); gripY = -1; delete grip.dataset.drag; };
    grip.addEventListener("pointerup", gripUp); grip.addEventListener("pointercancel", gripUp);
    grip.addEventListener("dblclick", () => setRailH(0));
    grip.addEventListener("keydown", e => {
      const d = e.key === "ArrowUp" ? rowMin() : e.key === "ArrowDown" ? -rowMin() : 0;
      if (!d) return;
      e.preventDefault(); e.stopPropagation(); setRailH(Math.max(1, railList.offsetHeight + d));
    });
    if (ownPanel) {
      ownPanel.prepend(grip);
      let saved = 0; try { saved = Number(localStorage.getItem(GRIP_KEY)) || 0; } catch { /* storage refused */ }
      if (saved >= GRIP_MIN) ownPanel.style.setProperty("--poker-rail-h", saved + "px");
    }
    // Its right edge is a second grip, for the panel's width: dragged out (or the arrow keys on it) the rail and its board
    // give the width they gain to their cards (the labels growing at 0.4 of their rate), by `--poker-rail-k` from 1 (its 300px) to WIDE_MAX, kept for this
    // browser (localStorage WIDE_KEY); a double press puts it back. The style sheet keeps it inside the screen.
    const WIDE_KEY = "ooga-poker-rail-k", WIDE_MAX = 1.5, WIDE_STEP = 0.1, wgrip = document.createElement("div");
    wgrip.className = "poker-players-wgrip"; wgrip.tabIndex = 0; wgrip.setAttribute("role", "separator"); wgrip.setAttribute("aria-orientation", "vertical");
    wgrip.setAttribute("aria-label", "Players panel width: drag, or use the left and right arrow keys"); wgrip.title = "Drag to widen";
    let railK = 1;
    const widthHost = el.closest("#poker") || el;
    const widen = (k, keep = true) => {
      // (a list showing every player before keeps showing them all: its height follows the rows' new height)
      const spare = keep && railOpen ? railList.clientHeight - rowsH() : -2;
      railK = Math.round(Math.max(1, Math.min(WIDE_MAX, k)) * 100) / 100;
      // (on #poker, so the betting panel under the left one and the Table view's room for it widen with it)
      if (railK > 1) { widthHost.style.setProperty("--poker-rail-k", String(railK)); widthHost.dataset.wide = ""; }
      else { widthHost.style.removeProperty("--poker-rail-k"); delete widthHost.dataset.wide; }
      if (keep) try { if (railK > 1) localStorage.setItem(WIDE_KEY, String(railK)); else localStorage.removeItem(WIDE_KEY); } catch { /* storage refused: this page only */ }
      if (spare >= -1 && (ownPanel.style.getPropertyValue("--poker-rail-h") || railList.scrollHeight > railList.clientHeight + 1)) setRailH(rowsH() + Math.max(0, spare));
    };
    let wideX = -1, wideK = 1, wideW = 300;
    wgrip.addEventListener("pointerdown", e => { if (e.button !== 0) return; e.preventDefault(); wideX = e.clientX; wideK = railK; wideW = ownPanel.offsetWidth; wgrip.setPointerCapture(e.pointerId); wgrip.dataset.drag = ""; });
    wgrip.addEventListener("pointermove", e => { if (wideX >= 0) widen(wideK * (wideW + e.clientX - wideX) / wideW); });
    const wideUp = () => { if (wideX >= 0) letGo(wgrip); wideX = -1; delete wgrip.dataset.drag; };
    wgrip.addEventListener("pointerup", wideUp); wgrip.addEventListener("pointercancel", wideUp);
    wgrip.addEventListener("dblclick", () => widen(1));
    wgrip.addEventListener("keydown", e => {
      const d = e.key === "ArrowRight" ? WIDE_STEP : e.key === "ArrowLeft" ? -WIDE_STEP : 0;
      if (!d) return;
      e.preventDefault(); e.stopPropagation(); widen(railK + d);
    });
    if (ownPanel) {
      ownPanel.appendChild(wgrip);
      let saved = 1; try { saved = Number(localStorage.getItem(WIDE_KEY)) || 1; } catch { /* storage refused */ }
      widen(saved, false);
    }
    // On a screen wide and tall enough that the betting panel stands under this one as one
    // (style.css), the two are a window, as the panels' windows are (sheet.js): its title (the Players heading, or a
    // spectator's table name) or its bare glass dragged past a few pixels moves both (`--poker-move-x`, `--poker-move-y`
    // on the root, laid on as margins), kept on the screen and under the banner, and for this browser (localStorage MOVE_KEY; let go within
    // SNAP of where it stands by default, it goes back there); and its edges and corners resize it, a green line along the
    // one pointed at: the top and bottom the players list's height (the bottom moving the window down as it grows, so its
    // top stays), the right and left its width (the left moving it left), a corner both. The top and right are the grips
    // above, which keep their keys.
    const MOVE_KEY = "ooga-poker-panel-at", SNAP = 12, joinedQuery = window.matchMedia("(min-width: 561px) and (min-height: 521px)");
    const windowed = () => !!ownPanel && joinedQuery.matches && !document.body.hasAttribute("data-poker-seated-table");
    let moveX = 0, moveY = 0;
    const setMove = (x, y, keep) => {
      moveX = Math.round(x); moveY = Math.round(y);
      if (moveX || moveY) { el.style.setProperty("--poker-move-x", moveX + "px"); el.style.setProperty("--poker-move-y", moveY + "px"); }
      else { el.style.removeProperty("--poker-move-x"); el.style.removeProperty("--poker-move-y"); }
      if (keep) try { if (moveX || moveY) localStorage.setItem(MOVE_KEY, moveX + "," + moveY); else localStorage.removeItem(MOVE_KEY); } catch { /* storage refused: this page only */ }
    };
    try { const at = (localStorage.getItem(MOVE_KEY) || "").split(",").map(Number); if (at.length === 2 && at.every(Number.isFinite)) setMove(at[0], at[1], false); } catch { /* storage refused */ }
    // The window as drawn (the panel, and the betting panel under it while that shows), and the room it has: the whole
    // screen at the sides and foot, right up to its edges, and the banner's foot at the top (hud.js `--banner-foot`).
    const BOX = { left: 0, top: 0, right: 0, bottom: 0, gap: 0, ceil: 63, w: 0, h: 0 };
    const box = () => {
      const a = ownPanel.getBoundingClientRect(), b = !actions.hidden && actions.offsetHeight ? actions.getBoundingClientRect() : a, body = getComputedStyle(document.body);
      BOX.left = Math.min(a.left, b.left); BOX.top = Math.min(a.top, b.top); BOX.right = Math.max(a.right, b.right); BOX.bottom = Math.max(a.bottom, b.bottom);
      BOX.ceil = parseFloat(body.getPropertyValue("--banner-foot")) || 63;
      BOX.w = window.innerWidth; BOX.h = window.innerHeight;
      return BOX;
    };
    // Kept on the screen whenever it changes size or the screen does: the top wins over the foot, the left over the right.
    const keepOn = () => {
      if (!windowed() || !(moveX || moveY) || el.hidden || !ownPanel.offsetHeight) return;
      const r = box();
      let x = moveX - Math.max(0, r.right - (r.w - r.gap)), y = moveY - Math.max(0, r.bottom - (r.h - r.gap));
      x += Math.max(0, r.gap - (r.left + x - moveX)); y += Math.max(0, r.ceil - (r.top + y - moveY));
      if (x !== moveX || y !== moveY) setMove(x, y, false);
    };
    let keepFrame = 0;
    const keepSoon = () => { if (!keepFrame) keepFrame = requestAnimationFrame(() => { keepFrame = 0; keepOn(); }); };
    const windowSize = typeof ResizeObserver === "function" ? new ResizeObserver(keepSoon) : null;
    if (windowSize && ownPanel) { windowSize.observe(ownPanel); windowSize.observe(actions); }
    window.addEventListener("resize", keepSoon);
    const MOVE_NOT = "button, a, input, select, textarea, label, [contenteditable], [tabindex], .poker-players-list, .poker-edge";
    let moving = null, movedPress = false;
    const moveDown = e => {
      movedPress = false;
      if (e.button !== 0 || moving || !windowed()) return;
      const t = e.target;
      if (!(ownPanel.contains(t) || actions.contains(t))) return;
      const title = t.closest(".poker-players-head, .poker-watch-head > button:first-child");
      if (!title && t.closest(MOVE_NOT)) return;
      if (!title && e.pointerType === "mouse") e.preventDefault();
      moving = { id: e.pointerId, x0: e.clientX, y0: e.clientY, mx: moveX, my: moveY, started: false, lo: 0, hi: 0, top: 0, bottom: 0 };
    };
    const moveOn = e => {
      if (!moving || e.pointerId !== moving.id) return;
      const dx = e.clientX - moving.x0, dy = e.clientY - moving.y0;
      if (!moving.started) {
        if (dx * dx + dy * dy < 36) return;
        moving.started = true; el.dataset.moving = "";
        ownPanel.setPointerCapture(e.pointerId);
        const r = box();
        moving.lo = moving.mx + r.gap - r.left; moving.hi = moving.mx + r.w - r.gap - r.right;
        moving.top = moving.my + r.ceil - r.top; moving.bottom = moving.my + r.h - r.gap - r.bottom;
      }
      setMove(Math.max(moving.lo, Math.min(moving.hi, moving.mx + dx)), Math.max(moving.top, Math.min(moving.bottom, moving.my + dy)), false);
    };
    const moveUp = e => {
      if (!moving || e.pointerId !== moving.id) return;
      const started = moving.started;
      moving = null; delete el.dataset.moving;
      if (!started) return;
      // (the press that ended a move is no press on the heading, which would fold the list)
      movedPress = true; setTimeout(() => { movedPress = false; }, 0);
      if (Math.abs(moveX) < SNAP && Math.abs(moveY) < SNAP) setMove(0, 0, true); else setMove(moveX, moveY, true);
    };
    el.addEventListener("pointerdown", moveDown);
    el.addEventListener("pointermove", moveOn);
    el.addEventListener("pointerup", moveUp); el.addEventListener("pointercancel", moveUp);
    // The other edges and the corners, the window's alone.
    const edges = ["s", "w", "nw", "ne", "sw", "se"].map(d => { const n = document.createElement("div"); n.className = `poker-edge poker-edge-${d}`; n.dataset.edge = d; return n; });
    let edging = null;
    const edgeDown = e => {
      if (e.button !== 0 || !windowed()) return;
      e.preventDefault(); e.stopPropagation();
      const n = e.currentTarget, r = box();
      edging = { n, d: n.dataset.edge, x0: e.clientX, y0: e.clientY, h: railList.offsetHeight, k: railK, w: ownPanel.offsetWidth, mx: moveX, my: moveY,
        left: Math.max(0, r.left - r.gap), right: Math.max(0, r.w - r.gap - r.right), below: Math.max(0, r.h - r.gap - r.bottom) };
      n.setPointerCapture(e.pointerId); n.dataset.drag = "";
    };
    const edgeMove = e => {
      if (!edging) return;
      const { d, h, k, w } = edging, dx = e.clientX - edging.x0, dy = e.clientY - edging.y0;
      let x = edging.mx, y = edging.my;
      if (d.includes("n")) setRailH(Math.max(1, h - dy));
      // (moved down first, since its height may reach only as far as where it then stands, then by what it grew)
      if (d.includes("s")) { const g = Math.min(dy, edging.below); setMove(x, y + Math.max(0, g), false); setRailH(Math.max(1, h + g)); y += railList.offsetHeight - h; }
      if (d.includes("e")) widen(k * (w + Math.min(dx, edging.right)) / w);
      if (d.includes("w")) { widen(k * (w + Math.min(-dx, edging.left)) / w); x -= ownPanel.offsetWidth - w; }
      if (x !== moveX || y !== moveY) setMove(x, y, false);
    };
    const edgeUp = e => {
      if (!edging || e.currentTarget !== edging.n) return;
      const n = edging.n; edging = null; delete n.dataset.drag;
      setMove(moveX, moveY, true);
      // (as a window's: no glow left under the pointer until it moves off the edge)
      letGo(n);
    };
    for (const n of edges) {
      n.addEventListener("pointerdown", edgeDown); n.addEventListener("pointermove", edgeMove);
      n.addEventListener("pointerup", edgeUp); n.addEventListener("pointercancel", edgeUp);
      if (ownPanel) ownPanel.appendChild(n);
    }
    // The board under the rail, at the panel's foot: the street it is on over the five cards, a slot for each still to come.
    const boardBox = document.createElement("section"); boardBox.className = "poker-players-board"; boardBox.setAttribute("aria-label", "Board");
    boardBox.innerHTML = '<p class="poker-players-stage"><span></span><b></b></p><div class="poker-players-five"></div>';
    const stageEl = boardBox.firstChild.firstChild, potLine = boardBox.firstChild.lastChild, boardSlots = [];
    for (let k = 0; k < 5; k++) { const n = document.createElement("span"); n.className = "poker-seated-card"; boardBox.lastChild.appendChild(n); boardSlots.push(n); }
    let boardSlotKey = "-";
    if (ownPanel) ownPanel.appendChild(boardBox);
    // Watching a table from the floor (`watch`), the same panel is the spectator's: the table's name over the players, a press
    // on it folding the panel to that line and the street and pot, a close button, and the way to a seat there. Nothing of a player's own shows.
    const watchHead = document.createElement("div"), watchSit = document.createElement("button");
    watchHead.className = "poker-watch-head";
    watchHead.innerHTML = '<button type="button" data-seated-act="watch-fold" aria-expanded="true"><b></b><small></small><i aria-hidden="true"></i></button><button type="button" data-seated-act="watch-close" aria-label="Stop watching" title="Stop watching">\u00d7</button>';
    watchSit.type = "button"; watchSit.className = "poker-primary poker-watch-sit"; watchSit.dataset.seatedAct = "watch-sit";
    const watchFold = watchHead.firstChild, foldWatch = on => { el.toggleAttribute("data-folded", on); watchFold.setAttribute("aria-expanded", String(!on)); };
    if (ownPanel) { ownPanel.prepend(watchHead); ownPanel.appendChild(watchSit); }
    const railCard = (slot, c) => {
      slot.replaceChildren(); delete slot.dataset.rank; delete slot.dataset.suit; delete slot.dataset.red;
      if (c === undefined) { slot.dataset.empty = ""; slot.removeAttribute("aria-label"); return; }
      delete slot.dataset.empty; slot.setAttribute("role", "img"); slot.setAttribute("aria-label", c === null ? "Card face down" : BL.pokerCards.label(c)); slot.appendChild(BL.pokerCards.svg(c));
      // A face in the rail is its rank over its suit, centred and large (the stylesheet hides the drawn face for it).
      if (c === null) return;
      const face = BL.pokerRules.cardName(c);
      slot.dataset.rank = face[0] === "T" ? "10" : face[0]; slot.dataset.suit = face.slice(1); slot.dataset.red = String(c >= 13 && c < 39);
    };
    // A game's draw for the button, from the scene each frame (`setDraw`): the seats whose draw card lies face up on the
    // felt (`drawBits`, a bit a seat; -1 no draw under way) and the seat that drew highest once it is named (-1 not yet).
    // While it runs each row shows that card alone, with no position, bet or turn, and stacks as before the blinds.
    let drawBits = -1, drawWinner = -1;
    const setDraw = (bits, winner, s) => {
      if (bits === drawBits && winner === drawWinner) return;
      drawBits = bits; drawWinner = winner;
      if (winner >= 0) {
        const p = s.seats[winner];
        announce(winner === own ? "You take the button" : (p ? p.name : "Seat " + (winner + 1)) + " takes the button", "", s.draw[winner]);
      } else if (bits >= 0) announce("Drawing for the first dealer", "One card each. High card wins the button.");
      else announce("");
      if (snap) rail(snap, own);
    };
    // A blind's note is one line: "Small blind" where every one shown fits, else "SB" and "BB" for all. Measured only when such a note, a voice mark
    // beside one or the rail's size changed.
    const BLINDS = { "Small blind": "SB", "Big blind": "BB" };
    let fitDue = false;
    const fitBlinds = () => {
      fitDue = false;
      let short = false;
      for (const row of railRows) if (row.blind) row.note.textContent = row.blind;
      for (const row of railRows) if (row.blind && row.note.scrollWidth > row.note.clientWidth) short = true;
      if (short) for (const row of railRows) if (row.blind) row.note.textContent = BLINDS[row.blind];
    };
    const railSize = typeof ResizeObserver === "function" ? new ResizeObserver(fitBlinds) : null;
    if (railSize) railSize.observe(railList);
    const marks = personAt ? voiceMarks(railRows, personAt, () => !el.hidden && !!snap, () => { fitDue = true; }, () => { if (fitDue) fitBlinds(); }) : null;
    // An emote over a seat's face, as Ooga Chat plays a reaction over a portrait (reaction-bar.js `pop`): the newest
    // replaces the one before.
    const pop = (j, emoji) => {
      const row = railRows[j];
      if (el.hidden || row.li.hidden) return;
      if (row.popping) row.popping.cancel();
      BL.reactionPolicy.show(row.popped, emoji); row.popped.hidden = false;
      const run = row.popping = BL.reactionBar.pop(row.popped);
      run.onfinish = () => { if (row.popping === run) { row.popping = null; row.popped.hidden = true; } };
    };
    // How many sit here, and how many on the floor hear them (`setListening`).
    let seatedN = 0, listening = 0;
    const countWords = () => write(railCount, "railCount", seatedN + " seated" + (listening ? " \u00b7 " + listening + " listening" : ""));
    const setListening = n => { if (n !== listening) { listening = n; countWords(); } };
    const rail = (s, seat) => {
      railFresh();
      const drawing = drawBits >= 0 && !!s.draw;
      const R = BL.pokerRules, board = s.board, full = board.length === 5 && board.every(Number.isInteger);
      let seated = 0;
      for (let j = 0; j < railRows.length; j++) {
        const row = railRows[j], p = s.seats[j];
        if (row.li.hidden !== !p) row.li.hidden = !p;
        if (!p) continue;
        seated++;
        const winner = !!p.inHand && !!s.result && s.result.pots.some(q => !q.refund && q.winners.includes(j)), allIn = p.inHand && !p.folded && p.stack === 0 && !s.result;
        // Out of chips (and not all in, playing for them still): faded as a folded player is.
        const broke = p.stack === 0 && !allIn && !drawing;
        // The visitor's own cards read only once they have looked at them (`railSeen`, both for the hand's name).
        const mine = j === seat && p.inHand && p.cards.length === 2 && p.cards.every(Number.isInteger);
        const open = faceCards(s, j, seat, false), faces = open || (mine && railSeen === 3 ? p.cards : null);
        const shown = !!faces && full && (!!s.result && (!!s.result.revealed || p.shown) || mine);
        const handName = shown ? R.evaluate(faces.concat(board)).name : "";
        // (a computer opponent's chair a player has claimed: whose it is next)
        const name = (s.result && s.result.names && s.result.names[j] || p.name) + (p.claimed ? " \u2192 " + p.claimed : "");
        const pos = drawing ? (j === drawWinner ? "D" : String(j + 1)) : j === s.dealer ? "D" : j === s.smallBlind ? "SB" : j === s.bigBlind ? "BB" : String(j + 1);
        // (the visitor's own row says what they hold as it stands, the line the big cards under the rail carried)
        const holding = j === seat && !p.folded && railSeen === 3 && lines.handName || "";
        const note = drawing ? (j === drawWinner ? "High card" : "") : winner ? handName || "Winner" : p.folded ? "Folded" : s.result && handName ? handName : allIn ? holding || "All in" : holding || handName || p.lastAction || (j === s.turn ? "Thinking\u2026" : "");
        const bet = drawing ? "" : winner ? "+" + money(BL.pokerRules.won(s.result, j)) : p.roundBet ? money(p.roundBet) : "";
        const turnNow = !drawing && j === s.turn && !s.result, stack = drawing ? p.stack + p.roundBet : p.stack;
        const key = pos + "|" + name + "|" + note + "|" + bet + "|" + money(stack) + "|" + turnNow + (p.folded || broke) + allIn + winner + (j === seat);
        if (key !== row.key) {
          row.key = key; row.pos.textContent = pos; row.pos.dataset.kind = pos.length === 1 && pos !== "D" ? "seat" : pos;
          row.name.textContent = name; row.name.title = p.claimed ? "Seat claimed by " + p.claimed : name; row.note.textContent = note;
          row.blind = BLINDS[note] ? note : ""; row.note.toggleAttribute("data-blind", !!row.blind); if (row.blind) fitDue = true;
          row.stack.textContent = allIn && !drawing ? "ALL IN" : money(stack); row.bet.textContent = bet; row.bet.hidden = !bet;
          const li = row.li.classList;
          li.toggle("turn", turnNow); li.toggle("folded", !!p.folded || broke); li.toggle("allin", allIn); li.toggle("winner", winner); li.toggle("yours", j === seat);
          li.toggle("lost", !!s.result && !!s.result.revealed && !!p.inHand && !p.folded && !winner);
        }
        // Everyone dealt in has both cards in their row from the deal's start, face down, with no deal played out here;
        // the visitor's own turn up one by one as they look at each (`railSeen`) and stay up, and anyone's the table shows
        // at the end are face up. A folded player's stay, faded with the row (`.folded`), so it keeps its height.
        const at = k => !p.inHand ? undefined : open ? open[k] : railFaced[2 * j + k] >= 0 ? railFaced[2 * j + k] : mine && railSeen >> k & 1 ? p.cards[k] : null;
        // (the draw: the seat's draw card, face up once it lies on the felt, alone)
        const dc = drawing ? s.draw[j] : -1;
        const c0 = drawing ? (dc >= 0 ? (drawBits >> j & 1 ? dc : null) : undefined) : at(0), c1 = drawing ? undefined : at(1), cardKey = drawing ? "d" + c0 : !p.inHand ? "" : c0 + "," + c1;
        if (cardKey !== row.cardKey) { row.cardKey = cardKey; railCard(row.slots[0], c0); railCard(row.slots[1], c1); }
        const f = faceFor ? faceFor(j, p) : null, faceKey = f ? f.key : "";
        if (faceKey !== row.faceKey) { row.faceKey = faceKey; row.face.hidden = !f; if (f) f.paint(row.face); }
      }
      if (marks) marks.paint();
      if (fitDue) fitBlinds();
      seatedN = seated; countWords();
      write(stageEl, "stage", STREET[s.phase] || s.phase);
      write(potLine, "potLine", s.pot ? "Pot " + money(s.pot) : "");
      // The board's cards likewise, each once it lies face up on the felt (`railBoard`).
      let bk = "";
      for (let k = 0; k < 5; k++) bk += (Number.isInteger(board[k]) && railBoard[k] === board[k] ? board[k] : -1) + ",";
      if (bk !== boardSlotKey) { boardSlotKey = bk; for (let k = 0; k < 5; k++) railCard(boardSlots[k], Number.isInteger(board[k]) && railBoard[k] === board[k] ? board[k] : undefined); }
    };
    // What the dealer has put down this hand (`railHand`), kept once down so a card gathered in at the hand's end stays
    // in the rail: each seat's two cards (two bits a seat, from the scene each frame, `setLanded`) and each board card
    // as it lies face up (`setBoard`). The rail is redrawn only when one of them first comes down.
    // `railSeen`: which of the visitor's own two cards they have looked at this hand (bit k for card k), each from a peek
    // while that card lay in front of them (`frame`).
    // `railFaced`: each seat's two cards as the dealer turned them over at this hand's showdown (-1 none yet), kept for
    // the hand, so the rail shows a hand as soon as it lies face up on the felt (`setFaced`, from the scene each frame).
    let railLanded = 0, railHand = -1, railSeen = 0;
    const railFaced = new Int8Array(18).fill(-1);
    const railBoard = new Int8Array(5).fill(-1);
    const railFresh = () => {
      if (!snap || snap.hand === railHand) return false;
      railHand = snap.hand; railLanded = 0; railSeen = 0; railBoard.fill(-1); railFaced.fill(-1);
      return true;
    };
    const setFaced = (j, c0, c1) => {
      if (c0 < 0 || c1 < 0 || railFaced[2 * j] === c0 && railFaced[2 * j + 1] === c1) return;
      railFresh(); railFaced[2 * j] = c0; railFaced[2 * j + 1] = c1; if (snap) rail(snap, own);
    };
    const setLanded = mask => {
      const fresh = railFresh(), next = railLanded | mask;
      if (next !== railLanded || fresh) { railLanded = next; if (snap) rail(snap, own); }
    };
    let shown = false, watched = false, view = "first", snap = null, own = -1, version = -1, peekOn = false, peekLatched = false, pointer = -1;
    // Whether the visitor holds cards to peek at, from the scene each frame: without them Peek is off and does nothing.
    let holding = false, spaceHeld = false, shiftHeld = false;
    peekB.disabled = true;
    // The betting choices: on the visitor's turn they act; while they wait to act (`waiting`) the same panel stays up
    // and a press chooses the move to make in turn (`queued`, the scene's pre-action, its raise at `queuedAmount`).
    // `owed` is what a call costs and `lo` to `hi` the raise's street totals, the turn's own or, while waiting, the
    // most they could need: twice the bet (a blind with none), never under the real minimum, to all in.
    // Between hands: who took the pot and with what, and how long until the next deal, shown from the moment the dealer
    // shows the result (never ahead of it) until the next hand. The lines are made on a table change; the scene says
    // each frame whether the card is up and the seconds left (-1 unknown), and the DOM is written only when those change.
    const betweenClock = by("between-clock"), betweenBar = by("between-clock-bar"), betweenNum = by("between-clock-num"), betweenWord = by("between-clock-word");
    const betweenEl = by("between"), betweenTitle = by("between-title"), betweenSub = by("between-sub"), betweenNext = by("between-next"), betweenCards = by("between-cards");
    // `deal`: the practice table waits for the visitor to deal (auto deal off), so the card offers Deal next hand.
    const dealB = betweenEl.querySelector('[data-seated-act="start"]'), showB = betweenEl.querySelector('[data-seated-act="show"]');
    // The visitor may show their cards once a hand is over: still in it, not folded, and nothing turned them over.
    const canShow = (s, seat) => { const p = seat >= 0 && s.seats[seat]; return !!p && s.phase === "showdown" && !!s.result && !s.result.revealed && p.inHand && !p.folded && !p.shown; };
    // The same, across the betting panel's foot in place of its three buttons in the Table view (style.css), where the
    // table shows the result itself and the card is left out.
    const dealRow = actions.querySelector(".poker-seated-deal-row");
    // Whose turn the line over the visitor's numbers names (`turnText`), or while the dealer shuffles or deals the hole
    // cards, the seconds that has left (`dealingIn`, -1 while it does neither), from the scene each frame.
    let turnText = "", dealingIn = -1;
    // While the dealer shuffles or deals (`word`, "Shuffling" or "Dealing", the line's whole text, the seconds being the
    // clock's), the clock's place counts it down in grey
    // (`left` seconds, its bar from where it began, `dealMax`), and the turn's clock takes the place back once the cards
    // are down; the place stands even when empty (`data-off`), so the panel never changes height.
    // The dealer's own estimate of what is left moves in bursts (a riffle's pieces, the cut, the deck going home), so the
    // place runs down from a finish time eased toward it (`dealLeft`, DEAL_EASE seconds to follow a change), at the
    // frame's own pace: a smooth bar and countdown that still end with the dealer. `dt` the frame's seconds.
    const DEAL_EASE = 0.6;
    // `phase`: the countdown it continues (the wait between hands keeps one, whatever its word says); a new one starts full.
    let dealMax = 0, dealWord = "", dealPhase = "", dealLeft = 0;
    const dealing = (raw, word = "Dealing", dt = 1 / 60, phase = word) => {
      // (handing the place back, its last picture stays up until the turn's clock repaints it, so it never blinks out)
      if (!(raw >= 0)) { if (dealingIn >= 0) { dealingIn = -1; dealMax = 0; dealWord = dealPhase = ""; clockStage = ""; clockStep = clockShown = -2; write(turn, "turn", turnText); popClock(); } return; }
      if (phase !== dealPhase) { dealPhase = phase; dealWord = word; dealMax = 0; dealingIn = -2; dealLeft = raw; }
      else if (word !== dealWord) { dealWord = word; dealingIn = -2; }
      // Down only: with the clock, and eased toward a sooner end when the time left drops below it, never back up for a
      // later one (a guess that grew), so the bar runs smoothly to zero and waits there until what it counts begins.
      else { dealLeft = Math.max(0, dealLeft - dt); if (raw < dealLeft) dealLeft += (raw - dealLeft) * (1 - Math.exp(-dt / DEAL_EASE)); }
      const left = dealLeft, seconds = Math.ceil(left);
      if (left > dealMax) dealMax = left;
      if (seconds !== dealingIn) { dealingIn = seconds; write(turn, "turn", word); clockNum.textContent = betweenNum.textContent = SECONDS[Math.min(99, seconds)]; }
      const step = dealMax > 0 ? Math.round(left / dealMax * 100) : 0;
      if (clockEl.hasAttribute("data-off")) clockEl.removeAttribute("data-off");
      if (clockStage !== "deal") { clockStage = "deal"; clockEl.dataset.stage = "deal"; }
      if (step !== clockStep) { clockStep = step; clockBar.style.transform = betweenBar.style.transform = "scaleX(" + step / 100 + ")"; }
      popClock();
    };
    let betweenOn = false, betweenIn = -2, betweenDeal = "", betweenShuffle = -2, titleText = "", subText = "", cardsKey = "", broke = false;
    // `shuffle`: the seconds the dealer's shuffle has left (-1 while it is not shuffling), which the card's last line shows
    // in place of the next hand's countdown.
    // `deal`: the words on its Deal button ("" none), `held` while the visitor has already asked for the next hand.
    let dealHeld = false;
    const between = (on, seconds, deal = "", shuffle = -1, held = false) => {
      if (announced) return;
      if (on && potEls.length > 1 && !potHeld && !reduce.matches && performance.now() - potAt > POT_STEP) lightPot((activePot + 1) % potEls.length);
      if (!on || broke) deal = "";
      if (on === betweenOn && seconds === betweenIn && deal === betweenDeal && shuffle === betweenShuffle && held === dealHeld) return;
      dealHeld = held;
      betweenOn = on; betweenIn = seconds; betweenDeal = deal; betweenShuffle = shuffle; betweenEl.hidden = !on; dealB.hidden = dealRow.hidden = !deal;
      for (const b of [dealB, dealRow]) { b.disabled = held; if (deal) b.firstChild.data = deal; }
      if (!on) return;
      write(betweenTitle, "betweenTitle", titleText); write(betweenSub, "betweenSub", subText);
      // (the seconds themselves are the rail's countdown under it, `popClock`)
      write(betweenNext, "betweenNext", broke ? "Refill your chips to play the next hand" : shuffle >= 0 ? "Shuffling" : deal && seconds < 0 ? "" : seconds > 0 ? "Next hand" : seconds === 0 ? "Dealing the next hand" : "The dealer is shuffling");
      popClock();
    };
    // The card shows the rail's countdown to the next deal (`dealing`'s, the same word, bar and seconds, in a row across
    // it) while it is up for one.
    function popClock() {
      const on = betweenOn && !broke && !announced && dealPhase === "between" && dealingIn >= 0;
      if (betweenClock.hidden === on) betweenClock.hidden = !on;
      // (its word, Next hand or Shuffling, at its left, in place of the card's own last line)
      if (on) { write(betweenWord, "betweenWord", dealWord); write(betweenNext, "betweenNext", ""); }
    }
    // The draw for the button over the result card's place: `title` and `sub` while it runs ("" hands the card back to
    // `between`, which writes it afresh), with no buttons, cards or countdown of its own.
    // `card`: the card that won it, shown under the line once its winner is named (-1 none).
    let announced = "", announcedSub = "", announcedCard = -1;
    const drawCardEl = document.createElement("span"); drawCardEl.className = "poker-seated-card poker-seated-drawn"; drawCardEl.hidden = true;
    betweenSub.after(drawCardEl);
    const announce = (title, sub = "", card = -1) => {
      if (title === announced && sub === announcedSub && card === announcedCard) return;
      announced = title; announcedSub = sub; announcedCard = card;
      betweenEl.toggleAttribute("data-draw", !!title);
      if (title) betweenClock.hidden = true;
      drawCardEl.hidden = !(title && card >= 0);
      if (!drawCardEl.hidden) railCard(drawCardEl, card);
      if (!title) { betweenIn = -3; cardsKey = "~"; betweenEl.hidden = !betweenOn; return; }
      betweenEl.hidden = false; dealB.hidden = dealRow.hidden = true; showB.hidden = true; betweenCards.hidden = true; betweenIn = -3;
      write(betweenTitle, "betweenTitle", title); write(betweenSub, "betweenSub", sub); write(betweenNext, "betweenNext", "");
    };
    // The winning five, from the winner's two cards and the board: the cards of the best five the seven make.
    const bestFive = (hole, board) => {
      // (of five, six or seven cards: a hand shown after a win by folds may have only the flop or the turn under it)
      const all = hole.concat(board), n = all.length; let best = -1, pick = null;
      for (let a = 0; a < n - 4; a++) for (let b = a + 1; b < n - 3; b++) for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++) for (let e = d + 1; e < n; e++) {
          const five = [all[a], all[b], all[c], all[d], all[e]], score = BL.pokerRules.evaluate(five).score;
          if (score > best) { best = score; pick = five; }
        }
      return pick;
    };
    // The winning hand in the card, built again only when it changes ("" none). One winner: their two cards over the
    // board's five, the five that make the hand lit and the others dimmed. More than one: the pots one under another as
    // poker settles them, main pot first (`groups`, each { label, rows }, a row [cards, name, hand, won], kept apart since
    // a hosted player names themselves; no label when there is one pot, which the title names), each winner's two cards
    // beside their name, hand and share, lit by their own best five; the board lit for one pot at a time (`lightPot`),
    // stepping to the next every POT_STEP ms while the card is up, or held on the pot pointed at, pressed or focused.
    // Past MANY rows, two columns of smaller cards (one column on a narrow screen), so a full table's split still fits.
    const MANY = 3, POT_STEP = 2600, reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let potEls = [], potFives = [], boardEls = [], activePot = 0, potAt = 0, potHeld = false;
    const lightPot = k => {
      activePot = k; potAt = performance.now();
      for (let i = 0; i < potEls.length; i++) potEls[i].toggleAttribute("data-active", i === k);
      const five = potFives[k];
      for (const n of boardEls) n.toggleAttribute("data-used", five.has(Number(n.dataset.card)));
    };
    const card = (c, row, lit) => {
      const n = document.createElement("span"); n.className = "poker-seated-card"; n.dataset.card = String(c);
      if (lit) n.dataset.used = "";
      n.appendChild(BL.pokerCards.svg(c)); row.appendChild(n);
      return n;
    };
    const showCards = (hole, board, groups) => {
      const key = board ? JSON.stringify([hole, board, groups]) : "";
      if (key === cardsKey) return;
      cardsKey = key; betweenCards.hidden = !board; betweenCards.replaceChildren(); potEls = []; potFives = []; boardEls = []; potHeld = false;
      if (!board) return;
      const top = document.createElement("div"); betweenCards.appendChild(top);
      let read = "";
      if (!groups) {
        // Their pair in the order it lies on the felt (the first on the left), as the visitor's own inset shows theirs;
        // face down over the board as far as it was dealt when they won without showing, the board all lit.
        const shown = hole.every(Number.isInteger), five = new Set(shown && board.length >= 3 ? bestFive(hole, board) : shown ? hole : board);
        top.className = "poker-seated-between-row"; card(hole[0], top, !shown || five.has(hole[0])); card(hole[1], top, !shown || five.has(hole[1]));
        potFives.push(five);
        read = shown ? "Winning hand: " + [...five].map(c => BL.pokerCards.label(c)).join(", ") : "Winning hand not shown" + (board.length ? ". Board: " + board.map(c => BL.pokerCards.label(c)).join(", ") : "");
      } else {
        top.className = "poker-seated-between-list";
        let rows = 0;
        groups.forEach((g, k) => {
          const pot = document.createElement("div"); pot.className = "poker-seated-between-pot"; pot.dataset.pot = String(k); pot.tabIndex = 0; top.appendChild(pot);
          if (g.label) { const l = document.createElement("p"); l.className = "poker-seated-between-label"; l.textContent = g.label; pot.appendChild(l); }
          const lit = new Set();
          for (const [cards, who, hand, won] of g.rows) {
            const five = new Set(bestFive(cards, board)); for (const c of five) lit.add(c);
            const pair = document.createElement("div"); pair.className = "poker-seated-between-pair"; pot.appendChild(pair);
            const hold = document.createElement("div"); pair.appendChild(hold); card(cards[0], hold, five.has(cards[0])); card(cards[1], hold, five.has(cards[1]));
            const text = document.createElement("div"); pair.appendChild(text);
            for (const [cls, line] of [["name", who], ["hand", hand], ["won", won]]) { const n = document.createElement("span"); n.className = "poker-seated-between-" + cls; n.textContent = line; text.appendChild(n); }
            read += (g.label ? g.label + ": " : "") + who + ", " + hand + ", " + won + ". ";
            rows++;
          }
          potEls.push(pot); potFives.push(lit);
        });
        betweenCards.toggleAttribute("data-many", rows > MANY);
      }
      // All five of the board's places, an empty slot for each the hand ended before.
      const bottom = document.createElement("div"); bottom.className = "poker-seated-between-row"; betweenCards.appendChild(bottom);
      for (const c of board) boardEls.push(card(c, bottom, false));
      for (let k = board.length; k < 5; k++) { const n = document.createElement("span"); n.className = "poker-seated-card"; n.dataset.empty = ""; bottom.appendChild(n); }
      lightPot(0);
      betweenCards.setAttribute("aria-label", read.trim());
    };
    // Holding a pot: pointing at it, pressing it or focusing it lights the board by it and stops the stepping.
    const holdPot = e => { const pot = e.target instanceof Element && e.target.closest(".poker-seated-between-pot"); if (!pot || !potEls.length) return; potHeld = true; lightPot(Number(pot.dataset.pot)); };
    const releasePot = () => { if (!betweenCards.contains(document.activeElement)) potHeld = false; };
    const POT_EVENTS = [["pointerover", holdPot], ["click", holdPot], ["focusin", holdPot], ["pointerleave", releasePot], ["focusout", releasePot]];
    for (const [type, fn] of POT_EVENTS) betweenCards.addEventListener(type, fn);
    // The result's lines: one winner and what they won, with their hand's name under it; or for more, the pot alone
    // ("Split pot" when one pot is shared, "Side pots" when there are more), their names, hands and shares in the list.
    const HIDDEN = [null, null];
    const resultLines = (s, seat) => {
      const r = s.result, won = [], pots = r.pots.filter(pot => !pot.refund);
      for (let j = 0; j < r.awards.length; j++) if (r.awards[j] && pots.some(pot => pot.winners.includes(j))) won.push(j);
      won.sort((a, b) => BL.pokerRules.won(r, b) - BL.pokerRules.won(r, a));
      const name = j => j === seat ? "You" : r.names[j] || "Seat " + (j + 1);
      let total = 0; for (const pot of pots) total += pot.amount;
      const showsAll = won.length > 0 && (r.revealed || won.every(j => s.seats[j] && s.seats[j].shown)) && won.every(j => s.seats[j] && s.seats[j].cards.length === 2 && s.seats[j].cards.every(Number.isInteger));
      const full = showsAll && s.board.length === 5 && s.board.every(Number.isInteger);
      const handOf = j => BL.pokerRules.evaluate(s.seats[j].cards.concat(s.board)).name;
      if (won.length <= 1) {
        titleText = !won.length ? "Hand complete" : name(won[0]) + (won[0] === seat ? " win " : " wins ") + money(BL.pokerRules.won(r, won[0]));
        // A lone winner who did not show: their two cards face down over the board as far as it was dealt.
        const dealt = s.board.every(Number.isInteger);
        // Shown by their player after a win by folds, the hand is named once there are five cards to make it of.
        subText = showsAll ? (s.board.length >= 3 ? handOf(won[0]) : "Cards shown") : won.length && dealt ? "Cards not shown" : "";
        if (full || showsAll && dealt) showCards(s.seats[won[0]].cards, s.board, null); else if (won.length && !showsAll && dealt) showCards(HIDDEN, s.board, null); else showCards(null, null, null);
        return;
      }
      // Pots the same players share are shown as one: a folded player's blind makes a level of its own, and its odd chip
      // would otherwise split a plain split pot into a main and a side pot. Each winner's share is the sum of theirs in
      // every pot joined, the odd chips to the first of them, the table's smallest chip at a time, as the rules award them.
      const shown = [], unit = BL.pokerRules.chipOf(s.blinds ? s.blinds[0] : BL.pokerRules.SMALL);
      for (const pot of pots) {
        const key = pot.winners.join(",");
        let entry = shown.find(e => e.key === key);
        if (!entry) shown.push(entry = { key, amount: 0, winners: pot.winners, shares: pot.winners.map(() => 0) });
        entry.amount += pot.amount;
        const share = Math.floor(pot.amount / pot.winners.length / unit) * unit;
        let left = pot.amount - share * pot.winners.length;
        pot.winners.forEach((j, i) => { const odd = Math.min(unit, left); left -= odd; entry.shares[i] += share + odd; });
      }
      titleText = (shown.length > 1 ? "Side pots · " : "Split pot · ") + money(total);
      subText = "";
      if (full) showCards(null, s.board, shown.map((pot, k) => ({
        label: shown.length > 1 ? (k ? "Side pot " + k : "Main pot") + " · " + money(pot.amount) : "",
        rows: pot.winners.map((j, i) => [s.seats[j].cards, name(j), handOf(j), "+" + money(pot.shares[i])])
      })));
      else showCards(null, null, null);
    };
    let waiting = false, idle = true, queued = "", queuedAmount = 0, owed = 0, lo = 0, hi = 0, step = 1, sizedFor = "";
    // Quick bet sizes as street totals, as the 2D panel's (pot sizing includes the call first).
    // A seat with no chips yet at a live table (`asking`): the bet's slider and sizes choose how many to sit down with, and
    // the two buttons sit down with them. `noPost`: fewer than two playing, so nobody posts.
    let asking = false, noPost = false, pulling = false;
    const ask = by("ask"), askNote = by("ask-note"), SIZES = { min: "Min", half: "\u00bd pot", pot: "Pot", all: "All in" }, ASKS = { min: "Min", half: "\u00bd", pot: "\u00be", all: "Max" };
    const enterLabels = () => {
      const sit = pulling ? "Getting chips\u2026" : hi > 0 ? "Sit with " + chips(raiseTo()) : "Get chips";
      write(enterPost, "enterPost", sit + "\n" + (noPost ? "Join" : "Post BB")); write(enterWait, "enterWait", sit + "\nWait for BB");
    };
    const setAsking = on => {
      ask.hidden = !on;
      if (on === asking) return;
      asking = on; sizedFor = "";
      for (const b of sizeBs) b.textContent = (on ? ASKS : SIZES)[b.dataset.seatedSize];
      const label = on ? "Chips to sit down with" : "Bet total for this round";
      slider.setAttribute("aria-label", label); amount.setAttribute("aria-label", label + ": type an amount");
    };
    const sizeNow = preset => asking ? preset === "min" ? lo : preset === "half" ? hi / 2 : preset === "pot" ? hi * 0.75 : hi : preset === "all" ? hi : preset === "half" || preset === "pot" ? Math.max(lo, Math.min(hi, snap.currentBet + Math.round((snap.pot + owed) * (preset === "half" ? 0.5 : 1)))) : lo;
    const queue = name => act("pre", name === "fold" ? "checkFold" : name === "call" ? owed ? "callAny" : "check" : "raise", name === "raise" ? raiseTo() : undefined);
    // A raise already chosen follows the amount as it is changed.
    const requeue = () => { if (waiting && queued === "raise" && raiseTo() !== queuedAmount) act("pre", "raise", raiseTo()); };
    // The per-seat labels (name, then stack, bet and last action), built on a change and drawn every frame.
    const labelName = new Array(9).fill(""), labelInfo = new Array(9).fill(""), labelW = new Float32Array(9), labelOn = new Uint8Array(9);
    let tableAt = -1, labelsWanted = false, nameFont = "", infoFont = "", markFont = "", measure = null;
    // The board cards lying face up on the felt this frame, from the scene (-1 where none is); where the pointer is
    // over the 3D canvas (CSS pixels, -1 off it: a mouse wherever it moves, a finger while it is down); the board's
    // corners on screen; and the cards the 2D strip was last built for (`boardKey`, 0 none).
    const boardAt = new Int8Array(5).fill(-1), quadX = new Float32Array(4), quadY = new Float32Array(4), boardEl = by("board");
    let hoverX = -1, hoverY = -1, boardKey = 0;
    // The turn marker's countdown, from the scene each frame: where the marker stands and the seconds left (-1 none),
    // and whether those seconds are the time bank's.
    const mark = { on: false, x: 0, y: 0, z: 0, seconds: -1, bank: false, fraction: 1 };
    // The turn timer on the gold betting line in first person: a disc lying on the felt, centred on the line
    // (`ZONES.line`) in front of the acting seat, its ring draining in the clock's colours with the seconds in it.
    // It stands where each seat's cards' facing line crosses the line, midway between its outer and inner stripes
    // (LINE_MID of the oval: the inlay runs 1 to 0.985 and 0.958 to 0.952), and jumps straight to whoever acts next.
    const LINE_DISC = 0.1, LINE_MID = (1 + 0.952) / 2;
    const lineCX = new Float32Array(9), lineCZ = new Float32Array(9), lineFX = new Float32Array(9), lineFZ = new Float32Array(9);
    // It is a thing on the table like any other (the scene lays `timer.canvas` on a disc on the felt, so whatever stands
    // in front of it covers it): painted here, at TIMER_PX a side, only when what it shows changes (`timer.version`).
    const TIMER_PX = 192, timerCanvas = document.createElement("canvas");
    timerCanvas.width = timerCanvas.height = TIMER_PX;
    const timerCtx = timerCanvas.getContext("2d");
    const timer = { canvas: timerCanvas, version: 0, on: false, x: 0, y: 0, z: 0, yaw: 0 };
    let lineFlat = "", timerKey = -1;
    // The visitor's own cards on screen, for a press that peeks: the four corners of the pair lying on the felt, in CSS
    // pixels (x0, y0 … x3, y3, in order round it), and whether they are on screen (`on`).
    const cardsAt = { quad: new Float32Array(8), on: false };
    // Whether (x, y) lies inside the pair's corners: on the same side of each of the four edges.
    const onCards = (x, y) => {
      const q = cardsAt.quad; let side = 0;
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) & 3, cross = (q[2 * j] - q[2 * i]) * (y - q[2 * i + 1]) - (q[2 * j + 1] - q[2 * i + 1]) * (x - q[2 * i]);
        if (cross * side < 0) return false;
        if (cross) side = cross;
      }
      return side !== 0;
    };
    for (const e of BL.pokerEmotes.EMOTES) {
      const b = document.createElement("button"); b.type = "button"; b.dataset.seatedEmote = e.id; b.textContent = e.emoji; b.setAttribute("aria-label", e.name); b.title = e.name;
      if (emoteRow) b.className = "reaction";
      emotes.appendChild(b);
    }
    // The chip shuffle first in the emote row (so the row's scroll never hides it), pressed while it runs and disabled
    // without ten chips to shuffle (`setShuffle`);
    // a right-click on the view does the same.
    // A touch screen has no right-click, so its title names none.
    // (its icon the table's own black and gold 10K chip)
    const CHIP_ICON = '<svg class="poker-chip-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="10.5" fill="#8a6a1e"/><circle cx="12" cy="11.5" r="10.5" fill="#e6b53c"/><circle cx="12" cy="11.5" r="9.9" fill="#111115"/><circle cx="12" cy="11.5" r="8.7" fill="none" stroke="#e6b53c" stroke-width="2.4" stroke-dasharray="2.9 3.933" stroke-dashoffset="1.45"/><circle cx="12" cy="11.5" r="7.5" fill="#e6b53c"/><circle cx="12" cy="11.5" r="6.8" fill="#1a1a20"/><path fill="#f2c64e" d="M7.5 9h1v1h-1zM6.5 10h2v1h-2zM7.5 11h1v1h-1zM7.5 12h1v1h-1zM6.5 13h3v1h-3zM10.5 9h3v1h-3zM10.5 10h1v1h-1zM12.5 10h1v1h-1zM10.5 11h1v1h-1zM12.5 11h1v1h-1zM10.5 12h1v1h-1zM12.5 12h1v1h-1zM10.5 13h3v1h-3zM14.5 9h1v1h-1zM16.5 9h1v1h-1zM14.5 10h1v1h-1zM16.5 10h1v1h-1zM14.5 11h2v1h-2zM14.5 12h1v1h-1zM16.5 12h1v1h-1zM14.5 13h1v1h-1zM16.5 13h1v1h-1z"/></svg>';
    const shuffleButton = className => {
      const b = document.createElement("button"); b.type = "button"; b.dataset.seatedAct = "shuffle"; b.innerHTML = CHIP_ICON; b.className = className;
      b.setAttribute("aria-label", "Shuffle chips"); b.setAttribute("aria-pressed", "false");
      b.title = matchMedia("(pointer: coarse)").matches ? "Shuffle chips" : "Shuffle chips (hold Left Shift, or right-click)"; b.hidden = !shuffle;
      return b;
    };
    const shuffleB = shuffleButton(emoteRow ? "reaction" : "");
    emotes.prepend(shuffleB);
    let shuffling = false;
    const setShuffle = (on, can) => {
      if (shuffling !== !!on) { shuffling = !!on; shuffleB.setAttribute("aria-pressed", String(shuffling)); }
      if (shuffleB.disabled === !!can) shuffleB.disabled = !can;
    };
    // Wired once for the page life: the row and its chevrons outlive a visit, as the tab does.
    if (emoteRow && !rowScroll && BL.reactionBar) rowScroll = BL.reactionBar.scrolling(emoteRow.parentNode, emoteRow);
    const emoteScroll = rowScroll;
    const shut = emoteBox || emotes;
    const closeEmotes = () => { if (shut.hidden) return false; shut.hidden = true; emoteB.setAttribute("aria-expanded", "false"); if (planRow) planRow.removeAttribute("data-emotes"); return true; };
    if (hud && !emoteRow) hud.dismissOutside(emotes, () => { if (!pressOnEmote) closeEmotes(); pressOnEmote = false; });
    let pressOnEmote = false;
    const notePress = e => { pressOnEmote = e.target instanceof Element && !!e.target.closest('[data-seated-act="emote"]'); };
    window.addEventListener("pointerdown", notePress, true);
    const setPeek = (on, latched = false) => {
      peekOn = !!on && holding; peekLatched = peekOn && latched;
      peekB.setAttribute("aria-pressed", String(peekOn));
      peek(peekOn);
    };
    const raiseTo = () => Number(slider.value);
    const setAmount = v => {
      if (!snap || hi < lo) return;
      const value = BL.pokerRules.snapBet(v, lo, hi, step);
      slider.value = String(value);
      if (document.activeElement !== amount) amount.value = BL.pokerPrefs.typed(value, bigBlind());
      if (asking) { enterLabels(); return; }
      write(raiseB, "raise", (snap.currentBet ? "Raise to " : "Bet ") + money(value) + " (R)");
    };
    const onClick = e => {
      if (movedPress) { movedPress = false; return; }
      const b = e.target.closest("button"); if (!b || b.disabled || !el.contains(b) && !(tab && tab.contains(b))) return;
      // The docked panes' own tabs switch in place (poker-hud.js heard it first).
      if (b.dataset.sheet) return;
      if (b.dataset.seatedView) { setView(b.dataset.seatedView); return; }
      if (b.dataset.railVoice) {
        marks.press(b);
        return;
      }
      if (b === railHead) { setRail(!railOpen); try { localStorage.setItem(RAIL_KEY, railOpen ? "1" : "0"); } catch { /* storage refused: the choice lasts the visit */ } return; }
      if (b.dataset.seatedSize) { setAmount(sizeNow(b.dataset.seatedSize)); requeue(); return; }
      if (b.dataset.seatedEmote) { if (emoteScroll && emoteScroll.dragged(e)) return; if (!emoteBox) closeEmotes(); if (!emote(b.dataset.seatedEmote)) write(result, "result", "Emote not sent. Try again in a moment."); return; }
      const name = b.dataset.seatedAct;
      if (name === "watch-fold") { foldWatch(!el.hasAttribute("data-folded")); b.blur(); return; }
      if (name === "peek") { setPeek(!peekOn, true); return; }
      if (name === "shuffle") { if (emoteScroll && emoteScroll.dragged(e)) return; if (!emoteBox) closeEmotes(); shuffle(); return; }
      if (name === "emote") { pressOnEmote = false; if (!closeEmotes()) { shut.hidden = false; emoteB.setAttribute("aria-expanded", "true"); if (planRow && emoteBox) planRow.setAttribute("data-emotes", ""); } return; }
      if (name === "stand") { b.blur(); stand(); return; }
      if (name === "start") { b.blur(); act("start"); return; }
      if (name === "topup") { b.blur(); act("refill"); return; }
      if (name === "enter-post" || name === "enter-wait") { b.blur(); act(name.slice(6), hi > 0 ? raiseTo() : 0); return; }
      if (waiting && (name === "fold" || name === "call" || name === "raise")) { queue(name); b.blur(); return; }
      if (name) act(name, name === "raise" ? raiseTo() : 0, version);
      b.blur();
    };
    const onInput = e => { if (e.target === slider) { setAmount(Number(slider.value)); requeue(); } };
    // The amount beside the slider takes a typed one: a press selects it all to type over, and Enter or leaving the field
    // puts what was typed on the turn's range and step (`setAmount`, through the rules' `snapBet`); Escape keeps the
    // amount as it was. The keys typed there stay in the field, never reaching the table's shortcuts.
    const typed = () => { const n = BL.pokerPrefs.read(amount.value, bigBlind()); if (Number.isFinite(n)) { setAmount(n); requeue(); } amount.value = BL.pokerPrefs.typed(raiseTo(), bigBlind()); };
    const onAmountFocus = () => amount.select();
    const onAmountKey = e => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); typed(); amount.blur(); }
      else if (e.key === "Escape") { e.preventDefault(); amount.value = BL.pokerPrefs.typed(raiseTo(), bigBlind()); amount.blur(); }
    };
    amount.addEventListener("focus", onAmountFocus); amount.addEventListener("keydown", onAmountKey); amount.addEventListener("change", typed); amount.addEventListener("blur", typed);
    for (const host of tab ? [el, tab] : [el]) { host.addEventListener("click", onClick); host.addEventListener("input", onInput); }
    // On the visitor's turn Fold folds only when held, if they chose to hold it (`pokerHud.holdToFold`); waiting, its click still chooses Check/Fold ahead.
    const foldHold = foldB ? BL.pokerHud.holdToFold(foldB, () => actions.dataset.mode === "turn", () => act("fold", 0, version)) : null;
    // A press of the pointer anywhere in the seated panels gives the focus back to the page once it lets go (a button, the
    // slider, an emote, the rail's grips), so the table's keys (Space to peek, F, C, R…) work straight after, as they do
    // before any press: a focused button would take Space for itself, and the slider every key. Typing in the amount keeps
    // it, and the keyboard's own focus (Tab) is left alone.
    const unfocus = e => {
      const f = document.activeElement;
      if (!f || f === document.body || f === amount || !el.contains(f) || e.pointerType === "") return;
      f.blur();
    };
    el.addEventListener("pointerup", unfocus); el.addEventListener("pointercancel", unfocus);
    // A press on the visitor's own cards peeks while held (a drag that starts there peeks rather than looks); a press
    // anywhere else is left to the look, so looking round never acts.
    const hover = e => { const r = canvas.getBoundingClientRect(); hoverX = e.clientX - r.left; hoverY = e.clientY - r.top; };
    const unhover = () => { hoverX = hoverY = -1; };
    const down = e => {
      hover(e);
      if (!shown || pointer !== -1 || !cardsAt.on || e.button > 0) return;
      const r = canvas.getBoundingClientRect();
      if (!onCards(e.clientX - r.left, e.clientY - r.top)) return;
      pointer = e.pointerId; e.stopPropagation(); e.preventDefault();
      setPeek(true);
    };
    // A finger lifted points at nothing; a mouse goes on pointing where it is.
    const up = e => { if (e.pointerType !== "mouse") unhover(); if (e.pointerId !== pointer) return; pointer = -1; if (!peekLatched) setPeek(false); };
    canvas.addEventListener("pointerdown", down, true); canvas.addEventListener("pointermove", hover); canvas.addEventListener("pointerleave", unhover);
    window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
    const show = on => {
      if (shown === !!on) return;
      if (on) watch(null);
      shown = !!on; el.hidden = !shown && !watched;
      document.body.toggleAttribute("data-poker-seated-3d", shown);
      document.body.toggleAttribute("data-poker-seated-table", shown && view === "2d");
      showTools(shown && view !== "2d");
      seat(shown);
      if (!shown) { closeEmotes(); if (peekOn) setPeek(false); pointer = -1; mark.on = false; labelsWanted = false; boardAt.fill(-1); unhover(); showBoard(false); holding = false; peekB.disabled = true; drawBits = drawWinner = -1; announce(""); between(false, -1); }
    };
    // The board's cards in 2D in the middle of the screen, the same faces the dealer has turned up and an empty slot for
    // each still to come, built again only when they change and shown only while the pointer is on the board.
    const showBoard = on => {
      let key = 0;
      if (on) for (let k = 0; k < 5; k++) key = key * 54 + boardAt[k] + 2;
      if (key === boardKey) return;
      boardKey = key; boardEl.hidden = !key;
      boardEl.replaceChildren();
      if (!key) return;
      // All five slots, a card not yet dealt as an empty outline in its place.
      const names = [];
      for (let k = 0; k < 5; k++) {
        const n = document.createElement("span"); n.className = "poker-seated-card"; boardEl.appendChild(n);
        if (boardAt[k] < 0) { n.dataset.empty = ""; continue; }
        n.appendChild(BL.pokerCards.svg(boardAt[k])); names.push(BL.pokerCards.label(boardAt[k]));
      }
      boardEl.setAttribute("aria-label", "Board: " + names.join(", ") + (names.length < 5 ? ", " + (5 - names.length) + (names.length === 4 ? " card" : " cards") + " to come" : ""));
    };
    // Whether the pointer is over the board's cards on the felt this frame: inside the four corners of the cards lying
    // there, as the view projects them.
    const overBoard = project => {
      if (hoverX < 0 || tableAt < 0) return false;
      let first = -1, last = -1;
      for (let k = 0; k < 5; k++) if (boardAt[k] >= 0) { if (first < 0) first = k; last = k; }
      if (first < 0) return false;
      const M = BL.pokerModels, T = places[tableAt], slots = M.ZONES.slots, hw = M.CARD_W / 2 + BOARD_PAD, hd = M.CARD_L / 2 + BOARD_PAD;
      const x0 = T.x + Math.min(slots[first].x, slots[last].x) - hw, x1 = T.x + Math.max(slots[first].x, slots[last].x) + hw, z0 = T.z + slots[first].z - hd, z1 = z0 + 2 * hd;
      for (let i = 0; i < 4; i++) {
        const at = project(i === 0 || i === 3 ? x0 : x1, (T.y || 0) + M.FELT_Y, i < 2 ? z0 : z1);
        if (!at) return false;
        quadX[i] = at.x; quadY[i] = at.y;
      }
      let side = 0;
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) & 3, cross = (quadX[j] - quadX[i]) * (hoverY - quadY[i]) - (quadY[j] - quadY[i]) * (hoverX - quadX[i]);
        if (cross * side < 0) return false;
        if (cross) side = cross;
      }
      return true;
    };
    const setMode = mode => {
      view = mode;
      for (const b of viewBs) b.setAttribute("aria-pressed", String(b.dataset.seatedView === mode));
      el.dataset.view = mode;
      document.body.toggleAttribute("data-poker-seated-table", shown && mode === "2d");
      showTools(shown && mode !== "2d");
      hand.hidden = false;
    };
    // The visitor's own hand in the bottom left's inset, first person and third: its faces (only the snapshot's own,
    // never a peek's rule).
    // Which of the two have come down in front of the visitor this hand (bit k for card k, from the scene each frame,
    // `frame`'s `landed`): the inset shows a card only once it has landed, so the deal turns them up one at a time, and
    // keeps it once it has (the dealer gathering them in, or a fold, takes them off the felt, not out of the hand).
    // `landedHand` is the hand they were counted for.
    let handKey = "", landedBits = 0, landedHand = -1;
    const streamHand = [-1, -1];
    const paintGameplay = (ctx, width, height) => {
      BL.pokerCards.paintRow(ctx, width, height, boardAt);
      BL.pokerCards.paintRow(ctx, width, height, streamHand, 0);
    };
    const showHand = s => {
      const p = own >= 0 ? s.seats[own] : null, cards = p && p.inHand && p.cards.length === 2 && p.cards.every(Number.isInteger) ? p.cards : null;
      if (s.hand !== landedHand) { landedHand = s.hand; landedBits = 0; }
      const shown = p && p.inHand ? landedBits : 0;
      // What they hold, under the cards once both are down: the made hand on the board as it lies, before the flop a pair
      // or high card.
      const board = s.board.length >= 3 && s.board.every(Number.isInteger) ? s.board : null;
      const named = cards && shown === 3 ? (p.folded ? "Folded \u00b7 " : "") + (board ? BL.pokerRules.evaluate(cards.concat(board)).name : cards[0] % 13 === cards[1] % 13 ? "Pair" : "High card") : "";
      write(handName, "handName", named);
      // A folded hand greys out, its name with it, until the next hand's cards come.
      const folded = !!p && p.inHand && !!p.folded;
      if (hand.hasAttribute("data-folded") !== folded) { hand.toggleAttribute("data-folded", folded); handName.toggleAttribute("data-folded", folded); }
      // Two places while the visitor sits, empty until each card lands, so the deal fills them one at a time.
      const key = !p ? "" : (cards ? cards[0] + "," + cards[1] : "backs") + ":" + shown;
      if (key === handKey) return;
      handKey = key;
      streamHand.fill(-1);
      hand.replaceChildren();
      if (!key) return;
      // Left to right as they lie in front of the visitor: the first card on their left, the second on their right
      // (`pokerModels`' pair, the first at the seat's +x, its left), so the inset reads as a peek at them does.
      for (let i = 0; i < 2; i++) {
        const n = document.createElement("span"); n.className = "poker-seated-card";
        if (!(shown & (1 << i))) { n.dataset.empty = ""; n.setAttribute("aria-label", "No card yet"); n.setAttribute("role", "img"); hand.appendChild(n); continue; }
        const c = cards ? cards[i] : null;
        streamHand[i] = c;
        n.setAttribute("role", "img"); n.setAttribute("aria-label", BL.pokerCards.label(c)); n.appendChild(BL.pokerCards.svg(c)); hand.appendChild(n);
      }
    };
    const labelFonts = () => {
      if (nameFont) return;
      const mono = getComputedStyle(document.documentElement).getPropertyValue("--mono").trim() || "ui-monospace, monospace";
      nameFont = `bold 11px ${mono}`; infoFont = `10px ${mono}`; markFont = `bold 26px ${mono}`;
      lineFlat = `800 112px ${mono}`;
      // Each seat's spot: from its cards' centre along its facing line in to where it meets the oval at LINE_MID.
      const Z = BL.pokerModels.ZONES, A = Z.line.a * LINE_MID, B = Z.line.b * LINE_MID;
      for (let j = 0; j < 9; j++) {
        const q = Z.seats[j].cards, fx = Math.sin(q.yaw), fz = Math.cos(q.yaw);
        const qa = (fx / A) ** 2 + (fz / B) ** 2, qb = 2 * (q.x * fx / (A * A) + q.z * fz / (B * B)), qc = (q.x / A) ** 2 + (q.z / B) ** 2 - 1;
        const t = (-qb - Math.sqrt(Math.max(0, qb * qb - 4 * qa * qc))) / (2 * qa);
        lineCX[j] = q.x + fx * t; lineCZ[j] = q.z + fz * t; lineFX[j] = fx; lineFZ[j] = fz;
      }
      measure = document.createElement("canvas").getContext("2d");
    };
    // The host's counter at a hosted table, as the carry's: the count asked for, up to the chairs people leave free.
    const hostCounter = (seats, count) => {
      let chairs = 0, sat = 0;
      for (const p of seats) { if (!p || p.bot) chairs++; if (p && p.bot) sat++; }
      const full = count >= Math.min(chairs, BL.pokerCarry.NPC_MAX);
      return { count, add: !full, remove: count > 0, addWhy: full ? "No open seat" : "", removeWhy: count ? "" : "No bots at this table", note: count !== sat ? "From the next hand" : "" };
    };
    // A change at the table: `s` is its snapshot as the visitor may see it, `seat` their own seat (-1 watching),
    // `index` the table, `opts` { autoDeal, sittingOut, live, labels }.
    // The table watched from the floor as it stands, `open` whether it has a free chair; null stops watching.
    const watch = (s, index, open) => {
      const on = !!s;
      if (on !== watched) {
        watched = on; el.hidden = !on && !shown; el.toggleAttribute("data-watch", on);
        // (the player list, perhaps folded at the visitor's own table, is all there is here)
        railEl.toggleAttribute("data-closed", !on && !railOpen); showRing(-1); drawBits = drawWinner = -1;
        if (on) { actions.hidden = true; foldWatch(matchMedia("(pointer: coarse)").matches); }
      }
      if (!on) return;
      if (index !== tableAt) railHand = -1;
      snap = s; own = -1; tableAt = index;
      const b = s.blinds || [BL.pokerRules.SMALL, BL.pokerRules.BIG];
      write(watchFold.children[0], "watchName", BL.pokerTableHud.tables[index][0]);
      write(watchFold.children[1], "watchNote", "Watching \u00b7 blinds " + chips(b[0]) + "/" + chips(b[1]));
      write(watchSit, "watchSit", open ? "Sit down" : "No open seats"); watchSit.disabled = !open;
      rail(s, -1);
    };
    const update = (s, seat, index, opts) => {
      if (seat !== own || index !== tableAt) landedHand = -1;
      if (index !== tableAt) railHand = -1;
      snap = s; own = seat; version = s.version; tableAt = index;
      // (while the dealer still deals, a game's draw for the button included, the turn waits for the cards: a move may be
      // chosen ahead, as while another acts, and is taken once they are down)
      const me = seat >= 0 ? s.seats[seat] : null, l = s.legal, mine = !!me && s.turn === seat && !!l && !opts.dealing;
      write(table, "table", BL.pokerTableHud.tables[index][0]);
      event = opts.tourney && opts.now ? opts.tourney : null; eventNow = opts.now; eventShown = -2;
      tourneyEl.hidden = !event; if (event) tourneyLine();
      const buys = opts.buys !== false;
      write(street, "street", STREET[s.phase] || s.phase);
      const b = s.blinds || [BL.pokerRules.SMALL, BL.pokerRules.BIG];
      write(blinds, "blinds", "Blinds " + chips(b[0]) + " / " + chips(b[1]));
      const acting = s.turn >= 0 ? s.seats[s.turn] : null;
      const alone = !opts.live && !!me && s.seats.every(p => !p || p === me);
      // Sat down at a hosted table before the server has given the visitor the chair (`opts.claim`): its link coming up,
      // then the seat asked for.
      // (another seat's turn names that player beside the clock, in its violet, as the ring round their face shows it)
      turnText = opts.claim === "connect" ? "Connecting to the table\u2026" : opts.claim === "seat" ? "Taking your seat\u2026" : mine ? "Your turn" : acting ? acting.name || "Seat " + (s.turn + 1) : alone ? "Add a bot or wait for players" : s.result ? "Hand complete" : "Waiting for the deal";
      write(turn, "turn", dealingIn >= 0 ? dealWord : turnText); turn.title = turn.textContent;
      write(stack, "stack", me ? money(me.stack) : "—");
      write(pot, "pot", money(s.pot));
      write(call, "call", mine && l.call ? money(Math.min(l.call, me.stack)) : "—");
      // Who took the pot is the winner card's to say, not a line here.
      write(result, "result", "");
      // (no result yet: the card only shows before a first hand to deal it, so it says the table is ready)
      showB.hidden = !canShow(s, seat);
      if (s.result) resultLines(s, seat); else { titleText = "Ready to deal"; subText = ""; showCards(null, null, null); }
      betweenIn = -2;
      showHand(s);
      rail(s, seat);
      // Still to act in a hand under way but not on turn, the choices stay up as the move to make in turn: Check/Fold
      // (a fold once a bet is owed), a check or a call of the bet as it stands, or a raise to the amount chosen. The
      // scene takes it the moment the turn comes and drops it if the bet or the street changes first.
      waiting = !mine && !!me && me.inHand && !me.folded && me.stack > 0 && s.turn >= 0 && !s.result && (me.state || "playing") === "playing" && !opts.held;
      // Between hands, or out of this one, the panel stays where it is with every choice in it disabled (`idle`), so
      // nothing over the view moves from hand to hand.
      idle = !mine && !waiting;
      if (actions.hidden) actions.hidden = false;
      actions.dataset.mode = mine ? "turn" : waiting ? "wait" : "idle";
      queued = waiting ? opts.pre || "" : ""; queuedAmount = queued === "raise" ? opts.preAmount : 0;
      foldB.setAttribute("aria-pressed", String(queued === "checkFold")); callB.setAttribute("aria-pressed", String(queued === "check" || queued === "callAny")); raiseB.setAttribute("aria-pressed", String(queued === "raise"));
      if (mine || waiting) {
        owed = mine ? l.call : Math.min(Math.max(0, s.currentBet - me.roundBet), me.stack);
        step = mine ? l.step || 1 : BL.pokerRules.unitOf(s.blinds ? s.blinds[0] : BL.pokerRules.SMALL);
        // (waiting, the least raise as the rules will reckon it, on the table's step: a bet to meet off it, from an odd
        // all in, would otherwise queue a raise the rules refuse when the turn comes)
        hi = mine ? l.max : me.roundBet + me.stack; lo = mine ? Math.min(l.min, l.max) : Math.min(Math.ceil((s.currentBet ? 2 * s.currentBet : s.blinds ? s.blinds[1] : BL.pokerRules.BIG) / step) * step, hi);
        // (a break allowed after the slash, for a narrow button)
        write(foldB, "fold", (waiting && !owed ? "Check/\u200bFold" : "Fold") + " (F)");
        write(callB, "callB", (owed ? "Call " + money(Math.min(owed, me.stack)) : "Check") + " (C)");
        raiseB.disabled = mine ? !l.canRaise : hi <= s.currentBet;
        slider.disabled = amount.disabled = raiseB.disabled; for (const b of sizeBs) b.disabled = raiseB.disabled;
        slider.min = String(lo); slider.max = String(hi); slider.step = "1";
        // Each new bet to meet starts the amount at its least (the slider's own middle otherwise stands in for a choice).
        const facing = s.hand + ":" + s.phase + ":" + s.currentBet;
        if (facing !== sizedFor) { sizedFor = facing; slider.value = String(lo); }
        if (queued === "raise") slider.value = String(queuedAmount);
        if (!(Number(slider.value) >= lo && Number(slider.value) <= hi)) slider.value = String(lo);
        setAmount(Number(slider.value));
      } else {
        lo = 0; hi = -1; owed = 0;
        write(foldB, "fold", "Fold (F)"); write(callB, "callB", "Check (C)"); write(raiseB, "raise", "Raise (R)");
        raiseB.disabled = slider.disabled = amount.disabled = true; for (const b of sizeBs) b.disabled = true;
      }
      foldB.disabled = callB.disabled = idle;
      autoDeal = !!opts.autoDeal; practice = !opts.live;
      // How a new seat joins the next hand (post or wait for the big blind), or the way back from sitting out: the
      // seat's own state from the rules (#959 part 10).
      // Out of chips between hands: the free refill, which the next hand waits for.
      const state = me ? me.state || "playing" : "playing", planning = state === "waiting" || state === "postBB" || state === "waitBB";
      // (at a practice table, which deals on without them, any time they are not in the hand: the refill waits for the deal)
      const looking = !!me && !!opts.looking;
      if (!me) setAsking(false);
      broke = !!me && !looking && me.stack === 0 && (!!s.result || s.phase === "waiting" || !opts.live && !me.inHand);
      // The seat's row stays at the panel's foot while seated, its note's line kept even when empty, so nothing over it
      // moves: Sit out while playing, Sit while sitting out, Post or Wait for the big blind as the seat joins, and
      // the refill when out of chips.
      plan.hidden = !me; releaseAt = 0;
      if (me) {
        // Sitting out: the blinds it has missed (the rules' `owe`, posted on coming back) and, at a live table, the wish
        // for the next deal and the time left before the seat is let go (`releaseAt`, counted down in `frame`).
        const owe = me.owe || 0, owed = owe === 3 ? "BB + SB" : owe & 2 ? "BB" : owe ? "SB" : "";
        outNote = looking ? opts.choosing ? opts.hosted ? "The host is choosing the rules" : "Waiting for a host" : "Watching" : state === "sittingOut" ? opts.sitWish === 2 ? "Back next hand" : "Sitting out" + (owed ? " · missed " + owed : "") : "";
        releaseAt = state === "sittingOut" && opts.sitWish !== 2 && opts.releaseAt > 0 && opts.now ? opts.releaseAt : 0; releaseNow = opts.now; releaseShown = -1;
        planText = (broke && !buys ? event ? "Out of chips · you can stay and watch" : "Out of chips · one buy-in each at this table" : broke ? me.rack ? "Out of chips: refill from your rack" : opts.live ? "Out of chips" : "Out of chips: refill free" : looking ? outNote : state === "sittingOut" ? outNote : state === "waiting" ? "Joining after this hand" : state === "postBB" ? owe ? "Posting missed " + owed + " next hand" : "Posting BB next hand" : planning ? "Waiting for the BB" : "");
        write(planNote, "plan", planText || peekHint());
        postB.hidden = waitB.hidden = !planning || broke || !!owe; backB.hidden = state !== "sittingOut" || broke || looking; refillB.hidden = !broke || !buys;
        // Top up (not shown while Auto top up does it) keeps its place through the hand, pressed between hands with fewer chips than the table's starting stack.
        topB.hidden = broke || looking || !!opts.autoTopUp || !!event || !buys; topB.disabled = !opts.topTo || !!opts.buying || !!opts.held;
        topB.title = opts.topTo ? "Top up to " + chips(opts.topTo) : "Between hands, when you're below the table's starting stack";
        // Pressed mid-hand at a live table, Sit is a wish for the next deal; pressed again it is taken back, so it says so.
        backB.setAttribute("aria-pressed", "false");
        // (one line, as Sit out's, so the row keeps its height: what is owed is said in the note over it)
        write(backB, "backB", opts.sitWish === 2 ? "Stay out" : "Deal me in");
        // As the 2D panel's: a refill takes the visitor's own racked chips first, free ones only past them.
        // Out of chips, the refill takes the moves' row (Fold, Check and Raise put away until it is done).
        for (const b of [foldB, callB, raiseB]) if (b.hidden !== (broke || looking)) b.hidden = broke || looking;
        // (with fewer than two playing the next hand starts the game again and nobody posts: one way in)
        let playing = 0; for (const p of s.seats) if (p && p.stack > 0 && p.state === "playing") playing++;
        enterPost.hidden = !looking; enterWait.hidden = !looking || playing < 2; enterPost.toggleAttribute("data-alone", playing < 2 || !!event);
        // Asked how many of their chips to sit down with: up to the table's starting stack, free ones only up to a buy-in.
        // (the first host is asked for the table's rules instead, and their chips come with those; in a private room
        // everyone else is asked once they are chosen)
        const purse = opts.purse, choosing = looking && !opts.hostChooses && !opts.choosing;
        if (!choosing) enterPost.hidden = enterWait.hidden = true;
        setAsking(choosing);
        if (choosing) {
          // (a tournament has the one buy-in, paid whole)
          const range = event ? [opts.stack, opts.stack] : BL.pokerRules.buyRange(opts.stack, b[1]), short = !!event && purse >= 0 && purse < opts.stack;
          noPost = playing < 2 || !!event; pulling = !!opts.buying; step = 50; hi = Math.min(range[1], Math.max(0, purse)); lo = Math.min(range[0], hi);
          const off = hi <= 0 || pulling || !!event;
          slider.disabled = amount.disabled = off; for (const b of sizeBs) b.disabled = off;
          enterPost.disabled = enterWait.disabled = purse < 0 || pulling || short;
          if (event) enterWait.hidden = true;
          slider.min = String(lo); slider.max = String(hi); slider.step = "1";
          const facing = "sit:" + index + ":" + hi;
          if (facing !== sizedFor) { sizedFor = facing; slider.value = String(hi); }
          write(askNote, "askNote", opts.room ? "The room’s own chips, apart from your casino balance." : purse < 0 ? "Counting your chips\u2026" : short ? "The buy-in is " + chips(opts.stack) + ". You have " + chips(purse) + " chips." : !purse ? "Your chips are still at another table. Try again in a moment." : "You have " + chips(purse) + (opts.free ? " (" + chips(opts.free) + " free)" : ""));
          if (hi > 0) setAmount(Number(slider.value)); else enterLabels();
        }
        refillB.disabled = !!opts.refillNext || !!opts.buying;
        if (broke) write(refillB, "refill", opts.refillNext ? "Refilling next hand" : opts.purse > 0 ? "Get " + chips(Math.min(opts.stack, opts.purse)) + " chips" + (opts.free >= opts.purse ? " (free)" : "") : me.rack ? "Refill to " + chips(BL.pokerRules.BUY_IN) + " · your rack" : "Refill chips (free)");
        postB.setAttribute("aria-pressed", String(me.plan === "post")); waitB.setAttribute("aria-pressed", String(me.plan === "wait"));
      }
      // In a hand, Sit out next hand: pressed, it stays lit until the deal it sits the visitor out of (pressed again, it
      // is dropped).
      // Back and waiting to post missed blinds, not yet dealt in (mid-hand at a practice table, or between hands, through
      // the shuffle, at either): Sit out takes it back (the rules' `sitOut`, at once, the blinds still owed) until the
      // next deal posts them.
      const unback = !!me && state === "postBB" && !!me.owe && !me.inHand;
      sitB.setAttribute("aria-pressed", String(!!me && (!!me.sitNext || opts.sitWish === 1))); sitB.hidden = !me || planning && !unback || broke || state === "sittingOut" || !!event;
      write(sitB, "sitB", unback ? "Stay out" : "Sit out");
      if (botsEl) {
        // (a hosted table's host changes its count at any time, hand or no hand: it holds from the next hand)
        botsEl.hidden = !!opts.live && !opts.setup;
        const between = s.phase === "waiting" || s.phase === "showdown", b = opts.setup ? hostCounter(s.seats, opts.setup.bots) : BL.pokerCarry.botCounter(s.seats, !between);
        write(botsCount, "botsCount", String(b.count)); write(botsNote, "botsNote", b.note);
        botAddB.disabled = !b.add || !!opts.held; botRemoveB.disabled = !b.remove || !!opts.held;
        botAddB.title = b.addWhy; botRemoveB.title = b.removeWhy;
      }
      // Labels: every seated player but the visitor, at the table being shown.
      labelsWanted = !!opts.labels;
      labelFonts();
      for (let j = 0; j < 9; j++) {
        const p = s.seats[j];
        labelOn[j] = p && j !== seat ? 1 : 0;
        if (!labelOn[j]) continue;
        labelName[j] = p.name || "Seat " + (j + 1);
        labelInfo[j] = money(p.stack) + (p.roundBet ? " · bet " + money(p.roundBet) : "") + (p.lastAction ? " · " + p.lastAction : p.folded ? " · Fold" : "");
        measure.font = nameFont; const a = measure.measureText(labelName[j]).width;
        measure.font = infoFont; const b = measure.measureText(labelInfo[j]).width;
        labelW[j] = Math.ceil(Math.max(a, b)) + 12;
      }
    };
    // Each frame: the turn marker's place over the acting head and its seconds left, the corners of the visitor's cards
    // on screen (`quad`, null when they hold none or are off screen; copied, so the caller keeps its array), whether
    // they hold any (`held`; a peek under way lets go the moment they do not), and which have landed in front of them
    // (`landed`, bit k for card k), which turns the inset's cards up as they come down.
    // The turn clock over the visitor's own numbers whenever a seat acts, the visitor's included: a bar draining over
    // the turn (`fraction`, 1 to 0; the time bank's in blue once the action clock is out) and the seconds left, green to
    // yellow to red on the visitor's own turn and violet on another seat's, its seconds pulsing red on their own turn's
    // last five; written only when its step, stage or number changes.
    let clockStep = -2, clockStage = "", clockShown = -2;
    // A live seat sitting out: when the host lets it go (s on the server's clock, `releaseNow`), its note counted down
    // each second in `frame`.
    let releaseAt = 0, releaseNow = null, releaseShown = -1, outNote = "";
    // The note's own line (`planText`), and until the visitor has looked at the cards in front of them, how to.
    let planText = "", hintOn = false;
    const coarse = window.matchMedia("(pointer: coarse)");
    // A small phone, the seat's menus over much of the table, where a press on the cards is hard to make: the rail shows
    // the visitor their cards as they land, as the Table view does, with no peek (others see none from their chair).
    const small = window.matchMedia("(max-width: 560px), (max-height: 500px)");
    // There the players list is a few rows high, so it scrolls the visitor's own row into sight as their cards turn up.
    const ownInView = () => {
      const li = own >= 0 ? railRows[own].li : null, list = li && li.parentElement;
      if (!list || li.hidden) return;
      const a = li.getBoundingClientRect(), b = list.getBoundingClientRect();
      if (a.bottom > b.bottom) list.scrollTop += a.bottom - b.bottom; else if (a.top < b.top) list.scrollTop -= b.top - a.top;
    };
    const peekHint = () => hintOn ? coarse.matches ? "Press and hold your cards to see them" : "Press Space to see your cards" : "";
    // The acting seat's clock in the rail too: a thin ring draining round their face with the seconds over it, in the
    // bar's colours (the visitor's own turn included), written only when its step, stage or number changes.
    let ringAt = -1, ringStep = -2, ringStage = "", ringShown = -2;
    const showRing = (j, seconds, stage, step) => {
      if (j !== ringAt) {
        if (ringAt >= 0) { railRows[ringAt].pfp.removeAttribute("data-stage"); railRows[ringAt].num.textContent = ""; }
        ringAt = j; ringStep = ringShown = -2; ringStage = "";
      }
      if (j < 0) return;
      const row = railRows[j];
      if (stage !== ringStage) { ringStage = stage; row.pfp.dataset.stage = stage; }
      if (step !== ringStep) { ringStep = step; row.ring.style.strokeDashoffset = String(100 - step); }
      if (seconds !== ringShown) { ringShown = seconds; row.num.textContent = String(Math.min(99, seconds)); }
    };
    const showClock = (seconds, bank, fraction) => {
      const on = seconds >= 0, mine = on && !!snap && own >= 0 && snap.turn === own;
      if (!on || !snap || snap.turn < 0) showRing(-1);
      else showRing(snap.turn, seconds, (bank ? "bank" : fraction > 0.5 ? "green" : fraction > 0.25 ? "yellow" : "red") + (mine ? " mine" : ""), Math.round(Math.max(0, Math.min(1, fraction)) * 100));
      if (dealingIn >= 0) return;
      if (clockEl.hasAttribute("data-off") === on) clockEl.toggleAttribute("data-off", !on);
      if (!on) { clockStep = -2; return; }
      const step = Math.round(Math.max(0, Math.min(1, fraction)) * 100);
      const stage = (bank ? "bank" : fraction > 0.5 ? "green" : fraction > 0.25 ? "yellow" : "red") + (mine ? " mine" : "");
      if (step !== clockStep) { clockStep = step; clockBar.style.transform = "scaleX(" + step / 100 + ")"; }
      if (stage !== clockStage) { clockStage = stage; clockEl.dataset.stage = stage; }
      if (seconds !== clockShown) { clockShown = seconds; clockNum.textContent = SECONDS[Math.min(99, seconds)]; }
    };
    const frame = (on, x, y, z, seconds, bank, quad, held, landed, fraction = 1) => {
      if (snap && (landed & ~landedBits) && snap.hand === landedHand) { landedBits |= landed; showHand(snap); }
      // A peek turns up, in the rail, each card lying in front of the visitor as they look, for the rest of the hand; so does
      // the Table view, which shows them their cards as they land (and the rail keeps them up back in first person), and a
      // small phone (`small`).
      const open = view === "2d" || small.matches;
      if (snap && (peekOn || open) && held && landed) { railFresh(); if (landed & ~railSeen) { railSeen |= landed; rail(snap, own); if (small.matches) ownInView(); } }
      // (the how-to-look note, while a card lies in front of the visitor unseen and the note has nothing else to say; not
      // in the Table view or on a small phone, where the cards show anyway)
      const hint = !!snap && held && !!(landed & ~railSeen) && !peekOn && !open;
      if (hint !== hintOn) { hintOn = hint; if (!planText && !releaseAt) write(planNote, "plan", peekHint()); }
      mark.on = on; mark.x = x; mark.y = y; mark.z = z; mark.seconds = seconds; mark.bank = bank; mark.fraction = fraction;
      if (!watched) showClock(on ? seconds : -1, bank, fraction);
      if (event) tourneyLine();
      if (releaseAt > 0 && !broke) {
        const left = Math.max(0, Math.ceil(releaseAt - releaseNow()));
        if (left !== releaseShown) { releaseShown = left; write(planNote, "plan", outNote + " · seat kept " + ((left / 60) | 0) + ":" + String(left % 60).padStart(2, "0")); }
      }
      cardsAt.on = !!quad; if (quad) cardsAt.quad.set(quad);
      if (holding !== !!held) { holding = !!held; peekB.disabled = !holding; if (!holding && peekOn) setPeek(false); else if (holding && spaceHeld && !peekOn) setPeek(true); }
    };
    // Board card k as it lies on the felt this frame: its card face up, or -1 while it is not there or not turned.
    const setBoard = (k, card) => {
      boardAt[k] = card;
      const fresh = railFresh();
      if (card >= 0 && railBoard[k] !== card) { railBoard[k] = card; if (snap) rail(snap, own); }
      else if (fresh && snap) rail(snap, own);
    };
    // The overlay: per-seat labels at chest height (off the felt, under the faces) and the countdown over the marker.
    // The view's projection is at hand here, so the board's 2D strip follows the pointer from here too.
    const draw = (c, project) => {
      if (view === "2d") return;
      if (shown) showBoard(overBoard(project));
      if (!mark.on && !(labelsWanted && shown)) return;
      labelFonts();
      c.save();
      c.textAlign = "left"; c.textBaseline = "alphabetic"; c.lineJoin = "round";
      if (labelsWanted && shown && tableAt >= 0) {
        const T = places[tableAt], seats = BL.pokerModels.SEATS;
        for (let j = 0; j < 9; j++) {
          if (!labelOn[j]) continue;
          const at = project(T.x + seats[j].x, (T.y || 0) + LABEL_Y, T.z + seats[j].z);
          if (!at) continue;
          const w = labelW[j], x = Math.round(at.x - w / 2), y = Math.round(at.y);
          c.fillStyle = j === (snap ? snap.turn : -1) ? "rgba(70,52,16,0.86)" : "rgba(20,40,32,0.78)";
          c.fillRect(x, y, w, 30);
          c.fillStyle = "#f4dda2"; c.font = nameFont; c.fillText(labelName[j], x + 6, y + 12);
          c.fillStyle = "#e9efe3"; c.font = infoFont; c.fillText(labelInfo[j], x + 6, y + 25);
        }
      }
      if (mark.on && mark.seconds >= 0) {
        const at = project(mark.x, mark.y + MARK_TEXT, mark.z);
        if (at) {
          c.font = markFont;
          c.textAlign = "center"; c.lineWidth = 3;
          const n = DIGITS[Math.min(99, mark.seconds)];
          c.strokeStyle = "#142820"; c.strokeText(n, at.x, at.y);
          c.fillStyle = CLOCK_COLOURS[stageOf(!!snap && own >= 0 && snap.turn === own, mark.bank, mark.fraction)]; c.fillText(n, at.x, at.y);
        }
      }
      c.restore();
    };
    // The gold line's timer, each frame from the scene: where its disc lies (`timer`: the centre on the felt and `yaw`,
    // which turns the picture's top toward the table's middle, its seconds upright for the acting seat), its picture
    // painted afresh when the seconds, the colour or the drain (to a 240th of the ring) have moved. Off (`on` false)
    // in the Table view and with no clock running. The ring drains clockwise from the side toward the table's middle.
    const paintTimer = () => {
      const on = view !== "2d" && shown && mark.on && mark.seconds >= 0 && !!snap && snap.turn >= 0 && tableAt >= 0;
      timer.on = on;
      if (!on) return timer;
      labelFonts();
      const M = BL.pokerModels, T = places[tableAt], j = snap.turn, nx = lineFX[j], nz = lineFZ[j];
      timer.x = T.x + lineCX[j]; timer.z = T.z + lineCZ[j]; timer.y = (T.y || 0) + M.FELT_Y + 0.006; timer.yaw = Math.atan2(-nx, -nz);
      const mine = own >= 0 && snap.turn === own, f = Math.max(0, Math.min(1, mark.fraction)), stage = stageOf(mine, mark.bank, f);
      const seconds = Math.min(99, mark.seconds), steps = Math.round(f * 240);
      // (a number, not a string: built every frame a clock runs, it allocates nothing)
      const key = (seconds * 8 + STAGE_INDEX[stage]) * 256 + steps;
      if (key === timerKey) return timer;
      timerKey = key; timer.version++;
      const c = timerCtx, h = TIMER_PX / 2, width = TIMER_PX * 0.065, r = h - width / 2 - 1;
      c.clearRect(0, 0, TIMER_PX, TIMER_PX);
      c.beginPath(); c.arc(h, h, r, 0, 2 * Math.PI);
      c.fillStyle = "rgba(10,22,17,0.82)"; c.fill();
      c.lineWidth = width; c.strokeStyle = "rgba(255,255,255,0.14)"; c.stroke();
      if (steps > 0) {
        c.beginPath(); c.arc(h, h, r, -Math.PI / 2, -Math.PI / 2 + steps / 240 * 2 * Math.PI);
        c.lineCap = "round"; c.strokeStyle = CLOCK_COLOURS[stage]; c.stroke();
      }
      // (the seconds as the overlay set them: 112 of the disc's 200 millimetres high, a little under its middle)
      const k = TIMER_PX / (2 * LINE_DISC * 1000);
      c.save(); c.translate(h, h); c.scale(k, k);
      c.font = lineFlat; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillStyle = mark.bank ? "#8cdcf9" : !mine ? "#cdb6ff" : mark.seconds <= 5 ? "#ff8a6a" : "#f4dda2";
      c.fillText(DIGITS[seconds], 0, 6);
      c.restore();
      return timer;
    };
    const leftShift = e => e.key === "Shift" && e.code !== "ShiftRight" && e.location !== 2;
    // Keys while seated in 3D; looking round (the arrows) is the scene's and never acts. Answers whether it took the key.
    const key = e => {
      if (!shown || e.metaKey || e.ctrlKey || e.altKey) return false;
      const k = e.key.toLowerCase();
      // Space held before a card has landed waits for it (`spaceHeld`): the peek starts as the first card lands.
      if (k === " ") { spaceHeld = true; if (!e.repeat) setPeek(true); return true; }
      // (− and + held keep stepping the amount, a step a repeat; every other key acts once a press)
      if (e.repeat && !("-_=+".includes(k) && !actions.hidden && !idle)) return false;
      // Left Shift held shuffles (the scene's). Never the right one: held, it turns R into the page's reset (director.js).
      if (leftShift(e)) { shiftHeld = true; return true; }
      if (k === "p") { setPeek(!peekOn, true); return true; }
      if (k === "t") { setView("2d"); return true; }
      if (k === "a" && practice) { act("auto", !autoDeal); return true; }
      if (k === "o") { act("sitout", 0, version); return true; }
      if (k === "d" && betweenDeal && !dealHeld) { act("start"); return true; }
      if (k === "s" && !showB.hidden) { act("show", 0, version); return true; }
      if (actions.hidden || idle) return false;
      // (on the turn F is held to fold, as the button is)
      if (k === "f") { if (waiting) queue("fold"); else if (foldHold && BL.pokerPrefs.state.holdFold) foldHold.press(); else act("fold", 0, version); return true; }
      if (k === "c") { if (waiting) queue("call"); else act("call", 0, version); return true; }
      if (k === "r" && !raiseB.disabled) { if (waiting) queue("raise"); else act("raise", raiseTo(), version); return true; }
      // − and + lower and raise the amount by the table's least bet, the big blind (on the turn's range and step).
      const nudge = k === "-" || k === "_" ? -1 : k === "=" || k === "+" ? 1 : 0;
      if (nudge && !raiseB.disabled) { setAmount(raiseTo() + nudge * bigBlind()); requeue(); return true; }
      const preset = k === "1" ? "min" : k === "2" ? "half" : k === "3" ? "pot" : k === "4" ? "all" : "";
      if (preset && !raiseB.disabled) { setAmount(sizeNow(preset)); requeue(); return true; }
      return false;
    };
    const keyUp = e => { if (foldHold && e.key.toLowerCase() === "f") foldHold.release(); if (leftShift(e)) shiftHeld = false; if (e.key === " ") spaceHeld = false; if (shown && e.key === " " && peekOn && !peekLatched) setPeek(false); };
    window.addEventListener("keyup", keyUp, true);
    // (a key let go while the page has no focus is never heard: the hold ends with the focus)
    const holdsLost = () => { spaceHeld = shiftHeld = false; if (foldHold) foldHold.release(); };
    window.addEventListener("blur", holdsLost);
    const dispose = () => {
      if (actionsSize) actionsSize.disconnect();
      if (railSize) railSize.disconnect();
      if (windowSize) windowSize.disconnect();
      cancelAnimationFrame(keepFrame); keepFrame = 0;
      window.removeEventListener("resize", keepSoon);
      el.removeEventListener("pointerdown", moveDown); el.removeEventListener("pointermove", moveOn);
      el.removeEventListener("pointerup", moveUp); el.removeEventListener("pointercancel", moveUp);
      moving = edging = null; delete el.dataset.moving;
      el.style.removeProperty("--poker-move-x"); el.style.removeProperty("--poker-move-y");
      for (const n of edges) n.remove();
      if (marks) marks.dispose();
      for (const row of railRows) if (row.popping) { row.popping.cancel(); row.popping = null; }
      watch(null); show(false);
      for (const host of tab ? [el, tab] : [el]) { host.removeEventListener("click", onClick); host.removeEventListener("input", onInput); }
      if (foldHold) foldHold.dispose();
      el.removeEventListener("pointerup", unfocus); el.removeEventListener("pointercancel", unfocus);
      amount.removeEventListener("focus", onAmountFocus); amount.removeEventListener("keydown", onAmountKey); amount.removeEventListener("change", typed); amount.removeEventListener("blur", typed);
      canvas.removeEventListener("pointerdown", down, true); canvas.removeEventListener("pointermove", hover); canvas.removeEventListener("pointerleave", unhover);
      window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("pointerdown", notePress, true); window.removeEventListener("keyup", keyUp, true); window.removeEventListener("blur", holdsLost);
      for (const [type, fn] of POT_EVENTS) betweenCards.removeEventListener(type, fn);
      potEls = []; potFives = []; boardEls = [];
      emotes.replaceChildren(); hand.replaceChildren(); handKey = ""; boardEl.replaceChildren(); boardKey = 0; betweenCards.replaceChildren(); cardsKey = "";
      for (const k in lines) delete lines[k];
      showRing(-1); snap = null; botsEl.remove(); railEl.remove(); boardBox.remove(); watchHead.remove(); watchSit.remove(); grip.remove(); wgrip.remove(); drawCardEl.remove();
      if (ownPanel) ownPanel.removeAttribute("data-rail");
      widthHost.removeAttribute("data-wide"); widthHost.style.removeProperty("--poker-rail-k");
    };
    return { show, watch, clock: showClock, setMode, update, frame, setBoard, setListening, setLanded, setFaced, setDraw, between, announce, dealing, draw, paintGameplay, paintTimer, key, setPeek, setShuffle, closeEmotes, pop, dispose,
      // The player list's size, set with `k` (1 to 1.5).
      size: k => { if (k) widen(k); return railK; },
      get shown() { return shown; }, get view() { return view; }, get peeking() { return peekOn; }, get shiftHeld() { return shiftHeld; } };
  };
  // The Controls dialog's rows while seated in 3D (`H` is BL.controlsHelp).
  const help = (H, touch) => touch ? [
    H.row([], "Look round the table", "Drag"), H.row([], "Peek at your cards", "Press and hold your cards, or Peek"), H.row([], "See the board's cards up close", "Press and hold the board"),
    H.row([], "Fold, check or call, bet or raise", "Buttons on your turn"), H.row([], "3D first person or the 2D table", "View buttons"),
    H.row([], "Shuffle your chips, any time you are seated", "The chip first in the emotes (Emote)"), H.row([], "Stand up", "Stand up")
  ] : [
    H.row(["f"], BL.pokerPrefs.state.holdFold ? "Fold (hold on your turn)" : "Fold"), H.row(["c"], "Check or call"), H.row(["r"], "Bet or raise to the amount chosen"),
    H.row(["1", "2", "3", "4"], "Bet size: min, half pot, pot, all in"), H.row(["-", "="], "Lower or raise the amount by the big blind"), H.row([" "], "Hold to peek at your cards"), H.row(["p"], "Peek on or off"),
    H.row(["arrowleft", "arrowright", "arrowup", "arrowdown"], "Look round the table"), H.row([], "Look round the table", "Drag"), H.row([], "See the board's cards up close", "Point at the board"),
    H.row([], "Shuffle your chips, any time you are seated", "Hold Left Shift, right-click, or the chip first in the emotes (Emote)"), H.row(["t"], "Open the table panel"), H.row(["a"], "Auto deal on or off"), H.row(["d"], "Deal the next hand (auto deal off)"), H.row(["s"], "Show your cards after a hand won by folds"), H.row(["o"], "Sit out on or off"),
    H.row(["escape"], "Stand up")
  ];
  BL.pokerSeated = Object.freeze({ CLOCK_COLOURS, TIMER_SIZE: 0.2, clockStage: stageOf, VIEWS, VIEW_KEY, savedView, saveView, voiceMarks, faceCards, create, help });
})();
