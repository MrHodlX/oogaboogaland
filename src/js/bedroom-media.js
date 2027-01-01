// The Worker grants the controls. A desk, a login or an editor preview
// alone never opens the source picker. One subscription per player.
(() => {
  "use strict";
  const BL = window.BL;
  let send = null, visit = null, serial = 0;
  const insideNotice = "Anyone admitted inside can watch and hear. An open or unlocked door or an open window can let anyone in.";
  // The laptop, wall speakers and two openings are specific to this room.
  // Resolve their fixed positions once, even when the listener is in the hall.
  const roomSound = site => {
    const { room, group } = site, { projector } = group, { origin } = BL.screenShare;
    const s = Math.sin(room.angle), c = Math.cos(room.angle);
    const opening = d => ({ x: d * s, z: -d * c, reach: 8 });
    const back = Math.hypot(room.back.x, room.back.z);
    const pane = opening(back), door = opening(Math.hypot(room.entrance.x, room.entrance.z) + .37);
    return {
      point: origin(group.laptop, group),
      left: projector && origin(projector.left, group),
      right: projector && origin(projector.right, group),
      stereo: () => projector?.on,
      transmission: (point, ear) => site.gates ? BL.mainRoom.transmission?.(point, ear) ?? 0 : 0,
      opening: ear => site.gates.contains(ear) ? null : ear.x * s - ear.z * c >= back ? pane : door,
      notice: site.roomScreen ? insideNotice : "Audio follows open doors and windows."
    };
  };
  const mount = (site, showMedia) => {
    const stage = document.getElementById("stage"), screen = site.group.laptop;
    const roomLabel = BL.bedroomAccess.label(site.key);
    const surface = screen.geometry.imageSurface, canvas = surface.canvas, projector = site.group.projector;
    const id = ++serial, restricted = site.roomScreen === true;
    let seq = 0, stopped = 0, generation = 0, quote = 0, share;
    const write = (op, extra) => send?.(JSON.stringify({ t: "laptop", key: site.key, visit: id, seq: ++seq,
      op: restricted && op === "watch" ? "roomWatch" : op,
      revision: op === "watch" ? site.revision : undefined, ...extra }));
    const element = (parent, tag, text) => {
      const node = document.createElement(tag);
      if (text) node.textContent = text;
      parent.append(node);
      return node;
    };
    const button = (parent, title, click) => {
      const node = element(parent, "button", title);
      node.type = "button"; node.onclick = click;
      return node;
    };
    // The HQ room card owns the menu and keeps the live controls when folded.
    const panel = document.createElement("nav"), live = document.createElement("div");
    panel.className = "bedroom-media";
    panel.setAttribute("aria-label", "Room media");
    live.className = "bedroom-live";
    const summary = element(live, "small"), heading = element(panel, "strong", "Laptop");
    heading.className = "sound-mixer-here";
    const body = element(panel, "div");
    body.className = "bedroom-playback";
    const status = element(body, "p");
    status.setAttribute("role", "status");
    const note = text => { status.textContent = text; };
    // Capture can be acknowledged after the picker has hidden the island.
    // Keep the last listener pose even before a share exists.
    const ear = { x: 0, y: 0, z: 0, fx: 0, fz: 0 };
    const audience = { video: false, audio: false };
    let controls, end, project, seek, stream, tab, youtube, media, at, level, owner = false;
    let picking = 0, disposed = false, waiting = false, closeTimer, responseAt = Date.now();
    let recoverUntil = 0, awaiting = "";
    const slider = (parent, title, min, max, initial, change) => {
      const row = element(parent, "div");
      row.className = "sound-mixer-row sound-mixer-everything";
      const label = element(row, "label", title), value = element(row, "output"), input = element(row, "input");
      label.htmlFor = input.id = "bedroom-" + title.toLowerCase();
      input.type = "range"; input.min = min; input.max = max; input.value = initial;
      const paint = () => {
        value.textContent = input.value + "%";
        input.setAttribute("aria-valuetext", value.textContent);
        input.style.setProperty("--fill", (input.valueAsNumber - min) * 100 / (max - min) + "%");
      };
      input.oninput = () => { paint(); change(input.valueAsNumber); };
      paint();
      return { row, label, input, paint };
    };
    const sound = element(body, "section"), personal = element(sound, "div");
    personal.className = "bedroom-personal";
    const menu = { panel, live, sound, room: site.room };
    const listen = () => tab?.listen().catch(() => BL.hud.toast("Could not resume shared audio."));
    const needsGesture = needed => {
      enable.hidden = !needed;
      sound.hidden = !needed && !tab.monitor && expand.hidden;
    };
    // One personal level, including before the first frame and between shares.
    // Only the local monitor hears this change. Never change the relay.
    let resumeLevel = 70;
    const adjust = value => {
      if (value) resumeLevel = value;
      mute.dataset.silent = String(!value);
      mute.title = value ? "Mute screen share for me" : "Restore screen share volume";
      mute.setAttribute("aria-label", mute.title);
      tab?.volume(value / 100);
      // Changing the level is also a playback gesture while the card is folded.
      if (value && tab?.monitor && !enable.hidden) listen();
    };
    const volume = slider(personal, "Volume", 0, 100, resumeLevel, adjust);
    volume.row.className = "sound-mixer-row bedroom-volume";
    volume.label.textContent = "Screen";
    volume.input.setAttribute("aria-label", "Screen share volume");
    volume.input.title = "Screen share volume for me";
    volume.input.onpointerup = () => volume.input.blur();
    const mute = button(volume.row, "", e => {
      volume.input.value = volume.input.valueAsNumber ? 0 : resumeLevel;
      volume.paint();
      adjust(volume.input.valueAsNumber);
      if (e.detail) mute.blur();
    });
    mute.className = "poker-mute";
    mute.append(document.querySelector("#poker-now .poker-mute svg").cloneNode(true));
    const enable = button(personal, "Enable audio", listen);
    enable.className = "menu-button";
    enable.hidden = true;
    adjust(resumeLevel);
    // The owner frames the picture sent to both room displays and guests.
    // Fullscreen fit below is a local choice and never changes that picture.
    const framing = element(body, "section");
    const caption = element(framing, "strong", "Shared picture");
    caption.className = "sound-mixer-here";
    caption.id = "bedroom-framing";
    const modes = element(framing, "div");
    modes.className = "bedroom-framing";
    modes.setAttribute("role", "group");
    modes.setAttribute("aria-labelledby", caption.id);
    let fill = true;
    const fitMode = button(modes, "Fit", () => { fill = false; sizePicture(); });
    const fillMode = button(modes, "Fill", () => { fill = true; sizePicture(); });
    const sizePicture = () => {
      fitMode.setAttribute("aria-pressed", String(!fill));
      fillMode.setAttribute("aria-pressed", String(fill));
      zoom.row.hidden = !fill;
      tab.crop.set(fill, fill ? zoom.input.valueAsNumber / 100 : 1);
    };
    const zoom = slider(framing, "Zoom", 100, 200, 100, sizePicture);
    zoom.input.setAttribute("aria-label", "Shared picture zoom");
    // The host can show the source directly, without baking the desk's
    // 16:9 padding into fullscreen. The video stays muted in both views.
    const viewer = element(stage, "div");
    viewer.className = "bedroom-screen";
    viewer.append(canvas);
    const bar = element(viewer, "div");
    const fit = button(bar, "Fit picture", () => {
      const fitted = viewer.classList.toggle("fitted");
      fit.textContent = fitted ? "Fill screen" : "Fit picture";
    });
    const exit = () => {
      if (document.fullscreenElement === viewer) document.exitFullscreen().catch(() => {});
    };
    fit.className = "menu-button";
    button(bar, "Exit fullscreen", exit).className = "menu-button";
    const expand = button(volume.row, "", () => {
      const fitted = !tab.crop || !fill;
      viewer.classList.toggle("fitted", fitted);
      fit.textContent = fitted ? "Fill screen" : "Fit picture";
      if (tab?.video && !tab.video.isConnected) viewer.insertBefore(tab.video, bar);
      viewer.requestFullscreen().catch(() => BL.hud.toast("Fullscreen unavailable in this browser."));
    });
    expand.title = "Fullscreen for me";
    expand.setAttribute("aria-label", expand.title);
    expand.append(BL.nativeIcons.line(["M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5"]));
    expand.hidden = true;
    const rejoin = button(body, "Sync to room", () => youtube?.join());
    const clearQuote = () => {
      quote = 0;
      if (share && restricted) {
        share.textContent = "Share screen";
        share.disabled = !navigator.mediaDevices?.getDisplayMedia;
      }
    };
    const release = () => {
      clearQuote();
      clearTimeout(closeTimer);
      if (stream) for (const track of stream.getTracks()) { track.onended = null; track.stop(); }
      stream = null;
    };
    const clearPicture = () => {
      exit();
      BL.bedroomLaptop.sunset(canvas.getContext("2d"), canvas.width, canvas.height);
      surface.version++;
    };
    const reset = () => {
      release();
      tab?.dispose(); youtube?.dispose();
      tab = youtube = media = null;
      if (projector) {
        projector.nativePlayer = false;
        if (restricted) projector.on = true;
      }
      clearPicture();
    };
    const stop = () => {
      picking++;
      write("stop");
      stopped = seq;
      if (recoverUntil) { leave(); return; }
      reset();
      note("Playback stopped.");
      render();
    };
    const choose = async () => {
      if (restricted && !quote) {
        note("Checking your sharing allowance…");
        quote = seq + 1;
        share.disabled = true;
        closeTimer = setTimeout(() => { clearQuote(); note("No reply from the room. Try again."); }, 6000);
        write("quote");
        return;
      }
      clearTimeout(closeTimer);
      const confirmed = quote;
      if (restricted) share.disabled = true;
      const token = ++picking;
      note("Choose a tab, window or screen. Include audio if offered.");
      try {
        const selected = await BL.screenShare.select();
        if (disposed || !owner || token !== picking || media) {
          for (const track of selected.getTracks()) track.stop();
          return;
        }
        stream = selected;
        const track = stream.getVideoTracks()[0];
        track.onended = () => { if (stream === selected) stop(); };
        if (track.readyState !== "live") { stop(); return; }
        // All capture types use the same channel. No window titles or
        // display identifiers are sent to the room.
        const audio = stream.getAudioTracks()[0];
        clearQuote();
        write("tab", { audio: audio?.readyState === "live", quote: confirmed || undefined });
        closeTimer = setTimeout(() => { stop(); note("No confirmation from the room. Try again."); }, 6000);
        render();
      } catch (error) {
        if (!disposed && owner && token === picking) {
          if (restricted) { clearQuote(); write("stop"); }
          note(error.name === "NotAllowedError" || error.name === "AbortError" ?
            "Sharing cancelled or permission denied." : error.message);
        }
      }
    };
    const localLinks = () => {
      const form = element(controls, "form");
      const link = element(form, "input");
      link.placeholder = "Paste a YouTube link";
      link.setAttribute("aria-label", link.placeholder);
      link.autocomplete = "off"; link.maxLength = 2048;
      element(form, "button", "Play").className = "primary";
      form.onsubmit = event => {
        event.preventDefault();
        const value = BL.bedroomYoutube.parse(link.value.trim());
        if (!value) { note("Paste a YouTube video link, including the video ID."); return; }
        picking++;
        write("youtube", value);
        link.value = "";
        link.blur();
      };
      seek = element(body, "form");
      const time = element(seek, "input");
      time.type = "number"; time.min = 0; time.max = 604800; time.required = true;
      time.placeholder = "Seconds"; time.setAttribute("aria-label", "Seek everyone to time in seconds");
      element(seek, "button", "Seek everyone");
      seek.onsubmit = event => {
        event.preventDefault();
        if (youtube) write("youtube", { id: media.id, start: time.valueAsNumber });
      };
    };
    const ownerControls = () => {
      if (projector) {
        project = button(body, "", () => write("project", { on: !projector.on }));
        project.className = "bedroom-project";
        body.prepend(project);
      }
      controls = element(body, "section");
      share = button(controls, "Share screen", choose);
      share.className = "primary";
      share.disabled = !navigator.mediaDevices?.getDisplayMedia;
      element(controls, "small", share.disabled ? "Use a desktop browser that supports screen sharing." :
        restricted ? "Ooga+ or Team required. " + insideNotice + " Leaving stops sharing. Hide notifications and check other apps’ audio." :
        "Sharing stays on across HQ and the basement. Anyone in your room can watch. Nearby players can hear through open doors and windows. Hide notifications and check other apps’ audio.");
      if (!restricted && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin)) localLinks();
      end = button(live, "Stop sharing", stop);
      end.className = "menu-button";
    };
    const render = () => {
      live.hidden = !owner || !media && !stream;
      const title = media ? youtube ? "YouTube" : level === 1 ? "Room audio" : "Screen share" : "Laptop & projector";
      heading.textContent = owner ? title : roomLabel + " · " + title;
      if (project) {
        if (restricted) project.hidden = !media;
        project.textContent = projector.on ? "Turn projector off" : "Turn projector on";
        project.setAttribute("aria-pressed", String(projector.on));
      }
      if (controls) {
        controls.hidden = !!(media || stream);
        if (seek) seek.hidden = !youtube;
      }
      framing.hidden = !owner || !tab?.crop;
      expand.hidden = !tab || level !== 2 || !viewer.requestFullscreen;
      if (!tab || !media.audio) enable.hidden = true;
      sound.hidden = expand.hidden && (!tab || !media.audio || !tab.monitor && enable.hidden);
      rejoin.hidden = !youtube;
      showMedia(owner || media ? menu : null, personal, !owner && !youtube);
    };
    const receive = msg => {
      if (msg.key !== site.key || msg.visit !== id || msg.seq < stopped || disposed) return;
      if (recoverUntil) {
        if (!send || BL.bedroomUse.recovering) return;
        if (Date.now() >= recoverUntil || !msg.owner || msg.error || stream.getVideoTracks()[0].readyState !== "live") {
          leave();
          return;
        }
        // A fresh watch confirms ownership. Publication checks the desk
        // again. No frames leave this page until the second reply.
        if (!msg.media) {
          if (awaiting !== "watch") { leave(); return; }
          awaiting = "tab";
          write("tab", { audio: stream.getAudioTracks()[0]?.readyState === "live" });
          return;
        }
        if (awaiting !== "tab" || msg.media.op !== "tab" || msg.level !== 2) { leave(); return; }
        clearTimeout(closeTimer);
        recoverUntil = 0;
        awaiting = "";
        generation = msg.generation;
        tab.resume(generation);
        at = msg.at;
        media = msg.media;
        if (project) project.disabled = false;
        if (projector?.on && !msg.projecting) write("project", { on: true });
        note("Screen sharing resumed.");
      }
      responseAt = Date.now();
      if (msg.allowance) {
        if (!restricted || !owner || !quote || msg.seq !== quote) return;
        const { ms, bytes, resetAt, low } = msg.allowance;
        const time = ms < 60000 ? "<1 min" : Math.floor(ms / 60000) + " min";
        const data = bytes < 1000000 ? "<1 MB" : Math.floor(bytes / 1000000).toLocaleString() + " MB";
        note((low ? "Running low. " : "") + time + " and " + data + " left. Resets " + new Date(resetAt).toLocaleString() + ".");
        clearTimeout(closeTimer);
        closeTimer = setTimeout(() => { clearQuote(); note("Check your allowance again to share."); }, 25000);
        share.disabled = false;
        share.textContent = "Choose screen";
        return;
      }
      if (msg.error) {
        picking++;
        release();
        note(msg.reason === "deny" ? "Sharing requires Ooga+ or Team access and an available broadcast." :
          msg.reason === "exhausted" ? "Your screen sharing limit has been reached." :
          msg.reason === "expired" ? "Your sharing offer expired. Check your allowance and choose a screen again." :
          restricted ? "Sharing unavailable. Check your allowance and try again." : "The room could not confirm your desk. Try again.");
        render();
        return;
      }
      if (msg.waiting && !waiting) BL.hud.toast("The screen share is full. You’ll join when a spot opens.");
      waiting = !!msg.waiting;
      if (msg.owner !== owner) {
        owner = msg.owner;
        if (owner) ownerControls();
        else {
          picking++; release();
          controls.remove(); end.remove(); seek?.remove(); project?.remove();
          controls = end = seek = project = null;
        }
      }
      audience.video = msg.viewers > 0;
      audience.audio = audience.video || msg.listeners > 0;
      summary.textContent = owner && msg.media ? roomLabel + " · " + msg.viewers + " watching" +
        (restricted ? "" : " · " + msg.listeners + " audio only") : "";
      // Crossing an open threshold changes picture access. Keep the same
      // listener and its playback permission while the audio remains live.
      if (tab && !stream && generation === msg.generation && at === msg.at && msg.media?.op === "tab" && level !== msg.level) {
        level = msg.level;
        if (level === 1) { tab.discardPicture(); clearPicture(); }
      } else if (generation !== msg.generation || at !== msg.at || level !== msg.level || !!msg.media !== !!media) {
        const ended = restricted && owner && media && !msg.media;
        if (media) reset();
        generation = msg.generation;
        at = msg.at; level = msg.level; media = msg.media;
        note(ended ? "Screen sharing ended. Check your allowance to share again." : "");
        if (media?.op === "tab") {
          clearTimeout(closeTimer);
          if (owner && !stream) { stop(); return; }
          enable.hidden = true;
          const capture = BL.screenShare.create({ surface, stream, generation, send: data => {
            if (tab === capture && !disposed && !recoverUntil && data.byteLength >= 8 &&
                new DataView(data).getUint32(4, true) === generation) send?.(data);
          }, stop: () => { if (tab === capture) stop(); }, status: note, needsGesture, watch, ear, audience,
            sound: roomSound(site), preview: BL.bedroomInteriors.preview });
          tab = capture;
          if (tab.crop) {
            fill = tab.browser;
            zoom.input.value = 100;
            zoom.paint();
            sizePicture();
          }
          tab.volume(volume.input.valueAsNumber / 100);
          if (media.audio) tab.startAudio();
          else if (owner) note("Sharing video only. To include sound, share again and enable audio if offered.");
          else BL.hud.toast("The host is sharing video only.");
        } else if (media?.op === "youtube") {
          youtube = BL.bedroomYoutube.create(stage, media, at);
          if (projector) projector.nativePlayer = true;
          note(owner ? "Use Seek everyone for shared changes. Use Share screen for mirrored video and spatial audio." :
            "Player controls are local. Sync to room rejoins the shared timeline.");
        }
      }
      if (projector && (!restricted || msg.media)) projector.on = !!msg.projecting;
      render();
    };
    const step = (camera, p, feet) => {
      ear.x = p.x; ear.y = feet + 1.45; ear.z = p.z;
      ear.fx = camera.target.x - camera.position.x;
      ear.fz = camera.target.z - camera.position.z;
      if (tab) tab.update();
      if (youtube) youtube.update(camera, projector?.image.visible ? projector.image.world : screen.world);
    };
    const dispose = () => {
      disposed = true;
      if (projector && !restricted) projector.on = false;
      clearInterval(refresh);
      window.removeEventListener("pagehide", leave);
      write("leave");
      reset();
      showMedia(null); viewer.remove(); canvas.remove();
    };
    // The capture clock also renews the lease while the host is in the
    // source tab. Coalesce ticks with the normal room subscription.
    let lastWatch = Date.now();
    const pause = () => {
      const now = Date.now();
      if (restricted || !owner || !tab || !stream?.active || now >= responseAt + 12000) { leave(); return; }
      if (!recoverUntil) {
        recoverUntil = responseAt + 12000;
        closeTimer = setTimeout(leave, recoverUntil - now);
      }
      audience.video = audience.audio = false;
      awaiting = "";
      if (project) project.disabled = true;
      summary.textContent = roomLabel + " · Reconnecting…";
      note("Screen sharing paused. Reconnecting…");
    };
    const watch = () => {
      const now = Date.now();
      if (now - responseAt >= 12000) { leave(); return; }
      if (recoverUntil && (!send || BL.bedroomUse.recovering || awaiting)) return;
      if (now - lastWatch < 2800) return;
      lastWatch = now;
      if (recoverUntil) awaiting = "watch";
      write("watch");
    };
    const refresh = setInterval(watch, 3000);
    window.addEventListener("pagehide", leave);
    showMedia(null, personal, true);
    write("watch");
    const sharing = () => owner && audience.audio && tab && stream?.active && Date.now() - responseAt <= 12000;
    // Admission to a bedroom screen share does not extend to chat viewers.
    const maskGameplay = hide => {
      if (!tab) return;
      hide(screen);
      if (projector) hide(projector.image);
    };
    return { site, receive, step, dispose, sharing, maskGameplay, pause, get paused() { return !!recoverUntil; },
      get roaming() { return !restricted && owner && !!stream?.active; },
      get playing() { return media ? site : null; },
      recheck() { lastWatch = 0; watch(); }, packet: (data, magic) => {
      if (tab && (level === 2 || magic === 0x31414c42) && data.byteLength >= 8 &&
          new DataView(data).getUint32(4, true) === generation) tab.packet(data, magic);
    } };
  };
  const leave = () => { visit?.dispose(); visit = null; };
  const step = (site, camera, p, feet, showMedia, host) => {
    if (visit?.paused && (!host || visit.site !== site)) leave();
    if (!send) return;
    // Only visitors follow the audio range (11.63 m approach plus 8 m).
    // The owner keeps one capture and watch across both HQ floors.
    if (!site || !host && (feet < site.room.floor - .2 || feet > site.room.ceiling ||
        Math.hypot(p.x - site.room.x, p.z - site.room.z) > 20)) { leave(); return; }
    if (visit?.site !== site) { leave(); visit = mount(site, showMedia); }
    visit.step(camera, p, feet);
  };
  const connect = (fn, samePlayer = false) => {
    if (!fn || !samePlayer || !visit?.paused) leave();
    send = fn;
    if (visit?.paused) visit.recheck();
  };
  BL.bedroomMedia = { step, leave, connect, get sharing() { return !!visit?.sharing(); },
    get roaming() { return !!visit?.roaming; },
    get playing() { return visit?.playing; },
    maskGameplay: hide => visit?.maskGameplay(hide),
    get recovering() { return !!visit?.paused; },
    pause() { send = null; visit?.pause(); },
    seatConfirmed(ok) { if (visit?.paused) { if (ok) visit.recheck(); else leave(); } },
    receive: msg => visit?.receive(msg), packet: (data, magic) => visit?.packet(data, magic) };
})();
