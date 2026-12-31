// Private island account view, shared by the game and Studio. No grant comes from the page.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const stamp = n => Number.isSafeInteger(n) && n >= 0 && n <= 8640000000000000;
  const valid = (data, id) => data?.version === 1 && data.id === id && stamp(data.checkedAt) &&
    (data.active === true ? stamp(data.since) && data.since <= data.checkedAt && stamp(data.paidThrough) && data.checkedAt < data.paidThrough
      : data.active === false && data.since === null && (data.paidThrough === null || stamp(data.paidThrough) && data.paidThrough <= data.checkedAt));
  const date = (ms, timeStyle = "short") => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle, timeZone: "UTC" }) + " UTC";
  const hostingNames = new Map([["chat.host", "Voice Only"], ["stream.host", "Go Live"], ["screen.host", "Room sharing"]]);
  const duration = ms => {
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) return seconds ? seconds + "s" : "<1s";
    const minutes = Math.floor(seconds / 60);
    return minutes < 60 ? minutes + "m" : Math.floor(minutes / 60) + "h " + minutes % 60 + "m";
  };
  const showUsage = (box, rows, at) => {
    if (rows === undefined || Array.isArray(rows) && !rows.length) return Infinity;
    const section = document.createElement("section");
    section.className = "slab";
    const add = (tag, text) => {
      const line = document.createElement(tag);
      line.textContent = text;
      section.append(line);
    };
    box.append(section);
    add("h3", "Hosting allowance");
    if (!Array.isArray(rows) || rows.length > hostingNames.size || rows.some(r => !hostingNames.has(r?.action) ||
        !stamp(r.ms) || !Number.isSafeInteger(r.bytes) || r.bytes < 0 || !stamp(r.resetAt) || r.resetAt <= at ||
        r.stopAt !== null && (!stamp(r.stopAt) || r.stopAt <= at || r.stopAt > r.resetAt) || typeof r.low !== "boolean")) {
      add("p", "Hosting usage is unavailable.");
      return Infinity;
    }
    let until = Infinity;
    for (const row of rows) {
      const empty = !row.ms || !row.bytes;
      add("strong", hostingNames.get(row.action) + (empty ? " · Limit reached" : row.low ? " · Running low" : ""));
      if (!empty) add("p", duration(row.ms) + " and " +
        (row.bytes < 1000000 ? "<1 MB" : Math.floor(row.bytes / 1000000).toLocaleString() + " MB") + " left");
      if (row.stopAt && !empty) add("p", "Stops by " + date(row.stopAt, "medium") + " unless extended.");
      add("p", "Resets " + date(row.resetAt));
      until = Math.min(until, row.stopAt ?? row.resetAt);
    }
    add("p", "Hosting stops at either limit. No extra charges.");
    return until - at;
  };

  const create = button => {
    const $ = id => document.getElementById(id);
    const dialog = $("ooga-plus"), details = $("ooga-plus-details"), retry = $("ooga-plus-retry");
    const status = $("ooga-plus-status"), dates = $("ooga-plus-date"), owner = $("ooga-plus-owner");
    const hosting = $("ooga-plus-hosting");
    const panel = $("ooga-plus-profile"), visible = $("ooga-plus-visible"), save = $("ooga-plus-save"), preview = $("ooga-plus-preview");
    const listeners = new AbortController(), { signal } = listeners;
    const account = () => BL.net?.state.oogaPlus && BL.net.state.me;
    let player = null, pending = null, deadline = 0, usageDeadline = 0, preference = null;
    const clear = () => {
      clearTimeout(deadline);
      clearTimeout(usageDeadline);
      pending?.abort();
      pending = null;
      preference = null;
      hosting.replaceChildren();
      panel.hidden = save.disabled = true;
      visible.checked = false;
      preview.textContent = "";
      owner.textContent = status.textContent = dates.textContent = "";
      details.hidden = retry.hidden = true;
    };
    const close = () => {
      clear();
      player = null;
      if (dialog.open) dialog.close();
    };
    const unavailable = text => {
      clear();
      status.textContent = text;
      retry.hidden = false;
    };
    const load = async (choice = null, saved = false) => {
      if (!player || player !== account() || !dialog.open) return close();
      clear();
      if (document.hidden) return;
      if (!navigator.onLine) return unavailable("You’re offline. Reconnect to check your membership.");
      owner.textContent = "@" + player.login + " · Only you can see this";
      status.textContent = choice ? "Saving preference…" : "Checking membership…";
      const request = pending = new AbortController(), started = performance.now();
      const current = () => pending === request && dialog.open && account() === player;
      deadline = setTimeout(() => {
        if (current()) unavailable("The membership check timed out.");
      }, 8000);
      try {
        const headers = { "x-obl-player": String(player.id) };
        if (choice) headers["content-type"] = "application/json";
        const res = await fetch("/api/me/ooga-plus", { credentials: "same-origin", mode: "same-origin", redirect: "error",
          method: choice ? "PUT" : "GET", body: choice ? JSON.stringify(choice) : undefined,
          cache: "no-store", headers, signal: request.signal });
        if (!current()) return;
        if (res.status === 401 || res.status === 409) {
          clear();
          status.textContent = "Your session changed. Reload the island to check your account.";
          return;
        }
        if (res.status === 412) return unavailable("Your choice changed elsewhere. Refresh before saving again.");
        if (!res.ok) return unavailable(choice ? "Couldn’t confirm your choice. Refresh to check it." : "Membership details are unavailable.");
        const data = await res.json();
        if (!current()) return;
        if (choice) {
          if (data?.revision !== choice.revision + 1 || data.visible !== choice.visible) return unavailable("Refresh to check your choice.");
          channel?.postMessage("refresh");
          return load(null, true);
        }
        if (!valid(data, player.id)) return unavailable("Couldn’t verify your membership.");
        clearTimeout(deadline);
        pending = null;
        // Expire the displayed snapshot even if the tab stays open. Never decide access from this clock.
        const elapsed = performance.now() - started;
        const remaining = data.active ? data.paidThrough - data.checkedAt - elapsed : Infinity;
        const stale = () => unavailable("Refresh to see your latest membership details.");
        if (remaining <= 0) return stale();
        deadline = setTimeout(stale, Math.min(remaining, 5 * 60000));
        const usage = showUsage(hosting, data.hosting, data.checkedAt) - elapsed;
        const refreshUsage = () => { hosting.textContent = "Reopen My Ooga+ to refresh hosting usage."; };
        if (usage <= 0) refreshUsage();
        else if (usage < 5 * 60000) usageDeadline = setTimeout(refreshUsage, usage);
        status.textContent = data.active ? "Ooga+ active" : data.paidThrough === null ? "No active membership" : "Membership ended";
        if (data.active) dates.textContent = "Member since " + date(data.since) + "\nRenew by " + date(data.paidThrough) + "\nNo automatic charges.";
        else if (data.paidThrough !== null) dates.textContent = "Ended " + date(data.paidThrough);
        const v = data.visibility;
        if (typeof v?.visible === "boolean" && Number.isSafeInteger(v.revision) && v.revision >= 0 && (data.active || v.visible)) {
          preference = v;
          visible.checked = v.visible;
          preview.textContent = data.active ? (v.visible ? "On your profile · " : "Preview · ") +
            BL.characterProfile.memberLabel(new Date(data.since).toISOString().slice(0, 7)) : "Your date is hidden while your membership is inactive.";
          panel.hidden = false;
        }
        details.hidden = false;
        if (saved) {
          status.textContent += " · Preference saved";
          if (!panel.hidden) visible.focus();
        }
      } catch {
        if (current()) unavailable("Couldn’t load your membership. Check your connection.");
      }
    };
    const open = () => {
      if (dialog.open || !account()) return;
      player = account();
      dialog.showModal();
      dialog.querySelector(".ooga-plus-scroll").scrollTop = 0;
      load();
    };
    // Two windows can stay visible while the shared session changes. Invalidate the
    // other view on account discovery or sign-out without broadcasting who signed in.
    let observed = null, channel = null;
    const accountChanged = () => {
      const next = account() || null;
      if (next === observed) return;
      observed = next;
      if (player && player !== next) close();
      if (next && !channel && typeof BroadcastChannel === "function") {
        channel = new BroadcastChannel("ooga-plus");
        channel.onmessage = () => {
          if (dialog.open) unavailable("Another window checked the account. Refresh to verify your membership.");
        };
      }
      channel?.postMessage("refresh");
      if (!next) { channel?.close(); channel = null; }
    };
    accountChanged();
    dialog.querySelector(".modal-close").addEventListener("click", close, { signal });
    dialog.addEventListener("close", () => { if (!dialog.open) close(); }, { signal });
    dialog.addEventListener("click", e => {
      if (e.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    }, { signal });
    retry.addEventListener("click", () => { dialog.querySelector(".modal-close").focus(); load(); }, { signal });
    visible.addEventListener("change", () => { save.disabled = !preference || visible.checked === preference.visible; }, { signal });
    save.addEventListener("click", () => {
      if (!preference || save.disabled) return;
      dialog.querySelector(".modal-close").focus();
      load({ visible: visible.checked, revision: preference.revision });
    }, { signal });
    document.addEventListener("visibilitychange", () => { if (dialog.open) load(); }, { signal });
    window.addEventListener("offline", () => { if (dialog.open) unavailable("You’re offline. Reconnect to check your membership."); }, { signal });
    window.addEventListener("pagehide", close, { signal });
    // A link from Chat carries no account. Use the island's own sign-in and wait for the startup curtain.
    if (new URLSearchParams(location.search).get("oogaPlus") === "1") {
      $("curtain").addEventListener("uncovered", () => {
        const url = new URL(location.href);
        if (url.searchParams.has("signin") || url.searchParams.has("xlink") || document.querySelector("dialog:modal")) return;
        if (BL.net.state.backend && !BL.net.state.me) {
          button.click();
          $("game-menu-account-button").focus();
          return;
        }
        url.searchParams.delete("oogaPlus");
        history.replaceState(history.state, "", url);
        if (account()) open();
        else BL.hud.toast("My Ooga+ is unavailable. Try again from the island menu later.");
      }, { once: true, signal });
    }
    return { open, accountChanged, close, dispose() { listeners.abort(); channel?.close(); close(); } };
  };
  BL.oogaPlus = { create };
})();
