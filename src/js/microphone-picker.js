// One device picker for the island and Ooga Chat. The controller owns capture and switching; opening this dialog
// only lists permitted inputs. Hosted listeners can save a preference without joining voice.
// The controller (voice.js, or ooga-chat-media.js with a `micKey`) keeps the choice in this browser and never sends it to the server.
(() => {
  "use strict";
  const BL = window.BL;
  let current = null;
  const create = ({ reserve = false } = {}) => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "foot-button microphone-picker";
    button.textContent = "Mic"; button.hidden = true;
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-expanded", "false");
    let controller = null, dialog = null, select = null, status = null, active = null, session = 0, enumeration = 0;
    let hosted = false, preparing = false, allow = null;
    const close = () => { if (dialog?.open) dialog.close(); };
    const paint = () => {
      const m = controller?.microphone?.();
      const ready = hosted && !!m?.preparable;
      button.hidden = !reserve && !m?.active && !ready;
      button.disabled = !ready && (!m?.active || !m.available);
      button.title = m?.active ? `Microphone: ${m.label}` : "";
      button.setAttribute("aria-label", m?.active ? `Choose microphone. Current: ${m.label}` : "Choose microphone");
      if (!dialog) return;
      if (ready !== preparing || button.disabled && !m?.switching) { close(); return; }
      active.hidden = !preparing;
      if (preparing) active.textContent = "Choose a microphone for when you join voice.";
      select.disabled = m.switching || !select.options.length || preparing && select.options.length === 1;
      dialog.setAttribute("aria-busy", String(m.switching));
      if (m.switching) status.textContent = "Switching microphone…";
    };
    const refresh = async () => {
      const c = controller, opening = session, ticket = ++enumeration;
      if (!dialog) return;
      try {
        const list = await c.devices();
        if (!dialog || opening !== session || ticket !== enumeration || c !== controller) return;
        const m = c.microphone();
        const options = [];
        if (preparing) {
          const option = document.createElement("option");
          option.value = ""; option.textContent = "System default";
          options.push(option);
        }
        for (const d of list) {
          if (!d.deviceId || preparing && (d.deviceId === "default" || !d.label)) continue;
          const option = document.createElement("option");
          option.value = d.deviceId; option.textContent = d.label || `Microphone ${options.length + 1}`;
          options.push(option);
        }
        if (preparing) {
          const id = c.savedMic();
          select.replaceChildren(...options);
          select.value = options.some(o => o.value === id) ? id : "";
          allow.hidden = list.some(d => d.deviceId && d.label);
          status.textContent = !allow.hidden ? "To see device names, allow brief microphone access. No audio is sent."
            : id && !select.value ? "Saved input unavailable. Your system default will be used."
            : "You’re still listening. You’ll join muted.";
          paint();
          return;
        }
        // The active capture can outlive its device-list entry (or be omitted by the browser).
        if (!options.some((o) => o.value === m.id)) {
          const option = document.createElement("option");
          option.value = m.id; option.textContent = m.label; option.disabled = true; options.unshift(option);
        }
        select.replaceChildren(...options); select.value = m.id;
        status.textContent = options.filter((o) => !o.disabled).length < 2
          ? "Only available inputs are listed. Your mute setting stays the same." : "Your mute setting stays the same.";
        paint();
      } catch {
        if (dialog && opening === session && ticket === enumeration) {
          status.textContent = "Could not list microphones. Close this window and try again.";
          select.disabled = true;
        }
      }
    };
    const open = () => {
      if (dialog || button.disabled) return;
      preparing = hosted && !!controller.microphone().preparable;
      if (current) current();
      current = close; session++;
      dialog = document.createElement("dialog"); dialog.className = "microphone-dialog";
      dialog.setAttribute("aria-label", "Choose microphone");
      const heading = document.createElement("h2"), label = document.createElement("label"), done = document.createElement("button");
      heading.className = "voice-handoff-title";
      BL.signGlyphs.letter(heading, "Microphone");
      const body = document.createElement("div"), actions = document.createElement("div");
      body.className = "voice-handoff-body"; actions.className = "voice-handoff-actions";
      active = document.createElement("p");
      select = document.createElement("select"); select.disabled = true;
      label.textContent = "Input device"; label.append(select);
      status = document.createElement("p"); status.setAttribute("role", "status"); status.textContent = "Loading microphones…";
      allow = document.createElement("button");
      allow.type = "button"; allow.className = "foot-button"; allow.textContent = "Allow mic access"; allow.hidden = true;
      allow.addEventListener("click", async () => {
        const c = controller, opening = session;
        allow.disabled = true;
        status.textContent = "Waiting for microphone permission…";
        const ok = await c.allowInputs().catch(() => false);
        if (!dialog || opening !== session || c !== controller) return;
        allow.disabled = false;
        if (ok) await refresh();
        else status.textContent = "No microphone access. Check your browser permissions to list inputs.";
      });
      done.type = "button"; done.className = "foot-button foot-primary"; done.textContent = "Done";
      done.addEventListener("click", close);
      select.addEventListener("change", async () => {
        const c = controller, opening = session, id = select.value;
        if (preparing) {
          if (c.prepareInput(id)) status.textContent = "Saved for your next join. You’re still listening.";
          else close();
          return;
        }
        const pending = c.selectDevice(id).catch(() => false);
        paint();
        const ok = await pending;
        if (!dialog || opening !== session || c !== controller) return;
        await refresh();
        if (!dialog || opening !== session || c !== controller) return;
        status.textContent = ok ? "Microphone changed. Your mute setting stays the same." : c.microphone().error || "Microphone unchanged. Try again when voice is connected.";
      });
      dialog.addEventListener("close", () => {
        button.setAttribute("aria-expanded", "false");
        navigator.mediaDevices?.removeEventListener?.("devicechange", refresh);
        dialog.remove(); dialog = select = status = active = allow = null; session++;
        if (current === close) current = null;
      }, { once: true });
      body.append(active, label, status); actions.append(allow, done);
      dialog.append(heading, body, actions); document.body.append(dialog);
      navigator.mediaDevices?.addEventListener?.("devicechange", refresh);
      dialog.showModal(); button.setAttribute("aria-expanded", "true");
      paint(); refresh();
    };
    button.addEventListener("click", open);
    const update = (next, enabled = true, inChat = false) => {
      hosted = inChat;
      const c = enabled ? next : null;
      if (controller !== c) close();
      controller = c; paint();
    };
    const dispose = () => { close(); button.removeEventListener("click", open); button.remove(); };
    return { button, update, dispose };
  };
  BL.microphonePicker = { create };
})();
