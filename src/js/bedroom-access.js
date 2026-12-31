// The island's room controls and public profile map shortcut. Never store a
// roster on the public profile, in a character file or across sign-ins.
(() => {
  "use strict";
  const BL = window.BL, net = BL.net;
  const make = (tag, cls, text = "") => {
    const node = document.createElement(tag);
    node.className = cls; node.textContent = text;
    return node;
  };
  const button = (text, run) => {
    const node = make("button", "profile-voice-mute", text);
    node.type = "button"; node.onclick = run;
    return node;
  };
  const legacy = new Map([
    ["10.915214,-7,20.528532", "HQ 2"], ["5.624684,-7,22.559376", "HQ 3"], ["0,-7,23.25", "HQ 4"],
    ["-10.915214,-7,20.528532", "HQ 6"], ["-16.371673,-7,-14.043533", "HQ 9"], ["16.371673,-7,-14.043533", "HQ 10"],
    ...["-13.7888,-12.5,-11.570177", "-9,-12.5,-15.588457", "-3.125667,-12.5,-17.72654",
      "3.125667,-12.5,-17.72654", "9,-12.5,-15.588457", "13.7888,-12.5,-11.570177",
      "10.065472,-12.5,14.922676", "3.434562,-12.5,17.669289", "-3.434562,-12.5,17.669289",
      "-10.065472,-12.5,14.922676"].map((key, i) => [key, "B1 " + i])
  ]);
  const label = key => legacy.get(key) || key.replace("-", " ");
  // Keep owner instructions independent of free text in the repository.
  const guidance = ({ kind, room }) => {
    const where = room ? label(room) + " · " : "";
    let text;
    switch (kind) {
      case "hold": text = "Reserved. Copy the claim prompt in Room controls. Publish and choose Check now before time runs out."; break;
      case "backup": text = "You’re first in line. Wait for the reservation to end. No new claim needed."; break;
      case "missing": text = "Your manifest lists a room. Restore main-room/room.json on the default branch, then check again."; break;
      case "invalid": text = "Check main-room/room.json with the room validator. Preview each layout before republishing."; break;
      case "door": text = "Check your claim or reservation and the door key before publishing again."; break;
      case "retry": text = "Your room changed during publication. Refresh your room and check again."; break;
      case "fit": text = "A saved layout needs space at this door. Open Review room update and adjust the highlighted item."; break;
      case "update": text = "Your new decor conflicts with saved furniture. Choose Review room update to adjust it."; break;
      case "retained": text = "Your saved designs are private. Preview them in My Room and choose Use layout to show one."; break;
      default: return null;
    }
    return { text: where + text, room, repair: ["missing", "invalid", "door", "retry"].includes(kind) };
  };
  // A save belongs to the account even when the panel which sent it
  // has since closed. A later warning must survive an older sync reply.
  let pending = null, showPending = null;
  const warn = (account, room, saved) => {
    if (!room || account !== net.state.me?.id) return;
    pending = { account, room, failure: saved ? "Saved, but some doors may still use the old settings. Retry sync." :
      "Couldn't confirm every door. Retry sync before relying on privacy." };
    if (!showPending?.()) BL.hud?.toast("Couldn't confirm every door. Open My Room and choose Retry sync.");
  };
  const request = async (account, action, fields, room = fields?.key) => {
    const changesDoors = action === "privacy" || action === "grant" || action === "remove" || action === "accept";
    try {
      const res = await fetch("/api/bedroom", { method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ account, action, ...fields }) });
      if (!res.ok) {
        if (changesDoors && res.status === 503 && (await res.json()).refreshPending) throw "refreshPending";
        throw res.status;
      }
      return await res.json();
    } catch (code) {
      if (changesDoors && ![400, 401, 403, 404, 409, 429].includes(code)) warn(account, room, code === "refreshPending");
      throw code;
    }
  };
  // The physical door uses its live session. A profile outside HQ can
  // use the owner's private reply without granting a local visit.
  const privacy = (key, atDoor, onChange, profile) => {
    const settings = () => BL.bedroomSession?.own || profile?.own;
    const node = make("div", "bedroom-switches");
    // In the profile, Suspend guest access takes the last row vacated by Allow knocks during Do Not Disturb.
    const options = atDoor ? [["locked", "Lock door"], ["held", "Leave door open"],
      ["pane", "Leave window open"], ["dnd", "Do Not Disturb"]] :
      [["locked", "Lock door"], ["pane", "Leave window open"], ["dnd", "Do Not Disturb"],
        ["away", "Allow guests while away"], ["suspend", "Suspend guest access"]];
    const switches = options.map(([op, title]) => {
      const control = button(title, () => {
        const own = settings();
        if (own?.key !== key || control.disabled) return;
        const command = { op, key, on: !own[op] };
        if (!BL.bedroomSession?.own) profile.save(command);
        else net.bedroomCommand(command);
      });
      if (atDoor) control.append(make("span", "door-state"));
      else control.className = "ui-switch";
      node.append(control);
      return control;
    });
    const render = () => {
      const own = settings();
      // Keep the last live settings if an open profile travels out of HQ.
      if (profile?.own && BL.bedroomSession?.own) profile.own = own.key === key ? own : null;
      node.hidden = !own || own.key !== key;
      const dnd = node.hidden ? !!profile?.quiet : own.dnd;
      onChange?.(dnd);
      if (node.hidden) return;
      for (let i = 0; i < options.length; i++) {
        const [op] = options[i], control = switches[i];
        const set = dnd && op === "locked" || !(dnd && op === "pane") && own[op];
        control.hidden = op === "suspend" && !dnd || op === "pane" && !own.window;
        control.disabled = dnd && (op === "locked" || op === "pane") || op === "held" && (dnd || !own.inside);
        if (atDoor) control.lastChild.textContent = set ? " · On" : " · Off";
        control.setAttribute("aria-pressed", String(!!set));
      }
    };
    render();
    window.addEventListener("bedroom-privacy", render);
    return { node, render, dispose: () => window.removeEventListener("bedroom-privacy", render) };
  };
  const ownerPanel = make("section", "bedroom-panel profile-collection slab");
  const guest = make("div", "bedroom-guest");
  ownerPanel.hidden = guest.hidden = true;
  let active = 0, generation = 0, timer = 0, controls = null, stopSaved = null;
  const clear = () => {
    ++generation; active = 0; showPending = null;
    stopSaved?.(); stopSaved = null;
    controls?.dispose(); controls = null;
    clearTimeout(timer);
    ownerPanel.hidden = guest.hidden = true;
    ownerPanel.replaceChildren();
    guest.replaceChildren();
  };
  net.subscribe(() => {
    if (active && active !== net.state.me?.id) clear();
    if (pending && pending.account !== net.state.me?.id) pending = null;
  });
  const show = async (name, self, player, expanded) => {
    clear();
    if (!net.state.me || !net.state.bedroomAccess) return;
    const panel = self ? ownerPanel : guest;
    const account = active = net.state.me.id, epoch = generation;
    const current = () => generation === epoch && net.state.me?.id === account;
    const lookup = self ? {} : { login: BL.characters.ownerOf(name) };
    // Show short updates beside the room name and keep longer messages readable in full.
    const status = make("span", "profile-saved"), progress = make("span", "profile-saved");
    status.setAttribute("role", "status");
    progress.setAttribute("aria-live", "polite");
    const search = make("input", "profile-input");
    search.type = "search"; search.placeholder = "Search by name or GitHub login"; search.maxLength = 50;
    search.setAttribute("aria-label", "Search Oogas");
    const go = button("", async () => {
      const dialog = BL.profileIsland.dialog;
      if (busy || !current()) return;
      status.textContent = progress.textContent = "";
      busy = go.disabled = true;
      try {
        const scene = hub();
        if (!scene) status.textContent = "Return to the main island to travel.";
        else {
          const result = await scene.travelHome(room, () => current() && hub() === scene && !dialog.dirty());
          if (!current()) return;
          if (result === true) dialog.close();
          else status.textContent = dialog.dirty() ? "Save or discard your profile changes before travelling." : result;
        }
      } catch { status.textContent = "Couldn't confirm your destination."; }
      busy = go.disabled = false;
    });
    go.className = "panel-primary";
    let quiet = false;
    const knocks = button("Allow knocks", () => change(null));
    knocks.className = "ui-switch";
    const setKnocks = enabled => knocks.setAttribute("aria-pressed", String(enabled));
    const list = make("div", self ? "bedroom-list" : "bedroom-grant");
    const details = make("details", "bedroom-guests"), summary = make("summary", "");
    const head = make("h3", "profile-section-head", "My Room");
    const place = make("strong", "");
    head.append(progress, place);
    details.append(summary, search, list);
    details.open = !!expanded;
    let serial = 0, busy = false, room = null;
    const designs = make("div", "bedroom-designs");
    let designsKey = "";
    const showDesigns = saved => {
      const key = JSON.stringify(saved || null);
      if (key === designsKey) return;
      designsKey = key;
      designs.replaceChildren();
      designs.hidden = !saved;
      if (!saved) return;
      designs.append(make("strong", "", "Preview"));
      for (const [index, name] of saved.names.entries()) {
        const preview = button(name, async () => {
          if (!current() || busy) return;
          busy = preview.disabled = true;
          status.textContent = "";
          progress.textContent = "Opening…";
          try {
            const opened = await BL.roomPlacement?.previewSaved?.(room, index, name, current,
              library => showDesigns({ names: library.slots.map(slot => slot.name), active: library.active }));
            if (current() && !opened) status.textContent = "Reopen My Room on the main island to refresh your layouts.";
          } catch {
            if (current()) status.textContent = "Couldn't open this layout. Try again.";
          } finally { progress.textContent = ""; busy = preview.disabled = false; }
        });
        if (index === saved.active) preview.append(make("small", "", "Active"));
        preview.setAttribute("aria-label", "Preview " + name + (index === saved.active ? " (active)" : ""));
        designs.append(preview);
      }
    };
    const warning = make("span", "profile-saved");
    warning.setAttribute("aria-live", "polite");
    const retry = button("Retry sync", async () => {
      if (busy || !current() || retry.hidden) return;
      const repairing = pending;
      ++serial;
      clearTimeout(timer);
      busy = retry.disabled = search.disabled = knocks.disabled = true;
      progress.textContent = "";
      status.textContent = "Checking every door…";
      try {
        await request(account, "privacy-sync", { key: room });
        if (!current()) return;
        if (pending !== repairing) { status.textContent = ""; return; }
        pending = null;
        showPending();
        status.textContent = "Doors refreshed from saved settings.";
        search.value = "";
        await load();
      } catch {
        if (current()) status.textContent = "Couldn't confirm every door. Retry sync before relying on privacy.";
      } finally {
        busy = retry.disabled = search.disabled = false;
        knocks.disabled = quiet;
      }
    });
    retry.hidden = true;
    showPending = () => {
      const visible = pending?.account === account && pending.room === room;
      warning.textContent = visible ? pending.failure : "";
      warning.hidden = retry.hidden = !visible;
      return visible && !panel.hidden;
    };
    const profile = { own: null, quiet: false, save: command => change(null, command) };
    const showSettings = data => {
      profile.own = data.privacy;
      profile.quiet = data.dnd;
      controls?.render();
      if (profile.own?.dnd ?? profile.quiet)
        window.dispatchEvent(new CustomEvent("bedroom-privacy", { detail: { quiet: account } }));
      showDesigns(data.saved);
      setKnocks(data.knocks);
    };
    const change = async (row, command) => {
      if (!current() || busy) return;
      ++serial;
      clearTimeout(timer);
      const enabled = command ? command.on : row ? !row.granted : knocks.getAttribute("aria-pressed") !== "true";
      const action = command ? "privacy" : row ? enabled ? "grant" : "remove" : "knocks";
      busy = search.disabled = knocks.disabled = true;
      status.textContent = "";
      progress.textContent = "Saving…";
      let failure = "";
      try {
        await request(account, action, command || (row ? { guest: row.id } : { enabled }), room);
      } catch (code) {
        failure = code === "refreshPending" ? "Door refresh incomplete." :
          code === 409 ? command ? "This setting can't be changed right now." : "Check your list. It may be full or have changed." :
          code === 429 ? "Wait a minute and try again." : "Couldn't confirm the change.";
      }
      if (!current()) return;
      // A lost reply can follow a committed write. Read the full roster once,
      // even from a filtered search. Never repeat the mutation.
      if (command || row || failure || !list.firstChild) {
        clearTimeout(timer);
        search.value = "";
        progress.textContent = "Checking…";
        const data = await load();
        if (!current()) return;
        progress.textContent = "";
        if (!data) {
          // A second failure leaves no confirmed roster or switch to display.
          controls?.dispose(); controls = null;
          panel.replaceChildren(status, warning, retry);
          busy = search.disabled = false;
          return;
        }
        if (!data.room) { busy = false; return; }
        if (!self && data.target.id !== row.id) return clear();
        const saved = command ? (data.privacy?.key === command.key ? data.privacy[command.op] : undefined) :
          !row ? data.knocks : self ? data.guests.some(g => g.id === row.id) : !!data.target.granted;
        // An HQ read cannot prove that the original island refreshed too.
        if (saved !== enabled && !failure) failure = "Room access changed. Check the current settings.";
        if (saved === enabled && !command && !row) failure = "";
      } else setKnocks(enabled);
      if (failure) status.textContent = failure;
      else progress.textContent = row ? (enabled ? "Guest added." : "Guest removed.") : "Saved.";
      busy = search.disabled = false;
      knocks.disabled = quiet;
      if (row) (self ? search : list.firstElementChild)?.focus({ preventScroll: true });
    };
    const load = async (opening = false) => {
      const ask = ++serial, term = search.value.trim();
      try {
        const data = await request(account, "profile", term ? { search: term } : opening && self ? { checkDoors: true } : lookup);
        if (!current() || ask !== serial) return;
        if (data.refreshPending) warn(account, data.room, false);
        if (!self && (!data.room || !data.target || player && data.target.id !== player)) return clear();
        if (room !== data.room) {
          retry.hidden = true;
          controls?.dispose(); controls = null;
          panel.hidden = true;
        }
        room = data.room;
        go.textContent = room ? "Go to My Room" : "Go to Banana Pile";
        if (!room) {
          status.textContent = "";
          panel.replaceChildren(go, status);
          panel.hidden = false;
          return data;
        }
        list.replaceChildren();
        if (self) {
          place.textContent = label(data.room);
          if (!term) {
            showSettings(data);
            summary.textContent = "Guests (" + data.guests.length + ")";
          }
          for (const row of data.guests) {
            const item = make("div", "bedroom-row"), who = make("span", "", row.display || row.login);
            who.append(make("small", "", "@" + row.login));
            const action = button(row.granted ? "Remove" : "Add Guest", () => change(row));
            action.setAttribute("aria-label", action.textContent + " @" + row.login);
            item.append(who, action);
            list.append(item);
          }
          if (!data.guests.length) list.append(make("span", "profile-voice-away",
            term ? "No matching Oogas." : "Search for an Ooga to add your first guest."));
        } else {
          const row = data.target;
          const access = button(row.granted ? "Revoke access to my room" : "Give access to my room", () => change(row));
          access.className = "menu-button";
          list.append(access);
        }
        if (panel.hidden || self && !controls) {
          if (self) {
            controls = privacy(room, false, dnd => {
              quiet = dnd;
              knocks.hidden = dnd;
              if (!busy) knocks.disabled = dnd;
            }, profile);
            const switches = make("details", "bedroom-access");
            switches.append(make("summary", "", "Room access"), controls.node, knocks);
            panel.replaceChildren(head, go, designs, switches, details, status, warning, retry);
          } else panel.replaceChildren(list, progress, status, warning, retry);
          panel.hidden = false;
          showPending();
        }
        return data;
      } catch {
        if (!current() || ask !== serial) return;
        list.replaceChildren();
        status.textContent = "Couldn't refresh room access. Reopen this profile to retry.";
      }
    };
    search.oninput = () => {
      clearTimeout(timer); ++serial;
      progress.textContent = "";
      status.textContent = "";
      list.replaceChildren();
      timer = setTimeout(load, 300);
    };
    await load(true);
    if (!current() || !self) return;
    // Refresh only the owner's saved choices. Leave search, guest focus
    // and any detached editor alone. A newer action always wins.
    let reading = false;
    const updated = async () => {
      if (document.hidden || busy || reading || !current()) return;
      const before = serial, saved = designsKey;
      reading = true;
      try {
        const data = await request(account, "profile", {});
        if (!current() || busy || serial !== before || designsKey !== saved) return;
        if (data.room !== room || room && !controls) await load();
        else if (room) showSettings(data);
      } catch { /* Keep the last confirmed choices until the next read. */ }
      finally { reading = false; }
    };
    const interval = setInterval(updated, 20000);
    document.addEventListener("visibilitychange", updated);
    window.addEventListener("bedroom-update", updated);
    stopSaved = () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", updated);
      window.removeEventListener("bedroom-update", updated);
    };
  };
  let hub, map;
  const bind = (current, minimap) => { hub = current; map = minimap; };
  const locate = key => map.openBedroom(hub()?.bedroom(key));
  // Public ownership is independent of the viewer's private roster and works signed out.
  const home = {
    node: make("div", "profile-home"),
    async show(login, current) {
      if (!login || !net.state.characterRepos) return;
      let key;
      try { key = await BL.mainRoom.roomOf(login.toLowerCase(), current); }
      catch { return; }
      if (!current() || !key || !legacy.has(key) && !/^(HQ|B1)-\d+$/.test(key)) return;
      const name = make("strong", "", "Their room · " + label(key));
      if (!hub()?.bedroom(key)) return home.node.replaceChildren(name);
      const action = button("", () => {
        if (!current()) return;
        BL.profileIsland.dialog.close();
        if (!locate(key)) BL.hud.toast("Couldn't show this room on the map.");
      });
      action.className = "menu-button";
      action.append(name, make("span", "", "Show on map"));
      home.node.replaceChildren(action);
    }
  };
  let listener = null;
  const receive = msg => {
    if (!net.state.me || typeof msg.key !== "string" || msg.key.length > 40) return;
    if (msg.t === "bedroom-sync") return warn(net.state.me.id, msg.key, true);
    if (!Number.isSafeInteger(msg.visitor) || msg.visitor <= 0 || !Number.isSafeInteger(msg.at)) return;
    if (msg.t === "bedroom-knock") hub()?.knock(msg);
    else if (typeof msg.token === "string" && /^[a-f0-9]{32}$/.test(msg.token) &&
      typeof msg.login === "string" && /^[a-z0-9-]{1,39}$/i.test(msg.login)) listener?.(msg);
  };
  const listen = fn => { listener = fn; return () => { listener = null; }; };
  BL.bedroomAccess = { panel: ownerPanel, guest, home, show, clear, request, label, guidance, bind, locate, receive, listen, privacy };
})();
