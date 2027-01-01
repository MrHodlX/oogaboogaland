// Only the reviewed route includes this parser-blocking script, before the
// ordinary page boots. Let the route, assets and renderer start in ₿IFRÖST.
(() => {
  "use strict";
  /* LAND_WIRE */
  const release = document.currentScript.dataset;
  // An old chamber may still have the previous script tag. Leave it in
  // ₿IFRÖST rather than constructing a visit with missing terms.
  if (!release.visit || !/^[a-f0-9]{64}$/.test(release.consent)) {
    history.replaceState(history.state, "", "/bifrost");
    return;
  }
  const info = JSON.parse(decodeURIComponent(release.visit));
  const persistent = info.voice === true && release.until === "0";
  const until = persistent ? Number.MAX_SAFE_INTEGER : Number(release.until) * 1000;
  const path = "/x/" + info.id, origin = release.origin;
  const sceneryBytes = Number(release.scenery);
  if (!origin || location.pathname !== path || !/^[a-f0-9]{64}$/.test(release.release) || !Number.isSafeInteger(until)) return;
  const destination = { id: info.id, path, origin, consent: release.consent,
    file: "land-" + info.id + "-" + release.release + ".html" };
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
      BL.hud.toast("Open " + info.name + " with your own Ooga during the invitation window.");
      return;
    }
    history.replaceState(history.state, "", path);
    const events = new AbortController(), { signal } = events;
    const { grant, post } = landTravelClient(destination, "/api/land-travel/", "same-origin", events);
    const view = oogaView(pilot), zone = BL.net.state.zone;
    const consent = element(document.body, "dialog", "land-consent", "", "modal");
    consent.setAttribute("aria-labelledby", "land-title");
    const head = element(consent, "div", "", "", "panel-head");
    element(head, "h2", "land-title", "Visit " + info.name + "?");
    const cancel = element(head, "button", "", "×", "modal-close");
    cancel.setAttribute("aria-label", "Cancel visit");
    const slab = element(consent, "div", "", "", "slab");
    element(slab, "p", "", info.description);
    element(slab, "p", "", info.disclosure);
    let shared;
    if (info.sharing) {
      const choice = element(slab, "label", "land-sharing");
      shared = element(choice, "input", "land-shared");
      shared.type = "checkbox";
      shared.autocomplete = "off";
      shared.checked = false;
      element(choice, "span", "", info.sharing);
    }
    const notice = element(consent, "p", "land-notice", "Visiting as " + handle);
    notice.setAttribute("role", "status");
    const buttons = element(consent, "div", "land-options");
    const enter = element(buttons, "button", "", "Visit as my Ooga", "menu-button primary");
    const stay = element(buttons, "button", "", "Stay in ₿IFRÖST", "menu-button");
    const dialog = element(document.body, "dialog", "land-visit");
    dialog.setAttribute("aria-label", info.name);
    const loading = element(dialog, "p", "land-loading", "Crossing to " + info.name + "…");
    loading.setAttribute("role", "status");
    const back = element(dialog, "button", "land-back", "← ₿IFRÖST", "menu-button");
    let frame, port, stopRoom, unmute, timer, closing, resumeVoice, sequence = 0, current, applied = false;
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
      if (resumeVoice && BL.net.state.me?.id === account && !BL.chatCall?.room) BL.voice.restart(true);
      if (location.pathname === path) history.replaceState(history.state, "", "/bifrost");
      pilot.setActive(true);
      if (!adoptOogaView(pilot, state)) adoptOogaView(pilot, view);
      document.getElementById("scene").focus({ preventScroll: true });
      if (message) BL.hud.toast(message);
    }
    const failed = () => close(null, info.name + " is unavailable. You’re back in ₿IFRÖST.");
    const deadline = persistent ? null : setTimeout(failed, Math.min(until - Date.now(), 2147483647));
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
      const joinRoom = shared?.checked === true;
      if (shared) shared.disabled = true;
      enter.disabled = true;
      notice.textContent = "Checking your visit…";
      timer = setTimeout(failed, 15000);
      try {
        const body = bodyOf(BL, handle);
        const proof = await grant("request", body.digest);
        const { pass, scenery, ...arrival } = await post("exchange", proof);
        if (!active() || (sceneryBytes && !/^[\w-]{43}$/.test(scenery)) || !/^[\w-]{43}$/.test(pass) || arrival.mode !== "account" || arrival.handle !== handle ||
            arrival.id !== destination.id || arrival.revision !== body.digest) return failed();
        clearTimeout(timer);
        timer = setTimeout(failed, 180000);
        consent.close();
        BL.landHost = { away: true };
        if (info.voice && BL.voice) {
          const voice = BL.voice.stats;
          resumeVoice = voice.enabled || voice.joining || voice.returning;
          if (resumeVoice || voice.micWanted || voice.preflight || voice.preflightPending) BL.voice.stop();
        }
        if (joinRoom && info.voice) {
          // Stop media and the room before the island clears its roster and
          // local mute lookups. Re-entry requires a fresh choice to share.
          const idle = on => {
            if (!on) return;
            resumeVoice = false;
            close(null, "Your shared visit ended while you were away.");
          };
          if (BL.net.idle) return idle(true);
          signal.addEventListener("abort", BL.net.subscribeIdle(idle), { once: true });
        }
        unmute = BL.sound.holdOutput();
        BL.net.setZone("none");
        frame = document.createElement("iframe");
        frame.title = info.name;
        frame.sandbox = "allow-scripts allow-pointer-lock";
        frame.allow = "autoplay; camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; fullscreen 'none'";
        frame.credentialless = true;
        frame.referrerPolicy = "no-referrer";
        frame.src = origin + "/frame/" + pass;
        dialog.prepend(frame);
        dialog.showModal();
        // Redeem both short-lived passes now. A slow frame load must not
        // exhaust the scenery pass before the bootstrap can open its port.
        const assets = sceneryBytes && fetch(origin + "/scenery/" + scenery, {
          credentials: "omit", redirect: "error", referrerPolicy: "no-referrer", signal
        }).catch(failed);
        // Stop even a solo game when its session or invitation is withdrawn.
        // Heartbeats never count as player input. Allow one transient outage.
        let checkTimer, misses = 0, transferring = false;
        const check = async () => {
          if (!active()) return failed();
          try {
            await post("check", { revision: body.digest }, landRequestSignal(signal, 8000));
            misses = 0;
          } catch (err) {
            if (signal.aborted) return;
            if ([401, 403, 404].includes(err.status) || ++misses > 1) return failed();
          }
          if (!signal.aborted) checkTimer = setTimeout(check, 15000);
        };
        checkTimer = setTimeout(check, 15000);
        signal.addEventListener("abort", () => clearTimeout(checkTimer), { once: true });
        window.addEventListener("message", e => {
          if (port || e.source !== frame.contentWindow || e.origin !== "null" || e.ports.length !== 1) return;
          if (e.data === "ooga.scenery.1" && sceneryBytes && !transferring) {
            transferring = true;
            sendScenery(e.ports[0], assets, signal, failed).catch(failed);
            return;
          }
          if (e.data !== "ooga.land.1") return;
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
            if (joinRoom) {
              room = join(BL, handle, port, s => grant("room-request", body.digest, s), failed, dialog, frame);
              stopRoom = room.stop;
            }
          };
          update();
        }, { signal });
      } catch { failed(); }
    };
  }

  // The sandbox never sees the scenery ticket or gains network access.
  // Transfer one chunk per acknowledgement, with a hard release size bound.
  async function sendScenery(port, assets, signal, failed) {
    signal.addEventListener("abort", () => port.close(), { once: true });
    const response = await assets;
    if (signal.aborted) return;
    if (!response.ok || !response.body) return failed();
    const reader = response.body.getReader();
    let remaining = sceneryBytes, busy = false;
    async function next() {
      if (busy || signal.aborted) return;
      busy = true;
      const { done, value } = await reader.read();
      if (signal.aborted) return;
      if (done) {
        if (remaining) return failed();
        port.postMessage(null);
        port.close();
        return;
      }
      remaining -= value.byteLength;
      if (remaining < 0) return failed();
      port.postMessage(value, [value.buffer]);
      busy = false;
    }
    port.onmessage = e => e.data === "next" ? next().catch(failed) : failed();
    await next();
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
  function join(BL, handle, port, grant, failed, dialog, frame) {
    let stopped = false, ws, controller, timer, beat, tries = 0, self, next = 0, last = 0;
    let pulse = 0;
    const peers = new Map();
    const voice = info.voice && landVoicePanel(BL, dialog, frame, peers, data => {
      if (!self || ws?.readyState !== WebSocket.OPEN) return;
      if (typeof data === "string" || ws.bufferedAmount < 8192) ws.send(data);
    });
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
      for (const peer of peers.values()) peer.body?.controller.abort();
      peers.clear();
      self = ws = null;
      voice?.reset();
    }
    function retry() {
      clear();
      if (stopped) return;
      if (++tries > 4) return failed();
      port.postMessage({ op: "room", status: "reconnecting", players: [] });
      timer = setTimeout(connect, (500 + Math.random() * 1000) * 2 ** tries);
    }
    async function connect() {
      if (stopped) return;
      controller = new AbortController();
      const { signal } = controller;
      timer = setTimeout(retry, 12000);
      try {
        const { code, verifier } = await grant(signal);
        if (signal.aborted) return;
        ws = new WebSocket("wss://" + location.host + "/api/land-travel/room/" + destination.id,
          ["obl.land.v1", "code." + code, "proof." + verifier]);
        if (voice) ws.binaryType = "arraybuffer";
        ws.onclose = e => {
          if (signal.aborted) return;
          if (e.code >= 4001 && e.code <= 4013) failed();
          else retry();
        };
        ws.onmessage = e => {
          if (signal.aborted) return;
          last = Date.now();
          if (e.data === "pong") return;
          if (voice && e.data instanceof ArrayBuffer && e.data.byteLength === landVoiceBytes) return voice.receive(e.data);
          if (typeof e.data !== "string" || e.data.length > 16384) return failed();
          let msg;
          try { msg = JSON.parse(e.data); } catch { return failed(); }
          if (msg?.type === "roster") {
            if (!Array.isArray(msg.players) || msg.players.length > (voice ? landSeats : 2) ||
                !msg.players.some(p => p.id === msg.self && p.handle === handle)) return failed();
            const players = msg.players.filter(p => p.id === msg.self || !BL.characters.visibility?.blocked(p.handle));
            for (const [id, peer] of peers) {
              if (players.some(p => p.id === id && p.handle === peer.handle && id !== msg.self)) continue;
              peer.body?.controller.abort();
              peers.delete(id);
            }
            for (const { id, handle } of players)
              if (id !== msg.self && !peers.has(id)) peers.set(id, { id, handle });
            if (!self) {
              clearTimeout(timer);
              tries = 0;
              beat = setInterval(() => {
                if (Date.now() - last >= 60000) return retry();
                if (ws.readyState === WebSocket.OPEN) ws.send("ping");
              }, 25000);
            }
            self = msg.self;
            voice?.roster(players);
            port.postMessage({ op: "room", status: "joined", self, players: players.map(({ id, handle }) => ({ id, handle })),
              slot: msg.slot, flags: msg.flags });
          } else if (peers.has(msg?.id)) {
            const peer = peers.get(msg.id);
            if (msg.type === "profile") landPeerProfile(BL, port, peer, msg, "/api/characters/published/json/");
            if (msg.type === "pose") {
              peer.feet = msg.data;
              peer.at = performance.now();
              port.postMessage({ op: "pose", id: peer.id, data: msg.data });
            }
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
      stop() { stopped = true; clear(); voice?.remove(); },
      pose(data) {
        const now = performance.now();
        if (now < next || !validLandPose(data)) return;
        next = now + 48;
        voice?.pose(data, now);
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
  }

  const BL = window.BL = window.BL || {};
  BL.landHost = { playable: pilot => visit(BL, pilot) };
})();
