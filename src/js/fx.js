(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { models } = BL;
  const { createNode, addChild, removeChild } = BL.scene;
  // Housekeeping trims the idle particle-node pool back to this many nodes.
  const POOL_KEEP = 32;
  const setVec = (v, x, y, z) => {
    v.x = x;
    v.y = y;
    v.z = z;
    return v;
  };
  const CONFETTI = ["#d8892b", "#22c55e", "#6f9fca", "#f3efe4", "#f5c542"].map((c) => models.particleGeometry(c, 0.09, 0.6));
  const SMOKE_TRAIL = models.particleGeometry("#c9cbce", 0.09, 0.15);
  const SCREEN = { x: 0, y: 0, depth: 0 };
  const OVERLAY_PIXELS = 2.6e6;
  const overlayDpr = (width, height, deviceDpr, tierDpr) => Math.min(deviceDpr, tierDpr,
    Math.sqrt(OVERLAY_PIXELS / Math.max(1, width * height)));
  const overlaySize = (width, height, deviceDpr, tierDpr) => {
    const dpr = overlayDpr(width, height, deviceDpr, tierDpr);
    return [Math.max(1, Math.floor(width * dpr)), Math.max(1, Math.floor(height * dpr))];
  };
  // Safari paints a 2D canvas into a page layer as sharp as the screen and keeps three of them: 36 MB on a phone for a
  // 2 MB canvas. So the overlay's box takes only its canvas's own pixels, and the stylesheet draws it up to the stage.
  const fitOverlay = (overlay, width, height) => {
    const device = window.devicePixelRatio || 1;
    overlay.style.setProperty("--overlay-x", Math.min(1, overlay.width / (width * device)));
    overlay.style.setProperty("--overlay-y", Math.min(1, overlay.height / (height * device)));
  };
  // The overlay's size as drawn, in CSS pixels: its box may be smaller (see fitOverlay).
  const overlayBox = (overlay) => {
    const box = overlay.getBoundingClientRect();
    return [Math.round(box.width), Math.round(box.height)];
  };
  // Sleep marks span 11px to 23px, so the whole font range is a fixed table instead of per-frame strings.
  const ZZZ_FONTS = [];
  for (let size = 11; size <= 23; size++) ZZZ_FONTS[size] = `${size}px ui-monospace, monospace`;
  // A bubble's text and font are fixed once it is said, so its width is measured there, not on every
  // painted frame. The scratch context carries the same font drawBubble draws with, so its metrics match.
  let measureCtx = null;
  const measureBubble = (text) => {
    if (!measureCtx) {
      measureCtx = document.createElement("canvas").getContext("2d");
      measureCtx.font = "bold 10px ui-monospace, monospace";
    }
    return measureCtx.measureText(text).width;
  };
  // World speech. Every line is said a bubble at a time, as a game's dialogue box does: split into beats at its line
  // breaks, each beat one or two rows broken between words, shown whole, with "..." and a bobbing down arrow at the
  // bubble's bottom right while another beat follows. A beat goes on after a readable pause, sooner when the
  // speaker's place calls `next`. A beat is its array of rows.
  const ROW_MAX = 44, ROWS = 2, ROW_H = 12, MORE_W = 8;
  const readTime = (letters) => 1.6 + letters * 0.06;
  const beatsOf = (text, most = ROW_MAX, tall = ROWS) => {
    const out = [];
    for (const part of String(text).split("\n")) {
      let row = "", rows = [];
      for (const word of part.split(" ")) {
        if (!word) continue;
        // Room for the trailing "..." a beat gets when another follows.
        if (row && row.length + word.length + 1 > most - 3) {
          rows.push(row); row = "";
          if (rows.length === tall) { out.push(rows); rows = []; }
        }
        row += (row ? " " : "") + word;
      }
      if (row) rows.push(row);
      if (rows.length) out.push(rows);
    }
    // Every beat but the line's last trails off, as the arrow says more follows, unless it ends in punctuation.
    for (let i = 0; i < out.length - 1; i++) {
      const rows = out[i], last = rows.length - 1;
      if (!/\p{P}$/u.test(rows[last])) rows[last] += "...";
    }
    return out;
  };
  // `text` is one row, or a beat's rows with `tw` the widest; `more` widens the bubble for the arrow, and `bob` lifts
  // it a pixel.
  // A bubble's box and words are painted once into a canvas of their own and stamped each frame: setting a font on the
  // overlay, which lives in the document, restyles it every time, and filling text is the costliest part of a bubble.
  // The tail and the arrow, which move, are still drawn live. At most BOX_CACHE boxes are kept, keyed by their words
  // (and whether the arrow widens them), the least recently stamped repainted for a new line; their canvases are reused.
  const BOX_CACHE = 24, BUBBLE_FONT = "bold 10px ui-monospace, monospace", BUBBLE_BG = "rgba(18,18,18,0.95)", BUBBLE_RIM = "#d8892b";
  const boxes = new Map();
  let boxFrame = 0, boxDpr = 1, boundW = 0, boundH = 0;
  const paintBox = (box, text, tw, more, dpr) => {
    const rows = Array.isArray(text) ? text.length : 1, px = 3;
    if (tw === undefined) tw = measureBubble(text);
    const bw = Math.ceil((tw + 28 + (more ? MORE_W : 0)) / px) * px, bh = 11 * px + (rows - 1) * ROW_H;
    box.bw = bw; box.bh = bh; box.dpr = dpr;
    const canvas = box.canvas, c = box.ctx;
    canvas.width = Math.ceil(bw * dpr); canvas.height = Math.ceil(bh * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = BUBBLE_BG;
    c.fillRect(px, px, bw - 2 * px, bh - 2 * px);
    c.fillStyle = BUBBLE_RIM;
    c.fillRect(px, 0, bw - 2 * px, px);
    c.fillRect(px, bh - px, bw - 2 * px, px);
    c.fillRect(0, px, px, bh - 2 * px);
    c.fillRect(bw - px, px, px, bh - 2 * px);
    c.font = BUBBLE_FONT;
    c.fillStyle = "#eeeeee";
    c.textAlign = "center";
    const cx = (bw - (more ? MORE_W : 0)) / 2, mid = bh / 2 + 4;
    if (rows === 1) c.fillText(Array.isArray(text) ? text[0] : text, cx, mid);
    else for (let r = 0; r < rows; r++) c.fillText(text[r], cx, mid + (r - (rows - 1) / 2) * ROW_H);
  };
  const boxFor = (key, text, tw, more, paint = paintBox) => {
    let box = boxes.get(key);
    if (!box) {
      if (boxes.size >= BOX_CACHE) {
        let oldest = null;
        for (const entry of boxes.values()) if (!oldest || entry.used < oldest.used) oldest = entry;
        boxes.delete(oldest.key);
        box = oldest;
      } else {
        const canvas = document.createElement("canvas");
        box = { key: "", canvas, ctx: canvas.getContext("2d"), bw: 0, bh: 0, dpr: 0, used: 0 };
      }
      box.key = key;
      boxes.set(key, box);
      paint(box, text, tw, more, boxDpr);
    } else if (box.dpr !== boxDpr) paint(box, text, tw, more, boxDpr);
    box.used = boxFrame;
    return box;
  };
  // `key` names the words as drawn: a speaker's bubble carries its own (`showBeat`); a scene's line is its own text.
  const drawBubble = (ctx, text, x, y, alpha, tw, more = false, bob = 0, key = null, look = null, beside = 0) => {
    if (key === null) key = (Array.isArray(text) ? text.join("\n") : text) + (more ? "\u0001" : "");
    if (look) return look.draw(ctx, boxFor(look.id + key, text, tw, more, look.paint), x, y, alpha, more, bob, boundW, boundH, beside);
    const box = boxFor(key, text, tw, more);
    const px = 3, bw = box.bw, bh = box.bh;
    const bx = Math.round(Math.max(8, Math.min(boundW - bw - 8, x - bw / 2)) / px) * px;
    const by = Math.round(Math.max(8, Math.min(boundH - bh - 14, y - bh - 14)) / px) * px;
    const tx = Math.round(Math.max(bx + 2 * px, Math.min(bx + bw - 2 * px, x)) / px) * px;
    ctx.globalAlpha = alpha;
    ctx.drawImage(box.canvas, bx, by, bw, bh);
    ctx.fillStyle = BUBBLE_RIM;
    ctx.fillRect(tx - 2 * px, by + bh, 4 * px, px);
    ctx.fillRect(tx - px, by + bh + px, 2 * px, px);
    ctx.fillStyle = BUBBLE_BG;
    ctx.fillRect(tx - px, by + bh - px, 2 * px, 2 * px);
    if (more) {
      const ax = bx + bw - px - MORE_W - 1, ay = by + bh - px - 7 + bob;
      ctx.fillStyle = "#d8892b";
      ctx.fillRect(ax, ay, 7, 1);
      ctx.fillRect(ax + 1, ay + 1, 5, 1);
      ctx.fillRect(ax + 2, ay + 2, 3, 1);
      ctx.fillRect(ax + 3, ay + 3, 1, 1);
    }
    ctx.globalAlpha = 1;
    return by + bh + 2 * px;
  };
  // `speech`, a land's own look for its bubbles in place of these (keep-speech.js): `fit(width)` how many letters a row takes,
  // `rows` a beat, `measure` a row's width, `paint` a box, `draw` it.
  const create = ({ root, renderer, camera, overlay, tickerAt, particleReserve = 0, smokeFree = false, tickerVisible = null, hud = null, overlayVisible = null, zzzVisible = null, characterOccluded = null, renderOpts = null, speech = null }) => {
    const overlayCtx = overlay.getContext("2d");
    const visibility = BL.characterVisibility.create({ root, renderer, camera, occluded: characterOccluded, renderOpts });
    const speechScreen = { x: 0, y: 0 };
    if (hud) hud.tooltip.setVisibility(visibility);
    // Prepare only the current celebrants' exact sight queries while the scene
    // is covered. Immutable blocker meshes remain shared across scene visits.
    const warmVisibility = (crew) => {
      BL.scene.updateWorld(root);
      visibility.begin();
      for (const cave of crew.list) if (cave.state === "working") visibility.visible(cave);
    };
    const particles = [];
    const particlePool = [];
    const MAX_PARTICLES = 240;
    const makeParticle = () => {
      const p = { node: createNode({ visible: false, sightHidden: true }), vx: 0, vy: 0, vz: 0, life: 0, spin: 0, gravity: 3.2, floor: 0.03, smoke: false, maxLife: 0 };
      addChild(root, p.node);
      return p;
    };
    for (let i = 0; i < Math.min(particleReserve, POOL_KEEP); i++) particlePool.push(makeParticle());
    const spawnParticle = (geometry, x, y, z, vx, vy, vz, life, spin = 6, gravity = 3.2, floor = 0.03) => {
      if (particles.length >= MAX_PARTICLES) return null;
      const p = particlePool.pop() || makeParticle();
      p.node.geometry = geometry;
      p.node.visible = true;
      setVec(p.node.position, x, y, z);
      setVec(p.node.scale, 1, 1, 1);
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
      p.life = life;
      p.spin = spin;
      p.smoke = false;
      p.maxLife = life;
      p.gravity = gravity;
      p.floor = floor;
      particles.push(p);
      return p;
    };
    const stepParticles = (dt) => {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          p.node.visible = false;
          particles.splice(i, 1);
          particlePool.push(p);
          continue;
        }
        if (p.smoke) {
          const drag = Math.max(0, 1 - 1.6 * dt);
          p.vx *= drag;
          p.vz *= drag;
          p.vy += 0.3 * dt;
          p.node.position.x += p.vx * dt;
          p.node.position.y += p.vy * dt;
          p.node.position.z += p.vz * dt;
          p.node.rotation.y += p.spin * dt;
          const s = (0.5 + 1.3 * (1 - p.life / p.maxLife)) * Math.min(1, p.life / 0.3);
          p.node.scale.x = p.node.scale.y = p.node.scale.z = s;
          continue;
        }
        p.vy -= p.gravity * dt;
        p.node.position.x += p.vx * dt;
        p.node.position.y += p.vy * dt;
        p.node.position.z += p.vz * dt;
        if (p.node.position.y < p.floor) {
          p.node.position.y = p.floor;
          p.vy *= -0.3;
          p.vx *= 0.7;
          p.vz *= 0.7;
        }
        p.node.rotation.x += p.spin * dt;
        p.node.rotation.z += p.spin * 0.7 * dt;
        const s = Math.min(1, p.life / 0.4);
        p.node.scale.x = p.node.scale.y = p.node.scale.z = s;
      }
    };
    const burst = (x, y, z, count, geos, speed = 3) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.6);
        spawnParticle(geos[i % geos.length], x, y, z, Math.cos(a) * s, 1.5 + Math.random() * 2.5, Math.sin(a) * s, 1.4 + Math.random() * 0.8);
      }
    };
    const puff = (x, y, z, vx, vy, vz, life, pooledOnly = false) => {
      if (smokeFree || pooledOnly && !particlePool.length) return;
      const p = spawnParticle(SMOKE_TRAIL, x, y, z, vx, vy, vz, life, 1.2);
      if (p) p.smoke = true;
    };
    const bubbles = [];
    const zzz = [];
    const damageNumbers = Array.from({ length: 32 }, () => ({ x: 0, y: 0, z: 0, life: 0, text: "" }));
    let damageCursor = 0, damageCount = 0;
    const DAMAGE_LIFE = 0.8;
    const damageNumber = (x, y, z, amount) => {
      if (!(amount > 0)) return;
      const number = damageNumbers[damageCursor];
      damageCursor = (damageCursor + 1) % damageNumbers.length;
      if (!number.life) damageCount++;
      number.x = x + (Math.random() - 0.5) * 0.2;
      number.y = y + (Math.random() - 0.5) * 0.08;
      number.z = z + (Math.random() - 0.5) * 0.2;
      number.life = DAMAGE_LIFE;
      number.text = String(Math.round(amount * 2) / 2);
    };
    let ticker = null;
    const MAX_BUBBLES = 10;
    // Shows beat `i` of a bubble's line: up for a readable pause, the last beat for the line's `dur`, or until the
    // speaker says another or is hushed for a held line.
    const showBeat = (b, i) => {
      const rows = b.beats[i];
      b.beat = i; b.rows = rows; b.t = 0; b.letters = 0; b.tw = 0;
      b.key = rows.join("\n") + (i + 1 < b.beats.length ? "\u0001" : "");
      for (const row of rows) { b.letters += row.length; b.tw = Math.max(b.tw, (speech ? speech.measure : measureBubble)(row)); }
      b.life = i < b.beats.length - 1 ? readTime(b.letters) : b.hold ? Infinity : b.dur;
    };
    const beatsFor = (text) => {
      if (!speech) return beatsOf(text);
      let most = speech.fit(cssW), beats = beatsOf(text, most, speech.rows);
      // A line of one beat has its rows evened out, so no word is left alone on the last; narrower than its longest word
      // (and the "..."'s room), no row could change.
      const least = Math.max(...String(text).split(/\s/).map((word) => word.length));
      if (beats.length === 1 && beats[0].length > 1) while (most > least) { const next = beatsOf(text, --most, speech.rows); if (next.length > 1 || next[0].length > beats[0].length) break; beats = next; }
      return beats;
    };
    const bubbleOf = (cave) => bubbles.find((b) => b.cave === cave);
    // A speaker's bubble holds still against their sway (a hover's bob, a walk's step) so it stays readable: it
    // follows only once they move more than STEADY pixels from where it stands, and settles back over them slowly.
    // It snaps over them when it first shows, or shows again after they were hidden.
    const STEADY = 12, SETTLE = 0.5, steadied = { x: 0, y: 0 };
    const steady = (b, at, dt) => {
      if (!b.placed) { b.sx = at.x; b.sy = at.y; b.placed = true; }
      else {
        b.sx = Math.max(at.x - STEADY, Math.min(at.x + STEADY, b.sx + (at.x - b.sx) * Math.min(1, dt * SETTLE)));
        b.sy = Math.max(at.y - STEADY, Math.min(at.y + STEADY, b.sy + (at.y - b.sy) * Math.min(1, dt * SETTLE)));
      }
      steadied.x = b.sx; steadied.y = b.sy;
      return steadied;
    };
    // A speaker says one line at a time: a new one replaces what they were saying. `hold` keeps its last beat up, for
    // dialogue that stays on screen until the place moves on.
    const say = (cave, text, dur = 2.4, hold = false) => {
      const beats = beatsFor(text);
      if (!beats.length) return;
      let b = bubbleOf(cave);
      if (!b) {
        if (bubbles.length >= MAX_BUBBLES) bubbles.shift();
        bubbles.push(b = { cave, at: null, beats, beat: 0, rows: null, key: "", letters: 0, tw: 0, t: 0, life: 0, dur, hold, sx: 0, sy: 0, placed: false });
      }
      b.beats = beats; b.dur = dur; b.hold = hold;
      showBeat(b, 0);
    };
    // Said at a place. The bubble, or null: its `at` may be moved, and with `beside`, in a land with a look of
    // its own, it stands that many metres to one side of it.
    const sayAt = (x, y, z, text, dur = 2) => {
      const beats = beatsFor(text);
      if (!beats.length) return null;
      if (bubbles.length >= MAX_BUBBLES) bubbles.shift();
      const b = { cave: null, at: { x, y, z }, beats, beat: 0, rows: null, key: "", letters: 0, tw: 0, t: 0, life: 0, dur, hold: false, beside: 0, sx: 0, sy: 0, placed: false };
      showBeat(b, 0);
      bubbles.push(b);
      return b;
    };
    // Goes on to the next beat of a speaker's line. False once the line is on its last beat, or the speaker says
    // nothing.
    const next = (cave) => {
      const b = bubbleOf(cave);
      if (!b || b.beat + 1 >= b.beats.length) return false;
      showBeat(b, b.beat + 1);
      return true;
    };
    // Whether another beat of the speaker's line follows the one up.
    const more = (cave) => {
      const b = bubbleOf(cave);
      return !!b && b.beat + 1 < b.beats.length;
    };
    // Whether the speaker has said their line through: its last beat up for its readable pause, or gone.
    const said = (cave) => {
      const b = bubbleOf(cave);
      return !b || b.beat + 1 >= b.beats.length && b.t >= readTime(b.letters);
    };
    const hush = (cave) => {
      const i = bubbles.findIndex((b) => b.cave === cave);
      if (i >= 0) bubbles.splice(i, 1);
    };
    const zzzAt = (x, y, z, cave = null) => {
      zzz.push({ x, y, z, cave, t: 0 });
      if (zzz.length > 40) zzz.shift();
    };
    // The ticker's glow is baked once into a small canvas: a shadow blur on the full overlay costs
    // twenty to forty milliseconds a frame at a 4K backing store, and the text never changes.
    const TICKER_PAD = 18, TICKER_ASCENT = 10;
    const renderTicker = (text, dpr) => {
      const ctx = overlayCtx;
      ctx.font = "bold 13px ui-monospace, monospace";
      const w = Math.ceil(ctx.measureText(text).width) + TICKER_PAD * 2, h = 13 + TICKER_PAD * 2;
      const canvas = document.createElement("canvas"), c = canvas.getContext("2d");
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.font = "bold 13px ui-monospace, monospace";
      c.textAlign = "center";
      c.fillStyle = "#ffd27a";
      c.shadowColor = "#d8892b";
      c.shadowBlur = 12;
      c.fillText(text, w / 2, TICKER_PAD + TICKER_ASCENT);
      return { canvas, w, h };
    };
    const showTicker = (text, dur) => {
      if (tickerVisible && !tickerVisible()) { ticker = null; return; }
      ticker = { text, t: 0, dur, image: null, dpr: 0 };
    };
    let overlayW = 0, overlayH = 0, overlayRatio = 1, overlayDevice = 0;
    // The overlay's CSS size, read on resize rather than every frame: a per-frame read forces layout after the HUD writes.
    let [cssW, cssH] = overlayBox(overlay);
    const sizeObserver = new ResizeObserver(() => { [cssW, cssH] = overlayBox(overlay); });
    sizeObserver.observe(overlay);
    const projectRaw = (x, y, z) => renderer.project(x, y, z, SCREEN);
    const project = (x, y, z) => !overlayVisible || overlayVisible(x, y, z) ? projectRaw(x, y, z) : null;
    const drawSpeech = (ctx, text, x, y, alpha, cave = null, tw, more = false, bob = 0) => {
      if (cave) {
        if (!visibility.anchor(cave, speechScreen)) return;
        x = speechScreen.x; y = speechScreen.y;
      }
      paintSpeech(ctx, text, x, y, alpha, cave, tw, more, bob, null);
    };
    // A speaker with a nameplate of its own over the head (remote-players.js) lifts its bubble by `speechLift` pixels.
    const paintSpeech = (ctx, text, x, y, alpha, cave, tw, more, bob, key, beside = 0) => {
      const space = (hud ? hud.tooltip.speechSpace(cave) : 0) + (cave && cave.speechLift || 0);
      const bottom = drawBubble(ctx, text, x, y - space, alpha, tw, more, bob, key, speech, beside);
      if (hud) hud.tooltip.belowSpeech(cave, bottom);
    };
    // drawExtra paints between the bubbles and the ticker, or under both in a land with a look of its own (`speech`).
    const drawOverlay = (dt, drawExtra) => {
      visibility.begin(dt);
      if (hud) hud.tooltip.beginFrame();
      const w = cssW, h = cssH;
      const device = window.devicePixelRatio || 1;
      const dpr = overlayDpr(w, h, device, BL.glRenderer.QUALITY[renderer.quality]?.dpr || 1);
      if (w !== overlayW || h !== overlayH || dpr !== overlayRatio || device !== overlayDevice) {
        overlayW = w;
        overlayH = h;
        overlayRatio = dpr;
        overlayDevice = device;
        const size = overlaySize(w, h, device, BL.glRenderer.QUALITY[renderer.quality]?.dpr || 1);
        overlay.width = size[0];
        overlay.height = size[1];
        fitOverlay(overlay, w, h);
        overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      const ctx = overlayCtx;
      ctx.clearRect(0, 0, w, h);
      // The bubbles keep inside the overlay and stamp boxes painted at its density.
      boxDpr = dpr; boundW = w; boundH = h; boxFrame++;
      if (damageCount) {
        ctx.save();
        ctx.font = "bold 12px ui-monospace, monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = "#ff4545";
        ctx.strokeStyle = "#24100e";
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        for (let i = 0; i < damageNumbers.length; i++) {
          const number = damageNumbers[i];
          if (!number.life) continue;
          number.life = Math.max(0, number.life - dt);
          if (!number.life) { number.text = ""; damageCount--; continue; }
          const pos = project(number.x, number.y + (DAMAGE_LIFE - number.life) * 0.45, number.z);
          if (!pos) continue;
          ctx.globalAlpha = Math.min(1, number.life / 0.25);
          ctx.strokeText(number.text, pos.x, pos.y);
          ctx.fillText(number.text, pos.x, pos.y);
        }
        ctx.restore();
      }
      ctx.fillStyle = "#ffb347";
      for (let i = zzz.length - 1; i >= 0; i--) {
        const p = zzz[i];
        p.t += dt;
        if (p.t > 2.4) {
          zzz.splice(i, 1);
          continue;
        }
        const y = p.y + p.t * 0.45;
        const pos = project(p.x, y, p.z);
        // A drifting z is at most 23 px tall plus its 6 px sway. Do not run
        // exact room/terrain sight sweeps for marks wholly outside the canvas.
        // Its lifetime still advances so turning back never replays old marks.
        if (!pos || pos.x < -32 || pos.x > w + 32 || pos.y < -32 || pos.y > h + 32) continue;
        if (zzzVisible && !zzzVisible(p.cave, p.x, y, p.z, p)) continue;
        ctx.globalAlpha = (1 - p.t / 2.4) * 0.8;
        ctx.font = ZZZ_FONTS[Math.round(11 + p.t * 5)];
        ctx.fillText("z", pos.x + Math.sin(p.t * 3) * 6, pos.y);
      }
      ctx.globalAlpha = 1;
      // Bubbles with a look of their own lie over what the scene draws, not under it.
      if (speech) drawExtra(ctx, project, drawSpeech);
      for (let i = bubbles.length - 1; i >= 0; i--) {
        const b = bubbles[i];
        b.t += dt;
        if (b.t > b.life) {
          if (b.beat + 1 >= b.beats.length) {
            bubbles.splice(i, 1);
            continue;
          }
          showBeat(b, b.beat + 1);
        }
        let pos, beside = 0;
        if (b.cave) {
          if (!visibility.anchor(b.cave, speechScreen)) { b.placed = false; continue; }
          pos = steady(b, speechScreen, dt);
        } else if (!(pos = project(b.at.x, b.at.y, b.at.z))) continue;
        else if (speech && b.beside) {
          speechScreen.x = pos.x; speechScreen.y = pos.y;
          const up = projectRaw(b.at.x, b.at.y + 1, b.at.z);
          if (up) beside = b.beside * Math.max(0, speechScreen.y - up.y);
          pos = speechScreen;
        }
        // The box fades in with the line's first beat and out with its last; the beats between follow on in it.
        const more = b.beat + 1 < b.beats.length;
        const fade = Math.min(1, b.beat ? 1 : b.t / 0.2, more ? 1 : (b.life - b.t) / 0.3);
        paintSpeech(ctx, b.rows, pos.x, pos.y, fade, b.cave, b.tw, more, Math.floor(b.t * 2.5) % 2, b.key, beside);
      }
      if (!speech) drawExtra(ctx, project, drawSpeech);
      if (hud) hud.tooltip.update();
      // Drop an earlier notice when a scene hides its ticker; it must not
      // linger over the game or reappear when the visitor leaves it.
      if (ticker && tickerVisible && !tickerVisible()) ticker = null;
      if (ticker) {
        ticker.t += dt;
        if (ticker.t > ticker.dur) ticker = null;
        else {
          const pos = projectRaw(tickerAt.x, tickerAt.y, tickerAt.z);
          if (pos) {
            if (!ticker.image || ticker.dpr !== dpr) { ticker.image = renderTicker(ticker.text, dpr); ticker.dpr = dpr; }
            const fade = Math.min(1, ticker.t / 0.3, (ticker.dur - ticker.t) / 0.5), img = ticker.image;
            ctx.globalAlpha = fade;
            ctx.drawImage(img.canvas, pos.x - img.w / 2, pos.y - TICKER_PAD - TICKER_ASCENT, img.w, img.h);
            ctx.globalAlpha = 1;
          }
        }
      }
    };
    const trimPool = () => {
      while (particlePool.length > POOL_KEEP) removeChild(root, particlePool.pop().node);
    };
    // A replacement world must not retain dust or sparks from the one it removed.
    const clearParticles = () => {
      while (particles.length) {
        const p = particles.pop();
        p.node.visible = false;
        particlePool.push(p);
      }
      trimPool();
    };
    // A parked scene keeps its sight cache and observer, but none of its transient effects.
    const reset = () => {
      for (const p of particles) removeChild(root, p.node);
      for (const p of particlePool) removeChild(root, p.node);
      particles.length = 0;
      particlePool.length = 0;
      bubbles.length = 0;
      zzz.length = 0;
      for (const number of damageNumbers) { number.life = 0; number.text = ""; }
      damageCursor = damageCount = 0;
      ticker = null;
    };
    const dispose = () => {
      sizeObserver.disconnect();
      if (hud) hud.tooltip.setVisibility(null);
      visibility.dispose();
      reset();
    };
    const stats = () => ({ particles: particles.length, pool: particlePool.length, bubbles: bubbles.length, zzz: zzz.length, damageNumbers: damageCount });
    return {
      camera, smokeFree, liteSmoke: renderer?.kind === "canvas2d",
      spawnParticle, burst, puff, clearParticles, say, sayAt, next, more, said, hush, speech: bubbleOf, zzzAt, damageNumber, showTicker, drawOverlay, warmVisibility, warmBlockers: visibility.warm, update: stepParticles, trimPool, reset, dispose, stats,
      // The overlay's projection without the scene's visibility gate, into one reused point (remote-players.js nameplates).
      projectRaw,
      // The overlay's pixels to a CSS pixel, for a scene that sets a transform of its own on it and must put it back.
      get overlayRatio() { return overlayRatio; },
      get inMotion() {
        return particles.length > 0 || damageCount > 0;
      }
    };
  };
  BL.fx = { create, overlayDpr, overlaySize, overlayBox, fitOverlay, CONFETTI, beatsOf };
})();
