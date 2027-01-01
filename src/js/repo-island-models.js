// Merge Rock's geometry, off the main island's south rim: a small round floating island of voxel stone, a stone lip
// round its edge, a stone bridge to the lip from the top of the south stairs (where the Oogatron arches over the path),
// and a carved totem for every repository `repo-island-data.js` lists, each from the meadow totems' own kit
// (`totem-models.js`) and standing that repository's importance times Bitcoin Core's height.
//
// The island's frame: its middle at the origin, y 0 its top (the bridge's deck and the south terrace's height), north
// (-z) back toward the main island. The island turns slowly about its middle (repo-island.js), lip and all; the lip is
// round, so the bridge, which does not turn, always meets it. Bitcoin Core stands in the middle of a paved plaza, the
// rest of its section in a ring round it, and a ring path round that. Every other section has a wedge of the outer
// island between two spoke paths, clockwise from north, in `SECTIONS` order and as wide as its totems need;
// within a wedge the totems stand close in up to five rows, the most important nearest the plaza and in each row's
// middle, so the island rises to Core, every one facing out toward the lip. The section's carved sign with its badge
// lies flat in the lip at the wedge's middle, read from the lip looking in.
//
// `plan()` is the layout, pure and computed once a page from the data: every totem's place, turn, design and layout,
// the sections' wedges, signs and spokes, and the totems gathered into chunks of up to `CHUNK` neighbours, each a
// merged mesh. `designFor` gives each repository a carving of its own: its section's crests and paints, faces, wood,
// wings and studs drawn from a hash of its name, five faces for the most important down to two, and no two alike
// (the meadow's four keep their own designs). `spot(island)` finds the south rim, where the bridge leaves it, and
// the island's middle a deck's length past it, throwing if another islet comes within CLEAR of it. The ground and its
// paths are the island's own moss and cobble (`GROUND`), not the main island's grass and dirt.
//
// Geometry, each cached for the page and released with the hub's caches: `rockSteps` (the top a half-metre lattice
// painted with the plaza's bed, the paths' grout and the ground, its `collisionGeometry` a closed turned shell whose top
// is the island's top and the lip's, the lip's inlaid stonework (`lip`), the paths' cobbles, kerbs, leaves and plaza
// mosaic (`pavement`), and the crystals hanging under every totem in place of a rock keel (`crystals`)), `bridge()` (stone in
// island coordinates: a flagged deck whose end follows the lip's round edge, a stepped arch with a ledge under
// the rim, solid parapets and pillars of one height (`walls`: where they stand), and a lantern on each pillar
// whose glass is `glass`, with their glow points in `lamps`), `signs()` (every section's sign laid flat in the lip, never
// solid), and `chunkSteps(k, tier)`: a chunk's carvings merged at one of three details (`near`, `far`
// for across the island, `distant` for across the water) as `mesh`, the carvings walk-through; the distant
// build also gives each totem's runes (`glyphs`, for the lit bands) and all eye sockets
// (`eyes`); every detail carries its matching painted surfaces (`features`); `crystals()` is the cluster under the island, each crystal with the totems over it, and `gem(k)` the
// glowing copy of one. The camera query uses the same cuts, indexed by metre under the rock.
(() => {
  "use strict";
  const BL = window.BL = window.BL || {};
  const { models, math } = BL;
  const { box, bevelBox, merge, moved, turnedX, turnedY, turn, noShadow, cachedSteps, cached } = models;
  const { hexToRgb, fnv1a, mulberry32 } = math;
  const { pause, due } = BL.buildTasks;
  const TAU = Math.PI * 2;

  // The island: its radius to the lip's outer edge and its top, a half-metre lattice `soil` deep. The lip: its width, how far its top stands over the island's (a kerb's step), how far
  // its wall goes down, and its flags round. The bridge: its span from the rim to the lip, its width, the deck slab's
  // depth, the parapets' height and thickness, pillars `pillar` square and `pillarH` high every `pillarStep` metres, and
  // the threshold, the first `sill` metres of flags, which lie on the main island's terrace `proud` of it. The
  // parapets run from `head` metres in, their first pillars standing on the terrace's edge clear of the Oogatron's
  // posts, to `clear` off the lip's round edge, so neither end leaves a way off the deck's side.
  const ISLE = { R: 15.75, unit: 0.5, soil: 1.5 };
  const LIP = { width: 1.4, rise: 0.08, drop: 1.5, flags: 72 };
  const BRIDGE = { span: 16, width: 4.6, slab: 0.6, parapet: 0.82, wall: 0.4, pillar: 0.66, pillarH: 1.3, pillarStep: 4, sill: 3.2, proud: 0.025, head: 1.1, clear: 0.1 };
  // The plan's radii: the plaza, the Core ring the rest of Core's section stands on, the ring path, the spokes' half
  // width, the least gap between two totems' reaches, the edge of the top, where the lip begins, and the middle of the
  // lip's flags, where the section plaques lie.
  const PLAN = { plaza: 2.4, coreRing: 4.1, ringIn: 5.5, ringOut: 6.5, spoke: 0.55, gap: 0.3, edge: ISLE.R - LIP.width, sign: ISLE.R - LIP.width / 2 };
  // A carving's girth, as its height, follows its importance: its scale across from the least important's to Core's
  // (`totemModels.layoutOf` keeps it near the scale its height gives, so no face is squashed).
  const GIRTH = [0.38, 0.66];
  // Up to four neighbours a chunk: few enough that merging, packing or uploading one never holds a frame for long.
  const CHUNK = 4;
  // The three details a chunk is carved at (`totemModels.carve`'s `detail`).
  const TIERS = { near: 0.45, far: 0.3, distant: 0.15 };
  // How far the island keeps from the other islets.
  const CLEAR = 8;
  // The ground's own look, moss and cobble: the ground's three tones, the grout the paths' cobbles are set in (two
  // tones) and the cobbles' and kerbs' own, and the lip's flags, grout,
  // wall stones and plinth.
  const GROUND = {
    ground: ["#35543a", "#405c37", "#4c683f", "#557345", "#627f45", "#728849", "#84934e"], path: ["#504b42", "#413e39"], grout: "#383739",
    cobbles: ["#aea694", "#998e7e", "#c0b6a1", "#908779", "#a59d8b"], kerbs: ["#656870", "#767678", "#5c6165"],
    lip: ["#a69a85", "#938875", "#b8ac94", "#948f88"], wall: ["#766d69", "#625e61", "#867970", "#706666"], plinth: "#403c50"
  };
  const SLATE = hexToRgb("#434457"), AMBER = hexToRgb("#d69a48"), IVORY = hexToRgb("#f1d697");
  const P = BL.terrain.PALETTE.length;
  // The terrain's palette, then the island's own: its ground, paths, plaza and lip.
  const PALETTE = [...BL.terrain.PALETTE, ...[...GROUND.ground, ...GROUND.path, GROUND.grout, "#6a625b"].map(hexToRgb)];
  const PATH = P + GROUND.ground.length;
  const C = { stone: 5, stoneDark: 6, dirt: 8, ground: P, path: PATH, path2: PATH + 1, edge: PATH + 2, kerb: PATH + 3 };

  // ---- designs -------------------------------------------------------------------------------------------------
  // Each section's crests and paints; a carving's paint and second paint are drawn from these, never the same.
  const BTC = "#f7931a", BONE = "#e8dcc0", RED = "#a8442a", GOLD = "#f2c230", OCHRE = "#c8782e";
  const STYLES = {
    core: { crests: ["key", "orb", "star", "scroll", "shield", "chain"], paints: [BTC, "#d38a22", OCHRE], paints2: [BONE, RED, GOLD] },
    nodes: { crests: ["tower", "gear", "orb"], paints: ["#2f8f86", "#3d7a6e", "#5aa89a"], paints2: [GOLD, BONE, "#e06a3a"] },
    indexers: { crests: ["eye", "scroll", "orb"], paints: ["#3a8fc0", "#2f6f9a", "#5aa6d0"], paints2: [GOLD, BONE, "#e06a3a"] },
    libraries: { crests: ["chain", "scroll", "gear", "key"], paints: ["#b8742a", "#8a5a2a", "#c89040"], paints2: ["#3d6e5a", BONE, "#2f6f9a"] },
    lightning: { crests: ["bolt", "star", "orb"], paints: ["#7a52b0", "#5b3e96", "#9a72d0"], paints2: [GOLD, "#ffe066", BONE] },
    "lightning-tools": { crests: ["bolt", "gear", "chain"], paints: ["#5b4bb0", "#6a5ac8", "#4a3a90"], paints2: ["#f2a630", GOLD, BONE] },
    "software-wallets": { crests: ["key", "moon", "star", "headdress"], paints: ["#3f9a5a", "#2f7f4a", "#5ab070"], paints2: ["#6fb8d8", GOLD, BONE] },
    "hardware-wallets": { crests: ["shield", "key", "tower"], paints: ["#4a6fa0", "#2e4e7a", "#6a8ab8"], paints2: ["#c8ccd0", "#e06a3a", GOLD] },
    payments: { crests: ["headdress", "star", "flame"], paints: ["#4f9a3a", "#3f8a2a", "#6aaa48"], paints2: [OCHRE, GOLD, BONE] },
    privacy: { crests: ["moon", "shield", "eye"], paints: ["#3a3a48", "#4a4058", "#2a2a36"], paints2: ["#8a6ab8", "#b0a0d0", BONE] },
    mining: { crests: ["pick", "flame", "gear"], paints: ["#b8402a", "#a03020", "#c85a30"], paints2: ["#f2a630", GOLD, BONE] },
    layers: { crests: ["chain", "orb", "tower"], paints: ["#2f5fa8", "#3a78b8", "#24508a"], paints2: ["#4ac0b0", BONE, GOLD] },
    "dev-tools": { crests: ["scroll", "gear", "star"], paints: [BONE, "#d8cfb8", "#c0b8a0"], paints2: ["#2f6f9a", RED, "#3d6e5a"] },
    nostr: { crests: ["headdress", "star", "moon"], paints: ["#8e44ad", "#a05ac0", "#7a3a98"], paints2: ["#e070b0", GOLD, BONE] }
  };
  // Woods as the meadow's totems carve them: the wood, its light and its dark.
  const WOODS = [["#7a4a2a", "#8e5a34", "#4e2f18"], ["#6e5a4a", "#86725e", "#463a30"], ["#a07a50", "#b48c5e", "#6a4e30"], ["#9a4e30", "#ae6040", "#5e2e1a"],
    ["#5e4630", "#74583c", "#3a2a1c"], ["#8a6a48", "#a0805a", "#5a4430"], ["#6a3a28", "#804a34", "#40221a"], ["#7e6a52", "#968066", "#4e4232"]];
  // The meadow's four keep their carvings, and a few repositories carry the crest their work is: the BIPs a scroll,
  // the curve's library a key, the hardware wallet interface a shield.
  const MEADOW = { "bitcoin/bitcoin": "CORE", "lightningnetwork/lnd": "LND", "ElementsProject/lightning": "CLN", "btcpayserver/btcpayserver": "BTCPAY" };
  const CRESTED = { "bitcoin/bips": "scroll", "bitcoin-core/secp256k1": "key", "bitcoin-core/HWI": "shield", "lightning/bolts": "scroll", "bitcoinbook/bitcoinbook": "scroll", "mempool/mempool": "eye", "stratum-mining/stratum": "pick" };
  const FACES = ["ooga", "gorilla", "bird", "owl", "sun", "frog"];
  const faceCount = (importance) => importance >= 0.8 ? 5 : importance >= 0.55 ? 4 : importance >= 0.32 ? 3 : 2;
  // A carving's own design, `taken` the signatures already given out.
  const designFor = (repo, taken) => {
    const meadow = MEADOW[repo.repo];
    if (meadow) {
      const d = BL.totemModels.DESIGNS[meadow];
      taken.add(signature(d));
      return d;
    }
    const style = STYLES[repo.section] || STYLES["dev-tools"], h = fnv1a(repo.repo), rand = mulberry32(h);
    const pick = (list) => list[Math.floor(rand() * list.length)];
    for (let attempt = 0; ; attempt++) {
      const n = faceCount(repo.importance), faces = [];
      for (let k = 0; k < n; k++) {
        let kind = pick(FACES);
        while (kind === faces[k - 1] || n <= 4 && faces.includes(kind)) kind = pick(FACES);
        faces.push(kind);
      }
      const wood = pick(WOODS), paint = pick(style.paints);
      let paint2 = pick(style.paints2);
      if (paint2 === paint) paint2 = BONE;
      const top = faces[faces.length - 1];
      const d = {
        faces, crest: attempt === 0 && CRESTED[repo.repo] || pick(style.crests),
        wings: top === "bird" && rand() < 0.75 ? 0.9 + rand() * 0.35 : 0, studs: repo.importance >= 0.45 && rand() < 0.5,
        wood: wood[0], lt: wood[1], dk: wood[2], paint, paint2
      };
      const key = signature(d);
      if (taken.has(key) && attempt < 64) continue;
      if (taken.has(key)) throw new Error(`Merge Rock: no design of its own for ${repo.repo}`);
      taken.add(key);
      return d;
    }
  };
  const signature = (d) => [d.faces.join("-"), d.crest, d.wood, d.paint, d.paint2, d.wings ? "w" : "", d.studs ? "s" : ""].join("|");

  // ---- the plan ------------------------------------------------------------------------------------------------
  const polar = (theta, r) => ({ x: Math.sin(theta) * r, z: -Math.cos(theta) * r });
  const outward = (x, z) => Math.atan2(x, z);
  // Spreads `row` over the arc from `a0` to `a1` at radius r, the most important in the middle, each given the room
  // its reach needs, with `hole` metres left empty at the arc's middle (the Core ring).
  const spread = (row, r, a0, a1, hole, out) => {
    const order = [];
    row.slice().sort((a, b) => b.importance - a.importance).forEach((t, k) => { if (k % 2) order.push(t); else order.unshift(t); });
    const widths = order.map((t) => 2 * t.L.reach + PLAN.gap), used = widths.reduce((a, b) => a + b, 0) + hole;
    const spare = Math.max(0, (a1 - a0) * r - used) / (order.length + 1);
    let at = a0 * r + spare, middle = (a0 + a1) / 2 * r, holeDone = !hole;
    order.forEach((t, k) => {
      if (!holeDone && at + widths[k] / 2 > middle - hole / 2) { at += hole; holeDone = true; }
      const theta = (at + widths[k] / 2) / r, p = polar(theta, r);
      out.push({ ...t, x: p.x, z: p.z, r, theta, ry: outward(p.x, p.z) });
      at += widths[k] + spare;
    });
  };
  // Packs a wedge's totems, most important first, each into the innermost free place nearest the wedge's middle: off
  // the ring path, a spoke's half width and a gap off either edge, a gap inside the lip and a gap clear of every reach
  // already placed, so a wedge fills ring by ring and the island rises toward Core. `STEP` is how finely it looks; each
  // search starts a ring's depth inside the last one placed, since the rings inside that are full.
  const STEP = 0.15;
  const packWedge = (list, from, to, lead, tail, out) => {
    const mine = [], mid = (from + to) / 2;
    let left = 0, floor = 0;
    for (const t of list) {
      const reach = t.L.reach;
      let at = null;
      for (let r = Math.max(PLAN.ringOut + PLAN.gap + reach, floor); !at && r + reach <= PLAN.edge - PLAN.gap; r += STEP) {
        const a0 = from + (lead + reach) / r, a1 = to - (tail + reach) / r, half = Math.max(a1 - mid, mid - a0);
        for (let m = 0; !at && ((m + 1) >> 1) * STEP / r <= half; m++) {
          const a = mid + ((m + 1) >> 1) * (m & 1 ? 1 : -1) * STEP / r;
          if (a < a0 || a > a1) continue;
          const x = Math.sin(a) * r, z = -Math.cos(a) * r;
          let clear = true;
          for (const u of mine) {
            const dx = x - u.x, dz = z - u.z, room = reach + u.L.reach + PLAN.gap;
            if (dx * dx + dz * dz < room * room) { clear = false; break; }
          }
          if (clear) at = { x, z, r, theta: a };
        }
      }
      if (!at) { left++; continue; }
      floor = at.r - 2 * reach - PLAN.gap;
      const placed = { ...t, ...at, ry: outward(at.x, at.z) };
      mine.push(placed);
      out.push(placed);
    }
    return left;
  };
  const plan = cached(() => {
    const D = BL.repoIslandData, TM = BL.totemModels, taken = new Set(), sections = new Map();
    for (const s of D.SECTIONS) sections.set(s.id, { ...s, totems: [] });
    D.REPOS.forEach((repo, index) => {
      const design = designFor(repo, taken);
      const word = repo.word, L = TM.layoutOf(design, repo.importance, GIRTH[0] + GIRTH[1] * repo.importance);
      sections.get(repo.section).totems.push({ index, repo: repo.repo, name: repo.name, word, section: repo.section, importance: repo.importance, design, L, seed: 9000 + index });
    });
    const placed = [], signs = [], spokes = [], wedges = [];
    // Core: Bitcoin Core in the middle facing north, the rest round it on the Core ring, facing out.
    const core = sections.get("core");
    const centre = core.totems.find((t) => t.repo === "bitcoin/bitcoin");
    placed.push({ ...centre, x: 0, z: 0, r: 0, theta: 0, ry: Math.PI });
    const ring = core.totems.filter((t) => t !== centre);
    // Spread evenly all the way round: the arc runs one gap past a full turn, so the gap across its ends is the others'.
    const ringNeed = ring.reduce((sum, t) => sum + 2 * t.L.reach + PLAN.gap, 0), ringGap = (TAU * PLAN.coreRing - ringNeed) / ring.length;
    if (ringGap < 0) throw new Error("Merge Rock: the Core ring is overfull");
    const ringRow = [];
    spread(ring, PLAN.coreRing, 0, TAU + ringGap / PLAN.coreRing, 0, ringRow);
    for (const t of ringRow) placed.push({ ...t, ry: outward(t.x, t.z) });
    // The wedges, meeting at the spokes' middles: each section's share of the circle first by the ground its totems
    // need (each reach's square with a gap) and the strips its spokes keep, then, for a few passes, packed and each
    // share scaled by how much of its wedge's ground its totems took (or more, by how many found no room), so every
    // section fills out toward the lip alike. The pass kept is the one where all fit and the emptiest wedge is fullest,
    // the first where every wedge is past 85% full.
    const outer = [...sections.values()].filter((s) => s.id !== "core"), depth = PLAN.edge - PLAN.ringOut;
    const edge = PLAN.spoke + PLAN.gap * 0.5, reachable = (PLAN.edge - PLAN.gap) ** 2 - PLAN.ringOut ** 2;
    const lists = outer.map((s) => s.totems.slice().sort((a, b) => b.importance - a.importance || a.index - b.index));
    const need = outer.map((s) => s.totems.reduce((sum, t) => sum + (2 * t.L.reach + PLAN.gap) ** 2, 0) + 2 * edge * depth);
    let packed = null, best = null, bestFill = -Infinity;
    for (let pass = 0; pass < 5; pass++) {
      const total = need.reduce((a, b) => a + b, 0);
      let theta = 0;
      packed = outer.map((s, k) => {
        const from = theta, to = theta + TAU * need[k] / total, out = [];
        theta = to;
        const left = packWedge(lists[k], from, to, edge, edge, out);
        const far = out.reduce((most, t) => Math.max(most, Math.hypot(t.x, t.z) + t.L.reach), PLAN.ringOut);
        return { s, from, to, out, left, fill: left ? 1 + 2 * left / lists[k].length : (far * far - PLAN.ringOut ** 2) / reachable };
      });
      const least = packed.every((w) => !w.left) ? Math.min(...packed.map((w) => w.fill)) : -Infinity;
      if (!best || least > bestFill) { best = packed; bestFill = least; }
      if (bestFill > 0.85) break;
      need.forEach((n, k) => { need[k] = n * Math.max(0.5, packed[k].fill) ** 0.7; });
    }
    for (const { s, from, to, out, left } of best) {
      if (left) throw new Error(`Merge Rock: the ${s.name} wedge has no room for ${left} more`);
      wedges.push({ id: s.id, name: s.name, badge: s.badge, from, to, count: s.totems.length });
      spokes.push(from);
      const sp = polar((from + to) / 2, PLAN.sign);
      signs.push({ id: s.id, name: s.name, badge: s.badge, x: sp.x, z: sp.z, ry: outward(sp.x, sp.z) });
      placed.push(...out);
    }
    // Chunks: Core's middle and ring, then each wedge ring by ring across it.
    const chunks = [];
    const gather = (list) => {
      for (let k = 0; k < list.length; k += CHUNK) chunks.push(list.slice(k, k + CHUNK).map((t) => t.at));
    };
    placed.forEach((t, at) => { t.at = at; });
    gather(placed.filter((t) => t.section === "core"));
    for (const w of wedges) gather(placed.filter((t) => t.section === w.id).sort((a, b) => a.r - b.r || a.theta - b.theta));
    const bounds = chunks.map((list) => {
      let x = 0, z = 0;
      for (const at of list) { x += placed[at].x; z += placed[at].z; }
      x /= list.length; z /= list.length;
      let radius = 0;
      for (const at of list) radius = Math.max(radius, Math.hypot(placed[at].x - x, placed[at].z - z) + placed[at].L.reach);
      return { x, z, radius };
    });
    // No two reaches may touch, nor any reach a path.
    for (let a = 0; a < placed.length; a++) {
      const t = placed[a];
      for (let b = a + 1; b < placed.length; b++) {
        const u = placed[b];
        if (Math.hypot(t.x - u.x, t.z - u.z) < t.L.reach + u.L.reach + PLAN.gap * 0.5) throw new Error(`Merge Rock: ${t.repo} and ${u.repo} stand too close`);
      }
      if (t.r && pathAt(t.x, t.z, spokes, t.L.reach * 0.5)) throw new Error(`Merge Rock: ${t.repo} stands on a path`);
    }
    return { totems: placed, chunks, bounds, signs, spokes, wedges, byIndex: D.REPOS.map((_, i) => placed.find((t) => t.index === i)) };
  });

  // Whether (x, z) lies on a path, widened by `pad`: the ring path and the spokes between wedges.
  const pathAt = (x, z, spokes, pad = 0) => {
    const r = Math.hypot(x, z);
    if (r >= PLAN.ringIn - pad && r <= PLAN.ringOut + pad) return true;
    if (r < PLAN.ringOut || r > PLAN.edge) return false;
    for (const a of spokes) {
      const along = x * Math.sin(a) - z * Math.cos(a), across = x * Math.cos(a) + z * Math.sin(a);
      if (along > 0 && Math.abs(across) <= PLAN.spoke + pad) return true;
    }
    return false;
  };

  // ---- where it stands -----------------------------------------------------------------------------------------
  // The south rim straight out from the stairs, the terrace's height there, and the island's middle in the world.
  const spot = (island) => {
    let rim = island.radius - 3;
    while (rim < island.radius + 1 && island.surfaceAt(0, rim + 0.1) > 0.5) rim += 0.1;
    const y = island.surfaceAt(0, rim - 0.3), z = rim + BRIDGE.span + ISLE.R;
    // The other islets stay well clear: the Mempool island where its spot puts it, and the Timechain Sphere anywhere
    // out along its bearing, as ₿IFRÖST's islet checks them.
    const pool = BL.poolModels.spot(island, {}), T = BL.timechainModels, out = Math.max(0, z * T.DIR.z);
    for (const [name, ox, oz, r] of [["Mempool island", pool.x, pool.z, BL.poolModels.SITE.reach], ["Timechain Sphere", T.DIR.x * out, T.DIR.z * out, T.SITE.radius]]) {
      const apart = Math.hypot(ox, z - oz) - r - ISLE.R;
      if (apart < CLEAR) throw new Error(`Merge Rock comes within ${apart.toFixed(1)} m of the ${name}`);
    }
    return { x: 0, y, z, rim };
  };

  // ---- the rock ------------------------------------------------------------------------------------------------
  const noise = (x, z) => Math.sin(x * 0.41 + 1.3) * Math.cos(z * 0.37 - 0.7) + 0.5 * Math.sin((x + z) * 0.23 + 2.1);
  // Leave grass beneath the kerbs. A whole lattice cell of grout across an angled
  // edge would poke through the paving as a row of dark teeth.
  const topAt = (x, z, ix, iz, spokes) => {
    const r = Math.hypot(x, z);
    if (r > PLAN.edge + ISLE.unit * Math.SQRT1_2) return C.kerb;
    if (r < PLAN.plaza || pathAt(x, z, spokes, -ISLE.unit * Math.SQRT1_2)) return (ix + iz) % 2 ? C.path2 : C.path;
    const n = noise(x, z) + noise(x * 4, z * 4) * 0.45 + noise(x * 11, z * 11) * 0.24;
    return C.ground + math.clamp(Math.round(3 + 2.3 * n), 0, GROUND.ground.length - 1);
  };

  // ---- stonework -----------------------------------------------------------------------------------------------
  // A face through `pts` ([x, y, z] corners), wound to face away from (hx, hy, hz), a point inside its piece.
  const facet = (g, pts, hx, hy, hz, color, emissive = 0) => {
    const [a, b, c] = pts, n = pts.length;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let mx = 0, my = 0, mz = 0;
    for (const p of pts) { mx += p[0] / n; my += p[1] / n; mz += p[2] / n; }
    if ((uy * vz - uz * vy) * (mx - hx) + (uz * vx - ux * vz) * (my - hy) + (ux * vy - uy * vx) * (mz - hz) < 0) pts = pts.slice().reverse();
    const i = [];
    for (const p of pts) { i.push(g.verts.length / 3); g.verts.push(p[0], p[1], p[2]); }
    g.faces.push(emissive ? { i, color, emissive } : { i, color });
  };
  const ringAt = (r, a, y) => [Math.sin(a) * r, y, -Math.cos(a) * r];
  // A stone of the ring between radii r0 and r1, bearings a0 and a1, heights y0 and y1.
  const block = (g, r0, r1, a0, a1, y0, y1, color, underside = false) => {
    const h = ringAt((r0 + r1) / 2, (a0 + a1) / 2, (y0 + y1) / 2), q = (pts) => facet(g, pts, h[0], h[1], h[2], color);
    if (underside) q([ringAt(r0, a0, y0), ringAt(r1, a0, y0), ringAt(r1, a1, y0), ringAt(r0, a1, y0)]);
    q([ringAt(r0, a0, y1), ringAt(r1, a0, y1), ringAt(r1, a1, y1), ringAt(r0, a1, y1)]);
    q([ringAt(r1, a0, y0), ringAt(r1, a1, y0), ringAt(r1, a1, y1), ringAt(r1, a0, y1)]);
    q([ringAt(r0, a0, y0), ringAt(r0, a0, y1), ringAt(r0, a1, y1), ringAt(r0, a1, y0)]);
    q([ringAt(r0, a0, y0), ringAt(r1, a0, y0), ringAt(r1, a0, y1), ringAt(r0, a0, y1)]);
    q([ringAt(r0, a1, y0), ringAt(r0, a1, y1), ringAt(r1, a1, y1), ringAt(r1, a1, y0)]);
  };
  // A laid stone at (x, z), `hl` long along (dx, dz) and `hw` across, from y0 to y1, its top drawn in to `taper`.
  const stone = (g, x, z, dx, dz, hl, hw, y0, y1, taper, color, chip = 0) => {
    const at = (sl, sw, y, k) => [x + (dx * sl * hl - dz * sw * hw) * k, y, z + (dz * sl * hl + dx * sw * hw) * k];
    const corners = chip ? [[1 - chip / hl, 1], [1, 1 - chip / hw], [1, -1], [-1 + chip / hl, -1], [-1, -1 + chip / hw], [-1, 1]]
      : [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    const bottom = corners.map(([a, b]) => at(a, b, y0, 1)), top = corners.map(([a, b]) => at(a, b, y1, taper));
    const hy = (y0 + y1) / 2;
    facet(g, top, x, hy, z, color);
    for (let k = 0; k < corners.length; k++) {
      const next = (k + 1) % corners.length;
      facet(g, [bottom[k], bottom[next], top[next], top[k]], x, hy, z, color);
    }
  };
  const shades = (rand, list) => () => hexToRgb(list[Math.floor(rand() * list.length)]);
  const paintedStone = (base, paint) => mix(base, paint, 0.8);

  // Keep the brass setting dark. Only the diamond's four facets join the lit quartz below.
  const wallInlay = (g, a, r, y, hue) => {
    const diamond = (r, w, h) => [ringAt(r, a, y + h), ringAt(r, a + w / r, y), ringAt(r, a, y - h), ringAt(r, a - w / r, y)];
    const outer = diamond(r - 0.01, 0.38, 0.21), inner = diamond(r + 0.018, 0.26, 0.15);
    const peak = ringAt(r + 0.036, a, y), lit = { verts: [], faces: [], lines: [] };
    const tint = HUES[hue], bright = INLAY_LIGHT[hue];
    for (let k = 0; k < 4; k++) {
      const next = (k + 1) % 4, face = [inner[k], inner[next], peak];
      facet(g, [outer[k], outer[next], inner[next], inner[k]], 0, y, 0, k % 3 ? AMBER : IVORY);
      facet(g, face, 0, y, 0, k % 3 ? tint[1] : tint[3]);
      facet(lit, face, 0, y, 0, bright[k], 1);
    }
    return { lit, totems: [] };
  };

  // Two staggered rows of flags run out to the wall, each a few millimetres off true. Below them three courses
  // of stone stand on a plinth, staggered over a grout backing. The skirt tucks under the island and the inner
  // wall hides the stepped edge of the lattice.
  const LIP_FLAGS = 96, WALL_STONE = 1.05;
  const innerLip = [PLAN.edge, -0.1], foot = [ISLE.R - 0.9, -LIP.drop - 0.4], outerLip = [ISLE.R - 0.05, -LIP.drop - 0.12];
  // The raised lip continues below the soil. Clip the lens to the very
  // same two sloping faces as its stone bed, leaving air under the bevel.
  const slabAt = (x, y, z, pad) => {
    if (y < foot[1] - pad || y > LIP.rise + pad) return false;
    const r2 = x * x + z * z;
    if (r2 > (ISLE.R + pad) ** 2) return false;
    if (y >= -ISLE.soil - pad) return y <= pad || r2 >= (PLAN.edge - pad) ** 2;
    if (pad) return r2 >= (PLAN.edge - pad) ** 2;
    // Distance to the current facet in units of its ring's vertex radius.
    const step = TAU / LIP_FLAGS, a = Math.atan2(z, x);
    const r = Math.sqrt(r2) * Math.cos(a - (Math.floor(a / step) + 0.5) * step) / Math.cos(step / 2);
    const inner = math.lerp(foot[0], innerLip[0], (y - foot[1]) / (innerLip[1] - foot[1]));
    const outer = math.lerp(foot[0], outerLip[0], (y - foot[1]) / (outerLip[1] - foot[1]));
    return r >= inner && (y >= outerLip[1] || r <= outer);
  };
  const lipGeometry = (inlays) => {
    const R = ISLE.R, Ri = PLAN.edge, top = LIP.rise, mid = PLAN.sign, rand = mulberry32(0x11b1);
    const flag = shades(rand, GROUND.lip), wall = shades(rand, GROUND.wall), plinth = hexToRgb(GROUND.plinth);
    const g = { verts: [], faces: [], lines: [] }, n = LIP_FLAGS;
    const bed = merge(turn([[R - 0.05, top - 0.03], [Ri, top - 0.03]], n, GROUND.grout), turn([[Ri, top - 0.03], innerLip, foot], n, GROUND.grout),
      turn([foot, outerLip], n, GROUND.plinth), turn([outerLip, [R - 0.05, top - 0.03]], n, GROUND.grout));
    [[Ri + 0.012, mid - 0.012], [mid + 0.012, R]].forEach(([r0, r1], row) => {
      for (let k = 0; k < n; k++) {
        const a0 = (k + row * 0.5) / n * TAU, a1 = a0 + TAU / n, gap = 0.012 / r1;
        block(g, r0, r1, a0 + gap, a1 - gap, 0.004, top - 0.004 + rand() * 0.008, flag(), row === 1);
      }
    });
    const courses = 3, y1 = 0.004, y0 = -LIP.drop + 0.1, h = (y1 - y0) / courses, count = Math.round(TAU * R / WALL_STONE);
    for (let c = 0; c < courses; c++) for (let k = 0; k < count; k++) {
      const a0 = (k + (c % 2) * 0.5) / count * TAU, a1 = a0 + TAU / count, gap = 0.016 / R;
      const r = R + 0.004 + rand() * 0.018, color = wall(), a = (a0 + a1) / 2;
      // Recess the joints and plane off the exposed edges of each stone.
      const lo = y1 - (c + 1) * h + 0.008, hi = y1 - c * h - 0.008, face = c === 1 ? mix(SLATE, color, 0.18) : color;
      const bevel = 0.025 + 0.014 * Math.sin(23 * a + c), inset = bevel / R;
      const rim = (rad, start, end, bottom, top) => [ringAt(rad, start, bottom), ringAt(rad, end, bottom), ringAt(rad, end, top), ringAt(rad, start, top)];
      const outer = rim(R - 0.05, a0 + gap, a1 - gap, lo, hi), inner = rim(r, a0 + gap + inset, a1 - gap - inset, lo + bevel, hi - bevel);
      facet(g, inner, 0, 0, 0, face);
      for (let j = 0; j < 4; j++) {
        const next = (j + 1) % 4;
        facet(g, [outer[j], outer[next], inner[next], inner[j]], 0, (lo + hi) / 2, 0, j === 2 ? face : mix(face, plinth, 0.3));
      }
      if (c === 1) {
        if (!(k % 2)) inlays.push(wallInlay(g, a, r, y1 - 1.5 * h, (k / 2) % HUES.length));
        else block(g, r - 0.01, r + 0.018, a0 + 0.01, a1 - 0.01, y1 - 1.5 * h - 0.028, y1 - 1.5 * h + 0.028, AMBER);
      }
    }
    for (let k = 0; k < n / 2; k++) {
      const a0 = k / (n / 2) * TAU, a1 = a0 + TAU / (n / 2), gap = 0.01 / R;
      block(g, R - 0.06, R + 0.035, a0 + gap, a1 - gap, -LIP.drop - 0.12, y0 - 0.006, plinth);
    }
    return merge(bed, g);
  };

  // Eight two-tone rays round Core, each narrowing out to a point inside a pale stone border.
  const plaza = (g) => {
    const n = 64, step = TAU / n;
    for (let row = 0; row < 6; row++) for (let k = 0; k < n; k++) {
      const r = PLAN.plaza * (0.25 + row / 8), a = k * step, gap = 0.009 / r;
      const col = k % 8, side = Math.min(col, 7 - col);
      const ray = col < 4 ? IVORY : AMBER;
      const color = row === 5 ? (side ? IVORY : AMBER) : side < (5 - row) * 0.6 ? ray : SLATE;
      block(g, r + 0.009, r + PLAN.plaza / 8 - 0.009, a + gap, a + step - gap, -0.01, 0.032, color);
    }
  };

  // Low fans of folded leaves at the back of the foot stones, clear of the boards and paths.
  const LEAVES = ["#234332", "#426d3d", "#709349", "#a1b461"].map(hexToRgb);
  const rosette = (g, t) => {
    const rand = mulberry32(fnv1a(t.repo)), side = rand() < 0.5 ? -1 : 1, angle = t.ry + side * (1.8 + rand());
    const x = t.x + Math.sin(angle) * t.L.w * 0.86, z = t.z + Math.cos(angle) * t.L.w * 0.86;
    for (let k = 0; k < 5; k++) {
      const a = angle + k * TAU / 5, dx = Math.sin(a), dz = Math.cos(a), len = 0.09 + rand() * 0.12, h = 0.08 + rand() * 0.13;
      const root = [x, -0.012, z], tip = [x + dx * len, h, z + dz * len], ridge = [x + dx * len * 0.36, h * 0.85, z + dz * len * 0.36];
      for (const s of [-1, 1]) {
        const edge = [x + dx * len * 0.5 + dz * s * 0.044, h * 0.52, z + dz * len * 0.5 - dx * s * 0.044];
        facet(g, [root, edge, ridge], x, -1, z, LEAVES[s < 0 ? 0 : 1]);
        facet(g, [ridge, edge, tip], x, -1, z, LEAVES[s < 0 ? 1 : 2 + k % 2]);
      }
    }
  };

  const KERB = 0.07;
  const paveSteps = function* (slice, { spokes, wedges, totems }) {
    const g = { verts: [], faces: [], lines: [] }, rand = mulberry32(0xc0bb1e), cobble = shades(rand, GROUND.cobbles), kerb = shades(rand, GROUND.kerbs);
    const grout = hexToRgb(GROUND.grout);
    const lay = (x, z, dx, dz, length, width) => {
      const y = 0.029 + rand() * 0.009;
      stone(g, x, z, dx, dz, length / 2 - 0.005, width / 2 - 0.005, -0.01, y, 0.94, cobble(), 0.01 + rand() * 0.022);
    };

    // Bed the three staggered courses in a continuous ring. Leave openings in
    // the outer kerb for the coloured borders and the first row of each spoke.
    const r0 = PLAN.ringIn + 2 * KERB, r1 = PLAN.ringOut - 2 * KERB, size = (r1 - r0) / 3;
    for (let k = 0; k < LIP_FLAGS; k++) {
      const a = k * TAU / LIP_FLAGS, b = (k + 1) * TAU / LIP_FLAGS;
      facet(g, [ringAt(r0 - KERB, a, 0.005), ringAt(r1 + KERB, a, 0.005), ringAt(r1 + KERB, b, 0.005), ringAt(r0 - KERB, b, 0.005)], 0, -1, 0, grout);
    }
    const kerbArc = (r, from, to) => {
      const count = Math.max(1, Math.round((to - from) * r / 0.5)), step = (to - from) / count;
      for (let k = 0; k < count; k++) {
        const a = from + (k + 0.5) * step;
        stone(g, Math.sin(a) * r, -Math.cos(a) * r, Math.cos(a), Math.sin(a), r * step / 2 - 0.006, KERB - 0.004, -0.01, 0.045, 0.95, kerb());
      }
    };
    kerbArc(PLAN.ringIn + KERB, 0, TAU);
    const outer = PLAN.ringOut - KERB, opening = Math.asin(PLAN.spoke / outer);
    for (const { from, to } of wedges) kerbArc(outer, from + opening, to - opening);
    const around = Math.round(TAU * (r0 + r1) / 2 / 0.4);
    for (let row = 0; row < 3; row++) {
      const r = r0 + (row + 0.5) * size;
      for (let k = 0; k < around; k++) {
        const a = (k + (row % 2) * 0.5) / around * TAU;
        lay(Math.sin(a) * r, -Math.cos(a) * r, Math.cos(a), Math.sin(a), TAU * (r - size / 2) / around, size);
      }
      yield* pause(slice);
    }

    // Fit whole rows between the circular path and the raised lip, with half stones against the kerbs.
    const half = PLAN.spoke - 2 * KERB, span = PLAN.edge - r1, rows = Math.round(span / 0.27), pitch = span / rows;
    const blocks = Math.round(span / 0.5), step = span / blocks;
    for (const [i, s] of spokes.entries()) {
      const ax = Math.sin(s), az = -Math.cos(s), cx = Math.cos(s), cz = Math.sin(s);
      const mid = r1 + span / 2;
      stone(g, ax * mid, az * mid, ax, az, span / 2, half + KERB, -0.01, 0.006, 1, grout);
      for (const side of [-1, 1]) {
        const wedge = wedges[side > 0 ? i : (i + wedges.length - 1) % wedges.length];
        const paint = hexToRgb(STYLES[wedge.id].paints[0]);
        const o = side * (PLAN.spoke - KERB);
        for (let k = 0; k < blocks; k++) {
          const d = r1 + (k + 0.5) * step;
          stone(g, ax * d + cx * o, az * d + cz * o, ax, az, step / 2 - 0.005, KERB - 0.003, -0.01, 0.046, 0.96, paintedStone(kerb(), paint));
        }
      }
      for (let row = 0; row < rows; row++) {
        const d = r1 + (row + 0.5) * pitch, stagger = row % 2;
        for (let k = 0; k < 2 + stagger; k++) {
          const left = Math.max(-half, (k - 1 - 0.5 * stagger) * half), right = Math.min(half, (k - 0.5 * stagger) * half);
          const o = (left + right) / 2;
          lay(ax * d + cx * o, az * d + cz * o, ax, az, pitch, right - left);
        }
      }
      yield* pause(slice);
    }
    plaza(g);
    yield* pause(slice);
    for (const t of totems) {
      if (t.r) rosette(g, t);
      if (due(slice, 15)) yield* pause(slice);
    }
    return g;
  };

  // ---- the crystals --------------------------------------------------------------------------------------------
  // The island's underside is a crystal cave's ceiling turned to the sky: a solid amethyst deepest under
  // the middle, hidden under a carpet of stout crystals packed so their roots touch (`carpet` of them on a
  // sunflower's spiral, following the curve just inside the long tips). Clusters of amethyst quartz grow through
  // it, each a slender lead crystal and a few shorter ones leaning off it from one root. The long leads also sprout
  // smaller prisms partway down. Every crystal is a six-sided prism of unequal
  // faces under a six-faced point a little off its axis, zoned as amethyst is, deep at its root to pale at its point,
  // in one of a few hues between pink and blue. The carpet is opaque so it hides the prisms behind it.
  // Only the clusters are translucent (`glass`). Clusters stand on a
  // sunflower's spiral, the middle's longest and thickest; each grows mostly down and a little out along the rock, so
  // the ceiling's silhouette is one rounded mass, lowest under Bitcoin Core. Each cluster stands under the totems
  // nearer it than any other (`crystals()`'s `totems`, places in `plan().totems`); while they are lit the runtime lays
  // luminous facets (`gem(k, band)`) over each shell, tinted by smoothly tapering light from nearby lit totems.
  const CRYSTAL = {
    hues: [["#291738", "#49305f", "#79618f", "#a38cb5"], ["#321a3b", "#57305f", "#8e5f94", "#b58fb5"], ["#202137", "#383b61", "#646c98", "#949dbb"]],
    core: ["#ff5ad2", "#7a8cff", "#ffc2ee"],
    depth: 3, clusters: 150, satellites: [4, 8], carpet: 1800, glass: 0.86, lightRange: 4.5, lightBands: 8,
    lensReach: 0.7, cell: (x, z) => Math.floor(z) * 64 + Math.floor(x)
  };
  const BASE_R = PLAN.edge + 0.4, HUES = CRYSTAL.hues.map((h) => h.map(hexToRgb)), CORE = CRYSTAL.core.map(hexToRgb);
  // Stagger the roots within the amethyst, deepest under the middle and rising to the soil at the rim.
  const rockY = (x, z) => {
    const k = Math.min(1, Math.hypot(x, z) / BASE_R);
    return Math.min(-ISLE.soil, -ISLE.soil - CRYSTAL.depth * (1 - k * k) ** 1.2 + (0.45 * noise(x * 0.9, z * 0.9) + 0.2 * noise(x * 2.3 + 5, z * 2.3 - 3)) * (1 - k ** 4));
  };
  // The rock's outward normal there, facing down and out.
  const rockNormal = (x, z) => {
    const e = 0.25, dx = (rockY(x + e, z) - rockY(x - e, z)) / (2 * e), dz = (rockY(x, z + e) - rockY(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz);
    return [dx / l, -1 / l, dz / l];
  };
  // A quartz crystal rooted at (x, y, z) (sunk a little into the rock) along (ax, ay, az), `r` across and `len` long:
  // `sides` unequal prism faces, zoned with six sides from `c[0]` at the root to `c[1]`, under a point a little off
  // its axis whose faces take `c[2]` and `c[3]` by turns, as quartz's larger and smaller rhombs catch the light apart.
  const quartz = (g, x, y, z, ax, ay, az, r, len, c, rand, sides = 6, emissive = 0, zoned = sides === 6) => {
    const al = Math.hypot(ax, ay, az);
    ax /= al; ay /= al; az /= al;
    let ux = -az, uz = ax, ul = Math.hypot(ux, uz);
    if (ul < 1e-6) { ux = 1; uz = 0; ul = 1; }
    ux /= ul; uz /= ul;
    const vx = ay * uz, vy = az * ux - ax * uz, vz = -ay * ux;
    const twist = rand() * TAU, point = r * (1.1 + rand() * 0.4), sink = Math.min(0.25, len * 0.15), top = sink + Math.max(len - point, len * 0.4), offs = [], radii = [];
    for (let k = 0; k < sides; k++) { offs.push(twist + (k + (rand() - 0.5) * 0.25) / sides * TAU); radii.push(0.88 + rand() * 0.22); }
    const sx = x - ax * sink, sy = y - ay * sink, sz = z - az * sink;
    const ring = (t, s) => offs.map((a, k) => {
      const cu = Math.cos(a) * r * s * radii[k], cv = Math.sin(a) * r * s * radii[k];
      return [sx + ax * t + ux * cu + vx * cv, sy + ay * t + vy * cv, sz + az * t + uz * cu + vz * cv];
    });
    const rings = zoned ? [ring(0, 0.9), ring(top * 0.45, 0.97), ring(top, 1)] : [ring(0, 0.85), ring(top, 1)];
    const end = top + point, lu = (rand() - 0.5) * 0.24 * r, lv = (rand() - 0.5) * 0.24 * r;
    const tip = [sx + ax * end + ux * lu + vx * lv, sy + ay * end + vy * lv, sz + az * end + uz * lu + vz * lv];
    const hx = sx + ax * end * 0.5, hy = sy + ay * end * 0.5, hz = sz + az * end * 0.5;
    for (let s = 0; s + 1 < rings.length; s++) for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides;
      facet(g, [rings[s][k], rings[s][k1], rings[s + 1][k1], rings[s + 1][k]], hx, hy, hz, rings.length === 3 ? c[s] : c[1], emissive);
    }
    const last = rings[rings.length - 1];
    for (let k = 0; k < sides; k++) facet(g, [last[k], last[(k + 1) % sides], tip], hx, hy, hz, c[2 + k % 2], emissive);
  };
  const crystalDrop = f => 7.5 * f ** 1.3;
  const crystals = cached(() => {
    const P = plan(), n = CRYSTAL.clusters, spread = BASE_R - 0.9, golden = Math.PI * (3 - Math.sqrt(5)), list = [], sites = [];
    for (let k = 0; k < n; k++) {
      const rand = mulberry32(fnv1a(`crystal-cluster/${k}`)), at = spread * Math.sqrt(Math.max(0, k + (k ? rand() * 0.6 - 0.3 : 0)) / (n - 1)), a = k * golden + (rand() - 0.5) * 0.3;
      const x = Math.sin(a) * at, z = -Math.cos(a) * at, [nx, ny, nz] = rockNormal(x, z), f = 1 - Math.min(1, at / BASE_R) ** 1.6;
      const len = 1 + crystalDrop(f) * (0.85 + rand() * 0.25), r = 0.1 + 0.28 * f * (0.85 + rand() * 0.3);
      const dx = nx * 0.35 + (rand() - 0.5) * 0.18, dy = ny * 0.35 - 0.65, dz = nz * 0.35 + (rand() - 0.5) * 0.18;
      const hue = HUES[Math.floor(rand() * HUES.length)], totems = [], neighbours = [];
      const grow = (px, pz, ax, ay, az, w, l, lead = false) => list.push({ x: px, y: rockY(px, pz), z: pz, ax, ay, az, r: w, len: l, hue, seed: fnv1a(`crystal/${list.length}`), totems, neighbours, lead });
      grow(x, z, dx, dy, dz, r, len, true);
      sites.push(list[list.length - 1]);
      for (let m = 0, [few, most] = CRYSTAL.satellites, count = few + Math.floor(rand() * (most - few + 1)); m < count; m++) {
        const turn = rand() * TAU, off = r * (0.9 + rand() * 0.8), ox = Math.cos(turn), oz = Math.sin(turn), tilt = 0.25 + rand() * 0.45;
        grow(x + ox * off, z + oz * off, dx + ox * tilt, dy, dz + oz * tilt, r * (0.4 + rand() * 0.35), len * (0.3 + rand() * 0.45));
      }
    }
    P.totems.forEach((t, at) => {
      let best = sites[0], near = Infinity;
      for (const s of sites) { const d = (s.x - t.x) ** 2 + (s.z - t.z) ** 2; if (d < near) { near = d; best = s; } }
      best.totems.push(at);
      for (const site of sites) if ((site.x - t.x) ** 2 + (site.z - t.z) ** 2 < CRYSTAL.lightRange ** 2) site.neighbours.push(at);
    });
    // Grow these after the original clusters so their cuts and the carpet keep their seeds. Start
    // inside the lead, stagger the roots down its axis and leave the longest point standing proud.
    for (const c of sites) {
      if (c.len < 3) continue;
      const rand = mulberry32(c.seed), count = Math.ceil(c.len), phase = rand() * TAU;
      const step = c.len / Math.hypot(c.ax, c.ay, c.az);
      for (let i = 0; i < count; i++) {
        const a = phase + i * golden + rand() * 0.35, dx = Math.cos(a), dz = Math.sin(a);
        const u = 0.32 + 0.38 * (i + rand()) / count, t = u * step, tilt = 0.24 + 0.35 * rand();
        list.push({ x: c.x + c.ax * t + dx * c.r * 0.58, y: c.y + c.ay * t, z: c.z + c.az * t + dz * c.r * 0.58,
          ax: c.ax + dx * tilt, ay: c.ay, az: c.az + dz * tilt, r: c.r * (0.44 + rand() * 0.32),
          len: c.len * (0.76 + 0.22 * rand() - u), hue: c.hue, seed: fnv1a(`crystal-spray/${c.seed}/${i}`),
          totems: c.totems, neighbours: c.neighbours });
      }
    }
    // The carpet belongs to the same lighting map as the large clusters. Each crystal follows its nearest
    // totem directly and catches a weaker wash from other lit totems within the neighbouring patch.
    const rand = mulberry32(0xd5e5), count = CRYSTAL.carpet, carpetSpread = BASE_R * 0.985, step = Math.sqrt(Math.PI * carpetSpread * carpetSpread / count);
    for (let k = 0; k < count; k++) {
      const r0 = carpetSpread * Math.sqrt((k + 0.5) / count), a = k * golden;
      const x = Math.sin(a) * r0 + (rand() - 0.5) * step * 0.4, z = -Math.cos(a) * r0 + (rand() - 0.5) * step * 0.4;
      const [nx, ny, nz] = rockNormal(x, z), f = 1 - Math.min(1, r0 / BASE_R) ** 1.6, r = step * 0.62 * (0.85 + rand() * 0.3);
      // Keep the rim splayed, but aim the longer shafts down so they fill the cusp instead of spreading past it.
      const lean = 1 - 0.65 * f, ax = (nx * 0.6 + rand() - 0.5) * lean, az = (nz * 0.6 + rand() - 0.5) * lean;
      const len = r * (2 + rand() * 2) + crystalDrop(f) * 0.89;
      const c = { x, y: rockY(x, z), z, ax, ay: ny * 0.6 - 0.4, az,
        r, len, hue: HUES[Math.floor(rand() * HUES.length)], seed: fnv1a(`crystal-carpet/${k}`), short: true, totems: [], neighbours: [] };
      let nearest = 0, distance = Infinity;
      P.totems.forEach((t, at) => {
        const d = (t.x - x) ** 2 + (t.z - z) ** 2;
        if (d < distance) { nearest = at; distance = d; }
        if (d < CRYSTAL.lightRange ** 2) c.neighbours.push(at);
      });
      c.totems.push(nearest);
      list.push(c);
    }
    return list;
  });
  // Only Merge Rock gets these finishes. Five mineral colours pool across neighbouring clusters.
  // Each zone has a shadow, body colour, reflection, bright edge and flash. Share the swatches between
  // crystals, including the eight lit versions, so the same cut catches the light throughout a pulse.
  const REFLECTIONS = ["#61cfbf", "#7dc8f7", "#bea1f3", "#e5a7ea", "#ffb5bb"].map(hexToRgb);
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  // Clockwise from the upper right, with the strongest reflection on the upper left.
  const INLAY_LIGHT = ["#ba81ff", "#ff70cd", "#63bcff"].map((color, k) => {
    const light = hexToRgb(color);
    return [light, mix(HUES[k][1], light, 0.38), mix(HUES[k][2], light, 0.7), mix(light, [246, 244, 255], 0.62)];
  });
  const LIGHT = [CORE[1], CORE[0], CORE[2], CORE[1]], SHEEN = [0.18, 0.85, 0.88, 0.96];
  const finish = (hue, tint, band) => hue.map((base, zone) => {
    const wash = band / CRYSTAL.lightBands, body = mix(base, LIGHT[zone], wash * 0.65);
    const shine = mix(tint, LIGHT[zone], wash * 0.4);
    return [mix(body, hue[0], 0.76), mix(body, shine, SHEEN[zone] * 0.12),
      mix(body, shine, SHEEN[zone] * 0.51), mix(body, shine, SHEEN[zone]), mix(shine, [241, 246, 255], 0.83)];
  });
  const finishes = cached(() => {
    const table = new Map();
    for (const hue of HUES) table.set(hue, REFLECTIONS.map(tint => Array.from({ length: CRYSTAL.lightBands + 1 }, (_, band) => finish(hue, tint, band))));
    return table;
  });
  // Keep the carpet quieter. The longer crystals can carry a broad reflection, a thin one
  // or a pair of opposing ones, with an occasional near-white flash on one face of the tip.
  const FLUTES = [[2, 1, 0, 2, 0, 1], [3, 2, 0, 1, 0, 2], [3, 0, 1, 2, 1, 0], [3, 1, 0, 3, 1, 0]];
  const POINT = [1, 3, 0, 2, 2, 1];
  const islandQuartz = (g, c, band = 0) => {
    const patch = noise(c.x * 1.35, c.z * 1.35) + ((c.seed >>> 24) / 255 - 0.5) * 0.45, phase = c.seed % 6;
    const tint = math.clamp(Math.round(2 + patch * 1.95), 0, REFLECTIONS.length - 1);
    const colors = finishes().get(c.hue)[tint][band], cut = FLUTES[c.short ? 0 : 1 + (c.seed >>> 8) % 3];
    let face = g.faces.length;
    const strength = band / CRYSTAL.lightBands;
    quartz(g, c.x, c.y, c.z, c.ax, c.ay, c.az, c.r, c.len, c.hue, mulberry32(c.seed), 6, c.short ? strength : Math.sqrt(strength), !c.short);
    // Quartz writes the six faces of each prism zone first, then the six faces of its point.
    // Occasional clear windows through a prism, with a darker neighbouring
    // facet. The carpet keeps its quieter finish all the way down.
    const clear = !c.short && (c.seed >>> 12) % 4 === 0;
    for (let zone = c.short ? 1 : 0; zone <= 1; zone++) for (let k = 0; k < 6; k++) {
      const i = (k + phase) % 6;
      g.faces[face++].color = colors[c.short ? 0 : zone][clear && zone === 1 && i === 0 ? 4 : cut[i]];
    }
    const flash = (c.seed >>> 4) % (c.short ? 8 : 2) === 0;
    for (let k = 0; k < 6; k++) {
      const i = (k + phase) % 6;
      g.faces[face++].color = colors[2 + k % 2][flash && i === 1 ? 4 : POINT[i]];
    }
  };
  // A cool counterpart to the fire embers, with its own geometry for the instance batch.
  const crystalSpark = cached(() => noShadow(box({ color: "#a9caff", emissive: 1 })));
  // A crystal's luminous facets, with a baked tint and emission level for the runtime's source-totem groups.
  const gems = models.scopedMap();
  const gem = (k, band = CRYSTAL.lightBands - 1) => {
    const key = k * CRYSTAL.lightBands + band;
    let g = gems.get(key);
    if (!g) {
      const c = crystals()[k];
      g = { verts: [], faces: [], lines: [] };
      islandQuartz(g, c, band + 1);
      gems.set(key, g);
    }
    return g;
  };
  // Index the actual prism faces once, before packing. A long prism has two six-sided
  // zones and six tip facets. Close the buried end for rays looking up through the root.
  const indexPrism = (cells, g, first, c) => {
    const planes = new Float32Array(19 * 4), v = g.verts;
    const scale = -1 / Math.hypot(c.ax, c.ay, c.az);
    planes[0] = c.ax * scale; planes[1] = c.ay * scale; planes[2] = c.az * scale;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, root = -Infinity;
    for (let i = 3 * g.faces[first].i[0]; i < v.length; i += 3) {
      x0 = Math.min(x0, v[i]); x1 = Math.max(x1, v[i]);
      z0 = Math.min(z0, v[i + 2]); z1 = Math.max(z1, v[i + 2]);
      root = Math.max(root, planes[0] * v[i] + planes[1] * v[i + 1] + planes[2] * v[i + 2]);
    }
    planes[3] = root;
    for (let f = first, i = 4; f < g.faces.length; f++, i += 4) {
      const face = g.faces[f].i, a = 3 * face[0], b = 3 * face[1], d = 3 * face[2];
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
      const vx = v[d] - v[a], vy = v[d + 1] - v[a + 1], vz = v[d + 2] - v[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, len = Math.hypot(x, y, z);
      planes[i] = x / len; planes[i + 1] = y / len; planes[i + 2] = z / len;
      planes[i + 3] = (x * v[a] + y * v[a + 1] + z * v[a + 2]) / len;
    }
    const cut = { planes, count: 4 * (1 + g.faces.length - first), hue: HUES.indexOf(c.hue) };
    const pad = CRYSTAL.lensReach;
    for (let z = Math.floor(z0 - pad); z <= z1 + pad; z++) for (let x = Math.floor(x0 - pad); x <= x1 + pad; x++) {
      const key = CRYSTAL.cell(x, z);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(cut);
    }
  };
  // One unbroken cut from the soil down through the roots. Nine sides and nine point facets
  // leave the nineteenth lens plane for the buried end, with no internal seams in flight.
  const crystalSteps = function* (slice) {
    const cells = new Map();
    const base = { verts: [], faces: [], lines: [], quartzSkin: true }, carpet = { verts: [], faces: [], lines: [] }, glass = { verts: [], faces: [], lines: [] };
    const sides = 9, radius = BASE_R / Math.cos(Math.PI / sides), top = -ISLE.soil, hue = HUES[0];
    const rim = [], shoulder = [], tip = [0, top - CRYSTAL.depth * 1.3, 0];
    for (let i = 0; i < sides; i++) {
      const a = i * TAU / sides;
      rim.push(ringAt(radius, a, top));
      shoulder.push(ringAt(radius * 0.6, a, top - CRYSTAL.depth * 0.85));
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      facet(base, [rim[i], rim[j], shoulder[j], shoulder[i]], 0, top, 0, hue[i % 2]);
      facet(base, [shoulder[i], shoulder[j], tip], 0, top, 0, hue[1 + i % 2]);
    }
    indexPrism(cells, base, 0, { ax: 0, ay: -1, az: 0, hue });
    for (const c of crystals()) {
      const g = c.short ? carpet : glass, first = g.faces.length;
      islandQuartz(g, c);
      indexPrism(cells, g, first, c);
      if (due(slice, 31)) yield* pause(slice);
    }
    glass.glass = CRYSTAL.glass;
    glass.quartzSkin = carpet.quartzSkin = true;
    // A moving glint on the long prisms, softer on the smaller crystals behind them.
    glass.chrome = 0.21;
    carpet.tintedMetal = 0.12;
    return { crystals: noShadow(glass), carpet: noShadow(carpet), base: noShadow(base), cells };
  };

  // One grain field at several scales, from broad patches to individual pores.
  // All layers are opaque after compositing so a fleck never punches a hole.
  const weather = (ctx, rand, strength) => {
    const tile = document.createElement("canvas"), n = 192;
    tile.width = n * 3;
    tile.height = n;
    const p = tile.getContext("2d"), pixels = p.createImageData(tile.width, n);
    for (let k = 0; k < pixels.data.length; k += 4) {
      const v = Math.floor(rand() * 256);
      pixels.data[k] = pixels.data[k + 1] = pixels.data[k + 2] = v;
      pixels.data[k + 3] = 255;
    }
    p.putImageData(pixels, 0, 0);
    ctx.save();
    for (const scale of [16, 4, 1]) {
      ctx.globalAlpha = strength * (scale === 1 ? 1 : 0.55);
      ctx.drawImage(tile, 0, 0, tile.width / scale, n / scale, 0, 0, ctx.canvas.width, ctx.canvas.height);
    }
    ctx.restore();
  };
  // Project stone grain, fissures and the shadow at each foot over the island's
  // three meshes together. The pavement holds their single texture, painted when the island is first drawn.
  const stonePicture = (totems) => {
    const canvas = document.createElement("canvas"), size = 640, rand = mulberry32(0x51a7e);
    canvas.width = size * 3;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, size);
    weather(ctx, rand, 0.105);
    ctx.strokeStyle = "#342838";
    for (let k = 0; k < 540; k++) {
      let x = rand() * canvas.width, y = x < size * 2 ? size * (0.48 + rand() * 0.085) : rand() * size;
      const dx = (rand() - 0.5) * 2;
      ctx.globalAlpha = 0.13 + rand() * 0.38;
      ctx.lineWidth = 0.5 + rand() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let j = 0; j < 6; j++) {
        x += dx + rand() * 3 - 1.5;
        y += 0.4 + rand();
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Match the atlas shader's one-texel inset and its inverted vertical axis.
    const px = size * 126 / (128 * 32);
    ctx.globalAlpha = 1;
    for (const t of totems) {
      const x = size * 2.5 + t.x * px, y = size * 0.5 - t.z * px, radius = 1.14 * t.L.w * px;
      const shade = ctx.createRadialGradient(x, y, 0, x, y, radius);
      shade.addColorStop(0, "#251e1c");
      shade.addColorStop(0.42, "rgba(50,36,29,0.53)");
      shade.addColorStop(1, "rgba(50,36,29,0)");
      ctx.fillStyle = shade;
      ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
    }
    return canvas;
  };

  const packed = (g) => { if (BL.compactGeometry?.enabled) BL.compactGeometry.pack(g, { immutable: true, renderOnly: true }); return g; };
  const rockSteps = cachedSteps(function* (slice) {
    const T = BL.terrain, P = plan(), u = ISLE.unit, n = Math.ceil(2 * (ISLE.R + 0.5) / u), soil = Math.round(ISLE.soil / u);
    const top = T.makeGrid(n, soil, n), half = n * u / 2;
    for (let ix = 0; ix < n; ix++) {
      if (due(slice, 7)) yield* pause(slice);
      for (let iz = 0; iz < n; iz++) {
        const x = -half + (ix + 0.5) * u, z = -half + (iz + 0.5) * u, r = Math.hypot(x, z);
        // On under the lip far enough that no gap shows between the lattice's steps and the lip's inner wall.
        if (r > PLAN.edge + 0.45) continue;
        const colour = topAt(x, z, ix, iz, P.spokes);
        for (let iy = 0; iy < soil; iy++) top.set(ix, iy, iz, iy === soil - 1 ? colour : iy ? C.dirt : C.stoneDark);
      }
    }
    const soilGeo = yield* T.gridGeometrySteps(top, { unit: u, palette: PALETTE, origin: { x: -half, y: -ISLE.soil, z: -half } }, slice);
    yield* pause(slice);
    const pavement = packed(yield* paveSteps(slice, P));
    yield* pause(slice);
    const mass = yield* crystalSteps(slice);
    // The walking shell: the top as a flat disc at y 0 and the lip's ring a step over it, closed under the soil and
    // the lip's skirt. The crystals are never in anyone's way.
    const shell = turn([[0, 0], [PLAN.edge, 0], [PLAN.edge, LIP.rise], [ISLE.R, LIP.rise], [ISLE.R, -LIP.drop], foot, [0, foot[1]]].reverse(), 48, "#000000");
    soilGeo.collisionGeometry = shell;
    const inlays = [], lip = packed(lipGeometry(inlays));
    // Each diamond sits halfway along a pair of stones. Project each pole out to that arc.
    for (const t of P.totems) inlays[Math.floor(t.theta / TAU * inlays.length) % inlays.length].totems.push(t.at);
    if (typeof document !== "undefined") {
      let picture = null;
      const surface = (owner) => ({ get canvas() { return picture ||= stonePicture(P.totems); }, owner, version: 1,
        atlas: true, rect: [0, 0, 1, 1], atlasMin: [-16, -16, -16], atlasMax: [16, 16, 16] });
      pavement.imageSurface = surface(null);
      soilGeo.imageSurface = lip.imageSurface = surface(pavement);
    }
    // Keep the small soil grid for the camera's cross section. The lip
    // surrounds the stepped edge of the grid and has its own slate bed.
    const slabMaterialAt = (x, y, z) => {
      const cell = top.get(Math.floor((x + half) / u), Math.floor((y + ISLE.soil) / u), Math.floor((z + half) / u));
      return cell ? PALETTE[cell] : SLATE;
    };
    return { soil: soilGeo, slabAt, slabMaterialAt, lip, inlays, pavement, crystals: mass.crystals, carpet: mass.carpet, crystalBase: packed(mass.base), crystalCells: mass.cells };
  });

  // ---- the bridge ----------------------------------------------------------------------------------------------
  const STONES = ["#8b837b", "#7a716a", "#958d84", "#857c74"];
  const bridge = cached(() => {
    const parts = [], glass = [], frame = [], lamps = [];
    // The arch clears the turning wall's diamonds by a few millimetres. The deck reaches just under the paving stones.
    // Two more rows reach full-width ground under the Oogatron at the scalloped rim.
    const end = ISLE.R + 0.06, from = -(ISLE.R + BRIDGE.span) - 2.2, to = -end, W = BRIDGE.width, rand = mulberry32(0x6b1d);
    const edgeAt = (x, radius = end) => -Math.sqrt(radius * radius - x * x);
    // Keep the back of the last course straight. Short chords along the front follow the lip even across a
    // single flag. Split the top and bottom into strips so no triangle spans the hollow of the curve.
    const curvedStone = (x0, x1, y0, y1, back, radius, color) => {
      const mid = (x0 + x1) / 2, h = (y0 + y1) / 2;
      const g = models.geometry(), rgb = hexToRgb(color), n = Math.ceil((x1 - x0) / 0.3);
      const side = x => {
        const front = edgeAt(x, radius);
        return [[x, y0, back], [x, y1, back], [x, y1, front], [x, y0, front]];
      };
      const face = pts => facet(g, pts, mid, h, (back - radius) / 2, rgb);
      let a = side(x0);
      face(a);
      for (let i = 1; i <= n; i++) {
        const b = side(x0 + (x1 - x0) * i / n);
        for (let j = 0; j < 4; j++) face([a[j], a[(j + 1) % 4], b[(j + 1) % 4], b[j]]);
        a = b;
      }
      face(a);
      parts.push(g);
    };
    const course = (x0, x1, y0, y1, z, color, flag = false) => {
      const gap = flag ? 0.015 : 0;
      if (z + 0.8 >= to) curvedStone(x0 + gap, x1 - gap, y0, y1, z + gap, flag ? ISLE.R - 0.07 : end, color);
      else parts.push(box({ w: x1 - x0 - 2 * gap, h: y1 - y0, d: 0.8 - 2 * gap, color, offset: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: z + 0.4 } }));
    };
    // The deck's flags, a row every 0.8 m, three across and staggered, flush at y 0 over the slab. The rows of the
    // threshold lie on the terrace, whose top is at y 0 too: they stand a little proud of it, so no two faces share
    // a plane there.
    const sill = from + BRIDGE.sill;
    for (let z = from, row = 0; z < to; z += 0.8, row++) {
      const cuts = row % 2 ? [-W / 2, -W / 6, W / 6, W / 2] : [-W / 2, -0.4, 0.9, W / 2], lift = z + 0.4 < sill ? BRIDGE.proud : 0;
      for (let k = 0; k < 3; k++) {
        course(cuts[k], cuts[k + 1], -0.06, lift, z, STONES[Math.floor(rand() * STONES.length)], true);
      }
    }
    // The slab and its stepped arch: deep where it meets each island, thin across the middle.
    const length = to - from;
    for (let z = from, k = 0; z < to; z += 0.8, k++) {
      const depth = Math.min(0.8, to - z), t = (z + depth / 2 - from) / length, drop = BRIDGE.slab + 2.2 * Math.pow(2 * t - 1, 4);
      course(-W / 2, W / 2, -0.06 - drop, -0.06, z, k % 2 ? "#6b625a" : "#746b62");
      course(-W / 2 + 0.3, W / 2 - 0.3, -0.24 - drop, -0.06 - drop, z, "#5d5650");
    }
    // A stepped stone ledge under the turning skirt. The crystals stay within 15.34 m at these
    // heights, leaving over 7 cm even at the middle of the wider stone's chords.
    const seat = -LIP.drop - 0.27;
    curvedStone(-W / 2 - 0.22, W / 2 + 0.22, seat - 0.28, seat, to - 0.66, ISLE.R - 0.34, "#958d84");
    curvedStone(-W / 2 - 0.1, W / 2 + 0.1, seat - 0.5, seat - 0.28, to - 0.54, ISLE.R - 0.18, "#6b625a");
    // Parapets with copings, from the terrace's edge to the lip's, and pillars of one height along them, a lantern on
    // each: the first pillars stand on the terrace and the last end where their inner corners come `clear` of the
    // turning lip. Both are solid: closed boxes to walk against, land on and walk off. A wall's box runs from its
    // coping's outer edge in to the pillars' inner faces, end pillar to end pillar, so a walker slides along one
    // straight face and never catches on a pillar.
    const x = W / 2 - BRIDGE.wall / 2, h = BRIDGE.pillarH, walls = [];
    const cap = BRIDGE.pillar + 0.12, inner = x - cap / 2, outer = x + BRIDGE.wall / 2 + 0.05;
    const p0 = from + BRIDGE.head, p1 = -Math.sqrt((ISLE.R + BRIDGE.clear) ** 2 - inner * inner) - cap / 2;
    const solid = (w, tall, d, at, z) => box({ w, h: tall, d, color: "#000000", offset: { x: at, y: tall / 2, z } });
    for (const side of [-1, 1]) {
      parts.push(box({ w: BRIDGE.wall, h: BRIDGE.parapet, d: p1 - p0, color: "#7a716a", offset: { x: side * x, y: BRIDGE.parapet / 2, z: (p0 + p1) / 2 } }));
      parts.push(box({ w: BRIDGE.wall + 0.1, h: 0.1, d: p1 - p0 + 0.1, color: "#958d84", offset: { x: side * x, y: BRIDGE.parapet + 0.05, z: (p0 + p1) / 2 } }));
      walls.push(solid(outer - inner, BRIDGE.parapet + 0.1, p1 - p0 + cap, side * (inner + outer) / 2, (p0 + p1) / 2));
      const pillars = Math.round((p1 - p0) / BRIDGE.pillarStep);
      for (let k = 0; k <= pillars; k++) {
        const z = p0 + (p1 - p0) * k / pillars;
        parts.push(bevelBox({ w: BRIDGE.pillar, h, d: BRIDGE.pillar, color: "#857c74", offset: { x: side * x, y: h / 2, z } }));
        parts.push(box({ w: cap, h: 0.12, d: cap, color: "#958d84", offset: { x: side * x, y: h + 0.06, z } }));
        walls.push(solid(cap, h + 0.12, cap, side * x, z));
        models.lanternParts(1.1, side * x, h + 0.12, z, frame, glass);
        lamps.push({ x: side * x, y: h + 0.5, z });
      }
    }
    // One uninterrupted walking slab across the full deck, between the walls and past their ends; it reaches beneath
    // the curved lip even at the outermost flagstones. The threshold's flags are stood on where they lie.
    const deckTo = edgeAt(W / 2) + 0.12;
    const stone = merge(...parts, ...frame);
    stone.collisionGeometry = merge(box({ w: W, h: BRIDGE.slab, d: deckTo - from, color: "#000000", offset: { y: -BRIDGE.slab / 2, z: (from + deckTo) / 2 } }),
      box({ w: W, h: BRIDGE.proud, d: BRIDGE.sill, color: "#000000", offset: { y: BRIDGE.proud / 2, z: from + BRIDGE.sill / 2 } }), ...walls);
    return { stone, glass: noShadow(merge(...glass)), lamps, from, to, width: W, walk: W / 2, walls: { from: p0 - cap / 2, to: p1 + cap / 2, inner, top: BRIDGE.parapet + 0.1 } };
  });

  // ---- the section plaques ----
  // Each section's carved sign laid flat on the lip at its wedge's middle, its relief pressed to `PLAQUE_DEPTH` of its
  // thickness and set a little into the flags, its letters upright to someone on the lip looking in. A few centimetres
  // proud, it is never in anyone's way.
  const PLAQUE_SCALE = 0.5, PLAQUE_DEPTH = 0.4, PLAQUE_SINK = 0.02;
  // Split long board faces before bending: moving only their corners would leave a straight chord
  // under curved lettering. The relief and badge follow the same arc as the board, at the lip's radius.
  const curvedPlaque = (flat, radius) => {
    const result = { verts: [], faces: [], lines: [] }, step = 0.18;
    const clip = (points, edge, side) => {
      const out = [];
      for (let k = 0; k < points.length; k++) {
        const a = points[k], b = points[(k + 1) % points.length], inside = side * (a[0] - edge) >= 0;
        if (inside) out.push(a);
        if (inside !== (side * (b[0] - edge) >= 0)) {
          const t = (edge - a[0]) / (b[0] - a[0]);
          out.push([edge, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
        }
      }
      return out;
    };
    const vertex = (x, y, z) => {
      const at = result.verts.length / 3, angle = x / radius;
      result.verts.push(Math.sin(angle) * (radius + z), y, Math.cos(angle) * (radius + z) - radius);
      return at;
    };
    for (const face of flat.faces) {
      const points = face.i.map(i => flat.verts.slice(i * 3, i * 3 + 3));
      const low = Math.min(...points.map(p => p[0])), high = Math.max(...points.map(p => p[0]));
      const count = Math.max(1, Math.ceil((high - low) / step));
      for (let k = 0; k < count; k++) {
        const part = clip(clip(points, low + (high - low) * k / count, 1), low + (high - low) * (k + 1) / count, -1);
        if (part.length >= 3) result.faces.push({ ...face, i: part.map(p => vertex(...p)) });
      }
    }
    for (const line of flat.lines) {
      const a = flat.verts.slice(line.i[0] * 3, line.i[0] * 3 + 3), b = flat.verts.slice(line.i[1] * 3, line.i[1] * 3 + 3);
      const count = Math.max(1, Math.ceil(Math.abs(b[0] - a[0]) / step));
      let previous = vertex(...a);
      for (let k = 1; k <= count; k++) {
        const t = k / count, next = vertex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
        result.lines.push({ ...line, i: [previous, next] }); previous = next;
      }
    }
    return result;
  };
  const signs = cached(() => {
    const parts = [], picks = [];
    for (const s of plan().signs) {
      const board = BL.hubModels.caveSign(s.name, s.badge, false, false, 0.24), w = board.signWidth * PLAQUE_SCALE;
      const loose = merge(board);
      for (let k = 0; k < loose.verts.length; k++) loose.verts[k] *= PLAQUE_SCALE;
      const flat = turnedX(loose, -Math.PI / 2), v = flat.verts;
      let low = Infinity;
      for (let k = 1; k < v.length; k += 3) low = Math.min(low, v[k]);
      for (let k = 1; k < v.length; k += 3) v[k] = (v[k] - low) * PLAQUE_DEPTH + LIP.rise - PLAQUE_SINK;
      parts.push(moved(turnedY(curvedPlaque(flat, Math.hypot(s.x, s.z)), s.ry), s.x, 0, s.z));
      picks.push({ id: s.id, name: s.name, x: s.x, y: LIP.rise, z: s.z, radius: Math.max(0.6, w / 2) });
    }
    return { geometry: merge(...parts), picks };
  });

  // ---- the totems ----------------------------------------------------------------------------------------------
  // Name plaques spell the GitHub repository name, independent of the short rune word. Only names over 32
  // characters use the catalog's readable project name. Use the whole lettering span before wrapping, allowing
  // the cut to narrow by a quarter. The plank itself must stay clear of neighbouring carvings.
  const SPAN = 1.25, CELL = 0.024, PEG = 0.18, PLANK = "#bf884f", PANEL = "#302219", INK = hexToRgb("#fff1ce");
  const UNDERSCORE = ["000", "000", "000", "000", "111"];
  const boardGlyph = ch => ch === "M" ? BL.hubModels.CARVED_M : ch === "_" ? UNDERSCORE : BL.hubModels.SIGN_GLYPHS[ch];
  const boardCells = text => [...text].reduce((sum, ch) => sum + (ch === " " ? 3 : boardGlyph(ch)[0].length) + 1, -1);
  const boardLines = (repo) => {
    const name = repo.repo.slice(repo.repo.indexOf("/") + 1), label = name.length > 32 ? repo.name : name, text = label.toUpperCase();
    if (boardCells(text) * CELL * 0.75 <= SPAN) return [text];
    let split = 1, best = Infinity;
    for (let i = 1; i < text.length; i++) {
      const left = boardCells(text.slice(0, i).trim()), right = boardCells(text.slice(i).trim());
      if (left < 0 || right < 0) continue;
      // Prefer whole words, including the original capital breaks in names like BTCPayServerPlugins.
      const boundary = /[-_. ]/.test(label[i - 1]) || /[a-z][A-Z]/.test(label.slice(i - 1, i + 1));
      const score = Math.max(left, right) * (boundary ? 1 : 1.5);
      if (score < best) { best = score; split = i; }
    }
    return [text.slice(0, split).trim(), text.slice(split).trim()];
  };
  const boards = models.scopedMap();
  const nameBoard = (repo) => {
    let geo = boards.get(repo.repo);
    if (geo) return geo;
    const rows = boardLines(repo), widths = rows.map(boardCells), cells = Math.max(...widths), cell = Math.min(CELL, SPAN / cells);
    const height = 5 + (rows.length - 1) * 7, rise = Math.min(CELL, cell * 1.25);
    const w = cells * cell + 0.08, h = height * rise + 0.07, y = PEG + h / 2 + 0.02;
    geo = merge(bevelBox({ w: w + 0.04, h: h + 0.03, d: 0.05, color: PLANK, offset: { y } }), box({ w, h, d: 0.056, color: PANEL, offset: { y } }),
      ...[-1, 1].map((side) => bevelBox({ w: 0.05, h: PEG + 0.12, d: 0.05, color: "#5c4425", offset: { x: side * (w / 2 - 0.03), y: (PEG + 0.12) / 2 - 0.06, z: -0.01 } })));
    // Faceted brass pins in the clear margin at either end of the dark wood.
    for (const side of [-1, 1]) {
      const x = side * (w / 2 - 0.016), tip = [x, y, 0.039];
      const left = [x - 0.011, y, 0.028], right = [x + 0.011, y, 0.028];
      for (const dy of [-0.02, 0.02]) {
        const end = [x, y + dy, 0.028];
        facet(geo, [left, tip, end], x, y, 0, dy > 0 ? IVORY : AMBER);
        facet(geo, [right, tip, end], x, y, 0, AMBER);
      }
    }
    rows.forEach((text, line) => {
      let x = -widths[line] * cell / 2;
      for (const ch of text) {
        if (ch === " ") { x += 4 * cell; continue; }
        const g = boardGlyph(ch);
        g.forEach((row, r) => {
          for (let c = 0; c < row.length;) {
            if (row[c] !== "1") { c++; continue; }
            let n = 1;
            while (row[c + n] === "1") n++;
            const x0 = x + c * cell, top = y + height * rise / 2 - (line * 7 + r) * rise, z = 0.03, at = geo.verts.length / 3;
            geo.verts.push(x0, top - rise, z, x0 + n * cell, top - rise, z, x0 + n * cell, top, z, x0, top, z);
            geo.faces.push({ i: [at, at + 1, at + 2, at + 3], color: INK, emissive: 0.15 });
            c += n;
          }
        });
        x += (g[0].length + 1) * cell;
      }
    });
    boards.set(repo.repo, geo);
    return geo;
  };
  // The near carvings share one opaque atlas. Two long-grain cuts for the sides,
  // growth rings across the ends. Project in island space so the grain turns with the rock.
  const timber = cached(() => {
    const size = 896, canvas = document.createElement("canvas"), rand = mulberry32(0xce4a);
    canvas.width = 3 * size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(0, 0, canvas.width, size);
    ctx.strokeStyle = "#512806";
    for (let tile = 0; tile < 3; tile++) {
      ctx.save();
      ctx.translate(tile * size, 0);
      ctx.beginPath();
      ctx.rect(0, 0, size, size);
      ctx.clip();
      if (tile < 2) {
        // Bow the fibres around knots. Fine short checks follow the same grain.
        const knots = Array.from({ length: 16 }, () => [rand() * size, rand() * size, 3 + 6 * rand()]);
        for (let k = 0; k < 1680; k++) {
          const x = rand() * size, y = rand() * size, long = k < 620;
          const nearby = knots.filter(([cx, , r]) => Math.abs(x - cx) < 4 * r);
          const end = long ? size : y + 7 + rand() * 56;
          ctx.globalAlpha = long ? 0.05 + rand() * 0.19 : 0.13 + rand() * 0.33;
          ctx.lineWidth = long ? 0.55 + 1.65 * rand() ** 4 : 0.4 + 0.85 * rand();
          ctx.beginPath();
          for (let v = long ? 0 : y; v <= end; v += 8) {
            let u = x + 2.5 * Math.sin(v * 0.026 + x * 0.055) + 0.55 * rand();
            for (const [cx, cy, r] of nearby) {
              const dx = x - cx, dy = v - cy;
              u += Math.sign(dx) * r * Math.max(0, 1 - dx * dx / (16 * r * r) - dy * dy / (36 * r * r)) ** 3;
            }
            ctx.lineTo(u, v);
          }
          ctx.stroke();
        }
        for (const [x, y, r] of knots) for (let j = 1; j <= 3; j++) {
          ctx.globalAlpha = 0.56 / j;
          ctx.lineWidth = 2.6 / j;
          ctx.beginPath();
          ctx.ellipse(x, y, r * j * 0.26, r * j * 0.48, 0.08, 0, TAU);
          ctx.stroke();
        }
        // Tapered splits in the timber with light on one torn edge.
        for (let k = 0; k < 125; k++) {
          const x = rand() * size, y = rand() * size, len = 9 + 78 * rand() ** 2;
          const split = new Path2D();
          split.moveTo(x, y);
          split.lineTo(x - 1, y + len * 0.41);
          split.lineTo(x + 1.1, y + len * 0.53);
          split.lineTo(x + rand() * 3, y + len);
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = 1.15;
          ctx.stroke(split);
          ctx.save();
          ctx.translate(1.4, 0);
          ctx.strokeStyle = "#fff6cc";
          ctx.stroke(split);
          ctx.restore();
        }
        // Fade the grain out over the foot stones.
        const wash = ctx.createLinearGradient(0, size * 0.92, 0, size * 0.97);
        wash.addColorStop(0, "rgba(255,255,255,0)");
        wash.addColorStop(1, "#fff");
        ctx.fillStyle = wash;
        ctx.globalAlpha = 1;
        ctx.fillRect(0, 0, size, size);
      } else {
        for (let r = 3; r < size; r += 2 + rand() * 4) {
          ctx.globalAlpha = 0.08 + rand() * 0.18;
          ctx.lineWidth = 1 + 1.5 * rand();
          ctx.beginPath();
          ctx.ellipse(0.43 * size + 4 * Math.sin(r / 31), 0.46 * size, r, r * 0.89, 0.1, 0, TAU);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
    weather(ctx, rand, 0.062);
    return canvas;
  });
  // The signs stay in the scene as the chunks change detail, so their GPU record
  // can hold the one texture for every chunk, including a camera-clipped copy.
  const woodSurface = ({ x, z, radius }) => {
    const r = Math.max(1.8, radius + 0.65);
    return { canvas: timber(), owner: signs().geometry, version: 1, atlas: true, rect: [0, 0, 1, 1],
      atlasMin: [x - r, -0.1, z - r], atlasMax: [x + r, 7.1, z + r] };
  };

  // A chunk's carvings at one detail, a totem a step, placed in the island's frame and merged into one packed mesh. The
  // distant build comes first and carries each totem's runes and all its eye sockets.
  const chunks = new Map();
  const chunkSteps = (k, tier) => {
    const key = `${k}|${tier}`;
    if (!chunks.has(key)) chunks.set(key, cachedSteps(function* (slice) {
      const TM = BL.totemModels, P = plan(), list = P.chunks[k], parts = [], glyphs = [], eyes = [], features = [];
      for (const at of list) {
        const t = P.totems[at], L = t.L, c = Math.cos(t.ry), s = Math.sin(t.ry);
        const place = (g) => moved(turnedY(g, t.ry), t.x, 0, t.z);
        const opts = { detail: TIERS[tier], ornament: fnv1a(t.repo), board: tier === "near" && nameBoard(t), leanStones: true };
        const geo = TM.carve(L, t.word, t.seed, opts);
        features.push(packed(place(geo.featureHighlights)));
        parts.push(place(geo));
        if (tier === "distant") {
          // Every face has eye fires; every detail puts them in the same sockets.
          const sockets = L.eyes;
          eyes.push(sockets.map(([x, y, z, size]) => [t.x + x * c + z * s, y, t.z - x * s + z * c, size]));
          const runes = place(TM.glyphsOf(L, t.word, true));
          glyphs.push(BL.compactGeometry?.enabled ? BL.compactGeometry.pack(runes, { immutable: true, renderOnly: true }) : runes);
        }
        yield* pause(slice);
      }
      let face = 0, line = 0;
      const ranges = parts.map(g => {
        const range = [face, face + g.faces.length, line, line + g.lines.length];
        face = range[1]; line = range[3];
        return range;
      });
      const mesh = merge(...parts);
      mesh.smooth = true;
      // Packing is the longest single step: it gets an idle slice of its own.
      yield;
      if (BL.compactGeometry?.enabled) BL.compactGeometry.pack(mesh, { immutable: true, renderOnly: true });
      if (tier === "near" && typeof document !== "undefined") mesh.imageSurface = woodSurface(P.bounds[k]);
      return tier === "distant" ? { mesh, glyphs, eyes, features, ranges } : { mesh, features, ranges };
    }));
    return chunks.get(key);
  };

  // A camera-overlapped carving is omitted from its chunk without hiding its neighbours. Vertices stay shared;
  // only the visible faces and lines are copied on an overlap/detail change, never on an ordinary frame.
  const without = (mesh, ranges, mask) => {
    const result = { verts: mesh.verts, faces: [], lines: [], smooth: true };
    if (mesh.imageSurface) result.imageSurface = mesh.imageSurface;
    for (let slot = 0; slot < ranges.length; slot++) {
      if (mask & (1 << slot)) continue;
      const [from, to, lineFrom, lineTo] = ranges[slot];
      for (let f = from; f < to; f++) result.faces.push(BL.compactGeometry ? BL.compactGeometry.copyFace(mesh, f) : mesh.faces[f]);
      for (let l = lineFrom; l < lineTo; l++) result.lines.push(mesh.lines[l]);
    }
    return result;
  };

  BL.repoIslandModels = { ISLE, LIP, BRIDGE, PLAN, TIERS, CHUNK, STYLES, GROUND, CRYSTAL, HUES, CORE, quartz, crystals, crystalSpark, gem, plan, designFor, pathAt, spot, rockSteps, bridge, signs, boardLines, nameBoard, chunkSteps, without };
})();
