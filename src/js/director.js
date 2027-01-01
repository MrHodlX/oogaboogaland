(async () => {
  "use strict";
  const { scene, models, donations, glRenderer, game: gameMod, pile: pileMod, router: routerMod, scenes, gamepad } = window.BL;
  // The optional build-time Oogatron snapshot loads before the director.
  // Activity uses each contributor's timestamp, never the snapshot build time.
  if (window.BL.jumbotronData) window.BL.contributors.applySnapshot(window.BL.jumbotronData);
  const { clearTweens, tweenCount } = scene;
  const params = new URLSearchParams(location.search);
  const DEBUG = params.has("debug");
  // A game still being built sets `wip: true` on its scene and stays unregistered, so nothing can enter it
  // and its cave seals, unless the page opts in: ?wip=<scene id> opens that game and lands in it, wip=1 opens
  // every one. No debug needed, so anyone can play a shared link. Its saves are left alone for the day it opens. A scene
  // that is part of another (`wipOf`) opens with it.
  const WIP = params.get("wip");
  // Rally stays closed to visitors; its retained suite explicitly opts into the maintenance scene.
  const RALLY_TEST = DEBUG && WIP === "race";
  for (const id of Object.keys(scenes)) if (scenes[id].wip && WIP !== "1" && WIP !== id && WIP !== scenes[id].wipOf) delete scenes[id];
  for (const slot of window.BL.caves.slots) if (slot.scene && !scenes[slot.scene]) Object.assign(slot, { scene: null, status: "dark" });
  const requestedBananas = Number(params.get("bananas"));
  const START_BANANAS = DEBUG && params.has("bananas") && Number.isFinite(requestedBananas) && requestedBananas >= 0
    ? Math.min(pileMod.MAX_BANANAS, Math.floor(requestedBananas))
    : 1000;
  const FADE = 0.25;
  const COARSE = window.matchMedia("(pointer: coarse)").matches;
  // Choose before renderer creation so a memory-limited device never allocates high-tier targets.
  // The signal is approximate and optional; absent or invalid values leave the auto-tier in charge.
  const DEVICE_MEMORY = navigator.deviceMemory;
  const MEMORY_LIMITED = Number.isFinite(DEVICE_MEMORY) && DEVICE_MEMORY > 0 && DEVICE_MEMORY <= 8;
  // A Retina screen (two or more pixels a point) starts at medium too, since high draws it at 1.5 times; `?quality=`
  // names the starting tier outright, and the auto-tier can still only step down from it.
  const ASKED_QUALITY = ["high", "medium", "low"].includes(params.get("quality")) ? params.get("quality") : null;
  const INITIAL_QUALITY = ASKED_QUALITY || (COARSE || MEMORY_LIMITED || (window.devicePixelRatio || 1) >= 2 ? "medium" : "high");
  const $ = (id) => document.getElementById(id);
  // One opt-in override makes both policies measurable. Memory reports are approximate and browser/version-dependent:
  // at least 8 GiB keeps the built island; exactly 8 still starts the renderer at medium (`MEMORY_LIMITED`, which
  // guards frame cost). A usable report below 8 releases it. Without one, a coarse pointer releases the island and
  // a fine pointer keeps it.
  const HUB_CACHE = params.get("hubcache") || "auto";
  const MEMORY_REPORTED = Number.isFinite(DEVICE_MEMORY) && DEVICE_MEMORY > 0;
  const KEEP_HUB = HUB_CACHE === "keep" || HUB_CACHE !== "release" && (MEMORY_REPORTED ? DEVICE_MEMORY >= 8 : !COARSE);
  // Every device reads the island a build of this version saved, at boot and when a released hub comes back, and saves
  // the one it had to build. Only where the hub is kept does a Worker build it beside a cold boot: the Worker and the
  // page both hold an island meanwhile. `?terrainworker=1` forces the Worker, `=0` stops both.
  const TERRAIN_CACHE = params.get("terrainworker") !== "0";
  const TERRAIN_WORKER = params.get("terrainworker") === "1" || TERRAIN_CACHE && KEEP_HUB;
  const mark = (name) => performance.mark(`ooga:${name}`);
  mark("boot");
  let sceneCanvas = $("scene");
  const overlayCanvas = $("overlay");
  const overlayCtx = overlayCanvas.getContext("2d");
  // The overlay's CSS size, read on resize rather than in drawFade: a read there follows the HUD
  // writes of the scenes' overlays and forces a synchronous layout every faded frame (as in fx.js).
  let [overlayCssW, overlayCssH] = window.BL.fx.overlayBox(overlayCanvas);
  window.BL.fx.fitOverlay(overlayCanvas, overlayCssW, overlayCssH);
  const overlayObserver = new ResizeObserver(() => { [overlayCssW, overlayCssH] = window.BL.fx.overlayBox(overlayCanvas); });
  overlayObserver.observe(overlayCanvas);
  const curtain = $("curtain");
  const worldBlock = $("world-block"), worldBlockHeight = $("world-block-height");
  const worldClock = $("world-clock"), soundButton = $("environment-sound");
  const sound = window.BL.sound;
  const showSound = () => {
    const voice = window.BL.voice.stats, label = sound.muted ? "Sound levels (game sounds muted)" : "Sound levels";
    soundButton.setAttribute("aria-label", label);
    soundButton.title = voice.enabled || voice.joining || voice.returning ? label : `${label} · M mutes game sounds`;
    soundButton.dataset.muted = String(sound.muted);
  };
  BL.destinationMap = BL.destinationMap.create({ current: () => active, ready: () => !!active && !transition });
  const minimap = BL.minimap.create({ current: () => active, ready: () => !!active && !transition });
  BL.bedroomAccess.bind(() => !transition && active === scenes.hub ? active : null, minimap);
  // Map opens the full minimap wherever it can draw, and its own dialog elsewhere.
  BL.destinationMap.useMerged({ open: () => minimap.open(), close: chosen => minimap.close(chosen) });
  let helpHeld = false;
  // Both panels pause the scene. A pad keeps working inside them: its Menus context reaches no scene while they show.
  const controlsHelp = BL.controlsHelp.create({ current: () => active, ready: () => !!active && !transition,
    hold: on => { helpHeld = on; rightShift = false; } });
  const padSettings = BL.padSettings.install(BL.padSettings.create({ current: () => active, ready: () => !!active && !transition,
    hold: on => { helpHeld = on; rightShift = false; BL.controls.resetAll(); } }));
  // The controller's own news: named the first time it is used, offered setup when the browser can't read it, and in
  // a game, losing it pauses the game. View and Menu together open its screen.
  let padNamed = "";
  const offPad = gamepad.subscribe((what) => {
    const hud = window.BL.hud, st = gamepad.state;
    if (what === "settings") padSettings.open();
    else if (what === "device" && st.connected && st.id !== padNamed) {
      padNamed = st.id;
      hud.toast(`${gamepad.nameOf(st.id)} ready · ${gamepad.glyph("view")} + ${gamepad.glyph("menu")} for controller settings`);
    } else if (what === "unknown") {
      hud.toast(`${gamepad.nameOf(st.unknown)} needs a one-time setup`);
      padSettings.open({ setup: true });
    } else if (what === "disconnected") {
      const pause = gamepad.CONTEXTS[gamepad.context]?.pauseKey;
      if (pause && active && !active.paused && !transition) gamepad.tap(pause); // the key toggles
      hud.toast("Controller disconnected");
    }
  });
  const offSound = sound.subscribe(showSound);
  // The button's press opens each sound's level (sound-panel.js); M mutes.
  const soundPanel = window.BL.soundPanel.create({ button: soundButton });
  // Every notification in one place, the banner's bell (notification-bell.js).
  const notificationBell = window.BL.notificationBell.create({ button: document.getElementById("notification-bell") });
  const gameMenu = window.BL.gameMenu.create();
  showSound();
  // Reserve M before scene capture listeners and transition holds; editable fields keep it for typing. In a hosted chat
  // (chat-call.js) the island's voice is stopped and the chat's own controller holds the microphone, so M is a speaker's
  // there, as the chat footer's Unmute is.
  const onVoiceMuteKey = (e) => {
    const voice = window.BL.voice, call = window.BL.chatCall;
    const chatMic = !!(call && call.room && call.state.voice.role === "speaker");
    if (e.key.toLowerCase() !== "m" || e.metaKey || e.ctrlKey || e.altKey || !chatMic && !voice.stats.enabled && !voice.stats.joining && !voice.stats.returning) return;
    if (e.target && (e.target.isContentEditable || e.target.closest && e.target.closest("input, textarea, select"))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (chatMic) call.media.mute();
    // Back from an earlier session the microphone is still closed, so M opens it as Unmute does.
    else if (voice.stats.returning) voice.toggle();
    else voice.setMuted(!voice.stats.muted);
  };
  window.addEventListener("keydown", onVoiceMuteKey, true);
  let cachingHub = false;
  let renderer = null;
  if (!params.has("canvas2d")) {
    try {
      renderer = glRenderer.createRenderer(sceneCanvas, { quality: INITIAL_QUALITY, cacheUploads: () => cachingHub });
      window.BL.pictureRest.gpu = true;
    } catch (err) {
      console.warn("WebGL2 renderer failed, using Canvas 2D fallback", err);
      // A canvas that has held a WebGL context can never return a 2D one: replace the element.
      const fresh = sceneCanvas.cloneNode(false);
      sceneCanvas.replaceWith(fresh);
      sceneCanvas = fresh;
    }
  }
  if (!renderer) {
    try {
      const ready = window.BL.deferred.load("canvas");
      if (ready) await ready;
      renderer = window.BL.canvasRenderer.createRenderer(sceneCanvas);
    } catch {
      overlayObserver.disconnect();
      curtain.querySelector(".curtain-spinner").remove();
      const retry = document.createElement("button"), saying = $("curtain-saying");
      retry.type = "button"; retry.className = "link"; retry.textContent = "Try again";
      retry.addEventListener("click", () => location.reload(), { once: true });
      saying.textContent = "The island could not open. "; saying.appendChild(retry);
      curtain.removeAttribute("aria-hidden");
      curtain.dataset.failed = "true";
      retry.focus();
      return;
    }
  }
  mark("renderer");
  const game = gameMod.create();
  window.BL.donationPopup = window.BL.donationPopup.create(game, (donation) => {
    if (donations.real) return;
    deliverDonation(donation);
    window.BL.hud.setDonationStats(game.state);
  }, {
    login: () => window.BL.net.state.me?.login,
    bananasFor: gameMod.bananasFor,
    price: () => window.BL.chain.snapshot.priceUsd,
    // The page's own /donate address: a path where the router serves paths, a hash from disk or a named file.
    link: () => routerMod.served ? `${location.origin}/donate` : `${location.href.split("#")[0]}#/donate`
  });
  window.BL.hud.setDonationStats(game.state);
  // world survives scene swaps: banana level, equipment ownership, and the Ooga handed from hub to scene.
  const world = { level: START_BANANAS, pilot: null };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const pulse = BL.worldPulse.create($("block-occasion"), reduced);
  const arrival = BL.islandArrival.create(world, params, DEBUG, reduced);
  const rehearsal = DEBUG ? Number(params.get("rehearsal")) : 0;
  const debugMagazines = DEBUG ? (params.get("mag") === "2" ? 2 : params.get("mag") === "1" ? 1 : 0) : 0;
  world.magazine = { owned: debugMagazines > 0, count: debugMagazines, ammo: debugMagazines ? 30 : 0, carrier: null };

  let active = null, activeMeshRigs = false, visitController = null;
  // The first scene is the only arrival that can wait without an active donation receiver. Keep a bounded queue and
  // let the scene record each tip when it arrives, so a boot tip is both shown and counted exactly once.
  let bootPending = true;
  const bootDonations = [];
  const deliverDonation = (donation, bananas = null) => {
    if (active) active.onDonation(donation, bananas);
    else if (bootPending && bootDonations.length < 16) bootDonations.push({ donation, bananas });
    else game.recordDonation(donation, bananas && bananas.exact);
  };
  const finishBootDonations = () => {
    bootPending = false;
    while (bootDonations.length) { const pending = bootDonations.shift(); active.onDonation(pending.donation, pending.bananas); }
  };
  const failBootDonations = () => {
    bootPending = false;
    while (bootDonations.length) { const pending = bootDonations.shift(); game.recordDonation(pending.donation, pending.bananas && pending.bananas.exact); }
  };
  // Keep fractional time on one numeric record. Plain captured variables box each write in V8.
  const time = { elapsed: 0, scene: 0 };
  let transition = null;
  let fade = 0;
  const positionDebug = $("position-debug"), POSITION_DEBUG = DEBUG && params.get("pos") !== "0";
  let positionDebugNext = 0, positionDebugState = "";
  const positionText = p => `${p.x.toFixed(5)},${p.y.toFixed(5)},${p.z.toFixed(5)}`;
  const updatePositionDebug = force => {
    if (!POSITION_DEBUG || !active || active.id === "hub" || !active.camera) return;
    const debug = active.debug, actor = debug?.pilot?.player || debug?.crew?.player;
    const actorPosition = actor?.root?.position;
    const room = debug?.dsb?.interiors?.active?.room?.id;
    const camera = active.camera;
    const state = `${active.id}${room ? ` · ${room}` : ""}${actor?.traits?.name ? ` · ${actor.traits.name}` : ""}`
      + (actorPosition ? `\npos=${positionText(actorPosition)}` : "")
      + `\ncamera=${positionText(camera.position)}\nlook=${positionText(camera.target)}`;
    if (!force && state === positionDebugState) return;
    positionDebugState = state;
    positionDebug.dataset.copied = "false";
    positionDebug.textContent = `${state}\nclick to copy debug snapshot`;
  };
  const copyPositionDebug = () => {
    updatePositionDebug(true);
    const url = new URL(location.href);
    url.searchParams.set("debug", "1");
    const value = `${positionDebugState}\nurl=${url.href}`;
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(value).catch(() => {});
    else {
      const field = document.createElement("textarea");
      field.value = value;
      document.body.appendChild(field);
      field.select();
      document.execCommand("copy");
      field.remove();
    }
    positionDebug.dataset.copied = "true";
    positionDebug.blur();
  };
  const clockTime = DEBUG ? window.BL.daylight.parseTime(params.get("time")) : NaN;
  const clockDaylen = DEBUG ? Number(params.get("daylen")) : NaN;
  const clockStartDate = new Date();
  const clockZoneFormat = new Intl.DateTimeFormat("en-US", { timeZoneName: "short" });
  const requestedClockHour = DEBUG && params.has("hour") ? Number(params.get("hour")) : NaN;
  const clockBaseHour = Number.isFinite(requestedClockHour) ? requestedClockHour : clockStartDate.getHours() + clockStartDate.getMinutes() / 60 + clockStartDate.getSeconds() / 3600;
  let clockNextUpdate = 0, clockMinute = -1;
  const CLOCK_DATE = new Date();
  const updateWorldClock = (now) => {
    if (now < clockNextUpdate) return;
    clockNextUpdate = now + 100;
    let hours, minutes;
    if (Number.isFinite(clockTime)) {
      const total = Math.round(clockTime * 60);
      hours = Math.floor(total / 60);
      minutes = total % 60;
    } else if (clockDaylen > 0) {
      const sceneDaylight = active && active.debug && active.debug.daylight;
      const relative = sceneDaylight && Number.isFinite(sceneDaylight.hour) ? sceneDaylight.hour : clockBaseHour + time.elapsed * 24 / clockDaylen;
      const total = Math.floor(((relative % 24 + 24) % 24) * 60) % 1440;
      hours = Math.floor(total / 60);
      minutes = total % 60;
    } else {
      CLOCK_DATE.setTime(Date.now());
      hours = CLOCK_DATE.getHours();
      minutes = CLOCK_DATE.getMinutes();
    }
    const minute = hours * 60 + minutes;
    if (minute === clockMinute) return;
    clockMinute = minute;
    const twelve = hours % 12 || 12;
    const zone = (clockZoneFormat.formatToParts(CLOCK_DATE).find(part => part.type === "timeZoneName")?.value || "UTC").toUpperCase().replaceAll("−", "-");
    const text = `${twelve}:${Math.floor(minutes / 10)}${minutes % 10} ${hours < 12 ? "AM" : "PM"} ${zone}`;
    worldClock.textContent = text;
    worldClock.dateTime = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
    worldClock.setAttribute("aria-label", `${Number.isFinite(clockTime) || clockDaylen > 0 ? "Ooga Booga time" : "Local time"} ${text}`);
  };
  // A scene may `prepare(place, ctx)` before it is built (the Timechain Sphere's rooms: their code, deferred on a
  // hosted page, and whose visit it is). It answers null to go ahead, `{ scene, place }` to arrive there instead, or a
  // promise of either; the screen holds dark until it settles, and a rejection fades back in where the visitor was. The
  // scene there is told (`stay`) once the fade is done and a new transition can start, so it can put back what it set
  // up to leave; until then its departure still holds, and a press during the fade is refused rather than lost.
  const settle = (t, answer) => {
    if (answer && typeof answer.then === "function") {
      t.ready = false;
      answer.then((redirect) => {
        if (destroyed) { models.release(t.next.id, []); return; }
        t.redirect = redirect || null; t.ready = true;
      }, (error) => {
        if (destroyed) { models.release(t.next.id, []); return; }
        t.failed = error || new Error("Not ready"); t.ready = true;
      });
    } else t.redirect = answer || null;
  };
  let cabinetView = null;
  const deepCrossingStatus = $("deep-crossing-status"), deepCrossingText = $("deep-crossing-text");
  // A released Deep return or a parked island blocks travel. Safari must not
  // wait for idle time between slices. Keep this scheduler local to crossings; the
  // regular builder is also a source for the offline DSB route bake.
  const runCrossingBuild = async (steps, scope, signal, foreground) => {
    const tasks = BL.buildTasks;
    if (!foreground || typeof globalThis.scheduler?.postTask === "function") return tasks.run(steps, scope, signal, scenes[scope]?.collectsLoad);
    const { port1, port2 } = new MessageChannel();
    const advance = () => models.withScope(scope, () => steps.next());
    try {
      for (;;) {
        if (signal.aborted) throw signal.reason || new DOMException("Build cancelled", "AbortError");
        const step = tasks.measure(advance);
        if (step.done) return step.value;
        await new Promise(resolve => {
          port1.onmessage = resolve;
          port2.postMessage(0);
        });
      }
    } finally {
      port1.close(); port2.close();
      tasks.measure(() => models.withScope(scope, () => steps.return()));
    }
  };
  const showDeepCrossing = (text, preparing = false) => {
    deepCrossingStatus.toggleAttribute("data-preparing", preparing);
    deepCrossingStatus.hidden = !text;
    deepCrossingText.textContent = text;
  };
  // A room change that holds black for longer than this names where it is going: a phone can take seconds to build a
  // large room, and a plain black screen reads as a crash. A scene the routes do not name says only that it is loading.
  // So does a screen whose graphics the browser has taken away, as a phone may while the page is in the background.
  const CROSSING_QUIET_MS = 500;
  const crossingStatus = $("crossing-status"), crossingName = $("crossing-name");
  let blackSince = 0;
  // A fresh page has graphics again. Lost for good twice within LOST_AGAIN_MS, or with nowhere to note the first, the
  // Canvas 2D fallback takes over.
  const LOST_KEY = "oogaboogaland.graphics-lost", LOST_AGAIN_MS = 600000;
  let reopening = false;
  const firstLoss = () => {
    try {
      const last = Number(sessionStorage.getItem(LOST_KEY)), now = Date.now();
      sessionStorage.setItem(LOST_KEY, String(now));
      return now - last > LOST_AGAIN_MS;
    } catch { return false; }
  };
  const showCrossing = () => {
    const t = transition, black = renderer.lost || t && !t.failed && !t.lost && !cabinetView.held && deepCrossingStatus.hidden
      && (t.instant ? !t.ready || t.entering : fade === 1);
    if (crossingStatus.hasAttribute("data-lost") !== renderer.lost) {
      crossingStatus.toggleAttribute("data-lost", renderer.lost);
      crossingStatus.hidden = true;
    }
    if (!black) {
      blackSince = 0;
      if (!crossingStatus.hidden) crossingStatus.hidden = true;
      return;
    }
    blackSince ||= performance.now();
    if (!crossingStatus.hidden || performance.now() - blackSince < CROSSING_QUIET_MS) return;
    if (renderer.lost) {
      crossingName.textContent = "Restoring the view";
      crossingName.hidden = crossingStatus.hidden = false;
      return;
    }
    const { next, place } = landing(t), { list, name } = window.BL.routes, of = list.filter((r) => r.path && r.scene === next.id);
    const route = of.find((r) => (r.place ?? null) === place) || of.find((r) => !r.place);
    crossingName.textContent = route ? route.title : next === scenes.hub ? name : "";
    crossingName.hidden = !crossingName.textContent;
    crossingStatus.hidden = false;
  };
  const go = (id, place = null, instant = false) => {
    if (cabinetView?.route(id, place)) return true;
    // Public game links take the same cabinet entrance; debug scene fixtures remain isolated.
    if (!DEBUG && !cabinetView?.active && BL.arcadeCabinets.get(id)) { place = `cabinet:${id}`; id = "arcade"; }
    if (id === "race" && !RALLY_TEST) { id = "arcade"; place = "rally-out-of-order"; }
    const next = scenes[id];
    if (!next) throw new Error(`Unknown scene "${id}"`);
    if (transition) return false;
    // Leaving a scene leaves the public outdoor scope at once, before the fade, and stays out of it until the transition
    // settles, whatever the old scene's last frames report (outdoor-scope.js `hold`); the next scene reports after.
    window.BL.gameplayCapture.crossing();
    window.BL.outdoorScope.hold(true);
    controlsHelp.close();
    const deepReturn = active?.id === "deep" && id === "hub" && place === "timechain";
    const gentleDive = active?.id === "hub" && id === "deep" && place === "dive" && reduced.matches;
    transition = { next, place, out: true, t: 0, instant, ready: true, redirect: null, failed: null, controller: new AbortController(),
      deepReturn, deepArrival: gentleDive ? "Splash · you’re in the Deep" : deepReturn && reduced.matches ? "Pop · back on the Sphere bridge" : "" };
    if (deepReturn) showDeepCrossing(KEEP_HUB ? "Bubble rising · returning to the Sphere bridge…" : "Preparing the bridge…");
    if (gentleDive) showDeepCrossing("Splash · diving into the Deep…");
    if (next.prepare) {
      try { settle(transition, models.withScope(next.id, () => next.prepare(place, { ...ctx, signal: transition.controller.signal }, next.id))); }
      catch (error) { transition.failed = error; }
    }
    // A direct return usually needs no deferred load. Restore the private
    // island meshes while the previous scene is still fading out.
    if (next === scenes.hub && parked.size && transition.ready && !transition.failed && !transition.redirect) {
      const steps = walkRestore || restoreHub();
      walkRestore = null;
      settle(transition, runCrossingBuild(steps, next.id, transition.controller.signal, true));
    }
    stopWalkRestore();
    return true;
  };
  const router = routerMod.create(scenes, window.BL.routes, go);
  // Any chunk found gone, a prefetch's or a picture's included, means every later one is too.
  window.BL.deferred.onStale(() => window.BL.hud.offerUpdate());
  // A newer version may be live once the tab is shown again, the network is back or the room's socket returns (every
  // deploy drops it): the page asks then (deferred.js `check`), never on a timer.
  const checkVersion = () => { if (!document.hidden) window.BL.deferred.check(); };
  window.BL.donationPopup.onClose(() => router.dismissPlace("hub", "donate"));
  const agentPlay = BL.agent.createPlay();
  const ctx = { renderer, pulse, canvas: sceneCanvas, overlay: overlayCanvas, game, world, go, agentPlay, hubPolicy: KEEP_HUB ? "keep" : "release", from: null, place: null, signal: null };
  cabinetView = window.BL.arcadeView.create({ canvas: sceneCanvas, renderer, go });
  ctx.cabinet = cabinetView;
  // A held poker seat's card in every place but the Ember Den, which hands it over and takes it back (held-seat.js).
  window.BL.heldSeat = window.BL.heldSeat.create({ go });
  const sceneSections = [...document.querySelectorAll("[data-scene]")];
  // Menu follows the visitor's zone in a place marked data-zone-line. Games keep their own names.
  let zoneLine = null, zoneLineFor = "";
  const showZoneLine = () => {
    const zone = window.BL.net.state.zone;
    if (!zoneLine || zone === zoneLineFor) return;
    zoneLineFor = zone;
    zoneLine.textContent = window.BL.zoneMap.line(zone);
  };
  // The address follows the zone the visitor stands in (router.js `follow`), never during a trip, when the history entry
  // may already be the next scene's. The scene hears its new place (`routed`), so what it remembers of where the visitor
  // stands (visit-spot.js) is kept under the address a reload will open.
  const followZone = () => {
    const entry = router.follow(active.id, active.routeZone || window.BL.net.state.zone);
    if (entry && active.routed) active.routed(entry.place);
  };
  // The title cards of the games that have no phase of their own for one: shown on every arrival,
  // closed by their button, Enter, Space or Escape, and nothing else reaches the scene while one shows.
  const intros = [...document.querySelectorAll("[data-intro]")];
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  if (coarse) for (const n of document.querySelectorAll("[data-intro] [data-coarse]")) n.textContent = n.dataset.coarse;
  // Only the current scene's title card can reopen. Check its live state without polling every cabinet.
  let sceneIntro = null;
  const openIntro = () => sceneIntro && !sceneIntro.hidden ? sceneIntro : null;
  const showMic = () => {
    const BL = window.BL, voice = BL.voice.stats, { me, room } = BL.net.state, can = BL.voice.support();
    // Whom voice can take: a live player, outside a hosted chat (which has a microphone of its own).
    const live = !!me && room === "live" && !BL.chatCall?.room && can.secure && can.webrtc && can.mic;
    BL.hud.showMic(voice, voice.enabled || voice.joining || voice.returning, live);
    BL.hud.showMicButton(voice, live);
    showSound();
  };
  // An arrival in three parts: `arriving` before the scene's own enter, the enter, then `arrived`. A scene with
  // `enterSteps` may run its enter in slices between them (see `swap`).
  const arcadeScenes = new Set([...window.BL.arcadeCabinets.entries.map(c => c.id), "race", "raid", "skee", "hoops", "shy", "claw", "hockey", "billiards", "darts", "pinball", "ride"]);
  const arriving = (next, place) => {
    const retainedTime = next.retained ? next.elapsed : 0;
    cachingHub = KEEP_HUB && next === scenes.hub;
    ctx.from = (active || transition?.departed)?.id ?? null;
    ctx.place = place;
    positionDebug.removeEventListener("click", copyPositionDebug);
    for (const el of sceneSections) el.hidden = el.dataset.scene !== next.id;
    zoneLine = sceneSections.find((el) => el.dataset.scene === next.id && el.hasAttribute("data-zone-line")) || null;
    zoneLineFor = "";
    // Off the zipline the sides board is the arrival: no title card first.
    sceneIntro = null;
    for (const el of intros) {
      const matches = el.dataset.intro === next.id;
      if (matches) sceneIntro = el;
      el.hidden = !matches || place === "zipline" || place === BL.blockWire.WATCH_DECK_PLACE;
    }
    // Arcade games share the hall's controls and start with folded social panels.
    document.body.dataset.activeScene = next.id;
    // Until `arrived`: a scene entering in slices has its HUD made before its pilot has said who it drives, so its
    // face button would show the empty roster icon over the black hold (style.css hides it meanwhile).
    document.body.dataset.entering = "";
    soundPanel.close(); notificationBell.close(); gameMenu.close();
    document.body.classList.toggle("arcade-game", arcadeScenes.has(next.id) || next.id === "hub" && place === "cloud-hopper");
    window.BL.net.setBody(null);
    window.BL.net.setBlend(null, 0);
    // The scene's own zone (`voiceZone`), else one of its own; the island and DSB Land report theirs as they go.
    window.BL.net.setZone(next.id === "poker" && (place === "galleries" || /^p[1-6]$/.test(place)) ? "emberden-aquarium" : next.voiceZone || (next.id === "dsb" ? "dsb-outside" : `scene-${next.id}`));
    window.BL.models.setScope(next.id);
    visitController = new AbortController();
    ctx.signal = visitController.signal;
    return retainedTime;
  };
  const arrived = (next, place, retainedTime) => {
    delete document.body.dataset.entering;
    activeMeshRigs = next.renderOpts?.meshRigs === true;
    if (next === scenes.hub) awaySince = 0;
    else if (!awaySince) awaySince = performance.now();
    active = next;
    gamepad.setContext(next.padContext || "foot");
    cabinetView.arrived(next);
    // Rasterize hidden render alternatives before the curtain lifts or the visitor can zoom out.
    renderer.prepareScene(liveGeometry());
    showMic();
    time.scene = retainedTime;
    router.arrive(next.id, place, ctx.from === null);
    if (POSITION_DEBUG && next.id !== "hub") {
      positionDebug.hidden = false;
      positionDebug.setAttribute("aria-label", "Debug scene, character and camera state. Click to copy a debug snapshot.");
      positionDebugState = "";
      positionDebugNext = 0;
      positionDebug.addEventListener("click", copyPositionDebug, { signal: ctx.signal });
      updatePositionDebug(true);
    }
    holdInput(false);
  };
  const enter = (next, place = null) => {
    const retainedTime = arriving(next, place);
    try { next.enter(ctx); }
    catch (error) { visitController.abort(); throw error; }
    arrived(next, place, retainedTime);
  };
  const live = new Set();
  const visit = (node) => {
    if (node.geometry) live.add(node.geometry);
    for (const child of node.children) visit(child);
  };
  const liveGeometry = (includeHub = true) => {
    live.clear();
    visit(active.root);
    active.liveGeometry(live);
    if (includeHub && scenes.hub.retained) scenes.hub.cachedGeometry(live);
    return BL.models.addLods(live);
  };
  // The page's first AudioContext wakes the browser's audio, about 60 ms on the main thread; every later one costs well
  // under a millisecond, closed or not. Paid once here, behind the fade, so a scene's first sound never stalls a frame;
  // only after a gesture, as the scenes' own sound waits for one.
  let audioAwake = false;
  const wakeAudio = () => {
    if (audioAwake || typeof AudioContext === "undefined" || navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    audioAwake = true;
    new AudioContext().close().catch(() => {});
  };
  // The arrived scene's live set (`retained`) decides what of the departed one stays; null while none has arrived.
  const releaseCaches = (leaving, next, retained) => {
    // Scene-only builder caches go with the visit; only the keep policy preserves the inactive hub's owners.
    // Preserve only the retained hub's owners and the destination's explicit warm builders.
    // A room its doors only ready (`readies`) stays where the hub does; a phone lets it go once its visitor has left it.
    const keptScenes = KEEP_HUB ? ["hub", next.id, ...(next.keeps || []), ...(next.readies || [])] : [next.id, ...(next.keeps || [])];
    if (leaving.id !== "hub" || !KEEP_HUB) {
      models.release(leaving.id, keptScenes, retained);
      // What it kept warm for its own doors goes with it, so a door readied and never walked through pins nothing.
      for (const id of [...(leaving.keeps || []), ...(leaving.readies || [])]) if (!keptScenes.includes(id)) { models.release(id, keptScenes, retained); window.BL.scenes[id]?.cachesReleased?.(); }
      if (DEBUG && leaving.id !== next.id && !keptScenes.includes(leaving.id)) models.assertReleased(leaving.id);
    }
  };
  // The swap's last part.
  const releaseLeft = (leaving, next) => {
    const retained = liveGeometry();
    releaseCaches(leaving, next, retained);
    renderer.releaseUnused(retained);
    if (DEBUG && renderer.stats.records > live.size) throw new Error(`${next.id}: ${renderer.stats.records} GPU records for ${live.size} live geometries`);
  };
  // Registered once, before boot creates any scene's capture listeners. During enter even the HUD and bubbling
  // controls belong to a half-built visit; only its recovery notice may take input.
  const HELD_EVENTS = ["keydown", "keyup", "pointerdown", "pointermove", "pointerup", "pointercancel", "pointerleave", "mousedown", "mousemove", "mouseup", "click", "dblclick", "wheel", "contextmenu", "touchstart", "touchmove", "touchend", "touchcancel"];
  const heldHud = [...sceneSections, ...intros, ...document.querySelectorAll("#equipment-hud, .joysticks, #act")];
  let inputHeld = false;
  const holdSheets = () => {
    // A layout change must not release a venue modal's background isolation.
    if (inputHeld) for (const el of document.querySelectorAll(".sheet")) el.inert = true;
  };
  document.addEventListener("sheetchange", holdSheets);
  // Aiming can cancel pointerdown before its default focus transfer. Every
  // scene shares this canvas; routed virtual-cursor panel clicks keep UI focus.
  sceneCanvas.tabIndex = -1;
  const focusWorld = (e) => {
    if (e.target === sceneCanvas) sceneCanvas.focus({ preventScroll: true });
  };
  document.addEventListener("pointerdown", focusWorld, true);
  const heldEvent = (e) => {
    if ((!inputHeld && !curtain.isConnected) || e.target.closest && e.target.closest("#reload-notice, .cabinet-exit")) return;
    if (e.type === "keydown" && e.key === "Escape" && cabinetView.active) cabinetView.route("arcade");
    if (e.cancelable && e.type !== "touchstart" && e.type !== "touchmove") e.preventDefault();
    e.stopImmediatePropagation();
  };
  for (const type of HELD_EVENTS) window.addEventListener(type, heldEvent, { capture: true, passive: type === "touchstart" || type === "touchmove" });
  const holdInput = (on) => {
    if (inputHeld === on) return;
    inputHeld = on;
    gamepad.hold(on);
    for (const el of heldHud) el.inert = on;
    for (const el of document.querySelectorAll(".sheet")) el.inert = on;
  };
  const entryFailed = (t, error) => {
    if (destroyed) return;
    // The previous visit has gone and leave cannot tear down a half-built one. Keep its controls held and offer
    // a way out, with honest wording: an entry error says nothing about whether the deployment changed.
    active = null;
    window.BL.gameplayCapture.pause();
    window.BL.net.leaveCabinet();
    if (t) t.entering = t.building = t.lost = true;
    showCrossing();
    if (!deepCrossingStatus.hidden) showDeepCrossing("");
    visitController?.abort();
    holdInput(true);
    if (!t) curtain.remove();
    window.BL.hud.offerReload("Ooga Booga Land could not be opened");
    $("reload-notice").querySelector("button").focus({ preventScroll: true });
    reportError(error);
  };
  // Two places that share a hall, or keep each other's builders, swap in one task: what links them would close between.
  const together = (next) => inHall(next) || !!active.keeps?.includes(next.id) && !!next.keeps?.includes(active.id);
  // Leaves the active scene. A device that does not keep the hub has no room for two places, so there the old one's
  // caches and meshes go at once, before the next is built or entered, all but what the next shares: the island a scene
  // plays over (`overIsland`) and the meshes the old one readied for it (`carries`). Between two that swap `together`
  // they go when the next has arrived.
  const depart = (next) => {
    window.BL.arcadeLive.depart();
    const leaving = active, early = !KEEP_HUB && !together(next);
    if (early) {
      live.clear();
      leaving.carries?.(next.id, live);
      const options = window.BL.caves.islandOptions();
      if (next.overIsland && window.BL.terrain.hasIsland(options)) live.add(models.withScope(next.id, () => window.BL.terrain.island(options)).geometry);
    }
    wakeAudio();
    agentPlay.stop(true);
    let left;
    BL.petPresence.leave();
    try { left = leaving.leave(); }
    finally { visitController.abort(); }
    // Where the Ooga stood belongs to the scene just left (visit-spot.js); the next one notes its own.
    window.BL.visitSpot.clear();
    if (DEBUG && leaving.root.children.length) throw new Error(`${leaving.id}.leave left ${leaving.root.children.length} nodes in its root`);
    if (DEBUG && left.targets) throw new Error(`${leaving.id}.leave left ${left.targets} input targets`);
    clearTweens();
    if (DEBUG && tweenCount()) throw new Error(`${tweenCount()} tweens survived clearTweens`);
    if (early) {
      releaseCaches(leaving, next, null);
      renderer.releaseUnused(live);
    }
    return leaving;
  };
  // The meshes a scene's first frame draws, a slice at a time, so that frame does not build them all at once.
  const meshSteps = (next) => renderer.prepareSteps(next.root, next.renderOpts?.meshRigs === true, { until: performance.now() + window.BL.buildTasks.SLICE_MS / 2 }, next.renderOpts?.crowdBatches);
  const enterWhole = function* (next) {
    next.enter(ctx);
    yield* meshSteps(next);
  };
  // True once the next scene has entered. One with `enterSteps` (a released hub, rebuilding its island's whole visit)
  // enters in slices, any other in one, and then its meshes are built in slices: the departed scene is gone, nothing
  // updates, draws or takes a key, and the screen holds black until the last slice, when `done` carries the transition on.
  // A first slice that finishes everything (a kept hub resuming, a small scene) completes in the same frame.
  const swapScenes = (next, place, done, handoff = false) => {
    const leaving = transition.departed || depart(next);
    if (handoff) {
      const t = transition;
      try { enter(next, place); }
      catch (error) { entryFailed(t, error); return false; }
      releaseLeft(leaving, next);
      return true;
    }
    holdInput(true);
    const retainedTime = arriving(next, place);
    const t = transition;
    const finish = () => { arrived(next, place, retainedTime); releaseLeft(leaving, next); };
    let steps, step;
    try {
      steps = models.withScope(next.id, () => next.enterSteps ? next.enterSteps(ctx) : enterWhole(next));
      step = window.BL.buildTasks.measure(() => models.withScope(next.id, () => steps.next()));
      if (step.done) { finish(); return true; }
    } catch (error) { entryFailed(t, error); return false; }
    active = null;
    t.entering = t.building = true;
    const rest = (function* () {
      yield* steps;
      // enterWhole already prepares its meshes; only a sliced entry needs the separate preparation pass.
      if (next.enterSteps) {
        yield;
        yield* meshSteps(next);
      }
    })();
    runCrossingBuild(rest, next.id, visitController.signal, t.deepReturn && !KEEP_HUB).then(() => {
      finish();
      t.entering = t.building = false;
      done();
      // The time spent building is no frame: without this the first one steps 0.1 s, a jump for a walk carried across.
      lastTime = performance.now();
    }).catch(error => entryFailed(t, error));
    return false;
  };
  // Physical games keep their player and voice in the hall through both sides of the scene handoff.
  const inHall = (next) => active?.voiceZone === "arcade.hall" && next.voiceZone === "arcade.hall";
  const swap = (next, place, done) => inHall(next)
    ? window.BL.net.handoffBody(() => swapScenes(next, place, done, true)) : swapScenes(next, place, done);
  // Where a settled transition lands: its own scene, or where its preparation redirected it.
  const landing = (t) => t.redirect ? { next: scenes[t.redirect.scene], place: t.redirect.place ?? null } : { next: t.next, place: t.place };
  // A chunk a deploy removed can never load: the HUD's reload offer replaces "try again" (see deferred.js).
  const abandon = () => {
    if (window.BL.deferred.stale) window.BL.hud.offerUpdate();
    else window.BL.hud.toast("That place could not be opened · try again");
    router.abandon();
  };
  // The saved island for a scene about to build its own, read behind the curtain; null when there is none to read. Any
  // failure leaves the ordinary build.
  const savedIsland = (next, signal) => {
    const options = BL.caves.islandOptions();
    if (!TERRAIN_CACHE || !BL.terrainWorker || next !== scenes.hub && !next.overIsland || BL.terrain.hasIsland(options)) return null;
    return (async () => {
      try {
        await BL.deferred.load("terrain-cache");
        await BL.terrainCache.prepare(options, next.id, signal);
      } catch { /* The build that follows makes the island, or stops with the same signal. */ }
    })();
  };
  // Pure model construction happens before leaving the complete old visit. Only a finished cache is published;
  // no partial HUD, input, crew, or network state belongs to a scene that has not been entered.
  // Where the hub is not kept the old visit goes first (`depart`), so a build that fails has nothing to return to and
  // offers Reload, as a failed entry does.
  const buildLanding = (t) => {
    if (t.failed || t.buildStarted) return t.ready;
    t.buildStarted = true;
    const { next, place } = landing(t);
    if (!next.buildSteps) return true;
    t.building = true;
    const deepRebuild = t.deepReturn && !KEEP_HUB;
    if (deepRebuild) showDeepCrossing("Preparing the bridge…", true);
    holdInput(true);
    t.ready = false;
    const buildCtx = { ...ctx, place, from: active.id, signal: t.controller.signal };
    if (!KEEP_HUB && !together(next)) {
      try {
        t.departed = depart(next);
        active = null;
        t.entering = true;
      } catch (error) { entryFailed(t, error); return false; }
    }
    let steps;
    try { steps = models.withScope(next.id, () => next.buildSteps(buildCtx)); }
    catch (error) {
      if (t.departed) { entryFailed(t, error); return false; }
      t.failed = error; t.ready = true; t.building = false; return true;
    }
    if (next === scenes.hub && parked.size) steps = restoreHub(steps);
    const build = () => runCrossingBuild(steps, next.id, t.controller.signal, deepRebuild), island = savedIsland(next, t.controller.signal);
    (island ? island.then(build) : build()).then(() => next.collectsLoad && BL.buildTasks.settle()).then(() => {
      t.ready = true;
      t.entering = t.building = false;
    }, error => {
      t.failed = error;
      t.ready = true;
      t.building = false;
      if (destroyed) { models.release(next.id, []); return; }
      if (t.departed) { entryFailed(t, error); return; }
      const keep = [active.id];
      if (scenes.hub.retained && active.id !== "hub") keep.push("hub");
      models.release(next.id, keep, liveGeometry());
    });
    return false;
  };
  const settled = () => {
    const { failed, deepArrival } = transition;
    if (!deepCrossingStatus.hidden) showDeepCrossing("");
    if (!failed && deepArrival) BL.hud.toast(deepArrival);
    transition.controller.abort();
    transition = null;
    window.BL.outdoorScope.hold(false);
    if (active) holdInput(false);
    if (failed) cabinetView.failed();
    if (failed && active && active.stay) active.stay();
    router.settled();
    saveTerrain();
  };
  const stepTransition = (dt) => {
    // A scene entering in slices carries the transition on when its last slice is done (`swap`'s `done`).
    if (transition.entering) return;
    // Instant crossings skip the fade ramp. The departing scene can keep updating,
    // but drawFade covers preparation and sliced entry with an opaque black hold.
    if (transition.instant) {
      if (!transition.ready || !buildLanding(transition)) return;
      const arrive = () => { settled(); fade = 0; };
      if (transition.failed) abandon();
      else { const { next, place } = landing(transition); if (!swap(next, place, arrive)) return; }
      arrive();
      return;
    }
    transition.t += dt;
    if (transition.out) {
      fade = Math.min(1, transition.t / FADE);
      if (fade < 1 || !transition.ready || !buildLanding(transition)) return;
      const t = transition, fadeIn = () => {
        if (t.deepReturn && !t.failed) showDeepCrossing("Bubble rising · returning to the Sphere bridge…");
        t.out = false; t.t = 0;
      };
      if (transition.failed) abandon();
      else { const { next, place } = landing(transition); if (!swap(next, place, fadeIn)) return; }
      fadeIn();
      return;
    }
    fade = 1 - Math.min(1, transition.t / FADE);
    if (fade === 0) settled();
  };
  // Fills in CSS pixels (overlayBox, cached above), not backing-store pixels.
  const drawFade = () => {
    overlayCtx.globalAlpha = transition && transition.instant && (!transition.ready || transition.entering) ? 1 : fade;
    overlayCtx.fillStyle = "#000000";
    overlayCtx.fillRect(0, 0, overlayCssW, overlayCssH);
    overlayCtx.globalAlpha = 1;
  };

  // Sampled from delivered frame intervals, never from the cost of issuing a frame.
  // GL calls return long before the GPU draws, so a GPU-bound machine reports cheap frames and never steps down.
  const perf = { frames: 0, total: 0, since: 0, bad: 0 };
  const QUALITY_ORDER = ["high", "medium", "low"];
  // Window ends on frames or ms, whichever comes first: at 8 fps that steps down in about a second.
  // A window counts as slow when its frames take longer than the frame cap allows, by `TIER_SLACK` (19 ms uncapped).
  const TIER_FRAMES = 45, TIER_MS = 900, TIER_INTERVAL = 19, TIER_SLACK = 1.12, TIER_WARMUP = 12;
  const autoTier = (intervalMs, now, cap = fpsCap) => {
    if (renderer.kind !== "webgl2" || renderedFrames <= TIER_WARMUP) return;
    const idx = QUALITY_ORDER.indexOf(renderer.quality);
    // Stepping is one-way and stops at the bottom tier, so quality cannot oscillate.
    if (idx < 0 || idx >= QUALITY_ORDER.length - 1) return;
    // An unfocused tab, a transition building the next scene and a scene readying one are not evidence that the tier is too expensive.
    if (!document.hasFocus() || transition || active?.warming) { perf.frames = perf.total = perf.bad = 0; perf.since = 0; return; }
    if (!perf.since) perf.since = now;
    perf.frames++;
    perf.total += intervalMs;
    if (perf.frames < TIER_FRAMES && now - perf.since < TIER_MS) return;
    const avg = perf.total / perf.frames;
    perf.frames = 0;
    perf.total = 0;
    perf.since = now;
    // Two bad windows required: one slow window can be another program, and a step down lasts the session.
    // A genuinely slow machine still drops a tier inside two seconds.
    if (avg <= (cap > 0 ? 1000 / cap * TIER_SLACK : TIER_INTERVAL)) { perf.bad = 0; return; }
    if (++perf.bad < 2) return;
    perf.bad = 0;
    renderer.setQuality(QUALITY_ORDER[idx + 1]);
  };
  // The construction CPU of the first scene, for profiling only. It never picks a tier: the hub outgrows any threshold
  // set for it, and a machine slow to build the island can still draw it well. `INITIAL_QUALITY` opens, `autoTier` judges.
  let bootCPU = null;

  // At most `FPS` frames a second while focused (`ON_BATTERY` on a laptop running on its battery, where the browser
  // says so); 30 when another window is in front. A 120 Hz screen otherwise asks for frames no scene can keep up with,
  // and the GPU never rests. `?fps=N` sets the cap for the page, `?fps=0` takes it off.
  const WARMUP = 8;
  const UNFOCUSED_INTERVAL = 1000 / 30;
  const FPS = 60, ON_BATTERY = 30;
  const FPS_ASKED = params.has("fps") && Number.isFinite(+params.get("fps")) ? Math.max(0, +params.get("fps")) : null;
  let fpsCap = FPS_ASKED ?? FPS;
  if (FPS_ASKED === null && navigator.getBattery) {
    navigator.getBattery().then((battery) => {
      const follow = () => { fpsCap = battery.charging ? FPS : ON_BATTERY; perf.frames = perf.total = perf.since = perf.bad = 0; };
      follow();
      battery.addEventListener("chargingchange", follow);
    }).catch(() => {});
  }
  // `capAt`: when the next frame is due under the cap. It moves on by the interval, keeping the remainder, so a display
  // whose refresh does not divide the cap still averages it (a 144 Hz screen draws on its second or third callback by
  // turns, 60 a second, rather than every third, 48); one that falls behind starts again from now.
  let lastRender = 0, capAt = 0;
  // A 60 Hz source ticking every 16666 microseconds gains 40 parts per million
  // on 1000/60. Left to accumulate, even a perfect run loses a refresh about
  // every 25 seconds. Track that rounding only on accepted early callbacks,
  // by at most 50 ppm. Keep the remainder on faster displays (e.g. 144 Hz).
  const frameDue = (now, interval) => {
    if (!interval) return true;
    if (now < capAt - 1) return false;
    if (now < capAt) capAt = Math.max(now, capAt - interval * .00005);
    capAt = (now - capAt > interval ? now : capAt) + interval;
    return true;
  };
  let renderedFrames = 0;
  let firstDraw = false, firstPlayable = false;
  const openCurtain = () => {
    curtain.dataset.open = "true";
    // A cancelled or disabled fade never fires transitionend. Only wait for the curtain itself, not its spinner.
    const fade = curtain.getAnimations().find((animation) => animation.transitionProperty === "opacity");
    const uncover = () => curtain.remove();
    if (fade) fade.finished.then(uncover, uncover);
    else uncover();
  };
  // Focused Raid needs a frame every two simulation steps even on battery.
  // Keep the page cap for other scenes, background play and explicit overrides.
  const frameCap = () => FPS_ASKED === null && fpsCap === ON_BATTERY && active?.id === "raid" && document.hasFocus() ? FPS : fpsCap;
  const frameInterval = (cap = frameCap()) => {
    const interval = cap > 0 ? 1000 / cap : 0;
    return time.elapsed > WARMUP && !document.hasFocus() && !active?.inMotion ? Math.max(interval, UNFOCUSED_INTERVAL) : interval;
  };

  // While another world is settled, drop large static uploads owned only by
  // the sleeping hub. Keep the graph and all shared, animated and painted parts.
  const parked = new Map();
  let awaySince = 0;
  const housekeep = () => {
    if (!active || transition || active.walkingToHub) return;
    if (!scenes.hub.retained || renderer.kind !== "webgl2" || performance.now() - awaySince < 60000) { renderer.releaseUnused(liveGeometry()); return; }
    const shown = liveGeometry(false), held = new Set();
    scenes.hub.cachedGeometry(held);
    models.addLods(held);
    for (const g of renderer.geometryRecords()) {
      if (held.has(g) && !shown.has(g)) renderer.releaseGeometry(g, parked);
    }
    for (const g of held) shown.add(g);
    renderer.releaseUnused(shown);
  };
  // Landing runs under the fade and honours cancellation between slices.
  // Keep an interrupted upload on the list for the next return.
  const restoreHub = function* (steps, budget = 14) {
    if (steps) yield* steps;
    const slice = { until: performance.now() + budget, budget, work: 0 };
    for (const [g, upload] of parked) {
      yield* renderer.prepareGeometrySteps(g, slice, scenes.hub.renderOpts?.crowdBatches, upload);
      parked.delete(g);
      yield* BL.buildTasks.pause(slice);
    }
  };

  // The arcade, clean room and factory hand over the view without a fade.
  // Only a committed walk starts warming. Give it a few ms per frame and
  // pass the same iterator to go() if the eyes reach the exit first.
  let walkRestore = null;
  const stopWalkRestore = () => {
    if (walkRestore) walkRestore.return();
    walkRestore = null;
  };
  const warmWalk = () => {
    if (!active.walkingToHub || !parked.size) return stopWalkRestore();
    if (!walkRestore) walkRestore = restoreHub(null, 6);
    if (walkRestore.next().done) walkRestore = null;
  };

  let lastTime = performance.now();
  let raf = 0;
  // Shared by the display loop and the debug `advance`, so a stepped frame is exactly a displayed one.
  const step = (dt, now) => {
    BL.broadcastGear.restore();
    gamepad.poll();
    BL.destinationMap.update(now);
    minimap.update(now);
    time.elapsed += dt;
    if (transition) {
      if (arrival.active) arrival.stop();
      stepTransition(dt);
    }
    showCrossing();
    if (pulse.epoch !== -Infinity) pulse.sample(net.serverNow(), !transition && !arrival.active &&
      (active?.id === "hub" || active?.id === "factory" || active?.id === "poker" ||
       (active?.id === "dsb" && active.renderOpts?.blockSky === pulse)));
    // Hold the fully black frame while resumable pure builders run; the old visit keeps its graph and controls.
    if (transition && transition.building) { drawFade(); return; }
    // The panels hold the scene, unless a live session needs it to keep stepping.
    const panelHolds = (helpHeld || BL.arcadeLive.browsing && active.id !== "arcade") && !active.runsBehindPanels;
    if (panelHolds) dt = 0;
    if (!transition) holdInput(!!cabinetView.held);
    const sceneDt = cabinetView.held ? 0 : dt;
    time.scene += sceneDt;
    // In real mode the API owns the pile, so every browser shows the same one: its last count less what has been
    // eaten since it arrived, in whole bananas.
    if (pileFeed.at) world.level = Math.min(pileMod.MAX_BANANAS, Math.max(0, Math.floor(pileFeed.bananas - pileFeed.eatPerHour * (performance.now() - pileFeed.at) / 36e5)));
    if (!panelHolds) active.update(sceneDt, time.scene, now);
    if (!transition && (walkRestore || parked.size)) warmWalk();
    // The island and DSB Land report their own outdoor scope; any other scene is out of it, unless a cave cabinet's
    // seat holds the body on the island's surface for its game.
    if (active.id !== "hub" && active.id !== "dsb") {
      const reason = window.BL.outdoorScope.seatReason("scene");
      window.BL.outdoorScope.report(reason === "outdoor" ? "main" : null, reason);
    }
    const wearer = active.id !== "studio" ? active.debug?.pilot?.player || active.debug?.crew?.player : null;
    if (wearer) BL.equipment.applyLocal(wearer);
    BL.petPresence.step(active.root, sceneDt, wearer);
    showZoneLine();
    if (!transition) followZone();
    cabinetView.update(dt, active, !!openIntro() || !!active.cabinetMenu, !!transition);
    if (POSITION_DEBUG && active.id !== "hub" && now >= positionDebugNext) {
      positionDebugNext = now + 100;
      updatePositionDebug(false);
    }
    if (!helpHeld && !BL.arcadeLive.browsing) agentPlay.update(sceneDt);
    updateWorldClock(now);
    // The view is final now: judge the driven heads from it, whatever moved it after the pilot did (pilot.js `settle`).
    if (!transition && firstPlayable) BL.gameplayCapture.prepare(active, sceneCanvas, renderer, activeMeshRigs, dt);
    BL.pilot.settle(active.camera);
    // An opaque crossing still advances the old simulation and controls.
    // No 3D pass can contribute a pixel while a deferred route is loading.
    if (transition && transition.out && !transition.ready && (transition.instant || fade === 1)) {
      active.input.update(); drawFade(); return;
    }
    const drawn = renderer.render(active.root, active.camera, active.renderOpts, activeMeshRigs);
    if (drawn && !firstPlayable && !curtain.isConnected && !inputHeld && !transition) {
      firstPlayable = true;
      mark("first-playable");
      // Asking which devices there are starts the browser's audio off the main thread, so the first sound finds it running.
      navigator.mediaDevices?.enumerateDevices?.().catch(() => {});
      if (BL.visitSpot.fromChat) BL.chatCall.playable();
      if (rehearsal) pulse.rehearse(rehearsal, net.serverNow(), params.get("adjustment"));
      // Native modal dialogs paint above the curtain regardless of its z-index.
      curtain.dispatchEvent(new Event("uncovered"));
      if (active === scenes.bifrost) BL.landHost?.playable?.(active.debug.pilot);
      if (window.BL.hud.REFUSALS[params.get("signin")]) {
        window.BL.hud.openRecipe(params.get("signin"));
        params.delete("signin");
        const back = new URL(location.href); back.searchParams.delete("signin");
        history.replaceState(history.state, "", back.pathname + back.search + back.hash);
      }
      if (params.has("xlink")) {
        window.BL.profileIsland.xReturned(params.get("xlink"));
        params.delete("xlink");
        const back = new URL(location.href); back.searchParams.delete("xlink");
        history.replaceState(history.state, "", back.pathname + back.search + back.hash);
      }
    }
    if (drawn && !firstDraw) {
      firstDraw = true;
      mark("drawn");
      openCurtain();
    }
    if (!drawn && renderer.failure && !params.has("canvas2d")) {
      if (reopening) return;
      reopening = true;
      if (renderer.lost && firstLoss()) { location.reload(); return; }
      console.warn("WebGL2 programs failed, reloading with the Canvas 2D fallback", renderer.failure);
      params.set("canvas2d", "1");
      location.replace(`${location.pathname}?${params}${location.hash}`);
      return;
    }
    active.input.update(sceneDt);
    active.overlay(sceneDt);
    if (!transition && firstPlayable) BL.gameplayCapture.frame(active, sceneCanvas, drawn);
    if (!transition && firstPlayable) BL.arcadeLive.frame(active, game, drawn, now, openIntro());
    cabinetView.afterDraw();
    if (fade > 0 || transition && transition.instant && !transition.ready) drawFade();
  };
  const FRAME_ERRORS_MAX = 30;
  let frameErrors = 0;
  // Longer than this with nothing stepped, and the scene is told its time was skipped (`skipped`).
  const SKIPPED_MS = 2000;
  const skipTime = (now) => { if (now - lastTime > SKIPPED_MS && active && !transition && active.skipped) active.skipped(); };
  // A hidden live drone still needs the scene, public checks and renderer. Other live games
  // (`runsHidden`) only step simulation. Both share the worker clock or a slower page timer.
  const HIDDEN_STEP_MS = 50;
  let hiddenWorker = null, hiddenTimer = 0;
  const stopHidden = () => {
    clearInterval(hiddenTimer);
    hiddenTimer = 0;
    if (hiddenWorker) { hiddenWorker.onmessage = hiddenWorker.onerror = null; hiddenWorker.terminate(); }
    hiddenWorker = null;
  };
  const stepHidden = () => {
    if (!document.hidden || !active) return;
    const drone = BL.gameplayCapture.liveDrone;
    if (!drone && !("runsHidden" in active)) return stopHidden();
    if (transition || !drone && (helpHeld && !active.runsBehindPanels || !active.runsHidden)) return;
    const now = performance.now();
    if (drone && !frameDue(now, Math.max(HIDDEN_STEP_MS, frameInterval()))) return;
    skipTime(now);
    let left = Math.min(SKIPPED_MS, now - lastTime) / 1e3;
    lastTime = now;
    try {
      if (drone) {
        BL.chatCall.hiddenTick();
        step(Math.min(.05, left), now);
      } else {
        for (; left > 1e-4; left -= 0.1) {
          const dt = Math.min(0.1, left);
          time.scene += dt;
          active.update(dt, time.scene, now);
        }
      }
      frameErrors = 0;
    } catch (error) {
      if (drone) BL.gameplayCapture.pause();
      if (++frameErrors === 1) reportError(error);
    }
  };
  const startHidden = () => {
    stopHidden();
    if (!active || !BL.gameplayCapture.liveDrone && !("runsHidden" in active)) return;
    const url = window.BL.hiddenClock && window.BL.hiddenClock.url;
    const own = () => { stopHidden(); hiddenTimer = setInterval(stepHidden, HIDDEN_STEP_MS); };
    if (!url || typeof Worker !== "function") { own(); return; }
    try {
      hiddenWorker = new Worker(url);
      hiddenWorker.onmessage = stepHidden;
      hiddenWorker.onerror = (event) => { event.preventDefault(); own(); };
      hiddenWorker.postMessage(HIDDEN_STEP_MS);
    } catch { own(); }
  };
  const frame = (now) => {
    raf = window.requestAnimationFrame(frame);
    if (BL.landHost?.away) { lastTime = lastRender = now; return; }
    const cap = frameCap();
    if (!frameDue(now, frameInterval(cap))) return;
    const delivered = now - lastRender;
    lastRender = now;
    renderedFrames++;
    if (renderedFrames <= 3) mark(`frame${renderedFrames}`);
    // A frame's timestamp is when it began, which can come before the `performance.now()` that the debug
    // `advance` just wrote into lastTime: a negative step would run the scene backwards.
    const dt = Math.max(0, Math.min(0.1, (now - lastTime) / 1e3));
    skipTime(now);
    lastTime = now;
    // Only a displayed frame carries a real interval; `advance` must not tier. A step resizes the canvas, which
    // clears it, so it comes before this frame's draw: after it, the browser presented one black frame. Every displayed
    // frame is judged (an unfocused one `autoTier` itself sets aside), so a laptop capped at 30 on battery still steps down.
    autoTier(delivered, now, cap);
    // A throw every frame stops the picture while the panels, chat and voice carry on: report it once, and after a
    // moment offer the way out rather than leave the visitor with a frozen screen.
    try { step(dt, now); frameErrors = 0; }
    catch (error) {
      if (++frameErrors === 1) reportError(error);
      if (frameErrors === FRAME_ERRORS_MAX) {
        curtain.remove();
        window.BL.hud.offerReload("Ooga Booga Land hit a problem");
      }
    }
  };

  let rightShift = false;
  const clearRightShift = (e) => {
    if (e.type === "blur" || e.key === "Shift" && (e.code === "ShiftRight" || e.location === 2)) rightShift = false;
  };
  const onKeyDown = (e) => {
    if (transition && transition.entering) { e.stopImmediatePropagation(); return; }
    if (!active) return;
    if (e.key === "Shift" && (e.code === "ShiftRight" || e.location === 2)) rightShift = true;
    // (a key held repeats only where the scene asks for it, `repeatKey(e)`: the Ember Den's − and + stepping a bet)
    if (e.repeat && !(active.repeatKey && active.repeatKey(e))) return;
    if (window.BL.controls.uiKey(e)) return;
    const intro = openIntro();
    if (cabinetView.active && e.key === "Escape" && (intro || active.cabinetMenu)) {
      e.preventDefault(); e.stopImmediatePropagation(); go("arcade"); return;
    }
    if (intro) {
      // Registered at boot, before any scene's controls, so this keeps the key from them too.
      e.stopImmediatePropagation();
      if (e.key === "Enter" || e.key === " " || e.key === "Escape") {
        e.preventDefault();
        // Dismissing the hockey card commits a seat. Escape leaves the
        // table, and a pending or already confirmed seat cannot start again.
        if (intro.dataset.intro === "hockey") {
          const ready = intro.querySelector(".game-intro-go");
          if (e.key === "Escape" || ready.hidden) { intro.querySelector('[data-action="leave"]').click(); return; }
          if (ready.disabled || e.repeat) return;
        }
        intro.hidden = true;
      }
      return;
    }
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    konamiAt = key === KONAMI[konamiAt] ? konamiAt + 1 : key === KONAMI[0] ? 1 : 0;
    if (konamiAt === KONAMI.length) {
      konamiAt = 0;
      feedPanel.toggle();
    }
    // Game scenes can expose a dedicated Agent. Hub companions are selected
    // directly; Right Shift+A never creates another gorilla there. Left Shift+A runs left.
    if ((active.agent || active.summonAgent) && e.shiftKey && rightShift
      && !e.metaKey && !e.ctrlKey && (e.key === "A" || e.key === "a")) {
      e.preventDefault();
      if (transition) return;
      if (agentPlay.active) agentPlay.stop();
      else agentPlay.start(active);
      return;
    }
    if (e.shiftKey && rightShift
      && !e.metaKey && !e.ctrlKey && (e.key === "R" || e.key === "r")) {
      e.preventDefault();
      gameMod.requestReset(game, window.BL.hud);
      return;
    }
    // With voice off, M retains the environment shortcut outside focused UI.
    if (key === "m" && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      sound.toggle();
      return;
    }
    // L is the room's while one takes voice links; H is the scene's first, for a
    // forklift's horn, and the raised hand's when the scene had no use for it. Shift still counts, since it is the run key.
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    if (key === "l" && plain && net.linkEveryone()) { e.preventDefault(); return; }
    const used = active.onKey(e);
    if (key === "h" && plain && !used && window.BL.reactions.toggleHand()) e.preventDefault();
    // Where the scene had no use for it, I opens the map and Shift+I shows or hides the corner minimap.
    if (key === "i" && plain && !used && !e.repeat) {
      e.preventDefault();
      if (e.shiftKey) minimap.toggle();
      else BL.destinationMap.open();
    }
  };
  const onVisibility = () => {
    // A hidden tab holds no sockets; the chain's REST polls already skip themselves while hidden.
    mempool.setHidden(document.hidden);
    chain.setHidden(document.hidden);
    checkVersion();
    if (document.hidden) {
      window.cancelAnimationFrame(raf);
      pulse.clear();
      if (arrival.active) arrival.stop();
      raf = 0;
      startHidden();
      return;
    }
    stopHidden();
    if (!raf && (active || transition)) {
      // The time away is no frame interval: the first one back would close a tier window as slow on its own.
      skipTime(performance.now());
      lastTime = lastRender = performance.now();
      perf.frames = perf.total = perf.since = perf.bad = 0;
      raf = window.requestAnimationFrame(frame);
    }
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", clearRightShift);
  window.addEventListener("blur", clearRightShift);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("online", checkVersion);
  if (params.has("nosim")) donations.config.simulate = false;
  // The live feeds stay off under nosim (the suite) and mempool=0 / oogatron=0 / chain=0;
  // checks drive the hub's weather through emit and apply, and the jumbotron through refreshData.
  const mempool = window.BL.mempool;
  const chain = window.BL.chain;
  // A tab opened in the background waits for its first look before it holds any public-feed transport.
  mempool.setHidden(document.hidden);
  chain.setHidden(document.hidden);
  let shownBlockHeight = -1;
  const showBlockHeight = (snapshot) => {
    const height = Number.isInteger(snapshot.height) && snapshot.height > 0 ? snapshot.height : 0;
    if (height === shownBlockHeight) return;
    shownBlockHeight = height;
    worldBlock.hidden = !height;
    worldBlockHeight.textContent = height ? height.toLocaleString("en-US") : "";
    worldBlock.setAttribute("aria-label", height ? `Bitcoin block height ${height}` : "Bitcoin block height unavailable");
  };
  const unsubscribeBlockHeight = chain.subscribe(snapshot => {
    showBlockHeight(snapshot);
    // REST may win the race. Only a header linked to the observed tip is
    // news. A reconnect's baseline and a stale tab must remain silent.
    if (snapshot.headerArrival && snapshot.headers.length && Date.now()-snapshot.headerSeenAt < 5000)
      pulse.announce(snapshot.headers[0].height, BL.net.serverNow());
  });
  const unsubscribeBlockFeed = mempool.subscribe((event) => {
    if (event.type === "block") {
      showBlockHeight(event);
      pulse.announce(event.height, BL.net.serverNow());
    }
  });
  showBlockHeight(chain.snapshot);
  if (!params.has("nosim") && params.get("mempool") !== "0") mempool.start();
  if (params.has("nosim") || params.get("rate") === "0") window.BL.donationRate.stop();
  // Contributor activity belongs to the page, including while the hub is suspended or absent.
  const unsubscribeOogatron = window.BL.oogatronLive.subscribe((event) => {
    if (event.type === "stats") window.BL.contributors.applySnapshot(event.stats);
  });
  if (!params.has("nosim") && params.get("oogatron") !== "0") window.BL.oogatronLive.start();
  // Merge Rock's merges: one request every few minutes for all its totems (repo-feed.js).
  if (!params.has("nosim") && params.get("repos") !== "0") window.BL.repoFeed.start();
  // `?chain=esplora` or `?chain=https://host/api` pins the provider; otherwise mempool.space leads
  // and three consecutive failures hand the session to Esplora on its own.
  if (!params.has("nosim") && params.get("chain") !== "0") chain.start({ source: params.get("chain") });
  // The account needs the Worker: without one /api/me finds nothing and the sheet shows no sign-in.
  const net = window.BL.net;
  const chairNotice = $("chair-invitation"), chairButtons = chairNotice.querySelectorAll("button");
  let offeredChair = null, requestedChair = null;
  const dismissChair = () => { offeredChair = null; chairNotice.hidden = true; };
  const inspectChair = () => {
    if (!offeredChair) return;
    if (active?.id !== "poker" && !go("poker")) { BL.hud.toast("Wait for the room to open and try again."); return; }
    requestedChair = offeredChair; dismissChair();
  };
  chairButtons[0].addEventListener("click", inspectChair); chairButtons[1].addEventListener("click", dismissChair);
  ctx.takeChairInvite = () => { const invite = requestedChair; requestedChair = null; return invite; };
  const unsubscribeChair = net.subscribeChairInvites(msg => {
    if ("sent" in msg) { BL.hud.toast(msg.sent ? "Chair invitation sent." : "The invitation could not be delivered."); return; }
    offeredChair = msg;
    chairNotice.querySelector("p").textContent = msg.name + " invites you to seat " + (msg.seat + 1) + " at " + (msg.table >= 7 ? "High Rollers Blackjack " + (msg.table - 6) : "Blackjack " + (msg.table + 1)) + " · " + msg.min + "-chip minimum";
    chairNotice.hidden = false;
  });
  const unsubscribeAccount = net.subscribe(window.BL.hud.showAccount);
  // A new room connection or account reopens no earlier outdoor grant (outdoor-scope.js `reset`).
  let scopeRoom = net.state.room, scopeMe = net.state.me?.id ?? 0;
  const unsubscribeScope = net.subscribe((state) => {
    const me = state.me?.id ?? 0;
    if (state.room === scopeRoom && me === scopeMe) return;
    dismissChair(); requestedChair = null;
    scopeRoom = state.room;
    scopeMe = me;
    window.BL.outdoorScope.reset();
  });
  let roomLive = false, roomBack = false;
  const unsubscribeVersion = net.subscribe((state) => {
    const live = state.room === "live";
    if (live && !roomLive && roomBack) checkVersion();
    roomBack ||= live;
    roomLive = live;
  });
  // Ooga Chat's outdoor voice bridge (outdoor-voice.js): the scope's transport, after the reset above so a reconnect's
  // new epoch is the one it asks for. Without the room's feature it keeps the page out of every public audience.
  const outdoorBridge = window.BL.outdoorVoice.attach();
  // The voice switch prompt (voice-switch.js): asked once when the account already speaks from another device.
  const voiceHandoff = window.BL.voiceSwitch.attach();
  const unsubscribeVoice = window.BL.voice.subscribe(() => window.BL.hud.showAccount(net.state));
  // The roster's host dot and voice marks follow the room and voice, on whichever scene's roster is up.
  const unsubscribeRosterMarks = net.subscribeRoster(window.BL.hud.showVoices);
  const unsubscribeVoiceMarks = window.BL.voice.subscribe(window.BL.hud.showVoices);
  const unsubscribeVoiceLevels = window.BL.voice.subscribeLevels(window.BL.hud.showLevels);
  const micSubscriptions = [window.BL.voice.subscribe(showMic), net.subscribe(showMic), window.BL.chatCall.subscribe(showMic)];
  const accountReady = !params.has("nosim") && params.get("net") !== "0" ? net.start() : Promise.resolve();
  // Each donation goes to the active scene with the API's banana count (null when simulated); in real mode the pile
  // follows the API's. The page's own Worker turns real mode on in the account's look at /api/me, so the subscription
  // waits for that look (bounded, as the boot's wait is) and a page about to go real never plays a simulated tip. A
  // donation pushed before the first scene is ready joins a bounded replay queue and counts once on arrival. An
  // on-chain tip the visitor left the kiosk waiting on says it was theirs, in whatever scene they are, in place of the scene's own toast.
  const pileFeed = { bananas: 0, eatPerHour: 0, at: 0 };
  let unsubscribeDonations = null;
  accountReady.then(() => {
    if (destroyed) return;
    window.BL.heldSeat.restore();
    if (net.state.donations) donations.useOrigin();
    // A Worker's page whose look went unanswered knows nothing of its API: no made-up tips under the visitor's own name.
    else if (net.state.started && !net.state.backend && document.documentElement.dataset.workerPage === "1") donations.config.simulate = false;
    unsubscribeDonations = donations.subscribe((donation, bananas) => {
      if (donations.receivedOwnInvoice(donation.id)) game.rememberHandle(donation.handle);
      window.BL.donationPopup.receive(donation, bananas);
      deliverDonation(donation, bananas);
      window.BL.hud.setDonationStats(game.state);
      if (donations.waited(donation.id)) {
        const n = bananas && bananas.rounded;
        window.BL.hud.toast(`Your on-chain tip confirmed · ${gameMod.formatLarge(donation.sats)} sats${n ? ` · ${gameMod.formatLarge(n)} banana${n === 1 ? "" : "s"}` : ""}`);
      }
    }, {
      identity: () => game.state,
      // An on-chain payment seen before its block: the active scene shows it where it can (the kiosk that made the
      // invoice), and otherwise one the visitor left the kiosk waiting on says it is on its way, or what is still owed.
      onSeen: (id, sats, due, left, pricing) => {
        if (window.BL.donationPopup.seen(id, sats, due, left, pricing)) return;
        if (active && active.onSeen && active.onSeen(id, sats, due, left, pricing)) return;
        if (donations.waitingOn(id)) window.BL.hud.toast(left ? `Your on-chain tip arrived short · send ${gameMod.formatLarge(left)} more sats to the same address` : "Your on-chain tip is on its way · waiting for a block");
      },
      onPile: ({ bananas, eatPerHour }) => Object.assign(pileFeed, { bananas, eatPerHour, at: performance.now() })
    });
  });
  // The feed panel: the Konami code toggles a page-wide readout of the socket, its counters and its last events.
  // It subscribes and ticks only while open, and its text nodes change only with their value.
  const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
  const FEED_LOG = 24, FEED_TICK = 250;
  let konamiAt = 0;
  const feedPanel = (() => {
    const el = document.getElementById("feed-debug"), stateEl = document.getElementById("feed-debug-state"), logEl = document.getElementById("feed-debug-log");
    const log = new Array(FEED_LOG).fill("");
    let logNext = 0, logCount = 0, timer = 0, unsubscribe = null, dirty = false;
    const stamp = () => new Date().toTimeString().slice(0, 8);
    const push = (line) => {
      log[logNext] = `${stamp()}  ${line}`;
      logNext = (logNext + 1) % FEED_LOG;
      if (logCount < FEED_LOG) logCount++;
      dirty = true;
    };
    const describe = (e) => e.type === "stats" ? `stats  ${e.count} tx · ${e.vsize} vB · inflow ${e.inflow} vB/s`
      : e.type === "block" ? `block  ${e.height} · ${e.txCount} tx`
      : e.type === "fees" ? `fees   next block ${e.nextFee.toFixed(2)} sat/vB · ${e.blocks} projected`
      : `${e.type}`;
    const render = () => {
      // The rally exposes a `weather` of its own with no `state`; only the hub's answers this panel.
      const d = active && active.debug && active.debug.weather, w = d && d.state ? d : null, s = mempool.state, c = chain.snapshot;
      const link = !s.enabled ? "off (nosim or mempool=0)" : s.connected ? `connected · attempt ${s.attempts}` : `reconnecting · attempt ${s.attempts}`;
      const age = s.lastAt ? `${((Date.now() - s.lastAt) / 1000).toFixed(1)} s ago` : "none yet";
      const text = `socket    ${link}\nlast msg  ${age}${s.lastKeys ? ` · ${s.lastKeys}` : ""}\nmessages  ${s.messages} · ${(s.bytes / 1024).toFixed(0)} KB\nchain     height ${s.height} · next block ${s.nextFee.toFixed(2)} sat/vB · ${s.projectedBlocks} projected\nevents    ${s.stats} stats · ${s.blocks} blocks · inflow ${s.inflow} vB/s\npool      ${c.count} tx · ${c.deep.toFixed(1)} blocks deep · paying ${c.paying.toFixed(2)} MvB (avg ${c.payEma.toFixed(2)}) · floor ${c.floor.toFixed(2)} sat/vB · via ${c.source}${c.degraded ? " (fallback)" : ""}\nprice     ${c.priceUsd ? c.priceUsd.toFixed(2) : "-"} · via ${c.priceSource || "-"}\naxes      arriving ${c.gale.toFixed(2)} (weather) · paying ${c.soak.toFixed(2)} (data) · pace ${(c.pace / 60).toFixed(1)} min\nweather   ${w ? `${w.state.name} · arrivals ${w.state.arrivals} · storm ${w.state.storm.toFixed(2)} · ${w.state.drops}/${w.state.capacity} drops · wind ${w.state.wind.toFixed(1)} · cloud ${w.state.cloud.toFixed(2)} · ${w.state.strikes} strikes` : "no weather in this scene"}`;
      if (stateEl.textContent !== text) stateEl.textContent = text;
      if (!dirty) return;
      dirty = false;
      let lines = "";
      for (let i = 0; i < logCount; i++) lines += `${log[(logNext - logCount + i + FEED_LOG) % FEED_LOG]}\n`;
      logEl.textContent = lines || "no events yet";
    };
    const open = () => {
      el.hidden = false;
      dirty = true;
      render();
      unsubscribe = mempool.subscribe((e) => push(describe(e)));
      timer = window.setInterval(render, FEED_TICK);
    };
    const close = () => {
      el.hidden = true;
      window.clearInterval(timer);
      timer = 0;
      if (unsubscribe) unsubscribe();
      unsubscribe = null;
    };
    const toggle = () => (el.hidden ? open() : close());
    document.getElementById("feed-debug-close").addEventListener("click", close);
    return { toggle, close, get open() { return !el.hidden; }, get logged() { return logCount; } };
  })();
  const housekeepTimer = window.setInterval(housekeep, 6e4);
  // EntropyLab currently lives in its island cave; retain the isolated scene for debug checks only.
  // The character studio also opens directly for same-origin wardrobe saves.
  // The address chooses the destination, including home. Only the arriving scene may restore a spot.
  // A chat tab requests the visitor's last valid place. The destination scene validates the actual feet.
  const returning = BL.visitSpot.fromChat ? BL.visitSpot.resume() : null;
  const routed = router.current() || (returning && BL.routes.list.find((entry) =>
    Object.hasOwn(scenes, entry.scene) && entry.scene === returning.scene && (entry.place || "") === returning.place));
  const requestedScene = (routed && routed.scene) || params.get("scene") || (WIP !== "1" ? WIP : null);
  const sceneId = requestedScene === "race" && !RALLY_TEST ? "arcade" : requestedScene === "lab" && !DEBUG ? null : requestedScene;
  // Building the first scene holds the main thread with nothing painted yet.
  // Run boot from a task after the first frame so the leaf curtain is on screen, not the previous page.
  let destroyed = false;
  const bootBuildController = new AbortController();
  // Asked where `npm run site` packaged the terrain Worker; its description names this build.
  const terrainController = TERRAIN_CACHE ? new AbortController() : null;
  // Its chunk downloads beside the account lookup and the first frame, not after them; boot's own load below takes
  // the same request, or retries a failed one.
  const ISLAND_FIRST = ["hub", "drop", "orbit"].includes(Object.hasOwn(scenes, sceneId) ? sceneId : Object.keys(scenes)[0]);
  if (terrainController && ISLAND_FIRST) window.BL.deferred.load("terrain-cache")?.catch(() => {});
  const boot = async () => {
    // Terrain and static buildings have no account state. Start them during
    // /api/me, keeping every character, donation and visit behind the join.
    if (destroyed) return;
    const constructionCPU = window.BL.buildTasks.cpu;
    let first = Object.hasOwn(scenes, sceneId) ? scenes[sceneId] : scenes[Object.keys(scenes)[0]], place = routed && routed.place;
    if (!DEBUG && BL.arcadeCabinets.get(first.id)) { place = `cabinet:${first.id}`; first = scenes.arcade; }
    let terrainFill = null, terrainOptions;
    if (terrainController && ISLAND_FIRST) {
      try {
        const ready = window.BL.deferred.load("terrain-cache"); if (ready) await ready;
        terrainOptions = window.BL.caves.islandOptions();
        await BL.terrainCache.prepare(terrainOptions, first.id, terrainController.signal);
        // On a cold hub visit the Worker can build the ground while this
        // thread prepares the other islands, collision trees and costumes.
        if (TERRAIN_WORKER && first === scenes.hub && ctx.renderer.kind === "webgl2" && BL.terrainCache.stats.lastSource === "miss") {
          terrainFill = BL.terrainCache.fill(terrainController.signal)?.then(() => true, () => false);
        }
      } catch { /* A rejected opt-in build uses the ordinary path unless this page was destroyed. */ }
      if (destroyed) { models.release(first.id, []); return; }
    }
    let builtLandscape = false;
    if (first === scenes.hub && first.landscapeSteps) {
      try {
        mark("landscape-start");
        await BL.buildTasks.run(first.landscapeSteps(ctx, !!terrainFill), first.id, bootBuildController.signal, first.collectsLoad);
        mark("landscape-ready");
        builtLandscape = true;
      } catch (error) {
        BL.terrainCache?.discard?.();
        models.release(first.id, []);
        if (!destroyed) { failBootDonations(); entryFailed(null, error); }
        return;
      }
    }
    await accountReady;
    if (destroyed) { models.release(first.id, []); return; }
    if (!DEBUG) world.pilot = net.prepareLocalCharacter().handle;
    // A casino chair kept since the visitor's last page went brings them back to it, unless they asked for another place.
    if (!DEBUG && !window.BL.visitSpot.fromChat && !params.has("view") && (first === scenes.hub && !place || first === scenes.poker) && window.BL.heldSeat.back()) {
      if (!KEEP_HUB) models.release("hub", ["poker"]);
      first = scenes.poker; place = null;
    }
    if (first === scenes.hub && !place && !params.has("view") && !params.has("signin")) ctx.arrival = arrival;
    else arrival.stop();
    if (first.prepare) {
      try {
        const redirect = await window.BL.buildTasks.measure(() => models.withScope(first.id, () => first.prepare(place, { ...ctx, signal: bootBuildController.signal }, first.id)));
        if (redirect) ({ next: first, place } = landing({ redirect }));
      } catch {
        models.release(first.id, []);
        if (destroyed) return;
        first = scenes[Object.keys(scenes)[0]];
        place = null;
        window.BL.hud.toast("That place could not be opened · here is the island");
      }
      if (destroyed) { models.release(first.id, []); return; }
    }
    const bootFailed = (error) => { failBootDonations(); entryFailed(null, error); };
    if (first.buildSteps) {
      try {
        const steps = window.BL.buildTasks.measure(() => models.withScope(first.id, () => first.buildSteps({ ...ctx, place, builtLandscape, signal: bootBuildController.signal })));
        await window.BL.buildTasks.run(steps, first.id, bootBuildController.signal, first.collectsLoad);
        if (terrainFill && first === scenes.hub) {
          // The Worker has been building since before the landscape, so what is left of its build is shorter than
          // starting the same island again here. A failure answers at once; only a stalled Worker costs the whole wait,
          // and its late fill is useful next time but cannot replace the live map.
          let timer;
          const stored = await Promise.race([terrainFill, new Promise(resolve => {
            timer = setTimeout(() => resolve(false), 8000);
          })]);
          clearTimeout(timer);
          if (stored && !destroyed) await BL.terrainCache.prepare(terrainOptions, first.id, terrainController.signal);
          BL.terrainCache.discard?.();
          if (!BL.terrain.hasIsland(terrainOptions)) {
            await BL.buildTasks.run(BL.terrain.islandSteps(terrainOptions), first.id, bootBuildController.signal, first.collectsLoad);
          }
        }
      } catch (error) {
        BL.terrainCache?.discard?.();
        models.release(first.id, []);
        if (destroyed) return;
        if (first.id === Object.keys(scenes)[0]) { bootFailed(error); return; }
        first = scenes[Object.keys(scenes)[0]];
        place = null;
        window.BL.hud.toast("That place could not be opened · here is the island");
      }
      if (destroyed) { models.release(first.id, []); return; }
    }
    if (first.collectsLoad) {
      await window.BL.buildTasks.settle();
      if (destroyed) { models.release(first.id, []); return; }
    }
    let uploadCPU = 0;
    if (first.enterSteps) {
      // Boot gives the event loop the same responsive construction path as a scene swap. Scenes without steps keep
      // their ordinary enter; GPU upload timing stays out of `bootCPU`.
      try {
        holdInput(true);
        const retainedTime = arriving(first, place);
        const steps = models.withScope(first.id, () => first.enterSteps(ctx, true));
        const step = window.BL.buildTasks.measure(() => models.withScope(first.id, () => steps.next()));
        const finish = () => window.BL.buildTasks.measure(() => { arrived(first, place, retainedTime); finishBootDonations(); });
        if (step.done && !first.prepareEntryGeometrySteps) finish();
        else {
          active = null;
          if (!step.done) await BL.buildTasks.run(steps, first.id, bootBuildController.signal, first.collectsLoad);
          const beforeUpload = BL.buildTasks.cpu;
          const uploads = (function* () {
            yield;
            const slice = { until: performance.now() + BL.buildTasks.SLICE_MS / 2, work: 0 };
            yield* renderer.prepareSteps(first.root, first.renderOpts?.meshRigs === true, slice, first.renderOpts?.crowdBatches);
            if (first.prepareEntryGeometrySteps) yield* first.prepareEntryGeometrySteps(slice);
          })();
          await BL.buildTasks.run(uploads, first.id, bootBuildController.signal, first.collectsLoad);
          uploadCPU = BL.buildTasks.cpu - beforeUpload;
          finish();
        }
      } catch (error) {
        if (destroyed) { models.release(first.id, []); return; }
        bootFailed(error); return;
      }
    } else {
      try { window.BL.buildTasks.measure(() => { enter(first, place); finishBootDonations(); }); }
      catch (error) {
        if (destroyed) { models.release(first.id, []); return; }
        bootFailed(error); return;
      }
      // Its meshes too, in slices behind the curtain, so the first frame does not build every one of them at once.
      // Out of the boot measure as before, when that first frame built them unmeasured.
      const beforeUpload = window.BL.buildTasks.cpu;
      try {
        holdInput(true);
        const uploads = (function* () {
          // The lab creates its live crew synchronously. Give uploads a fresh budget.
          if (first.id === "lab") yield;
          yield* renderer.prepareSteps(first.root, activeMeshRigs, { until: performance.now() + window.BL.buildTasks.SLICE_MS / 2 }, first.renderOpts?.crowdBatches);
        })();
        await window.BL.buildTasks.run(uploads, first.id, bootBuildController.signal, first.collectsLoad);
        holdInput(false);
      } catch (error) {
        if (destroyed) { models.release(first.id, []); return; }
        bootFailed(error); return;
      }
      uploadCPU = window.BL.buildTasks.cpu - beforeUpload;
    }
    mark("core-ready");
    mark("ready");
    // Counts a restored island as the build it replaced, so cached and cold boots compare.
    bootCPU = window.BL.buildTasks.cpu - constructionCPU - uploadCPU + (window.BL.terrainCache?.stats.credit || 0);
    raf = window.requestAnimationFrame(frame);
    // Size the arriving room's radar before the first draw. Showing it forces
    // layout of the whole HUD, which would otherwise block the first frame.
    if (first.id === "arcade" || first.id === "poker" || first.id === "factory" || first.id === "dsb") {
      try { minimap.update(performance.now(), true); }
      catch (error) { reportError(error); }
    }
    saveTerrain();
  };
  // An island built on this page is stored at idle, never during a transition, for the next boot or the hub's return.
  // True when that will happen.
  const saveTerrain = () => {
    if (!TERRAIN_CACHE || !BL.terrainWorker) return false;
    const idle = typeof window.requestIdleCallback === "function";
    const start = () => {
      if (destroyed) return;
      if (transition) { schedule(); return; }
      BL.terrainCache?.save(BL.caves.islandOptions())?.catch(() => {});
    };
    const schedule = () => (idle ? window.requestIdleCallback(start, { timeout: 2000 }) : window.setTimeout(start, 1000));
    schedule();
    return true;
  };
  // The outlines' walls are often built after the first picture, so they say when they wait to be saved; so does the
  // tree of the ground.
  BL.rockGuides.onBuilt = BL.characterVisibility.ground.onBuilt = saveTerrain;
  window.requestAnimationFrame(() => window.setTimeout(() => boot().finally(() => BL.terrainCache?.discard?.()), 0));
  if (DEBUG) {
    const ooga = {
      game,
      cabinet: cabinetView,
      notifications: notificationBell,
      menu: gameMenu,
      renderer,
      startLevel: START_BANANAS,
      pulse,
      get bootCPU() { return bootCPU; },
      hubPolicy: ctx.hubPolicy,
      project: renderer.project,
      housekeep,
      go,
      mempool,
      feedPanel,
      // Whole frames at a fixed step without waiting on the display: a check runs seconds of play in little wall time.
      advance: (seconds, dt = 1 / 60) => {
        for (let n = Math.round(seconds / dt); n > 0; n--) {
          renderedFrames++;
          step(dt, performance.now());
        }
        lastTime = performance.now();
      },
      // Null while a scene enters in slices: the departed one has gone and the next has not arrived.
      get scene() {
        return active ? active.id : null;
      },
      get transitioning() {
        return transition !== null || !!cabinetView.held;
      },
      get fade() {
        return fade;
      },
      get input() {
        return active && active.input;
      },
      get renderedFrames() {
        return renderedFrames;
      },
      get frameInterval() {
        return frameInterval();
      },
      get fpsCap() {
        return frameCap();
      },
      get mirror() {
        return renderer.mirror;
      },
      get timing() {
        return Object.fromEntries(performance.getEntriesByType("mark").filter((m) => m.name.startsWith("ooga:")).map((m) => [m.name.slice(5), Math.round(m.startTime)]));
      },
      stats: () => ({ ...(active ? active.stats() : {}), gl: renderer.stats || null, dom: document.getElementsByTagName("*").length }),
      get level() {
        return world.level;
      }
    };
    for (const key of ["slots", "drops", "core", "shell", "delivery", "spillEffect", "cavemen", "lab", "headquarters", "hud", "demoTip", "setPileLevel", "refreshStates", "trimPool", "shown", "island", "mouths", "labels", "camera", "cameraCave", "crew", "fx", "controls", "props", "altar", "path", "scenery", "jetpack", "magazine", "mirrorCave", "matrixCave", "matrixGate", "pilot", "renderOpts", "lamps", "lighting", "fireSeats", "critters", "storm", "daylight", "setHour", "track", "racers", "items", "race", "audio", "weather", "drop", "diver", "plane", "course", "jumbotron", "repoIsland", "physics", "fireworks", "fireworksPending", "orbit", "flight", "site", "agent", "poolIsland", "mine", "block", "dsb", "clankers", "clankerPlay", "factory", "hangar", "cleanroom", "bifrost", "arcade", "carnival", "npcSync", "footsteps", "timechain", "deep", "studio", "raid", "secretPortal", "halloween" /* HALLOWEEN */]) {
      Object.defineProperty(ooga, key, { get: () => active && active.debug && active.debug[key], enumerable: true });
    }
    ooga.minimap = minimap;
    window.__ooga = ooga;
  }
  const destroy = () => {
    window.BL.arcadeLive.dispose();
    cabinetView.dispose();
    arrival.stop();
    pulse.clear();
    BL.destinationMap.dispose();
    minimap.dispose();
    controlsHelp.dispose();
    destroyed = true;
    bootBuildController.abort();
    transition?.controller.abort();
    // A scene entering in slices stops at its next slice; the page is going, so nothing of it is entered.
    if (transition && transition.entering) visitController.abort();
    terrainController?.abort();
    window.cancelAnimationFrame(raf);
    window.clearInterval(housekeepTimer);
    stopWalkRestore();
    parked.clear();
    overlayObserver.disconnect();
    if (unsubscribeDonations) unsubscribeDonations();
    unsubscribeBlockFeed();
    unsubscribeBlockHeight();
    feedPanel.close();
    window.BL.donationPopup.dispose();
    router.dispose();
    mempool.dispose();
    chain.dispose();
    unsubscribeOogatron();
    window.BL.oogatronLive.dispose();
    unsubscribeAccount();
    unsubscribeScope();
    unsubscribeVersion();
    outdoorBridge.dispose();
    voiceHandoff.dispose();
    unsubscribeVoice();
    unsubscribeRosterMarks();
    unsubscribeVoiceMarks();
    unsubscribeVoiceLevels();
    for (const off of micSubscriptions) off();
    window.BL.voice.dispose();
    window.BL.highscores.dispose();
    unsubscribeChair(); chairButtons[0].removeEventListener("click", inspectChair); chairButtons[1].removeEventListener("click", dismissChair); dismissChair();
    net.dispose();
    offSound(); soundPanel.dispose(); notificationBell.dispose(); gameMenu.dispose();
    window.removeEventListener("keydown", onVoiceMuteKey, true);
    offPad();
    padSettings.dispose();
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", clearRightShift);
    window.removeEventListener("blur", clearRightShift);
    for (const type of HELD_EVENTS) window.removeEventListener(type, heldEvent, true);
    document.removeEventListener("sheetchange", holdSheets);
    document.removeEventListener("pointerdown", focusWorld, true);
    document.removeEventListener("visibilitychange", onVisibility);
    stopHidden();
    window.removeEventListener("online", checkVersion);
    positionDebug.removeEventListener("click", copyPositionDebug);
    try {
      BL.petPresence.leave();
      if (active) active.leave(true);
      if (scenes.hub.retained) scenes.hub.leave(true);
    }
    finally { if (visitController) visitController.abort(); renderer.dispose(); }
  };
  window.addEventListener("pagehide", (e) => {
    if (!e.persisted) destroy();
  });
})();
