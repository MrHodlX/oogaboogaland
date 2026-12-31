// Shared Go Live controls. Nothing opens a video receiver until Watch gameplay. A socket change, room exit
// or privacy pause destroys the old peer and video element, including the decoder's last painted frame.
// The viewing area stays its size until the viewer closes it: a dropped or paused host leaves words in the picture's
// place, and the picture comes back by itself once the host is live again.
(() => {
  "use strict";
  const BL = window.BL;
  const rate = () => navigator.connection?.downlink ?? null;
  const reason = () => {
    if (!window.RTCPeerConnection || !window.MediaStream || !("srcObject" in HTMLVideoElement.prototype) ||
      window.RTCRtpReceiver?.getCapabilities && !RTCRtpReceiver.getCapabilities("video")?.codecs.some((c) => /^video\/(vp8|h264)$/i.test(c.mimeType)))
      return "This device can’t play live gameplay.";
    if (!navigator.onLine || rate() !== null && rate() < 0.6) return "Connection too weak for gameplay.";
    return "";
  };
  const gather = (pc) => new Promise((resolve) => {
    if (pc.iceGatheringState === "complete") return resolve();
    const done = () => { clearTimeout(timer); pc.removeEventListener("icegatheringstatechange", change); resolve(); };
    const change = () => { if (pc.iceGatheringState === "complete") done(); };
    const timer = setTimeout(done, 1500);
    pc.addEventListener("icegatheringstatechange", change);
  });
  const create = (chats, list, make, button, island, signal, say, confirmResume) => {
    const { icon, OC_MODES } = BL.chatHosts;
    const liveStatus = island ? "Live" : "Live video";
    const tool = (className, label, ...paths) => {
      const el = button("hc-tool " + className, "");
      el.append(...paths.map(icon));
      el.title = label;
      el.setAttribute("aria-label", label);
      return el;
    };
    const watch = button("foot-button foot-primary", "Watch gameplay"), stop = button("foot-button hc-stop-stream", "Stop stream");
    const links = button("foot-button hc-live-links", "Links");
    links.title = "Manage voice links";
    links.setAttribute("aria-label", "Voice links");
    links.setAttribute("aria-haspopup", "dialog");
    links.setAttribute("aria-expanded", "false");
    stop.title = "Switch to Voice Only and keep the chat open";
    const again = button("foot-button", "Try again");
    const sound = tool("hc-sound", "Soundscape", "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11",
      "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5");
    const expand = tool("hc-expand", "Fullscreen", "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5");
    const close = tool("hc-close", "Close gameplay", "M6 6l12 12M18 6L6 18");
    const volume = make("input", "hc-sound-level"), status = make("span", "help"), screen = make("div", "hc-screen");
    const words = make("p", ""), note = make("div", "hc-screen-note", words, again);
    const reminder = make("p", "hc-watch-note");
    const row = make("div", "hc-live-controls", make("div", "hc-stream-status", status, reminder), watch, sound, volume, expand, close, links, stop);
    const box = make("section", "hc-gameplay", screen, row);
    screen.append(note);
    box.hidden = screen.hidden = true;
    if (island) BL.shown.watch("gameplay", box);
    box.setAttribute("aria-label", island ? "Gameplay" : OC_MODES.live);
    status.setAttribute("role", "status");
    Object.assign(volume, { type: "range", min: "0", max: "1", step: "0.05", value: "1" });
    volume.setAttribute("aria-label", "Soundscape volume");
    const camera = island && BL.broadcastCamera?.menu(make,button);
    if (camera) {
      BL.shown.watch("camera", camera.box);
      box.append(camera.box);
    }
    list.before(box);
    let room = null, host = false, manager = false, peer = null, startId = "", startKey = "", startPlaced = false, localMute = false, globalMute = false;
    let waiting = "", retry = 0, attempts = 0, poor = false, paused = false, full = false, connection = "";
    // `wanted`: this viewer pressed Watch and has not closed it. `halted`: why their picture waits for Try again.
    let wanted = false, halted = "";
    // A handover or a fresh connection must never inherit the previous host's consent.
    let consent = false, revision = 0;
    const control = (action, fields) => chats.media(room.id).call("gameplay", { connection, action, ...fields });
    const paint = () => {
      if (camera) camera.show(!!room && host && (!!peer || room.chat?.gameplay?.phase !== "live"), !!peer || !!retry);
      box.hidden = !room;
      if (!room) return;
      const game = room.chat?.gameplay, phase = game?.phase || "paused";
      const viewing = !!peer?.video, playing = viewing && peer.ready, live = phase === "live";
      const blocked = !host && !viewing && (reason() || (poor ? "Connection too weak for gameplay." :
        full || game?.full ? "All gameplay places are taken. Voice and chat are still available." : ""));
      const muted = globalMute || !host && localMute;
      const state = !host && !live ? phase === "paused" ? "Gameplay paused" : phase === "connecting" ? "Stream starting" : "Gameplay reconnecting" : "";
      box.dataset.live = String(host ? live && !paused : wanted ? playing && live : live);
      status.textContent = host ? waiting || (paused || phase === "paused" ? "Paused" : live ? "On air" : "Reconnecting")
        : wanted ? playing ? liveStatus : state ? phase === "paused" ? "Paused" : "Reconnecting" : halted ? "Not playing" : attempts ? "Reconnecting" : "Connecting"
          : blocked || state || (manager ? "On air" : "Gameplay is live");
      screen.hidden = host || !wanted;
      note.hidden = playing;
      words.textContent = phase === "paused" ? "The host paused gameplay. It comes back here when they resume."
        : !live ? "The host is reconnecting. Gameplay comes back here by itself." : halted || waiting || "Connecting gameplay…";
      again.hidden = !live || !halted;
      again.disabled = !connection || !!reason() || !!game?.full;
      reminder.hidden = wanted || !!blocked || host && !!waiting;
      reminder.textContent = manager ? !island && !live ? "Resume on the island." : "Stop to return to voice only."
        : live ? "Voice stays on while you watch." : "Voice chat continues.";
      watch.hidden = host ? !!peer || !!retry || live : wanted;
      watch.disabled = !connection || !!blocked || !host && !live;
      watch.textContent = host ? "Resume" : manager ? "Preview" : "Watch gameplay";
      watch.setAttribute("aria-label", host ? "Resume gameplay" : manager ? "Preview gameplay" : "Watch gameplay");
      // Direct streams in the Voice Only pilot use the ordinary End chat confirmation.
      stop.hidden = !manager || room.you?.stopEndsChat === true;
      links.hidden = !manager || !room.you?.streamKey;
      links.disabled = !connection;
      close.hidden = volume.hidden = host || !wanted;
      expand.hidden = close.hidden || !document.fullscreenEnabled && !HTMLVideoElement.prototype.webkitEnterFullscreen;
      expand.disabled = !playing;
      sound.hidden = host ? !peer && live : !wanted;
      sound.disabled = !host && globalMute;
      sound.title = sound.disabled ? "Game sounds muted by the host" : (muted ? "Unmute" : "Mute") + " game sounds " + (host ? "for everyone" : "for me");
      sound.setAttribute("aria-label", sound.title);
      sound.setAttribute("aria-pressed", String(!muted));
      volume.disabled = globalMute;
      if (viewing) { peer.video.muted = muted; if (peer.video.volume !== Number(volume.value)) peer.video.volume = Number(volume.value); }
    };
    const cancel = (notify = true) => {
      clearTimeout(retry);
      retry = 0;
      const old = peer;
      if (!old) return;
      peer = null;
      clearTimeout(old.deadline);
      clearInterval(old.monitor);
      old.capture?.close();
      if (old.video) {
        old.video.muted = true;
        old.video.pause();
        old.video.srcObject = null;
        old.video.remove();
      }
      old.pc?.close();
      if (notify) old.call("close").catch(() => {});
    };
    const privacy = () => {
      if (!host || !peer && !retry) return;
      paused = true;
      waiting = "";
      cancel(false);
      paint();
      control("pause").catch(() => {});
    };
    const lost = (p) => {
      if (p !== peer) return;
      // A reconnect destroys the placed lens. Never silently put My View on air.
      if (host && BL.broadcastCamera.detached) return privacy();
      cancel();
      waiting = host ? "Reconnecting" : "Reconnecting to gameplay…";
      if (++attempts <= 3 && !paused) retry = setTimeout(() => {
        retry = 0;
        if (!host && room?.chat?.gameplay?.phase !== "live") { waiting = ""; paint(); return; }
        connect();
      }, attempts * 2000);
      else waiting = halted = "Gameplay was interrupted.";
      paint();
    };
    const monitor = (p) => {
      let bad = 0, last = -1;
      p.monitor = setInterval(async () => {
        if (p !== peer || p.busy) return;
        p.busy = true;
        try {
          const stats = await p.pc.getStats();
          if (p !== peer) return;
          let frames = -1, low = false;
          stats.forEach((s) => {
            if (s.type === "candidate-pair" && s.nominated && s.availableOutgoingBitrate > 0 && host)
              low = s.availableOutgoingBitrate < (p.low ? 550000 : 1700000);
            if (s.kind === "video" && s.type === (host ? "outbound-rtp" : "inbound-rtp"))
              frames = (host ? s.framesEncoded : s.framesDecoded) ?? -1;
          });
          // A slate or background tab can send very few frames. Allow a
          // bitrate reduction, but keep the peer until it actually disconnects.
          const away = host && (p.capture.held || BL.gameplayCapture.liveDrone && (document.hidden || !document.hasFocus()));
          const stalled = !away && frames >= 0 && frames === last;
          bad = low && (!away || !p.low) || stalled || !host && reason() ? bad + 1 : 0;
          last = away ? -1 : frames;
          if (bad < 2) return;
          if (host && !p.low) {
            p.low = true;
            p.capture.lower();
            const params = p.sender.getParameters();
            params.encodings[0].maxBitrate = 550000;
            await p.sender.setParameters(params);
            bad = 0;
          } else if (!host && reason()) {
            cancel();
            poor = true;
            halted = reason();
            paint();
          } else lost(p);
        } catch { lost(p); }
        finally { p.busy = false; }
      }, 2000);
    };
    const connect = async () => {
      if (peer || !room || !connection || host && !consent) return;
      if (host && !BL.gameplayCapture?.safe) { paused = true; waiting = "Gameplay paused · resume once the game is connected."; paint(); return; }
      if (!host && (reason() || room.chat?.gameplay?.full)) {
        halted = reason() || "All gameplay places are taken. Voice and chat are still available.";
        return paint();
      }
      halted = "";
      const broker = chats.media(room.id), key = connection, token = crypto.randomUUID();
      const call = (action, fields) => broker.call("gameplay", { connection: key, token, action, ...fields });
      const p = peer = { call, ready: false, low: attempts > 0 || rate() !== null && rate() < 2 };
      paused = false;
      waiting = !attempts ? "Connecting gameplay…" : host ? "Reconnecting" : "Reconnecting to gameplay…";
      p.deadline = setTimeout(() => lost(p), 22000);
      try {
        if (host) {
          p.capture = BL.gameplayCapture.open(privacy);
          p.capture.mute(globalMute);
          if (p.low) p.capture.lower();
        } else {
          const video = p.video = make("video", "hc-picture");
          video.playsInline = true;
          video.disablePictureInPicture = true;
          screen.prepend(video);
        }
        paint();
        const ice = await broker.call("ice", { connection: key }).catch(() => ({}));
        if (peer !== p) return;
        const pc = p.pc = new RTCPeerConnection({ bundlePolicy: "max-bundle", iceServers: ice.iceServers || [] });
        const ready = async () => {
          if (peer !== p || p.ready || pc.connectionState !== "connected" || p.video && !p.playing) return;
          p.ready = true;
          try {
            await call("ready");
            if (peer !== p) return;
            p.confirmed = true;
            if (p.capture && room.chat?.gameplay?.phase === "live") BL.broadcastCamera.publish();
            clearTimeout(p.deadline);
            waiting = "";
            attempts = 0;
            monitor(p);
            paint();
          } catch { lost(p); }
        };
        pc.onconnectionstatechange = () => {
          if (pc.connectionState === "failed" || pc.connectionState === "disconnected") lost(p);
          else ready();
        };
        if (p.capture) {
          const stream = p.capture.stream;
          const pic = pc.addTransceiver(stream.getVideoTracks()[0], { direction: "sendonly", streams: [stream],
            sendEncodings: [{ maxFramerate: 30, maxBitrate: p.low ? 550000 : 2000000 }] });
          p.sender = pic.sender;
          const audio = pc.addTransceiver(stream.getAudioTracks()[0], { direction: "sendonly", streams: [stream] });
          await pc.setLocalDescription(await pc.createOffer());
          await gather(pc);
          if (peer !== p) return;
          const response = await call("publish", { mids: [pic.mid, audio.mid], sdp: pc.localDescription.sdp });
          if (peer === p) await pc.setRemoteDescription(response.sessionDescription);
        } else {
          const stream = new MediaStream();
          pc.ontrack = (event) => {
            if (peer !== p) return;
            stream.addTrack(event.track);
            event.track.onended = () => lost(p);
          };
          const response = await call("watch", { playable: true, mbps: rate() });
          if (peer !== p) return;
          await pc.setRemoteDescription(response.sessionDescription);
          await pc.setLocalDescription(await pc.createAnswer());
          await gather(pc);
          if (peer !== p) return;
          await call("answer", { sdp: pc.localDescription.sdp });
          if (peer !== p) return;
          p.video.srcObject = stream;
          try { await p.video.play(); }
          catch (error) {
            if (peer !== p || error.name !== "NotAllowedError") throw error;
            // Browsers may withhold audio after asynchronous negotiation. Video can still start muted.
            localMute = true;
            paint();
            await p.video.play();
          }
          p.playing = true;
          ready();
        }
      } catch (error) {
        if (peer !== p) return;
        if (error.code === "viewers_full" || error.name === "NotAllowedError" || error.name === "NotSupportedError") {
          cancel();
          full = error.code === "viewers_full";
          halted = full ? "All gameplay places are taken. Voice and chat are still available." : "Playback is unavailable.";
          waiting = host ? halted : "";
          paint();
        } else lost(p);
      }
    };
    watch.onclick = () => {
      wanted = !host;
      attempts = 0;
      if (host && !consent) {
        const asked = revision;
        return confirmResume(watch, () => {
          if (asked !== revision || signal.aborted || document.hidden || watch.hidden || watch.disabled) return;
          consent = true;
          connect();
        });
      }
      connect();
      if (wanted) close.focus({ preventScroll: true });
    };
    again.onclick = () => { attempts = 0; poor = full = false; connect(); };
    close.onclick = () => {
      if (document.fullscreenElement === screen) document.exitFullscreen().catch(() => {});
      wanted = false;
      waiting = halted = "";
      cancel();
      paint();
      watch.focus({ preventScroll: true });
    };
    stop.onclick = async () => {
      const current = room, key = connection;
      revision++;
      consent = false;
      startId = startKey = "";
      cancel(false);
      stop.disabled = true;
      try { await control("stop"); }
      catch {
        if (room === current && key === connection) {
          waiting = "Couldn’t confirm stop. Try again.";
          if (!host) say(waiting);
        }
      }
      finally { stop.disabled = false; paint(); }
    };
    sound.onclick = () => {
      if (host) {
        globalMute = !globalMute;
        peer?.capture?.mute(globalMute);
        control("mute", { muted: globalMute }).catch(privacy);
      } else localMute = !localMute;
      paint();
    };
    volume.oninput = paint;
    expand.onclick = () => {
      // The viewing area, not the picture, so a reconnect does not throw the viewer out of fullscreen.
      if (document.fullscreenElement === screen) document.exitFullscreen().catch(() => {});
      else if (document.fullscreenEnabled) screen.requestFullscreen().catch(() => {});
      else peer?.video?.webkitEnterFullscreen();
    };
    const network = () => { poor = false; paint(); };
    navigator.connection?.addEventListener("change", network, { signal });
    window.addEventListener("online", network, { signal });
    window.addEventListener("offline", network, { signal });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && host && !BL.gameplayCapture.liveDrone) privacy();
    }, { signal });
    window.addEventListener("pagehide", () => { privacy(); cancel(); }, { signal });
    // The directory reply and the room's mode notification can arrive in either order.
    // A switch is valid only on the connection where the host confirmed their view.
    const startHere = () => {
      if (!host || !connection || startId !== room.id || startKey && startKey !== connection) return;
      startId = startKey = "";
      consent = true; // The host confirmed the warning in the start dialog.
      if (document.hidden || startPlaced && !BL.broadcastCamera.detached) { paused = true; paint(); }
      else connect();
    };
    const update = (next, rank) => {
      if (startKey && (next?.id !== startId || next.connection !== startKey || rank !== "host")) startKey = startId = "";
      if (room && next === room && next.zone === "none") {
        if (document.fullscreenElement === screen) document.exitFullscreen().catch(() => {});
        if (box.contains(document.activeElement)) list.closest(".panel")?.querySelector(".hc-room-back")?.focus({ preventScroll: true });
        say("Stream ended. Voice chat continues.");
      }
      if (next?.zone !== "live") next = null;
      manager = !!next && rank === "host";
      const owner = island && manager;
      const key = next?.connection || "";
      if (room !== next || owner !== host || connection !== key) {
        cancel();
        revision++;
        consent = false;
        // The same chat on a new connection keeps what this viewer was watching.
        if (owner || next?.id !== room?.id) wanted = localMute = false;
        connection = key;
        room = next;
        host = owner;
        waiting = halted = "";
        attempts = 0;
        poor = paused = false;
        globalMute = !!room?.chat?.gameplay?.muted;
      }
      if (host && peer?.confirmed && room.chat?.gameplay?.phase === "live" && !BL.broadcastCamera.active) BL.broadcastCamera.publish();
      if (host && peer?.capture && BL.broadcastCamera.active && room.chat?.gameplay?.phase !== "live") privacy();
      if (!host) {
        full = !!room?.chat?.gameplay?.full;
        globalMute = !!room?.chat?.gameplay?.muted;
        if (room?.chat?.gameplay?.phase !== "live") { cancel(); waiting = halted = ""; attempts = 0; }
        else if (wanted && !retry && !halted) connect();
      }
      paint();
      startHere();
    };
    signal.addEventListener("abort", () => { if (camera) { camera.show(false); BL.broadcastCamera.stop(); } cancel(); box.remove(); }, { once: true });
    return { links, update, close: cancel, start(id, placed, key = "") { startId = id; startPlaced = placed; startKey = key; startHere(); } };
  };
  BL.chatGameplay = { create, reason };
})();
