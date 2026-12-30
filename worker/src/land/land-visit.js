// Only the staging Worker includes this parser-blocking script, before the
// ordinary page boots. Let the route, assets and renderer start in ₿IFRÖST.
(() => {
  "use strict";
  /* LAND_WIRE */
  const release = document.currentScript.dataset;
  const until = Number(release.until) * 1000;
  const path = "/x/breakwater", origin = "https://breakwater-staging.wickedsmartbitcoin.workers.dev";
  if (location.pathname !== path || !/^[a-f0-9]{64}$/.test(release.release) || !Number.isSafeInteger(until)) return;
  const destination = { id: "breakwater", path, origin, file: "land-breakwater-" + release.release + ".html" };
  history.replaceState(history.state, "", "/bifrost");

  function element(parent, tag, id, text, style) {
    const node = document.createElement(tag);
    if (id) node.id = id;
    if (style) node.className = style;
    if (text) node.textContent = text;
    parent.append(node);
    return node;
  }

  // Only accept the matching, current public body. A shaped default still
  // carries the owner's handle when there is no publication.
  function bodyOf(BL, handle) {
    const row = BL.characters.get(handle);
    if (!row || row.filtered || row.withdrawn || row.handle !== handle || BL.characters.visibility?.blocked(handle) ||
        BL.net.ownCharacter()?.handle !== handle) throw Error("Unavailable Ooga");
    const baked = row.baked;
    if (!baked) return { digest: null, bytes: null, defaultOoga: { handle, github: row.github || handle } };
    if (baked.character?.handle !== handle || BL.characterBaked.validate(baked)) throw Error("Unavailable body");
    const text = JSON.stringify(baked), bytes = new TextEncoder().encode(text), digest = BL.lifehash.hash(text);
    if (bytes.length > BL.characterBaked.LIMITS.bytes || (row.digest && digest !== row.digest)) throw Error("Body changed");
    return { bytes, digest };
  }

  function visit(BL, pilot) {
    const handle = pilot?.player?.traits.name, account = BL.net.state.me?.id;
    if (!account || !handle || BL.net.ownCharacter()?.handle !== handle || Date.now() >= until) {
      BL.hud.toast("Open Breakwater with your own Ooga during the test window.");
      return;
    }
    history.replaceState(history.state, "", path);
    const events = new AbortController(), { signal } = events;
    const { grant, post } = landTravelClient(destination, "/api/land-travel/", "same-origin", events);
    const view = oogaView(pilot), zone = BL.net.state.zone;
    const consent = element(document.body, "dialog", "land-consent", "", "modal");
    consent.setAttribute("aria-labelledby", "land-title");
    const head = element(consent, "div", "", "", "panel-head");
    element(head, "h2", "land-title", "Visit Breakwater?");
    const cancel = element(head, "button", "", "×", "modal-close");
    cancel.setAttribute("aria-label", "Cancel visit");
    const slab = element(consent, "div", "", "", "slab");
    element(slab, "p", "", "A private staging pilot by w-s-bitcoin. Explore the coast, ring the pier bell and fly to the islands.");
    element(slab, "p", "", "Share your public Ooga, name, gear, active pet and a temporary visitor ID with Breakwater. Your look updates as you play.");
    const choice = element(slab, "label", "land-sharing");
    const shared = element(choice, "input", "land-shared");
    shared.type = "checkbox";
    element(choice, "span", "", "Join the shared room. Other invited players can see your Ooga, movement and actions.");
    const notice = element(consent, "p", "land-notice", "Visiting as " + handle);
    notice.setAttribute("role", "status");
    const buttons = element(consent, "div", "land-options");
    const enter = element(buttons, "button", "", "Visit as my Ooga", "menu-button primary");
    const stay = element(buttons, "button", "", "Stay in ₿IFRÖST", "menu-button");
    const dialog = element(document.body, "dialog", "land-visit");
    dialog.setAttribute("aria-label", "Breakwater");
    const loading = element(dialog, "p", "land-loading", "Crossing to Breakwater…");
    loading.setAttribute("role", "status");
    const back = element(dialog, "button", "land-back", "← ₿IFRÖST", "menu-button");
    let frame, port, stopRoom, unmute, timer, closing, sequence = 0, current, applied = false;
    const active = () => !signal.aborted && BL.net.state.me?.id === account &&
      BL.net.ownCharacter()?.handle === handle && Date.now() < until;
    function close(state, message) {
      if (signal.aborted) return;
      events.abort();
      clearTimeout(timer);
      clearTimeout(deadline);
      stopRoom?.();
      port?.close();
      frame?.remove();
      dialog.close();
      dialog.remove();
      consent.close();
      consent.remove();
      BL.landHost = null;
      unmute?.();
      if (frame) BL.net.setZone(zone);
      if (location.pathname === path) history.replaceState(history.state, "", "/bifrost");
      pilot.setActive(true);
      if (!adoptOogaView(pilot, state)) adoptOogaView(pilot, view);
      document.getElementById("scene").focus({ preventScroll: true });
      if (message) BL.hud.toast(message);
    }
    const failed = () => close(null, "Breakwater is unavailable. You’re back in ₿IFRÖST.");
    const deadline = setTimeout(failed, Math.min(until - Date.now(), 2147483647));
    const leave = () => {
      if (!applied || closing) return close();
      closing = true;
      port.postMessage({ op: "leave" });
      timer = setTimeout(() => close(), 500);
    };
    pilot.setActive(false);
    document.exitPointerLock?.();
    consent.oncancel = dialog.oncancel = e => { e.preventDefault(); leave(); };
    stay.onclick = cancel.onclick = back.onclick = leave;
    window.addEventListener("pagehide", () => close(), { signal });
    window.addEventListener("popstate", () => close(), { signal });
    const unaccount = BL.net.subscribe(() => { if (!active()) failed(); });
    signal.addEventListener("abort", unaccount, { once: true });
    // A hosted Ooga can still be using its temporary rig at first play.
    // Wait for the digest Core selected, while letting a real default in.
    const ready = () => {
      const row = BL.characters.get(handle);
      const loaded = row && !row.filtered && !row.withdrawn && (release.appearance === "default" ?
        !row.baked : row.baked && row.digest === release.appearance);
      enter.disabled = !loaded;
      notice.textContent = loaded ? "Visiting as " + handle : "Waiting for your Ooga…";
    };
    const unready = BL.characterLive.subscribe(name => { if (name === handle) ready(); });
    signal.addEventListener("abort", unready, { once: true });
    ready();
    timer = setTimeout(() => {
      if (enter.disabled) notice.textContent = "Your Ooga hasn’t loaded. Return to ₿IFRÖST or reload to try again.";
    }, 30000);
    consent.showModal();

    enter.onclick = async () => {
      unready();
      clearTimeout(timer);
      enter.disabled = shared.disabled = true;
      notice.textContent = "Checking your visit…";
      timer = setTimeout(failed, 15000);
      try {
        const body = bodyOf(BL, handle);
        const proof = await grant("request", body.digest);
        const { pass, ...arrival } = await post("exchange", proof);
        if (!active() || !/^[\w-]{43}$/.test(pass) || arrival.mode !== "account" || arrival.handle !== handle ||
            arrival.id !== destination.id || arrival.revision !== body.digest) return failed();
        clearTimeout(timer);
        timer = setTimeout(failed, 180000);
        consent.close();
        BL.landHost = { away: true };
        unmute = BL.sound.holdOutput();
        BL.net.setZone("none");
        frame = document.createElement("iframe");
        frame.title = "Breakwater";
        frame.sandbox = "allow-scripts allow-pointer-lock";
        frame.allow = "autoplay; camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; fullscreen 'none'";
        frame.credentialless = true;
        frame.referrerPolicy = "no-referrer";
        frame.src = origin + "/frame/" + pass;
        dialog.prepend(frame);
        dialog.showModal();
        window.addEventListener("message", e => {
          if (port || e.source !== frame.contentWindow || e.origin !== "null" || e.data !== "ooga.land.1" || e.ports.length !== 1) return;
          port = e.ports[0];
          const entry = { arrival, view, held: pilot.player.weapon.parked?.held, width: innerWidth, height: innerHeight };
          function update() {
            if (!active()) return failed();
            try {
              const row = BL.characters.get(handle), baked = row?.baked;
              if (!row || row.filtered || row.withdrawn || BL.characters.visibility?.blocked(handle)) return failed();
              if (!current || current.row !== row || current.baked !== baked || current.digest !== row?.digest) {
                const fresh = bodyOf(BL, handle);
                if (fresh.digest !== arrival.revision) return failed();
                current = { row, baked, digest: row.digest };
              }
              if (BL.equipment.state.supported !== false && !BL.equipment.state.loaded) return;
              const { selection, size, wardrobe, trip } = BL.equipment.state.record;
              const pet = BL.characterLive.pet(baked);
              const activePet = pet?.item === "custom" ? pet.species || "original" : null;
              const appearance = { equipment: { selection, size, wardrobe: BL.characterWardrobe.split(wardrobe, true) },
                movements: BL.characterLive.movements(baked) || null, away: trip > 0, outfit: null,
                pets: pet ? { format: 1, active: activePet, sizes: activePet ? { [activePet]: pet.size } : {} } : null };
              const packet = { sequence: ++sequence, appearance };
              if (sequence === 1) Object.assign(packet, body);
              port.postMessage({ op: "look", packet, entry: sequence === 1 ? entry : null });
            } catch { failed(); }
          }
          const unequip = BL.equipment.subscribe(update);
          const unlook = BL.characterLive.subscribe(name => { if (name === handle) update(); });
          signal.addEventListener("abort", () => { unequip(); unlook(); }, { once: true });
          window.addEventListener("resize", () => port.postMessage({ op: "resize", width: innerWidth, height: innerHeight }), { signal });
          // The iframe owns input while the chamber is covered. Solo players
          // and a lone room occupant send no regular poses, so also observe
          // transient browser activation. Never turn a heartbeat into input.
          let room, previous, lastInput = -Infinity;
          function activity() {
            const now = performance.now();
            if (now - lastInput < 1000 || document.hidden || !document.hasFocus()) return;
            lastInput = now;
            BL.net.wake();
          }
          const checkInput = setInterval(() => {
            if (document.activeElement !== frame || document.hidden || !document.hasFocus()) return;
            if (navigator.userActivation?.isActive) return activity();
            const pad = BL.gamepad.raw();
            if (pad && (pad.buttons.some(b => b.pressed) ||
                pad.mapping === "standard" && pad.axes.some(axis => Math.abs(axis) > 0.3))) activity();
          }, 1000);
          signal.addEventListener("abort", () => clearInterval(checkInput), { once: true });
          port.onmessage = ({ data }) => {
            if (data?.op === "return") return close(data.view);
            if (data?.op === "failed") return failed();
            if (closing) return;
            if (data?.op === "pose" && room) {
              const pose = data.data;
              if (!room.pose(pose)) return;
              if (previous && (pose[0] !== previous[0] || pose[2] !== previous[2] || pose[3] !== previous[3] ||
                  pose[4] !== previous[4] || pose[5] !== previous[5] || pose[6] !== previous[6])) activity();
              previous = pose;
              return;
            }
            if (data?.op === "action" && room?.action(data.self, data.data)) return activity();
            if (data?.op !== "applied" || data.sequence !== sequence || applied) return;
            applied = true;
            clearTimeout(timer);
            loading.hidden = true;
            frame.focus();
            if (shared.checked) {
              room = join(BL, handle, port, s => grant("room-request", body.digest, s), failed);
              stopRoom = room.stop;
            }
          };
          update();
        }, { signal });
      } catch { failed(); }
    };
  }

  // The trusted chamber owns the choice and both requests. The game does not
  // exist yet and never receives the verifier or the one-time code.
  function landTravelClient(destination,prefix,credentials,controller) {
    function base64(bytes) {
      return btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
    }
    async function post(op,data,signal=controller.signal) {
      const response=await fetch(prefix+op,{
        method:"POST",credentials,redirect:"error",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({...destination,...data}),signal});
      if (!response.ok) throw Object.assign(new Error("Visit declined"),{status:response.status});
      return response.json();
    }
    async function grant(op,revision,signal) {
      const verifier=base64(crypto.getRandomValues(new Uint8Array(32)));
      const challenge=base64(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))));
      const {code}=await post(op,{revision,challenge},signal);
      return {code,verifier};
    }
    return {post,grant};
  }

  // Only the familiar pilot preferences may come back. Ownership, ammunition,
  // permissions, world coordinates and the Ooga's identity stay with the host.
  function oogaView(pilot) {
    const state=pilot.viewState(), pet=pilot.player?.pet;
    if (state && pet?.drive) state.control=pet.mount ? "ride" : "drive";
    return state;
  }
  function adoptOogaView(pilot,state) {
    if (!state || !["orbit","first-person","shoulder","birds-eye"].includes(state.view)
      || typeof state.combat!=="boolean" || ![1,-1].includes(state.side)
      || ![state.pitch,state.relYaw,state.distance,state.height].every(Number.isFinite)
      || Math.abs(state.pitch)>Math.PI/2 || Math.abs(state.relYaw)>1000 || Math.abs(state.height)>1000
      || state.distance<=0 || state.distance>=1000) return false;
    const {view,combat,side,pitch,relYaw,distance,height}=state;
    if (!pilot.adopt({view,combat,side,pitch,relYaw,distance,height},false)) return false;
    // Native adopt deliberately keeps a first-person destination's heading.
    // A new instance still needs the visitor's vertical look.
    if (view==="first-person") pilot.orbit.pitch=pilot.orbit.tPitch=pitch;
    if (state.control==="drive" || state.control==="ride") pilot.beginPet?.(state.control==="drive");
    return true;
  }

  // The frame receives only public snapshots. The chamber owns both grants,
  // the websocket and the bounded retry schedule.
  function join(BL, handle, port, grant, failed) {
    let stopped = false, ws, controller, timer, beat, tries = 0, self, next = 0, last = 0;
    let peer, profile, pulse = 0;
    const send = message => {
      if (self && ws?.readyState === WebSocket.OPEN && ws.bufferedAmount < 8192) ws.send(JSON.stringify(message));
    };
    function clear() {
      clearTimeout(timer);
      clearInterval(beat);
      controller?.abort();
      if (ws) {
        ws.onmessage = ws.onclose = null;
        ws.close();
      }
      self = peer = profile = ws = null;
    }
    function retry() {
      clear();
      if (stopped) return;
      if (++tries > 4) return failed();
      port.postMessage({ op: "room", status: "reconnecting", players: [] });
      timer = setTimeout(connect, (500 + Math.random() * 1000) * 2 ** tries);
    }
    async function publish(msg, signal) {
      if (!peer || msg.id !== peer.id || BL.characters.visibility?.blocked(peer.handle)) return;
      const owner = peer;
      const latest = profile = msg;
      let bytes;
      try {
        if (msg.digest && !owner.loaded) bytes = await readBody(owner.handle, msg.digest, signal);
      } catch { bytes = null; }
      if (signal.aborted || peer !== owner || profile !== latest) return;
      owner.loaded = true;
      port.postMessage({ op: "peer", id: msg.id, appearance: msg.appearance, digest: msg.digest, bytes });
    }
    async function connect() {
      if (stopped) return;
      controller = new AbortController();
      const { signal } = controller;
      timer = setTimeout(retry, 12000);
      try {
        const { code, verifier } = await grant(signal);
        if (signal.aborted) return;
        ws = new WebSocket("wss://" + location.host + "/api/land-travel/room/breakwater",
          ["obl.land.v1", "code." + code, "proof." + verifier]);
        ws.onclose = e => {
          if (signal.aborted) return;
          if (e.code >= 4001 && e.code <= 4013) failed();
          else retry();
        };
        ws.onmessage = e => {
          if (signal.aborted) return;
          last = Date.now();
          if (e.data === "pong") return;
          if (typeof e.data !== "string" || e.data.length > 16384) return failed();
          let msg;
          try { msg = JSON.parse(e.data); } catch { return failed(); }
          if (msg?.type === "roster") {
            if (!Array.isArray(msg.players) || msg.players.length > 2 ||
                !msg.players.some(p => p.id === msg.self && p.handle === handle)) return failed();
            const players = msg.players.filter(p => p.id === msg.self || !BL.characters.visibility?.blocked(p.handle));
            const other = players.find(p => p.id !== msg.self);
            if (peer?.id !== other?.id) peer = other;
            if (!self) {
              clearTimeout(timer);
              tries = 0;
              beat = setInterval(() => {
                if (Date.now() - last >= 60000) return retry();
                if (ws.readyState === WebSocket.OPEN) ws.send("ping");
              }, 25000);
            }
            self = msg.self;
            port.postMessage({ op: "room", status: "joined", self, players, slot: msg.slot, flags: msg.flags });
          } else if (peer && msg?.id === peer.id) {
            if (msg.type === "profile") publish(msg, signal);
            if (msg.type === "pose") port.postMessage({ op: "pose", id: peer.id, data: msg.data });
            if (msg.type === "pulse") port.postMessage({ op: "pulse", id: peer.id, key: msg.key, value: msg.value });
          }
        };
      } catch (err) {
        if (signal.aborted) return;
        if (err.status === 401 || err.status === 403 || err.status === 404) failed();
        else retry();
      }
    }
    port.postMessage({ op: "room", status: "joining", players: [] });
    connect();
    return {
      stop() { stopped = true; clear(); },
      pose(data) {
        const now = performance.now();
        if (now < next || !validLandPose(data)) return;
        next = now + 48;
        send(data);
        return true;
      },
      action(id, data) {
        const now = performance.now();
        if (now < pulse || self !== id || !validLandAction(data)) return;
        pulse = now + 100;
        send(data);
        return true;
      }
    };

    async function readBody(handle,hash,signal) {
      if (typeof hash!=="string" || !/^[0-9a-f]{64}$/.test(hash)) return null;
      const reader=BL.characterBaked, baked=BL.characters.get(handle)?.baked;
      let text=baked && JSON.stringify(baked);
      if (!text || BL.lifehash.hash(text)!==hash) {
        const path="/api/characters/published/json/";
        const response=await fetch(path+hash,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),
          credentials:"same-origin",redirect:"error",headers:{accept:"application/json"}});
        if (!response.ok) return null;
        text=await reader.readText(response,reader.LIMITS.bytes);
      }
      const body=JSON.parse(text);
      if (body.character?.handle!==handle || reader.validate(body) || BL.lifehash.hash(JSON.stringify(body))!==hash) return null;
      return new TextEncoder().encode(text);
    }
  }

  const BL = window.BL = window.BL || {};
  BL.landHost = { playable: pilot => visit(BL, pilot) };
})();
