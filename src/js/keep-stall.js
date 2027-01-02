// Old Gunnar's shipwright's hall (keep-layout.js `STALL`), out over the water inside Valhodl's shipyard quay, after the maintainer's
// own picture of a merchant's stall: carved oak posts topped with dragons, a black canopy sagging between them with knotwork
// and the fleet's dragon on it, planked walls hung with a shipwright's tools, a counter with furs and a shield before it, and
// iron lanterns; and Aras-Son's Armory across the stair's foot (`ARMS`), the same hall under another name with weapons on its walls. Its flat faces are pictures and its solid pieces meshes, both modelled in Blender (keep-stall-data.js); the
// cloths are painted here with the ships' own brushes (keep-longship.js `kit`).
//
// All in the stall's own frame, its front's middle on the quay's edge at the origin: +x toward the bridge, +z out over the
// quay, the floor at 0. `parts()` is a list of how each piece stands: `geometry`, `x`, `y`, `z`, turned by `roll`, then `pitch`,
// then `yaw`, sized `k` (`kx`, `ky` apart where it is stretched); `on` is what it goes out of sight with (`canopy`, or the `back`,
// `left` or `right` wall), none for what always stands. `parts`, `far` and `fires` take which hall (`STALL.id`). `far()` is all of it as one plain geometry for a view from off, `LAMPS`
// (`true` at its end those before and behind Gunnar, paler than fire so his colours show) and `fires()` where its light comes from, and `holo(id)` what turns in light over a ring, about its own middle.
(() => {
  "use strict";
  const BL = window.BL, L = BL.keepLayout, DATA = BL.keepStallData, S = L.STALL, ARMS = L.ARMS, SHIP = BL.keepLongship, KIT = SHIP.kit;
  const { geometry, pushVert, face, box, bevelBox, lathe, merge, moved, turnedZ, noShadow, cached, cachedSteps, scopedMap, beam } = BL.models;
  const { canvasOf, rgba, line, plait, star, runes, weather, specks, stamp, OOGA, beaker, paintShield, ORANGE, SHIELD } = KIT, { mulberry32 } = BL.math;
  const { sin, cos, abs, min, max, floor, PI, TAU, clamp, lerp, pause, picture, pictured } = BL.keepSculpt, { round, hypot, atan2 } = Math;
  const WHITE = [255, 255, 255], OAK = "#3a281b", OAK_D = "#241811", IRON = "#26262a", INK = rgba(ORANGE), GAP = "rgb(20,16,15)", CLOTH = [30, 27, 28];

  // ---------- the pictures ----------
  const bytes = (s) => { const t = atob(s), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out; };
  // Each is painted when it is first needed and let go once its texture is up (keep-sculpt.js `picture`): `paint` returns its canvas.
  const shown = (P, rect, back = [44, 30, 21]) => pictured(P, rect, back);
  // A baked face, plain until its picture is read, `dark` of it taken off.
  const panel = (() => {
    const made = {};
    return (name, dark = 0.33) => made[name] ||= (() => {
      const D = DATA.panel[name], image = new Image(), P = picture(null, () => {
        const c = canvasOf(D.px[0], D.px[1]), g = c.getContext("2d");
        g.fillStyle = "#2c1e15"; g.fillRect(0, 0, c.width, c.height);
        if (image.complete && image.naturalWidth) { g.drawImage(image, 0, 0, c.width, c.height); g.fillStyle = `rgba(16,9,5,${dark})`; g.fillRect(0, 0, c.width, c.height); }
        return c;
      });
      P.size = D.size; image.onload = () => { P.version++; }; image.src = D.src;
      return P;
    })();
  })();
  // A flat face `pts` (counterclockwise from ahead) under a picture laid over `rect` of it.
  const flat = (pts, P, rect, em = 0.06, both = false) => {
    const g = geometry(); face(g, pts.map(([x, y]) => pushVert(g, x, y, 0)), WHITE, { emissive: em });
    if (both) face(g, pts.map(([x, y]) => pushVert(g, x, y, -0.02)).reverse(), WHITE, { emissive: em });
    g.imageSurface = shown(P, rect); return g;
  };
  // A whole baked face standing on its foot, its middle at 0.
  const standing = (name) => { const P = panel(name), [w, h] = P.size; return flat([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]], P, [-w / 2, 0, w, h]); };
  const outline = (d) => { const p = new Path2D(); for (const ring of d.split(";")) { const q = ring.split(","); for (let i = 0; i < q.length; i += 2) p[i ? "lineTo" : "moveTo"](+q[i], +q[i + 1]); p.closePath(); } return p; };
  // The fleet's dragon off its mainsail (keep-longship-data.js `sail`) about (x, y), `w` broad.
  const emblem = (g, x, y, w, flip = 1) => {
    const D = BL.keepLongshipData.sail, k = w / 1150; g.save(); g.translate(x, y); g.scale(k * flip, k); g.translate(-820, -500);
    g.fillStyle = "rgba(122,38,13,.95)"; g.fill(outline(D.flame), "evenodd"); g.fillStyle = INK; g.fill(outline(D.dragon), "evenodd"); g.restore();
  };
  const cloth = (g, w, h, rand) => {
    g.fillStyle = rgba(CLOTH); g.fillRect(0, 0, w, h);
    for (let i = 0; i < w * h / 900; i++) { const x = rand() * w, y = rand() * h, t = rand() < 0.5; line(g, [[x, y], [x + (rand() - 0.5) * 4, y + 6 + rand() * 40]], 0.6 + rand(), t ? `rgba(8,6,7,${0.45 * rand()})` : `rgba(110,98,92,${0.16 * rand()})`); }
  };
  const wear = (g, w, h, rand) => { specks(g, w, h, rand, round(w * h / 1500), 1.7, rgba(CLOTH)); for (let i = 0; i < 9; i++) { const x = rand() * w, y = rand() * h, r = 30 + rand() * 90, q = g.createRadialGradient(x, y, 1, x, y, r); q.addColorStop(0, "rgba(10,7,7,.4)"); q.addColorStop(1, "rgba(10,7,7,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); } };

  // ---------- the canopy ----------
  // The awning hung over the front, a bay at a time, `BAY` broad: from the front beam out and down to the eave, sagging between
  // its posts; `p`, a point of it, `f` across and `v` down.
  const BAY = 7.4, HI = 6.95, LO = 5.0;
  const awn = (f, v, out) => {
    const s = sin(PI * clamp(f, 0, 1)), fold = 0.05 * v * sin(f * 31) * (0.5 + 0.5 * sin(f * 9 + 1));
    out[0] = (f - 0.5) * BAY; out[1] = lerp(HI, LO, v) - v * v * 0.42 * s * s; out[2] = -0.45 + 1.55 * v ** 0.85 - 0.13 * sin(PI * v) * (0.4 + s) + fold; return out;
  };
  const AW = { x: -BAY / 2, y: LO - 0.52, w: BAY, h: HI - LO + 0.62, px: 132 };
  const paintAwning = cached(() => picture(null, () => {
    const A = AW, c = canvasOf(A.w * A.px, A.h * A.px), g = c.getContext("2d"), rand = mulberry32(713), q = [0, 0, 0];
    const at = (f, v) => { awn(f, v, q); return [(q[0] - A.x) * A.px, c.height - (q[1] - A.y) * A.px]; };
    cloth(g, c.width, c.height, rand);
    const band = (from, to, fix, half, n, w) => {
      const p = (t, e) => fix.f === undefined ? at(lerp(from, to, t), fix.v + e * half) : at(fix.f + e * half, lerp(from, to, t));
      g.fillStyle = "rgba(92,30,12,.55)"; g.beginPath(); for (let i = 0; i <= 40; i++) g.lineTo(...p(i / 40, 1.12)); for (let i = 40; i >= 0; i--) g.lineTo(...p(i / 40, -1.12)); g.fill();
      plait(g, p, n, w, INK, GAP); for (const e of [-1.2, 1.2]) line(g, Array.from({ length: 41 }, (_, i) => p(i / 40, e)), 3.6, INK);
    };
    for (const f of [0.052, 0.948]) band(0, 0.78, { f }, 0.026, 7, 6.4);
    for (const f of [0.15, 0.85]) band(0, 0.78, { f }, 0.017, 9, 4.6);
    band(0, 1, { v: 0.892 }, 0.07, 32, 6.4);
    { const [x, y] = at(0.5, 0.4); emblem(g, x, y, c.width * 0.36); }
    wear(g, c.width, c.height, rand);
    return c;
  }));
  const awning = (P, flip) => {
    const g = geometry(), nu = 26, nv = 7, q = [0, 0, 0], A = AW;
    for (const b of [1, -1]) {
      const G = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => { awn(i / nu, j / nv, q); return pushVert(g, q[0], q[1] - (b < 0 ? 0.02 : 0), q[2] - (b < 0 ? 0.03 : 0)); }));
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const f = [G[i][j + 1], G[i + 1][j + 1], G[i + 1][j], G[i][j]]; face(g, b > 0 ? f : f.reverse(), WHITE, { emissive: 0.1 }); }
    }
    g.smooth = true; g.imageSurface = shown(P, flip ? [-A.x, A.y, -A.w, A.h] : [A.x, A.y, A.w, A.h], CLOTH); return g;
  };
  // The roof behind it, a bay of either slope `long` up it, in its own plane, sagging between its rafters.
  const roofing = () => picture(null, () => {
    const w = 7.6, h = 9.9, c = canvasOf(w * 62, h * 62), g = c.getContext("2d"), rand = mulberry32(911), W = c.width, H = c.height;
    cloth(g, W, H, rand);
    for (const x of [0.055, 0.945]) { plait(g, (t, e) => [W * x + e * W * 0.034, H * t], 34, 4, INK, GAP); for (const e of [-1, 1]) line(g, [[W * x + e * W * 0.044, 0], [W * x + e * W * 0.044, H]], 2.4, INK); }
    for (let y = 60; y < H; y += 92) { line(g, [[0, y], [W, y]], 1.6, "rgba(6,4,4,.8)"); line(g, [[0, y + 2], [W, y + 2]], 1, "rgba(120,104,96,.2)"); }
    wear(g, W, H, rand); return c;
  });
  const slope = (P, long) => {
    const g = geometry(), nu = 10, nv = 8;
    for (const b of [1, -1]) {
      const G = Array.from({ length: nu + 1 }, (_, i) => Array.from({ length: nv + 1 }, (_, j) => { const s = sin(PI * i / nu), v = j / nv; return pushVert(g, (i / nu - 0.5) * 7.6, v * long, -0.3 * s * s * sin(PI * (0.12 + 0.76 * v)) - (b < 0 ? 0.03 : 0)); }));
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const f = [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]]; face(g, b > 0 ? f : f.reverse(), WHITE, { emissive: 0.08 }); }
    }
    g.smooth = true; g.imageSurface = shown(P, [-3.8, 0, 7.6, 9.9], CLOTH); return g;
  };

  // The board over its front that names it, `w` by `h`: the canopy's black, edged in its knotwork, the land's carved letters
  // (keep-models.js `keepFont`) burning on it.
  const NAME = { ship: "SHIPWRIGHT", arms: "ARMORY", war: "SHIPWARS", w: 9.9, h: 1.72, px: 150 };
  const nameboard = (id) => {
    const { w, h } = NAME, P = picture(null, () => {
      const { [id]: text, w, h, px } = NAME, c = canvasOf(w * px, h * px), g = c.getContext("2d"), W = c.width, H = c.height, rand = mulberry32(419), face = (n) => `400 ${n}px "${BL.keepFont.family}", serif`;
      cloth(g, W, H, rand); for (const y of [0.34, 0.67]) { line(g, [[0, H * y], [W, H * y]], 3, "rgba(6,4,4,.85)"); line(g, [[0, H * y + 3], [W, H * y + 3]], 1.4, "rgba(120,104,96,.22)"); }
      for (const x of [0.034, 0.966]) { plait(g, (t, e) => [W * x + e * W * 0.019, H * lerp(0.05, 0.95, t)], 6, 7, INK, GAP); for (const e of [-1, 1]) line(g, [[W * x + e * W * 0.024, 0], [W * x + e * W * 0.024, H]], 4, INK); }
      for (const y of [0.035, 0.965]) line(g, [[W * 0.058, H * y], [W * 0.942, H * y]], 5, INK);
      wear(g, W, H, rand);
      // As large as the board takes, about its middle.
      g.font = face(100); const m = g.measureText(text), size = 100 * min(W * 0.835 / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight), H * 0.79 / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent)), k = size / 100;
      const x = W / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2 * k, y = H / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 * k, ink = g.createLinearGradient(0, H * 0.12, 0, H * 0.88);
      g.font = face(size); g.lineJoin = "round"; g.shadowColor = "rgba(228,80,16,.75)"; g.shadowBlur = 34; g.fillStyle = "rgb(70,22,8)"; g.fillText(text, x, y); g.shadowBlur = 0; g.shadowColor = "transparent";
      // Cut proud of the board: its shade below, its lit edge above, its face between.
      g.lineWidth = 9; g.strokeStyle = "rgba(10,6,5,.95)"; g.strokeText(text, x + 3, y + 5); g.fillStyle = "#7a2a0c"; g.fillText(text, x + 3, y + 5); g.fillStyle = "#ffe0a8"; g.fillText(text, x - 1.5, y - 2.5);
      ink.addColorStop(0, "#ffb457"); ink.addColorStop(0.5, "#f98324"); ink.addColorStop(1, "#dc5512"); g.fillStyle = ink; g.fillText(text, x, y);
      return c;
    });
    return flat([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], P, [-w / 2, -h / 2, w, h], 0.5);
  };

  // The runner on the floor inside the middle of its front, `w` across and `h` in: its keeper's name to whoever comes in, its letters
  // drawn out `tall` for an eye that sees them aslant, and an arrow past it to his counter.
  const MAT = { ship: "OLD GUNNAR", arms: "ARAS-SON", w: 5.4, h: 6.1, px: 130, tall: 2.35 };
  const mat = (id) => {
    const { w, h } = MAT, P = picture(null, () => {
      const { [id]: text, w, h, px, tall } = MAT, c = canvasOf(w * px, h * px), g = c.getContext("2d"), W = c.width, H = c.height, rand = mulberry32(523), face = (n) => `400 ${n}px "${BL.keepFont.family}", serif`;
      cloth(g, W, H, rand);
      for (const s of [0, 1]) { plait(g, (t, e) => [abs(s * W - W * 0.055) + e * W * 0.03, H * lerp(0.012, 0.988, t)], 26, 6, INK, GAP); for (const x of [0.012, 0.098]) line(g, [[abs(s * W - W * x), 0], [abs(s * W - W * x), H]], 4, INK); }
      for (const y of [0.012, 0.988]) line(g, [[W * 0.098, H * y], [W * 0.902, H * y]], 6, INK);
      wear(g, W, H, rand);
      const glow = (draw) => { g.shadowColor = "rgba(228,80,16,.7)"; g.shadowBlur = 26; draw("#7a2a0c"); g.shadowBlur = 0; g.shadowColor = "transparent"; g.lineWidth = 7; draw("#f0701c"); };
      g.font = face(100); const m = g.measureText(text), k = W * 0.74 / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
      g.save(); g.translate(W / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2 * k, H * 0.93); g.scale(1, tall); g.font = face(100 * k); glow((ink) => { g.fillStyle = ink; g.fillText(text, 0, 0); }); g.restore();
      const arrow = [[-0.075, 0.64], [-0.075, 0.33], [-0.25, 0.33], [0, 0.055], [0.25, 0.33], [0.075, 0.33], [0.075, 0.64], [0, 0.6]].map(([x, y]) => [W * (0.5 + x), H * y]);
      glow((ink) => { g.fillStyle = ink; g.beginPath(); for (const p of arrow) g.lineTo(...p); g.closePath(); g.fill(); });
      // The fleet's knotwork cut down its shaft.
      plait(g, (t, e) => [W * (0.5 + e * 0.045), H * lerp(0.58, 0.2, t)], 7, 6, "rgb(46,18,8)", "#f0701c");
      return c;
    });
    return flat([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]], P, [-w / 2, 0, w, h], 0.36);
  };

  // ---------- its cloths and its chart ----------
  // A banner hung by its top at 0, `w` by `h`, its foot cut to three points: the fleet's dragon, the Ooga Booga caveman and
  // EntropyLab's beaker, one under another. Drawn at `px` to the metre, kept `fine` times that. The standing ones hang at `top`,
  // `out` before their poles; those on the walls are `wall` of the size, no longer than clears the floor.
  const BANNER = { w: 1.5, h: 4.8, px: 150, fine: 1.6, top: 6.02, out: 0.12, strips: 8, wall: 0.77 };
  const paintBanner = cached(() => picture(null, () => {
    const { w, h, px, fine } = BANNER, c = canvasOf(w * px * fine, h * px * fine), g = c.getContext("2d"), W = w * px, H = h * px, rand = mulberry32(37), head = 47; g.scale(fine, fine);
    cloth(g, W, H, rand); g.fillStyle = "rgba(92,30,12,.6)"; g.fillRect(0, 0, W, head);
    for (const s of [0, 1]) plait(g, (t, e) => [abs(s * W - W * 0.09) + e * W * 0.052, lerp(head + 8, H * 0.945, t)], 31, 4.4, INK, GAP);
    plait(g, (t, e) => [W * t, head * (0.52 + e * 0.3)], 10, 5, INK, GAP);
    for (const x of [0.018, 0.165, 0.835, 0.982]) line(g, [[W * x, 0], [W * x, H]], 3, INK); line(g, [[0, head + 2], [W, head + 2]], 4, INK);
    emblem(g, W / 2, 172, W * 0.7); stamp(g, OOGA, W / 2, 372, W * 0.56, ORANGE); beaker(g, W / 2, 549, 152, INK); wear(g, W, H, rand);
    return c;
  }));
  const cutAt = (f) => BANNER.h - 0.42 * abs(((f * 3) % 1) - 0.5) * 2;
  const banner = cached(() => {
    const { w, h } = BANNER;
    const out = geometry(), n = 12, m = 10;
    for (const b of [1, -1]) {
      const G = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => { const f = i / n, v = j / m; return pushVert(out, (f - 0.5) * w, -v * cutAt(f), 0.05 * sin(f * 9 + v * 3) * v + 0.04 * v - (b < 0 ? 0.02 : 0)); }));
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const f = [G[i][j + 1], G[i + 1][j + 1], G[i + 1][j], G[i][j]]; face(out, b > 0 ? f : f.reverse(), WHITE, { emissive: 0.12 }); }
    }
    out.smooth = true; out.imageSurface = shown(paintBanner(), [-w / 2, -h, w, h], CLOTH); return out;
  });
  // The iron pole a banner stands on, its foot at the origin, and the bar it hangs from.
  const pole = () => { const y = BANNER.top; return [lathe({ profile: [[0, 0], [0.5, 0], [0.44, 0.1], [0.12, 0.16], [0.07, 0.3], [0.06, y + 0.28], [0.12, y + 0.33], [0, y + 0.73]], segments: 9, color: IRON }), box({ w: 1.8, h: 0.09, d: 0.09, color: OAK, offset: { x: 0, y: y + 0.03, z: BANNER.out - 0.03 } })]; };
  // One to stand out of doors, stirring in the wind: its `pole`, and its cloth in strips `strip` deep, one hung from another, the
  // first from `top` up and `out` before the pole.
  const standard = cached(() => {
    const { w, h, strips: N, top, out: before } = BANNER, d = h / N, n = 12, m = 3, strips = [];
    for (let k = 0; k < N; k++) {
      const g = geometry(), y0 = k * d;
      for (const b of [1, -1]) {
        const G = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => { const f = i / n, y = lerp(y0, k === N - 1 ? cutAt(f) : y0 + d, j / m), v = y / h; return pushVert(g, (f - 0.5) * w, y0 - y, 0.05 * sin(f * 9 + v * 3) * v - (b < 0 ? 0.02 : 0)); }));
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const f = [G[i][j + 1], G[i + 1][j + 1], G[i + 1][j], G[i][j]]; face(g, b > 0 ? f : f.reverse(), WHITE, { emissive: 0.12 }); }
      }
      g.smooth = true; g.imageSurface = shown(paintBanner(), [-w / 2, y0 - h, w, h], CLOTH); strips.push(g);
    }
    return { pole: merge(...pole()), strips, strip: d, top, out: before };
  });
  // The cloth that hangs over the counter's front, from its back edge at 0 forward and down.
  const runner = () => {
    const w = 0.8, h = 2.2, down = 1.12, P = picture(null, () => {
      const px = 170, c = canvasOf(w * px, h * px), g = c.getContext("2d"), W = c.width, H = c.height, rand = mulberry32(53);
      cloth(g, W, H, rand); for (const x of [0.06, 0.94]) line(g, [[W * x, 0], [W * x, H]], 6, INK); for (const x of [0.13, 0.87]) line(g, [[W * x, 0], [W * x, H]], 2.4, INK);
      plait(g, (t, e) => [W * (0.5 + e * 0.25), H * lerp(0.0, 0.93, t)], 13, 9, INK, GAP); line(g, [[0, H * 0.965], [W, H * 0.965]], 7, INK); wear(g, W, H, rand);
      return c;
    });
    // Flat on the top, then down the front: the picture runs on along both, so each is a face of its own.
    return [flat([[-w / 2, -down], [w / 2, -down], [w / 2, 0], [-w / 2, 0]], P, [-w / 2, -down, w, h], 0.1, true), flat([[-w / 2, 0], [w / 2, 0], [w / 2, h - down], [-w / 2, h - down]], P, [-w / 2, -down, w, h], 0.1)];
  };
  // The sea chart behind Gunnar: Valhodl's islands on a hide, a compass and a ship.
  const CHART = { w: 4.7, h: 2.7 };
  const chart = () => {
    const { w, h } = CHART, P = picture(null, () => {
      const { w, h } = CHART, px = 150, c = canvasOf(w * px, h * px), g = c.getContext("2d"), W = c.width, H = c.height, rand = mulberry32(88), ink = "rgba(52,28,14,.9)";
      const q = g.createRadialGradient(W * 0.45, H * 0.5, H * 0.1, W / 2, H / 2, W * 0.62); q.addColorStop(0, "#c39c62"); q.addColorStop(0.7, "#a57c49"); q.addColorStop(1, "#5c3d22"); g.fillStyle = q; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(${rand() < 0.5 ? "62,36,18" : "222,190,136"},${0.12 * rand()})`; g.beginPath(); g.ellipse(rand() * W, rand() * H, 4 + rand() * 38, 3 + rand() * 22, rand() * 3, 0, TAU); g.fill(); }
      for (let i = 0; i < 16; i++) line(g, [[W * 0.76, H * 0.68], [W * 0.76 + cos(i / 16 * TAU) * W, H * 0.68 + sin(i / 16 * TAU) * W]], 1, "rgba(70,38,18,.3)");
      // Each island: its middle, its size, how rough its shore.
      for (const [x, y, r, k] of [[0.34, 0.45, 0.13, 7], [0.36, 0.86, 0.045, 5], [0.11, 0.3, 0.085, 6], [0.13, 0.74, 0.07, 9], [0.57, 0.17, 0.065, 6], [0.62, 0.46, 0.055, 8], [0.87, 0.24, 0.085, 5]]) {
        const P = Array.from({ length: 48 }, (_, i) => { const a = i / 48 * TAU, d = r * W * (0.8 + 0.16 * sin(a * k + x * 40) + 0.1 * sin(a * 3 + y * 30) + 0.05 * rand()); return [x * W + cos(a) * d, y * H + sin(a) * d * 0.8]; });
        for (const [grow, a] of [[1.24, 0.3], [1.12, 0.5]]) line(g, P.map(([u, v]) => [x * W + (u - x * W) * grow, y * H + (v - y * H) * grow]), 1.4, `rgba(52,28,14,${a})`, true);
        g.fillStyle = "rgba(112,70,34,.62)"; g.beginPath(); for (const p of P) g.lineTo(...p); g.fill(); line(g, P, 3.4, ink, true);
        for (let i = 0; i < r * 60; i++) { const a = rand() * TAU, d = rand() * r * W * 0.5, u = x * W + cos(a) * d, v = y * H + sin(a) * d * 0.7; line(g, [[u - 9, v + 7], [u, v - 7], [u + 9, v + 7]], 2, ink); }
      }
      line(g, Array.from({ length: 30 }, (_, i) => { const t = i / 29; return [W * lerp(0.2, 0.82, t), H * (0.66 + 0.12 * sin(t * 6))]; }).filter((_, i) => i % 1 === 0), 2.4, "rgba(168,48,16,.85)");
      star(g, W * 0.76, H * 0.68, W * 0.085, 3, "rgba(150,44,16,.95)", 2); g.lineWidth = 3; g.strokeStyle = ink; g.beginPath(); g.arc(W * 0.76, H * 0.68, W * 0.1, 0, TAU); g.stroke();
      emblem(g, W * 0.6, H * 0.8, W * 0.11);
      line(g, [[14, 14], [W - 14, 14], [W - 14, H - 14], [14, H - 14]], 5, ink, true); line(g, [[26, 26], [W - 26, 26], [W - 26, H - 26], [26, H - 26]], 1.6, ink, true);
      return c;
    });
    return flat([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], P, [-w / 2, -h / 2, w, h], 0.12);
  };

  // The Armory's in its place: an armourer's drawings of a sword, a maul and a wand on a hide, measured off, runes under each.
  const drawings = () => {
    const { w, h } = CHART, P = picture(null, () => {
      const { w, h } = CHART, px = 150, c = canvasOf(w * px, h * px), g = c.getContext("2d"), W = c.width, H = c.height, rand = mulberry32(131), ink = "rgba(46,24,12,.92)", red = "rgba(160,46,16,.9)", M = H * 0.45;
      const q = g.createRadialGradient(W * 0.5, H * 0.5, H * 0.1, W / 2, H / 2, W * 0.62); q.addColorStop(0, "#c39c62"); q.addColorStop(0.7, "#a57c49"); q.addColorStop(1, "#5c3d22"); g.fillStyle = q; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(${rand() < 0.5 ? "62,36,18" : "222,190,136"},${0.12 * rand()})`; g.beginPath(); g.ellipse(rand() * W, rand() * H, 4 + rand() * 38, 3 + rand() * 22, rand() * 3, 0, TAU); g.fill(); }
      // A closed outline about (x, y), filled and inked.
      const shape = (x, y, pts, fill = "rgba(112,70,34,.5)", wide = 4) => { const P = pts.map(([u, v]) => [x + u, y + v]); g.fillStyle = fill; g.beginPath(); for (const p of P) g.lineTo(...p); g.closePath(); g.fill(); line(g, P, wide, ink, true); };
      const both = (pts) => [...pts, ...pts.map(([u, v]) => [-u, v]).reverse()], ring = (x, y, r, fill, wide = 4) => shape(x, y, Array.from({ length: 28 }, (_, i) => [cos(i / 28 * TAU) * r, sin(i / 28 * TAU) * r]), fill, wide);
      { const x = W * 0.19; shape(x, M, both([[0, -150], [17, -112], [19, 66]])); line(g, [[x, M - 118], [x, M + 58]], 3, red); shape(x, M, both([[0, 64], [62, 60], [68, 72], [58, 86], [0, 84]]), "rgba(60,34,18,.75)"); shape(x, M, both([[9, 86], [9, 134]]), "rgba(150,52,18,.6)"); ring(x, M + 145, 12, "rgba(60,34,18,.75)"); }
      { const x = W * 0.5; shape(x, M, both([[7, -30], [7, 146]]), "rgba(150,52,18,.6)"); for (let i = 0; i < 9; i++) line(g, [[x - 7, M - 8 + i * 17], [x + 7, M + i * 17]], 2.4, ink);
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) shape(x, M, [[s * 66, -132 + i * 27], [s * 92, -120 + i * 27], [s * 66, -108 + i * 27]], red, 2.6); shape(x, M, both([[66, -146], [66, -34]]), "rgba(60,34,18,.7)"); for (const y of [-128, -52]) line(g, [[x - 66, M + y], [x + 66, M + y]], 5, red); ring(x, M + 152, 13, "rgba(150,52,18,.6)"); }
      { const x = W * 0.81; shape(x, M, both([[4, -82], [8, 60], [6, 148]]), "rgba(60,34,18,.75)"); for (const s of [-1, 1]) line(g, Array.from({ length: 14 }, (_, i) => { const t = i / 13; return [x + s * 34 * sin(t * PI * 0.86), M - 78 - t * 62]; }), 6, ink); shape(x, M - 112, [[0, -26], [18, 0], [0, 26], [-18, 0]], "rgba(228,92,20,.85)"); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; line(g, [[x + cos(a) * 46, M - 112 + sin(a) * 46], [x + cos(a) * 58, M - 112 + sin(a) * 58]], 2.4, red); } }
      // Measured off beside each, and its runes.
      for (const [x, off] of [[0.19, 92], [0.5, 112], [0.81, 84]]) { const u = W * x + off; line(g, [[u, M - 146], [u, M + 146]], 1.8, red); for (let i = 0; i <= 8; i++) line(g, [[u - (i % 4 ? 5 : 10), M - 146 + i * 36.5], [u + (i % 4 ? 5 : 10), M - 146 + i * 36.5]], 1.8, red); runes(g, (t, e) => [W * x + (t - 0.5) * 150, H * 0.915 + e * 13], 6, 3, ink, rand); }
      line(g, [[14, 14], [W - 14, 14], [W - 14, H - 14], [14, H - 14]], 5, ink, true); line(g, [[26, 26], [W - 26, 26], [W - 26, H - 26], [26, H - 26]], 1.6, ink, true);
      return c;
    });
    return flat([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], P, [-w / 2, -h / 2, w, h], 0.12);
  };

  // ---------- its solid pieces ----------
  const solid = (name) => {
    const M = DATA.mesh[name], v = new Int16Array(bytes(M.v).buffer), f = new Uint16Array(bytes(M.f).buffer), c = bytes(M.c), g = { verts: Array.from(v, (q) => q / 2000), faces: [], lines: [], smooth: true, vertexPigment: c };
    for (let i = 0; i < f.length; i += 3) { const a = f[i] * 3; g.faces.push({ i: [f[i], f[i + 1], f[i + 2]], color: [c[a], c[a + 1], c[a + 2]], emissive: 0.05 }); }
    // The pelt is one skin, seen from both its sides.
    if (name === "fur") { const n = g.verts.length / 3; g.verts = [...g.verts, ...g.verts]; g.vertexPigment = Uint8Array.from([...c, ...c]); for (const q of [...g.faces]) g.faces.push({ ...q, i: q.i.map((i) => i + n).reverse() }); }
    return g;
  };
  const made = scopedMap(), solidOf = (name) => { if (!made.has(name)) made.set(name, noShadow(solid(name))); return made.get(name); };
  // The light in a lantern hung by its chain's top at 0.
  const GLOW_Y = -1.7;
  const glass = () => noShadow(merge(moved(lathe({ profile: [[0, -0.27], [0.2, -0.27], [0.215, 0], [0.2, 0.27], [0, 0.27]], segments: 6, color: "#ff9a33", emissive: 1 }), 0, GLOW_Y, 0))), pane = cached(glass);
  // The ships' round shield, the caveman on it in place of the rune star.
  const shield = cached(() => noShadow({ ...SHIELD(), imageSurface: shown(picture(null, () => paintShield((g, m) => stamp(g, OOGA, m, m, m * 0.84, ORANGE)).canvas), [-2.3, -2.3, 4.6, 4.6]) }));

  // Where its lanterns hang ([u, y, d], by their chains' tops), and the light its lamps and fire bowls give.
  const HUNG = [[-17.2, 5.35, -0.3], [17.2, 5.35, -0.3], [-11, 5.1, 0.2], [-3.7, 5.1, 0.2], [3.7, 5.1, 0.2], [11, 5.1, 0.2], [-13.2, 5.6, 9.6], [-7.3, 5.6, 9.6], [-2.2, 5.5, 8.6], [2.2, 5.5, 8.6], [8.8, 5.6, 6.8], [13.2, 5.6, 6.8]];
  const LAMPS = [[-17.2, 3.5, -0.4], [-7.3, 3.7, 1.4], [0, 3.8, 8.4, true], [7.3, 3.7, 1.4], [17.2, 3.5, -0.4], [-13.2, 3.7, 10.4], [-6.4, 3.7, 10.8], [8.8, 3.7, 7.2], [13.2, 3.7, 11], [1.6, 3.6, 13.4, true]], fires = (id) => (id === "arms" ? ARMS : S).goods.filter((q) => q[0] === "bowl").map(([, u, d, , k]) => [u, 1.46 * k, d]);

  const RIDGE = [S.ridgeAt, S.ridge], FRONT = [0.35, HI - 0.03], BACK = [S.deep + 0.4, S.back], FL = hypot(RIDGE[0] - FRONT[0], RIDGE[1] - FRONT[1]), BL_ = hypot(BACK[0] - RIDGE[0], RIDGE[1] - BACK[1]), FA = atan2(RIDGE[1] - FRONT[1], RIDGE[0] - FRONT[0]), BA = atan2(RIDGE[1] - BACK[1], BACK[0] - RIDGE[0]);
  // What both halls share, and what either is dressed in.
  const shell = cachedSteps(function* (slice = null) {
    const P = [], put = (geometry, u, y, d, o) => P.push({ geometry, x: u, y, z: -d, yaw: 0, ...o }), EDGE = S.half, W = S.wall;
    const made = {}; for (const name of Object.keys(DATA.mesh)) made[name] = solidOf(name); yield* pause(slice);
    const wall = standing("wall"), post = standing("post"), carved = standing("beam"), counter = standing("counter"), floorAt = panel("floor", 0.34);
    const deck = flat([[-3.8, 0], [3.8, 0], [3.8, 7], [-3.8, 7]], floorAt, [-3.8, 0, 7.6, 7], 0.04);
    // The floor, five tiles by two.
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) put(deck, (i - 2) * 7.6, 0.035, j * 7, { pitch: -PI / 2 });
    // The walls, both faces: the back five panels long, each side two.
    for (let i = 0; i < 5; i++) { const u = (i - 2) * 7.6; put(wall, u, 0, S.deep - W, { on: "back" }); put(wall, u, 0, S.deep + 0.02, { yaw: PI, on: "back" }); }
    const K = (S.deep - 0.9) / 2 / 7.6;
    for (const s of [-1, 1]) for (let j = 0; j < 2; j++) { const d = 0.9 + (j + 0.5) * (S.deep - 0.9) / 2, on = s < 0 ? "left" : "right"; put(wall, s * (EDGE - W), 0, d, { yaw: -s * PI / 2, kx: K, on }); put(wall, s * (EDGE + 0.02), 0, d, { yaw: s * PI / 2, kx: K, on }); }
    // The gables over the side walls, planks laid level, and the carved boards up their edges.
    const roofY = (d) => d < FRONT[0] ? FRONT[1] : d < RIDGE[0] ? lerp(FRONT[1], RIDGE[1], (d - FRONT[0]) / (RIDGE[0] - FRONT[0])) : lerp(RIDGE[1], BACK[1], (d - RIDGE[0]) / (BACK[0] - RIDGE[0]));
    const gable = (d0, d1, mirror) => { const m = (d0 + d1) / 2, X = (d) => (mirror ? d - m : m - d), pts = [[X(d0), 4.7], [X(d1), 4.7], [X(d1), roofY(d1) - 0.12], [X(d0), roofY(d0) - 0.12]], g = flat(mirror ? pts : [pts[1], pts[0], pts[3], pts[2]], floorAt, [-3.8, 4, 7.6, 7], 0.05); return { g, m }; };
    for (const [d0, d1] of [[0.6, RIDGE[0]], [RIDGE[0], 9.6], [9.6, S.deep]]) { const A = gable(d0, d1, true), B = gable(d0, d1, false);
      put(A.g, EDGE + 0.02, 0, A.m, { yaw: PI / 2, on: "canopy" }); put(B.g, EDGE - W + 0.1, 0, A.m, { yaw: -PI / 2, on: "canopy" }); put(B.g, -EDGE - 0.02, 0, A.m, { yaw: -PI / 2, on: "canopy" }); put(A.g, -EDGE + W - 0.1, 0, A.m, { yaw: PI / 2, on: "canopy" }); }
    const barge = (a, b, up) => { const n = 2, l = hypot(b[0] - a[0], b[1] - a[1]) / n, tilt = atan2(b[1] - a[1], b[0] - a[0]); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, d = lerp(a[0], b[0], t), y = lerp(a[1], b[1], t); for (const s of [-1, 1]) put(carved, s * (EDGE + 0.17), y - up, d, { yaw: s * PI / 2, roll: s > 0 ? tilt : -tilt, kx: l / 7.6 * 1.01, ky: 1.05, on: "canopy" }); } };
    barge([-0.3, FRONT[1] - 0.2], RIDGE, 0.5); barge(RIDGE, [S.deep + 0.6, BACK[1] - 0.05], 0.5);
    yield* pause(slice);
    // The posts of its front and its two at the back corners, four carved faces each, and the dragons over the corners.
    const stand = (u, d, half, tall, on) => { for (let q = 0; q < 4; q++) { const a = q * PI / 2; put(post, u + sin(a) * half, 0, d - cos(a) * half, { yaw: a, kx: half / 0.42, ky: tall / 5.6, on }); } };
    for (const [u, half] of S.posts) stand(u, S.postAt, half, abs(u) > 15 ? 5.55 : 6.7);
    for (const s of [-1, 1]) { stand(s * (EDGE - 0.35), S.deep - 0.35, 0.55, 5.55); put(made.dragon, s * 18.3, 5.5, S.postAt, { yaw: s * 0.62, k: 1.42 }); put(made.dragon, s * (EDGE - 0.35), 5.5, S.deep - 0.35, { yaw: s * (PI - 0.75), k: 1.3 }); }
    // The front beam, carved within and without, and a tie beam back from each post.
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) put(carved, (i - 2) * 7.3, 5.4, S.postAt - s * 0.24, { yaw: s > 0 ? 0 : PI, kx: 0.962 });
    for (const u of [-11, -3.7, 3.7, 11]) for (let j = 0; j < 2; j++) for (const s of [-1, 1]) put(carved, u + s * 0.2, 5.15, 1.1 + (j + 0.5) * 6.2, { yaw: s * PI / 2, kx: 6.2 / 7.6, ky: 0.8, on: "canopy" });
    // Plain timber: the bodies of the beams, king posts, rafters, purlins, braces, the plates over the walls and their ends.
    const fixed = [], up = [], bar = (list, a, b, t, color = OAK) => list.push(beam(a[0], a[1], -a[2], b[0], b[1], -b[2], t, color));
    fixed.push(box({ w: 36.6, h: 0.6, d: 0.44, color: OAK_D, offset: { x: 0, y: 5.7, z: -S.postAt } }));
    for (const s of [-1, 1]) fixed.push(box({ w: W, h: 4.8, d: 0.12, color: OAK_D, offset: { x: s * (EDGE - W / 2), y: 2.4, z: -0.92 } }), box({ w: W + 0.1, h: 0.24, d: S.deep - 0.8, color: OAK, offset: { x: s * (EDGE - W / 2), y: 4.84, z: -(S.deep + 0.8) / 2 } }));
    fixed.push(box({ w: 38, h: 0.24, d: W + 0.1, color: OAK, offset: { x: 0, y: 4.84, z: -(S.deep - W / 2) } }));
    for (const [u] of S.posts.slice(1, 5)) { for (const s of [-1, 1]) bar(fixed, [u + s * 0.35, 4.2, S.postAt], [u + s * 1.6, 5.42, S.postAt], 0.22); up.push(box({ w: 0.38, h: 0.46, d: 12.6, color: OAK_D, offset: { x: u, y: 5.4, z: -7.3 } }), box({ w: 0.34, h: 3.0, d: 0.34, color: OAK, offset: { x: u, y: 6.95, z: -RIDGE[0] } }));
      for (const [a, b] of [[FRONT, RIDGE], [RIDGE, BACK]]) bar(up, [u, a[1] - 0.24, a[0]], [u, b[1] - 0.24, b[0]], 0.28); bar(up, [u, 5.6, RIDGE[0] + 0.1], [u, 7.0, RIDGE[0] + 3.3], 0.22); bar(up, [u, 5.6, RIDGE[0] - 0.1], [u, 7.55, RIDGE[0] - 2.2], 0.22); bar(up, [u, 4.0, S.deep - W], [u, 5.2, S.deep - W - 1.5], 0.24); }
    for (const [d, y] of [[RIDGE[0], RIDGE[1] - 0.6], ...[2.7, 9.6, 12.2].map((d) => [d, roofY(d) - 0.62])]) up.push(box({ w: 37.8, h: 0.26, d: 0.26, color: OAK, offset: { x: 0, y, z: -d } }));
    // The counter's body and top, the chart's frame, the rails tools hang from, banner poles.
    const C = S.counter, cd = C.d1 - C.d0, cm = (C.d0 + C.d1) / 2;
    fixed.push(box({ w: 2 * C.half - 0.1, h: 1.14, d: cd - 0.12, color: OAK_D, offset: { x: 0, y: 0.6, z: -cm } }), bevelBox({ w: 2 * C.half + 0.4, h: 0.15, d: cd + 0.34, color: "#4a3220", bevel: 0.04, offset: { x: 0, y: 1.27, z: -cm } }));
    const hang = S.deep - W - 0.03, CY = 3.05; for (const s of [-1, 1]) fixed.push(box({ w: CHART.w + 0.5, h: 0.2, d: 0.2, color: OAK, offset: { x: 0, y: CY + s * (CHART.h / 2 + 0.06), z: -hang + 0.12 } }));
    // The banners before its corners, each on a pole of its own.
    for (const s of [-1, 1]) fixed.push(...pole().map((g) => moved(g, s * 19.9, 0, 0.7)));
    // The step Gunnar stands on behind it.
    fixed.push(bevelBox({ w: 5, h: S.keeper.up, d: 1.7, color: "#3f2b1d", bevel: 0.04, offset: { x: 0, y: S.keeper.up / 2, z: -S.keeper.d } }));
    yield* pause(slice);
    put(merge(...fixed), 0, 0, 0); put(merge(...up), 0, 0, 0, { on: "canopy" });
    // The canopy.
    const hung = paintAwning(), awns = [awning(hung, false), awning(hung, true)]; yield* pause(slice);
    for (let i = 0; i < 5; i++) { const u = (i - 2) * 7.16; put(awns[i < 2 ? 1 : 0], u, 0, 0, { kx: 0.968 }); put(awns[i < 2 ? 0 : 1], u * 1.04, -1.56, S.deep + 0.5, { yaw: PI, kx: 1.006, on: "back" }); }
    const cover = roofing(), rise = [slope(cover, FL), slope(cover, BL_)];
    for (let i = 0; i < 5; i++) { const u = (i - 2) * 7.68; put(rise[0], u, FRONT[1], FRONT[0], { pitch: FA - PI / 2, kx: 1.011, on: "canopy" }); put(rise[1], u, BACK[1], BACK[0], { yaw: PI, pitch: BA - PI / 2, kx: 1.011, on: "canopy" }); }
    // Its name over the middle of the front, to be read from either side: the board between two carved posts, each under a
    // dragon looking out, carved boards along its head and foot, and stays back to the roof.
    const N = S.name, low = N.top - NAME.h - 0.3, frame = [box({ w: NAME.w + 0.1, h: NAME.h + 0.3, d: 0.2, color: OAK_D, offset: { x: 0, y: N.top - NAME.h / 2 - 0.15, z: -N.d } })];
    for (const y of [low, N.top]) frame.push(box({ w: 2 * N.half, h: 0.4, d: 0.36, color: OAK, offset: { x: 0, y, z: -N.d } }));
    for (const s of [-1, 1]) {
      const yaw = s > 0 ? 0 : PI;
      for (const y of [low, N.top]) for (const e of [-1, 1]) put(carved, e * N.half / 2, y - 0.22, N.d - s * 0.19, { yaw, kx: N.half / 7.6, ky: 0.44 / 0.62, on: "canopy" });
      for (let q = 0; q < 4; q++) { const a = q * PI / 2; put(post, s * N.half + sin(a) * 0.3, 6.5, N.d - cos(a) * 0.3, { yaw: a, kx: 0.3 / 0.42, ky: (N.top + 0.35 - 6.5) / 5.6, on: "canopy" }); }
      put(made.dragon, s * N.half, N.top + 0.3, N.d, { yaw: s * 0.62, k: 0.72, on: "canopy" }); bar(frame, [s * (N.half - 0.5), N.top - 0.5, N.d + 0.1], [s * (N.half - 0.5), roofY(2.9), 2.9], 0.18);
    }
    put(merge(...frame), 0, 0, 0, { on: "canopy" });
    yield* pause(slice);
    // What is on the counter and before it.
    put(counter, 0, 0.02, C.d0 - 0.03); put(counter, 0, 0.02, C.d1 + 0.03, { yaw: PI });
    for (const s of [-1, 1]) put(post, s * (C.half + 0.02), 0.02, cm, { yaw: s * PI / 2, kx: cd / 0.84, ky: 1.2 / 5.6 });
    const [front, top] = runner(), lip = C.d0 - 0.2; for (const s of [-1, 1]) { put(front, s * 1.42, 1.355, lip); put(top, s * 1.42, 1.36, lip, { pitch: -PI / 2 }); put(made.fur, s * 2.45, 1.35, C.d0 - 0.14, { k: 0.95, yaw: s * 0.05 }); }
    put(made.desk, 0.1, 1.36, cm - 0.02, { k: 0.95 });
    // The ships' round shields.
    const disc = (u, y, d, k, o) => put(shield(), u, y, d, { k, ...o });
    disc(0, 0.72, C.d0 - 0.12, 0.31);
    // Shields leant at the posts' feet and hung on the walls; tools, banners and the chart.
    for (const u of [-11, -3.7, 3.7, 11]) disc(u + (u < 0 ? 0.0 : 0.0), 0.7, -0.02, 0.29, { pitch: -0.2 });
    for (const s of [-1, 1]) { disc(s * 17.4, 0.78, 0.0 - 0.1, 0.33, { pitch: -0.22, yaw: s * 0.25 }); for (const u of [5.3, 9.4]) disc(s * u, 3.0, hang, 0.36, { on: "back" }); for (const d of [4.4, 11]) { disc(s * (EDGE + 0.12), 2.6, d, 0.42, { yaw: s * PI / 2, on: s < 0 ? "left" : "right" }); } for (const u of [6, 14.4]) disc(s * u, 2.55, S.deep + 0.12, 0.44, { yaw: PI, on: "back" }); }
    const cloths = banner(), B = BANNER.wall; for (const s of [-1, 1]) { put(cloths, s * 19.9, BANNER.top, -0.7 - BANNER.out); put(cloths, s * (EDGE + 0.16), 4.5, 7.7, { yaw: s * PI / 2, k: B, on: s < 0 ? "left" : "right" }); put(cloths, s * (EDGE - W - 0.08), 4.55, s < 0 ? 6.6 : 10.4, { yaw: -s * PI / 2, k: 0.95 * B, on: s < 0 ? "left" : "right" }); put(cloths, s * 3.35, 4.5, hang, { k: 0.86 * B, on: "back" }); put(cloths, s * 10.2, 4.4, S.deep + 0.2, { yaw: PI, k: B, on: "back" }); }
    put(cloths, 0, 4.4, S.deep + 0.2, { yaw: PI, k: 1.15 * B, on: "back" });
    const light = pane(); for (const [u, y, d] of HUNG) { put(made.lantern, u, y, d); put(light, u, y, d); }
    // From off: its walls, floor, posts, roof and awning in plain colours, one geometry.
    const far = [box({ w: 38, h: 0.2, d: 14, color: "#2f231a", offset: { x: 0, y: -0.06, z: -7 } }), box({ w: 38, h: 4.9, d: W, color: "#3b2a1c", offset: { x: 0, y: 2.45, z: -(S.deep - W / 2) } })];
    for (const s of [-1, 1]) far.push(box({ w: W, h: 4.9, d: S.deep - 0.9, color: "#3b2a1c", offset: { x: s * (EDGE - W / 2), y: 2.45, z: -(S.deep + 0.9) / 2 } }), beam(s * 18.3, 5.5, -S.postAt, s * 18.9, 8.4, -S.postAt + 0.6, 1, "#5a3a22"));
    for (const [u, half] of S.posts) far.push(box({ w: 2 * half, h: 5.6, d: 2 * half, color: "#4d3220", offset: { x: u, y: 2.8, z: -S.postAt } }));
    const sheetOf = (a, b, hex) => { const g = geometry(), color = BL.math.hexToRgb(hex), i = [[-19.1, a], [19.1, a], [19.1, b], [-19.1, b]].map(([x, q]) => pushVert(g, x, q[1], -q[0])); face(g, i, color, { emissive: 0.05 }); face(g, [...i].reverse(), color, { emissive: 0.05 }); return g; };
    far.push(sheetOf([-1.1, LO], [0.45, HI], "#5a2a16"), sheetOf([-1.1, LO - 0.05], [-0.85, LO + 0.45], "#b04a16"), sheetOf(FRONT, RIDGE, "#221d1d"), sheetOf(RIDGE, BACK, "#221d1d"));
    for (const [u, y, d] of HUNG.slice(0, 6)) far.push(moved(glass(), u, y, -d));
    // Only its walls and its roof shade anything: all else stands in under them.
    for (const p of P) if (p.geometry !== wall && !rise.includes(p.geometry)) noShadow(p.geometry);
    return { list: P, far: merge(...far) };
  });
  const dressed = (H) => cachedSteps(function* (slice = null) {
    const { list, far: plain } = yield* shell.steps(slice), id = H.id, P = [], put = (geometry, u, y, d, o) => P.push({ geometry, x: u, y, z: -d, yaw: 0, ...o }), hang = S.deep - S.wall - 0.03, far = [plain];
    const N = S.name, named = nameboard(id); for (const s of [-1, 1]) put(named, 0, N.top - NAME.h / 2 - 0.15, N.d - s * 0.12, { yaw: s > 0 ? 0 : PI, on: "canopy" });
    put(mat(id), 0, 0.055, S.mat, { pitch: -PI / 2 }); yield* pause(slice);
    put(id === "arms" ? drawings() : chart(), 0, 3.05, hang - 0.06, { on: "back" });
    if (id === "arms") {
      // The land's own weapons on the back wall, a pair of swords crossed behind each shield there; each its middle at (u, y), tilted, `size` long.
      const own = {}, arm = (kind, u, y, tilt, size, off = 0.03) => { const g = own[kind] ||= { ...BL.keepModels.keepWeapon(kind, 1) }, [, y0] = BL.scene.boundsOf(g).min, [, y1] = BL.scene.boundsOf(g).max, k = size / (y1 - y0), m = (y0 + y1) / 2 * k; put(g, u - sin(tilt) * m, y - cos(tilt) * m, hang - off, { yaw: PI / 2, pitch: tilt, k, on: "back" }); };
      for (const s of [-1, 1]) for (const u of [5.3, 9.4]) for (const e of [-1, 1]) arm("sword", s * u, 3.0, e * 0.85, 3.0);
      for (const u of [-16.9, -12.9]) arm("axe", u, 3.1, 0, 1.9, 0.42);
      arm("sword2", -14.9, 3.1, PI, 2.2, 0.08); arm("wand", 12.4, 3.3, 0.35, 1.7, 0.16); arm("wand", 16.6, 3.3, -0.35, 1.7, 0.16); arm("axe", 14.5, 3.4, 0, 1.7, 0.42);
    } else {
      for (const [name, u, y, k] of [["saw", -14.8, 3.7, 1.25], ["axe", -17.1, 3.6, 1.1], ["hammer", -12.4, 3.6, 1.05], ["adze", -7.9, 3.7, 1.1], ["auger", -6.7, 3.6, 1.05], ["axe", 6.6, 3.7, 1.1], ["hammer", 8.1, 3.6, 1.05], ["saw", 14.8, 3.7, 1.25], ["auger", 12.3, 3.6, 1.05], ["adze", 16.8, 3.6, 1.1]]) put(solidOf(name), u, y, hang - 0.1, { k, on: "back" });
    }
    for (const [kind, u, d, turn, k] of H.goods) put(DATA.mesh[kind] ? solidOf(kind) : { ...BL.keepHallsModels.prop({ k: kind, index: P.length }) }, u, 0.04, d, { yaw: turn, k });
    yield* pause(slice);
    far.push(moved(BL.keepModels.wordSign(NAME[id], 2.3), 0, S.name.top - NAME.h / 2 - 0.15, -S.name.d));
    // The runner's name and arrow, flat: of the sign's letters only their faces.
    { const W = BL.keepModels.wordSign(MAT[id], 1.3), v = W.verts, WF = BL.keepPack.facesOf(W), z = (q) => v[q * 3 + 2], top = WF.reduce((t, q) => q.emissive === 1 ? max(t, z(q.i[0])) : t, 0), verts = [];
      for (let i = 0; i < v.length; i += 3) verts.push(v[i], 0.07, -v[i + 1] * MAT.tall - S.mat - 0.9); far.push({ verts, faces: WF.filter((q) => q.emissive === 1 && q.i.every((i) => z(i) > top - 1e-3)), lines: [] });
      const g = geometry(); face(g, [[-0.4, 2], [0.4, 2], [0.4, 4], [1.35, 4], [0, 5.7], [-1.35, 4], [-0.4, 4]].map(([x, d]) => pushVert(g, x, 0.07, -S.mat - d)), ORANGE, { emissive: 0.8 }); far.push(g); }
    for (const p of P) noShadow(p.geometry);
    return { list: [...list, ...P], far: merge(...far) };
  });
  const HALLS = { ship: dressed(S), arms: dressed(ARMS) };

  // ---------- what turns over each ring ----------
  const ICE = (c, k) => { const t = min(1, (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255 * k); return [round(58 + 186 * t), round(118 + 132 * t), round(176 + 79 * t)]; };
  // A geometry as light: the faces `pick` keeps, about its own middle, `size` across its longest side, each colour through `ICE`, or `k` its light where a face's own points say it.
  const lit = (g, size, k, pick) => {
    const at = new Map(), out = { verts: [], faces: [], lines: [] }, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], v = g.verts;
    for (const f of BL.keepPack.facesOf(g)) {
      if (pick && !pick(f.i.map((i) => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]]))) continue;
      const c = Array.isArray(f.color) ? f.color : BL.math.hexToRgb(f.color);
      out.faces.push({ i: f.i.map((i) => { if (!at.has(i)) { at.set(i, at.size); for (let q = 0; q < 3; q++) { const p = v[i * 3 + q]; out.verts.push(p); lo[q] = min(lo[q], p); hi[q] = max(hi[q], p); } } return at.get(i); }), color: typeof k === "function" ? k(f.i.map((i) => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]])) : ICE(c, k), emissive: 1 });
    }
    const m = size / max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); for (let i = 0; i < out.verts.length; i++) out.verts[i] = (out.verts[i] - (lo[i % 3] + hi[i % 3]) / 2) * m;
    out.glass = 0.4; return BL.keepPack.kept(noShadow(out));
  };
  // A ship of the fleet's plain parts (`flat`) as one geometry.
  const whole = (list) => merge(...list.map((p) => { const c = cos(p.yaw || 0), s = sin(p.yaw || 0), k = p.k || 1, v = p.geometry.verts, verts = []; for (let i = 0; i < v.length; i += 3) verts.push((p.x || 0) + (v[i] * c + v[i + 2] * s) * k, (p.y || 0) + v[i + 1] * k, (p.z || 0) + (v[i + 2] * c - v[i] * s) * k); return { verts, faces: BL.keepPack.facesOf(p.geometry), lines: [] }; }));
  // A ball afire, its flames streaming back along -x (`streaming`) or up off it.
  const fireball = (streaming) => {
    const R = 0.62, rand = mulberry32(streaming ? 5 : 6), ball = (x, y, z, r, c) => moved(lathe({ profile: Array.from({ length: 9 }, (_, i) => [r * sin(PI * i / 8), -r * cos(PI * i / 8)]), segments: 14, color: c }), x, y, z), all = [], tongue = (r, h, c) => lathe({ profile: [[0, -r * 0.7], [r * 0.7, -r * 0.35], [r, 0.1 * h], [r * 0.72, 0.4 * h], [r * 0.3, 0.75 * h], [0, h]], segments: 8, color: c });
    if (streaming) {
      all.push(ball(0, 0, 0, R, "#eef6ff"));
      for (let i = 0; i < 15; i++) { const a = i * 2.4, q = R * (0.2 + 0.62 * ((i * 0.37) % 1)), r = 0.2 + 0.16 * rand(), t = turnedZ(tongue(r, 1.5 + 1.5 * rand(), i % 3 ? "#3d6f92" : "#9cc8e2"), PI / 2 + (rand() - 0.5) * 0.16); all.push(moved(t, -0.1 - 0.2 * rand(), cos(a) * q, sin(a) * q)); }
    } else {
      for (const [x, y, z] of [[-0.6, 0, 0.35], [0.6, 0, 0.35], [0, 0, -0.68], [0, 0.95, 0]]) all.push(ball(x, y, z, 0.57, "#a8c4d8"));
      for (let i = 0; i < 15; i++) { const a = i * 2.4, q = 0.95 * Math.sqrt((i + 0.4) / 15); all.push(moved(tongue(0.18 + 0.1 * rand(), 1.1 + 1.3 * rand() * (1.3 - q), i % 3 ? "#3d6f92" : "#dceefa"), cos(a) * q, 0.35 + 0.7 * (1 - q), sin(a) * q)); }
    }
    return merge(...all);
  };
  const hammer = () => {
    const all = [bevelBox({ w: 1.9, h: 0.95, d: 0.95, color: "#8fb4c9", bevel: 0.16, offset: { x: 0, y: 0, z: 0 } }), lathe({ profile: [[0, -1.75], [0.15, -1.75], [0.18, -1.55], [0.11, -1.5], [0.12, -0.5], [0.12, 0.6], [0, 0.6]], segments: 9, color: "#5a7f95" })];
    for (const s of [-1, 1]) all.push(bevelBox({ w: 0.2, h: 1.08, d: 1.08, color: "#e6f3fb", bevel: 0.06, offset: { x: s * 0.72, y: 0, z: 0 } }));
    for (let i = 0; i < 4; i++) all.push(moved(lathe({ profile: [[0, -0.05], [0.17, -0.05], [0.17, 0.05], [0, 0.05]], segments: 9, color: "#c8e2f0" }), 0, -0.65 - i * 0.24, 0));
    // The lightning off its head.
    for (const [a, l] of [[0.5, 1.5], [2.4, 1.7], [3.9, 1.4], [5.4, 1.6]]) { let p = [cos(a) * 0.85, 0.3, sin(a) * 0.5]; for (let i = 0; i < 5; i++) { const q = [p[0] + cos(a + (i % 2 ? 1 : -1)) * l * 0.24, p[1] + (i % 2 ? 0.42 : 0.1), p[2] + sin(a + (i % 2 ? 1 : -1)) * l * 0.24]; all.push(beam(...p, ...q, 0.1 - i * 0.015, "#ffffff")); p = q; } }
    return merge(...all);
  };
  // A die of light: its sides dim (`side`), its edges and dots bright (`edge`).
  const diceHolo = (die, pips, side, edge) => lit(merge(die, pips), 1.35, (p) => p.length === 4 && [0, 1, 2].some((q) => p.every((o) => abs(abs(o[q]) - 0.5) < 1e-3)) ? side : edge);
  const MADE = {
    "ship:small": () => lit(whole(SHIP.flat("small")), 3.6, 1.05), "ship:large": () => lit(whole(SHIP.flat("great")), 3.9, 1.05), "ship:galleon": () => lit(whole(BL.keepGalleon.flat("own")), 3.9, 1),
    // Her hull without her rig, and her rig without her hull.
    "up:hull": () => lit(whole(SHIP.flat("great")), 3.1, 1.5, (p) => p.every(([, y, z]) => y < 13.5 || abs(z) > 45)), "up:sails": () => lit(whole(SHIP.flat("great")), 2.5, 1.3, (p) => p.every(([, y, z]) => y > 10.4 && abs(z) < 38)),
    "up:guns": () => lit(BL.keepCannon.gunsFar([[0, 0, 0, 1, 1]], "holo"), 2.6, 5), "shot:ship": () => lit(fireball(true), 2.7, 0.72), "shot:cannon": () => lit(fireball(false), 2.0, 0.72), "gear:thor": () => lit(hammer(), 2.5, 0.8),
    // The shipwright's mallet over a place to mend a hull (scene-keep.js `mendLight`).
    mallet: () => lit(BL.keepModels.mallet(), 1.5, 3.4),
    // The Armory's, each as it is at a level (scene-keep.js `skinOf`), its flat to the view; and the dice (`diceHolo`).
    ...Object.fromEntries([["sword", 2.5, 2.4], ["sword2", 2.5, 2.2], ["sword4", 2.5, 2.4], ["axe", 2.35, 1.15], ["wand", 2.4, 1.3]].map(([id, size, k]) => [`arm:${id}`, () => lit(BL.keepModels.keepWeapon(id, 1), size, k)])),
    "arm:die": () => diceHolo(BL.keepModels.iceDie(0), BL.keepModels.iceDiePips(0), [10, 34, 62], [120, 176, 214])
  };
  const holo = (() => { const done = scopedMap(); return (id) => { if (!done.has(id)) done.set(id, MADE[id]()); return done.get(id); }; })();
  const steps = function* (slice = null) { yield* HALLS.ship.steps(slice); yield* HALLS.arms.steps(slice); for (const q of [...S.rings, ...ARMS.rings]) { holo(q.id); yield* pause(slice); } };
  // ---------- Old Gunnar's window ----------
  // What it is built of (scene-keep.js `yard`, style.css `.keep-yard`): the hall's own baked timber as style properties for `el`; its
  // awning painted on `c` for a window `w` by `h` px; both of them for a window just opened (`dress`), its awning painted
  // again only for another size, until it closes; and the rune cut on what turns in no light, a star by its `seed` or, for 0, a stave.
  const menu = {
    timber(el) { for (const name of ["post", "beam", "floor"]) el.style.setProperty(`--wright-${name}`, `url("${DATA.panel[name].src}")`); },
    awning(c, w, h) {
      const k = min(2, window.devicePixelRatio || 1), g = c.getContext("2d"), rand = mulberry32(713), n = max(3, round(w / 210) | 1), small = w < 520 || h < 80, foot = (x) => h - 5 - (small ? 7 : 11) * (1 - abs(sin(x / w * n * PI))), half = small ? 6 : 8;
      c.width = round(w * k); c.height = round(h * k); g.setTransform(k, 0, 0, k, 0, 0);
      const row = (up, from = 0, to = w) => Array.from({ length: 121 }, (_, i) => { const x = lerp(from, to, i / 120); return [x, foot(x) - up]; });
      g.save(); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); for (const p of row(0).reverse()) g.lineTo(...p); g.closePath(); g.clip();
      cloth(g, w, h, rand);
      // Its folds: dark where it is tied up to a post, a little lit where it hangs full.
      for (let i = 0; i < n; i++) { const q = g.createLinearGradient(i * w / n, 0, (i + 1) * w / n, 0); q.addColorStop(0, "rgba(4,3,3,.6)"); q.addColorStop(0.18, "rgba(4,3,3,.06)"); q.addColorStop(0.5, "rgba(150,112,88,.13)"); q.addColorStop(0.82, "rgba(4,3,3,.06)"); q.addColorStop(1, "rgba(4,3,3,.6)"); g.fillStyle = q; g.fillRect(i * w / n, 0, w / n + 1, h); }
      const low = h - half * 2.9, band = (up, e) => up + e;
      g.fillStyle = "rgba(92,30,12,.55)"; g.beginPath(); for (const p of row(band(half * 2.5, 0))) g.lineTo(...p); for (const p of row(0).reverse()) g.lineTo(...p); g.fill();
      plait(g, (t, e) => [w * t, foot(w * t) - half * 1.32 - e * half * 0.8], round(w / (small ? 17 : 23)), small ? 2 : 2.6, INK, GAP);
      for (const up of [1.5, half * 2.5]) line(g, row(up), small ? 1.4 : 2, INK);
      const big = small ? 40 : 66; for (const s of [-1, 1]) emblem(g, w / 2 + s * (w / 2 - big * (w < 520 ? 0.78 : small ? 1.6 : 1.05)), low / 2 + 1, big, s);
      const d = g.createLinearGradient(0, 0, 0, h * 0.3); d.addColorStop(0, "rgba(0,0,0,.6)"); d.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = d; g.fillRect(0, 0, w, h);
      g.restore();
    },
    dress(el) {
      const c = el.querySelector(".keep-wright-awning"), hang = () => { const w = c.clientWidth, h = c.clientHeight, size = `${w} ${h}`; if (w && size !== c.dataset.size) { c.dataset.size = size; menu.awning(c, w, h); } };
      menu.timber(el); hang();
      window.addEventListener("resize", hang);
      el.addEventListener("close", () => window.removeEventListener("resize", hang), { once: true });
    },
    rune(c, seed) {
      const n = 160, g = c.getContext("2d"), rand = mulberry32(seed + 3); c.width = c.height = n;
      if (seed) star(g, n / 2, n / 2, n * 0.42, 4.6, INK, seed); else runes(g, (t, e) => [n * lerp(0.3, 0.86, t), n * (0.5 + e * 0.5)], 1, 9, INK, rand);
    }
  };
  // A part of it as it stands in its frame.
  const part = (p) => BL.scene.createNode({ geometry: p.geometry, position: { x: p.x, y: p.y, z: p.z }, rotation: { x: p.pitch || 0, y: p.yaw, z: p.roll || 0 }, scale: { x: (p.k || 1) * (p.kx || 1), y: (p.k || 1) * (p.ky || 1), z: p.k || 1 } });
  /** What of it dresses the keep's halls too (keep-halls-models.js), its cloths, its shields and its lanterns, and what ShipWars'
   *  leaderboard is built of as well (keep-shipwars-models.js): a baked face standing on its foot, a bay of its awning, a name's
   *  board and a post's dragon. */
  const pieces = { banner, shield, lantern: () => solidOf("lantern"), fur: () => solidOf("fur"), pane, standing, awning: cached(() => awning(paintAwning(), false)), nameboard: cached(() => nameboard("war")), dragon: () => solidOf("dragon") };
  BL.keepStall = { pieces, parts: (id) => HALLS[id]().list, far: (id) => HALLS[id]().far, fires, part, standard, holo, menu, steps, LAMPS };
})();
