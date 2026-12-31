// NEW YEAR 2027, temporary (#1861), deferred with new-year.js (`new-year`). Ten blue crystal kites with champagne
// hearts dress the Timechain Sphere. A turning inscription stands over a deep blue girdle between two gold rails.
// One gold star parts with the doors inside the Sphere's wooden frame.
// Light climbs the cuts in the last minute. At midnight a white-gold wave falls from the crown to the skirt.
// The painted ball and its shows carry on underneath. Reduced motion keeps the glass lit but still.
// The island's clouds seem to thin away on their way to the Sphere and gather again past it.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { geometry, pushVert, face } = BL.models;
  const { createNode, addChild, removeChild } = BL.scene;
  const { SITE } = BL.timechainModels;
  const TAU = 2 * Math.PI, R = SITE.radius, Y = SITE.shellY;
  const HALF = Math.PI / 10, LOW = 0.295, HIGH = 0.92;
  const LAT = [-1.36, -1.08, -0.80, -0.53, -0.265, -0.058, 0.115, LOW,
    HIGH, 1.12, 1.32, 1.52];
  const WIDTH = [0, 0.054, 0.103, 0.151, 0.21, 0.27, 0.14, 0,
    0, 0.25, 0.125, 0];
  const GOLD = [255, 206, 119], PEARL = [255, 242, 205], BRASS = [181, 105, 38];
  const ICE = [123, 222, 249], INK = [9, 19, 52];
  const GLASS = [
    [[26, 54, 120], [10, 21, 67], [44, 85, 150]],
    [[77, 163, 201], [46, 85, 160], [163, 217, 232]],
    [[245, 186, 103], [72, 133, 191], [177, 224, 237]]
  ];
  const NIGHT = [INK, [16, 32, 76], [22, 46, 99], [11, 24, 62]];
  const smooth = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  const mesh = () => {
    const g = geometry();
    g.castShadow = false;
    return g;
  };
  const at = (g, a, b, h) => {
    const r = R + h, w = r * Math.cos(b);
    return pushVert(g, w * Math.sin(a), Y + r * Math.sin(b), w * Math.cos(a));
  };
  const jewel = (g, a, b, w, h, color, top) => {
    const l = at(g, a - w, b, 0.498), u = at(g, a, b + h, 0.498);
    const r = at(g, a + w, b, 0.498), d = at(g, a, b - h, 0.498);
    face(g, [l, d, r], color, { emissive: 0.94 });
    face(g, [l, r, u], top, { emissive: 1 });
  };

  // A gold bezel, four dark facets and a pearl star. The long points follow the cuts in the glass.
  const pendant = (g, a, b, w, h) => {
    const tip = (i, r, z) => at(g, a + w * r * Math.sin(i * TAU / 8), b + h * r * Math.cos(i * TAU / 8), z);
    const m = at(g, a, b, 0.53);
    for (let i = 0; i < 8; i += 2) {
      const l = tip(i, 0.88, 0.405), r = tip(i + 2, 0.88, 0.405);
      face(g, [l, r, tip(i + 2, 1, 0.36), tip(i, 1, 0.36)], i < 4 ? GOLD : BRASS, { emissive: 0.83 });
      face(g, [r, l, m], NIGHT[i / 2], { emissive: 0.64 });
      const p = tip(i + 1, 0.18, 0.51);
      face(g, [m, p, tip(i, 0.8, 0.45)], PEARL, { emissive: 0.94 });
      face(g, [m, tip(i + 2, 0.8, 0.45), p], GOLD, { emissive: 0.76 });
    }
  };

  // Stagger the rockets between the two inscriptions. Their trails turn with the writing.
  const firework = (g, a, b, radius) => {
    const sx = radius / Math.cos(b);
    for (let i = 0; i < 18; i++) {
      const angle = TAU * i / 18, x = Math.sin(angle), y = Math.cos(angle);
      const end = i % 3 ? 0.72 : 1, ink = i & 1 ? ICE : GOLD;
      const spark = (r, d) => at(g, a + sx * (x * r + y * d), b + radius * (y * r - x * d - 0.23 * r * r), 0.41);
      face(g, [spark(0.16, 0), spark(end * 0.62, 0.031), spark(end * 0.87, 0), spark(end * 0.62, -0.031)],
        ink, { emissive: 0.85 });
      jewel(g, a + sx * x * end, b + radius * (y * end - 0.23 * end * end), sx * 0.037, radius * 0.055, ink, PEARL);
    }
    jewel(g, a, b, sx * 0.085, radius * 0.14, GOLD, PEARL);
  };

  // Each leaf carries half the star. Subdivide the broad facets to follow the curved paint under them.
  const door = (side) => {
    const g = mesh();
    const pin = (x, dy, h) => {
      const y = 2.4 + dy;
      return pushVert(g, side * x, y, Math.sqrt((R + h) ** 2 - x * x - (y - Y) ** 2));
    };
    const set = (color, emissive, ...p) => face(g, side > 0 ? p : p.reverse(), color, { emissive });
    // Leave the timber's amber strip clear at the top of both leaves.
    const height = (j) => j === 4 ? 2.335 : j * 0.6;
    const cut = (i, j) => pin(i * 0.64, height(j), 0.091);
    for (let i = 0; i < 4; i++) for (let j = -4; j < 4; j++) {
      const l = cut(i, j), r = cut(i + 1, j), u = cut(i, j + 1), v = cut(i + 1, j + 1);
      if (j === i) {
        set(NIGHT[1], 0.72, l, r, v);
        set(NIGHT[2], 0.72, l, v, u);
      } else if (j === -i - 1) {
        set(NIGHT[3], 0.72, l, r, u);
        set(NIGHT[1], 0.72, u, r, v);
      } else set(NIGHT[j > i ? 2 : j < -i - 1 ? 3 : 1], 0.72, l, r, v, u);
    }
    const ray = (i, r) => pin(r * Math.sin(i * TAU / 16), r * Math.cos(i * TAU / 16), 0.15);
    const hub = pin(0, 0, 0.168);
    for (let i = 0; i <= 8; i += 2) {
      const tip = ray(i, i % 4 ? 0.82 : 1.24);
      if (i) set(BRASS, 0.88, hub, tip, ray(i - 1, 0.3));
      if (i < 8) set(PEARL, 0.88, hub, ray(i + 1, 0.3), tip);
    }
    for (let j = -4; j < 4; j++) {
      const y = height(j), top = height(j + 1);
      set(INK, 0.4, pin(0, y, 0.18), pin(0.014, y, 0.18), pin(0.014, top, 0.18), pin(0, top, 0.18));
    }
    return g;
  };

  // Short sections sort with the planks on Canvas. The timber and its name board stay bare.
  const runner = (flat) => {
    const g = mesh();
    const floor = SITE.bridgeFloor + 0.017;
    const weave = (x0, x1, z0, z1, color, emissive) => {
      face(g, [pushVert(g, x0, floor, z0), pushVert(g, x0, floor, z1),
        pushVert(g, x1, floor, z1), pushVert(g, x1, floor, z0)], color, { emissive });
    };
    const sections = flat ? 20 : 1;
    for (let i = 0; i < sections; i++) {
      const z = 0.3 + 8 * i / sections, end = 0.3 + 8 * (i + 1) / sections;
      weave(-2.08, 2.08, z, end, NIGHT[1], 0.46);
      weave(-2.13, -2.08, z, end, GOLD, 0.72);
      weave(2.08, 2.13, z, end, GOLD, 0.72);
    }
    weave(-2.13, 2.13, 8.3, 8.35, GOLD, 0.72);
    return g;
  };

  // Coast to a stop at -20, leave at +30. Recover the lost angle over the next 50 seconds.
  const turn = (t) => {
    const u = Math.abs(t - 5) - 25;
    if (u <= 0) return 0;
    const arc = u < 10 ? u * u / 20 : u - 5 + 30 * smooth((u - 10) / 50);
    return (t < 5 ? -arc : arc) * TAU / 180;
  };

  // Three broad cuts meet at the raised point. The first face follows the spine of a kite.
  const brilliant = (kind) => {
    const g = mesh(), p = GLASS[kind];
    const l = pushVert(g, 0, 0, 0), r = pushVert(g, 1, 0, 0);
    const u = pushVert(g, 0, 1, 0), m = pushVert(g, 1 / 3, 1 / 3, 1);
    face(g, [l, r, m], p[0], { emissive: 0.90 });
    face(g, [r, u, m], p[1], { emissive: 0.78 });
    face(g, [u, l, m], p[2], { emissive: 0.96 });
    return g;
  };

  // Each group of four numbers is a cross-section of a stroke, left edge first.
  const TWO = [
    -3.72,2.65,-2.16,2.65, -3.94,2.96,-1.92,2.96, -3.63,4.40,-1.68,3.68,
    -2.68,5.65,-1.09,4.23, -1.38,6.32,-0.42,4.48, 0.44,6.48,0.39,4.48,
    1.94,6.16,1.10,4.28, 3.15,5.24,1.65,3.77, 3.82,3.94,1.87,3.06,
    3.86,2.50,1.84,2.38, 3.45,1.16,1.56,1.65, 2.54,-0.03,0.94,0.89,
    0.84,-1.58,-0.80,-0.64, -0.64,-2.91,-2.32,-2.10, -1.59,-4.36,-3.51,-3.66,
    -0.98,-4.36,-3.91,-4.80, -0.50,-4.36,-3.91,-6.12, -0.16,-4.36,-3.61,-6.43,
    3.58,-4.36,3.58,-6.43, 3.88,-4.66,3.88,-6.13
  ];
  const ZERO = [
    0,6.48,0,4.49, 1.52,6.27,0.82,4.30, 2.77,5.46,1.43,3.75,
    3.58,4.12,1.77,2.92, 3.88,2.28,1.90,1.88, 3.88,-2.28,1.90,-1.88,
    3.58,-4.12,1.77,-2.92, 2.77,-5.46,1.43,-3.75, 1.52,-6.27,0.82,-4.30,
    0,-6.48,0,-4.49
  ];
  const SIX = [
    -1.90,0.50,-1.90,-1.52, -0.65,1.32,-0.43,-0.86, 0.96,1.46,0.67,-0.75,
    2.43,0.91,1.39,-1.12, 3.53,-0.35,1.83,-1.88, 3.91,-2.16,1.93,-2.53,
    3.60,-4.04,1.76,-3.33, 2.71,-5.48,1.27,-4.05, 1.35,-6.29,0.59,-4.44,
    -0.29,-6.48,-0.18,-4.49, -1.92,-6.05,-0.99,-4.19, -3.16,-4.91,-1.61,-3.51,
    -3.90,-3.09,-1.90,-2.57, -3.90,1.21,-1.90,1.12, -3.55,3.52,-1.60,2.90,
    -2.68,5.19,-1.02,3.92, -1.26,6.19,-0.22,4.39, 0.44,6.48,0.57,4.46,
    2.13,6.19,1.39,4.19, 3.35,5.35,2.04,3.61, 3.63,4.87,2.38,3.57
  ];
  const SEVEN = [
    -3.88,6.12,-3.88,4.74, -3.58,6.42,-3.58,4.44, 3.56,6.42,1.65,4.44,
    3.88,6.10,1.49,4.13, 3.88,4.87,0.70,2.70, 1.52,0.39,-0.64,0.43,
    0.02,-3.01,-2.14,-2.94, -0.84,-6.14,-3.01,-6.12, -1.13,-6.43,-2.72,-6.43
  ];
  const BOWLS = [
    -3.76,4.45,-3.76,3.38, -3.45,4.76,-3.45,3.10, 1.03,4.76,0.82,3.10,
    2.25,4.42,1.34,2.91, 3.02,3.57,1.62,2.53, 3.26,2.46,1.67,2.04,
    3.00,1.34,1.44,1.42, 2.19,0.25,0.76,0.86, 2.24,-0.25,0.76,-0.86,
    3.19,-1.22,1.53,-1.32, 3.52,-2.49,1.83,-2.08, 3.27,-3.60,1.67,-2.60,
    2.42,-4.43,1.32,-2.99, 1.10,-4.76,0.82,-3.10,
    -3.45,-4.76,-3.45,-3.10, -3.76,-4.45,-3.76,-3.38
  ];
  const DIGIT = { 0: ZERO, 2: TWO, 6: SIX, 7: SEVEN };
  const SECTION = [0, 0.055, 0.19, 0.81, 0.945, 1];
  const HEIGHT = [0.354, 0.394, 0.445, 0.445, 0.394, 0.354];
  const EDGE = [8, 12, 26];
  const IVORY = [EDGE, GOLD, [255, 241, 207], [211, 129, 46], EDGE];
  const ORANGE = [EDGE, [255, 201, 70], [255, 120, 9], [199, 68, 7], EDGE];
  const EMIT = [0.22, 0.84, 0.84, 0.79, 0.22];

  // A short warm spill and a cool diffraction star. Both die out inside the quad.
  const picture = (star) => {
    const canvas = document.createElement("canvas"), n = 96;
    canvas.width = canvas.height = n;
    const ctx = canvas.getContext("2d"), image = ctx.createImageData(n, n), d = image.data;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (2 * i + 1) / n - 1, y = (2 * j + 1) / n - 1;
      const q = x * x + y * y, heat = Math.exp(-q * 28), o = 4 * (j * n + i);
      let a = 0.57 * Math.exp(-q * 3.5) + 0.43 * heat;
      if (star) {
        const ray = Math.exp(-980 * x * x - 5 * y * y) + Math.exp(-980 * y * y - 5 * x * x);
        const cross = Math.exp(-490 * (x - y) ** 2) + Math.exp(-490 * (x + y) ** 2);
        a = 1.3 * Math.exp(-q * 61) + 0.29 * Math.exp(-q * 9) +
          0.87 * ray + 0.25 * cross * Math.exp(-q * 10);
      }
      d[o] = star ? 189 + 66 * heat : 255;
      d[o + 1] = star ? 222 + 33 * heat : 143 + 99 * heat;
      d[o + 2] = star ? 255 : 31 + 158 * heat;
      d[o + 3] = 255 * Math.min(1, a) * smooth((0.94 - Math.sqrt(q)) * 6);
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  };
  const images = [null, null];
  const sprite = (kind) => {
    const g = mesh();
    face(g, [pushVert(g, -0.5, -0.5, 0), pushVert(g, 0.5, -0.5, 0),
      pushVert(g, 0.5, 0.5, 0), pushVert(g, -0.5, 0.5, 0)], [0, 0, 0], { emissive: 1 });
    g.cutawayPreserve = true;
    g.imageSurface = {
      fallback: () => images[kind] || (images[kind] = picture(kind)),
      rect: [-0.5, -0.5, 1, 1], cutout: true, soft: true, blend: "add", bright: 0.8
    };
    return g;
  };

  const CLEAR = 0.45, THIN = 0.25;

  /** The dress over the ball at `site`. `since` is in seconds from the visitor's midnight. */
  const create = ({ root, camera, site, year, reduced, clouds = [], flat = false }) => {
    const { x, y, z, ry } = site.place, cy = y + Y;
    const node = createNode({ position: { x, y, z } }), wheel = createNode({});
    const belt = mesh(), rails = mesh(), common = mesh(), before = mesh(), after = mesh();
    const batches = [], cuts = [[], [], []], lights = [[], []];
    const solid = (g) => createNode({ geometry: g, sightHidden: true });
    const batch = (g, count) => {
      const n = createNode({ geometry: g, instanceData: new Float32Array(count * 20),
        instanceCount: count, instanceVersion: 0, fixedInstanceCapacity: true, sightHidden: true });
      batches.push(n);
      addChild(root, n);
      return n;
    };
    const light = (kind, a, b, size, which, coin) => {
      lights[kind].push({ sa: Math.sin(a), ca: Math.cos(a), sb: Math.sin(b), cb: Math.cos(b),
        b, size, which, coin, phase: 11 * a + 7.1 * b, rate: 1.37 + 0.31 * Math.cos(7 * a + b) });
    };

    // The glass stays with the door. Build its world matrices once.
    const point = (a, b) => {
      const w = (R + 0.25) * Math.cos(b);
      return [w * Math.sin(a + ry), (R + 0.25) * Math.sin(b), w * Math.cos(a + ry)];
    };
    const panel = (u, v, w, kind) => {
      const mx = (u[0] + v[0] + w[0]) / 3, my = (u[1] + v[1] + w[1]) / 3;
      const mz = (u[2] + v[2] + w[2]) / 3, len = Math.hypot(mx, my, mz);
      const rise = (R + 0.30) / len - 1, a = Math.atan2(mx, mz) - ry, b = Math.asin(my / len);
      const m = [
        v[0] - u[0], v[1] - u[1], v[2] - u[2], 0,
        w[0] - u[0], w[1] - u[1], w[2] - u[2], 0,
        mx * rise, my * rise, mz * rise, 0, x + u[0], cy + u[1], z + u[2], 1
      ];
      cuts[kind].push({ m, b, p: 5 * a + 3.7 * b, q: 10 * a - 5.4 * b,
        delay: (1.52 - b) * 0.52 });
    };

    // Split from the narrower end, keeping the long diagonal inside the glass.
    const strip = (a, side, k, inner) => {
      const base = inner ? a : a + side * HALF, dir = inner ? side : -side;
      let b = LAT[k], t = LAT[k + 1];
      let l = inner ? WIDTH[k] : HALF - WIDTH[k];
      let h = inner ? WIDTH[k + 1] : HALF - WIDTH[k + 1];
      if (l > h) {
        const width = l, lat = b;
        l = h; h = width; b = t; t = lat;
      }
      const u = point(base, b), v = point(base, t);
      const p = point(base + dir * l, b), q = point(base + dir * h, t);
      const forward = (t > b) === (dir > 0);
      const kind = inner ? 1 : 0;
      if (l > 0) {
        const heart = inner && (k === 4 || k === 9);
        panel(forward ? v : u, forward ? u : v, p, heart ? 2 : kind);
      }
      panel(forward ? p : q, forward ? q : p, v, kind);
    };
    // Bring the glass all the way to both poles, including the crown under the falling block.
    const south = point(0, -Math.PI / 2), north = point(0, Math.PI / 2), cap = LAT[LAT.length - 1];
    for (let i = 0; i < 20; i++) {
      const a = i * HALF, end = (i + 1) * HALF;
      panel(south, point(end, LAT[0]), point(a, LAT[0]), 0);
      panel(north, point(a, cap), point(end, cap), 1);
    }
    for (let i = 0; i < 10; i++) {
      const a = i * 2 * HALF;
      for (let k = 0; k < LAT.length - 1; k++) {
        if (k === 7 || (!i && k >= 4 && k < 7)) continue;
        for (const side of [-1, 1]) {
          strip(a, side, k, true);
          strip(a, side, k, false);
        }
      }
      if (i) {
        pendant(rails, a, -0.058, 0.082, 0.144);
        light(1, a, -0.058, 1.54, 0, false);
        light(1, a - 0.18, -0.19, 1.18, 0, false);
        light(1, a + 0.18, -0.19, 1.18, 0, false);
      }
      pendant(rails, a, 1.12, 0.109, 0.078);
      light(1, a, 1.12, 1.48, 0, false);
      light(1, a + HALF, -0.42, 1.30, 0, false);
      light(1, a + 0.13, -0.66, 1.22, 0, false);
      light(1, a + HALF, 1.02, 1.12, 0, false);
      light(1, a - 0.16, 1.26, 1.05, 0, false);
    }
    for (let k = 0; k < 3; k++) {
      const list = cuts[k], n = batch(brilliant(k), list.length);
      for (let i = 0; i < list.length; i++) n.instanceData.set(list[i].m, 20 * i);
    }

    // Sixty large blue stones. This mesh never receives the travelling light or the gold wash.
    for (let i = 0; i < 20; i++) for (let j = 0; j < 3; j++) {
      const a = i * HALF, end = a + HALF;
      const b = LOW + j * (HIGH - LOW) / 3, t = LOW + (j + 1) * (HIGH - LOW) / 3;
      const l = at(belt, a, b, 0.25), r = at(belt, end, b, 0.25);
      const u = at(belt, a, t, 0.25), v = at(belt, end, t, 0.25);
      const m = at(belt, (a + end) / 2, (b + t) / 2, 0.27);
      face(belt, [l, r, m], NIGHT[0], { emissive: 0.47 });
      face(belt, [r, v, m], NIGHT[1], { emissive: 0.47 });
      face(belt, [v, u, m], NIGHT[2], { emissive: 0.47 });
      face(belt, [u, l, m], NIGHT[3], { emissive: 0.47 });
    }

    // An unbroken gold fold with a fine bright lip and regularly spaced pearl settings.
    for (const b of [LOW, HIGH]) {
      for (let i = 0; i < 80; i++) {
        const a = TAU * i / 80, end = TAU * (i + 1) / 80;
        const l = at(rails, a, b - 0.019, 0.39), r = at(rails, end, b - 0.019, 0.39);
        const m = at(rails, a, b - 0.004, 0.44), n = at(rails, end, b - 0.004, 0.44);
        const p = at(rails, a, b + 0.012, 0.426), q = at(rails, end, b + 0.012, 0.426);
        const u = at(rails, a, b + 0.019, 0.39), v = at(rails, end, b + 0.019, 0.39);
        face(rails, [l, r, n, m], BRASS, { emissive: 0.76 });
        face(rails, [m, n, q, p], GOLD, { emissive: 0.94 });
        face(rails, [p, q, v, u], PEARL, { emissive: 0.97 });
        if (!(i & 1)) jewel(rails, a, b, 0.015 / Math.cos(b), 0.014, GOLD, PEARL);
        if (!(i & 3)) light(1, a, b, b === LOW ? 0.84 : 1.28, 0, false);
      }
    }

    // Keep the glass behind the wooden posts. Above the opening it tucks under the name board.
    const pane = (a, end, b, t, depth = 0.25) => {
      const l = at(rails, a, b, depth), r = at(rails, end, b, depth);
      const u = at(rails, a, t, 0.25), v = at(rails, end, t, 0.25);
      const m = at(rails, (a + end) / 2, (b + t) / 2, depth + 0.035);
      face(rails, [l, r, m], NIGHT[0], { emissive: 0.65 });
      face(rails, [r, v, m], GLASS[0][0], { emissive: 0.68 });
      face(rails, [v, u, m], GLASS[0][2], { emissive: 0.7 });
      face(rails, [u, l, m], NIGHT[2], { emissive: 0.65 });
    };
    const jamb = 0.19;
    for (let i = -2; i < 2; i++) {
      const a = i * 0.1, end = (i + 1) * 0.1;
      pane(a, end, LAT[4], -0.227);
      pane(a, end, 0.14, LOW, 0.065);
    }
    for (let k = 4; k < 7; k++) {
      pane(-HALF, -jamb, LAT[k], LAT[k + 1]);
      pane(jamb, HALF, LAT[k], LAT[k + 1]);
    }

    // A dark shoulder on either side of the polished bevel. Divide long runs to follow the sphere.
    const stroke = (g, path, lon, coin, which, flip) => {
      const sx = coin ? 0.047 : 0.0315, sy = 0.0385, colors = coin ? ORANGE : IVORY;
      let last, x0, y0, x1, y1, distance = 1.03;
      for (let i = 0; i < path.length; i += 4) {
        let ax = path[i], ay = path[i + 1], bx = path[i + 2], by = path[i + 3];
        if (flip) { ax = -ax; ay = -ay; bx = -bx; by = -by; }
        if (!i) { x0 = ax; y0 = ay; x1 = bx; y1 = by; }
        const dx = ax - x0, dy = ay - y0, du = bx - x1, dv = by - y1;
        const steps = Math.max(1, Math.ceil(Math.max(Math.hypot(dx, dy), Math.hypot(du, dv)) / 1.8));
        const length = Math.hypot(dx + du, dy + dv) * 0.5;
        for (let j = 1; j <= steps; j++) {
          const f = j / steps, l = x0 + f * dx, h = y0 + f * dy;
          const r = x1 + f * du, t = y1 + f * dv, row = [];
          for (let s = 0; s < 6; s++) {
            const q = SECTION[s];
            row.push(at(g, lon + sx * (l + q * (r - l)), 0.60 + sy * (h + q * (t - h)), HEIGHT[s]));
          }
          if (last) for (let s = 0; s < 5; s++) {
            face(g, [last[s], last[s + 1], row[s + 1], row[s]], colors[s], { emissive: EMIT[s] });
          }
          last = row;
        }
        while (distance <= length) {
          const f = distance / length;
          const a = lon + sx * 0.5 * (x0 + x1 + f * (dx + du));
          const b = 0.60 + sy * 0.5 * (y0 + y1 + f * (dy + dv));
          jewel(g, a, b, 0.0085 / Math.cos(b), 0.010, coin ? ORANGE[2] : GOLD, coin ? GOLD : PEARL);
          light(0, a, b, coin ? 1.38 : 1.55, which, coin);
          distance += 2.24;
        }
        distance -= length;
        x0 = ax; y0 = ay; x1 = bx; y1 = by;
      }
    };
    const glyph = (g, digit, a, which) => {
      stroke(g, DIGIT[digit], a, false, which, false);
      if (digit === 0) stroke(g, ZERO, a, false, which, true);
    };
    const previous = String(year - 1), next = String(year);
    for (const front of [0, Math.PI]) {
      firework(common, front + Math.PI / 2, 0.633, 0.218);
      for (const side of [-1, 1]) firework(common, front + Math.PI / 2 + side * 0.33, 0.54, 0.101);
      for (let i = 0; i < 4; i++) {
        const a = front + (i - 1.5) * 0.307;
        if (previous[i] === next[i]) glyph(common, +next[i], a, 0);
        else {
          glyph(before, +previous[i], a, -1);
          glyph(after, +next[i], a, 1);
        }
      }
      for (const side of [-1, 1]) {
        const a = front + side * 0.825;
        stroke(common, BOWLS, a, true, 0, false);
        stroke(common, [-3.07,-3.10,-1.40,-3.10, -3.07,3.10,-1.40,3.10], a, true, 0, false);
        stroke(common, [-1.40,0.86,-1.40,-0.86, 0.76,0.86,0.76,-0.86], a, true, 0, false);
        for (const u of [-1.42, 0.55]) for (const sign of [-1, 1]) {
          const b = sign * 4.76, t = sign * 6.16, end = sign * 6.42;
          const l = u - sign * 0.58, r = u + sign * 0.58;
          stroke(common, [l,b,r,b, l,t,r,t, l + sign * 0.18,end,r - sign * 0.18,end],
            a, true, 0, false);
        }
      }
    }

    const old = solid(before), fresh = solid(after), writing = solid(common), edging = solid(rails);
    const c0 = Math.cos(ry), s0 = Math.sin(ry);
    let turned = false;
    node.rotation.y = ry;
    addChild(wheel, writing, old, fresh);
    addChild(node, solid(belt), edging, wheel);
    addChild(root, node);
    // Inherit the real leaves' slide and the passage's camera hides, without touching the crossing or its picks.
    const carpet = solid(runner(flat)), left = solid(door(-1)), right = solid(door(1));
    addChild(site.entrance, carpet);
    addChild(site.doors[0], left);
    addChild(site.doors[1], right);
    // Canvas sorts whole faces by their centres. Keep the paint behind the crystal, the controls ahead of
    // the posts, and the star above the glass on its own leaf. No change to the pick geometry.
    const biases = [];
    if (flat) {
      const bias = (n, depth) => {
        biases.push({ n, depth: n.depthBias });
        n.depthBias = depth;
      };
      for (const n of site.outer.children) bias(n, 2);
      for (const n of site.doors) bias(n, 0.6);
      bias(site.bridge, 0.46);
      bias(site.entrance, -0.62);
      for (const n of site.entrance.children) if (n !== carpet) bias(n, -0.82);
      bias(site.keypad, -1.07);
      for (const n of site.keypad.children) bias(n, -1.11);
      for (const n of [left, right]) {
        const x = n === left ? -1.25 : 1.25;
        BL.models.moved(n.geometry, -x, -2.4, -R);
        n.position = { x, y: 2.4, z: R };
        const faces = n.geometry.faces;
        for (let i = 0; i < faces.length; i++) faces[i].layer = i;
      }
      writing.depthBias = old.depthBias = fresh.depthBias = -1.4;
    }
    // The painted ₿s are batches, which `cameraHidden` does not hide on WebGL.
    const logos = site.logoBatches.map(({ node: n }) => ({ n, count: n.drawInstanceCount }));
    for (const { n } of logos) n.drawInstanceCount = 0;
    // The hub's clouds keep their size and their tracks. The camera sees a smaller copy of one near the Sphere.
    const passing = clouds.map(({ node: n }) => {
      const copy = createNode({ geometry: n.geometry, matrixCloud: true, sightHidden: true, visible: false });
      addChild(root, copy);
      return { n, copy };
    });
    // Canvas 2D cannot draw batches of pictures, so there the glass goes without its twinkles.
    const pictures = flat ? 0 : 2;
    if (!flat) { batch(sprite(0), 220); batch(sprite(1), lights[1].length); }

    // `away`: the Sphere is off the map (Cloud Hopper), and its dress with it.
    const update = (since, away) => {
      node.visible = carpet.visible = left.visible = right.visible = !away;
      for (let i = 0; i < batches.length; i++) batches[i].visible = !away;
      if (away) {
        for (let i = 0; i < passing.length; i++) passing[i].copy.visible = false;
        return;
      }
      const still = reduced.matches, lit = since >= 0, t = still ? 0 : since;
      const angle = still ? 0 : turn(t), c = Math.cos(ry + angle), s = Math.sin(ry + angle);
      const power = still ? 1 : 0.70 + 0.30 * smooth(1 + t / 60);
      const gather = still ? 0 : smooth(1 + t / 60) * (1 - smooth(t / 1.6));
      const beat = gather ? TAU * (0.84 * t + 0.004 * t * t) : 0;
      const burst = !still && lit && t < 5.1;
      const fire = burst ? 1 - smooth(t / 3.8) : 0;
      const eye = camera.position, ex = eye.x - x, ey = eye.y - cy, ez = eye.z - z;
      wheel.rotation.y = angle;
      turned = lit;
      old.visible = !lit;

      // Draw the seven as a speck inside the ball before the change.
      fresh.scale.x = fresh.scale.y = fresh.scale.z = lit ? 1 : 0.01;
      writing.glow = old.glow = fresh.glow = still ? 1 : 0.47 + 0.48 * power + 0.34 * fire;
      edging.glow = still ? 0.88 : 0.51 + 0.35 * power + 0.28 * fire;
      carpet.glow = left.glow = right.glow = still ? 0.94 : 0.86 + 0.1 * power + 0.22 * fire;

      for (let i = 0; i < passing.length; i++) {
        const n = passing[i].n, copy = passing[i].copy, p = n.position, q = copy.position;
        const off = Math.abs(Math.atan2(p.x * z - p.z * x, p.x * x + p.z * z));
        const f = smooth((off - CLEAR) / THIN);
        BL.scene.hideFromCamera(n, node, f < 1);
        // No copy of a cloud the first visit's flight (island-arrival.js) hides too.
        copy.visible = n.visible && f > 0.02 && f < 1 && n.cameraOwners.size < 2;
        if (!copy.visible) continue;
        copy.geometry = n.geometry;
        q.x = p.x; q.y = p.y; q.z = p.z;
        copy.rotation.y = n.rotation.y;
        copy.scale.x = copy.scale.y = copy.scale.z = f;
      }

      // Slow reflections, then an ascending tide. A narrow white crest leaves a longer warm wake.
      for (let k = 0; k < 3; k++) {
        const list = cuts[k], n = batches[k], d = n.instanceData;
        for (let i = 0; i < list.length; i++) {
          const p = list[i], o = i * 20;
          if (still) {
            d[o + 16] = k === 0 ? 0.69 : 0.85;
            d[o + 17] = 0;
            continue;
          }
          const a = 0.5 + 0.5 * Math.cos(p.p - TAU * t / 18);
          const b = 0.5 + 0.5 * Math.cos(p.q + TAU * t / 12);
          const climb = gather * (0.5 + 0.5 * Math.cos(8.4 * (p.b - 1.52) - beat));
          const age = t + 0.10 - p.delay;
          const onset = burst ? smooth(age / 0.18) : 0;
          const crest = onset * (1 - smooth((age - 0.18) / 0.68));
          const wake = onset * (1 - smooth(age / 3.45));
          const wave = 0.30 + 0.49 * a + 0.19 * b;
          d[o + 16] = power * wave + 0.24 * climb + 0.80 * crest + 0.34 * wake;
          d[o + 17] = (k === 0 ? 0.02 : 0.07) * a * b + 0.09 * climb + 0.47 * crest + 0.12 * wake;
        }
        n.instanceVersion++;
      }

      // Tangent quads clear the settings. Fade grazing views and keep the spill small on the bridge.
      let area = 0;
      for (let k = 0; k < pictures; k++) {
        const list = lights[k], n = batches[k + 3], d = n.instanceData;
        let count = 0;
        for (let i = 0; i < list.length && count * 20 < d.length; i++) {
          const p = list[i];
          if (p.which && (p.which > 0) !== lit) continue;
          const co = k ? c0 : c, si = k ? s0 : s;
          const ax = p.sa * co + p.ca * si, az = p.ca * co - p.sa * si;
          const nx = ax * p.cb, nz = az * p.cb, radius = R + 0.55;
          const facing = nx * ex + p.sb * ey + nz * ez - radius;
          if (facing <= 0) continue;
          const dx = ex - nx * radius, dy = ey - p.sb * radius, dz = ez - nz * radius;
          const dist2 = dx * dx + dy * dy + dz * dz, dist = Math.sqrt(dist2);
          let size = p.size, alpha;
          if (k) {
            const pulse = still ? 0.40 : smooth((Math.sin(p.phase + t * p.rate) - 0.18) / 0.82);
            const age = t + 0.10 - (1.52 - p.b) * 0.52;
            const white = burst ? smooth(age / 0.18) * (1 - smooth((age - 0.18) / 0.82)) : 0;
            alpha = still ? 0.19 : 0.015 + 0.75 * pulse * pulse * power + 0.54 * white;
            size *= 0.72 + 0.28 * Math.max(pulse, white);
          } else {
            alpha = (p.coin ? 0.1 : 0.12) * power + (p.coin ? 0.08 : 0.16) * fire;
          }
          alpha *= smooth(4 * facing / dist);
          if (alpha < 0.01) continue;
          size = Math.min(size, dist * 0.13);
          area += size * size / dist2;
          const o = count++ * 20;
          d[o] = az * size; d[o + 2] = -ax * size;
          d[o + 4] = -ax * p.sb * size; d[o + 5] = p.cb * size; d[o + 6] = -az * p.sb * size;
          d[o + 8] = nx; d[o + 9] = p.sb; d[o + 10] = nz;
          d[o + 12] = x + nx * radius; d[o + 13] = cy + p.sb * radius;
          d[o + 14] = z + nz * radius; d[o + 15] = 1;
          d[o + 18] = -1 - Math.min(1, alpha);
        }

        // Prepare both pictures even when every setting is out of sight.
        if (!count) {
          d.fill(0, 0, 20);
          d[0] = d[5] = d[10] = 0.01;
          d[12] = x; d[13] = cy; d[14] = z; d[15] = 1;
          d[18] = -1.001;
          count = 1;
        }
        n.instanceCount = count;
        n.instanceVersion++;
      }

      // Limit the combined angular area of the pictures, counting even their transparent corners.
      if (area > 0.14) {
        const f = Math.sqrt(0.14 / area);
        for (let k = 3; k < 5; k++) {
          const n = batches[k], d = n.instanceData;
          for (let o = 0; o < n.instanceCount * 20; o += 20) {
            d[o] *= f; d[o + 2] *= f; d[o + 4] *= f; d[o + 5] *= f; d[o + 6] *= f;
          }
        }
      }
    };

    const dispose = () => {
      for (const { n, depth } of biases) n.depthBias = depth;
      removeChild(site.entrance, carpet);
      removeChild(site.doors[0], left);
      removeChild(site.doors[1], right);
      for (const { n, count } of logos) n.drawInstanceCount = count;
      for (const { n, copy } of passing) {
        BL.scene.hideFromCamera(n, node, false);
        removeChild(root, copy);
      }
      removeChild(root, node);
      for (const n of batches) removeChild(root, n);
    };
    update(-86400);
    return { node, update, dispose, get year() { return turned ? year : year - 1; } };
  };

  BL.newYearSphere = { create };
})();
