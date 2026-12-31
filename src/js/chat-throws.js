// Hosted chat throwables (#730). The server owns all clocks. The stage and Room chat share one participant
// menu action. A snapshot restores timers without replaying flights.
(() => {
  "use strict";
  const BL = window.BL, P = BL.chatThrowPolicy;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const make = (tag, name, text = "") => {
    const el = document.createElement(tag);
    el.className = name;
    if (text) el.textContent = text;
    return el;
  };
  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const seconds = (ms) => Math.ceil(ms / 1000) + "s";
  const tile = (list, id) => list.querySelector(`.cloud-tile[data-id="${CSS.escape(id)}"] .cloud-face`);
  const words = (s) => !s.enabled ? "Poop throws are off" : "Lob every " + seconds(s.gap) +
    (s.threshold ? ` · ${s.threshold} hits mute for ${seconds(s.duration)}` : " · No muting");

  // Pick the flight endpoints once per portrait, in percentages. Leave room for the glyph at the
  // rim and the timer below. Restart if the early picks leave no space for the last mark.
  const SPOTS = 5, RADIUS = 33, BOTTOM = 19, SPACING = 24;
  const fits = (places, count, x, y) => {
    if (x * x + y * y > RADIUS * RADIUS) return false;
    for (let i = 0; i < count; i++) {
      const dx = x - places[i].x, dy = y - places[i].y;
      if (dx * dx + dy * dy < SPACING * SPACING) return false;
    }
    return true;
  };
  const pattern = () => {
    const places = [];
    for (let i = 0; i < SPOTS; i++) places.push({ x: 0, y: 0 });
    let count = 0;
    for (let pass = 0; pass < 4 && count < SPOTS; pass++) {
      count = 0;
      for (let i = 0; i < 96 && count < SPOTS; i++) {
        const x = Math.floor(Math.random() * (2 * RADIUS + 1)) - RADIUS;
        const y = Math.floor(Math.random() * (RADIUS + BOTTOM + 1)) - RADIUS;
        if (!fits(places, count, x, y)) continue;
        places[count].x = x;
        places[count++].y = y;
      }
    }
    // Bound the work even for unlucky draws. A random turn and small angle offsets still leave the gap.
    if (count < SPOTS) {
      const turn = Math.random() * 2 * Math.PI;
      for (let i = 0; i < SPOTS; i++) {
        const a = turn + (i + Math.random() * 0.1) * 2 * Math.PI / SPOTS;
        places[i].x = Math.round(26 * Math.cos(a));
        places[i].y = Math.round(26 * Math.sin(a)) - 7;
      }
    }
    return { places, next: 0, marks: [] };
  };
  const aim = (p) => p.next++ % SPOTS;

  // Clip to the scroll box. Launch once from the portrait or its column at the bottom edge, then track the target.
  // A single transparent canvas draws a volley without laying out a DOM tree per throw.
  const effects = (land, refresh) => {
    const layer = make("canvas", "hc-flights"), ctx = layer.getContext("2d"), flights = [];
    layer.setAttribute("aria-hidden", "true");
    let frame = 0, box;
    const clear = () => {
      cancelAnimationFrame(frame);
      // A hidden roster can interrupt a flight. Settle its meter without waiting for another frame.
      let changed = false;
      for (const f of flights) if (land(f.impact, f.slot)) changed = true;
      frame = flights.length = 0;
      layer.remove();
      if (changed) refresh();
    };
    const step = (now) => {
      const r = box.getBoundingClientRect(), left = Math.max(0, r.left), top = Math.max(0, r.top);
      const width = Math.ceil(Math.min(innerWidth, r.right) - left), height = Math.ceil(Math.min(innerHeight, r.bottom) - top);
      if (width <= 0 || height <= 0 || document.hidden) return clear();
      if (layer.width !== width) layer.width = width;
      if (layer.height !== height) layer.height = height;
      layer.style.left = left + "px";
      layer.style.top = top + "px";
      ctx.clearRect(0, 0, width, height);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "28px system-ui";
      let keep = 0, changed = false;
      for (let i = 0; i < flights.length; i++) {
        const f = flights[i];
        const gone = !f.to.isConnected || (!f.ms && !f.from.isConnected);
        // Aim on final approach so a shorter flight can arrive first even when launched later.
        if (f.slot < 0 && f.ms && f.at + f.ms - now <= 300) {
          f.slot = aim(f.pattern);
          const point = f.pattern.places[f.slot];
          f.dx = point.x;
          f.dy = point.y;
          if (f.pattern.next > SPOTS) {
            f.dx += Math.random() * 4 - 2;
            f.dy += Math.random() * 4 - 2;
          }
        }
        if (f.impact && (gone || (f.ms && now - f.at >= f.ms))) {
          if (land(f.impact, f.slot)) changed = true;
          f.impact = null;
        }
        if (gone || (f.ms && now - f.at >= f.ms + 750)) continue;
        flights[keep++] = f;
        const b = f.to.getBoundingClientRect();
        const u = b.left + b.width / 2 - left, v = b.top + b.height / 2 - top;
        if (!f.ms) {
          const a = f.from.getBoundingClientRect(), cy = a.top + a.height / 2 - top;
          f.x = a.left + a.width / 2 - left;
          const offscreen = cy < 0 || cy > height;
          f.y = offscreen ? height : cy;
          // Throwers in the same column share a launch point. Spread their arcs without moving either end.
          if (offscreen && flights.length > 1) f.bend = ((i * 3) % 7 - 3) * 12;
          const distance = Math.hypot(u - f.x, Math.max(0, Math.min(height, v)) - f.y);
          f.ms = f.calm ? 300 : Math.min(1000, 550 + distance * 0.5);
          f.at = now;
        }
        const x = f.x, y = f.y, age = now - f.at;
        const t = Math.min(1, age / f.ms);
        const approach = Math.max(0, 1 - (f.ms - age) / 300);
        const blend = t === 1 ? 1 : approach * approach * (3 - 2 * approach);
        const dx = f.dx * b.width / 100, dy = f.dy * b.height / 100;
        ctx.save();
        if (t === 1 && (v < 0 || v > height)) {
          ctx.font = "bold 17px system-ui";
          ctx.fillStyle = "#ffe4a1";
          ctx.fillText(v < 0 ? "💩 ↑" : "💩 ↓", Math.max(20, Math.min(width - 20, u)), v < 0 ? 14 : height - 14);
        } else {
          if (f.calm) ctx.translate(t < 1 ? x : u + dx, t < 1 ? y : v + dy);
          else {
            // Keep the arc's control point at least half a glyph below the top of the roster.
            const rise = Math.min(160, Math.max(40, Math.hypot(u - x, v - y) * 0.25), Math.max(0, (y + v - 32) / 4));
            const arc = 4 * t * (1 - t);
            ctx.translate(x + (u - x) * t + f.bend * arc + dx * blend, y + (v - y) * t - rise * arc + dy * blend);
            if (t < 1) ctx.rotate(t * Math.PI * 2);
          }
          // Shrink to the mark's size so overlapping landings don't hide the other spots.
          const scale = 1 + (Math.max(12, b.width * 0.32) / 28 - 1) * (f.calm ? Math.floor(t) : blend);
          ctx.scale(scale, scale);
          if (t === 1) ctx.globalAlpha = Math.max(0, 1 - (age - f.ms) / 750);
          ctx.fillText("💩", 0, 0);
        }
        ctx.restore();
      }
      flights.length = keep;
      if (changed) refresh();
      if (keep) frame = requestAnimationFrame(step);
      else clear();
    };
    const play = (list, from, to, impact, pattern) => {
      if (frame && !box.getClientRects().length) clear();
      if (!frame) {
        box = list;
        while (box.parentElement && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
        if (box === document.documentElement) box = list;
        document.body.append(layer);
        frame = requestAnimationFrame(step);
      }
      // Room capacity plus the stage, even if the roster churns during a volley.
      if (flights.length < 5200) flights.push({ from, to, impact, pattern, slot: -1, dx: 0, dy: 0,
        x: 0, y: 0, bend: 0, ms: 0, at: 0, calm: calm.matches });
      else land(impact);
    };
    return { play, clear };
  };

  const create = ({ list, send, say, nameOf, signal }) => {
    const meters = new Map(), badges = new Map(), pending = new Map(), patterns = new Map();
    const layout = (id) => {
      let p = patterns.get(id);
      if (!p) patterns.set(id, p = pattern());
      return p;
    };
    let room, me, rules, snapshot, serial = 0, offset = 0, ready = 0, timer = 0, bannerTimer = 0;
    const banner = make("div", "hc-throw-banner");
    banner.setAttribute("role", "status");
    const flash = (line) => {
      text(banner, line);
      if (!banner.isConnected) document.body.append(banner);
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => banner.remove(), 2000);
    };
    const clock = () => Date.now() + offset;
    const allowed = (row) => rules?.enabled && P.eligible(row) && row.id !== me;
    const action = () => {
      const node = make("div", "hc-lob"), go = make("button", "hc-lob-button"), caption = make("span", ""), hint = make("span", "hc-lob-hint");
      const bar = make("span", "hc-lob-bar"), icon = make("span", "hc-lob-icon", "💩");
      go.type = "button";
      icon.setAttribute("aria-hidden", "true");
      go.append(icon, caption, bar);
      const info = make("span", "hc-lob-info"), progress = make("span", "hc-lob-progress");
      hint.id = "hc-lob-hint";
      info.id = "hc-lob-info";
      go.setAttribute("aria-describedby", hint.id + " " + info.id);
      node.append(go, hint, progress, info);
      let target = null, dismiss = null;
      const paint = (now) => {
        const m = target && meters.get(target.id);
        go.hidden = !target || !allowed(target);
        node.hidden = go.hidden && !m?.mute;
        if (node.hidden) return;
        const wait = Math.max(0, ready - now);
        go.disabled = go.hidden || wait > 0;
        text(caption, wait ? "Ready in " + seconds(wait) : "Lob poop");
        bar.style.transform = "scaleX(" + Math.min(1, wait / rules.gap) + ")";
        const n = m ? P.count(m, now) : 0;
        progress.hidden = !rules.threshold || !rules.enabled || !!m?.mute;
        if (!progress.hidden) progress.style.setProperty("--fill", n / rules.threshold * 100 + "%");
        text(info, !rules.enabled ? "" : "Lob every " + seconds(rules.gap) +
          (rules.threshold ? " · One hit clears every " + seconds(rules.fade) : ""));
        text(hint, m?.mute > now ? "Muted · " + seconds(m.mute - now) :
          m?.mute ? "Recovering · " + seconds(P.expires(m) - now) :
          rules.threshold ? `${n} / ${rules.threshold} hits to mute for ${seconds(rules.duration)}` : "Just for fun · no mute");
      };
      go.addEventListener("click", () => {
        if (!allowed(target) || ready > clock()) return;
        const to = target.id;
        if (send("throw", { item: "poop", to }, (msg) => {
          if (!msg.ok) ready = clock() + (msg.error?.retryAfter || 0) * 1000;
          refresh();
        })) {
          ready = clock() + rules.gap;
          dismiss();
          refresh();
        }
      }, { signal });
      const select = (row, close) => {
        target = row;
        dismiss = close;
        paint(clock());
        return node;
      };
      return { select, paint, node };
    };
    const menu = action();
    const toggle = make("input", ""), settings = make("div", "hc-throw-settings");
    toggle.type = "checkbox";
    toggle.setAttribute("role", "switch");
    const label = make("label", "hc-throw-toggle");
    label.append(toggle, "Allow poop throws");
    const fields = {}, names = { gap: "Lob cooldown", threshold: "Poops to mute", fade: "Clear one hit every", duration: "Mute duration", recovery: "Recovery time" };
    const detail = make("p", "hc-throw-help"), actions = make("div", "hc-settings-actions");
    const reset = make("button", "foot-button", "Defaults"), apply = make("button", "foot-button foot-primary", "Apply lob rules");
    reset.type = apply.type = "button";
    detail.setAttribute("role", "status");
    settings.append(label);
    for (const key in names) {
      const row = make("label", "hc-throw-threshold", names[key]), select = fields[key] = make("select", "hc-throw-count");
      for (const n of P.choices[key]) select.add(new Option(key === "threshold" ? n ? String(n) : "Off" : seconds(n), String(n)));
      row.append(select);
      settings.append(row);
    }
    settings.append(detail);
    actions.append(reset, apply);
    // Apply the whole draft together. Editing multiple controls clears partial meters only once.
    const draft = () => {
      const s = { enabled: toggle.checked };
      for (const key in fields) s[key] = Number(fields[key].value);
      return s;
    };
    const describe = () => {
      const s = draft();
      for (const key in fields) fields[key].disabled = !s.enabled || (!s.threshold && key !== "threshold" && key !== "gap");
      reset.disabled = P.same(s, P.defaults);
      apply.disabled = P.same(s, rules);
      text(detail, !s.enabled ? "Nobody can throw in this room." : !s.threshold ? "Cosmetic only. Hits won’t mute anyone." :
        "During recovery, hits can’t mute the speaker again.");
    };
    const showSettings = (s = rules) => {
      toggle.checked = s.enabled;
      for (const key in fields) fields[key].value = String(s[key]);
      describe();
    };
    settings.addEventListener("change", describe, { signal });
    reset.addEventListener("click", () => showSettings(P.defaults), { signal });
    const open = (close) => {
      showSettings();
      apply.onclick = () => {
        apply.disabled = true;
        if (!send("throwSettings", draft(), (msg) => {
          if (msg.ok) close();
          else describe();
        })) describe();
      };
    };

    const badge = (id, m, now) => {
      let el = badges.get(id);
      if (!el?.isConnected) {
        const face = tile(list, id);
        if (!face) return;
        el = make("span", "hc-poop");
        el.append(make("span", "hc-poop-spots"), make("span", "hc-poop-total"));
        face.append(el);
        badges.set(id, el);
      }
      const spots = el.firstChild, total = el.lastChild, n = P.count(m, now);
      const mode = m.mute > now ? "muted" : m.mute ? "recovery" : "filling";
      const ms = mode === "muted" ? m.mute - now : P.expires(m) - now;
      const fraction = mode === "filling" ? n / rules.threshold : ms / (mode === "muted" ? m.duration || P.defaults.duration : m.recovery || P.defaults.recovery);
      if (el.dataset.mode !== mode) el.dataset.mode = mode;
      el.style.setProperty("--fill", fraction * 100 + "%");
      const p = layout(id), marks = p.marks;
      // A reconnect restores the timer without any flights. Rebuild only the visible spots.
      const amount = Math.min(mode === "muted" ? marks.length || rules.threshold || SPOTS : n, SPOTS);
      // The faded splat leaves its own place. Others keep theirs when they move up the queue.
      while (marks.length > amount) marks.shift();
      while (spots.childElementCount > amount) spots.firstChild.remove();
      for (let i = 0; i < amount; i++) {
        if (i === marks.length) marks.push(aim(p));
        const dot = spots.children[i] || spots.appendChild(make("span", "", "💩"));
        const point = p.places[marks[i]];
        if (dot.dataset.slot !== String(marks[i])) {
          dot.dataset.slot = String(marks[i]);
          dot.style.left = (50 + point.x) + "%";
          dot.style.top = (50 + point.y) + "%";
        }
      }
      // Only the newest five hits have visible marks. Older hits drain from the count first.
      if (amount) spots.firstChild.style.opacity = mode === "muted" || n > SPOTS ? 1 : (ms / (m.fade || P.defaults.fade) - n + 1);
      spots.style.opacity = mode === "muted" ? fraction : 1;
      text(total, mode === "muted" ? "🔇 " + seconds(ms) : mode === "recovery" ? "🛡 " + seconds(ms) : n + "/" + rules.threshold);
    };
    const refresh = () => {
      clearTimeout(timer);
      const now = clock();
      for (const [id, m] of meters) {
        if (P.expires(m) <= now) meters.delete(id);
        else badge(id, m, now);
      }
      for (const [id, el] of badges) if (!meters.has(id)) { el.remove(); badges.delete(id); }
      for (const id of patterns.keys()) if (!meters.has(id) && !pending.has(id)) patterns.delete(id);
      menu.paint(now);
      if (meters.size || ready > now) timer = setTimeout(refresh, 100);
    };
    // One batch carries only the final meter per target. Reconstruct the intermediate steps with the
    // server's hit times. Shorter throws can overtake longer ones, so consume one step per landing.
    const queue = (id, at) => {
      let q = pending.get(id);
      const prior = q ? q.steps.at(-1) : meters.get(id);
      const next = P.hit(prior, rules, at);
      if (next && next !== prior) {
        if (!q) pending.set(id, q = { id, steps: [] });
        q.steps.push(next);
      }
      return q;
    };
    const land = (q, slot = -1) => {
      if (!q || pending.get(q.id) !== q) return false;
      const m = q.steps.shift();
      if (!q.steps.length) pending.delete(q.id);
      if (m) {
        const p = layout(q.id);
        if (slot < 0) slot = aim(p);
        const previous = p.marks.indexOf(slot);
        if (previous < 0) p.marks.push(slot);
        else {
          p.marks.copyWithin(previous, previous + 1);
          p.marks[p.marks.length - 1] = slot;
        }
        meters.set(q.id, m);
      }
      return !!m;
    };
    const fx = effects(land, refresh);
    const clear = () => {
      pending.clear();
      patterns.clear();
      fx.clear();
      clearTimeout(timer);
      clearTimeout(bannerTimer);
      banner.remove();
      meters.clear();
      for (const el of badges.values()) el.remove();
      badges.clear();
      rules = snapshot = lastSettings = null;
      ready = serial = offset = 0;
      menu.select(null);
    };
    let lastSettings = null;
    const update = (next, self) => {
      if (room !== next || me !== self) { clear(); room = next; me = self; }
      if (!room) return;
      const incoming = room.chat?.throws;
      if (!incoming) return;
      const settings = incoming === lastSettings ? rules : P.read(incoming);
      if (!settings) return;
      lastSettings = incoming;
      if (!rules || !P.same(settings, rules)) {
        if (rules) {
          for (const [id, m] of meters) if (!m.mute) meters.delete(id);
          for (const [id, q] of pending) {
            if (q.steps.at(-1).mute) q.steps.fill(null, 0, -1);
            else pending.delete(id);
          }
          flash(words(settings));
        }
        rules = settings;
        showSettings();
        refresh();
      }
      if (room.throwState && snapshot !== room.throwState) {
        snapshot = room.throwState;
        offset = snapshot.at - Date.now();
        serial = snapshot.serial;
        ready = snapshot.ready;
        pending.clear();
        fx.clear();
        meters.clear();
        for (const [id, m] of snapshot.meters) meters.set(id, m);
        refresh();
      }
    };
    const receive = (msg) => {
      if (!rules || msg.serial <= serial) return;
      offset = msg.at - Date.now();
      const start = Math.max(0, msg.hits.length - (msg.serial - serial));
      serial = msg.serial;
      let note = "", targeted = "";
      const visible = list.getClientRects().length && !document.hidden;
      // Messages can replace the roster on phones. Only Room bylines carry participant IDs. Pick the latest
      // visible portrait for each person and otherwise use a brief notice, keeping the reader in place.
      const faces = new Map();
      let log;
      if (!visible && !document.hidden) {
        for (const author of document.querySelectorAll(".oc-author-profile[data-participant]")) {
          const face = author.querySelector(".oc-author-face"), rect = face.getBoundingClientRect();
          if (!rect.width) continue;
          log = author.closest(".chat-log");
          const clip = log.getBoundingClientRect();
          if (rect.top >= clip.top && rect.bottom <= clip.bottom) faces.set(author.dataset.participant, face);
        }
      }
      for (let i = start; i < msg.hits.length; i++) {
        const [from, to, at] = msg.hits[i];
        if (from === me) ready = at + rules.gap;
        const a = visible ? tile(list, from) : faces.get(from), b = visible ? tile(list, to) : faces.get(to);
        const impact = queue(to, at);
        if (a && b) fx.play(visible ? list : log, a, b, impact, layout(to));
        else {
          land(impact);
          if (!document.hidden) note = nameOf(from) + "   💩   →   " + nameOf(to);
        }
        if (to === me) targeted = nameOf(from) + " lobbed poop at you";
      }
      // Keep the authoritative deadline, including time already spent in flight.
      for (const [id, m] of msg.meters) if (m) {
        const q = pending.get(id);
        if (q) q.steps[q.steps.length - 1] = m;
        else meters.set(id, m);
      }
      if (note) flash(note);
      else if (targeted) say(targeted);
      refresh();
    };
    return { settings, actions, open, receive, update, dispose: clear, menu: menu.select };
  };
  BL.chatThrows = { create };
})();
