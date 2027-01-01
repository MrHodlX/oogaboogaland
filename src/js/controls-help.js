// Contextual controls reference, continuing Holo-Elfstone's native dialog in #57.
// Controllers supply rows on demand; nothing is built or polled in the frame loop.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const row = (keys, text, gesture = "") => ({ keys, text, gesture });
  const movement = text => row(BL.controls.keysFor("forward", "left", "back", "right"), text);
  const labels = { " ": "Space", arrowup: "↑", arrowdown: "↓", arrowleft: "←", arrowright: "→", escape: "Esc", shift: "Shift", shiftleft: "Left Shift", shiftright: "Right Shift", enter: "Enter", tab: "Tab" };
  // Existing game coaching copy is also the reference's copy. Split only at its
  // authored separators; keycaps are annotations, never a second bindings table.
  const fromCopy = (copy, touch) => copy.split(/[·\n]/).filter(s => s.trim()).map(text => {
    const keys = [];
    if (!touch) {
      for (const word of text.match(/\b(?:WASD|[A-Z]|Space|Enter|Escape|Shift|Tab|arrows)\b/g) || []) {
        const names = word === "WASD" ? ["w", "a", "s", "d"] : word === "arrows" ? ["arrowup", "arrowleft", "arrowdown", "arrowright"] : [word === "Space" ? " " : word.toLowerCase()];
        for (const name of names) if (!keys.includes(name)) keys.push(name);
      }
    }
    return row(keys, text.trim(), touch ? "Touch" : keys.length ? "" : "Mouse");
  });
  const groupedRows = rows => {
    const moveKeys = ["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"];
    const movement = rows.filter(r => r.keys?.length && r.keys.every(k => moveKeys.includes(k)));
    if (movement.length < 2 || !["w", "a", "s", "d"].every(k => movement.some(r => r.keys.includes(k)))) return rows;
    const merged = row([...new Set(movement.flatMap(r => r.keys))], movement.map(r => r.text).join(" · "));
    return rows.flatMap(r => r === movement[0] ? [merged] : movement.includes(r) ? [] : [r]);
  };
  const create = ({ current, ready, hold }) => {
    const dialog = document.getElementById("controls-help"), button = document.getElementById("controls-help-button");
    const closeButton = document.getElementById("controls-help-close"), list = document.getElementById("controls-help-list");
    const context = document.getElementById("controls-help-context"), note = document.getElementById("controls-help-note");
    const modes = dialog.querySelector(".controls-modes"), settings = document.getElementById("pad-settings");
    const look = document.getElementById("controls-look");
    let chosen = false;
    const coarse = window.matchMedia("(pointer: coarse)");
    let mode = coarse.matches ? "touch" : "keyboard", usedInput = false, owner = null, returnFocus = null;
    let caps = [], held = new Map();
    const down = new Set();
    // Keys pressed in the practice panel must be released before they can play.
    const swallowed = new Set();
    const clear = () => { held.clear(); for (const cap of caps) cap.dataset.pressed = "false"; };
    const paint = () => {
      for (const cap of caps) cap.dataset.pressed = String([...held.values()].some(key => key === cap.dataset.key || cap.dataset.key === "shift" && (key === "shiftleft" || key === "shiftright")));
    };
    const keycap = key => {
      const el = document.createElement("kbd");
      el.textContent = labels[key] || key.toUpperCase(); el.dataset.key = key; el.dataset.pressed = "false";
      if (key.startsWith("arrow")) el.setAttribute("aria-label", key.replace("arrow", "Arrow "));
      caps.push(el); return el;
    };
    const padButton = document.getElementById("controls-help-pad");
    // Controller mode lists the context the scene plays in, each action with the buttons it is bound to.
    const padGlyph = (text, round) => {
      const el = document.createElement("span");
      el.className = "controls-glyph" + (round ? " round" : "");
      el.textContent = text;
      return el;
    };
    const heading = title => {
      const h = document.createElement("h3");
      h.textContent = title; list.append(h);
    };
    const renderPad = title => {
      const pad = BL.gamepad, id = owner.padContext || "foot", def = pad.CONTEXTS[id];
      const menu = action => pad.bindings(action, "menus").map(key => pad.glyph(key)).join(" / ") || "Unassigned";
      context.textContent = `${title} · ${pad.FAMILIES[pad.family]}`;
      const shortcut = pad.family === "nintendo" ? "− and +" : `${pad.glyph("view")} + ${pad.glyph("menu")}`;
      note.textContent = `${pad.state.connected ? pad.nameOf(pad.state.id) : "Preview"} · ${menu("select")} selects · ${menu("back")} goes back · ${shortcut} opens settings`;
      heading("Sticks");
      let buttons = false;
      for (const entry of def.entries) {
        const line = document.createElement("div"), keys = document.createElement("div"), text = document.createElement("span");
        line.className = "controls-row"; keys.className = "controls-keys"; text.textContent = entry.label;
        if (entry.stick !== undefined) {
          const right = !!entry.stick !== pad.feel.swap;
          keys.append(padGlyph(right ? "Right stick" : "Left stick"));
        } else {
          if (!buttons) { heading("Buttons"); buttons = true; }
          for (const key of pad.bindings(entry.id, id)) {
            const press = key === "ls" || key === "rs";
            keys.append(padGlyph((press ? "Press " : "") + pad.glyph(key), pad.PLACE.indexOf(key) < 4));
          }
          if (!keys.childElementCount) keys.textContent = "Unassigned";
        }
        line.append(text, keys); list.append(line);
      }
    };
    const render = () => {
      clear(); caps = []; list.replaceChildren();
      for (const b of modes.children) b.setAttribute("aria-pressed", String(b.dataset.input === mode));
      look.hidden = mode !== "touch";
      for (const b of look.querySelectorAll("button")) b.setAttribute("aria-pressed", String((b.dataset.look === "stick") === BL.controls.stickLook));
      if (mode === "controller") { renderPad((owner?.controlsHelp?.(false) || { title: owner?.id || "Island" }).title); return; }
      const touch = mode === "touch", help = owner?.controlsHelp?.(touch) || { title: owner?.id || "Island", rows: [] };
      context.textContent = help.title;
      note.textContent = touch ? "Try these gestures after closing Controls." : "Press keys to light them up. Your character stays still.";
      const sceneRows = groupedRows(help.rows);
      const moveKeys = BL.controls.keysFor("forward", "left", "back", "right", "yawLeft", "yawRight");
      const reset = BL.controls.shortcutKeys("resetView");
      const movement = [], actions = [];
      for (const r of sceneRows) {
        const moves = r.keys?.length && r.keys.every(k => moveKeys.includes(k) || reset.includes(k) || k === "shiftleft") ||
          ["Left stick", "Left stick, past its ring", "Drag", "Push and hold", "Pinch", "Drag / scroll"].includes(r.gesture);
        (moves ? movement : actions).push(r);
      }
      const rows = movement.concat(actions), general = rows.length;
      rows.push(row(touch ? [] : ["m"], !touch && (BL.voice.stats.enabled || BL.voice.stats.joining || BL.voice.stats.returning) ? "Mute microphone" : "Mute environment sounds", touch ? "Sound button" : ""));
      // The room's own keys, where signed in to a room that takes them.
      const room = BL.net.state;
      if (!touch && room.me && room.room === "live" && room.reactions) {
        const hand = !room.customHand || (room.hand ? !room.handEmoji || BL.reactionPolicy.HANDS.includes(room.handEmoji) : BL.reactions.persistent === BL.reactionPolicy.HAND);
        rows.push(row(BL.controls.shortcutKeys("hand"), hand ? room.hand ? "Lower your hand" : "Raise your hand" : room.hand ? "Unpin your emoji" : "Pin your emoji"));
      }
      if (!touch && room.me && room.room === "live" && room.voiceLinks) rows.push(row(BL.controls.shortcutKeys("linkAll"), "Link voices with everyone who asked, or unlink everyone"));
      for (let i = 0; i < rows.length; i++) {
        const entry = rows[i];
        if (i === general) heading("Sound & chat");
        else if (i === movement.length) heading("Actions");
        else if (!i) heading("Movement & view");
        const line = document.createElement("div"), keys = document.createElement("div"), text = document.createElement("span");
        line.className = "controls-row"; keys.className = "controls-keys"; text.textContent = entry.text;
        const names = entry.keys || [], clustered = new Set();
        for (const group of [["w", "a", "s", "d"], ["arrowup", "arrowleft", "arrowdown", "arrowright"]]) {
          const arrows = group[0] === "arrowup";
          if (!(arrows ? group.some(name => names.includes(name)) : group.every(name => names.includes(name)))) continue;
          const cluster = document.createElement("span"); cluster.className = "controls-key-cluster";
          cluster.setAttribute("aria-label", arrows ? "Arrow keys" : "W A S D");
          for (const name of group) if (names.includes(name)) { cluster.append(keycap(name)); clustered.add(name); }
          keys.append(cluster);
        }
        const aliases = document.createElement("span"); aliases.className = "controls-aliases";
        for (const name of names) if (!clustered.has(name)) aliases.append(keycap(name));
        if (aliases.childElementCount) keys.append(aliases);
        if (entry.gesture) {
          const gesture = document.createElement("span"); gesture.className = "controls-gesture"; gesture.textContent = entry.gesture; keys.append(gesture);
        }
        line.append(text, keys); list.append(line);
      }
    };
    const setMode = next => {
      usedInput = true;
      if (next === mode) return;
      mode = next; clear(); list.scrollTop = 0;
      if (dialog.open) render();
    };
    const visible = el => !!el && el.isConnected && !el.hidden && (typeof el.getClientRects !== "function" || el.getClientRects().length > 0);
    const finish = () => {
      clear();
      if (!owner) return;
      if (settings.open) BL.padSettings.close();
      const previous = owner; owner = null;
      previous.controlsHelpHold?.(false); BL.gamepad.requireNeutral();
      BL.controls.resetAll(); hold(false);
      button.setAttribute("aria-expanded", "false");
      // A native modal restores its invoker. Keep a keyboard invoker reachable,
      // but return pointer users to the canvas, away from the sheet's typing guard.
      const fallback = document.getElementById("rail-menu");
      const target = visible(returnFocus) && !returnFocus.closest(".sheet") ? returnFocus : fallback;
      if (visible(target)) target.focus({ preventScroll: true });
      returnFocus = null;
    };
    const close = () => { if (dialog.open) dialog.close(); finish(); };
    const open = e => {
      if (dialog.open || !ready() || document.querySelector("dialog[open]")) return;
      owner = current();
      if (!owner) return;
      returnFocus = e?.detail ? document.getElementById("scene") : document.getElementById("rail-menu");
      if (BL.controls.usingPad()) mode = "controller";
      else if (mode === "controller") mode = coarse.matches ? "touch" : "keyboard";
      if (returnFocus.tagName === "CANVAS") returnFocus.tabIndex = -1;
      for (const key of down) swallowed.add(key);
      BL.controls.resetAll(); owner.controlsHelpHold?.(true); hold(true);
      if (document.pointerLockElement) document.exitPointerLock();
      chosen = false; render(); dialog.showModal(); list.scrollTop = 0; dialog.focus({ preventScroll: true });
      button.setAttribute("aria-expanded", "true");
    };
    const onDown = e => {
      if (settings.open) return;
      const physical = e.code || e.key;
      if (down.size < 64) down.add(physical);
      if (!dialog.open) {
        if (swallowed.has(physical)) {
          if (e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); return; }
          swallowed.delete(physical);
        }
        if (!e.pad && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing && !(e.target?.isContentEditable || e.target?.closest?.("input, textarea, select"))) setMode("keyboard");
        return;
      }
      // Let the browser handle Tab, close-button activation and OS shortcuts,
      // but never deliver practice input to a scene or a later capture listener.
      e.stopImmediatePropagation();
      if (swallowed.size < 64) swallowed.add(physical);
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.pad) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) { clear(); return; }
      if (e.key === "PageDown" || e.key === "PageUp") {
        e.preventDefault(); list.scrollTop += list.clientHeight * (e.key === "PageDown" ? 1 : -1); return;
      }
      if (e.key !== "Tab" && e.key !== "Enter" && e.key !== " ") e.preventDefault();
      if (e.key === "Tab") { clear(); return; }
      // Dialog buttons keep native keyboard activation. Other
      // practice keys still light while that initial focus stays accessible.
      if (e.key === " " || e.key === "Enter") {
        if (e.target?.closest?.("button")) return;
        e.preventDefault();
      }
      if (chosen && mode !== "keyboard") return;
      setMode("keyboard");
      const key = e.key.toLowerCase();
      if (held.size < 64) held.set(physical, key === "shift" ? e.code === "ShiftRight" ? "shiftright" : "shiftleft" : key);
      paint();
    };
    const onUp = e => {
      const physical = e.code || e.key;
      down.delete(physical);
      if (swallowed.delete(physical) || dialog.open && !settings.open) {
        e.stopImmediatePropagation();
        if (!dialog.open || !e.target?.closest?.("button")) e.preventDefault();
      }
      held.delete(physical); paint();
    };
    const onPointer = e => {
      if (settings.open) return;
      if (dialog.open) {
        if (e.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { e.preventDefault(); e.stopImmediatePropagation(); close(); }
        return;
      }
      if (e.pointerType === "touch" || e.pointerType === "pen") setMode("touch");
      else if (e.pointerType === "mouse") setMode("keyboard");
    };
    const onCancel = e => { e.preventDefault(); close(); };
    const choose = e => {
      if (!e.target.dataset.input) return;
      chosen = true; setMode(e.target.dataset.input);
    };
    const chooseLook = e => {
      if (!e.target.dataset.look) return;
      BL.controls.setStickLook(e.target.dataset.look === "stick"); render();
    };
    const openPad = () => { clear(); BL.padSettings.open(); };
    const resume = () => {
      if (!dialog.open || settings.open) return;
      const top = list.scrollTop;
      render(); list.scrollTop = top;
    };
    const offPad = BL.gamepad.subscribe(what => {
      if (settings.open) return;
      if (!chosen && what === "device" && BL.gamepad.state.connected && BL.controls.usingPad()) mode = "controller";
      if (dialog.open && (what === "device" || what === "bindings" || what === "family")) render();
    });
    const onClose = () => { if (!dialog.open) finish(); };
    const onBlur = () => { clear(); down.clear(); BL.controls.resetAll(); };
    const onVisibility = () => { if (document.hidden) onBlur(); };
    const onMedia = () => { if (!usedInput) { mode = coarse.matches ? "touch" : "keyboard"; if (dialog.open) render(); } };
    modes.addEventListener("click", choose); look.addEventListener("click", chooseLook); settings.addEventListener("close", resume);
    button.addEventListener("click", open); closeButton.addEventListener("click", close); padButton.addEventListener("click", openPad);
    dialog.addEventListener("cancel", onCancel); dialog.addEventListener("close", onClose);
    window.addEventListener("keydown", onDown, true); window.addEventListener("keyup", onUp, true);
    window.addEventListener("pointerdown", onPointer, true); window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility); coarse.addEventListener("change", onMedia);
    return { close, get open() { return dialog.open; }, dispose() {
      close();
      modes.removeEventListener("click", choose); look.removeEventListener("click", chooseLook); settings.removeEventListener("close", resume);
      button.removeEventListener("click", open); closeButton.removeEventListener("click", close); padButton.removeEventListener("click", openPad); offPad();
      dialog.removeEventListener("cancel", onCancel); dialog.removeEventListener("close", onClose);
      window.removeEventListener("keydown", onDown, true); window.removeEventListener("keyup", onUp, true);
      window.removeEventListener("pointerdown", onPointer, true); window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility); coarse.removeEventListener("change", onMedia);
      swallowed.clear();
    } };
  };
  BL.controlsHelp = { create, row, movement, fromCopy };
})();
