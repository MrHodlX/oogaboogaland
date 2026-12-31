// The house round the shootout rink: stands, fans, both benches and the camera flashes, seen only by whoever is playing.
// Everyone is dealt once from shared parts, one instanced batch a part; each fan eases toward the mood in his own time.
(() => {
  "use strict";

  const BL = window.BL, M = BL.models, S = BL.scene, K = BL.iceShootoutKit;
  const { sin, cos, sqrt, abs, min, max, PI, floor: int } = Math;
  const TAU = PI * 2, R = 9.2, A = Math.asin(3 / R), C = 3.4 / (1 - sin(A));
  const CENTRE = A * R, TURN = CENTRE + C * (PI / 2 - A);
  const SIDE = -2.88 + R * (1 - cos(A)) + C * cos(A);
  const IVORY = "#F3EEE0", RED = "#C83227", WINE = "#501E26", GOLD = "#F5B52B";
  const TEAL = "#103D40", DEEP = "#08282E", WHITE = "#FFF8E9", BLACK = "#17191D";
  const NAVY = "#142332", STEEL = "#6D8491", TAN = "#C59C70", PAPER = "#E9DDBE";
  const colors = new Map();

  function rgb(hex) {
    let c = colors.get(hex);
    if (!c) {
      c = BL.math.hexToRgb(hex);
      colors.set(hex, c);
    }
    return c;
  }

  function finish(g, material = 0, glow = 0, smooth = false) {
    g.castShadow = false;
    g.smooth = smooth;
    for (const f of g.faces) {
      if (material) f.roomMaterial = material;
      if (glow && !f.emissive) f.emissive = glow;
    }
    return g;
  }

  function combine(parts, smooth = false) {
    const g = M.merge(...parts);
    g.castShadow = false;
    g.smooth = smooth;
    return g;
  }

  function polygon(g, points, color, glow = 0, material = 0) {
    const indices = [];
    for (const p of points) {
      indices.push(g.verts.length / 3);
      g.verts.push(p[0], p[1], p[2]);
    }
    M.face(g, indices, rgb(color), { emissive: glow });
    if (material) g.faces[g.faces.length - 1].roomMaterial = material;
  }

  function patch(g, x, y, z, w, h, color, glow = 0, slope = 0) {
    const a = w * .5, b = h * .5;
    polygon(g, [
      [x - a, y - b - slope, z], [x + a, y - b + slope, z],
      [x + a, y + b + slope, z], [x - a, y + b - slope, z]
    ], color, glow);
  }

  function box(w, h, d, color, x = 0, y = 0, z = 0, emissive = 0) {
    return M.box({ w, h, d, color, emissive, offset: { x, y, z } });
  }

  function beam(a, b, w, color) {
    return M.beam(a[0], a[1], a[2], b[0], b[1], b[2], w, color);
  }

  function atPlace(g, x, y, z, yaw = 0) {
    if (yaw) M.turnedY(g, yaw);
    return M.moved(g, x, y, z);
  }

  // An octagonal cut keeps a broad front for faces and sewn details.
  const OCT = [
    [0, 1], [.76, 1], [1, .47], [1, -.62],
    [.66, -1], [-.66, -1], [-1, -.62], [-1, .47], [-.76, 1]
  ];
  const SIX = [[-.73, 1], [.73, 1], [1, .06], [.74, -1], [-.74, -1], [-1, .06]];
  const FOUR = [[-1, 1], [1, 1], [1, -1], [-1, -1]];

  function cut(rows, color, shape = SIX, material = 5, glow = .055, caps = true) {
    const n = shape.length, count = rows.length - 1;
    const at = (u, v) => {
      const q = u * n, i = int(q + .000001) % n;
      const j = min(count, int(v * count + .000001)), r = rows[j], p = shape[i];
      return [(r[4] || 0) + p[0] * r[1], r[0], (r[3] || 0) + p[1] * r[2]];
    };
    const g = K.shell({ at, around: n, along: count, color });
    if (caps) {
      const top = [], bottom = [];
      for (let i = 0; i < n; i++) {
        top.push(count * n + i);
        bottom.push(n - i - 1);
      }
      const low = typeof color === "function" ? color(0, .01) : color;
      const high = typeof color === "function" ? color(0, .99) : color;
      M.face(g, bottom, rgb(low), { emissive: glow });
      M.face(g, top, rgb(high), { emissive: glow });
    }
    return finish(g, material, glow, false);
  }

  function flint(g, x, y, z, size) {
    const a = size;
    polygon(g, [
      [x - .53 * a, y + .15 * a, z], [x - .3 * a, y - .43 * a, z],
      [x + .14 * a, y - .55 * a, z], [x + .53 * a, y + .03 * a, z],
      [x + .13 * a, y + .53 * a, z]
    ], WINE, .055);
    polygon(g, [
      [x - .43 * a, y + .12 * a, z + .002], [x - .24 * a, y - .35 * a, z + .002],
      [x + .12 * a, y - .44 * a, z + .002], [x + .42 * a, y + .02 * a, z + .002],
      [x + .1 * a, y + .42 * a, z + .002]
    ], RED, .065);
    polygon(g, [
      [x + .09 * a, y + .34 * a, z + .004],
      [x - .2 * a, y - .07 * a, z + .004],
      [x + .04 * a, y - .03 * a, z + .004]
    ], WHITE, .075);
    polygon(g, [
      [x - .07 * a, y - .34 * a, z + .004],
      [x + .21 * a, y + .08 * a, z + .004],
      [x - .05 * a, y + .035 * a, z + .004]
    ], WHITE, .075);
  }

  function banana(g, x, y, z, size) {
    const p = [[-.5, .22], [-.31, -.09], [0, -.2], [.29, -.13], [.49, .18]];
    const q = [[-.46, .33], [-.27, .1], [0, .015], [.26, .06], [.45, .29]];
    for (let i = 0; i < 4; i++) {
      polygon(g, [
        [x + p[i][0] * size, y + p[i][1] * size, z],
        [x + p[i + 1][0] * size, y + p[i + 1][1] * size, z],
        [x + q[i + 1][0] * size, y + q[i + 1][1] * size, z],
        [x + q[i][0] * size, y + q[i][1] * size, z]
      ], "#F5BB32", .085);
    }
    patch(g, x - .47 * size, y + .29 * size, z + .002, .09 * size, .11 * size, "#765027");
  }

  const makeBodies = M.cached(() => {
    const bodies = [];
    for (let t = 0; t < 6; t++) {
      const home = t === 0, away = t === 4, fur = t === 2, suit = t === 5;
      const base = [IVORY, "#AC302A", "#AD703A", "#263E50", GOLD, "#24303B"][t];
      const top = [RED, "#852622", "#68442B", "#385365", TEAL, "#18222E"][t];
      const edge = away ? DEEP : WINE;
      const parts = [], detail = M.geometry();
      parts.push(cut([
        [-.065, .269, .181], [.076, .284, .19],
        [.426, .301, .208, .01], [.557, .32, .188, .004]
      ], (u, v) => v > .666 ? top : base, SIX, fur ? 7 : 5));
      if (home || away) {
        patch(detail, 0, .008, .195, .405, .042, edge, .04);
        patch(detail, 0, .047, .198, .408, .023, WHITE, .065);
        patch(detail, 0, .079, .202, .41, .039, top, .05);
        polygon(detail, [[-.09, .51, .208], [0, .405, .222], [.09, .51, .208]], edge, .04);
        polygon(detail, [[-.055, .51, .211], [0, .453, .222], [.055, .51, .211]], WHITE, .07);
        if (home) flint(detail, 0, .275, .223, .23);
        else {
          polygon(detail, [
            [-.11, .232, .224], [-.066, .17, .224], [.066, .17, .224],
            [.11, .232, .224], [.11, .32, .224], [.062, .375, .224],
            [-.062, .375, .224], [-.11, .32, .224]
          ], TEAL, .045);
          banana(detail, 0, .309, .227, .175);
          for (let i = -1; i <= 1; i++) {
            patch(detail, i * .045, .23, .228, .043, .023, WHITE, .07, i * .008);
          }
        }
      } else if (fur) {
        polygon(detail, [[-.21, .527, .206], [-.055, .354, .225], [.201, .523, .206]], "#DFA575", .05);
        for (let i = 0; i < 6; i++) {
          const x = (i % 3 - 1) * .126 + (i > 2 ? .022 : -.018);
          const y = .12 + int(i / 3) * .14;
          polygon(detail, [[x - .036, y + .022, .222], [x - .02, y - .027, .222], [x + .04, y + .011, .222]], "#492D21", .035);
        }
        patch(detail, -.034, .256, .23, .048, .52, "#653E28", .035, .014);
      } else if (suit) {
        polygon(detail, [[-.122, .54, .209], [0, .197, .225], [.122, .54, .209]], "#D6D6C8", .065);
        polygon(detail, [[-.035, .46, .224], [0, .236, .23], [.035, .46, .224], [0, .51, .222]], "#8D2E30", .055);
        polygon(detail, [[-.196, .515, .21], [-.028, .24, .231], [-.087, .49, .221]], "#495360", .04);
        polygon(detail, [[.087, .49, .221], [.028, .24, .231], [.196, .515, .21]], "#495360", .04);
        patch(detail, .141, .33, .226, .085, .018, IVORY, .05);
      } else {
        patch(detail, 0, .258, .224, .013, .495, t === 1 ? "#E7B899" : "#667F8A", .04);
        patch(detail, -.103, .156, .221, .122, .021, top, .05, .016);
        patch(detail, .103, .156, .221, .122, .021, top, .05, -.016);
        if (t === 1) {
          patch(detail, -.061, .422, .226, .013, .122, IVORY, .065);
          patch(detail, .061, .42, .226, .013, .105, IVORY, .065);
        } else {
          patch(detail, 0, .366, .224, .415, .035, "#496573", .045);
        }
      }
      parts.push(finish(detail, fur ? 7 : 5));
      bodies.push(combine(parts));
    }
    return bodies;
  });

  const makeLegs = M.cached(() => {
    const g = M.geometry();
    for (const s of [-1, 1]) {
      const x = s * .133, w = .112;
      const a = [x - w, .015, .11], b = [x + w, .015, .11];
      const c = [x + w, .015, -.106], d = [x - w, .015, -.106];
      const e = [x - .096, -.56, .092], f = [x + .096, -.56, .092];
      const h = [x + .096, -.56, -.09], j = [x - .096, -.56, -.09];
      polygon(g, [e, f, b, a], "#26303D", .035, 5);
      polygon(g, [f, h, c, b], "#1D2835", .035, 5);
      polygon(g, [h, j, d, c], "#172330", .035, 5);
      polygon(g, [j, e, a, d], "#1D2835", .035, 5);
      polygon(g, [j, h, f, e], "#111B27", .035, 5);
    }
    return finish(g);
  });

  function makeFace(t) {
    const gorilla = t === 4, helmet = t >= 8, away = t === 9;
    const hair = ["#251D1D", "#A94625", "#D6B061", "#644125", "#211F22",
      "#A7A69A", "#513329", "#241D23", "#4A3229", "#382B27"][t];
    const skin = ["#CE9063", "#E6AA83", "#E2AA7A", "#A66C49", "#6A5044",
      "#BD8057", "#D99B6A", "#975E43", "#DAA07C", "#AD7657"][t];
    const nose = gorilla ? "#96725E" : t === 7 ? "#B97553" : "#D38B62";
    const parts = [], face = M.geometry();
    const material = gorilla ? 7 : 6;
    parts.push(cut([
      [.006, .206, .175, .015],
      [.111, .287, .235, .014],
      [.416, .302, .238],
      [.493, .255, .203, -.013]
    ], gorilla ? "#352B2B" : skin, SIX, material, .065));
    if (gorilla) {
      parts.push(cut([
        [.04, .158, .083, .222],
        [.104, .218, .116, .222],
        [.224, .194, .094, .208]
      ], "#94705B", SIX, 7, .06));
      patch(face, 0, .105, .341, .19, .045, "#281D20", .035);
      patch(face, 0, .119, .343, .15, .012, "#D7C5A5", .06);
    } else {
      patch(face, 0, .116, .253, .14, t % 3 === 0 ? .071 : .034, "#552B2B", .045);
      if (t % 3 === 0) patch(face, 0, .14, .255, .107, .021, "#E6D9C3", .07);
      else patch(face, 0, .128, .255, .085, .009, "#E7BEA0", .06);
    }
    for (const s of [-1, 1]) {
      const x = s * .108;
      patch(face, x, .304, .254, .109, .073, "#E8E1CF", .085);
      patch(face, x - s * .012, .301, .257, .048, .061, "#292328", .035);
      patch(face, x - s * .023, .316, .26, .013, .013, WHITE, .09);
      // Brows raised in hope; the visitors, the coaches and one fan in the house mean business.
      patch(face, x, .372, .263, .151, gorilla ? .058 : .035, hair, .045, s * (gorilla || away || t === 5 ? .016 : t % 3 ? -.014 : -.004));
      if (!helmet) {
        polygon(face, [
          [s * .25, .171, .114], [s * .25, .28, .103],
          [s * .322, .311, .06], [s * .326, .193, .061]
        ].slice().reverse(), skin, .055);
        polygon(face, [
          [s * .25, .171, .114], [s * .25, .28, .103],
          [s * .322, .311, .06], [s * .326, .193, .061]
        ], skin, .055);
      }
    }
    const nz = gorilla ? .351 : .326;
    const ny = gorilla ? .238 : .223;
    polygon(face, [[-.079, ny - .037, nz], [.079, ny - .037, nz],
      [.054, ny + .047, nz - .018], [-.054, ny + .047, nz - .018]], nose, .065);
    polygon(face, [[-.079, ny - .037, nz], [-.054, ny + .047, nz - .018],
      [-.054, ny + .064, .25], [-.082, ny - .033, .25]], "#AE7051", .055);
    polygon(face, [[.079, ny - .037, nz], [.082, ny - .033, .25],
      [.054, ny + .064, .25], [.054, ny + .047, nz - .018]], "#B77A55", .055);
    polygon(face, [[-.054, ny + .047, nz - .018], [.054, ny + .047, nz - .018],
      [.054, ny + .064, .25], [-.054, ny + .064, .25]], "#E2A17B", .065);
    if (gorilla) {
      patch(face, -.038, ny - .014, nz + .002, .028, .021, "#412F2B", .035);
      patch(face, .038, ny - .014, nz + .002, .028, .021, "#412F2B", .035);
    }
    if (helmet) {
      const shell = away ? TEAL : WINE, band = away ? GOLD : RED;
      parts.push(cut([
        [.391, .321, .265, -.014],
        [.465, .336, .28, -.012],
        [.575, .302, .255, -.016],
        [.635, .218, .19, -.021]
      ], (u, v) => v < .334 ? band : shell, OCT, 6, .055));
      for (const s of [-1, 1]) {
        parts.push(cut([
          [.166, .044, .074, .02, .291 * s],
          [.429, .049, .11, .01, .294 * s]
        ], shell, FOUR, 6, .045));
        patch(face, s * .19, .496, .269, .061, .024, "#161D26", .035, s * .007);
        patch(face, s * .112, .51, .27, .044, .019, "#181D26", .035, s * .006);
        const strap = M.geometry();
        polygon(strap, [
          [s * .279, .25, .13], [s * .259, .233, .167],
          [s * .154, .012, .195], [s * .184, .009, .163]
        ], "#342C30", .04);
        polygon(strap, [
          [s * .184, .009, .163], [s * .154, .012, .195],
          [s * .259, .233, .167], [s * .279, .25, .13]
        ], "#342C30", .04);
        parts.push(strap);
      }
      patch(face, 0, .412, .27, .135, .022, WHITE, .07);
    } else {
      parts.push(cut([
        [.386, .306, .241, -.039],
        [.524, .32, .25, -.042],
        [.584, .208, .185, -.044]
      ], hair, SIX, 7, .05));
      if (t === 1 || t === 7) {
        for (const s of [-1, 1]) {
          polygon(face, [
            [s * .19, .423, .204], [s * .264, -.057, .128],
            [s * .339, .036, .042], [s * .307, .489, .111]
          ], hair, .05, 7);
          polygon(face, [
            [s * .307, .489, .111], [s * .339, .036, .042],
            [s * .264, -.057, .128], [s * .19, .423, .204]
          ], hair, .05, 7);
        }
        patch(face, -.049, .418, .251, .284, .067, hair, .055, .021);
      } else if (t === 0 || t === 5 || gorilla) {
        const beard = gorilla ? "#2E2425" : hair;
        for (const s of [-1, 1]) {
          const a = s * .235, b = s * .127;
          const p = [[a, .265, .199], [b, .144, .269],
            [b, .041, .266], [a, .085, .206]];
          polygon(face, s < 0 ? p.slice().reverse() : p, beard, .045, 7);
        }
        polygon(face, [[-.183, .07, .22], [0, -.05, .231],
          [.183, .07, .22], [0, .085, .267]], beard, .045, 7);
      }
      if (t === 2) {
        parts.push(cut([
          [.431, .331, .275], [.522, .333, .28],
          [.641, .251, .218], [.687, .093, .084]
        ], (u, v) => v < .33 ? WINE : RED, SIX, 5, .065));
        parts.push(cut([[.674, .055, .052], [.73, .093, .088], [.787, .05, .046]], IVORY, FOUR, 5, .07));
        patch(face, 0, .486, .283, .385, .024, IVORY, .07);
      } else if (t === 3) {
        const hat = M.geometry();
        banana(hat, 0, .637, .166, .775);
        const back = M.geometry();
        banana(back, 0, .637, .166, .775);
        M.turnedY(back, PI);
        parts.push(hat, back);
        parts.push(cut([[.49, .305, .246], [.562, .292, .22]], "#D7A225", SIX, 5, .065));
      } else if (t === 5) {
        parts.push(cut([[.422, .32, .253], [.493, .322, .253], [.58, .246, .193]],
          (u, v) => v < .5 ? "#74442F" : "#73818C", SIX, 6, .045));
        for (const s of [-1, 1]) {
          const p = [[s * .24, .51, .044], [s * .378, .474, .028],
            [s * .451, .686, .018], [s * .337, .587, .041]];
          polygon(face, s < 0 ? p.slice().reverse() : p, "#D4BD92", .07);
          polygon(face, s < 0 ? p : p.slice().reverse(), "#BFA77F", .055);
        }
      } else if (t === 0 || t === 6 || gorilla) {
        for (let i = -2; i <= 2; i++) {
          const x = i * .099, y = .626 - abs(i) * .026;
          polygon(face, [[x - .076, .49, .152], [x + .076, .49, .152],
            [x + (i % 2 ? -.055 : .036), y, .087]], hair, .05, 7);
        }
      }
    }
    parts.push(finish(face));
    return combine(parts);
  }

  const makeHeads = M.cached(() => {
    const heads = [];
    for (let i = 0; i < 10; i++) heads.push(makeFace(i));
    return heads;
  });

  const makeArms = M.cached(() => {
    const arms = [];
    for (let t = 0; t < 4; t++) {
      const close = t === 3, gold = t === 2;
      const base = t === 1 ? "#354652" : gold ? GOLD : IVORY;
      const top = t === 1 ? "#273745" : gold ? TEAL : RED;
      const cuff = t === 1 ? "#192B36" : gold ? DEEP : WINE;
      const fist = t === 1 ? "#A36E50" : gold ? "#164348" : "#A82925";
      const parts = [];
      if (close) {
        parts.push(cut([
          [-.449, .091, .088], [-.368, .102, .1, -.028],
          [-.312, .105, .101, -.048], [-.282, .11, .109, -.056],
          [-.246, .113, .111, -.061], [-.122, .133, .121, -.032],
          [-.024, .144, .127], [.057, .111, .104]
        ], (u, v) => v < .143 ? cuff : v < .286 ? RED : v < .429 ? IVORY :
          v < .572 ? WINE : v > .714 ? top : base, SIX, 5, .055));
        parts.push(cut([
          [-.551, .072, .08, .023], [-.495, .108, .104, .022],
          [-.439, .103, .094, .006]
        ], fist, SIX, 6, .045));
        parts.push(cut([[-.517, .036, .042, .076, .085],
          [-.433, .037, .044, .054, .081]], "#9D2B27", FOUR, 6, .05));
        const seam = M.geometry();
        for (let i = 0; i < 3; i++) patch(seam, 0, -.477 - i * .023, .129, .151, .009, WINE, .045);
        parts.push(seam);
      } else {
        parts.push(cut([
          [-.533, .078, .079, .015],
          [-.424, .099, .092, .012],
          [-.286, .101, .101, -.065],
          [-.092, .119, .108, -.025],
          [.039, .109, .101]
        ], (u, v) => v < .25 ? fist : v < .5 ? cuff : v < .75 ? base : top,
        FOUR, 5, .055));
      }
      arms.push(combine(parts));
    }
    return arms;
  });

  const makeProps = M.cached(() => {
    const props = [], finger = M.geometry();
    const outline = [[-.135, -.052], [.118, -.052], [.129, .226],
      [.077, .288], [.068, .542], [-.012, .565], [-.056, .516],
      [-.06, .276], [-.142, .319], [-.188, .259], [-.128, .141]];
    const foam = [];
    const center = [-.01, .176, 0];
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length];
      polygon(finger, [center, [a[0], a[1], 0], [b[0], b[1], 0]], "#D64230", .08);
      polygon(finger, [[a[0], a[1], -.037], [b[0], b[1], -.037], [b[0], b[1], 0], [a[0], a[1], 0]], "#8A2D2A", .055);
      polygon(finger, [[0, .176, -.037], [b[0], b[1], -.037], [a[0], a[1], -.037]], "#B83026", .065);
    }
    foam.push(finger, K.twill(K.flat(.31, .32, .004), "1", {
      u: .5, v: .92, size: .165, weight: .21, face: WHITE, lift: .002
    }));
    props.push(combine(foam));

    const towel = M.geometry();
    for (let i = 0; i < 5; i++) {
      const u = i / 5, v = (i + 1) / 5;
      const a = [u * .51, -.035 - u * .058, .066 * sin(u * 7)];
      const b = [v * .51, -.035 - v * .058, .066 * sin(v * 7)];
      const c = [v * .51, .035 + v * .077, .066 * sin(v * 7 + .8)];
      const d = [u * .51, .035 + u * .077, .066 * sin(u * 7 + .8)];
      polygon(towel, [a, b, c, d], i === 3 ? RED : "#E4E2D0", .075, 5);
      polygon(towel, [d, c, b, a], i === 3 ? WINE : "#D5D3C2", .07, 5);
    }
    props.push(finish(towel));

    const scarf = M.geometry();
    for (let i = 0; i < 9; i++) {
      const a = i / 9, b = (i + 1) / 9;
      const x = a - .5, y = b - .5;
      const h = -.045 * sin(a * PI), j = -.045 * sin(b * PI);
      const p = [[x, h - .068, 0], [y, j - .068, 0], [y, j + .068, 0], [x, h + .068, 0]];
      const color = i % 3 === 1 ? IVORY : i % 3 === 2 ? WINE : RED;
      polygon(scarf, p, color, .065, 5);
      polygon(scarf, p.slice().reverse(), color, .065, 5);
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        patch(scarf, s * (.451 + i * .021), -.105, .002, .014, .103, IVORY, .06);
      }
    }
    props.push(finish(scarf));

    const bell = cut([[-.235, .102, .072], [-.044, .067, .052], [.01, .041, .034]],
      (u, v) => v < .5 ? "#D49B32" : "#A97127", FOUR, 6, .08);
    bell.tintedMetal = .56;
    props.push(bell);

    const sign = M.geometry();
    patch(sign, 0, 0, 0, 1, .5, "#E5DABF", .085);
    patch(sign, 0, .223, .002, .952, .018, RED, .065);
    patch(sign, 0, -.223, .002, .952, .018, RED, .065);
    polygon(sign, [[-.5, -.25, -.012], [-.5, .25, -.012],
      [.5, .25, -.012], [.5, -.25, -.012]], "#BCAF96", .055);
    props.push(finish(sign));

    const ink = M.geometry();
    polygon(ink, [[0, 0, 0], [1, 0, 0], [0, 1, 0]], "#8A2026", .055);
    props.push(finish(ink));

    const stick = combine([
      box(.028, 1.37, .025, "#282B34", 0, .229, 0),
      box(.033, .225, .032, RED, 0, -.338, 0),
      box(.039, .114, .037, "#D9D1B9", 0, .908, 0),
      box(.047, .036, .041, "#B7AE98", 0, .968, 0),
      atPlace(M.turnedZ(box(.285, .069, .032, "#20242B"), -.105), .124, -.467, 0)
    ]);
    stick.tintedMetal = .22;
    props.push(stick);

    const flash = M.geometry();
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 4, x = cos(a), y = sin(a);
      const r = i & 1 ? .55 : 1;
      polygon(flash, [[-x * r, -y * r, 0], [y * .095, -x * .095, 0],
        [x * r, y * r, 0], [-y * .095, x * .095, 0]], "#E5F5FF", 1);
      polygon(flash, [[-y * .095, x * .095, 0], [x * r, y * r, 0],
        [y * .095, -x * .095, 0], [-x * r, -y * r, 0]], "#E5F5FF", 1);
    }
    props.push(finish(flash));
    return props;
  });

  // The argument is distance along the row itself, including its offset curves.
  function rowPoint(s, d) {
    const side = s < 0 ? -1 : 1, l = abs(s);
    const first = (R + d) * A, last = first + (C + d) * (PI / 2 - A);
    let a, x, z;
    if (l <= first) {
      a = l / (R + d);
      x = (R + d) * sin(a);
      z = -2.88 + R - (R + d) * cos(a);
    } else if (l <= last) {
      a = A + (l - first) / (C + d);
      x = 3 - C * sin(A) + (C + d) * sin(a);
      z = SIDE - (C + d) * cos(a);
    } else {
      a = PI / 2;
      x = 6.4 + d;
      z = SIDE + l - last;
    }
    return { x: side * x, z, a: side * a, c: cos(a), s: side * sin(a) };
  }

  function sectionPoint(s, d) {
    const l = abs(s), side = s < 0 ? -1 : 1;
    const angle = l < CENTRE ? l / R : l < TURN ? A + (l - CENTRE) / C : PI / 2;
    return rowPoint(side * (l + d * angle), d);
  }

  function rowDistance(s, d) {
    const l = abs(s);
    const angle = l < CENTRE ? l / R : l < TURN ? A + (l - CENTRE) / C : PI / 2;
    return (s < 0 ? -1 : 1) * (l + d * angle);
  }

  function worldPoint(p, y, x = 0, z = 0) {
    return [p.x + p.c * x - p.s * z, y, p.z + p.s * x + p.c * z];
  }

  function wordTriangles(text, width, height) {
    const letters = K.letters(text, { weight: .19, space: .175 });
    const scale = min(width / (letters.w + .23), height);
    const out = [];
    for (const q of letters.pieces) {
      for (let i = 1; i < q.length - 1; i++) {
        const a = q[0], b = q[i], c = q[i + 1];
        out.push(
          a[0] * scale, a[1] * scale,
          (b[0] - a[0]) * scale, (b[1] - a[1]) * scale,
          (c[0] - a[0]) * scale, (c[1] - a[1]) * scale
        );
      }
    }
    return new Float32Array(out);
  }

  function create({ parent, floor, place, lite = false, seed = 1 }) {
    const random = BL.math.mulberry32(seed);
    const rowCount = lite ? 3 : 5, end = TURN + 15 - SIDE;
    const root = S.createNode({ position: { x: place.x, y: floor, z: place.z }, visible: false });
    S.addChild(parent, root);
    const fixed = [], boards = [], glass = [], surfaces = [], batches = [], people = [];
    const structure = M.geometry(), windows = M.geometry();
    const headModels = makeHeads(), bodyModels = makeBodies(), sleeves = makeArms();
    const propModels = makeProps(), legsModel = makeLegs();
    const FRONT = 1.72, PITCH = .85, BACK = FRONT + PITCH * rowCount;
    const steps = [-(TURN + 6.55), -(CENTRE + 2.22), CENTRE + 2.22, TURN + 6.55];
    const tier = i => .755 + i * .377 + i * i * .012;
    const topWall = tier(rowCount - 1) + 2.89;
    let shown = false, dead = false, time = 0, heat = 0, mood = 0, age = 0, quarter = 0;
    let nextFlash = .4, burst = 0, flashCount = 0, calmBefore = false;

    function staticNode(g) {
      const n = S.createNode({ geometry: g });
      S.addChild(root, n);
      return n;
    }

    function placed(parts, g, p, y = 0, x = 0, z = 0) {
      const q = worldPoint(p, y, x, z);
      parts.push(atPlace(g, q[0], q[1], q[2], -p.a));
    }

    function strip(g, a, b, low, high, color, glow = 0, material = 2) {
      polygon(g, [[a.x, low, a.z], [b.x, low, b.z],
        [b.x, high, b.z], [a.x, high, a.z]], color, glow, material);
    }

    function tread(g, a, b, c, d, y, color) {
      polygon(g, [[a.x, y, a.z], [b.x, y, b.z],
        [c.x, y, c.z], [d.x, y, d.z]], color, 0, 2);
    }

    function rail(a, b, w = .036, color = STEEL) {
      fixed.push(beam(a, b, w, color));
    }

    const breaks = [-end, end, -TURN, TURN, -CENTRE, CENTRE, 0];
    for (let i = 1; i < (lite ? 5 : 8); i++) {
      const s = CENTRE + (TURN - CENTRE) * i / (lite ? 5 : 8);
      breaks.push(-s, s);
    }
    for (const s of steps) breaks.push(s - .43, s + .43);
    breaks.sort((a, b) => a - b);

    for (let j = 1; j < breaks.length; j++) {
      const l = breaks[j - 1], r = breaks[j], mid = (l + r) * .5;
      let aisle = false;
      for (const s of steps) if (abs(mid - s) < .43) aisle = true;
      for (let i = 0; i < rowCount; i++) {
        const d = FRONT + PITCH * i, y = tier(i);
        const a = sectionPoint(l, d), b = sectionPoint(r, d);
        const c = sectionPoint(r, d + PITCH), e = sectionPoint(l, d + PITCH);
        const bottom = i ? tier(i - 1) : -.025;
        if (!aisle) {
          strip(structure, a, b, bottom, y, i & 1 ? "#1D3040" : "#1A2C3C");
          tread(structure, a, b, c, e, y, i & 1 ? "#304354" : "#293C4C");
          strip(structure, a, b, y - .048, y, "#597080", .025);
        } else {
          const f = sectionPoint(l, d + PITCH * .5), h = sectionPoint(r, d + PITCH * .5);
          const half = (bottom + y) * .5;
          strip(structure, a, b, bottom, half, "#314151");
          tread(structure, a, b, h, f, half, "#465867");
          strip(structure, f, h, half, y, "#263A4C");
          tread(structure, f, h, c, e, y, "#405363");
        }
      }
      const a = sectionPoint(l, FRONT - .09), b = sectionPoint(r, FRONT - .09);
      if (!aisle) {
        strip(structure, a, b, .58, 1.355, "#172734");
        strip(structure, a, b, 1.304, 1.36, "#586D7A", .03);
        strip(structure, a, b, .862, .913, "#40525E", .025);
        const c = sectionPoint(r, FRONT + .035), d = sectionPoint(l, FRONT + .035);
        tread(structure, a, b, c, d, 1.36, "#697C87");
      }
      const p = sectionPoint(l, BACK + .18), q = sectionPoint(r, BACK + .18);
      const ceilingA = abs(p.x) < 6.2 ? min(4.56, topWall) : topWall;
      const ceilingB = abs(q.x) < 6.2 ? min(4.56, topWall) : topWall;
      polygon(structure, [[p.x, .05, p.z], [q.x, .05, q.z],
        [q.x, ceilingB, q.z], [p.x, ceilingA, p.z]], "#101E2B", .012, 2);
      polygon(structure, [[p.x, ceilingA - .105, p.z], [q.x, ceilingB - .105, q.z],
        [q.x, ceilingB, q.z], [p.x, ceilingA, p.z]], "#354B5B", .025, 2);
      const p1 = sectionPoint(l, BACK + .04), q1 = sectionPoint(r, BACK + .04);
      const railY = tier(rowCount - 1) + .88;
      strip(structure, p1, q1, railY - .041, railY, "#647884", .035);
      if (j % 2 === 0) rail([p1.x, railY - .87, p1.z], [p1.x, railY, p1.z], .032);
    }

    // The two cut ends of the stands, closed by a stepped wall with a rail up its slope.
    for (const side of [-1, 1]) {
      const wall = (d0, d1, y0, y1, color, glow = 0, out = 0) => {
        const a = sectionPoint(side * end, d0), b = sectionPoint(side * end, d1), z = a.z + out;
        const q = [[a.x, y0, z], [b.x, y0, z], [b.x, y1, z], [a.x, y1, z]];
        polygon(structure, side > 0 ? q : q.reverse(), color, glow, 2);
      };
      for (let i = 0; i < rowCount; i++) {
        const d = FRONT + PITCH * i, y = tier(i), last = i === rowCount - 1;
        wall(d, d + PITCH + (last ? .18 : 0), -.025, y + .3, i & 1 ? "#1B2D3C" : "#1D3040");
        wall(d, d + PITCH + (last ? .18 : 0), y + .24, y + .3, "#597080", .025, .004);
      }
      wall(FRONT - .09, FRONT, -.025, 1.36, "#172734");
      const a = sectionPoint(side * end, FRONT + .1), b = sectionPoint(side * end, BACK - .1);
      const low = [a.x, tier(0) + .98, a.z - .03], high = [b.x, tier(rowCount - 1) + .98, b.z - .03];
      rail(low, high, .042, "#80919A");
      rail([a.x, tier(0) + .28, a.z - .03], low, .035);
      rail([b.x, tier(rowCount - 1) + .28, b.z - .03], high, .035);
    }

    for (const s of steps) {
      for (let i = 0; i < rowCount; i++) {
        const d = FRONT + i * PITCH, y = tier(i);
        const p = sectionPoint(s, d + .432);
        placed(fixed, box(.147, .036, .023, "#DFAD63", 0, 0, 0, .39), p, y - .101, -.25, .012);
      }
      const p = sectionPoint(s, FRONT + .18), q = sectionPoint(s, BACK - .16);
      const a = worldPoint(p, tier(0) + .76, .357);
      const b = worldPoint(q, tier(rowCount - 1) + .76, .357);
      rail(a, b, .042, "#80919A");
      rail(worldPoint(p, tier(0), .357), a, .035);
      rail(worldPoint(q, tier(rowCount - 1), .357), b, .035);
      const door = sectionPoint(s, BACK + .135);
      const base = tier(rowCount - 1);
      placed(fixed, box(1.28, 1.955, .075, "#263340"), door, base + .97);
      placed(fixed, box(1.045, 1.758, .047, "#785639", 0, 0, 0, .13), door, base + .88, 0, .067);
      placed(fixed, box(.055, 1.74, .052, "#372F29"), door, base + .87, .16, .098);
      placed(fixed, box(.97, .061, .065, "#E7B368", 0, 0, 0, .42), door, base + 1.715, 0, .1);
      placed(fixed, box(.54, .179, .069, "#286453", 0, 0, 0, .15), door, base + 2.053, 0, .06);
      const exit = M.geometry();
      patch(exit, -.061, 0, .005, .196, .035, "#C9E6C8", .38);
      polygon(exit, [[.025, -.059, .006], [.122, 0, .006], [.025, .059, .006]], "#C9E6C8", .38);
      placed(fixed, exit, door, base + 2.053, 0, .1);
    }

    // Small championship pennants hang in the quieter gaps between exits.
    const pennants = [-TURN - 2.03, -CENTRE - 3.76, CENTRE + 3.76, TURN + 2.03];
    for (let i = 0; i < pennants.length; i++) {
      const p = sectionPoint(pennants[i], BACK - .005);
      const top = min(topWall - .19, abs(p.x) < 6 ? 4.46 : 5.32);
      const cloth = M.geometry(), color = i === 3 ? TEAL : i & 1 ? "#79242A" : "#93302C";
      polygon(cloth, [[-.46, -.43, 0], [0, -.78, .026], [.46, -.43, 0],
        [.46, .62, 0], [-.46, .62, 0]], color, .045, 5);
      patch(cloth, 0, .539, .009, .92, .045, "#D6B675", .055);
      patch(cloth, 0, -.385, .009, .92, .042, "#D6B675", .055);
      if (i === 3) banana(cloth, 0, -.02, .022, .67);
      else {
        const text = ["27", "OOGA", "₿"][i];
        const letters = K.letters(text, { weight: .19 });
        const size = min(.448, .734 / (letters.w + .25));
        const word = K.lay(K.flat(.92, 1.15, .016), letters.pieces, {
          u: .5, v: .535, size, color: "#E1CF9D", lift: .003, fine: .25
        });
        placed(fixed, word, p, top - .62, 0, .041);
      }
      placed(fixed, cloth, p, top - .62, 0, .041);
      placed(fixed, box(1.023, .035, .045, "#9D8C71"), p, top + .015, 0, .037);
    }

    // One canvas serves both straight chords of the corner fascia.
    const canvas = document.createElement("canvas");
    canvas.width = 1536;
    canvas.height = 112;
    const ctx = canvas.getContext("2d");
    function repaint(goal) {
      const w = canvas.width, h = canvas.height;
      ctx.fillStyle = goal ? "#8D241F" : "#0D1D2D";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = goal ? "#BD4034" : "#782C2B";
      ctx.fillRect(0, 0, w, 5);
      ctx.fillRect(0, h - 5, w, 5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '900 76px "Arial Narrow", Impact, sans-serif';
      if (goal) {
        ctx.fillStyle = "#E5D6B9";
        ctx.fillText("GOAL     GOAL     GOAL", w * .5, 58, w - 68);
      } else {
        ctx.fillStyle = "#C9C4B4";
        ctx.fillText("OOGA BOOGA LAND", 369, 58, 674);
        ctx.fillStyle = "#B8493C";
        ctx.fillText("·", 763, 52);
        ctx.fillText("MAKE SOME NOISE", 1157, 58, 676);
      }
      for (let i = 0; i < surfaces.length; i++) surfaces[i].version++;
    }

    for (const sign of [-1, 1]) {
      const p = sectionPoint(sign * (CENTRE + 1.46), FRONT - .18);
      const g = M.geometry(), w = 3.54, h = .258;
      patch(g, 0, 0, 0, w, h, WHITE);
      g.castShadow = false;
      g.imageSurface = { canvas, version: 0, rect: [-w / 2, -h / 2, w, h], smooth: true, mips: true };
      surfaces.push(g.imageSurface);
      const n = S.createNode({
        geometry: g, position: { x: p.x, y: 1.145, z: p.z },
        rotation: { x: 0, y: -p.a, z: 0 }
      });
      S.addChild(root, n);
    }
    repaint(false);

    // A low dasher and gate leave the benches open to the ice.
    for (const side of [-1, 1]) {
      const x = side * 6.4, inner = side * 6.315;
      // They start where the rink's own boards stop.
      boards.push(box(.15, 1.05, 8.62, "#E2E6E5", x, .525, 10.29));
      boards.push(box(.162, .18, 8.62, "#E6AA26", x, .09, 10.29));
      boards.push(box(.195, .078, 8.65, "#233644", x, 1.046, 10.29));
      for (const z of [6.42, 8.23, 10.06, 11.86, 12.01, 12.93, 14.58]) {
        boards.push(box(.012, .833, .018, "#7E8B91", inner, .593, z));
      }
      boards.push(box(.018, .802, .881, "#D8DFDE", inner, .593, 12.47));
      boards.push(box(.027, .066, .154, "#52616A", inner - side * .012, .886, 12.8));
      for (const z of [12.08, 12.87]) {
        boards.push(box(.024, .048, .076, "#61737F", inner, .337, z));
        boards.push(box(.024, .048, .076, "#61737F", inner, .795, z));
      }
      fixed.push(finish(box(.46, .12, 7.64, "#815D43", side * 7.303, .497, 10.5), 1));
      fixed.push(box(.118, .424, 7.64, "#263946", side * 7.458, .244, 10.5));
      fixed.push(box(.072, .084, 8.25, "#405461", side * 7.88, 2.39, 10.5));
      fixed.push(box(.074, .119, 8.25, "#334955", side * 7.88, .637, 10.5));
      for (let i = 0; i <= 5; i++) {
        const z = 6.39 + 1.644 * i;
        fixed.push(box(.061, 2.406, .052, "#637984", side * 7.88, 1.2, z));
      }
      const gx = side * 7.88;
      const pane = [[gx, .69, 6.4], [gx, .69, 14.6], [gx, 2.36, 14.6], [gx, 2.36, 6.4]];
      polygon(windows, pane, "#8EBCD1");
      polygon(windows, pane.slice().reverse(), "#8EBCD1");
      for (const z of [6.4, 14.6]) {
        fixed.push(box(1.477, .071, .062, "#405865", side * 7.16, 1.085, z));
        fixed.push(box(1.449, 1.035, .079, "#CBD4D5", side * 7.16, .517, z));
      }
    }

    // The camera is a fixed silhouette. Its lens points over the glass-side rail.
    {
      const p = sectionPoint(-CENTRE - 3.57, .85);
      const camera = [];
      camera.push(box(.43, .345, .652, "#273844", 0, 1.526, 0));
      camera.push(box(.448, .084, .57, "#465863", 0, 1.742, -.022));
      camera.push(box(.227, .158, .249, "#1D2934", -.274, 1.601, -.12));
      camera.push(box(.116, .069, .079, "#D74131", 0, 1.82, -.044, .45));
      const lens = M.lathe({
        profile: [[.119, -.19], [.154, -.14], [.164, .11], [.185, .15], [.185, .2]],
        segments: 10, color: "#17242D"
      });
      M.turnedX(lens, PI / 2);
      camera.push(M.moved(lens, 0, 1.525, .443));
      const lensFace = M.geometry();
      const disk = [];
      for (let i = 0; i < 10; i++) disk.push([.159 * cos(i * TAU / 10), 1.525 + .159 * sin(i * TAU / 10), .649]);
      polygon(lensFace, disk, "#255167", .075);
      patch(lensFace, -.045, 1.575, .654, .087, .025, "#9EC2CD", .105, .018);
      camera.push(lensFace);
      camera.push(box(.085, .665, .085, "#596B73", 0, 1.013, 0));
      for (let i = 0; i < 3; i++) {
        const a = i * TAU / 3;
        camera.push(beam([0, 1.19, 0], [.366 * cos(a), .025, .366 * sin(a)], .051, "#425563"));
      }
      placed(fixed, combine(camera), p);
      placed(fixed, cut([[.27, .205, .16], [.92, .22, .175]], "#202E38", SIX, 5), p, 0, .33, -.49);
      // Copies: placing a part moves it, and the fans share these.
      placed(fixed, M.merge(bodyModels[3]), p, .866, .33, -.49);
      placed(fixed, M.merge(headModels[6]), p, 1.399, .33, -.49);
      rail(worldPoint(p, 1.337, .53, -.47), worldPoint(p, 1.425, .267, -.112), .136, "#344C5A");
      rail(worldPoint(p, 1.343, .13, -.47), worldPoint(p, 1.464, -.207, -.112), .136, "#344C5A");
    }

    // Slots are assigned once. The renderer can cull each occupied slot independently.
    function batch(geometry, capacity) {
      const data = new Float32Array(capacity * 20);
      const node = S.createNode({
        geometry, instanceData: data, instanceCount: 0, instanceVersion: 0,
        fixedInstanceCapacity: true, visible: false, sightHidden: true
      });
      S.addChild(parent, node);
      const b = { node, data, count: 0, dirty: false };
      batches.push(b);
      return b;
    }

    const limit = lite ? 130 : 288;
    const bodyBatch = bodyModels.map(g => batch(g, limit));
    const headBatch = headModels.map(g => batch(g, limit));
    const armBatch = sleeves.map(g => batch(g, limit * 2));
    const legBatch = batch(legsModel, limit);
    const propBatch = [
      batch(propModels[0], 42), batch(propModels[1], 46),
      batch(propModels[2], 26), batch(propModels[3], 22),
      batch(propModels[4], 16), batch(propModels[5], 990),
      batch(propModels[6], 9), batch(propModels[7], 24)
    ];
    const flashBatch = propBatch[7];

    function slot(b) {
      const o = b.count++ * 20;
      const a = b.data;
      a[o + 15] = 1;
      a[o + 16] = 1;
      a[o + 18] = -2;
      return { b, a, o };
    }

    function transform(t, x, y, z, xx, xy, xz, yx, yy, yz, zx, zy, zz) {
      const a = t.a, i = t.o;
      a[i] = xx; a[i + 1] = xy; a[i + 2] = xz;
      a[i + 4] = yx; a[i + 5] = yy; a[i + 6] = yz;
      a[i + 8] = zx; a[i + 9] = zy; a[i + 10] = zz;
      a[i + 12] = x; a[i + 13] = y; a[i + 14] = z;
      t.b.dirty = true;
    }

    function pose(t, x, y, z, c, s, w, h, d, pitch, roll) {
      const cp = cos(pitch), sp = sin(pitch), cr = cos(roll), sr = sin(roll);
      const ux = c * cr - s * sp * sr, uy = cp * sr, uz = s * cr + c * sp * sr;
      const vx = -c * sr - s * sp * cr, vy = cp * cr, vz = -s * sr + c * sp * cr;
      transform(t, x, y, z, ux * w, uy * w, uz * w,
        vx * h, vy * h, vz * h, -s * cp * d, -sp * d, c * cp * d);
    }

    // A triangle of twill uses its two edges as the first two matrix columns.
    function inkSlots(text, w, h) {
      const pieces = wordTriangles(text, w, h), count = pieces.length / 6;
      const b = propBatch[5], first = b.count;
      if (first + count > 990) return null;
      for (let i = 0; i < count; i++) slot(b);
      return { pieces, first, count };
    }

    function writeInk(ink, x, y, z, ux, uy, uz, vx, vy, vz, nx, ny, nz) {
      if (!ink) return;
      const a = propBatch[5].data, p = ink.pieces;
      let o = ink.first * 20;
      for (let i = 0; i < p.length; i += 6, o += 20) {
        const px = p[i], py = p[i + 1], ax = p[i + 2], ay = p[i + 3];
        const bx = p[i + 4], by = p[i + 5];
        a[o] = ux * ax + vx * ay;
        a[o + 1] = uy * ax + vy * ay;
        a[o + 2] = uz * ax + vz * ay;
        a[o + 4] = ux * bx + vx * by;
        a[o + 5] = uy * bx + vy * by;
        a[o + 6] = uz * bx + vz * by;
        a[o + 8] = nx; a[o + 9] = ny; a[o + 10] = nz;
        a[o + 12] = x + ux * px + vx * py;
        a[o + 13] = y + uy * px + vy * py;
        a[o + 14] = z + uz * px + vz * py;
      }
      propBatch[5].dirty = true;
    }

    const signTexts = ["27", "OOGA!", "SHOOT!", "GO", "₿", "27", "GO", "OOGA!", "27", "SHOOT!", "GO", "₿"];
    let signs = 0, fans = 0;
    const flashPeople = [];
    function person(p, ground, row, body, head, kind, prop = -1, number = "") {
      const bench = kind === 2 || kind === 3, coach = kind === 3;
      const glassFan = kind === 1, home = p.x > 0;
      const w = bench ? .986 + random() * .082 : .837 + random() * .193;
      let h = bench ? .976 + random() * .083 : .839 + random() * .156;
      if (row >= 0 && abs(p.x) < 6.2) h = min(h, (4.525 - ground) / 2.195);
      const sleeve = coach ? 1 : bench && home ? 3 : body === 4 ? 2 : body === 0 || body === 1 ? 0 : 1;
      const a = {
        x: place.x + p.x, z: place.z + p.z, rx: p.x, rz: p.z,
        y: floor + ground, row, c: p.c, s: p.s, angle: p.a,
        w, h, body, head, kind, prop, home, bench, coach, glassFan,
        torso: slot(bodyBatch[body]), skull: slot(headBatch[head]),
        legs: slot(legBatch), left: slot(armBatch[sleeve]), right: slot(armBatch[sleeve]),
        thing: prop >= 0 ? slot(propBatch[prop]) : null,
        ink: null, number: null, stick: bench && !coach ? slot(propBatch[6]) : null,
        phase: random() * TAU, speed: 4.9 + random() * 3.8,
        idle: .68 + random() * .81, vigor: .72 + random() * .28,
        bias: random() * 2 - 1, delay: 0, last: 0,
        stand: glassFan || coach ? 1 : random() < .066 ? .83 : 0,
        arms: .035, bounce: 0, slump: 0, turn: 0, lean: 0,
        wave: random() < .092, applause: random() < .23,
        lift: random() * .045, leanSide: random() * .083 - .041,
        hand: random() < .5 ? -1 : 1,
        fx: 0, fy: 0, fz: 0, lx: 0, ly: 0, lz: 0,
        oldStand: 0, oldArms: 0, oldBounce: 0, oldSlump: 0
      };
      if (prop === 4) {
        a.ink = inkSlots(signTexts[signs % signTexts.length], .873, .276);
        signs++;
      }
      if (number) a.number = inkSlots(number, .18, .112);
      people.push(a);
      if (row >= 0) flashPeople.push(a);
      return a;
    }

    // Hands, seats and aisle boundaries share the same distance convention.
    const seatPlan = [];
    for (let i = 0; i < rowCount; i++) {
      const d = FRONT + .436 + i * PITCH;
      const cuts = [-end, ...steps, end];
      for (let j = 1; j < cuts.length; j++) {
        const a = rowDistance(cuts[j - 1], d) + (j > 1 ? .54 : .18);
        const b = rowDistance(cuts[j], d) - (j < cuts.length - 1 ? .54 : .18);
        const count = max(1, Math.round((b - a) / (lite ? 1.315 : .932)));
        const pitch = (b - a) / count;
        for (let n = 0; n < count; n++) {
          const p = rowPoint(a + (n + .5) * pitch + (random() - .5) * .073, d);
          seatPlan.push({ p, row: i, y: tier(i), empty: random() < .058 });
        }
      }
    }

    let previousHead = -1, previousBody = -1;
    const cap = lite ? 114 : 270;
    const fanSeats = [];
    for (let i = 0; i < seatPlan.length; i++) if (!seatPlan[i].empty) fanSeats.push(seatPlan[i]);
    const keep = min(cap, fanSeats.length);
    let selected = 0;
    for (let i = 0; i < seatPlan.length; i++) {
      const seat = seatPlan[i], p = seat.p;
      if (seat.empty) {
        placed(fixed, finish(box(.557, .082, .397, "#355065"), 5), p, seat.y + .33);
        placed(fixed, finish(box(.552, .38, .073, "#30495E"), 5), p, seat.y + .551, 0, -.176);
        continue;
      }
      const take = int((selected + 1) * keep / fanSeats.length) !== int(selected * keep / fanSeats.length);
      selected++;
      if (!take) continue;
      let head = random() < .166 ? 4 : int(random() * 7);
      if (head >= 4 && head !== 4) head++;
      if (head === 4 && previousHead === 4) head = 1;
      if (head === previousHead) head = (head + 1) % 8;
      if (random() < .043) head = random() < .73 ? 8 : 9;
      const r = random();
      let body = r < .353 ? 0 : r < .558 ? 1 : r < .68 ? 2 : r < .877 ? 3 : r < .941 ? 4 : 5;
      if (body === previousBody && random() < .7) body = (body + 1) % 6;
      if (head === 9) body = 4;
      if (head === 8) body = 0;
      if (head === 4 && fans % 11 === 0) body = 5;
      previousHead = head;
      previousBody = body;
      const room = abs(p.x) > 6.3 || seat.y < 1.69;
      const chance = random();
      let prop = -1;
      if (room && signs < (lite ? 6 : 12) && fans >= signs * (lite ? 17 : 21) + 4) prop = 4;
      else if (room && chance < .087 && propBatch[0].count < 40) prop = 0;
      else if (room && chance < .175 && propBatch[1].count < 44) prop = 1;
      else if (room && chance < .229 && propBatch[2].count < 24) prop = 2;
      else if (chance > .967 && propBatch[3].count < 20) prop = 3;
      person(p, seat.y, seat.row, body, head, 0, prop);
      fans++;
    }

    const glassSections = lite ? [-4.09, 4.13, 5.49] : [-4.03, -5.19, -5.99, 4.04, 5.17, 6.04];
    for (let i = 0; i < glassSections.length; i++) {
      const p = sectionPoint(glassSections[i], .56);
      person(p, .546, -1, i % 3 === 0 ? 1 : 0, [4, 2, 6, 1, 0, 5][i], 1);
    }

    // A drum with two ivory hoops sits between the front parapet and the glass.
    {
      const p = sectionPoint(CENTRE + 3.79, 1.083);
      const drum = M.lathe({
        profile: [[.256, -.239], [.277, -.219], [.274, .193], [.282, .218], [.257, .239]],
        segments: 12, color: t => t < .2 || t > .76 ? "#D1C7AE" : "#9E312A"
      });
      const skin = M.geometry(), points = [];
      for (let i = 0; i < 12; i++) {
        const a = i * TAU / 12;
        points.push([.255 * sin(a), .241, .255 * cos(a)]);
      }
      polygon(skin, points, "#C9B99A", .05, 6);
      placed(fixed, drum, p, .983);
      placed(fixed, skin, p, .983);
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6;
        const x = .275 * sin(a), z = .275 * cos(a);
        rail(worldPoint(p, .775, x, z), worldPoint(p, 1.195, x, z), .015, "#A9B6B8");
      }
      rail(worldPoint(p, .006, -.13), worldPoint(p, .763, -.08), .041);
      rail(worldPoint(p, .006, .13), worldPoint(p, .763, .08), .041);
    }

    const numbers = ["21", "8", "12", "55", "3"];
    for (const side of [-1, 1]) {
      const home = side === 1, n = home ? 5 : 4;
      for (let i = 0; i < n; i++) {
        const z = 7.01 + i * (home ? 1.265 : 1.54);
        const p = { x: side * (6.981 + random() * .09), z, a: side * PI / 2, c: 0, s: side };
        const a = person(p, .093, -1, home ? 0 : 4, home ? 8 : 9, 2, -1, home ? numbers[i] : "");
        a.hand = i & 1 ? 1 : -1;
        a.stand = .612 + random() * .17;
      }
      const p = { x: side * 7.044, z: 13.88, a: side * PI / 2, c: 0, s: side };
      person(p, .081, -1, 5, 4, 3);
    }

    fixed.push(structure);
    const house = combine(fixed);
    staticNode(house);
    const dashers = combine(boards);
    dashers.castShadow = true;
    staticNode(dashers);
    glass.push(windows);
    const partition = combine(glass);
    partition.glass = 1;
    partition.glassOpacity = .145;
    staticNode(partition);

    // Each hand is a joint target. The sleeve bends slightly behind its wrist.
    function arm(a, t, side, x, y, z, dx, dy, dz, width, numbered) {
      const length = sqrt(dx * dx + dy * dy + dz * dz) || .001;
      const inv = 1 / length;
      const yx = -dx * inv, yy = -dy * inv, yz = -dz * inv;
      const k = a.c * yx + a.s * yz;
      let xx = a.c - yx * k, xy = -yy * k, xz = a.s - yz * k;
      const l = 1 / (sqrt(xx * xx + xy * xy + xz * xz) || 1);
      xx *= l; xy *= l; xz *= l;
      const zx = xy * yz - xz * yy, zy = xz * yx - xx * yz, zz = xx * yy - xy * yx;
      const scale = length / .486;
      transform(t, x, y, z, xx * width, xy * width, xz * width,
        yx * scale, yy * scale, yz * scale, zx * width, zy * width, zz * width);
      if (numbered && a.number) {
        const d = side * width * .137;
        writeInk(a.number,
          x + xx * d - yx * .15 * scale - zx * .027,
          y + xy * d - yy * .15 * scale - zy * .027,
          z + xz * d - yz * .15 * scale - zz * .027,
          -side * zx, -side * zy, -side * zz,
          yx, yy, yz, side * xx, side * xy, side * xz);
      }
    }

    function update(a, dt, calm) {
      const t = time, local = age - a.delay, active = local >= 0;
      const phase = a.phase, w = a.w, h = a.h, c = a.c, s = a.s;
      const idle = sin(t * a.idle + phase), chat = sin(t * a.idle * .52 + phase * 1.7);
      const beat = sin(t * a.speed + phase), pulse = .5 + .5 * beat;
      const visitor = a.body === 4, bench = a.bench, coach = a.coach;
      const excited = mood === 2 && !visitor || mood === 3 && visitor;
      let stand = a.glassFan || coach ? 1 : bench ? .66 : a.wave && a.bias > .51 ? .75 : .014;
      let arms = coach ? 0 : a.wave && !bench ? .12 + .18 * max(0, idle) : .033;
      let bounce = 0, slump = 0, lean = .055 + idle * .022, turn = chat * .219;
      if (mood === 1) {
        stand = max(stand, heat * (.28 + .55 * a.vigor) + a.bias * .064);
        arms = max(arms, heat * (.115 + a.lift));
        lean = .103 + heat * .191 + .019 * idle;
        const targetZ = 21 - heat * 20;
        const dx = -a.rx, dz = targetZ - a.rz;
        turn = K.clamp(Math.atan2(dx * c + dz * s, -dx * s + dz * c), -.74, .74);
      } else if (mood >= 2 && !active) {
        stand = a.oldStand;
        arms = a.oldArms;
        bounce = a.oldBounce;
        slump = a.oldSlump;
        lean = a.lean;
        turn = a.turn;
      } else if (mood === 2 || mood === 3) {
        if (excited) {
          const lasting = local < 2.04 ? 1 : .57 + .43 / (1 + (local - 2.04) * 1.55);
          const strength = mood === 3 ? .742 : 1;
          stand = .81 + .19 * lasting;
          arms = (.878 + .118 * pulse) * lasting * strength;
          bounce = max(0, beat) * lasting * strength * a.vigor;
          lean = -.047 + .072 * idle;
          turn = chat * .199;
          if (bench) {
            arms = (.824 + .173 * pulse) * strength;
            bounce *= 1.16;
          }
          if (coach) {
            arms = 0;
            bounce *= .24;
          }
        } else {
          const shock = max(0, 1 - local * .81);
          stand = bench ? .245 : a.applause ? .71 : .111 + .24 * shock;
          arms = a.applause ? .218 + .113 * pulse : .44 * shock;
          slump = a.applause ? .133 : .611 + .32 * shock;
          bounce = a.applause ? .085 * pulse : 0;
          lean = .184 + .167 * slump;
          turn = chat * .15;
        }
      } else if (mood === 4) {
        const ooh = K.clamp(1 - abs(local - .187) / .532, 0, 1);
        stand = max(stand, .566 * ooh);
        arms = .055 + .285 * ooh;
        lean = .092 + .176 * ooh;
        slump = .183 * (1 - ooh);
      } else if (mood === 5) {
        const rest = 1 / (1 + max(0, local) * .418);
        stand = max(stand, .93 * rest);
        arms = (.236 + .111 * pulse) * rest;
        lean = .114 + .034 * idle;
        turn = .094 * chat;
      }
      if (a.glassFan || coach) stand = 1;
      if (coach) arms = 0;
      if (calm) {
        bounce = 0;
        arms = min(arms, .37);
        lean *= .65;
        turn *= .51;
        stand = a.glassFan || coach ? 1 : min(stand, .71);
      }
      const fast = (mood === 2 || mood === 3) && active && !calm;
      const rate = calm ? 2.15 : fast ? 18 + a.vigor * 7 : 5.45 + a.vigor * 2.7;
      const blend = min(1, dt * rate / (1 + dt * rate * .46));
      const slow = min(1, dt * (calm ? 1.74 : 5.56));
      a.stand += (stand - a.stand) * blend;
      a.arms += (arms - a.arms) * blend;
      a.bounce += (bounce - a.bounce) * blend;
      a.slump += (slump - a.slump) * blend;
      a.lean += (lean - a.lean) * slow;
      a.turn += (turn - a.turn) * slow;
      const rise = a.stand, lift = a.arms, sag = a.slump;
      const jump = a.bounce * (bench ? .179 : .148);
      const pitch = a.lean + .074 * sag, cp = cos(pitch), sp = sin(pitch);
      const roll = a.leanSide + idle * (calm ? .009 : .021) + beat * lift * .049;
      const rootY = a.y + h * (.37 + .287 * rise + jump - .085 * sag + .008 * idle);
      const forward = bench ? .102 + .106 * rise : .023 + .044 * rise;
      const x = a.x - s * forward, z = a.z + c * forward;
      pose(a.torso, x, rootY, z, c, s, w, h, w, pitch, roll);
      pose(a.legs, x, rootY, z, c, s, w, h * (.84 + .31 * rise), w,
        -1.093 * (1 - rise) + .047, roll * .33);
      const headY = rootY + .527 * h * cp - .032 * sag;
      const hx = x - s * (.526 * h * sp + .013) - c * .49 * h * roll;
      const hz = z + c * (.526 * h * sp + .013) - s * .49 * h * roll;
      const ca = cos(a.turn), sa = sin(a.turn);
      const hc = c * ca + s * sa, hs = s * ca - c * sa;
      pose(a.skull, hx, headY, hz, hc, hs, w, h, w,
        .025 + sag * .267 - .066 * lift + .019 * chat, roll * .48);
      a.fx = hx - hs * .315;
      a.fy = headY + .284 * h;
      a.fz = hz + hc * .315;

      const shoulderY = rootY + .461 * h * cp;
      const shoulderX = x - s * (.462 * h * sp) - c * .412 * h * roll;
      const shoulderZ = z + c * (.462 * h * sp) - s * .412 * h * roll;
      const both = a.prop === 2 || a.prop === 4;
      const clap = (mood === 5 || mood === 3 && a.applause && !visitor) && active;
      const groan = (mood === 3 && !visitor || mood === 2 && visitor) && !a.applause && active;
      const bang = a.glassFan && mood === 2 && active && !calm;
      const pump = calm ? 0 : beat * lift * .071;
      let rightX = 0, rightY = 0, rightZ = 0;
      for (let hand = -1; hand <= 1; hand += 2) {
        const primary = hand === a.hand;
        const sideBeat = hand * beat;
        const shoulder = hand * .274 * w;
        let sx = shoulderX + c * shoulder, sy = shoulderY + shoulder * roll, sz = shoulderZ + s * shoulder;
        let across = hand * (.316 + .096 * lift) * w;
        let up = -.354 + .867 * lift + sideBeat * lift * .055;
        let reach = .245 + .109 * (1 - lift);
        if (a.wave && mood === 0 && primary) up += .136 + .085 * idle;
        if (both) {
          across = hand * (a.prop === 2 ? .411 : .348) * w;
          up = -.194 + lift * .871 + pump;
          reach = .399 - lift * .154;
        } else if (clap && !coach) {
          across = hand * (.065 + .138 * pulse) * w;
          up = -.083 + .078 * pulse;
          reach = .391;
        } else if (groan && !bench && lift > .109) {
          across = hand * .229 * w;
          up = .201 + .31 * lift;
          reach = .154;
        }
        if (a.glassFan) {
          reach = bang ? .399 + .078 * sideBeat : .283;
          up = bang ? .158 + .157 * pulse : -.094 + .126 * lift;
          across = hand * .251 * w;
        }
        if (bench && !coach) {
          reach = .371 + .105 * (1 - lift);
          up = -.058 + .566 * lift + pump * hand;
          across = hand * (.242 + .089 * lift) * w;
          if (primary && excited && active && !calm) {
            up -= .172 * (1 - pulse);
            reach += .06 * (1 - pulse);
          }
        }
        if (coach) {
          across = -hand * .11 * w;
          up = -.162 + hand * .055;
          reach = .259;
        }
        const lateral = across - shoulder;
        const dx = c * lateral - s * reach, dz = s * lateral + c * reach;
        const dy = up * h;
        arm(a, hand < 0 ? a.right : a.left, hand, sx, sy, sz, dx, dy, dz,
          w * (bench ? 1.055 : .945), bench && hand === (a.home ? -1 : 1));
        const fx = sx + dx, fy = sy + dy, fz = sz + dz;
        if (hand < 0) {
          rightX = fx; rightY = fy; rightZ = fz;
        }
        if (primary) {
          a.lx = fx; a.ly = fy; a.lz = fz;
        }
        if (hand > 0 && both) {
          const px = (rightX + fx) * .5, py = (rightY + fy) * .5, pz = (rightZ + fz) * .5;
          const ww = a.prop === 2 ? .905 * w : .965 * w;
          const rr = roll * .42 + pump * .31;
          const cr = cos(rr), sr = sin(rr);
          const offset = a.prop === 4 ? .048 + lift * .148 : .025;
          pose(a.thing, px - s * .065, py + offset, pz + c * .065, c, s, ww, .91, 1, 0, rr);
          if (a.ink) {
            writeInk(a.ink, px - s * .074, py + offset, pz + c * .074,
              c * cr * ww, sr * ww, s * cr * ww,
              -c * sr * .91, cr * .91, -s * sr * .91, -s, 0, c);
          }
        }
      }
      if (a.thing && !both) {
        let angle = a.bias * .16 + .13 * idle;
        if (a.prop === 1) angle += calm ? .041 * idle : t * (1.14 + 10.3 * lift) * a.hand;
        if (a.prop === 3) angle += .25 * beat * lift;
        pose(a.thing, a.lx - s * .045, a.ly, a.lz + c * .045,
          c, s, .91 * w, .91 * h, .91 * w, -.077, angle);
      }
      if (a.stick) {
        const strike = excited && active && !calm ? .33 * pulse : 0;
        pose(a.stick, a.lx, a.ly, a.lz, c, s, 1, 1, 1,
          -.154 + .298 * lift + strike, a.hand * (.163 + .176 * lift + .043 * idle));
      }
    }

    const flashes = [];
    for (let i = 0; i < 24; i++) {
      const t = slot(flashBatch);
      flashes.push({ t, x: 0, y: 0, z: 0, c: 1, s: 0, life: 0, size: 0 });
    }

    function addFlash() {
      if (flashCount >= 24 || !flashPeople.length) return;
      const a = flashPeople[int(random() * flashPeople.length)], f = flashes[flashCount++];
      f.x = a.fx; f.y = a.fy; f.z = a.fz;
      f.c = a.c; f.s = a.s;
      f.life = .083 + .014 * random();
      f.size = .132 + .109 * random();
    }

    function flashStep(dt, calm) {
      if (calm) {
        flashCount = 0;
        burst = 0;
      } else {
        nextFlash -= dt;
        if (mood === 1 && nextFlash <= 0) {
          addFlash();
          nextFlash = (.107 + random() * .39) / (.37 + heat * 2.35);
        }
        if (mood === 2 && burst > 0 && nextFlash <= 0) {
          const n = min(burst, 2 + int(random() * 4));
          for (let i = 0; i < n; i++) addFlash();
          burst -= n;
          nextFlash = .044 + .088 * random();
        }
      }
      let keep = 0;
      for (let i = 0; i < flashCount; i++) {
        const f = flashes[i];
        f.life -= dt;
        if (f.life <= 0) continue;
        const out = flashes[keep++];
        if (out !== f) {
          out.x = f.x; out.y = f.y; out.z = f.z;
          out.c = f.c; out.s = f.s; out.life = f.life; out.size = f.size;
        }
        const size = out.size * min(1, out.life * 21);
        pose(out.t, out.x, out.y, out.z, out.c, out.s, size, size, size, 0, time * 1.13);
      }
      flashCount = keep;
      const node = flashBatch.node;
      node.instanceCount = keep;
      node.visible = shown && keep > 0;
      if (keep || flashBatch.dirty) node.instanceVersion++;
      flashBatch.dirty = false;
    }

    function publish() {
      for (let i = 0; i < batches.length; i++) {
        const b = batches[i];
        if (b === flashBatch) continue;
        if (b.dirty) {
          b.node.instanceCount = b.count;
          b.node.instanceVersion++;
          b.dirty = false;
        }
        b.node.visible = shown && b.count > 0;
      }
    }

    function show(on) {
      if (dead || !!on === shown) return;
      shown = !!on;
      root.visible = shown;
      if (shown) {
        for (let i = 0; i < people.length; i++) {
          const a = people[i];
          a.last = time;
          update(a, 0, calmBefore);
        }
        publish();
      } else {
        for (let i = 0; i < batches.length; i++) batches[i].node.visible = false;
        flashCount = 0;
        flashBatch.node.instanceCount = 0;
        burst = 0;
      }
    }

    function setMood(name, x = 0) {
      if (dead) return;
      const next = name === "rush" ? 1 : name === "goal" ? 2 : name === "save" ? 3 :
        name === "miss" ? 4 : name === "replay" ? 5 : 0;
      if (next === mood) return;
      const oldGoal = mood === 2;
      mood = next;
      age = 0;
      if (oldGoal !== (mood === 2)) repaint(mood === 2);
      if (mood === 0) heat = 0;
      const origin = K.clamp(x, -6, 6);
      for (let i = 0; i < people.length; i++) {
        const a = people[i];
        const lateral = abs(a.rx - origin);
        const distance = sqrt(lateral * lateral + max(0, a.rz - .4) * max(0, a.rz - .4));
        const rowLag = max(0, a.row) * .044;
        const spread = min(.695, .016 + distance * .034 + rowLag + random() * .052);
        a.delay = mood === 2 ? spread : mood === 3 ? spread * .73 :
          mood === 4 ? spread * .42 : mood === 5 ? spread * .59 : 0;
        if (a.bench && (mood === 2 || mood === 3)) a.delay = .047 + random() * .123;
        a.oldStand = a.stand;
        a.oldArms = a.arms;
        a.oldBounce = a.bounce;
        a.oldSlump = a.slump;
      }
      nextFlash = mood === 2 ? .018 : .18 + random() * .29;
      burst = mood === 2 ? lite ? 11 : 23 : 0;
    }

    function setHeat(v) {
      heat = K.clamp(v, 0, 1);
    }

    function step(dt, calm = false) {
      if (!shown || dead) return;
      dt = min(.1, max(0, dt));
      time += dt;
      age += dt;
      const all = mood >= 2 || calm !== calmBefore;
      calmBefore = calm;
      const stride = all ? 1 : 4;
      const start = all ? 0 : quarter;
      for (let i = start; i < people.length; i += stride) {
        const a = people[i];
        const elapsed = min(.25, time - a.last);
        a.last = time;
        update(a, elapsed, calm);
      }
      quarter = (quarter + 1) & 3;
      flashStep(dt, calm);
      publish();
    }

    function dispose() {
      if (dead) return;
      show(false);
      dead = true;
      S.removeChild(parent, root);
      for (let i = 0; i < batches.length; i++) S.removeChild(parent, batches[i].node);
      people.length = 0;
      flashPeople.length = 0;
      flashes.length = 0;
      batches.length = 0;
      surfaces.length = 0;
      canvas.width = canvas.height = 1;
    }

    return { show, mood: setMood, heat: setHeat, step, dispose };
  }

  BL.iceShootoutCrowd = { create };
})();