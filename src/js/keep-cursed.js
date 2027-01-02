// The Cursed's ship, an enemy of Valhodl's seas (keep-layout.js `CURSED`, `SHIPS`' `kind: "cursed"`), from the
// maintainer's reference picture: a pirate ship papered and rigged in banknotes, her sails black or bill green under
// skulls and crossed bones, tattered at their feet.
//
// She is modelled smooth, in her own frame at life size, her bow toward +z and the waterline at 0, with the ships' kit
// (keep-models.js `shipKit`). Her papers and sails are drawn here on canvases, an engraver's work of this game's own
// and no real note's, and laid on flat along each part's own x and y (`imageSurface`): each side of her, her transom and
// each mast's sails are parts of their own for that (`papers`, `sails`: a geometry and the yaw it stands at).
//
// `ship()` is all of it, built once in slices: `hull`, `papers`, `sails`, `rig`, `detail` (what only a near view shows),
// and her guns as the galleon's (`gunAt`, `gunLids`). `plain()` is her papers and sails in flat
// colours for the canvas renderer. `LIGHTS` and `FIRES` are where her lanterns light and her
// canvas burns.
(() => {
  "use strict";
  const BL = window.BL, L = BL.keepLayout, KM = BL.keepModels, G = L.CURSED;
  const { geometry, pushVert, box, bevelBox, lathe, merge, moved, turnedX, turnedY, turnedZ, torus, noShadow, cached, cachedSteps, shaded, turn, beam } = BL.models;
  const { cord, ribbon, tone, faceN, quadN } = KM.shipKit, { hexToRgb, mulberry32 } = BL.math;
  const { sin, cos, abs, min, max, hypot, sqrt, atan2, floor, PI, TAU, clamp, lerp, ramp, pause, picture, pictured } = BL.keepSculpt, { round, pow } = Math;

  // Her masts, from the bow aft: where each stands along her, its head, its fighting top, and its sails (head and foot,
  // half breadth at each, and what is drawn on it).
  const RIG = [
    { z: 9, top: 41, tops: 22.6, sails: [{ top: 37.4, foot: 24, head: 8.4, half: 10.4, art: "green" }, { top: 21.6, foot: 9.4, head: 10, half: 11.2, art: "note" }] },
    { z: -5, top: 42, tops: 23.2, sails: [{ top: 38.4, foot: 23.4, head: 8.8, half: 11.8, art: "black" }, { top: 21.9, foot: 9.9, head: 9.8, half: 11, art: "dark" }] },
    { z: -17.5, top: 29, tops: 24.6, sails: [{ top: 23.4, foot: 14, head: 5.8, half: 7.2, art: "seal" }] }
  ];
  const LIGHTS = [[0, 12.6, -24.6, 17], [0, 6.6, 3, 12], [0, 9, 15, 12]];
  const FIRES = [[10.6, 3, 15], [10.6, -3, 29], [-3.2, 4, 16], [-3.2, -4, 30]];
  const TAR = "#15130f", SPAR = "#39332a", SPAR_D = "#26221c", TIMBER = "#1d1a16", ROPE = "#5f5a49", IRON = "#24262a", IVORY = "#a5a792", IVORY_D = "#7e8270", GLOW = "#c9f28e", BRASS = "#8a7a46";

  // ---------- the engraver's work ----------
  const canvasOf = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  // Closed or open curves through what `f(t)` gives.
  const trace = (g, f, n) => { g.beginPath(); for (let i = 0; i <= n; i++) { const p = f(i / n); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.stroke(); };
  // An engine-turned rosette: many-lobed rings over one another.
  const rosette = (g, x, y, r0, r1, lobes, rings) => {
    for (let k = 0; k < rings; k++) trace(g, (t) => { const a = t * TAU, r = lerp(r0, r1, (k + 0.5) / rings) + (r1 - r0) * 0.22 * sin(a * lobes + k * 1.1); return [x + cos(a) * r, y + sin(a) * r]; }, lobes * 10);
  };
  // A border of plaited waves round a rectangle, `d` deep.
  const plait = (g, x, y, w, h, d) => {
    const P = 2 * (w + h), waves = round(P / (d * 1.3)), at = (s, o) => {
      s = ((s % P) + P) % P;
      if (s < w) return [x + s, y + o];
      if (s < w + h) return [x + w - o, y + s - w];
      if (s < 2 * w + h) return [x + w - (s - w - h), y + h - o];
      return [x + o, y + h - (s - 2 * w - h)];
    };
    for (let k = 0; k < 4; k++) trace(g, (t) => at(t * P, d * (0.5 + 0.42 * sin(t * waves * TAU + k * PI / 2))), waves * 12);
    g.strokeRect(x, y, w, h); g.strokeRect(x + d, y + d, w - 2 * d, h - 2 * d);
  };
  // A scroll of leaves curling away from (x, y).
  const scroll = (g, x, y, s, dir) => {
    for (let k = 0; k < 5; k++) trace(g, (t) => { const a = t * 7.5, r = s * (1 - t * 0.86) * (1 - k * 0.09); return [x + dir * (s * 0.4 * k * 0.2 + cos(a) * r), y - sin(a) * r * 0.72]; }, 44);
  };
  // The pyramid under its lit eye, in a ringed seal.
  const seal = (g, x, y, r, ink, paper) => {
    g.fillStyle = rgba(paper, 0.55); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.strokeStyle = rgba(ink, 0.8); g.lineWidth = max(1, r * 0.03);
    for (const k of [1, 0.94, 0.8]) { g.beginPath(); g.arc(x, y, r * k, 0, TAU); g.stroke(); }
    g.lineWidth = max(0.6, r * 0.012); rosette(g, x, y, r * 0.81, r * 0.93, 24, 3);
    const b = y + r * 0.52, t = y - r * 0.12;
    g.lineWidth = max(0.6, r * 0.014);
    for (let i = 0; i < 30; i++) { const a = PI + (i + 0.5) / 30 * PI, q = i & 1 ? 0.66 : 0.52; g.beginPath(); g.moveTo(x + cos(a) * r * 0.27, y - r * 0.24 + sin(a) * r * 0.27); g.lineTo(x + cos(a) * r * q, y - r * 0.24 + sin(a) * r * q * 0.85); g.stroke(); }
    g.fillStyle = rgba(ink, 0.72); g.beginPath(); g.moveTo(x - r * 0.56, b); g.lineTo(x - r * 0.19, t); g.lineTo(x + r * 0.19, t); g.lineTo(x + r * 0.56, b); g.fill();
    g.strokeStyle = rgba(paper, 0.75);
    for (let j = 0; j < 9; j++) {
      const v = j / 9, yy = lerp(t, b, v), hw = r * lerp(0.19, 0.56, v);
      g.beginPath(); g.moveTo(x - hw, yy); g.lineTo(x + hw, yy); g.stroke();
      for (let q = -5; q <= 5; q++) { const px = x + (q + (j & 1) * 0.5) * r * 0.11; if (abs(px - x) < hw) { g.beginPath(); g.moveTo(px, yy); g.lineTo(px, yy + (b - t) / 9); g.stroke(); } }
    }
    g.fillStyle = rgba(ink, 0.85); g.beginPath(); g.moveTo(x - r * 0.21, y - r * 0.17); g.lineTo(x, y - r * 0.5); g.lineTo(x + r * 0.21, y - r * 0.17); g.fill();
    g.fillStyle = rgba(paper, 1); g.beginPath(); g.ellipse(x, y - r * 0.27, r * 0.1, r * 0.055, 0, 0, TAU); g.fill();
    g.fillStyle = rgba(ink, 1); g.beginPath(); g.arc(x, y - r * 0.27, r * 0.036, 0, TAU); g.fill();
  };
  const letters = (g, text, x, y, size, ink, paper, turn = 0) => {
    g.save(); g.translate(x, y); g.rotate(turn); g.textAlign = "center"; g.textBaseline = "middle"; g.font = `900 ${size}px Georgia, "Times New Roman", serif`;
    g.lineWidth = size * 0.16; g.strokeStyle = rgba(ink, 0.95); g.lineJoin = "round"; g.strokeText(text, 0, 0);
    g.fillStyle = rgba(paper, 0.95); g.fillText(text, 0, 0); g.restore();
  };
  /** A note `w` by `h` on `g` at its origin, in `ink` on `paper`: a plaited border, a numeral in each corner on its
   *  rosette, a seal, scrollwork and the word ONE. */
  const note = (g, w, h, ink, paper, { seals = [0.27], word = 0.7 } = {}) => {
    g.fillStyle = rgba(paper, 1); g.fillRect(0, 0, w, h);
    g.lineWidth = max(0.5, h * 0.0022); g.strokeStyle = rgba(ink, 0.3);
    for (let k = 0; k < 44; k++) trace(g, (t) => [t * w, h * (k / 44) + h * 0.03 * sin(t * 24 + k * 0.7) + h * 0.018 * sin(t * 61 - k)], 90);
    g.strokeStyle = rgba(ink, 0.8); g.lineWidth = max(0.7, h * 0.0042);
    plait(g, h * 0.03, h * 0.03, w - h * 0.06, h * 0.94, h * 0.095);
    g.fillStyle = rgba(ink, 0.26);
    g.fillRect(h * 0.17, h * 0.17, w - h * 0.34, h * 0.1); g.fillRect(h * 0.17, h * 0.75, w - h * 0.34, h * 0.09);
    // Lines of a hand too small to read.
    g.strokeStyle = rgba(ink, 0.75); g.lineWidth = max(0.7, h * 0.006);
    for (const y of [0.205, 0.235, 0.785, 0.81]) trace(g, (t) => [lerp(h * 0.42, w - h * 0.42, t), h * y + h * 0.009 * sin(t * 260) * sin(t * 37)], 420);
    g.lineWidth = max(0.7, h * 0.005); g.strokeStyle = rgba(ink, 0.6);
    for (const u of [0.45, 0.56, 0.86]) for (const d of [-1, 1]) scroll(g, w * u, h * 0.5, h * 0.17, d);
    for (const u of seals) seal(g, w * u, h * 0.51, h * 0.27, ink, paper);
    if (word) letters(g, "ONE", w * word, h * 0.52, h * 0.27, ink, paper);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const cx = lerp(h * 0.17, w - h * 0.17, x), cy = lerp(h * 0.17, h * 0.83, y);
      g.fillStyle = rgba(ink, 0.85); g.beginPath(); g.arc(cx, cy, h * 0.125, 0, TAU); g.fill();
      g.strokeStyle = rgba(paper, 0.6); g.lineWidth = max(0.5, h * 0.003); rosette(g, cx, cy, h * 0.07, h * 0.12, 12, 3);
      letters(g, "1", cx, cy + h * 0.008, h * 0.16, ink, paper);
    }
  };
  // A skull over crossed bones about (x, y), `s` from ear to ear, cut in lines: bone in `lit` over shadow in `ink`.
  const skull = (g, x, y, s, lit, ink, rand) => {
    g.save(); g.translate(x, y); g.scale(s, s);
    const dim = lit.map((c, i) => lerp(c, ink[i], 0.5));
    const shadeIn = (path, box4, lean) => {
      const [x0, y0, x1, y1] = box4, grad = g.createLinearGradient(lerp(x0, x1, 0.25), y0, lerp(x0, x1, 0.75), y1);
      grad.addColorStop(0, rgba(lit, 1)); grad.addColorStop(0.5, rgba(lit.map((c, i) => lerp(c, dim[i], 0.3)), 1)); grad.addColorStop(1, rgba(dim, 1));
      g.fillStyle = grad; g.fill(path); g.save(); g.clip(path);
      // The engraver's lines, thicker into the shade.
      const n = round((y1 - y0) / 0.02);
      for (let i = 0; i < n; i++) {
        const yy = lerp(y0, y1, i / n), v = i / n;
        g.beginPath(); g.moveTo(x0, yy + lean); g.quadraticCurveTo((x0 + x1) / 2, yy - lean, x1, yy + lean);
        g.lineWidth = 0.0016 + 0.0055 * v * v; g.strokeStyle = rgba(ink, 0.5); g.stroke();
      }
      const side = g.createLinearGradient(x0, 0, x1, 0); side.addColorStop(0, rgba(ink, 0.15)); side.addColorStop(0.3, rgba(ink, 0)); side.addColorStop(0.62, rgba(ink, 0)); side.addColorStop(1, rgba(ink, 0.62));
      g.fillStyle = side; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      g.restore(); g.lineWidth = 0.016; g.strokeStyle = rgba(ink, 0.95); g.stroke(path);
    };
    for (const d of [-1, 1]) {
      g.save(); g.translate(0, 0.62); g.rotate(d * 0.5);
      const b = new Path2D(), l = 0.98, r = 0.068;
      b.moveTo(-l + 0.09, -r); b.bezierCurveTo(-l * 0.5, -r * 0.62, l * 0.5, -r * 0.62, l - 0.09, -r);
      b.bezierCurveTo(l - 0.05, -r * 2.9, l + 0.13, -r * 2.8, l + 0.075, -r * 0.35); b.bezierCurveTo(l + 0.15, r * 0.1, l + 0.12, r * 2.9, l - 0.09, r);
      b.bezierCurveTo(l * 0.5, r * 0.62, -l * 0.5, r * 0.62, -l + 0.09, r);
      b.bezierCurveTo(-l + 0.05, r * 2.9, -l - 0.13, r * 2.8, -l - 0.075, r * 0.35); b.bezierCurveTo(-l - 0.15, -r * 0.1, -l - 0.12, -r * 2.9, -l + 0.09, -r); b.closePath();
      shadeIn(b, [-l - 0.14, -0.18, l + 0.14, 0.18], 0); g.restore();
    }
    const jaw = new Path2D("M-.27 .3C-.31 .55-.24 .76-.13 .82C-.06 .85 .06 .85 .13 .82C.24 .76 .31 .55 .27 .3Z"), head = new Path2D("M-.3 .36C-.33 .3-.44 .27-.43 .12C-.54-.06-.5-.6 0-.62C.5-.6 .54-.06 .43 .12C.44 .27 .33 .3 .3 .36C.27 .42 .25 .5 .2 .53C.1 .57-.1 .57-.2 .53C-.25 .5-.27 .42-.3 .36Z");
    shadeIn(jaw, [-0.32, 0.3, 0.32, 0.86], 0.02); shadeIn(head, [-0.52, -0.64, 0.52, 0.58], 0.09);
    g.fillStyle = rgba(ink, 1);
    // The sockets, slanting down to the nose under a heavy brow, and the hollows under the cheekbones.
    for (const d of [-1, 1]) {
      const e = new Path2D(); e.moveTo(d * 0.05, 0.06); e.bezierCurveTo(d * 0.1, -0.08, d * 0.22, -0.19, d * 0.36, -0.13); e.bezierCurveTo(d * 0.42, -0.02, d * 0.37, 0.15, d * 0.23, 0.17); e.bezierCurveTo(d * 0.12, 0.18, d * 0.06, 0.14, d * 0.05, 0.06); g.fill(e);
      g.lineWidth = 0.022; g.strokeStyle = rgba(lit, 0.7); g.beginPath(); g.moveTo(d * 0.07, -0.09); g.quadraticCurveTo(d * 0.2, -0.25, d * 0.39, -0.18); g.stroke();
      const c = new Path2D(); c.moveTo(d * 0.41, 0.2); c.quadraticCurveTo(d * 0.3, 0.27, d * 0.25, 0.44); c.quadraticCurveTo(d * 0.23, 0.3, d * 0.28, 0.24); g.fill(c);
    }
    g.fill(new Path2D("M0 .12C-.05 .17-.09 .27-.07 .31C-.04 .34-.02 .3 0 .28C.02 .3 .04 .34 .07 .31C.09 .27 .05 .17 0 .12Z"));
    // The teeth.
    g.strokeStyle = rgba(ink, 0.95); g.lineWidth = 0.03; g.beginPath(); g.moveTo(-0.215, 0.52); g.quadraticCurveTo(0, 0.59, 0.215, 0.52); g.stroke();
    g.lineWidth = 0.014; for (let i = -4; i <= 4; i++) { const q = i * 0.047; g.beginPath(); g.moveTo(q, 0.41 - abs(i) * 0.004); g.lineTo(q * 1.02, 0.545 - abs(i) * 0.008); g.lineTo(q * 0.94, 0.665 - abs(i) * 0.012); g.stroke(); }
    // Cracks over the crown.
    g.lineWidth = 0.009; for (const [px, py, d] of [[0.16, -0.56, 1], [-0.3, -0.42, -1], [0.38, -0.3, 1]]) { let cx = px, cy = py; g.beginPath(); g.moveTo(cx, cy); for (let i = 0; i < 6; i++) { cx += (rand() - 0.5) * 0.09 - d * 0.012; cy += 0.03 + rand() * 0.03; g.lineTo(cx, cy); } g.stroke(); }
    g.restore();
  };
  // Years of weather over `w` by `h`: blotches, streaks run down, and grain.
  const weather = (g, w, h, rand, ink, k) => {
    for (let i = 0; i < 90; i++) { const x = rand() * w, y = rand() * h, r = (0.04 + rand() * 0.16) * h, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, rgba(ink, k * (0.1 + 0.25 * rand()))); q.addColorStop(1, rgba(ink, 0)); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    for (let i = 0; i < 160; i++) { const x = rand() * w, y = rand() * h, l = (0.05 + rand() * 0.25) * h; g.fillStyle = rgba(ink, k * (0.05 + rand() * 0.16)); g.fillRect(x, y, 1 + rand() * 3, l); }
    for (let i = 0; i < 5000; i++) { g.fillStyle = rand() < 0.5 ? rgba(ink, k * 0.3) : `rgba(235,240,220,${k * 0.14})`; g.fillRect(rand() * w, rand() * h, 1 + rand() * 1.5, 1 + rand() * 1.5); }
  };

  const INK = [16, 34, 26], GREEN = [92, 138, 106], PALE = [150, 176, 146], BLACK = [27, 27, 28], BONE = [222, 224, 208], NIGHT = [9, 11, 11];
  // Where a sail's cloth hangs: `f` across it and `v` down it.
  const hang = (S, f, v, out) => {
    const u = 2 * f - 1, H = S.top - S.foot, hw = S.head + (S.half - S.head) * v;
    out[0] = u * hw * (1 - 0.045 * sin(PI * v)); out[1] = S.top - H * v + 0.1 * H * (1 - u * u) * v * v * v;
    out[2] = S.half * 0.36 * sin(PI * (0.04 + 0.86 * v)) * (1 - 0.55 * u * u) + 0.07 * sin(PI * v) * sin(f * 31 + v * 3) + 0.05 * sin(v * 17 + u * 4) * v;
    return out;
  };
  const V = [0, 0, 0];
  // One mast's sails drawn on one canvas, `px` to the metre.
  const sailsPicture = (m, px, seed) => {
    const x1 = max(...m.sails.map((S) => S.half)) + 0.2, y0 = min(...m.sails.map((S) => S.foot)) - 0.2, y1 = m.sails[0].top + 0.2, w = round(2 * x1 * px), h = round((y1 - y0) * px);
    return picture([-x1, y0, w / px, h / px], () => paintSails(m, px, seed, x1, y1, canvasOf(w, h)));
  };
  const paintSails = (m, px, seed, x1, y1, c) => {
    const g = c.getContext("2d"), rand = mulberry32(seed);
    for (const S of m.sails) {
      const w = 2 * S.half * px, h = (S.top - S.foot) * px, s = canvasOf(Math.ceil(w), Math.ceil(h)), q = s.getContext("2d"), dark = S.art === "black" || S.art === "dark";
      if (S.art === "black") {
        q.fillStyle = rgba(BLACK, 1); q.fillRect(0, 0, w, h);
        // Scoured pale along its head, as the sun has had it.
        const top = q.createLinearGradient(0, 0, 0, h * 0.5); top.addColorStop(0, "rgba(150,152,138,.5)"); top.addColorStop(1, "rgba(150,152,138,0)"); q.fillStyle = top; q.fillRect(0, 0, w, h);
        weather(q, w, h, rand, NIGHT, 1.3); skull(q, w / 2, h * 0.41, w * 0.33, BONE, NIGHT, rand);
      } else if (S.art === "dark") {
        note(q, w, h, INK, GREEN, { seals: [0.24], word: 0 });
        // Black dye has run over the half of it under the skull.
        const run = q.createLinearGradient(w * 0.36, 0, w * 0.66, h * 0.2); run.addColorStop(0, "rgba(20,22,22,0)"); run.addColorStop(1, "rgba(20,22,22,.94)"); q.fillStyle = run; q.fillRect(0, 0, w, h);
        weather(q, w, h, rand, INK, 0.9); skull(q, w * 0.68, h * 0.42, w * 0.2, BONE, NIGHT, rand);
      } else if (S.art === "green") { note(q, w, h, INK, GREEN, { seals: [], word: 0 }); weather(q, w, h, rand, INK, 0.9); skull(q, w / 2, h * 0.4, w * 0.29, BONE, INK, rand); }
      else if (S.art === "note") { note(q, w, h, INK, GREEN, { seals: [0.235], word: 0 }); weather(q, w, h, rand, INK, 0.8); skull(q, w * 0.64, h * 0.42, w * 0.21, BONE, INK, rand); }
      else { note(q, w, h, INK, GREEN, { seals: [0.5], word: 0 }); weather(q, w, h, rand, INK, 1); }
      // The cloths' seams, their reef bands and the folds of the hanging canvas.
      for (let i = 1; i < 11; i++) { q.fillStyle = dark ? "rgba(0,0,0,.4)" : "rgba(8,24,16,.38)"; q.fillRect(w * i / 11, 0, max(1, px * 0.035), h); }
      for (const v of [0.08, 0.17]) { q.fillStyle = "rgba(6,12,9,.42)"; q.fillRect(0, h * v, w, px * 0.09); }
      for (let i = 0; i < 26; i++) { const x = rand() * w, d = (0.02 + rand() * 0.05) * w, f = q.createLinearGradient(x - d, 0, x + d, 0), a = 0.05 + rand() * 0.13; f.addColorStop(0, "rgba(4,8,6,0)"); f.addColorStop(0.45, `rgba(4,8,6,${a})`); f.addColorStop(0.6, `rgba(236,240,216,${a * 0.6})`); f.addColorStop(1, "rgba(236,240,216,0)"); q.fillStyle = f; q.fillRect(x - d, 0, 2 * d, h); }
      const foot = q.createLinearGradient(0, h * 0.72, 0, h); foot.addColorStop(0, "rgba(6,10,8,0)"); foot.addColorStop(1, "rgba(6,10,8,.6)"); q.fillStyle = foot; q.fillRect(0, 0, w, h);
      // Torn: bites out of its foot and leeches, rents and shot holes.
      q.globalCompositeOperation = "destination-out"; q.fillStyle = "#000";
      const edge = (f, v) => { hang(S, f, v, V); return [V[0] * px + w / 2, (S.top - V[1]) * px]; };
      const bite = (x, y, dx, dy, r) => { q.beginPath(); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, d = r * (0.45 + 0.75 * rand()); q.lineTo(x + cos(a) * d * dx, y + sin(a) * d * dy); } q.fill(); };
      for (let i = 0; i < 30; i++) { const [x, y] = edge((i + rand()) / 30, 1); bite(x, y, 0.8, 0.6 + rand() * 1.5, px * (0.16 + 0.34 * rand())); }
      for (const f of [0, 1]) for (let i = 0; i < 16; i++) { const [x, y] = edge(f, 0.1 + 0.9 * (i + rand()) / 16); bite(x, y, 0.8, 1.2, px * (0.08 + 0.26 * rand())); }
      for (let i = 0; i < 6; i++) bite(w * (0.08 + 0.84 * rand()), h * (i & 1 ? 0.8 + 0.1 * rand() : 0.12 + 0.7 * rand()), 0.6 + rand() * 0.6, 0.6 + rand(), px * (0.1 + 0.2 * rand()));
      g.drawImage(s, 0, 0, w, h, (x1 - S.half) * px, (y1 - S.top) * px, w, h);
    }
    return c;
  };
    // Her planks papered over with old notes, darker and greener under the water: one sheet, `HULL_W` by `HULL_H` metres
  // about her middle from `HULL_Y` up, for both her sides and her transom.
  const HULL_W = 56, HULL_H = 16, HULL_Y = -3.8;
  const paintHull = () => {
    const px = 2048 / HULL_W, c = canvasOf(2048, round(HULL_H * px)), g = c.getContext("2d"), rand = mulberry32(2140), w = c.width, h = c.height;
    const bills = [[[26, 40, 30], [196, 200, 168]], [[18, 40, 28], [150, 176, 142]], [[24, 32, 26], [214, 212, 180]], [[14, 44, 30], [98, 146, 108]]].map(([ink, paper], i) => { const s = canvasOf(560, 240); note(s.getContext("2d"), 560, 240, ink, paper, { seals: i & 1 ? [0.5] : [0.27], word: i & 1 ? 0 : 0.7 }); return s; });
    const nw = 6.6 * px, nh = 2.83 * px, water = h - (0.6 - HULL_Y) * px;
    for (let j = 0; j * nh * 0.86 < h + nh; j++) for (let i = -1; i * nw * 0.9 < w + nw; i++) {
      const y = j * nh * 0.86, low = y > water - nh * 0.6;
      g.save(); g.translate(i * nw * 0.9 + (j & 1) * nw * 0.45 + (rand() - 0.5) * nw * 0.2 + nw / 2, y + (rand() - 0.5) * nh * 0.16); g.rotate((rand() - 0.5) * 0.12);
      g.fillStyle = "rgba(10,14,12,.5)"; g.fillRect(-nw / 2 + 2, -nh / 2 + 2, nw, nh);
      g.drawImage(bills[low ? 3 : floor(rand() * 3)], -nw / 2, -nh / 2, nw, nh); g.restore();
    }
    // Dyed by the sea below, browned and shadowed under the rail, the planks showing through.
    const wet = g.createLinearGradient(0, water - 2.4 * px, 0, h); wet.addColorStop(0, "rgba(12,40,28,0)"); wet.addColorStop(0.5, "rgba(12,38,27,.5)"); wet.addColorStop(1, "rgba(6,20,16,.85)"); g.fillStyle = wet; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 0.44 * px) { g.fillStyle = "rgba(8,11,10,.5)"; g.fillRect(0, y, w, 1.6); g.fillStyle = "rgba(230,234,214,.12)"; g.fillRect(0, y + 1.6, w, 1.2); for (let x = rand() * 4 * px; x < w; x += (2.5 + rand() * 3) * px) { g.fillStyle = "rgba(8,11,10,.5)"; g.fillRect(x, y, 1.5, 0.44 * px); } }
    weather(g, w, h, rand, NIGHT, 0.8); weather(g, w, h, rand, [40, 34, 24], 0.5);
    // Paper torn away to the dark wood.
    for (let i = 0; i < 46; i++) { const x = rand() * w, y = rand() * h, r = (0.1 + 0.4 * rand() * rand()) * px; g.fillStyle = `rgba(24,21,17,${0.6 + 0.35 * rand()})`; g.beginPath(); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, d = r * (0.4 + rand()); g.lineTo(x + cos(a) * d * 2.4, y + sin(a) * d * 0.7); } g.fill(); }
    return c;
  };
  const surfaceOf = (P, back) => pictured(P, P.rect, back);

  // ---------- her shape ----------
  const END = -24, step = (a, z, w) => ramp(z - w, z + w, a);
  /** Her rail's height `a` along her: up over the forecastle, and in two sweeps to the poop. */
  const sheer = (a) => { const q = 1 - step(a, G.quarter.z1, 1.1), p = 1 - step(a, G.poop.z1, 1.1), f = step(a, G.fore.z0, 1.1); return G.deck + G.rail + (G.quarter.top - G.deck) * q + (G.poop.top - G.quarter.top) * p + (G.fore.top - G.deck) * f + 2.3 * pow(clamp((a - 8) / 17, 0, 1), 2) + 1.2 * pow(clamp((-a - 12) / 12, 0, 1), 2); };
  const keel = (a) => -G.keel + 8.6 * pow(clamp((a - 9) / 16, 0, 1), 3) + 1.4 * pow(clamp((-a - 14) / 10, 0, 1), 2);
  const breadth = (a) => a < -19 ? lerp(L.shipHalf(CLASS, -19), 4.1, pow((-a - 19) / 5, 1.6)) : L.shipHalf(CLASS, a);
  const CLASS = { kind: "cursed", scale: 1 };
  /** How far out her side stands at (`a`, `y`): round in the bilge, fullest over the water, drawn in toward the rail. */
  const side = (a, y) => {
    const k = keel(a), t = clamp((y - k) / max(2.1 - k, 2.4), 0, 1), fine = clamp((a - 8) / 17, 0, 1), b = breadth(a) + 1.5 * fine * fine * clamp((y - 2) / 6, 0, 1);
    return 0.16 + b * pow(t, lerp(0.42, 1, fine)) * (1 - 0.1 * pow(clamp((y - 2.6) / 6, 0, 1), 1.3));
  };
  // Part `geo`, its face toward +z about its middle, stood on her side `s` (+1 port) at (`a`, `y`), `out` proud of it.
  const onSide = (geo, s, a, y, out = 0) => { const e = 0.3, dw = (side(a + e, y) - side(a - e, y)) / (2 * e), l = hypot(1, dw), nx = s / l, nz = -dw / l; return moved(turnedY(geo, atan2(nx, nz)), s * side(a, y) + nx * out, y, a + nz * out); };
  // A line down her side at the height `h(a)`, from her stern to where it meets her stem.
  const along = (s, h, n = 40) => { let a1 = 24.6; while (keel(a1) > h(a1) - 0.1) a1 -= 0.2; return Array.from({ length: n + 1 }, (_, i) => { const a = lerp(END, a1, i / n), y = h(a); return [s * side(a, y), y, a]; }); };

  const sailGeometry = (m) => {
    const g = geometry(), white = [255, 255, 255], nf = 20, nv = 16;
    for (const S of m.sails) for (const b of [0, 1]) {
      const grid = Array.from({ length: nf + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => { hang(S, i / nf, j / nv, V); return pushVert(g, V[0], V[1], m.z + 0.75 + V[2] - b * 0.05); }));
      for (let i = 0; i < nf; i++) for (let j = 0; j < nv; j++) faceN(g, [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]], [0, 0, b ? -1 : 1], white, 0.16);
    }
    g.smooth = true;
    return g;
  };

  const ship = cachedSteps(function* (slice = null) {
    const round_ = [], flat = [], lines = geometry(), rigR = [], rigF = [lines], fine = [], fineF = [];
    // ---- Her papered sides and transom, each in the frame its picture is laid on in.
    const paper = picture([-HULL_W / 2, HULL_Y, HULL_W, HULL_H], paintHull); yield* pause(slice);
    const white = [255, 255, 255], NA = 56, NY = 16, papers = [];
    for (const s of [1, -1]) {
      const g = geometry(), cols = Array.from({ length: NA + 1 }, (_, i) => { const a = lerp(END, G.bow - 0.05, i / NA); return Array.from({ length: NY + 1 }, (_, j) => { const y = lerp(keel(a), sheer(a), j / NY); return pushVert(g, -s * a, y, side(a, y)); }); });
      for (let i = 0; i < NA; i++) for (let j = 0; j < NY; j++) faceN(g, [cols[i][j], cols[i + 1][j], cols[i + 1][j + 1], cols[i][j + 1]], [0, j < 4 ? -0.3 : 0, 1], white, 0.1);
      g.smooth = true; g.imageSurface = surfaceOf(paper, [20, 26, 22]);
      papers.push({ geometry: g, yaw: s * PI / 2 });
    }
    {
      const g = geometry(), rows = Array.from({ length: 13 }, (_, j) => { const y = lerp(keel(END), sheer(END), j / 12), w = side(END, y); return Array.from({ length: 9 }, (_, i) => { const u = i / 4 - 1; return pushVert(g, -u * w, y, -END + 0.35 * (1 - u * u) + 0.06 * max(0, y - 3)); }); });
      for (let j = 0; j < 12; j++) for (let i = 0; i < 8; i++) faceN(g, [rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]], [0, 0, 1], white, 0.1);
      g.smooth = true; g.imageSurface = surfaceOf(paper, [20, 26, 22]); papers.push({ geometry: g, yaw: PI });
    }
    yield* pause(slice);
    // ---- Inside her: bulwarks, planked decks, the breaks between them with their stairs and doors.
    for (const s of [1, -1]) {
      const g = geometry(), rgb = hexToRgb("#2c2820"), cols = Array.from({ length: 49 }, (_, i) => { const a = lerp(END + 0.1, 24, i / 48); return [0, 1].map((j) => { const y = lerp(deckAt(a) - 0.1, sheer(a), j); return pushVert(g, s * max(0.05, side(a, y) - 0.28), y, a); }); });
      for (let i = 0; i < 48; i++) faceN(g, [cols[i][0], cols[i + 1][0], cols[i + 1][1], cols[i][1]], [-s, 0, 0], rgb);
      flat.push(g);
      const cap = geometry(), rail = hexToRgb(IVORY_D); let was = null;
      for (let i = 0; i <= 56; i++) { const a = lerp(END - 0.1, 24.7, i / 56), y = sheer(a) + 0.04, w = side(a, sheer(a)), ring = [[0.2, -0.14], [0.2, 0.08], [-0.36, 0.08], [-0.36, -0.14]].map(([dx, dy]) => pushVert(cap, s * max(0.02, w + dx), y + dy, a)); if (was) for (let q = 0; q < 3; q++) faceN(cap, [was[q], was[q + 1], ring[q + 1], ring[q]], q === 1 ? [0, 1, 0] : [q ? -s : s, 0, 0], rail); was = ring; }
      flat.push(cap);
    }
    for (const [a0, a1, y] of [[END, G.poop.z1, G.poop.top], [G.poop.z1, G.quarter.z1, G.quarter.top], [G.quarter.z1, G.fore.z0, G.deck], [G.fore.z0, 24.2, G.fore.top]]) {
      const g = geometry(), n = max(4, round((a1 - a0) / 1.4)), P = 14;
      for (let i = 0; i < n; i++) for (let p = 0; p < P; p++) { const za = lerp(a0, a1, i / n), zb = lerp(a0, a1, (i + 1) / n), wa = max(0.1, side(za, y) - 0.2), wb = max(0.1, side(zb, y) - 0.2), f0 = 2 * p / P - 1, f1 = 2 * (p + 1) / P - 1; quadN(g, [[f0 * wa, y, za], [f1 * wa, y, za], [f1 * wb, y, zb], [f0 * wb, y, zb]], [0, 1, 0], tone("#4a4438", 0.75 + 0.05 * ((i * 7 + p * 13) % 9))); }
      flat.push(g);
    }
    for (const [z, y0, y1, dir, st] of [[G.quarter.z1, G.deck, G.quarter.top, 1, G.quarter.stair], [G.fore.z0, G.deck, G.fore.top, -1, G.fore.stair], [G.poop.z1, G.quarter.top, G.poop.top, 1, G.poop.stair]]) {
      const w = side(z, y1) - 0.2;
      flat.push(box({ w: 2 * w, h: y1 - y0, d: 0.16, color: "#38332a", offset: { x: 0, y: (y0 + y1) / 2, z: z - dir * 0.05 } }));
      flat.push(box({ w: 1.1, h: 1.85, d: 0.1, color: TIMBER, offset: { x: 0, y: y0 + 0.92, z: z + dir * 0.06 } }), box({ w: 0.6, h: 0.5, d: 0.1, color: GLOW, emissive: 0.8, offset: { x: 0, y: y0 + 1.35, z: z + dir * 0.09 } }));
      for (const s of [1, -1]) {
        for (let i = 0; i < 9; i++) { const t = (i + 0.5) / 9; flat.push(box({ w: G.stairs[1] - G.stairs[0] - 0.2, h: 0.12, d: st / 9 + 0.05, color: i & 1 ? "#4d4739" : "#433d31", offset: { x: s * (G.stairs[0] + G.stairs[1]) / 2, y: lerp(y0, y1, t), z: z + dir * st * (1 - t) } })); }
        for (const e of G.stairs) flat.push(beam(s * e, y0, z + dir * st, s * e, y1, z, 0.16, TIMBER));
        // A rail across each break, open at the stairs.
        for (let x = 0.3; x < G.stairs[0]; x += 0.45) round_.push(moved(lathe({ profile: [[0.05, 0], [0.09, 0.3], [0.04, 0.62], [0.07, 0.95]], segments: 5, color: IVORY_D }), s * x, y1, z - dir * 0.15));
        flat.push(box({ w: G.stairs[0], h: 0.1, d: 0.16, color: IVORY_D, offset: { x: s * G.stairs[0] / 2, y: y1 + 1, z: z - dir * 0.15 } }));
      }
    }
    yield* pause(slice);
    // ---- Outside her: wales, the ports in their frames, channels, a ladder up each side.
    for (const s of [1, -1]) {
      for (const [h, r, hex] of [[() => 0.75, 0.15, "#20211b"], [(a) => 1.65 + 0.22 * pow(a / 12, 2) * 0.5, 0.11, IVORY_D], [(a) => 3.85 + 0.22 * pow(a / 12, 2) * 0.8, 0.13, IVORY_D], [(a) => sheer(a) - 0.72, 0.07, IVORY]]) round_.push(cord(along(s, h), r, hex, 5));
      for (const a of [...G.ports, 11.8, -10.8, -15, -19]) {
        const y = G.portY + (a > 11 ? 0.2 : a < -10 ? 0.15 : 0), gun = G.ports.includes(a);
        flat.push(onSide(box({ w: 1.5, h: 1.4, d: 0.12, color: IVORY }), s, a, y, 0.03), onSide(box({ w: 1.12, h: 1.02, d: 0.12, color: gun ? "#050606" : "#2b2d25" }), s, a, y, 0.07));
        if (!gun) flat.push(onSide(box({ w: 0.5, h: 0.42, d: 0.1, color: "#4a4d40" }), s, a, y, 0.12));
      }
      for (let y = 0.4; y < 5.2; y += 0.42) flat.push(onSide(box({ w: 0.95, h: 0.13, d: 0.26, color: IVORY_D }), s, 0.7, y, 0.12));
      for (const x of [0.12, 1.28]) flat.push(...[1.5, 3.3, 4.7].map((y) => onSide(box({ w: 0.1, h: 1.5, d: 0.16, color: TIMBER }), s, x, y, 0.1)));
      // Small lights under the sterncastle's rail and the forecastle's.
      for (const [a, y] of [[-10.4, 6.2], [-12.7, 6.25], [-15, 6.35], [-18.6, 8.2], [15, 5.6], [17.4, 5.8]]) flat.push(onSide(box({ w: 0.86, h: 0.8, d: 0.12, color: IVORY }), s, a, y, 0.02), onSide(box({ w: 0.58, h: 0.52, d: 0.12, color: a < 0 ? GLOW : "#15160f", emissive: a < 0 ? 0.42 : 0 }), s, a, y, 0.06));
      // The domed gallery on her quarter, glazed all round.
      const dome = lathe({ profile: [[0, 3.7], [0.3, 4], [0.95, 4.8], [1.3, 5.5], [1.42, 5.56], [1.42, 5.8], [1.28, 5.86], [1.28, 7.5], [1.5, 7.56], [1.5, 7.8], [1.3, 7.95], [1.05, 8.6], [0.55, 9.1], [0.16, 9.35], [0.2, 9.6], [0, 9.9]], segments: 16, color: "#8b8f7b" }), v = dome.verts;
      for (let i = 0; i < v.length; i += 3) v[i + 2] *= 1.75;
      const gx = side(-21.4, 6.4) - 0.2; round_.push(moved(dome, s * gx, 0, -21.4));
      for (let k = 0; k < 12; k++) { const an = (k + 0.5) / 12 * TAU, rib = (r, y) => [s * gx + cos(an) * r, y, -21.4 + sin(an) * r * 1.75]; round_.push(cord([rib(0.3, 4), rib(0.97, 4.8), rib(1.32, 5.5)], 0.06, IVORY_D, 4), cord([rib(1.32, 7.95), rib(1.07, 8.6), rib(0.57, 9.1), rib(0.16, 9.36)], 0.06, IVORY_D, 4)); }
      for (let k = -2; k <= 2; k++) { const an = k * 0.5, c = cos(an), q = sin(an), x = s * (gx + c * 1.3), z = -21.4 + q * 1.3 * 1.75, yaw = atan2(s * c, q / 1.75); flat.push(moved(turnedY(box({ w: 0.66, h: 1.34, d: 0.08, color: TIMBER }), yaw), x, 6.68, z), moved(turnedY(box({ w: 0.48, h: 1.14, d: 0.1, color: GLOW, emissive: 0.5 }), yaw), x + s * 0.02, 6.68, z), moved(turnedY(box({ w: 0.06, h: 1.16, d: 0.14, color: IVORY }), yaw), x + s * 0.02, 6.68, z), moved(turnedY(box({ w: 0.5, h: 0.06, d: 0.14, color: IVORY }), yaw), x + s * 0.02, 6.85, z)); }
      // The head's rails, sweeping from her bows to the figure at her stem.
      for (const [y, r, dip] of [[7.6, 0.13, 1.5], [6.4, 0.11, 1.1], [5.2, 0.1, 0.7]]) round_.push(cord(Array.from({ length: 9 }, (_, i) => { const t = i / 8, a = lerp(20.5, 28.4, t); return [s * lerp(side(20.5, y) + 0.05, 0.28, pow(t, 0.8)), y - dip * sin(PI * t) + 1.5 * t * t, a]; }), r, IVORY_D, 5));
      for (let k = 1; k < 6; k++) { const t = k / 6, a = lerp(20.5, 28.4, t), x = (y) => s * lerp(side(20.5, y) + 0.05, 0.28, pow(t, 0.8)); flat.push(beam(x(5.2), 5.2 - 0.7 * sin(PI * t) + 1.5 * t * t, a, x(7.6), 7.6 - 1.5 * sin(PI * t) + 1.5 * t * t, a, 0.1, IVORY_D)); }
      flat.push(beam(s * 2.2, 7.7, 20.4, s * 4.7, 8.1, 21.2, 0.34, TIMBER));
      fine.push(cord([[s * 4.6, 8, 21.2], [s * 4.6, 5.9, 21.2]], 0.05, ROPE)); fineF.push(beam(s * 4.6, 5.9, 21.2, s * 4.6, 3, 21.2, 0.2, IRON), beam(s * 4.6, 3, 21.2, s * 4.6, 3.8, 22.3, 0.17, IRON), beam(s * 4.6, 3, 21.2, s * 4.6, 3.8, 20.1, 0.17, IRON), beam(s * 3.8, 5.6, 21.2, s * 5.4, 5.6, 21.2, 0.18, TIMBER));
    }
    // A carved post up each corner of her stern, where her sides meet the transom.
    for (const s of [1, -1]) round_.push(cord(Array.from({ length: 9 }, (_, i) => { const y = lerp(keel(END) + 0.2, sheer(END) + 0.1, i / 8); return [s * (side(END, y) - 0.06), y, END - 0.03 - 0.03 * max(0, y - 3)]; }), 0.24, IVORY_D, 7));
    // Her stem and keel, the stern's windows in two rows, a carved arch over them, her rudder and three lanterns.
    round_.push(cord([...[4, 10, 14, 17, 19.5, 21.5, 23.2, 24.6].map((a) => [0, keel(a), a]), [0, 6.6, 26.2], [0, 7.9, 27.6], [0, 8.8, 28.8]], [0.2, 0.22, 0.24, 0.26, 0.28, 0.3, 0.33, 0.36, 0.36, 0.32, 0.26], TIMBER, 6));
    for (const [y, n, w] of [[5.6, 5, 0.86], [8.1, 4, 0.8]]) for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 1.35, z = END - 0.42 - 0.06 * (y - 3); flat.push(box({ w: w + 0.24, h: 1.62, d: 0.16, color: IVORY, offset: { x, y, z } }), box({ w, h: 1.36, d: 0.16, color: GLOW, emissive: 0.5, offset: { x, y, z: z - 0.05 } }), box({ w: 0.07, h: 1.4, d: 0.16, color: IVORY, offset: { x, y, z: z - 0.09 } }), box({ w, h: 0.07, d: 0.16, color: IVORY, offset: { x, y: y + 0.2, z: z - 0.09 } })); }
    for (const y of [4.55, 6.85, 9.35]) flat.push(box({ w: 2 * side(END, y) + 0.3, h: 0.24, d: 0.5, color: IVORY_D, offset: { x: 0, y, z: END - 0.4 - 0.06 * (y - 3) } }));
    round_.push(cord(Array.from({ length: 13 }, (_, i) => { const u = i / 6 - 1; return [u * 4.1, 11 + 1.5 * sqrt(max(0, 1 - u * u)), END - 1.1]; }), 0.24, IVORY, 6));
    { const g = geometry(), P = Array.from({ length: 13 }, (_, i) => { const u = i / 6 - 1; return [u * 4.05, 11 + 1.5 * sqrt(max(0, 1 - u * u))]; }); for (let i = 0; i < 12; i++) for (const d of [-1, 1]) quadN(g, [[P[i][0], 9.9, END - 1.05 + d * 0.06], [P[i + 1][0], 9.9, END - 1.05 + d * 0.06], [P[i + 1][0], P[i + 1][1], END - 1.05 + d * 0.06], [P[i][0], P[i][1], END - 1.05 + d * 0.06]], [0, 0, d], hexToRgb("#2d2f27")); flat.push(g); }
    flat.push(bevelBox({ w: 0.34, h: 5.4, d: 1.5, color: TIMBER, bevel: 0.08, offset: { x: 0, y: -0.3, z: END - 0.8 } }));
    const lantern = (x, y, z, s) => { flat.push(beam(x, y - 2 * s, z + 0.5, x, y - 0.5 * s, z, 0.12, IRON)); round_.push(moved(lathe({ profile: [[0, -0.5 * s], [0.34 * s, -0.4 * s], [0.44 * s, 0.35 * s], [0.2 * s, 0.6 * s], [0, 0.7 * s]], segments: 8, color: GLOW, emissive: 1 }), x, y, z), moved(lathe({ profile: [[0, 0.55 * s], [0.52 * s, 0.4 * s], [0.4 * s, 0.6 * s], [0.12 * s, 0.86 * s], [0.14 * s, 1 * s], [0, 1.15 * s]], segments: 8, color: IRON }), x, y, z), moved(lathe({ profile: [[0.2 * s, -0.64 * s], [0.46 * s, -0.44 * s], [0.38 * s, -0.36 * s]], segments: 8, color: IRON }), x, y, z)); for (let k = 0; k < 4; k++) { const an = (k + 0.5) / 4 * TAU; flat.push(beam(x + cos(an) * 0.37 * s, y - 0.42 * s, z + sin(an) * 0.37 * s, x + cos(an) * 0.47 * s, y + 0.42 * s, z + sin(an) * 0.47 * s, 0.06, IRON)); } };
    lantern(0, 14, END - 0.7, 1.25); lantern(-3.2, 12.9, END - 0.5, 1); lantern(3.2, 12.9, END - 0.5, 1);
    // The figure at her stem: a horned skull thrust out over the water, its jaw hanging, its eyes alight.
    {
      const at = (geo, sx, sy, sz, x, y, z) => { const v = geo.verts; for (let i = 0; i < v.length; i += 3) { v[i] *= sx; v[i + 1] *= sy; v[i + 2] *= sz; } return moved(geo, x, y, z); }, orb = (hex, seg = 12, em = 0) => lathe({ profile: Array.from({ length: 9 }, (_, i) => { const a = i / 8 * PI; return [sin(a), -cos(a)]; }), segments: seg, color: hex, emissive: em });
      round_.push(at(orb("#6f7060"), 0.82, 0.86, 1.05, 0, 9.8, 29.3), at(orb("#777866"), 0.56, 0.42, 0.8, 0, 9.25, 30.1), at(orb("#5d5e50"), 0.46, 0.2, 0.85, 0, 8.45, 30), at(orb("#55564a"), 0.66, 1, 0.9, 0, 8.7, 28.6));
      for (const s of [1, -1]) {
        round_.push(at(orb("#0c0d0a", 8), 0.25, 0.23, 0.2, s * 0.36, 9.85, 30.12), at(orb(GLOW, 6, 1), 0.1, 0.09, 0.08, s * 0.37, 9.85, 30.3), cord([[s * 0.5, 10.3, 29.2], [s * 1.1, 11.1, 28.8], [s * 1.5, 12, 27.9], [s * 1.3, 12.7, 27]], [0.27, 0.22, 0.13, 0.02], "#4c4a3d", 7), cord([[s * 0.5, 8.8, 28.4], [s * 1.2, 8, 28], [s * 1.35, 7, 27], [s * 0.9, 6.4, 26.2]], [0.2, 0.17, 0.12, 0.05], "#55564a", 6));
        for (let k = 0; k < 4; k++) fineF.push(box({ w: 0.09, h: 0.24, d: 0.09, color: "#c4c4ae", offset: { x: s * (0.34 - k * 0.05), y: 8.92, z: 30 + k * 0.19 } }), box({ w: 0.08, h: 0.2, d: 0.08, color: "#c4c4ae", offset: { x: s * (0.3 - k * 0.04), y: 8.7, z: 30 + k * 0.19 } }));
      }
    }
    // On deck: a grating over the hold, casks and a capstan, and her wheel.
    flat.push(bevelBox({ w: 3, h: 0.3, d: 4, color: TIMBER, bevel: 0.06, offset: { x: 0, y: G.deck + 0.15, z: 2.4 } }));
    for (let k = -3; k <= 3; k++) fineF.push(box({ w: 0.12, h: 0.1, d: 3.6, color: SPAR, offset: { x: k * 0.4, y: G.deck + 0.34, z: 2.4 } }), box({ w: 2.7, h: 0.1, d: 0.12, color: SPAR, offset: { x: 0, y: G.deck + 0.36, z: 2.4 + k * 0.5 } }));
    for (const [x, z] of [[-3.4, -2.4], [-3.5, -3.5], [3.4, 5.2], [3.2, 6.3]]) fine.push(moved(lathe({ profile: [[0, 0], [0.36, 0], [0.46, 0.5], [0.36, 1], [0, 1]], segments: 10, color: "#4a4234" }), x, G.deck, z));
    { const y = G.quarter.top, z = G.helm; round_.push(moved(turnedX(torus(0.62, 0.07, SPAR, 0, 16, 5), PI / 2), 0, y + 1.25, z)); flat.push(box({ w: 0.24, h: 1.3, d: 0.4, color: TIMBER, offset: { x: 0, y: y + 0.65, z: z + 0.3 } })); for (let k = 0; k < 4; k++) { const an = k / 4 * PI, c = cos(an) * 0.85, q = sin(an) * 0.85; flat.push(beam(-c, y + 1.25 - q, z, c, y + 1.25 + q, z, 0.07, SPAR)); } }
    const hull = shaded(round_, flat); yield* pause(slice);

    // ---- Her rig: masts, tops, yards, bowsprit, stays and shrouds.
    const SPRIT = [[0, 7.4, 19.5], [0, 9.9, 26], [0, 12.6, 33], [0, 14.2, 37]];
    rigR.push(cord(SPRIT, [0.4, 0.36, 0.24, 0.1], SPAR, 8));
    for (const t of [0.2, 0.34, 0.5]) rigR.push(cord([[0, 7.4 + 6.8 * t - 0.55, 19.5 + 17.5 * t - 0.2], [0, 7.4 + 6.8 * t + 0.55, 19.5 + 17.5 * t + 0.1]], 0.46, IRON, 6));
    const stay = (a, b, r = 0.055) => rigR.push(cord([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.012 * hypot(a[1] - b[1], a[2] - b[2]), (a[2] + b[2]) / 2], b], r, TAR));
    const [F, M, Z] = RIG;
    stay([0, F.top - 2, F.z], SPRIT[3]); stay([0, F.tops, F.z], SPRIT[2], 0.075); stay([0, F.top - 6, F.z], SPRIT[2]);
    stay([0, M.top - 2, M.z], [0, F.top - 5, F.z]); stay([0, M.tops, M.z], [0, G.fore.top + 0.4, 13.4], 0.075); stay([0, Z.top - 2, Z.z], [0, M.tops, M.z]);
    for (const s of [1, -1]) { stay([0, M.top - 3, M.z], [s * 4.4, sheer(-15), -15]); stay([0, Z.top - 2, Z.z], [s * 3.6, sheer(-23), -23]); stay([0, F.top - 3, F.z], [s * 5, sheer(2.6), 2.6]); }
    for (const m of RIG) {
      const k = m.top / 42, foot = deckAt(m.z);
      rigR.push(moved(turn([[0, foot - 0.2], [0.62 * k, foot - 0.2], [0.5 * k, m.tops], [0.32 * k, m.tops + 3], [0.2 * k, m.top], [0, m.top]], 12, SPAR), 0, 0, m.z));
      for (let y = foot + 2.4; y < m.tops - 1.5; y += 2.6) rigR.push(moved(lathe({ profile: [[0.5 * k, -0.17], [0.68 * k, -0.17], [0.68 * k, 0.17], [0.5 * k, 0.17]], segments: 12, color: "#1b1a17" }), 0, y, m.z));
      // The fighting top, a round basket on brackets, and a smaller one under the head.
      for (const [y, r] of [[m.tops, 1.9 * k], [m.top - 2.1, 0.8 * k]]) {
        rigR.push(moved(turn([[0.3 * k, -1.1 * r], [r * 0.62, -0.3 * r], [r, -0.1], [r, 0.12], [0.3 * k, 0.12]], 14, SPAR_D), 0, y, m.z), moved(torus(r * 0.98, 0.07, IVORY_D, 0, 16, 5), 0, y + 0.85 * min(1, r), m.z));
        for (let q = 0; q < 12; q++) { const an = q / 12 * TAU; rigF.push(box({ w: 0.08, h: 0.8 * min(1, r), d: 0.08, color: IVORY_D, offset: { x: cos(an) * r * 0.97, y: y + 0.45 * min(1, r), z: m.z + sin(an) * r * 0.97 } })); }
      }
      // Shrouds from the top down to a channel on each side, netted with ratlines, and a lighter pair above.
      const n = m === Z ? 4 : 6, span = m === Z ? 2.6 : 4.8;
      for (const s of [1, -1]) {
        const head = [s * 0.4 * k, m.tops - 0.3, m.z], feet = Array.from({ length: n }, (_, i) => { const a = m.z + 0.9 - span * i / (n - 1), y = sheer(a) + 0.1; return [s * (side(a, sheer(a)) + 0.5), y - 0.3, a]; });
        for (const f of feet) { rigR.push(cord([head, f], 0.05, TAR)); rigF.push(box({ w: 0.2, h: 0.42, d: 0.2, color: TAR, offset: { x: f[0], y: f[1] + 0.2, z: f[2] } }), beam(f[0], f[1], f[2], s * (side(f[2], f[1] - 1.4) + 0.04), f[1] - 1.4, f[2], 0.06, IRON)); }
        rigF.push(box({ w: 0.75, h: 0.14, d: span + 0.7, color: IVORY_D, offset: { x: s * (side(m.z + 0.9 - span / 2, sheer(m.z + 0.9 - span / 2)) + 0.3), y: feet[floor(n / 2)][1], z: m.z + 0.9 - span / 2 } }));
        const on = (f, t) => [lerp(f[0], head[0], t), lerp(f[1], head[1], t), lerp(f[2], head[2], t)], rungs = round((head[1] - feet[0][1]) * 0.9 / 0.5);
        for (let r = 1; r <= rungs; r++) { const t = 0.9 * r / rungs + 0.03; ribbon(lines, on(feet[0], t), on(feet[n - 1], t), 0.06, hexToRgb(TAR)); }
        const up = [s * 0.18, m.top - 2.4, m.z]; for (const dz of [-1.1, 0, 1.1]) rigR.push(cord([up, [s * 1.75 * k, m.tops + 0.2, m.z + dz * k]], 0.04, TAR));
      }
      for (const S of m.sails) {
        const arm = S.head + 1.1, y = S.top + 0.24, z = m.z + 0.62;
        rigR.push(moved(turnedZ(turn([[0, -arm], [0.11, -arm], [0.27, -arm * 0.3], [0.27, arm * 0.3], [0.11, arm], [0, arm]], 8, SPAR_D), PI / 2), 0, y, z));
        // Bolt ropes round the cloth, its sheets and braces, the lashings along its head.
        for (const f of [0, 1]) rigR.push(cord(Array.from({ length: 11 }, (_, i) => { hang(S, f, i / 10, V); return [V[0], V[1], m.z + 0.74 + V[2]]; }), 0.05, ROPE));
        for (const s of [1, -1]) {
          hang(S, s > 0 ? 1 : 0, 1, V);
          const clew = [V[0], V[1], m.z + 0.74 + V[2]], low = S === m.sails[m.sails.length - 1], a = m.z - 9 < END ? -22 : m.z - 9;
          rigR.push(cord([clew, low ? [s * side(m.z - 4, sheer(m.z - 4)), sheer(m.z - 4), m.z - 4] : [s * (m.sails[1].head + 0.6), m.sails[1].top + 0.3, m.z + 0.6]], 0.045, ROPE), cord([[s * arm, y, z], [s * 0.3, min(m.top - 1, y + 4), m.z]], 0.04, ROPE), cord([[s * arm, y, z], [s * side(a, sheer(a)), sheer(a), a]], 0.035, ROPE));
          fine.push(cord(Array.from({ length: 7 }, (_, q) => { const t = q / 6; return [s * lerp(0.4, arm * 0.95, t), y - 0.3 - 0.6 * sin(PI * t), z - 0.3]; }), 0.03, TAR));
          for (const [bx, by, bz] of [[s * arm * 0.96, y - 0.28, z], clew]) fineF.push(box({ w: 0.2, h: 0.32, d: 0.16, color: TAR, offset: { x: bx, y: by, z: bz } }));
        }
        for (let q = 0; q < 16; q++) fineF.push(box({ w: 0.07, h: 0.5, d: 0.56, color: ROPE, offset: { x: lerp(-S.head, S.head, (q + 0.5) / 16), y: y - 0.08, z } }));
      }
    }
    const rig = shaded(rigR, rigF); yield* pause(slice);

    // ---- Her sails, a mast at a time.
    const sails = [], pictures = [];
    for (let i = 0; i < RIG.length; i++) {
      const P = sailsPicture(RIG[i], i < 2 ? 48 : 40, 77 + i * 31), g = sailGeometry(RIG[i]);
      g.imageSurface = surfaceOf(P, [30, 38, 32]); sails.push({ geometry: g, yaw: 0 }); pictures.push(P);
      yield* pause(slice);
    }

    // ---- Her guns, the black cannon every ship carries (scene-keep.js `shipGunNodes`), each its carriage's foot inside her
    // port, and the lids over them.
    const S = G.gun, gunAt = [1, -1].flatMap((sx) => G.ports.map((p) => [sx * (L.shipHalf(CLASS, p) - 1.5 - 0.25 * S), G.portY - KM.CANNON.y * S, p, sx, S]));
    const lids = [1, -1].flatMap((s) => G.ports.map((a) => onSide(turnedX(bevelBox({ w: 1.16, h: 0.09, d: 0.95, color: IVORY_D, bevel: 0.02 }), -0.3), s, a, G.portY + 0.78, 0.5)));
    for (let k = 0; k < 90; k++) { const s = k & 1 ? 1 : -1, a = lerp(-22, 21, k / 90); fineF.push(onSide(box({ w: 0.09, h: 0.09, d: 0.06, color: BRASS }), s, a, 3.85 + 0.22 * pow(a / 12, 2) * 0.8, 0.14)); }
    return { hull, papers, sails, rig, detail: noShadow(shaded(fine, fineF)), gunAt, gunLids: noShadow(merge(...lids)), pictures: [paper, ...pictures] };
  });
  // The deck she has at `a`, off the stairs.
  const deckAt = (a) => a >= G.fore.z0 ? G.fore.top : a <= G.poop.z1 ? G.poop.top : a <= G.quarter.z1 ? G.quarter.top : G.deck;
  // Her papers and sails without pictures: each face in its picture's own colour at its middle, torn places left out.
  const plain = cached(() => {
    const S = ship(), read = new Map(S.pictures.map((P) => [P, P.read()]));
    const of = (part) => {
      const g = part.geometry, P = g.imageSurface.picture, { width: w, height: h, data: d } = read.get(P), [x0, y0, rw, rh] = P.rect, faces = [];
      for (const f of BL.keepPack.facesOf(g)) {
        let x = 0, y = 0; for (const i of f.i) { x += g.verts[i * 3] / f.i.length; y += g.verts[i * 3 + 1] / f.i.length; }
        const o = (clamp(floor((1 - (y - y0) / rh) * h), 0, h - 1) * w + clamp(floor((x - x0) / rw * w), 0, w - 1)) * 4;
        if (d[o + 3] > 20) faces.push({ ...f, color: [d[o], d[o + 1], d[o + 2]] });
      }
      return { geometry: BL.keepPack.kept({ ...g, faces, imageSurface: undefined }, 64), yaw: part.yaw };
    };
    return { papers: S.papers.map(of), sails: S.sails.map(of) };
  });
  // Where the wind plays on her sails (scene-keep.js `windUpdate`), as the longship's `sails` has it.
  const sails = () => RIG.flatMap((m) => m.sails.map((S) => ({ yaw: 0, z: m.z + 0.74, half: S.half, at: (f, v, out) => hang(S, f, v, out) })));
  BL.keepCursed = { ship, plain, sails, LIGHTS, FIRES };
})();
