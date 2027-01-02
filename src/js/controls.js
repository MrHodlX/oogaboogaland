(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { clamp } = BL.math;
  const gamepad = BL.gamepad, { ACTION: PAD, state: pad } = gamepad, padActions = pad.actions;
  const KEYS = {
    w: "forward", s: "back", a: "left", d: "right", q: "yawLeft", e: "yawRight", r: "pitchDown", f: "pitchUp",
    z: "up", " ": "up", x: "down", arrowup: "forward", arrowdown: "back", arrowleft: "left", arrowright: "right", shift: "sprint"
  };
  // The help panel reads the same movement bindings as the input handler.
  const keysFor = (...actions) => Object.keys(KEYS).filter(key => actions.includes(KEYS[key]));
  // Discrete shortcuts shared by scene handlers and their reference rows.
  const SHORTCUTS = { view: ["x"], resetView: ["0"], weapon: ["1", "2"], swapWeapon: ["g"], attack: ["v"], reload: ["r"], bash: ["f"], jetpack: ["j"], actor: ["t"], pet: ["p"], escape: ["escape"], start: ["enter"], item: ["e", "shift"], autopilot: ["g"], spacewalk: ["v"], mineView: ["v"], crack: ["c"], pause: ["p"], act: [" ", "enter"] };
  const shortcutKeys = action => SHORTCUTS[action];
  Object.assign(SHORTCUTS, { north: ["n"], twirl: ["n"], horn: ["h"], tomato: ["t"], throwWallet: ["y"], grab: ["g"], ghost: ["g"], smash: ["1"], chest: ["c"], hand: ["h"], linkAll: ["l"] });
  const matches = (e, action) => SHORTCUTS[action].includes(e.key.toLowerCase());
  const resets = new Set();
  const resetAll = () => { for (const reset of resets) reset(); };
  const KNOB = 18;
  // A thumb this many ring radii from the stick's middle runs, until it comes back inside the ring.
  const RUN_PAST = 1.15;
  // A driven Ooga's stick, in ring radii of travel from where the thumb came down: how much does nothing, where the walk
  // is at full speed, and how gently it starts in between.
  const REST = 0.1, FULL = 0.75, EASE = 1.3;
  // A press that strays no farther and lifts no later is a tap on the world, as interact.js reads one.
  const TAP_PX = 7, TAP_MS = 420, TOGETHER_MS = 150;
  // Only a close pair can borrow the move corner for a pinch. Keep widely spaced thumbs independent in either
  // order, even on a tall phone. Two fingers outside the corner can still pinch from any distance.
  const pinchPair = (ms, dx, dy) => ms <= TOGETHER_MS && Math.hypot(dx, dy) <= Math.min(180, window.innerWidth * 0.36);
  // On a fresh touch, a primary finger starts a new sequence. With another thumb still down, a native pointer
  // we captured must still belong to us. Generated events have no browser capture.
  const staleTouch = (el, id, e) => e.isPrimary || id === e.pointerId || e.isTrusted && !el.hasPointerCapture(id);
  // A touch keeps its original target as it slides. Another thumb lifting must leave a held action alone.
  // When even touchend went missing, the next press tells us whether the old pointer still owns the button.
  const lostButtonTouch = (button, id, e) => {
    if (e.type === "pointerdown") return e.pointerType === "touch" && staleTouch(button, id, e);
    for (let i = 0; i < e.touches.length; i++) if (button.contains(e.touches[i].target)) return false;
    return true;
  };
  // iOS Safari takes a press this near the screen's side for its own swipe back.
  const EDGE_PX = 32;
  // A looking thumb pushed on to this near the screen's side has no room left, so the view goes on turning that way, at
  // full speed `TURN_FULL` farther out.
  const TURN_PX = 44, TURN_FULL = 28;
  // A visitor can have that thumb push like a stick instead (Controls, `setStickLook`): the view turns the way it is held
  // from where it came down, at full speed `STICK_PX` out, or sooner where the screen ends, until it is back or lifts.
  const STICK_PX = 56, STICK_KEY = "ooga-look-stick";
  let stickLook = false;
  try { stickLook = localStorage.getItem(STICK_KEY) === "1"; } catch {}
  const TOUCH_EVENTS = ["touchstart", "touchmove", "touchend", "touchcancel"];
  const THUMB_EVENTS = ["pointerdown", "pointermove", "pointerup", "pointercancel", "lostpointercapture"];
  // How long after a press's pointer lifts its own click may still arrive (a phone sends it a beat later).
  const CLICK_GRACE = 1000;
  const SHIFT_KEYS = ["ShiftLeft", "ShiftRight", "Shift"];
  const keyName = (e) => e.key === "Shift" && (e.code === "ShiftRight" || e.location === 2) ? "peek" : KEYS[e.key.toLowerCase()];
  const uiKey = (e) => e.target && (e.target.isContentEditable || e.target.closest
    && (e.target.closest("input, textarea, select, [role='dialog'], dialog, .sheet")
      || (e.key === "Tab" || e.key === "Enter" || e.key === " ") && e.target.closest("button, a[href], summary, [role='button']")));
  // Joystick state x/y track the pointer normalized to -1..1. `run` is the thumb pushed past the ring (`RUN_PAST`), a
  // touch screen's Left Shift, in the scenes that run (`runs`): the knob stands out on the ring while it lasts.
  // A stick must let go on every way a press can end, or the Ooga walks on with no finger down. iOS Safari ends a
  // touch without its pointerup when a system gesture (Control Centre, the notification swipe, the home bar) or the
  // toolbar under the sticks takes it, and a press lifted while the page is backgrounded or its input is held through
  // a change of scene never reports its end at all. So beyond up, cancel and lost capture, a stick lets go when the
  // page loses focus or is hidden, and when a touch event shows its finger is no longer on the screen; and a fresh
  // press on the stick always takes it over, so tapping the stick again stops a walk whose end went missing.
  // `soft` is a driven Ooga's stick: its ring grows while held (style.css), and comes to a thumb that comes down on the
  // view beside it (`land`) until the lift.
  const joystick = (el, runs = false, soft = false) => {
    const knob = el.firstElementChild;
    // `touch`: the identifier of the finger on the stick, from its touchstart, which `touches` names on every later
    // touch event while that finger is down (pointer ids and touch identifiers are unrelated numbers).
    const s = { x: 0, y: 0, run: false, id: null, touch: null };
    // A soft stick's press: the middle its push is measured from (the ring's own, or where the thumb came down on the
    // view), when, the ring's radius at rest, `view` for one on the view, `moved` once it is no tap, `end` told how it ended.
    const press = { x: 0, y: 0, at: 0, radius: 1, view: false, moved: false, end: null };
    const setRun = (on) => {
      if (s.run === on) return;
      s.run = on;
      el.toggleAttribute("data-run", on);
    };
    const follow = (e) => {
      const dx = e.clientX - press.x, dy = e.clientY - press.y, d = Math.hypot(dx, dy), push = d / press.radius;
      if (d > TAP_PX) press.moved = true;
      setRun(runs && push > (s.run ? 1 : RUN_PAST));
      const ring = el.offsetWidth / 2, room = s.run ? ring : ring - knob.offsetWidth / 2, k = s.run || d > room ? room / d : 1;
      knob.style.transform = `translate(${Math.round(dx * k)}px, ${Math.round(dy * k)}px)`;
      const speed = d ? Math.pow(clamp((push - REST) / (FULL - REST), 0, 1), EASE) / d : 0;
      s.x = dx * speed;
      s.y = -dy * speed;
    };
    const onMove = (e) => {
      if (e.pointerId !== s.id) return;
      if (soft) { follow(e); return; }
      const r = el.getBoundingClientRect();
      const max = Math.max(1, r.width / 2 - KNOB);
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy), ring = r.width / 2;
      setRun(runs && d > ring * (s.run ? 1 : RUN_PAST));
      if (d > max) {
        dx *= max / d;
        dy *= max / d;
      }
      const out = s.run ? ring / max : 1;
      knob.style.transform = `translate(${Math.round(dx * out)}px, ${Math.round(dy * out)}px)`;
      s.x = dx / max;
      s.y = -dy / max;
    };
    // `tap`: the event that lifted a thumb from the view before it moved.
    const release = (tap = null) => {
      const end = press.end;
      press.view = press.moved = false;
      press.end = null;
      s.id = s.touch = null;
      s.x = s.y = 0;
      setRun(false);
      knob.style.transform = "";
      el.classList.remove("live");
      if (soft) el.style.transform = "";
      if (end) end(tap);
    };
    const letGo = () => release();
    const hold = (e, view) => {
      // Read at rest, so a press still held from before (its end unheard) lets go first.
      const touch = s.touch;
      if (s.id !== null) release();
      s.touch = touch;
      const r = el.getBoundingClientRect(), half = r.width / 2;
      press.view = view; press.at = e.timeStamp; press.radius = Math.max(1, half);
      press.x = view ? e.clientX : r.left + half; press.y = view ? e.clientY : r.top + half;
      if (!view) return;
      const x = clamp(e.clientX, half + 6, window.innerWidth - half), y = clamp(e.clientY, half, window.innerHeight - half - 6);
      el.style.transform = `translate(${Math.round(x - r.left - half)}px, ${Math.round(y - r.top - half)}px)`;
    };
    const onDown = (e) => {
      // One finger per stick: a new press while the stick still holds one means the old one ended unseen (a lift the
      // page never heard), so the new press takes over instead of being refused, which would leave the stale push
      // walking with no way to stop it. The cost is that a second finger landing on the same stick takes it from the
      // first, which only a thumb shuffle on one stick does; the first finger's later events no longer match `s.id`.
      e.preventDefault();
      if (e.pointerType !== "touch") s.touch = null;
      if (soft) hold(e, false);
      s.id = e.pointerId;
      el.setPointerCapture(e.pointerId);
      el.classList.add("live");
      onMove(e);
    };
    const onUp = (e) => {
      if (e.pointerId !== s.id) return;
      release(e.type === "pointerup" && press.view && !press.moved && e.timeStamp - press.at < TAP_MS ? e : null);
    };
    // A finger that came down on the view takes the stick when that is the stick's own corner: the lower part of the
    // screen's left side. `end` hears the lift, with its event if the finger only tapped.
    s.land = (e, end) => {
      if (s.id !== null || !el.getClientRects().length || getComputedStyle(el).visibility === "hidden") return false;
      const r = el.getBoundingClientRect(), w = window.innerWidth, h = window.innerHeight;
      if (e.clientX > Math.max(w * 0.42, r.right) || e.clientY < Math.min(h * (h > w ? 0.5 : 0.32), r.top)) return false;
      s.touch = null;
      hold(e, true);
      press.end = end;
      s.id = e.pointerId;
      el.setPointerCapture(e.pointerId);
      el.classList.add("live");
      return true;
    };
    // The press that took the stick from the view, given back when `e` came down so soon after it, and so near, that
    // the two are a pinch; else null.
    s.unland = (e) => {
      if (!press.view) return null;
      if (staleTouch(el, s.id, e)) { release(); return null; }
      if (press.moved || !pinchPair(e.timeStamp - press.at, e.clientX - press.x, e.clientY - press.y)) return null;
      const first = { pointerId: s.id, pointerType: "touch", clientX: press.x, clientY: press.y };
      press.end = null;
      release();
      return first;
    };
    // Every touch event lists every finger still down: when the stick's finger is not among them, its end was lost.
    // A touchstart on the stick only updates which finger it follows, so it holds whichever of its pointerdown and
    // touchstart the browser sends first.
    const onTouch = (e) => {
      if (e.type === "touchstart") for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        // One that took the stick from the view keeps the view as its target, so its place tells it.
        if (t.target instanceof Node && el.contains(t.target)
          || press.view && s.touch === null && Math.hypot(t.clientX - press.x, t.clientY - press.y) < 1) s.touch = t.identifier;
      }
      if (s.id === null || s.touch === null) return;
      for (let i = 0; i < e.touches.length; i++) if (e.touches[i].identifier === s.touch) return;
      release();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") release();
    };
    // A corner press can miss its touch identifier if touchstart came first. A fresh primary finger anywhere
    // (even on JUMP) starts a new sequence and cannot still be walking with the old one.
    const onFreshTouch = (e) => {
      if (press.view && e.pointerType === "touch" && e.isPrimary) release();
    };
    const listen = (on) => {
      const method = on ? "addEventListener" : "removeEventListener";
      if (soft) window[method]("pointerdown", onFreshTouch, true);
      el[method]("pointerdown", onDown);
      el[method]("pointermove", onMove);
      el[method]("pointerup", onUp);
      el[method]("pointercancel", onUp);
      el[method]("lostpointercapture", onUp);
      for (const type of TOUCH_EVENTS) window[method](type, onTouch, { capture: true, passive: true });
      window[method]("blur", letGo);
      window[method]("pagehide", letGo);
      document[method]("visibilitychange", onHidden);
    };
    let listening = true;
    listen(true);
    s.reset = letGo;
    s.resume = () => {
      if (listening) return;
      listening = true;
      listen(true);
    };
    s.dispose = () => {
      if (!listening) return;
      listening = false;
      listen(false);
      release();
    };
    return s;
  };
  // The stick of the Ooga driven by touch, while there is one: interact.js offers it each finger that comes down on the
  // view (`land`, `unland`), and shows where the other thumb is turning the view (`markLook`, away without an event).
  let floating = null;
  // `pushX` and `pushY` are the thumb's push as a stick, -1..1 from where it came down (`homeX`, `homeY`).
  const lookThumb = { on: false, id: null, x: 0, y: 0, homeX: 0, homeY: 0, low: 0, high: 0, turn: 0, pushX: 0, pushY: 0 };
  const driving = () => !!floating;
  const land = (e, end = null) => !!floating && e.pointerType === "touch" && floating.land(e, end);
  const unland = (e) => floating && e.pointerType === "touch" ? floating.unland(e) : null;
  // How far of a full push a thumb has gone along one axis, with `room` left that way where it came down.
  const pushed = (d, room) => d / clamp(room - 4, 12, STICK_PX);
  const placeAt = (el, x, y) => { el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`; };
  // `dx` and `dy` are the thumb's travel since it was last heard, so a look's first ones tell where it came down.
  const markLook = (e = null, dx = 0, dy = 0) => {
    const mark = document.getElementById("look-mark");
    lookThumb.turn = lookThumb.pushX = lookThumb.pushY = 0;
    if (e) {
      const x = e.clientX, y = e.clientY;
      if (!lookThumb.on) { lookThumb.homeX = x - dx; lookThumb.homeY = y - dy; }
      lookThumb.id = e.pointerId;
      lookThumb.x = x; lookThumb.y = y;
      lookThumb.low = lookThumb.on ? Math.min(lookThumb.low, x) : x;
      lookThumb.high = lookThumb.on ? Math.max(lookThumb.high, x) : x;
      if (stickLook) {
        const outX = x - lookThumb.homeX, outY = y - lookThumb.homeY;
        const px = pushed(outX, outX > 0 ? window.innerWidth - lookThumb.homeX : lookThumb.homeX);
        const py = pushed(outY, outY > 0 ? window.innerHeight - lookThumb.homeY : lookThumb.homeY);
        const far = Math.hypot(px, py), held = Math.min(1, far);
        const gain = held > REST ? ((held - REST) / (1 - REST)) ** EASE / far : 0;
        lookThumb.pushX = px * gain; lookThumb.pushY = py * gain;
        placeAt(mark, lookThumb.homeX, lookThumb.homeY);
        placeAt(mark.firstElementChild, far ? px * held / far * KNOB : 0, far ? py * held / far * KNOB : 0);
      } else {
        placeAt(mark, x, y);
        // Only a thumb on its way there: one that came down by the side has to push on first.
        lookThumb.turn = clamp((x - Math.max(window.innerWidth - TURN_PX, lookThumb.low + TAP_PX)) / TURN_FULL, 0, 1)
          - clamp((Math.min(TURN_PX, lookThumb.high - TAP_PX) - x) / TURN_FULL, 0, 1);
      }
    }
    lookThumb.on = !!e;
    mark.toggleAttribute("data-on", lookThumb.on);
    mark.toggleAttribute("data-stick", stickLook);
  };
  // Finger `id` looks no longer. The mark is one thumb's, so another's push stays as it is.
  const dropLook = (id) => { if (lookThumb.on && lookThumb.id === id) markLook(); };
  // Takes a drag for the stick when that is how this visitor looks: true where it did, and interact.js then turns the
  // view by the push each frame. A second finger leaves the first one's push alone.
  const pushLook = (e, dx, dy) => {
    if (!stickLook || !floating || e.pointerType !== "touch") return false;
    if (!lookThumb.on || lookThumb.id === e.pointerId) markLook(e, dx, dy);
    return true;
  };
  const setStickLook = (on) => {
    markLook();
    stickLook = on;
    try { localStorage.setItem(STICK_KEY, on ? "1" : "0"); } catch {}
  };
  // The look ends when no finger is left where its thumb was, since the lift itself may go unheard (`joystick`).
  const checkLook = (e) => {
    if (!lookThumb.on || e.type === "touchmove") return;
    for (let i = 0; i < e.touches.length; i++) if (Math.hypot(e.touches[i].clientX - lookThumb.x, e.touches[i].clientY - lookThumb.y) < TURN_PX) return;
    markLook();
  };
  // Joystick bases, a hold-to-climb button, a canvas whose mouse chord walks, and a Space handler
  // The keys physically down, whichever scene is listening. A scene's controls learn of a key only from its events, so a
  // key held across a change of scene is lost to them (at once where a later key has stopped its auto-repeat).
  const physical = new Map();
  window.addEventListener("keydown", (e) => {
    if (e.key === "Tab") { physical.clear(); return; }
    const key = e.code || e.key;
    if (!e.metaKey && !e.ctrlKey && !e.altKey && !uiKey(e) && (!e.repeat || physical.has(key))) physical.set(key, e);
  }, true);
  window.addEventListener("keyup", (e) => physical.delete(e.code || e.key), true);
  window.addEventListener("blur", () => physical.clear());
  // `thumbs`: on a touch screen a drag looks, so the look stick steps aside and the action and attack buttons stand in its
  // place (style.css, `body[data-thumbs]`) for as long as these controls listen. `onDrag(e, dx, dy)` hears a drag from them.
  const create = ({ move = null, runs = false, look = null, boost = null, chord = null, onAction = null, onDrag = null, pressActions = false, tabNavigation = false, thumbs = false, shooter = () => false, canDescend = () => true } = {}) => {
    const held = { forward: 0, back: 0, left: 0, right: 0, yawLeft: 0, yawRight: 0, pitchDown: 0, pitchUp: 0, up: 0, space: 0, down: 0, boost: 0, chord: 0, sprint: 0, peek: 0 };
    const axes = { x: 0, y: 0, up: 0, yaw: 0, pitch: 0, keyPitch: 0, orbitYaw: 0, sprint: 0, peek: 0, shiftTap: 0 };
    // `moveTap`: a movement key pressed since the last `read`, so a tap between frames still counts for `moving`.
    let pitchBorrowed = false, settled = false, moveTap = false;
    let spaceDown = false, boostPointer = null, boostClick = false, boostLift = 0, shiftAt = 0, shiftUsed = false, shiftTap = 0;
    let padFrame = -1, padUp = 0, padSprint = 0;
    const downKeys = new Set(), blockedKeys = new Set();
    let tabConsumed = false;
    let pointerButtons = 0, blockedPointerButtons = 0;
    const typing = (e) => tabNavigation ? uiKey(e) : e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA"
      || e.target.closest && e.target.closest("dialog, .sheet"));
    const consumeKey = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
    const consumeTab = (e) => { tabConsumed = true; consumeKey(e); };
    // Runs before actor shortcuts. Tab cancels held input even when the
    // browser owns navigation; those keys need a release before playing again.
    const captureKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Tab") {
        if (e.repeat) { if (tabConsumed) consumeKey(e); return; }
        tabConsumed = false;
        for (const key of downKeys) blockedKeys.add(key);
        blockedPointerButtons |= pointerButtons;
        reset();
        return;
      }
      if (uiKey(e)) return;
      const key = e.code || e.key;
      // A fresh press proves release, including a keyup missed while unfocused.
      // Repeats from an interrupted hold remain blocked.
      if (!e.repeat) {
        // Blur forgets physical holds; Tab retains them. Either fresh Shift
        // recovers stale blur blocks, but cannot release a Shift held through Tab.
        if (e.key === "Shift") for (const shift of SHIFT_KEYS) if (!downKeys.has(shift)) blockedKeys.delete(shift);
        blockedKeys.delete(key);
      }
      if (blockedKeys.has(key)
        || e.shiftKey && (blockedKeys.has("ShiftLeft") || blockedKeys.has("ShiftRight") || blockedKeys.has("Shift"))) { consumeKey(e); return; }
      // A physical keyboard has a bounded set of simultaneous presses.
      if (downKeys.size < 64) downKeys.add(key);
    };
    const captureKeyUp = (e) => {
      const key = e.code || e.key;
      downKeys.delete(key); blockedKeys.delete(key);
      if (e.key === "Tab") tabConsumed = false;
    };
    const releaseKeys = () => {
      downKeys.clear(); blockedKeys.clear(); tabConsumed = false;
      pointerButtons = blockedPointerButtons = 0;
    };
    const blurKeys = () => {
      for (const key of downKeys) blockedKeys.add(key);
      downKeys.clear(); tabConsumed = false;
      pointerButtons = blockedPointerButtons = 0;
    };
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
      const name = pressActions && e.key === " " ? "space" : keyName(e);
      if (!name) return;
      if (e.key === " " || e.key.startsWith("Arrow")) e.preventDefault();
      if (settled && e.repeat && !held[name]) return;
      if (!e.repeat && (name === "forward" || name === "back" || name === "left" || name === "right")) moveTap = true;
      if (name === "peek" && !held.peek) {
        shiftAt = e.timeStamp;
        shiftUsed = !!(held.left || held.right);
      } else if ((name === "left" || name === "right") && held.peek) shiftUsed = true;
      if (pressActions && e.key === " ") {
        if (spaceDown || e.repeat) return;
        spaceDown = true;
        if (onAction && onAction()) return;
      } else if (e.key === " " && !e.repeat && onAction && onAction()) return;
      held[name] = 1;
    };
    const onKeyUp = (e) => {
      const name = pressActions && e.key === " " ? "space" : keyName(e);
      if (name === "peek" && held.peek && !shiftUsed && e.timeStamp - shiftAt <= 300) shiftTap = 1;
      if (name) held[name] = 0;
      if (e.key === " ") spaceDown = false;
    };
    const onBlur = () => {
      for (const name in held) held[name] = 0;
      spaceDown = false;
      boostPointer = null;
      // A press that acted keeps its claim on its own click, which may never come now, for CLICK_GRACE from here.
      if (boostClick) boostLift = Math.min(boostLift, performance.now());
      shiftAt = shiftTap = 0;
      shiftUsed = false;
      // A pad press not yet read is dropped too, so closing a menu never acts on the press made inside it.
      padUp = padSprint = 0;
      padFrame = pad.frame;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    if (tabNavigation) {
      window.addEventListener("keydown", captureKeyDown, true);
      window.addEventListener("keyup", captureKeyUp, true);
      window.addEventListener("blur", blurKeys);
    }
    const moveStick = move ? joystick(move, runs, thumbs) : null;
    const lookStick = look ? joystick(look) : null;
    // A pointer press has the same action/thrust priority as Space.
    // Consume its later click so a tap never acts twice or jumps on landing: the press owns its click until it
    // comes, through any reset of held input, whatever `detail` the browser gives it, and before any listener on the
    // button (the HUD's acts on a click); a click with no press, a keyboard's or an assistive tap, still acts.
    const onBoostDown = (e) => {
      if (!pressActions) { held.boost = 1; return; }
      if (boostPointer !== null) return;
      boostPointer = e.pointerId;
      boostClick = !!onAction;
      boostLift = Infinity;
      held.boost = onAction && onAction() ? 0 : 1;
    };
    const onBoostUp = (e) => {
      if (!pressActions) { held.boost = 0; return; }
      // The click follows the lift, so the grace runs from here, even after a reset of held input started it early.
      if (boostClick) boostLift = performance.now();
      if (e.pointerId !== boostPointer) return;
      boostPointer = null;
      held.boost = 0;
    };
    const onBoostClick = (e) => {
      if (!boostClick || !boost.contains(e.target)) return;
      boostClick = false;
      if (performance.now() - boostLift > CLICK_GRACE) return;
      e.preventDefault(); e.stopImmediatePropagation(); boost.blur();
    };
    if (boost) {
      boost.addEventListener("pointerdown", onBoostDown);
      boost.addEventListener("pointerup", onBoostUp);
      boost.addEventListener("pointercancel", onBoostUp);
      boost.addEventListener("pointerleave", onBoostUp);
      if (pressActions) window.addEventListener("click", onBoostClick, true);
    }
    // Both mouse buttons down means forward (as W); a chorded press arrives as a move event.
    const onChord = (e) => {
      if (e.pointerType !== "mouse") return;
      pointerButtons = e.buttons;
      // A new pointerdown means every previous mouse button was released,
      // even if that release happened outside the canvas after Tab.
      blockedPointerButtons = e.type === "pointerdown" ? 0 : blockedPointerButtons & e.buttons;
      held.chord = (e.buttons & ~blockedPointerButtons & 3) === 3 ? 1 : 0;
    };
    if (chord) {
      chord.addEventListener("pointerdown", onChord);
      chord.addEventListener("pointermove", onChord);
      chord.addEventListener("pointerup", onChord);
      chord.addEventListener("pointercancel", onChord);
    }
    // A pad's sticks are the touch sticks, its `act` button (A by default) is Space (each press acted on once, however
    // often `read` runs) and its `sprint` button (a click of the left stick) runs until the stick lets go, or while
    // held when the player chose that. Its `descend` button is X held.
    const readPad = () => {
      if (pad.frame !== padFrame) {
        padFrame = pad.frame;
        if (padActions.pressed & PAD.act) padUp = onAction && onAction() ? 0 : 1;
        if (padActions.released & PAD.act) padUp = 0;
        if (padActions.pressed & PAD.sprint) padSprint = 1;
      }
      if (gamepad.feel.runHold ? !(padActions.held & PAD.sprint) : !pad.lx && !pad.ly) padSprint = 0;
    };
    // Sign convention: yaw positive is left, pitch positive is down.
    const read = () => {
      moveTap = false;
      readPad();
      axes.x = clamp(held.right - held.left + (moveStick ? moveStick.x : 0) + pad.lx, -1, 1);
      axes.y = clamp(held.forward - held.back + (shooter() ? 0 : held.chord) + (moveStick ? moveStick.y : 0) + pad.ly, -1, 1);
      axes.up = clamp(held.up + held.space + held.boost + padUp - (canDescend() ? Math.max(held.down, padActions.held & PAD.descend ? 1 : 0) : 0), -1, 1);
      // Bird's-eye combat rotates with Q/E while its look stick aims the pointer.
      axes.orbitYaw = held.yawLeft - held.yawRight;
      // The pad's look speed scales its share after the clamp, so above 1 a full push turns faster, not just sooner.
      const look = gamepad.feel.look;
      axes.yaw = clamp((shooter() ? 0 : held.yawLeft - held.yawRight) - (lookStick ? lookStick.x : 0) - (thumbs ? lookThumb.turn : 0), -1, 1);
      axes.yaw = clamp(axes.yaw - pad.rx * look, -Math.max(1, pad.rx ? look : 1), Math.max(1, pad.rx ? look : 1));
      // R and F pitch the view unless a scene borrows them (`borrowPitch`), which reads them as `keyPitch` instead.
      axes.keyPitch = held.pitchDown - held.pitchUp;
      axes.pitch = clamp((shooter() || pitchBorrowed ? 0 : axes.keyPitch) - (lookStick ? lookStick.y : 0), -1, 1);
      axes.pitch = clamp(axes.pitch - pad.ry * look, -Math.max(1, pad.ry ? look : 1), Math.max(1, pad.ry ? look : 1));
      axes.sprint = Math.max(held.sprint, padSprint, moveStick && moveStick.run ? 1 : 0);
      axes.peek = shooter() ? held.peek : 0;
      axes.shiftTap = shiftTap;
      shiftTap = 0;
      return axes;
    };
    // Whether any movement is held now (keys, the move stick, the pad's stick or A, the mouse chord, climb or jump),
    // read without consuming a tap or a pad edge: what ends a look or a tour and goes to the Ooga instead.
    const moving = () => !!(moveTap || held.forward || held.back || held.left || held.right || held.up || held.space
      || held.chord || moveStick && (moveStick.x || moveStick.y) || pad.lx || pad.ly || padActions.held & PAD.act);
    // A forward movement still held, which a walk just ended hands back to the player: true if there is one. Keys are
    // taken up here from the physical record, with the sprint and sideways keys held with them; a stick is read live.
    const takeForward = () => {
      let forward = false;
      for (const e of physical.values()) if (keyName(e) === "forward") forward = true;
      if (forward) for (const e of physical.values()) { const name = keyName(e); if (name === "forward" || name === "left" || name === "right" || name === "sprint") held[name] = 1; }
      return forward || pad.ly > 0.2 || !!moveStick && moveStick.y > 0.2;
    };
    // A land arrival resumes only movement still physically held when control returns.
    // Releases during loading and blur/Tab cancellation must not become stuck keys.
    const takeMovement = () => {
      if (typing({ target: document.activeElement })) return;
      for (const e of physical.values()) {
        const name = keyName(e);
        if (blockedKeys.has(e.code || e.key)) continue;
        if (name === "forward" || name === "back" || name === "left" || name === "right" || name === "sprint") held[name] = 1;
      }
    };
    // Their pressed look is set here, since a touch does not reliably match `:active`. A touch's later events keep the
    // button it began on as their target; one whose end went missing (`joystick`) lets go with the page's focus.
    // A thumb that drags from one turns the view as well (`onDrag`), the button still held.
    const drag = { pointerId: null, button: null, x: 0, y: 0, on: false };
    const endDrag = () => {
      if (drag.on) dropLook(drag.pointerId);
      if (drag.button) {
        drag.button.removeAttribute("data-pressed");
        if (drag.button === boost && drag.pointerId === boostPointer) onBoostUp(drag);
      }
      drag.pointerId = drag.button = null;
      drag.on = false;
    };
    const checkThumbs = (e) => {
      if (drag.button && (e.type === "touchend" || e.type === "touchcancel") && lostButtonTouch(drag.button, drag.pointerId, e)) endDrag();
      checkLook(e);
    };
    const pressThumb = (e) => {
      if (e.type === "pointermove") {
        if (e.pointerType !== "touch" || e.pointerId !== drag.pointerId) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.on && Math.hypot(dx, dy) <= TAP_PX) return;
        drag.on = true;
        drag.x = e.clientX; drag.y = e.clientY;
        onDrag(e, dx, dy);
        return;
      }
      if (e.type === "pointerdown" && drag.button && lostButtonTouch(drag.button, drag.pointerId, e)) endDrag();
      const button = e.target instanceof Element && e.target.closest(".act");
      if (button) button.toggleAttribute("data-pressed", e.type === "pointerdown");
      if (e.pointerType !== "touch") return;
      if (e.type !== "pointerdown") { if (e.pointerId === drag.pointerId) endDrag(); }
      else if (button && onDrag && !drag.button) {
        drag.pointerId = e.pointerId; drag.button = button; drag.x = e.clientX; drag.y = e.clientY;
      }
    };
    const releaseThumbs = () => { endDrag(); if (floating === moveStick) markLook(); for (const button of document.querySelectorAll(".act[data-pressed]")) button.removeAttribute("data-pressed"); };
    // On the view and the stick that swipe stays the thumb's. Pointer events still come, so a tap there still taps.
    const keepEdge = (e) => {
      const x = e.changedTouches[0].clientX;
      if (e.cancelable && (x < EDGE_PX || x > window.innerWidth - EDGE_PX)) e.preventDefault();
    };
    const setThumbs = (on) => {
      if (!thumbs) return;
      document.body.toggleAttribute("data-thumbs", on);
      const method = on ? "addEventListener" : "removeEventListener";
      for (const type of THUMB_EVENTS) window[method](type, pressThumb, true);
      for (const el of [document.getElementById("scene"), move]) if (el) el[method]("touchstart", keepEdge, { passive: false });
      for (const type of TOUCH_EVENTS) window[method](type, checkThumbs, { capture: true, passive: true });
      window[method]("blur", releaseThumbs);
      window[method]("pagehide", releaseThumbs);
      document[method]("visibilitychange", releaseThumbs);
      if (on) floating = moveStick;
      else { releaseThumbs(); if (floating === moveStick) floating = null; }
    };
    setThumbs(true);
    let listening = true;
    const dispose = () => {
      resets.delete(reset);
      if (!listening) return;
      listening = false;
      setThumbs(false);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      if (tabNavigation) {
        window.removeEventListener("keydown", captureKeyDown, true);
        window.removeEventListener("keyup", captureKeyUp, true);
        window.removeEventListener("blur", blurKeys);
      }
      releaseKeys();
      if (boost) {
        boost.removeEventListener("pointerdown", onBoostDown);
        boost.removeEventListener("pointerup", onBoostUp);
        boost.removeEventListener("pointercancel", onBoostUp);
        boost.removeEventListener("pointerleave", onBoostUp);
        if (pressActions) window.removeEventListener("click", onBoostClick, true);
      }
      if (chord) {
        chord.removeEventListener("pointerdown", onChord);
        chord.removeEventListener("pointermove", onChord);
        chord.removeEventListener("pointerup", onChord);
        chord.removeEventListener("pointercancel", onChord);
      }
      if (moveStick) moveStick.dispose();
      if (lookStick) lookStick.dispose();
      onBlur();
    };
    const clearPointer = () => {
      held.chord = held.boost = 0;
      boostPointer = null;
    };
    // `settle` also drops the auto-repeats of keys held through the reset, so only a fresh press moves again (a tour
    // that a movement ends must not end on the key that was held as it began).
    const reset = (settle = false) => { onBlur(); settled = settle; moveTap = false; if (moveStick) moveStick.reset(); if (lookStick) lookStick.reset(); };
    resets.add(reset);
    const borrowPitch = (on) => { pitchBorrowed = !!on; };
    const resume = () => {
      resets.add(reset);
      if (listening) return;
      reset();
      listening = true;
      setThumbs(true);
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      window.addEventListener("blur", onBlur);
      if (tabNavigation) {
        window.addEventListener("keydown", captureKeyDown, true);
        window.addEventListener("keyup", captureKeyUp, true);
        window.addEventListener("blur", blurKeys);
      }
      if (boost) {
        boost.addEventListener("pointerdown", onBoostDown);
        boost.addEventListener("pointerup", onBoostUp);
        boost.addEventListener("pointercancel", onBoostUp);
        boost.addEventListener("pointerleave", onBoostUp);
        if (pressActions) window.addEventListener("click", onBoostClick, true);
      }
      if (chord) {
        chord.addEventListener("pointerdown", onChord);
        chord.addEventListener("pointermove", onChord);
        chord.addEventListener("pointerup", onChord);
        chord.addEventListener("pointercancel", onChord);
      }
      if (moveStick) moveStick.resume();
      if (lookStick) lookStick.resume();
    };
    return { read, moving, takeForward, takeMovement, axes, clearPointer, reset, consumeTab, resume, borrowPitch, dispose, get rightShift() { return !!held.peek; } };
  };
  // Whether the controller was the last thing used, for words that name its buttons: a key or pointer press from the
  // visitor (never a key the pad delivered) hands prompts back to the keyboard.
  let otherAt = 0;
  const other = (e) => { if (!e.pad) otherAt = e.timeStamp || performance.now(); };
  window.addEventListener("keydown", other, true);
  window.addEventListener("pointerdown", other, true);
  const usingPad = () => pad.connected && pad.lastAt > otherAt;
  const KEY_WORDS = { " ": "Space", enter: "Enter", escape: "Esc", shift: "Shift" };
  // What to press for an action, in the words of the last input: a controller's own button names (several joined
  // by "/"), else the key. `action` is a row of the current pad context, or a shortcut name.
  const label = (action) => {
    const shortcut = SHORTCUTS[action] ? SHORTCUTS[action][0] : action === "act" ? " " : action;
    if (usingPad()) {
      const def = gamepad.CONTEXTS[gamepad.wantedContext];
      const entry = def.entries.find(e => e.id === action) || def.entries.find(e => e.key === shortcut || e.native === action);
      const names = entry && entry.stick === undefined ? gamepad.bindings(entry.id, gamepad.wantedContext) : [];
      if (names.length) return names.map(n => gamepad.glyph(n)).join("/");
    }
    return KEY_WORDS[shortcut] || shortcut.toUpperCase();
  };
  // A prompt written for the keyboard, with "Space" named as the controller's button when the pad was last used.
  const words = (text) => usingPad() && text.includes("Space") ? text.replace(/\bSpace\b/g, label("act")) : text;
  BL.controls = { create, uiKey, keysFor, shortcutKeys, matches, resetAll, usingPad, label, words, driving, land, unland, pinchPair, staleTouch, lostButtonTouch, markLook, dropLook, pushLook, lookThumb, setStickLook, get stickLook() { return stickLook; } };
})();
