// Capture the completed world and its isolated wall cover. Never copy the UI overlay or the document.
// Travel keeps an established peer silent. Losing the session requires another explicit host gesture.
(() => {
  "use strict";
  const BL = window.BL;
  let safe = false, current = null;
  const camera = BL.broadcastCamera;
  // Only a confirmed, detached broadcast may continue when the page is hidden.
  const liveDrone = () => !!current && camera.hovering;
  let layer = null, coverReady = false, masked = null;
  // The laptop, projector and keypad must also disappear from mirrors.
  // Only remember nodes that were visible before this synchronous pass.
  const omitted = [null, null, null];
  let count = 0;
  const hide = node => {
    if (!node.visible) return;
    omitted[count++] = node;
    node.visible = false;
  };
  const cover = overlay => {
    if (!current || camera.detached || !current.due()) return null;
    if (!layer || layer.canvas.width !== overlay.width || layer.canvas.height !== overlay.height) {
      layer ||= document.createElement("canvas").getContext("2d");
      layer.canvas.width = overlay.width;
      layer.canvas.height = overlay.height;
      layer.setTransform(overlay.getContext("2d").getTransform());
    } else {
      layer.save(); layer.resetTransform(); layer.clearRect(0,0,overlay.width,overlay.height); layer.restore();
    }
    coverReady = true;
    return layer;
  };
  const pause = () => {
    camera.stop(); layer = masked = null;
    safe = false;
    if (current) current.pause();
  };
  // Recheck the actual scene on arrival, including a redirected or cancelled trip.
  // Never switch a pending drone preview to My View while negotiating.
  const crossing = () => {
    safe = false;
    if (!current && !camera.controlling && !camera.detached && !camera.available) return;
    if (!current || !camera.active || document.hidden) return pause();
    if (current.held) return;
    current.hold();
    camera.leaveScene();
    layer = masked = null;
  };
  const prepare = (scene, canvas, renderer, rigs, dt) => {
    coverReady = false;
    const net = BL.net.state;
    if (net.changingZone) return crossing();
    safe = (!document.hidden || liveDrone()) && (net.room === "live" || BL.chatCall.fixture) &&
      scene.id !== "studio" && !scene.wip && BL.scenes[scene.id] === scene;
    if (!safe) {
      if (current || camera.controlling || camera.detached || camera.available) pause();
      return;
    }
    // A host may share their own visit once the room has admitted them.
    if ("gameplayReady" in scene && scene.gameplayReady !== true) return crossing();
    // Decide once. Crossing the sampling deadline during the overlay pass
    // must never publish a frame without its rock cover.
    current?.beginFrame();
    try {
      if (current?.due()) scene.maskGameplay?.(hide);
      if (!camera.step(scene,canvas,renderer,rigs,dt,current)) return pause();
      // The host still sees room screens and PIN pads. Save a clean pass for
      // the outgoing picture, then let the director draw the local view last.
      if (count && current && !camera.detached) {
        BL.pilot.settle(scene.camera);
        if (!renderer.render(scene.root,scene.camera,scene.renderOpts,rigs)) return pause();
        masked ||= document.createElement("canvas").getContext("2d", { alpha: false });
        if (masked.canvas.width !== canvas.width) masked.canvas.width = canvas.width;
        if (masked.canvas.height !== canvas.height) masked.canvas.height = canvas.height;
        masked.drawImage(canvas,0,0);
      } else if (current?.due()) masked = null;
    } catch (error) { pause(); throw error; }
    finally {
      while (count) {
        omitted[--count].visible = true;
        omitted[count] = null;
      }
    }
  };
  const frame = (scene, canvas, drawn) => {
    if (!current) return;
    if (!safe && current.held) return;
    if (!safe || !drawn) return pause();
    // Retro cabinets paint their game over the glass on the private HUD.
    // Take only the isolated game canvas, as the arcade hall does.
    if (!camera.detached && current.due()) {
      const source = masked?.canvas || scene.arcadeScreen || canvas;
      current.draw(source,camera.fade,coverReady ? layer.canvas : null,source,scene.paintGameplay);
    }
  };
  const open = (blocked) => {
    if (!safe || current || document.hidden) throw Error("Gameplay paused");
    const canvas = document.createElement("canvas"), context = canvas.getContext("2d", { alpha: false });
    const stream = canvas.captureStream(30), picture = stream.getVideoTracks()[0];
    if (!context || !picture) { picture?.stop(); throw Error("Capture unavailable"); }
    let sound;
    try { sound = BL.sound.soundscape(); }
    catch (error) { picture.stop(); throw error; }
    stream.addTrack(sound.track);
    let last = -Infinity, height = 720, due = false, muted = false, timer = 0;
    // Keep producing frames for watchers during a long load or admission check.
    // Draw only on the outgoing canvas. No game pixels or scene references.
    const blank = () => {
      context.fillStyle = "#101414";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#eee";
      context.textAlign = "center";
      context.font = "24px sans-serif";
      context.fillText("Gameplay hidden", canvas.width / 2, canvas.height / 2);
      const x = (Math.floor(performance.now() / 500) % 3 - 1) * 12;
      context.fillRect(canvas.width / 2 + x - 2, canvas.height / 2 + 16, 4, 4);
      picture.enabled = true;
    };
    const close = () => {
      if (current !== capture) return;
      if (timer) clearInterval(timer);
      current = null; camera.stop(); layer = masked = null;
      picture.enabled = false;
      picture.stop();
      sound.close();
      canvas.width = canvas.height = 1;
    };
    const capture = {
      stream, close, pause() { close(); blocked(); },
      held: false,
      hold() {
        this.held = true;
        due = false;
        picture.enabled = sound.track.enabled = false;
        timer = setInterval(blank, 500);
      },
      mute(on) { muted = on; sound.track.enabled = !on && !this.held; },
      lower() { height = 360; },
      beginFrame() { due = this.held || performance.now() - last >= 1000 / 30 - 1; },
      due() { return due; },
      draw(source, fade, cover, size = source, paint = null) {
        last = performance.now();
        // A replacement stone texture still uses the host's native frame shape.
        const w = size.width, h = size.height;
        if (!w || !h) return pause();
        const scale = Math.min(1, height / Math.min(w, h), height * 16 / 9 / Math.max(w, h));
        const width = Math.max(2, Math.round(w * scale / 2) * 2), rows = Math.max(2, Math.round(h * scale / 2) * 2);
        if (canvas.width !== width || canvas.height !== rows) { canvas.width = width; canvas.height = rows; }
        try {
          context.drawImage(source, 0, 0, width, rows);
          if (cover) context.drawImage(cover,0,0,width,rows);
          if (paint) paint(context,width,rows);
          if (fade) {
            context.globalAlpha=fade;
            context.fillStyle="#000";
            context.fillRect(0,0,width,rows);
            context.globalAlpha=1;
          }
          if (this.held) {
            clearInterval(timer);
            timer = 0;
            this.held = false;
            picture.enabled = true;
            sound.track.enabled = !muted;
            camera.refresh();
          }
          if (document.hidden) picture.requestFrame?.();
        } catch { pause(); }
      }
    };
    current = capture;
    return capture;
  };
  BL.gameplayCapture = { prepare, cover, frame, open, pause, crossing, get safe() { return safe; },
    get held() { return !!current?.held; }, get liveDrone() { return liveDrone(); } };
})();
