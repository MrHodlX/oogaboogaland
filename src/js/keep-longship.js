// The longships of Valhodl (keep-layout.js `LONGSHIP`), great and small, from the maintainer's own picture: black dragon
// ships painted and carved in orange, a fire-breathing dragon on the mainsail and a rune wheel on the smaller sail aft of it (the
// caveman on the Oogas' own, and on their small longship's one sail), rune-star shields down both rails, a bank of oars, fire bowls burning along the sides, and at the stem the dragon.
// keep-galleon.js builds the galleon from the same paint and carving (`kit`).
//
// All in the longship's own frame, the bow toward +z and the waterline at 0: her deck, sides, house, helm and guns stand
// where keep-layout.js has them. The dragon is baked (keep-longship-data.js); all else is built here, the paint drawn on
// canvases laid flat along each part's own x and y (`imageSurface`), each such part a geometry and how it stands.
//
// `parts(kind, side, near)` is a ship as a list of such parts, in full or as a view from off has her: `kind` "great" (two
// masts, four guns a side) or "small" (one mast, two guns a side); `side` whose she is (`SIDES`), her sails, paint and
// dragon in their colours. `flat(kind, side)` is her in plain colours for the canvas renderer. `PLANS[kind]` has
// her masts (`rig`), where her lights stand, her canvas burns and her fire bowls are lit; `MOUTH` is where the dragon
// breathes from.
(() => {
  "use strict";
  const BL = window.BL, L = BL.keepLayout, KM = BL.keepModels, DATA = BL.keepLongshipData, W = L.LONGSHIP;
  const { geometry, pushVert, face, box, bevelBox, lathe, merge, moved, turnedX, turnedY, turnedZ, torus, noShadow, cached, cachedSteps, shaded, turn, beam } = BL.models, { kept, facesOf } = BL.keepPack;
  const { cord, ribbon, tone, faceN, quadN, BIG_BTC_MARK, BITCOIN_MARK, LOGO_MARK } = KM.shipKit, { hexToRgb, mulberry32 } = BL.math;
  const { sin, cos, abs, min, max, hypot, floor, PI, TAU, clamp, lerp, pause, picture, pictured } = BL.keepSculpt, { round, pow } = Math;

  const BLACK = [21, 18, 18], WOOD = [34, 28, 25], ORANGE = [228, 92, 20], EMBER = [255, 138, 40], IRON = "#26262a", IRON_D = "#17171a", TIMBER = "#1d1815", TIMBER_L = "#2c241e", ROPE = "#6d5233", TAR = "#15110f", PAINT = "#c9551a", GLOW = "#ffa53a";
  // Her masts, from the bow aft, and the sail on each: its head and foot, half breadth at each, how far round it is
  // braced (`BRACE`, its face swung toward her starboard bow, as the picture has it) and what is painted on it (`art`; the
  // Oogas' `own` where theirs is another). The small longship's one sail is the great one's mainsail.
  const BRACE = 0.5, MAIN = { top: 42, foot: 11, head: 20.4, half: 22, belly: 4.2, cloths: 14, art: "dragon" }, AFTER = { top: 33.4, foot: 12, head: 12.4, half: 13.6, belly: 2.6, cloths: 9, art: "wheel", own: "ooga" }, LONE = { ...MAIN, own: "ooga" };
  // By kind: the rig; `lights` and `fires` [along, across, up]; `bowls` [along, size] and `shields` [along, size], one on
  // each rail, the greatest foremost and none before a gun; `oars`, how many a side, from where, how far apart and stout.
  const PLANS = {
    great: {
      guns: 4, rig: [{ z: 15, top: 53, nest: 46.6, girth: 1.15, sail: MAIN }, { z: -12, top: 43, nest: 37.4, girth: 0.9, sail: AFTER }],
      lights: [[0, 25, 60, 26], [0, 7, 22, 15], [0, 7, -4, 15], [0, 6.5, -26, 13]], fires: [[18, 6, 18], [18, -6, 31], [-10, -4, 18], [-10, 3, 28]],
      bowls: [[29.5, 1.25], [15, 0.95], [2.5, 0.95], [-10, 0.95], [-23.5, 0.95]],
      shields: [[30, 1.28], ...[24.6, 17.5, 12.5, 5.2, -0.2, -7.5, -12.5, -19.6, -24.6, -29.6].map((a) => [a, 1])], oars: { n: 13, from: -31, step: 5, k: 1 }
    },
    small: {
      guns: 2, rig: [{ z: 2, top: 52, nest: 46.6, girth: 1.25, sail: LONE }],
      lights: [[0, 25, 60, 26], [0, 7, 20, 15], [0, 7, -15, 15], [0, 6.5, -26, 13]], fires: [[5, 6, 18], [5, -7, 27], [5, 0, 38]],
      bowls: [[30, 1.6], [2, 1.3], [-22, 1.4]], shields: [[24.5, 1.4], [18.4, 1.2], [5.8, 1.05], [-1.8, 1.05], [-15, 1.2], [-28.6, 1.3]], oars: { n: 8, from: -29, step: 7.4, k: 1.4 }
    }
  };
  const MOUTH = { y: 25, z: 57 };

  // ---------- the painter's work ----------
  const canvasOf = (w, h) => { const c = document.createElement("canvas"); c.width = round(w); c.height = round(h); return c; };
  const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const line = (g, pts, w, ink, close = false) => { g.lineWidth = w; g.strokeStyle = ink; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); if (close) g.closePath(); g.stroke(); };
  /** A plait of two bands along `at(t, side)` (`t` 0 to 1 along it, `side` -1 to 1 across), `n` crossings long, each over
   *  the other in turn, in `ink` edged in `gap`, with a lozenge in every eye. */
  const plait = (g, at, n, w, ink, gap) => {
    g.lineJoin = "round"; g.lineCap = "butt";
    // Straight runs from edge to edge with a short flat at each turn, as the picture's are cut.
    const wave = (u) => { u = ((u % 2) + 2) % 2; const t = u < 1 ? u : 2 - u; return clamp((t - 0.5) * 2.7, -1, 1); };
    const part = (k, who, from, to) => Array.from({ length: 13 }, (_, i) => { const u = lerp(from, to, i / 12); return at((k + u) / n, 0.72 * wave(k + u + who)); });
    for (let k = 0; k < n; k++) {
      line(g, part(k, 0, -0.02, 1.02), w, ink); line(g, part(k, 1, -0.02, 1.02), w, ink);
      const over = k & 1;
      line(g, part(k, over, 0.14, 0.86), w * 1.75, gap); line(g, part(k, over, 0.08, 0.92), w, ink);
      if (k) for (const s of [-1, 1]) { const q = [[-0.13, 0.86], [0, 0.62], [0.13, 0.86], [0, 0.99]].map(([a, b]) => at((k + a) / n, s * b)); g.fillStyle = ink; g.beginPath(); q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.fill(); }
    }
  };
  /** A star of eight rune staves about (x, y), `r` out, its lines `w` thick. */
  const star = (g, x, y, r, w, ink, seed = 1) => {
    const rand = mulberry32(seed); g.lineCap = "round"; g.lineJoin = "round";
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * TAU - PI / 2, c = cos(a), s = sin(a), at = (u, v) => [x + (c * u - s * v) * r, y + (s * u + c * v) * r], bar = (u, v, lean) => line(g, [at(u + lean, -v), at(u, -v * 0.35), at(u, v * 0.35), at(u + lean, v)], w * 0.86, ink);
      line(g, [at(0.1, 0), at(0.97, 0)], w * 1.15, ink);
      bar(0.42, 0.13, 0.06 + rand() * 0.02); bar(0.58, 0.16, 0.08); if (!(k & 1)) bar(0.72, 0.13, 0.08);
      line(g, [at(0.99, -0.15), at(0.83, 0), at(0.99, 0.15)], w * 0.95, ink); line(g, [at(0.86, -0.1), at(1, 0), at(0.86, 0.1)], w * 0.8, ink);
      g.fillStyle = ink; for (const v of [-0.075, 0.075]) { const p = at(0.3, v); g.beginPath(); g.arc(p[0], p[1], w * 0.55, 0, TAU); g.fill(); }
    }
    line(g, Array.from({ length: 20 }, (_, i) => [x + cos(i / 20 * TAU) * r * 0.1, y + sin(i / 20 * TAU) * r * 0.1]), w, ink, true);
  };
  // A row of runes along `at(t, side)`.
  const STAVES = [[[0, -1, 0, 1], [0, -1, 1, -0.4], [0, -0.1, 1, 0.5]], [[0, 1, 0.5, -1], [0.5, -1, 1, 1]], [[0, -1, 1, 1], [1, -1, 0, 1]], [[0.5, -1, 0.5, 1], [0, -0.4, 0.5, -1], [0.5, -1, 1, -0.4]], [[0, -1, 0, 1], [1, -1, 1, 1], [0, -0.5, 1, 0.5]], [[0, -1, 0, 1], [0, -1, 0.9, 0], [0.9, 0, 0, 1]]];
  const runes = (g, at, n, w, ink, rand) => { g.lineCap = "round"; for (let k = 0; k < n; k++) for (const [a, b, c, d] of STAVES[floor(rand() * STAVES.length)]) line(g, [at((k + 0.18 + a * 0.6) / n, b * 0.7), at((k + 0.18 + c * 0.6) / n, d * 0.7)], w, ink); };
  // Years at sea over `w` by `h`: blotches light and dark, streaks run down, and worn specks.
  const weather = (g, w, h, rand, k, lit = EMBER) => {
    for (let i = 0; i < 60; i++) {
      const x = rand() * w, y = rand() * h, r = (0.03 + 0.13 * rand()) * w, dark = rand() < 0.62, q = g.createRadialGradient(x, y, 0, x, y, r), c = dark ? [16, 8, 6] : lit;
      q.addColorStop(0, rgba(c, (dark ? 0.2 : 0.1) * k)); q.addColorStop(1, rgba(c, 0)); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    for (let i = 0; i < 90; i++) { const x = rand() * w, y = rand() * h * 0.8, l = (0.08 + 0.3 * rand()) * h, q = g.createLinearGradient(0, y, 0, y + l); q.addColorStop(0, "rgba(18,8,5,0)"); q.addColorStop(0.3, `rgba(18,8,5,${0.16 * k * rand()})`); q.addColorStop(1, "rgba(18,8,5,0)"); g.fillStyle = q; g.fillRect(x, y, 1 + rand() * w * 0.006, l); }
  };
  const specks = (g, w, h, rand, n, size, ink) => { g.fillStyle = ink; for (let i = 0; i < n; i++) { const r = size * (0.3 + rand()); g.globalAlpha = 0.25 + 0.6 * rand(); g.beginPath(); const x = rand() * w, y = rand() * h; for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, d = r * (0.4 + rand()); g.lineTo(x + cos(a) * d * 0.7, y + sin(a) * d * 1.5); } g.fill(); } g.globalAlpha = 1; };
  // The traced dragon's outlines, drawn round through their points.
  const outline = (text) => { const p = new Path2D(); for (const run of text.split(";")) { const v = run.split(",").map(Number), n = v.length / 2, X = (i) => v[(i % n) * 2], Y = (i) => v[(i % n) * 2 + 1]; p.moveTo((X(0) + X(1)) / 2, (Y(0) + Y(1)) / 2); for (let i = 1; i <= n; i++) p.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2); p.closePath(); } return p; };
  // One of the land's marks (rows of "X"), its steps drawn round, about (x, y), `w` across, in `ink`.
  const stamp = (g, rows, x, y, w, ink) => {
    const n = rows[0].length, m = rows.length, up = n > 40 ? 8 : 20, a = canvasOf(n + 2, m + 2), b = canvasOf((n + 2) * up, (m + 2) * up), p = a.getContext("2d"), q = b.getContext("2d");
    p.fillStyle = "#fff"; rows.forEach((row, r) => { for (let c = 0; c < n; c++) if (row[c] === "X") p.fillRect(c + 1, r + 1, 1, 1); });
    q.imageSmoothingEnabled = true; q.imageSmoothingQuality = "high"; q.drawImage(a, 0, 0, b.width, b.height);
    const d = q.getImageData(0, 0, b.width, b.height), v = d.data; for (let i = 0; i < v.length; i += 4) { v[i] = ink[0]; v[i + 1] = ink[1]; v[i + 2] = ink[2]; v[i + 3] = clamp((v[i + 3] - 104) * 6, 0, 246); }
    q.putImageData(d, 0, 0); const k = w / n; g.drawImage(b, x - w / 2 - k, y - m * k / 2 - k, (n + 2) * k, (m + 2) * k);
  };
  // The Ooga Booga caveman, out of the logo without its lettering, for a sail's paint shows through it the wrong way round.
  const OOGA = LOGO_MARK.slice(0, 83).map((row) => row.slice(5, 75));
  // EntropyLab's mark about (x, y), `h` tall: the beaker, a die let into what fills it, and the sprout. Its lines are where
  // its picture (lab-wallpaper-data.js) has them.
  const BEAKER = "M565 224H464C444 224 443 246 456 257Q470 268 470 288V542Q470 621 548 621H676Q753 621 753 542V288Q753 268 767 257C780 246 779 224 759 224H659";
  const FILL = "M492 313C545 306 575 350 622 369C662 386 700 376 732 352V536Q732 599 670 599H554Q492 599 492 536Z" +
    "M612 412L666 443L612 474L558 443ZM544 458L604 492V564L544 530ZM620 492L680 458V530L620 564Z";
  const SPROUT = "M605 372V196C605 140 646 106 724 90C724 150 692 190 637 190C638 166 655 148 684 132C646 140 623 164 623 198V372Z";
  const PIPS = [[612, 443, 11, 7], [559, 483, 7, 10], [589, 500, 7, 10], [559, 520, 7, 10], [589, 537, 7, 10], [635, 500, 7, 10], [662, 518, 7, 10]];
  const beaker = (g, x, y, h, ink) => {
    const k = h / 540; g.save(); g.translate(x, y); g.scale(k, k); g.translate(-612, -360);
    g.strokeStyle = g.fillStyle = ink; g.lineWidth = 22; g.lineCap = g.lineJoin = "round"; g.stroke(new Path2D(BEAKER));
    g.fill(new Path2D(FILL), "evenodd"); g.fill(new Path2D(SPROUT));
    for (const [a, b, w, t] of PIPS) { g.beginPath(); g.ellipse(a, b, w, t, 0, 0, TAU); g.fill(); }
    g.restore();
  };
  // A raider's mark about (x, y), `r` across half of it: a skull, its jaw apart, over two crossed axes.
  const skull = (g, x, y, r, ink, hole) => {
    const at = (u, v) => [x + u * r, y + v * r], shape = (pts, fill) => { g.fillStyle = fill; g.beginPath(); bend([...pts, pts[0]].map(([u, v]) => at(u, v)), pts.length * 6).forEach((p) => g.lineTo(p[0], p[1])); g.fill(); };
    g.lineCap = "round"; g.lineJoin = "round";
    for (const s of [-1, 1]) {
      line(g, [at(-s * 0.86, 1), at(s * 0.74, -0.72)], r * 0.085, ink);
      const c = [s * 0.74, -0.72], d = [s * 0.68, -0.73], e = [s * 0.73, 0.68], p = (u, v) => at(c[0] + d[0] * u + e[0] * v, c[1] + d[1] * u + e[1] * v);
      for (const m of [-1, 1]) { g.fillStyle = ink; g.beginPath(); g.moveTo(...p(-0.2, 0)); g.quadraticCurveTo(...p(-0.16, m * 0.2), ...p(-0.42, m * 0.44)); g.quadraticCurveTo(...p(0.02, m * 0.62), ...p(0.32, m * 0.42)); g.quadraticCurveTo(...p(0.08, m * 0.2), ...p(0.1, 0)); g.fill(); }
    }
    const head = [[0, -0.62], [0.3, -0.57], [0.5, -0.36], [0.53, -0.08], [0.46, 0.12], [0.34, 0.2], [0.3, 0.42], [0, 0.47], [-0.3, 0.42], [-0.34, 0.2], [-0.46, 0.12], [-0.53, -0.08], [-0.5, -0.36], [-0.3, -0.57]];
    shape(head.map(([u, v]) => [u * 1.13, v * 1.12 + 0.02]), hole); shape(head, ink);
    const jaw = [[-0.27, 0.5], [0, 0.55], [0.27, 0.5], [0.25, 0.72], [0.12, 0.82], [-0.12, 0.82], [-0.25, 0.72]]; shape(jaw.map(([u, v]) => [u * 1.2, (v - 0.65) * 1.25 + 0.65]), hole); shape(jaw, ink);
    for (const s of [-1, 1]) { shape([[s * 0.1, -0.06], [s * 0.34, -0.16], [s * 0.42, 0], [s * 0.28, 0.13], [s * 0.12, 0.09]], hole); line(g, [at(s * 0.08, -0.13), at(s * 0.4, -0.25)], r * 0.035, hole); }
    shape([[0, 0.12], [0.075, 0.25], [0.02, 0.27], [-0.02, 0.27], [-0.075, 0.25]], hole);
    for (let i = -3; i <= 3; i++) { line(g, [at(i * 0.075, 0.33), at(i * 0.078, 0.45)], r * 0.02, hole); line(g, [at(i * 0.066, 0.55), at(i * 0.06, 0.66)], r * 0.02, hole); }
    line(g, [at(0.16, -0.58), at(0.1, -0.44), at(0.19, -0.34), at(0.13, -0.24)], r * 0.02, hole);
  };

  // ---------- whose she is ----------
  // Each side's sailcloth from head to foot, the light in its folds, the dark of its borders, the paint on those and of
  // the art, what is painted on the mainsail, and the colours of her hull and her dragon (`TINTS`): the Oogas' `own`, a
  // `raider`'s, the red-sailed raiders' of Old Gunnar's `quest`, BIG BTC's `red` and the `bitcoin` of ShipWars' BITCOIN,
  // who has the Oogas' own marks on the galleon's upper sails and the art on the lowest.
  const BONE = [186, 180, 162];
  const SIDES = {
    own: { cloth: [[222, 88, 20], [226, 84, 16], [176, 54, 12], [116, 32, 9]], lit: [255, 170, 90], dark: [30, 21, 20], paint: [236, 96, 22], ink: [24, 18, 19], tint: "own" },
    raider: { cloth: [[56, 53, 54], [50, 47, 49], [38, 35, 37], [22, 20, 21]], lit: [150, 146, 142], dark: [15, 13, 14], paint: BONE, ink: [206, 199, 180], art: "skull", tint: "bone" },
    quest: { cloth: [[176, 28, 18], [168, 22, 14], [122, 13, 10], [74, 8, 8]], lit: [255, 128, 96], dark: [24, 15, 15], paint: BONE, ink: [218, 210, 190], art: "skull", tint: "bone" },
    red: { cloth: [[204, 32, 20], [196, 26, 16], [146, 16, 12], [90, 10, 9]], lit: [255, 138, 104], dark: [28, 15, 15], paint: [226, 42, 26], ink: [244, 238, 226], art: "bigbtc", tint: "red" },
    bitcoin: { cloth: [[255, 172, 62], [247, 147, 26], [216, 114, 14], [152, 74, 10]], lit: [255, 222, 150], dark: [30, 21, 16], paint: [255, 196, 104], ink: [255, 250, 240], art: "bitcoin", tint: "own" }
  };
  // How warm a colour is, 0 for timber, rope and iron to 1 for paint.
  const warm = (c) => clamp(((c[0] - c[2]) / (c[0] || 1) - 0.56) * 9, 0, 1) * clamp((c[0] - 44) / 30, 0, 1);
  const toward = (c, r, g, b, k) => { c[0] = lerp(c[0], r, k); c[1] = lerp(c[1], g, k); c[2] = lerp(c[2], b, k); };
  // The paint on her, and her dragon's hide (`hide`), in another side's colours: a colour changed in place.
  const TINTS = {
    own: null,
    bone: { paint: (c) => { const q = c[0] / 236; toward(c, 176 * q, 171 * q, 154 * q, warm(c)); }, hide: (c) => { const hot = clamp((c[0] - 214) / 26, 0, 1) * clamp((c[1] - 96) / 40, 0, 1), l = 0.4 * c[0] + 0.45 * c[1] + 0.15 * c[2]; c[0] = l * 0.86; c[1] = l * 0.95; c[2] = l * 0.9; toward(c, 84, 255, 132, hot); } },
    red: { paint: (c) => { const q = c[0] / 236; toward(c, 220 * q, 34 * q, 22 * q, warm(c)); }, hide: (c) => { const hot = clamp((c[1] - 150) / 40, 0, 1), g = c[1], b = c[2]; c[0] = min(255, c[0] * 1.12); c[1] = lerp(g * 0.4, g, hot); c[2] = lerp(b * 0.42, b, hot); } }
  };
  const remap = (P, tint) => {
    if (!tint) return P;
    return picture(P.rect, () => {
      // Read here to tint it and again for its plain colours (`plainly`).
      const own = P.paint(), c = canvasOf(own.width, own.height), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(own, 0, 0); own.width = own.height = 0; recolour(g, c, tint); return c;
    });
  };
  const recolour = (g, c, tint) => { const d = g.getImageData(0, 0, c.width, c.height), v = d.data, q = [0, 0, 0]; for (let i = 0; i < v.length; i += 4) { q[0] = v[i]; q[1] = v[i + 1]; q[2] = v[i + 2]; tint(q); v[i] = q[0]; v[i + 1] = q[1]; v[i + 2] = q[2]; } g.putImageData(d, 0, 0); };

  // Where a sail's cloth hangs at (`f` across, `v` down): `out` in its own frame, its mast's middle at the origin. `S.k` is
  // the size of its folds, 1 for a longship's.
  const V = [0, 0, 0];
  const breadthOf = (S, v) => lerp(S.head, S.half, pow(v, 1.3)) - 0.9 * (S.k || 1) * sin(PI * v);
  const hang = (S, f, v, out) => {
    const e = 2 * f - 1, H = S.top - S.foot, k = S.k || 1;
    out[0] = e * breadthOf(S, v); out[1] = S.top - H * v + 0.075 * H * (1 - e * e) * v * v * v - 0.012 * H * abs(sin(f * PI * S.cloths)) * pow(1 - v, 12) * 2;
    out[2] = 1.1 * k + S.belly * sin(PI * (0.06 + 0.86 * v)) * (1 - 0.55 * e * e) + 0.1 * k * sin(PI * v) * (1 - cos(TAU * f * S.cloths)) + 0.22 * k * sin(f * 19 + 2) * v * v;
    return out;
  };
  // The size of a sail's picture at `px`, `u` of its pixels to the metre and `pad` metres of margin.
  const sailSize = (S, px) => { const w = round(1600 * px), h = round(round(1600 * (S.top - S.foot) / (2 * S.half)) * px), u = w / (2 * S.half), pad = 0.4 * (S.k || 1); return { u, pad, w: round(w + 2 * pad * u), h: round(h + 2 * pad * u) }; };
  const sailPicture = (S, px, seed, side = "own") => { const { u, pad, w, h } = sailSize(S, px); return picture([-w / 2 / u, S.foot - pad, w / u, h / u], () => paintSail(S, px, seed, side)); };
  const paintSail = (S, px, seed, side) => {
    const C = SIDES[side], art = side === "bitcoin" ? S.own || C.art : S.art === "dragon" && C.art || side === "own" && S.own || S.art, lit = (a) => rgba(C.lit, a), sw = 1600, sh = round(1600 * (S.top - S.foot) / (2 * S.half)), s = canvasOf(sw * px, sh * px), g = s.getContext("2d"), rand = mulberry32(seed), k = sh / 1000;
    g.scale(px, px);
    const cloth = g.createLinearGradient(0, 0, 0, sh); [0, 0.45, 0.8, 1].forEach((t, i) => cloth.addColorStop(t, rgba(C.cloth[i])));
    g.fillStyle = cloth; g.fillRect(0, 0, sw, sh); weather(g, sw, sh, rand, 1, C.lit);
    // The weave, and the creases of canvas that has hung from its yard.
    for (let i = 0; i < 420; i++) { g.fillStyle = rand() < 0.5 ? `rgba(60,14,4,${0.05 * rand()})` : lit(0.05 * rand()); g.fillRect(rand() * sw, 0, 1 + rand() * 3, sh); }
    for (let i = 0; i < 26; i++) { const x = rand() * sw, l = (0.1 + 0.3 * rand()) * sh, q = g.createLinearGradient(x - 16, 0, x + 16, 0), a = 0.1 + 0.16 * rand(); q.addColorStop(0, "rgba(40,8,3,0)"); q.addColorStop(0.42, `rgba(40,8,3,${a})`); q.addColorStop(0.62, lit(a * 0.6)); q.addColorStop(1, lit(0)); g.save(); g.transform(1, 0, (rand() - 0.5) * 0.3, 1, 0, 0); g.fillStyle = q; g.fillRect(x - 16, 0, 32, l); g.restore(); }
    const dark = rgba(C.dark, 0.95), ink = rgba(C.ink, 0.95), paint = rgba(C.paint);
    const strip = (x, w, n, sw2) => plait(g, (t, e) => [x + w / 2 + e * w / 2, lerp(-0.01, 1.01, t) * sh], n, sw2, paint, dark);
    const wide = S.art === "dragon", bands = wide ? [[0, 246, 70, 116, 15, 21]] : [[0, 330, 90, 150, 12, 25]];
    for (const [x, w, kx, kw, n, t] of bands) for (const m of [0, 1]) {
      const at = (q, r) => m ? sw - q - r : q;
      g.fillStyle = dark; g.fillRect(at(x, w), 0, w, sh);
      strip(at(x + kx, kw), kw, n, t);
      g.fillStyle = paint; for (const q of [x + kx - 26, x + kx + kw + 16]) g.fillRect(at(q, 7), 0, 7, sh);
      runes(g, (u, e) => [at(x + w - 24, 0) + e * 9, u * sh], 26, 3.4, rgba(C.paint, 0.75), rand);
      runes(g, (u, e) => [at(x + 20, 0) + e * 8, u * sh], 30, 3, rgba(C.paint, 0.45), rand);
    }
    if (art === "skull") skull(g, sw / 2, sh * 0.47, min(470, sh * 0.42), ink, rgba(C.cloth[2]));
    else if (art === "bigbtc") stamp(g, BIG_BTC_MARK, sw / 2, sh * 0.48, min(980, sh * 0.8 * BIG_BTC_MARK[0].length / BIG_BTC_MARK.length), C.ink);
    else if (art === "bitcoin") { g.save(); g.translate(sw / 2, sh * 0.48); g.rotate(0.21); stamp(g, BITCOIN_MARK, 0, 0, sh * 0.74 * BITCOIN_MARK[0].length / BITCOIN_MARK.length, C.ink); g.restore(); }
    else if (art === "ooga") stamp(g, OOGA, sw / 2, sh * 0.5, min(900, sh * 0.86 * OOGA[0].length / OOGA.length), C.ink);
    else if (art === "lab") beaker(g, sw / 2, sh * 0.5, sh * 0.82, ink);
    else if (art === "star") star(g, sw / 2, sh * 0.5, min(400, sh * 0.4), 24, ink, 7);
    else if (art === "dragon") {
      g.save(); g.translate(238, 40 * k); g.scale(0.87, 0.965 * k); g.translate(-240, 0);
      g.fillStyle = "rgba(112,34,12,.94)"; g.fill(outline(DATA.sail.flame), "evenodd");
      g.fillStyle = ink; const body = outline(DATA.sail.dragon); g.fill(body, "evenodd");
      g.lineWidth = 3; g.strokeStyle = "rgba(70,20,8,.55)"; g.stroke(body);
      // Its eye, lit.
      const e = g.createRadialGradient(992, 227, 2, 992, 227, 44); e.addColorStop(0, "rgba(255,250,214,1)"); e.addColorStop(0.24, "rgba(255,208,92,1)"); e.addColorStop(0.5, "rgba(255,128,24,.6)"); e.addColorStop(1, "rgba(255,110,20,0)"); g.fillStyle = e; g.fillRect(940, 180, 104, 94);
      g.restore();
    } else {
      const x = sw / 2, y = sh * 0.5, r = sh * 0.33;
      g.lineCap = "butt"; for (const [q, w] of [[1, 26], [0.86, 7]]) { g.lineWidth = w; g.strokeStyle = ink; g.beginPath(); g.arc(x, y, r * q, 0, TAU); g.stroke(); }
      runes(g, (u, e) => { const a = u * TAU, d = r * (0.93 + e * 0.045); return [x + cos(a) * d, y + sin(a) * d]; }, 34, 4, ink, rand);
      for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; line(g, [[x + cos(a) * r, y + sin(a) * r], [x + cos(a) * r * 1.18, y + sin(a) * r * 1.18]], 12, ink); }
      star(g, x, y, r * 0.8, 17, ink, 5);
    }
    // Paint worn through to the cloth, seams and their stitches, reef bands, and the dark of the foot.
    specks(g, sw, sh, rand, 240, 4.5, rgba(C.cloth[1])); specks(g, sw, sh, rand, 90, 4, "rgba(24,12,9,.8)");
    for (let i = 1; i < S.cloths; i++) { const x = sw * i / S.cloths; g.fillStyle = "rgba(38,9,4,.5)"; g.fillRect(x - 2, 0, 4, sh); g.fillStyle = lit(0.16); g.fillRect(x + 2, 0, 3, sh); for (let y = rand() * 30; y < sh; y += 34) { g.fillStyle = "rgba(20,8,5,.7)"; g.fillRect(x - 6, y, 12, 2.4); } }
    for (const v of [0.012, 0.985]) { g.fillStyle = "rgba(24,10,6,.6)"; g.fillRect(0, sh * v - 9, sw, 18); }
    const foot = g.createLinearGradient(0, sh * 0.7, 0, sh); foot.addColorStop(0, "rgba(16,5,3,0)"); foot.addColorStop(1, "rgba(16,5,3,.42)"); g.fillStyle = foot; g.fillRect(0, 0, sw, sh);
    // Drawn out to the cloth's own edges a line at a time, and its foot and leeches frayed.
    const { u, pad, ...size } = sailSize(S, px), c = canvasOf(size.w, size.h), o = c.getContext("2d");
    for (let y = 0; y < c.height; y++) { const v = clamp((y / u - pad) / (S.top - S.foot), 0, 1), w = breadthOf(S, v) * u + 1.5; o.drawImage(s, 0, min(s.height - 1, v * s.height), s.width, 1, c.width / 2 - w, y, 2 * w, 1.4); }
    o.globalCompositeOperation = "destination-out";
    const nick = (f, v, r) => { hang(S, f, v, V); const x = V[0] * u + c.width / 2, y = (S.top + pad - V[1]) * u; o.beginPath(); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, d = r * (S.k || 1) * u * (0.4 + 0.8 * rand()); o.lineTo(x + cos(a) * d * 0.7, y + sin(a) * d * 1.3); } o.fill(); };
    for (let i = 0; i < 26; i++) nick((i + rand()) / 26, 1, 0.1 + 0.32 * rand() * rand()); for (const f of [0, 1]) for (let i = 0; i < 12; i++) nick(f, (i + rand()) / 12, 0.08 + 0.2 * rand());
    return c;
  };
  // A round shield, its middle painted by `mark(g, m)` about (m, m): the rune star unless told otherwise.
  const paintShield = (mark = (g, m) => star(g, m, m, m * 0.62, 5.6, rgba(ORANGE), 3)) => {
    const n = 288, c = canvasOf(n, n), g = c.getContext("2d"), rand = mulberry32(88), m = n / 2;
    g.fillStyle = "#141214"; g.fillRect(0, 0, n, n);
    const q = g.createRadialGradient(m * 0.8, m * 0.75, 4, m, m, m); q.addColorStop(0, "#37302c"); q.addColorStop(1, "#1b1716"); g.fillStyle = q; g.beginPath(); g.arc(m, m, m * 0.98, 0, TAU); g.fill();
    // Its boards and their cracks.
    for (let i = 1; i < 7; i++) line(g, [[n * i / 7, 0], [n * i / 7 + (rand() - 0.5) * 6, n]], 1.6, "rgba(6,5,5,.75)");
    for (let i = 0; i < 90; i++) line(g, [[rand() * n, rand() * n], [0, 0]].map((p, j, a) => j ? [a[0][0] + (rand() - 0.5) * 5, a[0][1] + 10 + rand() * 40] : p), 0.8, rand() < 0.5 ? "rgba(5,4,4,.5)" : "rgba(104,84,70,.18)");
    // Iron round it, the knotwork let into the iron, and its studs.
    g.lineWidth = m * 0.27; g.strokeStyle = "#1a181a"; g.beginPath(); g.arc(m, m, m * 0.84, 0, TAU); g.stroke();
    plait(g, (t, e) => { const a = t * TAU, d = m * (0.82 + e * 0.082); return [m + cos(a) * d, m + sin(a) * d]; }, 40, 3.6, rgba(ORANGE), "#1a181a");
    for (const [r, w, ink] of [[0.955, 0.08, "#3b3b40"], [0.99, 0.03, "#5d5c60"], [0.705, 0.028, "#0b0a0b"], [0.685, 0.018, "#4a4646"]]) { g.lineWidth = m * w; g.strokeStyle = ink; g.beginPath(); g.arc(m, m, m * r, 0, TAU); g.stroke(); }
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * TAU, x = m + cos(a) * m * 0.83, y = m + sin(a) * m * 0.83; g.fillStyle = "#0d0c0d"; g.beginPath(); g.arc(x, y, 8, 0, TAU); g.fill(); g.fillStyle = "#77757a"; g.beginPath(); g.arc(x - 1, y - 1, 5.4, 0, TAU); g.fill(); }
    mark(g, m); specks(g, n, n, rand, 70, 1.5, "#1d1917");
    return { canvas: c, rect: [-2.3, -2.3, 4.6, 4.6] };
  };
  // The front of the dragon's neck: rows of scales, lit down the middle.
  const BELLY = [-2.6, -4, 5.2, 30];
  const paintBelly = () => {
    const px = 40, [, y0, w, h] = BELLY, c = canvasOf(w * px, h * px), g = c.getContext("2d"), rand = mulberry32(19);
    g.fillStyle = "#1d1310"; g.fillRect(0, 0, c.width, c.height);
    for (let j = h * 1.55; j >= -1; j--) for (let i = -4; i <= 4; i++) {
      const x = c.width / 2 + (i + (j & 1) * 0.5) * 0.82 * px, y = j * px / 1.55, r = 0.56 * px, v = clamp(1 - abs(i + (j & 1) * 0.5) / 4.6, 0, 1), high = clamp(1 - y / c.height, 0, 1), q = g.createLinearGradient(0, y - r, 0, y + r * 1.4), t = (0.45 + 0.55 * high) * (0.72 + 0.35 * rand()) * (0.55 + 0.5 * v);
      q.addColorStop(0, rgba([90 * t, 28 * t, 8 * t].map(round))); q.addColorStop(0.6, rgba([232 * t, 98 * t, 22 * t].map(round))); q.addColorStop(1, rgba([255 * t, 160 * t, 62 * t].map(round)));
      g.fillStyle = q; g.beginPath(); g.moveTo(x - r, y - r); g.quadraticCurveTo(x - r, y + r * 0.7, x, y + r * 1.35); g.quadraticCurveTo(x + r, y + r * 0.7, x + r, y - r); g.fill(); g.lineWidth = 2.6; g.strokeStyle = "rgba(20,9,6,.9)"; g.stroke();
    }
    return c;
  };

  // ---------- her shape ----------
  const half = L.longshipHalf, sheer = L.longshipSheer, OUT = 0.3, NS = 9, LAP = 0.13, BILGE = [0, 0.03, 0.1, 0.24, 0.45, 0.7, 1];
  const keel = (a) => -3.2 * (1 - pow(min(1, abs(a) / W.bow), 3));
  // Where her rail dips to let a gun look out over it (`PLANS[kind].guns`).
  const railOf = (P) => { const G = W.guns[P.guns], w = 0.42 + 0.24 * G.size; return { at: G.at.flatMap((a) => [a - w - 0.03, a - w, a + w, a + w + 0.03]), rail: (a) => sheer(a) - (G.at.some((p) => abs(a - p) <= w + 0.01) ? 0.68 : 0) }; };
  const width = (a, y) => half(a) * min(1, pow(max(0, (y - keel(a)) / (3 - keel(a))), 0.5));
  const side = (a, y) => width(clamp(a, -W.bow, W.bow), y + 0.3) + OUT;
  // Her side's paint, one sheet for both, seen with the bow to the right: `HULL` its rectangle, (along, up).
  const HULL = [-51.2, -3.8, 102.4, 21.4];
  const paintHull = () => {
    const c = canvasOf(2560, 536), g = c.getContext("2d"), w = c.width, h = c.height, px = w / HULL[2], py = h / HULL[3], rand = mulberry32(3141), X = (a) => (a - HULL[0]) * px, Y = (y) => h - (y - HULL[1]) * py;
    const row = (a, j) => 0.4 + (sheer(a) - 0.4) * j / NS;
    g.fillStyle = rgba(WOOD); g.fillRect(0, 0, w, h);
    // Black planks, no two of a shade, their grain running with them, their butts and nails.
    const lie = (a0, a1, j0, j1) => { g.beginPath(); for (let i = 0; i <= 24; i++) { const a = lerp(a0, a1, i / 24); g.lineTo(X(a), Y(j0 < 0 ? lerp(-3.8, 0.4, (j0 + 5) / 5) : row(a, j0))); } for (let i = 24; i >= 0; i--) { const a = lerp(a0, a1, i / 24); g.lineTo(X(a), Y(j1 <= 0 ? lerp(-3.8, 0.4, (j1 + 5) / 5) : row(a, j1))); } g.closePath(); };
    for (let j = -5; j < NS; j++) for (let a = -52 - rand() * 8; a < 52;) {
      const l = 9 + rand() * 9, t = 0.62 + rand() * 0.62; g.save(); lie(a, a + l, j, j + 1); g.fillStyle = rgba(WOOD.map((q) => round(q * t))); g.fill(); g.clip();
      for (let i = 0; i < 16; i++) { const at = rand(), lit = rand() < 0.4; line(g, Array.from({ length: 13 }, (_, q) => { const b = a + l * q / 12, y0 = j < 0 ? lerp(-3.8, 0.4, (j + at + 5) / 5) : row(b, j + at); return [X(b), Y(y0) + sin(b * 1.7 + i) * 0.8]; }), 0.7 + rand(), lit ? `rgba(128,98,78,${0.2 * rand()})` : `rgba(4,3,3,${0.5 * rand()})`); }
      g.restore(); lie(a, a + l, j, j + 1); g.lineWidth = 1.4; g.strokeStyle = "rgba(4,3,3,.6)"; g.stroke();
      if (j >= 0) for (const e of [0.35, l - 0.35]) for (const q of [0.3, 0.7]) { g.fillStyle = "rgba(122,112,106,.7)"; g.beginPath(); g.arc(X(a + e), Y(row(a + e, j + q)), 1.5, 0, TAU); g.fill(); }
      a += l;
    }
    const paint = rgba(ORANGE), gap = rgba([20, 16, 15]);
    // A line along her at the height `f(a)`, and a band of plait or runes about it, `d` either side.
    const run = (a0, a1, f, wide, ink = paint) => line(g, Array.from({ length: 61 }, (_, i) => { const a = lerp(a0, a1, i / 60); return [X(a), Y(f(a))]; }), wide, ink);
    const on = (a0, a1, f, d) => (t, e) => { const a = lerp(a0, a1, t); return [X(a), Y(f(a) + e * d(a))]; };
    // Under her gunwale, all her length; and two rows of runes above the water, as far as her bows' panels.
    const under = (a) => sheer(a) - 0.5;
    plait(g, on(-49, 49, under, () => 0.34), 120, 3, paint, gap);
    for (const s of [-0.44, 0.44]) run(-49, 49, (a) => under(a) + s, 1.8);
    for (const [j, a0, a1, n] of [[2.5, -30, 22, 64], [4.5, -31, 26, 70]]) { runes(g, on(a0, a1, (a) => row(a, j), () => 0.2), n, 2.4, rgba(ORANGE, 0.86), rand); run(a0 - 1, a1 + 1, (a) => row(a, j + 0.42), 1.5, rgba(ORANGE, 0.7)); run(a0 - 1, a1 + 1, (a) => row(a, j - 0.42), 1.5, rgba(ORANGE, 0.7)); }
    // The long panels at each end: one sweeping up under the rail to the stem, one down across her planks under it, and
    // the small one abaft that, as the picture has them.
    for (const s of [1, -1]) {
      const A = (a) => s * a, wedge = (a0, a1, lo, hi) => { const n = 30, L0 = Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [X(A(a)), Y(lo(a))]; }), H0 = Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a1, a0, i / n); return [X(A(a)), Y(hi(a))]; }); g.fillStyle = gap; g.beginPath(); for (const p of [...L0, ...H0]) g.lineTo(p[0], p[1]); g.fill(); line(g, [...L0, ...H0], 6.4, paint, true); };
      const hi = (a) => sheer(a) - 1.35 - 0.02 * (a - 28), lo = (a) => hi(a) - (0.5 + 2.7 * sin(PI * clamp((a - 27) / 25, 0, 1)));
      wedge(27, 49.4, lo, hi);
      plait(g, (t, e) => { const a = lerp(29.5, 48, t), m = (lo(a) + hi(a)) / 2, d = (hi(a) - lo(a)) / 2 * 0.62; return [X(A(a)), Y(m + e * d)]; }, 11, 5, paint, gap);
      // The one that leans: from low by the water up toward the stem.
      const lean = (t, e) => { const a = lerp(31.5, 47, t) + e * 1.35 * (0.6 + 0.4 * t), y = lerp(0.1, 9.2, pow(t, 1.25)) - e * 0.8; return [X(A(a)), Y(y)]; };
      const ring = [...Array.from({ length: 21 }, (_, i) => lean(i / 20, 1)), ...Array.from({ length: 21 }, (_, i) => lean(1.12 - i / 20 * 1.12, -1))];
      g.fillStyle = gap; g.beginPath(); for (const p of ring) g.lineTo(p[0], p[1]); g.fill(); line(g, ring, 6.4, paint, true);
      plait(g, (t, e) => lean(0.06 + t * 0.9, e * 0.62), 8, 5, paint, gap);
      const small = (t, e) => { const a = lerp(28.5, 36.2, t) + e * 0.8, y = lerp(1.1, 5.1, t) - e * 0.42; return [X(A(a)), Y(y)]; }, sr = [small(0, 0), small(0.6, 1), small(1.08, 0.7), small(0.85, -1), small(0.3, -0.8)];
      g.fillStyle = gap; g.beginPath(); for (const p of sr) g.lineTo(p[0], p[1]); g.fill(); line(g, sr, 4.6, paint, true); runes(g, (t, e) => small(0.22 + t * 0.6, e * 0.5), 4, 3.2, paint, rand);
    }
    // Paint worn off, wet and weed toward the water, soot under the rail.
    specks(g, w, h, rand, 900, 1.9, rgba([26, 21, 19]));
    const wet = g.createLinearGradient(0, Y(2.6), 0, Y(-1.4)); wet.addColorStop(0, "rgba(5,7,9,0)"); wet.addColorStop(1, "rgba(5,9,11,.78)"); g.fillStyle = wet; g.fillRect(0, 0, w, h);
    return c;
  };
  const surfaceOf = (P, back, flip = false) => pictured(P, flip ? [-P.rect[0], P.rect[1], -P.rect[2], P.rect[3]] : P.rect, back);
  // ---------- the dragon ----------
  const bytes = (s) => { const t = atob(s), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out.buffer; };
  const hideImage = cached(() => { const image = new Image(); image.src = DATA.side.src; return image; });
  // The hide as the picture has it, black until the picture is read, in a tint.
  const paintHide = (tint) => {
    const image = hideImage(), P = picture(DATA.side.rect, () => {
      const c = canvasOf(784, 1296), g = c.getContext("2d", { willReadFrequently: true });
      g.fillStyle = "#1c1715"; g.fillRect(0, 0, c.width, c.height);
      if (image.complete && image.naturalWidth) { g.drawImage(image, 0, 0, c.width, c.height); if (tint) recolour(g, c, tint.hide); }
      return c;
    });
    if (!image.complete) image.addEventListener("load", () => { P.version++; }, { once: true });
    return P;
  };
  // The bake's points and faces; "tiny", for a view from off, is its lesser size with its points gathered `CELL` apart.
  const CELL = 1.05;
  const meshOf = (size) => {
    const M = DATA.mesh[size === "tiny" ? "far" : size], v = new Int16Array(bytes(M.v)), f = new Uint16Array(bytes(M.f)), P = Float64Array.from(v, (q) => q / 500);
    if (size !== "tiny") return { P, f };
    const cells = new Map(), to = new Uint16Array(M.n), sum = [];
    for (let i = 0; i < M.n; i++) { const key = [0, 1, 2].map((k) => round(P[i * 3 + k] / CELL)).join(); if (!cells.has(key)) { cells.set(key, sum.length); sum.push([0, 0, 0, 0]); } const q = sum[to[i] = cells.get(key)]; for (let k = 0; k < 3; k++) q[k] += P[i * 3 + k]; q[3]++; }
    const F = []; for (let i = 0; i < f.length; i += 3) { const a = to[f[i]], b = to[f[i + 1]], c = to[f[i + 2]]; if (a !== b && b !== c && a !== c) F.push(a, b, c); }
    return { P: Float64Array.from(sum.flatMap((q) => [q[0] / q[3], q[1] / q[3], q[2] / q[3]])), f: Uint16Array.from(F) };
  };
  const LIPS = [[590, 430], [640, 398], [700, 362], [800, 342], [960, 308], [1120, 322], [1120, 372], [960, 368], [800, 402], [700, 440], [650, 500], [680, 560], [760, 650], [830, 712], [955, 742], [955, 794], [820, 772], [760, 730], [690, 668], [620, 604], [570, 540]];
  // A baked size of it cut up by the way each face looks: its two sides under the picture, its front under the painted
  // scales, and the rest (its crown, its back, the roof and floor of its mouth) in plain colours.
  const dragonOf = (size) => {
    const { P, f } = meshOf(size), n = P.length / 3, N = new Float32Array(n * 3), F = f.length / 3, FN = new Float32Array(F * 3);
    for (let i = 0; i < F; i++) {
      const a = f[i * 3] * 3, b = f[i * 3 + 1] * 3, c = f[i * 3 + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = hypot(x, y, z) || 1;
      FN[i * 3] = x / l; FN[i * 3 + 1] = y / l; FN[i * 3 + 2] = z / l;
      for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; }
    }
    for (let i = 0; i < n; i++) { const l = hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) N[i * 3 + k] /= l; }
    // Which way the bake wound its faces: the snout's front looks ahead.
    let out = 0; for (let i = 0; i < F; i++) out += FN[i * 3] * P[f[i * 3] * 3]; if (out < 0) { for (let i = 0; i < FN.length; i++) FN[i] = -FN[i]; for (let i = 0; i < N.length; i++) N[i] = -N[i]; }
    const cut = (yaw, pick, inkOf) => {
      const g = geometry(), at = new Int32Array(n).fill(-1), normals = [], c = cos(yaw), s = sin(yaw);
      for (let i = 0; i < F; i++) {
        if (!pick(i)) continue;
        const ids = [0, 1, 2].map((k) => { const q = f[i * 3 + k]; if (at[q] < 0) { const x = P[q * 3], y = P[q * 3 + 1], z = P[q * 3 + 2], nx = N[q * 3], nz = N[q * 3 + 2]; at[q] = pushVert(g, x * c - z * s, y, x * s + z * c); normals.push(nx * c - nz * s, N[q * 3 + 1], nx * s + nz * c); } return at[q]; });
        const [rgb, em] = inkOf(i); face(g, out < 0 ? ids.reverse() : ids, rgb, { emissive: em });
      }
      g.smooth = true; g.normals = new Float32Array(normals); return g;
    };
    const mid = (i, k) => (P[f[i * 3] * 3 + k] + P[f[i * 3 + 1] * 3 + k] + P[f[i * 3 + 2] * 3 + k]) / 3;
    // Which way the skin about a face looks, over its corners' own normals, so no lone face is cut out of its neighbours.
    const look = (i, k) => (N[f[i * 3] * 3 + k] + N[f[i * 3 + 1] * 3 + k] + N[f[i * 3 + 2] * 3 + k]) / 3;
    // The mouth: the roof and floor of it, inside the line of its lips as the picture has them (`LIPS`, `H`'s points).
    const mouth = (i) => { const x = ((mid(i, 2) - 54) / 0.035 + 252) * 2.6, y = (940 - mid(i, 1) / 0.035) * 2.6; let on = false; for (let k = 0, q = LIPS.length - 1; k < LIPS.length; q = k++) { const [ax, ay] = LIPS[k], [bx, by] = LIPS[q]; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) on = !on; } return on; };
    const kind = Array.from({ length: F }, (_, i) => { const nx = look(i, 0), nz = look(i, 2), y = mid(i, 1); return mouth(i) ? 3 : abs(nx) > (mid(i, 2) > 56.5 ? 0.1 : 0.4) ? (nx > 0 ? 1 : 0) : nz > 0.2 && y < 23.6 ? 2 : 3; });
    const white = [255, 255, 255], lit = [white, size === "near" ? 0.2 : 0.24];
    const plainInk = (i) => {
      const z = mid(i, 2), y = mid(i, 1);
      if (mouth(i)) { const t = clamp((z - 49.4) / 8.5, 0, 1); const q = 0.74 + 0.26 * pow(abs(sin(z * 3.4 + y * 1.1)), 0.6); return [[lerp(255, 104, t) * q, lerp(138, 26, t) * q * q, lerp(34, 9, t) * q * q].map(round), lerp(0.92, 0.26, t)]; }
      if (z > 58.2 && look(i, 2) > 0.35) return [[72, 40, 24], 0.06];
      const q = 0.82 + 0.3 * abs(sin(y * 3.1 + z * 2.3)); return [[46 * q, 36 * q, 31 * q].map(round), 0.03];
    };
    const sides = [0, 1].map((p) => { const yaw = p ? PI / 2 : -PI / 2, g = cut(yaw, (i) => kind[i] === p, () => lit); return { geometry: noShadow(g), yaw, paint: "hide", back: [28, 23, 21], flip: p === 1 }; });
    const front = cut(0, (i) => kind[i] === 2, () => [white, 0.14]);
    return [...sides, { geometry: noShadow(front), yaw: 0, paint: "belly", back: [28, 18, 14] }, { geometry: cut(0, (i) => kind[i] === 3, plainInk), yaw: 0, dragon: true }];
  };
  // A point of the picture's head as it was measured, in her frame: [along, up]; and `K2` of those points to a unit.
  const H = (x, y) => [54 + (1340 + x / 2.6 - 1592) * 0.035, (960 - 20 - y / 2.6) * 0.035], K2 = 0.035 / 2.6;
  // A horn, spine or tooth through `pts` ([x, along, up]), `r` thick at each, from `base` to `tip` in colour.
  const horn = (pts, r, base, tip, sides = 7, flat = 1) => {
    const g = geometry(), A = hexToRgb(base), B = hexToRgb(tip), n = pts.length, rings = [];
    for (let i = 0; i < n; i++) {
      const a = pts[max(0, i - 1)], b = pts[min(n - 1, i + 1)]; let dx = b[0] - a[0], dy = b[2] - a[2], dz = b[1] - a[1]; const l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      // Across it, level and out to the side; and up from that.
      let ux = 1 - dx * dx, uy = -dx * dy, uz = -dx * dz; const ul = hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul; const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux;
      rings.push(Array.from({ length: sides }, (_, k) => { const an = k / sides * TAU, c = cos(an) * r[i] * flat, s = sin(an) * r[i]; return pushVert(g, pts[i][0] + ux * c + wx * s, pts[i][2] + uy * c + wy * s, pts[i][1] + uz * c + wz * s); }));
    }
    for (let i = 0; i < n - 1; i++) { const t = pow((i + 0.5) / (n - 1), 2.2), rgb = A.map((q, k) => round(lerp(q, B[k], t))); for (let k = 0; k < sides; k++) { const p = pts[i], q = [rings[i][k], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k]], an = (k + 0.5) / sides * TAU; faceN(g, q, [g.verts[q[0] * 3] + g.verts[q[1] * 3] - 2 * p[0] + cos(an) * 1e-4, g.verts[q[0] * 3 + 1] + g.verts[q[1] * 3 + 1] - 2 * p[2], g.verts[q[0] * 3 + 2] + g.verts[q[1] * 3 + 2] - 2 * p[1]], rgb, 0.05 + 0.34 * t); } }
    return g;
  };
  // Points along a curve through what is given.
  const bend = (pts, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * (pts.length - 1), k = min(pts.length - 2, floor(t)), u = t - k, a = pts[max(0, k - 1)], b = pts[k], c = pts[k + 1], d = pts[min(pts.length - 1, k + 2)]; return b.map((_, q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * u * u * u)); });
  // Its horns, ears, frill, spines and teeth, all apart from the sculpt so they stay sharp: `list` gets them, fewer sides
  // to each for a far view.
  const crown = (list, near) => {
    const HORN = "#141012", TIP = "#d8662a", BONE = "#3a1c10", FANG = "#ffa850", n = near ? 7 : 4, q = near ? 6 : 4;
    const grow = (pts, r0, r1, a = HORN, b = TIP, flat = 1) => { const P = bend(pts.map(([x, hx, hy]) => { const [z, y] = H(hx, hy); return [x * K2, z, y]; }), n); list.push(horn(P, P.map((_, i) => max(0.012, lerp(r0, r1, pow(i / n, 0.85)) * (near && i & 1 && i < n * 0.7 ? 0.88 : 1) * K2)), a, b, q, flat)); };
    for (const s of [1, -1]) {
      grow([[s * 88, 545, 232], [s * 122, 440, 226], [s * 168, 350, 148], [s * 190, 286, 28]], 50, 2);
      grow([[s * 50, 610, 196], [s * 70, 568, 132], [s * 84, 524, 48]], 36, 2);
      grow([[s * 118, 350, 330], [s * 178, 240, 332], [s * 224, 120, 288], [s * 250, 46, 208]], 40, 2);
      grow([[s * 146, 440, 384], [s * 190, 370, 372], [s * 214, 284, 408]], 25, 2); grow([[s * 150, 452, 494], [s * 196, 360, 482], [s * 218, 244, 494]], 27, 2);
      grow([[s * 140, 462, 560], [s * 186, 380, 580], [s * 204, 278, 606]], 25, 2); grow([[s * 118, 536, 600], [s * 150, 480, 632], [s * 162, 408, 676]], 26, 2, HORN, "#e07a2a");
      grow([[s * 88, 580, 690], [s * 98, 548, 748], [s * 92, 508, 808]], 26, 2, HORN, "#e07a2a"); grow([[s * 60, 950, 222], [s * 66, 912, 200], [s * 70, 868, 176]], 17, 2); grow([[s * 118, 780, 226], [s * 128, 742, 196], [s * 132, 702, 154]], 15, 2);
      grow([[s * 70, 800, 812], [s * 82, 766, 838], [s * 86, 722, 858]], 17, 2); grow([[s * 60, 880, 806], [s * 66, 898, 850], [s * 66, 906, 912]], 15, 2, HORN, FANG);
      // The teeth, small and great, above and below.
      for (const [x, hx, hy, len, r, lean] of [[112, 756, 372, 74, 14, 6], [104, 800, 368, 74, 14, 4], [98, 842, 360, 76, 14, 2], [96, 884, 352, 66, 13, 0], [98, 922, 344, 62, 12, 0], [104, 966, 336, 132, 22, -4], [96, 1014, 338, 84, 14, 0], [78, 1066, 346, 112, 19, -6], [34, 1096, 344, 66, 12, 0]]) grow([[s * x, hx, hy - 16], [s * x * 0.98, hx + lean * 0.3, hy + len * 0.5], [s * x * 0.92, hx + lean - 5, hy + len]], r, 1, BONE, FANG);
      for (const [x, hx, hy, len, r] of [[104, 706, 640, 56, 12], [98, 748, 684, 66, 13], [92, 790, 722, 72, 13], [86, 832, 752, 118, 19], [76, 880, 762, 96, 16], [50, 924, 776, 92, 16]]) grow([[s * x, hx, hy + 14], [s * x, hx + 6, hy - len * 0.5], [s * x * 0.94, hx + 18, hy - len]], r, 1, BONE, FANG);
    }
    grow([[0, 846, 806], [0, 852, 900], [0, 846, 998]], 34, 2, HORN, FANG); grow([[0, 1036, 214], [0, 1018, 190], [0, 1002, 176]], 20, 2);
    // The spines down its neck, each a blade.
    for (const [a, b, c, d, e, f, r] of [[330, 318, 268, 322, 206, 372, 40], [290, 400, 240, 432, 196, 470, 36], [262, 478, 160, 512, 50, 520, 40], [232, 580, 176, 640, 130, 694, 40], [208, 680, 130, 760, 52, 814, 44], [198, 790, 160, 850, 132, 898, 38], [202, 890, 152, 970, 88, 1034, 46], [216, 1000, 190, 1066, 150, 1120, 40], [250, 1110, 224, 1172, 196, 1220, 36]]) grow([[0, a + 26, b - 8], [0, c, d], [0, e, f]], r, 2, "#241d1a", "#c2591e", 0.34);
    return list;
  };
  // ---------- all of her ----------
  const AT = []; for (let a = -50; a < -44; a += 0.75) AT.push(a); for (let a = -44; a <= 44; a += 2.2) AT.push(a); for (let a = 44.75; a <= 50.01; a += 0.75) AT.push(a);
  const FEW = [-50, -47.5, -44, -38, -31, -22, -11, 0, 11, 22, 31, 38, 44, 47.5, 50], WHITE = [255, 255, 255];
  const byAlong = (list) => list.sort((p, q) => p - q);
  // Her two sides under her paint: a bilge, then nine lapped strakes from stem to stern, cut down where a gun looks out.
  const sidesOf = (PLAN) => {
    const { at, rail } = railOf(PLAN), cuts = byAlong([...AT.filter((a) => !at.some((p) => abs(p - a) < 0.2)), ...at]);
    return [1, -1].map((s) => {
      const g = geometry(), cols = cuts.map((a) => { const kl = keel(a), sh = sheer(a), top = rail(a), v = (y, out = 0) => { y = min(y, top); return pushVert(g, -s * a, y, side(a, y) + out); }, b = BILGE.map((t) => v(lerp(kl, 0.4, t))), st = Array.from({ length: NS }, (_, j) => [v(0.4 + (sh - 0.4) * j / NS, LAP), v(0.4 + (sh - 0.4) * (j + 1) / NS)]); return [b, st]; });
      for (let i = 0; i < cuts.length - 1; i++) {
        const [A, As] = cols[i], [B, Bs] = cols[i + 1];
        for (let j = 0; j < BILGE.length - 1; j++) faceN(g, [A[j], B[j], B[j + 1], A[j + 1]], [0, -0.4, 1], WHITE, 0.05);
        for (let j = 0; j < NS; j++) { faceN(g, [As[j][0], Bs[j][0], Bs[j][1], As[j][1]], [0, 0, 1], WHITE, 0.1); const lo = j ? [As[j - 1][1], Bs[j - 1][1]] : [A[6], B[6]]; faceN(g, [lo[0], lo[1], Bs[j][0], As[j][0]], [0, -1, 0], [90, 90, 90]); }
      }
      return { geometry: g, yaw: s * PI / 2, paint: "hull", back: [28, 24, 22], flip: s > 0 };
    });
  };
  // And as a view from off has them: a bilge and three broad strakes.
  const sidesFar = () => [1, -1].map((s) => {
    const g = geometry(), cols = FEW.map((a) => { const kl = keel(a), sh = sheer(a); return [kl, lerp(kl, 0.4, 0.3), 0.4, lerp(0.4, sh, 0.35), lerp(0.4, sh, 0.7), sh].map((y) => pushVert(g, -s * a, y, side(a, y))); });
    for (let i = 0; i < cols.length - 1; i++) for (let j = 0; j < 5; j++) faceN(g, [cols[i][j], cols[i + 1][j], cols[i + 1][j + 1], cols[i][j + 1]], [0, 0, 1], WHITE, 0.09);
    return { geometry: noShadow(g), yaw: s * PI / 2, paint: "hull", back: [28, 24, 22], flip: s > 0 };
  });
  const stemPost = () => { const g = geometry(), rgb = hexToRgb("#1a1614"); for (const s of [1, -1]) quadN(g, [[s * 0.3, -1.4, 49.6], [s * 0.3, 14.4, 49.6], [s * 0.3, 14.4, 51.3], [s * 0.3, -1.4, 50.7]], [s, 0, 0], rgb); return g; };
  // The rest of a ship but her dragons and sails, near: her hull's timber, her shields and bowls, her rig, and her fittings.
  const SHIELD = cached(() => { const g = turnedX(turn([[0, 0.34], [1.55, 0.28], [1.62, 0.36], [2.08, 0.3], [2.27, 0.14], [2.27, -0.06], [0, -0.06]].reverse(), 20, "#ffffff"), PI / 2); for (const f of g.faces) f.emissive = 0.1; g.smooth = true; return g; });
  const bodyOf = (PLAN) => {
    const round_ = [], flat = [], rigR = [], rigF = [], fine = [], fineF = [], { at: dips, rail } = railOf(PLAN), cuts = byAlong([...AT.filter((a) => !dips.some((p) => abs(p - a) < 0.2)), ...dips]);

    // Her keel, bow to stern, her stem post behind the dragon's neck, and a wale along each side.
    flat.push(stemPost());
    round_.push(cord(Array.from({ length: 41 }, (_, i) => { const a = lerp(-50, 50, i / 40); return [0, keel(a) - 0.1, a]; }), 0.42, TIMBER, 6));
    for (const s of [1, -1]) for (const [j, r] of [[1, 0.17], [6, 0.13]]) round_.push(cord(AT.filter((_, i) => !(i & 1)).map((a) => { const y = 0.4 + (sheer(a) - 0.4) * j / NS; return [s * (side(a, y) + 0.1), y, a]; }), r, "#1a1614", 5));
    // ---- Aboard her: bulwarks, the deck and the raised ends, all where the longship's are; and her gunwale.
    for (const s of [1, -1]) {
      const g = geometry(), rgb = hexToRgb("#241e1a"), cap = geometry(); let was = null, rim = null;
      for (const a of cuts) { const sh = rail(a), x = side(a, sh), lo = abs(a) > W.ends ? sh - 0.4 : W.deck - 0.1, now = [pushVert(g, s * max(0.02, x - 0.75), lo, a), pushVert(g, s * max(0.02, x - 0.75), sh, a)], ring = [[0.24, -0.2], [0.26, 0.2], [0.12, 0.34], [-0.72, 0.34], [-0.9, 0.2], [-0.9, -0.2]].map(([dx, dy]) => pushVert(cap, s * max(0.03, x + dx), sh + dy, a)); if (was) { faceN(g, [was[0], now[0], now[1], was[1]], [-s, 0, 0], rgb); for (let q = 0; q < 5; q++) faceN(cap, [rim[q], rim[q + 1], ring[q + 1], ring[q]], [[s, 0, 0], [s, 1, 0], [0, 1, 0], [-s, 1, 0], [-s, 0, 0]][q], tone(q === 2 ? "#3a3029" : TIMBER, 1)); } was = now; rim = ring; }
      flat.push(g, cap);
    }
    {
      const g = geometry(), P = 14, rand = mulberry32(52), shade = Array.from({ length: P }, () => 0.8 + 0.4 * rand());
      const lay = (a0, a1, y) => { const n = max(2, round((a1 - a0) / 2)); for (let i = 0; i < n; i++) { const za = lerp(a0, a1, i / n), zb = lerp(a0, a1, (i + 1) / n), ya = y(za), yb = y(zb), wa = max(0.05, side(za, ya) - 0.6), wb = max(0.05, side(zb, yb) - 0.6); for (let p = 0; p < P; p++) { const u = 2 * p / P - 1, w = 2 * (p + 1) / P - 1; quadN(g, [[u * wa, ya, za], [w * wa, ya, za], [w * wb, yb, zb], [u * wb, yb, zb]], [0, 1, 0], tone("#4a3b2e", shade[p] * (0.92 + 0.16 * rand()))); } } };
      lay(-W.ends, W.ends, () => W.deck); lay(W.ends, 49.8, (a) => sheer(a) - 0.02); lay(-49.8, -W.ends, (a) => sheer(a) - 0.02);
      flat.push(g);
      for (const s of [1, -1]) { const w = side(W.ends, sheer(W.ends)) - 0.6, y1 = sheer(W.ends); flat.push(box({ w: 2 * w, h: y1 - W.deck, d: 0.2, color: TIMBER_L, offset: { x: 0, y: (y1 + W.deck) / 2, z: s * W.ends } }), box({ w: 2 * w, h: 0.3, d: 0.36, color: PAINT, offset: { x: 0, y: y1 - 0.2, z: s * (W.ends - 0.08) } })); for (let k = -3; k <= 3; k++) flat.push(box({ w: 0.24, h: y1 - W.deck, d: 0.2, color: TIMBER, offset: { x: k * w / 3.4, y: (y1 + W.deck) / 2, z: s * (W.ends - 0.14) } })); }
    }
    // The house aft, its roof and its lit door.
    {
      const Z = W.house, y1 = 5.4, m = (Z.z0 + Z.z1) / 2, d = Z.z1 - Z.z0; flat.push(box({ w: 8, h: y1 - W.deck, d: d - 0.8, color: TIMBER_L, offset: { x: 0, y: (W.deck + y1) / 2, z: m } }));
      for (const s of [1, -1]) {
        const g = geometry(); quadN(g, [[s * 4.7, y1 - 0.15, Z.z0], [s * 4.7, y1 - 0.15, Z.z1], [0, Z.top, Z.z1], [0, Z.top, Z.z0]], [s, 2, 0], hexToRgb("#1b1716")); flat.push(g);
        for (let k = 0; k < 6; k++) { const t = (k + 0.5) / 6; flat.push(beam(s * lerp(4.7, 0, t), lerp(y1 - 0.12, Z.top + 0.03, t), Z.z0, s * lerp(4.7, 0, t), lerp(y1 - 0.12, Z.top + 0.03, t), Z.z1, 0.14, k & 1 ? "#2a2320" : "#221c1a")); }
        for (const z of [Z.z0 - 0.1, Z.z1 + 0.1]) flat.push(beam(s * 4.9, y1 - 0.3, z, -s * 1.1, Z.top + 1.2, z, 0.3, "#4a2415")); for (const z of [Z.z0 + 0.4, Z.z1 - 0.4]) flat.push(bevelBox({ w: 0.5, h: y1 - W.deck, d: 0.5, color: TIMBER, bevel: 0.08, offset: { x: s * 4, y: (W.deck + y1) / 2, z } }));
        const gable = geometry(); for (const [z, n] of [[Z.z0 + 0.4, -1], [Z.z1 - 0.4, 1]]) quadN(gable, [[-4, y1, z], [4, y1, z], [0, Z.top - 0.1, z], [0, Z.top - 0.1, z]], [0, 0, n], hexToRgb(TIMBER_L)); if (s > 0) flat.push(gable);
        flat.push(box({ w: 0.3, h: 2.3, d: 0.3, color: PAINT, offset: { x: s * 0.95, y: W.deck + 1.15, z: Z.z1 - 0.3 } }));
      }
      flat.push(box({ w: 1.6, h: 2, d: 0.14, color: GLOW, emissive: 0.85, offset: { x: 0, y: W.deck + 1, z: Z.z1 - 0.36 } }), box({ w: 2.4, h: 0.3, d: 0.3, color: PAINT, offset: { x: 0, y: W.deck + 2.35, z: Z.z1 - 0.3 } }));
    }
    // ---- Along her sides: her oars, her fire bowls on their brackets, a boss on every second shield.
    const bowls = [], shields = [];
    for (const s of [1, -1]) {
      for (let k = 0; k < PLAN.oars.n; k++) {
        const q0 = PLAN.oars.k, a = PLAN.oars.from + k * PLAN.oars.step, x0 = s * (side(a, 1.7) - 0.4), x1 = x0 + s * 4.2, a1 = a - 4.4, at = (t) => [lerp(x0, x1, t), lerp(2.1, -0.9, t), lerp(a, a1, t)];
        round_.push(cord([at(0), at(0.62), at(0.7)], [0.2 * q0, 0.18 * q0, 0.15 * q0], "#5a4130", 6)); const g = geometry(), p = at(0.66), e = at(1.12), w = 0.42 * q0;
        for (const n of [1, -1]) quadN(g, [[p[0], p[1], p[2] - 0.12], [lerp(p[0], e[0], 0.4), lerp(p[1], e[1], 0.4) + n * 0.09, lerp(p[2], e[2], 0.4) - w], [e[0], e[1], e[2] - w * 0.8], [e[0], e[1], e[2] + w * 0.8]], [0, n, 0], hexToRgb("#6b4c36")), quadN(g, [[p[0], p[1], p[2] - 0.12], [e[0], e[1], e[2] + w * 0.8], [lerp(p[0], e[0], 0.4), lerp(p[1], e[1], 0.4) + n * 0.09, lerp(p[2], e[2], 0.4) + w], [p[0], p[1], p[2] + 0.12]], [0, n, 0], hexToRgb("#5f432f"));
        flat.push(g); fine.push(moved(turnedZ(torus(0.32 * q0, 0.09 * q0, IRON, 0, 10, 5), s * 1.2), s * (side(a, 1.95) + 0.06), 1.95, a - 0.12));
      }
      for (const [a, k] of PLAN.bowls) {
        const x = s * (side(a, sheer(a)) - 0.1), y = sheer(a) + 0.3, b = turn([[0, 0], [0.5 * k, 0], [0.26 * k, 0.3 * k], [0.24 * k, 0.75 * k], [0.7 * k, 1.05 * k], [1 * k, 1.5 * k], [1.06 * k, 1.5 * k], [1.06 * k, 1.66 * k], [0.9 * k, 1.66 * k], [0.7 * k, 1.35 * k], [0, 1.3 * k]], 12, IRON_D);
        round_.push(moved(b, x, y, a), moved(lathe({ profile: [[0.66 * k, 1.36 * k], [0.6 * k, 1.5 * k], [0, 1.62 * k]], segments: 9, color: "#ff8a24", emissive: 1 }), x, y, a), moved(lathe({ profile: [[0.74 * k, 1.12 * k], [0.99 * k, 1.47 * k]], segments: 12, color: "#e8641a", emissive: 0.75 }), x, y, a));
        for (let q = 0; q < 10; q++) { const an = q / 10 * TAU, c = cos(an), w = sin(an); (q & 1 ? fineF : flat).push(beam(x + c * 0.72 * k, y + 1.02 * k, a + w * 0.72 * k, x + c * 1.08 * k, y + 1.9 * k, a + w * 1.08 * k, 0.13 * k, IRON)); }
        bowls.push([x, y + 1.42 * k, a, 2.9 * k]);
      }
      for (let k = 0; k < PLAN.shields.length; k++) {
        const [a, big] = PLAN.shields[k], y = sheer(a) - 0.95 * big, x = side(a, y) + LAP + 0.12; shields.push([s * x, y, a, s * PI / 2, big]);
        if (k & 1) round_.push(moved(turnedZ(turn([[0.72, 0.2], [0.72, 0.32], [0.5, 0.4], [0.42, 0.72], [0.16, 0.95], [0, 0.98]].map((p) => p.map((q) => q * big)), 12, "#34343a"), -s * PI / 2), s * x, y, a));
        for (let q = 0; q < 8; q++) { const an = (q + 0.5) / 8 * TAU; fine.push(moved(turnedZ(lathe({ profile: [[0.13, 0], [0.1, 0.09], [0, 0.13]], segments: 6, color: "#6a696e" }), -s * PI / 2), s * (x + 0.27 * big), y + sin(an) * 1.9 * big, a + cos(an) * 1.9 * big)); }
      }
      // A line hung over her bow with its fender, and rope along the rail to the neck.
      const hx = s * (side(31.5, sheer(31.5)) + 0.35); rigR.push(cord([[hx, sheer(31.5) + 0.3, 31.5], [hx + s * 0.1, 2.8, 31.5]], 0.11, ROPE, 5)); round_.push(moved(turn([[0, 0], [0.5, 0.15], [0.42, 1.6], [0.2, 2.3], [0.28, 2.6], [0, 2.7]], 8, "#3b3028"), hx + s * 0.1, 0.2, 31.5));
    }
    const G = W.guns[PLAN.guns]; for (const [x, y, z, s] of gunsAt(PLAN)) if (G.lift > 0) flat.push(bevelBox({ w: 3 * G.size, h: G.lift, d: 1.5 * G.size, color: TIMBER_L, bevel: 0.08, offset: { x: x - s * 0.55 * G.size, y: W.deck + G.lift / 2, z } }));

    // ---- Her rig: masts under carved bands, a crow's nest on each, yards, shrouds, stays and braces.
    const lines = geometry(), stay = (a, b, r = 0.08, sag = 0.02) => rigR.push(cord([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag * hypot(a[1] - b[1], a[2] - b[2]), (a[2] + b[2]) / 2], b], r, TAR, 4));
    const M = PLAN.rig[0], A = PLAN.rig.at(-1); stay([0, M.top - 2, M.z], [0, 21, 48.3], 0.1); stay([0, M.nest, M.z], [0, 18.4, 47.6], 0.1); if (A !== M) stay([0, A.top - 1.5, A.z], [0, M.top - 6, M.z]); stay([0, A.top - 1.5, A.z], [0, 17, -50], 0.1);
    for (const m of PLAN.rig) {
      const k = m.girth, S = m.sail, c = cos(BRACE), n = sin(BRACE), yard = S.top + 0.75, arm = S.head + 2;
      // A point of the sail's own frame, in hers.
      const out = (x, y, z) => [x * c - z * n, y, m.z + x * n + z * c];
      rigR.push(moved(turn([[0, W.deck - 0.4], [0.95 * k, W.deck - 0.4], [0.86 * k, 12], [0.66 * k, S.top], [0.42 * k, m.top], [0, m.top + 0.2]], 12, "#2c241f"), 0, 0, m.z), moved(lathe({ profile: [[0, -0.4], [0.6, -0.1], [0.5, 0.3], [0.16, 0.6], [0.1, 1.5], [0, 1.7]], segments: 8, color: IRON }), 0, m.top, m.z));
      for (let y = 5.6; y < S.top - 2; y += 7) { const r = lerp(0.98, 0.74, y / S.top) * k; rigR.push(moved(lathe({ profile: [[r - 0.05, -1], [r + 0.03, -1], [r + 0.03, 1], [r - 0.05, 1]], segments: 12, color: y < 14 ? "#d8601c" : "#7c3414", emissive: y < 14 ? 0.2 : 0.05 }), 0, y, m.z)); for (const d of [-1.05, 1.05]) rigR.push(moved(lathe({ profile: [[r - 0.05, -0.16], [r + 0.16, -0.16], [r + 0.16, 0.16], [r - 0.05, 0.16]], segments: 12, color: IRON_D }), 0, y + d, m.z)); if (y < 14) for (let q = 0; q < 6; q++) { const an = q / 6 * TAU; fineF.push(beam(cos(an) * (r + 0.06), y - 0.8, m.z + sin(an) * (r + 0.06), cos(an + 0.7) * (r + 0.06), y + 0.8, m.z + sin(an + 0.7) * (r + 0.06), 0.16, IRON_D), beam(cos(an + 0.7) * (r + 0.06), y - 0.8, m.z + sin(an + 0.7) * (r + 0.06), cos(an) * (r + 0.06), y + 0.8, m.z + sin(an) * (r + 0.06), 0.16, IRON_D)); } }
      rigF.push(bevelBox({ w: 2.8 * k, h: 0.6, d: 2.8 * k, color: TIMBER, bevel: 0.12, offset: { x: 0, y: W.deck + 0.3, z: m.z } }));
      // The nest: a round basket of iron and board, a coal's light under its floor.
      const r = 2.7 * k, h = 1.9 * k; rigR.push(moved(turn([[0.5 * k, -2 * k], [0.6 * r, -0.7 * k], [0.86 * r, 0], [0.86 * r, 0.2], [0.4 * k, 0.2]], 14, TIMBER_L), 0, m.nest, m.z), moved(lathe({ profile: [[0.88 * r, 0.1], [0.97 * r, h * 0.8]], segments: 14, color: "#8a3a14", emissive: 0.12 }), 0, m.nest, m.z), moved(lathe({ profile: [[0.95 * r, h * 0.8], [0.84 * r, 0.2]], segments: 14, color: TIMBER }), 0, m.nest, m.z));
      for (const [y, q] of [[0.1, 0.9], [h * 0.45, 0.95], [h, 1.01]]) rigR.push(moved(torus(q * r, 0.13 * k, IRON, 0, 18, 5), 0, m.nest + y, m.z));
      for (let q = 0; q < 14; q++) { const an = q / 14 * TAU, x = cos(an), z = sin(an); rigF.push(beam(x * 0.88 * r, m.nest, m.z + z * 0.88 * r, x * 1.01 * r, m.nest + h + 0.3, m.z + z * 1.01 * r, 0.16 * k, IRON_D)); }
      // Shrouds down to each rail, netted.
      for (const s of [1, -1]) {
        const head = [s * 0.6 * k, m.nest - 1.6 * k, m.z], feet = Array.from({ length: 6 }, (_, i) => { const a = m.z + 6.4 - i * 2.4; return [s * (side(a, sheer(a)) - 0.1), sheer(a) + 0.4, a]; }), on = (f, t) => [lerp(f[0], head[0], t), lerp(f[1], head[1], t), lerp(f[2], head[2], t)];
        for (const f of feet) { rigR.push(cord([head, f], 0.075, TAR, 4)); const d = on(f, 0.05); rigR.push(moved(lathe({ profile: [[0, -0.36], [0.24, -0.2], [0.24, 0.2], [0, 0.36]], segments: 6, color: "#33291f" }), f[0], f[1], f[2]), moved(lathe({ profile: [[0, -0.3], [0.2, -0.16], [0.2, 0.16], [0, 0.3]], segments: 6, color: "#33291f" }), d[0], d[1], d[2])); }
        const net = round((head[1] - feet[0][1]) * 0.86 / 1.1); for (let q = 2; q <= net; q++) { const t = 0.88 * q / net; for (let i = 0; i < 5; i++) ribbon(lines, on(feet[i], t), on(feet[i + 1], t), 0.1, hexToRgb("#2a2018")); }
        // The yard's lift and brace, the clew's sheet and tack.
        rigR.push(cord([out(s * arm, yard, 0.9), [0, m.top - 1, m.z]], 0.06, ROPE, 4)); hang(S, s > 0 ? 1 : 0, 1, V); const clew = out(V[0], V[1], V[2]);
        const aft = clamp(m.z - 17, -34, 30), ahead = clamp(m.z + 17, -30, 33); rigR.push(cord([out(s * arm, yard, 0.9), [s * (side(aft, sheer(aft)) - 0.2), sheer(aft) + 0.4, aft]], 0.065, ROPE, 4), cord([clew, [s * (side(aft + 4, sheer(aft + 4)) - 0.2), sheer(aft + 4) + 0.4, aft + 4]], 0.075, ROPE, 4), cord([clew, [s * (side(ahead, sheer(ahead)) - 0.2), sheer(ahead) + 0.4, ahead]], 0.065, ROPE, 4));
        for (const p of [clew, out(s * arm * 0.97, yard - 0.55, 0.9)]) fineF.push(box({ w: 0.42, h: 0.6, d: 0.34, color: TAR, offset: { x: p[0], y: p[1], z: p[2] } }));
      }
      // Her yard, shod in iron, lashed to the sail's head all along.
      const put = (g) => moved(turnedY(g, -BRACE), 0, 0, m.z); rigR.push(put(moved(turnedZ(turn([[0, -arm], [0.24 * k, -arm], [0.27 * k, -arm + 1.2], [0.46 * k, -arm * 0.3], [0.46 * k, arm * 0.3], [0.27 * k, arm - 1.2], [0.24 * k, arm], [0, arm]], 9, "#201b19"), PI / 2), 0, yard, 0.95)));
      for (let q = 0; q <= S.cloths; q++) { const x = lerp(-S.head, S.head, q / S.cloths), w = lerp(0.46, 0.27, abs(x) / arm) * k; rigR.push(put(moved(turnedZ(torus(w + 0.05, 0.1, ROPE, 0, 9, 5), PI / 2), x, yard, 0.95))); fineF.push(put(box({ w: 0.12, h: 0.8, d: 0.5, color: ROPE, offset: { x, y: yard - 0.55, z: 1 } }))); }
      for (const f of [0, 1]) rigR.push(put(cord(Array.from({ length: 13 }, (_, i) => { hang(S, f, i / 12, V); return [V[0], V[1], V[2] - 0.03]; }), 0.12, "#3a2a1c", 5))); rigR.push(put(cord(Array.from({ length: 21 }, (_, i) => { hang(S, i / 20, 1, V); return [V[0], V[1], V[2] - 0.03]; }), 0.12, "#3a2a1c", 5)));
    }
    rigF.push(lines);
    // ---- What a near view has besides: coils, chests along her sides, casks, a grating, and nails down her gunwale.
    for (const [x, z] of [[2.6, 12.6], [-2.4, 17.6], [2, -14.6], [-2.2, -9.6], [0.4, 33]]) fine.push(moved(torus(0.62, 0.16, ROPE, 0, 12, 5), x, W.deck + 0.16, z), moved(torus(0.5, 0.15, ROPE, 0, 12, 5), x, W.deck + 0.42, z));
    fineF.push(bevelBox({ w: 4, h: 0.34, d: 5, color: TIMBER, bevel: 0.08, offset: { x: 0, y: W.deck + 0.1, z: 2 } })); for (let k = -3; k <= 3; k++) fineF.push(box({ w: 0.2, h: 0.14, d: 4.5, color: "#3a3029", offset: { x: k * 0.55, y: W.deck + 0.3, z: 2 } }), box({ w: 3.6, h: 0.14, d: 0.2, color: "#3a3029", offset: { x: 0, y: W.deck + 0.32, z: 2 + k * 0.68 } }));
    for (const s of [1, -1]) for (let a = -47; a <= 47; a += 2) { const sh = rail(a); fineF.push(box({ w: 0.16, h: 0.16, d: 0.16, color: "#6d625a", offset: { x: s * (side(a, sh) + 0.26), y: sh, z: a } })); }
    return { parts: [{ geometry: shaded(round_, flat), yaw: 0 }, ...shields.map(([x, y, z, yaw, k]) => ({ geometry: SHIELD(), yaw, x, y, z, k, paint: "shield", back: [22, 20, 21] })), { geometry: shaded(rigR, rigF), yaw: 0 }, { geometry: noShadow(shaded(fine, fineF)), yaw: 0 }], bowls };
  };
  // Where her guns stand (scene-keep.js `shipGunNodes`): each its carriage's foot [x, y, z], its side and size, in
  // keep-layout.js `ship.guns`'s order.
  const gunsAt = (PLAN) => { const G = W.guns[PLAN.guns]; return [1, -1].flatMap((s) => G.at.map((a) => [s * (half(a) - 1.35 * G.size), W.deck + G.lift, a, s, G.size])); };
  // All that from off, as one: her shell inside, her deck and house, oars, bowls, shields, masts, yards and standing lines.
  const bodyFar = (PLAN) => {
    const round_ = [], flat = [], g = geometry(), inside = hexToRgb("#241e1a"), capped = hexToRgb("#332a24"), planks = hexToRgb("#4a3b2e"), string = hexToRgb(TAR);
    for (let i = 0; i < FEW.length - 1; i++) {
      const a = FEW[i], b = FEW[i + 1], ya = sheer(a), yb = sheer(b), wa = side(a, ya), wb = side(b, yb), end = (abs(a) + abs(b)) / 2 > W.ends, da = end ? ya - 0.05 : W.deck, db = end ? yb - 0.05 : W.deck;
      quadN(g, [[-wa + 0.6, da, a], [wa - 0.6, da, a], [wb - 0.6, db, b], [-wb + 0.6, db, b]], [0, 1, 0], planks);
      for (const s of [1, -1]) { quadN(g, [[s * (wa + 0.2), ya + 0.3, a], [s * (wa - 0.85), ya + 0.3, a], [s * (wb - 0.85), yb + 0.3, b], [s * (wb + 0.2), yb + 0.3, b]], [0, 1, 0], capped); quadN(g, [[s * (wa + 0.2), ya - 0.2, a], [s * (wa + 0.2), ya + 0.3, a], [s * (wb + 0.2), yb + 0.3, b], [s * (wb + 0.2), yb - 0.2, b]], [s, 0, 0], inside); if (!end) quadN(g, [[s * (wa - 0.8), W.deck, a], [s * (wa - 0.8), ya + 0.3, a], [s * (wb - 0.8), yb + 0.3, b], [s * (wb - 0.8), W.deck, b]], [-s, 0, 0], inside); }
    }
    flat.push(stemPost());
    const Z = W.house, m = (Z.z0 + Z.z1) / 2, d = Z.z1 - Z.z0; flat.push(box({ w: 8, h: 5.4 - W.deck, d: d - 0.8, color: TIMBER_L, offset: { x: 0, y: (W.deck + 5.4) / 2, z: m } }), box({ w: 1.6, h: 2, d: 0.14, color: GLOW, emissive: 0.85, offset: { x: 0, y: W.deck + 1, z: Z.z1 - 0.36 } }));
    for (const s of [1, -1]) { quadN(g, [[s * 4.7, 5.25, Z.z0], [s * 4.7, 5.25, Z.z1], [0, Z.top, Z.z1], [0, Z.top, Z.z0]], [s, 2, 0], hexToRgb("#1f1a18")); quadN(g, [[-4, 5.4, m + s * (d / 2 - 0.4)], [4, 5.4, m + s * (d / 2 - 0.4)], [0, Z.top - 0.1, m + s * (d / 2 - 0.4)], [0, Z.top - 0.1, m + s * (d / 2 - 0.4)]], [0, 0, s], hexToRgb(TIMBER_L)); }
    for (const s of [1, -1]) {
      for (let k = 0; k < PLAN.oars.n; k++) { const a = PLAN.oars.from + k * PLAN.oars.step, x = s * (side(a, 1.7) - 0.2), q = PLAN.oars.k; flat.push(beam(x, 2, a, x + s * 4.6, -1.1, a - 4.8, 0.36 * q, "#5f4532")); }
      for (const [a, k] of PLAN.bowls) { const x = s * (side(a, sheer(a)) - 0.1), y = sheer(a) + 0.3; round_.push(moved(turn([[0.3 * k, 0], [0.24 * k, 0.75 * k], [1.06 * k, 1.6 * k]], 6, IRON_D), x, y, a), moved(lathe({ profile: [[0.95 * k, 1.5 * k], [0, 1.75 * k]], segments: 6, color: "#ff8a24", emissive: 1 }), x, y, a)); }
      for (const [a, k] of PLAN.shields) {
        const y = sheer(a) - 0.95 * k, x = s * (side(a, y) + 0.34), ring = (r, q) => { const an = (q + 0.5) / 8 * TAU; return [x, y + sin(an) * r * k, a + cos(an) * r * k]; }, face = geometry();
        for (let q = 0; q < 8; q++) quadN(face, [ring(1.7, q), ring(1.7, q + 1), ring(2.27, q + 1), ring(2.27, q)], [s, 0, 0], q & 1 ? [112, 50, 18] : [84, 40, 17]);
        for (let q = 0; q < 8; q += 2) quadN(face, [ring(0, 0), ring(1.7, q), ring(1.7, q + 1), ring(1.7, q + 2)], [s, 0, 0], [92, 44, 20]);
        flat.push(face);
      }
    }
    for (const mast of PLAN.rig) {
      const k = mast.girth, S = mast.sail, c = cos(BRACE), n = sin(BRACE), yard = S.top + 0.75, arm = S.head + 2, r = 2.7 * k, z = mast.z;
      round_.push(moved(turn([[0.95 * k, W.deck - 0.4], [0.66 * k, S.top], [0.36 * k, mast.top]], 5, "#2c241f"), 0, 0, z), moved(turn([[0.5 * k, -2 * k], [0.88 * r, 0], [r, 1.9 * k], [0.8 * r, 1.9 * k], [0.7 * r, 0.3], [0, 0.3]], 8, "#40221a"), 0, mast.nest, z), moved(lathe({ profile: [[0.9 * k, 6.6], [1.02 * k, 6.6], [0.98 * k, 9.4], [0.85 * k, 9.4]], segments: 6, color: "#c0541a", emissive: 0.15 }), 0, 0, z));
      flat.push(beam(-arm * c - 0.95 * n, yard, z - arm * n + 0.95 * c, arm * c - 0.95 * n, yard, z + arm * n + 0.95 * c, 0.66 * k, "#201b19"));
      for (const s of [1, -1]) for (const e of [6.4, 0.4, -5.6]) ribbon(g, [s * 0.6 * k, mast.nest - 1.6 * k, z], [s * (side(z + e, sheer(z + e)) - 0.1), sheer(z + e) + 0.4, z + e], 0.2, string);
    }
    const M = PLAN.rig[0], A = PLAN.rig.at(-1); ribbon(g, [0, M.top - 2, M.z], [0, 21, 48.3], 0.2, string); ribbon(g, [0, A.top - 1.5, A.z], [0, 17, -50], 0.2, string);
    return shaded(round_, [g, ...flat]);
  };
  // A sail's cloth, both its faces, `nf` by `nv` to each, under picture `paint`.
  const sailOf = (S, nf, nv, paint, at) => {
    const g = geometry();
    for (const b of [0, 1]) { const grid = Array.from({ length: nf + 1 }, (_, p) => Array.from({ length: nv + 1 }, (_, q) => { hang(S, p / nf, q / nv, V); return pushVert(g, V[0], V[1], V[2] - b * 0.07 * (S.k || 1)); })); for (let p = 0; p < nf; p++) for (let q = 0; q < nv; q++) faceN(g, [grid[p][q], grid[p][q + 1], grid[p + 1][q + 1], grid[p + 1][q]], [0, 0, b ? -1 : 1], WHITE, 0.2); }
    g.smooth = true; return { geometry: noShadow(g), x: 0, y: 0, k: 1, ...at, cloth: paint, back: [60, 30, 20] };
  };
  // From off, her body and her dragons as few parts: `at` [x, y, z, yaw, k] where each stands. The one at her stem keeps
  // its two sides under their picture; all the rest is one geometry with her `body`, in plain colours.
  const HIDE = [58, 34, 24];
  const farOf = (body, tiny, stem, stern) => {
    const plain = (p, at) => { const c = cos(p.yaw + at.yaw), s = sin(p.yaw + at.yaw), v = p.geometry.verts, out = { ...p.geometry, verts: [], smooth: undefined, normals: undefined, faces: facesOf(p.geometry).map((f) => ({ ...f, color: p.paint === "belly" ? [150, 62, 18] : p.paint ? HIDE : f.color })) }; for (let i = 0; i < v.length; i += 3) out.verts.push(at.x + (v[i] * c + v[i + 2] * s) * at.k, at.y + v[i + 1] * at.k, at.z + (v[i + 2] * c - v[i] * s) * at.k); return out; };
    return [{ geometry: noShadow(merge(body, ...tiny.filter((p) => p.paint !== "hide").map((p) => plain(p, stem)), ...tiny.map((p) => plain(p, stern)))), yaw: 0 }, ...tiny.filter((p) => p.paint === "hide").map((p) => ({ ...p, yaw: p.yaw + stem.yaw, x: stem.x, y: stem.y, z: stem.z, k: stem.k }))];
  };
  // Every part of both plans in the Oogas' own colours, and what is drawn on them, each picture and each part in another
  // side's colours made once, the first time it is asked for (`looks`).
  const SAILS = [MAIN, AFTER, LONE], PX = [0.85, 0.5, 0.85];
  const base = cachedSteps(function* (slice = null) {
    const looks = { sheets: {}, cloths: new Map(), dressed: new Map(), lists: new Map() };
    looks.sheets.own = { hull: picture(HULL, paintHull), shield: picture([-2.3, -2.3, 4.6, 4.6], () => paintShield().canvas), belly: picture(BELLY, paintBelly), hide: paintHide(null) }; yield* pause(slice);
    // The dragon at her stem, near and far, and the lesser one at her stern looking back over the way she came.
    const tiny = dragonOf("tiny"), mid = dragonOf("far"); yield* pause(slice);
    const near = dragonOf("near"); yield* pause(slice);
    mid.push({ geometry: noShadow(shaded(crown([], false))), yaw: 0, dragon: true }); near.push({ geometry: shaded(crown([], true)), yaw: 0, dragon: true }); yield* pause(slice);
    const k = 0.6, lesser = (list) => list.map((p) => ({ ...p, yaw: p.yaw + PI, x: 0, y: 2.6, z: 50.2 * k - 50.4, k }));
    const fars = sidesFar(), sails = [[MAIN, 42, 16], [AFTER, 27, 16], [LONE, 42, 16]].map(([S, nf, nv], i) => ({ near: sailOf(S, nf, nv, i), far: sailOf(S, 10, 6, i) })), made = {};
    for (const [kind, PLAN] of Object.entries(PLANS)) {
      const B = bodyOf(PLAN); yield* pause(slice);
      const hung = (size) => PLAN.rig.map((m) => ({ ...sails[SAILS.indexOf(m.sail)][size], yaw: -BRACE, z: m.z }));
      made[kind] = { bowls: B.bowls, near: [...sidesOf(PLAN), ...B.parts, ...hung("near"), ...near, ...lesser(mid)], far: [...farOf(bodyFar(PLAN), tiny, { x: 0, y: 0, z: 0, yaw: 0, k: 1 }, { x: 0, y: 2.6, z: 50.2 * k - 50.4, yaw: PI, k }), ...fars, ...hung("far")] };
      yield* pause(slice);
    }
    return { made, looks, dragon: { near, mid, tiny } };
  });
  const sheetOf = (looks, tint) => { const own = looks.sheets.own, T = TINTS[tint]; return looks.sheets[tint] ||= { hull: remap(own.hull, T.paint), shield: remap(own.shield, T.paint), belly: remap(own.belly, T.paint), hide: paintHide(T) }; };
  // A part in a side's colours. `clothOf(i, side)` is the picture on its `i`th sail; `sheet`, the pictures on the rest.
  const dress = (looks, p, side, sheet, clothOf) => {
    const { tint } = SIDES[side], T = TINTS[tint], key = p.cloth === undefined ? tint : side, name = `${key} ${p.flip ? 1 : 0}`;
    let by = looks.dressed.get(p.geometry); if (!by) looks.dressed.set(p.geometry, by = {});
    if (!by[name]) {
      const P = p.cloth !== undefined ? clothOf(p.cloth, side) : p.paint && sheet[p.paint];
      if (P) by[name] = { ...kept(p.geometry, 64), imageSurface: surfaceOf(P, p.cloth !== undefined ? SIDES[side].cloth[2] : p.back, p.flip) };
      else if (!T) by[name] = kept(p.geometry, 64);
      // Fire stays fire, but in a stone dragon's throat.
      else by[name] = kept({ ...p.geometry, faces: facesOf(p.geometry).map((f) => { if (f.emissive >= 0.5 && !p.dragon) return f; const c = [...f.color]; if (p.dragon && tint === "bone" && f.emissive > 0.2 && warm(c) > 0.5) toward(c, c[0] * 0.3, c[0] * 0.86, c[0] * 0.45, 1); else T.paint(c); return { ...f, color: c.map(round) }; }) }, 64);
    }
    return { ...p, geometry: by[name] };
  };
  // The small longship's sail is a picture of its own on the Oogas' alone.
  const clothOf = (looks) => (n, side) => { const i = n === 2 && side !== "own" ? 0 : n, key = `${i} ${side}`; if (!looks.cloths.has(key)) looks.cloths.set(key, sailPicture(SAILS[i], PX[i] * (side === "own" ? 1 : 0.7), 61 + i * 17, side)); return looks.cloths.get(key); };
  const listed = (looks, key, make) => { if (!looks.lists.has(key)) looks.lists.set(key, make()); return looks.lists.get(key); };
  const parts = (kind, side = "own", near = true) => { const { made, looks } = base(); return listed(looks, `${kind} ${side} ${near}`, () => made[kind][near ? "near" : "far"].map((p) => dress(looks, p, side, sheetOf(looks, SIDES[side].tint), clothOf(looks)))); };
  // All the ships the land sets out (keep-layout.js `SHIPS`), a slice at a time, or `kinds` of `sides` alone.
  // (the tinted ones first: they are made from the Oogas' own parts, which are then packed as they are dressed)
  const steps = function* (slice = null, sides = ["raider", "red", "quest", "own"], kinds = Object.keys(PLANS)) { yield* base.steps(slice); for (const side of sides) for (const kind of kinds) { parts(kind, side, true); parts(kind, side, false); yield* pause(slice); } };
  // Parts without pictures: each face in its picture's own colour at its middle.
  const plainly = (looks, list) => {
    // The pictures' pixels are held only while these are made.
    const read = new Map(), done = looks.plain ||= new Map();
    return list.map((p) => {
      const g = p.geometry, surface = g.imageSurface; if (!surface) return p;
      if (!done.has(g)) {
        const P = surface.picture; if (p.paint !== "hide" && !read.has(P)) read.set(P, P.read());
        const d = read.get(P), [x0, y0, rw, rh] = surface.rect;
        done.set(g, kept({ ...g, imageSurface: undefined, faces: facesOf(g).map((f) => {
          if (p.paint === "hide") return { ...f, color: p.plain || [58, 34, 24] };
          // A hull's broad panel takes the mean of its paint, or one with a line across its middle would be all line.
          if (p.paint === "hull" && f.i.length === 4) {
            const sum = [0, 0, 0], N = 8, q = f.i.map((i) => [g.verts[i * 3], g.verts[i * 3 + 1]]);
            for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
              const u = (a + 0.5) / N, v = (b + 0.5) / N, x = lerp(lerp(q[0][0], q[1][0], u), lerp(q[3][0], q[2][0], u), v), y = lerp(lerp(q[0][1], q[1][1], u), lerp(q[3][1], q[2][1], u), v);
              const o = (clamp(floor((1 - (y - y0) / rh) * d.height), 0, d.height - 1) * d.width + clamp(floor((x - x0) / rw * d.width), 0, d.width - 1)) * 4; for (let k = 0; k < 3; k++) sum[k] += d.data[o + k];
            }
            return { ...f, color: sum.map((c) => round(c / N / N)) };
          }
          let x = 0, y = 0; for (const i of f.i) { x += g.verts[i * 3] / f.i.length; y += g.verts[i * 3 + 1] / f.i.length; }
          const o = (clamp(floor((1 - (y - y0) / rh) * d.height), 0, d.height - 1) * d.width + clamp(floor((x - x0) / rw * d.width), 0, d.width - 1)) * 4; return { ...f, color: [d.data[o], d.data[o + 1], d.data[o + 2]] };
        }) }, 64));
      }
      return { ...p, geometry: done.get(g) };
    });
  };
  // A stone or red dragon's hide without its picture.
  const HIDES = { own: HIDE, bone: [48, 52, 50], red: [92, 22, 16] };
  const flatly = (looks, far, near, side) => plainly(looks, [...far.filter((p) => p.cloth === undefined), ...near.filter((p) => p.cloth !== undefined)].map((p) => ({ ...p, plain: HIDES[SIDES[side].tint] })));
  const flat = (kind, side = "own") => { const { looks } = base(); return listed(looks, `${kind} ${side} flat`, () => flatly(looks, parts(kind, side, false), parts(kind, side, true), side)); };
  // A part of her as it stands under her.
  const part = (p, sightHidden = false) => BL.scene.createNode({ geometry: p.geometry, position: { x: p.x || 0, y: p.y || 0, z: p.z || 0 }, rotation: { x: 0, y: p.yaw, z: 0 }, scale: { x: p.k || 1, y: p.k || 1, z: p.k || 1 }, sightHidden });
  const kit = { BLACK, WOOD, ORANGE, IRON, IRON_D, TIMBER, TIMBER_L, ROPE, TAR, PAINT, GLOW, SIDES, SHIELD, V, canvasOf, rgba, line, plait, star, runes, weather, specks, stamp, OOGA, beaker, paintShield, skull, hang, sailPicture, sailOf, farOf, base, sheetOf, dress, listed, flatly, remap, TINTS };
  /** One of them as a single geometry, each face's colour through `tint` ([r, g, b] to the same). */
  const whole = (kind, side, tint) => {
    const g = merge(...flat(kind, side).map((p) => {
      const c = cos(p.yaw || 0), s = sin(p.yaw || 0), k = p.k || 1, v = p.geometry.verts, verts = [];
      for (let i = 0; i < v.length; i += 3) verts.push((p.x || 0) + (v[i] * c + v[i + 2] * s) * k, (p.y || 0) + v[i + 1] * k, (p.z || 0) + (v[i + 2] * c - v[i] * s) * k);
      return { verts, faces: facesOf(p.geometry).map((f) => ({ i: f.i, color: tint(f.color), emissive: 1 })), lines: [] };
    }));
    return kept(noShadow(g));
  };
  /** Her sails for the wind on them (scene-keep.js `windUpdate`): each its yaw, where it stands along her, its half
   *  breadth, and a point of its cloth in its own frame, `f` across and `v` down. */
  const sails = (kind) => PLANS[kind].rig.map((m) => ({ yaw: -BRACE, z: m.z, half: m.sail.half, at: (f, v, out) => hang(m.sail, f, v, out) }));
  BL.keepLongship = { whole, sails, parts, flat, steps, part, PLANS, bowls: (kind) => base().made[kind].bowls, gunsAt: (kind) => gunsAt(PLANS[kind]), MOUTH, kit };
})();
