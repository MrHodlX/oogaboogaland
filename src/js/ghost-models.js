// HALLOWEEN: the ghost hunt's geometry, for both renderers. The ghosts and drops are OBL-Audio-lab's own pictures
// (ghost-art-data.js) drawn as sprites: a quad carrying a cut-out picture (`imageSurface.cutout`, its alpha the
// coverage) that the hunt turns to face the camera. As in the lab, the plain ghost has a front, a back and a side (facing
// left, mirrored for right), the general five views of eight directions, the wraith the general's views washed black;
// each is painted once on a canvas with the lab's tint, edged with a crisp outline where the lab put a glow (a general
// blue, a wraith white, anything the ice slowed cold; the hit flash washes it white), and cached by what it shows. Ghosts
// and drops are hard cut-outs (their edge is their alpha at half); only the light round the drops is soft. A sprite stands one unit tall on y 0 (the
// hunt scales it), its outline just past its edges. The drops are the lab's pictures (the bomb drawn as the lab drew it)
// and the light round them the lab's gradients: a glow disc, a ring, a beam and a falling streak, in each drop's colour.
// Also the eye beam and soul stream (a unit beam along +z, scaled to its length), the grave of a player gone down and
// the bomb's shockwave ring. Everything is a scoped cache: built on first use, dropped with the scene.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { hexToRgb } = BL.math;
  const { geometry, pushVert, face, box, lathe, merge, prism, moved, variants, cached, ring, noShadow, track, tube, turn, shaded, along, torus } = BL.models;
  const TIERS = { plain: 0, general: 1, wraith: 2, boss: 3, herald: 4 };
  const MODE = { normal: 0, flash: 1, iced: 2, tagged: 3 };
  // Each tier's wash and the outline standing for the lab's glow (draw.js); `bright` how much it blooms.
  const LOOKS = [
    { art: "plain", tint: null, outline: null, bright: 0.35 },
    { art: "general", tint: "rgba(60,130,255,0.42)", outline: "rgb(70,150,255)", bright: 0.45 },
    { art: "general", tint: "rgba(12,10,20,0.88)", outline: "rgb(255,255,255)", bright: 0.2 }
  ];
  // The boss and herald use the plain ghost's art. The herald keeps its own softer bloom in the arena.
  const lookOf = (tier) => tier === TIERS.boss || tier === TIERS.herald ? TIERS.plain : tier;
  // The views: plain art 0 front, 1 back, 2 side; general art 0 front, 1 back, 2 side, 3 quarter left, 4 quarter right.
  const ART = { plain: ["front", "back", "side"], general: ["generalFront", "generalBack", "generalSide", "generalLeft", "generalRight"] };
  // The lab's eight screen sectors of a general's heading (0 right, then clockwise with y down): which view, mirrored.
  const GENERAL_VIEWS = [[2, true], [4, false], [0, false], [3, false], [2, false], [1, false], [1, false], [1, false]];

  // ---------- pictures ----------
  // The decoded originals belong to this visit too. A late decode only writes to its own visit's set.
  let sources = {}, preparing = null;
  const pictures = track(() => { sources = {}; preparing = null; });
  const prepare = () => {
    pictures.use();
    if (preparing) return preparing;
    const visit = sources;
    preparing = Promise.all(Object.keys(BL.ghostArtData).map((name) => {
      if (visit[name]) return Promise.resolve(true);
      const image = new Image();
      image.src = BL.ghostArtData[name];
      return image.decode().then(() => { visit[name] = image; return true; }, () => false);
    })).then((results) => {
      if (visit === sources && results.includes(false)) preparing = null;
    });
    return preparing;
  };
  const ready = (name) => !!sources[name];
  const canvasOf = (w, h) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(w)); canvas.height = Math.max(1, Math.ceil(h));
    return canvas;
  };
  // A copy of a picture washed in `tint` (the lab's `tinted`), alpha kept.
  const washed = (image, tint) => {
    const canvas = canvasOf(image.naturalWidth || image.width, image.naturalHeight || image.height), g = canvas.getContext("2d");
    g.drawImage(image, 0, 0);
    if (tint) { g.globalCompositeOperation = "source-atop"; g.fillStyle = tint; g.fillRect(0, 0, canvas.width, canvas.height); }
    return canvas;
  };
  // A finished canvas as a sprite: a quad one unit tall for the picture proper (`body` pixels of it), its padding
  // below the feet `foot` pixels, carrying the canvas as a cut-out picture that glows `bright` into the bloom; `soft`
  // fades with its alpha (light), otherwise its edge is hard.
  // `blend` draws it truly see-through after everything opaque: "add" for light, "alpha" for a soft-edged picture.
  const spriteOf = (canvas, body, foot, bright, soft = false, blend = null) => {
    // Both picture passes accept a finished canvas directly, without encoding and decoding a PNG.
    const unit = 1 / body, w = canvas.width * unit, h = canvas.height * unit, x0 = -w / 2, y0 = -foot * unit;
    const geo = { verts: [x0, y0, 0, x0 + w, y0, 0, x0 + w, y0 + h, 0, x0, y0 + h, 0], faces: [{ i: [0, 1, 2, 3], color: [0, 0, 0], emissive: 0 }], lines: [], castShadow: false };
    geo.imageSurface = { fallback: () => canvas, rect: [x0, y0, w, h], cutout: true, soft, blend, bright };
    return geo;
  };
  // A picture washed in `tint`, edged with a crisp `outline` (its silhouette in that colour, stamped round it `px`
  // pixels out), padded so the outline fits, mirrored when asked: as a canvas, and as a sprite.
  const outlinedCanvas = (image, { tint = null, outline = null, px = 3, mirror = false }) => {
    const w = image.naturalWidth, h = image.naturalHeight, pad = outline ? px + 1 : 1;
    const canvas = canvasOf(w + pad * 2, h + pad * 2), g = canvas.getContext("2d");
    if (mirror) { g.translate(canvas.width, 0); g.scale(-1, 1); }
    if (outline) {
      const edge = washed(image, outline);
      for (let k = 0; k < 12; k++) {
        const a = k / 12 * Math.PI * 2;
        g.drawImage(edge, pad + Math.cos(a) * px, pad + Math.sin(a) * px);
      }
    }
    g.drawImage(washed(image, tint), pad, pad);
    return canvas;
  };
  const outlined = (image, opts) => spriteOf(outlinedCanvas(image, opts), image.naturalHeight, opts.outline ? (opts.px || 3) + 1 : 1, opts.bright ?? 0.35);
  // A picture with the lab's soft coloured glow round it (its shadow blur, `blur` px for a picture the lab drew `lab`
  // units tall), blended, so the glow fades smoothly as the lab's did.
  const glowing = (image, { glow, blur, lab = 64, bright = 0.3, mirror = false }) => {
    const w = image.naturalWidth, h = image.naturalHeight, px = blur * h / lab, pad = Math.ceil(px * 1.3 + 2);
    const canvas = canvasOf(w + pad * 2, h + pad * 2), g = canvas.getContext("2d");
    if (mirror) { g.translate(canvas.width, 0); g.scale(-1, 1); }
    g.shadowColor = glow; g.shadowBlur = px;
    g.drawImage(image, pad, pad);
    return spriteOf(canvas, h, pad, bright, true, "alpha");
  };

  // ---------- ghosts ----------
  const ghostCache = new Map(), ghostEntry = track(() => ghostCache.clear());
  /**
   * A ghost's sprite: tier (TIERS), view (0..2 plain, 0..4 general), mirrored, mode (MODE). Null until its picture has
   * decoded (`prepare`); the hunt keeps showing what it had.
   */
  const ghost = (tier, view, mirror, mode) => {
    if (tier === TIERS.herald && mode === MODE.normal) return BL.ghostEntry.heraldPicture(view, mirror);
    ghostEntry.use();
    tier = lookOf(tier);
    const key = tier * 1000 + view * 100 + (mirror ? 10 : 0) + mode;
    let geo = ghostCache.get(key);
    if (geo) return geo;
    const look = LOOKS[tier], name = ART[look.art][view];
    if (!ready(name)) return null;
    let tint = look.tint, outline = look.outline;
    if (mode === MODE.flash) tint = "rgba(255,255,255,0.9)";
    else if (mode === MODE.tagged) { tint = "rgba(150,200,255,0.5)"; outline = null; }
    else if (mode === MODE.iced) outline = "rgb(120,215,255)";
    geo = outlined(sources[name], { tint, outline, mirror, bright: mode === MODE.flash ? 0.8 : look.bright });
    ghostCache.set(key, geo);
    return geo;
  };
  // A tier's front view as a picture for the page (the hunt's new-enemy cards), washed and edged as its sprite is; null
  // until its picture has decoded.
  const portraitCache = new Map(), portraitEntry = track(() => portraitCache.clear());
  const portrait = (tier) => {
    portraitEntry.use();
    tier = lookOf(tier);
    let canvas = portraitCache.get(tier);
    if (canvas) return canvas;
    const look = LOOKS[tier], name = ART[look.art][0];
    if (!ready(name)) return null;
    canvas = outlinedCanvas(sources[name], look);
    portraitCache.set(tier, canvas);
    return canvas;
  };
  /**
   * Which view a ghost shows, the lab's way: from its velocity on screen, `sx` to the right and `sy` toward the camera.
   * A plain ghost shows its front coming, its back going and its side across (`out[0]` view, `out[1]` mirrored); a
   * general or wraith one of eight sectors, held 10 degrees past its edge (`prev`) so it does not flicker.
   */
  const viewOf = (general, sx, sy, prev, out) => {
    if (general) {
      const a = Math.atan2(sy, sx) * 180 / Math.PI;
      let sector = ((Math.round(a / 45) % 8) + 8) % 8;
      if (prev >= 0 && Math.abs(((a - prev * 45 + 540) % 360) - 180) < 32.5) sector = prev;
      out[0] = GENERAL_VIEWS[sector][0]; out[1] = GENERAL_VIEWS[sector][1]; out[2] = sector;
      return out;
    }
    if (Math.abs(sy) > Math.abs(sx) * 1.2) { out[0] = sy > 0 ? 0 : 1; out[1] = false; }
    else { out[0] = 2; out[1] = sx > 0; }
    out[2] = -1;
    return out;
  };

  // ---------- drops ----------
  // In BL.ghostSim.DROP's order: bomb, shield, ice, health, double. `mist` the colours of the light round each (the
  // lab's MIST: light, mid, dark); `h` its height; `hover` the drops that float.
  const DROPS = [
    { art: null, h: 0.62, mist: [[255, 235, 190], [255, 175, 70], [220, 120, 30]], hover: true },
    { art: "shield", h: 1.0, mist: [[255, 225, 225], [255, 110, 110], [225, 50, 50]], hover: false, glow: "rgba(255,110,110,0.65)", blur: 14 },
    { art: "ice", h: 0.86, mist: [[215, 245, 255], [130, 200, 255], [90, 170, 255]], hover: false, glow: "rgba(140,215,255,0.7)", blur: 14 },
    { art: "health", h: 0.72, mist: [[255, 220, 170], [255, 130, 20], [235, 90, 0]], hover: true, glow: "rgba(255,140,30,0.8)", blur: 16 },
    { art: "double", h: 0.78, mist: [[200, 255, 200], [60, 230, 90], [20, 170, 50]], hover: false, glow: "rgba(60,230,90,0.8)", blur: 16 },
    // Tess herself is the drop (the hub's guide, lent to the hunt); only her light is drawn here.
    { art: null, tess: true, h: 0.9, mist: [[255, 244, 214], [255, 190, 80], [230, 140, 40]], hover: true },
    // The lightning: a white bolt spinning over the banana pile in a blue beam (`lightningBolt`), no picture.
    { art: null, lightning: true, h: 1.8, mist: [[225, 240, 255], [110, 180, 255], [60, 130, 255]], hover: true },
    // The lab's monkey sidearm, standing armed, in its purple light.
    { art: "monkeyFront", h: 0.85, mist: [[235, 215, 255], [170, 90, 255], [110, 40, 200]], hover: false, glow: "rgba(190,110,255,0.85)", blur: 16 }
  ];
  // The lab's black cannonball with its lit fuse, drawn once.
  const bombCanvas = () => {
    const r = 48, canvas = canvasOf(r * 2.6, r * 3.6), g = canvas.getContext("2d"), cx = r * 1.15, cy = canvas.height - r * 1.05;
    const ball = g.createRadialGradient(cx - r * 0.35, cy - r * 0.3, r * 0.1, cx, cy, r * 1.05);
    ball.addColorStop(0, "#5a5a60"); ball.addColorStop(0.5, "#1c1c20"); ball.addColorStop(1, "#050506");
    g.fillStyle = ball;
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 2; g.stroke();
    g.strokeStyle = "#8a6236"; g.lineWidth = r * 0.16; g.lineCap = "round";
    g.beginPath(); g.moveTo(cx + r * 0.15, cy - r * 0.9); g.quadraticCurveTo(cx + r * 0.55, cy - r * 1.5, cx + r * 0.85, cy - r * 1.25); g.stroke();
    g.fillStyle = "rgba(255,220,90,0.95)";
    g.beginPath(); g.arc(cx + r * 0.85, cy - r * 1.25, r * 0.24, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath(); g.arc(cx + r * 0.85, cy - r * 1.25, r * 0.09, 0, Math.PI * 2); g.fill();
    return canvas;
  };
  const dropCache = [], dropEntry = track(() => { dropCache.length = 0; });
  /** A drop's sprite, one unit tall (the hunt scales it by `DROPS[kind].h`); null until its picture has decoded. */
  const drop = (kind) => {
    dropEntry.use();
    if (dropCache[kind]) return dropCache[kind];
    const d = DROPS[kind];
    if (d.tess || d.lightning) return null;
    if (!d.art) {
      const canvas = bombCanvas();
      return dropCache[kind] = spriteOf(canvas, canvas.height, 0, 0.1, true, "alpha");
    }
    if (!ready(d.art)) return null;
    return dropCache[kind] = glowing(sources[d.art], { glow: d.glow, blur: d.blur });
  };

  // The elixir hung on each totem: EntropyLab's logo in a soft orange glow, as a drop is drawn. Null until decoded.
  let elixirGeo = null;
  const elixirEntry = track(() => { elixirGeo = null; });
  const elixir = () => {
    elixirEntry.use();
    if (elixirGeo || !ready("elixir")) return elixirGeo;
    return elixirGeo = glowing(sources.elixir, { glow: "rgba(255,140,30,0.85)", blur: 16 });
  };
  /** A decoded picture by name, for the overlay to draw (the elixir by the health bar); null until it has decoded. */
  const picture = (name) => sources[name] || null;

  // ---------- light: the lab's gradients as sprites, one per colour ----------
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const lightCache = new Map(), lightEntry = track(() => lightCache.clear());
  const light = (key, paint, size, centred, bright = 0.9, blend = bright > 0 ? "add" : "alpha") => {
    lightEntry.use();
    let geo = lightCache.get(key);
    if (geo) return geo;
    const [w, h] = size, canvas = canvasOf(w, h);
    paint(canvas.getContext("2d"), w, h);
    geo = spriteOf(canvas, h, centred ? h / 2 : 0, bright, true, blend);
    lightCache.set(key, geo);
    return geo;
  };
  /** A soft disc of light, one unit across, centred: the halo, the aura, the flash at a power-up's feet, mist. */
  const glowDisc = (c) => light(`disc${c}`, (g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grad.addColorStop(0, rgba(c, 0.9)); grad.addColorStop(0.45, rgba(c, 0.45)); grad.addColorStop(1, rgba(c, 0));
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  }, [128, 128], true);
  /** A ring one unit across, centred: the pulse round a landed drop and a power-up's shockwave. */
  const ringOf = (c) => light(`ring${c}`, (g, w) => {
    g.strokeStyle = rgba(c, 1); g.lineWidth = w * 0.045;
    g.beginPath(); g.arc(w / 2, w / 2, w * 0.45, 0, Math.PI * 2); g.stroke();
  }, [192, 192], true);
  /** A beam one unit tall standing on its foot, brightest at the middle; `fade` dims it toward the top. */
  const beamOf = (core, mid, edge, fade) => light(`beam${core}${mid}${edge}${fade}`, (g, w, h) => {
    const across = g.createLinearGradient(0, 0, w, 0);
    across.addColorStop(0, rgba(edge, 0)); across.addColorStop(0.35, rgba(mid, 0.55)); across.addColorStop(0.5, rgba(core, 0.95));
    across.addColorStop(0.65, rgba(mid, 0.55)); across.addColorStop(1, rgba(edge, 0));
    g.fillStyle = across; g.fillRect(0, 0, w, h);
    if (!fade) return;
    const up = g.createLinearGradient(0, h, 0, 0);
    up.addColorStop(0, "rgba(0,0,0,1)"); up.addColorStop(1, "rgba(0,0,0,0)");
    g.globalCompositeOperation = "destination-in"; g.fillStyle = up; g.fillRect(0, 0, w, h);
  }, [64, 256], false);
  // The blight the hunt spreads over the meadow, one unit across, centred, painted once from a fixed seed so every page
  // shows the same: `dark` the corrupted ground itself, near black and purple, lobed at its rim, mottled and cracked, a
  // solid picture (drawn with everything opaque, so no blended light on the ground can be painted over by it), cut
  // hard where its alpha falls below a half; `veins` the sickly green light running through it from the middle, with
  // motes, added in light over the dark.
  const blight = cached(() => {
    let seed = 0x9e3779b9;
    const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    const S = 1024, R = S / 2;
    const dark = light("blight", (g) => {
      const body = g.createRadialGradient(R, R, 0, R, R, R * 0.86);
      body.addColorStop(0, "rgba(14,5,20,1)"); body.addColorStop(0.88, "rgba(14,5,20,1)"); body.addColorStop(1, "rgba(14,5,20,0)");
      g.fillStyle = body; g.fillRect(0, 0, S, S);
      // Lobes creeping out past the body's edge.
      for (let i = 0; i < 90; i++) {
        const a = rand() * Math.PI * 2, br = R * (0.08 + 0.12 * rand()), rr = Math.min(R * 0.98 - br, R * (0.6 + 0.3 * rand()));
        const x = R + Math.cos(a) * rr, y = R + Math.sin(a) * rr, lobe = g.createRadialGradient(x, y, 0, x, y, br);
        lobe.addColorStop(0, "rgba(14,5,20,1)"); lobe.addColorStop(0.6, "rgba(14,5,20,0.65)"); lobe.addColorStop(1, "rgba(14,5,20,0)");
        g.fillStyle = lobe; g.beginPath(); g.arc(x, y, br, 0, Math.PI * 2); g.fill();
      }
      // Mottling: purple bruises and black rot.
      for (let i = 0; i < 520; i++) {
        const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * R * 0.8, x = R + Math.cos(a) * rr, y = R + Math.sin(a) * rr, br = 6 + rand() * 28;
        const spot = g.createRadialGradient(x, y, 0, x, y, br), c = rand() < 0.55 ? "70,22,95" : "0,0,0", al = c === "0,0,0" ? 0.3 : 0.22;
        spot.addColorStop(0, `rgba(${c},${al})`); spot.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = spot; g.beginPath(); g.arc(x, y, br, 0, Math.PI * 2); g.fill();
      }
      // Cracks.
      g.lineCap = "round"; g.strokeStyle = "rgba(0,0,0,0.6)";
      for (let i = 0; i < 60; i++) {
        const a0 = rand() * Math.PI * 2, r0 = Math.sqrt(rand()) * R * 0.75;
        let x = R + Math.cos(a0) * r0, y = R + Math.sin(a0) * r0, h = rand() * Math.PI * 2;
        g.lineWidth = 1.2 + rand() * 2.2; g.beginPath(); g.moveTo(x, y);
        for (let k = 0, n = 6 + rand() * 14; k < n; k++) { h += (rand() - 0.5) * 1.1; x += Math.cos(h) * (6 + rand() * 10); y += Math.sin(h) * (6 + rand() * 10); g.lineTo(x, y); }
        g.stroke();
      }
    }, [S, S], true, 0, null);
    dark.imageSurface.soft = false;
    const veins = light("blightVeins", (g) => {
      g.lineCap = "round"; g.shadowColor = "rgba(60,255,40,0.95)"; g.shadowBlur = 10;
      // A vein from (x, y) heading `h`, `w` wide, forking now and then, fading toward the rim.
      const vein = (x, y, h, w, depth) => {
        while (w > 0.5) {
          const r = Math.hypot(x - R, y - R);
          if (r > R * 0.84) return;
          const step = 9 + rand() * 9, nx = x + Math.cos(h) * step, ny = y + Math.sin(h) * step;
          g.strokeStyle = `rgba(110,255,60,${(0.95 * (1 - r / (R * 0.86))).toFixed(3)})`;
          g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
          x = nx; y = ny; h += (rand() - 0.5) * 0.5; w *= 0.985;
          if (depth < 3 && rand() < 0.07) vein(x, y, h + (rand() < 0.5 ? -1 : 1) * (0.4 + rand() * 0.5), w * 0.7, depth + 1);
        }
      };
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + rand() * 0.3; vein(R + Math.cos(a) * 30, R + Math.sin(a) * 30, a, 3.6, 0); }
      // Motes of the same light.
      for (let i = 0; i < 90; i++) {
        const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * R * 0.8;
        g.fillStyle = `rgba(180,255,140,${(0.5 + 0.4 * rand()).toFixed(3)})`;
        g.beginPath(); g.arc(R + Math.cos(a) * rr, R + Math.sin(a) * rr, 1.5 + rand() * 2.5, 0, Math.PI * 2); g.fill();
      }
    }, [S, S], true, 0.45, "add");
    return { dark, veins };
  });
  /** The scorched ground where a drop struck: dark, one unit across, centred. */
  const scorch = cached(() => light("scorch", (g, w, h) => {
    const grad = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grad.addColorStop(0, "rgba(12,8,6,0.9)"); grad.addColorStop(0.55, "rgba(24,16,12,0.7)"); grad.addColorStop(1, "rgba(24,16,12,0)");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  }, [128, 128], true, 0));

  // The shield round a player, as the lab drew it: a pale red bubble with a bright rim, one unit tall, centred.
  const bubble = cached(() => light("bubble", (g, w, h) => {
    const cx = w / 2, cy = h / 2, rx = w / 2 - 3, ry = h / 2 - 3;
    const grad = g.createRadialGradient(cx - rx * 0.3, cy - ry * 0.35, rx * 0.1, cx, cy, rx);
    grad.addColorStop(0, "rgba(255,235,235,0.3)"); grad.addColorStop(0.8, "rgba(255,110,110,0.24)"); grad.addColorStop(1, "rgba(255,70,70,0.85)");
    g.fillStyle = grad;
    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(255,170,170,0.95)"; g.lineWidth = 3; g.stroke();
  }, [194, 200], true, 0.35, "alpha"));
  // A forked lightning bolt one unit tall, standing on its foot, a white core in a blue glow; `variant` (0..3) seeds its
  // shape. Light: drawn added onto the sky.
  const bolt = (variant) => light(`bolt${variant}`, (g, w, h) => {
    let seed = 1 + variant * 7919;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const branch = (x, y, length, spread, width) => {
      const pts = [x, y];
      let px = x, py = y;
      const steps = Math.max(4, Math.round(length / 22));
      for (let i = 0; i < steps; i++) { px += (rand() - 0.5) * spread; py += length / steps; pts.push(px, py); }
      for (const [colour, lw] of [["rgba(120,170,255,0.35)", width * 5], ["rgba(170,205,255,0.7)", width * 2.2], ["rgba(255,255,255,1)", width]]) {
        g.strokeStyle = colour; g.lineWidth = lw; g.lineJoin = "round"; g.lineCap = "round";
        g.beginPath(); g.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
        g.stroke();
      }
      return pts;
    };
    const trunk = branch(w / 2, 0, h, w * 0.32, 3.2);
    for (let k = 0; k < 3; k++) {
      const at = 2 + 2 * Math.floor(rand() * (trunk.length / 2 - 3));
      branch(trunk[at], trunk[at + 1], h * (0.15 + rand() * 0.2), w * 0.4, 1.6);
    }
  }, [96, 512], false, 1.2);

  // ---------- the rest ----------
  // An orb that circles a general (blue, lit), or a wraith or the herald (black, a pale rim).
  const orbs = [
    cached(() => noShadow(lathe({ profile: [[0.01, -0.08], [0.06, -0.06], [0.08, 0], [0.06, 0.06], [0.01, 0.08]], segments: 8, color: "#4f9dff", emissive: 1 }))),
    cached(() => noShadow(merge(
      lathe({ profile: [[0.01, -0.08], [0.06, -0.06], [0.08, 0], [0.06, 0.06], [0.01, 0.08]], segments: 8, color: "#08070c", emissive: 0 }),
      lathe({ profile: [[0.085, -0.012], [0.095, 0], [0.085, 0.012]], segments: 10, color: "#eef2ff", emissive: 0.8 }))))
  ];
  const orb = (dark) => orbs[dark ? 1 : 0]();
  // A unit beam: one metre along +z from the origin, its core inside a wider glow.
  const beam = cached(() => noShadow(merge(
    box({ w: 0.05, h: 0.05, d: 1, color: "#ffffff", emissive: 1, offset: { z: 0.5 } }),
    box({ w: 0.14, h: 0.14, d: 1, color: "#5aa8ff", emissive: 1, offset: { z: 0.5 } }))));
  // Tess's zap: her working beam's white-hot core in amber.
  const zap = cached(() => noShadow(merge(
    box({ w: 0.05, h: 0.05, d: 1, color: "#fffbe8", emissive: 1, offset: { z: 0.5 } }),
    box({ w: 0.15, h: 0.15, d: 1, color: "#ffb347", emissive: 1, offset: { z: 0.5 } }))));
  const soul = cached(() => noShadow(merge(
    box({ w: 0.08, h: 0.08, d: 1, color: "#c9a8ff", emissive: 0.9, offset: { z: 0.5 } }),
    box({ w: 0.2, h: 0.2, d: 1, color: "#1a0b26", emissive: 0.15, offset: { z: 0.5 } }))));
  // What the hunters' rifles fire through the night in place of bananas: a lumpy off-white rock about a hand across.
  const rock = cached(() => noShadow(merge(
    lathe({ profile: [[0.02, -0.11], [0.12, -0.07], [0.145, 0.0], [0.1, 0.085], [0.03, 0.12]], segments: 5, color: "#fffaf0", emissive: 0.6 }),
    box({ w: 0.12, h: 0.1, d: 0.1, color: "#f2ecdf", emissive: 0.55, offset: { x: 0.09, y: 0.04, z: 0.03 } }),
    box({ w: 0.09, h: 0.08, d: 0.11, color: "#ffffff", emissive: 0.65, offset: { x: -0.07, y: -0.05, z: -0.05 } }))));
  // What the monkeys fire: a burst of orange laser, a white-hot core in an orange glow, one unit long along z, centred.
  const laserBurst = cached(() => noShadow(merge(
    box({ w: 0.035, h: 0.035, d: 1, color: "#fff4d6", emissive: 1 }),
    box({ w: 0.1, h: 0.1, d: 0.92, color: "#ff7a14", emissive: 1 }))));
  // The hunters' upgraded rifle rounds (ghost-sim.js `WEAPON`): a bolt of laser a white-hot core in its colour's glow,
  // `LASER_BOLT` long along z and centred, `straight` so the crew flies it along its line, never tumbling as a rock.
  const LASER_BOLT = 1.6;
  const laserBolt = variants((i) => {
    const geo = noShadow(merge(
      box({ w: 0.04, h: 0.04, d: LASER_BOLT, color: ["#fffbe0", "#f0ffe8", "#fff0ee"][i], emissive: 1 }),
      box({ w: 0.11, h: 0.11, d: LASER_BOLT * 0.94, color: ["#ffd21a", "#3dff5a", "#ff2a1a"][i], emissive: 1 })));
    geo.straight = true;
    return geo;
  });
  // The lightning drop: a white-hot zigzag bolt, one unit tall and centred, its two halves convex prisms.
  const lightningBolt = cached(() => noShadow(merge(
    prism([[-0.14, 0.06], [0.08, 0.06], [0.3, 0.5], [0.06, 0.5]], 0.12, "#ffffff", 1),
    prism([[-0.24, 0.12], [-0.12, -0.5], [0.22, 0.12]], 0.12, "#ffffff", 1))));
  // The lab's monkey sidearm at a player's side: from the front, the side (its picture faces left; mirrored for right)
  // or behind, a plain hard-edged picture; one unit tall, null until its picture has decoded.
  const MONKEY_VIEWS = ["monkeyFront", "monkeySide", "monkeyBack"];
  const monkeyCache = new Map(), monkeyEntry = track(() => monkeyCache.clear());
  const monkey = (view, mirror) => {
    monkeyEntry.use();
    const key = view * 2 + (mirror ? 1 : 0);
    let geo = monkeyCache.get(key);
    if (geo) return geo;
    if (!ready(MONKEY_VIEWS[view])) return null;
    geo = outlined(sources[MONKEY_VIEWS[view]], { mirror });
    monkeyCache.set(key, geo);
    return geo;
  };
  // A grave for a player gone down: a rounded grey headstone with a cross cut in its face, on a mound of fresh earth;
  // the hunt sets the player's own head on its top. It stands on y 0, its face toward +z, `GRAVE_TOP` tall.
  // A skeleton, the hunt's crawler: only its upper body, dragging a broken spine behind it, bones turned round and
  // shaded smooth, a little lit so the hunt's night shows them, green fire deep in the skull's sockets. Each part hangs
  // from its own pivot for the hunt's rig, facing +z: the chest's spine runs along +z on y 0 (its ribs below it) from the
  // tail's root to the neck; the tail trails back along -z; the skull sits on the neck with its jaw hinged under it; an
  // upper arm reaches down -y 0.3 m from its shoulder ball to the elbow, and the forearm 0.27 m on to the wrist, its
  // fingers curling forward to their claws about 0.37 m down.
  const BONE = "#f8f6f0", JOINT = "#e4e0d6", TOOTH = "#ffffff", SOCKET = "#120c08", EYE = "#3dff6a", GLOW = 0.22;
  // A long bone, knobbed at both ends, `L` along +y from its foot; a ball; a vertebra's disc lying across +y.
  const longBone = (L, r, color = BONE) => turn([[0, 0], [r * 1.7, L * 0.03], [r * 1.9, L * 0.1], [r, L * 0.22], [r * 0.85, L * 0.5], [r, L * 0.78], [r * 1.9, L * 0.9], [r * 1.7, L * 0.97], [0, L]], 10, color, GLOW);
  const ball = (r, color = JOINT, emissive = GLOW) => turn(Array.from({ length: 9 }, (_, k) => [r * Math.sin(Math.PI * k / 8), -r * Math.cos(Math.PI * k / 8)]), 10, color, emissive);
  const disc = (r, h, color = BONE) => turn([[0, -h], [r * 0.85, -h], [r, -h * 0.4], [r, h * 0.4], [r * 0.85, h], [0, h]], 10, color, GLOW);
  // A bone from (ax, ay, az) to (bx, by, bz).
  const span = (ax, ay, az, bx, by, bz, r, color) => along(longBone(Math.hypot(bx - ax, by - ay, bz - az), r, color), ax, ay, az, bx - ax, by - ay, bz - az);
  const rib = (side, z, w, h) => tube({ path: (t) => { const a = t * Math.PI * 0.94; return { x: side * w * Math.sin(a), y: -h * (1 - Math.cos(a)) / 2, z: z + 0.035 * Math.sin(a) }; },
    radius: (t) => 0.012 * (1 - 0.35 * t), rings: 12, segments: 6, colorFn: () => BONE, emissive: GLOW });
  const skeletonParts = cached(() => {
    const chest = [], flat = [];
    for (let i = 0; i < 10; i++) {
      const z = -0.1 + i * 0.062;
      chest.push(along(disc(0.03, 0.016), 0, 0, z, 0, 0, 1), span(0, 0.01, z - 0.01, 0, 0.055, z - 0.04, 0.008, JOINT));
    }
    for (let i = 0; i < 6; i++) {
      const k = Math.sin(Math.PI * (i + 0.8) / 6.6), z = 0.06 + i * 0.065, w = 0.1 + 0.07 * k, h = 0.19 + 0.07 * k;
      chest.push(rib(1, z, w, h), rib(-1, z, w, h));
    }
    chest.push(span(0, -0.25, 0.2, 0, -0.22, 0.45, 0.014),
      span(0.02, -0.21, 0.45, 0.17, -0.04, 0.38, 0.01), span(-0.02, -0.21, 0.45, -0.17, -0.04, 0.38, 0.01),
      along(disc(0.075, 0.006, JOINT), 0.11, 0.02, 0.3, 0.6, 1, 0), along(disc(0.075, 0.006, JOINT), -0.11, 0.02, 0.3, -0.6, 1, 0));
    const tail = [];
    for (let i = 0; i < 8; i++) {
      const k = 1 - i * 0.07, z = -0.04 - i * 0.058;
      tail.push(along(disc(0.028 * k, 0.015 * k), 0, -0.004 * i, z, 0, 0, 1), span(0, 0.01 - 0.004 * i, z, 0, 0.045 * k - 0.004 * i, z - 0.03, 0.007 * k, JOINT));
    }
    // What is left of the pelvis: a broken wing of hip bone and the sacrum, dragged along.
    tail.push(along(disc(0.09, 0.008, JOINT), 0.05, -0.04, -0.52, 0.8, 0.4, -0.3), span(0, -0.03, -0.48, 0, -0.06, -0.6, 0.02));
    // The skull: a rounded cranium, the face below it reaching forward, cheekbones, sockets with embers in them, the nose.
    const skull = [moved(turn([[0, 0], [0.07, 0.01], [0.1, 0.04], [0.115, 0.09], [0.105, 0.14], [0.075, 0.18], [0, 0.2]], 14, BONE, GLOW), 0, 0, -0.01),
      along(turn([[0, 0], [0.06, 0.01], [0.072, 0.05], [0.058, 0.09], [0, 0.105]], 12, BONE, GLOW), 0, 0.06, 0.03, 0, -0.35, 1),
      span(0.08, 0.08, 0.05, 0.055, 0.06, 0.11, 0.009, JOINT), span(-0.08, 0.08, 0.05, -0.055, 0.06, 0.11, 0.009, JOINT),
      along(disc(0.033, 0.008, SOCKET), 0.045, 0.11, 0.093, 0.35, 0, 1), along(disc(0.033, 0.008, SOCKET), -0.045, 0.11, 0.093, -0.35, 0, 1),
      moved(ball(0.019, EYE, 1), 0.045, 0.11, 0.098), moved(ball(0.019, EYE, 1), -0.045, 0.11, 0.098),
      along(disc(0.016, 0.006, SOCKET), 0, 0.075, 0.126, 0, -0.2, 1)];
    for (let i = 0; i < 6; i++) { const a = (i - 2.5) / 2.5 * 0.8; flat.push(box({ w: 0.013, h: 0.022, d: 0.012, color: TOOTH, emissive: GLOW, offset: { x: Math.sin(a) * 0.05, y: 0.025, z: 0.065 + Math.cos(a) * 0.06 } })); }
    // The jaw, hinged at its back corners: a U of bone with its teeth along the front, and the two posts up to the hinge.
    const jaw = [tube({ path: (t) => { const a = Math.PI * t; return { x: 0.065 * Math.cos(a), y: -0.02 - 0.015 * Math.sin(a), z: 0.02 + 0.085 * Math.sin(a) }; },
      radius: () => 0.013, rings: 14, segments: 6, colorFn: () => BONE, emissive: GLOW }),
      span(0.065, -0.02, 0.02, 0.07, 0.02, -0.005, 0.01, JOINT), span(-0.065, -0.02, 0.02, -0.07, 0.02, -0.005, 0.01, JOINT)];
    const jawFlat = [];
    for (let i = 0; i < 6; i++) { const a = (i - 2.5) / 2.5 * 0.8; jawFlat.push(box({ w: 0.012, h: 0.02, d: 0.011, color: TOOTH, emissive: GLOW, offset: { x: Math.sin(a) * 0.05, y: -0.002, z: 0.035 + Math.cos(a) * 0.06 } })); }
    const upper = [ball(0.032), along(longBone(0.3, 0.017), 0, 0, 0, 0, -1, 0)];
    const fore = [ball(0.026), span(0.012, 0, 0, 0.01, -0.27, 0.005, 0.011), span(-0.012, 0, 0, -0.008, -0.27, 0, 0.009), moved(ball(0.028, JOINT), 0, -0.285, 0.005)];
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.02;
      fore.push(span(x * 0.8, -0.29, 0.01, x * 1.2, -0.325, 0.05, 0.006), span(x * 1.2, -0.325, 0.05, x * 1.35, -0.355, 0.095, 0.005),
        along(turn([[0, 0], [0.006, 0.004], [0, 0.03]], 6, JOINT, GLOW), x * 1.35, -0.355, 0.095, 0, -0.5, 1));
    }
    return { chest: shaded(chest), tail: shaded(tail), skull: shaded(skull, flat), jaw: shaded(jaw, jawFlat), upper: shaded(upper), fore: shaded(fore) };
  });
  // The giant spider, striped green and purple, in its own frame (+z forward, the ground at y = 0, its hips
  // `SPIDER_HIP` up; the hunt draws it at twice this size): `body` its cephalothorax with the groove down its back, the
  // narrow waist, the great abdomen in purple bands with chevrons, bristles and spinnerets, eight red eyes with glints, the chelicerae with their curved
  // fangs and the pedipalps beside them. Each leg is three parts built along +x, jointed as `SPIDER_LEG` gives:
  // `femur` from the hip, `tibia` from the knee, and `tarsus` from the ankle (bent `SPIDER_LEG.bend` down from the
  // tibia) to the claws at its foot, each ringed in purple along it and at its joint, and bristled. `venom` is a
  // glowing green glob.
  const SPIDER_HIP = 0.62, SPIDER_LEG = { femur: 0.62, tibia: 0.55, tarsus: 0.45, bend: 0.35 };
  const CHITIN = "#4fb83a", BAND = "#8a3fd0", HAIR = "#9bdc6a", FANG = "#1c2a14", MARK = "#4e1f80", RED = "#ff2a1a", GLINT = "#ffe6dc", VENOM = "#c8ff2e";
  const spiderParts = cached(() => {
    const oval = (r, len, color, emissive) => turn(Array.from({ length: 13 }, (_, k) => [r * Math.sin(Math.PI * k / 12), len * (1 - Math.cos(Math.PI * k / 12)) / 2]), 14, color, emissive);
    const cone = (r, len, color, emissive = 0.15) => turn([[r, 0], [r * 0.4, len * 0.6], [0, len]], 5, color, emissive);
    // A tapering leg segment `len` long along +x, ringed in purple at a third and two thirds of it and banded at its far
    // joint, with bristles along its top and sides.
    const segment = (len, r0, r1, bristles) => {
      const out = [along(turn([[r0, 0], [r0 * 1.08, len * 0.12], [(r0 + r1) / 2, len * 0.55], [r1, len * 0.94], [r1 * 0.8, len]], 8, CHITIN, 0.16), 0, 0, 0, 1, 0, 0),
        moved(ball(r1 * 1.25, BAND, 0.16), len, 0, 0)];
      for (const f of [0.33, 0.66]) out.push(along(disc((r0 + (r1 - r0) * f) * 1.12, len * 0.05, BAND), len * f, 0, 0, 1, 0, 0));
      for (let i = 0; i < bristles; i++) {
        const x = len * (0.2 + 0.6 * i / Math.max(1, bristles - 1)), r = r0 + (r1 - r0) * x / len, a = (i % 3 - 1) * 1.1;
        out.push(along(cone(r * 0.22, r * 2.4, HAIR), x, Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9, 0.5, Math.cos(a), Math.sin(a)));
      }
      return out;
    };
    const L = SPIDER_LEG;
    const femur = [ball(0.075, BAND, 0.16), ...segment(L.femur, 0.05, 0.042, 5)];
    const tibia = segment(L.tibia, 0.04, 0.032, 4);
    const tarsus = [...segment(L.tarsus * 0.82, 0.03, 0.022, 3), along(cone(0.022, L.tarsus * 0.18, FANG, 0.05), L.tarsus * 0.82, 0, 0, 1, -0.4, 0),
      along(cone(0.012, 0.05, FANG, 0.05), L.tarsus * 0.96, 0, 0.015, 0.4, -1, 0.5), along(cone(0.012, 0.05, FANG, 0.05), L.tarsus * 0.96, 0, -0.015, 0.4, -1, -0.5)];
    // The abdomen hangs back and up from the waist along `ax`, its top facing `up`; `at(t, a, r)` a point on its skin
    // `t` along it, `a` round from the top, lifted `r` off it.
    const A0 = [0, SPIDER_HIP + 0.24, -0.1], AL = 0.95, AR = 0.5, ax = [0, 0.33, -0.944], up = [0, 0.944, 0.33];
    const at = (t, a, lift = 0) => {
      const rad = AR * Math.sin(Math.PI * t / AL) + lift;
      return [Math.sin(a) * rad, A0[1] + ax[1] * t + up[1] * Math.cos(a) * rad, A0[2] + ax[2] * t + up[2] * Math.cos(a) * rad];
    };
    const body = [
      along(oval(0.3, 0.64, CHITIN, 0.18), 0, SPIDER_HIP + 0.06, -0.04, 0, 0, 1),
      moved(turn([[0.025, -0.01], [0.04, 0], [0.025, 0.01]], 8, MARK, 0.1), 0, SPIDER_HIP + 0.355, 0.2),
      span(0, SPIDER_HIP + 0.34, 0.02, 0, SPIDER_HIP + 0.31, 0.38, 0.012, MARK),
      along(turn([[0.11, 0], [0.09, 0.08], [0.12, 0.16]], 10, BAND, 0.16), 0, SPIDER_HIP + 0.12, -0.02, 0, 0.3, -1),
      along(oval(AR, AL, CHITIN, 0.18), A0[0], A0[1], A0[2], ax[0], ax[1], ax[2])];
    // Purple bands round the abdomen and chevrons down its back.
    for (const [t, w] of [[0.2, 0.03], [0.34, 0.035], [0.48, 0.035], [0.62, 0.035], [0.76, 0.03]]) {
      const c = at(t, 0, -AR * Math.sin(Math.PI * t / AL));
      body.push(along(disc(AR * Math.sin(Math.PI * t / AL) + 0.012, w, BAND), c[0], c[1], c[2], ax[0], ax[1], ax[2]));
    }
    for (let i = 0; i < 4; i++) {
      const t = 0.22 + i * 0.15, tip = at(t, 0, 0.01);
      for (const side of [1, -1]) {
        const wing = at(t - 0.07, side * 0.75, 0.01);
        body.push(span(tip[0], tip[1], tip[2], wing[0], wing[1], wing[2], 0.014, MARK));
      }
    }
    // Bristles over the abdomen, the spinnerets at its end.
    for (let i = 0; i < 18; i++) {
      const t = 0.15 + 0.7 * ((i * 7) % 18) / 18, a = (i * 2.4) % (Math.PI * 1.6) - Math.PI * 0.8, base = at(t, a, -0.005), tipAt = at(t, a, 0.06);
      body.push(along(cone(0.009, 0.07, HAIR), base[0], base[1], base[2], tipAt[0] - base[0], tipAt[1] - base[1] - 0.01, tipAt[2] - base[2] - 0.02));
    }
    const end = at(AL * 0.985, Math.PI, 0);
    for (const side of [1, -1]) body.push(along(cone(0.035, 0.09, BAND), end[0] + side * 0.035, end[1], end[2], ax[0] + side * 0.2, ax[1] - 0.4, ax[2]));
    // The eyes: four large across the front of the head and four smaller behind, each with a glint.
    for (let i = 0; i < 8; i++) {
      const row = i < 4 ? 0 : 1, k = (i % 4 - 1.5) / 1.5, r = row ? 0.03 : 0.042;
      const x = k * (row ? 0.15 : 0.1), y = SPIDER_HIP + (row ? 0.29 : 0.22), z = (row ? 0.4 : 0.48) - Math.abs(k) * 0.03;
      body.push(moved(ball(r, RED, 1), x, y, z), moved(ball(r * 0.3, GLINT, 1), x + r * 0.35, y + r * 0.45, z + r * 0.55));
    }
    // The chelicerae under the face, each with its fang curving in and down, and the pedipalps either side.
    for (const side of [1, -1]) {
      body.push(moved(ball(0.075, CHITIN, 0.16), side * 0.07, SPIDER_HIP - 0.04, 0.55),
        span(side * 0.075, SPIDER_HIP - 0.08, 0.6, side * 0.06, SPIDER_HIP - 0.2, 0.66, 0.024, FANG),
        span(side * 0.06, SPIDER_HIP - 0.2, 0.66, side * 0.02, SPIDER_HIP - 0.27, 0.64, 0.016, FANG),
        span(side * 0.14, SPIDER_HIP - 0.02, 0.5, side * 0.22, SPIDER_HIP - 0.16, 0.72, 0.026, CHITIN),
        span(side * 0.22, SPIDER_HIP - 0.16, 0.72, side * 0.19, SPIDER_HIP - 0.34, 0.84, 0.022, BAND));
    }
    return { body: shaded(body), femur: shaded(femur), tibia: shaded(tibia), tarsus: shaded(tarsus), venom: noShadow(ball(0.14, VENOM, 1)) };
  });
  // A spiderling, a giant spider's brood: the whole of it in one mesh, in its mother's model units and stripes, in two
  // strides (`frame` 0 with one four reaching forward and lifted, 1 with the other), swapped as it scuttles.
  const SPIDERLING_LEGS = [[0.2, 0.36, -1.0], [0.24, 0.2, -0.4], [0.24, 0.04, 0.35], [0.2, -0.12, 1.0]];
  const spiderling = variants((frame) => {
    const oval = (r, len, color) => turn(Array.from({ length: 9 }, (_, k) => [r * Math.sin(Math.PI * k / 8), len * (1 - Math.cos(Math.PI * k / 8)) / 2]), 10, color, 0.25);
    const H = SPIDER_HIP, parts = [
      along(oval(0.3, 0.6, CHITIN), 0, H + 0.06, -0.04, 0, 0, 1),
      along(oval(0.46, 0.85, CHITIN), 0, H + 0.2, -0.08, 0, 0.33, -1),
      along(disc(0.45, 0.04, BAND), 0, H + 0.33, -0.43, 0, 0.33, -1), along(disc(0.33, 0.035, BAND), 0, H + 0.43, -0.7, 0, 0.33, -1),
      moved(ball(0.06, RED, 1), 0.07, H + 0.24, 0.48), moved(ball(0.06, RED, 1), -0.07, H + 0.24, 0.48),
      span(0.06, H - 0.04, 0.55, 0.04, H - 0.2, 0.62, 0.03, FANG), span(-0.06, H - 0.04, 0.55, -0.04, H - 0.2, 0.62, 0.03, FANG)];
    for (let k = 0; k < 8; k++) {
      const [x, z, yaw] = SPIDERLING_LEGS[k % 4], side = k < 4 ? 1 : -1, group = (k % 4 + (side > 0 ? 0 : 1)) % 2;
      const reach = group === frame ? 0.3 : -0.3, lift = group === frame ? 0.16 : 0, a = yaw - reach;
      const dx = side * Math.cos(a), dz = -Math.sin(a), hx = side * x;
      const kx = hx + dx * 0.55, kz = z + dz * 0.55, fx = hx + dx * 1.05, fz = z + dz * 1.05;
      parts.push(span(hx, H, z, kx, H + 0.36 + lift, kz, 0.05, CHITIN), moved(ball(0.065, BAND, 0.25), kx, H + 0.36 + lift, kz),
        span(kx, H + 0.36 + lift, kz, fx, lift, fz, 0.04, BAND));
    }
    return shaded(parts);
  });
  // The Halving Hourglass, a warded tower about 3.8 m tall: `frame` its stepped stone plinth (flat-faced) with a green
  // rune band, moulded brass caps, four turned stone columns and a brass spire; `crystal` the green stone the spire holds
  // (lit, its own node so it can turn); `glass` its two bulbs, half see-through; `sandTop` the orange sand above the
  // neck (scaled down from the neck as it runs out) and `sandBottom` the mound below (scaled up from the floor as it
  // fills); `orb` one of the small lit orbs that circle it. `HOURGLASS_NECK` the neck's height, `HOURGLASS_FLOOR` the
  // lower bulb's, `HOURGLASS_CRYSTAL` the crystal's middle and `HOURGLASS_TOP` its tip.
  const STONE = "#2b2e36", STONE_LIGHT = "#4a505c", BRASS = "#c28d34", RUNE = "#5dff7a", SAND = "#f7931a", GLASS = "#d6fff0";
  const HOURGLASS_FLOOR = 0.58, HOURGLASS_NECK = 1.73, HOURGLASS_CRYSTAL = 3.62, HOURGLASS_TOP = 3.94;
  const hourglassParts = cached(() => {
    const plinth = turn([[0, 0], [1.18, 0], [1.18, 0.12], [1.04, 0.16], [1.04, 0.3], [0.9, 0.34], [0, 0.34]], 8, STONE, 0.04);
    // A brass cap's moulding from its foot up, mirrored for the top.
    const capProfile = [[0, 0], [0.84, 0], [0.88, 0.04], [0.84, 0.09], [0.74, 0.11], [0.76, 0.16], [0.66, 0.21], [0.5, 0.24], [0, 0.24]];
    const cap = (y, flip) => moved(turn(flip ? capProfile.map(([r, h]) => [r, 0.24 - h]).reverse() : capProfile, 32, BRASS, 0.08), 0, y, 0);
    // A column from its foot on the lower cap's slope to the upper cap: base, shaft with two collars, capital.
    const TOP_CAP = HOURGLASS_NECK + 1.15, COLUMN_FOOT = HOURGLASS_FLOOR - 0.06, COLUMN_H = TOP_CAP + 0.04 - COLUMN_FOOT;
    const column = () => turn([[0.1, 0], [0.11, 0.05], [0.07, 0.11], [0.06, 0.2], [0.05, 0.62], [0.065, 0.68], [0.05, 0.74], [0.048, 1.2],
      [0.05, 1.66], [0.065, 1.72], [0.05, 1.78], [0.06, 2.2], [0.07, 2.29], [0.11, 2.35], [0.1, 2.4]].map(([r, y]) => [r, y * COLUMN_H / 2.4]), 12, STONE_LIGHT, 0.03);
    const round = [cap(0.34, false), cap(TOP_CAP, true),
      moved(torus(0.97, 0.03, RUNE, 1, 32, 6), 0, 0.31, 0), moved(torus(0.8, 0.018, RUNE, 0.8, 32, 6), 0, 0.5, 0),
      moved(torus(0.68, 0.022, RUNE, 0.8, 32, 6), 0, TOP_CAP - 0.22, 0),
      moved(turn([[0.34, 0], [0.36, 0.05], [0.22, 0.12], [0.14, 0.2], [0.1, 0.26], [0, 0.28]], 24, BRASS, 0.08), 0, TOP_CAP + 0.24, 0)];
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2, x = Math.sin(a) * 0.68, z = Math.cos(a) * 0.68;
      round.push(moved(column(), x, COLUMN_FOOT, z), moved(ball(0.05, RUNE, 1), x * 1.08, HOURGLASS_NECK, z * 1.08));
      // The spire's prongs, cupping the crystal.
      const px = Math.sin(a) * 0.17, pz = Math.cos(a) * 0.17;
      round.push(span(px * 0.45, HOURGLASS_CRYSTAL - 0.26, pz * 0.45, px, HOURGLASS_CRYSTAL + 0.04, pz, 0.018, BRASS));
    }
    // The bulbs: flat-footed vases meeting at the neck, the lower standing in its cap's lip.
    const bulb = [[0.42, 0], [0.52, 0.1], [0.58, 0.3], [0.56, 0.55], [0.44, 0.82], [0.22, 1.02], [0.07, 1.12], [0.06, 1.15]];
    const glass = merge(moved(turn(bulb, 32, GLASS, 0.3), 0, HOURGLASS_FLOOR, 0),
      moved(turn(bulb.map(([r, y]) => [r, 1.15 - y]).reverse(), 32, GLASS, 0.3), 0, HOURGLASS_NECK, 0));
    glass.glass = 0.35;
    glass.castShadow = false;
    const sandTop = noShadow(turn([[0.03, 0], [0.2, 0.13], [0.4, 0.33], [0.5, 0.55], [0.51, 0.62], [0, 0.62]], 20, SAND, 0.5));
    const sandBottom = noShadow(turn([[0.45, 0], [0.5, 0.08], [0.38, 0.3], [0.12, 0.46], [0, 0.48]], 20, SAND, 0.5));
    const crystal = noShadow(turn([[0, -0.24], [0.15, 0], [0.11, 0.12], [0, 0.32]], 6, "#8dffa8", 1));
    const orb = noShadow(merge(ball(0.06, "#e8ffe8", 1), ball(0.1, RUNE, 0.6)));
    orb.glass = 0.5;
    return { frame: shaded(round, [plinth]), crystal, glass, sandTop, sandBottom, orb };
  });
  // A glowing green "$", one unit tall, added in light over the spiders and their brood.
  const dollar = cached(() => {
    const W = 96, H = 128, canvas = canvasOf(W, H), g = canvas.getContext("2d");
    g.font = "bold 104px serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = "rgba(70,255,110,0.95)"; g.shadowBlur = 20;
    g.fillStyle = "#5dff7a"; g.fillText("$", W / 2, H / 2 + 6); g.fillText("$", W / 2, H / 2 + 6);
    g.shadowBlur = 0; g.fillStyle = "#d8ffd8"; g.font = "bold 92px serif"; g.fillText("$", W / 2, H / 2 + 6);
    return spriteOf(canvas, H, 0, 1, true, "add");
  });
  const GRAVE_TOP = 1.05;
  const gravestone = cached(() => {
    const arch = [];
    for (let k = 0; k <= 8; k++) { const a = Math.PI * k / 8; arch.push([Math.cos(a) * 0.36, 0.72 + Math.sin(a) * 0.33]); }
    // Its outline counter-clockwise from the front: the foot, then the arch from right over to left.
    const slab = prism([[-0.36, 0], [0.36, 0], ...arch], 0.16, "#8b9098");
    const out = merge(
      slab,
      box({ w: 0.08, h: 0.46, d: 0.02, color: "#3e4249", offset: { y: 0.6, z: 0.085 } }),
      box({ w: 0.3, h: 0.08, d: 0.02, color: "#3e4249", offset: { y: 0.7, z: 0.085 } }),
      box({ w: 0.86, h: 0.14, d: 0.3, color: "#6d7178", offset: { y: 0.03 } }),
      moved(lathe({ profile: [[0.02, 0], [0.75, 0], [0.6, 0.12], [0.3, 0.2], [0.02, 0.22]], segments: 10, color: "#4a3626" }), 0, -0.04, 0.55));
    out.castShadow = false;
    return out;
  });
  const shockwave = cached(() => noShadow(ring({ r: 1, thickness: 0.05, segments: 40, color: "#7dff9a", emissive: 1 })));

  BL.ghostModels = { TIERS, MODE, DROPS, prepare, ghost, portrait, viewOf, drop, glowDisc, ringOf, beamOf, blight, scorch, bolt, bubble, orb, beam, zap, soul, rock, laserBurst, laserBolt, lightningBolt, monkey, elixir, picture, skeletonParts, spiderParts, spiderling, SPIDER_HIP, SPIDER_LEG, hourglassParts, HOURGLASS_FLOOR, HOURGLASS_NECK, HOURGLASS_CRYSTAL, HOURGLASS_TOP, dollar, gravestone, GRAVE_TOP, shockwave };
})();
