// Scene-only arcade geometry. Shared island props and their model-cache owners stay in arcade-models.js.
(() => {
  "use strict";
  const { BANANA, BANANA_LEAF_TONES, BARK, BL, BONE, BONE_INK, CABINETS, CLAW, DART, DOT, EARTH_BLACK, EARTH_CHALK, EARTH_OCHRE, EARTH_RED, EMBER_GLOW, FAME, FAME_ROW, FAME_W, FRAMES, GAMES, GLASS_DK, GLYPH_H, GLYPH_W, GRID_H, GRID_W, HALL, HAUNT, BLOCK_HALL, HOCKEY, HOOP, LAYOUT, MAMMOTH_AT, MARK, MAT_Y, METER_LEN, METER_WINDOW, MEZZ, MEZZ_POSTS, NUTS, PALETTES, PICTOS, PIN, PIXEL, POOL, POOL_COLORS, POSTER_SCALE, PRIZES, PRIZE_SHELF, RETRO, RIDE_Y, ROPE, SCREEN, SHY, SIGN_FRAME, SKEE, SPOTS, SPOT_Y, STAGE, TIMBER_DK, TIMBER_LT, TRACKING, WHEEL_COST, WHEEL_VALUES, along, at, bake, bananaLeaf, band, beam, bevelBox, blaze, boneTusk, box, cached, ccw, centred, daubDot, daubHand, daubPoly, daubStroke, daubTaper, daubZigzag, dots, earth, face, facing, flame, geometry, grid, hexToRgb, hide, lathe, leafBlade, line, merge, mirror, moved, mulberry32, nut, oval, pictograph, prism, pushVert, rect, ring, scaled, shaded, sideShape, signBinding, stone, strip, text, textWidth, tikiMouth, tint, titleBones, torus, tuck, turn, turnedX, turnedY, turnedZ, unshadowed, packed, variants, zigzag, paving, flagstone, clipped } = window.BL.arcadeModelsSceneKit;
  // Construction checkpoints (see build-tasks.js). They reach it only when sliced, so an unsliced build runs without it.
  const pause = function* (slice) { if (slice) yield* BL.buildTasks.pause(slice); };

  const Art = BL.arcadeHallArt;
  const LANTERN_Y = 7.4;

  const TIMBER = "#9d5633";
  const STONE = ["#323048", "#443952", "#262536"];
  const CREAM = "#fff3d2";
  const ball = (r, color, segments = 10) => lathe({ profile: [[0, -r], [r * 0.7, -r * 0.7], [r, 0], [r * 0.7, r * 0.7], [0, r]], segments, color });
  const smooth = (geo) => { geo.smooth = true; return geo; };
  const button = (r, color, emissive = 0.35) => lathe({ profile: [[r, 0], [r, 0.028], [r * 0.82, 0.042], [0, 0.042]], segments: 12, color, emissive });
  const glassy = (geo, glass = 0.22) => { geo.glass = glass; return unshadowed(geo); };

  // ---- scoreboards ----------------------------------------------------------------------------------------
  // A digit brushed in the boards' amber, and a board: a slab of warm sandstone chipped round by hand, its middle cut
  // back to a charcoal face, its title painted across the top in bone over a row of dots in the machine's colour and
  // `digits` slots under it, and a leaf sprig peeking up from behind each top corner, inside the slab's width so a
  // board hung over another hides them. The rim is one stone: four pieces mitred at the face's corners, their front a
  // shade lighter than their chipped sides, each corner knocked off at its own slant and each edge bowed out a little.
  // `board` returns the geometry, each slot's centre and the slab's outer size; the scene hangs a digit node on each
  // slot and swaps its geometry when the score changes.
  const SCORE_INK = "#ffcb50";
  const BOARD_RIM = [0.12, 0.1];
  const BOARD_STONE = ["#c4955f", "#99623f"];
  const digit = variants((d) => unshadowed(brushWord(geometry(), String(d), 0, 0, 0.14, 0.026, SCORE_INK, 0.8, 0.004)));
  const DIGIT_W = (GLYPH_W + TRACKING) * 0.022 * 1.25;
  const boardCache = BL.models.scopedMap();
  const board = (title, digits, trim) => {
    const key = `${title}|${digits}|${trim}`;
    let out = boardCache.get(key);
    if (out) return out;
    const w = Math.max(textWidth(title) * 0.02 + 0.08, digits * DIGIT_W + 0.1), h = 0.44, J = BL.hubModels, [RX, RY] = BOARD_RIM, FW = w + 2 * RX, FH = h + 2 * RY;
    const rand = mulberry32(title.length * 97 + digits * 13), flat = [
      Art.sockets(FW, FH),
      box({ w: FW - 0.04, h: FH - 0.04, d: 0.08, color: "#4a423a", offset: { z: -0.02 } }),
      box({ w: w + 0.01, h: h + 0.01, d: 0.02, color: "#2a2622", offset: { z: 0.04 } }),
      brushWord(geometry(), title, 0, 0.13, 0.13, 0.022, "#fff0be", 0.35, 0.054)
    ];
    // The rim: each corner knocked off from a point along the top or foot to one down the side (`chip`, x and y by
    // corner), each edge bowed out along a half sine through its own points so every piece stays convex; a piece is
    // its inner edge and the outer chain between its mitres.
    const chip = {};
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) chip[`${sx}${sy}`] = [sx * (FW / 2 - 0.02 - rand() * 0.035), sy * (FH / 2 - 0.02 - rand() * 0.03)];
    const bow = (ax, ay, bx, by, nx, ny, n) => {
      const b = 0.005 + rand() * 0.01, pts = [];
      for (let k = 1; k <= n; k++) { const t = (k + (rand() - 0.5) * 0.4) / (n + 1), s = Math.sin(Math.PI * t) * b; pts.push([ax + (bx - ax) * t + nx * s, ay + (by - ay) * t + ny * s]); }
      return pts;
    };
    const piece = (pts) => {
      const geo = prism(pts, 0.12, BOARD_STONE[1]), front = hexToRgb(BOARD_STONE[0]);
      geo.faces[pts.length].color = front;
      flat.push(moved(geo, 0, 0, 0.02));
    };
    for (const sy of [-1, 1]) {
      const [rx, ry] = [chip[`1${sy}`], chip[`-1${sy}`]], y = sy * FH / 2, run = [[FW / 2, rx[1]], [rx[0], y], ...bow(rx[0], y, ry[0], y, 0, sy, 2), [ry[0], y], [-FW / 2, ry[1]]];
      piece(sy > 0 ? [[-w / 2, h / 2], [w / 2, h / 2], ...run] : [[w / 2, -h / 2], [-w / 2, -h / 2], ...run.reverse()]);
    }
    for (const sx of [-1, 1]) {
      const lo = chip[`${sx}-1`][1], hi = chip[`${sx}1`][1], x = sx * FW / 2, side = [[sx * w / 2, -sx * h / 2], [x, sx > 0 ? lo : hi], ...bow(x, sx > 0 ? lo : hi, x, sx > 0 ? hi : lo, sx, 0, 1), [x, sx > 0 ? hi : lo], [sx * w / 2, sx * h / 2]];
      piece(side);
    }
    const geo = J.withJungle(shaded([], flat), (g) => {
      for (const s of [-1, 1]) J.sprig(g, s * (FW / 2 - 0.12), FH / 2 + 0.03, -0.07, s * 0.3, 0.8, -0.55, 2, 0.11, rand);
      // The machine's colour, a row of painted dots between the title and the digits.
      const n = Math.max(3, Math.round(w / 0.14));
      for (let i = 0; i < n; i++) daubDot(g, (i - (n - 1) / 2) * (w - 0.1) / (n - 1), 0.034, 0.011, 0.009, earth(trim), 0.3, i * 0.4, 0.051, 6);
      J.padNormals(g);
    });
    const slots = [];
    for (let i = 0; i < digits; i++) slots.push([(i - (digits - 1) / 2) * DIGIT_W, -0.1]);
    out = { geo, slots, w: FW, h: FH };
    boardCache.set(key, out);
    return out;
  };

  // ---- the hall -----------------------------------------------------------------------------------------
  // The Oogas' own cave, not an arcade with leaves on it. The floor: packed earth with sand and darker earth in big
  // soft patches, big flat flagstones paving the walks (`WALKS`) and laid in a stone circle round the stage, OOGA
  // laid in river pebbles on packed earth before it (`MEDALLION`), woven reed mats where the players stand (`MATS`),
  // hides where people linger (`RUGS`) and the Oogas' marks painted on some of the stones, all lit only faintly, as
  // ground catches firelight, and all within a centimetre or so of the earth, so no walker's feet sink into it.
  // The walls: dark rock in big rounded blocks of one, two, four or six cells, each set back, turned and tipped a
  // little, laid flush where the Oogas painted them (`PAINTINGS`, glowing faintly), the mouth's opening left in the
  // front wall, and a palisade of split logs bound with rope round the side and front walls' foot. The rock runs on
  // overhead as the ceiling with nothing spanning under it: rough bark trunks stand against the side walls only where
  // a torch or a creeper needs one (`POSTS`), each bowed and leaning its own way, bound in rope over the palisade,
  // a stub or two of branch left on it and forking at its head into the rock. Roots creep down the rock (`ROOTS`),
  // and ferns, moss and a few clusters of glowing teal mushrooms and crystals grow at its foot (`FOOT`), none harder
  // than a leaf more than a third of a metre out. Lianas swag along both side walls from trunk to trunk, hung between
  // them on roots arcing out of the rock (`HOOKS`); a vine climbs each trunk's fork into the rock with leaves bunched
  // there, loose curtains of vine hang down the walls clear of the posters, signs and paintings (`CURTAINS`), vines
  // creep up some trunks (`CREEPERS`), big leaves peek over the palisade and a leafy fringe hangs in the doorway.
  const MEDALLION = { z: 1.9, r: 2.1 };
  // The jackpot wheel's footing on the floor: a round stone plinth `r` across its middle, `z` behind the wheel's face.
  const WHEEL_FOOT = { z: -0.25, r: 0.56 };
  // The floor's heights over the packed earth, each layer a millimetre or so over the one under it: the flagstones'
  // tops, the mats and the hides.
  const FLAG_Y = 0.008;
  const HIDE_Y = 0.0125;
  const EARTH = ["#654337", "#856052", "#9d6e4a", "#493140"];
  const SAND = ["#bf895a", "#dfac71"];
  const FLAGS = ["#87777a", "#706172", "#ad8c77", "#655966"];
  const REEDS = ["#df964f", "#bd6940", "#ffbb65"];
  // The flagstone walks, [x0, x1, z0, z1]: in from the tunnel to the stone circle round the stage, from behind the
  // jackpot wheel's footing to the claws and along the gallery street under the deck, and out to the shy, the food
  // court and the snack bar, the skee lanes and the hoops.
  const WALKS = [[-2.3, 2.3, -2.4, HALL.front + 0.4], [-1.6, 1.6, -21.4, -14.4], [-9.7, 9.7, -21.2, -18.7], [-12.9, -5.4, -7.8, -5.8], [-15.8, -2.6, 0.2, 1.9], [2.2, 9.4, -2.7, -1.9], [7.4, 12.4, -1.9, 3.8]];
  // Reed mats where the players stand, [x0, x1, z0, z1]: the skee lanes, the hoops, the shy, the claws, the pinball
  // tables, the snack bar's counter and the pool tables.
  const MATS = [[9.25, 12.55, -3.4, -2.05], [12.35, 13.75, 1.95, 5.65], [-13.5, -12.05, -8.4, -5.2], [-4.3, 4.3, -22.75, -21.45], [4.9, 7.8, -22.25, -21.05], [-16.6, -13.2, 1.9, 3.05], [-9, -6.6, -13.85, -12.75], [6.6, 9, -13.85, -12.75]];
  // Hides on the floor, [kind, x, z, length, width, turn]: a leopard in the food court, a tiger in the prize queue and
  // a mammoth's pelt before the stage (`mammothPelt`).
  const RUGS = [["leopard", -11.3, 0.4, 3.3, 2, 0.08], ["tiger", -7.2, 2.95, 2.5, 1.45, 0.05], ["mammoth", 0, -1.75, 3.6, 1.7, 0]];
  // The four rock walls as the paint and the dressing see them: `r` runs along a wall to the right as it is faced and
  // `n` points out of it into the hall; `onWall` is the point `s` along a wall (x on the back and front walls, z on
  // the sides), `y` up and `d` out from its flat face, and `TO_WALL` the turn that stands art drawn facing +z on it.
  const WALLS = { B: { r: [1, 0, 0], n: [0, 0, 1] }, F: { r: [-1, 0, 0], n: [0, 0, -1] }, R: { r: [0, 0, 1], n: [-1, 0, 0] }, L: { r: [0, 0, -1], n: [1, 0, 0] } };
  const TO_WALL = { B: 0, F: Math.PI, R: -Math.PI / 2, L: Math.PI / 2 };
  const UP = [0, 1, 0];
  // The rock's blocks, [across, up] in metre cells, the walls' and the ceiling's (picked from at random, so a size
  // listed twice comes up twice as often), each laid `LAP` bigger than its cells and turned and tipped a little so
  // no two edges line up; and the ceiling's darker stone.
  const WALL_BLOCKS = [[2, 2], [2, 2], [3, 2], [2, 1], [1, 2], [2, 1], [1, 1]];
  const CEILING_BLOCKS = [[3, 3], [3, 2], [2, 3], [2, 2], [4, 2], [2, 2]];
  const CEILING = ["#191e36", "#1d2338", "#292945"];
  const LAP = 0.16;
  const onWall = (wall, s, y, d) => wall === "B" ? [s, y, HALL.back + d] : wall === "F" ? [s, y, HALL.front - d] : wall === "R" ? [HALL.halfW - d, y, s] : [d - HALL.halfW, y, s];
  const daubSpiral = (g, x, y, r, w, color, e = 0, z = 0) => {
    daubStroke(g, Array.from({ length: 41 }, (_, k) => [x + Math.cos(k * 0.4) * r * k / 40, y + Math.sin(k * 0.4) * r * k / 40]), w, color, e, z);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + 0.2; daubStroke(g, [[x + Math.cos(a) * r * 1.2, y + Math.sin(a) * r * 1.2], [x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.5]], w, color, e, z); }
    return g;
  };
  const OOGA_LIMBS = [[[-0.04, 0.44], [-0.12, 0.22], [-0.2, 0]], [[0.04, 0.44], [0.12, 0.22], [0.17, 0]], [[0.05, 0.68], [0.18, 0.8], [0.24, 0.98]], [[-0.05, 0.68], [-0.2, 0.6], [-0.32, 0.68]]];
  const daubOoga = (g, x, y, s, color, e = 0, z = 0) => {
    daubDot(g, x + 0.02 * s, y + 0.88 * s, 0.1 * s, 0.1 * s, color, e, 0, z);
    daubDot(g, x, y + 0.56 * s, 0.13 * s, 0.17 * s, color, e, 0, z);
    for (const limb of OOGA_LIMBS) daubStroke(g, limb.map(([u, v]) => [x + u * s, y + v * s]), 0.065 * s, color, e, z);
    return daubDot(g, x + 0.3 * s, y + 1.06 * s, 0.075 * s, 0.075 * s, color, e, 0, z);
  };
  const mirroredX = (geo) => {
    for (let i = 0; i < geo.verts.length; i += 3) geo.verts[i] = -geo.verts[i];
    for (const f of geo.faces) f.i.reverse();
    return geo;
  };
  // The cave paintings, on rock smoothed flush for them: [wall, from, to, y0, y1, paint]. `from` to `to` runs along the
  // wall (x on the back and front walls, z on the sides) in whole metres, so the blocks behind lie flush; `paint(g, e)`
  // draws round (0, 0) at the panel's middle, x to the right as the wall is faced. Each keeps clear of the posters,
  // signs, speakers, dart boards, vines and machines at its wall, and they are big enough to read from the doorway.
  const PAINTINGS = [
    // The back wall's corners over the mezzanine: the mammoth hunt, and over the stair up to the ghost hunt a chalk
    // ghost and pumpkins with arrows pointing the way to its hallway, drawn high on its panel, clear of the deck's palm.
    ["B", -16, -12, 6, 10, (g, e) => {
      MARK.mammoth(g, 0.1, -1.75, 1.95, EARTH_RED, e);
      MARK.ooga(g, -1.55, -1.8, 1.05, "spear", EARTH_OCHRE, e, 0.008);
      MARK.ooga(g, -1, -0.1, 0.8, "spear", EARTH_OCHRE, e, 0.008);
      daubSpiral(g, 1.2, 1.05, 0.36, 0.07, EARTH_OCHRE, e);
      daubHand(g, -1.3, 0.85, 0.55, 0.2, EARTH_RED, e);
      daubHand(g, -0.55, 1.1, 0.48, -0.15, EARTH_CHALK, e, 0.004);
      daubStroke(g, [[-1.85, -1.88], [1.85, -1.88]], 0.045, EARTH_OCHRE, e);
    }],
    ["B", 12, 16, 6, 10, (g, e) => {
      SPOOKY.ghost(g, -1, -1.3, 2.2, EARTH_CHALK, e);
      for (const [x, s] of [[-1, 0.6], [0.45, 0.72], [1.4, 0.6]]) SPOOKY.jack(g, x, -1.95, s, e);
      // Chalk arrows to the haunted hallway, round the corner to the right, each drawn a little crooked.
      for (const [x0, x1, y, t] of [[0, 1.75, 1.3, 0.04], [0.15, 1.85, 0.35, -0.03], [0, 1.75, -0.6, 0.05]]) {
        const tip = [x1, y + t * (x1 - x0)], back = (dy) => [x1 - 0.42, tip[1] + dy - t * 0.42];
        daubStroke(g, [[x0, y], tip], 0.07, EARTH_CHALK, e);
        for (const dy of [-0.3, 0.3]) daubStroke(g, [back(dy), tip], 0.07, EARTH_CHALK, e);
      }
      for (let k = 0; k < 5; k++) daubDot(g, -1.75 + k * 0.38, 1.65 + (k % 2) * 0.12, 0.045, 0.045, EARTH_CHALK, e, 0, 0, 6);
    }],
    // Beside the big sign, clear of its torches, the four games as pictographs: the kart over the parachute, the rocket
    // over the pick.
    ["B", -8, -6, 6, 10, (g, e) => { MARK.kart(g, 0.18, 0.45, 1, EARTH_OCHRE, e); MARK.chute(g, 0, -1.85, 1.35, EARTH_CHALK, e); }],
    ["B", 6, 8, 6, 10, (g, e) => { MARK.rocket(g, 0, -0.05, 1.75, EARTH_OCHRE, e); MARK.pick(g, 0.05, -1.85, 1.3, EARTH_RED, e); }],
    // The right wall over the Oogas' air hockey table: the great mammoth in a burnt red, dim so the torches either side
    // light it rather than it glowing, turned toward its hunters over the stair behind it, and two hands over its back.
    ["R", -8, -5, 2, 6, (g, e) => {
      MARK.mammoth(g, 0.36, -1.55, 1.95, tint(EARTH_RED, 0.62), e * 0.35, 0, -1);
      daubHand(g, -0.75, 1.1, 0.5, 0.2, EARTH_CHALK, e);
      daubHand(g, 0.55, 1.2, 0.48, -0.15, EARTH_OCHRE, e);
    }],
    // Behind the hoop shots, under their backboards and seen through their cages: an Ooga dunking a coconut behind
    // each, and hands and dots where the rock shows between them.
    ["R", 2, 6, 1, 3, (g, e) => {
      MARK.dunk(g, -1.05, -0.5, 0.95, EARTH_OCHRE, e);
      MARK.dunk(g, 1.05, -0.5, 0.95, EARTH_CHALK, e);
      daubHand(g, 0.25, -0.35, 0.38, 0.15, EARTH_RED, e);
      daubHand(g, -1.82, -0.2, 0.3, -0.2, EARTH_RED, e);
      for (let k = 0; k < 9; k++) daubDot(g, -1.6 + k * 0.4, 0.78, 0.045, 0.045, EARTH_RED, e, 0, 0, 6);
    }],
    ["R", -16, -13, 5, 8, (g, e) => {
      MARK.ooga(g, -0.75, -1.35, 1.15, "spear", EARTH_OCHRE, e);
      MARK.ooga(g, 0.35, -1.25, 1, "spear", EARTH_CHALK, e, 0.008);
      daubSpiral(g, -0.8, 0.95, 0.3, 0.06, EARTH_RED, e);
      for (let k = 0; k < 6; k++) daubDot(g, 0.2 + k * 0.22, 0.95 + Math.sin(k * 1.3) * 0.1, 0.05, 0.05, EARTH_OCHRE, e, 0, 0, 6);
    }],
    // High on the right wall over the hoops' poster: a band of zigzags over coconuts and a row of dots.
    ["R", -1, 2, 7, 10, (g, e) => {
      daubZigzag(g, -1.3, 1.3, 0.95, 0.2, 6, 0.08, EARTH_OCHRE, e);
      [EARTH_RED, EARTH_CHALK, EARTH_RED].forEach((ink, k) => MARK.coconut(g, (k - 1) * 0.9, -0.15, 0.62, ink, e));
      for (let k = 0; k < 7; k++) daubDot(g, -1.2 + k * 0.4, -0.95, 0.055, 0.055, EARTH_CHALK, e, 0, 0, 6);
    }],
    // The left wall over the food court: Oogas bringing bananas and a coconut.
    ["L", -1, 2, 6, 10, (g, e) => {
      for (const [x, s, ink] of [[-0.95, 1.05, EARTH_OCHRE], [0, 1.1, EARTH_CHALK], [0.95, 1.05, EARTH_OCHRE]]) MARK.ooga(g, x, -1.75, s, "carry", ink, e);
      MARK.banana(g, -0.95, -0.55, 0.6, 0, EARTH_CHALK, e, 0.004);
      MARK.coconut(g, 0, -0.45, 0.5, EARTH_RED, e, 0.004);
      MARK.banana(g, 0.95, -0.55, 0.6, 0.2, EARTH_CHALK, e, 0.004);
      daubZigzag(g, -1.3, 1.3, 1.25, 0.16, 7, 0.07, EARTH_RED, e);
      for (let k = 0; k < 7; k++) daubDot(g, -1.2 + k * 0.4, 0.6, 0.055, 0.055, EARTH_OCHRE, e, 0, 0, 6);
    }],
    // By the coconut shy, under its BONK COCONUT sign: an Ooga throwing a coconut at a stack of them, under a sun.
    ["L", -3, -1, 2, 6, (g, e) => {
      daubOoga(g, -0.45, -1.75, 1.45, EARTH_OCHRE, e);
      for (const [x, y] of [[0.42, -1.72], [0.78, -1.72], [0.6, -1.4]]) MARK.coconut(g, x, y, 0.42, EARTH_RED, e);
      for (let k = 0; k < 4; k++) daubDot(g, 0.02 + k * 0.14, -0.28 - k * k * 0.07, 0.035, 0.035, EARTH_CHALK, e, 0, 0, 6);
      daubSpiral(g, 0.1, 1.05, 0.4, 0.08, EARTH_CHALK, e);
      daubHand(g, -0.55, 0.55, 0.45, 0.2, EARTH_RED, e);
    }],
    ["L", 3, 5, 6, 10, (g, e) => {
      daubHand(g, -0.3, 0.55, 0.8, 0.15, EARTH_RED, e);
      daubHand(g, 0.4, -0.2, 0.7, -0.2, EARTH_OCHRE, e, 0.004);
      daubSpiral(g, 0, -1.3, 0.38, 0.08, EARTH_CHALK, e);
    }],
    // Over the doorway, seen on the way out: a sun spiral with four red handprints on its diagonals.
    ["F", -2, 2, 4, 8, (g, e) => {
      daubSpiral(g, 0, 0.1, 0.7, 0.1, EARTH_OCHRE, e);
      for (let k = 0; k < 4; k++) { const t = (k + 0.5) / 4 * Math.PI * 2; daubHand(g, Math.cos(t) * 1.35, 0.1 + Math.sin(t) * 1.35, 0.55, t - Math.PI / 2, EARTH_RED, e); }
    }],
    // The front wall either side of the doorway: a cave of hands in red and ochre high over the snack bar and the prize
    // shelf, an Ooga dancing by his heap of bananas over the directory.
    ["F", -14, -10, 6, 10, (g, e) => {
      const r = mulberry32(911);
      for (let k = 0; k < 6; k++) daubHand(g, -1.3 + (k % 3) * 1.3 + (r() - 0.5) * 0.3, -1.5 + Math.floor(k / 3) * 1.6 + (r() - 0.5) * 0.25, 0.6 + r() * 0.25, (r() - 0.5) * 0.9, k % 2 ? EARTH_OCHRE : EARTH_RED, e, (k % 2) * 0.004);
    }],
    ["F", 8, 12, 4, 8, (g, e) => {
      MARK.ooga(g, -0.8, -1.85, 2.2, "dance", EARTH_OCHRE, e);
      for (const [x, y, t, ink] of [[0.55, -1.8, 0.1, EARTH_CHALK], [1.2, -1.78, -0.15, EARTH_OCHRE], [0.88, -1.5, 0.25, EARTH_CHALK], [0.3, -1.5, -0.2, EARTH_OCHRE], [1.45, -1.45, 0.3, EARTH_CHALK], [0.62, -1.2, 0, EARTH_OCHRE], [1.12, -1.18, -0.3, EARTH_CHALK]]) MARK.banana(g, x, y, 0.62, t, ink, e, ink === EARTH_CHALK ? 0.004 : 0);
      MARK.coconut(g, 1.2, -0.6, 0.5, EARTH_RED, e);
      daubSpiral(g, 0.95, 1.1, 0.34, 0.07, EARTH_CHALK, e);
    }],
    // Under the mezzanine, where it is darkest: handprints on the back wall in the empty post bays either side of the
    // machines, between the back door and the left dart board and between the pinball pair and the right one.
    ["B", -11, -9, 1, 3, (g, e) => { daubHand(g, -0.45, -0.55, 0.6, 0.3, EARTH_OCHRE, e); daubHand(g, 0.42, -0.35, 0.65, -0.2, EARTH_CHALK, e, 0.004); }],
    ["B", 9, 11, 1, 3, (g, e) => { daubHand(g, -0.4, -0.4, 0.62, 0.2, EARTH_RED, e); daubHand(g, 0.45, -0.6, 0.58, -0.25, EARTH_OCHRE, e, 0.004); }]
  ];
  // Roots creeping down the rock from the ceiling, [wall, along, lowest y, seed], in the gaps between the paintings,
  // posters, signs, speakers and vines.
  const ROOTS = [["B", -11.2, 6.3, 1], ["B", 11.2, 6.5, 2], ["B", -4.6, 8.6, 3], ["B", 4.6, 8.4, 4], ["B", -17, 6.9, 17], ["B", 17, 7.1, 18], ["R", -17.4, 5.6, 5], ["R", -12.3, 6.2, 6], ["R", 4.9, 7.2, 8],
    ["L", -17.6, 5.4, 9], ["L", -15.2, 6, 10], ["L", -13.4, 7, 11], ["L", 5.7, 7.2, 12], ["F", -4.5, 6, 13], ["F", 5.9, 6.1, 14], ["F", -16.4, 6.6, 15], ["F", 13, 5.4, 16]];
  // What grows at the rock's foot, [wall, along, what]: fern clumps, glowing teal mushrooms, crystals out of the rock
  // and moss, each clear of the machines, planters, stairs and dart boards against its wall.
  const FOOT = [
    ["R", -20.2, "fern shroom"], ["R", -9.8, "shroom moss"], ["R", -7.3, "fern"], ["R", -2.6, "crystal moss"], ["R", -0.1, "fern"],
    ["L", -19.7, "shroom fern"], ["L", -9.9, "fern crystal"], ["L", -2, "fern moss"], ["L", 0.5, "shroom"],
    ["B", -16.2, "fern moss"], ["B", -10.3, "fern shroom"], ["B", -9.1, "crystal"], ["B", 9.2, "shroom moss"], ["B", 10.3, "fern"], ["B", 16.2, "shroom fern"],
    ["F", 8.2, "fern moss"], ["F", 10.3, "shroom fern"], ["F", 12.2, "crystal"]
  ];
  // Lays blocks over a `cols` by `rows` grid of metre cells, row by row: at each cell not yet covered (and `free`),
  // one of `sizes` [across, up] picked at random, shrunk until it fits, handed to `put(i, j, w, h)`.
  const layBlocks = (cols, rows, sizes, rand, free, put) => {
    const taken = new Uint8Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (!free(i, j)) taken[j * cols + i] = 1;
    const fits = (i, j, w, h) => {
      for (let b = j; b < j + h; b++) for (let a = i; a < i + w; a++) if (a >= cols || b >= rows || taken[b * cols + a]) return false;
      return true;
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (taken[j * cols + i]) continue;
      let [w, h] = sizes[Math.floor(rand() * sizes.length)];
      while (!fits(i, j, w, h)) if (w >= h && w > 1) w--; else h--;
      for (let b = j; b < j + h; b++) for (let a = i; a < i + w; a++) taken[b * cols + a] = 1;
      put(i, j, w, h);
    }
  };
  // The marks on some of the flagstones, drawn as `MARK` draws, each sized to its stone's inner radius `r`.
  const SCRAWLS = [
    (g, x, y, r, t, e) => daubHand(g, x, y - r * 0.42, r * 0.95, t, EARTH_RED, e),
    (g, x, y, r, t, e) => daubSpiral(g, x, y, r * 0.48, r * 0.09, EARTH_OCHRE, e),
    (g, x, y, r, t, e) => MARK.banana(g, x, y, r * 1.4, t, EARTH_OCHRE, e),
    (g, x, y, r, t) => MARK.foot(g, x, y, r * 1.05, t, EARTH_BLACK, 0),
    (g, x, y, r, t, e) => MARK.coconut(g, x, y, r, "#9a7040", e),
    (g, x, y, r, t, e) => daubZigzag(g, x - r * 0.6, x + r * 0.6, y, r * 0.18, 3, r * 0.12, EARTH_CHALK, e),
    (g, x, y, r, t) => daubHand(g, x, y - r * 0.42, r * 0.95, t, EARTH_BLACK, 0)
  ];
  // The paint worn thin on a painting `w` by `h` round its middle: wherever a jittered sample every 14 cm lands on one
  // of its big fills (a face of 3 dm² or more: bodies, palms, canopies, not limbs, fingers or strokes) inside the
  // panel's few worn patches (a slow field of two crossed sines, its phase the panel's own), a thin dry-brush stroke
  // half the fill's colour and half the stone's, all laid one way per panel give or take a little and glowing `e`
  // as dimly as the paint round it, so the fills come out rubbed and ragged at their edges rather than spotted. The
  // fills are binned by where they reach, a quarter metre a bin, so each sample tests only its own bin's.
  const speckle = (art, w, h, rand, e) => {
    const v = art.verts, B = 0.25, cols = Math.ceil(w / B) + 1, rows = Math.ceil(h / B) + 1, bins = Array.from({ length: cols * rows }, () => []);
    const col = (x) => Math.min(cols - 1, Math.max(0, Math.floor((x + w / 2) / B))), row = (y) => Math.min(rows - 1, Math.max(0, Math.floor((y + h / 2) / B)));
    for (const f of art.faces) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, area = 0;
      f.i.forEach((i, k) => {
        const j = f.i[(k + 1) % f.i.length];
        area += v[i * 3] * v[j * 3 + 1] - v[j * 3] * v[i * 3 + 1];
        x0 = Math.min(x0, v[i * 3]); x1 = Math.max(x1, v[i * 3]); y0 = Math.min(y0, v[i * 3 + 1]); y1 = Math.max(y1, v[i * 3 + 1]);
      });
      if (Math.abs(area) < 0.06) continue;
      for (let b = row(y0); b <= row(y1); b++) for (let a = col(x0); a <= col(x1); a++) bins[b * cols + a].push(f);
    }
    // Inside a convex face of either winding: the point on the same side of every edge.
    const inside = (f, x, y) => {
      let side = 0;
      for (let k = 0; k < f.i.length; k++) {
        const a = f.i[k] * 3, b = f.i[(k + 1) % f.i.length] * 3, c = (v[b] - v[a]) * (y - v[a + 1]) - (v[b + 1] - v[a + 1]) * (x - v[a]);
        if (c * side < 0) return false;
        if (c) side = c;
      }
      return true;
    };
    const a = rand() * 6.3, b = rand() * 6.3, brush = rand() * Math.PI;
    for (let y = 0.07 - h / 2; y < h / 2; y += 0.14) for (let x = 0.07 - w / 2; x < w / 2; x += 0.14) {
      const px = x + (rand() - 0.5) * 0.12, py = y + (rand() - 0.5) * 0.12, s = (0.014 + rand() * 0.028) * (rand() < 0.15 ? 2.2 : 1), tone = hexToRgb(rand() < 0.5 ? "#362942" : "#5e5048"), turn = brush + (rand() - 0.5) * 0.5;
      if (Math.sin(px * 2.3 + a) * Math.sin(py * 1.9 + b) <= 0.2) continue;
      const hit = bins[row(py) * cols + col(px)].find((f) => inside(f, px, py));
      if (hit) daubDot(art, px, py, s * 1.3, s * 0.35, `#${hit.color.map((v, k) => Math.round((v + tone[k]) / 2).toString(16).padStart(2, "0")).join("")}`, e * 0.4, turn, 0.02, 6);
    }
    return art;
  };
  // A bamboo cane from a to b, the kit's with its nodes twice as far apart, so a long rail or bar stays cheap.
  const bambooRun = (ax, ay, az, bx, by, bz, r, tone) => {
    const len = Math.hypot(bx - ax, by - ay, bz - az), geo = BL.hubModels.bamboo(0, 0, 0, 0, len / 2, 0, r, tone);
    for (let i = 1; i < geo.verts.length; i += 3) geo.verts[i] *= 2;
    return along(geo, ax, ay, az, bx - ax, by - ay, bz - az);
  };
  // A half log lying level from (ax, az) to (bx, bz), radius r, split along its axis with its flat face up at `y`: a
  // log as the kit turns one (bark swelling a little at its middle over chamfered ends, pale end grain) in eight
  // segments, everything above its axis pressed down onto it, so the round bark and the end grain stay under a face of
  // split wood streaked along the grain. A round part, for treads and decks.
  const SPLIT = ["#b8895a", "#a67a4c"].map(hexToRgb);
  const END_GRAIN = hexToRgb("#c9a06a");
  const halfLog = (ax, y, az, bx, bz, r, bark) => {
    const len = Math.hypot(bx - ax, bz - az), e = Math.min(r * 0.18, len * 0.2), grain = hexToRgb(tint(bark, 0.88));
    const geo = along(lathe({ profile: [[0, 0], [r * 0.84, 0], [r * 0.84, 0], [r, e], [r * 1.03, len / 2], [r, len - e], [r * 0.84, len], [r * 0.84, len], [0, len]], segments: 8, color: bark }), ax, 0, az, bx - ax, 0, bz - az), v = geo.verts;
    for (let i = 1; i < v.length; i += 3) v[i] = Math.min(0, v[i]);
    geo.faces.forEach((f, k) => {
      const band = Math.floor(k / 8);
      if (band === 0 || band === 7) f.color = END_GRAIN;
      else if (f.i.every((j) => v[j * 3 + 1] > -1e-6)) f.color = SPLIT[k % 2];
      else if (k % 2) f.color = grain;
    });
    return moved(geo, 0, y, 0);
  };
  // The side walls' trunks, [side, z at the foot]: one wherever a torch (`POST_TORCHES`) or a creeper stands on it,
  // none at a pitch or behind a machine, painting or poster, the back pair up through the mezzanine's deck between its
  // wall posts; each `BOWS` [how far its head leans along the wall, its bow, its thickness], so `trunkAt(k, y)` is the
  // middle of trunk k at height y. Then the roots arcing out of the rock that hold the swags between the trunks,
  // [side, z]. Every one keeps its bark off the walkers' side face (`SIDE_FACE` in the scene): trunks lean along the
  // wall, never out of it.
  const POSTS = [[-1, -22.4], [-1, -11.3], [-1, 2.3], [-1, -1.1], [1, -22.4], [1, -11.3], [1, -8.5], [1, -4.5], [1, -1.1]];
  const BOWS = [[0.3, 0.03, 0.18], [-0.24, 0.04, 0.17], [0.34, -0.03, 0.185], [-0.3, 0.025, 0.175], [-0.26, -0.04, 0.18], [0.32, 0.03, 0.185], [-0.2, -0.03, 0.17], [0.28, 0.04, 0.18], [-0.34, 0.03, 0.185]];
  const HOOKS = [[-1, -18.2], [-1, -14.6], [-1, -7.6], [-1, -4.2], [-1, 5.6], [1, -17.9], [1, -14.8], [1, 2.2], [1, 5.6]];
  const trunkAt = (k, y) => { const [s, z] = POSTS[k], [lean, bow] = BOWS[k], t = y / HALL.h; return [s * (HALL.halfW - 0.3), y, z + lean * t * t + bow * Math.sin(t * Math.PI)]; };
  // The side walls' vines: [side, z, lowest y] for each curtain (down to the palisade, or ending above the stairs,
  // the mezzanine's deck or a planter), [side, z, from y] for each trunk a vine climbs, [side, z] where leaves peek
  // over the palisade. Each keeps clear of the posters, zone signs, dart boards, speakers, paintings, the shy and the
  // hoops.
  const CURTAINS = [[-1, -11.9, 1.45], [-1, -16.4, 4.3], [-1, -20.3, 4.6], [1, -11.9, 1.45], [1, -17.1, 4.3]];
  const CREEPERS = [[-1, 2.3, 0.2], [1, -8.5, 0.2], [1, -1.1, 0.2], [-1, -22.4, MEZZ.y], [1, -22.4, MEZZ.y]];
  const PEEKS = [[-1, -19.6], [1, -19.6], [1, 0.45]];
  const fixtures = flat => {
    // Inlaid column bands at the gallery and gilt treads at either end of the deck.
    for (const [x, z] of MEZZ_POSTS) {
      for (const y of [0.42, 2.45]) flat.push(moved(torus(0.209, 0.025, x < 0 ? "#45ebcc" : "#ff9270", 0.8, 10, 4), x, y, z));
    }
    for (const side of [-1, 1]) {
      for (let j = 0; j < 4; j++) {
        const x = side * (6.45 + 2.2 * j);
        flat.push(box({ w: 1.7, h: 0.05, d: 0.06, color: side < 0 ? "#41dbcb" : "#ff8755", emissive: 0.8,
          offset: { x, y: MEZZ.y - 0.19, z: MEZZ.z1 + 0.05 } }));
      }
    }
    // In the hung mammoth's shadow, a halo of hammered metal and alternating
    // crystals silhouettes the jackpot. Leave both the pointer and the payouts clear.
    const wheel = LAYOUT.wheel;
    for (let i = 0; i < 40; i++) {
      const a = i * Math.PI / 20;
      const tick = box({ w: i % 2 ? 0.04 : 0.08, h: i % 2 ? 0.14 : 0.31, d: 0.08,
        color: i % 2 ? "#38e5c3" : "#ffbf48", emissive: 0.94 });
      flat.push(moved(turnedZ(tick, a), wheel.x - Math.sin(a) * 1.94, wheel.y + Math.cos(a) * 1.94, wheel.z - 0.38));
    }
    flat.push(moved(turnedX(torus(1.89, 0.044, "#ba6e3d", 0.25, 40, 4), Math.PI/2), wheel.x, wheel.y, wheel.z - 0.4));
    // Each shop gets its own string of lights under the eaves.
    for (const [x, y, z, w, ink] of [[-14.9, 2.12, 3.42, 4.8, "#4deccb"], [-7.2, 2.04, 3.94, 4.36, "#ffc769"]]) {
      flat.push(box({ w, h: 0.045, d: 0.04, color: ink, emissive: 0.85, offset: { x, y, z } }));
      for (let i = -5; i <= 5; i++) {
        const bulb = lathe({ profile: [[0,-0.155],[0.075,-0.06],[0.046,0],[0,0]], segments: 6,
          color: i % 2 ? ink : BONE, emissive: 0.86 });
        flat.push(moved(bulb, x + w * i / 11, y, z), moved(Art.shopLamp(), x + w * i / 11, y, z));
      }
    }
  };
  const festival = (flat) => {
    const jade = "#38e5c3", coral = "#ff6351", gold = "#ffc051", ivory = "#fff0ba";
    const colours = [jade, gold, coral, ivory];
    const banner = (label, x, y, z, w, h, ink) => {
      const panel = geometry(), edge = w / 2, H = h / 2;
      const size = Math.min(h * 0.5, (w - 0.7) / brushWidth(label, 1));
      daubPoly(panel, [[-edge, H], [edge, H], [edge - 0.09, -H], [-edge + 0.09, -H]], "#182039", 0.12);
      for (const s of [-1, 1]) {
        const u = s * (edge - 0.17);
        daubDot(panel, u, 0, 0.105, 0.18 * h, gold, 0.95, 0, 0.016, 4);
        daubStroke(panel, [[-edge + 0.08, s * (H - 0.055)], [edge - 0.08, s * (H - 0.055)]], 0.046, ink, 0.95, 0.014);
      }
      brushWord(panel, label, 0, -0.028, size, size * 0.2, "#874120", 0.4, 0.025);
      brushWord(panel, label, 0, 0.018, size, size * 0.15, ivory, 1, 0.034);
      const rod = (s) => beam(-edge - 0.08, s * H, 0, edge + 0.08, s * H, 0, 0.065, TIMBER_LT);
      flat.push(moved(merge(panel, rod(-1), rod(1), Art.badge(edge, H, false), Art.trim(edge, H, 0.05, h * 0.72),
        bevelBox({ w, h, d: 0.16, color: "#392639", bevel: 0.05, offset: { z: -0.09 } })), x, y, z));
    };
    // Both wings sit on the wheel's fixed yoke, at the depth of its rim. The back of the
    // assembly faces the mezzanine, where the crossbars and diagonal braces are visible.
    const W = LAYOUT.wheel;
    for (const s of [-1, 1]) {
      const ink = s < 0 ? jade : coral;
      banner(s < 0 ? "OOGA" : "ARCADE", W.x + s * 3.64, W.y, W.z - 0.09, 2.84, 0.97, ink);
      for (const dy of [-0.31, 0.31]) {
        flat.push(beam(W.x + s * 1.6, W.y + dy, W.z - 0.31, W.x + s * 4.99, W.y + dy, W.z - 0.31, 0.116, TIMBER));
        for (const u of [2.36, 4.92]) flat.push(moved(ball(0.067, "#cc9147", 7), W.x + s * u, W.y + dy, W.z - 0.421));
      }
      flat.push(beam(W.x + s * 2.34, W.y - 0.31, W.z - 0.4, W.x + s * 4.93, W.y + 0.31, W.z - 0.4, 0.074, TIMBER_LT));
      // Mark the two stair landings on the rail, outboard of the cabinet row.
      banner("RETRO", s * 13.64, MEZZ.y + 0.59, MEZZ.z1 + 0.13, 2.04, 0.55, ink);
      for (const dx of [-0.77, 0.77]) {
        const x = s * 13.64 + dx;
        flat.push(beam(x, MEZZ.y + 0.43, MEZZ.z1, x, MEZZ.y + 1.04, MEZZ.z1 - 0.1, 0.042, TIMBER));
      }
    }
    // Lashed strings of glowing seed pods and notched pennants. The middle stays
    // open for the jackpot and the carved skull, even from the mezzanine.
    for (const s of [-1, 1]) for (const z of [-6, -15.5, 2]) {
      // Keep the record board's entire face clear from the entrance and stage.
      const start = z > 0 ? 2 : z === -6 && s < 0 ? 9.3 : 5.6, n = 19;
      const point = t => [s * (start + (17.9 - start) * t), 8.15 - 1.42 * Math.sin(t * Math.PI), z - 1.8 * t];
      flat.push(beam(...point(0), s * start, HALL.h, z, 0.035, ROPE));
      for (let i = 0; i < n; i++) {
        const a = point(i / n), b = point((i + 1) / n), [x, y, depth] = point((i + 0.5) / n);
        const ink = colours[(i + (s > 0 ? 2 : 0)) % 4];
        flat.push(beam(...a, ...b, 0.035, ROPE));
        if (i % 2) {
          const flag = prism([[-0.24, 0], [0, -0.68], [0.24, 0]], 0.028, ink);
          flat.push(moved(glowing(flag, 0.48), x, y, depth),beam(x,y,depth,x,y-0.32,depth,0.024,ROPE));
        } else {
          flat.push(moved(torus(0.143,0.018,"#723733",0,7,3),x,y-0.2,depth));
          flat.push(moved(lathe({ profile: [[0, -0.41], [0.16, -0.2], [0.1, -0.07], [0, 0]], segments: 6, color: ink, emissive: 1 }), x, y, depth));
        }
      }
    }
  };
  const hall = BL.models.cachedSteps(function* (slice = null) {
    const rand = mulberry32(3303), timber = [], OUT = HALL.front + HALL.exit;
    const W = HALL.halfW * 2, D = HALL.front - HALL.back, WAIN = 1.3;
    // The packed earth, on out through the tunnel. Its painted skins are drawn on the xy plane (y there is -z in the
    // hall) and `laid` flat `y` up: darker earth in big soft patches, each tone its own height, more sand and grit
    // where no flagstones cover it, a scatter of pebbles there, and a teal glow under each cluster of mushrooms or
    // crystals, all under the flagstones' feet.
    const parts = [
      box({ w: W, h: 0.1, d: D, color: EARTH[0], emissive: 0.03, offset: { y: -0.05, z: (HALL.front + HALL.back) / 2 } }),
      box({ w: HALL.door * 2 + 1, h: 0.1, d: OUT - HALL.front, color: EARTH[0], emissive: 0.03, offset: { y: -0.05, z: (HALL.front + OUT) / 2 } })
    ];
    const laid = (g, y) => parts.push(moved(turnedX(g, -Math.PI / 2), 0, y, 0));
    const onWalk = (x, z) => WALKS.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
    const frand = mulberry32(3310), soil = geometry(), grit = geometry(), pebbles = geometry();
    const blot = (x, y, r, color, z) => {
      const pts = [];
      for (let j = 0; j < 11; j++) { const t = j / 11 * Math.PI * 2; pts.push([x + Math.cos(t) * r * (0.8 + frand() * 0.2), y + Math.sin(t) * r * (0.6 + frand() * 0.15)]); }
      daubPoly(soil, pts, color, 0.03, z);
    };
    for (let k = 0; k < 42; k++) { yield* pause(slice); blot((frand() - 0.5) * (W - 1.5), -(HALL.back + 0.8 + frand() * (D - 1.6)), 0.9 + frand() * 1.5, EARTH[1 + k % 3], 0.0008 * (1 + k % 3)); }
    for (let k = 0, n = 0; k < 80 && n < 24; k++) { yield* pause(slice);
      const x = (frand() - 0.5) * (W - 2), z = HALL.back + 1 + frand() * (D - 2), r = 0.5 + frand() * 0.9;
      if (onWalk(x, z) || Math.hypot(x - STAGE.x, z - STAGE.z) < STAGE.r + 2.3) continue;
      blot(x, -z, r, SAND[n % 2], 0.0031 + (n % 2) * 0.0006);
      n++;
    }
    for (let k = 0; k < 930; k++) { yield* pause(slice);
      const x = (frand() - 0.5) * (W - 0.6), z = HALL.back + 0.3 + frand() * (D - 0.6), r = 0.025 + frand() * 0.045, a = frand() * 6.3;
      if (onWalk(x, z)) continue;
      daubPoly(grit, [0, 2.1, 4.2].map((t) => [x + Math.cos(a + t) * r, -z + Math.sin(a + t) * r]), k % 3 ? "#9c8060" : "#3c2a1c", 0.03, 0.0048);
    }
    for (let k = 0, n = 0; k < 210 && n < 72; k++) { yield* pause(slice);
      const x = (frand() - 0.5) * (W - 1.4), z = HALL.back + 0.7 + frand() * (D - 1.4), r = 0.06 + frand() * 0.1, a = frand() * 6.3;
      if (onWalk(x, z) || Math.hypot(x - STAGE.x, z - STAGE.z) < STAGE.r + 2.4) continue;
      flagstone(pebbles, Array.from({ length: 6 }, (_, j) => [x + Math.cos(a + j * 1.05) * r * (0.85 + frand() * 0.15), z + Math.sin(a + j * 1.05) * r * (0.7 + frand() * 0.15)]), FLAGS[n % 4], 0.012 + r * 0.12);
      n++;
    }
    parts.push(pebbles);
    for (const [wall, s, what] of FOOT) { yield* pause(slice); if (/shroom|crystal/.test(what)) {
      const [x, , z] = onWall(wall, s, 0, 0.3), { r } = WALLS[wall];
      daubDot(grit, x, -z, 0.3 + Math.abs(r[0]) * 0.35, 0.3 + Math.abs(r[2]) * 0.35, "#2e6e66", 0.25, 0, 0.0043, 12);
    } }
    laid(soil, 0);
    laid(grit, 0);
    // The flagstones: seeds on a jittered grid wherever a walk runs, two courses round the stage cut at its foot by
    // unseen seeds under it, and unseen seeds round the medallion and the jackpot wheel's footing so the paving stops
    // at their kerbs. About one stone in five carries a mark, but no coconut lies where the skee-ball lanes' or the air
    // hockey tables' players look (`VIEWS`: [frame, the eye's z and the far z in it, as the games' cameras see the
    // floor]).
    const prand = mulberry32(3320), seeds = [], stones = geometry(), marks = geometry();
    const fx = LAYOUT.wheel.x, fz = LAYOUT.wheel.z + WHEEL_FOOT.z, offFoot = (x, z) => Math.hypot(x - fx, z - fz) > WHEEL_FOOT.r + 0.35;
    const VIEWS = [...LAYOUT.skee.map((p) => [p, 2.3, -16]), ...LAYOUT.frames.hockey.map((p) => [p, 0.55, -8])];
    const inView = (x, z) => VIEWS.some(([p, eye, far]) => {
      const dx = x - p.x, dz = z - p.z, c = Math.cos(p.turn), s = Math.sin(p.turn), lx = dx * c - dz * s, lz = dx * s + dz * c;
      return lz < eye && lz > far && Math.abs(lx) < eye - lz + 0.8;
    });
    for (let z = HALL.back + 0.5; z < OUT; z += 1.1) { for (let x = -HALL.halfW + 0.5; x < HALL.halfW; x += 1.1) {
      const sx = x + (prand() - 0.5) * 0.5, sz = z + (prand() - 0.5) * 0.5;
      if (onWalk(sx, sz) && Math.hypot(sx - STAGE.x, sz - STAGE.z) > STAGE.r + 2.5 && Math.hypot(sx, sz - MEDALLION.z) > MEDALLION.r + 0.45 && offFoot(sx, sz)) seeds.push([sx, sz, true]);
    } }
    for (const [r, n, real] of [[STAGE.r - 0.45, 30, false], [STAGE.r + 0.6, 30, true], [STAGE.r + 1.7, 37, true]]) { for (let k = 0; k < n; k++) {
      const a = (k + (real ? (prand() - 0.5) * 0.3 : 0)) / n * Math.PI * 2, x = STAGE.x + Math.cos(a) * r, z = STAGE.z + Math.sin(a) * r;
      seeds.push([x, z, real && offFoot(x, z)]);
    } }
    for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; seeds.push([Math.cos(a) * (MEDALLION.r - 0.42), MEDALLION.z + Math.sin(a) * (MEDALLION.r - 0.42), false]); }
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; seeds.push([fx + Math.cos(a) * (WHEEL_FOOT.r - 0.3), fz + Math.sin(a) * (WHEEL_FOOT.r - 0.3), false]); }
    yield* pause(slice);
    paving(seeds, 0.78).forEach(({ poly, x, z, r }, k) => {
      flagstone(stones, poly, FLAGS[Math.floor(prand() * FLAGS.length)], FLAG_Y);
      if (k % 4 === 0 && r > 0.23) {
        const tip = poly[0], dx = (tip[0] - x) * 0.56, dz = (tip[1] - z) * 0.56;
        // Two low metal staples bridge the broken flag. Align them across its own seam.
        const t = Math.atan2(dz, dx);
        for (const u of [0.48, 0.83]) {
          const px = x + dx * u + 0.02, pz = z + dz * u;
          parts.push(moved(turnedY(box({ w: 0.024, h: 0.012, d: 0.142, color: "#b98651" }), -t), px, FLAG_Y + 0.003, pz));
        }
        daubStroke(marks, [[x+dx,-z-dz],[x+dx*0.53+0.046,-z-dz*0.74],[x+dx*0.27,-z-dz*0.27]],0.027,"#322336",0.15);
        daubStroke(marks, [[x+dx*0.51,-z-dz*0.76],[x+dx-0.085,-z-dz+0.115]],0.013,"#c39472",0.17);
      }
      if (prand() < 0.22 && (k % SCRAWLS.length !== 4 || !inView(x, z))) SCRAWLS[k % SCRAWLS.length](marks, x, -z, r, (prand() - 0.5) * 1.2, 0.1);
    });
    laid(marks, FLAG_Y + 0.001);
    // The medallion: OOGA laid in river pebbles on a disc of packed earth, the carved signs' blocky letters a pebble to
    // each cell a fifth of a metre across, each pebble a rounded stone of seven to nine sides set a little off its
    // cell, turned its own way, a darker rim round its pale top, in bone and pale ochre; a few dark pebbles pressed
    // into the earth round them; and a kerb of eighteen bevelled stones round it all.
    const letters = Array.from({ length: 5 }, (_, row) => [..."OOGA"].map(ch => BL.hubModels.SIGN_GLYPHS[ch][row]).join("0"));
    const cols = letters[0].length, mid = (cols - 1) / 2;
    const MZ = MEDALLION.z, IN = MEDALLION.r - 0.28, CELL = 0.19 * 15 / cols, trand = mulberry32(3330), earth = geometry();
    const letter = (col, row) => col >= 0 && col < cols && row >= 0 && row < 5 && letters[row][col] === "1";
    const pebble = (x, z, r, tone, e) => {
      const n = 7 + Math.floor(trand() * 3), turn = trand() * 3, squash = 0.78 + trand() * 0.18;
      if(r>0.061) parts.push(moved(lathe({ profile:[[r*0.91,0],[r*0.71,0.014],[0,0.022]],segments:7,color:tone,emissive:e }),x,0.008,z));
      daubDot(earth, x, -z, r, r * squash, tint(tone, 0.68), e * 0.5, turn, 0.0012, n);
      daubDot(earth, x - r * 0.06, -z + r * 0.06, r * 0.8, r * squash * 0.78, tone, e, turn, 0.0024, n);
    };
    daubDot(earth, 0, -MZ, IN + 0.03, IN + 0.03, EARTH[3], 0.03, 0, 0, 36);
    for (let row = 0; row < 5; row++) { for (let col = 0; col < cols; col++) { if (letter(col, row)) {
      pebble((col - mid) * CELL + (trand() - 0.5) * 0.04, MZ + (row - 2) * CELL + (trand() - 0.5) * 0.04, (0.088 + trand() * 0.018) * 15 / cols, trand() < 0.6 ? BONE : "#e8c890", 0.2);
    } } }
    for (let k = 0, n = 0; k < 120 && n < 26; k++) { yield* pause(slice);
      const a = trand() * Math.PI * 2, d = Math.sqrt(trand()) * (IN - 0.12), x = Math.cos(a) * d, z = Math.sin(a) * d, col = Math.round(x / CELL + mid), row = Math.round(z / CELL + 2);
      if ([-1, 0, 1].some((dc) => [-1, 0, 1].some((dr) => letter(col + dc, row + dr)))) continue;
      pebble(x, MZ + z, 0.035 + trand() * 0.025, FLAGS[3 - (n % 2) * 2], 0.03);
      n++;
    }
    laid(earth, 0.0046);
    for (let k = 0; k < 18; k++) { yield* pause(slice);
      const at2 = (t, r) => [Math.cos(t) * r, MZ + Math.sin(t) * r], a0 = (k + 0.03) / 18 * Math.PI * 2, a1 = (k + 0.97) / 18 * Math.PI * 2;
      flagstone(stones, [at2(a0, MEDALLION.r), at2((a0 + a1) / 2, MEDALLION.r), at2(a1, MEDALLION.r), at2(a1, IN + 0.04), at2(a0, IN + 0.04)], FLAGS[k % 2 ? 1 : 2], FLAG_Y + 0.001);
    }
    parts.push(stones);
    // The reed mats, woven in a twill: rows of reeds `ROW` wide along each mat, every row passing over two cross
    // strands and under the next two, a strand further along than the row before, so the weave runs in diagonals;
    // where a row dips under, the cross strands show over it. The rows in the three reed tones, the cross strands a
    // shade darker, a thin dark backing between them; a binding down each long side and a ragged fringe of loose ends.
    const mats = geometry(), mrand = mulberry32(3360), ROW = 0.1, PICK = 0.11;
    yield* pause(slice);
    MATS.forEach(([x0, x1, z0, z1], m) => {
      const long = x1 - x0 >= z1 - z0, P = (l, w) => long ? [l, -w] : [w, -l], [l0, l1, w0, w1] = long ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
      const band = (a, b, c, d, color, z) => daubPoly(mats, [P(a, c), P(b, c), P(b, d), P(a, d)], color, 0.03, z);
      band(l0, l1, w0, w1, "#6e5228", 0);
      const rows = Math.floor((w1 - w0 - 0.06) / ROW), cols = Math.floor((l1 - l0 - 0.02) / PICK), wa = (w0 + w1 - rows * ROW) / 2, la = (l0 + l1 - cols * PICK) / 2;
      for (let j = 0; j < rows; j++) {
        const w = wa + j * ROW, tone = REEDS[(j + m) % 3];
        for (let i = 0; i < cols; i++) {
          const l = la + i * PICK;
          const q = (i + j + m) % 4;
          if (q < 2) { if (q === 0 || i === 0) band(l + 0.006, la + Math.min(cols, i + 2 - q) * PICK - 0.006, w + 0.008, w + ROW - 0.008, tone, 0.001); }
          else band(l + 0.014, l + PICK - 0.014, w + 0.004, w + ROW - 0.004, tint(REEDS[(i + m) % 3], 0.86), 0.001);
        }
      }
      for (const w of [w0, w1 - 0.035]) band(l0, l1, w, w + 0.035, "#9a7a42", 0.002);
      for (const [l, s] of [[l0, -1], [l1, 1]]) for (let w = w0 + 0.04; w < w1 - 0.03; w += 0.04 + mrand() * 0.03) {
        const len = 0.05 + mrand() * 0.09, lean = (mrand() - 0.5) * 0.05, half = 0.012 + mrand() * 0.01;
        daubPoly(mats, [P(l + s * 0.01, w - half), P(l + s * len, w + lean), P(l + s * 0.01, w + half)], REEDS[Math.floor(mrand() * 3)], 0.03, 0.001);
      }
    });
    laid(mats, MAT_Y);
    // The hides, fur up along their turn: the leopard and the tiger from the hide kit, and the mammoth's pelt.
    yield* pause(slice);
    RUGS.forEach(([kind, x, z, L, Wd, turnA], k) => {
      const pelt = kind === "mammoth" ? mammothPelt(L, Wd, 3341) : hide(L, Wd, kind, 3342 + k);
      parts.push(moved(turnedY(turnedX(pelt, -Math.PI / 2), turnA), x, HIDE_Y, z));
    });
    // A trail of Ooga footprints in charcoal, in from the tunnel toward the medallion.
    const steps = geometry();
    for (let k = 0; k < 9; k++) { MARK.foot(steps, 0.45 + (k % 2 ? 0.17 : -0.17), k * 0.6 - 9.3, 0.3, k % 2 ? 0.08 : -0.08, EARTH_BLACK, 0); }
    laid(steps, FLAG_Y + 0.0015);
    // Turquoise and coral tesserae split at the entrance and follow the stage round to the deck.
    const trail = geometry();
    for (const s of [-1, 1]) {
      const ink = s < 0 ? "#42e6c5" : "#ff7755";
      const tile = (x, y, a, i) => {
        const u = Math.cos(a), v = Math.sin(a);
        const p = (r, t) => [x + u * r - v * t, y + v * r + u * t];
        daubPoly(trail, [p(0, 0.23), p(-0.09, 0), p(0, -0.23), p(0.09, 0)], i % 4 ? ink : "#ffce65", 0.83);
        daubStroke(trail, [p(0.21, -0.26), p(0.21, 0.26)], 0.045, ink, 0.56);
        if(i%3===0) for(const side of [-1,1]) {
          const [px,py]=p(-0.14,side*0.16),[qx,qy]=p(-0.03,0);
          parts.push(beam(px,0.021,-py,qx,0.021,-qy,0.024,"#eca048"));
        }
      };
      for (let i = 0; i < 9; i++) tile(s * 2.24, -5.4 + 0.59 * i, s < 0 ? Math.PI : 0, i);
      for (let i = 0; i < 24; i++) {
        const a = -1.18 + 0.105 * i;
        tile(s * 5.75 * Math.cos(a), -STAGE.z + 5.75 * Math.sin(a), s < 0 ? Math.PI - a : a, i);
      }
      for (let i = 0; i < 14; i++) tile(s * (6.2 + 0.62 * i), 11.2, Math.PI / 2, i);
    }
    // An inlaid sun dial around the river-stone lettering, plus a paired stitch
    // across the short ends of each woven mat. Stay above the fringe and below feet.
    for (let i = 0; i < 48; i++) {
      const a = i * Math.PI / 24, r = MEDALLION.r - 0.1;
      daubDot(trail, Math.cos(a) * r, -MEDALLION.z + Math.sin(a) * r, i % 4 ? 0.042 : 0.096, 0.06,
        i % 4 ? "#ffdb7a" : "#50e6c5", 0.75, a, 0, 4);
    }
    for (const [x0, x1, z0, z1] of MATS) {
      for (const x of [x0 + 0.095, x1 - 0.095]) {
        for (let z = z0 + 0.1; z < z1 - 0.06; z += 0.15)
          daubDot(trail, x, -z, 0.055, 0.048, x < 0 ? "#46d6b1" : "#ff774d", 0.53, 0, 0.001, 4);
      }
    }
    laid(trail, FLAG_Y + 0.004);
    yield* pause(slice);
    Art.flooring(parts, MATS);
    const floor = merge(...parts);
    // The walls, then the ceiling: rock cells a metre square laid in blocks of one, two, four or six (bigger
    // overhead), each set back up to a fifth of a metre, turned and tipped a little and bulging at its middle, none
    // standing further into the hall than the back wall's walkers stop (`BACK_FACE` in the scene); one flush block of
    // one tone under each painting, and nothing where the doorway or the haunted hallway's mouth (`HAUNT`) opens. The front and back walls' end blocks run on
    // into the corners. `relief` keeps how far the rock stands into the hall at each cell's middle, so what grows on
    // it hugs it. Then the paintings, each drawn round its panel's middle and stood on its wall a hair proud of it.
    const crag = geometry(), relief = new Map(), cellOf = (wall, s, y) => `${wall}${Math.floor(s)}:${Math.floor(y)}`, reliefAt = (wall, s, y) => relief.get(cellOf(wall, s, y)) || 0;
    for (const wall of ["B", "F", "L", "R"]) { yield* pause(slice);
      const { r, n } = WALLS[wall], side = wall === "L" || wall === "R", s0 = side ? HALL.back : -HALL.halfW, cols = side ? D : W;
      const painted = (i, j) => PAINTINGS.some(([w, a0, a1, y0, y1]) => w === wall && s0 + i + 0.5 > a0 && s0 + i + 0.5 < a1 && j + 0.5 > y0 && j + 0.5 < y1);
      const door = (i, j) => wall === "F" && Math.abs(s0 + i + 0.5) < HALL.door && j < HALL.doorH
        || wall === "R" && s0 + i + 0.5 > HAUNT.z0 && s0 + i + 0.5 < HAUNT.z1 && j + 0.5 > HAUNT.y && j + 0.5 < HAUNT.y + HAUNT.h;
      layBlocks(cols, HALL.h, WALL_BLOCKS, rand, (i, j) => !painted(i, j) && !door(i, j), (i, j, w, h) => {
        const out = -rand() * 0.22, bulge = Math.min(w, h) > 1 ? 0.14 : 0.1, c = 0.18, turn = (rand() - 0.5) * 0.08, cs = Math.cos(turn), sn = Math.sin(turn), ta = (rand() - 0.5) * 0.08, tb = (rand() - 0.5) * 0.08;
        const ends = side ? 0 : (i ? 0 : -0.35) + (i + w < cols ? 0 : 0.35);
        // A block across Block Frenzy's mouth is baked aside (`blockHall` lays the rock round the mouth), drawing the same numbers.
        const into = wall === "B" && s0 + i < BLOCK_HALL.x1 + 0.3 && s0 + i + w > BLOCK_HALL.x0 - 0.3 && j < BLOCK_HALL.y + BLOCK_HALL.h && j + h > BLOCK_HALL.y;
        stone(into ? geometry() : crag, onWall(wall, s0 + i + w / 2 + ends / 2, j + h / 2, out), r.map((v, k) => v * cs + UP[k] * sn + n[k] * ta), UP.map((v, k) => v * cs - r[k] * sn + n[k] * tb), n, w + Math.abs(ends) + LAP, h + LAP, 0.9, c, bulge, STONE[Math.floor(rand() * 3)]);
        for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) {
          const du = Math.abs(a + 0.5 - w / 2) / (w / 2 - c), dv = Math.abs(b + 0.5 - h / 2) / (h / 2 - c);
          relief.set(cellOf(wall, s0 + i + a, j + b), out + 0.04 + bulge * Math.max(0, 1 - Math.max(du, dv)));
        }
      });
    }
    // Paint on rock catches the firelight rather than giving it: the earth colours glow a little, chalk least, the
    // mammoth hunt (the first, the hero) a little more, and every fill is worn thin in patches (`speckle`).
    const flat = [], chalk = hexToRgb(EARTH_CHALK).join();
    yield* pause(slice);
    PAINTINGS.forEach(([wall, a0, a1, y0, y1, paint], i) => {
      const art = geometry(), { r, n } = WALLS[wall], e = i ? 0.35 : 0.47;
      stone(crag, onWall(wall, (a0 + a1) / 2, (y0 + y1) / 2, 0), r, UP, n, a1 - a0, y1 - y0, 0.9, 0.08, 0, "#362942");
      paint(art, e);
      flat.push(moved(turnedY(Art.frieze(i,a1-a0,y1-y0),TO_WALL[wall]),...onWall(wall,(a0+a1)/2,(y0+y1)/2,0.02)));
      // Pigment ground into the wall, with paired carved registration marks.
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const x = sx * ((a1 - a0) / 2 - 0.16), y = sy * ((y1 - y0) / 2 - 0.16);
        daubStroke(art, [[x - sx * 0.22, y], [x, y], [x, y - sy * 0.22]], 0.045, EARTH_OCHRE, 0.56, 0.013);
      }
      for (const f of art.faces) if (f.emissive && f.color.join() === chalk) f.emissive = Math.min(f.emissive, e * 0.75);
      speckle(art, a1 - a0, y1 - y0, mulberry32(707 + i), e);
      flat.push(moved(turnedY(art, TO_WALL[wall]), ...onWall(wall, (a0 + a1) / 2, (y0 + y1) / 2, 0.012)));
    });
    yield* pause(slice);
    layBlocks(W + 1, D + 1, CEILING_BLOCKS, rand, () => true, (i, j, w, h) => {
      const turn = (rand() - 0.5) * 0.1, cs = Math.cos(turn), sn = Math.sin(turn);
      stone(crag, [i + w / 2 - HALL.halfW - 0.5, HALL.h - rand() * 0.06, j + h / 2 + HALL.back - 0.5], [cs, (rand() - 0.5) * 0.06, sn], [-sn, (rand() - 0.5) * 0.06, cs], [0, -1, 0], w + LAP, h + LAP, 0.5, 0.22, 0.1 + rand() * 0.08, CEILING[Math.floor(rand() * 3)]);
    });
    // The trunks (`POSTS`): each a bark log from the floor up into the rock, tapering as it climbs and bowed along the
    // wall as `trunkAt` runs, bound in rope over the palisade, a stub or two of branch sawn off it well over head
    // height, clear of the torches' brackets; its fork into the rock is grown below.
    const J = BL.hubModels, stub = mulberry32(3306);
    yield* pause(slice);
    POSTS.forEach(([s], k) => {
      const r = BOWS[k][2], trunk = J.log(0, -0.02, 0, 0, HALL.h + 0.05, 0, r, "#4c2831"), v = trunk.verts, [lx, , lz] = trunkAt(k, 1.66);
      for (let i = 0; i < v.length; i += 3) {
        const [x0, , z0] = trunkAt(k, v[i + 1]), f = 1 - 0.2 * Math.max(0, v[i + 1]) / HALL.h;
        v[i] = x0 + v[i] * f;
        v[i + 2] = z0 + v[i + 2] * f;
      }
      timber.push(trunk, J.lashing(lx, 1.66, lz, 0, 1, 0, r));
      for (let j = 0; j <= k % 2; j++) {
        const y = 4.4 + j * 1.9 + stub() * 1.1, [x, , z] = trunkAt(k, y), dz = (stub() - 0.5) * 1.2, l = 0.3 + stub() * 0.14;
        timber.push(J.log(x, y, z, x - s * l * 0.8, y + l * 0.55, z + dz * l, 0.07, "#4c2831"));
      }
    });
    const block = (x, y, z, w, d) => flat.push(box({ w, h: 1, d, color: STONE[Math.floor(rand() * 3)], offset: { x, y: y + 0.5, z } }));
    // The way out: a short rock tunnel past the doorway, two timber sets across it (bark log posts under a log lintel
    // bound to them with rope), the flagstones on under them, and the jungle outside at its far end.
    for (let z = HALL.front + 0.5; z < HALL.front + 1; z++) {
      for (let y = 0; y < HALL.doorH + 1; y++) { for (const s of [-1, 1]) { block(s * (HALL.door + 0.5), y, z, 1, 1); } }
      block(0, HALL.doorH, z, HALL.door * 2, 1);
    }
    for (const z of [HALL.front + 0.8]) {
      for (const s of [-1, 1]) {
        timber.push(J.log(s * (HALL.door - 0.19), -0.02, z, s * (HALL.door - 0.17), HALL.doorH - 0.1, z, 0.16, "#4c2831"));
        timber.push(J.lashing(s * (HALL.door - 0.18), HALL.doorH - 0.4, z, 0, 1, 0, 0.16), J.lashing(s * (HALL.door - 0.18), HALL.doorH - 0.145, z, 1, 0, 0, 0.17));
      }
      timber.push(J.log(-HALL.door - 0.35, HALL.doorH - 0.13, z, HALL.door + 0.35, HALL.doorH - 0.16, z, 0.17, "#482938"));
    }
    // The jungle out past the tunnel, painted as the day looks from inside the cave: a warm sky paling down to the
    // glow over the horizon in bands, a far line of treetops, a palm leaning in from one side with its fronds hanging
    // and big leaves at the foot of the view, all dark against the light. Drawn on the xy plane, turned to face the
    // hall at the tunnel's end.
    const view = geometry(), vw = 2.5, vh = 3, SKY = ["#e6cf98", "#f7e0aa", "#f0d6a0", "#e2cc9c", "#d0c49c", "#bab89a"];
    SKY.forEach((c, k) => daubPoly(view, [[-vw, vh * k / 6], [vw, vh * k / 6], [vw, vh * (k + 1) / 6], [-vw, vh * (k + 1) / 6]], c, 0.8 - k * 0.05));
    daubPoly(view, [[-vw, 0], [vw, 0], [vw, 0.95], [-vw, 0.95]], "#4e6238", 0.3, 0.01);
    for (let k = 0; k < 9; k++) { daubDot(view, -vw + k * vw / 4 + ((k * 7) % 3 - 1) * 0.12, 0.95 + (k % 3) * 0.08, 0.34 + (k * 5 % 4) * 0.06, 0.26 + (k * 3 % 4) * 0.05, k % 2 ? "#4e6238" : "#456034", 0.3, 0, 0.01, 12); }
    const palm = (x, lean, h, s) => {
      const top = [x + lean, h];
      daubTaper(view, Array.from({ length: 7 }, (_, k) => { const t = k / 6; return [x + lean * t * t, h * t]; }), (t) => (0.2 - 0.08 * t) * s, "#35291c", 0.18, 0.02);
      for (let k = 0; k < 7; k++) {
        const a = -0.4 + k * 0.62 + (k % 2) * 0.12, len = (0.95 + (k % 3) * 0.2) * s, pts = [];
        for (let j = 0; j <= 6; j++) { const t = j / 6; pts.push([top[0] + Math.cos(a) * len * t, top[1] + Math.sin(a) * len * t * 0.5 - len * 0.55 * t * t]); }
        daubTaper(view, pts, (t) => 0.2 * s * Math.sin(Math.PI * Math.min(1, t * 1.1)) ** 0.7, k % 2 ? "#243c1c" : "#2c4620", 0.2, 0.025 + k * 0.0005);
      }
    };
    palm(1.5, -0.8, 3.05, 1);
    palm(-1.9, 0.35, 2.25, 0.7);
    for (const [x, a, len, w] of [[-2.6, 0.9, 1.5, 0.42], [-2.2, 1.25, 1.1, 0.34], [2.6, 2.3, 1.4, 0.4], [2.1, 1.95, 1.0, 0.32], [0.3, 1.45, 0.8, 0.3]]) {
      const pts = Array.from({ length: 7 }, (_, j) => { const t = j / 6; return [x + Math.cos(a) * len * t, Math.sin(a) * len * t - len * 0.25 * t * t]; });
      daubTaper(view, pts, (t) => w * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.6, "#1e3218", 0.14, 0.03);
    }
    const outside = unshadowed(moved(turnedY(view, Math.PI), 0, 0, OUT - 0.02));
    // The jungle, grown into the timber's own mesh. The swags run `X` either side of the hall's middle and `TIE` high
    // from anchor to anchor along each side wall, a trunk where it passes `TIE` or a root out of the rock (`HOOKS`),
    // dipping `SAG` of each span between them; a curtain starts on the swag above it and eases back to the wall as it
    // falls.
    const { withJungle, liana, sagPoints, sprig, garland, puff, flatInto } = BL.hubModels, leaf = mulberry32(3304), X = HALL.halfW - 0.55, TIE = HALL.h - 1.5, SAG = 0.22;
    const anchors = [-1, 1].map((s) => {
      const out = [], add = (z) => { const i = out.findIndex((q) => q > z); out.splice(i < 0 ? out.length : i, 0, z); };
      POSTS.forEach(([ps], k) => { if (ps === s) add(trunkAt(k, TIE)[2]); });
      for (const [hs, z] of HOOKS) if (hs === s) add(z);
      return out;
    });
    const swagAt = (s, z) => {
      const a = anchors[(s + 1) / 2];
      let k = 0;
      while (k < a.length - 2 && z > a[k + 1]) k++;
      const span = a[k + 1] - a[k];
      return TIE - Math.sin(Math.min(1, Math.max(0, (z - a[k]) / span)) * Math.PI) * SAG * span;
    };
    yield* pause(slice);
    Art.growth(flat, POSTS, trunkAt, HOOKS, CURTAINS, ROOTS, FOOT, onWall);
    yield* pause(slice);
    const timberJungle = withJungle(shaded(timber), (g) => {
      for (const s of [-1, 1]) {
        const a = anchors[(s + 1) / 2], swag = [];
        for (let k = 0; k + 1 < a.length; k++) swag.push(...sagPoints(s * X, TIE, a[k], s * X, TIE, a[k + 1], SAG * (a[k + 1] - a[k])).slice(k ? 1 : 0));
        garland(g, swag, { r: 0.045, every: 0.5, size: 0.3, droop: 0.65, out: [-s, 0, 0], rand: leaf });
      }
      // Each trunk forks at its head: a limb bends up and out from it into the ceiling's rock, away from its lean, and
      // a vine climbs from the swag up the limb, its leaves bunched where the limb goes into the rock.
      POSTS.forEach(([s], k) => {
        const [x0, y0, z0] = trunkAt(k, HALL.h - 2.5), zt = trunkAt(k, TIE)[2], fz = BOWS[k][0] > 0 ? -0.45 : 0.45;
        liana(g, [[x0, y0, z0], [s * (HALL.halfW - 0.75), HALL.h - 1.2, z0 + fz * 0.45], [s * (HALL.halfW - 1.35), HALL.h + 0.1, z0 + fz]], 0.12, 0.085, "#482938");
        liana(g, [[s * X, TIE, zt + 0.1], [s * (HALL.halfW - 0.95), TIE + 0.45, z0 + fz * 0.45 + 0.1], [s * (HALL.halfW - 1.3), HALL.h - 0.3, z0 + fz * 0.9 + 0.1]], 0.035, 0.025);
        sprig(g, s * (HALL.halfW - 1.3), HALL.h - 0.28, z0 + fz * 0.9 + 0.1, -s, -0.6, 0.3, 4, 0.34, leaf);
        sprig(g, s * X, TIE, zt + 0.1, -s * 0.5, -1, 0.2, 2, 0.3, leaf);
      });
      // The roots that hold the swags between the trunks, each arcing out of the side wall's rock above the swag and
      // down to it, leaves where it leaves the rock and where the swag hangs on it.
      for (const [s, z] of HOOKS) {
        liana(g, [[s * (HALL.halfW + 0.05), TIE + 1.1, z - 0.1], [s * (HALL.halfW - 0.2), TIE + 0.72, z - 0.02], [s * (HALL.halfW - 0.42), TIE + 0.28, z + 0.03], [s * X, TIE - 0.06, z]], 0.1, 0.045, "#7a5232");
        sprig(g, s * (HALL.halfW - 0.12), TIE + 0.95, z - 0.08, -s, 0.2, 0, 3, 0.26, leaf);
        sprig(g, s * X, TIE - 0.04, z, -s * 0.5, -1, 0.2, 2, 0.3, leaf);
      }
      // Each curtain is a long strand to its lowest point and a shorter one beside it ending in a leaf tip; one that
      // reaches the palisade has big leaves peeking over it at its foot.
      for (const [s, z, low] of CURTAINS) {
        for (const [dz, reach] of [[0, 1], [0.28, 0.5]]) {
          const top = swagAt(s, z + dz), bottom = top - (top - low) * reach, n = Math.max(2, Math.round((top - bottom) / 0.7)), pts = [];
          for (let k = 0; k <= n; k++) {
            const t = k / n;
            pts.push([s * (X + (HALL.halfW - 0.34 - X) * t), top - (top - bottom) * t, z + dz + Math.sin(t * 5 + z) * 0.08 * t]);
          }
          garland(g, pts, { r: 0.03, every: 0.6, size: 0.26, droop: 0.45, out: [-s, 0, 0], rand: leaf });
          if (reach < 1) sprig(g, ...pts[n], 0, -1, 0, 3, 0.3, leaf);
        }
        if (low < WAIN + 0.3) sprig(g, s * (HALL.halfW - 0.24), WAIN + 0.14, z, -s * 0.35, 1, 0, 3, 0.42, leaf);
      }
      for (const [s, z] of PEEKS) sprig(g, s * (HALL.halfW - 0.24), WAIN + 0.14, z, -s * 0.35, 1, 0, 3, 0.42, leaf);
      // A creeper swings across its trunk's face from side to side as it climbs to the swag, following the trunk's bow,
      // a pair of leaves every metre and a half above head height.
      for (const [s, z, from] of CREEPERS) {
        const t = POSTS.findIndex(([ps, pz]) => ps === s && pz === z), n = Math.round((TIE - from) / 0.3), pts = [], mid = [];
        for (let k = 0; k <= n; k++) {
          const a = Math.sin(k * 1.26) * 1.35, y = from + (TIE - from) * k / n, [cx, , cz] = trunkAt(t, y);
          pts.push([cx - s * Math.cos(a) * 0.26, y, cz + Math.sin(a) * 0.26]);
          mid.push(cz);
        }
        liana(g, pts, 0.035, 0.025);
        for (let k = 3; k < n; k += 5) if (pts[k][1] > 2.4) sprig(g, ...pts[k], -s, 0.4, pts[k][2] - mid[k], 2, 0.28, leaf);
      }
      // The fringe of leaves hanging from the doorway's first timber set.
      garland(g, sagPoints(0.1 - HALL.door, HALL.doorH - 0.3, HALL.front + 0.62, HALL.door - 0.1, HALL.doorH - 0.3, HALL.front + 0.62, 0.12), { r: 0.03, every: 0.3, size: 0.26, droop: 0.8, out: [0, 0, -1], rand: leaf });
      // The palisade: split logs stood side by side round the side and front walls' foot, bark to the hall and shaded
      // round, each cut square or slanting a little above or below `WAIN` with its pale end grain on top; two ropes
      // bind it.
      const vtx = (x, y, z, nx, ny, nz) => { g.verts.push(x, y, z); g.normals.push(nx, ny, nz); return g.verts.length / 3 - 1; };
      const BARK = ["#723733", "#482938", "#9a4a31"].map(hexToRgb), GRAIN = hexToRgb("#c9a06a"), cut = mulberry32(3305);
      const stake = (cx, cz, tx, tz, nx, nz) => {
        const r = 0.1 + cut() * 0.025, h = WAIN - 0.12 + cut() * 0.26, slant = (cut() - 0.5) * 0.14, color = BARK[Math.floor(cut() * 3)], ring = [];
        for (let k = 0; k <= 4; k++) {
          const a = (k / 4 - 0.5) * Math.PI, ox = nx * Math.cos(a) + tx * Math.sin(a), oz = nz * Math.cos(a) + tz * Math.sin(a);
          ring.push([cx + ox * r, cz + oz * r, ox, oz, h + Math.sin(a) * slant]);
        }
        const lo = ring.map(([x, z, ox, oz]) => vtx(x, 0, z, ox, 0, oz)), hi = ring.map(([x, z, ox, oz, y]) => vtx(x, y, z, ox, 0, oz));
        for (let k = 0; k < 4; k++) g.faces.push({ i: facing(g, [lo[k], lo[k + 1], hi[k + 1], hi[k]], [ring[k][2] + ring[k + 1][2], 0, ring[k][3] + ring[k + 1][3]]), color, emissive: 0 });
        g.faces.push({ i: facing(g, ring.map(([x, z, , , y]) => vtx(x, y, z, 0, 1, 0)), UP), color: GRAIN, emissive: 0 });
      };
      for (const s of [-1, 1]) {
        for (let z = HALL.back + 0.1; z < HALL.front - 0.05; z += 0.2) stake(s * (HALL.halfW - 0.12), z, 0, 1, -s, 0);
        for (let x = HALL.door + 0.15; x < HALL.halfW - 0.15; x += 0.2) stake(s * x, HALL.front - 0.12, 1, 0, 0, -1);
        for (const y of [0.34, 1.02]) {
          liana(g, [[s * (HALL.halfW - 0.245), y, HALL.back + 0.1], [s * (HALL.halfW - 0.245), y, HALL.front - 0.25]], 0.022, 0.022, "#c9a36a");
          liana(g, [[s * (HALL.door + 0.05), y, HALL.front - 0.245], [s * (HALL.halfW - 0.25), y, HALL.front - 0.245]], 0.022, 0.022, "#c9a36a");
        }
      }
      // Roots down the rock from the ceiling, wandering a little as they go, a side root off each twice.
      for (const [wall, s0, low, seed] of ROOTS) {
        const rr = mulberry32(seed * 131), top = HALL.h - 0.1, n = Math.max(3, Math.round((top - low) / 0.5)), pts = [], R = WALLS[wall].r;
        let off = 0;
        for (let k = 0; k <= n; k++) {
          off = Math.max(-0.2, Math.min(0.2, off + (rr() - 0.5) * 0.24));
          const y = top - (top - low) * k / n;
          pts.push(onWall(wall, s0 + off, y, reliefAt(wall, s0 + off, y) + 0.05 + rr() * 0.03));
        }
        liana(g, pts, 0.085, 0.02, "#7a5232");
        for (const k of [Math.round(n * 0.3), Math.round(n * 0.6)]) {
          const side = rr() < 0.5 ? -1 : 1, [x, y, z] = pts[k];
          liana(g, [[x, y, z], [x + R[0] * side * 0.28, y - 0.45, z + R[2] * side * 0.28], [x + R[0] * side * 0.46, y - 1, z + R[2] * side * 0.46]], 0.045, 0.014, "#7a5232");
        }
      }
      // At the rock's foot (`FOOT`): a fern of arching two-tone fronds with notched edges, leaning along the wall;
      // glowing teal mushrooms; a mossy boulder with teal and blue crystals growing out of it; and a cushion of moss on
      // the ground.
      const FERN = ["#2f6b2c", "#3f8a34", "#56a43f", "#74bd52"].map(hexToRgb), MOSS = ["#3f6a2a", "#4f7f34", "#62953e", "#78a94a"].map(hexToRgb);
      const GILL = hexToRgb("#0bad99"), RIM = hexToRgb("#83ffdc"), TIP = hexToRgb("#d8fffc"), grow = mulberry32(3350);
      const fern = (x, z, nx, nz, count, size) => {
        for (let k = 0; k < count; k++) {
          const side = (k / (count - 1) - 0.5) * 2.7 + (grow() - 0.5) * 0.25, cs = Math.cos(side), sn = Math.sin(side);
          const hx = -nz * sn + nx * cs, hz = nx * sn + nz * cs, L = size * (0.85 + grow() * 0.3), reach = L * (1 - 0.75 * cs);
          const ln = Math.hypot(hx * 0.3, 1), lx = hx * 0.3 / ln, ly = 1 / ln, lz = hz * 0.3 / ln, light = FERN[2 + (k & 1)], dark = FERN[1 + (k & 1)], mid = [], left = [], right = [];
          for (let i = 0; i <= 8; i++) {
            const t = i / 8, px = x + hx * reach * t, py = 0.03 + L * (1.45 * t - 1.1 * t * t), pz = z + hz * reach * t;
            const w = L * 0.22 * Math.pow(Math.sin(Math.PI * t), 0.8) * (i % 2 ? 1 : 0.55), drop = w * 0.3;
            mid.push(vtx(px, py, pz, lx, ly, lz));
            left.push(vtx(px - hz * w, py - drop, pz + hx * w, lx, ly, lz));
            right.push(vtx(px + hz * w, py - drop, pz - hx * w, lx, ly, lz));
          }
          for (let i = 0; i < 8; i++) {
            const a = [mid[i], left[i], left[i + 1], mid[i + 1]], b = [mid[i], mid[i + 1], right[i + 1], right[i]];
            g.faces.push({ i: a, color: light, emissive: 0 }, { i: a.slice().reverse(), color: light, emissive: 0 }, { i: b, color: dark, emissive: 0 }, { i: b.slice().reverse(), color: dark, emissive: 0 });
          }
        }
      };
      const shroom = (x, z, h, r, lx, lz) => {
        const cap = lathe({ profile: [[r * 0.2, h - r * 0.1], [r, h - r * 0.02], [r * 0.9, h + r * 0.34], [r * 0.56, h + r * 0.64], [0, h + r * 0.74]], segments: 8, color: "#46e6d2", emissive: 0.85 });
        cap.faces.forEach((f, k) => { if (k < 8) { f.color = GILL; f.emissive = 0.5; } else if (k < 16) f.color = RIM; });
        tuck(g, along(merge(turn([[r * 0.24, 0], [r * 0.18, h * 0.5], [r * 0.2, h - r * 0.06]], 6, "#d8efe0", 0.3), cap), x, 0, z, lx, 1, lz));
      };
      const crystal = (x, y, z, dx, dy, dz, len, r, tone) => {
        const c = lathe({ profile: [[r * 0.75, -0.08], [r, len * 0.7], [0, len]], segments: 6, color: tone, emissive: 0.75 });
        for (let k = 6; k < 12; k++) c.faces[k].color = TIP;
        flatInto(g, along(c, x, y, z, dx, dy, dz));
      };
      for (const [wall, s, what] of FOOT) {
        const { r, n } = WALLS[wall], logs = wall !== "B", out = logs ? 0.3 : 0.2, spot = (a, d) => onWall(wall, s + a, 0, out + d);
        if (what.includes("fern")) { const [x, , z] = spot(0, -0.04); fern(x, z, n[0], n[2], 7, 1); }
        // The hard ones keep within a third of a metre of the rock (the mushrooms' caps just over it, clear of the
        // palisade), where no walker's torso reaches.
        if (what.includes("shroom")) for (let k = 0; k < 4; k++) {
          const [x, , z] = spot((what.includes("fern") ? 0.45 : 0) + (k - 1.5) * 0.15 + (grow() - 0.5) * 0.06, grow() * 0.04 - 0.05);
          shroom(x, z, 0.12 + grow() * 0.26, 0.05 + grow() * 0.04, n[0] * 0.08 + r[0] * (grow() - 0.5) * 0.4, n[2] * 0.08 + r[2] * (grow() - 0.5) * 0.4);
        }
        if (what.includes("crystal")) {
          const boulder = turnedY(scaled(BL.hubModels.rock(0), 0.34), n[0] ? Math.PI / 2 : 0);
          let ext = 0;
          for (let i = 0; i < boulder.verts.length; i += 3) ext = Math.max(ext, boulder.verts[i] * n[0] + boulder.verts[i + 2] * n[2]);
          const [bx, , bz] = onWall(wall, s, 0, 0.34 - ext), foot = logs ? 0.25 : 0.34 - ext;
          tuck(g, moved(boulder, bx, 0, bz));
          for (let k = 0; k < 6; k++) {
            const t = (k / 5 - 0.5) * 1.8, [x, , z] = onWall(wall, s + Math.sin(t) * 0.1, 0, foot + Math.cos(t) * 0.03);
            crystal(x, 0.15, z, n[0] * 0.15 + r[0] * Math.sin(t) * 0.7, 1, n[2] * 0.15 + r[2] * Math.sin(t) * 0.7, 0.18 + grow() * 0.18, 0.03 + grow() * 0.02, k % 2 ? "#4fd8ff" : "#3fe6c8");
          }
        }
        if (what.includes("moss")) for (const [a, d, k] of [[0, 0, 1], [0.2, 0.06, 0.7]]) {
          const [x, , z] = spot(a - 0.45, d - 0.05);
          puff(g, x, 0.02, z, 0.2 * k, 0.11 * k, 0.2 * k, MOSS, grow, 3, 7);
        }
      }
    });
    festival(flat);
    fixtures(flat);
    return { floor, rock: shaded([crag], flat), timber: timberJungle, outside };
  });

  // ---- the haunted hallway --------------------------------------------------------------------------------
  // The way to the ghost hunt (`HAUNT`), cut into the right wall off the deck's end. Halloween in the Oogas' own hand:
  // cave paintings of ghosts, bats, skulls, jack-o'-lanterns and the hunt in chalk, ochre and charcoal; carved
  // pumpkins glowing along the walls' foot; bats asleep under the roof; cobwebs in its top corners; a timber set at
  // the mouth with a skull on each post; and before the end wall, a chalk ring of candles and skulls where the ghost
  // floats. Its torches burn with the hall's (`lanterns`).
  const PUMPKIN = ["#ff9426", "#ed4727"], CARVED = "#ffe078", SOCKET = "#211527", HAUNT_GLOW = "#7effdc";
  // A drawn piece stood in the hall: its x along `ex` and y along `ey` from `at`, facing `ex` × `ey`.
  const placed = (geo, ex, ey, at) => {
    const ez = [ex[1] * ey[2] - ex[2] * ey[1], ex[2] * ey[0] - ex[0] * ey[2], ex[0] * ey[1] - ex[1] * ey[0]], v = geo.verts;
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i], y = v[i + 1], z = v[i + 2];
      for (let k = 0; k < 3; k++) v[i + k] = at[k] + ex[k] * x + ey[k] * y + ez[k] * z;
    }
    return geo;
  };
  // The paint's Halloween marks, each `s` tall at (x, y) its foot, from convex pieces only: a ghost with its hem in
  // scallops (its eyes and mouth `eye`), a bat with its wings spread, a jack-o'-lantern, a skull, a pair of crossed
  // bones and a crescent moon cut from the panel's own stone `bg`; and the ghost hunt's enemies: the fiat dollar, the
  // giant spider seen head on, a gorilla leaping, a skeleton crawling on its arms with green fire in its sockets, the
  // Halving Hourglass's tower and the Lightning Network's bolt.
  const SPOOKY = {
    ghost: (g, x, y, s, color, e, z = 0, eye = EARTH_BLACK) => {
      daubDot(g, x, y + 0.62 * s, 0.32 * s, 0.32 * s, color, e, 0, z, 14);
      daubPoly(g, [[x - 0.32 * s, y + 0.16 * s], [x + 0.32 * s, y + 0.16 * s], [x + 0.32 * s, y + 0.62 * s], [x - 0.32 * s, y + 0.62 * s]], color, e, z);
      for (const u of [-0.213, 0, 0.213]) daubDot(g, x + u * s, y + 0.16 * s, 0.107 * s, 0.14 * s, color, e, 0, z, 10);
      for (const u of [-0.11, 0.11]) daubDot(g, x + u * s, y + 0.66 * s, 0.055 * s, 0.085 * s, eye, e * 0.3, 0, z + 0.004, 8);
      return daubDot(g, x, y + 0.42 * s, 0.065 * s, 0.095 * s, eye, e * 0.3, 0, z + 0.004, 8);
    },
    dollar: (g, x, y, s, color, e, z = 0) => {
      const arc = (cx, cy, a0, a1) => Array.from({ length: 10 }, (_, k) => { const a = a0 + (a1 - a0) * k / 9; return [x + (cx + Math.cos(a) * 0.2) * s, y + (cy + Math.sin(a) * 0.2) * s]; });
      daubStroke(g, arc(0, 0.22, 0.35, Math.PI * 1.5), 0.07 * s, color, e, z);
      daubStroke(g, arc(0, -0.18, Math.PI * 0.5, -Math.PI * 1.15), 0.07 * s, color, e, z);
      return daubStroke(g, [[x, y - 0.5 * s], [x, y + 0.52 * s]], 0.05 * s, color, e, z + 0.002);
    },
    spider: (g, x, y, s, body, stripe, e, z = 0) => {
      for (let i = 0; i < 4; i++) for (const f of [-1, 1]) {
        daubStroke(g, [[x + f * 0.1 * s, y + 0.3 * s], [x + f * (0.32 + i * 0.13) * s, y + (0.68 + i * 0.05) * s], [x + f * (0.42 + i * 0.2) * s, y]], 0.045 * s, tint(body, 0.7), e, z);
      }
      daubDot(g, x, y + 0.55 * s, 0.36 * s, 0.3 * s, body, e, 0, z + 0.002, 14);
      for (const [v, w] of [[0.45, 0.28], [0.57, 0.33], [0.69, 0.26]]) daubStroke(g, [[x - w * s, y + v * s], [x + w * s, y + v * s]], 0.045 * s, stripe, e, z + 0.004);
      daubDot(g, x, y + 0.28 * s, 0.19 * s, 0.15 * s, tint(body, 0.85), e, 0, z + 0.006, 12);
      for (const [u, v] of [[-0.08, 0.32], [0.08, 0.32], [-0.04, 0.27], [0.04, 0.27]]) daubDot(g, x + u * s, y + v * s, 0.025 * s, 0.025 * s, HAUNT_GLOW, 0.9, 0, z + 0.008, 6);
      return g;
    },
    gorilla: (g, x, y, s, color, e, z = 0) => {
      for (const f of [-1, 1]) {
        daubStroke(g, [[x + f * 0.14 * s, y + 0.3 * s], [x + f * 0.32 * s, y + 0.16 * s], [x + f * 0.3 * s, y]], 0.13 * s, color, e, z);
        daubStroke(g, [[x + f * 0.24 * s, y + 0.78 * s], [x + f * 0.5 * s, y + 0.98 * s], [x + f * 0.55 * s, y + 1.22 * s]], 0.13 * s, color, e, z);
        daubDot(g, x + f * 0.55 * s, y + 1.26 * s, 0.1 * s, 0.1 * s, color, e, 0, z, 10);
      }
      daubDot(g, x, y + 0.56 * s, 0.32 * s, 0.36 * s, color, e, 0, z + 0.002, 14);
      daubDot(g, x, y + 0.53 * s, 0.17 * s, 0.22 * s, tint(color, 1.45), e, 0, z + 0.004, 12);
      daubDot(g, x, y + 0.98 * s, 0.18 * s, 0.17 * s, color, e, 0, z + 0.002, 12);
      daubStroke(g, [[x - 0.13 * s, y + 1.04 * s], [x + 0.13 * s, y + 1.04 * s]], 0.045 * s, tint(color, 0.55), e, z + 0.004);
      for (const f of [-1, 1]) daubDot(g, x + f * 0.065 * s, y + 0.99 * s, 0.025 * s, 0.025 * s, EARTH_BLACK, 0, 0, z + 0.006, 6);
      return daubDot(g, x, y + 0.9 * s, 0.07 * s, 0.04 * s, EARTH_BLACK, 0, 0, z + 0.006, 8);
    },
    skeleton: (g, x, y, s, e, z = 0) => {
      const at = (u, v) => [x + u * s, y + v * s], bone = (pts, w) => daubStroke(g, pts.map(([u, v]) => at(u, v)), w * s, EARTH_CHALK, e, z);
      bone([[0.38, 0.34], [0, 0.22], [-0.45, 0.1], [-0.8, 0.02]], 0.045);
      for (let k = 0; k < 4; k++) { const u = 0.25 - k * 0.13, v = 0.3 - k * 0.04; bone([[u, v], [u + 0.05, v - 0.12], [u + 0.13, v - 0.17]], 0.03); }
      bone([[0.3, 0.32], [0.74, 0.3], [0.94, 0.02]], 0.045);
      bone([[0.28, 0.34], [0.6, 0.5], [0.92, 0.42]], 0.045);
      for (const [hu, hv] of [[0.94, 0.02], [0.92, 0.42]]) for (const d of [-0.05, 0, 0.05]) bone([[hu, hv], [hu + 0.08, hv + d]], 0.02);
      daubDot(g, ...at(0.5, 0.48), 0.2 * s, 0.18 * s, EARTH_CHALK, e, 0, z + 0.002, 12);
      daubPoly(g, [at(0.44, 0.34), at(0.66, 0.2), at(0.7, 0.27), at(0.5, 0.4)], EARTH_CHALK, e, z + 0.002);
      daubPoly(g, [at(0.5, 0.37), at(0.64, 0.29), at(0.62, 0.36)], EARTH_BLACK, 0, z + 0.004);
      for (const u of [0.46, 0.58]) daubDot(g, ...at(u, 0.5), 0.045 * s, 0.045 * s, HAUNT_GLOW, 0.9, 0, z + 0.004, 8);
      return g;
    },
    hourglass: (g, x, y, s, e, z = 0) => {
      const at = (u, v) => [x + u * s, y + v * s], poly = (pts, color, k = e, dz = 0) => daubPoly(g, pts.map(([u, v]) => at(u, v)), color, k, z + dz);
      poly([[-0.45, 0], [0.45, 0], [0.36, 0.26], [-0.36, 0.26]], "#7a746a");
      poly([[-0.3, 0.3], [0.3, 0.3], [0, 0.86]], "#a8c8d0", e * 0.7);
      poly([[-0.3, 1.42], [0.3, 1.42], [0, 0.86]], "#a8c8d0", e * 0.7);
      poly([[-0.24, 0.32], [0.24, 0.32], [0, 0.55]], EARTH_OCHRE, e, 0.002);
      poly([[-0.15, 1.13], [0.15, 1.13], [0, 0.96]], EARTH_OCHRE, e, 0.002);
      daubStroke(g, [at(0, 0.86), at(0, 0.55)], 0.012 * s, EARTH_OCHRE, e, z + 0.002);
      for (const v of [0.26, 1.42]) poly([[-0.4, v], [0.4, v], [0.4, v + 0.07], [-0.4, v + 0.07]], "#c8a24a", e, 0.004);
      for (const f of [-1, 1]) daubStroke(g, [at(f * 0.36, 0.3), at(f * 0.36, 1.43)], 0.05 * s, "#7a746a", e, z + 0.004);
      poly([[-0.26, 1.49], [0.26, 1.49], [0, 1.86]], "#7a746a");
      poly([[0, 1.8], [0.1, 1.95], [0, 2.14], [-0.1, 1.95]], HAUNT_GLOW, 0.9, 0.004);
      for (const [u, v] of [[-0.62, 0.5], [0.6, 0.62], [-0.66, 1.1], [0.64, 1.2], [-0.5, 1.7], [0.52, 1.62]]) daubDot(g, ...at(u, v), 0.06 * s, 0.06 * s, HAUNT_GLOW, 0.7, 0, z, 8);
      return g;
    },
    bolt: (g, x, y, s, color, e, z = 0) => {
      const P = [[0.12, 1], [-0.12, 0.45], [0.12, 0.5], [-0.1, 0]].map(([u, v]) => [x + u * s, y + v * s]);
      for (let k = 0; k < 3; k++) daubTaper(g, [P[k], P[k + 1]], (t) => (0.13 - (k + t) * 0.035) * s, color, e, z + k * 0.001);
      return g;
    },
    bat: (g, x, y, s, color, e, z = 0) => {
      daubDot(g, x, y, 0.07 * s, 0.12 * s, color, e, 0, z, 8);
      daubDot(g, x, y + 0.13 * s, 0.06 * s, 0.06 * s, color, e, 0, z, 8);
      for (const f of [-1, 1]) {
        const at = (u, v) => [x + u * f * s, y + v * s];
        daubPoly(g, [at(0.02, 0.17), at(0.05, 0.25), at(0.07, 0.16)], color, e, z);
        for (const [a, b] of [[[0.48, 0.2], [0.42, -0.02]], [[0.42, -0.02], [0.27, -0.06]], [[0.27, -0.06], [0.1, -0.09]]]) daubPoly(g, [at(0.04, 0.06), at(...a), at(...b)], color, e, z);
      }
      return g;
    },
    jack: (g, x, y, s, e, z = 0) => {
      daubDot(g, x, y + 0.3 * s, 0.38 * s, 0.3 * s, "#d9662a", e, 0, z, 16);
      for (const u of [-0.2, 0.2]) daubStroke(g, [[x + u * s, y + 0.06 * s], [x + u * 1.3 * s, y + 0.3 * s], [x + u * s, y + 0.55 * s]], 0.03 * s, "#a8471c", e, z + 0.003);
      daubStroke(g, [[x, y + 0.58 * s], [x + 0.06 * s, y + 0.72 * s]], 0.06 * s, "#5a6a2a", e, z);
      for (const f of [-1, 1]) daubPoly(g, [[x + f * 0.22 * s, y + 0.34 * s], [x + f * 0.06 * s, y + 0.34 * s], [x + f * 0.14 * s, y + 0.48 * s]], EARTH_BLACK, e * 0.3, z + 0.006);
      return daubPoly(g, Array.from({ length: 9 }, (_, k) => { const a = Math.PI * (1 + k / 8); return [x + Math.cos(a) * 0.24 * s, y + 0.26 * s + Math.sin(a) * 0.12 * s]; }), EARTH_BLACK, e * 0.3, z + 0.006);
    },
    skull: (g, x, y, s, color, e, z = 0) => {
      daubDot(g, x, y + 0.58 * s, 0.3 * s, 0.28 * s, color, e, 0, z, 14);
      daubPoly(g, [[x - 0.17 * s, y + 0.18 * s], [x + 0.17 * s, y + 0.18 * s], [x + 0.17 * s, y + 0.4 * s], [x - 0.17 * s, y + 0.4 * s]], color, e, z);
      for (const u of [-0.12, 0.12]) daubDot(g, x + u * s, y + 0.56 * s, 0.085 * s, 0.09 * s, EARTH_BLACK, e * 0.3, 0, z + 0.004, 8);
      daubPoly(g, [[x - 0.04 * s, y + 0.4 * s], [x + 0.04 * s, y + 0.4 * s], [x, y + 0.48 * s]], EARTH_BLACK, e * 0.3, z + 0.004);
      for (const u of [-0.08, 0, 0.08]) daubStroke(g, [[x + u * s, y + 0.2 * s], [x + u * s, y + 0.3 * s]], 0.022 * s, EARTH_BLACK, e * 0.3, z + 0.004);
      return g;
    },
    bones: (g, x, y, s, color, e, z = 0) => {
      for (const f of [-1, 1]) {
        const a = [x - 0.42 * s, y + f * 0.24 * s], b = [x + 0.42 * s, y - f * 0.24 * s];
        daubStroke(g, [a, b], 0.07 * s, color, e, z);
        for (const [px, py] of [a, b]) for (const d of [-1, 1]) daubDot(g, px + d * 0.03 * s, py + d * f * 0.05 * s, 0.05 * s, 0.05 * s, color, e, 0, z, 8);
      }
      return g;
    },
    moon: (g, x, y, s, e, z = 0, bg = "#362942") => {
      daubDot(g, x, y, 0.3 * s, 0.3 * s, EARTH_CHALK, e, 0, z, 16);
      return daubDot(g, x + 0.13 * s, y + 0.06 * s, 0.26 * s, 0.26 * s, bg, 0, 0, z + 0.003, 16);
    }
  };
  // The hallway's paintings on rock smoothed flush for them: [side (-1 the z0 wall, 1 the z1), from x, to x, paint],
  // whole metres clear of that wall's torches, 1 to 3 m over the floor; `paint(g, e)` draws round the panel's middle.
  const HAUNT_PAINTINGS = [
    [1, 19, 23, (g, e) => {
      SPOOKY.moon(g, 1.35, 0.55, 1, e);
      for (const [x, s] of [[-1.25, 0.95], [-0.15, 1.15], [0.95, 0.85]]) SPOOKY.jack(g, x, -0.85, s, e);
      for (const [x, y, s] of [[-1.2, 0.55, 0.55], [-0.45, 0.8, 0.7], [0.4, 0.45, 0.5]]) SPOOKY.bat(g, x, y, s, EARTH_BLACK, e * 0.4);
    }],
    [-1, 22, 26, (g, e) => {
      for (const [x, y, s] of [[-1.3, -0.75, 1.1], [-0.05, -0.45, 1.25], [1.25, -0.8, 1]]) SPOOKY.ghost(g, x, y, s, EARTH_CHALK, e);
      for (const [x, y, s] of [[-0.75, 0.7, 0.5], [0.65, 0.78, 0.6], [1.55, 0.5, 0.4]]) SPOOKY.bat(g, x, y, s, EARTH_BLACK, e * 0.4);
      daubZigzag(g, -1.85, 1.85, -0.92, 0.05, 9, 0.035, EARTH_OCHRE, e);
    }],
    [1, 25, 29, (g, e) => {
      SPOOKY.bones(g, 0, -0.55, 1, EARTH_CHALK, e);
      SPOOKY.skull(g, 0, -0.62, 1.15, EARTH_CHALK, e, 0.006);
      for (const f of [-1, 1]) {
        daubHand(g, f * 1.3, -0.55, 0.5, f * 0.2, EARTH_RED, e);
        daubSpiral(g, f * 1.25, 0.55, 0.3, 0.05, EARTH_OCHRE, e);
      }
    }],
    [-1, 28, 32, (g, e) => {
      MARK.ooga(g, -1.45, -0.9, 0.95, "spear", EARTH_OCHRE, e, 0.008);
      MARK.ooga(g, -0.55, -0.85, 1.05, "spear", EARTH_RED, e, 0.008);
      SPOOKY.ghost(g, 1.05, -0.4, 1.2, EARTH_CHALK, e);
      for (let k = 0; k < 6; k++) daubDot(g, 0.25 + k * 0.08, -0.05 + (k % 2) * 0.1, 0.03, 0.03, EARTH_CHALK, e, 0, 0, 6);
      daubStroke(g, [[-1.85, -0.92], [1.85, -0.92]], 0.04, EARTH_OCHRE, e);
    }]
  ];
  // The arena's paintings, one to each bay between its torches that holds no door, in turn round from the hallway's
  // mouth and mirrored the second time round unless it has words: the ghost hunt's enemies as the Oogas would paint
  // them, and the night they come in. Each `paint(g, e)` draws round the middle of a panel 4 m square.
  const ARENA_PANEL = "#231b39", GHOST_BLUE = "#50cdff", GORILLA_GREEN = "#5ac374", SPIDER_PURPLE = "#995fc2", SPIDER_STRIPE = "#6ab04c";
  const ARENA_PAINTINGS = [
    { paint: (g, e) => {
      for (const [x, y, s] of [[-1.15, -1.5, 1.5], [0.3, -0.7, 1.8], [1.35, -1.75, 1.1]]) SPOOKY.ghost(g, x, y, s, EARTH_CHALK, e);
      for (let k = 0; k < 9; k++) daubDot(g, -1.7 + k * 0.42, 1.5 + (k % 2) * 0.16, 0.05, 0.05, EARTH_CHALK, e, 0, 0, 6);
    } },
    { paint: (g, e) => {
      SPOOKY.ghost(g, 0, -1.7, 2.7, GHOST_BLUE, e * 1.8);
      SPOOKY.ghost(g, 0, -1.56, 2.48, "#c8d8f4", e, 0.008);
      for (const [x, y] of [[-1.55, 0.4], [1.5, -0.2], [-1.2, -1.4], [1.3, 1.25]]) daubDot(g, x, y, 0.16, 0.16, GHOST_BLUE, e * 2, 0, 0, 10);
    } },
    { paint: (g, e) => {
      SPOOKY.ghost(g, 0, -1.7, 2.7, EARTH_CHALK, e);
      SPOOKY.ghost(g, 0, -1.56, 2.48, "#141216", 0, 0.008, EARTH_CHALK);
      for (const [x, y] of [[-1.55, 0.6], [1.55, -0.4], [-1.3, -1.3]]) { daubDot(g, x, y, 0.18, 0.18, EARTH_CHALK, e, 0, 0, 10); daubDot(g, x, y, 0.14, 0.14, "#141216", 0, 0, 0.003, 10); }
    } },
    { paint: (g, e) => {
      SPOOKY.skeleton(g, -0.35, -1.6, 2.1, e);
      SPOOKY.bones(g, -1.2, 1.1, 0.6, EARTH_CHALK, e);
      SPOOKY.skull(g, 1.2, 0.75, 0.75, EARTH_CHALK, e);
    } },
    { paint: (g, e) => {
      daubPoly(g, [[-0.75, -1.95], [0.75, -1.95], [0.55, 1.95], [-0.55, 1.95]], "#24402a", e);
      for (const f of [-1, 1]) daubStroke(g, [[f * 0.75, -1.95], [f * 0.55, 1.95]], 0.05, HAUNT_GLOW, e * 2, 0.002);
      SPOOKY.gorilla(g, 0, -1.6, 1.85, GORILLA_GREEN, e, 0.004);
    } },
    { paint: (g, e) => {
      SPOOKY.spider(g, 0, -1.75, 2.6, SPIDER_PURPLE, SPIDER_STRIPE, e);
      SPOOKY.dollar(g, 0, 1.35, 0.85, HAUNT_GLOW, e * 2);
      for (const [x, y] of [[-1.4, -1.6], [1.5, -1.3], [1.2, -1.75]]) daubDot(g, x, y, 0.09, 0.07, HAUNT_GLOW, e * 2, 0, 0, 8);
    } },
    { words: true, paint: (g, e) => {
      brushWord(g, "FIAT RUSH", 0, 1.15, 0.55, 0.09, HAUNT_GLOW, e * 2);
      for (const [x, y, s] of [[-1.4, -1.7, 0.7], [-0.3, -1.3, 0.85], [0.95, -1.75, 0.7], [1.55, -0.6, 0.55], [-1.3, -0.25, 0.55], [0.25, -0.15, 0.5]]) {
        SPOOKY.spider(g, x, y, s, SPIDER_PURPLE, SPIDER_STRIPE, e);
        SPOOKY.dollar(g, x, y + s * 1.05, s * 0.4, HAUNT_GLOW, e * 2, 0.008);
      }
    } },
    { paint: (g, e) => SPOOKY.hourglass(g, 0, -1.95, 1.8, e) },
    { paint: (g, e) => {
      MARK.ooga(g, -1.55, -1.85, 1.3, "spear", EARTH_OCHRE, e, 0.008);
      MARK.ooga(g, -0.5, -1.75, 1.45, "spear", EARTH_RED, e, 0.008);
      SPOOKY.ghost(g, 1.15, -0.6, 1.5, EARTH_CHALK, e);
      SPOOKY.ghost(g, 1.45, 0.9, 0.8, EARTH_CHALK, e);
      for (let k = 0; k < 6; k++) daubDot(g, 0.15 + k * 0.1, 0.05 + (k % 2) * 0.12, 0.04, 0.04, EARTH_CHALK, e, 0, 0, 6);
    } },
    { paint: (g, e) => {
      SPOOKY.bolt(g, 0, -0.9, 2.8, "#ffd23a", e * 2.5);
      for (const [x, y, s, r] of [[-0.45, -1.85, 0.6, 0.4], [0.35, -1.9, 0.55, -0.3], [0, -1.6, 0.6, 0.1], [-0.2, -1.95, 0.5, -0.6], [0.6, -1.65, 0.5, 0.7]]) MARK.banana(g, x, y, s, r, "#e8c43a", e, 0.004);
      for (const f of [-1, 1]) {
        SPOOKY.ghost(g, f * 1.35, -0.8, 1.1, EARTH_CHALK, e);
        daubZigzag(g, f * 0.35, f * 0.95, -0.15, 0.08, 3, 0.04, "#ffd23a", e * 2, 0.004);
      }
    } },
    { paint: (g, e) => {
      SPOOKY.moon(g, 1.3, 1.25, 1.4, e, 0, ARENA_PANEL);
      for (const [x, s] of [[-1.3, 1.1], [-0.05, 1.35], [1.2, 1]]) SPOOKY.jack(g, x, -1.95, s, e);
      for (const [x, y, s] of [[-1.3, 1.1, 0.7], [-0.4, 1.5, 0.85], [0.35, 0.8, 0.6]]) SPOOKY.bat(g, x, y, s, EARTH_BLACK, e * 0.4);
    } },
    { paint: (g, e) => {
      SPOOKY.ghost(g, 0, -1.2, 3.4, EARTH_CHALK, e, 0, "#d0402a");
      for (const [x, y] of [[-1.65, -1.6], [1.65, -1.7]]) SPOOKY.ghost(g, x, y, 0.75, EARTH_CHALK, e);
      SPOOKY.skull(g, -1.6, 0.9, 0.6, EARTH_CHALK, e);
      SPOOKY.spider(g, 1.6, 0.7, 0.6, SPIDER_PURPLE, SPIDER_STRIPE, e);
    } }
  ];
  // The arena's bays that hold a steel door, counted round from the hallway's mouth, and how many rows of the wall's
  // blocks it opens. `steelDoor` builds one, closed, facing +z with its foot on y 0 and its middle on x 0: a frame
  // of steel posts and a lintel round the opening, `DOOR` wide and high, a dark caged lamp over it, and its two
  // leaves, parts of their own that meet in the middle, each a riveted plate with bands and a cross brace.
  const ARENA_DOORS = [2, 7, 12, 17, 22], DOOR_ROWS = 5, BAY_W = 4;
  const DOOR = { w: 4.01, h: 4.6, post: 0.32 };
  const steelDoor = cached(() => {
    const { w, h, post } = DOOR, STEEL = "#414565", DARK = "#201f34", BAND = "#62678a", RIVET = "#c6c4de", top = DOOR_ROWS + 0.05;
    const rivets = (parts, x0, x1, y0, y1, z, step) => {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
      for (let k = 0; k <= n; k++) parts.push(box({ w: 0.05, h: 0.05, d: 0.03, color: RIVET, offset: { x: x0 + (x1 - x0) * k / n, y: y0 + (y1 - y0) * k / n, z } }));
    };
    const frame = [box({ w: w - post, h, d: 0.05, color: DARK, offset: { y: h / 2, z: -0.34 } }), box({ w, h: 0.04, d: 0.5, color: DARK, offset: { y: 0.02, z: -0.05 } })];
    for (const f of [-1, 1]) {
      const x = f * (w / 2 - post / 2 + 0.04);
      frame.push(bevelBox({ w: post, h: top, d: 0.36, color: STEEL, bevel: 0.03, offset: { x, y: top / 2, z: -0.05 } }));
      rivets(frame, x, x, 0.25, top - 0.25, 0.145, 0.42);
    }
    frame.push(bevelBox({ w: w + 0.08, h: top - h, d: 0.36, color: STEEL, bevel: 0.03, offset: { y: (h + top) / 2, z: -0.05 } }));
    rivets(frame, -w / 2 + 0.3, w / 2 - 0.3, (h + top) / 2, (h + top) / 2, 0.145, 0.42);
    frame.push(bevelBox({ w: 0.5, h: 0.24, d: 0.22, color: DARK, bevel: 0.03, offset: { y: top + 0.2, z: 0.05 } }));
    frame.push(box({ w: 0.36, h: 0.14, d: 0.04, color: "#2e5a3a", emissive: 0.25, offset: { y: top + 0.2, z: 0.17 } }));
    for (const dx of [-0.1, 0, 0.1]) frame.push(box({ w: 0.025, h: 0.2, d: 0.03, color: DARK, offset: { x: dx, y: top + 0.2, z: 0.2 } }));
    const leaf = (f) => {
      const lw = w / 2 - post - 0.01, cx = f * (lw / 2 + 0.01), parts = [bevelBox({ w: lw, h: h - 0.02, d: 0.12, color: STEEL, bevel: 0.02, offset: { x: cx, y: h / 2, z: -0.16 } })];
      for (const y of [0.55, h / 2, h - 0.55]) parts.push(bevelBox({ w: lw - 0.06, h: 0.16, d: 0.05, color: BAND, bevel: 0.015, offset: { x: cx, y, z: -0.08 } }));
      const len = Math.hypot(lw - 0.3, h / 2 - 0.75), a = Math.atan2(h / 2 - 0.75, lw - 0.3);
      for (const y0 of [0.63, h / 2 + 0.08]) for (const d of [1, -1]) {
        parts.push(moved(turnedZ(bevelBox({ w: len, h: 0.12, d: 0.04, color: BAND, bevel: 0.012 }), a * d), cx, y0 + (h / 2 - 0.75) / 2, -0.075));
      }
      for (const y of [0.55, h / 2, h - 0.55]) rivets(parts, cx - lw / 2 + 0.12, cx + lw / 2 - 0.12, y, y, -0.045, 0.3);
      rivets(parts, cx - f * (lw / 2 - 0.06), cx - f * (lw / 2 - 0.06), 0.2, h - 0.2, -0.09, 0.35);
      parts.push(bevelBox({ w: 0.06, h: 0.9, d: 0.06, color: RIVET, bevel: 0.015, offset: { x: f * 0.16, y: h / 2, z: -0.06 } }));
      return merge(...parts);
    };
    return { frame: merge(...frame, Art.fortress(w, h)), left: leaf(-1), right: leaf(1) };
  });
  const { GARGOYLE_EVERY } = BL.hauntModels;
  const gargoyle = cached(() => BL.hubModels.withJungle(BL.hauntModels.gargoyle(), (g) => {
    BL.hubModels.flatInto(g, moved(turnedX(Art.sentry(), 0.3), 0, 0.3, -0.12));
  }));
  // Where a gargoyle's eyes look out, in its own frame (the fronts of its glowing eyes, leant with its body as `perch`
  // leans it), and the green laser the scene shines from each down onto the herald as it launches: a glowing rod a
  // metre along +z from the origin, stretched and aimed by its node.
  const GARGOYLE_EYES = [-1, 1].map((f) => {
    const y = 0.765, z = 0.635 + 0.022, c = Math.cos(0.3), sn = Math.sin(0.3);
    return [f * 0.075, y * c - z * sn + 0.3, y * sn + z * c - 0.12];
  });
  const gargoyleLaser = cached(() => unshadowed(box({ w: 0.035, h: 0.035, d: 1, color: HAUNT_GLOW, emissive: 1, offset: { z: 0.5 } })));
  // A white letter on a gargoyle's chest, in the signs' five-row alphabet, each block set on the curve of its breast and
  // belly as they lean with it; the gargoyles spell `GARGOYLE_WORDS` round the wall from the one over the mouth. The M
  // is the carved signs' five-wide one, centred as the others are, since a three-wide M reads as an H (#420).
  const GARGOYLE_WORDS = "FREE SAMOURAI", GARGOYLE_CELL = 0.045;
  const gargoyleLetter = (() => {
    const made = new Map(), dome = (x, y, cy, cz, rx, ry, rz) => { const q = 1 - (x / rx) ** 2 - ((y - cy) / ry) ** 2; return q > 0 ? cz + rz * Math.sqrt(q) : -Infinity; };
    return (ch) => {
      if (!made.has(ch)) {
        const C = GARGOYLE_CELL, cells = [], glyph = ch === "M" ? BL.hubModels.CARVED_M : BL.hubModels.SIGN_GLYPHS[ch], mid = (glyph[0].length - 1) / 2;
        glyph.forEach((row, r) => [...row].forEach((on, c) => {
          if (on !== "1") return;
          const x = (c - mid) * C, y = 0.54 - (r + 0.5) * C, z = Math.max(dome(x, y, 0.46, 0.02, 0.26, 0.3, 0.34), dome(x, y, 0.58, 0.24, 0.23, 0.22, 0.2));
          cells.push(box({ w: C * 0.94, h: C * 0.94, d: 0.05, color: "#f2efe6", emissive: 0.55, offset: { x, y, z: z + 0.008 } }));
        }));
        made.set(ch, moved(turnedX(merge(...cells), 0.3), 0, 0.3, -0.12));
      }
      return made.get(ch);
    };
  })();
  // The arena's four totems for the ghost hunt, `ARENA_TOTEMS.r` from its middle on its diagonals, facing it: the
  // hub's four repository carvings with their name boards (`totemModels`, stood by the scene), each `keep` round for
  // walkers, the revive elixir hanging in front of it past its board (`ELIXIR_Y` up, `ELIXIR_OUT` out).
  const ARENA_TOTEMS = { r: 13, n: 4, keep: 1.25 }, ELIXIR_Y = 1.35, ELIXIR_OUT = 1.9;
  const { ironFence, IRON_FENCE } = BL.hauntModels;
  // A carved pumpkin `r` round, its face toward +z: the shell in ribs of two oranges glowing a little from within,
  // its stem, and the carving's eyes, nose and grin wrapped onto the shell's front, glowing.
  const PUMPKIN_PROFILE = [[0, 0], [0.55, 0.04], [0.92, 0.28], [1, 0.6], [0.9, 0.95], [0.5, 1.12], [0, 1.1]];
  const pumpkin = (r) => {
    const shell = lathe({ profile: PUMPKIN_PROFILE.map(([a, b]) => [a * r, b * r]), segments: 12, color: PUMPKIN[0] }), rib = hexToRgb(PUMPKIN[1]);
    shell.faces.forEach((f, k) => { if (k % 2) f.color = rib; f.emissive = 0.22; });
    const carving = geometry(), widthAt = (y) => {
      const P = PUMPKIN_PROFILE, h = y / r;
      for (let k = 1; k < P.length; k++) if (P[k][1] >= h) return r * (P[k - 1][0] + (P[k][0] - P[k - 1][0]) * (h - P[k - 1][1]) / (P[k][1] - P[k - 1][1]));
      return 0;
    };
    for (const f of [-1, 1]) daubPoly(carving, [[f * 0.42 * r, 0.7 * r], [f * 0.12 * r, 0.7 * r], [f * 0.27 * r, 0.92 * r]], CARVED, 1);
    daubPoly(carving, [[-0.06 * r, 0.56 * r], [0.06 * r, 0.56 * r], [0, 0.66 * r]], CARVED, 1);
    daubPoly(carving, Array.from({ length: 11 }, (_, k) => { const a = Math.PI * (1 + k / 10); return [Math.cos(a) * 0.5 * r, 0.46 * r + Math.sin(a) * 0.24 * r]; }), CARVED, 1);
    const v = carving.verts;
    for (let i = 0; i < v.length; i += 3) { const w = widthAt(v[i + 1]); v[i + 2] = Math.sqrt(Math.max(0, w * w - v[i] * v[i])) + 0.004; }
    return { shell: merge(shell, Art.squash(r), BL.hubModels.log(0, r * 1.02, 0, r * 0.06, r * 1.3, r * 0.03, r * 0.11, "#5a4a22")), carving };
  };
  // A skull `s` times life size facing +z on y 0: its round cranium, its jaw and teeth, and its sockets a part of
  // their own so they may glow.
  const skull = (s) => ({
    cranium: scaled(lathe({ profile: [[0, 0.06], [0.1, 0.07], [0.13, 0.13], [0.13, 0.19], [0.1, 0.245], [0, 0.265]], segments: 10, color: BONE }), s),
    jaw: [bevelBox({ w: 0.16, h: 0.07, d: 0.12, color: BONE, bevel: 0.02, offset: { y: 0.04, z: 0.035 } }),
      ...[-0.05, -0.017, 0.017, 0.05].map((x) => box({ w: 0.024, h: 0.03, d: 0.012, color: "#d8ccb0", offset: { x, y: 0.06, z: 0.098 } }))].map((g) => scaled(g, s)),
    sockets: [...[-1, 1].map((f) => box({ w: 0.05, h: 0.05, d: 0.02, color: SOCKET, offset: { x: f * 0.047, y: 0.155, z: 0.118 } })),
      moved(prism(ccw([[-0.018, 0], [0.018, 0], [0, 0.03]]), 0.02, SOCKET), 0, 0.1, 0.122)].map((g) => scaled(g, s))
  });
  // A candle `h` tall on y 0, and its flame.
  const candle = (x, y, z, h, round, glow) => {
    round.push(moved(lathe({ profile: [[0.034, 0], [0.034, h - 0.01], [0.026, h], [0, h]], segments: 8, color: "#efe2c0" }), x, y, z));
    glow.push(moved(lathe({ profile: [[0, 0], [0.016, 0.018], [0.012, 0.045], [0, 0.07]], segments: 6, color: "#ffcf5a", emissive: 1 }), x, y + h + 0.005, z));
  };
  // A heap of skulls and bones round (x, z) on the floor at y, turned to `t`, a candle on the topmost.
  const boneHeap = (x, y, z, t, rand, round, parts, glow) => {
    const J = BL.hubModels, c = Math.cos(t), sn = Math.sin(t), at = (dx, dz) => [x + dx * c + dz * sn, z - dx * sn + dz * c];
    for (const [dx, dz, dy, s, turnA] of [[-0.25, 0, 0, 1, 0.3], [0.15, -0.12, 0, 0.9, -0.4], [-0.02, -0.05, 0.22, 0.85, 0.1]]) {
      const { cranium, jaw, sockets } = skull(s), [px, pz] = at(dx, dz), on = (g) => moved(turnedY(g, t + turnA), px, y + dy, pz);
      round.push(on(cranium));
      parts.push(...jaw.map(on), ...sockets.map(on));
    }
    const [cx, cz] = at(-0.02, -0.05);
    candle(cx, y + 0.44, cz, 0.16, round, glow);
    for (let k = 0; k < 4; k++) {
      const [bx, bz] = at((rand() - 0.5) * 1.1, 0.2 + rand() * 0.3), a = rand() * Math.PI, l = 0.18 + rand() * 0.1;
      round.push(J.log(bx - Math.cos(a) * l, y + 0.03, bz - Math.sin(a) * l, bx + Math.cos(a) * l, y + 0.03, bz + Math.sin(a) * l, 0.025, BONE));
      for (const d of [-1, 1]) round.push(moved(ball(0.035, BONE, 6), bx + d * Math.cos(a) * l, y + 0.035, bz + d * Math.sin(a) * l));
    }
  };
  // The arena's flagstones, darker than the hall's, and its wall's stone.
  const NIGHT_FLAGS = ["#1c1b33", "#362d50", "#171827", "#3a3356"];
  const ARENA_RING = 2.2;
  // A cobweb `R` across, strands out from its corner at the origin through the quarter between +x and +y and rings
  // sagging between them, facing +z.
  const cobweb = (R) => {
    const web = geometry(), N = 6, ang = (k) => k / (N - 1) * Math.PI / 2;
    for (let k = 0; k < N; k++) daubStroke(web, [[0, 0], [Math.cos(ang(k)) * R, Math.sin(ang(k)) * R]], 0.01, "#c6dffe", 0.38);
    for (const f of [0.3, 0.52, 0.74, 0.94]) {
      const pts = [];
      for (let k = 0; k < N; k++) { pts.push([Math.cos(ang(k)) * R * f, Math.sin(ang(k)) * R * f]); if (k < N - 1) { const m = (ang(k) + ang(k + 1)) / 2; pts.push([Math.cos(m) * R * f * 0.86, Math.sin(m) * R * f * 0.86]); } }
      daubStroke(web, pts, 0.008, "#c6dffe", 0.38, 0.001);
    }
    return web;
  };
  // Block Frenzy's entry hall (`BLOCK_HALL`): the rock laid back round the mouth, a timber set like the haunted
  // hallway's, a short carved passage with torches (`lanterns`), the four maps framed and the game's weapons racked on
  // its walls, then the open-air cliff ledge with a railing and gate, and blue sky and clouds to look out on, the zipline
  // running away into them. `rock` and `ledge` are the body of it; `props` and `sky` carry `sightHidden` in the scene.
  const blockMaps = [
    ["#2a2a45", "#d9953a", (g, e) => { daubPoly(g, [[-0.5, -0.2], [-0.2, -0.2], [-0.2, 0.2], [-0.5, 0.2]], "#7a5634", e, 0.004); daubPoly(g, [[0.2, -0.2], [0.5, -0.2], [0.5, 0.2], [0.2, 0.2]], "#7a5634", e, 0.004); daubDot(g, 0, -0.06, 0.09, 0.09, "#f7931a", 0.5, 0, 0.006, 8); }],
    ["#3a5a78", "#a8703e", (g, e) => { for (const x of [-0.4, 0, 0.4]) { daubPoly(g, [[x - 0.14, -0.2], [x + 0.14, -0.2], [x + 0.14, 0.02], [x - 0.14, 0.02]], "#c8a678", e, 0.004); daubPoly(g, [[x - 0.2, 0.02], [x + 0.2, 0.02], [x, 0.22]], "#b8402e", e, 0.005); } }],
    ["#1d3a2a", "#3a8f2a", (g, e) => { for (const [x, y, r] of [[-0.42, 0.06, 0.2], [0.05, 0.14, 0.26], [0.46, 0.02, 0.18]]) { daubDot(g, x, y, r, r, "#2e6b20", e, 0, 0.004, 10); daubPoly(g, [[x - 0.03, -0.2], [x + 0.03, -0.2], [x + 0.03, y - r * 0.6], [x - 0.03, y - r * 0.6]], "#723733", e, 0.005); } }],
    ["#1b1230", "#4a3a5a", (g, e) => { daubDot(g, 0.42, 0.26, 0.11, 0.11, "#e8dcc0", 0.6, 0, 0.004, 10); daubPoly(g, [[-0.5, -0.2], [-0.22, -0.2], [-0.22, 0.12], [-0.36, 0.26], [-0.5, 0.12]], "#2a2230", e, 0.004); for (const x of [0.02, 0.28]) daubDot(g, x, -0.08, 0.07, 0.09, "#f2efe8", 0.6, 0, 0.006, 8); }]
  ];
  const blockHall = cached(() => {
    const { x: X, x0: X0, x1: X1, y: Y, h: H, z0: Z0, ledge: LZ } = BLOCK_HALL, Z1 = HALL.back, TOP = Y + H, J = BL.hubModels;
    const rand = mulberry32(5521), crag = geometry(), round = [], flat = [], props = [];
    const rough = () => STONE[Math.floor(rand() * 3)];
    const blocked = (s, y) => PAINTINGS.some(([w, a0, a1, y0, y1]) => w === "B" && s > a0 && s < a1 && y > y0 && y < y1);
    // Round the mouth, where the wall's own blocks were baked aside: below the deck too, so the wall under it stays whole.
    for (let j = 2; j < 9; j++) for (let i = 6; i < 14; i++) {
      if (blocked(i + 0.5, j + 0.5) || i + 1 > X0 && i < X1 && j + 1 > Y && j < TOP) continue;
      stone(crag, [i + 0.5, j + 0.5, Z1 + 0.02 - rand() * 0.12], [1, 0, 0], UP, [0, 0, 1], 1 + LAP, 1 + LAP, 0.9, 0.18, 0.1, rough());
    }
    // The passage: packed earth and paving level with the deck, rock walls and roof in the hall's blocks.
    flat.push(box({ w: X1 - X0 + 0.5, h: 0.5, d: Z1 - LZ + 0.2, color: EARTH[3], emissive: 0.03, offset: { x: X, y: Y - 0.25, z: (Z1 + LZ) / 2 } }));
    const seeds = [];
    for (let z = LZ - 0.3; z < Z1 + 0.5; z += 0.75) for (let x = X0 - 0.3; x < X1 + 0.5; x += 0.85) {
      const sx = x + (rand() - 0.5) * 0.3, sz = z + (rand() - 0.5) * 0.3;
      seeds.push([sx, sz, sx > X0 + 0.2 && sx < X1 - 0.2 && sz > LZ + 0.2 && sz < Z1 - 0.2]);
    }
    const stones = geometry();
    for (const { poly } of paving(seeds, 0.5)) flagstone(stones, poly, FLAGS[Math.floor(rand() * FLAGS.length)], FLAG_Y);
    flat.push(moved(stones, 0, Y, 0));
    const L = Z1 - Z0;
    for (const side of [-1, 1]) {
      const wall = side < 0 ? X0 : X1, n = [-side, 0, 0];
      layBlocks(L, H, WALL_BLOCKS, rand, () => true, (i, j, w, h) => {
        stone(crag, [wall + n[0] * -rand() * 0.2, Y + j + h / 2, Z0 + i + w / 2], [0, 0, 1], UP, n, w + LAP, h + LAP, 0.9, 0.18, Math.min(w, h) > 1 ? 0.14 : 0.1, rough());
      });
    }
    layBlocks(L, X1 - X0, CEILING_BLOCKS, rand, () => true, (i, j, w, h) => {
      stone(crag, [X0 + j + h / 2, TOP - rand() * 0.06, Z0 + i + w / 2], [0, 0, 1], [1, 0, 0], [0, -1, 0], w + LAP, h + LAP, 0.5, 0.22, 0.14, CEILING[Math.floor(rand() * 3)]);
    });
    // The cliff the passage comes out of: rock in big blocks round its far mouth and on down under the ledge.
    const CW = 15, CL = X - CW / 2;
    layBlocks(CW, 24, CEILING_BLOCKS, rand, (i, j) => !(CL + i + 1 > X0 && CL + i < X1 && j - 12 + 1 > 0 && j - 12 < H + 0.5), (i, j, w, h) => {
      stone(crag, [CL + i + w / 2, Y + j - 12 + h / 2, Z0 - rand() * 0.3], [1, 0, 0], UP, [0, 0, -1], w + 0.5, h + 0.5, 0.9, 0.3, 0.3, rough());
    });
    // The ledge's underside, a wedge of rock back to the cliff.
    round.push(moved(lathe({ profile: [[0, -6], [2.2, -3.2], [X1 - X0, -0.5], [X1 - X0, 0], [0, 0.01]], segments: 9, color: "#362942" }), X, Y - 0.04, (Z0 + LZ) / 2));
    // The timber set at each end of the passage, as the haunted hallway's mouth.
    for (const z of [Z1 - 0.3, Z0 + 0.3]) {
      flat.push(moved(Art.blockArch(), X, Y, z));
      for (const x of [X0 + 0.2, X1 - 0.2]) round.push(J.log(x, Y - 0.02, z, x, TOP - 0.1, z, 0.16, "#4c2831"), J.lashing(x, TOP - 0.45, z, 0, 1, 0, 0.16));
      round.push(J.log(X0 - 0.15, TOP - 0.16, z, X1 + 0.15, TOP - 0.18, z, 0.17, "#482938"));
    }
    // The four maps framed along the walls, each drawn facing +z round its middle and stood out of its wall.
    const FW = 1.7, FH = 1.14;
    blockMaps.forEach(([sky, land, draw], k) => {
      const [z, side] = BLOCK_HALL.pictures[k], wall = side < 0 ? X0 + 0.14 : X1 - 0.14, turn = side < 0 ? Math.PI / 2 : -Math.PI / 2, art = geometry(), e = 0.25;
      daubPoly(art, [[-FW / 2 + 0.06, -FH / 2 + 0.06], [FW / 2 - 0.06, -FH / 2 + 0.06], [FW / 2 - 0.06, FH / 2 - 0.06], [-FW / 2 + 0.06, FH / 2 - 0.06]], sky, 0.15);
      daubPoly(art, [[-0.72, -0.26], [0.72, -0.26], [0.5, -0.46], [-0.5, -0.46]], land, e, 0.002);
      draw(art, e);
      const at = (g) => moved(turnedY(g, turn), wall, Y + 1.8, z);
      props.push(at(moved(art, 0, 0, 0.05)), at(Art.relief(k, false)));
      for (const yy of [-FH / 2, FH / 2]) round.push(at(J.log(-FW / 2 - 0.06, yy, 0, FW / 2 + 0.06, yy, 0, 0.045, "#482938")));
      for (const xx of [-FW / 2, FW / 2]) round.push(at(J.log(xx, -FH / 2 - 0.06, 0, xx, FH / 2 + 0.06, 0, 0.045, "#482938")));
    });
    // The racks: the game's own weapons, the geometry its Oogas hold, laid along the wall on pegs over a small board
    // naming each. Baked once into the hall's props.
    const BM = BL.blockModels, { boundsOf } = BL.scene, RACK_W = 2.6, ROW = [0.75, 1.5, 2.25];
    const sized = (g, k) => { const c = merge(g); for (let v = 0; v < c.verts.length; v++) c.verts[v] *= k; return c; };
    const centredX = (g) => moved(g, -boundsOf(g).center[0], 0, 0);
    const alongRack = (i, turn = Math.PI / 2) => centredX(turnedY(merge(BM.gun(i * 2)), turn));
    const weapon = (id, label) => id === "hook" ? [centredX(sized(BM.hookHead(), 1.4))]
      : label === "GOLD AKS" ? [moved(alongRack(id), -0.58, 0, 0), moved(alongRack(id, -Math.PI / 2), 0.58, 0, 0)] : [alongRack(id)];
    for (const [z, side, rows] of BLOCK_HALL.racks) {
      const wall = side < 0 ? X0 + 0.1 : X1 - 0.1, turn = side < 0 ? Math.PI / 2 : -Math.PI / 2, at = (g) => moved(turnedY(g, turn), wall, Y, z), inRack = [box({ w: RACK_W, h: 2.3, d: 0.05, color: TIMBER_DK, offset: { y: 1.45 } })];
      rows.forEach(([id, label], r) => {
        const y = ROW[r], tag = brushWord(geometry(), label, 0, y - 0.3, 0.09, 0.016, EARTH_CHALK, 0.35, 0.06);
        for (const px of [-0.42, 0.42]) inRack.push(box({ w: 0.06, h: 0.06, d: 0.2, color: "#bd7b39", offset: { x: px, y: y - 0.12, z: 0.1 } }));
        inRack.push(box({ w: Math.max(0.5, brushWidth(label, 0.09) + 0.14), h: 0.15, d: 0.04, color: TIMBER_LT, offset: { y: y - 0.3, z: 0.04 } }), tag);
        for (const px of [-0.42, 0.42]) inRack.push(moved(glowing(ball(0.032, r % 2 ? "#ffbb5e" : "#62f7de", 6), 0.85), px, y - 0.12, 0.21));
        for (const g of weapon(id, label)) inRack.push(moved(g, 0, y, 0.16));
      });
      props.push(at(merge(...inRack, Art.displayRack(ROW))));
    }
    // The ledge's railing: short bamboo runs on posts down its sides and across its lip, the gate standing open in the
    // middle of the lip for the rope to pass.
    const rail = (ax, az, bx, bz) => {
      for (const y of [Y + 0.55, Y + 1]) round.push(J.bamboo(ax, y, az, bx, y, bz, 0.04));
      for (const [px, pz] of [[ax, az], [bx, bz]]) round.push(J.log(px, Y, pz, px, Y + 1.12, pz, 0.07, "#4c2831"), J.lashing(px, Y + 1, pz, 0, 1, 0, 0.07));
    };
    rail(X0 + 0.12, Z0 - 0.1, X0 + 0.12, LZ); rail(X1 - 0.12, Z0 - 0.1, X1 - 0.12, LZ);
    rail(X0 + 0.12, LZ, X - 0.6, LZ); rail(X + 0.6, LZ, X1 - 0.12, LZ);
    for (const [x, z, dx, dz] of [[X - 0.6, LZ, 0, 0.75], [X + 0.6, LZ, 0, 0.75]]) for (const y of [Y + 0.4, Y + 0.95]) round.push(J.bamboo(x, y, z, x + dx, y, z + dz, 0.035));
    const rock = merge(crag);
    // Blue sky all round: emissive cards well past everything, paling toward the horizon, and the hub's voxel clouds,
    // a bank of them swallowing the rope's far end and more drifted about the sky.
    const FAR = 150, CZ = -40, bands = [["#bfe0f7", -60, -5], ["#8fc8f2", -5, 20], ["#5aa6ea", 20, 50], ["#3b86dc", 50, 75]], sky = [];
    for (const [c, y0, y1] of bands) {
      const h = y1 - y0, m = (y0 + y1) / 2;
      sky.push(box({ w: 2 * FAR, h, d: 0.5, color: c, emissive: 0.85, offset: { x: X, y: m, z: CZ - FAR } }), box({ w: 2 * FAR, h, d: 0.5, color: c, emissive: 0.85, offset: { x: X, y: m, z: CZ + FAR } }));
      for (const s of [-1, 1]) sky.push(box({ w: 0.5, h, d: 2 * FAR, color: c, emissive: 0.85, offset: { x: X + s * FAR, y: m, z: CZ } }));
    }
    sky.push(box({ w: 2 * FAR, h: 0.5, d: 2 * FAR, color: "#3b86dc", emissive: 0.85, offset: { x: X, y: 75, z: CZ } }), box({ w: 2 * FAR, h: 0.5, d: 2 * FAR, color: "#bfe0f7", emissive: 0.85, offset: { x: X, y: -60, z: CZ } }));
    const puff = (k, x, y, z, size) => {
      const g = merge(BL.hubModels.cloud(k % 3));
      for (let v = 0; v < g.verts.length; v++) g.verts[v] *= size;
      for (const f of g.faces) f.emissive = 0.5;
      return moved(g, x, y, z);
    };
    const cloudRand = mulberry32(5533), { cloudY, stop } = BLOCK_HALL;
    for (let k = 0; k < 14; k++) sky.push(puff(k, X + (cloudRand() - 0.5) * 70, cloudY - 4 + cloudRand() * 6, stop.z + 12 - cloudRand() * 26, 2 + cloudRand() * 1.2));
    for (let k = 0; k < 16; k++) sky.push(puff(k, X + (cloudRand() - 0.5) * 240, -30 + cloudRand() * 80, -60 - cloudRand() * 80, 1.2 + cloudRand() * 2));
    return { rock, ledge: shaded(round, flat), props: merge(...props), sky: merge(...sky) };
  });
  // The watch door's sign, its own board in the carved signs' style: two lines so the letters can be large, the shared
  // alphabet but for its own five-wide W (the shared one reads as an H and stays as it is), every line measured so it
  // sits inside the board with a margin. 2.3 m wide, centred on its origin, facing +z.
  const WATCH_W = ["10001", "10001", "10101", "11011", "10001"];
  const watchSignBoard = cached(() => {
    const G = BL.hubModels.SIGN_GLYPHS, glyphOf = (ch) => ch === "W" ? WATCH_W : ch === "M" ? BL.hubModels.CARVED_M : G[ch];
    const measure = (s) => { let n = -1; for (const ch of s) n += ch === " " ? 2 : glyphOf(ch)[0].length + 1; return n; };
    const LINES = ["Watch", "Block Frenzy"], W = 2.3, MARGIN = 0.16, BADGE = 6, cell = (W - MARGIN * 2) / Math.max(measure(LINES[0]) + BADGE + 2, measure(LINES[1])), ROW = 8 * cell, H = ROW * 2 + cell * 2;
    const planks = ["#7a4f2a", "#86592f", "#6f4726"], plankH = H / 3, parts = [];
    planks.forEach((c, k) => parts.push(bevelBox({ w: W + (k === 1 ? 0.08 : 0), h: plankH + 0.01, d: 0.12, color: c, bevel: 0.03, offset: { y: H / 2 - plankH * (k + 0.5) } })));
    parts.push(box({ w: W - MARGIN, h: H - cell, d: 0.02, color: "#3f2513", offset: { z: 0.07 } }));
    const ink = (x, y, w) => parts.push(box({ w, h: cell, d: 0.05, color: "#f5e6c0", emissive: 1, offset: { x, y, z: 0.1 } }));
    LINES.forEach((line, l) => {
      const n = measure(line) + (l === 0 ? BADGE + 2 : 0), base = H / 2 - cell * 1.5 - ROW * l;
      let cursor = -n * cell / 2;
      // The orange cube badge leads the first line, as on the hall's own sign.
      if (l === 0) { parts.push(box({ w: BADGE * cell, h: BADGE * cell, d: 0.05, color: "#f7931a", emissive: 1, offset: { x: cursor + BADGE * cell / 2, y: base - 2.5 * cell + cell / 2, z: 0.1 } })); cursor += (BADGE + 2) * cell; }
      for (const ch of line) {
        if (ch === " ") { cursor += cell * 2; continue; }
        const glyph = glyphOf(ch);
        for (let row = 0; row < glyph.length; row++) for (let col = 0; col < glyph[row].length; col++) {
          if (glyph[row][col] !== "1") continue;
          let run = 1;
          while (glyph[row][col + run] === "1") run++;
          ink(cursor + (col + run / 2) * cell, base - row * cell, run * cell);
          col += run - 1;
        }
        cursor += cell * (glyph[0].length + 1);
      }
    });
    return merge(...parts);
  });
  // The doorway to watch Block Frenzy (`BL.arcadeBlockWatch`): a timber set proud of the hall's east wall, like the hall's
  // own, with a vine along its lintel. The rock stays whole behind it; the scene hangs the portal and the sign in it.
  const blockWatchDoor = cached(() => {
    const { DOOR: D } = BL.arcadeBlockWatch, J = BL.hubModels, X = BLOCK_HALL.x1 - 0.3, Y = D.y, TOP = Y + D.h, round = [];
    for (const z of [D.z0 - 0.22, D.z1 + 0.22]) round.push(J.log(X, Y - 0.02, z, X, TOP + 0.05, z, 0.16, "#4c2831"), J.lashing(X, TOP - 0.45, z, 0, 1, 0, 0.16));
    round.push(J.log(X, TOP + 0.04, D.z0 - 0.42, X, TOP + 0.02, D.z1 + 0.42, 0.17, "#482938"));
    // The hanging sign's ropes, and the blade sign's bark arm out from the post over the hall.
    for (const z of [D.z - 0.85, D.z + 0.85]) round.push(J.log(BLOCK_HALL.x1 - 0.42, Y + BL.arcadeBlockWatch.SIGN_Y + 0.2, z, BLOCK_HALL.x1 - 0.42, TOP, z, 0.018, "#c9a36a"));
    const armY = Y + BL.arcadeBlockWatch.BLADE_Y + 0.42, armZ = D.z1 + 0.22;
    round.push(J.log(X, armY, armZ, BLOCK_HALL.x1 - 1.85, armY, armZ, 0.07, "#4c2831"), J.lashing(X, armY, armZ, 1, 0, 0, 0.08));
    return J.withJungle(shaded(round, []), (g) => {
      J.garland(g, J.sagPoints(X - 0.14, TOP + 0.14, D.z0 - 0.3, X - 0.14, TOP + 0.14, D.z1 + 0.3, 0.16), { r: 0.04, every: 0.45, size: 0.26, droop: 0.55, out: [-1, 0, 0], rand: mulberry32(7411) });
    });
  });
  const haunt = BL.models.cachedSteps(function* (slice = null) {
    const { z0, z1, y: Y, h: H, end, arena: A } = HAUNT, X0 = HALL.halfW, L = end - X0, TOP = Y + H, MID = (z0 + z1) / 2, J = BL.hubModels, TAU = Math.PI * 2;
    const rand = mulberry32(6601), crag = geometry(), flat = [], round = [], parts = [], glow = [];
    // The hallway's floor: packed earth level with the deck from its end, and crazy paving down the passage, cut by
    // unseen seeds past the walls so the stones stop short of them.
    flat.push(box({ w: end - 17.95, h: 0.5, d: z1 - z0 + 0.4, color: EARTH[3], emissive: 0.03, offset: { x: (end + 17.95) / 2, y: Y - 0.25, z: MID } }));
    const seeds = [];
    for (let x = X0 - 0.3; x < end + 0.5; x += 0.85) for (let z = z0 - 0.3; z < z1 + 0.5; z += 0.75) {
      const sx = x + (rand() - 0.5) * 0.3, sz = z + (rand() - 0.5) * 0.3;
      seeds.push([sx, sz, sx > X0 + 0.2 && sx < end - 0.3 && sz > z0 + 0.3 && sz < z1 - 0.3]);
    }
    yield* pause(slice);
    const stones = geometry();
    for (const { poly } of paving(seeds, 0.5)) flagstone(stones, poly, FLAGS[Math.floor(rand() * FLAGS.length)], FLAG_Y);
    flat.push(moved(stones, 0, Y, 0));
    // The hallway's walls and roof in the hall's rock: blocks a metre square, set back a little and bulging, the
    // walls laid round their paintings' panels, running on to the arena's wall.
    for (const side of [-1, 1]) { yield* pause(slice);
      const wall = side < 0 ? z0 : z1, n = [0, 0, -side];
      const painted = (i, j) => HAUNT_PAINTINGS.some(([s, a0, a1]) => s === side && X0 + i + 0.5 > a0 && X0 + i + 0.5 < a1 && j >= 1 && j < 3);
      layBlocks(L, Math.ceil(H), WALL_BLOCKS, rand, (i, j) => !painted(i, j), (i, j, w, h) => {
        const out = -rand() * 0.22, bulge = Math.min(w, h) > 1 ? 0.14 : 0.1;
        stone(crag, [X0 + i + w / 2, Y + j + h / 2, wall + n[2] * out], [1, 0, 0], UP, n, w + LAP, h + LAP, 0.9, 0.18, bulge, STONE[Math.floor(rand() * 3)]);
      });
    }
    yield* pause(slice);
    layBlocks(L, Math.round(z1 - z0), CEILING_BLOCKS, rand, () => true, (i, j, w, h) => {
      stone(crag, [X0 + i + w / 2, TOP - rand() * 0.06, z0 + j + h / 2], [1, 0, 0], [0, 0, 1], [0, -1, 0], w + LAP, h + LAP, 0.5, 0.22, 0.1 + rand() * 0.08, CEILING[Math.floor(rand() * 3)]);
    });
    yield* pause(slice);
    HAUNT_PAINTINGS.forEach(([side, a0, a1, paint], i) => {
      const art = geometry(), wall = side < 0 ? z0 : z1, cx = (a0 + a1) / 2, e = 0.18;
      stone(crag, [cx, Y + 2, wall], [1, 0, 0], UP, [0, 0, -side], a1 - a0, 2, 0.9, 0.08, 0, "#362942");
      paint(art, e);
      speckle(art, a1 - a0, 2, mulberry32(6620 + i), e);
      const relief = Art.relief(i, true);
      flat.push(moved(side < 0 ? relief : turnedY(relief, Math.PI), cx, Y + 2, wall - side * 0.012));
      flat.push(moved(side < 0 ? art : turnedY(art, Math.PI), cx, Y + 2, wall - side * 0.012));
    });
    // The mouth's timber set: bark log posts under a log lintel, bound with rope, a skull on each post's head
    // facing the hall with its sockets glowing the hunt's green.
    const PX = X0 + 0.35;
    for (const z of [z0 + 0.2, z1 - 0.2]) {
      round.push(J.log(PX, Y - 0.02, z, PX, TOP - 0.1, z, 0.16, "#4c2831"), J.lashing(PX, TOP - 0.45, z, 0, 1, 0, 0.16));
      const { cranium, jaw, sockets } = skull(1.15), at = (g) => moved(turnedY(g, -Math.PI / 2), PX - 0.17, Y + 2.15, z);
      parts.push(at(Art.skullMount()));
      round.push(at(cranium));
      parts.push(...jaw.map(at));
      for (const g of sockets) { for (const f of g.faces) { f.color = hexToRgb(HAUNT_GLOW); f.emissive = 0.9; } glow.push(at(g)); }
    }
    round.push(J.log(PX, TOP - 0.16, z0 - 0.15, PX, TOP - 0.18, z1 + 0.15, 0.17, "#482938"));
    // The jack-o'-lanterns along the walls' foot, [x, side, r], each turned toward the passage and a little toward
    // the mouth.
    for (const [x, side, r] of [[19.4, 1, 0.24], [22.3, -1, 0.26], [22.85, -1, 0.17], [25.7, 1, 0.25], [29.1, -1, 0.26], [32.5, 1, 0.22], [33, 1, 0.15]]) {
      const { shell, carving } = pumpkin(r), z = (side < 0 ? z0 : z1) - side * (r + 0.16), turn = side < 0 ? -0.5 : Math.PI + 0.5;
      round.push(moved(turnedY(shell, turn), x, Y, z));
      glow.push(moved(turnedY(carving, turn), x, Y, z));
    }
    // Bats asleep under the roof, hanging by their feet with their wings wrapped round them, eyes glowing red.
    yield* pause(slice);
    for (let k = 0; k < 7; k++) {
      const x = X0 + 1.5 + k * 2 + rand() * 1.2, z = MID + (rand() - 0.5) * 2.6, y = TOP - 0.06, t = rand() * TAU;
      const body = lathe({ profile: [[0, -0.2], [0.04, -0.18], [0.06, -0.12], [0.055, -0.04], [0.03, 0], [0, 0.01]], segments: 8, color: "#2b2326" });
      const wings = [-1, 1].map((f) => moved(turnedY(prism(ccw([[0, -0.19], [f * 0.075, -0.15], [f * 0.03, -0.01]]), 0.012, "#3a2c30"), f * 0.35), f * 0.03, 0, 0.01));
      const ears = [-1, 1].map((f) => moved(prism(ccw([[-0.015, 0], [0.015, 0], [0, -0.04]]), 0.01, "#2b2326"), f * 0.025, -0.19, 0.01));
      round.push(moved(turnedY(body, t), x, y, z));
      for (const g of [...wings, ...ears, Art.bat()]) parts.push(moved(turnedY(g, t), x, y, z));
      for (const f of [-1, 1]) glow.push(moved(turnedY(box({ w: 0.012, h: 0.012, d: 0.01, color: "#ff3a2a", emissive: 1, offset: { x: f * 0.02, y: -0.16, z: 0.05 } }), t), x, y, z));
    }
    // Cobwebs across the hallway's top corners, facing the mouth: strands out from the corner and rings sagging
    // between them.
    for (const [x, side, R] of [[19.2, -1, 0.75], [23.1, 1, 0.6], [26.2, -1, 0.85], [29.6, 1, 0.7], [33.4, -1, 0.9], [33.4, 1, 0.75]]) {
      const web = cobweb(R);
      flat.push(placed(side < 0 ? mirroredX(web) : web, [0, 0, -1], [0, -1, 0], [x, TOP - 0.02, side < 0 ? z0 + 0.05 : z1 - 0.05]));
    }
    // The arena: a round of dark flagstones in rings, the island's size, on a bed of darker grit a hair under the
    // hallway's earth, so the two meet in the mouth without fighting.
    yield* pause(slice);
    flat.push(box({ w: A.r * 2 + 2, h: 0.5, d: A.r * 2 + 2, color: "#191716", emissive: 0.02, offset: { x: A.x, y: Y - 0.254, z: A.z } }));
    const ground = geometry(), G = 0.04, P = (r, a) => [A.x + Math.cos(a) * r, A.z + Math.sin(a) * r];
    flagstone(ground, Array.from({ length: 8 }, (_, k) => P(1.1, k / 8 * TAU)), NIGHT_FLAGS[0], 0.02);
    for (let r0 = 1.15; r0 < A.r; r0 += 1.6) { yield* pause(slice);
      const r1 = Math.min(A.r + 0.4, r0 + 1.6) - G, n = Math.max(6, Math.round(Math.PI * (r0 + r1) / 1.9)), off = rand();
      for (let k = 0; k < n; k++) {
        const a0 = (k + off) / n * TAU + G / r0, a1 = (k + 1 + off) / n * TAU - G / r0, am = (a0 + a1) / 2;
        flagstone(ground, [P(r0 + G, a0), P(r0 + G, a1), P(r1, a1), P(r1, am), P(r1, a0)], NIGHT_FLAGS[Math.floor(rand() * 4)], 0.012 + rand() * 0.012);
      }
    }
    flat.push(moved(ground, 0, Y, 0));
    // Its wall: the hallway's rock in blocks a metre square round it, `wall` high, open in the hallway's mouth; in each bay
    // between its torches either a steel door (`ARENA_DOORS`, where the scene stands `steelDoor`) or a painting on
    // stone smoothed flush for it (`ARENA_PAINTINGS` in turn).
    yield* pause(slice);
    const cols = Math.round(TAU * A.r), dA = TAU / cols, mouth = Math.round((z1 - z0) / (dA * A.r)), A0 = Math.PI + mouth * dA / 2, bays = [];
    for (let k = 1; k < A.torches; k++) bays.push({ k, c0: Math.round(k * cols / A.torches - mouth / 2 - BAY_W / 2), door: ARENA_DOORS.includes(k) });
    const inBay = (i, j) => bays.some(({ c0, door }) => i >= c0 && i < c0 + BAY_W && (door ? j < DOOR_ROWS : j >= 1 && j < 5));
    layBlocks(cols, A.wall, WALL_BLOCKS, rand, (i, j) => !(i >= cols - mouth && j < H) && !inBay(i, j), (i, j, w, h) => {
      const a = A0 + (i + w / 2) * dA, c = Math.cos(a), sn = Math.sin(a), R = A.r + rand() * 0.22;
      stone(crag, [A.x + c * R, Y + j + h / 2, A.z + sn * R], [-sn, 0, c], UP, [-c, 0, -sn], w * dA * A.r + LAP, h + LAP, 0.9, 0.18, Math.min(w, h) > 1 ? 0.14 : 0.1, STONE[Math.floor(rand() * 3)]);
    });
    yield* pause(slice);
    const doors = [], perches = [{ x: A.x - A.r, y: Y + A.wall, z: A.z, turn: Math.PI / 2 }], totems = [], letters = GARGOYLE_WORDS.replace(/ /g, "");
    for (let k = 0; k < ARENA_TOTEMS.n; k++) {
      const a = Math.PI / 4 + k * Math.PI / 2, c = Math.cos(a), sn = Math.sin(a);
      flat.push(moved(turnedY(Art.obelisk(), Math.atan2(-c, -sn)), A.x + c * ARENA_TOTEMS.r, Y, A.z + sn * ARENA_TOTEMS.r));
      totems.push({ x: A.x + c * ARENA_TOTEMS.r, y: Y, z: A.z + sn * ARENA_TOTEMS.r, turn: Math.atan2(-c, -sn), elixir: { x: c * (ARENA_TOTEMS.r - ELIXIR_OUT), y: ELIXIR_Y, z: sn * (ARENA_TOTEMS.r - ELIXIR_OUT) } });
    }
    let painted = 0;
    for (const { k, c0, door } of bays) {
      const a = A0 + (c0 + BAY_W / 2) * dA, c = Math.cos(a), sn = Math.sin(a), ex = [-sn, 0, c], n = [-c, 0, -sn], w = BAY_W * dA * A.r;
      if (k % GARGOYLE_EVERY === 0) perches.push({ x: A.x + c * A.r, y: Y + A.wall, z: A.z + sn * A.r, turn: Math.atan2(-c, -sn) });
      // Cobwebs across the bay's top corners, one or both, in the corners of a door's opening or a painting's panel.
      const [cx, cy, out] = door ? [DOOR.w / 2 - DOOR.post, DOOR.h, 0.2] : [w / 2, 5, 0.03], m = [sn, 0, -c], down = [0, -1, 0];
      for (const f of [-1, 1]) {
        if (rand() < 0.3) continue;
        const web = cobweb(0.7 + rand() * 0.5), at = [A.x + c * A.r + n[0] * out + ex[0] * f * cx, Y + cy - 0.03, A.z + sn * A.r + n[2] * out + ex[2] * f * cx];
        flat.push(placed(f > 0 ? web : mirroredX(web), m, down, at));
      }
      if (door) { doors.push({ x: A.x + c * A.r, y: Y, z: A.z + sn * A.r, turn: Math.atan2(-c, -sn) }); continue; }
      const { paint, words } = ARENA_PAINTINGS[painted % ARENA_PAINTINGS.length], at = [A.x + c * A.r, Y + 3, A.z + sn * A.r], art = geometry();
      stone(crag, at, ex, UP, n, w, 4, 0.9, 0.08, 0, ARENA_PANEL);
      paint(art, 0.22);
      if (painted >= ARENA_PAINTINGS.length && !words) mirroredX(art);
      speckle(art, w, 4, mulberry32(6640 + painted), 0.22);
      flat.push(placed(Art.seal(w), ex, UP, at));
      flat.push(placed(art, ex, UP, [at[0] + n[0] * 0.012, at[1], at[2] + n[2] * 0.012]));
      painted++;
    }
    // The ghost's chalk ring in the middle, its candles, and a heap of skulls and bones at each quarter outside it.
    yield* pause(slice);
    const ring = geometry();
    flat.push(moved(Art.altar(ARENA_RING), A.x, Y, A.z));
    daubStroke(ring, Array.from({ length: 61 }, (_, k) => { const a = k / 60 * TAU; return [A.x + Math.cos(a) * ARENA_RING, -(A.z + Math.sin(a) * ARENA_RING)]; }), 0.07, EARTH_CHALK, 0.35);
    flat.push(moved(turnedX(ring, -Math.PI / 2), 0, Y + 0.026, 0));
    for (let k = 0; k < 9; k++) { const a = (k + 0.5) / 9 * TAU; candle(A.x + Math.cos(a) * ARENA_RING, Y + 0.02, A.z + Math.sin(a) * ARENA_RING, 0.12 + (k % 3) * 0.05, round, glow); }
    for (let k = 0; k < 4; k++) { const a = (k + 0.5) / 4 * TAU; boneHeap(A.x + Math.cos(a) * (ARENA_RING + 1), Y + 0.02, A.z + Math.sin(a) * (ARENA_RING + 1), Math.atan2(-Math.cos(a), -Math.sin(a)), rand, round, parts, glow); }
    // Jack-o'-lanterns at the wall's foot between its torches, each facing the middle.
    for (let k = 0; k < A.torches; k++) {
      const a = Math.PI + k / A.torches * TAU + (rand() - 0.5) * 0.08, c = Math.cos(a), sn = Math.sin(a), r = 0.2 + rand() * 0.1;
      if (!k || ARENA_DOORS.includes(k)) continue;
      const { shell, carving } = pumpkin(r), x = A.x + c * (A.r - 0.35 - r), z = A.z + sn * (A.r - 0.35 - r), turn = Math.atan2(-c, -sn);
      round.push(moved(turnedY(shell, turn), x, Y + 0.02, z));
      glow.push(moved(turnedY(carving, turn), x, Y + 0.02, z));
    }
    perches.forEach((p, k) => { p.letter = letters[k] || ""; });
    return { rock: shaded([crag], flat), props: shaded(round, parts), glass: unshadowed(merge(...glow)), doors, perches, totems };
  });
  // The hall's fires, all the light the Oogas have, each burning in a `blaze` but the gourds, which glow from inside.
  // Tiki torches on the hall's posts (`POST_TORCHES`, [side, z]: each post whose bay holds nothing a flame would
  // crowd): a bamboo pole on two timber brackets bound to the post with rope, leaning out into the hall, a woven cup
  // on its head; under the deck, a bamboo torch bound up the front of each column beside a dart board, its head
  // leaning toward the board, the flame over head height and under the deck's bearer. Carved tiki torches either side
  // of the doorway and, taller by `rise`, on the stage's lower step
  // either side of the games (`TIKIS`, [x, y, z, turn, rise]): a log pole on a stone foot, carved at the top into a
  // grinning face banded in red earth, turned to `turn`, the cup lashed on its head. Fire bowls of pale carved stone
  // on squat stone pedestals (`BOWLS`, [x, y, z]) on the stump's roots either side of the jackpot wheel's footing,
  // lighting the back room, and up on the deck either end of the dark cabinets against the back wall, charred sticks
  // across their embers. Each tiki and bowl leaves 2.3 m to anything a walker could pass. And bottle gourds hung from
  // the rock on lianas in a rope sling (`LAYOUT.lanterns`, some
  // higher, some lower), a band of triangles carved round their bellies and the fire glowing through their skins.
  // `frame` is everything that does not flicker, `glass` the gourds' carved holes and the bowls' embers; `flames`
  // where each flame burns, [x, y, z, size]; `lights` a point at each fire, [x, y, z] in turn, and `kinds` which fire
  // each is (0 a torch, 1 a bowl, 2 a gourd), for the scene's light pool; `footprints` the tikis' and bowls' feet and
  // the columns' torches (each one's reach in front of its column), [x, z, radius, floor y], for its walkers.
  const POST_TORCHES = [[-1, -11.3], [-1, -1.1], [-1, 2.3], [1, -11.3], [1, -8.5], [1, -4.5], [1, -1.1]];
  const TIKIS = [[-2.78, 0, HALL.front - 0.48, Math.PI, 0], [2.78, 0, HALL.front - 0.48, Math.PI, 0], [-4.31, STAGE.low, -8.42, 0, 0.3], [4.31, STAGE.low, -8.42, 0, 0.3]];
  const BOWLS = [[-2.4, 0, -12.2], [2.4, 0, -12.2], [-6.5, MEZZ.y, HALL.back + 0.55], [6.5, MEZZ.y, HALL.back + 0.55]];
  // A gourd's profile, [radius, height] from its foot, 0.565 tall before `GOURD_S`; and the row of faces round its
  // belly carved in a band of triangles, one a face all pointing up like a row of teeth, so none reads as a face.
  const GOURD = [[0, 0], [0.09, 0.008], [0.16, 0.045], [0.195, 0.1], [0.2, 0.16], [0.185, 0.22], [0.15, 0.275], [0.1, 0.315], [0.075, 0.35], [0.085, 0.43], [0.075, 0.5], [0.042, 0.55], [0, 0.565]];
  const GOURD_S = 1.3;
  const GOURD_BAND = 3;
  // The rock of the island's Arcade cave (#554), as the hall's copy of it past its doors: its walls with their alcoves,
  // roof and mouth, in the mouth's frame (+z out of the cave, the doors at -5.6), glowing the cave's own dark colours
  // since the hall's fires don't reach it. Its floor is `caveFloor(1)` and its cabinets are `arcadeEntrance.yard`'s.
  const caveRoom = cached(() => {
    const ROCK = "#131329", ROOF = "#1d1529", DOORS = -5.6, MOUTH = 0.5, HW = 3.25, DEEP = 0.6, H = 4, HIGH = 2.75, WIDE = 1.5, ALONG = BL.arcadeCabinets.NICHE.along;
    const lit = (w, h, d, x, y, z, color = ROCK) => box({ w, h, d, color, emissive: 1, offset: { x, y, z } }), parts = [];
    parts.push(lit(HW * 2 + DEEP * 2 + 0.4, 0.2, MOUTH - DOORS, 0, H + 0.1, (MOUTH + DOORS) / 2, ROOF));
    const THICK = DEEP + 0.4;
    for (const s of [-1, 1]) {
      // The wall's runs between the alcoves, thick enough to be the alcoves' sides, then each alcove's back and lintel.
      const span = (a0, a1) => { if (a1 - a0 > 0.01) parts.push(lit(THICK, H, a1 - a0, s * (HW + THICK / 2), H / 2, -(a0 + a1) / 2)); };
      let from = -MOUTH;
      for (const a of ALONG) {
        span(from, a - WIDE / 2);
        parts.push(lit(0.2, HIGH, WIDE, s * (HW + DEEP + 0.1), HIGH / 2, -a), lit(THICK, H - HIGH, WIDE, s * (HW + THICK / 2), (H + HIGH) / 2, -a));
        from = a + WIDE / 2;
      }
      span(from, -DOORS);
      parts.push(lit(HW + THICK - 2.5, H, 0.3, s * (2.5 + (HW + THICK - 2.5) / 2), H / 2, MOUTH + 0.15));
    }
    parts.push(lit(5, H - 3, 0.3, 0, (H + 3) / 2, MOUTH + 0.15));
    // Grass from the floor's end to the mouth, for a hall with no photograph of the mainland to hang at the floor's end.
    parts.push(lit(HW * 2, 0.02, MOUTH, 0, -0.004, MOUTH / 2, "#2f4a18"));
    // Its overhead string lights.
    for (const x of [-2.35, 2.35]) for (let z = -1.5; z >= -5.2; z -= 0.6) parts.push(box({ w: 0.11, h: 0.14, d: 0.11, color: "#ff2a1e", emissive: 1, offset: { x, y: 3.56, z } }));
    return merge(...parts);
  });
  const lanterns = BL.models.cachedSteps(function* (slice = null) {
    const J = BL.hubModels, round = [], flat = [], glow = [], flames = [], lights = [], kinds = [], footprints = [], ties = [], leaf = mulberry32(1707);
    // Its light `lift` over the flame, and `out` in front of it along +z where a fire against the back wall spills.
    const fire = (x, y, z, size, kind, lift, out = 0) => { flames.push([x, y, z, size]); lights.push(x, y + lift, z + out); kinds.push(kind); };
    // A woven cup of radius r on a pole's head at (x, y, z): the basket in two close straw tones narrowing onto the
    // pole, its rope rim and the dark pitch the flame stands on. Returns the flame's foot.
    Art.lamps(flat,BOWLS,TIKIS);
    const cup = (x, y, z, r) => {
      flat.push(Art.crown(x,y+r*1.15,z,r*1.18,6));
      const basket = lathe({ profile: [[r * 0.4, 0], [r * 0.72, r * 0.45], [r * 0.98, r * 1.15], [r * 1.08, r * 1.5]], segments: 10, color: "#d98645" }), weave = hexToRgb("#9f7634");
      basket.faces.forEach((f, k) => { if ((k + Math.floor(k / 10)) % 2) f.color = weave; });
      round.push(moved(basket, x, y, z), moved(torus(r * 1.08, r * 0.14, "#c9a36a", 0, 10, 4), x, y + r * 1.5, z));
      round.push(moved(lathe({ profile: [[r * 1.02, r * 1.36], [0, r * 1.44]], segments: 10, color: "#1c120c" }), x, y, z));
      return y + r * 1.38;
    };
    for (const [s, z] of POST_TORCHES) { yield* pause(slice);
      const post = s * (HALL.halfW - 0.49), foot = s * (HALL.halfW - 0.66), head = s * (HALL.halfW - 0.84);
      round.push(J.bamboo(foot, 2.25, z, head, 3.45, z, 0.045));
      for (const y of [2.5, 3.1]) {
        const px = foot + (head - foot) * (y - 2.25) / 1.2;
        flat.push(bevelBox({ w: Math.abs(post - px) + 0.1, h: 0.09, d: 0.14, color: TIMBER_DK, bevel: 0.02, offset: { x: (post + px) / 2, y, z } }));
        if (y > 3) round.push(J.lashing(px, y, z, head - foot, 1.2, 0, 0.045));
      }
      fire(head, cup(head, 3.45, z, 0.1), z, 1, 0, 0.3);
    }
    // The haunted hallway's torches (`HAUNT.torches`), staggered down its two walls, and the arena's all round its
    // wall, either side of the hallway's mouth: a bamboo pole on two timber brackets out of the rock at (x, z),
    // leaning out along (nx, nz) over the floor, its cup's fire over head height.
    const wallTorch = (x, z, nx, nz, y0, y1) => {
      const at = (d, y) => [x + nx * d, y, z + nz * d], turnA = Math.atan2(nx, nz);
      round.push(J.bamboo(...at(0.16, y0), ...at(0.42, y1), 0.045));
      for (const y of [y0 + 0.25, y0 + 0.85]) {
        const d = 0.16 + 0.26 * (y - y0) / (y1 - y0);
        flat.push(moved(turnedY(bevelBox({ w: 0.14, h: 0.09, d: d + 0.1, color: TIMBER_DK, bevel: 0.02, offset: { z: d / 2 } }), turnA), x, y, z));
        if (y > y0 + 0.5) round.push(J.lashing(...at(d, y), nx * 0.26, y1 - y0, nz * 0.26, 0.045));
      }
      const [hx, , hz] = at(0.42, y1);
      fire(hx, cup(hx, y1, hz, 0.1), hz, 1, 0, 0.3);
    };    for (const [x, z, n] of BLOCK_HALL.torches) wallTorch(x, z, n, 0, BLOCK_HALL.y + 1.15, BLOCK_HALL.y + 2.35);

    for (const [x, side] of HAUNT.torches) { yield* pause(slice); wallTorch(x, side < 0 ? HAUNT.z0 : HAUNT.z1, 0, -side, HAUNT.y + 1.45, HAUNT.y + 2.45); }
    const A = HAUNT.arena;
    for (let k = 0; k < A.torches; k++) { yield* pause(slice);
      const a = Math.PI + (k + 0.5) / A.torches * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      wallTorch(A.x + c * A.r, A.z + sn * A.r, -c, -sn, HAUNT.y + 1.9, HAUNT.y + 3);
    }
    const backRow = Math.min(...MEZZ_POSTS.map(([, z]) => z));
    for (const { x: bx } of LAYOUT.darts) { for (const [px, pz] of MEZZ_POSTS) { yield* pause(slice);
      if (pz !== backRow || Math.abs(px - bx) > 2) continue;
      const s = Math.sign(bx - px), z = pz + 0.24, head = [px + s * 0.12, 2.1, z + 0.14];
      round.push(J.bamboo(px + s * 0.02, 1.4, z, ...head, 0.04));
      for (const y of [1.48, 1.66]) { round.push(J.lashing(px, y, pz, 0, 1, 0, 0.24)); }
      fire(head[0], cup(...head, 0.09), head[2], 1, 0, 0.3, 0.35);
      footprints.push([px + s * 0.05, pz + 0.41, 0.17, 0]);
    } }
    for (const [x, y0, z, t, rise] of TIKIS) { yield* pause(slice);
      round.push(moved(turn([[0.22, 0], [0.22, 0.07], [0.15, 0.12], [0, 0.12]], 12, STONE[2]), x, y0, z));
      round.push(J.log(x, y0 + 0.08, z, x, y0 + 1.6 + rise, z, 0.08, "#522635"));
      const y = y0 + rise;
      round.push(J.log(x, y + 1.58, z, x, y + 2.14, z, 0.125, "#7a5030"));
      for (const h of [1.64, 2.07]) { round.push(moved(torus(0.128, 0.022, "#b8402e", 0, 12, 4), x, y + h, z)); }
      // The face, carved toward +z and turned to `t`: a heavy brow over two bone eyes striped in red earth, the nose,
      // and a grin of bone teeth.
      const eyes = [-1, 1].flatMap((sx) => [
        moved(turnedX(turn([[0.038, 0], [0.038, 0.012], [0, 0.02]], 10, BONE), Math.PI / 2), sx * 0.052, 1.88, 0.112),
        moved(turnedX(turn([[0.018, 0], [0.018, 0.008], [0, 0.012]], 8, "#1c1410"), Math.PI / 2), sx * 0.052, 1.88, 0.13)
      ]);
      const carved = [
        bevelBox({ w: 0.22, h: 0.05, d: 0.06, color: "#4a2e18", bevel: 0.015, offset: { y: 1.955, z: 0.1 } }),
        moved(prism(ccw([[0, 0.05], [0.035, -0.04], [-0.035, -0.04]]), 0.05, "#6a4226"), 0, 1.81, 0.115),
        box({ w: 0.17, h: 0.05, d: 0.03, color: "#1c1410", offset: { y: 1.71, z: 0.112 } }),
        ...[-0.05, 0, 0.05].map((bx) => box({ w: 0.03, h: 0.03, d: 0.02, color: BONE, offset: { x: bx, y: 1.722, z: 0.128 } })),
        ...[-1, 1].map((sx) => box({ w: 0.05, h: 0.012, d: 0.02, color: "#b8402e", offset: { x: sx * 0.052, y: 1.835, z: 0.118 } }))
      ];
      round.push(...eyes.map((g) => moved(turnedY(g, t), x, y, z)));
      flat.push(...carved.map((g) => moved(turnedY(g, t), x, y, z)));
      fire(x, cup(x, y + 2.14, z, 0.13), z, 1.15, 0, 0.35);
      footprints.push([x, z, 0.22, y0]);
    }
    for (const [x, y, z] of BOWLS) { yield* pause(slice);
      round.push(moved(turn([[0.34, 0], [0.34, 0.09], [0.27, 0.15], [0.23, 0.3], [0.22, 0.5], [0.27, 0.58], [0.31, 0.64], [0, 0.66]], 12, STONE[1]), x, y, z));
      round.push(moved(torus(0.232, 0.026, "#b8402e", 0, 12, 4), x, y + 0.4, z));
      round.push(moved(turn([[0.2, 0.64], [0.38, 0.7], [0.47, 0.82], [0.49, 0.9], [0.44, 0.93], [0.4, 0.86], [0, 0.82]], 14, "#7a6a58"), x, y, z));
      glow.push(moved(lathe({ profile: [[0.41, 0.84], [0.26, 0.9], [0, 0.92]], segments: 14, color: "#ff7a28", emissive: 1 }), x, y, z));
      for (let k = 0; k < 3; k++) {
        const a = k * 2.1 + 0.4, c = Math.cos(a), sn = Math.sin(a);
        round.push(along(lathe({ profile: [[0, 0], [0.035, 0], [0.035, 0.56], [0, 0.56]], segments: 6, color: "#2a1c14" }), x - c * 0.3, y + 0.9, z - sn * 0.3, c, 0.14, sn));
      }
      fire(x, y + 0.9, z, 1.7, 1, 0.5);
      footprints.push([x, z, 0.52, y]);
    }
    // The gourds: the shell's faces two-tone in ribs and lit a little from within, as a gourd glows round its fire,
    // and where the carving cuts one, that face's triangle (the rest of the face kept round it) moves to the holes.
    const S = GOURD_S, segs = 8, skin = hexToRgb("#f49638"), rib = hexToRgb("#cd5541"), neck = hexToRgb("#9c4c32"), lit = hexToRgb("#ffbe48");
    const radiusAt = (h) => {
      for (let k = 1; k < GOURD.length; k++) if (GOURD[k][1] >= h) { const [r0, h0] = GOURD[k - 1], [r1, h1] = GOURD[k]; return r0 + (r1 - r0) * (h - h0) / (h1 - h0); }
      return 0;
    };
    yield* pause(slice);
    LAYOUT.lanterns.forEach(([x, z, dy]) => {
      const y = LANTERN_Y + dy, shell = lathe({ profile: GOURD.map(([r, h]) => [r * S, h * S]), segments: segs, color: "#f49638" }), v = shell.verts, kept = [], holes = geometry();
      const mid = (a, b) => { v.push((v[a * 3] + v[b * 3]) / 2, (v[a * 3 + 1] + v[b * 3 + 1]) / 2, (v[a * 3 + 2] + v[b * 3 + 2]) / 2); return v.length / 3 - 1; };
      const hole = (ids) => face(holes, ids.map((i) => pushVert(holes, v[i * 3], v[i * 3 + 1], v[i * 3 + 2])), lit, { emissive: 0.8 });
      shell.faces.forEach((f, k) => {
        const p = Math.floor(k / segs), s = k % segs, [a, b, c, d] = f.i;
        f.color = p > 7 ? neck : s % 2 ? rib : skin;
        f.emissive = 0.28;
        if (p === GOURD_BAND) { const m = mid(b, c); hole([a, m, d]); kept.push({ ...f, i: [a, b, m] }, { ...f, i: [m, c, d] }); }
        else kept.push(f);
      });
      shell.faces = kept;
      flat.push(Art.crown(x,y+0.099,z,0.307,8),beam(x,y,z,x,y-0.25,z,0.018,ROPE),
        moved(ball(0.058,EARTH_RED,6),x,y-0.26,z));
      const top = y + GOURD[GOURD.length - 1][1] * S;
      round.push(moved(shell, x, y, z), moved(lathe({ profile: [[0.05, 0], [0.042, 0.06], [0, 0.065]], segments: 8, color: "#4a2e18" }), x, top - 0.02, z), moved(torus(0.088 * S + 0.008, 0.014, "#c9a36a", 0, 8, 4), x, y + 0.44 * S, z));
      glow.push(moved(holes, x, y, z), moved(lathe({ profile: [[0, -0.004], [0.08, -0.004]], segments: 8, color: "#ffbe48", emissive: 1 }), x, y, z));
      ties.push([x, y, z, top]);
      lights.push(x, y + 0.25, z);
      kinds.push(2);
    });
    yield* pause(slice);
    const frame = J.withJungle(shaded(round, flat), (g) => {
      // Each gourd's vine down from the rock to its stopper, leaves where it leaves the rock, and its sling: three
      // strands of rope from the collar at its neck down round its belly to meet under it.
      for (const [x, y, z, top] of ties) {
        J.liana(g, [[x, HALL.h + 0.02, z], [x + 0.05, (HALL.h + top) / 2, z - 0.04], [x, top + 0.04, z]], 0.03, 0.022, "#2f5424");
        J.sprig(g, x, HALL.h - 0.1, z, 0, -1, 0, 3, 0.3, leaf);
        for (let k = 0; k < 3; k++) {
          const a = k / 3 * Math.PI * 2 + 0.3, c = Math.cos(a), sn = Math.sin(a);
          J.liana(g, [0.44, 0.3, 0.16, 0].map((h) => { const r = radiusAt(h) * S + 0.02; return [x + c * r, y + h * S, z + sn * r]; }), 0.012, 0.012, "#c9a36a");
        }
      }
    });
    return { frame, glass: unshadowed(merge(...glow)), flames, lights, kinds, footprints };
  });
  // The hall's bays down its length, 3.4 m apart from `BAY_Z`: the gourds hang in rows on them, the ceiling's clusters
  // between them and the pool tables' lamps from them.
  const BAY_Z = -21.5;
  // Its spine, [z, y] in its own frame from the tail's tip to the skull; `spineAt(z)` the height of its back there.
  const MAMMOTH_SPINE = [[-3.2, -1.08], [-3.05, -0.75], [-2.8, -0.42], [-2.45, -0.2], [-1.9, -0.08], [-1.1, 0.16], [-0.2, 0.46], [0.7, 0.72], [1.35, 0.78], [1.8, 0.6], [2.1, 0.38]];
  const spineAt = (z) => {
    const P = MAMMOTH_SPINE;
    for (let k = 1; k < P.length; k++) if (P[k][0] >= z) return P[k - 1][1] + (P[k][1] - P[k - 1][1]) * (z - P[k - 1][0]) / (P[k][0] - P[k - 1][0]);
    return P[P.length - 1][1];
  };
  const STALACTITE = ["#74638d", "#997f95", "#635f93"];
  const ROOT_TONE = "#874b33";
  const MOSS = ["#165552", "#227362", "#339361", "#76af57"].map(hexToRgb);
  // A mammoth's tusk `len` long and `r` thick at its root on the origin, tapering to a blunt tip, in the (z, y) plane:
  // it leaves heading `dip` radians below +z, down and forward, and curls up through `curl` radians, tighter toward
  // the tip, so it sweeps forward, rises and hooks back over itself. A round part; the trim's `boneTusk` instead rises
  // straight up +y and only hooks over at its tip.
  const mammothTusk = (len, r, dip, curl) => {
    const n = 14, rows = [[0, 0]], ang = [], pz = [0], py = [0];
    for (let k = 0; k <= n; k++) { ang.push(-dip + curl * (k / n) ** 1.3); rows.push([r * (1 - 0.8 * (k / n) ** 1.2), k / n * len]); }
    rows.push([0, len]);
    for (let k = 1; k <= n; k++) { const m = (ang[k - 1] + ang[k]) / 2; pz.push(pz[k - 1] + Math.cos(m) * len / n); py.push(py[k - 1] + Math.sin(m) * len / n); }
    // Each ring of the straight lathe stands on the curve, turned with it.
    const geo = turn(rows, 10, BONE), v = geo.verts;
    for (let i = 0; i < v.length; i += 3) {
      const k = Math.round(v[i + 1] / len * n), z = v[i + 2];
      v[i + 1] = py[k] - z * Math.cos(ang[k]); v[i + 2] = pz[k] + z * Math.sin(ang[k]);
    }
    return geo;
  };
  const ceiling = BL.models.cachedSteps(function* (slice = null) {
    const J = BL.hubModels, M = MAMMOTH_AT, round = [], mammoth = [], bones = [], rand = mulberry32(1110), leaf = mulberry32(1111), roots = [];
    // A point in the mammoth's frame, in the hall.
    const at = (x, y, z) => [M.x + z, M.y + y, M.z - x];
    // An ellipsoid in the mammoth's frame at (x, y, z), radii rx, ry, rz, tipped `tilt` about x, in `segs` segments
    // (the small ones fewer).
    const blob = (x, y, z, rx, ry, rz, color = BONE, tilt = 0, segs = 10) => {
      const n = segs > 7 ? 6 : 4, g = lathe({ profile: Array.from({ length: n + 1 }, (_, k) => [Math.sin(k / n * Math.PI), -Math.cos(k / n * Math.PI)]), segments: segs, color });
      for (let i = 0; i < g.verts.length; i += 3) { g.verts[i] *= rx; g.verts[i + 1] *= ry; g.verts[i + 2] *= rz; }
      mammoth.push(moved(turnedX(g, tilt), x, y, z));
    };
    // A bone through `pts` in the mammoth's frame, r0 thick at its first point and r1 at its last, a knob at each end
    // of a limb bone.
    const bone = (pts, r0, r1, knobs = false) => {
      bones.push([pts.map((p) => at(...p)), r0, r1]);
      if (knobs) for (const p of [pts[0], pts[pts.length - 1]]) blob(...p, r0 * 1.45, r0 * 1.45, r0 * 1.45, BONE, 0, 7);
    };
    // The skull: the cranium under its high dome, the face below it holding the tusks' sheaths, the trunk socket high
    // in the face in a rim of bone, the eye sockets under their brows and the cheek bones, the jaw hung open under
    // them, and the tusks.
    yield* pause(slice);
    blob(0, 0.12, 2.55, 0.5, 0.62, 0.52, BONE, -0.25);
    blob(0, 0.7, 2.36, 0.37, 0.42, 0.38, BONE, -0.5);
    blob(0, -0.42, 2.92, 0.42, 0.5, 0.34, BONE, 0.3);
    blob(0, 0.18, 3.02, 0.15, 0.19, 0.08, "#3a2c20", 0, 8);
    mammoth.push(moved(turnedX(torus(0.17, 0.045, BONE, 0, 12, 5), Math.PI / 2), 0, 0.18, 3.04));
    for (const sx of [-1, 1]) {
      blob(sx * 0.43, 0.08, 2.8, 0.08, 0.13, 0.13, "#34243e", 0, 7);
      mammoth.push(moved(glowing(ball(0.058, "#69ffdd", 8), 1), sx * 0.494, 0.055, 2.81));
      for (const t of [0.58, 0.86]) mammoth.push(along(torus(0.172, 0.019, t < 0.7 ? "#ffc458" : "#62f7de", 0.86, 12, 5),
        sx * (0.2 + t * 0.05), -0.5 - t * 0.32, 3 + t * 0.12, sx * 0.05, -0.32, 0.12));
      blob(sx * 0.4, 0.26, 2.78, 0.1, 0.07, 0.17, BONE, 0, 7);
      bone([[sx * 0.42, -0.08, 2.98], [sx * 0.47, -0.13, 2.68], [sx * 0.41, -0.1, 2.36]], 0.05, 0.045);
      bone([[sx * 0.2, -0.5, 3], [sx * 0.25, -0.82, 3.12]], 0.17, 0.16);
      mammoth.push(moved(turnedY(turnedZ(mammothTusk(3.5, 0.15, 1.2, 3.8), sx * 0.4), sx * 0.26), sx * 0.25, -0.82, 3.12));
    }
    bone([[-0.3, -0.3, 2.28], [-0.27, -0.66, 2.45], [-0.13, -0.8, 2.62], [0.13, -0.8, 2.62], [0.27, -0.66, 2.45], [0.3, -0.3, 2.28]], 0.085, 0.085);
    // The spine: a cord from the tail's tip to the skull strung with a vertebra every fifth of a metre, smaller down
    // the tail, with a spine standing up from each along the back, tallest over the shoulders' hump.
    bone(MAMMOTH_SPINE.map(([z, y]) => [0, y, z]), 0.035, 0.06);
    for (let z = -3.15; z < 2.1; z += 0.2) { yield* pause(slice);
      const y = spineAt(z), dy = spineAt(z + 0.05) - spineAt(z - 0.05), r = z < -2.45 ? 0.05 + (z + 3.15) * 0.07 : 0.11;
      mammoth.push(along(lathe({ profile: [[0, -0.07], [r * 0.9, -0.065], [r, 0], [r * 0.9, 0.065], [0, 0.07]], segments: 8, color: BONE }), 0, y, z, 0, dy, 0.1));
      if (z > -2.5 && z < 1.95) { const h = 0.12 + 0.48 * Math.exp(-(((z - 0.8) / 1.0) ** 2)); bone([[0, y + 0.05, z], [0, y + 0.05 + h, z - 0.1]], 0.045, 0.02); }
    }
    // Ten pairs of ribs, the middle ones longest, sweeping back a little as they curve down to leave the belly open.
    [0.78, 0.9, 0.97, 1, 1, 0.98, 0.94, 0.87, 0.79, 0.7].forEach((f, k) => {
      const z = 1.5 - k * 0.31, y = spineAt(z) - 0.04;
      if(k<8) for(const sx of [-1,1]) bone([[sx*0.4*f,y-1.42*f,z-0.21],[0,-1.14,z-0.21]],0.033,0.04);
      for (const sx of [-1, 1]) bone([[sx * 0.08, y, z], [sx * 0.34, y - 0.02, z - 0.03], [sx * 0.7 * f, y - 0.32 * f, z - 0.08], [sx * 0.82 * f, y - 0.78 * f, z - 0.14], [sx * 0.7 * f, y - 1.2 * f, z - 0.19], [sx * 0.4 * f, y - 1.42 * f, z - 0.21]], 0.055, 0.03);
    });
    // Shoulder blades and hip bones, then the legs, each a bone to the elbow or knee and another to the foot, walking.
    for (const sx of [-1, 1]) { blob(sx * 0.76, 0.3, 1.2, 0.07, 0.42, 0.26, BONE, 0.3); blob(sx * 0.5, -0.14, -2.15, 0.09, 0.36, 0.3, BONE, -0.35); }
    for (const [sx, x, hz, hy, kz, fz, knee, fy] of [[-1, 0.72, 1.25, -0.2, 1.42, 1.3, -1.12, -1.9], [1, 0.72, 1.25, -0.2, 1.02, 0.84, -1.1, -1.86], [-1, 0.52, -2.15, -0.38, -1.95, -2.1, -1.12, -1.84], [1, 0.52, -2.15, -0.38, -2.42, -2.6, -1.1, -1.8]]) {
      bone([[sx * x, hy, hz], [sx * (x - 0.02), knee, kz]], 0.085, 0.075, true);
      bone([[sx * (x - 0.02), knee, kz], [sx * (x - 0.04), fy, fz]], 0.075, 0.06, true);
      blob(sx * (x - 0.04), fy - 0.12, fz + 0.06, 0.15, 0.07, 0.18, BONE, 0, 8);
      for (const tx of [-0.08, 0, 0.08]) { blob(sx * (x - 0.04) + tx, fy - 0.13, fz + 0.23, 0.05, 0.045, 0.05, BONE, 0, 5); }
    }
    // The skeleton, built head to +z, turned side-on into the hall.
    yield* pause(slice);
    Art.fossil(mammoth, spineAt);
    round.push(moved(turnedY(merge(...mammoth), Math.PI / 2), M.x, M.y, M.z));
    // The ceiling, row by row across the hall (`rows`), where nothing else hangs: big clusters of stalactites
    // dripping off a swelling in the rock, one great drip 1.2 to 2 m long with two to four smaller ones leaning out
    // round it (shorter in the two rows by the back wall, so they stay above the paintings and the big sign seen from
    // the doorway), and every third one grown through by roots that wind down round it and hang on past its tip.
    // Placed from `rand`, each at least `r` clear of the spots, the gourds' vines, the bunting and the hall of fame's
    // lianas.
    const rows = [], F = LAYOUT.fame, fameTies = [-1, 1].map((s) => [F.x + Math.cos(F.turn) * s * 1.65, F.z - Math.sin(F.turn) * s * 1.65]);
    for (let z = BAY_Z; z < HALL.front; z += 3.4) { rows.push(z); }
    const clear = (x, z, r) => Math.abs(x) < HALL.halfW - 0.9 - r && !(x > M.x - 3.7 - r && x < M.x + 5.6 + r && Math.abs(z - M.z) < 4.3)
      && SPOTS.every(([sx, sz]) => Math.hypot(x - sx, z - sz) > r + 0.9) && LAYOUT.lanterns.every(([lx, lz]) => Math.hypot(x - lx, z - lz) > r + 0.6)
      && fameTies.every(([fx, fz]) => Math.hypot(x - fx, z - fz) > r + 0.7) && PENNANT_LINES.every((pz) => Math.abs(z - pz) > r + 0.45);
    // A drip `len` long from the rock at (x, z), `r` thick where it leaves it: swelling a little before it tapers to a
    // rounded point, pale at the tip, leaning out `lx` along x and `lz` along z; a `big` one rounder and smoother.
    const stalactite = (x, z, len, r, lx, lz, big) => {
      const tone = STALACTITE[Math.floor(rand() * STALACTITE.length)];
      if(big)round.push(moved(torus(r*0.91,0.059,"#786687",0,8,3),x,HALL.h-0.204,z));
      const profile = big ? [[0, -len], [r * 0.14, -len * 0.97], [r * 0.3, -len * 0.88], [r * 0.52, -len * 0.7], [r * 0.72, -len * 0.47], [r * 0.88, -len * 0.25], [r, -len * 0.08], [r * 1.25, 0.04]]
        : [[0, -len], [r * 0.2, -len * 0.94], [r * 0.5, -len * 0.72], [r * 0.82, -len * 0.38], [r * 1.2, 0.04]];
      const g = lathe({ profile, segments: big ? 8 : 6, color: (t) => t < 0.2 ? "#c2ae92" : tone });
      round.push(moved(turnedZ(turnedX(g, -lz), lx), x, HALL.h + 0.02, z));
    };
    const cluster = (x, z, len, grown) => {
      const R = 0.5 + len * 0.16, r = 0.22 + len * 0.08, n = 2 + Math.floor(rand() * 3);
      round.push(moved(lathe({ profile: [[0, -0.3], [R * 0.5, -0.26], [R * 0.85, -0.14], [R * 1.05, 0.04]], segments: 10, color: STALACTITE[2] }), x, HALL.h + 0.02, z));
      stalactite(x, z, len, r, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.1, true);
      for (let j = 0; j < n; j++) {
        const a = j / n * Math.PI * 2 + rand(), d = R * (0.5 + rand() * 0.3);
        stalactite(x + Math.cos(a) * d, z + Math.sin(a) * d, len * (0.3 + rand() * 0.35), r * (0.45 + rand() * 0.2), Math.cos(a) * 0.14, Math.sin(a) * 0.14, false);
      }
      if (grown) roots.push([x, z, len, r]);
    };
    let count = 0;
    yield* pause(slice);
    [HALL.back + 0.75, ...rows.slice(1).map((z, k) => (z + rows[k]) / 2)].forEach((bz, b) => {
      for (let k = 0; k < 5; k++) {
        const x = (k - 2) * 6.8 + (rand() - 0.5) * 1.8, z = bz + (k % 2 ? 0.85 : -0.85) * (b ? 1 : 0.2) + (rand() - 0.5) * 0.3;
        const len = b === 0 ? 0.6 + rand() * 0.3 : b === 1 ? 1.1 + rand() * 0.35 : 1.2 + rand() * 0.8;
        if (clear(x, z, 0.75)) cluster(x, z, len, ++count % 3 === 0);
      }
    });
    // Glowing teal crystals, sparingly, in four clusters up by the side walls.
    for (const [x, z] of [[-16.3, -20], [16.3, -13.2], [-16.3, 0.9], [16.4, 4.1]]) {
      round.push(moved(turnedX(Art.crown(0,0,0,0.565,8), Math.PI),x,HALL.h-0.11,z));
      for (let k = 0; k < 5; k++) {
        const len = 0.22 + rand() * 0.3, g = lathe({ profile: [[0, -len], [0.05, -len * 0.75], [0.05, 0]], segments: 6, color: k % 2 ? "#3fe0d0" : "#6ff0e0", emissive: 0.85 });
        round.push(moved(turnedZ(turnedX(g, (rand() - 0.5) * 1.1), (rand() - 0.5) * 1.1), x + (rand() - 0.5) * 0.4, HALL.h + 0.02, z + (rand() - 0.5) * 0.4));
      }
    }
    yield* pause(slice);
    const geo = J.withJungle(shaded(round), (g) => {
      for (const [pts, r0, r1] of bones) J.liana(g, pts, r0, r1, BONE);
      // The lianas it hangs by, a pair from the rock either side of its back to the top of its skull, its shoulders
      // and its hips: a rope lashing where each ties on, leaves where each leaves the rock and a few more at the tie.
      for (const [z, y] of [[2.42, 0.9], [0.35, spineAt(0.35) + 0.1], [-1.9, spineAt(-1.9) + 0.1]]) for (const sx of [-1, 1]) {
        const [bx, by, bz] = at(sx * 0.1, y, z), rz = M.z - sx * 0.55;
        J.liana(g, [[bx, HALL.h + 0.02, rz], [bx + 0.05, (HALL.h + by) / 2, (rz + bz) / 2 - sx * 0.03], [bx, by, bz]], 0.065, 0.05, "#2f5424");
        J.sprig(g, bx, HALL.h - 0.02, rz, 0, -1, 0, 4, 0.34, leaf);
        J.sprig(g, bx, by + 0.06, bz, 0.4, 0.6, -sx * 0.5, 3, 0.26, leaf);
        tuck(g, J.lashing(bx, by - 0.02, bz, 0, 1, 0, 0.08));
      }
      // The roots grown through a cluster: two from the rock beside its great drip, winding down round it and on past
      // its tip in a loose curl, and moss where they come out of the rock.
      for (const [x, z, len, r] of roots) {
        for (let j = 0; j < 2; j++) {
          const a0 = rand() * Math.PI * 2, turns = (j ? -1 : 1) * (3.5 + rand() * 2), reach = len + 0.35 + rand() * 0.5, pts = [];
          for (let k = 0; k <= 10; k++) {
            const t = k / 10, d = reach * t, a = a0 + t * turns, w = d < len ? r * (1 - d / len) ** 0.8 + 0.06 : 0.06 + (d - len) * 0.3;
            pts.push([x + Math.cos(a) * w, HALL.h + 0.03 - d, z + Math.sin(a) * w]);
          }
          J.liana(g, pts, 0.07, 0.018, ROOT_TONE);
        }
        J.sprig(g, x, HALL.h - 0.28, z, 0, -1, 0, 5, 0.3, leaf, MOSS);
      }
    });
    geo.castShadow = false;
    return geo;
  });
  // ---- the stage, the mezzanine and the jackpot wheel ------------------------------------------------------
  // The stage, a giant tree stump the Oogas sawed off in two steps (`STAGE`, whose heights and radii are the walkers'
  // floor): furrowed bark round each step, flaring at its foot, a thick bark lip at each cut, sapwood round the tops
  // and out-of-round growth rings in to a darker heart, a few checks split out from the middle and the Oogas' marks
  // daubed on the top; roots spreading
  // over the floor round its sides and back (never its front, where the visitor steps up), moss on some and ferns
  // between them. `lit` is its light: shelf fungi glowing amber in clusters up the bark and a few teal mushrooms among
  // the roots behind. Nothing stands on a step's top.
  // Round the stump an angle a is the direction (sin a, cos a), 0 toward the doorway.
  const STUMP = { bark: "#5e4028", furrow: "#2e1f16", lip: "#3a2718", sap: "#c49a62", late: "#8a5a34", heart: ["#a87848", "#b4844e"], core: "#9a6a3e", check: "#4a2e18" };
  const seedPod = (color, s = 1) => {
    const geo = lathe({ profile: [[0, -0.05], [0.02, -0.036], [0.026, -0.014], [0.019, 0.006], [0.008, 0.02], [0.006, 0.032], [0, 0.034]].map(([r, y]) => [r * s, y * s]), segments: 6, color: (t) => t > 0.6 ? "#3a2616" : color });
    geo.faces.forEach((f, k) => { f.emissive = k < 24 ? 1 : 0; });
    return geo;
  };
  const stage = BL.models.cachedSteps(function* (slice = null) {
    const { r, inner, low, high } = STAGE, round = [], flat = [], lit = [], J = BL.hubModels, rand = mulberry32(6060);
    // Bark round a riser from y0 to y1 at radius rad, flaring `flare` out at its foot, in n furrowed ribs: every other
    // ring of vertices stands proud and every other face is a furrow's dark.
    const bark = (rad, y0, y1, flare, n) => {
      const geo = turn([[rad + flare, y0], [rad + flare * 0.35, y0 + (y1 - y0) * 0.4], [rad + 0.01, y1 - 0.025], [rad - 0.03, y1]], n, STUMP.bark), v = geo.verts, dark = hexToRgb(STUMP.furrow);
      for (let k = 0; k < v.length; k += 3) { const f = Math.round(Math.atan2(v[k + 2], v[k]) / (Math.PI * 2 / n)) & 1 ? 1.012 : 0.992; v[k] *= f; v[k + 2] *= f; }
      geo.faces.forEach((f, k) => { if (k % n & 1) f.color = dark; });
      return geo;
    };
    // A sawn face: the ring from ro in to ri at y, pushed a little out of round (most at the middle of a face `rim`
    // across, none at its edge or heart) the way growth rings run; none when `rim` is 0.
    const cut = (ro, ri, y, color, rim) => {
      const geo = lathe({ profile: [[ro, y], [ri, y]], segments: 40, color }), v = geo.verts;
      if (rim) for (let k = 0; k < v.length; k += 3) {
        const d = Math.hypot(v[k], v[k + 2]), a = Math.atan2(v[k + 2], v[k]);
        if (d < 1e-6) continue;
        const f = 1 + (Math.sin(a * 3 + d * 1.7) * 0.05 + Math.sin(a * 5 - d * 2.3) * 0.03) * 4 * (rim - d) / (rim * rim);
        v[k] *= f; v[k + 2] *= f;
      }
      return geo;
    };
    yield* pause(slice);
    round.push(bark(r, 0, low, 0.14, 64), bark(inner, low, high, 0.05, 56));
    round.push(moved(torus(r - 0.01, 0.045, STUMP.lip, 0, 44, 5), 0, low - 0.005, 0), moved(torus(inner - 0.01, 0.045, STUMP.lip, 0, 40, 5), 0, high - 0.005, 0));
    round.push(cut(r - 0.03, inner + 0.16, low + 0.002, STUMP.sap, 0), cut(inner + 0.16, inner + 0.13, low + 0.002, STUMP.late, 0), cut(inner + 0.13, inner, low + 0.002, tint(STUMP.sap, 0.9), 0));
    let ro = inner - 0.03;
    round.push(cut(ro, ro - 0.24, high + 0.002, STUMP.sap, inner));
    ro -= 0.24;
    for (let k = 0; ro > 0.35; k++) { yield* pause(slice);
      const w = 0.17 + (k * 7 % 5) * 0.035, ri = Math.max(0.2, ro - 0.03 - w);
      round.push(cut(ro, ro - 0.03, high + 0.002, STUMP.late, inner), cut(ro - 0.03, ri, high + 0.002, STUMP.heart[k & 1], inner));
      ro = ri;
    }
    round.push(cut(ro, 0, high + 0.002, STUMP.core, inner));
    // The checks: dark splits running out from near the heart, each a long thin kite on the top.
    const checks = geometry(), dark = hexToRgb(STUMP.check);
    for (const [a, r0, r1, w] of [[0.9, 0.3, 2.4, 0.06], [2.8, 0.45, 1.9, 0.05], [4.3, 0.25, 2.8, 0.07], [5.4, 0.9, 1.6, 0.04]]) {
      const sx = Math.sin(a), cz = Math.cos(a), y = high + 0.005, at = (d, side) => pushVert(checks, sx * d + cz * side, y, cz * d - sx * side);
      face(checks, [at(r0, 0), at(r1, -w), at(r1 * 1.07, 0), at(r1, w)], dark);
    }
    for (const f of checks.faces) {
      const v = checks.verts, [p, q, s] = f.i.map((k) => k * 3);
      if ((v[q + 2] - v[p + 2]) * (v[s] - v[p]) - (v[q] - v[p]) * (v[s + 2] - v[p + 2]) < 0) f.i.reverse();
    }
    flat.push(checks);
    for (const [rad, y, ink] of [[r, low, "#ffab38"], [inner, high, "#54eed5"]]) {
      lit.push(lathe({ profile: [[rad + 0.05, y - 0.075], [rad + 0.05, y - 0.03], [rad - 0.02, y + 0.007]],
        segments: 64, color: ink, emissive: 0.95 }));
    }
    // The Oogas' marks daubed flush into the sawn top, lit as dimly as the floor's: round its front rim, clear of the
    // cabinets' arc, charcoal handprints, fingers out, with ochre dots between them, and a red-earth sun spiral at
    // the heart. Drawn as the floor's paint is, on the xy plane (y there is -z), and laid a hair over the top.
    const marks = geometry(), R = inner - 0.36;
    for (let k = 0; k <= 12; k++) { yield* pause(slice);
      const a = (k - 6) * 0.2, s = Math.sin(a), c = Math.cos(a);
      if (k % 2) for (const [dr, dt] of [[0, -0.08], [0.08, 0.05], [-0.08, 0.05]]) { daubDot(marks, s * (R + dr) + c * dt, s * dt - c * (R + dr), 0.045, 0.045, EARTH_OCHRE, 0.06, 0, 0, 8); }
      else daubHand(marks, s * (R - 0.17), -c * (R - 0.17), 0.34, a + Math.PI, EARTH_BLACK, 0.06);
    }
    daubSpiral(marks, 0, 0, 0.45, 0.06, EARTH_RED, 0.06);
    flat.push(moved(turnedX(marks, -Math.PI / 2), 0, high + 0.0032, 0));
    // The light: clusters of three shelf fungi up the bark, amber caps over pale gills, and three clumps of teal
    // mushrooms among the roots behind, clear of the fire bowls there.
    const fungus = (x, y, z, size) => moved(lathe({ profile: [[0, -0.004], [size, 0], [size * 0.9, size * 0.2], [size * 0.55, size * 0.34], [0, size * 0.38]], segments: 9, color: (t) => t < 0.2 ? "#ffe0a0" : "#ff9a3a", emissive: 1 }), x, y, z);
    for (let k = 0; k < 10; k++) {
      const a = 0.7 + k * (Math.PI * 2 - 1.4) / 9 + (rand() - 0.5) * 0.2, up = k % 2, rad = up ? inner + 0.01 : r + 0.05, y = up ? low + 0.09 : 0.09;
      for (let j = 0; j < 3; j++) { const b = a + (j - 1) * 0.17 / rad; lit.push(fungus(Math.sin(b) * rad, y + (j - 1) * 0.035, Math.cos(b) * rad, [0.1, 0.13, 0.08][j])); }
    }
    for (const [a, d] of [[2.5, 5.05], [3.78, 4.9], [4.26, 5.1]]) { for (let j = 0; j < 3; j++) {
      const b = a + (j - 1) * 0.06, e = d + (j % 2) * 0.12, h = [0.16, 0.24, 0.12][j], x = Math.sin(b) * e, z = Math.cos(b) * e, s = [0.05, 0.065, 0.04][j];
      lit.push(moved(turn([[0.016, 0], [0.012, h], [0, h]], 6, "#cfe8e0", 0.3), x, 0, z), moved(lathe({ profile: [[0, h - 0.01], [s, h - 0.004], [s * 0.9, h + s * 0.35], [s * 0.5, h + s * 0.7], [0, h + s * 0.8]], segments: 8, color: "#46e0d0", emissive: 1 }), x, 0, z));
    } }
    yield* pause(slice);
    // Quarter-sawn edge blocks, mortised through both levels of the turntable.
    for(const [rad,y,n] of [[r,0.083,36],[inner,0.26,32]]) for(let i=0;i<n;i++) {
      const a=(i+0.5)*Math.PI*2/n;
      flat.push(moved(turnedY(merge(
        box({w:0.165,h:0.153,d:0.093,color:BARK}),
        moved(turnedZ(box({w:0.083,h:0.083,d:0.05,color:BONE}),0.785),0,0,0.059)
      ),a),Math.sin(a)*rad,y,Math.cos(a)*rad));
    }
    const body = J.withJungle(shaded(round, flat), (g) => {
      // Roots out from the foot of the bark over the floor, tapering as they sink into it, a moss cushion on some and
      // a fern in each gap between them; none straight back, where the floor stays bare to the jackpot wheel's footing.
      const moss = ["#34602a", "#43742f", "#548a38", "#66a042"].map(hexToRgb);
      for (let k = 0; k < 9; k++) {
        const a = 1.15 + k * (Math.PI * 2 - 2.3) / 8 + (rand() - 0.5) * 0.15, len = 0.45 + rand() * 0.3, bend = (rand() - 0.5) * 0.5, pts = [];
        for (let t = 0; t <= 4; t++) { const q = t / 4, d = r + 0.02 + q * len, b = a + bend * q * q / d; pts.push([Math.sin(b) * d, 0.1 - q * 0.12, Math.cos(b) * d]); }
        if (Math.abs(a - Math.PI) > 0.3) J.liana(g, pts, 0.15, 0.035, STUMP.bark);
        if (k % 2) J.puff(g, pts[1][0], pts[1][1] + 0.07, pts[1][2], 0.14, 0.06, 0.12, moss, rand, 4, 6);
        const f = a + (Math.PI * 2 - 2.3) / 16;
        if (k < 8) J.sprig(g, Math.sin(f) * (r + 0.2), 0.02, Math.cos(f) * (r + 0.2), Math.sin(f) * 0.5, 1, Math.cos(f) * 0.5, 4, 0.28, rand);
      }
    });
    return { body, lit: unshadowed(merge(...lit)) };
  });
  const spotCan = cached(() => {
    const J = BL.hubModels, HOOPS = [[0.15, -1.05], [0.245, -0.92], [0.3, -0.75]], RIBS = 10;
    const body = shaded([Art.crown(0,-0.814,0,0.351,10),
      ...HOOPS.map(([r, y], k) => moved(torus(r, k === 2 ? 0.028 : 0.02, k === 2 ? "#c9a36a" : "#9a7334", 0, 12, 4), 0, y, 0)),
      lathe({ profile: [[0, -1.1], [0.1, -1.09], [0.16, -1.04]], segments: 12, color: "#8a6630" }),
      lathe({ profile: [[0.13, -1.03], [0.21, -0.93], [0.265, -0.78]], segments: 12, color: (t) => t < 0.5 ? "#ff7a28" : "#ffe671", emissive: 0.9 }),
      lathe({ profile: [[0.24, -0.84], [0.14, -0.8], [0, -0.78]], segments: 12, color: "#ff9a36", emissive: 1 }),
      moved(ball(0.035, "#c9a36a", 6), 0, 0.01, 0)
    ]);
    return J.withJungle(body, (g) => {
      const at = ([r, y], a) => [Math.cos(a) * r, y, Math.sin(a) * r];
      for (let k = 0; k < RIBS; k++) {
        const a = k / RIBS * Math.PI * 2, b = (k + 1) / RIBS * Math.PI * 2;
        J.liana(g, [at(HOOPS[0], a), at(HOOPS[1], a), at(HOOPS[2], a), at([0.31, -0.7], a)], 0.013, 0.013, k % 2 ? "#d98645" : "#a25432");
        J.liana(g, [at(HOOPS[0], a), at(HOOPS[1], b)], 0.01, 0.01, "#d98645");
      }
      for (let k = 0; k < 3; k++) J.liana(g, [[0, 0.01, 0], at([0.3, -0.75], k / 3 * Math.PI * 2 + 0.3)], 0.012, 0.012, "#c9a36a");
    });
  });
  const spotRods = cached(() => {
    const J = BL.hubModels, leaf = mulberry32(4242);
    return J.withJungle(null, (g) => {
      for (const [x, z] of SPOTS) {
        J.liana(g, [[x + 0.05, HALL.h + 0.02, z - 0.04], [x - 0.05, (HALL.h + SPOT_Y) / 2 + 0.1, z + 0.03], [x, SPOT_Y + 0.02, z]], 0.034, 0.024, "#2f5424");
        J.sprig(g, x, HALL.h - 0.02, z, 0, -1, 0, 4, 0.32, leaf);
        tuck(g, J.lashing(x, SPOT_Y + 0.07, z, 0, 1, 0, 0.026));
      }
    });
  });
  // The mezzanine along the back wall at `MEZZ.y`, the Oogas' own: a deck of split logs laid side by side along the
  // hall, flat faces up, each row in lengths butting at staggered joints, on a log bearer along the back wall and a
  // log along its front for a fascia, on bark log posts (`MEZZ_POSTS`), each on a boulder, the front ones bound in
  // rope and braced up into the fascia by a branch either side above head height; a rail of bamboo posts about every
  // 1.5 m between the stairs, each bound in rope, under canes laid along their tops, with a rope slung between them;
  // and the stairs. A leafy garland swags along the rail from post to post and another along the fascia between the
  // posts inside the stairs, both with their leaves hanging out over the hall, and a coconut sits on each of the
  // rail's end posts where the stairs land.
  const mezzanine = BL.models.cachedSteps(function* (slice = null) {
    const { z0, z1, y, stairs, stairW } = MEZZ, W = HALL.halfW * 2 - 0.1, D = z1 - z0, cz = (z0 + z1) / 2;
    const J = BL.hubModels, rand = mulberry32(2030), drand = mulberry32(2031), BARKS = ["#482938", "#723733", "#553a22"];
    const end = stairs[1][0] - stairW / 2, n = Math.max(1, Math.round(end * 2 / 1.5)), rx = (k) => -end + k * 2 * end / n, zr = z1 - 0.1, front = z1 - 0.17;
    const round = [J.log(-W / 2, y - 0.36, front, W / 2, y - 0.36, front, 0.2, "#482938"), J.log(-W / 2, y - 0.38, z0 + 0.22, W / 2, y - 0.38, z0 + 0.22, 0.2, "#553a22"), ...[-1, 1].map((s) => moved(nut("husk", 0.09), s * end, y + 1.18, zr))];
    const rows = Math.floor(D / 0.4);
    for (let j = 0; j < rows; j++) { yield* pause(slice);
      const z = z0 + D / rows * (j + 0.5);
      for (let x = -W / 2, k = 0; x < W / 2; k++) {
        let x1 = x + (k ? 6 + drand() * 4 : 2 + drand() * 5);
        if (x1 > W / 2 - 1.2) x1 = W / 2;
        round.push(halfLog(x + 0.012, y, z, x1 - 0.012, z, D / rows / 2 - 0.012, BARKS[(j + k) % 3]));
        x = x1;
      }
    }
    // The stairs: two log stringers up each and a half log across it for every tread, flat face up where the tread's
    // top is, with a bamboo handrail up each side, on a post at the foot and one halfway (and one at the head against
    // the wall, where no deck rail meets it), a rope slung under it (grown below).
    const ropes = [];
    for (const [fx, fz, hx, hz] of stairs) { yield* pause(slice);
      const steps = Math.max(3, Math.round(y / 0.32)), len = Math.hypot(hx - fx, hz - fz), px = -(hz - fz) / len, pz = (hx - fx) / len;
      for (const s of [-1, 1]) {
        const ox = px * s * (stairW / 2 - 0.12), oz = pz * s * (stairW / 2 - 0.12);
        round.push(J.log(fx + ox, -0.12, fz + oz, hx + ox, y - 0.12, hz + oz, 0.13, "#4c2831"));
      }
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps, x = fx + (hx - fx) * t, z = fz + (hz - fz) * t;
        for (const side of [-1, 1]) round.push(box({ w: 0.17, h: 0.022, d: 0.36,
          color: fx < 0 ? "#4eeac2" : "#ff8651", emissive: 0.84, offset: { x: x + side * 1.02, y: y * t + 0.132, z } }));
        for(const side of [-1,1]) {
          round.push(beam(x,y*t+0.127,z+0.116,x+side*0.236,y*t+0.127,z-0.042,0.03,"#ffce65"),
            moved(turnedX(turn([[0.092,0],[0.092,0.042],[0,0.064]],7,"#eba446"),Math.PI/2),x+side*0.88,y*t-0.044,z+0.082));
        }
        round.push(halfLog(x - px * stairW / 2, y * t + 0.13, z - pz * stairW / 2, x + px * stairW / 2, z + pz * stairW / 2, 0.17, BARKS[i % 3]));
      }
      for (const s of [-1, 1]) {
        const ox = px * s * (stairW / 2 + 0.05), oz = pz * s * (stairW / 2 + 0.05), at = (t, h) => [fx + (hx - fx) * t + ox, y * t + h, fz + (hz - fz) * t + oz];
        for (const t of s === Math.sign(fx) ? [0, 0.5, 1] : [0, 0.5]) { round.push(bambooRun(...at(t, 0), ...at(t, 0.99), 0.06, t ? "#deb75e" : "#bd7b39")); }
        round.push(bambooRun(...at(0, 1.04), ...at(1, 1.04), 0.055, "#bd7b39"));
        ropes.push([at(0, 0.52), at(0.5, 0.52), at(1, 0.52)]);
      }
    }
    for (const [x, z] of MEZZ_POSTS) { yield* pause(slice);
      const k = 0.85 + rand() * 0.3;
      round.push(moved(turnedY(lathe({ profile: [[0, 0], [0.27 * k, 0], [0.31 * k, 0.1], [0.27 * k, 0.22], [0.15 * k, 0.3], [0, 0.32]], segments: 7, color: STONE[Math.floor(rand() * 3)] }), rand() * 6.3), x, 0, z));
      round.push(J.log(x, 0.2, z, x, y - 0.5, z, 0.2, "#4c2831"));
      for(const s of [-1,1])round.push(beam(x,y-0.859,z,x+s*0.467,y-0.204,z,0.135,TIMBER_LT));
      if (z > cz) round.push(J.lashing(x, 2.02, z, 0, 1, 0, 0.2));
    }
    for (let k = 0; k <= n; k++) { yield* pause(slice); round.push(bambooRun(rx(k), y, zr, rx(k), y + 0.99, zr, 0.06, k % 2 ? "#deb75e" : "#bd7b39")); }
    for (let k = 0; k < n; k += 4) { round.push(bambooRun(rx(k) - (k ? 0 : 0.08), y + 1.04, zr, rx(Math.min(n, k + 4)) + (k + 4 < n ? 0 : 0.08), y + 1.04, zr, 0.055, "#bd7b39")); }
    const { withJungle, garland, sagPoints, sprig, liana } = J, leaf = mulberry32(2029);
    const cols = MEZZ_POSTS.filter(([x, z]) => z > cz && Math.abs(x) < end).map(([x]) => x);
    yield* pause(slice);
    for(let k=0;k<n;k+=2) {
      round.push(beam(rx(k),y+0.146,zr,rx(k+1),y+0.827,zr,0.037,"#deb75e"),
        beam(rx(k+1),y+0.146,zr,rx(k),y+0.827,zr,0.037,"#deb75e"));
    }
    const body = withJungle(shaded(round), (g) => {
      const rail = [], face = [];
      for (let k = 0; k < n; k++) {
        rail.push(...sagPoints(rx(k), y + 1, z1 + 0.06, rx(k + 1), y + 1, z1 + 0.06, 0.2, 4).slice(k ? 1 : 0));
        liana(g, sagPoints(rx(k), y + 0.52, zr + 0.07, rx(k + 1), y + 0.52, zr + 0.07, 0.08, 3), 0.022, 0.022, "#c9a36a");
      }
      for (let k = 0; k <= n; k++) for (const h of [0.9, 0.52]) liana(g, [[rx(k), y + h - 0.035, zr], [rx(k), y + h + 0.035, zr]], 0.074, 0.074, "#c9a36a");
      for (const pts of ropes) for (let k = 0; k + 1 < pts.length; k++) liana(g, sagPoints(...pts[k], ...pts[k + 1], 0.06, 3), 0.022, 0.022, "#c9a36a");
      garland(g, rail, { r: 0.03, every: 0.45, size: 0.26, droop: 0.55, out: [0, 0, 1], rand: leaf });
      for (const s of [-1, 1]) sprig(g, s * end, y + 1, z1 + 0.06, 0, 0.6, 1, 4, 0.3, leaf);
      for (let k = 0; k + 1 < cols.length; k++) face.push(...sagPoints(cols[k], y - 0.19, z1 + 0.05, cols[k + 1], y - 0.19, z1 + 0.05, 0.1, 6).slice(k ? 1 : 0));
      garland(g, face, { r: 0.035, every: 0.5, size: 0.22, droop: 0.75, out: [0, 0, 1], rand: leaf });
      // The front posts' branches, from over head height up under the fascia, none toward the wall at the ends.
      for (const [x, z] of MEZZ_POSTS) if (z > cz) for (const s of [-1, 1]) {
        if (Math.abs(x + s) > HALL.halfW - 0.4) continue;
        liana(g, [[x + s * 0.12, 2.32, z], [x + s * 0.5, 2.5, z + 0.02], [x + s * 0.85, y - 0.54, front]], 0.075, 0.06, "#482938");
      }
    });
    return { body };
  });
  // The face turns by its `rotation.z`, clockwise from the front as the turn falls, under the clapper at its top, a
  // quarter turn round from where wedge 0 begins: `wheelAt(a)` is the wedge under the clapper at the turn a, and
  // `wheelStop(a, wedge, at, turns)` the turn, `turns` whole turns and less than one more clockwise from a, that stops
  // the clapper `at` (0 to 1) of the way across `wedge`.
  const WHEEL_ARC = Math.PI * 2 / WHEEL_VALUES.length;
  const wheelAt = (a) => {
    const n = WHEEL_VALUES.length, k = Math.floor((Math.PI / 2 - a) / WHEEL_ARC) % n;
    return k < 0 ? k + n : k;
  };
  const wheelStop = (a, wedge, at, turns) => {
    const TAU = Math.PI * 2, gap = ((a - Math.PI / 2 + (wedge + at) * WHEEL_ARC) % TAU + TAU) % TAU;
    return a - turns * TAU - gap;
  };
  const WHEEL_PAINT = ["#232145", "#d76932", "#136664", "#b1374b"];
  // The wedges with a pictograph by their value: [wedge, PICTOS name].
  const WHEEL_ART = [[1, "banana"], [5, "hand"], [12, "coconut"], [16, "banana"]];
  // Where the hoop is lashed, as angles round it; pods hang from the first two, at its sides.
  const WHEEL_TIES = [0, Math.PI, Math.PI * 1.25, Math.PI * 1.75];
  const wheel = BL.models.cachedSteps(function* (slice = null) {
    const R = LAYOUT.wheel.r, n = WHEEL_VALUES.length, face = [], round = [], flat = [], bulbs = [[], [], []], paint = geometry(), P = R * 0.86, IN = 0.37, hand = mulberry32(2026);
    // The millstone, its front at z 0.02; the paint and the grooves lie a hair proud of it.
    face.push(turnedX(turn([[0, -0.1], [R - 0.03, -0.1], [R + 0.01, -0.06], [R + 0.01, 0], [R - 0.03, 0.02], [0, 0.02]], 40, "#6e655c"), Math.PI / 2));
    const polar = (a, d) => [Math.cos(a) * d, Math.sin(a) * d], wobble = (s) => (hand() - 0.5) * s;
    // A daub of paint on the outline `pts`, fanned from its middle so a wobbling edge stays whole.
    const daub = (pts, z, color, e) => {
      const rgb = hexToRgb(color), ids = ccw(pts).map(([x, y]) => pushVert(paint, x, y, z));
      const c = pushVert(paint, pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length, z);
      for (let k = 0; k < ids.length; k++) paint.faces.push({ i: [c, ids[k], ids[(k + 1) % ids.length]], color: rgb, emissive: e });
    };
    for (let k = 0; k < n; k++) { yield* pause(slice);
      const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2, mid = (a0 + a1) / 2, jackpot = WHEEL_VALUES[k] >= WHEEL_COST * 10, color = jackpot ? "#ffc42c" : WHEEL_PAINT[k % WHEEL_PAINT.length];
      const [cr, cg, cb] = hexToRgb(color), light = cr * 0.3 + cg * 0.59 + cb * 0.11 > 110, ink = jackpot ? "#6a1c10" : light ? "#1c1410" : BONE;
      // The wedge's outline: out along one side a finger short of the groove, round the outer edge and back, each
      // point pushed a little off true as a hand paints.
      const pts = [], lo = IN + 0.03, hi = P - 0.02;
      for (let j = 0; j <= 4; j++) { const r = lo + (hi - lo) * j / 4 + wobble(0.012); pts.push(polar(a0 + (0.026 + wobble(0.02)) / r, r)); }
      for (let j = 1; j < 5; j++) { pts.push(polar(a0 + (a1 - a0) * j / 5, hi + wobble(0.032))); }
      for (let j = 4; j >= 0; j--) { const r = lo + (hi - lo) * j / 4 + wobble(0.012); pts.push(polar(a1 - (0.026 + wobble(0.02)) / r, r)); }
      pts.push(polar(mid, lo + wobble(0.01)));
      daub(pts, 0.022, color, jackpot ? 0.25 : 0.05);
      // The stone showing through in specks.
      for (let j = 0; j < 6; j++) {
        const r = lo + 0.06 + hand() * (hi - lo - 0.12), a = a0 + (0.04 + hand() * (r * (a1 - a0) - 0.08)) / r, s = 0.008 + hand() * 0.014;
        daubDot(paint, ...polar(a, r), s, s * (0.6 + hand() * 0.4), hand() < 0.5 ? "#6e655c" : "#7e756a", 0, hand() * 3, 0.0224, 6);
      }
      const [x0, y0] = polar(a0, IN), [x1, y1] = polar(a0, P), [gx, gy] = polar(a0 + Math.PI / 2, 0.011);
      daubPoly(paint, [[x0 - gx, y0 - gy], [x1 - gx, y1 - gy], [x1 + gx, y1 + gy], [x0 + gx, y0 + gy]], "#2a1e16", 0, 0.0235);
      const value = brushWord(geometry(), String(WHEEL_VALUES[k]), 0, 0, 0.17, 0.027, ink, ink === BONE ? 0.25 : 0);
      face.push(moved(turnedZ(value, Math.cos(mid) < 0 ? mid + Math.PI : mid), Math.cos(mid) * R * 0.66, Math.sin(mid) * R * 0.66, 0.026));
      face.push(moved(turnedX(turn([[0.022, 0], [0.022, 0.1], [0.032, 0.12], [0, 0.13]], 8, BONE), Math.PI / 2), Math.cos(a0) * R * 0.96, Math.sin(a0) * R * 0.96, 0.02));
      const art = WHEEL_ART.find(([w]) => w === k);
      if (art) face.push(moved(turnedZ(pictograph(PICTOS[art[1]], 0.11, light ? [EARTH_BLACK, EARTH_RED, EARTH_CHALK] : [EARTH_CHALK, EARTH_OCHRE, EARTH_BLACK], 0.12), mid - Math.PI / 2), ...polar(mid, 0.58), 0.0229));
    }
    for(let i=0;i<n;i++) {
      const a=(i+0.5)*WHEEL_ARC;
      face.push(moved(turnedZ(bevelBox({w:0.077,h:0.14,d:0.055,bevel:0.013,color:i%2?BONE:EARTH_OCHRE}),a),
        -Math.sin(a)*(R-0.093),Math.cos(a)*(R-0.093),0.051));
    }
    face.push(turnedX(torus(0.378,0.024,"#e3ab49",0,20,4),Math.PI/2));
    face.push(paint);
    // The back, facing -z: a sun spiral in ochre in a ring of red and chalk handprints and ochre dots.
    const back = geometry();
    daubSpiral(back, 0, 0, 0.5, 0.09, EARTH_OCHRE, 0.12);
    for (let k = 0; k < 6; k++) { const t = (k + 0.5) / 6 * Math.PI * 2; daubHand(back, Math.cos(t) * 1.02, Math.sin(t) * 1.02, 0.36, t - Math.PI / 2, k % 2 ? EARTH_CHALK : EARTH_RED, 0.12); }
    for (let k = 0; k < 18; k++) { yield* pause(slice); const t = k / 18 * Math.PI * 2; daubDot(back, Math.cos(t) * 1.34, Math.sin(t) * 1.34, 0.04, 0.04, EARTH_OCHRE, 0.12, 0, 0, 6); }
    face.push(moved(turnedY(back, Math.PI), 0, 0, -0.104));
    const hub = shaded([turnedX(turn([[0.34, 0], [0.34, 0.05], [0.26, 0.09], [0.12, 0.14], [0, 0.15]], 20, "#7a7066"), Math.PI / 2), turnedX(torus(0.3, 0.03, BONE, 0, 20, 6), Math.PI / 2)]);
    face.push(moved(hub, 0, 0, 0.02), moved(turnedZ(scaled(BL.models.bananaGeometry(), 1.2), 0.5), 0, -0.05, 0.19));
    round.push(turnedX(turn([[R + 0.24, -0.12], [R + 0.26, 0], [R + 0.24, 0.12], [R + 0.02, 0.12], [R + 0.02, -0.12]], 56, TIMBER_DK), Math.PI / 2));
    round.push(turnedX(torus(R + 0.25, 0.03, ROPE, 0, 56, 6), Math.PI / 2));
    // The lashings round the hoop, and a cluster of pods hanging under each side one, each its own size and tilt.
    for (const a of WHEEL_TIES) { round.push(BL.hubModels.lashing(...polar(a, R + 0.14), 0, -Math.sin(a), Math.cos(a), 0, 0.17)); }
    for (const s of [1, -1]) { [[0, -0.05, 0.02, 2.2], [0.06, 0, -0.02, 1.8], [-0.05, 0.02, 0.05, 1.6]].forEach(([dx, dy, dz, size], j) => {
      bulbs[j].push(moved(turnedZ(seedPod(size > 2 ? "#ff8a36" : "#ffb44a", size), s * (dx * 2 + wobble(0.2))), s * (R + 0.34 + dx), -0.26 + dy, 0.14 + dz));
    }); }
    // The clapper: a bone tusk hanging from a timber bracket on the rim's top, its tip curled toward the pegs.
    flat.push(bevelBox({ w: 0.3, h: 0.1, d: 0.2, color: TIMBER_DK, bevel: 0.02, offset: { y: R + 0.3, z: 0.1 } }));
    round.push(moved(turnedZ(boneTusk(0.3, 0.04, 0.9), Math.PI), 0, R + 0.29, 0.08));
    // The pedestal on its own footing on the floor (`WHEEL_FOOT`): a broad stone slab under a stone drum, a log totem
    // up from it with a tiki face at eye height between two bone bands, bound in rope under the yoke that holds the rim.
    const y = LAYOUT.wheel.y, J = BL.hubModels, face0 = -y + 1.6, rand = mulberry32(4040), fr = WHEEL_FOOT.r, fz = WHEEL_FOOT.z;
    yield* pause(slice);
    round.push(moved(turn([[fr, 0], [fr, 0.1], [fr - 0.05, 0.15], [fr - 0.12, 0.17], [fr - 0.12, 0.52], [fr - 0.2, 0.6], [0.2, 0.64], [0, 0.64]], 16, "#5e554c"), 0, -y, fz));
    round.push(J.log(0, -y + 0.6, fz, 0, -R + 0.05, fz, 0.2), J.lashing(0, -R - 0.32, fz, 0, 1, 0, 0.2));
    round.push(moved(torus(0.215, 0.03, BONE, 0, 16, 5), 0, face0 - 0.39, fz), moved(torus(0.215, 0.03, BONE, 0, 16, 5), 0, face0 + 0.43, fz));
    for (const sx of [-1, 1]) {
      round.push(moved(turnedX(turn([[0.06, 0], [0.06, 0.02], [0, 0.03]], 12, BONE), Math.PI / 2), sx * 0.085, face0 + 0.05, 0));
      round.push(moved(turnedX(turn([[0.028, 0], [0.028, 0.012], [0, 0.018]], 10, "#1c1410"), Math.PI / 2), sx * 0.085, face0 + 0.05, 0.022));
    }
    flat.push(
      bevelBox({ w: 0.34, h: 0.52, d: 0.2, color: TIMBER_LT, bevel: 0.04, offset: { y: face0, z: -0.1 } }),
      bevelBox({ w: 0.38, h: 0.07, d: 0.06, color: TIMBER_DK, bevel: 0.02, offset: { y: face0 + 0.14, z: 0.01 } }),
      moved(prism(ccw([[0, 0.06], [0.045, -0.05], [-0.045, -0.05]]), 0.05, TIMBER_DK), 0, face0 - 0.03, 0.02),
      box({ w: 0.24, h: 0.08, d: 0.03, color: "#1c1410", offset: { y: face0 - 0.15, z: 0.005 } }),
      ...[-0.07, 0, 0.07].map((x) => box({ w: 0.04, h: 0.045, d: 0.02, color: BONE, offset: { x, y: face0 - 0.13, z: 0.02 } }))
    );
    for (const sx of [-1, 1]) { flat.push(beam(sx * 0.12, -R - 0.05, -0.25, sx * 0.4, -R * 0.55, -0.14, 0.1, TIMBER)); }
    // BIG SPIN in gold on the hoop's front round its top, BIG left of the clapper's bracket and SPIN right of it, each
    // word brushed flat and bent along the rim, its letters standing out from the middle.
    const onRim = (s, mid) => {
      const g = brushWord(geometry(), s, 0, 0, 0.15, 0.03, "#f2c46a", 0.4), v = g.verts, rho = R + 0.14;
      for (let i = 0; i < v.length; i += 3) { const a = mid - v[i] / rho, d = rho + v[i + 1]; v[i] = Math.cos(a) * d; v[i + 1] = Math.sin(a) * d; v[i + 2] += 0.125; }
      return g;
    };
    flat.push(onRim("BIG", Math.PI / 2 + 0.24), onRim("SPIN", Math.PI / 2 - 0.28));
    const lit = bulbs.map((pods) => unshadowed(merge(...pods)));
    yield* pause(slice);
    for(const s of [-1,1]) {
      flat.push(beam(s*0.22,-3.03,-0.23,s*1.311,-1.1,-0.231,0.153,BARK),
        beam(s*0.19,-2.51,-0.16,s*0.987,-1.39,-0.16,0.062,"#e3ab49"));
      for(let j=0;j<3;j++)flat.push(moved(turnedZ(box({w:0.18,h:0.18,d:0.053,color:BONE}),Math.PI/4),s*(0.44+j*0.238),-2.65+0.42*j,-0.132));
    }
    const frame = J.withJungle(shaded(round, flat), (g) => {
      for (const [x, z, dx, dz] of [[-0.46, 0.1, -0.6, 0.5], [0.46, 0.1, 0.6, 0.5], [0, -0.48, 0, -1]]) J.sprig(g, x, -y + 0.15, fz + z, dx, 1, dz, 4, 0.28, rand);
      // Leaves bunched behind each side lashing over its pods, reaching out from the hoop well below its top.
      for (const s of [-1, 1]) J.sprig(g, s * (R + 0.16), 0.1, -0.16, s, 0.3, -0.25, 4, 0.3, rand);
      // The pods' vines, from under each side lashing down to its cluster.
      for (const s of [-1, 1]) J.liana(g, [[s * (R + 0.3), -0.07, 0.12], [s * (R + 0.33), -0.13, 0.15], [s * (R + 0.34), -0.19, 0.16]], 0.016, 0.01);
    });
    return { face: merge(...face), frame, bulbs: lit };
  });
  const signFrame = cached(() => {
    const { w, h } = SIGN_FRAME, J = BL.hubModels, X = w / 2 + 0.25, Y = h / 2 + 0.2, round = [], flat = signBinding(SIGN_FRAME.name, SIGN_FRAME.icon, w - 0.9, 0, 0, 0.08), fire = [], rand = mulberry32(8303);
    round.push(Art.badge(X, Y, true), Art.trim(X,Y,0.19,2.5));
    for (const [x, y, sw, sh, k] of [[-1.9, 0.12, 4.4, h + 0.7, 0.94], [1.8, -0.08, 4.6, h + 0.55, 1.06], [0.1, 0.05, 2.6, h + 0.85, 1]]) {
      flat.push(bevelBox({ w: sw, h: sh, d: 0.16, color: tint("#5e554c", k), bevel: 0.07, offset: { x, y, z: -0.22 + (k - 1) * 0.2 } }));
    }
    for (const sx of [-1, 1]) round.push(J.log(sx * X, -Y - 0.55, 0.02, sx * X, Y + 0.3, 0.02, 0.15), J.lashing(sx * X, Y, 0.02, 0, 1, 0, 0.15));
    round.push(J.log(-X - 0.45, Y, 0.1, X + 0.45, Y, 0.1, 0.14), moved(boneBar(1.3, 0.08), 0, Y + 0.24, 0.16));
    for (const sx of [-1, 1]) {
      // The tusk, set in a stone lump at the post's foot.
      round.push(moved(turnedY(boneTusk(2.9, 0.16, 1.5), -sx * 1.27), sx * (X + 0.42), -Y - 0.35, 0.12));
      round.push(moved(turn([[0, -0.2], [0.26, -0.17], [0.34, -0.02], [0.3, 0.12], [0.16, 0.2], [0, 0.22]], 10, tint("#5e554c", 0.9 + sx * 0.06)), sx * (X + 0.3), -Y - 0.42, 0.06));
      // The torch: its pole from the wall below out to the head, a peg into the wall and a lashing round both.
      const x = sx * (X + 1.3), d = [sx * 0.14, 2.2, 0.9], l = Math.hypot(...d), top = [x + d[0], -1.25 + d[1], -0.3 + d[2]];
      round.push(J.bamboo(x, -1.25, -0.3, ...top, 0.05), J.log(x, -0.62, -0.45, x + sx * 0.04, -0.62, -0.02, 0.045), J.lashing(x + sx * 0.04, -0.62, -0.04, ...d, 0.05));
      round.push(along(turn([[0.05, -0.18], [0.12, -0.08], [0.16, 0.05], [0.17, 0.1], [0.13, 0.12], [0, 0.08]], 10, "#8a6a3a"), ...top, ...d));
      fire.push(moved(flame(0.62), top[0] + d[0] / l * 0.1, top[1] + d[1] / l * 0.1, top[2] + d[2] / l * 0.1));
    }
    const frame = J.withJungle(shaded(round, flat), (g) => {
      const ties = [-X, -X / 2, 0, X / 2, X], points = [];
      for (let k = 0; k < 4; k++) points.push(...J.sagPoints(ties[k], Y + 0.1, 0.2, ties[k + 1], Y + 0.1, 0.2, 0.1, 4).slice(k ? 1 : 0));
      J.garland(g, points, { r: 0.04, every: 0.5, size: 0.34, droop: 0.1, out: [0, 0.7, 0.7], rand });
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) J.sprig(g, sx * (X + 0.12), sy * (Y + 0.12), 0.12, sx, sy, 0.4, 4, 0.42, rand);
    });
    return { frame, bulbs: unshadowed(merge(...fire)) };
  });
  // A bone lying along x, `len` long: a shaft between two double knobs.
  const boneBar = (len, r) => merge(turnedZ(turn([[0, -len / 2], [r, -len / 2], [r, len / 2], [0, len / 2]], 8, BONE), Math.PI / 2),
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sy) => moved(ball(r * 1.6, BONE, 6), sx * len / 2, sy * r, 0))));
  // A single open service bay. Chunky coils, circuit blocks and cloth-covered wires suit the timber cabinet.
  const rallyRepairBay = cached(() => {
    const J = BL.hubModels, parts = [
      box({ w: 0.98, h: 0.72, d: 0.05, color: "#1d162c", offset: { y: 0.56, z: -0.33 } }),
      bevelBox({ w: 0.7, h: 0.54, d: 0.04, color: "#157667", bevel: 0.015, offset: { y: 0.58, z: -0.27 } }),
      box({ w: 0.99, h: 0.05, d: 0.72, color: TIMBER_DK, offset: { y: 0.14, z: 0 } }),
      bevelBox({ w: 0.1, h: 0.08, d: 0.1, color: "#a38b60", bevel: 0.01, offset: { x: 0.38, y: 0.91, z: 0.35 } })
    ];
    for (const x of [-0.22, 0, 0.22]) {
      for(let j=0;j<5;j++)parts.push(moved(turnedX(torus(0.05,0.008,BONE,0,8,3),Math.PI/2),x,0.4,-0.174+j*0.028));
      for(const s of [-1,1])parts.push(beam(x+0.052*s,0.662,-0.235,x+0.088*s,0.785,-0.238,0.012,"#e7ac46"));
      parts.push(box({ w: 0.054, h: 0.022, d: 0.01, color: x ? "#ff8353" : "#76ffbd", emissive: 1, offset: { x, y: 0.65, z: -0.15 } }));
      parts.push(bevelBox({ w: 0.12, h: 0.13, d: 0.09, color: "#292c2b", bevel: 0.01, offset: { x, y: 0.65, z: -0.2 } }));
      parts.push(along(turn([[0.045, 0], [0.045, 0.16], [0, 0.16]], 8, "#f18d47"), x, 0.4, -0.21, 0, 0, 1));
      for (const y of [0.81, 0.34]) parts.push(along(turn([[0.018, 0], [0.018, 0.02], [0, 0.02]], 6, "#c4bca7"), x, y, -0.24, 0, 0, 1));
    }
    return J.withJungle(shaded([], parts), g => {
      for (const [x, color] of [[-0.36, "#f05237"], [0.35, "#ffdd68"]])
        J.liana(g, [[x, 0.86, -0.18], [x * 0.7, 0.75, 0.08], [x, 0.4, 0.18], [x * 0.5, 0.27, -0.15]], 0.015, 0.015, color);
    });
  });
  // A long silver shaft reaches the upper service screw; the ochre fluted handle runs along +z into the palm.
  const repairDriver = cached(() => merge(
    Art.driver(),
    box({ w: 0.025, h: 0.009, d: 0.06, color: "#b7bec1", offset: { z: -0.15 } }),
    along(turn([[0.008, 0], [0.008, 0.41], [0, 0.41]], 6, "#a5afb3"), 0, 0, -0.14, 0, 0, 1),
    along(turn([[0.025, 0], [0.04, 0.025], [0.04, 0.17], [0.027, 0.2], [0, 0.2]], 8, "#ff6741"), 0, 0, 0.25, 0, 0, 1),
    moved(turnedX(torus(0.041, 0.005, "#235261", 0, 8, 4), Math.PI / 2), 0, 0, 0.3),
    moved(turnedX(torus(0.041, 0.005, "#235261", 0, 8, 4), Math.PI / 2), 0, 0, 0.39)
  ));
  const BEST_Y = 23;
  const attractStart = variants((i) => {
    const game = GAMES[i], palette = PALETTES[game.id];
    return [true, false].map((lit) => {
      const g = grid(GRID_W, GRID_H);
      centred(g, game.title, 1, 1);
      titleBones(g, BONE_INK[game.id]);
      rect(g, 33, 21, 5, 5, 4); rect(g, 34, 20, 3, 7, 4); at(g, 35, 22, 7);
      if (game.unavailable) { centred(g, "OUT OF", 10, 3); centred(g, "ORDER", 18, 3); }
      else if (lit) { centred(g, "PRESS", 10, 3); centred(g, "START", 18, 3); }
      return packed(bake(g, palette, PIXEL, 0.45));
    });
  });
  // The line under a loop: a best score, or a call to play, in the palette's ink 1. Built per string; the scene owns
  // and releases it.
  const lineIn = (palette, s) => {
    const g = grid(GRID_W, GRID_H), fit = s.slice(0, Math.floor((GRID_W + TRACKING) / (GLYPH_W + TRACKING)));
    centred(g, fit, BEST_Y, 1);
    const geo = bake(g, palette, PIXEL);
    for (let k = 2; k < geo.verts.length; k += 3) geo.verts[k] += 0.004;
    return geo;
  };
  // Each stage cabinet's best is kept while it reads the same, as the retro cabinets' are.
  const BEST_LINES = [];
  const bestLine = (i, s) => {
    const kept = BEST_LINES[i];
    if (kept && kept.s === s) return kept.geo;
    const geo = lineIn(PALETTES[GAMES[i].id], s);
    BEST_LINES[i] = { s, geo };
    return geo;
  };

  // ---- the retro games' loops -----------------------------------------------------------------------------
  // The mezzanine's cabinets loop their retro games as the stage's loop theirs: the same grid, frame count and PRESS
  // START blink, the best under the loop. Their names are too long for the 5x7 font, so the title is lettered in the
  // carved signs' five-row alphabet. Every palette shares its first five inks (the glass, the cabinet's trim, bone, and the
  // banana coin and its mark); each game's own follow.
  const RETRO_INKS = {
    invaders: ["#b98cff", "#c8ff5a", "#c68642", "#3a2414", "#8a5a2c", "#8e8e96", "#ff8a2a"],
    stampede: ["#bf623e", "#3a6e24", "#8a5a2c", "#c68642", "#3a2414", "#3d74a8", "#685972", "#ffd23a", "#9a4a26"],
    pong: ["#4a4a52", "#8a5a2c", "#c68642", "#3a2414", "#ff8a2a", "#e0452b", "#7a4e28"],
    snake: ["#b8872a", "#8a5a2c", "#6fae3a", "#1b1410"],
    flap: ["#b98cff", "#7a5ab8", "#b8ac94", "#ffcb50", "#ff8a2a", "#e0452b"],
    breaker: ["#8e8e96", "#b4b4bc", "#6b6b73", "#c68642", "#8a5a2c", "#ff8a2a", "#5a3a1e"],
    dash: ["#6fae3a", "#3a6e24", "#2f8a3a", "#8a5a2c", "#1b1410", "#c68642", "#3a2414", "#b98cff"],
    stacker: ["#8e8e96", "#5a5a62", "#d9953a", "#6fae3a", "#c8583a", "#4a7ab0", "#2fb8a0", "#fff3a0"]
  };
  const retroPalette = (r) => ["#07080d", CABINETS.find((c) => c.retro === r).trim, BONE, BANANA, "#8a5210", ...RETRO_INKS[RETRO[r].id]];
  const smallCentred = (g, s, y, c) => {
    const G = BL.hubModels.SIGN_GLYPHS;
    let width = -1;
    for (const ch of s) width += G[ch] ? G[ch][0].length + 1 : 4;
    let x = Math.floor((g.w - width) / 2);
    for (const ch of s) {
      const rows = G[ch];
      if (rows) for (let row = 0; row < rows.length; row++) for (let k = 0; k < rows[row].length; k++) if (rows[row][k] === "1") at(g, x + k, y + row, c);
      x += rows ? rows[0].length + 1 : 4;
    }
    return width;
  };
  // A triangle wave over `n` frames, 0 at f = 0 and 1 half way.
  const tri = (f, n = FRAMES) => { const k = (f % n) / n; return k < 0.5 ? k * 2 : 2 - k * 2; };
  // Each loop, a frame at a time into the anim box, seamless over FRAMES: ink 1 the trim, 2 bone, 3 banana, 5 on the
  // game's own.
  const RETRO_DRAW = {
    // The formation marches, an Ooga behind the shields throws a coconut up and a pterodactyl bursts.
    invaders: (g, f) => {
      const dx = f < 8 ? f >> 1 : 7 - (f >> 1), up = (f >> 1) & 1;
      for (let k = 0; k < 5; k++) {
        const x = 3 + k * 7 + dx;
        if (k === 2 && f >= 8) continue;
        if (up) { at(g, x, 10, 5); at(g, x + 4, 10, 5); rect(g, x + 1, 11, 3, 1, 5); at(g, x + 2, 12, 5); }
        else { at(g, x + 2, 10, 5); rect(g, x, 11, 5, 1, 5); at(g, x, 12, 5); at(g, x + 2, 12, 5); at(g, x + 4, 12, 5); }
      }
      for (let k = 0; k < 5; k++) { const x = 4 + k * 7 + dx; rect(g, x, 14, 3, 1, 6); at(g, x, 15, 6 - (f & 1)); at(g, x + 2, 15, 6 - (f & 1)); }
      for (const x of [3, 11, 26, 34]) { rect(g, x, 18, 4, 1, 10); at(g, x, 19, 10); at(g, x + 3, 19, 10); }
      rect(g, 19, 19, 3, 1, 8); rect(g, 19, 20, 3, 1, 7); at(g, 19, 21, 7); at(g, 21, 21, 7);
      if (f >= 2 && f < 8) at(g, 20, 18 - (f - 2), 9);
      else if (f < 2) at(g, 20, 18, 9);
      if (f >= 8 && f < 12) { const r = f - 7, cx = 21, cy = 11; at(g, cx - r, cy, 11); at(g, cx + r, cy, 11); at(g, cx, cy - r, 3); at(g, cx, cy + r, 3); }
    },
    // The game's valley, top down, on the glass's black as the other loops are: the cliff's ledge broken by three cave
    // mouths, the river's ripples with logs one way and rafts of turtles the other, the stones, a lane of mammoths and
    // the stampede's red herd galloping the other way in its dust, and the grass. An Ooga hops the herd's lane a hair
    // ahead of it and the mammoths' lane, waits on the stones, rides a raft and a log, and ducks into the middle cave,
    // which flashes. Palette: 5 mammoth, 6 grass and turtle, 7 log (4 under it), 8 skin, 9 hair, 10 ripple, 11 rock
    // and dust, 12 the herd's glowing eye, 13 the red herd.
    stampede: (g, f) => {
      const wrap = (v, p) => ((v % p) + p) % p;
      for (let x = 0; x < GRID_W; x++) { const c = wrap(x - 5, 13); if (c > 3) at(g, x, 10, 11); if (c === 0 || c === 3) at(g, x, 9, 11); }
      for (let x = 0; x < GRID_W; x++) { if (wrap(x - f, 6) === 2) at(g, x, 12, 10); if (wrap(x + f, 6) === 4) at(g, x, 14, 10); }
      for (let k = -1; k < 3; k++) { const x = k * 16 + wrap(f + 9, 16); rect(g, x, 11, 9, 1, 7); rect(g, x, 12, 9, 1, 4); }
      for (let k = -1; k < 4; k++) { const x = k * 16 + wrap(5 - f, 16); rect(g, x, 13, 2, 2, 6); rect(g, x + 3, 13, 2, 2, 6); }
      for (let x = 1; x < GRID_W; x += 3) at(g, x, 16, x % 7 === 1 ? 2 : 11);
      for (let k = -1; k < 3; k++) { const x = k * 16 + wrap(2 * f + 4, 16); rect(g, x + 1, 17, 4, 1, 5); rect(g, x, 18, 5, 1, 5); at(g, x + 4, 17, 9); at(g, x + 5, 18, 2); }
      for (let k = -1; k < 2; k++) {
        const x = k * 48 + wrap(30 - 3 * f, 48);
        for (let m = 0; m < 2; m++) { const mx = x + m * 7; rect(g, mx + 1, 19, 4, 1, 13); rect(g, mx, 20, 5, 1, 13); at(g, mx, 19, 12); at(g, mx - 1, 20, 2); }
        at(g, x + 14, 20, 11); at(g, x + 16, 19, 11); at(g, x + 18, 20, 11);
      }
      for (let x = 0; x < GRID_W; x += 2) at(g, x + (x & 2 ? 1 : 0), 22, 6);
      for (let x = 1; x < GRID_W; x += 6) at(g, x, 21, 6);
      for (let x = 4; x < GRID_W; x += 11) at(g, x, 21, 3);
      const ox = [18, 18, 18, 18, 18, 18, 18, 17, 17, 18, 19, 19, 19, 19, 19, 19][f], oy = [21, 21, 19, 17, 15, 15, 13, 13, 11, 11, 11, 9, 9, 9, 9, 9][f];
      rect(g, ox, oy, 3, 1, 9); rect(g, ox, oy + 1, 3, 1, 8);
      if (f >= 11 && f & 1) { at(g, ox - 1, oy, 8); at(g, ox + 3, oy, 8); }
      if (f >= 11 && f < 14) { const r = f - 10; at(g, ox + 1, oy - r, 3); at(g, ox - 1 - r, oy + 1, 3); at(g, ox + 3 + r, oy + 1, 3); }
    },
    // Down a walled court over a net of bones: the rival's return comes down, the Ooga smashes it back burning past the
    // rival's log, it bursts on the back wall while the rival sees stars, and the rival takes it up to serve again.
    pong: (g, f) => {
      const BX = [13, 15, 16, 18, 20, 21, 23, 25, 21, 17, 13, 9, 5, -1, -1, 13], BY = [12, 12, 13, 13, 14, 15, 15, 16, 15, 14, 13, 12, 10, -1, -1, 12];
      const rx = [13, 13, 14, 15, 16, 17, 18, 18, 17, 16, 15, 15, 15, 14, 14, 13][f], px = [19, 19, 20, 21, 22, 23, 24, 25, 25, 24, 23, 22, 21, 21, 20, 20][f], lift = f === 7 ? 1 : 0;
      for (let y = 9; y <= 21; y++) { at(g, 0, y, 5); at(g, 39, y, 5); }
      for (let x = 3; x < 37; x += 3) at(g, x, 15, 5);
      rect(g, rx - 1, 9, 3, 1, 8); rect(g, rx - 1, 10, 3, 1, 7); rect(g, rx - 3, 11, 7, 1, 11); at(g, rx - 3, 11, 6); at(g, rx + 3, 11, 6);
      if (f >= 12 && f <= 14) { at(g, rx + (f & 1 ? 2 : -2), 8, 3); at(g, rx + (f & 1 ? -1 : 1), 7, 3); }
      const club = f === 7 ? 3 : 2;
      rect(g, px - 3, 19 - lift, 7, 1, club); at(g, px - 3, 18 - lift, club); at(g, px + 3, 18 - lift, club); at(g, px - 3, 20 - lift, club); at(g, px + 3, 20 - lift, club);
      rect(g, px - 1, 20, 3, 1, 8); rect(g, px - 1, 21, 3, 1, 7);
      if (f >= 9 && f <= 12) at(g, BX[f - 2], BY[f - 2], 10);
      if (f >= 8 && f <= 12) at(g, BX[f - 1], BY[f - 1], 9);
      if (BX[f] >= 0) { const hot = f >= 7 && f <= 12; rect(g, BX[f], BY[f], 2, 2, hot ? 3 : 6); at(g, BX[f] + 1, BY[f] + 1, hot ? 9 : 4); }
      if (f === 7) { at(g, px - 5, 16, 3); at(g, px + 5, 16, 3); at(g, px, 14, 9); }
      if (f === 13) { at(g, 2, 9, 3); at(g, 5, 9, 9); at(g, 3, 11, 6); at(g, 6, 11, 3); at(g, 2, 12, 10); }
      else if (f === 14) { at(g, 1, 13, 6); at(g, 7, 12, 9); at(g, 4, 13, 10); }
    },
    // A freckled banana snake, two pixels thick with a bone eye and a snout, laps the screen and gulps the coconut in
    // its way (the burst flies up, a lump slides down it, and the coconut is back once the tail has passed).
    snake: (g, f) => {
      const cellAt = (p) => { p = ((p % 64) + 64) % 64; return p < 22 ? [9 + p, 10, 0, 1] : p < 32 ? [31, p - 12, -1, 0] : p < 54 ? [63 - p, 20, 0, -1] : [9, 74 - p, 1, 0]; };
      const [sx, sy, six, siy] = cellAt(f * 4 + 1);
      at(g, sx + six, sy + siy, 3);
      const [nx, ny] = cellAt(44);
      if (f < 11) { rect(g, nx, ny - 1, 2, 2, 6); at(g, nx, ny - 1, 5); }
      else if (f < 14) { const r = f - 10; at(g, nx - r, ny - 1 - r, 2); at(g, nx + 1 + r, ny - 1 - r, 3); at(g, nx, ny - 2 - r, 2); }
      for (let k = 17; k >= 0; k--) {
        const [x, y, ix, iy] = cellAt(f * 4 - k), ink = k === 17 ? 6 : 3;
        at(g, x, y, k === 0 ? 2 : ink); at(g, x + ix, y + iy, k && k < 17 && k % 3 === 0 ? 5 : ink);
      }
      if (f >= 12) { const [x, y, ix, iy] = cellAt(f * 4 - (f - 11) * 4); at(g, x - ix, y - iy, 3); }
    },
    // Bone gates stream over the lava, their gaps high and low in turn, and a pterodactyl threads each one's middle,
    // beating its wings on the climb, gliding down and taking the banana in each high gap.
    flap: (g, f) => {
      rect(g, 0, 21, GRID_W, 1, 10);
      for (let x = 0; x < GRID_W; x++) if ((x + 2 * f) % 6 < 2) at(g, x, 20, (x + 2 * f) % 12 < 6 ? 9 : 3);
      // A gate every 16 px scrolling 2 a frame, so after the loop's 32 px the high and low gaps stand where they began.
      for (let n = (f >> 3) - 1; n <= (f >> 3) + 3; n++) {
        const x = n * 16 - 2 * f + 20, top = n & 1 ? 14 : 10, bottom = top + 6;
        if (x < -3 || x > GRID_W + 1) continue;
        for (let y = 9; y < top; y++) { at(g, x, y, 2); at(g, x + 1, y, 7); }
        for (let y = bottom + 1; y < 21; y++) { at(g, x, y, 2); at(g, x + 1, y, 7); }
        rect(g, x - 1, top - 1, 4, 1, 2); rect(g, x - 1, bottom, 4, 1, 2);
        if (!(n & 1) && x > 12) { at(g, x, top + 2, 3); at(g, x + 1, top + 3, 3); at(g, x - 1, top + 2, 4); }
      }
      // A high gate crosses the ptero at f 4 and a low one at f 12; each is a bullseye.
      const px = 7, y = Math.round(15 + 2 * Math.cos(Math.PI * (f - 12) / 8)), climbing = f < 4 || f >= 12;
      rect(g, px + 1, y, 5, 1, 5); at(g, px, y, 6); rect(g, px + 5, y - 1, 2, 1, 5); at(g, px + 4, y - 2, 2); at(g, px + 3, y - 2, 2);
      at(g, px + 7, y - 1, 8); at(g, px + 8, y - 1, 8);
      if (!climbing) rect(g, px, y - 1, 4, 1, 6);
      else if (f & 2) { at(g, px + 2, y + 1, 5); at(g, px + 3, y + 1, 5); at(g, px + 2, y + 2, 5); at(g, px + 1, y + 3, 6); }
      else { at(g, px + 2, y - 1, 5); at(g, px + 3, y - 1, 5); at(g, px + 2, y - 2, 5); at(g, px + 1, y - 3, 6); }
      if ((f & 7) === 4 || (f & 7) === 5) { const r = f & 1 ? 3 : 2; at(g, px + 4 + r, y, 3); at(g, px + 4 - r, y, 3); at(g, px + 4, y + r, 3); at(g, px + 4, y - r, 3); }
    },
    // An Ooga holding a log over its head bounces a coconut up into an ember rock, which blows out the rocks round it
    // in a burst of fire; the coconut drops back onto the log and rides it home. The coconut flies a pixel clear of
    // the log and rides its right end, never over the Ooga's head, and the log is dark husk and wider than the Ooga,
    // so the three never run together into one shape at the cabinet's size.
    breaker: (g, f) => {
      const boom = f >= 7;
      for (let row = 0; row < 3; row++) for (let k = 0; k < 7; k++) {
        const x = 2 + k * 5 + (row & 1) * 2, y = 9 + row * 2, ember = row === 2 && k === 3;
        if (boom && row > 0 && x + 3 >= 13 && x <= 25) continue;
        rect(g, x, y, 4, 1, ember ? 10 : [6, 5, 7][row]);
        if (ember) at(g, x + 1 + (f & 1), y, 3);
      }
      if (f >= 7 && f < 11) {
        const r = f - 6;
        at(g, 19 - r, 13, 10); at(g, 19 + r, 13, 10); at(g, 19, 13 - r, 3);
        if (r < 3) { at(g, 19 - r, 13 - r, 3); at(g, 19 + r, 13 - r, 3); }
      }
      const cx = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 20, 17, 14, 12][f], cy = [16, 15, 15, 15, 14, 14, 14, 14, 15, 15, 15, 16, 16, 16, 16, 16][f];
      const lx = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 18, 15, 12, 10][f];
      rect(g, cx, cy, 2, 2, 9); at(g, cx, cy, 8);
      rect(g, lx - 4, 19, 9, 1, 11); at(g, lx - 4, 19, 8); at(g, lx + 4, 19, 8);
      at(g, lx - 2, 20, 8); rect(g, lx - 1, 20, 2, 1, 4); at(g, lx + 1, 20, 8); rect(g, lx - 1, 21, 2, 1, 8);
      if (f === 11) { at(g, lx - 5, 18, 2); at(g, lx + 5, 18, 2); }
    },
    // An Ooga on a dino runs, the ground streaming by, hops a cactus and takes the banana over it at the top of the
    // jump; a pterodactyl flaps across overhead, its wings a V up and down off its body.
    dash: (g, f) => {
      rect(g, 0, 21, GRID_W, 1, 8);
      for (let x = 0; x < GRID_W; x++) if (((x + 3 * f) & 7) === 0) at(g, x, 21, 6);
      const px = ((36 - 3 * f) % 48 + 48) % 48 - 4, wy = f & 2 ? -1 : 1;
      rect(g, px, 10, 3, 1, 12); at(g, px - 1, 10, 3);
      at(g, px, 10 + wy, 12); at(g, px - 1, 10 + 2 * wy, 12); at(g, px + 2, 10 + wy, 12); at(g, px + 3, 10 + 2 * wy, 12);
      const cx = 44 - 3 * f;
      rect(g, cx, 17, 2, 4, 7); at(g, cx - 1, 18, 7); at(g, cx - 1, 17, 7); at(g, cx + 2, 19, 7); at(g, cx + 2, 18, 7);
      if (f < 11) { at(g, cx, 13, 3); at(g, cx + 1, 13, 3); at(g, cx + 2, 12, 3); at(g, cx + 2, 11, 4); }
      else if (f < 13) { const r = f - 9; at(g, 11 - r, 12, 2); at(g, 11 + r, 12, 2); at(g, 11, 12 - r, 3); at(g, 11, 12 + r, 3); }
      const dy = 20 - [0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4, 5, 5, 4, 2, 0][f];
      rect(g, 9, dy - 4, 3, 2, 5); at(g, 11, dy - 4, 9); at(g, 12, dy - 3, 2); rect(g, 5, dy - 2, 5, 2, 5); at(g, 4, dy - 2, 6); at(g, 3, dy - 1, 6);
      at(g, 6, dy - 5, 11); at(g, 7, dy - 5, 11); at(g, 6, dy - 4, 11); at(g, 7, dy - 4, 10); at(g, 7, dy - 3, 10); at(g, 8, dy - 3, 10);
      if (dy < 20) { at(g, 6, dy, 6); at(g, 8, dy, 6); }
      else if (f & 1) { at(g, 6, dy, 6); at(g, 8, dy - 1, 6); } else { at(g, 6, dy - 1, 6); at(g, 8, dy, 6); }
    },
    // An ochre T stone tumbles down the stone well and drops its point into the gap; the full row flashes and
    // crumbles, the stack drops a row and a slate stone comes in. Cells are 2 px, six to the well's width.
    stacker: (g, f) => {
      rect(g, 13, 9, 1, 13, 6); rect(g, 26, 9, 1, 13, 6); rect(g, 13, 21, 14, 1, 6);
      const cell = (c, row, ink) => { if (row >= 0) rect(g, 14 + c * 2, 9 + row * 2, 2, 2, ink); };
      const stone = (s, c, row, ink, lit) => { for (let k = 0; k < 8; k += 2) cell(c + s[k], row + s[k + 1], row + s[k + 1] === 5 && lit ? 12 : ink); };
      const T = [[1, 0, 0, 1, 1, 1, 2, 1], [1, 0, 1, 1, 2, 1, 1, 2], [0, 0, 1, 0, 2, 0, 1, 1]];
      if (f < 10) {
        const lit = f >= 6 && !(f & 1);
        [8, 8, 9, 0, 10, 10].forEach((ink, c) => { if (ink) cell(c, 5, lit ? 12 : ink); });
        cell(0, 4, 11); cell(5, 4, 5);
        stone(T[f < 2 ? 0 : f < 4 ? 1 : 2], 2, Math.min(f, 5) - 1, 7, lit);
        if (f === 7 || f === 9) { at(g, 16, 16, 3); at(g, 21, 15, 3); at(g, 24, 16, 3); }
      } else {
        cell(0, 5, 11); cell(2, 5, 7); cell(3, 5, 7); cell(4, 5, 7); cell(5, 5, 5);
        if (f >= 12) stone([0, 0, 0, 1, 1, 1, 2, 1], 1, f - 13, 10, false);
      }
    }
  };
  // A retro game's loop, by its index in RETRO: its title, flanked by bones when there is room, then the anim box.
  const retroFrames = variants((r) => {
    const game = RETRO[r], palette = retroPalette(r), frames = [];
    for (let f = 0; f < FRAMES; f++) {
      const g = grid(GRID_W, GRID_H);
      const width = smallCentred(g, game.title, 2, 1);
      RETRO_DRAW[game.id](g, f);
      if (width <= GRID_W - 10) titleBones(g, 2);
      frames.push(packed(bake(g, palette, PIXEL, 0.45)));
    }
    return frames;
  });
  // Its PRESS START blink over a banana coin, lit and dark, as the stage's cabinets blink theirs.
  const retroStart = variants((r) => {
    const game = RETRO[r], palette = retroPalette(r);
    return [true, false].map((lit) => {
      const g = grid(GRID_W, GRID_H);
      const width = smallCentred(g, game.title, 2, 1);
      if (width <= GRID_W - 10) titleBones(g, 2);
      rect(g, 33, 21, 5, 5, 3); rect(g, 34, 20, 3, 7, 3); at(g, 35, 22, 4);
      if (lit) { centred(g, "PRESS", 10, 2); centred(g, "START", 18, 2); }
      return packed(bake(g, palette, PIXEL, 0.45));
    });
  });
  // The best under a retro loop in the signs' 3x5 alphabet, which fits ten characters where the 5x7 font fits six,
  // so a best in the thousands is never cut. Each cabinet's is kept while it reads the same, so a visit to the hall
  // bakes only a line whose best changed.
  const RETRO_LINES = [];
  const retroLine = (r, s) => {
    const kept = RETRO_LINES[r];
    if (kept && kept.s === s) return kept.geo;
    const g = grid(GRID_W, GRID_H);
    smallCentred(g, s, BEST_Y + 1, 1);
    const geo = bake(g, retroPalette(r), PIXEL);
    for (let k = 2; k < geo.verts.length; k += 3) geo.verts[k] += 0.004;
    RETRO_LINES[r] = { s, geo };
    return geo;
  };

  // ---- hides and fire for the carnival machines -----------------------------------------------------------
  // A shaggy mammoth pelt pegged out flat facing +z, `w` by `h` round the origin (the hall's `hide` has the leopard
  // and the tiger): a rounded pelt with a leg flap at each corner under rows of long tufts in three browns shingled
  // down it, each tip lifted off the pelt, the last row a ragged fringe. A flat part.
  const MAMMOTH_FUR = ["#3c1c29", "#87392f", "#bf623e"];
  const shaggyFur = (w, h, seed) => {
    const g = geometry(), rand = mulberry32(seed), rx = w * 0.42, ry = h * 0.42;
    daubDot(g, 0, 0, rx, ry, MAMMOTH_FUR[0], 0, 0, 0, 14);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) daubDot(g, sx * w * 0.36, sy * h * 0.36, w * 0.14, h * 0.09, MAMMOTH_FUR[0], 0, sx * sy * 0.7, 0, 8);
    for (let row = 0; row < 8; row++) {
      const y = ry * (0.92 - row * 0.26), half = Math.max(rx * 0.3, rx * Math.sqrt(Math.max(0, 1 - (y / ry) ** 2))), n = Math.max(3, Math.round(half * 2 / 0.05));
      for (let k = 0; k < n; k++) {
        const x = -half + (k + 0.5) * half * 2 / n + (rand() - 0.5) * 0.015, tw = half / n * 1.25, len = h * (0.14 + rand() * 0.1), z = 0.004 + row * 0.003;
        const a = pushVert(g, x - tw, y + 0.02, z), b = pushVert(g, x + tw, y + 0.02, z), tip = pushVert(g, x + (rand() - 0.5) * 0.03, y - len, z + 0.014);
        face(g, [a, tip, b], hexToRgb(MAMMOTH_FUR[Math.floor(rand() * 3)]), { emissive: 0 });
      }
    }
    return g;
  };
  // Long shaggy fur hung in fringes grown with the jungle kit (the air hockey stone's edges, the baby mammoth ride's
  // flanks and crown): four browns of its own, not the pelt's three, dark to light as `garland` and `sprig` take them.
  const SHAG = ["#3a2414", "#54361f", "#6a4628", "#80583a"].map(hexToRgb);
  // The mammoth's pelt on the hall's floor, laid out flat facing +z, `w` by `h` round the origin, so its shape reads
  // from above: the body, a leg splayed out from each corner to a round paw, the head at +x with an ear flopped out
  // each side and the trunk curling off its end, and a short tail at -x, all one red-brown hide with a darker stripe
  // down its back and two eye holes; shaggy locks of fur only round its rim, a long one and a short one between each
  // two, pointing out. Each lobe an oval [x, y, rx, ry, turn] in fractions of `w` and `h`. A flat part.
  const PELT_LOBES = [[-0.12, 0, 0.3, 0.34, 0], [0.3, 0.01, 0.12, 0.2, 0], [0.25, 0.22, 0.07, 0.14, 0.5], [0.25, -0.22, 0.07, 0.14, -0.5],
    [0.41, 0, 0.035, 0.07, 0], [0.445, 0.07, 0.028, 0.055, 0.4], [0.465, 0.16, 0.022, 0.045, 0.1], [0.462, 0.25, 0.018, 0.04, -0.3],
    [0.09, 0.41, 0.07, 0.13, 0.35], [0.09, -0.41, 0.07, 0.13, -0.35], [-0.32, 0.41, 0.07, 0.13, -0.3], [-0.32, -0.41, 0.07, 0.13, 0.3],
    [0.12, 0.5, 0.05, 0.07, 0], [0.12, -0.5, 0.05, 0.07, 0], [-0.35, 0.5, 0.05, 0.07, 0], [-0.35, -0.5, 0.05, 0.07, 0],
    [-0.43, 0.01, 0.035, 0.035, 0], [-0.465, 0.04, 0.02, 0.03, 0]];
  const PELT = { hide: "#8a5530", stripe: "#6e4226", eye: "#24160c", locks: ["#6a3e22", "#9a643c", "#ae7646"] };
  const mammothPelt = (w, h, seed) => {
    const g = geometry(), rand = mulberry32(seed), lobes = PELT_LOBES.map(([x, y, rx, ry, t]) => [x * w, y * h, rx * w, ry * h, t]);
    const inside = (px, py) => lobes.some(([x, y, rx, ry, t]) => {
      const dx = px - x, dy = py - y, c = Math.cos(t), s = Math.sin(t), u = dx * c + dy * s, v = -dx * s + dy * c;
      return (u / rx) ** 2 + (v / ry) ** 2 < 1;
    });
    for (const [x, y, rx, ry, t] of lobes) daubDot(g, x, y, rx, ry, PELT.hide, 0.07, t, 0, rx > 0.3 ? 16 : 10);
    daubDot(g, lobes[0][0] + 0.05 * w, 0, 0.27 * w, 0.075 * h, PELT.stripe, 0.05, 0, 0.001, 12);
    for (const sy of [-1, 1]) daubDot(g, 0.34 * w, sy * 0.07 * h, 0.022, 0.016, PELT.eye, 0, 0, 0.001, 6);
    // The locks round the rim: along each lobe's edge wherever no other lobe covers it.
    for (const [x, y, rx, ry, t] of lobes) {
      const c = Math.cos(t), s = Math.sin(t), n = Math.max(8, Math.round(Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry))) / 0.06));
      for (let k = 0; k < n * 2; k++) {
        const a = k / (n * 2) * Math.PI * 2, eu = Math.cos(a) * rx, ev = Math.sin(a) * ry, px = x + eu * c - ev * s, py = y + eu * s + ev * c;
        let nx = Math.cos(a) / rx * c - Math.sin(a) / ry * s, ny = Math.cos(a) / rx * s + Math.sin(a) / ry * c;
        const nl = Math.hypot(nx, ny), long = k % 2 === 0;
        nx /= nl; ny /= nl;
        if (inside(px + nx * 0.015, py + ny * 0.015)) continue;
        const len = (long ? 0.06 : 0.035) + rand() * 0.04, half = long ? 0.036 : 0.028, lean = (rand() - 0.5) * 0.5, tx = -ny, ty = nx, back = long ? 0.03 : 0.05;
        const at = (u, v) => [px + tx * u + nx * v, py + ty * u + ny * v];
        daubPoly(g, [at(-half, -back), at(-half * 0.8 + lean * len * 0.5, len * 0.55), at(lean * len, len), at(half * 0.8 + lean * len * 0.5, len * 0.55), at(half, -back)],
          PELT.locks[long ? 1 + Math.floor(rand() * 2) : 0], 0.05, long ? 0.002 : 0.003);
      }
    }
    return g;
  };
  // A leopard skin pegged out flat facing +z, `w` by `h` round the origin: a warm tawny pelt with a ragged edge, a leg
  // pulled out to each corner with a bone peg through its paw, the head at -x and the tail curling up from +x; big
  // rosettes over the back (a darker heart ringed by four dark petals) and solid spots toward the edges and down the
  // legs. A flat part, `seed` fixing the edge and the marks; the tawny keeps a faint warmth (`LEOPARD_WARM`) so it
  // still reads as fur in a counter's shadow. Not `hide("leopard")`, a stretched sheet (suede behind, broken
  // rosettes, able to sag or wrap): this is the whole skin, head, legs and tail, for the coconut shy's front.
  const LEOPARD = ["#f0b052", "#c07830", "#2e1c0e"];
  const LEOPARD_WARM = 0.1;
  const leopardPelt = (w, h, seed) => {
    const g = geometry(), rand = mulberry32(seed), rx = w * 0.38, ry = h * 0.36, [tawny, heart, ink] = LEOPARD, E = LEOPARD_WARM;
    const mid = pushVert(g, 0, 0, 0), rim = [];
    for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, j = 0.94 + rand() * 0.12; rim.push(pushVert(g, Math.cos(a) * rx * j, Math.sin(a) * ry * j, 0)); }
    for (let k = 0; k < 24; k++) face(g, [mid, rim[k], rim[(k + 1) % 24]], hexToRgb(tawny), { emissive: E });
    const paws = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => [sx, sy, sx * w * 0.44, sy * h * 0.4]));
    for (const [sx, sy, px, py] of paws) {
      daubTaper(g, [[sx * rx * 0.55, sy * ry * 0.5], [sx * rx * 0.95, sy * ry * 0.95], [px, py]], (t) => h * (0.26 - 0.12 * t), tawny, E);
      daubDot(g, px, py, h * 0.075, h * 0.06, tawny, E, 0, 0, 8);
      daubDot(g, px, py, h * 0.03, h * 0.03, BONE, E, 0, 0.01, 6);
    }
    daubDot(g, -rx * 1.08, ry * 0.08, h * 0.14, h * 0.12, tawny, E, 0.2, 0, 10);
    for (const sy of [-1, 1]) daubDot(g, -rx * 1.16, ry * 0.08 + sy * h * 0.11, h * 0.045, h * 0.045, tawny, E, 0, 0, 6);
    daubTaper(g, [[rx * 0.92, -ry * 0.1], [rx * 1.12, -ry * 0.05], [rx * 1.24, ry * 0.25], [rx * 1.2, ry * 0.5]], (t) => h * (0.08 - 0.05 * t), tawny, E);
    // The rosettes in staggered rows, each whole inside the back's oval; the spots scattered round the edge and down
    // the legs.
    for (let row = -1; row <= 1; row++) for (let x = -rx * 0.78 + (row & 1) * 0.1; x < rx * 0.8; x += 0.2) {
      const y = row * ry * 0.46 + (rand() - 0.5) * 0.03, q = 0.048 + rand() * 0.02, t0 = rand() * Math.PI;
      if (DOT.some(([c, s]) => ((x + c * q * 1.2) / rx) ** 2 + ((y + s * q * 1.2) / ry) ** 2 > 0.86)) continue;
      daubDot(g, x, y, q * 0.6, q * 0.55, heart, E, t0, 0.004, 8);
      for (let k = 0; k < 4; k++) { const a = t0 + k * Math.PI / 2 + (rand() - 0.5) * 0.4; daubDot(g, x + Math.cos(a) * q * 0.82, y + Math.sin(a) * q * 0.76, q * 0.36, q * 0.17, ink, 0, a + Math.PI / 2, 0.006, 7); }
    }
    for (let k = 0; k < 14; k++) {
      const a = rand() * Math.PI * 2, s = 0.8 + rand() * 0.1, r = 0.014 + rand() * 0.01;
      daubDot(g, Math.cos(a) * rx * s, Math.sin(a) * ry * s, r, r, ink, 0, 0, 0.004, 6);
    }
    for (const [sx, sy, px, py] of paws) daubDot(g, sx * rx * 0.97 + (px - sx * rx * 0.97) * 0.5, sy * ry * 0.97 + (py - sy * ry * 0.97) * 0.5, 0.016, 0.016, ink, 0, 0, 0.004, 6);
    return g;
  };
  // Fire, the room's light. A machine's flames are copies of the hall's `blaze` folded into its `glow`, `h` tall as
  // `scaled(blaze(), h * 2)`. `torchHead` is the cup a torch burns in, a bark cup `r` round on a post's top at (x, y,
  // z), a round part, its embers glowing in it (the hall's torches burn in woven cups of their own, in `lanterns`);
  // its flame stands `r` * 1.2 over the post. `shellLantern` is a coconut-shell lantern `r` round
  // hung from the origin: a light husk (`shell`, a round part) with five big diamonds carved round its middle, one
  // under its eyes like a mouth, and a small triangle over each gap, every hole edged in the cream of the cut flesh;
  // the fire (`light`) shows through them and through its wide open foot.
  const LANTERN_HUSK = "#a8773f";
  const torchHead = (x, y, z, r) => {
    const cup = turn([[r * 0.55, 0], [r, r * 0.85], [r * 1.12, r * 1.4], [r * 0.86, r * 1.4]], 10, "#723733"), streak = hexToRgb("#4a3020");
    cup.faces.forEach((f, n) => { if (n % 10 % 3 === 1) f.color = streak; });
    return moved(merge(cup, lathe({ profile: [[r * 0.86, r * 1.4], [0, r * 1.2]], segments: 10, color: "#ff743c", emissive: 0.8 })), x, y, z);
  };
  const shellLantern = (r) => {
    const shell = [moved(nut(LANTERN_HUSK, r, false, false), 0, -r, 0)], light = [];
    // A hole `e` round with `sides` corners, `polar` from the top and `a` round from +x: a cap hugging the husk in
    // the cut's cream, and the fire a little proud of it and smaller.
    const hole = (sides, e, polar, a) => {
      const nx = Math.sin(polar) * Math.cos(a), ny = Math.cos(polar), nz = Math.sin(polar) * Math.sin(a);
      const cap = (k, lift, color, emissive) => {
        const R = r * lift, rows = [1, 0.5, 0].map((f) => [k * f, Math.sqrt(R * R - k * k * f * f) - R]);
        return along(lathe({ profile: rows, segments: sides, color, emissive }), nx * R, -r + ny * R, nz * R, nx, ny, nz);
      };
      shell.push(cap(e * 1.3, 1.02, "#fff0be", 0));
      light.push(cap(e, 1.045, "#ffe671", 1));
    };
    for (let k = 0; k < 5; k++) {
      const a = Math.PI / 2 + k / 5 * Math.PI * 2;
      hole(4, r * 0.3, Math.PI / 2 + 0.06, a);
      hole(3, r * 0.15, Math.PI / 2 - 0.66, a + Math.PI / 5);
    }
    hole(10, r * 0.6, Math.PI, 0);
    return { shell: merge(...shell), light: merge(...light) };
  };
  // A ring or cup laid on the board's slope at (u, v).
  const onBoard = (geo, u, v, lift = 0) => {
    const p = SKEE.at(u, v, {});
    return moved(turnedX(geo, SKEE.tilt), p.x, p.y + lift, p.z);
  };
  // The paint along a lane's side, in the side's own frame: `x` metres back along -z, `y` up. The side runs from x 0.3
  // to 4.8 under its top edge, `y0` at the front to `y1` at the back; the wedge under the stone starts at `w0`.
  const skeeFrieze = (y0, y1, w0) => {
    const g = geometry(), top = (x) => y0 + (y1 - y0) * (x - 0.3) / 4.5, E = 0.12;
    daubStroke(g, Array.from({ length: 45 }, (_, k) => { const x = 0.42 + 4.26 * k / 44; return [x, top(x) - 0.13 + (k % 2 ? 0.04 : -0.04)]; }), 0.035, EARTH_OCHRE, E);
    daubOoga(g, 0.62, 0.03, 0.42, EARTH_CHALK, E);
    for (const [x, y, r] of [[1.2, 0.5, 0.042], [1.65, 0.47, 0.038], [2.1, 0.38, 0.034]]) daubDot(g, x, y, r, r, EARTH_CHALK, E);
    daubHand(g, 2.75, 0.12, 0.32, 0.2, EARTH_RED, E);
    daubDot(g, 3.65, 0.34, 0.2, 0.2, EARTH_RED, E);
    daubDot(g, 3.65, 0.34, 0.13, 0.13, EARTH_CHALK, E, 0, 0.003);
    daubDot(g, 3.65, 0.34, 0.06, 0.06, EARTH_RED, E, 0, 0.006);
    daubHand(g, 4.38, 0.16, 0.3, -0.25, EARTH_OCHRE, E);
    daubSpiral(g, w0 + 0.62, 0.55, 0.27, 0.035, EARTH_OCHRE, E);
    return daubHand(g, w0 + 1.2, 1.1, 0.3, 0.1, EARTH_CHALK, E);
  };
  const skeeLane = cached(() => {
    const { withJungle, liana, sagPoints, sprig, bamboo, lashing, log } = BL.hubModels;
    const w = SKEE.w, round = [], flat = [], glow = [], rand = mulberry32(61);
    const a0 = SKEE.alleyY(SKEE.foul), a1 = SKEE.alleyY(SKEE.hump), alley = (z) => a0 + (a1 - a0) * (z - SKEE.foul) / (SKEE.hump - SKEE.foul);
    // The board's top end; the scoreboards' height (`top`), the backboard (`back`, its planks' face at `face`), the
    // net's roof and the bone across the backboard.
    const L = SKEE.centre + SKEE.top + 0.12, end = [SKEE.board.z - Math.cos(SKEE.tilt) * L, SKEE.board.y + Math.sin(SKEE.tilt) * L];
    const top = end[1] + 0.9, back = end[0] - 0.15, face = back - 0.035, roof = end[1] + 0.3, bone = top + 1.05;
    // The lane's body under the alley and a wedge under the board; the alley, four bark-brown planks each laid in two
    // lengths butted at a staggered joint, dark seams sunk between them and the bark left on the outer edges of the
    // two outside ones, between bark logs; and a log across its end for the hump.
    flat.push(sideShape(ccw([[-0.3, 0], [-4.8, 0], [-4.8, a1 - 0.06], [-0.3, a0 - 0.06]]), 0, w + 0.3, TIMBER_DK));
    flat.push(sideShape(ccw([[-4.75, 0], [back - 0.05, 0], [back - 0.05, end[1] - 0.06], [end[0], end[1] - 0.06], [-4.75, 1.08]]), 0, w + 0.3, TIMBER_DK));
    const PLANK_BROWNS = ["#6a4428", "#5c3b22", "#71492c", "#634026"], at = (z, lift) => [z, alley(z) + lift];
    for (let k = 0; k < 4; k++) {
      const joint = SKEE.foul + (SKEE.hump - SKEE.foul) * [0.35, 0.58, 0.46, 0.66][k];
      for (const [z0, z1] of [[SKEE.foul, joint + 0.022], [joint - 0.022, SKEE.hump]]) flat.push(strip((k - 1.5) * w / 4, at(z0, -0.03), at(z1, -0.03), PLANK_BROWNS[(k + (z0 === SKEE.foul ? 0 : 2)) % 4], w / 4 - 0.018, 0.06));
    }
    for (const x of [-w / 4, 0, w / 4]) flat.push(strip(x, at(SKEE.foul, -0.04), at(SKEE.hump, -0.04), "#1c120a", 0.02, 0.04));
    for (const sx of [-1, 1]) flat.push(strip(sx * (w / 2 - 0.02), at(SKEE.foul, -0.012), at(SKEE.hump, -0.012), BARK, 0.03, 0.03));
    for (const sx of [-1, 1]) round.push(log(sx * 0.5, alley(-0.35) + 0.02, -0.35, sx * 0.5, alley(-4.72) + 0.02, -4.72, 0.085));
    round.push(log(-0.42, a1, -4.76, 0.42, a1, -4.76, 0.09));
    // The paint: the frieze down each side (mirrored on the -x side so its Ooga still throws toward the stone), and
    // handprints and a zigzag across the front.
    const frieze = () => skeeFrieze(a0 - 0.06, a1 - 0.06, 4.75);
    flat.push(moved(turnedY(frieze(), Math.PI / 2), (w + 0.3) / 2 + 0.003, 0, 0), moved(turnedY(mirroredX(frieze()), -Math.PI / 2), -(w + 0.3) / 2 - 0.003, 0, 0));
    const front = geometry();
    daubZigzag(front, -0.46, 0.46, 0.56, 0.045, 6, 0.035, EARTH_OCHRE, 0.12);
    daubHand(front, -0.25, 0.1, 0.3, 0.15, EARTH_RED, 0.12);
    daubHand(front, 0.24, 0.12, 0.28, -0.2, EARTH_CHALK, 0.12);
    flat.push(moved(front, 0, 0, -0.297));
    // Each side's guard: a bamboo rail lashed to a post at the foul line and run on through the cage's post at the
    // hump, two dry canes under it and a post halfway lashed to them all. The cage over the stone is the two hump
    // posts and a crossbar lashed across their tops.
    const X = 0.56, Z0 = -0.38, Z1 = -4.62, ZM = -2.5, rail = (z) => 1.34 + (z - Z0) / (Z1 - Z0) * 0.3;
    flat.push(Art.lane(rail, alley));
    for (const sx of [-1, 1]) {
      round.push(bamboo(sx * X, a0, Z0, sx * X, rail(Z0) + 0.07, Z0, 0.034), lashing(sx * X, rail(Z0), Z0, 0, 1, 0, 0.034));
      round.push(bamboo(sx * X, rail(Z0 + 0.05), Z0 + 0.05, sx * X, rail(Z1 - 0.05), Z1 - 0.05, 0.032));
      round.push(bamboo(sx * X, a1 + 0.02, Z1, sx * X, roof + 0.07, Z1, 0.04), lashing(sx * X, roof, Z1, 0, 1, 0, 0.04));
      for (const drop of [0.19, 0.37]) round.push(bambooRun(sx * X, rail(Z0 + 0.05) - drop, Z0 + 0.05, sx * X, rail(Z1 - 0.05) - drop, Z1 - 0.05, 0.024, "#deb75e"));
      round.push(bamboo(sx * X, alley(ZM) + 0.02, ZM, sx * X, rail(ZM) + 0.06, ZM, 0.03, "#deb75e"));
      for (const drop of [0, 0.19, 0.37]) round.push(lashing(sx * X, rail(ZM) - drop, ZM, 0, 1, 0, 0.03));
    }
    round.push(bamboo(-X - 0.07, roof, Z1, X + 0.07, roof, Z1, 0.034));
    // The target: a flagstone laid along the board, its face a hair under where `SKEE.at` puts things, overhanging
    // the wedge a little. On it the rings in earth paint with an ember crack glowing between each, a ring of chalk
    // dots round them (none under a cup), a handprint in each lower corner and the hole in their middle; then the
    // cups: half coconut shells standing proud of the stone round their holes, streaked husk outside, a cream cut
    // edge and a dark inside, each glowing round its lip.
    const slope = -Math.atan2(end[1] - SKEE.board.y, end[0] - SKEE.board.z), sink = 0.018 - 0.07;
    flat.push(moved(turnedX(bevelBox({ w: w + 0.32, h: 0.14, d: L + 0.06, color: "#716457", bevel: 0.045 }), slope), 0,
      (SKEE.board.y + end[1]) / 2 + Math.cos(SKEE.tilt) * sink, (SKEE.board.z + end[0]) / 2 + Math.sin(SKEE.tilt) * sink));
    // Painted by hand: every ring runs a little out of round, the same way at the same radius so the cracks keep
    // between the bands, and the stone shows through the paint in specks.
    const byHand = (geo) => {
      const v = geo.verts;
      for (let k = 0; k < v.length; k += 3) {
        const d = Math.hypot(v[k], v[k + 2]);
        if (d < 1e-6) continue;
        const a = Math.atan2(v[k + 2], v[k]), f = 1 + Math.sin(a * 3 + d * 21) * 0.035 + Math.sin(a * 5 - d * 13) * 0.02;
        v[k] *= f; v[k + 2] *= f;
      }
      return geo;
    };
    const band = (r0, r1, color, e) => onBoard(byHand(lathe({ profile: [[r1, 0], [r0, 0]], segments: 32, color, emissive: e })), 0, 0);
    glow.push(band(0.1, 0.17, tint(EARTH_RED, 0.85), 0.08), band(0.19, 0.29, tint(EARTH_CHALK, 0.82), 0.05), band(0.31, 0.44, tint(EARTH_OCHRE, 0.82), 0.06));
    for (const r of SKEE.rings.slice(0, 3)) glow.push(onBoard(byHand(lathe({ profile: [[r + 0.006, 0.001], [r - 0.006, 0.001]], segments: 32, color: EMBER_GLOW, emissive: 0.18 })), 0, 0));
    const speck = mulberry32(62);
    for (let k = 0; k < 22; k++) {
      const a = speck() * Math.PI * 2, d = 0.11 + speck() * 0.32, r = 0.006 + speck() * 0.008;
      flat.push(onBoard(lathe({ profile: [[r, 0.0015], [0, 0.0015]], segments: 5, color: k % 2 ? "#6e6254" : "#857868" }), Math.sin(a) * d, Math.cos(a) * d));
    }
    // The ochre band made a sun: a short ray between every other pair of chalk dots, where the dots run.
    const rays = geometry();
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * Math.PI * 2, u = Math.sin(a) * 0.53, v = Math.cos(a) * 0.53;
      if (Math.hypot(u, v - SKEE.fifty.v) < 0.17 || Math.hypot(Math.abs(u) - SKEE.hundred.u, v - SKEE.hundred.v) < 0.15 || v < -0.3 && Math.abs(u) > 0.22) continue;
      glow.push(onBoard(lathe({ profile: [[0.018, 0], [0, 0.001]], segments: 6, color: EARTH_CHALK, emissive: 0.12 }), u, v));
      const b = a + Math.PI / 24;
      if (k % 2 === 0 && Math.hypot(Math.sin(b) * 0.5, Math.cos(b) * 0.5 - SKEE.fifty.v) > 0.17) daubStroke(rays, [[Math.sin(b) * 0.46, Math.cos(b) * 0.46], [Math.sin(b) * 0.53, Math.cos(b) * 0.53]], 0.024, tint(EARTH_OCHRE, 0.82), 0.06);
    }
    flat.push(onBoard(moved(turnedX(rays, -Math.PI / 2), 0, 0.0015, 0), 0, 0));
    for (const sx of [-1, 1]) flat.push(onBoard(turnedX(daubHand(geometry(), 0, 0, 0.22, -sx * 0.3, sx < 0 ? EARTH_RED : EARTH_CHALK, 0.15), -Math.PI / 2), sx * 0.38, -0.66, 0.004));
    flat.push(onBoard(lathe({ profile: [[0, 0], [0.09, 0], [0.09, 0.012], [0, 0.012]], segments: 16, color: "#120c08" }), 0, 0, 0.001));
    const streak = hexToRgb("#54391d"), cup = (u, v, r, color, h = 0.05) => {
      flat.push(onBoard(Art.cupRim(r, h), u, v));
      const husk = turn([[r + 0.03, 0], [r + 0.026, h * 0.55], [r + 0.012, h]], 9, "#6b4a26");
      husk.faces.forEach((f, k) => { if (k % 9 % 3 === 1) f.color = streak; });
      for (const part of [husk, turn([[r + 0.012, h], [r - 0.002, h]], 9, "#fff0be"), turn([[r - 0.002, h], [r - 0.012, h * 0.4], [r * 0.6, -0.004], [0, -0.004]], 9, "#140e0a")]) round.push(onBoard(part, u, v));
      glow.push(onBoard(ring({ r: r + 0.022, thickness: 0.007, y: h - 0.012, segments: 12, color, emissive: 1 }), u, v));
    };
    cup(0, SKEE.fifty.v, SKEE.fifty.r, EMBER_GLOW);
    for (const sx of [-1, 1]) cup(sx * SKEE.hundred.u, SKEE.hundred.v, SKEE.hundred.r, "#ffdb72");
    // The backboard: three big planks, the middle one tallest, with a bone across them over the scoreboards.
    for (const k of [-1, 0, 1]) { const h = bone + (k ? 0.17 : 0.34); flat.push(bevelBox({ w: 0.39, h, d: 0.14, color: k ? TIMBER_DK : TIMBER, bevel: 0.04, offset: { x: k * 0.4, y: h / 2, z: back - 0.105 } })); }
    round.push(moved(turnedZ(turn([[0, -0.4], [0.03, -0.38], [0.022, -0.3], [0.022, 0.3], [0.03, 0.38], [0, 0.4]], 6, BONE), Math.PI / 2), 0, bone, face + 0.025));
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) round.push(moved(ball(0.048, BONE, 6), sx * 0.4, bone + sy * 0.036, face + 0.025));
    // The basket the coconuts still to roll sit in: a woven floor with a rolled rope rim round its front and sides
    // (grown below), open at the back so the coconut in hand stays in sight. The floor's flat top ends just behind
    // where the back row rests (z -0.36): any further back it hides the coconut in hand from the player's eye. Under
    // its right end the ticket slot.
    flat.push(bevelBox({ w: 0.78, h: 0.06, d: 0.285, color: "#9a7236", bevel: 0.02, offset: { y: SKEE.trayY - 0.03, z: -0.2475 } }));
    flat.push(moved(turnedX(BL.models.panel({ w: 0.74, h: 0.245, tilesX: 9, tilesY: 3, color: "#d8b060", altColor: "#b08238" }), -Math.PI / 2), 0, SKEE.trayY + 0.002, -0.2475));
    flat.push(bevelBox({ w: 0.13, h: 0.1, d: 0.2, color: TIMBER_DK, bevel: 0.02, offset: { x: 0.45, y: 0.79, z: -0.2 } }), box({ w: 0.08, h: 0.006, d: 0.02, color: GLASS_DK, offset: { x: 0.42, y: 0.738, z: -0.12 } }));
    const body = withJungle(shaded(round, flat), (g) => {
      // The basket's rope rim, rounded at its front corners.
      const ry = SKEE.trayY + 0.015;
      liana(g, [[-0.39, ry, -0.37], [-0.39, ry, -0.14], [-0.365, ry, -0.113], [0.365, ry, -0.113], [0.39, ry, -0.14], [0.39, ry, -0.37]], 0.024, 0.024, "#c9a36a");
      // The net: lianas from the crossbar to the backboard in diamonds over the top and along its edges, a cross down
      // each side, and leaves where they tie on; then the crown of broad leaves over the backboard.
      const mid = (Z1 + face) / 2;
      for (const [ax, az, bx, bz] of [[-X, Z1, X, face], [X, Z1, -X, face], [0, Z1, X, mid], [0, Z1, -X, mid], [-X, mid, 0, face], [X, mid, 0, face], [-X, Z1, -X, face], [X, Z1, X, face]]) {
        liana(g, sagPoints(ax, roof, az, bx, roof, bz, 0.035, 3), 0.016, 0.012);
      }
      for (const sx of [-1, 1]) {
        liana(g, sagPoints(sx * X, rail(Z1) + 0.06, Z1, sx * X, roof - 0.02, face, 0.03, 3), 0.014, 0.011, "#2f5424");
        liana(g, sagPoints(sx * X, roof - 0.03, Z1, sx * X, end[1] + 0.02, face, 0.04, 3), 0.014, 0.011, "#2f5424");
        sprig(g, sx * X, roof + 0.07, Z1, sx * 0.7, 1, 0.25, 3, 0.2, rand);
        sprig(g, sx * X, roof, face + 0.02, sx * 0.6, 0.9, 0.15, 3, 0.2, rand);
      }
      sprig(g, 0, bone + 0.3, back - 0.13, 0, 1, -0.15, 5, 0.46, rand);
      for (const sx of [-1, 1]) sprig(g, sx * 0.4, bone + 0.13, back - 0.13, sx * 0.55, 1, -0.1, 4, 0.4, rand);
    });
    return { body, glow: unshadowed(merge(...glow)), boardAt: { x: 0, y: top + 0.55, z: back } };
  });
  // A bead of the aim guide the thro-ball game lays up the alley: a glowing chalk pebble, squashed flat.
  const skeeDot = cached(() => {
    const g = glowing(ball(0.022, "#fff3c8", 6), 0.9);
    for (let i = 1; i < g.verts.length; i += 3) g.verts[i] *= 0.45;
    return unshadowed(g);
  });
  const hoopMachine = cached(() => {
    const { withJungle, liana, sagPoints, sprig, garland, bamboo, lashing, log } = BL.hubModels;
    const round = [], flat = [], glow = [], w = 1.4, near = -0.65, far = -3.6, top = 3.3, rand = mulberry32(73);
    // The ramp: five split bamboo canes in two tones from the deck down to the far end, each half a cane lying round
    // side up with a raised node ring every 0.6 m, staggered cane to cane, `s` metres up the slope; rope along its
    // edges (grown below).
    const len = Math.hypot(far - near, 0.3), tilt = Math.atan2(0.3, near - far), rampY = (z) => 0.5 + (z - near) / (far - near) * 0.3;
    const arch = (a, b, y0, n) => Array.from({ length: n + 1 }, (_, i) => [Math.cos(i / n * Math.PI) * a, y0 + Math.sin(i / n * Math.PI) * b]);
    const cane = arch(0.12, 0.055, -0.025, 5), knot = arch(0.128, 0.068, -0.027, 4), onRamp = (geo, x, s) => { const z = near + (far - near) * s / len; return moved(turnedX(geo, tilt), x, rampY(z), z); };
    for (let k = 0; k < 5; k++) {
      flat.push(onRamp(prism(cane, len, tint(k % 2 ? "#deb75e" : "#bd7b39", 0.85)), (k - 2) * 0.26, len / 2));
      for (let s = 0.3 + (k % 2) * 0.3; s < len - 0.15; s += 0.6) flat.push(onRamp(prism(knot, 0.04, tint(k % 2 ? "#9a8450" : "#8a7838", 0.85)), (k - 2) * 0.26, s));
    }
    // The cage: bamboo posts at its corners lashed to branch poles along the sides at `pole`, low enough that they pass
    // under the scoreboards from the player's eye, a torch on each front post, outside the scoreboards from there too,
    // the log beam across the back resting on the back posts; the backboard's three planks, their chalk sun and the
    // paint round it.
    const pole = 2.9, low = 2.5, crown = top + 0.84;
    flat.push(Art.basket(near, far, rampY));
    for (const sx of [-1, 1]) {
      for (const z of [near, far]) round.push(bamboo(sx * w / 2, 0, z, sx * w / 2, z === near ? low + 0.08 : top - 0.1, z, 0.05), lashing(sx * w / 2, z === near ? low : pole, z, 0, 1, 0, 0.05));
      round.push(log(sx * w / 2, low + 0.03, near + 0.1, sx * w / 2, pole + 0.02, far - 0.1, 0.05, "#7a5634"));
    }
    round.push(log(-w / 2 - 0.15, top - 0.02, far, w / 2 + 0.15, top - 0.02, far, 0.095));
    // The torch: a bamboo stake lashed up the back of the beam's middle, its fire burning over the scoreboards.
    round.push(bamboo(0, top - 0.1, far - 0.1, 0, crown + 0.02, far - 0.1, 0.035), lashing(0, top - 0.02, far - 0.1, 0, 1, 0, 0.035), torchHead(0, crown, far - 0.1, 0.085));
    glow.push(moved(scaled(blaze(), 0.6), 0, crown + 0.1, far - 0.1));
    for (let k = 0; k < 3; k++) flat.push(bevelBox({ w: 1.24, h: 0.255, d: 0.07, color: k % 2 ? TIMBER_LT : TIMBER, bevel: 0.03, offset: { y: HOOP.y + 0.35 + (k - 1) * 0.255, z: far + 0.3 } }));
    const paint = geometry();
    daubSpiral(paint, 0, HOOP.y + 0.25, 0.1, 0.022, EARTH_CHALK, 0.12);
    daubHand(paint, -0.44, HOOP.y + 0.19, 0.26, 0.18, EARTH_RED, 0.12);
    daubHand(paint, 0.44, HOOP.y + 0.19, 0.26, -0.18, EARTH_OCHRE, 0.12);
    daubZigzag(paint, -0.54, 0.54, HOOP.y + 0.64, 0.035, 7, 0.025, EARTH_CHALK, 0.12);
    for (const x of [-0.58, -0.47, -0.36, 0.36, 0.47, 0.58]) daubDot(paint, x, HOOP.y + 0.05, 0.022, 0.022, EARTH_CHALK, 0.12);
    flat.push(moved(paint, 0, 0, far + 0.337));
    // The log deck: two big logs across its front before a timber core under a plank top, the coconuts waiting on it
    // behind a timber lip, the SHOOT button behind them and the ticket slot under the plank's front edge.
    flat.push(bevelBox({ w: w + 0.1, h: 0.78, d: 0.32, color: TIMBER_DK, bevel: 0.04, offset: { y: 0.39, z: -0.49 } }));
    for (const y of [0.2, 0.58]) round.push(log(-0.8, y, -0.36, 0.8, y, -0.36, 0.19));
    flat.push(bevelBox({ w: w + 0.24, h: 0.05, d: 0.5, color: TIMBER_LT, bevel: 0.02, offset: { y: 0.805, z: -0.4 } }));
    flat.push(box({ w: 0.08, h: 0.012, d: 0.01, color: GLASS_DK, offset: { x: 0.62, y: 0.792, z: -0.147 } }));
    flat.push(bevelBox({ w: 1.32, h: 0.06, d: 0.06, color: TIMBER_DK, bevel: 0.02, offset: { y: 0.86, z: -0.185 } }));
    const shell = turn([[0.095, 0], [0.09, 0.035], [0.065, 0.068], [0, 0.082]], 10, "#6b4a26"), streak = hexToRgb("#54391d");
    shell.faces.forEach((f, k) => { if (k % 10 % 3 === 1) f.color = streak; });
    round.push(moved(shell, 0, 0.83, -0.54));
    glow.push(moved(ring({ r: 0.1, thickness: 0.012, segments: 14, color: EMBER_GLOW, emissive: 0.9 }), 0, 0.842, -0.54));
    const body = withJungle(shaded(round, flat), (g) => {
      // Rope along the ramp's edges and two ties across it, and two holding the backboard back to the beam; a liana
      // slung down each side where the steel cords were and a leafy one draped under each pole; leaves out of the
      // beam's ends.
      for (const z of [-1.1, -2.6]) liana(g, [[-0.66, rampY(z) + 0.045, z], [0.66, rampY(z) + 0.045, z]], 0.016, 0.016, "#c9a36a");
      for (const sx of [-1, 1]) {
        liana(g, [[sx * 0.655, rampY(near) + 0.01, near], [sx * 0.655, rampY(far) + 0.01, far]], 0.02, 0.02, "#c9a36a");
        liana(g, [[sx * 0.45, HOOP.y + 0.55, far + 0.265], [sx * 0.45, top - 0.06, far + 0.05]], 0.016, 0.016, "#c9a36a");
        liana(g, sagPoints(sx * w / 2, 1.75, near, sx * w / 2, 1.75, far, 0.12, 6), 0.022, 0.018);
        garland(g, sagPoints(sx * w / 2, low - 0.04, near, sx * w / 2, pole - 0.05, far, 0.2, 8), { r: 0.022, every: 0.7, size: 0.2, droop: 0.25, out: [sx * 0.94, 0.34, 0], rand });
        sprig(g, sx * (w / 2 + 0.15), top - 0.02, far, sx, 0.6, -0.2, 3, 0.24, rand);
      }
    });
    return { body, glow: unshadowed(merge(...glow)), boardAt: { x: 0, y: top + 0.42, z: far + 0.1 } };
  });
  // The hoop: two vines woven round each other into a ring, embers glowing where they cross and its timber bracket
  // (`rim`); a net of pale lianas criss-crossed in diamonds down to a narrower ring, a few small leaves at its foot
  // (`net`), apart so the net can swish; and the flames that ring the rim when it is on fire (`fire`); all centred on
  // the hoop's middle.
  const hoop = cached(() => {
    const { withJungle, liana, sprig } = BL.hubModels;
    const R = HOOP.r, beads = [], rand = mulberry32(89), NET = "#9fb55e";
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; beads.push(moved(ball(0.016, EMBER_GLOW, 5), Math.cos(a) * R, 0.02, Math.sin(a) * R)); }
    for (const b of beads) for (const f of b.faces) f.emissive = 1;
    const rim = withJungle(shaded(beads, [bevelBox({ w: 0.08, h: 0.035, d: 0.14, color: TIMBER_DK, bevel: 0.012, offset: { z: -R - 0.06 } })]), (g) => {
      const from = g.faces.length;
      for (let j = 0; j < 2; j++) {
        const pts = [];
        for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 2, p = a * 3 + j * Math.PI, rr = R + Math.cos(p) * 0.011; pts.push([Math.cos(a) * rr, Math.sin(p) * 0.011, Math.sin(a) * rr]); }
        liana(g, pts, 0.012, 0.012, j ? "#c9a36a" : "#6f9a3a");
      }
      // A little light in the vines so the ring reads in the dim hall, as the old painted rim did.
      for (let i = from; i < g.faces.length; i++) g.faces[i].emissive = 0.15;
    });
    const net = withJungle(null, (g) => {
      const n = 8, step = Math.PI * 2 / n, at = (r, y, a) => [Math.cos(a) * r, y, Math.sin(a) * r];
      for (let k = 0; k < n; k++) {
        const a = (k + 0.5) * step, mid = at(R * 0.8, -0.15, a + step / 2);
        liana(g, [at(R, -0.012, a), mid, at(R * 0.6, -0.3, a + step)], 0.007, 0.006, NET);
        liana(g, [at(R, -0.012, a + step), mid, at(R * 0.6, -0.3, a)], 0.007, 0.006, NET);
      }
      liana(g, Array.from({ length: n + 1 }, (_, k) => at(R * 0.6, -0.3, (k + 0.5) * step)), 0.008, 0.008, NET);
      for (const k of [1, 4, 6]) { const [x, y, z] = at(R * 0.6, -0.3, (k + 0.5) * step); sprig(g, x, y, z, x, -0.12, z, 2, 0.07, rand); }
    });
    const fire = merge(...[0, 1, 2, 3, 4].map((k) => { const a = k / 5 * Math.PI * 2 + 0.3; return moved(scaled(blaze(), 0.3 + (k % 2) * 0.12), Math.cos(a) * R, 0.01, Math.sin(a) * R); }));
    // The light that says a throw now finds the hoop still there (`halo`): a band of ember light round the rim and the
    // shooter's square over it, drawn in light just proud of the backboard (its face 0.215 behind the rim's middle).
    const LIT = "#ffcf4a", sq = (w, h, x, y) => box({ w, h, d: 0.01, color: LIT, emissive: 1, offset: { x, y, z: -0.205 } });
    const halo = merge(torus(R + 0.006, 0.016, LIT, 1, 18, 4), sq(0.5, 0.03, 0, 0.37), sq(0.5, 0.03, 0, 0.035), sq(0.03, 0.305, -0.235, 0.2025), sq(0.03, 0.305, 0.235, 0.2025));
    // The smaller basket sits forward of the backboard on a timber arm with a painted backboard.
    const bracket = merge(box({ w: 0.5, h: 0.35, d: 0.06, color: TIMBER_DK, offset: { y: 0.16, z: -0.25 } }),
      box({ w: 0.11, h: 0.09, d: 0.68, color: TIMBER_DK, offset: { z: -0.58 } }),
      sq(0.44, 0.025, 0, 0.29), sq(0.44, 0.025, 0, 0.02));
    return { rim, net, bracket, fire: unshadowed(fire), halo: unshadowed(halo) };
  });
  const nutCache = BL.models.scopedMap();
  const coconutBall = (style = "husk", r = 0.075, spot = false) => {
    const key = `${style}|${r}|${spot}`;
    let geo = nutCache.get(key);
    if (geo) return geo;
    geo = nut(style, r, spot, false);
    nutCache.set(key, geo);
    return geo;
  };
  // The roof fronds' dried greens, as `bananaLeaf` takes them: [light, dark, tip light, tip dark].
  const PALM_DRY = [["#b2b24c", "#7e8a32", "#d0bc5e", "#a48a3c"], ["#a2aa44", "#6e7c2c", "#c2b054", "#947c36"]].map((p) => p.map(hexToRgb));
  const coconutShy = cached(() => {
    const { withJungle, liana, garland, sprig, sagPoints, bamboo, lashing, log } = BL.hubModels;
    const parts = [], round = [], w = 3.4, px = 1.82, front = -0.7, tie = 3.46, rand = mulberry32(4101);
    const straw = ["#c9a45a", "#b8914a", "#a88040", "#a39a55"].map(hexToRgb);
    const shell = ["#6b4a26", "#6b4a26", "#3a2616", "#f3ecd8", "#f3ecd8"].map(hexToRgb);
    // A reed screen facing +z, `mw` by `mh` up from (x0, y0) at z: split reeds `s` wide standing side by side, each one
    // of the three close straws (one in sixteen a dried green) dimmed by `k`, their tops a little ragged, tied across
    // with twine at the heights in `ties`, over a dark backing that shows in the fine gaps between them.
    const screen = (x0, y0, mw, mh, z, s, k, ties, seed) => {
      const n = Math.round(mw / s), cw = mw / n, pick = mulberry32(seed), dim = (c) => `#${c.map((v) => Math.round(v * k).toString(16).padStart(2, "0")).join("")}`;
      parts.push(box({ w: mw, h: mh, d: 0.04, color: "#4a361e", offset: { x: x0 + mw / 2, y: y0 + mh / 2, z: z - 0.025 } }));
      for (let i = 0; i < n; i++) {
        const r = pick(), h = mh - pick() * 0.06;
        parts.push(bevelBox({ w: cw * 0.9, h, d: 0.03, color: dim(straw[r < 0.06 ? 3 : Math.floor(r * 3)]), bevel: cw * 0.3, offset: { x: x0 + (i + 0.5) * cw, y: y0 + h / 2, z } }));
      }
      for (const t of ties) parts.push(box({ w: mw, h: 0.028, d: 0.02, color: dim([122, 92, 50]), offset: { x: x0 + mw / 2, y: y0 + t, z: z + 0.022 } }));
    };
    // The counter: its timber top over a reed front and a log along the floor. The back: a taller, darker screen, the
    // one the misses thud into at `SHY.back`.
    parts.push(bevelBox({ w, h: 0.12, d: 0.5, color: TIMBER_LT, bevel: 0.03, offset: { y: 1.02, z: -0.6 } }));
    screen(-1.65, 0.2, 3.3, 0.76, -0.41, 0.06, 0.9, [0.2, 0.58], 5);
    round.push(log(-w / 2, 0.11, -0.47, w / 2, 0.11, -0.47, 0.11));
    screen(-1.76, 0.02, 3.52, 4.32, SHY.back + 0.01, 0.08, 0.62, [0.55, 1.95, 3.35], 11);
    parts.push(Art.shy(px, front));
    parts.push(moved(leopardPelt(1.56, 0.66, 4107), 0.05, 0.6, -0.372));
    // The back screen's paint, clear of the band behind the coconuts and kept dim so the real ones lead: the chalk
    // Ooga's coconut flies in a dashed arc up over the targets at a red mammoth off to the right.
    const art = geometry(), E = 0.06, chalk = tint(EARTH_CHALK, 0.74), flight = (t) => [-0.8 + 1.42 * t, 2.98 + Math.sin(t * Math.PI) * 0.32 + 0.04 * t];
    daubOoga(art, -1.2, 1.78, 1.05, chalk, E);
    MARK.mammoth(art, 1.1, 2.45, 0.62, tint(EARTH_RED, 0.7), E, 0, -1);
    for (let k = 0; k < 6; k++) { const t = 0.1 + k * 0.16; daubStroke(art, [flight(t - 0.035), flight(t + 0.035)], 0.035, chalk, E); }
    daubHand(art, -1.45, 3.3, 0.36, 0.22, EARTH_RED, E);
    daubHand(art, -1.02, 3.55, 0.3, -0.12, EARTH_OCHRE, E);
    daubHand(art, 1.38, 3.35, 0.34, -0.25, EARTH_RED, E);
    daubSpiral(art, 0.25, 3.75, 0.24, 0.04, EARTH_OCHRE, E);
    daubZigzag(art, -1.6, 1.6, 0.7, 0.07, 12, 0.05, EARTH_BLACK, 0.04);
    for (let k = 0; k < 16; k++) daubDot(art, -1.5 + k * 0.2, 0.38, 0.03, 0.03, EARTH_RED, E);
    parts.push(moved(art, 0, 0, SHY.back + 0.03));
    // The roof: a dark mat of reeds from the back poles down to its eave over the front ones, lashed to them under
    // it, under two courses of big dry fronds overlapping over it (grown below), and a torch on each front pole's top.
    parts.push(moved(turnedX(bevelBox({ w: 4, h: 0.05, d: 3.62, color: "#4e3a22", bevel: 0.02 }), 0.224), 0, 4.02, -2.48));
    const lit = [];
    for (const sx of [-1, 1]) {
      const x = sx * px;
      round.push(bamboo(x, 0, front, x, 4.64, front, 0.065), bamboo(x, 0, SHY.back, x, 4.34, SHY.back, 0.065), lashing(x, tie, front, 0, 1, 0, 0.065));
      round.push(torchHead(x, 4.6, front, 0.09));
      lit.push(moved(scaled(blaze(), 0.84), x, 4.6 + 0.108, front));
    }
    // The targets: five dry bamboo posts, each topped with a half coconut shell, husk outside and white inside.
    for (const x of SHY.posts) {
      const cup = lathe({ profile: [[0.04, 0], [0.085, 0.025], [0.106, 0.072], [0.096, 0.084], [0.06, 0.058], [0, 0.05]], segments: 8, color: "#000000" });
      cup.faces.forEach((f, k) => { f.color = shell[Math.floor(k / 8)]; });
      round.push(bamboo(x, 0, SHY.z, x, SHY.cup, SHY.z, 0.04, "#deb75e"), moved(cup, x, SHY.cup, SHY.z));
    }
    // The throws: young coconuts heaped in a basket under a rolled rim, its sides woven in a twill of two close
    // straws that steps round it in fine diagonals.
    const basket = lathe({ profile: [[0, 0], [0.1, 0], [0.13, 0.03], [0.147, 0.065], [0.16, 0.1], [0.167, 0.14], [0.172, 0.18], [0.178, 0.22], [0.195, 0.232], [0.176, 0.248], [0.155, 0.23], [0, 0.17]], segments: 16, color: "#000000" });
    basket.faces.forEach((f, k) => { const p = Math.floor(k / 16); f.color = straw[p > 0 && p < 7 ? ((p + k) % 4 < 2 ? 1 : 2) : p < 10 ? 0 : 2]; });
    round.push(moved(basket, 1.2, 1.08, -0.6));
    for (let k = 0; k < 5; k++) round.push(moved(nut("young", 0.05), 1.2 + (k % 3 - 1) * 0.05, 1.3 + (k > 2 ? 0.05 : 0), -0.6 + (k % 2 - 0.5) * 0.06));
    // The sign: a chunky plank on the front poles, above the eave, its letters brushed in chalk. The prizes strung
    // down the front poles: bananas, and between them a bone hung with feathers (grown below).
    parts.push(bevelBox({ w: 3.76, h: 0.6, d: 0.12, color: TIMBER, bevel: 0.04, offset: { y: 4.3, z: -0.56 } }),
      bevelBox({ w: 3.09, h: 0.51, d: 0.045, color: "#422631", bevel: 0.02, offset: { y: 4.3, z: -0.49 } }),
      brushWord(geometry(), "COCONUT TOSS", 0, 4.3, 0.295, 0.05, EARTH_CHALK, 0.54, -0.462));
    for (const s of [-1, 1]) {
      parts.push(beam(-1.46, 4.3 + s * 0.227, -0.462, 1.46, 4.3 + s * 0.227, -0.462, 0.023, "#38e5c3", 0.48));
      round.push(moved(ball(0.06, "#eeaf54", 7), s * 1.64, 4.38, -0.492));
    }
    const banana = BL.models.bananaGeometry();
    for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
      const x = sx * (px + 0.02), y = 3.23 - k * 0.23, z = -0.55;
      if (k % 2) round.push(moved(boneBar(0.2, 0.02), x, y + 0.12, z));
      else parts.push(moved(turnedZ(scaled(banana, 0.53), 0.6 * sx), x, y, z));
    }
    // The lanterns, one by each pole, hung on a short cord from the liana slung between the front poles under the eave.
    const line = sagPoints(-px, tie, -0.62, px, tie, -0.62, 0.14, 12), cords = [];
    for (const x of [-1.55, 1.55]) {
      const y = tie - Math.sin((x + px) / (2 * px) * Math.PI) * 0.14 - 0.012, cord = 0.07, lamp = shellLantern(0.098);
      round.push(moved(lamp.shell, x, y - cord, -0.62));
      lit.push(moved(lamp.light, x, y - cord, -0.62));
      cords.push([x, y, y - cord]);
    }
    const body = withJungle(shaded(round, parts), (g) => {
      // The lanterns' liana and their cords, and the vines the prizes hang on from the front poles' lashings, the
      // feathers under each prize bone.
      garland(g, line, { r: 0.022, every: 0.9, size: 0.15, droop: 0.5, out: [0, 0.3, 1], rand });
      for (const [x, y0, y1] of cords) liana(g, [[x, y0, -0.62], [x, y1 + 0.004, -0.62]], 0.008, 0.008, "#c9a36a");
      for (const sx of [-1, 1]) {
        const x = sx * (px + 0.02);
        liana(g, [[sx * px, tie, -0.62], [x, 3.23, -0.55], [x, 3, -0.55], [x, 2.73, -0.55]], 0.018, 0.013, "#2f5424");
        sprig(g, sx * px, tie + 0.02, -0.62, sx * 0.4, 0.3, 1, 3, 0.2, rand);
        FEATHERS.forEach(([light, dark], k) => BL.hubModels.pointedLeaf(g, x + (k - 1) * 0.07, 3.1, -0.53, (k - 1) * 0.25, -1, 0, 1, (k - 1) * 0.25, 0, 0, 0, 1, 0.24 - Math.abs(k - 1) * 0.04, light, dark));
        // A tusk rising from each end of the sign.
        liana(g, [[1.42, 4.14, -0.56], [1.58, 4.13, -0.46], [1.7, 4.22, -0.44], [1.79, 4.42, -0.44], [1.78, 4.64, -0.45], [1.68, 4.8, -0.47], [1.54, 4.9, -0.49]].map(([tx, ty, tz]) => [sx * tx, ty, tz]), 0.055, 0.008, BONE);
      }
      // The roof's dry palm fronds, laid from its back edge down over the mat, and a second course from its middle
      // between them, broad enough to lap their neighbours, their tips short of the eave behind the sign.
      for (let k = 0; k < 7; k++) bananaLeaf(g, -1.8 + k * 0.6, 4.5, -4.26, { yaw: Math.PI + (k - 3) * 0.05, up: 0.02, down: -0.48, len: 3.3, broad: 0.52, tone: PALM_DRY[k % 2], tear: k % 2 ? 4 : -6 });
      for (let k = 0; k < 6; k++) bananaLeaf(g, -1.5 + k * 0.6, 4.16, -2.75, { yaw: Math.PI + (k - 2.5) * 0.08, up: 0.1, down: -0.55, len: 2, broad: 0.5, tone: PALM_DRY[(k + 1) % 2], tear: k % 2 ? -3 : 4 });
      // The scoreboards' cords up to the roof's mat, and the garland along the sign's top from tusk to tusk.
      for (const x of [-1.25, -0.55, 0.55, 1.25]) liana(g, [[x, 2.81, -1.6], [x, 3.8, -1.62]], 0.012, 0.012, "#2f5424");
      garland(g, [[-1.54, 4.9, -0.49], [-1.45, 4.7, -0.52], [-0.75, 4.645, -0.53], [0, 4.645, -0.53], [0.75, 4.645, -0.53], [1.45, 4.7, -0.52], [1.54, 4.9, -0.49]], { r: 0.03, every: 0.42, size: 0.22, droop: 0.15, out: [0, 0.9, 0.45], rand });
    });
    return { body, glow: unshadowed(merge(...lit)) };
  });
  // A shy's coconut: the husk with its three dark eyes, 0.25 wide and 0.26 tall, set 0.1 up so it sits on its cup's
  // rim, its round bottom dipping 0.024 below y 0 into the bowl it hides; variant 1 is the golden one.
  const coconut = variants((i) => {
    const shell = moved(nut(i === 2 ? "#eb3824" : i ? "golden" : "husk", 0.124), 0, 0.1, 0);
    return i !== 2 ? shell : merge(shell, moved(torus(0.123, 0.012, "#ffb532", 1, 16, 4), 0, 0.1, 0),
      moved(blaze(), 0, 0.22, 0));
  });
  // The bonus coconut's vine, hanging from its knot at the origin `SHY.swing.len` down, a leaf or two along it and a
  // lashing at its foot where the coconut ties on.
  const shyVine = cached(() => BL.hubModels.withJungle(null, (g) => {
    const { liana, sprig } = BL.hubModels, L = SHY.swing.len, rand = mulberry32(4133);
    liana(g, [[0, 0, 0], [0.015, -L * 0.3, 0.01], [-0.012, -L * 0.62, -0.008], [0, -L, 0]], 0.02, 0.014, "#3f6a2a");
    liana(g, [[0, -L + 0.03, 0], [0, -L - 0.03, 0]], 0.03, 0.03, "#c9a36a");
    sprig(g, 0.01, -L * 0.34, 0.01, 0.7, -0.2, 0.3, 2, 0.12, rand);
    sprig(g, -0.01, -L * 0.7, 0, -0.7, -0.3, 0.3, 2, 0.1, rand);
  }));
  // The games' balls, all coconuts: 0 the hoop shot's, 1 skee-ball's, 2 the shy's young green thrown one.
  const balls = variants((i) => coconutBall(i === 2 ? "young" : "husk", [0.12, 0.075, 0.06][i]));
  const meter = cached(() => ({
    track: merge(
      bevelBox({ w: METER_LEN + 0.06, h: 0.07, d: 0.03, color: TIMBER_DK, bevel: 0.012 }),
      box({ w: METER_LEN * (METER_WINDOW[1] - METER_WINDOW[0]), h: 0.05, d: 0.035, color: "#6fae3a", emissive: 0.45, offset: { x: METER_LEN * ((METER_WINDOW[0] + METER_WINDOW[1]) / 2 - 0.5) } })
    ),
    bead: glowing(turnedZ(boneBar(0.08, 0.012), Math.PI / 2), 0.6)
  }));
  const arrow = cached(() => merge(
    prism(ccw([[0, 0], [0.07, 0.09], [0.035, 0.14], [-0.035, 0.14], [-0.07, 0.09]]), 0.03, "#f3e6c8", 0.85),
    box({ w: 0.024, h: 0.06, d: 0.024, color: TIMBER_LT, emissive: 0.3, offset: { y: 0.165 } }), box({ w: 0.034, h: 0.022, d: 0.034, color: EARTH_BLACK, offset: { y: 0.15 } })
  ));
  // Letters and figures brushed on in earth paint, every sign and scoreboard in the hall but the screens: each a few
  // strokes (runs of [x, y] points, split at the sharp corners) in a box 0.62 wide and 1 tall, the capitals, the
  // figures and ! ? ( ) -. `brushWord` paints `s` centred on (x, y), `h` tall with a stroke `w` wide, each letter
  // leaning and bobbing a little as a hand paints them; `brushWidth` is how wide it comes out, to set one flush.
  const OVAL = (rx) => Array.from({ length: 15 }, (_, k) => [0.31 + Math.sin(k / 14 * Math.PI * 2) * rx, 0.5 + Math.cos(k / 14 * Math.PI * 2) * 0.49]);
  const BRUSH = {
    " ": [],
    A: [[[0, 0], [0.31, 1]], [[0.31, 1], [0.62, 0]], [[0.12, 0.36], [0.5, 0.36]]],
    B: [[[0.05, 0], [0.05, 1]], [[0.05, 1], [0.38, 1], [0.54, 0.9], [0.56, 0.72], [0.42, 0.56], [0.05, 0.55]], [[0.4, 0.55], [0.58, 0.44], [0.6, 0.18], [0.44, 0.02], [0.05, 0]]],
    C: [[[0.58, 0.82], [0.46, 0.97], [0.26, 0.99], [0.08, 0.82], [0.02, 0.5], [0.08, 0.18], [0.26, 0.01], [0.46, 0.02], [0.58, 0.18]]],
    D: [[[0.05, 0], [0.05, 1]], [[0.05, 1], [0.3, 0.99], [0.52, 0.84], [0.61, 0.5], [0.52, 0.16], [0.3, 0.01], [0.05, 0]]],
    E: [[[0.56, 1], [0.05, 1]], [[0.05, 1], [0.05, 0]], [[0.05, 0], [0.58, 0]], [[0.05, 0.52], [0.46, 0.52]]],
    F: [[[0.58, 1], [0.05, 1]], [[0.05, 1], [0.05, 0]], [[0.05, 0.52], [0.46, 0.52]]],
    G: [[[0.58, 0.82], [0.46, 0.97], [0.26, 0.99], [0.08, 0.82], [0.02, 0.5], [0.08, 0.18], [0.26, 0.01], [0.46, 0.02], [0.6, 0.18], [0.6, 0.44]], [[0.6, 0.44], [0.34, 0.44]]],
    H: [[[0.05, 0], [0.05, 1]], [[0.57, 0], [0.57, 1]], [[0.05, 0.52], [0.57, 0.52]]],
    I: [[[0.31, 0], [0.31, 1]], [[0.12, 1], [0.5, 1]], [[0.12, 0], [0.5, 0]]],
    J: [[[0.2, 1], [0.58, 1]], [[0.47, 1], [0.47, 0.26], [0.4, 0.07], [0.24, 0], [0.09, 0.07], [0.03, 0.24]]],
    K: [[[0.05, 0], [0.05, 1]], [[0.58, 1], [0.06, 0.42]], [[0.24, 0.62], [0.6, 0]]],
    L: [[[0.05, 1], [0.05, 0]], [[0.05, 0], [0.58, 0]]],
    M: [[[0.03, 0], [0.07, 1]], [[0.07, 1], [0.31, 0.38]], [[0.31, 0.38], [0.55, 1]], [[0.55, 1], [0.59, 0]]],
    N: [[[0.05, 0], [0.05, 1]], [[0.05, 1], [0.57, 0]], [[0.57, 0], [0.57, 1]]],
    O: [OVAL(0.29)],
    P: [[[0.05, 0], [0.05, 1]], [[0.05, 1], [0.38, 1], [0.56, 0.88], [0.57, 0.66], [0.4, 0.52], [0.05, 0.51]]],
    Q: [OVAL(0.29), [[0.34, 0.26], [0.62, -0.04]]],
    R: [[[0.05, 0], [0.05, 1]], [[0.05, 1], [0.38, 1], [0.56, 0.88], [0.57, 0.66], [0.4, 0.52], [0.05, 0.51]], [[0.3, 0.51], [0.6, 0]]],
    S: [[[0.57, 0.84], [0.44, 0.98], [0.2, 0.98], [0.05, 0.84], [0.07, 0.64], [0.3, 0.52], [0.52, 0.42], [0.6, 0.22], [0.46, 0.02], [0.2, 0.01], [0.03, 0.16]]],
    T: [[[0, 1], [0.62, 1]], [[0.31, 1], [0.31, 0]]],
    U: [[[0.05, 1], [0.05, 0.3], [0.13, 0.08], [0.31, 0], [0.49, 0.08], [0.57, 0.3], [0.57, 1]]],
    V: [[[0.02, 1], [0.31, 0]], [[0.31, 0], [0.6, 1]]],
    W: [[[0, 1], [0.13, 0]], [[0.13, 0], [0.31, 0.6]], [[0.31, 0.6], [0.49, 0]], [[0.49, 0], [0.62, 1]]],
    X: [[[0.03, 1], [0.59, 0]], [[0.59, 1], [0.03, 0]]],
    Y: [[[0.02, 1], [0.31, 0.48]], [[0.6, 1], [0.31, 0.48]], [[0.31, 0.48], [0.31, 0]]],
    Z: [[[0.04, 1], [0.58, 1]], [[0.58, 1], [0.04, 0]], [[0.04, 0], [0.6, 0]]],
    "!": [[[0.31, 1], [0.31, 0.28]], [[0.31, 0.04], [0.31, 0]]],
    "?": [[[0.07, 0.76], [0.18, 0.94], [0.36, 1], [0.54, 0.9], [0.57, 0.7], [0.44, 0.54], [0.31, 0.44], [0.31, 0.26]], [[0.31, 0.04], [0.31, 0]]],
    "(": [[[0.46, 1.04], [0.26, 0.84], [0.17, 0.5], [0.26, 0.16], [0.46, -0.04]]],
    ")": [[[0.16, 1.04], [0.36, 0.84], [0.45, 0.5], [0.36, 0.16], [0.16, -0.04]]],
    "-": [[[0.1, 0.47], [0.52, 0.47]]],
    0: [OVAL(0.25)],
    1: [[[0.14, 0.78], [0.36, 1]], [[0.36, 1], [0.36, 0]]],
    2: [[[0.06, 0.76], [0.18, 0.94], [0.36, 1], [0.54, 0.9], [0.58, 0.7], [0.44, 0.46], [0.04, 0]], [[0.04, 0], [0.6, 0]]],
    3: [[[0.06, 0.9], [0.28, 1], [0.5, 0.95], [0.56, 0.76], [0.44, 0.58], [0.26, 0.53]], [[0.26, 0.53], [0.5, 0.46], [0.6, 0.26], [0.5, 0.06], [0.3, 0], [0.04, 0.08]]],
    4: [[[0.46, 0], [0.46, 1]], [[0.46, 1], [0.03, 0.32]], [[0.03, 0.32], [0.62, 0.32]]],
    5: [[[0.56, 1], [0.1, 1]], [[0.1, 1], [0.06, 0.56]], [[0.06, 0.56], [0.3, 0.62], [0.52, 0.54], [0.6, 0.32], [0.52, 0.1], [0.3, 0], [0.04, 0.08]]],
    6: [[[0.52, 0.97], [0.3, 0.98], [0.12, 0.8], [0.04, 0.46], [0.1, 0.14], [0.3, 0.01], [0.5, 0.06], [0.6, 0.26], [0.52, 0.48], [0.3, 0.55], [0.1, 0.44]]],
    7: [[[0.02, 1], [0.6, 1]], [[0.6, 1], [0.22, 0]]],
    8: [[[0.31, 0.55], [0.1, 0.66], [0.08, 0.86], [0.24, 0.99], [0.4, 0.99], [0.54, 0.86], [0.52, 0.66], [0.31, 0.55], [0.06, 0.4], [0.06, 0.14], [0.24, 0.01], [0.4, 0.01], [0.58, 0.14], [0.56, 0.4], [0.31, 0.55]]],
    9: [[[0.56, 0.62], [0.34, 0.46], [0.12, 0.52], [0.04, 0.74], [0.18, 0.96], [0.4, 0.99], [0.56, 0.84], [0.6, 0.52], [0.5, 0.2], [0.3, 0.01], [0.08, 0.06]]]
  };
  const brushWidth = (s, h) => (s.length * 0.84 - 0.22) * h;
  const brushWord = (g, s, x, y, h, w, color, e = 0, z = 0) => {
    const adv = 0.84 * h, x0 = x - brushWidth(s, h) / 2;
    [...s].forEach((ch, k) => {
      const lean = ((k * 37 + s.length) % 7 - 3) * 0.02, bob = ((k * 53) % 5 - 2) * 0.015 * h, c = Math.cos(lean), sn = Math.sin(lean);
      for (const run of BRUSH[ch]) daubStroke(g, run.map(([u, v]) => { const px = (u - 0.31) * h, py = (v - 0.5) * h; return [x0 + k * adv + 0.31 * h + px * c - py * sn, y + bob + px * sn + py * c]; }), w, color, e, z);
    });
    return g;
  };
  // Sets how much every face of a freshly built geometry glows.
  const glowing = (geo, e) => { for (const f of geo.faces) f.emissive = e; return geo; };

  // ---- the snack bar --------------------------------------------------------------------------------------
  // In its frame facing +z (customers on +z), a jungle hut: a bevelled counter faced with bamboo canes, its top a
  // plank with a bark log along its front, under a roof of big banana fronds and dry ones laid over a dark reed mat
  // that runs from the back wall out past it to a bamboo lintel lashed to two poles, the fronds reaching over its eave, a liana
  // up each pole with leaves at its top and foot and a gourd hung by each pole; three log-stump stools, back shelves
  // of gourds and clay pots, a wooden churn, a domed stone oven on a hearth slab with the fire glowing in its mouth and
  // firewood stacked by it, a hollow-log keg on stone chocks with bamboo spouts, a banana bunch and coconut drinks with
  // reed straws, and the menu brushed on a stone slab in a frame of bamboo canes lashed at the corners, hung toward +x
  // (`MENU_X`) so the hall's wall post at x -0.4 stands clear beside it. `lit` is what glows (the oven's fire and
  // embers) and `glass` the flames licking out of the oven's mouth.
  const MENU = ["MENU", "BANANA SPLIT 5", "COCONUT MILK 3", "GRUB STICK 2", "FIRE BANANA 4"];
  const MENU_X = 1.1;
  const snackBar = BL.models.cachedSteps(function* (slice = null) {
    const { withJungle, liana, sprig, bamboo, lashing, log } = BL.hubModels, parts = [], round = [], w = 4.2, leaf = mulberry32(57);
    yield* pause(slice);
    parts.push(bevelBox({ w, h: 1.05, d: 0.8, color: TIMBER_DK, bevel: 0.04, offset: { y: 0.52 } }));
    parts.push(bevelBox({ w: w + 0.2, h: 0.1, d: 1, color: TIMBER_LT, bevel: 0.03, offset: { y: 1.1 } }));
    round.push(log(-w / 2 - 0.1, 1.1, 0.47, w / 2 + 0.1, 1.1, 0.47, 0.056, "#5a3e24"));
    for (let k = 0; k < 5; k++) { round.push(bambooRun(0.08 - w / 2, 0.1 + k * 0.2, 0.475, w / 2 - 0.08, 0.1 + k * 0.2, 0.475, 0.075, k % 2 ? "#deb75e" : "#bd7b39")); }
    for (const sx of [-1, 1]) { round.push(bamboo(sx * (w / 2 + 0.03), 0, 0.45, sx * (w / 2 + 0.03), 1.05, 0.45, 0.08)); }
    for (const x of [-1.3, 0, 1.3]) { round.push(log(x, 0, 1, x, 0.7, 1, 0.19)); }
    // The roof: a dark reed mat from the back wall under the menu board out past the counter, resting on a lintel and
    // two poles, its top at `roofY(z)`, under the fronds (grown below).
    const roofY = (z) => 2.69 - 0.22 * (z + 1.62);
    parts.push(moved(turnedX(bevelBox({ w: w + 0.24, h: 0.05, d: 2.48, color: "#4e3a22", bevel: 0.02 }), 0.2166), 0, roofY(-0.41) - 0.026, -0.41));
    round.push(bambooRun(-2.22, 2.1, 0.64, 2.22, 2.1, 0.64, 0.055));
    for (const sx of [-1, 1]) { round.push(bamboo(sx * 2.14, 0, 0.64, sx * 2.14, 2.1, 0.64, 0.06), lashing(sx * 2.14, 2.1, 0.64, 0, 1, 0, 0.06)); }
    parts.push(bevelBox({ w, h: 0.08, d: 0.4, color: TIMBER, bevel: 0.02, offset: { y: 1.62, z: -1.3 } }), bevelBox({ w, h: 0.08, d: 0.4, color: TIMBER, bevel: 0.02, offset: { y: 2.12, z: -1.3 } }));
    // Gourds and clay pots along the shelves, and the churn on the counter.
    const rand = mulberry32(55);
    for (let k = 0; k < 9; k++) {
      const gourd = rand() < 0.55, tone = Math.floor(rand() * 3);
      const profile = gourd ? [[0.07, 0], [0.085, 0.05], [0.07, 0.11], [0.034, 0.14], [0.045, 0.18], [0.03, 0.22], [0, 0.23]] : [[0.06, 0], [0.09, 0.06], [0.085, 0.13], [0.05, 0.18], [0.06, 0.2], [0, 0.2]];
      round.push(moved(turn(profile, 10, gourd ? ["#22b7a8", "#9a8a3a", "#c8a84a"][tone] : ["#a8542e", "#8e4a2a", "#b86a3a"][tone]), -w / 2 + 0.3 + k * 0.45, k % 2 ? 1.66 : 2.16, -1.3));
    }
    parts.push(moved(lathe({ profile: [[0.1, 0], [0.1, 0.12], [0.08, 0.14], [0.09, 0.4], [0, 0.42]], segments: 12, color: TIMBER_LT }), 1.4, 1.15, -0.1));
    // The menu: a stone slab on the back wall in a frame of four canes lashed at its corners, the bar's name brushed
    // in ochre over the dishes in chalk, each dish's pictograph beside it (a banana, a coconut, a grub on a stick and a
    // flame).
    parts.push(bevelBox({ w: 2.4, h: 1.75, d: 0.1, color: "#5d5650", bevel: 0.05, offset: { x: MENU_X, y: 3.7, z: -1.56 } }), box({ w: 2.2, h: 1.55, d: 0.02, color: "#4e463f", offset: { x: MENU_X, y: 3.7, z: -1.5 } }));
    for (const y of [2.87, 4.51]) { round.push(bambooRun(MENU_X - 1.2, y, -1.47, MENU_X + 1.2, y, -1.47, 0.045)); }
    for (const sx of [-1, 1]) {
      round.push(bambooRun(MENU_X + sx * 1.145, 2.79, -1.47, MENU_X + sx * 1.145, 4.59, -1.47, 0.045));
      for (const y of [2.87, 4.51]) { round.push(lashing(MENU_X + sx * 1.145, y, -1.47, 0, 1, 0, 0.045)); }
    }
    const menu = brushWord(geometry(), MENU[0], MENU_X, 4.29, 0.19, 0.032, EARTH_OCHRE, 0.35, -1.487), mz = -1.487;
    for (const s of [-1, 1]) {
      daubStroke(menu, [[MENU_X + s * 0.44, 4.29], [MENU_X + s * 0.84, 4.29]], 0.022, EARTH_OCHRE, 0.35, mz);
      daubDot(menu, MENU_X + s * 0.92, 4.29, 0.045, 0.06, "#5becbc", 0.5, 0, mz, 4);
    }
    yield* pause(slice);
    MENU.slice(1).forEach((s, k) => {
      const y = 4.21 - (k + 1) * 0.24, ix = MENU_X - 0.86;
      brushWord(menu, s, MENU_X + 0.14, y, 0.13, 0.022, EARTH_CHALK, 0.3, mz);
      if (k === 0) MARK.banana(menu, ix, y + 0.02, 0.22, 0.2, EARTH_OCHRE, 0.3, mz);
      else if (k === 1) MARK.coconut(menu, ix, y, 0.3, "#a8773f", 0.25, mz);
      else if (k === 2) {
        daubStroke(menu, [[ix - 0.12, y - 0.06], [ix + 0.12, y + 0.02]], 0.018, TIMBER_LT, 0.2, mz);
        for (let j = 0; j < 5; j++) { const a = 2.7 - j * 0.55; daubDot(menu, ix + Math.cos(a) * 0.075, y - 0.02 + Math.sin(a) * 0.05, 0.03 - j * 0.003, 0.03 - j * 0.003, j ? "#e8d8b0" : "#c89a5a", 0.3, 0, mz + 0.004, 8); }
      } else {
        MARK.flame(menu, ix, y - 0.085, 0.18, EARTH_RED, 0.35, mz);
        MARK.flame(menu, ix, y - 0.075, 0.1, EARTH_OCHRE, 0.35, mz + 0.004);
      }
    });
    parts.push(menu);
    // The oven on its hearth slab: a dome of mottled stones with a stub of a flue, its mouth a dark stone arch round
    // the fire's glow with embers on its floor and flames licking out, and firewood stacked by it.
    const ov = { x: -1.3, y: 1.21, z: -0.05 }, mix = mulberry32(81), stones = ["#7a6e62", "#6b5f54", "#877a6c", "#5e534a"].map(hexToRgb), fire = [], flames = [];
    parts.push(bevelBox({ w: 0.9, h: 0.06, d: 0.66, color: "#5d5650", bevel: 0.02, offset: { x: ov.x, y: ov.y - 0.03, z: ov.z } }));
    const dome = turn([[0.34, 0], [0.345, 0.08], [0.32, 0.2], [0.26, 0.31], [0.17, 0.39], [0.08, 0.43], [0.08, 0.49], [0.05, 0.49], [0, 0.45]], 14, "#000000");
    dome.faces.forEach((f) => { f.color = stones[Math.floor(mix() * 4)]; });
    round.push(moved(dome, ov.x, ov.y, ov.z));
    parts.push(Art.kitchen(ov.x, ov.y, ov.z, MENU_X));
    const ARCH = [[-0.14, 0], [0.14, 0], [0.14, 0.12], [0.1, 0.19], [0, 0.22], [-0.1, 0.19], [-0.14, 0.12]];
    parts.push(moved(prism(ARCH, 0.07, "#1a100a"), ov.x, ov.y, ov.z + 0.305));
    fire.push(moved(prism(ARCH.map(([x, y]) => [x * 0.72, y * 0.72]), 0.01, "#ff7a1e", 0.9), ov.x, ov.y + 0.005, ov.z + 0.343));
    for (let k = 0; k < 6; k++) { fire.push(glowing(moved(ball(0.022 + mix() * 0.012, k % 2 ? "#ffe671" : "#ff5a1e", 6), ov.x + (k - 2.5) * 0.04, ov.y + 0.02, ov.z + 0.35 + (k % 3) * 0.012), 1)); }
    for (let k = 0; k < 3; k++) { flames.push(moved(turnedX(turn([[0, 0], [0.05 - k % 2 * 0.012, 0.04], [0.04 - k % 2 * 0.01, 0.1], [0, 0.2 - k % 2 * 0.05]], 8, k % 2 ? "#ffd27a" : "#ff9a2e", 1), 0.35), ov.x + (k - 1) * 0.06, ov.y + 0.03, ov.z + 0.36)); }
    for (const [x, y, z] of [[-0.66, 1.19, -0.12], [-0.66, 1.19, -0.02], [-0.66, 1.26, -0.07]]) { round.push(log(x - 0.16, y, z, x + 0.16, y, z, 0.04)); }
    // The keg: a hollow log on its side on two stone chocks, bound with rope, three bamboo spouts out of its front.
    round.push(log(0.12, 1.39, -0.18, 0.68, 1.39, -0.18, 0.22, "#522635"), lashing(0.2, 1.39, -0.18, 1, 0, 0, 0.22), lashing(0.6, 1.39, -0.18, 1, 0, 0, 0.22));
    for (const x of [0.2, 0.6]) { parts.push(bevelBox({ w: 0.1, h: 0.08, d: 0.3, color: "#6b625a", bevel: 0.02, offset: { x, y: 1.19, z: -0.18 } })); }
    for (const x of [0.28, 0.4, 0.52]) { round.push(bamboo(x, 1.3, 0.01, x, 1.3, 0.12, 0.016, "#deb75e")); }
    const banana = BL.models.bananaGeometry();
    for (let k = 0; k < 5; k++) { parts.push(moved(turnedY(turnedZ(scaled(banana, 0.7), 0.3 + k * 0.12), k * 0.35), -0.35 + k * 0.03, 1.2, 0.1 + (k % 2) * 0.05)); }
    [[0.95, 0.25], [1.32, 0.32], [1.75, 0.2]].forEach(([x, z], k) => {
      round.push(moved(nut("young", 0.075), x, 1.225, z));
      parts.push(moved(turnedZ(box({ w: 0.014, h: 0.22, d: 0.014, color: k % 2 ? "#deb75e" : "#bd7b39" }), 0.3 - k * 0.25), x + 0.02, 1.37, z));
    });
    // A gourd hung on a cord by each pole.
    for (const sx of [-1, 1]) { round.push(moved(turn([[0, 0], [0.08, 0.05], [0.095, 0.12], [0.07, 0.19], [0.035, 0.23], [0.045, 0.28], [0.02, 0.33], [0, 0.34]], 10, sx < 0 ? "#22b7a8" : "#c8a84a"), sx * 1.85, 1.6, 0.64)); }
    // The carved sign the scene hangs over the menu (`SIGN`), hung the Oogas' way: rope bound over its plates, a bone
    // peg driven into the rock over each binding, and a liana down from each peg to its binding (grown below).
    yield* pause(slice);
    const SIGN = { x: 1.1, y: 5, z: -1.5, w: 1.8 }, sign = BL.hubModels.caveSign("Snacks", "banana"), sb = BL.scene.boundsOf(sign), sk = SIGN.w / (sb.max[0] - sb.min[0]);
    parts.push(...signBinding("Snacks", "banana", SIGN.w, SIGN.x, SIGN.y, SIGN.z));
    const hangs = [-1, 1].map((sx) => [SIGN.x + sx * (sign.signWidth / 2 - 0.17) * sk, SIGN.y + (sign.signHeight / 2 + 0.03) * sk, SIGN.z + (sb.max[2] + sb.min[2]) / 2 * sk]);
    for (const [x] of hangs) { round.push(moved(turnedX(turn([[0, 0], [0.026, 0], [0.034, 0.02], [0.022, 0.045], [0.022, 0.37], [0.034, 0.395], [0.026, 0.42], [0, 0.42]], 8, BONE), Math.PI / 2), x, SIGN.y + 0.85, SIGN.z - 0.45)); }
    // A liana winds up each pole, leaves hanging in from its top and big ones rising at its foot; the fronds lie over
    // the mat from the roof's middle (low enough to keep the menu's rows in sight) and reach out over its eave, their
    // tips above a walker's head.
    yield* pause(slice);
    const body = withJungle(shaded(round, parts), (g) => {
      [[-1.8, 0.25, -0.5], [-1.1, -0.15, -0.62], [-0.4, 0.2, -0.45], [0.3, -0.2, -0.6], [1, 0.15, -0.48], [1.7, -0.25, -0.58]].forEach(([x, lean, z], k) =>
        bananaLeaf(g, x, roofY(z) + 0.06, z, { yaw: Math.PI + lean, up: 0.05, down: -0.3, len: 1.6 + (k % 3) * 0.1, broad: 0.46, tone: BANANA_LEAF_TONES[k % 3], tear: k % 2 ? 3 : -4 }));
      // Shorter ones lie flat over the back of the roof, their ribs under the menu's lowest row, and dry fronds lap the
      // gaps between the long ones from the roof's middle.
      [[-1.7, 0.1], [-0.8, -0.1], [0.6, 0.12], [1.6, -0.12]].forEach(([x, lean], k) =>
        bananaLeaf(g, x, roofY(-1.35) + 0.05, -1.35, { yaw: Math.PI + lean, up: 0, down: -0.28, len: 1.15, broad: 0.36, tone: BANANA_LEAF_TONES[(k + 1) % 3], tear: k % 2 ? -3 : 4 }));
      [-1.45, -0.75, -0.05, 0.65, 1.35].forEach((x, k) =>
        bananaLeaf(g, x, roofY(-1) + 0.06, -1, { yaw: Math.PI + (k - 2) * 0.1, up: 0.02, down: -0.38, len: 1.5, broad: 0.46, tone: PALM_DRY[k % 2], tear: k % 2 ? 4 : -3 }));
      for (const sx of [-1, 1]) {
        const pts = [];
        for (let k = 0; k <= 16; k++) { const a = k * 0.9 + sx; pts.push([sx * 2.14 + Math.cos(a) * 0.08, 0.12 + k * 0.115, 0.64 + Math.sin(a) * 0.08]); }
        liana(g, pts, 0.028, 0.02);
        liana(g, [[sx * 1.85, 1.93, 0.64], [sx * 1.85, 2.06, 0.64]], 0.008, 0.008, "#c9a36a");
        sprig(g, sx * 2.08, 2, 0.7, -sx, -0.5, 0.35, 3, 0.3, leaf);
        sprig(g, sx * 2.1, 0.05, 0.75, -sx * 0.4, 1, 0.5, 3, 0.4, leaf);
      }
      for (const [x, y, z] of hangs) {
        liana(g, [[x, SIGN.y + 0.85, SIGN.z - 0.05], [x + 0.012, (SIGN.y + 0.85 + y) / 2, (SIGN.z - 0.05 + z) / 2 + 0.03], [x, y, z]], 0.02, 0.016);
        sprig(g, x, SIGN.y + 0.87, SIGN.z - 0.08, 0.2, 0.4, 1, 3, 0.18, leaf);
      }
    });
    return { body, lit: unshadowed(merge(...fire)), glass: glassy(merge(...flames), 0.45) };
  });

  // ---- the room's pieces ----------------------------------------------------------------------------------
  // What crowns a machine's header board, where a ring of bulbs was, for a board `w` - 0.1 by `h` - 0.1 facing +z in
  // front of it: a dry bamboo pole laid along the board's top, lashed near each end, a small bone tied on its middle,
  // and from each lashing a vine drooping over the rim to its corner (`tie`), where two feathers hang down the side of
  // the rim, splayed a little, each corner its own pair. Nothing crosses the board's face, and nothing glows.
  const bulbCache = BL.models.scopedMap();
  const bulbFrame = (w, h) => {
    const key = `${w}|${h}`;
    let geo = bulbCache.get(key);
    if (geo) return geo;
    const J = BL.hubModels, r = 0.024, y = h / 2 - 0.05 + r, z = -0.03, X = w / 2 - 0.13, tie = [w / 2 - 0.11, h / 2 - 0.1, 0.036], rand = mulberry32(Math.round(w * 1000 + h * 7));
    const round = [J.bamboo(-X - 0.05, y, z, X + 0.05, y, z, r, "#deb75e"), moved(boneBar(0.18, 0.013), 0, y + r + 0.006, z + 0.01)];
    for (const s of [-1, 1]) round.push(J.lashing(s * X, y, z, 1, 0, 0, r));
    geo = unshadowed(J.withJungle(shaded(round), (g) => {
      for (const s of [-1, 1]) {
        J.liana(g, [[s * X, y, z + r], [s * (X + 0.006), y - 0.012, z + r + 0.02], [s * (tie[0] - 0.004), tie[1] + 0.03, tie[2] - 0.004], [s * tie[0], tie[1] + 0.004, tie[2]]], 0.009, 0.006);
        for (let k = 0; k < 2; k++) leafBlade(g, s * tie[0] + (k - 0.5) * 0.012, tie[1], tie[2] + 0.002 + k * 0.003, (k - 0.5) * 0.3 + (rand() - 0.5) * 0.12, -1, 0.04, 0, 0, 1, 0.12 + rand() * 0.04, 0.45, FEATHERS[(k + (s > 0 ? 2 : 1)) % 3]);
      }
    }));
    bulbCache.set(key, geo);
    return geo;
  };
  // A zone's name brushed in chalk on a board of two carved planks between bark ends, a bone brushed either side of it
  // and a handprint in the zone's colour at each end, a log laid across its top and a leafy liana slung from the log's
  // ends, facing +z. A name too long for the bay between two trunks is brushed smaller, so no board runs past `ZONE_W`.
  const zoneCache = BL.models.scopedMap();
  const ZONE_W = 3.2;
  const zoneSign = (text, color) => {
    const key = `${text}|${color}`;
    let out = zoneCache.get(key);
    if (out) return out;
    const k = Math.min(1, (ZONE_W - 0.66) / brushWidth(text, 0.3));
    const w = brushWidth(text, 0.3 * k) + 0.66, h = GLYPH_H * 0.05 + 0.3, J = BL.hubModels, rand = mulberry32(text.length * 71 + 5), hand = earth(color);
    const paint = brushWord(geometry(), text, 0, 0, 0.3 * k, 0.05 * k, EARTH_CHALK, 0.35, 0.045);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.21);
      daubStroke(paint, [[x - 0.05, 0], [x + 0.05, 0]], 0.03, EARTH_CHALK, 0.3, 0.045);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) daubDot(paint, x + sx * 0.055, sy * 0.018, 0.02, 0.02, EARTH_CHALK, 0.3, 0, 0.045, 8);
    }
    const flat = [
      ...[-1, 1].map((s) => bevelBox({ w, h: h / 2 - 0.01, d: 0.08, color: s < 0 ? "#7a4e2c" : TIMBER, bevel: 0.03, offset: { y: s * h / 4 } })),
      ...[-1, 1].map((s) => bevelBox({ w: 0.08, h: h + 0.05, d: 0.11, color: BARK, bevel: 0.025, offset: { x: s * (w / 2 + 0.03) } })),
      paint,
      ...[-1, 1].map((s) => moved(pictograph(s < 0 ? PICTOS.hand : mirror(PICTOS.hand), 0.1, [hand, hand, hand], 0.3), s * (w / 2 - 0.1), -0.02, 0.041))
    ];
    flat.push(Art.placard(w/2, h/2, false), Art.trim(w/2,h/2,0.081,1.14));
    out = J.withJungle(shaded([J.log(-w / 2 - 0.1, h / 2 + 0.05, 0.01, w / 2 + 0.1, h / 2 + 0.05, 0.01, 0.055)], flat), (g) => {
      J.garland(g, J.sagPoints(-w / 2 - 0.02, h / 2 + 0.05, 0.07, w / 2 + 0.02, h / 2 + 0.05, 0.07, 0.1, 6), { r: 0.025, every: 0.3, size: 0.18, droop: 0.15, out: [0, 0.55, 0.85], rand });
    });
    zoneCache.set(key, out);
    return out;
  };
  const posterFrame = cached(() => {
    const w = SCREEN.w * POSTER_SCALE, h = SCREEN.h * POSTER_SCALE, J = BL.hubModels, X = w / 2 + 0.1, Y = h / 2 + 0.1, r = 0.04, round = [], rand = mulberry32(4411);
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    for (const y of [-Y, Y]) round.push(bambooRun(-X - 0.06, y, 0, X + 0.06, y, 0, r));
    for (const x of [-X, X]) round.push(bambooRun(x, -Y - 0.08, -0.05, x, Y + 0.08, -0.05, r));
    for (const [sx, sy] of corners) round.push(J.lashing(sx * X, sy * Y, 0, 1, 0, 0, r),
      moved(glowing(ball(0.041, sy > 0 ? "#ffc864" : "#65efda", 6), 0.78), sx * X, sy * Y, 0.062));
    round.push(Art.placard(X, Y, true), Art.trim(X,Y,0.077,0.76), moved(boneBar(0.3, 0.022), 0, Y, r + 0.02));
    const hide = bevelBox({ w: w + 0.06, h: h + 0.06, d: 0.024, color: "#6e4c2e", bevel: 0.01, offset: { z: -0.02 } });
    return J.withJungle(shaded(round, [hide]), (g) => {
      for (const [sx, sy] of corners) J.sprig(g, sx * (X + 0.04), sy * (Y + 0.04), 0.03, sx, sy, 0.5, 3, 0.18, rand);
      // The lacing: five ties a side from the hide's edge round the pole.
      for (let k = 1; k < 6; k++) for (const s of [-1, 1]) {
        J.liana(g, [[-X + k * X / 3, s * (h / 2 + 0.02), -0.012], [-X + k * X / 3, s * Y, 0.03]], 0.008, 0.008, ROPE);
        J.liana(g, [[s * (w / 2 + 0.02), -Y + k * Y / 3, -0.012], [s * X, -Y + k * Y / 3, -0.01]], 0.008, 0.008, ROPE);
      }
    });
  });
  // A game's poster as the Oogas paint it on the frame's hide, by the game's index in GAMES: its name brushed in chalk
  // over a red zigzag between two red handprints, and under it the game as a pictograph in ochre, red earth and bone (the
  // kart racing on its dust, the diver under the chute among clouds, the rocket past a moon and stars, the pick over
  // its nuggets), paint that catches the light rather than a screen that gives it. Flat faces facing +z round the
  // hide's middle; the scene lays it a hair over the hide.
  const posterArt = variants((i) => {
    const game = GAMES[i], g = geometry(), e = 0.2, z = 0.012;
    daubZigzag(g, -0.5, 0.5, 0.235, 0.022, 9, 0.02, EARTH_RED, e);
    for (const s of [-1, 1]) daubHand(g, s * 0.63, 0.3, 0.2, -s * 0.25, EARTH_RED, e);
    const paint = {
      race: () => {
        MARK.kart(g, 0.12, -0.44, 0.62, EARTH_OCHRE, e, z);
        daubStroke(g, [[-0.66, -0.47], [0.64, -0.47]], 0.025, EARTH_BLACK, 0, 0);
        for (const [x, y, r] of [[-0.58, -0.36, 0.035], [-0.66, -0.26, 0.026], [-0.5, -0.24, 0.02]]) daubDot(g, x, y, r, r * 0.8, EARTH_CHALK, e, 0, z, 8);
      },
      drop: () => {
        for (const [x, y, s] of [[-0.5, -0.05, 1], [0.52, -0.3, 0.8], [-0.42, -0.42, 0.6]]) {
          daubDot(g, x, y, 0.13 * s, 0.045 * s, EARTH_CHALK, e, 0, 0, 10);
          daubDot(g, x + 0.05 * s, y + 0.03 * s, 0.07 * s, 0.045 * s, EARTH_CHALK, e, 0, 0.002, 8);
        }
        MARK.chute(g, 0, -0.52, 0.7, EARTH_OCHRE, e, z);
      },
      orbit: () => {
        MARK.rocket(g, 0.06, -0.48, 0.68, EARTH_OCHRE, e, z);
        daubDot(g, -0.48, -0.02, 0.12, 0.12, EARTH_CHALK, e, 0, 0, 14);
        daubDot(g, -0.43, 0.01, 0.1, 0.1, "#6e4c2e", 0, 0, 0.002, 14);
        for (const [x, y] of [[0.5, 0.05], [0.62, -0.25], [-0.6, -0.4], [0.4, -0.45], [-0.3, 0.12]]) daubDot(g, x, y, 0.022, 0.022, EARTH_CHALK, e, 0.3, 0, 5);
      },
      block: () => {
        daubPoly(g, [[-0.3, -0.55], [0.22, -0.55], [0.22, -0.05], [-0.3, -0.05]], EARTH_OCHRE, e, z);
        daubPoly(g, [[-0.3, -0.05], [0.22, -0.05], [0.4, 0.08], [-0.12, 0.08]], "#d9953a", e, z);
        daubPoly(g, [[0.22, -0.55], [0.4, -0.42], [0.4, 0.08], [0.22, -0.05]], "#a8703e", e, z);
        daubStroke(g, [[-0.12, -0.48], [-0.12, -0.12]], 0.03, EARTH_CHALK, e, z * 2);
        for (const [x, y] of [[-0.55, -0.3], [0.6, -0.2], [-0.5, -0.5], [0.55, -0.48]]) daubDot(g, x, y, 0.06, 0.05, EARTH_RED, e, 0, z, 8);
      },
      mine: () => {
        daubPoly(g, [[-0.66, -0.55], [0.66, -0.55], [0.52, -0.38], [0.2, -0.3], [-0.24, -0.33], [-0.56, -0.42]], EARTH_BLACK, 0, 0);
        MARK.pick(g, -0.08, -0.4, 0.66, EARTH_RED, e, z);
        for (const [x, y, r] of [[0.42, -0.44, 0.04], [0.14, -0.43, 0.03], [-0.36, -0.45, 0.035]]) daubDot(g, x, y, r, r * 0.85, EARTH_OCHRE, e, 0, z, 7);
      }
    };
    paint[game.id]();
    return unshadowed(brushWord(g, game.title, 0, 0.4, 0.19, 0.032, EARTH_CHALK, e, z));
  });
  // A food court table: a round slab sawn from a big log, bark round its edge and rings on its top, on a bark stump,
  // three log-stump stools round it (their tops at the sitters' 0.6 m) and a fern at the stump's foot.
  const table = cached(() => {
    const { withJungle, sprig, log } = BL.hubModels, leaf = mulberry32(61);
    const round = [log(0, 0, 0, 0, 0.72, 0, 0.24), turn([[0, 0.72], [0.54, 0.72], [0.575, 0.745], [0.575, 0.8], [0.55, 0.822]], 20, "#522635")];
    for (let k = 0; k < 3; k++) round.push(lathe({ profile: [[0.55 - k * 0.18, 0.822], [k < 2 ? 0.37 - k * 0.18 : 0, 0.822]], segments: 20, color: k % 2 ? "#d8b070" : "#c89a5a" }));
    round.push(moved(torus(0.57, 0.013, "#f8ae46", 0.68, 20, 4), 0, 0.778, 0));
    for (const a of [0, 2.1, 4.2]) round.push(moved(torus(0.193, 0.012, "#46e1bc", 0.48, 10, 4), 0.85 * Math.sin(a), 0.5, 0.85 * Math.cos(a)));
    for (const a of [0, 2.1, 4.2]) round.push(log(Math.sin(a) * 0.85, 0, Math.cos(a) * 0.85, Math.sin(a) * 0.85, 0.6, Math.cos(a) * 0.85, 0.19));
    return withJungle(shaded(round, [Art.dining()]), (g) => sprig(g, 0.2, 0.03, 0.16, 1, 0.7, 0.6, 4, 0.3, leaf));
  });
  // A planter: a hollowed log stump, pale at its rim, with dark soil in it and two coconuts fallen at its foot, for
  // the scene to plant a cartoon bush or a palm in.
  const planterPot = cached(() => shaded([Art.vessel(0),
    moved(torus(0.472, 0.02, "#4eeacc", 0.7, 16, 5), 0, 0.54, 0),
    moved(torus(0.48, 0.016, "#edac5e", 0.6, 16, 5), 0, 0.47, 0),
    turn([[0.44, 0], [0.47, 0.04], [0.48, 0.32], [0.46, 0.6], [0.44, 0.64]], 16, "#522635"),
    lathe({ profile: [[0.44, 0.64], [0.36, 0.64], [0.35, 0.6]], segments: 16, color: "#c89a5a" }), lathe({ profile: [[0.35, 0.6], [0, 0.6]], segments: 16, color: "#2a1c12" }),
    moved(nut("husk", 0.1), 0.4, 0.1, 0.4), moved(turnedY(nut("husk", 0.085), 2), -0.41, 0.085, 0.38)
  ]));
  const prize = variants((i) => {
    const id = PRIZES[i].id;
    if (id === "banana-plush") return merge(turnedZ(scaled(BL.models.bananaGeometry(), 0.7), 0.4), Art.souvenir(id));
    if (id === "coconut-cup") return merge(Art.souvenir(id), coconut(0), moved(turnedZ(box({ w: 0.02, h: 0.26, d: 0.02, color: "#deb75e" }), 0.3), 0.04, 0.32, 0));
    if (id === "bone-kazoo") return merge(Art.souvenir(id), turnedZ(lathe({ profile: [[0, -0.16], [0.03, -0.15], [0.03, 0.15], [0, 0.16]], segments: 8, color: BONE }), Math.PI / 2),
      ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => moved(ball(0.035, BONE, 8), sx * 0.16, 0.02, sz * 0.03))));
    if (id === "gold-sticker") {
      // The shell charm: a pale disc of shell with a rolled rim, standing on its edge, a sun spiral daubed on its
      // face in ochre, on a cord looped through a bone bead at its top.
      const shell = turnedX(lathe({ profile: [[0, -0.018], [0.09, -0.014], [0.118, -0.006], [0.122, 0.004], [0.108, 0.014], [0.07, 0.019], [0, 0.021]], segments: 16, color: "#000000" }), Math.PI / 2);
      shell.faces.forEach((f, k) => { const band = Math.floor(k / 16); f.color = SHELL_BANDS[band === 2 || band === 3 ? 1 : 0]; });
      return shaded([moved(shell, 0, 0.122, 0), moved(turnedX(torus(0.034, 0.006, ROPE, 0, 12, 4), Math.PI / 2), 0, 0.27, 0), moved(ball(0.016, BONE, 6), 0, 0.244, 0)],
        [Art.souvenir(id), moved(daubSpiral(geometry(), 0, 0, 0.052, 0.013, EARTH_OCHRE, 0.25, 0.023), 0, 0.122, 0)]);
    }
    if (id === "gorilla-plush") {
      // The gorilla idol, carved in near-black wood gouged down the grain on every other face, knuckle-walking on a
      // stump slice (its foot at y -0.14, where `clawPrize` lifts it from): a hunched pear of a body, its shoulders
      // wider than its hips, long arms down to its knuckles on the base either side and short legs under its
      // haunches; its head pushed forward and low under a heavy brow and a crest, a paler muzzle, two golden eyes
      // glinting, and a necklace of three teeth on a rope under its chin.
      const wood = hexToRgb(MAMMOTH_FUR[0]), gouge = hexToRgb("#2a1c12");
      const carved = (geo) => { geo.faces.forEach((f, k) => { f.color = k % 2 ? gouge : wood; }); return geo; };
      const blob = (rx, ry, rz, segments, color = "#000000") => { const g = ball(1, color, segments), v = g.verts; for (let k = 0; k < v.length; k += 3) { v[k] *= rx; v[k + 1] *= ry; v[k + 2] *= rz; } return g; };
      const limb = (a, b, r0, r1) => {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d);
        return along(carved(turn([[0, 0], [r0 * 0.8, len * 0.06], [r0, len * 0.2], [r1, len * 0.85], [r1 * 0.7, len], [0, len]], 6, "#000000")), ...a, ...d);
      };
      const body = turn([[0, 0], [0.055, 0.012], [0.085, 0.05], [0.1, 0.1], [0.122, 0.15], [0.14, 0.19], [0.132, 0.225], [0.1, 0.255], [0, 0.27]], 10, "#000000");
      for (let k = 0; k < body.verts.length; k += 3) { body.verts[k] *= 1.07; body.verts[k + 2] *= 0.78; }
      const round = [
        turn([[0.165, -0.14], [0.17, -0.12], [0.166, -0.1], [0.158, -0.095]], 10, TIMBER_DK), lathe({ profile: [[0.158, -0.095], [0, -0.095]], segments: 10, color: "#c89a5a" }),
        along(carved(body), 0, -0.005, -0.125, 0, Math.sin(0.6), Math.cos(0.6)),
        moved(carved(blob(0.066, 0.07, 0.068, 10)), 0, 0.1, 0.145), moved(blob(0.048, 0.034, 0.042, 8, "#bf623e"), 0, 0.068, 0.188),
        moved(turnedX(torus(0.075, 0.008, ROPE, 0, 10, 4), 1.2), 0, 0.085, 0.1)
      ];
      for (const sx of [-1, 1]) {
        round.push(limb([sx * 0.065, 0.01, -0.075], [sx * 0.08, -0.1, -0.055], 0.045, 0.04));
        round.push(limb([sx * 0.12, 0.118, 0.035], [sx * 0.148, 0.02, 0.072], 0.042, 0.036), limb([sx * 0.148, 0.02, 0.072], [sx * 0.112, -0.064, 0.09], 0.036, 0.034));
        round.push(moved(carved(ball(0.037, "#000000", 6)), sx * 0.148, 0.02, 0.072), moved(carved(blob(0.036, 0.03, 0.04, 6)), sx * 0.112, -0.066, 0.094));
        round.push(moved(glowing(ball(0.014, "#ffdb72", 6), 0.45), sx * 0.026, 0.108, 0.2));
      }
      for (const [x, y, z, len] of [[-0.033, 0.018, 0.124, 0.042], [0, 0.011, 0.127, 0.05], [0.033, 0.018, 0.124, 0.042]]) round.push(moved(charmTooth(len, 0.011), x, y, z));
      return shaded(round, [Art.souvenir(id),
        bevelBox({ w: 0.11, h: 0.028, d: 0.05, color: MAMMOTH_FUR[0], bevel: 0.01, offset: { y: 0.13, z: 0.198 } }),
        sideShape(ccw([[0.085, 0.13], [0.175, 0.14], [0.15, 0.19], [0.105, 0.212]]), 0, 0.022, MAMMOTH_FUR[0])
      ]);
    }
    // The feather crown, a chief's headdress worn on a display head so it reads across the hall: a peeled coconut for
    // the head, pale against the dark wall, its three eyes turned to the front for a face, on a short log neck on a
    // stump slice; round its brow at `Y` a band of hide arcs with an ochre zigzag daubed round it, a ring of teeth
    // standing up along its top, long and short in turn, and a golden coconut boss on its front; and from a knot at its
    // back a fan of seven long feathers splayed in a half circle and tilted back, red, bone-white tipped in charcoal and
    // ochre in turn, the middle one longest.
    const R = 0.13, N = 10, Y = 0.255, round = [], flat = [Art.souvenir(id)];
    round.push(turn([[0.13, 0], [0.135, 0.02], [0.13, 0.04], [0.124, 0.045]], 14, TIMBER_DK), lathe({ profile: [[0.124, 0.045], [0, 0.045]], segments: 14, color: "#c89a5a" }));
    round.push(BL.hubModels.log(0, 0.04, 0, 0, 0.12, 0, 0.045, "#723733"), moved(turnedX(nut("cue", 0.125), 1), 0, 0.225, 0));
    for (let k = 0; k < N; k++) {
      const a = (k + 0.5) / N * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      flat.push(moved(turnedY(bevelBox({ w: R * Math.PI * 2 / N + 0.012, h: 0.075, d: 0.026, color: WEAR_HIDE, bevel: 0.009 }), a), s * R, Y + 0.0375, c * R));
      flat.push(moved(turnedY(prism(ccw(k % 2 ? [[-0.032, 0.02], [0.032, 0.02], [0, -0.02]] : [[-0.032, -0.02], [0.032, -0.02], [0, 0.02]]), 0.004, WEAR_OCHRE), a), s * (R + 0.014), Y + 0.0375, c * (R + 0.014)));
      round.push(moved(turnedY(turnedX(turnedZ(charmTooth(k % 2 ? 0.05 : 0.07, 0.019), Math.PI), 0.25), a), s * R, Y + 0.07, c * R));
    }
    round.push(moved(ball(0.03, WEAR_DARK, 8), 0, Y + 0.05, -R - 0.03));
    round.push(moved(turnedX(glowing(lathe({ profile: [[0.034, 0], [0.03, 0.008], [0.016, 0.013], [0, 0.015]], segments: 12, color: "#ffdb72" }), 0.4), Math.PI / 2), 0, Y + 0.0375, R + 0.012));
    const back = 0.35, up = [0, Math.sin(back), Math.cos(back)];
    return BL.hubModels.withJungle(shaded(round, flat), (g) => {
      for (let k = 0; k < 7; k++) {
        const a = (k - 3) * 0.36, len = 0.36 - Math.abs(k - 3) * 0.03, tone = k % 3, d = [Math.sin(a), Math.cos(a) * Math.cos(back), -Math.cos(a) * Math.sin(back)], at = [d[0] * 0.02, Y + 0.05, -R - 0.03];
        leafBlade(g, ...at, ...d, ...up, len, 0.36, FEATHER_TONES[tone]);
        if (tone === 1) leafBlade(g, ...at.map((p, j) => p + d[j] * len * 0.62), ...d, ...up, len * 0.4, 0.5, FEATHER_TONES[3]);
      }
    });
  });
  // The counter in its frame, customers on +z, a trader's hut: a bevelled timber counter faced with a tiger hide
  // between two bamboo canes under a bark log along its top's front; the prizes on the counter and on a woven reed
  // mat shelf over it on four rough poles, the front two running up to a log lintel; a back wall of rough logs stood
  // side by side with two plank shelves of plush, each prize seated on its shelf; and a leopard hide stretched for an
  // awning from the wall's top down to the lintel, its fur up toward the hall, clear over the tickets board. A gourd
  // lantern hangs from each end of the lintel, the fire in it glowing through its skin and a ring of carved holes, and
  // a liana climbs the wall's end.
  const prizeCounter = BL.models.cachedSteps(function* (slice = null) {
    const { withJungle, liana, sprig, bamboo, lashing, log } = BL.hubModels, parts = [], round = [], lit = [], skin = [], w = 4.2, leaf = mulberry32(72);
    parts.push(bevelBox({ w, h: 1, d: 0.8, color: TIMBER_DK, bevel: 0.04, offset: { y: 0.5 } }), bevelBox({ w: w + 0.2, h: 0.08, d: 0.9, color: TIMBER_LT, bevel: 0.03, offset: { y: 1.04 } }));
    yield* pause(slice);
    round.push(moved(hide(w - 0.2, 0.7, "tiger", 7101), 0, 0.52, 0.405), log(-w / 2 - 0.1, 1.04, 0.43, w / 2 + 0.1, 1.04, 0.43, 0.05, "#5a3e24"));
    for (const y of [0.14, 0.9]) { round.push(bambooRun(0.08 - w / 2, y, 0.44, w / 2 - 0.08, y, 0.44, 0.06)); }
    for (const sx of [-1, 1]) { round.push(bamboo(sx * (w / 2 + 0.02), 0, 0.43, sx * (w / 2 + 0.02), 1, 0.43, 0.07)); }
    // The mat shelf: reeds laid side by side and tied across near their ends.
    for (let k = 0; k < 12; k++) { yield* pause(slice); parts.push(bevelBox({ w: w - 0.16, h: 0.026, d: 0.05, color: k % 3 === 1 ? "#b8914a" : "#c9a45a", bevel: 0.012, offset: { y: 1.447, z: -0.275 + k * 0.05 } })); }
    for (const sx of [-1, 1]) { parts.push(box({ w: 0.03, h: 0.03, d: 0.62, color: "#7a5a32", offset: { x: sx * 1.85, y: 1.447 } })); }
    for (const sx of [-1, 1]) {
      const x = sx * (w / 2 - 0.12);
      round.push(log(x, 1.08, -0.28, x, 1.5, -0.28, 0.035), log(x, 1.08, 0.28, x, 3.25, 0.28, 0.045), lashing(x, 1.44, 0.28, 0, 1, 0, 0.045), lashing(x, 3.2, 0.28, 0, 1, 0, 0.045));
    }
    // The back wall, its log tops uneven, and its shelves.
    for (let k = 0; k < 11; k++) { yield* pause(slice); const x = -2.1 + k * 0.42; round.push(log(x, 0, -1.2, x, 3.66 + (k * 7 % 3) * 0.06, -1.2, 0.21, k % 2 ? "#5a3e24" : "#723733")); }
    for (const y of [2.2, 3.0]) { parts.push(bevelBox({ w: w, h: 0.07, d: 0.4, color: TIMBER_LT, bevel: 0.02, offset: { y, z: -0.9 } })); }
    // A copy of prize i with its lowest point on the shelf top at `top` (`moved` moves in place; the prizes are cached).
    const seat = (i, x, top, z) => {
      const g = merge(prize(i));
      let low = Infinity;
      for (let k = 1; k < g.verts.length; k += 3) low = Math.min(low, g.verts[k]);
      return moved(g, x, top - low, z);
    };
    // Where each prize stands, [x, top, z] out front and [x, top] on the back wall's shelves: the three cheapest on the
    // counter before the mat shelf, the crown in the mat shelf's middle between the gorilla and the shell charm; and
    // again on the back shelves, all left of the tickets board the scene hangs there (x 0.63 to 1.77), but for the
    // crown, whose feathers would reach into the logs.
    yield* pause(slice);
    [[[-1.44, 1.09, 0.33], [-1.6, 3.035]], [[1.44, 1.09, 0.33], [-1.55, 2.235]], [[0, 1.09, 0.33], [-0.95, 3.035]], [[1.1, 1.46, 0], [-0.3, 3.035]], [[-1.1, 1.46, 0], [-0.55, 2.235]], [[0, 1.46, 0]]].forEach(([front, back], i) => {
      parts.push(seat(i, ...front));
      if (back) parts.push(seat(i, back[0], back[1], -0.9));
    });
    // The awning, its fur side up where the hall sees it, sagging a little between the wall and the lintel; and rope
    // bound over the plates of the carved sign the scene hangs over it.
    round.push(moved(turnedX(hide(w + 0.5, 1.56, "leopard", 7102, { sag: 0.08 }), -1.222), 0, 3.46, -0.44), log(-2.35, 3.2, 0.28, 2.35, 3.2, 0.28, 0.05, "#5a3e24"));
    yield* pause(slice);
    parts.push(Art.stall());
    parts.push(...signBinding("Prizes", "banana", 1.8, 0, 4.1, -1));
    for (const s of [-1, 1]) {
      round.push(log(s * 0.71, 3.46, -1.14, s * 0.71, 4.23, -1.14, 0.052, TIMBER));
      parts.push(beam(s * 0.71, 3.73, -1.14, s * 0.48, 4.01, -1.14, 0.058, TIMBER_LT));
    }
    // The lanterns: each gourd's skin (`glass`), the ring of holes carved round its belly and the flame inside.
    for (const sx of [-1, 1]) {
      const x = sx * 2.22, y = 2.58;
      skin.push(moved(turn([[0, 0], [0.09, 0.05], [0.11, 0.13], [0.08, 0.21], [0.04, 0.25], [0.05, 0.3], [0, 0.32]], 10, "#e8a040", 0.55), x, y, 0.28));
      for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; lit.push(along(glowing(lathe({ profile: [[0.018, 0], [0, 0.002]], segments: 5, color: "#ffd27a" }), 1), x + Math.cos(a) * 0.112, y + 0.13, 0.28 + Math.sin(a) * 0.112, Math.cos(a), 0, Math.sin(a))); }
      lit.push(moved(turn([[0, 0], [0.035, 0.03], [0.03, 0.07], [0, 0.12]], 6, "#ffe671", 1), x, y + 0.05, 0.28));
    }
    yield* pause(slice);
    const body = withJungle(shaded(round, parts), (g) => {
      const vine = [];
      for (let k = 0; k <= 10; k++) vine.push([-2.1 + Math.sin(k * 1.3) * 0.05, 1 + k * 0.26, -0.96 + Math.cos(k * 1.3) * 0.02]);
      liana(g, vine, 0.03, 0.02);
      for (let k = 2; k < 10; k += 3) sprig(g, ...vine[k], -0.3, 0.3, 1, 2, 0.28, leaf);
      for (const sx of [-1, 1]) {
        liana(g, [[sx * 2.22, 2.9, 0.28], [sx * 2.22, 3.16, 0.28]], 0.008, 0.008, "#c9a36a");
        sprig(g, sx * 2.34, 3.22, 0.3, sx, 0.3, 0.4, 3, 0.26, leaf);
      }
    });
    return { body, glass: glassy(merge(...skin), 0.35), lit: unshadowed(merge(...lit)) };
  });
  // Each machine's hide (a `hide` kind, or "shaggy" for `shaggyFur`); the coconuts in the heaps (the husk, a young
  // one and the earth paints, none in the golden prize's yellow).
  const CLAW_PAINT = ["leopard", "tiger", "shaggy"];
  const HEAP_NUTS = ["husk", "young", EARTH_RED, "#c8763a", "#dccba6", "#4a3a30"];
  // A seashell for the heaps, a banded cone lying on its side.
  const SHELL_BANDS = ["#f2dcc2", "#d9a27a"].map(hexToRgb);
  const seashell = () => {
    const geo = lathe({ profile: [[0, 0], [0.03, 0.012], [0.05, 0.04], [0.046, 0.07], [0.03, 0.1], [0.012, 0.125], [0, 0.135]], segments: 8, color: "#000000" });
    geo.faces.forEach((f, n) => { f.color = SHELL_BANDS[Math.floor(n / 8) % 2]; });
    return turnedX(geo, 1.2);
  };
  // The crown's leaves from the marquee's top, under the mezzanine's joists: [x, z, heading (0 to the back, positive
  // toward +x), rise, length]; and the banana leaves on the case's floor: [x, z, heading, length].
  const CLAW_CROWN = [[0, -0.25, -0.7, 0.3, 0.42], [0, -0.25, 0, 0.35, 0.4], [0, -0.25, 0.7, 0.3, 0.42], [-0.4, -0.2, -1.65, 0.3, 0.4], [-0.4, -0.2, -1.1, 0.32, 0.4],
    [0.4, -0.2, 1.65, 0.3, 0.4], [0.4, -0.2, 1.1, 0.32, 0.4], [-0.45, 0.2, -2.1, 0.28, 0.34], [0.45, 0.2, 2.1, 0.28, 0.34]];
  const CLAW_BED = [[-0.05, 0.08, -1.9, 0.44], [0.08, -0.06, 1.2, 0.4]];
  // The embers every claw machine lights, the ring in its chute and its button, on its front `d` (its case's depth)
  // out: one geometry for all of them, so they draw as one.
  const clawEmbers = cached(() => {
    const d = 0.95, shine = unshadowed(merge(moved(turnedX(torus(0.086, 0.008, EMBER_GLOW, 1, 14, 4), Math.PI / 2), 0.25, 0.45, d / 2 + 0.012), moved(button(0.05, EMBER_GLOW, 1), 0.2, 1.02, d / 2 + 0.1)));
    for (const f of shine.faces) f.emissive = Math.max(f.emissive, 0.5);
    return shine;
  });
  const clawMachine = variants((i) => {
    const { withJungle, liana, pointedLeaf, bamboo, log } = BL.hubModels;
    const skin = CLAW_PAINT[i], parts = [], round = [], w = 1.1, d = 0.95;
    parts.push(bevelBox({ w, h: 0.95, d, color: TIMBER_DK, bevel: 0.04, offset: { y: 0.475 } }));
    // The plinth: a timber band round the base, a zigzag of teeth carved across its front.
    parts.push(bevelBox({ w: w + 0.08, h: 0.16, d: d + 0.02, color: TIMBER, bevel: 0.04, offset: { y: 0.08 } }));
    for (let k = 0; k < 9; k++) parts.push(moved(prism(ccw(k % 2 ? [[-0.05, 0.04], [0.05, 0.04], [0, -0.04]] : [[-0.05, -0.04], [0.05, -0.04], [0, 0.04]]), 0.012, "#2e1c0e"), (k - 4) * 0.11, 0.08, d / 2 + 0.016));
    // The hide over the front's left, a small tiki mouth carved over it for the coin; the chute, the dark mouth of a
    // half coconut shell set in the front, its pale lip round a ring of embers, between two bones; the paint on each
    // side.
    if (skin === "shaggy") parts.push(moved(shaggyFur(0.5, 0.62, 900 + i), -0.25, 0.53, d / 2 + 0.004));
    else round.push(moved(hide(0.5, 0.62, skin, 900 + i), -0.25, 0.53, d / 2 + 0.006));
    parts.push(...tikiMouth(0.075, 0.048, 0.9).map((p) => moved(p, -0.25, 0.64, d / 2 + 0.012)));
    const husk = torus(0.125, 0.03, "#6b4a26", 0, 14, 5), streak = hexToRgb("#54391d"), meat = hexToRgb(CREAM);
    husk.faces.forEach((f, k) => { if (Math.floor(k / 14) === 1) f.color = meat; else if (k % 3 === 0) f.color = streak; });
    round.push(moved(turnedX(husk, Math.PI / 2), 0.25, 0.45, d / 2 + 0.01));
    parts.push(moved(turnedX(lathe({ profile: [[0.12, 0], [0, 0.004]], segments: 14, color: "#140c08" }), Math.PI / 2), 0.25, 0.45, d / 2 + 0.002));
    for (const y of [0.28, 0.62]) round.push(moved(boneBar(0.3, 0.018), 0.25, y, d / 2 + 0.03));
    for (const sx of [-1, 1]) {
      const side = geometry();
      daubZigzag(side, -0.36, 0.36, 0.8, 0.04, 5, 0.03, EARTH_OCHRE, 0.12);
      daubHand(side, sx * 0.05, 0.22, 0.34, sx * 0.15, sx < 0 ? EARTH_RED : EARTH_CHALK, 0.12);
      parts.push(moved(turnedY(side, sx * Math.PI / 2), sx * (w / 2 + 0.003), 0, 0));
    }
    // The glass case: bamboo posts at its corners, a bamboo frame round its foot and along the tops of its sides, sand
    // on its floor and the gantry's two canes.
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) round.push(bamboo(sx * (w / 2 - 0.03), 0.95, sz * (d / 2 - 0.03), sx * (w / 2 - 0.03), 2.06, sz * (d / 2 - 0.03), 0.045));
    for (const sz of [-1, 1]) round.push(bambooRun(0.05 - w / 2, 0.995, sz * (d / 2 - 0.03), w / 2 - 0.05, 0.995, sz * (d / 2 - 0.03), 0.026, "#deb75e"));
    for (const sx of [-1, 1]) for (const y of [0.995, 2.02]) round.push(bambooRun(sx * (w / 2 - 0.03), y, 0.05 - d / 2, sx * (w / 2 - 0.03), y, d / 2 - 0.05, 0.026, "#deb75e"));
    parts.push(box({ w: w - 0.1, h: 0.04, d: d - 0.1, color: "#b8925a", offset: { y: 0.97 } }));
    for (const x of [-0.3, 0.3]) round.push(bambooRun(x, CLAW.y + 0.14, 0.06 - d / 2, x, CLAW.y + 0.14, d / 2 - 0.06, 0.025));
    // The control shelf: dark timber with a bark log along its front edge and the machine's hide over its top, the
    // joystick and button standing on the hide.
    const top = skin === "shaggy" ? shaggyFur(1, 0.22, 910 + i) : hide(1, 0.22, skin, 910 + i);
    (skin === "shaggy" ? parts : round).push(moved(turnedX(top, -Math.PI / 2), 0, 1.017, d / 2 + 0.08));
    round.push(log(-w / 2, 0.985, d / 2 + 0.22, w / 2, 0.985, d / 2 + 0.22, 0.036, "#4a3220"));
    round.push(moved(torus(0.06, 0.012, BONE, 0, 10, 4), 0.2, 1.02, d / 2 + 0.1), moved(nut("husk", 0.045, false, false), -0.22, 1.16, d / 2 + 0.1));
    parts.push(bevelBox({ w: w, h: 0.07, d: 0.3, color: "#654024", bevel: 0.02, offset: { y: 0.98, z: d / 2 + 0.1 } }));
    parts.push(moved(lathe({ profile: [[0.04, 0], [0.04, 0.01], [0.014, 0.018], [0.014, 0.11], [0, 0.11]], segments: 8, color: BONE }), -0.22, 1.02, d / 2 + 0.1));
    // The sign board over the case: timber, CLAW brushed on its face, a bark log along its top and a tusk curling up
    // and out of each end.
    parts.push(bevelBox({ w: w + 0.04, h: 0.3, d: d + 0.04, color: TIMBER_LT, bevel: 0.04, offset: { y: 2.2 } }));
    parts.push(brushWord(geometry(), "CLAW", 0, 2.18, 0.17, 0.034, EARTH_OCHRE, 0.3, d / 2 + 0.024));
    round.push(log(-w / 2 - 0.04, 2.37, d / 2 + 0.005, w / 2 + 0.04, 2.37, d / 2 + 0.005, 0.035, "#5a3e24"));
    for (const sx of [-1, 1]) round.push(moved(turnedY(boneTusk(0.22, 0.03, 1.4), sx * Math.PI / 2), sx * (w / 2 - 0.02), 2.36, d / 2 - 0.06));
    // The heap, seeded per machine: coconuts, plush, bananas, bones and seashells, turned every which way; feathers
    // lie at its edges (grown below).
    const rand = mulberry32(700 + i), heap = [];
    for (let k = 0; k < 26; k++) {
      const x = (rand() - 0.5) * (w - 0.3), z = (rand() - 0.5) * (d - 0.3), y = 1.02 + rand() * 0.14, pick = rand(), spin = rand() * 6.3;
      if (pick < 0.4) round.push(moved(turnedY(nut(HEAP_NUTS[Math.floor(rand() * HEAP_NUTS.length)], 0.08), spin), x, y + 0.04, z));
      else if (pick < 0.5) heap.push(moved(turnedY(scaled(prize(4), 0.7), spin), x, y, z));
      else if (pick < 0.64) heap.push(moved(turnedZ(scaled(BL.models.bananaGeometry(), 0.45), spin), x, y + 0.04, z));
      else if (pick < 0.84) round.push(moved(turnedY(turnedZ(boneBar(0.2, 0.018), (rand() - 0.5) * 0.6), spin), x, y + 0.03, z));
      else round.push(moved(turnedY(seashell(), spin), x, y + 0.03, z));
    }
    const glass = glassy(merge(...[[0, d / 2, w - 0.08, 0.01], [0, -d / 2, w - 0.08, 0.01], [w / 2, 0, 0.01, d - 0.08], [-w / 2, 0, 0.01, d - 0.08]].map(([x, z, ww, dd]) => box({ w: ww, h: 1.05, d: dd, color: "#dff4ff", offset: { x, y: 1.5, z } }))));
    // Broad leaves lying flat for the heap's bed, feathers at its edges clear of the prizes, and leaves fanned from the
    // sign's top where the liana ends.
    const leaf = (g, x, y, z, heading, rise, length, light, dark) => {
      const s = Math.sin(heading), c = Math.cos(heading), ax = s * Math.cos(rise), ay = Math.sin(rise), az = -c * Math.cos(rise);
      pointedLeaf(g, x, y, z, ax, ay, az, c, 0, s, -s * ay, s * ax - c * az, c * ay, length, light, dark);
    };
    const tones = ["#74bd52", "#4f8f36", "#56a43f", "#2f6b2c", "#8cc04a", "#5e9a34"].map(hexToRgb);
    parts.push(Art.catcher(i));
    const jungle = withJungle(shaded(round, [...parts, ...heap]), (g) => {
      for (const [x, z, heading, length] of CLAW_BED) leaf(g, x, 1, z, heading, 0.06, length, tones[4], tones[5]);
      [[-0.3, 0.36, -1.57], [0.3, -0.36, 1.57], [-0.3, -0.38, -1.57]].forEach(([x, z, heading], k) => leaf(g, x, 1.13, z, heading, 0.12, 0.2, ...FEATHERS[(k + i) % 3]));
      liana(g, [[-0.575, 0.16, -0.47], [-0.59, 0.55, -0.455], [-0.575, 0.95, -0.475], [-0.59, 1.35, -0.455], [-0.578, 1.75, -0.475], [-0.59, 2.1, -0.46], [-0.58, 2.3, -0.45], [-0.48, 2.37, -0.36], [-0.22, 2.37, -0.28], [0, 2.37, -0.25]], 0.02, 0.016);
      CLAW_CROWN.forEach(([x, z, heading, rise, length], k) => leaf(g, x, 2.37, z, heading, rise, length, tones[k % 2 * 2], tones[k % 2 * 2 + 1]));
    });
    return { body: jungle, lit: clawEmbers(), glass };
  });
  // The claw: a coconut for its hub on the trolley, eyes to the front, and three bone prongs, each hooked in at its
  // foot with a tusk tip. The cable is a `chainLink` the scene stretches.
  const claw = cached(() => shaded([Art.grab(), moved(nut("husk", 0.07, false, false), 0, 0.04, 0), ...[0, 2.1, 4.2].map((a) => turnedY(merge(
    along(lathe({ profile: [[0, 0], [0.02, 0.008], [0.014, 0.03], [0.012, 0.09], [0.019, 0.112], [0, 0.126]], segments: 8, color: BONE }), 0, -0.005, 0.05, 0, -0.105, 0.075),
    along(lathe({ profile: [[0.014, 0], [0.012, 0.04], [0.006, 0.075], [0, 0.09]], segments: 8, color: BONE }), 0, -0.1, 0.12, 0, -0.09, -0.045)
  ), a))]));
  // The claw game's aim: a ring of eight embers on a charcoal cord, lying flat over the heap under the claw; the game
  // brightens it (`glow`) where the claw would close on a prize and turns it gold (`highlight`) where it would hold.
  const clawMark = cached(() => unshadowed(merge(torus(0.075, 0.006, "#3a2616", 0.2, 20, 4),
    glowing(merge(...Array.from({ length: 8 }, (_, k) => moved(ball(0.013, EMBER_GLOW, 6), Math.cos(k * Math.PI / 4) * 0.075, 0.003, Math.sin(k * Math.PI / 4) * 0.075))), 0.9))));
  const clawBooth = variants((i) => { const c = clawMachine(i); return { body: c.body, glow: c.lit, glass: c.glass, dz: -CLAW.back }; });
  // A grabbable prize by kind, sitting on its base at y 0.
  const clawPrize = variants((k) => k === 0 ? moved(scaled(prize(4), 0.75), 0, 0.1, 0) : k === 1 ? moved(turnedZ(scaled(BL.models.bananaGeometry(), 0.5), 0.4), 0, 0.05, 0)
    : moved(nut(k === 3 ? "golden" : "husk", k === 3 ? 0.075 : 0.07), 0, 0.07, 0));
  const pinAt = (u, v, out) => {
    out.x = u; out.y = PIN.y + 0.03 + v * Math.sin(PIN.tilt); out.z = -v * Math.cos(PIN.tilt);
    return out;
  };
  const pinball = variants((i) => {
    const { withJungle, liana, sprig, log, bamboo, lashing } = BL.hubModels;
    const parts = [], round = [], lit = [], L = PIN.l + 0.12, sin = Math.sin(PIN.tilt);
    const tilted = (geo) => moved(turnedX(geo, PIN.tilt), 0, PIN.y, 0), streak = hexToRgb("#4e3419"), rand = mulberry32(5100 + i);
    parts.push(tilted(bevelBox({ w: PIN.w + 0.06, h: 0.3, d: L, color: TIMBER_DK, bevel: 0.03, offset: { y: -0.12 } })));
    for (const sx of [-1, 1]) round.push(tilted(moved(turnedY(hide(L - 0.04, 0.27, i ? "tiger" : "leopard", 5160 + i * 2 + sx), sx * Math.PI / 2), sx * (PIN.w / 2 + 0.032), -0.12, 0)));
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const x = sx * (PIN.w / 2 - 0.03), z = sz * (L / 2 - 0.1); round.push(log(x, 0, z, x, PIN.y - 0.24 - z * sin, z, 0.055)); }
    // Bark log rails down both sides, rope bound at their ends and middle, and the lockdown bar across their ends.
    for (const sx of [-1, 1]) {
      const x = sx * (PIN.w / 2 + 0.03);
      round.push(tilted(log(x, 0.045, L / 2 - 0.01, x, 0.045, -L / 2 + 0.01, 0.024, "#5a3e24")));
      for (const z of [L / 2 - 0.12, 0, -L / 2 + 0.12]) round.push(tilted(lashing(x, 0.045, z, 0, 0, 1, 0.024)));
    }
    round.push(tilted(log(-PIN.w / 2 - 0.07, 0.05, L / 2 - 0.02, PIN.w / 2 + 0.07, 0.05, L / 2 - 0.02, 0.026, "#5a3e24")));
    // The playfield: dark bark with its grain in long broken streaks, and the paint brushed on it, glowing softly so
    // the coconut stays the brightest thing on it; drawn with u across and v up the slope, as `pinAt` takes them.
    const field = geometry(), OCHRE = "#d9a53a", RED_EARTH = "#b8402e";
    daubPoly(field, [[-0.329, -0.63], [0.329, -0.63], [0.329, 0.63], [-0.329, 0.63]], "#3a2618", 0.07);
    for (const u0 of [-0.2, -0.04, 0.1, 0.24]) {
      for (let v = -0.62 + rand() * 0.05; v < 0.58;) {
        const end = Math.min(0.62, v + 0.08 + rand() * 0.2), pts = [];
        for (let k = 0; k <= 4; k++) { const w = v + (end - v) * k / 4; pts.push([u0 + Math.sin(w * 9 + u0 * 20) * 0.006, w]); }
        daubTaper(field, pts, (t) => 0.012 * Math.sin(Math.PI * (0.1 + 0.8 * t)), "#48301d", 0.07, 0.001);
        v = end + 0.02 + rand() * 0.06;
      }
    }
    for (let v = 0.52; v > -0.4; v -= 0.082) for (const u of [-0.26, 0.26]) daubDot(field, u, v, 0.011, 0.011, OCHRE, 0.08, 0, 0.002, 8);
    for (const [u, v] of [[-0.12, 0.28], [0.12, 0.28], [0, 0.12]]) daubSpiral(field, u, v, 0.068, 0.008, RED_EARTH, 0.3, 0.002);
    brushWord(field, i ? "OOGA" : "BONK", 0, 0.425, 0.08, 0.014, OCHRE, 0.3, 0.003);
    MARK.banana(field, 0, -0.24, 0.24, 0, "#e0a83a", 0.3, 0.002);
    daubHand(field, 0.17, -0.14, 0.17, -0.2, RED_EARTH, 0.3, 0.002);
    const leftHand = mirroredX(daubHand(geometry(), 0.17, -0.14, 0.17, -0.2, RED_EARTH, 0.3, 0.002));
    // A bone down each slope: a shaft with a pair of knuckles at each end.
    for (const [u0, v0, u1, v1] of [[-0.28, -0.41, -0.13, -0.51], [0.22, -0.41, 0.13, -0.51]]) {
      const l = Math.hypot(u1 - u0, v1 - v0), nu = (v0 - v1) / l * 0.009, nv = (u1 - u0) / l * 0.009;
      daubStroke(field, [[u0, v0], [u1, v1]], 0.012, BONE, 0.3, 0.002);
      for (const [u, v] of [[u0, v0], [u1, v1]]) for (const s of [-1, 1]) daubDot(field, u + nu * s, v + nv * s, 0.011, 0.011, BONE, 0.3, 0, 0.003, 8);
    }
    lit.push(tilted(moved(turnedX(merge(field, leftHand), -Math.PI / 2), 0, 0.031, 0)));
    // The bumpers: half a coconut shell turned over, a rim of pale meat round its foot and an ember in its crown.
    for (const [u, v] of [[-0.12, 0.28], [0.12, 0.28], [0, 0.12]]) {
      const p = pinAt(u, v, {}), shell = turn([[0.049, 0.007], [0.051, 0.014], [0.044, 0.026], [0.029, 0.033], [0, 0.036]], 12, "#6b4a26");
      shell.faces.forEach((f, k) => { if (k % 12 % 3 === 0) f.color = streak; });
      parts.push(moved(Art.bumper(), p.x, p.y, p.z));
      round.push(moved(shell, p.x, p.y - 0.004, p.z), moved(turn([[0.053, 0], [0.053, 0.008], [0.047, 0.009]], 12, CREAM), p.x, p.y - 0.004, p.z));
      lit.push(moved(lathe({ profile: [[0.024, 0.031], [0.018, 0.039], [0, 0.042]], segments: 12, color: ["#ff7a2a", "#ffe671", "#ff5a2a"][Math.round((u + 0.12) / 0.12) % 3], emissive: 0.95 }), p.x, p.y - 0.004, p.z));
    }
    round.push(moved(turnedX(turn([[0.011, 0], [0.011, 0.13], [0, 0.13]], 8, "#deb75e"), Math.PI / 2), PIN.w / 2 - 0.04, PIN.y - 0.1, L / 2), moved(nut("husk", 0.03, false, false), PIN.w / 2 - 0.04, PIN.y - 0.1, L / 2 + 0.13));
    for (const sx of [-1, 1]) round.push(moved(button(0.025, BONE, 0), sx * (PIN.w / 2 + 0.06), PIN.y - 0.1, L / 2 - 0.15));
    // The backbox, bark-edged planks down its front edges.
    const back = -L / 2 * Math.cos(PIN.tilt), backY = PIN.y + L / 2 * sin, top = backY + 0.725;
    parts.push(bevelBox({ w: PIN.w + 0.12, h: 0.75, d: 0.16, color: TIMBER_DK, bevel: 0.03, offset: { y: backY + 0.35, z: back } }));
    for (const sx of [-1, 1]) parts.push(bevelBox({ w: 0.09, h: 0.74, d: 0.03, color: i ? TIMBER_LT : TIMBER, bevel: 0.012, offset: { x: sx * 0.335, y: backY + 0.35, z: back + 0.085 } }));
    parts.push(Art.machine(top, back, PIN.w, L));
    // Its face: the title brushed on a charcoal panel between rows of dots, and under it the mask, an oval of pale
    // timber with a heavy brow, dark sockets with an ember in each, a nose and a grin of bone teeth.
    const panel = geometry(), fy = backY + 0.37, fz = back + 0.085, my = fy - 0.115;
    daubPoly(panel, [[-0.28, -0.22], [0.28, -0.22], [0.28, 0.22], [-0.28, 0.22]], "#1e1612", 0.1);
    brushWord(panel, i ? "OOGA" : "BONK", 0, 0.165, 0.065, 0.012, "#e0a83a", 0.3, 0.004);
    brushWord(panel, "BALL", 0, 0.065, 0.095, 0.017, BONE, 0.3, 0.004);
    for (let k = 0; k < 4; k++) for (const sx of [-1, 1]) daubDot(panel, sx * (0.25 - k * 0.04), -0.1 - (k % 2) * 0.02, 0.009, 0.009, "#e0a83a", 0.08, 0, 0.004, 8);
    lit.push(moved(panel, 0, fy, fz));
    const mask = turnedX(lathe({ profile: [[0, 0], [0.07, 0], [0.078, 0.012], [0.07, 0.024], [0, 0.03]], segments: 12, color: TIMBER_LT }), Math.PI / 2);
    for (let k = 1; k < mask.verts.length; k += 3) mask.verts[k] *= 1.25;
    round.push(moved(mask, 0, my, fz));
    parts.push(bevelBox({ w: 0.15, h: 0.03, d: 0.03, color: TIMBER_DK, bevel: 0.01, offset: { y: my + 0.035, z: fz + 0.03 } }));
    parts.push(moved(prism(ccw([[-0.016, -0.02], [0.016, -0.02], [0, 0.018]]), 0.02, TIMBER_DK), 0, my - 0.02, fz + 0.03));
    parts.push(box({ w: 0.09, h: 0.024, d: 0.01, color: "#1a120c", offset: { y: my - 0.058, z: fz + 0.026 } }));
    for (let k = 0; k < 5; k++) parts.push(box({ w: 0.012, h: 0.014, d: 0.01, color: BONE, offset: { x: (k - 2) * 0.017, y: my - 0.052 + (k % 2) * 0.004, z: fz + 0.03 } }));
    for (const sx of [-1, 1]) {
      parts.push(moved(turnedX(lathe({ profile: [[0.021, 0], [0.018, 0.006], [0, 0.008]], segments: 8, color: "#1a120c" }), Math.PI / 2), sx * 0.033, my + 0.008, fz + 0.026));
      lit.push(moved(turnedX(lathe({ profile: [[0.011, 0], [0, 0.004]], segments: 8, color: "#ff8a2a", emissive: 0.8 }), Math.PI / 2), sx * 0.033, my + 0.008, fz + 0.034));
    }
    // The crown's stakes, planted in the backbox's top behind the scoreboard, so its vines stand on something where
    // no board hangs.
    const zs = back - 0.06;
    for (const sx of [-1, 1]) round.push(bamboo(sx * 0.27, top - 0.03, zs, sx * 0.27, 2.31, zs, 0.014, "#deb75e"));
    const body = withJungle(shaded(round, parts), (geo) => {
      for (const sx of [-1, 1]) {
        const x = sx * 0.345, z = back + 0.105, xs = sx * 0.27;
        liana(geo, [[x, top - 0.05, z], [x + sx * 0.01, top - 0.3, z + 0.005], [x, backY + 0.3, z], [x + sx * 0.006, backY + 0.06, z + 0.003]], 0.014, 0.01);
        sprig(geo, x, top - 0.07, z + 0.01, sx * 0.02, -0.8, 0.6, 3, 0.15, rand);
        sprig(geo, x, backY + 0.28, z + 0.01, sx * 0.02, -0.7, 0.7, 2, 0.12, rand);
        liana(geo, [[xs + sx * 0.03, top - 0.02, zs], [xs + sx * 0.026, top + 0.1, zs - 0.006], [xs + sx * 0.03, top + 0.22, zs + 0.004], [xs + sx * 0.025, top + 0.34, zs - 0.006], [xs + sx * 0.028, 2.22, zs], [xs + sx * 0.018, 2.3, zs - 0.004]], 0.014, 0.01);
        sprig(geo, xs + sx * 0.02, 2.3, zs, sx * 0.5, 1, -0.15, 4, 0.24, rand);
      }
    });
    const glass = glassy(tilted(box({ w: PIN.w, h: 0.01, d: PIN.l, color: "#f2e6c8", offset: { y: 0.07 } })), 0.07);
    return { body, lit: unshadowed(merge(...lit)), glass };
  });
  // A bamboo post one metre tall, lashed at its head, on a stone with a few leaves at its foot: stretched under a
  // free-standing scoreboard.
  const boardPost = cached(() => {
    const { withJungle, sprig, bamboo, lashing } = BL.hubModels, rand = mulberry32(5150);
    const stone = lathe({ profile: [[0, 0], [0.15, 0], [0.165, 0.035], [0.13, 0.085], [0.06, 0.115], [0, 0.12]], segments: 9, color: "#6a6158" });
    return withJungle(shaded([bamboo(0, 0.06, 0, 0, 1, 0, 0.035), lashing(0, 0.93, 0, 0, 1, 0, 0.035), stone]), (geo) => {
      sprig(geo, 0.05, 0.1, 0.03, 1, 0.9, 0.6, 3, 0.16, rand);
      sprig(geo, -0.05, 0.1, -0.02, -1, 0.9, -0.4, 2, 0.14, rand);
    });
  });
  // A flipper carved from a bone: pivot at the origin, its shaft reaching `PIN.flip` along +x (the physics' reach)
  // between a pair of knuckles at each end, lying on the playfield the game stands it 0.012 over; and a top lane's
  // ember, cold (0) or glowing (1).
  const pinFlipper = cached(() => shaded([
    turn([[0.011, 0], [0.015, 0.01], [0.011, 0.017], [0, 0.017]], 8, "#dc9c47"),
    turnedZ(turn([[0.008, 0], [0.008, PIN.flip], [0, PIN.flip]], 8, BONE), -Math.PI / 2),
    ...[0, PIN.flip].flatMap((x) => [-1, 1].map((sz) => moved(ball(0.011, BONE, 8), x, 0, sz * 0.008)))
  ]));
  const pinLight = variants((i) => lathe({ profile: [[0.018, 0], [0.018, 0.004], [0, 0.006]], segments: 10, color: i ? "#ffa53a" : "#4a2a16", emissive: i ? 1 : 0.15 }));
  // A mammoth's tooth for the pinball's drop targets: a bone molar standing on the playfield, long along -z (up the
  // slope), its grinding ridges and an ember across the face it turns to the field (+x).
  const pinTooth = cached(() => unshadowed(merge(
    bevelBox({ w: 0.016, h: 0.042, d: 0.058, color: BONE, bevel: 0.005, offset: { y: 0.021 } }),
    ...[-0.018, 0, 0.018].map((z) => box({ w: 0.004, h: 0.032, d: 0.007, color: "#c8b690", offset: { x: 0.009, y: 0.02, z } })),
    moved(turnedZ(lathe({ profile: [[0.008, 0], [0, 0.004]], segments: 8, color: EMBER_GLOW, emissive: 0.9 }), -Math.PI / 2), 0.011, 0.034, 0)
  )));
  const pinRamp = cached(() => {
    const { bamboo } = BL.hubModels, pts = PIN.ramp, n = pts.length, half = PIN.rampHalf, round = [];
    // The point `side` of the channel's middle at point i (-1 or 1 across its run), `lift` over its floor; the mouth
    // flares wider.
    const edge = (i, side, lift) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], tu = b[0] - a[0], tv = b[1] - a[1], l = Math.hypot(tu, tv), w = i ? half : half * 1.7;
      const p = pinAt(pts[i][0] + side * tv / l * w, pts[i][1] - side * tu / l * w, { x: 0, y: 0, z: 0 });
      p.y += pts[i][2] + lift;
      return p;
    };
    for (const side of [-1, 1]) {
      const P = pts.map((_, i) => edge(i, side, 0.016));
      round.push(BL.models.tube({ path: (t) => { const f = t * (n - 1), i = Math.min(n - 2, Math.floor(f)), k = f - i, a = P[i], b = P[i + 1]; return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }; },
        radius: () => 0.0055, rings: (n - 1) * 3, segments: 6, colorFn: () => BONE }));
    }
    for (let i = 1; i < n - 1; i++) {
      const a = edge(i, -1, 0.004), b = edge(i, 1, 0.004), len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      round.push(along(turn([[0, 0], [0.004, 0], [0.004, len], [0, len]], 6, BONE), a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z));
      if (pts[i][2] > 0.03 && i % 2 === 0) { const f = pinAt(pts[i][0], pts[i][1], { x: 0, y: 0, z: 0 }); round.push(bamboo(f.x, f.y, f.z, f.x, f.y + pts[i][2], f.z, 0.006, "#deb75e")); }
    }
    for (const side of [-1, 1]) { const p = edge(0, side, 0); round.push(moved(boneTusk(0.085, 0.008, 1.3), p.x, p.y, p.z)); }
    return shaded(round);
  });
  const airHockey = cached(() => {
    const { withJungle, garland, sagPoints, sprig, lashing, log, rock } = BL.hubModels;
    const { w, d, y } = HOCKEY, parts = [], round = [], rand = mulberry32(5200);
    // The ice: a thick slab cut to a chipped outline (a boxy round, its facets each their own length) wide enough to
    // hold the whole play in its corners and lie a little past the stone under it, so its pale sides show under the
    // rails; a deep blue top over pale sides that catch the light, barely glowing.
    const chip = mulberry32(5202), outline = [];
    for (let a = 0; a < Math.PI * 2 - 0.15; a += (0.7 + chip() * 0.6) / 22 * Math.PI * 2) {
      const c = Math.cos(a), s = Math.sin(a);
      outline.push([Math.sign(c) * Math.abs(c) ** (1 / 3) * (w / 2 + 0.1), Math.sign(s) * Math.abs(s) ** (1 / 3) * (d / 2 + 0.09)]);
    }
    const ice = prism(outline, 0.16, "#88bccd", 0.04);
    ice.faces[outline.length].color = hexToRgb("#11304b");
    parts.push(moved(turnedX(ice, -Math.PI / 2), 0, y - 0.08, 0));
    parts.push(bevelBox({ w: w + 0.16, h: 0.17, d: d + 0.16, color: "#6b625a", bevel: 0.06, offset: { y: y - 0.195 } }));
    // Recessed air holes under the painted markings. Keep the ice much darker
    // than the puck even where the light from the hall hits it.
    const lines = geometry(), frost = geometry();
    const stroke = (geo, x0, z0, x1, z1, t, color, emissive) => {
      const l = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / l * t / 2, uz = (z1 - z0) / l * t / 2;
      face(geo, [[x0 - ux - uz, z0 - uz + ux], [x1 + ux - uz, z1 + uz + ux], [x1 + ux + uz, z1 + uz - ux], [x0 - ux + uz, z0 - uz - ux]].map(([px, pz]) => pushVert(geo, px, y + 0.003, pz)), hexToRgb(color), { emissive });
    };
    const curve = (geo, n, at, t, color, emissive) => { for (let k = 0; k < n; k++) stroke(geo, ...at(k / n), ...at((k + 1) / n), t, color, emissive); };
    for (let i = -13; i <= 13; i++) for (let j = -6; j <= 6; j++) {
      const x = i * 0.078, z = j * 0.078;
      if (Math.abs(x) < 0.3 || Math.abs(x) > 0.76 && Math.abs(z) < 0.31) continue;
      stroke(frost, x - 0.001, z, x + 0.001, z, 0.009, "#07182d", 0.05);
    }
    const paint = "#51849b";
    curve(lines, 48, t => [Math.cos(t * Math.PI * 2) * 0.253, Math.sin(t * Math.PI * 2) * 0.253], 0.009, paint, 0.1);
    curve(lines, 44, t => [Math.cos(t * 12.6) * (0.017 + t * 0.151), Math.sin(t * 12.6) * (0.017 + t * 0.151)], 0.016, "#34617a", 0.06);
    for (const s of [-1, 1]) {
      const color = s < 0 ? "#27dfdf" : "#ff6857";
      stroke(lines, 0, s * 0.265, 0, s * (d / 2 - 0.01), 0.012, paint, 0.1);
      curve(lines, 28, t => [s * (w / 2 - Math.cos((t - 0.5) * Math.PI) * 0.265), Math.sin((t - 0.5) * Math.PI) * 0.265], 0.009, color, 0.25);
      for (const e of [-1, 1]) {
        stroke(lines, s * (w / 2 - 0.016), e * 0.195, s * (w / 2 - 0.016), e * 0.51, 0.01, color, 0.28);
        stroke(lines, s * 0.56, e * 0.39, s * 0.56, e * 0.54, 0.008, paint, 0.14);
        // Repeating strips of coloured glass let the two players identify their ends at a glance.
        for (let k = 0; k < 5; k++) parts.push(glowing(box({ w: 0.145, h: 0.01, d: 0.017,
          offset: { x: s * (0.12 + k * 0.19), y: y + 0.081, z: e * (d / 2 + 0.045) }, color }), 0.47));
      }
    }
    parts.push(frost, Art.rink(HOCKEY));
    // Bark log rails, the long ones running past the corners where rope lashes them, the end ones stopping at the goal
    // slots.
    for (const sz of [-1, 1]) round.push(log(-w / 2 - 0.1, y + 0.03, sz * (d / 2 + 0.045), w / 2 + 0.1, y + 0.03, sz * (d / 2 + 0.045), 0.05, "#5a3e24"));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) round.push(log(sx * (w / 2 + 0.045), y + 0.03, sz * (d / 2 - 0.005), sx * (w / 2 + 0.045), y + 0.03, sz * 0.19, 0.045, "#5a3e24"), lashing(sx * (w / 2 + 0.03), y + 0.03, sz * (d / 2 + 0.045), 1, 0, 0, 0.052));
      parts.push(box({ w: 0.08, h: 0.05, d: 0.38, color: "#140e0a", offset: { x: sx * (w / 2 + 0.045), y: y + 0.005 } }));
    }
    // The dolmen's two boulders, the island's own rocks, their moss hidden under the slab and the small stone of each
    // leaning out toward its end.
    for (const sx of [-1, 1]) round.push(moved(turnedY(scaled(rock(0), 0.75), sx > 0 ? 0 : Math.PI), sx * 0.6, 0, 0));
    const body = withJungle(shaded(round, parts), (geo) => {
      for (const sz of [-1, 1]) garland(geo, [[-w / 2 - 0.02, y - 0.17, sz * (d / 2 + 0.085)], [w / 2 + 0.02, y - 0.17, sz * (d / 2 + 0.085)]], { r: 0.02, color: SHAG[1], every: 0.09, size: 0.2, droop: 0.9, out: [0, 0, sz], rand, tones: SHAG });
      garland(geo, sagPoints(w / 2 + 0.085, y - 0.2, -d / 2 + 0.05, w / 2 + 0.085, y - 0.2, d / 2 - 0.05, 0.1, 8), { r: 0.016, every: 0.2, size: 0.11, droop: 0.95, out: [1, 0, 0], rand });
      for (const sz of [-1, 1]) sprig(geo, w / 2 + 0.045, y + 0.09, sz * (d / 2 + 0.045), 0, 1, -sz * 0.3, 3, 0.13, rand);
    });
    return { body, lit: unshadowed(lines) };
  });
  // The same dark stone mallet carries either end's enamel ring and matching grip.
  // The puck alone has a solid gold face, with a dark outline for crossing the paint.
  const hockeyPieces = cached(() => {
    // One deck per occupied end. Only the vertical scale changes with the
    // player. Keep the planks, step, corner straps and tread fixed in plan.
    const platform = [
      bevelBox({ w: 1.92, h: 0.81, d: 0.91, bevel: 0.045, color: "#593025", offset: { y: 0.405 } }),
      bevelBox({ w: 2, h: 0.13, d: 0.99, bevel: 0.035, color: "#352028", offset: { y: 0.065 } }),
      bevelBox({ w: 2, h: 0.1, d: 1, bevel: 0.022, color: "#d19550", offset: { y: 0.83 } }),
      bevelBox({ w: 1.54, h: 0.44, d: 0.24, bevel: 0.032, color: "#784331", offset: { y: 0.22, z: 0.56 } }),
      bevelBox({ w: 1.6, h: 0.08, d: 0.25, bevel: 0.014, color: "#bc8046", offset: { y: 0.46, z: 0.56 } })
    ];
    for (let i = -2; i <= 2; i++) platform.push(bevelBox({ w: 1.98, h: 0.12, d: 0.194, bevel: 0.018,
      color: i % 2 ? "#99593b" : "#ae6c40", offset: { y: 0.94, z: i * 0.198 } }));
    for (const s of [-1, 1]) for (const e of [-1, 1]) {
      platform.push(bevelBox({ w: 0.13, h: 0.7, d: 0.14, bevel: 0.015, color: "#a96532",
        offset: { x: s * 0.898, y: 0.47, z: e * 0.39 } }));
      platform.push(moved(turnedZ(box({ w: 0.24, h: 0.05, d: 0.03, color: "#edb75c" }), e * 0.75), s * 0.53, 0.6, 0.463));
    }
    const cap = color => merge(turn([[0.069, 0.03], [0.065, 0.036], [0.048, 0.041], [0.047, 0.038]], 24, color, 0.55),
      turn([[0.032, 0.11], [0.03, 0.12], [0, 0.123]], 16, color, 0.48));
    return {
      near: cap("#21ebe2"), far: cap("#ff5148"),
      platform: merge(...platform),
      bank: merge(box({ w: 0.043, h: 0.006, d: 0.48, color: "#091725" }),
        ...[-2, -1, 0, 1, 2].map(i => glowing(box({ w: 0.035 - 0.006 * Math.abs(i), h: 0.009, d: 0.068,
          offset: { y: 0.005, z: i * 0.095 }, color: i ? "#ff9937" : "#fff4b2" }), 0.8))),
      puck: merge(turn([[0, 0], [0.05, 0], [0.05, 0.018], [0.043, 0.022]], 20, "#080f22"),
        turn([[0.043, 0.022], [0.039, 0.025], [0.026, 0.026]], 20, "#ff9a12", 0.65),
        turn([[0.026, 0.026], [0, 0.027]], 20, "#ffdf58", 0.95)),
      trail: turn([[0.028, 0], [0, 0.001]], 12, "#ed9d3a", 0.27),
      target: turn([[0.101, 0], [0.085, 0.001]], 24, "#50ff94", 0.8),
      mallet: shaded([
        turn([[0, 0], [0.07, 0], [0.073, 0.018], [0.069, 0.03], [0.034, 0.044]], 24, "#061226"),
        turn([[0.034, 0.044], [0.031, 0.05], [0.031, 0.058], [0.027, 0.062]], 12, "#c9a36a"),
        turn([[0.027, 0.062], [0.024, 0.09], [0.036, 0.1], [0.032, 0.11], [0, 0.11]], 16, "#142237")
      ])
    };
  });
  // The doorway's two boxes, facing +z, carved by the Oogas. 0 the token changer: a tiki totem painted with red-earth
  // bands and a handprint on each side, its head a wider block with a heavy brow over two deep sockets where the fire
  // inside glows, a nose, and a grin of bone teeth round COCONUTS brushed in chalk; carved chevrons in red earth and
  // ochre down its front, a bill slot with a bone lip under its chin, a coconut-shell cup of tokens, and a fan of
  // feathers standing behind its head. 1 the ticket muncher: a big rounded boulder of a gorilla head on a squat bark
  // stump, its roots gripping the floor, between two bamboo canes, a heavy brow over the fire glowing in its eyes, two nostrils, and its mouth
  // gaping wide in thick stone lips, bone teeth top and bottom round MUNCH brushed on the dark it eats tickets into;
  // a fan of feathers behind its crown with a banana on top. `FEATHERS` are the machines' feathers, [light, dark] rgb:
  // bone, red and ochre; the staff's (`FEATHER_TONES`) and the bunting's (`BUNTING`) are tones of their own.
  const FEATHERS = [["#efe6d2", "#b8ac94"], ["#c0402a", "#7a2618"], ["#e0a83a", "#9a6a1e"]].map((p) => p.map(hexToRgb));
  const MUNCHER_ROCK = ["#7a716a", "#8b837b", "#9a9088", "#aaa198"].map(hexToRgb);
  const MUNCHER_BROW = ["#5d5650", "#6b625a", "#7a716a", "#8b837b"].map(hexToRgb);
  const changer = variants((i) => {
    const { withJungle, pointedLeaf, bamboo, puff, log } = BL.hubModels, parts = [], round = [], lit = [], ember =(r) => glowing(moved(turnedX(lathe({ profile: [[r, 0], [0, r * 0.45]], segments: 8, color: "#ff8a2a" }), Math.PI / 2), 0, 0, 0), 1);
    const socket = (r) => moved(turnedX(lathe({ profile: [[r, 0], [r * 0.9, r * 0.3], [0, r * 0.35]], segments: 12, color: "#1a120c" }), Math.PI / 2), 0, 0, 0);
    let top = 1.72;
    if (i) {
      // The mouth: an oval of lips, the dark inside just proud of them, the teeth pointing in from its rim.
      const M = { y: 1.2, z: 0.29 };
      round.push(log(0, 0, 0.02, 0, 0.9, 0.02, 0.3, STUMP.bark));
      for (const a of [-1.5, -0.5, 0.5, 1.5]) round.push(log(Math.sin(a) * 0.2, 0.22, 0.02 + Math.cos(a) * 0.2, Math.sin(a) * 0.38, 0.02, 0.02 + Math.cos(a) * 0.3, 0.07, STUMP.bark));
      parts.push(moved(prism(oval(0.25, 0.15), 0.1, "#6b625a"), 0, M.y, M.z), moved(prism(oval(0.21, 0.115), 0.02, "#140c08"), 0, M.y, M.z + 0.045));
      parts.push(brushWord(geometry(), "MUNCH", 0, M.y, 0.075, 0.013, EARTH_CHALK, 0.35, M.z + 0.056));
      for (let k = 0; k < 5; k++) {
        const x = (k - 2) * 0.065, y = 0.115 * Math.sqrt(1 - (x / 0.21) ** 2) - 0.004;
        parts.push(moved(prism(ccw([[x - 0.02, y], [x + 0.02, y], [x, y - 0.034]]), 0.012, BONE), 0, M.y, M.z + 0.058));
        if (k < 4) { const xb = (k - 1.5) * 0.07, yb = -0.115 * Math.sqrt(1 - (xb / 0.21) ** 2) + 0.004; parts.push(moved(prism(ccw([[xb - 0.02, yb], [xb + 0.02, yb], [xb, yb + 0.03]]), 0.012, BONE), 0, M.y, M.z + 0.058)); }
      }
      for (const sx of [-1, 1]) {
        parts.push(moved(socket(0.06), sx * 0.12, 1.4, 0.28), moved(socket(0.018), sx * 0.045, 1.33, 0.315));
        lit.push(moved(ember(0.03), sx * 0.12, 1.4, 0.302));
        round.push(bamboo(sx * 0.4, 0, 0.27, sx * 0.4, 1.8, 0.27, 0.05));
      }
      parts.push(moved(turnedZ(scaled(BL.models.bananaGeometry(), 0.8), 0.3), 0.05, 1.74, 0.05));
    } else {
      parts.push(bevelBox({ w: 0.8, h: 1.75, d: 0.55, color: "#7a4a26", bevel: 0.05, offset: { y: 0.875 } }));
      parts.push(box({ w: 0.66, h: 0.3, d: 0.02, color: TIMBER_DK, offset: { y: 1.48, z: 0.28 } }));
      parts.push(brushWord(geometry(), "COCONUTS", 0, 1.48, 0.09, 0.017, EARTH_CHALK, 0.35, 0.292));
      for (const y of [1.66, 1.3]) for (let k = 0; k < 9; k++) parts.push(bevelBox({ w: 0.055, h: 0.05, d: 0.03, color: BONE, bevel: 0.012, offset: { x: (k - 4) * 0.074, y, z: 0.285 } }));
      // The head, a wider block on top: its brow, the sockets with the fire in them, and the nose. The grin is the
      // painted panel.
      parts.push(bevelBox({ w: 0.9, h: 0.5, d: 0.62, color: "#9d5633", bevel: 0.06, offset: { y: 2 } }), bevelBox({ w: 0.84, h: 0.09, d: 0.1, color: TIMBER_DK, bevel: 0.025, offset: { y: 2.16, z: 0.31 } }));
      for (const sx of [-1, 1]) parts.push(moved(turnedX(lathe({ profile: [[0.1, 0], [0.09, 0.03], [0, 0.035]], segments: 12, color: "#1a120c" }), Math.PI / 2), sx * 0.2, 2, 0.31)), lit.push(moved(ember(0.045), sx * 0.2, 2, 0.346));
      parts.push(moved(prism(ccw([[-0.08, -0.05], [0.08, -0.05], [0, 0.12]]), 0.08, TIMBER_DK), 0, 1.86, 0.3));
      [0.2, 0.36, 0.86].forEach((y, k) => parts.push(moved(prism(ccw([[-0.2, 0.06], [0, -0.06], [0.2, 0.06]]), 0.02, k % 2 ? "#e0a83a" : "#b8402e"), 0, y, 0.28)));
      for (const y of [0.1, 0.62]) parts.push(box({ w: 0.81, h: 0.05, d: 0.56, color: "#b8402e", offset: { y } }));
      for (const sx of [-1, 1]) parts.push(moved(turnedY(daubHand(geometry(), 0, -0.11, 0.25, 0, "#c0502e", 0.2, 0.004), sx * Math.PI / 2), sx * 0.4, 0.95, 0));
      parts.push(box({ w: 0.36, h: 0.06, d: 0.03, color: "#1a120c", offset: { y: 1.05, z: 0.285 } }), box({ w: 0.38, h: 0.02, d: 0.04, color: BONE, offset: { y: 1.02, z: 0.29 } }));
      parts.push(moved(lathe({ profile: [[0.14, 0], [0.16, 0.1], [0.15, 0.11], [0, 0.03]], segments: 12, color: "#6b4a26" }), 0, 0.55, 0.36));
      for (let k = 0; k < 5; k++) parts.push(moved(lathe({ profile: [[0.03, 0], [0.03, 0.008], [0, 0.008]], segments: 8, color: "#ffdb72" }), (k - 2) * 0.035, 0.6 + (k % 2) * 0.01, 0.36 + (k % 3 - 1) * 0.03));
      top = 2.25;
    }
    parts.push(Art.exchange(i));
    // The muncher's boulder head and its brow, and the feathers, fanned in a plane behind the head's crown.
    const body = withJungle(shaded(round, parts), (g) => {
      if (i) {
        const rock = mulberry32(3301);
        puff(g, 0, 1.28, 0.02, 0.42, 0.44, 0.3, MUNCHER_ROCK, rock, 5, 10);
        puff(g, 0, 1.5, 0.2, 0.3, 0.07, 0.12, MUNCHER_BROW, rock, 4, 8);
      }
      for (let k = 0; k < 5; k++) {
        const a = (k - 2) * 0.32, ax = Math.sin(a), ay = Math.cos(a), [light, dark] = FEATHERS[(k + i) % 3];
        pointedLeaf(g, ax * 0.06, top - 0.03, -0.12, ax, ay, 0, ay * 0.35, -ax * 0.35, 0, 0, 0, 1, k === 2 ? 0.58 : 0.48, light, dark);
      }
    });
    return { body, lit: unshadowed(merge(...lit)) };
  });
  // The prize queue's ropes, from `LAYOUT.ropes`: bamboo posts on stone feet, each topped with a coconut, and a rope
  // of two vines twisted together sagging between them, a pair of leaves hanging from each span. Folded into the same
  // geometry, the hall's stores (`LAYOUT.stores`): a pile of firewood, three bundles of seven logs each lashed with
  // two ropes, two side by side and one in the groove over them, their ends ragged; and a woven basket heaped with
  // husk coconuts, its sides in a twill of two close straws under a rolled rim.
  const WOOD_R = 0.059;
  const BUNDLE_R = WOOD_R * 3;
  const BILLET = ["#e0c08a", "#9a6a3a"].map(hexToRgb);
  // A billet of firewood `len` long up +y, radius r: bark in streaks of `bark` and a shade darker, and at each end pale
  // end grain inside a darker ring. About sixty triangles; the hub's `log` is too fine for a pile of them.
  const billet = (len, r, bark) => {
    const geo = lathe({ profile: [[0, 0], [r * 0.7, 0], [r, r * 0.25], [r, len - r * 0.25], [r * 0.7, len], [0, len]], segments: 8, color: "#000000" });
    const tones = [hexToRgb(bark), hexToRgb(tint(bark, 0.8))];
    geo.faces.forEach((f, k) => { const p = Math.floor(k / 8); f.color = p === 0 || p === 4 ? BILLET[0] : p === 2 ? tones[k % 2] : BILLET[1]; });
    return geo;
  };
  const ropes = BL.models.cachedSteps(function* (slice = null) {
    const { withJungle, liana, sprig, bamboo } = BL.hubModels, round = [], leaf = mulberry32(33), wood = mulberry32(35);
    for (const [x0, z0, x1, z1] of LAYOUT.ropes) { for (const t of [0, 0.5, 1]) {
      const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      round.push(moved(torus(0.082, 0.014, "#ebb35c", 0, 8, 4),x,0.862,z),
        beam(x,0.81,z,x,0.48,z,0.018,ROPE),moved(turnedZ(box({ w:0.094,h:0.094,d:0.055,color:EARTH_RED }),0.78),x,0.51,z-0.046));
      round.push(moved(turn([[0.14, 0], [0.14, 0.03], [0.1, 0.07], [0, 0.075]], 12, "#6a625a"), x, 0, z), bamboo(x, 0.05, z, x, 0.9, z, 0.035), moved(nut("husk", 0.065), x, 0.95, z));
    } }
    const straw = ["#d98645", "#a25432", "#f4ad51"].map(hexToRgb);
    for (const [x, y, z, t, kind] of LAYOUT.stores) { yield* pause(slice);
      const local = [];
      if (kind === "wood") for (const [bz, by] of [[-BUNDLE_R, BUNDLE_R], [BUNDLE_R, BUNDLE_R], [0, 0.44]]) {
        for (let k = 0; k < 7; k++) {
          const a = -Math.PI / 2 + k * Math.PI / 3, d = k ? WOOD_R * 2 : 0, ly = by + Math.sin(a) * d, lz = bz + Math.cos(a) * d, jut = (wood() - 0.5) * 0.08;
          local.push(along(billet(0.68 + (wood() - 0.5) * 0.04, WOOD_R * (0.94 + wood() * 0.1), k % 3 ? "#723733" : "#5a3e24"), -0.34 + jut, ly, lz, 1, 0, 0));
        }
        for (const lx of [-0.2, 0.2]) { local.push(moved(turnedZ(torus(BUNDLE_R + 0.004, 0.014, ROPE, 0, 10, 3), Math.PI / 2), lx, by, bz)); }
      } else {
        const basket = lathe({ profile: [[0, 0], [0.2, 0], [0.24, 0.03], [0.265, 0.12], [0.28, 0.25], [0.285, 0.38], [0.305, 0.4], [0.285, 0.42], [0.26, 0.4], [0, 0.35]], segments: 16, color: "#000000" });
        basket.faces.forEach((f, k) => { const p = Math.floor(k / 16); f.color = straw[p > 1 && p < 6 ? ((p + k) % 4 < 2 ? 0 : 1) : p < 8 ? 2 : 1]; });
        local.push(basket);
        for (let k = 0; k < 7; k++) {
          const a = k * 1.26, r = k < 5 ? 0.15 : 0.06, up = k < 5 ? 0.4 : 0.52;
          local.push(moved(turnedX(turnedY(nut("husk", 0.095), a * 2.3), (wood() - 0.5) * 0.8), Math.sin(a) * r, up, Math.cos(a) * r));
        }
      }
      Art.stores(local, kind);
      for (const part of local) { round.push(moved(turnedY(part, t), x, y, z)); }
    }
    return withJungle(shaded(round), (g) => {
      for (const [x0, z0, x1, z1] of LAYOUT.ropes) {
        const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, n = 16;
        for (const phase of [0, Math.PI]) {
          const pts = [];
          for (let k = 0; k <= n; k++) {
            const t = k / n, a = t * len / 0.35 * Math.PI * 2 + phase, y = 0.84 - Math.sin((t * 2 % 1) * Math.PI) * 0.12;
            pts.push([x0 + (x1 - x0) * t + uz * Math.cos(a) * 0.014, y + Math.sin(a) * 0.014, z0 + (z1 - z0) * t - ux * Math.cos(a) * 0.014]);
          }
          liana(g, pts, 0.016, 0.016, phase ? "#f6af4e" : "#358b74");
        }
        for (const t of [0.25, 0.75]) sprig(g, x0 + (x1 - x0) * t, 0.72, z0 + (z1 - z0) * t, 0, -1, 0, 2, 0.2, leaf);
      }
    });
  });
  const RIDE_R = 0.66;
  const ride = variants((i) => {
    const { withJungle, sprig, garland, bamboo, lashing, log, liana } = BL.hubModels, stone = !i, round = [], flat = [], leaf = mulberry32(140 + i), mix = mulberry32(150 + i), R = RIDE_R;
    const side = turn([[R - 0.02, 0], [R, 0.03], [R, 0.22], [R - 0.04, 0.26]], 28, "#000000"), grain = ["#6a625a", "#723733", "#522635", "#634227"][i], rock = ["#6a625a", "#5d5650", "#7a716a"].map(hexToRgb);
    side.faces.forEach((f, k) => { f.color = stone ? rock[Math.floor(mix() * 3)] : hexToRgb(k % 3 ? grain : "#43301c"); });
    round.push(side);
    const band = (R - 0.04) / 3;
    for (let k = 0; k < 3; k++) round.push(lathe({ profile: [[R - 0.04 - k * band, 0.26], [k < 2 ? R - 0.04 - (k + 1) * band : 0, 0.26]], segments: 28, color: stone ? ["#7a7068", "#8a8078", "#7a7068"][k] : k % 2 ? "#d8b070" : "#c89a5a" }));
    round.push(moved(torus(R + 0.005, 0.025, "#c9a36a", 0, 28, 5), 0, 0.17, 0));
    round.push(bamboo(0, 0.26, 0, 0, RIDE_Y - 0.02, 0, 0.1), lashing(0, RIDE_Y - 0.08, 0, 0, 1, 0, 0.1));
    // The coin post at (`PX`, `PZ`), its plate's face at `PF`.
    const PX = 0.56, PZ = 0.05, PF = PZ + 0.075 + 0.03;
    round.push(bamboo(PX, 0.26, PZ, PX, 1.16, PZ, 0.075), moved(nut("husk", 0.07), PX, 1.2, PZ));
    for (const y of [0.5, 0.78]) round.push(lashing(PX, y, PZ, 0, 1, 0, 0.075));
    for (const sx of [-1, 1]) round.push(moved(turnedX(lathe({ profile: [[0.022, 0], [0, 0.008]], segments: 8, color: "#1c1410" }), Math.PI / 2), PX + sx * 0.034, 1.0, PF - 0.002));
    flat.push(bevelBox({ w: 0.16, h: 0.27, d: 0.03, color: TIMBER, bevel: 0.01, offset: { x: PX, y: 0.97, z: PF - 0.015 } }), bevelBox({ w: 0.14, h: 0.028, d: 0.03, color: TIMBER_DK, bevel: 0.01, offset: { x: PX, y: 1.045, z: PF } }));
    flat.push(moved(prism(ccw([[-0.018, -0.028], [0.018, -0.028], [0, 0.028]]), 0.026, TIMBER_DK), PX, 0.955, PF + 0.004));
    flat.push(box({ w: 0.085, h: 0.02, d: 0.02, color: "#1c1410", offset: { x: PX, y: 0.9, z: PF + 0.001 } }), box({ w: 0.15, h: 0.026, d: 0.02, color: "#b8402e", offset: { x: PX, y: 0.86, z: PF } }));
    flat.push(Art.turntable(R));
    // Each starting mount has its own platform. Visiting mounts swap onto the same spring.
    if (i < LAYOUT.rides.length) {
      round.push(lathe({ profile: [[1.22, MAT_Y], [1.19, 0.025], [R - 0.01, 0.025]], segments: 48, color: ["#60302b", "#204548", "#463257"][i] }),
        moved(torus(1.19, 0.021, "#e9b564", 0.22, 48, 5), 0, 0.028, 0),
        moved(torus(0.79, 0.018, "#f1c676", 0.2, 36, 5), 0, 0.028, 0));
      for (let j = 0; j < 32; j++) {
        const a = j * Math.PI / 16;
        flat.push(turnedY(box({ w: 0.035, h: 0.01, d: 0.1, color: "#f7d99b", offset: { y: 0.031, z: 1.1 } }), a));
        if (!(j % 2)) flat.push(turnedY(moved(turnedY(box({ w: 0.15, h: 0.014, d: 0.15,
          color: j % 4 ? "#d66338" : "#38bbad", emissive: 0.28 }), Math.PI / 4), 0, 0.031, 0.935), a));
      }
    }
    const base = withJungle(shaded(round, flat), (g) => { for (const sx of [-1, 1]) sprig(g, sx * 0.16, 0.26, 0.48, sx * 0.35, 1.2, 0.5, 3, 0.2, leaf); }), br = [], bf = [];
    const egg = (r, l, color) => turnedX(turn(Array.from({ length: 9 }, (_, k) => [Math.sin(k / 8 * Math.PI) * r, -l / 2 + k / 8 * l]), 16, color), Math.PI / 2);
    // A hide blanket `w` by `len` thrown over the back of an egg `r` round and `l` long lying along z with its middle
    // at (0, y, 0): laid on at `z` and drawn down onto the egg a finger's breadth off it, a leather seat on top.
    const blanket = (w, len, r, l, y, z, kind) => {
      const geo = moved(turnedX(hide(w, len, kind, 160 + i, { wrap: r }), -Math.PI / 2), 0, 0, z), v = geo.verts;
      for (let k = 0; k < v.length; k += 3) {
        const dx = v[k], dy = v[k + 1] + r, d = Math.hypot(dx, dy) || 1, R = r * Math.cos(Math.PI * Math.min(0.45, Math.abs(v[k + 2]) / l)) + 0.012 + d - r;
        v[k] = dx / d * R; v[k + 1] = y + dy / d * R;
      }
      br.push(geo, moved(turn([[0.12, -0.05], [0.16, 0.03], [0.14, 0.07], [0, 0.07]], 12, "#6b4a26"), 0, y + r, z));
    };
    // Bone reins: a bone handlebar at `bar`, `span` wide, and a thin bone rod from each end to the mouth at `mouth`.
    const reins = (bar, span, mouth) => {
      br.push(moved(boneBar(span, 0.02), ...bar));
      for (const sx of [-1, 1]) bf.push(beam(sx * span / 2 * 0.8, bar[1], bar[2], sx * mouth[0], mouth[1], mouth[2], 0.016, BONE));
    };
    // A round limb from a to b, `r0` thick at a and `r1` at b, its ends rounded.
    const Q = [[0, 1], [0.5, 0.87], [0.87, 0.5], [1, 0]];
    const limb = (a, b, r0, r1, color) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
      return along(turn([...Q.map(([s, t]) => [r0 * s, -r0 * t]), ...Q.slice().reverse().map(([s, t]) => [r1 * s, len + r1 * t])], 10, color), a[0], a[1], a[2], dx, dy, dz);
    };
    // A big friendly eye at (x, y, z) looking along (nx, nz): its white `r` round, a dark pupil and a glint.
    const eye = (x, y, z, r, nx, nz) => br.push(moved(ball(r, "#fff3d2", 10), x, y, z), moved(ball(r * 0.6, "#1c1410", 8), x + nx * r * 0.62, y, z + nz * r * 0.62),
      moved(ball(r * 0.2, "#ffffff", 6), x + nx * r * 0.95 + nz * r * 0.2, y + r * 0.3, z + nz * r * 0.95 - nx * r * 0.2));
    // A dark line through `pts`, `w` thick: a mouth.
    const mouth = (pts, w) => { for (let k = 1; k < pts.length; k++) bf.push(beam(...pts[k - 1], ...pts[k], w, "#1c1410")); };
    // A smile round the front of a snout, an egg along x at (0, y, z), `r` round and `half` to each end: `drop` radians
    // under its middle at the centre, rising to the corners.
    const smile = (y, z, r, half, drop, w) => mouth(Array.from({ length: 9 }, (_, k) => {
      const x = (k / 4 - 1) * half * 0.75, rx = r * Math.sqrt(1 - (x / half) ** 2) + w * 0.3, a = drop * (1 - 0.6 * Math.abs(k / 4 - 1));
      return [x, y - rx * Math.sin(a), z + rx * Math.cos(a)];
    }), w);
    let grow = null;
    if (!i) {
      // The silverback on its knuckles: a charcoal body under a great hump of shoulders, the saddle of silver fur on
      // its back behind the hide, long arms planted on their knuckles, short bent legs on flat feet, and a big
      // friendly face: a leathery mask under a heavy brow and a tall crest, round eyes, a broad nose and a wide smile
      // on a pale muzzle, small ears.
      const fur = "#564b46", skin = "#6e5a4f", brow = "#3e322c", silver = ["#c4beb4", "#aaa39a"].map(hexToRgb), torso = egg(0.35, 1.0, fur);
      torso.faces.forEach((f, k) => { const p = Math.floor(k / 16), s = k % 16; if (p <= 3 && s >= 9) f.color = silver[(p + s) % 2]; });
      br.push(moved(torso, 0, 0.42, 0), moved(ball(0.3, fur, 14), 0, 0.6, 0.28), moved(turnedY(egg(0.2, 0.76, fur), Math.PI / 2), 0, 0.64, 0.34));
      for (const sx of [-1, 1]) {
        br.push(limb([sx * 0.3, 0.62, 0.36], [sx * 0.37, 0.3, 0.5], 0.13, 0.1, fur), limb([sx * 0.37, 0.3, 0.5], [sx * 0.36, 0.06, 0.53], 0.1, 0.09, fur));
        br.push(moved(turn([[0, -0.06], [0.08, -0.055], [0.105, -0.01], [0.09, 0.04], [0, 0.065]], 10, fur), sx * 0.36, 0.04, 0.55));
        for (const dx of [-0.05, 0, 0.05]) br.push(moved(ball(0.03, skin, 6), sx * 0.36 + dx, -0.005, 0.63));
        br.push(moved(ball(0.17, fur, 12), sx * 0.2, 0.3, -0.36), limb([sx * 0.24, 0.24, -0.34], [sx * 0.26, 0.04, -0.28], 0.1, 0.08, fur), moved(egg(0.065, 0.22, skin), sx * 0.26, 0.01, -0.24));
        eye(sx * 0.078, 0.9, 0.83, 0.058, sx * 0.3, 0.95);
        br.push(moved(ball(0.05, skin, 8), sx * 0.235, 0.87, 0.58), moved(ball(0.024, "#1c1410", 6), sx * 0.032, 0.826, 0.905));
        br.push(limb([sx * 0.15, 0.95, 0.8], [0, 0.965, 0.84], 0.045, 0.05, brow));
      }
      br.push(moved(ball(0.24, fur, 16), 0, 0.86, 0.6), moved(turnedX(turn([[0.14, 0], [0.12, 0.09], [0.06, 0.18], [0, 0.22]], 12, fur), -0.35), 0, 1.0, 0.52));
      br.push(moved(turnedX(turn([[0.18, 0], [0.17, 0.07], [0.12, 0.12], [0, 0.14]], 16, skin), Math.PI / 2), 0, 0.84, 0.72));
      br.push(moved(turnedY(egg(0.1, 0.32, "#a08876"), Math.PI / 2), 0, 0.75, 0.8), moved(ball(0.065, skin, 10), 0, 0.84, 0.845));
      smile(0.75, 0.8, 0.1, 0.16, 0.32, 0.014);
      blanket(0.62, 0.4, 0.35, 1.0, 0.42, -0.14, "leopard");
      br.push(moved(boneBar(0.5, 0.02), 0, 0.93, 0.25));
    } else if (i === 2) {
      // The triceratops, green and friendly: a round body over a pale belly, ochre and red earth daubed across its
      // back, stubby legs with bone toenails and a short tail tipped ochre; a big head with a hooked beak, a short horn
      // on its nose and two long bone horns over its big round eyes, a smile along each side of the beak, and the
      // orange frill fanned up behind, rimmed with ochre knobs and dotted with red earth. Bone reins run round the
      // frill from the handlebar across its back.
      const skin = "#5f8c46", torso = egg(0.37, 1.05, skin), tail = turn([[0.15, 0], [0.1, 0.25], [0.04, 0.42], [0, 0.45]], 10, skin), [ochre, red] = [EARTH_OCHRE, EARTH_RED].map(hexToRgb);
      torso.faces.forEach((f, k) => { const p = Math.floor(k / 16), s = k % 16; if (s >= 9 && s <= 14 && (p === 1 || p === 5)) f.color = p === 1 ? ochre : red; });
      tail.faces.forEach((f, k) => { if (k >= 20) f.color = ochre; });
      br.push(moved(torso, 0, 0.4, 0), moved(egg(0.3, 0.82, "#cdb883"), 0, 0.3, 0.06), moved(ball(0.25, skin, 14), 0, 0.52, 0.42), moved(turnedX(tail, -2.0), 0, 0.38, -0.44));
      br.push(moved(turnedX(egg(0.19, 0.46, skin), 0.2), 0, 0.64, 0.62), moved(turnedX(turn([[0.09, 0], [0.07, 0.06], [0.035, 0.11], [0, 0.13]], 10, "#6e5236"), Math.PI / 2 + 0.4), 0, 0.595, 0.78));
      br.push(moved(turnedX(boneTusk(0.14, 0.034, 0.5), 0.45), 0, 0.73, 0.74));
      for (const sx of [-1, 1]) {
        br.push(moved(turnedX(turnedZ(boneTusk(0.3, 0.038, 0.55), -sx * 0.25), 0.95), sx * 0.085, 0.79, 0.64));
        eye(sx * 0.14, 0.7, 0.72, 0.05, sx * 0.6, 0.8);
        for (const z of [0.28, -0.28]) {
          br.push(moved(turn([[0, 0], [0.12, 0], [0.12, 0.26], [0.1, 0.3], [0, 0.3]], 10, skin), sx * 0.22, -0.02, z));
          for (const dx of [-0.05, 0, 0.05]) br.push(moved(ball(0.026, BONE, 6), sx * 0.22 + dx, 0.0, z + 0.105));
        }
        // The smile along the side of the snout from the beak, rising to the cheek.
        mouth(Array.from({ length: 5 }, (_, k) => {
          const d = (0.76 - k * 0.035 - 0.62) / 0.98, rr = 0.19 * Math.cos(Math.PI * d / 0.46) + 0.005, a = 0.55 - k * 0.09;
          return [sx * rr * Math.cos(a), 0.64 - d * 0.2 - rr * Math.sin(a), 0.62 + d * 0.98];
        }), 0.012);
      }
      // The frill, built flat about +y (orange face up, dark underneath, ochre knobs round its top half and red earth
      // dots) and stood up behind the head, leaning back.
      const disc = turn([[0, 0.025], [0.26, 0.02], [0.3, 0], [0.26, -0.02], [0, -0.025]], 20, "#d9793a"), [edge, back] = [EARTH_OCHRE, "#44683a"].map(hexToRgb), frill = [disc];
      disc.faces.forEach((f, k) => { const p = Math.floor(k / 20); if (p) f.color = p < 4 ? edge : back; });
      for (let k = 0; k < 7; k++) { const t = -1.5 + k * 0.5; frill.push(moved(ball(0.045, EARTH_OCHRE, 8), Math.sin(t) * 0.3, 0, -Math.cos(t) * 0.3)); }
      for (let k = 0; k < 5; k++) { const t = -1 + k * 0.5; frill.push(moved(lathe({ profile: [[0.03, 0.02], [0.03, 0.024], [0, 0.026]], segments: 8, color: EARTH_RED }), Math.sin(t) * 0.17, 0, -Math.cos(t) * 0.17)); }
      br.push(moved(turnedX(merge(...frill), Math.PI / 2 - 0.55), 0, 0.86, 0.44));
      blanket(0.62, 0.42, 0.37, 1.05, 0.4, -0.1, "tiger");
      reins([0, 0.7, 0.3], 0.8, [0.07, 0.56, 0.8]);
    } else if (i === 3) {
      // The baby mammoth: a red-brown body from a round rump up to a hump of shoulders and a domed head, round ears
      // flopped out at its sides, big friendly eyes over rosy cheeks, a ringed trunk hanging down and curling up at its
      // tip between two little tusks, stubby legs on bone toenails and a short tail; shaggy fur hangs along its flanks
      // under the saddle and tufts its crown and its tail (grown below).
      const fur = "#8c4a2c", shag = mulberry32(171);
      br.push(moved(egg(0.36, 1.0, fur), 0, 0.42, 0), moved(ball(0.22, fur, 12), 0, 0.42, -0.28), moved(ball(0.3, fur, 14), 0, 0.6, 0.26));
      br.push(moved(ball(0.25, fur, 16), 0, 0.84, 0.56), moved(ball(0.16, fur, 12), 0, 0.97, 0.5));
      // The trunk: every other band of its length a darker wrinkle, and its tip.
      const trunk = boneTusk(0.45, 0.082, 2.4, fur, 0.45), wrinkle = hexToRgb("#6e3a22");
      trunk.faces.forEach((f, k) => { const b = Math.floor(k / 8); if (b > 2 && b % 2) f.color = wrinkle; });
      br.push(moved(turnedY(turnedX(trunk, Math.PI), Math.PI), 0, 0.8, 0.75));
      for (const sx of [-1, 1]) {
        const ear = merge(turn([[0, 0.02], [0.1, 0.016], [0.115, 0], [0.1, -0.016], [0, -0.02]], 14, fur), lathe({ profile: [[0.075, 0.018], [0.068, 0.026], [0, 0.028]], segments: 14, color: "#c98a62" }));
        br.push(along(ear, sx * 0.23, 0.9, 0.5, sx * 0.85, -0.1, 0.35));
        eye(sx * 0.1, 0.9, 0.78, 0.055, sx * 0.3, 0.95);
        br.push(moved(ball(0.042, "#b8604a", 8), sx * 0.19, 0.83, 0.71), moved(turnedY(mammothTusk(0.24, 0.026, 0.7, 2.2), sx * 0.35), sx * 0.1, 0.72, 0.74));
        for (const z of [0.25, -0.25]) {
          br.push(moved(turn([[0, 0], [0.11, 0], [0.115, 0.05], [0.1, 0.28], [0.07, 0.33], [0, 0.35]], 10, fur), sx * 0.15, -0.02, z));
          for (const dx of [-0.05, 0, 0.05]) br.push(moved(ball(0.028, BONE, 6), sx * 0.15 + dx, 0.0, z + 0.1));
        }
      }
      br.push(moved(turnedX(turn([[0.045, 0], [0.03, 0.12], [0, 0.15]], 8, fur), -2.3), 0, 0.46, -0.48));
      blanket(0.6, 0.42, 0.36, 1.0, 0.42, -0.12, "buck");
      br.push(moved(boneBar(0.52, 0.02), 0, 0.94, 0.22));
      grow = (g) => {
        for (const sx of [-1, 1]) garland(g, [[sx * 0.2, 0.5, -0.4], [sx * 0.31, 0.52, -0.2], [sx * 0.345, 0.53, 0], [sx * 0.33, 0.52, 0.18], [sx * 0.3, 0.5, 0.34]], { r: 0.02, color: SHAG[1], every: 0.07, size: 0.16, droop: 0.9, out: [sx, -0.3, 0], rand: shag, tones: SHAG });
        sprig(g, 0, 1.07, 0.41, 0, 0.25, -1, 5, 0.1, shag, SHAG);
        sprig(g, 0, 0.36, -0.59, 0, -0.67, -0.75, 3, 0.08, shag, SHAG);
      };
    } else {
      // The monkey cart: a cheeky monkey on all fours in a rope harness, a warm brown coat, a pale face with big round
      // ears, big eyes, one brow cocked and a toothy grin, its long tail curling up at its side (grown below); pulling a
      // coconut-shell cart on two log-slice wheels, a leopard cushion in the shell and a banana steering wheel before it.
      const fur = "#9d5633", pale = "#e8c89a", palm = "#c89a64", TUB = 0.4, TY = 0.42, TZ = -0.34;
      // The shell: husk outside, streaked with fibre, and white flesh round its rim and inside.
      const outer = [], inner = [[TUB, 0]];
      for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI / 2; outer.push([Math.sin(a) * TUB, -Math.cos(a) * TUB]); }
      for (let k = 8; k >= 0; k--) { const a = k / 8 * Math.PI / 2; inner.push([Math.sin(a) * TUB * 0.88, -Math.cos(a) * TUB * 0.86]); }
      const husk = turn(outer, 18, "#6b4a26"), streak = hexToRgb("#4a3219");
      husk.faces.forEach((f, k) => { if (k % 18 % 3 === 0) f.color = streak; });
      br.push(moved(husk, 0, TY, TZ), moved(turn(inner, 18, "#f1e8d2"), 0, TY, TZ), moved(turnedX(hide(0.44, 0.4, "leopard", 172), -Math.PI / 2), 0, TY - 0.12, TZ));
      br.push(log(0, 0.04, -0.62, 0, 0.04, 0.2, 0.06), bamboo(-0.49, 0.14, TZ, 0.49, 0.14, TZ, 0.025, "#deb75e"));
      for (const sx of [-1, 1]) br.push(log(sx * 0.415, 0.14, TZ, sx * 0.485, 0.14, TZ, 0.16), bamboo(sx * 0.26, 0.36, -0.02, sx * 0.2, 0.37, 0.34, 0.022, "#deb75e"));
      // The banana wheel: two bananas bent into a ring round a coconut hub on a bamboo spoke, its top leaning away
      // from the rider, on a column down to a plank across the shell's front.
      const banana = (a0, a1) => {
        const g = geometry(), n = 10, m = 6, rows = [], yellow = hexToRgb("#ffd23a"), tip = hexToRgb("#5a3a1e");
        for (let k = 0; k <= n; k++) {
          const t = k / n, a = a0 + (a1 - a0) * t, w = 0.026 * Math.max(0.3, Math.sin(Math.PI * t) ** 0.6), cx = Math.cos(a), cy = Math.sin(a);
          rows.push(Array.from({ length: m }, (_, j) => { const b = j / m * Math.PI * 2, u = 0.12 + Math.cos(b) * w; return pushVert(g, cx * u, cy * u, Math.sin(b) * w); }));
        }
        for (let k = 0; k < n; k++) for (let j = 0; j < m; j++) face(g, [rows[k][j], rows[k + 1][j], rows[k + 1][(j + 1) % m], rows[k][(j + 1) % m]], k && k < n - 1 ? yellow : tip);
        face(g, rows[0], tip);
        face(g, rows[n].slice().reverse(), tip);
        return g;
      };
      const wheel = merge(banana(0.2, Math.PI - 0.2), banana(Math.PI + 0.2, 2 * Math.PI - 0.2), bamboo(-0.12, 0, 0, 0.12, 0, 0, 0.012, "#deb75e"), nut("husk", 0.035));
      br.push(moved(turnedX(wheel, 0.55), 0, 0.6, -0.12), bamboo(0, 0.6, -0.12, 0, 0.46, 0.1, 0.018, "#deb75e"));
      bf.push(bevelBox({ w: 0.5, h: 0.05, d: 0.12, color: TIMBER, bevel: 0.015, offset: { x: 0, y: 0.45, z: 0.06 } }));
      // The monkey.
      br.push(moved(turnedX(egg(0.2, 0.5, fur), -0.3), 0, 0.38, 0.46), moved(turnedX(egg(0.15, 0.36, palm), -0.3), 0, 0.33, 0.49));
      br.push(moved(turnedX(torus(0.21, 0.018, "#c9a36a", 0, 16, 5), Math.PI / 2 - 0.3), 0, 0.37, 0.36), moved(ball(0.18, fur, 14), 0, 0.64, 0.72));
      for (const sx of [-1, 1]) {
        br.push(moved(ball(0.085, pale, 10), sx * 0.055, 0.67, 0.83), limb([sx * 0.12, 0.44, 0.58], [sx * 0.15, 0.03, 0.68], 0.06, 0.05, fur), moved(ball(0.05, palm, 8), sx * 0.15, 0.01, 0.7));
        br.push(limb([sx * 0.12, 0.32, 0.3], [sx * 0.16, 0.18, 0.4], 0.075, 0.06, fur), limb([sx * 0.16, 0.18, 0.4], [sx * 0.15, 0.03, 0.27], 0.06, 0.05, fur), moved(egg(0.04, 0.14, palm), sx * 0.15, 0.01, 0.29));
        const ear = merge(turn([[0, 0.015], [0.07, 0.012], [0.08, 0], [0.07, -0.012], [0, -0.015]], 12, fur), lathe({ profile: [[0.05, 0.014], [0.045, 0.02], [0, 0.022]], segments: 12, color: pale }));
        br.push(along(ear, sx * 0.2, 0.7, 0.7, sx * 0.8, 0.1, 0.55));
        eye(sx * 0.055, 0.675, 0.9, 0.036, sx * 0.3, 0.95);
        br.push(moved(ball(0.012, "#1c1410", 5), sx * 0.016, 0.615, 0.915));
        bf.push(moved(turnedZ(box({ w: 0.06, h: 0.014, d: 0.02, color: "#3a2412" }), sx > 0 ? -0.35 : 0.1), sx * 0.06, sx > 0 ? 0.745 : 0.728, 0.9));
      }
      br.push(moved(turnedY(egg(0.075, 0.2, pale), Math.PI / 2), 0, 0.59, 0.85));
      smile(0.59, 0.85, 0.075, 0.1, 0.4, 0.012);
      bf.push(box({ w: 0.06, h: 0.014, d: 0.01, color: "#fbf6e8", offset: { x: 0, y: 0.59 - 0.075 * Math.sin(0.22), z: 0.85 + 0.075 * Math.cos(0.22) + 0.004 } }));
      grow = (g) => liana(g, [[0.04, 0.4, 0.26], [0.16, 0.46, 0.22], [0.26, 0.6, 0.2], [0.29, 0.76, 0.2], [0.24, 0.88, 0.2], [0.15, 0.87, 0.2], [0.13, 0.78, 0.2], [0.19, 0.74, 0.2], [0.22, 0.79, 0.2]], 0.024, 0.012, fur);
    }
    // The pivot ball stays over the spring through the highest lift. The saddle plate rocks with the mount.
    br.push(moved(ball(0.118, "#473537", 12), 0, -0.012, 0),
      lathe({ profile: [[0.075, -0.042], [0.105, 0.035], [0.175, 0.067], [0.17, 0.125], [0, 0.164]],
        segments: 16, color: "#8d5432" }),
      moved(torus(0.16, 0.018, "#edb553", 0.17, 16, 5), 0, 0.075, 0));
    bf.push(Art.mount(i));
    const body = shaded(br, bf);
    return { base, body: grow ? withJungle(body, grow) : body };
  });

  // ---- the hall's life: tickets, boards, the ceiling and the clutter ----------------------------------------
  // A strip of bark tickets spooling out of a machine, bone and red earth in turn with a gap between, curling out as
  // it hangs: its top at the origin, one metre long down -y; the scene stretches it as it spools.
  const ticketStrip = cached(() => {
    const parts = [];
    for (let k = 0; k < 14; k++) {
      const y = -(k + 0.5) / 14, curl = (k / 14) ** 2 * 0.25;
      parts.push(moved(turnedX(Art.stub(k % 2 ? "#fff0be" : "#f85944"), curl * 2), 0, y, curl * 0.4));
    }
    return unshadowed(merge(...parts));
  });
  const FAME_GOLD = "#ffdb72";
  const FAME_EMBER = "#ff8558";
  let fameKept = null;
  const fameBoard = (rows) => {
    if (fameKept && fameKept.rows.length === rows.length && fameKept.rows.every((r, i) => r.every((v, k) => v === rows[i][k]))) return fameKept.geo;
    const geo = fameBaked(rows);
    fameKept = { rows: rows.map((r) => r.slice()), geo };
    return geo;
  };
  const fameBaked = (rows) => {
    const c = 0.045, W = FAME_W * c, H = (11 + rows.length * FAME_ROW) * c, g = geometry(), h = 0.26, z = 0.004;
    daubPoly(g, [[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2]], "#5a5048", 0.06);
    brushWord(g, "MACHINE BESTS", 0, H / 2 - 4.5 * c, 0.3, 0.05, EARTH_CHALK, 0.4, z);
    daubZigzag(g, 4 * c - W / 2, W / 2 - 5 * c, H / 2 - 9.5 * c, 0.035, 18, 0.03, EARTH_RED, 0.3, z);
    rows.forEach(([name, initials, score, mine], i) => {
      const y = H / 2 - (15.5 + i * FAME_ROW) * c, digits = String(score);
      brushWord(g, name, 2 * c - W / 2 + brushWidth(name, h) / 2, y, h, 0.042, EARTH_OCHRE, 0.35, z);
      brushWord(g, initials, 36 * c - W / 2 + brushWidth(initials, h) / 2, y, h, 0.042, mine ? FAME_GOLD : EARTH_CHALK, 0.35, z);
      brushWord(g, digits, W / 2 - 2 * c - brushWidth(digits, h) / 2, y, h, 0.042, mine ? FAME_GOLD : FAME_EMBER, 0.35, z);
    });
    return unshadowed(g);
  };
  // Its frame: a tablet of the cave's stone, a raised rim carved round the board (deep along the top, narrow at the
  // foot so the board hangs no lower), cave paint glowing on the rim as if firelit: a handprint and a spiral at each
  // end of the top and a zigzag between, spirals down the sides and a red zigzag along the foot. It hangs from the
  // ceiling rock on two leafy lianas with a spray of leaves where each ties on, a bone tusk hooked out under each
  // bottom corner. `bulbs` is the paint.
  const fameFrame = cached(() => {
    const { w, h } = FAME, J = BL.hubModels, rand = mulberry32(5150), top = HALL.h + 0.05 - LAYOUT.fame.y, y0 = h / 2 + 0.4, rim = "#6a5d50";
    const round = [-1, 1].map((sx) => moved(turnedY(turnedZ(boneTusk(0.6, 0.05, 1.8), Math.PI), sx * Math.PI / 2), sx * (w / 2 - 0.05), -h / 2 - 0.12, -0.09));
    const flat = [
      Art.winners(w/2+0.1, h/2+0.4),
      Art.trim(w/2+0.13,h/2+0.14,0.084,1.44),
      bevelBox({ w: w + 0.4, h: h + 0.52, d: 0.14, color: STONE[1], bevel: 0.05, offset: { y: 0.14, z: -0.1 } }),
      bevelBox({ w: w + 0.4, h: 0.4, d: 0.1, color: rim, bevel: 0.04, offset: { y: h / 2 + 0.2, z: -0.01 } }),
      bevelBox({ w: w + 0.4, h: 0.12, d: 0.1, color: rim, bevel: 0.03, offset: { y: -h / 2 - 0.06, z: -0.01 } }),
      ...[-1, 1].map((sx) => bevelBox({ w: 0.2, h, d: 0.1, color: rim, bevel: 0.03, offset: { x: sx * (w / 2 + 0.1), z: -0.01 } }))
    ];
    const frame = J.withJungle(shaded(round, flat), (g) => {
      for (const sx of [-1, 1]) {
        const x = sx * (w / 2 - 0.2);
        J.garland(g, Array.from({ length: 7 }, (_, k) => [x + Math.sin(k * 1.9 + sx) * 0.04, y0 + (top - y0) * k / 6, -0.09 + Math.cos(k * 1.3) * 0.03]), { r: 0.045, every: 0.42, size: 0.24, droop: 0.35, rand });
        J.sprig(g, x, y0, -0.06, sx * 0.8, 0.8, 0.1, 4, 0.26, rand);
      }
    });
    // The paint: ochre, red earth and bone, laid on the rim's face.
    const inks = ["#e8962e", "#cc4a2a", "#f0e4c8"], z = 0.042, paint = (ops, s, x, y) => moved(pictograph(ops, s, inks, 0.45), x, y, z);
    const bulbs = merge(
      ...[-1, 1].flatMap((sx) => [
        paint(sx > 0 ? mirror(PICTOS.hand) : PICTOS.hand, 0.2, sx * 1.72, h / 2 + 0.19),
        paint(PICTOS.spiral, 0.13, sx * 1.3, h / 2 + 0.2),
        ...[-0.45, 0.45].map((y) => paint(PICTOS.spiral, 0.085, sx * (w / 2 + 0.1), y))
      ]),
      paint(zigzag(20, 1), 0.1, 0.045, h / 2 + 0.2),
      paint(zigzag(36, 1), 0.09, 0, -h / 2 - 0.06)
    );
    return { frame, bulbs: unshadowed(bulbs) };
  });
  const prizeShelf = cached(() => {
    const { withJungle, liana, sagPoints, sprig, log } = BL.hubModels, leaf = mulberry32(66), y = 0.87;
    const art = geometry(), E = 0.12, ink = EARTH_CHALK, [banana, cup, kazoo, charm, gorilla, crown] = PRIZES.map((_, i) => (i - (PRIZES.length - 1) / 2) * PRIZE_SHELF);
    MARK.banana(art, banana, 0.2, 0.38, 0.3, ink, E);
    MARK.coconut(art, cup, 0.2, 0.38, ink, E);
    daubStroke(art, [[cup + 0.03, 0.3], [cup + 0.1, 0.46]], 0.018, ink, E);
    daubStroke(art, [[kazoo - 0.15, 0.16], [kazoo + 0.15, 0.16]], 0.045, ink, E);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) daubDot(art, kazoo + sx * 0.16, 0.16 + sy * 0.03, 0.035, 0.035, ink, E);
    daubDot(art, charm, 0.17, 0.12, 0.12, ink, E, 0, 0, 16);
    daubSpiral(art, charm, 0.17, 0.05, 0.014, EARTH_OCHRE, E, 0.004);
    daubStroke(art, Array.from({ length: 9 }, (_, k) => [charm + Math.cos(k / 8 * Math.PI * 2) * 0.035, 0.33 + Math.sin(k / 8 * Math.PI * 2) * 0.035]), 0.012, ink, E);
    daubDot(art, gorilla - 0.02, 0.2, 0.13, 0.085, ink, E, 0.35, 0, 14);
    daubDot(art, gorilla + 0.13, 0.19, 0.055, 0.05, ink, E);
    for (const [ax, fx] of [[0.06, 0.11], [0, 0.04]]) daubStroke(art, [[gorilla + ax, 0.22], [gorilla + fx, 0.06]], 0.04, ink, E);
    daubStroke(art, [[gorilla - 0.11, 0.16], [gorilla - 0.13, 0.06]], 0.045, ink, E);
    daubDot(art, crown, 0.14, 0.085, 0.09, ink, E, 0, 0, 12);
    for (let k = 0; k < 7; k++) { const a = (k - 3) * 0.36; daubStroke(art, [[crown + Math.sin(a) * 0.1, 0.26 + Math.cos(a) * 0.06], [crown + Math.sin(a) * 0.27, 0.26 + Math.cos(a) * 0.28]], 0.03, [EARTH_RED, ink, EARTH_OCHRE][k % 3], E); }
    daubStroke(art, [[crown - 0.11, 0.22], [crown + 0.11, 0.22]], 0.05, EARTH_OCHRE, E, 0.004);
    return withJungle(shaded([log(-1.68, 0.005, 0.16, 1.68, 0.005, 0.16, 0.035, "#5a3e24")], [
      Art.cabinetShelf(PRIZE_SHELF),
      bevelBox({ w: 3.3, h: 0.07, d: 0.34, color: TIMBER_LT, bevel: 0.02 }),
      ...[banana, cup, kazoo, charm, gorilla, crown].map((x, i) => glowing(bevelBox({ w: 0.37, h: 0.022, d: 0.025,
        color: ["#ffc445", "#74f3dc", "#fff3cc", "#ed9aca", "#a8bbff", "#ff7147"][i], bevel: 0.005, offset: { x, y: 0.01, z: 0.191 } }), 0.85)),
      ...[-1.4, 0, 1.4].map((x) => sideShape(ccw([[-0.17, -0.035], [0.15, -0.035], [-0.17, -0.3]]), x, 0.05, TIMBER_DK)),
      bevelBox({ w: 3.3, h: 0.66, d: 0.03, color: TIMBER_DK, bevel: 0.01, offset: { y: 0.37, z: -0.155 } }), moved(art, 0, 0, -0.1385),
      bevelBox({ w: 1.7, h: 0.3, d: 0.05, color: TIMBER, bevel: 0.02, offset: { y, z: -0.14 } }),
      brushWord(geometry(), "MY PRIZES", 0, y, 0.18, 0.03, EARTH_CHALK, 0.35, -0.112),
      ...[-1, 1].map((sx) => moved(ball(0.05, BONE, 8), sx * 0.9, y, -0.12))
    ]), (g) => {
      liana(g, sagPoints(-1.62, 0.07, -0.14, 1.62, 0.07, -0.14, 0.02, 6), 0.022, 0.018);
      for (const sx of [-1, 1]) sprig(g, sx * 1.66, 0.06, -0.12, sx, 0.5, 0.2, 4, 0.3, leaf);
    });
  });
  // Feather-and-leaf bunting high across the hall, on lines at `PENNANT_LINES` (z) clear of the mammoth
  // and the spots: a liana slung from wall to wall on each, big two-tone leaves hanging from it in pairs, a bunch of
  // three long feathers every third in ochre, red earth, bone and charcoal, and leaves where it meets each wall.
  // `BUNTING` is the feathers' tones, [light, dark] rgb, their dark halves lighter than the machines' `FEATHERS`.
  const PENNANT_LINES = [-16.4, -13.9, -0.2];
  const BUNTING = [["#e0a040", "#b8782a"], ["#fd574c", "#a03838"], ["#f0e4c8", "#c8b89a"], ["#1aa692", "#175b59"]].map((p) => p.map(hexToRgb));
  const pennants = cached(() => {
    const { withJungle, liana, sagPoints, sprig } = BL.hubModels, y = HALL.h - 1.05, leaf = mulberry32(4411);
    return withJungle(null, (g) => {
      for (const z of PENNANT_LINES) {
        const pts = sagPoints(-HALL.halfW - 0.1, y, z, HALL.halfW + 0.1, y, z, 0.55, 30);
        liana(g, pts, 0.022, 0.022, "#2f5424");
        for (let k = 1; k < pts.length - 1; k++) {
          if (k % 3) { sprig(g, ...pts[k], 0, -1, 0, 2, 0.36, leaf); continue; }
          const [px,py,pz]=pts[k];
          liana(g,[[px-0.21,py,pz],[px,py-0.46,pz],[px+0.21,py,pz]],0.021,0.014,ROPE);
          for (let j = -1; j <= 1; j++) leafBlade(g, pts[k][0] + j * 0.03, pts[k][1] - 0.02, z + j * 0.01, j * 0.3, -1, 0, 0, 0, 1, j ? 0.4 : 0.5, 0.55, BUNTING[(k / 3 + j + 4) % BUNTING.length]);
        }
        for (const k of [0, pts.length - 1]) sprig(g, ...pts[k], k ? -1 : 1, -0.4, 0, 3, 0.3, leaf);
      }
    });
  });
  // The spirit rattle over the stage, the Oogas' own: a ring of bone slung from a bridle of three ropes, six small
  // gourds hung round it on short cords, each its own size and drop, a string of two seashells between each two to
  // clack as it turns, and a bigger gourd banded in red earth hung in its middle with three feathers under it. It
  // hangs on a liana through the mammoth's open ribs from its back with a collar of leaves where it ties on, turned
  // slowly by the scene; `ball` is the rattle and `chain` the vine, its lashing and its leaves.
  const RATTLE = { ring: 0.34, apex: 0.36, tones: ["#f49638", "#22b7a8", "#cd5541"] };
  const discoBall = BL.models.cachedSteps(function* (slice = null) {
    const { ring, apex, tones } = RATTLE, J = BL.hubModels, rand = mulberry32(809), round = [torus(ring, 0.03, BONE, 0.4, 20, 6)], cords = [];
    // A gourd hung from its neck at the origin, `s` times the lanterns' gourd, its faces ribbed a shade apart.
    const gourd = (s, tone) => {
      const geo = lathe({ profile: GOURD.map(([r, h]) => [r * s, (h - GOURD[GOURD.length - 1][1]) * s]), segments: 8, color: tone }), rib = hexToRgb(tint(tone, 0.82));
      geo.faces.forEach((f, k) => { if (k % 2) f.color = rib; });
      return geo;
    };
    for (let k = 0; k < 6; k++) { yield* pause(slice);
      const a = k / 6 * Math.PI * 2, x = Math.cos(a) * ring, z = Math.sin(a) * ring, drop = 0.1 + (k % 3) * 0.05;
      round.push(moved(glowing(gourd(0.36 + (k % 2) * 0.06, tones[k % 3]), 0.55), x, -drop, z));
      cords.push([[x, 0, z], [x, 0.01 - drop, z]]);
      const sx = Math.cos(a + Math.PI / 6) * ring, sz = Math.sin(a + Math.PI / 6) * ring;
      cords.push([[sx, 0, sz], [sx, -0.3, sz]]);
      for (const y of [-0.13, -0.28]) { round.push(moved(glowing(turnedY(turnedX(seashell(), Math.PI - 1.2), rand() * 6.3), 0.85), sx, y, sz)); }
    }
    round.push(moved(glowing(gourd(0.62, tones[0]), 0.65), 0, -0.14, 0), moved(torus(0.128, 0.013, EARTH_RED, 0, 12, 4), 0, -0.39, 0));
    cords.push([[0, apex, 0], [0, -0.13, 0]]);
    round.push(Art.crown(0,-0.054,0,ring*1.16,12),Art.crown(0,-0.4,0,0.161,6));
    const ball = J.withJungle(shaded(round), (g) => {
      for (const pts of cords) J.liana(g, pts, 0.008, 0.008, ROPE);
      for (let k = 0; k < 3; k++) {
        const a = k / 3 * Math.PI * 2 + 0.5, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(0.25, 1);
        J.liana(g, [[c * ring, 0.02, s * ring], [0, apex, 0]], 0.011, 0.011, ROPE);
        J.pointedLeaf(g, 0, -0.48, 0, s * 0.25 / l, -1 / l, c * 0.25 / l, c * 0.35, 0, -s * 0.35, s, 0, c, 0.22, ...FEATHERS[k]);
      }
    });
    const top = MAMMOTH_AT.y + spineAt(LAYOUT.disco.x - MAMMOTH_AT.x) - 0.04 - LAYOUT.disco.y, leaf = mulberry32(808);
    return {
      ball,
      chain: J.withJungle(null, (g) => {
        J.liana(g, [[0, apex - 0.02, 0], [0.04, apex + (top - apex) * 0.35, 0.03], [-0.03, apex + (top - apex) * 0.7, -0.02], [0, top, 0]], 0.035, 0.028, "#2f5424");
        for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; J.sprig(g, Math.cos(a) * 0.05, apex + 0.1, Math.sin(a) * 0.05, Math.cos(a), 0.12, Math.sin(a), 1, 0.3, leaf); }
        tuck(g, J.lashing(0, top - 0.02, 0, 0, 1, 0, 0.1));
      })
    };
  });
  // Talking drums high on the side walls where speakers would hang, angled down into the hall: hollow logs, each with
  // a hide skin stretched over its mouth and a spiral painted on it in red earth, a rope hoop round the skin and rope
  // lacing zigzagging from it back down the log, hung on two lianas from the rock above it, leaves bunched where they
  // leave the rock.
  const speakers = BL.models.cachedSteps(function* (slice = null) {
    const { withJungle, liana, sprig, log } = BL.hubModels, round = [], flat = [], ties = [], laces = [], leaf = mulberry32(3131);
    const toFront = (geo) => turnedX(geo, Math.PI / 2);
    for (const z of [-10.7, -3.9, 2.9]) { for (const sx of [-1, 1]) { yield* pause(slice);
      const x = sx * (HALL.halfW - 0.75), y = HALL.h - 2.6, lean = 0.35, turnY = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
      const place = (geo) => moved(turnedY(turnedX(geo, lean), turnY), x, y, z);
      // A point on the drum, in the hall, as `place` stands a part.
      const put = ([px, py, pz]) => {
        const cy = py * Math.cos(lean) - pz * Math.sin(lean), cz = py * Math.sin(lean) + pz * Math.cos(lean);
        return [x + px * Math.cos(turnY) + cz * Math.sin(turnY), y + cy, z - px * Math.sin(turnY) + cz * Math.cos(turnY)];
      };
      for(const s of [-1,1]) round.push(place(beam(s*0.32,-0.12,0.26,s*0.54,-0.42,0.32,0.036,ROPE)),place(moved(ball(0.075,BONE,6),s*0.54,-0.42,0.32)));
      round.push(place(log(0, 0, -0.34, 0, 0, 0.34, 0.3, "#522635")), place(moved(toFront(turn([[0.29, 0], [0.2, 0.014], [0, 0.02]], 16, "#ffe2a4")), 0, 0, 0.342)));
      round.push(place(moved(toFront(torus(0.3, 0.026, "#c9a36a", 0, 14, 4)), 0, 0, 0.34)));
      round.push(place(moved(toFront(torus(0.27, 0.012, sx > 0 ? "#ff795b" : "#45dcbf", 0.92, 16, 4)), 0, 0, 0.368)));
      flat.push(place(moved(pictograph(PICTOS.spiral, 0.2, ["#eb5835", "#eb5835", "#eb5835"], 0), 0, 0, 0.365)));
      laces.push(Array.from({ length: 11 }, (_, k) => { const a = k / 10 * Math.PI * 2; return put([Math.cos(a) * 0.318, Math.sin(a) * 0.318, k % 2 ? -0.2 : 0.33]); }));
      ties.push([x, y + 0.22, z, sx]);
    } }
    return withJungle(shaded(round, flat), (g) => {
      for (const pts of laces) liana(g, pts, 0.011, 0.011, "#c9a36a");
      for (const [x, y, z, sx] of ties) {
        for (const d of [-0.16, 0.16]) liana(g, [[x, y, z + d], [x + sx * 0.06, (y + HALL.h) / 2, z + d * 1.2], [x + sx * 0.12, HALL.h + 0.02, z + d * 1.4]], 0.025, 0.02, "#2f5424");
        sprig(g, x + sx * 0.12, HALL.h - 0.1, z, 0, -1, 0, 3, 0.28, leaf);
      }
    });
  });
  // A table's clutter, two variants: coconut cups with reed straws and a banana-leaf plate with bananas on it, or a
  // coconut cup and popcorn in half a coconut shell on a banana leaf; all on the table's slab at `top`.
  const tableProps = variants((i) => {
    const top = 0.822, round = [], flat = [Art.serving(i, top)], rand = mulberry32(90);
    const cup = (x, z, c) => {
      round.push(moved(torus(0.067, 0.007, "#55dabb", 0.68, 10, 4), x, top + 0.092, z));
      round.push(moved(nut("young", 0.07), x, top + 0.07, z));
      flat.push(moved(turnedZ(box({ w: 0.012, h: 0.18, d: 0.012, color: c }), 0.25), x + 0.025, top + 0.2, z));
    };
    // A banana leaf lying flat, `len` long, turned `a` about y: a light and a dark half either side of a pale rib.
    const plate = (x, z, a, len) => {
      const W = len * 0.36, half = (sy, color) => turnedX(prism(ccw([[0, 0], [len * 0.25, sy * 0.35 * W], [len * 0.6, sy * 0.4 * W], [len, 0]]), 0.006, color), -Math.PI / 2);
      flat.push(...[half(1, "#4f8f3a"), half(-1, "#3b7a2c"), box({ w: len * 0.9, h: 0.008, d: 0.01, color: "#9ccf6a", offset: { x: len * 0.45, y: 0.004 } })].map((geo) => moved(turnedY(geo, a), x, top + 0.004, z)));
    };
    if (i) {
      cup(0.15, 0.2, "#deb75e");
      plate(-0.02, 0.1, 2.8, 0.4);
      round.push(...[lathe({ profile: [[0.03, 0], [0.09, 0.015], [0.115, 0.06], [0.112, 0.09]], segments: 12, color: "#6b4a26" }), lathe({ profile: [[0.112, 0.09], [0.1, 0.09], [0.095, 0.06], [0.07, 0.03], [0, 0.028]], segments: 12, color: "#fff0be" })].map((geo) => moved(geo, -0.18, top + 0.008, -0.05)));
      for (let k = 0; k < 10; k++) round.push(moved(ball(0.021, k % 3 ? "#fff3d6" : "#f2dca6", 5), -0.18 + (rand() - 0.5) * 0.14, top + 0.08 + rand() * 0.03, -0.05 + (rand() - 0.5) * 0.14));
    } else {
      cup(0.2, -0.1, "#deb75e");
      cup(-0.15, 0.22, "#bd7b39");
      plate(0.1, -0.12, 2.9, 0.46);
      const banana = BL.models.bananaGeometry();
      for (let k = 0; k < 2; k++) flat.push(moved(turnedY(scaled(banana, 0.5), 0.6 + k * 0.5), -0.12 + k * 0.06, top + 0.03, -0.16 - k * 0.03));
    }
    return shaded(round, flat);
  });
  // A trash bin: a coiled basket, its coils in two close straw tones, with a rope rim and a coiled lid, a banana peel
  // flopped over the lid. And a ticket bucket: half a big coconut shell, fibre-streaked outside and cream inside, half
  // full of bark tickets with a leaf tucked in among them.
  const coiled = (geo, segments, a, b) => {
    const A = hexToRgb(a), B = hexToRgb(b);
    geo.faces.forEach((f, k) => { f.color = Math.floor(k / segments) % 2 ? A : B; });
    return geo;
  };
  const trashBin = cached(() => {
    const basket = lathe({ profile: Array.from({ length: 13 }, (_, k) => [0.26 + k * 0.0035, k * 0.86 / 12]), segments: 16, color: "#000000" });
    const lid = lathe({ profile: [[0.32, 0], [0.29, 0.06], [0.22, 0.12], [0.1, 0.16], [0, 0.17]], segments: 16, color: "#000000" });
    return shaded([Art.vessel(1), moved(torus(0.292, 0.026, "#49dbbc", 0.5, 16, 4), 0, 0.61, 0), coiled(basket, 16, "#d98645", "#a25432"), moved(torus(0.3, 0.02, "#c9a36a", 0, 16, 5), 0, 0.86, 0), moved(coiled(lid, 16, "#f4ad51", "#a25432"), 0, 0.86, 0)], [moved(turnedZ(scaled(BL.models.bananaGeometry(), 0.5), 1.4), 0.05, 1.05, 0)]);
  });
  const ticketBucket = cached(() => {
    const { withJungle, sprig } = BL.hubModels, rand = mulberry32(12), leaf = mulberry32(13), flat = [], [base, streak, fleck] = NUTS.husk.slice(0, 3).map(hexToRgb);
    for (let k = 0; k < 9; k++) flat.push(moved(turnedY(turnedZ(box({ w: 0.06, h: 0.16, d: 0.004, color: k % 2 ? "#fff0be" : "#f85944" }), (rand() - 0.5) * 1.2), rand() * 3), (rand() - 0.5) * 0.14, 0.34, (rand() - 0.5) * 0.14));
    const shell = lathe({ profile: [[0, 0], [0.1, 0.012], [0.155, 0.08], [0.172, 0.18], [0.168, 0.28], [0.152, 0.36]], segments: 14, color: "#000000" });
    shell.faces.forEach((f, k) => { const p = Math.floor(k / 14), s = k % 14; f.color = s % 3 === 0 && p > 0 ? streak : (s * 5 + p) % 7 === 0 ? fleck : base; });
    const inside = lathe({ profile: [[0.152, 0.36], [0.142, 0.372], [0.132, 0.36], [0.148, 0.28], [0.14, 0.2], [0, 0.19]], segments: 14, color: "#fff0be" });
    return withJungle(shaded([Art.vessel(2), shell, inside, moved(torus(0.17, 0.012, "#ffb63d", 0.82, 14, 4), 0, 0.25, 0)], flat), (g) => sprig(g, 0.05, 0.3, -0.04, 0.3, 1, -0.2, 2, 0.12, leaf));
  });
  // The directory by the doorway: a map of the hall painted on a dark stone slab as an Ooga walking in sees it, the
  // back wall at the top. The stage is the stump's rings in the middle with the four games on it, the doorway an arch
  // at the foot with a red handprint right of it where the slab stands, and chalk footprints walk out from them to each
  // zone's pictograph with its word brushed under or beside it: the dunking Ooga to the right (THRO), coconuts on
  // posts to the left (TOSS), the claw with its coconut at the back (GRAB), left of the doorway a banana (LOOT) and on
  // along the front wall a cooking fire (SNAK), and right of it a baby mammoth for the rides (RIDE). A bone knob at each
  // corner, a liana draped along its top and down one side, and leaves bunched at its top corners.
  const directory = cached(() => {
    const W = 76 * 0.03 + 0.24, H = 52 * 0.03 + 0.24, { withJungle, liana, sagPoints, sprig } = BL.hubModels, leaf = mulberry32(44), g = geometry(), e = 0.4, z = 0.004;
    // A closed ring of `n` + 1 points round (x, y) for a stroke to follow; the kit's `oval` is an open outline.
    const oval = (x, y, rx, ry, n) => Array.from({ length: n + 1 }, (_, k) => [x + Math.cos(k / n * Math.PI * 2) * rx, y + Math.sin(k / n * Math.PI * 2) * ry]);
    const word = (s, x, y) => brushWord(g, s, x, y, 0.1, 0.02, "#fff1ba", 0.84, z);
    // Footprints along a path, left and right in turn, each turned to the way it walks.
    const trail = (pts) => {
      let side = 1;
      for (let k = 0; k < pts.length - 1; k++) {
        const [ax, ay] = pts[k], [bx, by] = pts[k + 1], len = Math.hypot(bx - ax, by - ay), hx = (bx - ax) / len, hy = (by - ay) / len;
        for (let d = 0.04; d < len - 0.02; d += 0.075, side = -side) MARK.foot(g, ax + hx * d - hy * side * 0.018, ay + hy * d + hx * side * 0.018, 0.05, Math.atan2(-hx, hy), EARTH_CHALK, e * 0.8, z);
      }
    };
    // The stage: the stump's bark ring, a growth ring and its heart, and the four games standing on it.
    daubStroke(g, oval(0, -0.1, 0.29, 0.2, 28), 0.034, EARTH_OCHRE, e, z);
    daubStroke(g, oval(0, -0.1, 0.17, 0.115, 20), 0.016, EARTH_OCHRE, e, z);
    daubDot(g, 0, -0.1, 0.03, 0.022, EARTH_OCHRE, e, 0, z, 8);
    for (let k = 0; k < 4; k++) { const x = (k - 1.5) * 0.085; daubPoly(g, [[x - 0.025, -0.02], [x + 0.025, -0.02], [x + 0.025, 0.045], [x - 0.025, 0.045]], EARTH_CHALK, e, z + 0.002); }
    // The doorway and where the slab stands by it.
    daubStroke(g, [[-0.13, -0.84], [-0.13, -0.74], [-0.09, -0.68], [0, -0.66], [0.09, -0.68], [0.13, -0.74], [0.13, -0.84]], 0.03, EARTH_CHALK, e, z);
    daubHand(g, 0.38, -0.8, 0.15, -0.1, "#c8583a", 0.5, z);
    trail([[0, -0.66], [0, -0.33]]);
    trail([[0, 0.12], [0, 0.42]]);
    trail([[0.3, -0.12], [0.52, -0.08]]);
    trail([[-0.3, -0.12], [-0.5, -0.08]]);
    trail([[-0.12, -0.66], [-0.28, -0.55]]);
    trail([[-0.5, -0.52], [-0.72, -0.52]]);
    trail([[0.12, -0.66], [0.24, -0.58]]);
    // The zones: THRO, TOSS, GRAB, LOOT, SNAK and RIDE.
    MARK.dunk(g, 0.62, -0.19, 0.3, EARTH_OCHRE, e, z);
    word("THRO", 0.7, -0.3);
    for (let k = 0; k < 3; k++) {
      const x = -0.8 + k * 0.12;
      daubStroke(g, [[x, -0.16], [x, 0.0]], 0.018, EARTH_CHALK, e, z);
      MARK.coconut(g, x, 0.045, 0.13, EARTH_RED, e, z);
    }
    word("TOSS", -0.68, -0.3);
    daubStroke(g, [[0, 0.82], [0, 0.66]], 0.014, EARTH_CHALK, e, z);
    daubDot(g, 0, 0.645, 0.04, 0.028, EARTH_OCHRE, e, 0, z + 0.002, 8);
    for (const s of [-1, 1]) daubStroke(g, [[s * 0.02, 0.63], [s * 0.085, 0.57], [s * 0.075, 0.5], [s * 0.04, 0.47]], 0.018, EARTH_OCHRE, e, z);
    MARK.coconut(g, 0, 0.5, 0.11, EARTH_RED, e, z + 0.004);
    word("GRAB", 0.34, 0.6);
    MARK.banana(g, -0.38, -0.52, 0.18, 0.3, EARTH_OCHRE, e, z);
    word("LOOT", -0.4, -0.72);
    MARK.fire(g, -0.86, -0.52, 0.16, e, z);
    word("SNAK", -0.88, -0.72);
    MARK.mammoth(g, 0.34, -0.6, 0.2, EARTH_OCHRE, e, z);
    word("RIDE", 0.78, -0.54);
    const board = merge(bevelBox({ w: W, h: H, d: 0.1, color: "#4a423b", bevel: 0.05, offset: { z: -0.06 } }), g,
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => moved(ball(0.05, BONE, 8), sx * W / 2, sy * H / 2, 0)));
    return withJungle(merge(board,Art.compass(H/2+0.12),Art.trim(W/2-0.066,H/2-0.071,0.096,1)), (gr) => {
      liana(gr, [...sagPoints(-W / 2, H / 2 + 0.02, 0.02, W / 2, H / 2 + 0.02, 0.02, 0.05, 6), [W / 2 + 0.03, H / 4, 0.03], [W / 2 + 0.02, -H / 6, 0.03]], 0.025, 0.02);
      for (const sx of [-1, 1]) sprig(gr, sx * W / 2, H / 2, 0.03, sx, 0.6, 0.3, 3, 0.28, leaf);
      sprig(gr, W / 2 + 0.02, -H / 6, 0.03, 0.4, -1, 0.3, 2, 0.22, leaf);
    });
  });
  // The back room's door, Ooga Raid's way in: rough logs stood side by side and bound with two ropes, in a frame of
  // stone slabs, a bone ring for a handle, a peephole barred with bones, crossed bones pegged on under a timber plank
  // brushed in chalk with the game's name and its house rule; a coconut-shell lantern sitting on the lintel, its carved
  // holes glowing so the sign reads in the dark under the deck; and a liana draped along the lintel and down the frame's
  // outer side, leaves bunched at the lintel's ends.
  const backDoor = cached(() => {
    const { withJungle, liana, sagPoints, sprig, log } = BL.hubModels, round = [], flat = [], w = 1.3, h = 2.2, leaf = mulberry32(23);
    for (const sx of [-1, 1]) flat.push(bevelBox({ w: 0.2, h: h + 0.1, d: 0.26, color: "#6b625a", bevel: 0.05, offset: { x: sx * (w / 2 + 0.1), y: (h + 0.1) / 2, z: 0.02 } }));
    flat.push(bevelBox({ w: w + 0.44, h: 0.24, d: 0.28, color: "#5d5650", bevel: 0.06, offset: { y: h + 0.1, z: 0.02 } }));
    for (let k = 0; k < 5; k++) { const x = -w / 2 + (k + 0.5) * w / 5; round.push(log(x, 0, 0, x, h, 0, w / 10 + 0.004, k % 2 ? "#5a3e24" : "#723733")); }
    round.push(moved(turnedX(torus(0.07, 0.016, BONE, 0.45, 12, 5), Math.PI / 2), 0.4, 1.0, 0.16), moved(turnedX(turn([[0.025, 0], [0.025, 0.05], [0, 0.05]], 8, TIMBER_DK), Math.PI / 2), 0.4, 1.08, 0.12));
    flat.push(box({ w: 0.3, h: 0.2, d: 0.04, color: "#0b0a10", offset: { y: 1.95, z: 0.12 } }));
    for (const x of [-0.09, 0, 0.09]) round.push(moved(turnedZ(boneBar(0.2, 0.011), Math.PI / 2), x, 1.95, 0.15));
    // Pegged across the door and its frame, so the frame's slabs never cover its ends.
    flat.push(bevelBox({ w: 1.66, h: 0.38, d: 0.05, color: TIMBER, bevel: 0.02, offset: { y: 1.55, z: 0.18 } }));
    for (const sx of [-1, 1]) round.push(moved(ball(0.022, TIMBER_DK, 6), sx * 0.76, 1.55, 0.21));
    const words = brushWord(geometry(), "OOGA RAID", 0, 1.615, 0.17, 0.028, "#ffda7a", 0.88, 0.207);
    flat.push(brushWord(words, "NO PAPER MONEY!", 0, 1.435, 0.066, 0.012, EARTH_CHALK, 0.3, 0.207));
    for (const sx of [-1, 1]) round.push(moved(turnedZ(boneBar(0.5, 0.025), sx * 0.6), 0, 0.8, 0.16));
    // The lantern: a coconut on the lintel, holes carved round its front with the fire glowing through them.
    flat.push(Art.raid());
    const lamp = { y: h + 0.31, z: 0.08 };
    round.push(moved(nut("husk", 0.09), 0, lamp.y, lamp.z));
    [[-1.1, 0], [-0.55, 0], [0, 0], [0.55, 0], [1.1, 0], [-0.3, 0.5], [0.3, 0.5]].forEach(([a, t]) => {
      const nx = Math.sin(a) * Math.cos(t), ny = Math.sin(t), nz = Math.cos(a) * Math.cos(t);
      round.push(along(glowing(lathe({ profile: [[0.016, 0], [0, 0.003]], segments: 6, color: "#ffc060" }), 1), nx * 0.092, lamp.y + ny * 0.092, lamp.z + nz * 0.092, nx, ny, nz));
    });
    return withJungle(shaded(round, flat), (g) => {
      for (const y of [0.35, 1.25]) liana(g, [[-w / 2 - 0.02, y, 0.135], [w / 2 + 0.02, y, 0.135]], 0.022, 0.022, "#c9a36a");
      liana(g, [...sagPoints(-0.86, h + 0.2, 0.18, 0.86, h + 0.2, 0.18, 0.06, 6), [0.9, h - 0.3, 0.16], [0.92, 1, 0.15]], 0.03, 0.02);
      for (const sx of [-1, 1]) sprig(g, sx * 0.84, h + 0.18, 0.19, sx, -0.3, 0.5, 3, 0.26, leaf);
      sprig(g, 0.92, 1.3, 0.17, 1, 0.2, 0.4, 2, 0.24, leaf);
    });
  });
  // Worn ground before a popular machine: a ragged scuff of darker earth, see-through, lying a few millimetres over
  // what the scene lays it on (the stage's sawn top, or the floor's mats at `MAT_Y`).
  const wornPatch = cached(() => {
    const geo = geometry(), rand = mulberry32(77), rim = [];
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2, r = 0.55 + rand() * 0.25; rim.push(pushVert(geo, Math.cos(a) * r, 0.006, Math.sin(a) * r * 0.85)); }
    face(geo, facing(geo, [pushVert(geo, 0, 0.006, 0), ...rim, rim[0]], UP), hexToRgb("#351631"));
    for(let i=0;i<5;i++) {
      const x=i*0.145-0.29;
      face(geo, facing(geo, [pushVert(geo,x,0.009,0.11),pushVert(geo,x+0.075,0.009,0.213),pushVert(geo,x+0.044,0.009,0.103)],UP),hexToRgb("#ae774e"));
    }
    return glassy(merge(geo, Art.tracks()), 0.3);
  });
  // The pool lamp over a table's middle in its frame, hung clear of the player's view: a bamboo bar lashed where two
  // lianas tie on and climb to the rock overhead `up` along z, leaves sprouting along the bar, and two coconut oil
  // lamps hung from it on three cords each: half a shell, husk outside, cupped open to the room so its pale meat
  // shows round the flame burning in it at `POOL_LAMP_Y`, three holes carved in its underside glowing down on the
  // table. One per `up`, so tables under the same spot share it.
  const POOL_LAMP_Y = 2.25;
  const poolLamps = BL.models.scopedMap();
  const poolLamp = (up) => {
    let geo = poolLamps.get(up);
    if (geo) return geo;
    const { withJungle, liana, sprig, lashing } = BL.hubModels, ly = POOL_LAMP_Y, bar = ly + 0.36, streak = hexToRgb("#5a3c20"), rand = mulberry32(5300);
    const round = [bambooRun(-0.75, bar, 0, 0.75, bar, 0, 0.03)], cupped = (geo, sx) => moved(turnedX(geo, Math.PI), sx * 0.45, ly, 0);
    for (const sx of [-1, 1]) {
      const shell = turn([[0.22, 0], [0.214, 0.07], [0.17, 0.15], [0.09, 0.2], [0, 0.215]], 14, "#7e5630");
      shell.faces.forEach((f, k) => { if (k % 14 % 3 === 0) f.color = streak; });
      round.push(Art.crown(sx*0.45,ly-0.065,0,0.25,8));
      round.push(lashing(sx * 0.62, bar, 0, 1, 0, 0, 0.03), cupped(shell, sx), cupped(turn([[0, 0.195], [0.08, 0.182], [0.155, 0.135], [0.198, 0.06], [0.205, 0], [0.22, 0]], 14, "#ecd8ae", 0.25), sx));
      for (let k = 0; k < 3; k++) {
        const a = (k + 0.5) / 3 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        round.push(cupped(along(glowing(lathe({ profile: [[0.02, 0], [0, 0.003]], segments: 6, color: "#ffc060" }), 1), c * 0.14, 0.17, s * 0.14, c * 0.62, 0.78, s * 0.62), sx));
      }
    }
    geo = withJungle(shaded(round), (g) => {
      for (const sx of [-1, 1]) {
        liana(g, [[sx * 0.62, bar, 0], [sx * 0.6, bar + 2.6, up * 0.35], [sx * 0.63, bar + 5.2, up * 0.7], [sx * 0.62, HALL.h + 0.02, up]], 0.016, 0.022);
        for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + 0.5; liana(g, [[sx * 0.45 + Math.cos(a) * 0.215, ly + 0.005, Math.sin(a) * 0.215], [sx * 0.45, bar - 0.02, 0]], 0.008); }
        sprig(g, sx * 0.74, bar, 0, sx, -0.25, 0.2, 3, 0.22, rand);
      }
      sprig(g, 0, bar + 0.02, 0, 0, 1, 0.15, 5, 0.24, rand);
      sprig(g, -0.2, bar, 0.02, -0.3, -0.5, 1, 2, 0.18, rand);
      sprig(g, 0.22, bar, -0.02, 0.3, -0.5, -1, 2, 0.18, rand);
    });
    poolLamps.set(up, geo);
    return geo;
  };
  // The lamp's flames, the same over every table: one geometry, so they draw as one.
  const poolFlames = cached(() => {
    const lit = [];
    for (const sx of [-1, 1]) lit.push(moved(turn([[0, 0], [0.05, 0.035], [0.042, 0.09], [0, 0.16]], 8, "#ffe671"), sx * 0.45, POOL_LAMP_Y - 0.06, 0), moved(turn([[0, 0], [0.028, 0.03], [0.022, 0.07], [0, 0.11]], 6, "#fff0c0"), sx * 0.45, POOL_LAMP_Y - 0.05, 0));
    const glow = unshadowed(merge(...lit));
    for (const f of glow.faces) f.emissive = 1;
    return glow;
  });
  const poolTable = variants((i) => {
    const { log, withJungle, sprig } = BL.hubModels;
    const { L, W, y } = POOL, felt = i ? "#3f6a3a" : "#4a7a2e", round = [], flat = [], streak = hexToRgb("#4e3419"), meat = hexToRgb(CREAM), rand = mulberry32(5310 + i);
    flat.push(bevelBox({ w: L + 0.34, h: 0.18, d: W + 0.34, color: "#7e7266", bevel: 0.03, offset: { y: y - 0.13 } }));
    for (const sz of [-1, 1]) flat.push(moved(turnedY(daubZigzag(geometry(), -(L + 0.1) / 2, (L + 0.1) / 2, 0, 0.035, 12, 0.022, "#d9a53a", 0.15, 0.002), sz > 0 ? 0 : Math.PI), 0, y - 0.13, sz * (W / 2 + 0.171)));
    for (const sx of [-1, 1]) round.push(moved(turn([[0.3, 0], [0.32, 0.06], [0.24, 0.2], [0.2, 0.36], [0.24, 0.5], [0.34, y - 0.2], [0, y - 0.2]], 12, "#7a716a"), sx * (L / 2 - 0.36), 0, 0));
    // The moss, mottled lighter and darker in a dozen big soft patches, each a hair over the last.
    flat.push(box({ w: L, h: 0.02, d: W, color: felt, offset: { y: y - 0.01 } }));
    const moss = geometry(), tones = [tint(felt, 1.1), tint(felt, 0.9)].map(hexToRgb);
    for (let k = 0; k < 12; k++) {
      const cx = (rand() - 0.5) * (L - 0.7), cz = (rand() - 0.5) * (W - 0.55), q = 0.12 + rand() * 0.1, t0 = rand() * 3;
      face(moss, Array.from({ length: 9 }, (_, j) => { const a = t0 - j / 9 * Math.PI * 2; return pushVert(moss, cx + Math.cos(a) * q * 1.3, y + 0.002 + k * 0.0003, cz + Math.sin(a) * q); }), tones[k % 2]);
    }
    flat.push(moss);
    // Log rails and moss cushions, broken at the pockets.
    const rail = (x0, x1, z, horiz) => {
      const len = Math.abs(x1 - x0) - 0.12, mid = (x0 + x1) / 2, s = Math.sign(z);
      if (horiz) {
        flat.push(box({ w: len, h: 0.05, d: 0.05, color: felt, offset: { x: mid, y: y + 0.02, z: z - s * 0.025 } }));
        round.push(log(mid - len / 2 - 0.04, y - 0.012, z + s * 0.075, mid + len / 2 + 0.04, y - 0.012, z + s * 0.075, 0.075, "#5a3e24"));
      } else {
        flat.push(box({ w: 0.05, h: 0.05, d: len, color: felt, offset: { x: z - s * 0.025, y: y + 0.02, z: mid } }));
        round.push(log(z + s * 0.075, y - 0.012, mid - len / 2 - 0.04, z + s * 0.075, y - 0.012, mid + len / 2 + 0.04, 0.075, "#5a3e24"));
      }
    };
    for (const sz of [-1, 1]) { rail(-L / 2, 0, sz * W / 2, true); rail(0, L / 2, sz * W / 2, true); }
    for (const sx of [-1, 1]) rail(-W / 2, W / 2, sx * L / 2, false);
    flat.push(Art.nets(POOL));
    for (const [px, pz] of POOL.pockets) {
      const rim = torus(POOL.pocket + 0.01, 0.012, "#6b4a26", 0, 12, 4);
      rim.faces.forEach((f, k) => { if (Math.floor(k / 12) === 1) f.color = meat; else if (k % 3 === 0) f.color = streak; });
      round.push(moved(turn([[POOL.pocket, 0.02], [POOL.pocket * 0.8, -0.1], [0, -0.1]], 12, "#140c06"), px, y, pz), moved(rim, px, y + 0.05, pz));
    }
    // Bone diamonds along the logs' tops, each a shaft between two knuckled ends.
    const bone = (x, z, across) => flat.push(...[box({ w: 0.03, h: 0.006, d: 0.008, color: BONE }), ...[-1, 1].map((s) => box({ w: 0.008, h: 0.007, d: 0.02, color: BONE, offset: { x: s * 0.015 } }))].map((p) => moved(across ? turnedY(p, Math.PI / 2) : p, x, y + 0.064, z)));
    for (let k = 1; k < 8; k++) if (k !== 4) for (const sz of [-1, 1]) bone(-L / 2 + k * L / 8, sz * (W / 2 + 0.075), false);
    for (let k = 1; k < 4; k++) for (const sx of [-1, 1]) bone(sx * (L / 2 + 0.075), -W / 2 + k * W / 4, true);
    flat.push(box({ w: 0.012, h: 0.003, d: 0.012, color: "#fff3d2", offset: { x: -L / 4, y: y + 0.006 } }));
    // The lamp's flames (`poolFlames`); `up` is where its lianas meet the rock over the table, in the table's frame.
    const up = BAY_Z + 3.4 * Math.round((LAYOUT.pools[i].z - BAY_Z) / 3.4) - LAYOUT.pools[i].z, glow = poolFlames();
    // Ferns at the pedestals' feet, and under each corner of the slab a clump of glowing teal mushrooms by a fern tuft,
    // low under the rail and out of the game's view.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let j = 0; j < 3; j++) {
      const x = sx * (1.16 + j * 0.05), z = sz * (0.6 - (j % 2) * 0.09), h = [0.13, 0.19, 0.1][j], s = [0.045, 0.06, 0.035][j];
      round.push(moved(turn([[0.014, 0], [0.011, h], [0, h]], 6, "#cfe8e0", 0.3), x, 0, z), moved(lathe({ profile: [[0, h - 0.01], [s, h - 0.004], [s * 0.9, h + s * 0.35], [s * 0.5, h + s * 0.7], [0, h + s * 0.8]], segments: 8, color: "#46e0d0", emissive: 1 }), x, 0, z));
    }
    const body = withJungle(shaded(round, flat), (g) => {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) sprig(g, sx * (L / 2 - 0.36) + sx * 0.2, 0.02, sz * 0.24, sx * 0.4, 0.9, sz * 0.7, 3, 0.26, rand);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) sprig(g, sx * 1.2, 0.02, sz * 0.6, sx * 0.4, 1, sz * 0.3, 3, 0.2, rand);
    });
    return { body, glow, lamp: poolLamp(up) };
  });
  const poolBall = variants((k) => coconutBall(k === 0 ? "cue" : k === 8 ? "charred" : POOL_COLORS[k], POOL.r, k > 0));
  const poolCue = cached(() => {
    const { bamboo, lashing } = BL.hubModels;
    return shaded([
      bamboo(0, 0, 0, 0, 0, 0.74, 0.016, "#deb75e"), bamboo(0, 0, 0.72, 0, 0, 1.42, 0.0105), lashing(0, 0, 0.73, 0, 0, 1, 0.016),
      moved(turnedX(turn([[0.0105, 0], [0.0105, 0.025], [0.008, 0.036], [0, 0.04]], 8, BONE), Math.PI / 2), 0, 0, 1.42)
    ]);
  });
  const poolDot = cached(() => smooth(lathe({ profile: [[0, -0.0065], [0.0046, -0.0046], [0.0065, 0], [0.0046, 0.0046], [0, 0.0065]], segments: 8, color: CREAM, emissive: 0.5 })));
  // The pocket the guided shot drops in, lit: a ring of glowing banana gold lying flat, hung over its mouth.
  const poolRing = cached(() => unshadowed(torus(POOL.pocket + 0.02, 0.009, "#ffd23a", 1, 20, 5)));
  const dartBoard = cached(() => {
    const { withJungle, liana, sprig, sagPoints, log, lashing } = BL.hubModels, rand = mulberry32(5400);
    // A ring `n` pieces a sector.
    const K = 1.4, parts = [], round = [], byHand = DART.hand;
    const ring = (r0, r1, a0, a1, color, n = 3) => {
      const geo = geometry(), rgb = hexToRgb(color);
      for (let k = 0; k < n; k++) {
        const b0 = a0 + (a1 - a0) * k / n, b1 = a0 + (a1 - a0) * (k + 1) / n, at = (a, r) => pushVert(geo, Math.sin(a) * byHand(a, r), Math.cos(a) * byHand(a, r), 0.012);
        face(geo, [at(b0, r0), at(b1, r0), at(b1, r1), at(b0, r1)], rgb, { emissive: 0.06 });
      }
      return geo;
    };
    // Each single bed is split in growth rings a shade apart, so the log's rings show through its paint; the doubles
    // and trebles are chains of dots, red earth and bone by turns, on a band a shade darker than their bed.
    const RINGS = [["#6a4a2e", "#5e4128"], ["#b8863e", "#a87a38"]], chalk = geometry(), dots = geometry();
    const rings = (r0, r1, n, a0, a1, tones) => { for (let k = 0; k < n; k++) parts.push(ring(r0 + (r1 - r0) * k / n, r0 + (r1 - r0) * (k + 1) / n, a0, a1, tones[k % 2])); };
    const chain = (r0, r1, a0, a1, n, color) => {
      const r = (r0 + r1) / 2;
      for (let k = 0; k < n; k++) { const a = a0 + (a1 - a0) * (k + 0.5) / n; daubDot(dots, Math.sin(a) * byHand(a, r), Math.cos(a) * byHand(a, r), 0.0068, 0.0062, color, 0.08, a, 0.0126, 7); }
    };
    for (let i = 0; i < 20; i++) {
      const a0 = (i - 0.5) / 20 * Math.PI * 2, a1 = (i + 0.5) / 20 * Math.PI * 2, dark = i % 2 === 0, mid = i / 20 * Math.PI * 2, band = dark ? "#523822" : "#8e6630";
      rings(DART.outer, DART.tIn, 5, a0, a1, RINGS[dark ? 0 : 1]); parts.push(ring(DART.tIn, DART.tOut, a0, a1, band));
      rings(DART.tOut, DART.dIn, 3, a0, a1, RINGS[dark ? 0 : 1]); parts.push(ring(DART.dIn, DART.dOut, a0, a1, band));
      chain(DART.tIn, DART.tOut, a0, a1, 3, dark ? "#a8442a" : "#e8dcc0");
      chain(DART.dIn, DART.dOut, a0, a1, 4, dark ? "#a8442a" : "#e8dcc0");
      brushWord(chalk, String(DART.order[i]), Math.sin(mid) * 0.29, Math.cos(mid) * 0.29, 0.036, 0.0065, EARTH_CHALK, 0.12, 0.013);
    }
    parts.push(ring(DART.bull, DART.outer, 0, Math.PI * 2, "#a8442a", 16), ring(0, DART.bull, 0, Math.PI * 2, "#e8dcc0", 12), chalk, dots);
    // The log's checks, dark splits running in jagged from its bark and narrowing as they go, and a few old spear
    // holes, each a dark pit in a ring of pale splinters.
    const scars = geometry();
    for (const [a, r0, r1, wd] of [[2.6, 0.22, 0.372, 0.012], [4.4, 0.27, 0.372, 0.012], [0.9, 0.3, 0.372, 0.009]]) {
      const s = Math.sin(a), c = Math.cos(a), pts = [];
      for (let k = 0; k <= 4; k++) { const r = r1 - (r1 - r0) * k / 4, j = k % 2 ? 0.007 : -0.004; pts.push([s * r + c * j, c * r - s * j]); }
      daubTaper(scars, pts, (t) => wd * (1 - t) + 0.001, "#2a1a10", 0, 0.0134);
    }
    for (let k = 0; k < 6; k++) {
      const a = rand() * Math.PI * 2, r = 0.05 + rand() * 0.28, x = Math.sin(a) * r, y = Math.cos(a) * r, s = 0.005 + rand() * 0.004;
      daubDot(scars, x, y, s * 1.7, s * 1.5, "#c8a878", 0, a, 0.0132, 7);
      daubDot(scars, x, y, s, s, "#1a100a", 0, 0, 0.0136, 6);
    }
    parts.push(scars);
    // The log's face, one band a colour from the edge in: bark round its side and edge, a dark furrow, the broad bark
    // rim the numbers are chalked on, running out of round, a pale ring of sapwood, and the heartwood under the beds.
    const slice = lathe({ profile: [[0.37, -0.03], [0.37, 0.004], [0.35, 0.011], [0.335, 0.011], [0.246, 0.011], [0.24, 0.011], [0, 0.011]], segments: 40, color: "#000000" });
    const grain = ["#4a3420", "#4c2831", "#33241a", "#5e4128", "#d8b47a", "#b88a52"].map(hexToRgb), bark = hexToRgb("#3a2818");
    slice.faces.forEach((f, k) => { const band = Math.floor(k / 40); f.color = band < 3 && k % 3 === 0 ? bark : grain[band]; });
    for (let k = 0, v = slice.verts; k < v.length; k += 3) {
      const d = Math.hypot(v[k], v[k + 2]), a = Math.atan2(v[k + 2], v[k]), f = 1 + Math.max(0, d - 0.24) / 0.13 * (Math.sin(a * 2 + 0.7) * 0.04 + Math.sin(a * 5 + 2) * 0.02);
      v[k] *= f; v[k + 2] *= f;
    }
    parts.push(turnedX(slice, Math.PI / 2), Art.darts());
    // The buckskin in its frame of poles, and its paint a few millimetres proud of it.
    const W = 1.96, H = 1.0, art = geometry();
    round.push(moved(hide(W, H, "buck", 5401), 0, 0, -0.05));
    for (const y of [-0.5, 0.49]) round.push(log(-1.06, y, -0.02, 1.06, y, -0.02, 0.034, "#5a3e24"));
    for (const x of [-0.99, 0.99]) round.push(log(x, -0.6, -0.035, x, 0.58, -0.035, 0.034, "#5a3e24"));
    for (const x of [-0.99, 0.99]) for (const y of [-0.5, 0.49]) round.push(lashing(x, y, -0.025, 0, 1, 0, 0.038));
    brushWord(art, "DARTS", -0.68, 0.3, 0.11, 0.02, "#b8402e", 0.25);
    brushWord(art, "OOGA", 0.68, 0.3, 0.11, 0.02, "#b8402e", 0.25);
    daubHand(art, -0.7, -0.22, 0.28, 0.12, "#b8402e", 0.22);
    MARK.ooga(art, 0.72, -0.22, 0.29, "spear", "#2a1c12", 0.02, 0, -1);
    for (const sx of [-1, 1]) daubZigzag(art, sx * 0.68 - 0.21, sx * 0.68 + 0.21, -0.38, 0.025, 5, 0.016, "#2a1c12", 0.02);
    parts.push(moved(art, 0, 0, -0.043));
    return withJungle(shaded(round, parts), (geo) => {
      liana(geo, sagPoints(-1.0, 0.5, 0.02, 1.0, 0.5, 0.02, 0.04, 10), 0.018, 0.016);
      // The lacing from the hide's drawn-in edges out to the poles.
      for (const v of [0.25, 0.5, 0.75]) for (const sx of [-1, 1]) liana(geo, [[sx * W / 2 * (1 - 0.12 * Math.sin(Math.PI * v)), (v - 0.5) * H, -0.05], [sx * 0.99, (v - 0.5) * H, -0.035]], 0.007, 0.007, "#c9a36a");
      for (const u of [0.2, 0.4, 0.6, 0.8]) for (const sy of [-1, 1]) liana(geo, [[(u - 0.5) * W, sy * H / 2 * (1 - 0.12 * Math.sin(Math.PI * u)), -0.05], [(u - 0.5) * W, sy > 0 ? 0.49 : -0.5, -0.02]], 0.007, 0.007, "#c9a36a");
      for (const sx of [-1, 1]) {
        liana(geo, [6, 20, 38, 55, 68, 78].map((deg, k) => [sx * 0.425 * Math.cos(deg * Math.PI / 180), 0.425 * Math.sin(deg * Math.PI / 180), k ? 0.045 + k * 0.004 : -0.04]), 0.03, 0.005, "#f2e8d0");
        sprig(geo, sx * 1.0, 0.5, 0.03, sx, -0.3, 0.35, 4, 0.2, rand);
      }
    });
  });
  // A dart, its point at the origin aimed along -z: a sharpened bone barrel bound with a strip of hide, and three
  // feather flights at its tail, 0.14 long.
  const dart = cached(() => shaded([
    turnedX(turn([[0, 0], [0.0025, 0.022], [0.0055, 0.03], [0.0065, 0.06], [0.005, 0.09], [0.0035, 0.1], [0.003, 0.14], [0, 0.14]], 8, BONE), Math.PI / 2),
    moved(turnedX(turn([[0.0068, 0], [0.0068, 0.022], [0, 0.022]], 8, "#6b4a26"), Math.PI / 2), 0, 0, 0.04)
  ], [0, 1, 2].map((k) => turnedZ(moved(turnedX(prism([[0, 0], [0.012, 0.012], [0.018, 0.04], [0.014, 0.052], [0, 0.05]], 0.0015, k ? "#a8442a" : "#f2e8d0"), Math.PI / 2), 0, 0, 0.09), k * Math.PI * 2 / 3))));
  // The throw line: a log half sunk in the floor across the thrower's toes.
  const dartOche = cached(() => shaded([BL.hubModels.log(-0.45, 0, -0.2, 0.45, 0, -0.2, 0.055)]));
  // The darts' sights, glowing bone laid on the board's face (+z): `line` a hairline across it along x, 0.3 either
  // side of its middle, on a dark core so it reads over bone and ochre alike (the game turns it upright for the
  // sweep across); `ring` a small ring, 0.03 round, where the lines cross and round the bull on a 50 checkout; `lit`
  // a gold ring round the number chalked at the top of the board and a knapped point under it toward its bed, turned
  // by the game to the number it lights.
  const dartSight = cached(() => {
    const line = merge(box({ w: 0.6, h: 0.009, d: 0.002, color: "#1c1410" }), box({ w: 0.6, h: 0.0036, d: 0.002, color: "#fff4d8", emissive: 1, offset: { x: 0, y: 0, z: 0.0015 } }));
    const ring = turnedX(torus(0.03, 0.0032, "#fff4d8", 1, 20, 5), Math.PI / 2);
    const lit = merge(moved(turnedX(torus(0.032, 0.0045, "#ffd23a", 1, 20, 5), Math.PI / 2), 0, 0.29, 0), prism(ccw([[0, 0.247], [0.014, 0.263], [-0.014, 0.263]]), 0.003, "#ffd23a", 1));
    return { line: unshadowed(line), ring: unshadowed(ring), lit: unshadowed(lit) };
  });

  // ---- the staff's uniforms ---------------------------------------------------------------------------------
  // The game-room gorillas are the arcade's staff and dress as one crew: hide dyed staff red, trimmed with banana-gold
  // braid, charcoal facings and bone buttons in the manner of an old livery, the arcade's gold token for a badge, and
  // each role's own piece. Hats sit on the Agent's head (its frame: the skull block spans x -0.3..0.3, y 0..0.6 and
  // z -0.17..0.34, the crest rising to 0.86 down the middle and the brow jutting to z 0.43 just under y 0.52): 0 the
  // gamemaster's tall ringmaster's hat, red with a gold band and token, a charcoal brim and a plume; 1 the staff's red
  // cap on a charcoal band between two gold rings, a gold chin cord buttoned at its sides, its rounded visor rimmed in
  // gold over a charcoal underside, the token on its front (the token attendant, the prize clerk and the deck's
  // attendant); 2 the mechanic's, the same cap with a shorter visor and its goggles pushed up on it; 3 the snack
  // runner's paper soda-jerk cap with a red band. Vests fit the Agent's chest frame (the torso spans x -5U..5U,
  // y 0..12U, z -3.5U..3.5U, U = 0.086, the shoulder mounds x 3U..7U either side, y 8U..13U, z -2.5U..2.5U;
  // knuckle-walking, its back faces up, so the token on the back and the braid carry the look from above): 0 the
  // gamemaster's tailcoat, 1 the token attendant's vest and change apron, 2 the mechanic's vest and tool belt, 3 the
  // snack runner's vest under a long white apron, 4 the staff vest itself (`uniformParts`); `staffProp` is what each
  // one holds.
  const AU = 0.086;
  const WEAR_HIDE = "#7a4a26";
  const WEAR_DARK = "#4a2e18";
  const WEAR_OCHRE = "#d9a441";
  // The staff's feathers (and the prize crown's), [light, dark] rgb: red, bone-white, ochre and the charcoal a white
  // one is tipped in, a redder red and a paler white than the machines' `FEATHERS`.
  const FEATHER_TONES = [["#fc5841", "#8a2a1c"], ["#f2e8d0", "#b8a888"], ["#e0a040", "#9a6220"], ["#269b96", "#1e1a18"]].map((p) => p.map(hexToRgb));
  // A cap's visor seen from above, `reach` out from its back edge at the origin and 0.6 across, `k` times that: a
  // squared-off oval (a superellipse of power 2.5), so it reads as a soft bill rather than a slab. Convex, [x, ahead].
  const visorOutline = (reach, k) => ccw(Array.from({ length: 15 }, (_, n) => {
    const t = n / 14 * Math.PI, c = Math.cos(t);
    return [Math.sign(c) * Math.abs(c) ** 0.8 * 0.3 * k, Math.sin(t) ** 0.8 * reach * k];
  }));
  // The visor, thin: red over a gold rim a little wider and a charcoal underside, its back edge sunk in the crown's
  // band (every corner inside the crown) and drooping `droop` over the brow. In the head's frame.
  const visor = (reach, droop) => {
    const lay = (k, d, y, color) => moved(turnedX(prism(visorOutline(reach, k), d, color), Math.PI / 2), 0, y, 0);
    return moved(turnedX(merge(lay(1.06, 0.02, 0, STAFF_GOLD), lay(1, 0.026, 0.009, STAFF_RED), lay(0.93, 0.012, -0.011, STAFF_INK)), droop), 0, 0.585, 0.23);
  };
  // The chin cord across the cap's front just over the visor, [x, z] round the band, and its two side buttons.
  const CHIN_CORD = [[-0.34, 0.23], [-0.2, 0.385], [0, 0.44], [0.2, 0.385], [0.34, 0.23]];
  const staffHat = variants((i) => {
    if (i === 0) {
      // The crown rises from a charcoal brim with its edge turned up, a gold band round its foot with the token on
      // its front, and a plume of red and bone-white feathers sweeping up and back from the band's right side.
      const z = 0.06, round = [
        turn([[0.3, 0.6], [0.285, 0.8], [0.3, 1.18], [0.315, 1.25], [0, 1.26]], 14, STAFF_RED), turn([[0.306, 0.63], [0.3, 0.78]], 14, STAFF_GOLD),
        turn([[0.29, 0.6], [0.47, 0.588], [0.5, 0.615], [0.48, 0.64], [0.3, 0.628]], 16, STAFF_INK), moved(torus(0.312, 0.014, STAFF_INK, 0, 14, 4), 0, 1.245, 0),
        ...staffToken(0.085).map((p) => moved(p, 0, 0.7, 0.304))
      ].map((p) => moved(p, 0, 0, z));
      return BL.hubModels.withJungle(shaded(round, [Art.headwear(i)]), (g) => {
        for (const [dx, len, tone] of [[0.25, 0.5, 1], [0.55, 0.42, 0], [0.05, 0.38, 0]]) leafBlade(g, 0.28, 0.72, z - 0.08, dx, 1, -0.45, 1, 0, 0.2, len, 0.42, FEATHER_TONES[tone]);
      });
    }
    if (i === 3) {
      // Folded paper, flat-topped over the crest, a red band round its foot and the token pinned on its side.
      return shaded(staffToken(0.06).map((p) => moved(turnedY(p, Math.PI / 2), 0.27, 0.7, 0.06)), [
        Art.headwear(i),
        moved(prism(ccw([[-0.34, 0], [0.34, 0], [0.18, 0.36], [-0.18, 0.36]]), 0.62, APRON), 0, 0.55, 0.06),
        moved(prism(ccw([[-0.352, 0], [0.352, 0], [0.334, 0.075], [-0.334, 0.075]]), 0.635, STAFF_RED), 0, 0.555, 0.06),
        box({ w: 0.012, h: 0.02, d: 0.6, color: "#e4dccb", offset: { y: 0.915, z: 0.06 } })
      ]);
    }
    // The cap: a red crown over the crest on a charcoal band between two gold rings, a gold button on top, the chin
    // cord and the rounded visor; the mechanic's visor is shorter, so the goggles read over it.
    const z = 0.04, round = [
      turn([[0.37, 0.55], [0.37, 0.66], [0.335, 0.78], [0.23, 0.875], [0.11, 0.91], [0, 0.915]], 14, STAFF_RED), turn([[0.376, 0.56], [0.376, 0.645]], 14, STAFF_INK),
      ...[0.565, 0.625].map((y) => turn([[0.381, y], [0.381, y + 0.016]], 14, STAFF_GOLD)),
      moved(ball(0.035, STAFF_GOLD, 6), 0, 0.915, 0)
    ].map((p) => moved(p, 0, 0, z)), flat = [visor(i === 2 ? 0.36 : 0.44, 0.12)];
    for (let n = 1; n < CHIN_CORD.length; n++) flat.push(beam(CHIN_CORD[n - 1][0], 0.62, CHIN_CORD[n - 1][1], CHIN_CORD[n][0], 0.62, CHIN_CORD[n][1], 0.012, STAFF_GOLD));
    for (const s of [-1, 1]) round.push(moved(ball(0.018, STAFF_GOLD, 6), s * 0.34, 0.62, 0.22));
    if (i === 1) round.push(...staffToken(0.075).map((p) => moved(p, 0, 0.73, z + 0.345)));
    else {
      // The mechanic's goggles, pushed up onto the crown on a charcoal strap: brass rims round dark glass, looking up.
      const brass = "#9a7a44";
      round.push(moved(turn([[0.366, 0.69], [0.352, 0.77]], 14, STAFF_INK), 0, 0, z));
      for (const s of [-1, 1]) for (const p of [torus(0.07, 0.02, brass, 0, 12, 5), turn([[0, 0.004], [0.062, 0.004], [0.055, 0.014], [0, 0.016]], 10, "#3d6266", 0.3)]) round.push(moved(turnedX(p, 1.02), s * 0.11, 0.745, z + 0.36));
      flat.push(beam(-0.045, 0.745, z + 0.375, 0.045, 0.745, z + 0.375, 0.02, brass));
    }
    // Pull the excess rear dome forward around the shallower skull. Taper the take-in to zero at its square
    // corners so they and the crest stay covered; keep the front, visor, width and height as authored.
    flat.push(Art.headwear(i));
    const cap = shaded(round, flat);
    for (let n = 0; n < cap.verts.length; n += 3) {
      const x = cap.verts[n], z = cap.verts[n + 2];
      if (z < 0) cap.verts[n + 2] = z * (1 - 0.3 * Math.max(0, 1 - x * x / (0.24 * 0.24)));
    }
    return cap;
  });
  // A tooth or fang `len` long hanging down from its top at the origin, a charm for the prize crown. A round part.
  const charmTooth = (len, r) => turn([[0, 0], [r, 0], [r * 0.85, -len * 0.4], [0, -len]], 6, BONE);
  // The staff's colours: hide dyed red, banana-gold braid, charcoal, and the canvas of shirts and aprons.
  const STAFF_RED = "#cc3538";
  const STAFF_GOLD = "#ffd065";
  const STAFF_INK = "#201931";
  const CANVAS = "#efe6cc";
  const APRON = "#f7f2e4";
  // The arcade's token, the staff's badge: a gold coin with a red ring inset round a raised gold boss, `r` across,
  // facing +z from the origin. Round parts.
  const staffToken = (r) => [
    turn([[0, 0], [r, 0], [r, 0.12 * r], [0, 0.12 * r]], 12, STAFF_GOLD),
    turn([[r * 0.7, 0.12 * r], [r * 0.7, 0.16 * r], [r * 0.45, 0.16 * r], [r * 0.45, 0.12 * r]], 12, STAFF_RED),
    turn([[r * 0.32, 0.12 * r], [r * 0.26, 0.24 * r], [0, 0.26 * r]], 10, STAFF_GOLD)
  ].map((p) => turnedX(p, Math.PI / 2));
  // A panel of dyed hide and a strip of braid (or any flat box) at (x, y, z), in the chest's frame.
  const dyed = (w, h, d, x, y, z, color = STAFF_RED) => bevelBox({ w, h, d, color, bevel: 0.2 * AU, offset: { x, y, z } });
  const braid = (w, h, d, x, y, z, color = STAFF_GOLD) => box({ w, h, d, color, offset: { x, y, z } });
  // A line of braid `w` thick between two points of the chest's frame, all given in U.
  const piping = (ax, ay, az, bx, by, bz, w = 0.45, color = STAFF_GOLD) => beam(ax * AU, ay * AU, az * AU, bx * AU, by * AU, bz * AU, w * AU, color);
  // The shoulder yoke, one a side: hide cut to the shoulder's section in (z, y) and stood across x from beside the
  // neck to just outside the mound, closing the gap between the vest's top and the shoulder: over the mound's front,
  // top, back and outer face, its foot below the mound's underside. Its front and back sit a hair inside the panels'
  // outer faces, so where a panel overlaps it the panel's own edge is the seam, piped in gold.
  const YOKE = ccw([[2.9, 7.8], [4.0, 10.6], [4.0, 11.9], [3.0, 13.4], [1.2, 13.75], [-2.0, 13.75], [-3.6, 13.3], [-4.0, 11.9], [-4.0, 10.6], [-2.9, 7.8]].map(([z, y]) => [z * AU, y * AU]));
  const yoke = (s) => sideShape(YOKE, s * 5.2 * AU, 4.4 * AU, STAFF_RED);
  // A front panel, side `s`: tailored, its hem cut to a point at the front edge, its neckline a V from `neck` up to
  // the yoke's inner edge and its top sloping down to the side seam. Outline in U, [x, y].
  const frontPanel = (s, neck) => moved(prism(ccw([[1.2, 1.9], [5.3, 2.7], [5.3, 11.2], [3.0, 11.9], [1.2, neck]].map(([x, y]) => [s * x * AU, y * AU])), 0.6 * AU, STAFF_RED), 0, 0, 3.8 * AU);
  // The staff's vest over the Agent's chest, as livery: a back panel, two tailored front panels either side of a
  // canvas shirt front under charcoal collar points, a panel under each arm, a yoke over each shoulder and a charcoal
  // stand collar behind, all red hide; gold braid along the hems (a bone line over it), the front edges, the
  // neckline, the yoke seams and across the back; with `coat` false two rows of bone buttons and a charcoal shoulder
  // board edged in gold on each yoke; the token on the back (the side a knuckle-walker shows most) and, with
  // `badge`, a name badge on the chest. The tailcoat (`coat`) closes higher for its frogging and wears epaulettes.
  // Returns [round, flat] for `shaded`.
  const uniformParts = (badge, coat = false) => {
    const y0 = 2.6 * AU, y1 = 11.8 * AU, mid = (y0 + y1) / 2, h = y1 - y0, neck = coat ? 11.2 : 9.6, flat = [];
    const round = staffToken(2.3 * AU).map((p) => moved(turnedY(p, Math.PI), 0, 7.6 * AU, -4.1 * AU));
    flat.push(dyed(10.6 * AU, h, 0.6 * AU, 0, mid, -3.8 * AU), dyed(7 * AU, h - AU, 0.4 * AU, 0, mid + 0.5 * AU, 3.62 * AU, CANVAS), dyed(6.2 * AU, 1.6 * AU, 1.9 * AU, 0, 12 * AU, -3 * AU, STAFF_INK));
    flat.push(braid(10.8 * AU, 0.6 * AU, 0.7 * AU, 0, y0 + 0.3 * AU, -3.85 * AU), braid(10.8 * AU, 0.2 * AU, 0.5 * AU, 0, y0 + 1 * AU, -3.95 * AU, BONE));
    flat.push(braid(14.6 * AU, 0.5 * AU, 0.7 * AU, 0, 11.5 * AU, -3.85 * AU), braid(6.4 * AU, 0.3 * AU, 2 * AU, 0, 12.75 * AU, -3 * AU));
    for (const s of [-1, 1]) {
      flat.push(frontPanel(s, neck), yoke(s), dyed(0.6 * AU, 7 * AU, 7.6 * AU, s * 5.3 * AU, 6.5 * AU, 0));
      flat.push(braid(0.5 * AU, (neck - 2.1) * AU, 0.5 * AU, s * 1.4 * AU, (neck + 2.1) / 2 * AU, 4.15 * AU), piping(s * 1.4, neck - 0.1, 4.15, s * 3.05, 11.75, 4.15));
      flat.push(piping(s * 1.3, 2.15, 4.15, s * 5.3, 2.95, 4.15, 0.5), piping(s * 1.3, 2.75, 4.15, s * 5.3, 3.55, 4.15, 0.2, BONE));
      // The yoke seams: along the front panel's top and down its outer edge, round the armhole.
      flat.push(piping(s * 5.25, 11.2, 4.12, s * 3.05, 11.85, 4.12, 0.35), piping(s * 5.32, 7.9, 4.12, s * 5.32, 11.2, 4.12, 0.35));
      // The collar's charcoal points over the shirt, and a gold welt pocket at the hip.
      flat.push(moved(prism(ccw([[s * 0.9 * AU, 11.9 * AU], [s * 2.9 * AU, 11.9 * AU], [s * 1.35 * AU, 10.3 * AU]]), 0.3 * AU, STAFF_INK), 0, 0, 4.3 * AU), braid(1.7 * AU, 0.28 * AU, 0.3 * AU, s * 3.4 * AU, 4.4 * AU, 4.15 * AU));
      if (!coat) {
        flat.push(braid(4 * AU, 0.4 * AU, 2.3 * AU, s * 5.3 * AU, 13.75 * AU, 0.1 * AU), dyed(3.8 * AU, 0.45 * AU, 2 * AU, s * 5.3 * AU, 13.9 * AU, 0.1 * AU, STAFF_INK));
        round.push(moved(ball(0.3 * AU, BONE, 6), s * 3.85 * AU, 14.2 * AU, 0.1 * AU));
        for (const y of [4.4, 6.2, 8]) round.push(moved(ball(0.3 * AU, BONE, 6), s * 2.1 * AU, y * AU, 4.2 * AU));
      }
    }
    if (badge) flat.push(braid(2.1 * AU, 1.1 * AU, 0.3 * AU, -3.2 * AU, 9.4 * AU, 4.2 * AU, CANVAS), braid(1.6 * AU, 0.24 * AU, 0.1 * AU, -3.2 * AU, 9.6 * AU, 4.38 * AU, STAFF_RED), braid(1.1 * AU, 0.18 * AU, 0.1 * AU, -3.4 * AU, 9.15 * AU, 4.38 * AU, STAFF_INK));
    return [round, flat];
  };
  const staffVest = variants((i) => {
    const [round, flat] = uniformParts(i === 1 || i === 2 || i === 4, i === 0);
    flat.push(Art.uniform(i));
    const thread = ["#ffcf4e", "#7fe6ba", "#70cfff", "#ff9177", "#e99cfc"][i];
    for (const side of [-1, 1]) for (const y of [0.74, 0.802]) {
      flat.push(moved(turnedZ(box({ w: 0.13, h: 0.028, d: 0.035, color: thread, emissive: 0.42 }), -side * 0.32),
        side * 0.29, y, 0.376));
    }
    if (i === 0) {
      // The gamemaster's tailcoat: gold frogging across the front with bone toggles, gold epaulettes fringed down the
      // arms over the yokes, a canvas jabot at the throat, and two tails edged in gold hanging from the waist behind.
      for (const y of [5.3, 7, 8.7, 10.4]) for (const s of [-1, 1]) {
        flat.push(braid(3.3 * AU, 0.42 * AU, 0.8 * AU, s * 3.15 * AU, y * AU, 3.9 * AU));
        round.push(moved(ball(0.36 * AU, BONE, 6), s * 1.75 * AU, y * AU, 4.3 * AU));
      }
      for (const s of [-1, 1]) {
        flat.push(dyed(4.3 * AU, 0.7 * AU, 5.2 * AU, s * 5.6 * AU, 13.85 * AU, -0.3 * AU, STAFF_GOLD));
        for (let k = 0; k < 5; k++) flat.push(moved(turnedY(prism(ccw([[-0.55 * AU, 0.2 * AU], [0.55 * AU, 0.2 * AU], [0, -(k % 2 ? 1.9 : 1.4) * AU]]), 0.4 * AU, STAFF_GOLD), Math.PI / 2), s * 7.75 * AU, 13.6 * AU, (-2.9 + k * 1.3) * AU));
        const outline = (pts) => ccw(pts.map(([x, y]) => [s * x * AU, y * AU]));
        flat.push(moved(prism(outline([[0.2, 3.5], [5.25, 3.5], [4.6, -3.95], [2.35, -5.45]]), 0.4 * AU, STAFF_GOLD), 0, 0, -4.75 * AU), moved(prism(outline([[0.5, 3.2], [4.9, 3.2], [4.3, -3.6], [2.4, -5]]), 0.5 * AU, STAFF_RED), 0, 0, -5.05 * AU));
      }
      flat.push(moved(prism(ccw([[-0.9 * AU, 0], [0.9 * AU, 0], [0, -2.2 * AU]]), 0.5 * AU, CANVAS), 0, 11.6 * AU, 4.05 * AU));
    } else if (i === 1) {
      // The token attendant's canvas change apron, three pouches of tokens on it, and a bone whistle on a gold cord.
      flat.push(dyed(8.6 * AU, 7.6 * AU, 0.4 * AU, 0, 0.9 * AU, 4.35 * AU, CANVAS), braid(8.8 * AU, 0.6 * AU, 0.5 * AU, 0, -2.6 * AU, 4.45 * AU, STAFF_RED), braid(8.8 * AU, 0.6 * AU, 0.5 * AU, 0, 4.6 * AU, 4.45 * AU));
      for (const x of [-2.8, 0, 2.8]) {
        flat.push(dyed(2.3 * AU, 2 * AU, AU, x * AU, 0.3 * AU, 4.95 * AU));
        for (const dx of [-0.45, 0.4]) round.push(moved(turnedX(turn([[0, 0], [0.55 * AU, 0], [0.55 * AU, 0.2 * AU], [0, 0.2 * AU]], 8, STAFF_GOLD), Math.PI / 2), (x + dx) * AU, 1.45 * AU, 4.75 * AU));
      }
      for (const s of [-1, 1]) flat.push(beam(s * 2.6 * AU, 11.9 * AU, 4.2 * AU, 1.5 * AU, 8.6 * AU, 4.45 * AU, 0.22 * AU, STAFF_GOLD));
      round.push(moved(turnedZ(turn([[0, -0.8 * AU], [0.42 * AU, -0.8 * AU], [0.42 * AU, 0.8 * AU], [0, 0.8 * AU]], 8, BONE), Math.PI / 2), 1.2 * AU, 8.9 * AU, 4.6 * AU));
    } else if (i === 2) {
      // The mechanic's tool belt: leather round the waist with a gold buckle, a stone hammer hung head up in a loop, a
      // pouch with a bone driver standing in it, and a red-striped rag.
      for (const z of [-1, 1]) flat.push(dyed(10.4 * AU, 1.4 * AU, 0.5 * AU, 0, 2.9 * AU, z * 4.15 * AU, WEAR_DARK));
      for (const s of [-1, 1]) flat.push(dyed(0.5 * AU, 1.4 * AU, 8.3 * AU, s * 5.65 * AU, 2.9 * AU, 0, WEAR_DARK));
      flat.push(braid(1.3 * AU, 1.1 * AU, 0.3 * AU, 0, 2.9 * AU, 4.45 * AU), beam(4.1 * AU, 3.4 * AU, 4.6 * AU, 4.1 * AU, -2.4 * AU, 4.7 * AU, 0.45 * AU, TIMBER),
        dyed(2.4 * AU, AU, AU, 4.1 * AU, 3.9 * AU, 4.6 * AU, "#6f6a64"), dyed(2.1 * AU, 2 * AU, 1.2 * AU, -2.2 * AU, 1.5 * AU, 4.8 * AU, WEAR_HIDE), dyed(1.7 * AU, 3.4 * AU, 0.25 * AU, -4.4 * AU, 1.1 * AU, 4.5 * AU, CANVAS));
      for (const y of [0.1, 1.2]) flat.push(braid(1.75 * AU, 0.3 * AU, 0.3 * AU, -4.4 * AU, y * AU, 4.6 * AU, STAFF_RED));
      round.push(moved(turnedZ(boneBar(2.2 * AU, 0.2 * AU), Math.PI / 2), -1.7 * AU, 3.2 * AU, 4.85 * AU));
    } else if (i === 3) {
      // The snack runner's long white apron, skirt and bib, banded red at the hem and the waist, on straps up over the
      // yokes' fronts onto the shoulders; a gold bow at the collar and the name badge on the bib.
      flat.push(dyed(8 * AU, 9.4 * AU, 0.35 * AU, 0, -0.3 * AU, 4.35 * AU, APRON), dyed(5.2 * AU, 6.4 * AU, 0.35 * AU, 0, 7.8 * AU, 4.3 * AU, APRON));
      flat.push(braid(8.2 * AU, 0.7 * AU, 0.45 * AU, 0, -4.2 * AU, 4.4 * AU, STAFF_RED), braid(8.2 * AU, 0.35 * AU, 0.45 * AU, 0, -3.35 * AU, 4.4 * AU), braid(8.2 * AU, 0.6 * AU, 0.45 * AU, 0, 4.4 * AU, 4.45 * AU, STAFF_RED));
      for (const s of [-1, 1]) {
        flat.push(piping(s * 2.4, 10.9, 4.35, s * 3.6, 12.3, 4.15, 0.35, APRON), piping(s * 3.6, 12.3, 4.15, s * 3.8, 13.6, 3.2, 0.35, APRON), piping(s * 3.8, 13.6, 3.2, s * 3.6, 13.95, 1.4, 0.35, APRON));
        flat.push(moved(prism(ccw([[0, 0], [s * 1.3 * AU, 0.6 * AU], [s * 1.3 * AU, -0.6 * AU]]), 0.4 * AU, STAFF_GOLD), 0, 11.9 * AU, 4.45 * AU));
      }
      round.push(moved(ball(0.35 * AU, STAFF_GOLD, 6), 0, 11.9 * AU, 4.6 * AU));
      flat.push(braid(2.1 * AU, 1.1 * AU, 0.3 * AU, -1.2 * AU, 9.2 * AU, 4.55 * AU), braid(1.6 * AU, 0.24 * AU, 0.1 * AU, -1.2 * AU, 9.4 * AU, 4.72 * AU, STAFF_RED));
    }
    // 4: the staff vest alone, for the prize clerk and the deck's attendant.
    return shaded(round, flat);
  });
  // What the staff hold, each gripped in a fist at the origin: 0 the gamemaster's bone megaphone and 1 the mechanic's
  // wrench, both standing out along +z (the arm's forward when it hangs); 2 the snack runner's tray of coconut drinks,
  // level about its middle; 3 the prize clerk's roll of tickets with a strip of them hanging down its front; 4 the deck
  // attendant's feather duster, along +z.
  const staffProp = variants((i) => {
    const lengthwise = (parts) => parts.map((p) => turnedX(p, Math.PI / 2));
    if (i === 0) return shaded(lengthwise([
      Art.horn(),
      turn([[0.035, -0.02], [0.045, 0.1], [0.11, 0.33], [0.2, 0.54], [0.225, 0.56]], 12, BONE),
      turn([[0.225, 0.56], [0.2, 0.565], [0.1, 0.36], [0.045, 0.14], [0, 0.13]], 12, "#4a3526"),
      moved(torus(0.108, 0.013, STAFF_RED, 0, 12, 5), 0, 0.31, 0), moved(torus(0.216, 0.015, STAFF_GOLD, 0.58, 14, 5), 0, 0.555, 0),
      moved(torus(0.048, 0.012, STAFF_GOLD, 0, 10, 4), 0, 0.1, 0)
    ]));
    if (i === 1) return shaded(lengthwise([Art.spanner(), turn([[0, -0.06], [0.032, -0.06], [0.03, 0.34], [0, 0.34]], 8, BONE), ...[0, 0.08, 0.23].map((y) => moved(torus(0.034, 0.01, y > 0.2 ? STAFF_GOLD : STAFF_RED, 0.36, 8, 4), 0, y, 0))]),
      lengthwise([box({ w: 0.17, h: 0.07, d: 0.06, color: "#89b3cb", offset: { y: 0.37 } }), ...[-1, 1].map((s) => box({ w: 0.045, h: 0.12, d: 0.06, color: "#89b3cb", offset: { x: s * 0.062, y: 0.46 } }))]));
    if (i === 2) {
      const cups = [[-0.17, 0.09], [0.16, 0.11], [0.01, -0.18]], round = [turn([[0, 0], [0.4, 0], [0.43, 0.045], [0.4, 0.05], [0, 0.035]], 16, TIMBER), moved(torus(0.42, 0.016, STAFF_GOLD, 0, 18, 4), 0, 0.045, 0)];
      for (const [x, z] of cups) round.push(moved(turn([[0, 0.035], [0.06, 0.037], [0.09, 0.08], [0.1, 0.15], [0.088, 0.153], [0.078, 0.09], [0, 0.08]], 10, "#6b4a26"), x, 0, z), moved(turn([[0, 0.14], [0.086, 0.14]], 10, CREAM), x, 0, z));
      for (const [x, z] of cups) round.push(moved(torus(0.097, 0.007, "#61efdc", 0.8, 10, 4), x, 0.131, z));
      round.push(Art.tray(cups));
      return shaded(round, cups.map(([x, z]) => beam(x + 0.03, 0.12, z, x + 0.07, 0.3, z + 0.02, 0.014, "#a1ef89")));
    }
    if (i === 3) {
      const flat = [Art.spool()];
      for (let k = 0; k < 4; k++) flat.push(box({ w: 0.13, h: 0.082, d: 0.008, color: k % 2 ? "#ffe671" : "#ff743c", offset: { y: -0.02 - k * 0.09, z: 0.188 } }), box({ w: 0.09, h: 0.012, d: 0.004, color: "#8a3a1c", offset: { y: -0.02 - k * 0.09, z: 0.194 } }));
      return shaded([moved(turnedZ(turn([[0, -0.075], [0.085, -0.075], [0.085, 0.075], [0, 0.075]], 12, "#ff743c"), Math.PI / 2), 0, 0.03, 0.1)], flat);
    }
    // The duster: a bamboo handle with a red and gold binding, and a tuft of red, bone and ochre feathers.
    return BL.hubModels.withJungle(shaded(lengthwise([
      Art.brush(),
      turn([[0.022, -0.08], [0.02, 0.62], [0, 0.63]], 8, "#deb75e"), ...[0.16, 0.38].map((y) => moved(torus(0.022, 0.006, "#a88a48", 0, 8, 4), 0, y, 0)),
      turn([[0.024, 0.56], [0.03, 0.6], [0.03, 0.66], [0.022, 0.68]], 8, STAFF_RED), moved(torus(0.03, 0.008, STAFF_GOLD, 0.58, 8, 4), 0, 0.6, 0)
    ])), (g) => {
      for (let k = 0; k < 9; k++) {
        const a = k / 9 * Math.PI * 2, sp = k % 3 === 0 ? 0.15 : 0.45, c = Math.cos(a), s = Math.sin(a);
        leafBlade(g, c * 0.02, s * 0.02, 0.66, c * sp, s * sp, 1, c, s, 0, 0.3 + (k % 2) * 0.06, 0.55, FEATHER_TONES[k % 3]);
      }
    });
  });
  // A length of vine rope one metre long, centred on the origin, the claw's cable, which the scene stretches: a green
  // vine twisted with a paler one, their strands winding round it in a spiral.
  const VINE_ROPE = ["#3f6b2a", "#2f5424", "#7a9a48"].map(hexToRgb);
  const chainLink = cached(() => {
    const geo = lathe({ profile: Array.from({ length: 21 }, (_, k) => [0.017, k / 20 - 0.5]), segments: 6, color: "#3f6b2a" });
    geo.faces.forEach((f, k) => { f.color = VINE_ROPE[(Math.floor(k / 6) + k % 6) % 3]; });
    return smooth(geo);
  });
  const buildSteps = function* () {
    const slice = { until: 0, budget: BL.buildTasks.SLICE_MS };
    for (const build of [hall, haunt, lanterns, ceiling, stage, mezzanine, wheel, snackBar, prizeCounter, ropes, discoBall, speakers]) yield* build.steps(slice);
    return null;
  };
  Object.assign(BL.arcadeModels, {
    buildSteps,
    caveRoom, blockHall, blockWatchDoor, watchSignBoard, haunt, steelDoor, gargoyle, gargoyleLetter, GARGOYLE_EYES, gargoyleLaser, ARENA_TOTEMS, ironFence, IRON_FENCE, spotCan, spotRods, wheelAt, wheelStop, lanterns, ceiling, stage, mezzanine, wheel, clawMachine, claw, pinball, pinAt, airHockey, hockeyPieces, changer, ropes, retroFrames, retroStart, retroLine, ride, poolRing, dartSight, boardPost, pinFlipper, pinLight, pinTooth, pinRamp, clawMark, poolTable, poolBall, poolCue, poolDot, dartBoard, dart, dartOche, clawBooth, clawPrize, ticketStrip, fameBoard, fameFrame, prizeShelf, pennants, discoBall, speakers, tableProps, trashBin, ticketBucket, directory, wornPatch, backDoor, chainLink, prize, prizeCounter, staffHat, staffVest, staffProp, bulbFrame, zoneSign, posterFrame, posterArt, table, planterPot, hall, signFrame, rallyRepairBay, repairDriver, attractStart, bestLine, digit, board, skeeLane, skeeDot, hoopMachine, hoop, coconutShy, coconut, shyVine, coconutBall, balls, meter, arrow, snackBar
  });
})();
