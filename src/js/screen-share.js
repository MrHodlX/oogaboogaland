// The host paints a browser-selected tab, window or screen straight to
// a venue surface. Viewers receive independent 640x360 pictures, so joining does
// not depend on a previous keyframe. Audio uses a separate gated channel.
(() => {
  "use strict";
  const BL = window.BL;
  const select = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) throw Error("Screen sharing is unavailable here. Try a desktop browser on HTTPS or localhost.");
    return navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: "browser", width: { ideal: 1920 }, frameRate: { max: 30 } },
      audio: { restrictOwnAudio: true, suppressLocalAudioPlayback: true, channelCount: { ideal: 2 },
        echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      selfBrowserSurface: "exclude",
      surfaceSwitching: "exclude", monitorTypeSurfaces: "include",
      windowAudio: "window", systemAudio: "include"
    });
  };

  // A fullscreen player can put black bars inside the capture. Sample
  // on a slow timer, off the render path. Only accept paired, stable edges.
  const framing = (video, repaint) => {
    const w = 256, h = 144, sample = document.createElement("canvas");
    sample.width = w; sample.height = h;
    const g = sample.getContext("2d", { willReadFrequently: true });
    const cols = new Uint16Array(w), rows = new Uint16Array(h);
    let x = 0, y = 0, lastX = 0, lastY = 0, count = 0, zoom = 1, fill = true;
    const border = (lines, threshold) => {
      const n = lines.length, limit = Math.floor(n * .32);
      let a = 0, b = 0;
      while (a <= limit && lines[a] < threshold) a++;
      while (b <= limit && lines[n - 1 - b] < threshold) b++;
      // Ignore fades, dark backgrounds on one side and ambiguous cuts.
      if (a > limit || b > limit || Math.abs(a - b) > 2) return -1;
      return Math.min(a, b) < 2 ? 0 : Math.max(a, b) + 1;
    };
    const scale = (width, height) => Math.max(width / (video.videoWidth * (1 - 2 * x / w)),
      height / (video.videoHeight * (1 - 2 * y / h))) * zoom;
    const fullscreen = () => {
      const viewer = document.fullscreenElement;
      if (!viewer || viewer !== video.parentNode || !video.videoWidth) return;
      // object-fit: cover already fills the viewport with the untrimmed capture.
      const width = viewer.clientWidth, height = viewer.clientHeight;
      video.style.setProperty("--video-zoom", scale(width, height) / Math.max(width / video.videoWidth, height / video.videoHeight));
    };
    const refresh = () => {
      if (video.readyState >= 2) repaint();
      fullscreen();
    };
    const resize = () => {
      x = y = count = 0;
      refresh();
    };
    // Share a sampling deadline between the page timer and hidden clock.
    let sampled = -Infinity;
    const measure = () => {
      const now = performance.now();
      if (!fill || video.readyState < 2 || now - sampled < 440) return;
      sampled = now;
      g.drawImage(video, 0, 0, w, h);
      const pixels = g.getImageData(0, 0, w, h).data;
      cols.fill(0); rows.fill(0);
      let lit = 0;
      for (let j = 0, p = 0; j < h; j++) for (let i = 0; i < w; i++, p += 4) {
        if (pixels[p] < 20 && pixels[p + 1] < 20 && pixels[p + 2] < 20) continue;
        cols[i]++; rows[j]++; lit++;
      }
      if (lit < w * h * .04) { count = 0; return; }
      const horizontal = border(cols, h * .06), vertical = border(rows, w * .06);
      const a = horizontal < 0 ? x : horizontal, b = vertical < 0 ? y : vertical;
      if (Math.abs(a - x) <= 1 && Math.abs(b - y) <= 1) { count = 0; return; }
      if (!count || Math.abs(a - lastX) > 1 || Math.abs(b - lastY) > 1) {
        lastX = a; lastY = b; count = 1;
        return;
      }
      // Give transient player controls time to disappear before zooming out.
      if (++count < (a < x || b < y ? 12 : 3)) return;
      x = lastX; y = lastY; count = 0;
      refresh();
    };
    const timer = setInterval(measure, 450);
    video.onresize = resize;
    document.addEventListener("fullscreenchange", fullscreen);
    window.addEventListener("resize", fullscreen);
    return {
      measure,
      scale: (width, height) => fill ? scale(width, height) : null,
      set(on, factor) { fill = on; zoom = factor; refresh(); },
      dispose() {
        clearInterval(timer);
        video.onresize = null;
        document.removeEventListener("fullscreenchange", fullscreen);
        window.removeEventListener("resize", fullscreen);
      }
    };
  };

  // These fixtures stay put for the life of the share. Walk their local
  // transforms up through the room before any visibility-dependent draw.
  const origin = (node, group) => {
    const m = BL.math.mat4, local = m.create(), p = [0, 0, 0];
    for (let n = node; n; n = n.parent) {
      m.fromTRS(local, n.position, n.rotation, n.scale);
      m.transformPoint(p, local, p[0], p[1], p[2]);
      if (n === group) break;
    }
    return { x: p[0], y: p[1], z: p[2] };
  };
  // Venues supply a canvas, local sound positions and a transport. Audience
  // flags save encoding work. The server still decides who receives each packet.
  const create = ({ surface, stream, generation, send, stop, status, needsGesture, watch, ear, audience, sound, preview = false }) => {
    const canvas = surface.canvas, g = canvas.getContext("2d");
    let active = true, video, frame, crop, encoding = false, decoding = false, next = 0;
    let ctx, transport, pcm, left, right, source, sender, volume;
    const paint = (image, w, h) => {
      const k = crop?.scale(canvas.width, canvas.height) ?? Math.min(canvas.width / w, canvas.height / h);
      g.fillStyle = "#050810";
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(image, (canvas.width - w * k) / 2, (canvas.height - h * k) / 2, w * k, h * k);
      surface.version++;
    };
    // The browser may omit displaySurface. Fit unknown sources like windows.
    const browser = stream?.getVideoTracks()[0].getSettings().displaySurface === "browser";
    // A desktop mix can contain our own output. Send it to visitors without
    // playing it back into the capture when the source is already audible.
    const audio = stream?.getAudioTracks()[0];
    const settings = audio?.getSettings();
    const monitor = !stream || browser || !!(settings?.suppressLocalAudioPlayback && settings.restrictOwnAudio);
    let pending = 0, refreshFrame, clock = null, visibility;
    if (stream) {
      const mini = document.createElement("canvas");
      mini.width = 640; mini.height = 360;
      const small = mini.getContext("2d");
      let captured;
      const encode = async blob => {
        try {
          if (!active || !blob || blob.size > 49144) return;
          const message = new Uint8Array(blob.size + 8);
          const header = new DataView(message.buffer);
          header.setUint32(0, 0x31564c42, true);
          header.setUint32(4, captured, true);
          message.set(new Uint8Array(await blob.arrayBuffer()), 8);
          if (active && audience.video) send(message.buffer);
        } finally { encoding = false; }
      };
      // Detailed desktops can exceed the room packet limit. Retry once
      // at lower quality, keeping the same canvas until encoding finishes.
      const picture = blob => {
        if (active && blob && blob.size > 49144) mini.toBlob(encode, "image/jpeg", .32);
        else encode(blob);
      };
      // Crop once, before mirroring and relay. Framing changes also
      // repaint a paused source, which may not deliver another video frame.
      const draw = now => {
        if (!active || !video.videoWidth || !video.videoHeight) return;
        paint(video, video.videoWidth, video.videoHeight);
        if (!preview && !encoding && now >= next) {
          next = now + 100;
          if (!audience.video) return;
          encoding = true;
          captured = generation;
          small.drawImage(canvas, 0, 0, 640, 360);
          mini.toBlob(picture, "image/jpeg", .62);
        }
      };
      const repaint = () => {
        draw(performance.now());
        clearTimeout(pending);
        if (!preview) pending = setTimeout(() => draw(performance.now()), 150);
      };
      const update = now => {
        if (!active) return;
        draw(now);
        frame = video.requestVideoFrameCallback(update);
      };
      video = document.createElement("video");
      video.muted = video.playsInline = true;
      crop = framing(video, repaint);
      video.srcObject = stream;
      if (video.requestVideoFrameCallback) {
        frame = video.requestVideoFrameCallback(update);
        // A still window can stop producing frames before a guest arrives.
        if (!preview) refreshFrame = setInterval(() => {
          const now = performance.now();
          if (now > next + 800 && video.readyState >= 2) draw(now);
        }, 1000);
      } else refreshFrame = setInterval(() => {
        if (video.readyState >= 2) draw(performance.now());
      }, 100);
      // A hidden page loses video callbacks and its timers can slow to
      // one per minute. Use the staged island clock for both frames and
      // membership renewals. Keep the ordinary timers as a fallback.
      if (BL.hiddenClock?.url && typeof Worker === "function") {
        visibility = () => {
          if (clock) {
            clock.onmessage = clock.onerror = null;
            clock.terminate();
            clock = null;
          }
          if (!active || !document.hidden) return;
          try {
            clock = new Worker(BL.hiddenClock.url);
            clock.onmessage = () => {
              if (!active || !document.hidden) return;
              watch();
              if (!active) return;
              crop.measure();
              const now = performance.now();
              if (now >= next && video.readyState >= 2) draw(now);
            };
            clock.onerror = event => {
              event.preventDefault();
              clock.terminate();
              clock = null;
            };
            clock.postMessage(50);
          } catch { clock?.terminate(); clock = null; }
        };
        document.addEventListener("visibilitychange", visibility);
        visibility();
      }
      video.play().catch(() => { if (active) stop(); });
    }
    let signal = false;
    const audioStatus = () => {
      if (!active) return;
      const paused = ctx.state !== "running" || transport.state !== "running";
      needsGesture?.(paused);
      if (stream && audio?.readyState !== "live") status("Shared audio ended. Video is still live.");
      else if (paused) status("Use Enable audio to resume.");
      else if (stream && !signal) status("Audio ready. Waiting for sound from the source.");
      else status(monitor ? sound.notice : "Sharing audio. You hear the original source to avoid echo.");
    };
    const listen = async () => {
      if (!ctx) return;
      if (ctx !== transport) await Promise.all([ctx.resume(), transport.resume()]);
      else await ctx.resume();
      if (active && pcm) audioStatus();
    };
    const startAudio = async () => {
      try {
        // Monitor the original capture locally. Only a host with a
        // different device rate needs a separate context for the relay.
        ctx = stream && monitor ? new AudioContext() : new AudioContext({ sampleRate: 48000 });
        transport = ctx.sampleRate === 48000 ? ctx : new AudioContext({ sampleRate: 48000 });
        listen().catch(() => { if (active) status("Use Enable audio to listen."); });
        await transport.audioWorklet.addModule("/screen-share-pcm.js");
        if (!active) return;
        pcm = new AudioWorkletNode(transport, "screen-share-pcm", {
          numberOfInputs: stream ? 1 : 0, numberOfOutputs: stream ? 0 : 1,
          outputChannelCount: stream ? [] : [2], channelCount: 2, channelCountMode: "explicit", processorOptions: { sender: !!stream, generation } });
        ctx.onstatechange = transport.onstatechange = audioStatus;
        if (stream) {
          if (audio?.readyState !== "live") { audioStatus(); return; }
          audio.onended = audioStatus;
          source = ctx.createMediaStreamSource(stream);
          sender = transport === ctx ? source : transport.createMediaStreamSource(stream);
          sender.connect(pcm);
          pcm.port.onmessage = ({ data }) => {
            if (!active || audio.readyState === "ended") return;
            if (!signal) {
              const samples = new Int16Array(data, 8);
              for (let i = 0; i < samples.length; i++) {
                if (Math.abs(samples[i]) < 32) continue;
                signal = true;
                audioStatus();
                break;
              }
            }
            if (audience.audio) send(data);
            pcm.port.postMessage(data, [data]);
          };
        }
        if (!monitor) { audioStatus(); return; }
        // Upmix mono before splitting. A panner on the whole stereo stream
        // would fold the far channel into the near one as the listener turns.
        const stereo = ctx.createGain(), split = ctx.createChannelSplitter(2);
        stereo.channelCountMode = "explicit";
        stereo.channelCount = 2;
        (source || pcm).connect(stereo).connect(split);
        const route = channel => {
          const speaker = ctx.createStereoPanner(), gain = ctx.createGain();
          speaker.pan.value = channel ? 1 : -1;
          gain.gain.value = 0;
          // Add a little of this channel minus the opposite channel to
          // the stereo source. Mono and centre material pass through unchanged.
          const direct = ctx.createGain(), cross = ctx.createGain();
          cross.gain.value = 0;
          split.connect(direct, channel).connect(speaker);
          split.connect(cross, 1 - channel).connect(speaker);
          speaker.connect(gain).connect(ctx.destination);
          return { speaker, gain, direct, cross };
        };
        left = route(0);
        right = route(1);
        // Schedule the initial mix even if the hub is hidden or the
        // context is waiting to resume. The next frame tracks movement.
        update(true);
        audioStatus();
      } catch {
        if (active) status("Shared audio unavailable. Check your browser’s audio settings.");
      }
    };
    const mix = (output, pan, gain, t, ease, width = 0) => {
      if (output.width !== width) {
        output.width = width;
        output.direct.gain.setTargetAtTime(1 + width, t, .05);
        output.cross.gain.setTargetAtTime(-width, t, .05);
      }
      output.speaker.pan.setTargetAtTime(pan, t, .05);
      output.gain.gain.setTargetAtTime(gain, t, ease);
    };
    const place = (point, t, wall) => {
      const through = sound.transmission(point, ear);
      const dx = point.x - ear.x, dz = point.z - ear.z;
      const distance = Math.hypot(dx, dz);
      const beyond = Math.min(10, Math.max(0, distance - 2));
      const fx = ear.fx, fz = ear.fz;
      const facing = Math.hypot(fx, fz);
      const pan = (dz * fx - dx * fz) / Math.max(.001, distance * facing);
      // The widely spaced wall speakers follow their physical bearings.
      let bearing = pan;
      let outside = 0;
      const opening = through && sound.opening?.(ear);
      if (opening) {
        const ox = opening.x - ear.x, oz = opening.z - ear.z;
        const range = Math.hypot(ox, oz);
        outside = Math.min(1, range / opening.reach);
        // Ease toward the opening without collapsing both channels on the threshold.
        const openingPan = (oz * fx - ox * fz) / Math.max(.001, range * facing);
        bearing += (openingPan - bearing) * Math.min(wall ? .6 : 1, range * .5);
      }
      const local = BL.sound.muted ? 0 : BL.sound.master * volume;
      // Leave more of the sound in the last few metres of the open passage.
      const fade = 1 - outside * outside * (2 - outside);
      const gain = local * through * (1 - .01 * beyond) * fade;
      const ease = local && through && outside ? .11 : .035;
      if (wall) {
        mix(wall, BL.math.clamp(bearing, -1, 1), gain * Math.SQRT1_2, t, ease);
        return;
      }
      // Reserve peak headroom for opposite-polarity channels. At full
      // volume the original signal already uses all available headroom.
      const width = local > 0 ? Math.min(.12, (1 - local) / (2 * local)) : 0;
      const balance = bearing * (.012 * beyond + .38 * outside);
      mix(left, -1, gain * (1 - Math.max(0, balance)), t, ease, width);
      mix(right, 1, gain * (1 + Math.min(0, balance)), t, ease, width);
    };
    const update = (initial = false) => {
      if (!right || !initial && ctx.state !== "running") return;
      const t = ctx.currentTime;
      if (sound.stereo?.()) {
        place(sound.left, t, left);
        place(sound.right, t, right);
      } else place(sound.point, t, null);
    };
    let pictures = 0;
    const packet = async (data, magic) => {
      if (stream) return;
      if (magic === 0x31414c42) {
        if (data.byteLength === 16392 && pcm && ctx.state === "running") pcm.port.postMessage(data, [data]);
        return;
      }
      if (decoding) return;
      const generation = pictures;
      decoding = true;
      try {
        const image = await createImageBitmap(new Blob([new Uint8Array(data, 8)], { type: "image/jpeg" }));
        if (active && generation === pictures && image.width === 640 && image.height === 360) paint(image, 640, 360);
        image.close();
      } catch { /* The next frame is independently decodable. */ }
      finally { decoding = false; }
    };
    const dispose = () => {
      active = false;
      if (visibility) { document.removeEventListener("visibilitychange", visibility); visibility(); }
      crop?.dispose(); clearTimeout(pending); clearInterval(refreshFrame);
      if (video) { video.cancelVideoFrameCallback?.(frame); video.pause(); video.srcObject = null; video.remove(); }
      if (stream) for (const track of stream.getTracks()) { track.onended = null; track.stop(); }
      pcm?.port.close();
      if (ctx) ctx.onstatechange = null;
      if (transport) transport.onstatechange = null;
      source?.disconnect();
      if (sender !== source) sender?.disconnect();
      if (transport !== ctx) transport?.close();
      pcm?.disconnect();
      ctx?.close();
    };
    const resume = next => {
      generation = next;
      pcm?.port.postMessage(next);
    };
    return { video, crop, browser, monitor, update, packet, resume, dispose, startAudio, listen, discardPicture: () => { pictures++; }, volume: value => { volume = value; } };
  };
  BL.screenShare = { select, origin, create };
})();
