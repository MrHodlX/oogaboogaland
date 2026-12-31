// The visitor's hands on the ice. A mouse, the keyboard, a controller and two thumbs all end up as the same few wishes
// for ice-shootout-rules.js: skate, carry the puck across, drag it in, wind up, let go, and where to aim.
//
// Every device has its own skill stick. Mouse: the puck goes where the mouse does, across, in and out, and stays where it is left, the
// pointer aims, the left button is a wrist shot and the right a slap shot; the mouse is held while he plays, so a wide deke
// never runs off the window. Keys: the arrows. Controller: the right stick, across to carry, back then forward
// for a slap shot, forward alone for a snap shot. Touch: the right thumb, the same way, and holding still loads a wrist shot.
(() => {
  "use strict";

  const BL = window.BL;
  const LOW = .24, MID = .95, HIGH = 1.3, CORNER = .98;
  // Thumb travel in CSS pixels: a tap, a full stick, a sprint, and how far the stick lags a wandering thumb.
  const TAP = 12, STICK = 52, SPRINT = 80, LEASH = 104, REACH = 48;
  // How far the mouse carries the stick across for half the window's height, and how long it stays before it drifts home.
  // PULLS is the same for bringing it in and pushing it out, and SPINS how long a press of the spin waits for its chance.
  const CARRIES = 4.4, PULLS = 3.6, STAYS = 1.5, SPINS = .16;
  // A hand never moves dead level, so a little in or out is not a drag.
  const drag = v => Math.abs(v) < .14 ? 0 : (v - Math.sign(v) * .14) / .86;
  const HOLD = .2, FLICK = 620, PATIENCE = .2, IDLE = 2500;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const damp = (speed, dt) => 1 - Math.exp(-speed * dt);
  const dead = v => Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84;
  const CARRY = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
  const KEYS = [...CARRY, "KeyW", "KeyA", "KeyS", "KeyD", "KeyE", "KeyF", "KeyQ", "Space", "ShiftLeft", "ShiftRight"];
  const locked = el => !!el && document.pointerLockElement === el;

  // `lens.under(x, y, z)` puts the point under the pointer at depth z into `lens.ray`. `on` is what the game does with the
  // presses that are not play: skip, swap (hands), pick (a hand), view (his eyes or behind him), close and wake (its sound).
  const create = ({ dialog, surface, input, game, lens, stage, on }) => {
    const pads = BL.gamepad, B = pads.BUTTON;
    const keys = Object.create(null);
    const thumb = cls => ({ id: -1, x: 0, y: 0, x0: 0, y0: 0, vx: 0, vy: 0, at: 0, held: 0, mode: "", el: null, knob: null, cls });
    const left = thumb("ice-stick-left"), right = thumb("ice-stick-right");
    const mouse = { id: -1, x: 0, y: 0, px: 0, py: 0, seen: false, wrist: false, slap: false, swing: 0, reel: 0, still: 0, at: -1e9 };
    const pad = { was: 0, wind: false, wait: 0, up: false };
    let device = window.matchMedia("(pointer: coarse)").matches ? "touch" : "mouse", quick = 0, corner = 1, winding = false, spin = 0;

    // Two faint rings show a thumb where its stick is.
    for (const t of [left, right]) {
      t.el = document.createElement("div"); t.knob = document.createElement("i");
      t.el.className = "ice-stick " + t.cls; t.el.setAttribute("aria-hidden", "true");
      t.el.append(t.knob); dialog.append(t.el);
    }
    const draw = t => {
      const live = t.id >= 0;
      t.el.classList.toggle("ice-stick-live", live);
      t.el.style.left = live ? t.x0 + "px" : ""; t.el.style.top = live ? t.y0 + "px" : "";
      const dx = t.x - t.x0, dy = t.y - t.y0, k = Math.min(1, STICK / Math.max(1, Math.hypot(dx, dy)));
      t.knob.style.transform = live ? `translate(${dx * k}px, ${dy * k}px)` : "";
    };
    const use = what => { if (device !== what) { device = what; dialog.dataset.device = what; } };

    // With nowhere chosen the shot goes to the corner the goalie leaves open.
    const open = () => {
      const k = game.keeper, p = game.puck, line = p.x * k.z / Math.max(k.z + .1, p.z), off = k.x - line;
      return Math.abs(off) > .06 ? -Math.sign(off) : Math.sign(p.x - game.me.x) || game.me.hand;
    };
    const aim = (x, y, dt) => {
      const k = dt > 0 ? damp(16, dt) : 1;
      input.aim.x += (x - input.aim.x) * k; input.aim.y += (y - input.aim.y) * k;
    };
    const snap = (x, y) => { aim(x, y, 0); quick = 2; };

    const clear = () => {
      for (const code of KEYS) keys[code] = false;
      for (const t of [left, right]) { t.id = -1; t.mode = ""; draw(t); }
      mouse.id = -1; mouse.wrist = mouse.slap = false; mouse.swing = mouse.reel = 0;
      pad.wind = false; pad.wait = 0; quick = spin = 0; winding = false;
      input.x = input.z = input.side = input.pull = 0;
      input.shoot = input.slap = input.fake = input.burst = input.spin = false;
    };
    // The next puck starts with empty hands, but a thumb or a key that skates keeps skating.
    const clearShot = () => {
      keys.Space = keys.KeyF = keys.ArrowUp = keys.ArrowDown = false;
      mouse.wrist = mouse.slap = false; mouse.swing = mouse.reel = 0;
      if (right.id >= 0) { right.mode = "done"; }
      pad.wind = false; pad.wait = 0; pad.up = true; quick = spin = 0; winding = false;
      input.shoot = input.slap = input.fake = input.spin = false; input.side = input.pull = 0;
      input.aim.x = 0; input.aim.y = MID;
    };

    const readKeys = dt => {
      const x = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), z = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
      const side = (keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0);
      if (keys.Space) input.shoot = true;
      if (keys.ArrowDown || keys.KeyF) input.slap = true;
      if (keys.ShiftLeft || keys.ShiftRight) input.burst = true;
      if (side) input.side = side;
      if (keys.KeyE) input.pull = 1;
      if (device === "keys" && winding) {
        // Wound up, he glides and the same keys pick the corner.
        aim(x ? x * CORNER : corner * CORNER * .86, z < 0 ? HIGH : z > 0 ? LOW : MID, dt);
      } else if (x || z) { input.x = x; input.z = z; }
    };
    const readMouse = dt => {
      mouse.still += dt;
      if (mouse.still > STAYS) mouse.swing -= mouse.swing * damp(4.2, dt);
      if (mouse.still > .8) mouse.reel -= mouse.reel * damp(5, dt);
      if (device !== "mouse" || !mouse.seen) return;
      if (mouse.wrist) input.shoot = true;
      if (mouse.slap) input.slap = true;
      if (!input.side) input.side = mouse.swing;
      if (!input.pull) input.pull = drag(mouse.reel);
      lens.under(mouse.x, mouse.y, 0);
      input.aim.x = clamp(lens.ray.x, -1.5, 1.5); input.aim.y = clamp(lens.ray.y, .06, 1.8);
    };
    const readPad = dt => {
      const s = pads.state;
      if (!s.connected) { pad.was = 0; return; }
      const held = s.physical, pressed = held & ~pad.was;
      const lx = dead(s.rawLx), ly = dead(s.rawLy), rx = dead(s.rawRx), ry = dead(s.rawRy);
      pad.was = held;
      if (held || lx || ly || rx || ry) use("pad");
      if (device !== "pad") return;
      if (stage() !== "play") {
        if (stage() === "suit" && Math.abs(lx) > .6) on.pick(Math.sign(lx));
        if (pressed & B.y) on.swap();
        if (pressed & (B.a | B.menu)) { on.wake(); on.skip(); }
        return;
      }
      if (pressed & B.y) on.swap();
      if (pressed & B.x) on.view();
      if (pressed & B.rs) spin = SPINS;
      if (held & (B.rb | B.ls)) input.burst = true;
      if (held & (B.rt | B.a)) input.shoot = true;
      const reels = !!(held & B.lb);
      if (pad.wind) {
        if (ry > .3) pad.wait = 0; else pad.wait += dt;
        if (ry < -.3) pad.wind = false;
        else if (pad.wait > PATIENCE) { pad.wind = false; input.fake = true; }
        else input.slap = true;
        pad.up = true;
      } else {
        input.side = clamp(rx * 1.15, -1, 1);
        if (reels) input.pull = clamp(ry, -1, 1);
        else if (ry > .62 && Math.abs(rx) < .7) { pad.wind = true; pad.wait = 0; input.slap = true; }
        if (ry > -.3) pad.up = false;
        else if (!reels && !pad.up && ry < -.68 && Math.abs(rx) < .7) { pad.up = true; corner = open(); snap(lx ? clamp(lx * 1.25, -1, 1) * CORNER : corner * CORNER * .86, .8 - ly * .56); }
      }
      if (winding) aim(Math.abs(lx) > .2 ? clamp(lx * 1.25, -1, 1) * CORNER : corner * CORNER * .86, .8 - ly * .56, dt);
      else { input.x = lx; input.z = ly; }
    };
    const readThumbs = dt => {
      if (left.id >= 0) {
        const dx = left.x - left.x0, dy = left.y - left.y0, far = Math.hypot(dx, dy), k = 1 / Math.max(STICK, far);
        if (far > 5) { input.x = dx * k; input.z = dy * k; }
        if (far > SPRINT) input.burst = true;
      }
      if (right.id < 0) return;
      right.held += dt;
      const dx = right.x - right.x0, dy = right.y - right.y0;
      const flick = right.vy < -FLICK && Math.abs(right.vx) < 1.5 * -right.vy;
      if (right.mode === "wait") {
        if (Math.hypot(dx, dy) > TAP) right.mode = dy > 1.1 * Math.abs(dx) ? "wind" : "carry";
        else if (right.held > HOLD) right.mode = "load";
      }
      if (right.mode === "carry") {
        // The ring trails a thumb at full reach, so turning back answers at once.
        if (Math.abs(dx) > REACH) right.x0 = right.x - Math.sign(dx) * REACH;
        if (dy < 0) right.y0 = right.y;
        input.side = clamp(dx / REACH, -1, 1); input.pull = clamp((dy - 14) / 58, 0, 1);
      } else if (right.mode === "load") {
        const moved = Math.hypot(dx, dy) > TAP;
        input.shoot = true;
        aim(moved ? clamp(corner * CORNER * .86 + dx / 62, -CORNER, CORNER) : corner * CORNER * .86, clamp(MID - dy / 105, LOW, HIGH), dt);
      } else if (right.mode === "wind") {
        input.slap = true;
        aim(Math.abs(dx) > TAP ? clamp(dx / 58, -1, 1) * CORNER : corner * CORNER * .86, MID, dt);
      }
      if (flick && right.mode !== "done" && right.mode !== "wait") {
        const lean = clamp(right.vx / -right.vy * 1.7, -1, 1), lift = clamp(LOW + (-right.vy - FLICK) / 1700, LOW, HIGH);
        const x = Math.abs(lean) > .22 ? lean * CORNER : (winding ? corner : open()) * CORNER * .86;
        if (right.mode === "carry") snap(x, lift); else { aim(x, lift, 0); input.shoot = input.slap = false; }
        right.mode = "done";
      }
      // A thumb that has stopped is no longer flicking.
      const calm = Math.exp(-14 * dt); right.vx *= calm; right.vy *= calm;
    };
    // On the ice a controller's sticks and A belong to him, not to the buttons in the corner: Y and B do what they do.
    const corners = dialog.querySelectorAll(".ice-leave, .ice-turn");
    let quiet = false;
    const hush = () => {
      const on = device === "pad" && stage() !== "suit";
      if (on === quiet) return;
      quiet = on;
      for (const b of corners) b.inert = on;
      if (on) surface.focus();
    };
    // Once a frame, before the rules run. `shoot` and `slap` read from nothing, so letting go is what fires.
    const read = dt => {
      hush();
      input.x = input.z = input.side = input.pull = 0;
      input.shoot = input.slap = input.fake = input.burst = input.spin = false;
      readPad(dt);
      if (stage() !== "play") return;
      readKeys(dt); readMouse(dt); readThumbs(dt);
      input.spin = spin > 0 && !game.me.spin; spin = game.me.spin ? 0 : spin - dt;
      if (quick > 0) { quick--; input.shoot = true; input.slap = false; }
      const wind = (input.shoot || input.slap) && game.puck.held;
      if (wind && !winding) corner = open();
      winding = wind || game.me.strike > 0;
    };

    const pixels = (e, t) => {
      const dt = Math.max(1, e.timeStamp - t.at) / 1000, k = Math.min(1, dt * 40);
      t.vx += ((e.clientX - t.x) / dt - t.vx) * k; t.vy += ((e.clientY - t.y) / dt - t.vy) * k;
      t.x = e.clientX; t.y = e.clientY; t.at = e.timeStamp;
    };
    // Holding the pointer needs a press, and a browser that will not simply leaves it free.
    let holding = false;
    const hold = () => {
      if (holding || locked(surface) || stage() !== "play" || device === "touch" || device === "pad" || !surface.requestPointerLock) return;
      holding = true;
      try { surface.requestPointerLock()?.catch?.(() => { holding = false; }); } catch { holding = false; }
    };
    const free = () => { holding = false; if (locked(surface)) document.exitPointerLock(); };
    const held = () => {
      if (locked(surface)) { holding = true; return; }
      // Esc frees the pointer before the page hears it, so it still means leaving the ice.
      const was = holding; holding = false;
      if (was && stage() !== "off" && document.hasFocus()) on.close();
    };
    const point = e => {
      if (locked(surface)) {
        mouse.x = clamp(mouse.x + 2 * e.movementX / Math.max(1, dialog.clientWidth), -.98, .98);
        mouse.y = clamp(mouse.y - 2 * e.movementY / Math.max(1, dialog.clientHeight), -.98, .98);
        return;
      }
      mouse.x = e.clientX / Math.max(1, dialog.clientWidth) * 2 - 1;
      mouse.y = 1 - e.clientY / Math.max(1, dialog.clientHeight) * 2;
    };
    const buttons = e => { mouse.wrist = !!(e.buttons & 1); mouse.slap = !!(e.buttons & 2); };
    const down = e => {
      if (stage() === "off" || e.target.closest("button")) return;
      e.preventDefault(); e.stopPropagation(); on.wake(); surface.focus();
      if (e.button !== 0 && e.button !== 2) return;
      if (e.pointerType !== "mouse") use("touch");
      if (on.skip(true) || stage() !== "play") return;
      if (e.pointerType === "mouse") {
        use("mouse"); mouse.at = e.timeStamp; point(e); mouse.px = e.clientX; mouse.py = e.clientY;
        mouse.id = e.pointerId; mouse.seen = true; buttons(e); hold();
        if (mouse.wrist) quick = Math.max(quick, 1);
      } else {
        const t = e.clientX < dialog.clientWidth * .5 ? left : right;
        if (t.id >= 0) return;
        use("touch");
        t.id = e.pointerId; t.x = t.x0 = e.clientX; t.y = t.y0 = e.clientY; t.at = e.timeStamp; t.vx = t.vy = 0;
        t.held = 0; t.mode = "wait"; draw(t);
      }
      if (dialog.setPointerCapture && !locked(surface)) try { dialog.setPointerCapture(e.pointerId); } catch { /* The pointer has just been held or let go. */ }
    };
    const move = e => {
      if (stage() !== "play") {
        if (device === "pad" && e.pointerType === "mouse" && (e.movementX || e.movementY)) use("mouse");
        return;
      }
      const t = e.pointerId === left.id ? left : e.pointerId === right.id ? right : null;
      if (t) {
        pixels(e, t);
        if (t === left) {
          const dx = t.x - t.x0, dy = t.y - t.y0, far = Math.hypot(dx, dy);
          if (far > LEASH) { t.x0 = t.x - dx / far * LEASH; t.y0 = t.y - dy / far * LEASH; }
        }
        draw(t);
      } else if (e.pointerType === "mouse") {
        const unit = 2 / Math.max(1, dialog.clientHeight), mine = locked(surface);
        const dx = (mine ? e.movementX : e.clientX - mouse.px) * unit, dy = (mine ? e.movementY : e.clientY - mouse.py) * unit;
        point(e); buttons(e);
        if (mouse.seen && Math.hypot(dx, dy) > .002) {
          use("mouse"); mouse.still = 0; mouse.at = e.timeStamp;
          mouse.swing = clamp(mouse.swing + dx * CARRIES, -1, 1);
          mouse.reel = clamp(mouse.reel + dy * PULLS, -1, 1);
        }
        mouse.px = e.clientX; mouse.py = e.clientY; mouse.seen = true;
      }
    };
    const up = e => {
      const lost = e.type !== "pointerup";
      if (e.pointerId === left.id) { left.id = -1; draw(left); }
      else if (e.pointerId === right.id) {
        if (!lost) {
          pixels(e, right);
          const dx = right.x - right.x0, dy = right.y - right.y0;
          const flick = right.vy < -FLICK && Math.abs(right.vx) < 1.5 * -right.vy;
          // A tap, or a flick too quick for a frame to have seen it, is a snap shot.
          if (right.mode === "wait" && Math.hypot(dx, dy) <= TAP) snap(open() * CORNER * .86, .8);
          else if (flick && (right.mode === "wait" || right.mode === "carry"))
            snap(Math.abs(right.vx) > -.13 * right.vy ? clamp(right.vx / -right.vy * 1.7, -1, 1) * CORNER : open() * CORNER * .86, clamp(LOW + (-right.vy - FLICK) / 1700, LOW, HIGH));
        }
        right.id = -1; right.mode = ""; draw(right);
      } else if (e.pointerType === "mouse") {
        buttons(e);
        if (!mouse.wrist && !mouse.slap) mouse.id = -1;
      }
    };
    const keyDown = e => {
      if (stage() === "off") return;
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); on.close(); return; }
      const mine = KEYS.includes(e.code);
      if (e.target.closest("button") && (e.code === "Space" || e.key === "Enter" || e.key === "Tab")) return;
      if (e.repeat) { if (mine) e.preventDefault(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey || e.key === "Tab") return;
      on.wake();
      if (e.code === "KeyH") { e.preventDefault(); on.swap(); return; }
      if (e.code === "KeyV") { e.preventDefault(); on.view(); return; }
      if (stage() === "suit" && (e.code === "ArrowLeft" || e.code === "ArrowRight" || e.code === "KeyA" || e.code === "KeyD")) {
        e.preventDefault(); on.pick(e.code === "ArrowLeft" || e.code === "KeyA" ? -1 : 1); return;
      }
      if (on.skip()) { e.preventDefault(); return; }
      if (!mine) return;
      e.preventDefault();
      if (stage() !== "play") return;
      // The arrows are the stick, so touching one takes the aim from the pointer; so does shooting before the mouse moves.
      if (CARRY.includes(e.code) || !mouse.seen || e.timeStamp - mouse.at > IDLE) use("keys");
      keys[e.code] = true; hold();
      if (e.code === "KeyQ") spin = SPINS;
      if (e.code === "ArrowUp") {
        const x = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0), z = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
        snap(x ? x * CORNER : open() * CORNER * .86, z < 0 ? HIGH : z > 0 ? LOW : MID);
      } else if (e.code === "Space") {
        if (device === "keys") { corner = open(); aim((keys.KeyD ? CORNER : keys.KeyA ? -CORNER : corner * CORNER * .86), keys.KeyS ? LOW : MID, 0); }
        quick = Math.max(quick, 1);
      }
    };
    const keyUp = e => { e.stopPropagation(); if (KEYS.includes(e.code)) keys[e.code] = false; };
    const lose = () => { if (stage() !== "off") clear(); };
    const menu = e => e.preventDefault();
    const wheel = e => { if (stage() === "play" && Math.abs(e.deltaY) > 2) on.view(e.deltaY < 0); };
    const events = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["lostpointercapture", up], ["keydown", keyDown], ["keyup", keyUp], ["contextmenu", menu], ["wheel", wheel]];
    for (const [name, fn] of events) dialog.addEventListener(name, fn);
    window.addEventListener("blur", lose); document.addEventListener("pointerlockchange", held);
    dialog.dataset.device = device;

    const rumble = (strong, weak, ms) => { if (device === "pad") pads.rumble(strong, weak, ms); };
    return { read, clear, clearShot, rumble, hold, free, get device() { return device; },
      // The mouse always shows where a shot would go; the others once he winds up.
      get aiming() { return device === "mouse" ? mouse.seen : winding; },
      dispose: () => { free(); window.removeEventListener("blur", lose); document.removeEventListener("pointerlockchange", held); } };
  };

  BL.iceShootoutControls = { create };
})();
