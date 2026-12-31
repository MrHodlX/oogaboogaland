(() => {
  "use strict";

  const BL = window.BL, M = BL.models, S = BL.scene, K = BL.iceShootoutKit;
  const { createNode, addChild, removeChild } = S;
  const { clamp, mix, ease, shell, lay, twill, stroke, stitches, turn, times, inverse, aim, limb } = K;
  const { geometry, face, merge, moved, turnedX, turnedY, turnedZ, beam, prism, tube, cached } = M;
  const { quat, hexToRgb } = BL.math;
  const PI = Math.PI, TAU = PI * 2, { sin, cos, abs, sqrt, hypot, atan2, min, max } = Math;
  const GOLD = "#F5B52B", SUN = "#FFD461", OCHRE = "#CB8319", TEAL = "#103D40";
  const DARK = "#08282E", IVORY = "#F2F1DE", WHITE = "#FFF9E9", PANTS = "#205057";
  const LEATHER = "#164348", EDGE = "#286064", TAN = "#D6B68A", HIDE = "#AC774B";
  const BLACK = "#17191D", TAPE = "#DED9CA", STEEL = "#A9BAC5", SEAM = "#B9BBAA";
  const LINING = "#25383A", ICE = "#DAE8EB", THREAD = "#D7D8C6";
  const SEA = "#176067", SURF = "#318083", BINDING = "#174147", PIPING = "#E9A925";
  const UNIT = BL.clankerBody.K, INV = 1 / UNIT;
  const THIGH = .437, SHIN = .318, ARM = .507, FORE = .66;
  const ZERO = [0, 0, 0], FORWARD = [0, 0, 1];

  const paint = (h, e = 0) => ({ c: hexToRgb(h), e });
  const baseGold = paint(GOLD, .036), baseTeal = paint(TEAL, .025);
  const baseDark = paint(DARK, .018), basePants = paint(PANTS, .018);
  const baseGlove = paint(LEATHER, .024), baseBoot = paint(BLACK, .012);
  const outfit = (part, x, y, z) => {
    if (part === "chest") return y > .065 ? baseTeal : baseGold;
    if (part === "belly") return y < -.075 ? basePants : y > .84 ? baseTeal : baseGold;
    if (part === "arm") return y > -.19 ? baseTeal : baseGold;
    if (part === "fore") return y < -.44 ? baseGlove : y < -.36 ? baseDark : baseGold;
    if (part === "leg") return basePants;
    if (part === "shin") return baseDark;
    if (part === "foot") return baseBoot;
    return null;
  };
  BL.clankerDress.OUTFITS.goalie = outfit;

  const smooth = (...parts) => {
    const g = merge(...parts);
    g.smooth = true;
    return g;
  };
  const lacquer = (g, amount) => {
    g.tintedMetal = amount;
    return g;
  };
  const box = (w, h, d, x, y, z, color, bevel = 0) =>
    (bevel ? M.bevelBox : M.box)({ w, h, d, color, bevel, offset: { x, y, z } });
  const cord = (path, radius, color, rings = 10, segments = 6) =>
    tube({ path, radius: typeof radius === "function" ? radius : () => radius,
      rings, segments, colorFn: typeof color === "function" ? color : () => color });
  const pt = a => ({ x: a[0], y: a[1], z: a[2] });
  const power = (x, n) => Math.sign(x) * Math.pow(abs(x), n);
  const bell = (x, c, width) => {
    const a = (x - c) / width;
    return Math.exp(-a * a);
  };
  const band = (v, start, a, b, c, base) =>
    v < start || v >= start + a + b + c ? base :
      v < start + a ? DARK : v < start + a + b ? IVORY : TEAL;

  // Roll a shell's end inward using its actual cut ring, including any extra columns.
  const closeEnd = (g, start, count, top, color, depth, inset = .72) => {
    const verts = g.verts, rgb = hexToRgb(color);
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < count; i++) {
      const k = 3 * (start + i);
      x += verts[k];
      y += verts[k + 1];
      z += verts[k + 2];
    }
    x /= count;
    y /= count;
    z /= count;
    const sign = top ? 1 : -1, ring = verts.length / 3;
    for (let i = 0; i < count; i++) {
      const k = 3 * (start + i);
      verts.push(x + (verts[k] - x) * inset,
        y + (verts[k + 1] - y) * .42 + sign * depth * .78,
        z + (verts[k + 2] - z) * inset);
    }
    const centre = verts.length / 3;
    verts.push(x, y + sign * depth, z);
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      if (top) {
        face(g, [start + i, start + j, ring + j, ring + i], rgb);
        face(g, [ring + i, ring + j, centre], rgb);
      } else {
        face(g, [start + j, start + i, ring + i, ring + j], rgb);
        face(g, [ring + j, ring + i, centre], rgb);
      }
    }
    return g;
  };

  const padded = (options, bottom, top, lowerDepth = .027, upperDepth = .027) => {
    const g = shell(options);
    const count = g.faces[0].i[3] - g.faces[0].i[0];
    const last = g.verts.length / 3 - count;
    closeEnd(g, 0, count, false, bottom, lowerDepth);
    closeEnd(g, last, count, true, top, upperDepth);
    return g;
  };

  // Each row gives height, half width, half depth and the centre of its section.
  const loft = (rows, color, around = 16, exponent = .82) => {
    const last = rows.length - 1;
    const at = (u, v) => {
      const r = rows[Math.round(v * last)], a = TAU * u;
      return [(r[4] || 0) + r[1] * power(sin(a), exponent), r[0],
        (r[3] || 0) + r[2] * power(cos(a), exponent)];
    };
    const g = shell({ at, around, along: last, color });
    const top = [], bottom = [];
    for (let i = 0; i < around; i++) {
      top.push(last * around + i);
      bottom.push(around - 1 - i);
    }
    face(g, bottom, hexToRgb(typeof color === "function" ? color(0, .001) : color));
    face(g, top, hexToRgb(typeof color === "function" ? color(0, .999) : color));
    return g;
  };

  // Extra longitudinal rows let the striking face follow the boot and knee bends.
  const cushion = (w, h, d, color, edge, bend = null) => {
    const outline = [[0, 1], [.8, 1], [.94, .91], [1, .58], [1, 0],
      [1, -.65], [.91, -.95], [.7, -1], [0, -1], [-.7, -1],
      [-.91, -.95], [-1, -.65], [-1, 0], [-1, .58], [-.94, .91], [-.8, 1]];
    const rows = [[-.5, .86, .58], [-.486, .96, .9], [-.452, 1, 1]];
    if (bend) {
      for (const y of [-.405, -.355, -.29, -.22, -.12, 0, .12, .22, .29, .355, .405]) {
        rows.push([y, 1, 1]);
      }
    }
    rows.push([.452, 1, 1], [.486, .96, .9], [.5, .86, .58]);
    const last = rows.length - 1;
    const at = (u, v) => {
      const p = outline[Math.round(u * 16) % 16], r = rows[Math.round(v * last)];
      const y = h * r[0];
      return [p[0] * w * .5 * r[1], y, p[1] * d * .5 * r[2] + (bend ? bend(y) : 0)];
    };
    const g = shell({ at, around: 16, along: last,
      color: (u, v) => v * last < 1 || v * last > last - 1 ||
        (u > .115 && u < .885) ? edge : color });
    const top = [], bottom = [];
    for (let i = 0; i < 16; i++) {
      bottom.push(15 - i);
      top.push(last * 16 + i);
    }
    face(g, bottom, hexToRgb(edge));
    face(g, top, hexToRgb(edge));
    return g;
  };

  const ribbon = (at, points, width, color, u, v, lift = .004, fine = .035) =>
    lay(at, stroke(points, width), { u, v, lift, fine, color });
  const seam = (at, points, color, u, v, lift = .004, long = .014, gap = .01, thick = .0028) =>
    lay(at, stitches(points, { long, gap, thick }), { u, v, lift, fine: .03, color });
  const circle = (r, n) => {
    const p = [];
    for (let i = 0; i <= n; i++) p.push([r * cos(TAU * i / n), r * sin(TAU * i / n)]);
    return p;
  };
  const disc = (r, count) => {
    const pieces = [];
    for (let i = 0; i < count; i++) {
      const a = PI * (i / count - .5), b = PI * ((i + 1) / count - .5);
      const x = r * cos(a), y = r * sin(a), X = r * cos(b), Y = r * sin(b);
      pieces.push([[-x, y], [x, y], [X, Y], [-X, Y]]);
    }
    return pieces;
  };

  // Three breaking waves and a crescent cut from separate layers of twill.
  const crest = at => {
    const parts = [], u = 0, v = .494;
    const put = (pieces, color, lift) =>
      parts.push(lay(at, pieces, { u, v, color, lift, fine: .043 }));
    put(disc(.222, 14), DARK, .004);
    put(disc(.210, 14), TEAL, .0065);
    put(stroke(circle(.207, 32), .0085, true), IVORY, .009);
    parts.push(seam(at, circle(.216, 28), GOLD, u, v, .01, .009, .009, .0025));

    const banana = [];
    for (let i = 0; i < 12; i++) {
      const t = i / 12, s = (i + 1) / 12;
      const x = -.133 + .266 * t, X = -.133 + .266 * s;
      const y = .125 - .081 * sin(PI * t) + .014 * t;
      const Y = .125 - .081 * sin(PI * s) + .014 * s;
      banana.push([[x, y], [X, Y], [X, Y + .046 * sin(PI * s) + .005],
        [x, y + .046 * sin(PI * t) + .005]]);
    }
    put(banana, GOLD, .011);
    put(stroke([[.125, .135], [.139, .149], [.151, .147]], .013), GOLD, .0115);

    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * .101, y = -.037 - .018 * abs(i - 1);
      const wave = [[-.062, -.049], [-.044, -.025], [-.030, .011],
        [-.012, .036], [.014, .045], [.040, .035], [.052, .017],
        [.028, .024], [.012, .014], [.010, -.004], [.028, -.018],
        [.049, -.019], [.035, -.036], [.003, -.038], [-.019, -.024],
        [-.031, -.042]];
      const p = wave.map(a => [a[0] + x, a[1] + y]);
      const pieces = [];
      for (const tri of [[0, 1, 15], [1, 14, 15], [1, 2, 14], [2, 9, 14],
        [2, 8, 9], [2, 3, 8], [3, 4, 8], [4, 7, 8], [4, 5, 7],
        [5, 6, 7], [9, 13, 14], [9, 10, 13], [10, 12, 13], [10, 11, 12]]) {
        const a = p[tri[0]], b = p[tri[1]], c = p[tri[2]];
        const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        pieces.push(cross > 0 ? [a, b, c] : [a, c, b]);
      }
      put(pieces, IVORY, .012);
    }
    put(stroke([[-.125, -.124], [-.078, -.11], [-.025, -.119],
      [.025, -.108], [.075, -.118], [.124, -.104]], .012), IVORY, .012);
    return smooth(...parts);
  };

  const sweaterAt = (u, v) => {
    const a = TAU * u, s = sin(a), c = cos(a), side = abs(s), rear = max(0, -c);
    const hem = 1 - ease(v / .28), shoulder = ease((v - .54) / .28);
    const tuck = bell(v, .217, .095), pit = bell(v, .59, .12) * side ** 5;
    const wide = .451 + .056 * shoulder + .018 * hem - .021 * tuck - .036 * pit;
    const deep = .411 + .018 * bell(v, .46, .25) - .021 * tuck - .033 * shoulder;
    const fold = (.009 * sin(3 * a + .42 + 1.4 * v) + .005 * sin(7 * a - 2.8 * v)
      + .004 * cos(11 * a + 4 * v)) * (.42 + .58 * hem + .42 * side);
    const tension = .012 * sin(30 * v + side * 8) * bell(v, .57, .13) * side ** 2;
    const gather = (.015 * sin(9 * a + 1.6 * v) + .007 * cos(15 * a)) * bell(v, .205, .1);
    const r = fold + tension + gather;
    const x = s * (1 + .19 * c * c) * (wide + r);
    const z = .102 + c * (1 + .15 * s * s) * (deep + r)
      + .008 * sin(2 * a + 12 * v) * bell(v, .26, .15);
    const y = -.166 + 1.245 * v - .043 * rear * rear * hem
      + .008 * sin(3 * a + .3) * hem + .011 * cos(2 * a) * shoulder;
    return [x, y, z];
  };

  // The scallop and both edges of the cream band are rings of the sweater itself.
  const shirtAt = (u, v) => {
    const a = TAU * u, s = sin(a), c = cos(a), side = abs(s);
    const edge = .758 + .022 * sin(TAU * side) ** 2
      - .052 * max(0, c) ** 6 + .049 * max(0, -c) ** 2;
    if (v <= .8) {
      const t = clamp((v - .65) / .15, 0, 1);
      return sweaterAt(u, v + (edge - .8) * t);
    }
    if (v <= .854) return sweaterAt(u, edge + v - .8);
    const p = sweaterAt(u, edge + .054);
    const t = (v - .854) / .146, k = ease(t);
    const shoulder = sin(PI * t);
    return [
      mix(p[0], .187 * s, k) + .036 * s * shoulder,
      mix(p[1], 1.154 - .055 * max(0, c), t)
        + .088 * shoulder * s * s + .006 * cos(6 * a) * shoulder,
      mix(p[2], .144 + .181 * c, k) + .012 * c * shoulder
    ];
  };

  const sweater = cached(() => {
    const at = sweaterAt, parts = [];
    const body = shell({ at: shirtAt, around: 40, along: 19,
      cuts: [.018, .05, .10, .13, .18, .205, .65, .707, .755, .8, .812, .835, .844, .854, .89, .93, .968],
      color: (u, v) => v >= .844 ? TEAL : v >= .835 ? DARK :
        v >= .812 ? IVORY : v >= .8 ? DARK : v < .018 ? OCHRE :
          band(v, .05, .05, .03, .05, GOLD) });
    closeEnd(body, body.verts.length / 3 - 40, 40, true, TEAL, .012);
    parts.push(body);
    const hem = (u, v) => {
      const p = at(u, .036 * v);
      p[0] *= .987;
      p[2] = .102 + (p[2] - .102) * .987;
      p[1] -= .004;
      return p;
    };
    parts.push(shell({ at: hem, around: 40, along: 1, color: DARK, lining: DARK }));
    parts.push(crest(at));

    const number = (grow, color, lift) => {
      const letters = K.letters("40", { weight: .18, space: .15, grow });
      const pieces = letters.pieces.map(q => q.map(p => [p[0] * .815, p[1]]));
      return lay(at, pieces, { u: .5, v: .469, size: .405, lift, color, fine: .052 });
    };
    parts.push(number(.05, IVORY, .005), number(0, DARK, .009));
    const bar = [[[-.245, -.054], [.245, -.054], [.245, .054], [-.245, .054]]];
    parts.push(lay(at, bar, { u: .5, v: .727, color: SUN, lift: .005, fine: .038 }));
    parts.push(twill(at, "BOOGA", { u: .5, v: .727, size: .082,
      face: DARK, weight: .18, space: .12, lift: .009, fine: .033 }));
    parts.push(seam(at, [[-.24, -.05], [.24, -.05], [.24, .05], [-.24, .05],
      [-.24, -.05]], OCHRE, .5, .727, .009, .013, .009, .0025));
    for (const u of [.25, .75]) {
      parts.push(seam(at, [[0, -.405], [0, .33]], OCHRE, u, .435, .0045, .016, .012, .003));
      parts.push(ribbon(at, [[-.011, -.052], [0, .045], [.011, -.052]], .008, DARK, u, .045));
    }
    return smooth(...parts);
  });

  const yoke = cached(() => {
    const parts = [];
    const collar = (u, v) => {
      const a = TAU * u, c = cos(a), r = .215 + .013 * sin(PI * v);
      return [r * sin(a), .426 + .095 * v - .058 * max(0, c) ** 4, .147 + r * .97 * c];
    };
    parts.push(shell({ at: collar, around: 24, along: 5, cuts: [.22, .77, .89],
      color: (u, v) => v > .89 ? DARK : v > .77 ? GOLD : v < .22 ? DARK : LEATHER,
      lining: DARK }));
    const insertAt = (u, v) => {
      const p = shirtAt(u, .856 + .136 * v);
      return [p[0], p[1] - .657, p[2]];
    };
    const insert = [[[-.087, .056], [0, -.077], [.087, .056]]];
    parts.push(lay(insertAt, insert, { u: 0, v: .38, color: IVORY, lift: .009 }));
    for (let i = 0; i < 2; i++) {
      const y = -.026 + i * .04, w = .032 + i * .014;
      parts.push(ribbon(insertAt, [[-w, y], [w, y + .028]], .008, TAPE, 0, .38, .014));
      parts.push(ribbon(insertAt, [[w, y], [-w, y + .028]], .008, TAPE, 0, .38, .016));
    }
    return smooth(...parts);
  });

  const sleeve = side => {
    const at = (u, v) => {
      const a = TAU * u, s = sin(a), c = cos(a);
      const cap = ease((v - .46) / .37), round = ease((v - .83) / .17);
      const r = .184 + .039 * cap - .105 * round + .018 * bell(v, .092, .11)
        - .025 * (1 - ease(v / .09));
      const wrinkle = .007 * sin(5 * a + 7 * v) * (1 - cap)
        + .008 * sin(28 * v + 2.5 * c) * bell(v, .22, .17);
      return [s * (r + wrinkle) + side * .016 * cap,
        -.539 + .713 * v + .011 * c * (1 - cap) - .012 * s * side * cap,
        c * (r * 1.02 + wrinkle) + .009 * cap];
    };
    const parts = [padded({ at, around: 20, along: 12,
      cuts: [.034, .085, .135, .195, .235, .295, .539, .575, .612, .83, .945],
      color: (u, v) => v > .575 ? TEAL : v > .539 ? DARK :
        band(v, .135, .06, .04, .06, GOLD) }, GOLD, TEAL, .036, .031)];
    const u = side > 0 ? .25 : .75;
    parts.push(twill(at, "40", { u, v: .708, size: .146,
      face: IVORY, edge: DARK, weight: .18, border: .05, space: .14, lift: .0038, fine: .032 }));
    parts.push(seam(at, [[-.144, -.024], [-.072, 0], [.072, 0], [.144, -.024]],
      EDGE, u, .58, .0045, .012, .01, .0026));
    return smooth(...parts);
  };

  const foreSleeve = cached(() => {
    const at = (u, v) => {
      const a = TAU * u, s = sin(a), c = cos(a);
      const elbow = bell(v, .835, .175);
      const fold = (.006 * sin(6 * a + 5 * v) + .007 * sin(27 * v + c * 3)
        * bell(v, .65, .25)) * ease(v / .13) * (1 - ease((v - .9) / .1));
      const r = .159 + .025 * v + .028 * elbow + fold
        - .014 * (1 - ease(v / .09)) - .046 * ease((v - .89) / .11);
      return [r * s, -.536 + .618 * v + .007 * c * sin(PI * v),
        (r + .009 * elbow) * c - .012 * elbow];
    };
    const cloth = padded({ at, around: 18, along: 11,
      cuts: [.045, .09, .135, .185, .22, .68, .745, .86, .95],
      color: (u, v) => v < .045 ? DARK : v < .09 ? LEATHER :
        v < .135 ? IVORY : v < .185 ? TEAL : v < .22 ? DARK :
          v > .745 ? GOLD : GOLD }, LEATHER, GOLD, .026, .04);
    const wrist = loft([
      [-.695, .075, .078], [-.668, .105, .109], [-.623, .12, .124],
      [-.588, .137, .137], [-.562, .15, .149], [-.548, .165, .162],
      [-.525, .17, .166], [-.504, .16, .157]
    ], (u, v) => v < .54 ? LEATHER : v < .69 ? DARK : v < .84 ? EDGE : LEATHER, 16);
    return smooth(cloth, wrist);
  });

  const breezers = cached(() => {
    const at = (u, v) => {
      const a = TAU * u, c = cos(a), s = sin(a);
      const r = .455 + .029 * sin(PI * v) - .053 * v * v
        + .005 * cos(8 * a) * sin(PI * v);
      const saddle = (1 - ease(v / .28)) * abs(c) ** 3;
      return [s * (1 + .12 * c * c) * r,
        -.222 + .445 * v + .055 * max(0, -c) ** 3 * v + .029 * saddle,
        .012 + c * (1 + .12 * s * s) * (.289 + .038 * sin(PI * v) - .021 * v)];
    };
    const pants = shell({ at, around: 28, along: 8, cuts: [.074, .16, .64, .76, .82],
      sides: [.196, .218, .235, .265, .282, .304, .696, .718, .735, .765, .782, .804],
      color: (u, v) => {
        const side = abs(abs(u - .5) - .25);
        return v > .82 ? TEAL : v > .64 ? BLACK :
          side < .016 ? GOLD : side < .033 ? BINDING :
            side < .055 ? LEATHER : v < .074 ? BINDING : PANTS;
      } });
    const cols = pants.faces[0].i[3], last = pants.verts.length / 3 - cols;
    closeEnd(pants, last, cols, true, PANTS, .025);

    // The seat rolls into a closed saddle between the two independently moving thighs.
    const rgb = hexToRgb(PANTS), trim = hexToRgb(BINDING);
    let previous = 0;
    for (const row of [[.91, .89, -.245], [.72, .73, -.269], [.48, .54, -.281], [.23, .29, -.285]]) {
      const next = pants.verts.length / 3;
      for (let i = 0; i < cols; i++) {
        const x = pants.verts[3 * i], z = pants.verts[3 * i + 2] - .012;
        pants.verts.push(x * row[0], row[2] + .022 * (z / .29) ** 2 * row[1],
          .012 + z * row[1]);
      }
      for (let i = 0; i < cols; i++) {
        const j = (i + 1) % cols;
        face(pants, [previous + j, previous + i, next + i, next + j], previous ? rgb : trim);
      }
      previous = next;
    }
    const centre = pants.verts.length / 3;
    pants.verts.push(0, -.287, .012);
    for (let i = 0; i < cols; i++) {
      face(pants, [previous + (i + 1) % cols, previous + i, centre], rgb);
    }
    return smooth(pants,
      box(.123, .064, .031, 0, .092, .312, STEEL, .009),
      box(.084, .038, .035, 0, .092, .315, DARK, .005));
  });

  const thighModel = side => {
    const at = (u, v) => {
      const a = TAU * u, s = sin(a), c = cos(a);
      const lower = 1 - ease(v / .17), inner = max(0, -side * s);
      const r = .196 + .026 * sin(PI * v) + .018 * v
        + .004 * sin(5 * a + 2 * v) * sin(PI * v) - .019 * lower;
      return [r * s + side * (.019 * v + .028 * lower + .021 * inner ** 2),
        -.388 + .462 * v + .009 * c * sin(PI * v) + .011 * side * s * (1 - v),
        .008 + (r * 1.05 + .007 * cos(4 * a)) * c];
    };
    const u = side > 0 ? .25 : .75;
    return smooth(padded({ at, around: 18, along: 8, cuts: [.045, .092, .142, .2, .81],
      sides: [u - .063, u - .042, u - .025, u + .025, u + .042, u + .063],
      color: (a, v) => {
        const x = abs(a - u);
        return x < .025 ? GOLD : x < .042 ? BINDING : x < .063 ? TEAL :
          v < .045 ? BINDING : v < .092 ? LEATHER : PANTS;
      } }, BINDING, PANTS, .031, .033));
  };

  const sock = cached(() => smooth(loft([
    [-.338, .119, .122], [-.304, .132, .129], [-.26, .141, .137],
    [-.222, .146, .143], [-.192, .15, .151], [-.155, .155, .155],
    [-.074, .162, .161], [.028, .153, .155]
  ], (u, v) => v < .28 ? DARK : v < .43 ? GOLD : v < .57 ? IVORY : TEAL, 12)));

  const maskRows = [
    [-.065, .125, .205, .365], [-.018, .204, .305, .321],
    [.032, .246, .352, .292], [.079, .273, .382, .273],
    [.128, .291, .399, .258], [.176, .307, .404, .249],
    [.224, .317, .405, .243], [.272, .322, .406, .239],
    [.320, .325, .402, .237], [.368, .326, .397, .236],
    [.416, .325, .39, .236], [.464, .32, .383, .237],
    [.512, .314, .37, .239], [.56, .303, .352, .24],
    [.607, .282, .323, .24], [.648, .244, .278, .24],
    [.681, .188, .21, .24], [.702, .111, .123, .24],
    [.71, .018, .02, .24]
  ];
  const maskAt = (u, v) => {
    const n = clamp(v, 0, 1) * 18, i = min(17, Math.floor(n)), t = n - i;
    const r = maskRows[i], q = maskRows[i + 1], a = TAU * u, s = sin(a), c = cos(a);
    const y = mix(r[0], q[0], t), x = mix(r[1], q[1], t);
    const depth = mix(r[2], q[2], t), center = mix(r[3], q[3], t);
    const front = max(0, c), jaw = 1 - ease((v - .15) / .23);
    return [x * s * (1 + .112 * c * c), y - .025 * front ** 5 * jaw
      + .013 * s * s * bell(v, .65, .11),
      center + depth * c * (1 + .115 * s * s) + .017 * front ** 6 * jaw];
  };

  // Paint in the mask's own coordinates so the artwork continues around the cheek.
  const maskPaint = (pieces, color, lift, side = 1, fine = .028) => {
    const chart = K.flat(2.12, .87);
    const g = lay(chart, pieces, { u: .5, v: .5, lift: 0, color, fine });
    const n = [0, 0, 0];
    for (let i = 0; i < g.verts.length; i += 3) {
      const u = side * g.verts[i] / 2.12, v = .5 + g.verts[i + 1] / .87;
      const p = maskAt(u, v);
      K.normal(maskAt, u, v, n);
      g.verts[i] = p[0] + lift * n[0];
      g.verts[i + 1] = p[1] + lift * n[1];
      g.verts[i + 2] = p[2] + lift * n[2];
    }
    if (side < 0) for (const f of g.faces) f.i.reverse();
    return g;
  };
  const maskPoint = p => [p[0] * 2.12, (p[1] - .5) * .87];
  const maskLine = (points, width, color, lift, side = 1) =>
    maskPaint(stroke(points.map(maskPoint), width), color, lift, side, .023);

  // Each station crosses a brush stroke from its left edge to its right.
  const maskSweep = (rows, color, lift, side, lo = 0, hi = 1) => {
    const pieces = [];
    const section = (r, k) => maskPoint([mix(r[0], r[2], k), mix(r[1], r[3], k)]);
    for (let j = 1; j < rows.length; j++) {
      const a = rows[j - 1], b = rows[j];
      const p = section(a, lo), q = section(a, hi), r = section(b, hi), s = section(b, lo);
      const cross = (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]);
      pieces.push(cross > 0 ? [p, q, r, s] : [q, p, s, r]);
    }
    return maskPaint(pieces, color, lift, side, .029);
  };

  const vents = [[9, 6], [10, 9], [12, 7]];
  const mask = cached(() => {
    const parts = [], metal = [];
    const maskColor = (u, v) => {
      const a = min(u, 1 - u), i = Math.floor(a * 40), j = Math.floor(v * 18);
      if (a < .15 && j >= 4 && j < 12) return null;
      for (const vent of vents) if (i === vent[0] && j === vent[1]) return null;
      if (v >= .889) return SUN;
      if (v >= .7777) return i % 2 ? GOLD : "#E99A1C";
      if (v >= .766) return PIPING;
      if (v >= .746) return TEAL;
      if (v >= .736) return GOLD;
      if (v < .055 && a < .25) return TEAL;
      return IVORY;
    };
    parts.push(shell({ at: maskAt, around: 40, along: 18,
      cuts: [.736, .746, .766, .7777777777777778, .8888888888888888],
      color: maskColor }));
    const cap = geometry();
    for (let i = 0; i < 40; i++) cap.verts.push(...maskAt(i / 40, 1));
    face(cap, Array.from({ length: 40 }, (_, i) => i), hexToRgb(SUN));
    parts.push(cap);

    // The underside is closed around the projecting chin.
    const chin = geometry();
    for (let i = 0; i < 40; i++) chin.verts.push(...maskAt(i / 40, 0));
    chin.verts.push(0, -.043, .336);
    for (let i = 0; i < 40; i++) {
      face(chin, [(i + 1) % 40, i, 40], hexToRgb(DARK));
    }
    parts.push(chin);

    const jawWave = [
      [0, .125, 0, .022],
      [.033, .143, .033, .021],
      [.065, .137, .065, .026],
      [.097, .165, .097, .035],
      [.124, .195, .124, .047],
      [.149, .205, .149, .06],
      [.172, .238, .172, .075],
      [.198, .28, .198, .092],
      [.222, .294, .222, .118],
      [.249, .269, .249, .142],
      [.276, .232, .276, .163],
      [.307, .213, .307, .177],
      [.344, .208, .344, .188],
      [.369, .209, .369, .203]
    ];
    const breaker = [
      [.151, .187, .244, .19],
      [.157, .277, .223, .269],
      [.161, .381, .216, .33],
      [.169, .485, .21, .405],
      [.18, .557, .212, .478],
      [.197, .609, .218, .522],
      [.217, .643, .227, .553],
      [.239, .656, .239, .576],
      [.26, .65, .252, .591],
      [.279, .628, .265, .591],
      [.294, .593, .276, .581],
      [.302, .557, .283, .566],
      [.302, .528, .287, .549],
      [.296, .505, .288, .532],
      [.286, .494, .284, .519],
      [.279, .501, .28, .512]
    ];
    const littleWave = [
      [.056, .092, .06, .074],
      [.086, .12, .09, .089],
      [.113, .142, .115, .102],
      [.138, .147, .138, .111],
      [.16, .135, .157, .105],
      [.184, .126, .181, .113],
      [.206, .146, .203, .135],
      [.227, .178, .225, .171]
    ];

    for (const side of [-1, 1]) {
      parts.push(maskSweep(jawWave, TEAL, .0033, side));
      parts.push(maskSweep(jawWave, DARK, .0045, side, .69, .98));
      parts.push(maskSweep(jawWave, SEA, .0047, side, .11, .36));
      parts.push(maskLine(jawWave.map(r => [r[0], r[1]]), .0076, GOLD, .0063, side));
      parts.push(maskLine(jawWave.map(r => [r[2], r[3]]), .0058, PIPING, .006, side));
      parts.push(maskSweep(littleWave, IVORY, .0068, side));

      parts.push(maskSweep(breaker, TEAL, .005, side));
      parts.push(maskSweep(breaker, SEA, .006, side, .09, .58));
      parts.push(maskSweep(breaker, SURF, .0068, side, .16, .31));
      parts.push(maskLine(breaker.map(r => [r[0], r[1]]), .008, GOLD, .0082, side));
      parts.push(maskLine(breaker.map(r => [r[2], r[3]]), .0065, GOLD, .0082, side));
      parts.push(maskSweep(breaker.slice(3), IVORY, .0088, side, .13, .44));
      parts.push(maskSweep(breaker.slice(6), WHITE, .0095, side, .43, .61));

      const curl = [[.173, .329], [.181, .411], [.19, .477],
        [.202, .526], [.216, .561], [.232, .586], [.248, .592],
        [.262, .58], [.268, .566]];
      parts.push(maskLine(curl, .012, IVORY, .009, side));
      parts.push(maskLine([[.177, .259], [.185, .294], [.197, .312],
        [.209, .304], [.211, .282], [.202, .275]], .009, IVORY, .009, side));
      parts.push(maskLine([[.115, .072], [.146, .085], [.174, .092],
        [.207, .114], [.24, .157]], .0054, GOLD, .008, side));

      for (const spot of [[.194, .643, .009], [.211, .683, .013], [.233, .695, .008],
        [.277, .67, .011], [.302, .633, .008], [.325, .577, .007],
        [.239, .29, .008], [.263, .267, .006]]) {
        const x = spot[0] * 2.12, y = (spot[1] - .5) * .87;
        const pieces = disc(spot[2], 4).map(q => q.map(p => [x + p[0], y + p[1]]));
        parts.push(maskPaint(pieces, spot[1] > .62 ? GOLD : SEA, .005, side));
      }

      // Recessed vents retain a gold lip against the painted cheek.
      for (const vent of vents) {
        const u = side * (vent[0] + .5) / 40, v = (vent[1] + .5) / 18;
        const g = geometry(), N = 8;
        for (let j = 0; j < 4; j++) for (let i = 0; i < N; i++) {
          const a = TAU * i / N, x = cos(a), y = sin(a);
          const k = 1 / max(abs(x), abs(y));
          const U = u + x * (j === 0 ? k / 80 : j === 1 ? .0105 : j === 2 ? .0083 : .0075);
          const V = v + y * (j === 0 ? k / 36 : j === 1 ? .024 : j === 2 ? .019 : .017);
          const p = maskAt(U, V), n = K.normal(maskAt, U, V);
          const d = j === 3 ? -.013 : j === 2 ? .003 : j === 1 ? .002 : 0;
          g.verts.push(p[0] + d * n[0], p[1] + d * n[1], p[2] + d * n[2]);
        }
        for (let j = 0; j < 3; j++) for (let i = 0; i < N; i++) {
          const a = j * N + i, b = j * N + (i + 1) % N;
          face(g, [a, b, b + N, a + N], hexToRgb(j === 2 ? DARK : j === 1 ? GOLD : IVORY));
        }
        face(g, [24, 25, 26, 27, 28, 29, 30, 31], hexToRgb(BLACK));
        parts.push(g);
      }

      parts.push(cord(t => pt(maskAt(side * .15, (4 + 8 * t) / 18)),
        .0125, DARK, 8, 6));
      parts.push(cord(t => pt(maskAt(side * (.306 + .148 * t), .568 + .022 * sin(PI * t))),
        .013, BLACK, 8, 6));
      for (const v of [.33, .608]) {
        const p = maskAt(side * .168, v);
        metal.push(box(.024, .025, .024, p[0], p[1], p[2], STEEL, .006));
      }
    }

    // A sunburst fans out from the crown, picked out in warm lacquer.
    for (let i = 0; i < 16; i++) {
      const u = i / 16, half = .0185;
      const ray = [
        [u - half, .783, u + half, .783],
        [u - .014, .829, u + .014, .829],
        [u - .006, .877, u + .006, .877],
        [u - .0015, .907, u + .0015, .907]
      ];
      parts.push(maskSweep(ray, i % 2 ? SUN : "#FFDF84", .0037, 1));
    }

    const brow = [
      [-.091, .729, -.091, .712],
      [-.069, .719, -.069, .687],
      [-.046, .708, -.046, .674],
      [-.023, .702, -.023, .668],
      [0, .7, 0, .667],
      [.023, .702, .023, .668],
      [.046, .708, .046, .674],
      [.069, .719, .069, .687],
      [.091, .729, .091, .712]
    ];
    parts.push(maskSweep(brow, TEAL, .0045, 1));
    parts.push(maskSweep(brow, GOLD, .006, 1, .19, .78));
    parts.push(maskLine(brow.map(r => [r[0], r[1]]), .0048, GOLD, .007, 1));

    // A numbered back plate sits between the two harness straps.
    const plate = [
      [[-.112, -.067], [-.086, -.091], [.086, -.091], [.112, -.067]],
      [[-.112, -.067], [.112, -.067], [.112, .067], [-.112, .067]],
      [[-.112, .067], [.112, .067], [.086, .091], [-.086, .091]]
    ];
    parts.push(lay(maskAt, plate, { u: .5, v: .429, lift: .004, color: TEAL, fine: .026 }));
    const rim = [[-.112, -.067], [-.086, -.091], [.086, -.091], [.112, -.067],
      [.112, .067], [.086, .091], [-.086, .091], [-.112, .067], [-.112, -.067]];
    parts.push(ribbon(maskAt, rim, .006, GOLD, .5, .429, .007, .024));
    parts.push(twill(maskAt, "40", { u: .5, v: .429, size: .107,
      face: IVORY, weight: .19, space: .135, lift: .009, fine: .022 }));
    for (const u of [.434, .566]) {
      for (const v of [.354, .504]) {
        const p = maskAt(u, v);
        metal.push(box(.018, .018, .018, p[0], p[1], p[2], STEEL, .004));
      }
    }

    for (const j of [4, 12]) {
      parts.push(cord(t => pt(maskAt(-.15 + .30 * t, j / 18)),
        j === 4 ? .013 : .015, DARK, 14, 6));
    }
    parts.push(cord(t => pt(maskAt(.15 + .7 * t, .012)), .012, TEAL, 20, 5));

    const cageAt = (a, t) => {
      const b = .91 * a, c = cos(b), s = sin(b);
      const y = .119 + .397 * t + .019 * a * a * (1 - 2 * t);
      const z = .268 + (.441 - .044 * t + .022 * sin(PI * t)) * c;
      return { x: .349 * s * (1 + .035 * sin(PI * t)), y, z };
    };
    for (const a of [-.96, -.34, .34, .96]) {
      metal.push(cord(t => cageAt(a * (.955 + .045 * t), t), .0089, ICE, 8, 7));
    }
    for (const v of [.012, .36, .992]) {
      metal.push(cord(t => {
        const p = cageAt(2 * t - 1, v);
        p.z += .005;
        return p;
      }, v === .36 ? .009 : .0105, ICE, 14, 7));
    }
    for (const side of [-1, 1]) {
      for (const v of [.012, .36, .992]) {
        const a = cageAt(side, v), b = maskAt(side * .16, (4 + 8 * v) / 18);
        metal.push(beam(a.x, a.y, a.z, b[0], b[1], b[2], .015, STEEL));
      }
    }
    const cage = smooth(...metal);
    cage.chrome = .85;
    cage.polishedMetal = .65;
    return { shell: lacquer(smooth(...parts), .23), cage };
  });

  const legPad = side => {
    const parts = [], w = .328, h = .796;
    const bend = y => .013 * cos(PI * y / h) + .031 * ease((-y - .22) / .178);
    const front = (u, v) => {
      const y = (v - .5) * h;
      return [(u - .5) * w, y, .066 + bend(y)];
    };
    parts.push(cushion(w, h, .132, IVORY, IVORY, bend));
    const mirrored = pieces => side === 1 ? pieces :
      pieces.map(q => q.map(p => [-p[0], p[1]]).reverse());
    const ink = (pieces, color, lift = .004, fine = .032) =>
      parts.push(lay(front, mirrored(pieces), { u: .5, v: .5, lift, color, fine }));
    const line = (points, width, color, lift = .005) =>
      ink(stroke(points, width), color, lift, .025);
    const sew = (points, color, lift = .006, long = .012, gap = .008, thick = .0027) =>
      ink(stitches(points, { long, gap, thick }), color, lift);

    ink([[[-.128, .359], [.126, .313], [.126, .354], [-.128, .369]]], TEAL);
    ink([[[-.128, .326], [.126, .274], [.126, .299], [-.128, .351]]], GOLD, .005);
    ink([[[-.128, .313], [.124, .263], [.124, .27], [-.128, .321]]], DARK, .005);
    line([[-.121, .304], [.112, .256]], .0038, SEAM);
    sew([[-.12, .298], [.112, .25]], THREAD, .006);

    // Recessed centre break, welting and paired rows of boot stitching.
    line([[-.128, -.347], [-.128, .307]], .0055, SEAM, .0045);
    line([[.112, -.343], [.112, .244]], .005, SEAM, .0045);
    line([[-.018, -.343], [-.018, -.229], [-.014, -.117], [-.014, .022]],
      .008, "#B8B9A8", .0045);
    line([[-.013, -.343], [-.013, -.229], [-.009, -.117], [-.009, .022]],
      .0035, WHITE, .0058);
    sew([[-.119, -.338], [-.119, .295]], "#939989", .0065);
    sew([[.103, -.333], [.103, .238]], "#909889", .0065);
    sew([[-.026, -.336], [-.026, .015]], "#9DA391", .006, .009, .007, .0024);
    sew([[-.003, -.336], [-.003, .015]], THREAD, .006);
    line([[-.124, -.35], [.121, -.35]], .015, DARK, .006);
    line([[-.123, -.336], [.12, -.336]], .004, GOLD, .0065);
    line([[-.124, -.275], [-.072, -.282], [-.02, -.284], [.043, -.28], [.115, -.265]],
      .0045, SEAM, .005);
    sew([[-.12, -.283], [-.071, -.29], [-.021, -.292], [.044, -.288], [.112, -.273]],
      "#9DA391", .0065, .011, .007, .0025);

    // A rising breaker wraps around the outer channel and curls back over the toe.
    const wave = [
      [-.061, -.33, .125, -.33],
      [-.024, -.303, .125, -.303],
      [.014, -.277, .125, -.277],
      [.041, -.246, .125, -.246],
      [.056, -.207, .125, -.207],
      [.058, -.166, .125, -.166],
      [.046, -.133, .125, -.133],
      [.028, -.109, .125, -.109],
      [.006, -.097, .125, -.097],
      [-.012, -.095, .125, -.086],
      [.005, -.076, .125, -.059],
      [.031, -.057, .125, -.03],
      [.06, -.049, .125, -.008],
      [.085, -.051, .125, .008],
      [.107, -.058, .125, .02]
    ];
    const fillRows = (rows, color, lift) => {
      const pieces = [];
      for (let i = 1; i < rows.length; i++) {
        const a = rows[i - 1], b = rows[i];
        pieces.push([[a[0], a[1]], [a[2], a[3]], [b[2], b[3]], [b[0], b[1]]]);
      }
      ink(pieces, color, lift, .028);
    };
    fillRows(wave, TEAL, .0078);
    const inside = [
      [.019, -.33, .125, -.33], [.055, -.298, .125, -.298],
      [.078, -.257, .125, -.257], [.09, -.209, .125, -.209],
      [.092, -.164, .125, -.164], [.08, -.124, .125, -.124],
      [.061, -.094, .125, -.094], [.04, -.078, .125, -.076],
      [.064, -.072, .125, -.052], [.089, -.076, .125, -.034],
      [.11, -.089, .125, -.027]
    ];
    fillRows(inside, SEA, .009);
    line(wave.map(r => [r[0], r[1]]), .008, GOLD, .0105);
    line([[.027, -.325], [.059, -.287], [.078, -.243], [.084, -.196],
      [.081, -.155], [.069, -.124], [.049, -.105], [.026, -.096]],
      .009, WHITE, .011);
    line([[.052, -.084], [.076, -.082], [.096, -.091], [.106, -.11],
      [.105, -.127], [.095, -.138]], .0075, IVORY, .0115);
    line([[.104, -.317], [.113, -.273], [.116, -.221], [.116, -.17]],
      .0045, PIPING, .0115);
    for (const p of [[-.002, -.071, .006], [.012, -.059, .0045], [.028, -.044, .005]]) {
      ink(disc(p[2], 4).map(q => q.map(v => [v[0] + p[0], v[1] + p[1]])), SEA, .008);
    }

    // Broken rubber transfers stay subtle against the ivory leather.
    const marks = side > 0 ? [
      [-.075, -.169, .027, -.24], [-.047, -.235, .019, .58],
      [-.085, -.043, .016, -.53], [.026, -.193, .014, .22]
    ] : [
      [-.052, -.106, .022, .38], [-.08, -.249, .026, -.39],
      [.022, -.154, .016, -.43], [-.063, -.056, .013, .21]
    ];
    for (const mark of marks) {
      const x = mark[0], y = mark[1], w0 = mark[2], a = mark[3];
      const scuff = [];
      for (let j = 0; j < 6; j++) {
        const t = -.84 + .33 * j;
        const xx = w0 * t, yy = w0 * (.26 * t * t - .15);
        scuff.push([x + xx * cos(a) - yy * sin(a), y + xx * sin(a) + yy * cos(a)]);
      }
      line(scuff, .0038, "#727974", .0073);
      line(scuff.slice(1, 4), .0024, "#434B48", .0082);
      line([[x - .008, y + .005], [x + .004, y + .005 + .008 * a]], .002, "#999B8F", .0075);
    }

    // Three individually rounded rolls with closed ends.
    for (let i = 0; i < 3; i++) {
      const y = .058 + .066 * i;
      const roll = (u, v) => {
        const a = TAU * u, x = -.132 + .248 * v;
        const k = .68 + .32 * sin(PI * v) ** .4;
        return [x * side, y + .0305 * power(sin(a), .65) * k * side,
          .069 + bend(y) + .023 * cos(a) * k];
      };
      const g = shell({ at: roll, around: 12, along: 6,
        color: (u, v) => u > .24 && u < .76 ? SEAM : WHITE });
      for (const f of g.faces) f.i.reverse();
      const a = [], b = [];
      for (let j = 0; j < 12; j++) {
        a.push(j);
        b.push(72 + 11 - j);
      }
      face(g, a, hexToRgb(IVORY));
      face(g, b, hexToRgb(IVORY));
      parts.push(g);
      line([[-.118, y - .032], [.108, y - .032]], .004, SEAM, .005);
    }
    parts.push(cord(t => {
      const y = -.374 + .748 * t;
      return { x: side * (.142 - .009 * cos(TAU * t)), y, z: .062 + bend(y) };
    }, t => .008 + .017 * min(1, t * 16, (1 - t) * 16), DARK, 18, 8));
    parts.push(cord(t => {
      const y = -.354 + .707 * t;
      return { x: side * .124, y, z: .076 + bend(y) };
    }, .005, GOLD, 14, 5));

    parts.push(moved(cushion(.273, .215, .105, IVORY, TEAL), -.011 * side, .112, -.082));
    parts.push(moved(cushion(.242, .237, .086, LINING, DARK), 0, -.153, -.082));
    parts.push(moved(cushion(.278, .063, .097, IVORY, DARK), 0, -.352, -.036));
    for (const y of [.193, .025, -.135, -.256]) {
      parts.push(box(.286, .029, .026, 0, y, -.133, LEATHER, .006));
      parts.push(box(.047, .037, .019, side * .096, y, -.151, STEEL, .004));
      parts.push(box(.028, .021, .021, side * .096, y, -.154, DARK));
    }

    // Side returns tie the boot straps into the front shell.
    for (const y of [-.204, -.303]) {
      const x = side * .157, z = bend(y);
      parts.push(box(.024, .036, .152, x, y, -.05 + z, LEATHER, .006));
      parts.push(box(.018, .026, .119, side * .17, y, -.046 + z, DARK, .004));
      parts.push(box(.016, .047, .065, side * .179, y, -.033 + z, STEEL, .005));
      parts.push(box(.018, .029, .046, side * .182, y, -.033 + z, DARK, .003));
      parts.push(box(.021, .008, .037, side * .185, y, -.035 + z, STEEL, .002));
      parts.push(box(.038, .038, .044, side * .145, y, .021 + z, TEAL, .007));
    }
    return lacquer(smooth(...parts), .085);
  };

  const blocker = cached(() => {
    const bend = y => .031 * ease((y - .103) / .077);
    const parts = [cushion(.26, .36, .073, IVORY, TEAL, bend)];
    const at = (u, v) => {
      const y = (v - .5) * .36;
      return [(u - .5) * .26, y, .0365 + bend(y)];
    };
    const slashes = [
      [[-.105, -.081], [.105, .022], [.105, .083], [-.105, -.02]]
    ];
    parts.push(lay(at, slashes, { u: .5, v: .5, color: TEAL, lift: .004, fine: .035 }));
    parts.push(ribbon(at, [[-.106, -.05], [.106, .054]], .028, GOLD, .5, .5, .007));
    parts.push(ribbon(at, [[-.107, -.093], [.105, .011]], .005, GOLD, .5, .5, .006));
    parts.push(seam(at, [[-.099, -.146], [.099, -.146], [.099, .143],
      [-.099, .143], [-.099, -.146]], SEAM, .5, .5, .006, .011, .008, .0026));
    parts.push(moved(cushion(.207, .139, .132, LEATHER, DARK), 0, .087, -.113));
    parts.push(moved(cushion(.174, .158, .132, TAN, LEATHER), -.012, -.021, -.115));
    parts.push(moved(cushion(.062, .205, .102, IVORY, TEAL), .092, -.022, -.065));
    for (let i = 0; i < 4; i++) {
      const y = -.081 + .039 * i;
      parts.push(box(.142, .035, .064, -.023, y, -.169, LEATHER, .011));
      parts.push(box(.065, .029, .051, .054, y, -.139, TAN, .009));
    }
    parts.push(turnedZ(moved(cushion(.065, .117, .084, LEATHER, DARK), .059, -.005, -.163), -.31));
    return lacquer(smooth(...parts), .08);
  });

  const catcher = cached(() => {
    const parts = [], thumb = [];
    const bowl = (u, v) => {
      const a = TAU * u, s = sin(a), c = cos(a), r = .038 + .962 * v;
      return [.155 * s * r + .011 * c * r, .172 * c * r + .006 * s * r,
        -.112 + .125 * r ** 1.8 + .011 * c * r];
    };
    parts.push(shell({ at: bowl, around: 24, along: 5, cuts: [.25, .72, .87],
      color: (u, v) => v > .87 ? LEATHER : v > .72 ? HIDE :
        v < .25 ? "#B68457" : TAN, lining: LEATHER }));
    parts.push(box(.021, .022, .013, 0, 0, -.111, HIDE, .003));
    parts.push(cord(t => pt(bowl(t, 1)), t => .022 + .005 * cos(TAU * t) ** 2,
      t => t > .35 && t < .68 ? DARK : LEATHER, 32, 8));
    parts.push(cord(t => {
      const p = bowl(t, .91);
      return { x: p[0], y: p[1], z: p[2] + .018 };
    }, .0052, IVORY, 26, 5));

    const web = (x, y, lift) => {
      const r = min(1, hypot(x / .155, y / .172));
      return [x, y, -.112 + .125 * r ** 1.8 + .009 + lift];
    };
    for (let i = -3; i <= 3; i++) {
      const x = i * .028, y0 = -.057 + .009 * abs(i), y1 = .151 - .011 * abs(i);
      parts.push(cord(t => pt(web(x + .008 * sin(PI * t), mix(y0, y1, t),
        .004 * cos(5 * PI * t + PI * i))), .0051, HIDE, 6, 4));
    }
    for (let i = 0; i < 5; i++) {
      const y = -.025 + .032 * i, w = .117 - .006 * i;
      parts.push(cord(t => pt(web(mix(-w, w, t), y + .006 * sin(PI * t),
        .004 * sin(7 * PI * t + PI * i))), .0048, "#E5C89E", 7, 4));
    }
    parts.push(cord(t => pt(web(-.008, -.07 + .225 * t, .009)), .0085, HIDE, 7, 5));
    for (let i = 0; i < 17; i++) {
      const t = (i + .5) / 17;
      const a = bowl(t - .009, .89), b = bowl(t + .009, 1.075);
      parts.push(beam(a[0], a[1], a[2] + .021, b[0], b[1], b[2] + .009, .0068, TAN));
    }
    const cuff = cushion(.203, .124, .124, LEATHER, DARK);
    parts.push(moved(turnedZ(cuff, -.22), .018, -.141, -.116));
    parts.push(moved(turnedZ(cushion(.197, .03, .126, IVORY, GOLD), -.22), .016, -.161, -.117));
    parts.push(moved(cushion(.178, .158, .128, LEATHER, DARK), .017, -.033, -.155));

    const pad = (u, v) => {
      const a = TAU * u, k = .55 + .45 * sin(PI * v) ** .6;
      return [-.019 - .049 * sin(PI * v) + .043 * sin(a) * k,
        -.026 + .208 * v, .008 + .046 * cos(a) * k + .021 * v];
    };
    thumb.push(padded({ at: pad, around: 12, along: 7,
      color: (u, v) => v < .17 ? DARK : u < .29 || u > .8 ? LEATHER : TAN },
      DARK, LEATHER, .012, .012));
    thumb.push(cord(t => ({ x: -.05 - .052 * sin(PI * t), y: -.012 + .176 * t,
      z: .029 + .019 * t }), .0058, IVORY, 8, 5));
    return { bowl: lacquer(smooth(...parts), .075), thumb: lacquer(smooth(...thumb), .08) };
  });

  const skate = cached(() => {
    const parts = [];
    parts.push(loft([
      [.063, .102, .201, .044], [.091, .119, .22, .05], [.132, .12, .219, .048],
      [.17, .114, .192, .022], [.211, .11, .153, -.002],
      [.244, .108, .126, -.027], [.276, .093, .112, -.039],
      [.291, .079, .092, -.043]
    ], (u, v) => v > .83 ? DARK : v > .67 && u > .24 && u < .76 ? LEATHER : BLACK, 16, .64));
    parts.push(loft([
      [.037, .091, .211, .055], [.053, .114, .247, .065],
      [.075, .128, .25, .065], [.105, .126, .244, .067],
      [.121, .113, .23, .068]
    ], (u, v) => v > .74 ? TEAL : IVORY, 16, .64));
    parts.push(loft([
      [.079, .109, .101, .217], [.111, .123, .112, .215],
      [.144, .112, .098, .207], [.166, .087, .072, .198],
      [.175, .051, .047, .19]
    ], IVORY, 12, .72));
    parts.push(moved(turnedX(cushion(.118, .141, .037, TAN, BLACK), -.64), 0, .199, .114));
    for (let i = 0; i < 4; i++) {
      const y = .158 + .021 * i, z = .201 - .033 * i;
      parts.push(beam(-.058, y, z, .058, y + .016, z - .024, .009, TAPE));
      parts.push(beam(.058, y, z + .003, -.058, y + .016, z - .021, .009, TAPE));
    }
    for (const side of [-1, 1]) {
      parts.push(box(.021, .066, .124, .108 * side, .139, -.095, LEATHER, .008));
      parts.push(box(.018, .021, .085, .118 * side, .149, -.106, GOLD, .004));
    }
    const runner = turnedY(prism([
      [-.204, .038], [-.194, .011], [-.167, .001], [.265, .001],
      [.303, .009], [.328, .028], [.333, .044], [-.201, .044]
    ], .013, STEEL), -PI / 2);
    runner.polishedMetal = .95;
    return { boot: lacquer(smooth(...parts), .12), runner };
  });

  // The heel is a separate pivot so the toe stays flat as the paddle changes lie.
  const paddle = cached(() => {
    const parts = [];
    parts.push(prism([[-.054, .028], [.05, .028], [.061, .54], [.053, .72],
      [.019, .83], [-.019, .83], [-.053, .72], [-.061, .54]], .034, IVORY));
    parts.push(prism([[-.061, .48], [.061, .531], [.059, .608], [-.059, .557]], .037, TEAL));
    parts.push(prism([[-.06, .502], [.06, .553], [.06, .578], [-.06, .527]], .039, GOLD));
    parts.push(prism([[-.053, .11], [.052, .148], [.052, .168], [-.054, .13]], .037, DARK));
    parts.push(box(.038, .794, .033, 0, 1.163, 0, DARK, .004));
    parts.push(box(.039, .119, .036, 0, .871, 0, BLACK, .003));
    for (let i = 0; i < 6; i++) {
      parts.push(box(.043, .024, .038, 0, 1.42 + i * .023, 0, i % 2 ? TAPE : IVORY, .003));
    }
    parts.push(box(.052, .028, .047, 0, 1.569, 0, TAPE, .005));
    return lacquer(merge(...parts), .09);
  });

  const blade = cached(() => {
    const parts = [];
    const outline = [[-.058, .014], [-.044, .002], [.321, .002], [.372, .009],
      [.393, .026], [.394, .057], [.378, .078], [.343, .088],
      [.043, .099], [-.047, .103]];
    parts.push(prism(outline, .035, BLACK));
    parts.push(prism([[-.055, .013], [-.043, .003], [.042, .003],
      [.052, .098], [-.044, .102]], .039, TAPE));
    const at = K.flat(.86, .12, .019);
    const tape = [];
    for (let i = 0; i < 10; i++) {
      const x = .063 + i * .029;
      tape.push(...stroke([[x, -.049], [x + .014, .026 - .0009 * i]], .0034));
    }
    parts.push(moved(lay(at, tape, { u: .5, v: .5, color: "#34383B", lift: .001 }), 0, .055, 0));
    return merge(...parts);
  });

  // The renderer's own finishes: a weave in his cloth, a grain in the leather of his pads and gloves.
  const WEAVE = 5, GRAIN = 6;
  const finish = (g, id) => { if (g.faces) for (const f of g.faces) f.roomMaterial = id; else for (const part of Object.values(g)) finish(part, id); return g; };
  const half = s => ({ arm: finish(sleeve(s), WEAVE), thigh: finish(thighModel(s), WEAVE), pad: finish(legPad(s), GRAIN) });
  const models = cached(() => ({
    body: finish(sweater(), WEAVE), yoke: finish(yoke(), WEAVE), pants: finish(breezers(), WEAVE), mask: mask(),
    fore: finish(foreSleeve(), WEAVE), sock: finish(sock(), WEAVE), skate: skate(), glove: finish(catcher(), GRAIN),
    blocker: finish(blocker(), GRAIN), paddle: paddle(), blade: blade(), left: half(1), right: half(-1)
  }));

  const setPosition = (node, x, y, z) => {
    node.position.x = x;
    node.position.y = y;
    node.position.z = z;
  };
  const setScale = (node, x, y, z) => {
    node.scale.x = x;
    node.scale.y = y;
    node.scale.z = z;
  };
  const put = (parent, g, x = 0, y = 0, z = 0, scale = 1) => {
    const node = createNode({ geometry: g, position: { x, y, z },
      scale: { x: scale, y: scale, z: scale } });
    addChild(parent, node);
    return node;
  };
  const joint = (parent, g, scale = 1) => {
    const node = put(parent, g, 0, 0, 0, scale);
    node.quaternion = quat.create();
    return node;
  };
  const q = () => quat.create();
  const vec = () => [0, 0, 0];
  const set = (v, x, y, z) => {
    v[0] = x;
    v[1] = y;
    v[2] = z;
    return v;
  };
  const pulse = (t, start, peak, end) =>
    ease((t - start) / (peak - start)) * (1 - ease((t - peak) / (end - peak)));
  const bladeState = () => ({ x: 0, z: 0, yaw: 0, down: 1, slip: 0 });

  const create = parent => {
    const agent = BL.agent.create({ groundAt: () => 0, x: 0, z: 0,
      managed: true, form: "ape", scale: 1 });
    agent.wear.outfit("goalie");
    addChild(parent, agent.root);

    const kit = models(), wardrobes = new WeakMap();
    const blades = [bladeState(), bladeState()], mouth = { x: 0, y: 0, z: 0 };
    const sync = agent.root.beforeWorld;
    let rig = null, gear = null, disposed = false;
    let x = 0, z = 1.2, vx = 0, down = 0, clock = 0, stride = 0;
    let gx = .62, gy = .95, bx = -.62, by = .95, gz = .78, bz = .73;
    let px = 0, py = .025, pz = 21, mood = "set", since = 0;
    let hip = .59, hipShift = 0, back = -.17, bodyYaw = 0, headYaw = 0, headPitch = .17;
    let slide = 0, shrug = 0, squeeze = 0, glance = 0, tap = 0;
    let recoil = 0, poke = 0, padHit = 0, shake = 0, highSave = 0, hold = 0;
    let trapYaw = -.075, trapPitch = 0, rock = 0, paddleTap = 0;
    let cx = 0, cy = 0, cz = 0, shoulderX = 0, shoulderY = 0, shoulderZ = 0;
    let gripX = -.62, gripY = .95, gripZ = .61;
    let heelX = -.185, heelY = .004, heelZ = .94, bladeYaw = 0;

    const qa = q(), qb = q(), qc = q(), qd = q(), qChest = q(), qHead = q();
    const qAbdomen = q(), qUpperChest = q(), qUpper = q(), qFore = q(), qWrist = q(), qPad = q();
    const dir = vec(), front = vec(), pole = vec(), tmp = vec(), tmp2 = vec();
    const shoulder = vec(), target = vec(), wrist = vec(), elbow = vec(), look = vec();
    const legs = [
      { side: 1, hipX: .254, hipZ: -.027, foot: vec(), pole: vec(),
        padX: 0, padY: 0, padZ: 0, yaw: 0, roll: 0, width: 1, length: 1 },
      { side: -1, hipX: -.254, hipZ: -.027, foot: vec(), pole: vec(),
        padX: 0, padY: 0, padZ: 0, yaw: 0, roll: 0, width: 1, length: 1 }
    ];

    const dress = r => {
      rig = r;
      gear = wardrobes.get(r);
      if (gear) return;
      gear = { legs: [], arms: [] };
      wardrobes.set(r, gear);
      put(r.abdomen, kit.body);
      put(r.chest, kit.yoke);
      put(r.hips, kit.pants);
      put(r.head, kit.mask.shell);
      put(r.head, kit.mask.cage);
      for (let i = 0; i < 2; i++) {
        const left = i === 0, model = left ? kit.left : kit.right;
        const thigh = left ? r.legL : r.legR, shin = left ? r.shinL : r.shinR;
        const sole = left ? r.shinLFoot : r.shinRFoot;
        const arm = left ? r.armL : r.armR, fore = left ? r.foreL : r.foreR;
        // The sealed garments replace the underlying limbs at the moving cuffs.
        sole.geometry = null;
        thigh.geometry = null;
        shin.geometry = null;
        fore.geometry = null;
        put(thigh, model.thigh);
        put(shin, kit.sock);
        const boot = put(sole, kit.skate.boot, 0, -.145, 0);
        const runner = put(sole, kit.skate.runner, 0, -.145, 0);
        const pad = joint(shin, model.pad, INV);
        gear.legs.push({ thigh, shin, sole, boot, runner, pad });
        put(arm, model.arm);
        put(fore, kit.fore);
        const hand = joint(fore, left ? kit.glove.bowl : kit.blocker, INV);
        let thumb = null;
        if (left) {
          thumb = joint(hand, kit.glove.thumb);
          setPosition(thumb, -.082, -.085, .003);
        }
        gear.arms.push({ arm, fore, hand, thumb });
      }
      gear.paddle = joint(r.root, kit.paddle, INV);
      gear.blade = joint(r.root, kit.blade, INV);
    };

    // Plan the knee first, then place the ankle on the shin's reach circle.
    const planLeg = i => {
      const leg = legs[i], s = leg.side, blade = blades[i], d = down;
      const phase = stride + i * PI, moving = abs(slide) * (1 - d);
      const recover = max(0, sin(phase)) ** 2 * moving;
      const push = max(0, -sin(phase)) * moving;
      const lift = .043 * recover;
      const kx = s * (mix(.254, .134, d) + .042 * push - .021 * recover);
      const ky = mix(.317, .171, d) + .022 * recover - .012 * push;
      const dx = kx - leg.hipX - hipShift, dy = ky - hip;
      const dz = sqrt(max(.001, THIGH * THIGH - dx * dx - dy * dy));
      const kz = back + leg.hipZ + dz;
      const ay = .145 + lift;
      const sy = ay - ky;
      const sz = mix(-.143 + .047 * recover, -.121, d);
      const sx = s * sqrt(max(.0001, SHIN * SHIN - sy * sy - sz * sz));
      set(leg.foot, dx + sx, dy + sy, dz + sz);
      set(leg.pole, dx, dy, dz);
      leg.yaw = s * mix(.45 + .13 * push - .09 * recover, 1.61, d);
      const bootReach = .063 * d;
      blade.x = x + (kx + sx + sin(leg.yaw) * bootReach) * UNIT;
      blade.z = z + (kz + sz + cos(leg.yaw) * bootReach) * UNIT;
      blade.yaw = leg.yaw;
      blade.down = (1 - ease(lift / .038)) * (1 - .82 * d);
      blade.slip = abs(vx) * (1 - .69 * recover) + 1.35 * push;

      // The two inner corners share a centreline through the entire drop.
      const a = mix(.137 + .034 * push, PI * .5, d);
      const w = mix(.328, .442, d), h = mix(.796, .978, d);
      const sa = sin(a), ca = cos(a);
      const lateral = .5 * (h * sa + w * ca);
      const height = .5 * (h * ca + w * sa);
      leg.roll = s * a;
      leg.width = w / .328;
      leg.length = h / .796;
      leg.padX = s * (lateral + .001 + .025 * recover * (1 - d)) * INV - kx;
      leg.padY = (height + .002 + lift * .75) * INV - ky;
      leg.padZ = .226 - .009 * d - .021 * padHit + .013 * push;
    };

    const fitLeg = i => {
      const leg = legs[i], g = gear.legs[i], s = leg.side;
      set(front, .16 * s * (1 - down), 0, 1);
      limb(g.thigh, g.shin, ZERO, leg.foot, THIGH, SHIN, leg.pole, FORWARD, front, qFore);
      quat.fromAxisAngle(qa, 0, 1, 0, leg.yaw);
      inverse(qb, qFore);
      times(g.sole.quaternion, qb, qa);
      g.boot.position.z = g.runner.position.z = .063 * down;

      quat.fromAxisAngle(qa, 0, 0, 1, leg.roll);
      quat.fromAxisAngle(qc, 0, 1, 0, s * .064 * (1 - down));
      times(qPad, qc, qa);
      times(g.pad.quaternion, qb, qPad);
      turn(tmp, qb, leg.padX, leg.padY, leg.padZ);
      setPosition(g.pad, tmp[0], tmp[1], tmp[2]);
      setScale(g.pad, leg.width * INV, leg.length * INV, INV);
    };

    // Keep the board and pocket at the collision targets independently of wrist roll.
    const fitArm = i => {
      const g = gear.arms[i], left = i === 0, s = left ? 1 : -1;
      const arm = g.arm, fore = g.fore, piece = g.hand;
      const hx = left ? gx : bx, hy = left ? gy : by, hz = left ? gz : bz;
      const ap = arm.position;
      turn(shoulder, qChest, ap.x, ap.y, ap.z);
      shoulderX = cx + shoulder[0];
      shoulderY = cy + shoulder[1];
      shoulderZ = cz + shoulder[2];

      const distance = max(.45, pz - z - hz);
      const faceYaw = clamp(atan2(px - x - hx, distance), -.69, .69);
      const facePitch = clamp(atan2(hy - py, distance), -.37, .53);
      if (left) {
        const reach = clamp((gx - .62) / .58, -.45, 1);
        quat.fromEuler(qWrist, trapPitch - .58 * glance + .095 * shake,
          trapYaw - .69 * glance + .16 * shake,
          -.32 - .33 * reach + .16 * glance + .21 * shake + .09 * hold);
        turn(tmp, qWrist, .015, -.048, -.147);
        quat.fromAxisAngle(g.thumb.quaternion, 0, 1, 0, 1.04 * squeeze);
        setScale(piece, INV * (1 - .235 * squeeze), INV * (1 - .062 * squeeze), INV);
      } else {
        quat.fromEuler(qWrist, facePitch * .53 - .052 + .062 * recoil + .032 * paddleTap,
          faceYaw * .56 + .066 - .56 * tap,
          .105 + .34 * clamp(-.62 - bx, -.35, .7) + .26 * tap);
        turn(tmp, qWrist, -.008, -.014, -.131);
        gripX = hx + tmp[0];
        gripY = hy + tmp[1];
        gripZ = hz + tmp[2];
      }

      set(wrist, (hx + tmp[0]) * INV - shoulderX,
        (hy + tmp[1]) * INV - shoulderY, (hz + tmp[2]) * INV - shoulderZ);
      inverse(qc, qChest);
      turn(target, qc, wrist[0], wrist[1], wrist[2]);
      const lead = left && mood === "glove" ? pulse(since, 0, .055, .22) : 0;
      turn(pole, qc, s * (.79 + .32 * lead + (left ? .08 * hold : 0)),
        -.79 + .32 * lead + .28 * shrug + (left ? .14 * hold : 0),
        -.59 + .15 * poke - .23 * tap);
      turn(front, qc, s * .08, .31, 1);
      limb(arm, fore, ZERO, target, ARM, FORE, pole, front, front, qFore);

      times(qUpper, qChest, arm.quaternion);
      turn(elbow, qUpper, 0, -ARM, 0);
      times(qd, qChest, qFore);
      inverse(qb, qd);
      times(piece.quaternion, qb, qWrist);
      turn(tmp, qb, hx * INV - shoulderX - elbow[0],
        hy * INV - shoulderY - elbow[1], hz * INV - shoulderZ - elbow[2]);
      setPosition(piece, tmp[0], tmp[1], tmp[2]);
    };

    const fitStick = () => {
      const stick = gear.paddle, toe = gear.blade;
      let dx = gripX - heelX, dy = gripY - heelY, dz = gripZ - heelZ;
      const reach = hypot(dx, dy, dz);
      if (reach > 1.17 && tap < .01) {
        const k = 1.17 / reach;
        heelX = gripX - dx * k;
        heelY = gripY - dy * k;
        heelZ = gripZ - dz * k;
        dx *= k;
        dy *= k;
        dz *= k;
      }
      const length = max(.01, hypot(dx, dy, dz));
      set(dir, -dx, -dy, -dz);
      set(front, .08 * sin(bladeYaw), .12, 1);
      if (abs(dz) > .96 * length) set(front, 0, 1, 0);
      aim(stick.quaternion, dir, front);
      setPosition(stick, heelX * INV, heelY * INV, heelZ * INV);
      setScale(stick, INV, INV * length / .91, INV);
      quat.fromAxisAngle(toe.quaternion, 0, 1, 0, bladeYaw);
      setPosition(toe, heelX * INV, heelY * INV, heelZ * INV);
    };

    const fitHead = r => {
      const hp = r.head.position;
      turn(tmp, qChest, hp.x, hp.y, hp.z);
      const nx = cx + tmp[0], ny = cy + tmp[1], nz = cz + tmp[2];
      const sy = sin(headYaw), cyaw = cos(headYaw), sp = sin(headPitch), cp = cos(headPitch);
      set(dir, -sy * sp, -cp, -cyaw * sp);
      set(front, sy * cp, -sp, cyaw * cp);
      aim(qHead, dir, front);
      times(r.head.quaternion, inverse(qb, qChest), qHead);
      turn(tmp2, qHead, 0, .183, .681);
      mouth.x = x + (nx + tmp2[0]) * UNIT;
      mouth.y = (ny + tmp2[1]) * UNIT;
      mouth.z = z + (nz + tmp2[2]) * UNIT;
    };

    const fit = r => {
      r.root.rotation.x = r.root.rotation.z = 0;
      setPosition(r.root, 0, 0, 0);
      setPosition(r.hips, hipShift, hip, back);
      r.hips.rotation.x = r.hips.rotation.z = 0;
      quat.copy(r.abdomen.quaternion, qAbdomen);
      quat.copy(r.chest.quaternion, qUpperChest);
      r.abdomen.poseLean = 0;
      times(qChest, qAbdomen, qUpperChest);
      const at = r.abdomen.position, ch = r.chest.position;
      turn(tmp, qAbdomen, ch.x, ch.y, ch.z);
      cx = hipShift + at.x + tmp[0];
      cy = hip + at.y + tmp[1];
      cz = back + at.z + tmp[2];
      fitLeg(0);
      fitLeg(1);
      fitArm(0);
      fitArm(1);
      fitStick();
      fitHead(r);
    };

    agent.root.beforeWorld = world => {
      sync(world);
      const r = agent.body.rig;
      if (!r) return;
      if (rig !== r) dress(r);
      fit(r);
    };

    const pose = (dt, keeper, puck, reaction = "set", elapsed = 0) => {
      if (disposed) return;
      const step = clamp(dt, 0, .1);
      const entering = reaction !== mood || elapsed < since - .03;
      x = keeper.x;
      z = keeper.z - .55; // His hands are out in front, where the rules meet the puck.
      vx = keeper.vx;
      px = puck.x;
      py = puck.y;
      pz = puck.z;
      mood = reaction;
      since = max(0, elapsed);
      clock = (clock + step) % 1000;
      stride = (stride + step * (4.2 + 4.5 * min(3, abs(vx)))) % TAU;
      slide = clamp(vx / 3.4, -1, 1);
      const breath = sin(clock * 2.18), sway = sin(clock * 1.27);
      const playing = mood === "set";
      const saved = mood === "glove" || mood === "blocker" || mood === "pads" ||
        mood === "stick" || mood === "body";
      const beaten = mood === "beaten" ? ease(since / .34) : 0;
      const slump = mood === "beaten" ? ease((since - .28) / .52) : 0;
      const headBack = mood === "beaten" ? pulse(since, .025, .235, .57) : 0;
      const behind = mood === "beaten" ? pulse(since, .08, .49, 1.43) : 0;
      const exhale = mood === "beaten" ? pulse(since, .25, .65, 1.48) : 0;
      down = mix(ease(keeper.down), 1, slump);
      recoil = saved ? pulse(since, 0, .075, .32) : 0;
      squeeze = mood === "glove" ? ease((since - .035) / .145) *
        (1 - ease((since - .68) / .17)) : 0;
      if (mood === "glove") {
        const reach = max(ease((keeper.glove.y - 1.04) / .33),
          ease((keeper.glove.x - .77) / .35));
        if (entering) highSave = reach;
        else if (since < .16) highSave = max(highSave, reach);
      } else highSave = 0;
      hold = highSave * ease((since - .09) / .16) * (1 - ease((since - .665) / .185));
      const shakeTime = clamp((since - .32) / .275, 0, 1);
      shake = hold * sin(TAU * shakeTime) * sin(PI * shakeTime);
      glance = mood === "glove" ? pulse(since, .135, .36, .84) * (1 - .44 * hold) : 0;
      tap = mood === "beaten" ? pulse(since, .54, 1.025, 1.48) : 0;
      shrug = mood === "watch" ? pulse(since, .09, .32, .87) : 0;
      // In play the rules say how far his stick is out and which way he has been sent; after it, it comes home.
      const lunge = keeper.poke || 0, sent = (keeper.bite || 0) * (mood === "set" ? 1 : 1 - ease(since / .5)), aside = lunge ? keeper.pokeX || 0 : 0;
      poke = playing ? lunge : mood === "poke" ? max(pulse(since, 0, .19, .54), lunge * (1 - ease(since / .42))) : 0;
      padHit = mood === "pads" ? recoil : 0;
      const bodyHit = mood === "body" ? recoil : 0;

      // Shift the weight over planted runners while the hands stay on their targets.
      const quiet = playing ? (1 - down) * (1 - .78 * abs(slide)) : 0;
      rock = (.78 * sin(clock * 2.34) + .22 * sin(clock * 4.68 + .5)) * quiet;
      hipShift = .034 * rock + .015 * slide * (1 - down) + .085 * sent;
      const tapTime = (clock + .71) % 5.36;
      const idle = quiet * ease((pz - z - 2.4) / 3.1);
      paddleTap = idle * (pulse(tapTime, 1.03, 1.19, 1.255)
        + .47 * pulse(tapTime, 1.285, 1.355, 1.405));
      hip = mix(.592, .475, down) + .007 * breath * (1 - down)
        - .013 * abs(slide) - .021 * exhale - .016 * bodyHit
        - .049 * slump - .009 * rock * rock;
      back = mix(-.169, -.044, down) - .035 * bodyHit - .018 * padHit - .027 * slump;
      const puckYaw = atan2(px - x, max(.3, pz - z));
      const track = clamp(puckYaw, -.87, .87);
      const targetYaw = mix(.43 * track * (1 - .62 * down) + .012 * sway + .017 * rock,
        -.19 - .91 * behind + .13 * tap, beaten) + .34 * sent + .3 * poke * clamp(aside, -1, 1);
      bodyYaw += (targetYaw - bodyYaw) * (1 - Math.exp(-step * 7.9));
      const lean = mix(.288, .075, down) + .014 * breath + .27 * poke +
        .058 * exhale - .079 * bodyHit - .048 * shrug + .265 * slump
        - .112 * headBack - .08 * tap + .008 * rock;
      const roll = -.087 * slide - .2 * sent + .012 * sway + .045 * glance - .037 * rock + .026 * hold;
      quat.fromEuler(qAbdomen, lean, bodyYaw, roll);
      quat.fromEuler(qUpperChest, .026 - .021 * down - .035 * shrug + .056 * slump,
        .019 * track - .025 * behind, -.02 * slide - .012 * rock);

      gx = keeper.glove.x;
      gy = keeper.glove.y;
      bx = keeper.blocker.x;
      by = keeper.blocker.y;
      gz = .782 - .057 * down + .018 * breath + .068 * clamp(gx - .62, 0, .65)
        + .021 * rock;
      bz = .729 - .074 * down + .011 * breath - .015 * rock;
      if (mood === "glove") {
        gz -= .06 * recoil + .052 * glance;
        gx = mix(gx, clamp(gx, .76, 1.04), hold) + .033 * shake;
        gy = mix(gy, clamp(max(gy, 1.36 - .12 * down), 1.2, 1.57), hold) + .022 * shake;
        gz += .038 * hold;
      }
      if (mood === "blocker") bz -= .06 * recoil;
      if (mood === "body") {
        gz -= .036 * recoil;
        bz -= .036 * recoil;
      }
      if (mood === "watch") {
        gy += .065 * shrug;
        by += .052 * shrug;
        gx += .046 * shrug;
        bx -= .046 * shrug;
      }
      if (poke > 0) {
        bx = mix(bx, clamp(.6 * aside - .25, -.85, .4), poke);
        by = mix(by, .46, poke);
        bz += .32 * poke;
      }
      // Sent the wrong way, he throws that hand after the puck.
      if (sent > 0) { gx += .24 * sent; gy -= .16 * sent; } else if (sent < 0) { bx += .22 * sent; by += .12 * sent; }
      if (mood === "beaten") {
        gx = mix(gx, .63 - .095 * slump, beaten);
        gy = mix(gy, .81 - .13 * slump - .05 * exhale, beaten);
        gz = mix(gz, .485 + .09 * slump - .12 * behind, beaten);
        bx = mix(bx, -.67 + .11 * slump, beaten);
        by = mix(by, .84 - .14 * slump - .035 * exhale, beaten);
        bz = mix(bz, .39 + .125 * slump - .15 * behind, beaten);
      }

      const trapDistance = max(.42, pz - z - gz);
      const trapTargetYaw = clamp(atan2(px - x - gx, trapDistance), -.75, .75) * .86
        - .075 + .035 * rock;
      const trapTargetPitch = clamp(atan2(gy - py, trapDistance), -.37, .56) * .7
        - .1 + .022 * breath;
      const wristFollow = 1 - Math.exp(-step * 15);
      trapYaw += (trapTargetYaw - trapYaw) * wristFollow;
      trapPitch += (trapTargetPitch - trapPitch) * wristFollow;

      heelX = -.187 - .024 * slide + .027 * sin(clock * 1.67) * (1 - down)
        + .012 * rock;
      heelY = .002 + (mood === "stick" ? .026 * recoil : 0) + .051 * paddleTap;
      heelZ = .963 + .147 * down + .029 * breath + .57 * poke - .026 * paddleTap;
      heelX = mix(heelX, clamp(aside, -1, 1) - .15, poke);
      bladeYaw = -.036 + .073 * track + .026 * rock;
      if (mood === "stick") heelZ -= .068 * recoil;
      if (mood === "beaten") {
        const postX = -1.25 - x, postZ = -z;
        const hx = postX + .384, hz = postZ + .026;
        const swing = sin(PI * tap);
        bx = mix(bx, clamp(hx + .025, -1.18, -.46), tap) - .1 * swing;
        by = mix(by, .63, tap);
        bz = mix(bz, max(-.81, hz + .45), tap);
        heelX = mix(heelX, hx, tap) - .27 * swing;
        heelZ = mix(heelZ, hz, tap);
        heelY += .13 * swing + .043 * tap;
        bladeYaw = mix(bladeYaw, -PI, tap);
      }

      // The mask acquires the shot before the shoulders finish turning.
      const eyeY = (hip + .133 + .917 * cos(lean) + .31) * UNIT;
      const eyeZ = z + (back + .915 * sin(lean) + .48) * UNIT;
      set(look, px - x - hipShift * UNIT, py - eyeY, max(.18, pz - eyeZ));
      let yaw = atan2(look[0], look[2]);
      let pitch = -atan2(look[1], hypot(look[0], look[2]));
      if (glance > 0) {
        const gloveZ = max(.12, gz - (eyeZ - z));
        yaw = mix(yaw, atan2(gx, gloveZ), glance);
        pitch = mix(pitch, -atan2(gy - eyeY, hypot(gx, gloveZ)), glance);
      }
      yaw = mix(yaw, -.23 - 2.08 * behind + .25 * tap, beaten);
      pitch = mix(clamp(pitch, -.32, .55),
        .09 - .61 * headBack + .42 * slump + .085 * exhale - .16 * tap, beaten);
      pitch -= .21 * headBack * (1 - beaten);
      yaw = clamp(yaw, bodyYaw - 1.16, bodyYaw + 1.16);
      const follow = 1 - Math.exp(-step * 21);
      headYaw += (yaw - headYaw) * follow;
      headPitch += (pitch - headPitch) * follow;

      planLeg(0);
      planLeg(1);
      agent.poseManaged(dt, x, 0, z, 0, 0, false, true);

      // Effects may sample the breath origin before the scene updates its matrices.
      times(qChest, qAbdomen, qUpperChest);
      turn(tmp, qAbdomen, 0, .657, 0);
      cx = hipShift + tmp[0];
      cy = hip + .133 + tmp[1];
      cz = back + tmp[2];
      turn(tmp, qChest, 0, .281, .159);
      const sy = sin(headYaw), cyaw = cos(headYaw), sp = sin(headPitch), cp = cos(headPitch);
      const forward = .183 * sp + .681 * cp;
      mouth.x = x + (cx + tmp[0] + sy * forward) * UNIT;
      mouth.y = (cy + tmp[1] + .183 * cp - .681 * sp) * UNIT;
      mouth.z = z + (cz + tmp[2] + cyaw * forward) * UNIT;
    };

    planLeg(0);
    planLeg(1);
    quat.fromEuler(qAbdomen, .288, 0, 0);
    quat.fromEuler(qUpperChest, .026, 0, 0);

    const dispose = () => {
      if (disposed) return;
      disposed = true;
      agent.root.beforeWorld = sync;
      removeChild(parent, agent.root);
      agent.dispose();
      gear = null;
      rig = null;
    };
    return { agent, pose, blades, mouth, dispose };
  };

  BL.iceShootoutGoalie = { create };
})();