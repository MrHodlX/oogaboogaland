// Walking up to the waterfront row, watching a dealer and playing from an Ooga's chair.
(() => {
  "use strict";
  const BL = window.BL, R = BL.blackjackRules, F = BL.blackjackFloor;
  const nearChair = (places, x, z, reach, feet = 0) => {
    let found = -1, best = reach * reach;
    for (let i = 0; i < places.length; i++) {
      const t = places[i];
      if (Math.abs(feet-(t.y || 0)) > 1 || Math.abs(x-t.x) > 3+reach || Math.abs(z-t.z) > 4+reach) continue;
      for (let j = 0; j < F.hallSeats.length; j++) {
        const p = F.hallSeats[j], d = (x-t.x-p.x)**2 + (z-t.z-p.z)**2;
        if (d <= best) { best = d; found = i * R.SEATS + j; }
      }
    }
    return found;
  };
  const create = ({ ghostOf, takeInvite, dealerStep, tableAudio, models, places = BL.pokerModels.BLACKJACK, avatar, pilot, hud, camera, allowed, saved, save, sound, balanceChanged, cashReturned, won, calm, seatTab = () => {} }) => {
    const PM = BL.pokerModels, rules = places.map(p => R.create(!!p.y));
    const views = [], summaries = [], lobby = [], masks = new Uint8Array(places.length), revisions = new Int32Array(places.length).fill(-1);
    const panel = document.getElementById("blackjack-panel"), prompt = document.getElementById("blackjack-approach"), list = document.getElementById("blackjack-list");
    const rulesDialog = document.getElementById("blackjack-rules"), seatOptions = document.getElementById("blackjack-options"), leaveDialog = document.getElementById("blackjack-leave");
    const status = panel.querySelector("[data-bj-status]"), note = panel.querySelector("[data-bj-note]"), actions = panel.querySelector(".poker-seated-actions");
    const pick = panel.querySelector("[data-bj-seats]"), size = panel.querySelector(".poker-seated-size"), moves = panel.querySelector("[data-bj-moves]");
    const slider = panel.querySelector("[data-bj-slider]"), typed = size.querySelector('[type="text"]'), sizes = [...size.querySelectorAll("[data-bj-size]")];
    const confirmBet = moves.querySelector('[data-bj="bet"]'), refill = panel.querySelector('[data-bj="refill"]');
    const portraitTray = window.matchMedia("(max-width: 700px) and (orientation: portrait)");
    // (`short` over a million: 1.23M, poker-prefs.js; `say` stays exact, as a bet is typed)
    const say = n => n.toLocaleString("en-US"), short = n => BL.pokerPrefs.chips(n);
    // The panel's height, for the rows over it to stand clear (style.css, as the poker seat's own). It keeps the tallest it
    // has been at this width this visit (`reserved`: the betting controls, as a rule), so the moves, the insurance question
    // and the bet sizes take the same room and the rows over them stay put from phase to phase.
    let reserved = 0, reservedWidth = 0;
    const unreserve = () => { reserved = reservedWidth = 0; actions.style.minHeight = ""; };
    const measure = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
      const h = actions.offsetHeight, w = actions.offsetWidth;
      if (!h) return;
      if (w !== reservedWidth) { unreserve(); reservedWidth = w; }
      if (h > reserved) { reserved = h; actions.style.minHeight = h + "px"; }
      document.documentElement.style.setProperty("--poker-actions-h", h + "px");
    }) : null;
    measure?.observe(actions);
    let table = -1, mine = -1, nearby = -1, link = null, live = null, request = -1, busy = false, mode = "first", yaw = 0, pitch = 0;
    let lastLink = "", account = "", closing = false, clock = 0, lastPoll = 0, polling = false, epoch = 0, dead = false;
    let directoryAccount = "", seatCheck = null, checkingSeat = false, glance = 0, glanceYaw = 0, glancePitch = 0;
    // The visitor's own head as they look from the chair (+x bows it, +y turns it to the figure's left), and each chair's
    // remote head eased toward the look its pose carries: two numbers a chair.
    let headX = 0, headY = 0;
    const remoteHead = new Float32Array(places.length * R.SEATS * 2);
    // Each chair's booster under a remote sitter this frame (poker-models.js `seatLift`), shown by `figures`.
    const remoteLift = new Float32Array(places.length * R.SEATS);
    const turnHead = (cave, x, y) => { const p = cave.parts.head; if (p) { p.rotation.x = x; p.rotation.y = y; } };
    const receipt = panel.querySelector("[data-bj-signal]"), option = key => seatOptions.querySelector('[data-bj="' + key + '"]');
    const pulseKey = "ooga-blackjack-turn-vibration";
    let pulse = false, notifiedRound = -1, notifiedPart = -1;
    try { pulse = localStorage.getItem(pulseKey) === "1"; } catch {}
    const inviteBox = seatOptions.querySelector("[data-bj-invite]"), invitePeer = inviteBox.querySelector("select");
    const offeredSeat = () => {
      if (mine < 0 || !live?.game || !link || live.leaving) return -1;
      return [mine - 1, mine + 1].find(j => R.fits(live.game.seats, j)) ?? -1;
    };
    const inviteOptions = () => {
      inviteBox.hidden = !link || !account || mine < 0;
      if (inviteBox.hidden) return;
      const was = invitePeer.value, choice = offeredSeat();
      let count = 0;
      for (const peer of BL.net.remotes.values()) {
        if (live?.game?.seats.some(p => p?.login && p.login === peer.login)) continue;
        const id = String(peer.id), label = peer.display || peer.login, old = invitePeer.options[count++];
        if (!old) invitePeer.add(new Option(label, id));
        else if (old.value !== id || old.text !== label) { old.value = id; old.text = label; }
      }
      while (invitePeer.length > count) invitePeer.remove(invitePeer.length - 1);
      if ([...invitePeer.options].some(o => o.value === was)) invitePeer.value = was;
      option("invite").disabled = choice < 0 || !invitePeer.value;
      inviteBox.querySelector("p").textContent = choice < 0 ? "Both neighbouring chairs are occupied." : !invitePeer.value ? "No friends available in this room." :
        "Seat " + (choice + 1) + " beside you · " + live.game.rules.min + "-chip minimum";
    };
    const seatOffer = panel.querySelector(".bj-invited-seat");
    let invitation = null, waitingInvite = null;
    const chairAvailable = () => {
      const s = live?.game, i = invitation;
      return !!i && i.table === table && !!s && R.fits(s.seats, i.seat, i.friend) &&
        s.seats.some(p => p?.person === i.friend && p.login === i.from);
    };
    const paintChair = () => {
      seatOffer.hidden = !invitation || mine >= 0 || !live?.game;
      const available = !seatOffer.hidden && chairAvailable();
      if (table >= 0) models[table].markChair(available ? invitation.seat : -1);
      if (seatOffer.hidden) return;
      const b = seatOffer.querySelector("button"); b.hidden = !available; b.disabled = busy || checkingSeat;
      text(seatOffer.querySelector("span"), available ? "Seat " + (invitation.seat + 1) + " beside " + invitation.name + " · " + live.game.rules.min + "-chip minimum" : "That chair is no longer available beside " + invitation.name + ".");
    };
    const unsubInviteRoster = BL.net.subscribeRoster(() => { if (!seatOptions.hidden) inviteOptions(); });
    // The table's options in poker's My seat tab (poker-den.js), shown while the visitor is at a table; the poker seat's own
    // contents in that tab stand aside meanwhile.
    const showSeatTab = on => {
      if (seatOptions.hidden === !on) return;
      seatOptions.hidden = !on; seatOptions.parentNode.toggleAttribute("data-bj", on); seatTab(on);
    };
    const showOptions = () => {
      if (seatOptions.hidden) return;
      inviteOptions();
      const set = currentSetup(), r = current()?.rules;
      for (const b of seatOptions.querySelectorAll("[data-bj-view]")) b.setAttribute("aria-pressed", String(b.dataset.bjView === (mode === "first" ? "first" : "2d")));
      for (const b of seatOptions.querySelectorAll("[data-bj-glances] button")) b.disabled = mine < 0 || mode !== "first";
      option("own-cards").setAttribute("aria-pressed", String(glance === 1)); option("upcard").setAttribute("aria-pressed", String(glance === 2));
      option("pulse").setAttribute("aria-pressed", String(pulse)); option("sound").setAttribute("aria-pressed", String(tableAudio.tableSounds));
      option("rules-open").disabled = mine < 0 || !set?.host;
      text(seatOptions.querySelector("[data-bj-limits]"), r ? " · Bets " + say(r.min) + " to " + say(r.max) : "");
      text(seatOptions.querySelector("[data-bj-facts]"), r ? r.act + "s to act · " + r.pace + "s between hands" : "");
    };
    // The set-up dialog, poker's own: what the host is choosing (`draft`), and whether the table opens on it (`first`).
    const draft = { ...R.DEFAULTS, bots: 2 }, rulePicks = [...rulesDialog.querySelectorAll("[data-bj-rule]")], botCount = rulesDialog.querySelector("output");
    const botSteps = rulesDialog.querySelectorAll("[data-bj-bots]"), rulesNote = rulesDialog.querySelector(".poker-rules-note");
    let first = false, chosen = false;
    const showRules = () => {
      for (const b of rulePicks) b.setAttribute("aria-pressed", String(Number(b.value) === draft[b.dataset.bjRule]));
      botCount.textContent = String(draft.bots);
      botSteps[0].disabled = draft.bots <= 0; botSteps[1].disabled = draft.bots >= R.BOTS_MAX;
      const have = purse();
      rulesNote.textContent = !first ? "Changes start with the next hand. Players already seated keep their chips."
        : (have > 0 ? "You sit with " + say(Math.min(have, draft.stack)) + " of your " + say(have) + " chips. " : "") +
          (currentSetup()?.waiting ? "Another player is waiting: start within a minute, or they set the table up." : "Everyone plays the dealer, not each other.");
    };
    const openRules = on => {
      const high=!!places[table].y, stacks=high ? BL.pokerRules.HIGH_STACKS : R.STACKS;
      const choices={min:high?R.HIGH_MINS:R.MINS,max:high?R.HIGH_MAXS:R.MAXS,stack:stacks};
      const indices={min:0,max:0,stack:0};
      for (const button of rulePicks) {
        const key=button.dataset.bjRule;
        if(!choices[key])continue;
        const value=choices[key][indices[key]++];
        button.value=String(value);button.textContent=say(value);
      }
      // (only the rules: a live table's set-up also carries `host`, `awaiting` and the like, which must not ride the reply)
      const { min, max, stack, act, pace, bots } = on && lastRules && stacks.includes(lastRules.stack) ? lastRules : currentSetup();
      Object.assign(draft, { min, max, stack, act, pace, bots });
      if(!choices.min.includes(draft.min))draft.min=choices.min[0];
      if(!choices.max.includes(draft.max))draft.max=choices.max[2];
      if(!stacks.includes(draft.stack))draft.stack=stacks[0];
      first=on;
      rulesDialog.querySelector('[data-bj="rules-done"]').textContent = on ? "Start game" : "Play with these rules";
      rulesDialog.querySelector('[data-bj="rules-cancel"]').textContent = on ? "Stand up" : "Cancel";
      rulesDialog.querySelector("#blackjack-rules-detail").textContent = on ? "You host this table. Choose its rules to start the game." : "You host this table. Changes start with the next hand.";
      showRules();
      if (!rulesDialog.open) rulesDialog.showModal();
    };
    const leaveRules = () => { rulesDialog.close(); if (first) close(); };
    const cancelRules = e => { e.preventDefault(); leaveRules(); };
    const startRules = () => {
      rulesDialog.close(); lastRules = { ...draft };
      // (the table's server refuses a message over 120 characters by closing the connection)
      if (link) { chosen = first; send({ t: "setup", min: draft.min, max: draft.max, stack: draft.stack, act: draft.act, pace: draft.pace, bots: draft.bots }); return; }
      const t = rules[table], set = practice;
      if (!t.setRules(draft)) { set.next = { ...draft }; hud.toast("Your rules start with the next hand."); return; }
      set.bots = t.setBots(draft.bots, botName(table));
      if (set.awaiting) { set.awaiting = false; topUp(); }
      sync(table);
    };
    // A practice table's set-up and the visitor's chips off it; `lastRules`, what they last chose, opens the next table's.
    let practice = null, practiceRest = 0, lastRules = null, held = null;
    const currentSetup = () => link ? live?.setup : practice && { host: true, ...practice, ...rules[table].state.rules };
    const inHand = p => p.stack + R.staked(p);
    const purse = () => {
      if (link) return live?.purse ?? -1;
      const p = views[table]?.seats[mine];
      return p && practice ? practiceRest + Math.max(0, R.BUY - practiceRest - inHand(p)) : -1;
    };
    const topUp = () => {
      const t = rules[table], p = t.state.seats[mine], want = Math.max(0, t.state.rules.stack - inHand(p)), got = Math.min(want, purse());
      practiceRest = Math.max(0, practiceRest - got); t.credit(mine, got);
    };
    const botName = i => j => names[(i*2+j) % names.length]?.name || "Ooga";
    let rail = null, railAt = -1, railView = null, railRetry = 0;
    const stopRail = () => { rail?.close(); rail = railView = null; railAt = -1; };
    const followFloor = () => {
      let wanted = -1, distance = 8*8;
      if (table < 0 && !document.hidden && offered()) for (let i=0;i<places.length;i++) {
        if (i>=R.TABLES || !summaries[i]) continue;
        const p = places[i], d = (p.x-camera.position.x)**2 + (p.z-camera.position.z)**2;
        if (d < distance) { wanted = i; distance = d; }
      }
      if (rail?.refused) { stopRail(); railRetry = clock + 20000; }
      if (wanted === railAt || clock < railRetry) return;
      stopRail(); if (wanted < 0) return;
      railAt = wanted;
      rail = BL.gameNet.open("blackjack","blackjack-"+(wanted+1), { rail:true, state: m => {
        if (dead || wanted !== railAt || !m.s?.game) return;
        const state = m.s.game;
        models[wanted].sync(state, document.hidden || !railView || state.version < railView.version || calm()); railView = state;
      } });
    };
    const secure = !!globalThis.crypto?.getRandomValues;
    const departures = new Map();
    const timer = panel.querySelector("[data-bj-clock]"), timerBar = timer.querySelector("i"), timerNum = timer.querySelector("b");
    let shownSeconds = -1, shownDue = 0, span = 1, pendingWin = null;
    const clear = {}, names = BL.contributors.activeRoster;
    const offered = () => BL.net.state.games.includes("blackjack");
    const presence = () => String(BL.net.state.me?.id || "");
    directoryAccount = presence();
    const button = (text, key, n) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.dataset.bj = key;
      if (n !== undefined) b.dataset.index = String(n);
      return b;
    };
    const seatButtons = Array.from({length:R.SEATS}, (_,j) => button("Seat " + (j+1), "seat", j));
    pick.replaceChildren(...seatButtons);
    let roofDirectory=false;
    const directory = BL.blackjackDirectory.create(list, (i,j,check) => open(i,j,check), places);
    const directoryAt = i => {
      const me = presence(), online = offered();
      if (me && online) {
        const state = table === i && link && live ? live.game : lobby[i] || (places[i].y ? summaries[i] : null);
        directory.update(i,state,state ? "live" : lobby[i] === undefined ? "loading" : "unavailable");
      } else if (online && summaries[i]) directory.update(i,summaries[i],"watch");
      else directory.update(i,views[i],"practice");
    };
    for (let i = 0; i < places.length; i++) {
      rules[i].setBots(2, botName(i));
      views[i] = rules[i].snapshot(); models[i].sync(views[i], true); directoryAt(i);
    }
    const observe = (i, state) => {
      if (i<R.TABLES || !places[i] || i===table) return;
      const hosted=state?.seats.some(p=>p && !p.bot) ? state : null;
      if (!hosted && !summaries[i]) return;
      models[i].sync(hosted || views[i],!hosted || !summaries[i] || calm());summaries[i]=hosted;directoryAt(i);
    };
    const current = () => link ? live?.game : views[table];
    const { SUITS, RANKS } = BL.pokerCards;
    // One card's place, drawn as the poker seat draws them: none yet (undefined), face down (null) or its face.
    const fill = (slot, c) => {
      const key = c === undefined ? "" : String(c);
      if (slot.dataset.key === key) return;
      slot.dataset.key = key; slot.replaceChildren();
      delete slot.dataset.rank; delete slot.dataset.suit; delete slot.dataset.red;
      slot.toggleAttribute("data-empty", c === undefined);
      if (c === undefined) { slot.removeAttribute("role"); slot.removeAttribute("aria-label"); return; }
      slot.setAttribute("role","img"); slot.setAttribute("aria-label",BL.pokerCards.label(c));
      if (c === null) { slot.append(BL.pokerCards.svg(null)); return; }
      slot.dataset.rank = RANKS[c%13]; slot.dataset.suit = SUITS[Math.floor(c/13)]; slot.dataset.red = String(c >= 13 && c < 39);
    };
    const cardRow = (box, cards, least) => {
      while (box.children.length < Math.max(least, cards.length)) { const n = document.createElement("span"); n.className = "poker-seated-card"; box.append(n); }
      for (let k = 0; k < box.children.length; k++) { const n = box.children[k], out = k >= Math.max(least, cards.length); if (n.hidden !== out) n.hidden = out; fill(n, out ? undefined : cards[k]); }
    };
    const total = (cards, done) => { const up = cards.filter(c => c !== null); return !up.length ? "" : done ? String(R.score(up)) : R.totalLabel(up); };
    const boards = {}; for (const el of panel.querySelectorAll("[data-bj-hand]")) boards[el.dataset.bjHand] = { el, name: el.querySelector("span"), total: el.querySelector(".bj-total"), five: el.querySelector(".poker-players-five") };
    // The visitor's own hands under their row in the players' list: a row of card places each (five to start, more as they
    // draw), its total beside them, and the hand being played marked.
    // Every player's hands under their row in the list, each a row of card places (five to start, more once it has drawn
    // them) with its total beside it, the hand being played marked as a turn is: the visitor's and everyone else's alike.
    const handLines = () => {
      const box = document.createElement("div"); box.className = "bj-own-hands"; box.hidden = true;
      const lines = Array.from({ length: R.HANDS }, () => {
        const el = document.createElement("div"); el.className = "bj-own-hand"; el.setAttribute("role", "group");
        el.innerHTML = '<span class="bj-own-mark" aria-hidden="true"></span><div class="poker-players-five"></div><span class="bj-own-total"><b class="bj-total"></b><small></small></span>';
        box.append(el);
        return { el, mark: el.firstChild, five: el.querySelector(".poker-players-five"), total: el.querySelector("b"), outcome: el.querySelector("small"), slots: 0 };
      });
      return { box, lines };
    };
    // The list scrolls once the hands are more than it holds: it keeps the player whose turn it is in sight, else the visitor,
    // and of a row of split hands taller than the list the hand being played.
    // (until the visitor scrolls it themselves, as the panel round it settles too: `rowsResized`)
    const rowList = panel.querySelector("[data-bj-rows]");
    let followed = "", followRow = -1;
    const keepInSight = () => {
      let li = followRow >= 0 && playerRows[followRow].li;
      if (!li || li.hidden || rowList.scrollHeight <= rowList.clientHeight) return;
      if (li.offsetHeight > rowList.clientHeight) li = li.querySelector("[data-turn]") || li;
      const top = li.getBoundingClientRect().top - rowList.getBoundingClientRect().top + rowList.scrollTop, bottom = top + li.offsetHeight;
      if (top < rowList.scrollTop) rowList.scrollTop = top - 4;
      else if (bottom + 6 > rowList.scrollTop + rowList.clientHeight) rowList.scrollTop = bottom + 6 - rowList.clientHeight;
    };
    const follow = (s, dealer) => {
      const j = s.phase === "players" && s.turn >= 0 && !dealer.busy ? s.turn : mine, key = s.round + ":" + j + ":" + s.part;
      if (key !== followed) { followed = key; followRow = j; }
      keepInSight();
    };
    const rowsResized = new ResizeObserver(keepInSight);
    rowsResized.observe(rowList);
    const letGo = () => { followRow = -1; };
    for (const kind of ["wheel", "touchstart", "keydown"]) rowList.addEventListener(kind, letGo, { passive: true });
    // A seated player's row keeps one hand's five empty places between hands, so it stands as tall then as in one.
    const NO_CARDS = [];
    // Keep the same rows the seat painted, including a face-down dealer card
    // and settled split hands. Never read ahead from the next deal.
    const streamHands = new Array(R.HANDS).fill(NO_CARDS);
    let streamHouse = NO_CARDS, streamCount = 0;
    const paintGameplay = (ctx, width, height) => {
      BL.pokerCards.paintRow(ctx, width, height, streamHouse);
      for (let k = 0; k < streamCount; k++) BL.pokerCards.paintRow(ctx, width, height, streamHands[k], k, streamCount);
    };
    const paintHands = (s, dealer) => s.seats.forEach((p, j) => {
      const { box, lines } = playerRows[j].hands;
      if (box.hidden === !!p) box.hidden = !p;
      if (!p) return;
      const hands = Math.max(1, p.hands.length), split = hands > 1, own = j === mine;
      lines.forEach((o, k) => {
        const out = k >= hands;
        if (o.el.hidden !== out) o.el.hidden = out;
        if (out) return;
        const h = p.hands[k], id = 1 + j*R.HANDS + k;
        if (!h) {
          cardRow(o.five, NO_CARDS, 5);
          if (o.slots !== 5) { o.slots = 5; o.five.style.setProperty("--slots", "5"); }
          o.el.removeAttribute("data-turn"); text(o.mark, ""); text(o.total, ""); text(o.outcome, ""); o.total.setAttribute("aria-label", "");
          o.el.setAttribute("aria-label", own ? "Your hand" : (p.name || "Ooga") + "'s hand");
          return;
        }
        let cards = dealer.shown(id);
        // A hand settled early (a bust, a blackjack, a surrender) has its cards taken off the felt, but they stay on its row,
        // each as it lands, until the round is over.
        if (!cards.length && h.settled) cards = dealer.kept(id, s.round) ?? h.cards;
        if (own) { streamHands[k] = cards; streamCount = k + 1; }
        const slots = Math.max(5, cards.length);
        cardRow(o.five, cards, 5);
        if (o.slots !== slots) { o.slots = slots; o.five.style.setProperty("--slots", String(slots)); }
        const active = s.phase === "players" && s.turn === j && s.part === k && dealer.invited(s);
        o.el.toggleAttribute("data-turn", active);
        text(o.mark, active ? "▶" : split ? String(k + 1) : "");
        const sum = cards.length ? total(cards, !!h.done) : "";
        text(o.total, sum); text(o.outcome, h.outcome && said(dealer, h, k, j) ? h.outcome : "");
        o.total.setAttribute("aria-label", sum ? "Total " + sum.replace(" / ", " or ") : "");
        o.el.setAttribute("aria-label", (split ? "Hand " + (k + 1) + " of " + hands : own ? "Your hand" : (p.name || "Ooga") + "'s hand") + (active ? own ? ", your move" : ", their move" : ""));
      });
    });
    const showBoard = (b, cards, name, active = false, done = false, outcome = "") => {
      cardRow(b.five, cards, 5); b.name.textContent = name; b.el.toggleAttribute("data-turn", active);
      const text = total(cards, done); b.total.textContent = outcome ? text + " · " + outcome : text;
      b.total.setAttribute("aria-label", text ? "Total " + text.replace(" / ", " or ") : "");
    };
    const faces = new Map();
    const face = name => { let cave = faces.get(name); if (!cave) faces.set(name, cave = BL.models.caveman(BL.contributors.traitsFor(name))); return cave; };
    const playerRows = Array.from({ length: R.SEATS }, (_, j) => {
      const li = document.createElement("li"); li.className = "poker-players-row"; li.hidden = true;
      li.innerHTML = '<span class="poker-players-pos"></span><span class="poker-players-pfp" aria-hidden="true"><canvas class="poker-players-face" width="96" height="96"></canvas></span><span class="poker-players-who"><b></b><small></small></span><span class="poker-players-chips"><b></b><small></small></span>';
      li.firstChild.textContent = String(j+1);
      const hands = handLines(); li.append(hands.box);
      return { hands, li, who: li.querySelector(".poker-players-who"), face: li.querySelector("canvas"), name: li.querySelector(".poker-players-who b"), note: li.querySelector(".poker-players-who small"),
        stack: li.querySelector(".poker-players-chips b"), bet: li.querySelector(".poker-players-chips small"), key: "" };
    });
    panel.querySelector("[data-bj-rows]").replaceChildren(...playerRows.map(q => q.li));
    // Who is in voice at the table, as at a poker table. Whose own Ooga sits at seat j: their id in the room, 0 the visitor, -1 nobody's.
    const personAt = j => {
      if (j === mine) return 0;
      const login = link && live?.game.seats[j]?.login;
      if (login) for (const rec of BL.net.remotes.values()) if (rec.login === login) return rec.id;
      return -1;
    };
    const marks = BL.pokerSeated.voiceMarks(playerRows, personAt, () => table >= 0);
    let listening = 0;
    const people = i => {
      const seats = (i === table && link ? live?.game : i === railAt && railView || summaries[i])?.seats;
      if (seats) for (let j = 0; j < seats.length; j++) if (seats[j] && !seats[j].bot) return true;
      return false;
    };
    // The players' list folded to the visitor's own row, as it opens on a phone.
    const fold = on => { panel.querySelector(".poker-players").toggleAttribute("data-closed", on); panel.querySelector('[data-bj="fold"]').setAttribute("aria-expanded", String(!on)); };
    const recap = panel.querySelector(".bj-recap");
    let settled = null, displayedRound = -1;
    const showSettlement = () => {
      const player = settled?.seats[mine];
      if (!player?.hands.length || settled.round === displayedRound) return;
      const net = R.paid(player) - R.staked(player);
      const result = net > 0 ? "+" + net + " chips" : net < 0 ? "−" + Math.abs(net) + " chips" : "Even";
      recap.querySelector("summary").textContent = "Round " + settled.round + " · " + result;
      const list = recap.querySelector("ul");
      list.replaceChildren();
      const dealerTotal = R.score(settled.dealer);
      for (const [i,h] of player.hands.entries()) {
        const item = document.createElement("li");
        const label = player.hands.length > 1 ? "Hand " + (i+1) + " · " : "";
        item.textContent = label + h.outcome + " · " + R.score(h.cards) + " vs dealer " + dealerTotal +
          " · " + h.bet + " wagered, " + h.paid + " returned";
        list.append(item);
      }
      for (const x of player.extras || []) {
        const item = document.createElement("li");
        item.textContent = x.kind + " · " + x.outcome + " · " + x.bet + " wagered, " + x.paid + " returned";
        list.append(item);
      }
      displayedRound = settled.round; recap.hidden = false;
    };
    // The bet being chosen, kept from round to round, always an even amount the table and the stack allow.
    let amount = R.DEFAULTS.min;
    const limits = () => {
      const s = current(), p = s?.seats[mine];
      // Side bets the stack can no longer cover beside the smallest bet are let go, the last chosen first, so they never keep the visitor from betting.
      if (p) for (let k = sidesOn.length - 1; k >= 0 && inHand(p) - sideStake() < s.rules.min; k--) sidesOn[k] = false;
      const most = p ? Math.min(s.rules.max, inHand(p) - sideStake()) : 0;
      return p && most >= s.rules.min ? { min: s.rules.min, max: most - most % 2, wager: p.wager } : null;
    };
    // The side bets chosen, each the table's minimum while on, kept from round to round.
    const sidesOn = [false, false], sideButtons = [...panel.querySelectorAll("[data-bj-side]")];
    const sideStake = () => sidesOn.filter(Boolean).length * (current()?.rules.min || 0);
    const sideBets = () => sidesOn.map(on => on ? current().rules.min : 0);
    const setAmount = n => { const l = limits(); if (l) amount = BL.math.clamp(Math.round(n / 2) * 2 || 0, l.min, l.max); showAmount(); };
    const showAmount = () => {
      const l = limits(), open = !!l && !size.hidden && current().phase === "bets" && !locked;
      if (l) amount = BL.math.clamp(amount, l.min, l.max);
      for (const el of [slider, typed, ...sizes]) el.disabled = !open;
      const p = current()?.seats[mine], sideable = open && !!p?.extras;
      // (one chosen can always be let go while bets are open)
      sideButtons.forEach((b, k) => { b.disabled = sidesOn[k] ? !(p?.extras && current().phase === "bets" && !locked) : !sideable || inHand(p) < amount + sideStake() + current().rules.min; b.setAttribute("aria-pressed", String(sidesOn[k])); text(b, (k ? "21+3 " : "Perfect Pairs ") + say(current()?.rules.min || 0)); });
      if (l) { slider.min = String(l.min); slider.max = String(l.max); }
      slider.value = String(amount);
      if (document.activeElement !== typed) typed.value = say(amount);
      const placed = !!l && l.wager === amount && sideBets().every((n, k) => n === (p.sides?.[k] || 0)), side = sideStake();
      confirmBet.disabled = !open || placed;
      confirmBet.textContent = placed ? "Bet placed" : (l?.wager ? "Change bet to " : "Bet ") + say(amount) + (side ? " + " + say(side) + " side" : "") + " (B)";
    };
    const viewport = window.visualViewport;
    const fitWager = () => {
      const gap = viewport && document.activeElement === typed ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0;
      panel.style.setProperty("--bj-keyboard", gap + "px");
    };
    const endEdit = () => {
      viewport?.removeEventListener("resize",fitWager); viewport?.removeEventListener("scroll",fitWager);
      panel.style.removeProperty("--bj-keyboard");
    };
    const startEdit = () => {
      viewport?.addEventListener("resize",fitWager); viewport?.addEventListener("scroll",fitWager); fitWager();
    };
    const typeAmount = () => { const n = Number(typed.value.replace(/[^0-9]/g, "")); if (n) setAmount(n); typed.value = say(amount); };
    const slideAmount = () => setAmount(Number(slider.value));
    const blurAmount = () => { endEdit(); typeAmount(); };
    const focusAmount = () => { startEdit(); typed.select(); };
    slider.addEventListener("input", slideAmount); typed.addEventListener("focus", focusAmount); typed.addEventListener("blur", blurAmount);
    let locked = false;
    const text = (el, words) => { if (el.textContent !== words) el.textContent = words; };
    const offFaces = BL.characterLive.subscribe(handle => {
      const key = handle.toLowerCase();
      for (const name of faces.keys()) if (name.toLowerCase() === key) faces.delete(name);
      // An idle table can go a whole betting round without another paint.
      for (const row of playerRows) if (row.key.toLowerCase() === key) {
        if (table < 0) row.key = "";
        else BL.hud.renderFaceIcon(row.face, face(row.key), null, 96);
      }
    });
    const paintRows = (s, dealer) => {
      s.seats.forEach((seat, j) => {
        const row = playerRows[j];
        if (row.li.hidden !== !seat) row.li.hidden = !seat;
        if (!seat) { row.key = ""; return; }
        const own = j === mine, name = own ? avatar.traits.name : seat.login || seat.name;
        if (row.key !== name || own && row.head !== avatar.portraitHead) { row.key = name; row.head = own ? avatar.portraitHead : null; BL.hud.renderFaceIcon(row.face, own ? avatar : face(name), null, 96); }
        const over = !dealer.busy && s.phase === "result", active = !dealer.busy && s.turn === j;
        // (a surrendered bet has already left the felt: half raked, half back in the stack)
        const net = R.paid(seat) - R.staked(seat), bet = R.staked(seat) - [...seat.hands, ...seat.extras || []].reduce((n, h) => n + (h.settled ? h.bet : 0), 0);
        text(row.name, own ? "You" : seat.name);
        // (each hand's cards, total and outcome are on its own line under the row)
        text(row.note, seat.held ? "Seat held" : !own && active && s.phase === "players" ? "Thinking…" : "");
        text(row.stack, short(seat.stack));
        const pill = over && net > 0 ? "+" + short(net) : bet ? short(bet) : "";
        text(row.bet, pill); row.bet.hidden = !pill;
        for (const [kind, on] of [["yours", own], ["turn", active], ["winner", over && net > 0], ["lost", over && net < 0]]) row.li.classList.toggle(kind, on);
      });
    };
    // How the visitor's own hands went, once each hand's last card is down (as its row says it): one panel for the hands
    // decided together, held CALLOUT_MS. A table opened mid-round calls nothing it already shows (`calledRound` -2).
    const CALLOUT_MS = 3000, callout = document.getElementById("bj-callout"), calloutHead = callout.querySelector("strong");
    const calloutLine = callout.querySelector("[role=status] span"), calloutExtras = callout.querySelector("[role=status] small"), calloutChips = callout.querySelector(".bj-callout-chips b");
    let calledRound = -2, calledMask = 0, calledExtras = 0, calloutUntil = 0;
    // The side bets (settled as the cards come out) and insurance (as its window closes) are decided before any hand: the
    // first hand called in a round carries them. `calledExtras` counts the ones already said, settled ones being first.
    const settledExtras = p => { const xs = p.extras || []; let n = 0; while (n < xs.length && xs[n].settled) n++; return n; };
    const extraSays = x => x.kind + (!x.paid ? " lost" : x.kind === "Insurance" ? " pays 2 to 1" : ": " + x.outcome);
    // A hand is called once the table's cards have all landed, a bust as soon as its own last card is down.
    const said = (dealer, h, k, j) => !dealer.busy || h.outcome === "Bust" && dealer.down(1 + j*R.HANDS + k);
    // (a browser without popovers, Safari before 17, draws it at its z-index under any dialog instead)
    const popover = "showPopover" in callout;
    const hideCallout = () => { callout.hidden = true; calloutUntil = 0; if (popover && callout.matches(":popover-open")) callout.hidePopover(); };
    const SAID = { Blackjack: "Pays 3 to 2", Bust: "Over 21", Push: "Your bet comes back", Surrender: "Half your bet back", Forfeit: "You left the hand",
      "Even money": "Paid 1 to 1" };
    const callOut = (s, dealer) => {
      const p = s.seats[mine];
      let decided = 0, fresh = 0;
      p?.hands.forEach((h, k) => { if (h.outcome) { decided |= 1 << k; if (said(dealer, h, k, mine)) fresh |= 1 << k; } });
      if (calledRound === -2 || calledRound !== s.round) { calledMask = calledRound === -2 ? decided : 0; calledExtras = calledRound === -2 && p ? settledExtras(p) : 0; calledRound = s.round; }
      if (!p?.hands.length) return;
      fresh &= ~calledMask;
      if (!fresh) return;
      calledMask |= fresh;
      const extras = p.extras.slice(calledExtras, calledExtras = settledExtras(p));
      const hands = p.hands.filter((_, k) => fresh & 1 << k), net = hands.reduce((n, h) => n + h.paid - h.bet, extras.reduce((n, x) => n + x.paid - x.bet, 0));
      // (the dealer's total only once the round is over: before then the hole card is hidden)
      const house = s.phase === "result" ? R.score(s.dealer) : 0, houseSays = !house ? "" : house > 21 ? ", the dealer busts" : " against the dealer's " + house;
      if (hands.length === 1) {
        const h = hands[0], n = R.score(h.cards);
        text(calloutHead, h.outcome === "Blackjack" ? "Blackjack!" : h.outcome === "Win" ? "You win" : h.outcome === "Lose" ? "You lose" : h.outcome);
        text(calloutLine, (p.hands.length > 1 ? "Hand " + (p.hands.indexOf(h) + 1) + " · " : "") +
          (SAID[h.outcome] ? (h.outcome === "Bust" ? n + ", " + SAID.Bust.toLowerCase() : SAID[h.outcome]) : n + houseSays));
      } else {
        text(calloutHead, net > 0 ? "You win" : net < 0 ? "You lose" : "Even");
        text(calloutLine, p.hands.map((h, k) => fresh & 1 << k ? "Hand " + (k + 1) + " " + h.outcome : "").filter(Boolean).join(" · "));
      }
      text(calloutExtras, extras.map(extraSays).join(" · "));
      text(calloutChips, (net > 0 ? "+" : net < 0 ? "−" : "") + short(Math.abs(net)));
      callout.dataset.tone = hands.some(h => h.outcome === "Blackjack") && net > 0 ? "gold" : net > 0 ? "win" : net < 0 ? "lose" : "even";
      // (hidden first, so a second call straight after the first starts its pulse again)
      callout.hidden = true; void callout.offsetWidth; callout.hidden = false; calloutUntil = clock + CALLOUT_MS;
      if (popover && !callout.matches(":popover-open")) callout.showPopover();
    };
    const paint = () => {
      if (table < 0) return;
      balanceChanged();
      const s = current(), set = currentSetup(), ready = !link || link.state === "live", p = s?.seats[mine];
      const dealer = models[table].dealer;
      for (const el of [panel, rulesDialog, seatOptions]) text(el.querySelector("[data-bj-name]"), places[table].label || "Blackjack " + (table+1));
      // The host chooses the rules once, as they sit; a table handed on closes the dialog it was open in.
      if (!set?.awaiting) chosen = false;
      const choosing = ready && mine >= 0 && !!set?.host && set.awaiting && !live?.leaving;
      if (choosing && !rulesDialog.open && !chosen) openRules(true);
      else if (rulesDialog.open && first && !choosing) { rulesDialog.close(); if (mine >= 0 && set?.awaiting) hud.toast("Setting up this table has passed to the next player."); }
      else if (rulesDialog.open) showRules();
      const sign = dealer.acknowledged;
      receipt.hidden = !sign || !s || s.phase === "bets";
      text(receipt, receipt.hidden ? "" : (s.seats[sign.seat]?.name || "Ooga") + (sign.action === "hit" ? " taps for a hit." : " waves to stand.") + " Dealer acknowledges.");
      locked = dealer.busy || busy || !!live?.pending || !!live?.leaving || !ready || !!set?.awaiting;
      if (p?.hands.length && s.phase === "result") settled = s;
      if (settled && s && (!dealer.busy || s.round !== settled.round || s.phase === "bets")) showSettlement();
      const betting = !p || s.phase === "bets";
      moves.hidden = refill.hidden = !p; size.hidden = !p || !betting;
      for (const b of moves.children) {
        const a = b.dataset.bj;
        // The bottom row is the one to act on in every phase: Bet, then Hit and Stand, with Double, Split and Surrender over
        // them. Insurance, while it is open, takes the row above those, the moves showing under it not yet to be played.
        const insuring = s?.phase === "insurance";
        b.hidden = (a === "bet") !== betting || (a === "insure" || a === "decline") && !insuring;
        if (a === "bet") continue;
        if (a === "insure") text(b, p?.hands.length && R.score(p.hands[0].cards) === 21 ? "Even money (I)" : "Insurance " + say((p?.hands[0]?.bet || 0) / 2) + " (I)");
        const legal = may(a);
        b.toggleAttribute("data-legal", legal);
        b.disabled = locked || !legal;
        if (a === "double") text(b, !b.disabled && p?.hands.length > 1 ? "Double +" + say(p.hands[s.part].bet) : "Double (D)");
        if (a === "split" || a === "double") b.setAttribute("aria-label", (a === "split" ? "Split" : "Double") + (b.disabled ? "" : " for " + p.hands[s.part].bet + " more chips"));
      }
      showAmount();
      const bring = purse(), short = !!p && s.phase === "bets" && inHand(p) < s.rules.min;
      refill.disabled = locked || !p || s.phase !== "bets" || !!p.wager || p.stack >= s.rules.stack ||
        // (chips last heard of at another table may be home by now, and a stack too small to bet must always be able to ask: the bank decides)
        bring <= 0 && !(link && (live.afar > 0 || short));
      pick.hidden = !ready || !s || mine >= 0;
      text(panel.querySelector('[data-bj="leave"]'), p ? "Stand up" : "Walk away");
      paintChair(); showOptions();
      streamCount = 0; streamHouse = NO_CARDS;
      if (!ready || !s) { text(status, "Connecting"); text(note, link?.refused ? "Connection closed: " + link.refused : "Reaching the live table…"); return; }
      text(panel.querySelector("[data-bj-count]"), s.seats.filter(Boolean).length + " seated" + (listening ? " · " + listening + " listening" : ""));
      s.seats.forEach((_, j) => { seatButtons[j].disabled = !R.canTake(s,j,!link); });
      paintRows(s, dealer); paintHands(s, dealer); callOut(s, dealer); marks.paint(); follow(s, dealer);
      streamHouse = dealer.shown(0);
      showBoard(boards.house, streamHouse, "Dealer", false, s.phase === "result");
      const hands = p ? Math.max(1, p.hands.length) : 0, split = hands > 1;
      text(status, set?.awaiting ? "Setting up" : s.phase === "bets" ? !p ? "Taking bets" : p.wager ? "Bet placed" : "Place your bet" : dealer.busy ? "Dealing" :
        s.phase === "dealer" ? "Dealer plays" : s.phase === "insurance" ? p?.insure === null ? R.score(p.hands[0].cards) === 21 ? "Even money?" : "Insurance?" : "Insurance open" : s.phase === "result" ? "Round over" : s.turn === mine ? "Your turn" : (s.seats[s.turn]?.name || "Ooga") + " plays");
      text(note, live?.leaving ? "You leave when this round ends." : set?.awaiting ? set.host ? "" : "The host is choosing the table's rules." :
        short ? bring > 0 ? "Top up to bet: the minimum here is " + say(s.rules.min) + "." : live?.afar > 0 ? say(live.afar) + " of your chips are at another table. Stand up there, then top up." : "You have no chips left to bet." :
        !p ? "Choose a seat to play." : s.phase === "insurance" ? p.insure === null ? R.score(p.hands[0].cards) === 21 ?
          "Even money pays 1 to 1 now, or play on for 3 to 2" : "Insurance pays 2 to 1 on a dealer blackjack" :
          p.insure ? "Insured · the dealer checks once all have answered" : "The dealer checks once all have answered" : s.phase === "bets" ? (dealer.shuffling ? "Shuffling a new shoe · bets " : "Bets ") + say(s.rules.min) + " to " + say(s.rules.max) + ", in even amounts" :
        s.turn === mine && !dealer.busy ? (split ? "Playing hand " + (s.part+1) + " of " + hands : s.actions.includes("double") ? "Doubling adds " + say(p.hands[s.part].bet) : "") :
        s.shoe?.last ? "The cut card is out: the dealer shuffles after this hand." : "");
    };
    // `may`: whether the visitor may make move `a` now: a legal action on their own turn.
    const may = a => {
      const s = current(), p = s?.seats[mine];
      if (!p) return false;
      if (a === "insure" || a === "decline") return s.phase === "insurance" && p.insure === null;
      return s.turn === mine && s.actions.includes(a);
    };
    // A sitter whose eyes would sit below the rail gets the chair's booster (poker-models.js `seatLift`).
    let pad = null;
    const pose = () => {
      if (pad) { pad.visible = false; pad = null; }
      if (mine < 0 || table < 0) return false;
      const lift = PM.seatLift(avatar);
      if (lift > 0) { pad = models[table].chairs[mine].booster; pad.scale.y = lift; pad.visible = true; }
      const t = places[table], s = F.hallSeats[mine], r = avatar.root;
      r.position.x = t.x + s.x - s.nx*.08; r.position.z = t.z + s.z - s.nz*.08; r.position.y = (t.y || 0) + (lift > 0 ? PM.tableSitY(avatar) : PM.sitY(avatar.traits.height));
      r.rotation.y = s.yaw; PM.sitPose(avatar); models[table].dealer.poseSignal(avatar,mine); turnHead(avatar,headX,headY); return true;
    };
    const setGlance = n => {
      if (mine < 0 || mode !== "first") return;
      glance = n === glance ? 0 : n;
      paint();
    };
    const view = dt => {
      if (table < 0) return;
      // The crew has just updated the walking rig. Seat it before reading the eye or publishing its position.
      if (mine >= 0) pose();
      const t = places[table], c = camera.position, aim = camera.target;
      camera.up = null; camera.orthoMix = 0;
      if (mine >= 0 && mode === "first") {
        // The walking pilot is paused at a table. The pad has already applied stick swap, dead zone and inversion.
        const pad = BL.gamepad;
        if (!rulesDialog.open && (pad.state.lookX || pad.state.lookY)) {
          if (glance) setGlance(0);
          const gain = dt * pad.feel.look;
          yaw -= pad.state.lookX * BL.pilot.YAW_RATE * gain;
          pitch = BL.math.clamp(pitch + pad.state.lookY * BL.pilot.PITCH_RATE * gain, -.65, .65);
        }
        const s = F.hallSeats[mine], eye = avatar.root.position;
        c.x = eye.x - .22*s.nx; c.z = eye.z - .22*s.nz; c.y = PM.seatLift(avatar) > 0 ? (t.y || 0) + PM.tableEyeY(avatar) : eye.y + avatar.traits.height*.87;
        // Keep the shuffle in the exposed part of the screen at every seat, including the ends of the arc.
        const portrait = portraitTray.matches, sideTray = !portrait && innerWidth <= 1050;
        const aspect = innerWidth / Math.max(1, innerHeight);
        camera.fov = Math.max(1.08, pilot.eyeFov(), portrait ? Math.min(1.5, 2 * Math.atan(.34 / aspect)) : 0);
        const dx = t.x + (portrait || sideTray ? -.38 : F.DEALER_Z) - c.x, dz = t.z - c.z;
        const inset = sideTray ? Math.atan(.35 * aspect * Math.tan(camera.fov / 2)) : 0;
        const heading = Math.atan2(dx, dz) + inset + yaw;
        const focusY = (t.y || 0) + F.FELT_Y + (sideTray ? .48 : 0);
        const tilt = (portrait || sideTray ? Math.atan2(focusY - c.y, Math.hypot(dx, dz)) : -.22) + pitch;
        let dyaw = 0, dpitch = 0;
        if (glance) {
          const state = current(), part = state?.turn === mine ? state.part : 0;
          const card = models[table].dealer.glanceAt(glance === 1 ? 1+mine*R.HANDS+part : 0);
          const seat=F.seats[mine];
          const dx = t.x + (card ? card.z : glance === 1 ? seat.cardZ : -.38) - c.x;
          const dz = t.z - (card ? card.x : glance === 1 ? seat.cardX : -.09) - c.z;
          const turn = Math.atan2(dx,dz) - heading;
          dyaw = Math.atan2(Math.sin(turn),Math.cos(turn));
          dpitch = Math.atan2((t.y || 0)+(card?.y ?? .808)-c.y,Math.hypot(dx,dz)) - tilt;
        }
        const blend = calm() ? 1 : 1 - Math.exp(-14*dt);
        const delta = dyaw-glanceYaw;
        glanceYaw += Math.atan2(Math.sin(delta),Math.cos(delta))*blend;
        glancePitch += (dpitch-glancePitch)*blend;
        if (!glance && Math.abs(Math.sin(glanceYaw/2)) < .0001) glanceYaw = 0;
        if (!glance && Math.abs(glancePitch) < .0001) glancePitch = 0;
        aim.x = c.x + Math.sin(heading+glanceYaw); aim.z = c.z + Math.cos(heading+glanceYaw);
        aim.y = c.y + Math.tan(tilt+glancePitch);
        // The head goes where they look, less the tray's inset, which only shifts the picture (a glance aims past it).
        const look = heading + glanceYaw - (glance ? 0 : inset) - s.yaw;
        headX = BL.math.clamp(-tilt-glancePitch, -.5, .9); headY = BL.math.clamp(Math.atan2(Math.sin(look),Math.cos(look)), -1, 1);
        turnHead(avatar,headX,headY);
      } else {
        // From overhead nobody looks round from the chair: the head faces the table.
        headX = .22; headY = 0; if (mine >= 0) turnHead(avatar,headX,headY);
        const angle = t.yaw + yaw;
        c.x = t.x + 4.5*Math.sin(angle); c.z = t.z + 4.5*Math.cos(angle);
        c.y = (t.y || 0) + (mode === "2d" ? 7 : 3.2) + pitch; aim.x = t.x; aim.y = (t.y || 0) + .8; aim.z = t.z; camera.fov = 1.04;
      }
    };
    const send = msg => {
      if (busy || !link?.send(msg)) return false;
      busy = true; paint(); return true;
    };
    // Standing up while a hand of theirs is in play costs the visitor its bets: ask first (`forfeit`, what it costs).
    const forfeit = () => {
      const s = current(), p = s?.seats[mine];
      // (a hand already settled, a bust, a blackjack or a surrender, has nothing left to lose)
      if (!p || live?.leaving || !(s.phase === "players" || s.phase === "dealer" || s.phase === "insurance")) return 0;
      return p.hands.reduce((n, h) => n + (h.lost || h.settled ? 0 : h.bet), 0);
    };
    const leave = () => {
      const n = forfeit();
      if (!n) { close(); return; }
      text(leaveDialog.querySelector("p"), "Your hand is still in play. Stand up now and you lose the " + say(n) + " chips you bet on it.");
      text(leaveDialog.querySelector('[data-bj="leave-confirm"]'), "Leave and lose " + say(n) + " chips");
      if (!leaveDialog.open) leaveDialog.showModal();
    };
    const movedSeat = () => { hud.toast("The seating changed. Choose another open chair."); };
    const sit = (j, check = null) => {
      if (table < 0 || mine >= 0 || j < 0 || j >= R.SEATS) return;
      if (check && !R.fits(current().seats,j,check.friend,check.pair)) { movedSeat(); return; }
      if (link && !account) {
        const i = table;
        close(); open(i, j); return;
      }
      if (pilot.player !== avatar) { pilot.possess(avatar); if (pilot.player !== avatar) return; pilot.setActive(false); }
      if (link) { checkingSeat = send({ t: "sit", seat: j, ...check }); return; }
      resetDemo(table); if (rules[table].state.seats[j]?.bot) rules[table].leave(j);
      if (!rules[table].join(j, avatar.traits.name, false, 0, clock)) { hud.toast("That chair is occupied."); return; }
      // The visitor hosts: chips come to the table once they have chosen its rules.
      practice = { awaiting: true, waiting: false, bots: rules[table].state.seats.filter(p => p?.bot).length }; practiceRest = saved();
      mine = j; pose(); sync(table);
    };
    const movedChips = hand => hand.paid !== hand.bet;
    const award = (i, s) => {
      let collected = false, ownWin = false;
      for (let j = 0; j < s.seats.length; j++) {
        const player = s.seats[j];
        if (!player) continue;
        if (player.hands.some(movedChips) || player.extras?.some(movedChips)) collected = true;
        if (player.bot) continue;
        const profit = R.paid(player) - R.staked(player);
        if (profit > 0) {
          if (j === mine) ownWin = true;
          won(i, player.name, profit, j === mine);
        }
      }
      sound(ownWin ? "win" : collected ? "pot" : "chip");
    };
    // Count only fresh stakes, once per snapshot even when the practice bots bet together. Moving wagers
    // into hands at the deal, topping up a stack and getting paid never put new chips on the felt.
    const wagers = (s, before) => {
      const count = BL.pokerChips.betCount;
      let n = 0;
      for (let j = 0; j < s.seats.length; j++) {
        const p = s.seats[j], was = before.seats[j];
        if (!p || !was || p.name !== was.name) continue;
        if (s.phase === "bets") {
          n += count(p.wager - was.wager, true);
          for (let k = 0; k < R.SIDES.length; k++) n += count((p.sides?.[k] || 0) - (was.sides?.[k] || 0), true);
        } else {
          for (let k = 0; k < p.hands.length; k++) n += count(p.hands[k].bet - (was.hands[k]?.bet || 0), true);
          for (let k = was.extras?.length || 0; k < (p.extras?.length || 0); k++) n += count(p.extras[k].bet, true);
        }
      }
      if (n) sound("bet", n);
    };
    const changes = (i, s, before) => {
      if (!before || before.phase === "result" || table !== i) return;
      if (!document.hidden && s.round === before.round && s.version > before.version) wagers(s, before);
      if (s.phase !== "result") return;
      if (models[i].dealer.busy) pendingWin = s;
      else award(i, s);
    };
    const sync = (i, checkpoint = false) => {
      const before = views[i];
      if (practice?.next && i === table && rules[i].setRules(practice.next)) { practice.bots = rules[i].setBots(practice.next.bots, botName(i)); practice.next = null; }
      views[i] = rules[i].snapshot(); revisions[i] = views[i].version;
      models[i].sync(views[i], checkpoint || (calm() ? "calm" : false)); directoryAt(i);
      if (i === table && !link && !checkpoint) changes(i, views[i], before);
      if (i === table) { if (mine >= 0 && !link) save(practiceRest + views[i].seats[mine].stack); paint(); }
    };
    // (`back`: to the chair the table kept for the visitor since their last page went, or not at all)
    const open = (i, chair=-1, check=null, back=false) => {
      if (table >= 0) { if (i !== table) hud.toast("Leave your blackjack table first."); return false; }
      if (!places[i] || !allowed(false,i)) return false;
      if (!BL.net.state.me && !secure && !(offered() && chair < 0)) { hud.toast("Secure shuffling is unavailable in this browser."); return false; }
      if (BL.net.state.me && !BL.gameNet.offers("blackjack")) { hud.toast("Live blackjack is unavailable on this server."); return false; }
      fold(portraitTray.matches); recap.hidden = true; chosen = false; recap.open = false; settled = null; displayedRound = -1;
      stopRail(); notifiedRound = notifiedPart = -1; table = i; request = chair; seatCheck = check; checkingSeat = false; glance = glanceYaw = glancePitch = 0; account = presence(); mode = BL.pokerSeated.savedView(); yaw = pitch = 0;
      const token = ++epoch;
      prompt.hidden = true; nearby = -1; panel.hidden = false; showSeatTab(true); hud.tooltip.hide();
      pilot.endLook(); pilot.controls.reset(); pilot.setActive(false);
      if (account || offered() && summaries[i] && chair < 0) {
        link = BL.gameNet.open("blackjack", places[i].name || "blackjack-" + (i+1), { keep: () => mine >= 0, state: m => {
          if (dead || !m.s?.game) return;
          if (token !== epoch) {
            const old = departures.get(token);
            if (!old) return;
            if (m.s.seat < 0 && !m.s.pending) { departures.delete(token); old.close(); cashReturned(); }
            else if (m.s.seat >= 0 && !m.s.leaving) old.send({ t: "leave" });
            return;
          }
          const previous = live; live = m.s; busy = false; mine = live.seat;
          if (back && mine < 0) { close(); hud.toast("Your held seat was let go. Your chips are back with you."); return; }
          back = false; pose();
          models[i].sync(live.game, document.hidden || !previous || previous.game.version > live.game.version || (calm() ? "calm" : false));
          directoryAt(i);
          if (checkingSeat) {
            checkingSeat = false;
            if (mine < 0 && !live.pending) movedSeat();
          }
          changes(i, live.game, previous?.game);
          if (request >= 0) { const j = request; request = -1; if (live.leaving) send({ t: "sit", seat: j }); else if (mine < 0) { if (!R.canTake(live.game,j,false)) movedSeat(); else sit(j,seatCheck); } }
          paint();
        } });
      } else {
        // The host of a practice table sits down before its first wager. Discard the old bots-only exhibition.
        if (chair >= 0) {
          sit(chair,check);
        }
      }
      paint(); panel.focus({preventScroll:true}); return true;
    };
    const resetDemo = i => {
      const t = R.create(!!places[i].y);
      t.setBots(2, botName(i));
      rules[i] = t; sync(i, true);
    };
    const close = (lose = false) => {
      invitation = null; seatOffer.hidden = true; if (table >= 0) models[table].markChair(-1);
      hideCallout(); calledRound = -2; unreserve();
      if (table < 0 || closing) return;
      if (pad) { pad.visible = false; pad = null; }
      closing = true; const token = epoch++;
      for (const d of [rulesDialog, leaveDialog]) if (d.open) d.close();
      const i = table, j = mine;
      if (link) {
        if ((j >= 0 || busy || live?.pending) && account === presence() && !link.refused) {
          departures.set(token, link); link.send(lose ? { t: "leave", forfeit: true } : { t: "leave" }); held = j >= 0 ? { token, seat: i * R.SEATS + j } : null;
        } else link.close();
      }
      else if (j >= 0) {
        const t = rules[i];
        if (lose) t.forfeit(j, clock);
        t.withdraw(j);
        let left = t.state.seats[j].stack;
        while (!t.leave(j)) {
          if (t.state.turn === j) t.act(j, "stand", t.state.due, false);
          else t.step(t.state.due);
          left = t.state.seats[j].stack;
        }
        save(practiceRest + left); practice = null; practiceRest = 0;
      }
      if (j >= 0) {
        const p = places[i], s = F.hallSeats[j];
        clear.x = p.x+s.x+s.nx*1.35; clear.z = p.z+s.z+s.nz*1.35;
        if (!p.y) PM.nearestClear(clear.x, clear.z, avatar, clear);
        Object.assign(avatar.root.position, { x: clear.x, y: (p.y || 0) + avatar.baseY, z: clear.z });
        if (avatar.blackjackSign) { BL.pokerTells.settle(avatar); avatar.blackjackSign = false; }
        PM.standPose(avatar); turnHead(avatar,0,0);
      }
      const wasLive = !!link; pendingWin = null; glance = glanceYaw = glancePitch = 0; checkingSeat = false;
      link = live = null; busy = false; table = mine = request = -1; faces.clear(); for (const row of playerRows) row.key = ""; closing = false; lastLink = "";
      panel.hidden = true; showSeatTab(false);
      pilot.controls.reset(); pilot.setActive(true); if (!wasLive && j >= 0) resetDemo(i); else sync(i, wasLive); balanceChanged();
    };
    const command = a => {
      const s = current(); if (!s || mine < 0 || models[table].dealer.busy) return;
      const at = clock, n = amount;
      if (a === "bet" && (confirmBet.disabled || s.phase !== "bets") || a === "refill" && refill.disabled) return;
      if (a !== "bet" && a !== "refill" && !may(a)) return;
      if (a === "insure" || a === "decline") {
        if (link) send({ t: "insure", take: a === "insure", v: s.version }); else rules[table].insure(mine, a === "insure", at);
        if (!link) sync(table);
        return;
      }
      if (link) { send(a === "bet" ? { t: a, n, v: s.version, round: s.round, sides: sideBets() } : a === "refill" ? { t: a } : { t: "act", a, v: s.version }); return; }
      const t = rules[table];
      if (a === "refill") topUp();
      else if (a === "bet") { if (t.bet(mine, n, at, sideBets())) t.botsBet(at); }
      else t.act(mine, a, at);
      sync(table);
    };
    const shortcuts = { h: "hit", s: "stand", d: "double", p: "split", r: "surrender", i: "insure", n: "decline" };
    const submitAmount = e => {
      if (e.key !== "Enter" && e.key !== "Escape" || e.isComposing) return;
      e.preventDefault(); e.stopPropagation(); typed.blur();
      if (e.key === "Enter") command("bet");
    };
    typed.addEventListener("keydown", submitAmount);
    const key = e => {
      if (e.key.toLowerCase() === "g" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.target !== typed && mine >= 0 && mode === "first") {
        e.preventDefault(); setGlance((glance+1)%3); return true;
      }
      if (e.key === "Escape" && glance) { e.preventDefault(); setGlance(0); return true; }
      if (e.key === "Escape") { e.preventDefault(); leave(); return true; }
      // − and + lower and raise the bet by the table's least, while bets are open.
      const nudge = e.key === "-" || e.key === "_" ? -1 : e.key === "=" || e.key === "+" ? 1 : 0;
      if (nudge && !e.metaKey && !e.ctrlKey && !e.altKey && e.target !== typed && !slider.disabled) { const l = limits(); if (l) { e.preventDefault(); setAmount(amount + nudge * l.min); return true; } }
      // 1 to 4: Min, ½, 2× and Max, as their buttons.
      const size = { 1: "min", 2: "half", 3: "double", 4: "max" }[e.key];
      if (size && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.target !== typed && !slider.disabled) { const l = limits(); if (l) { e.preventDefault(); sizeTo(size, l); return true; } }
      if (e.key.toLowerCase() === "b" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.target !== typed && mine >= 0) { e.preventDefault(); command("bet"); return true; }
      const s = current(), move = shortcuts[e.key.toLowerCase()];
      if (move && !busy && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.target !== typed &&
          mine >= 0 && may(move)) { e.preventDefault(); command(move); }
      return true;
    };
    // A bet size (`data-bj-size`, or 1 to 4 on the keys): the least, half, double or the most.
    const sizeTo = (kind, l) => setAmount(kind === "min" ? l.min : kind === "max" ? l.max : kind === "half" ? amount / 2 : amount * 2);
    const click = e => {
      const side = e.target.closest("[data-bj-side]");
      if (side) { if (!side.disabled) { const k = Number(side.dataset.bjSide); sidesOn[k] = !sidesOn[k]; showAmount(); } return; }
      const picked = e.target.closest("[data-bj-size],[data-bj-rule],[data-bj-bots],[data-bj-view]");
      if (picked) {
        const d = picked.dataset, l = limits();
        if (d.bjSize && l) sizeTo(d.bjSize, l);
        else if (d.bjRule) {
          draft[d.bjRule] = Number(picked.value);
          showRules();
        } else if (d.bjBots) { draft.bots = BL.math.clamp(draft.bots + Number(d.bjBots), 0, R.BOTS_MAX); showRules(); }
        else if (d.bjView) { glance = glanceYaw = glancePitch = 0; mode = d.bjView; BL.pokerSeated.saveView(mode); showOptions(); paint(); }
        return;
      }
      const voice = e.target.closest("[data-rail-voice]");
      if (voice) { marks.press(voice); return; }
      const b = e.target.closest("[data-bj]"); if (!b || b.disabled) return;
      const a = b.dataset.bj, i = Number(b.dataset.index);
      if (a === "invite") {
        const seat = offeredSeat(), host = live?.game?.seats[mine], to = Number(invitePeer.value);
        if (seat < 0 || !host?.person || !BL.net.remotes.has(to)) { inviteOptions(); return; }
        if (!BL.net.inviteChair(to, places[table].y ? 7+table-R.TABLES : table, seat, host.person, live.game.rules.min)) hud.toast("Reconnect to invite a friend.");
        return;
      }
      if (a === "accept-chair") {
        if (chairAvailable()) sit(invitation.seat, { open: true, friend: invitation.friend, pair: false });
        else paintChair();
        return;
      }
      if (a === "leave-stay") { leaveDialog.close(); return; }
      if (a === "leave-confirm") { leaveDialog.close(); if (forfeit()) close(true); return; }
      if (a === "rules-open") { openRules(false); return; }
      if (a === "rules-done") { startRules(); return; }
      if (a === "rules-cancel") { leaveRules(); return; }
      if (a === "fold") {
        fold(!b.closest(".poker-players").hasAttribute("data-closed")); return;
      }
      if (a === "sound") { tableAudio.toggleTableSounds(); showOptions(); return; }
      if (a === "pulse") {
        pulse = !pulse;
        try { localStorage.setItem(pulseKey, pulse ? "1" : "0"); } catch {}
        showOptions(); return;
      }
      if (a === "watch" || a === "sit") approach(a === "sit");
      else if (a === "seat") sit(i);
      else if (a === "leave") leave();
      else if (a === "own-cards" || a === "upcard" || a === "free-look") { setGlance(a === "own-cards" ? 1 : a === "upcard" ? 2 : 0); showOptions(); }
      else command(a);
    };
    for (const el of [panel,prompt,rulesDialog,seatOptions,leaveDialog]) el.addEventListener("click", click);
    rulesDialog.addEventListener("cancel", cancelRules); hud.dismissOutside(leaveDialog, () => leaveDialog.close());
    const sitPrompt = prompt.querySelector('[data-bj="sit"]');
    const approach = sitDown => nearby >= 0 && (!sitDown || !sitPrompt.hidden) && open(Math.floor(nearby / R.SEATS), sitDown ? nearby % R.SEATS : -1);
    const step = (dt, canWalk, elapsed, compact) => {
      const invited = takeInvite?.();
      if (invited && (invited.table < R.TABLES || invited.table >= 7)) {
        waitingInvite = invited.table >= 7 ? { ...invited, table: R.TABLES+invited.table-7 } : invited;
        if (mine >= 0 || table >= 0 && table !== waitingInvite.table) hud.toast("Your chair invitation will open when you leave this table.");
        else if (table < 0) allowed(false,waitingInvite.table);
      }
      if (waitingInvite && mine < 0 && (table < 0 || table === waitingInvite.table) && presence() && (table === waitingInvite.table || allowed(true,waitingInvite.table))) {
        const offer = waitingInvite; waitingInvite = null;
        if (table === offer.table || open(offer.table)) { invitation = offer; paintChair(); }
      }
      clock += dt*1000;
      if (calloutUntil && clock >= calloutUntil) hideCallout();
      if (table >= 0 && account !== presence()) close();
      followFloor();
      for (const [token, old] of departures) if (old.refused) { departures.delete(token); old.close(); cashReturned(); }
      const p = avatar.root.position, next = canWalk && table < 0 ? nearChair(places,p.x,p.z,avatar.bodyRadius+.94,p.y-avatar.baseY) : -1;
      if (next !== nearby) {
        nearby = next; prompt.hidden = next < 0;
        if (next >= 0) prompt.querySelector("p").textContent = (places[Math.floor(next/R.SEATS)].label || "Blackjack " + (Math.floor(next/R.SEATS)+1)) +
          " · Seat " + (next%R.SEATS+1);
      }
      if (next >= 0) {
        const i = Math.floor(next/R.SEATS), state = railAt === i && railView || summaries[i] || lobby[i] || views[i];
        // (the visitor's own chair, still held for them, is theirs to sit back down in)
        const own = held?.seat === next && departures.has(held.token) || !!BL.net.state.me && lobby[i]?.seats[next%R.SEATS]?.login === BL.net.state.me.login;
        const taken = !own && !R.canTake(state,next%R.SEATS,state === views[i]);
        if (sitPrompt.hidden !== taken) sitPrompt.hidden = taken;
      }
      for (let i = 0; i < places.length; i++) {
        const dealer = models[i].dealer, changed = dealer.changed, cards = dealer.cards, riffles = dealer.riffles, landed = dealer.landed;
        const distance2 = (camera.position.x - places[i].x) ** 2 + (camera.position.z - places[i].z) ** 2;
        const focused = i === table || i === railAt;
        models[i].chipDetail(compact && !focused && distance2 > 14*14);
        const advance = dealerStep(BL.pokerTableHud.tables.length + i, dt, elapsed, distance2, focused);
        if (advance) dealer.update(advance, !focused && distance2 > 25 * 25);
        if (i === table) {
          if (dealer.cards !== cards) sound("card");
          if (dealer.riffles !== riffles) sound("riffle");
          if (changed !== dealer.changed) paint();
          if (pendingWin && !dealer.busy) {
            const result = pendingWin; pendingWin = null; award(i, result);
          }
          // Early settlements (a bust, surrender or side bet) also have a hand sliding chips across the felt.
          if (dealer.landed !== landed) sound("chip", dealer.landed - landed);
        }
        if (!secure || link && i === table || summaries[i] && i !== table) continue;
        const t = rules[i];
        if (table !== i && Math.abs(p.x-places[i].x) + Math.abs(p.z-places[i].z) > 30) continue;
        if (t.state.phase === "bets" && !t.state.due && (table !== i || mine < 0)) t.botsBet(clock);
        t.step(clock);
        if (t.state.version !== revisions[i]) sync(i);
      }
      if (table >= 0) {
        const s = current(), heard = link && mine >= 0 ? BL.net.state.tableListeners : 0;
        if (heard !== listening) { listening = heard; paint(); }
        const dealer = models[table].dealer;
        if (mine >= 0 && s?.turn === mine && s.phase === "players" && !dealer.busy && dealer.invited(s) &&
            (!link || link.state === "live" && !live.pending && !live.leaving) &&
            (notifiedRound !== s.round || notifiedPart !== s.part)) {
          notifiedRound = s.round; notifiedPart = s.part;
          if (!document.hidden) {
            tableAudio.dealerTurnSound();
            if (pulse) BL.gamepad.rumble(.12, .24, 85);
          }
        }
        // The clock: the player's turn in green, the rest of the table's in its quieter colours, as at a poker table.
        const due = !dealer.busy && s?.due && (s.phase === "players" || s.phase === "insurance" || s.phase === "bets" && !(link ? live?.setup : practice)?.awaiting) ? s.due : 0;
        // (a turn's clock runs on past its seconds for the cards still in the air)
        const left = due ? BL.math.clamp(due - (link ? link.serverNow() : clock), 0, s.phase === "players" ? s.rules.act * 1000 : Infinity) : 0, secs = Math.ceil(left/1000);
        if (due !== shownDue) { shownDue = due; span = Math.max(1, left); timer.toggleAttribute("data-off", !due); timer.dataset.stage = s?.phase === "bets" && (mine < 0 || s.seats[mine]?.wager) ? "deal" : s?.phase === "bets" || s?.turn === mine || s?.phase === "insurance" && s.seats[mine]?.insure === null ? "green mine" : "green"; shownSeconds = -1; }
        if (due && secs !== shownSeconds) { shownSeconds = secs; timerNum.textContent = secs + "s"; timerBar.style.transform = "scaleX(" + (left/span).toFixed(2) + ")"; }
      }
      if (link && link.state !== lastLink) { lastLink = link.state; if (lastLink !== "live") busy = chosen = false; paint(); }
      if (!document.hidden && !BL.net.idle && Date.now() >= lastPoll && offered() && !polling) {
        lastPoll = Date.now() + 60000; poll();
      }
    };
    const poll = async () => {
      polling = true;
      const who = presence(), roof=roofDirectory && !!who, start=roof ? R.TABLES : 0, end=roof ? places.length : R.TABLES;
      const stale = () => dead || who !== presence() || roof !== (roofDirectory && !!who) || !offered();
      try {
        // (the island's room reads the hall's for everyone in it, room-feeds.js)
        let data = roof ? null : await BL.roomFeeds?.read("blackjack", 45000);
        // The room can take seconds to answer: ask the Worker only for whoever is still here.
        if (stale()) return;
        if (!data) {
          const res = await fetch("/api/games/blackjack" + (roof ? "?seating=high-rollers" : who ? "?seating=1" : ""));
          if (!res.ok) throw new Error("directory unavailable");
          data = await res.json();
        }
        if (stale() || !data.venues) return;
        for (let i = start; i < end; i++) {
          const state = data.venues[places[i].name || "blackjack-"+(i+1)];
          const wasHosted = !!summaries[i]; lobby[i] = state || null;
          summaries[i] = state?.seats?.some(s => s && !s.bot) ? state : null;
          if (i !== table && (i !== railAt || !summaries[i]) && (summaries[i] || wasHosted)) models[i].sync(summaries[i] || views[i], true);
          directoryAt(i);
        }
      } catch {
        if (!dead && who === presence()) for (let i=start;i<end;i++) { lobby[i] = null; directoryAt(i); }
      } finally { polling = false; }
    };
    const remotePose = (cave,rec,dt) => {
      const chair = nearChair(places,rec.x,rec.z,.3,rec.y);
      if (chair < 0 || !cave.root.visible) return false;
      const i = Math.floor(chair/R.SEATS), j = chair % R.SEATS;
      masks[i] |= 1 << j; PM.sitPose(cave); models[i].dealer.poseSignal(cave,j);
      // Their page sends the standard hip; a sitter short of the rail sits up on the chair's booster here too.
      const lift = PM.seatLift(cave);
      if (lift > 0) { cave.root.position.y = (places[i].y || 0) + PM.tableSitY(cave); remoteLift[chair] = lift; }
      // Their head as they turn it, over a hand signal's nod, eased from where it was drawn last (as at a poker table).
      const v = rec.visual, e = 1 - Math.exp(-10*dt), k = chair*2;
      remoteHead[k] += ((v ? v[0]/100 : 0)-remoteHead[k])*e; remoteHead[k+1] += ((v ? v[2]/100 : 0)-remoteHead[k+1])*e;
      turnHead(cave,remoteHead[k],remoteHead[k+1]); return true;
    };
    // Gallery starts cannot see the casino chairs. Assemble the same cast
    // one seat per frame on the way up. If the camera jumps straight to
    // the hall, fill all remaining chairs before that first visible draw.
    const build = { left: 0 };
    let galleryStart = false;
    const figures = (below = false, ascending = false) => {
      build.left = !galleryStart ? 1 : !below ? Infinity : ascending ? 1 : 0;
      for (let i=0;i<places.length;i++) models[i].figures(table === i ? mine : -1, masks[i], build, ghostOf);
      if (galleryStart && (!below || build.left > 0)) galleryStart = false;
      for (let k=0;k<remoteLift.length;k++) {
        const b = models[(k / R.SEATS) | 0].chairs[k % R.SEATS].booster;
        if (b === pad) continue;
        b.visible = remoteLift[k] > 0;
        if (b.visible) b.scale.y = remoteLift[k];
      }
      masks.fill(0); remoteLift.fill(0);
    };
    const inPlay = () => {
      const s = current(), p = s?.seats[mine];
      if (!p) return 0;
      return p.stack + (s.phase === "result" ? p.wager : R.staked(p));
    };
    const skipped = () => {
      if (link && live) { models[table].sync(live.game, true); paint(); }
      if (railAt >= 0 && railView) models[railAt].sync(railView, true);
    };
    return { floor(high) { if(roofDirectory!==high){roofDirectory=high; lastPoll=0; directory.floor(high);} }, open, close, observe, step, skipped, pose, remotePose, figures, startBelow() { galleryStart = true; }, view, approach, inPlay, key,
      paintGameplay, back: i => allowed(true, i) && open(i, -1, null, true),
      /** Until when (ms on the server's clock) the chair `j` at table `i` is held for a player whose page went, 0 for none. */
      heldUntil: (i, j) => (i === table && link ? live?.game : i === railAt && railView || summaries[i])?.seats[j]?.held || 0,
      get rest() { return link ? live?.rest ?? -1 : practiceRest; }, get afar() { return live?.afar || 0; }, get given() { return live?.given ?? -1; }, get active() { return table >= 0; }, get table() { return table; }, get seat() { return mine; }, people, get nearby() { return nearby; },
      accountChanged() { if (directoryAccount !== presence()) waitingInvite = null; if (table >= 0 && account !== presence()) close(); if (directoryAccount !== presence()) {
        stopRail(); directoryAccount = presence(); lobby.length = 0; summaries.length = 0; lastPoll = 0;
        for (let i=0;i<places.length;i++) directoryAt(i);
      } },
      orbit(dx, dy) {
        if (glance) setGlance(0);
        yaw -= dx*.004;
        pitch = BL.math.clamp(pitch + (mine >= 0 && mode === "first" ? -dy : dy)*.004, -.65, .65);
      },
      dispose() { offFaces(); unsubInviteRoster(); stopRail(); close(); marks.dispose(); dead = true;
        rowsResized.disconnect(); for (const kind of ["wheel", "touchstart", "keydown"]) rowList.removeEventListener(kind, letGo); for (const old of departures.values()) old.close(); departures.clear(); directory.dispose(); endEdit(); slider.removeEventListener("input",slideAmount); typed.removeEventListener("keydown",submitAmount);
        typed.removeEventListener("focus",focusAmount); typed.removeEventListener("blur",blurAmount); prompt.hidden = panel.hidden = true; showSeatTab(false); for (const el of [panel,prompt,rulesDialog,seatOptions,leaveDialog]) el.removeEventListener("click", click); rulesDialog.removeEventListener("cancel", cancelRules); measure?.disconnect(); } };
  };
  BL.blackjackTable = { create, nearChair };
})();
