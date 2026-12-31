// The clean-room suit an Ooga wears on the EntropyLab clean room's floor, as the island's gorillas wear theirs in the
// lab: a white coverall with a zipper and a badge, boot covers, blue gloves and the gorillas' own visor, a clear shield
// curving round the face between two white frames. Only closed coverings replace the shield. Glasses and facial hair stay.
// Lit mouth props and cigarettes stay outside even before gowning.
//
// The suit colours copies of the wearer's own meshes. A standard rig can have a sculpted trunk or limbs
// with the same joints, so neither a build name nor joint spacing tells us the shape. The zipper and badge
// follow the front of the wearer's chest and belly.
//
// `wear(cave, level)` says how far on an Ooga's suit is, 0 to 1: the legs first, then the trunk, the arms, the gloves
// and last the visor (`ORDER`, `VISOR`), so the gowning arch can put it on a piece at a time. Frame order is
// npc-ghosts.js's: the scene calls `restore` before anything simulates, so every system reads the real models and
// finds every piece as it left it, and `paint` once the frame's poses are final. A suit is made once per build and
// kept for the visit; nothing here allocates a frame.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { createNode, addChild, removeChild, boundsOf } = BL.scene;

  // The suit's colours: the coat, the trousers, the band on each sleeve, the cuffs, the gloves, the boot covers and
  // their soles, the zipper's teeth, slider and pull, and the badge; the visor's glass and frames (the gorillas').
  const HEX = { coat: "#f3f1e6", trousers: "#e8e6d8", band: "#ff9900", cuff: "#c5ccd0", glove: "#3f8fd6", boot: "#b0c6d6", sole: "#485058",
    teeth: "#8e959a", slider: "#7c8388", pull: "#b7bdc0", card: "#fbfbf6", ink: "#1b2129", lamp: "#26b54c" };
  const rgbOf = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
  const TONE = { glass: [213, 236, 232], frame: [246, 245, 238] };
  for (const key in HEX) TONE[key] = rgbOf(HEX[key]);
  // Rig part, model part, colour rule and how far through gowning the part is covered.
  const ORDER = [["legR", "leg", "leg", 0.14], ["legL", "legL", "leg", 0.14], ["torso", "torso", "torso", 0.38], ["armR", "arm", "arm", 0.58], ["armL", "armL", "arm", 0.58],
    ["forearmR", "forearm", "fore", 0.58], ["forearmL", "forearmL", "fore", 0.58], ["fingersR", "handR", "hand", 0.76], ["fingersL", "handL", "hand", 0.76]];
  const VISOR = 0.92, TRUNK = 2, HEAD = ORDER.length, ROOT = ORDER.length + 1;
  // A leg whose knee bends (ooga-rig.js) is drawn mid-stride as a thigh with these hung from it. They are the body's own,
  // so they are suited with the leg, not put out of sight as what is hung on it is.
  const BELOW_KNEE = ["knee", "shin", "foot", "toes"];
  // How much of a part's own height each band takes: from its foot, a leg's sole and boot cover and a forearm's cuff;
  // from its top, where an arm's band lies.
  const SOLE = 0.05, BOOT = 0.2, CUFF = 0.2, BAND = [0.22, 0.44];
  // A face's colour by its height up the part (0 its foot, 1 its top).
  const RULES = {
    leg: (t) => t < SOLE ? TONE.sole : t < BOOT ? TONE.boot : TONE.trousers,
    torso: (t) => t < 0.2 ? TONE.trousers : TONE.coat,
    arm: (t) => t < 1 - BAND[0] && t > 1 - BAND[1] ? TONE.band : TONE.coat,
    fore: (t) => t < CUFF ? TONE.cuff : TONE.coat,
    hand: () => TONE.glove
  };
  // The heights up each part (shares of its own height) where its colour changes. A part's faces are cut along them
  // before they are coloured, so a band's edge runs level all round the part: a sleeve's facets round the shoulder
  // lie at different heights front, side and back, and coloured whole they stepped the band up at the front.
  const CUTS = { leg: [SOLE, BOOT], torso: [0.2], arm: [1 - BAND[1], 1 - BAND[0]], fore: [CUFF], hand: [] };
  // An Ooga's upper arms rest swung this far forward of straight down (crew.js `resetPose`), so a sleeve's band is
  // cut level for an arm at rest, not square to the sleeve: on a standing Ooga its front, sides and back are at one
  // height. A part's height is taken along this lean about the part's own middle (`rise`, its rise per metre forward).
  const LEAN = { arm: Math.tan(0.2) };
  const EPS = 1e-6;
  // Cuts every face of `g` that crosses the height `y` in two along it, in place (a point's height is its own plus
  // `rise` for every metre it stands forward of `cz`). The point where an edge crosses is worked out from its lower
  // end, so two faces that share an edge are cut at the very same point; `normals`, where the mesh has its own, gets
  // one for each new point. Heights are read from `ref`, the mesh's own points or the same ones in another pose, which
  // then gets each new point too.
  const slice = (g, y, normals, rise = 0, cz = 0, ref = g.verts) => {
    const v = g.verts, made = new Map(), out = [], high = (i) => ref[i * 3 + 1] + rise * (ref[i * 3 + 2] - cz);
    const cross = (a, b) => {
      if (high(a) > high(b)) { const t = a; a = b; b = t; }
      const key = a * 4194304 + b;
      let i = made.get(key);
      if (i !== undefined) return i;
      const k = (y - high(a)) / (high(b) - high(a));
      i = v.length / 3;
      v.push(v[a * 3] + (v[b * 3] - v[a * 3]) * k, v[a * 3 + 1] + (v[b * 3 + 1] - v[a * 3 + 1]) * k, v[a * 3 + 2] + (v[b * 3 + 2] - v[a * 3 + 2]) * k);
      if (ref !== v) ref.push(ref[a * 3] + (ref[b * 3] - ref[a * 3]) * k, ref[a * 3 + 1] + (ref[b * 3 + 1] - ref[a * 3 + 1]) * k, ref[a * 3 + 2] + (ref[b * 3 + 2] - ref[a * 3 + 2]) * k);
      if (normals) {
        // (between two of its own; where either end has none, zeros, the new point has none)
        const set = Math.hypot(normals[a * 3], normals[a * 3 + 1], normals[a * 3 + 2]) > 1e-9 && Math.hypot(normals[b * 3], normals[b * 3 + 1], normals[b * 3 + 2]) > 1e-9;
        const nx = normals[a * 3] + (normals[b * 3] - normals[a * 3]) * k, ny = normals[a * 3 + 1] + (normals[b * 3 + 1] - normals[a * 3 + 1]) * k, nz = normals[a * 3 + 2] + (normals[b * 3 + 2] - normals[a * 3 + 2]) * k, l = Math.hypot(nx, ny, nz);
        if (set && l > 1e-9) normals.push(nx / l, ny / l, nz / l); else normals.push(0, 0, 0);
      }
      made.set(key, i);
      return i;
    };
    for (const face of g.faces) {
      const idx = face.i;
      let under = false, over = false;
      for (const i of idx) { const d = high(i) - y; if (d < -EPS) under = true; else if (d > EPS) over = true; }
      if (!under || !over) { out.push(face); continue; }
      const below = [], above = [];
      for (let k = 0; k < idx.length; k++) {
        const a = idx[k], b = idx[(k + 1) % idx.length], da = high(a) - y, db = high(b) - y;
        if (da <= EPS) below.push(a);
        if (da >= -EPS) above.push(a);
        if (da < -EPS && db > EPS || da > EPS && db < -EPS) { const m = cross(a, b); below.push(m); above.push(m); }
      }
      if (below.length >= 3) out.push({ ...face, i: below });
      if (above.length >= 3) out.push({ ...face, i: above });
    }
    g.faces = out;
  };
  // A body's own mesh painted as the suit: a copy, so the body keeps its own.
  const twinOf = (source, region, foot, tall, upright, kit) => {
    // (its own normals, where it has them, grow with the points its bands' edges are cut at)
    const g = BL.models.merge(source), normals = source.normals ? Array.from(source.normals) : null;
    // Read the cuts on a seated leg from its upright pose. Only the copy grows at a cut.
    const ref = upright ? Array.from(upright) : g.verts;
    const b = boundsOf(source), rule = (kit?.rules || RULES)[region];
    const y0 = foot === undefined ? b.min[1] : foot, h = Math.max(1e-6, foot === undefined ? b.max[1] - b.min[1] : tall), cz = (b.min[2] + b.max[2]) / 2;
    const rise = LEAN[region] || 0;
    for (const t of (kit?.cuts || CUTS)[region]) slice(g, y0 + h * t, normals, rise, cz, ref);
    const v = g.verts;
    for (const face of g.faces) {
      let y = 0, z = 0;
      for (const i of face.i) { y += ref[i * 3 + 1]; z += v[i * 3 + 2]; }
      const n = face.i.length;
      // (a face's height is taken as its cuts were, along the part's lean)
      face.color = rule((y / n + rise * (z / n - cz) - y0) / h);
      face.emissive = 0;
    }
    g.lines.length = 0;
    g.smooth = source.smooth;
    if (region === "torso" && !kit) trim(g, b.max[1]);
    if (normals) {
      while (normals.length < g.verts.length) normals.push(0);
      g.normals = normals;
    }
    g.characterPart = true;
    return g;
  };

  // Clip the zipper and badge to the chest's own triangles. The resulting patches
  // follow each change in slope, even across a round belly or a narrow waist.
  const clip = (points, axis, edge, sign) => {
    const out = [];
    let a = points[points.length - 1];
    for (const b of points) {
      const da = (a[axis] - edge) * sign, db = (b[axis] - edge) * sign;
      if (da * db < 0) {
        const t = da / (da - db);
        out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])]);
      }
      if (db >= 0) out.push(b);
      a = b;
    }
    return out;
  };
  // The pattern is in tenths of the hip-to-neck height. Lay the ink, band and
  // green lamp slightly above the card, and all of it just proud of the cloth.
  const TRIM = [
    [-0.36, 8.15, 0.72, 0.8, TONE.slider], [-0.18, 7.75, 0.36, 0.64, TONE.pull, 2],
    [0.9, 5.5, 1.5, 1.8, TONE.card], [0.9, 6.72, 1.5, 0.58, TONE.band, 2],
    [1.1, 6.22, 1.1, 0.22, TONE.ink, 2], [1.1, 5.74, 0.3, 0.29, TONE.lamp, 2]
  ];
  for (let i = 0; i < 22; i++) TRIM.push([i % 2 ? -0.07 : -0.27, 1 + i * 0.32, 0.34, 0.18, TONE.teeth]);
  const trim = (g, height) => {
    const u = height / 10, v = g.verts, count = g.faces.length, start = v.length;
    if (!(u > 0)) return;
    const patches = TRIM.map(([x, y, w, h, color, layer = 1]) => ({ x0: x * u, x1: (x + w) * u, y0: y * u, y1: (y + h) * u, color, lift: layer * 0.045 * u }));
    const point = (i) => [v[i], v[i + 1], v[i + 2]];
    for (let k = 0; k < count; k++) {
      const ids = g.faces[k].i, a = ids[0] * 3;
      for (let j = 2; j < ids.length; j++) {
        const b = ids[j - 1] * 3, c = ids[j] * 3;
        if (Math.max(v[a + 2], v[b + 2], v[c + 2]) <= 0) continue;
        if ((v[b] - v[a]) * (v[c + 1] - v[a + 1]) <= (v[c] - v[a]) * (v[b + 1] - v[a + 1])) continue;
        const left = Math.min(v[a], v[b], v[c]), right = Math.max(v[a], v[b], v[c]);
        const low = Math.min(v[a + 1], v[b + 1], v[c + 1]), high = Math.max(v[a + 1], v[b + 1], v[c + 1]);
        for (const { x0, x1, y0, y1, color, lift } of patches) {
          if (right <= x0 || left >= x1 || high <= y0 || low >= y1) continue;
          let p = clip([point(a), point(b), point(c)], 0, x0, 1);
          p = clip(p, 0, x1, -1);
          p = clip(p, 1, y0, 1);
          p = clip(p, 1, y1, -1);
          if (p.length < 3) continue;
          // Bound extra geometry on a densely layered player mesh. Leave the coat plain if it exceeds the budget.
          if (g.faces.length - count >= 4096) { g.faces.length = count; v.length = start; return; }
          g.faces.push({ i: p.map(([x, y, z]) => push(g, x, y, z + lift)), color, emissive: color === TONE.lamp ? 0.8 : 0 });
        }
      }
    }
  };

  // The visor, as the gorillas' clean-room hood has it (clanker-dress.js `visor`): a clear shield curving round the
  // face, in the game's glass, framed in white along its top and bottom. Here it is cut round an Ooga's block of a
  // head, in the head's own frame: a rounded box `a` to the side and `f` forward of `zc`, `WRAP` radians to each side
  // of straight ahead, from `y0` up to `y1`. The glass is two-sided.
  const WRAP = 1.3, SEGS = 32, ROWS = 6, SQUARE = 8, FRAME = 0.019, PROUD = 0.012, LIP = 0.018;
  const reachOf = (t, a, f) => 1 / Math.pow(Math.pow(Math.abs(Math.sin(t)) / a, SQUARE) + Math.pow(Math.abs(Math.cos(t)) / f, SQUARE), 1 / SQUARE);
  const push = (g, x, y, z) => { g.verts.push(x, y, z); return g.verts.length / 3 - 1; };
  const visorOf = (a, f, zc, y0, y1) => {
    const glass = { verts: [], faces: [], lines: [] }, frame = { verts: [], faces: [], lines: [] };
    const turn = (k) => -WRAP + 2 * WRAP * k / SEGS, at = (t, grow = 0) => { const r = reachOf(t, a + grow, f + grow); return [Math.sin(t) * r, zc + Math.cos(t) * r]; };
    const grid = [];
    for (let j = 0; j <= ROWS; j++) { grid.push([]); for (let k = 0; k <= SEGS; k++) { const [x, z] = at(turn(k)); grid[j].push(push(glass, x, y0 + (y1 - y0) * j / ROWS, z)); } }
    for (let j = 0; j < ROWS; j++) for (let k = 0; k < SEGS; k++) {
      const q = [grid[j][k], grid[j][k + 1], grid[j + 1][k + 1], grid[j + 1][k]];
      glass.faces.push({ i: q, color: TONE.glass }, { i: q.slice().reverse(), color: TONE.glass });
    }
    glass.glassOpacity = 0.18; glass.castShadow = false; glass.smooth = true; glass.characterPart = true;
    // Each frame is a band standing a little proud of the glass, closed above, below, behind and at its two ends.
    const quad = (...p) => frame.faces.push({ i: p.map(([x, y, z]) => push(frame, x, y, z)), color: TONE.frame });
    for (const [ya, yb] of [[y1 - 0.004, y1 + FRAME], [y0 - FRAME, y0 + 0.004]]) {
      for (let k = 0; k < SEGS; k++) {
        const [x0, z0] = at(turn(k), PROUD), [x1, z1] = at(turn(k + 1), PROUD), [u0, w0] = at(turn(k), -LIP), [u1, w1] = at(turn(k + 1), -LIP);
        quad([x0, ya, z0], [x1, ya, z1], [x1, yb, z1], [x0, yb, z0]);
        quad([u0, yb, w0], [x0, yb, z0], [x1, yb, z1], [u1, yb, w1]);
        quad([u1, ya, w1], [x1, ya, z1], [x0, ya, z0], [u0, ya, w0]);
        quad([u1, ya, w1], [u0, ya, w0], [u0, yb, w0], [u1, yb, w1]);
      }
      const [xa, za] = at(-WRAP, PROUD), [ua, wa] = at(-WRAP, -LIP), [xb, zb] = at(WRAP, PROUD), [ub, wb] = at(WRAP, -LIP);
      quad([ua, ya, wa], [xa, ya, za], [xa, yb, za], [ua, yb, wa]);
      quad([xb, ya, zb], [ub, ya, wb], [ub, yb, wb], [xb, yb, zb]);
    }
    frame.castShadow = false; frame.characterPart = true;
    return { glass, frame };
  };
  // Measure in the head's frame, over the glasses, nose and beard. Only the front of the
  // face sets the rims. Hair down the back and the apple's stem stay outside the glass.
  const shieldSize = (meshes, h, fruit) => {
    let front = 0, wide = 0, low = Infinity, high = -Infinity;
    for (const { v } of meshes) for (let i = 0; i < v.length; i += 3) {
      const z = v[i + 2];
      if (z < 0) continue;
      front = Math.max(front, z);
      wide = Math.max(wide, Math.abs(v[i]));
      if (z < 0.12 * h) continue;
      low = Math.min(low, v[i + 1]); high = Math.max(high, v[i + 1]);
    }
    if (high <= low) { low = 0; high = 0.4 * h; }
    // The mouth sits just above the head joint. Long beards hang below the rim.
    const brow = fruit ? 0.47 : Math.max(0.44, wide / h * 1.33);
    if (!wide || !front) { wide = 0.28 * h; front = 0.3 * h; }
    if (low > brow * h) low = 0;
    const cm = (x) => Math.ceil(x * 100) / 100;
    return [cm(wide * 1.045 + 0.012), cm(front * 1.06 + 0.018), 0,
      -cm(-Math.max(low, 0) + 0.01), cm(Math.min(high, brow * h) + 0.01)];
  };

  // A shell wraps the skull, unlike shades, whiskers or eyebrows. Some coverings are
  // painted straight onto the head. Keep the glass, eyes, vents and trim in their own colours.
  const shell = (v, h) => {
    let back = Infinity, front = -Infinity, left = Infinity, right = -Infinity;
    for (let i = 0; i < v.length; i += 3) {
      back = Math.min(back, v[i + 2]); front = Math.max(front, v[i + 2]);
      left = Math.min(left, v[i]); right = Math.max(right, v[i]);
    }
    return back < -0.1 * h && front > 0.21 * h && right - left > 0.54 * h && front - back < h;
  };
  // Native hoods, the beaked mask, the respirator, the space helmets and the kerchief.
  // Map only their fabric and casing paints. Never bleach a lens, beard or skin tone.
  const lining = new Map();
  for (const [tone, colours] of [
    ["coat", [0x1b3135, 0x28282e, 0x335368, 0x040303, 0x111010, 0xef5a12, 0x557a80, 0x3e6265, 0x3a3d35, 0x222227, 0xf3f2ec, 0xbfeaea, 0xc9a032, 0x191b23, 0x191919]],
    ["trousers", [0x17171b, 0x1c1c20, 0x213749, 0x294356, 0x699495, 0x0d0c0c, 0x151312, 0x8a2c06, 0x395959, 0x274041, 0x2a2d27, 0x2a2a30, 0xdedcd3, 0xa8e0e0, 0x8f7a3a, 0x242733, 0x343434]],
    ["cuff", [0x34343c, 0x121215, 0x2f2f36, 0x6c91a1, 0x16242f, 0x0b0b0d, 0x020202, 0xb93c08, 0x243639, 0x5b6066, 0x1b1b1f, 0xa9a8a2, 0x97d3d3, 0x7f7b3f, 0x10121b, 0x343641, 0x101010]]
  ]) for (const rgb of colours) lining.set(rgb, TONE[tone]);
  const whiteShell = (source) => {
    const g = BL.models.merge(source);
    let matched = false;
    for (const face of g.faces) {
      const [r, green, b] = face.color, tone = lining.get(r << 16 | green << 8 | b);
      if (tone) { face.color = tone; matched = true; }
    }
    // An unrecognised shell keeps its details. Whiten just its most common solid material.
    if (!matched) {
      const counts = new Map();
      let most = 0, coat;
      for (const { color, emissive } of g.faces) {
        if (emissive) continue;
        const key = color.join(), n = (counts.get(key) || 0) + 1;
        counts.set(key, n);
        if (n > most) { most = n; coat = key; }
      }
      for (const face of g.faces) if (!face.emissive && face.color.join() === coat) face.color = TONE.coat;
    }
    return { ...source, faces: g.faces, characterPart: true };
  };

  // A lit mouth prop is a separate, narrow piece projecting forward below the eyes.
  // Check it before measuring anything, including on the unsuited side of the bench.
  const lit = new WeakMap();
  const glowing = (g) => {
    if (!lit.has(g)) lit.set(g, g.faces.some((face) => face.emissive > 0));
    return lit.get(g);
  };
  const mouthProp = (node, h) => {
    if (!node.geometry) return false;
    const { min, max } = boundsOf(node.geometry), p = node.position, s = node.scale;
    return p.y + max[1] * s.y < 0.14 * h && p.y + min[1] * s.y > -0.08 * h &&
      p.z + min[2] * s.z > 0.12 * h && (max[2] - min[2]) * s.z > 0.16 * h && glowing(node.geometry);
  };

  // `kit` is another outfit's colours (`rules`, `cuts`) in place of the suit's, with no zipper, badge or visor; `keep(node)`
  // names what its owner hangs on the body.
  const create = ({ renderer, kit = null }) => {
    const worn = new Map(), twins = new Map(), visors = new Map(), suited = new Set(), painted = [], was = [], stripped = [];
    let disposed = false, coveralls = 0;
    const twin = (source, region, foot, tall, upright) => {
      let byRegion = twins.get(source);
      if (!byRegion) twins.set(source, byRegion = {});
      let g = byRegion[region];
      if (!g) {
        g = byRegion[region] = region === "shell" ? whiteShell(source) : twinOf(source, region, foot, tall, upright, kit);
        if (region === "torso") coveralls++;
        suited.add(g);
      }
      return g;
    };
    const fitVisor = (cave, suit) => {
      const { head, nativeHat, face } = cave.parts, { height: h, gasMask, dress } = cave.traits;
      const visor = BL.characterFits.get(cave.traits.name.toLowerCase())?.fit?.visor, gear = [], hat = BL.characterEquipment.selection(cave);
      const profile = hat && BL.equipmentHats.get(hat.item, hat.version)?.profile;
      const raisedHelmet = hat ? profile === "space-helmet" : visor === "space-helmet";
      const hood = hat ? profile === "hood" : gasMask || visor === "hood";
      const covers = [];
      suit.head = cave.headOpen;
      suit.hat = cave.equipmentHatNode;
      suit.last = head.children.at(-1);
      suit.count = head.children.length;
      suit.shells = [];
      if (kit) {
        for (const child of head.children) if (hood || child !== suit.hat && !nativeHat?.includes(child)) suit.body.add(child);
        suit.open = cave.headOpen; suit.closed = cave.headClosed; suit.covered = true;
        return;
      }
      for (const child of head.children) {
        if (!child.visible || child === suit.glass || child === suit.frame || child === face || mouthProp(child, h)) continue;
        if (child === suit.hat || nativeHat?.includes(child)) {
          if (!raisedHelmet && !hood) continue;
          covers.push(child);
        } else gear.push(child);
        suit.body.add(child);
      }
      const bare = dress?.hat && !hat ? cave.bareHead() : cave;
      suit.open = bare.headOpen; suit.closed = bare.headClosed;
      const meshes = BL.characterEquipment.headMeshes(suit.open, gear);
      // Keep both hoods and raised helmets white. Only the hood surrounds the opening
      // the glass must clear. The raised dome sits above the face.
      const outer = covers.length ? BL.characterEquipment.headMeshes(suit.open, covers) : [];
      for (const { node, geometry } of outer) if (node) suit.shells.push({ node, mesh: twin(geometry, "shell") });
      // Calle's orange head and Boatface's cowling are their faces. Both wear clear glass.
      const integrated = visor === "integrated";
      const mask = gasMask && gear.length > 0 || meshes.some(({ node, v }) => node && shell(v, h));
      suit.covered = integrated || mask;
      if (integrated) {
        suit.open = twin(suit.open, "shell"); suit.closed = twin(suit.closed, "shell");
      }
      if (mask) for (const { node, geometry, v } of meshes) {
        if (node && (gasMask || shell(v, h) || visor === "shell")) suit.shells.push({ node, mesh: twin(geometry, "shell") });
      }
      if (suit.covered) {
        suit.glass.geometry = suit.frame.geometry = null;
        return;
      }
      if (hood) for (let i = 1; i < outer.length; i++) meshes.push(outer[i]);
      const size = shieldSize(meshes, h, head.position.y < h * 0.3), key = size.join("/");
      let made = visors.get(key);
      if (!made) visors.set(key, made = visorOf(...size));
      suit.glass.geometry = made.glass;
      suit.frame.geometry = made.frame;
    };
    // A leg whose knee bends: the standing leg's foot and height, and the pieces below the knee, each with where that foot
    // lies in its own frame (their joints only turn).
    const kneeOf = (parts, side) => {
      const leg = parts[`leg${side}`], b = boundsOf(leg.skins.stand), foot = b.min[1], pieces = [];
      for (const name of BELOW_KNEE) for (const node of [parts[name + side]].flat()) {
        let y = foot;
        for (let n = node; n !== leg; n = n.parent) y -= n.position.y;
        pieces.push({ node, foot: y });
      }
      return { thigh: leg.skins.thigh, upright: leg.skins.stand.verts, foot, tall: b.max[1] - foot, pieces };
    };
    // The separated torso skin leaves the loose lap and fringe on their own nodes,
    // which strip hides. Its trunk stays the same through standing, walking and sitting.
    const fit = (cave, suit) => {
      const parts = cave.parts;
      suit.seen = parts.torso.skins?.rest || parts.torso.geometry;
      suit.body.clear();
      for (let i = 0; i < ORDER.length; i++) {
        const [key, , region] = ORDER[i], node = parts[key];
        const own = i === TRUNK ? node.skins?.seated || node.skins?.moving || node.geometry : node?.geometry;
        const bends = region === "leg" && node && parts[`shin${key.slice(3)}`] ? kneeOf(parts, key.slice(3)) : null;
        suit.nodes[i] = node || null;
        suit.bends[i] = bends;
        suit.meshes[i] = !own || !own.verts.length || bends ? null : twin(own, region);
        if (node) suit.body.add(node);
        if (bends) for (const piece of bends.pieces) suit.body.add(piece.node);
      }
      suit.nodes[HEAD] = parts.head; suit.nodes[ROOT] = cave.root;
      suit.body.add(parts.head);
      // The visor is sized once over all that is on the head, so an axolotl's gills are measured as built and then go
      // back to where they had swayed.
      const gills = parts.gills, turns = gills && gills.map((node) => ({ ...node.rotation }));
      BL.characterAura.restGills(cave);
      fitVisor(cave, suit);
      if (gills) for (let i = 0; i < gills.length; i++) Object.assign(gills[i].rotation, turns[i]);
    };
    const hide = (node) => {
      if (node.visible) { node.visible = false; stripped.push(node); }
    };
    const extinguish = (cave) => {
      const { nativeHeadgear, armL, fingersL, forearmL } = cave.parts;
      if (nativeHeadgear) for (let i = 0; i < nativeHeadgear.length; i++) {
        const node = nativeHeadgear[i];
        if (mouthProp(node, cave.traits.height)) hide(node);
      }
      if (cave.traits.cigarette) {
        const hand = fingersL || armL;
        for (let i = 0; i < hand.children.length; i++) {
          const node = hand.children[i];
          if (node !== forearmL && node.geometry && glowing(node.geometry)) hide(node);
        }
      }
    };
    /** How far on `cave`'s suit is, 0 (off) to 1 (all of it). */
    const wear = (cave, level) => {
      if (disposed || !cave || !cave.parts) return;
      extinguish(cave);
      let suit = worn.get(cave);
      if (!suit) {
        if (!(level > 0)) return;
        // The visor rides the head, so it turns with it and the first person's own head takes it out of the view.
        const glass = createNode({ visible: false, sightHidden: true }), frame = createNode({ visible: false, sightHidden: true });
        worn.set(cave, suit = { level: 0, glass, frame, seen: null, nodes: [], meshes: [], bends: [], body: new Set() });
        fit(cave, suit);
        addChild(cave.parts.head, glass, frame);
        suit.last = frame; suit.count = cave.parts.head.children.length;
      }
      suit.level = level;
      if (!(level > 0)) take(cave, suit);
    };
    const take = (cave, suit) => {
      removeChild(cave.parts.head, suit.glass); removeChild(cave.parts.head, suit.frame);
      worn.delete(cave);
    };
    const levelOf = (cave) => { const suit = worn.get(cave); return suit ? suit.level : 0; };
    const restore = () => {
      for (let i = 0; i < painted.length; i++) painted[i].geometry = was[i];
      for (let i = 0; i < stripped.length; i++) stripped[i].visible = true;
      painted.length = was.length = stripped.length = 0;
    };
    // Everything hung on a suited part of the body goes out of sight for the frame: whatever is not the body's own
    // and not the suit's.
    const strip = (suit, node) => {
      const children = node.children;
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (!child.visible || child.seatSupport || kit?.keep(child) || suit.body.has(child) || child === suit.glass || child === suit.frame) continue;
        hide(child);
      }
    };
    const put = (node, mesh) => { painted.push(node); was.push(node.geometry); node.geometry = mesh; };
    // A leg whose knee bends changes its mesh as it walks and sits, so it wears the twin of the one it has this frame. Its
    // seated meshes are the standing one's points moved (body-frame-v2.js), so they are coloured by where those stand.
    const paintLeg = (suit, leg, bends) => {
      const own = leg.geometry;
      if (own && !suited.has(own)) put(leg, twin(own, "leg", bends.foot, bends.tall, own !== bends.thigh && own.verts.length === bends.upright.length ? bends.upright : undefined));
      for (let i = 0; i < bends.pieces.length; i++) {
        const { node, foot } = bends.pieces[i];
        if (node.geometry && !suited.has(node.geometry)) put(node, twin(node.geometry, "leg", foot, bends.tall));
        strip(suit, node);
      }
    };
    const paint = () => {
      if (disposed) return;
      for (const [cave, suit] of worn) {
        // A body its scene has taken out of the graph (another player who left, or came back as another body) is let
        // go of here, so nothing of it is fitted, painted or kept again.
        if (!cave.root.parent) { take(cave, suit); continue; }
        const { torso, head } = cave.parts;
        if ((torso.skins?.rest || torso.geometry) !== suit.seen || cave.headOpen !== suit.head || cave.equipmentHatNode !== suit.hat
          || head.children.length !== suit.count || head.children.at(-1) !== suit.last) fit(cave, suit);
        const level = suit.level;
        for (let i = 0; i < ORDER.length; i++) {
          const node = suit.nodes[i];
          if (!node || level < ORDER[i][3]) continue;
          const mesh = suit.meshes[i];
          if (suit.bends[i]) paintLeg(suit, node, suit.bends[i]);
          else if (mesh && node.geometry && !suited.has(node.geometry)) put(node, mesh);
          strip(suit, node);
        }
        if (level >= ORDER[TRUNK][3]) strip(suit, suit.nodes[ROOT]);
        const masked = level >= VISOR;
        if (masked) {
          strip(suit, head);
          const own = head.geometry === cave.headClosed ? suit.closed : suit.open;
          if (own !== head.geometry) put(head, own);
          for (let i = 0; i < suit.shells.length; i++) {
            const { node, mesh } = suit.shells[i];
            put(node, mesh);
          }
        }
        suit.glass.visible = suit.frame.visible = masked && !suit.covered;
      }
    };
    const forget = (cave) => { const suit = worn.get(cave); if (suit) take(cave, suit); };
    const liveGeometry = (out) => {
      for (const g of suited) out.add(g);
      for (const made of visors.values()) out.add(made.glass).add(made.frame);
    };
    const dispose = () => {
      if (disposed) return;
      restore();
      for (const [cave, suit] of [...worn]) take(cave, suit);
      for (const g of suited) renderer.releaseGeometry(g);
      for (const made of visors.values()) { renderer.releaseGeometry(made.glass); renderer.releaseGeometry(made.frame); }
      twins.clear(); coveralls = 0; visors.clear(); suited.clear();
      disposed = true;
    };
    return { wear, levelOf, forget, restore, paint, liveGeometry, dispose,
      stats: () => ({ worn: worn.size, twins: twins.size, coveralls, visors: visors.size, painted: painted.length, stripped: stripped.length }) };
  };
  BL.cleanroomSuit = { create, ORDER, VISOR, TONE };
})();
