(() => {
  "use strict";
  const BL = window.BL, R = BL.pokerRules;
  const chips = n => BL.pokerPrefs.chips(n);
  const leaveWarning = (mine, playing, room = false, event = false) => {
    let warning = "";
    if (playing && mine?.inHand) {
      const bet = mine.totalBet, stake = chips(bet) + (bet === 1 ? " chip" : " chips");
      if (mine.folded) warning = bet ? "You’ve already folded. The " + stake + " you bet will stay in the pot. " : "You’ve already folded. ";
      else {
        warning = mine.stack === 0 ? "Leaving folds your all-in hand. " : "Leaving folds your hand. ";
        warning += bet ? "You’ll lose the " + stake + " you’ve bet and give up any chance to win the pot. " : "You haven’t bet any chips yet. ";
      }
    }
    const cash = mine && mine.stack === 0 && !mine.rack ? "You have no unbet chips at this table." : room ? "This room’s chips stay here." : "Your unbet chips return to your balance.";
    return warning + "Your seat opens immediately." + (event ? "" : " " + cash);
  };
  const streetName = { waiting: "Waiting for players", preflop: "Pre-flop", flop: "Flop", turn: "Turn", river: "River", reveal: "Opening showdown", showdown: "Hand complete" };
  const fairName = { keys: "Preparing private keys", shuffle: "Shuffling & checking proofs", ack: "Agreeing on the deck", hole: "Dealing private cards", board: "Opening community cards", showdown: "Checking showdown", betting: "Shuffle checked · hand in play", complete: "Completed hand record checked", aborted: "Hand canceled · chips refunded", idle: "Waiting for a shared hand", failed: "Verification stopped · actions disabled" };
  // Pot sizing includes the call before calculating the raise, and returns a
  // street TOTAL. The rules remain the authority for short all-ins and reopening.
  const betAmount = (s, preset) => {
    const l = s.legal; if (!l?.canRaise) return null;
    const floor = Math.min(l.min, l.max);
    let amount = floor;
    if (preset === "all") amount = l.max;
    else if (preset === "third" || preset === "half" || preset === "threeQuarter" || preset === "pot") {
      const fraction = preset === "third" ? 1 / 3 : preset === "half" ? 0.5 : preset === "threeQuarter" ? 0.75 : 1;
      amount = s.currentBet + Math.round((s.pot + l.call) * fraction);
    }
    return BL.pokerRules.snapBet(amount, floor, l.max, l.step || 1);
  };
  // With the visitor's choice to hold Fold (the Ember Den's settings, `pokerPrefs` holdFold, off until they turn it on),
  // Fold on their own turn is a press held FOLD_HOLD_MS, the button filling left to right as it is held, so a
  // stray click never throws a hand away: letting go first folds nothing, and a click or Enter on its own does nothing
  // then. Off the turn the button is left to its click (Check/Fold chosen ahead). `turn()` says whether it is the
  // visitor's turn, `fold()` folds; a hold the turn ends under stops empty. Nothing runs but while a press is held.
  // A table's key for Fold (F) holds it the same way: `press()` on its keydown, `release()` on its keyup. With the hold
  // off, Fold and F fold at once.
  const FOLD_HOLD_MS = 700;
  const holdToFold = (button, onTurn, fold) => {
    const turn = () => BL.pokerPrefs.state.holdFold && onTurn();
    let start = -1, frame = 0, pointer = null, byKey = false;
    const paint = k => {
      if (k > 0) button.style.setProperty("--fold-hold", (k * 100).toFixed(1) + "%"); else button.style.removeProperty("--fold-hold");
      if (button.hasAttribute("data-fold-hold") !== k > 0) button.toggleAttribute("data-fold-hold", k > 0);
    };
    const stop = () => { if (frame) cancelAnimationFrame(frame); frame = 0; start = -1; pointer = null; byKey = false; paint(0); };
    const tick = now => {
      frame = 0; if (start < 0) return;
      if (button.disabled || !turn()) { stop(); return; }
      const k = Math.min(1, (now - start) / FOLD_HOLD_MS); paint(k);
      if (k >= 1) { stop(); button.blur(); fold(); } else frame = requestAnimationFrame(tick);
    };
    const begin = () => { start = performance.now(); paint(0.001); frame = requestAnimationFrame(tick); };
    const down = e => {
      if (e.button !== 0 || button.disabled || !turn() || start >= 0) return;
      e.preventDefault(); pointer = e.pointerId; try { button.setPointerCapture(pointer); } catch { /* the press already ended */ }
      begin();
    };
    const up = e => { if (pointer !== null && e.pointerId === pointer) stop(); };
    const keyDown = e => {
      if (e.key !== " " && e.key !== "Enter") return;
      if (!turn() || button.disabled) return;
      e.preventDefault(); e.stopPropagation(); if (!e.repeat && start < 0 && pointer === null) begin();
    };
    const keyUp = e => { if ((e.key === " " || e.key === "Enter") && pointer === null && start >= 0) { e.preventDefault(); stop(); } };
    const click = e => { if (turn()) { e.preventDefault(); e.stopImmediatePropagation(); } };
    const menu = e => { if (start >= 0) e.preventDefault(); };
    button.addEventListener("pointerdown", down); button.addEventListener("pointerup", up); button.addEventListener("pointercancel", up);
    button.addEventListener("lostpointercapture", up); button.addEventListener("keydown", keyDown); button.addEventListener("keyup", keyUp);
    button.addEventListener("blur", stop); button.addEventListener("click", click); button.addEventListener("contextmenu", menu);
    return {
      stop,
      press() { if (start >= 0 || button.disabled || !turn()) return; byKey = true; begin(); },
      release() { if (byKey) stop(); },
      get holding() { return start >= 0; },
      dispose() {
        stop();
        button.removeEventListener("pointerdown", down); button.removeEventListener("pointerup", up); button.removeEventListener("pointercancel", up);
        button.removeEventListener("lostpointercapture", up); button.removeEventListener("keydown", keyDown); button.removeEventListener("keyup", keyUp);
        button.removeEventListener("blur", stop); button.removeEventListener("click", click); button.removeEventListener("contextmenu", menu);
      }
    };
  };
  // Three chip stacks under the pot number, each at most eight chips high.
  const potChips = (pot, out) => {
    out[0] = pot > 0 ? Math.min(8, Math.ceil(pot / 25)) : 0;
    out[1] = pot > 0 ? Math.min(8, Math.floor(pot / 200)) : 0;
    out[2] = pot > 0 ? Math.min(8, Math.floor(pot / 1600)) : 0;
    return out;
  };
  // A pre-action (`{ kind, hand, phase, bet }`, the bet as it stood when ticked) against the table now: "void" when the
  // hand or street moved on, when the bet changed for Check, Call Any or a raise (Check/Fold never puts a chip in, so it
  // keeps), or when Check comes to a turn facing a bet; "keep" until the visitor's turn; else what to send: "fold", or
  // "call", which checks when nothing is owed, or "raise" for a raise (`amount`, the street total chosen ahead in the
  // seated 3D view), void when the turn does not allow that amount.
  const preDecision = (pre, s) => {
    if (s.hand !== pre.hand || s.phase !== pre.phase || pre.kind !== "checkFold" && s.currentBet !== pre.bet) return "void";
    if (!s.legal) return "keep";
    if (pre.kind === "raise") return s.legal.canRaise && pre.amount >= Math.min(s.legal.min, s.legal.max) && pre.amount <= s.legal.max ? "raise" : "void";
    if (pre.kind === "check") return s.legal.check ? "call" : "void";
    return pre.kind === "checkFold" && !s.legal.check ? "fold" : "call";
  };
  // The chip stacking style's key: the four styles before #957's three were kept under OLD_CHIP_KEY, dropped unread, so
  // an old choice falls back to the default.
  const CHIP_KEY = "ooga-poker-chip-style", OLD_CHIP_KEY = "ooga-poker-chips";
  // Auto refill (the Options pane): out of chips once a hand ends, the seat refills by itself. This browser's choice.
  const REFILL_KEY = "ooga-poker-auto-refill";
  // Auto top up (the same pane): brought back up to the table's starting stack after every hand. This browser's choice.
  const TOPUP_KEY = "ooga-poker-auto-top-up";
  // A chip shuffle's clicks and taps (poker-chip-shuffle.js), from every seat heard, none closer than SHUFFLE_GAP, and
  // never taking the last SHUFFLE_SPARE of the table's voices, which the dealer's and the players' own sounds keep.
  const SHUFFLE_GAP = 0.012, SHUFFLE_SPARE = 3;
  // Table sounds (the Options pane), this browser's choice: on, they start with the next press or key, the gesture a
  // browser wants before it plays sound.
  const SOUND_KEY = "ooga-poker-table-sound";
  // A practice table's Auto deal (the Options pane), this browser's choice; the scene reads it as the visitor sits.
  const AUTO_KEY = "ooga-poker-auto-deal";
  const position = (seat, own) => (seat - Math.max(0, own) + R.SEATS) % R.SEATS;
  // The table highlights and the terrace use the same five, even when several picks tie.
  // Bits 0 and 1 are the hole cards, the next five the board in deal order.
  const showdownFive = (s, i) => {
    if (!s.result?.revealed || s.board.length !== 5 || !s.board.every(Number.isInteger)) return null;
    const p = s.seats[i];
    if (!p?.inHand || p.folded || p.cards.length !== 2 || !p.cards.every(Number.isInteger)) return null;
    const all = p.cards.concat(s.board);
    let best = -1, mask = 0;
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 4; b++) for (let c = b + 1; c < 5; c++)
      for (let d = c + 1; d < 6; d++) for (let e = d + 1; e < 7; e++) {
        const score = R.evaluate([all[a], all[b], all[c], all[d], all[e]]).score;
        if (score > best) { best = score; mask = (1 << a) | (1 << b) | (1 << c) | (1 << d) | (1 << e); }
      }
    return { seat: i, score: best, mask, cards: all.filter((_, j) => mask & (1 << j)) };
  };
  // Only public, revealed winners contribute highlights. The board shows their union for split and side pots.
  const winningCards = s => {
    const masks = new Uint8Array(R.SEATS), winners = new Set(); let board = 0;
    if (!s.result?.revealed) return { board, seats: masks };
    for (const pot of s.result.pots) if (!pot.refund) for (const i of pot.winners) winners.add(i);
    for (const i of winners) {
      const five = showdownFive(s, i);
      if (five) { masks[i] = five.mask & 3; board |= five.mask >> 2; }
    }
    return { board, seats: masks };
  };
  const resultText = s => {
    if (!s.result) return "";
    const lines = [];
    for (let i = 0; i < R.SEATS; i++) {
      if (!s.result.awards[i]) continue;
      const p = s.seats[i], won = s.result.pots.some(pot => !pot.refund && pot.winners.includes(i));
      const rank = won && s.result.revealed && p?.cards.length === 2 && p.cards.every(Number.isInteger) ? R.evaluate(p.cards.concat(s.board)).name : "";
      lines.push(`${s.result.names[i] || `Seat ${i + 1}`} ${won ? "collects" : "receives back"} ${chips(won ? R.won(s.result, i) : s.result.awards[i])}${rank ? ` · ${rank}` : ""}`);
    }
    return lines.join(" / ");
  };
  // The Emote button's press reaches the visit's outside-press close before its click: one on either Emote button leaves
  // the menu to the button's own toggle, so that press closes an open menu rather than closing and reopening it. The mark
  // lives for that one press: the close and the button's click each clear it, or the HUD's Escape, which calls the same
  // close, would find it still set and leave the menu open.
  let pressOnEmote = false;
  const notePress = e => { pressOnEmote = e.target instanceof Element && !!e.target.closest('[data-poker="emote"]'); };
  // `emote(id)` sends one of BL.pokerEmotes' ten and answers whether it went; `hud` is the visit's HUD, whose outside
  // presses close the emote menu. Both are optional: without `emote` the Emote buttons never show.
  // `npcAt(table, seat)` says whether a computer opponent's figure sits at a seat (1), or one asked to move after this
  // hand (2), else 0: such a seat's card is the Ask Ooga To Move button. Optional: without it no seat offers it.
  const create = (action, faceFor, emote, hud, npcAt = null) => {
    const el = document.getElementById("poker");
    const fields = Object.create(null);
    for (const node of el.querySelectorAll("[data-poker]")) fields[node.dataset.poker] ??= node;
    const by = name => fields[name];
    const focus = by("focus"), seatRoot = el.querySelector(".poker-seats"), seats = [];
    const era = BL.pokerTableHud.create(el), themes = BL.pokerTableHud.tables;
    const board = by("board"), hand = by("hand"), status = by("status"), notice = by("notice");
    const amount = by("amount"), slider = by("slider"), controls = by("controls"), raiseButton = by("raise");
    const presets = Array.from(el.querySelectorAll("[data-poker-size]"));
    const seatPlan = by("seat-plan"), planNote = by("plan-note"), planPost = by("plan-post"), planWait = by("plan-wait"), planBack = by("plan-back");
    const botAdd = el.querySelector('[data-poker-action="bot-add"]'), botRemove = el.querySelector('[data-poker-action="bot-remove"]');
    const preRoot = by("pre"), preButtons = Array.from(preRoot.querySelectorAll("[data-pre]"));
    // (the visitor's settings stand in the Ember Den tab, outside #poker; the 2D view's Options borrows them)
    const settings = document.querySelector('[data-den-page="settings"]');
    const auto = settings.querySelector('[data-poker-option="auto"]'), sound = settings.querySelector('[data-poker-option="sound"]');
    const autoRefill = settings.querySelector('[data-poker-option="refill"]');
    // Hear spectators (the Options pane): voice.js keeps the choice.
    const hearRail = settings.querySelector('[data-poker-option="rail"]');
    hearRail.checked = BL.voice.stats.rail;
    const autoTopUp = settings.querySelector('[data-poker-option="topup"]');
    try { autoTopUp.checked = localStorage.getItem(TOPUP_KEY) === "1"; } catch {}
    try { autoRefill.checked = localStorage.getItem(REFILL_KEY) === "1"; } catch {}
    // The visitor's chip stacking style (poker-chips.js), kept in this browser; the scene seats the visitor with it.
    const chipPicks = Array.from(settings.querySelectorAll("[data-poker-chips]"));
    let chipStyle = 0;
    // A hosted live table's rules, as its host chooses them in `rules` (the dialog the scene opens when the visitor
    // becomes the host, and Table rules after): `draft` holds the choice until Play with these rules sends it.
    const rulesDialog = by("rules"), rulesPicks = Array.from(rulesDialog.querySelectorAll("[data-rules-blinds],[data-rules-act],[data-rules-stack],[data-rules-pace],[data-rules-private],[data-rules-game],[data-rules-rebuys],[data-rules-every]")), rulesStart = by("rules-start");
    const rulesLess = rulesDialog.querySelector('[data-rules-bots="-1"]'), rulesMore = rulesDialog.querySelector('[data-rules-bots="1"]');
    const draft = { blinds: 0, act: 15, bots: 0, stack: R.BUY_IN, pace: 0, private: false, game: "cash", rebuys: true, every: 10 };
    // (whether the dialog is the first host's, whose table deals its first hand, everyone level, on Play)
    // `rulesMin`: the fewest computer opponents the rules may ask for (a practice table, which no other person can join, needs one).
    // `rulesRoom`: the private room whose table this is (poker-suites.js), which hears the choice itself: live players only, public or private.
    let rulesFirst = false, rulesMin = 0, rulesRoom = null, rulesKept = "", rulesKeptAt = 0;
    // What the visitor sits down with at the stack being chosen: their own chips, up to it.
    // (a private room's chips are its own)
    const mine = () => { if (rulesRoom) return `You sit with ${chips(draft.stack)} of the room’s own chips. `; const have = live ? live.chips : practiceRules ? practiceRules.chips : -1; return have > 0 ? `You sit with ${chips(Math.min(have, draft.stack))} of your ${chips(have)} chips. ` : ""; };
    // A tournament's start: the next time the visitor's clock reads the chosen time, as ms from now (-1 with none chosen).
    // (a tournament's own start, left as it is: past once it waits only for players, never tomorrow's)
    const startKept = () => rulesKept !== "" && rulesStart.value === rulesKept;
    const startIn = () => {
      if (startKept()) return Math.max(0, rulesKeptAt - Date.now());
      const m = /^(\d\d):(\d\d)/.exec(rulesStart.value);
      if (!m) return -1;
      const now = new Date(), at = new Date(now); at.setHours(Number(m[1]), Number(m[2]), 0, 0);
      if (at <= now && now - at < 60000) return 0;
      if (at <= now) at.setDate(at.getDate() + 1);
      return Math.min(86400000, at - now);
    };
    const timeOf = at => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const whenText = wait => {
      if (!wait) return "Starts as soon as two players are in.";
      const at = Date.now() + wait, mins = Math.max(1, Math.round(wait / 60000)), h = Math.floor(mins / 60), left = mins % 60;
      const span = [h ? h + (h === 1 ? " hour" : " hours") : "", left ? left + (left === 1 ? " minute" : " minutes") : ""].filter(Boolean).join(" ");
      return `Starts ${new Date(at).getDate() === new Date().getDate() ? "today" : "tomorrow"} at ${timeOf(at)}, in ${span}. Players can take a seat until then.`;
    };
    const showRules = () => {
      const tourney = draft.game === "tourney", started = !!rulesRoom && !!rulesRoom.game()?.started, have = rulesRoom ? rulesRoom.chips() : -1;
      // (a tournament's buy-in is paid whole, so the host may only ask what they hold)
      const dear = b => tourney && rulesFirst && have >= 0 && Number(b.dataset.rulesStack) > have;
      if (tourney && rulesFirst) {
        let most = 0;
        for (const b of rulesPicks) if (b.dataset.rulesStack && !dear(b)) most = Math.max(most, Number(b.dataset.rulesStack));
        if (most && draft.stack > most) draft.stack = most;
      }
      for (const b of rulesPicks) {
        const d = b.dataset;
        b.setAttribute("aria-pressed", String(d.rulesBlinds !== undefined ? Number(d.rulesBlinds) === draft.blinds : d.rulesStack !== undefined ? Number(d.rulesStack) === draft.stack
          : d.rulesPace !== undefined ? Number(d.rulesPace) === draft.pace : d.rulesPrivate !== undefined ? (d.rulesPrivate === "1") === draft.private
          : d.rulesGame !== undefined ? d.rulesGame === draft.game : d.rulesRebuys !== undefined ? (d.rulesRebuys === "1") === draft.rebuys
          : d.rulesEvery !== undefined ? Number(d.rulesEvery) === draft.every : Number(d.rulesAct) === draft.act));
        // Once a private game is open it stays the kind it is, and a tournament keeps what its players paid in on.
        b.disabled = !!rulesRoom && !rulesFirst && (d.rulesGame !== undefined || tourney && (d.rulesBlinds !== undefined || d.rulesStack !== undefined || d.rulesRebuys !== undefined || d.rulesEvery !== undefined))
          || d.rulesStack !== undefined && dear(b);
      }
      for (const f of rulesDialog.querySelectorAll("[data-rules-room]")) f.hidden = !rulesRoom;
      for (const f of rulesDialog.querySelectorAll("[data-rules-tourney]")) f.hidden = !rulesRoom || !tourney;
      by("rules-blinds-name").textContent = tourney ? "Opening blinds" : "Blinds";
      by("rules-stack-name").textContent = rulesRoom ? tourney ? "Buy-in" : "Largest buy-in" : "Starting stack";
      rulesStart.disabled = started;
      by("rules-done").disabled = tourney && (!rulesStart.value || rulesFirst && have >= 0 && have < draft.stack);
      if (rulesRoom) {
        const wait = startIn();
        by("rules-game-note").textContent = tourney ? "Everyone starts with the same buy-in and plays until one player has every chip. The winner takes the whole pool." : "Sit down and stand up whenever you like.";
        by("rules-start-note").textContent = started ? "The tournament is under way." : wait < 0 ? "Choose when it starts." : whenText(wait);
        by("rules-rebuys-note").textContent = !draft.rebuys ? tourney ? "One buy-in each. Out of chips means out of the tournament." : "One buy-in each. Nobody can add chips or buy in again."
          : tourney ? "A player with no chips left can buy in again during the first three blind levels." : "Players can top up or buy in again between hands.";
      }
      by("rules-access-note").textContent = (rulesFirst ? draft.game === "tourney" ? `Everyone starts with ${chips(draft.stack)} of the room’s own chips. ` : mine() : "") + (draft.private ? "The door locks. Only people you invite can come in, and anyone in the room now can stay." : "The door stays open. Anyone can walk in and take a seat.")
        + (rulesFirst && rulesRoom?.waiting() ? " Another host is waiting: start within a minute, or they set the table up." : "");
      by("rules-bots").textContent = String(draft.bots);
      rulesLess.disabled = draft.bots <= rulesMin; rulesMore.disabled = draft.bots >= BL.pokerCarry.NPC_MAX;
      by("rules-note").textContent = !draft.bots ? "With no computer opponents, the dealer waits for another player to sit down." : rulesFirst ? mine() + (live?.setup?.waiting ? "Another player is waiting: start within a minute, or they set the table up." : "Computer opponents start with the starting stack.") : "Changes start with the next hand. Players already seated keep their chips.";
    };
    // An unanswered first setup leaves the host's choices and start time intact.
    const retryRules = () => {
      showRules();
      if (!rulesDialog.open) rulesDialog.showModal();
    };
    const openRules = (setup, first, min = 0, room = null) => {
      rulesRoom = room; draft.private = !!setup.private;
      const game = room && setup.tourney;
      draft.game = game ? "tourney" : "cash"; draft.rebuys = setup.rebuys !== false; draft.every = game ? game.every : 10;
      // (a quarter of an hour ahead, on the next five minutes)
      const at = new Date(game && !first ? game.startAt : Math.ceil((Date.now() + 15 * 60000) / 300000) * 300000);
      rulesStart.value = String(at.getHours()).padStart(2, "0") + ":" + String(at.getMinutes()).padStart(2, "0");
      rulesKept = game && !first ? rulesStart.value : ""; rulesKeptAt = game ? game.startAt : 0;
      by("rules-access").hidden = !room; by("rules-npcs").hidden = !!room;
      rulesDialog.querySelector("[data-poker-table-name]").textContent = room ? room.name : themes[Math.max(0, lastIndex)][0];
      const stacks=!room && lastIndex>=R.TABLES || R.HIGH_STACKS.includes(setup.stack)?R.HIGH_STACKS:R.STACKS;
      const blinds=stacks===R.HIGH_STACKS?R.HIGH_BLINDS:R.BLINDS;
      for(const b of rulesPicks)if(b.dataset.rulesBlinds!==undefined)
        b.textContent=blinds[Number(b.dataset.rulesBlinds)].map(n=>n.toLocaleString("en-US")).join(" / ");
      let index=0;
      for(const b of rulesPicks)if(b.dataset.rulesStack!==undefined){
        const value=stacks[index++];b.dataset.rulesStack=String(value);b.textContent=value.toLocaleString("en-US");
      }
      rulesMin = min; draft.blinds = setup.blinds; draft.act = setup.act; draft.bots = Math.max(min, setup.bots); draft.stack = setup.stack || R.BUY_IN; draft.pace = setup.pace || 0; rulesFirst = !!first;
      by("rules-done").textContent = first ? "Start game" : "Play with these rules";
      by("rules-cancel").textContent = first ? "Stand up" : "Cancel";
      by("rules-detail").textContent = first ? "You host this table. Choose its rules to start the game." : "You host this table. Changes to blinds and opponents start with the next hand.";
      if (room) by("rules-detail").textContent = (first ? "You host this table. Choose its rules to start the game. " : "You host this table. Changes start with the next hand. ") + "Live players only, and the player with the dealer button deals.";
      retryRules();
    };
    try { localStorage.removeItem(OLD_CHIP_KEY); const saved = Number(localStorage.getItem(CHIP_KEY)); if (Number.isInteger(saved) && saved >= 0 && saved < R.STYLES) chipStyle = saved; } catch {}
    const showChips = () => { for (const b of chipPicks) b.setAttribute("aria-pressed", String(Number(b.dataset.pokerChips) === chipStyle)); };
    showChips();
    const history = Array.from({ length: themes.length }, () => []), recorded = new Int32Array(themes.length);
    const soundChannel = BL.sound.channel("poker");
    let snapshot = null, lastIndex = -1, lastHand = -1, turnKey = "", focused = false, paused = false, audio = null, foley = null, disposed = false, lastClock = null, lastHistory = "";
    let live = null;
    let highlights = null;
    const chairButton=by("chair-view"), look=by("chair-look");
    let chairView=false, chairYaw=0, chairPitch=-.32, pointer=-1, lastX=0, lastY=0;
    let inspectedChair=-1;
    const chairPlayer=by("chair-player");
    const showChairPlayer=seat=>{
      if(seat===inspectedChair)return;
      inspectedChair=seat;
      const p=snapshot?.seats[seat];
      chairPlayer.hidden=!p;
      if(!p)return;
      const cards=snapshot.result?.revealed && p.inHand && !p.folded && p.cards.length===2 && p.cards.every(Number.isInteger)
        ? " · "+p.cards.map(R.cardName).join(" ") : "";
      chairPlayer.textContent=p.name+" · "+chips(p.stack)+" chips"+(p.lastAction?" · "+p.lastAction:"")+cards;
    };
    const setChairView=on=>{
      chairView=on;chairYaw=0;chairPitch=-.32;inspectedChair=-1;chairPlayer.hidden=true;
      if(pointer>=0 && look.hasPointerCapture(pointer))look.releasePointerCapture(pointer);
      pointer=-1;look.hidden=!on;
      el.toggleAttribute("data-chair-view",on);
      chairButton.setAttribute("aria-pressed",String(on));
      if(on)look.focus({preventScroll:true});
    };
    const aimChair=(dx,dy)=>{
      chairYaw=BL.math.clamp(chairYaw+dx,-2.4,2.4);
      chairPitch=BL.math.clamp(chairPitch+dy,-.95,.52);
    };
    const lookStart=e=>{
      if(e.button!==0 || pointer!==-1)return;
      pointer=e.pointerId;lastX=e.clientX;lastY=e.clientY;look.setPointerCapture(pointer);
    };
    const lookMove=e=>{
      if(e.pointerId!==pointer)return;
      const scale=1.6/Math.max(180,look.clientWidth);
      aimChair((lastX-e.clientX)*scale,(e.clientY-lastY)*scale);
      lastX=e.clientX;lastY=e.clientY;
    };
    const lookEnd=()=>{pointer=-1;};
    const lookKey=e=>{
      switch(e.key){
        case "ArrowLeft":aimChair(-.12,0);break;
        case "ArrowRight":aimChair(.12,0);break;
        case "ArrowUp":aimChair(0,.08);break;
        case "ArrowDown":aimChair(0,-.08);break;
        case "Home":chairYaw=0;chairPitch=-.32;break;
        default:return;
      }
      e.preventDefault();e.stopPropagation();
    };
    look.addEventListener("pointerdown",lookStart);look.addEventListener("pointermove",lookMove);
    look.addEventListener("lostpointercapture",lookEnd);look.addEventListener("keydown",lookKey);
    let viewBusy = false, lastLog = "", viewerId = null;
    const dealer = el.querySelector(".poker-dealer"), endDeal = () => { dealTimer = 0; dealer.removeAttribute("data-dealing"); };
    let dealTimer = 0;
    const make = (tag, className, parent) => { const n = document.createElement(tag); if (className) n.className = className; if (parent) parent.appendChild(n); return n; };
    for (let i = 0; i < R.SEATS; i++) {
      const wrapper = make("div", "poker-seat", seatRoot), b = make("button", "poker-seat-button", wrapper);
      b.type = "button"; b.dataset.seat = i; b.dataset.seatNumber = i + 1;
      // The seated character's face, painted only when the character at the seat changes.
      // (in a box of its own with the decision clock round it: a thin ring draining while the seat acts, the seconds over it)
      const faceBox = make("span", "poker-face", b); faceBox.hidden = true; faceBox.setAttribute("aria-hidden", "true");
      const face = make("canvas", "poker-face-img", faceBox); face.width = face.height = 96;
      const badge = make("span", "poker-position", b), name = make("strong", "poker-player", b), stack = make("span", "poker-stack", b), last = make("small", "poker-last-action", b);
      // On a computer opponent's seat the card asks it to move: this line says so.
      const ask = make("small", "poker-ask", b); ask.hidden = true;
      // The seat's decision clock keeps a fixed corner of the plaque, empty (and unseen) until a clock is written there.
      const clockSlot = make("span", "poker-seat-clock", b); clockSlot.setAttribute("aria-hidden", "true");
      const plus = make("span", "poker-seat-plus", b); plus.setAttribute("aria-hidden", "true"); plus.textContent = "+";
      const cards = make("div", "poker-seat-cards", wrapper), bet = make("span", "poker-bet", wrapper);
      const handName = make("small", "poker-seat-hand-name", wrapper);
      // An emote the seat's player sent, over the face; the scene times it and clears it.
      const emoteNode = make("span", "poker-seat-emote", wrapper); emoteNode.setAttribute("aria-hidden", "true"); emoteNode.hidden = true;
      // The decision clock round the acting seat's face: a ring draining green to yellow to red, then the time bank in
      // its own colour, with the seconds over the face.
      const clock = make("span", "poker-clock", faceBox);
      clock.innerHTML = '<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16.5" pathLength="100"/></svg><b></b>';
      const clockBar = clock.querySelector("circle"), clockNum = clock.lastChild;
      clock.hidden = true;
      seats.push({ wrapper, b, face, faceBox, faceKey: "", badge, name, stack, last, ask, npc: 0, cards, bet, handName, emote: emoteNode, emoji: "", clock, clockBar, clockNum });
    }
    // The emote menu is static markup, so its ten buttons are built on the page's first visit and kept.
    const emoteButtons = Array.from(el.querySelectorAll('[data-poker="emote"]')), emoteMenu = by("emote-menu");
    if (!emoteMenu.firstChild) for (const e of BL.pokerEmotes.EMOTES) {
      const b = make("button", "", emoteMenu); b.type = "button"; b.dataset.emote = e.id;
      const glyph = make("span", "poker-emote-glyph", b); glyph.textContent = e.emoji; glyph.setAttribute("aria-hidden", "true");
      make("span", "", b).textContent = e.name;
    }
    let emoteOn = false, notSent = false;
    const EMOTE_FACE = '<svg class="poker-emote-line" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.25"/><path d="M8.2 14.2q3.8 3.6 7.6 0"/><path d="M9 9.4v.9M15 9.4v.9"/></svg>';
    const emoteLabel = failed => {
      if (failed === notSent) return;
      notSent = failed;
      // The button is an outlined face (index.html, the seated HUD's too), its name in its label; a refused send says so
      // in words until the menu opens.
      for (const b of emoteButtons) {
        if (failed) { b.textContent = "Not sent"; b.setAttribute("aria-label", "Emote: not sent"); }
        else { b.innerHTML = EMOTE_FACE; b.setAttribute("aria-label", "Emote"); }
      }
    };
    const closeEmoteMenu = () => {
      if (emoteMenu.hidden) return false;
      emoteMenu.hidden = true; for (const b of emoteButtons) b.setAttribute("aria-expanded", "false");
      return true;
    };
    const openEmoteMenu = () => { emoteLabel(false); emoteMenu.hidden = false; for (const b of emoteButtons) b.setAttribute("aria-expanded", "true"); };
    const setEmoteAvailable = on => {
      if (!!on === emoteOn) return;
      emoteOn = !!on; emoteLabel(false);
      for (const b of emoteButtons) b.hidden = !emoteOn;
      if (!emoteOn) closeEmoteMenu();
    };
    const pickEmote = id => {
      const sent = !!emote && emote(id);
      closeEmoteMenu(); if (!sent) emoteLabel(true);
    };
    // Each set, the same emoji again included, swaps the animation's name, which restarts the pop and fade.
    const showEmote = (seat, emoji) => {
      const n = seats[seat];
      if (!n || !emoji && !n.emoji) return;
      if (emoji !== n.emoji) { n.emoji = emoji; BL.reactionPolicy.show(n.emote, emoji); n.emote.hidden = !emoji; }
      if (emoji) n.emote.dataset.beat = n.emote.dataset.beat === "a" ? "b" : "a";
    };
    if (hud) { window.addEventListener("pointerdown", notePress, true); hud.dismissOutside(emoteMenu, () => { if (!pressOnEmote) closeEmoteMenu(); pressOnEmote = false; }); }
    const potRoot = by("pot-chips"), chipStacks = [], chipHeights = [0, 0, 0], chipScratch = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const stack = make("span", "poker-chip-stack", potRoot);
      for (let j = 0; j < 8; j++) make("i", "", stack).hidden = true;
      chipStacks.push(stack);
    }
    const cards = (target, list, placeholders = false, reset = false) => {
      if (reset) target.replaceChildren();
      while (target.children.length > list.length) target.lastElementChild.remove();
      for (let i = 0; i < list.length; i++) {
        const c = list[i], key = c === null ? (placeholders ? "empty" : "back") : String(c);
        const n = target.children[i] || make("span", "poker-card", target);
        if (n.dataset.card === key) continue;
        n.dataset.card = key; n.className = key === "empty" ? "poker-card poker-card-slot" : "poker-card";
        n.setAttribute("role", "img"); n.setAttribute("aria-label", key === "empty" ? "Community card not dealt" : BL.pokerCards.label(c));
        n.replaceChildren();
        delete n.dataset.face; delete n.dataset.rank; delete n.dataset.suit; delete n.dataset.red;
        if (key !== "empty") n.appendChild(BL.pokerCards.svg(c, true, focused || !!viewerId));
        if (Number.isInteger(c)) {
          const face = R.cardName(c).replace(/^T/, "10");
          n.dataset.face = face; n.dataset.rank = face.slice(0, -1); n.dataset.suit = face.slice(-1);
          n.dataset.red = String(c >= 13 && c < 39);
        }
      }
    };
    const emphasize = (target, mask, revealed) => {
      for (let i = 0; i < target.children.length; i++) {
        const n = target.children[i], face = n.dataset.face !== undefined;
        n.classList.toggle("used", revealed && face && !!(mask & (1 << i)));
        n.classList.toggle("unused", revealed && face && !(mask & (1 << i)));
      }
    };
    // Seconds before the action clock runs out that the ticking starts.
    const TICK_AT = 3;
    let chipQuietUntil = 0, riffleUntil = 0, soundEpoch = 0;
    // How loud the table heard here plays where the visitor stands (`setTableLevel`, from the scene every frame: 1
    // seated, half on its rug, fainter with distance) and its side of the view. Alerts for the visitor alone stay full.
    // `panelLevel` and `panelPan` are the panel's own table's, for its cues (a hand's end): the panel follows its table
    // after the visitor walks off, while `tableSound` also carries other tables' sounds at their own levels.
    let tableLevel = 1, tablePan = 0, panelLevel = 1, panelPan = 0;
    const cue = (kind, alert = false, ui = false, count = 1) => {
      if (!sound.checked || paused || BL.sound.muted || !audio || audio.state !== "running") return;
      const level = alert || ui ? 1 : panelLevel, pan = alert || ui ? 0 : panelPan;
      if (level < .02) return;
      // A check is two knocks, each meeting the felt as the checking hand raps it (`pokerTells.RAPS`).
      if (kind === "check") {
        const raps = BL.pokerTells.RAPS;
        foley?.play(kind, false, pan, raps[0] - BL.pokerFoley.KNOCK_AT, level);
        foley?.play(kind, false, pan, raps[1] - BL.pokerFoley.KNOCK_AT, level, 0, .8);
        return;
      }
      // Each bet take has one contact. Let a stack settle in one or two lighter clicks, only on spare voices.
      if (kind === "bet") {
        if (!foley?.play(kind, false, pan, 0, level, 0, count === 1 ? .8 : 1)) return;
        if (count >= 2) foley.play("chip", false, pan, .04 + Math.random() * .025, level, SHUFFLE_SPARE, .52);
        if (count >= 5) foley.play("chip", false, pan, .105 + Math.random() * .035, level, SHUFFLE_SPARE, .32);
        chipQuietUntil = audio.currentTime + .65;
        return;
      }
      if (foley?.play(kind, alert, pan, 0, level) && (kind === "allin" || kind === "pot" || kind === "win")) chipQuietUntil = audio.currentTime + 1.8;
    };
    // `level` (0 to 1) and `pan` are a seat's chip shuffle's (poker-chip-shuffle.js), heard softer and to the side with
    // its distance from the eye through the chip recording: "shuffle" a chip landing in the riffle, "square" a tap
    // squaring the pile, a little louder.
    let shuffleFree = 0;
    const tableSound = (kind, n = 1, level = 1, pan = tablePan, shuffleRate = 1) => {
      if (!(n > 0)) return;
      // Blackjack shares poker's wager and settlement mix. A wager counts physical chips, not face value.
      if (kind === "bet" || kind === "win" || kind === "pot") { cue(kind, false, false, n); return; }
      if (!sound.checked || paused || BL.sound.muted || !audio || audio.state !== "running") return;
      const heard = tableLevel;
      if (heard < .02) return;
      // A slow frame can start several folds together. Keep the slides distinct without queuing a replay.
      if (kind === "fold") {
        if (level * heard <= .02) return;
        for (let i = 0; i < n; i++) {
          if (!foley?.play(kind, false, pan, i * .04, level * heard, i || level < 1 ? SHUFFLE_SPARE : 0)) break;
        }
        return;
      }
      // A sweep can land chips on consecutive frames. Keep the clatter independent of the frame rate.
      if (kind === "chip") {
        if (audio.currentTime < chipQuietUntil) return;
        chipQuietUntil = audio.currentTime + .075;
      }
      // Poker times both releases at the cards. Only blackjack still plays a whole riffle take.
      if (kind === "interleave" || kind === "bridge") {
        if (level * heard > .02) foley?.play(kind, false, pan, 0, level * heard, level < 1 ? SHUFFLE_SPARE : 0, 1, shuffleRate);
        return;
      }
      // Passing a table never takes a voice reserved for play or delays the next seated riffle.
      if (level < 1 && kind !== "shuffle" && kind !== "square") {
        if (level * heard > .02) foley?.play(kind, false, heard < 1 ? tablePan : pan, 0, level * heard, SHUFFLE_SPARE);
        return;
      }
      if (kind === "riffle") {
        if (audio.currentTime < riffleUntil) return;
        riffleUntil = audio.currentTime + .75;
      }
      if (kind === "shuffle" || kind === "square") {
        if (!(level * heard > 0.02) || audio.currentTime < shuffleFree) return;
        if (foley?.play("chip", false, heard < 1 ? tablePan : pan, 0, level * heard, SHUFFLE_SPARE, kind === "square" ? 1 : .7)) shuffleFree = audio.currentTime + SHUFFLE_GAP;
        return;
      }
      foley?.play(kind, false, pan, 0, heard);
    };
    // Raw public transitions arrive before the dealer's staged result. The final call/check must still sound
    // when settlement has already cleared contributions and the displayed board is catching up.
    const actions = (index, s, previous) => {
      if (index !== lastIndex || paused || viewBusy || live && live.connection !== "live" || !previous || s.hand !== previous.hand || s.version === previous.version || previous.result) return;
      for (let i = 0; i < s.seats.length; i++) {
        const p = s.seats[i], before = previous.seats[i];
        if (!p || !before || p.id !== before.id || !before.inHand) continue;
        const spent = before.stack - p.stack + (s.result?.awards[i] || 0), paid = spent > 0;
        // The dealer sounds a fold as the pair slides away. Older hosts have no deal sequence.
        if (p.folded && !before.folded) { if (!s.sequence) cue("fold"); }
        else if ((p.lastAction === "All in" && before.lastAction !== "All in") || paid && spent >= before.stack) cue("allin");
        else if (paid) cue("bet", false, false, BL.pokerChips.betCount(spent));
        else if (p.lastAction === "Check" && (before.lastAction !== "Check" || previous.turn === i && s.turn !== i)
          || previous.turn === i && s.phase !== previous.phase && !p.folded && p.stack > 0) cue("check");
      }
    };
    const setAmount = (value, preset = "") => {
      const l = snapshot?.legal; if (!l?.canRaise) return;
      const n = BL.pokerRules.snapBet(Number(value) || 0, Math.min(l.min, l.max), l.max, l.step || 1);
      amount.value = slider.value = String(n);
      raiseButton.textContent = `${snapshot.currentBet ? "Raise to" : "Bet"} ${chips(n)}${n === l.max ? " · All in" : ""}`;
      const own = snapshot.seats.find(p => p?.id === viewerId), extra = Math.max(0, n - (own?.roundBet || 0));
      by("bet-help").textContent = `Adds ${chips(extra)} chips · ${chips(Math.max(0, (own?.stack || 0) - extra))} left. Press ${snapshot.currentBet ? "Raise" : "Bet"} to send.`;
      slider.setAttribute("aria-valuetext", `${chips(n)} total this round, adds ${chips(extra)} chips`);
      for (const b of presets) b.setAttribute("aria-pressed", String(b.dataset.pokerSize === preset));
    };
    // An amount in play as the visitor likes to read it (poker-prefs.js).
    const money = n => BL.pokerPrefs.amount(n, (snapshot.blinds || [R.SMALL, R.BIG])[1]);
    const noticeText = text => {
      if (notice.textContent !== text) notice.textContent = text;
      if (text && !focused) hud?.toast(text);
    };
    const phone = matchMedia("(max-width: 720px), (pointer: coarse) and (max-width: 960px) and (max-height: 520px)"), sheet = el.querySelector(".poker-sheet");
    const sheetTitle = sheet.querySelector("h3"), content = sheet.querySelector(".poker-sheet-content");
    const betOpener = el.querySelector('[data-sheet="bet"]'), moved = [];
    const toolsNav = sheet.querySelector(".poker-sheet-nav"), panes = Array.from(sheet.querySelectorAll("[data-table-pane]"));
    let sheetKind = "", inspectedSeat = -1, sheetVersion = -1;
    const take = node => {
      const marker = document.createComment("table sheet");
      node.before(marker); moved.push([node, marker]); content.appendChild(node);
    };
    const closeSheet = () => {
      if (sheet.open) sheet.close();
      for (const [node, marker] of moved) marker.replaceWith(node);
      moved.length = 0; content.replaceChildren(); sheetKind = ""; inspectedSeat = -1;
    };
    const cancelSheet = e => { e.preventDefault(); closeSheet(); };
    const seatButtons = () => {
      closeSheet();
      for (const node of seats) node.b.disabled = !node.available && node.wrapper.classList.contains("empty");
    };
    sheet.addEventListener("cancel", cancelSheet);
    phone.addEventListener("change", seatButtons);
    // `force` opens it with the table panel closed too: the seated 3D view's Table tools (`openTools`).
    // A chair the visitor, seated at a live table, may change to: an empty one or an NPC's, never their own.
    const movable = seat => !!live && !!live.serverDeals && !!viewerId && !!snapshot && snapshot.seats.some(p => p?.id === viewerId) && snapshot.seats[seat]?.id !== viewerId && (!snapshot.seats[seat] || snapshot.seats[seat].bot && !snapshot.seats[seat].claimed);
    const openSheet = (kind, seat = -1, force = false) => {
      if (!focused && !force) return;
      const tool = panes.some(pane => pane.dataset.tablePane === kind);
      // Switching tools inside the dialog preserves its original focus-return target.
      if (!tool || !sheet.open || toolsNav.hidden || moved.length) closeSheet();
      toolsNav.hidden = !tool;
      for (const pane of panes) pane.hidden = pane.dataset.tablePane !== kind;
      for (const tab of toolsNav.children) tab.setAttribute("aria-pressed", String(tab.dataset.sheet === kind));
      sheetKind = kind; inspectedSeat = seat; sheetVersion = snapshot.version;
      if (kind === "bet") {
        if (controls.hidden || raiseButton.disabled) { closeSheet(); return; }
        sheetTitle.textContent = snapshot.currentBet ? "Size your raise" : "Size your bet";
        take(el.querySelector(".poker-sizing")); take(by("bet-help")); take(raiseButton);
      } else if (kind === "seat") {
        const node = seats[seat];
        sheetTitle.textContent = snapshot.seats[seat]?.name || `Seat ${seat + 1}`;
        make("p","",content).textContent = [node.badge.textContent, seat === snapshot.smallBlind ? "Small blind" : "", seat === snapshot.bigBlind ? "Big blind" : "", node.stack.textContent + (snapshot.seats[seat] ? " chips" : ""),node.last.textContent].filter(Boolean).join(" · ");
        if (node.available) {
          const choose = make("button","poker-primary",content); choose.type="button"; choose.dataset.chooseSeat=seat;
          choose.textContent = node.npc ? "Ask Ooga to move" : live && snapshot.seats[seat]?.bot && snapshot.seats[seat].inHand && !snapshot.seats[seat].folded ? "Claim this seat" : "Take this seat";
        }
        // Seated at a live table: another chair, empty or an NPC's (who takes theirs), once every ten minutes.
        if (movable(seat)) {
          const asked = live.moveTo === seat, wait = Math.ceil(live.moveAt - live.now());
          const move = make("button","poker-primary",content); move.type="button"; move.dataset.moveSeat=seat;
          move.textContent = asked ? "Keep my seat" : snapshot.seats[seat] ? `Swap seats with ${snapshot.seats[seat].name}` : "Move to this seat";
          if (wait > 0 && !asked) { move.disabled = true; move.textContent += ` · in ${Math.ceil(wait / 60)} min`; }
          const note = make("p","",content);
          note.textContent = asked ? "You move after this hand." : "You can change seats once every 10 minutes." + (snapshot.phase !== "waiting" && snapshot.phase !== "showdown" ? " During a hand, you move when it ends." : "");
        }
        // A computer opponent at a practice table can be sent away outright, between hands (the rules empty no seat mid-hand).
        if (snapshot.seats[seat]?.bot && !live) {
          const remove = make("button","",content); remove.type="button"; remove.dataset.removeBot=seat; remove.textContent="Remove bot";
          const playing = snapshot.phase !== "waiting" && snapshot.phase !== "showdown";
          remove.disabled = playing || paused; if (playing) remove.title = "Change bots between hands";
        }
      } else {
        sheetTitle.textContent = "Table tools";
        if (kind === "options") take(settings);
      }
      by("sheet-turn").hidden = !tool || el.dataset.yourTurn !== "true";
      if (!sheet.open) sheet.showModal();
      if (kind === "history") by("log").scrollTop = by("log").scrollHeight;
    };
    const leaveDialog = el.querySelector(".poker-leave"), leaveDetail = el.querySelector("#poker-leave-detail");
    if (hud) {
      hud.dismissOutside(sheet, closeSheet);
      hud.dismissOutside(leaveDialog, () => leaveDialog.close());
    }
    let leaveHand = -1, leaveAction = "depart", heldText = "", actual = null;
    const holdButton = el.querySelector('[data-poker="hold-leave"]');
    const handPlaying = () => actual && (live && !live.serverDeals ? !["idle","complete","aborted"].includes(actual.fairPhase) : actual.phase !== "waiting" && actual.phase !== "showdown");
    const describeLeave = mine => {
      const active = handPlaying(), sealed = active && live && !live.serverDeals;
      const event = live?.setup?.tourney;
      holdButton.hidden = !live?.serverDeals || leaveAction === "give-up" || !!event;
      leaveDetail.textContent = sealed ? "Your browser will finish its card shares and release your seat when the hand settles." :
        (actual.result && !snapshot.result ? "The pot has already been awarded. " : "") + leaveWarning(mine, active, live?.setup?.private !== undefined, !!event);
      if (event) leaveDetail.textContent += event.started ? " You leave the tournament, and your chips go to its winner." : " You can join again before it starts.";
      if (!holdButton.hidden) leaveDetail.textContent += " Sitting out holds your seat for 10 minutes while you walk around.";
      by("confirm-leave").textContent = active && !sealed && mine?.inHand && !mine.folded ? "Fold and leave" : holdButton.hidden && leaveAction !== "give-up" ? "Leave table" : "Leave and give up seat";
    };
    const requestWalk = (explicit = false) => {
      closeEmoteMenu();
      if (!viewerId) { action("walk"); return; }
      if (leaveDialog.open) return;
      const mine = actual.seats.find(p => p?.id === viewerId);
      if (explicit !== true && live && mine?.state === "sittingOut") { action("away"); return; }
      leaveAction = heldText ? "give-up" : "depart";
      leaveHand = actual.hand;
      el.querySelector("#poker-leave-title").textContent = "Leave " + themes[lastIndex][0] + "?";
      describeLeave(mine);
      leaveDialog.showModal(); by("stay").focus();
    };
    // Table tools docked in the seated 3D view's Ember Den tab (`dockTools(host)`): its tabs and panes moved there from
    // the dialog, the same nodes (so the update fills them where they stand), clicks and changes heard there too, and a
    // tab press switching panes in place; `undockTools()` puts them back in the dialog.
    // The practice button, kept by reference: it may stand in the Ember Den tab, outside #poker, while Table tools is docked there.
    const quickButton = el.querySelector('[data-poker-action="quick"]');
    let docked = null;
    const dockMarks = [];
    const dockTools = (host, kind = "history") => {
      if (docked === host) { showPane(kind); return; }
      undockTools(); closeSheet(); docked = host;
      for (const node of [toolsNav, ...panes]) { const mark = document.createComment("table tools"); node.before(mark); dockMarks.push([node, mark]); host.appendChild(node); }
      toolsNav.hidden = false; showPane(kind);
      host.addEventListener("click", onClick); host.addEventListener("change", onChange);
    };
    const undockTools = () => {
      if (!docked) return;
      docked.removeEventListener("click", onClick); docked.removeEventListener("change", onChange);
      for (const [node, mark] of dockMarks) mark.replaceWith(node);
      dockMarks.length = 0; docked = null; for (const pane of panes) pane.hidden = true;
    };
    const showPane = kind => {
      for (const pane of panes) pane.hidden = pane.dataset.tablePane !== kind;
      for (const tab of toolsNav.children) tab.setAttribute("aria-pressed", String(tab.dataset.sheet === kind));
      if (kind === "history") by("log").scrollTop = by("log").scrollHeight;
    };
    // The rules let go of (Escape, or the button beside Start game): before the first hand, the visitor stands up.
    const leaveRules = () => { rulesDialog.close(); if (rulesRoom) rulesRoom.cancel(); else if (rulesFirst) action("depart"); };
    const cancelRules = e => { e.preventDefault(); leaveRules(); };
    rulesDialog.addEventListener("cancel", cancelRules);
    const pickStart = () => showRules();
    rulesStart.addEventListener("input", pickStart);
    const onClick = e => {
      // (borrowed by the dialog the settings stand in #poker too, and are heard once, as their own)
      if (e.currentTarget === el && settings.contains(e.target)) return;
      const b = e.target.closest("button"); if (!b || b.disabled || !el.contains(b) && !settings.contains(b) && !(docked && docked.contains(b))) return;
      if (docked && docked.contains(b) && b.dataset.sheet) { showPane(b.dataset.sheet); return; }
      if (b === muteMusic || b === musicMute) { BL.sound.setMusic(BL.sound.music ? 0 : resumeLevel); return; }
      if (b === musicClose) { musicDialog.close(); return; }
      if (b.dataset.pokerChips) {
        chipStyle = Number(b.dataset.pokerChips); showChips();
        try { localStorage.setItem(CHIP_KEY, String(chipStyle)); } catch {}
        b.blur(); action("chips", chipStyle);
      }
      else if (b.dataset.rulesBlinds !== undefined) { draft.blinds = Number(b.dataset.rulesBlinds); showRules(); }
      else if (b.dataset.rulesAct !== undefined) { draft.act = Number(b.dataset.rulesAct); showRules(); }
      else if (b.dataset.rulesStack !== undefined) { draft.stack = Number(b.dataset.rulesStack); showRules(); }
      else if (b.dataset.rulesPace !== undefined) { draft.pace = Number(b.dataset.rulesPace); showRules(); }
      else if (b.dataset.rulesPrivate !== undefined) { draft.private = b.dataset.rulesPrivate === "1"; showRules(); }
      else if (b.dataset.rulesGame !== undefined) { draft.game = b.dataset.rulesGame; showRules(); }
      else if (b.dataset.rulesRebuys !== undefined) { draft.rebuys = b.dataset.rulesRebuys === "1"; showRules(); }
      else if (b.dataset.rulesEvery !== undefined) { draft.every = Number(b.dataset.rulesEvery); showRules(); }
      else if (b.dataset.rulesBots !== undefined) { draft.bots = Math.max(rulesMin, Math.min(BL.pokerCarry.NPC_MAX, draft.bots + Number(b.dataset.rulesBots))); showRules(); }
      else if (b.dataset.poker === "rules-done") { rulesDialog.close(); if (rulesRoom) rulesRoom.done({ blinds: draft.blinds, act: draft.act, bots: 0, stack: draft.stack, pace: draft.pace, private: draft.private, rebuys: draft.rebuys, ...(draft.game === "tourney" && !startKept() ? { start: Math.max(0, startIn()), every: draft.every } : null) }); else action("setup", { blinds: draft.blinds, act: draft.act, bots: draft.bots, stack: draft.stack, pace: draft.pace }); }
      else if (b.dataset.poker === "rules-cancel") leaveRules();
      else if (b.dataset.poker === "rules-open") { b.blur(); action("rules-open"); }
      else if (b.dataset.poker === "stay") leaveDialog.close();
      else if (b.dataset.poker === "hold-leave" && leaveDialog.open) { leaveDialog.close(); if (viewerId && snapshot.hand === leaveHand) action("away"); }
      else if (b.dataset.poker === "confirm-leave" && leaveDialog.open) {
        leaveDialog.close(); if (viewerId && actual.hand === leaveHand) action(leaveAction);
      } else if (b.dataset.pokerAction === "walk") requestWalk();
      else if (["stand", "give-up"].includes(b.dataset.pokerAction) && handPlaying()) requestWalk(true);
      else if (b===chairButton) setChairView(!chairView);
      else if (b.dataset.poker === "tools") openSheet("history");
      else if (b.dataset.poker === "close-sheet") closeSheet();
      else if (b.dataset.sheet) openSheet(b.dataset.sheet);
      else if (b.dataset.moveSeat !== undefined) { const seat = Number(b.dataset.moveSeat); closeSheet(); action("move", seat); }
      else if (b.dataset.removeBot !== undefined) {
        const seat = inspectedSeat, version = sheetVersion;
        if (seat >= 0 && version === snapshot.version) { closeSheet(); action("bot-leave", seat, version); }
      } else if (b.dataset.chooseSeat !== undefined) {
        const seat = inspectedSeat, version = sheetVersion;
        if (seat >= 0 && seats[seat].available && version === snapshot.version) { closeSheet(); action(seats[seat].npc ? "ask" : "seat", seat, version); }
      } else if (b.dataset.seat !== undefined && (phone.matches || !seats[Number(b.dataset.seat)].available || snapshot.seats[Number(b.dataset.seat)]?.bot)) openSheet("seat", Number(b.dataset.seat));
      else if (b.dataset.poker === "emote") { pressOnEmote = false; if (!closeEmoteMenu()) openEmoteMenu(); }
      else if (b.dataset.emote) pickEmote(b.dataset.emote);
      else if (b.dataset.pre) action("pre", b.dataset.pre);
      else if (b.dataset.seat !== undefined) action(b.dataset.npc ? "ask" : "seat", Number(b.dataset.seat));
      else if (b.dataset.pokerSize) setAmount(betAmount(snapshot, b.dataset.pokerSize), b.dataset.pokerSize);
      else if (b.dataset.pokerAction) { noticeText(""); const version = sheetKind === "bet" ? sheetVersion : snapshot?.version; if (sheetKind === "bet" || ["quick", "connect", "practice", "forget"].includes(b.dataset.pokerAction)) closeSheet(); action(b.dataset.pokerAction, Number(amount.value), version); }
    };
    const onInput = e => {
      if (e.target === slider) setAmount(slider.value);
      else if (e.target === volume || e.target === musicVolume) BL.sound.setMusic(Number(e.target.value) / 100);
    };
    const onChange = e => {
      if (e.currentTarget === el && settings.contains(e.target)) return;
      if (e.target === by("audit-file")) {
        const file = e.target.files?.[0]; e.target.value = "";
        if (!file) return;
        if (file.size > 12 * 1024 * 1024) { noticeText("This record is too large."); return; }
        file.text().then(text => action("verify-file", JSON.parse(text))).catch(() => noticeText("That file is not a valid hand record."));
      } else if (e.target === amount) setAmount(amount.value);
      else if (e.target === auto) { try { localStorage.setItem(AUTO_KEY, auto.checked ? "1" : "0"); } catch {} action("auto", auto.checked); }
      else if (e.target === autoRefill) { try { localStorage.setItem(REFILL_KEY, autoRefill.checked ? "1" : "0"); } catch {} }
      else if (e.target === autoTopUp) { try { localStorage.setItem(TOPUP_KEY, autoTopUp.checked ? "1" : "0"); } catch {} if (viewerId) action("redraw"); }
      else if (e.target === hearRail) BL.voice.setRail(hearRail.checked);
      else if (e.target === sound) { try { localStorage.setItem(SOUND_KEY, sound.checked ? "1" : "0"); } catch {} startSound(true); }
    };
    // Opens the table's sound (inside a gesture), or stops it when unchecked; `confirm` plays a chip to say it is on.
    const startSound = confirm => {
      const epoch = ++soundEpoch;
      if (!sound.checked) { foley?.stop(); return; }
      try {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) throw new Error("Sound is unavailable in this browser");
        if (!audio) {
          audio = new Audio();
          foley = BL.pokerFoley.create(audio, soundChannel.node(audio));
        }
        Promise.all([audio.resume(), foley.prepare()]).then(() => {
          // (a chip landing to say the table's sounds are on; the action reaching the visitor plays none)
          if (confirm && !disposed && epoch === soundEpoch && sound.checked) cue("chip", false, true);
        }).catch(() => {
          if (!disposed && epoch === soundEpoch && sound.checked) { sound.checked = false; foley.stop(); noticeText("Sound could not load. You can keep playing silently, or try Table sounds again."); }
        });
      } catch (error) { sound.checked = false; noticeText(error.message); }
    };
    // Saved on, the sound starts with the first press or key of the visit (a browser plays nothing before one).
    const wake = () => { removeEventListener("pointerdown", wake, true); removeEventListener("keydown", wake, true); if (!disposed && sound.checked && !audio) startSound(false); };
    try { if (localStorage.getItem(SOUND_KEY) === "1") { sound.checked = true; if (navigator.userActivation?.hasBeenActive) startSound(false); else { addEventListener("pointerdown", wake, true); addEventListener("keydown", wake, true); } } } catch {}
    el.addEventListener("click", onClick); el.addEventListener("input", onInput); el.addEventListener("change", onChange);
    settings.addEventListener("click", onClick); settings.addEventListener("change", onChange);
    // (the table panel's Fold shows only on the visitor's turn)
    const foldHold = holdToFold(by("fold"), () => !!snapshot && !!snapshot.legal, () => {
      noticeText(""); const version = sheetKind === "bet" ? sheetVersion : snapshot?.version; if (sheetKind === "bet") closeSheet(); action("fold", 0, version);
    });
    const setFocused = value => {
      // Returning to the floor gives Space back to the walker.
      const leaving = focused && !value;
      focused = !!value; focus.hidden = !focused; by("return").hidden = focused || !viewerId;
      // The emote menu goes with the table view, however it was left (Walk the floor from the keyboard presses nothing outside it).
      if (!focused) { setChairView(false); if (leaveDialog.open) leaveDialog.close(); closeEmoteMenu(); closeSheet(); }
      else if (snapshot && lastIndex >= 0) era.update(lastIndex,true);
      el.dataset.tableView = String(focused);
      if (focused) { BL.pokerCards.warm(true); document.body.dataset.pokerTableView = "true"; by("title").focus({ preventScroll: true }); }
      else { document.body.removeAttribute("data-poker-table-view"); if (leaving) document.getElementById("scene").focus({ preventScroll: true }); }
    };
    // What the visitor's seat can be topped up to now, 0 while it can't (a hand under way, or nothing to bring).
    let topTo = 0;
    // The seated 2D table follows the same face-up cards as the 3D rail. Keep the
    // actual snapshot for actions and restore its two-card rows after the draw.
    let drawBits = -1, drawWinner = -1;
    const single = [null], empty = [];
    const setDraw = (bits, winner) => {
      if (bits === drawBits && winner === drawWinner) return;
      drawBits = bits; drawWinner = winner;
      const drawing = bits >= 0, s = snapshot;
      el.toggleAttribute("data-drawing", drawing);
      const log = by("log");
      log.textContent = drawing && winner < 0 ? "Drawing for the first dealer…" : lastLog;
      log.scrollTop = log.scrollHeight;
      for (let j = 0; j < seats.length; j++) {
        const node = seats[j], p = s.seats[j];
        if (!p) continue;
        if (drawing) single[0] = bits & (1 << j) ? s.draw[j] : null;
        cards(node.cards, drawing ? s.draw[j] >= 0 ? single : empty : p.inHand ? p.cards : empty);
        node.badge.textContent = j === (drawing ? winner : s.dealer) ? "D" : "";
        node.badge.hidden = !node.badge.textContent;
        node.stack.textContent = money(p.stack + (drawing ? p.roundBet : 0));
        node.wrapper.classList.toggle("turn", !drawing && !paused && j === s.turn);
      }
    };
    const update = (index, snapshots, viewer, pendingStand, isPaused, autoDeal, current = snapshots[index]) => {
      const previous = snapshot, switched = index !== lastIndex;
      const s = snapshot = snapshots[index], ownIndex = s.seats.findIndex(p => p?.id === viewer), own = s.seats[ownIndex], legal = s.legal;
      if (sheet.open && (switched || (sheetKind === "bet" || sheetKind === "seat") && (sheetVersion !== s.version || viewBusy || live?.busy || live && live.connection !== "live" || isPaused || pendingStand))) closeSheet();
      era.update(index,focused);
      actual = current;
      if (leaveDialog.open) {
        if (switched || !own || leaveHand !== actual.hand) leaveDialog.close();
        else describeLeave(actual.seats[ownIndex]);
      }
      viewerId = viewer;
      // Seated it gives up the seat, as the 3D view's Stand up does; only watching, it closes the table.
      for (const w of el.querySelectorAll('[data-poker-action="walk"]')) { const t = viewer ? "Stand up" : "Walk the floor"; if (w.textContent !== t) w.textContent = t; }
      if(chairView)inspectedChair=-2;
      chairButton.hidden=index!==BL.pokerModels.LIGHTNING || !own || pendingStand;
      if(chairView && chairButton.hidden)setChairView(false);
      by("voice-label").textContent = index === BL.pokerTableHud.ROOM ? "Room voice" : `Table ${index + 1} voice · spectators welcome`;
      const blocked = viewBusy || !!live && (live.busy || live.connection !== "live");
      paused = isPaused; const idle = (s.phase === "waiting" || s.phase === "showdown") && (!live || ["idle", "complete", "aborted"].includes(s.fairPhase)), fresh = switched || s.hand !== lastHand;
      el.dataset.handComplete = String(!!s.result);
      if (fresh || !!s.result !== !!previous?.result || s.result?.revealed !== previous?.result?.revealed) highlights = s.result ? winningCards(s) : null;
      snapshots.forEach((table, i) => {
        if (table.result && table.hand !== recorded[i]) {
          recorded[i] = table.hand;
          history[i].unshift(`Hand #${table.hand} · ${resultText(table)} · Board: ${table.board.map(R.cardName).join(" ") || "no community cards"}`);
          if (history[i].length > 12) history[i].pop();
        }
      });
      by("title").textContent = `${themes[index][0]}`;
      by("edition").textContent = index === BL.pokerTableHud.ROOM ? "Private room · Banana Club" : `Table ${String(index + 1).padStart(2,"0")} · Banana Club`;
      status.textContent = "No-limit Hold’em · blinds 5 / 10";
      by("hand-number").textContent = s.hand ? `#${s.hand}` : "Not dealt";
      by("seat-count").textContent = `${s.seats.filter(Boolean).length} / ${R.SEATS} seated`;
      by("private-label").textContent = own ? "YOUR HAND" : "WATCHING THE TABLE";
      by("return").hidden = focused || !viewer; by("return").disabled = pendingStand;
      const place = index === BL.pokerTableHud.ROOM ? themes[index][0] : `Table ${String(index + 1).padStart(2, "0")}`;
      by("return-label").textContent = "Your seat · " + place; by("held-title").textContent = "Seat held · " + place;
      by("floor-turn").textContent = heldText || (pendingStand ? "Leaving when the live hand settles" : blocked ? live?.connection === "failed" ? "Reconnect to recover your seat" : "Waiting for the table to confirm…" : legal ? "Your turn — return to act" : own?.folded ? "You folded · the hand continues" : own?.stack === 0 && own.inHand ? "All in · waiting for the result" : idle ? "Ready for the next hand" : "Your seat is waiting for you");
      el.dataset.yourTurn = String(!!legal && !paused && !pendingStand && !blocked);
      by("pot-label").textContent = s.result ? "LAST POT" : "TOTAL POT";
      const pot = s.result ? s.result.pots.reduce((n, p) => p.refund ? n : n + p.amount, 0) : s.pot;
      by("pot").textContent = money(pot);
      potChips(pot, chipScratch);
      for (let i = 0; i < 3; i++) {
        if (chipScratch[i] === chipHeights[i]) continue;
        chipHeights[i] = chipScratch[i];
        for (let j = 0; j < 8; j++) chipStacks[i].children[j].hidden = j >= chipHeights[i];
      }
      const community = s.board.slice(); while (community.length < 5) community.push(null);
      cards(board, community, true, fresh); cards(hand, own?.cards.length ? own.cards : [null, null], !own?.cards.length, fresh);
      emphasize(board, highlights?.board || 0, !!highlights?.board);
      by("street").textContent = streetName[s.phase];
      by("balance").textContent = own ? `${chips(own.stack)} chips${own.rack ? ` · ${chips(own.rack)} racked` : ""}` : "You’re spectating";
      // What the visitor holds, by name: from the flop on their best hand with the board, before it the two cards alone
      // (a pair, or a high card).
      const held = own?.cards.length === 2 && own.cards.every(Number.isInteger);
      by("hand-name").textContent = held && s.board.length >= 3 && s.board.every(Number.isInteger) ? `${own.folded ? "Folded · " : ""}${R.evaluate(own.cards.concat(s.board)).name}`
        : held && s.board.length < 3 ? `${own.folded ? "Folded · " : ""}${own.cards[0] % 13 === own.cards[1] % 13 ? "Pair" : "High card"}` : own ? "Your private cards" : "Take a seat to play";
      for (let i = 0; i < R.SEATS; i++) {
        const p = s.seats[i], node = seats[i], winner = !!p?.inHand && !!s.result?.pots.some(pot => !pot.refund && pot.winners.includes(i));
        node.wrapper.dataset.position = position(i, ownIndex);
        node.wrapper.classList.toggle("turn", !paused && i === s.turn);
        node.wrapper.classList.toggle("yours", i === ownIndex);
        node.name.classList.toggle("self-named", i === ownIndex && p?.name === "You");
        node.wrapper.classList.toggle("folded", !!p?.folded);
        node.wrapper.classList.toggle("winner", winner);
        node.wrapper.classList.toggle("lost", !!s.result?.revealed && !!p?.inHand && !winner);
        node.wrapper.classList.toggle("empty", !p);
        const f = faceFor(i, p);
        if ((f ? f.key : "") !== node.faceKey) { node.faceKey = f ? f.key : ""; node.faceBox.hidden = !f; if (f) f.paint(node.face); }
        node.name.textContent = p ? p.name + (p.claimed ? " \u2192 " + p.claimed : "") : "Open seat";
        node.name.title = p ? p.name + (p.claimed ? " · Seat claimed by " + p.claimed : p.bot ? " · Computer opponent" : "") : "Open seat";
        node.stack.textContent = p ? money(p.stack) : idle && !viewer ? "Sit here" : "Open";
        node.last.textContent = !p ? "" : winner ? `Won ${money(R.won(s.result, i))}` : p.folded ? "Folded" : p.inHand && !p.stack ? "All in" : p.lastAction || (i === s.turn ? "Thinking" : "");
        node.badge.textContent = p && s.hand && i === s.dealer ? "D" : "";
        node.badge.hidden = !node.badge.textContent;
        const npc = npcAt ? npcAt(index, i) : 0;
        if (npc !== node.npc) {
          node.npc = npc; node.ask.hidden = !npc; node.ask.textContent = npc === 2 ? "Moves after this hand" : npc === 3 ? "Finish your hand first" : npc ? "Ask Ooga To Move" : "";
          node.wrapper.classList.toggle("npc", !!npc);
          if (npc) node.b.dataset.npc = String(npc); else delete node.b.dataset.npc;
        }
        // A practice seat can be taken mid-hand (it waits out the hand); a live one between hands.
        node.available = npc ? npc === 1 && !blocked : (!p || p.bot) && !viewer && !p?.claimed && (idle || !live || !!p) && !paused && !blocked;
        node.b.disabled = !p && !node.available && !movable(i);
        node.b.setAttribute("aria-label", phone.matches || p?.bot ? `Seat ${i+1} · ${p?.name || "Open"} · Details` : npc ? `Ask ${p ? p.name : "the guest at seat " + (i + 1)} to move${npc === 2 ? ", after this hand" : ""}` : p ? `${p.name}, ${chips(p.stack)} chips${i === s.turn ? ", acting now" : ""}${p.lastAction ? ", " + p.lastAction : ""}` : `Take seat ${i + 1}`);
        cards(node.cards, p?.inHand ? p.folded ? [null, null] : p.cards : [], false, fresh);
        emphasize(node.cards, highlights?.seats[i] || 0, !!s.result?.revealed);
        const revealedHand = s.result?.revealed && p?.inHand && !p.folded && p.cards.length === 2 && p.cards.every(Number.isInteger) && s.board.length === 5 && s.board.every(Number.isInteger);
        node.handName.textContent = s.result?.revealed ? revealedHand ? R.evaluate(p.cards.concat(s.board)).name : "" : i === ownIndex ? (winner ? "WINNER · " : "") + by("hand-name").textContent : "";
        node.bet.textContent = p?.roundBet ? money(p.roundBet) : ""; node.bet.hidden = !p?.roundBet;
      }
      by("join").hidden = !!viewer; by("join").disabled = !idle && !!live || s.seats.every(Boolean) || paused || blocked;
      // The bot counter (practice only; setLive hides it at a live table): − N +, each end shut with its reason.
      const bots = BL.pokerCarry.botCounter(s.seats, !idle);
      by("bots-count").textContent = String(bots.count);
      botRemove.disabled = !bots.remove || paused || blocked; botAdd.disabled = !bots.add || paused || blocked;
      botRemove.title = bots.removeWhy; botAdd.title = bots.addWhy;
      by("bots-note").textContent = bots.note;
      // A hosted table's server deals by itself: no deal button there. Its host may change its rules (Table rules).
      by("start").hidden = !own && !!live || !!live?.serverDeals;
      by("rules-open").hidden = !(live ? live.host : practiceRules) || !own;
      by("suite-invite").hidden = !live?.host || !own || !live.setup?.private;
      const blinds = s.blinds || [R.SMALL, R.BIG], blindText = chips(blinds[0]) + " / " + chips(blinds[1]);
      if (by("blinds").textContent !== blindText) by("blinds").textContent = blindText;
      by("act-fact").hidden = !live?.setup;
      if (live?.setup) by("act").textContent = live.setup.act + "s";
      by("start").disabled = !idle || s.seats.filter(p => p && (p.stack > 0 || p.bot && !live)).length < 2 || paused || blocked || !!live && !own;
      by("start").textContent = s.hand ? "Deal next hand" : "Deal hand";
      // A hosted table refills to its starting stack.
      const fill = live?.setup?.stack || practiceRules?.stack || R.BUY_IN;
      if (by("stack-fact").textContent !== chips(fill)) by("stack-fact").textContent = chips(fill);
      // Up to the starting stack, from the visitor's own chips, and free ones only while they hold under a buy-in in all.
      const bring = !own ? 0 : live ? Math.max(0, live.chips || 0) : Math.max(0, R.BUY_IN - own.stack - (own.rack || 0)), most = own ? Math.min(fill, own.stack + (own.rack || 0) + bring) : fill;
      topTo = own && idle && own.stack < most && !live?.setup?.tourney && live?.buys !== false ? most : 0;
      by("refill").hidden = !topTo || autoTopUp.checked && own.stack > 0; by("refill").disabled = paused || blocked;
      by("refill").textContent = `Top up to ${chips(most)}`;
      by("stand").hidden = !viewer; by("stand").disabled = pendingStand || blocked || !!live && !live.serverDeals && !idle;
      by("stand").textContent = pendingStand ? "Leaving after hand" : live && !live.serverDeals && !idle ? "Leave between hands" : "Leave seat";
      by("setup").hidden = !idle;
      controls.hidden = !legal || pendingStand || paused;
      // How a new seat joins (post or wait for the big blind), or the way back from sitting out.
      const state = own ? own.state ?? "playing" : "playing", planning = state === "waiting" || state === "postBB" || state === "waitBB";
      seatPlan.hidden = !(planning || state === "sittingOut") || pendingStand;
      if (!seatPlan.hidden) {
        // A seat sitting out the blinds passed over owes them (the rules' `owe`): coming back posts them.
        const owe = own.owe || 0, owed = owe === 3 ? "big and small blinds" : owe & 2 ? "big blind" : "small blind";
        const note = state === "sittingOut" ? owe ? `Sitting out · you missed the ${owed}; Deal me in posts it` : "Sitting out · Deal me in to play again" : state === "waiting" ? "You sat down mid-hand and join when it ends" : state === "postBB" ? owe ? `You post the missed ${owed} and play the next hand` : "You post the big blind and play the next hand" : "You play from the hand the big blind reaches you";
        if (planNote.textContent !== note) planNote.textContent = note;
        planPost.hidden = planWait.hidden = !planning || !!owe; planBack.hidden = planning;
        planPost.setAttribute("aria-pressed", String(own.plan === "post")); planWait.setAttribute("aria-pressed", String(own.plan === "wait"));
        planPost.disabled = planWait.disabled = planBack.disabled = blocked || paused;
      }
      // Pre-actions, while the visitor is in the hand and waiting for their turn.
      preRoot.hidden = !own || !own.inHand || own.folded || !own.stack || !!legal || idle || pendingStand || paused || blocked || state === "sittingOut";
      const key = legal ? `${index}:${s.hand}:${s.phase}:${s.version}` : "";
      if (legal) {
        by("fold").disabled = by("call").disabled = blocked;
        by("call").textContent = legal.check ? "Check" : `Call ${chips(legal.call)}${legal.call === own.stack ? " · All in" : ""}`;
        betOpener.textContent = s.currentBet ? "Raise…" : "Bet…";
        betOpener.disabled = raiseButton.disabled = amount.disabled = slider.disabled = !legal.canRaise || blocked;
        for (const b of presets) b.disabled = !legal.canRaise || blocked;
        amount.min = slider.min = String(Math.min(legal.min, legal.max)); amount.max = slider.max = String(legal.max);
        by("range").textContent = s.currentBet ? "Raise to" : "Bet";
        if (legal.canRaise && key !== turnKey) setAmount(betAmount(s, "min"), "min");
        if (!legal.canRaise) { raiseButton.textContent = "Raise unavailable"; amount.value = slider.value = String(legal.max); by("bet-help").textContent = "You can call or fold. Raising is not available for this action."; }
      }
      const seatText = own && !pendingStand ? { waiting: "Seated · waiting for this hand to end", waitBB: "Seated · waiting for the big blind", postBB: "Seated · posting the big blind next hand", sittingOut: "Sitting out · press Deal me in to play" }[own.state] : "";
      const turnText = paused ? "Demo paused · resume when ready" : seatText && !legal ? seatText : pendingStand ? "Walking · your remaining turns check or fold" : legal ? `Your turn · ${legal.check ? "check for free or bet" : chips(legal.call) + " to call"}` : idle ? own?.stack === 0 ? "Out of chips? Your refill is free." : !live && own && s.seats.every(p => !p || p === own) ? "Add a bot or wait for players" : s.result ? "Hand complete" : "Take a seat, add bots, deal a hand" : own?.folded ? "You folded · watching the hand" : own?.inHand && !own.stack ? "You’re all in · waiting for the result" : `${s.seats[s.turn]?.name || "Dealer"} to act`;
      const turnLabel = blocked ? live?.connection === "failed" ? "Connection stopped" : live?.connection === "reconnecting" ? "Reconnecting to your table…" : live?.busy ? "Sending your move…" : "Connecting to live tables…" : live && !["idle", "complete", "betting"].includes(s.fairPhase) ? fairName[s.fairPhase] || "Preparing the hand" : (live ? live.setup?.awaiting : practiceRules?.awaiting) && idle ? !live || live.host ? "Choose the table’s rules to deal" : "Waiting for the host’s rules" : live && idle && !s.result ? own ? "Ready when you are" : "There’s a seat for you" : turnText;
      if (by("turn").textContent !== turnLabel) by("turn").textContent = turnLabel;
      if (by("sheet-turn-label").textContent !== turnLabel) by("sheet-turn-label").textContent = turnLabel;
      by("sheet-turn").hidden = toolsNav.hidden || el.dataset.yourTurn !== "true";
      by("turn").classList.toggle("is-yours", !!legal && !paused && !blocked);
      by("turn-help").textContent = blocked ? live?.connection === "failed" ? "Reconnect to recover your seat on this device." : "Your next action unlocks when the table confirms this one." : legal ? legal.check ? "Checking keeps you in the hand for free." : "Call to match the bet, choose a raise, or fold this hand." : pendingStand ? "Your seat releases when this hand ends." : idle ? !own ? "Take any open seat. Everyone starts with " + chips(fill) + " free chips." : s.seats.filter(p => p && p.stack > 0).length < 2 ? live?.serverDeals ? "The dealer waits for another player to sit down." : live ? "One more player is needed. Anyone seated can deal." : "Add opponents, then deal when you’re ready." : live?.serverDeals ? "The next hand deals shortly." : "Deal when the table is ready. Nobody owns the table." : own?.folded ? "You can watch or walk. Live players must stay connected." : !own ? "Watch this hand. Seats open when it finishes." : "Stay connected. You’ll be told when it’s your turn.";
      by("result").hidden = !s.result; by("result").textContent = resultText(s);
      by("result-summary").hidden = !s.result;
      by("result-summary").textContent = !s.result ? "" : s.result.pots.some(pot => !pot.refund && pot.winners.includes(ownIndex)) ? `You collect ${chips(R.won(s.result, ownIndex))}` : "Hand complete";
      const log = s.history.slice(-8).join("\n") || "The gorilla is ready. Take a seat to begin.";
      if (log !== lastLog || drawBits >= 0) { by("log").textContent = log; by("log").scrollTop = by("log").scrollHeight; lastLog = log; }
      if (drawBits >= 0) {
        const bits = drawBits, winner = drawWinner;
        drawBits = drawWinner = -1;
        if (fresh || !s.draw) el.removeAttribute("data-drawing");
        else setDraw(bits, winner);
      }
      const historyKey = `${index}:${recorded[index]}`;
      if (historyKey !== lastHistory) {
        by("history").replaceChildren();
        if (!history[index].length) make("li", "", by("history")).textContent = "Completed hands will appear here.";
        for (const item of history[index]) make("li", "", by("history")).textContent = item;
        lastHistory = historyKey;
      }
      auto.checked = autoDeal;
      by("pause").textContent = paused ? "Resume practice" : "Pause practice"; by("pause").setAttribute("aria-pressed", String(paused));
      // A new hand at the table shown, not one met by switching tables or on the visit's first update: the dealer deals.
      if (!switched && previous && s.hand !== lastHand) { clearTimeout(dealTimer); dealer.dataset.dealing = ""; dealTimer = setTimeout(endDeal, 700); }
      if (switched || paused || blocked) foley?.stop();
      if (!paused && !blocked && !switched && previous) {
        if (s.result && !previous.result) {
          foley?.stopAlerts(true);
          cue(s.result.pots.some(pot => !pot.refund && pot.winners.includes(ownIndex)) ? "win" : "pot");
        // The action reaching the visitor plays nothing (the maintainer's choice); a warning still sounding from the turn
        // before is cut, the expiry's bell let finish.
        } else if (legal && !pendingStand && (!previous.legal || s.phase !== previous.phase)) foley?.stopAlerts(true);
        else if (!legal && previous.legal) foley?.stopAlerts(true);
      }
      if (switched) { if (clockSeat >= 0) seats[clockSeat].clock.hidden = true; clockSeat = -1; clockEnd = -1; clockTime = -1; }
      turnKey = key; lastHand = s.hand; lastIndex = index; lastClock = null;
    };
    // The decision clock on the acting seat's plaque, each frame the table view shows: `c` the snapshot's `clock` (or
    // null), `now` the table clock it is kept in, `mine` whether the visitor holds a seat at this table, `held` whether
    // the clock stands still (practice paused). Writes the bar only when its step (1%), stage or number changes.
    let clockSeat = -1, clockEnd = -1, clockStep = -1, clockStage = "", clockNumber = -2, clockTime = -1;
    const clock = (c, now, mine, held) => {
      const at = c ? c.seat : -1;
      if (at !== clockSeat || c && c.actEnd !== clockEnd) {
        if (clockSeat >= 0) seats[clockSeat].clock.hidden = true;
        clockSeat = at; clockEnd = c ? c.actEnd : -1; clockStep = -1; clockStage = ""; clockNumber = -2; clockTime = now;
        if (at >= 0) seats[at].clock.hidden = false;
      }
      if (at < 0) return;
      const n = seats[at], left = Math.max(0, c.actEnd - now), bank = now >= c.actEnd && c.bankEnd > c.actEnd;
      const fraction = bank ? Math.max(0, c.bankEnd - now) / (c.bankEnd - c.actEnd) : Math.min(1, left / (c.span || R.ACT_TIME));
      // (as the seated panel's bar: another seat's ring in violet, the visitor's own green to yellow to red, a bank in blue)
      const own = snapshot?.seats[at]?.id === viewerId;
      const step = Math.round(fraction * 100), stage = (bank ? "bank" : fraction > 0.5 ? "green" : fraction > 0.25 ? "yellow" : "red") + (own ? " mine" : "");
      const number = bank ? Math.ceil(Math.max(0, c.bankEnd - now)) : Math.ceil(left);
      if (step !== clockStep) { clockStep = step; n.clockBar.style.strokeDashoffset = String(100 - step); }
      if (stage !== clockStage) { clockStage = stage; n.clock.dataset.stage = stage; }
      if (number !== clockNumber) { clockNumber = number; n.clockNum.textContent = number < 0 ? "" : String(number); }
      if (mine && own && !held && !viewBusy && (!live || live.connection === "live" && !live.busy)) {
        // Crossings, not remaining-time tests: no stale warnings on table switch, reconnect or resumed play.
        // The ticking TICK_AT seconds before the action clock runs out, the bell as the time runs out; the time bank
        // starting plays nothing (the maintainer's choice; its knock, `bank`, is still packaged).
        if (clockTime < c.bankEnd && now >= c.bankEnd) cue("expired", true);
        else if (clockTime > 0 && clockTime < c.actEnd - TICK_AT && now >= c.actEnd - TICK_AT && now < c.actEnd) cue("alert", true);
      }
      clockTime = now;
    };
    const setPre = kind => { for (const b of preButtons) b.setAttribute("aria-pressed", String(b.dataset.pre === kind)); };
    const countdown = (seconds, enabled) => {
      const text = live ? seconds < 0 ? "" : seconds === 0 ? "Waiting for table update" : `Table timer · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : paused ? "Practice paused" : enabled && snapshot?.result ? `Next hand in ${seconds}s` : "";
      if (text !== lastClock) {
        by("countdown").textContent = text;
        by("sheet-clock").textContent = live && text ? " · " + text : "";
        lastClock = text;
      }
      // The timer keeps its place and size with nothing to say, so the status strip never reflows around it.
      by("countdown").classList.toggle("idle", !text);
      by("countdown").classList.toggle("urgent", !!live && seconds >= 0 && seconds <= 15);
    };
    // The rules the visitor chose for the practice table they sit at (scene-poker.js `hostPractice`), else null.
    let practiceRules = null;
    const setPracticeRules = value => { practiceRules = value; };
    const setLive = value => {
      // Joining or leaving the live tables swaps every table's state, so the next update counts as a switch: no deal.
      // So does coming back live after connecting, reconnecting or a stopped connection's retry, which brings a new session.
      if (!value !== !live || value && value.connection === "live" && live?.connection !== "live") { lastIndex = -1; clockTime = -1; foley?.stop(); }
      const had = live?.chips, waited = !!live?.setup?.waiting;
      live = value; by("fairness").hidden = !live;
      if (rulesDialog.open && (had !== live?.chips || waited !== !!live?.setup?.waiting)) showRules();
      const connection = viewBusy ? "connecting" : live?.connection || "practice";
      el.dataset.connection = connection;
      by("mode-badge").textContent = live ? "LIVE TABLE" : "PRACTICE";
      by("connection").textContent = connection === "practice" ? "Practice · on your device" : connection === "failed" ? "Connection stopped" : connection === "reconnecting" ? "Reconnecting · waiting for table" : connection === "connecting" ? "Connecting to live tables…" : ["betting", "complete"].includes(live.phase) ? "Connected · shuffle checked" : "Connected · " + (fairName[live.phase] || "waiting for players");
      by("reconnect").hidden = connection !== "failed";
      // A signed-in visitor plays only the hosted live tables: no way back to practice, and the floor connects by itself.
      const liveOnly = !!BL.pokerLive && BL.pokerLive.hosted();
      by("connect").hidden = !!live || liveOnly; by("practice").hidden = !live || liveOnly;
      by("forget").hidden = !live?.recoverable;
      by("nickname").disabled = !!live?.recoverable;
      by("connect").disabled = viewBusy;
      quickButton.disabled = viewBusy;
      by("practice").disabled = viewBusy || !!live?.busy;
      by("live-label").textContent = viewBusy ? "Connecting to the live floor…" : live?.recoverable ? "Live tables · your Ooga name · recovery saved here" : live ? "Live tables · free chips · human opponents" : liveOnly ? "Signed in · connecting you to the live tables…" : "Practice is ready now. Live tables need a connected poker service.";
      by("bots").hidden = by("pause").hidden = !!live; auto.parentElement.hidden = !!live;
      quickButton.hidden = !!live;
      if (live) {
        by("fair-status").textContent = `${fairName[live.phase] || "Connecting"}${live.total ? ` · ${live.checked}/${live.total} shuffles checked` : ""}`;
        by("proof-root").textContent = live.root ? "Record fingerprint: " + live.root : "";
        by("verify").disabled = by("export").disabled = !live.exportable || live.busy || connection !== "live";
      }
    };
    // Ask Ooga To Move's bar while the visitor's Ooga holds a guest overhead: what the aim says and the keys, written
    // only when they change; null hides it.
    const carryBar = by("carry"), carryHint = by("carry-hint"), carryKeys = by("carry-keys"), throwButton = el.querySelector('[data-poker-action="throw"]');
    const carry = (hint, keys = "", ready = false) => {
      carryBar.hidden = hint === null;
      if (hint === null) return;
      if (carryHint.textContent !== hint) carryHint.textContent = hint;
      if (carryKeys.textContent !== keys) carryKeys.textContent = keys;
      throwButton.disabled = !ready;
    };
    // Share the Music fader with Sound levels. A local mute leaves
    // voice, table sounds and the concert clock alone.
    const nowLine = by("now-playing"), track = by("track");
    const muteMusic = by("music-mute"), volume = by("music-volume");
    // The music dialog (`openMusic`): the record playing, the same level as the pill, and the program, its rows by key.
    const musicDialog = by("music"), musicList = by("music-list"), musicClose = by("music-close");
    const musicMute = by("music-dialog-mute"), musicVolume = by("music-dialog-volume"), musicLevel = by("music-dialog-level");
    const musicRows = new Map();
    if (hud) hud.dismissOutside(musicDialog, () => musicDialog.close());
    let resumeLevel = 1, musicNow = null, musicKind = "jazz", musicPrograms = null;
    const syncMusic = () => {
      const level = BL.sound.music, percent = String(Math.round(level * 100));
      if (level > 0) resumeLevel = level;
      for (const [range, button] of [[volume, muteMusic], [musicVolume, musicMute]]) {
        range.value = percent;
        range.setAttribute("aria-valuetext", percent + "%");
        button.dataset.silent = String(!level);
        button.title = level ? "Mute music" : "Restore music";
        button.setAttribute("aria-label", button.title);
      }
      musicLevel.textContent = level ? percent + "%" : "Muted";
      musicDialog.dataset.silent = String(!level);
    };
    const stopMusicWatch = BL.sound.watch(syncMusic);
    syncMusic();
    // Measure the original copy only, on a new credit or a change of available width.
    const fitCredit = new ResizeObserver(entries => {
      for (const { target, contentRect } of entries) {
        const strip = target.firstElementChild, text = strip.firstElementChild;
        const width = text.offsetWidth;
        if (contentRect.width && width > contentRect.width) {
          strip.dataset.repeat = text.textContent;
          strip.style.setProperty("--lap", (width + 24) / 21 + "s");
        } else delete strip.dataset.repeat;
      }
    });
    const creditLine = value => {
      const line = document.createElement("span"), strip = document.createElement("span");
      const text = document.createElement("span");
      text.textContent = value;
      strip.append(text); line.append(strip);
      fitCredit.observe(line);
      return line;
    };
    const nowPlaying = (song, loudest = "jazz") => {
      fitCredit.disconnect();
      nowLine.hidden = !song;
      if (!song) track.replaceChildren();
      else {
        const previous = track.lastElementChild, credit = document.createElement("span");
        credit.className = "poker-credit";
        credit.setAttribute("aria-hidden", "true");
        credit.append(creditLine(song.title), creditLine(song.by.replace(/ \([^)]+\)$/, "")));
        track.append(credit);
        if (previous) {
          previous.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: "forwards" }).onfinish = () => previous.remove();
          credit.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 230, duration: 470, easing: "ease-out", fill: "backwards" });
        }
        track.title = song.title + " · " + song.by + " · Open music credits";
        track.setAttribute("aria-label", track.title);
      }
      musicNow = song;
      if (musicDialog.open) { if (loudest !== musicKind) { musicKind = loudest; renderMusic(); } else showMusicNow(); }
      BL.hud.placeMic();
    };
    // The music dialog's head and the playing row follow the record. Between records on the jazz floor the room's synth
    // trio plays; between the quartet's movements, the players rest.
    const showMusicNow = () => {
      const song = musicNow, classical = musicKind === "classical", licence = by("music-licence"), work = by("music-work");
      by("music-state").textContent = song ? (classical ? "Now performing" : "Now playing") : classical ? "Between movements" : "Between records";
      by("music-title").textContent = song ? (classical ? song.movement : song.title) : classical ? "The High Rollers quartet" : "The house trio";
      by("music-by").textContent = song ? (classical ? song.composer : song.by) : classical ? "The next movement begins shortly" : "Playing live until the next record";
      work.hidden = !(classical && song);
      if (classical && song) work.textContent = song.work + " · " + song.by;
      licence.hidden = !song?.url;
      if (song?.url) { licence.href = song.url; licence.textContent = (classical ? "Public-domain recording" : song.licence) + " ↗"; }
      musicDialog.dataset.playing = String(!!song);
      for (const [key, row] of musicRows) {
        if (key === song?.key) row.setAttribute("aria-current", "true"); else row.removeAttribute("aria-current");
      }
    };
    const MUSIC_GROUPS = { jazz: ["Jazz floor", "record", "Level-matched 80 kbps AAC, with trims and rests."], lounge: ["Lounge", "record", CREDIT_NOTE + "."],
      quartet: ["High Rollers quartet", "movement", "Complete public-domain performances by the Musopen String Quartet, streamed as AAC from the original FLAC. The players bow from OpenScore's CC0 transcriptions."] };
    const musicRow = (track, n, classical) => {
      const row = document.createElement("li"), mark = document.createElement("span"), words = document.createElement("span");
      const title = document.createElement("b"), line = document.createElement("span"), artist = document.createElement("span");
      mark.className = "poker-music-n"; mark.dataset.n = String(n).padStart(2, "0");
      mark.append(musicDialog.querySelector(".poker-music-eq").cloneNode(true));
      const link = document.createElement(track.url ? "a" : "span");
      link.className = "poker-music-licence"; link.textContent = track.licence || "Public domain";
      if (track.url) { link.href = track.url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.referrerPolicy = "no-referrer"; link.title = track.licence + " · open the source"; }
      title.textContent = classical ? track.composer + " · " + track.movement : track.title;
      artist.textContent = classical ? track.work + " · " + track.length : track.by;
      line.append(artist, link); words.append(title, line);
      row.append(mark, words);
      musicRows.set(track.key, row);
      return row;
    };
    // The program heard loudest, as its own dialog: the jazz floor's records or the quartet's movements, in playing order.
    const renderMusic = () => {
      const { kind, tracks } = musicPrograms[musicKind], [name, unit, text] = MUSIC_GROUPS[kind], classical = musicKind === "classical";
      const section = document.createElement("section"), head = document.createElement("h4"), list = document.createElement("ol"), note = document.createElement("p");
      musicRows.clear();
      head.textContent = name; head.dataset.count = tracks.length + " " + unit + (tracks.length === 1 ? "" : "s");
      list.append(...tracks.map((t, i) => musicRow(t, i + 1, classical)));
      note.textContent = text;
      section.append(head, list, note);
      musicList.replaceChildren(section);
      musicDialog.dataset.kind = musicKind;
      showMusicNow();
    };
    // `programs`: { jazz, classical }, each { kind: "jazz" | "lounge" | "quartet", tracks }; `loudest` names the one shown.
    const openMusic = (programs, song, loudest) => {
      musicPrograms = programs; musicNow = song; musicKind = loudest;
      renderMusic();
      if (!musicDialog.open) musicDialog.showModal();
      musicDialog.focus();
      musicRows.get(song?.key)?.scrollIntoView({ block: "center" });
    };
    // The dealer's face, painted once a visit from the room's own gorilla (every table's dealer looks the same).
    const setDealer = agent => BL.hud.renderFaceIcon(by("dealer-face"), null, agent, 144);
    // Seated in the Table view, the seated HUD (poker-seated.js) carries the table's buttons, timer, hand and betting,
    // so the panel keeps only its table: its own header buttons and dock stand aside.
    const setSeatedHud = on => { el.toggleAttribute("data-seated-hud", !!on); };
    return { setSeatedHud, setDraw, openRules, retryRules, refreshRules: showRules, tableSound,
      get tableSounds() { return sound.checked; },
      setTableLevel(level, pan = 0, own = level, ownPan = pan) { tableLevel = level; tablePan = pan; panelLevel = own; panelPan = ownPan; },
      tableWash(deal, level = tableLevel, pan = tablePan) {
        if (!foley) return;
        const hear = deal && level > .02 && sound.checked && !paused && !BL.sound.muted && audio.state === "running";
        const time = hear ? deal.slideTime : -1;
        let strength = 1;
        if (time >= 0 && deal.ribbonDuration) {
          // The run uses smoothstep. Its speed peaks halfway across the felt.
          const u = time / deal.ribbonDuration;
          strength = 4 * u * (1 - u);
          pan += .32 * deal.ribbonX * level * (1 - Math.abs(pan));
        }
        foley.wash(time, hear ? deal.rate : 1, level, pan, strength);
      },
      toggleTableSounds() { sound.click(); },
      dealerTurnSound() {
        if (sound.checked && !BL.sound.muted && audio?.state === "running") foley?.play("turn", true, 0, 0, .6);
      },
      // The seat menu for a chair tapped in the seated 3D view (scene-poker.js `onChairUp`), where it offers a change of seats.
      seatMenu(seat) { if (movable(seat)) openSheet("seat", seat, true); },
      // A held seat's card in place of Your seat (scene-poker.js `heldClock`): the time left inside a ring run down to `frac`
      // of the hold, with Sit back and Give up; "" for none.
      held(text, frac) {
        heldText = text; by("held").hidden = !text; el.toggleAttribute("data-seat-held", !!text);
        if (!text) return;
        by("held-clock").textContent = text; by("held-ring").style.setProperty("--held", frac);
      }, actions, get autoRefill() { return autoRefill.checked; }, get autoTopUp() { return autoTopUp.checked; }, get topTo() { return topTo; }, get rulesOpen() { return rulesDialog.open; }, openTools: () => openSheet("history", -1, true), dockTools, undockTools, get chipStyle() { return chipStyle; }, showChairPlayer, get chairView(){return chairView;}, get chairYaw(){return chairYaw;}, get chairPitch(){return chairPitch;}, update, countdown, clock, setPre, requestWalk, setFocused, setLive, setPracticeRules, closeRules() { if (rulesDialog.open) rulesDialog.close(); }, setDealer, setEmoteAvailable, closeEmoteMenu, showEmote, carry, nowPlaying, openMusic, get musicOpen() { return musicDialog.open; }, setConnecting(value) { viewBusy = !!value; setLive(live); }, notice: noticeText, get focused() { return focused; }, dispose() {
      if (leaveDialog.open) leaveDialog.close(); if (rulesDialog.open) rulesDialog.close(); closeSheet(); phone.removeEventListener("change",seatButtons); sheet.removeEventListener("cancel",cancelSheet); rulesDialog.removeEventListener("cancel", cancelRules); rulesStart.removeEventListener("input", pickStart);
      look.removeEventListener("pointerdown",lookStart);look.removeEventListener("pointermove",lookMove);
      look.removeEventListener("lostpointercapture",lookEnd);look.removeEventListener("keydown",lookKey);
      delete el.dataset.pokerEra;
      carry(null); nowPlaying(null); stopMusicWatch(); if (musicDialog.open) musicDialog.close(); musicList.replaceChildren(); musicRows.clear(); musicPrograms = null;
      clearTimeout(dealTimer); endDeal();
      if (clockSeat >= 0) seats[clockSeat].clock.hidden = true; clockSeat = -1; seatPlan.hidden = preRoot.hidden = true; setPre("");
      closeEmoteMenu(); for (let i = 0; i < seats.length; i++) showEmote(i, "");
      emoteOn = false; emoteLabel(false); for (const b of emoteButtons) b.hidden = true;
      if (hud) window.removeEventListener("pointerdown", notePress, true);
      foldHold.dispose(); undockTools(); settings.removeEventListener("click", onClick); settings.removeEventListener("change", onChange); el.removeEventListener("click", onClick); el.removeEventListener("input", onInput); el.removeEventListener("change", onChange);
      seatRoot.replaceChildren(); board.replaceChildren(); hand.replaceChildren(); potRoot.replaceChildren(); by("history").replaceChildren();
      el.removeAttribute("data-your-turn"); el.removeAttribute("data-connection");
      el.removeAttribute("data-hand-complete"); el.removeAttribute("data-drawing");
      disposed = true; soundEpoch++; sound.checked = false; removeEventListener("pointerdown", wake, true); removeEventListener("keydown", wake, true); setFocused(false); foley?.dispose(); foley = null; soundChannel.release(); shuffleFree = 0; if (audio) { audio.close().catch(() => {}); audio = null; }
    } };
  };
  // The lounge-only program's encoding note (the music dialog's Lounge group).
  const CREDIT_NOTE = "Re-encoded to AAC at 96 kbps; nothing cut or mixed";
  // Cold Storage's frozen coin (scene-poker.js): the padlock's dialog (#htlc-lock: the hash, one input, Unlock and Close)
  // and the pretend card (#htlc-pay: a carved PAY 1 SAT, one line, one button). Nothing here pays or sends anything:
  // Unlock hands the words to the scene's `check`, Pay calls the scene's `pay`. `closed` hears a close by a button,
  // Escape or a press outside once neither is open, after the input has let go of the keys; `hold` closes both for the
  // bolt without it. One a visit.
  const htlc = (hud, hash, { check, pay, closed }) => {
    const lock = document.getElementById("htlc-lock"), card = document.getElementById("htlc-pay"), form = lock.querySelector("[data-htlc='form']");
    const input = lock.querySelector("[data-htlc='input']"), wrong = lock.querySelector("[data-htlc='wrong']"), payButton = card.querySelector("[data-htlc='pay']");
    lock.querySelector("[data-htlc='hash']").textContent = hash;
    let held = false, gone = false;
    const onClose = () => { input.blur(); if (!gone && !held && !lock.open && !card.open) closed(); };
    const onSubmit = e => { e.preventDefault(); check(input.value); };
    const onClick = e => {
      const b = e.target.closest("button"); if (!b) return;
      b.blur();
      if (b.dataset.htlc === "close") lock.close();
      else if (b === payButton) pay();
    };
    form.addEventListener("submit", onSubmit); lock.addEventListener("click", onClick); card.addEventListener("click", onClick);
    lock.addEventListener("close", onClose); card.addEventListener("close", onClose);
    hud.dismissOutside(lock, () => lock.close()); hud.dismissOutside(card, () => card.close());
    const openLock = () => { held = false; wrong.hidden = true; input.value = ""; lock.showModal(); input.focus(); };
    // The card opens before the padlock closes, so the padlock's close never reads as the visitor walking away. It takes
    // the focus itself, not Pay's: an Enter held through Unlock, or a Space held from the act, would repeat onto the
    // button and pay at once. Tab reaches Pay.
    const openPay = () => { held = false; card.showModal(); if (lock.open) lock.close(); card.focus(); };
    const refuse = line => { wrong.textContent = line; wrong.hidden = false; input.select(); };
    const hold = () => { held = true; input.blur(); if (lock.open) lock.close(); if (card.open) card.close(); };
    const dispose = () => {
      gone = true; hold();
      form.removeEventListener("submit", onSubmit); lock.removeEventListener("click", onClick); card.removeEventListener("click", onClick);
      lock.removeEventListener("close", onClose); card.removeEventListener("close", onClose);
    };
    return { openLock, openPay, refuse, hold, dispose, get lockOpen() { return lock.open; }, get shown() { return lock.open || card.open; } };
  };
  BL.pokerHud = { create, leaveWarning, holdToFold, FOLD_HOLD_MS, htlc, betAmount, potChips, preDecision, position, resultText, showdownFive, winningCards, CREDIT_NOTE, AUTO_KEY };
})();
