// The minimap: a round radar in a corner, turned with the view, over the current scene's own terrain, and its full-screen
// map. The radar is a visitor's choice (Shift+I, or its switch in the map's panel or in Controls), on by default on a wide
// screen and off on a phone (`SMALL`), kept in localStorage `ooga-minimap` with
// its zoom in `ooga-minimap-zoom`. It reads only what Map already reads: the scene's `navigationMap()` (its bounds,
// landmarks and `surfaceAt`/`isPath` samplers), local rooms and exits from `navigationFloor` when `navigationLevel`
// or its place labels change, the driven actor's place and Guide me's waypoint (`BL.destinationMap`),
// and the room's other players (`net.remotes`), each drawn with their Ooga's face.
// The terrain is surveyed once a map, a few rows a frame inside `BAKE_MS`, with a scan line sweeping down the
// map as it fills in.
//
// Everywhere else (a hall, a room, a cave, a land with no outline, and under the island's ground in HQ, its basement or
// the Mempool chamber) it draws a floor plan of the scene itself: every face of the scene's graph that looks up and lies
// under the visitor's head (`CUT`), laid from above in its own colour, shaded by its height
// and with a dark line where a wall stands or the floor steps. The survey walks the graph a slice a frame and is taken
// again when the visitor has walked `RESURVEY_MOVE` from where it was taken or climbed or dropped `RESURVEY_RISE`; the
// last plan stays up meanwhile. A wider view adds a survey of the whole land behind this close detail. The games
// (`GAMES`, and the arcade's machines) show none.
// A floor chosen on the full map borrows the overview for a survey at that floor's height and bounds.
// The close picture and the visitor's coordinates stay with the radar.
//
// I, Map, or a tap on the radar (or its ⤢) opens the full-screen map whether the radar shows or not: a modal dialog over
// the world, which goes on running, with a panel beside it (below it on a narrow screen) that lists the scene's places
// by Play, Explore and Learn (`BL.destinationMap.places()`, and ₿IFRÖST's lands), the players here, the chosen one's
// card and the radar's switch. Drag or the arrow keys pan, the wheel, a pinch, a double tap or + and − zoom,
// Recenter follows the visitor again and the compass turns north up or the view's heading up.
// A tap on yourself opens your Players row and centres the map at the current scale. Both tabs remember their expanded row
// and scroll position until the map closes. Tap another player, a landmark or the ground to turn to a
// player or track them (the radar then draws a line to them), Guide me to a landmark or view it where available, or
// drop a marker of one's own that the radar points to. Drawing allocates nothing but the card's words when they change.
(() => {
  "use strict";
  const BL = window.BL, TAU = Math.PI * 2;
  const KEY = "ooga-minimap", ZOOM_KEY = "ooga-minimap-zoom";
  // Valhodl keeps its own choice (`KEEP_KEY`), off until a visitor turns it on there: its land has its own Map.
  const KEEP_KEY = "ooga-minimap-valhodl", KEEP_SCENES = new Set(["keep", "keephalls"]);
  // Metres from the middle to the rim. Both maps stop at the same radius, even in very large worlds.
  const MAX_RANGE = 110, RANGES = [16, 28, 45, 70, MAX_RANGE], ZOOM_DEFAULT = 2, FULL_MIN = 8, FULL_START = 55;
  // The terrain picture (TERRAIN pixels a side) and the two surveys (BAKE, sharing the same scratch space).
  const TERRAIN = 1024, TERRAIN_K = TERRAIN / 512, BAKE = 512, BAKE_MS = 2, BAKE_FULL_MS = 8, SWEEP_S = 3.6, RECHECK_MS = 1000, HIDE_CHECK_MS = 250, UNDER = 2.5;
  // The floor survey: metres from its middle to its edge, the head height it cuts at, and when to take it again.
  const SURVEY_HALF = 60, SURVEY_SPAN = SURVEY_HALF * 2, CUT = 1.6, RESURVEY_MOVE = 22, RESURVEY_RISE = 1.4;
  // Outdoors the same survey is laid over the terrain, seen from above: it takes what stands up to OPEN_CUT over the
  // visitor (cave fronts, trees, bridges, props), fades out over its last FADE pixels into the terrain beyond, and leaves
  // out clouds (`matrixCloud`) but not the scenery the outline guides skip (`sightHidden`: palms, bushes, dressing).
  const OPEN_CUT = 14, FADE = 48, SAND = 3 * TERRAIN_K;
  const FACE_PX = 64, PLAYERS_MAX = 64, FACES_MAX = PLAYERS_MAX + 1, TAP_PX = 26, DRAG_PX = 6, CARD_MS = 250;
  const INK = {
    deep: "#06222c", shallow: "#0f4b58", floorDeep: "#0c1112", floorShallow: "#1d2a2b", wall: [14, 18, 17], path: [214, 190, 132],
    rim: "#d9c28c", tick: "rgba(243, 239, 228, 0.55)", north: "#ff9f2e", letter: "#f3efe4",
    me: "#fff3c4", meGlow: "#ffb347", player: "#5df58a",
    poi: "rgba(14, 26, 28, 0.82)", poiInk: "#f3e3b5", way: "#ff8a1f", wayGlow: "rgba(255, 138, 31, 0.7)",
    pin: "#c99bff", pinGlow: "rgba(201, 155, 255, 0.7)", track: "#5df58a", trackGlow: "rgba(93, 245, 138, 0.6)",
    ring: "rgba(160, 240, 236, 0.16)", grid: "rgba(160, 240, 236, 0.08)", scan: "rgba(160, 240, 236, 0.85)",
    vacant: "#7c858a", muted: "#a2aaae", occupied: "#88ceff", occupiedFill: "#204867", occupiedLabel: "#d5efff",
    select: "#ffd84a", label: "#fff6dc", labelShade: "rgba(0, 0, 0, 0.85)"
  };
  // The games, which draw their own play and keep no minimap (the arcade's machines are marked `arcade-game` on the body).
  const GAMES = new Set(["race", "drop", "orbit", "mine", "raid", "block"]);
  const COMPASS = [["N", 0, -1], ["E", 1, 0], ["S", 0, 1], ["W", -1, 0]];
  // A place's group, on its ring on the map and its row in the list.
  const GROUP_INK = { Play: "#f2c14e", Explore: "#8fd3a6", Learn: "#9cc8ff", Views: "#c9b5ed", Exit: "#8fd3a6",
    Ramps: "#f2c14e", Landmarks: "#8fd3a6", "Bunk rooms": "#9cc8ff", Paintings: "#9cc8ff" };
  const placeInk = p => p.bunk === "vacant" ? INK.vacant : p.bunk === "occupied" ? INK.occupied : GROUP_INK[p.group];
  const DASH = [5, 5], NO_DASH = [];
  // Until a visitor chooses, the corner minimap is on where there is room for it and off on a phone, held either way.
  const SMALL = () => !!window.matchMedia?.("(max-width: 800px), (max-height: 500px)").matches;

  const create = ({ current, ready }) => {
    const $ = id => document.getElementById(id);
    const reducedMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const still = () => !!reducedMotion && reducedMotion.matches;
    const root = $("minimap"), title = $("minimap-title"), scaleLabel = $("minimap-scale");
    const ghostMap = $("ghost-minimap");
    const zoomIn = $("minimap-zoom-in"), zoomOut = $("minimap-zoom-out"), expand = $("minimap-expand"), toggle = $("minimap-toggle");
    const fullBar = document.querySelector(".minimap-full-bar"), full = $("minimap-full"), fullTitle = $("minimap-full-title"), fullScale = $("minimap-full-scale");
    const fullClose = $("minimap-full-close"), fullCenter = $("minimap-full-center"), fullOrient = $("minimap-full-orient");
    const fullIn = $("minimap-full-in"), fullOut = $("minimap-full-out"), card = $("minimap-card");
    const cardTitle = $("minimap-card-title"), cardText = $("minimap-card-text"), cardA = $("minimap-card-a"), cardB = $("minimap-card-b"), cardTravel = $("minimap-card-travel");
    const cardKicker = $("minimap-card-kicker"), cardSource = $("minimap-card-source");
    const tabPlaces = $("minimap-tab-places"), tabPlayers = $("minimap-tab-players"), placesList = $("minimap-places"), playersList = $("minimap-players");
    const showPlaces = $("minimap-show-places"), showPeople = $("minimap-show-players");
    const layersBar = $("minimap-layers"), radarSwitch = $("minimap-switch");
    const groupInk = new Map();
    const icons = new Map();
    for (const [name, d] of Object.entries(BL.destinationAtlas?.ICONS || {})) icons.set(name, new Path2D(d));
    const iconName = (name, group) => group === "Exit" ? "exit" : icons.has(name) ? name : group === "Play" ? "arcade" : group === "Learn" ? "lab" : "";
    const pinIcon = new Path2D("M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7z");

    let on = !SMALL(), zoomIndex = ZOOM_DEFAULT, range = RANGES[ZOOM_DEFAULT], inKeep = false;
    // The choice for where the visitor is: Valhodl's, or everywhere else's.
    const readOn = () => { try { const kept = localStorage.getItem(inKeep ? KEEP_KEY : KEY); return kept === null ? !inKeep && !SMALL() : kept === "1"; } catch { return !inKeep && !SMALL(); } };
    try {
      const kept = localStorage.getItem(KEY);
      on = kept === null ? !SMALL() : kept === "1";
      const saved = localStorage.getItem(ZOOM_KEY), z = saved === null ? NaN : Number(saved);
      if (Number.isInteger(z) && z >= 0 && z < RANGES.length) zoomIndex = z;
    } catch { /* The choice holds for this page without storage. */ }
    range = RANGES[zoomIndex];

    // ---------- views ----------
    // A view is a canvas and how the world lies on it: its middle `cx, cz` at the canvas's `mx, my`, turned by `cos, sin`
    // (the heading looking up the canvas) and `scale` device pixels a metre. `k` is a device pixel's size for strokes.
    const makeView = (canvas, round) => ({ canvas, g: canvas.getContext("2d"), round, top: 0, w: 0, h: 0, dpr: 1, k: 1, mx: 0, my: 0, cx: 0, cz: 0, cos: 1, sin: 0, scale: 1, fill: null, floorFill: null, cone: null, sweep: null });
    const radar = makeView($("minimap-canvas"), true), wide = makeView($("minimap-full-canvas"), false);
    const resizeView = v => {
      const cw = v.canvas.clientWidth, ch = v.canvas.clientHeight;
      if (!cw || !ch) return false;
      const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(cw * dpr), h = Math.round(ch * dpr);
      if (w === v.w && h === v.h) return true;
      const g = v.g;
      v.dpr = dpr; v.w = v.canvas.width = w; v.h = v.canvas.height = h; v.mx = w / 2; v.my = h / 2;
      v.k = v.round ? w / 200 : dpr;
      // The full map's toolbar lies over its top, as tall as its buttons wrap to.
      v.top = v.round ? 0 : (fullBar?.offsetHeight || 0) * dpr;
      const reach = Math.hypot(v.mx, v.my);
      v.fill = g.createRadialGradient(v.mx, v.my, 0, v.mx, v.my, reach);
      v.fill.addColorStop(0, INK.shallow); v.fill.addColorStop(1, INK.deep);
      v.floorFill = g.createRadialGradient(v.mx, v.my, 0, v.mx, v.my, reach);
      v.floorFill.addColorStop(0, INK.floorShallow); v.floorFill.addColorStop(1, INK.floorDeep);
      v.cone = g.createRadialGradient(0, 0, 0, 0, 0, v.round ? v.mx : 140 * dpr);
      v.cone.addColorStop(0, "rgba(255, 243, 196, 0.34)"); v.cone.addColorStop(1, "rgba(255, 243, 196, 0)");
      // The radar's sweep turns clockwise, so its trail lies at the angles just before it.
      v.sweep = v.round && g.createConicGradient ? g.createConicGradient(0, v.mx, v.my) : null;
      if (v.sweep) {
        v.sweep.addColorStop(0, "rgba(160, 240, 236, 0)");
        v.sweep.addColorStop(0.75, "rgba(160, 240, 236, 0)");
        v.sweep.addColorStop(0.95, "rgba(160, 240, 236, 0.16)");
        v.sweep.addColorStop(1, "rgba(160, 240, 236, 0.42)");
      }
      return true;
    };
    const observer = new ResizeObserver(() => { resizeView(radar); resizeView(wide); });
    observer.observe(radar.canvas); observer.observe(wide.canvas);

    const out = { x: 0, y: 0, in: false }, hit = { x: 0, z: 0 };
    // A world point onto a view. On the radar `out.in` is false past the rim `rim`, and the point is held at the rim
    // (for an arrow); on the full map it is false off the canvas by more than `rim`.
    const project = (v, x, z, rim) => {
      const dx = x - v.cx, dz = z - v.cz;
      let sx = (-v.cos * dx + v.sin * dz) * v.scale, sy = (-v.sin * dx - v.cos * dz) * v.scale;
      if (v.round) {
        const r = Math.hypot(sx, sy);
        out.in = r <= rim;
        if (!out.in) { sx *= rim / r; sy *= rim / r; }
      } else out.in = Math.abs(sx) <= v.mx + rim && Math.abs(sy) <= v.my + rim;
      out.x = v.mx + sx; out.y = v.my + sy;
      return out;
    };
    // A canvas point (device pixels) back onto the world.
    const unproject = (v, px, py) => {
      const dx = px - v.mx, dy = py - v.my, s = v.scale;
      hit.x = v.cx + (-v.cos * dx - v.sin * dy) / s;
      hit.z = v.cz + (v.sin * dx - v.cos * dy) / s;
      return hit;
    };

    // ---------- the survey ----------
    // Heights a pixel, shaded into one picture three rows behind, so every neighbour a pixel looks at is known.
    const STRIP = 32;
    let bake = null, bg = null, image = null, px = null, heights = null, paths = null;
    // The paths alone, laid over the detail outdoors so the way stays readable under trees and props.
    let trail = null, tg = null, trailImage = null, tp = null;
    let map = null, mapScene = null, mapKey = "", sampled = 0, shaded = 0, painted = 0;
    let minX = 0, minZ = 0, span = 1, recheckAt = 0, hideAt = 0, blocked = false;
    let terrainRadius = 0, floorRadius = 0;
    // Only the outermost occupied pixel on each side of a row can set the radius of the round map.
    const rowRadius = (left, right, y, n, width) => right < left ? 0 :
      Math.hypot(Math.max(n / 2 - left, right + 1 - n / 2), Math.abs(y + 0.5 - n / 2) + 0.5) * width / n;
    const finite = i => i >= 0 && i < heights.length && Number.isFinite(heights[i]);
    const hsl = (h, s, l, o) => {
      const c = (1 - Math.abs(2 * l - 1)) * s, hp = h / 60, x = c * (1 - Math.abs(hp % 2 - 1)), m = l - c / 2;
      let r = 0, gr = 0, b = 0;
      if (hp < 1) { r = c; gr = x; } else if (hp < 2) { r = x; gr = c; } else if (hp < 3) { gr = c; b = x; }
      else if (hp < 4) { gr = x; b = c; } else if (hp < 5) { r = x; b = c; } else { r = c; b = x; }
      px[o] = (r + m) * 255; px[o + 1] = (gr + m) * 255; px[o + 2] = (b + m) * 255; px[o + 3] = 255;
    };
    const shadeRow = y => {
      let left = TERRAIN, right = -1;
      for (let x = 0; x < TERRAIN; x++) {
        const i = y * TERRAIN + x, o = (i - painted * TERRAIN) * 4, h = heights[i];
        if (!Number.isFinite(h)) {
          // Water: clear, its edge where it meets land lit as foam.
          tp[o + 3] = 0;
          if (x > 0 && finite(i - 1) || x < TERRAIN - 1 && finite(i + 1) || finite(i - TERRAIN) || finite(i + TERRAIN)) { px[o] = 160; px[o + 1] = 240; px[o + 2] = 236; px[o + 3] = 230; }
          else px[o + 3] = 0;
          continue;
        }
        if (x < left) left = x;
        right = x;
        const hl = x > 0 && finite(i - 1) ? heights[i - 1] : h, hu = finite(i - TERRAIN) ? heights[i - TERRAIN] : h;
        // Light from the north west, a pixel's slope against it.
        const slope = Math.max(-1, Math.min(1, ((hl - h) + (hu - h)) * 0.9 * TERRAIN_K));
        if (paths[i]) {
          const k = 1 + slope * 0.25;
          px[o] = tp[o] = INK.path[0] * k; px[o + 1] = tp[o + 1] = INK.path[1] * k; px[o + 2] = tp[o + 2] = INK.path[2] * k; px[o + 3] = 255; tp[o + 3] = 170;
          continue;
        }
        tp[o + 3] = 0;
        // Sand only along the shore: a pixel with water three pixels off.
        const rock = h > 11, sand = x > SAND - 1 && !finite(i - SAND) || x < TERRAIN - SAND && !finite(i + SAND) || !finite(i - SAND * TERRAIN) || !finite(i + SAND * TERRAIN);
        const hue = rock ? 38 : sand ? 46 : 112 - Math.min(40, h * 3);
        const sat = rock ? 0.12 : sand ? 0.42 : 0.38;
        const light = Math.max(0.14, Math.min(0.7, (rock ? 0.44 : sand ? 0.6 : 0.3 + h * 0.012) + slope * 0.16));
        hsl(hue, sat, light, o);
      }
      terrainRadius = Math.max(terrainRadius, rowRadius(left, right, y, TERRAIN, span));
    };
    const flush = () => {
      bg.putImageData(image, 0, painted, 0, 0, TERRAIN, shaded - painted); tg.putImageData(trailImage, 0, painted, 0, 0, TERRAIN, shaded - painted);
      painted = shaded;
    };
    const bakeStep = () => {
      if (!map || painted >= TERRAIN) return;
      const start = performance.now(), step = span / TERRAIN, budget = fullOpen ? BAKE_FULL_MS : BAKE_MS;
      while (sampled < TERRAIN && performance.now() - start < budget) {
        const wz = minZ + (sampled + 0.5) * step, row = sampled * TERRAIN;
        for (let x = 0; x < TERRAIN; x++) {
          const wx = minX + (x + 0.5) * step, h = map.surfaceAt(wx, wz);
          heights[row + x] = h;
          paths[row + x] = Number.isFinite(h) && map.isPath?.(wx, wz) ? 1 : 0;
        }
        sampled++;
        while (shaded < sampled - 3) { shadeRow(shaded++); if (shaded - painted === STRIP) flush(); }
      }
      if (sampled === TERRAIN) while (shaded < TERRAIN) { shadeRow(shaded++); if (shaded - painted === STRIP) flush(); }
      if (shaded > painted) flush();
    };

    // ---------- the floor survey ----------
    const CG = BL.compactGeometry;
    let plan = null, pg = null, overview = null, planImage = null, pp = null, floorY = null, floorRGB = null;
    const overviewBounds = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
    let sWide = false, sSpan = SURVEY_SPAN, overviewReady = false, overviewX = 0, overviewZ = 0, overviewSpan = 0;
    // Both surveys' pictures and scratch space, about 20 MB: made as a map first draws and let go with the place once
    // neither map is wanted, so a phone, whose radar starts off, holds none of it.
    const sheet = size => { const c = document.createElement("canvas"); c.width = c.height = size; return c; };
    const makeSheets = () => {
      if (bake) return;
      bake = sheet(TERRAIN); trail = sheet(TERRAIN); plan = sheet(BAKE); overview = sheet(BAKE);
      bg = bake.getContext("2d"); tg = trail.getContext("2d"); pg = plan.getContext("2d");
      image = bg.createImageData(TERRAIN, STRIP); px = image.data; trailImage = tg.createImageData(TERRAIN, STRIP); tp = trailImage.data;
      heights = new Float32Array(TERRAIN * TERRAIN).fill(NaN); paths = new Uint8Array(TERRAIN * TERRAIN);
      planImage = pg.createImageData(BAKE, BAKE); pp = planImage.data;
      floorY = new Float32Array(BAKE * BAKE).fill(-Infinity); floorRGB = new Uint8Array(BAKE * BAKE * 3);
    };
    const dropSheets = () => {
      if (!bake) return;
      // Safari keeps a canvas's pixels until it is collected, unless it has none.
      for (const c of [bake, trail, plan, overview]) c.width = c.height = 0;
      bake = trail = plan = overview = bg = tg = pg = image = trailImage = planImage = px = tp = pp = heights = paths = floorY = floorRGB = null;
    };
    const corners = new Float64Array(3 * 64), stack = [];
    let survey = null, surveyScene = null, sX = 0, sY = 0, sZ = 0, sMinX = 0, sMinZ = 0, sCut = 0, sLevel = 0, sOpen = false, planOpen = false;
    let planRows = BAKE, planPending = false, planReady = false, planMinX = 0, planMinZ = 0;
    const has = i => i >= 0 && i < floorY.length && floorY[i] !== -Infinity;
    // A glass or painted floor is still a floor (the Timechain rooms'); only what is never a surface to stand on is left out.
    const skipped = g => g.characterPart || g.reflector || g.lightBeam || g.portalSurface || g.matrixGlyph || g.projective || g.mirrorSource;
    // One triangle, in the survey's pixels, kept where it is the highest surface yet; one too small to cover a pixel's
    // middle marks the pixel it lies in.
    const raster = (ax, az, ay, bx, bz, by, cx, cz, cy, r, gr, b) => {
      const inv = BAKE / sSpan;
      ax = (ax - sMinX) * inv; az = (az - sMinZ) * inv; bx = (bx - sMinX) * inv; bz = (bz - sMinZ) * inv; cx = (cx - sMinX) * inv; cz = (cz - sMinZ) * inv;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(BAKE - 1, Math.floor(Math.max(ax, bx, cx)));
      const z0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), z1 = Math.min(BAKE - 1, Math.floor(Math.max(az, bz, cz)));
      if (x0 > x1 || z0 > z1) return;
      const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (x0 === x1 && z0 === z1 || Math.abs(area) < 1e-6) {
        const y = (ay + by + cy) / 3, i = z0 * BAKE + x0;
        if (y > floorY[i]) { floorY[i] = y; floorRGB[i * 3] = r; floorRGB[i * 3 + 1] = gr; floorRGB[i * 3 + 2] = b; }
        return;
      }
      for (let z = z0; z <= z1; z++) {
        const pz = z + 0.5;
        for (let x = x0; x <= x1; x++) {
          const pxx = x + 0.5;
          const w0 = ((bx - pxx) * (cz - pz) - (bz - pz) * (cx - pxx)) / area;
          const w1 = ((cx - pxx) * (az - pz) - (cz - pz) * (ax - pxx)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
          const y = w0 * ay + w1 * by + w2 * cy, i = z * BAKE + x;
          if (y > floorY[i]) { floorY[i] = y; floorRGB[i * 3] = r; floorRGB[i * 3 + 1] = gr; floorRGB[i * 3 + 2] = b; }
        }
      }
    };
    function* surveySteps(root, measure = false, bottom = -Infinity) {
      stack.length = 0; stack.push(root);
      let work = 0;
      while (stack.length) {
        const node = stack.pop();
        if ((++work & 63) === 0) yield;
        if (!node || !node.visible || node.sightHidden && (!sOpen || map.floor) || node.matrixCloud || node.omitFloorPlan) continue;
        for (let i = 0; i < node.children.length; i++) stack.push(node.children[i]);
        const g = node.geometry;
        if (!g || node.instanceData || !g.verts || !g.faces || skipped(g)) continue;
        const m = node.world, b = BL.scene.boundsOf(g), c = b.center;
        const scale = Math.sqrt(Math.max(m[0] * m[0] + m[1] * m[1] + m[2] * m[2], m[4] * m[4] + m[5] * m[5] + m[6] * m[6], m[8] * m[8] + m[9] * m[9] + m[10] * m[10]));
        const reach = b.radius * scale + 0.5;
        const wx = m[0] * c[0] + m[4] * c[1] + m[8] * c[2] + m[12], wy = m[1] * c[0] + m[5] * c[1] + m[9] * c[2] + m[13], wz = m[2] * c[0] + m[6] * c[1] + m[10] * c[2] + m[14];
        if (wy - reach > sCut || wy + reach < bottom) continue;
        if ((!sWide || preview && !sOpen) && (Math.abs(wx - sX) > sSpan / 2 + reach || Math.abs(wz - sZ) > sSpan / 2 + reach)) continue;
        // The bounding sphere of a wide ceiling or gallery can reach well
        // below its floor. The lowest transformed box corner is a tighter
        // bound on every vertex, including under rotation or reflection.
        if (m[1] * (m[1] < 0 ? b.max[0] : b.min[0]) + m[5] * (m[5] < 0 ? b.max[1] : b.min[1]) +
            m[9] * (m[9] < 0 ? b.max[2] : b.min[2]) + m[13] > sCut + 0.4) continue;
        // A mirrored node turns its faces' winding round.
        const det = m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
        const data = CG?.storageOf(g), count = data ? data.count : g.faces.length, cursor = data ? CG.createCursor(g) : null, v = g.verts;
        for (let f = 0; f < count; f++) {
          if ((++work & 255) === 0) yield;
          // Packed indices suffice for the facing and height tests. Only
          // unpack the material for a face that actually enters the picture.
          const ids = data ? data.indices : g.faces[f]?.i;
          const start = data ? data.offsets[f] : 0, n = data ? data.offsets[f + 1] - start : ids ? ids.length : 0;
          if (n < 3 || n > 64) continue;
          // The first three corners say which way the face looks: only one looking up is transformed whole.
          for (let k = 0; k < 3; k++) {
            const o = ids[start + k] * 3, x = v[o], y = v[o + 1], z = v[o + 2];
            corners[k * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
            corners[k * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
            corners[k * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
          }
          const ux = corners[3] - corners[0], uy = corners[4] - corners[1], uz = corners[5] - corners[2];
          const qx = corners[6] - corners[0], qy = corners[7] - corners[1], qz = corners[8] - corners[2];
          const nx = uy * qz - uz * qy, ny = uz * qx - ux * qz, nz = ux * qy - uy * qx, len = Math.sqrt(nx * nx + ny * ny + nz * nz);
          if (!len || (det < 0 ? -ny : ny) / len < 0.3) continue;
          let top = Math.max(corners[1], corners[4], corners[7]), sum = corners[1] + corners[4] + corners[7];
          for (let k = 3; k < n; k++) {
            const o = ids[start + k] * 3, x = v[o], y = v[o + 1], z = v[o + 2];
            const Y = m[1] * x + m[5] * y + m[9] * z + m[13];
            corners[k * 3] = m[0] * x + m[4] * y + m[8] * z + m[12]; corners[k * 3 + 1] = Y; corners[k * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
            if (Y > top) top = Y;
            sum += Y;
          }
          if (top < bottom || sum / n > sCut || top > sCut + 0.4) continue;
          if (measure) {
            const box = overviewBounds;
            for (let k = 0; k < n * 3; k += 3) {
              box.minX = Math.min(box.minX, corners[k]); box.maxX = Math.max(box.maxX, corners[k]);
              box.minZ = Math.min(box.minZ, corners[k + 2]); box.maxZ = Math.max(box.maxZ, corners[k + 2]);
            }
            continue;
          }
          // A face's colour (a painted picture's own face is plain white: a neutral floor stands for it; glass a pale tint).
          const face = data ? CG.readFace(g, f, cursor) : g.faces[f];
          const col = face.color, plain = !col || g.imageSurface && col[0] > 240 && col[1] > 240 && col[2] > 240;
          let r = plain ? 92 : col[0], gr = plain ? 98 : col[1], bl = plain ? 104 : col[2];
          if (g.glass) { r = 120 + r * 0.3; gr = 150 + gr * 0.3; bl = 170 + bl * 0.3; }
          for (let k = 1; k < n - 1; k++) {
            raster(corners[0], corners[2], corners[1], corners[k * 3], corners[k * 3 + 2], corners[k * 3 + 1], corners[k * 3 + 3], corners[k * 3 + 5], corners[k * 3 + 4], r, gr, bl);
          }
        }
      }
    }
    // Lands with a navigation map already know their extent. Else measure just the faces the plan can show,
    // so a sky or a ceiling can't set the scale. Both walks yield to the same frame budget.
    function* surveyLand(scene) {
      if (preview && !sOpen) {
        sSpan = 2 * preview.radius * 1.04;
        sMinX = sMinZ = -sSpan / 2;
        yield* surveySteps(preview.root, false, preview.bottom);
        return;
      }
      // Valhodl hides distant islands from the camera. Use the same ground as its own map, even at sea.
      if (scene.id === "keep") {
        const land = BL.keepLayout, bounds = land.BOUNDS, b = overviewBounds;
        b.minX = bounds.x0; b.maxX = bounds.x; b.minZ = bounds.z0; b.maxZ = bounds.z1;
        sSpan = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
        sMinX = (b.minX + b.maxX - sSpan) / 2; sMinZ = (b.minZ + b.maxZ - sSpan) / 2;
        const step = sSpan / BAKE;
        for (let z = 0; z < BAKE; z++) {
          const wz = sMinZ + (z + 0.5) * step;
          if (wz < b.minZ || wz > b.maxZ) continue;
          for (let x = 0; x < BAKE; x++) {
            const h = land.heightAt(sMinX + (x + 0.5) * step, wz), i = z * BAKE + x;
            if (h <= land.SEA) continue;
            floorY[i] = h;
            floorRGB[i * 3] = 105; floorRGB[i * 3 + 1] = 125; floorRGB[i * 3 + 2] = 93;
          }
          yield;
        }
        return;
      }
      if (sOpen) {
        sMinX = minX; sMinZ = minZ; sSpan = span;
      } else {
        const b = overviewBounds;
        // The other underground rooms share the scene graph, even hundreds of metres from this floor.
        const halls = scene.id === "keephalls" && BL.keepHallsLayout;
        const room = halls && halls.placeAt(sX, sZ, sY);
        if (room?.cave) {
          const cave = halls.caveNear(sX, sZ), grid = cave.grid;
          b.minX = cave.x + grid.x0; b.maxX = cave.x + grid.x1;
          b.minZ = cave.z + grid.z0; b.maxZ = cave.z + grid.z1;
        } else if (room?.n) {
          b.minX = room.x - halls.RO; b.maxX = room.x + halls.RO;
          b.minZ = room.z - halls.RO; b.maxZ = room.z + halls.RO;
        } else if (halls) {
          const bounds = room || halls.K;
          b.minX = bounds.x0; b.maxX = bounds.x1; b.minZ = bounds.z0; b.maxZ = bounds.z1;
        } else {
          b.minX = b.maxX = sX; b.minZ = b.maxZ = sZ;
          yield* surveySteps(scene.root, true);
          if (scene.id === "hub" && under) {
            const pool = map.points.find(p => p.name === "mempool");
            const cave = lastZone === "rainforest-under", x = cave ? pool.x : 0, z = cave ? pool.z : 0;
            const r = cave ? BL.poolLayout.R : map.islandRadius;
            b.minX = Math.max(x - r, b.minX); b.maxX = Math.min(x + r, b.maxX);
            b.minZ = Math.max(z - r, b.minZ); b.maxZ = Math.min(z + r, b.maxZ);
          }
        }
        sSpan = Math.max(1, b.maxX - b.minX, b.maxZ - b.minZ) * 1.04;
        sMinX = (b.minX + b.maxX - sSpan) / 2; sMinZ = (b.minZ + b.maxZ - sSpan) / 2;
      }
      yield* surveySteps(scene.root);
    }
    const startSurvey = (scene, p, open, whole = false) => {
      // A plan of the other kind (outdoors over the terrain, or a floor under it) is no use while the new one is taken.
      if (!whole || preview) {
        if (!preview && open !== planOpen) planReady = false;
        if (open !== sOpen || scene.id !== "keep" && Math.abs(p.y - sY) > RESURVEY_RISE ||
          scene.id === "keephalls" && overviewReady && (p.x < overviewBounds.minX || p.x > overviewBounds.maxX || p.z < overviewBounds.minZ || p.z > overviewBounds.maxZ)) overviewReady = false;
        surveyScene = scene; sOpen = open; sX = preview ? 0 : p.x; sY = p.y; sZ = preview ? 0 : p.z;
        sCut = p.y + (open && !map.floor ? OPEN_CUT : CUT); sLevel = p.y - 0.6;
      }
      sWide = whole; sSpan = SURVEY_SPAN; sMinX = sX - SURVEY_HALF; sMinZ = sZ - SURVEY_HALF;
      if (floorY) { floorY.fill(-Infinity); floorRGB.fill(0); }
      survey = whole ? surveyLand(scene) : surveySteps(scene.root); planRows = BAKE; planPending = false;
    };
    // A row of the plan: each floor in its colour, lighter as it stands higher, darker where it steps or meets a wall,
    // and an empty pixel beside one drawn as the wall's dark line.
    const planRow = y => {
      let left = BAKE, right = -1;
      const sea = surveyScene.id === "keep" && !sWide ? BL.keepLayout.SEA + 0.1 : -Infinity;
      for (let x = 0; x < BAKE; x++) {
        const i = y * BAKE + x, o = i * 4, h = floorY[i];
        if (h <= sea && sea !== -Infinity) { pp[o + 3] = 0; continue; }
        if (h === -Infinity) {
          if (!sOpen && (x > 0 && has(i - 1) || x < BAKE - 1 && has(i + 1) || has(i - BAKE) || has(i + BAKE))) { pp[o] = INK.wall[0]; pp[o + 1] = INK.wall[1]; pp[o + 2] = INK.wall[2]; pp[o + 3] = 255; }
          else pp[o + 3] = 0;
          continue;
        }
        if (x < left) left = x;
        right = x;
        // Indoors a floor is lighter as it stands higher; outdoors the ground keeps its own colour, shaded by its slope.
        let light = sOpen ? 1 : Math.max(0.55, Math.min(1.35, 0.85 + (h - sLevel) * 0.09));
        const hl = x > 0 && has(i - 1) ? floorY[i - 1] : h, hu = has(i - BAKE) ? floorY[i - BAKE] : h;
        const hr = x < BAKE - 1 && has(i + 1) ? floorY[i + 1] : -Infinity, hd = has(i + BAKE) ? floorY[i + BAKE] : -Infinity;
        if (Math.abs(hl - h) > 0.3 || Math.abs(hu - h) > 0.3 || Math.abs(hr - h) > 0.3 || Math.abs(hd - h) > 0.3) light *= 0.6;
        else light *= 1 + Math.max(-0.2, Math.min(0.2, ((hl - h) + (hu - h)) * 0.6));
        pp[o] = Math.min(255, floorRGB[i * 3] * light); pp[o + 1] = Math.min(255, floorRGB[i * 3 + 1] * light); pp[o + 2] = Math.min(255, floorRGB[i * 3 + 2] * light); pp[o + 3] = 255;
        // Outdoors the plan's edge fades into the terrain picture under it.
        if (sOpen && !sWide) { const edge = Math.min(x, y, BAKE - 1 - x, BAKE - 1 - y); if (edge < FADE) pp[o + 3] = 255 * edge / FADE; }
      }
      if (sWide && !sOpen) floorRadius = Math.max(y ? floorRadius : 0, rowRadius(left, right, y, BAKE, sSpan));
    };
    const surveyStep = budget => {
      const start = performance.now();
      while (survey && performance.now() - start < budget) if (survey.next().done) { survey = null; planRows = 0; planPending = true; }
      while (planRows < BAKE && performance.now() - start < budget) planRow(planRows++);
      // The plan goes up whole, with its place, once every row is shaded: the last one stays up until then.
      if (planPending && planRows === BAKE) {
        if (sWide) {
          const g = overview.getContext("2d");
          g.putImageData(planImage, 0, 0);
          // The sea and seabed meshes extend past the shore. Keep the terrain's outline.
          if (sOpen) {
            g.globalCompositeOperation = "destination-in";
            g.drawImage(bake, 0, 0, BAKE, BAKE);
            g.globalCompositeOperation = "source-over";
          }
          overviewX = sMinX; overviewZ = sMinZ; overviewSpan = sSpan; overviewReady = true;
        } else {
          pg.putImageData(planImage, 0, 0);
          if (sOpen && map.floor) {
            pg.globalCompositeOperation = "destination-in";
            pg.drawImage(bake, (minX - sMinX) * BAKE / sSpan, (minZ - sMinZ) * BAKE / sSpan, span * BAKE / sSpan, span * BAKE / sSpan);
            pg.globalCompositeOperation = "source-over";
          }
          planMinX = sMinX; planMinZ = sMinZ; planReady = true; planOpen = sOpen;
        }
        planPending = false;
      }
    };

    // ---------- state ----------
    const at = new BL.math.TransformVector({ x: 0, y: 0, z: 0 }), way = { x: 0, y: 0, z: 0 }, pin = { on: false, x: 0, z: 0 };
    const panel = placesList.parentElement, tabs = tabPlaces.parentElement;
    const selection = () => ({ kind: "", id: "", x: 0, z: 0, scroll: 0 });
    const lists = { places: selection(), players: selection() };
    let selected = lists.places, expanded = null;
    let tracked = "", yaw = 0, shown = false, fullOpen = false, owner = null;
    // "terrain" over a scene's map, "floor" over the survey of its graph, "" where neither can be drawn.
    let mode = "", under = false, floorTitle = "", lastZone = "", lastScene = null;
    let fcx = 0, fcz = 0, frange = FULL_START, follow = true, fit = false, northUp = true, cardAt = 0;
    const viewMode = () => preview ? (preview.surface ? "terrain" : "floor") : mode;
    const landBounds = () => viewMode() === "terrain" ? map.bounds : preview || overviewReady ? overviewBounds : null;
    // The panel: its tab, the floor its list and the map show, and the places and lands read as the map opened.
    let tab = "places", layer = "all", places = [], lands = [];
    const empty = [];
    let floorPlaces = null, localPlaces = null, level = null, floorRevision = 0, preview = null;
    let bedroom = null;
    const landmarks = () => preview?.points || (mode === "terrain" ? map.points : localPlaces || (map ? empty : fullOpen ? places : floorPlaces || empty));
    const homeLayer = () => localPlaces?.[0]?.layer || (under ? lastZone : "surface");
    const showSelf = () => !preview || layer === homeLayer();
    const placeInfo = new Map(), landInfo = new Map();
    // The Keep's rooms stack at the same coordinates. Only mark the room on the visitor's floor.
    const onLayer = p => {
      if (p.name === "overview") return false;
      if (p.storey !== undefined) {
        const rooms = landmarks(), eye = at.y + 2;
        for (let i = 0; i < rooms.length; i++) if (Math.abs(rooms[i].storey - eye) < Math.abs(p.storey - eye)) return false;
      }
      // Show a chosen landing on All floors without filtering the list under the pointer.
      if (!fullOpen || layer === "all") return !p.layer || !!localPlaces || selected.kind === "poi" && p.name === selected.id;
      return (p.layer || "surface") === layer;
    };

    const adopt = (scene, data) => {
      clearSurvey();
      map = data; mapScene = scene; terrainRadius = sampled = shaded = painted = 0;
      const b = data.bounds;
      span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) * 1.04;
      minX = (b.minX + b.maxX) / 2 - span / 2; minZ = (b.minZ + b.maxZ) / 2 - span / 2;
      if (bake) {
        heights.fill(NaN); paths.fill(0); px.fill(0);
        bg.clearRect(0, 0, TERRAIN, TERRAIN); tg.clearRect(0, 0, TERRAIN, TERRAIN); tp.fill(0);
      }
      groupInk.clear();
      for (const p of data.points) { const ink = GROUP_INK[BL.destinationMap.groupOf?.(p.name)]; if (ink) groupInk.set(p.name, ink); }
    };
    // Ask again once a second and on place changes. Indoors a null map gives way to the floor plan.
    const refresh = now => {
      const scene = current();
      if (now < recheckAt && scene === mapScene) return;
      recheckAt = now + RECHECK_MS;
      const data = scene?.navigationMap?.() || null;
      if (!data || !data.surfaceAt) {
        if (!floorPlaces && BL.destinationMap.canOpen()) floorPlaces = BL.destinationMap.places();
        map = null; mapScene = scene; mapKey = ""; return;
      }
      const key = `${scene.id}|${data.title}|${data.bounds.minX}|${data.bounds.maxX}|${data.bounds.minZ}|${data.bounds.maxZ}`;
      if (key !== mapKey || !map) { mapKey = key; adopt(scene, data); }
      else map = data;
    };

    // ---------- faces ----------
    // Each player's Ooga's face, drawn once per appearance, one a frame at most (a model is built for it), the
    // oldest let go past FACES_MAX. A gorilla has none and is drawn as a dot.
    const faces = new Map(), facesWanted = [];
    const stopFaces = BL.characterLive.subscribe(handle => {
      const key = handle.toLowerCase();
      for (const name of faces.keys()) if (name.toLowerCase() === key) faces.delete(name);
    });
    const faceOf = name => {
      if (!name || BL.net?.bodyKind?.(name) === "gorilla") return null;
      const face = faces.get(name);
      if (face !== undefined) return face;
      if (facesWanted.length < 16 && !facesWanted.includes(name)) facesWanted.push(name);
      return null;
    };
    const drawOneFace = () => {
      const name = facesWanted.shift();
      if (!name || faces.has(name)) return;
      if (faces.size >= FACES_MAX) faces.delete(faces.keys().next().value);
      let canvas = null;
      try {
        canvas = document.createElement("canvas");
        BL.hud.renderFaceIcon(canvas, BL.models.caveman(BL.contributors.traitsFor(name)), null, FACE_PX);
      } catch { canvas = null; }
      faces.set(name, canvas);
    };

    // ---------- players ----------
    // Everyone in the visitor's own coordinates this frame, into fixed slots.
    const players = Array.from({ length: PLAYERS_MAX }, () => ({ id: "", name: "", body: "", zone: "", x: 0, y: 0, z: 0 }));
    const onPlan = p => !preview || (preview.surface ? !mapScene.navigationLevel(p.zone) && p.zone !== "disc" : p.zone === preview.zone);
    let playerCount = 0, collectMine = "";
    const collect = rec => {
      if (playerCount >= PLAYERS_MAX || !rec.body || rec.poseZone !== rec.zone || BL.mainRoom?.privateAt?.(rec)) return;
      const Z = BL.zoneMap;
      if (!(BL.voiceBlend?.sameFrame(rec.zone, collectMine) || Z.sharedFrame(rec.zone, collectMine))) return;
      const o = Z.offsetOf(rec.zone), p = players[playerCount++];
      p.id = rec.id; p.name = rec.display || rec.login || "Player"; p.body = rec.body; p.zone = rec.zone;
      p.x = rec.x + o.x; p.y = rec.y; p.z = rec.z + o.z;
    };
    const collectPlayers = () => {
      playerCount = 0;
      const net = BL.net;
      collectMine = net?.state.self?.zone || net?.state.zone || "";
      if (net && collectMine) net.remotes.forEach(collect);
    };
    const playerById = id => { for (let i = 0; i < playerCount; i++) if (players[i].id === id) return players[i]; return null; };

    // ---------- drawing ----------
    const fonts = new Map();
    const font = size => {
      const key = Math.round(size);
      let f = fonts.get(key);
      if (!f) { if (fonts.size > 24) fonts.clear(); f = `700 ${key}px sans-serif`; fonts.set(key, f); }
      return f;
    };
    const arrow = (g, x, y, angle, s, fill) => {
      g.save(); g.translate(x, y); g.rotate(angle);
      g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.75, s * 0.7); g.lineTo(0, s * 0.3); g.lineTo(-s * 0.75, s * 0.7); g.closePath();
      g.fillStyle = fill; g.fill(); g.restore();
    };
    const label = (g, text, x, y, size, ink = INK.label) => {
      g.font = font(size); g.textAlign = "center"; g.textBaseline = "top";
      g.lineWidth = size * 0.32; g.strokeStyle = INK.labelShade; g.lineJoin = "round"; g.strokeText(text, x, y);
      g.fillStyle = ink; g.fillText(text, x, y);
    };
    // A face in a ring: the player's Ooga, or a dot while its face is still to be drawn.
    const avatar = (g, x, y, r, face, ring, glow) => {
      if (glow) {
        g.save(); g.globalAlpha = 0.28;
        g.beginPath(); g.arc(x, y, r * 1.22 + glow * 0.45, 0, TAU); g.fillStyle = ring; g.fill();
        g.restore();
      }
      g.beginPath(); g.arc(x, y, r * 1.22, 0, TAU); g.fillStyle = ring; g.fill();
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = "#13262a"; g.fill();
      if (face) {
        g.save(); g.beginPath(); g.arc(x, y, r, 0, TAU); g.clip();
        g.drawImage(face, x - r * 1.12, y - r * 1.12, r * 2.24, r * 2.24); g.restore();
      } else { g.beginPath(); g.arc(x, y, r * 0.45, 0, TAU); g.fillStyle = ring; g.fill(); }
    };
    // The canvas angle (clockwise from up) the view's own heading points on a view.
    const headingOn = v => {
      const fx = Math.sin(yaw), fz = Math.cos(yaw), sx = -v.cos * fx + v.sin * fz, sy = -v.sin * fx - v.cos * fz;
      return Math.atan2(sx, -sy);
    };
    // A dashed line from the visitor to a point, and a marker there or an arrow at the rim.
    const lineTo = (v, x, z, ink, glow, t, diamond) => {
      const g = v.g, k = v.k;
      project(v, x, z, v.round ? v.mx - 12 * k : -10 * k);
      const tx = out.x, ty = out.y, inside = out.in;
      project(v, at.x, at.z, 1e9);
      const quiet = still();
      if (showSelf()) {
        g.setLineDash(DASH); g.lineDashOffset = quiet ? 0 : -t * 12 * k;
        g.beginPath(); g.moveTo(out.x, out.y); g.lineTo(tx, ty);
        g.lineWidth = 2 * k; g.strokeStyle = glow; g.stroke(); g.setLineDash(NO_DASH);
      }
      const pulse = quiet ? 0.5 : 0.5 + 0.5 * Math.sin(t * 5);
      if (inside || !v.round) {
        g.save(); g.translate(tx, ty);
        g.globalAlpha = 0.25 + pulse * 0.15;
        g.beginPath(); g.arc(0, 0, (8 + pulse * 4) * k, 0, TAU); g.fillStyle = ink; g.fill();
        g.globalAlpha = 1;
        if (diamond) { g.rotate(Math.PI / 4); g.fillStyle = ink; g.fillRect(-4.5 * k, -4.5 * k, 9 * k, 9 * k); }
        else { const s = k * (v.round ? 0.7 : 1.1); g.translate(-12 * s, -22 * s); g.scale(s, s); g.fillStyle = ink; g.fill(pinIcon); }
        g.restore();
      } else arrow(g, tx, ty, Math.atan2(tx - v.mx, v.my - ty), (6 + pulse) * k, ink);
    };

    const drawWorld = (v, t) => {
      const g = v.g, floor = viewMode() === "floor";
      g.fillStyle = floor ? v.floorFill : v.fill; g.fillRect(0, 0, v.w, v.h);
      // The terrain or the floor plan, laid in the world's own frame.
      const a = -v.cos * v.scale, b = -v.sin * v.scale, c = v.sin * v.scale, d = -v.cos * v.scale;
      g.setTransform(a, b, c, d, v.mx - (a * v.cx + c * v.cz), v.my - (b * v.cx + d * v.cz));
      g.imageSmoothingEnabled = true;
      if (!floor) g.drawImage(bake, minX, minZ, span, span);
      else current()?.floorBase?.(g);
      if (overviewReady) g.drawImage(overview, overviewX, overviewZ, overviewSpan, overviewSpan);
      if (!preview && planReady && planOpen !== floor) {
        if (!overviewReady || surveyScene.id === "keep" || (v.round ? zoomIndex !== RANGES.length - 1 : !fit)) {
          g.imageSmoothingEnabled = false; g.drawImage(plan, planMinX, planMinZ, SURVEY_SPAN, SURVEY_SPAN);
        }
        if (!floor) { g.imageSmoothingEnabled = true; g.drawImage(trail, minX, minZ, span, span); }
      }
      if (!floor && painted < TERRAIN) {
        const y = minZ + painted / TERRAIN * span;
        g.fillStyle = INK.scan;
        g.fillRect(minX, y - span / TERRAIN * 1.5, span, span / TERRAIN * 3);
      } else if (floor && (survey || planPending)) {
        // A survey under way: a scan line running down the ground it covers, over the last plan if there is one.
        const y = sMinZ + (t * 0.7 % 1) * sSpan;
        g.fillStyle = INK.scan; g.globalAlpha = 0.55;
        g.fillRect(sMinX, y - 0.3, sSpan, 0.6); g.globalAlpha = 1;
      }
      if (!v.round) {
        // A grid across the map, ten metres close up and fifty far out.
        const x0 = !floor ? minX : overviewReady ? overviewX : preview ? sMinX : planMinX;
        const z0 = !floor ? minZ : overviewReady ? overviewZ : preview ? sMinZ : planMinZ;
        const size = !floor ? span : overviewReady ? overviewSpan : preview ? sSpan : SURVEY_SPAN;
        const step = v.scale > 6 * v.dpr ? 10 : 50;
        g.lineWidth = v.dpr / v.scale; g.strokeStyle = INK.grid; g.beginPath();
        for (let x = Math.ceil(x0 / step) * step; x <= x0 + size; x += step) { g.moveTo(x, z0); g.lineTo(x, z0 + size); }
        for (let z = Math.ceil(z0 / step) * step; z <= z0 + size; z += step) { g.moveTo(x0, z); g.lineTo(x0 + size, z); }
        g.stroke();
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
    };
    // What the camera sees: a cone out from the visitor along the view's heading.
    const drawCone = v => {
      const g = v.g, view = current()?.camera;
      project(v, at.x, at.z, 1e9);
      const reach = v.round ? v.mx : 140 * v.dpr, look = headingOn(v) - Math.PI / 2;
      const aspect = window.innerWidth / Math.max(1, window.innerHeight);
      const half = view?.fov ? Math.min(1.4, Math.atan(Math.tan(view.fov / 2) * aspect)) : 0.7;
      g.save(); g.translate(out.x, out.y);
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, reach, look - half, look + half); g.closePath();
      g.fillStyle = v.cone; g.fill(); g.restore();
    };
    // Ease the marks down with the radar's zoom beyond its default, keeping their symbols legible at All.
    const radarIconScale = () => zoomIndex === RANGES.length - 1 ? 0.6 : Math.max(0.6, Math.min(1, Math.sqrt(RANGES[ZOOM_DEFAULT] / range)));
    // Measure and wrap once when the panel builds its list. Only the map uses these short names.
    const shortNames = new Map([["EntropyLab", "Lab"], ["Ooga Booga Land", "OBL"], ["Timechain Sphere", "Sphere"]]);
    const captions = new Map();
    const captionFor = name => {
      const g = wide.g, lines = [];
      g.font = font(12);
      let line = "", width = 0;
      for (const word of name.split(" ")) {
        const next = line ? line + " " + word : word;
        if (line && g.measureText(next).width > 88) {
          lines.push(line); width = Math.max(width, g.measureText(line).width);
          line = word;
        } else line = next;
      }
      lines.push(line);
      return { lines, half: Math.max(width, g.measureText(line).width) / 2 + 3, height: lines.length * 14 };
    };
    // Try either side of the icon. Keep the text clear of pins, the visitor and earlier labels.
    const roomForLabel = (v, points, i, x, top, half, height, selfX, selfY) => {
      const k = v.k, bottom = top + height;
      if (x < half || x + half > v.w || top < v.top || bottom > v.h) return false;
      if (Math.abs(selfX - x) < half + 20 * k && selfY > top - 20 * k && selfY < bottom + 20 * k) return false;
      for (let j = 0; j < points.length; j++) {
        const p = points[j];
        if (i === j || !Number.isFinite(p.x) || !onLayer(p)) continue;
        project(v, p.x, p.z, 0);
        const dx = Math.abs(out.x - x);
        if (dx < half + 14 * k && out.y > top - 14 * k && out.y < bottom + 14 * k) return false;
        const prev = j < i && captions.get(p.name);
        if (prev && top < prev.bottom && bottom > prev.top && Math.abs(x - prev.x) < half + prev.half) return false;
      }
      return true;
    };
    const placeCaption = (v, points, i, caption, text, x, y, selfX, selfY, ink) => {
      const k = v.k, half = text.half * k, height = text.height * k, gap = 17 * k;
      // Try below, above and outwards. A bedroom by the edge can also put its owner's name inside the hall.
      const sides = points[i].bunk === "occupied" ? 4 : 3, offset = (x < v.mx ? -1 : 1) * (gap + half);
      for (let side = 0; side < sides; side++) {
        const cx = side < 2 ? x : side === 2 ? x + offset : x - offset;
        const top = side === 0 ? y + gap : side === 1 ? y - gap - height : y - height / 2;
        if (!roomForLabel(v, points, i, cx, top, half, height, selfX, selfY)) continue;
        caption.x = cx; caption.half = half; caption.top = top; caption.bottom = top + height;
        for (let n = 0; n < text.lines.length; n++) label(v.g, text.lines[n], cx, top + n * 14 * k, 12 * k, ink);
        return true;
      }
      return false;
    };
    // Use CSS pixels per metre so zoom and available map space both count, independent of screen density.
    const showLabels = v => !v.round && v.scale >= 2.4 * v.k;
    const drawLandmarks = v => {
      if (viewMode() === "floor") current()?.floorGuide?.(v, project);
      if (!showPlaces.checked && !bedroom) return;
      const points = landmarks();
      const g = v.g, k = v.k, labels = showLabels(v), size = v.round ? radarIconScale() : 1, r0 = (v.round ? 7 * size : 13) * k;
      if (labels) project(v, at.x, at.z, 1e9);
      const selfX = showSelf() ? out.x : Infinity, selfY = out.y;
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        if (!showPlaces.checked && p !== bedroom) continue;
        const caption = labels && captions.get(p.name);
        if (caption) caption.bottom = 0;
        if (!Number.isFinite(p.x) || !onLayer(p)) continue;
        if (v.round && p.icon === "bunk") continue;
        project(v, p.x, p.z, v.round ? v.mx - 4 * k - r0 : -r0);
        if (!out.in) continue;
        const x = out.x, y = out.y, chosen = selected.kind === "poi" && selected.id === p.name;
        const muted = p.bunk === "vacant" && !chosen, occupied = p.bunk === "occupied";
        const radius = muted ? 10 * k : r0;
        g.beginPath(); g.arc(x, y, radius, 0, TAU);
        g.fillStyle = occupied ? INK.occupiedFill : INK.poi; g.fill();
        const ink = placeInk(p) || groupInk.get(p.name);
        const width = (chosen ? 3 : ink ? 2 : 1) * k * size, rim = chosen ? INK.select : ink || INK.rim;
        g.lineWidth = width; g.strokeStyle = rim; g.stroke();
        const icon = icons.get(p.icon || iconName(p.name, p.group)) || pinIcon, s = radius * (1.3 + 0.5 * (1 - size)) / 24;
        // Both maps draw in device pixels. Restore just the icon's transform
        // and stroke instead of saving a copy of the clipped canvas state.
        // Read the join here because a preceding label may have changed it.
        const join = g.lineJoin, cap = g.lineCap;
        g.translate(x - 12 * s, y - 12 * s); g.scale(s, s);
        g.lineWidth = Math.max(2.2, 0.8 * k / s); g.strokeStyle = muted ? INK.muted : occupied ? INK.occupiedLabel : INK.poiInk; g.lineJoin = "round"; g.lineCap = "round"; g.stroke(icon);
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.lineWidth = width; g.strokeStyle = rim; g.lineJoin = join; g.lineCap = cap;
        if (caption) {
          const textInk = muted ? INK.muted : occupied ? INK.occupiedLabel : INK.label;
          const small = !chosen && caption.short && v.scale < 3 * k;
          if (!small && placeCaption(v, points, i, caption, caption.full, x, y, selfX, selfY, textInk)) continue;
          if (caption.short) placeCaption(v, points, i, caption, caption.short, x, y, selfX, selfY, textInk);
        }
      }
    };
    const playerRing = id => tracked === id || selected.kind === "player" && selected.id === id ? INK.select : INK.player;
    const drawPlayers = (v, t, sweepAngle) => {
      if (!showPeople.checked) return;
      const g = v.g, k = v.k, r = (v.round ? 6 * radarIconScale() : 15) * k, rim = v.round ? v.mx - 4 * k - r : -r;
      for (let i = 0; i < playerCount; i++) {
        if (!onPlan(players[i])) continue;
        const p = players[i], face = faceOf(p.body);
        project(v, p.x, p.z, rim);
        if (!out.in) {
          if (v.round) arrow(g, out.x, out.y, Math.atan2(out.x - v.mx, v.my - out.y), 4.5 * k, tracked === p.id ? INK.select : INK.player);
          continue;
        }
        let flare;
        if (still()) flare = 0.4;
        else if (v.round) {
          // How long since the sweep crossed this bearing, 0 to 1: a face flares as the sweep passes and fades after.
          const bearing = (Math.atan2(out.y - v.my, out.x - v.mx) + TAU) % TAU;
          flare = Math.max(0, 1 - ((sweepAngle - bearing) % TAU + TAU) % TAU / TAU * 4);
        } else flare = 0.4 + 0.3 * Math.sin(t * 3 + i);
        avatar(g, out.x, out.y, r, face, playerRing(p.id), (4 + flare * 10) * k);
        if (showLabels(v)) label(g, p.name, out.x, out.y + r * 1.3 + 3 * k, 12 * k);
      }
    };
    const drawSelf = v => {
      const g = v.g, k = v.k;
      project(v, at.x, at.z, 1e9);
      const x = out.x, y = out.y, heading = headingOn(v);
      if (!v.round) {
        avatar(g, x, y, 17 * k, faceOf(BL.net?.state.body || ""), INK.meGlow, 14 * k);
        // The heading as an arrow just off the face's ring.
        arrow(g, x + Math.sin(heading) * 27 * k, y - Math.cos(heading) * 27 * k, heading, 7 * k, INK.me);
        if (selected.kind === "self") { g.beginPath(); g.arc(x, y, 24 * k, 0, TAU); g.lineWidth = 2 * k; g.strokeStyle = INK.select; g.stroke(); }
        return;
      }
      g.save(); g.globalAlpha = 0.28;
      g.beginPath(); g.arc(x, y, 11 * k * radarIconScale(), 0, TAU); g.fillStyle = INK.meGlow; g.fill();
      g.restore();
      arrow(g, x, y, heading, 8 * k * radarIconScale(), INK.me);
    };
    const drawMarks = (v, t) => {
      const guided = BL.destinationMap.guiding?.(way) || "";
      if (guided && showSelf()) lineTo(v, way.x, way.z, INK.way, INK.wayGlow, t, true);
      if (pin.on) lineTo(v, pin.x, pin.z, INK.pin, INK.pinGlow, t, false);
      const p = tracked ? playerById(tracked) : null;
      if (p && onPlan(p)) lineTo(v, p.x, p.z, INK.track, INK.trackGlow, t, true);
      return guided;
    };
    // On a phone, panning can put any marker under a compass drawn over the map.
    // Put the same rotating dial in the orientation button, leaving the radar alone.
    const compact = window.matchMedia("(max-width: 800px), (max-height: 500px), (pointer: coarse)");
    const dial = document.createElement("canvas"), orientText = fullOrient.firstChild;
    dial.width = dial.height = 80;
    dial.setAttribute("aria-hidden", "true");
    let dialInk = null;
    const placeCompass = () => {
      if (compact.matches) { fullOrient.prepend(dial); dialInk = dial.getContext("2d"); }
      else { dial.remove(); dialInk = null; }
    };
    const drawCompass = (v, letterAt, tickAt) => {
      const inButton = !v.round && dialInk !== null;
      const g = inButton ? dialInk : v.g, k = inButton ? 2 : v.k;
      const cx = inButton ? dial.width / 2 : v.round ? v.mx : v.w - 44 * k;
      const cy = inButton ? dial.height / 2 : v.round ? v.my : v.top + 44 * k;
      if (inButton) { g.clearRect(0, 0, dial.width, dial.height); letterAt = 12 * k; }
      const north = Math.atan2(v.cos, -v.sin);
      if (!v.round) {
        g.beginPath(); g.arc(cx, cy, (inButton ? 18 : 30) * k, 0, TAU); g.fillStyle = "rgba(6, 22, 28, 0.72)"; g.fill();
        g.lineWidth = 2 * k; g.strokeStyle = INK.rim; g.stroke();
      }
      g.lineWidth = 1 * k; g.strokeStyle = INK.tick;
      if (v.round) {
        g.beginPath();
        for (let i = 0; i < 24; i++) {
          const angle = north + i * TAU / 24, long = i % 6 === 0, x = Math.cos(angle), y = Math.sin(angle);
          g.moveTo(cx + x * (tickAt - (long ? 7 : 4) * k), cy + y * (tickAt - (long ? 7 : 4) * k)); g.lineTo(cx + x * tickAt, cy + y * tickAt);
        }
        g.stroke();
      }
      // Only the positions turn. Bake the shadowed letters once at each view's pixel scale.
      const cell = Math.ceil(16 * k) * 2;
      if (v.compassScale !== k) {
        const strip = v.compass || (v.compass = document.createElement("canvas"));
        strip.width = COMPASS.length * cell; strip.height = cell; v.compassScale = k;
        const ink = strip.getContext("2d");
        ink.font = font(11 * k); ink.textAlign = "center"; ink.textBaseline = "middle";
        ink.shadowColor = "rgba(0, 0, 0, 0.8)"; ink.shadowBlur = 3 * k;
        for (let i = 0; i < COMPASS.length; i++) {
          ink.fillStyle = i ? INK.letter : INK.north;
          ink.fillText(COMPASS[i][0], (i + 0.5) * cell, cell / 2);
        }
      }
      for (let i = 0; i < COMPASS.length; i++) {
        const p = COMPASS[i], ex = p[1], ez = p[2], sx = -ex * v.cos + ez * v.sin, sy = -(ex * v.sin + ez * v.cos);
        const x = cx + sx * letterAt, y = cy + sy * letterAt;
        if (!i && v.round) { g.beginPath(); g.arc(x, y, 7.5 * k, 0, TAU); g.fillStyle = "rgba(6, 22, 28, 0.75)"; g.fill(); }
        g.drawImage(v.compass, i * cell, 0, cell, cell, x - cell / 2, y - cell / 2, cell, cell);
      }
    };
    let wayMetres = -1, wayText = "";
    let lastRadarX = NaN, lastRadarZ = NaN, lastRadarYaw = NaN, lastRadarAt = 0;
    // At All, fit the shoreline and the visitor, leaving just enough room for the marks inside the rim.
    const radarRange = () => {
      const b = landBounds();
      if (!b) return RANGES[zoomIndex];
      const radius = mode === "floor" ? floorRadius : painted === TERRAIN ? terrainRadius : span / 2;
      if (zoomIndex !== RANGES.length - 1) return Math.min(RANGES[zoomIndex], Math.max(FULL_MIN, radius) * (zoomIndex + 1) / RANGES.length);
      const player = Math.hypot(at.x - (b.minX + b.maxX) / 2, at.z - (b.minZ + b.maxZ) / 2);
      return Math.min(MAX_RANGE, Math.max(FULL_MIN, radius, player) * 1.07);
    };
    const drawRadar = t => {
      const v = radar, g = v.g, k = v.k, inner = v.mx - 4 * k;
      const radius = radarRange(), b = zoomIndex === RANGES.length - 1 && radius < MAX_RANGE && landBounds();
      v.cx = b ? (b.minX + b.maxX) / 2 : at.x; v.cz = b ? (b.minZ + b.maxZ) / 2 : at.z;
      v.cos = Math.cos(yaw); v.sin = Math.sin(yaw);
      range += (radius - range) * 0.2;
      v.scale = inner / range;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, v.w, v.h);
      g.save();
      g.beginPath(); g.arc(v.mx, v.my, inner, 0, TAU); g.clip();
      drawWorld(v, t);
      g.lineWidth = 1 * k; g.strokeStyle = INK.ring;
      for (let i = 1; i <= 2; i++) { g.beginPath(); g.arc(v.mx, v.my, inner * i / 3, 0, TAU); g.stroke(); }
      const sweepAngle = (t / SWEEP_S) % 1 * TAU;
      if (v.sweep && !still()) {
        g.save(); g.translate(v.mx, v.my); g.rotate(sweepAngle); g.translate(-v.mx, -v.my);
        g.fillStyle = v.sweep; g.fillRect(0, 0, v.w, v.h); g.restore();
      }
      drawCone(v);
      drawLandmarks(v);
      drawPlayers(v, t, sweepAngle);
      // What the radar points to (Guide me, the marker, a tracked player): its metres under the middle.
      const guided = drawMarks(v, t);
      const target = guided ? way : pin.on ? pin : null, p = !target && tracked ? playerById(tracked) : null;
      const tx = target ? target.x : p ? p.x : NaN, tz = target ? target.z : p ? p.z : NaN;
      if (Number.isFinite(tx)) {
        const metres = Math.round(Math.hypot(tx - at.x, tz - at.z));
        if (metres !== wayMetres) { wayMetres = metres; wayText = `${metres} m`; }
        g.font = font(10 * k); g.textAlign = "center"; g.textBaseline = "middle";
        g.fillStyle = guided ? INK.way : target ? INK.pin : INK.track; g.fillText(wayText, v.mx, v.my + inner * 0.62);
      } else wayMetres = -1;
      drawSelf(v);
      g.restore();
      drawCompass(v, inner - 13 * k, inner);
    };
    let scaleMetres = -1, scaleWidth = -1;
    // The rotated bounds must fit below the toolbar. Shift the centre in world space so taps and pins
    // keep using the same projection when the map fits the land.
    const fitRange = v => {
      const b = landBounds();
      if (!b) return FULL_START;
      const w = b.maxX - b.minX, h = b.maxZ - b.minZ, c = Math.abs(v.cos), s = Math.abs(v.sin);
      const scale = Math.min(v.w / (w * c + h * s), Math.max(1, v.h - v.top) / (w * s + h * c));
      return Math.max(FULL_MIN, Math.min(v.mx, v.my) * 1.1 / scale);
    };
    const drawFull = t => {
      const v = wide, g = v.g, k = v.k;
      if (northUp) { v.cos = -1; v.sin = 0; } else { v.cos = Math.cos(yaw); v.sin = Math.sin(yaw); }
      const b = landBounds(), needed = fitRange(v);
      if (follow && b && frange >= needed) fit = true;
      if (fit && b) {
        frange = Math.min(MAX_RANGE, needed);
        const shift = v.top * frange / (2 * Math.min(v.mx, v.my));
        fcx = (needed > MAX_RANGE && !preview ? at.x : (b.minX + b.maxX) / 2) + v.sin * shift;
        fcz = (needed > MAX_RANGE && !preview ? at.z : (b.minZ + b.maxZ) / 2) + v.cos * shift;
      } else if (follow) { fcx = at.x; fcz = at.z; }
      v.cx = fcx; v.cz = fcz;
      v.scale = Math.min(v.mx, v.my) / frange;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, v.w, v.h);
      drawWorld(v, t);
      if (showSelf()) drawCone(v);
      drawLandmarks(v);
      if (selected.kind === "ground") {
        project(v, selected.x, selected.z, 1e9);
        g.beginPath(); g.arc(out.x, out.y, (still() ? 6 : 6 + 3 * Math.sin(t * 6)) * k, 0, TAU);
        g.lineWidth = 2 * k; g.strokeStyle = INK.select; g.stroke();
      }
      drawMarks(v, t);
      drawPlayers(v, t, 0);
      if (showSelf()) drawSelf(v);
      drawCompass(v, 20 * k, 0);
      // The scale bar's metres: the round number nearest a fifth of the width.
      const want = v.w / 5 / v.scale, step = want > 100 ? 100 : want > 50 ? 50 : want > 20 ? 20 : want > 10 ? 10 : 5;
      const bar = Math.round(step * v.scale / v.dpr);
      if (step !== scaleMetres) { scaleMetres = step; fullScale.textContent = `${step} m`; }
      if (bar !== scaleWidth) { scaleWidth = bar; fullScale.style.width = `${bar}px`; }
    };

    // ---------- the card ----------
    // One live card follows its row. Only a marker or bare ground needs the space above the list.
    const metresTo = (x, z) => Math.round(Math.hypot(x - at.x, z - at.z));
    // Do not report a destination directly above or below the visitor as zero metres away.
    const floorNote = info => {
      if (info.storey !== undefined) return info.status;
      if (mapScene.id !== "hub" || !under && !preview || localPlaces?.includes(info)) return "";
      if (preview && (info.layer || "surface") === homeLayer()) return "";
      if (info.layer === "hq") return "HQ level";
      if (info.layer === "basement") return "B1";
      if (info.layer === "disc") return "Disc";
      return "Surface";
    };
    const showCard = () => {
      const kind = selected.kind;
      card.hidden = !kind || !fullOpen;
      if (card.hidden) return;
      cardTravel.hidden = true;
      cardA.hidden = cardB.hidden = false; cardA.disabled = cardB.disabled = false;
      cardKicker.textContent = ""; cardKicker.style.color = ""; cardSource.hidden = true;
      if (kind === "player") {
        const p = playerById(selected.id);
        if (!p) { selected.kind = ""; card.hidden = true; return; }
        cardKicker.textContent = "Player";
        cardTitle.textContent = p.name;
        cardText.textContent = `${metresTo(p.x, p.z)} m away`;
        cardA.textContent = "Turn to"; cardB.textContent = tracked === p.id ? "Stop tracking" : "Track";
      } else if (kind === "poi") {
        const info = placeInfo.get(selected.id);
        if (!info) { selected.kind = ""; card.hidden = true; return; }
        const note = floorNote(info), far = note ? ` · ${note}` : Number.isFinite(info.x) ? ` · ${metresTo(info.x, info.z)} m` : "";
        cardKicker.textContent = `${info.group}${far}`; cardKicker.style.color = GROUP_INK[info.group] || "";
        cardTitle.textContent = info.label;
        cardText.textContent = [info.level, info.about, info.refusal].filter(Boolean).join(" · ");
        cardA.textContent = info.marker ? "Mark this spot" : "Guide me there"; cardB.textContent = "View";
        cardA.hidden = !info.marker && !info.guide; cardB.hidden = !info.view;
        cardB.disabled = !!info.refusal;
        cardTravel.hidden = !info.landing;
        cardTravel.disabled = !!info.refusal;
        if (info.repo) { cardSource.hidden = false; cardSource.href = `https://github.com/${info.repo}`; }
      } else if (kind === "land") {
        const land = landInfo.get(selected.id);
        if (!land) { selected.kind = ""; card.hidden = true; return; }
        cardKicker.textContent = land.kind || "";
        cardTitle.textContent = land.label; cardText.textContent = land.about || "";
        cardA.hidden = !land.href; cardA.textContent = `Visit ${land.label} ↗`; cardB.hidden = true;
        if (land.repo) { cardSource.hidden = false; cardSource.href = `https://github.com/${land.repo}`; }
      } else if (kind === "pin") {
        cardTitle.textContent = "Your marker";
        cardText.textContent = `${metresTo(pin.x, pin.z)} m away · the minimap points to it`;
        cardA.textContent = "Turn to"; cardB.textContent = "Remove";
      } else if (kind === "ground") {
        cardTitle.textContent = "Here";
        cardText.textContent = `${metresTo(selected.x, selected.z)} m away`;
        cardA.textContent = "Mark this spot"; cardB.hidden = true;
      } else {
        cardTitle.textContent = selfName();
        cardText.textContent = titleText();
        cardA.textContent = "Recenter"; cardB.hidden = true;
      }
    };
    const setExpanded = (row, on) => {
      row.setAttribute("aria-pressed", String(on));
      row.setAttribute("aria-expanded", String(on));
      if (on) row.setAttribute("aria-controls", card.id);
      else row.removeAttribute("aria-controls");
    };
    const selectedRow = list => {
      const { kind, id } = selected;
      if (kind === "self") return list.firstElementChild;
      if (kind !== "poi" && kind !== "land" && kind !== "player") return null;
      const key = kind === "poi" ? "place" : kind;
      for (const row of list.querySelectorAll("[aria-expanded]")) {
        if (row.dataset[key] === String(id) && !row.hidden) return row;
      }
      return null;
    };
    // Measure before changing the old card. Scrolling absorbs its height up to the top of the
    // list. Leave any extra room after the last row, never between headings or above a row.
    const placeCard = (anchorClick = false) => {
      const list = tab === "places" ? placesList : playersList;
      const row = selectedRow(list), anchor = row || expanded;
      const top = anchorClick && anchor ? anchor.getBoundingClientRect().top : 0;
      if (expanded) setExpanded(expanded, false);
      expanded = row;
      if (row) {
        setExpanded(row, true);
        card.setAttribute("aria-labelledby", row.id);
        row.after(card);
      } else {
        card.removeAttribute("aria-labelledby");
        layersBar.before(card);
      }
      showCard();
      if (!anchorClick) return;
      list.style.removeProperty("--after");
      if (!anchor || !row && !card.hidden) { panel.scrollTop = 0; return; }
      // Hold the row in place unless its details would run off the bottom. For a long
      // card, stop at the tabs so its heading stays visible and the rest can scroll.
      let aim = top;
      if (row) {
        const bottom = panel.getBoundingClientRect().bottom - 6;
        const fitTop = bottom - row.offsetHeight - card.offsetHeight;
        aim = Math.min(top, Math.max(tabs.getBoundingClientRect().bottom + 6, fitTop));
      }
      const target = panel.scrollTop + anchor.getBoundingClientRect().top - aim;
      const limit = panel.scrollHeight - panel.clientHeight;
      if (target > 0 && target >= limit) {
        let last = list.lastElementChild;
        while (last.hidden && last.previousElementSibling) last = last.previousElementSibling;
        const slack = list.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom;
        list.style.setProperty("--after", target - limit + Math.max(0, slack) + 1 + "px");
      }
      panel.scrollTop = Math.max(0, target);
    };
    const select = (kind, id = "", x = 0, z = 0, fromMap = false) => {
      selected.kind = kind; selected.id = id; selected.x = x; selected.z = z;
      cardAt = 0;
      placeCard(!fromMap);
      if (fromMap) {
        (tab === "places" ? placesList : playersList).style.removeProperty("--after");
        if (!expanded) panel.scrollTop = 0;
        else {
          const top = tabs.getBoundingClientRect().bottom, bottom = panel.getBoundingClientRect().bottom;
          const y = expanded.getBoundingClientRect().top;
          if (y < top || card.getBoundingClientRect().bottom > bottom) panel.scrollTop += y - top - 6;
        }
      }
    };
    let rowIndex = 0;
    const prepareRow = (row, open) => {
      row.id = "minimap-row-" + rowIndex++;
      setExpanded(row, false);
      row.addEventListener("click", () => { if (expanded === row) select(""); else open(); });
    };
    // This is a one-shot pan. Follow would fit the whole floor again at wide zoom.
    const centerSelf = () => {
      if (preview && !showSelf()) return onCenter();
      fcx = at.x; fcz = at.z; fit = follow = false;
    };
    const turnTo = (x, y, z) => { closeFull(true); BL.pilot?.turnToward?.(x, y, z); };
    const onCardA = () => {
      const kind = selected.kind;
      if (kind === "player") { const p = playerById(selected.id); if (p) turnTo(p.x, p.y + 1, p.z); }
      else if (kind === "ground" || kind === "poi" && placeInfo.get(selected.id).marker) {
        const point = kind === "ground" ? selected : placeInfo.get(selected.id);
        pin.on = true; pin.x = point.x; pin.z = point.z; select("pin", "", pin.x, pin.z);
      } else if (kind === "poi") {
        if (BL.destinationMap.guide?.(selected.id)) { closeFull(true); BL.hud.toast("Guide me · follow the orange line on the minimap"); }
        else cardText.textContent = "There is no way to guide you there from here.";
      } else if (kind === "land") {
        const land = landInfo.get(selected.id);
        // Same tab, through a link that sends no referrer and no opener, as an independent site's always went
        // (docs/cave-connections.md): the land gets its registered address and nothing of this page.
        if (land?.href) {
          closeFull(true);
          const link = document.createElement("a");
          link.href = land.href; link.rel = "noopener noreferrer"; link.referrerPolicy = "no-referrer"; link.click();
        }
      } else if (kind === "pin") turnTo(pin.x, at.y + 1, pin.z);
      else if (kind === "self") centerSelf();
    };
    const onTravel = () => {
      if (selected.kind !== "poi" || !placeInfo.get(selected.id)?.landing) return;
      const result = BL.destinationMap.moveTo(selected.id);
      if (result === true) closeFull(true);
      else cardText.textContent = typeof result === "string" ? result : "That landing is unavailable right now.";
    };
    const onCardB = () => {
      const kind = selected.kind;
      if (kind === "player") { tracked = tracked === selected.id ? "" : selected.id; showCard(); }
      else if (kind === "poi") {
        const result = BL.destinationMap.travel?.(selected.id);
        if (result === true) closeFull(true);
        else cardText.textContent = typeof result === "string" ? result : "That place is unavailable right now.";
      } else if (kind === "pin") { pin.on = false; select("", "", 0, 0); }
    };

    // ---------- the panel ----------
    const SVG = "http://www.w3.org/2000/svg";
    const iconOf = name => {
      const svg = document.createElementNS(SVG, "svg"), path = document.createElementNS(SVG, "path");
      svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
      path.setAttribute("d", BL.destinationAtlas?.ICONS?.[name] || "M12 2a7 7 0 0 1 7 7c0 5-7 13-7 13S5 14 5 9a7 7 0 0 1 7-7z");
      svg.append(path);
      return svg;
    };
    const heading = (text, ink) => { const h = document.createElement("h3"); h.textContent = text; if (ink) h.style.color = ink; return h; };
    // A place chosen in the list: its card, and the map brought round to it where it lies on this floor.
    const pickPlace = info => {
      if (Number.isFinite(info.x) && (info.marker || !under && !preview)) {
        fcx = info.x; fcz = info.z; follow = fit = false;
        if (info.marker) frange = info === bedroom ? RANGES[0] : Math.min(frange, FULL_START);
      }
      select("poi", info.name, 0, 0, info === bedroom);
    };
    const buildPlaces = (value = localPlaces?.[0]?.layer || "all") => {
      placesList.replaceChildren(); placeInfo.clear(); landInfo.clear(); captions.clear();
      const stops = !preview && !localPlaces && current().floorPlaces?.();
      if (preview) {
        const scene = current();
        preview.revision = scene.navigationFloorRevision(preview.zone);
        places = BL.destinationMap.places();
        if (preview.zone) places = places.concat(scene.navigationFloor(preview.zone, preview.y));
        if (bedroom) {
          // The profile's highlight takes the place of this room's normal icon and row.
          places = places.filter(p => p.name !== preview.omitLanding && (p.layer !== bedroom.layer || p.x !== bedroom.x || p.z !== bedroom.z));
          places.unshift(bedroom);
        }
        preview.points = places.filter(p => (p.layer || "surface") === value);
      } else {
        const home = localPlaces?.[0]?.layer;
        places = localPlaces || stops || BL.destinationMap.places();
        if (home) places = places.concat(BL.destinationMap.places().filter(p => p.landing || p.layer !== home));
      }
      lands = localPlaces ? empty : BL.destinationMap.lands();
      if (!bedroom || lists.places.id !== bedroom.name) lists.places.kind = "";
      lists.places.scroll = 0;
      placesList.style.removeProperty("--after");
      const groups = new Map();
      for (const info of places) {
        placeInfo.set(info.name, info);
        const text = info.mapLabel || info.label, short = info.shortLabel || shortNames.get(text);
        captions.set(info.name, { full: captionFor(text), short: short ? captionFor(short) : null, x: 0, half: 0, top: 0, bottom: 0 });
        let section = groups.get(info.group);
        if (!section) { section = document.createElement("section"); section.append(heading(info.group, GROUP_INK[info.group])); groups.set(info.group, section); }
        const row = document.createElement("button"), name = document.createElement("span"), far = document.createElement("small");
        row.type = "button"; row.dataset.place = info.name; row.dataset.layer = info.layer || "surface";
        if (info.bunk) row.dataset.bunk = info.bunk;
        row.style.setProperty("--place-ink", placeInk(info) || "var(--ui-muted)");
        name.textContent = info.label;
        far.textContent = floorNote(info) || info.status || (stops && info.level) || (Number.isFinite(info.x) ? `${metresTo(info.x, info.z)} m` : "");
        if (info.group === "Other lands") row.dataset.land = `world-${info.name}`;
        // The default view can be current even before the visitor has chosen anything.
        if (info.selected) row.setAttribute("aria-current", "true");
        row.append(iconOf(info.icon || iconName(info.name, info.group)), name, far);
        prepareRow(row, () => pickPlace(info));
        section.append(row);
      }
      for (const group of ["Play", "Explore", "Learn", "Exit", "Views"]) if (groups.has(group)) placesList.append(groups.get(group));
      for (const [group, section] of groups) if (!section.parentNode) placesList.append(section);
      for (const group of lands) {
        const section = document.createElement("section");
        section.append(heading(group.title));
        for (const land of group.entries) {
          if (land.walk && placeInfo.has(land.id.slice("world-".length))) continue;
          landInfo.set(land.id, land);
          const row = document.createElement("button"), name = document.createElement("span"), kind = document.createElement("small");
          row.type = "button"; row.dataset.land = land.id;
          name.textContent = land.label; kind.textContent = land.kind || "";
          row.append(iconOf(""), name, kind);
          prepareRow(row, () => select("land", land.id));
          section.append(row);
        }
        if (section.childElementCount > 1) placesList.append(section);
      }
      if (!placesList.children.length) placesList.append(heading("No places to choose here"));
      layersBar.hidden = !places.some(p => p.layer);
      setLayer(value);
    };
    const setLayer = value => {
      layer = value;
      for (const button of layersBar.children) button.setAttribute("aria-pressed", String(button.dataset.mapLayer === value));
      for (const row of placesList.querySelectorAll("[data-place]")) row.hidden = value !== "all" && row.dataset.layer !== value;
      for (const section of placesList.children) if (section.tagName === "SECTION") section.hidden = !section.querySelector("button[aria-expanded]:not([hidden])");
      if (expanded?.hidden && placesList.contains(expanded)) { selected.kind = ""; placeCard(); }
    };
    // Cancel unfinished rows on every change. The next update starts the selected
    // survey, or resumes following the visitor with the retained close picture.
    const changePlan = next => {
      clearSurvey(true);
      preview = next;
      hideAt = 0;
      if (preview && !preview.surface) {
        const r = preview.radius;
        overviewBounds.minX = overviewBounds.minZ = -r;
        overviewBounds.maxX = overviewBounds.maxZ = r;
      }
    };
    const chooseLayer = (value, room = null) => {
      let next = value ? current().navigationPlan?.(value, room) : null;
      if (value === "surface" && under && mapScene.id === "hub") next = { name: map.title, y: 0, surface: true };
      if (!preview && !next) return setLayer(value);
      if (!room) bedroom = null;
      changePlan(next);
      buildPlaces(value);
      if (tab === "places") { placeCard(); panel.scrollTop = 0; }
      fullTitle.textContent = preview?.name || titleText() || "Map";
      fit = !!preview; follow = !fit; frange = FULL_START;
    };
    const onLayers = e => { const value = e.target.closest?.("[data-map-layer]")?.dataset.mapLayer; if (value) chooseLayer(value); };
    const setTab = next => {
      if (fullOpen && tab === next) return;
      if (fullOpen) selected.scroll = panel.scrollTop;
      tab = next; selected = lists[tab];
      tabPlaces.setAttribute("aria-selected", String(tab === "places")); tabPlayers.setAttribute("aria-selected", String(tab === "players"));
      placesList.hidden = tab !== "places"; playersList.hidden = tab !== "players";
      layersBar.dataset.tab = tab;
      if (tab === "players") showPlayers();
      placeCard();
      panel.scrollTop = selected.scroll;
    };
    // Keep IDs numeric for tracking. The visitor's own row never goes into the remote roster.
    const selfName = () => BL.net?.state.me?.display || BL.net?.state.bodyName || "You";
    const playerRow = (name, id) => {
      const row = document.createElement("button"), label = document.createElement("span"), far = document.createElement("small");
      row.type = "button"; row.dataset.player = id;
      label.textContent = name;
      const icon = document.createElement("canvas");
      icon.width = icon.height = FACE_PX;
      icon.setAttribute("aria-hidden", "true");
      if (id === "" && name !== "You") far.textContent = "You";
      row.append(icon, label, far);
      prepareRow(row, () => select(id === "" ? "self" : "player", id));
      playersList.append(row);
      return { id, name, far, icon, face: null, ring: "" };
    };
    // Ask for the same portrait even with map icons off. A new appearance replaces the cached
    // canvas, so the row refreshes in place without disturbing focus or the open card.
    const rowFace = (row, body) => {
      const face = faceOf(body), ring = row.id === "" ? INK.meGlow : playerRing(row.id);
      if (face === row.face && ring === row.ring) return;
      row.face = face; row.ring = ring;
      const g = row.icon.getContext("2d"), mid = FACE_PX / 2;
      g.clearRect(0, 0, FACE_PX, FACE_PX);
      avatar(g, mid, mid, mid * 0.8, face, ring, 0);
    };
    // Refresh distances at the card's pace. Only a roster change replaces rows and reattaches the card.
    let visitorRow = null;
    const playerRows = [];
    const showPlayers = () => {
      if (tab !== "players") return false;
      const self = selfName();
      let changed = self !== visitorRow?.name || playerCount !== playerRows.length;
      for (let i = 0; i < playerCount && !changed; i++) {
        changed = playerRows[i].id !== players[i].id || playerRows[i].name !== players[i].name;
      }
      if (changed) {
        playerRows.length = 0;
        playersList.replaceChildren();
        visitorRow = playerRow(self, "");
        if (!playerCount) {
          const empty = document.createElement("p");
          empty.textContent = BL.net?.state.me ? "Nobody else is here right now." : "Sign in to see the other players here.";
          playersList.append(empty);
        }
        for (let i = 0; i < playerCount; i++) playerRows.push(playerRow(players[i].name, players[i].id));
      }
      rowFace(visitorRow, BL.net?.state.body || "");
      for (let i = 0; i < playerCount; i++) {
        rowFace(playerRows[i], players[i].body);
        const text = `${metresTo(players[i].x, players[i].z)} m${tracked === players[i].id ? " · tracked" : ""}`;
        if (playerRows[i].far.textContent !== text) playerRows[i].far.textContent = text;
      }
      return changed;
    };

    // ---------- the full-screen map ----------
    const pointers = new Map();
    let dragging = false, downX = 0, downY = 0, pinch = 0, lastTap = 0;
    let lastTapX = 0, lastTapY = 0;
    const zoomAt = (factor, px, py) => {
      const v = wide;
      const limit = Math.min(MAX_RANGE, fitRange(v));
      if (factor > 1 && frange >= limit) return;
      fit = factor > 1 && frange * factor >= limit;
      if (fit) { frange = limit; return; }
      v.cx = fcx; v.cz = fcz;
      const before = unproject(v, px, py), bx = before.x, bz = before.z;
      frange = Math.max(FULL_MIN, frange * factor);
      v.scale = Math.min(v.mx, v.my) / frange;
      const after = unproject(v, px, py);
      follow = false;
      fcx += bx - after.x; fcz += bz - after.z;
    };
    const panBy = (dx, dy) => {
      const v = wide, s = v.scale;
      fcx -= (-v.cos * dx - v.sin * dy) / s; fcz -= (v.sin * dx - v.cos * dy) / s;
      follow = fit = false;
    };
    const tapAt = (px, py) => {
      const v = wide, reach = TAP_PX * v.dpr;
      let best = reach, kind = "", id = "";
      for (let i = 0; showPeople.checked && i < playerCount; i++) {
        if (!onPlan(players[i])) continue;
        project(v, players[i].x, players[i].z, 0);
        const d = Math.hypot(out.x - px, out.y - py);
        if (d < best) { best = d; kind = "player"; id = players[i].id; }
      }
      if (pin.on) { project(v, pin.x, pin.z, 0); const d = Math.hypot(out.x - px, out.y - py); if (d < best) { best = d; kind = "pin"; id = ""; } }
      for (const p of landmarks()) {
        if (!showPlaces.checked && p !== bedroom) continue;
        if (!Number.isFinite(p.x) || !onLayer(p)) continue;
        project(v, p.x, p.z, 0);
        const d = Math.hypot(out.x - px, out.y - py);
        if (d < best) { best = d; kind = "poi"; id = p.name; }
      }
      if (showPlaces.checked && viewMode() === "floor" && current().floorName) for (const p of places) {
        if (!p.marker) continue;
        project(v, p.x, p.z, 0);
        const d = Math.hypot(out.x - px, out.y - py);
        if (d < best) { best = d; kind = "poi"; id = p.name; }
      }
      project(v, at.x, at.z, 0);
      if (showSelf() && Math.hypot(out.x - px, out.y - py) <= best) { kind = "self"; id = ""; centerSelf(); }
      setTab(kind === "player" || kind === "self" ? "players" : "places");
      if (kind === "pin") select("pin", "", pin.x, pin.z, true);
      else if (kind) select(kind, id, 0, 0, true);
      else { const w = unproject(v, px, py); select("ground", "", w.x, w.z, true); }
    };
    const local = e => {
      const r = wide.canvas.getBoundingClientRect();
      downPoint.x = (e.clientX - r.left) * wide.dpr; downPoint.y = (e.clientY - r.top) * wide.dpr;
      return downPoint;
    };
    const downPoint = { x: 0, y: 0 };
    const onDown = e => {
      wide.canvas.setPointerCapture?.(e.pointerId);
      const q = local(e);
      pointers.set(e.pointerId, { x: q.x, y: q.y });
      if (pointers.size === 1) { dragging = false; downX = q.x; downY = q.y; }
      if (pointers.size === 2) { const [a, b] = pointers.values(); pinch = Math.hypot(a.x - b.x, a.y - b.y); dragging = true; }
    };
    const onMove = e => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const q = local(e), x = q.x, y = q.y;
      if (pointers.size === 1) {
        if (!dragging && Math.hypot(x - downX, y - downY) > DRAG_PX * wide.dpr) dragging = true;
        if (dragging) panBy(x - p.x, y - p.y);
        p.x = x; p.y = y;
      } else if (pointers.size === 2) {
        p.x = x; p.y = y;
        const [a, b] = pointers.values(), d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0 && d > 0) zoomAt(pinch / d, (a.x + b.x) / 2, (a.y + b.y) / 2);
        pinch = d;
      }
    };
    const onUp = e => {
      if (!pointers.has(e.pointerId)) return;
      const q = local(e);
      pointers.delete(e.pointerId);
      if (pointers.size) return;
      if (!dragging) {
        const now = performance.now();
        // Two quick taps on different faces still select the second player.
        if (now - lastTap < 300 && Math.hypot(q.x - lastTapX, q.y - lastTapY) <= TAP_PX * wide.dpr) zoomAt(0.55, q.x, q.y);
        else tapAt(q.x, q.y);
        lastTap = now; lastTapX = q.x; lastTapY = q.y;
      }
      dragging = false; pinch = 0;
    };
    const onCancel = e => { pointers.delete(e.pointerId); if (!pointers.size) { dragging = false; pinch = 0; } };
    const onFullWheel = e => {
      e.preventDefault();
      const q = local(e);
      zoomAt(Math.exp(e.deltaY * 0.0015), q.x, q.y);
    };
    const setOrient = north => {
      northUp = north;
      fullOrient.setAttribute("aria-pressed", String(northUp));
      orientText.nodeValue = northUp ? "North up" : "Heading up";
    };
    // Keep a dialog key's repeats out of the scene even after a click or Escape closes the map.
    const down = new Set(), swallowed = new Set();
    const onKeyDown = e => {
      if (e.pad) return;
      const key = e.code || e.key;
      if (!e.repeat) swallowed.delete(key);
      if (down.size < 64) down.add(key);
      if (fullOpen) {
        if (swallowed.size < 64) swallowed.add(key);
      } else if (swallowed.has(key)) { e.preventDefault(); e.stopImmediatePropagation(); }
    };
    const onKeyUp = e => {
      if (e.pad) return;
      const key = e.code || e.key;
      down.delete(key);
      if (swallowed.delete(key) && !fullOpen) { e.preventDefault(); e.stopImmediatePropagation(); }
    };
    const onBlur = () => { down.clear(); swallowed.clear(); };
    const onFullKey = e => {
      const key = e.key, step = 60 * wide.dpr;
      // Escape closes the map itself, as the dialog it replaced did, whether or not the browser sends its own cancel.
      if (key === "Escape") { e.preventDefault(); e.stopPropagation(); closeFull(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.closest?.("button") && (key === "Enter" || key === " ")) return;
      let used = true;
      if (key === "ArrowLeft" || key === "a" || key === "A") panBy(step, 0);
      else if (key === "ArrowRight" || key === "d" || key === "D") panBy(-step, 0);
      else if (key === "ArrowUp" || key === "w" || key === "W") panBy(0, step);
      else if (key === "ArrowDown" || key === "s" || key === "S") panBy(0, -step);
      else if (key === "+" || key === "=") zoomAt(0.7, wide.mx, wide.my);
      else if (key === "-" || key === "_") zoomAt(1 / 0.7, wide.mx, wide.my);
      else if (key === "c" || key === "C") onCenter();
      else if (key === "n" || key === "N") setOrient(!northUp);
      else if ((key === "i" || key === "I") && e.shiftKey) setOn(!on);
      else if (key === "i" || key === "I") closeFull();
      else used = false;
      if (used) { e.preventDefault(); e.stopPropagation(); }
    };
    const openFull = () => {
      // With the corner minimap off, closing the map let go of the place, which the next frame learns again: a Map
      // pressed before then learns it now, or it would open the old dialog in the map's place.
      if (!fullOpen) { hideAt = 0; update(performance.now()); }
      // Asked afresh: the radar's own reading of it is up to `HIDE_CHECK_MS` old, and a Map pressed as the Controls panel
      // closes would otherwise open the old dialog.
      const scene = current();
      if (fullOpen || !mode || !scene || blockedIn(scene) || document.querySelector("dialog:modal")) return false;
      owner = current();
      buildPlaces(); setTab("places");
      for (const key of down) swallowed.add(key);
      BL.controls.resetAll(); owner?.controlsHelpHold?.(true);
      if (document.pointerLockElement) document.exitPointerLock();
      fullOpen = true; follow = true; frange = FULL_START; fit = on && zoomIndex === RANGES.length - 1;
      selected.kind = ""; setOrient(northUp); showCard();
      fullTitle.textContent = titleText() || "Map";
      full.showModal();
      panel.scrollTop = 0; lastTap = 0;
      resizeView(wide);
      fullClose.focus({ preventScroll: true });
      return true;
    };
    // A private destination exists only for this opening of the map. It
    // has neither a landing nor a travel action and leaves the player's pin alone.
    const openBedroom = room => {
      if (!room || !openFull()) return false;
      bedroom = { name: "bedroom-grant", x: room.x, z: room.z, icon: "bunk", marker: true, group: "Bunk rooms",
        layer: room.basement ? "basement" : "hq", label: BL.bedroomAccess.label(room.roomKey),
        about: room.balcony ? "Upper level · Walk to the door" : "Lower level · Walk to the door" };
      chooseLayer(bedroom.layer, room);
      pickPlace(bedroom);
      return true;
    };
    const closeFull = (chosen = false) => {
      if (!fullOpen) return;
      bedroom = null;
      if (preview) changePlan(null);
      fullOpen = false;
      if (full.open) full.close();
      pointers.clear(); dragging = false; pinch = 0;
      owner?.controlsHelpHold?.(false); owner = null;
      BL.controls.resetAll(); BL.gamepad?.requireNeutral?.();
      lists.places.kind = lists.players.kind = "";
      lists.places.scroll = lists.players.scroll = 0;
      placeCard();
      places = lands = []; placeInfo.clear(); landInfo.clear(); captions.clear(); placesList.replaceChildren(); playersList.replaceChildren();
      playersList.style.removeProperty("--after");
      visitorRow = null; playerRows.length = rowIndex = 0;
      if (!on) {
        // Only the pictures go: the marker and the tracked player last while the scene does.
        const marked = pin.on, followed = tracked, scene = lastScene;
        releaseScene(); show(false);
        pin.on = marked; tracked = followed; lastScene = scene;
      }
      if (chosen) document.getElementById("scene")?.focus({ preventScroll: true });
      BL.destinationMap.mergedClosed?.(chosen);
    };
    // A close event queued by an earlier closing may arrive after the map has opened again: only a map no longer open
    // is closed by it.
    const onFullClose = () => { if (fullOpen && !full.open) closeFull(); };

    // ---------- the radar's own controls ----------
    const save = () => { try { localStorage.setItem(inKeep ? KEEP_KEY : KEY, on ? "1" : "0"); localStorage.setItem(ZOOM_KEY, String(zoomIndex)); } catch { /* No persistence. */ } };
    const showToggle = () => {
      radarSwitch.setAttribute("aria-checked", String(on));
      if (toggle) toggle.setAttribute("aria-pressed", String(on));
    };
    const show = visible => {
      if (visible === shown) return;
      shown = visible; root.hidden = !visible;
      if (visible) resizeView(radar);
    };
    // The floor plan's title: the place's own name, as the tab says it (router.js), else the banner's line for the zone.
    const placeName = () => {
      const floor = current()?.floorName;
      if (floor) return floor;
      const site = BL.routes?.name || "", tab = document.title || "", tail = site ? ` · ${site}` : "";
      if (tail && tab.endsWith(tail) && !tab.startsWith(site)) return tab.slice(0, -tail.length);
      const zone = BL.net?.state.zone;
      return zone ? BL.zoneMap?.line?.(zone) || "" : "";
    };
    const titleText = () => mode === "terrain" ? map?.title || "" : level?.name || floorTitle;
    let captionTitle = null, captionZoom = -1;
    const setCaption = () => {
      if (preview) return;
      const text = titleText(), target = radarRange();
      const metres = zoomIndex === RANGES.length - 1 && target < MAX_RANGE ? 0 : Math.round(target);
      if (text === captionTitle && metres === captionZoom) return;
      captionTitle = text; captionZoom = metres;
      title.textContent = text;
      if (fullOpen) fullTitle.textContent = text || "Map";
      scaleLabel.textContent = metres ? `${metres} m` : "All";
    };
    const setZoom = (index, keep = true) => {
      zoomIndex = Math.max(0, Math.min(RANGES.length - 1, index));
      if (keep) save();
      zoomIn.disabled = zoomIndex === 0; zoomOut.disabled = zoomIndex === RANGES.length - 1;
    };
    setZoom(zoomIndex, false);

    // On the gallery floors, fill the same survey between frames. Leave
    // time for input and guarantee progress even when no idle time arrives.
    let idleSurvey = 0;
    const surveyIdle = deadline => {
      idleSurvey = 0;
      if (surveyScene === current() && ready() && on && !blocked && !fullOpen) {
        surveyStep(Math.min(4, deadline.timeRemaining() - 1));
      }
    };
    const clearSurvey = (keepPlan = false) => {
      if (idleSurvey) window.cancelIdleCallback(idleSurvey);
      idleSurvey = 0;
      survey = surveyScene = floorPlaces = null; stack.length = 0;
      overviewReady = planPending = false; planRows = BAKE;
      if (!keepPlan) planReady = false;
    };
    const releaseScene = () => {
      clearSurvey();
      localPlaces = level = null;
      lastScene = mapScene = map = null; mapKey = mode = floorTitle = lastZone = "";
      sampled = shaded = painted = recheckAt = hideAt = 0; under = false;
      pin.on = false; tracked = selected.kind = ""; playerCount = 0;
      if (!on) dropSheets();
    };
    // Games and game mode block both maps.
    const blockedIn = scene => {
      const body = document.body.classList;
      return body.contains("game-mode") || body.contains("cloud-hopper-active") || body.contains("arcade-game") || GAMES.has(scene.id);
    };
    const update = (now, layoutOnly = false) => {
      // The radar's work runs only while it shows or the full map is open; otherwise the place is only kept known, so
      // the full map opens at once wherever it can draw.
      const scene = ready() ? current() : null;
      if (fullOpen && scene !== owner) closeFull();
      if (scene !== lastScene) {
        releaseScene(); lastScene = scene;
        const keep = !!scene && KEEP_SCENES.has(scene.id);
        if (keep !== inKeep) {
          inKeep = keep; on = readOn(); showToggle();
          if (!on && !fullOpen) dropSheets();
        }
      }
      if (!scene?.camera) { show(false); return; }
      // Ghost Hunt keeps its own radar through dawn, after game mode ends.
      if (!fullOpen && !ghostMap.hidden) { show(false); return; }
      const p = BL.destinationMap.position?.() || scene.camera.target;
      // Studio has one floor. A jump or jetpack flight leaves its survey plane in place.
      at.x = p.x; at.y = scene.id === "studio" ? 0 : p.y; at.z = p.z;
      const zone = BL.net?.state.zone || "";
      if (now >= hideAt || zone !== lastZone) {
        hideAt = now + HIDE_CHECK_MS;
        const place = placeName();
        if (zone !== lastZone || place !== floorTitle) {
          clearSurvey(); lastZone = zone; floorTitle = place; recheckAt = 0;
        }
        refresh(now);
        // Let visitors see the radar as they switch it on or off in Controls.
        blocked = blockedIn(scene) || !fullOpen && !!document.querySelector("dialog:modal:not(#controls-help)");
        // Under the ground (HQ, its basement, a chamber under a lake) the surface's map says nothing true: the floor plan.
        const top = map ? map.surfaceAt(at.x, at.z) : NaN;
        const here = scene.navigationLevel?.(zone) || null;
        under = !!map && (!!here || !!scene.floorName || Number.isFinite(top) && at.y < top - UNDER);
        const revision = here && scene.navigationFloorRevision?.(here) || 0;
        if (level !== here || floorRevision !== revision) {
          if (level !== here) clearSurvey();
          level = here;
          floorRevision = revision;
          localPlaces = here ? scene.navigationFloor(here) : null;
          if (fullOpen && !preview) { buildPlaces(); if (tab === "places") placeCard(); }
        }
        if (preview) {
          if (preview.revision !== scene.navigationFloorRevision(preview.zone)) {
            buildPlaces(layer); if (tab === "places") placeCard();
          }
          if (surveyScene !== scene) startSurvey(scene, preview, !!preview.surface, true);
        } else {
          // Take the plan again once the visitor has walked or climbed far enough.
          const open = !!map && !under;
          const riseLimit = open ? 8 : RESURVEY_RISE;
          if (scene.root && (sOpen !== open || !survey && !planPending && (surveyScene !== scene || Math.hypot(at.x - sX, at.z - sZ) > RESURVEY_MOVE || Math.abs(at.y - sY) > riseLimit))) startSurvey(scene, at, open);
        }
      }
      const next = map && !under ? "terrain" : scene.root && surveyScene === scene ? "floor" : "";
      if (next !== mode) { mode = next; if (fullOpen && !preview && selected.kind) select(""); }
      if (!mode || blocked && !fullOpen || !on && !fullOpen) { show(false); if (fullOpen && !mode) closeFull(); return; }
      // Boot can size the radar without visiting nodes whose world matrices have not been drawn yet.
      if (layoutOnly) { setCaption(); show(!fullOpen); return; }
      makeSheets();
      // Outdoors the detail is surveyed once the terrain picture is whole.
      if (viewMode() === "terrain" && painted < TERRAIN) bakeStep();
      else {
        if (!preview && planReady && !overviewReady && !survey && !planPending && (fullOpen || !map || RANGES[zoomIndex] > SURVEY_HALF)) startSurvey(scene, at, sOpen, true);
        if (!fullOpen && scene.id === "poker" && level && window.requestIdleCallback && (survey || planPending)) {
          surveyStep(0.4);
          if (!idleSurvey && (survey || planPending)) idleSurvey = window.requestIdleCallback(surveyIdle);
        } else surveyStep(fullOpen ? BAKE_FULL_MS : BAKE_MS);
      }
      if (facesWanted.length) drawOneFace();
      const cam = scene.camera;
      yaw = Math.atan2(cam.target.x - cam.position.x, cam.target.z - cam.position.z);
      collectPlayers();
      if (tracked && !playerById(tracked)) tracked = "";
      const t = now / 1000;
      setCaption();
      if (fullOpen) {
        show(false);
        if (wide.w || resizeView(wide)) drawFull(t);
        if (now >= cardAt) {
          cardAt = now + CARD_MS;
          if (showPlayers()) placeCard(); else showCard();
        }
        return;
      }
      show(true);
      if (!radar.w) return;
      const moved = Math.abs(at.x - lastRadarX) > 1e-3 || Math.abs(at.z - lastRadarZ) > 1e-3 || Math.abs(yaw - lastRadarYaw) > 1e-3 || Math.abs(range - radarRange()) > 0.01 || painted < TERRAIN || !!survey;
      if (!moved && now - lastRadarAt < 50) return;
      lastRadarX = at.x; lastRadarZ = at.z; lastRadarYaw = yaw; lastRadarAt = now;
      drawRadar(t);
    };
    const setOn = next => {
      on = !!next; save(); showToggle();
      const touch = window.matchMedia?.("(pointer: coarse)").matches;
      if (!fullOpen) BL.hud?.toast?.(touch ? (on ? "Corner minimap on · tap it for the full map" : "Corner minimap off") : on ? "Corner minimap on · I opens the map, Shift+I hides it" : "Corner minimap off · Shift+I shows it, I opens the map");
      if (!on && !fullOpen) { releaseScene(); show(false); }
      // Inside the full map only the marker and the tracked player go; closing it lets go of the rest.
      else if (!on) { pin.on = false; tracked = ""; if (selected.kind === "pin") select("", "", 0, 0); else showCard(); }
    };

    const onWheel = e => { e.preventDefault(); setZoom(zoomIndex + (e.deltaY > 0 ? 1 : -1)); };
    const onRadarClick = () => openFull();
    const onIn = e => { e.stopPropagation(); setZoom(zoomIndex - 1); e.currentTarget.blur(); };
    const onOut = e => { e.stopPropagation(); setZoom(zoomIndex + 1); e.currentTarget.blur(); };
    const onExpand = e => { e.stopPropagation(); e.currentTarget.blur(); openFull(); };
    const onToggle = e => { setOn(!on); e.currentTarget.blur(); };
    const onCenter = () => {
      if (preview) chooseLayer();
      fit = false; follow = true; frange = FULL_START;
    };
    const onOrient = () => setOrient(!northUp);
    const onFullIn = () => zoomAt(0.7, wide.mx, wide.my);
    const onFullOut = () => zoomAt(1 / 0.7, wide.mx, wide.my);
    const onCloseButton = () => closeFull();
    const onFullCancel = e => { e.preventDefault(); closeFull(); };
    const onSwitch = () => setOn(!on);
    // A touch radar is just the map. Keep its range controls beside its switch in the full map instead.
    const coarse = window.matchMedia("(pointer: coarse)");
    const placeZoom = () => {
      if (coarse.matches) radarSwitch.before(zoomOut, zoomIn);
      else expand.after(zoomIn, zoomOut);
    };
    const onTabPlaces = () => setTab("places"), onTabPlayers = () => setTab("players");
    const listeners = [
      [window, "keydown", onKeyDown, true], [window, "keyup", onKeyUp, true], [window, "blur", onBlur],
      [radar.canvas, "wheel", onWheel, { passive: false }], [radar.canvas, "click", onRadarClick],
      [zoomIn, "click", onIn], [zoomOut, "click", onOut], [expand, "click", onExpand], [toggle, "click", onToggle],
      [wide.canvas, "pointerdown", onDown], [wide.canvas, "pointermove", onMove], [wide.canvas, "pointerup", onUp],
      [wide.canvas, "pointercancel", onCancel], [wide.canvas, "lostpointercapture", onCancel], [wide.canvas, "wheel", onFullWheel, { passive: false }],
      [full, "keydown", onFullKey], [full, "cancel", onFullCancel], [full, "close", onFullClose],
      [fullClose, "click", onCloseButton], [fullCenter, "click", onCenter], [fullOrient, "click", onOrient],
      [fullIn, "click", onFullIn], [fullOut, "click", onFullOut], [cardA, "click", onCardA], [cardB, "click", onCardB], [cardTravel, "click", onTravel],
      [compact, "change", placeCompass], [coarse, "change", placeZoom], [radarSwitch, "click", onSwitch], [tabPlaces, "click", onTabPlaces], [tabPlayers, "click", onTabPlayers], [layersBar, "click", onLayers]
    ];
    for (const [node, type, fn, opts] of listeners) node?.addEventListener(type, fn, opts);
    if (coarse.matches) placeZoom();
    if (compact.matches) placeCompass();
    showToggle();

    return {
      update, get on() { return on; }, toggle: () => setOn(!on), set: setOn, open: openFull, openBedroom, close: closeFull,
      debug: {
        get baked() { return painted / TERRAIN; }, get shown() { return shown; }, get sheets() { return !!bake; }, get full() { return fullOpen; }, get range() { return radarRange(); },
        get players() { return playerCount; }, get faces() { return faces.size; }, get selected() { return selected.kind; }, get tracked() { return tracked; },
        get pin() { return pin.on ? { x: pin.x, z: pin.z } : null; }, get mode() { return viewMode(); }, get under() { return under; }, get at() { return { x: at.x, y: at.y, z: at.z, top: map ? map.surfaceAt(at.x, at.z) : null }; },
        get planReady() { return preview ? overviewReady : planReady; }, get surveying() { return !!survey || planPending; }, get tab() { return tab; }, get layer() { return layer; }, get places() { return places.length; }, setTab, place: name => { const info = placeInfo.get(name); if (info) pickPlace(info); return !!info; }, zoom: setZoom, tap: (x, y) => tapAt(x * wide.dpr, y * wide.dpr)
      },
      dispose() {
        closeFull();
        observer.disconnect();
        dial.remove();
        if (coarse.matches) expand.after(zoomIn, zoomOut);
        radar.compass = wide.compass = null;
        for (const [node, type, fn, opts] of listeners) node?.removeEventListener(type, fn, opts);
        stopFaces(); releaseScene(); faces.clear(); facesWanted.length = 0; show(false);
      }
    };
  };
  BL.minimap = { create, RANGES };
})();
