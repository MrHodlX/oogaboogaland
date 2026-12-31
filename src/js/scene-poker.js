(() => {
  "use strict";
  // The room's models, rules, cards and HUD are deferred on a hosted page and arrive in `prepare`; its preset stays
  // in the page, since the island's BIFROST window is tinted by it.
  const BL = window.BL, S = BL.scene, Themes = BL.pokerThemes;
  const presets = { entrance: { yaw: 0, pitch: 0.48, dist: 18, target: { x: 0, y: 1, z: 17 } } };
  const MAP_NAMES = { gaming: "Poker", blackjack: "Blackjack", lifts: "Casino lifts", terrace: "Terrace", mirror: "₿IFRÖST", lookout: "Lookout", chapel: "Chapel" };
  const VIEW_NAMES = { entrance: "Overview", ...MAP_NAMES };
  // Looking at a poker table from overhead (`lookAt`); the wheel or a pinch brings the eye in and out between
  // TABLE_NEAR and TABLE_FAR of the view's own distance, `tableZoom` easing to the one asked for.
  const TABLE_NEAR = 0.4, TABLE_FAR = 1.3;
  // A drag turns the view round the table, from TABLE_TILT[0] up to the straight-down framing it opens with.
  const TABLE_TILT = [0.55, 1.48];
  let tableZoom = 1, tableZoomTo = 1;
  let tableView = false, entranceView = false, blackjack = null;
  const hallLights = new Float32Array(BL.glRenderer.POINT_LIGHT_CAPACITY * 8);
  const galleryLights = new Float32Array(hallLights.length);
  const renderOpts = { clear: [0.1, 0.12, 0.09], sky: [0.62, 0.57, 0.45], ground: [0.31, 0.36, 0.27],
    direct: [0.88, 0.77, 0.58], directStrength: 0.38, ambientFloor: 0.48, sun: { x: 0.2, y: 1, z: 0.3 },
    shadowCenter: { x: 0, y: 1.5, z: 0 }, shadowExtent: 35, stableShadowCasters: true, tightStaticBounds: true, crowdBatches: true, bloomStrength: 0.24,
    lights: hallLights, lightCount: 11 };
  let root, camera, input, hud, panel, pilot, fx, people, avatar, room, mirror, game, world, session, go;
  let leaving = false, timer = 0, selected = 0, pendingStand = false, seatTable = -1, shownCountdown = null;
  // The tables' count (pokerRules.TABLES) arrives with the deferred rules, so everything sized by it is made on the first
  // `enter`: each table's last snapshot, its hand timers and its bots' timers, and CHAIRS of every per-chair array.
  const targets = [];
  let TABLE_N = 0, CHAIRS = 0, btnSlide = null, btnSeat = null, snapshots = null, holeDealing = null, botUntil = null, botFor = null, botPot = null, botPlan = null, nextHand = null, completed = null, humanAt = null;
  // The visitor's pre-action at their own table (Check/Fold, Check or Call Any), ticked before their turn: `{ kind,
  // hand, phase, bet }`, the table's current bet when ticked. Taken the moment the turn comes; a new hand or street
  // clears it, and a changed bet voids Check and Call Any (Check/Fold never puts a chip in, so it stays). Null for none.
  let preAction = null;
  // Post or wait for the big blind, the choice a new seat takes, remembered on this device.
  const PLAN_KEY = "ooga-poker-seat-plan";
  const seatPlan = () => { try { return localStorage.getItem(PLAN_KEY) === "wait" ? "wait" : "post"; } catch { return "post"; } };
  const rememberPlan = plan => { try { localStorage.setItem(PLAN_KEY, plan); } catch { /* the choice still holds this visit */ } };
  // A practice table's auto deal, as this device last set it in the Options pane (poker-hud.js `AUTO_KEY`), or null
  // where it never has (the table's own then stands).
  const autoDealSaved = () => { try { const v = localStorage.getItem(BL.pokerHud.AUTO_KEY); return v === "1" ? true : v === "0" ? false : null; } catch { return null; } };
  let HERO = "local-player", connecting = false, unsubscribeAccount = null, remotes = null, footsteps = null;
  let visit = 0, pendingLive = null, quickWait = -1;
  // The visitor's Ooga sits in a chair: the crew's resident hook holds it there (no fall, no walk pose) while the rest move.
  let seated = false;
  // A chair at a hosted table the visitor sat down in before the server gave it to them (`claimSeat`), as
  // `table * 9 + seat`, else -1: the seat request goes once the table's link is live (`claimSent`), and the visitor waits
  // in the chair, in their seat view, until the server's state seats them there. `unclaim`: let go after it was sent.
  // `ghostSeat`: a seat given after its claim was let go, which the visitor never sat in: stood up from as it comes,
  // without moving the Ooga walking the floor meanwhile.
  let claim = -1, claimSent = false, claimAt = 0, unclaim = false, ghostSeat = false, retake = false;
  // Which remote each of the room's chairs is honoured for this frame and last (poker-presence.js), and the resolver's one
  // input, made in `enter`: a table whose chairs changed hands rebuilds its figures and the panel its faces.
  let owner = null, lastOwner = null, lastBody = null, presenceInput = null;
  const seatOf = (t, s) => snapshots[t].seats[s];
  // Table emotes (poker-emotes.js), made in `enter`: for each of the room's chairs who sits there as last seen (the visitor's
  // Ooga or its remote record), the emoji showing and its time left, a count of the emotes it took (so a repeat restarts
  // the seat's pop), and the gesture playing and how far through it is; the panel's nine seats remember which chair's
  // emote they show. `heroChair` is the visitor's own chair, written in `sit`.
  let emoteBy = null, emoteEmoji = null, emoteTime = null, emoteCount = null, gestureKind = null, gestureT = null;
  let shownChair = null, shownCount = null, heroChair = -1, unsubscribeReactions = null;
  // A gesture dropped mid-run leaves no limb turned: the arms' y and a bowed head back to rest (the arms' x is the
  // sitting or standing pose's own, written every frame).
  const BOWS = ["armsUp", "headInHands", "shrug"];
  const settle = (cave, kind) => {
    const p = cave.parts;
    if (p.armL) p.armL.rotation.y = 0; if (p.armR) p.armR.rotation.y = 0;
    if (p.head && BOWS.includes(BL.pokerEmotes.GESTURES[kind])) p.head.rotation.x = 0;
  };
  const settleAt = k => {
    const by = emoteBy[k], kind = gestureKind[k];
    if (kind && by) { const cave = by === avatar ? avatar : remotes.body(by.id); if (cave) settle(cave, kind); }
  };
  const dropEmote = k => {
    settleAt(k);
    emoteEmoji[k] = ""; emoteTime[k] = 0; gestureKind[k] = 0; gestureT[k] = 0;
  };
  // A reaction from the room (id 0 is the visitor's own): it shows at the sender's chair, the visitor's while seated or
  // the one Level 1 matched that remote to, and plays its gesture there; a sender with no chair shows at none.
  const onReaction = (id, emoji) => {
    let k = -1;
    if (id === 0) { if (seated) k = heroChair; } else for (let c = 0; c < CHAIRS; c++) if (owner[c] && owner[c].id === id) { k = c; break; }
    if (k < 0) return;
    emoteEmoji[k] = emoji; emoteTime[k] = BL.pokerEmotes.SHOW_TIME; emoteCount[k]++;
    if (seatedUi && ((k / 9) | 0) === selected) seatedUi.pop(k % 9, emoji);
    const e = BL.pokerEmotes.byEmoji(emoji);
    // A gesture cut short by a newer one is settled first, so a bowed head or a turned arm the new one never writes is not left so.
    if (e && e.gesture) { if (gestureKind[k]) settleAt(k); gestureKind[k] = e.gesture; gestureT[k] = 0; }
  };
  // An emote goes to the room where it relays them, and comes back here as the page's own (id 0); with no live room
  // (signed out, a practice table, no backend) it plays at the visitor's own chair on this page alone.
  const roomEmotes = () => !!BL.net.state.reactions && BL.net.state.room === "live";
  const emote = id => {
    const e = BL.pokerEmotes.EMOTES.find(x => x.id === id);
    if (!e) return false;
    if (roomEmotes()) return BL.net.sendReaction(e.emoji);
    onReaction(0, e.emoji); return true;
  };
  // Tells and fidgets (poker-tells.js), made in `enter`: one tell state a chair, and one public view a table, refreshed
  // in `syncTable` and the only thing the tells are ever handed (never a snapshot, a seat or a card); whether a table's
  // view changed since it was last stepped; whether the tells run (not while a live table is down); the visitor's
  // reduced-motion wish (`calm`, no fidgets). `LOOK_YAW[j * 9 + s]` turns seat j's head toward seat s; a sweat bead sits
  // `BROW` of a figure's height over its root, scaled with it. A practice bot's decision is made by the rules' own
  // `botDecide` as its turn begins and taken at `botUntil` on the table clock, after a think time drawn by the spot
  // (`BL.pokerTells.think`); `botFor` and `botPot` name the turn it was drawn for (its clock's end and seat), and
  // `botPlan` holds the decision.
  let tells = null, tellViews = null, tellFresh = null, tellsOn = true, calm = false;
  // The tables' chips (poker-chips.js), made in `enter` with the room and dropped in `leave`; `sortPosed[k]` marks a
  // chair whose figure this page has reaching for its winnings pile, so its arms go back when it stops.
  let chips = null, sortPosed = null;
  // The table sounds' table (the one the visitor sits at or looks at, -1 none) and its dealer's riffles, cards, folds and its
  // chips' landings as last heard; `refilledFor`, the hand Auto refill last refilled after.
  let soundTable = -1, soundRiffles = 0, soundBridges = 0, soundCards = 0, soundFolds = 0, soundChips = 0, refilledFor = -1;
  const LOOK_YAW = new Float32Array(81), BROW = 0.844;
  // A figure that stops being posed at a chair keeps its own arms' x (sitting or standing): only what a tell turned goes back.
  const unbend = cave => { const p = cave.parts; BL.pokerTells.unreach(cave); if (p.armL) p.armL.rotation.y = 0; if (p.armR) p.armR.rotation.y = 0; if (p.head) { p.head.rotation.x = 0; p.head.rotation.y = 0; } };
  // Whoever sits at table i's seat j as drawn: the visitor's Ooga, a signed-in player's own, else the bot or stand-in.
  const figureAt = (i, j) => { const k = i * 9 + j; if (seated && k === heroChair) return avatar; const r = owner[k], b = r ? remotes.body(r.id) : null; return b || gameTables[i].actors[j]; };
  const lookFor = k => {
    if (tells.fidget[k] !== BL.pokerTells.FIDGET.LOOK) return 0;
    const i = (k / 9) | 0, j = k - i * 9, turn = tellViews[i].turn;
    return turn < 0 || turn === j ? 0 : LOOK_YAW[j * 9 + turn];
  };
  // A seated figure's arms and head this frame, over the sitting pose: its chosen emote's gesture wins (a turn a tell
  // left on the head put back first), else its tell or fidget. A sitter the emote pass has not yet taken in at this chair
  // is left alone this frame, since the chair is reset for it first.
  const seatPose = (cave, k, by) => {
    if (emoteBy[k] !== by) return;
    if (gestureKind[k]) { if (tells.posed[k]) BL.pokerTells.settle(cave); BL.pokerEmotes.gesture(cave, gestureKind[k], gestureT[k]); }
    else BL.pokerTells.pose(cave, tells, k, lookFor(k));
  };
  // Table i's tells place no props of their own: a fold's cards go to the dealer's burn pile (poker-deal.js) and an all
  // in's push moves the table's own chips (poker-chips.js), so the tossed pair stays hidden.
  const placeProps = i => { gameTables[i].hideToss(); };
  // A chair's tell cleared at once, its bead and any prop it showed with it, so nothing lingers while the table is not
  // stepped (a paused practice game).
  const resetChair = k => {
    const i = (k / 9) | 0;
    BL.pokerTells.reset(tells, k); gameTables[i].setBeads(k - i * 9, 0); placeProps(i);
  };
  // A chair whose sitter changed: the one leaving, if a tell turned it and it is still here, is put back; the chair starts clean.
  const dropTell = k => {
    const old = emoteBy[k];
    if (old && tells.posed[k]) { const cave = old === avatar ? avatar : remotes.body(old.id); if (cave) unbend(cave); }
    resetChair(k);
  };
  // The floor listens to just one nearby dealer. On changing tables take a fresh baseline,
  // so a walk past a finished hand never plays it back. The panel keeps its own mix.
  const floorLife = () => {
    const pending = new Float64Array(hallCount).fill(-1), special = new Uint8Array(hallCount), shower = new Uint8Array(hallCount);
    let last = -1, cards = 0, riffles = 0, bridges = 0, folds = 0, chipsIn = 0, quiet = 0, encore = 0;
    const forget = i => { if (i < hallCount) pending[i] = -1; if (last === i) last = -1; };
    const award = (i, s, won) => {
      let flash = false, royal = false, coins = false;
      for (let j = 0; j < won.length; j++) {
        if (!(won[j] > 0)) continue;
        if (won[j] >= BL.pokerCrowd.BIG_POT) flash = true;
        if (won[j] >= 100 && s.seats[j] && !s.seats[j].bot) coins = true;
        if (BL.pokerBlockLight.royal(s,j)) royal = true;
      }
      if (flash || coins || royal) {
        pending[i] = s.hand;
        special[i] = royal ? 2 : flash ? 1 : 0;
        shower[i] = coins || royal ? 1 : 0;
      }
    };
    const update = (dt, focus, hall) => {
      quiet -= dt; encore -= dt;
      let nearest = -1, range = FADE_GONE * FADE_GONE;
      for (let i = 0; i < hallCount; i++) {
        const p = pokerPlaces[i], d = (p.x-EAR.x)**2 + (p.z-EAR.z)**2;
        if (hall && focus < 0 && d < range && heardAt(p) > 0) { nearest = i; range = d; }
        if (pending[i] < 0) continue;
        const s = snapshots[i];
        if (!s?.result || s.hand !== pending[i]) { forget(i); continue; }
        if (gameTables[i].deal.beforeResult) continue;
        pending[i] = -1;
        if (!hall || (focus >= 0 ? focus !== i : d > 144)) continue;
        const royal = special[i] === 2;
        if (shower[i] && (focus === i || royal)) room.hall.halving.award(i);
        if (!special[i] || (!royal && encore > 0)) continue;
        evening.celebrate(i,royal);
        crowd.celebrate(i,royal);
        if (royal) { audio.flourish(p.x,p.z); hud.toast("Royal flush · Table "+(i+1)); }
        encore = 9;
      }
      // The high rollers' tables are passed on their deck as the hall's are on its floor (`heardAt` hears one level only).
      // (and the private room's inside it)
      for (let i = hallCount; i < pokerPlaces.length; i++) {
        const p = pokerPlaces[i], d = (p.x-EAR.x)**2 + (p.z-EAR.z)**2;
        if (hall && focus < 0 && d < range && heardAt(p) > 0) { nearest = i; range = d; }
      }
      if (nearest >= 0) {
        const deal = gameTables[nearest].deal, landed = chips.tables[nearest].landed;
        // The floor's chip and deal throttle is longer than the gap between two folds.
        if (nearest === last && deal.folds > folds) {
          const p = pokerPlaces[nearest];
          panel.tableSound("fold", deal.folds - folds, onRugAt(p, "poker"), panTo(p));
        }
        if (nearest === last) {
          const kind = deal.bridges > bridges ? "bridge" : deal.riffles > riffles ? "interleave" :
            quiet > 0 ? "" : landed > chipsIn && chips.tables[nearest].holder.visible ? "chip" : deal.cards > cards ? "card" : "";
          if (kind) {
            const p = pokerPlaces[nearest], gain = heardAt(p), onRug = onRugAt(p, "poker");
            if (onRug > .02) panel.tableSound(kind,1,onRug,panTo(p),deal.shuffleRate);
            if (!calm && nearest < hallCount) evening.power[nearest] = Math.max(evening.power[nearest], (kind === "card" ? .085 : .17)*gain);
            quiet = .14;
          }
        }
        cards = deal.cards; riffles = deal.riffles; bridges = deal.bridges; folds = deal.folds; chipsIn = landed;
      }
      last = nearest;
      return nearest;
    };
    return { award, forget, update };
  };
  // A table the page stops stepping (the session switched, a live table went down): its figures settle, its props hide,
  // and when it comes back its next step takes it in afresh, replaying nothing.
  const forgetTable = i => {
    floorEvents?.forget(i);
    const view = gameTables[i];
    for (let j = 0; j < 9; j++) { if (tells.posed[i * 9 + j]) { const f = figureAt(i, j); if (f) BL.pokerTells.settle(f); } view.setBeads(j, 0); }
    view.hideToss(); BL.pokerTells.forget(tells, i); tellFresh[i] = 0; botUntil[i] = 0; botFor[i] = -1; botPot[i] = -1; botPlan[i] = null;
  };
  // A seated figure sorting a won pot reaches for its winnings pile a pick at a time (`chips.reach`), only while no tell,
  // fidget or emote has its arms; when it stops, its arms go back to the sitting pose.
  const poseSorters = i => {
    for (let j = 0; j < 9; j++) {
      const k = i * 9 + j, r = chips.reach(i, j);
      if (!r && !sortPosed[k]) continue;
      const f = figureAt(i, j);
      if (!f || tells.posed[k] || gestureKind[k]) { sortPosed[k] = 0; continue; }
      if (r) { const p = f.parts; if (p.armR) { p.armR.rotation.x = -0.9 - 0.6 * r; p.armR.rotation.y = 0.25 * r; } if (p.armL) { p.armL.rotation.x = -0.9 - 0.3 * r; p.armL.rotation.y = -0.1 * r; } sortPosed[k] = 1; }
      else { sortPosed[k] = 0; BL.pokerTells.settle(f); }
    }
  };
  // Table i's tells for this frame, run only with a fresh view, someone on turn or a tell still running (a table with
  // nobody in a hand does nothing): its bots and stand-ins posed, each seat's sweat shown at the brow of the figure in
  // that chair (none over a chair whose sitter is out of it, as a visitor walking the floor while holding the seat), and
  // its props placed.
  const stepTells = (i, dt) => {
    const T = BL.pokerTells, v = tellViews[i];
    if (!snapshots[i]) return;
    // The result's tells (a cheer, a slump) wait for the dealer to show it, as the pot does: a runout still being dealt
    // gives nothing away.
    const over = snapshots[i].result ? 1 : 0;
    v.ended = !!over && !gameTables[i].deal.beforeResult;
    if (!(tellFresh[i] || v.turn >= 0 || tells.busy[i] || tells.hand[i] === -1 || over !== tells.ended[i])) return;
    tellFresh[i] = 0;
    // A look at its hand waits for the hand to be dealt.
    tells.hold[i] = gameTables[i].deal.dealing ? 1 : 0;
    T.step(tells, i, v, dt, Math.random, calm);
    // A table off in the distance keeps its tells' state, so they fire on time, but poses nobody (#959 part 14).
    if (!nearTable[i]) return;
    const view = gameTables[i];
    for (let j = 0; j < 9; j++) {
      const k = i * 9 + j, level = tells.sweat[k], f = level ? figureAt(i, j) : null;
      if (f) {
        view.setBeads(j, level);
        const bead = view.beadAt(j);
        if (bead) bead.position.y = f.root.position.y + f.root.scale.y * BROW * f.traits.height + 0.02;
      } else view.setBeads(j, 0);
      const actor = view.actors[j];
      if (actor) { T.pose(actor, tells, k, lookFor(k)); const e = k === debugPeek ? 1 : T.peekLift(tells, k); if (e > 0) reachPair(actor, i, j, e, true, REACH_SIDE_HIDE); }
    }
    placeProps(i);
  };
  // A practice bot on turn: as the turn begins (a new clock at the table) the rules' `botDecide` makes the decision and
  // a think time is drawn for it by the spot and the bot's own tempo, hashed from the name of the figure in its chair,
  // always inside its action clock; the decision is taken when the time is up. Returns whether the table changed.
  // (under debug, `botsHeld` keeps every practice bot from acting, for a check that plays their hands itself)
  let botsHeld = false;
  const botThink = (i, now) => {
    if (botsHeld) return false;
    const s = snapshots[i], c = s.clock, p = c ? s.seats[c.seat] : null;
    if (!p || !p.bot) return false;
    const t = session.tables[i];
    if (botFor[i] !== c.actEnd || botPot[i] !== c.seat) {
      botFor[i] = c.actEnd; botPot[i] = c.seat;
      const d = botPlan[i] = BL.pokerRules.botDecide(t, p.id);
      if (!d) return false;
      const allIn = d.action === "raise" ? d.amount === p.roundBet + p.stack : d.action === "call" && s.currentBet - p.roundBet >= p.stack;
      const T = BL.pokerTells, actor = gameTables[i].actors[c.seat], name = actor ? actor.traits.name : p.name;
      botUntil[i] = now + T.think(T.thinkKind(tellViews[i], d.action, allIn), name, Math.random(), Math.random(), Math.random(), c.actEnd - now, c.bankEnd - c.actEnd);
    }
    const d = botPlan[i];
    // A computer opponent waits for the cards being dealt to land before it acts.
    if (!d || now < botUntil[i] || gameTables[i].deal.dealing) return false;
    botPlan[i] = null;
    try { t.act(p.id, d.action, d.amount); } catch (error) { session.autoDeal[i] = false; panel.notice(error.message); }
    if (t.version === gameTables[i].version) return false;
    syncTable(i); return true;
  };
  // The time the deal needs between hands, where the table's dealer says (the collect, shuffle and chip sorting), and
  // whether it is ready to deal: with neither said, the five seconds and ready.
  const dealReady = i => { const d = gameTables[i].deal; if (!d || d.ready === undefined) return true; return typeof d.ready === "function" ? !!d.ready() : !!d.ready; };
  // The room's music and sound (poker-audio.js): where the visitor hears from, written in place each frame, the crowd's
  // footfalls handed on to it, and whether a table's result may be celebrated on the floor (not on the visit's first refresh).
  let market = null, weather = null, sunrise = 0;
  let slots = null, slotGuests = null;
  let audio = null, cheers = false, gameCtx = null, unlistenBlock = null;
  let galleryLifts = null, journey = null, engineBlockAge = Infinity;
  // The floor inlay travels once. The chandeliers hold their light on the same wall clock
  // so returning from a background tab cannot extend the show.
  let blockLightStart = -Infinity, pulseSerial = 0;
  // A new visit can join a show already in flight. Only this visual
  // layer resumes. Witnesses, ledger entries and chimes stay live-only.
  const lightBlock = (now, height, hash, epoch, live = false) => {
    // The inlay responds immediately to a live block. The procession
    // follows on the common beat, including when entering partway through.
    blockLightStart = Date.now() + (live ? 0 : epoch - now);
    blockLight.start(blockLightStart, height);
    procession.start(epoch, height, hash);
    pulseSerial = renderOpts.blockSky.serial;
  };
  const RIBBON_MS = 5200;
  let blockLight, evening, floorEvents, procession, compactFloor, coarsePointer, motionPreference;
  const motionChanged = () => { calm = motionPreference.matches; };
  const onDenBlock = (x,z,height) => {
    if(document.hidden)return;
    const now=BL.net.serverNow();
    const sky=renderOpts.blockSky;
    const epoch=sky.height===height && !sky.rehearsal && Number.isFinite(sky.epoch) ? sky.epoch : Math.ceil(now/4000)*4000;
    basement.ocean.block(height,now/1000);
    room.hall.mechanism.tip(height,calm,fx);
    const socket=BL.mempool.state,chain=BL.chain.snapshot;
    const hash=(socket.height===height && socket.tipHash) || (chain.height===height && chain.tipHash) || "";
    lightBlock(now,height,hash,epoch,true);
    journey?.block(now,height,hash);
    salons.heirlooms?.block(height,salon===0 && !calm);
    engineBlockAge = 0;
    const door = BL.pokerSalons.DOORS[0];
    audio.blockChime(salon===0 ? door[3] : x, salon===0 ? -door[2] : z);
  };
  const EAR = { x: 0, z: 0, fx: 0, fz: 1, nave: 0 };
  // The crowd walking the floor (poker-crowd.js), as many as the renderer's tier carries (half the
  // low tier's on a touch device), giving way to the bodies in
  // `crowdBodies`: the visitor's Ooga and the other players here, rewritten in place each frame.
  let crowd = null, renderer = null, crowdTimer = 0;
  const CROWD_CAP = { high: 64, medium: 40, low: 24 }, SMALL_CAP = 12, crowdBodies = [], ownBody = { x: 0, z: 0, radius: 0 };
  const crowdCap = () => renderer.kind === "canvas2d" || BL.pokerMarble.compact() ? SMALL_CAP : CROWD_CAP[renderer.quality];
  // The other players in the Den, each of whom takes a guest's place in the crowd.
  const playersHere = () => { let n = 0; for (const rec of BL.net.remotes.values()) if (rec.body && BL.remotePlayers.sameZone(rec)) n++; return n; };
  // The seated opponents who smoke (`pokerCrowdModels.SMOKERS`): `SEAT_SMOKES` cigar smoke batches a visit, shared out
  // each frame to the smokers seated nearest the view.
  const SEAT_SMOKES = 3, seatSmoked = [null, null, null], seatSmokedD = new Float64Array(SEAT_SMOKES), seatSmokedT = new Int32Array(SEAT_SMOKES);
  let seatSmokes = null;
  const smokeSeats = elapsed => {
    let found = 0;
    for (let i = 0; i < gameTables.length; i++) {
      const view = gameTables[i];
      for (let j = 0; j < view.actors.length; j++) {
        const a = view.actors[j];
        if (!a || !a.parts.cigar || !a.root.visible) continue;
        const dx = view.root.position.x + a.root.position.x - camera.position.x, dz = view.root.position.z + a.root.position.z - camera.position.z, d = dx * dx + dz * dz;
        let k;
        if (found < SEAT_SMOKES) k = found++;
        else if (d < seatSmokedD[SEAT_SMOKES - 1]) k = SEAT_SMOKES - 1;
        else continue;
        while (k > 0 && seatSmokedD[k - 1] > d) { seatSmoked[k] = seatSmoked[k - 1]; seatSmokedD[k] = seatSmokedD[k - 1]; seatSmokedT[k] = seatSmokedT[k - 1]; k--; }
        seatSmoked[k] = a; seatSmokedD[k] = d; seatSmokedT[k] = i;
      }
    }
    for (let k = 0; k < SEAT_SMOKES; k++) {
      if (k >= found) { seatSmokes[k].hide(); seatSmoked[k] = null; continue; }
      seatSmokes[k].update(elapsed, seatSmoked[k].parts.cigar, camera, gameTables[seatSmokedT[k]].root);
    }
  };
  const NO_ACTORS = [], CLEAR = { x: 0, z: 0 };
  // The night over the glass vault (cosmos.js): one rig a visit, made in `enter` (the lighter sky on the low tier and
  // Canvas 2D) and hung as the preset's `night.cosmos` says, on the scene's root. The far plane also clears the offshore water from the opposite terrace.
  const FAR = 2100;
  let cosmos = null, hallLightCount = 0, highLightCount = 0;
  // December's light snow outside the glass (poker-holiday.js), while the display stands; it shows wherever the night does.
  let snow = null;
  // On the Worker's page the island's driving rules hold in here too, and the Ooga driven is reported to the room
  // every frame, so signed-in players on the floor hear each other (voice needs a driven Ooga).
  const mayPossess = cave => BL.net.mayDrive(cave.traits.name, BL.contributors.stateFor(cave.contributor) === "working");
  const mayPick = c => !BL.net.mayDrive(c.name, BL.contributors.stateFor(c) === "working");
  const accountChanged = () => {
    if (!avatar) return;
    blackjack?.accountChanged();
    // A live game belongs to the account that joined it: signed out or switched, this page lets it go (the live seat
    // stays the server's, back on signing in again) and plays on locally (`toPractice`), rather than keeping a seat it
    // can no longer stand from.
    if (session?.live?.account && session.live.account !== String(BL.net.state.me?.id)) {
      panel.notice(seatTable >= 0 ? "Signed out of the live table: the game goes on here as practice, the other players now computer opponents." : "Account changed. Sign in to the original account to recover this game.");
      toPractice(true);
    }
    const released = BL.net.state.released;
    const denied = mayPossess(avatar) || (released && released.name === avatar.traits.name ? "That Ooga is no longer yours to drive" : null);
    BL.net.state.released = null;
    // Nobody walks the floor without an Ooga: one no longer theirs goes back out, where the island hands them their own.
    if (denied && people.player === avatar) { pilot.release(true); hud.toast(denied); leaveFloor(); }
    ensureLive();
  };
  // Back to this page's practice tables from the live ones, the live session let go. A visitor seated at a live table
  // (`carry`) plays on at a practice table built from it, in the same chair with the same chips, every other player in
  // it a computer opponent holding theirs. The hand in play cannot go on here, since its deck and the others' cards are
  // the server's: everyone's bets in it come back to their stacks, and this table deals the next hand. Its felt's limit
  // is as high as a hosted table's can be, and the felt carried over is seated before anything else, so no join has to
  // make room (which would cash an NPC down to a buy-in); racked chips go straight back on their racks.
  const toPractice = (carry = false) => {
    const at = seatTable, from = carry && at >= 0 && at !== suiteIndex ? session.tables[at].snapshot() : null, mine = from ? from.seats.findIndex(p => p?.id === HERO) : -1;
    if (seated && seatTable >= 0 && mine < 0) placeInAisle();
    for (let i = 0; i < TABLE_N; i++) forgetTable(i);
    world.poker.clock = Math.max(world.poker.clock, session.clock || 0);
    session.live.dispose(); session = world.poker; HERO = "local-player"; pendingStand = false; preAction = null; selected = session.selected || 0;
    seatTable = session.tables.findIndex(t => t.snapshot().seats.some(s => s?.id === HERO));
    if (mine >= 0) {
      const R = BL.pokerRules, t = R.create({ racks: true, draw: true }), felt = p => p.stack + p.totalBet, me = from.seats[mine];
      t.setStack(at>=hallCount?R.HIGH_STACKS.at(-1):R.STACKS.at(-1));
      const seat = (p, k, stack, racked) => k === mine ? t.join(HERO, "You", false, k, panel.chipStyle, stack, "post", racked) : t.join(BL.pokerCarry.botId(at, k), "Bot " + (k + 1), true, k, undefined, stack, "post", racked);
      // A seat with nothing on the felt sits with nothing on it (its rack, if any, racked), which needs no room either:
      // the visitor out of chips as they were, with practice's free refill to come.
      from.seats.forEach((p, k) => { if (p && (felt(p) > 0 || k === mine || p.rack > 0)) seat(p, k, felt(p), p.rack || 0); });
      // (a fresh table counts its hands from 1, so the live table's last finished hand is forgotten: `syncTable`'s result
      // handling would otherwise pass over the practice hand of that number)
      session.tables[at] = session.lent = t; session.autoDeal[at] = true; nextHand[at] = 5; completed[at] = 0;
      selected = seatTable = at; snapshots.fill(null); refresh(true); sit(mine); setView(true);
    } else { snapshots.fill(null); refresh(true); setView(false); }
    if (scene.debug) scene.debug.poker.session = session;
  };
  // A signed-in visitor plays only the live tables the Worker hosts (poker-live.js `hosted`): the floor connects them
  // as they arrive or sign in, a practice seat they held first is settled and stood up, and practice stays shut.
  const ensureLive = () => {
    if (!panel || leaving || connecting || session.live || !BL.pokerLive.hosted()) return;
    if (seatTable >= 0) {
      const t = session.tables[seatTable];
      // Signing in finishes an existing practice hand before switching to the account's tables.
      while (t.playing) { const s = t.snapshot(), p = s.seats[s.turn]; if (p.id === HERO) t.act(HERO, "fold"); else BL.pokerRules.botAction(t, p.id); }
      syncTable(seatTable); cashOut(t); seatTable = -1; pendingStand = false;
      if (seated) placeInAisle();
      setView(false);
    }
    connectLive().catch(error => panel?.notice(error.message));
  };
  const PRACTICE_ONLY = new Set(["quick", "join", "seat", "bots", "bot-add", "bot-remove", "bot-leave", "start", "refill", "auto", "pause", "fold", "call", "raise", "sitout", "practice"]);
  // The crowd's whole view of table i, from what every player sees: the pot, the phase, the hand, its winner (the first
  // non-refund pot's first, once the dealer shows the result) and whether anyone still in it is all in. Never a seat's cards.
  const publicState = (i, out) => {
    const s = snapshots[i];
    out.pot = s.pot; out.phase = s.phase; out.hand = s.hand;
    let winner = -1, allIn = false;
    if (s.result && !gameTables[i].deal.beforeResult) for (let k = 0; k < s.result.pots.length; k++) if (!s.result.pots[k].refund) { winner = s.result.pots[k].winners[0]; break; }
    for (let j = 0; j < s.seats.length; j++) { const p = s.seats[j]; if (p && p.inHand && p.stack === 0) allIn = true; }
    out.winner = winner; out.allIn = allIn;
    return out;
  };
  // Whether a human (the visitor or a live player) sits at each table, from its last snapshot: a table of computer
  // opponents alone deals itself from waiting too, every visit. The next hand there waits NEXT_FAR seconds instead of
  // five when the view is more than FAR_DEAL metres away, so the tables cost less while staying alive.
  const FAR_DEAL = 25, NEXT_FAR = 9;
  let dealerLag;
  // Keep time at every table. Stagger distant hands and always advance focused tables immediately.
  const dealerStep = (i, dt, elapsed, distance2, focused) => {
    dealerLag[i] += dt;
    const compact = compactFloor.matches || renderer.quality === "low", far = distance2 > FAR_DEAL * FAR_DEAL;
    if (!focused && (far || compact && distance2 > 14 * 14)) {
      const hz = compact ? (renderer.quality === "low" && far ? 5 : 8) : 15;
      const phase = elapsed * hz + i * .382;
      if (Math.floor(phase) === Math.floor(phase - dt * hz)) return 0;
    }
    const step = dealerLag[i]; dealerLag[i] = 0; return step;
  };
  const theme = Themes.club;
  // Cool skylight and weaker floor bounce leave shadow detail between the windows and hearth.
  const loungeFill={sky:[.32,.365,.48],ground:[.255,.21,.18],direct:[.72,.82,1],
    bloomStrength:.27,fog:[.105,.105,.12],fogNear:32,fogFar:152};
  // The hall's own fill (Themes.light written into `hallFill` on enter) and the chapel's, mixed by `k` (0 the hall's, 1
  // the chapel's) into these arrays of the scene's own, so neither preset's arrays are written. Canvas 2D has no haze in
  // the hall, so the chapel's comes on whole from halfway.
  const hallFill = {}, FILL = { sky: [0, 0, 0], ground: [0, 0, 0], direct: [0, 0, 0], fog: [0, 0, 0] };
  const mix3 = (out, a, b, k) => { out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; out[2] = a[2] + (b[2] - a[2]) * k; return out; };
  const applyFill = k => {
    if (k === fillShown) return;
    fillShown = k;
    if (k === 0) { Themes.light(renderOpts, renderer.kind); return; }
    const o = renderOpts, h = hallFill, l = loungeFill;
    o.sky = mix3(FILL.sky, h.sky, l.sky, k); o.ground = mix3(FILL.ground, h.ground, l.ground, k); o.direct = mix3(FILL.direct, h.direct, l.direct, k);
    if (h.fog) { o.fog = mix3(FILL.fog, h.fog, l.fog, k); o.fogNear = h.fogNear + (l.fogNear - h.fogNear) * k; o.fogFar = h.fogFar + (l.fogFar - h.fogFar) * k; }
    else if (k >= .5) { o.fog = l.fog; o.fogNear = l.fogNear; o.fogFar = l.fogFar; }
    else if (o.fog) { delete o.fog; delete o.fogNear; delete o.fogFar; }
  };
  const hearthLight=(lights,off,pulse,power)=>{
    const r=BL.pokerSalons.ROOMS[0],h=BL.pokerSalons.HEARTH_LIGHT;
    lights[off]=r.x+h.x;lights[off+1]=r.y+h.y;lights[off+2]=r.z-r.d/2+h.z;lights[off+3]=16;
    const glow=(1+pulse)*power;
    lights[off+4]=2.48*glow;lights[off+5]=1.08*glow;lights[off+6]=.32*glow;lights[off+7]=0;
  };
  const clamp = BL.math.clamp;
  // Only the first HALL_SLOTS lights (a table's each, then the chandeliers') change with the action in the hall. The fixed
  // lamps follow in tier order, put in on `enter` and again on walking back from the lounge, whose shrine lights take
  // slots past them.
  const installHallLamps = () => {
    const models = BL.pokerModels, lights = hallLights;
    let offset = models.HALL_SLOTS * 8;
    lights.set(models.CLUB_LIGHTS, offset); offset += models.CLUB_LIGHTS.length;
    hallLightCount = offset / 8;
    for (const lamps of [models.COLONNADE, models.LOUNGE_LIGHTS, models.GAME_LIGHTS]) {
      lights.set(lamps, offset); offset += lamps.length;
    }
    highLightCount = offset / 8;
  };
  let salons = null, salon = -1, telescope = null, shootout = null, rinkAsked = false, byScope = false, photo = null, terraceScope = null, basement = null, preparedBasement = null, preparedTreasury = null, treasury = null, suiteVisit = null, floorMemory = null, viewGroups = null, basementArea = "", updateWall, shownWins, shownPoker, nextMorningCheck = 0;
  let tablePrompt, tableQuestion, tableSit, tableWatch, roomLeave = null, chipsBoard = null, den = null, roomFocus = null, roomCanvas = null;
  const guardOffset=.82;
  const defaultPatrol=Object.freeze({patrol:true});
  let lastShaftFeet=0,fallingInShaft=false,atShaftLanding=false;
  let rollerState=null,unlistenRollers=null;
  let liftTestChips=null,liftEligible=null,liftCheckAt=0,liftRequestAt=0,liftWaitAt=0,localTrip=null;
  let leftLift=null,localCall=null,clearingLowerDoor=false;
  // The lower guard reads an approach from further off than the door's own reach (`GUARD_SEES`: across and out from the
  // door's front, m), so he steps across in good time rather than lunging at the last moment: he watches an Ooga that
  // walks toward the door (`GUARD_CLOSING`, m/s nearer it) and lets it go once it walks away as fast or leaves the area.
  const GUARD_SEES={x:4.6,z:7.5},GUARD_CLOSING=.35;
  let guardWatch=false,guardGap=-1;
  let rollerWarning=null,warningSeconds=-1,soloGuards=null;
  const soloLift=()=>BL.net.state.room!=="live" && !BL.net.state.me;
  // The server answers whether a signed-in player may ride only near the door. Until it does, the doorway and the guard
  // both go by the balance this page shows (tables included); the server still checks it before the lift takes anyone up.
  const entryAllowed=()=>soloLift()?(liftTestChips??savedChips())>=100000:liftEligible ?? (chipRest>=0 && chipRest+chipSeat>=100000);
  // An unanswered check is asked again after LIFT_RETRY ms (the server drops one whose last pose is still short of the
  // door), an answered one after LIFT_RECHECK; a wait longer than LIFT_WAIT is explained.
  const LIFT_RETRY=300,LIFT_RECHECK=5000,LIFT_WAIT=500;
  const liftOpenAt=floor=>!rollerState?.trip?(rollerState?.floor??0)===floor:
    BL.rollerMotion.canBoard(rollerState.trip,floor,BL.net.serverNow()) || floor===BL.rollerMotion.height && BL.rollerMotion.upperDocked(rollerState.trip,BL.net.serverNow());
  let wantTerracePack = true, liftRide = null, atClub = false, promenade = false;
  // Out on the crossing (poker-crossing.js): `crossing` is the zone the visitor's Ooga stands in this frame (`ZONE`: the
  // hall, the bridge, the island, the chapel), `doorOpen` how far the chapel's hinged leaves stand open (0 shut,
  // 1 fully open), `chapelLit` whether the light array holds the chapel's set rather than
  // the hall's, and `fillShown` how far the chapel's fill is mixed into the hall's (0 while the hall's own stands).
  // `packGate` and `packControl` are the offline edition's closed landing and its plaque at the bridge head, while the
  // lounge's art is still to choose.
  let crossing = 0, doorOpen = 0, chapelLit = false, fillShown = 0, packGate = null, packControl = null;
  // The fog over the crossing (poker-crossing.js `veil`), written into `veil` each frame from the walker's progress:
  // `crossingBridge` the bridge (its `far` part inside the fog bank), `fogBank` the bank itself and `bankTier` the
  // renderer tier it was built for, `chapelShown` whether the chapel, its island and the far bridge are drawn this frame,
  // and `chapelForced` a debug override of that (true or false; null follows the veil). `crossFog` is the fog colour the
  // scene owns, the hall's haze mixed into the bank's grey by the veil's `mix`, then into the nave's own past the sill.
  const veil = { near: 0, far: 0, mix: 0, sky: 0, sheets: 0, chapel: false, hallShown: true, set: 0, beams: 0 };
  const hallHaze = { near: theme.fogNear, far: theme.fogFar }, crossFog = [0, 0, 0], bankFog = [0, 0, 0];
  let crossingBridge = null, fogBank = null, bankTier = "", chapelShown = false, chapelForced = null, veilT = 0;
  // The secret way's arrival in Cold Storage (`ctx.place === "cold-storage"`): `tubeRise` seconds left of the Ooga's rise
  // from `TUBE_DEPTH` under the floor, the view held on the floor meanwhile; `tubeFx` the frost and whoosh still owed to
  // the first frame, once the room's ear stands there.
  const TUBE_RISE = 0.6, TUBE_DEPTH = 1.6;
  let tubeRise = 0, tubeFx = false;
  // A seat the live tables give back (`connectLive`) wins over Cold Storage: before it is taken, the Ooga goes back out
  // by the vault's door (DOORS[4]), whatever it was in the middle of there. A switch already under way stays under way.
  const quitColdStorage = () => {
    if (!tubeRise && !htlcHud.shown && bolt<0) return;
    tubeRise = 0; tubeFx = false;
    htlcHud.hold(); factoryReady.reset(); bolt = -1; treasury.glacier.seal.glow = 1;
    tubeHold(0);
  };
  const tubeHold = drop => {
    const r = BL.pokerSalons.ROOMS[1], t = BL.pokerSalons.TUBE, p = avatar.root.position;
    p.x = r.x + t.x; p.z = r.z + t.z; p.y = avatar.baseY + r.y - drop; avatar.root.rotation.y = Math.PI-.84;
  };
  // The unlocked Lightning shortcut is at the GENESIS stamp on the left of Block 0.
  const BOLT_TIME = 1.5, STREAKS = 14, WRONG_PREIMAGE = "Try the word to the left of the zero.", NO_HASH = "This browser cannot check a hash here";
  const STREAK = new Float32Array(STREAKS * 4);
  const STREAK_GOLD = "#ffd84a", STREAK_ICE = "#9fe4ff";
  let htlcHud = null, factoryReady = null, bolt = -1, iceGeo = null;
  // What a switch `go` accepted was for (`"bolt"`, `"floor"` out through the mirror), for `stay` when the director
  // abandons it; `exitHeld` keeps a refused walk out of the mirror from asking again until the Ooga steps back out of it.
  let departing = null, exitHeld = false;
  // The shards' two looks, made once a page as the reticle's are.
  const iceShards = () => iceGeo || (iceGeo = [
    BL.models.box({ w: 0.07, h: 0.05, d: 0.035, color: "#d8f1ff", emissive: 0.7 }),
    BL.models.box({ w: 0.045, h: 0.08, d: 0.03, color: "#a9dcf5", emissive: 0.55 })
  ]);
  const replayIce=()=>{
    const display=room.hall.iceChain;
    if(display.deliveryTime<BL.pokerGlacier.resetTime){hud.toast("Delivery in progress");return;}
    if(display.replay()){
      room.hall.mechanism.replay(calm,fx);
      hud.toast((display.historical?"Historical replay":"Replay")+" · Block "+display.heightAt(0)+" to storage");
    }
  };
  const nearIce=()=>{
    if (!pilot.player || seated || !avatar) return "";
    const p=avatar.root.position;
    if(salon<0 && Math.abs(p.y-avatar.baseY)<.5 && Math.hypot(p.x,p.z-BL.pokerGlacier.pressZ)<1.45)return "replay";
    if(salon<0 && !panel.focused && seatTable<0 && carry.phase===IDLE &&
      Math.abs(p.y-avatar.baseY)<.36 && room.hall.mechanism.near(avatar.root))return "turn";
    const exhibit=inTreasury()?BL.pokerGlacier.near(p.x,p.z):"";
    return exhibit==="genesis" && p.x< -1.3 && game.coldStorageOpen()?"shortcut":exhibit;
  };
  const useIce=kind=>{
    if(kind==="turn")room.hall.mechanism.turn(calm,fx);
    else if(kind==="lock")hud.openBoard(room.hall.mechanism.board());
    else if(kind==="replay")replayIce();
    else if(kind==="shortcut")openHtlc();
    else if(kind==="genesis")hud.openBoard(BL.pokerVaultReader.story(room.hall.iceChain));
    else if(typeof kind==="object"){
      hud.openBoard(treasury.glacier.inspect(room.hall.iceChain,kind));
    }
  };
  const sealNote=()=>{if(salon<0 && !document.hidden)audio.cue("seal",0,BL.pokerGlacier.pressZ);};
  const openHtlc = () => {
    if (bolt >= 0 || htlcHud.shown || leaving || roomLeave.open) return false;
    if(!game.coldStorageOpen()){hud.toast(doorHint(1));return false;}
    const p=avatar.root.position;
    if(!pilot.player || !inTreasury() || BL.pokerGlacier.near(p.x,p.z)!=="genesis"){
      hud.toast("Walk up to Block 0 to use the shortcut.");return false;
    }
    pilot.controls.reset(); pilot.setActive(false); hud.tooltip.hide();
    if (world.htlc.solved) htlcHud.openPay(); else htlcHud.openLock();
    return true;
  };
  const htlcClosed = () => { if (bolt < 0 && pilot) { pilot.controls.reset(); pilot.setActive(true); } };
  // The shortcut check, the same for Unlock and the debug handle: true once the words open it.
  // A browser without its hashing (`crypto.subtle`, as poker-crypto.js `ready` asks) says so in the dialog, once a try.
  const submitHtlc = async text => {
    const v = visit;
    let hex = "";
    try {
      if (!globalThis.crypto?.subtle) throw new Error("No hashing here");
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text).trim().toUpperCase())));
      for (const b of digest) hex += b.toString(16).padStart(2, "0");
    } catch { if (v === visit && htlcHud.lockOpen) htlcHud.refuse(NO_HASH); return false; }
    if (v !== visit || !htlcHud.lockOpen) return false;
    if (hex !== BL.pokerIce.HTLC.hash) { htlcHud.refuse(WRONG_PREIMAGE); return false; }
    world.htlc.solved = true;
    const p=treasury.glacier.seal.position;
    fx.burst(p.x,p.y,p.z,calm ? 8 : 26,iceShards(),1.6);
    htlcHud.openPay();
    return true;
  };
  const payHtlc = () => {
    if (!world.htlc.solved || bolt >= 0 || leaving || !inTreasury() || !pilot.player) return false;
    htlcHud.hold(); pilot.controls.reset(); pilot.setActive(false); hud.tooltip.hide();
    for (let i = 0; i < STREAKS; i++) { const a = Math.random() * Math.PI * 2; STREAK[i * 4] = Math.cos(a); STREAK[i * 4 + 1] = Math.sin(a); STREAK[i * 4 + 2] = 0.9 + Math.random() * 0.9; STREAK[i * 4 + 3] = Math.random(); }
    bolt = 0; factoryReady.commit();
    return true;
  };
  const boltFailed = () => {
    bolt = -1; treasury.glacier.seal.glow = 1;
    if (!BL.deferred.stale) hud.toast("The Lightning Factory could not be opened · try again");
    // The card again, which holds the keys until it closes and hands the Ooga back (`htlcClosed`), or pays again.
    htlcHud.openPay();
  };
  const stepBolt = dt => {
    const G = BL.factoryWindow.GLIDE;
    bolt += dt;
    const k = Math.min(1, bolt / BOLT_TIME);
    treasury.glacier.seal.glow = 1 + 2.4 * k * k;
    if (leaving) return;
    // The Ooga was taken from the visitor mid-bolt (`accountChanged`) and its way out fell through: nobody to carry.
    if (!pilot.player) { bolt = -1; treasury.glacier.seal.glow = 1; return; }
    factoryReady.step(G.hurry);
    if (factoryReady.failed || bolt > G.wait) boltFailed();
    else if (bolt >= BOLT_TIME && factoryReady.ready) {
      world.pilot = pilot.player.traits.name;
      if (go("factory", "conduit", true)) { leaving = true; departing = "bolt"; } else { world.pilot = null; boltFailed(); }
    }
  };
  // The channel lines: each streak runs in along its own heading to the seal on the overlay, faster as the glow rises.
  const drawStreaks = (c, project) => {
    const p=treasury.glacier.seal.position,s=project(p.x,p.y,p.z);
    if (!s) return;
    const x = s.x, y = s.y, k = Math.min(1, bolt / BOLT_TIME), reach = Math.hypot(innerWidth, innerHeight) * 0.6, len = 30 + 120 * k;
    c.lineWidth = 2 + 2 * k; c.lineCap = "round";
    for (let i = 0; i < STREAKS; i++) {
      const o = i * 4, t = (bolt * STREAK[o + 2] * (1 + k) + STREAK[o + 3]) % 1, r = reach * (1 - t) + 18;
      c.globalAlpha = Math.min(1, 3 * t) * (0.35 + 0.65 * k); c.strokeStyle = i & 1 ? STREAK_ICE : STREAK_GOLD;
      c.beginPath(); c.moveTo(x + STREAK[o] * (r + len), y + STREAK[o + 1] * (r + len)); c.lineTo(x + STREAK[o] * r, y + STREAK[o + 1] * r); c.stroke();
    }
    c.globalAlpha = 1;
  };
  const roofLevel = () => salon===2;
  const highTerrace = (x,y,z) => salon<0 && x>=BL.pokerVault.WALL_X && Math.abs(z)<=BL.pokerTerrace.halfSpan && y>=BL.pokerVault.FOOT-.02;
  let observedTable=null,tableObserver=null,observedSeats=null;
  const stopTableObserver=()=>{
    if(observedTable?.kind==="blackjack")blackjack?.observe(BL.blackjackRules.TABLES+observedTable.index,null);
    tableObserver?.close();tableObserver=observedTable=observedSeats=null;
  };
  const terraceLanding=()=>{
    const p=avatar.root.position,floor=BL.rollerMotion.height,feet=p.y-avatar.baseY-floor;
    const q=roofLevel() && !liftRide && !seated && !watching && !blackjack?.active && BL.highRollers.near(p.x,p.z);
    const watch=q && !(q.kind==="poker" && session.live?.serverDeals) && BL.net.state.me && rollerState?.admitted && BL.gameNet.offers(q.kind)?q:null;
    if(watch!==observedTable){
      stopTableObserver();
      if(watch){
        observedTable=watch;
        tableObserver=BL.gameNet.open(watch.kind,watch.name,{state:m=>{
          if(observedTable!==watch || !m.s?.game)return;
          observedSeats=m.s.game;
          if(watch.kind==="blackjack")blackjack.observe(BL.blackjackRules.TABLES+watch.index,observedSeats);
        }});
      }
    }
    if(!q || avatar.hopV>0)return;
    const top=BL.highRollers.tableTop(q,p.x,p.z);
    if(!Number.isFinite(top) || feet<top-.18 || feet>top+.15)return;
    let occupied=observedSeats?.seats.some(s=>s && !s.bot);
    if(q.kind==="poker"){
      const i=hallCount+q.index,t=session.tables[i];
      occupied ||= gameTables[i].version===t.version ? humanAt[i] : t.snapshot().seats.some(s=>s && !s.bot);
    }
    if(!occupied)for(const rec of remotes.actors()){
      const y=rec.y-floor;
      if(y<.02 || y>.38)continue;
      const chair=q.kind==="poker"?BL.pokerPresence.seatAt(pokerPlaces,BL.pokerModels.SEATS,rec.x,rec.y,rec.z):
        BL.blackjackTable.nearChair(blackjackPlaces,rec.x,rec.z,.30,rec.y);
      if(chair>=0 && (q.kind==="poker"?Math.floor(chair/9)===hallCount+q.index:Math.floor(chair/BL.blackjackRules.SEATS)===BL.blackjackRules.TABLES+q.index)){
        occupied=true;break;
      }
    }
    if(!occupied)return;
    // Start toward the nearest aisle, then search around the table for a clear landing beside the chairs.
    const R=BL.pokerSalons,room=R.ROOMS[2],angle=Math.atan2(p.z-q.z,p.x-q.x);
    for(let radius=3;radius<=7;radius+=.5)for(let n=0;n<24;n++){
      const a=angle+(n%2?1:-1)*Math.ceil(n/2)*Math.PI/12,x=q.x+radius*Math.cos(a),z=q.z+radius*Math.sin(a);
      if(!R.clear(salons.solids[2],room,x,z,x,z,avatar.bodyRadius) ||
        salons.high.bear.surfaceAt(x,z,floor,floor+avatar.traits.height)===Infinity ||
        remotes.actors().some(o=>Math.abs(o.y-floor)<1 && Math.hypot(x-o.x,z-o.z)<avatar.bodyRadius+.45))continue;
      p.x=x;p.z=z;p.y=floor+avatar.baseY;avatar.hop=avatar.hopV=0;return;
    }
  };
  const roofApproach = () => avatar && highTerrace(avatar.root.position.x,avatar.root.position.y-avatar.baseY,avatar.root.position.z);
  const roofHeight = (x,z) => BL.pokerSalons.roofHeight(x,z,renderer.kind==="canvas2d",salons.car.position.y);
  // Out past the hall's roof, the High Rollers' ice and its bridge, up on the rooftop: open water a flyer may cross,
  // west only as far as the crossing's water and never past the basin's far reaches.
  // Use the visible edge for a landing. The promenade takes care of
  // body clearance once the visitor is down beside the rail.
  const inWalls = (x,z) => Math.abs(z)<=BL.pokerVault.WALL_Z && x>=-BL.pokerVault.WALL_X-BL.pokerFloor.WEST_EXTENSION && x<=BL.pokerVault.WALL_X;
  // Keep the cornice under the feet
  // until the same sill the promenade sweeps against clears the whole body.
  // This also spans the narrow seam from the north glass to the ice rail.
  const overSill = (x,z,r) => {
    const sill=BL.pokerGlazing.SILL;
    return Math.abs(z)<sill.endOuter+r && x>-sill.outer-BL.pokerFloor.WEST_EXTENSION-r && x<sill.outer+r;
  };
  // The rear of the walkway's bounding rectangle includes the first
  // few metres of the vault. Neither the room nor its arch is open air.
  const underVault=(x,z)=>BL.pokerTreasury.inside(x,z) || BL.pokerTreasury.throat(x,z);
  const walkwayBand = (x,z,grow) => { const G=BL.pokerGlazing;
    return x<=G.RAIL.x+grow && !BL.pokerTerrace.contains(x,z) && !inWalls(x,z) && Math.abs(z)<=G.RAIL.z+grow && x>=-G.RAIL.x-BL.pokerFloor.WEST_EXTENSION-grow && !underVault(x,z); };
  // The chapel deck starts at the west rail, inside the walkway's splash
  // margin. Use its actual outline for the whole descent, including the join.
  const overChapelBridge = (x,z) => {
    const C=BL.pokerCrossing;
    return x<=C.HEAD_Z && C.worldZone(x,z)===C.ZONE.BRIDGE;
  };
  const walkGround = (x,z) => {
    if(overChapelBridge(x,z))return BL.pokerCrossing.DECK_Y;
    const r=avatar?avatar.bodyRadius:.4;
    return walkwayBand(x,z,.3) && !overSill(x,z,r)?BL.pokerGlazing.TERRACE.top:-Infinity;
  };
  const nearGround = (x,z) => walkwayBand(x,z,.6);
  // Over that ground, the height a flyer must keep to pass over its rails.
  const railTop = (x,z) => { const h=walkGround(x,z); return (h>-Infinity?h:BL.pokerGlazing.TERRACE.top)+BL.pokerGlazing.RAIL.h+.25; };
  const overWater = (x,z) => {
    const R=BL.pokerSalons;
    if(BL.pokerGalleryLifts.onLanding(x,z) || BL.pokerGalleryLifts.inBank(x,z) || underVault(x,z) || R.onBridge(x,z) || BL.pokerTerrace.contains(x,z) || inWalls(x,z) || nearGround(x,z))return false;
    return x>=-80 && x<=BL.pokerTerrace.outer(0) && z>=-180 && z<=75 && BL.pokerCrossing.worldZone(x,z)===BL.pokerCrossing.ZONE.HALL;
  };
  const onTerrace = (x, z) => salon < 0 && BL.pokerTerrace.contains(x, z);
  // On or over either aquarium floor: the galleries, the lounge and the suites, up to their ceilings.
  const inGalleries = (x,y,z) => salon<0 && BL.pokerBasement.floorAt(x,z,y)!==-Infinity;
  const packBelow = (x,y,z) => salon<0 && BL.pokerGalleryLifts.inBank(x,z) && z>=BL.pokerGalleryLifts.rear ||
    inGalleries(x,y,z) && !suiteVisit?.doorway(x,BL.pokerBasement.floorAt(x,z,y),z);
  const terracePackAllowed = cave => cave === avatar && pilot.player === cave && !seated && !cave.camp.seat && !panel.focused && !leaving &&
    carry.phase === IDLE && !liftRide && !galleryLifts?.inside && !loungeChair && !bridgeTime && (roofLevel() || roofApproach() || salon === 0 || outdoors() && !belowTerrace() ||
      packBelow(avatar.root.position.x,avatar.root.position.y-avatar.baseY,avatar.root.position.z));
  const packState = { owned: false, equipped: false, fuel: 0, blocked: false };
  const jetpackStatus = cave => {
    packState.owned = !!cave?.jetpackOwned;
    packState.equipped = !!cave?.jet;
    packState.fuel = cave?.jetFuel ?? 0;
    return packState;
  };
  const updateTerracePack = () => {
    const allowed = terracePackAllowed(avatar);
    if (avatar.jetpackOwned !== allowed) people.setJetpackOwnership(avatar, allowed);
    if (allowed && wantTerracePack && !avatar.jet) people.wearJetpack(avatar, BL.hubModels.jetpack(), BL.hubModels.jetFlame());
  };
  const toggleTerracePack = () => {
    if (!avatar || !terracePackAllowed(avatar)) return false;
    wantTerracePack = !avatar.jet;
    if (wantTerracePack) updateTerracePack();
    else people.removeJetpack(avatar);
    return true;
  };
  const nearbyTable = () => {
    if (pilot.player !== avatar || panel.focused || seated || salon >= 0 && !roofLevel() || leaving || carry.phase !== IDLE || photo.active || telescope.active) return -1;
    const p = avatar.root.position, models = BL.pokerModels;
    if (Math.abs(p.y - avatar.baseY - (roofLevel()?BL.rollerMotion.height:suiteAt>=0?suitePlace.y:0)) > .18) return -1;
    // Allow half a metre of open floor between the walker's body and a chair's collision shell.
    const gap = avatar.bodyRadius + .55, reach = models.CHAIR_RADIUS + gap;
    for (let i = 0; i < pokerPlaces.length; i++) {
      if (!onGamingFloor(i)) continue;
      const t = pokerPlaces[i], dx = p.x - t.x, dz = p.z - t.z;
      if ((seatTable >= 0 && i !== seatTable) || Math.abs(dx) > models.TABLE_HX + gap || Math.abs(dz) > models.TABLE_HZ + gap) continue;
      for (const chair of models.SEATS) if ((dx - chair.x) ** 2 + (dz - chair.z) ** 2 <= reach * reach) return i;
    }
    return -1;
  };
  // The empty chair at the table stood at that the visitor faces, as `table * 9 + seat`, else -1: within the same reach
  // as the table's prompt, the chair within FACE_COS of straight ahead, no player (nor a live guest's figure) in it, and the visitor holding no seat anywhere; or, stood up during a hand they were dealt into, their own chair there.
  // The one faced best wins; one only to the side still counts, so Y beside an open seat sits in it.
  // An NPC's chair counts only faced squarely (NPC_COS): sat down in once the NPC is out of the hand (it walks off); while it
  // plays one, claimed at a live table (`claimSeat`), the NPC picked up out of it at a practice table.
  const FACE_COS = 0.2, NPC_COS = 0.8;
  const leavingSeat = () => seatTable >= 0 && pendingStand && !ghostSeat && !!session.live && !!session.live.serverDeals;
  // A seat sitting out, held while its Ooga walks the Ember Den (`away`).
  const holding = () => seatTable >= 0 && session.away === seatTable && !seated && !panel.focused;
  // The time left on a held seat, under its Your seat button, written as the second changes (-2 not told yet).
  // (its bar as a share of the longest time left seen in this hold, so the length of a hold stays the server's)
  // (`sitBackWanted`: Sit back pressed on the held seat's card in another place, held-seat.js: arriving, they sit down)
  // (`backTo`: the blackjack table keeping the visitor's chair since their last page went, tried for `backFor` more seconds)
  let heldShown = -1, heldFull = 0, sitBackWanted = false, backTo = -1, backFor = 0;
  const heldClock = () => {
    const live = session.live, on = holding() && !!live;
    const left = !on ? -1 : live.releaseAt > 0 ? Math.max(0, Math.ceil(live.releaseAt - live.now())) : -2;
    if (left === heldShown) return;
    heldShown = left; heldFull = left < 0 ? 0 : Math.max(heldFull, left);
    panel.held(left === -1 ? "" : left === -2 ? "–:––" : `${(left / 60) | 0}:${String(left % 60).padStart(2, "0")}`, left < 0 || !heldFull ? 1 : left / heldFull);
  };
  const facedChair = () => {
    const i = nearbyTable();
    const own = (leavingSeat() || holding()) && seatTable === i;
    if (i < 0 || (seatTable >= 0 || pendingStand) && !own || !snapshots[i] || i === suiteIndex && !own && !suiteOpen()) return -1;
    const models = BL.pokerModels, T = pokerPlaces[i], p = avatar.root.position, ry = avatar.root.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry);
    const reach = models.CHAIR_RADIUS + avatar.bodyRadius + .55, seats = snapshots[i].seats;
    let best = -1, top = FACE_COS;
    for (let j = 0; j < models.SEATS.length; j++) {
      const npc = !own && npcAt(i, j);
      if (own ? !seats[j] || seats[j].id !== HERO : npc ? !seats[j] || seats[j].claimed : seats[j]) continue;
      const dx = T.x + models.SEATS[j].x - p.x, dz = T.z + models.SEATS[j].z - p.z, d = Math.hypot(dx, dz);
      if (d > reach) continue;
      const facing = d < 1e-6 ? 1 : (dx * fx + dz * fz) / d;
      if (facing >= top && (!npc || facing >= NPC_COS)) { top = facing; best = j; }
    }
    return best < 0 ? -1 : i * 9 + best;
  };
  // The prompt at a table (`index`, -1 at none): the empty chair faced, if any, and watching its game (`watch`).
  // (`offeredAt`: when the button last changed between sitting down and picking up at the same chair; a press within
  // FLIP_MS of that was meant for what it said before, and does nothing)
  const FLIP_MS = 600;
  let offeredChair = -1, offeredTable = -1, offeredPick = false, offeredAt = -Infinity;
  const showTablePrompt = index => {
    const chair = index >= 0 ? facedChair() : -1, table = index >= 0 && seatTable < 0 && !(watching && selected === index) ? index : -1;
    const pick = chair >= 0 && npcPlays(index, chair % 9);
    if (chair === offeredChair && table === offeredTable && pick === offeredPick) return;
    if (chair === offeredChair && pick !== offeredPick) offeredAt = performance.now();
    tableSit.firstChild.data = !pick ? "Sit down" : served(index) ? "Claim seat" : "Pick up"; offeredPick = pick;
    offeredChair = chair; offeredTable = table; tablePrompt.hidden = chair < 0 && table < 0;
    tableSit.hidden = chair < 0; tableWatch.hidden = table < 0;
    if (index >= 0) tableQuestion.textContent = BL.pokerTableHud.titleOf(index) + (chair < 0 ? "" : `, seat ${chair % 9 + 1}`);
  };
  // A table's game followed from anywhere in the room (poker-seated.js `watch`): the one selected, while `watching`.
  let watching = false;
  // (an empty chair first, else one whose NPC is out of the hand, else at a live table one to claim)
  const openChair = i => {
    if (!snapshots[i] || i === suiteIndex && !suiteOpen()) return -1;
    const k = snapshots[i].seats.findIndex((p, k) => !p && !npcAt(i, k));
    if (k >= 0) return k;
    const out = snapshots[i].seats.findIndex((p, k) => !!p && p.bot && !p.claimed && !npcPlays(i, k));
    return out >= 0 || !served(i) ? out : snapshots[i].seats.findIndex(p => !!p && p.bot && !p.claimed);
  };
  const watch = i => {
    if (i >= 0 && (seated || seatTable >= 0)) { hud.toast(leavingSeat() ? "You're still leaving your last seat. Try again after this hand." : holding() ? "Give up your held seat first to watch another table." : "Stand up first to watch another table."); return; }
    if (i >= 0 && session.live && i !== selected) { try { session.live.action("watch", i); } catch (e) { hud.toast(e.message); return; } }
    watching = i >= 0;
    if (watching) { if (quickWait !== i) quickWait = -1; selected = i; } else seatedUi.watch(null);
    updatePanel();
  };
  const pickFloorTable = index => {
    if (!pilot.player) { select(index); return; }
    // Seated, a click on a table is play, not a request for a seat: nothing to say.
    if (seated) return;
    // Beside it, a click looks at the table from overhead. Movement gives the Ooga back.
    if (nearbyTable() === index) { if (pokerCloseUp(index)) lookAt(`table-${index + 1}`); return; }
    hud.toast("Walk up to this table to sit down, watch or see it up close.");
  };
  // A view preset: one of a table starts at its own distance.
  const lookAt = name => {
    tableView = name !== "entrance"; tableZoom = tableZoomTo = 1;
    pilot.goPreset(name); hud.setDetachedView(name, true);
  };
  // Whether a click on poker table i gives its close-up: the Ooga beside it, holding no seat.
  const pokerCloseUp = i => nearbyTable() === i && (seatTable < 0 || pendingStand);
  // Whether the visitor's Ooga stands right beside blackjack table i (at one of its chairs, where its prompt shows).
  const besideBlackjack = i => blackjack.nearby >= 0 && Math.floor(blackjack.nearby / BL.blackjackRules.SEATS) === i;
  const nearScope = () => {
    const mount=terraceScope, p=avatar.root.position;
    return !liftRide && Math.abs(p.y-avatar.baseY-(mount.station.y-1.62))<.4 && salon===-1 && Math.hypot(p.x-mount.station.x,p.z-mount.station.z)<=2.65;
  };
  const useScope = () => {
    if (!pilot.player || seated || carry.phase !== IDLE || panel.focused || seatTable >= 0 || !nearScope()) {
      hud.toast("Walk up to the brass telescope on the terrace."); return;
    }
    telescope.open(terraceScope);
  };
  const nearPhoto = () => {
    const at=BL.pokerClub.booth,p=avatar.root.position;
    return salon<0 && Math.abs(p.y-avatar.baseY)<.4 && Math.hypot(p.x-at.x,p.z-at.cameraZ)<=2.9;
  };
  // The frozen lounge's open ice: where a shootout against the waiter starts.
  const nearRink = () => {
    const at=shootout?.place,p=avatar.root.position;
    return at && salon<0 && !avatar.camp.seat && !avatar.hop && Math.abs(p.y-avatar.baseY-BL.pokerGalleryLifts.lower)<.4 && Math.abs(p.x-at.x)<6 && p.z>at.z-1 && p.z<at.z+19;
  };
  // Its rink, net and game load the first time a visitor reaches the lounge's floor.
  const layRink = () => {
    if (rinkAsked) return;
    rinkAsked = true;
    const lay = () => { if (root && !shootout) shootout = BL.iceShootoutPlay.create({ parent: root, floor: BL.pokerGalleryLifts.lower, camera, pilot, avatar: () => avatar, renderer }); };
    const loading = BL.deferred.load("ice-shootout");
    if (loading) loading.then(lay, () => { rinkAsked = false; }); else lay();
  };
  const usePhoto = () => {
    if(pilot.player && !seated && carry.phase===IDLE && !panel.focused && seatTable<0 && nearPhoto())photo.open();
    else hud.toast("Walk up to the brass portrait camera.");
  };
  const currentSalon = () => salon < 0 ? null : BL.pokerSalons.ROOMS[salon];
  // Treads overlap vertically. During a hop, query under the walker using the support
  // height from just before the crew step changes the hop and then the root position.
  let supportBeforeStep=0, startedInAir=false;
  // A fitted hip minus the standing leg length can land on the deck below
  // and drop the visitor from a private suite. Locate sitters by their seat.
  const locationFeet = () => {
    if (seated && heroChair >= 0) return pokerPlaces[(heroChair / 9) | 0].y || 0;
    if (blackjack.seat >= 0) return blackjackPlaces[blackjack.table].y || 0;
    return avatar.camp.seat?.floor ?? avatar.root.position.y - avatar.baseY;
  };
  const landingFeet=y=>avatar && (startedInAir || avatar.hop>0 || avatar.hopV>0) ? supportBeforeStep : y;
  const landingLevel=(x,z,y)=>BL.pokerGalleryLifts.inBank(x,z) || BL.pokerGalleryLifts.onLanding(x,z)?BL.pokerGalleryLifts.deckAt(y):landingFeet(y);
  const landingHeight=(x,z,y)=>(galleryLifts || BL.pokerGalleryLifts).heightAt(x,z,landingLevel(x,z,y));
  // The crossing's local -z runs west. Reuse scratch for synchronous queries into the nave and fog.
  const localPoint={x:0,y:0,z:0}, localRay={ox:0,oy:0,oz:0,dx:0,dy:0,dz:0};
  const chapelPoint=p=>{
    localPoint.x=-p.z;localPoint.y=p.y;localPoint.z=p.x;return localPoint;
  };
  const chapelRay=r=>{
    localRay.ox=-r.oz;localRay.oy=r.oy;localRay.oz=r.ox;
    localRay.dx=-r.dz;localRay.dy=r.dy;localRay.dz=r.dx;
    return localRay;
  };
  const westThreshold=(x,z)=>{
    const G=BL.pokerGlazing;
    return x<=G.WEST_X+1.6 && x>=G.WEST_X-2 && Math.abs(z)<=G.westDoor.half;
  };
  const westPassage=(ax,az,bx,bz,r,top)=>{
    const G=BL.pokerGlazing;
    return Math.max(ax,bx)<=G.WEST_X+2.6 && Math.min(ax,bx)>=G.WEST_X-2 &&
      Math.max(Math.abs(az),Math.abs(bz))<=G.westDoor.half-r && top<=G.westDoor.top;
  };
  // The walkway's gap at the bridge head: the strip within the deck's width between the walkway's own walk and the
  // balustrade's line, which the walkway's rule leaves out because the rail stands there either side of the gap.
  const headGap = (x,z,r) => { const C=BL.pokerCrossing; return x>C.HEAD_Z && x<C.HEAD_Z+1 && Math.abs(z)<=C.HALF-r; };
  const liftLintel=(x,z,feet,r)=>{
    const L=BL.pokerVault.LIFT,front=L.z+L.half;
    return feet<L.doorTop && Math.abs(x-L.x)<=L.doorHalf+r && z>=front-L.thickness-r && z<=front+r?L.doorTop:Infinity;
  };
  const atUpperLanding=(ride,feet,now)=>BL.rollerMotion.upperDocked(ride.trip,now) ||
    carPose.y===BL.rollerMotion.height || avatar.hop>0 && feet>=BL.rollerMotion.height;
  // A step over the rooftop: the High Rollers' deck and its bridge, the glass vault, its cornice and the open water.
  const rooftopWalk = (ax,az,bx,bz,y,h,r) => {
    const V=BL.pokerVault,R=BL.pokerSalons,c=R.ROOMS[2],shaft=V.LIFT;
    const deck=R.onDeck(bx,bz),bridge=R.onBridge(bx,bz);
    if(deck || bridge){
      if(y<c.y-.24)return false;
      // A flyer comes down onto the ice from anywhere round it; a walker on it keeps inside its rails.
      if(y<c.y+1.05 && (R.onDeck(ax,az) || R.onBridge(ax,az))){
        if(bridge && Math.abs(bx-shaft.x)>shaft.flat-r)return false;
        const throat=bz>BL.pokerTreasuryLayout.bounds.z1-r-.18 && Math.abs(bx-shaft.x)<=shaft.flat-r;
        if(deck && !throat && !BL.pokerTreasuryLayout.outline.allows(bx,bz,r+.18))return false;
      }
      if(salons.high.bear.surfaceAt(bx,bz,y,y+h)===Infinity)return false;
      return y>c.y+2 || R.clear(salons.solids[2],c,ax,az,bx,bz,r,false,y-c.y);
    }
    // The outside of the glass cannot be entered from below the cornice.
    if(!inWalls(bx,bz) && overSill(bx,bz,r))
      return y>=V.FOOT-.24;
    if(BL.pokerGalleryLifts.onLanding(bx,bz))return true;
    if(overWater(bx,bz))return true;
    // Over the walkways a flyer above the rails passes; lower, the hall's walkway rules judge it (see the update).
    if(nearGround(bx,bz) || overChapelBridge(bx,bz))return y>railTop(bx,bz) || walkGround(ax,az)>-Infinity && walkGround(bx,bz)>-Infinity;
    // The exposed cornice is walkable right to its edge. Beyond it, support comes from the landing below.
    if(!inWalls(bx,bz) && !BL.pokerTerrace.contains(bx,bz))return false;
    if(bx>=BL.pokerTerrace.inner)return true;
    if(Math.abs(bx-shaft.x)<shaft.carHalf+r && Math.abs(bz-shaft.z)<shaft.half+r && y<c.y+1.115)return false;
    if(roofHeight(bx,bz)>y+.24)return false;
    return true;
  };
  // A step through the treasury's vault or the hall's west doorway, or null for one that is in neither.
  const vaultWalk = (ax,az,bx,bz,y,h,r) => {
    const v=BL.pokerTreasury;
    if(westPassage(ax,az,bx,bz,r,y+h))return true;
    if(!v.inside(ax,az) && !v.walled(bx,bz,r) && !v.throat(ax,az) && !v.throat(bx,bz))return null;
    const g=treasury.glacier;
    // Leave the last few centimetres to the vertical clamp so a
    // flyer in contact with the roof can still slide along it.
    return !g.crossesHatch(ax,az,bx,bz,r) && v.clear(ax,az,bx,bz,r) &&
      y+h<=v.headroom(bx,bz,r)+.08 && g.clear(ax,y+.08,az,bx,y+.08,bz,r,h-.16);
  };
  // A step on the crossing: the bridge and the island are the crossing's to judge, the chapel the lounge's; the
  // walkway's gap at the bridge head lets a body through only within the deck's width. Null for a step in the hall.
  const crossingWalk = (ax,az,bx,bz,y,h,r) => {
    const C=BL.pokerCrossing,za=C.worldZone(ax,az),zb=C.worldZone(bx,bz);
    if(y+h>chapelCeiling(bx,bz,r))return false;
    if(za===C.ZONE.CHAPEL && zb===C.ZONE.CHAPEL)return BL.pokerSalons.loungeWalk(salons,-az,ax,-bz,bx,r);
    if(za!==C.ZONE.HALL || zb!==C.ZONE.HALL){
      if(BL.offlineLoungePack && Math.min(ax,bx)<C.LAND_Z+1)return false;
      return C.clear(-az,ax,-bz,bx,r) && BL.pokerSalons.loungeWalk(salons,-az,ax,-bz,bx,r);
    }
    const gapA=headGap(ax,az,r),gapB=headGap(bx,bz,r);
    if((gapA || gapB) && Math.min(ax,bx)<C.HEAD_Z+.1+r){
      const limit=C.HEAD_Z+.1+r;
      return Math.min(ax,bx)>C.HEAD_Z && Math.max(ax,bx)<=limit+1 &&
        Math.max(Math.abs(az),Math.abs(bz))<=C.HALF-r;
    }
    return null;
  };
  // The landing a peer's feet are over. The visitor's own (`landingLevel`) also reads their jump.
  const peerLevel=(x,z,y)=>BL.pokerGalleryLifts.inBank(x,z) || BL.pokerGalleryLifts.onLanding(x,z)?BL.pokerGalleryLifts.deckAt(y):y;
  // The table top a peer stands on, for the pet up there with it, or 0.
  const peerTable=(x,z,feet,actor)=>{
    const up=actor.root.position.y-actor.baseY;
    if(up<.4)return 0;
    const top=BL.pokerModels.surfaceAt(x,z,up);
    return top>0 && up>=top-.05 && feet>=top-.01?top:0;
  };
  // Whether another player's pet may take a step, by the same rooms the visitor walks and the floor it is on.
  const peerWalk = (ax,az,bx,bz,y,h,actor) => {
    const r=actor.bodyRadius,R=BL.pokerSalons,rail=BL.highRollerIce,lobby=BL.pokerGalleryLifts,gallery=BL.pokerBasement;
    if(onChapelRoof(bx,bz,y))return true;
    if(y>=-.06 && (R.inShaft(ax,az) || R.inShaft(bx,bz)))return BL.pokerModels.walkable(ax,az,bx,bz,y,h,actor);
    if(y>=BL.pokerVault.FOOT-BL.pilot.WALK.step)return y>=rail.topY-.02 && rail.onTop(bx,bz) || rooftopWalk(ax,az,bx,bz,y,h,r);
    if(galleryLifts && (galleryLifts.rideFloor(ax,az)!==-Infinity || galleryLifts.rideFloor(bx,bz)!==-Infinity))
      return galleryLifts.rideClear(ax,az,bx,bz,r);
    if(journey && y>=-.06 && Math.min(ax,bx)>BL.pokerRailway.edge)return BL.pokerDispatch.clear(ax,az,bx,bz,r);
    const level=peerLevel(ax,az,y),bank=lobby.inBank(ax,az) || lobby.inBank(bx,bz);
    if(gallery.floorAt(ax,az,y)!==-Infinity || gallery.floorAt(bx,bz,y)!==-Infinity){
      if(!gallery.clear(ax,az,bx,bz,y,r,null,h))return false;
      if(!bank)return true;
    }
    if(bank)return galleryLifts?galleryLifts.clear(ax,az,bx,bz,level,r,y,h):lobby.clear(ax,az,bx,bz,level,r);
    if((lobby.heightAt(ax,az,level)!==-Infinity || lobby.heightAt(bx,bz,level)!==-Infinity) && lobby.clear(ax,az,bx,bz,level,r))return true;
    if(y<-.06)return false;
    const vault=treasury && y<BL.pokerTreasury.bounds.ceiling?vaultWalk(ax,az,bx,bz,y,h,r):null;
    if(vault!==null)return vault;
    const crossed=crossingWalk(ax,az,bx,bz,y,h,r);
    if(crossed!==null)return crossed;
    return BL.pokerTerrace.promenadeClear(ax,az,bx,bz,r,y,true) || peerTable(bx,bz,y,actor)>0 || BL.pokerModels.walkable(ax,az,bx,bz,y,h,actor);
  };
  const floorWalk = (ax,az,bx,bz,y,h,actor) => {
    // A held pet checks its exact standing spot, including while the doors are locked.
    const mark=actor?.pet?.hold;
    if(mark?.cabin && ax===bx && az===bz && bx===mark.x && bz===mark.z && y===mark.y)return true;
    if(actor===avatar){
      if(galleryLifts?.moving)return galleryLifts.cabinClear(bx,bz,actor.bodyRadius);
      if(salon<0 && journey && !liftRide && Math.max(ax,bx)>BL.pokerRailway.edge-actor.bodyRadius &&
        (ax>BL.pokerRailway.edge || Math.abs(az-BL.pokerTerrace.pier)<=2) && y>=-.06 && !roofApproach()){
        if(journey.moving)return false;
        if(bx>BL.pokerRailway.edge-actor.bodyRadius || ax>BL.pokerRailway.edge-actor.bodyRadius)
          return BL.pokerDispatch.clear(ax,az,bx,bz,actor.bodyRadius);
      }
      const lift=BL.pokerVault.LIFT,m=BL.rollerMotion,r=actor.bodyRadius;
      const gate=rollerState?.trip?carPose.gate:(rollerState?.floor??0)===0?1:0;
      if(!m.frontClear(ax,az,bx,bz,y,h,r,gate))return false;
      if(liftRide){
        if(!liftRide.walking)return false;
        if(m.cabinClear(bx,bz,Math.max(.32,r)))return true;
        // The casino door is the narrower; the deck side opens the cabin's whole flat back.
        const dz=bz-lift.z;
        if(Math.abs(bx-lift.x)>(dz< -1?lift.flat:lift.doorHalf)-r)return false;
        if(dz>1)return y+h<=lift.doorTop && gate>0 && dz<=lift.half+r+1;
        return dz< -1 && atUpperLanding(liftRide,y,BL.net.serverNow()) && (y>=m.height+1.16 || m.ropeClear(bx-lift.x,dz,r,carPose.ropeClosed));
      }
      // The fixed shaft stays solid except for the open landing and the car behind it.
      const upper=salon===2,floor=upper?BL.rollerMotion.height:0;
      if(upper && y>=BL.highRollerIce.topY-.02 && BL.highRollerIce.onTop(bx,bz))return true;
      if(upper && y>=floor-.12 && y<floor+1.16 &&
        !BL.rollerMotion.ropeClear(bx-lift.x,bz-lift.z,actor.bodyRadius,rollerState?.trip?carPose.ropeClosed:rollerState?.floor===floor?0:1))return false;
      const toward=(upper?-1:1)*(az-bz),depth=(upper?-1:1)*(bz-lift.z);
      // Cover a sideways approach behind the guard as well as a walk straight at the door.
      const jamb=upper?lift.flat:lift.doorHalf-.03;
      const fromSide=!upper && Math.abs(ax-lift.x)>=jamb;
      if((upper || salon===-1) && Math.abs(y-floor)<.45 && (toward>0 || fromSide) && Math.abs(bx-lift.x)<jamb &&
        depth>lift.half-.1 && depth<(upper?-BL.rollerMotion.stanchion.z:lift.half+guardOffset)+actor.bodyRadius &&
        (!liftOpenAt(floor) || !upper && !entryAllowed()))return false;
      // A visitor who changes direction at the sill can step back onto the landing.
      const outward=upper?-1:1,edge=lift.half+actor.bodyRadius;
      if((upper || salon===-1) && Math.abs(y-floor)<.2 && Math.abs(ax-lift.x)<jamb-actor.bodyRadius &&
        Math.abs(bx-lift.x)<jamb-actor.bodyRadius && outward*(az-lift.z)>1 && outward*(az-lift.z)<edge &&
        outward*(bz-lift.z)>=edge && outward*(bz-lift.z)<edge+1)return true;
      if((upper || salon===-1) && y>=floor-.12 && y<floor+2.7 &&
        Math.abs(bx-lift.x)<lift.carHalf+actor.bodyRadius && Math.abs(bz-lift.z)<lift.half+actor.bodyRadius){
        const r=actor.bodyRadius,sign=upper?-1:1,dz=sign*(bz-lift.z),azDoor=sign*(az-lift.z);
        // Check chips when crossing into the car. A returning rider can move around and leave it.
        const entering=Math.abs(ax-lift.x)>=lift.carHalf+r || Math.abs(az-lift.z)>=lift.half+r;
        if(dz< -lift.half || !liftOpenAt(floor) || !upper && entering && !entryAllowed() ||
          Math.abs(y-floor)>.2 || actor.jet?.thrust)return false;
        if(azDoor>=lift.half+r && Math.abs(ax-lift.x)>jamb-r)return false;
        if(dz>=lift.half-.9-r && Math.abs(bx-lift.x)<=jamb-r)return true;
        return !entering && m.cabinClear(bx,bz,r);
      }
      // A flyer can follow the walkway round the hall just as a walker can. The open terrace
      // still leads up onto the roof and its ground-level opening still leads into the casino.
      if(y>.18 && onTerrace(ax,az) && !onTerrace(bx,bz) && BL.pokerTerrace.promenadeClear(ax,az,bx,bz,actor.bodyRadius,y))return true;
      if(roofLevel() || highTerrace(ax,y,az))return rooftopWalk(ax,az,bx,bz,y,h,actor.bodyRadius);
      // A jetpacker on a walkway who has risen over its rails flies out over them; out there the rooftop's rules take it
      // (see the update), over the water and up onto the vault.
      if(salon<0 && actor.jet && nearGround(ax,az) && y>railTop(ax,az) &&
        (y>=BL.pokerVault.FOOT || !overSill(bx,bz,r)) &&
        (overWater(bx,bz) || nearGround(bx,bz) && walkGround(bx,bz)===-Infinity))return true;
      if(salon<0){
        const lobby=BL.pokerGalleryLifts,r=actor.bodyRadius, supportY=landingLevel(ax,az,y);
        const gallery=BL.pokerBasement,floor=gallery.floorAt(ax,az,y);
        const bank=lobby.inBank(ax,az) || lobby.inBank(bx,bz);
        if(floor!==-Infinity || gallery.floorAt(bx,bz,y)!==-Infinity){
          // Both sweeps apply where a bank opens onto a public gallery.
          if(suiteVisit && !suiteVisit.clear(ax,az,bx,bz,floor,y))return false;
          if(!gallery.clear(ax,az,bx,bz,y,r,null,h))return false;
          if(!bank)return true;
        }
        if(bank)return galleryLifts?galleryLifts.clear(ax,az,bx,bz,supportY,r,y,h):lobby.clear(ax,az,bx,bz,supportY,r);
        if(lobby.heightAt(ax,az,supportY)!==-Infinity || lobby.heightAt(bx,bz,supportY)!==-Infinity){
          if(lobby.clear(ax,az,bx,bz,supportY,r))return true;
        }
        if(y<-.06)return false;
      }
      if(salon<0 && y>=-.06 && y<BL.pokerTreasury.bounds.ceiling){
        const vault=vaultWalk(ax,az,bx,bz,y,h,actor.bodyRadius);
        if(vault!==null)return vault;
      }
      if(y>.18 && onTerrace(ax,az) && !onTerrace(bx,bz))return false;
      if(salon<0 && terraceScope && !terraceScope.guestsClear(ax,az,bx,bz,actor.bodyRadius,y))return false;
      if(salon<=0){
        const C=BL.pokerCrossing,r=actor.bodyRadius;
        // Up on the chapel's roof (or over it) a flyer goes where it likes over it; off its edge only out over the island.
        if(salon<0 && (onChapelRoof(ax,az,y) || chapelRoofAt(bx,bz)>-Infinity && y>=chapelRoofAt(bx,bz)-BL.pilot.WALK.step))
          return chapelRoofAt(bx,bz)>-Infinity ? y>=chapelRoofAt(bx,bz)-BL.pilot.WALK.step : C.clear(-bz,bx,-bz,bx,r);
        const crossed=crossingWalk(ax,az,bx,bz,y,h,r);
        if(crossed!==null)return crossed;
      }
      if(salon<0 && (promenade || onTerrace(ax,az))){
        if(BL.pokerTerrace.promenadeClear(ax,az,bx,bz,actor.bodyRadius,y,true))return true;
        if(promenade && !onTerrace(ax,az))return false;
      }
      if(salon>0) return BL.pokerSalons.clear(salons.solids[salon],currentSalon(),ax,az,bx,bz,actor.bodyRadius);
    } else if(actor)return peerWalk(ax,az,bx,bz,y,h,actor);
    return BL.pokerModels.walkable(ax,az,bx,bz,y,h,actor);
  };
  // Flight and scripted transitions can end below a barrier that was clear
  // at takeoff. Only correct an embedded body, never an ordinary wall bump.
  // Keep the search on the same floor, side of the glass and side of any
  // locked doorway. Each candidate needs a legal step back into open space.
  let blockedTime=0;
  const freeLanding=(dt,landed,oldX,oldZ)=>{
    const p=avatar.root.position,x=p.x,z=p.z,y=p.y-avatar.baseY,h=avatar.bodyHeight;
    if(pilot.player!==avatar || avatar.hop || avatar.jet?.thrust || avatar.camp.seat || seated ||
      liftRide || galleryLifts?.moving || tubeRise || bridgeTime || loungeChair || blackjack?.active || carry.phase!==IDLE ||
      leaving || fallingInShaft || onTrain()){
      blockedTime=0;return;
    }
    if(!landed){
      if(x!==oldX || z!==oldZ || !(pilot.controls.axes.x || pilot.controls.axes.y)){
        blockedTime=0;return;
      }
      blockedTime+=dt;
      if(blockedTime<.4)return;
    }
    blockedTime=0;
    if(floorWalk(x,z,x,z,y,h,avatar))return;
    const R=BL.pokerSalons,T=BL.pokerTreasury,C=BL.pokerCrossing;
    if(R.inShaft(x,z) || roofLevel() && y>=BL.highRollerIce.topY-.02 && BL.highRollerIce.onTop(x,z))return;
    const vault=T.inside(x,z) || T.throat(x,z),deck=R.onDeck(x,z),zone=C.worldZone(x,z);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      if(floorWalk(x,z,x+.06*Math.sin(a),z+.06*Math.cos(a),y,h,avatar))return;
    }
    const others=remotes?remotes.actors():NO_ACTORS;
    for(let ring=1;ring<=12;ring++)for(let i=0;i<16;i++){
      const a=i*Math.PI/8,dx=Math.sin(a),dz=Math.cos(a),u=x+ring*.16*dx,v=z+ring*.16*dz;
      if(R.inShaft(u,v) || C.worldZone(u,v)!==zone)continue;
      if(roofLevel()){
        if(deck!==R.onDeck(u,v) || overWater(u,v))continue;
      }else if(salon<0 && (vault!==(T.inside(u,v) || T.throat(u,v)) || inWalls(x,z)!==inWalls(u,v)))continue;
      const level=ground(u,v,y,y,avatar);
      if(!Number.isFinite(level) || Math.abs(level-y)>.12 ||
        !floorWalk(u,v,u,v,level,h,avatar) ||
        !floorWalk(u,v,u+.08*dx,v+.08*dz,level,h,avatar))continue;
      let occupied=false;
      for(const other of others)if(Math.abs(other.y-level)<h && Math.hypot(u-other.x,v-other.z)<avatar.bodyRadius+.45){
        occupied=true;break;
      }
      if(occupied)continue;
      p.x=u;p.z=v;p.y=level+avatar.baseY;
      return;
    }
  };
  const sectionalReach=1.9,seatedReach=1.55;
  let loungeChair=null,bridgeTime=0,bridgeHeight=0,bullSeen=0;
  // A plinth that turns (the bull's, the bear's) turns the view with it in first person, as it turns the Ooga's eyes;
  // not while the visitor drives their pet, whose view this is not.
  const rideTurn=turn=>{ if(pilot.player===avatar && pilot.mode==="first-person" && !avatar.pet?.drive){pilot.orbit.yaw+=turn;pilot.orbit.tYaw+=turn;} };
  // The stained glass room names what Action will do on the act button, never over the cursor: the same order as
  // `useNear` tries it. Null hands the button back to the pilot's own label.
  // The act button shows only with touch sticks, so a desktop visitor reads the same action as a line: "Space: sit",
  // or "<heirloom> · Space: look". Written on a change only; `actTitle` names the heirloom the label is about.
  let actPrompt=false,actShown="",actTitle="";
  const ACT_WORDS={"PLAY":"play","PHOTO":"take portrait","SKIP":"skip ride","RETURN":"end close-up","BOARD":"board","STAND":"stand up","CAB":"operate cab","EXPLORE":"explore","VAULT":"inspect vault",
    "GET TICKET":"get your ticket","POUR COINS":"pour a trillion","LOAD TRAIN":"load the train","READ PAPERS":"read the papers","MY TICKET":"my ticket","OPERATE":"operate","GO UP":"go up","GO DOWN":"go down","JUMP":"jump","CALL LIFT":"call the lift","ABOUT":"about this table","OPEN":"open","LIFT":"use the elevator","SIT":"sit","LIE DOWN":"lie down","STAND UP!":"stand up","TAKE PASS":"take the founder’s pass","LOOK":"look",
    "BUILD":"build","TAKE APART":"take apart","WET THE STONES":"wet the stones","CHOOSE ART":"choose the art","OPEN DOORS":"open the doors","TO THE BAR":"back to the bar",
    "TOP UP":"top up your chips for free","CHIPS":"ask about your chips","TURN":"turn the vault wheel","REPLAY":"replay","UNLOCK":"use shortcut","INSPECT":"inspect","READ THIS MERRY MESSAGE":"read this merry message"};
  const showLoungeAct=act=>{
    const key=act?act+actTitle:"";
    if(key===actShown)return;
    actShown=key;
    const coarse=matchMedia("(pointer: coarse)").matches;
    if(!act){actPrompt=false;pilot.showAct();if(!coarse)hud.hideHint();return;}
    actPrompt=true;hud.setAct(act);
    if(!coarse)hud.hint(actTitle?`${actTitle} · Space: ${ACT_WORDS[act]}`:`Space: ${ACT_WORDS[act]}`,600000);
  };
  // Sit down from the deck or from standing on the couch, though not from its back or in the air.
  const boothReach=1.85;
  const canSitOutside=()=>salon<0 && pilot.player===avatar && !seated && !panel.focused && !liftRide &&
    carry.phase===IDLE && !scripted() && !telescope.active && !photo.active && !avatar.camp.seat &&
    onTerrace(avatar.root.position.x,avatar.root.position.z) && !avatar.hop && avatar.root.position.y-avatar.baseY<BL.pokerTerrace.COUCH.ledge+.04;
  const boothSeatAt=(x,z,reach)=>{
    let nearest=null,distance=reach**2;
    for(const {seat} of terraceScope.seatNodes){
      const d=(x-seat.x)**2+(z-seat.z)**2;
      if(d<=distance){nearest=seat;distance=d;}
    }
    return nearest;
  };
  const nearbyBoothSeat=()=>{
    if(!canSitOutside())return null;
    const p=avatar.root.position,seat=boothSeatAt(p.x,p.z,boothReach),b=BL.pokerClub.booth;
    if(seat && (p.x-b.x)**2+(p.z-b.cameraZ)**2<(p.x-seat.x)**2+(p.z-seat.z)**2)return null;
    return seat;
  };
  const sitAtBooth=seat=>{
    if(avatar.camp.seat?.kind==="booth")return people.standPlayer(avatar);
    const p=avatar.root.position;
    if(!canSitOutside() || Math.hypot(p.x-seat.x,p.z-seat.z)>boothReach)return false;
    const seatedHere=people.sitPlayer({kind:"booth",x:seat.x,y:BL.pokerTerrace.COUCH.top,z:seat.z,ry:seat.ry,
      poseLegs:BL.pokerModels.spectatorLegs,floor:p.y-avatar.baseY,walkAt:{x:p.x,z:p.z}});
    if(seatedHere){
      pilot.controls.reset();
      pilot.turnToward(seat.pit.x,.67,seat.pit.z);
    }
    return seatedHere;
  };
  // Spectator furniture is independent of poker table seats. Its world coordinates include the roof deck's height.
  const visitorSeatReach = 1.75;
  const visitorSeatAt = (seats, x, z, reach, node = null, free = false) => {
    let best = null, limit = reach * reach;
    for (const seat of seats) {
      if (node && seat.node !== node) continue;
      const d = (x - seat.x) ** 2 + (z - seat.z) ** 2;
      if (d > limit) continue;
      if (free && visitorSeatTaken(seat)) continue;
      best = seat; limit = d;
    }
    return best;
  };
  const visitorSeatTaken = seat => {
    const bodies = remotes.actors();
    for (const other of bodies) {
      if (Math.abs(other.y - seat.floor) < 1 && (other.x - seat.x) ** 2 + (other.z - seat.z) ** 2 < .45 ** 2) return true;
    }
    return false;
  };
  const nearbyVisitorSeat = (node = null) => {
    if (pilot.player !== avatar || blackjack?.active || seated || avatar.camp.seat || panel.focused || leaving || seatTable >= 0 && !holding() || claim >= 0 ||
        carry.phase !== IDLE || liftRide || photo.active || telescope.active || (salon !== -1 && salon !== 2)) return null;
    const p = avatar.root.position, roof = roofLevel();
    if(!roof && (p.z>=26 || p.y-avatar.baseY<BL.pokerGalleryLifts.upper-1) && p.y-avatar.baseY< -5){
      const feet=p.y-avatar.baseY;
      if(Math.abs(feet-ground(p.x,p.z,feet))>.1)return null;
      return visitorSeatAt(basement.seatsAt(feet),p.x,p.z,visitorSeatReach,node,true);
    }
    if (promenade || Math.abs(p.y - avatar.baseY - (roof ? currentSalon().y : 0)) > .10 || roof && !BL.pokerSalons.onDeck(p.x, p.z)) return null;
    if(!roof && crossing===BL.pokerCrossing.ZONE.BRIDGE)
      return visitorSeatAt(crossingBridge.seats,p.x,p.z,visitorSeatReach,node,true);
    return visitorSeatAt(roof ? salons.roofSeats : room.wallSeats, p.x, p.z, visitorSeatReach, node, true);
  };
  const sitOnFurniture = seat => {
    const p = avatar.root.position;
    if(seat.slot && seatTable>=0 && !session.live){hud.toast("Leave the practice table first");return false;}
    if(seat.slot && BL.net.state.me && !BL.net.state.games.includes("slots")){hud.toast("Slot cashier offline");return false;}
    if(seat.slot && BL.net.state.games.includes("slots") && !BL.net.state.me){
      hud.toast("Sign in to spin. You can watch from here.");return false;
    }
    if (!people.sitPlayer({ kind: "spectator", place: seat, hipLift: avatar.parts.shinR ? .08 : BL.pokerModels.SIT_HIP,
        poseLegs: BL.pokerModels.spectatorLegs, x: seat.x, y: seat.floor + seat.top, z: seat.z, ry: seat.yaw,
        floor: seat.floor, walkAt: seat.slot ? seat.walkAt : { x: p.x, z: p.z } })) return false;
    pilot.controls.reset();
    if(seat.slot){hud.tooltip.hide();return slots.show(seat.slot);}
    pilot.turnToward(seat.x + 4 * Math.sin(seat.yaw), seat.floor + 1, seat.z + 4 * Math.cos(seat.yaw));
    return true;
  };
  const tapFurniture = node => {
    if (avatar.camp.seat?.place?.node === node) { people.standPlayer(avatar); return; }
    const seat = nearbyVisitorSeat(node);
    if (seat) sitOnFurniture(seat);
    else hud.toast("Walk up to a free seat");
  };
  const loungeAct=()=>{
    actTitle="";
    if(slots?.open || galleryLifts?.moving || shootout?.active)return null;
    if(liftRide?.passenger)return "JUMP";
    if(!pilot.player || salons.heirlooms?.modal || carry.phase!==IDLE || scripted() || liftRide || avatar.jet && avatar.hop>.18)return null;
    if(salon<0 && !seated && !panel.focused && seatTable<0 && galleryLifts?.near()){
      actTitle=galleryLifts.inside?"Choose a floor":"Call aquarium lift";return "LIFT";
    }
    const service=salon<0 && !seated && !panel.focused && seatTable<0 && journey?.near();
    if(service){actTitle=journey.title();return service;}
    const floor=cabinFloor();
    if(floor!==null){actTitle="Lift operator";return floor?"GO DOWN":"GO UP";}
    if(salon!==0){
      const feet=avatar.root.position,suite=suiteVisit?.near(feet.x,feet.y-avatar.baseY,feet.z)??-1;
      if(salon<0 && seatTable<0 && !seated && basement.quantum.near(feet.x,feet.y-avatar.baseY,feet.z)){
        return "INSPECT";
      }
      if(suite>=0 && seatTable<0 && !seated){actTitle=BL.pokerBasement.suites[suite].name;return suiteVisit.index===suite?"ABOUT":"OPEN";}
      if(avatar.camp.seat?.kind==="booth" || avatar.camp.seat?.kind==="spectator")return "STAND UP!";
      const seat = nearbyVisitorSeat();
      if(seat?.slot){actTitle=seat.label;return "PLAY";}
      if (seat) { if(!seat.solid)actTitle=seat.label; return "SIT"; }
      // The chair faced is sat in from its prompt's Sit down (Y from a keyboard), never the act button.
      if(nearbyBoothSeat()){actTitle="Terrace couch";return "SIT";}
      if(!seated && !panel.focused && seatTable<0 && nearPhoto()){actTitle="Moon Portraits";return "PHOTO";}
      if(!seated && !panel.focused && seatTable<0 && nearRink()){actTitle="Ice shootout";return "PLAY";}
      if(nearWesternTree()){actTitle="Arizona Bitcoiners' tree";return "READ THIS MERRY MESSAGE";}
      if(nearCashier()){actTitle="Cashier";return chipRest>=0 && chipRest<freeTotal()?"TOP UP":"CHIPS";}
      const ice=nearIce();
      if(ice==="replay" && inTreasury()){actTitle="Stack a block";return "REPLAY";}
      if(ice==="shortcut"){actTitle="Lightning shortcut";return "UNLOCK";}
      if(ice==="turn"){actTitle="Genesis Vault";return "TURN";}
      if(ice){actTitle=ice==="genesis"?"Genesis Block 0":typeof ice==="object"?"Inspect epoch":ice==="replay"?"Ice chain":"Genesis Vault";return ice==="replay"?"REPLAY":"INSPECT";}
      const i=roofLevel()?5:2;
      if(!seated && !panel.focused && seatTable<0 && doorAvailable(i) && doorDistance(i,avatar.root.position)<=2.9){
        if(!liftOpenAt(i===2?0:BL.rollerMotion.height)){actTitle="Guard";return "CALL LIFT";}
        return null;
      }
      return null;
    }
    if(loungeChair)return loungeChair.node.chaiseExtension?"LIE DOWN":"STAND UP!";
    if(onChaise())return null;
    const p=avatar.root.position,pass=salons.targets[6];
    if(pass.visible && Math.abs(p.z-pass.position.z)<.62 && Math.abs(p.x-pass.position.x)<1.65)return "TAKE PASS";
    const prop=salons.heirlooms.near(chapelPoint(p),1.80);
    if(prop){actTitle=prop.title;return prop.actLabel?.()||(prop.use?(prop.built()?"TAKE APART":"BUILD"):"LOOK");}
    const chair=chairNear();
    if(chair)return fromFoot(chair)?"LIE DOWN":"SIT";
    const door=nearDoor();
    if(door===3)return "TO THE BAR";
    if(door===6)return "TAKE PASS";
    return null;
  };
  const finishBridgePose=()=>{
    if(!bridgeTime)return;
    avatar.root.position.y=bridgeHeight;avatar.root.rotation.x=0;
    BL.pokerModels.standPose(avatar);bridgeTime=0;
  };
  const chaiseRotation=BL.math.quat.fromEuler(BL.math.quat.create(),-1.48,1.5*Math.PI,0);
  const chaiseRest=new Int16Array([0,2,255,0,0,0]),chaiseHead=new Float64Array(3);
  const onChaise=()=>avatar?.camp.seat?.kind==="chaise";
  const standLounge=()=>{
    if(onChaise()){people.standPlayer(avatar);return;}
    if(!loungeChair)return;
    const p=avatar.root.position;
    p.x=loungeChair.x;p.z=loungeChair.z;p.y=avatar.baseY;BL.pokerModels.standPose(avatar);loungeChair=null;
  };
  // In this room the foot of each chaise projects toward the hearth, along -z.
  const seatGap=(chair,p,r)=>Math.hypot(-p.z-r.x-chair.position.x,
    Math.max(0,p.x-r.z-chair.position.z,r.z+chair.position.z-chair.chaiseExtension-p.x));
  const chairNear=()=>{
    if(salon!==0 || !pilot.player)return null;
    const r=currentSalon(),p=avatar.root.position;
    let best=null,d=sectionalReach;
    for(const n of salons.chairs){
      const gap=seatGap(n,p,r);
      if(gap<d){best=n;d=gap;}
    }
    return best;
  };
  const fromFoot=chair=>chair.chaiseExtension && currentSalon().z+chair.position.z-avatar.root.position.x>.80;
  const seatAction=chair=>{
    if(onChaise())return "Stand up";
    if(loungeChair)return chair===loungeChair.node && chair.chaiseExtension?"Lie down on the chaise":"Stand up";
    return fromFoot(chair)?"Lie down on the chaise":"Sit on the sectional";
  };
  const chaisePose=cave=>{
    cave.root.quaternion=chaiseRotation;
    if(cave.traits.shell)BL.crew.restHands(cave.parts);
    BL.pokerModels.bendKnees(cave.parts,false);
    if(cave.sleepHead){
      const head=cave.parts.head.position,p=cave.root.position;
      BL.math.quat.rotateVec(chaiseHead,chaiseRotation,head.x,head.y+cave.traits.height*3.5/16,head.z);
      cave.sleepHead.x=p.x+chaiseHead[0];cave.sleepHead.y=p.y+chaiseHead[1];cave.sleepHead.z=p.z+chaiseHead[2];
    }
    cave.parts.legL.rotation.x=cave.parts.legR.rotation.x=-.09;
    cave.parts.armL.rotation.x=cave.parts.armR.rotation.x=-.15;
  };
  const heirloomInReach=prop=>{
    if(salon!==0 || !pilot.player)return false;
    if(prop.use && (loungeChair || onChaise()))return false;
    return salons.heirlooms.distance(chapelPoint(avatar.root.position),prop)<=(prop.reach??(loungeChair || onChaise()?seatedReach:2.1));
  };
  const useHeirloom=prop=>{
    if(!pilot.player || salon!==0 || !prop)return;
    if(!heirloomInReach(prop)){hud.toast("Step closer to the "+prop.title.toLowerCase());return;}
    pilot.controls.reset();
    // A keepsake with its own action (`act`) says what happened; with nothing to do it is read instead.
    const said=prop.act?.();
    if(said){hud.toast(said);return;}
    if(prop.use){
      const r=currentSalon(),p=avatar.root.position,x=r.z+prop.node.position.z,z=-r.x-prop.node.position.x;
      if(!prop.use(fitted=>{
        audio.cue("wood",x,z);hud.toast(fitted?"The lantern bridge fits together.":"The span is ready to build again.");
      }))return;
      finishBridgePose();bridgeHeight=p.y;bridgeTime=1.24;avatar.root.rotation.y=Math.atan2(x-p.x,z-p.z);return;
    }
    finishBridgePose();salons.heirlooms.open(prop,pilot);
  };
  const useLoungeItem=()=>{
    // The pass first: it goes once taken, and the wooden bridge reaches over its side of the table.
    const p=avatar.root.position,pass=salons.targets[6];
    if(pass.visible && Math.abs(p.z-pass.position.z)<.62 && Math.abs(p.x-pass.position.x)<1.65){useDoor(6);return true;}
    const prop=salons.heirlooms.near(chapelPoint(p),1.80);
    if(prop){useHeirloom(prop);return true;}
    return false;
  };
  const sitLounge=chair=>{
    if(!chair || !pilot.player || salon!==0 || avatar.hop>.18)return;
    if(onChaise() || loungeChair && (chair!==loungeChair.node || !chair.chaiseExtension)){standLounge();return;}
    const r=currentSalon(),p=avatar.root.position,x=r.z+chair.position.z,z=-r.x-chair.position.x;
    if(seatGap(chair,p,r)>sectionalReach){hud.toast("Step closer to the sectional");return;}
    if(chair.chaiseExtension && (loungeChair || fromFoot(chair))){
      // The shared lying-seat controller uses the posed head for first person
      // and restores the approach position on movement, action, or release.
      if(loungeChair)standLounge();
      const h=avatar.traits.height,seat={kind:"chaise",lying:true,keepEquipment:true,
        x:x-.99*h,y:BL.pokerModels.SEAT_TOP+(BL.models.deepBody(avatar) ? .35 : .13)*h,z,ry:chair.rotation.y+Math.PI/2,
        floor:r.y,walkAt:{x:p.x,z:p.z}};
      if(people.sitPlayer(seat)){
        pilot.controls.reset();chaisePose(avatar);
        hud.toast("Lying on the chaise · move or use Action to stand");
      }
      return;
    }
    loungeChair={x:p.x,z:p.z,node:chair};
    const front=BL.models.deepBody(avatar) || BL.crew.shellRig(avatar) ? .5 : 0;
    p.x=x+Math.cos(chair.rotation.y)*front;p.z=z-Math.sin(chair.rotation.y)*front;p.y=BL.pokerModels.SEAT_TOP+(avatar.parts.shinR ? .08 : BL.pokerModels.SIT_HIP)*avatar.traits.height;avatar.root.rotation.y=chair.rotation.y+Math.PI/2;
    pilot.controls.reset();BL.pokerModels.sitPose(avatar, true);
    const tabletop=salons.heirlooms.near(chapelPoint(p),seatedReach);
    if(tabletop){
      const v=tabletop.anchor || tabletop.node.position;
      pilot.turnToward(r.z+v.z,r.y+v.y+.15,-r.x-v.x);
    }else pilot.turnToward(r.z-r.d/2+1,1.4,-r.x);
    hud.toast(chair.chaiseExtension?"Use Action again to lie down · move to stand":"Move or use the sectional to stand");
  };
  // The rooftop's ground under a point for feet at `feet`: the ice, the deck and its furniture, the lift's car, the glass
  // vault and its cornice, and below them the walkways and the water.
  const roofGround = (x,z,feet,radius) => {
    const rail=BL.highRollerIce;
    if(feet>=rail.topY-.02 && rail.onTop(x,z))return rail.topY;
    // The vault deck and lift bridge have their own support above the casino.
    const r=BL.pokerSalons;
    if(r.onDeck(x,z))return Math.max(r.ROOMS[2].y,salons.high.bear.surfaceAt(x,z,feet),BL.highRollers.furnitureTop(x,z,feet));
    if(r.onBridge(x,z))return r.ROOMS[2].y;
    if(r.inShaft(x,z))return salons.car.position.y;
    if(!inWalls(x,z) && overSill(x,z,radius)){
      // At the north joint the cap meets the ice rail. A walker can
      // retrace the step from either side without dropping behind it.
      const b=BL.pokerTreasuryLayout.bounds;
      if(z>b.z1 && z<-BL.pokerVault.WALL_Z && x>=b.x0 && x<=b.x1 && feet>=rail.topY-.02)
        return rail.topY;
      return BL.pokerVault.FOOT;
    }
    if(BL.pokerTerrace.contains(x,z))return 0;
    if(BL.pokerGalleryLifts.onLanding(x,z))return landingHeight(x,z,feet);
    if(overWater(x,z))return BL.pokerFloor.TOP;
    if(nearGround(x,z) || overChapelBridge(x,z)){const h=walkGround(x,z);return h>-Infinity?h:BL.pokerFloor.TOP;}
    return roofHeight(x,z);
  };
  // What another player's Ooga, or its pet, stands on. Its own feet choose the floor (the roof, the hall and its
  // walkways, the crossing, either aquarium floor, a lift's deck), wherever this page's Ooga is.
  const peerGround = (x,z,from,actor) => {
    const T=BL.pokerTreasury,G=BL.pokerGlazing,C=BL.pokerCrossing;
    if(!Number.isFinite(from))return T.sillHeight(x,z);
    if(onChapelRoof(x,z,from))return chapelRoofAt(x,z);
    if(from>=BL.pokerVault.FOOT-BL.pilot.WALK.step)return roofGround(x,z,from,actor.bodyRadius);
    const car=galleryLifts?galleryLifts.rideFloor(x,z):-Infinity;
    if(car!==-Infinity)return car;
    const level=BL.pokerBasement.floorAt(x,z,from);
    if(level!==-Infinity)return BL.pokerBasement.walkHeight(x,z,level);
    const landing=(galleryLifts || BL.pokerGalleryLifts).heightAt(x,z,peerLevel(x,z,from));
    if(landing!==-Infinity)return landing;
    // Below the hall there is no other floor: never the casino's, a storey up.
    if(from<-.5)return -Infinity;
    if(underVault(x,z))return T.sillHeight(x,z);
    const zone=C.worldZone(x,z);
    if(zone===C.ZONE.BRIDGE)return C.DECK_Y;
    if(zone!==C.ZONE.HALL)return 0;
    if(westThreshold(x,z))return G.westSillHeight(x);
    if(BL.pokerTerrace.contains(x,z))return BL.pokerTerrace.couchTop(x,z);
    if(nearGround(x,z))return G.TERRACE.top;
    const top=peerTable(x,z,from,actor);
    return top>0?top:T.sillHeight(x,z);
  };
  const ground = (x,z,from,to,actor) => {
    const mark=actor?.pet?.hold;
    if(mark?.cabin && x===mark.x && z===mark.z)return mark.y;
    if(actor && actor!==avatar)return peerGround(x,z,from,actor);
    if(salon<0 && journey && x>BL.pokerRailway.edge)return 0;
    if(liftRide?.passenger)return salons.car.position.y;
    if(galleryLifts?.moving)return galleryLifts.deckY;
    if(liftRide || tubeRise>0)return avatar.root.position.y-avatar.baseY;
    if(roofLevel() || roofApproach())return roofGround(x,z,from ?? avatar.root.position.y-avatar.baseY,avatar.bodyRadius);
    if(salon<0 && avatar){
      const feet=Number.isFinite(from)?from:avatar.root.position.y-avatar.baseY;
      if(onChapelRoof(x,z,feet))return chapelRoofAt(x,z);
      const level=BL.pokerBasement.floorAt(x,z,feet);
      if(level!==-Infinity)return BL.pokerBasement.walkHeight(x,z,level);
      const landing=landingHeight(x,z,feet);
      if(landing!==-Infinity)return landing;
    }
    if(salon<0 && underVault(x,z))return BL.pokerTreasury.sillHeight(x,z);
    if(salon<=0){
      // The deck stands level with the walkway, the island's top 4 cm under it.
      const C=BL.pokerCrossing,zone=C.worldZone(x,z);
      if(zone===C.ZONE.BRIDGE)return C.DECK_Y;
      if(zone!==C.ZONE.HALL)return 0;
    }
    if(salon<0 && westThreshold(x,z))return BL.pokerGlazing.westSillHeight(x);
    if(promenade)return BL.pokerGlazing.TERRACE.top;
    if(onTerrace(x,z))return BL.pokerTerrace.couchTop(x,z);
    // The bull's plinth and casting, and the tables no live player sits at, stand the visitor's Ooga on their tops.
    if(salon<0 && avatar){
      const top=BL.pokerModels.surfaceAt(x,z,Number.isFinite(from)?from:avatar.root.position.y-avatar.baseY);
      if(top>0)return top;
    }
    return salon>=0?currentSalon().y:0;
  };
  // Match the flying body's headroom to the arched doorway and the stone vault above the nave.
  // The chapel's gable roof as ground for a flyer: its top's height over a world point (the ridge along the nave, falling
  // to the eaves past the walls, as poker-lounge-exterior.js lays its stone and copper), or -Infinity off it. An Ooga at
  // or over it (`onChapelRoof`) is outside on the island, never in the nave under it.
  const chapelRoofAt = (worldX,worldZ) => {
    const C=BL.pokerCrossing,F=BL.pokerLoungeExterior.ROOF,a=C.CHAPEL.w/2+F.hangX,u=Math.abs(-worldZ-C.X);
    if(u>a || Math.abs(worldX-C.CHAPEL_Z)>C.CHAPEL.d/2+F.hangZ)return -Infinity;
    const eave=C.CHAPEL.h-F.eaveDrop, ridge=eave+F.rise+.14;
    return ridge+(eave-ridge)*u/a+.2;
  };
  const onChapelRoof = (x,z,feet) => { const h=chapelRoofAt(x,z); return h>-Infinity && feet>=h-BL.pilot.WALK.step; };
  const chapelCeiling = (worldX,worldZ,radius) => {
    const x=-worldZ,z=worldX;
    const C=BL.pokerCrossing;
    if(z>C.FRONT_Z+C.SURROUND.out+radius || z<C.BACK_Z || Math.abs(x-C.X)>C.CHAPEL.w/2)return Infinity;
    if(z>=C.FRONT_Z-.42-radius && Math.abs(x-C.X)<=C.DOOR_HALF+radius)
      return BL.pokerLoungeDoor.crown(Math.abs(x-C.X)+radius);
    if(z>=C.FRONT_Z)return Infinity;
    const room=BL.pokerSalons.ROOMS[0];
    return room.y+BL.pokerLoungeStone.ceilingAt(room,x-room.x,z-room.z);
  };
  const salonClamp = (p, r, margin) => {
    if(r===BL.pokerSalons.ROOMS[0]){
      p.x=clamp(p.x,r.z-r.d/2+margin,r.z+r.d/2-margin);
      p.z=clamp(p.z,-r.x-r.w/2+margin,-r.x+r.w/2-margin);
      p.y=clamp(p.y,r.y+.55,r.y+BL.pokerLoungeStone.ceilingAt(r,-p.z-r.x,p.x-r.z)-.30);
      return;
    }
    p.x = clamp(p.x, r.x - r.w / 2 + margin, r.x + r.w / 2 - margin);
    p.z = clamp(p.z, r.z - r.d / 2 + margin, r.z + r.d / 2 - margin);
    let ceiling = r.h - 0.3;
    if (salon === 1) {
      // Keep the camera inside the inscribed arch, including the lower folds at its sides.
      const radius = r.w / 2 - 0.85;
      p.x = clamp(p.x, r.x - radius + margin, r.x + radius - margin);
      const dx = (p.x - r.x) / radius;
      ceiling = (r.h - 0.77) * Math.sqrt(1 - dx * dx) - 0.22;
      p.z = clamp(p.z, r.z - r.d / 2 + 0.4, r.z + r.d / 2 - 0.4);
    }
    p.y = clamp(p.y, r.y + 0.55, r.y + ceiling);
  };
  const doorAvailable = i => (!promenade || i===1 && inTreasury()) && !liftRide && salons.targets[i].visible && BL.pokerSalons.DOORS[i][0] === salon;
  const doorDistance=(i,p)=>{
    const t=i===2 || i===5?salons.porters[i===2?0:1].root.position:salons.targets[i].position;
    if(Math.abs(p.y-avatar.baseY-(currentSalon()?.y || 0))>1)return Infinity;
    const distance=Math.hypot(p.x-t.x,p.z-t.z);
    if(i!==2)return distance;
    const button=salons.targets[2].position;
    return Math.min(distance,Math.hypot(p.x-button.x,p.z-button.z));
  };
  const nearDoor = () => {
    if (seated || !avatar || !salons) return -1;
    const p = avatar.root.position;
    let best = -1, dist = 2.9;
    for (let i = 0; i < salons.targets.length; i++) {
      if (!doorAvailable(i)) continue;
      const d=doorDistance(i,p);
      if (d < dist) { best = i; dist = d; }
    }
    return best;
  };
  const doorHint = i => {
    const den = game.state.emberDen;
    if(i===2 || i===5)return liftOpenAt(i===2?0:BL.rollerMotion.height)?`Walk inside and ${matchMedia("(pointer: coarse)").matches ? `tap ${i===2?"GO UP":"GO DOWN"}` : "press Space"} to ride`:"Call the lift";
    if (i === 6) return den.pass ? "Founder’s pass · secret entrance unlocked" : "Pick up the founder’s pass";
    return BL.pokerSalons.DOORS[i][6];
  };
  const useDoor = i => {
    if (!pilot.player || seated || carry.phase !== IDLE || panel.focused || seatTable >= 0) {
      hud.toast("Walk here with a free Ooga to use this door."); return;
    }
    const d = BL.pokerSalons.DOORS[i], p = avatar.root.position;
    if (!doorAvailable(i)) return;
    if (doorDistance(i,p) > 2.9) { hud.toast("Walk closer · " + doorHint(i)); return; }
    if (i === 6) { game.recordDen("pass"); showSalon(salon); hud.toast(doorHint(i)); return; }
    if(i===1 && !game.coldStorageOpen()){hud.toast(doorHint(i));return;}
    if(i===2 || i===5){
      const floor=i===2?0:BL.rollerMotion.height;
      if(liftOpenAt(floor))hud.toast(doorHint(i));else boardLift(floor);
      return;
    }
    arrive(i);
  };
  // Within reach of the offline edition's plaque by the bridge head, on the deck, while its art is still to choose.
  const nearPackControl = () => !!packControl && !!BL.offlineLoungePack && pilot.player === avatar && !seated &&
    Math.hypot(avatar.root.position.x - packControl.position.z, avatar.root.position.z + packControl.position.x) < 2.2;
  // The offline edition's lounge art: the visitor picks lounge.roompack while the pilot waits. The promise settles on
  // whether a pack loaded (false when the visit ended or the pick failed); null while a pick is already open.
  const chooseLoungePack = () => {
    if(BL.offlineLoungePack.choosing)return null;
    pilot.setActive(false);
    const activeVisit=visit;
    return BL.offlineLoungePack.choose().then(loaded=>{
      if(activeVisit!==visit)return false;
      pilot.setActive(true);
      if(loaded){packGate.visible=packControl.visible=false;hud.toast("The chapel's art is here · walk on over the bridge");}
      return loaded;
    }).catch(()=>{
      if(activeVisit===visit){pilot.setActive(true);hud.toast("Choose the lounge.roompack supplied with this offline edition.");}
      return false;
    });
  };
  const arrive = i => {
    const d=BL.pokerSalons.DOORS[i];
    salon = d[1]; showSalon(salon); const r = currentSalon();
    // The vault is sealed in opaque ice and the camera stays inside its arch.
    // Cull the exterior branches together while their tables and live events keep time.
    room.root.visible = terraceScope.root.visible = cosmos.root.visible = mirror.glass.parent.visible = salon !== 1;
    atClub=salon===2;
    const position = { x: d[4] + (r ? r.x : 0), y: r ? r.y : 0, z: d[5] + (r ? r.z : 0) };
    // Through a door the visitor's own look, pitch and zoom go with the Ooga, from the heading the door gives it.
    pilot.navigate({ position, yaw: salon < 0 || i === 2 ? Math.PI : 0, pitch: 0.2, dist: 3, keepView: true });
    constrainOrbit(); hud.setAreaLabel(r ? r.name : "Ember Den"); hud.toast(r ? r.name : "Ember Den");
  };
  const motionPose={},carPose={};
  let rideTime=0;
  // A lying body rests on its back: the root comes down from its standing height as the body tips over.
  const applyMotion=(body,pose)=>{
    const p=body.root.position,flat=Math.abs(Math.sin(pose.tilt));
    p.x=pose.x;p.y=pose.y+body.baseY-flat*Math.max(0,body.baseY-.16);p.z=pose.z;
    body.root.rotation.x=pose.tilt;
  };
  // A catch on this page, out of the island's old pieces: the guard drags the Ooga by the ankle with the gorilla rig's
  // own dragging arm, on its other three limbs, and swings it over its head to throw; it rides the gorillas' roof beam
  // (the sleep beam's glyphs, the rig in its code form) up to an Ooga hovering over the deck and down again with it;
  // the roof pane bursts into the terrace glass's shards; and the duel's stun birds circle the Ooga's head where it
  // lands. The Ooga is posed as the island's gorillas held theirs (scene-hub.js `grabbedOogaPose`).
  const dragHand=new Float64Array(3),dragFoot=new Float64Array(3),launchFrom={event:-1,x:0,y:0,z:0,tilt:0};
  const dragMotion={dragging:false,hugging:false,throwProgress:0,walkGait:"gallop"},chaseMotion={headYaw:0,headPitch:0},guardAt={x:0,z:0,moving:false,face:NaN};
  const SHARDS=60,SHARD_LIFE=2.9,shardMotion=new Float64Array(SHARDS*11),shardNodes=[];
  // Each guard glyphs out into its code form as a chase starts (or a beam catch does), stays so through the drag and
  // the throw, and glyphs back once it has let go or the chase ends: `on` says
  // whether it wants the form, `t` the seconds since that changed, `form` what it wore before.
  const guardCode=Array.from({length:3},()=>({on:false,t:9,form:"",look:0,up:0}));
  let rollerBeam=null,shownImpact=-1,guardHeading=NaN;
  // Zero means an idle patrol target, so give the solo Ooga a distinct local id.
  const SOLO_VISITOR=-1;
  const heldBody=id=>id===BL.net.state.selfId || id===SOLO_VISITOR && soloLift()?avatar:remotes.body(id);
  const turnToward=(from,to,k)=>from+Math.atan2(Math.sin(to-from),Math.cos(to-from))*k;
  // The guard's dragging hand hangs at its side, so the Ooga trails out from that side and back, clear of its flank.
  const dragOoga=(body,hand,guard,heading,hang)=>{
    const r=body.root,parts=body.parts,q=r.position,fx=Math.sin(heading),fz=Math.cos(heading);
    const side=Math.sign((hand[0]-guard.x)*fz-(hand[2]-guard.z)*fx) || 1;
    r.quaternion=null;r.rotation.y=Math.atan2(fx-side*fz,fz+side*fx);r.rotation.z=0;
    r.rotation.x=hang?-Math.PI*.97:-Math.acos(clamp((BL.rollerMotion.height+.12-hand[1])/((body.traits?.height||1.5)*.9),-.7,.3));
    parts.legL.rotation.x=parts.legR.rotation.x=-.1;
    parts.armR.quaternion=parts.armL.quaternion=null;
    parts.armR.rotation.x=hang?-2.7:-1.1;parts.armL.rotation.x=hang?-2.9:-1.35;
    parts.head.rotation.x=.2;
    q.x=hand[0];q.y=hand[1];q.z=hand[2];
    S.updateWorld(r,r.parent.world);
    const foot=parts.legR,b=S.boundsOf(foot.geometry);
    BL.math.mat4.transformPoint(dragFoot,foot.world,b.center[0],b.min[1],b.center[2]);
    q.x+=hand[0]-dragFoot[0];q.y+=hand[1]-dragFoot[1];q.z+=hand[2]-dragFoot[2];
  };
  const endBeam=()=>{
    guardCode.forEach((c,i)=>{const rig=salons?.guards[i];if(rig && c.form && rig.form==="code")rig.setForm(c.form);c.on=false;c.t=9;c.form="";});
    if(rollerBeam)for(let i=0;i<3;i++)rollerBeam.hide(i);
  };
  // The pane's glass falls in the terrace glazing's shards (its own diced fragment), pooled, from the 2.6 m hole.
  const shatterRoof=(paneY)=>{
    for(let i=0;i<shardNodes.length;i++){
      const n=shardNodes[i],m=i*11,dx=(Math.random()-.5)*2.4,dz=(Math.random()-.5)*2.4;
      shardMotion[m]=4.1+dx;shardMotion[m+1]=paneY-.1*Math.random();shardMotion[m+2]=-27+dz;
      shardMotion[m+3]=dx*1.3;shardMotion[m+4]=-1-3.5*Math.random();shardMotion[m+5]=dz*1.3+2.2;
      shardMotion[m+6]=(Math.random()-.5)*14;shardMotion[m+7]=(Math.random()-.5)*14;shardMotion[m+8]=(Math.random()-.5)*14;
      shardMotion[m+9]=3+4*Math.random();shardMotion[m+10]=0;
      BL.math.quat.fromEuler(n.quaternion,Math.random()*6,Math.random()*6,0);n.visible=true;
    }
  };
  const stepShards=dt=>{
    for(let i=0;i<shardNodes.length;i++){
      const n=shardNodes[i],m=i*11;
      if(!n.visible)continue;
      const t=shardMotion[m+10]+=dt;
      if(t>=SHARD_LIFE){n.visible=false;continue;}
      shardMotion[m+4]-=9.81*dt;
      shardMotion[m]+=shardMotion[m+3]*dt;shardMotion[m+1]+=shardMotion[m+4]*dt;shardMotion[m+2]+=shardMotion[m+5]*dt;
      if(shardMotion[m+1]<.014){
        shardMotion[m+1]=.014;shardMotion[m+4]=shardMotion[m+4]<-.7?-shardMotion[m+4]*.21:0;
        const f=Math.exp(-12*dt);shardMotion[m+3]*=f;shardMotion[m+5]*=f;shardMotion[m+6]*=f;shardMotion[m+7]*=f;shardMotion[m+8]*=f;
      }
      BL.math.quat.integrate(n.quaternion,n.quaternion,shardMotion[m+6],shardMotion[m+7],shardMotion[m+8],dt);
      n.position.x=shardMotion[m];n.position.y=shardMotion[m+1];n.position.z=shardMotion[m+2];
      n.scale.x=n.scale.y=n.scale.z=shardMotion[m+9]*Math.min(1,(SHARD_LIFE-t)/.32);
    }
  };
  const cabinFloor=()=>{
    if(!avatar || !salons || pilot.player!==avatar || liftRide || seated || seatTable>=0 || panel.focused ||
      carry.phase!==IDLE || avatar.jet?.thrust || salon!==-1 && salon!==2)return null;
    const m=BL.rollerMotion,p=avatar.root.position,floor=salon===2?m.height:0;
    if(Math.abs(p.y-avatar.baseY-floor)>.20 || !liftOpenAt(floor) || !m.cabinClear(p.x,p.z,0))return null;
    return floor;
  };
  const startCabin=()=>{
    const floor=cabinFloor();
    if(floor===null)return false;
    const now=BL.net.serverNow();
    if(now>=liftRequestAt){liftRequestAt=now+600;boardLift(floor);}
    return true;
  };
  const boardLift=(floor,calledAt=BL.net.serverNow())=>{
    if(BL.net.state.room==="live"){BL.net.callLift(floor);return;}
    if(!soloLift()){hud.toast("Reconnect to use the lift.");return;}
    if((!floor || (rollerState?.floor??0)!==floor && !rollerState?.admitted) && !entryAllowed()){hud.toast("High Rollers requires 100,000 chips.");return;}
    if(localTrip){
      if(localTrip.to!==floor)localCall??={floor,at:calledAt};
      else if(floor===0 && calledAt<localTrip.arrive-BL.rollerMotion.doors)localTrip.lowerCallAt??=calledAt;
      hud.toast(localTrip.to===floor?"The lift is on its way.":"The guard will call the lift back after this trip.");return;
    }
    const m=BL.rollerMotion,now=BL.net.serverNow(),from=rollerState?.floor??0,boarding=from===floor;
    localTrip=m.createTrip(from,boarding?(floor?0:m.height):floor,now,boarding);
    if(boarding){
      const p=avatar.root.position;
      localTrip.riders.push({id:BL.net.state.selfId,start:now,x:p.x,z:p.z});
    }else hud.toast("The guard has called the lift.");
    if(!boarding && floor===0)localTrip.lowerCallAt=calledAt;
    receiveRollers({...rollerState,revision:-1,floor:from,trip:localTrip,guards:[],pane:{broken:false},admitted:!!rollerState?.admitted || boarding&&!floor},true);
  };
  const stepLiftDoor=(dt,now)=>{
    const L=BL.pokerVault.LIFT,m=BL.rollerMotion,p=avatar.root.position;
    if(localTrip && now>=localTrip.end){
      const floor=localTrip.to,admitted=!!rollerState?.admitted && (floor===m.height || !localTrip.riders.length);localTrip=null;
      receiveRollers({...rollerState,revision:-1,floor,trip:null,guards:[],pane:{broken:false},admitted},true);
      if(localCall!==null){const call=localCall;localCall=null;if(call.floor!==floor)boardLift(call.floor,call.at);}
    }
    const upper=salon===2,floor=upper?m.height:0,dx=Math.abs(p.x-L.x),dz=(upper?-1:1)*(p.z-L.z);
    const near=!liftRide && (salon===-1 || upper) && pilot.player===avatar && !seated && !panel.focused &&
      seatTable<0 && carry.phase===IDLE && !avatar.jet?.thrust && Math.abs(p.y-avatar.baseY-floor)<.2 && dx<3.2 && dz> -L.half+L.thickness && dz<L.half+2.95;
    // Only a returning passenger gets a clear path across the guard's post, until they pass it.
    if(upper || dx>=L.doorHalf-.03 && dz>=L.half || dz>=L.half+guardOffset+avatar.bodyRadius)clearingLowerDoor=false;
    // The set-down spot is within reach of the guard. Let him return until the visitor approaches again.
    if(atShaftLanding && (!near || upper || p.z<m.shaftLanding.z-.15))atShaftLanding=false;
    const lower=!upper && salon===-1 && !liftRide && pilot.player===avatar && !seated && seatTable<0 && carry.phase===IDLE &&
      Math.abs(p.y-avatar.baseY)<.2 && dx<GUARD_SEES.x && dz>=L.half-.1 && dz<L.half+GUARD_SEES.z;
    const gap=Math.hypot(Math.max(0,dx-L.doorHalf),dz-L.half),closing=guardGap<0 || dt<=0?0:(guardGap-gap)/dt;
    guardGap=lower?gap:-1;
    if(!lower || closing< -GUARD_CLOSING)guardWatch=false;
    else if(closing>GUARD_CLOSING)guardWatch=true;
    const blocked=(near && dz>=L.half-.1 || guardWatch) && !upper && !clearingLowerDoor && !atShaftLanding && !entryAllowed();
    const trip=rollerState?.trip;
    const callAt=localCall?.floor===0?localCall.at:rollerState?.lowerCallAt??trip?.lowerCallAt;
    const calling=callAt!=null && trip && (trip.to!==0 || now<trip.arrive-m.doors);
    // A queued call can arrive while the same hand is still pulling the scissor gate shut.
    const pressAt=calling && trip.from===0?Math.max(callAt,trip.start+1950):callAt;
    // Each landing closes as the car departs, even when the local visitor is elsewhere.
    for(let i=0;i<2;i++){
      const level=i?m.height:0,arriving=rollerState?.trip?.to===level && now>=rollerState.trip.arrive-m.doors;
      const away=!liftOpenAt(level) && !arriving;
      const parked=rollerState?.floor===m.height;
      salons.guardDoor(dt,i,away || !i && (blocked || trip?.from===0),!i && blocked && !away?p.x:L.x,p,p.y-avatar.baseY,
        trip?(i?carPose.ropeGrip:carPose.grab):0,carPose.gate,trip?carPose.ropeClosed:parked?0:1,
        trip?carPose.ropeWalk:parked?-1:2,calling?(now-pressAt)/1000:-1,rollerState?.shaft,now,trip?carPose:null);
    }
    if(!near){liftRequestAt=liftWaitAt=0;if(!lower){liftEligible=null;liftCheckAt=0;}return;}
    if(!upper && BL.net.state.room==="live" && now>=liftCheckAt &&
      (Math.abs(p.z-L.floorExitZ)<2 || m.cabinClear(p.x,p.z,0))){
      liftCheckAt=now+(liftEligible===null?LIFT_RETRY:LIFT_RECHECK);BL.net.callLift(0,true);
      if(liftEligible===null && chipRest<0){
        if(!liftWaitAt)liftWaitAt=now+LIFT_WAIT;
        else if(now>=liftWaitAt){liftWaitAt=Infinity;hud.toast("Checking your chips…");}
      }
    }
    // A passenger already inside joins a trip another player has started. An idle car waits for Action.
    if(trip && !localTrip && leftLift!==trip.close && trip.from===floor && !blocked && (upper || entryAllowed()))
      startCabin();
  };
  const receiveRollers=(msg,local=false)=>{
    if(typeof msg?.eligible==="boolean"){liftEligible=msg.eligible;liftCheckAt=BL.net.serverNow()+LIFT_RECHECK;return;}
    if(msg?.error){liftCheckAt=BL.net.serverNow()+LIFT_RECHECK;hud.toast(msg.error);return;}
    if(!local && msg && rollerState && msg.revision<=rollerState.revision)return;
    if(!local){localTrip=null;soloGuards=null;fallingInShaft=false;}
    else if(soloGuards)msg={...msg,guards:soloGuards.guards,held:soloGuards.catch,pane:soloGuards.pane};
    const oldShaft=rollerState?.shaft;
    if(oldShaft && oldShaft.id!==msg?.shaft?.id){
      const body=heldBody(oldShaft.id);
      if(body)body.root.rotation.x=body.root.rotation.z=0;
    }
    const previous=rollerState?.held;
    if(previous && previous.id!==msg?.held?.id){
      const body=heldBody(previous.id);
      if(body)body.root.rotation.x=body.root.rotation.z=0;
    }
    const wasAdmitted=!!rollerState?.admitted;
    rollerState=msg;
    if (roofLevel() && wasAdmitted !== !!msg?.admitted) {
      session?.live?.directoryChanged?.();
      blackjack?.floor(!!msg?.admitted);
      if (den?.page === "tables") den.go("tables");
    }
    if(!msg){localTrip=null;liftEligible=null;return;}
    const id=BL.net.state.selfId,passenger=msg.trip && msg.trip.close!==leftLift && msg.trip.riders.find(r=>r.id===id);
    if(passenger){
      if(liftRide?.passenger?.start===passenger.start && liftRide.trip.close===msg.trip.close){
        liftRide.trip=msg.trip;
      }else liftRide={trip:msg.trip,passenger,walking:false};
    }
    else if(msg.shaft && (msg.shaft.id===id || local && msg.shaft.id===SOLO_VISITOR)){
      if(!liftRide && avatar.jet)people.cutJet(avatar);
      liftRide={held:msg.shaft,shaft:true};
    }
    else if(msg.held && (msg.held.id===id || local && msg.held.id===SOLO_VISITOR)){if(!liftRide && avatar.jet)people.cutJet(avatar);liftRide={held:msg.held};}
    else if(liftRide)finishRide();
  };
  const liftAction=()=>{
    if(!liftRide?.passenger)return startCabin();
    if(liftRide.walking)people.jumpPlayer();
    return true;
  };
  const leaveCar=upper=>{
    clearingLowerDoor=!upper;
    leftLift=liftRide.trip.close;liftRide=null;
    if(localTrip)localTrip.riders=localTrip.riders.filter(r=>r.id!==BL.net.state.selfId);
    else BL.net.leaveLift(leftLift);
    salon=upper?2:-1;atClub=upper;showSalon(salon);
    avatar.hop=Math.max(0,avatar.root.position.y-avatar.baseY-(upper?BL.rollerMotion.height:0));
    BL.net.poseNow();
  };
  const finishRide=()=>{
    const ride=liftRide;
    liftRide=null;avatar.root.rotation.x=avatar.root.rotation.z=0;
    if(ride.held)people.recoverDragged(avatar);
    const upper=ride.trip?.to===BL.rollerMotion.height;
    clearingLowerDoor=!upper && !ride.held;
    atShaftLanding=!!ride.shaft;
    salon=upper?2:-1;atClub=upper;showSalon(salon);
    if(ride.held)pilot.navigate({position:ride.shaft?BL.rollerMotion.shaftLanding:{x:4.5,y:0,z:-26},yaw:Math.PI,pitch:.18,dist:3,keepView:true});
    else{
      // Arrival changes the supporting floor only. The walker keeps their position, heading and camera.
      avatar.root.position.y=avatar.baseY+(upper?BL.rollerMotion.height:0)+avatar.hop;
      BL.net.poseNow();
    }
    hud.setAreaLabel(upper?"High Rollers":"Ember Den");
  };
  // Fallen into the water off the rooftop: back on the casino floor just outside the bull's plinth, facing it.
  const splashHome=()=>{
    salon=-1;atClub=false;showSalon(-1);
    if(avatar.jet)people.cutJet(avatar);
    avatar.hop=avatar.hopV=0;
    const F=BL.pokerFountain;
    pilot.navigate({position:{x:F.X,y:0,z:F.Z+F.RADIUS+1.4},yaw:0,pitch:.18,dist:4});
    hud.setAreaLabel("Ember Den");hud.toast("Splash! Back beside the bull");
  };
  // While an Ooga is up on the bull's plinth its pet waits on the floor just outside it, sitting, facing the bull,
  // where it already was round the plinth, until the Ooga comes back off.
  const bullWait=(body,inHall)=>{
    const pet=body.pet;
    if(!pet)return;
    const F=BL.pokerFountain,p=body.root.position,dx=p.x-F.X,dz=p.z-F.Z,up=p.y-body.baseY;
    const on=inHall && up>.4 && up<BL.pokerVault.FOOT-BL.pilot.WALK.step && dx*dx+dz*dz<F.RADIUS**2;
    if(on && !pet.hold){
      const q=pet.node.position,a=q.x-F.X || q.z-F.Z?Math.atan2(q.x-F.X,q.z-F.Z):Math.atan2(dx,dz);
      pet.hold={bull:true,x:F.X+Math.sin(a)*(F.RADIUS+.7),y:0,z:F.Z+Math.cos(a)*(F.RADIUS+.7),yaw:a+Math.PI,sit:true};
    } else if(!on && pet.hold?.bull)pet.hold=null;
  };
  // A companion boards at the sill, before Action, and walks to its mark. Keep one mark per
  // pet through manifest updates, then let the normal follower take over.
  const cabinPet=(body,rider)=>{
    const pet=body.pet;
    if(!pet || pet.hold && !pet.hold.cabin)return;
    const L=BL.pokerVault.LIFT,p=body.root.position;
    const floor=rollerState?.trip?carPose.y:rollerState?.floor??0;
    const aboard=rider || !body.jet?.thrust && Math.abs(p.y-body.baseY-floor)<.45 &&
      Math.abs(p.z-L.z)<L.half-L.thickness && Math.abs(p.x-L.x)<L.cabinHalfAt(p.z-L.z)-.15 &&
      (floor===0 || floor===BL.rollerMotion.height);
    if(!aboard || pet.drive || pet.remote){
      if(pet.hold?.cabin)pet.hold=null;
      return;
    }
    const slot=rider?.slot;
    let mark=pet.hold;
    if(!mark || slot!==undefined && slot!==mark.slot){
      // Two rows of pets, facing inward from the left or tucked past the
      // right-hand riders. Leave the middle and the operator's crank clear.
      const left=slot===undefined?p.x>=L.x-.65:!(slot%2);
      const row=slot===undefined?(p.z>L.z?-1:1):Math.sign(rider.dz);
      const reach=Math.max(.34,pet.halfWidth*pet.node.scale.x);
      // Measure the tail as well as the torso, including articulated parts.
      // The pet faces inward, with its tail nearest the landing.
      let tail=.55;
      const measure=node=>{
        if(!node.geometry)return;
        const v=node.geometry.verts,m=node.world;
        for(let i=0;i<v.length;i+=3){
          const z=node===pet.node?v[i+2]:m[2]*v[i]+m[6]*v[i+1]+m[10]*v[i+2]+m[14];
          tail=Math.max(tail,-z*pet.node.scale.z);
        }
      };
      measure(pet.node);
      for(const child of pet.node.children)if(child!==pet.pack){
        S.updateWorld(child);S.traverseVisible(child,measure);
      }
      const dx=left?-Math.min(1.94,L.carHalf-reach-.15):Math.min(1.39,L.carHalf-reach-.15);
      const dz=row*Math.min(left?.91:1.19,L.half-L.thickness-tail-.13);
      mark=pet.hold={cabin:true,walk:true,slot,seatX:L.x+dx,seatZ:L.z+dz,x:0,z:0,yaw:row>0?Math.PI:0,sit:true};
    }
    // Outside the car it walks round to this floor's opening, clear of the posts and the fixed rope, through it, and
    // only then to its mark. The pet walks by its Ooga's rules, so the lane is its Ooga's.
    const upper=floor>0,sign=upper?-1:1,r=body.bodyRadius,m=BL.rollerMotion;
    if(!pet.warm || sign*(pet.z-L.z)<L.half-L.thickness-.3){mark.x=mark.seatX;mark.z=mark.seatZ;}
    else{
      const lo=(upper?-L.flat:-L.doorHalf)+r+.15,hi=upper?m.stanchion.middle-.21-r-.15:L.doorHalf-r-.15;
      const lane=Math.max(lo,Math.min(hi,pet.x-L.x)),inLane=Math.abs(pet.x-L.x-lane)<.15;
      mark.x=L.x+lane;
      mark.z=L.z+sign*(inLane?L.half-L.thickness-.6:upper?.9-m.stanchion.z:L.half+1);
    }
    // The crew only re-samples ground on a step. Carry a stationary pet
    // with the rug too, using this frame's trip time on every client.
    pet.feet=mark.y=floor+salons.rugHeight;
  };
  // The remote pool smooths world-space snapshots, including old poses
  // on the departure floor. Keep the last valid walk in cabin coordinates
  // across revisions, and take vertical motion solely from the trip.
  const cabinPeers=new WeakMap();
  const peerRide=(body,rec,r,trip,dt,now)=>{
    const m=BL.rollerMotion;
    let state=cabinPeers.get(body);
    if(!state || state.id!==r.id || state.start!==r.start || state.close!==trip.close){
      m.rider(trip,r,now,motionPose);
      state={id:r.id,start:r.start,close:trip.close,x:motionPose.x,z:motionPose.z};
      cabinPeers.set(body,state);
    }
    if(m.walking(trip,r,now)){
      if(rec && m.cabinClear(rec.x,rec.z)){
        const k=1-Math.exp(-14*dt);
        state.x+=(rec.x-state.x)*k;state.z+=(rec.z-state.z)*k;
      }
      motionPose.x=state.x;motionPose.z=state.z;motionPose.y=carPose.y;motionPose.tilt=0;
    }else{
      m.rider(trip,r,now,motionPose);
      state.x=motionPose.x;state.z=motionPose.z;
    }
    applyMotion(body,motionPose);
  };
  // Do not use a lagging network body as a moving floor for a fellow
  // passenger. Everyone outside the car keeps normal player collisions.
  const neighbors=[];
  const outsideActors=()=>{
    if(!remotes)return NO_ACTORS;
    const actors=remotes.actors(),trip=liftRide?.trip;
    if(!trip || trip.riders.length<2)return actors;
    neighbors.length=0;
    next:for(const actor of actors){
      for(const r of trip.riders)if(r.id===actor.id)continue next;
      neighbors.push(actor);
    }
    return neighbors;
  };
  const stepLift=now=>{
    const ride=liftRide,m=BL.rollerMotion;
    if(!ride)return;
    if(ride.walking){
      const L=BL.pokerVault.LIFT,p=avatar.root.position;
      if(p.z>=L.z+L.half+avatar.bodyRadius){leaveCar(false);return;}
      if(p.z<=L.sillZ && atUpperLanding(ride,p.y-avatar.baseY,now)){leaveCar(true);return;}
    }
    if(now>=(ride.held?.end ?? ride.trip.end)){finishRide();return;}
    // A catch poses the visitor's Ooga with everyone else's, after the crew (showRollers).
    if(ride.held)return;
    // The boarding acknowledgement can trail the last step onto the rug.
    // Leave both horizontal axes and the heading with the local pilot.
    ride.walking=m.walking(ride.trip,ride.passenger,now);
    avatar.root.position.y=carPose.y+avatar.baseY+avatar.hop;
  };
  const stepAdmission=now=>{
    const m=BL.rollerMotion,p=avatar.root.position,feet=p.y-avatar.baseY;
    const over=!liftRide && m.overDeck(p.x,feet,p.z);
    let until=rollerState?.warningUntil || 0;
    if(soloLift() && (rollerState?.revision ?? -1)<0){
      const guest=!!rollerState?.admitted;
      const admitted=liftRide ? guest : guest ? m.withinVisit(p.x,feet,p.z) : over && entryAllowed();
      const intruding=over && !admitted;
      if(intruding && !soloGuards){
        const player={id:SOLO_VISITOR,zone:"emberden",body:true};
        soloGuards={...BL.rollerGuards.fresh(),player,players:new Map([[player.id,player]]),revision:0,next:0};
      }
      const g=soloGuards;
      if(g){
        const player=g.player;
        player.x=p.x;player.y=feet;player.z=p.z;
        if(intruding && !g.catch && !g.chase.length){
          g.chase.push({id:player.id,since:now});g.revision++;g.next=now;
        } else if(!intruding && g.chase.length){g.chase.length=0;g.next=now;}
        // The room steps pursuit at 8 Hz. The grip, throw and visible impact follow the clock every frame.
        if(now>=g.next && (g.chase.length || g.guards.some(guard=>guard.target)) || g.catch || g.pane.broken){
          BL.rollerGuards.advance(g,g.players,now);g.next=now+125;
        }
        until=g.chase.length ? g.chase[0].since+m.warningMs : 0;
      }
      if(admitted!==guest || g && (rollerState?.guards!==g.guards || rollerState?.held!==g.catch))
        receiveRollers({revision:-1,floor:0,guards:[],pane:{broken:false},...rollerState,admitted},true);
    }
    const seconds=over && until && !rollerState?.admitted ? Math.max(0,Math.ceil((until-now)/1000)) : -1;
    if(seconds===warningSeconds)return;
    warningSeconds=seconds;rollerWarning.hidden=seconds<0;
    if(seconds>=0){
      const timer=rollerWarning.lastElementChild;
      timer.firstElementChild.textContent=seconds ? "Security in" : "Security approaching";
      timer.lastElementChild.textContent=seconds ? seconds+"s" : "";
    }
  };
  const shaftPose={},shaftGrip={hugging:false};
  const stepShaft=now=>{
    const m=BL.rollerMotion,p=avatar.root.position,feet=p.y-avatar.baseY;
    if(soloLift() && (rollerState?.revision ?? -1)<0){
      fallingInShaft=!liftRide && m.shaftFall(fallingInShaft,lastShaftFeet,p.x,feet,p.z);
      const old=rollerState?.shaft;
      if(old && now>=old.end)receiveRollers({...rollerState,shaft:null},true);
      else if(!old && fallingInShaft && feet<1.45){
        fallingInShaft=false;
        if(!entryAllowed())receiveRollers({revision:-1,floor:0,guards:[],pane:{broken:false},...rollerState,
          admitted:false,shaft:m.shaftCatch(SOLO_VISITOR,p.x,feet,p.z,now)},true);
      }
    }
    lastShaftFeet=feet;
  };
  const poseUpright=(body,p)=>{
    const r=body.root;
    r.quaternion=null;r.rotation.x=r.rotation.z=0;
    r.position.x=p.x;r.position.y=p.y+body.baseY;r.position.z=p.z;
    if(p.hug){
      r.rotation.y=p.gh;
      body.parts.armR.quaternion=body.parts.armL.quaternion=null;
      body.parts.armR.rotation.x=body.parts.armL.rotation.x=-.45;
    }
  };
  const showShaftCatch=(a,dt,now)=>{
    const rig=salons.porters[0],body=heldBody(a.id),p=shaftPose;
    if(body)poseUpright(body,p);
    if(now>=a.release)return;
    shaftGrip.hugging=p.hug;
    rig.wear.bend("R",0);
    const post=rig.root.position,k=p.guardWeight;
    rig.poseManaged(dt,post.x+(p.gx-post.x)*k,0,post.z+(p.gz-post.z)*k,turnToward(rig.root.rotation.y,p.gh,k),
      2,false,true,"",shaftGrip);
  };
  // Cross each cue once on the room clock. Roster revisions keep the
  // same close time. Late arrivals and returning tabs skip stale sounds.
  let heardClose=null,heardUntil=0;
  // How far the car's rug last lifted the Ooga for drawing, and the height it left it at.
  let plantLift=0,plantedY=NaN;
  const liftSounds=(trip,now)=>{
    const m=BL.rollerMotion,L=BL.pokerVault.LIFT,rail=m.stanchion;
    const from=heardClose===trip.close?heardUntil:now-100;
    heardClose=trip.close;heardUntil=Math.max(now,from);
    if(document.hidden || now-from>400 || now<=from)return;
    const depart=trip.close+m.doors,dock=depart+m.travel;
    const gate=trip.from===0?trip.start+210:dock;
    if(from<gate && gate<=now)audio.cue("gate",L.x,L.z+L.half);
    if(from<depart && depart<=now && liftRide?.passenger)audio.cue("motor",L.x,L.z,trip.from);
    const latch=carPose.latchAt;
    if(from<latch && latch<=now)audio.cue("snap",L.x+(trip.from===0?rail.west:rail.middle),L.z+rail.z,m.height);
    if(from<dock && dock<=now)audio.cue("arrival",L.x,L.z,trip.to);
  };
  const showRollers=(dt,now)=>{
    stepLiftDoor(dt,now);
    stepAdmission(now);
    stepShaft(now);
    stepShards(dt);
    const s=rollerState;
    const m=BL.rollerMotion;
    const rescue=s?.shaft?m.shaftPose(s.shaft,now,shaftPose).gate:0;
    if(s?.trip){
      liftSounds(s.trip,now);
      salons.liftPose(carPose.y,carPose.open,(s.trip.to>s.trip.from?1:-1)*(1-carPose.open),carPose.gate,rescue);
      for(const r of s.trip.riders){
        const body=remotes.body(r.id);
        if(body){
          // Gorilla rigs bypass the remote Ooga's pose hook.
          const peer=BL.net.remotes.get(r.id);
          if(peer?.bodyKind==="gorilla" || peer?.body?.startsWith("gorilla:"))peerRide(body,peer,r,s.trip,dt,now);
          salons.plantFeet(body);
        }
      }
    }else if(s)salons.liftPose(s.floor,1,0,1,rescue);
    const pos=avatar.root.position,L=BL.pokerVault.LIFT;
    if(liftRide?.passenger || (!liftRide && pilot.player===avatar && BL.pokerSalons.inShaft(pos.x,pos.z) &&
      Math.abs(pos.y-avatar.baseY-salons.car.position.y)<.22)){
      const y=pos.y;salons.plantFeet(avatar);plantLift=pos.y-y;plantedY=pos.y;
    }
    if(s)for(const n of room.vault.impact)n.visible=!s.pane.broken;
    const a=s?.held,live=!!a && now<a.release,mp=motionPose,body=a?heldBody(a.id):null;
    if(a)m.caught(a,now,mp);
    if(!live)guardHeading=NaN;
    const glyphs=!!rollerBeam && !rollerBeam.still;
    for(let i=0;i<salons.guards.length;i++){
      const g=s?.guards?.[i] ?? defaultPatrol,rig=salons.guards[i],p=rig.root.position,code=guardCode[i];
      // (the guard holding an Ooga is posed even when hidden from this floor: the Ooga it drags and throws follows its pose)
      if(!rig.root.visible && !(live && a.guard===i))continue;
      const catching=live && a.guard===i,want=glyphs && (!!g.target || catching);
      if(want!==code.on){code.on=want;code.t=0;if(want && rig.form!=="code"){code.form=rig.form || "ape";rig.setForm("code");}}
      code.t+=dt;
      if(!code.on && code.form && code.t>=m.BEAM/1000){if(rig.form==="code")rig.setForm(code.form);code.form="";}
      if(catching){
        // (shown for its own world update, which skips a hidden node, so its hand is where the Ooga is dragged from;
        // hidden again once it has gripped)
        const hidden=!rig.root.visible;rig.root.visible=true;
        guardHeading=Number.isFinite(guardHeading)?turnToward(guardHeading,mp.gh,Math.min(1,dt*9)):mp.gh;
        rig.root.rotation.y=guardHeading;
        dragMotion.dragging=mp.drag;dragMotion.hugging=mp.hug;dragMotion.throwProgress=mp.throw;
        rig.poseManaged(dt,mp.gx,mp.gy,mp.gz,guardHeading,mp.speed,mp.air && !mp.hug,mp.hug,"",dragMotion);
        S.updateWorld(rig.root,rig.root.parent.world);
        if(mp.hug && body){
          // In the air it stands upright behind the Ooga, arms round it, their middles level.
          const head=rig.drawn("head").world[13]-p.y+.2;
          p.y+=(((body.visualHeight ?? body.bodyHeight)||1.5)-head)/2;S.updateWorld(rig.root,rig.root.parent.world);
        }
        rig.grip("armL",dragHand);
        if(hidden)rig.root.visible=false;
      }else{
        // Pursuit follows the room's steps. Between calls the guards walk the shared loop.
        // A chasing guard runs on toward each step at a steady pace a little over the room's, so it keeps up without
        // surging and stopping between the room's eight steps a second, and turns into its way rather than snapping.
        const at=m.patrol(g,i,now,guardAt),gap=Math.hypot(at.x-p.x,at.z-p.z);
        const k=g.target && gap<3?Math.min(1,Math.max(9,gap*8)*dt/(gap || 1)):1,x=p.x+(at.x-p.x)*k,zz=p.z+(at.z-p.z)*k;
        if(at.moving)rig.root.rotation.y=turnToward(rig.root.rotation.y,at.face,Math.min(1,dt*12));
        else if(Math.hypot(x-p.x,zz-p.z)>1e-3)rig.root.rotation.y=turnToward(rig.root.rotation.y,Math.atan2(x-p.x,zz-p.z),Math.min(1,dt*10));
        if(g.target && g.hold)rig.root.rotation.y=turnToward(rig.root.rotation.y,g.face,Math.min(1,dt*9));
        const speed=g.target ? (g.hold?0:7.6) : at.moving ? m.WALK*1000 : 0;
        // its head turned to the Ooga it chases, as far as a neck turns, and tipped back to look up at one overhead, easing
        // back once it has none
        const prey=g.target?heldBody(g.target):null,to=prey?prey.root.position:null;
        const look=to?Math.max(-1.2,Math.min(1.2,Math.atan2(Math.sin(Math.atan2(to.x-x,to.z-zz)-rig.root.rotation.y),Math.cos(Math.atan2(to.x-x,to.z-zz)-rig.root.rotation.y)))):0;
        const up=to?Math.max(0,Math.min(1.25,Math.atan2(to.y-(m.height+1),Math.hypot(to.x-x,to.z-zz)))):0;
        code.look+=(look-code.look)*Math.min(1,dt*10);code.up+=(up-code.up)*Math.min(1,dt*10);chaseMotion.headYaw=code.look;chaseMotion.headPitch=code.up;
        rig.poseManaged(dt,x,m.height,zz,rig.root.rotation.y,speed,false,true,"",chaseMotion);
      }
      if(!glyphs)continue;
      if(catching && mp.beam>=0)rollerBeam.show(i,p.x,p.y,p.z,guardHeading,mp.beam,mp.beamIn,rig.root);
      else if(code.t<m.BEAM/1000)rollerBeam.show(i,p.x,p.y,p.z,rig.root.rotation.y,code.t*1000/m.BEAM,!code.on,rig.root);
      else rollerBeam.hide(i);
    }
    let beaming=false;
    if(a && body){
      const r=body.root;
      if(live && mp.drag)dragOoga(body,dragHand,salons.guards[a.guard].root.position,guardHeading,false);
      else if(live){
        // Frozen where it hovered until the guard beams in on it, then held upright facing the guard's way.
        poseUpright(body,mp);
      }else{
        if(launchFrom.event!==a.event){
          launchFrom.event=a.event;launchFrom.x=r.position.x;launchFrom.y=r.position.y-body.baseY;launchFrom.z=r.position.z;launchFrom.tilt=r.rotation.x;
        }
        // Out of the guard's hand into the arc over a fifth of the flight.
        const u=clamp((now-a.release)/((a.impact-a.release)*.2),0,1),k=now<a.impact?u*u*(3-2*u):1;
        mp.x+=(launchFrom.x-mp.x)*(1-k);mp.y+=(launchFrom.y-mp.y)*(1-k);mp.z+=(launchFrom.z-mp.z)*(1-k);
        mp.tilt+=(launchFrom.tilt-mp.tilt)*(1-k);
        r.quaternion=null;applyMotion(body,mp);
        // Arms flung over its head in the air and lying stunned, lowered once the stun is over, before it gets up.
        if(now>=a.release && now<a.end-m.UP){const k=1-mp.lower,P=body.parts;P.armR.quaternion=P.armL.quaternion=null;
          // flailing while it falls: arms windmilling out of step, legs kicking
          const f=now<a.land?1:0,w=now/1000;
          P.armR.rotation.x=-2.7*k+f*1.1*Math.sin(w*13);P.armL.rotation.x=-2.9*k+f*1.1*Math.sin(w*13+2.1);
          P.armR.rotation.z=f*.6*Math.sin(w*9+1);P.armL.rotation.z=-f*.6*Math.sin(w*9+2.4);
          P.legL.rotation.x=.4*k+f*.8*Math.sin(w*11);P.legR.rotation.x=-.4*k+f*.8*Math.sin(w*11+Math.PI);
          if(!f)P.armR.rotation.z=P.armL.rotation.z=0;}
        r.rotation.z=0;
      }
      if(glyphs && live && mp.carry){rollerBeam.show(2,r.position.x,r.position.y,r.position.z,r.rotation.y,mp.beam,mp.beamIn,r);beaming=true;}
    }
    if(s?.shaft)showShaftCatch(s.shaft,dt,now);
    if(!beaming && rollerBeam)rollerBeam.hide(2);
    if(a && now>=a.impact && shownImpact!==a.event){shownImpact=a.event;if(now-a.impact<700 && shardNodes.length)shatterRoof(a.paneY);}
  };
  // Both the High Rollers throw and the rug pull use the duel birds.
  // The close station shot needs the centre of the fallen head, not the neck.
  const drawCaught=(c,project)=>{
    const a=rollerState?.held,trip=journey?.dazed,now=a || trip?BL.net.serverNow():0;
    if(!trip && (!a || now<a.land || now>=a.end-BL.rollerMotion.UP-BL.rollerMotion.LOWER))return;
    const body=trip?avatar:heldBody(a.id);
    if(!body || !body.root.visible || !trip && body===avatar && pilot.view==="first-person")return;
    const h=body.parts.head.world;
    const at=trip?project(h[12]+.28*h[4],h[13]+.28*h[5]+.63,h[14]+.28*h[6]):project(h[12],h[13]+.45,h[14]);
    if(!at)return;
    c.save();BL.duel.birds(c,at.x,at.y,40,10,5,now/1000);c.restore();
  };
  const upperView = () => liftRide || roofLevel() || roofApproach();
  const onCrossing = () => { const Z = BL.pokerCrossing.ZONE; return crossing === Z.BRIDGE || crossing === Z.ISLAND; };
  const inTreasury=()=>salon<0 && avatar && avatar.root.position.y-avatar.baseY>=-.06 && BL.pokerTreasury.inside(avatar.root.position.x,avatar.root.position.z);
  const inVaultView=()=>salon<0 && camera.position.y<BL.pokerTreasury.bounds.ceiling &&
    (inTreasury() || BL.pokerTreasury.inside(camera.position.x,camera.position.z));
  const outdoors = () => inTreasury() || promenade || onCrossing() || !!avatar && (onTerrace(avatar.root.position.x, avatar.root.position.z) || salon<0 && westThreshold(avatar.root.position.x,avatar.root.position.z));
  const undergroundCeiling=(x,z,feet,actor)=>actor===avatar && galleryLifts?.moving?galleryLifts.deckY+5.9:
    salon<0 && feet>=-.07 && feet<BL.pokerTreasury.bounds.deck &&
    underVault(x,z)?treasury.glacier.ceilingAt(x,z,actor.bodyRadius):
    actor===avatar && salon<0 && feet<-.07?
    Math.min(BL.pokerBasement.headroomAt(x,z,feet,actor.bodyRadius,actor.bodyHeight,suiteVisit?.index),BL.pokerGalleryLifts.ceilingAt(x,z,feet)):Infinity;
  // Clear the form before posing a player at the cards, including a peer arriving with the last walking pose.
  const clearTablePower = cave => {
    if (!cave.powered && !cave.power) return;
    cave.powered = false;
    BL.characterPower.rest(cave);
  };
  // The ceiling over the body, including visitors on a different floor.
  const headCeiling=(x,z,feet)=>{
    if(salon===1)return currentSalon().y+currentSalon().h;
    if(feet<-.07)return BL.pokerBasement.ceilingAt(x,z,feet);
    if(BL.rollerMotion.withinVisit(x,feet,z))return BL.rollerMotion.height+BL.pokerSalons.ROOMS[2].h;
    if(underVault(x,z) && feet<BL.pokerTreasury.bounds.deck)return BL.pokerTreasury.bounds.ceiling;
    if(feet<BL.pokerVault.SPRING && x>=BL.pokerGlazing.WEST_X && x<=BL.pokerGlazing.SIDE_X && Math.abs(z)<=BL.pokerGlazing.END_Z)return BL.pokerVault.surfaceAt(x,renderer?.kind==="canvas2d");
    return onChapelRoof(x,z,feet)?Infinity:chapelCeiling(x,z,0);
  };
  const belowTerrace=()=>salon<0 && avatar && avatar.root.position.y-avatar.baseY<-.07;
  // The gaming floor, vault and roof deck share one orbit space, including the air
  // outside the hall. Cold Storage and the chapel have their own interior framing.
  const insideCameraRoom = p => salon === 1 || salon === 0 && !outdoors() && p.x < BL.pokerCrossing.FRONT_Z;
  const clampTarget = p => {
    if (belowTerrace()) return;
    else if (insideCameraRoom(p)) salonClamp(p,currentSalon(),.6);
    else p.y=Math.max(.5,p.y);
  };
  // On the island the camera keeps the ray from the Ooga's head (or the target, with no Ooga driven) to itself clear of
  // what stands solid there in 3D (`pokerLoungeExterior.solids`): the chapel to its eaves and roof, the buttress piers to
  // their tops, the parapet round the rim and the newels at its gap, and the island under its top, so the rock only where
  // the ray would pass under the ground inside the rim (a camera swung out over the parapet, over the void, looking down
  // at the roots or back at the chapel, is wanted). Each is `ISLE_CLEAR` wider (the low ones
  // `ISLE_LOW`, but never more than half the head's distance from it), and one the head stands in is passed by. A blocked camera comes in along its ray, as near the head
  // as it must; it never rises over the head or changes the visitor's pitch.
  const ISLE_CLEAR = .3, ISLE_LOW = .15, HEAD_UP = 1.2;
  // Canvas 2D sorts the bridge LITE_BIAS nearer than its centres (poker-crossing-models.js); the Ooga walking it sorts as
  // much nearer with it, or the slab under its feet paints over its legs. The renderer sorts each node by its own
  // depthBias, so every node under the walker carries it: the subtree is walked each frame (`biasWalker`, after the
  // crew's update), a node joining it is shifted, and one no longer under it
  // (dropped swag, a carried thing put down, the walker off the bridge) is shifted back. `deckBiased` holds the nodes so
  // shifted, each marked with the frame's `deckMark` while it stays under the walker.
  const deckBiased = [];
  let deckMark = 0, jazzBand = null, hallSide = null, hallHidden = false;
  const markDeck = (n, b) => {
    if (!n.deckBias) { n.depthBias = (n.depthBias || 0) - b; deckBiased.push(n); }
    n.deckBias = deckMark;
    const c = n.children;
    for (let i = 0; i < c.length; i++) markDeck(c[i], b);
  };
  const biasWalker = (off = false) => {
    const want = !off && renderer.kind === "canvas2d" && crossing === BL.pokerCrossing.ZONE.BRIDGE && pilot.player ? pilot.player.root : null;
    if (!want && !deckBiased.length) return;
    const b = BL.pokerCrossingModels.LITE_BIAS;
    deckMark = deckMark % 1e9 + 1;
    if (want) markDeck(want, b);
    for (let i = deckBiased.length - 1; i >= 0; i--) {
      const n = deckBiased[i];
      if (n.deckBias === deckMark) continue;
      n.depthBias += b; n.deckBias = 0;
      deckBiased[i] = deckBiased[deckBiased.length - 1]; deckBiased.pop();
    }
  };
  const islandView = () => crossing === BL.pokerCrossing.ZONE.ISLAND && salon < 0;
  // One plane a·q <= c of a convex solid narrowing `clip`'s entry and exit along a segment.
  const clip = { t0: 0, t1: 1, inside: true };
  const clipPlane = (ax, ay, az, c, hx, hy, hz, dx, dy, dz) => {
    const num = c - (ax * hx + ay * hy + az * hz), den = ax * dx + ay * dy + az * dz;
    if (num < 0) clip.inside = false;
    if (Math.abs(den) < 1e-12) { if (num < 0) clip.t1 = -1; return; }
    const t = num / den;
    if (den > 0) { if (t < clip.t1) clip.t1 = t; } else if (t > clip.t0) clip.t0 = t;
  };
  // The island's outline grown by g on each half-size, at t along the segment held in `edgeRay`, as
  // |x/(a+g)|^n + |z/(b+g)|^n about its middle: 1 or under inside. Along a line its n-th root is a norm, so convex, and the
  // inside is one stretch of t: `edgeSpan` finds it in lo..hi (into `span`, t0 > t1 when there is none) by a ternary
  // search for the least value and a bisection each way from it.
  const edgeRay = { I: null, hx: 0, hz: 0, dx: 0, dz: 0 }, span = { t0: 1, t1: 0 }, band = { t0: 1, t1: 0 };
  const edgeSum = (t, g) => {
    const r = edgeRay, I = r.I;
    return Math.pow(Math.abs(r.hx + r.dx * t - I.cx) / (I.a + g), I.n) + Math.pow(Math.abs(r.hz + r.dz * t - I.cz) / (I.b + g), I.n);
  };
  const edgeSpan = (g, lo, hi) => {
    span.t0 = 1; span.t1 = 0;
    if (lo > hi) return span;
    let a = lo, b = hi;
    for (let i = 0; i < 40; i++) { const m1 = a + (b - a) / 3, m2 = b - (b - a) / 3; if (edgeSum(m1, g) < edgeSum(m2, g)) b = m2; else a = m1; }
    const m = (a + b) / 2;
    if (edgeSum(m, g) > 1) return span;
    let p = lo, q = m;
    if (edgeSum(lo, g) > 1) for (let i = 0; i < 30; i++) { const k = (p + q) / 2; if (edgeSum(k, g) > 1) p = k; else q = k; }
    else q = lo;
    span.t0 = q; p = m; q = hi;
    if (edgeSum(hi, g) > 1) for (let i = 0; i < 30; i++) { const k = (p + q) / 2; if (edgeSum(k, g) <= 1) p = k; else q = k; }
    else p = hi;
    span.t1 = p;
    return span;
  };
  // The stretch of t in 0..hi at which the segment's height lies between y0 and y1, into `band`.
  const yBand = (hy, dy, y0, y1, hi) => {
    if (Math.abs(dy) < 1e-9) { const on = hy > y0 && hy < y1; band.t0 = on ? 0 : 1; band.t1 = on ? hi : 0; return band; }
    let u = (y0 - hy) / dy, v = (y1 - hy) / dy;
    if (u > v) { const w = u; u = v; v = w; }
    band.t0 = Math.max(0, u); band.t1 = Math.min(hi, v);
    return band;
  };
  // The first t in p0..p1 (a stretch inside the parapet) that is out of its gap, or `hit` when none comes before it. The
  // gap is the column |x - gx| < gap - c on the north side; the parapet the head stands in (t 0) is passed by.
  const parapetFrom = (I, p0, p1, hit, c) => {
    if (p0 >= hit) return hit;
    const r = edgeRay, g = I.gap - c;
    let t = p0;
    if (g > 0) {
      let g0 = 1, g1 = 0;
      if (Math.abs(r.dx) < 1e-9) { if (Math.abs(r.hx - I.gx) < g) { g0 = -Infinity; g1 = Infinity; } }
      else { g0 = (I.gx - g - r.hx) / r.dx; g1 = (I.gx + g - r.hx) / r.dx; if (g0 > g1) { const w = g0; g0 = g1; g1 = w; } }
      if (t >= g0 && t < g1 && r.hz + r.dz * t > I.cz) t = g1;
    }
    return t > p1 || t <= 0 || t >= hit ? hit : t;
  };
  // The first t under `hit` at which the segment meets the island under its top or its parapet round the rim
  // (`pokerLoungeExterior.solids`'s `isle`), both low, so each `ISLE_LOW` wider; the gap and the void past the rim are clear.
  const isleEdge = (I, hx, hy, hz, dx, dy, dz, hit) => {
    const c = ISLE_LOW, r = edgeRay;
    r.I = I; r.hx = hx; r.hz = hz; r.dx = dx; r.dz = dz;
    yBand(hy, dy, I.bottom - c, I.top + c, hit);
    if (band.t0 <= band.t1) { edgeSpan(c, band.t0, band.t1); if (span.t0 <= span.t1 && span.t0 > 0 && span.t0 < hit) hit = span.t0; }
    yBand(hy, dy, I.foot - c, I.top + I.h + c, hit);
    if (band.t0 > band.t1) return hit;
    edgeSpan(c, band.t0, band.t1);
    const o0 = span.t0, o1 = span.t1;
    if (o0 > o1) return hit;
    // Inside the outer face grown by c and outside the inner face shrunk by it: before the inner face and after it.
    edgeSpan(-(I.t + c), o0, o1);
    const i0 = span.t0, i1 = span.t1;
    if (i0 > i1) return parapetFrom(I, o0, o1, hit, c);
    if (i0 > o0) hit = parapetFrom(I, o0, i0, hit, c);
    if (o1 > i1) hit = parapetFrom(I, i1, o1, hit, c);
    return hit;
  };
  // The first t in 0..1 at which the segment (hx, hy, hz) + t (dx, dy, dz) meets the island's solids; 1 when clear.
  const isleHit = (x, hy, z, vx, dy, vz) => {
    const hx=-z,hz=x,dx=-vz,dz=vx;
    const S = BL.pokerLoungeExterior.solids(BL.pokerSalons.ROOMS[0]), B = S.boxes, n = S.nave;
    let best = 1;
    for (let i = 0; i < B.length; i += 6) {
      // A box the head is inside is passed by; one it stands nearer than the clearance keeps half the head's distance,
      // so the ray still meets it and the camera rises rather than looking through it.
      const ox = Math.max(B[i] - hx, 0, hx - B[i + 3]), oy = Math.max(B[i + 1] - hy, 0, hy - B[i + 4]), oz = Math.max(B[i + 2] - hz, 0, hz - B[i + 5]);
      const out = Math.sqrt(ox * ox + oy * oy + oz * oz);
      if (out === 0) continue;
      const c = Math.min(B[i + 1] > n.y0 && B[i + 4] > 2 ? ISLE_CLEAR : ISLE_LOW, out / 2);
      const x0 = B[i] - c, y0 = B[i + 1] - c, z0 = B[i + 2] - c, x1 = B[i + 3] + c, y1 = B[i + 4] + c, z1 = B[i + 5] + c;
      let t0 = 0, t1 = best;
      if (Math.abs(dx) < 1e-9) { if (hx <= x0 || hx >= x1) continue; } else { let u = (x0 - hx) / dx, v = (x1 - hx) / dx; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
      if (Math.abs(dy) < 1e-9) { if (hy <= y0 || hy >= y1) continue; } else { let u = (y0 - hy) / dy, v = (y1 - hy) / dy; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
      if (Math.abs(dz) < 1e-9) { if (hz <= z0 || hz >= z1) continue; } else { let u = (z0 - hz) / dz, v = (z1 - hz) / dz; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; }
      if (t0 <= t1 && t0 < best) best = t0;
    }
    const e = isleEdge(S.isle, hx, hy, hz, dx, dy, dz, best);
    if (e < best) best = e;
    // The nave: walls and the two roof slopes, a convex prism clipped plane by plane (Cyrus-Beck), each plane moved out by
    // the clearance along its normal; as with a box, passed by with the head inside it and held to half the head's
    // distance from its nearest plane when nearer than the clearance.
    const half = (n.x1 - n.x0) / 2, k = (n.ridge - n.eave) / half, kl = Math.hypot(1, k);
    const away = Math.max(n.x0 - hx, hx - n.x1, n.z0 - hz, hz - n.z1, n.y0 - hy, (hy + k * (hx - n.cx) - n.ridge) / kl, (hy - k * (hx - n.cx) - n.ridge) / kl);
    if (away <= 0) return best;
    const cn = Math.min(ISLE_CLEAR, away / 2), kn = kl * cn;
    clip.t0 = 0; clip.t1 = best; clip.inside = true;
    clipPlane(-1, 0, 0, -(n.x0 - cn), hx, hy, hz, dx, dy, dz); clipPlane(1, 0, 0, n.x1 + cn, hx, hy, hz, dx, dy, dz);
    clipPlane(0, 0, -1, -(n.z0 - cn), hx, hy, hz, dx, dy, dz); clipPlane(0, 0, 1, n.z1 + cn, hx, hy, hz, dx, dy, dz);
    clipPlane(0, -1, 0, -n.y0, hx, hy, hz, dx, dy, dz);
    clipPlane(k, 1, 0, n.ridge + k * n.cx + kn, hx, hy, hz, dx, dy, dz); clipPlane(-k, 1, 0, n.ridge - k * n.cx + kn, hx, hy, hz, dx, dy, dz);
    if (clip.t0 <= clip.t1 && clip.t0 < best) best = clip.t0;
    return best;
  };
  const islandPull = (p, mix) => {
    const driven = !!(pilot && pilot.player && avatar), at = driven ? avatar.root.position : camera.target;
    const hx = at.x, hy = at.y + (driven ? HEAD_UP : 0), hz = at.z, dx = p.x - hx, dy = p.y - hy, dz = p.z - hz;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return false;
    const t = isleHit(hx, hy, hz, dx, dy, dz);
    if (t >= 1) return false;
    // The eye comes in along the line to the head, short of what stands in the way; it never rises over the head or
    // changes the visitor's pitch, which threw the view up over the chapel's roof.
    const s = Math.max(0, t); p.x = hx + dx * s; p.y = hy + dy * s; p.z = hz + dz * s;
    return true;
  };
  // Just out of the chapel with the view still behind the Ooga in the nave, seen through the open doors: the nave's own
  // walls hold the view, as they did a step before inside, and not the chapel as a solid from outside, which would throw
  // the view up over its roof the moment the Ooga crossed the threshold.
  const throughChapelDoor = p => {
    if (salon >= 0 || doorOpen < .5 || !avatar || pilot?.player !== avatar) return false;
    const C = BL.pokerCrossing, D = BL.pokerLoungeDoor, a = avatar.root.position, floor = BL.pokerSalons.ROOMS[0].y;
    if (p.x >= C.FRONT_Z || a.x < C.FRONT_Z) return false;
    const hy = a.y + HEAD_UP, t = (C.FRONT_Z - a.x) / (p.x - a.x);
    const across = -(a.z + (p.z - a.z) * t) - C.X, up = hy + (p.y - hy) * t - floor;
    return Math.abs(across) < D.half - .15 && up < D.crown(across) - .15;
  };
  const clampCamera = (p, mix) => {
    const x = p.x, y = p.y, z = p.z;
    if(inTreasury() && (z< -38.5 || avatar.hop>.18)){
      const a=avatar.root.position,dx=x-a.x,dz=z-a.z,eye=a.y-avatar.baseY+(avatar.visualHeight ?? avatar.bodyHeight)*.85;
      const ice=treasury.glacier;
      p.y=clamp(y,.35,Math.max(.35,ice.ceilingAt(x,z,.13)-.15));
      const dy=p.y-eye;
      if(!BL.pokerTreasury.clear(a.x,a.z,x,z,.13) || !ice.clear(a.x,eye,a.z,x,p.y,z,.13,.12)){
        let lo=0,hi=1;
        for(let k=0;k<7;k++){
          const m=(lo+hi)/2;
          const u=a.x+m*dx,v=a.z+m*dz;
          if(BL.pokerTreasury.clear(a.x,a.z,u,v,.13) && ice.clear(a.x,eye,a.z,u,eye+m*dy,v,.13,.12))lo=m;else hi=m;
        }
        p.x=a.x+lo*dx;p.y=eye+lo*dy;p.z=a.z+lo*dz;
      }
    }else if (belowTerrace()){
      BL.pokerBasement.galleryView(p,avatar.root.position.y-avatar.baseY);
    }
    else if (insideCameraRoom(p)) salonClamp(p,currentSalon(),.24);
    else if (throughChapelDoor(p)) salonClamp(p,BL.pokerSalons.ROOMS[0],.24);
    else {
      p.y=Math.max(.35,y);
      if (islandView()) islandPull(p,mix);
      // Looking towards the portrait stage from the aisle, ease the
      // trailing eye over the upholstered seats behind the visitor.
      else if(salon<0 && pilot?.player===avatar && avatar && pilot.view!=="first-person"){
        const a=avatar.root.position,b=BL.pokerClub.booth;
        if(a.z>11.5 && a.z<b.z && p.z<13 && Math.abs(a.x-b.x)<4){
          const blend=clamp((a.z-11.5)/1.5,0,1)*clamp((13-p.z)/1.5,0,1)*
            clamp(4-Math.abs(a.x-b.x),0,1)*clamp(b.z-a.z,0,1);
          p.y+=Math.max(0,3.5-p.y)*blend;
        }
      }
    }
    return p.x !== x || p.y !== y || p.z !== z;
  };
  // Along the promenade the orbit can start on the far side of the mirror's
  // marble back or inside the ice. Slide the eye up the outside, keeping the
  // pilot's requested orbit intact for the turn away from the wall.
  const promenadeView = () => {
    const a=avatar.root.position, G=BL.pokerGlazing, L=BL.pokerGalleryLifts, B=BL.pokerTreasury.bounds;
    const feet=a.y-avatar.baseY;
    // Leave flights beyond the walkway and the galleries' through-ice views alone.
    if(feet<0 || feet>=B.deck || Math.abs(a.z)>G.TERRACE.endOut || pilot.view!=="orbit" || pilot.looking || pilot.closeMix)return;
    const p=camera.position,t=camera.target,x=p.x,z=p.z;
    let weight,eyeX=x,eyeZ=z;
    if(a.z>G.END_Z){
      const M=BL.bifrostModels, arch=M.WINDOW.halfW+M.FRAME.band+M.FRAME.course;
      weight=clamp((arch+pilot.orbit.dist+1-Math.abs(a.x))*.5,0,1);
      eyeZ=clamp(z,G.SILL.endOuter,G.RAIL.z-.2);
    }else if(a.z<B.z1+2 && (a.x>B.x1 || a.x<B.x0)){
      // Both ice returns have a lantern at the corner. Hold the eye
      // inside that corner until the player walks on towards the lifts.
      const east=a.x>0,wing=BL.pokerFloor.WEST_EXTENSION,side=east?a.x:-a.x-wing;
      weight=clamp((B.z1+2-a.z)*.5,0,1)*clamp((L.edge-side)*.5,0,1);
      const inner=Math.min(G.SILL.outer,side),outer=Math.max(G.RAIL.x,side);
      eyeX=east?clamp(x,inner,outer):-clamp(-x-wing,inner,outer)-wing;
      eyeZ=Math.max(z,Math.min(a.z,L.rear));
    }else return;
    if(!weight || eyeX===x && eyeZ===z)return;
    weight*=Math.min(1,(B.deck-feet)*.5);
    p.x=x+(eyeX-x)*weight;p.z=z+(eyeZ-z)*weight;
    // Keep the orbit radius even at minimum zoom. Look slightly ahead
    // when the eye is above the player so a turn keeps its heading.
    const lost=(x-t.x)**2+(z-t.z)**2-(p.x-t.x)**2-(p.z-t.z)**2;
    if(lost>0)p.y=t.y+Math.sqrt((p.y-t.y)**2+lost);
    t.x+=(p.x-x)*.08;t.z+=(p.z-z)*.08;
  };
  const constrainOrbit = () => {
    const p = camera.position, x = p.x, y = p.y, z = p.z;
    if (!clampCamera(p) || islandView()) return;
    // Orbit/overhead views supply their own look direction; retain it when stopping at a wall.
    camera.target.x += p.x - x; camera.target.y += p.y - y; camera.target.z += p.z - z;
  };
  const exitHint = () => hud.toast("Walk through the entrance mirror to return to ₿IFRÖST.");
  const activeTable = () => session.tables[selected];
  const leaveFloor = () => { if (leaving) return; if (session.live && seatTable >= 0 && !holding()) { panel.notice("Stand between hands before leaving. You can walk the floor while connected."); return; } if (go("bifrost", null, true)) { leaving = true; departing = "floor"; } };
  // ---- Seated in 3D (#959 parts 9 and 14) -----------------------------------------------------------------------
  // Sitting down plays from the Ooga's own view in the chair: first person (`seatYaw` and `seatPitch` the look from
  // the chair, `peekK` how far its hands have lifted its cards), or the 2D panel opened
  // from the 3D HUD (poker-seated.js), whichever the visitor last chose. A peek bends the near half of the pair up, the
  // faces under it shown on this page alone, and goes to the room as one bit of the pose (`PEEK_BIT` of the visual
  // flags), so other pages draw the reach and the bend with nothing printed under it.
  // Only tables near the view (`nearTable`) pose their tells, lift their cards and show their turn marker; a table
  // further off keeps the figures, cards and chips of its last snapshot, still, while its tells' state runs on.
  const PEEK_BIT = 64, NEAR_IN = 13, NEAR_OUT = 16;
  // The one-handed chip shuffle (poker-chip-shuffle.js), made in `enter`: the visitor's own wish (`shuffleMine`), set by
  // a right-click on the view or the emote row's chip button, whenever they like while seated (players shuffle all the
  // time, on their turn too), paused by a peek and let go on standing up; it goes to the room as its pose's BIT, as a peek does.
  let shuffle = null, shuffleMine = false, shuffleOn = false, shuffleClock = 0, shuffleAsked = -Infinity;
  // Who sat at each chair as the shuffles last saw it (the visitor's Ooga or a remote's record), made in `enter`: a
  // chair that changes hands drops its shuffle at once, so a new sitter never inherits the last one's chips.
  let shuffleBy = null;
  // Ten chips are what a shuffle takes. A stack left with fewer ends it; a peek keeps one from starting and pauses one
  // under way (its chips stay where they are, `pause`); an all in only holds it until the hand
  // is over and the chips are back.
  const tooShort = k => chips.tables[(k / 9) | 0].chipsOf(k % 9) < BL.pokerChips.LEND;
  const waiting = k => {
    const s = snapshots[(k / 9) | 0], p = s && s.seats[k % 9];
    return chips.tables[(k / 9) | 0].stagePending || !!p && p.inHand && !p.folded && p.stack === 0 && !s.result;
  };
  const shuffleOver = () => !seated || heroChair < 0 || pendingStand || tooShort(heroChair) && !waiting(heroChair);
  const shuffleBlocked = () => peekK > 0 || shuffleOver();
  // A press starts one at most once every HOLD seconds, so neither a held key nor a spammed button floods the room.
  const toggleShuffle = () => {
    if (!shuffle || !shuffleMine && (shuffleClock - shuffleAsked < BL.pokerChipShuffle.HOLD || shuffleBlocked())) return false;
    shuffleAsked = shuffleClock; shuffleMine = !shuffleMine;
    return true;
  };
  // In the seated 3D view at a live table, a tap on another chair (its head height within CHAIR_TAP px of the tap, a drag
  // or a hold not counted) opens its seat menu, to change seats (poker-hud.js `seatMenu`).
  const CHAIR_TAP = 70, TAP_MOVE = 8, TAP_MS = 450, CHAIR_HEAD = 1.25;
  // A pending claim already has a 3D view, but no confirmed chair to move from.
  const canTapChair = () => claim < 0 && atOwnTable() && in3d() && session.live?.serverDeals;
  let tapX = 0, tapY = 0, tapAt = -1, tapChair = -1, tapPointer = -1;
  const cancelChairTap = () => { tapAt = -1; };
  const onChairDown = e => {
    tapAt = e.button === 0 && e.isPrimary && canTapChair() ? performance.now() : -1;
    tapChair = heroChair; tapPointer = e.pointerId; tapX = e.clientX; tapY = e.clientY;
  };
  const onChairUp = e => {
    const start = tapAt;
    cancelChairTap();
    if (start < 0 || e.pointerId !== tapPointer || performance.now() - start > TAP_MS || Math.hypot(e.clientX - tapX, e.clientY - tapY) > TAP_MOVE
        || tapChair !== heroChair || !canTapChair()) return;
    const box = roomCanvas.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top, models = BL.pokerModels, T = pokerPlaces[seatTable];
    let best = -1, bestD = CHAIR_TAP;
    for (let j = 0; j < 9; j++) {
      if (j === heroChair % 9) continue;
      const at = renderer.project(T.x + models.SEATS[j].x, (T.y || 0) + CHAIR_HEAD, T.z + models.SEATS[j].z, SCR_A);
      const d = at ? Math.hypot(at.x - x, at.y - y) : Infinity;
      if (d < bestD) { bestD = d; best = j; }
    }
    if (best >= 0) panel.seatMenu(best);
  };
  const onShufflePress = e => {
    if (e.button !== 2 || e.buttons & ~2 || e.pointerType !== "mouse" && e.pointerType !== "pen" || !seated || !seatedUi.shown) return;
    e.preventDefault(); toggleShuffle();
  };
  // Every chair's shuffle this frame: the visitor's own wish at their chair, a remote player's pose bit at the chair
  // they hold (but not over a peek), nothing elsewhere.
  const stepShuffle = dt => {
    shuffleClock += dt;
    if (shuffleMine && shuffleOver()) shuffleMine = false;
    // Shift held shuffles too.
    shuffleOn = shuffleMine || seatedUi.shown && seatedUi.shiftHeld && !(shuffleOn ? shuffleOver() : shuffleBlocked());
    for (let k = 0; k < CHAIRS; k++) {
      const mine = seated && k === heroChair, rec = mine ? null : owner[k];
      const by = mine ? avatar : rec, on = (mine ? shuffleOn : !!(rec && rec.visual && rec.visual[3] & BL.pokerChipShuffle.BIT)) && !tooShort(k);
      if (by !== shuffleBy[k]) {
        const old = shuffleBy[k], cave = old === avatar ? avatar : old ? remotes.body(old.id) : null;
        if (cave) shuffle.yield(cave, k);
        shuffle.drop(k); shuffleBy[k] = by;
      }
      shuffle.want(k, on, shuffleClock);
      shuffle.pause(k, mine ? peekK > 0 : !!(rec && rec.visual && rec.visual[3] & PEEK_BIT));
    }
    seatedUi.setShuffle(shuffleOn, shuffleOn || !shuffleBlocked());
    shuffleView.full = !calm; shuffleView.heroChair = seated ? heroChair : -1;
    shuffle.update(dt, shuffleView);
  };
  // Where the shuffles are drawn and heard: drawn at the near tables at every quality (Canvas 2D with its lite chips),
  // not under reduced motion; heard at the table the visitor sits at or looks at (the table sounds'), softer with distance
  // from the eye and panned to its side.
  const shuffleView = {
    full: false, heroChair: -1,
    drawn: i => !!nearTable[i],
    listen: (i, k) => {
      if (i !== soundTable || !chips.tables[i].holder.visible) return 0;
      const T = pokerPlaces[i], j = k * 3, dx = T.x + shuffle.spot[j] - camera.position.x, dz = T.z + shuffle.spot[j + 1] - camera.position.z;
      return 1 / (1 + (dx * dx + dz * dz) / 4);
    },
    panOf: k => {
      const T = pokerPlaces[(k / 9) | 0], j = k * 3;
      const fx = camera.target.x - camera.position.x, fz = camera.target.z - camera.position.z, fl = Math.hypot(fx, fz) || 1;
      const dx = T.x + shuffle.spot[j] - camera.position.x, dz = T.z + shuffle.spot[j + 1] - camera.position.z, dl = Math.hypot(dx, dz) || 1;
      return BL.math.clamp((dx * -fz + dz * fx) / (fl * dl), -0.8, 0.8);
    }
  };
  let seatedUi = null, seatView = "first", lastThree = "first", seatYaw = 0, seatPitch = -0.32, peekK = 0, peekPosed = false;
  const heroBend = new Float32Array(2);
  // Each chair's two cards' last bends (`liftCards`), so they can be bent again after the dealer has put a pair back.
  let liftE = null;
  let nearTable = null, lifted = null, flatGeo = null, bentGeo = null, remotePeek = null, remoteHead = null, remotePosed = null, markers = null, markerGeo = null, backGeo = null;
  // The gold line's timer: a disc lying on the felt that wears the HUD's painted timer (poker-seated.js `paintTimer`),
  // drawn as any other thing on the table, so whatever stands in front of it (chips, a bent card, a hand) covers it.
  let lineTimer = null;
  const timerNode = canvas => {
    const r = BL.pokerSeated.TIMER_SIZE / 2;
    const geometry = { verts: [-r, -r, 0, r, -r, 0, r, r, 0, -r, r, 0], faces: [{ i: [0, 1, 2, 3], color: [255, 255, 255], emissive: 1 }], lines: [], castShadow: false };
    geometry.imageSurface = { canvas, version: 0, rect: [-r, -r, 2 * r, 2 * r], cutout: true, soft: true, blend: "alpha", bright: 0 };
    // (on Canvas 2D, which sorts by depth, a little nearer than the gold line's long faces it lies on)
    const node = S.createNode({ geometry, sightHidden: true, depthBias: -0.3 }); node.visible = false; node.rotation.x = -Math.PI / 2;
    return node;
  };
  const smooth = u => u * u * (3 - 2 * u);
  const SCR_A = { x: 0, y: 0, depth: 0 }, CARDS_QUAD = new Float32Array(8);
  // The seated HUD shows the room around it (1st Person), not the 2D table.
  const in3d = () => !!seatedUi && seatedUi.shown && seatView !== "2d";
  const atOwnTable = () => seated && (seatTable === selected || claim >= 0 && (claim / 9 | 0) === selected) && !pendingStand;
  // The turn marker over the acting head, one geometry a clock colour (poker-seated.js `CLOCK_COLOURS`), so it reads as
  // the clocks do: the visitor's own turn green to yellow to red, another seat's violet, the time bank blue.
  // A cut gem of clear coloured glass, point down: an eight-sided pavilion to a girdle, a crown up to its table, each
  // facet flat so it catches the light as it turns, every other facet paler so the turn reads. Drawn
  // as the room's glazing is (`glassOpacity`): see-through face on, brightening toward its edges and glinting in the
  // light, with a little glow of the clock's colour.
  const markGeometry = (stage = "other") => {
    const cache = markerGeo || (markerGeo = {});
    if (cache[stage]) return cache[stage];
    const geo = BL.models.lathe({ segments: 8, color: BL.pokerSeated.CLOCK_COLOURS[stage], emissive: 1, profile: [[0, 0], [0.1, 0.13], [0.1, 0.145], [0.058, 0.2], [0, 0.2]] });
    geo.faces.forEach((f, i) => { const w = i % 2 ? 0.08 : 0.38; f.color = f.color.map(v => Math.round(v + (255 - v) * w)); });
    return cache[stage] = Object.assign(geo, { glassOpacity: 0.55, glassGrazing: 1, castShadow: false });
  };
  // The top of a seated figure's head as last drawn, hair, hat and anything worn on it included: the highest corner of
  // every visible mesh under its head, in the world. -Infinity with none.
  const headTop = node => {
    if (!node.visible) return -Infinity;
    let top = -Infinity;
    if (node.geometry) {
      const b = S.boundsOf(node.geometry), m = node.world;
      for (let c = 0; c < 8; c++) top = Math.max(top, m[1] * (c & 1 ? b.max[0] : b.min[0]) + m[5] * (c & 2 ? b.max[1] : b.min[1]) + m[9] * (c & 4 ? b.max[2] : b.min[2]) + m[13]);
    }
    for (const child of node.children) top = Math.max(top, headTop(child));
    return top;
  };
  const MARK_GAP = 0.07;
  // The turn's seconds left on the snapshot's `clock`, in its time base (`clockNow`: the table's practice clock, `session.clocks[i]`,
  // which the rules are ticked with, or a hosted table's server clock); an external live table's snapshot carries none,
  // so it shows no countdown. Past `actEnd` the seconds are the time bank's (`clockBank`); `clockShare` is what is left
  // of the action clock (`span` its length, the table's own on a hosted one), or of the bank once in it.
  let clockBank = false, clockShare = 1;
  const clockNow = (i = selected) => session.live && !localTable(i) ? session.live.serverDeals ? session.live.now() : 0 : session.clocks[i];
  // Whether table i is played on this page (`session.clock`, the practice loop): every table in practice, and at the
  // live tables each one nobody sits at, whose NPCs the server leaves to the page (poker-live.js `local`).
  const localTable = i => i === suiteIndex ? false : !session.live || !!session.live.local && session.live.local(i);
  // Whether table i's dealer is dealing a street's cards with a player already on turn (the flop, turn or river; not the
  // hole cards, nor an all in's runout, which nobody acts in).
  const boardDeal = i => { const s = snapshots[i]; return !!s && s.phase !== "preflop" && s.turn >= 0 && !s.result; };
  const clockSeconds = s => {
    const c = s.clock; clockBank = false; clockShare = 1;
    if (!c || c.seat !== s.turn || session.live && !session.live.serverDeals && !localTable(selected)) return -1;
    const now = clockNow();
    if (now < c.actEnd) { clockShare = Math.min(1, (c.actEnd - now) / (c.span || BL.pokerRules.ACT_TIME)); return Math.ceil(c.actEnd - now); }
    clockBank = true;
    clockShare = c.bankEnd > c.actEnd ? Math.max(0, c.bankEnd - now) / (c.bankEnd - c.actEnd) : 0;
    return c.bankEnd > now ? Math.ceil(c.bankEnd - now) : 0;
  };
  // Table i's seat j's two cards as drawn: flat as the dealer lays and turns them (`e` 0; poker-deal.js), or, for a
  // peek, face down with their near half bent up by `e` (poker-cards.js `bent`, in BENDS steps). Only the visitor's own
  // carry their faces, under the bent half, where only the visitor sees them (`pokerSeated.faceCards`); anyone else's
  // are paper there. A bent card keeps what the dealer had drawn there (`flatGeo`, taken again if the dealer redraws
  // it meanwhile) and gives it back when it lies flat; the upper card (the first) slides clear of the lower one's bend.
  // Each card bends by its own share (`e1` the second's, else as the first): a card that lands during a peek eases up
  // into it (`heroBend`) while the other stays where it is.
  const liftCards = (i, j, e, e1 = e) => {
    const k = i * 9 + j, C = BL.pokerCards, group = gameTables[i].backs[j], s0 = Math.round(e * C.BENDS), s1 = Math.round(e1 * C.BENDS);
    liftE[k * 2] = e; liftE[k * 2 + 1] = e1;
    if (!s0 && !s1) {
      if (!lifted[k]) return;
      lifted[k] = 0;
      for (let c = 0; c < 2; c++) { const n = group.children[c], at = k * 2 + c; if (n.geometry === bentGeo[at]) n.geometry = flatGeo[at]; n.position.z = 0; flatGeo[at] = bentGeo[at] = null; }
      return;
    }
    lifted[k] = Math.max(s0, s1) / C.BENDS;
    // The visitor's own pair, as they see it from the chair, takes the earlier tight curl (poker-cards.js `tight`);
    // every other peek, theirs too on anyone else's page, the smooth roll. The upper card (the first) slides clear of
    // the lower one's bend.
    const mine = seated && k === heroChair, s = snapshots[i], own = mine && s ? BL.pokerSeated.faceCards(s, j, j, true) : null;
    const slide = s1 ? C.STACK * BL.pokerModels.CARD_K * Math.tan(C.bendAngle(s1, mine) / 2) : 0;
    for (let c = 0; c < 2; c++) {
      const n = group.children[c], at = k * 2 + c, step = c ? s1 : s0;
      if (!step) { if (n.geometry === bentGeo[at]) n.geometry = flatGeo[at]; flatGeo[at] = bentGeo[at] = null; n.position.z = 0; continue; }
      if (n.geometry !== bentGeo[at]) flatGeo[at] = n.geometry;
      n.geometry = bentGeo[at] = C.bent(own ? own[c] : null, step, mine); n.position.z = c ? 0 : slide;
    }
  };
  // A peek's reach for the figure at table i's seat j: a fist either side of its pair where it bends, resting on the
  // felt just behind the bent half, so the hands hold the pair down and screen it from the table without covering the
  // faces from their own player. Found in the figure's own frame from where it sits: REACH_BACK toward it from the
  // pair's middle (less than 0 is toward the table's), the fists' middles REACH_UP of its height over the felt and
  // REACH_SIDE of it outside the pair's edges. A computer opponent's or stand-in's figure hangs under its table's own
  // node, its place the table's (`atTable`); the visitor's and a signed-in player's stand in the room.
  // Anyone else's peek is seen from round the table, so their fists come in over the pair's long edges at its bent
  // near half (`REACH_SIDE_HIDE`, `REACH_BACK_HIDE`) leaning in, to screen its sides; the visitor's own stay out (REACH_SIDE), upright, so they see their faces.
  const REACH_BACK = -0.03, REACH_UP = 0.075, REACH_SIDE = 0.12, REACH_SIDE_HIDE = -0.005, REACH_BACK_HIDE = 0.06;
  // Anyone else's cards bend up only this share of the visitor's own, enough to show a peek without baring the pair.
  const OTHERS_BEND = 0.35;
  // The visitor's own head as they look from the chair (`seatYaw`, `seatPitch`), bowed toward the pair while they peek;
  // over any tell or fidget (which keep their arms), so the head the room shares is theirs. +x bows it, +y turns it to the figure's left.
  const SEAT_BOW = 0.6;
  // The frame's time, for the pool's `posed` hook to ease the others' heads by.
  let headDt = 0;
  // Under debug, a chair held peeking at full (`__ooga.poker.peekAt(chair)`, -1 none), for looking at a peek from round the table.
  let debugPeek = -1;
  const seatHead = cave => {
    const p = cave.parts.head; if (!p) return;
    const lean = smooth(peekK), x = BL.math.clamp(-seatPitch, -0.5, 0.9), y = BL.math.clamp(-seatYaw, -1, 1);
    p.rotation.x = x + (SEAT_BOW - x) * lean; p.rotation.y = y * (1 - lean);
  };
  const PEEK_AHEAD = 0.2, PEEK_EYE = 0.52, PEEK_AIM = 0.19, PEEK_AT = 0.07;
  const reachPair = (cave, i, j, e, atTable = false, side = REACH_SIDE) => {
    const T = pokerPlaces[i], z = BL.pokerModels.ZONES.seats[j].cards, r = cave.root, h = cave.traits.height;
    const c = Math.cos(r.rotation.y), sn = Math.sin(r.rotation.y), k = r.scale.y || 1;
    const back = side === REACH_SIDE ? REACH_BACK : REACH_BACK_HIDE;
    const x = (atTable ? 0 : T.x) + z.x - Math.sin(z.yaw) * back - r.position.x, wz = (atTable ? 0 : T.z) + z.z - Math.cos(z.yaw) * back - r.position.z;
    BL.pokerTells.peek(cave, e, (x * c - wz * sn) / k, ((atTable ? 0 : T.y || 0) + BL.pokerModels.FELT_Y + Math.max(REACH_UP * h, shuffle ? shuffle.under(i * 9 + j) + 0.07 : 0) - r.position.y) / k, (x * sn + wz * c) / k, (z.hw + side * h) / k, side === REACH_SIDE ? 0 : 1);
  };
  // At a table its players deal, the fists of whoever deals on the deck and after each card (poker-deal.js `fists`), over
  // the rest of their pose, settled as the deck is set down. `dealtBy` is the figure last posed so.
  let dealtBy = null;
  const dealCards = (cave, k) => {
    if (((k / 9) | 0) !== suiteIndex) return;
    const deal = gameTables[suiteIndex].deal, F = deal.fists, e = deal.dealer === k % 9 ? F[6] : 0;
    if (!(e > 0)) { if (dealtBy === cave) { dealtBy = null; BL.pokerTells.settle(cave); } return; }
    const T = suitePlace, r = cave.root, c = Math.cos(r.rotation.y), sn = Math.sin(r.rotation.y), s = r.scale.y || 1;
    const lx = T.x + F[0] - r.position.x, lz = T.z + F[2] - r.position.z, rx = T.x + F[3] - r.position.x, rz = T.z + F[5] - r.position.z;
    shuffle.leaveFor(cave, k, true);
    BL.pokerTells.deal(cave, e, (lx * c - lz * sn) / s, (T.y + F[1] - r.position.y) / s, (lx * sn + lz * c) / s, (rx * c - rz * sn) / s, (T.y + F[4] - r.position.y) / s, (rx * sn + rz * c) / s);
    shuffle.leaveFor(cave, k, false);
    dealtBy = cave;
  };
  // A table leaving the view's reach: its figures sit plainly, its beads and props go, its tells' state runs on.
  const stillTable = i => {
    const view = gameTables[i];
    for (let j = 0; j < 9; j++) { const k = i * 9 + j; if (tells.posed[k]) { const f = figureAt(i, j); if (f) BL.pokerTells.settle(f); tells.posed[k] = 0; } view.setBeads(j, 0); }
    view.hideToss();
  };
  // Whether the visitor's table's dealer was still dealing when the HUD was last told (`refreshSeated`): the turn's
  // choices wait for the cards, and come the moment the deal is done.
  let seatDealing = false;
  const refreshSeated = () => {
    const shown = !!seatedUi && seatedUi.shown, s = presented(selected);
    const back3d = document.querySelector('.poker-table-tools [data-poker-action="seat-3d"]');
    if (back3d) back3d.hidden = !atOwnTable();
    if (!shown && watching && s) seatedUi.watch(s, selected, openChair(selected) >= 0);
    if (!shown || !s) return;
    const own = s.seats.findIndex(p => p?.id === HERO), me = s.seats[own];
    seatedUi.update(s, own, selected, { autoDeal: session.autoDeal[selected], live: !!session.live, labels: BL.pokerPrefs.state.names, held: !!session.paused || pendingStand,
      dealing: seatDealing = seatTable >= 0 && gameTables[seatTable].deal.dealing,
      pre: preAction && seatTable === selected ? preAction.kind : "", preAmount: preAction ? preAction.amount : 0,
      claim: claim < 0 || own >= 0 ? "" : !session.live?.connected ? "connect" : session.live.asked ? "wait" : "seat", looking: !!session.live?.looking && own >= 0,
      // The chips they may bring here, how many of those free, and the most this table seats with.
      purse: session.live?.serverDeals ? session.live.purse : -1, free: session.live?.free || 0, buying: !!session.live?.buying, stack: session.live?.setup?.stack || BL.pokerRules.BUY_IN,
      topTo: panel.topTo, autoTopUp: panel.autoTopUp, hostChooses: !!session.live?.host && !!session.live.setup?.awaiting,
      setup: session.live?.serverDeals && session.live.host && selected !== suiteIndex ? session.live.setup : null,
      room: selected === suiteIndex, hosted: !!session.live?.setup?.hosted,
      choosing: selected === suiteIndex && !!session.live?.setup && !session.live.host && (!session.live.setup.hosted || session.live.setup.awaiting), tourney: session.live?.setup?.tourney || null, buys: session.live?.buys !== false,
      refillNext: !session.live && seatTable >= 0 && !!session.refillNext[seatTable],
      sitWish: session.live?.serverDeals ? session.live.sitWish : 0, releaseAt: session.live?.serverDeals ? session.live.releaseAt : 0, now: session.live?.serverDeals ? session.live.now : null });
  };
  // Escape with nothing else to let go of asks first, as the table's own leave dialog does: Stay (focused) or Leave.
  // Stay, Escape or a press outside keeps the visitor here; the HUD's Leave and the arrival mirror stay direct, and
  // leaveFloor's refusal (seated at a live table) comes before any asking. Open, it holds the pilot and takes the keys;
  // closed, focus goes back where it was.
  const askLeave = () => {
    if (leaving || roomLeave.open || bolt >= 0 || htlcHud.shown) return;
    if (session.live && seatTable >= 0 && !holding()) { leaveFloor(); return; }
    roomFocus = document.activeElement;
    pilot.controls.reset(); pilot.setMenuOpen(true, false);
    roomLeave.showModal(); roomLeave.querySelector('[data-poker="room-stay"]').focus();
  };
  const onRoomLeave = e => {
    const b = e.target.closest("button");
    if (!b) return;
    roomLeave.close();
    if (b.dataset.poker === "room-confirm") exitHint();
  };
  const roomLeaveClosed = () => {
    pilot.setMenuOpen(false, false);
    const back = roomFocus?.isConnected && roomFocus !== document.body ? roomFocus : roomCanvas;
    roomFocus = null; back.focus({ preventScroll: true });
  };
  // Seated, both views share one HUD (poker-seated.js): the side panel, the timer and hand at the bottom left and the
  // emotes and betting at the bottom right; Table puts the 2D table in the middle (the panel, without its own buttons
  // and betting, `panel.setSeatedHud`) where 1st Person has the room.
  const setView = focused => {
    const own = focused && atOwnTable(), three = own && seatView !== "2d", was3d = in3d();
    pilot.controls.reset(); pilot.setActive(!focused);
    panel.setFocused(focused && !three); panel.setSeatedHud(own && !three);
    if (seatedUi) {
      if (three && !was3d) { seatYaw = 0; seatPitch = seatView === "first" ? -0.32 : 0; }
      seatedUi.show(own); if (own) seatedUi.setMode(seatView);
      refreshSeated();
    }
    tableVoice();
  };
  // Whose voices the visitor hears, every frame (so a zone change or a dropped link never leaves it behind): seated, their
  // table's at full; on their feet, the floor's and those of the players at the tables in reach (`HEAR_IN` of a table's
  // middle, kept until `HEAR_OUT`, the nearest HEAR_MAX), each played at its share by distance (`tableShare`, `fadeAt`).
  // A table connects before it is heard and a spectator hovering at a line does not churn connections. A table followed
  // (watched, railed or the panel's) stays connected from anywhere but is heard by the same distance as any other.
  const HEAR_IN = 14, HEAR_OUT = 16, HEAR_MAX = 3, FADE_FULL = 4.5, FADE_HALF = 3, FADE_GONE = 16;
  // One fade for a table's sounds and its players' voices (spatial, as a room's sound is): full within FADE_FULL of its
  // middle (its whole ring of chairs), half FADE_HALF past that, faint across the room and gone by FADE_GONE; from
  // another level (the hall under the high rollers' deck) nothing. `y` is the listener's feet over the hall's floor.
  const fadeAt = (t, x, y, z) => {
    if (!t || Math.abs(y - (t.y || 0)) > 1.5) return 0;
    const d = Math.hypot(t.x - x, t.z - z) - FADE_FULL;
    if (d <= 0) return 1;
    const u = d / (FADE_GONE - FADE_FULL);
    return u >= 1 ? 0 : Math.cos(u * Math.PI / 2) / (1 + (d / FADE_HALF) ** 2);
  };
  // Whether the visitor stands where the tables are heard: the hall's floor, or the high rollers' deck once admitted.
  const tablesInEar = () => suiteAt >= 0 && !leaving || !!avatar && BL.net.state.zone === "emberden" && !leaving && !liftRide && (roofLevel() || salon < 0 && !outdoors());
  // Table place `t` where the room is heard from (EAR), and its side of the view.
  const heardAt = t => tablesInEar() ? fadeAt(t, EAR.x, EAR.y || 0, EAR.z) : 0;
  // A table's sounds (its chips, cards and dealer) are for whoever stands on its rug (`kind`'s, poker-high-rollers.js's
  // RUGS; the hall's tables are heard as if theirs lay there too): RUG_LEVEL on it, since only those seated at the
  // table hear it full, then fading as a sound does with distance, half that RUG_HALF past its edge and gone RUG_GONE
  // past it, so the aisles between rugs hear them softly and the couches (the quartet's is 4.8 m past the nearest rug)
  // not at all. Its players' voices still carry by `fadeAt`.
  const RUG_LEVEL = .5, RUG_HALF = 1.2, RUG_GONE = 4;
  const onRugAt = (t, kind) => {
    const rug = BL.highRollers.RUGS[kind];
    if (!tablesInEar() || Math.abs((EAR.y || 0) - (t.y || 0)) > 1.5) return 0;
    const dx = EAR.x - t.x, dz = EAR.z - t.z, c = Math.cos(t.yaw || 0), s = Math.sin(t.yaw || 0);
    const u = (dx * c - dz * s) / rug.a, v = (dx * s + dz * c) / rug.b, r = Math.hypot(u, v);
    if (r <= 1) return RUG_LEVEL;
    // How far past the edge, in metres: the oval's excess over the steepness of its measure there.
    const past = (r - 1) * r / Math.hypot(u / rug.a, v / rug.b);
    return past >= RUG_GONE ? 0 : RUG_LEVEL * Math.cos(past / RUG_GONE * Math.PI / 2) / (1 + (past / RUG_HALF) ** 2);
  };
  const panTo = t => .78 * BL.math.clamp(((t.z-EAR.z)*EAR.fx - (t.x-EAR.x)*EAR.fz) / Math.max(3, Math.hypot(t.x-EAR.x, t.z-EAR.z)), -1, 1);
  const heardNear = [], nearDist = new Float64Array(22), nearPick = [];
  let followedTable = -1;
  // Hoisted, so the per-frame sorts allocate nothing: nearest first, then the list sent in ascending order.
  const byDistance = (a, b) => nearDist[a] - nearDist[b], ascending = (a, b) => a - b;
  let hallCount,pokerPlaces,blackjackPlaces;
  const onTrain=()=>journey?.aboard || journey?.moving;
  // The private room the visitor is in (`suiteAt`, poker-basement.js `suites`, -1 in none) has the last table of the list,
  // one live table that stands in whichever room that is: the visitor sees no other room's, so one serves all six.
  let suiteIndex=-1,suiteAt=-1,suitePlace=null;
  // Whether a chair there may be taken: a game is open, or this visitor may open one, and no tournament is under way.
  const suiteOpen=()=>{const l=session.live,s=l?.connected && l.table===suiteIndex?l.setup:null;return !!s && (s.hosted || l.mayHost) && !s.tourney?.started;};
  const onGamingFloor=i=>!onTrain() && (i===suiteIndex ? suiteAt>=0 : suiteAt>=0 ? false : i>=hallCount ? roofLevel() && rollerState?.admitted : salon<0 && !upperView());
  let gameTables;
  // Voice ids 0–14 belong to the original hall. Keep terrace tables in their own range.
  const pokerVoiceId = i => i < hallCount ? i : 16+i-hallCount;
  const blackjackVoiceId = i => i < BL.blackjackRules.TABLES ? hallCount+i : 20+i-BL.blackjackRules.TABLES;
  let voicePlaces, voiceTables;
  const tableShare = i => {
    if (!tablesInEar()) return 0;
    const p = avatar.root.position;
    return fadeAt(voicePlaces[i], p.x, p.y - avatar.baseY, p.z);
  };
  // Whether anyone's own Ooga plays live at table i, counted as voice counts them: the poker tables, then the blackjack ones.
  const peopleAt = id => (id < hallCount || id >= 16 && id < 20)
    ? !!session.live?.serverDeals && humanAt[voiceTables[id]] === 1 : !!blackjack?.people(voiceTables[id]);
  const tableVoice = () => {
    // (a private room is a voice room of its own, its table's players and whoever stands in it)
    if (suiteAt >= 0) { heardNear.length = 0; followedTable = -1; BL.net.setPokerVoice(null, null); BL.voice.overhearTable(false); if (seated) seatedUi.setListening(0); return; }
    const at = blackjack?.active ? blackjackVoiceId(blackjack.table) : pokerVoiceId(selected);
    if (seated || blackjack?.seat >= 0) {
      heardNear.length = 0; followedTable = -1; BL.net.setPokerVoice(at);
      BL.voice.overhearTable(peopleAt(at), false, null, -1, EAR); if (seated) seatedUi.setListening(session.live ? BL.net.state.tableListeners : 0);
      return;
    }
    const followed = watching || !!blackjack?.active, on = followed || panel.focused;
    followedTable = on ? at : -1;
    nearPick.length = 0;
    const high=roofLevel() && rollerState?.admitted;
    if (avatar && !leaving && !liftRide && (high || salon < 0 && !outdoors()) && Math.abs(avatar.root.position.y-avatar.baseY-(high ? BL.rollerMotion.height : 0)) < 1) {
      const p = avatar.root.position;
      for (let i = 0; i < voicePlaces.length; i++) {
        const t = voicePlaces[i];
        if (!t || !!t.y !== !!high) continue;
        const d = (t.x-p.x)**2 + (t.z-p.z)**2;
        nearDist[i] = d;
        if (i !== followedTable && d < (heardNear.includes(i) ? HEAR_OUT * HEAR_OUT : HEAR_IN * HEAR_IN)) nearPick.push(i);
      }
      nearPick.sort(byDistance);
    }
    if (followedTable >= 0) nearPick.unshift(followedTable);
    if (nearPick.length > HEAR_MAX) nearPick.length = HEAR_MAX;
    heardNear.length = 0;
    let people = false;
    for (let k = 0; k < nearPick.length; k++) { const i = nearPick[k]; heardNear.push(i); if (peopleAt(i)) people = true; }
    heardNear.sort(ascending);
    BL.net.setPokerVoice(null, heardNear.length > 1 ? heardNear : heardNear[0] ?? null);
    BL.voice.overhearTable(people, followed, tableShare, followedTable, EAR);
  };
  // The table played for real this frame (`playedTable`), or -1: the floor's tables cost little to play, but every
  // hand event a table syncs (its dealer, chips and figures) is a stall on a slow computer, so only one plays at a time.
  // The visitor's own table, or the one a seat is asked for, saved or a guest is walked to, or the one the panel shows,
  // else the one nearest the visitor's Ooga on the floor, kept until another is PLAY_SWITCH metres nearer. Out on the
  // terrace or the promenade, in a side room or looking at the building from outside, none plays. A table out of play
  // stands as it was, its hand out (`warmTableHand`) and its dealer looking round the players (`lookRound`), its clock
  // stopped, so it takes up where it stood when it comes back into play.
  const PLAY_SWITCH = 2;
  const forgetPlans = k => { if (k >= 0) { botFor[k] = -1; botPot[k] = -1; botPlan[k] = null; } };
  let played = -1, nearPlayed = -1, lastPlayed = -1;
  const playedTable = () => {
    if (suiteAt >= 0) return session.live ? suiteIndex : -1;
    if (seatTable >= 0) return seatTable;
    if (claim >= 0) return (claim / 9) | 0;
    if (quickWait >= 0) return quickWait;
    if (carry.phase !== IDLE && carry.table >= 0) return carry.table;
    if (panel.focused || watching) return selected;
    if (!avatar || salon >= 0 && !roofLevel() || liftRide || outdoors() && !roofLevel()) return nearPlayed = -1;
    const x = avatar.root.position.x, z = avatar.root.position.z, T = pokerPlaces;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < TABLE_N; i++) { if(!onGamingFloor(i))continue; const d = Math.hypot(T[i].x - x, T[i].z - z); if (d < bestD) { bestD = d; best = i; } }
    if (nearPlayed >= 0 && onGamingFloor(nearPlayed) && best !== nearPlayed && Math.hypot(T[nearPlayed].x - x, T[nearPlayed].z - z) < bestD + PLAY_SWITCH) best = nearPlayed;
    return nearPlayed = best;
  };
  // A practice table of computer opponents alone, between hands, given a hand part played (a few of its bots' moves made
  // at once), so a table out of play stands as a game under way rather than an idle one.
  const warmTableHand = i => {
    const t = session.tables[i];
    if (t.playing || t.snapshot().seats.some(p => p && !p.bot)) return;
    try {
      BL.pokerCarry.refillBots(t);
      t.start();
      for (let n = (Math.random() * 5) | 0; n > 0 && t.playing; n--) { const v = t.snapshot(), p = v.seats[v.turn]; if (!p || !p.bot) break; BL.pokerRules.botAction(t, p.id); }
      if (!t.playing) t.start();
    } catch { /* too few funded to deal: it stands empty-handed */ }
  };
  // Where a table out of play has its dealer look: round the players still in its hand, one every LOOK_ROUND seconds.
  const LOOK_ROUND = 3.2;
  let lookSeat = null, lookUntil = null;
  const lookRound = (i, now) => {
    const s = snapshots[i];
    if (!s || s.turn < 0) return s ? s.turn : -1;
    if (now < lookUntil[i] && lookSeat[i] >= 0 && s.seats[lookSeat[i]] && s.seats[lookSeat[i]].inHand) return lookSeat[i];
    lookUntil[i] = now + LOOK_ROUND * (0.7 + Math.random() * 0.6);
    for (let n = 1; n <= 9; n++) { const j = (Math.max(lookSeat[i], s.turn) + n) % 9, p = s.seats[j]; if (p && p.inHand && !p.folded) return lookSeat[i] = j; }
    return lookSeat[i] = s.turn;
  };
  // The visitor picks a view from the 3D HUD or the panel's Back to 3D: remembered for their next sit.
  // Whether table i, still waiting for its first hand, deals itself: a table nobody plays at, or the visitor's own, in
  // either view (both show the seated HUD, which has no Deal button before a first result).
  const dealsWaiting = i => !humanAt[i] || i === seatTable;
  // Whether table i is waiting for its next hand with players to deal to (the dealer may riffle up to three times,
  // poker-deal.js): between hands or before the first, two or more seated, not paused, and motion not reduced. A
  // practice table needs time for a whole extra riffle before it starts one, plus the cut and return (AWAIT_LEAD).
  const AWAIT_LEAD = 0.9;
  // Whether table i waits for its game with the visitor seated at it: no hand in play, and its rules still to choose or
  // fewer than two players with chips (a table of only the visitor, waiting for another person to sit down).
  const spreadAt = i => {
    const s = snapshots[i];
    if (i !== seatTable || pendingStand || !s || !(s.phase === "waiting" || s.result)) return false;
    // (a practice table refills its computer opponents before each deal, so a busted one still plays)
    let funded = 0; for (const p of s.seats) if (p && (p.stack > 0 || p.bot && localTable(i)) && p.state !== "sittingOut") funded++;
    return awaitingAt(i) || funded < 2;
  };
  const awaitsDeal = i => {
    const s = snapshots[i];
    if (calm || !s || !(s.result || s.phase === "waiting")) return false;
    if (!session.live) {
      const lead = AWAIT_LEAD + (gameTables[i].deal.idling ? 0 : BL.pokerDeal.SH_ROUND);
      if (session.paused || session.autoDeal[i] && nextHand[i] <= lead) return false;
    }
    let n = 0;
    for (let j = 0; j < s.seats.length; j++) if (s.seats[j]) n++;
    return n >= 2;
  };
  const setSeatView = mode => {
    if (!atOwnTable() || !BL.pokerSeated.VIEWS.includes(mode)) return;
    if (mode !== "2d") lastThree = mode;
    if (mode !== seatView && mode !== "2d" && seatView !== "2d") { seatYaw = 0; seatPitch = mode === "first" ? -0.32 : 0; }
    seatView = mode; BL.pokerSeated.saveView(mode); den.showSettings();
    setView(true);
  };
  // The view they sit down in, read by the Ember Den tab's settings, or chosen there: at once when seated, else for the next seat.
  const seatedView = mode => {
    if (mode && atOwnTable()) setSeatView(mode); else if (mode) BL.pokerSeated.saveView(mode);
    return BL.pokerSeated.savedView();
  };
  // Which way the visitor's seated Ooga faces: square to its chair, which stands square to the rail where it meets the
  // table, following the table's curve rather than turning to its middle, in every view, as every other seated figure sits.
  const seatFacing = () => BL.pokerModels.SEATS[heroChair % 9].yaw;
  // The view from the chair, after the pilot: first person at the Ooga's eyes, or third over its shoulder framing its
  // cards, the board and the dealer, kept inside the room.
  const poseSeat = () => {
    const p = avatar.root.position, facing = avatar.root.rotation.y, h = avatar.traits.height;
    camera.up = null; camera.orthoMix = 0;
    if (seatView === "first") {
      // A peek ducks the eye in over the rail toward the pair between the Ooga's hands, as a player leans in to look
      // under a bent card: PEEK_AHEAD of the hip and PEEK_EYE over the felt, the view turned to the bent half (PEEK_AT
      // toward the chair from the pair's middle, PEEK_AIM up it), where the faces are.
      // While claiming a bot's chair the view is already seated, but seatTable is still -1.
      const T = pokerPlaces[(heroChair / 9) | 0], z = BL.pokerModels.ZONES.seats[heroChair % 9].cards;
      const lean = smooth(peekK), ahead = 0.24 + (PEEK_AHEAD - 0.24) * lean, eye = (T.y || 0) + BL.pokerModels.tableEyeY(avatar);
      const sf = Math.sin(facing), cf = Math.cos(facing);
      camera.position.x = p.x + ahead * sf; camera.position.z = p.z + ahead * cf;
      camera.position.y = eye + (Math.min(eye, (T.y || 0) + BL.pokerModels.FELT_Y + PEEK_EYE) - eye) * lean;
      // Peeking, the view turns square onto the pair's middle, so the cards stand in the middle of the screen across.
      const px = T.x + z.x - Math.sin(z.yaw) * PEEK_AT - camera.position.x, pz = T.z + z.z - Math.cos(z.yaw) * PEEK_AT - camera.position.z;
      const down = Math.atan2((T.y || 0) + BL.pokerModels.FELT_Y + PEEK_AIM - camera.position.y, Math.hypot(px, pz));
      const look = facing - seatYaw, turn = Math.atan2(Math.sin(Math.atan2(px, pz) - look), Math.cos(Math.atan2(px, pz) - look));
      const aim = look + turn * lean, pitch = seatPitch + (down - seatPitch) * lean;
      camera.target.x = camera.position.x + Math.sin(aim); camera.target.z = camera.position.z + Math.cos(aim);
      camera.target.y = camera.position.y + Math.tan(pitch);
      camera.fov = Math.max(1.08, pilot.eyeFov());
    } else {
      const T = pokerPlaces[(heroChair / 9) | 0], yaw = facing + BL.math.clamp(seatYaw, -0.9, 0.9);
      camera.position.x = p.x - 1.25 * Math.sin(yaw) + 0.3 * Math.cos(yaw); camera.position.z = p.z - 1.25 * Math.cos(yaw) - 0.3 * Math.sin(yaw);
      camera.position.y = p.y + 1.1 * h + 0.2 + 0.5 * seatPitch;
      camera.target.x = T.x + (p.x - T.x) * 0.3; camera.target.z = T.z + (p.z - T.z) * 0.3;
      camera.target.y = (T.y || 0) + BL.pokerModels.FELT_Y + 0.05 + 0.5 * seatPitch;
      camera.fov = 0.96;
      constrainOrbit();
    }
  };
  // Each frame: the peek eased in and out, the near tables (with a margin so one at the edge does not flicker), their
  // cards bent by whoever peeks (the visitor, a remote player by their pose's flag, a chair's own look on its turn), the turn marker
  // over the acting head at the table the visitor sits at and plays, and the HUD's countdown and press area. Allocates nothing.
  const stepSeated = (dt, elapsed) => {
    if (seatedUi && seatTable >= 0 && gameTables[seatTable].deal.dealing !== seatDealing) refreshSeated();
    // There is a peek only while the visitor holds cards: dealt in, not folded, the hand not over, and a card landed in
    // front of them (the first may be looked at before the second comes). Without them the HUD offers none and one that
    // was held lets go.
    const mine = seated && heroChair >= 0 ? snapshots[seatTable] : null, me = mine ? mine.seats[heroChair % 9] : null, pair = me ? gameTables[seatTable].backs[heroChair % 9] : null;
    // (a card lying there for the draw for the button is no hole card: nothing to peek at yet)
    const drawCard = !!pair && gameTables[seatTable].deal.drawn(heroChair % 9);
    const holding = !!me && me.inHand && !me.folded && !mine.result && pair.visible && !drawCard && (pair.children[0].visible || pair.children[1].visible);
    // Which of the visitor's two cards lie in front of them now (bit k for card k), for the inset to show as they land.
    const landed = pair && pair.visible && !drawCard ? (pair.children[0].visible ? 1 : 0) | (pair.children[1].visible ? 2 : 0) : 0;
    const want = in3d() && seatedUi.peeking && holding ? 1 : 0;
    peekK = want ? Math.min(1, peekK + dt / 0.22) : Math.max(0, peekK - dt / 0.18);
    // The upstairs tables share the vault's x/z. Their turn markers
    // live outside the deck node, so retire them with the table view.
    const vault = inVaultView();
    let focusTable = atOwnTable() ? seatTable : panel.focused ? selected : -1, best = Infinity;
    for (let i = 0; i < TABLE_N; i++) {
      const T = pokerPlaces[i], d = Math.hypot(T.x - camera.position.x, T.z - camera.position.z);
      const near = !vault && (i === seatTable || panel.focused && i === selected || d < (nearTable[i] ? NEAR_OUT : NEAR_IN));
      if (!near && nearTable[i]) {
        // Leaving the view's reach: its figures settle and its cards lie flat, its marker goes.
        nearTable[i] = 0; if (tells) stillTable(i);
        for (let j = 0; j < 9; j++) liftCards(i, j, 0);
        markers[i].visible = false;
      }
      if (!near) continue;
      // The galleries project onto the same x/z as the tables upstairs.
      if (!nearTable[i] && (!belowTerrace() || suiteAt >= 0) && onGamingFloor(i)) BL.pokerCards.warm(true);
      nearTable[i] = 1;
      if (focusTable < 0 && d < best) { best = d; if (d < NEAR_IN) focusTable = -2 - i; }
      const s = snapshots[i];
      if (!s) continue;
      for (let j = 0; j < 9; j++) {
        const k = i * 9 + j, rec = owner[k], mine = seated && k === heroChair, p = s.seats[j];
        // Whoever peeks there: the visitor, a signed-in player by their pose's flag (eased here, as the visitor's own
        // is), else the chair's own look, which the tells never start at a chair someone drives.
        if (tells) tells.driven[k] = mine || rec ? 1 : 0;
        if (rec && !mine) remotePeek[k] = rec.visual && rec.visual[3] & PEEK_BIT ? Math.min(1, remotePeek[k] + dt / 0.22) : Math.max(0, remotePeek[k] - dt / 0.18);
        else remotePeek[k] = 0;
        const e = mine ? smooth(peekK) : rec ? smooth(remotePeek[k]) : k === debugPeek ? 1 : tells ? BL.pokerTells.peekLift(tells, k) : 0;
        const live = p && p.inHand && !p.folded && !s.result;
        if (mine) {
          // The visitor's own: each card follows the peek once it lies in front of them, one landing mid-peek rising into
          // it at the peek's own pace.
          const pair = gameTables[i].backs[j];
          for (let c = 0; c < 2; c++) heroBend[c] = live && pair.visible && pair.children[c].visible ? Math.min(e, heroBend[c] + dt / 0.22) : 0;
          liftCards(i, j, heroBend[0], heroBend[1]);
        } else liftCards(i, j, live ? e * OTHERS_BEND : 0);
      }
      // (only at the table the visitor sits at and plays: nowhere else, not even stood beside a held seat)
      const m = markers[i], turn = s.turn;
      m.visible = turn >= 0 && !s.result && seated && i === seatTable && !pendingStand;
      if (m.visible) {
        const T = pokerPlaces[i], seat = BL.pokerModels.SEATS[turn], f = figureAt(i, turn), h = f ? f.traits.height : 1;
        // Over the figure's own head (hair and hats too), else where a head of its height would be; coloured as the clock.
        const top = f && f.parts && f.parts.head ? headTop(f.parts.head) : -Infinity;
        m.position.x = T.x + seat.hipX; m.position.z = T.z + seat.hipZ;
        m.position.y = (top > -Infinity ? top + MARK_GAP : (T.y || 0) + BL.pokerModels.sitY(h) + 1.12 * h) + (calm ? 0 : 0.03 * Math.sin(elapsed * 1.8));
        const sec = clockSeconds(s), own = seated && i === seatTable && heroChair === i * 9 + turn;
        const g = markGeometry(BL.pokerSeated.clockStage(own, sec >= 0 && clockBank, clockShare));
        if (m.geometry !== g) m.geometry = g;
        // Turning slowly and bobbing lightly over the head (still, with reduced motion).
        m.rotation.y = calm ? 0 : elapsed * 0.9;
      }
    }
    if (focusTable < -1) focusTable = -2 - focusTable;
    // The countdown over the focused table's marker, and where the visitor's own cards are on screen.
    let seconds = -1, on = false, mx = 0, my = 0, mz = 0;
    if (focusTable >= 0 && !basement.exterior.visible && markers[focusTable].visible) { const m = markers[focusTable]; on = true; mx = m.position.x; my = m.position.y; mz = m.position.z; seconds = clockSeconds(snapshots[focusTable]);
      // While the dealer deals, no clock runs: the hole cards are counted down as a deal, and while the flop, turn or
      // river comes the first player's clock stands set up, full, until the cards are down (`boardDeal`).
      if (gameTables[focusTable].deal.stage === 2 || gameTables[focusTable].deal.dealing) { if (boardDeal(focusTable)) { const c = snapshots[focusTable].clock; seconds = Math.ceil(c && c.span || BL.pokerRules.ACT_TIME); clockBank = false; clockShare = 1; } else seconds = -1; } }
    // The pair's own footprint on the felt (`ZONES.seats[].cards`, both cards and nothing round them), projected corner
    // by corner, so a press peeks only on the cards themselves.
    let quad = null;
    if (in3d() && heroChair >= 0 && holding) {
      const T = pokerPlaces[seatTable], z = BL.pokerModels.ZONES.seats[heroChair % 9].cards, c = Math.cos(z.yaw), sn = Math.sin(z.yaw);
      quad = CARDS_QUAD;
      for (let k = 0; k < 4 && quad; k++) {
        const a = k === 0 || k === 3 ? -1 : 1, b = k < 2 ? -1 : 1;
        const at = renderer.project(T.x + z.x + c * a * z.hw + sn * b * z.hd, (T.y || 0) + BL.pokerModels.FELT_Y + BL.pokerModels.CARD_LIFT, T.z + z.z - sn * a * z.hw + c * b * z.hd, SCR_A);
        if (at) { quad[2 * k] = at.x; quad[2 * k + 1] = at.y; } else quad = null;
      }
    }
    seatedUi.frame(on, mx, my, mz, seconds, clockBank, quad, holding, landed, clockShare);
    if (watching && snapshots[selected]) { const d = gameTables[selected].deal, left = d.stage === 2 || d.dealing ? -1 : clockSeconds(snapshots[selected]); seatedUi.clock(left, clockBank, clockShare); }
    const tm = seatedUi.paintTimer();
    lineTimer.visible = tm.on;
    if (tm.on) { lineTimer.position.x = tm.x; lineTimer.position.y = tm.y; lineTimer.position.z = tm.z; lineTimer.rotation.y = tm.yaw; lineTimer.geometry.imageSurface.version = tm.version; }
    // Between hands the HUD's result card: up once the dealer shows the result, with the practice table's seconds to
    // its next deal where it deals itself, or its Deal next hand button where auto deal is off.
    if (seatedUi.shown && seatTable >= 0) {
      const s = snapshots[seatTable];
      // What the dealer is at, with its seconds: shuffling between hands (in the result card), dealing the hole cards (over
      // the visitor's own numbers).
      const dl = gameTables[seatTable].deal, stage = dl.stage, left = stage ? Math.ceil(dl.stageLeft()) : -1;
      // (and before a practice table's first hand, with Auto deal off and two players funded, its Deal button: nothing
      // else deals it, in either view)
      let funded = 0;
      if (s && !s.result && s.phase === "waiting") for (let j = 0; j < s.seats.length; j++) { const p = s.seats[j]; if (p && p.stack > 0 && p.state !== "sittingOut") funded++; }
      const firstDeal = funded >= 2 && !session.live && !session.autoDeal[seatTable] && !session.paused;
      // The draw for the button, said over the table while it runs: what it is as its cards go out, then who drew highest.
      let drawBits = -1, drawWin = -1;
      if (s && s.draw && dl.drawAhead) {
        drawBits = 0;
        for (let j = 0; j < 9; j++) if (dl.drawLanded(j)) drawBits |= 1 << j;
        if (dl.drawDealt) drawWin = s.dealer;
      }
      seatedUi.setDraw(drawBits, drawWin, s);
      panel.setDraw(drawBits, drawWin);
      const nextIn = nextDealIn(s), over = !!s && !!s.result && !dl.beforeResult;
      seatedUi.between(over || firstDeal, nextIn >= 0 ? Math.ceil(nextIn) : -1, dealWords(over), stage === 1 && left >= nextIn ? left : -1, !!session.live?.hurried);
      // With nobody's clock running and the dealer at rest, the next deal's countdown takes the clock's place (a practice
      // table that deals itself), so a timer always shows.
      // Between hands one countdown runs to the next deal (the auto deal's seconds or the shuffle's, whichever is longer),
      // saying Shuffling while the dealer does, so the bar never starts over as the shuffle begins or ends.
      if (dl.drawing) seatedUi.dealing(dl.drawLeft(), "Drawing", dt);
      else if (stage === 2 && !boardDeal(seatTable)) seatedUi.dealing(dl.stageLeft(), "Dealing", dt);
      else if (stage === 2) seatedUi.dealing(-1);
      else { const left = Math.max(nextIn, stage === 1 ? dl.stageLeft() : -1); seatedUi.dealing(left, stage === 1 ? "Shuffling" : "Next hand", dt, "between"); }
    }
    // The board cards the dealer has turned up on the table the visitor sits at or watches, for the HUD's 2D strip: a card only once it
    // lies there face up, never ahead of the deal.
    const railed = seatedUi.shown ? seatTable : watching ? selected : -1;
    if (railed >= 0) {
      const s = snapshots[railed], board = gameTables[railed].board, backs = gameTables[railed].backs;
      // And each seat's two cards as they lie in front of it (two bits a seat), for the rail beside the view.
      let down = 0;
      // (a seat's draw for the button is no hole card: it counts as neither landed nor turned up)
      const dl = gameTables[railed].deal;
      for (let j = 0; j < 9; j++) { const pair = backs[j]; if (pair.visible && !dl.drawn(j)) down |= ((pair.children[0].visible ? 1 : 0) | (pair.children[1].visible ? 2 : 0)) << 2 * j; }
      seatedUi.setLanded(down);
      // And each hand the dealer has turned face up at the showdown, as it turns it (the rail shows it then, not once the
      // dealer is done presenting the hand).
      for (let j = 0; j < 9; j++) { const drawn = dl.drawn(j); seatedUi.setFaced(j, drawn ? -1 : dl.faceAt(j, 0), drawn ? -1 : dl.faceAt(j, 1)); }
      for (let n = 0; n < 5; n++) {
        const c = s && board[n].visible ? s.board[n] : -1;
        seatedUi.setBoard(n, Number.isInteger(c) && c >= 0 && board[n].geometry === BL.pokerModels.card(c) ? c : -1);
      }
    }
  };
  // The seconds to the next hand at the visitor's table (-1 unknown or in a hand), and the words on its Deal button: a
  // practice table's own, or Deal now over the wait, with how many of the players have asked and how many it takes.
  const nextDealIn = s => {
    if (!s || !s.result && s.phase !== "waiting") return -1;
    const live = session.live;
    if (live) return live.nextAt ? Math.max(0, live.nextAt - live.now()) : -1;
    return session.autoDeal[seatTable] && !session.paused ? Math.max(0, nextHand[seatTable]) : -1;
  };
  let hurryKey = -1, hurryText = "";
  const dealWords = over => {
    const live = session.live;
    if (!live) return session.paused ? "" : session.autoDeal[seatTable] ? over ? "Deal now (D)" : "" : "Deal next hand (D)";
    const h = live.hurry;
    if (!over || !h || live.looking || live.departing || live.setup?.awaiting) return "";
    const key = h.votes * 32 + h.need;
    if (key !== hurryKey) { hurryKey = key; hurryText = h.need < 2 ? "Deal now (D)" : "Deal now (D) \u00b7 " + h.votes + " of " + h.need; }
    return hurryText;
  };
  const modeAction = name => !liftRide && !leaving && !panel.focused && (seatTable < 0 || pendingStand) && pilot.modeAction(name);
  // A signed-out visitor's chips are one total kept in this browser: what they hold at a practice table (stack and rack)
  // between hands and as they stand, brought whole to their next seat (racked, then up to the table's starting stack on the
  // felt). Free ones only ever bring it up to a buy-in. Signed-in players' are the server's (worker/src/games/poker-bank.js).
  const CHIPS_KEY = "ooga-poker-total", CHIPS_MAX = 1000000000;
  const savedChips = () => {
    if(liftTestChips!==null && soloLift())return liftTestChips;
    let n = session.chips;
    if (n === undefined) { try { n = Number(localStorage.getItem(CHIPS_KEY)); } catch { /* storage refused: the total lasts the page */ } }
    return Number.isSafeInteger(n) && n > 0 ? Math.min(n, CHIPS_MAX) : 0;
  };
  const setChips = n => {
    if(liftTestChips!==null && soloLift()){liftTestChips=Math.min(n,CHIPS_MAX);return;}
    session.chips = Math.min(n, CHIPS_MAX);
    try { localStorage.setItem(CHIPS_KEY, String(session.chips)); } catch { /* storage refused: the total lasts the page */ }
  };
  const keepChips = t => {
    const me = t.playing ? null : t.snapshot(HERO).seats.find(p => p?.id === HERO);
    // (a table carried on from a live one as its player signed out: those chips are their account's)
    if (!me || session.lent === t) return;
    setChips(me.stack + (me.rack || 0));
  };
  const topUp = (t, r) => {
    const me = t.snapshot(HERO).seats.find(p => p?.id === HERO), R = BL.pokerRules;
    t.topUp(HERO, Math.max(0, R.BUY_IN - me.stack - me.rack), r ? r.stack : R.BUY_IN);
    keepChips(t);
  };
  const cashOut = t => {
    const me = t.snapshot(HERO).seats.find(p => p?.id === HERO);
    if (t.playing) t.quit(HERO); else t.leave(HERO);
    if (session.lent === t) session.lent = null;
    else if (me) setChips(me.stack + (me.rack || 0));
    // The visitor gone, the table is its computer opponents' again, playing on as they stand.
    const i = session.tables.indexOf(t);
    if (i >= 0 && session.rules && session.rules[i]) { session.rules[i] = null; session.autoDeal[i] = true; session.bustStop[i] = 0; nextHand[i] = 5; panel.closeRules(); }
  };
  // Sitting down at a practice table, as at a hosted one: the computer opponents' hand is called off (every chip back
  // where it was), the visitor sits down and chooses the table's rules (the dialog a hosted table's host
  // gets), and nothing is dealt until they do (`setupPractice`), when every seat starts on the stack chosen.
  const hostPractice = (i, chair) => {
    const t = session.tables[i];
    if (t.playing) { try { t.abort(); } catch { while (t.playing) { const v = t.snapshot(), p = v.seats[v.turn]; BL.pokerRules.botAction(t, p.id); } } }
    if (chair >= 0 && BL.pokerCarry.isBot(t, chair)) { getUp(i, chair); BL.pokerCarry.freeSeat(t, chair); }
    const index = t.join(HERO, "You", false, chair, panel.chipStyle, 0, seatPlan(), savedChips());
    topUp(t, null);
    seatTable = selected = i; pendingStand = false; quickWait = -1;
    const R = BL.pokerRules, setup = t.snapshot(), blinds = setup.blinds, last = i>=hallCount?session.lastRoofRules:session.lastRules;
    // The bots may have finished while the dealer is still showing their hand. Take the felt at the end of
    // that sequence so the old showdown cannot keep the new host's bot controls locked during setup.
    gameTables[i].deal.sync(setup, null, true, 0);
    session.rules[i] = { blinds: last ? last.blinds : Math.max(0, (i>=hallCount?R.HIGH_BLINDS:R.BLINDS).findIndex(b => b[0] === blinds[0] && b[1] === blinds[1])), act: last ? last.act : R.ACT_TIME,
      bots: BL.pokerCarry.botCounter(setup.seats, false).count, stack: last ? last.stack : i>=hallCount?R.HIGH_STACKS[0]:R.BUY_IN, pace: last ? last.pace || 0 : 0, awaiting: true, chips: Math.max(savedChips(), R.BUY_IN) };
    session.autoDeal[i] = false; session.bustStop[i] = 0;
    sit(index); setView(true);
    panel.setPracticeRules(session.rules[i]); panel.openRules(session.rules[i], true, 1);
  };
  // The practice table's rules applied: the felt's limit and the action clock at once, the blinds and opponents between
  // hands (`dirty` until then); `level` (the first hand) puts every opponent on exactly the starting stack, every cut
  // before every top-up, and the visitor on as much of it as they have. Only rules entered are applied, so an opponent who sat down otherwise is never sent away for the count.
  const applyPractice = (i, level) => {
    const r = session.rules[i], t = session.tables[i], C = BL.pokerCarry;
    if (!r) return;
    t.setStack(r.stack); t.setActTime(r.act);
    if (t.playing) { r.dirty = true; return; }
    r.dirty = false;
    const b = (i>=hallCount?BL.pokerRules.HIGH_BLINDS:BL.pokerRules.BLINDS)[r.blinds]; t.setBlinds(b[0], b[1]);
    for (let n = C.botCounter(t.snapshot().seats, false).count; n > r.bots; n--) if (!C.removeBot(t, i)) break;
    const have = C.botCounter(t.snapshot().seats, false).count;
    if (have < r.bots) C.addBots(t, i, r.bots - have, r.stack);
    if (level) {
      // (a game starting on the host's rules: its first hand draws for the button)
      t.newGame();
      const seated = t.snapshot().seats.filter(x => x && x.bot);
      for (const x of seated) if (x.stack > r.stack) t.rebuy(x.id, r.stack);
      for (const x of seated) if (x.stack < r.stack) t.rebuy(x.id, r.stack);
      topUp(t, r);
    }
    for (const p of t.snapshot().seats) if (p && p.bot && p.stack === 0) t.refill(p.id, r.stack);
  };
  const setupPractice = (i, value) => {
    const r = session.rules[i], t = session.tables[i];
    if (!r || seatTable !== i) return;
    r.blinds = value.blinds; r.act = value.act; r.bots = value.bots; r.stack = value.stack; r.pace = value.pace || 0;
    session[i>=hallCount?"lastRoofRules":"lastRules"] = { blinds: r.blinds, act: r.act, stack: r.stack, pace: r.pace };
    const first = r.awaiting;
    r.awaiting = false; panel.closeRules();
    applyPractice(i, first);
    if (!first) return;
    // (dealing by itself unless this device last turned Auto deal off)
    { const auto = autoDealSaved(); session.autoDeal[i] = auto === null ? true : auto; }
    if (t.snapshot().seats.filter(p => p && p.stack > 0).length < 2) { panel.notice("Add a computer opponent to deal: Table rules, or the + under the table."); return; }
    t.start();
  };
  const placeInAisle = () => {
    if (!avatar) return;
    // A tell cut short by standing settles before the standing pose takes the arms back, and the chair forgets it.
    if (seated && heroChair >= 0 && tells) { BL.pokerTells.settle(avatar); resetChair(heroChair); }
    BL.pokerModels.standPose(avatar);
    // Up from a chair: right behind it, CHAIR_BACK out along the rail's normal there and facing the table, or the open
    // floor nearest that. Otherwise today's spot in the aisle beside the table (the fountain fills the middle).
    let p, yaw = Math.PI;
    if (seated && heroChair >= 0) {
      const i = (heroChair / 9) | 0, T = pokerPlaces[i], c = BL.pokerModels.SEATS[heroChair - i * 9];
      CLEAR.x=T.x+c.x+c.nx*CHAIR_BACK;CLEAR.z=T.z+c.z+c.nz*CHAIR_BACK;
      p=seatSpot(T,CLEAR.x,CLEAR.z,CLEAR); yaw = c.yaw;
    } else { const T = pokerPlaces[selected], own = selected === suiteIndex; p = seatSpot(T,own ? T.x : 0,T.z+(own ? 3.4 : 0),CLEAR); }
    avatar.root.position.x = p.x; avatar.root.position.y = avatar.baseY+(pokerPlaces[selected].y || 0); avatar.root.position.z = p.z;
    avatar.root.rotation.y = yaw; avatar.root.visible = true;
    pilot.setActive(true); pilot.controls.reset();
    if (seated && heroChair >= 0 && lifted) { const i = (heroChair / 9) | 0; seated = false; liftCards(i, heroChair - i * 9, 0); }
    seated = false; peekK = 0; peekPosed = false; if (seatedUi) { seatedUi.setPeek(false); seatedUi.show(false); }
    document.body.removeAttribute("data-poker-seated");
    if (claim >= 0) {
      // (a chair the server has them in meanwhile, not the one claimed, is stood up from too)
      if (seatTable >= 0 && session.live?.connected) { ghostSeat = pendingStand = true; try { session.live.action("depart"); } catch { /* the link dropped: the seat waits for the visitor */ } }
      // (the claim let go at once, for the next player; a seat given meanwhile is stood up from as it arrives)
      else if (claimSent) { unclaim = true; if (session.live?.connected) { try { session.live.action("depart"); } catch { /* the link dropped: the claim goes with it */ } } }
      const t = (claim / 9) | 0;
      claim = -1; claimSent = false;
      if (room && snapshots[t]) seatFigures(t, true);
    }
  };
  // The statues' placards: a tap, or the act button within 2 m of a plinth off the tables, opens the one board at that
  // figure's page, and its arrows page through all eight.
  const openPlacard = i => { const board = BL.pokerStatues.board(); board.go(i); hud.openBoard(board); };
  const nearPlacard = () => {
    if (seated || !avatar) return -1;
    const p = avatar.root.position, half = BL.pokerStatues.PLINTH.w / 2;
    let best = -1, bestD = 2;
    BL.pokerStatues.SLOTS.forEach((s, i) => { const d = Math.hypot(Math.max(0, Math.abs(p.x - s.x) - half), Math.max(0, Math.abs(p.z - s.z) - half)); if (d <= bestD) { bestD = d; best = i; } });
    return best;
  };
  // A seated Ooga's hip on its chair as the chair stands (poker-models.js `chairHip`), written into HIP.
  const HIP = { x: 0, z: 0 };
  // Into chair `index` of the selected table, in `view` (the visitor's choice of 3D or 2D, kept from their last seat).
  const sit = (index, view = BL.pokerSeated.savedView()) => {
    // A close-up ends here, so its hidden lamps come back and standing up returns the Ooga's own view.
    pilot.endLook();
    if (avatar.camp.seat?.kind === "spectator") people.standPlayer(avatar);
    const p = pokerPlaces[selected], s = BL.pokerModels.SEATS[index], hip = BL.pokerModels.chairHip(index, gameTables[selected].chairAt[index], BL.pokerModels.seatFwd(avatar), HIP);
    avatar.root.position.x = p.x + hip.x; avatar.root.position.z = p.z + hip.z;
    avatar.root.position.y = (p.y || 0) + BL.pokerModels.tableSitY(avatar); avatar.root.rotation.y = s.yaw;
    pilot.controls.reset(); pilot.setActive(false); seated = true; watching = false; heroChair = index >= 0 ? selected * 9 + index : -1;
    document.body.dataset.pokerSeated = "true";
    seatView = view; if (seatView !== "2d") lastThree = seatView;
    // (a practice table the visitor sits at deals by itself as this device last chose)
    if (!session.live) { const auto = autoDealSaved(); if (auto !== null) session.autoDeal[selected] = auto; }
  };
  // The dealer buttons on their way to a new seat (`btnSlide`, seven floats a table: from x, z, yaw, to x, z, yaw, and
  // how far along, 1 at rest), BUTTON_SLIDE s round the table, easing in and out, along the gold line's own oval
  // (`ZONES.line`) drawn in or out to meet each end. Allocates nothing.
  const BUTTON_SLIDE = 0.7;
  // Each chair's ALL IN marker (`allInT`, -1 off the felt, 0 to 1 on its way from the dealer, 1 down in front of the
  // player): thrown in by the dealer as its player goes all in, ALLIN_FLY s along an arc ALLIN_ARC high, spinning, to the
  // player's marker spot (`markSpot`); gone with the hand's result. Allocates nothing.
  // Where seat j's markers lie at table i, into MARK: the dealer button (`which` 0) and the ALL IN or MISSED BLIND one (1).
  // With a bet in front of the seat each stands beside it (pokerModels' zones); with none, one alone lies centred on the
  // cards and two side by side, centred together. A bet pushed in moves them aside at once, one swept away only
  // after BET_GONE s, as its chips leave. They slide (MARK_EASE) rather than jump.
  const MARK = { x: 0, z: 0, yaw: 0 }, MARK_APART = 0.085, BET_GONE = 0.35, MARK_EASE = 9;
  let betIdle = null;
  const markSpot = (i, j, which, button, other) => {
    const z = BL.pokerModels.ZONES.seats[j], q = betIdle[i * 9 + j] < BET_GONE ? which ? z.allIn[button ? 1 : 0] : z.button : z.bet;
    MARK.x = q.x; MARK.z = q.z; MARK.yaw = q.yaw;
    if (q === z.bet && button && other) {
      // The button keeps to the side it stands on beside a bet.
      const c = Math.cos(q.yaw), sn = Math.sin(q.yaw), left = (z.button.x - q.x) * c - (z.button.z - q.z) * sn > 0, off = left === !which ? MARK_APART : -MARK_APART;
      MARK.x += c * off; MARK.z -= sn * off;
    }
    return MARK;
  };
  const slideMark = (n, at, dt) => {
    const k = calm ? 1 : 1 - Math.exp(-MARK_EASE * dt);
    n.position.x += (at.x - n.position.x) * k; n.position.z += (at.z - n.position.z) * k; n.rotation.y = at.yaw;
  };
  const otherMark = (i, j) => gameTables[i].missed[j].visible || allInT[i * 9 + j] >= 0;
  const ALLIN_FLY = 0.55, ALLIN_ARC = 0.32, ALLIN_SPIN = 3 * Math.PI;
  let allInT = null;
  const stepAllIns = dt => {
    const M = BL.pokerModels;
    for (let i = 0; i < TABLE_N; i++) {
      const s = presented(i), view = gameTables[i], markers = view.allIns;
      for (let j = 0; j < 9; j++) {
        // A seat that owes a missed blind (the rules' `owe`) has the MISSED BLIND button lying where the button would.
        const p = s && s.seats[j], k = i * 9 + j, n = markers[j], miss = view.missed[j], owes = !!p && !!p.owe && !p.inHand;
        betIdle[k] = chips.tables[i].value(BL.pokerChips.BET + j) ? 0 : betIdle[k] + dt;
        const fresh = owes && !miss.visible;
        if (miss.visible !== owes) miss.visible = owes;
        if (owes) { const z = markSpot(i, j, 1, btnSeat[i] === j, true); if (fresh) { miss.position.x = z.x; miss.position.z = z.z; } miss.position.y = M.FELT_Y + 0.004; slideMark(miss, z, dt); }
        const on = !!p && p.inHand && !p.folded && p.stack === 0 && !s.result && s.phase !== "waiting";
        if (!on) { if (allInT[k] >= 0) { allInT[k] = -1; n.visible = false; } continue; }
        // (at a table its players deal, the player puts their own down)
        const z = markSpot(i, j, 1, btnSeat[i] === j, true), deck = view.players ? M.ZONES.seats[j].cards : M.ZONES.deck;
        if (allInT[k] < 0) {
          allInT[k] = calm ? 1 : 0; n.visible = true;
          // The dealer's free hand reaches out after it, when it has nothing else to do.
          if (!calm && !view.deal.stage && !view.deal.dealing) view.deal.gesture("push", z.x, z.z, ALLIN_FLY);
        } else if (allInT[k] >= 1) { slideMark(n, z, dt); continue; }
        const u = allInT[k] = Math.min(1, allInT[k] + dt / ALLIN_FLY), e = smooth(u);
        n.position.x = deck.x + (z.x - deck.x) * e; n.position.z = deck.z + (z.z - deck.z) * e;
        n.position.y = M.FELT_Y + 0.01 + ALLIN_ARC * Math.sin(Math.PI * u);
        n.rotation.y = z.yaw + ALLIN_SPIN * (1 - e);
        if (u >= 1 && i === soundTable) panel.tableSound("chip", 2);
      }
    }
  };
  // The visitor's own plaques, polished: the sheet lies on the top one once the pile is at rest.
  let plaqueShine = null;
  const stepPlaques = () => {
    if (!plaqueShine) return;
    const C = BL.pokerChips, tb = seated && heroChair >= 0 ? chips.tables[(heroChair / 9) | 0] : null, n = tb ? tb.plaques(heroChair % 9) : 0;
    plaqueShine.visible = n > 0;
    if (!n) return;
    const T = pokerPlaces[(heroChair / 9) | 0], q = tb.plaqueZone(heroChair % 9), p = plaqueShine.position;
    p.x = T.x + q.x; p.z = T.z + q.z; p.y = (T.y || 0) + C.FELT + n * C.STEP + 0.0012; plaqueShine.rotation.y = q.yaw + Math.PI;
  };
  const stepButtons = dt => {
    // (a button that waited out a draw for the button goes to the seat that drew highest once the draw is done)
    for (let i = 0; i < TABLE_N; i++) { const s = snapshots[i]; if (s && s.dealer >= 0 && btnSeat[i] !== (gameTables[i].deal.drawAhead && !gameTables[i].deal.drawDealt ? BUTTON_HOME : s.dealer)) placeButton(i, s, true); }
    for (let i = 0; i < TABLE_N; i++) {
      const k = i * 7;
      if (btnSlide[k + 6] >= 1) { const j = btnSeat[i]; if (j >= 0) slideMark(gameTables[i].button, markSpot(i, j, 0, true, otherMark(i, j)), dt); continue; }
      const u = btnSlide[k + 6] = Math.min(1, btnSlide[k + 6] + dt / BUTTON_SLIDE), e = smooth(u), n = gameTables[i].button;
      const x0 = btnSlide[k], z0 = btnSlide[k + 1], x1 = btnSlide[k + 3], z1 = btnSlide[k + 4], L = BL.pokerModels.ZONES.line;
      // (each end as a point on the gold oval scaled by r, at angle a round it)
      const a0 = Math.atan2(x0 / L.a, z0 / L.b), a1 = Math.atan2(x1 / L.a, z1 / L.b), r0 = Math.hypot(x0 / L.a, z0 / L.b), r1 = Math.hypot(x1 / L.a, z1 / L.b);
      const da = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)), dy = Math.atan2(Math.sin(btnSlide[k + 5] - btnSlide[k + 2]), Math.cos(btnSlide[k + 5] - btnSlide[k + 2]));
      const a = a0 + da * e, r = r0 + (r1 - r0) * e;
      // (to or from the dealer's home spot it goes straight across the felt, as the dealer slides it over)
      if (btnStraight[i]) { n.position.x = x0 + (x1 - x0) * e; n.position.z = z0 + (z1 - z0) * e; }
      else { n.position.x = Math.sin(a) * r * L.a; n.position.z = Math.cos(a) * r * L.b; }
      n.rotation.y = btnSlide[k + 2] + dy * e;
    }
  };
  const syncTable = i => {
    const t = session.tables[i], view = gameTables[i], s = t.snapshot(i === seatTable && !pendingStand ? HERO : null), was = snapshots[i];
    if (panel && i === selected && was) {
      // Sample the previous live deadline before replacing it with the next actor's clock.
      if (session.live?.connection === "live" && was.hand === s.hand && (panel.focused || seatTable === selected)) panel.clock(was.clock, clockNow(), seatTable === selected && !pendingStand, false);
      if (panel.focused || watching || seatTable === selected) panel.actions(i, s, was);
    }
    snapshots[i] = s; view.version = t.version;
    // What the presented hand keeps from before its result (`presented`): the log as it stood while the hand was open
    // (the log is a rolling dozen lines, so its length would not do), and who sat where as the result came in, since on
    // a hosted table a chair can change hands while the dealer still presents it. There every other player's id is
    // its chair's, so a newcomer is told from the winner by not being in the hand.
    if (!s.result) histWas[i] = s.history;
    else if (!was || !was.result || was.hand !== s.hand) resultIds[i] = s.seats.map(p => p ? p.id : null);
    // How long what this table shows has still to play (`end`, for the hand and as far into its sequence as was last
    // seen) outlives the visit and a switch to the live tables, so a first look takes it up where it stands.
    const show = session.show || (session.show = { hand: new Int32Array(TABLE_N).fill(-1), seen: new Int32Array(TABLE_N), end: new Float64Array(TABLE_N) });
    const seen = s.sequence ? s.sequence.length : 0, at = performance.now() / 1000;
    const left = show.hand[i] === s.hand && show.seen[i] === seen ? Math.max(0, show.end[i] - at) : -1;
    // The dealer plays the snapshot's deals, burns, folds and result back from its deck (poker-deal.js), with reduced
    // motion too: a card dealt or a hand folded is the game, not a flourish (a first look puts everything in place).
    // (a hand wanted at once: the last one's collect and shuffle are cut short)
    if (s.cut && was && s.hand !== was.hand) view.deal.hurry();
    if (i === suiteIndex) { const h = session.live?.table === i && session.live.setup ? session.live.setup.hostSeat : -1; view.deal.hostedBy(h >= 0 ? h : s.seats.findIndex(p => !!p)); }
    view.deal.sync(s, was, !was, left);
    show.hand[i] = s.hand; show.seen[i] = seen; show.end[i] = at + view.deal.restTime();
    let human = 0;
    for (let j = 0; j < s.seats.length; j++) if (s.seats[j] && !s.seats[j].bot) human = 1;
    humanAt[i] = human;
    BL.pokerTells.view(s, tellViews[i]); tellFresh[i] = 1;
    if (s.result && completed[i] !== s.hand) {
      if (!session.live && i === seatTable) keepChips(t);
      if(i!==suiteIndex && was && !was.result && was.hand===s.hand){
        // Awards include uncalled bets returned to their owner. Rank only play chips won.
        const won=s.result.awards.map((_,j)=>BL.pokerRules.won(s.result,j));
        if (cheers && i < hallCount) floorEvents.award(i,s,won);
        game.recordDenPoker(i,s);
        won.forEach((amount,j)=>{
          const seat=was.seats[j];
          if(amount<100 || !seat || seat.bot)return;
          const name=s.result.names?.[j] || seat.name;
          game.recordDenWin(seat?.id===HERO ? avatar?.traits.display || name : name,amount,i);
        });
      }
      // A table of computer opponents more than FAR_DEAL metres from the view deals its next hand later.
      const p = pokerPlaces[i], far = !human && Math.hypot(p.x - camera.position.x, p.z - camera.position.z) > FAR_DEAL;
      if (was && !was.result && was.hand === s.hand && seatTable === i && !game.state.emberDen.bigWin) {
        const chair = was.seats.findIndex(seat => seat && seat.id === HERO);
        if (chair >= 0 && s.result.pots.some(pot => !pot.refund && pot.amount >= 100 && pot.winners.includes(chair))) {
          game.recordDen("bigWin"); hud.toast("The secret entrance is unlocked.");
        }
      }
      // (and never before the dealer has collected the cards and shuffled: the countdown waits it out)
      const rest = view.deal.restTime(), R = BL.pokerRules, mine = !session.live && session.rules && session.rules[i];
      completed[i] = s.hand; nextHand[i] = Math.max(far ? NEXT_FAR : 5, rest);
      if (mine) {
        // The selected pace includes the result hold, wash and shuffle.
        const tail = (s.result.revealed ? R.DEAL.SHOW : R.DEAL.FOLD_WIN) + BL.pokerDeal.MUCK + BL.pokerDeal.SH_TIME;
        nextHand[i] = Math.max(nextHand[i], rest - tail + R.PACES[mine.pace || 0]);
      }
    }
    chips.sync(i, s, was, calm);
    seatFigures(i, !was || calm);
    placeButton(i, s, !!was);
  };
  // Table i's button for its snapshot `s` (`seen`: not a first look). A new button seat: the button slides there round
  // the felt (`stepButtons`), as a dealer slides it, from where it lies; on a first look, or under reduced motion, it is
  // set down in place. While a draw for the button still has cards to deal (`deal.drawAhead`, `drawDealt`) it waits where
  // it lay (hidden at a table that never had one), so the draw is not given away; `stepButtons` slides it to the seat that
  // drew highest as that is named.
  // The button's home while a draw for the button plays: on the felt in front of the dealer, beside the deck (`btnSeat`
  // BUTTON_HOME there), from where the dealer moves it to the seat that drew highest.
  // (`btnStraight`: a table's button slides straight across, not round the felt: to or from that home)
  let btnStraight = null;
  const BUTTON_HOME = -2;
  // (made the first time it is wanted: the scene's file reads no model at load, so its deferred chunk loads alone)
  let homeSpot = null;
  const HOME_SPOT = () => homeSpot || (homeSpot = Object.freeze({ x: 0.72, z: BL.pokerModels.ZONES.deck.z + 0.04, yaw: 0 }));
  const placeButton = (i, s, seen) => {
    const view = gameTables[i], waits = view.deal.drawAhead && !view.deal.drawDealt;
    view.button.visible = s.dealer >= 0;
    if (s.dealer < 0) { btnSeat[i] = -1; return; }
    const to = waits ? BUTTON_HOME : s.dealer;
    if (to === btnSeat[i]) return;
    const b = waits ? HOME_SPOT() : markSpot(i, s.dealer, 0, true, otherMark(i, s.dealer)), n = view.button, k = i * 7, slide = btnSeat[i] !== -1 && seen && !calm;
    btnStraight[i] = btnSeat[i] === BUTTON_HOME || to === BUTTON_HOME ? 1 : 0;
    btnSeat[i] = to; n.position.y = BL.pokerModels.FELT_Y + 0.02;
    btnSlide[k] = n.position.x; btnSlide[k + 1] = n.position.z; btnSlide[k + 2] = n.rotation.y;
    btnSlide[k + 3] = b.x; btnSlide[k + 4] = b.z; btnSlide[k + 5] = b.yaw; btnSlide[k + 6] = slide ? 0 : 1;
    if (!slide) { n.position.x = b.x; n.position.z = b.z; n.rotation.y = b.yaw; }
  };
  // Table i's seated figures, chips and chairs from its last snapshot (its cards are the dealer's), run on a table event and when a
  // chair's remote changes (a live seat taken by its player's own Ooga keeps no stand-in). A chair follows its seat,
  // taken or empty (`snap`: at once, on the visit's first look or with reduced motion).
  // Others see a player sit down as one thing: a chair a person has just taken stays without a stand-in (`arriving`, until
  // when) while their own Ooga's pose comes, and the NPC who sat there gets up and walks out (`getUp`).
  const ARRIVE_S = 1;
  let sat = null, arriving = null;
  // A player whose own Ooga is not in their chair: on the floor (`onFloor`, its body), it is nobody's stand-in; not in the
  // room (joining, gone, or playing on in a hidden tab), their character sits there meanwhile (`traitsOf`). `noteText`, over
  // the chair, says when they are joining (JOIN_S at most, from `joinAt`), leaving or reconnecting.
  const JOIN_S = 15;
  let joinAt = null, floorAt = null, noteCode = null, noteText = null, claimedBy = null, seek = "", found = null;
  const playerTraits = new Map();
  let stopSeatUpdates = null, seatsChanged = false;
  const refreshSeats = handle => {
    for (const [login, traits] of playerTraits) if (traits.name === handle) playerTraits.delete(login);
    seatsChanged = true;
  };
  const seekBody = rec => { if (rec.login === seek) { const b = remotes.body(rec.id); if (b && b.root.visible) found = b; } };
  const onFloor = login => { seek = login; found = null; BL.net.remotes.forEach(seekBody); return found; };
  const traitsOf = login => {
    let t = playerTraits.get(login);
    if (!t) { const c = BL.net.characterOf(login); playerTraits.set(login, t = BL.contributors.traitsFor(c ? c.handle : login)); }
    return t;
  };
  const NOTES = ["", " is joining\u2026", " is leaving\u2026", " is reconnecting\u2026"];
  // Each frame: what the chair k says of its player; true when its figure is to be made again.
  const noteSeat = k => {
    const p = snapshots[(k / 9) | 0].seats[k % 9];
    // An NPC's chair, claimed by a player: whose it is next (the visitor's own says so in their seat view).
    const next = p && p.bot && session.live && claim !== k && p.claimed || "";
    if (next !== claimedBy[k]) { claimedBy[k] = next; noteCode[k] = 0; noteText[k] = next ? `Claimed by ${next}` : ""; }
    if (next) return false;
    const who = p && !p.bot && p.login && p.id !== HERO && !!session.live;
    const now = performance.now() / 1000;
    if (!who) joinAt[k] = 0;
    else if (owner[k]) joinAt[k] = -Infinity;
    else if (!joinAt[k]) joinAt[k] = now;
    const away = who && !owner[k] && !arriving[k], floor = away && onFloor(p.login) ? 1 : 0;
    const code = !away ? 0 : p.leaving ? 2 : p.gone ? 3 : !floor && now - joinAt[k] > 1.5 * ARRIVE_S && now - joinAt[k] < JOIN_S ? 1 : 0;
    if (code !== noteCode[k]) { noteCode[k] = code; noteText[k] = code ? p.name + NOTES[code] : ""; }
    if (floor === floorAt[k]) return false;
    floorAt[k] = floor;
    return true;
  };
  const NOTE_Y = 1.75;
  const drawNotes = (c, project) => {
    if (!session.live || !onGamingFloor(session.live.table)) return;
    const i = session.live.table, T = pokerPlaces[i];
    for (let j = 0; j < 9; j++) {
      const text = noteText[i * 9 + j];
      if (!text) continue;
      const s = BL.pokerModels.SEATS[j], at = project(T.x + s.x, (T.y || 0) + NOTE_Y, T.z + s.z);
      if (!at) continue;
      c.save();
      c.font = STARTING_FONT; c.textAlign = "center"; c.textBaseline = "middle";
      const w = c.measureText(text).width + 16, x = Math.round(at.x), y = Math.round(at.y);
      c.fillStyle = "rgba(20,40,32,0.86)"; c.fillRect(x - w / 2, y - 12, w, 24);
      c.fillStyle = "#f4dda2"; c.fillText(text, x, y);
      c.restore();
    }
  };
  // The time left on each held seat, over the ghost keeping its chair while its player walks the Ember Den, for everyone
  // signed in to see (the visitor's own too, so it reads where the seat is, not over the Ooga walking off). The text is
  // written again only as the second changes.
  const heldText = [], heldLeft = [];
  const heldNote = (c, project, k, x, y, z, left) => {
    const at = project(x, y, z);
    if (!at) return;
    if (left !== heldLeft[k]) { heldLeft[k] = left; heldText[k] = `Seat held ${(left / 60) | 0}:${String(left % 60).padStart(2, "0")}`; }
    c.save();
    c.font = STARTING_FONT; c.textAlign = "center"; c.textBaseline = "middle";
    const w = c.measureText(heldText[k]).width + 16, cx = Math.round(at.x), cy = Math.round(at.y);
    c.fillStyle = "rgba(20,40,32,0.86)"; c.fillRect(cx - w / 2, cy - 12, w, 24);
    c.fillStyle = "#f4dda2"; c.fillText(heldText[k], cx, cy);
    c.restore();
  };
  const drawHeld = (c, project) => {
    if (salon >= 0 && !roofLevel() || !session.live || !session.live.serverDeals) return;
    const now = session.live.now();
    for (let k = 0; k < CHAIRS; k++) {
      const i = (k / 9) | 0, j = k % 9, s = snapshots[i], p = s && s.seats[j];
      if (!p || p.bot || !(p.heldUntil > 0) || !onGamingFloor(i)) continue;
      const a = gameTables[i].actors[j];
      if (!a || !a.ghost) continue;
      const T = pokerPlaces[i];
      heldNote(c, project, k, T.x + a.root.position.x, (T.y || 0) + NOTE_Y, T.z + a.root.position.z, Math.max(0, Math.ceil(p.heldUntil / 1000 - now)));
    }
    const spots = BL.blackjackFloor.hallSeats;
    for (let i = 0; i < blackjackPlaces.length; i++) {
      const T = blackjackPlaces[i];
      if (T.y ? !roofLevel() || !rollerState?.admitted : salon >= 0 || upperView()) continue;
      for (let j = 0; j < spots.length; j++) {
        const until = blackjack.heldUntil(i, j);
        if (until > 0) heldNote(c, project, CHAIRS + i * spots.length + j, T.x + spots[j].x, (T.y || 0) + NOTE_Y, T.z + spots[j].z, Math.max(0, Math.ceil(until / 1000 - now)));
      }
    }
  };
  // A held seat's ghost: its figure redrawn in the replay ghosts' look (ghost-style.js), one twin a source mesh for the visit.
  let ghostTwins = new WeakMap();
  // The blackjack tables' too (`blackjack-floor.js`), for a player whose page went: their own Ooga, its pet and gear away.
  const ghostOf = login => {
    const actor = BL.models.caveman(traitsOf(login)); BL.crew.preparePresentation(actor);
    for (const part of ["club", "gun", "snack", "jetpack", "jetFlame"]) if (actor.parts[part]) actor.parts[part].visible = false;
    if (actor.parts.dog) S.removeChild(actor.parts.dog.parent, actor.parts.dog);
    BL.ghostStyle.figure(actor.root, ghostTwins); return actor;
  };
  const seatFigures = (i, snap = false) => {
    const s = snapshots[i], view = gameTables[i];
    for (let j = 0; j < BL.pokerModels.SEATS.length; j++) {
      const p = s.seats[j], slot = BL.pokerModels.SEATS[j];

      // On a live table a seat no human holds may keep a seated guest (`liveFigure`): a figure only, no rule seat,
      // gone the moment a player sits there.
      const k9 = i * 9 + j;
      // (nor one whose chair the visitor has sat down in, `claimSeat`)
      const bot = !!p && p.bot && claim !== k9 && !owner[k9], figure = !p && liveFigure(i, j) && !owner[k9];
      // A remote honoured at this chair (`owner`, `pokerPresence.resolve`) holds it too, where this page has the seat empty.
      BL.pokerModels.seatChair(view, j, !!p || figure || !!owner[i * 9 + j], snap);
      const person = !!session.live && !!p && !p.bot && p.id !== HERO ? 1 : 0;
      if (person && !sat[k9] && !owner[k9]) arriving[k9] = performance.now() / 1000 + ARRIVE_S;
      sat[k9] = person;
      // A seat held while its player walks the Ember Den (`heldUntil`) keeps their ghost in its chair, the visitor's own too,
      // until they sit back down or it is let go.
      const held = !!session.live && !!p && !p.bot && p.heldUntil > 0 && (p.id === HERO ? !seated : !owner[k9]);
      const visibleActor = bot || figure || held || person && !owner[k9] && !arriving[k9] && !(p.login && onFloor(p.login));
      // A computer opponent sits as its seat's cast member, a live player as the hashed stand-in, never a real
      // contributor; when the seat changes hands, empties or is the visitor's, the old figure leaves the table.
      const traits = !visibleActor ? null : held && p.id === HERO ? avatar.traits : (person || held) && p.login ? traitsOf(p.login) : BL.pokerCrowdModels.seatFigure(i, j, bot || figure);
      // A figure leaving is never written again and one arriving starts in the plain sitting pose, so the chair's tell restarts.
      if (view.actors[j] && (view.actors[j].traits !== traits || view.actors[j].ghost !== held)) {
        const left = view.actors[j];
        if (left.npc && !calm && crowd) getUp(i, j); else { S.removeChild(view.root, left.root); view.actors[j] = null; resetChair(k9); }
      }
      if (visibleActor && !view.actors[j]) {
        resetChair(i * 9 + j);
        const actor = BL.models.caveman(traits);
        actor.npc = bot; actor.ghost = held;
        if ((person || held) && p.login) { BL.crew.preparePresentation(actor); for (const part of ["snack", "jetpack", "jetFlame", "dog"]) if (actor.parts[part]) actor.parts[part].visible = false; }
        // At the game's scale 1, as every Ooga, its hip over the seat as the visitor's sits, on its chair where it stands.
        BL.pokerModels.sitPose(actor);
        const hip = BL.pokerModels.chairHip(j, view.chairAt[j], BL.pokerModels.seatFwd(actor), HIP);
        actor.root.position.x = hip.x; actor.root.position.z = hip.z; actor.root.position.y = BL.pokerModels.tableSitY(actor);
        actor.root.rotation.y = slot.yaw;
        // A cast member's item stays in hand (its dress hides the club when it carries none).
        if (actor.parts.club && !bot && !figure) actor.parts.club.visible = false;
        // Held a little up in the hand, clear of the seat it would rest in.
        else if (actor.parts.club?.visible) actor.parts.club.position.y += 0.11;
        if (actor.parts.gun) actor.parts.gun.visible = false;
        if (held) {
          const pet = actor.parts.dog;
          if (pet) S.removeChild(pet.parent, pet);
          BL.ghostStyle.figure(actor.root, ghostTwins);
        }
        view.actors[j] = actor; S.addChild(view.root, actor.root);
      }
    }
  };
  // The seated figures this page poses ride their chairs as they slide (bit j of `moving` for chair j): a computer
  // opponent's or stand-in's. The visitor's own is `seatHero`'s, a remote player's the pool's `posed`.
  const followChairs = (i, moving) => {
    const view = gameTables[i];
    for (let j = 0; j < 9; j++) {
      if (!(moving & (1 << j))) continue;
      const a = view.actors[j], d = view.chairAt[j];
      if (a) { const hip = BL.pokerModels.chairHip(j, d, BL.pokerModels.seatFwd(a), HIP); a.root.position.x = hip.x; a.root.position.z = hip.z; }
    }
  };
  // The visitor's own Ooga on its chair, every frame while seated: a chair put in place at once (a first look at the
  // table, reduced motion) never counts as moving, and an Ooga left where an empty chair stood sits 0.3 m into the rail.
  const seatHero = () => {
    const i = (heroChair / 9) | 0, j = heroChair - i * 9, t = pokerPlaces[i];
    const hip = BL.pokerModels.chairHip(j, gameTables[i].chairAt[j], BL.pokerModels.seatFwd(avatar), HIP);
    avatar.root.position.x = t.x + hip.x; avatar.root.position.z = t.z + hip.z;
    avatar.root.position.y = (t.y || 0) + BL.pokerModels.tableSitY(avatar);
  };
  // The panel's face at each seat of the selected table, from one record a seat reused every update: the visitor's
  // own Ooga, else a live player's own Ooga when they sit there as themselves, else the figure seated there (a bot's
  // cast member, a live player's stand-in). The key changes only when the character does, so the panel paints only then.
  const faces = [];
  // The seat painters outlive a visit. Create them here so they cannot close over enterSteps and its HUD.
  let nextFace = 0;
  const picture = (f, cave, tag) => {
    if (f.cave !== cave || f.tag !== tag || f.head !== cave.portraitHead || f.template !== cave.template) {
      f.cave = cave; f.tag = tag; f.head = cave.portraitHead; f.template = cave.template;
      f.key = ++nextFace;
    }
    return f;
  };
  const seatFace = () => {
    const f = { key: "", cave: null, tag: null, paint: canvas => BL.hud.renderFaceIcon(canvas, f.cave, null, 96) };
    return f;
  };
  const faceFor = (i, p) => {
    if (!p) return null;
    const mine = p.id === HERO, rec = !mine && !p.bot ? owner[selected * 9 + i] : null, body = rec ? remotes.body(rec.id) : null;
    if (body) return picture(faces[i], body, rec);
    const cave = mine ? avatar : gameTables[selected].actors[i] || (p.login && onFloor(p.login));
    if (!cave) return null;
    const f = faces[i], tag = mine ? HERO : p.bot ? "" : p.id;
    return picture(f, cave, tag);
  };
  // Whose own Ooga sits at seat j of the selected table, for the rail's voice marks: their id in the room, 0 the visitor,
  // -1 nobody's (an empty chair, a computer opponent or a stand-in).
  const personAt = j => { const k = selected * 9 + j; return seated && k === heroChair ? 0 : owner[k] ? owner[k].id : -1; };
  // What a table shows of its hand while its dealer has not yet got to the result (`deal.beforeResult`): the rules settle
  // an all in at once, board, showdown and pot together, and the dealer then runs the streets out at its own pace, so
  // until it shows the result the 2D panel and the seated HUD are given the hand as it stands on the felt: the board's
  // cards dealt so far, the pot still in the middle, every stack as it was before the award, nobody's hand shown but the
  // visitor's own, nobody to act and no result. Made again only when another board card lands or the table changes (`stagedKey`); everything
  // that plays the game (the bots, the pre-action, the next deal) reads the real snapshot.
  const STREET = ["preflop", "preflop", "preflop", "flop", "turn", "river"];
  let staged = null, stagedKey = null, shownList = null, histWas = null, resultIds = null, shownStage = 0;
  const boardShown = i => { let n = 0; const b = gameTables[i].board; for (let k = 0; k < 5; k++) if (b[k].visible) n++; return n; };
  const resultPending = (s, i) => s?.result && gameTables[i].deal.beforeResult;
  const stageOf = i => room && resultPending(snapshots[i], i) ? 1 + Math.min(boardShown(i), snapshots[i].board.length) : 0;
  const presented = i => {
    const s = snapshots[i], stage = stageOf(i);
    if (!stage) return s;
    // (by the table's version too: a seat sitting out or a chair taken while the dealer still presents must show at once)
    const n = stage - 1, key = s.version * 16 + n;
    if (stagedKey[i] !== key) {
      stagedKey[i] = key;
      staged[i] = { ...s, phase: STREET[n], board: s.board.slice(0, n), result: null, turn: -1, legal: null, clock: null, pot: s.lastPot, history: histWas[i] || [],
        seats: s.seats.map((p, j) => p && { ...p, stack: p.stack - (p.inHand && resultIds[i] && resultIds[i][j] === p.id ? s.result.awards[j] || 0 : 0), cards: p.id === HERO ? p.cards : p.cards.map(() => null) }) };
    }
    return staged[i];
  };
  // The visitor's chips, all of them, in the banner beside their Ooga: their seat's as the table shows it (a hand's pot only
  // once the dealer has given it) and the rest of their total, the server's for a signed-in player.
  // Chips at another table (another tab or device) are as last counted, and said to be.
  let chipRest = -1, chipSeat = 0, chipOut = 0, chipGiven = -1, chipShown = "";
  const chipTotal = () => {
    if (blackjack?.seat >= 0) {
      chipSeat = blackjack.inPlay(); chipRest = blackjack.rest; chipOut = blackjack.afar; chipGiven = blackjack.given; return;
    }
    const live = session.live, i = seatTable;
    // (a private room's chips are its own, and no part of the total)
    if (i === suiteIndex) { chipSeat = 0; return; }
    // (a hand over but still playing out has its bets in the pot: the total stands until the dealer gives it)
    if (live && i >= 0 && chipSeat > 0 && chipRest >= 0 && stageOf(i)) return;
    const s = i >= 0 ? presented(i) : null, me = s && s.seats.find(p => p?.id === HERO);
    chipSeat = me ? me.stack + me.totalBet + (me.rack || 0) : 0;
    if (!live) { chipOut = 0; chipGiven = -1; chipRest = me ? 0 : BL.pokerLive.hosted() ? -1 : savedChips(); return; }
    if (!live.serverDeals) chipRest = chipGiven = -1;
    else if (live.rest >= 0) { chipRest = live.rest; chipOut = live.afar; chipGiven = live.given; }
  };
  // The total the visitor is topped up to for free: a buy-in, or what a signed-in player's server says once they have had
  // 10,000 chips, told to them the moment it rises (`fullWas`, 0 until the first reading).
  let fullWas = 0;
  const freeTotal = () => session.live?.full || BL.pokerRules.BUY_IN;
  // The visitor's balance on the leaderboard (null unknown, or with chips at another table, whose count may be behind the
  // server's), and when a result at their own seat last changed it: theirs to show before the server's list for SAVING_FOR ms.
  const SAVING_FOR = 30000;
  let netWas = null, netAt = -Infinity;
  const countNet = () => {
    const net = chipRest >= 0 && chipGiven >= 0 && !chipOut ? chipRest + chipSeat - chipGiven : null;
    if (net === netWas) return;
    if (net !== null && netWas !== null && (seatTable >= 0 || blackjack?.seat >= 0)) netAt = performance.now();
    netWas = net;
  };
  // A private room's game: the visitor's chips in it (-1 not playing), and its standings, best first, for the chips button. In a
  // cash game a player's winnings are what they hold and have taken away less what they brought; a tournament is ranked by
  // the chips held. Both stand as they were while the dealer still presents a result.
  let roomMine = -1, roomList = null, roomSeen = null;
  const readRoom = () => {
    const live = session.live, s = snapshots[suiteIndex], setup = live && live.table === suiteIndex ? live.setup : null;
    if (!s || !setup?.scores) { roomMine = -1; roomList = roomSeen = null; return; }
    if (s === roomSeen || roomSeen && stageOf(suiteIndex)) return;
    roomSeen = s;
    const at = i => { const p = i >= 0 ? s.seats[i] : null; return p ? p.stack + p.totalBet + (p.rack || 0) : 0; };
    const event = setup.tourney || !setup.hosted && setup.last, own = s.seats.findIndex(p => p?.id === HERO);
    roomMine = own >= 0 ? at(own) : -1;
    // (with no game and none of theirs just over, nothing)
    if (!setup.scores.length && (!setup.hosted || setup.awaiting)) { roomList = null; return; }
    const leaders = setup.scores.map(p => { const has = at(p.seat) + p.out; return { login: p.login, name: p.name, balance: event ? has : has - p.in, ...(event ? { words: has ? BL.pokerPrefs.chips(has) : "Out" } : null) }; }).sort((a, b) => b.balance - a.balance);
    roomList = { title: setup.hosted ? "Game leaderboard" : "Final standings", detail: BL.pokerTableHud.titleOf(suiteIndex) + (event ? " · chips held" : " · net winnings"), leaders };
  };
  const roomScores = () => { if (suiteAt < 0) return null; readRoom(); return roomList; };
  const roomChips = () => { readRoom(); return roomMine; };
  const showChipTotal = () => {
    chipTotal();
    countNet();
    const full = session.live?.full || 0;
    if (full) { if (fullWas && full > fullWas) hud.toast(`You've had ${full.toLocaleString("en-US")} chips! From now on you can top up to ${full.toLocaleString("en-US")} for free.`); fullWas = full; }
    // A seated player's slot balance follows the reveal on the glass.
    const n = slots?.balance ?? (chipRest < 0 ? -1 : chipRest + chipSeat);
    // (in a private room the button is its game's: the visitor's chips there, opening its standings; none with no game)
    if (suiteAt >= 0) {
      const game = roomScores(), mine = roomChips(), key = "room:" + mine + JSON.stringify(game);
      if (key === chipShown) return;
      chipShown = key;
      const b = document.getElementById("chips-hud"), words = mine < 0 ? "This game's leaderboard" : mine.toLocaleString("en-US") + " chips in this game";
      b.hidden = !game; document.getElementById("chips-tip").textContent = words; b.setAttribute("aria-label", words + (mine < 0 ? "" : ". Open its leaderboard"));
      document.getElementById("chips-count").textContent = mine < 0 ? "Scores" : BL.pokerPrefs.chips(mine);
      chipsBoard?.changed();
      return;
    }
    const key = n + ":" + chipOut;
    if (key === chipShown) return;
    chipShown = key;
    const b = document.getElementById("chips-hud"), words = n.toLocaleString("en-US") + " chips" + (chipOut ? ", " + chipOut.toLocaleString("en-US") + " of them at another table as last counted" : "");
    b.hidden = n < 0; document.getElementById("chips-tip").textContent = words; b.setAttribute("aria-label", "Your chips: " + words);
    document.getElementById("chips-count").textContent = BL.pokerPrefs.chips(n);
    chipsBoard?.changed();
  };
  const ownChips = () => {
    const n = chipRest + chipSeat, full = freeTotal();
    return [n, chipOut ? `${chipOut.toLocaleString("en-US")} at another table, as last counted` : !chipSeat && n < full ? `The cashier tops you up to ${full.toLocaleString("en-US")} for free` : "",
      netWas !== null && performance.now() - netAt < SAVING_FOR ? { balance: netWas, at: netAt } : null, settling()];
  };
  const tellChips = () => suiteAt < 0 ? chipsBoard.open(ownChips) : roomScores() && chipsBoard.open(() => { const n = roomChips(); return [Math.max(0, n), n < 0 ? "You're not in this game" : "", null, null]; }, roomScores);
  const updatePanel = () => {
    showChipTotal();
    for (let i = 0; i < TABLE_N; i++) shownList[i] = presented(i);
    shownStage = stageOf(selected);
    panel.setPracticeRules(!session.live && seatTable >= 0 && seatTable === selected ? session.rules[seatTable] : null);
    panel.setLive(session.live ? { ...(session.live.fairness || { phase: "connecting" }), connection: session.live.connection, busy: session.live.busy,
      serverDeals: !!session.live.serverDeals, host: !!session.live.host, setup: session.live.setup, chips: session.live.purse,
      moveTo: session.live.serverDeals ? session.live.moveTo : -1, moveAt: session.live.serverDeals ? session.live.moveAt : 0, now: session.live.now } : null);
    panel.update(selected, shownList, seatTable >= 0 && (!pendingStand || session.live) ? HERO : null, pendingStand, session.paused, session.autoDeal[selected], snapshots[selected]);
    panel.setPre(preAction && seatTable === selected ? preAction.kind : "");
    shownCountdown = null;
    refreshSeated();
    den?.update({ seat: pendingStand ? -1 : seatTable, me: HERO, ooga: avatar ? avatar.traits.name : "", live: !!session.live, watching: watching ? selected : -1 });
  };
  const refresh = (force = false) => {
    for (let i = 0; i < TABLE_N; i++) if (force || !snapshots[i] || gameTables[i].version !== session.tables[i].version) syncTable(i);
    updatePanel();
  };
  const select = i => {
    if (blackjack?.active || liftRide || !onGamingFloor(i) || !Number.isInteger(i) || i < 0 || i >= TABLE_N) return;
    if (seatTable >= 0 && i !== seatTable) { panel.notice("Stand from your current table before switching tables."); return; }
    if (session.live && i !== selected) { try { session.live.action("watch", i); } catch (e) { panel.notice(e.message); return; } }
    // A table view while carrying puts the guest down; a walk to a chair stops; a seat saved elsewhere is let go.
    if (carry.npc && carry.phase >= LIFT && carry.phase <= WIND) putDown();
    else if (carry.phase === WALK) dropRequest();
    if (quickWait >= 0 && quickWait !== i) quickWait = -1;
    selected = i;
    if (seatTable >= 0 && !pendingStand) sit(session.tables[i].snapshot().seats.findIndex(s => s?.id === HERO));
    updatePanel(); setView(true);
  };
  // Y at an empty chair of a hosted table: the visitor sits down in it at once, in their seat view, and the seat is
  // asked for as soon as that table's link is live (`sendClaim`, from the link's every change), rather than waiting at
  // the table panel for the link to come up. Taken meanwhile, or never answered, the claim stands them back up.
  const CLAIM_WAIT = 12;
  // Whether the live table i is waiting on its host to choose the settings for its first hand (poker.js `setup.awaiting`).
  // How a seat is asked for at a live table: at the hosted ones the chair alone (poker-seated.js then offers the chips).
  const joinPlan = live => live.serverDeals ? "look" : seatPlan();
  const awaitingAt = i => {
    if (!session.live && !pendingLive) return !!session.rules && !!session.rules[i] && session.rules[i].awaiting;
    const l = session.live || pendingLive; return !!l && l.table === i && !!l.setup && !!l.setup.awaiting;
  };
  // (`claimTold`: the visitor has been told that theirs waits on an NPC's hand)
  let claimTold = false;
  const claimSeat = k => {
    const i = (k / 9) | 0, live = session.live || pendingLive;
    if (carry.npc) putDown(); else dropRequest();
    quickWait = -1; unclaim = false;
    if (session.live && session.live.connection === "failed") connectLive(true).catch(error => panel?.notice(error.message));
    else if (live && live.table !== i) live.action("watch", i);
    else if (live && i === suiteIndex) live.openRoom(true);
    selected = i; claim = k; claimSent = false; claimAt = performance.now() / 1000;
    claimTold = false;
    // (an NPC still playing its hand plays on, unseen from its own chair; to everyone else it sits there and the visitor is
    // not seen, poker-presence.js, until the server gives them the seat)
    if (snapshots[i].seats[k % 9]?.bot) { if (npcPlays(i, k % 9) && served(i)) hideFigure(i, k % 9); else getUp(i, k % 9); }
    BL.net.poseNow();
    sit(k % 9); setView(true); refreshSeated();
    if (!live) ensureLive();
    else sendClaim(live);
  };
  // The chair the server has the visitor in, as `table * 9 + seat`; and whether it is one they can leave for their claim.
  const heldSeat = live => seatTable * 9 + live.tables[seatTable].snapshot().seats.findIndex(s => s?.id === HERO);
  const elsewhere = live => {
    const k = heldSeat(live), s = live.tables[seatTable].snapshot();
    return live.serverDeals && k !== claim && !(live.tables[seatTable].playing && s.seats[k % 9].inHand);
  };
  const sendClaim = live => {
    if (claim < 0 || session.live !== live || !live.connected || live.table !== ((claim / 9) | 0)) return;
    const there = live.tables[live.table].snapshot().seats[claim % 9];
    // (an NPC's chair, asked for, comes free as the hand ends: the visitor waits in it)
    if (claimSent && live.asked) {
      if (!claimTold && there && there.bot) { claimTold = true; hud.toast(`Seat claimed. It's yours when ${there.name} finishes this hand.`); }
      claimAt = performance.now() / 1000; return;
    }
    if (there && (!there.bot && there.id !== HERO || claimSent && there.claimed)) { placeInAisle(); setView(false); hud.toast("Someone took that seat first."); return; }
    const nickname = document.querySelector('[data-poker="nickname"]').value.trim() || "Ooga";
    if (claimSent) return;
    try { live.action("seat", { name: nickname, seat: claim % 9, style: panel.chipStyle, plan: joinPlan(live) }); claimSent = true; claimAt = performance.now() / 1000; }
    catch (e) { panel.notice(e.message); }
  };
  // While walking the floor, the live link follows the table the visitor is nearest (within WARM_REACH of its edge), so
  // its chips, cards and turn have filled in by the time they reach it. Tables stand 8.5 m apart edge to edge, so from
  // that far one may be in reach from the aisle between two: the one followed stays until another is WARM_KEEP nearer,
  // so walking down the middle of an aisle does not switch the link back and forth.
  const WARM_REACH = 6, WARM_KEEP = 1;
  const warmTable = () => {
    const live = session.live;
    if (!live || blackjack?.active || seated || watching || seatTable >= 0 || carry.phase === QUEUED || carry.phase === WALK || claim >= 0 || panel.focused || !avatar || pilot.player !== avatar || salon >= 0 && !roofLevel()) return;
    const p = avatar.root.position, models = BL.pokerModels;
    let best = -1, bestD = 1e9;
    for (let i = 0; i < pokerPlaces.length; i++) {
      if (!onGamingFloor(i)) continue;
      const t = pokerPlaces[i], dx = Math.max(0, Math.abs(p.x - t.x) - models.TABLE_HX), dz = Math.max(0, Math.abs(p.z - t.z) - models.TABLE_HZ), d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0 || best === selected || bestD > WARM_REACH * WARM_REACH) return;
    const cur = pokerPlaces[selected];
    if (cur && onGamingFloor(selected)) {
      const dx = Math.max(0, Math.abs(p.x - cur.x) - models.TABLE_HX), dz = Math.max(0, Math.abs(p.z - cur.z) - models.TABLE_HZ);
      if (Math.sqrt(dx * dx + dz * dz) < Math.sqrt(bestD) + WARM_KEEP) return;
    }
    try { live.action("watch", best); } catch { return; }
    if (quickWait >= 0 && quickWait !== best) quickWait = -1;
    selected = best;
  };
  // ---- The private rooms (poker-suites.js keeps their doors) --------------------------------------------------------
  // A room's table is the last of the list, played as any live table is; only its set-up, live players alone and who
  // deals differ. The room's name and colours go over its panel, seated HUD and prompt.
  const NO_SEATS = Object.freeze([]);
  const suiteRules = first => seatTable !== suiteIndex ? null : {
    name: BL.pokerTableHud.titleOf(suiteIndex), chips: () => session.live?.purse ?? -1, waiting: () => !!session.live?.setup?.waiting, game: () => session.live?.setup?.tourney || null,
    cancel: () => { if (first) action("depart"); },
    done: rules => { try { session.live.action("setup", rules); if (first && rules.private) suiteVisit.inviteNext(); } catch (e) { hud.toast(e.message); } } };
  // What a room's game tells whoever is in it: a tournament started, or won.
  let suiteTold = null, suiteBegun = false;
  const suiteNews = live => {
    if (live.table !== suiteIndex || !live.setup) return;
    const s = live.setup, on = !!s.tourney?.started, won = s.last ? s.last.name + s.last.chips : "";
    if (suiteTold !== null) {
      if (on && !suiteBegun) hud.toast("The tournament has started.");
      if (won && won !== suiteTold) hud.toast(`${s.last.name} wins the tournament and ${BL.pokerPrefs.chips(s.last.chips)} chips.`);
    }
    suiteTold = won; suiteBegun = on;
  };
  const enterSuite = next => {
    const view = gameTables[suiteIndex], old = suiteAt;
    if (old >= 0) {
      const d = basement.suiteDoors[old], live = session.live, mine = seatTable === suiteIndex;
      const game = mine && live?.table === suiteIndex ? live.setup?.tourney : null;
      if (seated && heroChair >= suiteIndex * 9) placeInAisle();
      for (const n of d.chairs) n.visible = true;
      d.halo.visible = true; view.root.visible = false; markers[suiteIndex].visible = false;
      panel.closeRules();
      if (mine) {
        seatTable = -1; pendingStand = ghostSeat = false; session.away = -1;
        if (game) hud.toast(game.started ? "Your tournament seat is kept. Your blinds are posted while you are away." : "Your tournament seat is kept. Be back by the start.");
      }
      claim = -1; claimSent = false; watching = false;
      forgetTable(suiteIndex); snapshots[suiteIndex] = null;
      suitePlace.x = suitePlace.z = 1e4; suitePlace.y = -1000;
      if (selected === suiteIndex) selected = 0;
      for (let k = suiteIndex * 9; k < suiteIndex * 9 + 9; k++) owner[k] = null;
    }
    suiteAt = next; suiteTold = null; suiteBegun = false;
    if (next >= 0) {
      const q = BL.pokerBasement.suites[next], d = basement.suiteDoors[next], at = d.table.position;
      suitePlace.x = at.x; suitePlace.y = q.y; suitePlace.z = at.z;
      view.root.position.x = at.x; view.root.position.y = q.y; view.root.position.z = at.z; view.root.visible = true;
      for (const n of d.chairs) n.visible = false;
      for (const n of view.chairs) n.geometry = d.chair;
      const eye = presets[`table-${suiteIndex + 1}`].target; eye.x = at.x; eye.y = q.y + BL.pokerModels.FELT_Y + 0.03; eye.z = at.z;
      BL.pokerTableHud.dress(`${q.name} · P${next + 1}`, q.theme.trim);
      if (seatTable >= 0 && seatTable !== suiteIndex) hud.toast("Give up your seat upstairs to play in this room.");
      forgetTable(suiteIndex); snapshots[suiteIndex] = null; refresh(true);
    }
    // (back out, the link goes to the table selected)
    else if (session.live && seatTable < 0) { try { session.live.action("watch", selected); } catch { /* the link dropped: its next start follows the table selected */ } refresh(true); }
  };
  const stepSuite = () => {
    const next = leaving ? -1 : suiteVisit.admitted;
    if (next !== suiteAt) enterSuite(next);
    if (suiteAt < 0) return;
    basement.suiteDoors[suiteAt].halo.visible = !(tableView || panel.focused);
    if (!session.live) { ensureLive(); return; }
    if (session.live.table === suiteIndex) session.live.openRoom();
    if (seatTable < 0 && claim < 0 && !leavingSeat() && session.live.table !== suiteIndex) {
      try { session.live.action("watch", suiteIndex); selected = suiteIndex; refresh(true); } catch { /* not up yet: asked again next frame */ }
    }
  };
  const connectLive = async (retry = false) => {
    if (connecting || session.live && !retry) return;
    if (!session.live && seatTable >= 0) throw new Error("Leave your practice seat before connecting");
    if (retry && session.live?.connection !== "failed") return;
    if (retry) session.live.dispose();
    const visitId = visit;
    connecting = true;
    panel.setConnecting(true); updatePanel();
    let restoring = true, hosting = false;
    const live = BL.pokerLive.create(() => {
      if (!panel || session?.live !== live) return;
      HERO = live.identity || "connecting";
      if (restoring && live.connected) { selected = live.table; restoring = false; }
      const previous = seatTable;
      seatTable = live.tables.findIndex(t => t.snapshot().seats.some(s => s?.id === HERO));
      // A seat sent for and let go before the server gave it (`unclaim`) is stood up from as it arrives.
      if (seatTable >= 0 && previous < 0 && unclaim) { unclaim = false; ghostSeat = true; pendingStand = true; try { live.action("depart"); } catch { /* the link dropped: the seat waits for the visitor */ } }
      // The server has them in another chair than the one they are sitting down in: one it held from before, or one asked
      // for and let go as it was given. They move to the chair chosen, unless the hand under way has them in the other.
      else if (seatTable >= 0 && claim >= 0 && elsewhere(live)) sendClaim(live);
      // (a tournament's paid seat before its start too: they walk about until they choose to sit)
      else if (previous < 0 && claim < 0 && seatTable >= 0 && (seatTable === suiteIndex ? !!live.setup?.tourney && !live.setup.tourney.started : (salon === 0 || roofLevel()) &&
          live.tables[seatTable].snapshot().seats.some(s => s?.id === HERO && s.heldUntil)) && !sitBackWanted) {
        session.away = seatTable;
      }
      else if (seatTable >= 0 && (previous < 0 && session.away !== seatTable || claim >= 0)) {
        // A delayed seat restore must not pull a visitor out of blackjack or off the train.
        if (blackjack?.active || onTrain()) {
          claim = -1; claimSent = false; ghostSeat = true; pendingStand = true;
          try { live.action("depart"); } catch { /* the link dropped: the seat waits for the visitor */ }
        } else {
          if (claim >= 0 && claim !== heldSeat(live)) hud.toast("You're still in the hand at this seat.");
          claim = -1; claimSent = false; quitColdStorage(); selected = seatTable; pendingStand = false;
          sit(live.tables[seatTable].snapshot().seats.findIndex(s => s?.id === HERO)); setView(true);
        }
      }
      else if (claim >= 0) sendClaim(live);
      // Moved to another chair at the same table (`move`): the Ooga, its view and its peek go with it.
      if (seatTable >= 0 && previous === seatTable && seated && claim < 0) {
        const k = live.tables[seatTable].snapshot().seats.findIndex(s => s?.id === HERO);
        if (k >= 0 && seatTable * 9 + k !== heroChair) { sit(k); setView(true); }
      }
      // Back in a chair stood up from during the hand, its leaving taken back (`sit-chair`).
      if (retake && !live.departing) { retake = false; if (seatTable >= 0 && pendingStand) { pendingStand = false; selected = seatTable; sit(live.tables[seatTable].snapshot().seats.findIndex(s => s?.id === HERO)); setView(true); } }
      if (live.departing && seatTable >= 0 && !pendingStand) { pendingStand = true; if (seated) { placeInAisle(); setView(false); } }
      // (a held seat let go, by Give up seat or its 10 minutes: its Ooga is already walking, wherever it is)
      if (previous >= 0 && seatTable < 0) { pendingStand = false; if (ghostSeat) ghostSeat = false; else if (session.away === previous) hud.toast("Your held seat was let go. Your chips are back with you."); else if (seated) { placeInAisle(); setView(false); } }
      if (seatTable < 0 && session.away >= 0) session.away = -1;
      // (Sit back's wish goes once the seat is found, or once the table's state shows it gone)
      if (seatTable >= 0 && previous < 0 || seatTable < 0 && live.heard) sitBackWanted = false;
      // The visitor sat down first at a hosted table: its rules are theirs to set, once as they become its host.
      const host = !!live.host && seatTable >= 0 && !ghostSeat && !!live.setup;
      // (a table handed to them with its game under way is told, never a menu over the hand they are playing)
      if (host && !hosting) { if (live.setup.awaiting) panel.openRules(live.setup, true, 0, suiteRules(true)); else if (previous >= 0) hud.toast("You host this table now."); }
      // The table handed on, or the visitor stood, with its rules still open.
      if (!host && hosting) { panel.closeRules(); if (seatTable >= 0 && live.setup?.awaiting) hud.toast("Setting up this table has passed to the next player."); }
      hosting = host;
      suiteNews(live);
      refresh(true);
    }, message => { if (panel && session?.live === live) panel.notice(message); }, world.poker.tables, i => {
      // Table i changed hands between this page's NPC game and the server's table: what was shown is let go and the
      // other is taken as it stands (a first look), so the NPCs' hand stops the moment someone sits there.
      if (!panel || session?.live !== live) return;
      forgetTable(i); snapshots[i] = null; holeDealing[i] = 0; nextHand[i] = 5; completed[i] = 0;
      if (live.local(i)) warmTableHand(i);
    }, () => roofLevel() && !!rollerState?.admitted, () => suiteAt, () => suiteVisit.view);
    pendingLive = live;
    try {
      await live.connect(selected);
      if (visitId !== visit || !panel || leaving) { live.dispose(); return; }
      if (seated && seatTable >= 0) placeInAisle();
      for (let i = 0; i < TABLE_N; i++) forgetTable(i);
      // (the tables nobody sits at play on with the practice tables' clock, dealing and bust state)
      const P = world.poker;
      session = { tables: live.tables, live, selected, away: -1, paused: false, pendingStand: false, clock: P.clock, clocks: P.clocks, rules: P.rules, autoDeal: P.autoDeal, bustStop: P.bustStop, refillNext: P.refillNext };
      HERO = live.identity || "connecting"; seatTable = refilledFor = -1; fullWas = 0; pendingStand = false; snapshots.fill(null); refresh(true);
      if (scene.debug) scene.debug.poker.session = session;
    } catch (error) { live.dispose(); if (visitId === visit) throw error; }
    finally { if (visitId === visit) { pendingLive = null; connecting = false; if (panel) { panel.setConnecting(false); updatePanel(); } } }
  };
  const action = (name, value, expectedVersion) => {
    if (blackjack?.active) { if (name === "den-sit" || name === "watch") hud.toast("Leave the blackjack table first."); return; }
    if(liftRide)return;
    if (name === "watch-close") { watch(-1); return; }
    if (onTrain() && (name === "den-sit" || name === "watch" || name === "watch-sit" || name === "sit-chair" ||
        name === "seat" || name === "join" || name === "quick" || name === "return" || name === "practice")) {
      hud.toast("Return to Station 21 before using a table.");
      return;
    }
    if (salon >= 0 && !(roofLevel() && rollerState?.admitted)) { hud.toast("Return to the gaming floor to use a table."); return; }
    if (name === "redraw") { updatePanel(); return; }
    if (name === "watch") { if (value < 0 || onGamingFloor(value)) watch(value); return; }
    if (name === "watch-near") { if (offeredTable >= 0) watch(offeredTable); return; }
    if (name === "watch-sit") { action("den-sit", selected); return; }
    // From the Ember Den tab or the watched table's panel: a table's first open chair.
    if (name === "den-sit") {
      if (!onGamingFloor(value)) return;
      const j = openChair(value);
      if (j < 0) { hud.toast("No open seat there right now."); return; }
      if (leavingSeat()) { hud.toast("You're still leaving your last seat. Try again after this hand."); return; }
      if (BL.pokerLive.hosted() && seatTable < 0) { claimSeat(value * 9 + j); return; }
      select(value);
      if (selected === value) action("seat", j);
      return;
    }
    // Y at an empty chair the visitor faces: that table, that chair.
    if (name === "sit-chair") {
      // (the chair the prompt offered, never the one beside it if it has just been taken)
      const k = offeredChair, held = k >= 0 && snapshots[(k / 9) | 0]?.seats[k % 9];
      const i = (k / 9) | 0;
      if (k < 0 || held && held.id !== HERO && !held.bot || !held && npcAt(i, k % 9)) { hud.toast("Someone took that seat first."); return; }
      const pick = npcPlays(i, k % 9);
      if (pick !== offeredPick || performance.now() - offeredAt < FLIP_MS) return;
      // An NPC still playing its hand at a practice table: the visitor's Ooga picks it up.
      if (pick && !served(i)) { selected = i; ask(k % 9); return; }
      // Their own held chair: back in it, still sitting out.
      if (holding() && i === seatTable) { action("return"); return; }
      // Their own chair, stood up from during the hand under way: the leaving is taken back, and they sit as it is.
      if (leavingSeat()) { try { session.live.action("seat", { seat: k % 9, style: panel.chipStyle, plan: joinPlan(session.live) }); retake = true; } catch (e) { hud.toast(e.message); } return; }
      showTablePrompt(-1);
      if (BL.pokerLive.hosted() && seatTable < 0) { claimSeat(k); return; }
      select(i);
      if (selected === i) action("seat", k % 9);
      return;
    }
    let table = activeTable();
    try {
      if (name === "ask") { ask(value); return; }
      if (name === "throw") { throwNow(); return; }
      if (name === "put-down") { putDown(); return; }
      if (name === "credits") { openCredits(); return; }
      // Taking a seat or switching between practice and live puts a carried guest down and drops a waiting request.
      if (name === "quick" || name === "join" || name === "seat" || name === "practice" || name === "connect") { if (carry.npc) putDown(); else dropRequest(); }
      // A seat saved by Quick seat is let go by any other way to a seat, by standing and by a mode switch.
      if (name === "join" || name === "seat" || name === "stand" || name === "practice" || name === "connect") quickWait = -1;
      if (!session.live && BL.pokerLive.hosted() && PRACTICE_ONLY.has(name)) { ensureLive(); throw new Error("Signed-in players play the live tables. Connecting…"); }
      if (name === "connect") { connectLive().catch(error => panel?.notice(error.message)); return; }
      if (name === "reconnect") { connectLive(true).catch(error => panel?.notice(error.message)); return; }
      if (name === "return") {
        if (blackjack?.active) { hud.toast("Leave the blackjack table first."); return; }
        if (holding()) session.away = -1;
        select(seatTable >= 0 ? seatTable : selected); return;
      }
      // Sitting out to walk the Ember Den, the seat held 10 minutes (worker/src/games/poker.js `walk`): the Ooga gets up
      // and walks, the seat kept (`session.away`) until Return, Give up seat or the hold running out lets it go.
      if (name === "away") {
        if (seatTable < 0 || !session.live?.serverDeals) return;
        session.live.action("walk");
        session.away = seatTable; placeInAisle(); setView(false); refresh(true); return;
      }
      if (name === "give-up") { if (holding()) session.live.action("depart"); return; }
      // Another chair at their live table (worker/src/games/poker.js `move`): asked again, taken back.
      if (name === "move") {
        if (seatTable < 0 || !session.live?.serverDeals) return;
        const asked = session.live.moveTo === value;
        session.live.action("move", value);
        hud.toast(asked ? "You keep your seat." : session.tables[seatTable].playing ? "You change seats when this hand ends." : "Changing seats…");
        return;
      }
      if (name === "seat-3d") { setSeatView(lastThree); return; }
      if (name === "seat-2d") { setSeatView("2d"); return; }
      if (name === "sitout") {
        // Sitting out, or back from it, by the seat's own state (#959 part 10); a live table's host keeps it (a wish for
        // the next deal pressed again is taken back there).
        if (seatTable < 0) return;
        const me = table.snapshot(HERO).seats.find(p => p?.id === HERO);
        if (session.live) { if (session.live.serverDeals) session.live.action(me?.state === "sittingOut" ? "back" : "sitout"); return; }
        if (me?.state === "sittingOut") table.back(HERO); else table.sitOut(HERO, true);
        refresh(); return;
      }
      if (name === "depart") {
        if (seatTable < 0 || !(panel.focused || seatedUi.shown) || seatTable !== selected) return;
        quickWait = -1;
        if (session.live) { session.live.action("depart"); return; }
        cashOut(table); seatTable = -1; pendingStand = false;
        placeInAisle(); setView(false); refresh(true); return;
      }
      if (name === "walk") {
        // (a seat the server is keeping for them, asked for by Quick seat, is let go with the table)
        if (seatTable < 0 && claim < 0 && session.live?.connected && session.live.asked) { unclaim = true; session.live.action("depart"); }
        quickWait = -1; if (seatTable >= 0 || claim >= 0) placeInAisle(); setView(false); return;
      }
      // A pre-action, ticked again to clear it, kept with the bet it was ticked against.
      if (name === "pre") {
        // A raise chosen ahead carries its amount (the third argument); the same raise chosen again at another amount
        // replaces it.
        const s = snapshots[selected], amount = value === "raise" ? expectedVersion : 0;
        preAction = !value || seatTable !== selected || preAction?.kind === value && preAction.amount === amount ? null : { kind: value, hand: s.hand, phase: s.phase, bet: s.currentBet, amount };
        updatePanel(); return;
      }
      if (name === "post" || name === "wait") {
        rememberPlan(name);
        if (!session.live && seatTable >= 0) { table.choose(HERO, name); refresh(); }
        else if (session.live && session.live.plans) { try { session.live.action(name, value); } catch (e) { panel.notice(e.message); } }
        return;
      }
      // Showing a hand that ended with the visitor's cards face down (poker-rules.js `show`).
      if (name === "show") {
        if (seatTable < 0) return;
        if (!session.live) { if (table.show(HERO)) refresh(); }
        else if (session.live.serverDeals) session.live.action("show");
        return;
      }
      if (name === "back") {
        if (!session.live && seatTable >= 0) { table.back(HERO); refresh(); }
        else if (session.live?.serverDeals && seatTable >= 0) session.live.action("back");
        return;
      }
      // The visitor's stacking style: at once at a practice seat; a live seat takes it with the next join.
      if (name === "chips") {
        if (!session.live) for (const t of session.tables) t.restyle(HERO, value);
        else if (session.live.serverDeals && seatTable >= 0) session.live.action("chips", value);
        return;
      }
      if (name === "suite-invite") { suiteVisit.invite(); return; }
      if (name === "rules-open") {
        if (session.live?.host && session.live.setup) panel.openRules(session.live.setup, false, 0, suiteRules(false));
        else if (!session.live && seatTable >= 0 && session.rules[seatTable]) panel.openRules(session.rules[seatTable], session.rules[seatTable].awaiting, 1);
        return;
      }
      if (name === "setup" && !session.live) { setupPractice(seatTable, value); timer = 0; refresh(); return; }
      if (session.live) {
        // The host's NPC counter at a hosted table: their rules with one more or one fewer, from the next hand.
        if (name === "bot-add" || name === "bot-remove") {
          const r = selected !== suiteIndex && session.live.host && session.live.setup;
          if (r) session.live.action("setup", { blinds: r.blinds, act: r.act, stack: r.stack, pace: r.pace, bots: Math.max(0, Math.min(BL.pokerCarry.NPC_MAX, r.bots + (name === "bot-add" ? 1 : -1))) });
          return;
        }
        if (name === "start" && session.live.serverDeals) { session.live.action("deal-now"); return; }
        if (name === "practice") {
          if (BL.pokerLive.hosted()) throw new Error("Signed-in players play the live tables");
          if (seatTable >= 0) throw new Error("Stand before returning to practice");
          toPractice(); return;
        }
        if (name === "exit") { panel.requestWalk(); exitHint(); return; }
        if (name === "verify" || name === "export" || name === "verify-file") { session.live.action(name === "verify-file" ? "verify" : name, name === "verify-file" ? value : null); return; }
        // An NPC's seat from its card: sat down in and claimed as at its chair.
        if (name === "seat" && BL.pokerLive.hosted() && seatTable < 0 && snapshots[selected].seats[value]?.bot) { claimSeat(selected * 9 + value); return; }
        // An empty private room's table has no link yet: the first to sit down there brings it up, as at a chair.
        if ((name === "seat" || name === "join" || name === "quick") && selected === suiteIndex && seatTable < 0 && !session.live.setup?.hosted) {
          const j = openChair(selected);
          if (j < 0) hud.toast("No game is open here yet."); else claimSeat(selected * 9 + (name === "seat" ? value : j));
          return;
        }
        const nickname = document.querySelector('[data-poker="nickname"]').value.trim() || "Ooga";
        // A seat asked for afresh is meant: an earlier claim let go no longer stands it up.
        if (name === "seat" || name === "join" || name === "quick") unclaim = false;
        session.live.action(name, name === "seat" ? { name: nickname, seat: value, style: panel.chipStyle, plan: joinPlan(session.live) } : name === "join" || name === "quick" && session.live.serverDeals ? { name: nickname, style: panel.chipStyle, plan: joinPlan(session.live) } : value, expectedVersion); return;
      }
      if (name === "fold" || name === "call" || name === "raise") {
        if (session.paused || pendingStand) throw new Error("Resume your game before acting");
        if (expectedVersion !== undefined && expectedVersion !== table.version) { refresh(); throw new Error("The table changed. Please choose your action again."); }
      }
      if (name === "quick") {
        if (pendingStand) throw new Error("Your previous seat releases after the hand");
        session.paused = false;
        if (seatTable < 0) {
          // The table shown, else the first with an open chair; the computer opponents' hand there is called off.
          const open = t => t.snapshot().seats.some(s => !s);
          if (!open(table)) selected = session.tables.findIndex((t,i) => onGamingFloor(i) && open(t));
          if (selected < 0) throw new Error("Every table is full.");
          hostPractice(selected, -1);
        } else { sit(table.snapshot().seats.findIndex(p => p?.id === HERO)); setView(true); }
      } else if (name === "join" || name === "seat") {
        if (seatTable >= 0) throw new Error("You already have a seat");
        hostPractice(selected, name === "seat" ? value : -1);
      } else if (name === "bots") {
        const added = BL.pokerCarry.addBots(table, selected, 3);
        if (seatTable === selected && session.rules[selected]) session.rules[selected].bots = BL.pokerCarry.botCounter(table.snapshot().seats, false).count;
        if (!added && !table.playing) throw new Error(BL.pokerCarry.NPC_MAX + " computer opponents is the most a table seats, so one seat stays open for a player.");
      } else if (name === "bot-add" || name === "bot-remove" || name === "bot-leave") {
        // The bot counter's + and −, and a bot seat's Remove bot: between hands only.
        if (table.playing) throw new Error("Change bots between hands");
        // (at the limit, or with no open seat, + is shut with its reason under it, so a press past it does nothing)
        if (name === "bot-add" && !BL.pokerCarry.addBots(table, selected, 1)) return;
        // A walk over to ask a bot at this table to move is let go: the bot it was for may be the one going.
        if (name !== "bot-add" && carry.table === selected && !carry.npc) dropRequest();
        if (name === "bot-remove") BL.pokerCarry.removeBot(table, selected);
        if (name === "bot-leave") BL.pokerCarry.freeSeat(table, value);
        // (the visitor's own table keeps its rules' count of opponents to the table as they leave it)
        if (seatTable === selected && session.rules[selected]) session.rules[selected].bots = BL.pokerCarry.botCounter(table.snapshot().seats, false).count;
      }
      else if (name === "start") {
        const r = seatTable === selected ? session.rules[selected] : null;
        // (Deal while the rules wait: the table as it stands now is the visitor's choice)
        if (r && r.awaiting) setupPractice(selected, { blinds: r.blinds, act: r.act, bots: BL.pokerCarry.botCounter(table.snapshot().seats, false).count, stack: r.stack, pace: r.pace });
        else {
          // (Deal now, over a wait that would have dealt by itself: the dealer's shuffle is cut short)
          if (session.autoDeal[selected] && seatTable === selected && !table.playing && !stageOf(selected)) gameTables[selected].deal.hurry();
          if (r && r.dirty) applyPractice(selected, false);
          else if (r) { for (const p of table.snapshot().seats) if (p && p.bot && p.stack === 0) table.refill(p.id, r.stack); }
          else BL.pokerCarry.refillBots(table);
          table.start();
        }
      }
      else if (name === "refill") {
        const r = session.rules[selected];
        // Out of chips while the computer opponents play a hand on without them, the refill comes before the next deal.
        if (table.playing) { session.refillNext[selected] = 1; refresh(); return; }
        topUp(table, r);
        // Dealing that stopped only because the visitor was out of chips goes on, the next hand a short count away.
        if (session.bustStop[selected]) { session.bustStop[selected] = 0; session.autoDeal[selected] = true; nextHand[selected] = 3; }
      }
      else if (name === "stand") {
        if (seatTable >= 0 && !pendingStand) {
          cashOut(table); seatTable = -1;
          if (seated) placeInAisle();
        }
        setView(false);
      } else if (name === "call") { const l = table.snapshot(HERO).legal; table.act(HERO, l?.check ? "check" : "call"); }
      else if (name === "fold" || name === "raise") table.act(HERO, name, value);
      else if (name === "auto") { session.autoDeal[selected] = !!value; if (value) nextHand[selected] = 5; }
      else if (name === "pause") session.paused = !session.paused;
      else if (name === "exit") { panel.requestWalk(); exitHint(); return; }
      timer = 0; refresh(name === "stand" || name === "walk");
    } catch (error) { panel.notice(error.message); }
  };
  // ---- Ask Ooga To Move --------------------------------------------------------------------------------------------
  // A computer opponent's seat (or, on a live table, a seated guest's figure) offers Ask Ooga To Move in the table view.
  // Pressed during a hand it waits for the hand to end (the rules empty no seat mid-hand). Then the visitor's Ooga walks
  // to that chair, lifts the guest overhead (a practice bot's rule seat freed with the rules' own `leave` at that
  // moment; on a live table only the figure moves), and the visitor walks on carrying it, aiming with the camera at a
  // pane of the glass: the act button (or Throw) throws it through, the pane shatters where it crosses and heals, and the
  // guest tumbles away into space; Put down (or Escape) sets it on its feet to walk out through the mirror. Either way
  // a guest strolls back in through the mirror RETURN_AFTER seconds later. Everything here is this page's own: nothing
  // goes to the room but the carrier's own pose. One state, pose, spot, flight and aim a visit (made in `enter`), so
  // no frame allocates.
  const IDLE = 0, QUEUED = 1, WALK = 2, LIFT = 3, HOLD = 4, WIND = 5, RELEASE = 6;
  const WALK_SPEED = 2.4, OUT_SPEED = 1.3, CHAIR_BACK = 1.15, RETURN_AFTER = 60, RETURN_SLOTS = 4;
  const AIM_HINTS = { glass: "Ready: throw it through the window", frame: "Aim at a window", sill: "Aim at a window", vault: "Aim at a window", column: "Aim at a window",
    blocked: "Aim at a window", none: "Aim at a window", far: "Too far: walk closer to the glass", speed: "Too far: walk closer to the glass",
    near: "Too close: step back from the glass", low: "Aim higher", high: "Aim lower" };
  let carry = null, flyer = null, walker = null, returns = null, cleared = null, blockers = null, reticle = null, musicPlaque = null;
  let shownTrack = null, shownMusic = "jazz";
  const DIR = { x: 0, y: 0, z: 0 }, CROSS = { x: 0, y: 0, z: 0 }, SPOT = { x: 0, z: 0 };
  // The reticle's two looks (a pane a throw would go through, and one it would not) and the twinkle's, made once a page.
  let markGeo = null;
  const marks = () => markGeo || (markGeo = {
    ok: BL.models.box({ w: 1, h: 1, d: 1, color: "#ffd65a", emissive: 1 }),
    no: BL.models.box({ w: 1, h: 1, d: 1, color: "#a9c2d6", emissive: 0.8 })
  });
  // Whether table t is played by the server (worker/src/games/poker.js), its NPCs rule seats of its own.
  const served = t => !!session.live && !!session.live.serverDeals && !localTable(t);
  // A seated guest's figure on a live table that seats no NPCs of its own (the external service's): one of the table's
  // pattern seats the visitor has not cleared this visit.
  const guests = () => !!session.live && !session.live.serverDeals;
  const liveFigure = (t, j) => guests() && !cleared[t * 9 + j] && BL.pokerCarry.npcSeats[t%hallCount].includes(j);
  // 1 where the seat holds a computer opponent (practice) or a guest's figure (live), 2 when that one is asked to move
  // after this hand, else 0. Reads only who sits where, never a seat's private hand.
  const npcAt = (t, j) => {
    const s = snapshots[t];
    if (!s || !carry) return 0;
    const p = s.seats[j], npc = guests() ? !p && liveFigure(t, j) && !!gameTables[t].actors[j] : !!p && p.bot;
    if (!npc) return 0;
    return carry.table === t && carry.seat === j && carry.phase === QUEUED ? 2 : 1;
  };
  // Whether the NPC at a seat is playing the hand under way, as the table shows it: only then is it picked up. A hand among
  // NPCs alone is nobody's to wait for: whoever sits down there ends it and hosts.
  const npcPlays = (t, j) => {
    const s = snapshots[t], p = s && s.seats[j];
    return !!p && p.bot && humanAt[t] === 1 && p.inHand && !p.folded && (s.phase !== "waiting" && s.phase !== "showdown" || stageOf(t) > 0);
  };
  // What a seat's card in the table view offers (`npcAt`): an NPC out of the hand is not picked up, its seat is taken.
  // At a live table its chair is claimed instead, whatever it is doing.
  const npcAsk = (t, j) => { const n = npcAt(t, j); return n !== 1 || guests() ? n : served(t) || !npcPlays(t, j) ? 0 : busy(t) ? 3 : 1; };
  // Whether a guest at table t has to stay: an NPC may go mid-hand, so only while the visitor plays a hand there.
  const busy = t => {
    if (!guests() && !snapshots[t].seats.some(p => p && p.id === HERO && p.inHand && !p.folded)) return false;
    if (!session.live) return session.tables[t].playing; const ph = snapshots[t].phase; return ph !== "waiting" && ph !== "showdown";
  };
  const scripted = () => !!carry && (carry.phase === WALK || carry.phase === LIFT || carry.phase === WIND || carry.phase === RELEASE);
  const legs = (cave, phase, swing) => {
    const p = cave.parts, k = Math.sin(phase) * swing;
    p.legL.rotation.x = k; p.legR.rotation.x = -k; p.armL.rotation.x = -0.2 - k * 0.5; p.armR.rotation.x = -0.2 + k * 0.5;
  };
  const scheduleReturn = () => { for (let k = 0; k < RETURN_SLOTS; k++) if (returns[k] === Infinity) { returns[k] = carry.elapsed + RETURN_AFTER; return; } };
  const dropNode = n => { if (n.root.parent) S.removeChild(n.root.parent, n.root); };
  const finishFlyer = () => { if (!flyer.npc) return; dropNode(flyer.npc); flyer.npc = null; scheduleReturn(); };
  // (one who gave up its chair to a player has left for good; one put down or thrown comes back)
  const finishWalker = () => { if (!walker.npc) return; dropNode(walker.npc); walker.npc = null; if (walker.back) scheduleReturn(); };
  const hideReticle = () => { for (const n of reticle) n.visible = false; };
  const standUp = cave => { BL.pokerCarry.settle(cave); BL.pokerModels.standPose(cave); cave.root.rotation.x = 0; };
  const ask = seat => {
    const t = selected;
    if (!npcAt(t, seat)) return;
    if (carry.phase >= LIFT) throw new Error("Your Ooga's hands are full. Throw or put down first.");
    if (guests() && seatTable >= 0) throw new Error("Leave your live seat between hands first, then ask.");
    if (!guests() && busy(t)) { panel.notice("Finish your hand first."); return; }
    if (carry.phase === WALK) BL.pokerModels.standPose(avatar);
    carry.table = t; carry.seat = seat; carry.phase = QUEUED;
    if (busy(t)) panel.notice("Ooga moves when this hand ends: a seat cannot empty during a hand.");
    updatePanel();
  };
  // Drops a request not yet acted on (waiting for the hand or walking to the chair).
  const dropRequest = () => {
    if (carry.phase === WALK) BL.pokerModels.standPose(avatar);
    if (carry.phase === QUEUED || carry.phase === WALK) { carry.phase = IDLE; carry.table = carry.seat = -1; updatePanel(); }
  };
  let roofPaths = null;
  const roofWalk = (ax,az,bx,bz,y,h,actor) => {
    const R=BL.pokerSalons, room=R.ROOMS[2];
    return R.clear(salons.solids[2],room,ax,az,bx,bz,actor.bodyRadius) &&
      salons.high.bear.surfaceAt(bx,bz,room.y,room.y+h) === -Infinity;
  };
  const suiteWalk = (ax,az,bx,bz,y,h,actor) => BL.pokerBasement.clear(ax,az,bx,bz,suitePlace.y,actor.bodyRadius);
  const seatSpot = (table,x,z,out) => BL.pokerModels.nearestClear(x,z,avatar,out,false,
    table === suitePlace ? suiteWalk : table.y ? roofWalk : BL.pokerModels.walkable);
  const seatPaths = table => table.y
    ? (roofPaths ||= BL.pokerCrowd.router(roofWalk,BL.pokerTreasuryLayout.outline.extents)) : crowd;
  // Leave the practice seat before walking behind the requested chair.
  const begin = () => {
    const t = carry.table, T = pokerPlaces[t], chair = BL.pokerModels.SEATS[carry.seat];
    if (!session.live && seatTable >= 0) {
      cashOut(session.tables[seatTable]); seatTable = -1; pendingStand = false;
    }
    const up = seated;
    if (up) placeInAisle();
    if (panel.focused || up) setView(false);
    if (pilot.player !== avatar) pilot.possess(avatar);
    const len = Math.hypot(chair.x, chair.z), p = seatSpot(T,T.x + chair.x * (1 + CHAIR_BACK / len), T.z + chair.z * (1 + CHAIR_BACK / len), SPOT);
    const a = avatar.root.position;
    carry.n = seatPaths(T).find(a.x, a.z, p.x, p.z, carry.route); carry.i = 0;
    // No route: straight there only when that line is clear, else the request ends with a word.
    if (!carry.n) {
      if (!(T.y ? roofWalk : BL.pokerModels.walkable)(a.x, a.z, p.x, p.z, 0, 2, avatar)) { dropRequest(); hud.toast("Your Ooga cannot reach that chair from here. Walk closer and ask again."); return; }
      carry.route[0] = p.x; carry.route[1] = p.z; carry.n = 1;
    }
    carry.phase = WALK; carry.walk = 0;
    refresh(true);
  };
  // At the chair: the guest's figure leaves the table for the room's root, its seat freed, and the lift begins.
  const startLift = () => {
    const t = carry.table, view = gameTables[t], actor = view.actors[carry.seat], T = pokerPlaces[t], chair = BL.pokerModels.SEATS[carry.seat];
    if (!actor) { dropRequest(); return; }
    if (guests() ? !!snapshots[t].seats[carry.seat] : !BL.pokerCarry.isBot(session.tables[t], carry.seat)) { dropRequest(); return; }
    avatar.root.rotation.y = Math.atan2(T.x + chair.x - avatar.root.position.x, T.z + chair.z - avatar.root.position.z);
    // The carry owns the guest's limbs from here: a tell or fidget it was in settles, and the freed chair forgets it,
    // its bead and any toss or push it showed hidden with it.
    const k = t * 9 + carry.seat;
    if (tells.posed[k]) BL.pokerTells.settle(actor);
    view.actors[carry.seat] = null; S.removeChild(view.root, actor.root); resetChair(k);
    actor.root.position.y += T.y || 0; actor.root.position.x += T.x; actor.root.position.z += T.z; S.addChild(root, actor.root);
    cleared[t * 9 + carry.seat] = 1;
    if (!session.live || localTable(t)) {
      const table = session.tables[t];
      if (table.playing) { forgetPlans(t); table.quit(table.snapshot().seats[carry.seat].id); } else BL.pokerCarry.freeSeat(table, carry.seat);
    }
    // (one fewer at a practice table too, so its rules bring nobody back)
    if (!session.live && session.rules && session.rules[t]) session.rules[t].bots = BL.pokerCarry.botCounter(session.tables[t].snapshot().seats, false).count;
    const q = carry.qSeat, yaw = chair.yaw;
    q[0] = 0; q[1] = Math.sin(yaw / 2); q[2] = 0; q[3] = Math.cos(yaw / 2);
    carry.seatX = actor.root.position.x; carry.seatY = actor.root.position.y; carry.seatZ = actor.root.position.z;
    actor.root.quaternion = carry.q;
    carry.npc = actor; carry.npcH = actor.traits.height; carry.seed = BL.math.fnv1a(actor.traits.name) % 9973;
    carry.phase = LIFT; carry.t = 0;
    refresh(true);
  };
  // The carried guest across the raised hands (`carriedAt`), its orientation the spot's.
  const follow = () => {
    const npc = carry.npc, spot = carry.spot;
    BL.pokerCarry.carriedAt(avatar, spot, carry.npcH);
    npc.root.position.x = spot.x; npc.root.position.y = spot.y; npc.root.position.z = spot.z;
    const q = carry.q; q[0] = spot.q[0]; q[1] = spot.q[1]; q[2] = spot.q[2]; q[3] = spot.q[3];
  };
  const applyPose = () => { avatar.root.position.y = avatar.baseY + (pokerPlaces[carry.table].y || 0) + carry.pose.dy; avatar.root.rotation.x = carry.pose.pitch; };
  // A guest on its feet at (x, z) walks out through the mirror; `rise` seconds first to get there from where it sat.
  const RISE = 0.35;
  const walkOut = (table, npc, x, z, rise = 0) => {
    const r = npc.root.position;
    finishWalker();
    standUp(npc); npc.root.quaternion = null;
    walker.fromX = r.x; walker.fromY = r.y; walker.fromZ = r.z; walker.toX = x; walker.toY = (table.y || 0) + BL.pokerCarry.LEG_SHARE * npc.traits.height; walker.toZ = z;
    walker.rise = rise; walker.back = !rise;
    if (!rise) { r.x = x; r.y = walker.toY; r.z = z; }
    walker.npc = npc; walker.phase = 0;
    const exit = BL.pokerTreasuryLayout.lift;
    walker.n = seatPaths(table).find(x, z, table.y ? exit.x : 0, table.y ? exit.deckExitZ : BL.pokerModels.EXIT_Z - 2.2, walker.route); walker.i = 0;
    if (!walker.n) finishWalker();
    // And on through the glass.
    else if (!table.y && walker.n * 2 + 1 < walker.route.length) { walker.route[walker.n * 2] = 0; walker.route[walker.n * 2 + 1] = BL.pokerModels.EXIT_Z + 0.7; walker.n++; }
  };
  const hideFigure = (t, j) => {
    const view = gameTables[t], actor = view.actors[j];
    if (!actor) return;
    if (tells.posed[t * 9 + j]) BL.pokerTells.settle(actor);
    view.actors[j] = null; S.removeChild(view.root, actor.root); resetChair(t * 9 + j);
  };
  // The NPC in a chair somebody sits down in gets up and leaves.
  const getUp = (t, j) => {
    const view = gameTables[t], actor = view.actors[j], k = t * 9 + j;
    if (!actor) return;
    if (tells.posed[k]) BL.pokerTells.settle(actor);
    view.actors[j] = null; S.removeChild(view.root, actor.root); resetChair(k);
    if (calm || !avatar) return;
    S.addChild(root, actor.root);
    actor.root.position.y += pokerPlaces[t].y || 0; actor.root.position.x += pokerPlaces[t].x; actor.root.position.z += pokerPlaces[t].z;
    const T = pokerPlaces[t], c = BL.pokerModels.SEATS[j], p = seatSpot(T, T.x + c.x + c.nx * CHAIR_BACK, T.z + c.z + c.nz * CHAIR_BACK, SPOT);
    walkOut(T, actor, p.x, p.z, RISE);
  };
  // Put down: the guest stands in front of the carrier and walks out through the mirror (the walker); the carrier stands.
  const putDown = () => {
    if (carry.phase < LIFT || !carry.npc) { dropRequest(); return; }
    const npc = carry.npc, a = avatar.root;
    carry.npc = null;
    const table = pokerPlaces[carry.table], p = seatSpot(table,a.position.x + Math.sin(a.rotation.y) * 0.9, a.position.z + Math.cos(a.rotation.y) * 0.9, SPOT);
    walkOut(table, npc, p.x, p.z);
    standUp(avatar); a.position.y = avatar.baseY + (table.y || 0);
    carry.phase = IDLE; carry.table = carry.seat = -1; hideReticle(); panel.carry(null);
    updatePanel();
  };
  const throwNow = () => {
    if (carry.phase !== HOLD) return;
    // The aim planned again now, so the throw goes with what the view shows at the press.
    aimStep();
    if (!carry.ready || !carry.aim.ok) { hud.toast(carry.hint); return; }
    const a = carry.aim;
    carry.point.x = a.x; carry.point.y = a.y; carry.point.z = a.z; carry.pane = a.pane; carry.paneId = a.id;
    carry.phase = WIND; carry.t = 0; hideReticle(); panel.carry(null);
  };
  // The guest leaves the hands: the arc planned again from where they are now (else the one aimed), and it flies.
  const launch = () => {
    const C = BL.pokerCarry, rel = carry.rel, src = C.arcTo(carry.spot, carry.point, rel, carry.pane) ? rel : carry.aim;
    // Neither arc holds (the aim was refused after all): the guest is set down rather than dropped out of the hands.
    if (!src.ok) { carry.phase = HOLD; putDown(); return; }
    finishFlyer();
    DIR.x = src.dx; DIR.y = src.dy; DIR.z = src.dz;
    C.throwInit(flyer.flight, carry.spot, DIR, src.charge, carry.pane, carry.seed, BL.pokerGlazing.supportAt, carry.npc.traits.height);
    flyer.npc = carry.npc; flyer.id = carry.paneId; flyer.seed = carry.seed; flyer.shattered = false;
    flyer.npc.root.quaternion = flyer.flight.q;
    carry.npc = null;
  };
  // Every frame: the request, the walk, the lift, the carry, the throw, the flyer and the walker; the glass heals.
  const stepCarry = dt => {
    const C = BL.pokerCarry, pose = carry.pose, a = avatar.root.position;
    if (carry.phase === QUEUED && !leaving && !busy(carry.table)) begin();
    else if (carry.phase === WALK) {
      if (busy(carry.table)) { if (guests()) { BL.pokerModels.standPose(avatar); carry.phase = QUEUED; updatePanel(); } else dropRequest(); }
      else {
        const tx = carry.route[carry.i * 2], tz = carry.route[carry.i * 2 + 1], dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz), step = WALK_SPEED * dt;
        if (d > 1e-4) avatar.root.rotation.y = Math.atan2(dx, dz);
        if (d <= step) { a.x = tx; a.z = tz; if (++carry.i >= carry.n) startLift(); }
        else { a.x += dx / d * step; a.z += dz / d * step; }
        a.y = avatar.baseY + (pokerPlaces[carry.table].y || 0); carry.walk += dt * 9;
        if (carry.phase === WALK) legs(avatar, carry.walk, 0.55);
      }
    } else if (carry.phase === LIFT) {
      carry.t += dt;
      const k = Math.min(1, carry.t / C.LIFT_TIME), npc = carry.npc;
      C.lift(avatar, k, pose); applyPose();
      const c = pose.carry;
      C.rise(npc, c);
      C.carriedAt(avatar, carry.spot, carry.npcH);
      const sp = carry.spot, r = npc.root.position;
      r.x = carry.seatX + (sp.x - carry.seatX) * c; r.y = carry.seatY + (sp.y - carry.seatY) * c; r.z = carry.seatZ + (sp.z - carry.seatZ) * c;
      // The seat's yaw turned toward the spot's orientation, along the shorter way, kept unit.
      const q = carry.q, qs = carry.qSeat, sq = sp.q, sign = qs[0] * sq[0] + qs[1] * sq[1] + qs[2] * sq[2] + qs[3] * sq[3] < 0 ? -1 : 1;
      let n = 0;
      for (let k2 = 0; k2 < 4; k2++) { q[k2] = qs[k2] + (sign * sq[k2] - qs[k2]) * c; n += q[k2] * q[k2]; }
      n = Math.sqrt(n); for (let k2 = 0; k2 < 4; k2++) q[k2] /= n;
      if (k >= 1) { carry.phase = HOLD; carry.time = 0; avatar.root.rotation.x = 0; }
    } else if (carry.phase === HOLD) {
      // The crew walked the Ooga at its own speed: the carry keeps CARRY_SPEED_SHARE of the step.
      a.x = carry.fromX + (a.x - carry.fromX) * C.CARRY_SPEED_SHARE; a.z = carry.fromZ + (a.z - carry.fromZ) * C.CARRY_SPEED_SHARE;
      C.hold(avatar, avatar.act ? avatar.act.phase : 0, pose); a.y += pose.dy; avatar.root.rotation.x = pose.pitch;
      carry.time += dt; C.squirm(carry.npc, carry.time, carry.seed); follow();
    } else if (carry.phase === WIND || carry.phase === RELEASE) {
      carry.t += dt;
      const wind = carry.phase === WIND, k = Math.min(1, carry.t / (wind ? C.WIND_TIME : C.RELEASE_TIME));
      if (wind) C.wind(avatar, k, pose); else C.release(avatar, k, pose);
      applyPose();
      if (carry.npc) {
        carry.time += dt; C.squirm(carry.npc, carry.time, carry.seed); follow();
        if (!wind && k >= C.RELEASE_AT) launch();
      }
      if (k >= 1) {
        if (wind) { carry.phase = RELEASE; carry.t = 0; }
        else { standUp(avatar); a.y = avatar.baseY + (pokerPlaces[carry.table].y || 0); carry.phase = IDLE; carry.table = carry.seat = -1; updatePanel(); }
      }
    }
    if (flyer.npc) {
      const f = flyer.flight, npc = flyer.npc;
      C.throwRun(f, dt);
      npc.root.position.x = f.x; npc.root.position.y = f.y; npc.root.position.z = f.z;
      C.flail(npc, f.time, flyer.seed, f);
      if (f.crossed && !flyer.shattered) {
        flyer.shattered = true;
        CROSS.x = f.cx; CROSS.y = f.cy; CROSS.z = f.cz; DIR.x = f.vx; DIR.y = f.vy; DIR.z = f.vz;
        room.glazing.shatter(flyer.id, CROSS, DIR, flyer.seed);
      }
      if (f.done) finishFlyer();
    }
    if (walker.npc && walker.rise > 0) {
      const r = walker.npc.root.position, e = smooth(1 - (walker.rise = Math.max(0, walker.rise - dt)) / RISE);
      r.x = walker.fromX + (walker.toX - walker.fromX) * e; r.y = walker.fromY + (walker.toY - walker.fromY) * e; r.z = walker.fromZ + (walker.toZ - walker.fromZ) * e;
    } else if (walker.npc) {
      const r = walker.npc.root.position, tx = walker.route[walker.i * 2], tz = walker.route[walker.i * 2 + 1], dx = tx - r.x, dz = tz - r.z, d = Math.hypot(dx, dz), step = OUT_SPEED * dt;
      if (d > 1e-4) walker.npc.root.rotation.y = Math.atan2(dx, dz);
      if (d <= step) { r.x = tx; r.z = tz; if (++walker.i >= walker.n) finishWalker(); }
      else { r.x += dx / d * step; r.z += dz / d * step; }
      if (walker.npc) { walker.phase += dt * 7; legs(walker.npc, walker.phase, 0.5); }
    }
    room.glazing.update(dt, !calm && Math.abs(camera.position.x - BL.pokerGlazing.WEST_X) < 16 && Math.abs(camera.position.z) < 14);
  };
  // While carrying, after the camera's frame: where a throw would go, shown on the pane, with the bar's hint.
  const aimStep = () => {
    const C = BL.pokerCarry, cp = camera.position, ct = camera.target, aim = carry.aim;
    let dx = ct.x - cp.x, dy = ct.y - cp.y, dz = ct.z - cp.z;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    DIR.x = dx / l; DIR.y = dy / l; DIR.z = dz / l;
    carry.ready = C.plan(room.glazing.panes(), cp, DIR, carry.spot, aim, blockers);
    carry.hint = AIM_HINTS[aim.reason] || AIM_HINTS.none;
    const pane = aim.pane, shown = !!pane && aim.reason !== "far" && aim.reason !== "blocked";
    if (shown) {
      const g = carry.ready ? marks().ok : marks().no, inX = -pane.nx * 0.08, inZ = -pane.nz * 0.08, T = 0.07, yaw = Math.atan2(-pane.uz, pane.ux);
      for (let k = 0; k < 4; k++) {
        const n = reticle[k], side = k < 2, sgn = k % 2 ? 1 : -1;
        n.visible = true; n.geometry = g; n.rotation.y = yaw;
        n.position.x = pane.cx + inX + (side ? 0 : pane.ux * pane.halfW * sgn); n.position.z = pane.cz + inZ + (side ? 0 : pane.uz * pane.halfW * sgn);
        n.position.y = pane.cy + (side ? pane.halfH * sgn : 0);
        n.scale.x = side ? 2 * pane.halfW : T; n.scale.y = side ? T : 2 * pane.halfH; n.scale.z = T;
      }
      const dot = reticle[4];
      dot.visible = true; dot.geometry = g; dot.rotation.y = yaw;
      dot.position.x = aim.x + inX; dot.position.y = aim.y; dot.position.z = aim.z + inZ;
      dot.scale.x = dot.scale.y = 0.22; dot.scale.z = 0.05;
    } else hideReticle();
    panel.carry(carry.hint, carry.keys, carry.ready);
  };
  // Leaving the room, or anything else that ends the visit mid-carry: nothing left posed, parented, flying or broken.
  const abortCarry = () => {
    if (carry.npc) { carry.npc.root.quaternion = null; dropNode(carry.npc); carry.npc = null; }
    if (scripted() || carry.phase === HOLD) standUp(avatar);
    carry.phase = IDLE; carry.table = carry.seat = -1;
    if (flyer.npc) { flyer.npc.root.quaternion = null; dropNode(flyer.npc); flyer.npc = null; }
    if (walker.npc) { dropNode(walker.npc); walker.npc = null; }
    room.glazing.reset();
  };
  // The music dialog for the program the Ooga hears loudest: the jazz floor's records, or the High Rollers quartet's movements.
  const openCredits = () => {
    panel.openMusic({ jazz: { kind: BL.pokerJazzProgram ? "jazz" : "lounge", tracks: audio.loungeTracks }, classical: { kind: "quartet", tracks: BL.pokerMusicSpace.quartet } },
      audio.nowPlaying, audio.loudest);
  };
  // Whether the visitor's Ooga stands within 1.2 m of a gaming table's edge (they are for watching; the act button there
  // only says so).
  // The cashier (poker-cashier.js): whoever comes to the window with under their free total (`freeTotal`) is topped up to it. A
  // signed-in player's total is the server's to change (`refill`, on their feet); what its answer gave is paid out.
  const CASH_WAIT = 6;
  // (`cashTops`: the server's answers as they asked, so the next is theirs)
  let cashAsked = 0, cashTops = 0, pendingCashier = null;
  // The Arizona Bitcoiners' western tree, standing with the December display: its greeting is read from beside it.
  const nearWesternTree = () => !seated && (seatTable < 0 || holding()) && !!avatar && pilot.player === avatar && salon < 0 && !roofLevel() && !!room.westernTree &&
    BL.pokerWesternTree.near(avatar.root.position.x, avatar.root.position.z, avatar.root.position.y - avatar.baseY);
  const readGreeting = () => hud.openBoard(BL.pokerWesternTree.greetingBoard());
  const nearCashier = () => {
    if (seated || !avatar || pilot.player !== avatar || salon >= 0 || roofLevel()) return null;
    const p = avatar.root.position;
    for (const cashier of room.cashiers) if (cashier.near(p.x, p.z)) return cashier;
    return null;
  };
  const cashierSays = (cashier, line) => { const m = cashier.mouth; fx.sayAt(m.x, m.y, m.z, line, 5); };
  const payOut = (cashier, got) => { const full = freeTotal(); cashier.pay(got); cashierSays(cashier, `Here's ${got.toLocaleString("en-US")}: you're ${got < full ? "back " : ""}up to ${full.toLocaleString("en-US")} chips. Good luck!`); };
  // Why the cashier gives them nothing, said; false when nothing stands in the way.
  const cashierRefuses = cashier => {
    const say = n => n.toLocaleString("en-US"), full = freeTotal();
    showChipTotal();
    if (seatTable >= 0 || chipOut) cashierSays(cashier, "You still have chips at a table. Come back when you've left it.");
    else if (chipRest < 0) cashierSays(cashier, "One moment, I'm counting your chips.");
    else if (chipRest >= full) cashierSays(cashier, `You have ${say(chipRest)} chips. I top players up to ${say(full)} when they drop below it.`);
    else return false;
    return true;
  };
  const useCashier = () => {
    const full = freeTotal(), live = session.live;
    const cashier = nearCashier();
    if (cashAsked || !cashier || cashier.paying) return;
    if (live ? !live.serverDeals : BL.pokerLive.hosted()) { cashierSays(cashier, "One moment, I'm still opening the vault."); return; }
    if (cashierRefuses(cashier)) return;
    if (!live) { const got = full - chipRest; setChips(full); showChipTotal(); payOut(cashier, got); return; }
    try { cashTops = live.tops; live.action("refill"); pendingCashier = cashier; cashAsked = performance.now() / 1000; }
    catch { cashierSays(cashier, "I can't reach the vault. Try again in a moment."); }
  };
  // Settling up (the chip leaderboard's footer, poker-chips-board.js): a signed-in player on their feet pays back the free
  // chips they were given (`settle`, worker/src/games/poker.js), as many as they hold. The footer says how it stands: what is
  // borrowed, what holds it up, and whether the vault answered within SETTLE_WAIT seconds.
  const SETTLE_WAIT = 6;
  let settleAsked = 0, settleWas = 0, settleFailed = false;
  const settling = () => {
    if (!session.live?.serverDeals || chipRest < 0 || chipGiven < 0) return null;
    const why = seatTable >= 0 || blackjack?.seat >= 0 || chipSeat ? "Stand up from your table to settle up." : chipOut ? "Leave your other table to settle up." : "";
    return { owed: chipGiven, rest: chipRest, score: chipRest + chipSeat - chipGiven, why, busy: !!settleAsked, failed: settleFailed };
  };
  const settleUp = () => {
    const live = session.live;
    if (settleAsked || !settling() || settling().why) return;
    settleFailed = false;
    try { settleWas = live.settles; live.action("settle"); settleAsked = performance.now() / 1000; }
    catch { settleFailed = true; }
    chipsBoard.changed();
  };
  const stepSettle = () => {
    const live = session.live, told = !!live && live.settles !== settleWas;
    if (!told && performance.now() / 1000 - settleAsked <= SETTLE_WAIT) return;
    settleAsked = 0; settleFailed = !told;
    showChipTotal(); chipsBoard.changed();
  };
  const stepCashier = () => {
    const live = session.live, told = !!live && live.tops !== cashTops;
    if (!told && performance.now() / 1000 - cashAsked <= CASH_WAIT) return;
    const cashier = pendingCashier;
    cashAsked = 0; pendingCashier = null;
    if (told && live.topped) payOut(cashier, live.topped);
    else if (!cashierRefuses(cashier)) cashierSays(cashier, "I can't reach the vault. Try again in a moment.");
  };
  const nearGame = () => {
    if (seated || !avatar) return false;
    const p = avatar.root.position;
    for (const f of BL.pokerModels.FURNITURE) if (f.kind === "game" && Math.hypot(Math.max(0, Math.abs(p.x - f.x) - f.hx), Math.max(0, Math.abs(p.z - f.z) - f.hz)) <= 1.2) return true;
    return false;
  };
  const nearMusic = () => {
    if (seated || !avatar || !musicPlaque) return false;
    const p = avatar.root.position, m = musicPlaque.position;
    return Math.hypot(p.x - m.x, p.z - m.z) <= 2.2;
  };
  const buildSteps=function* (ctx){
    // Link while the hall builds. The first draw belongs behind the entry curtain.
    ctx.renderer.prepareProjection();
    BL.pokerModels.setLite(ctx.renderer.kind === "canvas2d");
    // The chip pool's bounds sweep every amount: worked out here, a slice at a time, before any table's chips are made.
    yield* BL.pokerChips.limitsSteps({ budget: BL.buildTasks.SLICE_MS, until: 0, work: 0 });
    if (BL.clankerBody?.on) {
      const slice = { until: 0, budget: 20, work: 0 };
      yield* BL.clankerModel.prepareSteps("ape", slice, true);
      yield* BL.clankerDress.outfitSteps("poker", slice);
      yield* BL.clankerDress.outfitSteps("waiter", slice);
      yield* BL.clankerDress.leanSteps("poker", BL.pokerDeal.LEAN, slice);
    }
    preparedBasement=yield* BL.pokerBasement.buildSteps(ctx.renderer);
    preparedTreasury=yield* BL.pokerTreasury.buildSteps(ctx.renderer);
    // The crossing's beam fans, which the hall shows from its first frame, painted here rather than as they are first drawn.
    yield* BL.pokerCrossingModels.prepareSteps({ budget: BL.buildTasks.SLICE_MS, until: 0, work: 0 });
  };
  const enter = (ctx) => { const steps = enterSteps(ctx); while (!steps.next().done); };
  const enterSteps = function* (ctx, boot = false) {
    const slice = { until: performance.now() + 20, budget: 20, work: 0 };
    if(!boot)ctx.renderer.prepareProjection(true);
    renderOpts.blockSky=ctx.pulse;
    pulseSerial=0;
    hallCount=BL.pokerRules.TABLES;
    const deckPlaces=kind=>BL.highRollers.places.filter(q=>q.kind===kind).map(q=>({...q,y:BL.rollerMotion.height}));
    suitePlace={x:1e4,y:-1000,z:1e4}; suiteAt=-1;
    pokerPlaces=BL.pokerModels.TABLES.concat(deckPlaces("poker"),suitePlace); suiteIndex=pokerPlaces.length-1;
    blackjackPlaces=BL.pokerModels.BLACKJACK.concat(deckPlaces("blackjack"));
    voicePlaces=[]; voiceTables=[];
    pokerPlaces.forEach((p,i)=>{ if(i===suiteIndex)return; const id=pokerVoiceId(i); voicePlaces[id]=p; voiceTables[id]=i; });
    blackjackPlaces.forEach((p,i)=>{ const id=blackjackVoiceId(i); voicePlaces[id]=p; voiceTables[id]=i; });
    const flags=new URLSearchParams(location.search),test=flags.get("liftChips");
    const local=["127.0.0.1","localhost","[::1]"].includes(location.hostname);
    liftTestChips=local && flags.has("debug") && flags.get("net")==="0" && (test==="0" || test==="100000")?Number(test):null;
    liftEligible=null;liftCheckAt=liftRequestAt=liftWaitAt=0;localTrip=null;localCall=leftLift=null;clearingLowerDoor=false;
    // The table views wait for the deferred models; nearly overhead, the dealer's side at the bottom, the eye below
    // the ceiling.
    if (!presets["table-1"]) for (let i = 0; i < pokerPlaces.length; i++) {
      const table = pokerPlaces[i], name = `table-${i + 1}`;
      // The view's distance comes in with the table's plan (7.1 m over the full-size table), so the felt fills it as before.
      presets[name] = { yaw: Math.PI, pitch: TABLE_TILT[1], dist: 7.1 * BL.pokerModels.TABLE_K, target: { x: table.x, y: (table.y || 0) + BL.pokerModels.FELT_Y + 0.03, z: table.z } };
      if (i !== suiteIndex) VIEW_NAMES[name] = `Table ${i + 1}`;
    }
    visit++; if (btnSeat) btnSeat.fill(-1); if (btnSlide) for (let k = 6; k < btnSlide.length; k += 7) btnSlide[k] = 1;
    claim = -1; claimSent = false; unclaim = false; ghostSeat = false; retake = false; seated = false; salon = -1; liftRide=null; atClub=false; promenade=false; tubeRise=0; tubeFx=false; crossing=0; doorOpen=0;
    tableView = false; botsHeld = false;
    if (!snapshots) {
      TABLE_N = pokerPlaces.length; CHAIRS = TABLE_N * BL.pokerRules.SEATS; snapshots = new Array(TABLE_N);
      lookSeat = new Int8Array(TABLE_N).fill(-1); lookUntil = new Float64Array(TABLE_N); played = nearPlayed = lastPlayed = -1;
      holeDealing = new Uint8Array(TABLE_N); botUntil = new Float64Array(TABLE_N); botFor = new Float64Array(TABLE_N); botPot = new Float64Array(TABLE_N); botPlan = new Array(TABLE_N).fill(null);
      nextHand = new Float64Array(TABLE_N); completed = new Int32Array(TABLE_N); humanAt = new Uint8Array(TABLE_N);
      btnSlide = new Float32Array(TABLE_N * 7); btnSeat = new Int8Array(TABLE_N); btnStraight = new Uint8Array(TABLE_N);
      staged = new Array(TABLE_N).fill(null); stagedKey = new Float64Array(TABLE_N).fill(-1); shownList = new Array(TABLE_N).fill(null); histWas = new Array(TABLE_N).fill(null); resultIds = new Array(TABLE_N).fill(null); shownStage = 0;
    }
    owner = new Array(CHAIRS).fill(null); lastOwner = new Array(CHAIRS).fill(null); lastBody = new Array(CHAIRS).fill(null);
    presenceInput = { tables: pokerPlaces, seats: BL.pokerModels.SEATS, remotes: BL.net.remotes, zone: null, live: false, heroId: null, followed: -1, seatOf, npcIdle: (t, j) => !guests() && !npcPlays(t, j) };
    sat = new Uint8Array(CHAIRS); arriving = new Float64Array(CHAIRS);
    joinAt = new Float64Array(CHAIRS); floorAt = new Uint8Array(CHAIRS); noteCode = new Uint8Array(CHAIRS); noteText = new Array(CHAIRS).fill(""); claimedBy = new Array(CHAIRS).fill(""); playerTraits.clear();
    stopSeatUpdates = BL.characterLive?.subscribe(refreshSeats);
    emoteBy = new Array(CHAIRS).fill(null); emoteEmoji = new Array(CHAIRS).fill(""); emoteTime = new Float32Array(CHAIRS); emoteCount = new Int32Array(CHAIRS);
    gestureKind = new Uint8Array(CHAIRS); gestureT = new Float32Array(CHAIRS); shownChair = new Int16Array(9).fill(-1); shownCount = new Int32Array(9); heroChair = -1;
    nearTable = new Uint8Array(TABLE_N); lifted = new Float32Array(CHAIRS); liftE = new Float32Array(CHAIRS * 2); flatGeo = new Array(CHAIRS * 2).fill(null); bentGeo = new Array(CHAIRS * 2).fill(null);
    allInT = new Float32Array(CHAIRS).fill(-1); betIdle = new Float32Array(CHAIRS).fill(BET_GONE); remotePeek = new Float32Array(CHAIRS); remotePosed = new Uint8Array(CHAIRS); remoteHead = new Float32Array(CHAIRS * 2); peekK = 0; peekPosed = false;
    const chairs = BL.pokerModels.SEATS;
    tells = BL.pokerTells.create(pokerPlaces, chairs); tellViews = pokerPlaces.map(() => BL.pokerTells.makeView(chairs));
    tellFresh = new Uint8Array(pokerPlaces.length); tellsOn = true; botUntil.fill(0); botFor.fill(-1); botPot.fill(-1); botPlan.fill(null); preAction = null;
    motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
    motionChanged(); motionPreference.addEventListener("change",motionChanged);
    dealerLag = new Float64Array(TABLE_N + blackjackPlaces.length);
    compactFloor = matchMedia("(max-width: 720px), (pointer: coarse)"); coarsePointer = matchMedia("(pointer: coarse)");
    for (let j = 0; j < 9; j++) for (let s = 0; s < 9; s++) { const a = Math.atan2(chairs[s].x - chairs[j].x, chairs[s].z - chairs[j].z) - chairs[j].yaw; LOOK_YAW[j * 9 + s] = Math.atan2(Math.sin(a), Math.cos(a)); }
    // A seat held while away (held-seat.js): the table to follow, and Sit back's wish to sit down in it.
    // A chair the server kept since their last page went (`chair`) is sat back down in as the scene opens.
    const heldBack = BL.heldSeat.home(), chair = heldBack?.chair, pokerChair = chair?.kind === "poker" ? chair.table : -1;
    sitBackWanted = !!heldBack?.sitBack || pokerChair >= 0; backTo = chair?.kind === "blackjack" ? chair.table : -1; backFor = 20;
    game = ctx.game; world = ctx.world; go = ctx.go; renderer = ctx.renderer; crowdTimer = 0; leaving = false; timer = 0; HERO = "local-player"; connecting = false;
    // The secret way's tube comes up in Cold Storage only while its lock is open; otherwise the visitor walks in as ever.
    const tubeStart = ctx.place === "cold-storage" && game.coldStorageOpen();
    const loungeStart = ctx.from === null && new URLSearchParams(location.search).get("room") === "lounge";
    session = world.poker || (world.poker = { tables: Array.from({ length: TABLE_N }, () => BL.pokerRules.create({ racks: true, draw: true })), selected: 0, pendingStand: false });
    if (!session.autoDeal) session.autoDeal = new Array(TABLE_N).fill(true);
    // The practice tables whose dealing stopped because the visitor ran out of chips: a refill there deals on.
    if (!session.bustStop) session.bustStop = new Uint8Array(TABLE_N);
    // A refill asked for while a practice table plays a hand on without the visitor, for its next deal.
    if (!session.refillNext) session.refillNext = new Uint8Array(TABLE_N);
    // The practice tables' clock (poker-rules.js `tick`), seconds that stand still while practice is paused or away.
    if (!(session.clock >= 0)) session.clock = 0;
    // Each practice table's own clock (`tick`), which runs only while it is the table in play (`playedTable`), so a hand
    // left standing at a table out of play takes up where it stood, nobody's turn run out meanwhile.
    if (!session.clocks) session.clocks = new Float64Array(TABLE_N).fill(session.clock);
    // The rules the visitor chose for the practice table they sit at (`hostPractice`), as a hosted table's host does:
    // null at a table of computer opponents alone.
    if (!session.rules) session.rules = new Array(TABLE_N).fill(null);
    session.paused = !!session.paused; soundTable = refilledFor = -1; nextHand.fill(5); completed.fill(0); shownCountdown = null; humanAt.fill(0); quickWait = -1;
    // Every table nobody plays at is pre-seated with its computer opponents, between hands (a paused practice is left
    // as it was), and deals itself, the first deals a second and a half apart.
    if (!session.paused) for (let i = 0; i < TABLE_N; i++) {
      const t = session.tables[i];
      if (i === suiteIndex || t.playing || t.snapshot().seats.some(p => p && !p.bot)) continue;
      BL.pokerCarry.preseat(t, i);
      if(i>=hallCount){
        const R=BL.pokerRules, stack=R.HIGH_STACKS[0];
        t.setStack(stack);t.setBlinds(...R.HIGH_BLINDS[0]);
        for(const p of t.snapshot().seats)if(p?.bot)t.rebuy(p.id,stack);
      }
      session.autoDeal[i] = true; nextHand[i] = 5 + 1.5 * i;
      warmTableHand(i);
    }
    const C = BL.pokerCarry;
    carry = { phase: IDLE, table: -1, seat: -1, npc: null, npcH: 0, seed: 0, t: 0, time: 0, walk: 0, elapsed: 0,
      route: new Float32Array(48), n: 0, i: 0, seatX: 0, seatY: 0, seatZ: 0, fromX: 0, fromZ: 0, qSeat: BL.math.quat.create(), q: BL.math.quat.create(),
      pose: C.createPose(), spot: C.createCarried(), aim: C.createAim(), rel: C.createAim(), point: { x: 0, y: 0, z: 0 }, pane: null, paneId: -1,
      ready: false, hint: "", keys: matchMedia("(pointer: coarse)").matches ? "Drag to aim. Throw, or Put down to let go." : "Aim with the camera · Space or Throw throws · Esc puts down" };
    flyer = { npc: null, flight: C.createFlight(), id: -1, seed: 0, shattered: false };
    walker = { npc: null, route: new Float32Array(48), n: 0, i: 0, phase: 0, rise: 0, back: false, fromX: 0, fromY: 0, fromZ: 0, toX: 0, toY: 0, toZ: 0 };
    returns = new Float64Array(RETURN_SLOTS).fill(Infinity); cleared = new Uint8Array(CHAIRS); shownTrack = null; shownMusic = "jazz";
    selected = session.selected === suiteIndex ? 0 : session.selected; pendingStand = session.pendingStand;
    seatTable = session.tables.findIndex(t => t.snapshot().seats.some(s => s?.id === HERO));
    if (seatTable >= 0) selected = seatTable;
    else if (pokerChair >= 0) selected = pokerChair;
    else if (heldBack && heldBack.table >= 0 && heldBack.table < TABLE_N && heldBack.table !== suiteIndex) selected = heldBack.table;
    // A seat kept at a table wins over the tube, as the arrival below has it: only an Ooga coming up the tube skips both.
    const tubeArrival = tubeStart && seatTable < 0;
    if (!tubeArrival && (ctx.from === "bifrost" || !game.state.emberDen.visits)) game.recordDen("visit");
    root = S.createNode(); camera = S.createCamera({ fov: 55, near: 0.2, far: FAR });
    // (the Ember Den tab stands open from the door, so Escape is the room's unless the visitor is in the panel)
    hud = BL.hud.create({ signal: ctx.signal, roster: BL.contributors.activeRoster, escapeHeld: () => BL.sheet.visible(document.getElementById("poker-panel")) });
    rollerWarning=document.getElementById("roller-warning");rollerWarning.hidden=true;warningSeconds=-1;soloGuards=null;
    tablePrompt=document.querySelector('[data-poker="approach"]');tablePrompt.hidden=true;
    tableQuestion=document.getElementById("poker-approach-title");offeredChair=offeredTable=-1;watching=false;
    tableSit=tablePrompt.querySelector('[data-poker-action="sit-chair"]');tableWatch=tablePrompt.querySelector('[data-poker-action="watch-near"]');wantTerracePack=true;
    const hooks = {};
    input = BL.interact.create({ canvas: ctx.canvas, renderer: ctx.renderer, camera, hooks });
    pilot = BL.pilot.create({ onPlayerAction: () => journey?.moving ? journey.use() : liftAction(), renderer: ctx.renderer, canvas: ctx.canvas, camera, hud, presets, landing: "entrance", pitch: [-0.1, 1.3], dist: [3, 32],
      fixedFollow: () => galleryLifts?.moving,
      follow: { y: 0.9, min: 3, max: 7, pitch: [0.25, 0.8] },
      clampTarget, clampCamera, observeOrbit: constrainOrbit, jetpackStatus, ceilingAt: (x,z,feet,cave) => salon===0 ? chapelCeiling(x,z,0) : salon===1 ? currentSalon().y+currentSalon().h-.2 : undergroundCeiling(x,z,feet,cave), coarse: matchMedia("(pointer: coarse)").matches, mayPossess,
      close: { eyeHeight: 1.1, eyeRatio: 0.95, eyeForward: 0.16, pitch: [-1.35, 1.35], trailingDist: 4, orbitDist: 5, maxStep: 0.6, groundAt: ground } });
    Object.assign(hooks, pilot.hooks, {
      onOrbit:(dx,dy)=>{
        if (blackjack?.active) { blackjack.orbit(dx,dy); return; }
        // Seated in 3D a drag looks round from the chair (never an action). In first person the view goes the way of
        // the drag (left looks left, up looks up); in third person the drag turns the camera round the chair, as an orbit does.
        if(in3d()){cancelChairTap();const way=seatView==="first"?-1:1;seatYaw=clamp(seatYaw-way*dx*.004,-2.4,2.4);seatPitch=clamp(seatPitch+way*dy*.004,-.95,.52);return;}
        if (tableView && pilot.looking && !panel.focused) { pilot.turnLook(dx,dy,TABLE_TILT[0],TABLE_TILT[1]); hud.fadeDetachedName(); return; }
        pilot.hooks.onOrbit(dx,dy);
      },
      onZoom: (factor, ...rest) => {
        if (!tableView || panel.focused) { pilot.hooks.onZoom(factor, ...rest); return; }
        tableZoomTo = clamp(tableZoomTo * factor, TABLE_NEAR, TABLE_FAR); hud.fadeDetachedName();
      },
      onHover: (hit, p) => { if(blackjack?.active)return;
        if(hit?.owner.kind==="galleryLift"){
          const b=hit.owner;
          hud.tooltip.show(b.label,p.x,p.y);return;
        }
        if(hit?.owner.kind==="vaultIce"){hud.tooltip.show(typeof hit.owner.action==="object"?"Inspect epoch":hit.owner.action==="genesis"?"Genesis Block 0":hit.owner.action==="lock"?"Read the time lock":hit.owner.action==="replay"?"Replay block "+room.hall.iceChain.heightAt(0):"Genesis Vault",p.x,p.y);return;} if ((salon < 0 || roofLevel()) && hit?.owner.kind === "blackjack") { hud.tooltip.show((blackjackPlaces[hit.owner.index].label || "Blackjack " + (hit.owner.index + 1)) + (!pilot.player || besideBlackjack(hit.owner.index) ? " · select to see it up close" : " · walk up to see it up close"), p.x, p.y); return; } if(salon===0){hud.tooltip.hide();return;} if(hit?.owner.kind==="western-tree"){hud.tooltip.show("Read this merry message",p.x,p.y);return;} if(hit?.owner.kind==="spectatorSeat") { if(avatar.camp.seat?.place?.node===hit.node)hud.tooltip.show("Stand up",p.x,p.y); else if(nearbyVisitorSeat(hit.node))hud.tooltip.show("Sit · "+hit.owner.label,p.x,p.y); else hud.tooltip.hide(); } else if(hit?.owner.kind==="booth" && salon<0)hud.tooltip.show(avatar.camp.seat?.kind==="booth"?"Stand up":"Sit in the booth",p.x,p.y); else if (hit?.owner.kind === "portrait") hud.tooltip.show("Take a moon portrait",p.x,p.y); else if (hit?.owner.kind === "telescope") hud.tooltip.show("Look through the telescope", p.x, p.y); else if (hit?.owner.kind === "salon" && doorAvailable(hit.owner.index)) hud.tooltip.show(doorHint(hit.owner.index), p.x, p.y); else if (salon >= 0 && !(hit?.owner.kind === "poker" && onGamingFloor(hit.owner.index))) hud.tooltip.hide(); else if (hit?.owner.kind === "poker" && seated) hud.tooltip.hide(); else if (hit?.owner.kind === "poker") hud.tooltip.show(`Table ${hit.owner.index + 1} · ${!pilot.player ? "select to watch" : pokerCloseUp(hit.owner.index) ? "select to see it up close" : "walk up to a chair"}`, p.x, p.y); else if (hit?.owner.kind === "placard") hud.tooltip.show(BL.pokerStatues.tip(hit.owner.index), p.x, p.y); else if (hit?.owner.kind === "music") hud.tooltip.show("Lounge music · select for credits", p.x, p.y); else if (hit?.owner.kind === "game") hud.tooltip.show(BL.pokerGames.TOOLTIP[BL.pokerModels.GAMES[hit.owner.index].kind], p.x, p.y); else hud.tooltip.hide(); },
      onTap: (hit, p) => {
        if (blackjack?.active) return;
        if(hit?.owner.kind==="slot"){
          const seat=nearbyVisitorSeat(hit.owner.chair);
          if(seat)sitOnFurniture(seat);else hud.toast("Walk up to a free chair");
          return;
        }
        if(hit?.owner.kind==="galleryLift"){
          if(salon<0 && !leaving && !seated && seatTable<0 && !panel.focused && carry.phase===IDLE)
            galleryLifts.press(hit.owner);
          return;
        }
        if(hit?.owner.kind==="quantumPad"){
          const feet=avatar.root.position;
          if(pilot.player===avatar && salon<0 && !leaving && !seated && seatTable<0 && !panel.focused && carry.phase===IDLE)
            basement.quantum.use(pilot,feet.x,feet.y-avatar.baseY,feet.z,hit.owner.side);
          return;
        }
        // Looking straight down at the press, the player's body can catch
        // the tap. Match hover's view through it for the replay control.
        if (hit?.owner.cave && hit.owner.cave === hooks.hoverIgnore()) {
          const pad = input.pick(p.x, p.y, hit.owner.cave);
          if (pad?.owner.kind === "vaultIce" && pad.owner.action === "replay") hit = pad;
        }
        if (hit?.owner.kind === "blackjack") { if (!pilot.player || besideBlackjack(hit.owner.index)) blackjack.open(hit.owner.index, hit.owner.seat ?? -1); else hud.toast("Walk up to this table to see it up close."); return; } if(liftRide || bolt>=0)return; if(hit?.owner.kind==="loungePack"){if(BL.offlineLoungePack)chooseLoungePack();return;} if(hit?.owner.kind==="chapelDoor"){hud.toast("The cathedral doors · walk up to them to go back out to the bridge");return;} if(hit?.owner.kind==="vaultIce"){useIce(hit.owner.action);return;} if(hit?.owner.kind==="western-tree"){readGreeting();return;} if(hit?.owner.kind==="spectatorSeat")tapFurniture(hit.node); else if(hit?.owner.kind==="booth" && salon<0)sitAtBooth(hit.owner.seat); else if(hit?.owner.kind==="landscape" && salon===0) salons.heirlooms.open(hit.owner.prop,pilot); else if(hit?.owner.kind==="heirloom") useHeirloom(hit.owner.prop); else if(hit?.owner.kind==="loungeChair") sitLounge(hit.owner.chair); else if(hit?.owner.kind === "portrait") usePhoto(); else if (hit?.owner.kind === "telescope") useScope(); else if (hit?.owner.kind === "salon") { const i=hit.owner.index; if(i===2 || i===5 || i===6)useDoor(i); else hud.toast("Walk up to the door and use Action."); } else if (hit?.owner.kind === "poker" && onGamingFloor(hit.owner.index)) pickFloorTable(hit.owner.index); else if (salon >= 0) return; else if (hit?.owner.kind === "placard") openPlacard(hit.owner.index); else if (hit?.owner.kind === "music") openCredits(); else if (hit?.owner.kind === "poker-exit") exitHint(); else if (hit?.owner.kind === "game") hud.toast(BL.pokerGames.WATCH_ONLY); else if (hit?.owner.kind === "cashier") { if (nearCashier() === hit.owner.cashier) useCashier(); else hud.toast("Cashier · walk up to the window."); } }
    });
    hud.setDestinations(Object.keys(MAP_NAMES), VIEW_NAMES);
    basementArea="";hud.setAreaLabel("Ember Den");
    const presetView = name => {
      if (liftRide || salon >= 0 && !roofLevel() || leaving || panel.focused || seatTable >= 0 && !pendingStand || !VIEW_NAMES[name] || !presets[name]) return false;
      lookAt(name);
      return true;
    };
    hud.onAction((a, v) => { if(a==="act" && liftAction())return; if (a === "chips-total" && blackjack?.active) return tellChips(); if (blackjack?.active) return; if(liftRide || tubeRise>0 || bolt>=0 || htlcHud.shown)return; if (a === "jetpack-toggle") toggleTerracePack(); else if (a === "chips-total") tellChips(); else if (a === "leave") exitHint(); else if (a === "reset-view") pilot.resetCamera(); else if (a === "act") { if (carry.phase === HOLD) throwNow(); else if (blackjack?.approach(true)) return; else if (facedChair() >= 0) action("sit-chair"); else if (!scripted()) pilot.action(); } else if (a === "mode-preset") return presetView(v); else if (a.startsWith("mode-")) modeAction(a); });
    fx = BL.fx.create({ root, renderOpts, particleReserve: 10, input, hooks, hud, game: ctx.game, world, renderer: ctx.renderer, camera, overlay: ctx.overlay, tickerAt: { x: 0, y: 5, z: -34 } });
    // Canvas 2D paints every face on the CPU, so it gets a lighter set of the same fittings.
    BL.pokerModels.setLite(ctx.renderer.kind === "canvas2d");
    yield* BL.buildTasks.pause(slice);
    room = yield* BL.pokerModels.roomSteps(undefined, slice);
    // A render-only parent keeps the hall clock, music and occupants running
    // when the rider turns away from the building.
    room.building = S.createNode();
    S.addChild(root, room.building); S.addChild(room.building, room.root);
    room.occupants = S.createNode();
    S.addChild(room.root, room.occupants);
    yield* BL.buildTasks.pause(slice);
    jazzBand = BL.pokerJazz.build(room.occupants, ctx.renderer.kind === "canvas2d");
    // The hall's side outside the hall's own root (the terrace and its telescope, the weather, the mirror arch, the
    // plaques, markers and gloss) hangs under one node as it is built, hidden with the hall once the fog has
    // closed behind the walker. Only the scene's own decor goes there: what shared systems hang on the root (the crew's
    // pets, sleep weapons, breath and bullets, the fx pools, other players) and the sky stay on the root.
    hallSide = S.createNode(); hallHidden = false; S.addChild(root, hallSide);
    // The card backs' geometry, which a face shown for a peek or a showdown gives back; one turn marker a table.
    backGeo = room.tables[0].backs[0].children[0].geometry;
    markers = pokerPlaces.map(() => { const n = S.createNode({ geometry: markGeometry("other"), sightHidden: true }); n.visible = false; S.addChild(hallSide, n); return n; });

    const registerLounge=(heirlooms,landscapes,chairs,entry)=>{
      // A virtual mount above the chapel uses the terrace's optics and camera restore.
      const chapelScope={station:{x:BL.pokerCrossing.CHAPEL_Z,y:52,z:0},yaw:S.createNode(),pitch:S.createNode()};
      heirlooms.setObservatory(()=>telescope.open(chapelScope));
      // Tabletop objects within reach take precedence over the player’s body pick spheres (priority 1).
      heirlooms.items.forEach(prop=>{
        const owner={kind:"heirloom",prop,get priority(){return heirloomInReach(prop)?2:0;}};
        input.add(prop.node,owner);targets.push(prop.node);
        if(prop.extraTarget){input.add(prop.extraTarget,owner);targets.push(prop.extraTarget);}
      });
      for(const prop of landscapes){
        // An upward ray from the chaise starts inside its broad pick sphere.
        input.add(prop.node,{kind:"landscape",prop,priority:1.5,pickRay:ray=>salon===0?prop.pickRay(chapelRay(ray)):Infinity});targets.push(prop.node);
      }
      chairs.forEach(chair=>{input.add(chair,{kind:"loungeChair",chair});targets.push(chair);});
      // The doors open to a walker; a tap on them from inside says so.
      input.add(entry.target,{kind:"chapelDoor",pickRay:ray=>salon===0?entry.pickRay(chapelRay(ray)):Infinity});targets.push(entry.target);
    };
    // Satoshi's cloth takes too long to paint as it comes into view: painted with the hall, up at once, its canvas then rests.
    ctx.renderer.prepareGeometry(BL.pokerModels.geometry().eras[0].felt,true);
    yield* BL.buildTasks.pause(slice);
    treasury=preparedTreasury;preparedTreasury=null;
    yield* BL.buildTasks.pause(slice);
    // Populate the racks before the first draw. Later updates still follow chain revisions.
    treasury.glacier.label(room.hall.iceChain);
    yield* BL.buildTasks.pause(slice);
    salons = yield* BL.pokerSalons.buildSteps(ctx.renderer.kind === "canvas2d", treasury.furnishings, game.state.emberDen,registerLounge,ctx.renderer.prepareGeometry,slice,ctx.renderer.prepareGeometrySteps); S.addChild(root, salons.root);
    if(ctx.renderer.kind==="canvas2d")renderOpts.canvasSolids=BL.pokerConcertCanvas.deck();
    renderOpts.iceAt=p=>basement && (basement.visible || p.y<=BL.pokerGalleryLifts.soffit)?basement.iceAt(p,treasury.iceGrain):
      treasury.iceAt(p) || salons.high.bear.iceAt(p,treasury.iceGrain);
    // The private rooms' table: its chips, cards, chairs and the cloth's markings, over the room's own rail (poker-suite-art.js), dealt by
    // whoever holds the button, so it has no dealer of its own.
    const kit=BL.pokerModels.geometry(), suiteTable=BL.pokerModels.buildTable(hallSide,suitePlace,suiteIndex,kit,{rim:kit.rim,felt:kit.felt},undefined,undefined,"players");
    suiteTable.highRoller=true; suiteTable.root.visible=false;
    for(const n of [suiteTable.base,suiteTable.top,suiteTable.rim,suiteTable.felt,suiteTable.label,suiteTable.stand])n.visible=false;
    gameTables=room.tables.concat(salons.high.poker,suiteTable);
    yield* BL.buildTasks.pause(slice);
    chips = BL.pokerChips.create(gameTables, ctx.renderer.kind === "canvas2d"); sortPosed = new Uint8Array(CHAIRS);
    shuffle = BL.pokerChipShuffle.create({ chips: chips.tables, places: pokerPlaces, sound: (kind, level, pan) => panel.tableSound(kind, 1, level, pan) });
    shuffleMine = shuffleOn = false; shuffleClock = 0; shuffleAsked = -Infinity; shuffleBy = new Array(CHAIRS).fill(null); ctx.canvas.addEventListener("pointerdown", onShufflePress); ctx.canvas.addEventListener("pointerdown", onChairDown); ctx.canvas.addEventListener("pointerup", onChairUp);
    ctx.canvas.addEventListener("pointercancel", cancelChairTap);
    for (const t of gameTables) t.deal.register();
    rollerBeam = BL.sleepBeam ? BL.sleepBeam.create({ root, capacity: 4 }) : null;
    const shard = BL.pokerGlazing.parts(ctx.renderer.kind === "canvas2d").shard;
    if (shard) for (let i = 0; i < SHARDS; i++) { const n = S.createNode({ geometry: shard, visible: false, sightHidden: true }); n.quaternion = BL.math.quat.create(); S.addChild(root, n); shardNodes.push(n); }
    // The bridge from the west walkway out to the chapel's island, and the fog bank over its far part: on the scene's
    // root, out of the hall's room, so they stand while the fog hides the hall.
    crossingBridge = BL.pokerCrossingModels.bridge(ctx.renderer.kind === "canvas2d", room.hall.channel, renderer.quality); S.addChild(root, crossingBridge.root);
    if(crossingBridge.polish && !BL.pokerMarble.compact())S.addChild(root,crossingBridge.polish);
    crossingBridge.island=S.createNode({geometry:BL.pokerLoungeExterior.distant(),
      position:{x:BL.pokerCrossing.X,y:.08,z:BL.pokerCrossing.CHAPEL_Z},sightHidden:true});
    S.addChild(crossingBridge.root,crossingBridge.island);
    // The cradle roots grip the far deck from below, so they hang under it and show with it (from ENTER), not with the
    // island at SWAP, when the walker stands over them.
    { const h = BL.pokerRoots.build(ctx.renderer.kind === "canvas2d"); crossingBridge.cradle = S.createNode(); S.addChild(crossingBridge.far, crossingBridge.cradle);
      for (const g of [h.cradle, h.cradleNodules]) S.addChild(crossingBridge.cradle, S.createNode({ geometry: g })); }
    bankTier = ""; buildBank();
    { const g = BL.pokerCrossingModels.FOG_RGB; bankFog[0] = g[0] / 255; bankFog[1] = g[1] / 255; bankFog[2] = g[2] / 255; }
    // The offline edition opens the chapel only once its art is chosen: until then a rope closes the landing, and a
    // plaque on the bridge head's kerb, tapped or used with Action, asks for lounge.roompack.
    packGate = packControl = null;
    if (BL.offlineLoungePack) {
      const C = BL.pokerCrossing, M = BL.models;
      packGate = S.createNode({ geometry: M.merge(M.box({ w: 2 * C.HALF, h: .07, d: .07, color: "#7a1f1c", offset: { x: 0, y: .9, z: 0 } }),
        ...[-1, 1].map(s => M.box({ w: .1, h: .95, d: .1, color: "#c8a45f", offset: { x: s * (C.HALF - .05), y: .475, z: 0 } }))),
        position: { x: C.X, y: C.DECK_Y, z: C.LAND_Z + 1 } });
      packControl = S.createNode({ geometry: BL.pokerStatues.wordPlate("Chapel art"), position: { x: C.X + C.HALF + .12, y: C.DECK_Y + .9, z: C.HEAD_Z - 1 }, rotation: { x: 0, y: -Math.PI / 2, z: 0 } });
      S.addChild(crossingBridge.far, packGate); S.addChild(crossingBridge.root, packControl); input.add(packControl, { kind: "loungePack" }); targets.push(packControl);
    }
    const seatNodes = new Set();
    for (const seat of [...room.wallSeats, ...salons.roofSeats, ...crossingBridge.seats, ...preparedBasement.balconySeats, ...preparedBasement.loungeSeats]) {
      if (seatNodes.has(seat.node)) continue;
      seatNodes.add(seat.node);
      input.add(seat.node, { kind: "spectatorSeat", label: seat.label }); targets.push(seat.node);
    }
    yield* BL.buildTasks.pause(slice);
    blockLight = BL.pokerBlockLight.create(room);
    evening = BL.pokerBlockLight.evening(room, renderer.kind === "canvas2d");
    floorEvents = floorLife();
    procession = BL.pokerBlockLight.procession(crossingBridge.lanterns, room.glazing.crowns, salons);
    const mechanism=room.hall.mechanism;
    input.add(mechanism.body,{kind:"vaultIce",action:"lock",pickRay:mechanism.pickRay});
    targets.push(mechanism.body);
    for(const {node,action,pickRay} of treasury.glacier.controls){
      input.add(node,{kind:"vaultIce",action,pickRay});targets.push(node);
    }
    const parcel=room.hall.iceChain.parcel.node;
    input.add(parcel,{kind:"vaultIce",action:"replay"});targets.push(parcel);
    for(const n of [treasury.glacier.plaque,treasury.glacier.seal]){
      input.add(n,{kind:"vaultIce",action:"genesis"});targets.push(n);
    }
    const archiveTarget=(n,rack,level)=>{
      input.add(n,{kind:"vaultIce",action:{rack,level}});targets.push(n);
    };
    treasury.glacier.racks.forEach((column,rack)=>{
      archiveTarget(column.plaque,rack,0);
      column.items.forEach((item,level)=>archiveTarget(item.node,rack,level));
    });
    salons.targets.forEach((n, index) => { if(index===1 || index===4)return; input.add(n, { kind: "salon", index }); targets.push(n); });
    if (!world.htlc) world.htlc = { solved: false };
    bolt = -1; iceShards();
    htlcHud = BL.pokerHud.htlc(hud, BL.pokerIce.HTLC.hash, { check: submitHtlc, pay: payHtlc, closed: htlcClosed });
    factoryReady = BL.doorReady.create({ code: "factory-scene", scope: "factory" });
    cosmos = Themes.hang({ canvas: ctx.renderer.kind === "canvas2d", sparse: ctx.renderer.kind === "canvas2d" || ctx.renderer.quality === "low" });
    EAR.blackHole = cosmos.parts.blackHole.center;
    yield* BL.buildTasks.pause(slice);
    const terrace = BL.pokerTerrace.build(ctx.renderer.kind === "canvas2d");
    // The basin (poker-aquarium.js) is the only water, under the near bridge; it stays on the root, out of the hall's side.
    basement=preparedBasement; preparedBasement=null;
    for(const tower of basement.slots)for(const node of [tower.frame,tower.face]){
      input.add(node,{kind:"slot",chair:tower.seat.node});targets.push(node);
    }
    basement.ceiling.bind(room.hall.channel);
    renderOpts.summitZ=BL.pokerAquarium.summitZ;
    basement.updateCrater=basement.volcano.bind(basement.volcanoRoot,room.hall.channel,camera);
    for(const {node,side,pickRay} of basement.quantum.pads){
      input.add(node,{kind:"quantumPad",side,priority:2,pickRay:ray=>{
        const p=avatar.root.position;
        return pilot.player===avatar && basement.quantum.near(p.x,p.y-avatar.baseY,p.z,side)?pickRay(ray):Infinity;
      }});
      targets.push(node);
    }
    suiteVisit=BL.pokerSuites.create(basement,hud,q=>{
      pilot.navigate({position:{x:q.px-q.dx*1.5,y:q.y,z:q.pz-q.dz*1.5},yaw:q.yaw,pitch:.18,dist:4,keepView:true});
    },ctx.place,()=>seatTable<0 && session.live?.connected && session.live.table===suiteIndex && !suiteOpen()?session.live.setup:null);
    S.addChild(terrace.root,treasury.root,treasury.glacier.vista);
    terraceScope=terrace; basement.visible=basement.exterior.visible=false;
    S.addChild(terrace.root,basement,basement.exterior);
    // The caldera belongs to the shared bay, visible from both ends of the crossing.
    S.addChild(root,basement.volcanoRoot);
    S.addChild(basement.exterior,treasury.glacier.submerged);
    S.addChild(hallSide, terrace.root); S.addChild(root, room.hall.aquarium.root);
    for(const {node,seat} of terrace.seatNodes){input.add(node,{kind:"booth",seat});targets.push(node);}
    weather=BL.pokerClub.weather(hallSide,ctx.renderer.kind==="canvas2d");
    const portrait=BL.pokerClub.portraitCourt(terrace.root,ctx.renderer.kind==="canvas2d");
    input.add(portrait,{kind:"portrait"});targets.push(portrait);
    photo=BL.pokerPhoto.create(camera,pilot,document.getElementById("scene"),portrait);
    updateWall=BL.pokerClub.fameWall(terrace.root);shownWins=shownPoker=null;nextMorningCheck=0;
    input.add(terrace.target, { kind: "telescope" }); targets.push(terrace.target);
    telescope = BL.pokerTelescope.create(camera, pilot, terrace, cosmos.parts.planets.find(p => p.key === "giant").node, cosmos.parts.blackHole);
    for (let i = 0; i < suiteIndex; i++) { input.add(gameTables[i].top, { kind: "poker", index: i }); targets.push(gameTables[i].top); }
    for (const d of basement.suiteDoors) { input.add(d.table, { kind: "poker", index: suiteIndex }); targets.push(d.table); }
    for (const p of room.statues.plaques) { input.add(p.node, { kind: "placard", index: p.index }); targets.push(p.node); }
    const blackjackModels = room.blackjack.concat(salons.high.blackjack);
    blackjackModels.forEach((t, index) => {
      input.add(t.body, { kind: "blackjack", index }); targets.push(t.body);
      t.chairs.forEach((n, seat) => { input.add(n, { kind: "blackjack", index, seat }); targets.push(n); });
    });
    for (const t of room.games.tables) { input.add(t.body, { kind: "game", index: t.index }); targets.push(t.body); }
    if (room.westernTree) { input.add(room.westernTree.greeting, { kind: "western-tree" }); targets.push(room.westernTree.greeting); }
    for (const cashier of room.cashiers) {
      const face = cashier.agent.visualHead?.geometry ? cashier.agent.visualHead : cashier.agent.parts.torso;
      input.add(face, { kind: "cashier", cashier }); targets.push(face);
    }
    // What a throw's line must clear besides the glass's own columns, mirror and sign: the bar's two wings and the cage.
    blockers = [...room.glazing.blockers(), ...BL.pokerModels.FURNITURE.filter(f => f.kind === "bar" || f.kind === "cage").map(f => Object.freeze(BL.pokerCarry.box(f.x - f.hx, f.x + f.hx, 0, 3.2, f.z - f.hz, f.z + f.hz)))];
    reticle = Array.from({ length: 5 }, () => { const n = S.createNode({ geometry: marks().ok, sightHidden: true }); n.visible = false; S.addChild(hallSide, n); return n; });
    // The lounge music's brass plate on the front of the east bar, by its inner end: a tap, or the act button
    // beside it, opens the credits. It stands inside the bar's walk block, so it blocks nobody.
    const bar = BL.pokerModels.FURNITURE.find(f => f.kind === "bar" && f.x > 0);
    musicPlaque = S.createNode({ geometry: BL.pokerStatues.wordPlate("Music"), position: { x: bar.x - bar.hx + 1.2, y: 0.62, z: bar.z + bar.hz + 0.02 } });
    S.addChild(hallSide, musicPlaque); input.add(musicPlaque, { kind: "music" }); targets.push(musicPlaque);
    // The return mirror is set into the far wall, facing down the central aisle.
    yield* BL.buildTasks.pause(slice);
    const BM = BL.bifrostModels, face = BM.mirror(4), portalZ = BL.pokerModels.PORTAL_Z;
    const frame = S.createNode({ position: { x: 0, y: 0, z: portalZ }, rotation: { x: 0, y: Math.PI, z: 0 } });
    const stone = S.createNode({ geometry: BM.archStone() });
    const glass = S.createNode({ geometry: face.glass, position: { x: 0, y: 0, z: -BM.MIRROR_Z }, sightHidden: true, rippleTint: [0.3, 0.62, 1] });
    const board = BL.pokerTerrace.entranceSign("BIFROST");
    board.position.y = BL.pokerGlazing.BOARD_Y;
    board.position.z = portalZ - BL.pokerGlazing.BOARD_Z;
    const doorGuards=[-1,1].map(side=>BL.pokerCrowdModels.houseAgent(hallSide,side*(BM.WINDOW.halfW+BM.FRAME.band-.22),
      portalZ-BM.FRAME.front-.65,Math.PI+side*.16,true));
    S.addChild(frame, stone, S.createNode({ geometry: BM.archGlow(), sightHidden: true }), S.createNode({ geometry: face.backing }), glass, board);
    S.addChild(hallSide, frame);
    const opening = { minX: -BM.WINDOW.halfW, maxX: BM.WINDOW.halfW, floorY: 0, ceilingY: BM.WINDOW_TOP };
    const phase = BL.labPhase.create(frame, { x: 0, z: portalZ, ry: Math.PI, floorY: 0, room: { w: 2 * BM.WINDOW.halfW, h: BM.WINDOW_TOP, from: 0, to: 1 } }, opening, -BM.MIRROR_Z, [0.3, 0.62, 1]);
    phase.node.visible = false;
    glass.mirrorRipples = phase.ripples;
    mirror = { phase, glass, doorGuards, body: BL.mirrorBody.create(glass, new Map()) };
    input.add(stone, { kind: "poker-exit" }); targets.push(stone);
    const requested = new URLSearchParams(location.search).get("character");
    // The Ooga walked in with or asked for, else the visitor's own or assigned one (`preferredCharacter`).
    const name = [world.pilot, requested, BL.net.preferredCharacter()?.handle].find(n => BL.contributors.activeRoster.some(c => c.name === n && mayPick(c))) || (BL.contributors.activeRoster.find(mayPick) || BL.contributors.activeRoster[0]).name;
    world.pilot = null;
    const playerWorld = { level: 0, weapons: new Map(), magazine: { owned: false, count: 0, ammo: 0, carrier: null } };
    const shared = { headCeiling, root, input, hud, game: ctx.game, world: playerWorld, playerName: name, weaponsEnabled: false, fx, viewYaw: 0, autoLedgeJump: () => !roofLevel() && !roofApproach() && !BL.pokerGalleryLifts.inWell(avatar.root.position.x,avatar.root.position.z), outsideActors, outsideActorHeight: BL.remotePlayers.BODY_HEIGHT, groundAt: ground, walkable: floorWalk, petKeepOff: (x,z,feet,reach,out) => { if(!salons?.high.deck.visible || !BL.pokerSalons.onDeck(x,z) || feet<BL.pokerSalons.ROOMS[2].y-.5)return false; const bz=salons.high.bear.pedestal.position.z,dz=z-bz,d=Math.hypot(x,dz),edge=BL.pokerIceBear.radius+reach+.15; if(d>=edge)return false; const ux=d>1e-6?x/d:0,uz=d>1e-6?dz/d:1;out.x=ux*(edge+.01);out.z=bz+uz*(edge+.01);out.yaw=Math.atan2(-uz,ux);return true; }, ceilingAt: (x,z,feet,cave) => Math.min(liftLintel(x,z,feet,cave.bodyRadius),undergroundCeiling(x,z,feet,cave), cave===avatar && salon<=0 && !(salon<0 && onChapelRoof(x,z,feet)) ? chapelCeiling(x,z,cave.bodyRadius) : Infinity), jetpackAllowed:terracePackAllowed, useNear: () => { if(blackjack?.active || blackjack?.approach(true) || liftRide || tubeRise>0 || bolt>=0 || htlcHud.shown)return true; if (carry.phase === HOLD) { throwNow(); return true; } if (scripted()) return true; if(salons.heirlooms?.modal)return true; if(loungeChair){sitLounge(loungeChair.node);return true;} if (avatar.hop > .18 && (salon===0 || avatar.jet)) return false; if(salon<0 && !seated && seatTable<0 && galleryLifts?.use())return true; if(salon<0 && !seated && seatTable<0 && journey?.use())return true; if(salon===0 && useLoungeItem())return true; const feet=avatar.root.position; if(salon<0 && !seated && seatTable<0 && basement.quantum.use(pilot,feet.x,feet.y-avatar.baseY,feet.z))return true; if(salon<0 && !seated && seatTable<0 && suiteVisit.use(feet.x,feet.y-avatar.baseY,feet.z))return true; const chair=chairNear(); if(chair){sitLounge(chair);return true;} const spectatorSeat=nearbyVisitorSeat(); if(spectatorSeat && sitOnFurniture(spectatorSeat))return true; const boothSeat=nearbyBoothSeat(); if(boothSeat && sitAtBooth(boothSeat))return true; if (nearPhoto()) { usePhoto(); return true; } if (seatTable<0 && !seated && nearRink()) { pilot.controls.reset(); shootout.open(); return true; } if (nearWesternTree()) { readGreeting(); return true; } if (nearScope()) { useScope(); return true; } if (nearCashier()) { useCashier(); return true; } const ice=nearIce(); if(ice){useIce(ice);return true;} const door = nearDoor(); if (door >= 0) { useDoor(door); return true; } if (nearPackControl()) { chooseLoungePack(); return true; } if (roofLevel() || salon===0 && avatar.jet) return false; if (salon >= 0) return true; const i = nearPlacard(); if (i >= 0) openPlacard(i); else if (nearMusic()) openCredits(); else if (nearGame()) hud.toast(BL.pokerGames.WATCH_ONLY); else return false; return true; }, residentPose: cave => {
      // Walking to a chair, lifting, winding up and throwing, the scene poses the visitor's Ooga itself.
      // At a card table the hands are on the cards: a club kept in hand (crew.js `clubInHand`) is put by until he stands.
      if(cave===avatar && blackjack?.pose()){avatar.parts.club.visible=false;return true;}
      if(cave===avatar && (liftRide && !liftRide.walking || tubeRise>0 || journey?.moving))return true;
      if(cave===avatar && bridgeTime){
        const u=Math.min(1,(1.24-bridgeTime)/.30,bridgeTime/.28);
        const p=cave.parts;
        BL.pokerModels.bendKnees(p,u>.25);
        cave.root.position.y=bridgeHeight-.22*cave.traits.height*u;
        cave.root.rotation.x=.24*u;p.legL.rotation.x=-1.08*u;p.legR.rotation.x=-.33*u;
        p.armL.rotation.x=-.57*u;p.armR.rotation.x=-.96*u;return true;
      }
      if(cave===avatar && onChaise()){chaisePose(cave);return true;}
      if(cave===avatar && loungeChair){BL.pokerModels.sitPose(avatar, true);return true;}
      if (cave === avatar && scripted()) return true;
      if (!seated || cave !== avatar) return false;
      avatar.parts.club.visible = false;
      BL.pokerModels.sitPose(avatar);
      if (heroChair >= 0) { seatPose(avatar, heroChair, avatar); avatar.root.rotation.y = seatFacing(); }
      // A peek's reach over the sitting pose, settled once it lets go, before the shuffle's fist takes the arm back.
      if (!(peekK > 0 && heroChair >= 0) && peekPosed) { peekPosed = false; BL.pokerTells.settle(avatar); }
      if (heroChair >= 0) { if (!gestureKind[heroChair] && !tells.kind[heroChair]) shuffle.pose(avatar, heroChair, false); else shuffle.yield(avatar, heroChair); }
      if (peekK > 0 && heroChair >= 0) { shuffle.leaveFor(avatar, heroChair, true); reachPair(avatar, (heroChair / 9) | 0, heroChair % 9, smooth(peekK)); shuffle.leaveFor(avatar, heroChair, false); peekPosed = true; }
      if (heroChair >= 0 && !(peekK > 0)) dealCards(avatar, heroChair);
      if (heroChair < 0 || !gestureKind[heroChair]) seatHead(avatar);
      return true;
    } };
    yield* BL.buildTasks.pause(slice);
    people = shared.crew = BL.crew.create(shared);
    for (const cave of people.cavemen.values()) {
      people.parkWeapons(cave);
      cave.parts.club.visible = cave.parts.gun.visible = false;
    }
    pilot.bind(shared); avatar = people.cavemen.get(name);
    BL.pokerModels.setClimber(avatar, i => !humanAt || !humanAt[i]);
    bullSeen = BL.pokerBull.pose.yaw;
    room.statues.mirror.reflectedActor = avatar.root;
    avatar.root.position.x = 0; avatar.root.position.y = avatar.baseY; avatar.root.position.z = 29;
    avatar.root.rotation.y = Math.PI; pilot.possess(avatar);
    // A reload of this tab stands where the Ooga stood on the floor (visit-spot.js), while it can walk on from there.
    const suiteStart = suiteVisit.arrival, aquariumStart = ctx.place === "galleries" || !!suiteStart;
    let stood = ctx.from === null ? BL.visitSpot.take("poker") : null;
    if (suiteStart || aquariumStart && stood?.place !== "galleries") stood = null;
    // (a chair kept for them: beside its table, in the hall or on the High Rollers' deck, wherever they last walked)
    if (chair && !suiteStart) {
      const T = chair.kind === "poker" ? pokerPlaces[chair.table] : blackjackPlaces[chair.table], at = seatSpot(T, T.x, T.z + 3.4, { x: 0, z: 0 });
      stood = { place: chair.upstairs ? "high-rollers" : "", x: at.x, y: T.y || 0, z: at.z, yaw: Math.PI };
    }
    if(stood?.place==="galleries")stood.place="";
    else if(stood && !stood.place && stood.z>=-34 && stood.z<=34 && stood.x>=-35.8 && stood.x<=23.8 &&
      (Math.abs(stood.y+7.8)<.005 || Math.abs(stood.y+14.4)<.005))
      stood.y=stood.y< -10?BL.pokerGalleryLifts.lower:BL.pokerGalleryLifts.upper;
    if(stood && !stood.place)BL.pokerGalleryLifts.restoreLanding(stood);
    const savedClub = stood?.place === "high-rollers" && BL.pokerSalons.onDeck(stood.x, stood.z);
    const savedChapel = stood && BL.pokerCrossing.worldZone(stood.x, stood.z) === BL.pokerCrossing.ZONE.CHAPEL;
    const floorSpot = stood && !stood.place;
    const lowerSpot=floorSpot && (Math.abs(BL.pokerGalleryLifts.heightAt(stood.x,stood.z,stood.y)-stood.y)<.005 ||
      Math.abs(BL.pokerBasement.floorAt(stood.x,stood.z,stood.y)-stood.y)<.005);
    promenade=!!floorSpot && !loungeStart && (lowerSpot || Math.abs(stood.y-BL.pokerGlazing.TERRACE.top)<.005 &&
      !onTerrace(stood.x,stood.z) && (headGap(stood.x,stood.z,avatar.bodyRadius) || BL.pokerTerrace.promenadeClear(stood.x,stood.z,stood.x,stood.z,avatar.bodyRadius)));
    entranceView = false;
    if (tubeArrival) {
      const t=BL.pokerSalons.TUBE;
      pilot.navigate({position:{x:t.x,y:0,z:t.z},yaw:-.84,pitch:.15,dist:4,framed:true});
      hud.setAreaLabel("Genesis Vault");
      // A painter's sort cannot hide an Ooga under the floor, so Canvas 2D, like reduced motion, skips the rise.
      tubeRise = calm || renderer.kind === "canvas2d" ? 0 : TUBE_RISE; tubeFx = true;
      tubeHold(tubeRise ? TUBE_DEPTH : 0);
    } else if (BL.offlineLoungePack && (loungeStart || stood && stood.x < BL.pokerCrossing.LAND_Z + 1)) {
      const C=BL.pokerCrossing;
      pilot.navigate({position:{x:C.HEAD_Z-2,y:C.DECK_Y,z:-C.X},yaw:Math.PI/2,pitch:.18,dist:3});
      hud.toast("Use the Chapel art plaque by the bridge head and choose lounge.roompack to cross.");
    } else {
      // Use the saved floor's collision geometry before checking the feet. The club overlaps the hall in plan.
      let restored = false;
      if(local && flags.has("debug") && flags.get("net")==="0" && flags.has("slot")){
        const stop=flags.get("slot");
        promenade=stop!=="bar";restored=true;
        if(stop==="bar")pilot.navigate({position:{x:14.1,y:0,z:-28.9},yaw:-.45,pitch:.27,dist:4.5,framed:true});
        else if(stop==="shaft")pilot.navigate({position:{x:37.9,y:BL.pokerGalleryLifts.lower,z:-36.1},yaw:-2.65,pitch:.14,dist:3.6,framed:true});
        else if(stop==="lifts")pilot.navigate({position:{x:37.4,y:BL.pokerGalleryLifts.lower,z:-33.8},yaw:0,pitch:.33,dist:7,framed:true});
        else{
          const m=BL.pokerSlotMachine.places[BL.pokerSlotRules.byId.get(stop)?.index??2];
          pilot.navigate({position:m.point(-1.39,2.65),yaw:m.yaw+.35,pitch:-.10,dist:9.4,framed:true});
        }
      } else if (!loungeStart || savedChapel) {
        if (savedClub) salon = 2;
        else if (savedChapel && (!stood.place || stood.place === "chapel")) { yield* salons.finish(slice); salon = 0; }
        const supported = salon >= 0 ? Math.abs(ground(stood.x, stood.z, stood.y) - stood.y) < .05 :
          floorSpot && (lowerSpot || Math.abs(stood.y-BL.pokerTreasury.sillHeight(stood.x,stood.z)) < .05 || stood.x < BL.pokerCrossing.HEAD_Z && Math.abs(stood.y - BL.pokerCrossing.DECK_Y) < .05);
        if (supported && BL.visitSpot.holds(stood, floorWalk, avatar)) {
          if (stood.x < BL.pokerCrossing.HEAD_Z) yield* salons.finish(slice);
          if (salon >= 0) { showSalon(salon); hud.setAreaLabel(currentSalon().name); }
          atClub = salon === 2;
          pilot.navigate({ position: stood, yaw: stood.yaw - Math.PI, pitch: .18, dist: 4 });
          restored = true;
        } else salon = -1;
      }
      if (!restored && loungeStart) {
        yield* salons.finish(slice);
        salon = 0; showSalon(salon);
        const r = currentSalon();
        pilot.navigate({ position: { x: r.z+4.9, y: r.y, z: -r.x }, yaw: Math.PI/2, pitch: .18, dist: 3 });
        hud.setAreaLabel(r.name);
      } else if (!restored && suiteStart) {
        promenade = true;
        const q=suiteStart, step=BL.net.state.resolved && !BL.net.state.me?1.9:-1.55;
        // Solo visitors see the room immediately. Live players face the
        // lock from the gallery, including on a reload or an invitation.
        pilot.navigate({position:{x:q.px+step*q.dx,y:q.y,z:q.pz+step*q.dz},yaw:q.yaw,pitch:.16,dist:4,framed:true});
      } else if (!restored && aquariumStart) {
        promenade = true;
        pilot.navigate({ position: { x: 34.15, y: BL.pokerGalleryLifts.upper, z: -36.5 }, yaw: Math.PI/2, pitch: .18, dist: 4 });
      } else if (!restored) {
        entranceView = true;
        pilot.navigate({ position: { x: 3.8, y: 0, z: 31.9 }, yaw: -.16, pitch: .09, dist: 4.5, framed: true });
      }
    }
    constrainOrbit();
    // Where the visit begins on the crossing, and its fog, before the first frame paints.
    { const C = BL.pokerCrossing, p = avatar.root.position; crossing = salon > 0 ? C.ZONE.HALL : C.worldZone(p.x, p.z); }
    stepVeil(0); fogFill(0);
    // Other signed-in players on the floor, as the Oogas they drive: one at a chair it is honoured for sits there, one
    // at a chair someone else holds is hidden, one at no chair stands as the pool posed it.
    // A player and their nameplate show only on the same side of the fog bank's edge as the local view: someone out of
    // the bank does not see players inside it, nor the reverse.
    yield* BL.buildTasks.pause(slice);
    remotes = BL.remotePlayers.create({ root, crew: people, fx, worldY: BL.pokerBasement.worldY,
      shortlist: BL.pokerPresence.nearby(BL.remotePlayers.MAX, () => pilot.player ? avatar.root.position : camera.position, camera, BL.pokerBasement.worldY),
      overflowVisible: rec => BL.pokerPresence.overflowVisible(presenceInput, owner, rec, blackjackPlaces, blackjackModels),
      visible: rec => BL.remotePlayers.sameZone(rec) && (rec.zone==="emberden" || rec.poseZone===rec.zone) &&
        BL.pokerCrossing.worldBank(rec.x, rec.z) === chapelShown &&
        (Math.abs(rec.x-BL.pokerRailway.cab)<5 && rec.z>=-BL.pokerRailway.pitch/2 && rec.z<=BL.pokerRailway.tailZ+BL.pokerRailway.pitch/2)===!!journey?.aboard,
      posed: (cave, feetY, rec, dt) => {
      if(cave.slotPress)slots.release(cave);
      if (!cave.parts.club.geometry.keptInHand) cave.parts.club.visible = false;
      cave.parts.gun.visible = false;
      const trip=rollerState?.trip;
      if(trip)for(const rider of trip.riders)if(rider.id===rec.id){
        peerRide(cave,rec,rider,trip,dt,rideTime);
        cabinPet(cave,rider);
        return;
      }
      if(cave.pet){cabinPet(cave,null);bullWait(cave,true);galleryLifts?.carry(cave.pet);}
      if(galleryLifts?.peer(cave,rec))return;
      if(rec.rest?.[1]===2 && rec.x<BL.pokerCrossing.FRONT_Z){
        chaisePose(cave);return;
      }
      if(cave.root.quaternion===chaiseRotation)cave.root.quaternion=null;
      if(journey && BL.pokerRailway.seatedAt(rec.x,rec.z,journey.aboard)){
        const seat=avatar.camp.seat;
        if(seat?.kind==="rail" && rec.id<BL.net.state.selfId &&
          Math.abs(rec.x-seat.x)<.08 && Math.abs(rec.z-seat.z)<.08)people.standPlayer(avatar);
        BL.pokerModels.sitPose(cave);return;
      }
      // Recognize the exact cushion in the existing room pose, even when the observer is on the other floor.
      const seatY=BL.pokerBasement.worldY(rec.x,rec.y,rec.z);
      const visitorSeats = seatY<BL.pokerGalleryLifts.upper-1 ? basement.seatsAt(seatY) :
        seatY< -5 && Math.abs(rec.z)<12 ? NO_SEATS : seatY< -5 && rec.z>=26 ? basement.seatsAt(seatY) : rec.y > BL.pokerVault.FOOT ? salons.roofSeats :
        BL.pokerCrossing.worldZone(rec.x,rec.z)===BL.pokerCrossing.ZONE.BRIDGE ? crossingBridge.seats : room.wallSeats;
      const longSitter = cave.remoteSeated && cave.legForm && seatY < -5;
      const seat = visitorSeatAt(visitorSeats, rec.x, rec.z, longSitter ? .5 : .08);
      // Recognize the previous hip height as well when a visitor still has the older page open.
      const cushionY = seat && seat.floor + seat.top - cave.baseY;
      const onFloor = longSitter && seat && Math.abs(seatY - seat.floor) < .01;
      if (seat && (onFloor || Math.abs(seatY - cushionY - BL.pokerModels.SIT_HIP * cave.traits.height) < .07 ||
          Math.abs(seatY - cushionY - .08 * cave.traits.height) < .07)) {
        if (onFloor) cave.root.position.y = seat.floor + seat.top + .08 * cave.traits.height;
        BL.pokerModels.sitPose(cave, true);
        if(seat.slot)slots.pose(cave,seat.slot);
        // Two people can press Sit before either pose arrives. Both pages give the cushion to the same person.
        if (avatar.camp.seat?.place === seat && rec.id < BL.net.state.selfId) people.standPlayer(avatar);
        return;
      }
      // A booth sitter shares the cushion position and hip height in the ordinary body pose.
      if(BL.pokerTerrace.contains(rec.x,rec.z) && Math.abs(rec.y-(BL.pokerTerrace.COUCH.top+.08*cave.traits.height-cave.baseY))<.07 &&
        boothSeatAt(rec.x,rec.z,.10)){
        BL.pokerModels.sitPose(cave, true);
        return;
      }
      if (Math.abs(rec.y - (rec.y > BL.rollerMotion.height/2 ? BL.rollerMotion.height : 0) - (BL.pokerModels.sitY(cave.traits.height) - BL.pokerModels.wireHip(cave))) < .035 && rec.y >= .02 &&
          blackjack?.remotePose(cave,rec,dt)) { clearTablePower(cave); cave.parts.club.visible = false; return; }
      if (cave.blackjackSign) { BL.pokerTells.settle(cave); cave.blackjackSign = false; }
      const k = BL.pokerPresence.seatAt(pokerPlaces, BL.pokerModels.SEATS, rec.x, rec.y, rec.z);
      if (k >= 0 && owner[k] === rec) {
        clearTablePower(cave);
        cave.parts.club.visible = false;
        BL.pokerModels.sitPose(cave);
        const t=Math.floor(k/9), table=pokerPlaces[t], hip=BL.pokerModels.chairHip(k%9,gameTables[t].chairAt[k%9],BL.pokerModels.seatFwd(cave),HIP);
        // Square to its chair, whatever yaw its pose carried (a pose sent mid-walk to the chair faces the way it walked).
        cave.root.position.x=table.x+hip.x; cave.root.position.z=table.z+hip.z; cave.root.rotation.y=BL.pokerModels.SEATS[k%9].yaw;
        cave.root.position.y = (table.y || 0) + BL.pokerModels.tableSitY(cave);
        seatPose(cave,k,rec);
        // Their peek rides their pose as a flag, eased by the near-table pass, which bends their cards (paper side
        // toward everyone else); the reach is drawn here, settled once it lets go, before the shuffle's fist.
        if (!(remotePeek[k] > 0) && remotePosed[k]) { remotePosed[k] = 0; BL.pokerTells.settle(cave); }
        // A chosen emote and a running tell keep their arms; the shuffle's fist replaces a fidget's (the riffle's wobble).
        if (!gestureKind[k] && !tells.kind[k]) shuffle.pose(cave, k, false); else shuffle.yield(cave, k);
        if (remotePeek[k] > 0) { shuffle.leaveFor(cave, k, true); reachPair(cave, t, k % 9, smooth(remotePeek[k]), false, REACH_SIDE_HIDE); shuffle.leaveFor(cave, k, false); remotePosed[k] = 1; } else dealCards(cave, k);
        // Their head as they turn it (their pose's head pitch and, seated, its turn: `seatHead`), over any tell, fidget
        // or peek (not an emote they chose, which plays out), eased from where it was drawn last.
        const v = rec.visual, e = 1 - Math.exp(-10 * headDt), hx = v ? v[0] / 100 : 0, hy = v ? v[2] / 100 : 0;
        remoteHead[k * 2] += (hx - remoteHead[k * 2]) * e; remoteHead[k * 2 + 1] += (hy - remoteHead[k * 2 + 1]) * e;
        if (cave.parts.head && !gestureKind[k]) { cave.parts.head.rotation.x = remoteHead[k * 2]; cave.parts.head.rotation.y = remoteHead[k * 2 + 1]; }
      } else {
        // Keep a remote V2 lounge pose already applied by the shared visual state.
        if (!cave.parts.shinR || rec.visual?.[17] !== 1002) BL.pokerModels.bendKnees(cave.parts,false);
        BL.pokerTells.unreach(cave);
        if(k>=0) cave.root.visible=false;
      }
    } });
    // Lift updates can clear a held or shaft pose, which reads remotes. Subscribe only once remotes exists.
    unlistenRollers=BL.net.subscribeRollers(receiveRollers);
    unsubscribeReactions = BL.net.subscribeReactions(onReaction);
    // The driven Ooga's own footsteps, heard by this page alone (footsteps.js).
    yield* BL.buildTasks.pause(slice);
    footsteps = BL.footsteps.create(EAR);
    engineBlockAge = Infinity; blockLightStart = -Infinity;
    audio = BL.pokerAudio.create(); cheers = false;
    journey=BL.pokerJourney.create(terrace.root,terrace.engines.vapour,renderer.kind==="canvas2d" || renderer.quality==="low",avatar,pilot,people,hud,audio,()=>remotes.actors(),root,renderer);
    sunrise=0;
    market=BL.pokerMarket.create(()=>{
      sunrise=14;audio.fanfare();hud.toast("A new BTC/USD high on Kraken.");
    });
    unlistenBlock = BL.mempool.subscribe(e => {
      if(e.type==="stats" && !document.hidden)basement.ocean.stats(e,BL.net.serverNow()/1000);
      if(e.type==="stats" && e.recent && !document.hidden)room.hall.observe(e.recent);
      if (e.type === "block" && !document.hidden) {
        room.hall.clock.block(e.height, onDenBlock);
      }
    });
    mirror.body.track(avatar.root, avatar.traits.height * 2, Math.max(avatar.headOpen.verts.length, avatar.headClosed.verts.length));
    if (seatTable >= 0 && !pendingStand) sit(session.tables[seatTable].snapshot().seats.findIndex(s => s?.id === HERO));
    while (faces.length < BL.pokerRules.SEATS) faces.push(seatFace());
    yield* BL.buildTasks.pause(slice);
    panel = BL.pokerHud.create(action, faceFor, emote, hud, npcAsk); panel.setDealer(gameTables[0].agent);
    seatedUi = BL.pokerSeated.create({ act: action, emote, shuffle: toggleShuffle, setView: setSeatView, seat: on => den?.seated(on), peek: () => {}, stand: () => panel.requestWalk(), tools: (host, kind) => host ? panel.dockTools(host, kind) : panel.undockTools(), canvas: ctx.canvas, hud, places: pokerPlaces, faceFor, personAt });
    lineTimer = timerNode(seatedUi.paintTimer().canvas); S.addChild(hallSide, lineTimer);
    galleryLifts=BL.pokerGalleryLifts.create(terrace.root,document.querySelector('[data-poker="gallery-lift"]'),pilot,avatar,hud,ctx.canvas,audio,ctx.renderer.kind==="canvas2d",input);
    slots=BL.pokerSlotPlay.create(basement.slots,audio,pilot,avatar,people,renderer,savedChips,setChips,
      ()=>session.live?.refreshBank?.(),showChipTotal);
    slotGuests=BL.pokerSlotGuests.create(basement,galleryLifts,seat=>slots.reserved(seat.slot) || visitorSeatTaken(seat),rollerBeam,terrace.barService.aquarium);
    S.addChild(galleryLifts.root,basement.iceDeck);
    basement.queueCore(treasury.glacier);
    salons.high.queueDeck(renderer);
    floorMemory=renderer.kind==="webgl2" && BL.pokerMarble.compact()?BL.pokerFloorMemory.create(renderer,root,
      {ocean:[basement.exterior],rooms:[basement,basement.iceDeck]},"casino"):null;
    viewGroups=floorMemory && BL.pokerViewGroups.create({hall:room.root,guests:room.occupants,tables:room.tables.map(t=>t.root),
      fixtures:[...room.root.children[0].children.filter(n=>n!==room.hall.root),...salons.root?.children || []]});
    roomLeave = document.querySelector('[data-poker="room-leave"]'); roomCanvas = ctx.canvas;
    roomLeave.addEventListener("click", onRoomLeave); roomLeave.addEventListener("close", roomLeaveClosed);
    hud.dismissOutside(roomLeave, () => roomLeave.close());
    chipsBoard = BL.pokerChipsBoard.create(hud, () => session.live?.refreshBank?.(), settleUp);
    den = BL.pokerDen.create({ action, hud, room: presented, available: i => i===suiteIndex ? false : i<hallCount ? !roofLevel() : roofLevel() && rollerState?.admitted, resize: k => seatedUi.size(k), view: seatedView, recolor: geometry => renderer.releaseGeometry(geometry) });
    if (suiteStart && seatTable < 0) BL.sheet.closePanel("poker");
    den.seated(seatedUi.shown);
    blackjack = BL.blackjackTable.create({ ghostOf, seatTab: on => den?.seated(on), takeInvite: ctx.takeChairInvite, dealerStep, tableAudio:panel, models: blackjackModels, places: blackjackPlaces, avatar, pilot, hud, camera, saved: savedChips, save: setChips,
      won: (i, name, amount, own) => {
        if (amount < 100) return;
        game.recordDenWin(own ? avatar.traits.display || name : name, amount, i, "blackjack");
        if(i<BL.blackjackRules.TABLES)room.hall.halving.award(i, BL.pokerModels.BLACKJACK);
        if (own && !game.state.emberDen.bigWin) {
          game.recordDen("bigWin"); hud.toast("The secret entrance is unlocked.");
        }
      },
      balanceChanged: showChipTotal, cashReturned: () => session.live?.refreshBank?.(),
      sound: panel.tableSound, calm: () => calm,
      allowed: (quiet = false, i = 0) => {
        if (onTrain()) { if (!quiet) hud.toast("Return to Station 21 before using a table."); return false; }
        if (seatTable >= 0 && !holding() || claim >= 0 || quickWait >= 0 || pendingStand || panel.focused || watching) { if (!quiet) hud.toast("Walk away from your poker table first."); return false; }
        const upstairs = !!blackjackPlaces[i]?.y;
        if ((upstairs ? !roofLevel() || !rollerState?.admitted : salon >= 0 || upperView()) || promenade || onCrossing() || leaving || liftRide || carry.phase !== IDLE || photo.active || telescope.active || avatar.camp.seat) { if (!quiet) hud.toast("Return to the gaming floor to play blackjack."); return false; }
        return true;
      } });
    Themes.light(renderOpts, renderer.kind); Themes.light(hallFill, renderer.kind); fillShown = 0; chapelLit = false;
    installHallLamps();
    // The polished floor mirrors the room on WebGL: its gloss sheet stands on the scene's root, off the room's. The night
    // stands over the vault beside the room.
    // A touch device goes without: each capture draws the hall over again, on a GPU already behind with drawing it once.
    const polished = renderer.kind === "webgl2" && !BL.pokerMarble.compact();
    if (room.floor.gloss && polished) S.addChild(hallSide, room.floor.gloss);
    // The walkway and bridge polish lies a few centimetres over the floor's plane, so it draws the floor's capture
    // whenever both are on screen rather than taking the second capture slot for a second redraw of the hall.
    // The promenade is fixed marble too. Use the same short at-rest
    // reflection cache as the adjoining floor. A turn refreshes it at once.
    if (crossingBridge.polish) {
      crossingBridge.polish.geometry.restGloss = true;
      crossingBridge.polish.restGloss = false;
    }
    if (room.floor.gloss && crossingBridge.polish) crossingBridge.polish.geometry.reflectionShare = room.floor.gloss.geometry;
    plaqueShine = null;
    if (polished) {
      plaqueShine = S.createNode({ sightHidden: true }); plaqueShine.visible = false;
      S.addChild(plaqueShine, S.createNode({ geometry: BL.pokerChips.gloss(), rotation: { x: -Math.PI / 2, y: 0, z: 0 }, sightHidden: true })); S.addChild(hallSide, plaqueShine);
    }
    // The sky stays clear over the island, so it stands on the root, out of the hall's side; `stepVeil` hides it while
    // the fog's veil holds the whole sky. The hall's side goes last.
    S.addChild(root, cosmos.root);
    snow = BL.pokerModels.holidays().length ? BL.pokerHoliday.snow(renderer) : null;
    if (snow) S.addChild(root, snow.node);
    S.removeChild(root, hallSide); S.addChild(root, hallSide);
    // Build the first hands a table at a time. A normal refresh still catches any changes between slices.
    for (let i = 0; i < TABLE_N; i++) {
      yield* BL.buildTasks.pause(slice);
      if (!snapshots[i] || gameTables[i].version !== session.tables[i].version) syncTable(i);
    }
    refresh(); cheers = true; setView(seatTable >= 0 && !pendingStand);
    // What the gaming tables reach in the room: the crowd for their guests' cues, the room's sound for theirs.
    gameCtx = { crowd: null, cue: (name, x, z) => { if (audio) audio.cue(name, x, z); } };
    yield* BL.buildTasks.pause(slice);
    crowd = BL.pokerCrowd.create({ root: room.occupants, fx, barService: terrace.barService, walkable: BL.pokerModels.walkable, spots: BL.pokerModels.spots(), publicState,
      others: () => crowdBodies, visitor: () => crowdBodies[0] === ownBody ? ownBody : null,
      day: Math.floor(Date.now() / 86400000), arrival: entranceView && seatTable<0, crossing: true, cap: crowdCap(), lite: renderer.kind === "canvas2d" });
    crowd.makeRoom(playersHere(), camera);
    gameCtx.crowd = crowd;
    seatSmokes = Array.from({ length: SEAT_SMOKES }, (_, i) => BL.pokerCrowd.smoke({ root: room.occupants, lite: renderer.kind === "canvas2d", seed: 7919 * (i + 1) }));
    // At the mirror the first update hides the vault interiors. Apply that visibility before the renderer
    // prepares meshes too, without changing a restored visit, a seat or a gallery start.
    if (entranceView && seatTable < 0 && salon < 0) {
      treasury.glacier.shell.visible = treasury.glacier.underside.visible = false;
      treasury.furnishings.visible = treasury.glacier.vista.visible = false;
      salons.showStaff(false);
    }
    const start=avatar.root.position, feetY=start.y-avatar.baseY;
    const lowerStart=salon<0 && feetY< -2.3;
    if(lowerStart && renderer.kind==="webgl2"){
      // Direct gallery starts have no approach walk to absorb the crowd's
      // build tasks. Finish the same cast before handing over the controls.
      yield* crowd.buildSteps();
      if(BL.clankerBody?.on)yield* BL.clankerDress.leanRangeSteps("poker",BL.pokerDeal.LEAN,slice);
      yield* basement.prepareArrival(slice);
      blackjack.startBelow();
      yield* slotGuests.prepareTransfer(slice);
      // At boot the director times uploads separately from the opening quality decision.
      if(!boot)yield* slotGuests.uploadTransfer(slice,renderer);
      basement.visible=basement.exterior.visible=true;
      room.hall.root.visible=treasury.root.visible=false;
      treasury.glacier.underside.visible=treasury.glacier.vista.visible=true;
      room.hall.aquarium.setDeep(true);
      salons.showStaff(false);
      suiteVisit.drawDoors(start.x,start.z,0,false);
      const privateFloor=BL.pokerBasement.floorAt(start.x,start.z,feetY)!==-Infinity;
      if(privateFloor || landingHeight(start.x,start.z,feetY)!==-Infinity)tableViewAt(false,true,false);
      if(!privateFloor && !hallHidden)yield* journey.prepareExterior(slice,boot);
    }
    stepRoof(0,0,lowerStart);
    yield* salons.high.finishArrival(slice);
    // The still furnishings packed (keep-pack.js), now that every builder has read them.
    yield* BL.keepPack.steps(root, slice, null, { least: 100, precision: 64 });
    // Cache large bounds in entry slices after applying the arrival visibility.
    if ((lowerStart || entranceView && seatTable < 0 && salon < 0) && renderer.kind === "webgl2") {
      const stack = [root];
      while (stack.length) {
        const node = stack.pop();
        if (!node.visible) continue;
        for (const child of node.children) stack.push(child);
        const g = node.geometry;
        if (!g || g.verts.length < 3000) continue;
        S.boundsOf(g);
        yield* BL.buildTasks.pause(slice);
      }
    }
    if(lowerStart && renderer.kind==="webgl2")fx.warmVisibility(people);
    scene.root = root; scene.camera = camera; scene.input = input;
    scene.debug = { camera, pilot, hud, crew: people, cavemen: people.cavemen, controls: pilot.controls, poker: { slotGuests, glacier:treasury.glacier, floorMemory, get viewGroups(){return viewGroups;}, receiveRollers, useCashier, session, room, salons, terrace, journey, blackjack, accountChanged, get completed() { return completed; }, get played() { return played; }, get salon() { return salon; }, get tubeRise() { return tubeRise; },
      // Where the visitor's Ooga stands on the crossing: its zone (poker-crossing.js `ZONE`) and how far along the bridge.
      get crossing() { return { zone: crossing, t: BL.pokerCrossing.progress(avatar.root.position.x) }; },
      // The crossing's fog this frame (`pokerCrossing.veil`'s fields), the bank and the bridge, and whether the chapel is
      // drawn; `forceChapel(true or false)` draws or hides it whatever the veil says, for comparing sightlines, null hands it back.
      veil, get fogBank() { return fogBank; }, get crossingBridge() { return crossingBridge; }, get chapelShown() { return chapelShown; }, forceChapel: on => { chapelForced = on; },
      // The island camera's head, HEAD_UP over the driven Ooga's root.
      island: { HEAD_UP },
      // Debug access to the Lightning simulation. Open within reach of Block 0.
      htlc: { open: openHtlc, submit: submitHtlc, pay: payHtlc, get solved() { return !!world?.htlc?.solved; } }, action, select, snapshots, renderOpts, crowd, audio, cosmos, games: room.games, react: onReaction, get selected() { return selected; }, get carry() { return carry; }, get flyer() { return flyer; }, get walker() { return walker; }, get returns() { return returns; }, get reticle() { return reticle; }, get musicPlaque() { return musicPlaque; }, openCredits, npcAt,
      // A hosted table's rules dialog as its host sees it (`setup` as the server sends it), for a look without a live table.
      openRules: (setup, first = true) => panel.openRules(setup, first),
      // The tells' state by chair and their public views by table, read only; `calm` stands in for the reduced-motion wish.
      peekAt(k) { debugPeek = k; }, noteAt: k => noteText[k], get botsHeld() { return botsHeld; }, set botsHeld(on) { botsHeld = !!on; }, get tells() { return tells; }, get tellViews() { return tellViews; }, get chips() { return chips; }, get shuffle() { return shuffle; }, get shuffleMine() { return shuffleMine; }, toggleShuffle, get calm() { return calm; }, set calm(on) { calm = !!on; },
      // Seated in 3D (#959): the HUD, the view, the peek, the near tables, each chair's lift and the turn markers.
      seated: { get ui() { return seatedUi; }, get view() { return seatView; }, setView: setSeatView, get yaw() { return seatYaw; }, get pitch() { return seatPitch; }, get peek() { return peekK; },
        get gameTables() { return gameTables; }, get near() { return nearTable; }, get lifted() { return lifted; }, get markers() { return markers; }, get heroChair() { return heroChair; } } } };
    // Account updates can open the live panel, which needs the snapshots built above.
    unsubscribeAccount = BL.net.subscribe(accountChanged);
    if (new URLSearchParams(location.search).get("pokerLive") === "1") action("connect");
    else ensureLive();
  };
  // Through the station arches the table tops still silhouette the glass.
  // Keep those meshes, but leave the cards, chair trim and dealers out of
  // the distant view. Their game state continues to advance as usual.
  let farTables = null;
  const tableViewAt = (distant, below, pastTables) => {
    if (distant && !farTables) {
      farTables = S.createNode();
      farTables.visible = false;
      S.addChild(room.root, farTables);
      const plinth = BL.pokerRailway.mesh(BL.pokerRailway.box(0,.34,0,2.66,.68,1.37,"#342028"));
      for (const t of [...room.tables, ...room.games.tables, ...room.blackjack]) {
        const n = S.createNode({ position: { ...t.root.position }, rotation: { ...t.root.rotation } });
        S.addChild(farTables, n);
        const top = t.body || t.top;
        S.addChild(n, S.createNode({ geometry: top.geometry, scale: { ...top.scale }, position: { ...top.position } }));
        if (t.felt) S.addChild(n, S.createNode({ geometry: t.felt.geometry, scale: { ...t.felt.scale } }));
        if (t.chairs) S.addChild(n, S.createNode({ geometry: plinth }));
      }
    }
    if (farTables && farTables.visible !== distant) {
      farTables.visible = distant;
      // Leave the railway's mirror frames and backings without a second capture.
      room.statues.mirror.visible = mirror.glass.visible = !distant;
    }
    // The solid casino floor hides its tables and occupants from the galleries.
    // Keep the shell for window views and shadows. Play and crowd simulation continue.
    room.occupants.visible = !below;
    const detail = !below && !distant && !pastTables;
    if (room.games.root.visible === detail) return;
    for (const t of room.tables) t.root.visible = detail;
    for (const t of room.blackjack) t.root.visible = detail;
    room.games.root.visible = detail;
  };
  const showSalon = id => { salons.show(id); session?.live?.directoryChanged?.(); blackjack?.floor(id===2 && !!rollerState?.admitted); if (den?.page === "tables") den.go("tables"); };
  // The veil for where the visitor's Ooga stands (the camera's target, low over the crossing, when none is driven),
  // and what it shows: the hall's room, the chapel's outside, its nave and the bridge's far part. Run on `enter` too,
  // so a visit that arrives in the fog paints fog from its first frame.
  const stepVeil = (elapsed, below = false) => {
    const C = BL.pokerCrossing, driven = !!pilot.player, at = driven ? avatar.root.position : camera.target;
    const zone = driven ? crossing : at.y < C.DECK_Y + 4 ? C.worldZone(at.x, at.z) : C.ZONE.HALL;
    veilT = zone === C.ZONE.HALL ? 0 : C.progress(at.x);
    C.veil(veilT, salons.facadeReady, hallHaze, veil);
    chapelShown = chapelForced ?? veil.chapel;
    // The bank is finite. Above it, blend back to the island's open air
    // without changing the crossing progress, gates or room transitions.
    const above=smooth(clamp((camera.position.y-12)/(C.BANK.top-12),0,1));
    if(above>0){
      veil.sky*=1-above;
      veil.near+=(C.OPEN_NEAR-veil.near)*above;
      veil.far+=(C.OPEN_FAR-veil.far)*above;
    }
    room.hall.aquarium.fromChapel(!veil.hallShown);
    room.hall.aquarium.cover.visible = !chapelShown && !basement.exterior.visible;
    // The canvas's own pixels: asking the window for its size makes the browser settle the page's layout every frame.
    const aspect=roomCanvas ? roomCanvas.width/Math.max(1,roomCanvas.height) : innerWidth/Math.max(1,innerHeight);
    const away=salon<0 && zone===C.ZONE.BRIDGE && veil.hallShown &&
      BL.pokerCrossingModels.beyondHall(camera,aspect);
    // Only cull the glass hall if even the corners of the perspective
    // view point east. A turn back towards the terrace restores it.
    const eye = camera.position, aim = camera.target, interior = journey?.insideCoach;
    const pier = salon < 0 && driven && at.x > BL.pokerRailway.edge && eye.x > BL.pokerRailway.edge && !interior;
    const slope=Math.tan(camera.fov*.5)*Math.hypot(1,aspect);
    const dx=aim.x-eye.x,dy=aim.y-eye.y,dz=aim.z-eye.z;
    // On the approach require the cone to clear the moon shadow map as
    // well. Its horizontal axis is perpendicular to the light in XZ.
    const k=-theme.light.x/theme.light.z, span=Math.hypot(1,k);
    const clear=salon<0 && driven && at.x>BL.pokerRailway.edge-9 && !interior &&
      eye.x+k*eye.z>(renderOpts.shadowExtent+.5)*span &&
      dx+k*dz>slope*Math.hypot(dz-k*dx,dy*span);
    const east=(pier || clear && eye.x>39) && !camera.orthoMix && !camera.up &&
      !photo.active && !telescope.active && dx>slope*Math.hypot(dy,dz);
    // Beyond the rear glazing, the hall and both gallery interiors are
    // behind every ray pointing north. The treasury, reef and lift glass
    // remain in view. Restore the interiors as soon as a corner turns back.
    const outward = galleryLifts?.moving && driven && !camera.orthoMix && !camera.up &&
      !photo.active && !telescope.active && -dz>slope*Math.hypot(dx,dy);
    // The last table row is at -22.5. Leave the outer aisle, moving
    // guests and window trim alone until the eye clears the entire hall.
    const pastTables = outward && eye.z < -30;
    const pastHall = outward && eye.z < -BL.pokerGlazing.END_Z-1;
    room.building.visible = !pastHall;
    tableViewAt(pier && !photo.active && !telescope.active, below, pastTables);
    if (salon <= 0) room.root.visible = veil.hallShown && !away && !interior && !east;
    const hide = (!veil.hallShown || away) && salon <= 0;
    if (hide !== hallHidden) { hallHidden = hide; hallSide.visible = !hide; }
    // The curved bar glass lives outside the hall subtree. Hide it with its
    // frame or the end of the vault hangs alone in the mist on the way back.
    salons.facade.visible = !hide && salon <= 0;
    salons.nave(chapelShown && (salon === 0 || doorOpen > 0));
    // Inside the nave, the open entrance can only show the garden if some
    // part of the view points east. The swinging leaves belong to the nave.
    const inward = salon===0 && renderer.kind==="webgl2" && !camera.orthoMix && !camera.up && !photo.active && !telescope.active &&
      dx < -slope*Math.hypot(dy,dz);
    const enclosed=salons.chapelView(chapelPoint(camera.position),salon===0 && doorOpen===0,inward);
    if (salons.exterior) salons.exterior.visible = chapelShown && !enclosed;
    // Clear the fog from above without disturbing the projected mark at walking height.
    const island=crossingBridge.island;
    island.smokeOpacity=above;
    island.visible=!chapelShown && above>0;
    crossingBridge.cradle.visible = !veil.hallShown || chapelShown;
    BL.pokerCrossingModels.surfaceView(crossingBridge,camera,veil,salon,renderer.quality);
    // The sky's bodies stand while any sky does: once the veil has the whole sky they go with it (their pictures and
    // Canvas 2D's lighter rig would otherwise show through the fog), and come back as it opens over the island.
    cosmos.root.visible = salon !== 1 && veil.sky < 1 && !enclosed;
    crossingBridge.root.visible = fogBank.root.visible = salon !== 1 && !enclosed && !interior && !east;
    if (crossingBridge.polish && !crossingBridge.root.visible) crossingBridge.polish.visible = false;
    if (fogBank.root.visible) fogBank.update(elapsed, chapelPoint(camera.position), veil.sheets, veil.beams, calm, 1 - veil.sheets, veil.sky, above);
  };
  // The bank for the renderer's tier (fewer sheets on a lower one); the quality only steps down, so this rebuilds at most twice.
  const buildBank = () => {
    const clock = fogBank?.clock || 0;
    if (fogBank) fogBank.dispose();
    bankTier = renderer.quality;
    fogBank = BL.pokerCrossingModels.bank(bankTier, renderer.kind === "canvas2d", clock); S.addChild(root, fogBank.root);
  };
  // The fog itself, measured past the Ooga: the curve's near and far plus the camera's distance to it, so the walker and
  // the deck under it stay clear at any zoom. Canvas 2D has no haze in the hall, so there it stands only out on the
  // crossing. `inside` is how far the chapel's own fill has come in (0 outside, 1 past the sill).
  const fogFill = inside => {
    const o = renderOpts, at = pilot.player ? avatar.root.position : camera.target, p = camera.position;
    if (renderer.kind === "canvas2d" && veilT === 0) {
      if (o.fog) { delete o.fog; delete o.fogNear; delete o.fogFar; delete o.fogVeil; delete o.pictureFog; }
      return;
    }
    const d = Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z);
    mix3(crossFog, theme.fog, bankFog, veil.mix);
    if (inside > 0) mix3(crossFog, crossFog, loungeFill.fog, inside);
    o.fog = crossFog; o.fogNear = veil.near + d; o.fogFar = veil.far + d; o.fogVeil = veil.sky;
    // The glass and the other pictures take the fog too while the walker is out on the crossing, so the chapel's windows
    // come out of it; never inside the nave or a salon, whose pictures stay as they were.
    o.pictureFog = veilT > 0 && salon < 0;
  };
  const stepRoof = (dt,elapsed,inLowerCore) => {
    // Start a few strides before the lift, the north sightline or a flight above the ice.
    const eye=camera.position,p=avatar.root.position,lift=BL.pokerVault.LIFT;
    const allowed=!hallHidden && salon!==1 && !inLowerCore;
    const ceiling=BL.pokerTreasury.bounds.ceiling;
    const elevated=eye.y>ceiling-.05 || upperView();
    // Keep the rooftop lounge and its guards above the vault.
    const north=eye.z< -30 && !inTreasury();
    const visible=allowed && (elevated || north && eye.z< -34);
    const near=allowed && (north || eye.y>ceiling-3 || (p.x-lift.x)**2+(p.z-lift.z)**2<144);
    salons.high.showDeck(visible,near,elapsed);
    if(salons.high.deck.visible && salons.high.staffed){
      salons.high.concert.play(audio.quartetTime ?? elapsed,calm,camera.position,audio.quartetScore);
      salons.high.concert.serve(dt,BL.net.serverNow()*.001,calm,avatar.camp.seat?.place,visitorSeatTaken);
    }
  };
  const update = (dt, elapsed) => {
    const now=Date.now();
    weather(elapsed,calm,salon,pilot.player);market.update(now);
    sunrise=Math.max(0,sunrise-dt);
    const dawn=Math.sin(Math.PI*sunrise/14);
    const base=renderer.kind==="canvas2d"?theme.canvas:theme;
    renderOpts.ambientFloor=base.ambient+.12*dawn;
    renderOpts.directStrength=base.directStrength+.67*dawn;
    if(elapsed>=nextMorningCheck){game.expireDenWins();nextMorningCheck=elapsed+1;}
    const club=game.state.emberDen;
    // The terrace must not give away a river the dealer still has to put down.
    if((shownWins!==club.wins || shownPoker!==club.poker) && !snapshots.some(resultPending)){
      shownWins=club.wins;shownPoker=club.poker;updateWall(shownWins,shownPoker);
    }
    salons.approach(avatar.root.position,salon);
    {
      const C=BL.pokerCrossing,p=avatar.root.position;
      const near=salons.facadeReady && (crossing===C.ZONE.ISLAND || crossing===C.ZONE.CHAPEL);
      doorOpen=salons.entry?.swing(near?Math.hypot(p.x-C.FRONT_Z,p.z+C.X):Infinity,dt) ?? 0;
    }
    const hearthPulse=salons.hearth?.(elapsed,calm) ?? 0;
    const sky=renderOpts.blockSky, beat=BL.net.serverNow();
    if(sky.serial!==pulseSerial && Number.isFinite(sky.age)){
      const epoch=sky.epoch, hash=BL.mempool.state.height===sky.height?BL.mempool.state.tipHash:"";
      lightBlock(beat,sky.height,hash,epoch);
      if(sky.rehearsal)basement.ocean.replay(sky.height,epoch/1000);
      else basement.ocean.block(sky.height,epoch/1000);
    }
    const rite = procession.step(beat, calm, audio, !document.hidden && salon !== 1);
    const gardenAge = rite - 14;
    renderOpts.windTime=calm?0:undefined;
    if(chapelShown && salon<0 && salons.gardenLife){
      const wind=calm?0:performance.now()*.001%3600;
      renderOpts.windTime=wind;
      const p=avatar.root.position,C=BL.pokerCrossing;
      salons.gardenLife(dt,calm,wind,elapsed,Math.hypot(p.x-C.FRONT_Z,p.z+C.X),doorOpen,gardenAge,renderer.quality,chapelPoint(p));
    }
    if(salon===0 || doorOpen>0)salons.wind(elapsed,calm,renderer.quality);
    if(salon===0)salons.heirlooms.update(dt,calm,renderer.quality,chapelPoint(avatar.root.position),audio);
    pilot.readInput(dt);
    carry.elapsed = elapsed;
    if (carry.phase === HOLD) { carry.fromX = avatar.root.position.x; carry.fromZ = avatar.root.position.z; }
    if((loungeChair || onChaise()) && (!pilot.player || pilot.controls.axes.x || pilot.controls.axes.y)) standLounge();
    if(bridgeTime){
      if(bridgeTime<=dt || !pilot.player || pilot.controls.axes.x || pilot.controls.axes.y || loungeChair || onChaise())finishBridgePose();
      else bridgeTime-=dt;
    }
    // The rug's lift is only for drawing. Take it off before the step, or the crew reads it as a hop and a worn
    // jetpack's pet takes off after its Ooga every frame in the car.
    if(plantLift && avatar.root.position.y===plantedY)avatar.root.position.y-=plantLift;
    plantLift=0;
    const riding=!!liftRide, tookOffOutside=roofApproach();
    const feet=avatar.root.position, fromTerrace=onTerrace(feet.x,feet.z), fromBridge=crossing===BL.pokerCrossing.ZONE.BRIDGE;
    // The bull turns on its plinth like a carousel, and an Ooga standing anywhere on the plinth or the casting turns with
    // it, round the bull and in its own heading (the turn taken the short way across the bull's wrap at a full turn).
    const bullYaw=BL.pokerBull.pose.yaw,turn=Math.atan2(Math.sin(bullYaw-bullSeen),Math.cos(bullYaw-bullSeen));
    if(salon<0 && turn && avatar.hop===0 && feet.y-avatar.baseY>.5 && feet.x*feet.x+feet.z*feet.z<BL.pokerFountain.RADIUS**2){
      const c=Math.cos(turn),s=Math.sin(turn),x=feet.x,z=feet.z;
      feet.x=x*c+z*s; feet.z=-x*s+z*c; avatar.root.rotation.y+=turn; rideTurn(turn);
    }
    bullSeen=bullYaw;
    bullWait(avatar,salon<0);
    const oldX=feet.x,oldZ=feet.z;
    supportBeforeStep=feet.y-avatar.baseY-avatar.hop;
    startedInAir=avatar.hop>0;
    const liftNow=BL.net.serverNow();
    if(rollerState?.trip)BL.rollerMotion.cabin(rollerState.trip,liftNow,carPose);
    if(avatar.pet)cabinPet(avatar,liftRide?.passenger);
    if (seated || blackjack?.seat >= 0) clearTablePower(avatar);
    shootout?.restore();
    people.update(dt, elapsed);
    galleryLifts.update(dt,liftNow,calm);
    if(avatar.pet)galleryLifts.carry(avatar.pet);
    const landed=startedInAir && !avatar.hop;
    // The roof disables automatic jumps. Carry the last walking step
    // across the edge using the crew's normal air drag, without lifting.
    if(roofLevel() && !startedInAir && avatar.hop>BL.pilot.WALK.step && avatar.hopV<=0 &&
      overSill(oldX,oldZ,avatar.bodyRadius) && !overSill(feet.x,feet.z,avatar.bodyRadius)){
      const dx=feet.x-oldX,dz=feet.z-oldZ;
      const scale=BL.pilot.WALK.ledgeSpeed/Math.max(Math.hypot(dx,dz),BL.pilot.WALK.speed*dt);
      avatar.leap.vx=dx*scale;avatar.leap.vz=dz*scale;
    }
    startedInAir=false;
    if(tubeRise>0)tubeHold(0);
    const pos=avatar.root.position, C=BL.pokerCrossing;
    // The walkway is the promenade up to the balustrade's line, its gap at the bridge head included; past it is the deck.
    const levelY=locationFeet();
    const landing=salon<0 && landingHeight(pos.x,pos.z,levelY)!==-Infinity;
    const privateFloor=salon<0 && BL.pokerBasement.floorAt(pos.x,pos.z,levelY)!==-Infinity;
    // A fall can reach the marble before the whole body clears the rail.
    // Keep its floor through touchdown so freeLanding can find a clear step.
    promenade=privateFloor || landing || galleryLifts.moving || !riding && salon<0 && (promenade || fromTerrace || fromBridge || inTreasury() || westThreshold(pos.x,pos.z)) && !onTerrace(pos.x,pos.z) &&
      (BL.pokerTerrace.promenadeClear(pos.x,pos.z,pos.x,pos.z,avatar.bodyRadius) || headGap(pos.x,pos.z,avatar.bodyRadius) ||
        promenade && (avatar.hop>0 || landed) && !overChapelBridge(pos.x,pos.z) && walkGround(pos.x,pos.z)>-Infinity);
    if(riding || salon>0)crossing=C.ZONE.HALL;
    else crossing=inTreasury()?C.ZONE.HALL:onChapelRoof(pos.x,pos.z,pos.y-avatar.baseY)?C.ZONE.ISLAND:C.worldZone(pos.x,pos.z);
    journey.step(dt,liftNow,calm,salon<0 && !privateFloor && !hallHidden,roofLevel() || riding,sky);
    if(riding)stepLift(liftNow);
    else if(pilot.player && (salon<0 || roofLevel())){
      const p=avatar.root.position, feet=locationFeet();
      // A flyer out over the water stays up on the rooftop until it falls in, and then comes back beside the bull.
      const apron=BL.pokerGalleryLifts.onLanding(p.x,p.z);
      if(roofLevel() && feet<=BL.pokerFloor.TOP+.3 && !apron &&
        (overWater(p.x,p.z) || nearGround(p.x,p.z) && walkGround(p.x,p.z)===-Infinity))splashHome();
      // Over a walkway it keeps the rooftop while over the rails, and below them is the hall's, on the walkway.
      // A jetpacker who took off from a walkway outside the glass takes the rooftop's rules once out over its rails or up at
      // the roof's height, so the vault is solid under it and the water splashes it home.
      const flownOut=salon<0 && !!avatar.jet && !inWalls(p.x,p.z) && (overWater(p.x,p.z) || nearGround(p.x,p.z));
      // The landings begin under the cornice. Stay on the roof until
      // the body clears the sill and the crew starts the fall.
      const onCornice=roofLevel() && feet>=BL.pokerVault.FOOT-.24 && overSill(p.x,p.z,avatar.bodyRadius);
      const upper=onCornice || !apron && (BL.pokerSalons.onDeck(p.x,p.z) || p.x<BL.pokerTerrace.inner || overWater(p.x,p.z) || nearGround(p.x,p.z)) && (feet>=BL.pokerVault.FOOT-.24 || roofLevel() && (overWater(p.x,p.z) ||
        // The deck's walking clearance is narrower than its footprint. Keep
        // the airborne step until the feet reach the rails on either side.
        (nearGround(p.x,p.z) || overChapelBridge(p.x,p.z)) && (feet>railTop(p.x,p.z) || walkGround(p.x,p.z)===-Infinity)) ||
        flownOut && feet>railTop(p.x,p.z) && walkGround(p.x,p.z)===-Infinity) && (roofLevel() || tookOffOutside || flownOut);
      if(upper!==roofLevel()){
        if(!upper && (apron || walkGround(p.x,p.z)>-Infinity))promenade=true;
        salon=upper?2:-1;showSalon(salon);atClub=false;hud.setAreaLabel(upper?"Casino rooftop":"Ember Den");
      }
      const insideClub=upper && BL.pokerSalons.onDeck(p.x,p.z);
      if(upper && atClub!==insideClub){
        atClub=insideClub;hud.setAreaLabel(atClub?"High Rollers":"Casino rooftop");
      }
    }
    freeLanding(dt,landed,oldX,oldZ);
    const area=salon<0 && journey.area?journey.area:inTreasury()?"Genesis Vault":privateFloor?BL.pokerBasement.areaAt(pos.x,pos.z,levelY,suiteVisit.index):
      galleryLifts.moving?"Aquarium Lift":galleryLifts.inShaft?"Jetpack shaft":landing && pos.y-avatar.baseY<-.28?
        (pos.y-avatar.baseY> -18?"Upper Gallery":"Aquarium Lounge"):"";
    if(area!==basementArea){
      basementArea=area;
      if(area || salon<0)hud.setAreaLabel(area || "Ember Den");
    }
    // Through the chapel's door the lounge begins: its sill (FRONT_Z) is the line, crossed only within the doorway.
    if(!riding && salon<=0 && !roofLevel()){
      const next=crossing===C.ZONE.CHAPEL && salons.ready?0:-1;
      if(next!==salon){
        salon=next;showSalon(next);
        if(next===0){
          const first=!game.state.emberDen.lounge;
          game.recordDen("lounge");hud.setAreaLabel(currentSalon().name);
          if(first)hud.toast("The cathedral doors open");
        } else {salons.heirlooms.away();hud.setAreaLabel("Ember Den");}
      }
    }
    stepCarry(dt);
    updateTerracePack();
    // On the bridge the orbit's asked distance comes no further out than ZOOM_MAX, so no view looks over the fog; the
    // pilot's own damping brings the distance in to it, with no jump on stepping onto the bridge zoomed out.
    if (crossing === C.ZONE.BRIDGE && pilot.orbit.tDist > C.ZOOM_MAX) pilot.orbit.tDist = C.ZOOM_MAX;
    pilot.update(dt);
    // The view was framed on the Ooga at the floor; only then does it drop back to where the rise has it.
    if(tubeRise>0){tubeRise=Math.max(0,tubeRise-dt);const k=1-tubeRise/TUBE_RISE;tubeHold(TUBE_DEPTH*(1-k*k*(3-2*k)));}
    if (pilot.player && !pilot.looking) tableView = false;
    if (tableView && !panel.focused) {
      tableZoom += (tableZoomTo - tableZoom) * (1 - Math.exp(-14 * dt));
      const p = camera.position, t = camera.target;
      p.x = t.x + (p.x - t.x) * tableZoom; p.y = t.y + (p.y - t.y) * tableZoom; p.z = t.z + (p.z - t.z) * tableZoom;
    }
    // Widen the table framing instead of backing the camera through the room's ceiling.
    if (tableView && !pilot.player && !panel.focused) camera.fov = 2 * Math.atan(Math.tan(camera.fov / 2) * 1.4);
    // Clear the overhead sightline while keeping the tables illuminated.
    room.fixtures.visible = !tableView || panel.focused;
    // Restored views and possession blends can replace the ordinary solver's camera position.
    if(entranceView){
      const p=avatar.root.position, weight=1-Math.hypot(p.x-3.8,p.z-31.9)/7;
      if(weight<=0 || seated || panel.focused || !pilot.player)entranceView=false;
      else if(pilot.ownsCamera && pilot.view==="orbit" && !pilot.closeMix && !pilot.looking){
        const glide = weight*weight*(3-2*weight), side=.96*glide, yaw=pilot.orbit.yaw;
        const dx=Math.cos(yaw)*side, dz=-Math.sin(yaw)*side;
        camera.position.x+=dx;camera.target.x+=dx;camera.position.z+=dz;camera.target.z+=dz;
        camera.target.y+=.48*glide;camera.position.y+=.32*glide;
      }
    }
    // Seated, the visitor's Ooga faces square to its chair every frame, whatever turned it on the way there, so the pose
    // the room shares never sits it turned away from the table.
    if (seated && heroChair >= 0) avatar.root.rotation.y = seatFacing();
    if (in3d() && atOwnTable()) poseSeat();
    else if (panel.chairView && seated && selected===seatTable) {
      const p=avatar.root.position, facing=avatar.root.rotation.y, aim=facing-panel.chairYaw;
      camera.position.x=p.x+.24*Math.sin(facing);camera.position.z=p.z+.24*Math.cos(facing);
      camera.position.y=(pokerPlaces[seatTable].y || 0)+BL.pokerModels.tableEyeY(avatar);
      camera.target.x=camera.position.x+Math.sin(aim);camera.target.z=camera.position.z+Math.cos(aim);
      camera.target.y=camera.position.y+Math.tan(panel.chairPitch);
      camera.up=null;camera.orthoMix=0;camera.fov=Math.max(1.08,pilot.eyeFov());
      const seat=heroChair%9, players=snapshots[selected].seats;
      let best=-1, closest=.19;
      for(let j=0;j<players.length;j++){
        if(j===seat || !players[j])continue;
        const angle=Math.abs(LOOK_YAW[seat*9+j]+panel.chairYaw);
        if(angle<closest){best=j;closest=angle;}
      }
      panel.showChairPlayer(best);
    } else if (photo.active) photo.pose(); else if (telescope.active) telescope.pose(); else if (shootout?.active) camera.up = null; else if(journey.aboard || journey.moving || journey.watching)journey.view(camera);
    else if(!galleryLifts.moving){
      constrainOrbit();
      if(pilot.player===avatar && (promenade || roofLevel()))promenadeView();
      if(salon<0 && pilot.player===avatar && !roofLevel())journey.concourse(camera);
    }
    // Inside the moving panorama, keep the full train in range but cull
    // the casino beyond the west windows. Exterior shots need the valley.
    camera.far=journey.insideCoach?BL.pokerRailway.tailZ+BL.pokerRailway.pitch*1.5:FAR;
    stepSeated(dt, elapsed);
    blackjack.step(dt, !onTrain() && (seatTable < 0 || holding()) && claim < 0 && !pendingStand && pilot.player === avatar && (salon < 0 || roofLevel() && rollerState?.admitted) && !promenade &&
      !panel.focused && !watching && !leaving && carry.phase === IDLE && !liftRide && !photo.active && !telescope.active && Math.abs(avatar.root.position.y - avatar.baseY - (roofLevel()?BL.rollerMotion.height:0)) < .18, elapsed, compactFloor.matches);
    if (backTo >= 0 && ((backFor -= dt) <= 0 || blackjack.active || blackjack.back(backTo))) backTo = -1;
    if (blackjack.active) blackjack.view(dt);
    slotGuests.update(dt,liftNow,calm,avatar.camp.seat?.place);
    // He is in goal on this visitor's screen while they play, and nobody strolls across the rink.
    slotGuests.server.root.visible=!shootout?.active;
    if(shootout?.active)for(const g of slotGuests.guests)if(shootout.covers(g.root.position))g.root.visible=g.aid.visible=false;
    slots.update(camera,calm,elapsed,liftNow);
    if (carry.phase === HOLD) aimStep();
    // A guest thrown out or walked out comes back in through the mirror a while later.
    for (let k = 0; k < RETURN_SLOTS; k++) if (elapsed >= returns[k]) { returns[k] = Infinity; crowd.returnGuest(0, BL.pokerModels.EXIT_Z - 1.8, Math.PI, camera.position); }
    // The Ooga driven here goes to the room with where it stands and its health; other players here are shown.
    // Follow the feet through either shaft. The camera can cross the ice independently.
    if(privateFloor || suiteVisit.index>=0)suiteVisit.update(pos.x,locationFeet(),pos.z);
    stepSuite();
    const zoneY = galleryLifts.moving ? galleryLifts.deckY : locationFeet();
    const aquarium = salon < 0 && !tubeRise && zoneY < BL.pokerGalleryLifts.soffit &&
      (privateFloor || landing || galleryLifts.moving || BL.pokerGalleryLifts.inBank(pos.x,pos.z) || zoneY < -2.3);
    if (!leaving) BL.net.setZone(aquarium ? suiteVisit.room?.zone || "emberden-aquarium" : "emberden");
    const drivenHere = people.player;
    BL.net.setBody(drivenHere ? drivenHere.traits.name : null);
    if (drivenHere) {
      const p = drivenHere.root.position, visual = BL.crew.visualState(drivenHere);
      if (visual && drivenHere === avatar && seated && peekK > 0.5) visual[3] |= PEEK_BIT;
      if (visual && drivenHere === avatar && seated && shuffleOn) visual[3] |= BL.pokerChipShuffle.BIT;
      // Seated, the turn of the head goes where an aim's would (nothing aims at a table): `seatHead`'s or the blackjack seat's, for the others' pages.
      if (visual && drivenHere === avatar && (seated || blackjack.seat >= 0)) visual[2] = Math.round(avatar.parts.head.rotation.y * 100);
      // Keep the room's chair height on the wire. The fitted hip minus standing leg length can put V2 below the seat band.
      // A blackjack seat sends the same standard hip, booster or not; each page adds the lift (blackjack's `remotePose`).
      const y = drivenHere === avatar && seated && heroChair >= 0 ? (pokerPlaces[(heroChair / 9) | 0].y || 0) + BL.pokerModels.sitY(avatar.traits.height)
        : drivenHere === avatar && blackjack.seat >= 0 ? (blackjackPlaces[blackjack.table].y || 0) + BL.pokerModels.sitY(avatar.traits.height) : p.y;
      // A longer standing leg must not move a seated player below the room's chair band.
      const hip = drivenHere === avatar && (seated && heroChair >= 0 || blackjack.seat >= 0) ? BL.pokerModels.wireHip(avatar) : drivenHere.baseY;
      // Below the upper gallery slab the same pose belongs to the lower lounge.
      const seat = drivenHere.camp.seat;
      const sole = seat?.kind === "spectator" && seat.floor < -5 ? Math.max(seat.floor, y - hip) : y - hip;
      BL.net.sendPose(p.x, BL.pokerBasement.wireY(p.x,sole,p.z), p.z, drivenHere.root.rotation.y, null, BL.crew.jetFlags(drivenHere), 0, visual, onChaise()?chaiseRest:0); BL.net.setHealth(drivenHere.health.value, drivenHere.health.stunned); }
    if (drivenHere && !leaving && !liftRide && !galleryLifts.moving && !loungeChair && !seated && !blackjack.active) {
      const p = drivenHere.root.position;
      if (salon === 0 || roofLevel() && BL.pokerSalons.onDeck(p.x, p.z))
        BL.visitSpot.note("poker", salon === 0 ? "chapel" : "high-rollers", drivenHere);
      else if (salon < 0 && seatTable < 0 && p.x <= BL.pokerRailway.edge) BL.visitSpot.note("poker", aquarium?suiteVisit.room?.place || "galleries":"", drivenHere);
    }
    // Which remote each chair is honoured for, before the pool poses them by it.
    presenceInput.zone = BL.net.state.zone; presenceInput.live = !!session.live; presenceInput.heroId = HERO; presenceInput.followed = session.live ? session.live.table : -1;
    BL.pokerPresence.resolve(presenceInput, owner);
    headDt = dt; rideTime=liftNow; remotes.update(dt); terraceLanding(); showRollers(dt,liftNow);
    // A remote the pool draws no body for (its cap, the visitor's own Ooga, any other it hides) holds no chair: that
    // seat keeps its stand-in and face. `posed` never hides a chair's owner, so this settles the same way every frame.
    for (let k = 0; k < owner.length; k++) { const r = owner[k]; if (r) { const b = remotes.body(r.id); if (!b || !b.root.visible) owner[k] = null; } }
    // After the pool, so a newly seated remote's body is there for its face: a table whose chairs changed hands (or
    // whose seated remote changed Ooga) rebuilds its figures, and the panel follows once.
    let rehoused = false;
    for (let i = 0; i < TABLE_N; i++) {
      let changed = seatsChanged;
      for (let k = i * 9; k < i * 9 + 9; k++) {
        const rec = owner[k], body = rec ? rec.body : null;
        // The chair's tell is dropped first, while `emoteBy` still names the remote leaving, so a turned arm is put back
        // before the rebuild below resets the chair.
        if (noteSeat(k)) changed = true;
        if (arriving[k] && (rec || performance.now() / 1000 > arriving[k])) { arriving[k] = 0; changed = true; }
        if (rec !== lastOwner[k] || body !== lastBody[k]) { changed = true; lastOwner[k] = rec; lastBody[k] = body; dropTell(k); }
      }
      if (changed) { seatFigures(i); rehoused = true; }
    }
    seatsChanged = false;
    if (rehoused) updatePanel();
    // Emotes: a chair that changed hands or emptied (the visitor's own once they stand) drops its emote and gesture; the
    // rest count down, a gesture ending the frame after it was posed at its end. The selected table's seats show what is
    // left, at a seat the panel shows as occupied, written only when a seat's emote changes.
    for (let k = 0; k < CHAIRS; k++) {
      const by = seated && k === heroChair ? avatar : owner[k];
      if (emoteBy[k] !== by) { dropEmote(k); dropTell(k); emoteBy[k] = by; }
      if (emoteTime[k] > 0 && (emoteTime[k] -= dt) <= 0) { emoteTime[k] = 0; emoteEmoji[k] = ""; }
      if (gestureKind[k]) { if (gestureT[k] >= 1) gestureKind[k] = 0; else gestureT[k] += dt / BL.pokerEmotes.GESTURE_TIME; }
    }
    for (let i = 0; i < 9; i++) {
      const k = selected * 9 + i, want = emoteTime[k] > 0 && snapshots[selected]?.seats[i] ? k : -1, count = want < 0 ? 0 : emoteCount[k];
      if (want !== shownChair[i] || count !== shownCount[i]) { shownChair[i] = want; shownCount[i] = count; panel.showEmote(i, want < 0 ? "" : emoteEmoji[k]); }
    }
    panel.setEmoteAvailable(!!people.player);
    const atScope = !!drivenHere && nearScope();
    if (atScope && !byScope && !telescope.active) hud.toast("Telescope · tap the brass tube or use Act to look through it.");
    byScope = atScope;
    // The room is heard from the Ooga driven here, else the visitor's own, facing the view's way on the floor; a view
    // straight down keeps the last facing.
    const heard = (drivenHere || avatar).root.position, lx = camera.target.x - camera.position.x, lz = camera.target.z - camera.position.z, fl = Math.hypot(lx, lz);
    EAR.x = heard.x; EAR.z = heard.z;
    EAR.y = drivenHere && drivenHere !== avatar ? heard.y - drivenHere.baseY : locationFeet();
    EAR.car = liftRide?.passenger ? salons.car.position.y : null;
    const overIce = BL.pokerSalons.onDeck(heard.x,heard.z);
    const atClubFloor = BL.rollerMotion.withinVisit(heard.x,EAR.y,heard.z) ||
      salon===2 && overIce && EAR.y>=BL.rollerMotion.height-1;
    // Past the inner walls the hall ends at their tops: the cornice cap and the ice rail over it are outdoors.
    const inHall = heard.x>=BL.pokerGlazing.WEST_X && heard.x<=BL.pokerGlazing.SIDE_X &&
      Math.abs(heard.z)<=BL.pokerGlazing.END_Z && EAR.y>-.4 &&
      EAR.y<(inWalls(heard.x,heard.z) ? BL.pokerVault.surfaceAt(heard.x,renderer.kind==="canvas2d") : BL.pokerVault.SPRING)-.05;
    EAR.place = atClubFloor && EAR.y<=BL.rollerMotion.height+2 ? "club" :
      inHall ? "hall" : overIce && EAR.y>=-.1 && EAR.y<=BL.pokerTreasuryLayout.bounds.ceiling ? "vault" : "outside";
    if (fl > 1e-4) { EAR.fx = lx / fl; EAR.fz = lz / fl; }
    engineBlockAge += dt;
    room.hall.clock.update(dt, elapsed, BL.chain.snapshot, now, camera.position, onDenBlock);
    // The hourglass also accepts quiet first sightings and corrections. Offline the pad shows block 3.
    const mechanism=room.hall.mechanism, tip=room.hall.clock.height || room.hall.iceChain.headers[0].height;
    if(tip!==mechanism.height)mechanism.tip(tip,true);
    mechanism.update(dt,calm);
    const blockAge = Math.max(0, now - blockLightStart);
    room.hall.blockRibbon(blockAge < RIBBON_MS ? blockAge / RIBBON_MS : -1, calm);
    // The chapel's sound comes up along the bridge (0.6 of it by the landing) and whole across the doorway; the hall's
    // reaches into the nave through the open door, by the distance from it.
    const heardZone=C.worldZone(heard.x,heard.z), along=C.progress(heard.x);
    const depth=clamp((C.FRONT_Z-heard.x)/4,0,1);
    const chapel=heardZone===C.ZONE.CHAPEL ? .6+.4*depth*depth*(3-2*depth) :
      heardZone===C.ZONE.BRIDGE || heardZone===C.ZONE.ISLAND ? .6*along*along*(3-2*along) : 0;
    // Evaluate both fades at the opening, including its full width.
    // Begin closing down the outside sound just past the threshold.
    const aperture = Math.hypot(heard.x-C.FRONT_Z,Math.max(0,Math.abs(heard.z+C.X)-C.DOOR_HALF));
    const through = salon===0 ? doorOpen*clamp(1-aperture/14,0,1) : 1;
    const doorPass = through*through*(3-2*through)*(1-.55*depth*depth*(3-2*depth));
    EAR.nave = Math.max(0, (chapel-.6)*2.5) * (1-.28*doorPass);
    footsteps.update(drivenHere);
    EAR.ocean=aquarium?basement.ocean:null;
    EAR.suite=aquarium && suiteVisit.index>=0;
    audio.update(dt, EAR, elapsed, chapel, doorPass);
    if(tubeFx){
      tubeFx=false;
      const r=BL.pokerSalons.ROOMS[1],t=BL.pokerSalons.TUBE,x=r.x+t.x,z=r.z+t.z;
      for(let i=0;i<10;i++){const a=i*Math.PI/5,c=Math.cos(a),s=Math.sin(a);fx.puff(x+.5*c,r.y+.08,z+.5*s,.9*c,.6,.9*s,.9);}
    }
    audio.wingbeats(salon===0?salons.heirlooms.hummingbird:null,currentSalon(),heard.y+1.1);
    // The dominant track follows the elevator mix, including when the listener mutes music.
    const playing = audio.nowPlaying, loudest = audio.loudest;
    if (playing !== shownTrack || loudest !== shownMusic) {
      shownTrack = playing; shownMusic = loudest;
      panel.nowPlaying(playing, loudest);
    }
    crowdBodies.length = 0;
    if (avatar.root.visible) { ownBody.x = avatar.root.position.x; ownBody.z = avatar.root.position.z; ownBody.radius = avatar.bodyRadius; crowdBodies.push(ownBody); }
    const remoteBodies = remotes.actors();
    for (let i = 0; i < remoteBodies.length; i++) crowdBodies.push(remoteBodies[i]);
    crowd.update(dt, elapsed, camera, compactFloor.matches || renderer.quality === "low", calm);
    // The gaming tables after the crowd, so their cues reach guests already posed this frame and their staff and dice
    // are drawn where this frame leaves them.
    room.games.update(dt, camera, gameCtx);
    for (const cashier of room.cashiers) cashier.update(dt, avatar ? avatar.root.position.x : NaN, avatar ? avatar.root.position.z : NaN);
    if (cashAsked) stepCashier();
    if (settleAsked) stepSettle();
    if (room.root.visible) smokeSeats(elapsed);
    crowdTimer += dt;
    if (crowdTimer >= 1) { crowdTimer = 0; crowd.setCap(crowdCap()); crowd.makeRoom(playersHere(), camera); }
    mirror.phase.update(dt, elapsed); mirror.body.update(dt); mirror.body.time = mirror.phase.ripples.time;
    const inExit = !promenade && !liftRide && salon<0 && avatar.root.position.y-avatar.baseY<1 && pilot.player && (seatTable < 0 || pendingStand) && Math.abs(avatar.root.position.x) < BL.bifrostModels.WINDOW.halfW
      && avatar.root.position.z + avatar.bodyRadius > BL.pokerModels.EXIT_Z && avatar.root.position.z <= BL.pokerModels.REAR_WALL_Z;
    if (!inExit) exitHeld = false; else if (!leaving && !exitHeld) leaveFloor();
    // Every table's light fits the lowest renderer tier; selected table goes first.
    const near = selected%hallCount, lights = hallLights;
    jazzBand.play(audio.jazzTime, calm, camera, compactFloor.matches || renderer.quality === "low",
      elapsed, roomCanvas.width / Math.max(1, roomCanvas.height));
    if (room.root.visible || salon<0 && !hallHidden && !journey.insideCoach)
      terraceScope.updateService(elapsed,calm,salon<0?pilot.player:null,fx,engineBlockAge);
    if (room.root.visible) {
      room.updateInstruments(elapsed,calm,BL.chain.snapshot);
      room.statues.update(elapsed,calm);
    }
    const inCasino = EAR.place === "hall" && room.root.visible && salon < 0 && !document.hidden;
    const jubilee = room.hall.halving.update(dt,elapsed,calm,BL.chain.snapshot,now);
    if (evening.clock(BL.net.serverNow()) && inCasino) audio.flourish(0,0);
    evening.update(dt, entranceView, calm, inCasino, blockAge, dawn, jubilee);
    const gala = inCasino ? Math.max(evening.night,dawn,jubilee) : 0;
    const hole = cosmos.parts.blackHole;
    hole.calm = calm;
    cosmos.update(dt, elapsed, renderOpts);
    const skyFlare = salon < 0 && cosmos.root.visible ? hole.flare : 0;
    blockLight.update(now, elapsed, calm, compactFloor.matches || renderer.quality === "low", salon, camera, panel.focused ? selected : -1);
    for (let slot = 0; slot < TABLE_N; slot++) {
      const i = slot<hallCount ? (near+slot)%hallCount : slot, p = pokerPlaces[i], o = slot * 8;
      if(slot<hallCount){
        const ease = Math.max(blockLight.tables[i], evening.power[i]);
        lights[o] = p.x; lights[o + 1] = theme.tableY; lights[o + 2] = p.z; lights[o + 3] = theme.tableRange;
        lights[o + 4] = theme.tableLight[0] + 0.85 * ease + .61 * jubilee;
        lights[o + 5] = theme.tableLight[1] - 0.14 * ease + .27 * jubilee; lights[o + 6] = theme.tableLight[2] - 0.2 * ease;
      }
      const v = gameTables[i];
      // A booster under whoever is drawn in each chair (the visitor, a claimed seat, a remote or a held seat's ghost).
      for (let j = 0; j < v.chairs.length; j++) {
        const pad = v.chairs[j].booster, sitter = figureAt(i, j), lift = sitter ? BL.pokerModels.seatLift(sitter) : 0;
        pad.visible = lift > 0;
        if (pad.visible) pad.scale.y = lift;
      }
      const moving = BL.pokerModels.stepChairs(v, dt);
      if (moving) followChairs(i, moving);
      // Far tables' cards stand taller, so their print layers keep apart in the depth buffer (poker-models.js).
      BL.pokerModels.riseCards(v, BL.pokerModels.cardRise(Math.hypot(p.x - camera.position.x, camera.position.y - BL.pokerModels.FELT_Y, p.z - camera.position.z), camera.near));
      // The table signs clear the overhead view with the fixtures.
      if (i !== suiteIndex) v.label.visible = room.fixtures.visible;
      if (v.lamp) v.lamp.visible = room.fixtures.visible;
      // The dealer's deck, cards and hands; past FAR_DEAL its hands rest. It holds the deck after at most three riffles and
      // looks at the seat whose turn it is.
      // Sat down at a table waiting for its game (its rules still to choose, or fewer than two players), the dealer spreads
      // the deck in its arch and the felt's chips are put away until the game starts.
      v.deal.spread(spreadAt(i)); if (chips) chips.tables[i].holder.visible = !v.deal.spreading;
      v.deal.expect(awaitsDeal(i)); v.deal.look(i === played || !localTable(i) ? snapshots[i] ? snapshots[i].turn : -1 : lookRound(i, elapsed));
      const distance2 = (p.x - camera.position.x) ** 2 + (p.z - camera.position.z) ** 2;
      const focused = seatTable === i || selected === i && (panel.focused || watching);
      const step = dealerStep(i, dt, elapsed, distance2, focused);
      if (step) {
        const guest = i < hallCount && seatTable < 0 && salon < 0 && avatar.root.visible ? avatar.root.position : null;
        v.deal.update(step, !focused && distance2 > FAR_DEAL * FAR_DEAL, calm, guest);
      }
      // A card landing puts its seat's pair back as dealt (flat), after this frame's peeks were bent: bent again now, so
      // a card already lifted never shows flat for a frame as the other lands.
      for (let j = 0; j < 9; j++) { const k = i * 9 + j; if (lifted[k]) liftCards(i, j, liftE[k * 2], liftE[k * 2 + 1]); }
    }
    // On the waterfront, use the four far-side poker lamp slots for the blackjack pendants.
    if (camera.position.x < -21 && salon < 0) {
      const row = BL.pokerModels.BLACKJACK;
      for (let slot = 0; slot < hallCount; slot++) {
        const i = (near + slot) % hallCount;
        if (i % 2) {
          const p = row[i >> 1], o = slot * 8;
          lights[o] = p.x; lights[o + 2] = p.z;
        }
      }
    }
    if (seated && heroChair >= 0) seatHero();
    for (let i = 0; i < 3; i++) {
      const o = (BL.pokerModels.CHANDELIER_SLOT + i) * 8, ease = Math.max(blockLight.fixtures[i], gala*.52);
      // Aim the diffuse pool below the hanging crystals. During a block
      // event the expanding light climbs back into the fixture.
      lights[o] = 0; lights[o + 1] = 6.6 + (BL.pokerModels.CHANDELIER_LIGHT_Y - 6.6) * ease; lights[o + 2] = (i - 1) * 24; lights[o + 3] = theme.roomRange + 18 * ease;
      // The block pulse takes over from the slow glint on each ring of crystals.
      const glint = calm ? 0 : .036 * Math.sin(elapsed * .78 + i) + .016 * Math.sin(elapsed * 2.31 - i * 2);
      const pool = (1 - ease) * (1 + glint);
      // Let a slow flare warm the existing pools, strongest under the arrival end of the vault.
      const amber = skyFlare * (.06 + i * .08) * (1 - ease);
      lights[o + 4] = theme.roomLight[0] * pool + 3.8 * ease + amber;
      lights[o + 5] = theme.roomLight[1] * pool + 1.38 * ease + amber * .36;
      lights[o + 6] = theme.roomLight[2] * pool + .18 * ease;
    }
    // Out on the crossing the fog decides what stands: the hall until the fog has closed, the chapel once it has (see
    // `stepVeil`). The walkway and the terrace stay out in the night with the bridge. A tier step-down rebuilds the bank
    // for the new tier.
    if (renderer.quality !== bankTier) buildBank();
    const inLowerCore=salon<0 && avatar.root.position.y-avatar.baseY< -2.3;
    const below = inLowerCore && (privateFloor || landing || galleryLifts.moving) &&
      pilot.player === avatar && camera.position.y < -2.3;
    const wasVisible = room.building.visible;
    stepVeil(elapsed, below); biasWalker();
    blackjack.figures(below, below && (galleryLifts.inside || galleryLifts.moving || galleryLifts.inShaft));
    // The passenger carriages are siblings of the terrace. External
    // brake shots and disembarkation bring the terrace back this frame.
    const cabin = journey.insideCoach;
    terraceScope.root.visible = salon !== 1 && !cabin;
    // The layers of painted glass, carpets and moving scenery make a
    // depth pass cheaper than shading the covered pixels on desktop.
    const interiorView = salon===0 || salon<0 && crossing===BL.pokerCrossing.ZONE.HALL && !cabin && room.root.visible &&
      Math.abs(camera.position.x)<35 && Math.abs(camera.position.z)<35 && camera.position.y>0;
    // Use the hall's light masks and batched opaque shader on the railway too.
    // Keep every lamp and caster. Trim only instances outside the pass frustum,
    // and submit moving costume parts once against the depth of the scenery.
    const railwayView = salon<0 && pilot.player===avatar && (cabin || avatar.root.position.x>BL.pokerRailway.edge-9);
    // Until the glass is fitted a direct chapel arrival needs only the ordinary lamps.
    renderOpts.tiledLighting = interiorView && (salon!==0 || !!salons.projector) || railwayView;
    renderOpts.roomDepth = renderOpts.tiledLighting && salon<0;
    renderOpts.trimPassInstances = railwayView || inLowerCore;
    // Cover the length of the waiting room. The casino beyond it still
    // writes depth in colour, without submitting its entire vault twice.
    renderOpts.depthReach = railwayView && !cabin ? 40 : 0;
    if (crossingBridge.polish) crossingBridge.polish.restGloss = railwayView;
    // From the bridge even a westward view stacks the train, station and
    // casino. Establish depth before shading those layers in either direction.
    renderOpts.heavyOverdraw = railwayView || !compactFloor.matches && pilot.player===avatar && interiorView;
    // Behind the aquarium walls the ice, reef and suite interiors overlap.
    // Preserve the first visible sample where painted faces share depth.
    renderOpts.orderedDepth = inLowerCore && !renderOpts.tiledLighting;
    renderOpts.firelight=inLowerCore ? (calm?1:.98+.065*Math.sin(elapsed*1.31)+.038*Math.cos(elapsed*2.57)) : 0;
    // The ice windows and the lower galleries look into one ocean. Keep
    // the dry rooms, suite triggers and passenger lifts on their own floor.
    const vaultView=!inLowerCore && inVaultView();
    const lifts=BL.pokerGalleryLifts;
    const nearLift=salon<0 && (galleryLifts.moving || pos.z<lifts.front+12 &&
      (pos.x>lifts.edge-12 || pos.x< -lifts.edge));
    const nearVault=salon<0 && pos.z<BL.pokerTreasury.bounds.z1+14;
    basement.prepare(inLowerCore,vaultView,nearLift,nearVault);
    if(inLowerCore || vaultView || nearLift || nearVault)treasury.glacier.ready();
    basement.exterior.visible=(inLowerCore || vaultView) && basement.waterReady;
    treasury.glacier.shell.visible=vaultView;
    galleryLifts.root.visible=!vaultView;
    // On a phone the hall hides the ice and crater from the inner floor.
    // Above the glass roof the ice is still hidden, but the crater is in view.
    basement.volcanoRoot.visible=terraceScope.root.visible && (salon!==0 || doorOpen>0);
    if(floorMemory){
      const eye=camera.position,inside=interiorView || salon<0 && crossing===BL.pokerCrossing.ZONE.HALL && !cabin && room.root.visible;
      const overFloor=inside && !inLowerCore && !nearLift && eye.y>0 && eye.y<8 && Math.abs(eye.x)<24 && eye.z> -28 && eye.z<37 &&
        (eye.z<20 || camera.target.z<eye.z);
      const overRoof=inside && !galleryLifts.moving && eye.y>15 && eye.x<30;
      galleryLifts.root.ice.visible=!overFloor && !(overRoof && Math.abs(pos.x)<22);
      if(overFloor)basement.volcanoRoot.visible=false;
    }
    basement.visible=inLowerCore && room.building.visible;
    // The casino's recessed transaction well projects past the rear glass.
    // Its packet clock still drives the ceiling while the eye is downstairs.
    // Keep the same layers when the camera passes outside the glass.
    room.hall.root.visible=!inLowerCore;
    room.hall.aquarium.setDeep(basement.exterior.visible);
    if(basement.exterior.visible){
      basement.ocean.update(dt,BL.net.serverNow()/1000,calm,sky);
      basement.reef.update(elapsed,calm,basement.ocean.scatter,basement.ocean.life.sharks,vaultView);
    }else if(terraceScope.root.visible){
      basement.ocean.updateBay(BL.net.serverNow()/1000,calm);
      if(camera.position.y>=BL.pokerCrossing.CHAPEL.h)basement.ocean.crossing.leviathan.body.visible=false;
    }
    if(inLowerCore)suiteVisit.drawDoors(pos.x,pos.z,dt,calm);
    treasury.root.visible=salon!==1 && !inLowerCore;
    treasury.glacier.underside.visible=inLowerCore;
    // Under the sea nothing of the valley shows, except beside the east lift. The hall goes too, from seven metres down.
    const under=inLowerCore?-camera.position.y:0;
    if(viewGroups)viewGroups.update(journey.valley,under>7,under>3 && camera.position.x<30);
    renderOpts.viewGroups=viewGroups?.groups;
    if(floorMemory){
      floorMemory.update("ocean",dt,basement.exterior.visible,inLowerCore || vaultView || nearLift || nearVault);
      floorMemory.update("rooms",dt,inLowerCore,nearLift);
      floorMemory.update("casino",dt,!inLowerCore,nearLift);
    }
    treasury.furnishings.visible=!inLowerCore && camera.position.z< -12 && camera.position.y<BL.pokerTreasury.bounds.ceiling;
    treasury.glacier.vista.visible=treasury.furnishings.visible || inLowerCore;
    salons.showStaff(!hallHidden && !inLowerCore && salon!==1 &&
      (camera.position.z< -6 || !!rollerState?.trip));
    stepRoof(dt,elapsed,inLowerCore);
    const pending=inLowerCore?basement.waiting:salons.high.deck.visible?salons.high.waiting:null;
    renderOpts.streaming=pending?.size?pending:null;
    for(const guard of salons.guards)guard.root.visible=salons.high.deck.visible;
    if (room.floor.gloss) room.floor.gloss.visible = salon < 0 && room.root.visible && room.building.visible && !farTables?.visible || salon === 2;
    // (and from the chapel while its doors stand open, out over the water)
    room.hall.aquarium.root.visible = salon < 0 && !cabin || salon === 2 || salon === 0 && doorOpen > 0;
    // Reuse the depth pass between samples. The renderer still redraws immediately on a light change.
    // The train runs outside the casino's fixed 35 m light frustum.
    // Reuse its depth map there, and resample on the first frame back.
    const distantHall = farTables?.visible;
    const shadowHz = distantHall ? 4 : compactFloor.matches || renderer.quality === "low" ? 12 : 16;
    renderOpts.shadowSample = cabin || salon<0 && !hallHidden && !room.root.visible ? -1 :
      salon < 0 && room.root.visible ? Math.floor(elapsed * shadowHz) : undefined;
    // Never carry the outward view's depth map into a turn back toward the hall.
    if(!wasVisible && room.building.visible)renderOpts.shadowSample=undefined;
    const delivery=room.hall.iceChain,previousAge=delivery.deliveryTime;
    delivery.update(dt,calm,sealNote,salon<0?avatar:null);
    if(previousAge<BL.pokerGlacier.lowerTime && delivery.deliveryTime===BL.pokerGlacier.lowerTime &&
        salon<0 && BL.pokerGlacier.onHatch(avatar))hud.toast("Step off the glass to let the lift collect the block.");
    room.hall.update(dt, elapsed, calm, room.root.visible, camera);
    if(terraceScope.root.visible)basement.updateCrater(calm);
    // Read the actual pose after the bull advances, including its reduced-motion hold.
    basement.quantum.rotor.rotation.y=room.hall.pedestal.rotation.y;
    if(inLowerCore){
      basement.ceiling.update(room.hall.channel,elapsed,calm,room.root.visible);
      basement.quantum.update(dt,calm);
    }
    if(salons.high.deck.visible){
      const bear=salons.high.bear,yaw=BL.pokerBull.pose.yaw,turn=yaw-bear.pedestal.rotation.y;
      const p=avatar.root.position,feet=p.y-avatar.baseY;
      if(turn && salon===2 && pilot.player===avatar && !avatar.hop && !liftRide &&
        Math.abs(bear.surfaceAt(p.x,p.z,feet)-feet)<.025){
        const z=bear.pedestal.position.z,dx=p.x,dz=p.z-z,c=Math.cos(turn),s=Math.sin(turn);
        p.x=dx*c+dz*s;p.z=z+dz*c-dx*s;avatar.root.rotation.y+=turn;rideTurn(turn);
      }
      bear.update(yaw,BL.chain.snapshot,now,camera,calm?Infinity:blockAge);
    }
    if(crossingBridge.root.visible)crossingBridge.scroll?.(elapsed,calm);
    if (snow) { snow.node.visible = cosmos.root.visible && !cabin; if (snow.node.visible) snow.update(elapsed); }
    hud.updateBoard(elapsed);
    renderOpts.lightCount = renderer.kind === "webgl2" && renderer.quality === "high" ? highLightCount : hallLightCount;
    salons.tube.visible=tubeRise>0;
    if (bolt >= 0) stepBolt(dt);
    treasury.glacier.update(dt,elapsed,calm,room.hall.iceChain,audio,fx,iceShards,camera.position);
    if (salon >= 0) {
      const r = currentSalon(), ice = salon === 1;
      for (let k = 0; k < 2; k++) {
        const off = k * 8;
        lights[off] = r.x + (k ? 3 : -3); lights[off + 1] = r.y + 2.8; lights[off + 2] = r.z + (k ? 1 : -2);
        lights[off + 3] = 9; lights[off + 4] = ice ? 0.7 : 1.55; lights[off + 5] = ice ? 1.15 : 1.08; lights[off + 6] = ice ? 1.65 : 0.67;
      }
    }
    // The bar's opal counter lamp lights the jacket, shaker and garnish up close.
    if(salon<0 && Math.hypot(camera.position.x-BL.pokerTerrace.serviceX,camera.position.z+35)<8) {
      lights[0]=BL.pokerTerrace.serviceX-.6; lights[1]=2.45; lights[2]=-34.0; lights[3]=4.5;
      lights[4]=2.12; lights[5]=1.65; lights[6]=1.16;
    }
    if (photo.active) {
      const b=BL.pokerClub.booth;
      lights[0]=b.x+.9; lights[1]=2.55; lights[2]=b.z-2.65; lights[3]=5.6;
      lights[4]=2.7; lights[5]=2.18; lights[6]=1.68;
    }
    renderOpts.lights=salon===2 ? salons.high.lights : hallLights;
    if (salon === 2) {
      renderOpts.ambientFloor=Math.max(renderOpts.ambientFloor,.47);
      renderOpts.lightCount=salons.high.lights.length/8;
    }
    const lampFeet=avatar.root.position.y-avatar.baseY;
    if(inLowerCore && (lampFeet< -5.3 || inGalleries(avatar.root.position.x,lampFeet,avatar.root.position.z))){
      const lamps=BL.pokerBasement.lighting(lampFeet);
      // The gallery currents can use the hall's fixed lamp slots. Keep the two banks separate.
      galleryLights.set(lamps);
      renderOpts.lights=galleryLights;
      renderOpts.lightCount=(basement.air?basement.air(camera,elapsed,calm,galleryLights,lamps.length):lamps.length)/8;
      const dim=basement.ocean.dim;
      for(let i=0;i<lamps.length;i+=8){
        galleryLights[i+4]*=dim;galleryLights[i+5]*=dim;galleryLights[i+6]*=dim;
      }
      renderOpts.ambientFloor=Math.max(renderOpts.ambientFloor,BL.pokerBasement.fillAt(lampFeet));
    }
    renderOpts.characterProjection=salon===0?salons.projector:null;
    // The rink's own lamps, over the lounge's, while a visitor plays on it.
    if(shootout?.active)renderOpts.lightCount=Math.min(32,shootout.light(galleryLights,Math.min(renderOpts.lightCount,20)));
    // The veil's light set: the hall's until the fog has closed, none in the thickest fog, then the chapel's, which holds
    // on the island and inside alike; the chapel's fill eases in over the last 4 m before the sill and the first 4 m inside.
    const at=avatar.root.position;
    const lit=veil.set===2;
    if(lit!==chapelLit){chapelLit=lit;if(!lit)installHallLamps();}
    // Ease across the full width of the door, even walking off centre.
    const outside=Math.hypot(at.x-C.FRONT_Z,Math.max(0,Math.abs(at.z+C.X)-C.DOOR_HALF));
    const sill=crossing===C.ZONE.CHAPEL ? .5+.5*clamp((C.FRONT_Z-at.x)/4,0,1) :
      crossing===C.ZONE.ISLAND ? .5*clamp(1-outside/4,0,1) : 0;
    const fillK=sill*sill*(3-2*sill);
    applyFill(fillK);
    // Hold the two endpoints exactly. Soften the glare in the mist without
    // changing its sheets, the bridge lamps or the chapel's projected light.
    renderOpts.bloomStrength=hallFill.bloomStrength+(loungeFill.bloomStrength-hallFill.bloomStrength)*fillK-.038*smooth(veil.sky);
    fogFill(fillK);
    if (rite !== Infinity && veilT > 0 && salon < 0) {
      // Tint the existing fog without changing its coverage, opacity or eye beams.
      const glow = veil.sheets * (calm ? .12 : .38) * procession.pulse(rite, 5 + 10 * veilT, 2.6);
      crossFog[0] += (.96 - crossFog[0]) * glow;
      crossFog[1] += (.56 - crossFog[1]) * glow;
      crossFog[2] += (.17 - crossFog[2]) * glow;
    }
    // The desert's bounced light comes up with the clearing mist and falls away at the chapel sill.
    if(chapelLit){
      const gardenLight=smooth(1-veil.sky)*(1-fillK);
      renderOpts.ambientFloor+=(.78-renderOpts.ambientFloor)*gardenLight;
      renderOpts.directStrength+=(.48-renderOpts.directStrength)*gardenLight;
    }
    if(fillK>0){
      const ambient=renderer.kind==="canvas2d"?.28:.17;
      renderOpts.ambientFloor+=(ambient-renderOpts.ambientFloor)*fillK;renderOpts.directStrength+=(.07-renderOpts.directStrength)*fillK;
    }
    if (chapelLit) {
      if(renderOpts.lights===galleryLights)renderOpts.lights=lights;
      hearthLight(lights,0,hearthPulse,1);
      lights.set(salons.windowLights,8);
      const off=8+salons.windowLights.length,r=BL.pokerSalons.ROOMS[0];
      lights[off]=r.x-.32;lights[off+1]=r.y+2*(BL.pokerHearth.emblemY-.36);lights[off+2]=r.z-r.d/2+3.28;
      lights[off+3]=5.2;lights[off+4]=.94+hearthPulse;lights[off+5]=.36+hearthPulse*.58;
      lights[off+6]=.10+hearthPulse*.18;lights[off+7]=0;
      // The white flame in the floor casts a small pool of light on passing feet.
      const flame=off+8;
      lights[flame]=r.x;lights[flame+1]=r.y+.22;lights[flame+2]=r.z;lights[flame+3]=2.6;
      lights[flame+4]=lights[flame+5]=lights[flame+6]=.32;lights[flame+7]=0;
      lights.set(salons.heirlooms.hollowLights,flame+8);
      renderOpts.lightCount=(flame+8+salons.heirlooms.hollowLights.length)/8;
      for(let i=0;i<renderOpts.lightCount*8;i+=8){
        const x=lights[i];lights[i]=lights[i+2];lights[i+2]=-x;
      }
    }
    if(chapelLit && salon<0)BL.pokerChapelLights.illuminate(lights,BL.pokerSalons.ROOMS[0],elapsed,calm,doorOpen,fillK,gardenAge);
    if (chapelLit && rite !== Infinity && fillK > 0) {
      const gain = fillK * (calm ? .18 : .65) * procession.pulse(rite, 18, 4);
      for (let i = 8; i < 8 + salons.windowLights.length; i += 8) {
        lights[i+4] *= 1 + gain; lights[i+5] *= 1 + gain; lights[i+6] *= 1 + gain;
      }
    }
    if (veil.set === 1) renderOpts.lightCount = 0;
    if (salon < 0 && !inLowerCore && camera.position.x > 17 && Math.abs(camera.position.z) < 11) {
      // Borrow the two far-end table lamps for the brass lanterns while looking out from this bay.
      const fade = clamp((camera.position.x - 17) / 5, 0, 1) * clamp((11 - Math.abs(camera.position.z)) / 4, 0, 1);
      // The west bank's first and last tables, across the room from the bay.
      for (let slot = 0; slot < hallCount; slot++) {
        const i = (near + slot) % hallCount;
        if (i !== 0 && i !== hallCount - 2) continue;
        const off = slot * 8, s = i === 0 ? 1 : -1;
        lights[off] += (28 - lights[off]) * fade; lights[off+1] += (1.7 - lights[off+1]) * fade;
        lights[off+2] += (s * 4.9 - lights[off+2]) * fade; lights[off+3] += (7.4 - lights[off+3]) * fade;
        lights[off+4] += (1.85 - lights[off+4]) * fade; lights[off+5] += (1.12 - lights[off+5]) * fade;
        lights[off+6] += (.65 - lights[off+6]) * fade;
      }
    }
    if(salon<0 && !inLowerCore && !photo.active && !telescope.active)journey.light(renderOpts,lights);
    if(inTreasury() && camera.position.y<8.4 && camera.position.z< -36){
      BL.pokerGlacier.light(renderOpts);fillShown=-1;
    }
    // The colonnade's candles flicker, each on its own beat.
    for (let i = 0; i < room.glazing.flames.length; i++) room.glazing.flames[i].glow = 0.84 + BL.blaze.flare(elapsed, i * 2.3) * 1.3;
    if (!session.paused) {
      timer += dt;
      // A table of computer opponents alone counts down from waiting too; a table the visitor's Ooga is walking to for
      // Ask Ooga To Move holds its next hand until the guest is lifted.
      // So does the one the visitor sits at in 3D, whose HUD has no Deal button.
      // The next hand's countdown runs through the dealer's collect and shuffle, which it was set long enough for (a
      // hand ending sets it to at least `restTime`); the deal itself still waits for the dealer to be ready.
      // Only the table in play (`playedTable`) is played for real; the rest stand as they are, their hands out.
      played = playedTable();
      // A table coming into play, or going out of it, makes its bots' decisions afresh: its clock stood still meanwhile,
      // so a new turn can carry an old one's deadline (`botThink` knows a turn by it).
      if (played !== lastPlayed) { forgetPlans(played); forgetPlans(lastPlayed); lastPlayed = played; }
      for (let i = 0; i < TABLE_N; i++) if (i === played && localTable(i) && session.autoDeal[i] && (snapshots[i].result || dealsWaiting(i) && snapshots[i].phase === "waiting") && !(carry.phase === WALK && carry.table === i)) nextHand[i] = Math.max(0, nextHand[i] - dt);
      // The table clock: a turn past its time bank checks or folds; then each bot on turn thinks, then acts.
      session.clock += dt;
      if (played >= 0 && localTable(played)) session.clocks[played] += dt;
      // Hear the deadline before tick advances to the next player (including the seated 3D HUD).
      if ((panel.focused || seatTable === selected) && localTable(selected)) panel.clock(snapshots[selected].clock, clockNow(selected), seatTable === selected && !pendingStand, false);
      let moved = false;
      for (let i = 0; i < TABLE_N; i++) {
        if (i !== played || !localTable(i)) continue;
        const t = session.tables[i], clockNow = session.clocks[i];
        // The first turn's clock of each street starts once the dealer has its cards down (the hole cards, the flop, the
        // turn, the river), not as they are dealt: restamped when the deal ends with nobody yet acted on the street (the rules'
        // `restamp` refuses once anyone has).
        // (a game's draw for the button, its hold, collect and shuffle included, is dealing too: hole cards still to come)
        const dealing = gameTables[i].deal.stage === 2 || gameTables[i].deal.dealing, s = snapshots[i];
        if (holeDealing[i] && !dealing && s && s.turn >= 0 && t.restamp(clockNow)) { syncTable(i); moved = true; }
        holeDealing[i] = dealing ? 1 : 0;
        // (and no clock runs out while the dealer still deals: the turn is restamped once the cards are down)
        try { if (!dealing && t.tick(clockNow)) { syncTable(i); moved = true; } } catch (error) { session.autoDeal[i] = false; panel.notice(error.message); }
        if (botThink(i, clockNow)) moved = true;
      }
      if (moved) updatePanel();
    }
    // The visitor's pre-action: void it when the hand, the street or (for Check and Call Any) the bet moved on, else
    // take it the moment the turn comes.
    if (preAction) {
      const s = seatTable >= 0 && !pendingStand ? snapshots[seatTable] : null, take = s ? BL.pokerHud.preDecision(preAction, s) : "void";
      if (take === "void") { preAction = null; updatePanel(); }
      // (and only once the dealer has the cards down: a turn come during the deal waits for it)
      else if (take !== "keep" && !session.paused && !(session.live && session.live.busy) && !gameTables[seatTable].deal.dealing) { const amount = preAction.amount; preAction = null; action(take, take === "raise" ? amount : undefined, s.version); }
    }
    if (timer >= 0.8) {
      timer %= 0.8;
      let changed = false;
      for (let i = 0; i < TABLE_N; i++) {
        if (!localTable(i)) continue;
        // (a table out of play deals and acts on nothing, but is still drawn as it stands when something changes it)
        // One between hands, once its dealer has shown the last, is given a hand under way, so it still looks played.
        if (i !== played) {
          const t = session.tables[i];
          if (!t.playing && session.autoDeal[i] && dealReady(i) && !gameTables[i].deal.beforeResult) warmTableHand(i);
          if (t.version !== gameTables[i].version) { syncTable(i); changed = true; }
          continue;
        }
        const t = session.tables[i], s = snapshots[i], player = s.seats[s.turn];
        try {
          // (a hand is dealt only once the dealer has the whole deck back and shuffled)
          if ((s.result || dealsWaiting(i) && s.phase === "waiting") && session.autoDeal[i] && nextHand[i] === 0 && gameTables[i].deal.ready) {
            // (the visitor out of chips is dealt no cards until they refill: the computer opponents play on without them,
            // and a refill asked for meanwhile comes now, so the visitor is dealt in)
            if (session.rules[i] && session.rules[i].awaiting) nextHand[i] = 5;
            else {
              const r = session.rules[i];
              if (session.refillNext[i]) { session.refillNext[i] = 0; topUp(t, r); }
              if (r && r.dirty) applyPractice(i, false);
              else if (r) { for (const p of t.snapshot().seats) if (p && p.bot && p.stack === 0) t.refill(p.id, r.stack); }
              else BL.pokerCarry.refillBots(t);
              if (t.snapshot().seats.filter(p => p && p.stack > 0 && p.state !== "sittingOut").length >= 2) t.start();
              // Too few at a table of computer opponents (a guest asked to move): it waits for players, dealing on.
              else if (dealsWaiting(i)) nextHand[i] = 5;
              else session.autoDeal[i] = false;
            }
            changed = true;
          } else if (i === seatTable && pendingStand && player?.id === HERO) { const l = t.snapshot(HERO).legal; if (l) t.act(HERO, l.check ? "check" : "fold"); }
        } catch (error) { session.autoDeal[i] = false; panel.notice(error.message); }
        if (i === seatTable && pendingStand && !t.playing) { cashOut(t); seatTable = -1; pendingStand = false; }
        // A seat saved by Quick seat while every table was mid-hand: taken the moment this table's hand ends.
        if (i === quickWait && !t.playing && seatTable < 0) { quickWait = -1; selected = i; action("quick"); }
        if (t.version !== gameTables[i].version) { syncTable(i); changed = true; }
      }
      if (changed) updatePanel();
    }
    // Tells: a live table that went down forgets its own; a paused practice game holds every tell where it stands.
    if (session.live && session.live.connection !== "live") { if (tellsOn) { tellsOn = false; for (let i = 0; i < TABLE_N; i++) forgetTable(i); } }
    else if (session.live || !session.paused) { tellsOn = true; for (let i = 0; i < TABLE_N; i++) stepTells(i, dt); }
    chips.update(dt);
    for (let i = 0; i < TABLE_N; i++) poseSorters(i);
    stepShuffle(dt);
    stepButtons(dt); stepAllIns(dt); stepPlaques();
    const seconds = session.live && !localTable(selected) ? session.live.deadline === null ? -1 : Math.max(0, Math.ceil((session.live.deadline - BL.net.serverNow()) / 1000)) : Math.ceil(nextHand[selected]);
    // The hand as presented moves on with the dealer: another board card landed, or the result shown.
    if (stageOf(selected) !== shownStage) updatePanel();
    // The table sounds (poker-hud.js, while Table sounds is checked): what the dealer and the chips of the table the
    // visitor sits at or looks at did since the last frame. A table first heard is taken as it stands.
    const soundAt = panel.focused || watching || seatedUi.shown ? selected : -1;
    // How loud that table plays here: full seated at it, else by its rug (`onRugAt`). The panel follows the selected
    // table after the visitor walks off and still cues its hand's end (the pot pushed to the winner), so its own cues
    // are heard by that table's rug (`panelLevel`), while the floor's and shuffles' sounds keep their own levels.
    let tableLevel = 1, tablePan = 0, panelLevel = 1, panelPan = 0;
    if (blackjack?.active) { if (blackjack.seat < 0) { const t = blackjackPlaces[blackjack.table]; panelLevel = tableLevel = onRugAt(t, "blackjack"); panelPan = tablePan = panTo(t); } }
    else if (!seated) {
      const t = pokerPlaces[selected]; panelLevel = onRugAt(t, "poker"); panelPan = panTo(t);
      if (soundAt >= 0) { tableLevel = panelLevel; tablePan = panelPan; }
    }
    panel.setTableLevel(tableLevel, tablePan, panelLevel, panelPan);
    if (soundAt >= 0) {
      const dl = gameTables[soundAt].deal, landed = chips.tables[soundAt].landed;
      if (soundAt !== soundTable) { soundTable = soundAt; soundRiffles = dl.riffles; soundBridges = dl.bridges; soundCards = dl.cards; soundFolds = dl.folds; soundChips = landed; }
      if (dl.folds !== soundFolds) { panel.tableSound("fold", dl.folds - soundFolds); soundFolds = dl.folds; }
      if (dl.riffles !== soundRiffles) { panel.tableSound("interleave", dl.riffles - soundRiffles, 1, tablePan, dl.shuffleRate); soundRiffles = dl.riffles; }
      if (dl.bridges !== soundBridges) { panel.tableSound("bridge", dl.bridges - soundBridges, 1, tablePan, dl.shuffleRate); soundBridges = dl.bridges; }
      if (dl.cards !== soundCards) { panel.tableSound("card", dl.cards - soundCards); soundCards = dl.cards; }
      // Keep counting while the ribbon hides the chips, so bringing the
      // stacks back never replays a landing from the spread or gather.
      if (landed !== soundChips) {
        if (chips.tables[soundAt].holder.visible) panel.tableSound("chip", landed - soundChips);
        soundChips = landed;
      }
    } else soundTable = -1;
    const nearby = floorEvents.update(dt, soundAt, (inCasino || (roofLevel() || suiteAt >= 0) && !document.hidden) && !blackjack?.active && !leaving && !liftRide);
    if (nearby >= 0 && gameTables[nearby].deal.slideTime >= 0) {
      const place = pokerPlaces[nearby];
      panel.tableWash(gameTables[nearby].deal, onRugAt(place, "poker"), panTo(place));
    } else panel.tableWash(soundAt >= 0 && !leaving && !blackjack?.active ? gameTables[soundAt].deal : null);
    // Auto top up, and Auto refill once out of chips: as the hand's result shows (or between hands), once a hand.
    if ((panel.autoRefill || panel.autoTopUp && panel.topTo) && !session.live?.looking && !session.live?.setup?.tourney && session.live?.buys !== false && seatTable >= 0 && seatTable === selected && !pendingStand && !session.paused && !(session.live && (session.live.busy || session.live.connection !== "live"))) {
      const s = presented(seatTable), me = s && s.seats.find(p => p?.id === HERO);
      if (me && (me.stack === 0 || panel.autoTopUp && panel.topTo) && (s.result || s.phase === "waiting") && refilledFor !== s.hand) {
        refilledFor = s.hand;
        action("refill");
      }
    }
    if (shownCountdown !== seconds) { shownCountdown = seconds; panel.countdown(seconds, session.autoDeal[selected]); }
    if ((panel.focused || seatTable === selected) && !localTable(selected)) panel.clock(snapshots[selected].clock, clockNow(), seatTable === selected && !pendingStand, false);
    else if (session.paused && !session.live && (panel.focused || seatTable === selected)) panel.clock(snapshots[selected].clock, clockNow(), seatTable === selected && !pendingStand, true);
    showTablePrompt(nearbyTable());
    warmTable(); heldClock();
    tableVoice();
    // (a chair the server has put them down for is waited for as long as the hand takes)
    if (claim >= 0 && claimSent && session.live?.connected && session.live.asked) claimAt = performance.now() / 1000;
    if (claim >= 0 && performance.now() / 1000 - claimAt > CLAIM_WAIT) { placeInAisle(); setView(false); hud.toast(session.live?.connected ? "The table didn't seat you. Try again." : "Couldn't reach the table. Try again."); }
    const act=loungeAct();
    if(act||actPrompt)showLoungeAct(act);
    if(avatar.root.position.y-avatar.baseY<BL.pokerGalleryLifts.lower+2)layRink();
    shootout?.step(dt);
    S.stepTweens(dt); fx.update(dt, elapsed);
  };
  // The director abandoned a switch `go` had accepted (its scene could not be prepared) and has said so once: the
  // visitor stays here. The bolt puts the seal and card back as its own failure does, without a second toast, and lets
  // go of the Ooga it named for the Factory; a refused walk out through the mirror waits for the Ooga to step back.
  const stay = () => {
    const was = departing;
    departing = null; leaving = false;
    if (was === "bolt") { world.pilot = null; if (inTreasury()) { bolt = -1; treasury.glacier.seal.glow = 1; htlcHud.openPay(); } }
    else if (was === "floor") exitHeld = true;
  };
  // Over the middle of a live table waiting on its host's settings (`awaitingAt`): who the table waits on, or to the host
  // that it waits on them. The text and its width are made only when what it says changes.
  let startingKey = "", startingText = "", startingW = 0;
  const STARTING_FONT = "600 15px system-ui, sans-serif";
  const drawStarting = (c, project) => {
    const live = session.live;
    if (!onGamingFloor(selected) || !awaitingAt(selected) || live && localTable(selected) || !snapshots[selected]) return;
    // (at a practice table the visitor is always its host)
    const host = !live || live.host, k = live ? live.setup.hostSeat : -1, p = Number.isInteger(k) && k >= 0 ? snapshots[selected].seats[k] : null;
    const key = host ? "\u0001" : p ? p.name : "";
    const T = pokerPlaces[selected], at = project(T.x, (T.y || 0) + BL.pokerModels.FELT_Y + 0.6, T.z);
    if (!at) return;
    c.save();
    c.font = STARTING_FONT;
    if (key !== startingKey || !startingText) {
      startingKey = key;
      startingText = host ? "Choose the game settings to deal" : (p ? p.name : "The host") + " is starting a game";
      startingW = Math.ceil(c.measureText(startingText).width) + 28;
    }
    const x = Math.round(at.x - startingW / 2), y = Math.round(at.y - 17);
    c.fillStyle = "rgba(20,40,32,0.84)"; c.fillRect(x, y, startingW, 34);
    c.strokeStyle = "rgba(244,221,162,0.7)"; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, startingW - 1, 33);
    c.fillStyle = "#f4dda2"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(startingText, Math.round(at.x), y + 17);
    c.restore();
  };
  const extra = (c, project) => {
    if(renderer.kind==="canvas2d"){
      const ice=renderOpts.iceAt(camera.position);
      if(ice){
        c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=ice.strength*.72;
        c.fillStyle=ice.light<.45?"#172e46":ice.light<.78?"#29536c":"#518da1";c.fillRect(0,0,c.canvas.width,c.canvas.height);c.restore();
      }
    }
    remotes.drawNames(c, project); if (seatedUi) seatedUi.draw(c, project); drawStarting(c, project); drawNotes(c, project); drawHeld(c, project); drawCaught(c, project); if (bolt >= 0 && !calm) drawStreaks(c, project); };
  const onKey = e => {
    if(slots?.open)return true;
    if(basement?.quantum.open){
      if(e.key==="Escape")basement.quantum.close();
      return true;
    }
    if(galleryLifts?.open || journey?.open || journey?.moving)return true;
    if(e.key!==" " && BL.controls.matches(e,"act") && (liftRide?.passenger || cabinFloor()!==null)){
      if(!e.repeat)liftAction();
      e.preventDefault();return true;
    }
    if(liftTestChips!==null && soloLift() && e.shiftKey && e.code==="KeyB" && !e.ctrlKey && !e.metaKey && !e.altKey){
      if(!e.repeat){
        liftTestChips=liftTestChips?0:100000;liftRequestAt=0;showChipTotal();
        hud.toast("Lift test · "+liftTestChips.toLocaleString("en-US")+" chips");
      }
      e.preventDefault();return true;
    }
    if (blackjack?.active) return blackjack.key(e);
    if (blackjack?.nearby >= 0 && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && ["y","v"].includes(e.key.toLowerCase())) {
      e.preventDefault(); return blackjack.approach(e.key.toLowerCase() === "y");
    }
    if (offeredChair >= 0 && e.key.toLowerCase() === "y" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); action("sit-chair"); return true; }
    if (offeredTable >= 0 && e.key.toLowerCase() === "v" && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); watch(offeredTable); return true; }
    // Seated: Escape asks to stand (an open emote menu first), in 3D the arrows look round, and the HUD takes its keys.
    if (seatedUi && seatedUi.shown && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (BL.controls.matches(e, "escape")) { if (!seatedUi.closeEmotes()) panel.requestWalk(); return true; }
      const look = !in3d() ? 0 : e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? 2 : e.key === "ArrowUp" ? 3 : e.key === "ArrowDown" ? 4 : e.key === "Home" ? 5 : 0;
      if (look) { e.preventDefault(); if (look === 5) { seatYaw = 0; seatPitch = seatView === "first" ? -0.32 : 0; } else if (look < 3) seatYaw = clamp(seatYaw + (look === 1 ? -0.12 : 0.12), -2.4, 2.4); else seatPitch = clamp(seatPitch + (look === 3 ? 0.08 : -0.08), -0.95, 0.52); return true; }
      if (seatedUi.key(e)) { e.preventDefault(); return true; }
    }
    if(liftRide || tubeRise>0 || bolt>=0 || htlcHud.shown)return true; if(salons?.heirlooms?.modal)return true; if(photo.active){if(e.key==="Escape")photo.close();return true;} if (telescope.active) { if (e.key === "Escape") telescope.close(); return true; } if (shootout?.active) return true; if (BL.controls.matches(e,"jetpack") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && toggleTerracePack()) {e.preventDefault();return true;} if (BL.controls.matches(e, "view") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && modeAction("mode-toggle")) { e.preventDefault(); return true; } if (BL.controls.matches(e, "escape")) { if (panel.closeEmoteMenu()) return true; if (carry.phase >= LIFT) { if (carry.npc) putDown(); return true; } if (carry.phase === WALK) { dropRequest(); return true; } if (panel.focused) panel.requestWalk(); else if (seatTable >= 0 && !pendingStand) action("stand"); else if (!pilot.escape()) { e.preventDefault(); askLeave(); } return true; } if (BL.controls.matches(e, "resetView") && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) return pilot.resetCamera(); return !leaving && !seated && !panel.focused && BL.crew.signatureKeyDown(e, people); };
  const leave = () => {
    slotGuests?.dispose();slotGuests=null;
    slots?.dispose();slots=null;
    galleryLifts?.dispose();galleryLifts=null;
    journey?.dispose();journey=null;
    stopSeatUpdates?.(); stopSeatUpdates = null; seatsChanged = false; playerTraits.clear();
    ghostTwins = new WeakMap(); heldText.length = heldLeft.length = 0;
    stopTableObserver(); blackjack.dispose(); blackjack = null;
    for (const t of room.blackjack) t.agent.dispose();
    visit++; pendingLive?.dispose(); pendingLive = null;
    abortCarry(); panel.nowPlaying(null);
    document.getElementById("chips-hud").hidden = true; chipRest = -1; chipShown = "";
    session.selected = selected; session.pendingStand = pendingStand;
    // A held seat goes with its Ooga out of the den: its card shows wherever they go (held-seat.js).
    if (holding() && session.live.releaseAt > 0) BL.heldSeat.hold({ table: seatTable, venue: session.live.venue, until: Date.now() + (session.live.releaseAt - session.live.now()) * 1000,
      full: heldFull, place: document.querySelector('[data-poker="held-title"]').textContent });
    sitBackWanted = false;
    if (session.live) session.live.dispose();
    BL.net.setPokerVoice(null); BL.voice.overhearTable(false);
    world.pilot = pilot.player ? pilot.player.traits.name : null;
    unsubscribeAccount?.(); unsubscribeAccount = null; unsubscribeReactions(); unsubscribeReactions = null; BL.net.setBody(null);
    for (const t of gameTables) { if (!t.highRoller) t.agent.dispose(); t.deal.dispose(); }
    suiteAt=-1; suitePlace=null;
    chips.dispose(); chips = sortPosed = null;
    shuffle = shuffleBy = null; shuffleMine = shuffleOn = false; roomCanvas.removeEventListener("pointerdown", onShufflePress); roomCanvas.removeEventListener("pointerdown", onChairDown); roomCanvas.removeEventListener("pointerup", onChairUp);
    roomCanvas.removeEventListener("pointercancel", cancelChairTap); cancelChairTap();
    room.games.dispose(); for (const cashier of room.cashiers) cashier.dispose();
    cashAsked = 0; pendingCashier = null; settleAsked = 0; settleFailed = false; gameCtx.crowd = gameCtx.cue = null; gameCtx = null;
    market.dispose();market=null;weather=null;
    unlistenBlock(); unlistenBlock = null; procession = blockLight = evening = floorEvents = compactFloor = coarsePointer = null;
    motionPreference.removeEventListener("change",motionChanged);
    htlcHud.dispose(); htlcHud = null; factoryReady.reset(); factoryReady = null; bolt = -1; departing = null; exitHeld = false;
    jazzBand.dispose(); jazzBand = null;
    finishBridgePose();salons.dispose();
    biasWalker(true);
    fogBank.dispose(); fogBank = crossingBridge = null; bankTier = ""; chapelForced = null; chapelShown = false; delete renderOpts.fogVeil; delete renderOpts.pictureFog;
    // The hall's own haze back (none on Canvas 2D), as the next visit's enter starts from it.
    Themes.light(renderOpts, renderer.kind);
    if(room.floor.gloss?.parent===hallSide)S.removeChild(hallSide,room.floor.gloss);
    hud.closeBoard(); treasury.glacier.dispose(); room.hall.dispose(); room.statues.dispose(); room.floor.dispose(); cosmos.dispose();
    BL.pokerModels.setLite(false); BL.pokerModels.setClimber(null);
    remotes.dispose(); remotes = null; footsteps.dispose(); footsteps = null;
    crowd.dispose(); crowd = null; crowdBodies.length = 0; renderer = null;
    for (const r of seatSmokes) r.dispose(); seatSmokes = null; seatSmoked.fill(null);
    // After the crowd, so no footfall reaches a closed context.
    audio.dispose(); audio = null; cheers = false;
    blockedTime=0;
    rollerWarning.hidden=true;rollerWarning=null;soloGuards=null;lastShaftFeet=0;fallingInShaft=atShaftLanding=false;
    unlistenRollers?.();unlistenRollers=null;rollerState=null;
    endBeam();if(rollerBeam){rollerBeam.dispose();rollerBeam=null;}shardNodes.length=0;guardHeading=NaN;shownImpact=launchFrom.event=-1;
    EAR.ocean=null;EAR.suite=false;
    basement.quantum.dispose();
    suiteVisit.dispose();suiteVisit=null;
    delete renderOpts.iceAt;delete renderOpts.canvasSolids;treasury=null;
    photo.dispose();photo=null;renderOpts.viewGroups=undefined;floorMemory=viewGroups=basement=terraceScope=updateWall=shownWins=shownPoker=null;
    telescope.dispose(); telescope = null; byScope = false;
    shootout?.dispose(); shootout = null; rinkAsked = false;
    roomLeave.removeEventListener("close", roomLeaveClosed); roomLeave.removeEventListener("click", onRoomLeave);
    if (roomLeave.open) roomLeave.close();
    roomLeave = roomFocus = roomCanvas = null;
    chipsBoard.dispose(); den.dispose(); chipsBoard = den = null;
    people.dispose(); fx.dispose(); pilot.dispose();
    for (const n of targets) input.remove(n); targets.length = 0;
    for(const guard of mirror.doorGuards)guard.dispose();
    mirror.phase.dispose(); mirror.body.dispose(); mirror.glass.mirrorRipples = null;
    seatedUi.dispose(); seatedUi = null; panel.dispose(); hud.dispose();
    while (root.children.length) S.removeChild(root, root.children[root.children.length - 1]);
    const count = input.targetCount; input.dispose();
    document.body.removeAttribute("data-poker-seated");
    document.body.removeAttribute("data-poker-table-view");
    renderOpts.streaming=null;
    renderOpts.lights=hallLights;renderOpts.heavyOverdraw=renderOpts.orderedDepth=false;
    renderOpts.tiledLighting=renderOpts.roomDepth=renderOpts.trimPassInstances=false;
    renderOpts.characterProjection=null;
    renderOpts.depthReach=0;
    scene.input = scene.debug = null;
    hallSide = farTables = null; hallHidden = false;
    hud = panel = pilot = fx = people = avatar = room = mirror = input = session = game = world = go = cosmos = snow = null;
    roofPaths = null; carry = flyer = walker = returns = cleared = blockers = reticle = musicPlaque = shownTrack = packGate = packControl = null; quickWait = -1;
    tablePrompt.hidden=true;tablePrompt=tableQuestion=tableSit=tableWatch=null;offeredChair=-1;preAction=null;
    salons = null; gameTables=null; salon = -1; tubeRise = 0; tubeFx = false; loungeChair=null; actPrompt=false; actShown=""; actTitle="";
    snapshots.fill(null);
    owner = lastOwner = lastBody = presenceInput = null;
    emoteBy = emoteEmoji = emoteTime = emoteCount = gestureKind = gestureT = shownChair = shownCount = null; heroChair = -1;
    tells = tellViews = tellFresh = null; tellsOn = true; botUntil.fill(0); botFor.fill(-1); botPot.fill(-1); botPlan.fill(null);
    liftE = null;
    nearTable = lifted = plaqueShine = flatGeo = bentGeo = allInT = betIdle = remotePeek = remotePosed = remoteHead = markers = backGeo = lineTimer = null; peekK = 0; peekPosed = false;
    for (const f of faces) { f.cave = f.tag = f.head = f.template = null; f.key = ""; }
    return { targets: count };
  };
  const liveGeometry = set => { if (rollerBeam) rollerBeam.liveGeometry(set); if (room) { for (const t of gameTables || room.tables) t.agent?.liveGeometry(set); for (const t of room.blackjack) t.agent.liveGeometry(set); room.games.liveGeometry(set); for (const cashier of room.cashiers) cashier.liveGeometry(set); } if (chips) chips.liveGeometry(set); if (avatar) set.add(avatar.headOpen).add(avatar.headClosed); if (remotes) remotes.liveGeometry(set); if (crowd) crowd.liveGeometry(set);
    if (slotGuests) slotGuests.liveGeometry(set);
    shootout?.liveGeometry?.(set);
    if (journey) journey.liveGeometry(set);
    // The night's ship, its puffs and the shooting stars hidden between their runs.
    if (cosmos) cosmos.liveGeometry(set); };
  const stats = () => { let allNodes = 0, visibleNodes = 0; const walk = n => { allNodes++; for (const c of n.children) walk(c); }; walk(root); S.traverseVisible(root, () => visibleNodes++); return { allNodes, visibleNodes, targets: input.targetCount, tweens: S.tweenCount(), ...fx.stats(), ...(remotes ? remotes.stats() : {}), ...(crowd ? crowd.stats() : {}) }; };
  // The menu's Leave (game-menu.js): back to the ₿IFRÖST chamber, as the HUD's own `leave` goes, and only when it would.
  const wayOut = () => null;
  // The menu's own items (game-menu.js `menuItems`) over the 2D table: the header's buttons, which the table view keeps
  // out of sight there (poker-panel.css) so only the bell and the menu stand at the top right. Seated, its Hand history,
  // Options and the 3D and 2D views side by side (`pair`); watching, its tools, Emote (where the status strip has none showing), Back to 3D and Walk the floor.
  const menuItems = () => {
    if (!panel || !panel.focused) return null;
    const el = document.getElementById("poker"), strip = el.querySelector('.poker-status-strip [data-poker="emote"]'), out = [];
    for (const b of el.querySelectorAll(el.hasAttribute("data-seated-hud") ? ".poker-head-seat > button:not(.poker-head-stand)" : ".poker-table-tools > button")) {
      if (b.hidden || b.dataset.poker === "emote" && strip && strip.getClientRects().length) continue;
      out.push({ label: b.dataset.menuLabel || b.getAttribute("aria-label") || b.textContent.trim(), pressed: b.getAttribute("aria-pressed") === "true", pair: b.dataset.menuPair || "", take: () => b.click() });
    }
    return out;
  };
  // Voice zone: the Ember Den, a portal of its own off the Bifrost chamber.
  // Direct lower-floor entry has no ride to populate instance streams,
  // reflected targets and painted textures. Prime this camera once behind
  // the curtain, without advancing the room clock or consuming any input.
  const prepareEntryGeometrySteps = function* (slice) {
    if (renderer.kind !== "webgl2") return;
    // The director excludes this phase from its opening quality estimate.
    renderer.prepareProjection(true);
    if (salon >= 0 || avatar.root.position.y - avatar.baseY >= -2.3) return;
    yield* slotGuests.uploadTransfer(slice, renderer);
    remotes.measurePlate();
    yield* BL.buildTasks.pause(slice);
    BL.pilot.settle(camera);
    renderer.render(root, camera, { ...renderOpts, orderedDepth: true, trimPassInstances: true });
  };
  const scene = BL.deferred.scene("poker", { id: "poker", prepareEntryGeometrySteps, padContext: "poker", voiceZone: "emberden", micKey: true, repeatKey: e => e.key.length === 1 && "-_=+".includes(e.key), ownKey: () => !!blackjack?.active, buildSteps, enter, enterSteps, update, stay, overlay: dt => { photo.afterDraw(); fx.drawOverlay(dt, extra); }, onKey, leave, liveGeometry, stats, renderOpts, wayOut, menuItems,
    get floorName() { return journey?.floorName; },
    floorPlaces() { return journey?.floorPlaces(); },
    floorBase(g) { journey?.floorBase(g); },
    floorGuide(view,project) { journey?.floorGuide(view,project); },
    // Hold a linked suite address while a guest uses its public lock.
    get routeZone() { return suiteVisit?.arrival?.zone; },
    // Never publish a private hand, a pending room admission or a suite with unknown lock state.
    get gameplayPublic() {
      return !!suiteVisit && !leaving && !seated && seatTable < 0 && !blackjack?.active &&
        suiteVisit.gameplayPublic;
    },
    onDonation(donation, counted = null) {
      game.recordDonation(donation, counted && counted.exact);
      world.level = Math.min(BL.pile.MAX_BANANAS, world.level + (counted ? counted.exact : BL.game.bananasFor(donation.sats)));
    }, root: null, camera: null, input: null, debug: null,
    agent: null, agentView: null, agentControls: null, agentHandoff: null, get inMotion() {
      if (!room) return false;
      if (leaving || entranceView || liftRide || galleryLifts?.moving || tubeRise || bridgeTime || seated || watching || blackjack?.active || scripted() ||
          pilot?.controls.axes.x || pilot?.controls.axes.y || avatar?.hop) return true;
      for (let i = 0; i < TABLE_N; i++) {
        const hand = snapshots[i];
        if (hand && !hand.result && hand.phase !== "waiting" && ((i === played && !session.paused) || !localTable(i))) return true;
        if (gameTables[i].deal.animating) return true;
      }
      return false;
    },
    // A live table goes on in a hidden tab for someone playing at it, its dealer, chips, clock and sounds in step with
    // the server's hand.
    get runsHidden() { return !!panel && !!session?.live && !localTable(selected) && session.live.connection !== "failed" && seatTable >= 0 && !pendingStand && session.live.playing !== false; },
    // Time this page never played (a frozen tab, a sleeping computer): the live tables are taken as they stand now,
    // not played back from where they were.
    skipped() {
      blackjack?.skipped();
      if (!panel || !session?.live) return;
      for (let i = 0; i < TABLE_N; i++) if (!localTable(i)) { forgetTable(i); snapshots[i] = null; if (session.show) session.show.hand[i] = -1; }
      refresh();
    } });
  // The room's few tips, where the title card had them: sitting down or opening a table at a chair, and what is played
  // here. Seated in 3D the table's own keys instead.
  scene.controlsHelp = touch => {
    if (seatedUi && seatedUi.shown) return { title: "The Ember Den · Seated at the table", rows: BL.pokerSeated.help(BL.controlsHelp, touch) };
    const H = BL.controlsHelp, help = pilot.controlsHelp(touch,["jetpack"]);
    if (!seated && !blackjack?.active) BL.crew.signatureHelp(help, pilot.player, touch);
    if (pilot.player) help.rows.push(H.row(touch ? [] : ["y"], "Sit down in the chair you face, or claim it while an NPC plays there", touch ? "Action button at a chair" : ""), H.row(touch ? [] : ["v"], "Watch the table you stand at", touch ? "Watch button at a table" : ""));
    help.rows.push(H.row([], "Hold’em: two private cards each and five community cards"),
      H.row([], "Free banana chips: no money, purchases or rake"),
      H.row([], "Practice against computer opponents, or play live when the poker service is connected"));
    help.title = "The Ember Den · " + help.title; return help;
  };
  // The suite doors on B1 share two footprints. Mark each door, not the table behind it.
  const upperLevel = { name: "Upper Poker Gallery" }, lowerLevel = { name: "Aquarium Lounge" };
  const liftLandmark = () => {
    const lift = BL.pokerGalleryLifts;
    return { name: "lifts", label: "Casino lifts", icon: "up", group: "Explore", marker: true,
      x: (lift.centre(0) + lift.centre(1)) / 2, z: lift.rear, about: "Ride between the casino, the upper gallery and the aquarium lounge." };
  };
  scene.navigationLevel = () => {
    if (!avatar || salon >= 0 || journey?.floorName) return null;
    const p = avatar.root.position, y = p.y - avatar.baseY, lift = BL.pokerGalleryLifts;
    if (y >= -2.3) return null;
    // A flyer over the atrium or a shaft has only the lounge beneath them.
    const floor = lift.inWell(p.x, p.z) ? lift.lower : lift.inBank(p.x, p.z) || lift.onLanding(p.x, p.z)
      ? lift.deckAt(y) : BL.pokerBasement.floorAt(p.x, p.z, y);
    return floor === lift.lower ? lowerLevel : floor === lift.upper ? upperLevel : null;
  };
  scene.navigationFloor = level => {
    const points = [liftLandmark()];
    const add = (name, label, x, z, icon, about) => points.push({ name, label, x, z, icon, about, group: "Explore", marker: true });
    if (level === upperLevel) {
      for (const suite of BL.pokerBasement.suites) add(suite.place, suite.name, suite.px, suite.pz, "gaming", suite.label);
    } else {
      add("lounge", "Aquarium Lounge", -6, 0, "mempool", "The open lounge beneath the balcony.");
    }
    add("whales", "Whale Gallery", -6, 35, "lookout", "The windows at the front of the gallery.");
    return points;
  };
  // Survey the playable shore, not the surrounding water. The crossing's local z runs along world x.
  let chart = null;
  scene.navigationMap = () => {
    if (chart) return chart;
    const C = BL.pokerCrossing, T = BL.pokerTerrace, G = BL.pokerGlazing.TERRACE, P = BL.pokerModels;
    // The vault and High Rollers share the same curved footprint, including the stage past the rear wall.
    const vault = BL.pokerTreasuryLayout.outline.extents, lift = BL.pokerGalleryLifts;
    const side = Math.max(G.endOut, C.ISLE.a);
    chart = {
      title: "Ember Den", floor: true,
      bounds: { minX: Math.min(C.ISLAND.z0, vault.x0, lift.shells[0].x0), maxX: Math.max(T.outer(0), vault.x1, lift.far),
        minZ: Math.min(-side, vault.z0, lift.back), maxZ: side },
      surfaceAt: (x, z) => (x >= C.HEAD_Z && x <= G.out && Math.abs(z) <= G.endOut ||
        T.contains(x, z) || lift.onLanding(x, z) || lift.inBank(x, z) || underVault(x, z) ||
        BL.pokerSalons.onBridge(x, z) || C.worldZone(x, z) !== C.ZONE.HALL) ? 0 : NaN,
      isPath: (x, z) => x < C.HEAD_Z && (x >= C.LAND_Z || C.worldZone(x, z) === C.ZONE.CHAPEL),
      points: [
        { name: "gaming", x: 0, z: 0, marker: true, about: "Walk up to a poker table to watch or take a seat." },
        { name: "blackjack", x: P.BLACKJACK[0].x, z: 0, marker: true, about: "Blackjack along the west side of the hall." },
        liftLandmark(),
        { name: "terrace", x: T.station.x, z: T.station.z, marker: true, about: "The open terrace on the east side of the hall." },
        { name: "mirror", x: 0, z: P.EXIT_Z, marker: true, about: "Walk through the mirror to return to ₿IFRÖST." },
        { name: "lookout", x: C.LOOKOUT.z, z: -C.X, marker: true, about: "Halfway across the bridge to the chapel." },
        { name: "chapel", x: C.CHAPEL_Z, z: -C.X, marker: true, about: "Cross the bridge west of the casino." }
      ]
    };
    return chart;
  };
  scene.controlsHelpHold = on => { pilot.controls.reset(); pilot.setMenuOpen(on, false); };
})();
