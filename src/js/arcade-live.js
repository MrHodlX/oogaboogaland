// The guide marks live machines. The visitor stays in the hall, looking through their own camera.
// Only video cabinets use images. The midway sends local transforms for the parts of the machine.
(() => {
  "use strict";
  const BL = window.BL, program = BL.arcadeProgram;
  const $ = id => document.getElementById(id);
  const dialog = $("arcade-channel"), heading = $("arcade-channel-title"), place = $("arcade-channel-place");
  const browse = $("arcade-browse"), catalog = $("arcade-catalog"), streams = $("arcade-streams"), how = $("arcade-how");
  const count = $("arcade-count");
  const endButton = $("arcade-end"), endDialog = $("arcade-end-dialog");
  // Fixed results keep their sprite. The shared midway card changes it on entry to a machine.
  const artwork = id => ($(id + "-intro")?.querySelector(".game-intro-coin") || $(id + "-coin").content.firstElementChild).cloneNode(true);
  for (const slot of document.querySelectorAll("[data-result-art]")) slot.append(artwork(slot.dataset.resultArt));
  let playable = null;
  const filters = Array.from(browse.querySelectorAll("nav button")), rows = new Map();
  const listeners = new AbortController(), options = { signal: listeners.signal };
  const empty = [], glass = BL.arcadeGlass;
  let displays = 0;
  let scene = null, game = null, link = null, owner = null, current = null, announced = null, offered = false;
  let list = empty, mine = null, due = 0, beat = 0, pending = null, held = null, filter = "All";
  const sample = { run: 0, score: 0 };
  const motion = { t: "pieces", run: 0, pieces: null };
  let density = 1;
  let paint = null, reader = null, sending = null, lastState = "", target = null;

  const element = (tag, value) => {
    const el = document.createElement(tag);
    if (value) el.textContent = value;
    return el;
  };
  const station = s => {
    const entry = program.byId.get(s.game);
    return entry.name + (entry.copies > 1 ? " · #" + (s.slot + 1) : "");
  };
  const addCatalog = () => {
    for (const g of program.games) {
      const item = element("button"), label = element("span"), detail = element("small", g.where);
      item.type = "button"; item.className = "menu-button"; item.dataset.group = g.group;
      const intro = $(g.id + "-intro");
      const art = intro?.querySelector(".game-intro-coin")?.cloneNode(true);
      if (art) {
        art.removeAttribute("id"); art.removeAttribute("class"); item.append(art);
      } else item.append(element("span", g.id === "ghost" ? "☾" : g.id === "wheel" ? "✹" : "☁"));
      label.append(element("strong", g.name), detail);
      item.append(label);
      item.addEventListener("click", () => {
        if (scene?.id !== "arcade") return;
        target = target === g ? null : g;
        scene.guideTo(target?.id);
        close();
      }, options);
      catalog.append(item); rows.set(g, item);
    }
  };
  const guide = () => {
    if (!dialog.open) return;
    if (!rows.size) addCatalog();
    const inHall = scene?.id === "arcade" && !current;
    const tickets = scene.arcadeTickets ?? game.state.arcade.tickets;
    const balance = BL.game.formatLarge(tickets);
    place.textContent = "Ooga Arcade · " + balance + (tickets === 1 ? " ticket" : " tickets");
    for (const [g, item] of rows) {
      item.hidden = filter !== "All" && g.group !== filter;
      item.disabled = !inHall;
      item.setAttribute("aria-pressed", String(target === g));
    }
    how.textContent = (inHall ? "Pick a game to mark its location." : "Walk into Ooga Arcade to find a game.") +
      (link?.state === "live" ? " Walk up to see live play." : " Live play requires a connection and sign-in.");
    // Keep keyboard focus and scroll when the directory refreshes.
    const old = new Map(Array.from(streams.children, b => [b.dataset.id, b]));
    for (const s of list) {
      if (s.id === link?.id || filter !== "All" && filter !== program.byId.get(s.game).group) continue;
      const id = String(s.id);
      let b = old.get(id);
      if (!b) {
        b = element("button"); b.type = "button"; b.className = "menu-button"; b.dataset.id = id;
        b.append(element("b", "LIVE"), element("span"), element("strong"));
        streams.append(b);
      }
      b.children[1].textContent = station(s) + " · " + s.name;
      b.disabled = !inHall;
      b.children[2].textContent = inHall ? "Find ›" : program.byId.get(s.game).where;
      old.delete(id);
    }
    for (const b of old.values()) b.remove();
  };
  const received = ({ s }) => {
    if (!link) return;
    list = s.list;
    mine = list.find(row => row.id === link.id) || null;
    displays = s.screens || 0;
    count.hidden = !list.length;
    count.textContent = list.length ? " · " + list.length + " live" : "";
    guide();
  };
  const clear = () => {
    glass.clear(null); displays = 0;
    list = empty; mine = null; count.hidden = true;
    announced = sending = null; beat = due = 0;
  };
  const disconnect = () => {
    if (link) link.close();
    link = owner = null; lastState = ""; clear();
  };
  const connect = () => {
    if (link || !BL.gameNet.offers(program.kind)) return;
    owner = BL.net.state.me.id;
    link = BL.gameNet.open(program.kind, program.venue, { state: received, relay: glass.picture, keep: () => !!current });
  };
  const hold = () => {
    if (scene.controlsHelpHold) { held = scene; held.controlsHelpHold(true); }
    BL.controls.resetAll();
  };
  const close = () => {
    if (dialog.open) { dialog.close(); streams.replaceChildren(); }
    if (endDialog.open) { endDialog.close(); endButton.blur(); }
    if (held) held.controlsHelpHold(false);
    BL.controls.resetAll();
    held = null;
  };
  // A machine can still be showing results to passersby after its controls have stopped.
  // Keep the exit tied to the local player, including offline runs and the two games in the hall.
  const playerGame = () => scene.arcadeEnd ? scene.arcadeSetup || scene.arcadeShow : null;
  const setPlayable = id => {
    if (playable === id) return;
    if (endDialog.open) close();
    playable = id;
    endButton.hidden = !id;
  };
  endButton.addEventListener("click", () => {
    if (!playable || playerGame() !== playable || dialog.open) return;
    const entry = program.byId.get(playable);
    endDialog.dataset.game = playable;
    $("arcade-end-place").textContent = playable === "hockey" ? "Table " + (scene.arcadeSlot + 1) :
      entry.group === "Retro" ? "Retro cabinet" : entry.group === "Stage" ? "Main stage" :
      entry.group === "Beyond" ? "Ooga Arcade" : entry.copies > 1 ? "Midway · Machine " + (scene.arcadeSlot + 1) : "Midway";
    BL.signGlyphs.letter($("arcade-end-title").firstElementChild, "End " + entry.name + "?");
    $("arcade-end-art").replaceChildren(artwork(playable));
    $("arcade-end-note").textContent = scene.arcadeEndNote || (scene.arcadeSetup
      ? "Leave before starting this run?" : "You’ll leave this game and give up your current run.");
    hold();
    endDialog.showModal();
  }, options);
  $("arcade-keep").addEventListener("click", close, options);
  $("arcade-confirm").addEventListener("click", () => {
    if (!endDialog.open) return;
    close();
    if (playable && playerGame() === playable) scene.arcadeEnd();
  }, options);
  const open = () => {
    if (!scene || dialog.open || endDialog.open) return;
    hold();
    connect();
    heading.textContent = "Game guide";
    dialog.showModal();
    guide();
  };
  for (const b of filters) b.addEventListener("click", () => {
    filter = b.textContent;
    for (const f of filters) f.setAttribute("aria-pressed", String(f === b));
    browse.querySelector(".slab").scrollTop = 0;
    guide();
  }, options);
  streams.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || scene.id !== "arcade") return;
    const row = list.find(s => s.id === Number(b.dataset.id));
    if (!row) return;
    target = program.byId.get(row.game);
    scene.guideTo(row.game, row.slot);
    close();
  }, options);
  for (const panel of [dialog, endDialog]) {
    panel.querySelector(".modal-close").addEventListener("click", close, options);
    panel.addEventListener("cancel", e => { e.preventDefault(); close(); }, options);
    panel.addEventListener("close", () => { if (!dialog.open && !endDialog.open && held) close(); }, options);
    panel.addEventListener("click", e => {
      if (e.target !== panel) return;
      const r = panel.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    }, options);
  }

  // Encode one reduced picture at a time, only on demand. Refuse stale async results across a
  // transition, a reconnect or a new run. No framebuffer reads in the ordinary animation loop.
  const deliver = () => {
    const job = pending;
    pending = null;
    if (!job || !reader.result || job !== sending || job.run !== mine?.run || !displays || document.hidden) return;
    if (!link || link.buffered) return;
    // Browsers can attach a display colour profile or EXIF even to a new canvas.
    // Discard application segments before the frame ever leaves the device.
    const bytes = new Uint8Array(reader.result);
    if (bytes[0] !== 255 || bytes[1] !== 216) return;
    let i = 2;
    while (bytes[i] === 255 && bytes[i + 1] >= 224 && bytes[i + 1] <= 239) {
      i += 2 + bytes[i + 2] * 256 + bytes[i + 3];
    }
    if (i >= bytes.length || bytes[i] !== 255) return;
    bytes[i - 2] = 255; bytes[i - 1] = 216;
    const data = btoa(String.fromCharCode.apply(null, bytes.subarray(i - 2)));
    link.send({ t: "picture", run: job.run, score: job.score, data });
  };
  const encoded = blob => {
    if (!blob || pending !== sending) { pending = null; return; }
    if (blob.size > program.maxBytes) {
      // Busy playfields get a smaller sample instead of a permanently blank screen.
      density = Math.max(0.5, density * 0.8);
      pending = null;
      return;
    }
    reader.readAsArrayBuffer(blob);
  };
  const capture = (source, points) => {
    if (!paint) {
      paint = document.createElement("canvas").getContext("2d", { alpha: false });
      reader = new FileReader(); reader.onloadend = deliver;
    }
    const scale = density * Math.min(480 / Math.max(source.width, source.height), 360 / Math.min(source.width, source.height),
      Math.sqrt(129600 / (source.width * source.height)));
    const w = Math.max(1, Math.floor(source.width * scale)), h = Math.max(1, Math.floor(source.height * scale));
    if (paint.canvas.width !== w || paint.canvas.height !== h) { paint.canvas.width = w; paint.canvas.height = h; }
    paint.imageSmoothingEnabled = source.width > w;
    paint.drawImage(source, 0, 0, w, h);
    sample.run = mine.run;
    sample.score = Number.isFinite(points) && points >= 0 && points <= 1e10 ? Math.round(points) : -1;
    pending = sending = sample;
    paint.canvas.toBlob(encoded, "image/jpeg", 0.7);
  };
  const stop = () => {
    if (announced) link?.send({ t: "stop" });
    current = announced = sending = mine = null;
    displays = 0; beat = due = 0; density = 1;
  };
  const depart = () => {
    glass.clear(link);
    setPlayable(null);
    if (dialog.open) close();
    stop();
    scene = game = target = null;
  };
  const frame = (active, canvas, state, drawn, now, intro) => {
    scene = active; game = state;
    const online = BL.gameNet.offers(program.kind);
    if (offered !== online) { offered = online; document.body.toggleAttribute("data-arcade-live", offered); }
    const next = active.arcadeShow || null;
    setPlayable(intro ? null : playerGame());
    if (current !== next) { stop(); current = next; }
    if (link && (owner !== BL.net.state.me?.id || !online)) { if (dialog.open) close(); disconnect(); }
    if (!current && active.id !== "arcade" && !glass.near(active) && !dialog.open && !(link && program.byId.has(active.id))) {
      if (link) disconnect();
      return;
    }
    if (document.hidden) return;
    connect();
    if (!link) return;
    if (link.state !== lastState) {
      lastState = link.state;
      if (lastState !== "live") clear();
      guide();
    }
    if (lastState !== "live") return;
    glass.update(active, list, link, now);
    if (!current || !drawn) return;
    if (now >= beat) {
      beat = now + 4000;
      if (link.send({ t: "play", game: current, slot: active.arcadeSlot || 0 })) announced = current;
    }
    if (now < due || !displays || mine?.game !== current || pending || link.buffered) return;
    due = now + program.interval;
    const feed = program.byId.get(current).feed;
    if (feed === "pieces") {
      motion.run = mine.run;
      motion.pieces = active.arcadeExhibit.capture();
      link.send(motion);
    } else if (feed === "picture") capture(active.arcadeScreen || canvas, active.arcadeScore);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { glass.clear(link); stop(); }
  }, options);
  BL.arcadeLive = { open, frame, depart, artwork, get browsing() { return dialog.open || endDialog.open; }, get shows() { return list; },
    reached() { target = null; },
    dispose() { depart(); disconnect(); listeners.abort(); paint = null; }
  };
})();
